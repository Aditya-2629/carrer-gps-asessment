/**
 * Dedicated Dynamic Full-Resume LLM Rewrite Pass
 *
 * Rewrites/polishes ALL bullets across every role and project (zero truncation)
 * using full resume context (detectedDomain, targetRole, verifiedYoe, missingRelevantSkills).
 * Preserves already-quantified bullets and upgrades weak/unquantified bullets with
 * domain-authentic STAR phrasing + addedMetrics, addedKeywords, and focusNote.
 */

import { llmGateway } from '../../../ai/gateway/llmGateway.js'
import { ResumeAgentValidator } from '../resumeAgent.validator.js'
import { keywordMatchesText } from '../market/keywordAlignment.js'
import { buildRewriteBrief, checkRewrite, buildAdminFlags } from '../validation/rewriteGuards.js'
import { runRewriteCritic, buildFixRetryMessages } from '../validation/rewriteCritic.js'

// Suggested metrics are verified by Aditya with the candidate on the call
// (admin panel flow) — there is no candidate-facing confirmation screen.
const METRIC_NOTE_DEFAULT = 'Suggested metric (unverified): verify or adjust with the candidate on the call before sending.'

export function normalizeAtsPunctuation(s) {
  return typeof s === 'string'
    ? s
        .replace(/[\u00A0\u202F\u2007]/g, ' ')
        .replace(/[\u2010\u2011\u2012]/g, '-')
        .replace(/\b(\d+(?:\.\d+)?)\s+([KMB])\b/g, '$1$2')
    : s
}

export function formatSkillTitleCase(skillStr = '') {
  if (!skillStr || typeof skillStr !== 'string') return ''
  const MINOR_WORDS = new Set(['and', 'or', 'of', 'the', 'for', 'in', 'on', 'to', 'with', 'via', 'by'])
  return skillStr.replace(/[A-Za-z0-9]+/g, (word, offset) => {
    if (word.length >= 2 && word === word.toUpperCase()) return word
    if (/[A-Z]/.test(word.slice(1))) return word
    const low = word.toLowerCase()
    if (offset > 0 && MINOR_WORDS.has(low)) return low
    return low.charAt(0).toUpperCase() + low.slice(1)
  })
}

export function hasSkillOrSynonym(original = '', skill = '') {
  const orig = normalizeAtsPunctuation(String(original || '')).trim()
  const k = normalizeAtsPunctuation(String(skill || '')).trim()
  if (!orig || !k) return false
  if (orig.toLowerCase().includes(k.toLowerCase())) return true
  return keywordMatchesText(k, orig)
}

export function isRealMetricWithUnit(m = '') {
  const s = String(m || '').trim()
  if (!s || !/\d/.test(s)) return false
  // Reject bare numbers like "1", "2", "10+" without a unit/symbol/context word
  return /(?:[$%]|\b\d+(?:\.\d+)?[kmbx]\b|[a-z]{2,})/i.test(s)
}

export function extractAddedMetrics(original = '', rewritten = '') {
  if (!rewritten || typeof rewritten !== 'string') return []
  const origLower = (original || '').toLowerCase()
  const metricMatches = rewritten.match(
    /(?:\$[\d,.]+[kmb]?|\b\d+(?:\.\d+)?%|\b\d+\+?\s*(?:UAT\s+defects?|defects?|bugs?|release\s+cycles?|cycles?|claims?|providers?|clinics?|reports?|dashboards?|stakeholders?|teams?|hours?|hrs?|days?|weeks?|months?|records?|rows?|queries|pipelines?|workflows?|k\b|m\b))/gi
  ) || []
  const unique = []
  for (const m of metricMatches) {
    const clean = m.trim()
    if (clean && isRealMetricWithUnit(clean) && !origLower.includes(clean.toLowerCase()) && !unique.includes(clean)) {
      unique.push(clean)
    }
  }
  return unique
}

const SLASH_KEYWORD_ALIASES = {
  'etl / elt': ['etl', 'elt'],
  'etl/elt': ['etl', 'elt'],
  'brd/frd': ['brd', 'frd'],
  'brds/frds': ['brd', 'frd', 'brds', 'frds'],
}

export function matchesKeywordInText(textLower = '', keyword = '') {
  const kLower = String(keyword || '').toLowerCase().trim()
  if (!kLower || !textLower) return false
  if (textLower.includes(kLower)) return true
  const aliases = SLASH_KEYWORD_ALIASES[kLower]
  if (aliases) {
    return aliases.some((p) => {
      const esc = p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      return new RegExp(`\\b${esc}\\b`, 'i').test(textLower)
    })
  }
  return false
}

export function extractAddedKeywords(original = '', rewritten = '', candidateKeywords = []) {
  if (!rewritten || typeof rewritten !== 'string' || !Array.isArray(candidateKeywords)) return []
  const rwLower = rewritten.toLowerCase()
  const added = []
  for (const kw of candidateKeywords) {
    const k = typeof kw === 'string' ? kw.trim() : (kw?.keyword || kw?.name || '').trim()
    if (!k || k.length < 2) continue
    if (matchesKeywordInText(rwLower, k) && !hasSkillOrSynonym(original, k) && !added.includes(k)) {
      added.push(k)
    }
  }
  return added
}

const MONTH_MAP = {
  jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3,
  may: 4, jun: 5, june: 5, jul: 6, july: 6, aug: 7, august: 7, sep: 8, sept: 8,
  september: 8, oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11,
}

function parseApproxDateMs(str = '', isEnd = false) {
  const s = String(str || '').trim()
  if (!s) return null
  if (/present|current|now/i.test(s)) return Date.now()
  const ym = s.match(/([A-Za-z]{3,9})\s*[.,-]?\s*(\d{4})/)
  if (ym && MONTH_MAP[ym[1].toLowerCase()] !== undefined) {
    return Date.UTC(Number(ym[2]), MONTH_MAP[ym[1].toLowerCase()], isEnd ? 28 : 1)
  }
  const slash = s.match(/(\d{1,2})\s*\/\s*(\d{4})/)
  if (slash) {
    return Date.UTC(Number(slash[2]), Math.max(0, Math.min(11, Number(slash[1]) - 1)), isEnd ? 28 : 1)
  }
  const yr = s.match(/\b(19\d{2}|20\d{2})\b/)
  if (yr) {
    return Date.UTC(Number(yr[1]), isEnd ? 11 : 0, isEnd ? 28 : 1)
  }
  return null
}

function parseDateRangeMs(datesStr = '', startField = '', endField = '') {
  const raw = String(datesStr || '').trim()
  const parts = raw.split(/\s*(?:–|—|-|to)\s*/i).filter(Boolean)
  const startStr = startField || parts[0] || ''
  const endStr = endField || parts[1] || (/present|current|now/i.test(raw) ? 'Present' : '')
  const startMs = parseApproxDateMs(startStr, false)
  const endMs = parseApproxDateMs(endStr || startStr, true)
  return { startMs, endMs }
}

