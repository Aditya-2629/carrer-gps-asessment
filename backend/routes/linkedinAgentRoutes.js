/**
 * LinkedIn Agent Standalone API Routes
 * Dedicated evaluation endpoint with full Resume Agent context bridging & cross-orchestration.
 */

import express from 'express'
import rateLimit from 'express-rate-limit'
import multer from 'multer'
import {
  evaluateLinkedIn,
  analyzeLinkedInProfile,
  calculateRecruiterSeoScore,
  LINKEDIN_AGENT_VERSION,
} from '../agents/linkedin/index.js'
import { buildDeterministicOptimizations } from '../agents/linkedin/linkedinSynthesis.js'
import { ResumeAgent } from '../agents/resume/resumeAgent.js'
import { scrapeLinkedInProfile } from '../utils/apifyLinkedInScraper.js'
import { listModelsForPurpose } from '../ai/config/modelRegistry.js'
import User from '../models/User.js'
import { userSessionGuard } from '../utils/userAuth.js'
import { costTracker } from '../utils/costTracker.js'
import { acquirePaidLane, paidLane429 } from '../utils/paidLaneGuard.js'
import { getGlobalSettings } from '../models/AppSettings.js'
import { wrapRouter } from '../utils/asyncHandler.js' // Round17 async-crash class: har handler surakshit
import { sanitizeMultipartBody, sanitizeMongoInputs } from '../utils/sanitizeMongoInputs.js' // Round18 multipart sanitizer bypass band

const router = express.Router()
wrapRouter(router) // Round17: async throw = honest 500, poora process crash nahi

const LINKEDIN_PROFILE_REGEX = /^https:\/\/([a-z]{2,3}\.)?linkedin\.com\/in\/[a-zA-Z0-9\-_%]+\/?$/i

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
 * POST /api/linkedin-agent/scrape
 * Background scrape endpoint: accepts { url }, calls scrapeLinkedInProfile(url),
 * and returns { success: true, profile } (or { success: false, profile: null } on non-fatal error).
 */
