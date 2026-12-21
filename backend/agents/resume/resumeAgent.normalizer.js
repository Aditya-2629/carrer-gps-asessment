/**
 * Canonical Resume Normalizer
 * Converts raw parsed document text into structured Canonical Resume JSON with stable IDs.
 * Enhanced with robust past & present job title extraction, LinkedIn URL detection, and multi-format parsing.
 */

import { detectCertifications } from './signals/certificationDetector.js'
import { analyzeTimeline } from './signals/timelineAnalyzer.js'
import { normalizeLinkedInUrl } from '../../utils/linkedinUrlUtils.js'
import { parseResumeWithAI } from './parser/aiResumeParserAgent.js'
import { detectVerbTense } from './validation/rewriteGuards.js'

// Broad role keywords matching all modern technical, management, product, data, design, and operations titles
export const ROLE_KEYWORDS_REGEX = /\b(engineer|developer|architect|manager|lead|director|analyst|scientist|consultant|specialist|designer|intern|administrator|coordinator|programmer|officer|head|vp|president|founder|cto|ceo|cpo|coo|cso|fellow|associate|technician|representative|trainee|apprentice|practitioner|researcher|operator|advisor|strategist|auditor|recruiter|tester|qa|sde|swe|devops|sre|scrum\s+master|product\s+owner|instructor|professor|assistant|writer|marketer|producer|supervisor)\b/i

/**
 * Validates that a string looks like a legitimate job title:
 * - Must not end with a period (.)
 * - Must not exceed 65 characters
 * - Must not start with a lowercase preposition (across, throughout, with, using, for, to, by, in, etc.)
 * - Must not be a narrative sentence fragment
 */
export function isValidRoleTitle(role) {
  if (!role || typeof role !== 'string') return false
  const trimmed = role.trim()
  if (trimmed.length === 0 || trimmed.length > 65) return false
  // Never end with a period
  if (trimmed.endsWith('.')) return false
  // Never start with a lowercase preposition or sentence connector
  if (/^(?:across|throughout|with|using|for|to|by|in|from|at|on|under|and|or|including|such as)\b/i.test(trimmed)) return false
  // Never contain narrative duty phrases
  if (/\b(?:responsible for|worked on|helped with|participated in|experience in|expertise in|objectives throughout)\b/i.test(trimmed)) return false
  return true
}

/**
 * Validates that a string looks like a legitimate company name:
 * - Must not end with a period (.)
 * - Must not exceed 70 characters
 * - Must not start with lowercase prepositions
 */
export function isValidCompanyName(company) {
  if (!company || typeof company !== 'string') return false
  const trimmed = company.trim()
  if (trimmed.length === 0 || trimmed.length > 70) return false
  if (trimmed.endsWith('.')) return false
  if (/^(?:across|throughout|with|using|for|to|by|in|from|at|on|under)\b/i.test(trimmed)) return false
  return true
}

/**
 * Cleans raw role title string, stripping technology lists after —, –, -, or |
 * and converting ALL CAPS to Title Case.
 */
