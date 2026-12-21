/**
 * Report Job routes — async report generation with live SSE progress (Phase C).
 *
 * POST /api/report-jobs            → create job, returns { jobId } immediately
 * GET  /api/report-jobs/:id        → poll fallback { status, events, aiReport }
 * GET  /api/report-jobs/:id/stream → SSE: progress events + report_ready
 *
 * The worker runs in-process (single-instance Render deployment). The bus is
 * an in-memory EventEmitter; events are also persisted on the job document so
 * poll fallback and reconnects still see history.
 */

import { Router } from 'express'
import crypto from 'crypto'
import { EventEmitter } from 'node:events'
import mongoose from 'mongoose'
import ReportJob from '../models/ReportJob.js'
import User from '../models/User.js'
import VisitorSession from '../models/VisitorSession.js'
import { generateReportBundle } from '../services/reportGeneration.js'
import { sendCandidatePreviewEmail } from '../utils/adminEmails.js'
import { pdfRenderLimiter } from '../utils/renderCareerReportPdf.js'
import { userSessionGuard } from '../utils/userAuth.js'
import { getGlobalSettings } from '../models/AppSettings.js'
import { costTracker } from '../utils/costTracker.js'
import { redactReportForTeaser } from '../utils/teaserRedactor.js'
import { inFlightFastCatch, triggerFastCatchForBucket, ensurePriorityMarketBucket } from '../agents/resume/market/marketJdRetriever.js'
import { resolveMarketBucket } from '../agents/resume/market/marketBucketResolver.js'
import JobMarketBucket from '../models/JobMarketBucket.js'
import JobMarketVersion from '../models/JobMarketVersion.js'
import { recordPipelineOutcome } from '../utils/pipelineEvents.js'

async function redactForRequest(report, userId, isAdmin) {
  if (!report || isAdmin) return report
  // FAIL-CLOSED: if settings/user lookup errors, assume teaser is ON and the
  // report is locked. An infra error must never unlock a paid report.
  const [settings, user] = await Promise.all([
    getGlobalSettings().catch((err) => {
      console.error('[Teaser] Settings lookup failed, failing closed (locked):', err.message)
      return { teaserModeEnabled: true }
    }),
    userId
      ? User.findById(userId).select('reportUnlocked').lean().catch((err) => {
          console.error('[Teaser] User lookup failed, failing closed (locked):', err.message)
          return null
        })
      : null,
  ])
  return redactReportForTeaser(report, {
    teaserModeEnabled: Boolean(settings?.teaserModeEnabled),
    reportUnlocked: Boolean(user?.reportUnlocked),
  })
}

const router = Router()

// Protect all report job endpoints behind authenticated user session (prevents IDOR)
router.use(userSessionGuard)

// Per-job event bus (in-memory; single-instance safe)
const bus = (globalThis.__reportJobBus ||= new EventEmitter())
bus.setMaxListeners(50)

function pushEvent(job, stage, message, agent = null) {
  const event = { at: new Date().toISOString(), stage, message, agent }
  job.events.push(event)
  bus.emit(job.id, event)
  return event
}

