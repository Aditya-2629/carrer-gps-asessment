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
import { determineSkillBucket, cleanTargetRoleTitle, sanitizeAndValidateResume } from '../services/resumeValidator.js'
import { weaveKeywordsAndBuildLedger, batchWeaveBulletsWithLLM } from '../agents/resume/market/smartKeywordWeaver.js'
import { llmGateway } from '../ai/gateway/llmGateway.js'
import { costTracker } from '../utils/costTracker.js'
import { DOCXParser } from '../services/documentParser/docxParser.js'
import { PDFParser } from '../services/documentParser/pdfParser.js'
import { analyzeTimeline } from '../agents/resume/signals/timelineAnalyzer.js'
import { isR2Configured, uploadToR2 } from '../services/r2StorageService.js'
import { redactReportForTeaser } from '../utils/teaserRedactor.js'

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

// Helper function to parse uploaded resume to JSON using Gemini API with multi-key & model fallback
const parseResumeToJSON = async (fileBuffer, mimeType = '', filename = '') => {
  if (!fileBuffer || fileBuffer.length === 0) {
    throw new Error('Resume file is empty or corrupted. Please upload a valid document.')
  }

  const prompt = `
You are an expert Resume Parser and ATS Specialist.
Analyze the attached resume document and convert it into a structured JSON object.

CRITICAL: Return ONLY a valid, raw JSON object (NO markdown fences, NO backticks, NO surrounding text).

STRICT EXPERIENCE & BOUNDARY RULES:
1. EXPERIENCE BOUNDARIES: A company name, employment date range, or location header must NEVER be placed inside the "bullets" array of any experience block.
2. If you encounter a new company name (e.g. "Company A", "Company B", "Enterprise Corp"), treat it as the START of a completely new experience object.
3. In each experience object:
   - "role": ONLY the candidate's exact title (e.g. "Software Engineer", "Full Stack Developer"). NEVER put company name or dates inside "role".
   - "company": ONLY the employer organization name (e.g. "Company A", "Company B").
   - "location": City and State/Country (e.g. "New York, NY", "San Francisco, CA"). NEVER put programming languages or skills in "location".
   - "startDate" and "endDate": The timeline (e.g. "Jul 2022", "Jun 2024").
4. "bullets": Every item MUST be an actual technical achievement or responsibility starting with an active action verb. Discard any bullet that is simply a company name, date, or location header.
5. "skills": Return an array of discrete, individual technical skills (e.g. ["Python", "Go", "Docker", "AWS"]). Do not return malformed strings with unbalanced parentheses.

Use this exact schema:
{
  "candidate_name": "Full name",
  "target_role": "Target or current job title",
  "years_of_experience": "Estimated total years of experience",
  "contact": {
    "email": "Email address or N/A",
    "phone": "Phone number or N/A",
    "location": "City, State/Country or N/A",
    "linkedin": "LinkedIn URL or N/A",
    "github": "GitHub URL or N/A"
  },
  "experiences": [
    {
      "role": "Software Engineer",
      "company": "Company Name",
      "location": "City, State",
      "startDate": "Mon YYYY",
      "endDate": "Mon YYYY or Present",
      "isCurrent": false,
      "bullets": [
        "Verbatim achievement starting with action verb..."
      ]
    }
  ],
  "projects": [
    {
      "title": "Project Title",
      "techStack": "Technologies used",
      "bullets": ["Verbatim bullet..."]
    }
  ],
  "skills": ["Skill1", "Skill2"],
  "education": ["Degree, Institution, Year"]
}
`

  const cleanFilename = String(filename || '').toLowerCase()
  const cleanMime = String(mimeType || '').toLowerCase()
  const isDocx =
    cleanFilename.endsWith('.docx') ||
    cleanFilename.endsWith('.doc') ||
    cleanMime.includes('word') ||
    cleanMime.includes('officedocument')

  let resumeText = ''

  if (isDocx) {
    // 1. DOCX Support: Extract structured text & bullets via Mammoth
    console.log(`[AssessmentController] Parsing Word document (${filename || 'resume.docx'}) via DOCXParser...`)
    const docxResult = await DOCXParser.parse(fileBuffer)
    resumeText = docxResult?.text?.trim() || ''
  } else {
    // 2. PDF Support: Extract text via PDFParser with pdf-parse fallback
    try {
      const pdfResult = await PDFParser.parse(fileBuffer)
      resumeText = pdfResult?.text?.trim() || ''
      if (!resumeText) {
        const pdfParse = (await import('pdf-parse')).default || (await import('pdf-parse')).PDFParse
        const pdfData = await pdfParse(fileBuffer)
        resumeText = pdfData?.text?.trim() || ''
      }
    } catch (pdfErr) {
      console.warn('[AssessmentController] PDF parsing failed:', pdfErr.message)
      resumeText = ''
    }
  }

  const readableCharsCount = (resumeText.match(/[a-zA-Z0-9]/g) || []).length
  const isBinaryPdf = /%PDF-\d\.\d/.test(resumeText.slice(0, 50))

  if (!resumeText || readableCharsCount < 40 || isBinaryPdf) {
    throw new Error('Could not extract readable text from this PDF. It may be scanned/image-only or password-protected.')
  }

  const userPrompt = `${prompt}\n\nCANDIDATE RESUME TEXT CONTENT:\n\n${resumeText.slice(0, 15000)}`

  // Use OpenRouter via LLMGateway (Bypasses Google direct 429 quota lockouts)
  const { text: responseText } = await llmGateway.generate({
    purpose: 'resume_parsing',
    task: 'resume_synthesis',
    preferredProvider: 'openrouter',
    model: 'google/gemini-2.5-flash-lite',
    messages: [{ role: 'user', content: userPrompt }],
    responseFormat: 'json_object',
    temperature: 0.1,
    maxTokens: 4096,
  })

  let parsed = null
  const cleanJson = responseText.replace(/```json/gi, '').replace(/```/g, '').trim()
  try {
    parsed = JSON.parse(cleanJson)
  } catch (_e) {
    const { jsonrepair } = await import('jsonrepair')
    parsed = JSON.parse(jsonrepair(cleanJson))
  }

  // Sanitize missing_ats_keywords to remove any placeholder values
  const placeholderPatterns = [
    /^keyword\d+$/i,
    /quantified roi metrics/i,
    /star achievement bullets/i,
    /ci\/cd automation/i,
    /kubernetes orchestration/i,
  ]
  const allExtractedSkills = [
    ...(Array.isArray(parsed.skills) ? parsed.skills : []),
    ...(Array.isArray(parsed.top_skills) ? parsed.top_skills : [])
  ].map((s) => (typeof s === 'string' ? s : s?.name || '')).filter(Boolean)

  if (Array.isArray(parsed.missing_ats_keywords)) {
    parsed.missing_ats_keywords = parsed.missing_ats_keywords
      .map((kw) => (typeof kw === 'string' ? kw.trim() : ''))
      .filter((kw) => {
        if (!kw || placeholderPatterns.some((p) => p.test(kw))) return false
        const kwLower = kw.toLowerCase()
        const isAlreadyPresent = allExtractedSkills.some((s) => {
          const sLower = s.toLowerCase()
          if (sLower === kwLower || sLower.includes(kwLower) || kwLower.includes(sLower)) return true
          const tokens = sLower.split(/[^a-z0-9+#.]+/).filter(Boolean)
          return tokens.includes(kwLower)
        })
        return !isAlreadyPresent
      })
  } else {
    parsed.missing_ats_keywords = []
  }

  if (parsed.candidate_name) parsed.candidate_name = decodeHtmlEntities(parsed.candidate_name)
  if (parsed.target_role) parsed.target_role = decodeHtmlEntities(parsed.target_role)
  if (Array.isArray(parsed.skills)) parsed.skills = parsed.skills.map(s => typeof s === 'string' ? decodeHtmlEntities(s) : s)
  if (Array.isArray(parsed.top_skills)) parsed.top_skills = parsed.top_skills.map(s => typeof s === 'string' ? decodeHtmlEntities(s) : s)

  if (parsed.summary != null) {
    if (typeof parsed.summary === 'string') {
      parsed.summary = decodeHtmlEntities(parsed.summary).trim()
    } else if (typeof parsed.summary === 'object') {
      const summaryText = parsed.summary.text || parsed.summary.content || parsed.summary.summary || ''
      parsed.summary = decodeHtmlEntities(String(summaryText)).trim()
    } else {
      parsed.summary = String(parsed.summary).trim()
    }
  } else {
    parsed.summary = ''
  }

  if (parsed.executive_ai_critique) {
    parsed.executive_ai_critique = balanceParentheses(decodeHtmlEntities(parsed.executive_ai_critique))
  }
  if (Array.isArray(parsed.experiences)) {
    parsed.experiences.forEach((exp) => {
      if (exp.role) exp.role = decodeHtmlEntities(exp.role)
      if (exp.company) exp.company = decodeHtmlEntities(exp.company)
      if (Array.isArray(exp.bullets)) {
        exp.bullets = exp.bullets.map((b) => (typeof b === 'string' ? balanceParentheses(decodeHtmlEntities(b)) : b))
      }
    })
  }
  if (Array.isArray(parsed.projects)) {
    parsed.projects.forEach((proj) => {
      if (proj.title) proj.title = decodeHtmlEntities(proj.title)
      if (Array.isArray(proj.bullets)) {
        proj.bullets = proj.bullets.map((b) => (typeof b === 'string' ? balanceParentheses(decodeHtmlEntities(b)) : b))
      }
    })
  }
  if (Array.isArray(parsed.strengths)) {
    parsed.strengths = parsed.strengths.map((s) => (typeof s === 'string' ? balanceParentheses(decodeHtmlEntities(s)) : s))
  }
  if (Array.isArray(parsed.red_flags)) {
    parsed.red_flags = parsed.red_flags.map((rf) => (typeof rf === 'string' ? balanceParentheses(decodeHtmlEntities(rf)) : rf))
  }

  return parsed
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

  const experiences = Array.isArray(rawExp) ? rawExp.map((e) => ({
    role: e.role || e.title || '',
    company: e.company || e.organization || '',
    location: e.location || '',
    startDate: e.startDate || e.start_date || '',
    endDate: e.endDate || e.end_date || '',
    isCurrent: Boolean(e.isCurrent || e.current),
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
    .map((item) => (typeof item === 'string' ? item : (item?.name || item?.text || item?.title || '')).trim())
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
    skills = rawSkills.map((s) => (typeof s === 'string' ? s : s?.name || '')).filter(Boolean)
  } else if (rawSkills && typeof rawSkills === 'object') {
    skills = Object.values(rawSkills).flat().map((s) => (typeof s === 'string' ? s : s?.name || '')).filter(Boolean)
  }

  const rawEdu = canonicalResume.education || []
  const education = Array.isArray(rawEdu) ? rawEdu.map((ed) => {
    if (typeof ed === 'string') return ed
    return [ed.degree, ed.institution || ed.school, ed.year || ed.graduationYear].filter(Boolean).join(', ')
  }).filter(Boolean) : []

  let summary = ''
  if (typeof canonicalResume.summary === 'string') {
    summary = canonicalResume.summary.trim()
  } else if (canonicalResume.summary && typeof canonicalResume.summary === 'object') {
    summary = (canonicalResume.summary.text || canonicalResume.summary.content || '').trim()
  }

  return {
    candidate_name: cand.name || canonicalResume.candidate_name || '',
    target_role: cand.targetRole || canonicalResume.target_role || '',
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
export const saveAnswers = async (req, res) => {
  const { userId } = req.body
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

    // 1. Determine LinkedIn URL strictly submitted in THIS run's answers
    let extractedLinkedinUrl = null
    const explicitUrlCandidates = [answers.linkedin, answers.linkedinUrl, answers['linkedin-url']]
    for (const candidate of explicitUrlCandidates) {
      if (typeof candidate === 'string' && candidate.includes('linkedin.com/in/')) {
        extractedLinkedinUrl = candidate.trim()
        break
      }
    }
    if (!extractedLinkedinUrl) {
      for (const [, val] of Object.entries(answers)) {
        if (typeof val === 'string' && val.includes('linkedin.com/in/')) {
          extractedLinkedinUrl = val.trim()
          break
        }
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

    // Check if linkedinData was already pre-scraped from Step 11 (only accept if URL matches!)
    if (answers.linkedinData && extractedLinkedinUrl) {
      try {
        const parsedLi = typeof answers.linkedinData === 'string'
          ? JSON.parse(answers.linkedinData)
          : answers.linkedinData
        if (isLinkedinProfileMatchingUrl(parsedLi, extractedLinkedinUrl)) {
          user.linkedinData = compactLinkedinData({ ...parsedLi, url: parsedLi.url || parsedLi.profileUrl || parsedLi.linkedinUrl || extractedLinkedinUrl })
        } else {
          console.warn(`[AssessmentController] Discarded mismatched pre-scraped linkedinData (expected slug: "${submittedSlug}")`)
          user.linkedinData = null
          user.linkedinProfile = null
        }
      } catch (_e) {
        user.linkedinData = null
        user.linkedinProfile = null
      }
    } else if (answers.linkedinData && !extractedLinkedinUrl) {
      user.linkedinData = null
      user.linkedinProfile = null
    }

    if (extractedLinkedinUrl && answers.linkedinActivityData) {
      try {
        user.linkedinActivityData = typeof answers.linkedinActivityData === 'string'
          ? JSON.parse(answers.linkedinActivityData)
          : answers.linkedinActivityData
      } catch (_e) {
        user.linkedinActivityData = answers.linkedinActivityData
      }
    }

    if (extractedLinkedinUrl && answers.linkedinActivitySignals) {
      try {
        user.linkedinActivitySignals = typeof answers.linkedinActivitySignals === 'string'
          ? JSON.parse(answers.linkedinActivitySignals)
          : answers.linkedinActivitySignals
      } catch (_e) {
        user.linkedinActivitySignals = answers.linkedinActivitySignals
      }
    }

    const assessmentResults = req.body?.assessmentResults || answers?.assessmentResults || null
    if (extractedLinkedinUrl && assessmentResults) {
      if (assessmentResults.linkedinActivityData) {
        user.linkedinActivityData = assessmentResults.linkedinActivityData
      }
      if (assessmentResults.linkedinActivitySignals) {
        user.linkedinActivitySignals = assessmentResults.linkedinActivitySignals
      }
    }

    // 1. Handle uploaded resume file FIRST via Multer (never store binary Buffer in MongoDB)
    if (req.file) {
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
        const r2Key = `resumes/${user._id}/${Date.now()}_${req.file.originalname.replace(/[^\w.\-]/g, '_')}`
        uploadToR2(r2Key, req.file.buffer, req.file.mimetype).then((r2Res) => {
          if (r2Res.uploaded) {
            User.updateOne({ _id: user._id }, { $set: { resumeR2Key: r2Res.key } }).catch(() => {})
          }
        }).catch(() => {})
      }

      // Wipe previous candidate resumeJson to prevent stale cache contamination across tests!
      user.resumeJson = null

      // Check for precomputed canonicalResume from background ResumeAgent or request
      let precomputed = null
      if (req.body?.precomputedResumeJson) {
        try {
          precomputed = typeof req.body.precomputedResumeJson === 'string'
            ? JSON.parse(req.body.precomputedResumeJson)
            : req.body.precomputedResumeJson
        } catch (_e) {
          precomputed = null
        }
      }
      if (!precomputed && req.body?.canonicalResume) {
        try {
          precomputed = typeof req.body.canonicalResume === 'string'
            ? JSON.parse(req.body.canonicalResume)
            : req.body.canonicalResume
        } catch (_e) {
          precomputed = null
        }
      }

      // 1. If ResumeAgent has already parsed the uploaded file into canonicalResume,
      // reject stale/corrupted precomputed data (stemmed words or truncated roles) before reusing
      const precomputedStr = precomputed ? JSON.stringify(precomputed) : ''
      const precomputedExps = precomputed?.experience || precomputed?.experiences || []
      const hasCorruptPrecomputed =
        /\b(?:Examin|Replac|Compar|Investigat)\b/.test(precomputedStr) ||
        (Array.isArray(precomputedExps) && precomputedExps.some((e) => !Array.isArray(e?.bullets) || e.bullets.length === 0))

      if (precomputed && !hasCorruptPrecomputed && (precomputed.candidate || precomputed.experience || precomputed.experiences || precomputed.skills)) {
        console.log(`[AssessmentController] Reusing precomputed canonicalResume for ${req.file.originalname} (0ms mapping, 0 LLM calls)`)
        user.resumeJson = mapCanonicalResumeToResumeJson(precomputed)
      } else {
        if (hasCorruptPrecomputed) {
          console.log(`[AssessmentController] Bypassed stale/stemmed precomputed canonicalResume for ${req.file.originalname}; re-parsing buffer cleanly`)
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
            console.log(`[AssessmentController] Mapped canonicalResume from ResumeAgent for ${req.file.originalname} (0ms LLM time)`)
            user.resumeJson = mapCanonicalResumeToResumeJson(canonicalCtx.canonicalResume)
          }
        } catch (prepErr) {
          console.warn('[AssessmentController] Deterministic prepareCanonicalContext fallback:', prepErr.message)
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

    // 2. Scrape LinkedIn profile strictly for the URL submitted in THIS run (verify slug match)
    if (extractedLinkedinUrl) {
      user.linkedinUrl = extractedLinkedinUrl

      // Double-check any retained user.linkedinData matches the submitted URL
      if (user.linkedinData && !isLinkedinProfileMatchingUrl(user.linkedinData, extractedLinkedinUrl)) {
        console.warn(`[AssessmentController] Discarding stale user.linkedinData (does not match submitted "${extractedLinkedinUrl}")`)
        user.linkedinData = null
        user.linkedinProfile = null
      }

      const needsProfile = !user.linkedinData
      if (needsProfile) {
        try {
          console.log(`[AssessmentController] Starting live LinkedIn profile scrape for ${extractedLinkedinUrl}...`)
          const scrapedProfile = await scrapeLinkedInProfile(extractedLinkedinUrl).catch((err) => {
            console.warn('[AssessmentController] scrapeLinkedInProfile error:', err.message)
            return null
          })
          if (scrapedProfile && isLinkedinProfileMatchingUrl(scrapedProfile, extractedLinkedinUrl)) {
            user.linkedinData = compactLinkedinData({
              ...scrapedProfile,
              url: scrapedProfile.url || scrapedProfile.profileUrl || scrapedProfile.linkedinUrl || extractedLinkedinUrl,
            })
            user.linkedinProfile = user.linkedinData
          } else {
            if (scrapedProfile) {
              console.warn(`[AssessmentController] Discarding scraped LinkedIn profile due to URL mismatch for "${extractedLinkedinUrl}"`)
            }
            user.linkedinData = null
            user.linkedinProfile = null
          }
        } catch (scrapeErr) {
          console.warn('[AssessmentController] Live Apify LinkedIn scraping non-fatal error:', scrapeErr.message)
          user.linkedinData = null
          user.linkedinProfile = null
        }
      } else {
        user.linkedinProfile = user.linkedinData
      }
    }

    // 3. Re-run LinkedIn synthesis ONLY when verified matching LinkedIn data is available.
    // Strictly enforce dataAvailable=false with reason 'not_provided' | 'scrape_failed' otherwise.
    if (!extractedLinkedinUrl) {
      const unavailable = makeUnavailableLinkedinAgent('not_provided', null)
      user.linkedinUrl = null
      user.linkedinData = null
      user.linkedinProfile = null
      user.linkedin_agent = unavailable
      user.linkedinAgent = unavailable
    } else if (!user.linkedinData || !isLinkedinProfileMatchingUrl(user.linkedinData, extractedLinkedinUrl)) {
      const unavailable = makeUnavailableLinkedinAgent('scrape_failed', extractedLinkedinUrl)
      user.linkedinData = null
      user.linkedinProfile = null
      user.linkedin_agent = unavailable
      user.linkedinAgent = unavailable
    } else if (user.resumeJson) {
      try {
        console.log('[AssessmentController] Running fresh LinkedIn synthesis with parsed resumeContext...')
        const targetRole = answers.targetRole || answers.role || user.resumeJson?.candidate?.targetRole || user.resumeJson?.targetRole || 'Professional'
        const coreSkills = Array.isArray(user.resumeJson?.skills)
          ? user.resumeJson.skills.map((s) => (typeof s === 'string' ? s : s?.name || '')).filter(Boolean)
          : (typeof user.resumeJson?.skills === 'object' ? Object.values(user.resumeJson.skills).flat().filter(Boolean) : [])

        console.log('[YOE_DEBUG]', {
          resumeJsonYoe: user.resumeJson?.years_of_experience,
          totalExperienceYears: user.resumeJson?.totalExperienceYears,
          userAnswerYoe: answers?.experience,
          linkedinExpCount: user.linkedinData?.experiences?.length,
        })

        const freshLinkedInEval = await evaluateLinkedIn({
          profile: user.linkedinData,
          linkedinData: user.linkedinData,
          activityData: user.linkedinActivityData,
          resumeContext: {
            canonicalResume: user.resumeJson,
            extractedFacts: user.resumeJson?.candidateSnapshot || user.resumeJson?.facts || null,
            targetRole,
            coreSkills,
            years_of_experience: user.resumeJson?.years_of_experience,
            totalExperienceYears: user.resumeJson?.totalExperienceYears,
          },
          answers,
          runLlm: true,
        })

        if (freshLinkedInEval && freshLinkedInEval.dataAvailable && !freshLinkedInEval.inferredFromResume) {
          freshLinkedInEval.url = extractedLinkedinUrl
          user.linkedin_agent = freshLinkedInEval
          user.linkedinAgent = freshLinkedInEval
        } else {
          const unavailable = makeUnavailableLinkedinAgent('scrape_failed', extractedLinkedinUrl)
          user.linkedin_agent = unavailable
          user.linkedinAgent = unavailable
        }
      } catch (liErr) {
        console.warn('[AssessmentController] Non-fatal evaluateLinkedIn synthesis error with fresh resumeContext:', liErr.message)
        const unavailable = makeUnavailableLinkedinAgent('scrape_failed', extractedLinkedinUrl)
        user.linkedin_agent = unavailable
        user.linkedinAgent = unavailable
      }
    } else {
      const unavailable = makeUnavailableLinkedinAgent('scrape_failed', extractedLinkedinUrl)
      user.linkedin_agent = unavailable
      user.linkedinAgent = unavailable
    }

    user.reportUnlocked = false
    user.unlockedAt = null
    user.deliveredAt = null

    await user.save()

    await VisitorSession.updateMany(
      {
        $or: [
          { userId: user._id },
          ...(user.email ? [{ 'abandonedDraft.email': user.email }] : []),
        ],
      },
      { $set: { completed: true, userId: user._id, maxStepReached: 4 } }
    ).catch(() => {})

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
    console.error('Error in saveAnswers controller:', error)
    return res.status(400).json({ message: error.message || 'Internal server error.' })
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

  const pipelineRunId = String(userId)
  costTracker.setActiveRunId(pipelineRunId)

  if (typeof semanticProfile === 'string') {
    try {
      semanticProfile = JSON.parse(semanticProfile)
    } catch (e) {
      console.warn('Could not parse semanticProfile JSON in generateReport:', e)
    }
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
        .select('linkedinUrl linkedinData linkedinProfile answers')
        .lean()
        .catch(() => null)
      const submittedLiUrl = String(
        req.body?.linkedinUrl ??
        existingUser?.answers?.linkedin ??
        existingUser?.answers?.linkedinUrl ??
        existingUser?.answers?.['linkedin-url'] ??
        ''
      ).trim()
      const userResetFields = { reportUnlocked: false, unlockedAt: null, deliveredAt: null }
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
      const { user, aiReport } = await generateReportBundle({ userId, semanticProfile, runId: reportRunId })
      await costTracker.reconcileCandidateCosts({ userId, sessionId }).catch(() => {})
      const totalElapsed = Date.now() - reportStartTime
      console.log(`[AssessmentController] Report successfully finalized and saved to MongoDB in ${totalElapsed}ms.`)
      costTracker.printRunSummary(reportRunId)

      const rawPayload = {
        ...aiReport,
        linkedinActivityData: user?.linkedinActivityData || aiReport?.linkedin_activity_data || null,
        linkedinActivitySignals: user?.linkedinActivitySignals || aiReport?.linkedin_activity_signals || null,
      }
      const responsePayload = redactReportForTeaser(rawPayload, {
        teaserModeEnabled: Boolean(settings?.teaserModeEnabled),
        reportUnlocked: Boolean(user?.reportUnlocked),
      })
      if (settings?.teaserModeEnabled && !user?.reportUnlocked) {
        sendCandidatePreviewEmail({ user, aiReport, settings }).catch(() => {})
      }
      return res.status(200).json(responsePayload)
    } catch (error) {
      console.error('Error in generateReport controller:', error)
      const status = error.statusCode || 400
      return res.status(status).json({ message: error.message || 'Failed to generate AI report. Please try again.' })
    }
  })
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

  // Set SSE Headers
  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache, no-transform')
  res.setHeader('Connection', 'keep-alive')
  res.flushHeaders?.()

  const sendProgress = (percent, message) => {
    res.write(`data: ${JSON.stringify({ percent, message, timestamp: Date.now() })}\n\n`)
  }

  try {
    sendProgress(10, 'Initializing knowledge context & market baselines...')

    const { user, aiReport } = await generateReportBundle({
      userId,
      onProgress: ({ stage, message }) => {
        let percent = 30
        if (stage === 'preparing') percent = 20
        if (stage === 'agents_running') percent = 50
        if (stage === 'agent_resume_agent_done') percent = 70
        if (stage === 'persisting') percent = 90
        sendProgress(percent, message)
      },
    })

    sendProgress(100, 'Assessment complete! Rendering dashboard...')
    const streamedReport = {
      ...aiReport,
      linkedinActivityData: user?.linkedinActivityData || aiReport?.linkedin_activity_data || null,
      linkedinActivitySignals: user?.linkedinActivitySignals || aiReport?.linkedin_activity_signals || null,
    }
    res.write(`data: ${JSON.stringify({ complete: true, report: streamedReport })}\n\n`)
    res.end()
  } catch (err) {
    console.error('SSE Report Stream Error:', err)
    res.write(`data: ${JSON.stringify({ error: err.message || 'Generation failed' })}\n\n`)
    res.end()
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
    if (!user) {
      user = await User.findOne().sort({ createdAt: -1 }).lean()
    }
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
    const overallScore = r.career_health_score || 79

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
- Verified Skills: ${verifiedStack || 'React, AWS, Microservices, CI/CD'}
- High-Priority Missing Keywords: ${missingStack || 'TypeScript, Spring Boot, Java, Kafka'}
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
      { role: 'system', content: systemPrompt },
      { role: 'system', content: executiveDossier },
      ...cleanHistory,
      { role: 'user', content: question },
    ]

    const chatReqId = `chat_${userId || 'anon'}_${Date.now()}`

    return costTracker.runWithContext({ runId: chatReqId, userId }, async () => {
      costTracker.setActiveRunId(chatReqId, userId)

      let replyText = ''
      try {
        // Priority 1: OpenRouter Paid Tier (1.05M Context, Instant 1.5s Response)
        const response = await llmGateway.generate({
          purpose: 'assessment_report',
          task: 'report_chatbot',
          stage: 'REPORT_CHATBOT',
          reqId: chatReqId,
          preferredProvider: 'openrouter',
          model: 'google/gemini-3.5-flash-lite',
          messages: chatMessages,
          responseFormat: 'text',
          temperature: 0.3,
          maxTokens: 800,
          timeoutMs: 25000,
        })
        replyText = response?.text || ''
      } catch (openRouterErr) {
        console.warn('[ChatController] OpenRouter primary failed, trying fallback:', openRouterErr.message)
        try {
          const fallbackResponse = await llmGateway.generate({
            purpose: 'assessment_report',
            task: 'report_chatbot',
            stage: 'REPORT_CHATBOT',
            reqId: chatReqId,
            preferredProvider: 'gemini',
            model: 'gemini-3.5-flash-lite',
            messages: chatMessages,
            responseFormat: 'text',
            temperature: 0.3,
            maxTokens: 800,
            timeoutMs: 20000,
          })
          replyText = fallbackResponse?.text || ''
        } catch (geminiErr) {
          replyText = `Regarding your primary bottleneck with **${primaryBottleneck}**: to fix this immediately, update your LinkedIn Experience section to include your tenure at **${recentCompany}** (${recentRole}) matching your resume dates. This eliminates background check discrepancies.\n\nWould you like me to generate the exact description bullets to paste into your LinkedIn role?`
        }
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
  const { email } = req.body

  if (!email) {
    return res.status(400).json({ message: 'Email is required.' })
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
  const userId = req.params?.userId || req.query?.userId
  const email = req.query?.email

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

    if (!user.aiReport) {
      return res.status(404).json({
        message: 'No report found for this user.',
        isVerified: user.isVerified,
        hasAnswers: Boolean(user.answers && Object.keys(user.answers).length > 0),
      })
    }

    const settings = await getGlobalSettings().catch(() => ({ teaserModeEnabled: false }))
    const teaserModeEnabled = Boolean(settings.teaserModeEnabled)
    const reportUnlocked = Boolean(user.reportUnlocked)
    const safeReport = redactReportForTeaser(user.aiReport, { teaserModeEnabled, reportUnlocked })
    return res.status(200).json({
      ...safeReport,
      teaserModeEnabled,
      reportUnlocked,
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
    if (userId && mongoose.Types.ObjectId.isValid(userId)) {
      const user = await User.findById(userId).select('reportUnlocked').lean()
      reportUnlocked = Boolean(user?.reportUnlocked)
    }
    return res.status(200).json({
      teaserModeEnabled: Boolean(settings.teaserModeEnabled),
      reportUnlocked,
      callBookingUrl: settings.callBookingUrl || '',
      whatsappCtaNumber: settings.whatsappCtaNumber || '',
      socialLinksConfig: normalizeSocialLinksConfig(settings.socialLinksConfig),
    })
  } catch (err) {
    console.error('Error in getTeaserConfig:', err)
    return res.status(200).json({ teaserModeEnabled: false, reportUnlocked: false })
  }
}

/**
 * GET /api/report/:id
 * Public shareable report endpoint (zero extra DB storage; reads directly from User/Assessment record).
 */
export const getPublicReportById = async (req, res) => {
  const { id } = req.params
  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    return res.status(404).json({ success: false, message: 'Report not found or invalid ID.' })
  }

  try {
    const [user, settings] = await Promise.all([
      User.findById(id)
        .select('name targetRole answers aiReport reportUnlocked resumeJson')
        .lean(),
      getGlobalSettings().catch(() => ({ teaserModeEnabled: false, teaserVisiblePercent: 50 })),
    ])

    if (!user || !user.aiReport) {
      return res.status(404).json({ success: false, message: 'Report not found or expired.' })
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

    const safeAssessment = redactReportForTeaser(assessment, {
      teaserModeEnabled: teaserSettings.teaserModeEnabled,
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
  const { id } = req.params
  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    return res.status(404).json({ success: false, message: 'Report not found or invalid ID.' })
  }

  try {
    const [user, settings] = await Promise.all([
      User.findById(id)
        .select('name targetRole answers aiReport reportUnlocked resumeJson')
        .lean(),
      getGlobalSettings().catch(() => ({ teaserModeEnabled: false })),
    ])

    if (!user || !user.aiReport) {
      return res.status(404).json({ success: false, message: 'Report not found or expired.' })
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
    const reportUnlocked = Boolean(user.reportUnlocked)
    const isLocked = Boolean(teaserModeEnabled && !reportUnlocked)
    console.log(
      `[PDF-TEASER-CHECK] assessmentId=${id} teaserModeEnabled=${teaserModeEnabled} reportUnlocked=${reportUnlocked} isLocked=${isLocked}`
    )

    const safeAssessment = redactReportForTeaser(assessment, {
      teaserModeEnabled,
      reportUnlocked,
    })

    const { renderCareerReportPdfBuffer } = await import('../utils/renderCareerReportPdf.js')
    const pdfBuffer = await renderCareerReportPdfBuffer(safeAssessment)
    if (!pdfBuffer) {
      return res.status(500).json({ success: false, message: 'Failed to render PDF report.' })
    }

    const safeName = String(candidateName).trim().replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_-]/g, '') || 'Candidate'
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `attachment; filename="Career_GPS_Report_${safeName}.pdf"`)
    return res.status(200).send(pdfBuffer)
  } catch (error) {
    console.error('[getPublicReportPdfById] Error:', error)
    return res.status(500).json({ success: false, message: 'Failed to generate PDF report.' })
  }
}

export const downloadAtsResumeDocx = async (req, res) => {
  try {
    const rawUserId = req.params?.userId || req.query?.userId || req.body?.userId
    const rawEmail = req.query?.email || req.body?.email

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

    const directPayload = req.body?.reportData || req.body?.canonicalResume ? req.body : null
    if (!user && !directPayload) {
      return res.status(404).json({ message: 'User assessment not found.' })
    }

    const aiReport = user?.aiReport || directPayload?.reportData || {}
    const ra = aiReport.resume_agent || user?.resume_agent || directPayload?.resume_agent || {}
    const rawCanonical = directPayload?.canonicalResume || ra.canonicalResume || user?.resumeJson || {
      candidate_name: user?.name || directPayload?.candidateName || 'Candidate',
      target_role: user?.targetRole || user?.answers?.targetRole || directPayload?.targetRole || 'Professional',
      skills: user?.skills || [],
    }

    const canonical = JSON.parse(JSON.stringify(rawCanonical))
    canonical.target_role = cleanTargetRoleTitle('', canonical.target_role || user.targetRole || user.answers?.targetRole || 'Professional')

    // 1. Executive Summary Rewrite wiring
    const summaryRewrite =
      ra.summaryOptimization?.rewrittenSummary ||
      ra.executiveSummaryRewrite ||
      ra.dashboard?.summaryOptimization?.rewrittenSummary ||
      ra.overallReview?.summary ||
      aiReport.summaryOptimization?.rewrittenSummary ||
      aiReport.executiveSummaryRewrite ||
      null

    if (summaryRewrite) {
      canonical.summary = summaryRewrite
    } else if (!canonical.summary) {
      const roleTitle = canonical.target_role || 'Software Engineer'
      canonical.summary = `Results-driven ${roleTitle} with experience delivering scalable systems, optimized cloud-native workflows, and reliable production architectures. Proven track record of improving operational efficiency, driving cross-functional collaboration, and delivering measurable business outcomes.`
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

    // Priority: If user selected missing skills, weave ONLY them! If user selected nothing, automatically weave stranded skills from "In Skills Section Only"!
    const rawMissing = userSelectedSkills.length > 0
      ? userSelectedSkills
      : (strandedSkillsOnly.length > 0 ? strandedSkillsOnly : [
          ...(Array.isArray(ra.keywordAlignment?.missingKeywords) ? ra.keywordAlignment.missingKeywords : []),
          ...(Array.isArray(ra.keywordAlignment?.missingFromResume) ? ra.keywordAlignment.missingFromResume : []),
        ])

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

    const skillsToInject = []
    for (const kw of missingSkillsList) {
      const kwLow = kw.toLowerCase().trim()
      if (verifiedSet.has(kwLow)) {
        // Demonstrable evidence in corpus: safe to inject directly
        skillsToInject.push(kw)
      } else if (userSelectedSet.has(kwLow)) {
        // Explicitly requested by candidate: append indicator so recruiters do not flag as keyword stuffing
        skillsToInject.push(`${kw} (In-Progress)`)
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
    const bodyEdited = Array.isArray(req.body?.editedBullets)
      ? req.body.editedBullets
      : (Array.isArray(req.body?.bulletRewrites) && req.body?.hasUserEdits ? req.body.bulletRewrites : [])
    for (const eb of bodyEdited) {
      const id = eb?.bulletId
      const txt = String(eb?.rewrittenText || eb?.readyToUseRewrite || eb?.rewritten || eb?.text || '').trim()
      if (id && txt) editedOverrides.set(id, txt)
    }

    // 2.5. Prioritize applying the LLM's dynamic bulletRewrites / tailoredBullets directly into canonical experiences FIRST
    const rawDirectRewrites = [
      ...(Array.isArray(ra.bulletRewrites) ? ra.bulletRewrites : []),
      ...(Array.isArray(ra.tailoredBullets) ? ra.tailoredBullets : []),
      ...(Array.isArray(directPayload?.bulletRewrites) ? directPayload.bulletRewrites : []),
      ...(Array.isArray(directPayload?.tailoredBullets) ? directPayload.tailoredBullets : []),
      ...(Array.isArray(ra.dashboard?.bulletAudit) ? ra.dashboard.bulletAudit : []),
      ...(Array.isArray(ra.bulletAudit) ? ra.bulletAudit : []),
    ].map((rw) => {
      if (rw?.bulletId && editedOverrides.has(rw.bulletId)) {
        const edited = editedOverrides.get(rw.bulletId)
        return { ...rw, rewrittenText: edited, readyToUseRewrite: edited, rewritten: edited, rewrittenBullet: edited }
      }
      return rw
    })

    const upgradedBulletIds = new Set()
    if (rawDirectRewrites.length > 0 && Array.isArray(canonical.experiences)) {
      const rewriteMap = new Map()
      rawDirectRewrites.forEach((rw) => {
        const orig = (rw.originalBullet || rw.original || rw.originalText || rw.sourceText || '').trim().toLowerCase()
        const target = (rw.rewrittenBullet || rw.rewrite || rw.tailoredBullet || rw.text || rw.rewrittenText || '').trim()
        if (orig && target) {
          rewriteMap.set(orig, target)
          if (orig.length >= 35) {
            rewriteMap.set(orig.slice(0, 35), target)
          }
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

    // 3. Smart Single-Batch Natural Bullet Weaver & Interview Defense Integration
    const { tailoredExperiences, interviewLedger, weaveQualityGate } = await batchWeaveBulletsWithLLM({
      experiences: canonical.experiences || canonical.experience || [],
      targetSkills: missingSkillsList,
      targetRole: canonical.target_role || ra.targetRole || user?.answers?.targetRole || 'Software Engineer',
      company: canonical.experiences?.[0]?.company || 'my organization',
      timeoutMs: 15000, // 15s budget ensures LLM finishes without script fallback
    })

    if (tailoredExperiences && tailoredExperiences.length > 0) {
      canonical.experiences = tailoredExperiences
    }
    if (weaveQualityGate && (weaveQualityGate.degraded || weaveQualityGate.revertedBullets?.length > 0)) {
      console.warn('[AssessmentController] Keyword weave quality gate:', JSON.stringify(weaveQualityGate).slice(0, 500))
      if (user?.aiReport) {
        user.aiReport.weave_quality_gate = weaveQualityGate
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
    const bulletAudit = editedOverrides.size > 0
      ? baseBulletAudit.map((b) => {
          if (b?.bulletId && editedOverrides.has(b.bulletId)) {
            const edited = editedOverrides.get(b.bulletId)
            return { ...b, rewrittenText: edited, readyToUseRewrite: edited, rewritten: edited }
          }
          return b
        })
      : baseBulletAudit

    // Confirmation gate: suggested (unverified) addedMetrics must not enter a
    // send-ready DOCX unmarked. Flow: candidate does not download the ATS
    // resume directly; Aditya verifies suggested metrics / new bullets with
    // the candidate on the call, then confirms from the admin panel via
    // confirmedAddedMetrics=true / confirmedMetricBulletIds=[...], or by
    // editing the bullet (editedBullets). isNewAdded bullets are separately
    // excluded by buildAtsTailoredDocx unless confirmedNewAddedBulletIds /
    // confirmedAddedBullets confirms them. The 409 list below is the admin
    // verification list (amber/verify state), not a candidate screen.
    const confirmedMetricIds = new Set([
      ...(Array.isArray(req.body?.confirmedMetricBulletIds) ? req.body.confirmedMetricBulletIds : []),
      ...editedOverrides.keys(),
    ].map(String))
    const confirmAllMetrics = req.body?.confirmedAddedMetrics === true
    const pendingAddedMetrics = bulletAudit
      .filter((b) => Array.isArray(b?.addedMetrics) && b.addedMetrics.length > 0)
      .filter((b) => !confirmAllMetrics && !confirmedMetricIds.has(String(b.bulletId || '')))
      .map((b) => ({
        bulletId: b.bulletId || null,
        addedMetrics: b.addedMetrics,
        metricStatus: 'suggested_unverified',
        rewrittenText: b.rewrittenText || b.readyToUseRewrite || b.rewritten || '',
        original: b.original || b.originalBullet || '',
      }))
    if (pendingAddedMetrics.length > 0) {
      return res.status(409).json({
        code: 'ADDED_METRICS_CONFIRMATION_REQUIRED',
        message: 'Suggested metrics are unverified: verify each flagged bullet with the candidate on the call, then confirm from admin with confirmedMetricBulletIds (or confirmedAddedMetrics=true) or edit the bullet.',
        pendingAddedMetrics,
      })
    }
    const confirmedNewAddedIds = new Set([
      ...(Array.isArray(req.body?.confirmedNewAddedBulletIds) ? req.body.confirmedNewAddedBulletIds : []),
      ...editedOverrides.keys(),
    ].map(String))
    const confirmAllNewAdded = req.body?.confirmedAddedBullets === true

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
    const { buffer: docxBuffer, pages, mode, warnings, appliedKeywords, pendingKeywords } = await buildAtsTailoredDocx(canonical, bulletAudit, jdKeywords, {
      confirmedMetricBulletIds: confirmAllMetrics ? bulletAudit.map((b) => String(b.bulletId || '')) : [...confirmedMetricIds],
      confirmedNewAddedBulletIds: confirmAllNewAdded ? bulletAudit.filter((b) => b?.isNewAdded).map((b) => String(b.bulletId || '')) : [...confirmedNewAddedIds],
    })

    const candidateName = (
      canonical.candidate_name ||
      canonical.name ||
      user?.resumeJson?.candidate_name ||
      user?.name ||
      directPayload?.candidateName ||
      ra.candidateName ||
      'Candidate'
    ).replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '_') || 'Candidate'

    const filename = `${candidateName}_Tailored_ATS_Resume.docx`

    if (user) {
      if (!user.aiReport) user.aiReport = {}
      user.aiReport.interview_ledger = interviewLedger
      if (user.resume_agent) user.resume_agent.interviewLedger = interviewLedger
      if (!user.assessmentReport) user.assessmentReport = {}
      if (!user.assessmentReport.resume_agent) user.assessmentReport.resume_agent = {}
      user.assessmentReport.resume_agent.interviewLedger = interviewLedger
      user.assessmentReport.resume_agent.canonicalResume = canonical
      user.resumeJson = canonical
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
    res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition, X-Resume-Pages, X-Resume-Fit-Mode, X-Interview-Ledger-Count, X-Interview-Ledger, X-Tailored-Experiences')
    res.setHeader('X-Interview-Ledger-Count', String(interviewLedger?.length || 0))
    res.setHeader('X-Interview-Ledger', Buffer.from(JSON.stringify(interviewLedger || [])).toString('base64'))
    res.setHeader('X-Tailored-Experiences', Buffer.from(JSON.stringify(tailoredExperiences || [])).toString('base64'))
    res.setHeader('X-Resume-Pages', String(pages))
    res.setHeader('X-Resume-Fit-Mode', mode || 'measured')
    res.setHeader('Content-Length', docxBuffer.length)
    return res.end(docxBuffer)
  } catch (err) {
    console.error('Error generating ATS docx resume:', err)
    return res.status(500).json({ message: 'Failed to generate tailored Word document.', error: err.message })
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
    const targetRole = String(req.body?.targetRole || '').trim()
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

    const prefetchRes = await ensurePriorityMarketBucket({
      roleTitle: targetRole,
      experienceYears: rawExp,
      userAnswerYoe,
      canonicalResume: req.body?.resumeJson || req.body?.canonicalResume || (totalExpYears > 0 ? { totalExperienceYears: totalExpYears } : null),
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




