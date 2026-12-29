/**
 * Resume Agent Test & Benchmark Routes
 * Isolated development & evaluation endpoint without OTP or 31-question assessment gating.
 */

import express from 'express'
import multer from 'multer'
import mongoose from 'mongoose'
import { ResumeAgent } from '../agents/resume/index.js'
import {
  parseResumeDeterministic,
  evaluateResume,
} from '../controllers/resumeAgentController.js'
import { listModelsForPurpose, getModel } from '../ai/config/modelRegistry.js'
import { costTracker } from '../utils/costTracker.js'
import { userSessionGuard } from '../utils/userAuth.js'
import User from '../models/User.js'
import PromptExample from '../models/PromptExample.js'
import { resolveDomainFromRole, normalizeRoleKey } from '../services/promptExampleService.js'
import { llmGateway } from '../ai/gateway/llmGateway.js'
import { acquirePaidLane, paidLane429 } from '../utils/paidLaneGuard.js'
import { getGlobalSettings } from '../models/AppSettings.js'
import { replaceUnverifiedNumericTokens } from '../agents/resume/validation/claimValidator.js'
import { PRECISION } from '../ai/promptPrecision.js'
import { sanitizeMultipartBody } from '../utils/sanitizeMongoInputs.js' // Round18 multipart sanitizer bypass band
import { wrapRouter } from '../utils/asyncHandler.js' // Round17 async-crash class: har handler surakshit

const router = express.Router()
wrapRouter(router) // Round17: async throw = honest 500, poora process crash nahi

// Multer memory storage (5MB max)
const storage = multer.memoryStorage()
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 30, parts: 35, fieldSize: 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = (file.originalname || '').toLowerCase()
    if (ext.endsWith('.pdf') || ext.endsWith('.docx') || ext.endsWith('.doc')) {
      cb(null, true)
    } else {
      cb(new Error('Only PDF, DOC, and DOCX files are allowed.'), false)
    }
  },
})

/**
 * GET /api/resume-agent/models
 * Lists available models and their capabilities
 */
router.get('/models', (req, res) => {
  const models = listModelsForPurpose('resume_analysis')
  return res.status(200).json({
    success: true,
    models: models.map((m) => ({
      id: m.id,
      displayName: m.displayName,
      provider: m.provider,
      supportsJsonObject: m.supportsJsonObject,
      supportsReasoning: m.supportsReasoning,
      allowPersonalData: m.allowPersonalData,
    })),
  })
})

import { resolveMarketBucket } from '../agents/resume/market/marketBucketResolver.js'
import { getMarketDataForBucket } from '../agents/resume/market/marketJdRetriever.js'

/**
 * GET /api/resume-agent/market-context
 * Returns active market status and bucket info for a given role and experience level.
 */
// Round15: aiLimiter GET skip karta hai — ye unauth GET (DB query +
// 30k JD resolver CPU) bilkul unlimited tha, ek IP flood se saturation.
import rateLimit from 'express-rate-limit'
const marketContextLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false,
  handler: (req, res) => res.status(429).json({ success: false, message: 'Too many requests. Please wait and try again.' }),
})
router.get('/market-context', marketContextLimiter, async (req, res) => {
  try {
    const targetRole = String(req.query.role || req.query.targetRole || '').slice(0, 80) // Round11 caps
    const targetJobDescription = String(req.query.jd || req.query.targetJobDescription || '').slice(0, 30000)
    const bucketResolution = resolveMarketBucket({
      targetRole,
      targetJobDescription,
    })

    const marketData = await getMarketDataForBucket(bucketResolution.bucketKey, { autoRefresh: false })

    return res.status(200).json({
      success: true,
      marketContext: {
        status: marketData.status,
        bucketKey: bucketResolution.bucketKey,
        role: bucketResolution.roleName,
        experienceBucket: bucketResolution.experienceBucket,
        marketVersion: marketData.version || 0,
        sampleSize: marketData.sampleSize || 0,
      },
    })
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Could not load market context.' }) // Round9: internal err leak band
  }
})

/**
 * POST /api/resume-agent/parse-deterministic
 * Extracts canonical resume JSON deterministically without triggering LLM synthesis.
 * Safe for pre-OTP file dropzone preview (0 LLM calls).
 */