// ─── Create job ──────────────────────────────────────────────────────────────
router.post('/', async (req, res) => {
  try {
    const settings = await getGlobalSettings().catch(() => null)
    if (settings?.aiPaused) {
      return res.status(503).json({
        success: false,
        code: 'AI_PAUSED',
        message: settings.maintenanceMessage || 'AI Career GPS analysis is temporarily paused for maintenance.',
      })
    }

    const { userId, sessionId, semanticProfile, precomputedResumeAgent, precomputedResumeJson, linkedinData } = req.body || {}
    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({ success: false, message: 'Valid userId is required.' })
    }

    let parsedProfile = semanticProfile
    if (typeof parsedProfile === 'string') {
      try {
        parsedProfile = JSON.parse(parsedProfile)
      } catch (_e) {
        parsedProfile = null
      }
    }

    const user = await User.findById(userId).select('isVerified answers').lean()
    if (!user) return res.status(404).json({ success: false, message: 'User not found.' })
    if (!user.isVerified) return res.status(403).json({ success: false, message: 'Email not verified.' })

    // Reset unlock/delivery flags for every new report run so re-submitted emails start locked in Teaser Mode.
    // STALE MASKING FIX: mark any previous report stale the moment a new run
    // starts, so it can never be served as this run's fresh report. (Kept in
    // DB for admin/history; reportStale + reportRunId identify it as old.)
    await User.updateOne(
      { _id: userId },
      { $set: { reportUnlocked: false, unlockedAt: null, deliveredAt: null, reportStale: true } }
    )

    const job = await ReportJob.create({
      userId,
      status: 'queued',
      events: [
        {
          at: new Date().toISOString(),
          stage: 'agents_running',
          agent: 'all',
          message: 'Deploying Resume, LinkedIn & Atlas agents in parallel…',
        },
      ],
    })
    const jobId = job._id.toString()
    costTracker.setActiveRunId(jobId, userId, sessionId || null)
    // Fire-and-forget worker — the client is streaming, not waiting on this
    processJob(jobId, userId, parsedProfile, { precomputedResumeAgent, precomputedResumeJson, linkedinData, sessionId: sessionId || null })

    return res.status(202).json({ success: true, jobId })
  } catch (err) {
    console.error('[ReportJob] create failed:', err)
    return res.status(500).json({ success: false, message: 'Failed to create report job.' })
  }
})

// ─── Worker ──────────────────────────────────────────────────────────────────
const running = (globalThis.__reportJobRunning ||= new Set())