function computeRecruiterSignals({
  exps = [],
  education = [],
  rawSummary = '',
  bulletItems = [],
  effectiveSkillsToProve = [],
  effectiveMissing = [],
  verifiedYoe = '',
  targetRole = '',
} = {}) {
  const MS_PER_MONTH = 1000 * 60 * 60 * 24 * 30.4375

  const eduIntervals = (Array.isArray(education) ? education : []).map((ed) => {
    const datesStr = ed?.dates || `${ed?.startDate || ''} - ${ed?.endDate || ed?.graduationDate || ed?.year || ''}`
    const { startMs, endMs } = parseDateRangeMs(datesStr, ed?.startDate, ed?.endDate || ed?.graduationDate || ed?.year)
    const degText = `${ed?.degree || ''} ${ed?.field || ''} ${ed?.major || ''}`.toLowerCase()
    const inferredDurMonths = /master|ms|m\.s|mba|phd/i.test(degText) ? 24 : 48
    const effEnd = endMs || startMs
    const isYearOnly = /^\s*(19\d{2}|20\d{2})\s*$/.test(String(datesStr || ed?.endDate || ed?.graduationDate || ed?.year || '').trim())
    const effStart = (!startMs || isYearOnly || (effEnd && startMs === effEnd))
      ? (effEnd ? effEnd - inferredDurMonths * MS_PER_MONTH : null)
      : startMs
    return {
      school: ed?.school || ed?.institution || 'University',
      degree: ed?.degree || '',
      dates: datesStr.trim(),
      startMs: effStart,
      endMs: effEnd,
    }
  }).filter((e) => e.startMs && e.endMs)

  const parsedJobs = (Array.isArray(exps) ? exps : []).map((exp, idx) => {
    const company = exp?.company || exp?.employer || `Company ${idx + 1}`
    const role = exp?.role || exp?.title || ''
    const dates = exp?.dates || `${exp?.startDate || ''} - ${exp?.endDate || ''}`.trim()
    const { startMs, endMs } = parseDateRangeMs(dates, exp?.startDate, exp?.endDate || (exp?.isCurrent ? 'Present' : ''))
    const months = startMs && endMs ? Math.max(1, Math.round((endMs - startMs) / MS_PER_MONTH)) : null
    return { company, role, dates, startMs, endMs, months, isCurrent: Boolean(exp?.isCurrent || /present|current|now/i.test(dates)) }
  })

  const chronoJobs = parsedJobs
    .filter((j) => j.startMs && j.endMs)
    .sort((a, b) => a.startMs - b.startMs)

  const unexplainedEmploymentGaps = []
  const BUFFER_MS = 4 * MS_PER_MONTH
  for (let i = 0; i < chronoJobs.length - 1; i++) {
    const prev = chronoJobs[i]
    const next = chronoJobs[i + 1]
    const gapStart = prev.endMs
    const gapEnd = next.startMs
    if (gapEnd <= gapStart) continue

    // Subtract any months covered by degree enrollment (plus <= 4-month pre-degree relocation & post-grad buffer)
    let uncoveredMs = gapEnd - gapStart
    for (const ed of eduIntervals) {
      const covStart = Math.max(gapStart, ed.startMs - BUFFER_MS)
      const covEnd = Math.min(gapEnd, ed.endMs + BUFFER_MS)
      if (covEnd > covStart) {
        uncoveredMs = Math.max(0, uncoveredMs - (covEnd - covStart))
      }
    }
    const uncoveredMonths = uncoveredMs / MS_PER_MONTH
    if (uncoveredMonths > 4) {
      unexplainedEmploymentGaps.push({
        between: `${prev.company} (${prev.dates}) -> ${next.company} (${next.dates})`,
        gapMonths: Math.round(uncoveredMonths),
      })
    }
  }

  const unlabeledCptOrInternship = []
  const shortFullTimeHops = []
  for (let i = 0; i < chronoJobs.length; i++) {
    const j = chronoJobs[i]
    if (j.isCurrent || j.months == null || j.months >= 12) continue
    const isTaggedInternOrContract = /\b(intern|internship|co-?op|cpt|opt|contract|contractor|fellow|trainee)\b/i.test(`${j.role} ${j.dates}`)
    const overlapsEdu = eduIntervals.some((ed) => j.startMs >= ed.startMs - 2 * MS_PER_MONTH && j.startMs <= ed.endMs)
    const isPostGradOpt = eduIntervals.some((ed) => j.startMs >= ed.endMs - 2 * MS_PER_MONTH && j.startMs <= ed.endMs + 4 * MS_PER_MONTH && j.months >= 9)
    const nextJob = chronoJobs[i + 1]
    const sameCompanyConversion = nextJob && nextJob.company.toLowerCase().trim() === j.company.toLowerCase().trim()

    if (overlapsEdu && !isTaggedInternOrContract) {
      unlabeledCptOrInternship.push(`${j.role} at ${j.company} (${j.dates}) overlaps degree dates without Intern/Co-op/Contract tag`)
    }
    if (j.months < 9 && !isTaggedInternOrContract && !overlapsEdu && !isPostGradOpt && !sameCompanyConversion) {
      shortFullTimeHops.push(`${j.role} at ${j.company} (${j.dates}, ~${j.months} mos)`)
    }
  }

  const verboseBullets = bulletItems
    .filter((b) => String(b.text || '').trim().split(/\s+/).length > 28)
    .map((b) => ({ bulletId: b.bulletId, wordCount: String(b.text || '').trim().split(/\s+/).length }))
  const unquantifiedCount = bulletItems.filter((b) => !/\d+[%kKmMbB]?|\$\d+/.test(b.text || '')).length
  const openerCounts = new Map()
  for (const b of bulletItems) {
    const m = String(b.text || '').trim().match(/^([A-Za-z]+)\b/)
    if (m) {
      const k = m[1].toLowerCase()
      openerCounts.set(k, (openerCounts.get(k) || 0) + 1)
    }
  }
  const repeatedOpeners = Array.from(openerCounts.entries())
    .filter(([, count]) => count >= 3)
    .map(([verb, count]) => `${verb} (${count}x)`)

  const yoeNum = parseFloat(String(verifiedYoe || '').match(/\d+(?:\.\d+)?/)?.[0] || '0')
  const seniorityMismatch = yoeNum > 0 && yoeNum < 3 && /\b(senior|lead|staff|principal|architect|director)\b/i.test(targetRole)
    ? `Targeting "${targetRole}" with ${verifiedYoe} verified experience`
    : null

  return {
    unexplainedEmploymentGaps,
    unexplainedShortFullTimeHops: shortFullTimeHops.length >= 2 ? shortFullTimeHops : [],
    unlabeledCptOrInternship,
    summaryBloat: rawSummary.length > 550 ? { chars: rawSummary.length, maxRecommended: 450 } : null,
    summaryMissingTargetRole: rawSummary.length > 0 && targetRole && !rawSummary.toLowerCase().includes(targetRole.toLowerCase()),
    verboseBulletsCount: verboseBullets.length,
    verboseBulletSamples: verboseBullets.slice(0, 4),
    repeatedOpeners,
    unquantifiedBulletsCount: unquantifiedCount,
    totalBulletsCount: bulletItems.length,
    unprovenSkillsCount: effectiveSkillsToProve.length,
    unprovenSkillExamples: effectiveSkillsToProve.slice(0, 5),
    missingCoreMarketKeywords: effectiveMissing.slice(0, 4),
    seniorityMismatch,
  }
}

