/**
 * Default-allow disclosure + DOCX sense gate (22 Dec 2026).
 *
 * Aditya correction: "Why confirm on admin? By default we must do
 * these things." A sense-based woven skill and a
 * declared+flagged suggested metric go into the DOCX BY DEFAULT.
 * The admin confirm gate does not block; every added thing is disclosed
 * in the preparation document and the admin sees the defaultAllowed list
 * (X-Confirmation-Summary header), but it is not an obstacle.
 *
 * Only a senseless / hidden falsehood stops:
 *  (a) a woven skill with no anchor in the ORIGINAL bullet
 *      (anchorScore < 2 or blocked — the anchorScore.js leaf, the same
 *      sense check as weavePlanner) -> rewrite excluded (original render),
 *      skill stripped from every section, blockedSenseless disclosure.
 *  (b) an undeclared metric (a number in the rewrite, not declared in
 *      addedMetrics) -> strip; if the strip is not clean, exclude the bullet.
 *  (c) an isNewAdded invented-story bullet -> existing gate: not without
 *      admin confirm (this is separate from woven/suggested).
 *  (d) a section claim (summary/headline/skills/experience) with no
 *      original bullet anchor anywhere -> strip. A section metric that matches no
 *      declared bullet metric -> strip.
 *
 * The unlock concept is now a sense-check, not confirm: admin confirm
 * inputs (ids/skill names/confirm-all/records) do NOT open a senseless claim,
 * and a candidate/forged record unlocks nothing.
 * Two human-authorship exceptions, both disclosed: the admin's edited
 * bullet (their own words) and an admin-confirmed isNewAdded bullet
 * (verified story; an undeclared metric inside it still stops).
 *
 * Audit trail: a record is made for every default-allowed claim —
 * source='default_allow', confirmedBy='system_default' — unless the admin
 * has explicitly confirmed that same claim (then confirmedBy=
 * 'admin', source bullet_id/skill_name/confirm_all/edited_bullet).
 * Records persist (user.aiReport.confirmationRecords +
 * user.assessmentReport.resume_agent.confirmationRecords) but the gate
 * does not depend on records; sense is checked again every time,
 * so a forged/replayed record can never open a senseless claim.
 *
 * Critic hardening is kept: undeclared weave/metric detection
 * from rewrite-vs-original, section claims, zero trust on stored bullet flags,
 * empty/duplicate bulletId fail-closed, candidateKey binding
 * for records, record shape validation.
 */
import { stripSuggestedMetrics } from './docxGate.js'
import { cleanStripGarble } from '../utils/stripGarble.js'
import { skillSense, ANCHOR_SENSE_THRESHOLD } from '../agents/resume/bulletEngine/anchorScore.js'
import {
  classifyMetric, derivablePercents, multiplierClaims,
  RESULT_PERCENT_CAP, allocateResultPercentCap, declaredResultClaim,
  preservedResultClaimCount, resultClaimTokensIn, suggestedMetricPolicyViolations,
  metricBasisDisclosure,
} from '../agents/resume/bulletEngine/metricLadder.js'
import { foldUnicode, extractNumberTokens } from '../agents/resume/validation/rewriteGuards.js'
import { paddingIssuesFor } from '../agents/resume/bulletEngine/paddingGuard.js'
import {
  resolveShippedRewriteText, syncShippedRewriteAliases,
} from '../utils/emptyRewriteGuard.js'

export const CONFIRMATION_POLICY = 'default_allow_disclosed'
export { ANCHOR_SENSE_THRESHOLD, skillSense }

// ---------- normalization helpers ----------

// Round54: array/object/true String() se 'sql,python'/'[object object]'/
 // 'true' asal skill key ban jaata tha (proof lane) — sirf asal string.
const strOnly = (v) => (typeof v === 'string' ? v : '')
export const normalizeSkillKey = (s) => foldUnicode(strOnly(s))
  .trim().toLowerCase()
  .replace(/[-_/]+/g, ' ')
  .replace(/\s+/g, ' ')
  .replace(/[.\s]+$/, '')

// Skill-entry key: drop a trailing parenthetical qualifier
// ("Data Visualization (Advanced)") but keep the in-progress marker
// visible to callers — a marked in-progress skill is an honest label,
// not a claim of experience.
const skillEntryKey = (s) => normalizeSkillKey(
  strOnly(s).replace(/\s*\((?!(?:in[- ]?progress|planned|learning)\))[^)]*\)\s*$/i, '')
)
export const isMarkedInProgress = (s) =>
  /\((?:in[- ]?progress|planned|learning)\)\s*$/i.test(strOnly(s).trim())

const cleanId = (id) => {
  // Round54: ['b1']/{x:1} id String() se asal bulletId ban jaata tha.
  const raw = (typeof id === 'string' || typeof id === 'number') ? id
    : (id && typeof id.toHexString === 'function' ? id.toHexString() : '')
  const s = String(raw).trim()
  return (!s || /^(?:null|undefined)$/i.test(s)) ? '' : s
}
const asIdSet = (ids) => new Set(
  (Array.isArray(ids) ? ids : []).map(cleanId).filter(Boolean)
)
const bulletIdOf = (b) => cleanId(b?.bulletId)
// Verify6: proposedRewrite/improved missing here meant the DOCX
// gate judged (and could strip/exclude on) a stale alias while the
// woven clause shipped via another alias. Declared-aware one text.
const rewriteTextOf = (b) => resolveShippedRewriteText(b)
const originalTextOf = (b) => strOnly(
  b?.original || b?.originalBullet || b?.originalText || b?.sourceText || ''
)

export function missingKeywordSetOf(jdKeywords = []) {
  return new Set(
    (Array.isArray(jdKeywords) ? jdKeywords : [])
      .map((k) => normalizeSkillKey(typeof k === 'string' ? k
        : (k && typeof k === 'object' && !Array.isArray(k)
          ? strOnly(k.keyword || k.name || k.skill || '') : '')))
      .filter(Boolean)
  )
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Phrase match tolerant of space/hyphen/underscore variants
// ("data-visualization" is the same claim as "Data Visualization").
export function keywordInText(kw, text) {
  const k = normalizeSkillKey(kw)
  if (!k || typeof text !== 'string' || !text) return false
  const pat = k.split(' ').map(escapeRe).join('[\\s\\-_/]+')
  // Fold fullwidth/zero-width lookalikes: "ＨＩＰＡＡ" in a summary is
  // the same claim as HIPAA and must not be invisible (critic).
  return new RegExp(`(^|[^a-z0-9+#])${pat}(?=$|[^a-z0-9+#])`, 'i').test(foldUnicode(text))
}

/**
 * A skill mention is a claim only when it is not negated/learning
 * (critic D, 22 Dec 2026): "No SAP experience; learning Go" or
 * "SAP (In-Progress)" is not a claim — neither proof for the claimed lane,
 * nor a falsehood fit to strip. "Azure DevOps" alone is not a claim of Azure (cloud)
 * either.
 */
export function cleanSkillMention(kw, text) {
  const k = normalizeSkillKey(kw)
  if (!k || typeof text !== 'string' || !text) return false
  const pat = k.split(' ').map(escapeRe).join('[\\s\\-_/]+')
  const clean = foldUnicode(text)
  const occurrences = [...clean.matchAll(
    new RegExp(`(^|[^a-z0-9+#])(${pat})(?=$|[^a-z0-9+#])`, 'gi'))]
  return occurrences.some((m) => {
    const idx = m.index + m[1].length
    const before = clean.slice(Math.max(0, idx - 50), idx)
      .replace(/\bnot\s+(?:only|just)\b/gi, '')
    const after = clean.slice(idx + m[2].length, idx + m[2].length + 32)
    if (/\b(no|not|never|without|lack(?:s|ing)?|unfamiliar(?:\s+with)?|zero\s+(?:experience|exposure|knowledge)|learning|studying|aspiring|in[-\s]progress|planned|seeking\s+to\s+learn|want(?:s)?\s+to\s+learn|interested\s+in\s+learning)\b[^.;]{0,40}$/i.test(before)) return false
    if (/^\s*\((?:in[-\s]?progress|planned|learning)\)/i.test(after)) return false
    if (/^\s*[-–—:]?\s*(?:none|nil|in[-\s]progress|learning)\b/i.test(after)) return false
    if (k === 'azure' && /^\s+devops\b/i.test(after)) return false
    return true
  })
}

/** Remove every occurrence of a skill phrase from free text. */
export function stripSkillPhrase(text, skill) {
  const k = normalizeSkillKey(skill)
  if (typeof text !== 'string') return ''
  if (!k || !text) return text
  // Each letter may appear fullwidth, with zero-width joiners between
  // letters; strip those variants too, not just the ASCII spelling.
  const charPat = (ch) => {
    const esc = escapeRe(ch)
    const fw = /[a-z0-9]/i.test(ch)
      ? String.fromCharCode(ch.toUpperCase().charCodeAt(0) + 0xfee0) : ''
    return fw ? `[${esc}${fw}${fw.toLowerCase()}]` : esc
  }
  const pat = k.split(' ')
    .map((word) => [...word].map(charPat).join('[\\u200b-\\u200f\\ufeff]*'))
    .join('[\\s\\-_/]+')
  return cleanStripGarble(text
    .replace(new RegExp(`(^|[^a-z0-9+#])${pat}[-–—][a-z]{3,}(?=$|[^a-z0-9+#])`, 'gi'), '$1')
    .replace(new RegExp(`(^|[^a-z0-9+#])${pat}['’]s\\s+`, 'gi'), '$1')
    .replace(new RegExp(`(^|[^a-z0-9+#])${pat}(?=$|[^a-z0-9+#])`, 'gi'), '$1')
    .replace(/\s+([,.;:!?|/])/g, '$1')
    .replace(/([|/])\s*([|/])/g, '$1')
    .replace(/^\s*[|/]\s*/, '')
    .replace(/\s*[|/]\s*$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim())
}

// ---------- metric tokens ----------

const WORD_NUMBERS = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8,
  nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14,
  fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70,
  eighty: 80, ninety: 90, hundred: 100,
}
function wordNumberValue(phrase) {
  const parts = String(phrase || '').toLowerCase().split(/[-\s]+/).filter(Boolean)
  if (!parts.length || parts.some((p) => !(p in WORD_NUMBERS))) return null
  let total = 0
  for (const p of parts) {
    if (p === 'hundred') total = (total || 1) * 100
    else total += WORD_NUMBERS[p]
  }
  return total
}

const METRIC_TOKEN_RE = /(\$?\d[\d,.]*\s*(?:%|\+|percent\b|x\b|k\b|m\b))|(\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)(?:[-\s](?:one|two|three|four|five|six|seven|eight|nine))?\s*(?:%|percent\b))/gi

