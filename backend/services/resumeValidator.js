/**
 * Resume Post-LLM Validator & Intake Normalizer
 * Enforces Absolute Truth, Number Integrity, Safe Marker Stripping,
 * Grammar Normalization, and Missing Keywords Injection with Evidence Verification.
 */

import { sanitizeText, sanitizeLink, sanitizeLinkedIn, sanitizeResume } from './wireupGuards.js'
import { resolveShippedRewriteText } from '../utils/emptyRewriteGuard.js'

// Code checks and warns; it never writes resume text (no tense swaps,
// no keyword weaving, no invented summary/metric). Model writes.

export const SENTINEL_ONLY = /^(?:degree|university|college|school|company|candidate|resume|n\/a|null|undefined)$/i
// "null payloads" / "undefined behavior" are legitimate tech phrases,
// not parser sentinels (Alekya v2 critic) — strip null/undefined only
// when not followed by a tech noun.
export const SENTINEL_DEBUG = /\[Extracted Document Links:[^\]]*\]|\bundefined\b(?!\s+(?:behavior|values?|variables?|functions?|errors?|types?))|\bnull\b(?!\s+(?:payloads?|values?|pointers?|checks?|safety|references?|handling|exceptions?|objects?|fields?))/gi
export const PLACEHOLDER_REGEX = /\[(?:ADD|TODO|TBD|INSERT)[^\]]*\]/i

export const BANNED_BUZZWORDS = [
  'spearheaded', 'leveraged', 'synergistic', 'cutting-edge',
  'results-driven', 'passionate', 'dynamic', 'detail-oriented',
  'responsible for', 'as measured', 'hardworking', 'team player',
]

