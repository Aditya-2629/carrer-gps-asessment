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
import rateLimit from 'express-rate-limit'
import { EventEmitter } from 'node:events'
import mongoose from 'mongoose'
import ReportJob from '../models/ReportJob.js'
import User from '../models/User.js'
import VisitorSession from '../models/VisitorSession.js'
import { generateReportBundle } from '../services/reportGeneration.js'
import { sendCandidatePreviewEmail } from '../utils/adminEmails.js'
import { userSessionGuard } from '../utils/userAuth.js'
import { getGlobalSettings } from '../models/AppSettings.js'
import { costTracker } from '../utils/costTracker.js'
import { redactReportAsync } from '../utils/redactReportAsync.js'
import { stampCanonicalNumbers } from '../utils/unlockedQualityFixes.js'
import { profileHashOf, profileHashCandidates } from '../utils/profileHash.js'
import { inFlightFastCatch, triggerFastCatchForBucket, ensurePriorityMarketBucket } from '../agents/resume/market/marketJdRetriever.js'
import { resolveMarketBucket } from '../agents/resume/market/marketBucketResolver.js'
import JobMarketBucket from '../models/JobMarketBucket.js'
import JobMarketVersion from '../models/JobMarketVersion.js'
import { reportJobQueue } from '../utils/reportJobQueue.js'
import {
  WORKER_ID, JOB_LEASE_MS, JOB_HEARTBEAT_MS, JOB_MAX_ATTEMPTS,
  claimFilter, claimUpdate, filterCheckpoints, isLeaseLive,
} from '../utils/reportJobResume.js'
import { recordError } from '../services/errorTracking.js'
import { regenerationUnlockReset } from '../utils/unlockGrant.js'
import { wrapRouter } from '../utils/asyncHandler.js' // Round17 async-crash class: har handler surakshit
import { sanitizeMongoInputs } from '../utils/sanitizeMongoInputs.js' // Round18 JSON-string profile sanitizer
import { holdGeneration, releaseGeneration, isGenerationRunning } from '../utils/paidLaneGuard.js'

async function redactForRequest(report, userId, isAdmin) {
  if (!report) return report
  // Admin read bhi canonical restamp ke saath (candidate wala hi number).
  if (isAdmin) return stampCanonicalNumbers(report)
  const [settings, user] = await Promise.all([
    getGlobalSettings().catch(() => ({ teaserModeEnabled: true })), // fail-closed
    userId ? User.findById(userId).select('reportUnlocked').lean().catch(() => null) : null,
  ])
  // Worker thread (22:40 freeze fix): redaction main loop par kabhi nahi.
  return redactReportAsync(report, {
    cacheKey: { id: String(userId || report?._id || report?.jobId || ''), ver: report?.updatedAt || report?.generatedAt || '' },
    teaserModeEnabled: Boolean(settings?.teaserModeEnabled),
    reportUnlocked: Boolean(user?.reportUnlocked),
  })
}

const router = Router()
wrapRouter(router) // Round17: async throw = honest 500, poora process crash nahi

// Protect all report job endpoints behind authenticated user session (prevents IDOR)
router.use(userSessionGuard)
// Rate limits (27 Dec live bug): creating a job is rare, but the loading
// screen polls job status every 2.5s. One shared 30/hour limit killed
// polling after ~75 seconds and froze candidates at 80% forever.
// Create stays strict; status/stream reads get a poll-sized budget.
// 180/hour: the loading screen's 45s self-heal re-POSTs the same answers
// (duplicate resume, no new spend — the 5/hour new-job guard below is the
// real spend limit). At 30/hour a long run's self-heal died after ~22 min.
const honest429 = (message) => (req, res) => {
  const reset = req.rateLimit?.resetTime ? new Date(req.rateLimit.resetTime).getTime() : Date.now() + 60_000
  const retryAfterSeconds = Math.max(1, Math.ceil((reset - Date.now()) / 1000))
  return res.status(429).set('Retry-After', String(retryAfterSeconds)).json({
    success: false, code: 'RATE_LIMITED', retryAfterSeconds, message,
  })
}
const createJobLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 180, standardHeaders: true, legacyHeaders: false,
  handler: honest429('Many reports are being created right now. Please wait for the countdown — your answers are saved.') })
const pollJobLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 900, standardHeaders: true, legacyHeaders: false,
  handler: honest429('Too many status checks. Please wait a moment — your report keeps running.') })

// Per-job event bus (in-memory; single-instance safe)
const bus = (globalThis.__reportJobBus ||= new EventEmitter())
bus.setMaxListeners(500) // Round31: 100 candidate ek saath stream kholein to 50 par MaxListeners warning + listener ginati ka jhootha alarm; asal cap 10/IP + 10min lifetime hai

// Candidate-visible queue position updates over the same SSE bus.
reportJobQueue.onPosition = (jobId, position) => {
  const eta = reportJobQueue.estimatedWaitSeconds(position)
  bus.emit(jobId, {
    at: new Date().toISOString(), stage: 'queued', agent: 'all',
    // Round8: sach wala wait — position bada ho to "soon" nahi bolenge.
    message: eta > 180
      ? `You are number ${position} in line. Many reports are ahead of yours — yours starts in about ${Math.ceil(eta / 60)} minutes. You can keep this page open; it will start on its own.`
      : `You are number ${position} in line — your report starts soon.`,
    queuePosition: position,
    estimatedWaitSeconds: eta,
  })
}

function pushEvent(job, stage, message, agent = null) {
  // Payload-less report_ready SSE stream band kar deta tha real terminal
  // event se pehle (22:40 root cause #1). Terminal stage sirf payload
  // ke saath emit hota hai; progress wala report_ready = composing.
  if (stage === 'report_ready') stage = 'composing'
  const event = { at: new Date().toISOString(), stage, message, agent }
  job.events.push(event)
  bus.emit(job.id, event)
  return event
}