/** Metric-like tokens (%, +, x, k, m, percent, word-percent) in text. */
export function metricTokensIn(text) {
  return [...strOnly(text).matchAll(METRIC_TOKEN_RE)].map((m) => m[0].trim())
}

/** Canonical metric key: "25 percent" / "twenty-five percent" -> "25%". */
export function normalizeMetricKey(metric) {
  const raw = (typeof metric === 'string' || typeof metric === 'number'
    ? String(metric) : '').trim().toLowerCase()
  const wordPct = raw.match(/^([a-z][a-z\s-]*?)\s*(?:%|percent)$/)
  if (wordPct) {
    const v = wordNumberValue(wordPct[1])
    if (v !== null) return `${v}%`
  }
  return raw.replace(/\s+/g, '').replace(/percent$/, '%').replace(/,$/, '')
}

/**
 * Suggested metrics on one bullet: declared addedMetrics plus
 * metric-like tokens in the rewrite that the original bullet never
 * carried. (Gate authority for declared-vs-undeclared split is
 * metricLadder.classifyMetric; this stays for shape compat.)
 */
export function suggestedMetricsOf(bullet) {
  const declared = Array.isArray(bullet?.addedMetrics)
    ? bullet.addedMetrics.filter((m) => typeof m === 'string' || typeof m === 'number') : []
  const declaredKeys = new Set(declared.map(normalizeMetricKey))
  const originalKeys = new Set(metricTokensIn(originalTextOf(bullet)).map(normalizeMetricKey))
  const detected = metricTokensIn(rewriteTextOf(bullet))
    .filter((t) => !declaredKeys.has(normalizeMetricKey(t)) && !originalKeys.has(normalizeMetricKey(t)))
  return [...declared, ...detected]
}

// ---------- claim corpus ----------

const bulletTextsOf = (canonicalResume = {}) => [
  ...(Array.isArray(canonicalResume?.experiences) ? canonicalResume.experiences : []),
  ...(Array.isArray(canonicalResume?.experience) ? canonicalResume.experience : []),
  ...(Array.isArray(canonicalResume?.projects) ? canonicalResume.projects : []),
].flatMap((item) => (Array.isArray(item?.bullets) ? item.bullets : [])
  .map((b) => (typeof b === 'string' ? b : strOnly(b?.text))))

/**
 * Corpus for "did the candidate ever prove this" checks: experience /
 * project BULLETS only. A skill sitting in Technical Skills /
 * categorizedSkills, the summary, or the headline is claimed, not
 * proven — the writer may have copied its own weave there, and
 * weaving it into a bullet is an unverified claim upgrade that gates
 * like a missing skill (aligned with resumeValidator's bullet-proof
 * rule). The alignment missing list outranks even bullet proof for
 * declared addedKeywords (see wovenMissingSkillsOf).
 */
export function claimCorpusLower(canonicalResume = {}) {
  if (!canonicalResume || typeof canonicalResume !== 'object') return ''
  return bulletTextsOf(canonicalResume).join(' \n ').toLowerCase()
}

function keywordInCorpus(kw, corpusLower) {
  return keywordInText(kw, corpusLower)
}

/**
 * Woven-missing skills on one bullet: declared wovenMissingSkills,
 * addedKeywords on the alignment missing list or absent from bullet
 * proof, PLUS missing-list skills present in the rewrite text but not
 * the original bullet — an undeclared weave (addedKeywords=[]) is
 * still a weave.
 */
export function wovenMissingSkillsOf(bullet, missingSet, corpusLower = '') {
  const declared = Array.isArray(bullet?.wovenMissingSkills)
    ? bullet.wovenMissingSkills.filter((s) => typeof s === 'string') : []
  const added = Array.isArray(bullet?.addedKeywords)
    ? bullet.addedKeywords.filter((s) => typeof s === 'string') : []
  const rewrite = rewriteTextOf(bullet)
  const original = originalTextOf(bullet)
  const detected = [...(missingSet instanceof Set || Array.isArray(missingSet) ? missingSet : [])]
    .filter((kw) => keywordInText(kw, rewrite) && !keywordInText(kw, original))
  const seen = new Set()
  return [...declared, ...added.filter((kw) =>
    missingSet.has(normalizeSkillKey(kw)) || !keywordInCorpus(kw, corpusLower)), ...detected]
    .filter((kw) => {
      const key = normalizeSkillKey(kw)
      if (!key || seen.has(key)) return false
      seen.add(key)
      return true
    })
}

// ---------- section (non-bullet) claims ----------

const flattenSkillEntries = (skills) => {
  if (!skills) return []
  if (Array.isArray(skills)) {
    return skills.flatMap((s) => (Array.isArray(s)
      ? flattenSkillEntries(s)
      : [typeof s === 'string' ? s : (s?.name || s?.skill || '')]))
  }
  if (typeof skills === 'object') {
    return Object.values(skills).flatMap((v) => flattenSkillEntries(v))
  }
  return [String(skills)]
}

const headlineTextOf = (c = {}) => [
  c.headline, c.title, c.originalHeadline, c.candidate?.headline, c.candidate?.title,
].filter(Boolean).join(' | ')

/**
 * Missing-skill claims living outside bulletAudit: summary, headline,
 * Technical Skills / categorizedSkills, and (when the pristine
 * original is known) pre-upgraded experience/project bullets. A claim
 * is proven only by the ORIGINAL bullet corpus; a marked
 * "(In-Progress)" skills entry is an honest label, not a claim.
 * Returns [{ skill, location }] with skill as the missing-list key.
 */
export function sectionSkillClaimsOf({ workingCanonicalResume = {}, originalCanonicalResume = null, missingSet = new Set() } = {}) {
  if (!missingSet.size) return []
  // Proof comes only from the pristine original. Without one, a
  // missing-list skill anywhere in the working canonical is an
  // unconfirmed claim (fail closed) — real callers pass the original.
  const proofCorpus = originalCanonicalResume ? claimCorpusLower(originalCanonicalResume) : ''
  const claims = []
  const summary = String(workingCanonicalResume?.summary || '')
  const headline = headlineTextOf(workingCanonicalResume)
  const skillEntries = [
    ...flattenSkillEntries(workingCanonicalResume?.skills),
    ...flattenSkillEntries(workingCanonicalResume?.categorizedSkills),
    ...flattenSkillEntries(workingCanonicalResume?.technicalSkills),
  ]
  const workingBullets = bulletTextsOf(workingCanonicalResume).join(' \n ')
  for (const kw of missingSet) {
    if (keywordInCorpus(kw, proofCorpus)) continue
    if (summary && cleanSkillMention(kw, summary)) claims.push({ skill: kw, location: 'summary' })
    if (headline && cleanSkillMention(kw, headline)) claims.push({ skill: kw, location: 'headline' })
    if (skillEntries.some((e) => e && !isMarkedInProgress(e) &&
        (skillEntryKey(e) === kw || cleanSkillMention(kw, e)))) {
      claims.push({ skill: kw, location: 'skills' })
    }
    if (workingBullets && keywordInText(kw, workingBullets)) {
      claims.push({ skill: kw, location: 'experience' })
    }
  }
  return claims
}

/**
 * Metric claims in the working summary/headline that the original
 * summary/headline never carried. Returns [{ location, metrics }].
 */
export function sectionMetricClaimsOf({ workingCanonicalResume = {}, originalCanonicalResume = null } = {}) {
  const orig = originalCanonicalResume || {}
  const out = []
  const pairs = [
    ['summary', String(workingCanonicalResume?.summary || ''), String(orig.summary || '')],
    ['headline', headlineTextOf(workingCanonicalResume), headlineTextOf(orig)],
    ['experience',
      bulletTextsOf(workingCanonicalResume).join(' \n '),
      originalCanonicalResume ? bulletTextsOf(orig).join(' \n ') : ''],
  ]
  for (const [location, working, original] of pairs) {
    if (!working) continue
    // Without a pristine original every summary/headline metric is
    // unproven (fail closed); real callers pass the original, whose
    // own numbers stay. A metric confirmed on a bullet/record still
    // suppresses the section claim in analyzeClaims.
    const originalKeys = new Set(metricTokensIn(original).map(normalizeMetricKey))
    const metrics = metricTokensIn(working)
      .filter((t) => !originalKeys.has(normalizeMetricKey(t)))
    // Summary/headline plain counts and multipliers are claims too:
    // "led 40 engineers and doubled revenue" invented in a rewritten
    // summary bypassed the %-only scan (critic, 22 Dec 2026).
    if (location === 'summary' || location === 'headline') {
      const origTokenKeys = new Set(extractNumberTokens(original).map((t) => t.key))
      for (const t of extractNumberTokens(working)) {
        if (origTokenKeys.has(t.key)) continue
        if (metrics.some((m) => normalizeMetricKey(m) === normalizeMetricKey(t.raw))) continue
        metrics.push(t.raw)
      }
      const origMult = new Set(multiplierClaims(original))
      for (const w of multiplierClaims(working)) {
        if (!origMult.has(w)) metrics.push(w)
      }
    }
    if (metrics.length) out.push({ location, metrics: [...new Set(metrics)] })
  }
  return out
}

