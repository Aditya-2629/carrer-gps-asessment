import mongoose from 'mongoose'
import User from '../models/User.js'
import VisitorSession from '../models/VisitorSession.js'
import { getGlobalSettings, normalizeSocialLinksConfig } from '../models/AppSettings.js'
import getGeminiPrompt from '../utils/geminiPrompt.js'
import { sendAdminReportEmail, sendBookCallNotification, sendCandidatePreviewEmail } from '../utils/adminEmails.js'
import {
  scrapeLinkedInProfile,
  normalizeLinkedinSlug,
  isLinkedinProfileMatchingUrl,
  makeUnavailableLinkedinAgent,
} from '../utils/apifyLinkedInScraper.js'
import { resolveMarketBucket, mapYearsToBucket, normalizeRoleTaxonomy } from '../agents/resume/market/marketBucketResolver.js'
import { getMarketDataForBucket, triggerFastCatchForBucket, inFlightFastCatch, ensurePriorityMarketBucket } from '../agents/resume/market/marketJdRetriever.js'
import JobMarketBucket from '../models/JobMarketBucket.js'
import JobMarketVersion from '../models/JobMarketVersion.js'
import { buildRAGContext, buildSmartQuery } from '../utils/ragEngine.js'
import { ResumeAgent } from '../agents/resume/resumeAgent.js'
import { analyzeLinkedInProfile, evaluateLinkedIn } from '../agents/linkedin/linkedinAgent.js'
import { runCareerAgents } from '../agents/orchestrator.js'
import { generateReportBundle } from '../services/reportGeneration.js'
import { VALID_FORM_KEYS } from '../utils/assessmentFormatting.js'
import { generateAtsResumeDocx } from '../utils/resumeDocxGenerator.js'
import { buildAtsTailoredDocx } from '../services/docxResumeService.js'
import {
  classifyConfirmations,
  buildConfirmationRecords,
  mergeConfirmationRecords,
  confirmationSummary,
  skillSense,
} from '../services/confirmationRecord.js'
import { determineSkillBucket, cleanTargetRoleTitle, sanitizeAndValidateResume } from '../services/resumeValidator.js'
import { weaveKeywordsAndBuildLedger } from '../agents/resume/market/smartKeywordWeaver.js'
import { llmGateway } from '../ai/gateway/llmGateway.js'
import { costTracker } from '../utils/costTracker.js'
import { analyzeTimeline } from '../agents/resume/signals/timelineAnalyzer.js'
import { isR2Configured, uploadToR2, deleteFromR2 } from '../services/r2StorageService.js'
import { redactReportAsync } from '../utils/redactReportAsync.js'
import { syncRewritesForCandidateRead, stampCanonicalNumbers, canonicalOverallScore } from '../utils/unlockedQualityFixes.js' // Round81 purane report rewrites candidate read par sync
import { resolveShippedRewriteText, syncShippedRewriteAliases } from '../utils/emptyRewriteGuard.js'
import { regenerationUnlockReset } from '../utils/unlockGrant.js'
import { validateAnswersInput, validateResumeFile } from '../services/wireupGuards.js'
import { recordError } from '../services/errorTracking.js'
import { acquirePaidLane, paidLane429, isGenerationRunning } from '../utils/paidLaneGuard.js'
import { verifyUserToken } from '../utils/userAuth.js'
import { verifyAdminToken, verifyPreviewToken } from '../utils/adminAuth.js'
import { extractShipGate } from '../services/adminV2View.js'
import { PRECISION } from '../ai/promptPrecision.js'
import { sanitizeMongoInputs } from '../utils/sanitizeMongoInputs.js' // Round18 multipart/JSON.parse sanitizer bypass band
import { normalizeLinkedInUrl, extractLinkedInUrl } from '../utils/linkedinUrlUtils.js' // Round28 strict extraction (substring bypass band)
import crypto from 'crypto'

function compactLinkedinData(raw) {
  if (!raw || typeof raw !== 'object') return null
  return {
    fullName: raw.fullName || raw.name || '',
    headline: raw.headline || '',
    pictureUrl: raw.pictureUrl || raw.profilePic || raw.profilePicHighQuality || raw.profilePicture || raw.avatar || '',
    about: typeof raw.about === 'string' ? raw.about.slice(0, 2500) : (typeof raw.summary === 'string' ? raw.summary.slice(0, 2500) : ''),
    connectionsCount: raw.connectionsCount ?? raw.connections ?? null,
    experiences: Array.isArray(raw.experiences) ? raw.experiences.slice(0, 8) : (Array.isArray(raw.positions) ? raw.positions.slice(0, 8) : []),
    skills: Array.isArray(raw.skills) ? raw.skills.slice(0, 30) : [],
    url: raw.url || raw.profileUrl || raw.linkedinUrl || '',
    location: raw.location || '',
  }
}

// Helper to balance unclosed opening parentheses before a final period
export function balanceParentheses(str) {
  if (!str || typeof str !== 'string') return str
  const openCount = (str.match(/\(/g) || []).length
  const closeCount = (str.match(/\)/g) || []).length
  if (openCount > closeCount) {
    const diff = openCount - closeCount
    if (/\.\s*$/.test(str)) {
      return str.replace(/\.\s*$/, ')'.repeat(diff) + '.')
    }
    return str + ')'.repeat(diff)
  }
  return str
}

export function decodeHtmlEntities(str) {
  if (!str || typeof str !== 'string') return str
  return str
    .replace(/&(?:amp|Amp);?/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
}


export function mapCanonicalResumeToResumeJson(canonicalResume) {
  if (!canonicalResume || typeof canonicalResume !== 'object') return null
  const cand = canonicalResume.candidate || {}
  const rawExp = canonicalResume.experiences || canonicalResume.experience || []

  const timelineData =
    canonicalResume.timeline ||
    (Array.isArray(rawExp) && rawExp.length > 0 ? analyzeTimeline(canonicalResume) : null)

  const rawTotalExpYears =
    canonicalResume.totalExperienceYears ??
    timelineData?.summary?.totalExperienceYears ??
    timelineData?.totalExperienceYears ??
    timelineData?.careerDuration?.totalYears ??
    0

  const totalExperienceYears = Math.round(rawTotalExpYears * 10) / 10
  const floorYears = Math.floor(totalExperienceYears)
  const years_of_experience =
    canonicalResume.years_of_experience ||
    (floorYears >= 1 ? `${floorYears}+ years` : (totalExperienceYears > 0 ? `${totalExperienceYears} years` : ''))

  canonicalResume.totalExperienceYears = totalExperienceYears
  canonicalResume.years_of_experience = years_of_experience

  const cleanMapText = (v) => decodeHtmlEntities(String(v || ''))
    .replace(/\[Extracted\s+Document\s+Links:[^\]]*\]/gi, ' ')
    .replace(/\s{2,}/g, ' ').trim()
  const experiences = Array.isArray(rawExp) ? rawExp.map((e) => ({
    role: cleanMapText(e.role || e.title || '').replace(/\s+(?:United States(?:\s*\/\s*India)?|India|USA|Remote)$/i, '').trim(),
    company: e.company || e.organization || '',
    location: e.location || '',
    startDate: e.startDate || e.start_date || '',
    endDate: e.endDate || e.end_date || '',
    isCurrent: e.isCurrent === true || e.current === true, // Round80
    bullets: Array.isArray(e.bullets)
      ? e.bullets.map((b) => (typeof b === 'string' ? b : b?.text || b?.bullet || '')).filter(Boolean)
      : (Array.isArray(e.bulletPoints) ? e.bulletPoints : []),
  })) : []

  const rawProj = canonicalResume.projects || []
  const projects = Array.isArray(rawProj) ? rawProj.map((p) => ({
    title: p.title || p.name || '',
    techStack: Array.isArray(p.techStack) ? p.techStack.join(', ') : (p.techStack || (Array.isArray(p.technologies) ? p.technologies.join(', ') : (p.technologies || ''))),
    dates: p.dates || (p.startDate && p.endDate ? `${p.startDate} - ${p.endDate}` : (p.startDate || '')),
    startDate: p.startDate || '',
    endDate: p.endDate || '',
    description: p.description || '',
    link: p.link || p.url || p.demo || p.github || '',
    url: p.url || p.link || p.demo || p.github || '',
    bullets: Array.isArray(p.bullets) && p.bullets.length > 0
      ? p.bullets.map((b) => (typeof b === 'string' ? b : b?.text || b?.bullet || '')).filter(Boolean)
      : [p.description].filter(Boolean),
  })) : []

  // Certifications / achievements / languages / links must survive the
  // canonical -> resumeJson hop (previously certifications were dropped here
  // even though the canonical resume had them).
  const toTextList = (arr) => (Array.isArray(arr) ? arr : [])
    .map((item) => cleanMapText(typeof item === 'string' ? item : (item?.name || item?.text || item?.title || '')))
    .filter(Boolean)
  const certifications = toTextList(
    canonicalResume.certifications || canonicalResume.licensesAndCertifications || []
  )
  const achievements = toTextList(canonicalResume.achievements || [])
  const languages = toTextList(canonicalResume.languages || [])
  const links = (Array.isArray(canonicalResume.links) ? canonicalResume.links : [])
    .map((item) => {
      if (typeof item === 'string') return { label: '', url: item.trim() }
      return {
        label: String(item?.label || item?.name || item?.title || '').trim(),
        url: String(item?.url || item?.link || item?.href || '').trim(),
      }
    })
    .filter((l) => l.url)
  const portfolioLink = links.find((l) => /portfolio|website|personal\s*site/i.test(l.label))

  const rawSkills = canonicalResume.skills || []
  let skills = []
  if (Array.isArray(rawSkills)) {
    skills = rawSkills.map((s) => cleanMapText(typeof s === 'string' ? s : s?.name || '')).filter(Boolean)
  } else if (rawSkills && typeof rawSkills === 'object') {
    skills = Object.values(rawSkills).flat().map((s) => cleanMapText(typeof s === 'string' ? s : s?.name || '')).filter(Boolean)
  }

  const rawEdu = canonicalResume.education || []
  const education = Array.isArray(rawEdu) ? rawEdu.map((ed) => {
    if (typeof ed === 'string') return cleanMapText(ed)
    // Graduation year only (last year of the range), never start year.
    const years = String(ed.dates || ed.year || ed.graduationYear || '').match(/\b(?:19|20)\d{2}\b/g)
    const gradYear = years && years.length ? years[years.length - 1] : ''
    return [cleanMapText(ed.degree), cleanMapText(ed.institution || ed.school), gradYear].filter(Boolean).join(', ')
  }).filter(Boolean) : []

  let summary = ''
  if (typeof canonicalResume.summary === 'string') {
    summary = canonicalResume.summary.trim()
  } else if (canonicalResume.summary && typeof canonicalResume.summary === 'object') {
    summary = (canonicalResume.summary.text || canonicalResume.summary.content || '').trim()
  }

  return {
    candidate_name: cand.name || canonicalResume.candidate_name || '',
    headline: cleanMapText(cand.headline || canonicalResume.headline || ''),
    target_role: cleanMapText(cand.targetRole || canonicalResume.target_role || '')
      .replace(/\s+(?:United States(?:\s*\/\s*India)?|India|USA|Remote)$/i, '').trim(),
    totalExperienceYears: totalExperienceYears || 0,
    years_of_experience: years_of_experience || '3+ years',
    contact: {
      email: cand.contact?.email || canonicalResume.contact?.email || cand.email || '',
      phone: cand.contact?.phone || canonicalResume.contact?.phone || cand.phone || '',
      location:
        (cand.contact?.location && cand.contact.location !== 'N/A' ? cand.contact.location : '') ||
        (canonicalResume.contact?.location && canonicalResume.contact.location !== 'N/A' ? canonicalResume.contact.location : '') ||
        (cand.location && cand.location !== 'N/A' ? cand.location : '') ||
        (canonicalResume.location && canonicalResume.location !== 'N/A' ? canonicalResume.location : '') ||
        '',
      linkedin: cand.contact?.linkedin || canonicalResume.contact?.linkedin || cand.linkedin || '',
      github: cand.contact?.github || canonicalResume.contact?.github || cand.github || '',
      portfolio: cand.contact?.portfolio || canonicalResume.contact?.portfolio || cand.portfolio || portfolioLink?.url || '',
      website: cand.contact?.website || canonicalResume.contact?.website || cand.website || portfolioLink?.url || '',
    },
    summary,
    experiences,
    experience: experiences,
    projects,
    skills,
    education,
    certifications,
    achievements,
    languages,
    links,
    canonicalResume,
  }
}

