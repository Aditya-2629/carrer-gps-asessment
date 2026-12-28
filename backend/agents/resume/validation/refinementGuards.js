/**
 * Refinement guards — deterministic final-pass polish
 * (25 Dec 2026, local only, 0 paid calls).
 *
 * GOLDEN RULE (USP always up): suggested metrics stay (only their
 * size is calibrated, with prep basis/defence/swap/verify kept),
 * the skills wall is never touched here, JD coverage must not
 * fall, and a candidate pointer (bullet) never silently
 * disappears — dedupe trims only a repeated tail clause whose
 * keywords/proof already appear in an earlier bullet, and never
 * when the trim would drop a declared metric/keyword or a unique
 * number. Verified/original numbers are never touched: metric
 * size calibration acts only on declared addedMetrics of a
 * bullet whose metricStatus is 'suggested_unverified', and skips
 * any percent value that also appears in the original bullet.
 * No intern placeholder, no forced one-page/dollar/project
 * invention, nothing hardcoded for one candidate. The
 * result-first clause swap only reorders a bullet's own clauses
 * (result gerund -> tense-correct verb, duty clause kept whole
 * after a semicolon); no word is dropped except a clause
 * connector, and any grammar doubt leaves the bullet unchanged.
 *
 * Pure module: no LLM, no I/O. Every transform is idempotent —
 * running the pass twice changes nothing the second time — so it
 * can sit inside applyFinalGuards, which runs after every
 * planner pass. The caller wraps it fail-open (try/catch): a
 * refinement failure must never block the shipped bullets.
 */

import {
  detectVerbTense, repairBulletTense, wordBoundaryIncludes, contentTokens,
} from './rewriteGuards.js'
import { boldingCapStats } from '../bulletEngine/claimCalibration.js'
const s67=(v)=>typeof v==='string'?v:'' // Round67: array/object garbage asal text nahi

const escRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function bulletText(b) {
  if (typeof b === 'string') return b
  if (!b || typeof b !== 'object') return ''
  return s67(b.rewritten) || s67(b.rewrittenText) || s67(b.text)
}

function withBulletText(b, text) {
  if (typeof b === 'string') return text
  const out = { ...b, rewritten: text }
  if ('rewrittenText' in b) out.rewrittenText = text
  if ('text' in b) out.text = text
  return out
}

const PERCENT_RE = /(\d+(?:\.\d+)?)(\s*%|\s*-?\s*percent\b|\s*-?\s*per\s*cent\b)/gi

function percentTokens(text) {
  return [...s67(text).matchAll(PERCENT_RE)]
    .map((m) => ({ value: parseFloat(m[1]), raw: m[0], index: m.index }))
}

// ---------------------------------------------------------------- audit --

const OUTCOME_RE = /\b(?:reduc\w*|cut|cutting|improv\w*|increas\w*|sav\w*|eliminat\w*|accelerat\w*|shorten\w*|lower\w*|rais\w*|boost\w*|grow\w*|growth|faster|halv\w*|doubl\w*|tripl\w*|lift\w*|gain\w*|drop\w*|declin\w*|shrink\w*|expand\w*|scale[ds]?|scaling)\b/i
const METRIC_IN_CLAUSE_RE = /(?:\$\s?\d|\d[\d,.]*\s*(?:%|\+|x\b|[kmb]\b|teams?|users?|records?|reports?|dashboards?|claims?|tickets?|hours?|days?|weeks?|stakeholders?|systems?|pipelines?|projects?|releases?|defects?|queries|rows?|accounts?|providers?|members?|engineers?|people|clients?|customers?|documents?|workflows?|processes?|regions?|sites?|branches?|stores?|vendors?|partners?|locations?|markets?|countries|warehouses?|departments?|leads?|opportunities|scenarios?|checks?|controls?|models?|features?|apis?|applications?|tools?|scripts?|extracts?|trackers?|requirements?|specifications?|changes?|cycles?|months?|years?))/i

function firstClause(text) {
  const clean = String(text || '').replace(/\*\*/g, '')
  const cut = clean.search(/[,;]/)
  const clause = cut >= 0 ? clean.slice(0, cut) : clean
  // No comma: only the opening words can be "first clause" — a
  // metric buried at the end of a long comma-less bullet is not
  // result-first.
  return clause.split(/\s+/).slice(0, 12).join(' ')
}

// Clear outcome nouns: a result clause naming one of these is a
// result even without a number ("improving data quality",
// "cutting page load times"). Deliverable nouns (dashboards,
// reports, reporting) are deliberately absent — delivering a
// dashboard is duty, not outcome.
const OUTCOME_NOUN_RE = /\b(?:quality|accuracy|efficiency|productivity|turnaround|savings?|revenue|growth|adoption|satisfaction|retention|conversion|throughput|latency|uptime|downtime|reliability|compliance|risk|errors?|denials?|defects?|rework|backlog|delays?|costs?|expenses?|spend|overhead|waste|leakage|effort|workload|times?|speed|performance|coverage|utilization|utilisation|capacity|output|yield|margin|profit|sales|engagement|visibility|churn|attrition|incidents?|outages?|escalations?|complaints?|refunds?|goals?|targets?|milestones?|headcount|manual\s+work)\b/i
const RESULT_VERB_START_RE = /^(?:[-•·▪◦*–—>»]\s+)?(?:reduce|reduced|reducing|increase|increased|increasing|improve|improved|improving|save|saved|saving|cut|cutting|boost|boosted|boosting|achieve|achieved|achieving|deliver|delivered|delivering|enable|enabled|enabling|result|resulted|resulting|lead|led|leading)\b/i

/**
 * Result-first test shared by the audit and the swap guard, so a
 * swapped bullet always counts: metric/outcome in the first
 * clause, or a result verb opening the bullet whose pre-semicolon
 * clause (the swapped result clause, commas and all) carries a
 * metric or a clear outcome noun ("Achieved compliance; ...",
 * "Enabled teams, stakeholders and leaders to cut time by 27%;
 * ..." — the first comma clause alone would miss both).
 */
