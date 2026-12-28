// Round68: array/object garbage asal text nahi — string-only guard.
const s68=(v)=>typeof v==='string'?v:''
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

import { verbFormOf, verbBaseOf, verbForm, repairWordFormGarble, repairIdiomWordForms } from './dictionaryRepair.js'
import { cleanStripGarble } from '../../../utils/stripGarble.js'

const clean = (s) => s68(s).replace(/\s{2,}/g, ' ').trim()
const numbersIn = (s) => new Set((s68(s).match(/\$?[\d][\d,.]*%?\+?/g) || [])
  .map((n) => n.replace(/[$,%+]/g, '')))

// Dictionary-first grammar repairs from saved output. Order matters.
const GRAMMAR_FIXES = [
  [/\bforecasts accuracy\b/gi, 'forecast accuracy'],
  [/\btesting, error tracking and logged\b/gi, 'testing, error tracking and logging'],
  // "modeled" -> "model" ONLY in noun position (chief-critic fix
  // 28 Dec): determiner before it, or a gerund/noun tail after it
  // ("centralized analytics modeled linking SCM" -> model linking).
  // Verb use stays a verb: "Data modeled in Snowflake cut query
  // time" must NOT become "data model in Snowflake".
  [/\b(a|an|the|centralized|centralised|unified|shared)\s+(analytics|data|report)\s+modeled\b/gi, '$1 $2 model'],
  [/\b(analytics|data|report)\s+modeled(?=\s+(?:linking|covering|supporting|for\s+(?:the|a|an)\b))/gi, '$1 model'],
  [/\bMySQL-style indexing\b/gi, 'indexing'],
  [/\bused AWS\b(?![^.]*\b(?:EC2|S3|Lambda|deployed|hosted)\b)/gi, ''],
]

