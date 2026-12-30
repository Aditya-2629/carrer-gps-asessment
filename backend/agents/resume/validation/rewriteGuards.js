/**
 * Rewrite Guards — deterministic checks for the resume rewrite pass.
 *
 * Division of labour (agreed design):
 *   code  = supplies information (buildRewriteBrief) + catches mistakes
 *           (checkRewrite). Code never writes resume text.
 *   model = thinks and writes (fullResumeRewrite prompt, kept light).
 *   critic= final LLM check (rewriteCritic.js); issues go back to the
 *           model in one specific-feedback retry round.
 *
 * Every issue is { type, severity: 'error'|'review', bulletId, detail, fix }.
 * 'error'  = objectively wrong (wrong tense, dropped section/number,
 *            invented experience/YOE, unflagged metric) -> retry the model.
 * 'review' = code cannot be sure (skill may or may not make sense here,
 *            generic phrasing) -> handed to the critic to adjudicate and
 *            surfaced to admin; never silently "fixed" by regex.
 *
 * Pure module: no LLM, no I/O. Safe to unit-test offline.
 */

import {
  fractionClaimsIn, parseFractionDeclaration, isQualityMetricBasis,
} from '../bulletEngine/fractionClaims.js'
import { checkSummaryVoiceOutput, measureMachineTell } from '../synthesis/summaryVoice27Dec.js'
import { measureSummaryCoverage } from '../synthesis/summaryCritic27Dec.js'
import { checkBaselineMath, detectVaguePercent, extractBaselinePair } from './baselineMetric27Dec.js'
import { checkLabelRule, checkWeakSuggestedRule, checkFraudMetricRule } from './qualityRules27Dec.js'
import { repairWordFormGarble, nounCompoundSubjectOpener, NOUN_COMPOUND_GARBLE } from './dictionaryRepair.js'
import { placeholderHits } from '../../../utils/placeholderGuard.js'
// Round69: array/object String() coercion se asal fake/crash nahi
const s69=(v)=>typeof v==='string'?v:(typeof v==='number'&&Number.isFinite(v)?String(v):'')

// ---------------------------------------------------------------- verbs --
// present base -> past. Irregulars first (went/did/has/built/led/...),
// then common regular resume verbs. Gerunds are derived, with explicit
// overrides where derivation is wrong.
const IRREGULAR_VERBS = {
  be: 'was', have: 'had', do: 'did', go: 'went', run: 'ran', write: 'wrote',
  build: 'built', lead: 'led', drive: 'drove', meet: 'met', catch: 'caught',
  teach: 'taught', bring: 'brought', take: 'took', make: 'made', give: 'gave',
  find: 'found', keep: 'kept', hold: 'held', set: 'set', cut: 'cut',
  put: 'put', read: 'read', send: 'sent', spend: 'spent', grow: 'grew',
  know: 'knew', show: 'showed', choose: 'chose', speak: 'spoke',
  break: 'broke', win: 'won', lose: 'lost', pay: 'paid', sell: 'sold',
  tell: 'told', think: 'thought', buy: 'bought', seek: 'sought',
  deal: 'dealt', mean: 'meant', leave: 'left', feel: 'felt', stand: 'stood',
  understand: 'understood', become: 'became', begin: 'began', rise: 'rose',
  fall: 'fell', draw: 'drew', throw: 'threw', oversee: 'oversaw',
  undertake: 'undertook', rewrite: 'rewrote', troubleshoot: 'troubleshot',
  forecast: 'forecast', spread: 'spread', shut: 'shut', split: 'split',
  hit: 'hit', let: 'let', cost: 'cost', arise: 'arose', bear: 'bore',
  bind: 'bound', feed: 'fed', fight: 'fought', flee: 'fled', forbid: 'forbade',
  forget: 'forgot', freeze: 'froze', hang: 'hung', hear: 'heard',
  hide: 'hid', lay: 'laid', lend: 'lent', light: 'lit', ride: 'rode',
  ring: 'rang', shake: 'shook', shine: 'shone', shoot: 'shot',
  sing: 'sang', sink: 'sank', sit: 'sat', sleep: 'slept', slide: 'slid',
  steal: 'stole', stick: 'stuck', strike: 'struck', swear: 'swore',
  sweep: 'swept', swim: 'swam', swing: 'swung', tear: 'tore',
  wake: 'woke', wear: 'wore', withdraw: 'withdrew', withhold: 'withheld',
  get: 'got', come: 'came', see: 'saw', say: 'said', sell_: 'sold',
}

const REGULAR_VERBS = [
  'analyze', 'analyse', 'organise', 'optimise', 'utilise', 'summarise', 'assess', 'audit', 'automate', 'accelerate', 'achieve', 'adapt',
  'administer', 'advise', 'align', 'allocate', 'answer', 'apply', 'approve',
  'architect', 'arrange', 'assemble', 'assign', 'assist', 'author', 'benchmark',
  'calculate', 'capture', 'catalog', 'clarify', 'classify', 'clean', 'close',
  'coach', 'collaborate', 'collect', 'compile', 'complete', 'configure',
  'consolidate', 'consult', 'convert', 'coordinate', 'create', 'debug',
  'define', 'deliver', 'demonstrate', 'deploy', 'design', 'develop',
  'diagnose', 'document', 'draft', 'elicit', 'eliminate', 'enable',
  'engineer', 'enhance', 'ensure', 'establish', 'evaluate', 'examine',
  'execute', 'expand', 'extract', 'facilitate', 'finalize', 'formulate',
  'gather', 'generate', 'govern', 'handle', 'identify', 'implement',
  'improve', 'increase', 'influence', 'ingest', 'install', 'integrate',
  'introduce', 'investigate', 'launch', 'leverage', 'maintain', 'manage',
  'map', 'migrate', 'model', 'modernize', 'monitor', 'negotiate',
  'normalize', 'onboard', 'operate', 'optimize', 'orchestrate', 'organize',
  'own', 'parse', 'partner', 'perform', 'plan', 'prepare', 'present',
  'prioritize', 'process', 'produce', 'profile', 'program', 'prototype',
  'provide', 'publish', 'quantify', 'query', 'raise', 'recommend',
  'reconcile', 'redesign', 'reduce', 'refactor', 'release', 'replace',
  'report', 'research', 'resolve', 'review', 'save', 'scale', 'schedule',
  'secure', 'select', 'ship', 'simplify', 'spearhead', 'standardize',
  'streamline', 'strengthen', 'structure', 'study', 'support', 'test',
  'track', 'train', 'transform', 'translate', 'triage', 'tune', 'unify',
  'update', 'upgrade', 'use', 'utilize', 'validate', 'verify', 'visualize',
  'work', 'check', 'compare', 'complete', 'conduct', 'contribute',
  'decrease', 'decrease', 'define', 'derive', 'detail', 'determine',
  'direct', 'discover', 'discuss', 'distribute', 'edit', 'educate',
  'engage', 'estimate', 'exceed', 'explain', 'explore', 'extend',
  'follow', 'form', 'guide', 'help', 'hire', 'implement', 'initiate',
  'inspect', 'instruct', 'interview', 'introduce', 'invent', 'issue',
  'join', 'label', 'list', 'load', 'locate', 'log', 'mentor', 'merge',
  'modify', 'move', 'observe', 'obtain', 'offer', 'open', 'order',
  'organize', 'participate', 'pass', 'pick', 'place', 'play', 'predict',
  'prevent', 'print', 'propose', 'protect', 'prove', 'pull', 'push',
  'reach', 'receive', 'record', 'recruit', 'refer', 'register', 'remove',
  'repair', 'repeat', 'represent', 'request', 'require', 'respond',
  'restore', 'retain', 'retrieve', 'return', 'roll', 'route', 'search',
  'serve', 'share', 'sign', 'solve', 'sort', 'specify', 'start', 'state',
  'submit', 'succeed', 'suggest', 'summarize', 'supervise', 'supply',
  'survey', 'sustain', 'target', 'trace', 'transfer', 'treat', 'trigger',
  'troubleshoot', 'turn', 'type', 'upgrade', 'validate', 'visit', 'watch',
  'weave', 'wrap', 'yield', 'champion', 'pioneer', 'evangelize', 'quarterback',
  'spearhead', 'oversee', 'supervise', 'administer', 'facilitate', 'coordinate',
  'streamline', 'modernize', 'digitize', 'centralize', 'consolidate', 'prioritize',
  'troubleshoot', 'debug', 'refactor', 'migrate', 'integrate', 'automate',
  'negotiate', 'mediate', 'arbitrate', 'forecast', 'budget', 'audit', 'inspect',
  'script', 'segment', 'tune', 'gather', 'consolidate', 'query', 'slash', 'free',
  'diagnose', 'remediate', 'harden', 'provision', 'deploy', 'monitor', 'triage',
  // Domain regular verbs (25 Dec 2026 refinement): reconcile was
  // already listed above; these neighbours were missing, so a
  // present-tense "adjudicates / enrolls / backfills" secondary in
  // an ended role read as unknown and escaped checker + repair.
  // Noun-ambiguous forms (code/chart/invoice/screen/match/cache/
  // index) stay out on purpose: a noun list must not read as a
  // finite verb. British -ise twins of listed -ize verbs included.
  'adjudicate', 'enroll', 'offboard', 'authorize', 'authenticate',
  'cleanse', 'deduplicate', 'enrich', 'tokenize',
  'anonymize', 'deidentify', 'backfill', 'reprocess', 'synchronize',
  'replicate', 'encrypt',
  'decrypt', 'expire', 'renew', 'deny',
  'certify', 'attest', 'endorse', 'retire', 'decommission', 'deprovision', 'reconfigure', 'calibrate',
  'populate', 'settle', 'accrue', 'amortize', 'depreciate',
  'capitalize', 'disburse', 'reimburse', 'appraise',
  'promote', 'terminate', 'acquire', 'activate', 'curate', 'annotate',
  'transcribe', 'interpret', 'revise', 'illustrate', 'animate',
  'subscribe', 'qualify', 'operationalize', 'monetize',
  'commercialize', 'productize', 'democratize', 'reprioritize',
  'deprioritize', 'categorize', 'customize', 'sanitize', 'serialize',
  'deserialize', 'uncover', 'pinpoint', 'isolate',
  'contain', 'recover', 'detect', 'mitigate', 'escalate',
  'deescalate', 'visualise', 'normalise', 'categorise',
  'prioritise', 'centralise', 'digitise', 'customise', 'localise',
  'itemise', 'sanitise', 'tokenise', 'serialise', 'anonymise',
  'standardise',
]

function regularPast(base) {
  if (/[^aeiou]y$/.test(base)) return `${base.slice(0, -1)}ied`
  if (/e$/.test(base)) return `${base}d`
  if (/^(ship|stop|plan|map|drop|log|wrap|grab|scan|tag|trim|step|chat|plot|spot|set_)$/.test(base)) {
    return `${base}${base.slice(-1)}ed`
  }
  return `${base}ed`
}

function gerundOf(base) {
  if (/ie$/.test(base)) return `${base.slice(0, -2)}ying`
  if (/[^aeiou]e$/.test(base) && !/^(be|see)$/.test(base)) return `${base.slice(0, -1)}ing`
  if (/^(ship|stop|plan|map|drop|log|wrap|grab|scan|tag|trim|run|set|cut|put|hit|get|sit|swim|begin|forget)$/.test(base)) {
    return `${base}${base.slice(-1)}ing`
  }
  return `${base}ing`
}

const PRESENT_TO_PAST = new Map()
const PAST_TO_BASE = new Map()
const GERUND_TO_BASE = new Map()
for (const [base, past] of Object.entries(IRREGULAR_VERBS)) {
  const cleanBase = base.replace(/_$/, '')
  PRESENT_TO_PAST.set(cleanBase, past)
  if (!PAST_TO_BASE.has(past)) PAST_TO_BASE.set(past, cleanBase)
  GERUND_TO_BASE.set(gerundOf(cleanBase), cleanBase)
}
for (const base of REGULAR_VERBS) {
  if (PRESENT_TO_PAST.has(base)) continue
  const past = regularPast(base)
  PRESENT_TO_PAST.set(base, past)
  if (!PAST_TO_BASE.has(past)) PAST_TO_BASE.set(past, base)
  GERUND_TO_BASE.set(gerundOf(base), base)
}
// Auxiliaries / third person forms that can open a bullet.
const AUX_PRESENT = new Set(['has', 'have', 'is', 'are', 'does', 'goes'])
const AUX_PAST = new Set(['had', 'was', 'were', 'did', 'went'])
const SAME_FORM = new Set(['cut', 'set', 'put', 'read', 'hit', 'let', 'cost', 'spread', 'shut', 'split', 'forecast'])