export function buildFullResumeRewritePrompt({
  canonicalResume = {},
  targetRole = 'Professional',
  detectedDomain = 'General',
  verifiedYoe = '',
  skillsToProve = [],
  priorityMissingSkills = [],
  unprovenSkillsInResume = [],
  missingRelevantSkills = [],
  missingSkillsEvidence = [],
  jdSampleSize = 0,
  workAuthorization = null,
}) {
  const exps = Array.isArray(canonicalResume?.experiences)
    ? canonicalResume.experiences
    : (Array.isArray(canonicalResume?.experience) ? canonicalResume.experience : [])
  const projs = Array.isArray(canonicalResume?.projects) ? canonicalResume.projects : []
  const education = Array.isArray(canonicalResume?.education) ? canonicalResume.education : []
  const certifications = Array.isArray(canonicalResume?.certifications) ? canonicalResume.certifications : []
  const achievements = Array.isArray(canonicalResume?.achievements) ? canonicalResume.achievements : []
  const languages = Array.isArray(canonicalResume?.languages) ? canonicalResume.languages : []
  const links = Array.isArray(canonicalResume?.links) ? canonicalResume.links : []
  const location =
    canonicalResume?.contact?.location ||
    canonicalResume?.candidate?.location ||
    canonicalResume?.location ||
    null
  const resolvedWorkAuth =
    workAuthorization ||
    canonicalResume?.workAuthorization ||
    canonicalResume?.candidate?.workAuthorization ||
    null

  const experienceTimeline = exps.map((exp, eIdx) => ({
    company: exp?.company || exp?.employer || `Company ${eIdx + 1}`,
    role: exp?.role || exp?.title || targetRole,
    dates: exp?.dates || `${exp?.startDate || ''} - ${exp?.endDate || ''}`.trim(),
    bulletCount: Array.isArray(exp?.bullets) ? exp.bullets.length : 0,
  }))

  const projectSummary = projs.map((proj, pIdx) => ({
    name: proj?.name || proj?.title || `Project ${pIdx + 1}`,
    dates: proj?.dates || '',
    bulletCount: Array.isArray(proj?.bullets) ? proj.bullets.length : 0,
  }))

  const bulletItems = []
  exps.forEach((exp, eIdx) => {
    const company = exp?.company || exp?.employer || `Company ${eIdx + 1}`
    const roleTitle = exp?.role || exp?.title || targetRole
    const dates = exp?.dates || `${exp?.startDate || ''} - ${exp?.endDate || ''}`
    const isCurrent = Boolean(exp?.isCurrent || /present|current|now/i.test(dates))
    ;(exp?.bullets || []).forEach((b, bIdx) => {
      const text = typeof b === 'string' ? b : (b?.text || b?.original || '')
      if (!text.trim()) return
      const bulletId = (typeof b === 'object' && b?.id) ? b.id : `experience_${eIdx}_b${bIdx}`
      bulletItems.push({ bulletId, section: 'experience', company, roleTitle, dates, isCurrentRole: isCurrent, text: text.trim() })
    })
  })

  projs.forEach((proj, pIdx) => {
    const title = proj?.name || proj?.title || `Project ${pIdx + 1}`
    ;(proj?.bullets || []).forEach((b, bIdx) => {
      const text = typeof b === 'string' ? b : (b?.text || b?.original || '')
      if (!text.trim()) return
      const bulletId = (typeof b === 'object' && b?.id) ? b.id : `projects_${pIdx}_b${bIdx}`
      bulletItems.push({ bulletId, section: 'projects', company: title, roleTitle: 'Project', dates: proj?.dates || '', isCurrentRole: false, text: text.trim() })
    })
  })

  const rawSummary = typeof canonicalResume?.summary === 'string'
    ? canonicalResume.summary
    : (canonicalResume?.summary?.text || '')

  const rawSkills = Array.isArray(canonicalResume?.skills) ? canonicalResume.skills : []

  const effectiveMissing = Array.isArray(missingRelevantSkills) && missingRelevantSkills.length > 0
    ? missingRelevantSkills
    : (Array.isArray(priorityMissingSkills) ? priorityMissingSkills : [])
  const effectiveSkillsToProve = Array.isArray(skillsToProve) && skillsToProve.length > 0
    ? skillsToProve
    : (Array.isArray(unprovenSkillsInResume) ? unprovenSkillsInResume : [])
  const recruiterSignals = computeRecruiterSignals({
    exps,
    education,
    rawSummary,
    bulletItems,
    effectiveSkillsToProve,
    effectiveMissing,
    verifiedYoe,
    targetRole,
  })

  // Code supplies the information (JD evidence with real counts, which
  // bullet a skill could sit in, where a metric fits, per-role tense,
  // sections to preserve) so the prompt itself can stay light: a heavy
  // prompt confuses the model, a light prompt without information goes
  // generic. Mistakes are caught afterwards by checkRewrite + critic.
  const evidenceList = (Array.isArray(missingSkillsEvidence) && missingSkillsEvidence.length > 0)
    ? missingSkillsEvidence
    : effectiveMissing
  const brief = buildRewriteBrief({
    canonicalResume,
    bulletItems,
    skillsToProve: effectiveSkillsToProve.slice(0, 15),
    missingSkillsEvidence: evidenceList.slice(0, 12),
    jdSampleSize,
    verifiedYoe,
  })

  const systemPrompt = `You are an elite executive resume writer. Rewrite every bullet of this ${targetRole} resume (${detectedDomain}) so it reads like the candidate's real work at its strongest. The JSON brief gives you code-computed facts: per-role tense, each missing skill's JD evidence (real counts) and the bullets it could naturally sit in, where a metric fits, and sections to preserve. Use that information; do not guess beyond it.

RULES:
1. Traceable truth: every rewritten bullet must be about the same work as its original. Preserve verified numbers, qualifiers ("estimated", "approximately", "opportunities" never becomes "savings"), and original tools exactly. Never invent experience, employers, tools, scope, or years of experience (${verifiedYoe ? `verified: ${verifiedYoe}` : 'unverified: state no years number that is not in the original summary'}).
2. Skills where they make sense: prove skillsToProve first, then missing skills, only in a bullet whose actual work fits the skill (brief.suggestedBullets). Substitute a generic phrase with the specific skill; max 1 new skill per bullet; never append a tool list, never force a skill with no natural anchor — leaving it out is correct. A new bullet (isNewAdded) may only prove a skill already in the Skills section, in a real role/project, when it cannot fit an existing bullet.
3. Metrics where they make sense: on already-quantified bullets preserve numbers and add none. On unquantified bullets add 1-2 suggested metrics only where brief.metricFit says a number naturally fits, and list each in addedMetrics (unverified suggestions admin verifies on the call). Where no number fits, write a qualitative outcome. Project/IC bullets never gain enterprise $M, TB-scale, or million-user claims.
4. Tense per role (brief.roles): current role present tense, ended roles and projects past tense, every verb including secondary and irregular verbs. Never mix within a role.
5. Strong, specific writing: outcome-first, 18-30 words, varied openers, no buzzwords ("leveraging", "utilizing", "spearheaded", "robust"), no bracket placeholders, no repeated identical phrasing across roles. Summary opens with "${targetRole}"${verifiedYoe ? ` and uses "${verifiedYoe}"` : ''}, keeps any verified headline figures with qualifiers, and never claims Expert/Mastery beyond the evidence.
6. Preserve everything else verbatim: certifications, achievements, languages, links, education, project names/dates (brief.sectionsToPreserve). categorizedSkills keeps every existing skill (with its parenthetical details) grouped in 4-5 clean categories; a missing skill enters categorizedSkills only if it genuinely appears in a bullet or the summary.
7. Coverage: return one entry for EVERY bulletId given, using the exact bulletId, plus any isNewAdded suggestions under rule 2 (with section and exact company). Whenever addedMetrics/addedKeywords is non-empty, rewritten contains the full updated text.
8. humanRecruiterDiagnosis: 4-6 findings specific to this candidate, citing exact numbers/dates/companies from recruiterSignals and the resume; never flag degree-overlapping gaps or intern/CPT/OPT roles as red flags, only the unexplained signals code computed. Also infer specialization/vertical only from paid-experience evidence phrases, else null.

Return ONLY valid JSON matching:
{
  "rewrittenSummary": "string",
  "inferredSpecialization": "string or null",
  "industryVertical": "string or null",
  "secondarySpecializations": ["string"],
  "specializationEvidence": ["verbatim phrases from paid experience bullets"],
  "categorizedSkills": { "Category Name": ["Skill 1", "Skill 2"] },
  "certifications": ["copy verbatim from input"],
  "achievements": ["copy verbatim from input"],
  "languages": ["copy verbatim from input"],
  "links": [{ "label": "Portfolio", "url": "copy verbatim from input" }],
  "humanRecruiterDiagnosis": [{ "severity": "high|medium|polish", "area": "string", "finding": "string", "whyRecruitersCare": "string", "exactFix": "string" }],
  "bullets": [{ "bulletId": "string", "rewritten": "string", "isNewAdded": false, "addedMetrics": ["string"], "addedKeywords": ["string"], "focusNote": "string" }]
}`

  const userPrompt = JSON.stringify({
    targetRole,
    detectedDomain,
    verifiedYoe,
    location,
    workAuthorization: resolvedWorkAuth,
    originalSummary: rawSummary,
    experiences: experienceTimeline,
    education,
    projects: projectSummary,
    certifications,
    achievements,
    languages,
    links,
    existingSkills: rawSkills,
    recruiterSignals,
    brief,
    bullets: bulletItems,
  })

  return {
    bulletItems,
    recruiterSignals,
    brief,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
  }
}