async function processJob(jobId, userId, semanticProfile, options = {}) {
  if (running.has(jobId)) return
  running.add(jobId)

  return costTracker.runWithContext({ runId: jobId, userId, sessionId: options.sessionId || null }, async () => {
    costTracker.setActiveRunId(jobId, userId, options.sessionId || null)
    try {
      const job = await ReportJob.findById(jobId)
      if (!job) return
      job.status = 'running'
      pushEvent(job, 'job_started', 'Job started — spinning up your agent team…', 'all')
      pushEvent(job, 'agents_running', 'Deploying Resume, LinkedIn & Atlas agents in parallel…', 'all')
      await job.save()

    // ── Fast-Catch Wait Gate (Zero Fake Fallbacks) ─────────────────────────
    const targetRole =
      semanticProfile?.targetRole ||
      options.precomputedResumeAgent?.candidateSnapshot?.targetRole ||
      options.precomputedResumeJson?.target_role ||
      options.precomputedResumeJson?.candidate?.targetRole ||
      ''

    let resolvedBucketKey = null
    let resolvedMarketData = null
    const experienceYears =
      semanticProfile?.canonicalResume?.totalExperienceYears ??
      options.precomputedResumeJson?.totalExperienceYears ??
      options.precomputedResumeJson?.candidate?.totalExperienceYears ??
      null

    if (targetRole) {
      try {
        const userAnswerYoe = semanticProfile?.answers?.experience || semanticProfile?.answers?.experienceYears || ''
        const bucketRes = resolveMarketBucket({
          targetRole,
          targetJobDescription: semanticProfile?.targetJobDescription || '',
          canonicalResume: semanticProfile?.canonicalResume || options.precomputedResumeJson || null,
          experienceYears,
          userAnswerYoe,
        })
        resolvedBucketKey = bucketRes?.bucketKey || null
      } catch (_bErr) {}
    }

    if (resolvedBucketKey) {
      // Check if Fast-Catch is already in flight, or ensure bucket has >= 8 JDs
      let activeCatchPromise = inFlightFastCatch.get(resolvedBucketKey) || null
      if (!activeCatchPromise) {
        const userAnswerYoe = semanticProfile?.answers?.experience || semanticProfile?.answers?.experienceYears || ''
        const prefetchRes = await ensurePriorityMarketBucket({
          roleTitle: targetRole,
          canonicalResume: semanticProfile?.canonicalResume || options?.precomputedResumeJson || null,
          experienceYears,
          userAnswerYoe,
        })
        if (prefetchRes.started && prefetchRes.promise) {
          activeCatchPromise = prefetchRes.promise
        } else if (prefetchRes.ready && prefetchRes.marketProfile) {
          resolvedMarketData = prefetchRes
        }
      }

      if (activeCatchPromise) {
        pushEvent(job, 'market_benchmarking', `Comparing your profile against live market JDs for ${targetRole}…`, 'market')
        await job.save().catch(() => {})
        try {
          // 50s safety timeout so jobs never hang indefinitely
          const timeoutPromise = new Promise((resolve) => setTimeout(() => resolve({ status: 'timeout' }), 50000))
          const catchResult = await Promise.race([activeCatchPromise, timeoutPromise])
          console.log(`[report-jobs] Wait Gate resolved for ${resolvedBucketKey} with status:`, catchResult?.status || 'done')
          if (catchResult && catchResult.status !== 'timeout' && catchResult.marketProfile) {
            resolvedMarketData = catchResult
          }
        } catch (gateErr) {
          console.warn(`[report-jobs] Wait Gate notice for ${resolvedBucketKey}:`, gateErr.message)
        }
      }
    }

    const { aiReport } = await generateReportBundle({
      userId,
      runId: jobId,
      jobId,
      semanticProfile,
      precomputedResumeAgent: options.precomputedResumeAgent || null,
      precomputedResumeJson: options.precomputedResumeJson || null,
      precomputedLinkedinData: options.linkedinData || null,
      targetJobDescription: semanticProfile?.targetJobDescription || '',
      marketData: resolvedMarketData || null,
      onProgress: ({ stage, message, agent }) => pushEvent(job, stage, message, agent || null),
    })

    // Single terminal event WITH the payload — clients close on report_ready,
    // so it must never arrive before the report is attached.
    const cleanReport = JSON.parse(JSON.stringify(aiReport))
    cleanReport.runId = jobId
    job.aiReport = cleanReport
    job.status = 'done'
    job.degraded = Boolean(cleanReport.degraded)
    job.degradedSections = cleanReport.degradedSections || []
    job.finishedAt = new Date()
    const finalEvent = { at: new Date().toISOString(), stage: 'report_ready', message: 'Report ready.', agent: 'overall', report: cleanReport }
    job.events.push({ at: finalEvent.at, stage: finalEvent.stage, message: finalEvent.message, agent: finalEvent.agent })
    await job.save()

    // Reconcile Step 1/2 (sessionId) + Step 3 (userId) LlmCallLog entries onto User.totalCostUsd
    await costTracker.reconcileCandidateCosts({ userId, sessionId: options.sessionId || null }).catch(() => {})

    // Mark VisitorSession completed
    await VisitorSession.updateMany(
      { userId },
      { $set: { completed: true, currentPhase: 'report', currentStep: 'report', maxStepReached: 4 } }
    ).catch(() => {})

    // Fire-and-forget Forest-Green Preview Email with redacted PDF when teaserModeEnabled & !reportUnlocked
    Promise.all([User.findById(userId).lean(), getGlobalSettings()])
      .then(([u, settings]) => {
        if (u && settings?.teaserModeEnabled && !u.reportUnlocked) {
          return pdfRenderLimiter.run(() => sendCandidatePreviewEmail({ user: u, aiReport: cleanReport, settings }))
        }
      })
      .catch(() => {})

    await recordPipelineOutcome({
      runId: jobId, userId, agent: 'report_job', event: 'job_done',
      status: job.degraded ? 'degraded' : 'success',
      degradedSections: job.degradedSections,
      message: job.degraded ? `Job done degraded: ${job.degradedSections.join(', ')}` : 'Job done ok',
    })
    bus.emit(jobId, finalEvent)
  } catch (err) {
    console.error('[ReportJob] processing failed:', err.message)
    try {
      const job = await ReportJob.findById(jobId)
      if (job) {
        job.status = 'failed'
        job.error = err.message
        job.finishedAt = new Date()
        pushEvent(job, 'job_failed', err.message, 'all')
        await job.save()
        bus.emit(jobId, { at: new Date().toISOString(), stage: 'job_failed', message: err.message, agent: 'all' })
      }
      // Honest failure: old report stays stale-marked, admin gets alerted.
      await recordPipelineOutcome({
        runId: jobId, userId, agent: 'report_job', event: 'job_failed', status: 'failed',
        errorCode: err.code || 'JOB_FAILED', message: err.message,
      })
    } catch (_e) {
      /* job doc gone — nothing to do */
    }
  } finally {
    costTracker.printRunSummary(jobId)
    running.delete(jobId)
    // Free SSE listeners for this job shortly after completion
    setTimeout(() => {
      bus.removeAllListeners(jobId)
    }, 60_000)
  }
  })
}