// Same answers => same hash (canonical, key-order/volatile-proof —
// utils/profileHash.js). Refresh existing job return karega, dusra
// paid run nahi. Reuse lookup legacy hash bhi accept karta hai taaki
// purane in-flight/done jobs checkpoint matching ke saath reuse hon.

// A job in Mongo but not in this process's queue = orphaned by a deploy /
// restart mid-run. Re-queue it with the profile from the saved session so
// the candidate resumes instead of staring at a frozen loading screen.
function resumeOrphanJob(jobId, userId, parsedProfile, sessionId) {
  if (reportJobQueue.positionOf(jobId) !== -1) return false
  if (running.has(jobId)) return false
  // TeamC orphan fix: semanticProfile null (legacy/refresh job) par
  // resume rukna nahi chahiye — processJob null-safe hai aur
  // generateReportBundle user record se answers/resume load karta hai.
  // Pehle aisa job hamesha queued atka rehta tha (local restart proof).
  if (!parsedProfile) parsedProfile = {}
  if (!holdGeneration(String(userId), jobId)) return false
  const guard = (globalThis.__reportJobGuard ||= { runningByUser: new Map(), hits: new Map() })
  guard.runningByUser.set(userId, jobId)
  costTracker.setActiveRunId(jobId, userId, sessionId || null)
  const admitted = reportJobQueue.enqueue(jobId, () =>
    processJob(jobId, userId, parsedProfile, { sessionId: sessionId || null }))
  if (!admitted.accepted) { guard.runningByUser.delete(userId); releaseGeneration(String(userId), jobId); return false }
  return true
}