export async function runFullResumeRewritePass({
  canonicalResume = {},
  targetRole = 'Professional',
  detectedDomain = 'General',
  verifiedYoe = '',
  skillsToProve = [],
  priorityMissingSkills = [],
  unprovenSkillsInResume = [],
  missingRelevantSkills = [],
  missingSkillsEvidence = [],
  jdSampleSize = 0,
  hurtingBulletIds = [],
  workAuthorization = null,
  model = 'openai/gpt-oss-120b',
  signal = null,
  // Injectable for offline tests (stub/mock). Production uses the gateway.
  llmGenerate = null,
  criticTimeoutMs = 60000,
} = {}) {
  // Model is pinned: GPT-OSS 120B on OpenRouter. allowFallback:false stops
  // the gateway walking its fallback chain to a different model; a failure
  // surfaces honestly instead of silently changing model.
  const generate = typeof llmGenerate === 'function'
    ? llmGenerate
    : (params) => llmGateway.generate(params)
  const effectiveSkillsToProve = Array.isArray(skillsToProve) && skillsToProve.length > 0
    ? skillsToProve
    : (Array.isArray(unprovenSkillsInResume) ? unprovenSkillsInResume : [])
  const evidenceSkillNames = (Array.isArray(missingSkillsEvidence) ? missingSkillsEvidence : [])
    .map((e) => (typeof e === 'string' ? e : (e?.skill || e?.keyword || e?.name || '')))
    .filter(Boolean)
  const effectiveMissing = [...new Set([
    ...(Array.isArray(missingRelevantSkills) ? missingRelevantSkills : []),
    ...(Array.isArray(priorityMissingSkills) ? priorityMissingSkills : []),
    ...evidenceSkillNames,
  ])]

  const { bulletItems, messages, recruiterSignals, brief } = buildFullResumeRewritePrompt({
    canonicalResume,
    targetRole,
    detectedDomain,
    verifiedYoe,
    skillsToProve: effectiveSkillsToProve,
    priorityMissingSkills,
    unprovenSkillsInResume,
    missingRelevantSkills: effectiveMissing,
    missingSkillsEvidence,
    jdSampleSize,
    workAuthorization,
  })
  const allTargetKeywords = [
    ...effectiveSkillsToProve,
    ...effectiveMissing,
    ...(Array.isArray(priorityMissingSkills) ? priorityMissingSkills : []),
  ]

  if (bulletItems.length === 0) return null

  const metaById = new Map(bulletItems.map((b) => [b.bulletId, b]))
  const roleMetaByPrefix = new Map()
  for (const item of bulletItems) {
    const prefix = String(item.bulletId || '').replace(/_(?:b\d+|new_\d+)$/i, '')
    if (prefix && !roleMetaByPrefix.has(prefix)) {
      roleMetaByPrefix.set(prefix, item)
    }
  }
  const resolveRoleMeta = (bulletId = '') => {
    if (metaById.has(bulletId)) return metaById.get(bulletId)
    const prefix = String(bulletId || '').replace(/_(?:b\d+|new_?\d*)$/i, '')
    if (prefix && roleMetaByPrefix.has(prefix)) return roleMetaByPrefix.get(prefix)
    for (const [p, item] of roleMetaByPrefix.entries()) {
      if (String(bulletId || '').startsWith(p)) return item
    }
    return bulletItems[0] || {}
  }

  const callModel = async (callParams) =>
    generate({ ...callParams, model, allowFallback: false })

  try {
    const res = await callModel({
      purpose: 'full_resume_rewrite',
      messages,
      preferredProvider: 'openrouter',
      excludeProvider: 'groq',
      responseFormat: 'json_object',
      reasoning: { effort: 'low' },
      temperature: 0.2,
      maxTokens: 10000,
      signal,
    })

    const rawText = String(res?.text || '')
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim()
    let parsed = null
    try {
      parsed = JSON.parse(rawText)
    } catch {
      parsed = ResumeAgentValidator.cleanAndParse(rawText)
    }
    if (!parsed || typeof parsed !== 'object') {
      throw new Error(`Invalid JSON from ${res?.provider || 'openrouter'}/${res?.actualModel || model}`)
    }

    const cleanBrackets = (s) => (typeof s === 'string'
      ? normalizeAtsPunctuation(s).replace(/\s*\[(?:ADD|INSERT)[^\]]*\]/gi, '').replace(/\s{2,}/g, ' ').trim()
      : '')

    const normalizeBulletEntry = (b) => {
      const meta = resolveRoleMeta(b.bulletId)
      const isNewAdded = Boolean(b.isNewAdded)
      const original = isNewAdded ? '' : normalizeAtsPunctuation(meta.text || b.original || '')
      const rawRewritten = typeof b.rewritten === 'string' ? b.rewritten : ''
      const rewritten = cleanBrackets(rawRewritten || original)
      const isUnchanged = !rawRewritten.trim() || !rewritten || (!isNewAdded && rewritten.toLowerCase() === original.trim().toLowerCase())

      let addedMetrics = []
      let addedKeywords = []
      if (!isUnchanged) {
        // Union model-listed and code-extracted metrics: a suggested number
        // the model forgot to list must still be flagged for admin.
        const rawMetrics = [...new Set([
          ...(Array.isArray(b.addedMetrics) ? b.addedMetrics.map((m) => normalizeAtsPunctuation(String(m)).trim()).filter(Boolean) : []),
          ...extractAddedMetrics(original, rewritten),
        ])]
        const rawKeywords = Array.isArray(b.addedKeywords) && b.addedKeywords.length > 0
          ? b.addedKeywords.map((k) => normalizeAtsPunctuation(String(k)).trim()).filter(Boolean)
          : extractAddedKeywords(original, rewritten, allTargetKeywords)

        const movedToKeywords = []
        for (const m of rawMetrics) {
          if (isRealMetricWithUnit(m)) {
            addedMetrics.push(m)
          } else if (!/^\d+$/.test(m)) {
            movedToKeywords.push(m)
          }
        }
        addedKeywords = [...new Set([...rawKeywords, ...movedToKeywords])]
      }
      const rwLow = rewritten.toLowerCase()
      addedKeywords = addedKeywords.filter(
        (k) => !/^\d[\d,.+%$]*\+?$/.test(String(k || '').trim()) && matchesKeywordInText(rwLow, k) && !hasSkillOrSynonym(original, k)
      )
      addedMetrics = addedMetrics.filter((m) => rwLow.includes(String(m).toLowerCase())).slice(0, 2)
      const focusNote = String(
        b.focusNote || b.whyItWorks || 'Rewritten from the original bullet; see addedMetrics/addedKeywords for what changed.'
      ).trim()
      return {
        bulletId: b.bulletId || `new_added_${meta.company || 'role'}`,
        section: b.section || meta.section || 'experience',
        roleTitle: b.roleTitle || meta.roleTitle || targetRole,
        company: b.company || meta.company || '',
        dates: b.dates || meta.dates || '',
        isCurrentRole: Boolean(b.isCurrentRole ?? meta.isCurrentRole),
        original,
        rewritten,
        isNewAdded,
        addedMetrics,
        addedKeywords,
        // Suggested metrics / new bullets are unverified until Aditya
        // verifies them with the candidate on the call; DOCX gates on these.
        metricStatus: addedMetrics.length > 0 ? 'suggested_unverified' : 'none',
        needsMetricConfirmation: addedMetrics.length > 0,
        needsConfirmation: Boolean(isNewAdded || addedMetrics.length > 0),
        focusNote,
        metricNote: addedMetrics.length > 0 ? METRIC_NOTE_DEFAULT : null,
        whyItWorks: focusNote,
        _needsRetry: isUnchanged,
      }
    }

    let bullets = Array.isArray(parsed.bullets)
      ? parsed.bullets.map(normalizeBulletEntry)
      : []

    // Targeted retry for any hurting/unquantified bullet omitted or returned unchanged/null,
    // plus any unchecked skill from requiredBulletWeavingChecklist not yet present in bullets
    const hurtingSet = new Set(Array.isArray(hurtingBulletIds) ? hurtingBulletIds : [])
    const returnedById = new Map(bullets.map((b) => [b.bulletId, b]))
    const missingOrUnchanged = bulletItems.filter((item) => {
      const existing = returnedById.get(item.bulletId)
      if (!existing) return true
      return hurtingSet.has(item.bulletId) && existing._needsRetry
    })

    const allBulletsLower = bullets.map((b) => String(b.rewritten || '').toLowerCase()).join('\n')
    // Only require weaving of skillsToProve (skills already in candidate's Skills section); never auto-inject unproven missingRelevantSkills
    const checklistSkills = Array.from(new Set([
      ...(Array.isArray(skillsToProve) ? skillsToProve : []),
      ...(Array.isArray(unprovenSkillsInResume) ? unprovenSkillsInResume : []),
    ].map((s) => String(s || '').trim()).filter(Boolean))).slice(0, 12)
    const unwovenChecklistSkills = checklistSkills.filter((sk) => !hasSkillOrSynonym(allBulletsLower, sk))

    const bulletsToRetry = [...missingOrUnchanged]
    if (unwovenChecklistSkills.length > 0) {
      const alreadyQueued = new Set(bulletsToRetry.map((b) => b.bulletId))
      const pickBestBulletForSkill = (sk) => {
        const sLow = sk.toLowerCase()
        const availExp = bulletItems.filter((b) => !alreadyQueued.has(b.bulletId) && b.section === 'experience')
        const availProj = bulletItems.filter((b) => !alreadyQueued.has(b.bulletId) && b.section === 'projects')
        const avail = [...availExp, ...availProj]
        if (avail.length === 0) return null
        let pattern = null
        if (/servicenow|jira|ticket|incident|defect/i.test(sLow)) pattern = /\b(servicenow|jira|ticket|incident|defect|triage|issue|escalation)\b/i
        else if (/governance|quality|audit|compliance/i.test(sLow)) pattern = /\b(governance|data[-\s]+quality|audit|compliance|policy|standard|lineage)\b/i
        else if (/rtm|traceability|requirement|brd|frd|srs/i.test(sLow)) pattern = /\b(rtm|traceability|requirement|brd|frd|srs|specification|acceptance)\b/i
        else if (/process\s*improvement|workflow/i.test(sLow)) pattern = /\b(workflow|process|efficiency|streamlin)/i
        else if (/postgres|mysql|sql\s*server|database/i.test(sLow)) pattern = /\b(sql|database|data\s+model|tables?|quer(?:y|ies)|etl)\b/i
        else if (/spark|aws|azure|gcp|cloud|airflow|dbt/i.test(sLow)) pattern = /\b(etl|pipeline|ingest|workflow|data\s+model|integrat)/i
        else if (/business\s+intelligence|\bbi\b|tableau|power\s+bi/i.test(sLow)) pattern = /\b(dashboard|tableau|power\s+bi|kpi|report)/i
        else if (/power\s+automate|automation/i.test(sLow)) pattern = /\b(automat|workflow|recurring)/i
        const matchedExp = pattern ? availExp.find((b) => pattern.test(b.text || '')) : null
        const matchedProj = !matchedExp && pattern ? availProj.find((b) => pattern.test(b.text || '')) : null
        return matchedExp || matchedProj || null
      }
      for (const sk of unwovenChecklistSkills.slice(0, 12)) {
        const best = pickBestBulletForSkill(sk)
        if (best) {
          alreadyQueued.add(best.bulletId)
          bulletsToRetry.push({ ...best, requiredSkillToWeave: sk })
        }
      }
    }

    if (bulletsToRetry.length > 0) {
      try {
        const retryRes = await callModel({
          purpose: 'full_resume_rewrite',
          messages: [
            {
              role: 'system',
              content: `You are an elite executive resume writer (${targetRole}${verifiedYoe ? `, verified experience ${verifiedYoe}` : ''}, ${detectedDomain}).
Rewrite each bullet below from its original work: outcome-first, 18-30 words, current-role bullets present tense and ended-role/project bullets past tense (see isCurrentRole per bullet).
Preserve verified numbers/qualifiers exactly. Add 1-2 suggested metrics only where a number naturally fits the work, listed in addedMetrics; where none fits use a qualitative outcome. Never invent experience or tools.
Each bullet may carry requiredSkillToWeave (a skill already in the candidate's Skills section): weave it in by substituting a generic phrase only if it genuinely fits that bullet's work; if it does not fit, leave it out.
Return ONLY valid JSON: { "bullets": [{ "bulletId": "string", "rewritten": "string", "isNewAdded": false, "addedMetrics": ["string"], "addedKeywords": ["string"], "focusNote": "string" }] }`,
            },
            {
              role: 'user',
              content: JSON.stringify({
                targetRole,
                detectedDomain,
                verifiedYoe,
                unwovenChecklistSkills,
                bullets: bulletsToRetry,
              }),
            },
          ],
          preferredProvider: 'openrouter',
          excludeProvider: 'groq',
          responseFormat: 'json_object',
          reasoning: { effort: 'medium' },
          temperature: 0.2,
          maxTokens: 6000,
          signal,
        })
        const retryRaw = String(retryRes?.text || '').replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/i, '').trim()
        let retryParsed = null
        try { retryParsed = JSON.parse(retryRaw) } catch { retryParsed = ResumeAgentValidator.cleanAndParse(retryRaw) }
        if (Array.isArray(retryParsed?.bullets)) {
          for (const rb of retryParsed.bullets) {
            const normalized = normalizeBulletEntry(rb)
            if (!normalized._needsRetry) {
              const idx = bullets.findIndex((x) => x.bulletId === normalized.bulletId)
              if (idx >= 0) bullets[idx] = normalized
              else bullets.push(normalized)
            }
          }
        }
      } catch (retryErr) {
        console.warn('[FullResumeRewrite] Targeted retry for missing hurting bullets failed:', retryErr?.message || retryErr)
      }
    }

    bullets = bullets.map(({ _needsRetry, ...clean }) => {
      const rwText = String(clean.rewritten || '').trim()
      if (!rwText || (!clean.isNewAdded && rwText === String(clean.original || '').trim())) {
        clean.addedMetrics = []
        clean.addedKeywords = []
        clean.metricNote = null
      } else {
        const rwLow = rwText.toLowerCase()
        clean.addedKeywords = (clean.addedKeywords || []).filter(
          (k) => !/^\d[\d,.+%$]*\+?$/.test(String(k || '').trim()) && matchesKeywordInText(rwLow, k) && (clean.isNewAdded || !hasSkillOrSynonym(clean.original, k))
        )
        clean.addedMetrics = (clean.addedMetrics || []).filter((m) => rwLow.includes(String(m).toLowerCase())).slice(0, 2)
        if (clean.addedMetrics.length === 0) clean.metricNote = null
      }
      clean.metricStatus = (clean.addedMetrics || []).length > 0 ? 'suggested_unverified' : 'none'
      clean.needsMetricConfirmation = (clean.addedMetrics || []).length > 0
      clean.needsConfirmation = Boolean(clean.isNewAdded || clean.needsMetricConfirmation)
      return clean
    })

    const rawSkillsList = (Array.isArray(canonicalResume?.skills) ? canonicalResume.skills : [])
      .flatMap((s) => {
        if (typeof s === 'string') return s.split(/[,;|]/).map((x) => x.trim()).filter(Boolean)
        if (Array.isArray(s?.items)) return s.items.map((x) => String(x || '').trim()).filter(Boolean)
        const name = String(s?.name || '').trim()
        return name ? [name] : []
      })
    const existingSkillsText = rawSkillsList.join(' ')

    // Enforce max 2 isNewAdded bullets across resume, max 1 per role/project, and never push any experience role above 8 bullets total
    const roleBulletCounts = new Map()
    for (const item of bulletItems) {
      if (item.section === 'experience') {
        const key = String(item.company || item.roleTitle || '').toLowerCase()
        roleBulletCounts.set(key, (roleBulletCounts.get(key) || 0) + 1)
      }
    }
    let keptNewAddedCount = 0
    const newAddedTargets = new Set()
    const unprovenMissingOnly = effectiveMissing.filter(
      (sk) => !hasSkillOrSynonym(existingSkillsText, sk) && !effectiveSkillsToProve.some((sp) => hasSkillOrSynonym(sp, sk))
    )
    bullets = bullets.filter((clean) => {
      if (!clean.isNewAdded) return true
      // Restrict isNewAdded bullets strictly to skillsToProve / existingSkills — drop if it auto-injects unproven missingRelevantSkills (e.g., Snowflake)
      const injectsUnprovenMissing = unprovenMissingOnly.some((sk) => matchesKeywordInText(String(clean.rewritten || '').toLowerCase(), sk))
      const provesExisting = effectiveSkillsToProve.some((sp) => matchesKeywordInText(String(clean.rewritten || '').toLowerCase(), sp))
      if (injectsUnprovenMissing && !provesExisting) return false
      if (keptNewAddedCount >= 2) return false
      const roleKey = String(clean.company || clean.roleTitle || '').toLowerCase()
      const targetKey = `${clean.section || 'experience'}:${roleKey || clean.bulletId}`
      if (newAddedTargets.has(targetKey)) return false
      if ((clean.section || 'experience') === 'experience') {
        const curCount = roleBulletCounts.get(roleKey) || 0
        if (curCount >= 8) return false
        roleBulletCounts.set(roleKey, curCount + 1)
      }
      newAddedTargets.add(targetKey)
      keptNewAddedCount += 1
      return true
    })

    // Guarantee 100% content preservation: backfill any original bullet omitted by the LLM
    const finalBulletIds = new Set(bullets.map((b) => b.bulletId))
    for (const item of bulletItems) {
      if (!finalBulletIds.has(item.bulletId)) {
        bullets.push(normalizeBulletEntry({ bulletId: item.bulletId, rewritten: item.text, isNewAdded: false }))
      }
    }

    let cleanRewrittenSummary = cleanBrackets(parsed.rewrittenSummary || '')
    const combinedUpdatedText = [cleanRewrittenSummary, ...bullets.map((b) => b.rewritten || '')].join('\n')
    const combinedUpdatedLower = combinedUpdatedText.toLowerCase()

    const normalizeSkillCasing = (s) =>
      formatSkillTitleCase(normalizeAtsPunctuation(String(s || '')).trim())
        .replace(/\bAs-Is\/to-Be\b/gi, 'As-Is/To-Be')

    const GENERIC_SKILL_SUFFIXES = new Set([
      'awareness', 'fundamentals', 'basics', 'concepts', 'methodology', 'methodologies',
      'principles', 'knowledge', 'proficiency', 'skills', 'tools', 'practices', 'experience',
    ])

    const dedupeCaseInsensitive = (list = []) => {
      const seen = new Set()
      const out = []
      for (const item of list) {
        const clean = normalizeSkillCasing(item)
        const key = clean.toLowerCase()
        if (!clean || seen.has(key)) continue
        seen.add(key)
        out.push(clean)
      }
      // Remove near-identical suffix variants within the same category (e.g. "HIPAA Awareness" when "HIPAA" exists)
      const lowerSet = new Set(out.map((s) => s.toLowerCase()))
      return out.filter((sk) => {
        const words = sk.split(/\s+/)
        if (words.length >= 2 && GENERIC_SKILL_SUFFIXES.has(words[words.length - 1].toLowerCase())) {
          const base = words.slice(0, -1).join(' ').toLowerCase()
          if (lowerSet.has(base)) return false
        }
        return true
      })
    }

    let normalizedCategorizedSkills = parsed.categorizedSkills && typeof parsed.categorizedSkills === 'object'
      ? Object.fromEntries(
          Object.entries(parsed.categorizedSkills)
            .map(([cat, skills]) => {
              const cleanCat = formatSkillTitleCase(normalizeAtsPunctuation(String(cat)).trim())
              const filteredSkills = Array.isArray(skills)
                ? dedupeCaseInsensitive(skills).filter((sk) => {
                    if (!sk) return false
                    if (hasSkillOrSynonym(existingSkillsText, sk)) return true
                    // Strict sync: newly added skill must literally appear in rewrittenSummary or at least one bullet
                    return combinedUpdatedLower.includes(sk.toLowerCase())
                  })
                : []
              return [cleanCat, filteredSkills]
            })
            .filter(([, skills]) => skills.length > 0)
        )
      : null

    if (normalizedCategorizedSkills) {
      const HEALTHCARE_SKILL_RE = /\b(?:hipaa|medicaid|medicare|payer|claims|icd|ehr|emr|clinical|healthcare|prior\s*authoriz|eligibilit|benefits?\s*verif|provider\/network|utilization|cost\s*containment|hedis|star\s*ratings|risk\s*adjustment|adjudication)\b/i
      const allSkillsCorpus = [
        ...rawSkillsList,
        ...Object.values(normalizedCategorizedSkills).flat(),
      ].join(' ')
      const hasHealthcareSkills = HEALTHCARE_SKILL_RE.test(allSkillsCorpus)

      // Ordered: Domain-specific BEFORE Testing & QA so "Eligibility & Benefits Verification" never hits Testing & QA
      const BALANCED_BUCKETS = [
        ...(hasHealthcareSkills ? [{ name: 'Healthcare Domain', re: HEALTHCARE_SKILL_RE }] : []),
        { name: 'Business Analysis & Process', re: /\b(?:requirements?\s*gathering|stakeholder|brd|frd|srs|user\s*stor|use\s*cases?|acceptance\s*criteria|functional\s*spec|business\s*rules?|rtm|as-is|to-be|gap\s*(?:&|and)?\s*root-?cause|gap\s*analysis|impact\s*assessment|process\s*improvement|workflow\s*analysis)\b/i },
        { name: 'Testing & QA', re: /\b(?:uat|qa|test|testing|defect|regression|release\s+readiness|post-implementation\s+monitoring|monitoring|selenium|junit|cypress|validation|verification|traceability|acceptance)\b/i },
        { name: 'Data & Reporting', re: /\b(?:sql|mysql|oracle|postgres|postgresql|sql\s*server|joins?|ctes?|window\s*functions?|power\s*bi|tableau|looker|excel|dax|power\s*query|pandas|numpy|scikit|python|r\b|etl|elt|forecasting|data\s*visualiz|visualiz|reporting|analytics|dashboard|kpi|rest|api|apis|json|interface|reconciliation|data\s+quality|integration|mapping|schema|edi(?:\s*x?12)?|837|835|hl7|fhir)\b/i },
        { name: 'Governance & Compliance', re: /\b(?:grc|data\s+governance|governance|audit\s*readiness|sops?|standard\s+operating\s+procedures?|compliance|hipaa)\b/i },
        { name: 'Tools & Platforms', re: /\b(?:aws|azure|azure\s+devops|gcp|docker|kubernetes|git|ci\/cd|vba|servicenow|salesforce|hp\s*alm|alm|ms\s+project|sdlc|agile|scrum|kanban|waterfall|sprint|backlog|jira|confluence|visio|sharepoint|power\s*automate|copilot|claude)\b/i },
      ]

      const pickBalancedCategory = (skill, allCats = [], preferExactBucketName = false) => {
        for (const bucket of BALANCED_BUCKETS) {
          if (bucket.re.test(skill)) {
            if (preferExactBucketName) return bucket.name
            const matchedExisting = allCats.find((c) => {
              const cl = c.toLowerCase()
              if (bucket.name === 'Healthcare Domain') return /health|payer|claims|domain/i.test(cl)
              if (bucket.name === 'Business Analysis & Process') return /business\s*analysis|requirements?|process/i.test(cl) && !/domain|healthcare/i.test(cl)
              if (bucket.name === 'Testing & QA') return /testing|qa|quality/i.test(cl)
              if (bucket.name === 'Data & Reporting') return /data|report|analytics|language|bi\b|visual|integrat/i.test(cl) && !/domain|healthcare|governance/i.test(cl)
              if (bucket.name === 'Governance & Compliance') return /governance|compliance|grc|audit/i.test(cl) && !/tool|platform/i.test(cl)
              if (bucket.name === 'Tools & Platforms') return /tool|platform|cloud|devops|delivery|agile|methodolog/i.test(cl) && !/domain|healthcare|\bdata\b|governance/i.test(cl)
              return false
            })
            return matchedExisting || bucket.name
          }
        }
        const underCap = allCats.filter((c) => (normalizedCategorizedSkills[c]?.length || 0) < 15)
        return underCap[0] || allCats[0] || 'Business Analysis & Process'
      }

      // Auto-sync explicit DB/SQL sub-qualifiers from candidate's own bullets (e.g. Oracle SQL, PostgreSQL, MySQL, SQL Server)
      const bulletsCorpus = bulletItems.map((b) => String(b.text || '')).join('\n')
      const detectedSqlSubs = []
      if (/\boracle(?:\s+sql)?\b/i.test(bulletsCorpus)) detectedSqlSubs.push('Oracle')
      if (/\bpostgresql|postgres\b/i.test(bulletsCorpus)) detectedSqlSubs.push('PostgreSQL')
      if (/\bmysql\b/i.test(bulletsCorpus)) detectedSqlSubs.push('MySQL')
      if (/\bsql\s*server\b/i.test(bulletsCorpus)) detectedSqlSubs.push('SQL Server')
      if (detectedSqlSubs.length > 0) {
        for (const list of Object.values(normalizedCategorizedSkills)) {
          const bareSqlIdx = list.findIndex((s) => s.trim().toLowerCase() === 'sql')
          if (bareSqlIdx !== -1) {
            list[bareSqlIdx] = `SQL (${detectedSqlSubs.join(', ')})`
          }
        }
      }

      const allCurrentSkills = () => Object.values(normalizedCategorizedSkills).flat()
      for (const origSkill of rawSkillsList) {
        const cleanOrig = normalizeSkillCasing(origSkill)
        if (!cleanOrig) continue
        // Preserve rich parenthetical details (e.g., "SQL (Oracle, MySQL, CTEs)") if LLM stripped them to bare "SQL"
        const hasParenDetail = /\([^)]{5,}\)/.test(cleanOrig)
        const baseName = cleanOrig.replace(/\s*\([^)]*\)\s*/g, '').trim().toLowerCase()
        if (hasParenDetail && baseName) {
          for (const [cat, list] of Object.entries(normalizedCategorizedSkills)) {
            const bareIdx = list.findIndex((s) => s.toLowerCase().trim() === baseName)
            if (bareIdx !== -1) {
              list[bareIdx] = cleanOrig
            }
          }
        }
        const present = allCurrentSkills().some(
          (s) => s.toLowerCase() === cleanOrig.toLowerCase() || (!hasParenDetail && hasSkillOrSynonym(s, cleanOrig)) || (hasParenDetail && s.toLowerCase().includes(baseName) && /\(/.test(s))
        )
        if (!present) {
          const allCats = Object.keys(normalizedCategorizedSkills)
          const targetCat = pickBalancedCategory(cleanOrig, allCats)
          normalizedCategorizedSkills[targetCat] = normalizedCategorizedSkills[targetCat] || []
          if (!normalizedCategorizedSkills[targetCat].some((s) => s.toLowerCase() === cleanOrig.toLowerCase())) {
            normalizedCategorizedSkills[targetCat].push(cleanOrig)
          }
        }
      }

      // Route BA/Process/Tools/Testing skills out of Data & Reporting (and rebalance healthcare/overloaded groups)
      // while preserving LLM's own domain/engineering categories for non-healthcare roles (SWE, DevOps, Finance, Supply Chain)
      const rebalancedMap = {}
      const existingCategoryKeys = Object.keys(normalizedCategorizedSkills)
      const BA_OR_TOOLS_RE = /\b(?:requirements?\s*gathering|stakeholder|brd|frd|srs|user\s*stor|use\s*cases?|acceptance\s*criteria|functional\s*spec|business\s*rules?|rtm|as-is|to-be|gap\s*(?:&|and)?\s*root-?cause|impact\s*assessment|process\s*improvement|workflow\s*analysis|uat|qa|test|testing|defect|regression|sdlc|agile|scrum|kanban|waterfall|sprint|backlog|grc|audit\s*readiness|sops?|jira|confluence|servicenow|salesforce|azure\s+devops|power\s*automate|visio)\b/i
      for (const [cat, list] of Object.entries(normalizedCategorizedSkills)) {
        const isDataCat = /data|report|analytics/i.test(cat)
        const isOverloaded = list.length > 15
        for (const sk of list) {
          let target = cat
          if (hasHealthcareSkills) {
            target = pickBalancedCategory(sk, existingCategoryKeys, false) || cat
          } else if ((isDataCat && BA_OR_TOOLS_RE.test(sk)) || isOverloaded) {
            target = pickBalancedCategory(sk, existingCategoryKeys, false) || cat
          }
          rebalancedMap[target] = rebalancedMap[target] || []
          if (!rebalancedMap[target].some((s) => s.toLowerCase() === sk.toLowerCase())) {
            rebalancedMap[target].push(sk)
          }
        }
      }
      normalizedCategorizedSkills = rebalancedMap

      // Split any "Agile (..., Waterfall)" into separate "Agile (...)" and "Waterfall", then deduplicate and cap to at most 5 clean groups
      for (const cat of Object.keys(normalizedCategorizedSkills)) {
        const splitList = []
        for (const sk of normalizedCategorizedSkills[cat]) {
          const agileMatch = String(sk).match(/^Agile\s*\(([^)]+)\)$/i)
          if (agileMatch && /\bwaterfall\b/i.test(agileMatch[1])) {
            const inner = agileMatch[1].split(',').map((s) => s.trim()).filter((s) => s && !/^waterfall$/i.test(s))
            splitList.push(inner.length > 0 ? `Agile (${inner.join(', ')})` : 'Agile')
            splitList.push('Waterfall')
          } else {
            splitList.push(sk)
          }
        }
        normalizedCategorizedSkills[cat] = dedupeCaseInsensitive(splitList)
      }
      const sortedEntries = Object.entries(normalizedCategorizedSkills)
        .filter(([, l]) => l.length > 0)
        .sort((a, b) => b[1].length - a[1].length)
      if (sortedEntries.length > 5) {
        const top5 = Object.fromEntries(sortedEntries.slice(0, 5))
        const top5Keys = Object.keys(top5)
        for (const [, overflowList] of sortedEntries.slice(5)) {
          for (const sk of overflowList) {
            const matched = pickBalancedCategory(sk, top5Keys, false)
            const dest = top5[matched] ? matched : top5Keys[top5Keys.length - 1]
            if (!top5[dest].some((s) => s.toLowerCase() === sk.toLowerCase())) {
              top5[dest].push(sk)
            }
          }
        }
        normalizedCategorizedSkills = top5
      }
      const entries = Object.entries(normalizedCategorizedSkills).filter(([, l]) => l.length > 0)
      if (entries.length > 1) {
        const singletons = entries.filter(([, list]) => list.length === 1)
        const multiEntries = entries.filter(([, list]) => list.length > 1)
        if (multiEntries.length > 0 && singletons.length > 0) {
          const mergedMap = Object.fromEntries(multiEntries)
          const multiCats = Object.keys(mergedMap)
          for (const [, list] of singletons) {
            const soloSkill = list[0]
            const dataReportingCat = multiCats.find((c) => /data\s*&\s*report/i.test(c))
            const targetCat = pickBalancedCategory(soloSkill, multiCats)
            const finalCat = mergedMap[targetCat] ? targetCat : (dataReportingCat || multiCats[0])
            if (!mergedMap[finalCat].some((s) => s.toLowerCase() === soloSkill.toLowerCase())) {
              mergedMap[finalCat].push(soloSkill)
            }
          }
          normalizedCategorizedSkills = mergedMap
        }
      }

      // Final lock: re-apply rich parenthetical tech sub-details from rawSkillsList after rebalancing/capping
      for (const origSkill of rawSkillsList) {
        const cleanOrig = normalizeSkillCasing(origSkill)
        if (!cleanOrig) continue
        const hasParenDetail = /\([^)]{4,}\)/.test(cleanOrig)
        const baseName = cleanOrig.replace(/\s*\([^)]*\)\s*/g, '').trim().toLowerCase()
        if (hasParenDetail && baseName) {
          for (const cat of Object.keys(normalizedCategorizedSkills)) {
            const list = normalizedCategorizedSkills[cat]
            const bareIdx = list.findIndex((s) => s.toLowerCase().trim() === baseName)
            if (bareIdx !== -1) {
              list[bareIdx] = cleanOrig
              normalizedCategorizedSkills[cat] = dedupeCaseInsensitive(list)
            }
          }
        }
      }
    }

    const uniqueWovenCount = new Set(
      bullets.flatMap((b) => (Array.isArray(b.addedKeywords) ? b.addedKeywords.map((k) => String(k).toLowerCase()) : []))
    ).size
    console.log(`[FullResumeRewrite] skillsToProve=${effectiveSkillsToProve.length} missingMarket=${effectiveMissing.length} wovenTotal=${uniqueWovenCount}`)

    const hasUnexplainedEmploymentGaps = Array.isArray(recruiterSignals?.unexplainedEmploymentGaps) && recruiterSignals.unexplainedEmploymentGaps.length > 0
    const humanRecruiterDiagnosis = Array.isArray(parsed.humanRecruiterDiagnosis)
      ? parsed.humanRecruiterDiagnosis
          .filter((d) => d && typeof d === 'object' && d.finding && d.exactFix)
          .filter((d) => hasUnexplainedEmploymentGaps || !/\b(?:employment|career)\s+gaps?\b/i.test(`${d.area || ''} ${d.finding || ''}`))
          .slice(0, 6)
          .map((d) => {
            const rawSev = String(d.severity || 'medium').toLowerCase()
            const severity = rawSev === 'high' || rawSev === 'polish' ? rawSev : 'medium'
            return {
              severity,
              area: cleanBrackets(d.area || 'Recruiter Review'),
              finding: cleanBrackets(d.finding),
              whyRecruitersCare: cleanBrackets(d.whyRecruitersCare || ''),
              exactFix: cleanBrackets(d.exactFix),
            }
          })
      : []

    const origSummaryText = typeof canonicalResume?.summary === 'string'
      ? canonicalResume.summary
      : (canonicalResume?.summary?.text || '')
    const GENERIC_NON_DOMAIN_EVIDENCE = new Set([
      'sql', 'python', 'r', 'java', 'aws', 'azure', 'gcp', 'faiss', 'langchain', 'rag', 'llm', 'llms',
      'tableau', 'power bi', 'excel', 'spark', 'snowflake', 'databricks', 'bigquery', 'docker', 'git',
      'pwc', 'deloitte', 'ey', 'kpmg', 'accenture', 'cognizant', 'infosys', 'tcs', 'wipro', 'capgemini',
      'data models', 'sql data models', 'analytics', 'machine learning', 'ai', 'generative ai',
    ])
    const paidExpCorpusLower = bulletItems
      .filter((b) => b.section === 'experience')
      .map((b) => `${b.company || ''} ${b.roleTitle || ''} ${b.text || ''}`)
      .join(' ')
      .toLowerCase()
    const rawEvidence = Array.isArray(parsed.specializationEvidence)
      ? parsed.specializationEvidence.map((e) => String(e || '').trim()).filter((e) => e.length >= 2)
      : []
    const groundedEvidence = rawEvidence
      .filter((ev) => !GENERIC_NON_DOMAIN_EVIDENCE.has(ev.toLowerCase()) && paidExpCorpusLower.includes(ev.toLowerCase()))
      .slice(0, 3)
    const inferredSpecialization = (parsed.inferredSpecialization && groundedEvidence.length > 0)
      ? String(parsed.inferredSpecialization).trim()
      : null
    const rawVert = parsed.industryVertical ? String(parsed.industryVertical).trim() : ''
    const industryVertical = (rawVert && rawVert.toLowerCase() !== 'null' && rawVert.toLowerCase() !== 'general' && groundedEvidence.length > 0)
      ? rawVert
      : null
    const secondarySpecializations = Array.isArray(parsed.secondarySpecializations)
      ? parsed.secondarySpecializations
          .map((s) => String(s || '').trim())
          .filter((s) => s && s.toLowerCase() !== String(inferredSpecialization || '').toLowerCase())
          .slice(0, 2)
      : []

    // ---- Quality gate: code catches, model fixes, critic judges ----
    // Code never rewrites text here. Objective errors go back to the model
    // in one specific-feedback round; then the critic (GPT-OSS 120B) checks
    // tense / faltu skill / invented experience / section loss / generic /
    // metric sense, and its issues get one fix round. Critic failure is an
    // honest degraded flag for admin, never a fake pass.
    const outputSections = {
      certifications: Array.isArray(canonicalResume?.certifications) ? canonicalResume.certifications : [],
      achievements: Array.isArray(canonicalResume?.achievements) ? canonicalResume.achievements : [],
      languages: Array.isArray(canonicalResume?.languages) ? canonicalResume.languages : [],
      links: Array.isArray(canonicalResume?.links) ? canonicalResume.links : [],
      education: Array.isArray(canonicalResume?.education) ? canonicalResume.education : [],
      projects: Array.isArray(canonicalResume?.projects) ? canonicalResume.projects : [],
      categorizedSkills: normalizedCategorizedSkills,
    }
    const runChecks = () => checkRewrite({
      canonicalResume,
      bullets,
      summary: cleanRewrittenSummary,
      originalSummary: origSummaryText,
      verifiedYoe,
      brief,
      outputSections,
      existingSkills: rawSkillsList,
    })
    const fixRound = async (issues, label) => {
      if (!Array.isArray(issues) || issues.length === 0) return { label, attempted: false }
      try {
        const fixRes = await callModel({
          purpose: 'full_resume_rewrite',
          messages: buildFixRetryMessages({
            bullets, issues, summary: cleanRewrittenSummary,
            originalSummary: origSummaryText, brief, targetRole, verifiedYoe,
          }),
          preferredProvider: 'openrouter',
          excludeProvider: 'groq',
          responseFormat: 'json_object',
          reasoning: { effort: 'low' },
          temperature: 0.2,
          maxTokens: 6000,
          signal,
        })
        const fixRaw = String(fixRes?.text || '').replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/i, '').trim()
        let fixParsed = null
        try { fixParsed = JSON.parse(fixRaw) } catch { fixParsed = ResumeAgentValidator.cleanAndParse(fixRaw) }
        if (!fixParsed || typeof fixParsed !== 'object') {
          return { label, attempted: true, applied: 0, error: 'fix_output_unusable' }
        }
        let applied = 0
        if (typeof fixParsed.fixedSummary === 'string' && fixParsed.fixedSummary.trim()) {
          cleanRewrittenSummary = cleanBrackets(fixParsed.fixedSummary)
          applied += 1
        }
        for (const rb of Array.isArray(fixParsed.bullets) ? fixParsed.bullets : []) {
          const idx = bullets.findIndex((x) => x.bulletId === rb.bulletId)
          if (idx < 0) continue
          const normalized = normalizeBulletEntry({
            ...rb,
            isNewAdded: bullets[idx].isNewAdded,
            section: bullets[idx].section,
            company: bullets[idx].company,
          })
          if (!normalized.rewritten) continue
          const { _needsRetry, ...clean } = normalized
          bullets[idx] = clean
          applied += 1
        }
        return { label, attempted: true, applied }
      } catch (fixErr) {
        console.warn(`[FullResumeRewrite] Fix round (${label}) failed:`, fixErr?.message || fixErr)
        return { label, attempted: true, applied: 0, error: String(fixErr?.message || fixErr) }
      }
    }

    const retries = []
    let checks = runChecks()
    if (checks.errors.length > 0) {
      retries.push(await fixRound(checks.errors, 'code_checks'))
      checks = runChecks()
    }
    const critic = await runRewriteCritic({
      llmGenerate: generate,
      summary: cleanRewrittenSummary,
      originalSummary: origSummaryText,
      bullets,
      brief,
      codeReviewIssues: checks.reviews,
      targetRole,
      verifiedYoe,
      model,
      timeoutMs: criticTimeoutMs,
      signal,
    })
    if (critic.status === 'issues_found' && critic.issues.length > 0) {
      retries.push(await fixRound(critic.issues, 'critic'))
      checks = runChecks()
    }
    const adminFlags = buildAdminFlags(bullets)
    const qualityGate = {
      codeChecks: { passed: checks.passed, errors: checks.errors, reviews: checks.reviews },
      critic: {
        status: critic.status,
        degraded: Boolean(critic.degraded),
        reason: critic.reason || null,
        issues: critic.issues || [],
        model: critic.model || model,
        // After a critic fix round the critic is not re-run (bounded calls);
        // remaining code-check errors below are the post-fix truth.
        fixAttempted: retries.some((r) => r.label === 'critic' && r.attempted),
      },
      retries,
      remainingIssues: checks.issues,
      adminFlags,
      // Critic issues that no fix round applied (e.g. unknown bulletId)
      // still need admin eyes even when code checks pass.
      needsAdminReview: adminFlags.length > 0 || checks.errors.length > 0 || Boolean(critic.degraded) ||
        (critic.status === 'issues_found' && !retries.some((r) => r.label === 'critic' && r.applied > 0)),
    }
    console.log(`[FullResumeRewrite] qualityGate codeErrors=${checks.errors.length} reviews=${checks.reviews.length} critic=${critic.status}${critic.degraded ? ` (${critic.reason})` : ''} adminFlags=${adminFlags.length}`)


    return {
      provider: res?.provider || 'openrouter',
      model: res?.actualModel || model,
      tokens: res?.tokens || null,
      rewrittenSummary: cleanRewrittenSummary,
      inferredSpecialization,
      industryVertical,
      secondarySpecializations,
      specializationEvidence: groundedEvidence,
      categorizedSkills: normalizedCategorizedSkills,
      humanRecruiterDiagnosis: enrichDiagnosisWithWorkAuth(humanRecruiterDiagnosis, workAuthorization || canonicalResume?.workAuthorization || canonicalResume?.candidate?.workAuthorization || null),
      dynamicWhatToTrim: buildDynamicWhatToTrim(canonicalResume, bullets),
      certifications: Array.isArray(canonicalResume?.certifications) ? canonicalResume.certifications : [],
      achievements: Array.isArray(canonicalResume?.achievements) ? canonicalResume.achievements : [],
      languages: Array.isArray(canonicalResume?.languages) ? canonicalResume.languages : [],
      links: Array.isArray(canonicalResume?.links) ? canonicalResume.links : [],
      bullets,
      qualityGate,
      adminFlags,
    }
  } catch (err) {
    console.error('[FullResumeRewrite] LLM rewrite pass failed:', err?.message || err, {
      statusCode: err?.statusCode,
      provider: err?.provider,
      model,
    })
    return null
  }
}