function isResultFirstText(text) {
  const clause = firstClause(text)
  if (METRIC_IN_CLAUSE_RE.test(clause) || OUTCOME_RE.test(clause)) return true
  const clean = String(text || '').replace(/\*\*/g, '').trim()
  if (!RESULT_VERB_START_RE.test(clean)) return false
  const preSemicolon = clean.split(';')[0]
  const scope = preSemicolon === clean ? clause : preSemicolon
  return METRIC_IN_CLAUSE_RE.test(scope) || OUTCOME_RE.test(scope) ||
    OUTCOME_NOUN_RE.test(scope)
}

/**
 * Bullet-proof test matching relabelSkillsWall: a parenthetical
 * wall skill ("SQL (CTEs, Window Functions)") is proven when its
 * base skill ("SQL") is proven in the bullets.
 */
function skillProvenInCorpus(corpus, skill) {
  const name = String(skill || '').trim()
  if (!name) return false
  if (wordBoundaryIncludes(corpus, name)) return true
  const base = name.replace(/\s*\(.*$/, '').trim()
  return Boolean(base) && base !== name && wordBoundaryIncludes(corpus, base)
}

function namedToolOccurrences(text, toolNames) {
  const clean = String(text || '').replace(/\*\*/g, '')
  const hits = []
  for (const name of toolNames || []) {
    const n = String(name || '').trim()
    if (!n) continue
    const m = clean.match(new RegExp(`(?<![A-Za-z0-9+#])${escRe(n)}(?![A-Za-z0-9+#])`, 'i'))
    if (m) hits.push({ name: n, index: m.index })
  }
  if (hits.length === 0) {
    // No wall/declared names supplied: a capitalised named system
    // or acronym in the bullet still counts as a named tool.
    for (const m of clean.matchAll(/\b(?:[A-Z][a-z]+(?:\s[A-Z][a-z]+)+|[A-Z]{2,})\b/g)) {
      hits.push({ name: m[0], index: m.index })
    }
  }
  return hits
}

function isRoundPaddingValue(value) {
  // Exactly 50/100/1000-style: >= 50 and mantissa 1, 2 or 5
  // (50, 100, 200, 500, 1000, 2000, 5000, 10000, ...).
  if (!Number.isFinite(value) || value < 50) return false
  const mantissa = value / 10 ** Math.floor(Math.log10(value))
  return [1, 2, 5].includes(Math.round(mantissa * 100) / 100)
}

function wordList(text) {
  return String(text || '').replace(/\*\*/g, '').toLowerCase()
    .match(/[a-z0-9][a-z0-9+#.-]*/g) || []
}

function sharedSuffixWords(aText, bText) {
  const a = wordList(aText)
  const b = wordList(bText)
  let n = 0
  while (n < a.length && n < b.length &&
      a[a.length - 1 - n] === b[b.length - 1 - n]) n += 1
  return n
}

function jaccard(aTokens, bTokens) {
  if (aTokens.size === 0 || bTokens.size === 0) return 0
  let shared = 0
  for (const t of aTokens) if (bTokens.has(t)) shared += 1
  return shared / (aTokens.size + bTokens.size - shared)
}

/**
 * Deterministic refinement audit: counts only, no mutation.
 * bullets: final bullet objects (or strings); summary: string;
 * categorizedSkills: { category: [skill, ...] } wall.
 *
 * - resultFirst: metric/outcome in the first clause.
 * - toolInSecondHalfOrNamed: a wall/declared tool named at or
 *   after 40% of the bullet (result/scope clause first, then
 *   tool — the tool naturally lands around the middle), or a
 *   named system/acronym present when no tool names are known.
 * - metricSizeOk / suggestedPercentTotal: declared suggested
 *   percents (metricStatus 'suggested_unverified') in the
 *   5-35% band; metricSizeFlagged counts >35% or <3%.
 * - roundPaddingCount: suggested metric number tokens that are
 *   exactly 50/100/1000-style.
 * - boldingOk: bullets inside the bolding cap (<=2 spans,
 *   <=18% bold chars, single % result may exceed alone).
 * - skillsProvenFirst: per category, whether bullet-proven
 *   skills all precede unproven ones (parenthetical skill proven
 *   when its base skill is, matching relabelSkillsWall; a
 *   category with zero proven skills is vacuously provenFirst —
 *   nothing to order — and counted in categoriesWithNoProof).
 * - nearDuplicatePairs: pairs with content-token Jaccard >= 0.6
 *   or a shared tail of >= 5 words.
 */
export function auditRefinement(bullets = [], summary = '', categorizedSkills = null) {
  const list = Array.isArray(bullets) ? bullets : []
  const texts = list.map(bulletText)
  const wall = (categorizedSkills && typeof categorizedSkills === 'object' &&
    !Array.isArray(categorizedSkills)) ? categorizedSkills : {}
  const wallSkills = Object.values(wall).flat()
    .map((s) => String(s || '').trim()).filter(Boolean)

  let resultFirst = 0
  let toolInSecondHalfOrNamed = 0
  let boldingOk = 0
  let suggestedPercentTotal = 0
  let metricSizeOk = 0
  let metricSizeFlagged = 0
  let roundPaddingCount = 0

  list.forEach((b, i) => {
    const text = texts[i]
    if (isResultFirstText(text)) resultFirst += 1
    const declared = (b && typeof b === 'object' && Array.isArray(b.addedKeywords))
      ? b.addedKeywords : []
    const plainLength = text.replace(/\*\*/g, '').length
    const hits = namedToolOccurrences(text, [...wallSkills, ...declared])
    if (hits.some((h) => plainLength === 0 || h.index >= plainLength * 0.4)) {
      toolInSecondHalfOrNamed += 1
    }
    if (boldingCapStats(text).ok) boldingOk += 1
    if (b && typeof b === 'object' && b.metricStatus === 'suggested_unverified' &&
        Array.isArray(b.addedMetrics)) {
      for (const metric of b.addedMetrics) {
        const pct = percentTokens(metric)[0]
        if (pct) {
          suggestedPercentTotal += 1
          if (pct.value >= 5 && pct.value <= 35) metricSizeOk += 1
          if (pct.value > 35 || pct.value < 3) metricSizeFlagged += 1
        }
        for (const tok of String(metric).match(/\d[\d,]*(?:\.\d+)?/g) || []) {
          if (isRoundPaddingValue(parseFloat(tok.replace(/,/g, '')))) {
            roundPaddingCount += 1
          }
        }
      }
    }
  })

  const corpus = texts.join('\n')
  const skillsProvenFirst = {}
  let skillsProvenFirstCategories = 0
  let categoriesWithNoProof = 0
  for (const [category, skills] of Object.entries(wall)) {
    const names = (Array.isArray(skills) ? skills : [])
      .map((s) => String(s || '').trim()).filter(Boolean)
    const provenFlags = names.map((s) => skillProvenInCorpus(corpus, s))
    const provenCount = provenFlags.filter(Boolean).length
    const firstUnproven = provenFlags.indexOf(false)
    const lastProven = provenFlags.lastIndexOf(true)
    const orderingOk = firstUnproven === -1 || lastProven < firstUnproven
    // Zero proven skills: vacuously proven-first (nothing to
    // order), reported separately so it never reads as proof.
    const provenFirst = orderingOk
    if (provenFirst) skillsProvenFirstCategories += 1
    if (provenCount === 0) categoriesWithNoProof += 1
    skillsProvenFirst[category] = { provenFirst, provenCount, total: names.length }
  }

  const tokenSets = texts.map((t) => contentTokens(t))
  const nearDuplicatePairList = []
  for (let i = 0; i < list.length; i += 1) {
    for (let j = i + 1; j < list.length; j += 1) {
      const similarity = jaccard(tokenSets[i], tokenSets[j])
      const sharedTailWords = sharedSuffixWords(texts[i], texts[j])
      if (similarity >= 0.6 || sharedTailWords >= 5) {
        nearDuplicatePairList.push({
          a: (list[i] && typeof list[i] === 'object' && list[i].bulletId) || i,
          b: (list[j] && typeof list[j] === 'object' && list[j].bulletId) || j,
          similarity: Math.round(similarity * 100) / 100,
          sharedTailWords,
        })
      }
    }
  }

  const summaryText = String(summary || '').trim()
  const sentences = summaryText
    ? summaryText.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean)
    : []
  const firstTwo = sentences.slice(0, 2).join(' ')

  return {
    total: list.length,
    totalBullets: list.length,
    resultFirst,
    toolInSecondHalfOrNamed,
    suggestedPercentTotal,
    metricSizeOk,
    metricSizeFlagged,
    roundPaddingCount,
    boldingOk,
    skillsProvenFirst,
    skillsProvenFirstCategories,
    categoriesWithNoProof,
    nearDuplicatePairs: nearDuplicatePairList.length,
    nearDuplicatePairList,
    summary: {
      present: Boolean(summaryText),
      sentences: sentences.length,
      toolInFirstSentence: Boolean(sentences[0]) &&
        namedToolOccurrences(sentences[0], wallSkills).length > 0,
      strengthInFirstTwoSentences: Boolean(firstTwo) &&
        (OUTCOME_RE.test(firstTwo) || METRIC_IN_CLAUSE_RE.test(firstTwo)),
    },
  }
}

// ------------------------------------------------------- duty openers --

const DELIVERABLE_OBJECT_RE =
  /\b(?:reporting|reports?|dashboards?|analysis|analytics|extracts?|checks?|trackers?|pipelines?|workflows?|queries|scripts?|models?|features?|apis?|applications?|systems?|tools?|documentation|requirements?|processes?|operations|coordination|onboarding|recruiting)\b/i
const PEOPLE_OBJECT_RE = /^(?:the\s+|a\s+|an\s+)?(?:team|manager|managers|stakeholders?|users?|clients?|leadership|engineers?|analysts?|department|business)\b/i

function verbForm(base, isCurrentRole) {
  const clean = String(base || '').toLowerCase()
  if (!clean) return ''
  const form = isCurrentRole ? clean : repairBulletTense(clean, 'past').toLowerCase()
  return form.charAt(0).toUpperCase() + form.slice(1)
}

/**
 * Duty-opener repair: "Responsible for / Tasked with / Worked on /
 * Helped with" -> strong verb form preserving the rest. Only safe
 * transforms; anything ambiguous is left for the weak-opener
 * review flag + ship gate:
 * - Responsible for / Tasked with + gerund -> that verb
 *   (managing -> Manage/Managed), rest verbatim.
 * - Responsible for + noun phrase -> Handle/Handled (never Own:
 *   no ownership inflation).
 * - Tasked with + noun phrase -> left (Handled would invent
 *   completion the bullet does not claim).
 * - Worked on + deliverable object -> Develop/Developed (same
 *   object test as the claim-calibration delivery ladder);
 *   non-deliverable or people objects are left.
 * - Helped with + deliverable -> left for the delivery ladder
 *   (it upgrades with a confirmation flag, not silently);
 *   Helped with + other noun -> Support/Supported (honest
 *   ownership, never sole delivery). Helped with + gerund is
 *   left (sole-verb form would inflate helped -> did).
 */
export function repairDutyOpenerText(text = '', { isCurrentRole = false } = {}) {
  const t = s67(text)
  const m = t.match(/^(\s*(?:[-•·▪◦*–—>»]\s+)?)(Responsible\s+for|Tasked\s+with|Worked\s+on|Helped\s+with)\s+(.+)$/is)
  if (!m) return { text: t, changed: false }
  const [, prefix, openerRaw, restRaw] = m
  const opener = openerRaw.toLowerCase().replace(/\s+/g, ' ')
  const rest = restRaw.trim()
  if (!rest) return { text: t, changed: false }
  const firstWord = rest.match(/^([A-Za-z][A-Za-z'-]*)/)?.[1] || ''
  const firstInfo = detectVerbTense(firstWord)
  const isGerund = firstInfo.tense === 'gerund' && Boolean(firstInfo.base)
  const objectPhrase = rest.replace(/^(?:the|a|an)\s+/i, '')
  const firstClauseRest = rest.split(/[,;]/)[0]

  let verb = null
  let newRest = rest
  if ((opener === 'responsible for' || opener === 'tasked with') && isGerund) {
    verb = verbForm(firstInfo.base, isCurrentRole)
    newRest = rest.slice(firstWord.length).trim()
  } else if (opener === 'responsible for' && !isGerund) {
    if (firstInfo.tense === 'present' || firstInfo.tense === 'past') {
      return { text: t, changed: false } // ungrammatical rest: do not guess
    }
    verb = verbForm('handle', isCurrentRole)
  } else if (opener === 'worked on' && !isGerund) {
    if (PEOPLE_OBJECT_RE.test(objectPhrase) ||
        !DELIVERABLE_OBJECT_RE.test(firstClauseRest)) {
      return { text: t, changed: false }
    }
    verb = verbForm('develop', isCurrentRole)
  } else if (opener === 'helped with' && !isGerund) {
    if (DELIVERABLE_OBJECT_RE.test(firstClauseRest) &&
        !PEOPLE_OBJECT_RE.test(objectPhrase)) {
      return { text: t, changed: false } // delivery ladder's call
    }
    verb = verbForm('support', isCurrentRole)
  } else {
    return { text: t, changed: false }
  }
  if (!verb || !newRest) return { text: t, changed: false }
  const out = `${prefix}${verb} ${newRest}`
  return { text: out, changed: out !== t, from: opener, to: verb }
}

export function repairDutyOpeners(bullets = []) {
  const changes = []
  const out = (Array.isArray(bullets) ? bullets : []).map((b) => {
    const text = bulletText(b)
    if (!text) return b
    const isCurrentRole = Boolean(b && typeof b === 'object' &&
      b.isCurrentRole && b.section !== 'projects')
    const repaired = repairDutyOpenerText(text, { isCurrentRole })
    if (!repaired.changed) return b
    changes.push({
      bulletId: (b && typeof b === 'object' && b.bulletId) || null,
      type: 'duty_opener_repaired', from: repaired.from, to: repaired.to,
    })
    return withBulletText(b, repaired.text)
  })
  return { bullets: out, changes }
}

// ------------------------------------------------- metric size guard --

function hashOf(str) {
  // FNV-1a: deterministic across runs/machines, no Math.random.
  let h = 0x811c9dc5
  for (const ch of String(str || '')) {
    h ^= ch.codePointAt(0)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h
}

const RESCALE_BAND = [24, 26, 27, 28, 29, 31, 32] // 24-32, non-round
const RAISE_BAND = [6, 7, 8, 9] // 6-9, non-round

function replacePercentValue(text, oldValue, newValue, { all = false, declaration = '' } = {}) {
  const t = String(text || '')
  const hits = percentTokens(t).filter((h) => h.value === oldValue)
  if (hits.length === 0) return { text: t, replaced: 0 }
  const render = (hit) => hit.raw.replace(/^\d+(?:\.\d+)?/, String(newValue))
  if (all) {
    let out = ''
    let cursor = 0
    for (const hit of hits) {
      out += t.slice(cursor, hit.index) + render(hit)
      cursor = hit.index + hit.raw.length
    }
    return { text: out + t.slice(cursor), replaced: hits.length }
  }
  // One occurrence: the one whose neighbourhood best matches the
  // declaration's words (a verified same-value percent elsewhere
  // in the bullet is not the suggested metric); ties -> last.
  const declWords = new Set(wordList(declaration)
    .filter((w) => !/^\d/.test(w) && w !== 'percent'))
  let best = hits[hits.length - 1]
  let bestScore = -1
  for (const hit of hits) {
    const window = t.slice(Math.max(0, hit.index - 48), hit.index + hit.raw.length + 48)
    const score = wordList(window).filter((w) => declWords.has(w)).length
    if (score >= bestScore) { best = hit; bestScore = score }
  }
  return {
    text: t.slice(0, best.index) + render(best) + t.slice(best.index + best.raw.length),
    replaced: 1,
  }
}

/**
 * Suggested-percent size calibration. Only DECLARED metrics of a
 * bullet with metricStatus 'suggested_unverified' are eligible;
 * verified/original numbers are never touched (a percent value
 * that also appears in the original bullet is skipped outright).
 * - 36-50% (padding-looking) -> deterministic non-round value in
 *   24-32% (hash of bulletId), text + declaration rescaled, basis
 *   note appended; basis/verify/defend otherwise kept intact
 *   (their number is updated so prep matches the shipped text).
 * - <3% (too tiny to matter) -> non-round 6-9% the same way.
 * - >50% is left untouched: the existing size guard blocks it
 *   and the ship gate is the backstop, not a silent rescale.
 * The metric itself is never removed (USP up).
 */
/**
 * Level/share percents are not result sizes: a suggested "45%
 * coverage" or "42% accuracy" rescaled to 27% would shrink the
 * claim, not calibrate it (USP down). The existing >50% guard
 * already exempts coverage/share proportions the same way.
 * Result percents ("45% reduction", "45% faster", "cut by 45%")
 * are not exempt.
 */
function isLevelPercent(declaration, text) {
  const decl = String(declaration || '')
  if (/^\s*\d+(?:\.\d+)?\s*%\s+(?:of\b|coverage|share|accuracy|precision|recall|proportion|adoption|utilization|utilisation)/i.test(decl)) return true
  if (/\b(?:coverage|share|accuracy|precision|recall|proportion|adoption rate|utilization rate|utilisation rate)\b[^0-9]{0,24}\d+(?:\.\d+)?\s*%/i.test(decl)) return true
  return /\d+(?:\.\d+)?\s*%\s+(?:of\b|coverage|share|accuracy|precision|recall|proportion)/i.test(String(text || '')) &&
    !/\b(?:reduction|decrease|improvement|faster|increase|growth|cut|savings?)\b/i.test(decl)
}

export function calibrateSuggestedPercentSize(bullets = []) {
  const changes = []
  const out = (Array.isArray(bullets) ? bullets : []).map((b) => {
    if (!b || typeof b !== 'object') return b
    if (b.metricStatus !== 'suggested_unverified') return b
    if (!Array.isArray(b.addedMetrics) || b.addedMetrics.length === 0) return b
    let current = b
    const addedMetrics = [...b.addedMetrics]
    let touched = false
    addedMetrics.forEach((metric, metricIdx) => {
      const declaration = typeof metric === 'string' ? metric : '' // Round73 array metric declaration coercion nahi
      const pct = percentTokens(declaration)[0]
      if (!pct) return
      const oldValue = pct.value
      let band = null
      if (oldValue >= 36 && oldValue <= 50) band = RESCALE_BAND
      else if (oldValue >= 0 && oldValue < 3) band = RAISE_BAND
      else return // 3-35 defendable, >50 existing guard blocks
      // Verified/original protection: same percent in the original
      // bullet means this value may be the candidate's own number.
      const originalPercents = percentTokens(current.original || '')
      if (originalPercents.some((h) => h.value === oldValue)) return
      if (isLevelPercent(declaration, bulletText(current))) return
      const text = bulletText(current)
      if (!percentTokens(text).some((h) => h.value === oldValue)) return
      const newValue = band[hashOf(current.bulletId || declaration) % band.length]
      const newDeclaration = replacePercentValue(
        declaration, oldValue, newValue, { declaration }).text
      addedMetrics[metricIdx] = newDeclaration
      const next = { ...current, addedMetrics }
      // Bullet text fields: one occurrence each (the suggested one).
      for (const field of ['rewritten', 'rewrittenText', 'text']) {
        if (typeof current[field] === 'string' && current[field]) {
          next[field] = replacePercentValue(
            current[field], oldValue, newValue, { declaration }).text
        }
      }
      if (!('rewritten' in next) || !next.rewritten) {
        next.rewritten = replacePercentValue(text, oldValue, newValue, { declaration }).text
      }
      // Prep fields keep basis/verify/defend intact apart from the
      // number itself, so prep disclosure matches shipped text.
      for (const field of ['metricBasis', 'metricVerify', 'metricDefend',
        'metricInterviewQuestion', 'focusNote', 'whyItWorks']) {
        if (typeof current[field] === 'string' && current[field]) {
          next[field] = replacePercentValue(
            current[field].split(declaration).join(newDeclaration),
            oldValue, newValue, { all: true }).text
        }
      }
      const note = `Size calibrated from ${oldValue}% to ${newValue}% into the defendable band; swap in the real number if it differs.`
      const basis = String(next.metricBasis || '').trim()
      if (!basis.includes('Size calibrated from')) {
        next.metricBasis = basis ? `${basis} ${note}` : note
      }
      next.metricStatus = 'suggested_unverified'
      next.needsMetricConfirmation = true
      next.needsConfirmation = true
      current = next
      touched = true
      changes.push({
        bulletId: b.bulletId || null,
        type: 'suggested_percent_rescaled',
        from: oldValue, to: newValue,
        band: band === RESCALE_BAND ? '24-32' : '6-9',
      })
    })
    return touched ? current : b
  })
  return { bullets: out, changes }
}

// ------------------------------------------------- repeated tail dedupe --

function tailTrimCandidate(earlierText, laterText) {
  // Raw later text (bold markers kept, word indices stay valid so
  // head bolding survives the trim exactly as written).
  const laterClean = String(laterText || '')
  const earlierClean = String(earlierText || '').replace(/\*\*/g, '')
  const laterWords = [...laterClean.matchAll(/[A-Za-z0-9][A-Za-z0-9+#.-]*/g)]
    .map((m) => ({ word: m[0].toLowerCase(), index: m.index }))
  const earlierWords = wordList(earlierClean)
  let shared = 0
  while (shared < laterWords.length && shared < earlierWords.length &&
      laterWords[laterWords.length - 1 - shared].word ===
        earlierWords[earlierWords.length - 1 - shared]) {
    shared += 1
  }
  // Repeated tail clause (>= 4 words after the last ,/;) or a
  // shared 5-gram suffix, whichever the text offers.
  if (shared < 5) {
    const clauseCut = Math.max(laterClean.lastIndexOf(','), laterClean.lastIndexOf(';'))
    if (clauseCut < 0) return null
    const tailWords = wordList(laterClean.slice(clauseCut + 1))
    if (tailWords.length < 4 || shared < tailWords.length) return null
    shared = tailWords.length
  }
  if (shared >= laterWords.length) return null // whole bullet repeats: pointer stays
  const tailStartWord = laterWords[laterWords.length - shared]
  const headWords = laterWords.slice(0, laterWords.length - shared)
  if (headWords.length < 4) return null // head must remain a real pointer
  // Trim only at a clause boundary: punctuation/conjunction before
  // the tail, or the tail opens with a gerund/preposition clause.
  const beforeTail = laterClean.slice(0, tailStartWord.index)
  const boundary = /[,;]\s*$/.test(beforeTail) ||
    /\b(?:and|then)\s+$/i.test(beforeTail) ||
    /ing$/i.test(tailStartWord.word) ||
    /^(?:by|with|for|through|via)$/i.test(tailStartWord.word)
  if (!boundary) return null
  const head = beforeTail.replace(/[\s,;]+$/, '').replace(/\s+(?:and|then)$/i, '').trim()
  const tail = laterClean.slice(tailStartWord.index).trim()
  if (head.split(/\s+/).filter(Boolean).length < 4) return null
  return { head, tail, sharedWords: shared }
}

/**
 * Trim a repeated tail clause from a later bullet when the same
 * tail (keywords + proof) already appears in an earlier bullet.
 * Never deletes a bullet; never trims when the tail carries a
 * declared metric/keyword or a number that does not also appear
 * in the remaining head. The pointer (head) always stays.
 */
export function dedupeRepeatedTails(bullets = []) {
  const changes = []
  // Round77: array rewritten bullet passthrough tha — honest empty, asal bullet salamat.
  const list = (Array.isArray(bullets) ? bullets : []).map((b) =>
    b && typeof b === 'object' && !bulletText(b) && ('rewritten' in b || 'rewrittenText' in b || 'text' in b)
      ? { ...b, rewritten: '', rewrittenText: '', text: '' } : b)
  for (let j = 0; j < list.length; j += 1) {
    // Bounded loop to a fixed point (idempotent): after one trim
    // a new repeated tail may surface; at most 3 trims per bullet.
    for (let iter = 0; iter < 3; iter += 1) {
      const later = list[j]
      const laterText = bulletText(later)
      if (!laterText) break
      let best = null
      for (let i = 0; i < j; i += 1) {
        const candidate = tailTrimCandidate(bulletText(list[i]), laterText)
        if (candidate && (!best || candidate.sharedWords > best.candidate.sharedWords)) {
          best = { candidate, earlierIndex: i }
        }
      }
      if (!best) break
      const { head, tail } = best.candidate
      // Repeated part's keywords/proof must appear earlier (true by
      // construction for an exact shared suffix; verified anyway
      // on content tokens so a stopword-only tail never trims).
      const tailTokens = contentTokens(tail)
      const earlierTokens = contentTokens(bulletText(list[best.earlierIndex]))
      if (tailTokens.size < 2 ||
          ![...tailTokens].every((t) => earlierTokens.has(t))) break
      // Never drop a unique number or a declared metric/keyword.
      const headNumbers = new Set(head.match(/\d[\d,.]*\+?%?/g) || [])
      const tailNumbers = tail.match(/\d[\d,.]*\+?%?/g) || []
      if (tailNumbers.some((n) => !headNumbers.has(n))) break
      const declared = (later && typeof later === 'object')
        ? [...(later.addedKeywords || []), ...(later.wovenMissingSkills || [])]
        : []
      if (declared.some((kw) => wordBoundaryIncludes(tail, kw) &&
          !wordBoundaryIncludes(head, kw))) break
      const declaredMetrics = (later && typeof later === 'object' &&
        Array.isArray(later.addedMetrics)) ? later.addedMetrics : []
      if (declaredMetrics.some((metric) => {
        const digits = String(metric).match(/\d[\d,.]*\+?%?/g) || []
        return digits.some((d) => tail.includes(d) && !head.includes(d))
      })) break
      let newText = head
      // A bold span crossing the trim boundary would unbalance
      // markers; markers off, words kept (bolding perfect-or-off).
      if ((newText.match(/\*\*/g) || []).length % 2 === 1) {
        newText = newText.replace(/\*\*/g, '')
      }
      if (/[.!?]\s*$/.test(laterText) && !/[.!?]$/.test(newText)) newText += '.'
      if (!newText || newText === laterText) break
      changes.push({
        bulletId: (later && typeof later === 'object' && later.bulletId) || null,
        type: 'repeated_tail_trimmed',
        earlierBulletId: (list[best.earlierIndex] &&
          typeof list[best.earlierIndex] === 'object' &&
          list[best.earlierIndex].bulletId) || null,
        trimmedWords: best.candidate.sharedWords,
      })
      list[j] = withBulletText(later, newText)
    }
  }
  return { bullets: list, changes, trimmed: changes.length }
}

// ------------------------------------------------- result-first swap --

// Local small map (rewriteGuards verb maps are not exported):
// result gerund/marker -> [present base, past]. "resulting in" /
// "leading to" keep their connector with a tense-correct verb
// ("Resulted in a 27% reduction...") instead of dropping it into
// a noun-phrase fragment.
const RESULT_MARKER_FORMS = {
  reducing: ['Reduce', 'Reduced'],
  increasing: ['Increase', 'Increased'],
  improving: ['Improve', 'Improved'],
  saving: ['Save', 'Saved'],
  cutting: ['Cut', 'Cut'],
  boosting: ['Boost', 'Boosted'],
  achieving: ['Achieve', 'Achieved'],
  delivering: ['Deliver', 'Delivered'],
  enabling: ['Enable', 'Enabled'],
  'resulting in': ['Result in', 'Resulted in'],
  'leading to': ['Lead to', 'Led to'],
}
const RESULT_MARKER_ALT = Object.keys(RESULT_MARKER_FORMS)
  .map((m) => m.replace(' ', '\\s+')).join('|')
const SCALE_WORD_RE = /\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozen|hundred|thousand|million|billion|first|second|third)\b/i
// Common resume opener verbs missing from the rewriteGuards map;
// only used to recognise a finite duty clause, never to rewrite it.
const LOCAL_OPENER_VERBS = new Set([
  'connect', 'connects', 'connected', 'liaise', 'liaises', 'liaised',
  'revamp', 'revamps', 'revamped', 'overhaul', 'overhauls', 'overhauled',
  'unlock', 'unlocks', 'unlocked', 'pair', 'pairs', 'paired',
])

function balancedClause(text) {
  let paren = 0
  let bracket = 0
  let brace = 0
  let quotes = 0
  for (const ch of String(text || '')) {
    if (ch === '(') paren += 1
    else if (ch === ')') paren -= 1
    else if (ch === '[') bracket += 1
    else if (ch === ']') bracket -= 1
    else if (ch === '{') brace += 1
    else if (ch === '}') brace -= 1
    else if (ch === '"') quotes += 1
    if (paren < 0 || bracket < 0 || brace < 0) return false
  }
  const boldMarkers = (String(text || '').match(/\*\*/g) || []).length
  return paren === 0 && bracket === 0 && brace === 0 &&
    quotes % 2 === 0 && boldMarkers % 2 === 0
}

/**
 * First later clause starting with a result marker, at a comma /
 * semicolon boundary (optionally ", and reducing..."). A bare
 * "and <marker>" without punctuation is not a clause boundary —
 * it is as often a compound noun ("budgeting and saving tools")
 * as a clause, so it never swaps. Markers inside parentheses,
 * after "while / without / for" (purpose or simultaneous
 * clauses), or mid-phrase ("error-reducing checks") are not
 * clause starts and never swap either.
 */
function findResultClause(body) {
  let paren = 0
  let bracket = 0
  let brace = 0
  let inQuotes = false
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i]
    if (ch === '"') { inQuotes = !inQuotes; continue }
    if (inQuotes) continue
    if (ch === '(') paren += 1
    else if (ch === ')') paren -= 1
    else if (ch === '[') bracket += 1
    else if (ch === ']') bracket -= 1
    else if (ch === '{') brace += 1
    else if (ch === '}') brace -= 1
    if (paren !== 0 || bracket !== 0 || brace !== 0) continue
    if (ch === ',' || ch === ';') {
      const m = body.slice(i + 1).match(new RegExp(
        `^(\\s*)(\\*\\*)?(?:(and|then)\\s+)?(\\*\\*)?(${RESULT_MARKER_ALT})\\b`, 'i'))
      if (m) {
        return {
          headEnd: i,
          clauseStart: i + 1 + m[0].length - (m[4] ? 2 : 0) - m[5].length,
          marker: m[5].toLowerCase().replace(/\s+/g, ' '),
        }
      }
    }
  }
  return null
}

function openerKind(headPlain) {
  const words = headPlain.match(/[A-Za-z][A-Za-z'-]*/g) || []
  if (words.length === 0) return null
  const first = words[0].toLowerCase()
  if (LOCAL_OPENER_VERBS.has(first)) return 'finite'
  const info = detectVerbTense(first)
  if (info.tense === 'present' || info.tense === 'past' ||
      info.tense === 'either') return 'finite'
  if (info.tense === 'gerund' && info.base) return 'gerund'
  if (/ly$/.test(first) && words[1]) {
    const second = words[1].toLowerCase()
    const secondInfo = detectVerbTense(second)
    if (LOCAL_OPENER_VERBS.has(second) || secondInfo.tense === 'present' ||
        secondInfo.tense === 'past' || secondInfo.tense === 'either') {
      return 'finite'
    }
  }
  return null
}

function lowercaseOpener(clause) {
  const idx = clause.search(/[A-Za-z]/)
  if (idx < 0) return clause
  return clause.slice(0, idx) + clause[idx].toLowerCase() + clause.slice(idx + 1)
}

/**
 * SAFE result-first clause swap. Only when ALL hold:
 * - a later clause starts with a result gerund/marker
 *   (reducing/increasing/improving/saving/cutting/boosting/
 *   achieving/delivering/enabling/resulting in/leading to);
 * - that clause carries a number/%/scale or a clear outcome noun;
 * - the first clause is a duty/action clause (known finite or
 *   gerund opener) with no number and no outcome already — an
 *   already result-first bullet is left unchanged (idempotent).
 * Transform: result clause front with the gerund converted to a
 * tense-correct verb (current role present base, ended/project
 * past), then "; " + the original duty clause whole, opener
 * lowercased; a gerund duty clause becomes "by <gerund>..." only
 * when it has no coordinated finite verb. No word is dropped
 * except the clause connector (comma/semicolon/"and"); numbers,
 * keywords and bold spans move verbatim. Any grammar doubt —
 * unbalanced brackets/bold/quotes, a second sentence, a relative
 * or independent trailing clause, a duty clause ending in a
 * connector — leaves the bullet exactly as written.
 */
export function repairResultFirstText(text = '', { isCurrentRole = false } = {}) {
  const t = typeof text === 'string' ? text : '' // Round73 array bullet coercion se asal result-first rewrite nahi
  const unchanged = (reason) => ({ text: t, changed: false, reason })
  const prefixMatch = t.match(/^(\s*(?:[-•·▪◦*–—>»]\s+)?)([\s\S]*)$/)
  const prefix = prefixMatch ? prefixMatch[1] : ''
  let body = (prefixMatch ? prefixMatch[2] : t).trim()
  if (!body || /\.\.\.$/.test(body) || /[!?]$/.test(body)) {
    return unchanged('terminal_punctuation')
  }
  const terminal = body.endsWith('.') ? '.' : ''
  if (terminal) body = body.slice(0, -1).trim()
  if (/[.!?]\s+[A-Z]/.test(body.replace(/\*\*/g, ''))) {
    return unchanged('multiple_sentences')
  }
  if (isResultFirstText(body)) return unchanged('already_result_first')
  const found = findResultClause(body)
  if (!found) return unchanged('no_result_clause')
  const head = body.slice(0, found.headEnd).trim()
  const result = body.slice(found.clauseStart).trim()
  const headPlain = head.replace(/\*\*/g, '')
  const resultPlain = result.replace(/\*\*/g, '')
  if (!head || !result) return unchanged('empty_clause')
  if (!balancedClause(head) || !balancedClause(result)) {
    return unchanged('unbalanced_clause')
  }
  // First clause: duty/action, no number/scale, no outcome yet.
  const firstSegment = headPlain.split(/[,;]/)[0]
  if (/\d|%|\$/.test(firstSegment) || SCALE_WORD_RE.test(firstSegment) ||
      /(?:^|\s)X(?:\s|%|$)/.test(firstSegment)) {
    return unchanged('first_clause_has_number')
  }
  if (OUTCOME_RE.test(firstSegment)) return unchanged('first_clause_has_outcome')
  const kind = openerKind(headPlain)
  if (!kind) return unchanged('unknown_opener')
  const headWords = headPlain.match(/[A-Za-z][A-Za-z'-]*/g) || []
  if (headWords.length < 2) return unchanged('head_too_short')
  const headLastWord = headWords[headWords.length - 1].toLowerCase()
  if (['and', 'or', 'to', 'for', 'with', 'by', 'using', 'the', 'a', 'an',
    'of', 'in', 'on', 'without', 'while', 'then'].includes(headLastWord)) {
    return unchanged('head_ends_in_connector')
  }
  // Result clause: number/%/scale or a clear outcome noun.
  const hasScale = /\d|%|\$/.test(resultPlain) || SCALE_WORD_RE.test(resultPlain) ||
    /\bX\s*%/.test(resultPlain)
  if (!hasScale && !OUTCOME_NOUN_RE.test(resultPlain)) {
    return unchanged('result_clause_no_outcome')
  }
  const resultMatch = result.match(new RegExp(
    `^(\\*\\*)?(${RESULT_MARKER_ALT})(\\*\\*)?\\s+([\\s\\S]+)$`, 'i'))
  if (!resultMatch) return unchanged('result_clause_shape')
  const marker = resultMatch[2].toLowerCase().replace(/\s+/g, ' ')
  if (marker !== found.marker) return unchanged('marker_mismatch')
  const resultRestPlain = resultMatch[4].replace(/\*\*/g, '').trim()
  const restFirstWord = (resultRestPlain.match(/^[A-Za-z][A-Za-z'-]*/) || [''])[0]
    .toLowerCase()
  if (!restFirstWord || ['by', 'to', 'for', 'without', 'while'].includes(restFirstWord)) {
    return unchanged('result_clause_no_object')
  }
  if (detectVerbTense(restFirstWord).tense === 'gerund') {
    return unchanged('result_object_gerund')
  }
  // Trailing segments inside the result clause must stay attached
  // to it after the move: noun lists, tool/mechanism phrases and
  // participle clauses are safe; relative clauses, pronoun
  // subjects and independent finite clauses are not.
  const trailingSegments = resultPlain.split(/[,;]/).slice(1)
  for (const segment of trailingSegments) {
    const seg = segment.trim()
    if (!seg) return unchanged('empty_trailing_segment')
    const segWords = seg.match(/[A-Za-z][A-Za-z'-]*/g) || []
    const segFirst = (segWords[0] || '').toLowerCase()
    if (['which', 'who', 'whom', 'whose', 'where', 'when', 'that', 'it',
      'they', 'this', 'these', 'those', 'he', 'she'].includes(segFirst)) {
      return unchanged('trailing_relative_clause')
    }
    if (['and', 'but', 'or'].includes(segFirst)) {
      const next = (segWords[1] || '').toLowerCase()
      const nextInfo = detectVerbTense(next)
      if (nextInfo.tense === 'gerund' || nextInfo.tense === 'past' ||
          (nextInfo.tense === 'present' && next === nextInfo.base)) {
        return unchanged('trailing_independent_clause')
      }
    } else {
      const segInfo = detectVerbTense(segFirst)
      if (segInfo.tense === 'past' ||
          (segInfo.tense === 'present' && segFirst === segInfo.base)) {
        return unchanged('trailing_finite_clause')
      }
    }
  }
  // A gerund duty clause joins with "by ..." only when no
  // coordinated finite verb would break the parallelism.
  if (kind === 'gerund') {
    for (const m of headPlain.matchAll(/\band\s+([A-Za-z][A-Za-z'-]*)/gi)) {
      const word = m[1].toLowerCase()
      const info = detectVerbTense(word)
      if (info.tense === 'past' ||
          (info.tense === 'present' && word === info.base)) {
        return unchanged('gerund_head_coordinated_finite')
      }
    }
    for (const segment of headPlain.split(/[,;]/).slice(1)) {
      const segWords = (segment.match(/[A-Za-z][A-Za-z'-]*/g) || [])
        .map((w) => w.toLowerCase())
      const segVerb = ['and', 'then'].includes(segWords[0]) ? segWords[1] : segWords[0]
      const segInfo = detectVerbTense(segVerb || '')
      if (segInfo.tense === 'past' ||
          (segInfo.tense === 'present' && segVerb === segInfo.base)) {
        return unchanged('gerund_head_coordinated_finite')
      }
    }
  }
  const verb = RESULT_MARKER_FORMS[marker][isCurrentRole ? 0 : 1]
  const newResult = `${resultMatch[1] || ''}${verb}${resultMatch[3] || ''} ` +
    resultMatch[4].trim()
  const out = kind === 'gerund'
    ? `${prefix}${newResult} by ${lowercaseOpener(head)}${terminal}`
    : `${prefix}${newResult}; ${lowercaseOpener(head)}${terminal}`
  if (out === t) return unchanged('no_change')
  return { text: out, changed: true, marker, verb }
}

export function repairResultFirstOrder(bullets = []) {
  const changes = []
  const out = (Array.isArray(bullets) ? bullets : []).map((b) => {
    const text = bulletText(b)
    if (!text) return b
    const isCurrentRole = Boolean(b && typeof b === 'object' &&
      b.isCurrentRole && b.section !== 'projects')
    const repaired = repairResultFirstText(text, { isCurrentRole })
    if (!repaired.changed) return b
    changes.push({
      bulletId: (b && typeof b === 'object' && b.bulletId) || null,
      type: 'result_first_swapped', marker: repaired.marker, verb: repaired.verb,
    })
    return withBulletText(b, repaired.text)
  })
  return { bullets: out, changes }
}

// ------------------------------------------------------------ combined --

/**
 * Full refinement pass: duty openers -> suggested-percent size ->
 * repeated-tail dedupe -> result-first clause swap -> audit of
 * the result. Dedupe runs before the swap so a swapped duty
 * clause can never become a trimmable tail. Idempotent. Caller
 * wraps fail-open; on any throw the caller ships the unrefined
 * bullets (USP untouched either way).
 */
export function applyRefinementGuards(bullets = [], { summary = '', categorizedSkills = null } = {}) {
  const duty = repairDutyOpeners(bullets)
  const metric = calibrateSuggestedPercentSize(duty.bullets)
  const dedupe = dedupeRepeatedTails(metric.bullets)
  const resultFirst = repairResultFirstOrder(dedupe.bullets)
  return {
    bullets: resultFirst.bullets,
    changes: [...duty.changes, ...metric.changes, ...dedupe.changes,
      ...resultFirst.changes],
    audit: auditRefinement(resultFirst.bullets, summary, categorizedSkills),
  }
}

export default {
  auditRefinement,
  dedupeRepeatedTails,
  calibrateSuggestedPercentSize,
  repairDutyOpenerText,
  repairDutyOpeners,
  repairResultFirstText,
  repairResultFirstOrder,
  applyRefinementGuards,
}