router.post('/scrape', async (req, res) => {
  const skipLinkedin = req.body?.skipLinkedin === true || req.body?.skipLinkedin === 'true'
  const rawUrl = req.body?.url ?? req.body?.linkedinUrl ?? ''
  const url = typeof rawUrl === 'string' ? rawUrl.trim() : ''
  const isSentinelOff = /^(n\/?a|none|null|undefined|-)$/i.test(url)
  const slugMatch = url.match(/linkedin\.com\/in\/([^/?#\s]+)/i)
  const hasRealSlug = Boolean(slugMatch && slugMatch[1])
  if (skipLinkedin || !url || isSentinelOff || !hasRealSlug) {
    console.log('[LinkedInAgentRoute] linkedin_skipped reason=off')
    return res.status(200).json({
      success: true,
      skipped: true,
      reason: 'off',
      profile: null,
      posts: null,
    })
  }

  if (!LINKEDIN_PROFILE_REGEX.test(url)) {
    return res.status(400).json({
      success: false,
      message: 'Invalid LinkedIn URL format. Must be https://linkedin.com/in/username',
    })
  }

  try {
    const cleanUrl = url.trim()
    const sessionId = String(req.body?.sessionId || req.headers['x-session-id'] || '').slice(0, 128) || null
    // Round12: unauth scrape body.userId se doosre candidate par Apify
    // cost attribution poison ho sakta tha (Round10 evaluate fix ka bacha
    // hua hissa). Unauth lane par userId kabhi trust nahi.
    const userId = null
    const scrapeRunId = `li_scrape_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    costTracker.setActiveRunId(scrapeRunId, userId, sessionId)
    console.log('[LinkedInAgentRoute] Launching profile scrape') // Round20 profile URL log mein nahi (identity)
    const profile = await scrapeLinkedInProfile(cleanUrl).catch((err) => {
      console.warn('[LinkedInAgentRoute] Profile scrape non-fatal error:', err.message)
      return null
    })

    if (!profile) {
      return res.status(200).json({
        success: false,
        profile: null,
        posts: null,
        error: 'Scraping returned no data or Apify token not configured.',
      })
    }
    return res.status(200).json({
      success: true,
      profile,
      posts: null,
    })
  } catch (err) {
    console.warn('[LinkedInAgentRoute] Scrape error:', err.message)
    return res.status(200).json({ success: false, profile: null, posts: null, error: 'LinkedIn profile could not be accessed.' }) // Round9 leak band, honest could-not-access
  }
})

/**
 * POST /api/linkedin-agent/scrape-posts
 * Decommissioned: Returns structured ghost profile fallback.
 */
router.post('/scrape-posts', async (req, res) => {
  return res.status(200).json({
    success: false,
    data: {
      posts: [],
      comments: [],
      isGhostProfile: true,
      available: false,
      error: 'POSTS_SCRAPING_DEPRECATED',
    },
    error: 'LinkedIn posts scraping has been decommissioned.',
  })
})

/**
 * POST /api/linkedin-agent/headline-rewrites
 * Generates 3 recruiter-optimized headlines and evaluates recruiter search visibility.
 * Accepts: { headline, about, role, targetRole, topSkills, yearsExp, company }
 */
router.post(['/headline-rewrites', '/optimize-headlines'], (req, res) => {
  try {
    // Round10: unauth deterministic lane par unbounded string/array CPU.
    const role = String(req.body?.role || req.body?.targetRole || 'Professional').slice(0, 80)
    const headline = String(req.body?.headline || '').slice(0, 500)
    const about = String(req.body?.about || '').slice(0, 5000)
    const topSkills = (Array.isArray(req.body?.topSkills) ? req.body.topSkills : [])
      .slice(0, 50).map((s) => String(s ?? '').slice(0, 80))
    const yearsExp = Math.min(60, Math.max(0, Number(req.body?.yearsExp || req.body?.experienceYears || 3) || 0))
    const company = String(req.body?.company || '').slice(0, 120)

    const seo = calculateRecruiterSeoScore({
      headline,
      about,
      targetRole: role,
    })

    const opt = buildDeterministicOptimizations(
      { headline, about },
      { targetRole: role, verifiedSkills: topSkills, canonicalResume: { skills: topSkills } }
    )
    const headlines = opt?.headlines || []

    return res.status(200).json({
      success: true,
      seo,
      headlines,
    })
  } catch (err) {
    console.warn('[LinkedInAgentRoute] headline-rewrites error:', err.message)
    return res.status(500).json({ success: false, error: 'Could not generate headlines.' }) // Round9 leak band
  }
})

/**
 * GET /api/linkedin-agent/status & /api/linkedin-agent/health
 * Returns LinkedIn Agent version, operational mode, Apify status, and models.
 */
router.get(['/status', '/health'], (req, res) => {
  const models = listModelsForPurpose('resume_analysis')
  return res.status(200).json({
    status: 'UP',
    success: true,
    agent: 'linkedin',
    version: LINKEDIN_AGENT_VERSION,
    usesLlm: true,
    persona: 'Liam / Sophia — Senior US Technical Recruiter & LinkedIn Profile Strategist',
    apifyConfigured: Boolean(process.env.APIFY_API_TOKEN),
    models: models.map((m) => ({
      id: m.id,
      displayName: m.displayName,
      provider: m.provider,
      supportsJsonObject: m.supportsJsonObject,
      supportsReasoning: m.supportsReasoning,
    })),
  })
})

/**
 * GET /api/linkedin-agent/models
 * Lists available models for LinkedIn profile analysis and generative synthesis.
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
    })),
  })
})

/**
 * GET /api/linkedin-agent/avatar-proxy
 * Image proxy strictly for LinkedIn profile pictures from media.licdn.com to bypass CDN hotlinking / 403 blocks.
 * Security: Strictly validates that the URL belongs to *.licdn.com or media.licdn.com (SSRF prevention).
 */
// Round9: aiLimiter GET skip karta hai, isliye avatar-proxy unlimited tha
// (2MB/response bandwidth proxy). Candidate report mein kuch hi avatar
// hote hain; 60/15min/IP aaram se kaafi hai.
const avatarProxyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false,
  handler: (req, res) => res.status(429).json({ success: false, message: 'Too many image requests. Please wait and try again.' }),
})
router.get('/avatar-proxy', avatarProxyLimiter, async (req, res) => {
  try {
    const targetUrl = (req.query.url || '').trim()
    if (!targetUrl) {
      return res.status(400).send('Missing url parameter')
    }

    let parsed
    try {
      parsed = new URL(targetUrl)
    } catch {
      return res.status(400).send('Invalid url format')
    }

    // Strict SSRF Guard: Only allow https and *.licdn.com domains
    if (parsed.protocol !== 'https:') {
      return res.status(403).send('Only HTTPS protocol allowed')
    }

    // Round32: userinfo (user:pass@media.licdn.com) aur non-443 port
    // (media.licdn.com:8443) host-check pass karke server se fetch
    // hote the — credential/port-probe SSRF class. Sirf saaf 443.
    if (parsed.username || parsed.password || (parsed.port && parsed.port !== '443') || targetUrl.length > 2048) {
      return res.status(403).send('URL not allowed')
    }
    const host = parsed.hostname.toLowerCase()
    const isAllowedHost = host === 'media.licdn.com' || host === 'licdn.com' || host.endsWith('.licdn.com')
    if (!isAllowedHost) {
      return res.status(403).send('Host not allowed. Strictly restricted to licdn.com domains.')
    }

    const imageRes = await fetch(targetUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36',
        'Accept': 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        'Referer': 'https://www.linkedin.com/',
      },
      signal: AbortSignal.timeout(8000),
      redirect: 'error', // Round8: licdn redirect se SSRF band
    })

    if (!imageRes.ok) {
      return res.status(imageRes.status).send(`Upstream image fetch failed with status ${imageRes.status}`)
    }

    const contentType = (imageRes.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
    // Round8: sirf raster image; svg/html passthrough (script) band, size cap.
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'].includes(contentType)) {
      return res.status(502).send('Upstream did not return an image')
    }
    const declared = Number(imageRes.headers.get('content-length') || 0)
    if (declared > 2 * 1024 * 1024) return res.status(502).send('Image too large')
    // Round11: chunked body (content-length nahi) arrayBuffer() se poora
    // memory mein aata tha size-check se pehle. Stream cap 2MB par abort.
    const chunks = []
    let total = 0
    for await (const chunk of imageRes.body) {
      total += chunk.byteLength
      if (total > 2 * 1024 * 1024) return res.status(502).send('Image too large')
      chunks.push(Buffer.from(chunk))
    }
    res.setHeader('Content-Type', contentType)
    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=86400')
    return res.send(Buffer.concat(chunks))
  } catch (err) {
    console.warn('[LinkedInAvatarProxy] Failed to proxy avatar:', err.message)
    return res.status(502).send('Error proxying image')
  }
})

/**
 * POST /api/linkedin-agent/evaluate
 * Evaluates candidate LinkedIn profile with Resume Agent context orchestration.
 * Gated behind user session authentication or admin key.
 */
router.post('/evaluate', userSessionGuard, upload.single('resume'), sanitizeMultipartBody, async (req, res) => {
  const startedAt = Date.now()
  try {
    // Round10 IDOR: guard multer se pehle, multipart body.userId check
    // bypass — doosre candidate ka stored resumeJson padh ke analysis
    // mil jaata tha. Ownership parse ke baad yahan enforce.
    if (!req.isAdmin && req.body?.userId && String(req.userId || '') !== String(req.body.userId)) {
      return res.status(403).json({ success: false, message: 'Forbidden: You do not have permission to access this resource.' })
    }
    // Round12: aiPaused + per-user paid cap (admin bypass).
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
    // Round10 paid-burn caps: unbounded text seedha LLM prompt mein jaata tha.
    const targetRole = String(req.body?.targetRole || req.body?.role || '').slice(0, 80)
    const targetJobDescription = String(req.body?.targetJobDescription || req.body?.targetJd || req.body?.jd || '').slice(0, 30000)
    const skipLinkedin = req.body?.skipLinkedin === true || req.body?.skipLinkedin === 'true'
    const rawEvalLi = skipLinkedin ? '' : String(req.body?.linkedinUrl || '').trim().slice(0, 300)
    const evalLiSentinelOff = /^(n\/?a|none|null|undefined|-)$/i.test(rawEvalLi)
    const evalSlugMatch = rawEvalLi.match(/linkedin\.com\/in\/([^/?#\s]+)/i)
    const linkedinUrl = (skipLinkedin || !rawEvalLi || evalLiSentinelOff || !evalSlugMatch?.[1]) ? '' : rawEvalLi
    if (!linkedinUrl) {
      console.log('[LinkedInAgentRoute] linkedin_skipped reason=off')
    }
    const resumeText = String(req.body?.resumeText || '').slice(0, 150000)
    const runLlm = req.body?.runLlm !== false && req.body?.runLlm !== 'false'

    if (linkedinUrl && !LINKEDIN_PROFILE_REGEX.test(linkedinUrl)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid LinkedIn URL format. Must be https://linkedin.com/in/username',
      })
    }

    // Parse raw linkedinData if passed
    let linkedinData = null
    if (req.body?.linkedinData) {
      if (typeof req.body.linkedinData === 'object') {
        linkedinData = req.body.linkedinData
      } else if (typeof req.body.linkedinData === 'string') {
        try {
          linkedinData = JSON.parse(req.body.linkedinData)
        } catch (_e) {
          console.warn('[LinkedInAgentRoute] Could not parse stringified linkedinData JSON')
        }
      }
    }

    // Parse raw activityData if passed
    let activityData = null
    if (req.body?.activityData) {
      if (typeof req.body.activityData === 'object') {
        activityData = req.body.activityData
      } else if (typeof req.body.activityData === 'string') {
        try {
          activityData = JSON.parse(req.body.activityData)
        } catch (_e) {
          console.warn('[LinkedInAgentRoute] Could not parse stringified activityData JSON')
        }
      }
    }

    // Parse direct resumeJson or canonicalResume if passed in body
    let directResumeJson = null
    if (req.body?.resumeJson) {
      directResumeJson = typeof req.body.resumeJson === 'object' ? req.body.resumeJson : null
      if (!directResumeJson && typeof req.body.resumeJson === 'string') {
        try { directResumeJson = JSON.parse(req.body.resumeJson) } catch (_e) {}
      }
    } else if (req.body?.canonicalResume) {
      directResumeJson = typeof req.body.canonicalResume === 'object' ? req.body.canonicalResume : null
      if (!directResumeJson && typeof req.body.canonicalResume === 'string') {
        try { directResumeJson = JSON.parse(req.body.canonicalResume) } catch (_e) {}
      }
    }

    // Round12: client linkedinData/activityData/resumeJson object uncapped
    // analysis CPU/memory mein jaata tha (2MB JSON). Bada = ignore, asal
    // profile isse bahut chhota hota hai; sirf wahi input ho to neeche
    // honest 400 milega, candidate chup-chaap drop nahi hoga.
    const capObj = (o) => (o && typeof o === 'object' && !Array.isArray(o)
      && JSON.stringify(o).length <= 500000 ? o : null)
    linkedinData = capObj(linkedinData)
    activityData = capObj(activityData)
    directResumeJson = capObj(directResumeJson)

    // If userId is provided, look up persisted user resumeJson
    // Round18: JSON.parse hue objects sanitizer bypass karte the.
    if (linkedinData && typeof linkedinData === 'object') linkedinData = sanitizeMongoInputs(linkedinData)
    if (activityData && typeof activityData === 'object') activityData = sanitizeMongoInputs(activityData)
    if (directResumeJson && typeof directResumeJson === 'object') directResumeJson = sanitizeMongoInputs(directResumeJson)
    if (!directResumeJson && req.body?.userId) {
      try {
        const foundUser = await User.findById(req.body.userId).lean()
        if (foundUser?.resumeJson) directResumeJson = foundUser.resumeJson
      } catch (_uErr) {}
    }

    // Validate that at least one relevant input source is provided
    const hasResume = Boolean(req.file || (resumeText && resumeText.trim()) || directResumeJson)
    const hasLinkedIn = Boolean(linkedinData || (linkedinUrl && linkedinUrl.trim()))
    if (!hasResume && !hasLinkedIn && !targetRole) {
      return res.status(400).json({
        success: false,
        error: 'Please provide at least a LinkedIn profile URL / JSON, or a Resume file / text for cross-orchestration.',
      })
    }

    // Stage 1A: Attempt live LinkedIn profile & posts scrape concurrently if URL is provided
    let scrapeWarning = null
    if (linkedinUrl && linkedinUrl.trim()) {
      const cleanUrl = linkedinUrl.trim()
      const scrapeTasks = []
      if (!linkedinData) {
        scrapeTasks.push(
          scrapeLinkedInProfile(cleanUrl)
            .then((scraped) => {
              if (scraped) linkedinData = scraped
            })
            .catch((scrapeErr) => {
              // Round12: scrapeWarning candidate ko jaata hai — internal
              // err.message (token mask/quota detail) leak band.
              scrapeWarning = 'LinkedIn profile could not be accessed. Falling back to resume-inferred LinkedIn optimization.'
              console.warn('[LinkedInAgentRoute] scrape failed:', scrapeErr.message)
            })
        )
      }
      if (scrapeTasks.length > 0) {
        await Promise.all(scrapeTasks)
      }
    }

    // Stage 1B: Prepare Canonical Resume Context (deterministic, 0 LLM calls)
    let resumeContext = {
      canonicalResume: null,
      extractedFacts: null,
      targetRole,
      coreSkills: [],
    }

    if (directResumeJson) {
      const skills = Array.isArray(directResumeJson.skills)
        ? directResumeJson.skills.map((s) => (typeof s === 'string' ? s : s?.name || '')).filter(Boolean)
        : (typeof directResumeJson.skills === 'object' ? Object.values(directResumeJson.skills).flat().filter(Boolean) : [])
      resumeContext = {
        canonicalResume: directResumeJson,
        extractedFacts: directResumeJson.candidateSnapshot || directResumeJson.facts || null,
        targetRole: directResumeJson.targetRole || directResumeJson.candidate?.targetRole || targetRole,
        coreSkills: skills,
      }
    } else if (hasResume) {
      try {
        const prepared = await ResumeAgent.prepareCanonicalContext({
          buffer: req.file?.buffer || null,
          mimeType: req.file?.mimetype || '',
          filename: req.file?.originalname || '',
          resumeText,
          targetRole,
        })
        const skills = Array.isArray(prepared.canonicalResume?.skills)
          ? prepared.canonicalResume.skills.map((s) => (typeof s === 'string' ? s : s?.name || '')).filter(Boolean)
          : []
        resumeContext = {
          canonicalResume: prepared.canonicalResume,
          extractedFacts: prepared.extractedFacts,
          targetRole: prepared.targetRole || targetRole,
          coreSkills: skills,
        }
      } catch (resErr) {
        console.warn('[LinkedInAgentRoute] Could not prepare canonical resume context:', resErr.message)
      }
    }

    // Stage 2: Evaluate LinkedIn with cross-agent context bridging
    const evaluation = await evaluateLinkedIn({
      linkedinData,
      activityData,
      resumeContext,
      runLlm,
    })

    return res.status(200).json({
      success: true,
      analysis: evaluation,
      score: evaluation.score,
      grade: evaluation.grade,
      gradeLabel: evaluation.gradeLabel,
      checks: evaluation.checks,
      issues: evaluation.issues,
      timelineMismatches: evaluation.timelineMismatches,
      titleDrift: evaluation.titleDrift,
      skillGaps: evaluation.skillGaps,
      discrepancies: evaluation.discrepancies,
      missingSkills: evaluation.missingSkills,
      activitySignals: evaluation.activitySignals || null,
      thoughtLeadership: evaluation.thoughtLeadership || null,
      optimizations: evaluation.optimizations,
      inferredFromResume: evaluation.inferredFromResume || false,
      scrapeWarning,
      telemetry: {
        latencyMs: Date.now() - startedAt,
        hasResumeContext: Boolean(resumeContext.canonicalResume),
        profileSource: evaluation.inferredFromResume ? 'resume_inferred' : 'linkedin_scraped',
      },
    })
  } catch (err) {
    console.error('[LinkedInAgentRoute] Evaluation error:', err)
    return res.status(500).json({
      success: false,
      error: 'Could not evaluate this LinkedIn profile. Please try again.', // Round11 err leak band
    })
  }
})

export default router