const WEAK_BULLET_OPENERS = new Set([
  'worked', 'helped', 'assisted', 'added', 'reviewed', 'did', 'made', 'handled',
  'responsible', 'tasked', 'participated', 'involved', 'supported', 'used', 'utilized',
])

export function scoreAndRankBulletRewrites(bullets = []) {
  if (!Array.isArray(bullets) || bullets.length === 0) return []
  const scored = bullets.map((b, idx) => {
    const orig = String(b?.original || b?.originalText || '').trim()
    const rw = String(b?.rewrittenText || b?.rewritten || b?.readyToUseRewrite || '').trim()
    const addedKeywords = Array.isArray(b?.addedKeywords) ? b.addedKeywords.filter(Boolean) : []
    const addedMetrics = Array.isArray(b?.addedMetrics) ? b.addedMetrics.filter(Boolean) : []
    const origOpener = (orig.match(/^([A-Za-z]+)\b/) || [])[1]?.toLowerCase() || ''
    const rwOpener = (rw.match(/^([A-Za-z]+)\b/) || [])[1]?.toLowerCase() || ''
    const upgradedWeakOpener = Boolean(WEAK_BULLET_OPENERS.has(origOpener) && rwOpener && rwOpener !== origOpener)
    const tenseChanged = Boolean(
      origOpener &&
      rwOpener &&
      origOpener !== rwOpener &&
      (origOpener.slice(0, 4) === rwOpener.slice(0, 4) ||
        (origOpener === 'built' && rwOpener === 'build') ||
        (origOpener === 'build' && rwOpener === 'built') ||
        (origOpener === 'led' && rwOpener === 'lead') ||
        (origOpener === 'lead' && rwOpener === 'led'))
    )
    const isCosmeticOnly = Boolean(
      !b?.isNewAdded &&
      addedKeywords.length === 0 &&
      addedMetrics.length === 0 &&
      !upgradedWeakOpener &&
      !tenseChanged
    )
    const upgradeScore =
      (b?.isNewAdded ? 100 : 0) +
      Math.min(3, addedKeywords.length) * 40 +
      Math.min(2, addedMetrics.length) * 35 +
      (upgradedWeakOpener ? 25 : 0) +
      (tenseChanged ? 15 : 0) -
      (isCosmeticOnly ? 100 : 0)

    return { bullet: { ...b, isCosmeticOnly }, idx, upgradeScore }
  })

  scored.sort((a, b) => b.upgradeScore - a.upgradeScore || a.idx - b.idx)
  return scored.map((s) => s.bullet)
}