// Save answers and resume upload
const saveAnswersSeen = new Map() // Team5 N14: duplicate submit guard (single-instance; DB unique index pending)
export const saveAnswers = async (req, res) => {
  const { userId } = req.body || {}
  // Round10 IDOR: userSessionGuard multer se PEHLE chalta hai, multipart
  // body tab khaali hoti hai — guard ka body.userId check bypass ho jaata
  // tha. Koi bhi OTP-verified user doosre candidate ke answers/resume
  // overwrite + LinkedIn clear kar sakta tha. Ownership yahan, parse ke baad.
  if (!req.isAdmin && userId && String(req.userId || '') !== String(userId)) {
    return res.status(403).json({ success: false, message: 'Forbidden: You do not have permission to access this resource.' })
  }
  let { answers, semanticProfile } = req.body

  if (!userId || !answers) {
    return res.status(400).json({ message: 'User ID and answers are required.' })
  }

  if (!mongoose.Types.ObjectId.isValid(userId)) {
    return res.status(400).json({ message: 'Invalid User ID format.' })
  }

  const pipelineRunId = String(userId)
  const sessionId = req.body?.sessionId || req.headers['x-session-id'] || null

  return costTracker.runWithContext({ runId: pipelineRunId, userId, sessionId }, async () => {
    costTracker.setActiveRunId(pipelineRunId, userId, sessionId)

    // Parse answers JSON string if sent via multipart/form-data
    if (typeof answers === 'string') {
      try {
        answers = JSON.parse(answers)
      } catch (e) {
        return res.status(400).json({ message: 'Invalid answers JSON format.' })
      }
    }

    // Parse semanticProfile JSON string if sent via multipart/form-data
    if (typeof semanticProfile === 'string') {
      try {
        semanticProfile = JSON.parse(semanticProfile)
      } catch (e) {
        console.warn('Could not parse semanticProfile JSON in saveAnswers:', e)
      }
    }

    // Round18: multipart JSON.parse sanitizer bypass — parsed objects bhi sanitize.
    answers = sanitizeMongoInputs(answers)
    if (semanticProfile && typeof semanticProfile === 'object') semanticProfile = sanitizeMongoInputs(semanticProfile)
    // Team5 N10/N27/N36: NoSQL/size/empty-form guard before storing.
    const answersCheck = validateAnswersInput(answers, semanticProfile)
    if (!answersCheck.ok) {
      return res.status(400).json({ success: false, code: 'INVALID_ANSWERS',
        message: `The form data is not correct: ${answersCheck.errors.join('; ')}` })
    }
    const dupKey = crypto.createHash('sha256')
      .update(`${userId}:${JSON.stringify(answers)}:${req.file?.originalname || ''}:${req.file?.buffer?.length || 0}`)
      .digest('hex')
    const dupAt = saveAnswersSeen.get(dupKey)
    if (dupAt && Date.now() - dupAt < 120000 && !req.file) {
      return res.status(200).json({ success: true, duplicate: true,
        message: 'This same form was just submitted — it was not processed again.' })
    }
    saveAnswersSeen.set(dupKey, Date.now())
    if (saveAnswersSeen.size > 1000) saveAnswersSeen.clear()
    if (!Object.keys(answers).some((k) => VALID_FORM_KEYS.has(k))) {
      return res.status(400).json({ success: false, code: 'ANSWERS_EMPTY',
        message: 'The form is empty — please answer the questions first, then submit.' })
    }
    try {
      const user = await User.findById(userId)

      if (!user) {
        return res.status(404).json({ message: 'User not found.' })
      }

      if (!user.isVerified) {
        return res.status(401).json({ message: 'Unauthorized. Email not verified.' })
      }

      // Save answers & AI-semantic profile (sanitized to valid 12-step form keys)
      const sanitizedAnswers = {}
      for (const [k, v] of Object.entries(answers || {})) {
        if (VALID_FORM_KEYS.has(k)) {
          sanitizedAnswers[k] = v
        }
      }
    // Round81: re-submit par answers overwrite CRM pipeline stage
    // (answers.leadPipeline) uda deta tha — admin stage wapas 'new'
    // lagta tha. Pipeline/callBooked admin-owned hai, candidate
    // answers se kabhi overwrite nahi.
    if (user.answers?.leadPipeline) sanitizedAnswers.leadPipeline = user.answers.leadPipeline
    if (user.answers?.callBooked !== undefined) sanitizedAnswers.callBooked = user.answers.callBooked
    user.answers = sanitizedAnswers
    if (semanticProfile) {
      user.semanticProfile = semanticProfile
    }

    let rawAttr = req.body?.attribution
    if (typeof rawAttr === 'string') {
      try {
        rawAttr = JSON.parse(rawAttr)
      } catch {
        rawAttr = null
      }
    }
    if (rawAttr && typeof rawAttr === 'object') {
      user.attribution = {
        source: String(rawAttr.source || 'direct').trim().slice(0, 100) || 'direct',
        medium: String(rawAttr.medium || '').trim().slice(0, 100),
        campaign: String(rawAttr.campaign || '').trim().slice(0, 128),
        referrer: String(rawAttr.referrer || '').trim().slice(0, 256),
      }
    } else if (!user.attribution?.source) {
      user.attribution = { source: 'direct', medium: '', campaign: '', referrer: '' }
    }

    // 1. Determine LinkedIn URL strictly submitted in THIS run's answers.
    // Round28: pehle sirf substring 'linkedin.com/in/' dekha jaata tha —
    // 'javascript:alert(1)//linkedin.com/in/x' aur
    // 'https://evil.example/linkedin.com/in/x' dono pass hokar
    // user.linkedinUrl mein store ho jaate the (admin href click-XSS +
    // galat profile scrape class). Ab wahi strict normalizer jo scrape
    // lane use karta hai: explicit field = poora URL valid ho, baaki
    // answers = token-boundary extraction. Store canonical URL hi hoga.
    // Phase 6R item 1: explicit skipLinkedin wins over every URL
    // token anywhere in answers — a cleared LinkedIn never resurrects
    // from resume/other-field text.
    const explicitSkipLinkedin = answers.skipLinkedin === true || answers.skipLinkedin === 'true' ||
      semanticProfile?.skipLinkedin === true || semanticProfile?.answers?.skipLinkedin === true
    let extractedLinkedinUrl = null
    const explicitUrlCandidates = explicitSkipLinkedin ? [] : [answers.linkedin, answers.linkedinUrl, answers['linkedin-url']]
    for (const candidate of explicitUrlCandidates) {
      const normalized = typeof candidate === 'string' ? normalizeLinkedInUrl(candidate) : ''
      if (normalized) {
        extractedLinkedinUrl = normalized
        break
      }
    }
    if (!extractedLinkedinUrl && !explicitSkipLinkedin) {
      for (const [, val] of Object.entries(answers)) {
        const extracted = typeof val === 'string' ? extractLinkedInUrl(val) : ''
        if (extracted) {
          extractedLinkedinUrl = extracted
          break
        }
      }
    }

    // Canonical URL questionnaire answers mein bhi rakho: frontend
    // answers.linkedinUrl bhejta hai, downstream answers.linkedin
    // padhta hai — pehle sanitized answers se URL gir jaata tha aur
    // generateReport stored user.linkedinUrl ko bhi wipe kar deta tha
    // (28 Dec Alekya: URL diya, phir bhi "could not access").
    if (extractedLinkedinUrl && user.answers && typeof user.answers === 'object') {
      user.answers.linkedin = extractedLinkedinUrl
      user.answers.linkedinUrl = extractedLinkedinUrl
    }
    // Persist the opt-out itself (was dropped by VALID_FORM_KEYS):
    // no submitted URL = skip, so generation/report hide LinkedIn.
    const skipLinkedin = explicitSkipLinkedin || !extractedLinkedinUrl
    if (user.answers && typeof user.answers === 'object') {
      user.answers.skipLinkedin = skipLinkedin
      if (skipLinkedin) {
        user.answers.linkedin = ''
        user.answers.linkedinUrl = ''
      }
    }
    if (user.semanticProfile && typeof user.semanticProfile === 'object') {
      user.semanticProfile = {
        ...user.semanticProfile,
        skipLinkedin,
        linkedinUrl: skipLinkedin ? '' : extractedLinkedinUrl,
        answers: {
          ...(user.semanticProfile.answers && typeof user.semanticProfile.answers === 'object' ? user.semanticProfile.answers : {}),
          linkedin: skipLinkedin ? '' : extractedLinkedinUrl,
          linkedinUrl: skipLinkedin ? '' : extractedLinkedinUrl,
          skipLinkedin,
        },
      }
    }

    const previousSlug =
      normalizeLinkedinSlug(user.linkedinUrl) ||
      normalizeLinkedinSlug(user.linkedinData?.url || user.linkedinData?.profileUrl || user.linkedinData?.linkedinUrl)
    const submittedSlug = normalizeLinkedinSlug(extractedLinkedinUrl)
    const hasDifferentLinkedinUrl = Boolean(previousSlug && (!submittedSlug || previousSlug !== submittedSlug))

    // Explicitly clear previous LinkedIn fields on new resume upload without a fresh URL,
    // when no LinkedIn URL was provided for this run, or when the submitted URL changed.
    if (!extractedLinkedinUrl || hasDifferentLinkedinUrl) {
      user.linkedinData = null
      user.linkedinProfile = null
      user.linkedinActivityData = null
      user.linkedinActivitySignals = null
      user.linkedin_agent = null
      user.linkedinAgent = null
      if (user.answers && typeof user.answers === 'object') {
        delete user.answers.linkedinData
        delete user.answers.linkedinActivityData
        delete user.answers.linkedinActivitySignals
      }
      if (!extractedLinkedinUrl) {
        user.linkedinUrl = null
        if (user.answers && typeof user.answers === 'object') {
          delete user.answers.linkedin
          delete user.answers.linkedinUrl
          delete user.answers['linkedin-url']
        }
      }
    }

    // Client-supplied LinkedIn/activity JSON never trusted; server scrapes.
    if (answers.linkedinData && !extractedLinkedinUrl) {
      user.linkedinData = null
      user.linkedinProfile = null
    }

    // 1. Handle uploaded resume file FIRST via Multer (never store binary Buffer in MongoDB)
    if (req.file) {
      const fileCheck = validateResumeFile(req.file.buffer, req.file.originalname)
      if (!fileCheck.ok) {
        return res.status(422).json({ success: false, code: fileCheck.code,
          nextAction: 'reupload_resume', message: fileCheck.message })
      }
      user.resumeData = null
      user.resumeName = req.file.originalname
      if (!extractedLinkedinUrl) {
        user.linkedinUrl = null
        user.linkedinData = null
        user.linkedinProfile = null
        user.linkedinActivityData = null
        user.linkedinActivitySignals = null
        user.linkedin_agent = null
        user.linkedinAgent = null
      }
      if (isR2Configured()) {
        const r2Key = `resumes/${user._id}/${crypto.randomUUID()}_${req.file.originalname.replace(/[^\w.\-]/g, '_')}`
        // Round23: purani raw resume R2 par orphan reh jaati thi — nayi
        // upload safal ho to purani key delete (delete cascade sirf
        // latest resumeR2Key jaanta hai).
        const previousR2Key = user.resumeR2Key || null
        uploadToR2(r2Key, req.file.buffer, req.file.mimetype).then((r2Res) => {
          if (r2Res.uploaded) {
            User.updateOne({ _id: user._id }, { $set: { resumeR2Key: r2Res.key } }).catch(() => {})
            if (previousR2Key && previousR2Key !== r2Res.key) void deleteFromR2(previousR2Key)
          }
        }).catch(() => {})
      }

      // Same file bytes as the stored parse: reuse resumeJson as-is
      // (refresh/re-submit must not re-parse or re-bill). A different file
      // wipes the previous parse so stale data never contaminates a run.
      const uploadedFileHash = crypto.createHash('sha256').update(req.file.buffer).digest('hex')
      const reuseStoredParse = Boolean(
        user.resumeFileHash && user.resumeFileHash === uploadedFileHash
        && user.resumeJson
        && (user.resumeJson.experiences?.length || user.resumeJson.experience?.length || user.resumeJson.skills?.length)
      )
      if (reuseStoredParse) {
        console.log(`[AssessmentController] Same resume file hash (${uploadedFileHash.slice(0, 10)}…) — reusing stored parse, 0 parse calls.`)
      } else {
        user.resumeJson = null
        user.resumeFileHash = uploadedFileHash
      }

      if (!reuseStoredParse) {
        // Client canonicalResume/precomputed never trusted; parse file server-side.
        let precomputed = null

        // 1. If ResumeAgent has already parsed the uploaded file into canonicalResume,
        // reject stale/corrupted precomputed data (stemmed words or truncated roles) before reusing
        const precomputedStr = precomputed ? JSON.stringify(precomputed) : ''
        const precomputedExps = precomputed?.experience || precomputed?.experiences || []
        const hasCorruptPrecomputed =
          /\b(?:Examin|Replac|Compar|Investigat)\b/.test(precomputedStr) ||
          (Array.isArray(precomputedExps) && precomputedExps.some((e) => !Array.isArray(e?.bullets) || e.bullets.length === 0))

        if (precomputed && !hasCorruptPrecomputed && (precomputed.candidate || precomputed.experience || precomputed.experiences || precomputed.skills)) {
          console.log('[AssessmentController] Reusing precomputed canonicalResume (0ms mapping, 0 LLM calls)') // Round20 filename log mein nahi
          user.resumeJson = mapCanonicalResumeToResumeJson(precomputed)
        } else {
          if (hasCorruptPrecomputed) {
            console.log('[AssessmentController] Bypassed stale/stemmed precomputed canonicalResume; re-parsing buffer cleanly') // Round20
          }
          // Deterministic parse via ResumeAgent.prepareCanonicalContext (0 LLM calls, ~50ms)
          try {
            const targetRole = answers.targetRole || answers.role || ''
            const canonicalCtx = await ResumeAgent.prepareCanonicalContext({
              buffer: req.file.buffer,
              mimeType: req.file.mimetype,
              filename: req.file.originalname,
              targetRole,
            })
            if (canonicalCtx?.canonicalResume && (canonicalCtx.canonicalResume.experience?.length || canonicalCtx.canonicalResume.experiences?.length || canonicalCtx.canonicalResume.skills?.length)) {
              console.log('[AssessmentController] Mapped canonicalResume from ResumeAgent (0ms LLM time)') // Round20
              user.resumeJson = mapCanonicalResumeToResumeJson(canonicalCtx.canonicalResume)
            }
          } catch (prepErr) {
            console.warn('[AssessmentController] Deterministic prepareCanonicalContext fallback:', prepErr.message)
          }
        }
      }

      // 2. Deterministic fallback if resumeJson is missing or empty (0 LLM calls)
      if (!user.resumeJson || (!user.resumeJson.experiences?.length && !user.resumeJson.experience?.length && !user.resumeJson.skills?.length)) {
        const targetRole = answers.targetRole || answers.role || ''
        user.resumeJson = {
          candidate: { targetRole, name: user.name || '' },
          experiences: [],
          skills: [],
        }
      }

      // Pipeline Warming: Immediate 35-JD market scraping upon resume upload if bucket is cold or under-sampled (< 35 JDs)
      if (user.resumeJson) {
        try {
          const targetRole = answers.targetRole || answers.role || user.resumeJson?.candidate?.targetRole || user.resumeJson?.targetRole || 'Professional'
          const resumeTotalExp = Number(
            user.resumeJson?.totalExperienceYears ??
            user.resumeJson?.candidate?.totalExperienceYears ??
            user.resumeJson?.years_of_experience ??
            0
          )
          const userAnswerYoe = answers.experience || answers.experienceYears || answers.yoe || ''
          const bucketRes = resolveMarketBucket({
            targetRole,
            canonicalResume: user.resumeJson,
            userAnswerYoe,
            totalExperienceYears: resumeTotalExp,
          })

          ensurePriorityMarketBucket({
            roleTitle: targetRole,
            canonicalResume: user.resumeJson,
            userAnswerYoe,
          }).catch((warmErr) => {
            console.warn(`[AssessmentController] Priority market prefetch notice for "${targetRole}":`, warmErr.message)
          })
        } catch (warmupErr) {
          console.warn('[AssessmentController] Answer save market bucket warming non-fatal error:', warmupErr.message)
        }
      }
    }

    // 2+3. TeamC speed (28 Dec): LinkedIn scrape + synthesis yahan
    // SERIAL nahi chalega — candidate submit par scrape (~10-20s) +
    // synthesis LLM ka wait generation shuru hone se pehle jud raha tha.
    // Ab sirf URL record + stale clear; scrape report generation mein
    // writer lane ke parallel, synthesis LinkedIn lane mein writer ke
    // parallel chalegi (same 1 scrape cache/checkpoint, same 1 LLM
    // call — duplicate zero). Slug-mismatch data kabhi reuse nahi.
    if (extractedLinkedinUrl) {
      user.linkedinUrl = extractedLinkedinUrl
      if (user.linkedinData && !isLinkedinProfileMatchingUrl(user.linkedinData, extractedLinkedinUrl)) {
        console.warn('[AssessmentController] Discarding stale user.linkedinData (URL mismatch)') // Round22 profile URL log mein nahi
        user.linkedinData = null
        user.linkedinProfile = null
      } else if (user.linkedinData) {
        user.linkedinProfile = user.linkedinData
      }
      // Purana agent naye resume/answers ke saath stale ho sakta hai —
      // report lane fresh banayegi. Data matching ho tab bhi agent
      // fresh (resume badla ho sakta hai), isliye null = pending.
      user.linkedin_agent = null
      user.linkedinAgent = null
      console.log('[AssessmentController] LinkedIn scrape+synthesis deferred to report generation (parallel lanes).')
    } else {
      const unavailable = makeUnavailableLinkedinAgent('not_provided', null)
      user.linkedinUrl = null
      user.linkedinData = null
      user.linkedinProfile = null
      user.linkedin_agent = unavailable
      user.linkedinAgent = unavailable
    }

    // Round 4 safe default: coupon grant preserve (count generation
    // entry par), call/admin unlock reset — utils/unlockGrant.js.
    const saveReset = regenerationUnlockReset(user)
    // New answers/resume supersede the stored report: mark it stale so
    // no surface (candidate read, coupon, admin deliver/preview)
    // presents the previous report as current while regeneration runs
    // or if it never runs. Cleared on fresh generation / hash reuse.
    if (user.aiReport) user.reportStaleAt = new Date()
    user.reportUnlocked = saveReset.fields.reportUnlocked
    user.unlockedAt = saveReset.fields.unlockedAt
    user.deliveredAt = null
    if (saveReset.fields.accessGrant) { user.accessGrant = saveReset.fields.accessGrant; user.markModified?.('accessGrant') }

    await user.save()

    await VisitorSession.updateMany(
      // Team5 N35: an email match does not attach someone else's session —
      // only the session with your own userId is completed.
      { userId: user._id },
      { $set: { completed: true, userId: user._id, maxStepReached: 4 } }
    ).catch(() => {})

    // Team1 wire-up: silent success on parse-fail/empty resume is off —
    // a clear 422 + re-upload state (scanned/password/corrupt).
    if (!user.resumeJson?.experiences?.length && !user.resumeJson?.experience?.length && !user.resumeJson?.skills?.length) {
      // Upload-time parse already read this resume (mobile/LinkedIn were
      // extracted from it). If the file itself did not reach this request
      // (reload/deploy), fall back to that parsed canonical resume
      // instead of falsely calling a readable resume unreadable.
      try {
        const pre = typeof req.body?.precomputedResumeJson === 'string'
          ? JSON.parse(req.body.precomputedResumeJson)
          : req.body?.precomputedResumeJson
        if (pre && (pre.experience?.length || pre.experiences?.length || pre.skills?.length)) {
          user.resumeJson = mapCanonicalResumeToResumeJson(pre)
          await user.save()
        }
      } catch (_preErr) {}
    }
    if (!user.resumeJson?.experiences?.length && !user.resumeJson?.experience?.length && !user.resumeJson?.skills?.length) {
      // No file in this request means we never received it (e.g. page
      // reload lost it) - do not blame the candidate's file as scanned.
      if (!req.file) {
        return res.status(422).json({
          success: false, code: 'RESUME_FILE_MISSING', nextAction: 'reupload_resume',
          message: 'We could not find your uploaded resume. Please upload your resume again.',
        })
      }
      return res.status(422).json({
        success: false, code: 'RESUME_PARSE_FAILED', nextAction: 'reupload_resume',
        message: 'We could not read this resume file. Please upload the original PDF or Word file.',
      })
    }
    return res.status(200).json({
      message: 'Answers, resume, and LinkedIn data processed successfully.',
      resumeJson: user.resumeJson,
      linkedinData: user.linkedinData,
      linkedinActivityData: user.linkedinActivityData,
      linkedinActivitySignals: user.linkedinActivitySignals,
      linkedinAgent: user.linkedin_agent || user.linkedinAgent || null,
      linkedin_agent: user.linkedin_agent || user.linkedinAgent || null,
    })
  } catch (error) {
    // 28 Dec Team D: catch-all 503 retryable + simple message; raw error
    // candidate ko kabhi nahi, validation 400 upar alag return hote hain.
    console.error('Error in saveAnswers controller:', error)
    return res.status(503).json({
      success: false, code: 'SAVE_ANSWERS_RETRY', retryable: true,
      message: 'We could not save your answers just now. Please wait a moment and try again.',
    })
  }
  })
}

