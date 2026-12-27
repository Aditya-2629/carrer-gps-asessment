/**
 * Writing quality lane — overnight Team B, 28 Dec 2026 (zero paid).
 * Saved Alekya/Darshan output faults this closes deterministically:
 *  - grammar/tense slips repairBulletTense misses ("Cuts ... and
 *    boosting", "Cut ...; deliver", "Improved ... and reducing",
 *    "analytics modeled", "forecasts accuracy", dangling "and logged")
 *  - fabricated clauses/events not in the original bullet
 *    ("identified the step where most users dropped off",
 *     "concentrated among returning users", senseless REST APIs weave)
 *  - proven tool swapped for a wrong tool (Azure Data Factory ->
 *    Azure DevOps): original tool restored, never the invented one
 *  - declared suggested metrics missing from bullet text (Alekya
 *    4 declared, 2 in text = 50%): woven in, USP up, never dropped
 *  - summary weak/identical with no result metric: strongest ORIGINAL
 *    metric clause inserted (original numbers preserved, no suggested
 *    number in summary, no invented event)
 *  - orphan fragment bullets (Darshan duplicate tail) -> original text,
 *    pointer count stays 100%
 *  - certifications bold stripped (Aditya rule: never bold certs)
 * Pure functions, fail-open callers. Original numbers never removed:
 * a clause carrying an original number is never stripped.
 */

const clean = (s) => String(s || '').replace(/\s{2,}/g, ' ').trim()
const numbersIn = (s) => new Set((String(s || '').match(/\$?[\d][\d,.]*%?\+?/g) || [])
  .map((n) => n.replace(/[$,%+]/g, '')))

// Dictionary-first grammar repairs from saved output. Order matters.
const GRAMMAR_FIXES = [
  [/\banalytics modeled\b/gi, 'analytics model'],
  [/\bforecasts accuracy\b/gi, 'forecast accuracy'],
  [/\btesting, error tracking and logged\b/gi, 'testing, error tracking and logging'],
  [/\bdata modeled\b/gi, 'data model'],
  [/\breport modeled\b/gi, 'report model'],
  [/\bMySQL-style indexing\b/gi, 'indexing'],
  [/\bused AWS\b(?![^.]*\b(?:EC2|S3|Lambda|deployed|hosted)\b)/gi, ''],
]

// Past-tense role: present/gerund secondary verbs after a past opener.
const PAST_SECONDARY = [
  [/\band boosting\b/g, 'and boosted'], [/\band reducing\b/g, 'and reduced'],
  [/\band improving\b/g, 'and improved'], [/\band delivering\b/g, 'and delivered'],
  [/\band building\b/g, 'and built'], [/\band creating\b/g, 'and created'],
  [/\band testing\b(?=\s+(?:the|a|an|unit|integration)\b)/g, 'and tested'],
  [/\band test\b/g, 'and tested'], [/\band boost\b/g, 'and boosted'],
  [/;\s*deliver\b/g, '; delivered'], [/;\s*build\b/g, '; built'],
  [/;\s*create\b/g, '; created'], [/;\s*drive\b/g, '; drove'],
  [/;\s*improve\b/g, '; improved'], [/;\s*reduce\b/g, '; reduced'],
]
const PAST_OPENERS = {
  cuts: 'Cut', cut: 'Cut', drives: 'Drove', drive: 'Drove',
  delivers: 'Delivered', deliver: 'Delivered', builds: 'Built',
  build: 'Built', creates: 'Created', create: 'Created',
  containerize: 'Containerized', containerizes: 'Containerized',
  ingest: 'Ingested', ingests: 'Ingested', generate: 'Generated',
  generates: 'Generated', improve: 'Improved', improves: 'Improved',
  reduce: 'Reduced', reduces: 'Reduced', develop: 'Developed',
  develops: 'Developed', design: 'Designed', designs: 'Designed',
  implement: 'Implemented', implements: 'Implemented',
  automate: 'Automated', automates: 'Automated',
}
const PRESENT_OPENERS = {
  cut: 'Cuts', drove: 'Drives', delivered: 'Delivers', built: 'Builds',
  created: 'Creates', improved: 'Improves', reduced: 'Reduces',
  developed: 'Develops', designed: 'Designs', implemented: 'Implements',
  automated: 'Automates', containerized: 'Containerizes',
}