export function buildDynamicHeadlineBridge(targetRole = '', primaryTitle = '', topCompetencies = []) {
  const cleanTarget = String(targetRole || '').trim()
  const cleanPrimary = String(primaryTitle || '').trim()
  const stop = new Set(['and', 'the', 'for', 'with', 'of', 'in', 'to', 'senior', 'junior', 'lead', 'staff', 'principal', 'associate', 'consultant', 'specialist'])
  const tokenize = (s) => s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !stop.has(w))

  let titlePart = cleanTarget || cleanPrimary
  if (cleanTarget && cleanPrimary) {
    const tTokens = tokenize(cleanTarget)
    const pLow = cleanPrimary.toLowerCase()
    const overlap = tTokens.length > 0 ? tTokens.filter((t) => pLow.includes(t)).length / tTokens.length : 1
    if (overlap < 0.6) {
      titlePart = `${cleanTarget} | ${cleanPrimary}`
    }
  }
  const comps = Array.isArray(topCompetencies) ? topCompetencies.filter(Boolean).slice(0, 3).join(' / ') : ''
  if (titlePart && comps) return `${titlePart} — ${comps}`
  return titlePart || comps || ''
}

function buildDynamicWhatToTrim(canonicalResume = {}, bullets = []) {
  const yoe = Number(canonicalResume?.totalExperienceYears ?? canonicalResume?.candidate?.totalExperienceYears ?? 0)
  const projs = Array.isArray(canonicalResume?.projects) ? canonicalResume.projects : []
  if (yoe >= 5 && (projs.length > 0 || (Array.isArray(bullets) && bullets.length >= 25))) {
    return ['Keep academic or portfolio projects to 1–2 lines so your recent enterprise impact owns Page 1.']
  }
  return []
}

