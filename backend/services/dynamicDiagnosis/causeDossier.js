/**
 * Cause Dossier — structured, PII-redacted evidence bundle for the dynamic
 * diagnosis (DIRECT).
 *
 * Pure module: no I/O; only import is the leaf density predicate. Everything
 * the diagnosis LLM is allowed to cite lives here, with stable evidence ids
 * (E1, E2, ...) so the judge can verify every claim against the dossier.
 *
 * Rules:
 *  - Name / email / phone / profile URLs are stripped before anything
 *    leaves this module. Free text is scrubbed for emails, phone numbers
 *    and URLs, and the candidate's own name is replaced when known.
 *  - Missing data is explicit ({ dataAvailable: false, reason }) — the LLM
 *    is told what does NOT exist so it cannot invent findings for it
 *    (most importantly: no LinkedIn URL => no LinkedIn findings, ever).
 *  - The deterministic phase detection is included as a SIGNAL, labelled
 *    as such. It is not the verdict.
 */

import { computeDensityFromTexts } from '../../agents/resume/bulletEngine/metricNumber.js'

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g
// Obfuscated emails: name [at] gmail [dot] com / name(at)gmail.com
const OBFUSCATED_EMAIL_RE =
  /[A-Za-z0-9._%+-]+\s*(?:\[at\]|\(at\))\s*[A-Za-z0-9.-]+(?:\s*(?:\[dot\]|\(dot\)|\.)\s*[A-Za-z]{2,})+/gi
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s)]+/gi
const LINKEDIN_RE = /\blinkedin\.com\/[^\s)]+/gi
const DOMAIN_PATH_RE = /\b[a-z0-9-]+\.(?:com|io|dev|me|in|co|net|org|ai)\/[^\s)]+/gi
// Bare domains (acme.com, jose.dev) and github usernames (github: jose-dev,
// @jose-dev on github). Common tech tokens that look like domains but are
// skills (node.js, react.js) are preserved.
const BARE_DOMAIN_RE = /\b[a-z0-9][a-z0-9-]*\.(?:com|io|dev|me|in|co|net|org|ai|app|site|xyz)\b/gi
const TECH_DOMAIN_ALLOWLIST = new Set(['node.js', 'react.js', 'next.js', 'vue.js', 'express.js', 'angular.js'])
const GITHUB_USER_RE = /\bgithub\s*(?:\.com\/|[:@]\s*)([a-z0-9][a-z0-9-]{1,38})\b/gi
// Phone-like sequences: 7+ digits with separators / country code.
const PHONE_RE = /(?:\+?\d[\s().-]?){7,}\d/g