// ---------- confirmation / audit records ----------

/**
 * A record is well-formed audit only if: kind keyword/metric, real
 * bulletId, non-empty claims, sane timestamp, and either an admin
 * confirmation or a system default-allow entry
 * (confirmedBy='system_default' + source='default_allow'). Candidate
 * records and forged shapes are invalid. NOTE: even a valid record
 * unlocks nothing by itself — the sense check decides; records are
 * the audit trail of what went in by default / what admin verified.
 */
export function isValidConfirmationRecord(r, now = Date.now()) {
  if (!r || (r.kind !== 'keyword' && r.kind !== 'metric')) return false
  const admin = r.confirmedBy === 'admin'
  const systemDefault = r.confirmedBy === 'system_default' && r.source === 'default_allow'
  if (!admin && !systemDefault) return false
  if (!cleanId(r.bulletId)) return false
  const claims = r.kind === 'keyword' ? r.skills : r.metrics
  if (!Array.isArray(claims) || claims.length === 0 ||
      claims.some((c) => !String(c || '').trim())) return false
  const t = Date.parse(r.confirmedAt || '')
  if (!Number.isFinite(t) || t > now + 5 * 60 * 1000 || t < Date.parse('2000-01-01')) return false
  return true
}

const recordMatchesCandidate = (r, candidateKey) =>
  !candidateKey || String(r?.candidateKey || '') === String(candidateKey)

/** Valid audit records of one kind, optionally bound to one candidate. */
export function validRecordsOf(records = [], kind = null, candidateKey = null) {
  return (Array.isArray(records) ? records : []).filter((r) =>
    isValidConfirmationRecord(r) &&
    (!kind || r.kind === kind) &&
    recordMatchesCandidate(r, candidateKey))
}

/** Every skill an ADMIN record confirmed (system_default excluded). */
export function confirmedSkillsFromRecords(records = [], candidateKey = null) {
  const skills = new Set()
  for (const r of validRecordsOf(records, 'keyword', candidateKey)) {
    if (r.confirmedBy !== 'admin') continue
    for (const s of r.skills) skills.add(normalizeSkillKey(s))
  }
  return skills
}

/**
 * Bullet ids named by valid ADMIN records of one kind. An id alone
 * unlocks nothing under default-allow; this is audit readback only.
 */
export function confirmedIdsFromRecords(records = [], kind, candidateKey = null) {
  return new Set(validRecordsOf(records, kind, candidateKey)
    .filter((r) => r.confirmedBy === 'admin')
    .map((r) => cleanId(r.bulletId)))
}

// ---------- shared classification core ----------