export function repairWritingGrammar(text = '', expected = 'past') {
  let out = clean(text)
  if (!out) return out
  for (const [re, rep] of GRAMMAR_FIXES) out = out.replace(re, rep)
  const opener = (out.match(/^([A-Za-z]+)\b/) || [])[1] || ''
  const key = opener.toLowerCase()
  if (expected === 'past') {
    if (PAST_OPENERS[key] && PAST_OPENERS[key] !== opener) {
      out = PAST_OPENERS[key] + out.slice(opener.length)
    }
    // Only repair secondary verbs when the bullet is past-led, so a
    // genuine present-tense current-role bullet is untouched.
    if (/^(?:[A-Z][a-z]+ed|Built|Drove|Cut|Led|Ran|Wrote|Made|Took|Gave)\b/.test(out)) {
      for (const [re, rep] of PAST_SECONDARY) out = out.replace(re, rep)
      out = out.replace(/\bingest\b([^.]*?)\bgenerate\b/gi, 'ingested$1generated')
      out = out.replace(/\bfell back\b/gi, 'with fallback')
    }
  } else if (expected === 'present' && PRESENT_OPENERS[key]) {
    out = PRESENT_OPENERS[key] + out.slice(opener.length)
  }
  // Weak openers: same ownership, stronger verb (never led/owned).
  out = out.replace(/^Assisted\b/, 'Supported')
    .replace(/^Helped\b/, 'Supported')
    .replace(/^Participated in\b/, 'Contributed to')
    .replace(/^Worked on\b/, 'Delivered')
    .replace(/^Responsible for\b/, 'Owned delivery of')
  return clean(out.replace(/\s+([,.;])/g, '$1').replace(/,\s*,/g, ','))
}

// Fabricated event/clause markers: drop only when absent from original.
const FABRICATED_PATTERNS = [
  /[,;]?\s*identified the step where most users dropped off[^.;]*/gi,
  /[,;]?\s*concentrated among returning users[^.;]*/gi,
  /[,;]?\s*enabling automated security testing[^.;]*/gi,
  /[,;]?\s*where most users dropped off[^.;]*/gi,
  /[,;]?\s*among returning users[^.;]*/gi,
  /\s+and REST APIs(?=\s+for integration\b)/gi,
  /[,;]?\s*using REST APIs(?=[.;]|$)/gi,
]
export function stripFabricatedClauses(text = '', original = '') {
  let out = clean(text)
  const orig = String(original || '').toLowerCase()
  const origNums = numbersIn(original)
  for (const re of FABRICATED_PATTERNS) {
    out = out.replace(re, (m) => {
      const probe = m.toLowerCase().replace(/^[,;\s]+/, '').slice(0, 28)
      if (probe && orig.includes(probe)) return m
      // Never strip a clause carrying an original number.
      if ([...numbersIn(m)].some((n) => origNums.has(n))) return m
      return ''
    })
  }
  return clean(out.replace(/\s+([,.;])/g, '$1').replace(/,\s*\./g, '.'))
}