// Generate report and notify admin
export const generateReport = async (req, res) => {
  const settings = await getGlobalSettings().catch(() => null)
  if (settings?.aiPaused) {
    return res.status(503).json({
      success: false,
      code: 'AI_PAUSED',
      message: settings.maintenanceMessage || 'AI Career GPS analysis is temporarily paused for maintenance.',
    })
  }

  const { userId } = req.body
  let { semanticProfile } = req.body

  if (!userId) {
    return res.status(400).json({ message: 'User ID is required.' })
  }

  if (!mongoose.Types.ObjectId.isValid(userId)) {
    return res.status(400).json({ message: 'Invalid User ID format.' })
  }

  // Round12: direct generation report-job queue + 5/hour guard bypass
  // karta tha (sirf per-IP limiter). Per-user wahi 5/hour + concurrent 1;
  // admin bypass. Stream lane ke saath bucket shared hai.
  // Admin bypasses the hourly cap, never concurrency: a second
  // generation beside a running report job is double paid work.
  const genGuard = req.isAdmin
    ? (isGenerationRunning(userId)
      ? { allowed: false, reason: 'concurrent', retryAfterSeconds: 30, release: () => {} }
      : { allowed: true, release: () => {} })
    : acquirePaidLane('generation', userId, { maxPerHour: 5, maxConcurrent: 1 })
  if (!genGuard.allowed) {
    return paidLane429(res, genGuard, genGuard.reason === 'concurrent'
      ? 'Your report is already being made — please wait for it to finish.'
      : 'You have created several reports in the last hour. Please wait for the countdown — your saved answers stay safe.')
  }
  try {
  const pipelineRunId = String(userId)
  costTracker.setActiveRunId(pipelineRunId)

  if (typeof semanticProfile === 'string') {
    try {
      semanticProfile = JSON.parse(semanticProfile)
    } catch (e) {
      console.warn('Could not parse semanticProfile JSON in generateReport:', e)
    }
  }
  // Round11: report-job par 200KB cap tha, yahan 2MB body seedha bundle
  // mein jaata tha. Bada = null (candidate drop nahi, profile optional).
  if (semanticProfile != null &&
      (typeof semanticProfile !== 'object' || Array.isArray(semanticProfile) ||
       JSON.stringify(semanticProfile).length > 200000)) {
    semanticProfile = null
  }

  const reportRunId = String(userId)
  const sessionId = req.body?.sessionId || req.headers['x-session-id'] || null

  return costTracker.runWithContext({ runId: reportRunId, userId, sessionId }, async () => {
    costTracker.setActiveRunId(reportRunId, userId, sessionId)

    try {
      const reportStartTime = Date.now()
      console.log(`[AssessmentController] Starting Single-Pass High-Speed Report Generation for user ${userId}...`)

      // Reset unlock/delivery flags for every new report run and clear stale LinkedIn cache on missing/mismatched URL
      const existingUser = await User.findById(userId)
        .select('linkedinUrl linkedinData linkedinProfile answers reportUnlocked unlockedAt accessGrant')
        .lean()
        .catch(() => null)
      // Stored user.linkedinUrl bhi valid source hai (saveAnswers ne
      // wahi canonical URL rakha tha). Pehle sirf answers dekhe jaate
      // the; answers mein key na ho to stored URL wipe ho jaata tha.
      const skipLinkedin = req.body?.skipLinkedin === true || req.body?.skipLinkedin === 'true' ||
        semanticProfile?.skipLinkedin === true || semanticProfile?.answers?.skipLinkedin === true ||
        existingUser?.answers?.skipLinkedin === true
      const submittedLiUrl = skipLinkedin ? '' : normalizeLinkedInUrl(String(
        req.body?.linkedinUrl ??
        req.body?.linkedin ??
        existingUser?.answers?.linkedin ??
        existingUser?.answers?.linkedinUrl ??
        existingUser?.answers?.['linkedin-url'] ??
        existingUser?.linkedinUrl ??
        ''
      ).trim())
      const userResetFields = { ...regenerationUnlockReset(existingUser, { countRegeneration: true }).fields }
      if (!submittedLiUrl) {
        const unavailable = makeUnavailableLinkedinAgent('not_provided', null)
        userResetFields.linkedinUrl = null
        userResetFields.linkedinData = null
        userResetFields.linkedinProfile = null
        userResetFields.linkedinActivityData = null
        userResetFields.linkedinActivitySignals = null
        userResetFields.linkedin_agent = unavailable
        userResetFields.linkedinAgent = unavailable
      } else if (
        existingUser?.linkedinData &&
        !isLinkedinProfileMatchingUrl(existingUser.linkedinData, submittedLiUrl)
      ) {
        userResetFields.linkedinData = null
        userResetFields.linkedinProfile = null
        userResetFields.linkedin_agent = makeUnavailableLinkedinAgent('scrape_failed', submittedLiUrl)
        userResetFields.linkedinAgent = userResetFields.linkedin_agent
      }
      await User.updateOne(
        { _id: userId },
        { $set: userResetFields }
      ).catch(() => {})

      // Phase 4: Single-Pass High-Speed Report Generation (<8s target)
      const { user, aiReport } = await generateReportBundle({ userId, semanticProfile, skipLinkedin, linkedinUrl: submittedLiUrl, runId: reportRunId })
      await costTracker.reconcileCandidateCosts({ userId, sessionId }).catch(() => {})
      const totalElapsed = Date.now() - reportStartTime
      console.log(`[AssessmentController] Report successfully finalized and saved to MongoDB in ${totalElapsed}ms.`)
      costTracker.printRunSummary(reportRunId)

      const rawPayload = {
        ...aiReport,
        linkedinActivityData: user?.linkedinActivityData || aiReport?.linkedin_activity_data || null,
        linkedinActivitySignals: user?.linkedinActivitySignals || aiReport?.linkedin_activity_signals || null,
      }
      const responsePayload = await redactReportAsync(rawPayload, {
        cacheKey: { id: String(user?._id || userId), ver: user?.updatedAt || aiReport?.generatedAt || '' },
        teaserModeEnabled: settings ? Boolean(settings.teaserModeEnabled) : true, // fail-closed
        teaserVisiblePercent: Number(settings?.teaserVisiblePercent ?? 50),
        reportUnlocked: Boolean(user?.reportUnlocked),
      })
      if (settings?.teaserModeEnabled && !user?.reportUnlocked) {
        sendCandidatePreviewEmail({ user, aiReport, settings }).catch(() => {})
      }
      return res.status(200).json(responsePayload)
    } catch (error) {
      console.error('Error in generateReport controller:', error)
      void recordError({
        step: 'diagnosis', code: 'REPORT_GENERATION_FAILED', userId,
        message: error?.message || String(error), meta: { via: 'generate_report' },
      })
      const status = error.statusCode || 400
      return res.status(status).json({ message: 'Failed to generate AI report. Please try again.' }) // Round11 err leak band
    }
  })
  } finally { genGuard.release() }
}