function analyzeClaims({
  bulletAudit = [],
  jdKeywords = [],
  canonicalResume = {},
  workingCanonicalResume = null,
  originalCanonicalResume = null,
  // Admin confirm inputs: audit provenance only. They do NOT unlock a
  // senseless weave / undeclared metric (sense-check is the unlock).
  confirmedKeywordBulletIds = [],
  confirmedKeywordSkills = [],
  confirmAllKeywords = false,
  confirmedMetricBulletIds = [],
  confirmAllMetrics = false,
  // Human authorship: admin edited this bullet's text themselves.
  editedBulletIds = [],
  // Invented-story gate (isNewAdded) — the one confirm gate that stays.
  confirmedNewAddedBulletIds = [],
  confirmAllNewAdded = false,
  persistedRecords = [],
  candidateKey = null,
} = {}) {
  confirmAllKeywords = confirmAllKeywords === true
  confirmAllMetrics = confirmAllMetrics === true
  confirmAllNewAdded = confirmAllNewAdded === true
  const missingSet = missingKeywordSetOf(jdKeywords)
  const working = workingCanonicalResume || canonicalResume
  // Pristine original: explicit, or canonicalResume when no separate
  // working copy was supplied. A working canonical must never prove
  // its own claims — without an original, proof is empty.
  const original = originalCanonicalResume ||
    (workingCanonicalResume ? null : canonicalResume)
  const corpusLower = original ? claimCorpusLower(original) : ''

  const keywordIds = asIdSet(confirmedKeywordBulletIds)
  const metricIds = asIdSet(confirmedMetricBulletIds)
  const editedIds = asIdSet(editedBulletIds)
  const newAddedIds = asIdSet(confirmedNewAddedBulletIds)
  const adminSkillSet = new Set(
    (Array.isArray(confirmedKeywordSkills) ? confirmedKeywordSkills : [])
      .map(normalizeSkillKey).filter(Boolean))

  // Display casing for detected skills: missingSet keys are normalized
  // lowercase, disclosure/prep doc should show "Data Visualization".
  const skillDisplay = new Map()
  for (const k of (Array.isArray(jdKeywords) ? jdKeywords : [])) {
    const name = typeof k === 'string' ? k : (k?.keyword || k?.name || k?.skill || '')
    if (name) skillDisplay.set(normalizeSkillKey(name), String(name).trim())
  }
  for (const b of (Array.isArray(bulletAudit) ? bulletAudit : [])) {
    for (const kw of [...(b?.addedKeywords || []), ...(b?.wovenMissingSkills || [])]) {
      if (kw && !skillDisplay.has(normalizeSkillKey(kw))) {
        skillDisplay.set(normalizeSkillKey(kw), String(kw).trim())
      }
    }
  }
  const displaySkill = (kw) => skillDisplay.get(normalizeSkillKey(kw)) || kw

  const bullets = (Array.isArray(bulletAudit) ? bulletAudit : []).map((b) => {
    const originalText = originalTextOf(b)
    const rewrittenText = rewriteTextOf(b)
    const woven = wovenMissingSkillsOf(b, missingSet, corpusLower).map(displaySkill)
    const senseList = woven.map((skill) => ({ skill, ...skillSense(skill, originalText) }))
    // Metric rung from metricLadder (single source): declared+flagged
    // suggested = default-allow; undeclared tokens = blocked. Stored
    // confirmed/metricConfirmed flags are forged-able: never passed in.
    const metric = classifyMetric({
      bulletId: bulletIdOf(b) || null,
      original: originalText,
      rewritten: rewrittenText,
      addedMetrics: Array.isArray(b?.addedMetrics) ? b.addedMetrics : [],
      metricStatus: b?.metricStatus,
      // Metric-lane basis fields ride along so classifyMetric can
      // basis-block an empty-basis declaration (v7 policy).
      ...('metricBasis' in (b || {}) ? { metricBasis: b.metricBasis } : {}),
      ...('metricVerify' in (b || {}) ? { metricVerify: b.metricVerify } : {}),
      ...('metricInterviewQuestion' in (b || {}) ? { metricInterviewQuestion: b.metricInterviewQuestion } : {}),
      ...('metricDefend' in (b || {}) ? { metricDefend: b.metricDefend } : {}),
      ...(b?.requireMetricBasis === true ? { requireMetricBasis: true } : {}),
      needsMetricConfirmation: b?.needsMetricConfirmation,
      isNewAdded: Boolean(b?.isNewAdded),
      confirmed: false,
    })
    return {
      bullet: b,
      bulletId: bulletIdOf(b),
      originalText,
      rewrittenText,
      woven,
      senseList,
      senseWoven: senseList.filter((x) => x.sense),
      senselessWoven: senseList.filter((x) => !x.sense),
      metric,
      isNewAdded: Boolean(b?.isNewAdded),
    }
  })

  const allIdCounts = new Map()
  for (const x of bullets) {
    if (x.bulletId) allIdCounts.set(x.bulletId, (allIdCounts.get(x.bulletId) || 0) + 1)
  }
  // Empty/duplicate ids cannot carry human authorship/confirmation:
  // '' would unlock every id-less bullet, a duplicate the wrong one.
  const idUsable = (id) => Boolean(id) && allIdCounts.get(id) === 1

  for (const x of bullets) {
    x.edited = idUsable(x.bulletId) && editedIds.has(x.bulletId)
    x.newAddedConfirmed = x.isNewAdded &&
      (confirmAllNewAdded || x.edited || (idUsable(x.bulletId) && newAddedIds.has(x.bulletId)))
    // Keyword padding / absolute / awkward phrasing (v8): a rewrite
    // that staples the label on ("applying statistics to ...",
    // "Power BI data visualization dashboards") or overclaims
    // ("bad data stopped reaching reports") is held back — original
    // renders, disclosure says why. Admin-edited text is their words.
    x.paddingIssues = x.edited ? [] : paddingIssuesFor(x.rewrittenText, x.woven)
    // Woven skill verdict per bullet.
    x.wovenAllowed = (x.senselessWoven.length === 0 && x.paddingIssues.length === 0) ||
      x.edited || x.newAddedConfirmed
    x.wovenSource = x.senselessWoven.length === 0 ? 'default_allow'
      : x.edited ? 'admin_edited'
        : x.newAddedConfirmed ? 'admin_confirmed_new_added' : null
    // Metric verdict: declared subset allowed when flag metadata is
    // honest; undeclared tokens blocked (admin-edited text excepted).
    const m = x.metric
    x.declaredMetrics = m.level === 'suggested_unverified' && m.flagStatusOk
      ? (Array.isArray(x.bullet?.addedMetrics) ? x.bullet.addedMetrics.filter(Boolean) : [])
      : []
    x.undeclaredMetrics = m.level === 'suggested_unverified'
      ? (m.flagStatusOk ? (m.undeclaredNewTokens || []) : (m.newTokens || []))
      : []
    if (x.edited && x.undeclaredMetrics.length > 0) {
      // Admin's own words: the number is theirs, disclosed as edited.
      x.editedMetrics = x.undeclaredMetrics
      x.undeclaredMetrics = []
    } else {
      x.editedMetrics = []
    }
    x.metricAllowed = x.undeclaredMetrics.length === 0
    // Bullet renders its rewrite iff woven allowed and not an
    // unconfirmed invented story. Undeclared metric alone does not
    // exclude: gate strips the number, rewrite renders without it.
    x.renders = x.wovenAllowed && (!x.isNewAdded || x.newAddedConfirmed)
  }

  // ---------- metric cap + suggested-size/basis policy (v7) ----------
  // Resume-wide: at most RESULT_PERCENT_CAP percentage/result claims
  // in the final bullets. Candidate-original (and derived/admin)
  // claims consume slots first and are never stripped; declared
  // suggested result claims fill only the remaining slots, strongest
  // first. Scope/time/count declarations are uncapped. Excess and
  // over-50% declared metrics are policy-blocked: gate strips them,
  // disclosure/prep doc say why (never silent). Basis-empty declared
  // metrics are kept with a reconstructed, flagged basis (Lane A
  // audit, 28 Dec) — a basis not stored must not drop a clean rewrite.
  // Admin-edited and admin-confirmed new-added bullets are human
  // authorship: exempt from blocking, their claims count as preserved.
  let preservedResultPercentCount = 0
  const capCandidates = []
  bullets.forEach((x, order) => {
    x.declaredMetricsAll = [...new Set(x.declaredMetrics)]
    x.policyBlockedMetrics = []
    x.metricCapDropped = []
    const humanAuthored = x.edited || x.newAddedConfirmed
    if (x.isNewAdded && !x.newAddedConfirmed) return // bullet never renders
    if (!x.renders) {
      // Excluded rewrite => original bullet renders; its result
      // claims still occupy cap slots. Its declared suggested metric
      // is held back with the bullet (existing prep disclosure).
      preservedResultPercentCount += resultClaimTokensIn(x.originalText)
        .filter((c) => !c.scope).length
      return
    }
    if (humanAuthored) {
      preservedResultPercentCount += resultClaimTokensIn(x.rewrittenText)
        .filter((c) => !c.scope).length
      return
    }
    preservedResultPercentCount += x.rewrittenText
      ? preservedResultClaimCount(x.originalText, x.rewrittenText)
      : resultClaimTokensIn(x.originalText).filter((c) => !c.scope).length
    const violations = suggestedMetricPolicyViolations({
      declaredMetrics: x.declaredMetricsAll,
      rewrittenText: x.rewrittenText,
      bullet: x.bullet || {},
    })
    x.policyBlockedMetrics = violations
    const blockedSet = new Set(violations.map((v) => v.metric))
    x.declaredMetrics = x.declaredMetricsAll.filter((metric) => !blockedSet.has(metric))
    x.declaredMetrics.forEach((metric, i) => {
      const claim = declaredResultClaim(metric, x.rewrittenText)
      // A declaration for a number absent from the bullet is noise,
      // not a claim: it must not consume a cap slot.
      // Kind-tolerant presence: a declared fraction ("about a
      // third", kind fraction) is present when the bullet carries
      // the same value as a fraction/multiplier word claim. The
      // exact-kind check silently kept D's fraction out of the
      // gate cap allocation (kept 0) while the weaver counted it.
      const presentInBullet = claim && resultClaimTokensIn(x.rewrittenText)
        .some((c) => c.value === claim.value &&
          (c.kind === claim.kind ||
            (['fraction', 'multiplier'].includes(c.kind) &&
              ['fraction', 'multiplier'].includes(claim.kind))))
      if (claim && !claim.scope && presentInBullet) {
        capCandidates.push({
          key: `${order}:${i}:${metric}`, x, metric, value: claim.value, order,
          metricBasis: x.bullet?.metricBasis, metricVerify: x.bullet?.metricVerify,
          metricDefend: x.bullet?.metricDefend,
          metricInterviewQuestion: x.bullet?.metricInterviewQuestion,
        })
      }
    })
  })
  // Original bullets that never entered bulletAudit still render with
  // their candidate result claims; count them as preserved too
  // (matched out by id, else exact text, so audit bullets are not
  // double-counted).
  if (original) {
    const origEntries = [
      ...(Array.isArray(original?.experiences) ? original.experiences : []),
      ...(Array.isArray(original?.experience) ? original.experience : []),
      ...(Array.isArray(original?.projects) ? original.projects : []),
    ].flatMap((item) => (Array.isArray(item?.bullets) ? item.bullets : [])
      .map((b) => (typeof b === 'string'
        ? { id: '', text: b } : { id: cleanId(b?.id), text: String(b?.text || '') })))
      .filter((e) => e.text)
    // Dual-key canonicals (experience + experiences duplicates) must
    // not double-count preserved claims: dedupe identical entries.
    const seenOrig = new Set()
    const dedupedOrigEntries = origEntries.filter((e) => {
      const k = `${e.id}|${e.text.trim().toLowerCase()}`
      if (seenOrig.has(k)) return false
      seenOrig.add(k); return true
    })
    const auditIds = new Set(bullets.map((x) => x.bulletId).filter(Boolean))
    const auditTexts = bullets.map((x) => x.originalText.trim().toLowerCase()).filter(Boolean)
    for (const entry of dedupedOrigEntries) {
      if (entry.id && auditIds.has(entry.id)) continue
      const textKey = entry.text.trim().toLowerCase()
      const matchIdx = auditTexts.indexOf(textKey)
      if (matchIdx >= 0) { auditTexts.splice(matchIdx, 1); continue }
      preservedResultPercentCount += resultClaimTokensIn(entry.text)
        .filter((c) => !c.scope).length
    }
  }
  const capAllocation = allocateResultPercentCap({
    preservedCount: preservedResultPercentCount,
    candidates: capCandidates,
  })
  for (const dropped of capAllocation.dropped) {
    dropped.x.metricCapDropped.push(dropped.metric)
    dropped.x.policyBlockedMetrics.push({
      metric: dropped.metric, reason: 'metric_cap_exceeded', value: dropped.value,
    })
    dropped.x.declaredMetrics = dropped.x.declaredMetrics
      .filter((metric) => metric !== dropped.metric)
  }
  const metricCap = {
    limit: RESULT_PERCENT_CAP,
    preservedResultPercentCount,
    suggestedSlots: capAllocation.suggestedSlots,
    suggestedKeptCount: capAllocation.kept.length,
    droppedByCap: capAllocation.dropped.map((d) => ({
      bulletId: d.x.bulletId || null, metrics: [d.metric], reason: 'metric_cap_exceeded',
    })),
  }
  for (const x of bullets) {
    x.metricAllowed = x.undeclaredMetrics.length === 0 &&
      (x.policyBlockedMetrics || []).length === 0
  }

  // Skills/metrics that will actually be in the DOCX by default.
  const defaultAllowedSkillSet = new Set()
  const defaultAllowedMetricKeys = new Set()
  for (const x of bullets) {
    if (!x.renders) continue
    for (const s of x.senseList) defaultAllowedSkillSet.add(normalizeSkillKey(s.skill))
    for (const dm of x.declaredMetrics) defaultAllowedMetricKeys.add(normalizeMetricKey(dm))
    for (const em of x.editedMetrics) defaultAllowedMetricKeys.add(normalizeMetricKey(em))
  }

  // Section skill claims: allowed iff the skill is default-allowed in
  // a rendered bullet OR some ORIGINAL bullet anchors it
  // (anchorScore >= threshold). No anchor anywhere = senseless strip —
  // BUT the candidate's own original claimed skill (it was already in their own resume's
  // skills/summary/headline) is not stripped:
  // it is not the writer's invented claim; it is the candidate's claimed lane.
  // Removing it made the DOCX literal match with the original resume fall
  // (Sanjana Data Modeling/ETL/Azure, Alekya JavaScript — proof
  // test 22 Dec 2026). The claimed skill stays, disclosed in the prep doc as
  // "claimed, no bullet proof — please confirm",
  // and never counts in proven/matched. A writer-added anchor-less
  // section claim (it was not in the original) still strips.
  const originalBulletTexts = [
    ...(original ? bulletTextsOf(original) : []),
    ...bullets.map((x) => x.originalText).filter(Boolean),
  ]
  const originalClaimedKeys = new Set()
  if (original) {
    const origSummary = String(
      typeof original.summary === 'string' ? original.summary : (original.summary?.text || ''))
    const origHeadline = headlineTextOf(original)
    const origSkillEntries = [
      ...flattenSkillEntries(original.skills),
      ...flattenSkillEntries(original.categorizedSkills),
      ...flattenSkillEntries(original.technicalSkills),
    ]
    for (const kw of missingSet) {
      if ((origSummary && cleanSkillMention(kw, origSummary)) ||
          (origHeadline && cleanSkillMention(kw, origHeadline)) ||
          origSkillEntries.some((e) => e && !isMarkedInProgress(e) &&
            (skillEntryKey(e) === kw || cleanSkillMention(kw, e)))) {
        originalClaimedKeys.add(kw)
      }
    }
  }
  const sectionSkills = sectionSkillClaimsOf({
    workingCanonicalResume: working,
    originalCanonicalResume: original,
    missingSet,
  }).map((c) => {
    let best = { score: 0, reasons: [] }
    for (const t of originalBulletTexts) {
      const a = skillSense(c.skill, t)
      if (a.score > best.score) best = a
      if (best.sense) break
    }
    const anchored = defaultAllowedSkillSet.has(c.skill) || best.sense === true
    // A regulated-framework claim (HIPAA/GDPR/SOX/PCI/FERPA) without a domain
    // anchor will not survive even in the claimed lane, and the section claim of a skill whose
    // senseless weave was blocked in a bullet will also
    // strip — claimed-keep is only for an ordinary claimed skill.
    const senselessWovenKeys = new Set(bullets
      .filter((x) => !x.renders)
      .flatMap((x) => x.senselessWoven.map((s) => normalizeSkillKey(s.skill))))
    const candidateClaimed = !anchored && c.location !== 'experience' &&
      originalClaimedKeys.has(c.skill) &&
      !senselessWovenKeys.has(c.skill) &&
      !/\b(hipaa|gdpr|sox|pci[-\s]?dss|ferpa)\b/i.test(c.skill)
    const allowed = anchored || candidateClaimed
    // Disclosure must not state a falsehood (critic D, 22 Dec 2026): if the working
    // canonical experience bullet has the label, but the rendered audit rewrite
    // (admin edit / writer rewrite) for that same bulletId is without the label,
    // sanitize will keep only the audit text in the DOCX — the label
    // never went into the DOCX, so the prep doc cannot say "added". Such a
    // claim will disappear from disclosure (not blocked either: the admin/writer
    // removed it themselves).
    let overwrittenExperienceClaim = false
    if (c.location === 'experience') {
      const workingBullets = [
        ...(Array.isArray(working?.experiences) ? working.experiences : []),
        ...(Array.isArray(working?.experience) ? working.experience : []),
        ...(Array.isArray(working?.projects) ? working.projects : []),
      ].flatMap((item) => (Array.isArray(item?.bullets) ? item.bullets : []))
        .map((b) => (typeof b === 'string'
          ? { id: '', text: b } : { id: cleanId(b?.id), text: b?.text || '' }))
        .filter((b) => keywordInText(c.skill, b.text))
      const auditRendersSkill = bullets.some((x) =>
        x.renders && keywordInText(c.skill, x.rewrittenText))
      overwrittenExperienceClaim = !auditRendersSkill &&
        workingBullets.length > 0 &&
        workingBullets.every((wb) => wb.id && bullets.some((x) =>
          x.renders && x.bulletId === wb.id &&
          !keywordInText(c.skill, x.rewrittenText)))
    }
    return {
      ...c, displaySkill: displaySkill(c.skill), allowed, anchored, candidateClaimed,
      anchorScore: best.score, anchorReasons: best.reasons || [],
      overwrittenExperienceClaim,
    }
  }).filter((c) => !c.overwrittenExperienceClaim)

  // Section metric claims: allowed subset = matches a declared
  // default-allowed bullet metric, or derived from the original
  // section text ("about half" -> ~50%). Baaki undeclared: strip.
  const origSectionText = {
    summary: String(original?.summary || ''),
    headline: headlineTextOf(original || {}),
    experience: original ? bulletTextsOf(original).join(' \n ') : '',
  }
  const sectionMetrics = sectionMetricClaimsOf({
    workingCanonicalResume: working,
    originalCanonicalResume: original,
  }).map((c) => {
    const derivable = derivablePercents(origSectionText[c.location] || '')
    const allowedMetrics = []
    const blockedMetrics = []
    for (const metric of c.metrics) {
      const key = normalizeMetricKey(metric)
      const pct = key.match(/^(\d+(?:\.\d+)?)%$/)
      const derived = pct && derivable.some((d) => Math.abs(parseFloat(pct[1]) - d.pct) <= 1)
      // Plain-count section claim ("40 engineers") matches a declared
      // bullet metric of the same value ("40" / "40 engineers"), never
      // a percent of the same digits.
      const num = key.match(/^(\d+(?:\.\d+)?)/)?.[1]
      const plainMatch = num && !key.includes('%') &&
        [...defaultAllowedMetricKeys].some((k) => !k.includes('%') &&
          k.match(/^(\d+(?:\.\d+)?)/)?.[1] === num)
      if (defaultAllowedMetricKeys.has(key) || derived || plainMatch) allowedMetrics.push(metric)
      else blockedMetrics.push(metric)
    }
    return { ...c, allowedMetrics, blockedMetrics, allowed: blockedMetrics.length === 0 }
  })

  return {
    missingSet, corpusLower, bullets, sectionSkills, sectionMetrics,
    keywordIds, metricIds, editedIds, newAddedIds, adminSkillSet,
    confirmAllKeywords, confirmAllMetrics, confirmAllNewAdded,
    defaultAllowedSkillSet, defaultAllowedMetricKeys, allIdCounts,
    persistedRecords, candidateKey, metricCap,
  }
}

