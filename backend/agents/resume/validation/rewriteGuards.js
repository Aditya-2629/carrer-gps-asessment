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
      fix: 'Rewrite this bullet in past tense throughout (ended role).',
    })
  }
  if (/^(?:responsible\s+for|worked\s+on|helped\s+with|involved\s+in|tasked\s+with)\b/i.test(clean)) {
    issues.push({
      type: 'weak_opener', severity: 'review', bulletId,
      detail: `Weak opener "${clean.split(/\s+/).slice(0, 2).join(' ')}" hides what the candidate actually did.`,
      fix: 'Open with the concrete action verb matching the original work.',
    })
  }
  const push = (detail) => issues.push({
    type: 'tense', severity: 'error', bulletId,
    detail, fix: `Rewrite this bullet in ${expected} tense throughout (role is ${expected === 'present' ? 'current' : 'ended'}).`,
  })
  if (openerInfo.tense !== 'unknown' && openerInfo.tense !== 'either' && openerInfo.tense !== expected) {
    push(`Opener "${opener}" is ${openerInfo.tense} tense but this role needs ${expected} tense.`)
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
        push(`Secondary verb "${m[1]}" is a gerund mixed with present-tense opener "${opener}".`)
      }
      continue
    }
    if (info.tense !== expected) {
      push(`Secondary verb "${m[1]}" is ${info.tense} tense but this role needs ${expected} tense.`)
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
  ['sql', 'database', 'query', 'queries', 'postgres', 'mysql', 'oracle', 'snowflake', 'bigquery', 'data model', 'schema'],
  ['etl', 'elt', 'etl/elt', 'data pipeline', 'data pipelines', 'data engineering', 'data warehousing', 'ingest', 'ingestion', 'airflow', 'dbt', 'spark', 'data warehouse', 'data integration', 'extract', 'transform', 'data extraction', 'data transformation'],
  ['automation', 'automate', 'automated', 'workflow', 'power automate', 'script', 'scripting', 'manual'],
  ['test', 'testing', 'qa', 'uat', 'defect', 'regression', 'validation', 'quality assurance', 'selenium', 'cypress'],
  ['governance', 'data quality', 'audit', 'compliance', 'data lineage', 'hipaa', 'security controls'],
  ['aws', 'azure', 'gcp', 'cloud', 'docker', 'kubernetes', 'devops', 'ci/cd', 'deployment', 'infrastructure'],
  ['python', 'pandas', 'numpy', 'notebook'],
  ['machine learning', 'ml model', 'predictive modeling', 'scikit-learn', 'model training', 'classification model', 'regression model'],
  ['stakeholder', 'requirement', 'requirements', 'brd', 'frd', 'srs', 'user story', 'acceptance criteria', 'business'],
  ['api', 'rest', 'json', 'integration', 'interface', 'microservice', 'backend', 'frontend', 'react', 'node'],
  ['agile', 'scrum', 'kanban', 'sprint', 'backlog', 'jira', 'servicenow', 'ticket', 'incident'],
  ['forecast', 'forecasting', 'budget', 'finance', 'financial', 'revenue', 'cost', 'variance'],
  ['campaign', 'marketing', 'seo', 'content', 'conversion', 'audience', 'social'],
  ['sales', 'crm', 'salesforce', 'sales pipeline', 'quota', 'lead generation'],
  ['patient', 'clinical', 'healthcare', 'claims', 'payer', 'ehr', 'emr', 'medicaid', 'medicare'],
  ['hibernate', 'jpa', 'spring boot', 'spring', 'postgres', 'postgresql', 'orm', 'persistence', 'java'],
  ['webpack', 'bundling', 'bundle', 'code splitting', 'lazy loading', 'vite', 'build tool'],
  ['cypress', 'playwright', 'selenium', 'end-to-end', 'e2e', 'ui testing', 'testing', 'qa'],
  // Label families — mirror of bulletEngine/anchorScore.js (22 Dec
  // 2026): the work is there, only the JD label word is missing. Weaver
  // validation and the DOCX gate must keep the same sense definition, otherwise
  // the weaver will revert the label before it reaches the gate.
  ['statistics', 'statistical', 'statistical analysis', 'regression analysis', 'regression model', 'regression models', 'arima', 'a/b test', 'a/b testing', 't-test', 'hypothesis test', 'hypothesis testing', 'significance testing', 'correlation analysis', 'statsmodels', 'funnel', 'variance'],
  ['data modeling', 'data modelling', 'data model', 'data models', 'star schema', 'dimensional model', 'dimensional modeling', 'schema design', 'entity relationship', 'erd', 'normalization'],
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
]