// Past-tense role: present/gerund secondary verbs after a past opener.
const PAST_SECONDARY = [
  [/\band boosting\b/g, 'and boosted'], [/\band reducing\b/g, 'and reduced'],
  [/\band improving\b/g, 'and improved'], [/\band delivering\b/g, 'and delivered'],
  [/\band building\b/g, 'and built'], [/\band creating\b/g, 'and created'],
  [/\band testing\b(?=\s+(?:the|a|an|unit|integration)\b)/g, 'and tested'],
  // "and test coverage" is a noun compound, never "and tested coverage".
  [/\band test\b(?!\s+(?:coverage|execution|automation|cases?|plans?|reports?|results?|suites?|data|strategy|environments?|design|frameworks?)\b)/g, 'and tested'],
  [/\band boost\b/g, 'and boosted'],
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
  // Word-form garble first (verify5): "codes splitting" / "peer
  // coded reviews" -> noun-compound form before tense passes.
  out = repairWordFormGarble(out).text
  // Verify7 idiom forms: "faithful to approve designs" -> approved,
  // "on scheduled and ..." -> on schedule (explicit neighbours only).
  out = repairIdiomWordForms(out).text
  for (const [re, rep] of GRAMMAR_FIXES) out = out.replace(re, rep)
  out = cleanStripGarble(out)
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
  // Chief-critic fix 28 Dec: "Worked on" -> "Delivered" and
  // "Responsible for" -> "Owned delivery of" were ownership upgrades
  // the candidate never claimed — removed. Those openers stay as
  // written; only same-ownership swaps remain.
  out = out.replace(/^Assisted\b/, 'Supported')
    .replace(/^Helped\b/, 'Supported')
    .replace(/^Participated in\b/, 'Contributed to')
  out = clean(out.replace(/\s+([,.;])/g, '$1').replace(/,\s*,/g, ','))
  // A complete bullet that merely starts lowercase gets its capital
  // back instead of being treated as a fragment (chief-critic fix).
  return out.replace(/^[a-z]/, (c) => c.toUpperCase())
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
  const orig = s68(original).toLowerCase()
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
    if (new RegExp(proven.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(s68(original)) &&
        !new RegExp(proven.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(out)) {
      out = out.replace(wrong, proven)
    }
  }
  return out
}

// Chief-critic fix 28 Dec: a declared metric counts as woven only
// when BOTH its number (with unit) AND its context words are in the
// text. Number alone was a false match: bullet "Cut report time by
// 40%" does not contain declared "40% churn reduction".
const METRIC_STOPWORDS = new Set(['by', 'per', 'in', 'of', 'the', 'and', 'with',
  'from', 'to', 'about', 'over', 'under', 'across', 'for', 'a', 'an', 'on', 'at'])
const stemWord = (w) => w.toLowerCase()
  .replace(/(tion|sion)$/, '').replace(/(ing|edly|ed|es|s)$/, '')
const contextWords = (metric) => [...new Set(clean(metric).toLowerCase()
  .replace(/[^a-z\s-]/g, ' ').split(/[\s-]+/)
  .filter((w) => w.length >= 3 && !METRIC_STOPWORDS.has(w)).map(stemWord))]
const metricInText = (metric, text) => {
  const m = clean(metric)
  const t = clean(text)
  if (!m) return true
  if (t.toLowerCase().includes(m.toLowerCase())) return true
  const nums = [...numbersIn(m)]
  if (!nums.length) return false
  const tNums = numbersIn(t)
  if (!nums.every((n) => tNums.has(n))) return false
  // Unit must match too: "40%" is not woven by a bare "40", and a
  // "3x" multiplier is not woven by a bare "3".
  for (const n of nums) {
    const esc = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    if (new RegExp(`${esc}\\s*%`).test(m) &&
        !new RegExp(`${esc}\\s*(?:%|percent\\b)`, 'i').test(t)) return false
    if (new RegExp(`${esc}\\s*x\\b`, 'i').test(m) &&
        !new RegExp(`${esc}\\s*(?:x\\b|times\\b)`, 'i').test(t)) return false
    if (new RegExp(`\\$\\s*${esc}`).test(m) &&
        !new RegExp(`\\$\\s*${esc}`).test(t)) return false
  }
  const ctx = contextWords(m)
  if (!ctx.length) return true
  const tWords = new Set(t.toLowerCase().replace(/[^a-z\s-]/g, ' ')
    .split(/[\s-]+/).filter(Boolean).map(stemWord))
  const hits = ctx.filter((w) => tWords.has(w)).length
  // One context word: it must be there. Two or more: a majority must
  // be there, so "40% churn reduction" is not satisfied by "churn"
  // alone next to an unrelated 40%.
  return ctx.length === 1 ? hits === 1 : hits > ctx.length / 2
}
// Verb attachment ONLY where the metric shape clearly fits the verb
// (chief-critic fix: the old default "reaching <anything>" produced
// "reaching 3x faster queries, reaching 2 senior analysts"). Every
// other shape uses the neutral "with <metric>" appositive, which is
// grammatical for multipliers, people counts, durations and money.
function metricAttachment(metric) {
  const m = clean(metric)
  const lower = m.toLowerCase()
  const count = /^[\d][\d,.]*\+?\s/.test(m)
  if (count && /\b(chunks?|documents?|records?|rows?)\b/.test(lower)) return `covering ${m}`
  if (count && /\b(checks?|tests?|validations?)\b/.test(lower)) return `backed by ${m}`
  if (count && /\b(views?|dashboards?|reports?)\b/.test(lower)) return `surfacing ${m}`
  if (count && /\b(users?|stakeholders?|clients?|teams?)\b/.test(lower)) return `reaching ${m}`
  if (/%/.test(m) && /\b(reduction|improvement|increase|decrease|accuracy|boost|lift)\b/.test(lower)) return `achieving ${/^[aeiou]/i.test(m) ? 'an' : 'a'} ${m}`
  if (/\$/.test(m) && /\b(savings?|revenue|cost|sales)\b/.test(lower)) return `delivering ${m}`
  return `with ${m}`
}
const joinList = (items) => items.length <= 2
  ? items.join(' and ')
  : `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`
/** Declared suggested metric MUST be in the bullet text (USP). */
export function weaveDeclaredMetrics(bullet = {}) {
  let text = clean(bullet.rewritten || bullet.rewrittenText || bullet.text || '')
  const missing = (Array.isArray(bullet.addedMetrics) ? bullet.addedMetrics : [])
    .filter((metric) => typeof metric==='string' && /\d/.test(metric) && !metricInText(metric, text))
  if (!missing.length || !text) return { text, woven: [] }
  const base = text.replace(/[.;\s]+$/, '')
  // One clause for all missing metrics — never a repeated participle
  // chain. A single clear-fit metric keeps its verb attachment;
  // anything else (or several at once) rides one "with ..." clause.
  const clause = missing.length === 1
    ? metricAttachment(missing[0])
    : `with ${joinList(missing.map((m) => clean(m)))}`
  text = `${base}, ${clause}.`
  return { text, woven: missing }
}

export function isMechanicalRewrite(original = '', rewritten = '') {
  const tok = (s) => new Set(clean(s).toLowerCase().replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/).filter((w) => w.length > 2))
  const a = tok(original); const b = tok(rewritten)
  if (!a.size || !b.size) return false
  const overlap = [...a].filter((w) => b.has(w)).length
  return overlap / Math.max(a.size, b.size) > 0.85
}