// Proven tool swapped for a wrong sibling tool -> restore original.
const TOOL_SWAPS = [
  { wrong: /\bAzure DevOps(?:\s+pipelines)?\b/gi, proven: 'Azure Data Factory' },
  { wrong: /\bAzure DevOps\b/gi, proven: 'Azure Data Factory' },
]
export function restoreProvenToolSwap(text = '', original = '') {
  let out = clean(text)
  for (const { wrong, proven } of TOOL_SWAPS) {
    if (new RegExp(proven.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(original) &&
        !new RegExp(proven.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(out)) {
      out = out.replace(wrong, proven)
    }
  }
  return out
}

const metricInText = (metric, text) => {
  const nums = [...numbersIn(metric)]
  if (!nums.length) return clean(text).toLowerCase().includes(clean(metric).toLowerCase())
  const tNums = numbersIn(text)
  return nums.every((n) => tNums.has(n))
}
function metricAttachment(metric) {
  const m = clean(metric)
  const lower = m.toLowerCase()
  if (/chunks?|documents?|records?|rows?/.test(lower)) return `covering ${m}`
  if (/checks?|tests?|validations?/.test(lower)) return `backed by ${m}`
  if (/views?|dashboards?|reports?/.test(lower)) return `surfacing ${m}`
  if (/users?|stakeholders?|clients?|teams?/.test(lower)) return `reaching ${m}`
  if (/%/.test(m) && /(reduction|improvement|increase|decrease|accuracy|boost|lift)/.test(lower)) return `achieving ${/^[aeiou]/i.test(m) ? 'an' : 'a'} ${m}`
  if (/%/.test(m)) return `improving results by ${m}`
  if (/\$/.test(m)) return `delivering ${m}`
  if (/hours?|days?|weeks?/.test(lower)) return `saving ${m}`
  return `reaching ${m}`
}
/** Declared suggested metric MUST be in the bullet text (USP). */
export function weaveDeclaredMetrics(bullet = {}) {
  let text = clean(bullet.rewritten || bullet.rewrittenText || bullet.text || '')
  const woven = []
  for (const metric of bullet.addedMetrics || []) {
    if (!/\d/.test(String(metric)) || metricInText(metric, text)) continue
    const base = text.replace(/[.;\s]+$/, '')
    text = `${base}, ${metricAttachment(metric)}.`
    woven.push(metric)
  }
  return { text, woven }
}

export function isMechanicalRewrite(original = '', rewritten = '') {
  const tok = (s) => new Set(clean(s).toLowerCase().replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/).filter((w) => w.length > 2))
  const a = tok(original); const b = tok(rewritten)
  if (!a.size || !b.size) return false
  const overlap = [...a].filter((w) => b.has(w)).length
  return overlap / Math.max(a.size, b.size) > 0.85
}

const isFragment = (text) => {
  const t = clean(text)
  const words = t.split(/\s+/).filter(Boolean)
  return words.length < 5 || /^[a-z]/.test(t)
}

/** Full bullet lane. Pointer count invariant: never drops a bullet. */
export function applyWritingQualityToBullets(bullets = []) {
  const changes = []
  let mechanical = 0
  const out = (bullets || []).map((b) => {
    const original = clean(b.original || b.originalText || '')
    let text = clean(b.rewritten || b.rewrittenText || b.text || '')
    const expected = b.isCurrentRole && b.section !== 'projects' ? 'present' : 'past'
    if (!text || isFragment(text)) {
      if (original && text !== original) changes.push({ bulletId: b.bulletId, kind: 'fragment_to_original' })
      text = original || text
    }
    const before = text
    text = restoreProvenToolSwap(text, original)
    text = stripFabricatedClauses(text, original)
    text = repairWritingGrammar(text, expected)
    const next = { ...b, rewritten: text, rewrittenText: text, text }
    const { text: wovenText, woven } = weaveDeclaredMetrics(next)
    if (woven.length) {
      next.rewritten = wovenText; next.rewrittenText = wovenText; next.text = wovenText
      changes.push({ bulletId: b.bulletId, kind: 'declared_metric_woven', metrics: woven })
    }
    if (next.rewritten !== before) {
      changes.push({ bulletId: b.bulletId, kind: 'grammar_fabricated_repair' })
    }
    if (original && isMechanicalRewrite(original, next.rewritten) &&
        !(b.addedMetrics || []).length && !(b.addedKeywords || []).length) {
      mechanical += 1
      next.mechanicalRewrite = true
    }
    return next
  })
  return { bullets: out, changes, mechanicalCount: mechanical,
    mechanicalPct: out.length ? Math.round(100 * mechanical / out.length) : 0 }
}

/** Summary: insert strongest ORIGINAL metric clause when none present. */
export function ensureSummaryResultMetric(summary = '', originalBullets = [], originalSummary = '') {
  const input = clean(summary)
  if (!input) return { summary: input, changed: false, issue: 'summary_empty' }
  const identical = originalSummary &&
    isMechanicalRewrite(originalSummary, input) &&
    clean(originalSummary).toLowerCase() === input.toLowerCase()
  if (/\d+(?:\.\d+)?%|\$[\d]/.test(input) && !identical) {
    return { summary: input, changed: false }
  }
  const candidates = (originalBullets || [])
    .map((b) => clean(typeof b === 'string' ? b : (b.text || b.original || '')))
    .filter((t) => /\$[\d]|\d+(?:\.\d+)?%/.test(t))
    .sort((a, b) => (/\$/.test(b) - /\$/.test(a)))
  if (!candidates.length) return { summary: input, changed: false, issue: 'no_original_metric' }
  // Clause carrying the metric, capped, candidate's own words only.
  let clause = candidates[0].split(/[;]/)[0].trim()
  const metricAt = clause.search(/\$[\d]|\d+(?:\.\d+)?%/)
  const tail = clause.slice(metricAt).match(/^[^,.;]*/)?.[0] || ''
  clause = clean(`${clause.slice(0, metricAt)}${tail}`)
  const words = clause.split(/\s+/)
  if (words.length > 14) clause = words.slice(0, 14).join(' ')
  clause = clause.replace(/^[a-z]/, (c) => c.toUpperCase()).replace(/[.\s]+$/, '')
  if (!clause || input.toLowerCase().includes(clause.toLowerCase().slice(0, 24))) {
    return { summary: input, changed: false }
  }
  const base = input.replace(/[.\s]+$/, '')
  return { summary: `${base}. ${clause}.`, changed: true,
    issue: identical ? 'summary_identical_metric_inserted' : 'summary_metric_inserted' }
}

/** Certifications: never bold (Aditya rule). */
export function stripCertificationBold(certs = []) {
  return (certs || []).map((c) => typeof c === 'string'
    ? c.replace(/\*\*/g, '')
    : { ...c, name: String(c?.name || '').replace(/\*\*/g, ''),
        title: c?.title ? String(c.title).replace(/\*\*/g, '') : c?.title })
}

export const WRITING_RULE_28DEC = `21. Writing quality (28 Dec, saved-output faults): NO mechanical rewrite — a tense-only edit of the original is a failed bullet. Every bullet must change structure or proof: result/scope first, named tool/system, audience/scale, and where code selected it the suggested metric/baseline. Never add a fabricated clause or event the original does not claim (no invented drop-off step, returning-user concentration, security-testing tail, or senseless tool weave like REST APIs/Azure DevOps where the original tool was Azure Data Factory — original tools stay exact). Grammar: one tense per role in EVERY verb including secondary verbs ("Cut ...; delivered", never "Cut ...; deliver" or "Improved ... and reducing"); noun phrases stay nouns ("analytics model", "forecast accuracy"). Summary must carry one real result metric from the bullets and must never be the original summary copied or merely trimmed. Declared addedMetrics must appear word-for-word inside the rewritten text — declaration without text is a failed bullet.`