/** Classify one word's verb tense. Unknown words stay unknown — code does not guess. */
export function detectVerbTense(rawWord = '') {
  const word = s69(rawWord).toLowerCase().replace(/[^a-z'-]/g, '')
  if (!word) return { tense: 'unknown', base: null, word }
  if (AUX_PRESENT.has(word)) return { tense: 'present', base: word === 'has' || word === 'have' ? 'have' : word, word }
  if (AUX_PAST.has(word)) return { tense: 'past', base: PAST_TO_BASE.get(word) || word, word }
  if (SAME_FORM.has(word)) return { tense: 'either', base: word, word }
  if (PRESENT_TO_PAST.has(word)) return { tense: 'present', base: word, word }
  if (PAST_TO_BASE.has(word)) return { tense: 'past', base: PAST_TO_BASE.get(word), word }
  if (GERUND_TO_BASE.has(word)) return { tense: 'gerund', base: GERUND_TO_BASE.get(word), word }
  // Third-person singular present of a known verb: builds, leads, manages.
  if (/s$/.test(word)) {
    const candidates = [word.slice(0, -1), word.replace(/ies$/, 'y'), word.replace(/es$/, '')]
    for (const c of candidates) {
      if (PRESENT_TO_PAST.has(c)) return { tense: 'present', base: c, word }
    }
  }
  // Regular -ed / -ing of an unlisted verb: morphology is still evidence.
  if (/[^aeiou]ied$/.test(word) && word.length > 4) return { tense: 'past', base: `${word.slice(0, -3)}y`, word }
  if (/ed$/.test(word) && word.length > 4 && !/^(red|bed|seed|speed|indeed)$/.test(word)) {
    return { tense: 'past', base: word.slice(0, -2), word }
  }
  if (/ing$/.test(word) && word.length > 5 && !/^(king|ring|string|thing|during|morning|evening|training|reporting|testing|engineering|marketing|modeling|modelling|learning|planning|staffing|onboarding|operating|understanding|outstanding|remaining|following|including|according|regarding|concerning|pending|existing|leading|managing|consulting|accounting|financing|advertising|publishing|manufacturing|processing|monitoring|troubleshooting|debugging|refactoring|provisioning|hiring|screening|interviewing|mentoring|coaching|budgeting|forecasting|auditing|compliance|governance)$/.test(word)) {
    return { tense: 'gerund', base: word.slice(0, -3), word }
  }
  return { tense: 'unknown', base: null, word }
}

function firstWord(text) {
  return stripBulletMarker(text).match(/^([A-Za-z][A-Za-z'-]*)/)?.[1] || ''
}

/**
 * Strip a leading list marker ("- Built…", "• Build…", "– Built…",
 * "1. Built…", "-Built…") before verb/tense analysis. Hyphen-bullet
 * resumes reached the bullet engine with the marker still attached and
 * the opener read as unknown tense, so a present-tense rewrite in a
 * past role passed every guard (break-test round B, 22 Dec 2026).
 * A leading minus before a digit ("-5% errors") is a number, not a
 * marker, and is never stripped.
 */
export function stripBulletMarker(text) {
  return foldUnicode(text).trim()
    .replace(/^(?:[-•·▪◦*–—>»]\s+|[-•·▪◦*–—>»](?=[A-Za-z])|\d{1,2}[.)]\s+)/, '')
    .trim()
}

/**
 * Tense issues for one bullet. expected: 'present' (current role) or
 * 'past' (ended role / project). Checks the opener plus coordinated
 * secondary verbs ("Built X and reviewed Y", "Build X, validating Y").
 * Infinitives ("to build") and "by <gerund>" mechanism clauses are legal
 * in both tenses and are not flagged.
 */
export function checkBulletTense(text, expected, bulletId = null) {
  const issues = []
  const clean = stripBulletMarker(text)
  if (!clean || (expected !== 'present' && expected !== 'past')) return issues
  // Parenthetical step lists ("LangGraph workflow (retrieve, check
  // relevance, generate, fall back...)") name workflow steps, not finite
  // verbs: scanning them flags correct past-tense bullets as present.
  const scanText = clean.replace(/\([^)]*\)/g, ' ')
  const opener = firstWord(clean)
  const openerInfo = detectVerbTense(opener)
  // Unknown opener in third-person -s form ("Champions", "Quarterbacks")
  // is present tense morphology even when the verb is unlisted.
  if (openerInfo.tense === 'unknown' && expected === 'past' &&
      /^[A-Z][a-z]{3,}s$/.test(opener) && !/(ss|us|is|ics)$/i.test(opener)) {
    issues.push({
      type: 'tense', severity: 'error', bulletId,
      detail: `Opener "${opener}" is present tense (third-person -s form) but this role needs past tense.`,
      fix: `Change only the opener "${opener}" to its past-tense form; touch no other word, number or tool.`,
    })
  }
  if (/^(?:responsible\s+for|worked\s+on|helped\s+with|involved\s+in|tasked\s+with)\b/i.test(clean)) {
    issues.push({
      type: 'weak_opener', severity: 'review', bulletId,
      detail: `Weak opener "${clean.split(/\s+/).slice(0, 2).join(' ')}" hides what the candidate actually did.`,
      fix: 'Open with the concrete action verb matching the original work.',
    })
  }
  // Lane D: the fix names the exact verb span, never a generic
  // "rewrite throughout" brief (dictionary repair runs first in the
  // pipeline; only verbs it could not fix reach the writer).
  const push = (detail, verb) => issues.push({
    type: 'tense', severity: 'error', bulletId,
    detail, fix: `Change only "${verb}" to its ${expected}-tense form (role is ${expected === 'present' ? 'current' : 'ended'}); touch no other word, number or tool.`,
  })
  if (openerInfo.tense !== 'unknown' && openerInfo.tense !== 'either' && openerInfo.tense !== expected) {
    push(`Opener "${opener}" is ${openerInfo.tense} tense but this role needs ${expected} tense.`, opener)
  }
  // Coordinated secondary verbs.
  const secondaryRe = /(?:,\s*(?:and|then)\s+|\b(?:and|then)\s+|;\s*|,\s+)([a-z][a-z'-]*)\b/gi
  let m
  while ((m = secondaryRe.exec(scanText)) !== null) {
    // All-caps acronyms are nouns, never finite verbs: "Managed DEV,
    // SIT and UAT releases" flagged SIT as present tense live
    // (Alekya, 25 Dec 2026 qualityGate false positive).
    if (/^[A-Z]{2,}$/.test(m[1])) continue
    // Hyphenated compound adjectives ("JWT-based", "role-based",
    // "WCAG-compliant") and adjectival participles before a noun
    // ("expired JWT tokens") are not finite past-tense verbs.
    if (/^[a-z]+-(?:based|driven|compliant|facing|oriented|led|focused)$/i.test(m[1])) continue
    if (/^(?:expired|dedicated|advanced|detailed|related|associated|specified|approved|expected)$/i.test(m[1]) &&
        !/\b(?:and|then)\s+$/i.test(m[0])) continue
    const before = scanText.slice(Math.max(0, m.index - 40), m.index)
    if (/\bto\s+(?:[a-z]+\s+){0,3}$/i.test(before)) continue // infinitive chain
    // Longer infinitive chain: "to improve report accuracy and consistency
    // and support recommendations" / "to capture requirements, prepare
    // BRDs, and define mappings" — coordinated base verb still belongs to
    // the infinitive, not finite present tense (real-resume FP).
    const clauseBefore = scanText.slice(Math.max(0, m.index - 140), m.index)
    if (expected === 'past' && /\bto\s+[a-z]+\b[^.;]*$/.test(clauseBefore) &&
        !/\b(?:and|then)\s+[a-z]+(?:ed|ied)\b[^.;]*$/.test(clauseBefore)) continue
    // Hyphenated compounds after "and" ("client-facing", "value-based")
    // are adjectives, not finite verbs; flagging them as tense errors
    // made clean current-role bullets fail (Sanjana test, 22 Dec 2026).
    if (m[1].includes('-')) continue
    const info = detectVerbTense(m[1])
    if (info.tense === 'unknown' || info.tense === 'either') continue
    // Noun use after "and": "analyses and reports in Tableau",
    // "privacy and audit readiness" — a verb-shaped noun followed by a
    // preposition or an abstract noun is not a coordinated verb.
    const afterWord = scanText.slice(m.index + m[0].length).trim().match(/^([A-Za-z]+)/)?.[1]?.toLowerCase() || ''
    if (/^(?:in|for|on|to|with|of|readiness|assurance|compliance|governance|quality|management|support|services?)$/.test(afterWord) &&
        !/^(?:and|then)\s/i.test(m[0].replace(/^,\s*/, '')) === false) {
      // only skip when the "verb" cannot be finite here: third-person -s
      // form or base form directly naming a noun phrase
      if (info.tense === 'present') continue
    }
    // A gerund after "and" is only wrong when the opener is a finite verb
    // in the other style ("Build X and validating Y" / "Built X, validating Y"
    // is actually fine as a participle clause, so only flag present-role mix).
    if (info.tense === 'gerund') {
      const viaCommaOnly = /^,\s/.test(m[0]) && !/\b(?:and|then)\b/i.test(m[0])
      // Coordinated participle clause: ", improving X and bringing Y
      // down" — the "and <gerund>" continues the comma-opened participle
      // clause and is correct English in both tenses (real-resume false
      // positive, 22 Dec 2026). Only a bare "Build X and validating Y"
      // with no participle clause before it is a tense mix.
      const participleClauseOpen = /,\s+[a-z]+ing\b/i.test(scanText.slice(0, m.index))
      // Noun gerund: "Streamline issue investigation and reporting by
      // reviewing..." — reporting names the work, not a finite verb.
      const gerundNounUse = /^(?:by|for|of|in|on|with|operations|process|processes|program|programme|systems|data|reporting|management|support|services|activities|workflows|pipeline|pipelines)$/.test(afterWord) ||
        (/^(?:onboarding|hiring|training|recruiting|planning|scheduling|reporting)$/i.test(m[1]) &&
          /^[a-z]+$/.test(afterWord) && !/^(?:and|then|to|for|with)$/.test(afterWord))
      if (!viaCommaOnly && !participleClauseOpen && !gerundNounUse && expected === 'present' && openerInfo.tense === 'present') {
        push(`Secondary verb "${m[1]}" is a gerund mixed with present-tense opener "${opener}".`, m[1])
      }
      continue
    }
    if (info.tense !== expected) {
      push(`Secondary verb "${m[1]}" is ${info.tense} tense but this role needs ${expected} tense.`, m[1])
    }
  }
  return issues
}

/**
 * Deterministic tense repair (RERATE2: codeChecks passed 0/100 users —
 * tense errors went to a model fix round and shipped anyway when the
 * fix did not land). Known verb forms only: opener + coordinated
 * secondary verbs convert to the role's tense; infinitives, gerund
 * participle clauses, hyphenated adjectives and noun uses are left
 * alone. This is morphology, not rewriting — facts/numbers untouched.
 *
 * Refinement (25 Dec 2026): repair must cover exactly what
 * checkBulletTense flags, or the checker fails text the repair just
 * "fixed" and the ship gate blocks a bullet code could have healed.
 * Secondary scan therefore reuses the checker's pattern (comma-only,
 * semicolon, and/then) with the same skip guards (acronyms,
 * hyphenated adjectives, infinitive chains, noun uses, participle
 * clauses, parenthetical step lists). Gerund opener -> base in a
 * current role (Building -> Build) and -> past in an ended role
 * (Building -> Built); a flagged secondary gerund in a current role
 * -> base (and validating -> and validate), while a legal participle
 * clause (", reducing errors by 20%") is never touched in either
 * tense. Third-person -s -> past via detectVerbTense().base
 * (manages -> managed, reconciles -> reconciled). Unknown verbs are
 * never guessed: they stay flagged and the ship gate is the backstop.
 */
export function repairBulletTense(text = '', expected = 'present') {
  let t = String(text || '')
  if (!t || (expected !== 'present' && expected !== 'past')) return t
  // Word-form garble first (verify5): inflected noun modifier ->
  // noun compound ("codes splitting" -> "code splitting", "peer
  // coded reviews" -> "peer code reviews") before tense conversion
  // can re-inflect it ("and tests coverage" -> tested coverage).
  t = repairWordFormGarble(t).text
  const AUX_TO_PAST = { has: 'had', have: 'had', is: 'was', are: 'were', does: 'did', goes: 'went' }
  const AUX_TO_PRESENT = { had: 'has', was: 'is', were: 'are', did: 'does', went: 'goes' }
  const convert = (word) => {
    const low = word.toLowerCase()
    if (SAME_FORM.has(low)) return null
    const info = detectVerbTense(low)
    if (expected === 'present') {
      if (AUX_TO_PRESENT[low]) return AUX_TO_PRESENT[low]
      // Gerund -> base (known gerunds only; morphology guesses for
      // unlisted -ing words are not converted).
      if (info.tense === 'gerund') return GERUND_TO_BASE.get(low) || null
      const base = PAST_TO_BASE.get(low)
      if (base) return base
      // Regular -ed of a known-shape verb: partnered->partner,
      // reduced->reduce (base must be a plausible resume verb stem).
      if (/ied$/.test(low) && low.length > 4) return `${low.slice(0, -3)}y`
      if (/ed$/.test(low) && low.length > 4 && !/^(used|based|related|advanced|detailed|expected|specified|approved|associated|dedicated|expired)$/.test(low)) {
        const stem = low.slice(0, -2)
        const stemE = `${stem}e`
        if (PRESENT_TO_PAST.has(stem)) return stem
        if (PRESENT_TO_PAST.has(stemE)) return stemE
        // Doubled consonant: shipped->ship, planned->plan.
        if (/(.)\1$/.test(stem) && PRESENT_TO_PAST.has(stem.slice(0, -1))) return stem.slice(0, -1)
        return null // unknown verb: do not guess
      }
      return null
    }
    // expected past.
    if (AUX_TO_PAST[low]) return AUX_TO_PAST[low]
    if (info.tense === 'gerund') {
      const base = GERUND_TO_BASE.get(low)
      return base ? (PRESENT_TO_PAST.get(base) || null) : null
    }
    if (PAST_TO_BASE.has(low)) return null
    // Base or third-person -s of a known verb: manage/manages ->
    // managed. detectVerbTense().base resolves the -s form.
    if (info.tense === 'present' && info.base) return PRESENT_TO_PAST.get(info.base) || null
    return PRESENT_TO_PAST.get(low) || null
  }
  const capLike = (orig, next) => /^[A-Z]/.test(orig)
    ? next.charAt(0).toUpperCase() + next.slice(1) : next
  // Opener (marker-aware, same first word the checker judges).
  t = t.replace(/^(\s*(?:[-\u2022\u00b7\u25aa\u25e6*\u2013\u2014>\u00bb]\s+)?)([A-Za-z][A-Za-z'-]*)/, (m, pre, word) => {
    if (nounCompoundSubjectOpener(t)) return m // "Code splitting reduced ..."
    const info = detectVerbTense(word)
    if (info.tense === 'unknown' || info.tense === 'either' || info.tense === expected) return m
    const next = convert(word)
    return next && next !== word.toLowerCase() ? pre + capLike(word, next) : m
  })
  // Secondary verbs: the checker's exact pattern + skip guards.
  // Parenthetical step lists are masked (same length, indices stay
  // valid) so workflow-step names inside "(retrieve, check, ...)"
  // are never converted, exactly as the checker never flags them.
  const masked = t.replace(/\([^)]*\)/g, (g) => ' '.repeat(g.length))
  const openerInfo = detectVerbTense(firstWord(t))
  const secondaryRe = /(?:,\s*(?:and|then)\s+|\b(?:and|then)\s+|;\s*|,\s+)([a-z][a-z'-]*)\b/gi
  const edits = []
  let m
  while ((m = secondaryRe.exec(masked)) !== null) {
    const word = m[1]
    const wordIndex = m.index + m[0].length - word.length
    if (/^[A-Z]{2,}$/.test(word)) continue // acronym noun (DEV, SIT, UAT)
    if (/^[a-z]+-(?:based|driven|compliant|facing|oriented|led|focused)$/i.test(word)) continue
    if (/^(?:expired|dedicated|advanced|detailed|related|associated|specified|approved|expected)$/i.test(word) &&
        !/\b(?:and|then)\s+$/i.test(m[0])) continue
    const before = masked.slice(Math.max(0, m.index - 40), m.index)
    if (/\bto\s+(?:[a-z]+\s+){0,3}$/i.test(before)) continue // infinitive chain
    const clauseBefore = masked.slice(Math.max(0, m.index - 140), m.index)
    if (expected === 'past' && /\bto\s+[a-z]+\b[^.;]*$/.test(clauseBefore) &&
        !/\b(?:and|then)\s+[a-z]+(?:ed|ied)\b[^.;]*$/.test(clauseBefore)) continue
    if (word.includes('-')) continue // hyphenated compound adjective
    const info = detectVerbTense(word)
    if (info.tense === 'unknown' || info.tense === 'either') continue
    const afterWord = masked.slice(m.index + m[0].length).trim().match(/^([A-Za-z]+)/)?.[1]?.toLowerCase() || ''
    // Clean noun compound ("and test coverage", "and code reviews")
    // is not a coordinated verb, never re-inflected.
    if (NOUN_COMPOUND_GARBLE[word.toLowerCase()]?.has(afterWord)) continue
    // Noun use after and/then: "analyses and reports in Tableau".
    // (Same condition the checker applies, written plainly.)
    if (/^(?:in|for|on|to|with|of|readiness|assurance|compliance|governance|quality|management|support|services?)$/.test(afterWord) &&
        /^(?:and|then)\s/i.test(m[0].replace(/^,\s*/, '')) &&
        info.tense === 'present') continue
    if (info.tense === 'gerund') {
      // Only the checker's flagged mix converts: current role,
      // finite present opener, bare and/then gerund with no
      // participle clause already open and no noun use. A comma
      // participle clause (", reducing ...") is legal in both
      // tenses and is never converted.
      const viaCommaOnly = /^,\s/.test(m[0]) && !/\b(?:and|then)\b/i.test(m[0])
      const participleClauseOpen = /,\s+[a-z]+ing\b/i.test(masked.slice(0, m.index))
      const gerundNounUse = /^(?:by|for|of|in|on|with|operations|process|processes|program|programme|systems|data|reporting|management|support|services|activities|workflows|pipeline|pipelines)$/.test(afterWord) ||
        (/^(?:onboarding|hiring|training|recruiting|planning|scheduling|reporting)$/i.test(word) &&
          /^[a-z]+$/.test(afterWord) && !/^(?:and|then|to|for|with)$/.test(afterWord))
      if (viaCommaOnly || participleClauseOpen || gerundNounUse) continue
      if (expected !== 'present' || openerInfo.tense !== 'present') continue
      const next = convert(word)
      if (next) edits.push({ index: wordIndex, word, next: capLike(word, next) })
      continue
    }
    if (info.tense === expected) continue
    const next = convert(word)
    if (next && next !== word.toLowerCase()) {
      edits.push({ index: wordIndex, word, next: capLike(word, next) })
    }
  }
  // Apply back-to-front so earlier indices stay valid.
  for (const e of edits.reverse()) {
    t = t.slice(0, e.index) + e.next + t.slice(e.index + e.word.length)
  }
  return t
}

// ------------------------------------------------------------- text utils --
const STOPWORDS = new Set(('the a an and or of to in for with on by from at as is are was were be been being ' +
  'that this these those it its into across through over under per via using used use within ' +
  'their they them our your his her he she we i you my me him us all any each other more most ' +
  'than then so such when while where which who whom what how also both').split(' '))

export function contentTokens(text = '') {
  const tokens = s69(text).toLowerCase().match(/[a-z][a-z0-9+#.-]{1,}/g) || []
  const out = new Set()
  for (const raw of tokens) {
    let t = raw.replace(/[.-]+$/, '')
    if (STOPWORDS.has(t) || t.length < 3) continue
    // Light stemming so built/building/builds trace to each other.
    const info = detectVerbTense(t)
    if (info.base) t = info.base
    else t = t.replace(/(ing|edly|ed|es|s)$/, '')
    if (t.length >= 3 && !STOPWORDS.has(t)) out.add(t)
  }
  return out
}

function overlapRatio(aTokens, bTokens) {
  if (aTokens.size === 0 || bTokens.size === 0) return 0
  let shared = 0
  for (const t of aTokens) if (bTokens.has(t)) shared += 1
  return shared / Math.min(aTokens.size, bTokens.size)
}

export function extractNumbers(text = '') {
  // Coding standards (ICD-10, CPT/HCPCS codes) are not metrics; treating
  // "10" as a quantified bullet blocked metric guidance (Sanjana test).
  const cleaned = foldUnicode(text).replace(/\b(?:icd|cpt|hcpcs|drg)[-\s]?\d[\d.]*\b/gi, ' ')
  return (cleaned.match(/\$?\d[\d,.]*\s*(?:%|[kmb]\b|\+|x\b)?/gi) || [])
    .map((n) => n.replace(/[\s,]/g, '').toLowerCase())
    .filter(Boolean)
}

// Fold unicode lookalikes before any truth check: fullwidth digits/letters
// (５０, Ｅｘｐｅｒｉｅｎｃｅ), Arabic-Indic digits (٥٠), Devanagari digits and
// zero-width joiners inside a skill name (Kubernete\u200bs) must not make a
// claim invisible to the guards while staying readable to a human/ATS.
export function foldUnicode(s) {
  return s69(s)
    .normalize('NFKC')
    .replace(/[‘’]/g, "'")
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g, '')
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(/[\u0966-\u096f]/g, (c) => String(c.charCodeAt(0) - 0x0966))
}

function normText(s) {
  return foldUnicode(s).toLowerCase().replace(/[^a-z0-9+#. ]+/g, ' ').replace(/\s+/g, ' ').trim()
}

/**
 * Code-split bullet id (28 Dec six-resume verify, Alekya): the
 * deterministic splitLongCompoundBullets lane derives
 * `<canonicalId>_split` from a long compound bullet — same
 * original, second clause. It is not a writer-invented bullet
 * (writer output with an unknown id is dropped at identity lock,
 * before any code split exists), so the unknown-id guards accept
 * the shape when the base id is canonical. Every content check
 * (traceability, invented skill/metric, qualifier) still runs on
 * the split bullet; only the id itself is exempt.
 */
export function isCodeSplitBulletId(id, knownIds) {
  const m = String(id || '').match(/^(.+)_split\d*$/)
  if (!m) return false
  const set = knownIds instanceof Set ? knownIds
    : new Set((Array.isArray(knownIds) ? knownIds : []).map(String))
  return set.has(m[1])
}

function itemText(item) {
  if (typeof item === 'string') return item
  if (!item || typeof item !== 'object') return ''
  // Dedupe: school==institution and link text already contains label+url,
  // so the brief told the model to preserve garbled triples like
  // "LinkedIn LinkedIn: https://... https://..." verbatim.
  // Issuer/year/date included: a cert whose issuer was swapped
  // (Google -> Microsoft) or whose year vanished was invisible when
  // only name/title were compared (break-test round B, 22 Dec 2026).
  const parts = [item.name, item.title, item.label, item.text, item.url, item.degree, item.school, item.institution,
    item.issuer, item.provider, item.organization, item.organisation,
    item.year, item.date, item.dates, item.expires, item.expiry, item.graduationYear]
    .filter(Boolean).map((p) => String(p).trim())
  return [...new Set(parts)].filter((p, i) => !parts.some((q, j) => j !== i && q.includes(p) && q.length > p.length)).join(' ')
}

// ------------------------------------------------------- skill sense map --
// Anchor groups: a skill "makes sense" in a bullet when the bullet's own
// work touches the same group. This is information for the brief and a
// review flag when absent — the critic/model make the final call.
const ANCHOR_GROUPS = [
  ['dashboard', 'report', 'reporting', 'visualization', 'visualisation', 'business intelligence', 'bi', 'tableau', 'power bi', 'looker', 'kpi', 'chart', 'excel'],
  // 'schema' absent, mirror of anchorScore.js (28 Dec 2026): query
  // work alone is not Schema design evidence.
  ['sql', 'database', 'query', 'queries', 'postgres', 'mysql', 'oracle', 'snowflake', 'bigquery', 'data model'],
  // NoSQL is its own paradigm (28 Dec 2026 Lane B audit): MongoDB /
  // document-store work anchors the generic NoSQL label, and
  // competingToolInBullet below stops that same bullet anchoring SQL
  // (and a SQL/PostgreSQL bullet anchoring NoSQL). Mirror of
  // bulletEngine/anchorScore.js.
  ['nosql', 'mongodb', 'cassandra', 'dynamodb', 'couchdb', 'document database', 'document databases'],
  ['etl', 'elt', 'etl/elt', 'data pipeline', 'data pipelines', 'data warehousing', 'ingest', 'ingestion', 'airflow', 'dbt', 'spark', 'data integration', 'extract', 'transform', 'data extraction', 'data transformation'],
  ['automation', 'automate', 'automated', 'workflow', 'power automate', 'script', 'scripting', 'manual'],
  ['test', 'testing', 'qa', 'uat', 'defect', 'regression', 'validation', 'quality assurance', 'selenium', 'cypress'],
  ['governance', 'data quality', 'audit', 'compliance', 'data lineage', 'hipaa', 'security controls'],
  ['aws', 'azure', 'gcp', 'cloud', 'docker', 'kubernetes', 'devops', 'ci/cd', 'deployment', 'infrastructure'],
  ['python', 'pandas', 'numpy', 'notebook'],
  ['machine learning', 'ml model', 'predictive modeling', 'scikit-learn', 'model training', 'classification model', 'regression model'],
  ['stakeholder', 'requirement', 'requirements', 'brd', 'frd', 'srs', 'user story', 'acceptance criteria', 'business'],
  ['api', 'rest', 'json', 'integration', 'interface', 'microservice', 'backend', 'frontend', 'react', 'node'],
  ['agile', 'scrum', 'kanban', 'sprint', 'backlog', 'jira', 'servicenow', 'ticket', 'incident'],
  ['forecast', 'forecasting', 'budget', 'finance', 'financial', 'revenue', 'cost', 'variance', 'demand planning', 'replenishment'],
  ['campaign', 'marketing', 'seo', 'content', 'conversion', 'audience', 'social'],
  ['sales', 'crm', 'salesforce', 'sales pipeline', 'quota', 'lead generation'],
  ['patient', 'clinical', 'healthcare', 'claims', 'payer', 'ehr', 'emr', 'medicaid', 'medicare'],
  // JPA group narrowed 28 Dec 2026 to match bulletEngine/anchorScore.js
  // exactly (one sense definition): bare Java/PostgreSQL/Spring wording
  // alone is not JPA evidence; Hibernate/Spring Data/ORM work or a
  // Spring Boot service bullet is.
  ['jpa', 'hibernate', 'spring data jpa', 'spring data', 'orm', 'persistence layer', 'entitymanager', 'jpql', 'spring boot'],
  ['webpack', 'bundling', 'bundle', 'code splitting', 'lazy loading', 'vite', 'build tool'],
  ['cypress', 'playwright', 'selenium', 'end-to-end', 'e2e', 'ui testing', 'testing', 'qa'],
  // Label families — mirror of bulletEngine/anchorScore.js (22 Dec
  // 2026): the work is there, only the JD label word is missing. Weaver
  // validation and the DOCX gate must keep the same sense definition, otherwise
  // the weaver will revert the label before it reaches the gate.
  ['statistics', 'statistical', 'statistical analysis', 'regression analysis', 'regression model', 'regression models', 'arima', 'a/b test', 'a/b testing', 't-test', 'hypothesis test', 'hypothesis testing', 'significance testing', 'correlation analysis', 'statsmodels', 'funnel', 'variance'],
  ['data modeling', 'data modelling', 'data model', 'data models', 'star schema', 'dimensional model', 'dimensional modeling', 'schema design', 'database schema', 'entity relationship', 'erd', 'normalization', 'mongoose', 'indexing', 'aggregation pipeline', 'aggregation pipelines'],
  ['generative ai', 'genai', 'gen ai', 'rag', 'llm', 'llm api', 'llm apis', 'langchain', 'langgraph', 'faiss', 'embeddings', 'prompt engineering', 'vector search', 'chromadb'],
  ['process improvement', 'process improvements', 'streamlined', 'streamlining', 'streamline', 'automated reporting', 'automate reporting', 'automating reporting', 'automated recurring', 'automate weekly', 'automated weekly', 'automated manual', 'workflow automation', 'improved workflow', 'redesigned workflow', 'manual effort', 'manual reporting', 'manual work', 'reduced manual', 'cutting manual', 'cut manual', 'process efficiency', 'cycle time', 'turnaround time', 'freeing up'],
  ['leadership', 'led', 'leading', 'supervised', 'supervising', 'team lead', 'managed a team', 'managing a team', 'direct reports'],
  // Mentoring is a separate group: leading a migration is not proof of mentoring.
  ['mentoring', 'mentored', 'coached', 'coaching'],
  ['communication', 'collaboration', 'stakeholder', 'stakeholders', 'partnered', 'partnering', 'cross-functional', 'collaborated', 'coordinated with', 'clients', 'business users', 'presented to', 'communicated with'],
  ['root cause analysis', 'root cause', 'root causes'],
  // Generic JD label families — mirror of bulletEngine/anchorScore.js
  // (24 Dec 2026 JD-weave fallback). CONTROLLABLE defect 3: fallback
  // wove these on anchorScore sense, then THIS guard flagged the same
  // weave skill_no_sense (175 issues / 150 users) because the mirror
  // was never updated. One sense definition, both places. Named tools
  // stay strict-blocked above; credentials (SHRM) deliberately absent.
  ['hedis', 'quality measures', 'payer', 'utilization', 'medicare', 'medicaid'],
  ['icd-10', 'icd', 'claims coding', 'clinical coding', 'diagnosis codes', 'denial', 'denials'],
  ['a/b testing', 'a/b test', 'experimentation', 'experiment', 'funnel', 'conversion'],
  ['system design', 'architecture', 'apis', 'api', 'microservices', 'scalability'],
  ['uat', 'user acceptance testing', 'acceptance criteria', 'requirements', 'process mapping'],
  ['crm', 'pipeline', 'territory', 'pipedrive', 'leads', 'opportunities'],
  ['hris', 'ats', 'applicant tracking', 'onboarding', 'hiring', 'headcount'],
  ['benefits administration', 'benefits', 'open enrollment', 'onboarding'],
  ['financial modeling', 'financial modelling', 'variance', 'budget', 'forecast', 'scenario'],
  ['budgeting', 'budget', 'variance', 'month-end'],
  ['demand planning', 'inventory', 'replenishment', 'forecast', 'sku', 'stock'],
  // Held/prove + missing-label families — mirror of
  // bulletEngine/anchorScore.js (28 Dec 2026, Alekya verify5
  // wovenTotal=0): the work is in the bullet, only the JD label word
  // is missing. Named tools inside these families (JWT/OAuth,
  // Datadog-class observability tools, React/Angular-class
  // frameworks) stay strict-blocked above; these groups anchor the
  // generic label only.
  ['ajax', 'xmlhttprequest', 'fetch api', 'axios', 'api calls', 'asynchronous', 'data synchronization', 'real-time messaging', 'real-time data', 'websockets', 'websocket'],
  ['monitoring', 'observability', 'logging', 'error tracking', 'alerting', 'log aggregation', 'distributed tracing', 'telemetry', 'health checks', 'application monitoring', 'production monitoring'],
  ['secure development', 'secure coding', 'application security', 'appsec', 'jwt', 'oauth', 'rbac', 'spring security', 'access control', 'owasp', 'security hardening'],
  // Generic activity-label families (28 Dec 2026 Lane A): the work
  // artifact/mechanism is in the bullet, only the JD label is
  // missing — specifications/guides ARE technical documentation,
  // index tuning/caching IS performance optimization, acceptance
  // criteria with stakeholders IS stakeholder management work.
  // Without these, token evidence alone (+1) left honest labels
  // wall-only while single-token false weaves used to pass at +2.
  ['technical documentation', 'technical specifications', 'migration guides',
    'user guides', 'api documentation', 'runbooks', 'technical writing',
    'specification documents'],
  ['performance optimization', 'performance tuning', 'index tuning',
    'query tuning', 'caching', 'latency reduction', 'response time optimization'],
  ['stakeholder management', 'stakeholder engagement',
    'stakeholder communication', 'acceptance criteria'],
  ['frameworks', 'framework', 'spring boot', 'spring framework', 'react', 'angular', 'vue', 'next.js', 'express.js', 'django', 'flask', 'fastapi', 'laravel', 'ruby on rails'],
  // Activity labels — mirror of anchorScore.js (28 Dec 2026 Alekya
  // run); without these the guard reverted honest troubleshooting /
  // debugging / test-automation weaves the planner assigned.
  ['troubleshooting', 'troubleshoot', 'troubleshot', 'production issues', 'production issue', 'production support', 'issue resolution', 'resolved issues', 'resolved production', 'incident', 'incidents', 'support tickets', 'root cause', 'root causes', 'defect', 'defects', 'bug', 'bugs', 'bug fixes', 'fixed defects', 'fixed bugs'],
  ['debugging', 'debug', 'debugged', 'bug', 'bugs', 'bug fixes', 'defect', 'defects', 'fixed defects', 'fixed bugs', 'stack trace', 'error handling', 'exception handling', 'root cause', 'root causes'],
  ['test automation', 'automated tests', 'automated testing', 'regression testing', 'regression tests', 'unit tests', 'unit testing', 'test cases', 'qa', 'uat', 'defect', 'defects'],
  // Six-verify label families — mirror of bulletEngine/anchorScore.js
  // (Lane B 28 Dec 2026): honest generic labels whose work artifact
  // is in the bullet. Without the mirror the guard flags the
  // planner's anchored weave skill_no_sense. Named tools stay strict.
  ['data cleansing', 'data cleaning', 'cleaned data', 'cleaning data',
    'duplicate records', 'missing records', 'inconsistent records',
    'data profiling', 'data reconciliation', 'reconciled data'],
  ['data integrity', 'data validation', 'validation checks',
    'duplicate keys', 'required fields', 'data quality checks',
    'reconciliation checks', 'audit-ready reporting'],
  // Data Warehouse label: dimensional/star-schema/data-mart work
  // anchors it; coordinating with data engineers does not.
  ['data warehouse', 'data warehousing', 'dimensional data models',
    'star schema', 'data mart', 'warehouse schema'],
  ['kimball modeling', 'kimball', 'dimensional modeling',
    'dimensional data models', 'star schema', 'data mart'],
  ['requirements gathering', 'requirements workshops',
    'requirements sessions', 'gathered requirements',
    'capture requirements', 'clarify requirements',
    'reporting requirements', 'business requirements', 'brd', 'frd'],
  ['functional specifications', 'functional specification',
    'functional requirements', 'system design decisions',
    'translated business requirements', 'translating business requirements',
    'business rules', 'acceptance criteria'],
  ['srs', 'software requirements specification', 'brd', 'frd',
    'functional specifications', 'user stories', 'use cases',
    'traceability matrix'],
  ['use cases', 'user stories', 'acceptance criteria',
    'functional specifications', 'business rules'],
  ['warehouse operations', 'warehouse bottlenecks', 'warehouse kpis',
    'warehouse picking', 'distribution centers', 'inventory planning'],
  ['erp implementation', 'configured sap', 'sap modules',
    'oracle scm', 'go-live', 'system migration', 'module configuration',
    'configuration validation'],
  ['purchasing', 'procurement analytics', 'procurement workflows',
    'purchase orders', 'purchase order processing', 'supplier performance'],
  ['process analysis', 'process gaps', 'workflow changes',
    'standardized workflows', 'standardised workflows',
    'root-cause analysis', 'root cause analysis', 'bottlenecks'],
  ['statistical models', 'statistical modeling', 'statistical modelling',
    'regression models', 'time-series forecasting', 'hypothesis testing',
    'statistical analysis'],
  ['query optimization', 'query optimisation', 'optimized queries',
    'optimised queries', 'index tuning', 'query tuning',
    'window functions', 'cte'],
]

const escapeRe = (t) => s69(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Word-boundary phrase match. Substring matching is how "Go" matched
 * "governance", "AI" matched "maintained/email", "Java" matched
 * "JavaScript" and single-letter skills (R, C) matched every bullet.
 * Single-letter skills additionally need their uppercase standalone form
 * (or an explicit "R programming" / "C language" context) in the text.
 */
const _wbRegexCache = new Map()
const _wbHayCache = new Map()
const _WB_CACHE_MAX = 4000

function _cachedSet(map, key, val) {
  if (map.size >= _WB_CACHE_MAX) map.delete(map.keys().next().value)
  map.set(key, val)
  return val
}

export function wordBoundaryIncludes(text, phrase) {
  const rawText = foldUnicode(text)
  const rawPhrase = foldUnicode(phrase).trim()
  if (!rawText || !rawPhrase) return false
  if (/^[A-Za-z]$/.test(rawPhrase)) {
    const upper = rawPhrase.toUpperCase()
    const keyA = `1A:${upper}`
    let reA = _wbRegexCache.get(keyA)
    if (!reA) reA = _cachedSet(_wbRegexCache, keyA, new RegExp(`(^|[\\s(,/:])${upper}(?=[\\s,)./]|$)`))
    if (reA.test(rawText)) return true
    const keyB = `1B:${upper}`
    let reB = _wbRegexCache.get(keyB)
    if (!reB) reB = _cachedSet(_wbRegexCache, keyB, new RegExp(`\\b${upper}\\s+(?:programming|language|code|scripts?|development)\\b`, 'i'))
    return reB.test(rawText)
  }
  const norm = normText(rawPhrase)
  if (!norm) return false
  let hay = _wbHayCache.get(rawText)
  if (hay === undefined) hay = _cachedSet(_wbHayCache, rawText, ` ${normText(rawText)} `)
  let re = _wbRegexCache.get(norm)
  if (!re) re = _cachedSet(_wbRegexCache, norm, new RegExp(`(^|[^a-z0-9+#])${escapeRe(norm)}(?=$|[^a-z0-9+#])`))
  return re.test(hay)
}

// Contexts where naming a tool is NOT evidence of using it: licence /
// invoice / procurement admin, or migrating AWAY from it. Weaving the
// skill into such a bullet would invert the truth.
const NON_USE_CONTEXT_RE = /\b(licen[cs]es?|invoices?|renewals?|procurement|vendor\s+contracts?|purchase\s+orders?)\b|\b(?:migrat\w+|moved|moving|switched|switching|transition\w*)\s+(?:away\s+)?from\b|\b(?:replaced|decommission\w*|sunset|retired|phased\s+out|discontinued)\b/i

export function isNonUseSkillContext(skill, bulletText) {
  const text = foldUnicode(bulletText)
  if (!wordBoundaryIncludes(text, skill)) return false
  return NON_USE_CONTEXT_RE.test(text)
}

/**
 * Non-use context, proximity-scoped: rewriteGuards.isNonUseSkillContext
 * flags ANY bullet containing "procurement"/"licence" for every skill,
 * which would erase proven Power BI/DAX from a supply-chain bullet that
 * merely mentions procurement reviews. Here the marker must sit near the
 * skill mention itself ("Tableau licences", "migrated from Tableau").
 */
export function isNonUseForSkill(skill, text) {
  const clean = foldUnicode(text)
  const escSkill = String(skill).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const occurrences = [...clean.matchAll(new RegExp(`(?<![A-Za-z0-9+#])${escSkill}(?![A-Za-z0-9+#])`, 'gi'))]
    .map((m) => m.index)
  if (occurrences.length === 0) return isNonUseSkillContext(skill, clean)
  // Every mention is judged on its own clause: "No Pandas experience
  // earlier; built Pandas pipelines in this role" proves Pandas, and
  // "Not only Pandas but also NumPy" / "no errors using Pandas" /
  // "no fewer than 5 dashboards using Pandas" are positive use, not
  // negation (break-test round B, 22 Dec 2026). One clean mention is
  // proof; non-use only when EVERY mention is negated/admin.
  const mentionIsNonUse = (idx) => {
    const window = clean.slice(Math.max(0, idx - 45), idx + String(skill).length + 45)
    const clauseStart = Math.max(clean.lastIndexOf(';', idx), clean.lastIndexOf('.', idx))
    const beforeSkill = clean.slice(Math.max(clauseStart + 1, idx - 70), idx)
    const afterSkill = clean.slice(idx + String(skill).length, idx + String(skill).length + 40)
    // "<skill> experience: nil", "<skill>: not used", "<skill> — none"
    if (/^\s*(?:experience\s*)?[:\-–—]?\s*(?:none|nil|zero|not\s+used|no\s+experience)\b/i.test(afterSkill)) return true
    if (/^\s+(?:experience\s+)?(?:is|was)\s+(?:none|nil|zero|not\s+used)\b/i.test(afterSkill)) return true
    const positiveUse = /\b(?:not\s+(?:only|just)|no\s+(?:fewer|more|less)\s+than)\b/i.test(beforeSkill) ||
      (/\b(?:using|via)\s*$/i.test(beforeSkill) && !/\bwithout\s+(?:using\s*)?$/i.test(beforeSkill)) ||
      (/\bwith\s*$/i.test(beforeSkill) &&
        !/\b(?:no|not|never|without|unfamiliar|lack\w*|zero|haven't|didn't)\b/i.test(beforeSkill))
    if (!positiveUse && (/\bzero\s*$/i.test(beforeSkill) ||
      /\b(?:no|not|never|without|lack(?:s|ing)?(?:\s+of)?|unfamiliar(?:\s+with|\s*[:\-–—])?|zero\s+(?:experience|exposure|hands-on|knowledge|prior)|no\s+(?:experience|exposure|hands-on)|haven't|hasn't|hadn't|didn't|don't|doesn't|isn't|aren't|not\s+yet|yet\s+to\s+(?:use|learn))\b[^.;]{0,45}$/i.test(beforeSkill))) return true
    if (new RegExp(`\\bprocurement\\s+(?:of|for)\\s+(?:the\\s+)?${escSkill}\\b`, 'i').test(clean.slice(Math.max(0, idx - 30), idx + String(skill).length)) ||
        new RegExp(`^\\s+procurement\\b`, 'i').test(afterSkill)) return true
    return /\b(licen[cs]es?|invoices?|renewals?|vendor\s+contracts?|purchase\s+orders?)\b/i.test(window) ||
      /\b(?:migrat\w+|moved|moving|switched|switching|transition\w*)\b[^.]{0,30}\bfrom\s*$/i.test(clean.slice(Math.max(0, idx - 45), idx)) ||
      /\b(?:replaced|decommission\w*|sunset|retired|phased\s+out|discontinued)\b/i.test(window)
  }
  return occurrences.every(mentionIsNonUse)
}

/**
 * Competing specific tools: a bullet that explicitly did the work in
 * Tableau is not evidence for Power BI, a MySQL bullet is not
 * PostgreSQL evidence, a React bullet is not Angular evidence — even
 * though generic dashboard/query/frontend wording anchors the family.
 * Weaving the rival tool in invents usage of a tool the candidate
 * never touched (break-test round B, 22 Dec 2026). Only same-slot
 * rivals are families here; complementary/adjacent pairs (Excel ->
 * Tableau, Docker -> Kubernetes, SSIS -> Airflow) are blocked by
 * strictToolAnchor below instead (23 Dec 2026: family work does not
 * prove a named tool). Lives in this leaf so the brief anchorScore
 * below and bulletEngine/anchorScore.js share it.
 */
const COMPETING_TOOL_FAMILIES = [
  ['Tableau', 'Power BI', 'Looker', 'Qlik Sense', 'Qlik', 'Domo', 'MicroStrategy'],
  ['MySQL', 'PostgreSQL', 'Postgres', 'Oracle', 'SQL Server', 'SQLite', 'MariaDB'],
  ['Snowflake', 'BigQuery', 'Redshift', 'Databricks'],
  ['React', 'Angular', 'Vue', 'Svelte'],
  ['MongoDB', 'Cassandra', 'DynamoDB', 'CouchDB'],
  ['AWS', 'Azure', 'GCP'],
]
const toolKey = (s) => s69(s).toLowerCase().replace(/[\s-]+/g, '')
// Competing PARADIGMS (28 Dec 2026 Lane B audit): SQL anchored on a
// MongoDB bullet through the generic database/query group, and REST
// anchored on a GraphQL bullet through the generic api group. The
// paradigm word itself is not a named tool in TOOL_SPECIFIC_ANCHORS
// (generic database/API family work still anchors the generic label,
// suggested-unverified as before), but a bullet that explicitly did
// the work in the rival paradigm — and names no evidence of the
// skill's own paradigm — is different-technology evidence, not
// family evidence. Own-paradigm evidence in the same bullet saves
// it ("MongoDB collections and PostgreSQL queries" anchors SQL;
// "REST and GraphQL APIs" anchors REST). A compound skill claiming
// both paradigms ("SQL/NoSQL", "REST and GraphQL") is never blocked
// by its own other half. Asymmetric on purpose: MongoDB is NoSQL
// evidence, PostgreSQL is SQL evidence — a flat family list would
// call them rivals of their own paradigm.
const PARADIGM_RIVALS = [
  {
    skillTerms: ['nosql'],
    own: ['nosql', 'mongodb', 'mongo db', 'cassandra', 'dynamodb', 'couchdb', 'redis', 'elasticsearch', 'firestore', 'document database', 'document databases'],
    rivals: [['sql', 'SQL'], ['postgresql', 'PostgreSQL'], ['postgres', 'PostgreSQL'], ['mysql', 'MySQL'], ['sql server', 'SQL Server'], ['sqlite', 'SQLite'], ['mariadb', 'MariaDB'], ['oracle', 'Oracle']],
  },
  {
    skillTerms: ['sql'],
    own: ['sql', 'postgresql', 'postgres', 'mysql', 'sql server', 'oracle', 'sqlite', 'mariadb', 't-sql', 'pl/sql', 'relational database', 'relational databases'],
    rivals: [['nosql', 'NoSQL'], ['mongodb', 'MongoDB'], ['mongo db', 'MongoDB'], ['cassandra', 'Cassandra'], ['dynamodb', 'DynamoDB'], ['couchdb', 'CouchDB'], ['redis', 'Redis'], ['elasticsearch', 'Elasticsearch'], ['firestore', 'Firestore']],
  },
  {
    skillTerms: ['rest', 'restful'],
    own: ['rest', 'restful'],
    rivals: [['graphql', 'GraphQL'], ['grpc', 'gRPC'], ['soap', 'SOAP']],
  },
]
export function competingToolInBullet(skill, bulletText) {
  const text = foldUnicode(bulletText)
  const skillLow = s69(skill).toLowerCase().trim()
  const usableTerm = (term) =>
    wordBoundaryIncludes(text, term) && !isNonUseForSkill(term, text)
  for (const paradigm of PARADIGM_RIVALS) {
    if (!paradigm.skillTerms.some((t) => wordBoundaryIncludes(skillLow, t))) continue
    // "SQL Server" is a named database (strictToolAnchor owns it),
    // not the generic SQL paradigm; compound both-paradigm skills
    // claim the rival too, so the rival bullet is their evidence.
    if (paradigm.skillTerms.includes('sql') && wordBoundaryIncludes(skillLow, 'sql server')) continue
    if (paradigm.rivals.some(([term]) => wordBoundaryIncludes(skillLow, term))) return null
    if (paradigm.own.some(usableTerm)) return null
    const rival = paradigm.rivals.find(([term]) => usableTerm(term))
    return rival ? rival[1] : null
  }
  for (const family of COMPETING_TOOL_FAMILIES) {
    const own = family.find((t) => toolKey(t) === toolKey(skillLow) ||
      wordBoundaryIncludes(skillLow, t.toLowerCase()))
    if (!own) continue
    // Skill itself positively named: no rivalry question (migration
    // "from Tableau to Power BI" proves Power BI).
    if (wordBoundaryIncludes(text, own) && !isNonUseForSkill(own, text)) return null
    const rival = family.find((t) => toolKey(t) !== toolKey(own) &&
      !(toolKey(t) === 'postgres' && toolKey(own) === 'postgresql') &&
      !(toolKey(t) === 'postgresql' && toolKey(own) === 'postgres') &&
      !(toolKey(t) === 'qlik' && toolKey(own) === 'qliksense') &&
      !(toolKey(t) === 'qliksense' && toolKey(own) === 'qlik') &&
      wordBoundaryIncludes(text, t) && !isNonUseForSkill(t, text))
    if (rival) return rival
  }
  return null
}

/**
 * Strict tool-specific anchor — ONE shared definition (23 Dec 2026,
 * Aditya decision). Family resemblance is NOT evidence for a named
 * tool: an Airflow bullet does not prove dbt/Spark/SSIS, an Excel
 * chart does not prove Tableau/Looker, SQL/Postgres does not prove
 * Snowflake/BigQuery, UAT does not prove Selenium/Cypress, and
 * CI/CD or Docker does not prove AWS/GCP/Azure/Kubernetes. A
 * tool-specific skill anchors ONLY when the bullet names the tool
 * (or a true alias) or a mechanism that belongs to that tool alone
 * (LookML -> Looker, PySpark -> Spark, DAX -> Power BI, kubectl ->
 * Kubernetes, WebDriver -> Selenium). Generic mechanism wording is
 * not enough: "mart/model" without dbt named proves no dbt, "DAG"
 * alone proves no Airflow, "containers" alone proves no Docker.
 * Generic labels (Data Visualization, ETL/Data Pipelines,
 * Statistics, Data Modeling, Generative AI, Process Improvement,
 * Test Automation, DevOps, Cloud, ...) are NOT in this table: they
 * keep anchoring by family through ANCHOR_GROUPS below, because the
 * work is in the bullet and only the JD's label word is missing.
 *
 * This lives in rewriteGuards (the leaf) and is exported so
 * bulletEngine/anchorScore.js imports the exact same definition the
 * internal anchorScore below uses — brief, weave planner, DOCX gate
 * and proof report can never disagree on tool evidence. No cycle:
 * rewriteGuards imports nothing from bulletEngine.
 *
 * Returns null for a generic (non-tool) skill, otherwise
 * { tool, proven, blocked, evidence, reasons }.
 */
const TOOL_SPECIFIC_ANCHORS = [
  // Specific compounds first (longest-alias match also protects these):
  // "Azure" work alone does not prove Azure DevOps, "Spring" alone
  // does not prove Spring Boot, Looker dashboards do not prove LookML.
  { tool: 'Azure DevOps', aliases: ['azure devops'], mechanisms: ['azure pipelines', 'azure repos'] },
  { tool: 'Spring Boot', aliases: ['spring boot'], mechanisms: [] },
  { tool: 'LookML', aliases: ['lookml'], mechanisms: [] },
  { tool: 'PySpark', aliases: ['pyspark'], mechanisms: [] },
  { tool: 'DAX', aliases: ['dax'], mechanisms: [] },
  { tool: 'Power Query', aliases: ['power query'], mechanisms: [] },
  // BI tools: dashboard/report/Excel work is Data Visualization
  // evidence, never Tableau/Power BI/Looker evidence.
  { tool: 'Tableau', aliases: ['tableau'], mechanisms: ['lod expression', 'lod expressions'] },
  { tool: 'Power BI', aliases: ['power bi', 'powerbi'], mechanisms: ['dax'] },
  { tool: 'Looker', aliases: ['looker'], mechanisms: ['lookml'] },
  { tool: 'Qlik', aliases: ['qlik sense', 'qlikview', 'qlik'], mechanisms: [] },
  { tool: 'Domo', aliases: ['domo'], mechanisms: [] },
  { tool: 'MicroStrategy', aliases: ['microstrategy'], mechanisms: [] },
  { tool: 'ThoughtSpot', aliases: ['thoughtspot'], mechanisms: [] },
  { tool: 'Excel', aliases: ['excel'], mechanisms: ['vba'] },
  { tool: 'Google Analytics', aliases: ['google analytics'], mechanisms: ['ga4'] },
  { tool: 'Adobe Analytics', aliases: ['adobe analytics'], mechanisms: [] },
  // Data engineering / warehouse tools: ETL/pipeline/SQL work is
  // generic-label evidence, never a named platform's evidence.
  { tool: 'Airflow', aliases: ['apache airflow', 'airflow'], mechanisms: [] },
  { tool: 'dbt', aliases: ['data build tool', 'dbt'], mechanisms: [] },
  { tool: 'Spark', aliases: ['apache spark', 'spark'], mechanisms: ['pyspark', 'structured streaming'] },
  { tool: 'SSIS', aliases: ['sql server integration services', 'ssis'], mechanisms: [] },
  { tool: 'Snowflake', aliases: ['snowflake'], mechanisms: ['snowpark'] },
  { tool: 'BigQuery', aliases: ['bigquery'], mechanisms: ['bqml'] },
  { tool: 'Redshift', aliases: ['redshift'], mechanisms: [] },
  { tool: 'Databricks', aliases: ['databricks'], mechanisms: [] },
  { tool: 'Kafka', aliases: ['apache kafka', 'kafka'], mechanisms: [] },
  { tool: 'Hadoop', aliases: ['hadoop'], mechanisms: ['hdfs'] },
  { tool: 'Azure Data Factory', aliases: ['azure data factory'], mechanisms: ['data factory'] },
  // Databases: generic SQL/query work proves no named database.
  { tool: 'PostgreSQL', aliases: ['postgresql', 'postgres'], mechanisms: ['psql', 'pl/pgsql'] },
  { tool: 'MySQL', aliases: ['mysql'], mechanisms: [] },
  { tool: 'SQL Server', aliases: ['microsoft sql server', 'sql server', 'mssql'], mechanisms: ['t-sql', 'transact-sql', 'ssms'] },
  { tool: 'Oracle', aliases: ['oracle'], mechanisms: [] },
  { tool: 'MariaDB', aliases: ['mariadb'], mechanisms: [] },
  { tool: 'SQLite', aliases: ['sqlite'], mechanisms: [] },
  { tool: 'MongoDB', aliases: ['mongodb', 'mongo db'], mechanisms: ['mongoose'] },
  { tool: 'Cassandra', aliases: ['cassandra'], mechanisms: [] },
  { tool: 'DynamoDB', aliases: ['dynamodb'], mechanisms: [] },
  { tool: 'Redis', aliases: ['redis'], mechanisms: [] },
  { tool: 'Elasticsearch', aliases: ['elasticsearch', 'elastic search'], mechanisms: [] },
  // Testing tools: UAT/manual QA work proves no automation tool.
  { tool: 'Selenium', aliases: ['selenium'], mechanisms: ['webdriver'] },
  { tool: 'Cypress', aliases: ['cypress.io', 'cypress'], mechanisms: ['cy.get', 'cy.visit', 'cy.contains'] },
  { tool: 'Playwright', aliases: ['playwright'], mechanisms: [] },
  { tool: 'Jest', aliases: ['jest'], mechanisms: [] },
  { tool: 'Pytest', aliases: ['pytest'], mechanisms: [] },
  { tool: 'JUnit', aliases: ['junit'], mechanisms: [] },
  // JUnit/Jest work is not Mockito evidence (Alekya verify5:
  // Mockito missing, JUnit/Jest in bullets — wall-only is honest).
  { tool: 'Mockito', aliases: ['mockito'], mechanisms: [] },
  // Cloud / DevOps tools: CI/CD, Docker, deployment or generic cloud
  // wording proves no named cloud and no Kubernetes. A cloud's own
  // named services are mechanism evidence for that cloud only.
  { tool: 'AWS', aliases: ['amazon web services', 'aws'], mechanisms: ['ec2', 's3', 'athena', 'dynamodb', 'cloudfront', 'eks', 'sagemaker', 'cloudwatch', 'redshift', 'lambda'] },
  { tool: 'Azure', aliases: ['microsoft azure', 'azure'], mechanisms: ['aks', 'data factory', 'synapse', 'cosmos db'] },
  { tool: 'GCP', aliases: ['google cloud platform', 'google cloud', 'gcp'], mechanisms: ['bigquery', 'gke', 'vertex ai', 'dataflow', 'cloud run'] },
  { tool: 'Kubernetes', aliases: ['kubernetes', 'k8s'], mechanisms: ['kubectl', 'helm'] },
  { tool: 'Docker', aliases: ['docker'], mechanisms: ['dockerfile', 'docker compose'] },
  { tool: 'Terraform', aliases: ['terraform'], mechanisms: [] },
  { tool: 'Jenkins', aliases: ['jenkins'], mechanisms: ['jenkinsfile'] },
  { tool: 'Ansible', aliases: ['ansible'], mechanisms: [] },
  // A named cloud service is not proven by the cloud generally, and
  // never by a competing cloud: AWS/Azure/Docker/Jenkins work is not
  // EC2 evidence (Alekya verify5: EC2 held in the skills wall, every
  // bullet Azure/Docker — wall-only + prep-verify is honest).
  { tool: 'EC2', aliases: ['amazon ec2', 'ec2'], mechanisms: [] },
  // Build tools are same-slot rivals: Maven work is not Gradle
  // evidence and vice versa.
  { tool: 'Gradle', aliases: ['gradle'], mechanisms: [] },
  { tool: 'Maven', aliases: ['maven'], mechanisms: ['pom.xml'] },
  // Languages / frameworks / libraries: family work (frontend,
  // backend, scripting, ML) proves no named stack. A language's own
  // libraries/frameworks are mechanism evidence for the language.
  { tool: 'Python', aliases: ['python'], mechanisms: ['pandas', 'numpy', 'scikit-learn', 'sklearn', 'pyspark', 'jupyter', 'django', 'fastapi', 'scipy', 'matplotlib', 'seaborn', 'statsmodels'] },
  { tool: 'Pandas', aliases: ['pandas'], mechanisms: [] },
  { tool: 'NumPy', aliases: ['numpy'], mechanisms: [] },
  { tool: 'Scikit-learn', aliases: ['scikit-learn', 'sklearn'], mechanisms: [] },
  { tool: 'TensorFlow', aliases: ['tensorflow'], mechanisms: [] },
  { tool: 'PyTorch', aliases: ['pytorch'], mechanisms: [] },
  { tool: 'Java', aliases: ['java'], mechanisms: ['spring boot', 'hibernate', 'jvm', 'maven', 'gradle'] },
  { tool: 'Spring', aliases: ['spring framework', 'spring'], mechanisms: [] },
  { tool: 'Hibernate', aliases: ['hibernate'], mechanisms: [] },
  { tool: 'JavaScript', aliases: ['javascript'], mechanisms: ['react', 'angular', 'vue', 'node.js', 'typescript'] },
  { tool: 'TypeScript', aliases: ['typescript'], mechanisms: [] },
  { tool: 'React', aliases: ['react.js', 'reactjs', 'react'], mechanisms: ['jsx', 'next.js'] },
  { tool: 'Angular', aliases: ['angular'], mechanisms: [] },
  { tool: 'Vue', aliases: ['vue.js', 'vuejs', 'vue'], mechanisms: ['vuex', 'nuxt'] },
  { tool: 'Next.js', aliases: ['next.js', 'nextjs'], mechanisms: [] },
  { tool: 'Node.js', aliases: ['node.js', 'nodejs', 'node'], mechanisms: ['express.js', 'expressjs'] },
  { tool: 'Express.js', aliases: ['express.js', 'expressjs'], mechanisms: [] },
  { tool: 'Scala', aliases: ['scala'], mechanisms: [] },
  { tool: 'Kotlin', aliases: ['kotlin'], mechanisms: [] },
  { tool: 'Swift', aliases: ['swift'], mechanisms: [] },
  { tool: 'PHP', aliases: ['php'], mechanisms: ['laravel'] },
  { tool: 'Ruby', aliases: ['ruby'], mechanisms: ['ruby on rails'] },
  { tool: 'Rust', aliases: ['rust'], mechanisms: [] },
  { tool: 'GraphQL', aliases: ['graphql'], mechanisms: [] },
  { tool: 'Webpack', aliases: ['webpack'], mechanisms: [] },
  { tool: 'Vite', aliases: ['vite'], mechanisms: [] },
  { tool: 'Git', aliases: ['git'], mechanisms: ['github', 'gitlab', 'bitbucket'] },
  { tool: 'GitHub', aliases: ['github'], mechanisms: [] },
  { tool: 'GitLab', aliases: ['gitlab'], mechanisms: [] },
  { tool: 'Linux', aliases: ['linux'], mechanisms: [] },
  // Auth mechanisms are named tech: generic authentication /
  // authorization wording does not prove JWT or OAuth (the generic
  // "Secure development" label anchors on them via ANCHOR_GROUPS;
  // the reverse never holds).
  { tool: 'JWT', aliases: ['json web tokens', 'json web token', 'jwt'], mechanisms: [] },
  { tool: 'OAuth', aliases: ['oauth 2.0', 'oauth2', 'oauth'], mechanisms: [] },
  // React work alone does not prove React Router; the bullet must
  // name it (version remainder "7.x" is a qualifier, see below).
  { tool: 'React Router', aliases: ['react router'], mechanisms: ['react-router'] },
  // ES6+ is the modern-JavaScript label: JavaScript/TypeScript/
  // framework work anchors it exactly as React work anchors
  // JavaScript above. Claimed-only weave stays claim-to-confirm.
  { tool: 'ES6', aliases: ['es6+', 'ecmascript', 'es6'], mechanisms: ['javascript', 'typescript', 'react', 'angular', 'vue', 'node.js'] },
  // Named web frameworks: family work proves no named framework
  // (the generic "Frameworks" label anchors on them via
  // ANCHOR_GROUPS; the reverse never holds).
  { tool: 'Django', aliases: ['django'], mechanisms: [] },
  { tool: 'Flask', aliases: ['flask'], mechanisms: [] },
  { tool: 'FastAPI', aliases: ['fastapi'], mechanisms: [] },
  { tool: 'Laravel', aliases: ['laravel'], mechanisms: [] },
  // Business platforms: CRM/agile/ticket work proves no named platform.
  { tool: 'Salesforce', aliases: ['salesforce'], mechanisms: ['apex classes', 'apex code', 'soql'] },
  { tool: 'SAP', aliases: ['sap'], mechanisms: ['abap', 's/4hana'] },
  { tool: 'Jira', aliases: ['jira'], mechanisms: [] },
  { tool: 'ServiceNow', aliases: ['servicenow'], mechanisms: [] },
  { tool: 'Confluence', aliases: ['confluence'], mechanisms: [] },
  { tool: 'SharePoint', aliases: ['sharepoint'], mechanisms: [] },
  { tool: 'Workday', aliases: ['workday'], mechanisms: [] },
  { tool: 'Power Automate', aliases: ['power automate'], mechanisms: [] },
  { tool: 'HubSpot', aliases: ['hubspot'], mechanisms: [] },
]
// Words that may decorate a tool skill without naming a second
// product: "Tableau Dashboard Development" is proven by Tableau
// named, "Microsoft Excel" by Excel named. A non-qualifier remainder
// names a sub-product ("Tableau Prep", "AWS Lambda", "SAP HANA")
// and must itself appear in the bullet.
const TOOL_SKILL_QUALIFIERS = new Set(('advanced senior microsoft ms google amazon apache meta etl elt bi kpi sql ' +
  'administration admin analytics analysis architecture automation backend ' +
  'certification certified cluster clusters container containers dashboard dashboards ' +
  'data database development engineering essentials expertise framework frontend ' +
  'fundamentals language library management model models modelling modeling ' +
  'orchestration pipeline pipelines platform processing professional programming ' +
  'queries query reporting reports scripting service services skill skills ' +
  'solution solutions system systems technology technologies testing tool tools ' +
  'visualisation visualization warehouse web app apps application applications cloud').split(' '))

export function strictToolAnchor(skill, bulletText) {
  const skillLow = normText(skill)
  if (!skillLow) return null
  let best = null
  for (const entry of TOOL_SPECIFIC_ANCHORS) {
    for (const alias of entry.aliases) {
      if (!wordBoundaryIncludes(skillLow, alias)) continue
      if (!best || alias.length > best.alias.length) best = { entry, alias }
    }
  }
  if (!best) return null
  const { entry, alias } = best
  const text = foldUnicode(bulletText)
  // Evidence must be usable work, not a negated/licence mention of
  // the tool or its mechanism ("No LookML experience; Excel charts").
  const usable = (term) => wordBoundaryIncludes(text, term) && !isNonUseForSkill(term, text)
  const evidence = [...entry.aliases, ...entry.mechanisms].find(usable) || null
  // Sub-product remainder ("Prep" in Tableau Prep) must be named too;
  // plural-tolerant so "Spark Streams" style wording still counts.
  const aliasTokens = normText(alias).split(' ').filter(Boolean)
  // Parenthetical alias spellings ("Google Cloud Platform (GCP)",
  // "Kubernetes (K8s)") are the same tool, not a sub-product.
  const anyAliasTokens = new Set(entry.aliases.flatMap((a) => normText(a).split(' ').filter(Boolean)))
  // A version token is a qualifier, not a sub-product (28 Dec 2026,
  // Alekya verify5): "React.js 19" was blocked on every React bullet
  // because remainder "19" had to be named in the bullet, so a held/
  // prove skill with real bullet evidence read prep_doc_only and the
  // writer got zero assignments. "Java 17" / "Angular 10/12" /
  // "React Router 7.x" are the same skill at a version; a real
  // sub-product remainder ("Tableau Prep", "AWS Lambda") is not a
  // version token and must still be named.
  const isVersionToken = (tok) => /^v?\d+(?:\.\d+)*(?:\.x)?\+?$/.test(tok) || tok === 'x'
  const remainder = skillLow.split(' ').filter(Boolean).filter((tok) => {
    const i = aliasTokens.indexOf(tok)
    if (i >= 0) { aliasTokens.splice(i, 1); return false }
    return !TOOL_SKILL_QUALIFIERS.has(tok) && !anyAliasTokens.has(tok) && !isVersionToken(tok)
  })
  const remainderProven = remainder.every((tok) =>
    usable(tok) || usable(`${tok}s`) || (tok.endsWith('s') && usable(tok.slice(0, -1))))
  // Explicit version mismatch (28 Dec 2026 Lane B audit): the
  // version-token qualifier above let "Java 21" anchor on a bullet
  // that explicitly did the work in Java 8. A version token is
  // still a qualifier when the bullet names the tool generically
  // ("React.js 19" on a React bullet, "Java 21" on a Java bullet —
  // the claimed version is the candidate's to confirm, prep-verify
  // as before), and a matching explicit version anchors. But when
  // the bullet names the tool ONLY at a different explicit version,
  // that bullet is evidence of the other version, never of this
  // one. "Upgraded Java 8 services to Java 21" carries a matching
  // mention and anchors; "Angular 10/12" carries both versions.
  // Java 1.8 is Java 8 (canonicalised for Java only). A version on
  // a mechanism ("Spring Boot 3.2" for a Java 21 skill) is not the
  // tool's version and never counts here.
  const skillVersions = skillLow.split(' ').filter((tok) =>
    isVersionToken(tok) && tok !== 'x')
  let versionMismatch = null
  if (skillVersions.length > 0) {
    const canon = (v) => {
      const bare = v.replace(/^v/, '').replace(/\+$/, '')
      return entry.tool === 'Java' ? bare.replace(/^1\.(\d+)$/, '$1') : bare
    }
    const compatible = (skillV, bulletV) => {
      if (skillV.endsWith('+')) {
        return Number(canon(bulletV).split('.')[0]) >= Number(canon(skillV).split('.')[0])
      }
      const a = canon(skillV).split('.').filter((p) => p !== 'x')
      const b = canon(bulletV).split('.').filter((p) => p !== 'x')
      const n = Math.min(a.length, b.length)
      return a.slice(0, n).join('.') === b.slice(0, n).join('.')
    }
    // Version carriers: the tool's own aliases, plus JDK for Java
    // ("Java services on JDK 8" is explicit Java 8 evidence).
    const carriers = entry.tool === 'Java' ? [...entry.aliases, 'jdk'] : entry.aliases
    const bulletVersions = []
    for (const carrier of carriers) {
      const carrierRe = new RegExp(
        // Digit may touch the name ("Java8", "React19"); a letter
        // may not ("Java" inside "JavaScript" is not a mention).
        `(?<![A-Za-z0-9+#])${escapeRe(carrier)}(?![A-Za-z+#])` +
        `[\\s\\-_/]*v?(\\d+(?:\\.\\d+)*(?:\\.x)?\\+?)(?:\\s*/\\s*v?(\\d+(?:\\.\\d+)*(?:\\.x)?\\+?))?`,
        'gi')
      for (const m of text.matchAll(carrierRe)) {
        // A count/percent touching the name ("Java 8,000 requests",
        // "React 18.5% faster") is a metric, not a version.
        const afterVersion = text.slice(m.index + m[0].length, m.index + m[0].length + 4)
        if (/^%/.test(afterVersion) || /^,\d/.test(afterVersion)) continue
        // A negated/licence mention ("no Java 8 experience; built
        // Java services") is not evidence of that version either.
        const clauseStart = Math.max(text.lastIndexOf(';', m.index), text.lastIndexOf('.', m.index))
        const before = text.slice(Math.max(clauseStart + 1, m.index - 45), m.index)
        if (/\b(no|not|never|without|unfamiliar|lack\w*|zero)\b[^.;]{0,35}$/i.test(before) &&
            !/\b(?:not\s+(?:only|just)|no\s+(?:fewer|more|less)\s+than)\b/i.test(before)) continue
        bulletVersions.push(m[1], ...(m[2] ? [m[2]] : []))
      }
    }
    if (bulletVersions.length > 0 &&
        !bulletVersions.some((bv) => skillVersions.some((sv) => compatible(sv, bv)))) {
      versionMismatch = bulletVersions[0]
    }
  }
  const proven = Boolean(evidence) && remainderProven && !versionMismatch
  return {
    tool: entry.tool,
    proven,
    blocked: !proven,
    evidence: proven ? evidence : null,
    versionMismatch,
    reasons: [proven
      ? `bullet names ${entry.tool} evidence "${evidence}"`
      : versionMismatch
        ? `version-specific skill "${skill}": bullet names ${entry.tool} ${versionMismatch}, a different explicit version; ${entry.tool} ${versionMismatch} work does not prove ${skill} usage`
        : `tool-specific skill "${skill}": bullet does not name ${entry.tool} or a ${entry.tool}-specific mechanism; family/adjacent-tool work does not prove ${entry.tool} usage`],
  }
}

/**
 * Shared anchor-evidence scoring (28 Dec 2026 five-resume verify,
 * Lane A): ONE evidence model for the brief anchorScore below and
 * bulletEngine/anchorScore.js — they had diverged (a shared token
 * scored +2 in one, +1 in the other), so a single shared word
 * ("power" in Power BI, "risk" in at-risk segments) or a single
 * generic group word ("inventory" dashboards, "audit"-ready
 * reporting, "classification" corrections) passed the sense
 * threshold alone and a false weave shipped flagged-only.
 *
 * Evidence model (dynamic, no skill-name patches):
 *  - a shared content token of a multi-word skill is +1, never
 *    enough alone; two distinct tokens, or a token plus group
 *    evidence, reach the threshold of 2;
 *  - a group hit is STRONG (+2) only when it is specific evidence:
 *    the skill is an exact group term and the hit term belongs to
 *    that one group only, the hit shares a content token with the
 *    skill (the bullet did that named work), or the hit is a named
 *    tool/mechanism from the strict table;
 *  - any other group hit is WEAK adjacency (+1): two distinct weak
 *    hits in one group still anchor a generic label, one generic
 *    word never does;
 *  - a hit term made only of the skill's own tokens is the token
 *    evidence already counted, never a second independent proof.
 * Callers supply their anchor groups and their usable-hit check
 * (negation/licence scoping differs by lane); the weighting — the
 * part that must never diverge — lives here only.
 */
const ANCHOR_TOKEN_STOP = new Set([
  'development', 'management', 'analysis', 'gathering', 'testing',
  'reporting', 'data', 'machine', 'learning', 'compliance',
  'business', 'quality', 'assurance', 'process', 'operations',
  'support', 'service', 'services', 'modeling', 'modelling',
  'design', 'system', 'systems', 'general', 'advanced',
  'professional',
])
const STRICT_EVIDENCE_TERMS = new Set(
  TOOL_SPECIFIC_ANCHORS.flatMap((e) => [...e.aliases, ...e.mechanisms])
    .map((t) => normText(t)))
export function scoreAnchorEvidence({ skill, groups = [], hit } = {}) {
  const low = normText(skill)
  if (!low || typeof hit !== 'function') return { score: 0, reasons: [] }
  const rawTokens = low.split(/[^a-z0-9+#/]+/).filter(Boolean)
  const contentToks = [...new Set(rawTokens.filter(
    (t) => t.length >= 3 && !ANCHOR_TOKEN_STOP.has(t)))]
  let score = 0
  const reasons = []
  let tokenScore = 0
  for (const tok of contentToks) {
    const variants = [tok, `${tok}s`, tok.replace(/s$/, ''),
      tok.replace(/ing$/, ''), tok.replace(/ing$/, 'e'),
      tok.replace(/ing$/, 'ed'),
      tok.replace(/tion$/, 'te'), tok.replace(/tion$/, 'ted'),
      tok.replace(/tion$/, 'ting'), tok.replace(/ment$/, ''),
      tok.replace(/ation$/, ''), tok.replace(/ation$/, 'ed'),
      tok.replace(/ation$/, 'ing')]
      .filter((v, i, a) => v.length >= 3 && a.indexOf(v) === i)
    if (variants.some((v) => hit(v))) {
      tokenScore += 1
      reasons.push(`bullet names "${tok}" from the skill`)
    }
  }
  score += Math.min(2, tokenScore)
  // Group terms are compared normalized ("ci/cd" skill vs "ci/cd"
  // group term both fold to "ci cd"); hits run on the raw term
  // with morphology variants ("indexing" evidence in "indexes").
  const normGroups = groups.map((g) => g.map((term) => normText(term)))
  const groupCountOf = (term) =>
    normGroups.filter((g) => g.includes(normText(term))).length
  const hitTerm = (term) => [term,
    term.replace(/ing$/, 'es'), term.replace(/ing$/, 'ed'),
    term.replace(/ing$/, 's'), term.replace(/tion$/, 'ted')]
    .filter((v, i, a) => v.length >= 3 && a.indexOf(v) === i)
    .some((v) => hit(v))
  for (const group of groups) {
    const exactTerm = group.some((g) => normText(g) === low)
    const qualified = exactTerm || group.some((g) =>
      wordBoundaryIncludes(low, g) || wordBoundaryIncludes(g, low))
    if (!qualified) continue
    let groupScore = 0
    const weakHits = []
    for (const g of group) {
      if (normText(g) === low || !hitTerm(g)) continue
      const hitTokens = normText(g).split(/[^a-z0-9+#/]+/).filter(Boolean)
      // Same evidence as the token score, not independent proof
      // (singular/plural tolerant: a "requirement" hit is the
      // "requirements" token already counted).
      const singular = (w) => w.replace(/s$/, '')
      if (hitTokens.length && hitTokens.every((t) =>
        rawTokens.some((r) => singular(r) === singular(t)))) continue
      const sharesToken = hitTokens.some((t) => contentToks.includes(t))
      // Exact label + a multiword work phrase is specific
      // evidence even when the phrase sits in several groups
      // ("acceptance criteria"); a single generic word is not.
      const strong = sharesToken || STRICT_EVIDENCE_TERMS.has(normText(g)) ||
        (exactTerm && (groupCountOf(g) <= 2 || hitTokens.length >= 2))
      if (strong) {
        groupScore = 2
        reasons.push(`bullet work touches "${g}"`)
        break
      }
      weakHits.push(g)
    }
    // Activity-label skills ("<domain> Management/Analysis/
    // Reporting/..."): the domain token plus weak adjacency is
    // still only domain proximity — dashboards FOR inventory KPIs
    // are not inventory management. Weak hits do not count for
    // these labels; strong group evidence still anchors them.
    const activityLabel = rawTokens.some((tok) =>
      ANCHOR_TOKEN_STOP.has(tok) &&
      !['data', 'machine', 'learning', 'business', 'general',
        'advanced', 'professional'].includes(tok))
    // Decision #2 strict proof rule: weak adjacency alone (even 2+
    // weak domain/generic words) is NOT proof of performing that work.
    // Cap weak-only evidence at 1 (below anchor threshold 2) so only
    // strong object/tool-family/outcome hits or explicit tokens anchor.
    if (groupScore === 0 && weakHits.length && !activityLabel) {
      groupScore = 1
      reasons.push(
        `bullet work is only weakly adjacent to "${weakHits.slice(0, 2).join('", "')}" (insufficient proof)`)
    }
    score += groupScore
  }
  return { score, reasons: [...new Set(reasons)].slice(0, 3) }
}

const _rgAnchorScoreCache = new Map()
const _rgAnchorHitCache = new Map()
const _RG_ANCHOR_CACHE_MAX = 2500
const _RG_HIT_TEXT_MAX = 250

export function anchorScore(skill, bulletText) {
  const skillLow = normText(skill)
  if (!skillLow) return { score: 0, reasons: [] }
  const cacheKey = `${skillLow}\0${bulletText}`
  const cached = _rgAnchorScoreCache.get(cacheKey)
  if (cached) return cached
  const result = _computeRgAnchorScore(skill, skillLow, bulletText)
  if (_rgAnchorScoreCache.size >= _RG_ANCHOR_CACHE_MAX) {
    _rgAnchorScoreCache.delete(_rgAnchorScoreCache.keys().next().value)
  }
  _rgAnchorScoreCache.set(cacheKey, result)
  return result
}

function _computeRgAnchorScore(skill, skillLow, bulletText) {
  if (isNonUseSkillContext(skill, bulletText)) {
    return {
      score: 0, blocked: true,
      reasons: ['skill is named only in a licence/invoice or migration-away context, not as work performed'],
    }
  }
  // Strict tool anchor (23 Dec 2026): named-tool claims need the tool
  // or its own mechanism in the bullet; family groups below may only
  // anchor generic labels.
  const strict = strictToolAnchor(skill, bulletText)
  if (strict) {
    return strict.proven
      ? { score: 3, reasons: strict.reasons }
      : { score: 0, blocked: true, reasons: strict.reasons }
  }
  // Competing specific tools / paradigms are not anchors for each
  // other: an AWS Glue bullet is not evidence for Azure, a Tableau
  // bullet is not evidence for Power BI, a MongoDB bullet is not
  // SQL evidence and a GraphQL bullet is not REST evidence (28 Dec
  // 2026 Lane B audit). Checked before the named-in-bullet return
  // and the family groups below; competingToolInBullet itself
  // returns null when the bullet also names the skill's own
  // tool/paradigm, so both-present bullets still anchor.
  const rival = competingToolInBullet(skill, bulletText)
  if (rival) return { score: 0, blocked: true, reasons: [`bullet uses ${rival}, a competing tool; weaving ${skill} would invent usage`] }
  if (wordBoundaryIncludes(bulletText, skill)) {
    return { score: 3, reasons: ['skill already named in bullet'] }
  }
  // False leadership anchors mirror anchorScore.js (critic D):
  // "analysis led to ..." / "leading indicators" are not leadership.
  let hitMap = _rgAnchorHitCache.get(bulletText)
  if (!hitMap) {
    if (_rgAnchorHitCache.size >= _RG_HIT_TEXT_MAX) {
      _rgAnchorHitCache.delete(_rgAnchorHitCache.keys().next().value)
    }
    hitMap = new Map()
    _rgAnchorHitCache.set(bulletText, hitMap)
  }
  const anchorHit = (g) => {
    if (hitMap.has(g)) return hitMap.get(g)
    // Plural anchor work counts, gate mirror (anchorScore.js
    // usableAnchorHit): "A/B tests" anchors Statistics.
    const variants = /s$/i.test(g) ? [g] : [g, `${g}s`]
    let res = false
    if (variants.some((v) => wordBoundaryIncludes(bulletText, v))) {
      if (g !== 'led' && g !== 'leading') {
        res = true
      } else {
        const low = foldUnicode(bulletText).toLowerCase()
        res = [...low.matchAll(new RegExp(`\\b${g}\\b`, 'g'))].some((m) => {
          const after = low.slice(m.index + g.length, m.index + g.length + 24)
          return g === 'led' ? !/^\s+to\b/.test(after)
            : !/^\s+(?:indicators?|causes?|edge)\b/.test(after)
        })
      }
    }
    hitMap.set(g, res)
    return res
  }
  // One shared evidence model with bulletEngine/anchorScore.js
  // (scoreAnchorEvidence above): a single shared token or a single
  // generic group word is weak evidence, never sense on its own.
  return scoreAnchorEvidence({
    skill, groups: ANCHOR_GROUPS, hit: anchorHit,
  })
}

// ------------------------------------------------------------------ brief --
/**
 * Information code hands to the model so the prompt itself can stay light:
 * per-role tense, per-skill JD evidence (real counts) + which bullets the
 * skill could naturally sit in, per-bullet metric fit, sections to preserve.
 * missingSkillsEvidence: [{ skill|keyword|name, count|jdCount, totalJds, percentage }]
 */
export function buildRewriteBrief({
  canonicalResume = {},
  bulletItems = [],
  skillsToProve = [],
  missingSkillsEvidence = [],
  jdSampleSize = 0,
  verifiedYoe = '',
} = {}) {
  const roles = []
  const seenRole = new Set()
  for (const b of bulletItems) {
    const key = `${b.section}::${b.company}::${b.roleTitle}`
    if (seenRole.has(key)) continue
    seenRole.add(key)
    roles.push({
      section: b.section, company: b.company, roleTitle: b.roleTitle, dates: b.dates || '',
      tense: b.isCurrentRole ? 'present' : 'past',
      tenseReason: b.isCurrentRole ? 'current role (dates end Present/Current)' : 'ended role or project',
    })
  }

  const skillBrief = (skill, source, evidence = {}) => {
    const scored = bulletItems
      .map((b) => ({ bulletId: b.bulletId, ...anchorScore(skill, b.text) }))
      .filter((s) => s.score >= 2)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
    const blockedSomewhere = bulletItems.some((b) => isNonUseSkillContext(skill, b.text))
    return {
      skill, source, ...evidence,
      suggestedBullets: scored,
      guidance: scored.length > 0
        ? 'Weave into a suggested bullet only if it fits that bullet\'s actual work; substitute a generic phrase, do not append a tool list.'
        : blockedSomewhere
          ? 'The only mention is a licence/invoice or migration-away context, which is not evidence of using this skill. Do not weave it; leave it for the missing-skills / preparation document.'
          : 'No natural anchor in existing bullets. Do not force it into a bullet; leave it for the missing-skills / preparation document.',
    }
  }

  const missing = (Array.isArray(missingSkillsEvidence) ? missingSkillsEvidence : [])
    .map((entry) => {
      const skill = typeof entry === 'string' ? entry : (typeof entry?.skill === 'string' ? entry.skill : typeof entry?.keyword === 'string' ? entry.keyword : typeof entry?.name === 'string' ? entry.name : '')
      if (!skill) return null
      // Round61: count/total ['80']/['100'] Number() se "in 80 of 100 JDs" fake evidence
      const n61=(v)=>typeof v==='number'&&Number.isFinite(v)?v:typeof v==='string'&&/^\d+(?:\.\d+)?$/.test(v.trim())?Number(v.trim()):null
      const jdCount = typeof entry === 'object' && entry ? (n61(entry.count) ?? n61(entry.jdCount) ?? n61(entry.frequency) ?? 0) : 0
      const total = typeof entry === 'object' && entry
        ? (n61(entry.totalJds) ?? n61(entry.jdSampleSize) ?? n61(jdSampleSize) ?? 0)
        : (n61(jdSampleSize) ?? 0)
      return skillBrief(skill, 'missing_from_resume', {
        jdEvidence: jdCount > 0 && total > 0
          ? { jdCount, jdSampleSize: total, label: `in ${jdCount} of ${total} JDs` }
          : { jdCount: null, jdSampleSize: total || null, label: 'JD frequency not available for this skill' },
      })
    })
    .filter(Boolean)

  const prove = (Array.isArray(skillsToProve) ? skillsToProve : [])
    .map((entry) => {
      const skill = typeof entry === 'string' ? entry : (entry?.skill || entry?.keyword || entry?.name || '')
      return skill ? skillBrief(skill, 'in_skills_section_not_proven_in_bullets') : null
    })
    .filter(Boolean)

  const metricFit = bulletItems.map((b) => {
    const text = String(b.text || '')
    // Version/standard numbers are not quantification: Bootstrap 4.x->5.x,
    // OAuth 2.0, Angular 10/12, HTML5/CSS3, D3.js, WCAG 2.1, Section 508
    // must not mark a bullet "already quantified, add no metric".
    const textWithoutVersions = text
      .replace(/\b(?:bootstrap|angular|react|vue|oauth|wcag|html|css|java|python|node|spring|webpack|jest|section)\s*(?:\.js)?\s*v?\d+(?:\.\d+)*(?:\s*\/\s*\d+(?:\.\d+)*)?/gi, ' ')
      .replace(/\b[A-Za-z]+\d+(?:\.\d+)?(?:\.js)?\b/g, ' ')
      .replace(/\b\d+(?:\.\d+)?\.x\b/gi, ' ')
    const numbers = extractNumbers(textWithoutVersions)
    // Derived metrics count as existing quantification: "about half"
    // (~50%), "two-thirds" (~66%), "halve run times" (~50%) must read
    // preserve_existing, not invite a second invented number on top
    // (critic, 22 Dec 2026).
    const derived = []
    if (/\b(?:about|around|approximately|nearly|almost|roughly)\s+(?:half|one[-\s]half)\b|\bby\s+(?:about\s+|around\s+|nearly\s+)?half\b|\bhalv(?:e|es|ed|ing)\b/i.test(text)) derived.push('~50% (derived: half/halve)')
    if (/\btwo[-\s]thirds?\b/i.test(text)) derived.push('~66% (derived: two-thirds)')
    if (/\bone[-\s]third\b/i.test(text)) derived.push('~33% (derived: one-third)')
    if (/\bthree[-\s]quarters?\b/i.test(text)) derived.push('~75% (derived: three-quarters)')
    if (derived.length > 0 && numbers.length === 0) numbers.push(...derived)
    let fit = 'qualitative_only'
    let hint = 'No number naturally fits; use a qualitative outcome. Do not force a metric.'
    if (numbers.length > 0) {
      fit = 'preserve_existing'
      hint = `Already quantified (${numbers.join(', ')}). Preserve every number and qualifier exactly; add no new number.`
    } else if (/\b(partner|collaborat\w*|stakeholder|mentor|coach|governance|architecture|strategy)\b/i.test(text) &&
      !/\b(report|dashboard|ticket|defect|record|pipeline)s?\b/i.test(text)) {
      fit = 'qualitative_only'
      hint = 'Collaboration/governance work: use a qualitative outcome. Do not force a metric.'
    } else if (/\b(report|dashboard|ticket|defect|record|row|quer|pipeline|workflow|release|test case|scenario|user|client|team|document)s?\b/i.test(text)) {
      fit = 'volume_or_count'
      hint = 'A count of artifacts/volume handled could naturally fit (suggested, flagged unverified).'
    } else if (/\b(manual|turnaround|process|automat|streamlin|efficiency|faster|time|delay|backlog)\b/i.test(text)) {
      fit = 'time_or_speed'
      hint = 'A time-saved / turnaround improvement could naturally fit (suggested, flagged unverified).'
    } else if (/\b(improv|reduc|increas|cut|lower|raise|boost|accuracy|error|quality)\b/i.test(text)) {
      fit = 'percentage_outcome'
      hint = 'A percentage outcome could naturally fit (suggested, flagged unverified).'
    }
    return { bulletId: b.bulletId, fit, hint, existingNumbers: numbers }
  })

  const sectionsToPreserve = {}
  for (const field of ['certifications', 'achievements', 'languages', 'links', 'education', 'projects']) {
    const list = Array.isArray(canonicalResume?.[field]) ? canonicalResume[field] : []
    if (list.length > 0) sectionsToPreserve[field] = list.map(itemText).filter(Boolean)
  }

  return {
    verifiedYoe: verifiedYoe || null,
    yoeGuidance: verifiedYoe
      ? `Use exactly "${verifiedYoe}" if years of experience are mentioned. Never state a different number.`
      : 'Years of experience are NOT verified. Do not state any years-of-experience number that is not already in the original summary.',
    jdSampleSize: (typeof jdSampleSize === 'number' && Number.isFinite(jdSampleSize) ? jdSampleSize : typeof jdSampleSize === 'string' && /^\d+(?:\.\d+)?$/.test(jdSampleSize.trim()) ? Number(jdSampleSize.trim()) : null) || null,
    roles,
    skillsToProve: prove,
    missingSkills: missing,
    metricFit,
    sectionsToPreserve,
  }
}


// ------------------------------------------------------- number integrity --
// Exact number tokens: value + unit + qualifier. Prefix matching is how
// 5 -> 50, 12 -> 120 and 3 -> 30 used to look "preserved", and how
// "up to 30%" -> "30%" / "5+" -> "5" silently strengthened a claim.
const NUMBER_WORDS = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8,
  nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14,
  fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70,
  eighty: 80, ninety: 90, hundred: 100,
}
const METRIC_UNIT_RE = '(?:%|per[-\\s]*cent|percent|pct|pc|teams?|reports?|dashboards?|users?|clients?|customers?|records?|rows?|queries|tickets?|defects?|bugs?|hours?|hrs?|days?|weeks?|months?|years?|yrs?|stakeholders?|systems?|pipelines?|workflows?|documents?|projects?|members?|engineers?|people|releases?|cycles?|claims?|providers?|clinics?|accounts?|leads?|regions?|locations?|countries|markets?|sites?|branches|stores?|warehouses?|departments?|vendors?|partners?|dollars?|x\\b|k\\b|m\\b|thousand|million|billion)'

export function extractNumberTokens(text = '') {
  const raw = foldUnicode(text)
  const tokens = []
  const re = new RegExp(
    // "25pc" / "25 pct" / "25-percent" are the same invented percent
    // as "25%" and must not slip past as a bare/no number.
    `(up to|over|more than|nearly|almost|approximately|approx\\.?|about|around|estimated|at least|~)?\\s*(\\$?\\d[\\d,]*(?:\\.\\d+)?)\\s*(\\+|%|pct|pc|x|k|m|b)?\\b(?:[-\\s]*(${METRIC_UNIT_RE}))?`,
    'gi'
  )
  // "30%", "30 percent", "30 per cent", "30pc" are the same claim/unit;
  // a bare "4" (team of 4) must never verify an invented "4 per cent".
  const normUnit = (u) => {
    const x = String(u || '').toLowerCase().replace(/[-\s]+/g, '').replace(/s$/, '')
    if (['percent', 'perCent'.toLowerCase(), 'pct', 'pc'].includes(x)) return '%'
    if (x === 'dollar') return 'usd'
    return x
  }
  const canonValue = (v) => {
    const n = parseFloat(v)
    return Number.isFinite(n) ? String(n) : v
  }
  let m
  while ((m = re.exec(raw)) !== null) {
    let value = m[2].replace(/[$,]/g, '')
    if (!value) continue
    // Calendar years are dates, not metrics (unless qualified as a count).
    if (/^(?:19|20)\d{2}$/.test(value) && !m[1] && !m[3] && !m[4]) continue
    // Scale suffix is arithmetic, not a unit: "$50k" == "$50,000" and
    // "10.0%" == "10%" — format-only changes are not invented metrics.
    // Spelled scale after a digit is the same arithmetic: "$1.2
    // million" == "$1.2M" (28 Dec audit lane: it tokenized as
    // value 1.2 unit million, so a format-only rewrite read as a
    // dropped + invented number).
    const scaleWord = String(m[4] || '').toLowerCase()
      .match(/^(thousand|million|billion)\b/)?.[1]
    const scale = { k: 1e3, m: 1e6, b: 1e9,
      thousand: 1e3, million: 1e6, billion: 1e9 }[
      scaleWord || String(m[3] || '').toLowerCase()]
    let unit = normUnit(m[3] && m[3] !== '+' && !scale ? m[3]
      : (scaleWord ? '' : (m[4] || '')))
    if (scale) value = canonValue(String(parseFloat(value) * scale))
    else value = canonValue(value)
    if ((!unit || unit === 'million' || unit === 'billion')
        && m[2].startsWith('$')) unit = 'usd'
    // "1.2 million users" / "50 thousand dollars": the unit noun
    // sits after the scale word the regex consumed as its unit.
    if (scaleWord && !unit) {
      const tail = raw.slice(re.lastIndex)
        .match(new RegExp(`^\\s+(${METRIC_UNIT_RE})\\b`, 'i'))
      if (tail && !/^(thousand|million|billion)$/i.test(tail[1]))
        unit = normUnit(tail[1])
    }
    tokens.push({
      raw: m[0].trim(),
      value,
      unit,
      qualifier: (m[1] || '').toLowerCase().trim(),
      plus: m[3] === '+',
      key: `${value}|${unit}`,
    })
  }
  // Spelled-out metrics: "forty teams", "twelve reports". Up to two
  // adjective words may sit between number and unit ("five downstream
  // reporting workflows" is the same invented count as "5 downstream
  // reporting workflows" — critic probe, 23 Dec 2026); stopword
  // intervening phrases ("two of the reports") are not counts.
  const wordRe = new RegExp(
    `\\b(${Object.keys(NUMBER_WORDS).join('|')})\\s+((?:[a-z][a-z-]*\\s+){0,2}?)(${METRIC_UNIT_RE})\\b`,
    'gi'
  )
  while ((m = wordRe.exec(raw)) !== null) {
    if (/\b(?:of|for|and|to|in|on|the|a|an|per|with|from|by|or|hundred|thousand|million|billion)\b/i.test(m[2] || '')) continue
    // Tail of a compound ("five" in "thirty-five percent") is not a
    // second metric; the compound pass below owns it.
    const before = raw.slice(Math.max(0, m.index - 12), m.index)
    if (/(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[- ]$/i.test(before)) continue
    // Head of a scaled spelled metric ("fifty thousand dollars") —
    // the scale pass below owns it with the real value.
    if (/^\s+(?:hundred|thousand|million|billion)\b/i.test(raw.slice(m.index + m[0].length))) continue
    if (m[1].toLowerCase() === 'hundred' &&
        new RegExp(`\\b(?:${Object.keys(NUMBER_WORDS).join('|')})\\s+$`, 'i').test(before)) continue
    const value = String(NUMBER_WORDS[m[1].toLowerCase()])
    const unitRaw = m[3].toLowerCase().replace(/\s+/g, '').replace(/s$/, '')
    const unit = normUnit(unitRaw)
    tokens.push({ raw: m[0].trim(), value, unit, qualifier: '', plus: false, key: `${value}|${unit}`, spelled: true })
  }
  // Compound spelled metrics: "twenty-five teams", "forty-two reports".
  const compoundRe = new RegExp(
    `\\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[- ](one|two|three|four|five|six|seven|eight|nine)\\s+(${METRIC_UNIT_RE})\\b`,
    'gi'
  )
  while ((m = compoundRe.exec(raw)) !== null) {
    const value = String(NUMBER_WORDS[m[1].toLowerCase()] + NUMBER_WORDS[m[2].toLowerCase()])
    const unitRaw = m[3].toLowerCase().replace(/\s+/g, '').replace(/s$/, '')
    const unit = normUnit(unitRaw)
    tokens.push({ raw: m[0].trim(), value, unit, qualifier: '', plus: false, key: `${value}|${unit}`, spelled: true })
  }
  // Scaled spelled metrics: "fifty thousand dollars", "five hundred
  // teams", "two million users" — invented money/scope with no digit
  // previously read as no metric at all.
  const scaleRe = new RegExp(
    `\\b(${Object.keys(NUMBER_WORDS).join('|')})\\s+(hundred|thousand|million|billion)\\s+(${METRIC_UNIT_RE})\\b`,
    'gi'
  )
  while ((m = scaleRe.exec(raw)) !== null) {
    const mult = { hundred: 100, thousand: 1e3, million: 1e6, billion: 1e9 }[m[2].toLowerCase()]
    const value = String(NUMBER_WORDS[m[1].toLowerCase()] * mult)
    const unit = normUnit(m[3].toLowerCase().replace(/\s+/g, '').replace(/s$/, ''))
    tokens.push({ raw: m[0].trim(), value, unit, qualifier: '', plus: false, key: `${value}|${unit}`, spelled: true })
  }
  return tokens
}

/**
 * Precise qualifier repair (28 Dec six-resume verify, Sahil):
 * "approximately 40%" -> "40%", "more than 8 hours" -> "8 hours"
 * strengthens the candidate's claim. The exact repair is putting
 * the qualifier back in front of that number — not reverting the
 * whole bullet (which loses the rewrite + woven USP) and not
 * holding resume/prep. Also restores a dropped trailing "+"
 * ("35K+" -> "35K"). A number whose token is absent entirely is
 * dropped_number territory, not handled here.
 * Returns { text, restored: [{raw, qualifier}] }.
 */
export function restoreDroppedQualifiers(original, rewritten) {
  const orig = typeof original === 'string' ? original : ''
  let text = typeof rewritten === 'string' ? rewritten : ''
  const restored = []
  if (!orig || !text) return { text, restored }
  for (const tok of extractNumberTokens(orig)) {
    if (!tok.qualifier && !tok.plus) continue
    const match = extractNumberTokens(text).find((t) => t.key === tok.key)
    if (!match) continue
    if (tok.qualifier && !match.qualifier) {
      // Insert the qualifier immediately before this number's raw
      // form (first occurrence not already qualified).
      const esc = match.raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const re = new RegExp(`(?<!\\b(?:up to|over|more than|nearly|almost|approximately|approx\\.?|about|around|estimated|at least)\\s)${esc}`, 'i')
      if (re.test(text)) {
        text = text.replace(re, `${tok.qualifier} ${match.raw}`)
        restored.push({ raw: tok.raw, qualifier: tok.qualifier })
      }
    } else if (tok.plus && !match.plus && !match.qualifier) {
      const esc = match.raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const re = new RegExp(`${esc}(?!\\+)`, 'i')
      if (re.test(text)) {
        text = text.replace(re, `${match.raw}+`)
        restored.push({ raw: tok.raw, qualifier: '+' })
      }
    }
  }
  return { text, restored }
}

const DIRECTION_PAIRS = [
  ['reduc', 'increas'], ['lower', 'rais'], ['cut', 'boost'], ['decreas', 'increas'],
  ['shrink', 'grow'], ['eliminat', 'introduc'], ['remov', 'add'], ['shorten', 'lengthen'],
  // Irregular past forms: "raised quality and shrank diagnosis time" is
  // mixed-direction; without shrank/grew/fell/rose it read as a pure flip.
  ['shrank', 'grew'], ['fell', 'rose'], ['dropped', 'climbed'], ['halved', 'doubled'],
  // Claim-strength flips: automated work rewritten as manual (or the
  // reverse upgrade) is a different truth, same as reduced->increased.
  ['automat', 'manual'], ['digitiz', 'paper-based'], ['launch', 'sunset'],
]
function directionOf(text) {
  const low = String(text || '').toLowerCase()
  for (const [down, up] of DIRECTION_PAIRS) {
    if (new RegExp(`\\b${down}\\w*`).test(low)) return { dir: 'down', stem: down }
    if (new RegExp(`\\b${up}\\w*`).test(low)) return { dir: 'up', stem: up }
  }
  return null
}
function directionsIn(text) {
  const low = String(text || '').toLowerCase()
  const dirs = new Set()
  for (const [down, up] of DIRECTION_PAIRS) {
    if (new RegExp(`\\b${down}\\w*`).test(low)) dirs.add('down')
    if (new RegExp(`\\b${up}\\w*`).test(low)) dirs.add('up')
  }
  return dirs
}

function yoeClaimsIn(text, where) {
  const claims = []
  const raw = foldUnicode(text)
  let m
  const digitRe = /\b(\d+(?:\.\d+)?)\+?\s*(?:-\s*)?(?:years?|yrs?)\b/gi
  while ((m = digitRe.exec(raw)) !== null) claims.push({ years: parseFloat(m[1]), where, raw: m[0] })
  const hyphenRe = /\b(\d+(?:\.\d+)?)-year\b/gi
  while ((m = hyphenRe.exec(raw)) !== null) claims.push({ years: parseFloat(m[1]), where, raw: m[0] })
  const wordRe = new RegExp(`\\b(${Object.keys(NUMBER_WORDS).join('|')})\\s+(?:years?|yrs?)\\b`, 'gi')
  while ((m = wordRe.exec(raw)) !== null) claims.push({ years: NUMBER_WORDS[m[1].toLowerCase()], where, raw: m[0] })
  const hyphenWordRe = new RegExp(`\\b(${Object.keys(NUMBER_WORDS).join('|')})-years?\\b`, 'gi')
  while ((m = hyphenWordRe.exec(raw)) !== null) claims.push({ years: NUMBER_WORDS[m[1].toLowerCase()], where, raw: m[0] })
  const compoundYoeRe = /\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[- ](one|two|three|four|five|six|seven|eight|nine)[-\s]years?\b/gi
  while ((m = compoundYoeRe.exec(raw)) !== null) {
    claims.push({ years: NUMBER_WORDS[m[1].toLowerCase()] + NUMBER_WORDS[m[2].toLowerCase()], where, raw: m[0] })
  }
  if (/\b(?:a\s+)?dozen\s+(?:years?|yrs?)\b/i.test(raw)) {
    claims.push({ years: 12, where, raw: 'a dozen years' })
  }
  if (/\b(?:a|one|over a|nearly a)\s+decade\b|\bdecade\s+of\s+experience\b/i.test(raw)) {
    claims.push({ years: 10, where, raw: 'a decade' })
  }
  const sinceRe = /\bsince\s+((?:19|20)\d{2})\b/gi
  while ((m = sinceRe.exec(raw)) !== null) {
    claims.push({ years: new Date().getFullYear() - Number(m[1]), where, raw: m[0], since: Number(m[1]) })
  }
  return claims
}

// ----------------------------------------------------------------- checks --
const GENERIC_PHRASES = [
  'responsible for', 'various tasks', 'day-to-day', 'as needed', 'team player',
  'hard worker', 'detail-oriented professional', 'results-driven professional',
  'synergistic', 'leveraging', 'utilizing', 'spearheaded', 'game-changing',
  'cutting-edge', 'world-class', 'best-in-class', 'think outside the box',
]

// Curated skill vocabulary for undeclared-invention scans. A writer that
// slips "Kubernetes" into a bullet/summary WITHOUT declaring it in
// addedKeywords must still be caught: declared weaves go through the
// anchor/admin-flag path, undeclared ones are invented claims.
export const CURATED_SKILL_VOCAB = [
  'Kubernetes', 'Docker', 'Rust', 'Go', 'Golang', 'Java', 'JavaScript',
  'TypeScript', 'Python', 'SQL', 'NoSQL', 'GraphQL', 'REST', 'Tableau',
  'Power BI', 'Snowflake', 'dbt', 'Airflow', 'Kafka', 'Spark', 'React',
  'Angular', 'Vue', 'Node.js', 'Next.js', 'AWS', 'Azure', 'GCP',
  'Salesforce', 'SAP', 'TensorFlow', 'PyTorch', 'Databricks', 'BigQuery',
  'Redshift', 'PostgreSQL', 'MySQL', 'MongoDB', 'Redis', 'Excel', 'Git',
  'Linux', 'Jira', 'Terraform', 'Jenkins', 'Hadoop', 'Scala', 'Kotlin',
  'Swift', 'PHP', 'Ruby', 'Elasticsearch', 'Cassandra', 'DynamoDB',
]
// Ambiguous vocab words need tech context, else "go live" / "rest of the
// team" / "excel at" read as invented skills.
const VOCAB_CONTEXT_RE = {
  Go: /\bGo\b(?![-\s]+(?:to|live|ahead|for|on|back)\b)|\bGolang\b/,
  REST: /\bREST(?:ful)?\b/,
  Excel: /\bExcel\b(?!\s+(?:at|in)\b)/,
  Spark: /\b(?:Apache\s+)?Spark\b(?!\s+(?:interest|change|growth|innovation)\b)/,
}
export function vocabSkillInText(text, skill) {
  const re = VOCAB_CONTEXT_RE[skill]
  if (re) return re.test(foldUnicode(text))
  return wordBoundaryIncludes(text, skill)
}
const MULTIPLIER_WORD_RE = /\b(doubled|tripled|quadrupled|halved|tenfold|twofold|threefold|fourfold|fivefold|hundredfold|2x|3x|10x)\b/gi

/**
 * Catch mistakes in a rewrite. Does not modify text.
 * bullets: [{ bulletId, section, company, roleTitle, dates, isCurrentRole,
 *             original, rewritten, isNewAdded, addedMetrics, addedKeywords,
 *             metricStatus, needsConfirmation }]
 * outputSections: { certifications, achievements, languages, links,
 *                   education, projects, categorizedSkills } as returned.
 */
export function checkRewrite({
  canonicalResume = {},
  bullets = [],
  summary = '',
  originalSummary = '',
  verifiedYoe = '',
  brief = null,
  outputSections = null,
  existingSkills = [],
  targetSkills = [],
  knownBulletIds = null,
  targetRole = '',
} = {}) {
  const issues = []
  const push = (type, severity, bulletId, detail, fix) =>
    issues.push({ type, severity, bulletId: bulletId || null, detail, fix })

  const suggestedBySkill = new Map()
  for (const entry of [...(brief?.skillsToProve || []), ...(brief?.missingSkills || [])]) {
    suggestedBySkill.set(normText(entry.skill), new Set((entry.suggestedBullets || []).map((s) => s.bulletId)))
  }
  const existingSkillSet = new Set((existingSkills || []).map(normText).filter(Boolean))
  const proveSet = new Set((brief?.skillsToProve || []).map((e) => normText(e.skill)))
  const knownCompanies = new Set()
  for (const b of bullets) if (!b.isNewAdded && b.company) knownCompanies.add(normText(b.company))
  for (const exp of canonicalResume?.experiences || canonicalResume?.experience || []) {
    if (exp?.company) knownCompanies.add(normText(exp.company))
  }
  for (const proj of canonicalResume?.projects || []) {
    const name = proj?.name || proj?.title
    if (name) knownCompanies.add(normText(name))
  }

  // Baseline cap 3/resume (27 Dec 2026 IST 02:52, restored): a pair the
  // writer added (the pair was not in the original) is counted in the cap;
  // the candidate's own pair is outside the cap. Review of a vague
  // percent only up to the remaining budget — putting a baseline on all of them
  // makes the resume look heavy/machine-like.
  const bulletText = (b) => String(b?.rewrittenText || b?.rewritten || b?.readyToUseRewrite || '')
  const originalText = (b) => String(b?.original || b?.originalText || '')
  let addedBaselineCount = 0
  let fromAboutFormCount = 0
  for (const b of Array.isArray(bullets) ? bullets : []) {
    if (!b || typeof b !== 'object') continue
    if (extractBaselinePair(bulletText(b)) && !extractBaselinePair(originalText(b))) addedBaselineCount++
    if (/\bfrom\s+about\s+[\d$][^.;]*?\bto\s+about\s+[\d$]/i.test(bulletText(b))) fromAboutFormCount++
  }
  let vagueBaselineBudget = Math.max(0, 3 - addedBaselineCount)
  let baselinePatternFlagged = false
  const openerCounts = new Map()
  const seenRewritten = new Map()
  const seenBulletIds = new Map()
  const knownIdSet = Array.isArray(knownBulletIds) ? new Set(knownBulletIds.map(String)) : null
  const targetSkillSet = new Set([
    ...(targetSkills || []),
    ...(brief?.missingSkills || []).map((e) => e.skill),
    ...(brief?.skillsToProve || []).map((e) => e.skill),
  ].map(normText).filter(Boolean))

  for (const b of Array.isArray(bullets) ? bullets : []) {
    if (!b || typeof b !== 'object') {
      push('empty_bullet', 'error', null, 'Bullet entry is null or not an object.', 'Return a full bullet object for every bulletId.')
      continue
    }
    const id = b.bulletId || null
    if (id) {
      if (seenBulletIds.has(String(id))) {
        push('duplicate_bullet_id', 'error', id,
          `bulletId "${id}" appears more than once in the rewrite output.`,
          'Return exactly one entry per bulletId.')
      } else seenBulletIds.set(String(id), true)
      if (knownIdSet && !b.isNewAdded && !knownIdSet.has(String(id))
          && !isCodeSplitBulletId(id, knownIdSet)) {
        push('unknown_bullet_id', 'error', id,
          `bulletId "${id}" is not a bullet on this resume.`,
          'Use only the exact bulletIds given; invented bullets are dropped.')
      }
    }
    const rewritten = String(b.rewritten || b.rewrittenText || '').trim()
    const original = String(b.original || '').trim()
    if (!rewritten) {
      push('empty_bullet', 'error', id, 'Rewritten bullet is empty.', 'Return the full rewritten bullet text.')
      continue
    }
    const piiInRewritten = rewritten.match(/[^\s]+@[^\s]+\.[a-z]{2,}/i) ||
      rewritten.match(/(?:\+?\d[\d\s().-]{8,}\d)/)
    if (piiInRewritten && !original.includes(piiInRewritten[0])) {
      push('pii_in_bullet', 'error', id,
        `Contact detail "${piiInRewritten[0]}" appears in a rewritten bullet but not the original.`,
        'Remove contact details from bullets; they belong in the header only.')
    }
    // One placeholder definition (utils/placeholderGuard): bracket
    // slots AND numeric-slot X shapes ("Served X+ users", "in
    // X weeks", "__%", "N%") are writer errors; Gen X / 3X survive.
    const placeholderSpan = placeholderHits(rewritten)[0]?.raw
    if (placeholderSpan) {
      push('placeholder', 'error', id,
        `Bullet contains placeholder "${placeholderSpan}" in a numeric slot.`,
        `Remove only "${placeholderSpan}" and finish that clause with the bullet's real work; invent no number or fact.`)
    }

    // Tense (current role present, ended role/project past).
    const expectedTense = b.isCurrentRole ? 'present' : 'past'
    issues.push(...checkBulletTense(rewritten, expectedTense, id))

    const opener = firstWord(rewritten).toLowerCase()
    if (opener) openerCounts.set(opener, (openerCounts.get(opener) || 0) + 1)
    const rwNorm = normText(rewritten)
    if (seenRewritten.has(rwNorm)) {
      push('duplicate_bullet', 'error', id, `Bullet duplicates ${seenRewritten.get(rwNorm)}.`, 'Differentiate it with this role\'s specific work or remove the duplicate.')
    } else seenRewritten.set(rwNorm, id)

    // Duplicate-phrase (27 Dec 2026, Claude six-resume test): a merged
    // bullet repeated a whole clause ("...modernization. — Designing
    // ... validating a bank-owned architecture...") and no gate caught
    // it. Any 6-word phrase repeated non-overlapping in one bullet is
    // garbled merge text, never candidate voice -> error, specific retry.
    {
      const words = rwNorm.split(/\s+/).filter(Boolean)
      const seenPhrase = new Map()
      for (let i = 0; i + 6 <= words.length; i++) {
        const phrase = words.slice(i, i + 6).join(' ')
        if (seenPhrase.has(phrase) && i - seenPhrase.get(phrase) >= 6) {
          push('duplicate_phrase', 'error', id,
            `Phrase "${phrase}" repeats inside one bullet (garbled merge).`,
            'Keep the clause once: delete the repeated copy, touch nothing else, keep every number/tool.')
          break
        }
        if (!seenPhrase.has(phrase)) seenPhrase.set(phrase, i)
      }
    }
    // Vague percent baseline review RESTORED (Aditya, 27 Dec 2026
    // IST 02:52): an improvement percent without before-after = vague;
    // within the cap of 3/resume, add a justified strong-but-defendable
    // baseline on the strongest bullet, and disclose it in prep.
    // Vary the wording but keep the line straight and clear; on a big jump,
    // make the causal link clear. Budget finished = no review (vague ones
    // left because of the cap are deliberately left).
    {
      const vague = detectVaguePercent(rewritten)
      if (vague.vague && vagueBaselineBudget > 0) {
        vagueBaselineBudget--
        push('vague_percent_baseline', 'review', id,
          `Percent claim ${vague.percents.join('/ ')}% has no before-after baseline.`,
          'Add a justified before-after baseline sized around the candidate percent (percent unchanged, strong but defendable, original scale first), plain varied wording — not the same "from about X to about Y" shape as other bullets — declare it as suggested_baseline for the prep document (please check / swap / defend), and if the jump is large state the causal link in the same bullet. Reader math must match exactly: change divided by before.')
      }
    }
    // Baseline math (27 Dec 2026 IST, Claude baseline-zip result):
    // if both percent + before-after are present, the calculation must be the reader's —
    // "sped up 60%, 8 days to 5" aur "efficiency up 40%, 10 to 7"
    // were right by speed/efficiency calculation but looked wrong to the reader.
    // Mismatch = error, with an exact fix instruction.
    // Same-looking pattern (27 Dec 2026 IST 02:52): the "from about X to
    // about Y" form more than once in one resume = a machine
    // tell. Vary the wording, but keep the line straight and clear.
    if (!baselinePatternFlagged && fromAboutFormCount > 1
        && /\bfrom\s+about\s+[\d$][^.;]*?\bto\s+about\s+[\d$]/i.test(rewritten)) {
      baselinePatternFlagged = true
      push('baseline_pattern_repeat', 'review', id,
        `"from about X to about Y" baseline shape repeats ${fromAboutFormCount} times in this resume.`,
        'Keep at most one bullet in that shape; rewrite the other baseline clauses in plain varied forms ("about 10 days before, about 7 now", "down to about 8 from about 10", "(about 2.5 seconds before, about 1.5 now)") — straight and easy to read, no convoluted phrasing, numbers unchanged.')
    }
    {
      const math = checkBaselineMath(rewritten)
      for (const issue of math.issues) {
        push('baseline_math_mismatch', 'error', id,
          `Claim ${issue.claimPercent}% but before-to-after math is about ${issue.impliedPercent}%.`,
          issue.fix)
      }
    }
    // Three quality rules (Aditya, 27 Dec 2026 IST 03:03):
    // 1. A label (Personal/Work/Academic Project, Internship)
    //    only when explicit in the original; invent = error.
    // 2. A weak number is removed only if it is our added/suggested one;
    //    the dropped_number gate already protects the candidate's original
    //    number, and this check does not touch it at all.
    // 3. Fraud precision/recall only when both are in the original;
    //    one/none = invent error, both present but only
    //    accuracy stated = review.
    for (const issue of checkLabelRule({
      original,
      originalContext: `${b.roleTitle || ''} ${b.company || ''}`,
      rewritten,
    })) {
      push('invented_label', 'error', id,
        `Label "${issue.label}" appears but the candidate's original does not explicitly say it.`,
        issue.fix)
    }
    for (const issue of checkWeakSuggestedRule({
      addedMetrics: Array.isArray(b.addedMetrics) ? b.addedMetrics : [],
      rewritten,
    })) {
      push('weak_suggested_metric', 'review', id,
        `Our added number "${issue.metric}" is weak and dilutes the bullet.`,
        issue.fix)
    }
    for (const issue of checkFraudMetricRule({ original, rewritten })) {
      push(issue.kind, issue.kind === 'invented_precision_recall' ? 'error' : 'review', id,
        issue.kind === 'invented_precision_recall'
          ? 'Precision/recall wording added to a fraud bullet whose original does not contain both words.'
          : 'Fraud bullet original says precision and recall but rewrite falls back to bare accuracy.',
        issue.fix)
    }
    const wordCount = rewritten.split(/\s+/).length
    if (wordCount > 32) push('verbose_bullet', 'error', id, `Bullet is ${wordCount} words (hard cap 32).`, 'Condense to 12-28 words without dropping verified numbers.')
    const _bannedHit = String(rewritten || '').match(/\b(?:seamless|leveraging|spearheaded|synergy|synergies|dynamic|impactful|cutting-edge|results-driven|detail-oriented|team player|go-getter|utilize|in order to|responsible for|tasked with|various|numerous|multiple|excellence|world-class|best-in-class|passionate about)\b/i)
    if (_bannedHit) {
      push('banned_word', 'error', id, `Banned buzzword/filler "${_bannedHit[0]}" found.`, 'Replace with direct action verb and concrete scope/result.')
    }
    if ((String(rewritten || '').match(/\(/g) || []).length > (String(rewritten || '').match(/\)/g) || []).length) {
      push('unclosed_paren', 'error', id, 'Unclosed parenthesis "(" in bullet.', 'Balance or remove the incomplete parenthetical.')
    }
    {
      const counts = new Map()
      for (const w of rwNorm.split(/\s+/)) if (w.length >= 3) counts.set(w, (counts.get(w) || 0) + 1)
      const stuffed = [...counts.entries()].find(([w, n]) => n >= 3 && !STOPWORDS.has(w) && !normText(original).includes(`${w} ${w}`))
      if (stuffed) {
        push('keyword_stuffing', 'error', id,
          `"${stuffed[0]}" repeats ${stuffed[1]} times in one bullet (max 2).`,
          'Say it at most twice, naturally; repetition reads as ATS stuffing to a human reviewer.')
      }
    }
    for (const phrase of GENERIC_PHRASES) {
      if (rwNorm.includes(phrase) && !normText(original).includes(phrase)) {
        push('generic_bullet', 'review', id, `Generic phrase "${phrase}" added.`, 'Replace with the candidate\'s specific work and outcome.')
        break
      }
    }

    if (b.isNewAdded) {
      // A new bullet is invented experience unless it only proves a skill
      // the candidate already lists, sits in a real role/project, and is
      // flagged for admin confirmation before anything is sent.
      // Declared keywords only: any existing skill WORD appearing in the
      // new bullet ("Configure Facets rules for Medicaid plans" contains
      // Medicaid) must not legitimize invented experience.
      const provesExisting = (b.addedKeywords || []).some(
        (k) => existingSkillSet.has(normText(k)) || proveSet.has(normText(k))
      ) && !(b.addedKeywords || []).some(
        (k) => !existingSkillSet.has(normText(k)) && !proveSet.has(normText(k))
      )
      if (!provesExisting) {
        push('invented_experience', 'error', id,
          'New bullet does not prove any skill already in the candidate\'s Skills section.',
          'Remove this bullet, or rewrite it only around an existing listed skill.')
      }
      if (b.company && knownCompanies.size > 0 && !knownCompanies.has(normText(b.company))) {
        push('invented_experience', 'error', id,
          `New bullet is placed at "${b.company}", which is not a role/project on the resume.`,
          'Place it in an existing role/project or remove it.')
      }
      if (!b.needsConfirmation) {
        push('unflagged_new_bullet', 'error', id,
          'New bullet is not flagged needsConfirmation.',
          'Flag it so admin verifies it with the candidate before sending.')
      }
    } else if (original) {
      // Traceability: a rewrite must still be about the original work.
      // Sprint 5C: distinguish a genuine synonym/paraphrased rewrite that
      // preserves every original verified number from a fabricated bullet.
      const ratio = overlapRatio(contentTokens(original), contentTokens(rewritten))
      const origNums = extractNumberTokens(original)
      const rwNumValues = new Set(extractNumberTokens(rewritten).map((t) => t.value))
      const preservesAllOrigMetrics = origNums.length > 0 && origNums.every((t) => rwNumValues.has(t.value))
      const inventsDollarOrIntern = (/\$\s?\d/.test(rewritten) && !/\$\s?\d/.test(original))
        || (/\bintern(ship)?\b/i.test(rewritten) && !/\bintern(ship)?\b/i.test(original))
      if (contentTokens(original).size >= 4 && ratio < 0.15) {
        if (preservesAllOrigMetrics && !inventsDollarOrIntern) {
          push('weak_traceability', 'review', id,
            `Paraphrased bullet preserves original metrics (overlap ${Math.round(ratio * 100)}%).`,
            'Verify phrasing matches the original work; no fact was dropped.')
        } else {
          push('invented_experience', 'error', id,
            `Rewritten bullet barely traces to the original (overlap ${Math.round(ratio * 100)}%).`,
            'Rewrite the original work itself; do not replace it with different experience.')
        }
      } else if (contentTokens(original).size >= 4 && ratio < 0.3) {
        push('weak_traceability', 'review', id,
          `Rewritten bullet weakly traces to the original (overlap ${Math.round(ratio * 100)}%).`,
          'Confirm every claim in it comes from the original bullet.')
      }
      // Dropped verified numbers: EXACT token match (value+unit). A
      // prefix is not preservation: 5 -> 50 is a different claim.
      const rwTokens = extractNumberTokens(rewritten)
      const rwKeys = new Set(rwTokens.map((t) => t.key))
      const dropped = extractNumberTokens(original).filter((t) => !rwKeys.has(t.key))
      if (dropped.length > 0) {
        push('dropped_number', 'error', id,
          `Original number(s) dropped or changed: ${[...new Set(dropped.map((t) => t.raw))].join(', ')}.`,
          'Restore the exact original number(s) and qualifiers; do not scale them.')
      }
      // Qualifier loss strengthens a claim ("up to 30%" -> "30%", "5+" -> "5").
      for (const origTok of extractNumberTokens(original)) {
        const match = rwTokens.find((t) => t.key === origTok.key)
        if (!match) continue
        if (origTok.qualifier && !match.qualifier) {
          push('qualifier_dropped', 'error', id,
            `Qualifier "${origTok.qualifier}" dropped from "${origTok.raw}", strengthening the claim.`,
            `Restore the qualifier: write "${origTok.raw}" exactly.`)
        }
        if (origTok.plus && !match.plus && !match.qualifier) {
          push('qualifier_dropped', 'error', id,
            `Trailing "+" dropped from "${origTok.raw}".`,
            `Restore it: write "${origTok.raw}" exactly.`)
        }
      }
      // Negation / direction flip: Reduced -> Increased is a different truth.
      const origDir = directionOf(original)
      const rwDir = directionOf(rewritten)
      if (origDir && rwDir && origDir.dir !== rwDir.dir) {
        // Pure flip (original only down, rewrite only up, or vice versa)
        // is a reversed claim = error. Mixed-direction bullets
        // ("reduced effort, increasing accuracy") stay review: first-stem
        // order alone cannot prove a flip there.
        const origDirs = directionsIn(original)
        const rwDirs = directionsIn(rewritten)
        const pureFlip = origDirs.size === 1 && rwDirs.size === 1
        push('negation_flip', pureFlip ? 'error' : 'review', id,
          `Direction flipped: original says "${origDir.stem}..." (${origDir.dir}) but rewrite says "${rwDir.stem}..." (${rwDir.dir}).`,
          'Keep the original direction of the result; never invert what happened.')
      }
    }

    // Metrics: suggested numbers must be listed + flagged; scale must fit.
    // Exact tokens, spelled-out numbers included ("forty teams" counts).
    const origKeys = new Set(extractNumberTokens(original).map((t) => t.key))
    // Tech version numbers are not metrics: proving a declared skill
    // "React.js 19" as "React 19 applications" must not demand an
    // addedMetrics flag for "19" (real-resume false positive, 22 Dec 2026).
    const versionNumbers = new Set()
    for (const vm of rewritten.matchAll(/\b(?:react|angular|vue|java|python|node|bootstrap|oauth|spring|typescript|javascript|html|css|webpack|jest|kubernetes|docker|postgresql|postgres|mysql|mongodb|redis|kafka|elasticsearch|next|express|django|flask|laravel|rails|php|dotnet|\.net|go|rust|swift|kotlin|android|ios)\s*(?:\.js)?\s*v?(\d+(?:\.\d+)*)/gi)) {
      versionNumbers.add(vm[1])
    }
    const newNumberTokens = extractNumberTokens(rewritten).filter((t) =>
      !origKeys.has(t.key) && !(versionNumbers.has(String(t.value)) && !/[%$+]/.test(t.raw)))
    const newNumbers = newNumberTokens.map((t) => t.raw)
    const listedMetrics = Array.isArray(b.addedMetrics) ? b.addedMetrics : []
    // Every new number must be covered by a declaration, not just one of
    // them: declaring "25%" while hiding a second invented "45%" in the
    // same bullet passed this guard (critic probe, 23 Dec 2026) and only
    // the DOCX gate caught it, leaving a dangling stripped sentence.
    // Coverage mirrors metricLadder.tokenDeclared: same value, strong
    // unit (%/x/k/m/b) exact, weak unit either side empty or equal.
    // Verify7: a declared suggestedBaseline IS a declaration — its
    // pair numbers are prep-disclosed suggested sizes, not invented
    // unflagged numbers. Counting only addedMetrics flagged every
    // honest baseline "metric_unflagged" (exp_001_b08 about 7 days,
    // exp_002_b02 about 1.5) and blocked the ship gate.
    const baselineDeclaration = typeof b.suggestedBaseline === 'string'
      && b.suggestedBaseline.trim() ? [b.suggestedBaseline] : []
    const declaredTokens = [...listedMetrics, ...baselineDeclaration]
      .flatMap((d) => extractNumberTokens(String(d)))
    const uncovered = newNumberTokens.filter((t) => !declaredTokens.some((d) =>
      d.value === t.value &&
      (['%', 'x', 'k', 'm', 'b'].includes(t.unit)
        ? d.unit === t.unit
        : (!d.unit || !t.unit || d.unit === t.unit))))
    if (uncovered.length > 0) {
      push('metric_unflagged', 'error', id,
        listedMetrics.length === 0 && baselineDeclaration.length === 0
          ? `New number(s) ${[...new Set(newNumbers)].join(', ')} appear but addedMetrics is empty.`
          : `New number(s) ${[...new Set(uncovered.map((t) => t.raw))].join(', ')} are not covered by addedMetrics [${listedMetrics.join(', ')}]${baselineDeclaration.length ? ` or suggestedBaseline "${baselineDeclaration[0]}"` : ''}.`,
        'List every suggested metric in addedMetrics (a baseline pair in suggestedBaseline) so it stays flagged suggested_unverified for admin.')
    }
    if (listedMetrics.length > 0 && b.metricStatus !== 'suggested_unverified') {
      push('metric_unflagged', 'error', id,
        `addedMetrics present but metricStatus is "${b.metricStatus || 'missing'}", not "suggested_unverified".`,
        'Set metricStatus to suggested_unverified; suggested metrics are never verified facts.')
    }
    // Suggested-size policy (v7 metric cap): a declared result claim
    // over 50% (95% cut) is blocked even when declared; scope share
    // ("80% of SKUs") is the only exception. Original candidate
    // percentages are preserved claims, never size-blocked.
    // Basis (Lane A audit, 28 Dec): an empty/junk metricBasis (junk
    // filler "a" x21 is not a basis) no longer drops a clean rewrite
    // as an error — callers revert on errors, and a basis that was
    // simply not stored must not lose the bullet. It is a review
    // flag: metricLadder reconstructs the basis honestly and flags
    // basisMissing/basisReconstructed in prep/admin disclosure.
    if (listedMetrics.length > 0 &&
        (b.requireMetricBasis === true ||
          ['metricBasis', 'metricVerify', 'metricInterviewQuestion', 'metricDefend']
            .some((k) => k in b)) &&
        !isQualityMetricBasis(b.metricBasis)) {
      push('metric_basis_missing', 'review', id,
        `Declared suggested metric(s) ${listedMetrics.join(', ')} have an empty or junk metricBasis; rewrite kept, basis reconstructed and flagged for verify.`,
        'Fill metricBasis with why this size makes sense for this work, or verify the reconstructed basis with the candidate.')
    }
    // Fraction-word result claims (critic v8/D HIGH): "by one-third",
    // "by a quarter", "two-thirds fewer" carry no digit, so the
    // number-token scan above cannot see them. Same shared
    // tokenizer as the gate/cap: a new fraction family must be
    // declared (spelling-blind), and a declared fraction over the
    // 50% suggested limit ("two-thirds" = 67%) is blocked here so
    // the weaver reverts instead of landing it.
    const origFractionFamilies = new Set(
      fractionClaimsIn(original).map((f) => f.family))
    const declaredFractionFamilies = new Set(listedMetrics
      .map((m) => parseFractionDeclaration(m)?.family).filter(Boolean))
    for (const f of fractionClaimsIn(rewritten)) {
      if (origFractionFamilies.has(f.family)) continue
      if (!declaredFractionFamilies.has(f.family)) {
        push('metric_unflagged', 'error', id,
          `New fraction result claim "${f.raw}" (${f.value}%) appears but addedMetrics does not declare it.`,
          'Declare the fraction in addedMetrics as a suggested metric with a basis, or remove it.')
      } else if (f.value > 50) {
        push('suggested_metric_too_large', 'error', id,
          `Suggested fraction result "${f.raw}" is ${f.value}%, over the 50% limit for a suggested result.`,
          'Use a modest, defendable suggested size (15-35%), a scope/time number, or a qualitative outcome.')
      }
    }
    // Local mirror of metricLadder.SUGGESTED_PERCENT_MAX (importing it
    // here would cycle: metricLadder imports extractNumberTokens from
    // this module). Only NEW percent tokens are size-blocked; the
    // candidate's own original percent is preservation, not suggestion.
    for (const t of newNumberTokens) {
      if (t.unit !== '%' || parseFloat(t.value) <= 50) continue
      const esc = String(t.value).replace('.', '\\.')
      const scopeShare = new RegExp(
        `\\b${esc}\\s*(?:%|percent)\\s+(?:of|coverage|share|proportion)\\b|\\b(?:coverage|share|proportion)\\s+of\\b[^,.;]{0,40}?\\b${esc}\\s*(?:%|percent)`, 'i')
        .test(rewritten) ||
        listedMetrics.some((metric) => new RegExp(`\\b${esc}\\s*(?:%|percent)\\s+of\\b`, 'i').test(String(metric)))
      if (!scopeShare) {
        push('suggested_metric_too_large', 'error', id,
          `Suggested result metric "${t.raw}" is ${t.value}%, over the 50% limit for a suggested result.`,
          'Use a modest, defendable suggested size (15-35%), a scope/time number, or a qualitative outcome.')
      }
    }
    if (newNumbers.length > 2) {
      push('metric_overstacking', 'review', id,
        `${newNumbers.length} new numbers stacked in one bullet.`,
        'Keep at most 1-2 suggested metrics that naturally fit this work.')
    }
    const pctOver = rewritten.match(/\b(?:reduc\w*|cut|lower\w*|decreas\w*|drop\w*)\b[^.]{0,40}?\b(1\d\d|[2-9]\d\d)%/i) ||
      rewritten.match(/\b(1\d\d|[2-9]\d\d)%\s*(?:reduction|decrease|drop|decline|lower|less|fewer)\b/i)
    if (pctOver) {
      push('metric_no_sense', 'error', id,
        `Impossible reduction of ${pctOver[1]}%.`, 'Use a plausible suggested metric or a qualitative outcome.')
    }
    const boundedOver = rewritten.match(
      /\b(?:accuracy|coverage|uptime|retention|satisfaction|completion|pass\s+rate|success\s+rate|adoption|utilization|compliance)\b[^.]{0,30}?\b(1\d\d|[2-9]\d\d)%/i
    ) || rewritten.match(
      /\b(1\d\d|[2-9]\d\d)%\s*(?:accuracy|coverage|uptime|retention|satisfaction|completion|pass\s+rate|success\s+rate|adoption|utilization|compliance)\b/i
    )
    if (boundedOver) {
      push('metric_no_sense', 'error', id,
        `Impossible bounded metric of ${boundedOver[1]}% (cannot exceed 100%).`,
        'Use a plausible suggested metric at or below 100%, or a qualitative outcome.')
    }
    if (b.section === 'projects' && !/\$/.test(original) && /\$\s*\d+(?:\.\d+)?\s*[mb]\b|\b\d+(?:\.\d+)?\s*tb\b|\bmillion\s+users?\b/i.test(rewritten)) {
      push('metric_no_sense', 'error', id,
        'Project bullet gained enterprise-scale money/data/users not in the original.',
        'Use project-scale metrics (dataset size, accuracy, latency, hours) or none.')
    }

    // Skill sense: woven skill must connect to this bullet's work.
    for (const kw of Array.isArray(b.addedKeywords) ? b.addedKeywords : []) {
      const kwNorm = normText(kw)
      if (!kwNorm) continue
      if (isNonUseSkillContext(kw, original)) {
        push('skill_no_sense', 'error', id,
          `Skill "${kw}" appears in the original only in a licence/invoice or migration-away context; weaving it claims usage that did not happen.`,
          `Remove "${kw}" from this bullet.`)
        continue
      }
      if (wordBoundaryIncludes(original, kw)) continue
      const suggested = suggestedBySkill.get(kwNorm)
      if (suggested && suggested.has(id)) continue
      if (anchorScore(kw, original).score >= 2) continue
      const isBriefTarget = suggestedBySkill.has(kwNorm) || targetSkillSet.has(kwNorm) || existingSkillSet.has(kwNorm)
      push('skill_no_sense', 'review', id,
        `Skill "${kw}" was woven in but code found no anchor in this bullet's original work${isBriefTarget ? '' : ' and it is in neither the Skills section nor the JD target list'}.`,
        `Keep "${kw}" only if it genuinely fits this bullet's work; otherwise move it to a bullet where it makes sense or leave it out.`)
    }
  }

  // Undeclared invented skill / multiplier word in a rewritten bullet:
  // declaring a weave in addedKeywords is what routes it to anchor checks
  // + admin flags; slipping it in undeclared bypassed every guard.
  for (const b of Array.isArray(bullets) ? bullets : []) {
    if (!b || typeof b !== 'object') continue
    // Bound the scan: a 360k-char "bullet" must not stall the guard
    // (it already fails verbose_bullet); skills live in the head.
    const rewritten = String(b.rewritten || b.rewrittenText || '').slice(0, 4000)
    const original = String(b.original || '').slice(0, 4000)
    if (!rewritten.trim()) continue
    const declared = new Set((Array.isArray(b.addedKeywords) ? b.addedKeywords : []).map(normText))
    for (const sk of CURATED_SKILL_VOCAB) {
      if (vocabSkillInText(rewritten, sk) && !vocabSkillInText(original, sk) &&
          !existingSkillSet.has(normText(sk)) && !declared.has(normText(sk)) &&
          ![...existingSkillSet].some((k) => k && (wordBoundaryIncludes(sk, k) || wordBoundaryIncludes(k, sk)))) {
        push('invented_skill', 'error', b.bulletId || null,
          `Bullet claims skill "${sk}" which is not in the original bullet, the Skills section, or declared addedKeywords.`,
          `Remove "${sk}", or declare it in addedKeywords so it is anchor-checked and admin-flagged.`)
      }
    }
    const origMult = new Set((foldUnicode(original).match(MULTIPLIER_WORD_RE) || []).map((w) => w.toLowerCase()))
    for (const w of foldUnicode(rewritten).match(MULTIPLIER_WORD_RE) || []) {
      if (!origMult.has(w.toLowerCase())) {
        push('metric_unflagged', 'error', b.bulletId || null,
          `Multiplier claim "${w}" appears but was not in the original bullet; it is an unflagged invented metric.`,
          'Remove the multiplier, or list it in addedMetrics as suggested_unverified for admin verification.')
      }
    }
  }

  for (const [opener, count] of openerCounts) {
    if (count >= 3) {
      const ids = (Array.isArray(bullets) ? bullets : [])
        .filter((b) => firstWord(String(b?.rewritten || b?.rewrittenText || '')).toLowerCase() === opener)
        .map((b) => b.bulletId).filter(Boolean)
      push('generic_bullet', 'review', ids[2] || null,
        `Opener "${opener}" repeats ${count} times on bullets ${ids.join(', ')}.`,
        `Change only the opening verb "${opener}" on ${ids.slice(2).join(', ') || 'the later bullets'} to the verb of that bullet's actual work; keep the first two and touch nothing else.`)
    }
  }

  // YOE invention (summary + bullets, every phrasing route: "9 years",
  // "9-year", "nine years", "a decade", "since 2015").
  const summaryText = String(summary || '')
  const yoeClaims = [...yoeClaimsIn(summaryText, 'summary')]
  for (const b of Array.isArray(bullets) ? bullets : []) {
    if (!b || typeof b !== 'object' || b.isNewAdded) continue
    const origYears = new Set(yoeClaimsIn(b.original || '', 'bullet').map((c) => c.years))
    for (const claim of yoeClaimsIn(b.rewritten || b.rewrittenText || '', 'bullet')) {
      if (!origYears.has(claim.years)) yoeClaims.push({ ...claim, bulletId: b.bulletId || null })
    }
  }
  const verifiedNum = parseFloat(String(verifiedYoe || '').match(/\d+(?:\.\d+)?/)?.[0] || '')
  const originalYoeNums = new Set(yoeClaimsIn(originalSummary || '', 'summary').map((c) => c.years))
  for (const claim of yoeClaims) {
    if (Number.isFinite(verifiedNum) && verifiedNum > 0) {
      // "since YYYY" / decade phrasings imply a span; flag when it exceeds
      // verified YOE by more than a year of rounding.
      const tolerance = claim.since || claim.raw === 'a decade' ? 1 : 0.01
      if (Math.abs(claim.years - verifiedNum) > tolerance) {
        push('yoe_invented', 'error', claim.bulletId || null,
          `${claim.where === 'summary' ? 'Summary' : 'Bullet'} claims "${claim.raw}" (~${claim.years} years) but verified YOE is "${verifiedYoe}".`,
          `Use exactly "${verifiedYoe}" or mention no years.`)
      }
    } else if (claim.where === 'summary' && !originalYoeNums.has(claim.years)) {
      push('yoe_invented', 'error', null,
        `Summary claims "${claim.raw}" but YOE is unverified and the original summary did not state it.`,
        'Remove the years claim; do not invent experience length.')
    } else if (claim.where === 'bullet') {
      push('yoe_invented', 'error', claim.bulletId || null,
        `Bullet claims "${claim.raw}" but YOE is unverified and the original bullet did not state it.`,
        'Remove the years claim from the bullet.')
    }
  }

  // Summary voice gate (Aditya 27 Dec 2026): the output voice must match the code
  // decision (brief.summaryVoice) — on a no-I decision, I/my/me 0;
  // on a first-person decision, I 1-4 natural, empty phrase 0, 40-75
  // words, a specific number/tool present. A small fault = an exact fix
  // instruction back to the writer (small-fault pattern), not a fallback.
  if (brief?.summaryVoice?.voice && summaryText) {
    const voiceGate = checkSummaryVoiceOutput(summaryText, brief.summaryVoice)
    for (const issue of voiceGate.issues) {
      push(issue.type, 'error', null,
        `Summary voice gate: ${issue.detail || issue.type} (decision ${brief.summaryVoice.voice}/${brief.summaryVoice.mode}).`,
        issue.fix)
    }
  }
  // Summary overview critic gate (Aditya 27 Dec 2026 03:09): the summary
  // must be an overview of the whole resume — strong point coverage, proven skill,
  // a real metric, no tool-list opening, no empty phrase, 40-75, top-fact coverage and summary tense
  // words. Code measurement here, decision piggybacked in the same critic call
  // (summaryCoverage packet), no separate call. A gap = an exact small fix.
  if (summaryText) {
    const cov = measureSummaryCoverage({ summary: summaryText, bullets,
      skills: existingSkills, targetRole: brief?.targetRole || targetRole || '',
      // 28 Dec verify5: declared top facts come from the candidate's
      // own summary — same must-cover set the ship repair enforces.
      originalSummary: originalSummary || '' })
    for (const issue of cov.issues) {
      // the words/empty voice gate already gives an error — no duplicate.
      if ((issue.slot === 'words' || issue.slot === 'no_khaali')
        && brief?.summaryVoice?.voice) continue
      // Point 7 (27 Dec 2026): coverage is error-severity — the error goes into
      // the fix round, and a remaining error blocks admin review; a weak
      // summary does not ship silently. Applicability is in summaryCritic
      // (if metric/proven/role is not possible, review).
      push(issue.type, issue.severity || 'error', null, issue.detail, issue.fix)
    }
  }
  // Machine tell gate (27 Dec 2026, unseen machine 62% vs original
  // 42.5%): opener repetition, same length, template measurement, empty
  // phrase, candidate words missing — a review issue from the code measurement
  // with an exact fix (small-fault pattern), not a delivery block; the critic
  // will adjudicate. A summary empty phrase is already an error in the voice gate;
  // here the bullet/template signs are caught.
  {
    const rewrittenBullets = (Array.isArray(bullets) ? bullets : [])
      .map((b) => b?.rewritten || b?.rewrittenText || '').filter(Boolean)
    if (rewrittenBullets.length >= 3) {
      const tell = measureMachineTell({ bullets: rewrittenBullets,
        summary: summaryText,
        originalBullets: (Array.isArray(bullets) ? bullets : [])
          .map((b) => b?.original || '').filter(Boolean) })
      for (const issue of tell.issues) {
        // The summary-only empty phrase already errors in the voice gate;
        // do not make a duplicate here when there is no empty phrase in a bullet.
        if (issue.type === 'machine_khaali_phrase' && brief?.summaryVoice?.voice
            && !rewrittenBullets.some((t) => tell.khaaliPhrases
              .some((ph) => t.toLowerCase().includes(ph)))) continue
        push(issue.type, 'review', null,
          `Machine tell measurement ${tell.machineTellPct}% (template ${tell.templatePct}%, opener diversity ${tell.openerDiversityPct}%, length CV ${tell.lengthCvPct}%): ${issue.detail}`,
          issue.fix)
      }
    }
  }
  // Summary invention: new metrics / missing skills appearing only in the
  // rewritten summary are unflagged claims (no addedMetrics mechanism there).
  // Verify14: a summary number that traces to a bullet's declared
  // suggestedBaseline / addedMetrics AND is present in that bullet's
  // shipped rewritten text is prep-disclosed suggested — same status as
  // in the bullet — not invented (the rebuild summary copies the shipped
  // baseline clause, e.g. exp_002_b02 "down to about 1.5 seconds from
  // about 2.5", and flagging it blocked the ship gate). Declaration
  // alone without the number in the shipped text is a phantom and earns
  // no credit; shipped text without a declaration earns none either.
  // Exact token keys (value|unit, extractNumberTokens) on all three
  // legs, same as the original-number credit below.
  if (summaryText) {
    const origSummaryKeys = new Set(extractNumberTokens(originalSummary || '').map((t) => t.key))
    const origBulletKeys = new Set(
      (Array.isArray(bullets) ? bullets : []).flatMap((b) => extractNumberTokens(b?.original || '').map((t) => t.key))
    )
    const declaredShippedKeys = new Set()
    for (const b of Array.isArray(bullets) ? bullets : []) {
      if (!b || typeof b !== 'object') continue
      const declarations = [
        ...(typeof b.suggestedBaseline === 'string' && b.suggestedBaseline.trim()
          ? [b.suggestedBaseline] : []),
        ...(Array.isArray(b.addedMetrics) ? b.addedMetrics : []),
      ]
      if (declarations.length === 0) continue
      const shippedKeys = new Set(
        extractNumberTokens(b.rewritten || b.rewrittenText || '').map((t) => t.key))
      for (const d of declarations) {
        for (const t of extractNumberTokens(String(d))) {
          if (shippedKeys.has(t.key)) declaredShippedKeys.add(t.key)
        }
      }
    }
    // Sprint 5I: collect literal number tokens from canonical original resume fields
    // (headline, company/role titles, projects, skills, certs, achievements) so terms
    // like "Fortune 500" or standards present in the original resume are NEVER flagged
    // as invented summary metrics — while truly invented figures (e.g. "$2M revenue") stay blocked.
    const origCanonicalCorpus = [
      canonicalResume?.headline || canonicalResume?.candidate?.headline || '',
      canonicalResume?.summary?.text || canonicalResume?.summary || '',
      ...((canonicalResume?.experiences || canonicalResume?.experience || [])
        .map((e) => `${e?.company || ''} ${e?.role || e?.title || ''} ${e?.description || ''} ${Array.isArray(e?.bullets) ? e.bullets.join(' ') : ''}`)),
      ...((canonicalResume?.projects || [])
        .map((p) => `${p?.name || p?.title || ''} ${p?.description || ''} ${Array.isArray(p?.bullets) ? p.bullets.join(' ') : ''}`)),
      ...((Array.isArray(canonicalResume?.skills) ? canonicalResume.skills : [])
        .map((s) => (typeof s === 'string' ? s : s?.name || ''))),
      ...((Array.isArray(canonicalResume?.certifications) ? canonicalResume.certifications : [])
        .map((c) => (typeof c === 'string' ? c : c?.name || ''))),
      ...((Array.isArray(canonicalResume?.achievements) ? canonicalResume.achievements : [])
        .map((a) => (typeof a === 'string' ? a : a?.text || a?.title || ''))),
    ].join(' ')
    const origCanonicalKeys = new Set(extractNumberTokens(origCanonicalCorpus).map((t) => t.key))
    const origCanonicalRawDigits = origCanonicalCorpus
    for (const tok of extractNumberTokens(summaryText)) {
      if (/years?|yrs?/.test(tok.unit)) continue // YOE handled above
      // "3+ years" tokenizes with the unit separated by '+'; the verified
      // YOE figure is not an invented summary metric.
      if (Number.isFinite(verifiedNum) && verifiedNum > 0 &&
          parseFloat(tok.value) === verifiedNum &&
          // Regex-audit 28 Dec: tok.value is literal — unescaped
          // dot let "2.5" match "2x5 years" and exempt an invented
          // summary metric. Escape the dot; left lookaround stops
          // "2.5" matching inside "12.5 years".
          new RegExp(`(?<![\\d.])${String(tok.value).replace(/\./g, '\\.')}\\+?\\s*(?:years?|yrs?)\\b`, 'i').test(summaryText)) continue
      const literalInOriginal = Boolean(tok.raw && /^\d+$/.test(String(tok.raw).trim()) &&
        new RegExp(`(?<!\\d)${String(tok.raw).trim()}(?!\\d)`).test(origCanonicalRawDigits))
      if (!origSummaryKeys.has(tok.key) && !origBulletKeys.has(tok.key) &&
          !origCanonicalKeys.has(tok.key) && !literalInOriginal &&
          !declaredShippedKeys.has(tok.key)) {
        push('summary_invented_metric', 'error', null,
          `Summary metric "${tok.raw}" appears in neither the original summary, any original bullet, nor a declared suggested baseline/metric shipped in a bullet.`,
          'Remove it, or use only a verified headline figure with its qualifier.')
      }
    }
    const summarySkillCandidates = new Set([
      ...(brief?.missingSkills || []).map((e) => e.skill),
      ...(targetSkills || []),
      // Curated vocabulary so an undeclared invented skill in the summary
      // is caught even when it is in neither original nor target list.
      ...CURATED_SKILL_VOCAB,
    ].filter(Boolean))
    for (const sk of summarySkillCandidates) {
      if (sk && vocabSkillInText(summaryText, sk) && !vocabSkillInText(originalSummary || '', sk) &&
          !existingSkillSet.has(normText(sk)) &&
          !(bullets || []).some((b) => wordBoundaryIncludes(b?.original || '', sk))) {
        push('summary_invented_skill', 'error', null,
          `Summary claims skill "${sk}" which is not in the candidate's Skills section, original summary, or original bullets.`,
          `Remove "${sk}" from the summary until the candidate confirms it.`)
      }
    }
  }
  // Fresher/junior inflated to Senior/Staff/Principal in the summary when
  // neither the original summary nor any real role title carries it.
  {
    const seniorRe = /\b(senior|staff|principal|distinguished|lead|manager)\b/i
    const roleTitles = (canonicalResume?.experiences || canonicalResume?.experience || [])
      .map((e) => e?.role || e?.title || '').join(' ')
    if (seniorRe.test(foldUnicode(summaryText)) && !seniorRe.test(foldUnicode(originalSummary || '')) &&
        !seniorRe.test(foldUnicode(roleTitles)) &&
        (!Number.isFinite(verifiedNum) || verifiedNum < 5)) {
      const levelSpan = summaryText.match(seniorRe)?.[0] || 'Senior'
      push('seniority_invented', 'error', null,
        `Summary claims level "${levelSpan}" that no original role title or verified experience supports.`,
        `Remove only "${levelSpan}" from the summary title phrase; use the candidate's real level, touch nothing else.`)
    }
  }
  if (Number.isFinite(verifiedNum) && verifiedNum > 0 && verifiedNum < 5 && /\bexpert in\b|\bmastery of\b/i.test(summaryText)) {
    const expertSpan = summaryText.match(/\bexpert in\b|\bmastery of\b/i)?.[0] || 'Expert in'
    push('generic_bullet', 'review', null,
      `Summary says "${expertSpan}" with ${verifiedYoe} verified experience.`,
      `Replace only "${expertSpan}" with "Skilled in" / "Hands-on with"; touch nothing else in the summary.`)
  }

  // Section preservation: nothing present in canonical may vanish in output.
  if (outputSections && typeof outputSections === 'object') {
    for (const field of ['certifications', 'achievements', 'languages', 'links', 'education', 'projects']) {
      const input = Array.isArray(canonicalResume?.[field]) ? canonicalResume[field] : []
      const output = Array.isArray(outputSections[field]) ? outputSections[field] : []
      // Reverse direction: an output item that traces to nothing in the
      // canonical section is invented (fake cert, fake LinkedIn link,
      // upgraded degree) — section loss checks alone let it sail through.
      {
        const inputCorpus = normText(input.map((o) => itemText(o)).join(' | '))
        const inputUrls = new Set(input.map((o) => normText(typeof o === 'object' ? (o.url || '') : '')).filter(Boolean))
        for (const outItem of output) {
          const outText = itemText(outItem)
          const outUrl = typeof outItem === 'object' ? normText(outItem.url || '') : ''
          if (outUrl && inputUrls.has(outUrl)) continue
          const outTokens = [...contentTokens(outText)]
          if (outTokens.length === 0) continue
          const traced = outTokens.filter((t) => inputCorpus.includes(t)).length
          if (traced / outTokens.length < 0.6) {
            push('invented_section_item', 'error', null,
              `${field} item "${outText.slice(0, 80)}" does not trace to the candidate's ${field}; it looks invented.`,
              `Copy ${field} items verbatim from the original; never add certs, awards, links or degrees the candidate does not have.`)
          }
        }
      }
      // Degree abbreviations are short tokens the overlap checks above
      // cannot see ("MS" -> "MBA" traced 100% on field+institution).
      // Compare the exact degree-token set input vs output.
      if (field === 'education') {
        const DEGREE_RE = /\b(m\.?s\.?|m\.?a\.?|mba|m\.?tech|m\.?e\.?|m\.?sc|mca|ph\.?d|b\.?s\.?|b\.?a\.?|bba|b\.?tech|b\.?e\.?|b\.?sc|bca|b\.?com|m\.?com|associate|diploma)\b/gi
        const degreeTokens = (items) => new Set(items.flatMap((o) =>
          [...String(itemText(o)).matchAll(DEGREE_RE)].map((m) => m[1].toLowerCase().replace(/\./g, ''))))
        const inDegrees = degreeTokens(input)
        const outDegrees = degreeTokens(output)
        for (const d of outDegrees) {
          if (!inDegrees.has(d)) {
            push('invented_section_item', 'error', null,
              `education degree "${d.toUpperCase()}" does not match any degree in the candidate's education (${[...inDegrees].join(', ') || 'none'}); it looks upgraded/invented.`,
              'Copy education degrees verbatim from the original; never change MS to MBA or similar.')
          }
        }
        for (const d of inDegrees) {
          if (!outDegrees.has(d)) {
            push('section_loss', 'error', null,
              `education degree "${d.toUpperCase()}" vanished or changed in the output.`,
              'Copy education degrees verbatim from the original.')
          }
        }
      }
      // Project label rule (Aditya, 27 Dec 2026 IST 03:03):
      // A "(Personal Project)" type label in a project name only
      // when it is explicit in that same project's original name/text.
      // Another project's label does not go to this project.
      if (field === 'projects') {
        for (const outItem of output) {
          const outText = itemText(outItem)
          const outTokens = contentTokens(outText)
          let best = null, bestScore = -1
          for (const inItem of input) {
            const inText = itemText(inItem)
            const score = [...contentTokens(inText)].filter((t) => outTokens.has(t)).length
            if (score > bestScore) { bestScore = score; best = inText }
          }
          for (const issue of checkLabelRule({ original: best || '', rewritten: outText })) {
            push('invented_label', 'error', null,
              `Project "${outText.slice(0, 80)}" carries label "${issue.label}" that its original does not explicitly say.`,
              issue.fix)
          }
        }
      }
      if (input.length === 0) continue
      const outputNorm = output.map((o) => normText(itemText(o))).join(' | ')
      for (const item of input) {
        const text = itemText(item)
        const keyTokens = [...contentTokens(text)].slice(0, 4)
        const url = typeof item === 'object' ? (item.url || '') : ''
        const preserved = (url && outputNorm.includes(normText(url))) ||
          (keyTokens.length > 0 && keyTokens.every((t) => outputNorm.includes(t))) ||
          (text && outputNorm.includes(normText(text)))
        if (!preserved) {
          push('section_loss', 'error', null,
            `${field} item dropped: "${text.slice(0, 80)}".`,
            `Copy every ${field} item verbatim into the output; never drop or invent section items.`)
        }
      }
      // Certification years specifically: contentTokens drops digits,
      // so "PMP Certification 2022" -> "PMP Certification" and an
      // expiry quietly moved 2026 -> 2030 both read as preserved.
      if (field === 'certifications') {
        const yearsOf = (items) => new Set(items.flatMap((o) =>
          [...String(itemText(o)).matchAll(/\b(?:19|20)\d{2}\b/g)].map((m) => m[0])))
        const inYears = yearsOf(input)
        const outYears = yearsOf(output)
        for (const y of inYears) {
          if (!outYears.has(y)) {
            push('section_loss', 'error', null,
              `certifications year "${y}" vanished or changed in the output.`,
              'Copy certification years/expiry verbatim from the original.')
          }
        }
        for (const y of outYears) {
          if (!inYears.has(y)) {
            push('invented_section_item', 'error', null,
              `certifications year "${y}" does not match any year in the candidate's certifications; it looks invented/changed.`,
              'Copy certification years/expiry verbatim from the original.')
          }
        }
      }
      // Project dates specifically.
      if (field === 'projects') {
        for (const proj of input) {
          const dates = String(proj?.dates || '').trim()
          if (dates && !output.some((o) => String(o?.dates || '').trim() === dates)) {
            push('section_loss', 'error', null,
              `Project "${proj?.name || proj?.title || ''}" lost its dates "${dates}".`,
              'Preserve project dates exactly.')
          }
        }
      }
    }
    if (outputSections.categorizedSkills && typeof outputSections.categorizedSkills === 'object') {
      const categorizedRaw = Object.values(outputSections.categorizedSkills).flat()
      {
        const seenCat = new Map()
        for (const skill of categorizedRaw) {
          const k = normText(skill)
          if (k) seenCat.set(k, (seenCat.get(k) || 0) + 1)
        }
        for (const [k, count] of seenCat) {
          if (count > 1) {
            push('duplicate_skill', 'error', null,
              `categorizedSkills lists "${k}" ${count} times; repetition inflates the skills section.`,
              'List every skill exactly once.')
          }
        }
      }
      for (const skill of categorizedRaw) {
        const sk = normText(skill)
        if (!sk) continue
        if (/[^\s]+@[^\s]+\.[a-z]{2,}/i.test(String(skill)) || /(?:\+?\d[\d\s().-]{7,}\d)/.test(String(skill))) {
          push('pii_in_skills', 'error', null,
            `Contact detail "${skill}" ended up in categorizedSkills.`,
            'Remove contact details from skills; they belong in the header only.')
          continue
        }
        const SKILL_SYNONYMS = {
          js: 'javascript', ts: 'typescript', postgres: 'postgresql',
          'ms excel': 'excel', 'microsoft excel': 'excel', node: 'node.js',
          nodejs: 'node.js', k8s: 'kubernetes', golang: 'go',
          reactjs: 'react', 'react.js': 'react', vuejs: 'vue', 'vue.js': 'vue',
          mongo: 'mongodb', powerbi: 'power bi', 'power-bi': 'power bi',
        }
        const canonSkill = (x) => SKILL_SYNONYMS[x] || x
        const known = existingSkillSet.has(sk) || targetSkillSet.has(sk) ||
          [...existingSkillSet, ...targetSkillSet].some(
            (k) => k && (canonSkill(k) === canonSkill(sk) ||
              wordBoundaryIncludes(skill, k) || wordBoundaryIncludes(k, skill))
          )
        if (!known) {
          push('invented_skill', 'error', null,
            `categorizedSkills contains "${skill}", which is in neither the original Skills section nor the target skill list. Appearing in a rewritten bullet is not proof.`,
            `Remove "${skill}" from categorizedSkills.`)
        }
      }
      // Preservation is word-boundary/canonical, never substring:
      // "SQL" vanishing while "MySQL" remains, "Java" while
      // "JavaScript" remains, "C" while "C++" remains and "R" while
      // "React" remains all passed the old includes() check — a real
      // ATS keyword loss read as preserved (break-test round B).
      const PRESERVE_SYNONYMS = {
        js: 'javascript', ts: 'typescript', postgres: 'postgresql',
        'ms excel': 'excel', 'microsoft excel': 'excel', node: 'node.js',
        nodejs: 'node.js', k8s: 'kubernetes', golang: 'go',
        reactjs: 'react', 'react.js': 'react', vuejs: 'vue', 'vue.js': 'vue',
        mongo: 'mongodb', powerbi: 'power bi', 'power-bi': 'power bi',
      }
      const canonPreserve = (x) => PRESERVE_SYNONYMS[normText(x)] || normText(x)
      const GENERIC_SKILL_WORDS = new Set(['data', 'analysis', 'management',
        'development', 'testing', 'reporting', 'business', 'quality',
        'process', 'system', 'systems', 'support', 'operations'])
      const skillPreserved = (skill) => categorizedRaw.some((cat) => {
        if (canonPreserve(cat) === canonPreserve(skill)) return true
        // Parenthetical sub-skill: "Python (Pandas, NumPy)" preserves
        // Pandas; existing "Python (Pandas…)" is preserved by "Python".
        const catParen = String(cat).match(/\(([^)]*)\)/)?.[1] || ''
        if (catParen && wordBoundaryIncludes(catParen, skill)) return true
        const skillBase = String(skill).replace(/\s*\(.*\)\s*$/, '').trim()
        if (skillBase !== String(skill).trim() && canonPreserve(cat) === canonPreserve(skillBase)) return true
        // Fuller form containing the skill as a whole phrase
        // ("Data Analysis & Reporting" ⊃ "Data Analysis"), but a lone
        // generic word inside a different skill ("Data" in
        // "Data Analysis") is not preservation.
        if (GENERIC_SKILL_WORDS.has(normText(skill))) return false
        return wordBoundaryIncludes(cat, skill)
      })
      for (const skill of existingSkills || []) {
        const sk = normText(skill)
        if (sk && !skillPreserved(skill)) {
          // Error, not review: Pandas/DAX vanishing from the Skills
          // section (real-resume case) is an ATS keyword loss even when
          // a bullet still mentions them.
          push('section_loss', 'error', null,
            `Existing skill "${skill}" vanished from categorizedSkills (Skills section).`,
            'Preserve every existing skill in categorizedSkills.')
        }
      }
    }
  }

  {
    const canonicalBulletCount = [...(canonicalResume?.experiences || canonicalResume?.experience || []),
      ...(canonicalResume?.projects || [])]
      .reduce((n, e) => n + (Array.isArray(e?.bullets) ? e.bullets.length : 0), 0)
    if (canonicalBulletCount > 0 && (!Array.isArray(bullets) || bullets.length === 0)) {
      push('missing_bullets', 'error', null,
        `Rewrite returned no bullets but the resume has ${canonicalBulletCount} canonical bullet(s).`,
        'Return one rewritten entry per canonical bulletId.')
    }
    if (knownIdSet && Array.isArray(bullets) && bullets.length > 0) {
      const returnedIds = new Set(bullets.map((b) => String(b?.bulletId || '')))
      const missingIds = [...knownIdSet].filter((id) => !returnedIds.has(id))
      if (missingIds.length > 0) {
        push('missing_bullets', 'error', null,
          `Rewrite dropped ${missingIds.length} bullet(s): ${missingIds.join(', ')}.`,
          'Return one rewritten entry per canonical bulletId; never silently drop a bullet.')
      }
    }
  }

  return {
    issues,
    errors: issues.filter((i) => i.severity === 'error'),
    reviews: issues.filter((i) => i.severity === 'review'),
    passed: issues.every((i) => i.severity !== 'error'),
  }
}

/** Admin-facing disclosure flags: what went in by default (verify/defend on the call) and what is held back. No confirm gate for sense-based weave / declared metric. */
export function buildAdminFlags(bullets = [], { missingSkills = [], existingSkills = [], skillsToProve = [] } = {}) {
  const flags = []
  const missingSet = new Set((missingSkills || []).map(normText).filter(Boolean))
  const knownSet = new Set([
    ...(existingSkills || []), ...(skillsToProve || []),
  ].map(normText).filter(Boolean))
  for (const b of Array.isArray(bullets) ? bullets : []) {
    if (!b || typeof b !== 'object') continue
    // A woven MISSING skill is an unverified claim: disclose it for
    // the call/prep doc. Sense-based it enters the DOCX by default;
    // it is never promoted to proven/matchedInExperience on weave alone.
    for (const kw of Array.isArray(b.addedKeywords) ? b.addedKeywords : []) {
      const kwNorm = normText(kw)
      if (!kwNorm || knownSet.has(kwNorm)) continue
      if (missingSet.has(kwNorm) || (knownSet.size > 0 && !knownSet.has(kwNorm))) {
        flags.push({
          bulletId: b.bulletId || null, kind: 'woven_missing_skill',
          skill: kw, metricStatus: 'suggested_unverified',
          rewritten: b.rewritten || b.rewrittenText || '', original: b.original || '',
          action: `Woven skill "${kw}" added by default if sense-based (anchor in original bullet) and disclosed in the preparation document; verify hands-on experience on the call. Senseless weave is blocked by the DOCX gate.`,
        })
      }
    }
    if (Array.isArray(b.addedMetrics) && b.addedMetrics.length > 0) {
      flags.push({
        bulletId: b.bulletId || null, kind: 'suggested_metric',
        metricStatus: 'suggested_unverified', addedMetrics: b.addedMetrics,
        rewritten: b.rewritten || b.rewrittenText || '', original: b.original || '',
        action: 'Suggested metric added to DOCX by default and disclosed in the preparation document; verify or adjust with the candidate on the call.',
      })
    }
    if (typeof b.suggestedBaseline === 'string' && b.suggestedBaseline.trim()) {
      flags.push({
        bulletId: b.bulletId || null, kind: 'suggested_baseline',
        metricStatus: 'suggested_unverified',
        suggestedBaseline: b.suggestedBaseline,
        rewritten: b.rewritten || b.rewrittenText || '', original: b.original || '',
        action: 'Suggested baseline added by us around the candidate percent (percent unchanged, reader math exact) and disclosed in the preparation document with please-check/swap/defend; verify the real before-after on the call.',
      })
    }
    if (b.isNewAdded) {
      flags.push({
        bulletId: b.bulletId || null, kind: 'new_added_bullet',
        rewritten: b.rewritten || b.rewrittenText || '', original: '',
        action: 'Confirm this suggested bullet is true work before sending; excluded from DOCX until confirmed.',
      })
    }
  }
  return flags
}

/**
 * Sprint 4 deterministic guard: strip unbacked seniority modifiers
 * (Senior / Staff / Principal / Distinguished / Lead / Manager) from a
 * summary when neither the original summary, real role titles, nor
 * >= 5 verified years support them. Universal dynamic rule.
 */
export function stripInventedSeniority(summaryText = '', {
  originalSummary = '',
  roleTitles = '',
  verifiedYears = null,
} = {}) {
  const src = String(summaryText || '')
  if (!src.trim()) return { text: src, stripped: [] }
  const seniorRe = /\b(senior|staff|principal|distinguished|lead|manager)\b/gi
  const hasSeniority = (s) => /\b(senior|staff|principal|distinguished|lead|manager)\b/i.test(foldUnicode(s || ''))
  if (hasSeniority(originalSummary) || hasSeniority(roleTitles)) {
    return { text: src, stripped: [] }
  }
  const yearsNum = typeof verifiedYears === 'number'
    ? verifiedYears
    : (Number.parseFloat(String(verifiedYears || '').match(/(\d+(?:\.\d+)?)/)?.[1] || '') || 0)
  if (yearsNum >= 5) return { text: src, stripped: [] }
  const stripped = []
  const cleaned = src
    .replace(seniorRe, (m) => { stripped.push(m); return '' })
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([.,;:])/g, '$1')
    .replace(/^\s*([a-z])/, (_, c) => c.toUpperCase())
    .trim()
  return { text: cleaned, stripped }
}

/**
 * Sprint 4 deterministic grammar/participle guard: fixes unambiguous
 * tense-shifted noun modifiers in summaries (e.g., "processed guides" ->
 * "process guides", "tested scripts" -> "test scripts"). Conservative
 * allowlist — never mutates valid passive clauses ("processed claims",
 * "reviewed pull requests").
 */
const BROKEN_PARTICIPLE_MAP = [
  [/\bprocessed\s+(guides?|manuals?|playbooks?|templates?|checklists?|runbooks?|sops?|workflows?|frameworks?|standards?|protocols?|procedures?|policies|maps?|diagrams?|flows?|documents?|documentation)\b/gi, 'process $1'],
  [/\btested\s+(guides?|manuals?|playbooks?|plans?|strategies?|cases?|scripts?|suites?|harnesses?|frameworks?|protocols?)\b/gi, 'test $1'],
  [/\btracked\s+(systems?|tools?|sheets?|logs?|boards?|dashboards?|guides?|workflows?)\b/gi, 'tracking $1'],
  [/\breported\s+(guides?|manuals?|templates?|dashboards?|workflows?|frameworks?|pipelines?|tools?|layers?)\b/gi, 'reporting $1'],
  [/\bmonitored\s+(guides?|dashboards?|tools?|alerts?|systems?|frameworks?|pipelines?|stacks?)\b/gi, 'monitoring $1'],
  [/\bscheduled\s+(guides?|tools?|frameworks?|pipelines?|systems?|engines?)\b/gi, 'scheduling $1'],
  [/\bsupported\s+(guides?|manuals?|playbooks?|tickets?|queues?|tiers?|teams?|desks?)\b/gi, 'support $1'],
  [/\baudited\s+(guides?|manuals?|logs?|trails?|checklists?|frameworks?|templates?)\b/gi, 'audit $1'],
  [/\bmapped\s+(guides?|templates?|docs?|documentation|layers?|schemas?)\b/gi, 'mapping $1'],
  [/\bbilled\s+of\s+materials\b/gi, 'Bill of Materials'],
]
export function repairBrokenParticipleModifiers(text = '') {
  let out = String(text || '')
  const fixes = []
  for (const [re, replacement] of BROKEN_PARTICIPLE_MAP) {
    out = out.replace(re, (match, noun) => {
      const fixed = noun !== undefined ? replacement.replace('$1', noun) : replacement
      if (match !== fixed) fixes.push({ from: match, to: fixed })
      return fixed
    })
  }
  return { text: out, fixes }
}

/**
 * Sprint 5 deterministic term-echo guard: removes unnatural duplicate/plural
 * echo fragments in the same bullet (e.g. "stored procedures) and store procedures"
 * -> "stored procedures)"). Universal dynamic rule — never candidate-specific.
 */
export function repairTermEchoes(text = '') {
  let out = String(text || '')
  const fixes = []
  // Match "<verb+ed> <noun>) and <verb> <noun>" or "<verb+ed> <noun>, and <verb> <noun>"
  out = out.replace(/\b(([a-z]{3,})ed\s+([a-z]{3,}))([),;:\s]+)\band\s+\2e?\s+\3\b/gi, (match, full, stem, noun, sep) => {
    const kept = sep.includes(')') ? `${full})` : full
    fixes.push({ from: match, to: kept })
    return kept
  })
  // Clean any double spaces left behind
  out = out.replace(/\s{2,}/g, ' ').replace(/\s+([.,;:])/g, '$1').trim()
  return { text: out, fixes }
}

/**
 * Sprint 5C deterministic subject-verb agreement repair: fixes plural-noun +
 * singular-verb mismatches commonly introduced by partial bullet edits
 * (e.g. "actions that reduces" -> "actions that reduce", "processes refines" -> "processes refine").
 */
const PLURAL_SV_VERBS = [
  'reduces', 'refines', 'improves', 'enables', 'supports', 'enhances',
  'drives', 'provides', 'strengthens', 'delivers', 'integrates', 'increases',
  'decreases', 'accelerates', 'automates', 'simplifies', 'eliminates',
  'generates', 'maintains', 'handles', 'creates', 'tracks', 'prevents',
  'cuts', 'builds', 'runs', 'serves', 'helps', 'ensures', 'allows',
]
const PLURAL_SV_NOUNS = 'actions|decisions|findings|insights|outcomes|results|strategies|initiatives|improvements|optimizations|recommendations|analyses|solutions|designs|architectures|evaluations|assessments|observations|patterns|trends|factors|drivers|indicators|benchmarks|targets|goals|processes|workflows|pipelines|dashboards|models|systems|tools|checks|steps|rules|metrics|reports|queries|scripts|services|tasks|items|teams|users|features|changes|updates|controls|tests|jobs|records|alerts|events|signals|issues|errors|bugs|gaps|skills|bullets'
const PLURAL_SV_RE = new RegExp(`\\b(${PLURAL_SV_NOUNS})(\\s+that)?\\s+(${PLURAL_SV_VERBS.join('|')})\\b`, 'gi')
function singularToBaseVerb(v) {
  const low = v.toLowerCase()
  if (low === 'simplifies') return 'simplify'
  if (low.endsWith('ies')) return `${v.slice(0, -3)}y`
  if (low.endsWith('ches') || low.endsWith('shes') || low.endsWith('xes') || low.endsWith('zes') || low.endsWith('sses')) {
    return v.slice(0, -2)
  }
  return v.slice(0, -1)
}
export function repairSubjectVerbAgreement(text = '') {
  let out = String(text || '')
  const fixes = []
  out = out.replace(PLURAL_SV_RE, (match, noun, thatPart = '', verb) => {
    const fixedVerb = singularToBaseVerb(verb)
    const fixed = `${noun}${thatPart || ''} ${fixedVerb}`
    if (match !== fixed) fixes.push({ from: match, to: fixed })
    return fixed
  })
  return { text: out, fixes }
}

/**
 * Sprint 5D: insert missing space after "%" before a word (e.g. "35%and" -> "35% and"),
 * without breaking URL percent-encoding (%20) or multiplier notation (35%x).
 */
export function repairPercentSpacing(text = '') {
  let out = String(text || '')
  const fixes = []
  out = out.replace(/(\d%)([a-wyzA-WYZ][a-zA-Z]*)/g, (match, pct, word) => {
    const fixed = `${pct} ${word}`
    fixes.push({ from: match, to: fixed })
    return fixed
  })
  return { text: out, fixes }
}

/**
 * Sprint 5Q: fix redundant qualifier + plus sign ("over 5+ years" -> "over 5 years",
 * "more than 5+ years" -> "more than 5 years").
 */
export function repairRedundantYearsQualifier(text = '') {
  let out = String(text || '')
  const fixes = []
  out = out.replace(/\b(over|more\s+than)\s+(\d+)\+\s+(years?|yrs?)\b/gi, (match, lead, num, unit) => {
    const fixed = `${lead} ${num} ${unit}`
    if (match !== fixed) fixes.push({ from: match, to: fixed })
    return fixed
  })
  return { text: out, fixes }
}

export default { detectVerbTense, checkBulletTense, buildRewriteBrief, checkRewrite, buildAdminFlags, wordBoundaryIncludes, isNonUseSkillContext, extractNumberTokens, stripInventedSeniority, repairBrokenParticipleModifiers, repairTermEchoes, repairSubjectVerbAgreement, repairPercentSpacing, repairRedundantYearsQualifier }