// Chief-critic fix 28 Dec: a short COMPLETE bullet is not a fragment
// ("Led team of 5." was being replaced by the original, losing the
// rewrite and its metric), and a lowercase opener with a verb is a
// complete bullet missing a capital, not an orphan tail. Fragment =
// no verb at all (orphan noun tail like "supplier OTIF metrics in
// Tableau for the procurement team.") or under 3 words.
const VERB_WORDS = new Set(['led', 'built', 'cut', 'drove', 'ran', 'made',
  'wrote', 'took', 'gave', 'grew', 'won', 'set', 'kept', 'brought',
  'taught', 'sold', 'sent', 'held', 'found', 'left', 'met', 'paid'])
const hasVerb = (words) => words.some((w) => {
  const lw = w.toLowerCase().replace(/[^a-z]/g, '')
  return VERB_WORDS.has(lw) || /(ed|ing)$/.test(lw) && lw.length > 4
})
const isFragment = (text) => {
  const t = clean(text)
  if (!t) return true
  const words = t.split(/\s+/).filter(Boolean)
  if (words.length < 3) return true
  return !hasVerb(words)
}

// Round3 (Darshan re-measure): a declared suggested metric whose
// context words share ZERO vocabulary with the original bullet is a
// wrong-domain template metric (e.g. "40% churn reduction" appended
// to an S&OP Snowflake bullet; DevOps uptime/lead-time metrics on a
// supply-chain resume). Suggested metrics are USP and stay — but only
// when grounded in the bullet's own work vocabulary. Ungrounded
// trailing attachment clause is stripped and the declaration dropped
// so prep never claims it. Original numbers are never touched: if
// the metric number is an original number, nothing is stripped.
export function stripUngroundedDeclaredMetrics(bullet = {}) {
  const original = clean(bullet.original || bullet.originalText || '')
  let text = clean(bullet.rewritten || bullet.rewrittenText || bullet.text || '')
  const declared = (Array.isArray(bullet.addedMetrics) ? bullet.addedMetrics : []).filter((m)=>typeof m==='string')
  if (!original || !text || !declared.length) return { text, kept: declared, stripped: [] }
  const origWords = new Set(original.toLowerCase().replace(/[^a-z\s-]/g, ' ')
    .split(/[\s-]+/).filter(Boolean).map(stemWord))
  const origNums = numbersIn(original)
  const kept = []; const stripped = []
  for (const metric of declared) {
    const ctx = contextWords(metric)
    // Scope/count metrics (3 regions, 1,000+ document chunks, 70
    // validation checks) are legit suggested scope even when their
    // nouns are new. Only wrong-DOMAIN outcome nouns strip.
    const domainOutcome = /\b(churn|uptime|downtime|revenue|conversion|retention|acquisition|deployment lead time|infrastructure cost|service uptime|sales growth|cart abandonment|bounce rate)\b/i.test(metric)
    const grounded = !domainOutcome || !ctx.length || ctx.some((w) => origWords.has(w))
    const isOriginalNumber = [...numbersIn(metric)].some((n) => origNums.has(n))
    if (grounded || isOriginalNumber) { kept.push(metric); continue }
    stripped.push(metric)
    const esc = clean(metric).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    text = text
      .replace(new RegExp(`[,;]\\s*(?:reaching|achieving|delivering|covering|surfacing|backed by|with)\\s+(?:an?\\s+)?${esc}\\.?$`, 'i'), '.')
      .replace(new RegExp(`[,;][^,;.]*${esc}[^,;.]*`, 'i'), '')
    text = clean(text.replace(/\s+([,.;])/g, '$1').replace(/,\s*\./g, '.'))
    if (text && !/[.!?]$/.test(text)) text += '.'
  }
  return { text, kept, stripped }
}

