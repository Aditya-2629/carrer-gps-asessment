/**
 * Resume Agent Controller — Career GPS
 *
 * Handles deterministic canonical parsing and evaluation endpoints for resume uploads.
 * Wires priority Market JD Fast-Sprint scraping directly into upload at T = 0s.
 */
import { ResumeAgent } from '../agents/resume/index.js'
import { ensurePriorityMarketBucket } from '../agents/resume/market/marketJdRetriever.js'
import { costTracker } from '../utils/costTracker.js'
import { acquirePaidLane, paidLane429 } from '../utils/paidLaneGuard.js'
import { getGlobalSettings } from '../models/AppSettings.js'

/**
 * POST /api/resume-agent/parse-deterministic
 * Extracts canonical resume JSON deterministically without triggering LLM synthesis.
 * Safe for pre-OTP file dropzone preview (0 LLM calls).
 * Automatically triggers Priority Fast-Sprint Market Scraping non-blocking if bucket has < 8 JDs.
 */
export async function parseResumeDeterministic(req, res) {
  const parseStartedAt = Date.now()
  const fileBytes = Number(req.file?.size ?? req.file?.buffer?.length ?? 0)
  const textLen = typeof req.body?.resumeText === 'string' ? req.body.resumeText.length : 0
  console.log(`[ResumeParse] start bytes=${fileBytes} hasFile=${Boolean(req.file)} textLen=${textLen}`)

  // Round14: unauth parse lane sirf per-IP aiLimiter (15/15min) ke peeche
  // thi — distributed IPs se ek saath sainkadon PDF/DOCX parse 1-CPU
  // Render saturate kar sakte the (generation queue bhi usi CPU par).
  // Global concurrent 4 + per-IP concurrent 2/hourly 60, honest countdown.
  const parseGlobal = acquirePaidLane('parse-global', 'all', { maxPerHour: 100000, maxConcurrent: 4 })
  if (!parseGlobal.allowed) {
    console.warn(`[ResumeParse] end status=429 ms=${Date.now() - parseStartedAt} reason=parse_global_limit`)
    return paidLane429(res, parseGlobal, 'Many resumes are being read right now. Your file is safe — please wait for the countdown and try again.')
  }
  const parseIp = acquirePaidLane('parse-ip', req.ip || 'unknown', { maxPerHour: 60, maxConcurrent: 2 })
  if (!parseIp.allowed) {
    parseGlobal.release()
    console.warn(`[ResumeParse] end status=429 ms=${Date.now() - parseStartedAt} reason=parse_ip_limit`)
    return paidLane429(res, parseIp, 'Many resumes are being read right now. Your file is safe — please wait for the countdown and try again.')
  }
  try {
    const canonicalCtx = await ResumeAgent.prepareCanonicalContext({
      buffer: req.file?.buffer || null,
      mimeType: req.file?.mimetype || '',
      filename: req.file?.originalname || '',
      resumeText: String(req.body?.resumeText || '').slice(0, 150000), // Round11 unauth caps
      targetRole: String(req.body?.targetRole || '').slice(0, 80),
    })

    const extractedRole =
      canonicalCtx.targetRole ||
      canonicalCtx.canonicalResume?.candidate?.targetRole ||
      canonicalCtx.canonicalResume?.targetRole ||
      ''
    const extractedExp =
      canonicalCtx.canonicalResume?.candidate?.totalExperienceYears ||
      canonicalCtx.canonicalResume?.totalExperienceYears ||
      null

    const hasCanonical = Boolean(canonicalCtx.canonicalResume && typeof canonicalCtx.canonicalResume === 'object')
    const payload = {
      success: true,
      canonicalResume: canonicalCtx.canonicalResume,
      targetRole: canonicalCtx.targetRole,
      marketPrefetch: { bucketKey: null, started: Boolean(extractedRole), ready: false, totalJds: 0 },
    }
    const respBytes = Buffer.byteLength(JSON.stringify(payload), 'utf8')
    res.once('finish', () => {
      console.log(`[ResumeParse] finish status=${res.statusCode} ms=${Date.now() - parseStartedAt} bytes=${fileBytes} respBytes=${respBytes} hasRole=${Boolean(extractedRole)} hasCanonical=${hasCanonical} aborted=${Boolean(req.aborted)} writableEnded=${Boolean(res.writableEnded)}`)
    })
    res.once('close', () => {
      if (!res.writableEnded) {
        console.warn(`[ResumeParse] close_early ms=${Date.now() - parseStartedAt} bytes=${fileBytes} respBytes=${respBytes} aborted=${Boolean(req.aborted)} writableEnded=${Boolean(res.writableEnded)}`)
      }
    })
    console.log(`[ResumeParse] end status=200 ms=${Date.now() - parseStartedAt} bytes=${fileBytes} respBytes=${respBytes} hasRole=${Boolean(extractedRole)} hasCanonical=${hasCanonical} aborted=${Boolean(req.aborted)} writableEnded=${Boolean(res.writableEnded)}`)
    res.status(200).json(payload)

    // Fire priority Fast-Sprint strictly AFTER response is sent (never stalls upload into 502)
    if (extractedRole) {
      setImmediate(() => {
        ensurePriorityMarketBucket({
          roleTitle: extractedRole,
          experienceYears: extractedExp,
          canonicalResume: canonicalCtx.canonicalResume,
          source: 'prefetch', // Round9: parse-deterministic pre-OTP unauth hai
        }).catch((pErr) => {
          console.warn('[parseResumeDeterministic] Background prefetch non-fatal error:', pErr.message)
        })
      })
    }
    return
  } catch (err) {
    if (err.statusCode === 422 || ['NOT_A_RESUME', 'SCANNED_OR_EMPTY_FILE', 'OLD_DOC_FORMAT', 'NOT_A_DOCUMENT'].includes(err.code)) {
      console.warn(`[ResumeParse] error status=422 ms=${Date.now() - parseStartedAt} bytes=${fileBytes} code=${err.code || 'NOT_A_RESUME'}`)
      return res.status(422).json({
        success: false,
        code: err.code || 'NOT_A_RESUME',
        message: err.message,
        error: err.message,
      })
    }
    console.error(`[ResumeParse] error status=500 ms=${Date.now() - parseStartedAt} bytes=${fileBytes} code=${err?.code || 'ERR'} msg=${err?.message || err}`)
    return res.status(500).json({ success: false, error: 'Could not read this resume. Please try again.', message: 'Could not read this resume. Please try again.' }) // Round9 leak band
  } finally {
    parseGlobal.release()
    parseIp.release()
  }
}