// Disclosure builders shared by classify + gate so admin list, header
// and prep doc can never disagree with what the gate did.
function disclosureOf(a) {
  const defaultAllowed = []
  const blockedSenseless = []
  const prepDocEntries = []

  for (const x of a.bullets) {
    if (x.woven.length > 0) {
      if (x.renders && x.wovenAllowed) {
        defaultAllowed.push({
          kind: 'keyword', bulletId: x.bulletId || null, skills: x.woven,
          source: x.wovenSource,
          anchor: x.senseList.map((s) => ({ skill: s.skill, score: s.score, reasons: s.reasons })),
          rewrittenText: x.rewrittenText, original: x.originalText,
        })
        for (const s of x.senseList) {
          prepDocEntries.push({
            bulletId: x.bulletId || null, kind: 'woven_skill', skill: s.skill,
            status: 'default_allowed_disclosed', anchorScore: s.score,
            anchorReasons: s.reasons,
            question: `Added to your resume by default: "${s.skill}" now appears in this bullet because the work described connects to it (${s.reasons.join('; ') || 'admin verified this bullet'}). Be ready to explain your real hands-on experience with ${s.skill} in the interview; if you do not have it, tell admin and it will be removed.`,
          })
        }
      } else {
        const reason = x.isNewAdded && !x.newAddedConfirmed
          ? 'new_added_unconfirmed' : 'senseless_woven_skill_blocked'
        blockedSenseless.push({
          kind: 'keyword', bulletId: x.bulletId || null,
          skills: reason === 'new_added_unconfirmed' ? x.woven : x.senselessWoven.map((s) => s.skill),
          reason,
          anchor: x.senseList.map((s) => ({ skill: s.skill, score: s.score, reasons: s.reasons })),
          rewrittenText: x.rewrittenText, original: x.originalText,
        })
        for (const s of x.senseList) {
          prepDocEntries.push({
            bulletId: x.bulletId || null, kind: 'blocked_senseless_skill', skill: s.skill,
            status: 'blocked', anchorScore: s.score, anchorReasons: s.reasons,
            question: reason === 'new_added_unconfirmed'
              ? `Not added to your resume: a suggested new bullet mentioning "${s.skill}" needs admin verification on the call first. If this is real work, be ready to explain it.`
              : `Not added to your resume: "${s.skill}" was suggested for this bullet but the original work does not connect to it, so it was blocked. If you genuinely used ${s.skill} here, tell admin with a real example; otherwise prepare/learn it before claiming it.`,
          })
        }
      }
    }
    if ((x.paddingIssues || []).length > 0 && !x.renders) {
      blockedSenseless.push({
        kind: 'bullet', bulletId: x.bulletId || null,
        reason: 'keyword_padding_blocked',
        phrases: x.paddingIssues.map((h) => h.phrase),
        rewrittenText: x.rewrittenText, original: x.originalText,
      })
      prepDocEntries.push({
        bulletId: x.bulletId || null, kind: 'blocked_keyword_padding',
        status: 'blocked',
        question: `Not added to your resume as written: the phrasing "${x.paddingIssues.map((h) => h.phrase).join('", "')}" reads as keyword padding or an overbroad claim, so the original bullet was kept. The work itself is fine — it needs a natural rewrite before it goes in.`,
      })
    }
    const m = x.metric
    if (m.level === 'suggested_unverified') {
      if (x.renders && x.declaredMetrics.length > 0) {
        const gateBasis = metricBasisDisclosure(x.bullet || {}, x.declaredMetrics)
        defaultAllowed.push({
          kind: 'metric', bulletId: x.bulletId || null, metrics: x.declaredMetrics,
          source: 'default_allow', metricStatus: 'suggested_unverified',
          ...(gateBasis.basisMissing
            ? { basisMissing: true, basisReconstructed: true, metricBasis: gateBasis.metricBasis } : {}),
          rewrittenText: x.rewrittenText, original: x.originalText,
        })
        // Metric-lane disclosure: basis / verify / interview question /
        // defend guidance from the writer ride into the prep entry so
        // the preparation document can tell the candidate exactly
        // which number was suggested, why, and how to defend it.
        const basisDisclosure = metricBasisDisclosure(x.bullet || {}, x.declaredMetrics)
        const metricDisclosure = {
          metricBasis: basisDisclosure.metricBasis,
          basisMissing: basisDisclosure.basisMissing,
          basisReconstructed: basisDisclosure.basisReconstructed,
          ...(x.bullet?.metricVerify ? { metricVerify: x.bullet.metricVerify } : {}),
          ...(x.bullet?.metricInterviewQuestion ? { metricInterviewQuestion: x.bullet.metricInterviewQuestion } : {}),
          ...(x.bullet?.metricDefend ? { metricDefend: x.bullet.metricDefend } : {}),
          rewrittenText: x.rewrittenText, original: x.originalText,
        }
        if (m.prepDocEntry && m.flagStatusOk && (m.undeclaredNewTokens || []).length === 0 &&
            (x.policyBlockedMetrics || []).length === 0) {
          prepDocEntries.push({ ...m.prepDocEntry, ...metricDisclosure })
        } else {
          prepDocEntries.push({
            bulletId: x.bulletId || null, kind: 'suggested_metric',
            status: 'default_allowed_disclosed', metrics: x.declaredMetrics,
            ...metricDisclosure,
            question: `Added to your resume by default: "${x.declaredMetrics.join(', ')}" is a suggested number for this work, not a verified fact. Be ready to explain the real number in the interview; if it is not true, tell admin and it will be corrected.`,
          })
        }
      }
      if (x.editedMetrics.length > 0 && x.renders) {
        defaultAllowed.push({
          kind: 'metric', bulletId: x.bulletId || null, metrics: x.editedMetrics,
          source: 'admin_edited', metricStatus: 'admin_edited',
          rewrittenText: x.rewrittenText, original: x.originalText,
        })
        prepDocEntries.push({
          bulletId: x.bulletId || null, kind: 'suggested_metric',
          status: 'default_allowed_disclosed', metrics: x.editedMetrics,
          question: `Admin edited this bullet with the number "${x.editedMetrics.join(', ')}". Be ready to explain this number in the interview.`,
        })
      }
      if (x.undeclaredMetrics.length > 0) {
        blockedSenseless.push({
          kind: 'metric', bulletId: x.bulletId || null, metrics: x.undeclaredMetrics,
          reason: 'undeclared_metric_blocked',
          rewrittenText: x.rewrittenText, original: x.originalText,
        })
        prepDocEntries.push({
          bulletId: x.bulletId || null, kind: 'blocked_undeclared_metric',
          status: 'blocked', metrics: x.undeclaredMetrics,
          question: `Not added to your resume: "${x.undeclaredMetrics.join(', ')}" appeared without being declared as a suggested metric, so it was removed. If this number is real, tell admin so it can be added honestly.`,
        })
      }
      // Policy-blocked declared metrics (cap / size): visible
      // in admin blocked list AND prep doc with the exact reason —
      // dropped-by-cap is disclosed, never silent (v7).
      for (const reason of [...new Set((x.policyBlockedMetrics || []).map((p) => p.reason))]) {
        const metrics = x.policyBlockedMetrics.filter((p) => p.reason === reason).map((p) => p.metric)
        blockedSenseless.push({
          kind: 'metric', bulletId: x.bulletId || null, metrics, reason,
          rewrittenText: x.rewrittenText, original: x.originalText,
        })
        prepDocEntries.push({
          bulletId: x.bulletId || null, kind: 'suggested_metric',
          status: 'blocked', metrics, reason,
          ...(x.bullet?.metricBasis ? { metricBasis: x.bullet.metricBasis } : {}),
          rewrittenText: x.rewrittenText, original: x.originalText,
          question: reason === 'metric_cap_exceeded'
            ? `Not added to your resume: the suggested number "${metrics.join(', ')}" was dropped by the resume-wide metric cap — only the strongest ${RESULT_PERCENT_CAP} percentage/result numbers are kept, and your original numbers are kept first. Too many percentages make a resume read fabricated, so this one was removed; the bullet itself stays.`
            : reason === 'suggested_metric_too_large'
              ? `Not added to your resume: the suggested number "${metrics.join(', ')}" is over the 50% limit for a suggested result, so it was removed. If a change that large is real, tell admin with the baseline so it can be added honestly.`
              : `Not added to your resume: the suggested number "${metrics.join(', ')}" was removed by metric policy (${reason}).`,
        })
      }
      if (!x.renders && x.declaredMetrics.length > 0) {
        prepDocEntries.push({
          bulletId: x.bulletId || null, kind: 'suggested_metric',
          status: 'blocked', metrics: x.declaredMetrics,
          question: `Not added to your resume yet: the suggested number "${x.declaredMetrics.join(', ')}" sits in a bullet that was held back (see blocked items). It will only go in once that bullet is fixed/verified.`,
        })
      }
    }
    if (m.level === 'derived' && x.renders) {
      // Derived goes into the DOCX by default too — it should show in the admin list
      // as well, not only in the prep doc (critic, 22 Dec 2026).
      defaultAllowed.push({
        kind: 'metric', bulletId: x.bulletId || null, metrics: m.newTokens,
        source: 'default_allow', metricStatus: 'derived',
        rewrittenText: x.rewrittenText, original: x.originalText,
      })
      prepDocEntries.push({
        bulletId: x.bulletId || null, kind: 'derived_metric',
        status: 'default_allowed_disclosed', metrics: m.newTokens,
        question: `Added to your resume by default: "${(m.newTokens || []).join(', ')}" is arithmetic from your original wording (${m.derivedFrom || 'original bullet'}), not a new invented number. Be ready to explain the original figure in the interview.`,
      })
    }
    // Kept candidate metrics: auditable basis in prep doc (23 Dec 2026
    // blind-recruiter fix). The number came from the candidate's original bullet;
    // the pipeline did not invent it — but a recruiter will ask the baseline/metric
    // definition, so every kept number is disclosed in a prep entry with its basis.
    if (x.renders && x.originalText && x.rewrittenText) {
      const origMetricKeys = new Set(metricTokensIn(x.originalText).map(normalizeMetricKey))
      const keptMetrics = [...new Set(metricTokensIn(x.rewrittenText)
        .filter((t) => origMetricKeys.has(normalizeMetricKey(t))))]
      if (keptMetrics.length > 0) {
        prepDocEntries.push({
          bulletId: x.bulletId || null, kind: 'kept_metric',
          status: 'kept_candidate_original', metrics: keptMetrics,
          basis: 'candidate_original_bullet',
          question: `Kept from your original resume: "${keptMetrics.join(', ')}" was already in your bullet, not added by the system. Be ready to explain its basis in the interview: which metric definition, what baseline, what time window, and how much was your contribution versus the team.`,
        })
      }
    }
    if (x.isNewAdded && x.newAddedConfirmed && x.renders) {
      // Admin-verified invented-story bullet enters the DOCX; it must
      // be listed even when it carries no skill/metric claim, otherwise
      // it hides in disclosure (critic, 22 Dec 2026).
      defaultAllowed.push({
        kind: 'bullet', bulletId: x.bulletId || null,
        source: x.edited ? 'admin_edited' : 'admin_confirmed_new_added',
        rewrittenText: x.rewrittenText, original: x.originalText,
      })
      prepDocEntries.push({
        bulletId: x.bulletId || null, kind: 'confirmed_new_added_bullet',
        status: 'default_allowed_disclosed',
        question: 'Added to your resume after admin verification: this bullet was suggested as new work and confirmed on the call. Be ready to explain this work in the interview.',
      })
    }
    if (x.isNewAdded && !x.newAddedConfirmed && x.woven.length === 0 &&
        x.metric.level !== 'suggested_unverified') {
      blockedSenseless.push({
        kind: 'bullet', bulletId: x.bulletId || null, reason: 'new_added_unconfirmed',
        rewrittenText: x.rewrittenText, original: x.originalText,
      })
      prepDocEntries.push({
        bulletId: x.bulletId || null, kind: 'blocked_new_added_bullet',
        status: 'blocked',
        question: 'Not added to your resume: a suggested new bullet needs admin verification on the call first. If this is real work, be ready to explain it.',
      })
    }
  }

  const prepSkillKeys = new Set(prepDocEntries.filter((e) => e.skill)
    .map((e) => `${normalizeSkillKey(e.skill)}::${e.status}`))
  for (const c of a.sectionSkills) {
    if (c.candidateClaimed) {
      // The candidate's own claimed skill: it stays in the DOCX, but
      // it is not "added by default" and not proven either — disclosed
      // claimed-unproven in the prep doc, and confirmed on the call.
      if (!prepSkillKeys.has(`${c.skill}::claimed_unproven_kept`)) {
        prepSkillKeys.add(`${c.skill}::claimed_unproven_kept`)
        prepDocEntries.push({
          bulletId: `section:${c.location}`, kind: 'claimed_skill', skill: c.displaySkill || c.skill,
          status: 'claimed_unproven_kept', anchorScore: c.anchorScore,
          anchorReasons: c.anchorReasons,
          question: `Kept on your resume because you claimed it yourself: "${c.displaySkill || c.skill}" is in your ${c.location} but no bullet proves hands-on work with it yet. Be ready to explain your real experience with ${c.displaySkill || c.skill} in the interview, or tell admin and it will be removed.`,
        })
      }
    } else if (c.allowed) {
      defaultAllowed.push({
        kind: 'keyword', bulletId: `section:${c.location}`, location: c.location,
        skills: [c.displaySkill || c.skill], source: 'default_allow', anchorScore: c.anchorScore,
        anchorReasons: c.anchorReasons,
      })
      if (!prepSkillKeys.has(`${c.skill}::default_allowed_disclosed`)) {
        prepSkillKeys.add(`${c.skill}::default_allowed_disclosed`)
        prepDocEntries.push({
          bulletId: `section:${c.location}`, kind: 'woven_skill', skill: c.displaySkill || c.skill,
          status: 'default_allowed_disclosed', anchorScore: c.anchorScore,
          anchorReasons: c.anchorReasons,
          question: `Added to your resume by default: "${c.displaySkill || c.skill}" appears in your ${c.location} because your bullet work connects to it (${c.anchorReasons.join('; ') || 'anchored in your bullets'}). Be ready to explain your real hands-on experience with ${c.displaySkill || c.skill} in the interview; if you do not have it, tell admin and it will be removed.`,
        })
      }
    } else {
      blockedSenseless.push({
        kind: 'keyword', bulletId: `section:${c.location}`, location: c.location,
        skills: [c.displaySkill || c.skill], reason: 'section_claim_no_anchor', anchorScore: c.anchorScore,
      })
      if (!prepSkillKeys.has(`${c.skill}::blocked`)) {
        prepSkillKeys.add(`${c.skill}::blocked`)
        prepDocEntries.push({
          bulletId: `section:${c.location}`, kind: 'blocked_senseless_skill', skill: c.displaySkill || c.skill,
          status: 'blocked', anchorScore: c.anchorScore,
          question: `Not added to your resume: "${c.displaySkill || c.skill}" in your ${c.location} has no supporting bullet work, so it was removed. If you genuinely have ${c.displaySkill || c.skill} experience, tell admin with a real example; otherwise prepare/learn it before claiming it.`,
        })
      }
    }
  }
  for (const c of a.sectionMetrics) {
    if (c.allowedMetrics.length > 0) {
      defaultAllowed.push({
        kind: 'metric', bulletId: `section:${c.location}`, location: c.location,
        metrics: c.allowedMetrics, source: 'default_allow',
        metricStatus: 'suggested_unverified',
      })
      const disclosedMetricKeys = new Set(prepDocEntries
        .flatMap((e) => e.metrics || []).map(normalizeMetricKey))
      const undisclosed = c.allowedMetrics
        .filter((m) => !disclosedMetricKeys.has(normalizeMetricKey(m)))
      if (undisclosed.length > 0) {
        prepDocEntries.push({
          bulletId: `section:${c.location}`, kind: 'suggested_metric',
          status: 'default_allowed_disclosed', metrics: undisclosed,
          question: `Added to your resume by default: "${undisclosed.join(', ')}" in your ${c.location} is a suggested/derived number, not a verified fact. Be ready to explain the real number in the interview; if it is not true, tell admin and it will be corrected.`,
        })
      }
    }
    if (c.blockedMetrics.length > 0) {
      blockedSenseless.push({
        kind: 'metric', bulletId: `section:${c.location}`, location: c.location,
        metrics: c.blockedMetrics, reason: 'section_undeclared_metric_blocked',
      })
      prepDocEntries.push({
        bulletId: `section:${c.location}`, kind: 'blocked_undeclared_metric',
        status: 'blocked', metrics: c.blockedMetrics,
        question: `Not added to your resume: "${c.blockedMetrics.join(', ')}" in your ${c.location} was not declared as a suggested metric anywhere, so it was removed. If this number is real, tell admin so it can be added honestly.`,
      })
    }
  }

  return { defaultAllowed, blockedSenseless, prepDocEntries }
}