// Live Server-Sent Events (SSE) Report Stream
export const generateReportStream = async (req, res) => {
  const settings = await getGlobalSettings().catch(() => null)
  if (settings?.aiPaused) {
    return res.status(503).json({
      success: false,
      code: 'AI_PAUSED',
      message: settings.maintenanceMessage || 'AI Career GPS analysis is temporarily paused for maintenance.',
    })
  }

  const { userId } = req.query

  if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
    return res.status(400).json({ message: 'Valid User ID required.' })
  }

  // Round12: stream bhi wahi generation bucket (direct lane bypass band).
  const genGuard = req.isAdmin
    ? (isGenerationRunning(userId)
      ? { allowed: false, reason: 'concurrent', retryAfterSeconds: 30, release: () => {} }
      : { allowed: true, release: () => {} })
    : acquirePaidLane('generation', userId, { maxPerHour: 5, maxConcurrent: 1 })
  if (!genGuard.allowed) {
    return paidLane429(res, genGuard, 'Your report is already being made or you have created several reports in the last hour — please wait for the countdown.')
  }
  res.on('close', () => genGuard.release())

  // Set SSE Headers
  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache, no-transform')
  res.setHeader('Connection', 'keep-alive')
  res.flushHeaders?.()

  // Round17: client beech mein gaya ho to res.write throw kar sakta
  // hai — progress callback generation ke beech chalta hai, wahan
  // throw = report fail/crash class. Write best-effort.
  const sendProgress = (percent, message) => {
    try { if (!res.writableEnded) res.write(`data: ${JSON.stringify({ percent, message, timestamp: Date.now() })}\n\n`) } catch { /* client gone */ }
  }

  try {
    sendProgress(10, 'Initializing knowledge context & market baselines...')

    // Teaser lock (27 Dec fault-injection): a new report = locked start, exactly
    // like generateReport. Earlier the stream neither reset the unlock nor
    // redacted — a locked candidate got the FULL report.
    // Round 4: coupon grant safe-default preserve (unlockGrant.js);
    // redact neeche actual state se, hardcoded locked nahi.
    const streamUser = await User.findById(userId).select('reportUnlocked unlockedAt accessGrant').lean().catch(() => null)
    const streamReset = regenerationUnlockReset(streamUser, { countRegeneration: true })
    await User.updateOne(
      { _id: userId },
      { $set: streamReset.fields }
    ).catch(() => {})

    const { user, aiReport } = await generateReportBundle({
      userId,
      onProgress: ({ stage, message }) => {
        // TeamC progress truth: sirf real emit hone wale stage names.
        const STAGE_PERCENT = { preparing: 15, linkedin_auditing: 35, agents_running: 25, resume_parsing: 30, atlas_synthesizing: 40, synthesis_done: 55, action_plan_done: 65, full_rewrite_done: 75, dynamic_diagnosis: 80, dynamic_diagnosis_done: 82, linkedin_lane_done: 85, composing: 90 }
        const percent = STAGE_PERCENT[stage] ?? 30
        sendProgress(percent, message)
      },
    })

    sendProgress(100, 'Assessment complete! Rendering dashboard...')
    const streamedReport = await redactReportAsync({
      ...aiReport,
      linkedinActivityData: user?.linkedinActivityData || aiReport?.linkedin_activity_data || null,
      linkedinActivitySignals: user?.linkedinActivitySignals || aiReport?.linkedin_activity_signals || null,
    }, {
      cacheKey: { id: String(user?._id || userId), ver: user?.updatedAt || aiReport?.generatedAt || '' },
      teaserModeEnabled: settings ? Boolean(settings.teaserModeEnabled) : true, // fail-closed
      teaserVisiblePercent: Number(settings?.teaserVisiblePercent ?? 50),
      reportUnlocked: streamReset.preserved, // coupon-preserved unlock only, warna locked
    })
    try { if (!res.writableEnded) res.write(`data: ${JSON.stringify({ complete: true, report: streamedReport })}\n\n`) } catch { /* client gone */ }
    try { res.end() } catch { /* client gone */ }
  } catch (err) {
    console.error('SSE Report Stream Error:', err)
    void recordError({
      step: 'diagnosis', code: 'REPORT_GENERATION_FAILED', userId,
      message: err?.message || String(err), meta: { via: 'generate_report_stream' },
    })
    // Round17: catch ke andar write throw = handler se bahar crash class.
    try { if (!res.writableEnded) res.write(`data: ${JSON.stringify({ error: 'Generation failed. Please try again.' })}\n\n`) } catch { /* client gone */ } // Round11 err leak band
    try { res.end() } catch { /* client gone */ }
  }
}

// Chat / Ask questions about resume & LinkedIn to AI — NOW WITH RAG KNOWLEDGE BASE
// Phase F: this is now a ROUTER agent (Anthropic routing pattern) — it
// classifies the question, loads ONLY the relevant agent's findings, and the
// reply carries deep-links to the report sections it references.

export const CHAT_INTENTS = [
  {
    id: 'resume',
    section: 'resume-ai',
    label: 'AI Resume Diagnosis',
    match: /\b(resume|cv|bullet|rewrite|quantif|ats|summary|keyword|skill|project|experience|achievement)\b/i,
  },
  {
    id: 'linkedin',
    section: 'linkedin-ai',
    label: 'LinkedIn Profile Audit',
    match: /\b(linkedin|headline|about|banner|connection|profile|endorsement|recommendation|boolean|open to work)\b/i,
  },
  {
    id: 'outreach',
    section: 'funnel-risks',
    label: 'Conversion & Outreach Strategy',
    match: /\b(dm|message|cold|outreach|referral|recruiter|network|ghost|response|apply|application|portal|funnel|rate)\b/i,
  },
  {
    id: 'interview',
    section: 'roadmap',
    label: 'Interview & Execution Plan',
    match: /\b(interview|mock|prep|question|star|technical|round|offer|salary|negotiat|behavioral)\b/i,
  },
  {
    id: 'roadmap',
    section: 'roadmap',
    label: '30/60/90 Day Roadmap',
    match: /\b(plan|roadmap|week|day|first|priorit|next step|what (should|do) i do|30|60|90|checklist|action)\b/i,
  },
  {
    id: 'assessment',
    section: 'snapshot',
    label: 'Career Health Snapshot',
    match: /\b(health|score|bottleneck|conversion|stat|overall|diagnos|stuck|barrier)\b/i,
  },
]

export function classifyChatIntent(question = '') {
  for (const intent of CHAT_INTENTS) {
    if (intent.match.test(question)) return intent
  }
  return { id: 'general', section: 'overview', label: 'Executive Overview' }
}

export function formatQuantAnswer(val, unitLabel = '') {
  if (val == null) return 'Not specified'
  if (typeof val === 'number') return `${val} ${unitLabel}`.trim()
  if (typeof val === 'object') {
    if (val.is_na || val.raw === 'N/A') return '0'
    const raw = String(val.raw ?? val.value ?? '').trim()
    const period = String(val.period ?? 'month').trim()
    if (!raw) return '0'
    return `${raw}${unitLabel ? ` ${unitLabel}` : ''} per ${period}`
  }
  return String(val)
}


export const chatResume = async (req, res) => {
  const { userId, question, history = [] } = req.body

  if (!question) {
    return res.status(400).json({ message: 'question is required.' })
  }

  try {
    let user = null
    if (userId && mongoose.Types.ObjectId.isValid(userId)) {
      user = await User.findById(userId).lean()
    }
    // Never fall back to latest candidate (cross-candidate dossier leak).
    if (!user) {
      return res.status(404).json({ message: 'Candidate report not found.' })
    }

    const intent = classifyChatIntent(question)
    const r = user.aiReport || {}
    const ans = user.answers || {}
    const ra = r.resume_agent || {}
    const la = r.linkedin_agent || {}
    const resumeData = user.resumeJson || {}

    const candidateName = r.candidateName || user.name || resumeData.candidate_name || 'Candidate'
    const firstName = candidateName.trim().split(/\s+/)[0]
    const targetRole = r.target_role || ans.targetRole || resumeData.target_role || 'Software Engineer'
    const overallScore = canonicalOverallScore(r) ?? 'not available in report' // Team1: no invented 79; Lane C canonical

    const experiences = resumeData.experiences || resumeData.experience || []
    const currentExp = experiences[0] || {}
    const recentCompany = currentExp.company || 'Latest Employer'
    const recentRole = currentExp.role || targetRole
    const allCompanyNames = experiences.map((e) => e.company).filter(Boolean).slice(0, 3).join(', ')

    const verifiedStack = (
      ra.verifiedSkills ||
      ra.dashboard?.keywordAlignment?.matchedInExperience ||
      resumeData.skills ||
      []
    ).slice(0, 8).join(', ')

    const missingStack = (
      ra.missingTargetKeywords ||
      ra.dashboard?.keywordAlignment?.missingFromResume ||
      []
    ).map((s) => (typeof s === 'string' ? s : s?.keyword || s?.name || '')).slice(0, 6).join(', ')

    const topIssueObj = r.critical_issues?.[0] || {}
    const primaryBottleneck = topIssueObj.title || r.funnel_stages?.biggest_leak_stage || 'Profile Alignment'
    const bottleneckFix = topIssueObj.description || topIssueObj.action_steps?.[0] || 'Align LinkedIn experience with resume dates.'

    const topDiscrepancy = la.discrepancies?.[0] || {}
    const discrepancyNote = topDiscrepancy.title
      ? `${topDiscrepancy.title}: ${topDiscrepancy.description || topDiscrepancy.fix || ''}`
      : 'No critical LinkedIn discrepancies found.'

    const weakestBullet =
      (ra.bulletAudit || []).find((b) => b?.tag === 'fix' || b?.status === 'fix')?.originalText ||
      currentExp.bullets?.[0]?.text || currentExp.bullets?.[0] || 'Managed backend services.'

    const week1Plan = r.roadmap?.[0]?.tasks?.slice(0, 2)?.join('; ') || 'Resolve primary profile bottleneck and update LinkedIn.'

    const executiveDossier = `
[CANDIDATE DOSSIER]
- Name: ${firstName} (${candidateName})
- Target Role: ${targetRole} | Health Score: ${overallScore}/100
- Career History: ${allCompanyNames} (Anchor: ${recentRole} at ${recentCompany})
- Verified Skills: ${verifiedStack || 'not available in report'}
- High-Priority Missing Keywords: ${missingStack || 'not available in report'}
- #1 Primary Bottleneck: "${primaryBottleneck}"
  -> Context & Fix: ${bottleneckFix}
- LinkedIn Flag: ${discrepancyNote}
- Candidate Weakest Bullet to Rewrite: "${weakestBullet}"
- 7-Day Roadmap Focus: ${week1Plan}
`.trim()

    const systemPrompt = `You are "Atlas", ${firstName}'s dedicated Executive Career Coach & Principal Recruiter.
Chat with ${firstName} in real time to solve bottlenecks, rewrite bullets, and prepare for interviews.

RULES:
1. Address ${firstName} directly with sharp, authoritative, encouraging guidance.
2. Keep replies punchy (100–160 words max). Use "- " bullets and **bold key terms**.
3. ACCURACY: Ground every recommendation in their actual background at ${recentCompany}. When asked about "${primaryBottleneck}", cite their real tenure and provide the exact 3-step resolution.
4. READY-TO-PASTE: When providing a rewritten bullet, headline, cold DM, or interview answer, wrap the final copy in triple backticks (\`\`\`text ... \`\`\`) so the UI displays a Copy button.
5. Suggest booking a 1-on-1 strategy call naturally for deeper interview or negotiation practice.`

    const cleanHistory = (Array.isArray(history) ? history.slice(-4) : []).map((m) => ({
      role: m.role === 'agent' || m.role === 'assistant' ? 'assistant' : 'user',
      content: String(m.text || m.content || '').slice(0, 400),
    }))

    const chatMessages = [
      { role: 'system', content: systemPrompt + PRECISION.diagnosis },
      { role: 'system', content: executiveDossier },
      ...cleanHistory,
      { role: 'user', content: question },
    ]

    const chatReqId = `chat_${userId || 'anon'}_${Date.now()}`

    return costTracker.runWithContext({ runId: chatReqId, userId }, async () => {
      costTracker.setActiveRunId(chatReqId, userId)

      let replyText = ''
      try {
        // GPT-OSS primary; gateway chain adds the GPT-OSS retry and the
        // GPT-OSS retry fallback (visible in fallbackTrace).
        const response = await llmGateway.generate({
          purpose: 'assessment_report',
          task: 'report_chatbot',
          stage: 'REPORT_CHATBOT',
          reqId: chatReqId,
          preferredProvider: 'openrouter',
          model: 'openai/gpt-oss-120b',
          fallbackModels: ['openai/gpt-oss-120b', 'openai/gpt-oss-120b'],
          messages: chatMessages,
          responseFormat: 'text',
          temperature: 0.3,
          maxTokens: 800,
          timeoutMs: 45000,
        })
        replyText = response?.text || ''
        if (response?.fallbackTriggered) {
          console.warn('[ChatController] FALLBACK USED actualModel=', response.actualModel, JSON.stringify(response.fallbackTrace || []))
        }
      } catch (chatErr) {
        console.warn('[ChatController] Chatbot chain failed, using deterministic reply:', chatErr.message)
        replyText = `Regarding your primary bottleneck with **${primaryBottleneck}**: to fix this immediately, update your LinkedIn Experience section to include your tenure at **${recentCompany}** (${recentRole}) matching your resume dates. This eliminates background check discrepancies.\n\nWould you like me to generate the exact description bullets to paste into your LinkedIn role?`
      }

      let cleanAnswer = (replyText || '').trim()

      // 1. Strip outer code fences if the model wrapped the entire JSON in ```
      const outerMatch = cleanAnswer.match(/^```(?:markdown|text|json|plaintext)?\s*([\s\S]*?)\s*```$/i)
      if (outerMatch) {
        cleanAnswer = outerMatch[1].trim()
      }

      // 2. Extract structured coach_response and format copy_block for CopyableSnippetCard
      if (cleanAnswer.startsWith('{') && cleanAnswer.endsWith('}')) {
        try {
          const parsed = JSON.parse(cleanAnswer)
          if (parsed.coach_response || parsed.copy_block) {
            const responseText = (parsed.coach_response || parsed.answer || parsed.reply || '').trim()
            const copySnippet = parsed.copy_block
              ? `\n\n\`\`\`text\n${parsed.copy_block.replace(/^```(?:text)?\s*|\s*```$/gi, '').trim()}\n\`\`\``
              : ''
            cleanAnswer = `${responseText}${copySnippet}`
          } else if (parsed.answer || parsed.reply) {
            cleanAnswer = (parsed.answer || parsed.reply).trim()
          }
        } catch (_) {}
      }

      costTracker.printRunSummary(chatReqId)

      return res.status(200).json({
        answer: cleanAnswer,
        reply: cleanAnswer,
        sender: 'Atlas',
        routedIntent: intent.label || intent.id,
        sectionLink: intent.section ? (intent.section.startsWith('#') ? intent.section : `#${intent.section}`) : '#overview',
        suggestCall: true,
        timestamp: new Date().toISOString(),
      })
    })
  } catch (error) {
    console.error('Error in chatResume controller:', error)
    return res.status(200).json({
      answer: 'Atlas is momentarily reviewing candidate files. Please try again in a moment or book your 1-on-1 strategy call below!',
      sender: 'Atlas',
      suggestCall: true,
    })
  }
}

export const handleChatMessage = chatResume

// Book a call lead notification
export const bookCall = async (req, res) => {
  const { email } = req.body || {}
  // Round9: unauth endpoint admin inbox mein HTML bhejta tha — email field
  // mein markup = HTML injection. Sirf asal email shape chalega.
  if (typeof email !== 'string' || email.length > 254 ||
      !/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(email.trim())) {
    return res.status(400).json({ message: 'A valid email is required.' })
  }

  try {
    // Send email alert to admin
    await sendBookCallNotification(email)
    return res.status(200).json({ message: 'Call request received. We will contact you shortly.' })
  } catch (error) {
    console.error('Error in bookCall controller:', error)
    return res.status(500).json({ message: 'Failed to process request.' })
  }
}

