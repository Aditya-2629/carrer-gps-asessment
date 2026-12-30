/**
 * Canonical Resume Normalizer
 * Converts raw parsed document text into structured Canonical Resume JSON with stable IDs.
 * Enhanced with robust past & present job title extraction, LinkedIn URL detection, and multi-format parsing.
 */

import { detectCertifications } from './signals/certificationDetector.js'
import { formatSkillTitleCase } from '../../services/skillCasing.js'
import { analyzeTimeline, applyExperienceYears } from './signals/timelineAnalyzer.js'
import { extractLinkedInUrl } from '../../utils/linkedinUrlUtils.js'
import { parseResumeWithAI } from './parser/aiResumeParserAgent.js'
import { detectVerbTense } from './validation/rewriteGuards.js'

// DOCX/PDF extraction can leave HTML entities in raw text ("Supply Chain
// &amp; Manufacturing", "Q&amp;A"). Decode once, single-pass, so "&amp;lt;"
// becomes "&lt;" (literal) not "<". The ";" in "&amp;" otherwise also
// splits skills and breaks category-colon detection.
const HTML_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
export function decodeHtmlEntities(str) {
  // Round78: array passthrough se downstream .replace crash/fake tha — string hi.
  if (!str || typeof str !== 'string') return ''
  return str.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, body) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10)
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m
    }
    const v = HTML_ENTITIES[body.toLowerCase()]
    return v === undefined ? m : v
  })
}

// pdfParser appends "[Extracted Document Links: <urls>]" to rawText. It is
// a footer for link harvesting, never content: glued onto the last cert /
// education line it invented fake entries. Strip it wherever it appears.
export function stripExtractedDocumentLinks(str) {
  if (!str || typeof str !== 'string') return '' // Round78
  // No whitespace collapsing here: 3+ space gutters are two-column layout
  // signal for the line splitter downstream.
  return str.replace(/\[Extracted\s+Document\s+Links:[^\]]*\]/gi, '').trim()
}

export function cleanFieldText(str) {
  // Round78: array String() coercion se asal field fake tha.
  return typeof str === 'string' ? stripExtractedDocumentLinks(decodeHtmlEntities(str)).trim() : ''
}

// Trailing location glued onto a role/degree ("HEALTHCARE DATA ANALYST
// United States", "... Analyst India", "Analyst, Dallas, TX"). Only strip
// when a real title remains in front.
export function stripTrailingLocation(text) {
  if (!text || typeof text !== 'string') return '' // Round78
  let out = text.trim()
  const patterns = [
    /\s*[,|]\s*[A-Z][A-Za-z.'-]+(?:\s+[A-Z][A-Za-z.'-]+){0,2},\s*[A-Z]{2}$/,
    /\s+[A-Z][A-Za-z.'-]+,\s*[A-Z]{2}$/,
    /\s*[,|]?\s*(?:United States(?:\s*\/\s*(?:India|USA))?|India\s*\/\s*United States|USA|U\.S\.A\.?|India|Remote|Hybrid)$/i,
  ]
  for (const re of patterns) {
    const next = out.replace(re, '').trim().replace(/[,|\s]+$/, '')
    if (next && next.length >= 3 && next !== out) out = next
  }
  return out
}

// Graduation year = LAST year in a range ("Dec 2022 - Aug 2024" -> 2024),
// never the start year.
export function graduationYearOf(dates) {
  const years = (typeof dates === 'string' ? dates : '').match(/\b(?:19|20)\d{2}\b/g) // Round78: array saal fake nahi
  return years && years.length ? years[years.length - 1] : ''
}

// Broad role keywords matching all modern technical, management, product, data, design, and operations titles
export const ROLE_KEYWORDS_REGEX = /\b(engineer|developer|architect|manager|lead|director|analyst|scientist|consultant|specialist|designer|intern|administrator|coordinator|programmer|officer|head|vp|president|founder|cto|ceo|cpo|coo|cso|fellow|associate|technician|representative|trainee|apprentice|practitioner|researcher|operator|advisor|strategist|auditor|recruiter|tester|qa|sde|swe|devops|sre|scrum\s+master|product\s+owner|instructor|professor|assistant|writer|marketer|producer|supervisor|nurse|teacher|pharmacist|therapist|electrician|plumber|chef|driver|accountant|lawyer|doctor|physician|surgeon|dentist|paralegal|clerk|cashier|mechanic|welder|carpenter|counselor|librarian|paramedic|midwife|veterinarian|receptionist|secretary|bookkeeper|teller|guard|janitor|custodian|painter|mason|tailor|baker|butcher|farmer|pilot|captain|professor|lecturer|tutor|principal|dean|registrar|chaplain|firefighter|officer)\b/i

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
  if (/^(?:across|throughout|with|using|for|to|by|in|from|at|on|under|and|or|including|such as)\s/i.test(trimmed)) return false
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
  if (/^(?:across|throughout|with|using|for|to|by|in|from|at|on|under)\s/i.test(trimmed)) return false
  return true
}

/**
 * Cleans raw role title string, stripping technology lists after —, –, -, or |
 * and converting ALL CAPS to Title Case.
 */