function safeResumeUpload(req, res, next) {
  upload.single('resume')(req, res, (err) => {
    if (!err) return next()
    const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400
    console.warn(`[ResumeParse] upload error status=${status} code=${err.code || 'MULTER_ERR'} msg=${err.message}`)
    return res.status(status).json({
      success: false,
      code: err.code || 'UPLOAD_ERROR',
      message: err.code === 'LIMIT_FILE_SIZE'
        ? 'Resume file is too large. Please upload a PDF/DOCX under 5MB.'
        : (err.message || 'Invalid resume upload.'),
    })
  })
}

router.post('/parse-deterministic', safeResumeUpload, sanitizeMultipartBody, parseResumeDeterministic)

/**
 * POST /api/resume-agent/evaluate
 * Evaluates candidate resume via either multipart file upload or direct JSON text.
 * Gated behind user session authentication or admin key.
 */
router.post('/evaluate', userSessionGuard, upload.single('resume'), sanitizeMultipartBody, evaluateResume)

/**
 * Deterministic metric calculation helper (Node.js math only — zero LLM hallucination).
 */
export function computeDeterministicMetric({
  mode,
  baselineValue,
  finalValue,
  directMetric,
  unit = '',
  metricLabel = '',
}) {
  const cleanUnit = (unit || '').trim()

  const hasBaseline =
    baselineValue !== undefined &&
    baselineValue !== null &&
    String(baselineValue).trim() !== ''
  const hasFinal =
    finalValue !== undefined &&
    finalValue !== null &&
    String(finalValue).trim() !== ''

  if (mode === 'calculator' || (hasBaseline && hasFinal)) {
    const b = parseFloat(String(baselineValue).replace(/[^0-9.]/g, ''))
    const f = parseFloat(String(finalValue).replace(/[^0-9.]/g, ''))

    if (!isNaN(b) && !isNaN(f) && b > 0) {
      if (b > f) {
        const pct = Math.round(((b - f) / b) * 100)
        return {
          confirmedMetric: `${pct}% reduction`,
          confirmedDetails: cleanUnit
            ? `${pct}% reduction (from ${b}${cleanUnit} to ${f}${cleanUnit})`
            : `${pct}% reduction (from ${b} to ${f})`,
          evidenceStatus: 'CALCULATED',
          improvementPct: pct,
          type: 'reduction',
        }
      } else if (f > b) {
        const pct = Math.round(((f - b) / b) * 100)
        const mult = (f / b).toFixed(1)
        if (f / b >= 2) {
          return {
            confirmedMetric: `${mult}x increase`,
            confirmedDetails: cleanUnit
              ? `${mult}x increase (from ${b}${cleanUnit} to ${f}${cleanUnit})`
              : `${mult}x increase (from ${b} to ${f})`,
            evidenceStatus: 'CALCULATED',
            multiplier: mult,
            type: 'increase_multiplier',
          }
        }
        return {
          confirmedMetric: `+${pct}% increase`,
          confirmedDetails: cleanUnit
            ? `+${pct}% increase (from ${b}${cleanUnit} to ${f}${cleanUnit})`
            : `+${pct}% increase (from ${b} to ${f})`,
          evidenceStatus: 'CALCULATED',
          improvementPct: pct,
          type: 'increase_percentage',
        }
      } else {
        const valWithUnit = cleanUnit ? `${f} ${cleanUnit}` : `${f}`
        return {
          confirmedMetric: valWithUnit,
          confirmedDetails: valWithUnit,
          evidenceStatus: 'CALCULATED',
          type: 'steady',
        }
      }
    }
  }

  // Direct value mode
  const rawDirect = String(directMetric || '').trim()
  const hasUnit = cleanUnit && rawDirect.toLowerCase().includes(cleanUnit.toLowerCase())
  const finalMetricStr = hasUnit || !cleanUnit ? rawDirect : `${rawDirect} ${cleanUnit}`
  return {
    confirmedMetric: finalMetricStr,
    confirmedDetails: finalMetricStr,
    evidenceStatus: 'CANDIDATE_CONFIRMED',
    type: 'direct',
  }
}

/**
 * POST /api/resume-agent/confirm-metric
 * Layer C Interactive Metric Confirmation:
 * Takes candidate's confirmed metric or baseline/final values, computes exact math deterministically,
 * regenerates a publication-ready 5-part bullet via LLM (or deterministic fallback),
 * and persists the updated bullet into MongoDB User (aiReport and resume_agent).
 */