const escapeRe = (t) => s69(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Word-boundary phrase match. Substring matching is how "Go" matched
 * "governance", "AI" matched "maintained/email", "Java" matched
 * "JavaScript" and single-letter skills (R, C) matched every bullet.
 * Single-letter skills additionally need their uppercase standalone form
 * (or an explicit "R programming" / "C language" context) in the text.
 */
export function wordBoundaryIncludes(text, phrase) {
  const rawText = foldUnicode(text)
  const rawPhrase = foldUnicode(phrase).trim()
  if (!rawText || !rawPhrase) return false
  if (/^[A-Za-z]$/.test(rawPhrase)) {
    const upper = rawPhrase.toUpperCase()
    if (new RegExp(`(^|[\\s(,/:])${upper}(?=[\\s,)./]|$)`).test(rawText)) return true
    return new RegExp(`\\b${upper}\\s+(?:programming|language|code|scripts?|development)\\b`, 'i').test(rawText)
  }
  const norm = normText(rawPhrase)
  if (!norm) return false
  const hay = ` ${normText(rawText)} `
  return new RegExp(`(^|[^a-z0-9+#])${escapeRe(norm)}(?=$|[^a-z0-9+#])`).test(hay)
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
export function competingToolInBullet(skill, bulletText) {
  const text = foldUnicode(bulletText)
  const skillLow = s69(skill).toLowerCase().trim()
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
  const remainder = skillLow.split(' ').filter(Boolean).filter((tok) => {
    const i = aliasTokens.indexOf(tok)
    if (i >= 0) { aliasTokens.splice(i, 1); return false }
    return !TOOL_SKILL_QUALIFIERS.has(tok) && !anyAliasTokens.has(tok)
  })
  const remainderProven = remainder.every((tok) =>
    usable(tok) || usable(`${tok}s`) || (tok.endsWith('s') && usable(tok.slice(0, -1))))
  const proven = Boolean(evidence) && remainderProven
  return {
    tool: entry.tool,
    proven,
    blocked: !proven,
    evidence: proven ? evidence : null,
    reasons: [proven
      ? `bullet names ${entry.tool} evidence "${evidence}"`
      : `tool-specific skill "${skill}": bullet does not name ${entry.tool} or a ${entry.tool}-specific mechanism; family/adjacent-tool work does not prove ${entry.tool} usage`],
  }
}

export function anchorScore(skill, bulletText) {
  const skillLow = normText(skill)
  if (!skillLow) return { score: 0, reasons: [] }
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
  if (wordBoundaryIncludes(bulletText, skill)) {
    return { score: 3, reasons: ['skill already named in bullet'] }
  }
  // Competing specific tools are not anchors for each other: an AWS
  // Glue bullet is not evidence for Azure, a Tableau bullet is not
  // evidence for Power BI (brief suggested exactly that).
  const rival = competingToolInBullet(skill, bulletText)
  if (rival) return { score: 0, blocked: true, reasons: [`bullet uses ${rival}, a competing tool; weaving ${skill} would invent usage`] }
  const reasons = []
  let score = 0
  // False leadership anchors mirror anchorScore.js (critic D):
  // "analysis led to ..." / "leading indicators" are not leadership.
  const anchorHit = (g) => {
    // Plural anchor work counts, gate mirror (anchorScore.js
    // usableAnchorHit): "A/B tests" anchors Statistics.
    const variants = /s$/i.test(g) ? [g] : [g, `${g}s`]
    if (!variants.some((v) => wordBoundaryIncludes(bulletText, v))) return false
    if (g !== 'led' && g !== 'leading') return true
    const low = foldUnicode(bulletText).toLowerCase()
    return [...low.matchAll(new RegExp(`\\b${g}\\b`, 'g'))].some((m) => {
      const after = low.slice(m.index + g.length, m.index + g.length + 24)
      return g === 'led' ? !/^\s+to\b/.test(after)
        : !/^\s+(?:indicators?|causes?|edge)\b/.test(after)
    })
  }
  for (const group of ANCHOR_GROUPS) {
    const skillInGroup = group.some((g) => skillLow === g || wordBoundaryIncludes(skillLow, g) || wordBoundaryIncludes(g, skillLow))
    if (!skillInGroup) continue
    const hit = group.find((g) => g !== skillLow && anchorHit(g))
    if (hit) { score += 2; reasons.push(`bullet work touches "${hit}"`) }
  }
  const skillTokens = contentTokens(skill)
  const bulletTokens = contentTokens(bulletText)
  for (const t of skillTokens) {
    if (bulletTokens.has(t)) { score += 1; reasons.push(`shared term "${t}"`) }
  }
  return { score, reasons: [...new Set(reasons)].slice(0, 3) }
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
const METRIC_UNIT_RE = '(?:%|per[-\\s]*cent|percent|pct|pc|teams?|reports?|dashboards?|users?|clients?|customers?|records?|rows?|queries|tickets?|defects?|bugs?|hours?|hrs?|days?|weeks?|months?|years?|yrs?|stakeholders?|systems?|pipelines?|workflows?|documents?|projects?|members?|engineers?|people|releases?|cycles?|claims?|providers?|clinics?|accounts?|leads?|regions?|locations?|countries|markets?|sites?|branches|stores?|warehouses?|departments?|vendors?|partners?|dollars?|x\\b|k\\b|m\\b|million|billion)'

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
    const scale = { k: 1e3, m: 1e6, b: 1e9 }[String(m[3] || '').toLowerCase()]
    let unit = normUnit(m[3] && m[3] !== '+' && !scale ? m[3] : (m[4] || ''))
    if (scale) value = canonValue(String(parseFloat(value) * scale))
    else value = canonValue(value)
    if (!unit && m[2].startsWith('$')) unit = 'usd'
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
  Go: /\bGo\b(?!\s+(?:to|live|ahead|for|on|back)\b)|\bGolang\b/,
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
      if (knownIdSet && !b.isNewAdded && !knownIdSet.has(String(id))) {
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
    if (/\[(?:add|insert|metric|x%|todo)[^\]]*\]/i.test(rewritten)) {
      push('placeholder', 'error', id, 'Bullet contains a bracket placeholder.', 'Remove the placeholder; write the finished bullet.')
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
    if (wordCount > 45) push('verbose_bullet', 'review', id, `Bullet is ${wordCount} words.`, 'Tighten to roughly 18-30 words without dropping verified numbers.')
    {
      const counts = new Map()
      for (const w of rwNorm.split(/\s+/)) if (w.length >= 2) counts.set(w, (counts.get(w) || 0) + 1)
      const stuffed = [...counts.entries()].find(([w, n]) => n >= 4 && !STOPWORDS.has(w) && !normText(original).includes(`${w} ${w}`))
      if (stuffed) {
        push('keyword_stuffing', 'review', id,
          `"${stuffed[0]}" repeats ${stuffed[1]} times in one bullet.`,
          'Say it once, naturally; repetition reads as ATS stuffing to a human reviewer.')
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
      const ratio = overlapRatio(contentTokens(original), contentTokens(rewritten))
      if (contentTokens(original).size >= 4 && ratio < 0.15) {
        push('invented_experience', 'error', id,
          `Rewritten bullet barely traces to the original (overlap ${Math.round(ratio * 100)}%).`,
          'Rewrite the original work itself; do not replace it with different experience.')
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
    const declaredTokens = listedMetrics.flatMap((d) => extractNumberTokens(String(d)))
    const uncovered = newNumberTokens.filter((t) => !declaredTokens.some((d) =>
      d.value === t.value &&
      (['%', 'x', 'k', 'm', 'b'].includes(t.unit)
        ? d.unit === t.unit
        : (!d.unit || !t.unit || d.unit === t.unit))))
    if (uncovered.length > 0) {
      push('metric_unflagged', 'error', id,
        listedMetrics.length === 0
          ? `New number(s) ${[...new Set(newNumbers)].join(', ')} appear but addedMetrics is empty.`
          : `New number(s) ${[...new Set(uncovered.map((t) => t.raw))].join(', ')} are not covered by addedMetrics [${listedMetrics.join(', ')}].`,
        'List every suggested metric in addedMetrics so it stays flagged suggested_unverified for admin.')
    }
    if (listedMetrics.length > 0 && b.metricStatus !== 'suggested_unverified') {
      push('metric_unflagged', 'error', id,
        `addedMetrics present but metricStatus is "${b.metricStatus || 'missing'}", not "suggested_unverified".`,
        'Set metricStatus to suggested_unverified; suggested metrics are never verified facts.')
    }
    // Suggested-size + basis policy (v7 metric cap): a declared result
    // claim over 50% (95% cut) is blocked even when declared; scope
    // share ("80% of SKUs") is the only exception. A metric-lane
    // declaration (metricBasis fields present) with an empty basis
    // declared a number it cannot justify — blocked. Original
    // candidate percentages are preserved claims, never size-blocked.
    // Basis contract (critic v8/D): a metric-lane declaration
    // (basis fields present / explicitly required) needs a QUALITY
    // basis — junk filler ("a" x21) is not a basis. Legacy shapes
    // from lanes whose schema never asked for a basis are not
    // errored here; the DOCX gate requires a quality basis for
    // every declared metric regardless of shape, so a basis-free
    // legacy declaration is stripped there with disclosure, never
    // shipped (gate API bypass closed in metricLadder policy).
    if (listedMetrics.length > 0 &&
        (b.requireMetricBasis === true ||
          ['metricBasis', 'metricVerify', 'metricInterviewQuestion', 'metricDefend']
            .some((k) => k in b)) &&
        !isQualityMetricBasis(b.metricBasis)) {
      push('metric_basis_missing', 'error', id,
        `Declared suggested metric(s) ${listedMetrics.join(', ')} have an empty or junk metricBasis.`,
        'Fill metricBasis with why this size makes sense for this work, or remove the suggested number.')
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
      push('generic_bullet', 'review', null,
        `Opener "${opener}" repeats ${count} times.`,
        'Vary openers with verbs that match each bullet\'s actual work.')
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
  // on a first-person decision, I 1-4 natural, empty phrase 0, 40-60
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
  // a real metric, no tool-list opening, no empty phrase, 40-60
  // words. Code measurement here, decision piggybacked in the same critic call
  // (summaryCoverage packet), no separate call. A gap = an exact small fix.
  if (summaryText) {
    const cov = measureSummaryCoverage({ summary: summaryText, bullets,
      skills: existingSkills, targetRole: brief?.targetRole || targetRole || '' })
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
  if (summaryText) {
    const origSummaryKeys = new Set(extractNumberTokens(originalSummary || '').map((t) => t.key))
    const origBulletKeys = new Set(
      (Array.isArray(bullets) ? bullets : []).flatMap((b) => extractNumberTokens(b?.original || '').map((t) => t.key))
    )
    for (const tok of extractNumberTokens(summaryText)) {
      if (/years?|yrs?/.test(tok.unit)) continue // YOE handled above
      // "3+ years" tokenizes with the unit separated by '+'; the verified
      // YOE figure is not an invented summary metric.
      if (Number.isFinite(verifiedNum) && verifiedNum > 0 &&
          parseFloat(tok.value) === verifiedNum &&
          new RegExp(`${tok.value}\\+?\\s*(?:years?|yrs?)\\b`, 'i').test(summaryText)) continue
      if (!origSummaryKeys.has(tok.key) && !origBulletKeys.has(tok.key)) {
        push('summary_invented_metric', 'error', null,
          `Summary metric "${tok.raw}" appears in neither the original summary nor any original bullet.`,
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
    const seniorRe = /\b(senior|staff|principal|distinguished|lead)\b/i
    const roleTitles = (canonicalResume?.experiences || canonicalResume?.experience || [])
      .map((e) => e?.role || e?.title || '').join(' ')
    if (seniorRe.test(foldUnicode(summaryText)) && !seniorRe.test(foldUnicode(originalSummary || '')) &&
        !seniorRe.test(foldUnicode(roleTitles)) &&
        (!Number.isFinite(verifiedNum) || verifiedNum < 5)) {
      push('seniority_invented', 'error', null,
        'Summary claims a Senior/Staff/Principal/Lead level that no original role title or verified experience supports.',
        'Use the candidate\'s real level; never inflate seniority.')
    }
  }
  if (Number.isFinite(verifiedNum) && verifiedNum > 0 && verifiedNum < 5 && /\bexpert in\b|\bmastery of\b/i.test(summaryText)) {
    push('generic_bullet', 'review', null,
      `Summary says Expert/Mastery with ${verifiedYoe} verified experience.`,
      'Calibrate to Skilled in / Hands-on with.')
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

export default { detectVerbTense, checkBulletTense, buildRewriteBrief, checkRewrite, buildAdminFlags, wordBoundaryIncludes, isNonUseSkillContext, extractNumberTokens }