// Retrieve existing persisted report for a user
export const getReport = async (req, res) => {
  const userId = req.isAdmin ? (req.params?.userId || req.query?.userId) : req.userId
  const email = req.isAdmin && typeof req.query?.email === 'string' ? req.query.email.slice(0, 254) : null // Round18 object email crash band

  if (!userId && !email) {
    return res.status(400).json({ message: 'User ID or Email is required.' })
  }

  try {
    let user = null
    if (userId && mongoose.Types.ObjectId.isValid(userId)) {
      user = await User.findById(userId)
    }
    if (!user && email) {
      user = await User.findOne({ email: email.toLowerCase().trim() })
    }

    if (!user) {
      return res.status(404).json({ message: 'User not found.' })
    }

    const isAdminRead = req.isAdmin === true || req.isPreview === true
    if (!user.aiReport || (user.reportStaleAt && !isAdminRead)) {
      // Not an error: the report is still being made. 200 + flag keeps the
      // candidate console clean while the loader waits. A stale report
      // (new answers saved, regeneration pending) is never served as
      // current to the candidate; admin/preview still see it, flagged.
      return res.status(200).json({
        success: true,
        reportReady: false,
        reportStale: Boolean(user.reportStaleAt),
        message: 'Your report is still being made.',
        isVerified: user.isVerified,
        hasAnswers: Boolean(user.answers && Object.keys(user.answers).length > 0),
      })
    }

    const settings = await getGlobalSettings().catch(() => ({ teaserModeEnabled: true, teaserVisiblePercent: 50 })) // fail-closed: settings fail = teaser ON
    const teaserModeEnabled = Boolean(settings.teaserModeEnabled)
    const teaserVisiblePercent = Number(settings.teaserVisiblePercent ?? 50)
    const candidateReportUnlocked = Boolean(user.reportUnlocked)
    // Admin preview is a full admin read (signed 15-min token): a
    // locked candidate report must not render locked in preview.
    // Candidate truth rides along separately; nothing is mutated.
    const reportUnlocked = candidateReportUnlocked || isAdminRead
    // Round81: unlocked purane report ke rewrites audit mein sync karo
    // (admin mein the, candidate mein gayab). Locked par kabhi nahi.
    const readableReport = stampCanonicalNumbers((!teaserModeEnabled || reportUnlocked)
      ? syncRewritesForCandidateRead(user.aiReport) : user.aiReport)
    const safeReport = await redactReportAsync(readableReport, {
      cacheKey: { id: String(user._id), ver: user.updatedAt || readableReport?.generatedAt || '' },
      teaserModeEnabled, teaserVisiblePercent, reportUnlocked,
    })
    return res.status(200).json({
      ...safeReport,
      teaserModeEnabled,
      reportUnlocked,
      candidateReportUnlocked,
      isPreview: req.isPreview === true,
      reportStale: Boolean(user.reportStaleAt),
      reportStaleAt: user.reportStaleAt || null,
      callBookingUrl: settings.callBookingUrl || '',
      whatsappCtaNumber: settings.whatsappCtaNumber || '',
    })
  } catch (error) {
    console.error('Error in getReport controller:', error)
    return res.status(500).json({ message: 'Failed to retrieve report.' })
  }
}

export const getTeaserConfig = async (req, res) => {
  try {
    const settings = await getGlobalSettings()
    const userId = req.query?.userId
    let reportUnlocked = false
    // Round12: unauth teaser-config kisi bhi userId ka reportUnlocked
    // bata deta tha (oracle). Ab sirf wahi candidate (session token
    // match) ya admin dekh sakta hai; baaki ko false.
    const bearer = String(req.headers.authorization || '').startsWith('Bearer ')
      ? String(req.headers.authorization).slice(7) : (req.headers['x-user-token'] || '')
    const vt = bearer ? verifyUserToken(bearer) : { valid: false }
    const isSelf = vt.valid && String(vt.userId) === String(userId)
    const isAdminReq = bearer ? verifyAdminToken(bearer).valid : false
    const pv = verifyPreviewToken(req.headers['x-preview-token'])
    const isPreview = pv.valid && String(pv.userId) === String(userId)
    let candidateReportUnlocked = false
    if ((isSelf || isAdminReq || isPreview) && userId && mongoose.Types.ObjectId.isValid(userId)) {
      const user = await User.findById(userId).select('reportUnlocked').lean()
      candidateReportUnlocked = Boolean(user?.reportUnlocked)
      // Preview/admin view is fully unlocked; candidate truth separate.
      reportUnlocked = candidateReportUnlocked || isPreview || isAdminReq
    }
    return res.status(200).json({
      teaserModeEnabled: Boolean(settings.teaserModeEnabled),
      reportUnlocked,
      candidateReportUnlocked,
      isPreview,
      callBookingUrl: settings.callBookingUrl || '',
      whatsappCtaNumber: settings.whatsappCtaNumber || '',
      socialLinksConfig: normalizeSocialLinksConfig(settings.socialLinksConfig),
    })
  } catch (err) {
    console.error('Error in getTeaserConfig:', err)
    return res.status(200).json({ teaserModeEnabled: true, reportUnlocked: false }) // fail-closed
  }
}

/**
 * GET /api/report/:id
 * Public shareable report endpoint (zero extra DB storage; reads directly from User/Assessment record).
 */
export const getPublicReportById = async (req, res) => {
  // Round8: unlocked full report shared cache mein kabhi na jaye.
  res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate')
  res.setHeader('Referrer-Policy', 'no-referrer') // Round18 report-id URL referrer se leak na ho
  res.setHeader('X-Robots-Tag', 'noindex, nofollow')
  const { id } = req.params
  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    return res.status(404).json({ success: false, message: 'Report not found or invalid ID.' })
  }

  try {
    const [user, settings] = await Promise.all([
      User.findById(id)
        .select('name targetRole answers aiReport reportUnlocked reportStaleAt resumeJson')
        .lean(),
      getGlobalSettings().catch(() => ({ teaserModeEnabled: true, teaserVisiblePercent: 50 })), // fail-closed
    ])

    if (!user || !user.aiReport || user.reportStaleAt) {
      // Stale = previous report after a new submission; public link
      // must not serve it as current while regeneration is pending.
      return res.status(404).json({ success: false, code: user?.reportStaleAt ? 'REPORT_STALE' : undefined, message: 'Report not found or expired.' })
    }

    const candidateName =
      user.name ||
      user.answers?.name ||
      user.resumeJson?.candidate?.name ||
      user.resumeJson?.candidate_name ||
      ''
    const targetRole =
      user.targetRole ||
      user.answers?.targetRole ||
      user.aiReport?.target_role ||
      ''
    const yoe =
      user.answers?.yoe ??
      user.answers?.experienceYears ??
      user.aiReport?.yoe ??
      null

    const assessment = {
      ...user.aiReport,
      userId: String(user._id),
      candidateName: user.aiReport?.candidateName || candidateName,
      targetRole: user.aiReport?.targetRole || targetRole,
      yoe: user.aiReport?.yoe ?? yoe,
      resume_json: user.aiReport?.resume_json || user.resumeJson || undefined,
      callBookingUrl: settings.callBookingUrl || 'https://superprofile.bio/bookings/crafture?sessionId=678f9349e36a40199ee74cbe',
      whatsappCtaNumber: settings.whatsappCtaNumber || '',
      communityUrl: settings.communityUrl || 'https://www.linkedin.com/company/crafture',
      socialLinks: {
        linkedin: settings.socialLinks?.linkedin || 'https://www.linkedin.com/company/crafture',
        instagram: settings.socialLinks?.instagram || 'https://www.instagram.com/crafture.ai',
        youtube: settings.socialLinks?.youtube || 'https://www.youtube.com/@crafture',
        website: settings.socialLinks?.website || 'https://crafture.in',
      },
      socialLinksConfig: normalizeSocialLinksConfig(settings.socialLinksConfig),
    }

    const reportUnlocked = Boolean(user.reportUnlocked)
    const teaserSettings = {
      teaserModeEnabled: Boolean(settings.teaserModeEnabled),
      teaserVisiblePercent: Number(settings.teaserVisiblePercent ?? 50),
      bookingUrl:
        settings.callBookingUrl ||
        'https://superprofile.bio/bookings/crafture?sessionId=678f9349e36a40199ee74cbe',
      whatsappNumber: settings.whatsappCtaNumber || '',
      communityUrl: settings.communityUrl || 'https://www.linkedin.com/company/crafture',
      socialLinks: assessment.socialLinks,
      socialLinksConfig: assessment.socialLinksConfig,
      ctaHeadline:
        settings.ctaHeadline ||
        '50% Preview — Unlock Your Complete Career GPS Report & Updated ATS Resume',
      ctaSubtext:
        settings.ctaSubtext ||
        'Book your free 15-min strategy call or message us on WhatsApp to unlock all bullet rewrites, missing keywords, LinkedIn positioning & your updated ATS resume.',
      ctaButtonLabel: settings.ctaButtonLabel || 'Book Free 1:1 Strategy Call',
    }

    const readableAssessment = stampCanonicalNumbers((!teaserSettings.teaserModeEnabled || reportUnlocked)
      ? syncRewritesForCandidateRead(assessment) : assessment) // Round81
    const safeAssessment = await redactReportAsync(readableAssessment, {
      cacheKey: { id: String(user?._id || id), ver: user?.updatedAt || readableAssessment?.generatedAt || '' },
      teaserModeEnabled: teaserSettings.teaserModeEnabled,
      teaserVisiblePercent: teaserSettings.teaserVisiblePercent,
      reportUnlocked,
    })

    return res.status(200).json({
      success: true,
      assessment: safeAssessment,
      reportUnlocked,
      teaserSettings,
    })
  } catch (error) {
    console.error('[getPublicReportById] Error:', error)
    return res.status(500).json({ success: false, message: 'Failed to retrieve report.' })
  }
}

/**
 * GET /api/report/:id/pdf
 * Public candidate PDF download — mirrors teaser lock state (redacted unless unlocked or teaser off).
 */
export const getPublicReportPdfById = async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate')
  res.setHeader('Referrer-Policy', 'no-referrer') // Round18 report-id URL referrer se leak na ho
  res.setHeader('X-Robots-Tag', 'noindex, nofollow')
  const { id } = req.params
  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    return res.status(404).json({ success: false, message: 'Report not found or invalid ID.' })
  }

  try {
    const [user, settings] = await Promise.all([
      User.findById(id)
        .select('name targetRole answers aiReport reportUnlocked reportStaleAt resumeJson')
        .lean(),
      getGlobalSettings().catch(() => ({ teaserModeEnabled: true })), // fail-closed: settings fail = teaser ON
    ])

    if (!user || !user.aiReport || user.reportStaleAt) {
      return res.status(404).json({ success: false, code: user?.reportStaleAt ? 'REPORT_STALE' : undefined, message: 'Report not found or expired.' })
    }

    const candidateName =
      user.name ||
      user.answers?.name ||
      user.resumeJson?.candidate?.name ||
      user.resumeJson?.candidate_name ||
      'Candidate'

    const assessment = {
      ...user.aiReport,
      userId: String(user._id),
      candidateName: user.aiReport?.candidateName || candidateName,
      targetRole: user.aiReport?.targetRole || user.targetRole || user.answers?.targetRole || '',
      resume_json: user.aiReport?.resume_json || user.resumeJson || undefined,
      callBookingUrl: settings.callBookingUrl || 'https://superprofile.bio/bookings/crafture?sessionId=678f9349e36a40199ee74cbe',
      whatsappCtaNumber: settings.whatsappCtaNumber || '',
      socialLinksConfig: normalizeSocialLinksConfig(settings.socialLinksConfig),
    }

    const teaserModeEnabled = Boolean(settings.teaserModeEnabled)
    const teaserVisiblePercent = Number(settings.teaserVisiblePercent ?? 50)
    const reportUnlocked = Boolean(user.reportUnlocked)
    const isLocked = Boolean(teaserModeEnabled && !reportUnlocked)
    console.log(
      `[PDF-TEASER-CHECK] assessmentId=${id} teaserModeEnabled=${teaserModeEnabled} reportUnlocked=${reportUnlocked} isLocked=${isLocked}`
    )

    const safeAssessment = await redactReportAsync(assessment, {
      cacheKey: { id: String(user._id || id), ver: user.updatedAt || assessment?.generatedAt || '' },
      teaserModeEnabled,
      teaserVisiblePercent,
      reportUnlocked,
    })

    const { renderCareerReportPdfBuffer } = await import('../utils/renderCareerReportPdf.js')
    const pdfBuffer = await renderCareerReportPdfBuffer(safeAssessment)
    if (!pdfBuffer) {
      void recordError({
        step: 'pdf', code: 'REPORT_PDF_FAILED', userId: id,
        message: 'Report PDF render returned empty buffer', meta: { via: 'public_report_pdf' },
      })
      return res.status(500).json({ success: false, message: 'Failed to render PDF report.' })
    }

    const safeName = String(candidateName).trim().replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_-]/g, '') || 'Candidate'
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `attachment; filename="Career_GPS_Report_${safeName}.pdf"`)
    return res.status(200).send(pdfBuffer)
  } catch (error) {
    console.error('[getPublicReportPdfById] Error:', error)
    void recordError({
      step: 'pdf', code: 'REPORT_PDF_FAILED', userId: id,
      message: error?.message || String(error), meta: { via: 'public_report_pdf' },
    })
    return res.status(500).json({ success: false, message: 'Failed to generate PDF report.' })
  }
}