/**
 * Classify every woven skill / suggested metric / section claim under
 * the default-allow policy. Returns the disclosure (defaultAllowed +
 * blockedSenseless + prepDocEntries) the admin sees — nothing here
 * blocks DOCX generation; blocked items are simply held out of it.
 *
 * Backward compat: pendingKeywordConfirmations /
 * pendingMetricConfirmations now carry ONLY the blocked items, with
 * pendingMeaning labelling that they are not awaiting confirmation.
 * effectiveConfirmed*BulletIds = bullets whose claims go in by
 * default (informational; the gate re-checks sense itself).
 */
export function classifyConfirmations(opts = {}) {
  const a = analyzeClaims(opts)
  const { defaultAllowed, blockedSenseless, prepDocEntries } = disclosureOf(a)

  const pendingKeywordConfirmations = blockedSenseless
    .filter((b) => b.kind === 'keyword')
    .map((b) => ({
      bulletId: b.bulletId, skills: b.skills, location: b.location || null,
      skillStatus: 'blocked_senseless_disclosed',
      reason: b.reason,
      rewrittenText: b.rewrittenText || '', original: b.original || '',
    }))
  const pendingMetricConfirmations = blockedSenseless
    .filter((b) => b.kind === 'metric')
    .map((b) => ({
      bulletId: b.bulletId, addedMetrics: b.metrics, location: b.location || null,
      metricStatus: 'blocked_undeclared_disclosed',
      reason: b.reason,
      rewrittenText: b.rewrittenText || '', original: b.original || '',
    }))

  return {
    policy: CONFIRMATION_POLICY,
    defaultAllowed,
    blockedSenseless,
    prepDocEntries,
    pendingMeaning: 'blocked_senseless_only_not_awaiting_confirmation',
    pendingKeywordConfirmations,
    pendingMetricConfirmations,
    effectiveConfirmedKeywordBulletIds: [...new Set(a.bullets
      .filter((x) => x.woven.length > 0 && x.renders && x.wovenAllowed && x.bulletId)
      .map((x) => x.bulletId))],
    effectiveConfirmedMetricBulletIds: [...new Set(a.bullets
      .filter((x) => x.declaredMetrics.length > 0 && x.renders && x.bulletId)
      .map((x) => x.bulletId))],
    confirmedKeywordSkills: [...a.defaultAllowedSkillSet],
    defaultAllowedSkills: [...a.defaultAllowedSkillSet],
    metricCap: a.metricCap,
  }
}