/** Full bullet lane. Pointer count invariant: never drops a bullet. */
export function applyWritingQualityToBullets(bullets = []) {
  const changes = []
  let mechanical = 0
  const out = (Array.isArray(bullets) ? bullets : []).map((rawB) => { const b = rawB && typeof rawB==='object' ? rawB : {}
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
    const ungrounded = stripUngroundedDeclaredMetrics({ ...b, rewritten: text })
    if (ungrounded.stripped.length) {
      text = ungrounded.text
      changes.push({ bulletId: b.bulletId, kind: 'senseless_metric_stripped', metrics: ungrounded.stripped })
    }
    const next = { ...b, rewritten: text, rewrittenText: text, text,
      addedMetrics: ungrounded.kept }
    const { text: wovenText, woven } = weaveDeclaredMetrics(next)
    if (woven.length) {
      next.rewritten = wovenText; next.rewrittenText = wovenText; next.text = wovenText
      changes.push({ bulletId: b.bulletId, kind: 'declared_metric_woven', metrics: woven })
    }
    if (next.rewritten !== before) {
      changes.push({ bulletId: b.bulletId, kind: 'grammar_fabricated_repair' })
    }
    if (original && isMechanicalRewrite(original, next.rewritten) &&
        !(Array.isArray(b.addedMetrics)?b.addedMetrics:[]).length && !(Array.isArray(b.addedKeywords)?b.addedKeywords:[]).length) {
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
  const candidates = (Array.isArray(originalBullets) ? originalBullets : [])
    .map((b) => clean(typeof b === 'string' ? b : (b && typeof b==='object' ? (b.text || b.original || '') : '')))
    .filter((t) => /\$[\d]|\d+(?:\.\d+)?%/.test(t))
    .sort((a, b) => (/\$/.test(b) - /\$/.test(a)))
  if (!candidates.length) return { summary: input, changed: false, issue: 'no_original_metric' }
  // Clause carrying the metric, candidate's own words only, NEVER cut
  // mid-sentence (chief-critic fix 28 Dec: the old 14-word cap could
  // end a summary "...during the 2025."). 28 Dec lane-2: the clause
  // is appended ONLY as a full grammatical sentence — dictionary
  // verb opener, no label, no gerund fragment ("cutting query
  // response times by 25%"), no dangling tail. If no candidate
  // clause qualifies, nothing is appended and the issue is reported
  // (no "Scope: 25%"-style garble, ever).
  const DANGLING_END = /\b(during|in|by|to|for|with|and|the|a|an|of|on|at|from)$/i
  const tidyClause = (s) => {
    let c = clean(s).replace(/[.\s]+$/, '')
      .replace(/\b(?:Challenge|Action|Result|Problem|Solution|Impact)\s*:\s*/gi, '')
    c = c.replace(/\bduring the \d{4}$/i, '').trim()
    while (DANGLING_END.test(c)) c = c.replace(/\s+\S+$/, '').trim()
    // Gerund subclause -> past-tense sentence via dictionary
    // ("cutting query time by 40%" -> "Cut query time by 40%").
    const first = c.split(/\s+/)[0]?.replace(/[^A-Za-z'-]/g, '') || ''
    if (verbFormOf(first) === 'ing') {
      const past = verbForm(verbBaseOf(first), 'past')
      if (past) c = past + c.slice(first.length)
    }
    return c.replace(/^[a-z]/, (ch) => ch.toUpperCase())
  }
  const grammatical = (seg) => {
    const words = seg.split(/\s+/).filter(Boolean)
    if (words.length < 4 || words.length > 16) return false
    if (/^(?:scope|scale|impact|result|metric|outcome)\s*:/i.test(seg)) return false
    if (/\bI\b|\bmy\b|\bme\b/i.test(seg)) return false
    const opener = words[0].replace(/[^A-Za-z'-]/g, '')
    return ['base', 'past', 'present3', 'either'].includes(verbFormOf(opener))
      && !DANGLING_END.test(seg)
  }
  let clause = ''
  for (const cand of candidates) {
    const segments = cand.split(/[;]/).flatMap((seg) => {
      const trimmed = seg.trim()
      const commaParts = trimmed.split(/,/).map((p) => p.trim()).filter(Boolean)
      return [trimmed, ...commaParts]
    }).filter((seg) => /\$[\d]|\d+(?:\.\d+)?%/.test(seg))
    const fitting = segments
      .map(tidyClause)
      .filter(grammatical)
      .sort((a, b) => b.split(/\s+/).length - a.split(/\s+/).length)
    if (fitting.length) { clause = fitting[0]; break }
  }
  if (!clause) {
    const full = tidyClause(candidates[0].split(/[;]/)[0])
    if (grammatical(full)) clause = full
  }
  if (!clause) return { summary: input, changed: false,
    issue: 'no_grammatical_metric_clause' }
  if (input.toLowerCase().includes(clause.toLowerCase().slice(0, 24))) {
    return { summary: input, changed: false }
  }
  // Integrated clause only (28 Dec verify6): the metric folds into
  // the last existing sentence as a gerund clause, never a
  // standalone tacked-on sentence. Dictionary gerund only; no safe
  // gerund = nothing inserted, issue reported.
  const firstWord = clause.split(/\s+/)[0]?.replace(/[^A-Za-z'-]/g, '') || ''
  const ing = verbFormOf(firstWord) === 'ing'
    ? firstWord.toLowerCase() : verbForm(verbBaseOf(firstWord), 'ing')
  if (!ing) return { summary: input, changed: false,
    issue: 'no_grammatical_metric_clause' }
  const gerundClause = ing + clause.slice(firstWord.length)
  const base = input.replace(/[.\s]+$/, '')
  return { summary: `${base}, ${gerundClause}.`, changed: true,
    issue: identical ? 'summary_identical_metric_inserted' : 'summary_metric_inserted' }
}

/** Certifications: never bold (Aditya rule). */
export function stripCertificationBold(certs = []) {
  return (Array.isArray(certs) ? certs : []).map((c) => typeof c === 'string'
    ? c.replace(/\*\*/g, '')
    : c && typeof c==='object' ? { ...c, name: s68(c.name).replace(/\*\*/g, ''),
        title: typeof c.title==='string' ? c.title.replace(/\*\*/g, '') : '' } : { name: '', title: '' })
}

export const WRITING_RULE_28DEC = `21. Writing quality (28 Dec, saved-output faults): NO mechanical rewrite — a tense-only edit of the original is a failed bullet. Every bullet must change structure or proof: result/scope first, named tool/system, audience/scale, and where code selected it the suggested metric/baseline. Never add a fabricated clause or event the original does not claim (no invented drop-off step, returning-user concentration, security-testing tail, or senseless tool weave like REST APIs/Azure DevOps where the original tool was Azure Data Factory — original tools stay exact). Grammar: one tense per role in EVERY verb including secondary verbs ("Cut ...; delivered", never "Cut ...; deliver" or "Improved ... and reducing"); noun phrases stay nouns ("analytics model", "forecast accuracy"). Summary must carry one real result metric from the bullets and must never be the original summary copied or merely trimmed. Declared addedMetrics must appear word-for-word inside the rewritten text — declaration without text is a failed bullet. Never upgrade ownership: "Worked on" stays worked-on level and "Responsible for" stays responsibility level — never rewrite them as delivered/owned/led unless the original already claims that ownership.`