export const downloadAtsResumeDocx = async (req, res) => {
  try {
    // Admin-only send-ready ATS resume. Candidate does not download it
    // directly; Aditya verifies on the call and sends from admin panel.
    // Email/userId in params/query/body is never identity (IDOR).
    const isAdmin = req.isAdmin === true
    if (!isAdmin) {
      return res.status(403).json({
        code: 'ADMIN_ONLY',
        message: 'The tailored ATS resume is sent by admin after verification on the call; it is not a candidate direct download.',
      })
    }
    const rawUserId = req.isAdmin ? (req.params?.userId || req.query?.userId || req.body?.userId) : req.userId
    const rawEmail = req.isAdmin ? (req.query?.email || req.body?.email) : null

    const cleanUserId = (rawUserId && rawUserId !== 'undefined' && rawUserId !== 'null') ? String(rawUserId).trim() : null
    const cleanEmail = (rawEmail && rawEmail !== 'undefined' && rawEmail !== 'null') ? String(rawEmail).toLowerCase().trim() : null

    let user = null
    if (cleanUserId && mongoose.Types.ObjectId.isValid(cleanUserId)) {
      user = await User.findById(cleanUserId)
    }
    if (!user && cleanUserId && cleanUserId.includes('@')) {
      user = await User.findOne({ email: cleanUserId.toLowerCase() })
    }
    if (!user && cleanEmail) {
      user = await User.findOne({ email: cleanEmail })
    }
    if (!user && cleanUserId) {
      user = await User.findOne({ _id: cleanUserId })
    }

    // Direct payload only from authenticated admin (checked above); it can
    // never substitute for a user record for a non-admin caller.
    const directPayload = isAdmin && (req.body?.reportData || req.body?.canonicalResume) ? req.body : null
    if (!user && !directPayload) {
      return res.status(404).json({ message: 'User assessment not found.' })
    }

    // Records are bound to this candidate: a confirmation recorded for
    // one candidate must never unlock another candidate's DOCX, even
    // though bulletIds are positional (exp_0_b1 everywhere).
    const candidateKey = user
      ? (String(user._id || user.email || cleanUserId || cleanEmail || '') || null)
      : null
    const aiReport = user?.aiReport || directPayload?.reportData || {}
    const ra = aiReport.resume_agent || user?.resume_agent || directPayload?.resume_agent || {}
    const rawCanonical = directPayload?.canonicalResume || ra.canonicalResume || user?.resumeJson || {
      candidate_name: user?.name || directPayload?.candidateName || 'Candidate',
      target_role: user?.targetRole || user?.answers?.targetRole || directPayload?.targetRole || 'Professional',
      skills: user?.skills || [],
    }

    const canonical = JSON.parse(JSON.stringify(rawCanonical))
    // Pristine original for confirmation classification: the working
    // canonical below absorbs rewritten summary, injected skills and
    // woven bullets, so checking "did the candidate claim this" against
    // it would see the writer's own claims as original.
    const originalCanonicalForGate = JSON.parse(JSON.stringify(rawCanonical))
    canonical.target_role = cleanTargetRoleTitle('', canonical.target_role || user.targetRole || user.answers?.targetRole || 'Professional')

    // 1. Executive Summary Rewrite wiring
    const summaryRewrite =
      ra.summaryOptimization?.shippedSummary ||
      ra.summaryOptimization?.rewrittenSummary ||
      ra.executiveSummaryRewrite ||
      ra.dashboard?.summaryOptimization?.shippedSummary ||
      ra.dashboard?.summaryOptimization?.rewrittenSummary ||
      ra.overallReview?.summary ||
      aiReport.summaryOptimization?.shippedSummary ||
      aiReport.summaryOptimization?.rewrittenSummary ||
      aiReport.executiveSummaryRewrite ||
      null

    if (summaryRewrite) {
      canonical.summary = summaryRewrite
    } else if (!canonical.summary) {
      // Missing summary stays empty/honest; code never fabricates one.
      canonical.summary = ''
    }

    // 2. Missing target keywords collection and skills injection
    const querySkills = req.query.skills
      ? String(req.query.skills).split(',').map((s) => s.trim()).filter(Boolean)
      : []
    const bodySkills = [
      ...(Array.isArray(req.body?.selectedSkills) ? req.body.selectedSkills : []),
      ...(Array.isArray(req.body?.skills) ? req.body.skills : []),
    ].map((s) => (typeof s === 'string' ? s.trim() : (s?.keyword || s?.name || '').trim())).filter(Boolean)

    const userSelectedSkills = Array.from(new Set([...querySkills, ...bodySkills]))

    const strandedSkillsOnly = (Array.isArray(ra.keywordAlignment?.skillsOnlyUnverified) ? ra.keywordAlignment.skillsOnlyUnverified : [])
      .map((s) => (typeof s === 'string' ? s.trim() : (s?.keyword || s?.name || '').trim()))
      .filter((s) => s && s.length >= 2)

    // Priority: admin-selected skills weave ONLY them. Otherwise BOTH
    // lanes weave: JD-missing labels (the work exists, the word is missing — demand
    // order as stored) AND stranded claimed skills ("In Skills Section
    // Only", prove in a bullet). Earlier, as soon as stranded was non-empty, the
    // missing list never reached the weaver/gate at all, so the path to
    // add a confirmed label was closed (22 Dec 2026 wiring fix).
    const rawMissing = userSelectedSkills.length > 0
      ? userSelectedSkills
      : [
          ...(Array.isArray(ra.keywordAlignment?.missingKeywords) ? ra.keywordAlignment.missingKeywords : []),
          ...(Array.isArray(ra.keywordAlignment?.missingFromResume) ? ra.keywordAlignment.missingFromResume : []),
          ...strandedSkillsOnly,
        ]

    const missingSkillsList = []
    const seenKw = new Set()
    for (const item of rawMissing) {
      const kw = typeof item === 'string' ? item.trim() : (item?.keyword || item?.name || item?.skill || '').trim()
      if (kw && kw.length >= 2 && !seenKw.has(kw.toLowerCase())) {
        seenKw.add(kw.toLowerCase())
        missingSkillsList.push(kw)
      }
    }

    // Verified skills injection check: do NOT blindly push unverified missing keywords
    const { appliedKeywords: verifiedApplied = [] } = sanitizeAndValidateResume(
      canonical,
      [],
      missingSkillsList
    )
    const verifiedSet = new Set((verifiedApplied || []).map((a) => a.keyword.toLowerCase().trim()))
    const userSelectedSet = new Set(userSelectedSkills.map((s) => s.toLowerCase().trim()))

    // Default-allow: a selected missing skill with a bullet anchor
    // (anchorScore >= 2 vs an original bullet) enters Technical Skills
    // by default, disclosed below. Anchor-less selected skill only
    // enters as an honest "(In-Progress)" label when admin explicitly
    // confirmed it; otherwise it is blocked + disclosed, never stuffed.
    const originalBulletTextsForSense = [
      ...(Array.isArray(originalCanonicalForGate.experiences) ? originalCanonicalForGate.experiences : []),
      ...(Array.isArray(originalCanonicalForGate.projects) ? originalCanonicalForGate.projects : []),
    ].flatMap((item) => (Array.isArray(item?.bullets) ? item.bullets : [])
      .map((b) => (typeof b === 'string' ? b : (b?.text || ''))))
    const selectedSkillBlocked = []
    const selectedSkillInProgress = []
    const skillsToInject = []
    for (const kw of missingSkillsList) {
      const kwLow = kw.toLowerCase().trim()
      if (verifiedSet.has(kwLow)) {
        // Demonstrable evidence in corpus: safe to inject directly
        skillsToInject.push(kw)
      } else if (userSelectedSet.has(kwLow) &&
          originalBulletTextsForSense.some((t) => skillSense(kw, t).sense)) {
        skillsToInject.push(kw)
      } else if (isAdmin && userSelectedSet.has(kwLow) && req.body?.confirmedSelectedSkills === true) {
        skillsToInject.push(`${kw} (In-Progress)`)
        selectedSkillInProgress.push({
          kind: 'keyword', bulletId: 'section:skills', location: 'skills',
          skills: [kw], source: 'admin_confirmed_in_progress', lane: 'selected_skill',
        })
      } else if (userSelectedSet.has(kwLow)) {
        selectedSkillBlocked.push({
          kind: 'keyword', bulletId: 'section:skills', location: 'skills',
          skills: [kw], reason: 'section_claim_no_anchor', lane: 'selected_skill',
        })
      }
      // Otherwise unverified and not user-selected: omit to prevent blind keyword stuffing
    }

    if (skillsToInject.length > 0) {
      const existingBases = new Set()
      const registerExisting = (s) => {
        const name = typeof s === 'string' ? s : s?.name || ''
        const base = name.replace(/\s*\((?:in[- ]?progress|planned|learning)\)/i, '').trim().toLowerCase()
        if (base) existingBases.add(base)
      }
      if (Array.isArray(canonical.skills)) {
        canonical.skills.forEach(registerExisting)
        for (const kw of skillsToInject) {
          const baseKw = kw.replace(/\s*\((?:in[- ]?progress|planned|learning)\)/i, '').trim().toLowerCase()
          if (!existingBases.has(baseKw)) {
            existingBases.add(baseKw)
            canonical.skills.push(kw)
          }
        }
      } else if (typeof canonical.skills === 'object' && canonical.skills !== null) {
        Object.values(canonical.skills).flat().forEach(registerExisting)
        for (const kw of skillsToInject) {
          const rawKw = kw.replace(/\s*\([^)]*\)$/, '').trim()
          const baseKw = rawKw.toLowerCase()
          if (existingBases.has(baseKw)) continue
          existingBases.add(baseKw)
          const bucket = determineSkillBucket(rawKw, canonical.target_role || '')
          canonical.skills[bucket] = canonical.skills[bucket] || []
          if (!canonical.skills[bucket].some((s) => (typeof s === 'string' ? s.toLowerCase() : s?.name?.toLowerCase()).replace(/\s*\([^)]*\)$/, '').trim() === baseKw)) {
            canonical.skills[bucket].push(kw)
          }
        }
      } else {
        canonical.skills = [...skillsToInject]
      }
    }

    const editedOverrides = new Map()
    const bodyEdited = !isAdmin ? [] : Array.isArray(req.body?.editedBullets)
      ? req.body.editedBullets
      : (Array.isArray(req.body?.bulletRewrites) && req.body?.hasUserEdits ? req.body.bulletRewrites : [])
    for (const eb of bodyEdited) {
      const id = eb?.bulletId
      const txt = String(eb?.rewrittenText || eb?.readyToUseRewrite || eb?.rewritten || eb?.text || '').trim()
      if (id && txt) editedOverrides.set(id, txt)
    }

    // 2.5. Decision #3: prefer canonical shippedResume / shippedReport directly.
    const shippedCanonical = user?.aiReport?.shippedReport || ra.shippedResume || directPayload?.reportData?.shippedReport || null
    const rawDirectRewrites = (Array.isArray(shippedCanonical?.bullets) && shippedCanonical.bullets.length > 0
      ? shippedCanonical.bullets
      : [
          ...(Array.isArray(ra.bulletRewrites) ? ra.bulletRewrites : []),
          ...(Array.isArray(ra.tailoredBullets) ? ra.tailoredBullets : []),
          ...(Array.isArray(directPayload?.bulletRewrites) ? directPayload.bulletRewrites : []),
          ...(Array.isArray(directPayload?.tailoredBullets) ? directPayload.tailoredBullets : []),
          ...(Array.isArray(ra.dashboard?.bulletAudit) ? ra.dashboard.bulletAudit : []),
          ...(Array.isArray(ra.bulletAudit) ? ra.bulletAudit : []),
        ]
    ).map((rw) => {
      if (rw?.bulletId && editedOverrides.has(rw.bulletId)) {
        const edited = editedOverrides.get(rw.bulletId)
        return syncShippedRewriteAliases({ ...rw }, edited)
      }
      return rw
    })

    const upgradedBulletIds = new Set()
    if (rawDirectRewrites.length > 0 && Array.isArray(canonical.experiences)) {
      const rewriteMap = new Map()
      rawDirectRewrites.forEach((rw) => {
        const orig = (rw.originalBullet || rw.original || rw.originalText || rw.sourceText || '').trim().toLowerCase()
        // Verify6 concrete drop: `rw.text` (the ORIGINAL on audit
        // entries) beat rewrittenText/proposedRewrite here, so a
        // scorecard-suppressed weave (rewrite=null, clause in
        // proposedRewrite) "upgraded" the canonical bullet to its
        // own original and the clause vanished before DOCX. One
        // declared-aware shipped text; an original-equal target
        // never overwrites a real rewrite for the same pointer.
        const target = resolveShippedRewriteText(rw).trim()
        if (orig && target) {
          const keep = (key) => {
            const prev = rewriteMap.get(key)
            if (!prev || prev.trim().toLowerCase() === orig) rewriteMap.set(key, target)
          }
          keep(orig)
          if (orig.length >= 35) keep(orig.slice(0, 35))
        }
      })

      canonical.experiences.forEach((exp) => {
        if (Array.isArray(exp.bullets)) {
          exp.bullets = exp.bullets.map((b) => {
            const bId = b?.id || null
            const bText = typeof b === 'string' ? b : (b?.text || '')
            const low = bText.trim().toLowerCase()
            const match = rewriteMap.get(low) || (low.length >= 35 ? rewriteMap.get(low.slice(0, 35)) : null)
            if (match) {
              if (bId) upgradedBulletIds.add(bId)
              upgradedBulletIds.add(low)
              return typeof b === 'string' ? match : { ...b, id: bId, text: match }
            }
            return b
          })
        }
      })
    }

    // 3. Decision #3 (Sprint 1): KILL fresh paid LLM weave on admin DOCX download!
    // Render DOCX strictly from canonical shippedResume / existing rewrites (0 LLM calls).
    const tailoredExperiences = canonical.experiences || canonical.experience || []
    const tailoredProjects = canonical.projects || []
    const interviewLedger = user?.aiReport?.interviewLedger || user?.aiReport?.interview_ledger || ra.interviewLedger || []
    const weaveQualityGate = user?.aiReport?.weave_quality_gate || null

    const weaveAdminFlags = Array.isArray(weaveQualityGate?.adminFlags) ? weaveQualityGate.adminFlags : []
    // Default-allow (Aditya, 22 Dec 2026): sense-based woven skills go
    // into the DOCX by default, disclosed to admin + preparation
    // document — no 409 confirm gate. The weaver already reverts a
    // senseless weave (validateWovenBullet skill_no_sense) before it
    // reaches tailoredExperiences; reverted bullets surface below as
    // blockedSenseless. Admin may still explicitly confirm a skill by
    // name (audit provenance), but confirmation is not a gate.
    const wovenFlags = weaveAdminFlags.filter((f) => f?.kind === 'woven_missing_skill')
    const confirmedWoven = new Set(
      (Array.isArray(req.body?.confirmedWovenSkills) ? req.body.confirmedWovenSkills : [])
        .map((x) => String(x).toLowerCase().trim())
    )
    const confirmedKeywordSkills = [...confirmedWoven]
    const weaveDefaultAllowed = wovenFlags.map((f) => ({
      kind: 'keyword',
      bulletId: f.bulletId || null,
      skills: [f.skill],
      source: 'default_allow',
      lane: 'smart_weaver',
      rewrittenText: f.rewritten || '',
      original: f.original || '',
    }))
    const weaveBlockedSenseless = (Array.isArray(weaveQualityGate?.revertedBullets)
      ? weaveQualityGate.revertedBullets : [])
      .flatMap((rb) => (Array.isArray(rb?.issues) ? rb.issues : [])
        .filter((i) => i?.type === 'skill_no_sense')
        .map((i) => ({
          kind: 'keyword',
          bulletId: rb.bulletId || i.bulletId || null,
          skills: [String(i.detail || '').match(/Skill "([^"]+)"/)?.[1]].filter(Boolean),
          reason: 'senseless_woven_skill_blocked',
          lane: 'smart_weaver',
          detail: i.detail || '',
        })))
    if (tailoredExperiences && tailoredExperiences.length > 0) {
      canonical.experiences = tailoredExperiences
    }
    if (Array.isArray(tailoredProjects) && tailoredProjects.length > 0) {
      canonical.projects = tailoredProjects
    }
    // If an anchored label is still missing, do not stay silent: write it clearly in
    // the prep doc + admin disclosure (weaver coverage gate, 23 Dec 2026).
    const missingAnchoredLabels = Array.isArray(weaveQualityGate?.missingAnchoredLabels)
      ? weaveQualityGate.missingAnchoredLabels : []
    if (weaveQualityGate) {
      if (user?.aiReport) {
        user.aiReport.weave_quality_gate = weaveQualityGate
        user.aiReport.weaveAdminFlags = weaveAdminFlags
        user.markModified?.('aiReport')
      }
    }

    // Cache updated interview defense ledger on user report
    if (user?.aiReport && interviewLedger && interviewLedger.length > 0) {
      user.aiReport.interview_ledger = interviewLedger
      user.aiReport.interviewLedger = interviewLedger
      if (user.aiReport.resume_agent) {
        user.aiReport.resume_agent.interviewLedger = interviewLedger
      }
      user.markModified?.('aiReport')
      if (typeof user.save === 'function') {
        await user.save().catch((err) => console.warn('Non-fatal: failed to cache interviewLedger:', err.message))
      }
    }

    // 4. Bullet Audit wiring (prioritize dashboard, bulletRewrites, bulletAudit, bulletUpgrades, tailoredBullets)
    const baseBulletAudit =
      (Array.isArray(ra.dashboard?.bulletAudit) && ra.dashboard.bulletAudit.length > 0)
        ? ra.dashboard.bulletAudit
        : (Array.isArray(ra.bulletRewrites) && ra.bulletRewrites.length > 0)
          ? ra.bulletRewrites
          : (Array.isArray(ra.bulletAudit) && ra.bulletAudit.length > 0)
            ? ra.bulletAudit
            : (Array.isArray(ra.bulletUpgrades) && ra.bulletUpgrades.length > 0)
              ? ra.bulletUpgrades
              : (Array.isArray(ra.tailoredBullets) && ra.tailoredBullets.length > 0)
                ? ra.tailoredBullets
                : []
    const editedBulletAudit = editedOverrides.size > 0
      ? baseBulletAudit.map((b) => {
          if (b?.bulletId && editedOverrides.has(b.bulletId)) {
            const edited = editedOverrides.get(b.bulletId)
            return syncShippedRewriteAliases({ ...b }, edited)
          }
          return b
        })
      : baseBulletAudit

    // Merge the weaver lane into bulletAudit (22 Dec 2026 wiring
    // fix): earlier the weaver woven label was only in canonical experiences,
    // and the sanitize rewriteLookup overwrote the bulletAudit rewrite over it
    // — the label fell out of the DOCX, but the disclosure kept saying
    // "added by default". Now there is one lane: the merged entry passes
    // through classifyConfirmations + DOCX gate + sanitize, all three, so
    // disclosure and DOCX tell the same truth. An admin
    // edit always wins; an isNewAdded entry is not touched.
    const wovenByBullet = new Map()
    for (const entry of (Array.isArray(interviewLedger) ? interviewLedger : [])) {
      const bid = entry?.bulletId ? String(entry.bulletId) : ''
      const skill = String(entry?.keyword || '').trim()
      const text = String(entry?.exactBullet || '').trim()
      // Metric-only ledger entries carry keyword null: they must still
      // merge, otherwise a declared suggested metric will never reach the gate
      // and the number will be stripped as undeclared.
      if (!bid || !text || editedOverrides.has(bid)) continue
      if (!wovenByBullet.has(bid)) wovenByBullet.set(bid, { text, original: String(entry.original || ''), skills: [], emphasisSpans: Array.isArray(entry.emphasisSpans) ? entry.emphasisSpans : [], addedMetrics: [], metricBasis: '', metricVerify: '', metricInterviewQuestion: '', metricDefend: '' })
      const group = wovenByBullet.get(bid)
      group.text = text
      if (!group.original && entry.original) group.original = String(entry.original)
      if (skill && !group.skills.some((s) => s.toLowerCase() === skill.toLowerCase())) group.skills.push(skill)
      for (const m of (Array.isArray(entry.addedMetrics) ? entry.addedMetrics : [])) {
        if (m && !group.addedMetrics.includes(m)) group.addedMetrics.push(m)
      }
      if (!group.metricBasis && entry.metricBasis) group.metricBasis = entry.metricBasis
      if (!group.metricVerify && entry.metricVerify) group.metricVerify = entry.metricVerify
      if (!group.metricInterviewQuestion && entry.metricInterviewQuestion) group.metricInterviewQuestion = entry.metricInterviewQuestion
      if (!group.metricDefend && entry.metricDefend) group.metricDefend = entry.metricDefend
    }
    const bulletAudit = [...editedBulletAudit]
    for (const [bid, group] of wovenByBullet) {
      const idx = bulletAudit.findIndex((b) => String(b?.bulletId || '') === bid)
      if (idx >= 0) {
        const existing = bulletAudit[idx]
        if (existing?.isNewAdded) continue
        const existingText = String(existing.rewrittenText || existing.readyToUseRewrite || existing.rewritten || '')
        const labelPresent = group.skills.every((s) =>
          existingText.toLowerCase().includes(s.toLowerCase()))
        // Declared suggested metrics ride only when the text that
        // actually renders carries them; a declaration for a number
        // absent from the final text is false disclosure.
        const finalText = labelPresent ? existingText : group.text
        const metricsInFinal = (group.addedMetrics || []).filter((m) =>
          finalText.toLowerCase().includes(String(m).replace(/^(?:about|around|roughly|approximately|approx\.?|nearly|almost)\s+/i, '').toLowerCase()))
        bulletAudit[idx] = {
          ...existing,
          ...(labelPresent ? {} : {
            rewrittenText: group.text,
            readyToUseRewrite: group.text,
            rewritten: group.text,
            proposedRewrite: group.text,
            rewrite: group.text,
            improved: group.text,
          }),
          addedKeywords: [...new Set([
            ...(Array.isArray(existing.addedKeywords) ? existing.addedKeywords : []),
            ...group.skills,
          ])],
          addedMetrics: [...new Set([
            ...(Array.isArray(existing.addedMetrics) ? existing.addedMetrics : []),
            ...metricsInFinal,
          ])],
          ...(metricsInFinal.length > 0 ? {
            metricStatus: 'suggested_unverified',
            metricBasis: group.metricBasis || existing.metricBasis || '',
            metricVerify: group.metricVerify || existing.metricVerify || '',
            metricInterviewQuestion: group.metricInterviewQuestion || existing.metricInterviewQuestion || '',
            metricDefend: group.metricDefend || existing.metricDefend || '',
          } : {}),
          ...(labelPresent ? {} : { emphasisSpans: group.emphasisSpans || [] }),
        }
      } else {
        bulletAudit.push({
          bulletId: bid,
          original: group.original,
          rewrittenText: group.text,
          addedKeywords: group.skills,
          addedMetrics: group.addedMetrics || [],
          metricStatus: (group.addedMetrics || []).length > 0 ? 'suggested_unverified' : 'none',
          metricBasis: group.metricBasis || '',
          metricVerify: group.metricVerify || '',
          metricInterviewQuestion: group.metricInterviewQuestion || '',
          metricDefend: group.metricDefend || '',
          emphasisSpans: group.emphasisSpans || [],
        })
      }
    }

    // Default-allow disclosure gate (Aditya, 22 Dec 2026: "Why confirm
    // with admin, by default we simply have to do these things
    // ourselves"): sense-based woven skills (anchorScore >= 2 vs the
    // original bullet) and declared+flagged suggested metrics enter
    // the DOCX BY DEFAULT. No 409: admin sees defaultAllowed +
    // blockedSenseless + prepDocEntries in X-Confirmation-Summary,
    // and every added thing is disclosed in the preparation document.
    // Only the senseless stops: an anchor-less woven skill, an undeclared
    // metric, a section claim with no bullet anchor, and an unconfirmed
    // isNewAdded invented-story bullet (the confirm gate is only for this:
    // confirmedNewAddedBulletIds / confirmedAddedBullets / admin edit).
    // Admin confirm inputs for keywords/metrics are audit provenance
    // only — they cannot unlock a senseless claim, and a candidate /
    // forged record unlocks nothing (sense-check is the unlock).
    // Audit records persist on user.aiReport.confirmationRecords and
    // user.assessmentReport.resume_agent.confirmationRecords:
    // system_default/default_allow for default-allowed claims, admin
    // records where admin explicitly confirmed/edited.
    const persistedConfirmationRecords = user
      ? (user.aiReport?.confirmationRecords ||
         user.assessmentReport?.resume_agent?.confirmationRecords || [])
      : (ra.confirmationRecords || [])
    // An "edit" that resubmits the writer's exact text is not admin
    // authorship and confirms nothing; only a real text change counts
    // as admin's own words on that bullet.
    const auditRewriteById = new Map(baseBulletAudit
      .filter((b) => b?.bulletId)
      .map((b) => [String(b.bulletId),
        String(b.rewrittenText || b.readyToUseRewrite || b.rewritten || '').trim()]))
    const editedConfirmIds = [...editedOverrides.entries()]
      .filter(([id, txt]) => !auditRewriteById.has(String(id)) ||
        auditRewriteById.get(String(id)) !== String(txt).trim())
      .map(([id]) => String(id))
    const confirmedKeywordIds = new Set([
      ...(isAdmin && Array.isArray(req.body?.confirmedKeywordBulletIds) ? req.body.confirmedKeywordBulletIds : []),
      ...(isAdmin ? editedConfirmIds : []),
    ].map(String))
    const confirmAllKeywords = isAdmin &&
      (req.body?.confirmedAddedKeywords === true || req.body?.confirmedWovenMissingSkills === true)
    const confirmedMetricIds = new Set([
      ...(isAdmin && Array.isArray(req.body?.confirmedMetricBulletIds) ? req.body.confirmedMetricBulletIds : []),
      ...(isAdmin ? editedConfirmIds : []),
    ].map(String))
    const confirmAllMetrics = isAdmin && req.body?.confirmedAddedMetrics === true

    const confirmedNewAddedIds = new Set([
      ...(isAdmin && Array.isArray(req.body?.confirmedNewAddedBulletIds) ? req.body.confirmedNewAddedBulletIds : []),
      ...(isAdmin ? editedConfirmIds : []),
    ].map(String))
    const confirmAllNewAdded = isAdmin && req.body?.confirmedAddedBullets === true
    const {
      defaultAllowed,
      blockedSenseless,
      prepDocEntries,
      pendingKeywordConfirmations,
      pendingMetricConfirmations: pendingAddedMetrics,
      effectiveConfirmedKeywordBulletIds,
      effectiveConfirmedMetricBulletIds,
    } = classifyConfirmations({
      bulletAudit,
      jdKeywords: missingSkillsList,
      canonicalResume: originalCanonicalForGate,
      workingCanonicalResume: canonical,
      originalCanonicalResume: originalCanonicalForGate,
      confirmedKeywordBulletIds: [...confirmedKeywordIds],
      confirmedKeywordSkills,
      confirmAllKeywords,
      confirmedMetricBulletIds: [...confirmedMetricIds],
      confirmAllMetrics,
      editedBulletIds: editedConfirmIds,
      confirmedNewAddedBulletIds: [...confirmedNewAddedIds],
      confirmAllNewAdded,
      persistedRecords: persistedConfirmationRecords,
      candidateKey,
    })

    const newConfirmationRecords = buildConfirmationRecords({
      bulletAudit,
      jdKeywords: missingSkillsList,
      canonicalResume: originalCanonicalForGate,
      workingCanonicalResume: canonical,
      originalCanonicalResume: originalCanonicalForGate,
      confirmedKeywordBulletIds: [...confirmedKeywordIds],
      confirmedKeywordSkills,
      confirmAllKeywords,
      confirmedMetricBulletIds: [...confirmedMetricIds],
      confirmAllMetrics,
      editedBulletIds: editedConfirmIds,
      confirmedNewAddedBulletIds: [...confirmedNewAddedIds],
      confirmAllNewAdded,
      confirmedBy: 'admin',
      candidateKey,
    })
    const allConfirmationRecords = mergeConfirmationRecords(
      persistedConfirmationRecords,
      newConfirmationRecords
    )
    // Persist the audit trail (system_default default-allow entries +
    // any explicit admin confirmations) with the report state.
    if (user && newConfirmationRecords.length > 0) {
      if (!user.aiReport) user.aiReport = {}
      if (!user.assessmentReport) user.assessmentReport = {}
      if (!user.assessmentReport.resume_agent) user.assessmentReport.resume_agent = {}
      user.aiReport.confirmationRecords = allConfirmationRecords
      user.assessmentReport.resume_agent.confirmationRecords = allConfirmationRecords
      user.markModified?.('aiReport')
      user.markModified?.('assessmentReport')
      if (typeof user.save === 'function') {
        await user.save().catch((err) => console.warn('Non-fatal: failed to persist confirmation records:', err.message))
      }
    }
    // Weaver-lane disclosure merged in, deduped by skill against the
    // bulletAudit disclosure so the admin/prep-doc list every added thing
    // exactly once.
    const disclosedSkillKeys = new Set(defaultAllowed
      .filter((d) => d.kind === 'keyword')
      .flatMap((d) => (d.skills || []).map((x) => String(x).toLowerCase().trim())))
    // A skill the gate blocked will not come back into disclosure as "allowed"
    // from the weaver lane (after the merged lane, the gate decision
    // is the final truth).
    const blockedSkillKeys = new Set(blockedSenseless
      .filter((d) => d.kind === 'keyword')
      .flatMap((d) => (d.skills || []).map((x) => String(x).toLowerCase().trim())))
    const weaveOnlyAllowed = weaveDefaultAllowed.filter(
      (d) => !disclosedSkillKeys.has(String(d.skills[0] || '').toLowerCase().trim()) &&
        !blockedSkillKeys.has(String(d.skills[0] || '').toLowerCase().trim()) &&
        // A weaver label does not merge onto an admin-edited bullet and
        // the admin text goes into the DOCX — if the weave disclosure
        // said "added" it would be false (critic D, 22 Dec 2026).
        !(d.bulletId && editedOverrides.has(String(d.bulletId))))
    const allDefaultAllowed = [...defaultAllowed, ...weaveOnlyAllowed, ...selectedSkillInProgress]
    const allBlockedSenseless = [...blockedSenseless, ...weaveBlockedSenseless, ...selectedSkillBlocked]
    const prepSkillStatus = new Set(prepDocEntries.filter((e) => e.skill)
      .map((e) => `${String(e.skill).toLowerCase().trim()}::${e.status}`))
    const blockedPrepEntries = [...weaveBlockedSenseless, ...selectedSkillBlocked]
      .flatMap((d) => (d.skills || []).map((skill) => ({ d, skill })))
      .filter(({ skill }) => !prepSkillStatus.has(`${skill.toLowerCase().trim()}::blocked`))
      .map(({ d, skill }) => ({
        bulletId: d.bulletId, kind: 'blocked_senseless_skill', skill,
        status: 'blocked',
        question: `Not added to your resume: "${skill}" has no supporting bullet work, so it was blocked. If you genuinely have ${skill} experience, tell admin with a real example; otherwise prepare/learn it before claiming it.`,
      }))
    const inProgressPrepEntries = selectedSkillInProgress
      .filter((d) => !prepSkillStatus.has(`${d.skills[0].toLowerCase().trim()}::default_allowed_disclosed`))
      .map((d) => ({
        bulletId: d.bulletId, kind: 'woven_skill', skill: d.skills[0],
        status: 'default_allowed_disclosed',
        question: `Added to your resume as "${d.skills[0]} (In-Progress)": this is labelled as learning/in-progress, not proven experience. Be ready to explain your learning plan for ${d.skills[0]} in the interview.`,
      }))
    const allPrepDocEntries = [
      ...prepDocEntries,
      ...weaveOnlyAllowed.map((d) => ({
        bulletId: d.bulletId, kind: 'woven_skill', skill: d.skills[0],
        status: 'default_allowed_disclosed',
        question: `Added to your resume by default: "${d.skills[0]}" was woven into a bullet whose work connects to it. Be ready to explain your real hands-on experience with ${d.skills[0]} in the interview; if you do not have it, tell admin and it will be removed.`,
      })),
      ...blockedPrepEntries,
      ...inProgressPrepEntries,
      ...missingAnchoredLabels.map((skill) => ({
        bulletId: null, kind: 'missing_anchored_label', skill,
        status: 'weave_failed_disclosed',
        question: `Not yet on your resume: "${skill}" matches work in your bullets and JD demand, but the weaving step did not place the exact label. Admin: regenerate or add it on the call; candidate: be ready to explain your ${skill} work in the interview.`,
      })),
    ]
    const confirmationState = confirmationSummary({
      records: allConfirmationRecords,
      defaultAllowed: allDefaultAllowed,
      blockedSenseless: allBlockedSenseless,
      prepDocEntries: allPrepDocEntries,
      pendingKeywordConfirmations,
      pendingMetricConfirmations: pendingAddedMetrics,
      persisted: Boolean(user),
    })

    const currentLoc = String(
      canonical.contact?.location ||
      canonical.location ||
      canonical.candidate?.contact?.location ||
      canonical.candidate?.location ||
      ''
    ).trim()
    if (!currentLoc || /^(?:n\/a|none|united\s+states|usa|us)$/i.test(currentLoc)) {
      const ansLoc = String(user?.answers?.currentLocation || user?.answers?.location || user?.answers?.city || '').trim()
      if (ansLoc && !/^(?:n\/a|none|united\s+states|usa|us|remote)$/i.test(ansLoc) && /,|^[A-Za-z .'-]+$/.test(ansLoc)) {
        canonical.contact = canonical.contact || {}
        canonical.contact.location = ansLoc
        canonical.location = ansLoc
      }
    }

    const jdKeywords = missingSkillsList.map((kw) => ({ keyword: kw, count: 1 }))
    const { buffer: docxBuffer, pages, mode, warnings, appliedKeywords, pendingKeywords, confirmationGate } = await buildAtsTailoredDocx(canonical, bulletAudit, jdKeywords, {
      confirmedKeywordBulletIds: effectiveConfirmedKeywordBulletIds,
      confirmedAddedKeywords: confirmAllKeywords,
      confirmedMetricBulletIds: effectiveConfirmedMetricBulletIds,
      confirmedAddedMetrics: confirmAllMetrics,
      confirmedNewAddedBulletIds: confirmAllNewAdded ? bulletAudit.filter((b) => b?.isNewAdded).map((b) => String(b.bulletId || '')) : [...confirmedNewAddedIds],
      confirmedAddedBullets: confirmAllNewAdded,
      confirmedKeywordSkills,
      editedBulletIds: editedConfirmIds,
      confirmationRecords: allConfirmationRecords,
      candidateKey,
      originalCanonicalResume: originalCanonicalForGate,
    })

    const candidateName = (
      canonical.candidate_name ||
      canonical.name ||
      user?.resumeJson?.candidate_name ||
      user?.name ||
      directPayload?.candidateName ||
      ra.candidateName ||
      'Candidate'
    ).replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '_').slice(0, 60) || 'Candidate' // Round14: 100k-char naam = header-too-large crash class

    const filename = `${candidateName}_Tailored_ATS_Resume.docx`

    if (user) {
      if (!user.aiReport) user.aiReport = {}
      user.aiReport.interview_ledger = interviewLedger
      if (user.resume_agent) user.resume_agent.interviewLedger = interviewLedger
      if (!user.assessmentReport) user.assessmentReport = {}
      if (!user.assessmentReport.resume_agent) user.assessmentReport.resume_agent = {}
      user.assessmentReport.resume_agent.interviewLedger = interviewLedger
      // Tailored/woven canonical is stored separately; the original
      // canonicalResume/resumeJson must never be contaminated by woven
      // claims that are still unverified.
      user.assessmentReport.resume_agent.tailoredCanonicalResume = canonical
      user.assessmentReport.resume_agent.weaveQualityGate = weaveQualityGate || null
      user.assessmentReport.resume_agent.weaveAdminFlags = weaveAdminFlags
      // Confirmation records: what was confirmed, by whom, when. Both
      // report locations carry the same merged array so admin reads and
      // later downloads see one truth.
      user.aiReport.confirmationRecords = allConfirmationRecords
      user.assessmentReport.resume_agent.confirmationRecords = allConfirmationRecords
      // The disclosure is durable: the prep doc is built from it (every added
      // thing listed); the header is only the admin panel immediate list.
      const confirmationDisclosure = {
        policy: confirmationState.policy,
        defaultAllowed: allDefaultAllowed,
        blockedSenseless: allBlockedSenseless,
        prepDocEntries: allPrepDocEntries,
        generatedAt: new Date().toISOString(),
      }
      user.aiReport.confirmationDisclosure = confirmationDisclosure
      user.assessmentReport.resume_agent.confirmationDisclosure = confirmationDisclosure
      if (typeof user.markModified === 'function') {
        user.markModified('aiReport')
        user.markModified('assessmentReport')
        user.markModified('resume_agent')
      }
      if (typeof user.save === 'function') {
        try {
          await user.save()
        } catch (_saveErr) {
          console.warn('Could not save user report with interview ledger:', _saveErr.message)
        }
      }
    }

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`)
    res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition, X-Resume-Pages, X-Resume-Fit-Mode, X-Interview-Ledger-Count, X-Interview-Ledger, X-Tailored-Experiences, X-Confirmation-Summary')
    res.setHeader('X-Interview-Ledger-Count', String(interviewLedger?.length || 0))
    // Round18: ledger header unbounded tha — bade resume par header-too-large
    // se poora docx download toot sakta tha. Ledger DB mein saved hai hi;
    // header sirf turant UI update ke liye hai, cap par omit (count rehta hai).
    const ledgerB64 = Buffer.from(JSON.stringify(interviewLedger || [])).toString('base64')
    if (ledgerB64.length <= 24000) res.setHeader('X-Interview-Ledger', ledgerB64)
    const expB64 = Buffer.from(JSON.stringify(tailoredExperiences || [])).toString('base64')
    if (expB64.length <= 24000) res.setHeader('X-Tailored-Experiences', expB64)
    const compactDisclosure = (list) => (Array.isArray(list) ? list : [])
      .map(({ rewrittenText, original, ...rest }) => rest)
    const summaryB64 = Buffer.from(JSON.stringify({
      ...confirmationState,
      defaultAllowed: compactDisclosure(confirmationState.defaultAllowed),
      blockedSenseless: compactDisclosure(confirmationState.blockedSenseless),
      pendingKeywords: compactDisclosure(confirmationState.pendingKeywords),
      pendingMetrics: compactDisclosure(confirmationState.pendingMetrics),
      gateExcluded: confirmationGate?.excluded || [],
      gateDefaultAllowed: compactDisclosure(confirmationGate?.defaultAllowed),
      gateBlockedSenseless: compactDisclosure(confirmationGate?.blockedSenseless),
    })).toString('base64')
    if (summaryB64.length <= 24000) res.setHeader('X-Confirmation-Summary', summaryB64) // Round18 header cap (upar ledger note)
    const gate = extractShipGate(aiReport || {})
    res.setHeader('X-Ship-Gate-Blocked', gate?.blocked ? 'true' : 'false')
    res.setHeader('X-Resume-Held', gate?.resumeHeld ? 'true' : 'false')
    if (gate?.blocked) res.setHeader('X-Ship-Gate-Reasons', gate.reasons.join(','))
    res.setHeader('X-Report-Stale', user?.reportStaleAt ? 'true' : 'false')
    res.setHeader('X-Resume-Pages', String(pages))
    res.setHeader('X-Resume-Fit-Mode', mode || 'measured')
    res.setHeader('Content-Length', docxBuffer.length)
    return res.end(docxBuffer)
  } catch (err) {
    console.error('Error generating ATS docx resume:', err)
    void recordError({
      step: 'resume', code: 'RESUME_DOCX_FAILED',
      userId: req.params?.userId || req.query?.userId || req.body?.userId || null,
      message: err?.message || String(err), meta: { via: 'ats_docx_download' },
    })
    return res.status(500).json({ message: 'Failed to generate tailored Word document.' }) // Round11 err leak band
  }
}

/**
 * Persists activity signals and data from orchestrator assessment results onto User document.
 * @param {Object} user - Mongoose User document
 * @param {Object} assessmentResults - outputs from runCareerAgents / orchestrateAssessment
 */
export function persistAssessmentActivitySignals(user, assessmentResults = {}) {
  if (assessmentResults?.linkedinActivityData) {
    user.linkedinActivityData = assessmentResults.linkedinActivityData
  }
  if (assessmentResults?.linkedinActivitySignals) {
    user.linkedinActivitySignals = assessmentResults.linkedinActivitySignals
  }
  return user
}

/**
 * POST /api/assessment/prefetch-market
 * Triggered at questionnaire time when user enters/selects targetRole and experience.
 * Starts in-flight Fast-Catch (35 JDs) asynchronously if bucket has < 8 JDs.
 */
export async function prefetchMarket(req, res) {
  try {
    const targetRole = String(req.body?.targetRole || '').trim().slice(0, 80) // Round9: role-string cap
    const rawExp = req.body?.experienceYears ?? req.body?.experience ?? null
    const totalExpYears = Number(
      req.body?.totalExperienceYears ??
      req.body?.resumeJson?.totalExperienceYears ??
      req.body?.canonicalResume?.totalExperienceYears ??
      0
    )
    const userAnswerYoe = req.body?.userAnswerYoe ?? rawExp ?? ''
    if (!targetRole || targetRole.length < 2) {
      return res.status(400).json({ success: false, message: 'Valid targetRole is required.' })
    }

    // Round12: unauth prefetch par 2MB resume object seedha bucket
    // resolver CPU mein jaata tha. Bada object = sirf years rakho.
    let prefetchResume = req.body?.resumeJson || req.body?.canonicalResume || null
    if (prefetchResume != null && (typeof prefetchResume !== 'object' || Array.isArray(prefetchResume)
        || JSON.stringify(prefetchResume).length > 200000)) {
      prefetchResume = totalExpYears > 0 ? { totalExperienceYears: totalExpYears } : null
    }
    const prefetchRes = await ensurePriorityMarketBucket({
      roleTitle: targetRole,
      experienceYears: rawExp,
      userAnswerYoe,
      canonicalResume: prefetchResume || (totalExpYears > 0 ? { totalExperienceYears: totalExpYears } : null),
      source: 'prefetch', // Round9: unauth pre-OTP, global spend cap lagega
    })

    if (prefetchRes.ready) {
      return res.status(200).json({
        success: true,
        ready: true,
        bucketKey: prefetchRes.bucketKey,
        totalJds: prefetchRes.totalJds,
      })
    }

    return res.status(202).json({
      success: true,
      started: prefetchRes.started,
      bucketKey: prefetchRes.bucketKey,
      roleName: targetRole,
      targetCount: 35,
      inFlight: inFlightFastCatch.has(prefetchRes.bucketKey),
    })
  } catch (err) {
    console.error('[prefetchMarket] error:', err)
    return res.status(500).json({ success: false, message: 'Failed to prefetch market data.' })
  }
}