/**
 * Audit records for every claim that goes into the DOCX by default.
 * Explicit admin confirmation of that exact claim -> admin record;
 * otherwise system_default/default_allow. Blocked claims get no
 * record. Confirming an id with no allowed claim records nothing.
 */
export function buildConfirmationRecords(opts = {}) {
  const {
    confirmedAt = new Date().toISOString(),
    candidateKey = null,
  } = opts
  const a = analyzeClaims({ ...opts, persistedRecords: [] })
  const records = []
  const stamp = (r) => (candidateKey ? { ...r, candidateKey: String(candidateKey) } : r)
  const adminExplicit = opts.confirmedBy !== 'candidate'

  for (const x of a.bullets) {
    if (!x.bulletId || !x.renders) continue
    if (x.woven.length > 0 && x.wovenAllowed) {
      const byId = a.keywordIds.has(x.bulletId)
      const bySkill = x.woven.every((kw) => a.adminSkillSet.has(normalizeSkillKey(kw)))
      const admin = adminExplicit &&
        (a.confirmAllKeywords || byId || bySkill || x.edited || x.newAddedConfirmed)
      records.push(stamp({
        kind: 'keyword',
        bulletId: x.bulletId,
        skills: x.woven,
        confirmedBy: admin ? 'admin' : 'system_default',
        confirmedAt,
        source: !admin ? 'default_allow'
          : a.confirmAllKeywords ? 'confirm_all'
            : x.edited ? 'edited_bullet'
              : byId ? 'bullet_id' : 'skill_name',
      }))
    }
    const metrics = [...x.declaredMetrics, ...x.editedMetrics]
    if (metrics.length > 0) {
      const byId = a.metricIds.has(x.bulletId)
      const admin = adminExplicit && (a.confirmAllMetrics || byId || x.edited)
      records.push(stamp({
        kind: 'metric',
        bulletId: x.bulletId,
        metrics,
        confirmedBy: admin ? 'admin' : 'system_default',
        confirmedAt,
        source: !admin ? 'default_allow'
          : a.confirmAllMetrics ? 'confirm_all'
            : x.edited ? 'edited_bullet' : 'bullet_id',
      }))
    }
  }
  const recordedSkills = new Set(records.filter((r) => r.kind === 'keyword')
    .flatMap((r) => r.skills.map(normalizeSkillKey)))
  const recordedMetrics = new Set(records.filter((r) => r.kind === 'metric')
    .flatMap((r) => r.metrics.map(normalizeMetricKey)))
  for (const c of a.sectionSkills) {
    // A candidate-claimed original skill is not an added claim —
    // no confirmation/default-allow record is made for it.
    if (!c.allowed || c.candidateClaimed || recordedSkills.has(c.skill)) continue
    recordedSkills.add(c.skill)
    const admin = adminExplicit &&
      (a.confirmAllKeywords || a.adminSkillSet.has(c.skill) ||
        a.keywordIds.has(`section:${c.location}`))
    records.push(stamp({
      kind: 'keyword',
      bulletId: `section:${c.location}`,
      skills: [c.displaySkill || c.skill],
      confirmedBy: admin ? 'admin' : 'system_default',
      confirmedAt,
      source: !admin ? 'default_allow'
        : a.confirmAllKeywords ? 'confirm_all' : 'skill_name',
    }))
  }
  for (const c of a.sectionMetrics) {
    if (c.allowedMetrics.length === 0 ||
        c.allowedMetrics.every((m) => recordedMetrics.has(normalizeMetricKey(m)))) continue
    const admin = adminExplicit &&
      (a.confirmAllMetrics || a.metricIds.has(`section:${c.location}`))
    records.push(stamp({
      kind: 'metric',
      bulletId: `section:${c.location}`,
      metrics: c.allowedMetrics,
      confirmedBy: admin ? 'admin' : 'system_default',
      confirmedAt,
      source: !admin ? 'default_allow'
        : a.confirmAllMetrics ? 'confirm_all' : 'bullet_id',
    }))
  }
  return records
}