export const META_COMMENTARY_WORDS = /\b(maintained clean chronological formatting|chronological formatting|integrating [A-Za-z0-9\s]+ into the primary|format of the resume|section with verified dates|re-written to|rewritten for ATS|as requested in the prompt)\b/i
export const ACTION_VERB_REGEX = /\b(built|developed|designed|implemented|automated|led|reduced|increased|analy[sz]ed|delivered|created|managed|architected|migrated|optimized|engineered|spearheaded|orchestrated|coordinated|facilitated|deployed|resolved|scaled|formulated|directed|established|executed)\w*/i
// Weak opener = the OPENING words hide the action ("Responsible for",
// "Worked on", "Helped with"...). The old check ran a past-tense-only
// verb list over the whole bullet, so every present-tense opener
// (Develop / Automate / Gather / Query / Run...) was flagged weak —
// 19 false warnings on one resume (reality-test critic, 22 Dec 2026).
const WEAK_OPENER_RE = /^(?:responsible\s+for|worked\s+on|helped(?:\s+with)?|assisted(?:\s+with|\s+in)?|participated(?:\s+in)?|involved\s+in|tasked\s+with|duties\s+included|in\s+charge\s+of)\b/i
const STRONG_OPENER_VERBS = new Set((
  'develop automate consolidate query gather build design run script combine analyze analyse create segment maintain streamline write explore move add set tune train clean present lead led drive deliver implement architect migrate optimize optimise engineer coordinate facilitate deploy resolve scale formulate direct establish execute manage own spearhead orchestrate reduce increase improve cut save achieve enable boost lower raise accelerate eliminate prevent grow shrink halve double triple launch introduce transform modernize modernise digitize digitise refactor debug test validate reconcile forecast model dashboard report track monitor audit review document define partner collaborate support champion own handle oversee supervise mentor coach negotiate present publish research investigate identify recommend evaluate assess measure quantify prioritize prioritise plan execute ship release integrate configure administer troubleshoot diagnose repair upgrade replace retire decommission procure source negotiate forecast budget allocate approve verify ensure enforce comply inspect certify train onboard recruit hire interview'
).split(/\s+/))
export function isWeakOpener(text) {
  const clean = (typeof text === 'string' ? text : '').replace(/^[\s\u2022\-*\u25aa\u2013\u2014]+/, '').trim() // Round76: array bullet weak-opener fake nahi
  if (!clean) return false
  if (WEAK_OPENER_RE.test(clean)) return true
  const opener = clean.match(/^([A-Za-z][A-Za-z'-]*)/)?.[1]?.toLowerCase() || ''
  if (!opener) return false
  // Present/base, past (-ed/-ied) and gerund forms of a known action verb
  // are strong openers in either tense.
  const stems = [opener, opener.replace(/ies$/, 'y'), opener.replace(/ied$/, 'y'),
    opener.replace(/ed$/, ''), opener.replace(/ed$/, 'e'),
    opener.replace(/ing$/, ''), opener.replace(/ing$/, 'e'),
    opener.replace(/es$/, ''), opener.replace(/s$/, '')]
  if (stems.some((v) => STRONG_OPENER_VERBS.has(v))) return false
  if (ACTION_VERB_REGEX.test(opener)) return false
  // Unknown opener word: only flag when it is clearly not a verb shape
  // (noun/adjective-led fragment), never merely for being unlisted.
  return !/(?:e|ed|ing|ize|ise|ify|ate)$/.test(opener)
}

// Word boundary after the corporate suffix ("Corp" must not match
// "Corporate", "Tech" must not match "technology") and a header-only
// remainder — a sentence mentioning "... Solutions team to ..." is a
// bullet, not a leaked header (live-bucket critic).
export const COMPANY_HEADER_REGEX = /^(?:(?:Kitcoek|Recibo|Accenture|Deloitte|Infosys|TCS|PwC|Amazon|Google|Microsoft)(?:\s+(?:Technologies|Tech|Solutions|Services|Pvt|Ltd|LLC|Inc|Corporation|Corp)\b\.?)?|[A-Z][A-Za-z0-9&.,-]*(?:\s+[A-Z][A-Za-z0-9&.,-]*){0,4}\s+(?:Technologies|Tech|Solutions|Pvt|Ltd|LLC|Inc|Corporation|Corp)\b\.?)(?:\s*,?\s*[A-Z][A-Za-z ,.'-]{1,30})?\s*$/i

// Safe bullet marker regex preserving leading Markdown bold tags (e.g. **Built**)
export const SAFE_BULLET_STRIP_REGEX = /^([•\-\u2022\u25E6\u2043\u2219]|\*(?!\*))\s*/

const pad = (n, w = 3) => String(n).padStart(w, '0')

/**
 * Safely extracts a clean string from any data type
 */
export function safeString(val) {
  if (!val) return ''
  if (typeof val === 'string') return val
  if (typeof val === 'number') return String(val)
  if (Array.isArray(val)) return val.map(safeString).filter(Boolean).join(' ')
  if (typeof val === 'object') {
    return safeString(val.text || val.name || val.raw || val.value || val.summary || val.description || val.title || '')
  }
  return String(val || '')
}

/**
 * Safely extracts location from string or structured object
 */
export function extractLocation(loc) {
  if (!loc) return ''
  if (typeof loc === 'string') return loc
  if (typeof loc === 'object') {
    const parts = [loc.city, loc.state, loc.country].filter(Boolean)
    if (parts.length > 0) return parts.join(', ')
    return safeString(loc)
  }
  return String(loc || '')
}

/**
 * Date Range Formatter:
 * const range = (s, e, cur) => { const end = cur ? 'Present' : (e || ''); return s && end ? `${s} – ${end}` : (end || s || ''); }
 * Never outputs 'undefined' or orphan dashes (e.g. 'Jan 2019 – ').
 */
export const formatDateRange = (s, e, cur) => {
  const cleanStart = (typeof s === 'string' ? s : '').replace(/\s*[–-]\s*$/, '').trim() // Round76: array date range fake nahi
  const rawEnd = cur ? 'Present' : (typeof e === 'string' ? e : '').replace(/^\s*[–-]\s*/, '').trim()
  const end = rawEnd === 'undefined' || rawEnd === 'null' ? '' : rawEnd
  const start = cleanStart === 'undefined' || cleanStart === 'null' ? '' : cleanStart

  if (start && end && start !== end) {
    return `${start} – ${end}`
  }
  return end || start || ''
}

/**
 * Grammar & Legacy Phrase Normalizer
 * Eliminates orphan commas, broken prepositions, and repairs known glitches.
 */
export function repairGrammar(rawText) {
  if (!rawText || typeof rawText !== 'string') return ''

  let text = rawText
    // Safe bullet marker stripping preserving **bold**
    .replace(SAFE_BULLET_STRIP_REGEX, '')
    // Repair legacy broken phrases
    .replace(/\bEliminated of manual\b/gi, 'Eliminated manual')
    .replace(/\breduced of\b/gi, 'reduced')
    .replace(/\bassisted with to\b/gi, 'assisted with')
    .replace(/\bachievedsecurity\b/gi, 'achieved security')
    // NOTE: no invented-metric repair here. The old sanitization ->
    // "achieving 100% security audit compliance" replacement fabricated
    // a metric; grammar cleanup must never add claims.
    .replace(/\bzero-\s+downtime\b/gi, 'zero-downtime')
    .replace(/\bintent-\s+classification\b/gi, 'intent-classification')
    .replace(/\s*—\s*/g, ', ')
    .replace(SENTINEL_DEBUG, '')
    // Clean dangling placeholder phrases cleanly
    .replace(/\s*,?\s*(?:achieving|supporting|delivering|by|with|to|for|at|across)\s*\[(?:ADD|TODO|TBD|INSERT)[^\]]*\]/gi, '')
    .replace(PLACEHOLDER_REGEX, '')
    // Strip orphan prepositions before punctuation
    .replace(/\s+(?:by|to|of|across|for|with|at|in|from|supporting|driving|achieving|delivering)\s*([.,;])/gi, '$1')
    .replace(/\s*,+\s*,+/g, ', ')
    .replace(/\s+([.,;])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim()

  return text
}

import {
  extractNumbers,
  findNumberViolations,
  injectKeywordNaturally,
} from './keywordInjector.js'
import { formatSkillTitleCase, normalizeCategorizedSkills } from './skillCasing.js'

export { formatSkillTitleCase, normalizeCategorizedSkills }

export {
  extractNumbers,
  findNumberViolations,
  injectKeywordNaturally,
}


/**
 * Bracket-Aware Skill Tokenizer:
 * Never splits skills across unclosed parentheses (...) or compound slashes (A/B Testing, CI/CD).
 */
export function tokenizeSkillsSafe(rawSkillStr) {
  if (!rawSkillStr || typeof rawSkillStr !== 'string') return []
  const tokens = []
  let current = []
  let depth = 0

  for (let i = 0; i < rawSkillStr.length; i++) {
    const ch = rawSkillStr[i]
    if (ch === '(') depth++
    else if (ch === ')') depth = Math.max(0, depth - 1)

    if ((ch === ',' || ch === ';') && depth === 0) {
      const token = current.join('').trim()
      if (token) tokens.push(token)
      current = []
    } else {
      current.push(ch)
    }
  }

  const lastToken = current.join('').trim()
  if (lastToken) tokens.push(lastToken)
  return tokens
}

/**
 * Identifies if a bullet is purely a leaked employer/location header
 */
export function isLeakedHeader(text) {
  const t = (typeof text === 'string' ? text : '').trim() // Round76: array header leaked fake nahi
  if (t.length < 15) return true
  const isCompanyLike = COMPANY_HEADER_REGEX.test(t)
  // "Worked / Partnered / Supported ..." openers are bullets, never headers.
  const hasBulletOpener = /^(?:worked|partnered|supported|assisted|contributed|provided|performed|handled|utilized|used|applied|responsible)\b/i.test(t)
  return isCompanyLike && !hasBulletOpener && !ACTION_VERB_REGEX.test(t)
}

const SHORT_MONTHS = {
  jan: 'Jan', january: 'Jan',
  feb: 'Feb', february: 'Feb',
  mar: 'Mar', march: 'Mar',
  apr: 'Apr', april: 'Apr',
  may: 'May',
  jun: 'Jun', june: 'Jun',
  jul: 'Jul', july: 'Jul',
  aug: 'Aug', august: 'Aug',
  sep: 'Sep', sept: 'Sep', september: 'Sep',
  oct: 'Oct', october: 'Oct',
  nov: 'Nov', november: 'Nov',
  dec: 'Dec', december: 'Dec',
}

/**
 * Education Date Formatter
 * Standardizes months to 3-letter abbreviations and ranges with en-dash.
 * E.g. "December 2022 - August 2024" -> "Dec 2022 – Aug 2024", "2024" -> "2024"
 */
export function formatEducationDates(dates, startDate, endDate) {
  const formatShortMonth = (str) => {
    if (!str) return ''
    return String(str)
      .replace(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(\d{4})\b/gi, (_match, m, y) => {
        const shortM = SHORT_MONTHS[m.toLowerCase()] || m
        return `${shortM} ${y}`
      })
      .replace(/\b(0?[1-9]|1[0-2])\/(\d{4})\b/g, (_match, m, y) => {
        const monthNames = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
        const shortM = monthNames[parseInt(m, 10)] || m
        return `${shortM} ${y}`
      })
  }

  let s = startDate ? formatShortMonth(String(startDate).trim()) : ''
  let e = endDate ? formatShortMonth(String(endDate).trim()) : ''

  if (s && e && s !== e) {
    return `${s} – ${e}`
  }
  if (!dates) return e || s || ''

  let clean = formatShortMonth(String(dates).trim())
  clean = clean.replace(/\s*(?:–|—|-|\bto\b)\s*/gi, ' – ')
  clean = clean.replace(/\bexpected\b/i, 'Expected')
  return clean
}

/**
 * Universal Education Item Normalizer
 * Guarantees distinct school, degree, location, and full-month dates.
 */
export function normalizeEducationItem(edu) {
  if (!edu) return { school: '', degree: '', location: '', dates: '' }
  if (typeof edu === 'string') {
    let raw = edu
    let location = ''
    const locMatch = raw.match(/\b([A-Za-z\s.-]+,\s*[A-Z]{2}(?:\s*USA)?|[A-Za-z\s.-]+,\s*(?:India|USA|UK|Canada|Germany))\b/i)
    if (locMatch) {
      location = locMatch[0].trim()
      raw = raw.replace(locMatch[0], '')
    }

    let dates = ''
    const dateMatch = raw.match(
      /\b(?:expected\s+)?(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+)?(?:\d{4})\s*(?:–|—|-|\bto\b)\s*(?:(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+)?(?:\d{4})|present|current|expected)\b|\b(?:expected\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(?:19|20)\d{2}\b|\b(?:expected\s+)?(?:19|20)\d{2}\b/i
    )
    if (dateMatch) {
      dates = dateMatch[0].trim()
      raw = raw.replace(dateMatch[0], '')
    }

    const remaining = raw.split(/,\s*/).map((p) => p.trim()).filter((p) => p.length >= 2)
    let school = ''
    let degree = ''
    let gpa = ''
    for (const p of remaining) {
      // Round81: "BCA, Gujarat University, 2022, CGPA 7.44" made
      // "CGPA 7.44" the degree. GPA is its own preserved field.
      if (/^(?:cgpa|gpa|percentage)\b/i.test(p)) { gpa = p; continue }
      if (/\b(university|institute|college|school|academy|polytechnic|iit|nit|bits|kit|stevens)\b/i.test(p)) {
        school = p
      } else if (/\b(master|bachelor|b\.?tech|m\.?tech|m\.?s\.?|b\.?s\.?|ph\.?d|mba|bca|mca|bba|b\.?com|m\.?com|b\.?sc|m\.?sc|hsc|ssc|diploma|associate|science|degree|engineering)\b/i.test(p)) {
        degree = p
      } else if (!school) {
        school = p
      } else if (!degree) {
        degree = p
      }
    }
    return {
      school,
      degree,
      location,
      dates: formatEducationDates(dates),
      ...(gpa ? { gpa } : {}),
    }
  }

  let school = safeString(edu.school || edu.institution || edu.university || '').trim()
  let degree = safeString(edu.degree || edu.degreeName || '').trim()
  let location = extractLocation(edu.location)
  const rawDateCandidate =
    edu.dates ||
    edu.year ||
    edu.graduationYear ||
    edu.graduationDate ||
    edu.gradYear ||
    edu.gradDate ||
    edu.date ||
    edu.period ||
    edu.completionDate ||
    edu.time ||
    ''
  let dates = formatEducationDates(rawDateCandidate, edu.startDate, edu.endDate)

  // Recovery: if dates is missing or empty, search school and degree for valid graduation date
  if (!dates) {
    const embeddedDateRegex = /\b(?:expected\s+)?(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+)?(?:\d{4})\s*(?:–|—|-|\bto\b)\s*(?:(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+)?(?:\d{4})|present|current|expected)\b|\b(?:expected\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(?:19|20)\d{2}\b|\b(?:expected\s+)?(?:19|20)\d{2}\b/i
    const mDeg = degree.match(embeddedDateRegex)
    if (mDeg) {
      dates = formatEducationDates(mDeg[0])
      degree = degree.replace(mDeg[0], '').replace(/[(),]/g, ' ').replace(/\s+/g, ' ').trim()
    } else {
      const mSch = school.match(embeddedDateRegex)
      if (mSch) {
        dates = formatEducationDates(mSch[0])
        school = school.replace(mSch[0], '').replace(/[(),]/g, ' ').replace(/\s+/g, ' ').trim()
      }
    }
  }

  // Location recovery if location is missing but inside school or degree
  if (!location) {
    const locRegex = /,\s*([A-Za-z\s.-]+,\s*[A-Z]{2}(?:\s*USA)?|[A-Za-z\s.-]+,\s*(?:India|USA|UK|Canada|Germany))\s*$/i
    const mSchool = school.match(locRegex)
    if (mSchool) {
      location = mSchool[1].trim()
      school = school.replace(locRegex, '').trim()
    } else {
      const mDegree = degree.match(locRegex)
      if (mDegree) {
        location = mDegree[1].trim()
        degree = degree.replace(locRegex, '').trim()
      }
    }
  }

  // If school is missing but degree contains an institution name
  if (!school && degree && /\b(university|institute|college|school|academy|polytechnic|iit|nit|bits|kit|stevens)\b/i.test(degree)) {
    const parts = degree.split(/,\s*/)
    if (parts.length >= 2) {
      const instIdx = parts.findIndex((p) => /\b(university|institute|college|school|academy|polytechnic|iit|nit|bits|kit|stevens)\b/i.test(p))
      if (instIdx !== -1) {
        school = parts[instIdx].trim()
        degree = parts.filter((_, i) => i !== instIdx).join(', ').trim()
      }
    }
  }

  if (SENTINEL_ONLY.test(school)) school = ''
  if (SENTINEL_ONLY.test(degree)) degree = ''

  // Round81: GPA/details survive normalization (original numbers).
  const gpa = safeString(edu.gpa || edu.cgpa || '').trim()
  const details = Array.isArray(edu.details) ? edu.details.map((d) => safeString(d)).filter(Boolean) : []
  return { school, degree, location, dates, ...(gpa ? { gpa } : {}), ...(details.length ? { details } : {}) }
}

/**
 * Decodes HTML entities (handles &amp;, &Amp;, &lt;, &gt;, &quot;, &#39;, &apos;, &#x2F;)
 */
export function decodeHtmlEntities(str) {
  if (!str || typeof str !== 'string') return '' // Round56: array passthrough, caller .trim() crash
  return str
    .replace(/&(?:amp|Amp);?/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x2F;/gi, '/')
    // Team5 M09: after decode, a live tag never goes out.
    .replace(/<\s*script\b[^>]*>[\s\S]*?<\s*\/\s*script\s*>/gi, '')
    .replace(/<\s*\/?\s*(script|iframe|svg|object|embed|link|meta)\b[^>]*>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
}

/**
 * Normalizes target role title to prevent duplicate prefixes (e.g. "Senior Senior Full Stack...")
 */
export function cleanTargetRoleTitle(prefixIn, baseIn) {
  // Round49: object/true role "[object Object]"/"true" title banta tha.
  const prefix = typeof prefixIn === 'string' ? prefixIn : ''
  const baseRole = typeof baseIn === 'string' ? baseIn : ''
  if (!baseRole.trim() && !prefix.trim()) return 'Professional'
  if (!baseRole.trim()) return prefix.trim()
  if (!prefix.trim()) {
    return baseRole
      .replace(/^((?:senior|lead|principal|staff|junior|mid-level)\s+)(?:\1)+/i, '$1')
      .trim()
  }
  const clean = baseRole.replace(/^((?:senior|lead|principal|staff|junior|mid-level)\s+)+/i, '').trim()
  return `${prefix.trim()} ${clean}`.trim()
}

/**
 * Gracefully cleans placeholder clauses from bullet rewrites
 * E.g. "...reducing approval latency by [ADD: 40%]." -> clean period "."
 * Never eats trailing clauses (e.g. "...by [ADD: ...] and boosted system throughput." -> "...and boosted system throughput.")
 */
export function cleanPlaceholderGraceful(text) {
  if (!text || typeof text !== 'string') return ''
  let cleaned = decodeHtmlEntities(text)
  // Strip unrendered template variables like {{targetRole}} or {{currentCompany}}
  cleaned = cleaned.replace(/\{\{[A-Za-z0-9_]+\}\}/g, '')

  // 1. Strip subordinate participial clauses containing placeholders: e.g. ", reducing latency by [ADD: ...]" or ", achieving [ADD: ...] across teams."
  cleaned = cleaned.replace(/,\s*(?:reducing|securing|achieving|supporting|delivering|improving|cutting|saving|driving|scaling|optimizing|boosting|generating|utilizing|leveraging)(?:\s+[a-z0-9\s]+)?\s*(?:by|with|to)?\s*\[(?:ADD|TODO|TBD|INSERT)[^\]]*\](?:\s+across\s+[a-z0-9\s]+)?/gi, '')

  // 2. Strip dangling verbs immediately preceding bracket placeholders: e.g. "utilized by [ADD: ...]" or "leveraged with [ADD: ...]"
  cleaned = cleaned.replace(/\s+(?:utilized|leveraged|achieving|securing|supporting|delivering|utilizing|driving|scaling)\s*(?:by|with|to)?\s*\[(?:ADD|TODO|TBD|INSERT)[^\]]*\]/gi, '')

  // 3. Replace 'by [ADD: ...] and boosted...' -> 'and boosted...'
  cleaned = cleaned.replace(/\b(?:by|with)\s*\[(?:ADD|TODO|TBD|INSERT)[^\]]*\]\s*(and|while|to)\b/gi, '$1')

  // 4. Strip any remaining raw bracket placeholder: e.g. "[ADD: ...]"
  cleaned = cleaned.replace(/\[(?:ADD|TODO|TBD|INSERT)[^\]]*\]/gi, '')

  // Purge repetitive microservice boilerplate clauses
  cleaned = cleaned.replace(/,?\s*by establishing decoupled microservice boundaries and resilient caching(?:,\s*enhancing operational throughput,\s*reducing execution latency,\s*and ensuring continuous production uptime)?\.?/gi, '.')
  cleaned = cleaned.replace(/,?\s*enhancing operational throughput,\s*reducing execution latency,\s*and ensuring continuous production uptime\.?/gi, '.')

  // 4b. Collapse duplicated prepositions
  cleaned = cleaned.replace(/\b(by|with|to|in|of|for|and|on|at|from)\s+\1\b/gi, '$1')

  // 5. Clean hanging verbs or prepositions left before punctuation at sentence boundaries: e.g. "utilized." -> "." or "by." -> "."
  cleaned = cleaned.replace(/\s+(?:utilized|leveraged|utilizing|achieved|driven|by|with|to|of|for|at|in|from)\s*([.,;])/gi, '$1')

  // 6. Normalize punctuation and whitespace: e.g. ",." -> "."
  cleaned = cleaned.replace(/\s*,\s*\./g, '.')
  cleaned = cleaned.replace(/,\s*,/g, ',')
  cleaned = cleaned.replace(/\s{2,}/g, ' ').trim()
  cleaned = cleaned.replace(/\s+\./g, '.')
  cleaned = cleaned.replace(/\.+$/, '.')
  if (cleaned && !/[.!?]$/.test(cleaned)) {
    cleaned += '.'
  }
  return cleaned
}
export const cleanPlaceholderClause = cleanPlaceholderGraceful

/**
 * Builds multi-strategy rewrite index:
 * 1. bulletId / id exact match
 * 2. exact text match (case-insensitive, trimmed)
 * 3. 35-character normalized prefix match
 */
export function buildRewriteLookup(tailoredBullets = []) {
  const idMap = new Map()
  const entriesByLoose = new Map()

  const normSpaces = (str) =>
    String(str || '')
      .replace(/[\u00A0\u202F\u2007]/g, ' ')
      .replace(/[\u2010\u2011\u2012\u2013\u2014]/g, '-')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/^([•\-\*\u2022\u25e6\u2043\u2219]|\*(?!\*))\s*/, '')
      .replace(/\s+/g, ' ')
      .trim()

  const normLoose = (str) =>
    normSpaces(str)
      .toLowerCase()
      .replace(/[.,;:!?]+$/g, '')
      .trim()

  const getBulletIdVariants = (rawId) => {
    if (!rawId) return []
    const s = String(rawId).trim()
    const variants = new Set([s, s.toLowerCase()])
    const m = s.match(/^(exp|experience|proj|projects)_(\d+)_b(\d+)$/i)
    if (m) {
      const sec = m[1].toLowerCase()
      const rawIdx1 = m[2]
      const rawIdx2 = m[3]
      const isExp = sec.startsWith('exp')
      const shortSec = isExp ? 'exp' : 'proj'
      const longSec = isExp ? 'experience' : 'projects'
      // Keep padded (1-indexed: exp_001_b02) and unpadded (0-indexed: experience_1_b2) strictly separate!
      variants.add(`${shortSec}_${rawIdx1}_b${rawIdx2}`)
      variants.add(`${longSec}_${rawIdx1}_b${rawIdx2}`)
    }
    return Array.from(variants)
  }

  const companyMatches = (entryCompany, targetCompany) => {
    const ec = normLoose(entryCompany)
    const tc = normLoose(targetCompany)
    if (!ec || !tc) return true
    return ec === tc || ec.includes(tc) || tc.includes(ec)
  }

  if (Array.isArray(tailoredBullets)) {
    tailoredBullets.forEach((item, idx) => {
      if (!item) return
      const id = item.bulletId || item.id
      const origText = item.original || item.originalText || item.text || item.bullet || ''
      // Verify6: proposedRewrite/improved were missing here and
      // `rewritten` won over the alias carrying the woven clause —
      // DOCX shipped without the skill weaveGate counted. One
      // declared-aware shipped text for every alias shape.
      const rawRewrite = resolveShippedRewriteText(item) || null

      if (!rawRewrite || typeof rawRewrite !== 'string') return

      const cleanRw = cleanPlaceholderClause(normSpaces(rawRewrite))
      if (!cleanRw) return

      const hadPlaceholder = PLACEHOLDER_REGEX.test(rawRewrite)
      const inferredSection = item.section || (id && /^proj/i.test(String(id)) ? 'projects' : (id && /^exp/i.test(String(id)) ? 'experience' : ''))
      const entry = {
        _uid: id ? `id:${String(id)}` : `idx:${idx}`,
        text: cleanRw,
        normRw: normLoose(cleanRw),
        hadPlaceholder,
        raw: rawRewrite,
        section: inferredSection,
        company: String(item.company || '').trim(),
        addedMetrics: Array.isArray(item.addedMetrics) ? item.addedMetrics : [],
      }

      if (id) {
        for (const v of getBulletIdVariants(id)) {
          if (!idMap.has(v)) idMap.set(v, entry)
        }
      }
      if (origText && typeof origText === 'string') {
        const loose = normLoose(origText)
        if (loose.length >= 20) {
          const list = entriesByLoose.get(loose) || []
          list.push(entry)
          entriesByLoose.set(loose, list)
        }
      }
    })
  }

  const usedRewriteIds = new Set()
  const usedRewrittenTexts = new Set()

  const tryClaim = (entry) => {
    if (!entry) return null
    if (usedRewriteIds.has(entry._uid)) return null
    if (entry.normRw && usedRewrittenTexts.has(entry.normRw)) return null
    usedRewriteIds.add(entry._uid)
    if (entry.normRw) usedRewrittenTexts.add(entry.normRw)
    return entry
  }

  return {
    findRewrite(bulletIds, rawText, { section = '', company = '' } = {}) {
      const ids = Array.isArray(bulletIds) ? bulletIds : [bulletIds]
      for (const bid of ids) {
        if (!bid) continue
        for (const v of getBulletIdVariants(bid)) {
          const hit = idMap.get(v)
          if (hit && (!section || !hit.section || hit.section === section)) {
            const claimed = tryClaim(hit)
            if (claimed) return claimed
          }
        }
      }
      if (rawText && typeof rawText === 'string') {
        const loose = normLoose(rawText)
        if (loose.length >= 20 && entriesByLoose.has(loose)) {
          const candidates = entriesByLoose.get(loose)
          for (const hit of candidates) {
            if (section && hit.section && hit.section !== section) continue
            if (!companyMatches(hit.company, company)) continue
            const claimed = tryClaim(hit)
            if (claimed) return claimed
          }
        }
      }
      return null
    },
  }
}

/**
 * Categorizes a skill into an exact ATS bucket based on universal multi-domain taxonomy
 */
export function determineSkillBucket(skill, targetRole = '') {
  if (typeof skill !== 'string' || !skill.trim()) return '' // Round73 array/empty skill par default Backend bucket fake nahi
  targetRole = typeof targetRole === 'string' ? targetRole : '' // Round73 array role coercion nahi
  const low = skill // Round56: ['SQL'] asal bucket fake
    .replace(/\s*\([^)]*\)$/, '')
    .toLowerCase()
    .trim()

  // 1. Non-Tech / Functional Roles (Product, Operations, Healthcare, Finance, HR, Marketing, Sales)
  const isNonTechRole =
    /product\s+manager|project\s+manager|scrum|design|ux\b|ui\b|marketing|sales|recruiter|human\s+resources|hr\b|finance|financial|accountant|nurse|healthcare|clinical|operations|supply\s+chain|compliance|business\s+analyst/i.test(targetRole) &&
    !/engineer|developer|architect|data\s+scientist|data\s+engineer|devops/i.test(targetRole)

  if (isNonTechRole) {
    if (/jira|figma|excel|powerpoint|word|salesforce|sap|epic|workday|asana|trello|hubspot|tableau|power\s*bi|quickbooks|notion|confluence|slack|postman|software|system|tool|crm|erp/i.test(low)) {
      return 'Tools & Systems'
    }
    return 'Core Competencies'
  }

  // 2. Data Roles (Data Analyst, BI, Analytics Engineer)
  const isDataRole = /data|analyst|analytics|bi\b|sql|tableau|power bi/i.test(targetRole) && !/software|full\s*stack|backend/i.test(targetRole)

  if (isDataRole) {
    if (/sql|snowflake|bigquery|postgresql|mysql|t-sql|queries/i.test(low)) return 'SQL & Core Database'
    if (/power bi|tableau|looker|excel|dashboards|reporting|dax/i.test(low)) return 'BI & Visualization'
    if (/python|machine learning|predictive|regression|hypothesis|a\/b|pandas|numpy/i.test(low)) return 'Analytics & Machine Learning'
    if (/aws|azure|dbt|alteryx|airflow|etl|databricks|spark/i.test(low)) return 'Cloud & Data Engineering'
    return 'Business Analysis & Process'
  }

  // 3. Technical Universal Taxonomy (SWE, DevOps, AI/ML, Cloud)
  // Programming Languages & Frameworks
  if (/python|javascript|typescript|go\b|golang|bash|c\+\+|java\b|\bc\b|\br\b|rust|c#|ruby|php|kotlin|swift/i.test(low)) {
    return 'Programming Languages'
  }
  // AI & Machine Learning Systems
  if (/langchain|fastmcp|smolagents|rag|llm|tensorflow|pytorch|openai|gemini|nlp|genai|scikit|huggingface/i.test(low)) {
    return 'AI & Machine Learning Systems'
  }
  // Cloud & DevOps
  if (/aws|docker|kubernetes|terraform|ci\/cd|jenkins|git\b|cloud|linux|gcp|azure|ansible|helm/i.test(low)) {
    return 'Cloud & DevOps'
  }
  // Databases & Data Systems / Messaging
  if (/sql|postgresql|postgres|mysql|sqlite|mongodb|redis|cassandra|elasticsearch|dynamodb|kafka|rabbitmq|pub\/sub|message queue|caching|snowflake|dbt|spark/i.test(low)) {
    return 'Databases & Messaging'
  }
  // Analytics, BI & Tools
  if (/tableau|power\s*bi|excel|jira|figma|postman|splunk|grafana|datadog|looker|confluence/i.test(low)) {
    return 'Analytics, BI & Tools'
  }
  // Core Domain Competencies
  if (/project management|regulatory compliance|financial modeling|system architecture|agile|sdlc|cross-functional/i.test(low)) {
    return 'Core Domain Competencies'
  }
  // Backend & APIs (e.g. Spring Boot, FastAPI, Node.js, Express, REST, GraphQL, JWT / OAuth 2.0, microservices)
  if (/fastapi|node|express|flask|django|react|next\.js|rest|graphql|microservices|system design|spring|spring boot|api|apis|jwt|oauth|auth0/i.test(low)) {
    return 'Backend & APIs'
  }

  if (/database|query|queries|cache/i.test(low)) return 'Databases & Messaging'
  return 'Backend & APIs'
}

/** Normalized URL key for link dedupe (scheme/www/trailing slash off). */
export function normalizeLinkKey(url = '') {
  return (typeof url === 'string' ? url : '').trim().toLowerCase() // Round56: array link asal key fake
    .replace(/^\[.*?\]\((.*?)\)$/, '$1')
    .replace(/^https?:\/\/(?:www\.)?/, '')
    .replace(/\/+$/, '')
}

/**
 * A bare label ("LinkedIn", "GitHub", "Portfolio") or a synthesized
 * generic URL (linkedin.com/in/LinkedIn) is NOT a real link — never
 * render or invent one (live-bucket critic).
 */
export function isGenericOrInventedLink(url = '') {
  const u = String(url || '').trim()
  if (!u) return true
  if (/^(?:javascript|vbscript|data|file|blob):/i.test(u.replace(/[\u0000-\u0020]/g, ''))) return true // Team1: dangerous scheme = invented/dangerous link
  if (/^\/\//.test(u)) return true // protocol-relative = an outside host
  if (/^(?:linkedin|github|gitlab|portfolio|website|kaggle|leetcode|hackerrank|profile|link)$/i.test(u)) return true
  if (/linkedin\.com\/in\/(?:linkedin|profile|user|username|name)\/?$/i.test(u)) return true
  if (/github\.com\/(?:github|profile|user|username)\/?$/i.test(u)) return true
  return false
}

/**
 * Universal Canonical Adapter: Normalizes all raw parser variations
 * into consistent fields (candidate_name, target_role, contact, experiences with IDs)
 */
// Team5 M05/M11/M12/N29: huge input caps — content is not silently cut;
 // cap flags are in the return; a duplicate exact bullet only once.
export function capBullets(list = [], { max = 40, maxChars = 1500 } = {}) {
  const seen = new Set(); const out = []; let cappedOut = 0, duplicatesRemoved = 0, truncated = 0
  for (const b of Array.isArray(list) ? list : []) {
    let text = decodeHtmlEntities(safeString(b)).replace(/[\r\n]+/g, ' ').trim()
    if (!text) continue
    if (text.length > maxChars) { text = text.slice(0, maxChars).trim(); truncated++ }
    const key = text.toLowerCase()
    if (seen.has(key)) { duplicatesRemoved++; continue }
    seen.add(key)
    if (out.length >= max) { cappedOut++; continue }
    out.push({ text, orig: b })
  }
  return { bullets: out, cappedOut, duplicatesRemoved, truncated }
}
const cleanName = (n) => {
  const t = sanitizeText(decodeHtmlEntities(safeString(n))).replace(/[\r\n]+/g, ' ')
    .replace(/[^\p{L}\p{M} .'-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 80)
  return /\p{L}/u.test(t) ? t : ''
}
const cleanEmail = (e) => {
  const rawE = safeString(e).trim(); if (/\s/.test(rawE)) return ''
  const t = rawE.slice(0, 254)
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(t) ? t : ''
}
export function normalizeCanonical(rawInput = {}) {
  // Team1: null/string/array input gives a graceful empty canonical, no crash/invent.
  const rawObj = (rawInput && typeof rawInput === 'object' && !Array.isArray(rawInput)) ? rawInput : {}
  // Team1: injection sanitize on entry (script/onerror/svg/iframe/js link).
  const raw = sanitizeResume(rawObj).resume
  const c = raw.candidate || {}
  // Round6 failure injection: mistyped (string/object) sections from
  // a malformed LLM canonical crashed .map; coerce to empty list.
  const exps = Array.isArray(raw.experiences) ? raw.experiences
    : Array.isArray(raw.experience) ? raw.experience : []
  const projs = Array.isArray(raw.projects) ? raw.projects
    : Array.isArray(raw.featuredProjects) ? raw.featuredProjects : []
  const edu = raw.education || raw.educations || []
  const certs = raw.certifications || raw.licensesAndCertifications || raw.canonicalResume?.certifications || []
  const toTextList = (arr) => (Array.isArray(arr) ? arr : [])
    .map((item) => decodeHtmlEntities(safeString(typeof item === 'string' ? item : (item?.name || item?.text || item?.title || ''))))
    .filter(Boolean)
  const achievements = toTextList(raw.achievements || raw.canonicalResume?.achievements || [])
  const languages = toTextList(raw.languages || raw.canonicalResume?.languages || [])
  const links = (Array.isArray(raw.links) ? raw.links : (raw.canonicalResume?.links || []))
    .map((item) => (typeof item === 'string'
      ? { label: '', url: item.trim() }
      : {
          label: safeString(item?.label || item?.name || item?.title || ''),
          url: safeString(item?.url || item?.link || item?.href || ''),
        }))
    .filter((l) => l.url)

  let rawSummary = safeString(
    raw.summary?.text ?? (typeof raw.summary === 'string' ? raw.summary : (raw.professional_summary || raw.summaryText || ''))
  )
  const rawTarget = safeString(c.targetRole || raw.target_role || raw.targetRole || '')
  const cleanTarget = cleanTargetRoleTitle('', decodeHtmlEntities(rawTarget))

  // Headline preservation: the candidate's own headline carries domain +
  // tool keywords ("Data Analyst | Supply Chain Analytics | SQL | Python
  // | Power BI"). target_role alone ("Data Analyst") must never replace
  // it at render time (reality-test critic, 22 Dec 2026). Pick the
  // richest headline-shaped value from every shape the pipeline emits.
  const headlineCandidates = [
    safeString(raw.headline || ''),
    safeString(c.headline || ''),
    safeString(raw.originalHeadline || ''),
    ...(Array.isArray(raw.header) ? raw.header.map((l) => safeString(l)) : []),
  ].map((h) => decodeHtmlEntities(h).trim())
    .filter((h) => h && !h.includes('@') && !/\d{3}[-. ]\d{3}/.test(h) &&
      h.toLowerCase() !== safeString(c.name || raw.candidate_name || '').toLowerCase())
  const headline = headlineCandidates
    .sort((a, b) => (b.includes('|') - a.includes('|')) || (b.length - a.length))[0] || ''

  // Contact: merge nested (candidate.contact / raw.contact) and top-level
  // shapes, then expose BOTH — nested `contact` and flattened top-level
  // phone/email/location/linkedin/github/portfolio — so no renderer can
  // silently drop the contact line by reading the other shape.
  const contact = {}
  for (const src of [c.contact, raw.contact]) {
    if (src && typeof src === 'object') {
      for (const [k, v] of Object.entries(src)) {
        if (v && !contact[k]) contact[k] = v
      }
    }
  }
  for (const key of ['phone', 'email', 'location', 'linkedin', 'github', 'portfolio', 'website']) {
    if (!contact[key] && (raw[key] || c[key])) contact[key] = raw[key] || c[key]
  }
  if (contact.location && typeof contact.location === 'object') {
    contact.location = extractLocation(contact.location)
  }
  // Bare labels are not URLs: "LinkedIn" in the linkedin field must not
  // become linkedin.com/in/LinkedIn downstream.
  for (const key of ['linkedin', 'github', 'portfolio', 'website']) {
    if (contact[key] && isGenericOrInventedLink(contact[key])) contact[key] = ''
  }
  // Team1 wire-up: injection sanitize — drop a dangerous scheme/host-spoof link;
  // a correct https/mailto/tel/bare-domain survives. LinkedIn only a full profile URL.
  if (contact.linkedin) contact.linkedin = sanitizeLinkedIn(contact.linkedin)
  for (const key of ['github', 'portfolio', 'website']) {
    if (contact[key]) contact[key] = sanitizeLink(contact[key])
  }
  // LINKS section must not repeat the contact line: drop links that
  // duplicate contact linkedin/github/portfolio, generic labels, and
  // duplicates within the list itself (all four live resumes had a
  // duplicate LINKS section).
  const contactLinkKeys = new Set(
    [contact.linkedin, contact.github, contact.portfolio, contact.website]
      .filter(Boolean).map(normalizeLinkKey)
  )
  const seenLinkKeys = new Set()
  const cleanedLinks = links.filter((l) => {
    if (isGenericOrInventedLink(l.url)) return false
    const key = normalizeLinkKey(l.url)
    if (!key || contactLinkKeys.has(key) || seenLinkKeys.has(key)) return false
    seenLinkKeys.add(key)
    return true
  })

  return {
    ...raw,
    candidate_name: cleanName(c.name || raw.candidate_name || raw.name || ''),
    target_role: cleanTarget,
    headline: headline ? formatSkillTitleCase(headline) : '',
    contact,
    phone: contact.phone || '',
    email: cleanEmail(contact.email || ''),
    location: contact.location || '',
    linkedin: contact.linkedin || '',
    github: contact.github || '',
    portfolio: contact.portfolio || contact.website || '',
    skills: (raw.skills && typeof raw.skills === 'object' && !Array.isArray(raw.skills))
      ? normalizeCategorizedSkills(raw.skills)
      : raw.skills,
    summary: sanitizeText(decodeHtmlEntities(rawSummary)),
    years_of_experience: raw.years_of_experience ?? raw.yearsExperience ?? null, // Team1: the invented 3 years band is off, unknown = null
    experiences: exps.map((e, i) => {
      const id = e.id ?? `exp_${pad(i + 1, 3)}`
      return {
        ...e,
        id,
        company: decodeHtmlEntities(safeString(e.company || e.employer || '')),
        role: decodeHtmlEntities(safeString(e.role || e.title || '')),
        location: decodeHtmlEntities(extractLocation(e.location)),
        duration: formatDateRange(e.startDate, e.endDate || e.duration, e.isCurrent) || safeString(e.duration || '').replace(/\s*[–-]\s*$/, ''),
        bullets: capBullets(e.bullets || []).bullets.map(({ text, orig }, j) => {
          const bId = (typeof orig === 'object' && orig?.id) ? orig.id : `${id}_b${pad(j + 1, 2)}`
          return { id: bId, text }
        }),
      }
    }),
    projects: projs.map((p, i) => {
      const id = p.id ?? `proj_${pad(i + 1, 3)}`
      return {
        ...p,
        id,
        title: decodeHtmlEntities(safeString(p.title || p.name || 'Project')),
        techStack: decodeHtmlEntities(safeString(p.techStack || (Array.isArray(p.technologies) ? p.technologies.join(', ') : (p.technologies || '')))),
        dates: formatDateRange(p.startDate, p.endDate || p.dates, false) || safeString(p.dates || '').replace(/\s*[–-]\s*$/, ''),
        description: safeString(p.description || ''),
        link: safeString(p.link || p.url || p.demo || p.github || ''),
        url: safeString(p.url || p.link || p.demo || p.github || ''),
        bullets: capBullets(Array.isArray(p.bullets) && p.bullets.length > 0 ? p.bullets : [p.description].filter(Boolean)).bullets.map(({ text, orig }, j) => {
          const bId = (typeof orig === 'object' && orig?.id) ? orig.id : `${id}_b${pad(j + 1, 2)}`
          return { id: bId, text }
        }),
      }
    }),
    education: (Array.isArray(edu) ? edu : []).map((ed) => {
      const norm = normalizeEducationItem(ed)
      return {
        degree: decodeHtmlEntities(norm.degree),
        school: decodeHtmlEntities(norm.school),
        location: decodeHtmlEntities(norm.location),
        dates: decodeHtmlEntities(norm.dates),
        ...(norm.gpa ? { gpa: decodeHtmlEntities(norm.gpa) } : {}),
        ...(norm.details?.length ? { details: norm.details.map((d) => decodeHtmlEntities(d)) } : {}),
      }
    }),
    // Round81: issuer/year/credential survive — mapping certs to bare
    // name strings dropped them before render.
    certifications: (Array.isArray(certs) ? certs : []).map((ct) => {
      if (typeof ct === 'string') return decodeHtmlEntities(ct)
      const name = decodeHtmlEntities(safeString(ct?.name || ct?.title || ''))
      if (!name) return ''
      return {
        name,
        issuer: decodeHtmlEntities(safeString(ct?.issuer || '')),
        year: safeString(ct?.year || ''),
        ...(ct?.credential ? { credential: safeString(ct.credential) } : {}),
      }
    }).filter(Boolean),
    achievements,
    languages,
    links: cleanedLinks,
    misc: toTextList(raw.misc || raw.additionalInformation || raw.canonicalResume?.misc || []),
  }
}

/**
 * Known semantic aliases mapping JD skills to verified candidate equivalents
 */
const EVIDENCE_ALIASES = {
  python: ['fastapi', 'flask', 'django', 'pandas', 'numpy', 'scipy', 'pytorch', 'tensorflow', 'smolagents', 'langchain', 'backend'],
  sql: ['postgresql', 'postgres', 'mysql', 'sqlite', 'snowflake', 'bigquery', 'oracle', 't-sql', 'rdbms', 'queries', 'relational database', 'relational databases'],
  postgresql: ['sql', 'postgres', 'relational database', 'relational databases', 'rdbms', 'queries', 'database'],
  postgres: ['sql', 'postgresql', 'relational database', 'relational databases', 'rdbms', 'queries'],
  mysql: ['sql', 'relational database', 'relational databases', 'rdbms', 'queries'],
  aws: ['cloud', 'cloud infrastructure', 'ec2', 's3', 'lambda', 'ecs', 'eks', 'cloudformation', 'dynamodb', 'cloudwatch', 'iam'],
  docker: ['container', 'containers', 'containerized', 'kubernetes', 'k8s', 'dockerfile', 'compose'],
  kubernetes: ['docker', 'container', 'containers', 'k8s', 'helm', 'cluster'],
  'ci/cd': ['jenkins', 'github actions', 'gitlab ci', 'pipeline', 'deployment', 'devsecops'],
  rag: ['fastmcp', 'langchain', 'vector db', 'chromadb', 'pinecone', 'embedding', 'retrieval'],
  fastapi: ['rest api', 'restful api', 'microservices', 'python backend', 'endpoints', 'apis'],
  redis: ['cache', 'caching', 'in-memory', 'key-value', 'queue'],
  'data visualization': ['tableau', 'power bi', 'looker', 'dashboards', 'metabase'],
}

// v10/F skills-row labels: Process Improvement / Data Visualization /
// Statistics live in the Technical Skills row; bullets carry the
// WORK evidence, not the literal label (forcing it in read as
// keyword stuffing — E testing review). Work evidence in a bullet
// therefore injects the label into skills, exactly as a literal
// mention did. Evidence is mechanism-specific (dashboards built,
// reporting automated freeing hours, regression/ARIMA/t-tests),
// never a bare related-tool claim.
const SKILLS_ROW_EVIDENCE = {
  'process improvement': [
    /\bautomat\w*\b[^.]{0,80}\b(freeing|hours|manual|effort|reporting|workflow|efficiency|improvement)/i,
    /\b(freeing|saved|saving)\b[^.]{0,40}\b(hours|manual effort)/i,
  ],
  'data visualization': [
    /\b(power bi|tableau|looker|qlik)\s+dashboards?\b/i,
    /\bdashboards?\b[^.]{0,60}\b(kpis?|users|stakeholders|requirements)\b/i,
  ],
  statistics: [
    /\b(regression|arima|exponential smoothing|t-tests?|hypothesis testing)\b/i,
  ],
}

/**
 * Checks if a URL is fake, dummy, or sentinel
 */
function isFakeUrl(url) {
  if (!url) return true
  if (isGenericOrInventedLink(url)) return true
  return /example\.com|fakeurl|dummy|placeholder|localhost|\[|\]/i.test(url)
}

/**
 * Main Sanitizer & Validator Engine
 * Contract: returns { sanitizedResume, warnings, appliedKeywords, pendingKeywords }
 */
export function sanitizeAndValidateResume(canonicalResume = {}, tailoredBullets = [], jdKeywords = []) {
  const warnings = []
  const appliedKeywords = []
  const pendingKeywords = []
  const adminFlags = []

  const normalized = normalizeCanonical(canonicalResume)
  const sanitized = JSON.parse(JSON.stringify(normalized))

  // 1. Build fast rewrite lookup map with multi-strategy matching (bulletId, exact text, 35-char prefix)
  const rewriteLookup = buildRewriteLookup(tailoredBullets)

  // 2. Build full candidate text corpus for evidence verification
  const candidateCorpusParts = [
    sanitized.candidate_name,
    sanitized.summary,
    sanitized.target_role,
    JSON.stringify(sanitized.skills || []),
    ...(sanitized.experiences || []).flatMap((e) => [e.company, e.role, ...(e.bullets || []).map((b) => b.text)]),
    ...(sanitized.projects || []).flatMap((p) => [p.title, p.techStack, ...(p.bullets || []).map((b) => b.text)]),
    ...(sanitized.education || []).flatMap((ed) => [ed.degree, ed.school]),
  ]
  const candidateCorpus = candidateCorpusParts.filter(Boolean).join(' ').toLowerCase()
  // Bullet/project proof corpus ONLY: summary/skills mentions are claimed,
  // and a related tool (Tableau) is not proof of the JD skill itself
  // (Data Visualization pushed in without a flag — live-bucket critic).
  const bulletProofCorpus = [
    ...(sanitized.experiences || []).flatMap((e) => (e.bullets || []).map((b) => b.text)),
    ...(sanitized.projects || []).flatMap((p) => (p.bullets || []).map((b) => b.text)),
  ].filter(Boolean).join(' ').toLowerCase()

  // 3. Process Missing JD Keywords
  const normalizedJdKeywords = (Array.isArray(jdKeywords) ? jdKeywords : [])
    .map((item) => {
      if (typeof item === 'string') return { keyword: item.trim(), count: 1 }
      return {
        keyword: String(item?.keyword || item?.name || item?.skill || '').trim(),
        count: item?.count || item?.jdCount || 1,
      }
    })
    .filter((k) => k.keyword.length >= 2)
  // Declared skills-row labels from gated bullets join the keyword
  // list even when the JD bucket slice did not carry them: their
  // home is the skills row, evidence-checked below like the rest.
  for (const b of tailoredBullets || []) {
    for (const kw of b?.addedKeywords || []) {
      const keyword = String(kw || '').trim()
      if (SKILLS_ROW_EVIDENCE[keyword.toLowerCase()] &&
        !normalizedJdKeywords.some(
          (k) => k.keyword.toLowerCase() === keyword.toLowerCase())) {
        normalizedJdKeywords.push({ keyword, count: 1 })
      }
    }
  }

  const existingSkillsSet = new Set()
  const registerSkill = (name) => {
    if (!name) return
    const raw = name.toLowerCase().trim()
    const clean = raw.replace(/\s*\((?:in[- ]?progress|planned|learning)\)/i, '').trim()
    if (raw) existingSkillsSet.add(raw)
    if (clean) existingSkillsSet.add(clean)
  }
  const rawSkills = sanitized.skills || []
  if (Array.isArray(rawSkills)) {
    rawSkills.forEach((s) => {
      const name = typeof s === 'string' ? s : s?.name || ''
      registerSkill(name)
    })
  } else if (typeof rawSkills === 'object') {
    Object.values(rawSkills).flat().forEach((s) => {
      const name = typeof s === 'string' ? s : s?.name || ''
      registerSkill(name)
    })
  }

  const verifiedKeywordsToInject = []

  normalizedJdKeywords.forEach(({ keyword, count }) => {
    const kwLow = keyword.toLowerCase()
    if (existingSkillsSet.has(kwLow)) return

    // Evidence = direct mention in an experience/project BULLET only.
    // Alias/related-tool or summary/skills mention is claimed at best:
    // no silent injection, admin flag + pending instead.
    // Lookarounds, not \b: JD keyword can be C++/C#/.NET (\b never matches those).
    const kwRe = new RegExp(`(?<![A-Za-z0-9+#_])${kwLow.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9+#_])`, 'i')
    const directMention = kwRe.test(bulletProofCorpus)
    const aliases = EVIDENCE_ALIASES[kwLow] || []
    // \b kept deliberately: EVIDENCE_ALIASES values are fixed word-char terms
    // (t-sql, ec2, s3); lookarounds would lose 's3+'/'ec2#' style mentions.
    const aliasMention = aliases.some((al) => new RegExp(`\\b${al.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(candidateCorpus))
    const claimedMention = !directMention && (kwRe.test(candidateCorpus) || aliasMention)
    // Evidence alone never silently injects: the label must also
    // be declared on a gated bullet (writer evidence claim that
    // passed the default-allow gate), else it stays pending with
    // an admin flag (live-bucket critic rule).
    const declaredSkillsRow = (tailoredBullets || []).some((b) =>
      (b?.addedKeywords || []).some(
        (kw) => String(kw || '').trim().toLowerCase() === kwLow))
    const skillsRowEvidence = declaredSkillsRow &&
      (SKILLS_ROW_EVIDENCE[kwLow] || [])
        .some((re) => re.test(bulletProofCorpus))

    if (directMention || skillsRowEvidence) {
      // A. Inject into Technical Skills under exact matching category bucket
      const categoryBucket = determineSkillBucket(keyword, sanitized.target_role)
      if (Array.isArray(sanitized.skills)) {
        sanitized.skills.push(keyword)
      } else if (typeof sanitized.skills === 'object' && sanitized.skills !== null) {
        sanitized.skills[categoryBucket] = sanitized.skills[categoryBucket] || []
        if (!sanitized.skills[categoryBucket].includes(keyword)) {
          sanitized.skills[categoryBucket].push(keyword)
        }
      } else {
        sanitized.skills = [keyword]
      }
      existingSkillsSet.add(kwLow)
      appliedKeywords.push({ keyword, location: `Technical Skills (${categoryBucket})` })
      verifiedKeywordsToInject.push({ keyword, kwLow, aliases })
    } else {
      // No bullet proof: DO NOT inject into resume; pending + admin flag
      // when a related/claimed mention tempted the injection.
      if (claimedMention) {
        const flag = {
          kind: 'related_skill_injection_blocked',
          keyword,
          action: `"${keyword}" is only claimed/related (summary, skills list or a related tool), not proven in a bullet. It was NOT injected into Technical Skills; confirm hands-on use with the candidate before adding.`,
        }
        adminFlags.push(flag)
        warnings.push({ type: 'related_skill_injection_blocked', keyword, message: flag.action })
      }
      pendingKeywords.push({
        keyword,
        jdCount: count,
        status: claimedMention ? 'Claimed/related only — confirm before adding' : 'Add only if true',
        suggestedLocation: 'Technical Skills or Projects',
        ...(claimedMention ? { adminFlag: 'related_skill_injection_blocked' } : {}),
      })
    }
  })


  // 4. Candidate Name Sanitization (Never fabricate sentinel defaults)
  let cName = (sanitized.candidate_name || '').replace(SENTINEL_DEBUG, '').trim()
  if (SENTINEL_ONLY.test(cName)) {
    warnings.push({ type: 'missing_field', field: 'candidate_name', message: 'Candidate name was sentinel and was suppressed' })
    cName = ''
  }
  sanitized.candidate_name = cName

  // 5. Contact & Location Sanitization
  if (sanitized.contact) {
    let loc = extractLocation(
      sanitized.contact.location || sanitized.location || sanitized.candidate?.contact?.location || sanitized.candidate?.location || ''
    ).replace(SENTINEL_DEBUG, '').trim()
    const looksLikePlace = /^[\p{L}\d .'-]+(?:,\s*[\p{L}\d .'-]{2,}){0,2}$/u.test(loc)
    const rawSkillsArr = Array.isArray(sanitized.skills) ? sanitized.skills : Object.values(sanitized.skills || {}).flat()
    const skillSet = new Set(rawSkillsArr.map((s) => (typeof s === 'string' ? s.toLowerCase() : (s?.name || '').toLowerCase())))

    if (loc && (!looksLikePlace || loc.split(/,\s*/).some((p) => skillSet.has(p.toLowerCase())))) {
      warnings.push({ type: 'invalid_location', location: loc, message: `Invalid location removed: "${loc}"` })
      sanitized.contact.location = ''
    } else if (loc) {
      sanitized.contact.location = loc
    }
    if (sanitized.contact.email) sanitized.contact.email = sanitized.contact.email.replace(SENTINEL_DEBUG, '').trim()
    if (sanitized.contact.linkedin) {
      sanitized.contact.linkedin = sanitized.contact.linkedin.replace(SENTINEL_DEBUG, '').trim()
      if (isFakeUrl(sanitized.contact.linkedin)) {
        warnings.push({ type: 'missing_field', field: 'linkedin', message: 'LinkedIn URL was dummy or invalid' })
        sanitized.contact.linkedin = ''
      }
    }
    if (sanitized.contact.github) {
      sanitized.contact.github = sanitized.contact.github.replace(SENTINEL_DEBUG, '').trim()
      if (isFakeUrl(sanitized.contact.github)) {
        warnings.push({ type: 'missing_field', field: 'github', message: 'GitHub URL was dummy or invalid' })
        sanitized.contact.github = ''
      }
    }
  }

  // Keep flattened top-level contact fields in sync with the cleaned
  // nested contact (renderers read either shape).
  if (sanitized.contact) {
    for (const key of ['phone', 'email', 'location', 'linkedin', 'github', 'portfolio']) {
      sanitized[key] = sanitized.contact[key] || sanitized[key] || ''
    }
  }

  // 6. Professional Summary: missing stays missing (honest empty +
  // warning). Code never fabricates a generic summary.
  let sum = sanitized.summary || ''
  if (!sum.trim()) {
    warnings.push({
      type: 'missing_summary', field: 'summary',
      message: 'No professional summary on the resume; left empty instead of fabricating one. Admin/model to write it from verified facts.',
    })
    sum = ''
  } else {
    sum = repairGrammar(sum)
    const openP = (sum.match(/\(/g) || []).length
    const closeP = (sum.match(/\)/g) || []).length
    if (openP > closeP) sum += ')'.repeat(openP - closeP)
    if (!/[.!?]$/.test(sum)) sum += '.'
  }
  sanitized.summary = sum

  // 7. Known Companies for Cross-Company Leak Detection
  const allCompanies = (sanitized.experiences || [])
    .map((e) => String(e.company || '').trim())
    .filter((c) => c && c.length >= 3)

  // 8. Experience Sanitization & ID-based Tailoring (NEVER drop a role)
  sanitized.experiences = (sanitized.experiences || []).map((exp, expIdx) => {
    let company = String(exp.company || '').replace(SENTINEL_DEBUG, '').trim()
    if (SENTINEL_ONLY.test(company)) {
      warnings.push({ type: 'missing_field', field: 'company', index: expIdx, message: 'Company was sentinel and was suppressed' })
      company = ''
    }

    let role = String(exp.role || '').replace(SENTINEL_DEBUG, '').trim()
    if (SENTINEL_ONLY.test(role)) {
      warnings.push({ type: 'missing_field', field: 'role', index: expIdx, message: 'Role was sentinel and was suppressed' })
      role = ''
    }

    // Role cleaner with word boundary
    role = role.replace(/\s*[(|,-]?\s*\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}.*$/i, '')
               .replace(/\s*\b(?:19|20)\d{2}\b.*$/, '').trim()

    // Deduplicate location only when it is a separated suffix
    // ("Acme, Chicago"). A bare-space suffix is part of the legal
    // employer name ("OPTUM INDIA", "PwC USA") and must survive even
    // when the location field repeats it (Sanjana re-run critic).
    let location = String(exp.location || '').trim()
    if (company && location && company.toLowerCase().includes(location.toLowerCase())) {
      company = company.replace(new RegExp(`\\s*[,|\\-]\\s*${location.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'), '').trim()
    }

    const isCurrent = exp.isCurrent === true || /present|current|now/i.test(exp.endDate || '') || /present|current|now/i.test(exp.dates || '') || /present|current|now/i.test(exp.duration || '')

    const cleanBullets = []
    ;(exp.bullets || []).forEach((b, bIdx) => {
      const origText = typeof b === 'string' ? b : b?.text || ''
      const bId = (typeof b === 'object' && b?.id) ? b.id : `experience_${expIdx}_b${bIdx}`
      const rewriteEntry = rewriteLookup.findRewrite(
        [bId, `experience_${expIdx}_b${bIdx}`, `exp_${pad(expIdx + 1, 3)}_b${pad(bIdx + 1, 2)}`],
        origText,
        { section: 'experience', company }
      )
      let candidateText = origText

      if (rewriteEntry) {
        if (rewriteEntry.hadPlaceholder) {
          warnings.push({
            type: 'needs_input',
            bulletId: bId,
            message: `Rewrite contained unresolved placeholder which was gracefully cleaned.`,
          })
        }
        if (rewriteEntry.text && rewriteEntry.text.length >= 15) {
          candidateText = rewriteEntry.text
        }
      }

      if (PLACEHOLDER_REGEX.test(candidateText)) {
        warnings.push({ type: 'needs_input', bulletId: bId, message: 'Rewrite contained unresolved placeholder; reverted to original bullet (code does not rewrite around placeholders).' })
        candidateText = origText
      }

      // Truth Check: Strict Number Integrity (allow LLM-calibrated addedMetrics)
      const allowedBaseline = [origText, ...(rewriteEntry?.addedMetrics || [])].join(' ')
      const fabricated = findNumberViolations(allowedBaseline, candidateText)
      if (fabricated.length > 0) {
        warnings.push({
          type: 'number_violation',
          original: origText,
          rewrite: candidateText,
          fabricatedNumbers: fabricated,
          message: `Fabricated numbers [${fabricated.join(', ')}] in ${bId}; reverted to original text.`,
        })
        candidateText = origText
      }

      // Check Meta-Commentary: Revert if contaminated
      if (META_COMMENTARY_WORDS.test(candidateText)) {
        warnings.push({ type: 'meta_commentary', bulletId: bId, message: `Meta-commentary dropped in ${bId}; reverted to original.` })
        candidateText = origText
      }

      // Cross-company leak check (e.g. Shure inside PwC). Lookarounds, not \b:
      // company can end non-word (Yahoo!, Acme Inc.).
      const otherCompanies = allCompanies.filter((c) => c.toLowerCase() !== company.toLowerCase())
      for (const otherC of otherCompanies) {
        if (otherC.length >= 4 && new RegExp(`(?<![A-Za-z0-9+#_])${otherC.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9+#_])`, 'i').test(candidateText) &&
            !new RegExp(`(?<![A-Za-z0-9+#_])${otherC.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9+#_])`, 'i').test(origText)) {
          warnings.push({ type: 'cross_company_leak', company: otherC, hostCompany: company, bulletId: bId, message: 'Rewrite names another employer; reverted to original bullet.' })
          candidateText = origText
        }
      }

      // Generic term -> JD keyword: code does NOT weave/replace text.
      // Surface a suggestion for the model/admin instead.
      for (const item of verifiedKeywordsToInject) {
        const { keyword, kwLow } = item
        const genericHit =
          (['sql', 'postgresql', 'postgres', 'mysql', 'oracle'].includes(kwLow) && /\brelational databases?\b|\brdbms\b/i.test(candidateText)) ||
          (kwLow === 'docker' && /\b(?:containers?|containerized|containerization)\b/i.test(candidateText)) ||
          (['aws', 'azure', 'gcp', 'google cloud'].includes(kwLow) && /\bcloud infrastructure\b|\bcloud environment\b/i.test(candidateText)) ||
          (['fastapi', 'express', 'flask'].includes(kwLow) && /\brestful apis?\b|\brest apis?\b/i.test(candidateText))
        // \b kept deliberately: genericHit only fires for a fixed word-char
        // keyword set (sql/docker/aws/fastapi/...); \b keeps 'Docker+' matching.
        if (genericHit && !new RegExp(`\\b${keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(candidateText)) {
          warnings.push({
            type: 'keyword_weave_suggestion', keyword, bulletId: bId,
            message: `Bullet uses a generic term where verified keyword "${keyword}" could be named by the model; code left the text unchanged.`,
          })
        }
      }

      // Disabled naive trailing ", and <Keyword>." stuffing — rely on natural sentence-level weaving from fullResumeRewrite.js

      // Run Grammar & Legacy Phrase Normalization
      candidateText = repairGrammar(candidateText)

      // Leaked Header Check: discard only if BOTH original and candidate are pure company/location headers
      if (isLeakedHeader(candidateText)) {
        if (!isLeakedHeader(origText) && origText.trim().length >= 15) {
          candidateText = repairGrammar(origText)
        } else {
          warnings.push({ type: 'leaked_header', bullet: candidateText, bulletId: bId })
          return
        }
      }

      // Weak opener check: NEVER drop bullet! Emit warning and KEEP the bullet.
      if (isWeakOpener(candidateText)) {
        warnings.push({ type: 'weak_opener', bullet: candidateText, bulletId: bId })
      }

      // Tense opener: check + warn only. Code never swaps the verb.
      if (isCurrent && candidateText) {
        const m = candidateText.match(/^[•\-*▪–—\s]*([A-Za-z]+)\b/)
        if (m && /(?:ed|built|led|drove|ran|wrote|made|took|gave|found|kept|sent|grew|knew|chose|spoke|broke|won|lost|paid|sold|told|thought|bought|brought|caught|taught|met|held|stood|understood|became|began|fell|drew|paid)$/i.test(m[1]) &&
            !/^(?:need|speed|seed|indeed)$/i.test(m[1])) {
          warnings.push({
            type: 'tense_opener', bulletId: bId, opener: m[1],
            message: `Current-role bullet opens with past-tense "${m[1]}"; model/admin to fix, code left text unchanged.`,
          })
        }
      }

      if (candidateText && !/[.!?]$/.test(candidateText)) candidateText += '.'
      if (candidateText.length >= 10) {
        cleanBullets.push(candidateText)
      }
    })

    return {
      ...exp,
      company,
      role,
      location,
      duration: formatDateRange(exp.startDate, exp.endDate || exp.duration, exp.isCurrent) || safeString(exp.duration || '').replace(/\s*[–-]\s*$/, ''),
      bullets: cleanBullets,
    }
  })

  // 9. Projects: NEVER drop a project (Preserves Title, Stack, Dates, Label)
  sanitized.projects = (sanitized.projects || []).map((p, pIdx) => {
    let title = String(p.title || '').replace(SENTINEL_DEBUG, '').trim()
    const techStack = p.techStack || ''
    const dates = formatDateRange(p.startDate, p.endDate || p.dates, false) || safeString(p.dates || '').replace(/\s*[–-]\s*$/, '')
    let label = p.label || ''

    if (!label && /(?:Academic|Personal|Team|Capstone)\s+Project/i.test(title)) {
      label = title.match(/(?:Academic|Personal|Team|Capstone)\s+Project/i)[0]
      // Round6 visual: "(Personal Project)" in title + appended label
      // rendered the label twice (orphan italic wrap). Strip both
      // parenthesized and bare trailing forms.
      title = title
        .replace(new RegExp(`\\s*\\(\\s*${label}\\s*\\)\\s*$`, 'i'), '')
        .replace(new RegExp(`\\s*${label}$`, 'i'), '')
        .trim()
    }

    let link = p.link || ''
    if (isFakeUrl(link)) {
      link = ''
    }

    const cleanBullets = []
    ;(p.bullets || []).forEach((pb, pbIdx) => {
      const origText = typeof pb === 'string' ? pb : pb?.text || ''
      const pbId = (typeof pb === 'object' && pb?.id) ? pb.id : `projects_${pIdx}_b${pbIdx}`
      const rewriteEntry = rewriteLookup.findRewrite(
        [pbId, `projects_${pIdx}_b${pbIdx}`, `proj_${pad(pIdx + 1, 3)}_b${pad(pbIdx + 1, 2)}`],
        origText,
        { section: 'projects', company: title }
      )
      let candidateText = origText

      if (rewriteEntry) {
        if (rewriteEntry.hadPlaceholder) {
          warnings.push({ type: 'needs_input', bulletId: pbId })
        }
        if (rewriteEntry.text && rewriteEntry.text.length >= 15) {
          candidateText = rewriteEntry.text
        }
      }

      if (PLACEHOLDER_REGEX.test(candidateText)) {
        warnings.push({ type: 'needs_input', bulletId: pbId, message: 'Rewrite contained unresolved placeholder; reverted to original bullet.' })
        candidateText = origText
      }

      // Check Number Integrity on project rewrites (allow LLM-calibrated addedMetrics)
      const allowedProjBaseline = [origText, ...(rewriteEntry?.addedMetrics || [])].join(' ')
      const fabricated = findNumberViolations(allowedProjBaseline, candidateText)
      if (fabricated.length > 0) {
        warnings.push({
          type: 'number_violation',
          original: origText,
          rewrite: candidateText,
          fabricatedNumbers: fabricated,
          message: `Fabricated numbers [${fabricated.join(', ')}] in ${pbId}; reverted to original text.`,
        })
        candidateText = origText
      }

      candidateText = repairGrammar(candidateText)

      // Weak opener check: emit warning and KEEP bullet
      if (isWeakOpener(candidateText)) {
        warnings.push({ type: 'weak_opener', bullet: candidateText, bulletId: pbId })
      }

      if (candidateText && !/[.!?]$/.test(candidateText)) candidateText += '.'
      if (candidateText.length >= 10 && !META_COMMENTARY_WORDS.test(candidateText)) {
        cleanBullets.push(candidateText)
      }
    })

    return {
      title,
      techStack,
      dates,
      label,
      link,
      url: link,
      description: p.description || '',
      bullets: cleanBullets,
    }
  }).filter((p) => p.title)

  // 10. Education (Never output sentinel defaults)
  sanitized.education = (sanitized.education || []).map((edu, eduIdx) => {
    const norm = normalizeEducationItem(edu)
    let degree = norm.degree
    let school = norm.school

    if (SENTINEL_ONLY.test(degree)) {
      warnings.push({ type: 'missing_field', field: 'degree', index: eduIdx, message: 'Degree was sentinel and was suppressed' })
      degree = ''
    }
    if (SENTINEL_ONLY.test(school)) {
      warnings.push({ type: 'missing_field', field: 'school', index: eduIdx, message: 'School was sentinel and was suppressed' })
      school = ''
    }

    return {
      degree,
      school,
      location: norm.location,
      dates: norm.dates,
    }
  }).filter((e) => e.degree || e.school)

  // 11. Certifications
  sanitized.certifications = (sanitized.certifications || [])
    .map((c) => {
      const raw = typeof c === 'string' ? c : (c?.name || c?.title || '')
      return String(raw).replace(SENTINEL_DEBUG, '').trim()
    })
    .filter((c) => c && c.length >= 2 && !SENTINEL_ONLY.test(c))

  // Team1 wire-up: final output par injection sanitize (script/onerror/
  // svg/iframe/javascript:) — stored XSS raasta band, content na kate.
  const finalClean = sanitizeResume(sanitized)
  if (finalClean.dropped.length) warnings.push({ type: 'injection_sanitized', dropped: finalClean.dropped })
  return {
    sanitizedResume: finalClean.resume,
    warnings,
    appliedKeywords,
    pendingKeywords,
    adminFlags,
  }
}