export const runJobInBackground = processJob

// ─── Poll fallback ───────────────────────────────────────────────────────────
router.get('/:id', async (req, res) => {
  try {
    const job = await ReportJob.findById(req.params.id).select('status events aiReport error userId degraded degradedSections createdAt finishedAt').lean()
    if (!job) return res.status(404).json({ success: false, message: 'Job not found.' })

    // IDOR protection: only job owner or admin can inspect this job
    if (!req.isAdmin && String(job.userId) !== String(req.userId)) {
      return res.status(403).json({ success: false, message: 'Forbidden: You do not have permission to view this report job.' })
    }

    // NO stale fallback: only THIS job's own report counts. A previous
    // report on the User doc must never make a queued/running/failed job
    // look done. Run identity is returned so the client can verify freshness.
    job.runId = String(job._id)
    if (job.aiReport) {
      job.aiReport = await redactForRequest(job.aiReport, job.userId, req.isAdmin)
    }

    return res.status(200).json({ success: true, ...job })
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load job.' })
  }
})

// ─── SSE stream ──────────────────────────────────────────────────────────────
router.get('/:id/stream', async (req, res) => {
  const { id } = req.params
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ success: false, message: 'Invalid job id.' })
  }

  const job = await ReportJob.findById(id).select('status events aiReport userId').lean()
  if (!job) return res.status(404).json({ success: false, message: 'Job not found.' })

  // IDOR protection: only job owner or admin can stream this job
  if (!req.isAdmin && String(job.userId) !== String(req.userId)) {
    return res.status(403).json({ success: false, message: 'Forbidden: You do not have permission to view this report job.' })
  }

  // NO stale fallback (see poll handler): only this job's report is served.

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  })
  res.write(`retry: 3000\n\n`)

  const send = (event) => {
    try {
      res.write(`data: ${JSON.stringify(event)}\n\n`)
    } catch (_e) {
      /* client gone */
    }
  }

  // Replay history
  for (const event of job.events || []) send(event)

  if (job.status === 'done' && job.aiReport) {
    const safeReport = await redactForRequest(job.aiReport, job.userId, req.isAdmin)
    send({ at: new Date().toISOString(), stage: 'report_ready', message: 'Report ready.', report: safeReport })
    return res.end()
  }
  if (job.status === 'failed') {
    send({ at: new Date().toISOString(), stage: 'job_failed', message: job.error || 'Generation failed.' })
    return res.end()
  }

  const onEvent = async (event) => {
    if (event.stage === 'report_ready' && event.report && !req.isAdmin) {
      const safeReport = await redactForRequest(event.report, job.userId, req.isAdmin)
      send({ ...event, report: safeReport })
    } else {
      send(event)
    }
    if (event.stage === 'report_ready' || event.stage === 'job_failed') {
      cleanup()
      res.end()
    }
  }
  const heartbeat = setInterval(() => {
    try {
      res.write(`: hb ${Date.now()}\n\n`)
    } catch (_e) {
      cleanup()
    }
  }, 15_000)

  const cleanup = () => {
    clearInterval(heartbeat)
    bus.removeListener(id, onEvent)
  }
  bus.on(id, onEvent)
  req.on('close', cleanup)
})

export default router