router.post('/confirm-metric', userSessionGuard, async (req, res) => {
  // Round13: ye paid LLM lane Round12 guard/aiPaused se bachi hui thi —
  // authed user loop mein GPT-OSS burn + pause bypass kar sakta tha.
  let metricGuard = null
  try {
    if (!req.isAdmin) {
      const settings = await getGlobalSettings().catch(() => null)
      if (settings?.aiPaused) {
        return res.status(503).json({ success: false, code: 'AI_PAUSED', message: settings.maintenanceMessage || 'AI Career GPS analysis is temporarily paused for maintenance.' })
      }
      metricGuard = acquirePaidLane('confirm-metric', req.userId, { maxPerHour: 30, maxConcurrent: 2 })
      if (!metricGuard.allowed) return paidLane429(res, metricGuard, 'Many metric confirmations right now. Your place is safe — please wait for the countdown and try again.')
    }
    const {
      userId,
      bulletId,
      originalText = '',
      currentRewrite = '',
      targetRole = '',
      metricLabel = '',
      mode = 'direct',
      baselineValue,
      finalValue,
      directMetric = '',
      unit = '',
    } = req.body || {}

    // Round10 caps: unbounded bullet/metric seedha LLM prompt mein.
    const capS = (v, n) => String(v ?? '').slice(0, n)
    const originalTextC = capS(originalText, 2000), currentRewriteC = capS(currentRewrite, 2000)
    if (!originalTextC && !currentRewriteC) {
      return res.status(400).json({
        success: false,
        error: 'originalText or currentRewrite is required.',
      })
    }

    // 1. Deterministic Metric Calculation (0 LLM math hallucinations)
    const metricCalc = computeDeterministicMetric({
      mode,
      baselineValue,
      finalValue,
      directMetric,
      unit,
      metricLabel,
    })

    if (!metricCalc.confirmedMetric) {
      return res.status(400).json({
        success: false,
        error: 'A valid metric or before/after numbers must be provided.',
      })
    }

    // 2. Fast Single-Bullet LLM Regeneration
    const systemPrompt = `You are a senior technical recruiter and executive resume writer.
Your job is to rewrite a single resume bullet point by incorporating the candidate's confirmed metric into a powerful STAR Method (Situation, Task, Action, Result) flow:
[Active Ownership Verb] + [Hard Skill / Mechanism] + [Collaboration / Scope] + [Confirmed Metric] + [Measurable Business Outcome].

STRICT CONSTRAINTS:
1. WORD COUNT: Exactly 18 to 32 words in a single high-impact sentence.
2. MUST INCORPORATE CONFIRMED METRIC: You must feature the confirmed metric ("${metricCalc.confirmedMetric}" or "${metricCalc.confirmedDetails}").
3. ZERO NUMERIC HALLUCINATIONS: Do NOT invent any new percentages, latency numbers, scale numbers, dollar amounts, or timeframes. ONLY use the confirmed metric and any existing facts explicitly present in the source bullet or draft.
4. ZERO PLACEHOLDERS: Never produce [ADD: ...] or any bracketed placeholders.
5. NO REPETITIVE CANNED PHRASES: Adapt naturally to the candidate's exact tools and domain.
6. OUTPUT FORMAT: Return ONLY a valid JSON object matching this schema:
{
  "rewrittenText": "string",
  "whyItWorks": "string"
}`

    const userPrompt = `TARGET ROLE: ${capS(targetRole, 80) || 'Software Engineer'}
ORIGINAL BULLET: "${originalTextC || currentRewriteC}"
CURRENT DRAFT: "${currentRewriteC || originalTextC}"
METRIC FOCUS: "${capS(metricLabel, 120) || 'Operational Scale'}"
CONFIRMED METRIC TO WEAVE: "${metricCalc.confirmedMetric}" (${metricCalc.confirmedDetails})

Write the single 18-32 word publication-ready bullet now.`

    let rewrittenText = ''
    let whyItWorks = ''

    try {
      const resp = await llmGateway.generate({
        purpose: 'resume_analysis',
        task: 'bullet_rewrites',
        messages: [
          { role: 'system', content: systemPrompt + PRECISION.writer },
          { role: 'user', content: userPrompt },
        ],
        model: 'openai/gpt-oss-120b',
        fallbackModels: ['openai/gpt-oss-120b', 'openai/gpt-oss-120b'],
        timeoutMs: 45000,
        preferredProvider: 'openrouter',
        responseFormat: 'json_object',
      })

      if (resp && resp.text) {
        try {
          const parsed = JSON.parse(resp.text)
          rewrittenText = (parsed.rewrittenText || parsed.rewrite || '').trim()
          whyItWorks = (parsed.whyItWorks || parsed.why || '').trim()
        } catch (_e) {
          const jsonMatch = resp.text.match(/\{[\s\S]*\}/)
          if (jsonMatch) {
            const parsed = JSON.parse(jsonMatch[0])
            rewrittenText = (parsed.rewrittenText || parsed.rewrite || '').trim()
            whyItWorks = (parsed.whyItWorks || parsed.why || '').trim()
          }
        }
      }
    } catch (llmErr) {
      console.warn('[ResumeAgentRoutes] LLM confirmed metric generation failed, using deterministic fallback:', llmErr.message)
    }

    // 3. Deterministic Fallback if LLM failed or was empty
    if (!rewrittenText) {
      const baseClean = (currentRewriteC || originalTextC)
        .replace(/\[ADD:[^\]]*\]/gi, '')
        .replace(/\s{2,}/g, ' ')
        .trim()
        .replace(/[.,;]+$/, '')

      if (baseClean.toLowerCase().includes('reducing') || baseClean.toLowerCase().includes('improving') || baseClean.toLowerCase().includes('cutting')) {
        rewrittenText = `${baseClean}, achieving a ${metricCalc.confirmedMetric}.`
      } else {
        rewrittenText = `${baseClean}, resulting in ${metricCalc.confirmedDetails}.`
      }
    }

    if (!whyItWorks) {
      whyItWorks = `Restructured into verified STAR Method format incorporating candidate-confirmed metric of ${metricCalc.confirmedMetric} with measurable outcome.`
    }

    // 4. Sanitize and validate via replaceUnverifiedNumericTokens with candidate-confirmed status
    rewrittenText = replaceUnverifiedNumericTokens(
      rewrittenText,
      null,
      null,
      {
        evidenceStatus: metricCalc.evidenceStatus,
        sourceText: originalTextC,
        bulletId,
      }
    )
    rewrittenText = rewrittenText.replace(/\[ADD:[^\]]*\]/gi, '').replace(/\s{2,}/g, ' ').trim()
    if (!/[.!?]$/.test(rewrittenText)) {
      rewrittenText = `${rewrittenText}.`
    }

    // 5. MongoDB Persistence (if user is authenticated / userId provided)
    const effectiveUserId = req.userId || userId
    if (effectiveUserId && mongoose.Types.ObjectId.isValid(effectiveUserId)) {
      try {
        const user = await User.findById(effectiveUserId)
        if (user) {
          let aiReportModified = false
          let resumeAgentModified = false

          const updateBulletObj = (obj) => {
            if (!obj || typeof obj !== 'object') return false
            const idMatch = bulletId && (obj.bulletId === bulletId || obj.id === bulletId)
            const textMatch = originalText && (
              (obj.original && obj.original.trim().toLowerCase() === originalText.trim().toLowerCase()) ||
              (obj.originalText && obj.originalText.trim().toLowerCase() === originalText.trim().toLowerCase()) ||
              (obj.text && obj.text.trim().toLowerCase() === originalText.trim().toLowerCase())
            )
            if (idMatch || textMatch) {
              if (obj.rewritten !== undefined) obj.rewritten = rewrittenText
              if (obj.rewrittenText !== undefined) obj.rewrittenText = rewrittenText
              if (obj.rewrite !== undefined) obj.rewrite = rewrittenText
              if (obj.improved !== undefined) obj.improved = rewrittenText
              obj.evidenceStatus = metricCalc.evidenceStatus
              obj.confirmedMetric = metricCalc.confirmedMetric
              obj.confirmedDetails = metricCalc.confirmedDetails
              obj.whyItWorks = whyItWorks
              return true
            }
            return false
          }

          const scanAndReplace = (root) => {
            if (!root || typeof root !== 'object') return
            const targetArrays = [
              root.bulletUpgrades,
              root.bulletRewrites,
              root.bulletAudit,
              root.bulletSuggestions,
              root.dashboard?.bulletAudit,
              root.resumeDashboard?.bulletAudit,
              root.resume_agent?.bulletUpgrades,
              root.resume_agent?.bulletRewrites,
              root.resume_agent?.bulletAudit,
              root.resume_agent?.dashboard?.bulletAudit,
            ]
            for (const arr of targetArrays) {
              if (Array.isArray(arr)) {
                for (const item of arr) {
                  if (updateBulletObj(item)) {
                    aiReportModified = true
                  }
                }
              }
            }

            const issuesList = [
              ...(Array.isArray(root.issues) ? root.issues : []),
              ...(Array.isArray(root.resume_agent?.issues) ? root.resume_agent.issues : []),
            ]
            for (const iss of issuesList) {
              const matchesEv = Array.isArray(iss.evidence) && iss.evidence.some((ev) =>
                (bulletId && (ev.bulletId === bulletId || ev.itemId === bulletId)) ||
                (originalText && (ev.text === originalText || ev.sourceText === originalText))
              )
              if (matchesEv || (iss.bulletId && iss.bulletId === bulletId)) {
                iss.correctedText = rewrittenText
                iss.evidenceStatus = metricCalc.evidenceStatus
                iss.confirmedMetric = metricCalc.confirmedMetric
                iss.confirmedDetails = metricCalc.confirmedDetails
                iss.whyItWorks = whyItWorks
                aiReportModified = true
              }
            }
          }

          if (user.aiReport) {
            scanAndReplace(user.aiReport)
          }
          if (user.resume_agent) {
            scanAndReplace(user.resume_agent)
            resumeAgentModified = true
          }

          if (aiReportModified) user.markModified('aiReport')
          if (resumeAgentModified) user.markModified('resume_agent')
          if (aiReportModified || resumeAgentModified) {
            await user.save()
          }
        }
      } catch (dbErr) {
        console.warn('[ResumeAgentRoutes] Failed to persist confirmed metric to User DB:', dbErr.message)
      }
    }

    // 6. Dynamic Few-Shot Upsert into PromptExample (domain-isolated self-learning)
    try {
      const cleanRole = normalizeRoleKey(targetRole || 'general')
      const domain = resolveDomainFromRole(targetRole || '')
      const cleanBefore = capS(originalText, 2000) // Round11: uncapped DB + non-string crash band
        .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[email]')
        .replace(/(\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g, '[phone]')
        .replace(/https?:\/\/[^\s]+/g, '[link]')
        .trim()
      const cleanAfter = capS(rewrittenText, 2000)
        .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[email]')
        .replace(/(\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g, '[phone]')
        .replace(/https?:\/\/[^\s]+/g, '[link]')
        .trim()

      if (cleanAfter && cleanAfter.length >= 20) {
        await PromptExample.findOneAndUpdate(
          { roleKey: cleanRole, sectionType: 'bullet_rewrite', anonymizedAfter: cleanAfter },
          {
            $setOnInsert: {
              roleKey: cleanRole,
              domain,
              sectionType: 'bullet_rewrite',
              anonymizedBefore: cleanBefore,
              anonymizedAfter: cleanAfter,
              upVotes: 0, downVotes: 0, score: 0, upVoters: [], downVoters: [], // Round13: 2 tha = few-shot gate (>=2) turant pass, ek user fabricated bullet sabke prompt mein poison kar sakta tha. Ab asal feedback votes chahiye. Round14 score/voters bhi 0 se.
            },
            $set: { lastVotedAt: new Date() },
          },
          { upsert: true, new: true }
        )
      }
    } catch (learnErr) {
      console.warn('[ResumeAgentRoutes] Non-fatal PromptExample upsert error:', learnErr.message)
    }

    return res.status(200).json({
      success: true,
      bulletId: capS(bulletId, 120),
      originalText: originalTextC,
      rewrittenText,
      evidenceStatus: metricCalc.evidenceStatus,
      confirmedMetric: metricCalc.confirmedMetric,
      confirmedDetails: metricCalc.confirmedDetails,
      whyItWorks,
    })
  } catch (err) {
    console.error('[ResumeAgentRoutes] confirm-metric error:', err)
    return res.status(500).json({
      success: false,
      error: 'Could not confirm this metric. Please try again.', // Round11 err leak band
    })
  } finally {
    metricGuard?.release()
  }
})

export default router