// ─── Create job ──────────────────────────────────────────────────────────────
router.post('/', createJobLimiter, async (req, res) => {
  try {
    const settings = await getGlobalSettings().catch(() => null)
    if (settings?.aiPaused) {
      return res.status(503).json({
        success: false,
        code: 'AI_PAUSED',
        message: settings.maintenanceMessage || 'AI Career GPS analysis is temporarily paused for maintenance.',
      })
    }

    const { userId, sessionId, semanticProfile } = req.body || {} // client precomputed*/linkedinData ignored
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
    // Round10: semanticProfile 2MB tak stored + hash hota tha; save-answers
    // par 200KB cap hai, yahan bhi wahi. Bada profile = null (bundle user
    // record se load karta hai, candidate drop nahi hota).
    if (parsedProfile && typeof parsedProfile === 'object') parsedProfile = sanitizeMongoInputs(parsedProfile) // Round18 JSON-string profile sanitizer bypass band
    if (parsedProfile != null && (typeof parsedProfile !== 'object' || Array.isArray(parsedProfile)
        || JSON.stringify(parsedProfile).length > 200000)) parsedProfile = null

    // Persist explicit LinkedIn opt-out on ReportJob.semanticProfile so orphan retries honor it.
    const _liOffSentinel = (v) => /^(n\/?a|none|null|undefined|-)$/i.test(String(v || '').trim())
    const _hasLiSlug = (v) => Boolean(String(v || '').trim().match(/linkedin\.com\/in\/([^/?#\s]+)/i)?.[1])
    const _reqLiUrl = String(
      req.body?.linkedinUrl ??
      parsedProfile?.linkedinUrl ??
      parsedProfile?.answers?.linkedin ??
      parsedProfile?.answers?.linkedinUrl ??
      // Semantic-profile shape: linkedin: { rawAnswer: '<url>' | '' }
      (typeof parsedProfile?.linkedin === 'string' ? parsedProfile.linkedin : parsedProfile?.linkedin?.rawAnswer) ??
      ''
    ).trim()
    const _hasSemanticLinkedinAnswer = Boolean(parsedProfile && typeof parsedProfile === 'object' &&
      parsedProfile.linkedin && typeof parsedProfile.linkedin === 'object' &&
      Object.prototype.hasOwnProperty.call(parsedProfile.linkedin, 'rawAnswer'))
    const _explicitSkipLi =
      req.body?.skipLinkedin === true ||
      req.body?.skipLinkedin === 'true' ||
      parsedProfile?.skipLinkedin === true ||
      parsedProfile?.answers?.skipLinkedin === true ||
      parsedProfile?.answers?.skipLinkedin === 'true' ||
      (_reqLiUrl === '' && _hasSemanticLinkedinAnswer) ||
      (_reqLiUrl === '' && (parsedProfile?.answers && (Object.prototype.hasOwnProperty.call(parsedProfile.answers, 'linkedin') || Object.prototype.hasOwnProperty.call(parsedProfile.answers, 'linkedinUrl')))) ||
      (_reqLiUrl !== '' && (_liOffSentinel(_reqLiUrl) || !_hasLiSlug(_reqLiUrl)))
    if (_explicitSkipLi) {
      parsedProfile = {
        ...(parsedProfile && typeof parsedProfile === 'object' ? parsedProfile : {}),
        skipLinkedin: true,
        linkedinUrl: '',
      }
      if (parsedProfile.answers && typeof parsedProfile.answers === 'object') {
        parsedProfile.answers.skipLinkedin = true
        parsedProfile.answers.linkedin = ''
        parsedProfile.answers.linkedinUrl = ''
      }
    }

    // Idempotency (25 Dec 2026 race fix): reserve SYNCHRONOUSLY before any
    // await, so concurrent duplicate POSTs cannot both pass the check.
    // DB backstop: ReportJob.activeKey unique sparse index (11000 below).
    // Duplicate check runs BEFORE the 5/hour hit counter (critic finding:
    // a duplicate must not burn the user's hourly allowance).
    const guard = (globalThis.__reportJobGuard ||= { runningByUser: new Map(), hits: new Map() })
    const existingJobId = guard.runningByUser.get(userId)
    if (existingJobId && existingJobId !== 'reserving') {
      return res.status(202).json({ success: true, jobId: existingJobId, duplicate: true, queuePosition: reportJobQueue.positionOf(existingJobId) })
    }
    if (existingJobId === 'reserving') {
      // Twin request is mid-create; DB index will hand us the same job.
      const twin = await ReportJob.findOne({ activeKey: String(userId) }).select('_id').lean().catch(() => null)
      if (twin) return res.status(202).json({ success: true, jobId: twin._id.toString(), duplicate: true, queuePosition: reportJobQueue.positionOf(twin._id.toString()) })
      return res.status(409).set('Retry-After', '3').json({ success: false, code: 'JOB_CREATING', message: 'Your report is being created — please wait a moment and try again.' })
    }
    guard.runningByUser.set(userId, 'reserving')
    const releaseReservation = () => {
      if (guard.runningByUser.get(userId) === 'reserving') guard.runningByUser.delete(userId)
    }
    const nowMs = Date.now()
    const hits = (guard.hits.get(userId) || []).filter((t) => nowMs - t < 3600e3)
    // 5/hour guard reuse checks ke BAAD lagta hai: done/running job ka
    // refresh kabhi 429 nahi khayega jab report pehle se maujood hai.
    const user = await User.findById(userId).select('isVerified answers reportProfileHash reportStaleAt').lean()
    if (!user) { releaseReservation(); return res.status(404).json({ success: false, message: 'User not found.' }) }
    if (!user.isVerified) { releaseReservation(); return res.status(403).json({ success: false, message: 'Email not verified.' }) }

    // Refresh / resume (27 Dec live bug): same saved answers must return the
    // existing job — running, orphaned-by-restart, or already done — never a
    // second paid run and never a frozen loader.
    const profileHash = profileHashOf(parsedProfile)
    const latestJob = await ReportJob.findOne({ userId }).sort({ createdAt: -1 })
      .select('_id status profileHash semanticProfile sessionId').lean().catch(() => null)
    if (latestJob && (latestJob.status === 'queued' || latestJob.status === 'running')) {
      const jid = latestJob._id.toString()
      // Backfill the stored profile for jobs created before it was saved.
      if (!latestJob.semanticProfile && parsedProfile) {
        await ReportJob.updateOne({ _id: jid }, { $set: { semanticProfile: parsedProfile, sessionId: sessionId || null } }).catch(() => {})
      }
      const resumed = resumeOrphanJob(jid, userId, parsedProfile || latestJob.semanticProfile, sessionId || latestJob.sessionId)
      guard.runningByUser.set(userId, jid)
      return res.status(202).json({ success: true, jobId: jid, duplicate: true, resumed, queuePosition: reportJobQueue.positionOf(jid) })
    }
    const hashCandidates = profileHashCandidates(parsedProfile)
    if (latestJob && latestJob.status === 'done' && profileHash && hashCandidates.includes(latestJob.profileHash)) {
      // Done-but-reportless job loader ko hamesha ke liye atka deta tha;
      // aiReport hai tabhi done reuse, warna neeche fresh path.
      const hasReport = await ReportJob.exists({ _id: latestJob._id, aiReport: { $ne: null } }).catch(() => null)
      if (!hasReport) {
        // fall through to completed-report reuse / fresh create below
      } else {
      releaseReservation()
      if (user.reportStaleAt) await User.updateOne({ _id: userId }, { $set: { reportStaleAt: null } }).catch(() => {})
      return res.status(202).json({ success: true, jobId: latestJob._id.toString(), duplicate: true, done: true, queuePosition: -1 })
      }
    }
    // Completed-report reuse: an earlier finished job for the exact same
    // profile (same answers) is returned as-is — a refresh or re-submit
    // after a deploy must not start (and bill) a second full pipeline.
    if (profileHash) {
      const doneJob = await ReportJob.findOne({ userId, status: 'done', profileHash: { $in: hashCandidates }, aiReport: { $ne: null } })
        .sort({ createdAt: -1 }).select('_id').lean().catch(() => null)
      if (doneJob) {
        releaseReservation()
        if (user.reportStaleAt) await User.updateOne({ _id: userId }, { $set: { reportStaleAt: null } }).catch(() => {})
        return res.status(202).json({ success: true, jobId: doneJob._id.toString(), duplicate: true, done: true, reused: true, queuePosition: -1 })
      }
    }
    // Cross-lane reuse: a fresh report generated by the direct lane
    // for this exact profile is current — materialize a done job
    // from it instead of a second paid generation.
    if (profileHash && user.reportProfileHash && hashCandidates.includes(user.reportProfileHash)) {
      const fresh = await User.findById(userId).select('aiReport').lean().catch(() => null)
      if (fresh?.aiReport) {
        const doneJob = await ReportJob.create({
          userId, profileHash, semanticProfile: parsedProfile || null,
          sessionId: sessionId || null, status: 'done', aiReport: fresh.aiReport,
          events: [{ at: new Date().toISOString(), stage: 'report_ready', agent: 'overall', message: 'Report ready.' }],
        }).catch(() => null)
        if (doneJob) {
          releaseReservation()
          if (user.reportStaleAt) await User.updateOne({ _id: userId }, { $set: { reportStaleAt: null } }).catch(() => {})
          return res.status(202).json({ success: true, jobId: doneJob._id.toString(), duplicate: true, done: true, reused: true, queuePosition: -1 })
        }
      }
    }
    // Cross-lane concurrency: direct generate/stream already running
    // for this candidate — a job now would double paid generation and
    // burn a second coupon-regeneration count. Honest 409 + countdown;
    // the loader self-heal re-POSTs and then reuses the fresh report.
    if (isGenerationRunning(String(userId))) {
      releaseReservation()
      return res.status(409).set('Retry-After', '30').json({
        success: false, code: 'GENERATION_IN_PROGRESS', retryAfterSeconds: 30,
        message: 'Your report is already being made — please wait for it to finish.',
      })
    }
    if (hits.length >= 5) {
      releaseReservation()
      const retryAfterSeconds = Math.max(1, Math.ceil((hits[0] + 3600e3 - nowMs) / 1000))
      return res.status(429).set('Retry-After', String(retryAfterSeconds)).json({ success: false, code: 'RATE_LIMITED', retryAfterSeconds, message: `You have created several reports in the last hour. Please wait about ${Math.ceil(retryAfterSeconds / 60)} minutes — your saved answers stay safe.` })
    }
    hits.push(nowMs); guard.hits.set(userId, hits)

    // Reset unlock/delivery flags for every new report run so re-submitted emails start locked in Teaser Mode.
    // Round 4 safe default: coupon grant 2 regeneration tak preserve
    // (utils/unlockGrant.js), call/admin unlock reset hi rehta hai.
    const unlockUser = await User.findById(userId).select('reportUnlocked unlockedAt accessGrant').lean().catch(() => null)
    const unlockReset = regenerationUnlockReset(unlockUser, { countRegeneration: true })
    await User.updateOne(
      { _id: userId },
      { $set: unlockReset.fields }
    ).catch(() => {})

    let job
    try {
      job = await ReportJob.create({
        userId,
        profileHash,
        semanticProfile: parsedProfile || null,
        sessionId: sessionId || null,
        status: 'queued',
        activeKey: String(userId),
        events: [
          {
            at: new Date().toISOString(),
            stage: 'queued',
            agent: 'all',
            message: 'Your report is in line — starting shortly…',
          },
        ],
      })
    } catch (createErr) {
      releaseReservation()
      if (createErr?.code === 11000) {
        // DB idempotency: another active job for this user already exists.
        const twin = await ReportJob.findOne({ activeKey: String(userId) }).select('_id createdAt').lean().catch(() => null)
        // Restart recovery: a job stuck queued/running >30 min with no
        // in-process queue entry is dead — clear it so the user is not
        // blocked forever, then ask client to retry (fresh create).
        if (twin) {
          const jid = twin._id.toString()
          const resumed = resumeOrphanJob(jid, userId, parsedProfile, sessionId)
          guard.runningByUser.set(userId, jid)
          return res.status(202).json({ success: true, jobId: jid, duplicate: true, resumed, queuePosition: reportJobQueue.positionOf(jid) })
        }
      }
      throw createErr
    }
    const jobId = job._id.toString()
    holdGeneration(String(userId), jobId)
    guard.runningByUser.set(userId, jobId) // duplicate submit = same job
    costTracker.setActiveRunId(jobId, userId, sessionId || null)
    // FIFO queue + semaphore (25 Dec): bounded running jobs, visible
    // position for waiters, 429 + Retry-After only when queue is full.
    const admitted = reportJobQueue.enqueue(jobId, () =>
      processJob(jobId, userId, parsedProfile, { sessionId: sessionId || null }))
    if (!admitted.accepted) {
      // Queue-full par report bana hi nahi — coupon ki preserved
      // regeneration count burn nahi hogi, purani state wapas.
      if (unlockUser) {
        await User.updateOne(
          { _id: userId },
          { $set: { reportUnlocked: Boolean(unlockUser.reportUnlocked), unlockedAt: unlockUser.unlockedAt || null, accessGrant: unlockUser.accessGrant || null } }
        ).catch(() => {})
      }
      guard.runningByUser.delete(userId)
      releaseGeneration(String(userId), jobId)
      await ReportJob.deleteOne({ _id: jobId }).catch(() => {})
      return res.status(429).set('Retry-After', String(admitted.retryAfterSeconds)).json({
        success: false, code: 'QUEUE_FULL', retryAfterSeconds: admitted.retryAfterSeconds,
        message: 'Many reports are in the queue — please try again after a short while.',
      })
    }
    if (admitted.position > 0) {
      pushEvent(job, 'queued', `You are number ${admitted.position} in line — your report starts soon.`, 'all')
      await job.save().catch(() => {})
      bus.emit(jobId, { at: new Date().toISOString(), stage: 'queued', message: `You are number ${admitted.position} in line.`, agent: 'all', queuePosition: admitted.position })
    }

    return res.status(202).json({ success: true, jobId, queuePosition: admitted.position, estimatedWaitSeconds: admitted.estimatedWaitSeconds ?? reportJobQueue.estimatedWaitSeconds(admitted.position) })
  } catch (err) {
    console.error('[ReportJob] create failed:', err)
    const g = globalThis.__reportJobGuard
    if (g) for (const [u, j] of g.runningByUser) if (j === 'reserving') g.runningByUser.delete(u)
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
    let heartbeatTimer = null
    let generatedReport = null // done-guard: report ban gaya to throw status failed nahi karega
    let terminalEmitted = false
    try {
      // Atomic lease claim (27 Dec night): deploy overlap / watchdog
      // refork mein do worker ek job utha sakte hain — claim sirf ek
      // jeetega, dusra bina paid call kiye wapas jayega. Freeze mein
      // graceful possible nahi; lease expire + checkpoint hi resume hai.
      const job = await ReportJob.findOneAndUpdate(
        claimFilter(jobId), claimUpdate(), { new: true },
      )
      if (!job) {
        const existing = await ReportJob.findById(jobId).select('status aiReport workerId').lean().catch(() => null)
        if (existing?.status === 'done' && existing.aiReport) {
          console.log(`[ReportJob] job ${jobId} already done — reusing completed report, 0 LLM calls.`)
        } else {
          console.log(`[ReportJob] job ${jobId} owned by another live worker — not re-running, 0 LLM calls.`)
        }
        return
      }
      if ((job.attempts || 0) > JOB_MAX_ATTEMPTS) {
        job.status = 'failed'
        job.activeKey = undefined
        job.workerId = null
        job.leaseExpiresAt = null
        job.error = 'Your report could not be completed after several tries. Please try again.'
        pushEvent(job, 'job_failed', job.error, 'all')
        await job.save().catch(() => {})
        bus.emit(jobId, { at: new Date().toISOString(), stage: 'job_failed', message: job.error, agent: 'all' })
        return
      }
      if ((job.attempts || 0) > 1) {
        console.log(`[ReportJob] job ${jobId} resumed attempt=${job.attempts} checkpoints=${Object.keys(job.checkpoints || {}).join(',') || 'none'}`)
        pushEvent(job, 'resumed', 'Your report is continuing from where it stopped.', 'all')
      }
      heartbeatTimer = setInterval(() => {
        ReportJob.updateOne(
          { _id: jobId, workerId: WORKER_ID },
          { $set: { heartbeatAt: new Date(), leaseExpiresAt: new Date(Date.now() + JOB_LEASE_MS) } },
        ).catch(() => {})
      }, JOB_HEARTBEAT_MS)
      heartbeatTimer.unref?.()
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
        pushEvent(job, 'market_benchmarking', `Comparing your profile with 100 real market JDs (${targetRole})…`, 'market')
        await job.save().catch(() => {})
        try {
          // 120s safety timeout so jobs never hang indefinitely
          // Free batch-10 JD analysis measures 30-40s and the scrape streams
          // in parallel; 50s cut the gate before 35 JDs were analysed.
          const timeoutPromise = new Promise((resolve) => setTimeout(() => resolve({ status: 'timeout' }), 120000))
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

    const genStartedAt = Date.now()
    const memStart = process.memoryUsage()
    console.log(`[ReportJob] stage=generation start job=${jobId} rssMB=${Math.round(memStart.rss / 1048576)} heapMB=${Math.round(memStart.heapUsed / 1048576)}`)
    const { aiReport } = await generateReportBundle({
      userId,
      runId: jobId,
      jobId,
      semanticProfile,
      skipLinkedin: Boolean(semanticProfile?.skipLinkedin === true || semanticProfile?.answers?.skipLinkedin === true || semanticProfile?.answers?.skipLinkedin === 'true' ||
        (semanticProfile?.linkedin && typeof semanticProfile.linkedin === 'object' &&
          Object.prototype.hasOwnProperty.call(semanticProfile.linkedin, 'rawAnswer') &&
          !String(semanticProfile.linkedin.rawAnswer || '').trim().match(/linkedin\.com\/in\/([^/?#\s]+)/i)?.[1])),
      targetJobDescription: semanticProfile?.targetJobDescription || '',
      marketData: resolvedMarketData || null,
      onProgress: ({ stage, message, agent }) => pushEvent(job, stage, message, agent || null),
      // Stage checkpoints: finished paid lanes survive a deploy restart and
      // are reused on orphan resume instead of re-billing the pipeline.
      checkpoints: filterCheckpoints(job.checkpoints, job.profileHash),
      onCheckpoint: async (stage, data) => {
        await ReportJob.updateOne(
          { _id: jobId, workerId: WORKER_ID },
          { $set: { [`checkpoints.${stage}`]: { at: new Date().toISOString(), profileHash: job.profileHash || '', data } } }
        )
        console.log(`[ReportJob] checkpoint saved job=${jobId} stage=${stage}`)
      },
    })

    generatedReport = aiReport
    const memEnd = process.memoryUsage()
    console.log(`[ReportJob] stage=generation end job=${jobId} ms=${Date.now() - genStartedAt} rssMB=${Math.round(memEnd.rss / 1048576)} heapMB=${Math.round(memEnd.heapUsed / 1048576)}`)
    // Single terminal event WITH the payload — clients close on
    // report_ready, so it must never arrive before the report is
    // attached. Done save ke TURANT baad emit; side effects (cost
    // reconcile / VisitorSession / preview PDF+email) baad mein async,
    // status ya candidate ko kabhi block nahi karte (22:40 fix).
    // Deep JSON clone hata diya: bada report main thread par sync
    // stringify+parse freeze-risk tha, Mongoose Mixed khud serialize
    // karta hai.
    const cleanReport = aiReport
    job.aiReport = cleanReport
    job.status = 'done'
    job.activeKey = undefined // free the idempotency slot
    job.workerId = null
    job.leaseExpiresAt = null
    const finalEvent = { at: new Date().toISOString(), stage: 'report_ready', message: 'Report ready.', agent: 'overall', report: cleanReport }
    job.events.push({ at: finalEvent.at, stage: finalEvent.stage, message: finalEvent.message, agent: finalEvent.agent })
    // Done-save retry: ek Mongo hiccup done job ko failed nahi karega.
    let saveErr = null
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        const saveStartedAt = Date.now()
        await job.save()
        console.log(`[ReportJob] stage=done_save end job=${jobId} attempt=${attempt} ms=${Date.now() - saveStartedAt}`)
        saveErr = null
        break
      } catch (e) {
        saveErr = e
        console.warn(`[ReportJob] done-save attempt ${attempt} failed job=${jobId}: ${e.message}`)
        if (attempt < 3) await new Promise((r) => setTimeout(r, attempt * 1000))
      }
    }
    if (saveErr) {
      // Report User.aiReport par pehle se saved hai (generateReportBundle
      // ke andar); candidate ko report phir bhi milega, admin flag log.
      console.error(`[ReportJob] done-save exhausted job=${jobId}: ${saveErr.message} — emitting report_ready from memory, status DB mein purana reh sakta hai`)
      void recordError({ step: 'diagnosis', code: 'REPORT_DONE_SAVE_FAILED', userId, reportRef: jobId, message: saveErr.message, meta: { via: 'report_job' } })
    }
    bus.emit(jobId, finalEvent)
    terminalEmitted = true
    console.log(`[ReportJob] stage=terminal_emit job=${jobId} report_ready payload ke saath`)

    // Side effects — emit ke baad, fire-and-forget, kabhi block nahi.
    costTracker.reconcileCandidateCosts({ userId, sessionId: options.sessionId || null }).catch(() => {})
    VisitorSession.updateMany(
      { userId },
      { $set: { completed: true, currentPhase: 'report', currentStep: 'report', maxStepReached: 4 } }
    ).catch(() => {})
    Promise.all([User.findById(userId).lean(), getGlobalSettings()])
      .then(([u, settings]) => {
        if (u && settings?.teaserModeEnabled && !u.reportUnlocked) {
          // NO outer pdfRenderLimiter wrap (load audit 27 Dec): inner
          // render bounded hai, outer wrap deadlock karta tha.
          return sendCandidatePreviewEmail({ user: u, aiReport: cleanReport, settings })
        }
      })
      .catch(() => {})
  } catch (err) {
    console.error('[ReportJob] processing failed:', err.message)
    // Capture (25 Dec): a report job's final failure — even if it breaks
    // outside the LLM gateway, it will show on the Errors page. Flow is the same.
    void recordError({
      step: 'diagnosis', code: 'REPORT_GENERATION_FAILED', userId,
      reportRef: jobId, message: err?.message || String(err),
      meta: { via: 'report_job' },
    })
    try {
      const job = await ReportJob.findById(jobId)
      // Done-guard (22:40 root cause #3): report ban gaya / DB mein done
      // hai to post-generation throw status ko failed NAHI karega.
      if (generatedReport || (job && job.status === 'done' && job.aiReport)) {
        console.warn(`[ReportJob] post-generation throw job=${jobId} — done-guard: status failed nahi hoga (${err.message})`)
        if (!terminalEmitted && (generatedReport || job?.aiReport)) {
          bus.emit(jobId, { at: new Date().toISOString(), stage: 'report_ready', message: 'Report ready.', agent: 'overall', report: generatedReport || job.aiReport })
        }
      } else if (job) {
        job.status = 'failed'
        job.activeKey = undefined // free the idempotency slot
        job.workerId = null
        job.leaseExpiresAt = null
        job.error = err.message
        pushEvent(job, 'job_failed', err.message, 'all')
        await job.save()
        bus.emit(jobId, { at: new Date().toISOString(), stage: 'job_failed', message: err.message, agent: 'all' })
      }
    } catch (_e) {
      /* job doc gone — nothing to do */
    }
  } finally {
    if (heartbeatTimer) clearInterval(heartbeatTimer)
    costTracker.printRunSummary(jobId)
    running.delete(jobId)
    // Team1: clear the idempotency guard so the next legit job does not get stuck
    releaseGeneration(String(userId), jobId)
    const guard = globalThis.__reportJobGuard
    if (guard) for (const [u, j] of guard.runningByUser) if (j === jobId) guard.runningByUser.delete(u)
    // Free SSE listeners for this job shortly after completion
    setTimeout(() => {
      bus.removeAllListeners(jobId)
    }, 60_000)
  }
  })
}

export const runJobInBackground = processJob

// ─── Orphan self-heal (27 Dec, second live hit; lease upgrade raat ko) ─────
// Deploy/watchdog restart job ko orphan karta hai. Pehle 90s grace tha
// taaki old+new instance double paid run na karein; ab atomic lease claim
// wohi suraksha deta hai, isiliye resume turant ho sakta hai — claim
// haarna wala worker bina paid call wapas jata hai. Poll path watching
// candidate ko, sweep tab-band candidate ko heal karta hai. Dono job par
// stored profile use karte hain; checkpoint finished lanes free rakhta hai.
const _orphanRequeueGuard = (globalThis.__orphanRequeueGuard ||= new Map()) // jobId -> { lastAt, count }

async function maybeResumeOrphan(job) {
  if (!job || (job.status !== 'queued' && job.status !== 'running')) return false
  if (isLeaseLive(job)) return false // live worker chala raha hai
  const jid = String(job._id)
  if (reportJobQueue.positionOf(jid) !== -1) return false
  if (running.has(jid)) return false

  // Per-job backoff guard: never re-queue the same orphan every 4s poll tick.
  const now = Date.now()
  const memState = _orphanRequeueGuard.get(jid) || { lastAt: 0, count: 0 }
  if (now - memState.lastAt < 15_000) return false

  const dbAttempts = Math.max(Number(job.attempts || 0), Number(job.orphanRequeueCount || 0), memState.count)
  if (dbAttempts >= JOB_MAX_ATTEMPTS) {
    const errMsg = `Job exceeded retry limit (${dbAttempts}/${JOB_MAX_ATTEMPTS}) after server restart. Please retry.`
    console.warn(`[ReportJob] orphan job ${jid} reached max attempts (${dbAttempts}/${JOB_MAX_ATTEMPTS}) — marking failed`)
    await ReportJob.updateOne(
      { _id: job._id, status: { $in: ['queued', 'running'] } },
      {
        $set: { status: 'failed', workerId: null, leaseExpiresAt: null, error: errMsg },
        $unset: { activeKey: '' },
      },
    ).catch(() => {})
    _orphanRequeueGuard.delete(jid)
    bus.emit(jid, { at: new Date().toISOString(), stage: 'job_failed', message: errMsg, agent: 'all' })
    return false
  }

  // Atomically claim & increment orphanRequeueCount in Mongo before re-queueing.
  const updated = await ReportJob.findOneAndUpdate(
    {
      _id: job._id,
      status: { $in: ['queued', 'running'] },
      $or: [
        { leaseExpiresAt: { $exists: false } },
        { leaseExpiresAt: null },
        { leaseExpiresAt: { $lte: new Date(now) } },
      ],
    },
    {
      $inc: { orphanRequeueCount: 1 },
      $set: { status: 'queued', workerId: null, leaseExpiresAt: null },
    },
    { new: true },
  ).catch(() => null)

  if (!updated) return false
  const nextAttempt = Math.max(Number(updated.attempts || 0), Number(updated.orphanRequeueCount || 0))
  _orphanRequeueGuard.set(jid, { lastAt: now, count: nextAttempt })

  if (nextAttempt > JOB_MAX_ATTEMPTS) {
    const errMsg = `Job exceeded retry limit (${JOB_MAX_ATTEMPTS}/${JOB_MAX_ATTEMPTS}) after server restart. Please retry.`
    await ReportJob.updateOne(
      { _id: job._id },
      { $set: { status: 'failed', workerId: null, leaseExpiresAt: null, error: errMsg }, $unset: { activeKey: '' } },
    ).catch(() => {})
    _orphanRequeueGuard.delete(jid)
    bus.emit(jid, { at: new Date().toISOString(), stage: 'job_failed', message: errMsg, agent: 'all' })
    return false
  }

  const resumed = resumeOrphanJob(jid, String(job.userId), job.semanticProfile, job.sessionId)
  if (resumed) console.log(`[ReportJob] orphan job ${jid} re-queued after restart (attempt=${nextAttempt}/${JOB_MAX_ATTEMPTS})`)
  return resumed
}

async function sweepOrphanJobs() {
  try {
    if (mongoose.connection.readyState !== 1) return
    // No 2h window: queue mein 2h se zyada wait kiya job bhi restart ke
    // baad lost nahi hona chahiye. Oldest first (FIFO), lease-expired hi.
    // Chunked sweep (22:40 freeze fix): pehle halki list (semanticProfile
    // bada hota hai — 50 ek saath load karna boot par bojh tha), phir
    // ek-ek job ka profile laakar yield ke saath resume.
    const stale = await ReportJob.find({
      status: { $in: ['queued', 'running'] },
      $or: [
        { leaseExpiresAt: { $exists: false } },
        { leaseExpiresAt: null },
        { leaseExpiresAt: { $lte: new Date() } },
      ],
    }).sort({ createdAt: 1 }).limit(10)
      .select('_id status userId sessionId leaseExpiresAt').lean()
    for (const stub of stale) {
      const job = await ReportJob.findById(stub._id)
        .select('_id status userId semanticProfile sessionId leaseExpiresAt attempts orphanRequeueCount').lean().catch(() => null)
      if (job) await maybeResumeOrphan(job)
      await new Promise((r) => setImmediate(r)) // event loop ko saans
    }
  } catch (_e) { /* next sweep retries */ }
}
// Boot ke turant baad ek sweep (Mongo ready hone par hi chalega), phir
// har 60s — lease 60s ka hai, isiliye watchdog kill ke baad resume
// zyada se zyada ~2 min mein queue mein wapas aata hai.
// Boot par defer: pehla sweep 25s baad (lease 60s ka hai, candidate
// poll path maybeResumeOrphan turant chalata hai) — boot ke pehle
// seconds mein heavy kaam heartbeat ko starve nahi karega.
setTimeout(sweepOrphanJobs, 25_000).unref?.()
setInterval(sweepOrphanJobs, 60_000).unref?.()

/**
 * Graceful shutdown (normal deploy/SIGTERM): queue pump band, is process
 * ke running jobs wapas 'queued' + lease clear — next boot sweep unhe
 * checkpoint se resume karega. Freeze/SIGKILL mein ye chal hi nahi sakta;
 * wahan lease expiry + sweep hi rasta hai (sach, chhupaya nahi).
 */
export async function releaseRunningJobsForShutdown() {
  reportJobQueue.stop()
  const ids = [...running]
  if (!ids.length) return 0
  const res = await ReportJob.updateMany(
    { _id: { $in: ids }, workerId: WORKER_ID, status: 'running' },
    {
      $set: { status: 'queued', workerId: null, leaseExpiresAt: null },
      $push: { events: { at: new Date().toISOString(), stage: 'queued', agent: 'all', message: 'Your report is continuing — it will resume in a moment.' } },
    },
  ).catch(() => null)
  console.log(`[ReportJob] graceful shutdown: ${res?.modifiedCount ?? 0} running job(s) released for resume`)
  return res?.modifiedCount ?? 0
}

// ─── Poll fallback ───────────────────────────────────────────────────────────
router.get('/:id', pollJobLimiter, async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ success: false, message: 'Invalid job id.' })
  }
  try {
    // Round8 load: pehle har 2.5s poll semanticProfile (bada doc) Mongo se
    // load karta tha, chahe lease live ho. Ab light select pehle; profile
    // sirf tab jab orphan-resume sach mein chahiye.
    const job = await ReportJob.findById(req.params.id).select('status events aiReport error userId leaseExpiresAt').lean()
    if (!job) return res.status(404).json({ success: false, message: 'Job not found.' })

    // IDOR protection: only job owner or admin can inspect this job
    if (!req.isAdmin && String(job.userId) !== String(req.userId)) {
      return res.status(403).json({ success: false, message: 'Forbidden: You do not have permission to view this report job.' })
    }

    // Team1 wire-up: stale fallback REMOVED — if the job is not done, never mark
    // an old aiReport as "done" (a wrong-resume report breaks trust).

    if ((job.status === 'queued' || job.status === 'running') && !isLeaseLive(job)
        && reportJobQueue.positionOf(String(job._id)) === -1 && !running.has(String(job._id))) {
      const full = await ReportJob.findById(req.params.id).select('status userId semanticProfile sessionId leaseExpiresAt attempts orphanRequeueCount').lean().catch(() => null)
      if (full) await maybeResumeOrphan(full)
    }
    delete job.leaseExpiresAt
    // Round12: job.error + job_failed event message internal err.message
    // candidate ko jaata tha (Round11 stream fix ka bacha hissa). DB mein
    // asal error admin ke liye rehta hai, candidate egress generic.
    if (!req.isAdmin) {
      if (job.error) job.error = 'Generation failed. Please try again.'
      if (Array.isArray(job.events)) {
        job.events = job.events.map((e) => (e.stage === 'job_failed'
          ? { ...e, message: 'Generation failed. Please try again.' } : e))
      }
    }
    // Events har poll poore jaate the (badhta array, 100 user x 2.5s).
    // Frontend ko progress ke liye recent history kaafi hai.
    if (Array.isArray(job.events) && job.events.length > 60) job.events = job.events.slice(-60)

    if (job.aiReport) {
      job.aiReport = await redactForRequest(job.aiReport, job.userId, req.isAdmin)
    }

    const queuePosition = reportJobQueue.positionOf(String(job._id))
    return res.status(200).json({ success: true, ...job, queuePosition, estimatedWaitSeconds: reportJobQueue.estimatedWaitSeconds(queuePosition) })
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load job.' })
  }
})

// ─── SSE stream ──────────────────────────────────────────────────────────────
// Round9: SSE stream par lifetime/concurrent cap nahi tha — stuck job par
// heartbeat hamesha chalta, ek IP hazaaron stream khol sakta tha (poll
// limiter sirf open ginata hai). Candidate ka 1 stream normal hai;
// 10/IP + 10min lifetime (EventSource khud reconnect karta hai, poll
// fallback bhi hai) user ko drop nahi karta.
const sseByIp = new Map()
const SSE_MAX_PER_IP = 10
const SSE_MAX_LIFETIME_MS = 10 * 60 * 1000

router.get('/:id/stream', pollJobLimiter, async (req, res) => {
  // Round16 gambheer: Express4 async handler throw = unhandledRejection
  // = crashExit poora process. DB hiccup stream-open par server restart
  // kar deta tha. Poora handler try/catch mein, honest 500/close.
  try {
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

  // Team1 wire-up: stale fallback REMOVED (on stream too) — same rule as poll above.

  const sseIp = String(req.ip || req.socket?.remoteAddress || 'unknown')
  if ((sseByIp.get(sseIp) || 0) >= SSE_MAX_PER_IP) {
    return res.status(429).json({ success: false, code: 'RATE_LIMITED', retryAfterSeconds: 60, message: 'Too many live connections. Your report is safe — please wait a minute and try again.' })
  }
  sseByIp.set(sseIp, (sseByIp.get(sseIp) || 0) + 1)
  let sseReleased = false
  const releaseSse = () => {
    if (sseReleased) return
    sseReleased = true
    const n = (sseByIp.get(sseIp) || 1) - 1
    if (n <= 0) sseByIp.delete(sseIp); else sseByIp.set(sseIp, n)
  }
  res.on('close', releaseSse)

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

  // Replay history — purane payload-less report_ready events replay
  // nahi honge (woh stream band karne wale jhoothe terminal the).
  for (const event of (job.events || []).slice(-60)) { // Round16: poll jaisa hi replay cap
    if (event.stage === 'report_ready' && !event.report) continue
    // Round12: replay mein bhi internal job_failed message generic.
    send(!req.isAdmin && event.stage === 'job_failed'
      ? { ...event, message: 'Generation failed. Please try again.' } : event)
  }

  if (job.status === 'done' && job.aiReport) {
    const safeReport = await redactForRequest(job.aiReport, job.userId, req.isAdmin)
    send({ at: new Date().toISOString(), stage: 'report_ready', message: 'Report ready.', report: safeReport })
    return res.end()
  }
  if (job.status === 'failed') {
    send({ at: new Date().toISOString(), stage: 'job_failed', message: req.isAdmin ? (job.error || 'Generation failed.') : 'Generation failed. Please try again.' })
    return res.end()
  }

  // Round17: onEvent async hai aur EventEmitter uska promise ignore
  // karta hai — redact throw = unhandledRejection = poora process
  // crash (handler ke try/catch se bahar, kyunki ye baad mein chalta
  // hai). Poora callback try/catch mein; redact fail par unredacted
  // report kabhi nahi, honest generic error + stream band (candidate
  // poll fallback se report le lega).
  const onEvent = async (event) => {
    try {
      if (event.stage === 'job_failed' && !req.isAdmin) {
        send({ ...event, message: 'Generation failed. Please try again.' })
      } else if (event.stage === 'report_ready' && event.report && !req.isAdmin) {
        const safeReport = await redactForRequest(event.report, job.userId, req.isAdmin)
        send({ ...event, report: safeReport })
      } else {
        send(event)
      }
      // Stream sirf asli terminal par band: report_ready payload ke saath,
      // ya job_failed. Payload-less report_ready kabhi band nahi karega.
      if ((event.stage === 'report_ready' && event.report) || event.stage === 'job_failed') {
        cleanup()
        try { res.end() } catch { /* client gone */ }
      }
    } catch (err) {
      console.error('[ReportJob] stream event fail (process surakshit):', err?.message || err)
      send({ at: new Date().toISOString(), stage: 'job_failed', message: 'Generation failed. Please try again.' })
      cleanup()
      try { res.end() } catch { /* client gone */ }
    }
  }
  const heartbeat = setInterval(() => {
    try {
      res.write(`: hb ${Date.now()}\n\n`)
    } catch (_e) {
      cleanup()
    }
  }, 15_000)

  const lifetime = setTimeout(() => { cleanup(); try { res.end() } catch {} }, SSE_MAX_LIFETIME_MS)
  lifetime.unref?.()
  const cleanup = () => {
    clearInterval(heartbeat)
    clearTimeout(lifetime)
    bus.removeListener(id, onEvent)
    releaseSse()
  }
  bus.on(id, onEvent)
  req.on('close', cleanup)
  } catch (err) {
    console.error('[ReportJob] stream open failed:', err?.message || err)
    if (!res.headersSent) return res.status(500).json({ success: false, message: 'Failed to open report stream. Please try again.' })
    try { res.end() } catch {}
  }
})

export default router