function escapeRe(t) {
  return String(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// Accent-folded variant pattern: José must also match Jose and vice versa.
function accentVariantPattern(word) {
  const folded = String(word).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  const groups = { a: '[aàáâãäå]', e: '[eèéêë]', i: '[iìíîï]', o: '[oòóôõö]', u: '[uùúûü]', n: '[nñ]', c: '[cç]', y: '[yÿ]' }
  return [...folded].map((ch) => groups[ch.toLowerCase()] || escapeRe(ch)).join('')
}

function redactKnownTerm(out, term, replacement) {
  const t = String(term || '').trim()
  if (t.length < 2) return out
  // Full term, hyphen/space variants (Mary-Jane == Mary Jane == MaryJane
  // parts are handled by the caller splitting on hyphens too).
  const variants = new Set([t, t.replace(/-/g, ' '), t.replace(/\s+/g, '-')])
  for (const v of variants) {
    out = out.replace(new RegExp(escapeRe(v), 'gi'), replacement)
    const accent = accentVariantPattern(v)
    if (accent !== escapeRe(v)) out = out.replace(new RegExp(accent, 'gi'), replacement)
  }
  return out
}

/**
 * Redact PII from free text. `known` is either the candidate name string
 * or { names: [...], companies: [...] } — every known name/company is
 * replaced, including hyphen and accent variants. Short name parts
 * (Jo, Al) redact case-sensitively so common lowercase words survive.
 */
import { computeDateFacts } from '../../utils/todayDate.js'

export function redactPiiText(text, known = '') {
  // Round57: array text/names String() se asal PII-text ban jaata tha,
  // names string char-char ghumta tha — sirf asal string/list.
  if (typeof text !== 'string') return ''
  let out = text
  out = out.replace(EMAIL_RE, '[email redacted]')
  out = out.replace(OBFUSCATED_EMAIL_RE, '[email redacted]')
  out = out.replace(LINKEDIN_RE, '[profile url redacted]')
  out = out.replace(URL_RE, '[url redacted]')
  out = out.replace(DOMAIN_PATH_RE, '[url redacted]')
  out = out.replace(GITHUB_USER_RE, '[profile url redacted]')
  out = out.replace(BARE_DOMAIN_RE, (m) =>
    TECH_DOMAIN_ALLOWLIST.has(m.toLowerCase()) ? m : '[url redacted]'
  )
  out = out.replace(PHONE_RE, (m) => (m.replace(/\D/g, '').length >= 7 ? '[phone redacted]' : m))

  const names = typeof known === 'string' ? [known]
    : (Array.isArray(known?.names) ? known.names.filter((x) => typeof x === 'string') : [])
  const companies = typeof known === 'string' ? []
    : (Array.isArray(known?.companies) ? known.companies.filter((x) => typeof x === 'string') : [])
  const knownLocations = typeof known === 'string' ? new Set()
    : new Set(
        (Array.isArray(known?.locations) ? known.locations : [])
          .flatMap((l) => String(l || '').split(/[\s,/\-|]+/))
          .map((w) => w.trim().toLowerCase())
          .filter((w) => w.length >= 2)
      )
  const GENERIC_COMPANY_WORDS = new Set([
    'corp', 'corporation', 'inc', 'ltd', 'llc', 'technologies', 'technology',
    'solutions', 'systems', 'labs', 'group', 'company', 'software', 'services',
    'global', 'india', 'usa', 'private', 'limited', 'platforms', 'networks',
    // Major city/region tokens must NEVER be redacted to [company] when trailing an employer name
    'ahmedabad', 'pune', 'bengaluru', 'bangalore', 'mumbai', 'delhi', 'hyderabad',
    'chennai', 'kolkata', 'noida', 'gurgaon', 'gurugram', 'jaipur', 'surat', 'indore',
    'austin', 'dallas', 'houston', 'chicago', 'seattle', 'boston', 'atlanta', 'miami',
    'denver', 'phoenix', 'portland', 'london', 'toronto', 'vancouver', 'dubai', 'singapore',
    'remote', 'hybrid', 'onsite', 'gujarat', 'maharashtra', 'karnataka', 'texas', 'california',
  ])
  for (const company of companies) {
    out = redactKnownTerm(out, company, '[company]')
    for (const part of String(company).split(/[\s,()-]+/)) {
      const low = part.toLowerCase()
      if (part.length >= 3 && !GENERIC_COMPANY_WORDS.has(low) && !knownLocations.has(low)) {
        out = out.replace(
          new RegExp(`(?<![A-Za-zÀ-ÿ])${accentVariantPattern(part)}(?![A-Za-zÀ-ÿ])`, 'gi'),
          '[company]'
        )
      }
    }
  }
  for (const rawName of names) {
    const name = String(rawName || '').trim()
    if (name.length < 2) continue
    out = redactKnownTerm(out, name, '[candidate]')
    // Individual parts, splitting on spaces AND hyphens (Mary-Jane -> Mary, Jane).
    for (const part of name.split(/[\s-]+/)) {
      if (part.length >= 3) {
        // Lookarounds, not \b: accented letters are non-word chars in JS
        // regex, so \b after "José" never matches.
        out = out.replace(
          new RegExp(`(?<![A-Za-zÀ-ÿ])${accentVariantPattern(part)}(?![A-Za-zÀ-ÿ])`, 'gi'),
          '[candidate]'
        )
      } else if (part.length === 2) {
        // Short name parts (Jo, Al, Ed): case-sensitive so common
        // lowercase words survive. Lookarounds, not \b (same accent class as
        // the >=3 branch): a 2-char part can end non-word (Jó, O') and \b
        // would never redact it.
        out = out.replace(new RegExp(`(?<![A-Za-zÀ-ÿ0-9+#_])${escapeRe(part)}(?![A-Za-zÀ-ÿ0-9+#_])`, 'g'), '[candidate]')
      }
    }
  }
  return out.replace(/\s{2,}/g, ' ').trim()
}

function clip(text, max = 400) {
  const s = String(text || '').trim()
  if (s.length <= max) return s
  let cut = s.slice(0, max - 1)
  // Never leave a lone high surrogate (half an emoji) at the cut.
  const lastCode = cut.charCodeAt(cut.length - 1)
  if (lastCode >= 0xd800 && lastCode <= 0xdbff) cut = cut.slice(0, -1)
  return `${cut.trim()}…`
}

function toNumberOrNull(v) {
  if (v == null || v === '') return null
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v === 'object') {
    const raw = v.raw ?? v.value ?? v.rawAnswer
    return toNumberOrNull(raw)
  }
  // BAND answer ("151–300") is a range, NOT an exact count. Returning the
  // midpoint invented precision (critic 24 Dec: band -> "226 applications"
  // in the title). Exact value stays null; parseBand() carries the range.
  if (parseBand(v)) return null
  const m = String(v).match(/\d+(?:\.\d+)?/)
  return m ? Number(m[0]) : null
}

/** Band/range answer -> {min,max,label} or null. Label keeps the en-dash
 *  form the candidate picked so prose must quote the band, not a number. */
export function parseBand(v) {
  if (v == null || typeof v === 'number') return null
  const raw = typeof v === 'object' && !Array.isArray(v) ? (v.raw ?? v.value ?? v.rawAnswer ?? v.selected) : v
  // Round57: {raw:['151-300']} String() se asal band fake ban jaata tha.
  if (typeof raw !== 'string') return null
  const range = raw.match(/(\d+)\s*[–—-]\s*(\d+)/)
  if (range) {
    const min = Number(range[1]), max = Number(range[2])
    if (!(max > min)) return null
    return { min, max, label: `${min}–${max}` }
  }
  // Open-ended band id, e.g. "6000+" (more than 6000 applications).
  const open = raw.trim().match(/^(\d+)\s*\+$/)
  if (open) {
    const min = Number(open[1])
    return { min, max: null, label: `more than ${min}` }
  }
  return null
}

function stringList(v, max = 20, redactFn = null) {
  if (!Array.isArray(v)) return []
  return v
    .map((x) => (typeof x === 'string' ? x
      : (typeof x?.name === 'string' ? x.name
        : (typeof x?.skill === 'string' ? x.skill
          : (typeof x?.keyword === 'string' ? x.keyword : '')))))
    .map((x) => x.trim())
    .filter(Boolean)
    .map((x) => (redactFn ? redactFn(x, 80) : x.slice(0, 80)))
    .filter(Boolean)
    .slice(0, max)
}

function stringListOrNull(v, max = 20, redactFn = null) {
  // Preserve null-vs-empty: "analysis did not run" is not "zero found".
  if (!Array.isArray(v)) return null
  return stringList(v, max, redactFn)
}

const ANSWER_KEYS = [
  'opportunityType', 'targetRole', 'apps30d', 'appsWeek', 'applications90d',
  'targetedMatchPct', 'searchMethods', 'searchStyle', 'externalHelp',
  'outreach', 'referralsMonth', 'recruiterScreens', 'assessments',
  'aiInterviews', 'technicalRounds', 'finalRounds', 'offers', 'joiningStatus',
  'interviews', 'humanScreen', 'DropOffStage', 'biggestChallenge',
  'biggestProblem', 'alreadyTried', 'frustration', 'conflictFollowUp', 'helpNeed',
  'visa', 'sponsor', 'sponsorship', 'needsSponsorship', 'workAuthorization',
  'jobType', 'jobTypes', 'employmentType',
  'location', 'experience', 'profileStage', 'searchDuration', 'prepLevel',
  'SwitchReason',
]

/**
 * @param {Object} input
 * @param {Object} input.answers        - questionnaire answers (raw)
 * @param {string} input.targetRole
 * @param {Object|null} input.resumeAgent
 * @param {Object|null} input.linkedinAgent
 * @param {Object|null} input.keywordAlignment
 * @param {Object|null} input.funnelStages  - deriveFunnelFromAnswers output / report.funnel_stages
 * @param {Object|null} input.phaseSignal   - deterministic phase detection (signal only)
 * @param {Object|null} input.resumeJson    - canonical resume (counts only, no raw text)
 * @param {string} [input.candidateName]    - used ONLY to redact, never emitted
 */
export function buildCauseDossier(input = {}) {
  const {
    answers = {},
    targetRole = '',
    resumeAgent = null,
    linkedinAgent = null,
    keywordAlignment = null,
    funnelStages = null,
    phaseSignal = null,
    resumeJson = null,
    candidateName = '',
  } = input

  // Every name source feeds redaction (not just the first hit): the
  // questionnaire name, resume name and LinkedIn name can all differ in
  // spelling, and any of them leaking identifies the candidate.
  const knownNames = [
    candidateName,
    answers?.name,
    answers?.candidate_name,
    answers?.candidateName,
    answers?.fullName,
    answers?.full_name,
    resumeAgent?.candidateSnapshot?.name,
    resumeJson?.candidate?.name,
    resumeJson?.candidate_name,
    resumeJson?.candidateName,
    resumeJson?.name,
    linkedinAgent?.fullName,
    linkedinAgent?.name,
  ].filter((n) => typeof n === 'string' && n.trim().length >= 2)
  const experiencesForCompanies = Array.isArray(resumeJson?.experiences)
    ? resumeJson.experiences
    : Array.isArray(resumeJson?.experience)
      ? resumeJson.experience
      : []
  const knownCompanies = [
    resumeAgent?.candidateSnapshot?.presentCompany,
    resumeAgent?.candidateSnapshot?.currentCompany,
    ...experiencesForCompanies.map((e) => e?.company || e?.employer || e?.organization),
    ...(Array.isArray(linkedinAgent?.experiences)
      ? linkedinAgent.experiences.map((e) => e?.company || e?.companyName)
      : []),
  ].filter((c) => typeof c === 'string' && c.trim().length >= 3)
  const known = { names: knownNames, companies: knownCompanies }
  const redact = (t, max) => clip(redactPiiText(t, known), max)

  const evidence = []
  const addEvidence = (source, label, value) => {
    if (value == null || value === '' || (Array.isArray(value) && value.length === 0)) return null
    const id = `E${evidence.length + 1}`
    evidence.push({ id, source, label, value })
    return id
  }

  // ── Answers (whitelisted, PII keys never copied) ──────────────────────
  const safeAnswers = {}
  for (const key of ANSWER_KEYS) {
    const v = answers?.[key]
    if (v == null || v === '') continue
    safeAnswers[key] = Array.isArray(v)
      ? v.map((x) => redact(x, 120)).filter(Boolean)
      : typeof v === 'object'
        ? redact([v.note, v.comment, v.raw, v.value, v.rawAnswer, v.selected]
            .find((x) => typeof x === 'string' && x.trim()) || '', 500) || undefined
        : redact(v, 300)
    if (safeAnswers[key] === undefined) delete safeAnswers[key]
  }
  // Team7: the candidate's own comment (real field answers.frustration.note,
  // Deepanjan 23 Dec) — separate labelled evidence in the dossier, never dropped.
  const rawComment =
    (typeof answers?.frustration === 'object' ? answers.frustration?.note : null) ||
    (typeof answers?.biggestProblem === 'object' ? answers.biggestProblem?.note : null) ||
    answers?.candidateComment || answers?.comment || answers?.additionalComment || ''
  // RERATE2: custom/Other free-text must not drop, but it is NOT the
  // candidate's comment. Merging searchMethodsOther into
  // candidateComment fabricated a "You wrote: searchMethodsOther: ..."
  // quote for 5/100 users who gave no comment. Other free-text rides
  // its own labelled lane; only frustration/biggestProblem/comment
  // fields are the candidate comment.
  const otherFreeText = []
  for (const [k, v] of Object.entries(answers || {})) {
    if (!/(other|custom)/i.test(k) || /frustration/i.test(k)) continue
    const t = typeof v === 'string' ? v : (v?.note || v?.value || '')
    if (typeof t === 'string' && t.trim().length >= 3) {
      otherFreeText.push({ field: k, text: redact(t.trim(), 300) })
    }
  }
  const candidateComment = typeof rawComment === 'string' && rawComment.trim().length >= 3
    ? redact(rawComment.trim(), 500) : null
  const f90 = answers?.funnel90d && typeof answers.funnel90d === 'object' ? answers.funnel90d : {}

  // ── Funnel (numbers only; null = not reported, never defaulted) ───────
  const funnel = {
    applications90d: toNumberOrNull(funnelStages?.applications90d ?? f90.applications90d ?? answers?.applications90d),
    applications30d: toNumberOrNull(funnelStages?.applications30d ?? answers?.apps30d),
    recruiterScreens90d: toNumberOrNull(funnelStages?.recruiterScreens ?? answers?.recruiterScreens ?? f90.recruiterScreens),
    assessments90d: toNumberOrNull(funnelStages?.assessments ?? answers?.assessments ?? f90.assessments),
    aiInterviews90d: toNumberOrNull(funnelStages?.aiInterviews ?? answers?.aiInterviews ?? f90.aiInterviews),
    technicalRounds90d: toNumberOrNull(funnelStages?.technicalRounds ?? answers?.technicalRounds ?? f90.technicalRounds),
    finalRounds90d: toNumberOrNull(funnelStages?.finalRounds ?? answers?.finalRounds ?? f90.finalRounds),
    offers90d: toNumberOrNull(funnelStages?.offers ?? answers?.offers ?? f90.offers),
    easyApplyPct: toNumberOrNull(funnelStages?.easyApplyPct),
    outreachPerWeek: toNumberOrNull(answers?.outreach),
    referralsPerMonth: redact(answers?.referralsMonth || '', 60) || null,
    targetedMatchPct: redact(
      Array.isArray(answers?.targetedMatchPct) ? answers.targetedMatchPct.join(', ') : answers?.targetedMatchPct || '',
      80
    ) || null,
    searchMethods: stringList(
      Array.isArray(answers?.searchMethods) ? answers.searchMethods : answers?.searchMethods ? [answers.searchMethods] : [],
      10,
      redact
    ),
  }
  // Band answers stay bands (never an exact midpoint). Exact field is
  // null above; the range rides alongside so diagnosis quotes "151–300".
  funnel.bands = {}
  const bandSources = {
    // Frontend sends the band id separately (applications90dBand) with a
    // midpoint estimate in applications90d; the id is the range truth.
    applications90d: answers?.applications90dBand ?? f90.applications90dBand
      ?? funnelStages?.applications90d ?? f90.applications90d ?? answers?.applications90d,
    recruiterScreens90d: funnelStages?.recruiterScreens ?? answers?.recruiterScreens ?? f90.recruiterScreens,
    technicalRounds90d: funnelStages?.technicalRounds ?? answers?.technicalRounds ?? f90.technicalRounds,
    finalRounds90d: funnelStages?.finalRounds ?? answers?.finalRounds ?? f90.finalRounds,
    offers90d: funnelStages?.offers ?? answers?.offers ?? f90.offers,
  }
  for (const [key, raw] of Object.entries(bandSources)) {
    const band = parseBand(raw)
    if (band) funnel.bands[key] = band
  }
  // Funnel sanity gate (critic 24 Dec): inconsistent self-reported
  // numbers (594 apps / 594 screens, screens>apps) were silently
  // clamped and then diagnosed as fact ("proof gap" at 100% screen
  // rate). Record raw + issues BEFORE clamping; judge forces the
  // diagnosis to acknowledge the inconsistency instead of asserting
  // a cause from nonsense numbers.
  const rawFunnel = { ...funnel }
  const sanityIssues = []
  const stagePairs = [
    ['recruiterScreens90d', 'applications90d', 'recruiter screens exceed applications'],
    ['technicalRounds90d', 'recruiterScreens90d', 'technical rounds exceed recruiter screens'],
    ['finalRounds90d', 'technicalRounds90d', 'final rounds exceed technical rounds'],
    ['offers90d', 'finalRounds90d', 'offers exceed final rounds'],
  ]
  for (const [later, earlier, label] of stagePairs) {
    if (rawFunnel[later] != null && rawFunnel[earlier] != null && rawFunnel[later] > rawFunnel[earlier]) {
      sanityIssues.push(`${label} (${rawFunnel[later]} > ${rawFunnel[earlier]})`)
    }
  }
  if (rawFunnel.applications90d >= 50 && rawFunnel.recruiterScreens90d === rawFunnel.applications90d) {
    sanityIssues.push(`every application reportedly reached a recruiter screen (${rawFunnel.recruiterScreens90d} of ${rawFunnel.applications90d}), which does not line up with a screening-stage leak`)
  }
  if (rawFunnel.applications90d != null && rawFunnel.applications90d > 6000) {
    sanityIssues.push(`application volume ${rawFunnel.applications90d} in 90 days is implausibly high and likely a form error`)
  }
  funnel.sanity = {
    ok: sanityIssues.length === 0,
    issues: sanityIssues,
    raw: Object.fromEntries(['applications90d', 'recruiterScreens90d', 'technicalRounds90d', 'finalRounds90d', 'offers90d']
      .map((k) => [k, rawFunnel[k] ?? null])),
    note: sanityIssues.length
      ? 'Self-reported funnel numbers are inconsistent. Acknowledge that plainly, do not assert an exact stage leak from them, and keep confidence low.'
      : null,
  }
  // Offer-holder / healthy funnel is a fact the diagnosis must
  // acknowledge, never a "proof gap" (critic: offer holders 9/9 proof-gap).
  funnel.hasOffer = (funnel.offers90d ?? 0) >= 1
  // Validate/clamp: negatives become null (not reported), and a later
  // funnel stage can never exceed an earlier reported stage — otherwise
  // the LLM sees 200% conversion rates from inconsistent answers.
  for (const key of Object.keys(funnel)) {
    if (typeof funnel[key] === 'number' && funnel[key] < 0) funnel[key] = null
  }
  const stageOrder = [
    'applications90d', 'recruiterScreens90d', 'technicalRounds90d',
    'finalRounds90d', 'offers90d',
  ]
  let ceiling = null
  for (const key of stageOrder) {
    if (funnel[key] == null) continue
    if (ceiling != null && funnel[key] > ceiling) funnel[key] = ceiling
    ceiling = funnel[key]
  }
  if (funnel.easyApplyPct != null) {
    funnel.easyApplyPct = Math.max(0, Math.min(100, funnel.easyApplyPct))
  }
  const rates = {}
  const pct = (num, den) =>
    num != null && den != null && den > 0
      ? Math.max(0, Math.min(100, Math.round((num / den) * 1000) / 10))
      : null
  rates.appToScreenPct = pct(funnel.recruiterScreens90d, funnel.applications90d)
  rates.screenToTechPct = pct(funnel.technicalRounds90d, funnel.recruiterScreens90d)
  rates.techToFinalPct = pct(funnel.finalRounds90d, funnel.technicalRounds90d)
  rates.finalToOfferPct = pct(funnel.offers90d, funnel.finalRounds90d)
  funnel.rates = rates
  // Healthy = funnel demonstrably converting past screening. A screening
  // "proof gap" verdict on such a funnel contradicts the numbers.
  funnel.healthy = funnel.hasOffer ||
    ((rates.appToScreenPct ?? 0) >= 8 && (funnel.technicalRounds90d ?? 0) >= 1)

  addEvidence('funnel', 'Applications (90d)', funnel.applications90d)
  if (funnel.bands.applications90d) {
    addEvidence('funnel', 'Applications band (90d, range not exact count)',
      `${funnel.bands.applications90d.label} applications (band answer; exact count unknown, never state a single exact number)`)
  }
  if (!funnel.sanity.ok) {
    addEvidence('funnel', 'Funnel sanity warning', funnel.sanity.issues.join('; '))
  }
  if (funnel.hasOffer) {
    addEvidence('funnel', 'Offer already received', `${funnel.offers90d} offer(s) reported; acknowledge this before any gap claim`)
  }
  addEvidence('funnel', 'Recruiter screens (90d)', funnel.recruiterScreens90d)
  addEvidence('funnel', 'Assessments (90d)', funnel.assessments90d)
  addEvidence('funnel', 'Technical rounds (90d)', funnel.technicalRounds90d)
  addEvidence('funnel', 'Final rounds (90d)', funnel.finalRounds90d)
  addEvidence('funnel', 'Offers (90d)', funnel.offers90d)
  addEvidence('funnel', 'Application-to-screen rate %', rates.appToScreenPct)
  addEvidence('funnel', 'Screen-to-technical rate %', rates.screenToTechPct)
  addEvidence('funnel', 'Technical-to-final rate %', rates.techToFinalPct)
  addEvidence('funnel', 'Easy Apply share %', funnel.easyApplyPct)
  addEvidence('answers', 'Work authorization', safeAnswers.visa || safeAnswers.workAuthorization || null)
  addEvidence('answers', 'Sponsorship requirement', safeAnswers.sponsor ?? safeAnswers.sponsorship ?? safeAnswers.needsSponsorship ?? null)
  addEvidence('answers', 'Job type preference', safeAnswers.jobType ?? safeAnswers.jobTypes ?? safeAnswers.employmentType ?? null)
  addEvidence('answers', 'Target role', redact(targetRole || safeAnswers.targetRole || '', 120) || null)
  addEvidence('answers', 'Experience (self-reported)', safeAnswers.experience || null)
  addEvidence('answers', 'Biggest challenge (self-reported)', safeAnswers.biggestChallenge || safeAnswers.frustration || null)
  const candidateCommentEvidenceId = addEvidence('answers', "Candidate's own comment (must be addressed in the diagnosis)", candidateComment)
  for (const o of otherFreeText) {
    addEvidence('answers', `Other free-text answer (${o.field}, not the candidate comment)`, o.text)
  }
  addEvidence('answers', 'Where they say they drop off', safeAnswers.DropOffStage || null)
  // Point 11: 1 skip-able follow-up asked on a conflict; if an answer
  // came, labelled evidence (skip = nothing, no penalty).
  addEvidence('answers', 'Conflict follow-up clarification (candidate clarified contradictory answers)',
    typeof safeAnswers.conflictFollowUp === 'string' && safeAnswers.conflictFollowUp.trim()
      ? safeAnswers.conflictFollowUp.trim() : null)
  addEvidence('answers', 'Already tried', Array.isArray(safeAnswers.alreadyTried) ? safeAnswers.alreadyTried.join('; ') : safeAnswers.alreadyTried || null)
  addEvidence('answers', 'Search methods', funnel.searchMethods.length ? funnel.searchMethods.join(', ') : null)
  addEvidence('answers', 'External help / consultancy', safeAnswers.externalHelp || null)
  addEvidence('answers', 'Targeted application match', funnel.targetedMatchPct)
  addEvidence('answers', 'Outreach per week', funnel.outreachPerWeek)
  addEvidence('answers', 'Referrals per month', funnel.referralsPerMonth)

  // ── Resume agent findings (summaries only, no raw resume text) ────────
  const ka = keywordAlignment || resumeAgent?.keywordAlignment || resumeAgent?.dashboard?.keywordAlignment || null
  const resumeScore = resumeAgent?.dashboard?.score ?? resumeAgent?.score
  const resume = {
    // Lane C 28 Dec (verify7): keywordAlignment is passed separately and is
    // real resume evidence even when synthReport.resume_agent is absent.
    // Requiring resumeAgent here made dataAvailable=false while the same
    // dossier shipped proven/missing-skill evidence (E20-E22), so the judge
    // rejected the model for citing evidence we gave it. Agent SCORE
    // availability is a separate fact (agentScoreAvailable).
    dataAvailable: Boolean(ka || typeof resumeScore === 'number' || (resumeAgent?.issues || []).length > 0),
    agentScoreAvailable: typeof resumeScore === 'number',
    score: typeof resumeScore === 'number' ? resumeScore : null,
    targetRole: redact(resumeAgent?.candidateSnapshot?.targetRole || '', 120) || null,
    experienceLevel: redact(resumeAgent?.candidateSnapshot?.experienceLevel || '', 80) || null,
    coreSkills: stringList(resumeAgent?.candidateSnapshot?.coreSkills, 20, redact),
    issues: (Array.isArray(resumeAgent?.issues) ? resumeAgent.issues : [])
      .slice(0, 8)
      .map((i) => ({
        title: redact(i?.title || '', 160),
        severity: redact(String(i?.severity || '').toLowerCase(), 40) || null,
        category: redact(i?.category || '', 80) || null,
        whyItMatters: redact(i?.whyItMatters || i?.diagnosis || '', 300),
      }))
      .filter((i) => i.title),
    keywordAlignment: ka
      ? {
          provenInExperience: stringListOrNull(ka.matchedInExperience || ka.evidencedInWork, 25, redact),
          // Empty missing list (empty bucket) ko ranked objects se
          // mat bharo — woh missing proof nahi, pending market hai.
          missingFromResume: stringListOrNull(
            Array.isArray(ka.missingFromResume) ? ka.missingFromResume : ka.missingMarketSkillsRanked, 25, redact),
          skillsOnlyUnverified: stringListOrNull(ka.skillsOnlyUnverified, 25, redact),
          marketMatchPct: typeof ka.marketMatchPct === 'number' ? ka.marketMatchPct
            : (typeof ka.matchPercent === 'number' ? ka.matchPercent
              : (typeof ka.matchRate === 'number' ? ka.matchRate : null)),
          marketDataPending: ka.marketDataPending === true || ka.marketDataState === 'empty_bucket',
          jdSampleSize: typeof ka.jdSampleSize === 'number' ? ka.jdSampleSize
            : (typeof ka.sampleSize === 'number' ? ka.sampleSize : null),
        }
      : null,
  }
  if (!resume.dataAvailable) resume.reason = 'resume_evidence_unavailable'
  else if (!resume.agentScoreAvailable) {
    resume.scoreNote = 'Resume agent score unavailable; the keyword-alignment evidence below is real and may be cited. Do not claim a resume score.'
  }
  addEvidence('resume', 'Resume agent score (0-100)', resume.score)
  addEvidence('resume', 'Skills proven in experience', resume.keywordAlignment?.provenInExperience?.join(', ') || null)
  addEvidence('resume', 'Market skills missing from resume', resume.keywordAlignment?.missingFromResume?.join(', ') || null)
  addEvidence('resume', 'Skills listed but not proven in bullets', resume.keywordAlignment?.skillsOnlyUnverified?.join(', ') || null)
  for (const issue of resume.issues.slice(0, 5)) {
    addEvidence('resume', `Resume issue: ${issue.title}`, issue.whyItMatters || issue.title)
  }

  // Bullet quantification counts from canonical resume (counts, not text).
  const experiences = Array.isArray(resumeJson?.experiences)
    ? resumeJson.experiences
    : Array.isArray(resumeJson?.experience)
      ? resumeJson.experience
      : []
  const pastTitles = []
  const bulletTexts = []
  // Verify11: denominator exp + projects, one predicate. Dossier
  // reads the original resume, so this is labelled original density;
  // shipped density is canonicalNumbers at assembly.
  const sections = [...experiences.slice(0, 8),
    ...(Array.isArray(resumeJson?.projects) ? resumeJson.projects : [])]
  for (const exp of sections) {
    const title = redact(exp?.title || exp?.role || exp?.position || '', 100)
    if (title) pastTitles.push(title)
    const bullets = exp?.bullets || exp?.bulletPoints || exp?.highlights || []
    if (Array.isArray(bullets)) {
      for (const b of bullets) {
        const txt = typeof b === 'string' ? b : b?.text || b?.bullet || ''
        if (String(txt).trim()) bulletTexts.push(String(txt))
      }
    }
  }
  const originalDensity = computeDensityFromTexts(bulletTexts)
  const totalBullets = originalDensity.total
  const quantifiedBullets = originalDensity.quantified
  // Code-counted date calculation in the dossier (26 Dec 2026): the diagnosis LLM
  // must not count gap/years itself; it gets the exact number with today's date.
  resume.dateFacts = computeDateFacts(experiences)
  if (resume.dateFacts.exercised) {
    addEvidence('resume', 'Experience years (code-computed)',
      `${resume.dateFacts.totalYears} years (${resume.dateFacts.totalMonths} months, overlaps merged); gaps: ${
        resume.dateFacts.gaps.length
          ? resume.dateFacts.gaps.map((g) => `${g.from} to ${g.to} (${g.months} months)`).join('; ')
          : 'none'}; today is ${resume.dateFacts.today.long}`)
  }
  resume.bullets = totalBullets > 0 ? { total: totalBullets, quantified: quantifiedBullets, unquantified: originalDensity.unquantified, quantifiedPct: originalDensity.quantifiedPct, source: 'original_bullets_pre_rewrite' } : null
  resume.pastTitles = pastTitles.slice(0, 6)
  addEvidence('resume', 'Past job titles', resume.pastTitles.join(' | ') || null)
  addEvidence(
    'resume',
    'Quantified bullets',
    resume.bullets ? `${resume.bullets.quantified} of ${resume.bullets.total}` : null
  )

  // ── LinkedIn (explicit unavailable state — never invented) ────────────
  const linkedinAvailable =
    linkedinAgent?.dataAvailable === true &&
    linkedinAgent?.inferredFromResume !== true &&
    typeof linkedinAgent?.score === 'number'
  const linkedin = linkedinAvailable
    ? {
        dataAvailable: true,
        score: linkedinAgent.score,
        headline: redact(linkedinAgent.headline || linkedinAgent.optimizations?.currentHeadline || '', 200) || null,
        issues: (Array.isArray(linkedinAgent.issues) ? linkedinAgent.issues : [])
          .slice(0, 6)
          .map((i) => ({
            title: redact(i?.title || '', 160),
            severity: redact(String(i?.severity || '').toLowerCase(), 40) || null,
            detail: redact(i?.detail || i?.diagnosis || i?.whyItMatters || '', 300),
          }))
          .filter((i) => i.title),
        // null = cross-check did not run; [] = ran, none found. Distinct.
        discrepancies: Array.isArray(linkedinAgent.discrepancies)
          ? linkedinAgent.discrepancies
              .slice(0, 6)
              .map((d) => ({
                title: redact(d?.title || d?.type || '', 160),
                severity: redact(String(d?.severity || '').toLowerCase(), 40) || null,
                detail: redact(d?.detail || '', 300),
              }))
              .filter((d) => d.title)
          : null,
        consistencyTier: redact(
          typeof linkedinAgent.consistencyTier === 'string' ? linkedinAgent.consistencyTier : '',
          80
        ) || null,
      }
    : {
        dataAvailable: false,
        reason: linkedinAgent?.inferredFromResume === true
          ? 'inferred_from_resume'
          : linkedinAgent?.reason === 'scrape_failed' ? 'scrape_failed' : 'not_provided',
        note: 'No LinkedIn data exists for this candidate. Do not make any LinkedIn finding, score or consistency claim.',
      }
  if (linkedinAvailable) {
    addEvidence('linkedin', 'LinkedIn agent score (0-100)', linkedin.score)
    addEvidence('linkedin', 'LinkedIn headline', linkedin.headline)
    for (const issue of linkedin.issues.slice(0, 4)) {
      addEvidence('linkedin', `LinkedIn issue: ${issue.title}`, issue.detail || issue.title)
    }
    for (const d of linkedin.discrepancies.slice(0, 4)) {
      addEvidence('linkedin', `Resume/LinkedIn discrepancy: ${d.title}`, d.detail || d.title)
    }
  }

  // ── Deterministic phase = signal, not verdict ─────────────────────────
  const phase = phaseSignal
    ? {
        signalOnly: true,
        id: phaseSignal.id ?? phaseSignal.phaseNumber ?? null,
        name: redact(phaseSignal.name || phaseSignal.phaseName || '', 120) || null,
        title: redact(phaseSignal.title || '', 160) || null,
        confidence: redact(phaseSignal.confidence || '', 40) || null,
        note: 'Deterministic funnel-threshold signal. It can be wrong when sample sizes are small or the real cause sits earlier/later. Treat as one input, not the answer.',
      }
    : null
  if (phase?.name) addEvidence('phaseSignal', 'Deterministic phase signal', `${phase.name}${phase.title ? ` — ${phase.title}` : ''}`)

  const dataGaps = []
  if (!linkedin.dataAvailable) dataGaps.push(`LinkedIn: ${linkedin.reason}`)
  if (!resume.dataAvailable) dataGaps.push('Resume evidence unavailable')
  else if (!resume.agentScoreAvailable) dataGaps.push('Resume agent score unavailable (keyword evidence available)')
  if (funnel.bands.applications90d) dataGaps.push(`Exact application count unknown (band ${funnel.bands.applications90d.label} only)`)
  else if (funnel.applications90d == null) dataGaps.push('Application volume not reported')
  if (!funnel.sanity.ok) dataGaps.push(`Funnel numbers inconsistent: ${funnel.sanity.issues.join('; ')}`)
  if (funnel.recruiterScreens90d == null) dataGaps.push('Recruiter screen count not reported')
  if (!safeAnswers.biggestChallenge && !safeAnswers.frustration) dataGaps.push('No self-reported challenge text')
  if (!candidateComment) dataGaps.push('No candidate comment provided')
  if (!targetRole && !safeAnswers.targetRole) dataGaps.push('Target role not reported')

  return {
    version: 'cause-dossier-v2-direct',
    candidateComment,
    candidateCommentEvidenceId,
    otherFreeText,
    targetRole: redact(targetRole || safeAnswers.targetRole || '', 120) || null,
    answers: safeAnswers,
    funnel,
    resume,
    linkedin,
    phaseSignal: phase,
    dataGaps,
    evidence,
  }
}

/** All numbers that appear anywhere in the dossier (for judge grounding). */
export function dossierNumbers(dossier) {
  const nums = new Set()
  const walk = (v) => {
    if (typeof v === 'number' && Number.isFinite(v)) {
      nums.add(String(Math.round(v)))
      nums.add(String(v))
    } else if (typeof v === 'string') {
      for (const m of v.matchAll(/\d+(?:\.\d+)?/g)) nums.add(m[0])
    } else if (Array.isArray(v)) {
      v.forEach(walk)
    } else if (v && typeof v === 'object') {
      Object.values(v).forEach(walk)
    }
  }
  walk(dossier)
  return nums
}

const GENERIC_TOKENS = new Set([
  'data', 'analyst', 'engineer', 'engineering', 'developer', 'software',
  'senior', 'junior', 'lead', 'manager', 'product', 'business', 'full',
  'stack', 'backend', 'frontend', 'role', 'roles', 'application',
  'applications', 'applying', 'recruiter', 'recruiters', 'interview',
  'interviews', 'screening', 'screens', 'company', 'companies', 'job',
  'jobs', 'work', 'experience', 'years', 'team', 'candidate', 'profile',
  'resume', 'linkedin', 'search', 'target', 'position', 'professional',
])

/**
 * Candidate-specific tokens a non-generic diagnosis should touch.
 * Target-role words are EXCLUDED: naming the role ("data analyst") is
 * token-stuffing any generic text can do; specificity must come from
 * visa, missing skills, channels, past titles or the stated challenge.
 */
export function dossierSpecificTokens(dossier) {
  const tokens = new Set()
  const roleWords = new Set(
    String(dossier?.targetRole || '').toLowerCase().split(/[^a-z0-9+#.]+/).filter(Boolean)
  )
  // Visa/status tokens are short/hyphenated (h-1b, opt, cpt, gc, tn) and
  // were dropped by the length>=4 filter — Alekya live case 25 Dec: a
  // specific H-1B diagnosis scored only kubernetes+graphql = 2 touches
  // and was rejected as generic. Keep them, normalised to ASCII hyphen.
  const SHORT_SPECIFIC = new Set(['h-1b', 'h1b', 'opt', 'cpt', 'gc', 'tn', 'ead', 'f-1', 'stem'])
  // Short tech tokens the length>=4 filter dropped before diagnosisJudge:
  // a C++/C#/.NET candidate's most specific missing skill never counted
  // as a swap-test touch. (.net is length 4 but listed so a trailing
  // sentence dot, ".NET.", still normalises to it below.)
  const SHORT_TECH = new Set(['c++', 'c#', '.net'])
  const addWords = (text) => {
    const norm = String(text || '').toLowerCase().replace(/[‐-―]/g, '-')
    for (const w of norm.split(/[^a-z0-9+#.-]+/)) {
      // Strip sentence punctuation: "c++." / ".net." must reach the judge
      // as c++ / .net, or its escaped-token regex can never match prose.
      const t = w.replace(/^-+|-+$/g, '').replace(/\.+$/, '')
      if (!t || GENERIC_TOKENS.has(t) || roleWords.has(t)) continue
      if (t.length >= 4 || SHORT_SPECIFIC.has(t) || SHORT_TECH.has(t)) tokens.add(t)
    }
  }
  addWords(dossier?.answers?.visa)
  addWords(dossier?.answers?.biggestChallenge)
  addWords(dossier?.candidateComment)
  addWords(dossier?.answers?.DropOffStage)
  for (const s of dossier?.resume?.keywordAlignment?.provenInExperience || []) addWords(s)
  for (const s of dossier?.resume?.keywordAlignment?.missingFromResume || []) addWords(s)
  for (const s of dossier?.resume?.keywordAlignment?.skillsOnlyUnverified || []) addWords(s)
  for (const t of dossier?.resume?.pastTitles || []) addWords(t)
  for (const m of dossier?.funnel?.searchMethods || []) addWords(m)
  return tokens
}

export default { buildCauseDossier, redactPiiText, dossierNumbers, dossierSpecificTokens }