function enrichDiagnosisWithWorkAuth(diagnosis = [], workAuth = null) {
  const list = Array.isArray(diagnosis) ? [...diagnosis] : []
  const authStr = String(workAuth || '').trim()
  if (!authStr || !/\b(f-?1|opt|stem\s*opt|cpt|h-?1b|sponsorship|visa)\b/i.test(authStr)) {
    return list
  }
  const alreadyHasAuth = list.some((d) => /\b(opt|cpt|h-?1b|sponsorship|e-?verify|visa)\b/i.test(`${d?.area || ''} ${d?.finding || ''} ${d?.exactFix || ''}`))
  if (!alreadyHasAuth) {
    const isStemOpt = /stem\s*opt/i.test(authStr)
    const script = isStemOpt
      ? "State upfront: 'Currently authorized under STEM OPT (up to 3 years without immediate sponsorship); will require future H-1B sponsorship' and prioritize E-Verify employers."
      : `State upfront: 'Currently authorized under ${authStr} without immediate sponsorship barriers' and prioritize E-Verify / visa-friendly employers.`
    list.push({
      severity: 'medium',
      area: 'Work Authorization Positioning',
      finding: `Work authorization (${authStr}) should be framed proactively on recruiter screening calls.`,
      whyRecruitersCare: 'Recruiters screen out candidates early when visa timeline and immediate sponsorship needs are ambiguous.',
      exactFix: script,
    })
  }
  return list
}