const recordKey = (r) => [
  r?.kind || '',
  cleanId(r?.bulletId),
  String(r?.candidateKey || ''),
  [...(r?.skills || r?.metrics || [])]
    .map((x) => (r?.kind === 'metric' ? normalizeMetricKey(x) : normalizeSkillKey(x)))
    .sort().join('|'),
].join('::')

/**
 * Merge audit records. Invalid/forged records are dropped. Among
 * duplicates an admin record outranks a system_default one (admin
 * verification is stronger provenance than default-allow); otherwise
 * the first timestamp wins.
 */
export function mergeConfirmationRecords(existing = [], incoming = []) {
  const byKey = new Map()
  for (const r of [...(Array.isArray(existing) ? existing : []), ...(Array.isArray(incoming) ? incoming : [])]) {
    if (!isValidConfirmationRecord(r)) continue
    const key = recordKey(r)
    const prev = byKey.get(key)
    if (!prev) { byKey.set(key, r); continue }
    if (prev.confirmedBy !== 'admin' && r.confirmedBy === 'admin') byKey.set(key, r)
  }
  return [...byKey.values()]
}

/**
 * Admin-facing disclosure state: policy, what went in by default,
 * what was blocked as senseless/undeclared, prep-doc entries, and the
 * audit records split admin vs system_default. pending* fields are
 * deprecated aliases of the blocked lists (not awaiting confirmation).
 */
export function confirmationSummary({
  records = [],
  defaultAllowed = [],
  blockedSenseless = [],
  prepDocEntries = [],
  pendingKeywordConfirmations = null,
  pendingMetricConfirmations = null,
  persisted = false,
} = {}) {
  const all = Array.isArray(records) ? records : []
  const valid = all.filter((r) => isValidConfirmationRecord(r))
  const shape = (r) => ({
    kind: r.kind,
    bulletId: r.bulletId,
    ...(r.skills ? { skills: r.skills } : {}),
    ...(r.metrics ? { metrics: r.metrics } : {}),
    confirmedBy: r.confirmedBy,
    confirmedAt: r.confirmedAt,
    source: r.source || null,
  })
  const blockedKeywords = pendingKeywordConfirmations ??
    blockedSenseless.filter((b) => b.kind === 'keyword')
  const blockedMetrics = pendingMetricConfirmations ??
    blockedSenseless.filter((b) => b.kind === 'metric')
  return {
    policy: CONFIRMATION_POLICY,
    persisted,
    defaultAllowed,
    blockedSenseless,
    prepDocEntries,
    confirmed: valid.filter((r) => r.confirmedBy === 'admin').map(shape),
    defaultAllowedRecords: valid.filter((r) => r.confirmedBy === 'system_default').map(shape),
    // Records that are not valid audit (candidate, malformed,
    // future-dated): shown as rejected, never as confirmed.
    invalidRecords: all.filter((r) => !isValidConfirmationRecord(r)).map((r) => ({
      kind: r?.kind || null,
      bulletId: r?.bulletId || null,
      confirmedBy: r?.confirmedBy || null,
      confirmedAt: r?.confirmedAt || null,
      reason: (r?.confirmedBy !== 'admin' && r?.confirmedBy !== 'system_default')
        ? 'not_admin_or_system_default' : 'malformed_or_future_dated',
    })),
    pendingMeaning: 'blocked_senseless_only_not_awaiting_confirmation',
    pendingKeywords: blockedKeywords,
    pendingMetrics: blockedMetrics,
  }
}

/**
 * The DOCX gate itself. Sense-based woven skills and declared+flagged
 * suggested metrics pass by default. Senseless woven rewrites and
 * unconfirmed isNewAdded bullets are excluded (original renders);
 * undeclared metrics are stripped from the rewrite, excluded only if
 * stripping is not clean. Returns gated bullets plus the disclosure
 * and exactly what must also be stripped from Technical Skills /
 * categorizedSkills / summary / headline / experience text.
 */
export function gateBulletsForDocx(tailoredBullets = [], opts = {}) {
  const a = analyzeClaims({ ...opts, bulletAudit: tailoredBullets })
  const { defaultAllowed, blockedSenseless, prepDocEntries } = disclosureOf(a)

  const gatedBullets = []
  const excluded = []

  for (const x of a.bullets) {
    const b = x.bullet
    if (x.isNewAdded && !x.newAddedConfirmed) {
      excluded.push({ bulletId: x.bulletId || null, reason: 'new_added_unconfirmed' })
      continue
    }
    if (!x.wovenAllowed) {
      excluded.push({
        bulletId: x.bulletId || null,
        reason: 'senseless_woven_skill_blocked',
        wovenMissingSkills: x.senselessWoven.map((s) => s.skill),
        anchor: x.senselessWoven.map((s) => ({ skill: s.skill, score: s.score, reasons: s.reasons })),
      })
      continue
    }
    const policyBlocked = x.policyBlockedMetrics || []
    const stripMetrics = [
      ...x.undeclaredMetrics,
      ...policyBlocked.map((p) => p.metric),
    ]
    if (stripMetrics.length > 0) {
      const strippedRaw = stripSuggestedMetrics(
        resolveShippedRewriteText(b) || x.rewrittenText, stripMetrics)
      // Verify the strip actually removed every blocked claim:
      // multiplier words ("doubled") have no digit for the stripper
      // and would otherwise ride through unchanged.
      const stripped = strippedRaw && !stripMetrics.some((metric) =>
        metricTokensIn(strippedRaw).some((t) => normalizeMetricKey(t) === normalizeMetricKey(metric)) ||
        (/^[a-z][a-z\s-]*$/i.test(String(metric).trim()) &&
          (keywordInText(metric, strippedRaw) ||
            // "twofold" label vs surviving "two-fold" text.
            new RegExp(`\\b${String(metric).trim().toLowerCase().replace(/-/g, '')
              .split(/\s+/).map((w) => w.replace(/fold$/, '[-\\s]?fold')).join('\\s+')}\\b`, 'i')
              .test(strippedRaw))))
        ? strippedRaw : null
      if (stripped) {
        // Verify6: strip syncs EVERY alias — updating one textKey
        // left the blocked metric (or a stale pre-weave text) in
        // proposedRewrite/rewrite for the next consumer.
        gatedBullets.push(syncShippedRewriteAliases({
          ...b,
          addedMetrics: x.declaredMetrics,
          metricStrippedForDocx: true,
          undeclaredMetricsStripped: x.undeclaredMetrics,
          ...(policyBlocked.length ? { policyBlockedMetrics: policyBlocked } : {}),
          ...((x.metricCapDropped || []).length
            ? { metricCapDropped: x.metricCapDropped } : {}),
        }, stripped))
      } else {
        excluded.push({
          bulletId: x.bulletId || null,
          reason: x.undeclaredMetrics.length > 0
            ? 'undeclared_metric_blocked' : policyBlocked[0].reason,
          undeclaredMetrics: x.undeclaredMetrics,
          ...(policyBlocked.length ? { policyBlockedMetrics: policyBlocked } : {}),
          ...((x.metricCapDropped || []).length
            ? { metricCapDropped: x.metricCapDropped } : {}),
        })
      }
      continue
    }
    gatedBullets.push(syncShippedRewriteAliases({ ...b }))
  }

  // Strip list: blocked skills that are not default-allowed anywhere.
  // A skill sense-woven into one bullet must not be stripped from that
  // bullet/sections just because another bullet wove it senselessly
  // (that rewrite is already excluded above).
  const allowedSectionSkillKeys = new Set(
    a.sectionSkills.filter((c) => c.allowed).map((c) => c.skill))
  const blockedWovenSkills = new Set()
  for (const x of a.bullets) {
    if (!x.renders) {
      for (const s of x.senseList) {
        const key = normalizeSkillKey(s.skill)
        if (!a.defaultAllowedSkillSet.has(key) && !allowedSectionSkillKeys.has(key)) {
          blockedWovenSkills.add(key)
        }
      }
    }
  }
  for (const c of a.sectionSkills) {
    if (!c.allowed && !a.defaultAllowedSkillSet.has(c.skill)) blockedWovenSkills.add(c.skill)
  }
  const blockedSectionMetrics = a.sectionMetrics
    .filter((c) => c.blockedMetrics.length > 0)
    .map((c) => ({ location: c.location, metrics: c.blockedMetrics }))

  return {
    policy: CONFIRMATION_POLICY,
    gatedBullets,
    excluded,
    defaultAllowed,
    blockedSenseless,
    prepDocEntries,
    blockedWovenSkills: [...blockedWovenSkills],
    blockedSectionMetrics,
    metricCap: a.metricCap,
    // Deprecated aliases (old gate shape): now mean blocked-senseless.
    unconfirmedWovenSkills: [...blockedWovenSkills],
    unconfirmedSectionMetrics: blockedSectionMetrics,
  }
}