/**
 * POST /api/resume-agent/evaluate
 * Evaluates candidate resume via either multipart file upload or direct JSON text.
 * Gated behind user session authentication or admin key.
 */
export async function evaluateResume(req, res) {
  // Round12: aiPaused + per-user paid cap evaluate lane par bhi (admin bypass).
  if (!req.isAdmin) {
    const settings = await getGlobalSettings().catch(() => null)
    if (settings?.aiPaused) {
      return res.status(503).json({ success: false, code: 'AI_PAUSED', message: settings.maintenanceMessage || 'AI Career GPS analysis is temporarily paused for maintenance.' })
    }
    const evalGuard = acquirePaidLane('evaluate', req.userId, { maxPerHour: 10, maxConcurrent: 2 })
    if (!evalGuard.allowed) {
      return paidLane429(res, evalGuard, 'Many evaluations in a short time — please wait for the countdown and try again.')
    }
    res.on('close', () => evalGuard.release())
  }
  const runId = `eval_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
  const sessionId = req.body?.sessionId || req.headers['x-session-id'] || null
  // Round10: multipart body guard ke baad parse hoti hai — body.userId
  // doosre candidate par cost attribution poison kar sakta tha.
  const userId = req.isAdmin ? (req.body?.userId || null) : (req.userId || null)
  costTracker.setActiveRunId(runId, userId, sessionId)

  try {
    const targetRole = String(req.body?.targetRole || '').slice(0, 80)
    const targetJobDescription = String(req.body?.targetJobDescription || req.body?.targetJd || '').slice(0, 30000)
    const experienceLevel = String(req.body?.experienceLevel || '').slice(0, 40)
    const linkedinUrl = String(req.body?.linkedinUrl || req.body?.linkedin || '').slice(0, 300)
    // Round10 paid-burn: candidate body se mehenga registry model
    // (gemini-3.1-pro-preview class) chun sakta tha. Model sirf admin.
    const model = req.isAdmin ? (req.body?.model || null) : null
    const isSynthetic = req.body?.isSynthetic === true || req.body?.isSynthetic === 'true'
    const resumeText = String(req.body?.resumeText || '').slice(0, 150000)

    // Verify at least one input source is provided
    if (!req.file && (!resumeText || !resumeText.trim())) {
      return res.status(400).json({
        success: false,
        error: 'Please provide a resume file (multipart field "resume") or "resumeText" in JSON body.',
      })
    }

    const evaluationResult = await ResumeAgent.evaluate({
      buffer: req.file?.buffer || null,
      mimeType: req.file?.mimetype || '',
      filename: req.file?.originalname || '',
      resumeText,
      targetRole,
      targetJobDescription,
      experienceLevel,
      linkedinUrl,
      model,
      isSynthetic,
    })

    if (!evaluationResult.success) {
      return res.status(422).json({
        success: false,
        error: evaluationResult.error,
        code: evaluationResult.code,
        telemetry: evaluationResult.telemetry,
      })
    }

    // Print end-to-end cost and token breakdown
    costTracker.printRunSummary(runId)

    // Ensure priority bucket in background if not already started
    const effectiveRole = targetRole || evaluationResult.canonicalResume?.candidate?.targetRole || ''
    let marketPrefetch = { bucketKey: null, started: false, ready: false, totalJds: 0 }
    if (effectiveRole) {
      try {
        const prefetchRes = await ensurePriorityMarketBucket({
          roleTitle: effectiveRole,
          experienceLevel,
          canonicalResume: evaluationResult.canonicalResume,
        })
        marketPrefetch = {
          bucketKey: prefetchRes.bucketKey,
          started: prefetchRes.started,
          ready: prefetchRes.ready,
          totalJds: prefetchRes.totalJds,
        }
      } catch (pErr) {
        console.warn('[evaluateResume] Priority prefetch non-fatal error:', pErr.message)
      }
    }

    // Return structured contract without internal prompts or secret keys
    return res.status(200).json({
      success: true,
      analysis: evaluationResult.analysis,
      marketContext: evaluationResult.marketContext,
      canonicalResume: evaluationResult.canonicalResume,
      document: evaluationResult.document,
      warnings: evaluationResult.warnings,
      telemetry: evaluationResult.telemetry,
      marketPrefetch,
    })
  } catch (err) {
    console.error('[ResumeAgentRoute] Evaluation error:', err)
    return res.status(500).json({
      success: false,
      error: 'Could not evaluate this resume. Please try again.',
    })
  }
}

export default {
  parseResumeDeterministic,
  evaluateResume,
}