export function computeDateVerifiedYoe(experiences = []) {
  const MS_PER_YEAR = 1000 * 60 * 60 * 24 * 365.25
  const mergeAndYears = (intervals) => {
    if (!intervals.length) return 0
    const sorted = [...intervals].sort((a, b) => a.startMs - b.startMs)
    const merged = [sorted[0]]
    for (let i = 1; i < sorted.length; i++) {
      const prev = merged[merged.length - 1]
      const cur = sorted[i]
      if (cur.startMs <= prev.endMs) {
        prev.endMs = Math.max(prev.endMs, cur.endMs)
      } else {
        merged.push({ ...cur })
      }
    }
    const totalMs = merged.reduce((sum, iv) => sum + Math.max(0, iv.endMs - iv.startMs), 0)
    return Number((totalMs / MS_PER_YEAR).toFixed(1))
  }

  const ftIntervals = []
  const allIntervals = []
  for (const exp of Array.isArray(experiences) ? experiences : []) {
    const dates = exp?.dates || `${exp?.startDate || ''} - ${exp?.endDate || (exp?.isCurrent ? 'Present' : '')}`.trim()
    const { startMs, endMs } = parseDateRangeMs(dates, exp?.startDate, exp?.endDate || (exp?.isCurrent ? 'Present' : ''))
    if (!startMs || !endMs || endMs <= startMs) continue
    allIntervals.push({ startMs, endMs })
    const roleLabel = `${exp?.role || exp?.title || ''} ${dates}`
    if (!/\b(intern|internship|co-?op)\b/i.test(roleLabel)) {
      ftIntervals.push({ startMs, endMs })
    }
  }
  return {
    fullTimeYears: mergeAndYears(ftIntervals),
    totalYears: mergeAndYears(allIntervals),
  }
}

export default {
  buildFullResumeRewritePrompt,
  runFullResumeRewritePass,
  extractAddedMetrics,
  extractAddedKeywords,
  scoreAndRankBulletRewrites,
  buildDynamicHeadlineBridge,
  computeDateVerifiedYoe,
}