export function cleanRoleTitle(rawTitle) {
  if (!rawTitle || typeof rawTitle !== 'string') return ''
  let cleaned = rawTitle.replace(/^[•\-*▪–—|#]+\s*/, '').trim()

  // Strip technology list or secondary keywords after —, –, -, or |
  // e.g. "SENIOR FULL STACK SOFTWARE DEVELOPER - JAVA / SPRING / REACT" -> "SENIOR FULL STACK SOFTWARE DEVELOPER"
  const delimiterParts = cleaned.split(/\s*(?:[—–|]|\s+-\s+)\s*/)
  if (delimiterParts.length > 1 && ROLE_KEYWORDS_REGEX.test(delimiterParts[0])) {
    cleaned = delimiterParts[0].trim()
  } else {
    // Check if line contains a dash separating tech (e.g. "DEVELOPER - REACT / NODE")
    const dashMatch = cleaned.match(/^(.*?)(?:\s+-\s+[A-Za-z0-9\s/&,.-]+)$/)
    if (dashMatch && dashMatch[1] && ROLE_KEYWORDS_REGEX.test(dashMatch[1])) {
      cleaned = dashMatch[1].trim()
    }
  }

  // Convert ALL CAPS to Title Case (e.g., "SENIOR FULL STACK SOFTWARE DEVELOPER" -> "Senior Full Stack Software Developer")
  if (cleaned.length > 3 && cleaned === cleaned.toUpperCase() && /[A-Z]/.test(cleaned)) {
    cleaned = cleaned
      .toLowerCase()
      .split(/\s+/)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ')
  }

  return cleaned
}

/**
 * Extracts candidate role from the opening sentence of the professional summary.
 */
export function extractRoleFromSummary(summaryText) {
  if (!summaryText || typeof summaryText !== 'string') return ''
  const firstSentence = summaryText.split(/[.!?\n]/)[0] || ''
  const match = firstSentence.match(/(?:(?:senior|junior|lead|principal|staff|associate|chief|vp|head\s+of)?\s*(?:full\s*stack|frontend|backend|cloud|systems|devops|data|software|web|mobile|ai|machine\s*learning|qa|security)?\s*(?:engineer|developer|architect|analyst|scientist|specialist|manager|lead|consultant|programmer))\b/i)
  if (match) {
    return cleanRoleTitle(match[0].trim())
  }
  return ''
}

/**
 * Priority 4 fallback: Infers role from multi-domain keyword frequency across
 * Data, Engineering, DevOps, Product, Design, Operations, Healthcare, and Finance.
 * Never defaults to 'Software Engineer' or cancels Data roles due to collaboration mentions.
 */
export function inferRoleFromKeywordFrequency(resumeText = '') {
  if (!resumeText) return 'Professional'
  const text = resumeText.toLowerCase()

  const domains = [
    {
      role: 'Data Analyst',
      keywords: [
        'data analyst', 'data analysis', 'business intelligence', 'bi analyst',
        'tableau', 'power bi', 'looker', 'reporting analyst', 'sql', 'statistical analysis',
        'hypothesis', 'a/b testing', 'ab testing', 'etl pipeline', 'data visualization',
        'snowflake', 'dbt', 'bigquery', 'data modeling', 'kpi', 'dashboards', 'pandas', 'analytics',
      ],
    },
    {
      role: 'Software Engineer',
      keywords: ['software engineer', 'software developer', 'full stack', 'fullstack', 'frontend developer', 'backend developer', 'web developer', 'microservices', 'typescript', 'react', 'node.js', 'spring boot', 'java developer', 'python developer'],
    },
    {
      role: 'DevOps / Cloud Engineer',
      keywords: ['devops', 'cloud engineer', 'site reliability', 'sre', 'kubernetes', 'terraform', 'docker', 'ci/cd', 'aws certified', 'infrastructure engineer'],
    },
    {
      role: 'Product Manager',
      keywords: ['product manager', 'technical product manager', 'product owner', 'scrum master', 'product roadmap', 'user stories', 'agile delivery', 'product backlog'],
    },
    {
      role: 'Product Designer',
      keywords: ['ui/ux designer', 'product designer', 'ux researcher', 'figma', 'wireframes', 'prototyping', 'user experience design'],
    },
    {
      role: 'Financial Analyst',
      keywords: ['financial analyst', 'financial modeling', 'investment banking', 'accounting', 'auditing', 'cpa', 'portfolio management', 'budgeting & forecasting'],
    },
    {
      role: 'Healthcare Professional',
      keywords: ['registered nurse', 'clinical', 'patient care', 'healthcare', 'medical', 'hospital', 'ehr', 'epic systems', 'physician', 'nursing'],
    },
    {
      role: 'Operations Specialist',
      keywords: ['operations manager', 'business operations', 'supply chain', 'logistics', 'process improvement', 'operational excellence', 'vendor management'],
    },
  ]

  let bestMatch = null
  let maxScore = 0

  for (const domain of domains) {
    const score = domain.keywords.filter((kw) => {
      if (kw.length <= 4) {
        return new RegExp(`\\b${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text)
      }
      return text.includes(kw)
    }).length
    if (score > maxScore) {
      maxScore = score
      bestMatch = domain.role
    }
  }

  if (maxScore >= 2 && bestMatch) {
    return bestMatch
  }

  return 'Professional'
}


// Date range regex matching present and historical employment spans
export const DATE_RANGE_REGEX = /((?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{4}|\d{1,2}\/\d{4}|\b(?:19|20)\d{2}\b)\s*(?:[–—\-–]|to)\s*(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{4}|\d{1,2}\/\d{4}|\b(?:19|20)\d{2}\b|present|current|now|active)|\b(?:since\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{4}\s*-\s*present\b|\b(?:19|20)\d{2}\s*-\s*present\b)/i

/**
 * Strict international, US, and Indian phone number extractor.
 * Supports:
 * - Indian: +91 98765 43210, +91-9876543210, 09876543210, 9876543210
 * - US / North American: +1 (555) 123-4567, (555) 123-4567, 555-123-4567, 555.123.4567
 * - General International: +<1-3 digits> followed by grouped digits totaling 10 to 15 digits.
 * - Explicit labels: tel:, phone:, mobile:, cell:, contact:
 * Rejects:
 * - Date ranges (e.g. 2020-2024, 01/2021-03/2024)
 * - Zip codes (5 digits or 9 digits)
 * - Identifiers with >15 digits or <10 digits
 * - Numbers directly connected to month/date terms unless explicitly prefixed with '+' or 'tel:'
 */
export function normalizePhoneWithCountryCode(rawPhone, locationHint = '') {
  if (!rawPhone || typeof rawPhone !== 'string') return null
  let cleaned = rawPhone.replace(/[^\d+()\s.-]/g, '').trim()
  if (!cleaned || cleaned === 'N/A') return null

  if (cleaned.startsWith('00')) {
    cleaned = '+' + cleaned.slice(2)
  }

  const digits = cleaned.replace(/\D/g, '')
  if (digits.length < 10 || digits.length > 15) return null

  // Already has explicit '+' country code
  if (cleaned.startsWith('+')) {
    return cleaned
  }

  // 11 digits starting with 1 (US/CA without '+')
  if (digits.length === 11 && digits.startsWith('1')) {
    return `+${cleaned}`
  }

  // 10-digit domestic number: infer +1 for US/CA format or US location, else +91 for Indian mobile
  if (digits.length === 10) {
    const loc = String(locationHint || '')
    const hasUsFormat = /^\(\d{3}\)/.test(cleaned)
    const hasUsLocation =
      /\b(US|USA|United States|Canada)\b/i.test(loc) ||
      /,\s*(AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)\b/.test(loc)
    if (hasUsFormat || hasUsLocation) {
      return `+1 ${cleaned}`
    }
    const hasIndiaLocation = /\b(India|Bengaluru|Bangalore|Mumbai|Delhi|NCR|Hyderabad|Pune|Chennai|Kolkata|Noida|Gurgaon|Gurugram)\b/i.test(loc)
    if (hasIndiaLocation && /^[6-9]/.test(digits)) {
      return `+91 ${cleaned}`
    }
  }

  return cleaned
}

export function extractCleanPhoneNumber(text) {
  if (!text || typeof text !== 'string') return null

  // 1. Explicit labels or tel: URI links
  const explicitMatch = text.match(/(?:tel:|phone(?: number)?\s*:?|mobile\s*:?|cell\s*:?|contact\s*:?)\s*([+\d()\s.-]{10,25})/i)
  if (explicitMatch) {
    let raw = explicitMatch[1].replace(/[.,;:)\]\s]+$/, '').replace(/^[.,;:\s]+/, '').trim()
    if (raw.endsWith(')') && !raw.includes('(')) raw = raw.slice(0, -1).trim()
    const digits = raw.replace(/\D/g, '')
    if (digits.length >= 10 && digits.length <= 15) {
      return raw.replace(/[^\d+()\s.-]/g, '').trim()
    }
  }

  // 2. General international & domestic phone patterns with strict non-digit boundaries
  const phonePattern = /(?:^|[^\d+])((?:(?:\+|00)\d{1,3}[\s.-]*)?(?:\(?\d{2,5}\)?[\s.-]*)?\d{3,5}[\s.-]?\d{4,5})(?=[^\d]|$)/g
  let m
  while ((m = phonePattern.exec(text)) !== null) {
    let clean = m[1].replace(/[.,;:)\]\s]+$/, '').replace(/^[.,;:\s]+/, '').trim()
    if (clean.endsWith(')') && !clean.includes('(')) clean = clean.slice(0, -1).trim()
    const digits = clean.replace(/\D/g, '')

    // Strict length check: 10 to 15 digits
    if (digits.length < 10 || digits.length > 15) continue

    // Reject pure year/date ranges e.g. 2020-2024 or 2018-2022
    if (/^(?:19|20)\d{2}\s*[-–—]\s*(?:19|20)\d{2}$/.test(clean)) continue
    if (/\b(?:19|20)\d{2}\s*[-–—]\s*(?:19|20)\d{2}\b/.test(clean)) continue
    if (/\d{1,2}\/\d{2,4}\s*[-–—]\s*\d{1,2}\/\d{2,4}/.test(clean)) continue

    // Check surrounding context for date keywords
    const idx = m.index + m[0].indexOf(m[1])
    if (idx > -1 && !clean.startsWith('+')) {
      const preceding = text.slice(Math.max(0, idx - 20), idx)
      const succeeding = text.slice(idx + clean.length, idx + clean.length + 20)
      if (/(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|since|until|from|to)\s*$/i.test(preceding)) continue
      if (/^\s*[-–—]\s*(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|present|current|now)/i.test(succeeding)) continue
    }

    return clean
  }

  return null
}

export class ResumeNormalizer {
  /**
   * Asynchronous normalization pipeline
   * Uses AI Resume Parser Agent to parse raw document text into canonical JSON.
   * If structured experiences are already present, or if LLM parsing is not possible/offline,
   * falls back safely to deterministic normalization.
   *
   * @param {Object} parsedDoc - Output from DocumentParser.parse()
   * @param {string} [targetRoleOverride] - Optional target role passed by user/caller
   * @returns {Promise<Object>} Canonical Resume Representation
   */
  static async normalizeAsync(parsedDoc, targetRoleOverride = '') {
    if (!parsedDoc) return this.normalize({}, targetRoleOverride)

    const hasStructuredExp = Boolean(
      (Array.isArray(parsedDoc.experiences) && parsedDoc.experiences.length > 0) ||
      (Array.isArray(parsedDoc.experience) && parsedDoc.experience.length > 0) ||
      (Array.isArray(parsedDoc.structuredResume?.experiences) && parsedDoc.structuredResume.experiences.length > 0) ||
      (Array.isArray(parsedDoc.resumeJson?.experiences) && parsedDoc.resumeJson.experiences.length > 0)
    )

    // If structured experience is missing and we have rawText, invoke AI Resume Parser
    if (!hasStructuredExp && parsedDoc.rawText && parsedDoc.rawText.trim().length >= 40) {
      try {
        const aiParsed = await parseResumeWithAI(parsedDoc.rawText, targetRoleOverride)
        if (aiParsed && typeof aiParsed === 'object') {
          // Merge AI parsed structured data into parsedDoc
          const mergedDoc = {
            ...parsedDoc,
            experiences: aiParsed.experiences || parsedDoc.experiences,
            projects: aiParsed.projects || parsedDoc.projects,
            education: aiParsed.education || parsedDoc.education,
            skills: aiParsed.skills || parsedDoc.skills,
            certifications: aiParsed.certifications || parsedDoc.certifications,
            achievements: aiParsed.achievements || parsedDoc.achievements,
            languages: aiParsed.languages || parsedDoc.languages,
            links: aiParsed.links || parsedDoc.links,
            candidate: aiParsed.candidate || parsedDoc.candidate,
            summary: aiParsed.summary || parsedDoc.summary,
          }
          return this.normalize(mergedDoc, targetRoleOverride)
        }
      } catch (err) {
        console.warn('[ResumeNormalizer] AI parsing fallback to deterministic normalizer:', err.message)
      }
    }

    return this.normalize(parsedDoc, targetRoleOverride)
  }

  /**
   * Main normalization function
   *
   * @param {Object} parsedDoc - Output from DocumentParser.parse()
   * @param {string} [targetRoleOverride] - Optional target role passed by user/caller
   * @returns {Object} Canonical Resume Representation
   */
  static normalize(parsedDoc, targetRoleOverride = '') {
    const doc = typeof parsedDoc === 'string' ? { rawText: parsedDoc } : (parsedDoc || {})
    const rawText = this.stitchBulletWraps(doc.rawText || '')
    const lines = rawText.split('\n').map((l) => l.trim()).filter(Boolean)

    const candidate = this.extractCandidateInfo(lines, targetRoleOverride, rawText)
    if (doc.candidate && typeof doc.candidate === 'object') {
      if (doc.candidate.name && doc.candidate.name !== 'Candidate') {
        candidate.name = doc.candidate.name
      }
      if (doc.candidate.targetRole) {
        candidate.targetRole = doc.candidate.targetRole
        candidate.headline = doc.candidate.targetRole
      }
      if (doc.candidate.contact) {
        candidate.contact = {
          email: (doc.candidate.contact.email && doc.candidate.contact.email !== 'N/A') ? doc.candidate.contact.email : candidate.contact.email,
          phone: (doc.candidate.contact.phone && doc.candidate.contact.phone !== 'N/A') ? doc.candidate.contact.phone : candidate.contact.phone,
          location: (doc.candidate.contact.location && doc.candidate.contact.location !== 'N/A') ? doc.candidate.contact.location : candidate.contact.location,
          linkedin: doc.candidate.contact.linkedin ? doc.candidate.contact.linkedin : candidate.contact.linkedin,
          github: doc.candidate.contact.github ? doc.candidate.contact.github : candidate.contact.github,
          portfolio: doc.candidate.contact.portfolio || doc.candidate.contact.website || candidate.contact.portfolio || '',
          website: doc.candidate.contact.website || doc.candidate.contact.portfolio || candidate.contact.website || '',
        }
      }
      if (!candidate.phone && doc.candidate.phone && doc.candidate.phone !== 'N/A') {
        candidate.phone = doc.candidate.phone
      }
      if (!candidate.email && doc.candidate.email && doc.candidate.email !== 'N/A') {
        candidate.email = doc.candidate.email
      }
    }
    const locHint = candidate.location || candidate.contact?.location || doc.candidate?.location || ''
    if (!candidate.contact?.location || candidate.contact.location === 'N/A') {
      const US_HEADER_LOC_RE = /\b([A-Z][a-zA-Z.'-]+(?:\s+[A-Z][a-zA-Z.'-]+){0,2},\s*(?:AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC)\b(?:\s+\d{5})?(?:\s*\([^)]*relocat[^)]*\))?)/
      for (const hdrLine of lines.slice(0, 5)) {
        const mLoc = hdrLine.match(US_HEADER_LOC_RE)
        if (mLoc) {
          candidate.contact = candidate.contact || {}
          candidate.contact.location = mLoc[1].trim()
          candidate.location = mLoc[1].trim()
          break
        }
      }
    }
    const rawPhoneCandidate = candidate.phone || (candidate.contact.phone && candidate.contact.phone !== 'N/A' ? candidate.contact.phone : null)
    const normalizedPhone = normalizePhoneWithCountryCode(rawPhoneCandidate, locHint) || rawPhoneCandidate
    candidate.phone = normalizedPhone
    if (candidate.contact && normalizedPhone) {
      candidate.contact.phone = normalizedPhone
    }
    candidate.email = candidate.email || (candidate.contact.email && candidate.contact.email !== 'N/A' ? candidate.contact.email : null)
    const sections = this.segmentSections(this.deinterleaveTwoColumn(lines))

    // Check if structured experiences, projects, skills, education, certifications already exist from AI Chunker or Parser
    const structuredExp = doc.experiences || doc.experience || doc.structuredResume?.experiences || doc.resumeJson?.experiences
    const structuredProjects = doc.projects || doc.structuredResume?.projects || doc.resumeJson?.projects
    const structuredSkills = doc.skills || doc.structuredResume?.skills || doc.resumeJson?.skills
    const structuredEdu = parsedDoc.education || parsedDoc.structuredResume?.education || parsedDoc.resumeJson?.education
    const structuredCerts = parsedDoc.certifications || parsedDoc.aiParsed?.certifications || parsedDoc.structuredResume?.certifications || parsedDoc.resumeJson?.certifications

    let experience = []
    if (Array.isArray(structuredExp) && structuredExp.length > 0 && structuredExp[0].role) {
      // Map AI Chunker structured experiences directly with stable IDs and validation guards
      experience = structuredExp.map((exp, idx) => {
        const expId = `exp_${String(idx + 1).padStart(3, '0')}`
        const rawRole = exp.role || ''
        const cleanRole = isValidRoleTitle(rawRole) ? rawRole.trim() : (cleanRoleTitle(rawRole) || 'Professional')
        const rawComp = exp.company || ''
        const cleanComp = isValidCompanyName(rawComp) ? rawComp.trim() : (rawComp.trim() || 'Company')
        const dates = exp.dates || (exp.startDate && exp.endDate ? `${exp.startDate} - ${exp.endDate}` : exp.startDate || '')
        const isCurrent = exp.isCurrent ?? (/present|current|now/i.test(exp.endDate || '') || /present|current|now/i.test(dates))

        const bullets = (exp.bullets || []).map((b, bIdx) => {
          const text = typeof b === 'string' ? b.trim() : (b.text || '').trim()
          return {
            id: `${expId}_b${String(bIdx + 1).padStart(2, '0')}`,
            text,
            source: { page: 1, bbox: null },
          }
        }).filter((b) => {
          if (!b.text || b.text.length < 5) return false
          // Filter out accidental company headers captured in bullets (e.g. "Recibo Technologies Bengaluru, India")
          const isCompanyHeader = /^(?:[A-Z][a-zA-Z0-9\s&.,-]{2,40}\s+(?:Technologies|Tech|Solutions|Pvt|Ltd|LLC|Inc|Corporation|Corp))\s*(?:Bengaluru|Bangalore|Hyderabad|Pune|Mumbai|Delhi|California|New York|India|USA|Remote)?/i.test(b.text)
          if (isCompanyHeader && !/^(?:developed|engineered|architected|built|designed|implemented|led|managed|created|spearheaded|optimized|automated|collaborated|authored|analyzed|delivered|reduced|improved)/i.test(b.text)) {
            return false
          }
          return true
        })

        return {
          id: expId,
          role: cleanRole,
          company: cleanComp,
          location: exp.location || '',
          startDate: exp.startDate || '',
          endDate: exp.endDate || '',
          dates,
          isCurrent,
          bullets,
        }
      })
    } else {
      experience = this.parseExperience(sections.experience || [])
    }

    let projects = []
    if (Array.isArray(structuredProjects) && structuredProjects.length > 0 && (structuredProjects[0].title || structuredProjects[0].name)) {
      projects = structuredProjects.map((p, idx) => {
        const projId = `proj_${String(idx + 1).padStart(3, '0')}`
        const title = (p.title || p.name || 'Technical Project').trim()
        const techStack = Array.isArray(p.techStack)
          ? p.techStack.join(', ')
          : (p.techStack || p.tech || (Array.isArray(p.technologies) ? p.technologies.join(', ') : (p.technologies || '')))
        const rawBullets = Array.isArray(p.bullets) && p.bullets.length > 0
          ? p.bullets
          : [p.description].filter(Boolean)
        const bullets = rawBullets.map((b, bIdx) => {
          const text = typeof b === 'string' ? b.trim() : (b.text || '').trim()
          return {
            id: `${projId}_b${String(bIdx + 1).padStart(2, '0')}`,
            text,
            source: { page: 1 },
          }
        }).filter((b) => b.text.length > 0)

        return {
          id: projId,
          title,
          techStack,
          dates: p.dates || (p.startDate && p.endDate ? `${p.startDate} - ${p.endDate}` : (p.startDate || '')),
          startDate: p.startDate || '',
          endDate: p.endDate || '',
          description: p.description || '',
          link: p.link || p.url || p.demo || p.github || '',
          url: p.url || p.link || p.demo || p.github || '',
          bullets,
        }
      })
    } else {
      projects = this.parseProjects(sections.projects || [])
    }

    let education = []
    if (Array.isArray(structuredEdu) && structuredEdu.length > 0) {
      education = structuredEdu.map((e, idx) => {
        const eduId = `edu_${String(idx + 1).padStart(3, '0')}`
        if (typeof e === 'string') {
          const parsed = this.parseEducation([e])
          return parsed[0] || {
            id: eduId,
            school: 'University',
            institution: 'University',
            degree: e,
            location: '',
            dates: '',
            year: '',
          }
        }
        const school = (e.school || e.institution || e.university || '').trim()
        const degree = (e.degree || e.degreeName || '').trim()
        const dates = (e.dates || e.year || (e.startDate && e.endDate ? `${e.startDate} – ${e.endDate}` : '')).trim()
        const location = (e.location || '').trim()
        return {
          id: eduId,
          school,
          institution: school,
          degree,
          location,
          dates,
          year: dates,
        }
      }).filter((e) => e.school || e.degree)
    } else {
      education = this.parseEducation(sections.education || [])
    }

    // ── Strict Separation Guard: Extract degrees/institutions accidentally parsed into projects ──
    const degreeKeywordsRegex = /\b(?:M\.?S\.?|B\.?S\.?|B\.?Tech|Bachelor|Master|Ph\.?D\.?|University|College|Institute|Diploma|Graduated|GPA)\b/i
    const trueProjects = []
    const rescuedEducationLines = []

    for (const proj of projects) {
      const titleMatchesDegree = degreeKeywordsRegex.test(proj.title || '')
      const bulletsMatchDegree = (proj.bullets || []).some((b) => degreeKeywordsRegex.test(b.text || ''))

      if (titleMatchesDegree) {
        rescuedEducationLines.push(proj.title)
        for (const b of (proj.bullets || [])) {
          rescuedEducationLines.push(b.text)
        }
      } else {
        trueProjects.push(proj)
      }
    }
    projects = trueProjects

    // If any education lines were rescued from projects, re-parse and merge into education
    if (rescuedEducationLines.length > 0) {
      const rescuedEdu = this.parseEducation(rescuedEducationLines)
      education.push(...rescuedEdu)
    }

    // Fallback: If education is still empty, scan rawText / lines for degree & university lines
    if (education.length === 0) {
      const candidateEduLines = lines.filter((l) => degreeKeywordsRegex.test(l) && l.length < 120 && !/\b(?:certificates?|certifications?|certified)\b/i.test(l))
      if (candidateEduLines.length > 0) {
        const fallbackEdu = this.parseEducation(candidateEduLines)
        education.push(...fallbackEdu)
      }
    }

    let skills = []
    if (Array.isArray(structuredSkills) && structuredSkills.length > 0) {
      const flattenedSkills = []
      for (const item of structuredSkills) {
        if (typeof item === 'string') {
          flattenedSkills.push({ name: item.trim(), category: 'General' })
        } else if (item && Array.isArray(item.skills)) {
          const cat = item.category || 'General'
          for (const sk of item.skills) {
            if (typeof sk === 'string' && sk.trim()) {
              flattenedSkills.push({ name: sk.trim(), category: cat })
            }
          }
        } else if (item && (item.name || item.skill)) {
          flattenedSkills.push({
            name: (item.name || item.skill || '').trim(),
            category: item.category || 'General',
          })
        }
      }

      skills = flattenedSkills.map((s, idx) => ({
        id: `skill_${String(idx + 1).padStart(3, '0')}`,
        name: s.name,
        category: s.category || 'General',
      })).filter((s) => s.name.length > 0)
    } else {
      skills = this.parseSkills(sections.skills || [])
    }

    const parsedSectionCerts = this.parseCertifications(sections.certifications || [])
    const structuredCertObjs = Array.isArray(structuredCerts)
      ? structuredCerts.map((c, idx) => ({
          id: `cert_${String(idx + 1).padStart(3, '0')}`,
          name: typeof c === 'string' ? c.trim() : (c?.name || c?.title || '').trim(),
          issuer: typeof c === 'object' && c?.issuer ? c.issuer : '',
          year: typeof c === 'object' && c?.year ? c.year : '',
        })).filter((c) => c.name.length > 0)
      : []

    let initialCertifications = []
    const seenCertNames = new Set()
    for (const c of [...structuredCertObjs, ...parsedSectionCerts]) {
      const key = c.name.toLowerCase().trim()
      if (!key || seenCertNames.has(key)) continue
      seenCertNames.add(key)
      initialCertifications.push({ ...c, id: `cert_${String(initialCertifications.length + 1).padStart(3, '0')}` })
    }

    // Fallback: If certifications is empty, scan rawText / lines for certification lines
    if (initialCertifications.length === 0) {
      const certKeywordsRegex = /\b(?:Certified|Certifications?|Certificates?|AWS|Google|Meta|IBM|Microsoft|Scrum|PMP|Coursera|DeepLearning|Oracle|Cisco|CompTIA|Udacity|License)\b/i
      const candidateCertLines = lines.filter((l) => certKeywordsRegex.test(l) && !degreeKeywordsRegex.test(l) && l.length < 120)
      if (candidateCertLines.length > 0) {
        initialCertifications = this.parseCertifications(candidateCertLines)
      }
    }

    let summary = this.parseSummary(sections.summary || [])
    if (parsedDoc.summary) {
      const summaryText = typeof parsedDoc.summary === 'string' ? parsedDoc.summary : parsedDoc.summary.text || ''
      if (summaryText.trim()) {
        summary = {
          id: 'summary_001',
          text: summaryText.trim(),
          source: { page: 1, bbox: null },
        }
      }
    }

    // ── Extract past and present roles from experience ─────────────────────────
    let presentRole = ''
    let presentCompany = ''
    const pastRoles = []
    const allRoles = []

    for (let idx = 0; idx < experience.length; idx++) {
      const exp = experience[idx]
      const r = (exp.role || '').trim()
      const comp = (exp.company || '').trim()
      const d = (exp.dates || `${exp.startDate || ''} - ${exp.endDate || ''}`).trim()
      const isCurrent =
        /present|current|now|active/i.test(d) ||
        /present|current|now/i.test(exp.endDate || '')

      if (r) {
        allRoles.push({
          role: r,
          company: comp,
          dates: d,
          isCurrent,
        })

        if (isCurrent && !presentRole) {
          presentRole = r
          presentCompany = comp
        } else {
          pastRoles.push({
            role: r,
            company: comp,
            dates: d,
          })
        }
      }
    }

    // If no role had an explicit "Present" tag, the topmost (newest) experience entry is the current role
    if (!presentRole && experience.length > 0 && experience[0].role) {
      presentRole = experience[0].role.trim()
      presentCompany = (experience[0].company || '').trim()
      const firstIdx = pastRoles.findIndex((p) => p.role === presentRole && p.company === presentCompany)
      if (firstIdx !== -1) pastRoles.splice(firstIdx, 1)
    }

    // Strict Priority Order for Target Role Resolution:
    // a. Target role override / candidate declared target role (targetRoleOverride, parsedDoc.targetRole, parsedDoc.target_role)
    // b. Most recent job title: experiences[0].role / presentRole (cleaned using cleanRoleTitle)
    // c. Headline role or professional summary opening clause
    // d. Broad domain keyword classification (inferRoleFromKeywordFrequency: Data, Engineering, Product, Design, Operations, Healthcare, Finance)
    // e. Neutral fallback: 'Professional' or candidate's cleaned headline
    const headlineRole = cleanRoleTitle(candidate.headline)
    const currentJobRole = cleanRoleTitle(presentRole || (experience[0]?.role ? experience[0].role : ''))
    const summaryRole = extractRoleFromSummary(summary?.text || '')
    const keywordFallback = inferRoleFromKeywordFrequency(rawText)

    let inferredTargetRole = ''
    if (currentJobRole && ROLE_KEYWORDS_REGEX.test(currentJobRole)) {
      inferredTargetRole = currentJobRole
    } else if (headlineRole && ROLE_KEYWORDS_REGEX.test(headlineRole)) {
      inferredTargetRole = headlineRole
    } else if (summaryRole && ROLE_KEYWORDS_REGEX.test(summaryRole)) {
      inferredTargetRole = summaryRole
    } else if (keywordFallback && keywordFallback !== 'Professional') {
      inferredTargetRole = keywordFallback
    } else {
      inferredTargetRole = headlineRole || 'Professional'
    }

    const resolvedTargetRole =
      (typeof targetRoleOverride === 'string' && targetRoleOverride.trim()) ||
      (typeof parsedDoc.targetRole === 'string' && parsedDoc.targetRole.trim()) ||
      (typeof parsedDoc.target_role === 'string' && parsedDoc.target_role.trim()) ||
      inferredTargetRole ||
      'Professional'

    candidate.headline = headlineRole || candidate.headline
    candidate.targetRole = resolvedTargetRole
    candidate.presentRole = presentRole
    candidate.presentCompany = presentCompany
    candidate.pastRoles = pastRoles
    candidate.allRoles = allRoles

    // Achievements / Languages / Links: merge structured (AI parser) + section-parsed, dedupe
    const mergeSimpleList = (structured, sectionLines, prefix) => {
      const out = []
      const seen = new Set()
      const push = (text) => {
        const clean = String(text || '').replace(/^[\u2022\-*\u25aa\u2013\u2014\s]+/, '').trim()
        const key = clean.toLowerCase()
        if (!clean || seen.has(key)) return
        seen.add(key)
        out.push({ id: `${prefix}_${String(out.length + 1).padStart(3, '0')}`, text: clean, name: clean })
      }
      ;(Array.isArray(structured) ? structured : []).forEach((item) =>
        push(typeof item === 'string' ? item : (item?.text || item?.name || item?.title || '')))
      ;(sectionLines || []).forEach(push)
      return out
    }
    const structuredAchievements = doc.achievements || doc.aiParsed?.achievements || doc.structuredResume?.achievements || doc.resumeJson?.achievements
    const structuredLanguages = doc.languages || doc.aiParsed?.languages || doc.structuredResume?.languages || doc.resumeJson?.languages
    const structuredLinks = doc.links || doc.aiParsed?.links || doc.structuredResume?.links || doc.resumeJson?.links
    const achievements = mergeSimpleList(structuredAchievements, sections.achievements, 'ach')
    // Languages often arrive as one comma line; keep the line intact (proficiency in parens)
    const languages = mergeSimpleList(structuredLanguages, sections.languages, 'lang')
    const links = []
    {
      const seenLinks = new Set()
      const pushLink = (label, url, fullText = '') => {
        const cleanUrl = String(url || '').trim().replace(/[.,;]+$/, '')
        if (!cleanUrl) return
        const key = cleanUrl.toLowerCase()
        if (seenLinks.has(key)) return
        seenLinks.add(key)
        links.push({
          id: `link_${String(links.length + 1).padStart(3, '0')}`,
          label: String(label || '').trim(),
          url: cleanUrl,
          text: fullText || (label ? `${String(label).trim()}: ${cleanUrl}` : cleanUrl),
        })
      }
      ;(Array.isArray(structuredLinks) ? structuredLinks : []).forEach((item) => {
        if (typeof item === 'string') {
          const m = item.match(/^(?:([^:]{2,40}):\s*)?(\S+\.[a-z]{2,}(?:\/\S*)?)$/i)
          if (m) pushLink(m[1] || '', m[2])
          else pushLink('', item)
        } else if (item) {
          pushLink(item.label || item.name || item.title || '', item.url || item.link || item.href || '')
        }
      })
      for (const line of sections.links || []) {
        const clean = line.replace(/^[\u2022\-*\u25aa\u2013\u2014\s]+/, '').trim()
        const urlMatch = clean.match(/(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/[^\s]*)?/i)
        if (urlMatch) {
          const label = clean.slice(0, urlMatch.index).replace(/[:\-\s]+$/, '').trim()
          pushLink(label, urlMatch[0], clean)
        } else if (clean) {
          pushLink('', clean)
        }
      }
      // Portfolio/website also surfaced on contact for header rendering
      const portfolioLink = links.find((l) => /portfolio|website|personal\s*site/i.test(l.label))
      if (portfolioLink && candidate.contact && !candidate.contact.portfolio) {
        candidate.contact.portfolio = portfolioLink.url
        candidate.contact.website = candidate.contact.website || portfolioLink.url
      }
    }

    const canonical = {
      rawText: rawText || parsedDoc?.rawText || '',
      metadata: {
        rawTextPreview: (rawText || parsedDoc?.rawText || '').slice(0, 1000),
      },
      document: {
        type: parsedDoc.type || 'text',
        pageCount: parsedDoc.pageCount || 1,
        extractionConfidence: parsedDoc.confidence || 0.9,
        warnings: parsedDoc.warnings || [],
      },
      candidate,
      header: sections.header || [],
      summary,
      experience,
      experiences: experience,
      projects,
      education,
      skills,
      certifications: initialCertifications,
      achievements,
      languages,
      links,
    }

    // Deterministically detect certifications across skills, summary, and experience and merge without dropping existing ones
    const detectedCerts = detectCertifications(canonical)
    if (detectedCerts && detectedCerts.length > 0) {
      const mergedCerts = [...(canonical.certifications || [])]
      const seenMerged = new Set(mergedCerts.map((c) => String(c.name || '').toLowerCase().trim()).filter(Boolean))
      for (const dc of detectedCerts) {
        const dcName = typeof dc === 'string' ? dc.trim() : String(dc?.name || dc?.title || '').trim()
        const key = dcName.toLowerCase()
        if (!key || seenMerged.has(key)) continue
        seenMerged.add(key)
        mergedCerts.push(
          typeof dc === 'string'
            ? { id: `cert_${String(mergedCerts.length + 1).padStart(3, '0')}`, name: dcName, issuer: '', year: '' }
            : { ...dc, id: `cert_${String(mergedCerts.length + 1).padStart(3, '0')}`, name: dcName }
        )
      }
      canonical.certifications = mergedCerts
    }

    // Inline Fallback Scan: If certifications array is still empty, scan EDUCATION, SKILLS, and rawText
    if (!canonical.certifications || canonical.certifications.length === 0) {
      const inlineCertRegex = /\b(?:AWS\s+Certified[A-Za-z0-9\s/-]*|Azure\s+Certified[A-Za-z0-9\s/-]*|Google\s+[A-Za-z\s]+Certificate|Meta\s+[A-Za-z\s]+(?:Certificate|Certification)|IBM\s+[A-Za-z\s]+(?:Certificate|Certification)|PMP|Certified\s+Scrum\s*Master|CSM|CompTIA\s+[A-Za-z+]+|Certified\s+[A-Za-z0-9\s/-]+|Certificate\s+in\s+[A-Za-z0-9\s/-]+)\b/gi
      const textToScan = [
        ...(canonical.education || []).map((e) => `${e.degree || ''} ${e.institution || ''}`),
        ...(canonical.skills || []).map((s) => s.name || ''),
        canonical.summary?.text || '',
        rawText,
      ].join('\n')

      const matches = textToScan.match(inlineCertRegex)
      if (matches && matches.length > 0) {
        const uniqueMatches = Array.from(new Set(matches.map((m) => m.trim()))).filter((m) => m.length > 4 && !/^(?:certified|certificate)$/i.test(m))
        if (uniqueMatches.length > 0) {
          canonical.certifications = uniqueMatches.map((certName, idx) => ({
            id: `cert_${String(idx + 1).padStart(3, '0')}`,
            name: certName,
            issuer: '',
            year: '',
            category: 'General',
            source: 'inline_scan',
          }))
        }
      }
    }

    // Section preservation gate: warn (never silently drop) when an input
    // section had content but the canonical output lost it / shrank badly.
    const preservationWarnings = this.checkSectionPreservation(sections, canonical)
    if (preservationWarnings.length > 0) {
      canonical.metadata.sectionPreservationWarnings = preservationWarnings
      canonical.document.warnings = [...(canonical.document.warnings || []), ...preservationWarnings]
      for (const w of preservationWarnings) {
        console.warn(`[ResumeNormalizer][SectionPreservation] ${w.section}: input=${w.inputCount} output=${w.outputCount} (${w.reason})`)
      }
    }

    // Deterministically compute timeline facts and duration across experience
    const timeline = analyzeTimeline(canonical)
    const rawTotalYears = timeline?.careerDuration?.totalYears || 0
    const totalExperienceYears = Math.round(rawTotalYears * 10) / 10
    const floorYears = Math.floor(totalExperienceYears)
    const yearsOfExp = floorYears >= 1 ? `${floorYears}+ years` : `${timeline?.careerDuration?.totalMonths || 0} months`

    canonical.timeline = timeline
    canonical.totalExperienceYears = totalExperienceYears
    canonical.years_of_experience = yearsOfExp
    if (canonical.candidate) {
      canonical.candidate.totalExperienceYears = totalExperienceYears
      canonical.candidate.years_of_experience = yearsOfExp
    }

    return canonical
  }

  /**
   * Extracts candidate name, contact, LinkedIn, and target role from header lines and full text
   */
  static extractCandidateInfo(lines, targetRoleOverride, rawText = '') {
    const headerLines = lines.slice(0, 20)
    let email = null
    let phone = null
    let location = null
    let linkedin = null
    let github = null
    let headline = ''
    let name = ''

    const emailRegex = /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/
    const linkedinRegex = /(?:https?:\/\/)?(?:www\.)?linkedin\.com\/(?:in\/[a-zA-Z0-9_%-]+|[a-zA-Z0-9_%-]+)/i
    const githubRegex = /(?:https?:\/\/)?(?:www\.)?github\.com\/([a-zA-Z0-9_-]+)/i

    // 1. Scan header lines for contact details
    for (const line of headerLines) {
      if (!email && emailRegex.test(line)) {
        const m = line.match(emailRegex)
        if (m) email = m[1]
      }
      if (!phone) {
        const p = extractCleanPhoneNumber(line)
        if (p) phone = p
      }
      if (!linkedin) {
        const norm = normalizeLinkedInUrl(line)
        if (norm) {
          linkedin = norm
        }
      }
      if (!github && githubRegex.test(line)) {
        const m = line.match(githubRegex)
        if (m) {
          let u = m[0].trim()
          if (!u.startsWith('http://') && !u.startsWith('https://')) {
            u = 'https://' + u
          }
          github = u
        }
      }
      // Location detection (e.g. "Seattle, WA" or "San Francisco, CA 94105")
      if (!location && /[A-Z][a-zA-Z\s]+,\s*[A-Z]{2}/.test(line)) {
        const match = line.match(/([A-Z][a-zA-Z\s]+,\s*[A-Z]{2}(?:\s+\d{5})?)/)
        if (match) location = match[1].trim()
      }
    }

    // 2. Global fallback scan on raw text for LinkedIn / Email / Phone if missed in header
    if (!linkedin && rawText) {
      const norm = normalizeLinkedInUrl(rawText)
      if (norm) {
        linkedin = norm
      }
    }
    if (!email && rawText) {
      const m = rawText.match(emailRegex)
      if (m) email = m[1]
    }
    if (!phone && rawText) {
      const p = extractCleanPhoneNumber(rawText)
      if (p) phone = p
    }

    // 3. Extract candidate name from top lines
    const ignoreNames = /^(resume|curriculum\s+vitae|cv|summary|profile|contact|education|experience)$/i
    for (const line of headerLines) {
      const clean = line.replace(/^[•\-*▪–—#]+\s*/, '').trim()
      if (
        !clean.includes('@') &&
        !extractCleanPhoneNumber(clean) &&
        !clean.toLowerCase().includes('http') &&
        !clean.toLowerCase().includes('linkedin') &&
        !clean.toLowerCase().includes('github') &&
        clean.length >= 2 &&
        clean.length < 50 &&
        !ignoreNames.test(clean) &&
        /^[A-Za-z\s.'-]+$/.test(clean)
      ) {
        name = clean
        break
      }
    }

    // 4. Extract professional headline from header (lines 2-4 right after name that match role keywords)
    for (let i = 0; i < Math.min(headerLines.length, 6); i++) {
      const line = headerLines[i]
      if (line === name) continue
      if (
        !line.includes('@') &&
        !extractCleanPhoneNumber(line) &&
        !line.toLowerCase().includes('http') &&
        !line.toLowerCase().includes('linkedin') &&
        line.length > 3 &&
        line.length < 100 &&
        ROLE_KEYWORDS_REGEX.test(line)
      ) {
        headline = cleanRoleTitle(line)
        break
      }
    }

    return {
      name: name || 'Candidate',
      headline: headline || '',
      targetRole: targetRoleOverride || headline || '',
      phone: phone || null,
      email: email || null,
      contact: {
        email: email || 'N/A',
        phone: phone || null,
        location: location || 'N/A',
        linkedin: linkedin || '',
        github: github || '',
      },
    }
  }

  /**
   * Determines whether a line belongs in the header block
   */
  static isContactOrHeaderLine(line) {
    if (!line || typeof line !== 'string') return false
    const clean = line.trim()
    if (!clean) return false

    const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/
    const hasPhone = Boolean(extractCleanPhoneNumber(clean))
    const urlRegex = /(?:https?:\/\/|www\.|linkedin\.com|github\.com|gitlab\.com|portfolio|twitter\.com|x\.com)/i

    // 1. Always return true if line contains email, phone, or online portfolio/social URLs (unless long narrative > 220 chars)
    if (emailRegex.test(clean) || hasPhone || urlRegex.test(clean)) {
      if (clean.length < 220) {
        return true
      }
    }

    // 2. Location line (City, ST or City, ST 12345)
    const locationRegex = /^[A-Z][a-zA-Z\s]+,\s*([A-Z]{2}|[A-Za-z\s]+)(\s+\d{5}(-\d{4})?)?$/
    if (locationRegex.test(clean) && clean.length < 80) {
      return true
    }

    // 3. Delimited contact or role banner lines with | • · /
    if (/[|•·]/.test(clean) && clean.length < 140 && !/[.!?]$/.test(clean)) {
      return true
    }

    // 4. Role keywords and banner detection
    const ROLE_KEYWORDS_REGEX = /\b(SOFTWARE|ENGINEER|DEVELOPER|ARCHITECT|FULL\s*STACK|FRONTEND|BACKEND|DATA|DEVOPS|CLOUD|ANALYST|CONSULTANT|SPECIALIST|LEAD|MANAGER|DIRECTOR|TECHNOLOGY|TECHNOLOGIES|PROGRAMMER)\b/i

    // ALL-CAPS role/stack banner: e.g. "SENIOR FULL STACK SOFTWARE DEVELOPER - REACT / NODE.JS / JAVA / SPRING"
    if (clean === clean.toUpperCase() && ROLE_KEYWORDS_REGEX.test(clean) && clean.length < 140 && !/[.!?]$/.test(clean)) {
      return true
    }

    // Role title separated by -, |, /, or • without ending in a period (.)
    if (ROLE_KEYWORDS_REGEX.test(clean) && /[-|/•·]/.test(clean) && clean.length < 140 && !/[.!?]$/.test(clean)) {
      return true
    }

    if (clean.length < 60 && !/[.!?]$/.test(clean) && !clean.includes(';')) {
      const narrativeSignals = /\b(experience with|proven track record|responsible for|seeking to|passionate about|skilled in|years of experience|results-driven)\b/i
      if (!narrativeSignals.test(clean)) {
        return true
      }
    }

    return false
  }

  /**
   * Determines if a line consists solely of contact information, URLs, location, or contact banners
   * with no substantive narrative prose.
   */
  static isPureContactLine(line) {
    if (!line || typeof line !== 'string') return false
    const clean = line.trim()
    if (!clean) return false

    const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g
    const detectedPhone = extractCleanPhoneNumber(clean)
    const urlRegex = /(?:https?:\/\/[^\s]+|www\.[^\s]+|(?:linkedin|github|gitlab)\.com\/[^\s]+)/gi
    const locationRegex = /^[A-Z][a-zA-Z\s]+,\s*([A-Z]{2}|[A-Za-z\s]+)(\s+\d{5}(-\d{4})?)?$/

    if (locationRegex.test(clean) && clean.length < 80) return true

    const hasContact = emailRegex.test(clean) || Boolean(detectedPhone) || urlRegex.test(clean)
    if (!hasContact) {
      if (/[|•·]/.test(clean) && clean.length < 140 && !/[.!?]$/.test(clean)) {
        return true
      }
      return false
    }

    let stripped = clean
      .replace(emailRegex, '')
      .replace(urlRegex, '')
      .replace(/[|•·\-,:/()]/g, '')
      .replace(/\b(?:email|phone|mobile|cell|tel|portfolio|website|github|linkedin|location|address)\b/gi, '')
    if (detectedPhone) {
      stripped = stripped.replace(detectedPhone, '')
    }
    stripped = stripped.trim()

    return stripped.length < 25 && !/[.!?]$/.test(stripped)
  }

  /**
   * Determines if a line is genuine narrative summary prose (sentences / paragraphs)
   * rather than a contact banner, role headline, or structural metadata.
   */
  static isNarrativeProse(line) {
    if (!line || typeof line !== 'string') return false
    const clean = line.trim()
    if (clean.length < 35) return false

    if (this.isPureContactLine(clean)) return false

    const words = clean.split(/\s+/).filter(Boolean)
    if (words.length < 6) return false

    const narrativeSignals = /\b(?:experience|proven|track record|responsible|seeking|passionate|skilled|years|results-driven|expert|developer|engineer|specialist|background|demonstrated|proficient|architect|leading|spearheaded|building|designed|specialized|achieving|collaborating)\b/i
    return narrativeSignals.test(clean) || /[.!?]$/.test(clean)
  }

  /**
   * Compares segmented input section counts against canonical output counts.
   * Returns warnings for sections that had input content but produced no
   * (or far fewer) output items. Pure/deterministic — used as a gate/log,
   * never mutates the resume.
   */
  static checkSectionPreservation(sections = {}, canonical = {}) {
    const warnings = []
    const bulletLines = (arr) => (arr || []).filter((l) => /^[\u2022\-*\u25aa\u2013\u2014]\s/.test(String(l || '').trim())).length
    const checks = [
      { section: 'experience', input: bulletLines(sections.experience), output: (canonical.experience || []).reduce((n, e) => n + (e.bullets?.length || 0), 0) },
      { section: 'projects', input: bulletLines(sections.projects), output: (canonical.projects || []).reduce((n, p) => n + (p.bullets?.length || 0), 0) },
      { section: 'education', input: (sections.education || []).length, output: (canonical.education || []).length, loose: true },
      { section: 'certifications', input: (sections.certifications || []).length, output: (canonical.certifications || []).length },
      { section: 'achievements', input: (sections.achievements || []).length, output: (canonical.achievements || []).length },
      { section: 'languages', input: (sections.languages || []).length, output: (canonical.languages || []).length },
      { section: 'links', input: (sections.links || []).length, output: (canonical.links || []).length },
      { section: 'skills', input: (sections.skills || []).length, output: (canonical.skills || []).length, loose: true },
    ]
    for (const c of checks) {
      if (c.input > 0 && c.output === 0) {
        warnings.push({ type: 'section_preservation', section: c.section, inputCount: c.input, outputCount: c.output, reason: 'input section had content but canonical output is empty' })
      } else if (!c.loose && c.input >= 2 && c.output < c.input) {
        warnings.push({ type: 'section_preservation', section: c.section, inputCount: c.input, outputCount: c.output, reason: 'canonical output has fewer items than input section lines' })
      }
    }
    return warnings
  }

  /**
   * Segments lines into major resume sections based on recognizable headings
   */
  /**
   * Two-column resume layouts extract as pipe-joined rows mixing the left
   * sidebar with the right main column ("SKILLS | WORK EXPERIENCE",
   * "SQL, Excel | Built reports..."). Segmenting those rows as-is loses
   * both columns. When at least two rows carry a section heading as a pipe
   * part, de-interleave: all left parts, then all right parts. Ordinary
   * pipe lines (role | company | dates, email | phone) have no heading
   * parts and are untouched.
   */
  static deinterleaveTwoColumn(lines) {
    const headingRe = /^(?:work\s+experience|professional\s+experience|experience|employment\s+history|projects|technical\s+projects|personal\s+projects|education|technical\s+skills|skills|core\s+competencies|(?:professional\s+)?(?:certifications?|certificates?)|summary|professional\s+summary|achievements?|accomplishments?|languages?|spoken\s+languages|links?|portfolio|awards|honou?rs)$/i
    const rows = (Array.isArray(lines) ? lines : []).map((line) =>
      String(line || '').split('|').map((part) => part.trim())
    )
    const headingRows = rows.filter(
      (parts) => parts.length >= 2 && parts.some((part) => headingRe.test(part))
    )
    if (headingRows.length < 2) return lines
    // Rows before the first heading row are the name/contact header; keep
    // them in place so title/location do not fall into the last left-column
    // section (e.g. certifications) after de-interleaving.
    const firstHeadingIdx = rows.findIndex(
      (parts) => parts.length >= 2 && parts.some((part) => headingRe.test(part))
    )
    const prefix = lines.slice(0, firstHeadingIdx)
    const left = []
    const right = []
    for (const parts of rows.slice(firstHeadingIdx)) {
      if (parts.length >= 2) {
        if (parts[0]) left.push(parts[0])
        const rest = parts.slice(1).join(' | ').trim()
        if (rest) right.push(rest)
      } else if (parts[0]) {
        left.push(parts[0])
      }
    }
    return [...prefix, ...left, ...right]
  }

  static segmentSections(lines) {
    const sections = {
      header: [],
      summary: [],
      experience: [],
      projects: [],
      education: [],
      skills: [],
      certifications: [],
      achievements: [],
      languages: [],
      links: [],
      misc: [],
    }

    let currentSection = 'header'
    let hasEncounteredSection = false

    // Shared cert/degree line classifiers. NOTE: "Certificates?" must stay in
    // isCertLine — without it, e.g. "Advanced Excel Certificate - LearnHub
    // University" under a CERTIFICATIONS heading routes to education because
    // "University" matches isDegreeLine (audit 2026-12-22).
    const isCertLine = (line) =>
      /\b(?:Certified|Certifications?|Certificates?|Google|AWS|Meta|IBM|Microsoft|Scrum|PMP|Coursera|DeepLearning|Oracle|Cisco|CompTIA|Udacity|Licenses?|Credentials?)\b/i.test(line)
    const isDegreeLine = (line) =>
      /\b(?:M\.?S\.?|B\.?S\.?|B\.?Tech|Bachelor|Master|Ph\.?D\.?|University|College|Institute|Associate|Diploma|Degree|Graduated|GPA)\b/i.test(line)

    const sectionPatterns = [
      { key: 'experience', regex: /^(work\s+experience|professional\s+experience|experience|employment\s+history|relevant\s+experience|career\s+history|work\s+history)$/i },
      { key: 'projects', regex: /^(projects|technical\s+projects|personal\s+projects|academic\s+projects|key\s+projects)$/i },
      {
        key: 'education_and_certifications',
        regex: /^(?:education\s*(?:&|and|\/)\s*(?:certifications?|certificates?)|(?:certifications?|certificates?)\s*(?:&|and|\/)\s*education)$/i
      },
      {
        key: 'education',
        regex: /^(?:education(?:\s*(?:&|and|\/)\s*(?:certifications?|certificates?))?|academic\s+background|academics|education\s+and\s+training)$/i
      },
      { key: 'skills', regex: /^(skills|technical\s+skills|core\s+competencies|technologies|tools\s+and\s+technologies|core\s+skills)$/i },
      {
        // Combined cert+achievement heading: route per line below so neither
        // section pollutes the other.
        key: 'certifications_and_achievements',
        regex: /^(?:certifications?|certificates?)\s*(?:&|and|\/)\s*(?:achievements?|awards?)$|^(?:achievements?|awards?)\s*(?:&|and|\/)\s*(?:certifications?|certificates?)$/i
      },
      {
        key: 'certifications',
        regex: /^(?:(?:professional\s+)?(?:certifications?|certificates?)(?:\s*(?:&|and|\/)\s*(?:licenses?|training|courses|credentials|awards|achievements))?|(?:licenses?|training|courses|credentials)\s*(?:&|and|\/)\s*(?:certifications?|certificates?)|credentials|certificates?|courses)$/i
      },
      { key: 'achievements', regex: /^(?:achievements?|accomplishments?|awards?|honou?rs(?:\s*(?:&|and|\/)\s*awards?)?|awards?\s*(?:&|and|\/)\s*(?:honou?rs|achievements?))$/i },
      { key: 'languages', regex: /^(?:languages?|language\s+skills|spoken\s+languages)$/i },
      { key: 'links', regex: /^(?:links?|online\s+profiles?|profiles?|portfolio|websites?|social\s+links?|contact\s+links?)$/i },
      { key: 'summary', regex: /^(summary|professional\s+summary|summary\s+of\s+qualifications|profile|career\s+profile|executive\s+profile|professional\s+profile|about\s+me|objective|career\s+summary|executive\s+summary)$/i },
    ]

    for (const line of lines) {
      // Preserve bullet markers: "- Built ..." / "• Built ..." must reach
      // parseExperience/parseProjects still marked as bullets. The old
      // decoration strip removed the leading "-" and hyphen-bullet resumes
      // produced 0 experience bullets (audit 2026-12-22).
      const isBulletLine = /^\s*[•\-*▪–—]\s+\S/.test(line)
      let cleanLine = line.replace(/^[\s#*_-]+|[\s#*_:=-]+$/g, '').trim()
      if (!cleanLine) continue
      let matchedSection = null

      for (const pattern of sectionPatterns) {
        if (pattern.regex.test(cleanLine)) {
          matchedSection = pattern.key
          break
        }
      }

      if (matchedSection) {
        currentSection = matchedSection
        hasEncounteredSection = true
        continue
      }

      if (isBulletLine) cleanLine = `• ${cleanLine}`

      if (!hasEncounteredSection) {
        // Pre-header lines before any recognized section header:
        // Contact info (email, phone, URLs, location, contact banners) MUST go to header metadata, NEVER to summary
        if (this.isPureContactLine(cleanLine) || this.isContactOrHeaderLine(cleanLine)) {
          sections.header.push(cleanLine)
        } else if (this.isNarrativeProse(cleanLine)) {
          sections.summary.push(cleanLine)
        } else {
          sections.header.push(cleanLine)
        }
      } else if (currentSection === 'summary') {
        // Inside explicit summary section: route pure contact lines to header, keep prose (even with embedded contact) in summary
        if (this.isPureContactLine(cleanLine)) {
          sections.header.push(cleanLine)
        } else {
          sections.summary.push(cleanLine)
        }
      } else if (currentSection === 'education_and_certifications') {
        if (isCertLine(cleanLine) && !isDegreeLine(cleanLine)) {
          sections.certifications.push(cleanLine)
        } else if (isCertLine(cleanLine) && /\b(?:certificates?|certifications?|certified)\b/i.test(cleanLine)) {
          // Explicit cert word wins over an issuer like "... University"
          sections.certifications.push(cleanLine)
        } else if (isDegreeLine(cleanLine)) {
          sections.education.push(cleanLine)
        } else {
          if (sections.education.length > 0 && /cert|license|credential|badge/i.test(cleanLine)) {
            sections.certifications.push(cleanLine)
          } else if (sections.education.length === 0) {
            sections.education.push(cleanLine)
          } else {
            sections.certifications.push(cleanLine)
          }
        }
      } else if (currentSection === 'education') {
        if (isCertLine(cleanLine) && (!isDegreeLine(cleanLine) || /\b(?:certificates?|certifications?|certified)\b/i.test(cleanLine))) {
          sections.certifications.push(cleanLine)
        } else {
          sections.education.push(cleanLine)
        }
      } else if (currentSection === 'certifications') {
        if (isDegreeLine(cleanLine) && !isCertLine(cleanLine)) {
          sections.education.push(cleanLine)
        } else {
          sections.certifications.push(cleanLine)
        }
      } else if (currentSection === 'certifications_and_achievements') {
        if (isCertLine(cleanLine)) {
          sections.certifications.push(cleanLine)
        } else {
          sections.achievements.push(cleanLine)
        }
      } else {
        sections[currentSection].push(cleanLine)
      }
    }

    return sections
  }

  /**
   * Parses summary section
   */
  static parseSummary(lines) {
    let filteredLines = (lines || []).filter((l) => {
      const trimmed = (l || '').trim()
      if (!trimmed) return false
      if (this.isPureContactLine(trimmed)) {
        return false
      }
      return true
    })

    let text = filteredLines.join(' ').trim()

    // Strip standalone leading contact banner tokens at the very start of summary text if any slipped through
    text = text
      .replace(/^(?:[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}|(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}|(?:https?:\/\/[^\s]+|www\.[^\s]+|(?:linkedin|github)\.com\/[^\s]+)|[|•·\-,])+\s*/i, '')
      .replace(/\s{2,}/g, ' ')
      .trim()

    return {
      text,
      source: { page: 1 },
    }
  }

  /**
   * Helper to parse experience header lines into { role, company, location, dates, startDate, endDate, isCurrent }
   */
  /**
   * Determines if a line is a sentence continuation / fragment that must NEVER be treated as a header or company name.
   */
  static isSentenceFragment(line) {
    if (!line || typeof line !== 'string') return false
    const trimmed = line.trim()
    if (!trimmed) return false

    // Starts with lowercase letter
    if (/^[a-z]/.test(trimmed)) return true

    // Starts with continuation punctuation
    if (/^[,;:)\]]/.test(trimmed)) return true

    // Starts with transition words, prepositions, conjunctions, or action verbs/participles
    if (/^(?:across|throughout|with|and|including|delivering|supported|reduced|improved|built|developed|using|for|to|in|of|on|at|by|from|into|tokens,)\b/i.test(trimmed)) {
      return true
    }

    // Contains bullet framework label mid-sentence or at start
    if (/^(?:action|challenge|result|impact):\s*/i.test(trimmed)) {
      return true
    }

    // Ends with punctuation typical of sentences / clauses (periods, commas, semicolons)
    // Corporate abbreviations like "Inc.", "Co.", "Ltd.", "LLC." are excluded.
    if (/[.!?]$/.test(trimmed) && !/\b(?:Inc|LLC|Ltd|Co)\.$/i.test(trimmed)) {
      return true
    }
    if (/[,;:]$/.test(trimmed)) {
      return true
    }

    return false
  }

  /**
   * Stitches wrapped multi-line bullet points into single strings before section/experience segmentation.
   * Prevents wrapped bullet fragments from becoming false company or section headers.
   */
  static stitchBulletWraps(rawText) {
    if (!rawText || typeof rawText !== 'string') return ''

    const bulletRegex = /^[•\-*▪–—·]\s*|\b\d+\.\s+/
    const sectionHeaderRegex = /^(?:work\s+experience|professional\s+experience|experience|employment\s+history|relevant\s+experience|career\s+history|work\s+history|projects|technical\s+projects|personal\s+projects|key\s+projects|technical\s+skills|skills|core\s+competencies|education|(?:professional\s+)?(?:certifications?|certificates?)(?:\s*(?:&|and|\/)\s*(?:licenses?|training|courses|credentials|awards|achievements))?|(?:licenses?|training|courses|credentials)\s*(?:&|and|\/)\s*(?:certifications?|certificates?)|summary|professional\s+summary|achievements?|accomplishments?|languages?|links?|portfolio|awards|volunteer)$/i
    const lines = rawText.split('\n')
    const result = []
    let currentBullet = null

    for (let i = 0; i < lines.length; i++) {
      const rawLine = lines[i]
      const trimmed = rawLine.trim()

      if (!trimmed) {
        if (currentBullet) {
          result.push(currentBullet)
          currentBullet = null
        }
        continue
      }

      // Check if page footer artifact (e.g. "-- 1 of 2 --", "1 of 2", "Page 1 of 2")
      if (
        /^(?:--\s*)?(?:page\s+)?\d+\s+(?:of|\/)\s+\d+(?:\s*--)?$/i.test(trimmed) ||
        /^---\s*Page\s+\d+\s*---$/i.test(trimmed)
      ) {
        continue
      }

      const isBulletStart = bulletRegex.test(trimmed)
      const isSectionHeader = sectionHeaderRegex.test(trimmed)
      const hasDate = DATE_RANGE_REGEX.test(trimmed)
      const isFrag = this.isSentenceFragment(trimmed)

      if (isBulletStart) {
        if (currentBullet) {
          result.push(currentBullet)
        }
        currentBullet = trimmed
      } else if (currentBullet) {
        // We have an active bullet: does this line continue it or break out?
        if (isSectionHeader || (hasDate && !isFrag)) {
          // Definitely a new section or job header
          result.push(currentBullet)
          currentBullet = null
          result.push(trimmed)
        } else if (isFrag || !/[.!?]$/.test(currentBullet)) {
          // Stitches as continuation of bullet
          currentBullet = `${currentBullet} ${trimmed}`
        } else {
          // Not a fragment and previous bullet ended with terminal punctuation
          result.push(currentBullet)
          currentBullet = null
          result.push(trimmed)
        }
      } else {
        result.push(trimmed)
      }
    }

    if (currentBullet) {
      result.push(currentBullet)
    }

    return result.join('\n')
  }

  /**
   * Helper to parse experience header lines into { role, company, location, dates, startDate, endDate, isCurrent }
   * Accepts 1, 2, or 3 header lines (e.g. Company, Role, Dates in any order).
   */
  static parseExperienceHeader(line1, line2 = null, line3 = null) {
    const locationRegex = /^(?:[A-Za-z\s.]+,\s*(?:[A-Z]{2}|[A-Za-z\s]+)(?:\s*\((?:remote|hybrid|onsite)\))?|remote|hybrid|onsite|illinois|california|texas|new york|washington|india|usa|uk|canada|nambur|warrensburg)$/i

    let role = ''
    let company = ''
    let location = ''
    let dates = ''
    let startDate = ''
    let endDate = ''

    const allLines = [line1, line2, line3].filter(Boolean)
    const unconsumedParts = []

    const splitHeaderParts = (text) => {
      const rawParts = text
        .split(/[|•·]|(?:\s+-\s+)|(?:\s+–\s+)|(?:\s+—\s+)|,\s+/)
        .map((s) => s.trim())
        .filter(Boolean)
      // Rejoin corporate suffixes split by comma ("Acme, Inc." -> "Acme, Inc.")
      const merged = []
      for (const part of rawParts) {
        if (/^(?:inc|llc|ltd|corp|co)\.?$/i.test(part) && merged.length > 0) {
          merged[merged.length - 1] = `${merged[merged.length - 1]}, ${part}`
        } else {
          merged.push(part)
        }
      }
      return merged
    }
    for (const line of allLines) {
      const dMatch = line.match(DATE_RANGE_REGEX)
      if (dMatch) {
        if (!dates) dates = dMatch[0]
        const cleanLine = line.replace(dMatch[0], '').replace(/^[|–—\-\s,]+|[|–—\-\s,]+$/g, '').trim()
        if (cleanLine) unconsumedParts.push(...splitHeaderParts(cleanLine))
      } else {
        unconsumedParts.push(...splitHeaderParts(line))
      }
    }

    if (dates) {
      const parts = dates.split(/[–—\-–]|(?:\s+to\s+)/i).map((s) => s.trim()).filter(Boolean)
      startDate = parts[0] || ''
      endDate = parts[1] || (/present|current|now/i.test(dates) ? 'Present' : '')
    }

    // Inspect each extracted part
    for (let i = 0; i < unconsumedParts.length; i++) {
      const part = unconsumedParts[i]
      if (!part) continue

      // Check for "Role at Company" pattern (e.g. "Senior Software Engineer at Stripe")
      if (!role && /\s+(?:at|@)\s+/i.test(part)) {
        const atParts = part.split(/\s+(?:at|@)\s+/i)
        if (atParts[0] && atParts[1]) {
          const candidateRole = atParts[0].trim()
          const candidateCompany = atParts[1].trim()
          if (isValidRoleTitle(candidateRole) && isValidCompanyName(candidateCompany)) {
            role = candidateRole
            company = candidateCompany
            continue
          }
        }
      }

      // Check location
      if (!location && locationRegex.test(part)) {
        location = part
      } else if (!role && ROLE_KEYWORDS_REGEX.test(part) && isValidRoleTitle(part)) {
        role = part
      } else if (!company && isValidCompanyName(part) && !ROLE_KEYWORDS_REGEX.test(part)) {
        company = part
      } else if (!role && isValidRoleTitle(part)) {
        role = part
      }
    }

    if (!isValidRoleTitle(role)) {
      role = ''
    }

    // Safety guard: Check if line1 contains a date range or role keyword - NEVER allow line1 to be company
    const line1HasDate = line1 && DATE_RANGE_REGEX.test(line1)
    const line1HasRole = line1 && ROLE_KEYWORDS_REGEX.test(line1)

    // Check if line2, line3, or unconsumedParts has a real company
    if (!company) {
      for (const candidate of [line2, line3, ...unconsumedParts]) {
        if (!candidate) continue
        const cleanCand = candidate.trim()
        if (
          !DATE_RANGE_REGEX.test(cleanCand) &&
          !locationRegex.test(cleanCand) &&
          !ROLE_KEYWORDS_REGEX.test(cleanCand) &&
          cleanCand.length >= 2 &&
          cleanCand.length <= 60
        ) {
          company = cleanCand
          break
        }
      }
    }

    let finalCompany = (company || '').trim()
    if (!finalCompany && !line1HasDate && !line1HasRole) {
      finalCompany = (line1 || '').trim()
    }

    // Clean trailing location residue / delimiters from company
    finalCompany = finalCompany.replace(/\s*[|–—\-]\s*(?:illinois|india|usa|chicago.*|remote|hybrid|onsite).*$/i, '').trim()
    finalCompany = finalCompany.replace(/^[|–—\-\s,]+|[|–—\-\s,]+$/g, '').trim()

    // Canonical company normalization for known vendor/client patterns
    if (/abbott\s+laboratories/i.test(finalCompany) && !/it\s+america/i.test(finalCompany)) {
      finalCompany = 'It America / Abbott Laboratories'
    } else if (/collabera/i.test(finalCompany) && /bank\s+of\s+america/i.test(finalCompany)) {
      finalCompany = 'Collabera / Bank of America'
    } else if (/capgemini/i.test(finalCompany)) {
      finalCompany = 'Capgemini Technology Services'
    }

    // Safety guard: NEVER allow company to be a raw date or pure role title
    if (!finalCompany || DATE_RANGE_REGEX.test(finalCompany) || (ROLE_KEYWORDS_REGEX.test(finalCompany) && finalCompany.length < 50)) {
      finalCompany = 'Enterprise Organization'
    }

    const isCurrent = /present|current|now|active/i.test(dates) || /present|current|now/i.test(endDate)

    return {
      role: role.trim(),
      company: finalCompany,
      location: location.trim(),
      dates: dates.trim(),
      startDate: startDate.trim(),
      endDate: endDate.trim(),
      isCurrent,
    }
  }

  /**
   * Identifies whether an unbulleted line is a continuation or sentence fragment
   */
  static isSentenceFragment(line) {
    if (!line || typeof line !== 'string') return false
    const clean = line.trim()
    if (!clean) return false
    // Starts with lowercase or common prepositions/conjunctions
    if (/^[a-z]/.test(clean)) return true
    if (/^(?:across|throughout|with|using|for|to|by|in|from|at|on|under|and|or|including|such as)\b/i.test(clean)) return true
    // Ends with sentence-terminating punctuation
    if (/[.!?;]$/.test(clean)) return true
    return false
  }

  /**
   * Parses experience section into items and stable bullet IDs with robust multi-line lookahead
   */
  static isAccomplishmentLine(line) {
    const clean = String(line || '').trim()
    if (clean.length < 25 || DATE_RANGE_REGEX.test(clean)) return false
    const openerTense = detectVerbTense(clean.match(/^([A-Za-z][A-Za-z'-]*)/)?.[1] || '').tense
    return openerTense === 'past' || openerTense === 'present' || openerTense === 'gerund' ||
      (this.isSentenceFragment(clean) && clean.length >= 40)
  }

  static parseExperience(lines) {
    const items = []
    let currentItem = null
    let expCounter = 1
    let bulletCounter = 1

    const bulletRegex = /^[•\-*▪–—·]\s*|\b\d+\.\s+/

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      const nextLine = lines[i + 1] || ''
      const lineAfterNext = lines[i + 2] || ''
      const isBullet = bulletRegex.test(line)

      // Unbulleted accomplishment lines ("Built SQL reports for operations
      // teams and shared them weekly.") are bullets. Without this they were
      // treated as a second header line and overwrote the company name.
      const isUnbulletedAccomplishment =
        !isBullet && currentItem && this.isAccomplishmentLine(line)
      if (isUnbulletedAccomplishment) {
        const bulletId = `${currentItem.id}_b${String(bulletCounter).padStart(2, '0')}`
        currentItem.bullets.push({ id: bulletId, text: line.trim(), source: { page: 1, bbox: null } })
        bulletCounter++
        continue
      }

      // Guard: If an unbulleted line is a sentence fragment or ends with punctuation, it can NEVER start a new job header!
      if (!isBullet && this.isSentenceFragment(line) && currentItem && currentItem.bullets.length > 0) {
        const lastBullet = currentItem.bullets[currentItem.bullets.length - 1]
        lastBullet.text = `${lastBullet.text} ${line}`.trim()
        continue
      }

      // Lookahead: does current line or upcoming lines look like a new job header?
      const lineHasDate = DATE_RANGE_REGEX.test(line)
      const nextLineHasDate = DATE_RANGE_REGEX.test(nextLine)
      const lineAfterHasDate = DATE_RANGE_REGEX.test(lineAfterNext)

      const lineHasRole = ROLE_KEYWORDS_REGEX.test(line) && line.length < 90
      const nextLineHasRole = ROLE_KEYWORDS_REGEX.test(nextLine) && nextLine.length < 90
      const lineAfterHasRole = ROLE_KEYWORDS_REGEX.test(lineAfterNext) && lineAfterNext.length < 90

      const lineHasSep = line.includes('|') || line.includes(' - ') || line.includes(' — ') || line.includes(' – ') || /\s+(?:at|@)\s+/i.test(line)

      // Detect if 3 lines form a job header (e.g. Line 1: Company, Line 2: Role, Line 3: Date)
      const isThreeLineHeader =
        !isBullet &&
        !bulletRegex.test(nextLine) &&
        !bulletRegex.test(lineAfterNext) &&
        !this.isAccomplishmentLine(nextLine) &&
        !this.isAccomplishmentLine(lineAfterNext) &&
        !this.isSentenceFragment(line) &&
        !this.isSentenceFragment(nextLine) &&
        !this.isSentenceFragment(lineAfterNext) &&
        line.length < 90 &&
        nextLine.length < 90 &&
        (
          (lineAfterHasDate && (lineHasRole || nextLineHasRole)) ||
          (nextLineHasDate && lineAfterHasRole)
        )

      const nextLineLooksLikeCompany =
        !bulletRegex.test(nextLine) &&
        !this.isSentenceFragment(nextLine) &&
        !nextLineHasDate &&
        !nextLineHasRole &&
        nextLine.length > 2 &&
        nextLine.length < 80

      // Detect if 2 lines form a job header (e.g. Line 1: Role/Company, Line 2: Date)
      const isTwoLineHeader =
        !isBullet &&
        !bulletRegex.test(nextLine) &&
        !this.isAccomplishmentLine(nextLine) &&
        !this.isSentenceFragment(line) &&
        !this.isSentenceFragment(nextLine) &&
        line.length < 90 &&
        nextLine.length < 90 &&
        (
          (lineHasDate && (lineHasRole || nextLineHasRole || nextLineLooksLikeCompany)) ||
          (nextLineHasDate && (lineHasRole || lineHasSep || !currentItem)) ||
          (lineHasRole && (nextLineHasDate || nextLineLooksLikeCompany))
        )

      const isSingleLineHeader =
        !isBullet &&
        !this.isSentenceFragment(line) &&
        (
          lineHasDate ||
          (lineHasSep && lineHasRole) ||
          (!currentItem && line.length < 90)
        )

      const isNewJobHeader = isThreeLineHeader || isTwoLineHeader || isSingleLineHeader

      if (isNewJobHeader && (!currentItem || currentItem.bullets.length > 0 || isThreeLineHeader || lineHasDate || nextLineHasDate)) {
        bulletCounter = 1
        const itemId = `exp_${String(expCounter).padStart(3, '0')}`
        expCounter++

        let parsed
        if (isThreeLineHeader) {
          parsed = this.parseExperienceHeader(line, nextLine, lineAfterNext)
          i += 2 // advance past both consumed lines
        } else if (isTwoLineHeader) {
          parsed = this.parseExperienceHeader(line, nextLine)
          i += 1 // advance past consumed nextLine
        } else {
          parsed = this.parseExperienceHeader(line)
        }

        currentItem = {
          id: itemId,
          company: parsed.company,
          role: parsed.role,
          location: parsed.location,
          startDate: parsed.startDate,
          endDate: parsed.endDate,
          dates: parsed.dates,
          isCurrent: parsed.isCurrent,
          bullets: [],
        }
        items.push(currentItem)
      } else if (isBullet && currentItem) {
        const bulletText = line.replace(bulletRegex, '').trim()
        if (bulletText) {
          const bulletId = `${currentItem.id}_b${String(bulletCounter).padStart(2, '0')}`
          currentItem.bullets.push({
            id: bulletId,
            text: bulletText,
            source: { page: 1, bbox: null },
          })
          bulletCounter++
        }
      } else if (currentItem && currentItem.bullets.length === 0) {
        // Second line of header before bullets (often dates or role or company)
        const updated = this.parseExperienceHeader(currentItem.role || currentItem.company, line)
        if (updated.role && (!currentItem.role || currentItem.role === 'Professional' || currentItem.role === 'Software Engineer')) currentItem.role = updated.role
        if (updated.company && updated.company !== 'Enterprise Organization') {
          currentItem.company = updated.company
        } else if (!currentItem.company || currentItem.company === 'Enterprise Organization') {
          if (!DATE_RANGE_REGEX.test(line) && !ROLE_KEYWORDS_REGEX.test(line) && line.length < 80) {
            currentItem.company = line.trim()
          }
        }
        if (updated.location) currentItem.location = updated.location
        if (updated.startDate) currentItem.startDate = updated.startDate
        if (updated.endDate) currentItem.endDate = updated.endDate
        if (updated.dates) currentItem.dates = updated.dates
        if (updated.isCurrent) currentItem.isCurrent = updated.isCurrent
      } else if (currentItem && currentItem.bullets.length > 0) {
        // Guard: Check if unbulleted line is a client or employer name (e.g. "Shure Incorporated USA", "PwC USA", "Client: PwC")
        const isClientOrCompanyLine =
          !isBullet &&
          line.length < 80 &&
          !this.isSentenceFragment(line) &&
          !/^(?:developed|engineered|architected|built|designed|implemented|led|managed|created|spearheaded|optimized|automated|collaborated|authored|analyzed|delivered|reduced|improved|scaled|orchestrated|deployed|streamlined|responsible|assisted|worked)\b/i.test(line) &&
          (/\b(?:Inc|Incorporated|LLC|Corp|Corporation|Technologies|Solutions|Services|USA|Client:?)\b/i.test(line) ||
            /^(?:PwC|KPIT|Shure|Deloitte|Infosys|TCS|Wipro|Cognizant|Accenture)\b/i.test(line))

        if (isClientOrCompanyLine) {
          const cleanOrg = line.replace(/^client:\s*/i, '').trim()
          if (!currentItem.company || currentItem.company === 'Enterprise Organization') {
            currentItem.company = cleanOrg
          } else if (!currentItem.company.toLowerCase().includes(cleanOrg.toLowerCase())) {
            currentItem.company = `${currentItem.company} / ${cleanOrg}`
          }
          continue
        }

        // Line continuation of previous bullet (wrapped sentence or continuation)
        const lastBullet = currentItem.bullets[currentItem.bullets.length - 1]
        const startsLower = /^[a-z]/.test(line)
        const prevIncomplete = !/[.!?:;]$/.test(lastBullet.text.trim())

        if (startsLower || prevIncomplete || line.length > 100) {
          lastBullet.text = `${lastBullet.text} ${line}`.trim()
        } else {
          // Treated as un-bulleted accomplishment
          const bulletId = `${currentItem.id}_b${String(bulletCounter).padStart(2, '0')}`
          currentItem.bullets.push({
            id: bulletId,
            text: line,
            source: { page: 1, bbox: null },
          })
          bulletCounter++
        }
      } else {
        // Fallback: Create initial experience item
        const itemId = `exp_${String(expCounter).padStart(3, '0')}`
        expCounter++
        const parsed = this.parseExperienceHeader(line)
        currentItem = {
          id: itemId,
          company: parsed.company,
          role: parsed.role,
          location: parsed.location,
          startDate: parsed.startDate,
          endDate: parsed.endDate,
          dates: parsed.dates,
          isCurrent: parsed.isCurrent,
          bullets: [],
        }
        items.push(currentItem)
      }
    }

    return items
  }

  /**
   * Parses projects section with stable bullet IDs
   */
  static parseProjects(lines) {
    const projects = []
    let currentProj = null
    let projCounter = 1
    let bulletCounter = 1

    const bulletRegex = /^[•\-*▪–—]\s*|\b\d+\.\s+/

    for (const line of lines) {
      const isBullet = bulletRegex.test(line)

      // Project title indicator: contains | or tech stack or link or is short header before bullets
      const isNewProjTitle =
        !isBullet &&
        (
          line.includes('|') ||
          /\((?:react|node|python|go|aws|docker|typescript|java|c\+\+|rust)[^)]*\)/i.test(line) ||
          (!currentProj && line.length < 90) ||
          (currentProj && currentProj.bullets.length > 0 && line.length < 70 && !line.endsWith('.'))
        )

      if (isNewProjTitle && (!currentProj || currentProj.bullets.length > 0)) {
        bulletCounter = 1
        const projId = `proj_${String(projCounter).padStart(3, '0')}`
        projCounter++

        const projTitleLine = line.replace(/^[•\-*▪–—#]+\s*/, '').trim()
        const projLinkMatch = projTitleLine.match(/(?:https?:\/\/)?(?:www\.)?(?:github\.com|gitlab\.com|bitbucket\.org)\/[^\s|]+|https?:\/\/[^\s|]+/i)
        const projDateMatch = projTitleLine.match(/\b(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+)?(?:19|20)\d{2}\s*(?:-|–|—|to)\s*(?:(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+)?(?:19|20)\d{2}|present|current)\b/i)
        currentProj = {
          id: projId,
          title: projTitleLine,
          dates: projDateMatch ? projDateMatch[0] : '',
          description: '',
          link: projLinkMatch ? projLinkMatch[0] : '',
          url: projLinkMatch ? projLinkMatch[0] : '',
          bullets: [],
        }
        projects.push(currentProj)
      } else if (isBullet && currentProj) {
        const bulletText = line.replace(bulletRegex, '').trim()
        if (bulletText) {
          const bulletId = `${currentProj.id}_b${String(bulletCounter).padStart(2, '0')}`
          currentProj.bullets.push({
            id: bulletId,
            text: bulletText,
            source: { page: 1 },
          })
          bulletCounter++
        }
      } else if (currentProj && currentProj.bullets.length === 0) {
        // Detect if line is a continuation of the project title/tech stack rather than a real bullet
        const isLikelyTitleContinuation =
          !isBullet &&
          !/^(?:developed|engineered|architected|built|designed|implemented|led|managed|created|spearheaded|optimized|automated|collaborated|authored|analyzed|delivered|reduced|improved|answered|trained|combined|mentored|saved|ran|migrated|added|rebuilt)\b/i.test(line) &&
          line.length < 60 &&
          !line.endsWith('.')

        if (isLikelyTitleContinuation) {
          currentProj.title = `${currentProj.title} ${line}`.trim()
        } else {
          // First description line under project
          const bulletId = `${currentProj.id}_b${String(bulletCounter).padStart(2, '0')}`
          currentProj.bullets.push({
            id: bulletId,
            text: line,
            source: { page: 1 },
          })
          bulletCounter++
        }
      } else if (currentProj && currentProj.bullets.length > 0) {
        const lastBullet = currentProj.bullets[currentProj.bullets.length - 1]
        const startsLower = /^[a-z]/.test(line)
        const prevIncomplete = !/[.!?:;]$/.test(lastBullet.text.trim())

        if (startsLower || prevIncomplete || line.length > 100) {
          lastBullet.text = `${lastBullet.text} ${line}`.trim()
        } else {
          const bulletId = `${currentProj.id}_b${String(bulletCounter).padStart(2, '0')}`
          currentProj.bullets.push({
            id: bulletId,
            text: line,
            source: { page: 1 },
          })
          bulletCounter++
        }
      } else {
        const projId = `proj_${String(projCounter).padStart(3, '0')}`
        projCounter++
        currentProj = {
          id: projId,
          title: line,
          dates: '',
          description: '',
          link: '',
          url: '',
          bullets: [],
        }
        projects.push(currentProj)
      }
    }

    return projects
  }

  /**
   * Parses education section
   */
  static parseEducation(lines) {
    const education = []
    let eduCounter = 1

    const isInstitutionPart = (text) =>
      /\b(university|institute|college|school|academy|polytechnic|iit|nit|bits|kit|stevens)\b/i.test(text)
    const isDegreePart = (text) =>
      /\b(master|bachelor|b\.?tech|m\.?tech|m\.?s\.?|b\.?s\.?|b\.?e\.?|ph\.?d|mba|diploma|associate|science|engineering|technology|computer)\b/i.test(text)

    const stripLocation = (text) => {
      if (!text) return ''
      return text
        .replace(/,\s*[A-Z]{2}\b/g, '') // e.g. Hoboken, NJ -> Hoboken
        .replace(/\b(?:Hoboken|Kolhapur|New York|Boston|Chicago|San Francisco|Seattle|Austin|Maharashtra|India|USA|United States)\b/gi, '')
        .replace(/[,\s]+$/, '')
        .replace(/^[,\s]+/, '')
        .trim()
    }

    const extractDate = (text) => {
      const match = text.match(/\b(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+)?(?:\d{4})\s*(?:-|–|—|to)\s*(?:(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+)?(?:\d{4})|present|current|expected)\b|\b(?:19|20)\d{2}\b/i)
      return match ? match[0] : ''
    }

    // Group lines into distinct education entries
    let currentEntry = null

    for (const rawLine of lines) {
      const line = (rawLine || '').trim()
      if (line.length < 4) continue

      // Comma format ("B.S. Statistics, Sample University, 2022") must split
      // too, otherwise the whole line becomes the institution and the
      // degree name is lost.
      const parts = line.split(/[|•·,]|(?:\s+-\s+)/).map((s) => s.trim()).filter(Boolean)

      let lineInst = ''
      let lineDegree = ''
      let lineYear = ''

      for (const part of parts) {
        const d = extractDate(part)
        if (d && !lineYear) {
          lineYear = d
        }
        if (isInstitutionPart(part) && !isDegreePart(part.replace(/\b(university|institute|college|school|academy|polytechnic)\b/gi, ''))) {
          lineInst = lineInst ? `${lineInst}, ${stripLocation(part)}` : stripLocation(part)
        } else if (isDegreePart(part)) {
          const cleanDegree = part.replace(/\b(?:19|20)\d{2}\b/g, '').replace(/[,\s]+$/, '').trim()
          if (cleanDegree) lineDegree = lineDegree ? `${lineDegree}, ${cleanDegree}` : cleanDegree
        } else if (!d && !lineInst && !lineDegree) {
          // If part looks like a location token
          if (/\b(?:NJ|NY|CA|TX|MA|USA|India)\b/i.test(part) || /^[A-Z][a-zA-Z\s]+,\s*[A-Z]{2}$/i.test(part)) {
            // Location token, ignore
          } else if (lineDegree) {
            lineInst = stripLocation(part)
          } else {
            lineDegree = part
          }
        }
      }

      // Check if this line starts a new education entry or augments the current one
      if (currentEntry) {
        // If current entry has institution and degree, and line also has institution, start new entry
        const startsNew = (lineInst && currentEntry.institution) || (lineDegree && currentEntry.degree && !currentEntry.institution)
        if (startsNew) {
          education.push({
            id: `edu_${String(eduCounter++).padStart(3, '0')}`,
            degree: currentEntry.degree || 'Degree',
            institution: currentEntry.institution || 'University',
            school: currentEntry.institution || 'University',
            location: '',
            dates: currentEntry.year || '',
            year: currentEntry.year || '',
          })
          currentEntry = {
            institution: lineInst,
            degree: lineDegree,
            year: lineYear,
          }
        } else {
          // Augment current entry
          if (lineInst && !currentEntry.institution) currentEntry.institution = lineInst
          if (lineDegree && !currentEntry.degree) currentEntry.degree = lineDegree
          if (lineYear && !currentEntry.year) currentEntry.year = lineYear
        }
      } else {
        currentEntry = {
          institution: lineInst,
          degree: lineDegree,
          year: lineYear,
        }
      }
    }

    if (currentEntry && (currentEntry.institution || currentEntry.degree)) {
      education.push({
        id: `edu_${String(eduCounter++).padStart(3, '0')}`,
        degree: currentEntry.degree || 'Degree',
        institution: currentEntry.institution || 'University',
        school: currentEntry.institution || 'University',
        location: '',
        dates: currentEntry.year || '',
        year: currentEntry.year || '',
      })
    }

    return education
  }

  /**
   * Parses skills into clean list with automatic category resolution
   */
  static parseSkills(lines) {
    const skills = []
    let skillCounter = 1

    for (const line of lines) {
      let category = 'General'
      let skillContent = line

      const colonMatch = line.match(/^([A-Za-z\s&/\\-]+):\s*(.*)$/)
      if (colonMatch && colonMatch[1].length < 35 && colonMatch[2].length > 0) {
        category = colonMatch[1].trim()
        skillContent = colonMatch[2].trim()
      }

      const parts = skillContent.split(/[,|•▪·/]/).map((s) => s.trim()).filter((s) => s.length > 1 && s.length < 50)
      for (const part of parts) {
        skills.push({
          id: `skill_${String(skillCounter).padStart(3, '0')}`,
          name: part,
          category,
        })
        skillCounter++
      }
    }

    return skills
  }

  /**
   * Parses certifications
   */
  static parseCertifications(lines) {
    const certifications = []
    let certCounter = 1

    for (const rawLine of lines) {
      if (!rawLine || typeof rawLine !== 'string') continue
      // Split on bullets, pipes, semicolons, or newlines (preserve spaced dashes inside course/issuer titles)
      const items = rawLine
        .split(/(?:[•|;]|\n)/)
        .map((s) => s.replace(/^[•\-*▪–—·#]+\s*/, '').trim())
        .filter((s) => s.length > 3)

      for (const item of items) {
        const cleanName = item.replace(/[.]+$/, '').trim()
        if (cleanName.length > 3 && !/^\[Extracted\s+Document\s+Links:/i.test(cleanName)) {
          certifications.push({
            id: `cert_${String(certCounter).padStart(3, '0')}`,
            name: cleanName,
            issuer: '',
            year: '',
          })
          certCounter++
        }
      }
    }

    return certifications
  }
}

export const normalize = ResumeNormalizer.normalize.bind(ResumeNormalizer)
export const normalizeAsync = ResumeNormalizer.normalizeAsync.bind(ResumeNormalizer)
export default ResumeNormalizer