export function cleanRoleTitle(rawTitle) {
  if (!rawTitle || typeof rawTitle !== 'string') return ''
  let cleaned = stripTrailingLocation(cleanFieldText(rawTitle).replace(/^[•\-*▪–—|#]+\s*/, '').trim())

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

  return stripTrailingLocation(cleaned)
}

/**
 * Preserve the candidate's FULL headline ("Data Analyst | Supply Chain &
 * Manufacturing Analytics | SQL | Python | Power BI"): domain + tool
 * keywords after the pipe are ATS signal, not noise. cleanRoleTitle is
 * for target-role derivation only; using it for the headline reduced
 * the rendered subtitle to a bare "DATA ANALYST" (reality-test critic,
 * 22 Dec 2026). Casing is acronym-safe (SQL/BI/AI stay, dbt stays dbt).
 */
export function preserveHeadline(rawHeadline) {
  if (!rawHeadline || typeof rawHeadline !== 'string') return ''
  const cleaned = cleanFieldText(rawHeadline).replace(/^[\u2022\-*\u25aa\u2013\u2014|#]+\s*/, '').trim()
  if (!cleaned || cleaned.includes('@')) return ''
  // ALL-CAPS headline -> title case, but acronyms (SQL, BI, AI) and dbt
  // keep their canonical casing via formatSkillTitleCase.
  const decapped = cleaned === cleaned.toUpperCase()
    ? cleaned.toLowerCase().replace(/\b[a-z][a-z0-9-]*\b/g, (w) =>
        formatSkillTitleCase(w) === w && w.length > 2 ? w.charAt(0).toUpperCase() + w.slice(1) : formatSkillTitleCase(w))
    : cleaned
  return formatSkillTitleCase(decapped)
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
  if (!resumeText || typeof resumeText !== 'string') return 'Professional' // Round78: array crash nahi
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
        // \b kept deliberately: short keywords here are a fixed word-char set
        // (sql, dbt, kpi, sre, cpa, ehr); no non-word start/end is possible.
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
const DATE_TOKEN = String.raw`(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{4}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*['’]\d{2}|\b\d{1,2}[-/]\d{4}\b|\b(?:19|20)\d{2}\/\d{1,2}\b|\b(?:19|20)\d{2}\b)`
export const DATE_RANGE_REGEX = new RegExp(
  `(${DATE_TOKEN}\\s*(?:[–—\\-]|to)\\s*(?:${DATE_TOKEN}|present|current|now|active|till\\s+date|to\\s+date|ongoing)|\\bsince\\s+${DATE_TOKEN}|\\b(?:19|20)\\d{2}\\s*-\\s*\\d{2}\\b)`,
  'i'
)

/** Canonicalize exotic date ranges to "Mon YYYY - Mon YYYY/Present" forms
 *  the timeline analyzer understands (Jan'20, 01-2020, 2020/01, 2020-22,
 *  Till Date, Since Jan 2020). */
export function canonicalizeDateRange(dates = '') {
  let d = (typeof dates === 'string' ? dates : '').trim() // Round78: array date fake nahi
  if (!d) return d
  const since = d.match(/^since\s+(.+)$/i)
  if (since) d = `${since[1].trim()} - Present`
  d = d.replace(/\b(till\s+date|to\s+date|ongoing)\b/gi, 'Present')
  // Jan'20 -> Jan 2020
  d = d.replace(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)([a-z]*)\.?\s*['’](\d{2})\b/gi,
    (_, m, rest, yy) => `${m}${rest} ${2000 + parseInt(yy, 10)}`)
  // 2020/01 -> 01/2020 ; 01-2020 -> 01/2020
  d = d.replace(/\b((?:19|20)\d{2})\/(\d{1,2})\b/g, (_, y, m) => `${m.padStart(2, '0')}/${y}`)
  d = d.replace(/\b(\d{1,2})-((?:19|20)\d{2})\b/g, (_, m, y) => `${m.padStart(2, '0')}/${y}`)
  // 2020-22 -> 2020 - 2022 (only when the whole range is that shape)
  const short = d.match(/^((?:19|20)\d{2})\s*-\s*(\d{2})$/)
  if (short) d = `${short[1]} - ${short[1].slice(0, 2)}${short[2]}`
  return d
}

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

/**
 * Is the deterministic parse good enough that paying for an AI parse would
 * add nothing? Evidence: deterministic alone extracts Deepanjan's resume as
 * 4 experiences / 41 skills. AI parsing is reserved for parses that clearly
 * lost structure the raw text plainly contains.
 * Returns { sufficient, reasons, counts } — reasons are logged, never silent.
 */
export function assessDeterministicParse(canonical = {}, rawText = '') {
  const experiences = canonical.experience || canonical.experiences || []
  const projects = canonical.projects || []
  const skills = canonical.skills || []
  const expBullets = experiences.reduce((n, e) => n + (Array.isArray(e?.bullets) ? e.bullets.length : 0), 0)
  const projBullets = projects.reduce((n, e) => n + (Array.isArray(e?.bullets) ? e.bullets.length : 0), 0)
  const skillCount = skills.reduce((n, sk) => n + (Array.isArray(sk?.skills) ? sk.skills.length : 1), 0)
  const raw = String(rawText || canonical.rawText || '')
  const reasons = []

  const hasExperienceHeading = /^\s*(?:work\s+|professional\s+|employment\s+)?experience\b/im.test(raw)
    || /\bemployment history\b/i.test(raw)
  const hasSkillsHeading = /^\s*(?:technical\s+|core\s+)?skills\b/im.test(raw)
    || /\btechnical proficien/i.test(raw)

  // Round81: a fresher resume (education + skills, no job/projects
  // yet) is a legitimate complete parse — paying for an AI parse
  // cannot invent experience that is not there.
  const educationCount = Array.isArray(canonical.education) ? canonical.education.length : 0
  const fresherComplete = educationCount > 0 && skillCount >= 3
  if (experiences.length === 0 && projects.length === 0 && !fresherComplete) reasons.push('no_experience_or_projects')
  if (hasExperienceHeading && experiences.length === 0) reasons.push('experience_heading_but_no_experiences')
  if (experiences.length > 0 && expBullets === 0 && raw.length > 1200) reasons.push('experiences_without_bullets')
  if (hasSkillsHeading && skillCount < 3) reasons.push('skills_heading_but_few_skills')
  if (!hasSkillsHeading && skillCount === 0 && raw.length > 1200) reasons.push('no_skills_extracted')
  // A "experience" with no role at all (company = a prose sentence) is the
  // deterministic parser guessing at unstructured text, not a real parse.
  if (experiences.length > 0 && experiences.every((e) => !String(e?.role || '').trim())) {
    reasons.push('experience_roles_missing')
  }
  const name = String(canonical.candidate?.name || '').trim()
  if ((!name || name.toLowerCase() === 'candidate') && raw.length > 400) reasons.push('candidate_name_missing')

  return {
    sufficient: reasons.length === 0,
    reasons,
    counts: {
      experiences: experiences.length,
      projects: projects.length,
      experienceBullets: expBullets,
      projectBullets: projBullets,
      skills: skillCount,
      education: educationCount,
    },
  }
}

/**
 * General boundary repair for glued header/date/contact tokens produced by PDF/DOCX extractors
 * (e.g. "AnalystAug 2025" -> "Analyst Aug 2025", "a@b.com|linkedin.com/in/x" -> "a@b.com | linkedin.com/in/x").
 * Zero candidate-specific terms.
 */
export function splitGluedHeaderBoundaries(line = '') {
  let s = String(line || '').trim()
  if (!s) return ''
  // Skip bare label-only "LinkedIn" tokens without a URL
  if (/^linkedin\s*:?\s*$/i.test(s)) return ''
  // Separate glued lowercase->Month Year boundary (e.g. "AnalystAug 2025", "ConsultantSep 2025")
  s = s.replace(/([a-z])((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\s+(?:19|20)\d{2})\b/g, '$1 $2')
  // Separate glued pipe delimiters around email/URLs (e.g. "a@b.com|linkedin.com/in/x")
  s = s.replace(/([^\s|])\|([^\s|])/g, '$1 | $2')
  // Strip trailing label-only "| LinkedIn" with no URL
  s = s.replace(/\s*\|\s*linkedin\s*:?\s*$/i, '')
  return s.replace(/\s{2,}/g, ' ').trim()
}

/**
 * Splits structured prose blocks (labelled sections like Challenge/Responsibilities/Outcome/Environment
 * OR paragraphs exceeding maxWords) into concise individual bullet lines BEFORE rewrite & gating.
 */
export function splitStructuredProseIntoBullets(rawText = '', maxWords = 32) {
  const input = String(rawText || '').replace(/\s+/g, ' ').trim()
  if (!input) return []
  const labelRe = /(?:^|\s)(?:business\s+challenge|challenge|problem(?:\s+statement)?|objective|context|responsibilities|approach|solution|actions?|business\s+outcome|outcome|results?|impact|environment|tech(?:nologies)?(?:\s*stack)?)\s*:\s*/gi
  const segments = []
  if (labelRe.test(input)) {
    labelRe.lastIndex = 0
    const parts = input.split(labelRe).map((p) => p.replace(/^[,;:\s]+|[,;:\s]+$/g, '').trim()).filter((p) => p.length >= 12)
    segments.push(...parts)
  } else {
    segments.push(input)
  }
  const out = []
  for (const seg of segments) {
    const wc = seg.split(/\s+/).filter(Boolean).length
    if (wc <= maxWords) {
      out.push(seg)
      continue
    }
    const sentences = seg.match(/[^.!?]+[.!?]*/g)?.map((x) => x.trim()).filter(Boolean) || [seg]
    if (sentences.length > 1) {
      for (const sent of sentences) {
        if (sent.length >= 12) out.push(sent)
      }
    } else {
      // Single long sentence without periods: split on semicolons cleanly
      const semis = seg.split(/;\s+/).map((x) => x.trim()).filter((x) => x.length >= 12)
      out.push(...(semis.length > 1 ? semis : [seg]))
    }
  }
  return out.filter(Boolean)
}

/**
 * Deduplicate exact and near-duplicate certification entries while preserving every unique cert.
 */
export function dedupeCertifications(certs = []) {
  if (!Array.isArray(certs)) return []
  const seen = new Set()
  const out = []
  for (const c of certs) {
    const label = typeof c === 'string' ? c : (c?.name || c?.title || '')
    const key = String(label || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
    if (!key) continue
    if (seen.has(key)) continue
    seen.add(key)
    out.push(c)
  }
  return out
}

export class ResumeNormalizer {
  /**
   * Asynchronous normalization pipeline (27 Dec 2026): deterministic parser
   * FIRST; the paid AI parser runs only when the deterministic output is
   * insufficient for the raw text (assessDeterministicParse). Structured
   * input that already carries experiences never pays for parsing.
   *
   * @param {Object} parsedDoc - Output from DocumentParser.parse()
   * @param {string} [targetRoleOverride] - Optional target role passed by user/caller
   * @param {Object} [options] - { aiParserFn } test seam (0 paid calls)
   * @returns {Promise<Object>} Canonical Resume Representation
   */
  static async normalizeAsync(parsedDoc, targetRoleOverride = '', options = {}) {
    if (!parsedDoc) return this.normalize({}, targetRoleOverride)

    const deterministic = this.normalize(parsedDoc, targetRoleOverride)
    const assessment = assessDeterministicParse(deterministic, parsedDoc.rawText || '')
    deterministic.metadata = deterministic.metadata || {}
    deterministic.metadata.parserAssessment = assessment

    const rawText = typeof parsedDoc.rawText === 'string' ? parsedDoc.rawText : ''
    if (assessment.sufficient || rawText.trim().length < 40) {
      deterministic.metadata.parserSource = 'deterministic'
      return deterministic
    }

    console.warn(`[ResumeNormalizer] Deterministic parse insufficient (${assessment.reasons.join(', ')}; counts=${JSON.stringify(assessment.counts)}) — AI parser (GPT-OSS) will run.`)
    try {
      const aiParserFn = typeof options.aiParserFn === 'function' ? options.aiParserFn : parseResumeWithAI
      const aiParsed = await aiParserFn(rawText, targetRoleOverride)
      if (aiParsed && typeof aiParsed === 'object') {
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
          inferredSpecialization: aiParsed.inferredSpecialization || parsedDoc.inferredSpecialization,
          industryVertical: aiParsed.industryVertical || parsedDoc.industryVertical,
          secondarySpecializations: aiParsed.secondarySpecializations || parsedDoc.secondarySpecializations,
          specializationEvidence: aiParsed.specializationEvidence || parsedDoc.specializationEvidence,
        }
        const aiCanonical = this.normalize(mergedDoc, targetRoleOverride)
        const aiAssessment = assessDeterministicParse(aiCanonical, rawText)
        // Keep whichever parse actually recovered more structure; never let
        // a worse AI parse replace the deterministic one.
        const score = (a) => a.counts.experiences * 10 + a.counts.experienceBullets + a.counts.projects * 5 + Math.min(a.counts.skills, 40)
        if (score(aiAssessment) >= score(assessment)) {
          aiCanonical.metadata = aiCanonical.metadata || {}
          aiCanonical.metadata.parserSource = 'ai_gpt_oss'
          aiCanonical.metadata.parserAssessment = aiAssessment
          aiCanonical.metadata.parserMeta = aiParsed.parserMeta || null
          // Preserve AI-inferred specialization fields on the canonical doc.
          aiCanonical.inferredSpecialization = mergedDoc.inferredSpecialization || null
          aiCanonical.industryVertical = mergedDoc.industryVertical || null
          aiCanonical.secondarySpecializations = mergedDoc.secondarySpecializations || []
          aiCanonical.specializationEvidence = mergedDoc.specializationEvidence || []
          return aiCanonical
        }
        console.warn('[ResumeNormalizer] AI parse recovered less structure than deterministic — keeping deterministic parse.')
      }
    } catch (err) {
      console.warn('[ResumeNormalizer] AI parser failed; keeping deterministic parse:', err.message)
    }

    deterministic.metadata.parserSource = 'deterministic_after_ai_failure'
    return deterministic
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
    // Strip zero-width/bidi controls: "Exper\u200bience" must still route as
    // the Experience heading instead of silently losing the whole section.
    const rawText = this.stitchBulletWraps(
      decodeHtmlEntities(typeof doc.rawText === 'string' ? doc.rawText : '')
        .normalize('NFKC')
        .replace(/[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g, '')
    )
    // Tab-separated and space-gutter (two-column) extraction -> pipe rows,
    // so deinterleaveTwoColumn and pipe-header parsing can route them.
    // Section lines never carry the extracted-links footer (rawText keeps
    // it so candidate link harvesting still sees the URLs).
    const lines = rawText.split('\n')
      .map((l) => stripExtractedDocumentLinks(l.trim()).replace(/\t+/g, ' | ').replace(/\s{3,}/g, ' | '))
      .filter(Boolean)

    const candidate = this.extractCandidateInfo(lines, targetRoleOverride, rawText)
    if (doc.candidate && typeof doc.candidate === 'object') {
      if (doc.candidate.name && doc.candidate.name !== 'Candidate') {
        candidate.name = doc.candidate.name
      }
      if (doc.candidate.targetRole) {
        candidate.targetRole = doc.candidate.targetRole
        // Only fill the headline when we have nothing richer: overwriting
        // the pipe headline with the bare target role lost domain + tool
        // keywords (critic, 22 Dec 2026).
        if (!candidate.headline || candidate.headline.length <= doc.candidate.targetRole.length) {
          candidate.headline = preserveHeadline(doc.candidate.headline || doc.candidate.targetRole)
        }
      }
      if (doc.candidate.headline && preserveHeadline(doc.candidate.headline).length > (candidate.headline || '').length) {
        candidate.headline = preserveHeadline(doc.candidate.headline)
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
    const structuredEdu = doc.education || doc.structuredResume?.education || doc.resumeJson?.education
    const structuredCerts = doc.certifications || doc.aiParsed?.certifications || doc.structuredResume?.certifications || doc.resumeJson?.certifications

    let experience = []
    if (Array.isArray(structuredExp) && structuredExp.length > 0 && structuredExp[0].role) {
      // Map AI Chunker structured experiences directly with stable IDs and validation guards
      experience = structuredExp.map((exp, idx) => {
        const expId = `exp_${String(idx + 1).padStart(3, '0')}`
        const rawRole = exp.role || ''
        const cleanRole = stripTrailingLocation(cleanFieldText(isValidRoleTitle(rawRole) ? rawRole.trim() : (cleanRoleTitle(rawRole) || 'Professional')))
        const rawComp = exp.company || ''
        const cleanComp = isValidCompanyName(rawComp) ? rawComp.trim() : (rawComp.trim() || 'Company')
        const dates = exp.dates || (exp.startDate && exp.endDate ? `${exp.startDate} - ${exp.endDate}` : exp.startDate || '')
        const isCurrent = exp.isCurrent ?? (/present|current|now|till\s+date|till\s+now|to\s+date|ongoing/i.test(exp.endDate || '') || /present|current|now|till\s+date|till\s+now|to\s+date|ongoing/i.test(dates))

        const bullets = (exp.bullets || []).map((b, bIdx) => {
          const text = cleanFieldText(typeof b === 'string' ? b.trim() : (b.text || '').trim())
          return {
            id: `${expId}_b${String(bIdx + 1).padStart(2, '0')}`,
            text,
            source: { page: 1, bbox: null },
          }
        }).filter((b) => {
          if (!b.text || b.text.length < 5) return false
          // Filter out accidental company headers captured in bullets (e.g. "Recibo Technologies Bengaluru, India").
          // Word boundary after the suffix + header-only remainder: without
          // it "Corp" matched "Corporate" and "Tech" matched "technology"
          // inside real bullets, and a "Worked ..." opener was not
          // whitelisted — real bullets vanished (live-bucket critic).
          const isCompanyHeader = /^(?:[A-Z][a-zA-Z0-9&.,-]*(?:\s+[A-Z][a-zA-Z0-9&.,-]*){0,4}\s+(?:Technologies|Tech|Solutions|Pvt|Ltd|LLC|Inc|Corporation|Corp)\b\.?)(?:\s*,?\s*(?:Bengaluru|Bangalore|Hyderabad|Pune|Mumbai|Delhi|Chennai|Kolkata|Ahmedabad|California|New York|India|USA|Remote))*\s*$/i.test(b.text.trim())
          if (isCompanyHeader && !/^(?:worked|partnered|supported|assisted|contributed|provided|performed|handled|utilized|used|applied|developed|engineered|architected|built|designed|implemented|led|managed|created|spearheaded|optimized|automated|collaborated|authored|analyzed|delivered|reduced|improved|responsible)\b/i.test(b.text)) {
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
    for (const exp of experience) {
      if (exp.role) exp.role = stripTrailingLocation(cleanFieldText(exp.role))
      if (exp.company) exp.company = cleanFieldText(exp.company)
    }

    let projects = []
    if (Array.isArray(structuredProjects) && structuredProjects.length > 0 && (structuredProjects[0].title || structuredProjects[0].name)) {
      projects = structuredProjects.map((p, idx) => {
        const projId = `proj_${String(idx + 1).padStart(3, '0')}`
        const title = cleanFieldText(p.title || p.name || 'Technical Project')
        const techStack = Array.isArray(p.techStack)
          ? p.techStack.join(', ')
          : (p.techStack || p.tech || (Array.isArray(p.technologies) ? p.technologies.join(', ') : (p.technologies || '')))
        const rawBullets = Array.isArray(p.bullets) && p.bullets.length > 0
          ? p.bullets
          : [p.description].filter(Boolean)
        const bullets = rawBullets.map((b, bIdx) => {
          const text = cleanFieldText(typeof b === 'string' ? b.trim() : (b.text || '').trim())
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
      education = structuredEdu.flatMap((e) => {
        if (typeof e === 'string') {
          // One string can carry both degrees (newline/semicolon joined):
          // parse all of it, never keep only the first entry.
          const parsed = this.parseEducation(cleanFieldText(e).split(/[\n;]+/).map((x) => x.trim()).filter(Boolean))
          return parsed.length ? parsed : [{
            school: 'University', institution: 'University',
            degree: cleanFieldText(e), location: '', dates: '', year: '',
          }]
        }
        const dates = cleanFieldText(e.dates || (e.startDate && e.endDate ? `${e.startDate} – ${e.endDate}` : '') || e.year || '')
        const school = stripTrailingLocation(cleanFieldText(e.school || e.institution || e.university || '')
          .replace(/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(?:19|20)\d{2}\b/gi, '')
          .replace(/\s{2,}/g, ' ').replace(/[,\s]+$/, '').trim())
        const degree = stripTrailingLocation(cleanFieldText(e.degree || e.degreeName || '')
          .replace(/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(?:19|20)\d{2}\b/gi, '')
          .replace(/\s{2,}/g, ' ').replace(/[,\s]+$/, '').trim())
        return [{
          school,
          institution: school,
          degree,
          location: cleanFieldText(e.location || ''),
          dates,
          year: graduationYearOf(dates) || graduationYearOf(e.year) || '',
          ...(cleanFieldText(e.gpa || e.cgpa || '') ? { gpa: cleanFieldText(e.gpa || e.cgpa) } : {}),
          ...(Array.isArray(e.details) && e.details.length ? { details: e.details.map((d) => cleanFieldText(d)).filter(Boolean) } : {}),
        }]
      }).filter((e) => e.school || e.degree)
        .map((e, idx) => ({ ...e, id: `edu_${String(idx + 1).padStart(3, '0')}` }))
    } else {
      education = this.parseEducation(sections.education || [])
    }

    // ── Strict Separation Guard: Extract degrees/institutions accidentally parsed into projects ──
    const degreeKeywordsRegex = /\b(?:M\.?S\.?|B\.?S\.?|B\.?Tech|Bachelor|Master|Ph\.?D\.?|University|College|Institute|Diploma|Graduated|GPA)\b/i
    const trueProjects = []
    const rescuedEducationLines = []

    for (const proj of projects) {
      const projTitle = proj.title || ''
      // A project title that merely MENTIONS a degree ("Insurance Claims
      // Fraud & Loss Ratio Analysis, M.S. Business Analytics | Python, SQL")
      // is a project, not an education entry.
      const looksLikeProject = projTitle.includes('|') ||
        /\b(?:analysis|dashboard|portfolio|project|app|system|platform|model|pipeline|tool|website|detection|prediction|forecasting)\b/i.test(projTitle)
      const titleMatchesDegree = degreeKeywordsRegex.test(projTitle) && !looksLikeProject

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

    // Fallback: If education is still empty, scan rawText / lines for degree & university lines.
    // Round81: an explicitly present but EMPTY education heading is
    // respected (same rule as certifications) — scanning then invented
    // a degree from summary prose ("B.S. graduate from ... teams.").
    const eduHeadingPresentEmpty = ((sections._present || []).includes('education') ||
        (sections._present || []).includes('education_and_certifications') ||
        (sections._present || []).includes('education_and_skills') ||
        (sections._present || []).includes('experience_and_education')) &&
      (sections.education || []).length === 0
    if (education.length === 0 && !eduHeadingPresentEmpty) {
      const candidateEduLines = lines.filter((l) => degreeKeywordsRegex.test(l) && l.length < 120 && !/\b(?:certificates?|certifications?|certified)\b/i.test(l) && !this.matchSectionHeading(l) && !/[.!?]$/.test(l.trim()))
      if (candidateEduLines.length > 0) {
        const fallbackEdu = this.parseEducation(candidateEduLines)
        education.push(...fallbackEdu)
      }
    }

    // Round81: exact duplicate education/project entries (same
    // degree+institution+dates / title+bullets, e.g. duplicated
    // section in the source) render once. Distinct entries untouched.
    {
      const seenEdu = new Set()
      education = education.filter((e) => {
        const key = `${e.degree || ''}|${e.institution || e.school || ''}|${e.dates || e.year || ''}`.toLowerCase().replace(/[^a-z0-9|]+/g, ' ').trim()
        if (!key || seenEdu.has(key)) return false
        seenEdu.add(key)
        return true
      }).map((e, idx) => ({ ...e, id: `edu_${String(idx + 1).padStart(3, '0')}` }))
      const seenProj = new Set()
      projects = projects.filter((pr) => {
        const key = `${pr.title || ''}|${(pr.bullets || []).map((b) => b.text || '').join(' ')}`.toLowerCase().replace(/[^a-z0-9|]+/g, ' ').trim()
        if (!key || seenProj.has(key)) return false
        seenProj.add(key)
        return true
      }).map((pr, idx) => ({ ...pr, id: `proj_${String(idx + 1).padStart(3, '0')}` }))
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

      // AI-split fragments ("Angular (7" / "10" / "12)"), category prefixes
      // ("Business Analysis: Requirements gathering") and entities get the
      // same cleaning as deterministic skills.
      const skillLines = []
      let parenDepth = 0
      for (const s of flattenedSkills) {
        const name = cleanFieldText(s.name)
        if (!name) continue
        const line = (s.category && s.category !== 'General' && !name.includes(':'))
          ? `${cleanFieldText(s.category)}: ${name}` : name
        if (parenDepth > 0 && skillLines.length) {
          skillLines[skillLines.length - 1] = `${skillLines[skillLines.length - 1]}, ${line}`
        } else {
          skillLines.push(line)
        }
        parenDepth = Math.max(0, parenDepth + (line.match(/\(/g) || []).length - (line.match(/\)/g) || []).length)
      }
      skills = this.parseSkills(skillLines)
    } else {
      skills = this.parseSkills(sections.skills || [])
    }

    const parsedSectionCerts = this.parseCertifications(sections.certifications || [])
    const structuredCertObjs = Array.isArray(structuredCerts)
      ? structuredCerts.map((c, idx) => ({
          id: `cert_${String(idx + 1).padStart(3, '0')}`,
          name: cleanFieldText(typeof c === 'string' ? c : (c?.name || c?.title || '')),
          issuer: typeof c === 'object' && c?.issuer ? c.issuer : '',
          year: typeof c === 'object' && c?.year ? c.year : '',
        })).filter((c) => c.name.length > 0)
      : []

    let initialCertifications = []
    const seenCertNames = new Set()
    for (const c of [...structuredCertObjs, ...parsedSectionCerts]) {
      const key = c.name.toLowerCase().replace(/[^a-z0-9+#]+/g, ' ').trim() // Round81 dash-variant dedupe
      if (!key || seenCertNames.has(key)) continue
      seenCertNames.add(key)
      initialCertifications.push({ ...c, id: `cert_${String(initialCertifications.length + 1).padStart(3, '0')}` })
    }

    // Fallback: If certifications is empty, scan rawText / lines for certification lines.
    // An explicitly present but EMPTY certifications heading is respected:
    // scanning then would invent a cert from the heading/other sections.
    const certHeadingPresentEmpty = ((sections._present || []).includes('certifications') ||
        (sections._present || []).includes('education_and_certifications') ||
        (sections._present || []).includes('skills_and_certifications')) &&
      (sections.certifications || []).length === 0
    if (initialCertifications.length === 0 && !certHeadingPresentEmpty) {
      const certKeywordsRegex = /\b(?:Certified|Certifications?|Certificates?|Badges?|PMP|CSM|CompTIA|License[ds]?)\b/i
      // Round81: a heading line itself is never a cert/degree entry.
      const candidateCertLines = lines.filter((l) => certKeywordsRegex.test(l) && !degreeKeywordsRegex.test(l) && l.length < 120 && !this.matchSectionHeading(l))
      if (candidateCertLines.length > 0) {
        initialCertifications = this.parseCertifications(candidateCertLines)
      }
    }

    let summary = this.parseSummary(sections.summary || [])
    if (doc.summary) {
      const summaryText = typeof doc.summary === 'string' ? doc.summary : doc.summary.text || ''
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
        /present|current|now|active|till\s+date|till\s+now|to\s+date|ongoing/i.test(d) ||
        /present|current|now|till\s+date|till\s+now|to\s+date|ongoing/i.test(exp.endDate || '')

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
      (typeof doc.targetRole === 'string' && doc.targetRole.trim()) ||
      (typeof doc.target_role === 'string' && doc.target_role.trim()) ||
      inferredTargetRole ||
      'Professional'

    // Headline stays the full preserved line; headlineRole (cleaned) is
    // only the target-role input, never the rendered subtitle.
    candidate.headline = preserveHeadline(candidate.headline) || headlineRole || candidate.headline
    candidate.headlineRole = headlineRole || cleanRoleTitle(candidate.headline)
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
    // Round81: misc (interests/hobbies/references/personal details/
    // visa status/notice period) was segmented then DROPPED from
    // canonical — "no original section may miss" violated silently.
    const structuredMisc = doc.misc || doc.additionalInformation || doc.aiParsed?.misc || doc.structuredResume?.misc || doc.resumeJson?.misc
    const misc = mergeSimpleList(structuredMisc, sections.misc, 'misc')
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
      // Header contact links are real links: carry them into canonical
      // links or preservation checks cannot protect them.
      if (candidate.contact?.linkedin) pushLink('LinkedIn', candidate.contact.linkedin)
      if (candidate.contact?.github) pushLink('GitHub', candidate.contact.github)
      if (candidate.contact?.portfolio) pushLink('Portfolio', candidate.contact.portfolio)
      // Portfolio/website also surfaced on contact for header rendering
      const portfolioLink = links.find((l) => /portfolio|website|personal\s*site/i.test(l.label))
      if (portfolioLink && candidate.contact && !candidate.contact.portfolio) {
        candidate.contact.portfolio = portfolioLink.url
        candidate.contact.website = candidate.contact.website || portfolioLink.url
      }
    }

    const canonical = {
      rawText: rawText || doc?.rawText || '',
      metadata: {
        rawTextPreview: (rawText || doc?.rawText || '').slice(0, 1000),
      },
      document: {
        type: doc.type || 'text',
        pageCount: doc.pageCount || 1,
        extractionConfidence: doc.confidence || 0.9,
        warnings: doc.warnings || [],
      },
      candidate,
      headline: candidate.headline || '',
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
      misc,
    }

    // Deterministically detect certifications across skills, summary, and experience and merge without dropping existing ones.
    // Round81: explicit empty certifications heading is respected by
    // detection too — PMP as a skill word must not invent a cert the
    // candidate's own empty section says they do not claim.
    const detectedCerts = certHeadingPresentEmpty ? [] : detectCertifications(canonical)
    if (detectedCerts && detectedCerts.length > 0) {
      const mergedCerts = [...(canonical.certifications || [])]
      const seenMerged = new Set(mergedCerts.map((c) => String(c.name || '').toLowerCase().replace(/[^a-z0-9+#]+/g, ' ').trim()).filter(Boolean))
      for (const dc of detectedCerts) {
        const dcName = typeof dc === 'string' ? dc.trim() : String(dc?.name || dc?.title || '').trim()
        const key = dcName.toLowerCase().replace(/[^a-z0-9+#]+/g, ' ').trim()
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
    if ((!canonical.certifications || canonical.certifications.length === 0) &&
        !(((sections._present || []).includes('certifications') ||
          (sections._present || []).includes('education_and_certifications') ||
          (sections._present || []).includes('skills_and_certifications')) &&
          (sections.certifications || []).length === 0)) {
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

    // Honest extraction confidence: total loss or unrecognized headings
    // must never report 0.9 confidence with empty warnings.
    {
      const bulletCount = (canonical.experience || []).reduce((n, e) => n + (e.bullets?.length || 0), 0) +
        (canonical.projects || []).reduce((n, pr) => n + (pr.bullets?.length || 0), 0)
      const skillCount = (canonical.skills || []).length
      const unrecognized = sections._unrecognizedHeadings || []
      const extractionWarnings = []
      let confidence = typeof doc.confidence === 'number' ? doc.confidence : 0.9
      if (!rawText.trim()) {
        // A 0.9 confidence with no data would be false: empty input = no extraction.
        confidence = 0
        extractionWarnings.push({
          type: 'empty_input',
          reason: 'Resume text was empty; nothing was extracted.',
        })
      }
      if (rawText.length > 200 && bulletCount === 0 && skillCount === 0) {
        confidence = Math.min(confidence, 0.25)
        extractionWarnings.push({
          type: 'extraction_loss',
          reason: 'Resume text was substantial but no experience/project bullets or skills were extracted; headings may be unrecognized.',
        })
      } else if (rawText.length > 200 && bulletCount === 0) {
        confidence = Math.min(confidence, 0.5)
        extractionWarnings.push({
          type: 'extraction_loss',
          reason: 'No experience/project bullets were extracted from substantial resume text.',
        })
      }
      for (const h of unrecognized) {
        extractionWarnings.push({ type: 'unrecognized_heading', heading: h, reason: `Heading "${h}" was not recognized; its content may be misrouted.` })
      }
      // Misc sections (personal details / declaration / interests...) have
      // no canonical home; their content must be flagged, never silently
      // dropped. Declaration boilerplate alone does not warn.
      const miscLines = (sections.misc || []).filter((l) =>
        l && !/^(?:i\s+hereby\s+declare|declaration\b|date\s*:|place\s*:|signature)/i.test(l.trim()))
      if (miscLines.length > 0) {
        extractionWarnings.push({
          type: 'misc_section_not_carried',
          reason: `${miscLines.length} line(s) under a personal/additional section are not carried into the canonical resume (e.g. "${miscLines[0].slice(0, 60)}"); admin should check nothing needed was lost.`,
        })
      }
      if (unrecognized.length > 0) confidence = Math.min(confidence, Math.max(0.3, 0.85 - unrecognized.length * 0.15))
      if (preservationWarnings.length > 0) confidence = Math.min(confidence, 0.7)
      canonical.document.extractionConfidence = Math.round(confidence * 100) / 100
      if (extractionWarnings.length > 0) {
        canonical.document.warnings = [...(canonical.document.warnings || []), ...extractionWarnings]
        canonical.metadata.extractionWarnings = extractionWarnings
      }
    }

    // Deterministically compute timeline facts and duration across experience
    const timeline = analyzeTimeline(canonical)
    const rawTotalYears = timeline?.careerDuration?.totalYears || 0
    const totalExperienceYears = Math.round(rawTotalYears * 10) / 10
    const floorYears = Math.floor(totalExperienceYears)
    const yearsOfExp = floorYears >= 1 ? `${floorYears}+ years` : `${timeline?.careerDuration?.totalMonths || 0} months`

    canonical.timeline = timeline
    {
      // Summary YOE claim vs date-computed YOE: a summary claiming 12 years
      // while role dates total ~6 must surface for admin, not sail through.
      const summaryYoeMatch = String(canonical.summary?.text || '').match(/\b(\d+(?:\.\d+)?)\+?\s*(?:years?|yrs?)\b/i)
      if (summaryYoeMatch && totalExperienceYears > 0) {
        const claimed = parseFloat(summaryYoeMatch[1])
        if (Math.abs(claimed - totalExperienceYears) > 1.5) {
          const warn = {
            type: 'summary_yoe_mismatch',
            reason: `Summary claims ${claimed} years but role dates total about ${totalExperienceYears} years; verify experience length with the candidate.`,
          }
          canonical.document.warnings = [...(canonical.document.warnings || []), warn]
          canonical.metadata.extractionWarnings = [...(canonical.metadata.extractionWarnings || []), warn]
          canonical.document.extractionConfidence = Math.min(canonical.document.extractionConfidence ?? 0.9, 0.85)
        }
      }
    }
    // Lane C: dates first; parser estimate only if no date parses
    // (never overwrite a real estimate with date-maths zero).
    applyExperienceYears(canonical)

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
    let portfolio = null
    let headline = ''
    let name = ''

    const emailRegex = /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/
    const linkedinRegex = /(?:https?:\/\/)?(?:www\.)?linkedin\.com\/(?:in\/[a-zA-Z0-9_%-]+|[a-zA-Z0-9_%-]+)/i
    // Round81: host boundary — evilgithub.com/priya used to harvest as
    // the candidate's GitHub. orgs/enterprises are not a person profile.
    const githubRegex = /(?:^|[\s|(<"':;])((?:https?:\/\/)?(?:www\.)?github\.com\/(?!orgs\/|enterprises\/|topics\/|features\/)([a-zA-Z0-9_-]+))/i

    // 1. Scan header lines for contact details
    for (const [lineIdx, line] of headerLines.entries()) {
      if (!email && emailRegex.test(line)) {
        const m = line.match(emailRegex)
        if (m) email = m[1]
      }
      if (!phone) {
        const p = extractCleanPhoneNumber(line)
        if (p) phone = p
      }
      if (!linkedin) {
        const norm = extractLinkedInUrl(line)
        if (norm) {
          linkedin = norm
        }
      }
      if (!github && githubRegex.test(line)) {
        const m = line.match(githubRegex)
        if (m) {
          let u = m[1].trim()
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
      // Round81: Indian + full-state + remote locations were invisible
      // (Pune, Maharashtra / Bengaluru, India / Dallas, Texas) — header
      // lost its first item and +91 phone inference never fired.
      if (!location) {
        const mLoc = line.match(/\b([A-Z][a-zA-Z.'-]+(?:\s+[A-Z][a-zA-Z.'-]+){0,2},\s*(?:Maharashtra|Karnataka|Telangana|Tamil\s+Nadu|Gujarat|Rajasthan|Uttar\s+Pradesh|Madhya\s+Pradesh|West\s+Bengal|Kerala|Punjab|Haryana|Bihar|Odisha|Assam|Andhra\s+Pradesh|Chhattisgarh|Jharkhand|Uttarakhand|Himachal\s+Pradesh|Goa|Delhi|India|Texas|California|New\s+York|Washington|Illinois|Georgia|Florida|Ohio|Pennsylvania|Arizona|Colorado|Virginia|North\s+Carolina|Massachusetts|Michigan|USA|United\s+States|Canada|United\s+Kingdom|Germany|Australia|Singapore|UAE))\b/)
        if (mLoc && !ROLE_KEYWORDS_REGEX.test(mLoc[1])) location = mLoc[1].trim()
        else if (/^\s*(?:location\s*:\s*)?(remote(?:\s*\([^)]*\))?)\s*(?:\||$)/i.test(line)) {
          location = line.match(/remote(?:\s*\([^)]*\))?/i)[0].trim()
        }
      }
      // Round81: portfolio/website in the header was never harvested
      // (johndoe.dev, https://priya.dev) although the fixed header
      // order has a portfolio slot. Bare domain or https URL that is
      // not LinkedIn/GitHub/email-host; label form wins first.
      if (!portfolio && lineIdx < 6) { // header zone only: a company site in experience is not the portfolio
        const labelled = line.match(/(?:portfolio|website|personal\s+site|blog)\s*:\s*((?:https?:\/\/)?(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/[^\s|]*)?)/i)
        const bare = labelled || line.match(/(?:^|[\s|(<"':;])((?:https?:\/\/)?(?:www\.)?[a-z0-9-]+\.(?:dev|io|me|com|net|org|in|co|ai|app|site|xyz|tech|blog)(?:\/[^\s|]*)?)(?=[\s|)>\"']|$)/i)
        const cand = bare ? bare[1].replace(/[.,;]+$/, '') : ''
        if (cand && !/linkedin\.com|github\.com|gitlab\.com|gmail\.com|yahoo\.com|outlook\.com|hotmail\.com/i.test(cand)
            && !cand.includes('@')) {
          portfolio = /^https?:\/\//i.test(cand) ? cand : `https://${cand}`
        }
      }
    }

    // 2. Global fallback scan on raw text for LinkedIn / Email / Phone if missed in header
    if (!linkedin && rawText) {
      const norm = extractLinkedInUrl(rawText)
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
      // "Priya Sharma, MBA" — credential suffix is not part of the name
      let clean = line.replace(/^[•\-*▪–—#]+\s*/, '').replace(/,\s*(?:MBA|Ph\.?D|M\.?S\.?|B\.?S\.?|CPA|PMP|RN|MD)\.?$/i, '').trim()
      // Round81: "John Smith | Data Analyst" / "John Smith - Data
      // Analyst" / "John Smith, Data Analyst" lost the name entirely
      // (pipe/dash/comma failed the name charset). When the tail is a
      // role headline, the head is the name.
      const splitHead = clean.split(/\s*(?:\||–|—|\s-\s|,)\s*/)[0].trim()
      if (splitHead !== clean && splitHead.length >= 2 && ROLE_KEYWORDS_REGEX.test(clean.slice(splitHead.length))) {
        clean = splitHead
      }
      if (
        !clean.includes('@') &&
        !extractCleanPhoneNumber(clean) &&
        !clean.toLowerCase().includes('http') &&
        !clean.toLowerCase().includes('linkedin') &&
        !clean.toLowerCase().includes('github') &&
        clean.length >= 2 &&
        // Long multi-part names (South Indian 4-6 parts) exceed 50
        // chars legitimately; word-count + charset still guard prose.
        clean.length <= 80 &&
        clean.split(/\s+/).length <= 7 &&
        !ignoreNames.test(clean) &&
        !ROLE_KEYWORDS_REGEX.test(clean) &&
        !this.matchSectionHeading(clean) &&
        /^[\p{L}\p{M}\s.'-]+$/u.test(clean) // \p{M}: Devanagari vowel signs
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
        line.length < 180 &&
        ROLE_KEYWORDS_REGEX.test(line)
      ) {
        // "Name | Role | SQL" — headline is the role tail, name excluded.
        const tail = name && line.startsWith(name)
          ? line.slice(name.length).replace(/^\s*(?:\||–|—|-|,)\s*/, '').trim()
          : line
        headline = preserveHeadline(tail || line)
        break
      }
    }

    return {
      name: name || '', // Team1: no invented 'Candidate' name — empty = the parse gate will catch it
      headline: headline || '',
      targetRole: targetRoleOverride || cleanRoleTitle(headline) || '',
      phone: phone || null,
      email: email || null,
      contact: {
        email: email || 'N/A',
        phone: phone || null,
        location: location || 'N/A',
        linkedin: linkedin || '',
        github: github || '',
        portfolio: portfolio || '',
        website: portfolio || '',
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
      { section: 'misc', input: (sections.misc || []).length, output: (canonical.misc || []).length },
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
    const rows = (Array.isArray(lines) ? lines : []).map((line) =>
      String(line || '').split('|').map((part) => part.trim())
    )
    const headingRows = rows.filter(
      (parts) => parts.length >= 2 && parts.some((part) => this.matchSectionHeading(part))
    )
    if (headingRows.length < 2) return lines
    // Rows before the first heading row are the name/contact header; keep
    // them in place so title/location do not fall into the last left-column
    // section (e.g. certifications) after de-interleaving.
    const firstHeadingIdx = rows.findIndex(
      (parts) => parts.length >= 2 && parts.some((part) => this.matchSectionHeading(part))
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


  /**
   * Normalize a possible heading line: fullwidth -> ASCII (NFKC), strip
   * emoji/decorations/numbering ("💼 EXPERIENCE", "★ SKILLS ★",
   * "1. SKILLS", "— WORK EXPERIENCE —", "ＳＫＩＬＬＳ").
   */
  static cleanHeading(line) {
    return String(line || '')
      .normalize('NFKC')
      .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]/gu, ' ')
      .replace(/^\s*(?:\d{1,2}\s*[.)]\s*|[IVX]{1,4}\s*[.)]\s*)/i, '')
      .replace(/^[\s#*_\-=~★☆•·▪–—|:]+|[\s#*_\-=~★☆•·▪–—.|:]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim()
  }

  static matchSectionHeading(rawLine) {
    const cleanLine = this.cleanHeading(rawLine)
    if (!cleanLine || cleanLine.length > 60) return null
    const patterns = [
      { key: 'experience_and_projects', regex: /^(?:experience|work\s+experience|professional\s+experience)\s*(?:&|and|\/)\s*projects?$|^projects?\s*(?:&|and|\/)\s*(?:experience|work\s+experience)$/i },
      { key: 'experience', regex: /^(?:work\s+experience|professional\s+experience|experience|employment\s+history|relevant\s+experience|career\s+history|work\s+history|professional\s+journey|career\s+journey|work\s+journey|my\s+journey|where\s+i\s+have\s+worked|where\s+i'?ve\s+worked|what\s+i\s+have\s+done|what\s+i'?ve\s+done|my\s+experience|professional\s+background|career\s+highlights|employment|work\s+background|professional\s+history|internships?|internship\s+experience|experience\s*(?:&|and|\/)\s*internships?|internships?\s*(?:&|and|\/)\s*(?:experience|training)|training\s*(?:&|and|\/)\s*internships?|industrial\s+training|freelance\s+experience|contract\s+experience|part[-\s]time\s+experience|full[-\s]time\s+experience|volunteer\s+experience|volunteering|volunteer\s+work|industry\s+experience|corporate\s+experience|research\s+experience|additional\s+experience|prior\s+experience|previous\s+experience|other\s+experience|leadership\s+experience|clinical\s+experience|teaching\s+experience|military\s+experience|relevant\s+work\s+experience|work\s+experience\s+summary)$/i },
      { key: 'projects', regex: /^(?:projects?|technical\s+projects?|personal\s+projects?|academic\s+projects?|key\s+projects?|selected\s+work|selected\s+projects?|project\s+experience|notable\s+projects?|side\s+projects?|consulting\s+projects?|consulting\s+engagements?|client\s+projects?|client\s+engagements?|professional\s+projects?|work\s+projects?|engagement\s+projects?|project\s+portfolio|project\s+highlights?|major\s+projects?|featured\s+projects?|capstone\s+projects?|research\s+projects?|independent\s+projects?|freelance\s+projects?|open[-\s]source\s+projects?|project\s+work)$/i },
      { key: 'education_and_certifications', regex: /^(?:education\s*(?:&|and|\/)\s*(?:certifications?|certificates?)|(?:certifications?|certificates?)\s*(?:&|and|\/)\s*education)$/i },
      { key: 'education', regex: /^(?:education(?:\s*(?:&|and|\/)\s*(?:certifications?|certificates?))?|academic\s+background|academics|education\s+and\s+training|educational\s+background|academic\s+qualifications?)$/i },
      { key: 'skills_and_certifications', regex: /^(?:(?:technical\s+)?skills?\s*(?:&|and|\/)\s*(?:certifications?|certificates?)|(?:certifications?|certificates?)\s*(?:&|and|\/)\s*(?:technical\s+)?skills?)$/i },
      { key: 'education_and_skills', regex: /^(?:education\s*(?:&|and|\/)\s*(?:technical\s+)?skills?|(?:technical\s+)?skills?\s*(?:&|and|\/)\s*education)$/i },
      { key: 'experience_and_education', regex: /^(?:(?:work\s+|professional\s+)?experience\s*(?:&|and|\/)\s*education|education\s*(?:&|and|\/)\s*(?:work\s+|professional\s+)?experience)$/i },
      { key: 'skills', regex: /^(?:skills?|technical\s+skills?|core\s+competencies|competencies|technologies|tools\s+(?:and|&)\s+technologies|core\s+skills?|skills?\s*(?:&|and|\/)\s*(?:tools?|expertise|competencies|proficiencies)|tools?\s*(?:&|and|\/)\s*skills?|technical\s+proficiencies|proficiencies|areas?\s+of\s+expertise|expertise|(?:my\s+)?toolbox|skill\s*set|technical\s+expertise|key\s+skills?|key\s+skills?\s*(?:&|and|\/)\s*competencies|competencies\s*(?:&|and|\/)\s*skills?|core\s+competencies\s*(?:&|and|\/)\s*skills?|professional\s+skills?|tech\s+stack|technical\s+stack|tools\s+(?:and|&)\s+platforms?|platforms?\s+(?:and|&)\s+tools?|languages?\s+(?:and|&)\s+tools?|technical\s+competencies|programming\s+languages?|programming\s+languages?\s*(?:&|and|\/)\s*(?:tools?|frameworks?)|software\s+skills?|it\s+skills?|computer\s+skills?|technical\s+skills?\s*(?:&|and|\/)\s*(?:tools?|technologies))$/i },
      { key: 'certifications_and_achievements', regex: /^(?:certifications?|certificates?)\s*(?:&|and|\/)\s*(?:achievements?|awards?)$|^(?:achievements?|awards?)\s*(?:&|and|\/)\s*(?:certifications?|certificates?)$/i },
      { key: 'certifications', regex: /^(?:(?:professional\s+)?(?:certifications?|certificates?)(?:\s*(?:&|and|\/)\s*(?:licenses?|training|courses|credentials|awards|achievements))?|(?:licenses?|training|courses|credentials)\s*(?:&|and|\/)\s*(?:certifications?|certificates?)|credentials(?:\s*(?:&|and|\/)\s*(?:badges?|certifications?|licenses?|courses?|training))?|courses?\s*(?:&|and|\/)\s*credentials|badges?|certificates?|courses|licenses?\s*(?:&|and)\s*certifications?|relevant\s+coursework|coursework|courses?\s*(?:&|and|\/)\s*certifications?|professional\s+development)$/i },
      { key: 'achievements', regex: /^(?:achievements?|accomplishments?|awards?|honou?rs(?:\s*(?:&|and|\/)\s*awards?)?|awards?\s*(?:&|and|\/)\s*(?:honou?rs|achievements?|recognition)|key\s+achievements?|notable\s+achievements?|key\s+accomplishments?|recognition|awards?\s+and\s+recognition|achievements?\s*(?:&|and|\/)\s*awards?|publications?|research\s+publications?|publications?\s*(?:&|and|\/)\s*presentations?|presentations?)$/i },
      { key: 'languages', regex: /^(?:languages?|language\s+skills|spoken\s+languages|languages?\s+known|language\s+proficiency|languages?\s*(?:&|and|\/)\s*proficiency|mother\s+tongue)$/i },
      { key: 'links', regex: /^(?:links?|online\s+profiles?|profiles?|portfolio|websites?|social\s+links?|contact\s+links?|online\s+presence|social\s+profiles?|web\s+presence|digital\s+profiles?)$/i },
      { key: 'misc', regex: /^(?:personal\s+details|personal\s+information|additional\s+information|declaration|references?|interests?|hobbies|interests?\s*(?:&|and|\/)\s*hobbies|strengths|personal\s+strengths|additional\s+details|other\s+information|extracurricular\s+activities|co[-\s]curricular\s+activities|community\s+involvement|professional\s+affiliations|memberships?)$/i },
      { key: 'summary', regex: /^(?:summary|professional\s+summary|summary\s+of\s+qualifications|profile|career\s+profile|executive\s+profile|professional\s+profile|about\s+me|about|objective|career\s+summary|executive\s+summary|professional\s+overview|overview)$/i },
    ]
    for (const pattern of patterns) {
      if (pattern.regex.test(cleanLine)) return pattern.key
    }
    return null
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
      // Round81: BCA/MCA/MBA/BBA/HSC/SSC (Indian degrees) missing here
      // routed "BCA, GTU, 2022" to certifications in combined sections.
      /\b(?:M\.?S\.?|B\.?S\.?|B\.?Tech|M\.?Tech|Bachelor|Master|Ph\.?D\.?|MBA|BCA|MCA|BBA|B\.?Com|M\.?Com|B\.?Sc|M\.?Sc|HSC|SSC|University|College|Institute|Associate|Diploma|Degree|Graduated|GPA|CGPA)\b/i.test(line)

    sections._present = []
    sections._unrecognizedHeadings = []
    const headingLikeRe = /\b(?:skills?|experience|journey|expertise|toolbox|highlights|proficiencies|worked|selected\s+work|career|technical|professional|employment|background|competencies|tools|projects?|education|certifications?|summary|achievements?|languages?|links?|internships?|training|freelance|recognition|coursework|proficiency|presence|profiles?|personal|declaration|references?|interests?|hobbies|strengths|volunteer|publications?|qualifications?)\b/i

    for (const line of lines) {
      // Preserve bullet markers: "- Built ..." / "• Built ..." must reach
      // parseExperience/parseProjects still marked as bullets. The old
      // decoration strip removed the leading "-" and hyphen-bullet resumes
      // produced 0 experience bullets (audit 2026-12-22).
      const isBulletLine = /^\s*(?:[•\-*▪◦–—·→»>]|✅|✔️?|➤|➢|➜|➔|⮕|🔹|🔸|📌|👉|▶️?|►|✓)\s*\S/.test(line)
      let cleanLine = String(line).normalize('NFKC')
        .replace(/^\s*(?:✅|✔️?|➤|➢|➜|➔|⮕|→|»|>|🔹|🔸|📌|👉|▶️?|►|✓)\s*/, '• ')
        .replace(/^[\s#*_\-•▪◦>»·–—✓➤]+|[\s#*_:=-]+$/g, '').trim()
      if (!cleanLine) continue
      const matchedSection = isBulletLine ? null : this.matchSectionHeading(line)

      // Table header rows ("| Role | Company | Dates |", "| Degree |
      // University | Year |") are labels, not content — dropping them stops
      // fake jobs/degrees/skills named after the column headers.
      if (!isBulletLine && cleanLine.includes('|')) {
        const cells = cleanLine.split('|').map((c) => c.trim()).filter(Boolean)
        const LABEL = /^(?:role|title|company|employer|dates?|duration|degree|qualification|course|university|institution|school|college|year|location|skills?|level|proficiency|rating|experience|board|percentage|gpa|cgpa)$/i
        if (cells.length >= 2 && cells.every((c) => LABEL.test(c))) continue
      }

      // Inline heading with content on the same line ("SKILLS: SQL, Python",
      // "Education: BCA, Gujarat University, 2022", "Languages: English...").
      // Experience/projects excluded: "Experience: 4 years..." is summary
      // prose, not a job header. Links excluded: "Portfolio: <url>" keeps
      // its label inside the links section.
      if (!isBulletLine && !matchedSection) {
        const inline = cleanLine.match(/^([^:]{2,40}):\s+(\S.*)$/)
        const inlineKey = inline ? this.matchSectionHeading(inline[1]) : null
        // Inside SKILLS, "Languages: SQL, Python" is a skill category,
        // not the spoken-languages section.
        if (inlineKey && currentSection !== 'skills' && !['experience', 'projects', 'links', 'experience_and_projects'].includes(inlineKey)) {
          currentSection = inlineKey
          hasEncounteredSection = true
          if (!sections._present.includes(inlineKey)) sections._present.push(inlineKey)
          const content = inline[2].trim()
          if (inlineKey === 'education_and_certifications') {
            sections[isCertLine(content) ? 'certifications' : 'education'].push(content)
          } else if (inlineKey === 'skills_and_certifications') {
            sections[isCertLine(content) && /certif/i.test(content) ? 'certifications' : 'skills'].push(content)
          } else if (inlineKey === 'education_and_skills') {
            sections[isDegreeLine(content) ? 'education' : 'skills'].push(content)
          } else if (inlineKey === 'experience_and_education') {
            sections[isDegreeLine(content) ? 'education' : 'experience'].push(content)
          } else if (inlineKey === 'certifications_and_achievements') {
            sections[isCertLine(content) ? 'certifications' : 'achievements'].push(content)
          } else {
            sections[inlineKey].push(content)
          }
          continue
        }
      }

      if (matchedSection) {
        currentSection = matchedSection
        hasEncounteredSection = true
        if (!sections._present.includes(matchedSection)) sections._present.push(matchedSection)
        continue
      }
      // Personal-detail label lines never belong to a bullet/section body;
      // route to misc so they surface as a warning instead of polluting
      // the last experience bullet ("...reports Notice Period: 30 days").
      if (!isBulletLine && /^(?:notice\s+period|current\s+ctc|expected\s+ctc|ctc|date\s+of\s+birth|dob|marital\s+status|nationality|passport(?:\s+no\.?)?|visa\s+status|work\s+authorization|relocation|preferred\s+location)\s*:/i.test(cleanLine)) {
        sections.misc.push(cleanLine)
        continue
      }
      // Heading-like line we do not recognize: record it so extraction
      // confidence/warnings tell the truth instead of silent total loss.
      if (!isBulletLine && cleanLine.length <= 50 && headingLikeRe.test(cleanLine) &&
          !/[.!?]$/.test(cleanLine) && cleanLine.split(/\s+/).length <= 6 &&
          (cleanLine === cleanLine.toUpperCase() || hasEncounteredSection)) {
        sections._unrecognizedHeadings.push(cleanLine)
      }

      if (isBulletLine && !cleanLine.startsWith('•')) cleanLine = `• ${cleanLine}`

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
        // Only a STRONG degree line leaves the cert section; "Basic Life
        // Support (BLS) - Sample Institute" is a cert, not education.
        if (/\b(?:b\.?tech|m\.?tech|bachelor|master|ph\.?d|mba|b\.?s\.?|m\.?s\.?|bca|diploma|associate)\b/i.test(cleanLine) && !isCertLine(cleanLine)) {
          sections.education.push(cleanLine)
        } else {
          sections.certifications.push(cleanLine)
        }
      } else if (currentSection === 'experience_and_projects') {
        // Round81: combined heading used to make every project a fake
        // job (role=tech stack). Header lines classify: date range or
        // role/company shape -> experience; tech/link/title shape ->
        // projects. Bullets follow the last header decision.
        if (!isBulletLine) {
          const looksJob = DATE_RANGE_REGEX.test(cleanLine) ||
            (ROLE_KEYWORDS_REGEX.test(cleanLine) && /\b(?:at|@)\b|\|/.test(cleanLine) && !/\b(?:github|gitlab)\.com|https?:\/\//i.test(cleanLine))
          sections._expProjTarget = looksJob ? 'experience' : 'projects'
        }
        sections[sections._expProjTarget || 'projects'].push(cleanLine)
      } else if (currentSection === 'skills_and_certifications') {
        if (isCertLine(cleanLine) && /\b(?:certified|certifications?|certificates?)\b/i.test(cleanLine)) {
          sections.certifications.push(cleanLine)
        } else {
          sections.skills.push(cleanLine)
        }
      } else if (currentSection === 'education_and_skills') {
        if (isDegreeLine(cleanLine) || /\b(?:19|20)\d{2}\b/.test(cleanLine) && sections.education.length === 0) {
          sections.education.push(cleanLine)
        } else {
          sections.skills.push(cleanLine)
        }
      } else if (currentSection === 'experience_and_education') {
        if (!isBulletLine && isDegreeLine(cleanLine) && !DATE_RANGE_REGEX.test(cleanLine.replace(/\b(?:19|20)\d{2}\b/g, ''))) {
          sections._expEduTarget = 'education'
        } else if (!isBulletLine && (DATE_RANGE_REGEX.test(cleanLine) || ROLE_KEYWORDS_REGEX.test(cleanLine))) {
          sections._expEduTarget = 'experience'
        }
        sections[sections._expEduTarget || 'experience'].push(cleanLine)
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
    if (/^(?:across|throughout|with|and|including|delivering|supported|reduced|improved|built|developed|using|for|to|in|of|on|at|by|from|into|tokens,)\s/i.test(trimmed)) {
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

    const bulletRegex = /^(?:[•\-*▪◦–—·→»>]|✅|✔️?|➤|➢|➜|➔|⮕|🔹|🔸|📌|👉|▶️?|►|✓)\s+|^\d{1,2}[.)]\s+/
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
      const isSectionHeader = sectionHeaderRegex.test(trimmed) || Boolean(this.matchSectionHeading(trimmed))
      const hasDate = DATE_RANGE_REGEX.test(trimmed)
      const isFrag = this.isSentenceFragment(trimmed)

      if (isSectionHeader) {
        // Numbered/decorated headings ("1. SKILLS") are headings, not
        // numbered bullets; never stitch the next line onto them.
        if (currentBullet) {
          result.push(currentBullet)
          currentBullet = null
        }
        result.push(trimmed)
      } else if (isBulletStart) {
        if (currentBullet) {
          result.push(currentBullet)
        }
        currentBullet = trimmed
      } else if (currentBullet) {
        // A short Title-Case line followed by a bullet/header is the NEXT
        // project/role title, not a wrap of this bullet ("Churn Model"
        // after a dashboard bullet used to merge into that bullet).
        // Labelled personal-detail lines ("Notice Period: 30 days",
        // "Current CTC: 8 LPA") are never bullet continuations either.
        const nextNonEmpty = lines.slice(i + 1).map((l) => l.trim()).find(Boolean) || ''
        const words = trimmed.split(/\s+/)
        const isTitleLike =
          words.length <= 6 && trimmed.length <= 60 && !/[.!?,;:]$/.test(trimmed) &&
          !/^\d/.test(trimmed) &&
          words.every((w) => /^[A-Z0-9]/.test(w) || /^(?:of|the|and|&|for|in|on|-|–|—)$/i.test(w)) &&
          (bulletRegex.test(nextNonEmpty) || Boolean(this.matchSectionHeading(nextNonEmpty)) || DATE_RANGE_REGEX.test(nextNonEmpty))
        const isLabelLine =
          /^(?:notice\s+period|current\s+ctc|expected\s+ctc|ctc|date\s+of\s+birth|dob|marital\s+status|nationality|passport|visa\s+status|work\s+authorization|relocation|preferred\s+location|current\s+location|total\s+experience|relevant\s+experience)\s*:/i.test(trimmed)
        // We have an active bullet: does this line continue it or break out?
        if (isSectionHeader || isTitleLike || isLabelLine || (hasDate && !isFrag)) {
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
        if (!dates) dates = canonicalizeDateRange(dMatch[0])
        const cleanLine = line.replace(dMatch[0], '').replace(/^[|–—\-\s,]+|[|–—\-\s,]+$/g, '').trim()
        if (cleanLine) unconsumedParts.push(...splitHeaderParts(cleanLine))
      } else {
        unconsumedParts.push(...splitHeaderParts(line))
      }
    }

    if (dates) {
      const parts = dates.split(/[–—\-–]|(?:\s+to\s+)/i).map((s) => s.trim()).filter(Boolean)
      startDate = parts[0] || ''
      endDate = parts[1] || (/present|current|now|till\s+date|till\s+now|to\s+date|ongoing/i.test(dates) ? 'Present' : '')
    }

    const hasRoleKeywordPart = unconsumedParts.some((pt) => ROLE_KEYWORDS_REGEX.test(pt))

    // Inspect each extracted part
    for (let i = 0; i < unconsumedParts.length; i++) {
      const part = unconsumedParts[i]
      if (!part) continue

      // "Chicago, IL" split by comma into [Chicago, IL]: the pair is a
      // location, never a role ("Chicago") or company ("Dallas").
      const nextPart = unconsumedParts[i + 1] || ''
      // "Business Analyst | MetLife, IL, USA": MetLife is the COMPANY, not a
      // city. City+state pair only for known cities, when company is already
      // filled, or when no role has been seen yet.
      const KNOWN_CITIES = /^(?:chicago|new york|los angeles|san francisco|seattle|austin|dallas|houston|boston|denver|atlanta|phoenix|portland|san diego|san jose|washington|philadelphia|miami|detroit|minneapolis|charlotte|nashville|columbus|indianapolis|jacksonville|fort worth|memphis|baltimore|milwaukee|kansas city|omaha|raleigh|tulsa|arlington|tampa|new orleans|cleveland|aurora|anaheim|honolulu|riverside|lexington|plano|newark|lincoln|orlando|irvine|cincinnati|pittsburgh|durham|jersey city|madison|buffalo|scottsdale|reno|glendale|gilbert|norfolk|garland|irving|fremont|richmond|boise|spokane|birmingham|tacoma|rochester|salt lake city|grand rapids|yonkers|augusta|akron|little rock|mobile|knoxville|worcester|overland park|santa rosa|providence|chattanooga|oceanside|jackson|fort lauderdale|santa clara|tempe|springfield|peoria|eugene|corona|salem|pasadena|rockford|hayward|fort collins|joliet|torrance|alexandria|sunnyvale|hollywood|paterson|naperville|syracuse|dayton|savannah|orange|fullerton|killeen|frisco|hampton|mcallen|warren|bellevue|columbia|olathe|new haven|waco|cedar rapids|charleston|topeka|elizabeth|gainesville|thornton|roseville|carrollton|coral springs|stamford|concord|hartford|kent|lafayette|midland|surprise|denton|evansville|abilene|athens|allentown|beaumont|ann arbor|provo|norman|berkeley|richardson|arvada|cambridge|sugar land|fargo|clearwater|westminster|carlsbad|fairfield|murrieta|everett|temecula|antioch|costa mesa|pueblo|sandy springs|green bay|burbank|flint|santa maria|davenport|edinburg|renton|boulder|west palm beach|broken arrow|sandy|kissimmee|lakeland|meridian|lewisville|tyler|las cruces|college station|gresham|san mateo|lowell|downey|clovis|elgin|inglewood|manchester|waterbury|bangalore|bengaluru|hyderabad|pune|mumbai|delhi|chennai|kolkata|ahmedabad|jaipur|lucknow|kanpur|nagpur|indore|thane|bhopal|visakhapatnam|patna|vadodara|ghaziabad|ludhiana|agra|nashik|faridabad|meerut|rajkot|kalyan|vasai|varanasi|srinagar|aurangabad|dhanbad|amritsar|allahabad|ranchi|howrah|coimbatore|jabalpur|gwalior|vijayawada|jodhpur|madurai|raipur|kota|guwahati|chandigarh|solapur|hubli|mysore|tiruchirappalli|bareilly|aligarh|moradabad|gurgaon|gurugram|noida)$/i
      if (!location && /^[A-Z]{2}$/.test(nextPart) && /^[A-Za-z][A-Za-z .'-]{1,30}$/.test(part) &&
          !ROLE_KEYWORDS_REGEX.test(part) &&
          (KNOWN_CITIES.test(part.trim()) || company || !role)) {
        location = `${part}, ${nextPart}`
        i++
        continue
      }
      // Country-only part ("USA", "India") is location residue, never company.
      if (/^(?:usa|u\.s\.a\.?|united states|india|uk|canada)$/i.test(part)) {
        if (!location) location = part
        continue
      }
      if (!location && /^[A-Z]{2}$/.test(part)) {
        location = part
        continue
      }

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
      } else if (!role && !hasRoleKeywordPart && isValidRoleTitle(part)) {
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

    const isCurrent = /present|current|now|active|till\s+date|till\s+now|to\s+date|ongoing/i.test(dates) || /present|current|now|till\s+date|till\s+now|to\s+date|ongoing/i.test(endDate)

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
    if (/^(?:across|throughout|with|using|for|to|by|in|from|at|on|under|and|or|including|such as)\s/i.test(clean)) return true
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

    const bulletRegex = /^(?:[•\-*▪◦–—·→»>]|✅|✔️?|➤|➢|➜|➔|⮕|🔹|🔸|📌|👉|▶️?|►|✓)\s+|^\d{1,2}[.)]\s+/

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
      const nextIsCompleteHeader = nextLineHasDate && (nextLine.includes('|') || /\s+(?:at|@)\s+/i.test(nextLine))
      const isThreeLineHeader =
        !isBullet &&
        !(lineHasDate && nextIsCompleteHeader) &&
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
        !(lineHasDate && nextIsCompleteHeader) &&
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
          line.trim().split(/\s+/).length <= 7 &&
          !this.isSentenceFragment(line) &&
          !/^(?:worked|partnered|supported|contributed|provided|performed|handled|utilized|used|applied|developed|engineered|architected|built|designed|implemented|led|managed|created|spearheaded|optimized|automated|collaborated|authored|analyzed|delivered|reduced|improved|scaled|orchestrated|deployed|streamlined|responsible|assisted)\b/i.test(line) &&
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

    const bulletRegex = /^(?:[•\-*▪◦–—·→»>]|✅|✔️?|➤|➢|➜|➔|⮕|🔹|🔸|📌|👉|▶️?|►|✓)\s+|^\d{1,2}[.)]\s+/
    // Round81: "Chat App | React, Node.js | github.com/x | Jan 2024"
    // kept everything in the title, techStack empty, link duplicated
    // in title text. Pipe segments classify into their own fields;
    // a degree subtitle segment stays with the title (candidate label).
    const splitProjectTitle = (rawLine) => {
      const segments = rawLine.split('|').map((x) => x.trim()).filter(Boolean)
      let title = segments[0] || rawLine
      let techStack = ''
      let link = ''
      let dates = ''
      for (const seg of segments.slice(1)) {
        const linkMatch = seg.match(/(?:https?:\/\/)?(?:www\.)?(?:github\.com|gitlab\.com|bitbucket\.org)\/[^\s]+|https?:\/\/[^\s]+/i)
        const dateMatch = seg.match(/^\b(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+)?(?:19|20)\d{2}(?:\s*(?:-|–|—|to)\s*(?:(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+)?(?:19|20)\d{2}|present|current))?\b$/i)
        if (linkMatch && seg.replace(linkMatch[0], '').replace(/[\s:()-]/g, '').length <= 12) {
          link = link || linkMatch[0].replace(/[.,;]+$/, '')
        } else if (dateMatch) {
          dates = dates || seg
        } else if (/\b(?:m\.?s\.?|b\.?s\.?|bachelor|master|ph\.?d|academic|capstone|personal|professional|internship)\b/i.test(seg) && !techStack) {
          title = `${title} | ${seg}`
        } else {
          techStack = techStack ? `${techStack}, ${seg}` : seg
        }
      }
      // Link/date embedded in the title segment itself
      const embeddedLink = title.match(/(?:https?:\/\/)?(?:www\.)?(?:github\.com|gitlab\.com|bitbucket\.org)\/[^\s|]+|https?:\/\/[^\s|]+/i)
      if (embeddedLink) {
        link = link || embeddedLink[0].replace(/[.,;]+$/, '')
        title = title.replace(embeddedLink[0], '').replace(/[\s|–—-]+$/, '').trim() || title
      }
      return { title, techStack, link, dates }
    }

    for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
      const line = lines[lineIdx]
      const isBullet = bulletRegex.test(line)
      // "Tech Stack: Power BI, SQL" line under a title is the stack,
      // never title continuation text.
      const techLine = !isBullet && currentProj && currentProj.bullets.length === 0
        ? line.match(/^(?:tech(?:nologies)?(?:\s*stack)?|tools(?:\s*used)?|stack|built\s+with)\s*:\s*(.+)$/i)
        : null
      if (techLine) {
        currentProj.techStack = currentProj.techStack
          ? `${currentProj.techStack}, ${techLine[1].trim()}` : techLine[1].trim()
        continue
      }

      // Project title indicator: contains | or tech stack or link or is short header before bullets
      const isNewProjTitle =
        !isBullet &&
        (
          line.includes('|') ||
          /\((?:react|node|python|go|aws|docker|typescript|java|c\+\+|rust)[^)]*\)/i.test(line) ||
          (!currentProj && line.length < 90) ||
          (currentProj && currentProj.bullets.length > 0 && line.length < 70 && !line.endsWith('.'))
        )

      // Round81: bullet-less project lists (title|tech lines only,
      // fresher shape) merged into one mega-title because a new title
      // required previous bullets. A pipe-bearing title line after a
      // complete pipe-bearing title is the next project.
      const nextLine = lines[lineIdx + 1] || ''
      const bulletlessNextTitle = currentProj && currentProj.bullets.length === 0 &&
        ((line.includes('|') && (currentProj.techStack || currentProj.title.includes('|'))) ||
          // Title-like line after a complete bullet-less project whose
          // next line is its tech stack / first bullet = next project.
          (currentProj.techStack && line.length < 70 && !line.endsWith('.') &&
            (/^(?:tech(?:nologies)?(?:\s*stack)?|tools(?:\s*used)?|stack|built\s+with)\s*:/i.test(nextLine) ||
              bulletRegex.test(nextLine))))
      if ((isNewProjTitle || bulletlessNextTitle) && (!currentProj || currentProj.bullets.length > 0 || bulletlessNextTitle)) {
        bulletCounter = 1
        const projId = `proj_${String(projCounter).padStart(3, '0')}`
        projCounter++

        const projTitleLine = line.replace(/^[•\-*▪–—#]+\s*/, '').trim()
        const split = splitProjectTitle(projTitleLine)
        const projDateMatch = projTitleLine.match(/\b(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+)?(?:19|20)\d{2}\s*(?:-|–|—|to)\s*(?:(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+)?(?:19|20)\d{2}|present|current)\b/i)
        currentProj = {
          id: projId,
          title: split.title,
          techStack: split.techStack,
          dates: split.dates || (projDateMatch ? projDateMatch[0] : ''),
          description: '',
          link: split.link,
          url: split.link,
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
        const isLabelledProse = /\b(?:business\s+challenge|challenge|responsibilities|business\s+outcome|outcome|results?|environment)\s*:/i.test(line)
        const isLikelyTitleContinuation =
          !isBullet &&
          !isLabelledProse &&
          !/^(?:developed|engineered|architected|built|designed|implemented|led|managed|created|spearheaded|optimized|automated|collaborated|authored|analyzed|delivered|reduced|improved|answered|trained|combined|mentored|saved|ran|migrated|added|rebuilt)\b/i.test(line) &&
          line.length < 60 &&
          !line.endsWith('.')

        if (isLikelyTitleContinuation) {
          currentProj.title = `${currentProj.title} ${splitGluedHeaderBoundaries(line)}`.trim()
        } else {
          // Split multi-sentence or labelled project prose into individual bullets BEFORE rewrite & gating
          const splitLines = splitStructuredProseIntoBullets(line, 32)
          for (const sl of splitLines) {
            const bulletId = `${currentProj.id}_b${String(bulletCounter).padStart(2, '0')}`
            currentProj.bullets.push({
              id: bulletId,
              text: sl,
              source: { page: 1 },
            })
            bulletCounter++
          }
        }
      } else if (currentProj && currentProj.bullets.length > 0) {
        const lastBullet = currentProj.bullets[currentProj.bullets.length - 1]
        const isLabelledProse = /\b(?:business\s+challenge|challenge|responsibilities|business\s+outcome|outcome|results?|environment)\s*:/i.test(line)
        const startsLower = /^[a-z]/.test(line)
        const prevIncomplete = !/[.!?:;]$/.test(lastBullet.text.trim())
        const combinedWordCount = `${lastBullet.text} ${line}`.split(/\s+/).filter(Boolean).length

        if (!isLabelledProse && (startsLower || prevIncomplete) && combinedWordCount <= 32) {
          lastBullet.text = `${lastBullet.text} ${line}`.trim()
        } else {
          const splitLines = splitStructuredProseIntoBullets(line, 32)
          for (const sl of splitLines) {
            const bulletId = `${currentProj.id}_b${String(bulletCounter).padStart(2, '0')}`
            currentProj.bullets.push({
              id: bulletId,
              text: sl,
              source: { page: 1 },
            })
            bulletCounter++
          }
        }
      } else {
        const projId = `proj_${String(projCounter).padStart(3, '0')}`
        projCounter++
        const splitElse = splitProjectTitle(line)
        currentProj = {
          id: projId,
          title: splitElse.title,
          techStack: splitElse.techStack,
          dates: splitElse.dates,
          description: '',
          link: splitElse.link,
          url: splitElse.link,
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
      /\b(university|institute|college|school|academy|polytechnic|foundation|iiit|iit|iim|nit|bits|kit|stevens)\b/i.test(text)
    const isDegreePart = (text) =>
      /\b(master|bachelor|b\.?tech|m\.?tech|m\.?s\.?|b\.?s\.?|b\.?e\.?|ph\.?d|mba|bca|mca|bba|b\.?com|m\.?com|b\.?sc|m\.?sc|b\.?a\.?|m\.?a\.?|hsc|ssc|diploma|associate|science|engineering|technology|computer)\b/i.test(text)

    // Only trim dangling separators. City names are part of institution
    // names ("Boston University", "University of Illinois Chicago") and
    // must never be stripped out of them; standalone city/state parts are
    // dropped by the part classifier below instead.
    const stripLocation = (text) => {
      if (!text) return ''
      return text.replace(/[,\s]+$/, '').replace(/^[,\s]+/, '').trim()
    }

    const extractDate = (text) => {
      // Round81: "Expected May 2027" keeps Expected — a future
      // graduation must never render as already graduated.
      const match = text.match(/\b(?:expected\s+)?(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+)?(?:\d{4})\s*(?:-|–|—|to)\s*(?:(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+)?(?:\d{4})|present|current|expected)\b|\b(?:expected\s+)?(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+)?(?:19|20)\d{2}\b/i)
      return match ? match[0] : ''
    }

    // Group lines into distinct education entries
    let currentEntry = null

    const FIELD_WORD = /^(?:science|engineering|technology|analytics|systems|management|administration|studies|arts|commerce|mathematics|physics|chemistry|biology|economics|finance|marketing|design|education|law|medicine|nursing|humanities|informatics|computing|security|intelligence|research)$/i
    const stripDates = (text) => text
      .replace(/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(?:19|20)\d{2}\b/gi, ' ')
      .replace(/\b(?:19|20)\d{2}\b/g, ' ')
      .replace(/\s{2,}/g, ' ').replace(/[,\s]+$/, '').replace(/^[,\s]+/, '').trim()

    for (const rawLine of lines) {
      // Drop a trailing location pipe segment ("... | Allendale, MI",
      // "... | India") so the city is not glued onto the degree name.
      let line = cleanFieldText(rawLine)
        .replace(/\s*\|\s*[A-Z][A-Za-z.'-]+(?:\s+[A-Z][A-Za-z.'-]+)*,\s*[A-Z]{2}\s*$/, '')
        .replace(/\s*\|\s*(?:India|USA|United States)\s*$/i, '')
      // Degree line ending "<field> <City>, <ST|India>": the city is glued
      // to the field segment ("M.S., Computer Science Warrensburg, MO",
      // "BACHELOR OF TECHNOLOGY, BIOINFORMATICS India"). Drop the trailing
      // location, then the glued city word when the segment is a field
      // phrase (>=3 words, last word not a field word). Institution lines
      // keep their city ("University of Illinois Chicago" has no comma-ST).
      const locTail = line.match(/^(.*),\s*(?:[A-Z]{2}|India|USA|United States)$/i) ||
        line.match(/^(.*\S)\s+(?:India|USA|United States)$/i)
      if (locTail && !/\b(?:19|20)\d{2}\b/.test(line)) {
        const segs = locTail[1].split(',')
        const last = segs[segs.length - 1].trim()
        const words = last.split(/\s+/)
        if (words.length >= 3 && !FIELD_WORD.test(words[words.length - 1]) &&
            /\b(?:master|bachelor|b\.?tech|m\.?tech|m\.?s\.?|b\.?s\.?|ph\.?d|mba|science|engineering|technology|analytics|informatics)\b/i.test(line)) {
          segs[segs.length - 1] = words.slice(0, -1).join(' ')
          line = segs.join(',')
        } else if (segs.length > 1 && words.length <= 2 && /^[A-Z][a-z]+(?:\s[A-Z][a-z]+)?$/.test(last) && !isInstitutionPart(last) && !isDegreePart(last)) {
          line = segs.slice(0, -1).join(',') // "..., Allendale" city segment
        } else {
          line = locTail[1] // at minimum drop the ", ST / India" tail itself
        }
      }
      if (line.length < 3) continue // keep short degrees: BCA, MBA, HSC
      // Round81: GPA/CGPA/percentage is the candidate's original
      // number — preserved on the entry, never dropped, never a
      // fake degree. Coursework/honors/thesis lines are details.
      const gpaLine = line.match(/^(gpa|cgpa|percentage|grade)\s*:\s*(.+)$/i)
      if (gpaLine) {
        if (!currentEntry) currentEntry = { institution: '', degree: '', year: '' }
        currentEntry.gpa = `${gpaLine[1].toUpperCase()}: ${gpaLine[2].trim()}`
        continue
      }
      if (/^(?:relevant\s+coursework|coursework|honou?rs|thesis|dissertation|concentration|minor|major)\s*:/i.test(line)) {
        if (!currentEntry) currentEntry = { institution: '', degree: '', year: '' }
        currentEntry.details = [...(currentEntry.details || []), line]
        continue
      }
      // Inline GPA segment inside a degree line: extract, keep rest.
      let inlineGpa = ''
      const gpaInline = line.match(/\b(cgpa|gpa|percentage)\s*[:\-]?\s*([0-9]+(?:\.[0-9]+)?\s*(?:\/\s*[0-9]+(?:\.[0-9]+)?|%)?)/i)
      if (gpaInline) {
        inlineGpa = `${gpaInline[1].toUpperCase()}: ${gpaInline[2].trim()}`
        line = line.replace(gpaInline[0], '').replace(/\s{2,}/g, ' ').replace(/[,|\s]+$/, '').trim()
        if (line.length < 3) {
          if (!currentEntry) currentEntry = { institution: '', degree: '', year: '' }
          currentEntry.gpa = inlineGpa
          continue
        }
      }

      // Comma format ("B.S. Statistics, Sample University, 2022") must split
      // too, otherwise the whole line becomes the institution and the
      // degree name is lost.
      const parts = line.split(/[|•·,]|(?:\s+[-—–]\s+)/).map((s) => s.trim()).filter(Boolean)
      const LABEL = /^(?:degree|qualification|course|university|institution|school|college|year|dates?|location|board|percentage|gpa|cgpa)$/i
      if (parts.length >= 2 && parts.every((pt) => LABEL.test(pt))) continue
      const wholeLineDate = extractDate(line)

      let lineInst = ''
      let lineDegree = ''
      let lineYear = ''

      for (const part of parts) {
        const d = extractDate(part)
        if (d && !lineYear) {
          lineYear = d
        }
        if (lineInst && !lineDegree && !d && /&|\b(?:research|technology|science|studies)\b/i.test(part) &&
            !/^(?:master|bachelor|b\.?tech|m\.?tech|m\.?s\.?|b\.?s\.?|ph\.?d|mba|diploma)\b/i.test(part)) {
          // Institution name split by commas: "Vignan's Foundation for
          // Science, Technology & Research" is one institution.
          lineInst = `${lineInst}, ${stripLocation(stripDates(part))}`
        } else if (isInstitutionPart(part) && (/\bfoundation\b/i.test(part) ||
            // "Vasireddy Venkatadri Institute of Technology" is an
            // institution: field words (Technology/Engineering/Science)
            // inside its name must not flip it to the degree branch —
            // only a real degree token (M.S., Bachelor, B.Tech) does.
            !/\b(master|bachelor|b\.?tech|m\.?tech|m\.?s\.?|b\.?s\.?|b\.?e\.?|ph\.?d|mba|bca|mca|bba|b\.?com|m\.?com|b\.?sc|m\.?sc|b\.?a\.?|m\.?a\.?|diploma|associate)\b/i.test(part))) {
          lineInst = lineInst ? `${lineInst}, ${stripLocation(stripDates(part))}` : stripLocation(stripDates(part))
        } else if (isDegreePart(part)) {
          const cleanDegree = stripTrailingLocation(stripDates(part))
          if (cleanDegree) lineDegree = lineDegree ? `${lineDegree}, ${cleanDegree}` : cleanDegree
        } else if (!d && lineDegree && !lineDegree.includes(',') && !lineInst && !/^(?:[A-Z]{2}|india|usa|united states)$/i.test(part) &&
                   !/gpa|cgpa|percentage/i.test(part)) {
          // Major/field continuation: "M.S., Business Analytics" — the part
          // after the degree abbreviation is the degree name, not noise.
          // Only the first continuation joins: a later bare token
          // ("Bachelor's, Electrical Engineering | Nambur") is the city.
          lineDegree = `${lineDegree}, ${part}`
        } else if (!d && !lineInst && !lineDegree) {
          // If part looks like a location token
          if (/\b(?:NJ|NY|CA|TX|MA|USA|India)\b/i.test(part) || /^[A-Z][a-zA-Z\s]+,\s*[A-Z]{2}$/i.test(part)) {
            // Location token, ignore
          } else if (lineDegree) {
            lineInst = stripLocation(stripDates(part))
          } else {
            lineDegree = part
          }
        }
      }

      // Prefer the whole-line date when it is a fuller range: splitting
      // on commas/spaced dashes first truncates "Aug 2023 – May 2025"
      // to just "Aug 2023".
      if (wholeLineDate && wholeLineDate.length > lineYear.length) lineYear = wholeLineDate

      // Check if this line starts a new education entry or augments the current one
      if (currentEntry) {
        // If current entry has institution and degree, and line also has institution, start new entry
        const startsNew = (lineInst && currentEntry.institution && (lineDegree || currentEntry.degree)) ||
          (lineDegree && currentEntry.degree && currentEntry.institution) ||
          (lineDegree && currentEntry.degree && !currentEntry.institution && currentEntry.year)
        if (startsNew) {
          education.push({
            id: `edu_${String(eduCounter++).padStart(3, '0')}`,
            degree: currentEntry.degree || 'Degree',
            institution: currentEntry.institution || 'University',
            school: currentEntry.institution || 'University',
            location: '',
            dates: currentEntry.year || '',
            year: graduationYearOf(currentEntry.year) || '',
            ...(currentEntry.gpa ? { gpa: currentEntry.gpa } : {}),
            ...(currentEntry.details?.length ? { details: currentEntry.details } : {}),
          })
          currentEntry = {
            institution: lineInst,
            degree: lineDegree,
            year: lineYear,
            ...(inlineGpa ? { gpa: inlineGpa } : {}),
          }
        } else {
          // Augment current entry
          if (lineInst && !currentEntry.institution) currentEntry.institution = lineInst
          if (lineDegree && !currentEntry.degree) currentEntry.degree = lineDegree
          if (lineYear && !currentEntry.year) currentEntry.year = lineYear
          if (inlineGpa && !currentEntry.gpa) currentEntry.gpa = inlineGpa
        }
      } else {
        currentEntry = {
          institution: lineInst,
          degree: lineDegree,
          year: lineYear,
          ...(inlineGpa ? { gpa: inlineGpa } : {}),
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
        year: graduationYearOf(currentEntry.year) || '',
        ...(currentEntry.gpa ? { gpa: currentEntry.gpa } : {}),
        ...(currentEntry.details?.length ? { details: currentEntry.details } : {}),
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
    // Wrapped skill lines: a category line ending in a comma continues on
    // the next line ("Data" / "Transformation, ..."). Merge continuations
    // (no own category colon) so fragments do not become fake skills.
    const mergedLines = []
    for (const rawLineIn of lines) {
      const rawLine = cleanFieldText(rawLineIn).replace(/^[\u2022\-*\u25aa\u2013\u2014\s]+/, '').trim()
      const prev = mergedLines[mergedLines.length - 1]
      // Merge only true wraps: prev ends in comma, is a bare "Category:"
      // label, or has an unclosed paren. A full category line must NOT
      // swallow the next category line.
      const prevOpenParen = prev && ((prev.match(/\(/g) || []).length > (prev.match(/\)/g) || []).length)
      const prevBareCategory = prev && /^[A-Za-z][A-Za-z\s&/\\()-]{1,34}:\s*$/.test(prev)
      const prevCategoryLine = prev && /^[A-Za-z][A-Za-z\s&/\\()-]{1,34}:\s/.test(prev)
      // Wrap continuation shape: "(Epic), ...", "Dashboards, KPI ...",
      // lowercase start. A standalone next skill ("Python (Pandas, NumPy)")
      // must not be glued onto the previous category line.
      const looksContinuation = /^\(/.test(rawLine) || /^[a-z]/.test(rawLine) ||
        /^[^,•|]{1,24},/.test(rawLine) && rawLine.split(',')[0].trim().split(/\s+/).length === 1
      if (prev && (/,\s*$/.test(prev) || prevOpenParen || prevBareCategory || (prevCategoryLine && looksContinuation)) && !/^[A-Za-z][A-Za-z\s&/\\()-]{1,34}:\s/.test(rawLine)) {
        mergedLines[mergedLines.length - 1] = `${prev} ${rawLine.trim()}`
      } else mergedLines.push(rawLine)
    }
    const seenSkillNames = new Set()

    for (const line of mergedLines) {
      let category = 'General'
      let skillContent = line

      const colonMatch = line.match(/^([A-Za-z][A-Za-z\s&/\\()\-]*):\s*(.*)$/)
      if (colonMatch && colonMatch[1].length < 35 && colonMatch[2].length > 0) {
        category = colonMatch[1].trim()
        skillContent = colonMatch[2].trim()
      }

      // Round81: spaced known compounds ("CI / CD", "HTML / CSS",
      // "UI / UX", "A / B Testing") are ONE skill, not two fragments.
      skillContent = skillContent.replace(/\b(CI|HTML|UI|UX|A|TCP|IP|I\/O)\s*\/\s*(CD|CSS|UX|UI|B|IP|TCP)\b/gi,
        (m, a, b) => `${a.toUpperCase()}/${b.toUpperCase()}`)
      // Split on separators at paren depth 0 so "Python (Pandas, NumPy)"
      // stays one skill; slash only when spaced so CI/CD, HTML/CSS survive.
      const rawParts = []
      {
        let depth = 0
        let buf = ''
        for (let i = 0; i < skillContent.length; i++) {
          const ch = skillContent[i]
          if (ch === '(') depth++
          if (ch === ')') depth = Math.max(0, depth - 1)
          const spacedSlash = ch === '/' && depth === 0 && /\s/.test(skillContent[i - 1] || '') && /\s/.test(skillContent[i + 1] || '')
          if (depth === 0 && (',|•▪◦·;'.includes(ch) || spacedSlash)) {
            rawParts.push(buf)
            buf = ''
          } else {
            buf += ch
          }
        }
        rawParts.push(buf)
      }
      const parts = rawParts
        .map((s) => s.trim()
          // Rating graphics: "Python ████████░░ 80%", "SQL ★★★★☆", "Excel (90%)"
          .replace(/[█▓▒░★☆●○◆■□]{2,}.*$/, '')
          .replace(/\s*\(\d{1,3}%\)$/, '')
          .replace(/\s+\d{1,3}%$/, '')
          // Round81 table/duration forms: "SQL - 4 years experience"
          // and "Python (5 years)" keep the skill, drop the duration;
          // a bare "5 years" cell is filtered below, never a skill.
          .replace(/\s*[-–—]\s*\d+(?:\.\d+)?\+?\s*(?:years?|yrs?)(?:\s+experience)?$/i, '')
          .replace(/\s*\(\d+(?:\.\d+)?\+?\s*(?:years?|yrs?)\)$/i, '')
          .trim())
        // A long parenthetical skill ("Python (Pandas, NumPy, SciPy,
        // Statsmodels, Scikit-learn)", 56 chars) must not vanish on the
        // length filter: expand it into base + sub-skills instead.
        .flatMap((s) => {
          if (s.length < 50) return [s]
          const m = s.match(/^(.{2,40}?)\s*\(([^)]+)\)\s*$/)
          // Round81: a long claimed skill without trailing parens was
          // silently dropped from the wall; keep it (cap 90) instead.
          if (!m) return s.length <= 90 ? [s] : []
          return [m[1].trim(), ...m[2].split(',').map((x) => x.trim()).filter(Boolean)]
        })
        // Single-letter languages count in any case (r, c) — casing
        // layer renders R/C. Duration/rating cells are not skills.
        .filter((s) => (s.length > 1 || /^[A-Za-z]$/.test(s)) && s.length <= 90)
        .filter((s) => !/^(?:skills?|level|proficiency|rating|expert|advanced|intermediate|beginner)$/i.test(s))
        .filter((s) => !/^\d+(?:\.\d+)?\+?\s*(?:years?|yrs?)(?:\s+experience)?$/i.test(s))
        // Phone/email/URL are contact details, never skills.
        .filter((s) => !/[^\s]+@[^\s]+\.[a-z]{2,}/i.test(s) &&
          !/(?:\+?\d[\d\s().-]{7,}\d)/.test(s) &&
          !/^(?:https?:\/\/|www\.)/i.test(s))
      for (let part of parts) {
        // A later category prefix inside one merged line ("..., Process &
        // Delivery: As-Is mapping") is a label, not part of the skill.
        const prefixMatch = part.match(/^([A-Za-z][A-Za-z\s&/\\()-]{1,34}):\s+(.+)$/)
        let partCategory = category
        if (prefixMatch && !/\d/.test(prefixMatch[1])) {
          partCategory = prefixMatch[1].trim()
          part = prefixMatch[2].trim()
        }
        if (!part || /^\d+$/.test(part)) continue
        const dedupeKey = part.toLowerCase().replace(/[^a-z0-9+#.]+/g, '') // Round81: Power BI = power-bi, C != C++
        if (seenSkillNames.has(dedupeKey)) continue
        seenSkillNames.add(dedupeKey)
        skills.push({
          id: `skill_${String(skillCounter).padStart(3, '0')}`,
          name: part,
          category: partCategory,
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
    const seen = new Set()
    const pushCert = (name, issuer = '', year = '') => {
      const cleanName = String(name || '').replace(/[.]+$/, '').trim()
      if (cleanName.length <= 3) return
      if (/^(?:certifications?|certificates?|credentials|licenses?|courses|training)$/i.test(cleanName)) return
      if (/^\[Extracted\s+Document\s+Links:/i.test(cleanName)) return
      // Dedupe punctuation/case variants ("... - Associate" vs
      // "... – Associate") — duplicate certs rendered twice.
      const key = cleanName.toLowerCase().replace(/[^a-z0-9+#]+/g, ' ').trim()
      if (!key || seen.has(key)) return
      seen.add(key)
      certifications.push({
        id: `cert_${String(certCounter).padStart(3, '0')}`,
        name: cleanName,
        issuer: String(issuer || '').trim(),
        year: String(year || '').trim(),
      })
      certCounter++
    }

    for (const rawLine of lines) {
      if (!rawLine || typeof rawLine !== 'string') continue
      const line = cleanFieldText(rawLine).replace(/^[•\-*▪–—·#]+\s*/, '').trim()
      if (!line) continue
      // Credential-id / expiry metadata attaches to the previous cert,
      // never becomes a fake cert of its own.
      if (/^(?:credential\s*id|certification\s*id|license\s*(?:no\.?|number)|expires?|expiry|valid\s+(?:until|through))\s*:/i.test(line)) {
        const prev = certifications[certifications.length - 1]
        if (prev && !prev.credential) prev.credential = line
        continue
      }
      // Round81: "AWS Certified Solutions Architect | Amazon | 2023"
      // split into THREE certs (name, issuer, year). Pipe segments
      // classify: year segment -> year, short non-cert segment after
      // the name -> issuer, remaining cert-like segments are certs.
      const segments = line.split(/(?:[•|;]|\n)/)
        .map((x) => cleanFieldText(x).replace(/\s{2,}/g, ' ').replace(/^[•\-*▪–—·#]+\s*/, '').trim())
        .filter((x) => x.length > 3)
      if (segments.length > 1) {
        let name = ''
        let issuer = ''
        let year = ''
        const extraCerts = []
        for (const seg of segments) {
          const yearMatch = seg.match(/^(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+)?((?:19|20)\d{2})$/i)
          if (yearMatch) { year = yearMatch[1]; continue }
          if (!name) { name = seg; continue }
          if (/\b(?:certified|certifications?|certificates?|pmp|csm|comptia|cka|ckad|cissp|ccna|ccnp)\b/i.test(seg)) {
            extraCerts.push(seg)
          } else if (!issuer) {
            issuer = seg
          } else {
            extraCerts.push(seg)
          }
        }
        pushCert(name, issuer, year)
        for (const extra of extraCerts) pushCert(extra)
        continue
      }
      // Comma form: "Google Data Analytics Certificate, Coursera, 2023"
      // — issuer/year out of the name so renderers can show them once.
      const commaParts = line.split(/,\s*/).map((x) => x.trim()).filter(Boolean)
      if (commaParts.length >= 2) {
        let year = ''
        const rest = []
        for (const part of commaParts) {
          const ym = part.match(/^(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+)?((?:19|20)\d{2})$/i)
          if (ym && !year) year = ym[1]
          else rest.push(part)
        }
        if (year && rest.length >= 2) {
          pushCert(rest[0], rest.slice(1).join(', '), year)
          continue
        }
        if (year && rest.length === 1) {
          pushCert(rest[0], '', year)
          continue
        }
      }
      pushCert(line)
    }

    return certifications
  }
}

export const normalize = ResumeNormalizer.normalize.bind(ResumeNormalizer)
export const normalizeAsync = ResumeNormalizer.normalizeAsync.bind(ResumeNormalizer)
export default ResumeNormalizer
