// Summary critic (Aditya 27 Dec 2026 IST 03:09): the summary should be a short overview of the whole resume
// — all strong points covered, skills too and
// metrics too, so reading only the summary makes the whole resume clear. Not a one-
// line teaser, and not starting with a tool-list either.
// Piggyback rule: NO separate LLM call. Code measures here, the measure
// goes into the same rewrite-critic call that is already running
// (buildCriticMessages), and the gate (checkRewrite) gives the exact fix.
// Small gap = small specific change, gate re-check (small-fault).

import { khaaliHits, specificSignals, stripFirstPersonSummary, stripKhaaliPhrases } from './summaryVoice27Dec.js'
import { verbFormOf, verbBaseOf, verbForm } from '../validation/dictionaryRepair.js'

export const SUMMARY_CRITIC_THRESHOLDS = Object.freeze({
  // 28 Dec verify5: 60 words could not hold a whole-resume overview
  // (role + top metric + current stack + breadth facts like
  // Docker/Kubernetes, Angular, MERN, WCAG) — the summary shipped
  // thin and the missing facts were only review-reported. Cap
  // raised honestly to 75 (3-4 sentences, still a summary; writer
  // aim stays ~55-65, see buildSummaryOverviewInstruction).
  minWords: 40, maxWords: 75,
  minProvenSkills: 2,     // at least 2 bullet-proven skills/tools in the summary
  minMetrics: 1,          // at least 1 actual result number
  minCoveragePct: 60,     // strong-point coverage below this = review
  maxToolListOpenerTools: 3, // 3+ tools comma-listed in the first sentence = tool-list opener
  // Verify9: cap 10 filled with the repeated current stack and
  // breadth facts (Angular/MERN/Kubernetes/WCAG) never entered the
  // set. 16 names still fit a 75-word overview when woven as
  // core + broader-work sentences; selection reserves breadth slots.
  maxMustCoverSkills: 16, // bounded must-cover set (declared/acronym/frequent proven skills)
})

const s75 = (v) => (typeof v === 'string' ? v : '') // Round75: array summary coverage fake tha
const wordsOf = (t) => s75(t).trim().split(/\s+/).filter(Boolean)
// Sentence-final dot is not part of a name ("Java Spring Boot.
// Strong..." must match "Spring Boot"); internal dots stay
// ("Node.js", "OAuth 2.0").
const norm = (s) => s75(s).toLowerCase().replace(/[^a-z0-9+#.]+/g, ' ')
  .replace(/\.(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim()
const hasPhrase = (text, phrase) => {
  const hay = norm(text)
  // Name variants a candidate legitimately writes either way:
  // "React.js" in the wall vs "React" in prose, "REST APIs" vs
  // "REST API". Without these, coverage reported covered skills
  // missing and the rebuild dropped real prose for a list.
  const base = norm(phrase)
  const variants = new Set([base,
    base.replace(/\.js$/, ''), base.replace(/ js$/, ''),
    base.replace(/s$/, ''), `${base}s`])
  // Word-boundary only: substring matching proved "DEV" from
  // "developer" and "SQL" from "MySQL" (verify9 replay).
  return [...variants].some((p) => p.length >= 2
    && ` ${hay} `.includes(` ${p} `))
}

// Shared with the deterministic rebuild (codeEnforcement) so the
// builder and the coverage gate match names identically.
export const summaryPhraseMatch = hasPhrase

// Bullet-proven skill: a skills-wall word that is also in some bullet.
// A wall-only (unproven) skill will not go into the summary (USP rule:
// headline/summary only bullet-proven).
export function provenSkillsOf({ skills = [], bullets = [] } = {}) {
  const bulletText = (bullets || [])
    .map((b) => (typeof b === 'string' ? b : [b?.rewritten, b?.original, b?.text].find((v) => typeof v === 'string') || ''))
    .join('\n')
  // Paren-aware split (28 Dec six-resume verify): a wall entry
  // "Power BI (DAX, Power Query)" split on every comma produced the
  // must-cover names "Power BI (DAX" and "Power Query)", and the
  // insertion then shipped that exact garble; "Salesforce (UAT)"
  // lost UAT entirely, so the gate demanded a top fact the repair
  // measure could not even see. Split only at paren depth 0, then
  // core + name-like parenthetical items are separate proven
  // candidates ("Power BI", "DAX", "Power Query", "UAT"); version /
  // experience parentheticals ("Angular (7/10/12)") stay core-only.
  const splitTopLevel = (str) => {
    const out = []; let depth = 0; let cur = ''
    for (const ch of String(str || '')) {
      if (ch === '(') depth++
      if (ch === ')') depth = Math.max(0, depth - 1)
      if (depth === 0 && /[,•|]/.test(ch)) { out.push(cur); cur = '' }
      else cur += ch
    }
    out.push(cur)
    return out.map((x) => x.trim()).filter(Boolean)
  }
  const expandParen = (str) => {
    const t = String(str || '').trim()
    const m = t.match(/^(.+?)\s*\(([^()]*)\)\s*$/)
    if (!m) {
      // Pre-split fragment from an upstream comma split: keep the
      // readable side only, never a name carrying a stray paren.
      if (t.includes('(') && !t.includes(')'))
        return [t.slice(0, t.indexOf('(')).trim()]
      if (t.includes(')') && !t.includes('('))
        return [t.replace(/\)+\s*$/, '').trim()]
      return [t]
    }
    const inner = splitTopLevel(m[2]).filter((x) =>
      /^[A-Za-z][A-Za-z0-9+#.\- ]*$/.test(x)
      && x.split(/\s+/).length <= 3
      && !/\b(?:experience|migration|version|years?)\b/i.test(x))
    return [m[1].trim(), ...inner]
  }
  const flat = (skills || []).flatMap((s) => {
    if (typeof s === 'string') return splitTopLevel(s)
    if (Array.isArray(s?.items)) return s.items.flatMap((x) => splitTopLevel(x))
    if (Array.isArray(s?.skills)) return s.skills.flatMap((x) => splitTopLevel(x))
    return [s?.name || s?.skill || '']
  }).flatMap(expandParen).flatMap((s) => {
    // Slash compounds of plain words are two skills ("Docker/
    // Kubernetes", "React/TypeScript") — proof for each part lives
    // in different bullets, so the compound never matched and both
    // facts vanished from coverage (28 Dec lane-2). Acronym/version
    // slashes stay whole ("CI/CD", "Bootstrap 4.x/5.x", "HTML5/CSS3").
    const parts = String(s || '').split('/').map((x) => x.trim())
    return parts.length > 1 && parts.every((p) => /^[A-Za-z][A-Za-z. ]{2,}$/.test(p))
      ? parts : [s]
  }).map((s) => String(s || '').replace(/\*\*/g, '').trim())
    .filter((s) => s.length >= 2 && s.length <= 40 && !s.includes(':'))
  const seen = new Set(); const proven = []
  for (const sk of flat) {
    const key = norm(sk)
    if (!key || seen.has(key)) continue
    seen.add(key)
    // Remove the parenthetical part and check proof by the core name.
    // Trailing version is not part of the skill name ("React.js 19"
    // proves as React.js; bullets saying React still match).
    const core = sk.replace(/\s*\([^)]*\)\s*/g, ' ')
      .replace(/[()]/g, ' ').replace(/\s+/g, ' ')
      // Only "React.js 19" style: a decimal version is part of the
      // name ("OAuth 2.0", "WCAG 2.1 AA" keep theirs).
      .replace(/(\.[A-Za-z]+)\s+\d+$/i, '$1').trim()
    if (core && hasPhrase(bulletText, core)) proven.push(core)
  }
  return proven
}

// ---- Summary tense gate (28 Dec verify5) ----------------------------
// The summary had NO tense gate: present and past main verbs mixed
// freely ("Implemented..., migrated..., and authored... Daily work
// also spans..."). Rule, deterministic and dictionary-only:
//   (1) inside one sentence, main-clause verbs must not mix present
//       (base/present3) with past;
//   (2) the summary must anchor current work in present tense — a
//       main-verb summary with no present main verb fails.
// Completed achievements in their OWN sentence may stay past (that
// is correct overview tense); relative clauses ("dashboards that
// replaced...") and gerund participles (", reducing...") are not
// main verbs and never count. Either-form verbs (cut/set) are
// present-compatible. Unknown -ed main verbs count as past-unknown:
// reported, never blind-converted (dictionary-first rule).
const SUMMARY_LOCAL_VERBS = { // base -> [past, present3]
  span: ['spanned', 'spans'], feed: ['fed', 'feeds'],
  offer: ['offered', 'offers'], pair: ['paired', 'pairs'],
  // Verify9: "sustaining 95%+ Lighthouse..." — dictionary has no
  // sustain, so the top-metric fragment could not be built.
  sustain: ['sustained', 'sustains'],
  bring_: null,
}
delete SUMMARY_LOCAL_VERBS.bring_
const summaryVerbInfo = (word) => {
  const lw = s75(word).toLowerCase().replace(/[^a-z'-]/g, '')
  if (!lw) return null
  // Copula anchors tense ("Current focus is driving..."); without
  // it a correct present sentence read as tense-less (verify9).
  if (['is', 'are'].includes(lw)) return { word: lw, base: 'be', form: 'present3' }
  if (['was', 'were'].includes(lw)) return { word: lw, base: 'be', form: 'past' }
  for (const [base, [past, p3]] of Object.entries(SUMMARY_LOCAL_VERBS)) {
    if (lw === base) return { word: lw, base, form: 'base' }
    if (lw === past) return { word: lw, base, form: 'past' }
    if (lw === p3) return { word: lw, base, form: 'present3' }
  }
  const form = verbFormOf(lw)
  if (['base', 'past', 'present3', 'either'].includes(form))
    return { word: lw, base: verbBaseOf(lw), form }
  return null
}
// Local-verb form helpers for metric fragments (sustain etc.).
const localVerbBaseOf = (word) => {
  const lw = s75(word).toLowerCase()
  for (const [base, [past, p3]] of Object.entries(SUMMARY_LOCAL_VERBS))
    if ([base, past, p3].includes(lw)) return base
  if (/ing$/.test(lw)) {
    const stem = lw.slice(0, -3)
    if (SUMMARY_LOCAL_VERBS[stem]) return stem
    if (SUMMARY_LOCAL_VERBS[`${stem}e`]) return `${stem}e`
  }
  return null
}
const localPastOfGerund = (word) => {
  const base = localVerbBaseOf(word)
  return base ? SUMMARY_LOCAL_VERBS[base][0] : null
}
const summaryVerbForm = (base, form) => {
  const local = SUMMARY_LOCAL_VERBS[base]
  if (local) return form === 'past' ? local[0]
    : form === 'present3' ? local[1] : base
  return verbForm(base, form)
}
const TENSE_SUBJECT_SKIP = new Set(['the', 'a', 'an', 'this', 'that',
  'these', 'those', 'with', 'in', 'on', 'for', 'of', 'to', 'at', 'by',
  'across', 'using', 'and', 'or', 'who', 'which', 'that', 'he', 'she', 'it'])
// Main-clause verbs of one sentence: opener verb, coordinated chain
// (and/then/; + verb, comma + verb when the opener is a verb), and
// a short-subject verb ("Broader work spans...", "views now guide").
export function summaryMainVerbs(sentence = '') {
  const tokens = s75(sentence).split(/\s+/).filter(Boolean)
  const clean = tokens.map((t) => t.replace(/^[^A-Za-z]+|[^A-Za-z'-]+$/g, ''))
  const verbs = []
  const push = (i, via) => {
    // Capitalised name after a coordinator is a list item, not a
    // verb ("..., Tableau, and Advanced Excel" read Advanced as a
    // past-unknown main verb — Deepanjan six-resume verify).
    if (i > 0 && /^[A-Z]/.test(tokens[i] || '')
      && /^[A-Z]/.test(tokens[i + 1] || '')) return false
    // Hyphenated -ed compound before a noun is an adjective, never
    // the main verb ("Docker-containerized microservices",
    // "AI-enhanced testing" — verify9 false tense-mix that pushed
    // a rich writer summary into the thin fallback).
    if (clean[i]?.includes('-') && /ed$/i.test(clean[i])) return false
    const info = summaryVerbInfo(clean[i])
    if (info) { verbs.push({ ...info, index: i, via }); return true }
    if (/ed$/i.test(clean[i]) && clean[i].length > 3
      && !/^(?:based|driven|led|skilled)$/i.test(clean[i])) {
      verbs.push({ word: clean[i].toLowerCase(), base: null,
        form: 'past-unknown', index: i, via }); return true
    }
    return false
  }
  let openerVerb = false
  // Opener: verb first, or I/also/currently/now + verb.
  let start = 0
  if (/^(?:i|also|currently|now)$/i.test(clean[0] || '')) start = 1
  if (/^(?:also|currently|now)$/i.test(clean[start] || '')) start += 1
  if (clean[start] && push(start, 'opener')) openerVerb = true
  // Short subject + verb: "Broader work spans X", "Delivery covers Y".
  if (!openerVerb) {
    // Subject noun phrases run longer than 3 tokens ("SQL and
    // Python pipelines feed...", "utilization views now guide"):
    // scan to 6, stopping at a preposition/comma boundary.
    for (let i = 1; i <= Math.min(6, clean.length - 1); i++) {
      if (/^(?:also|now|currently)$/i.test(clean[i])) {
        if (clean[i + 1]) push(i + 1, 'subject')
        break
      }
      const info = summaryVerbInfo(clean[i])
      if (info && ['present3', 'past', 'base'].includes(info.form)
        && !TENSE_SUBJECT_SKIP.has((clean[i - 1] || '').toLowerCase())
        && !/,$/.test(tokens[i - 1] || '')
        && clean[i + 1]) { push(i, 'subject'); break }
      if (TENSE_SUBJECT_SKIP.has((clean[i] || '').toLowerCase())
        && !/^(?:and|or)$/i.test(clean[i] || '')) break
    }
  }
  // Coordinated chain.
  for (let i = 1; i < clean.length; i++) {
    const prev = tokens[i - 1] || ''
    const prevClean = (clean[i - 1] || '').toLowerCase()
    if (/^(?:who|which|that)$/.test(prevClean)) continue // relative clause
    if (/^(?:and|then)$/.test(prevClean) || /;$/.test(prev)
      || (openerVerb && /,$/.test(prev))) {
      // "and utilization views now guide": subject chain, verb after now.
      if (/^(?:also|now|currently)$/i.test(clean[i + 1] || '')) {
        push(i + 2, 'coordinated'); i += 2; continue
      }
      const before = clean.slice(Math.max(0, i - 3), i).join(' ')
      if (/\bto\s+(?:[a-z]+,\s*)*$/i.test(`${before} `)) continue // infinitive list
      // Verify11 Lane B false tense-mix: parallel attributive
      // participles in a prepositional noun phrase — "uses
      // TypeScript ... with documented definitions and validated
      // outputs" — "validated" modifies "outputs" exactly as
      // "documented" modifies "definitions"; it is not a past
      // main verb. Guard is narrow: and + past-form + noun, with
      // "<prep> <past-form> <noun>" immediately before the "and".
      // A real coordinated past verb ("uses TypeScript and
      // validated the outputs", "... and validated outputs for
      // reviews" with no parallel attributive) still counts.
      if (/^(?:and)$/.test(prevClean)
        && summaryVerbInfo(clean[i])?.form === 'past'
        && clean[i + 1] && !summaryVerbInfo(clean[i + 1])
        && /^(?:with|for|in|on|through|via)$/i.test(clean[i - 4] || '')
        && summaryVerbInfo(clean[i - 3])?.form === 'past'
        && clean[i - 2] && !summaryVerbInfo(clean[i - 2])) continue
      push(i, 'coordinated')
    }
  }
  return verbs
}
export function measureSummaryTense(summary = '') {
  const sentences = s75(summary).replace(/\s+/g, ' ').trim()
    .split(/(?<=[.!?])\s+/).filter(Boolean)
  const perSentence = sentences.map((s) => ({ sentence: s,
    verbs: summaryMainVerbs(s) }))
  const all = perSentence.flatMap((x) => x.verbs)
  const isPresent = (v) => ['base', 'present3', 'either'].includes(v.form)
  const isPast = (v) => ['past', 'past-unknown'].includes(v.form)
  const mixedSentences = perSentence.filter((x) =>
    x.verbs.some(isPresent) && x.verbs.some(isPast))
  const hasPresent = all.some(isPresent)
  const hasPast = all.some(isPast)
  const issues = []
  if (mixedSentences.length) issues.push({
    type: 'summary_tense_mix', slot: 'tense', severity: 'error',
    detail: `summary mixes present and past main verbs in one sentence: ${mixedSentences.map((x) => `"${x.sentence.slice(0, 90)}" (${x.verbs.map((v) => `${v.word}:${v.form}`).join(', ')})`).join('; ')}`,
    fix: 'Keep current work in present tense and do not mix past-tense verbs into a present-tense sentence; completed achievements belong in their own past-tense sentence.' })
  // Zero detected main verbs in a full-length summary is also no
  // present anchor (Sanjana/Darshan shipped one-sentence gerund
  // chains with no finite main verb and tense read clean).
  const totalWords = wordsOf(s75(summary)).length
  if (!all.length && totalWords >= 25) issues.push({
    type: 'summary_tense_no_present', slot: 'tense', severity: 'error',
    detail: 'summary has no finite main verb at all (gerund/fragment chain, current work not anchored in present)',
    fix: 'Anchor current work in present tense with a finite main verb; split gerund chains into present-tense sentences.' })
  if (all.length && !hasPresent) issues.push({
    type: 'summary_tense_no_present', slot: 'tense', severity: 'error',
    detail: `summary has no present-tense main verb (current work is not anchored in present): ${all.map((v) => `${v.word}:${v.form}`).join(', ')}`,
    fix: 'Anchor current work in present tense (present-tense main verb); past tense only for completed achievements in their own sentence.' })
  return { ok: issues.length === 0, hasPresent, hasPast,
    mixed: mixedSentences.length > 0, verbs: all, perSentence, issues }
}
// Deterministic tense repair, dictionary forms only: mixed sentence
// -> past chain verbs take the sentence's present style (base or
// present3); no present anchor -> past main verbs become present
// (opener/chain base, subject-verb present3). Unknown -ed verbs are
// left untouched and the issue remains for the gate/rebuild.
export function normalizeSummaryTense(summary = '') {
  const actions = []
  // Fragment openers with a deterministic present-tense shape
  // (verify9): "Experienced with Angular..." -> "Experience spans
  // Angular..."; "Currently driving X at Y" -> "Current focus is
  // driving X at Y" (composite-employer guard runs separately).
  let preText = s75(summary).replace(/\s+/g, ' ').trim()
  preText = preText.replace(
    /(^|[.!?;]\s+)(?:Experienced|Skilled|Proficient)\s+(?:with|in)\s+/g,
    (all, lead) => { actions.push('summary-fragment:experienced-with->experience-spans')
      return `${lead}Experience spans ` })
  preText = preText.replace(
    /(^|[.!?;]\s+)[Cc]urrently\s+([a-z]+ing)\b/g,
    (all, lead, gerund) => { actions.push('summary-fragment:currently-gerund->current-focus-is')
      return `${lead}${lead.includes(';') ? 'current' : 'Current'} focus is ${gerund}` })
  // Zero finite verbs (natural rebuild from original sentences:
  // "Senior developer with 6+ years ..., building web applications
  // with React... Strong in accessibility..."): split the first
  // comma gerund clause into a present-tense sentence so current
  // work anchors in present. Dictionary present3 only.
  if (!measureSummaryTense(preText).verbs.length
    && wordsOf(preText).length >= 25) {
    const m = preText.match(/^(.{20,}?),\s+([a-z]+ing)\b(.*)$/i)
    if (m && isDictionaryGerund(m[2])) {
      const p3 = present3OfGerund(m[2])
      if (p3) {
        preText = `${m[1].replace(/[\s,;]+$/, '')}. ${p3[0].toUpperCase()}${p3.slice(1)}${m[3]}`
        actions.push(`summary-tense-anchor:${m[2]}->${p3}`)
      }
    }
  }
  let sentences = preText
    .split(/(?<=[.!?])\\s+/).filter(Boolean)
  const convertSentence = (sentence, styleFor) => {
    const tokens = sentence.split(/\s+/).filter(Boolean)
    const verbs = summaryMainVerbs(sentence)
    let changed = false
    for (const v of verbs) {
      if (v.form !== 'past' || !v.base || v.base === 'be') continue
      const style = styleFor(v)
      if (!style) continue
      const rep = summaryVerbForm(v.base, style)
      if (!rep) continue
      const orig = tokens[v.index]
      const cap = /^[A-Z]/.test(orig)
      tokens[v.index] = orig.replace(/[A-Za-z][A-Za-z'-]*/,
        cap ? rep[0].toUpperCase() + rep.slice(1) : rep)
      actions.push(`summary-tense:${v.word}->${rep}`)
      changed = true
    }
    return changed ? tokens.join(' ') : sentence
  }
  const before = measureSummaryTense(sentences.join(' '))
  if (before.mixed) {
    sentences = sentences.map((s) => {
      const verbs = summaryMainVerbs(s)
      const present = verbs.filter((v) => ['base', 'present3'].includes(v.form))
      const past = verbs.filter((v) => v.form.startsWith('past'))
      if (!present.length || !past.length) return s
      const style = present.some((v) => v.form === 'present3')
        && !present.some((v) => v.form === 'base') ? 'present3' : 'base'
      return convertSentence(s, () => style)
    })
  }
  let text = sentences.join(' ')
  const mid = measureSummaryTense(text)
  if (mid.verbs.length && !mid.hasPresent) {
    sentences = text.split(/(?<=[.!?])\s+/).filter(Boolean)
      .map((s) => convertSentence(s,
        (v) => (v.via === 'subject' ? 'present3' : 'base')))
    text = sentences.join(' ')
  }
  return { text, actions, before, after: measureSummaryTense(text) }
}

// ---- Summary garble / list-dump gate (28 Dec, five-resume verify) --
// Coverage alone shipped list-like rebuilds at 88-100%: two
// "spans/covers" dump sentences, a noun list spliced into a gerund
// clause ("Core work spans SLA, DAX, ..., identifying ..., and
// supports ..."), a label leak ("Business A Fortune 500 client
// had ..."), a generic spans noun ("Broader work spans Analysis,
// cutting ...") and a role-colon fragment ("Analyst: validated
// ..."). Deterministic measure + precise dictionary repair only;
// what cannot be repaired safely stays an error for the critic /
// natural-prose fallback competition, never silently shipped.
// Generic single nouns are not strong-point names: they filled
// must-cover slots (Provider, Analysis) and list sentences while
// real facts (Power BI, Python, years) fell out.
export const GENERIC_SUMMARY_NAMES = new Set(['analysis', 'provider',
  'business', 'operations', 'services', 'solutions', 'support',
  'management', 'experience', 'work', 'data', 'systems', 'process'])
export const isGenericSummaryName = (name = '') => {
  const n = norm(name)
  return !n.includes(' ') && GENERIC_SUMMARY_NAMES.has(n)
}
const LIST_SENTENCE_RE = /^(?:core work|broader work|broader experience|experience also|additional work|additional tools|core tools|day-to-day work|work|experience)\s+(?:spans|covers|includes|include|uses)\s+(.+)$/i
const LABEL_LEAK_RE = /^(?:business|provider|client|project|context|background|challenge|problem|scope|impact|result|action|solution)\s+(?:a|an|the)\s+/i
const splitListItems = (tail = '') => tail.replace(/[.\s]+$/, '')
  .split(/,\s+/).map((x) => x.trim()).filter(Boolean)
const isGerundClauseItem = (item = '', next = '') => {
  const first = item.split(/\s+/)[0]?.replace(/[^A-Za-z'-]/g, '') || ''
  if (verbFormOf(first) !== 'ing' && !localVerbBaseOf(first)) return false
  const n = wordsOf(item).length
  // Short noun phrase ("forecasting accuracy") is a list item; a
  // longer gerund phrase, a metric carrier, or a gerund coordinated
  // with a present-tense verb is a spliced clause.
  return n >= 4 || /\d/.test(item)
    || (n >= 3 && /^and\s+[a-z]+s\b/i.test(next))
}

// ---- Garble classes from the six-resume verify (28 Dec) ----------
// The shipped garble was not in the old measure at all: unbalanced
// parens from a comma-split wall name ("Power BI (DAX), Power
// Query), KPI"), adjective+gerund ("achieving significant
// optimizing"), a who-clause subject splice ("who cleaned and
// reconciliation checks reduced..."), a meta subject + one-sentence
// gerund chain ("the role produces ... for the organization
// daily"), a 12-name enumeration sentence, and a subjectless
// imperative sentence ("Gather requirements ... and build ...").
// All rules are shape/dictionary based, no candidate names.
const splitParenAwareCommas = (str = '') => {
  const out = []; let depth = 0; let cur = ''
  const text = String(str)
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (ch === '(') depth++
    if (ch === ')') depth = Math.max(0, depth - 1)
    // A comma inside a number ("1,500+ SKUs") is not a separator;
    // splitting there and rejoining shipped "1, 500+" garble.
    if (depth === 0 && ch === ','
      && !(/\d$/.test(cur) && /\d/.test(text[i + 1] || ''))) {
      out.push(cur); cur = ''
    } else cur += ch
  }
  out.push(cur)
  return out.map((x) => x.trim()).filter(Boolean)
}
const parenBalance = (str = '') => {
  let depth = 0; let stray = 0
  for (const ch of String(str)) {
    if (ch === '(') depth++
    if (ch === ')') { if (depth === 0) stray++; else depth-- }
  }
  return { unclosed: depth, stray }
}
// Name-like enumeration items in one sentence: paren-aware comma
// items that read as names (capitalised / acronym / short), with
// the lead clause and purpose tail stripped from the end items.
export function summaryEnumerationItems(sentence = '') {
  const items = splitParenAwareCommas(
    String(sentence).replace(/[.\s]+$/, ''))
  if (items.length < 4) return []
  const nameLike = (item) => {
    const t = item.replace(/^and\s+/i, '').trim()
    const words = t.split(/\s+/).filter(Boolean)
    if (!words.length || words.length > 4) return false
    return words.every((w) => /^[A-Z0-9]/.test(w)
      || /^\([A-Za-z0-9/]+\)$/.test(w)
      || /^(?:of|and|the|for|in|on|concepts|validation|design|analysis|modeling|reporting|management)$/i.test(w)
      || /^[a-z]+(?:\.js|SQL|BI)$/.test(w))
  }
  return items.map((item, i) => {
    let t = item
    if (i === 0) {
      // Lead clause carries the first name at its end ("... using
      // SQL", "Uses SQL"): keep only a trailing capitalised name.
      const m = t.match(/\b(?:using|with|in|spans|covers|includes|uses|use|through|via)\s+([A-Z][\w+#./-]*(?:\s+[A-Z][\w+#./-]*){0,2})$/i)
      t = m ? m[1] : t
    }
    if (i === items.length - 1) {
      const m = t.match(/^((?:and\s+)?[A-Z][\w+#./-]*(?:\s+(?:[A-Z][\w+#./-]*|validation|concepts|design|analysis)){0,3}?)\s+(?:to|for|by|with|that|which)\b/)
      if (m) t = m[1]
    }
    return t
  }).filter(nameLike)
}
const ADJ_GERUND_WORDS = new Set(['significant', 'substantial',
  'considerable', 'meaningful', 'effective', 'efficient', 'strong',
  'major', 'greater', 'higher', 'better', 'faster', 'measurable'])
const isDictionaryGerund = (w = '') => {
  const lw = String(w).toLowerCase().replace(/[^a-z'-]/g, '')
  return verbFormOf(lw) === 'ing' || Boolean(localVerbBaseOf(lw))
}
export function adjectiveGerundFaults(text = '') {
  const toks = s75(text).split(/\s+/).filter(Boolean)
    .map((t) => t.replace(/^[^A-Za-z]+|[^A-Za-z'-]+$/g, ''))
  const faults = []
  for (let i = 0; i < toks.length - 1; i++) {
    const adj = toks[i].toLowerCase()
    const next = toks[i + 1]
    if (!isDictionaryGerund(next)) continue
    const prev = (toks[i - 1] || '').toLowerCase()
    const adjShape = ADJ_GERUND_WORDS.has(adj)
      || /(?:ant|ent|ive|ous|ful|less|able|ible|ical)$/.test(adj)
    if (!adjShape) continue
    // Strong shape: gerund + adjective + gerund ("achieving
    // significant optimizing"); plain adjective + gerund only for
    // the named intensifier set ("significant optimizing demand").
    if (isDictionaryGerund(prev) || ADJ_GERUND_WORDS.has(adj))
      faults.push({ adjective: adj, gerund: next.toLowerCase(),
        prevGerund: isDictionaryGerund(prev) ? prev : null, index: i })
  }
  return faults
}
const WHO_SPLICE_RE = /\bwho\s+([a-z]+(?:ed|en))\s+and\s+((?:[a-z][\w-]*\s+){1,3}?)([a-z]+(?:ed|en))\b/i
export function whoClauseSplice(text = '') {
  const m = s75(text).match(WHO_SPLICE_RE)
  if (!m) return null
  const middle = m[2].trim().split(/\s+/)
  // A real coordinated subject carries a determiner ("and the team
  // reduced..."); a bare noun phrase is the splice.
  if (/^(?:the|a|an|this|that|these|those)$/i.test(middle[0])) return null
  // Head noun may double as a verb form ("reconciliation checks");
  // the modifiers before it must not be verbs.
  if (middle.slice(0, -1).some((w) => verbFormOf(w) !== 'unknown')) return null
  if (!/s$/.test(middle[middle.length - 1])) return null
  return { verb: m[1], subject: m[2].trim(), mainVerb: m[3],
    index: m.index, match: m[0] }
}
export function measureSummaryGarble(summary = '') {
  const text = s75(summary).replace(/\s+/g, ' ').trim()
  const sentences = text.split(/(?<=[.!?])\s+/).filter(Boolean)
  const issues = []
  let listSentences = 0
  let enumerationSentences = 0
  if (/\*\*|\b(?:TBD|Lorem)\b|\[[^\]]*\]|\bX{2,}\b/.test(text))
    issues.push({ type: 'placeholder_or_markdown', sentence: -1,
      detail: 'markdown / placeholder token in the summary' })
  sentences.forEach((sent, i) => {
    const s = sent.replace(/[.\s]+$/, '')
    const sentWords = wordsOf(s).length
    const balance = parenBalance(s)
    if (balance.stray || balance.unclosed) issues.push({
      type: 'unbalanced_parens', sentence: i,
      detail: `unbalanced parentheses (${balance.stray} stray close, ${balance.unclosed} unclosed): "${s.slice(0, 90)}"` })
    if (/\s,|,,|\.\.|\b(\w+)\s+\1\b/i.test(s)) issues.push({
      type: 'punctuation_or_repeat', sentence: i,
      detail: `punctuation / repeated-word garble: "${s.slice(0, 80)}"` })
    if (/\b(?:on|in|with|using|via|through|and|or|the|a|an|to|for|of)$/i.test(s))
      issues.push({ type: 'dangling_tail', sentence: i,
        detail: `sentence ends on a dangling word: "${s.slice(-60)}"` })
    for (const f of adjectiveGerundFaults(s)) issues.push({
      type: 'adjective_gerund', sentence: i,
      detail: `adjective + gerund garble: "${f.prevGerund ? `${f.prevGerund} ` : ''}${f.adjective} ${f.gerund}"` })
    const splice = whoClauseSplice(s)
    if (splice) issues.push({ type: 'who_clause_splice', sentence: i,
      detail: `who-clause subject splice: "who ${splice.verb} and ${splice.subject} ${splice.mainVerb}"` })
    if (/\bthe\s+(?:role|position|candidate|profile)\s+[a-z]+s\b/i.test(s)
      || /\bfor the (?:organization|company|business)(?:\s+(?:daily|regularly))?$/i.test(s))
      issues.push({ type: 'meta_subject', sentence: i,
        detail: `meta subject / vague tail instead of the candidate's work: "${s.slice(0, 90)}"` })
    if (sentWords > 45 || (sentences.length === 1 && sentWords > 42))
      issues.push({ type: 'run_on_sentence', sentence: i,
        detail: `one sentence runs ${sentWords} words (summary overview needs 3-4 sentences): "${s.slice(0, 90)}"` })
    const gerundClauses = [...s.matchAll(/,\s+(?:and\s+)?([a-z]+ing)\b/gi)]
      .filter((m) => isDictionaryGerund(m[1])).length
    if (gerundClauses >= 3) issues.push({
      type: 'gerund_chain', sentence: i,
      detail: `${gerundClauses} comma gerund clauses chained in one sentence: "${s.slice(0, 90)}"` })
    // Subjectless imperative opener ("Gather requirements ... and
    // build ..."): bullet style inside a no-I summary. A title
    // opener ("Lead Data Analyst with...") has a capitalised role
    // word next and is not a verb phrase.
    const opener = s.split(/\s+/)[0]?.replace(/[^A-Za-z'-]/g, '') || ''
    const second = s.split(/\s+/)[1] || ''
    if (verbFormOf(opener) === 'base' && /^[a-z]/.test(second)
      && !/^(?:strong|skilled|experienced|senior|junior)$/i.test(opener))
      issues.push({ type: 'subjectless_imperative', sentence: i,
        detail: `subjectless imperative sentence opener: "${s.slice(0, 70)}"` })
    const enumItems = summaryEnumerationItems(s)
    if (enumItems.length >= 8) enumerationSentences += 1
    if (enumItems.length >= 10) issues.push({
      type: 'enumeration_dump', sentence: i,
      detail: `one sentence enumerates ${enumItems.length} names (${enumItems.slice(0, 6).join(', ')}, ...): "${s.slice(0, 90)}"` })
    if (/^[A-Z][a-z]+\s+[a-z]+ing\b/.test(s)
      && !/^(?:strong|skilled|experienced|senior|junior|lead)\s/i.test(s)
      && (verbFormOf(s.split(/\s+/)[1]) === 'ing'
        || localVerbBaseOf(s.split(/\s+/)[1])))
      issues.push({ type: 'orphan_noun_gerund', sentence: i,
        detail: `orphan noun + gerund fragment: "${s.slice(0, 70)}"` })
    if (LABEL_LEAK_RE.test(s)) issues.push({ type: 'label_leak',
      sentence: i, detail: `label fragment starts the sentence: "${s.slice(0, 70)}"` })
    if (/^(?:responsibilities|duties|scope|challenge|action|result|problem|solution|impact|business|provider|client|project|context|background)\s*:/i.test(s))
      issues.push({ type: 'label_colon', sentence: i,
        detail: `label-colon fragment starts the sentence: "${s.slice(0, 70)}"` })
    if (i === 0 && /^[A-Z][A-Za-z&/ -]{2,50}:\s+[a-z]/.test(s)
      && !/\d/.test(s.split(':')[0])) issues.push({ type: 'role_colon_fragment',
      sentence: i, detail: `role-colon fragment opener: "${s.slice(0, 70)}"` })
    const list = s.match(LIST_SENTENCE_RE)
    if (list) {
      const items = splitParenAwareCommas(list[1])
      const clauseAt = items.findIndex((item, j) =>
        isGerundClauseItem(item, items[j + 1] || ''))
      if (clauseAt >= 0) issues.push({ type: 'list_clause_splice',
        sentence: i, detail: `noun list spliced into a clause: "${s.slice(0, 90)}"` })
      else if (/^broader work spans\s+[^,]+,\s+/i.test(s)
        && summaryMainVerbs(s.split(/,\s+/).slice(1).join(', ')).length)
        issues.push({ type: 'spans_clause_splice', sentence: i,
          detail: `spans noun spliced into a clause: "${s.slice(0, 90)}"` })
      const generic = items.filter((item) => isGenericSummaryName(
        item.replace(/^and\s+/i, '')))
      if (generic.length && items.length >= 4) issues.push({
        type: 'generic_list_item', sentence: i,
        detail: `generic name(s) in list sentence: ${generic.join(', ')}` })
      const last = items[items.length - 1] || ''
      if (items.length >= 4 && clauseAt < 0
        && !/\b(?:to|for|by|with|that|which)\s+[a-z]+(?:ing|ed|s)?\b/i
          .test(last.replace(/^and\s+/i, ''))) listSentences += 1
      if (items.length >= 9 && clauseAt < 0) issues.push({
        type: 'list_dump', sentence: i,
        detail: `one sentence lists ${items.length} names: "${s.slice(0, 90)}"` })
    }
  })
  if (listSentences >= 2) issues.push({ type: 'list_dump',
    sentence: -1, detail: `${listSentences} list-dump sentences (spans/covers/includes name lists) instead of prose` })
  if (enumerationSentences >= 2) issues.push({ type: 'enumeration_dump',
    sentence: -1, detail: `${enumerationSentences} sentences each enumerate 8+ names instead of prose` })
  return { ok: issues.length === 0, issues, listSentences,
    enumerationSentences, garbleCount: issues.length }
}
const present3OfGerund = (word = '') => {
  const base = verbBaseOf(word) || localVerbBaseOf(word)
  if (!base) return null
  return summaryVerbForm(base, 'present3')
}
// Precise garble repair, dictionary forms only. Each transform
// preserves every fact/name except generic list items and label
// words; anything it cannot fix stays for measureSummaryGarble.
const clauseHasPastVerb = (clause = '') => clause.split(/\s+/)
  .some((w) => verbFormOf(w.replace(/[^A-Za-z'-]/g, '')) === 'past')
const adverbOfAdjective = (adj = '') => {
  const a = adj.toLowerCase()
  if (/able$/.test(a)) return `${a.slice(0, -4)}ably`
  if (/ible$/.test(a)) return `${a.slice(0, -4)}ibly`
  if (/ive$/.test(a)) return `${a.slice(0, -3)}ively`
  if (/ful$/.test(a)) return `${a}ly`
  if (/(?:ant|ent|ous|less|ical)$/.test(a)) return `${a}ly`
  return null
}
export function repairSummaryGarble(summary = '') {
  const actions = []
  let whole = s75(summary).replace(/\s+/g, ' ').trim()
  // Paren rebalance: a stray close paren is dropped ("Power BI
  // (DAX), Power Query), KPI" -> "... Power Query, KPI"); one
  // unclosed paren closes at the sentence end. Facts unchanged.
  {
    let depth = 0; let fixed = ''
    for (const ch of whole) {
      if (ch === '(') depth++
      if (ch === ')') {
        if (depth === 0) { actions.push('summary-garble:stray-paren-dropped'); continue }
        depth--
      }
      fixed += ch
    }
    if (depth === 1 && /[.!?]$/.test(fixed)) {
      fixed = `${fixed.slice(0, -1)}).`
      actions.push('summary-garble:paren-closed')
    }
    whole = fixed
  }
  // Adjective+gerund: "achieving significant optimizing X" ->
  // "significantly optimizing X" (drop the empty first gerund,
  // adverbise the adjective; the work verb and object stay).
  whole = whole.replace(
    /\b([a-z]+ing)\s+([a-z]+)\s+([a-z]+ing)\b/gi,
    (all, g1, adj, g2) => {
      if (!isDictionaryGerund(g1) || !isDictionaryGerund(g2)) return all
      const adv = adverbOfAdjective(adj)
      if (!adv || !(ADJ_GERUND_WORDS.has(adj.toLowerCase())
        || /(?:ant|ent|ive|ous|ful|less|able|ible|ical)$/i.test(adj)))
        return all
      actions.push(`summary-garble:adjective-gerund:${g1} ${adj} ${g2}->${adv} ${g2}`)
      return `${adv} ${g2}`
    })
  // Who-clause splice split: "Role with 3+ years who cleaned and
  // reconciliation checks reduced errors by 35%" -> "Role with 3+
  // years of experience. Reconciliation checks reduced..." — the
  // metric clause becomes its own sentence; no fact invented.
  {
    const splice = whoClauseSplice(whole)
    if (splice) {
      const head = whole.slice(0, splice.index).replace(/[\s,]+$/, '')
      const tail = whole.slice(splice.index + splice.match.length)
      const subject = splice.subject[0].toUpperCase()
        + splice.subject.slice(1)
      whole = `${head}. ${subject} ${splice.mainVerb}${tail}`
      actions.push('summary-garble:who-splice-split')
    }
  }
  let sentences = whole
    .split(/(?<=[.!?])\s+/).filter(Boolean)
    .map((s) => s.replace(/[.\s]+$/, ''))
  // Gerund-chain split: a long sentence chained with comma gerund
  // clauses splits at the middle clause into "Also <present3> ..."
  // (Darshan/verify6 shape), coordinated gerunds after the split
  // take present3 too. Facts and metrics unchanged.
  const splitGerundChain = (sent, depth = 0) => {
    const clauses = [...sent.matchAll(/,\s+(?:and\s+)?([a-z]+ing)\b/gi)]
      .filter((m) => isDictionaryGerund(m[1]))
    if (depth >= 3 || clauses.length < 2
      || (wordsOf(sent).length <= 42 && clauses.length < 3)
      || wordsOf(sent).length <= 34) return [sent]
    const total = wordsOf(sent).length
    const pick = clauses
      .map((m) => ({ m, headWords: wordsOf(sent.slice(0, m.index)).length }))
      .filter((x) => x.headWords >= 16 && total - x.headWords >= 12)
      .sort((a, b) => Math.abs(a.headWords - total / 2)
        - Math.abs(b.headWords - total / 2))[0]
    if (!pick) return [sent]
    const gerund = pick.m[1]
    const p3 = present3OfGerund(gerund)
    if (!p3) return [sent]
    const head = sent.slice(0, pick.m.index).replace(/[\s,;]+$/, '')
    let tail = sent.slice(pick.m.index + pick.m[0].length)
    tail = tail.replace(/,\s+and\s+(?:([a-z]+ly)\s+)?([a-z]+ing)\b/gi,
      (all, adv, g) => {
        const gp3 = present3OfGerund(g)
        return gp3 ? ` and ${adv ? `${adv} ` : ''}${gp3}` : all
      })
    actions.push(`summary-garble:gerund-chain-split:${gerund}`)
    return [...splitGerundChain(head, depth + 1),
      ...splitGerundChain(`Also ${p3}${tail}`, depth + 1)]
  }
  sentences = sentences.flatMap((sent) => splitGerundChain(sent))
  // Run-on split at a semicolon clause boundary (Sanjana shape);
  // the halves then compete / repair as normal sentences.
  sentences = sentences.flatMap((sent) => {
    if (wordsOf(sent).length <= 45 || !sent.includes('; ')) return [sent]
    const parts = sent.split(/;\s+/).filter(Boolean)
    if (parts.some((x) => wordsOf(x).length < 6)) return [sent]
    actions.push('summary-garble:run-on-semicolon-split')
    return parts.map((x) => x[0].toUpperCase() + x.slice(1))
  })
  const out = []
  sentences.forEach((sent, idx) => {
    let s = sent
    // Subjectless imperative -> present3, coordinated base verbs
    // follow ("Gather requirements ... and build ..." -> "Gathers
    // requirements ... and builds ..."), dictionary forms only.
    {
      const opener = s.split(/\s+/)[0]?.replace(/[^A-Za-z'-]/g, '') || ''
      const second = s.split(/\s+/)[1] || ''
      if (verbFormOf(opener) === 'base' && /^[a-z]/.test(second)) {
        const p3 = summaryVerbForm(verbBaseOf(opener), 'present3')
        if (p3) {
          s = s.replace(new RegExp(`^${opener}\\b`),
            p3[0].toUpperCase() + p3.slice(1))
          s = s.replace(/\band\s+([a-z]+)\b/g, (all, v) =>
            verbFormOf(v) === 'base'
              ? `and ${summaryVerbForm(verbBaseOf(v), 'present3') || v}`
              : all)
          actions.push(`summary-garble:imperative->present:${opener}`)
        }
      }
    }
    // Enumeration split: a 10+ name sentence with a verb lead
    // splits into two shorter prose sentences, purpose tail kept
    // on the second ("Uses A, B, ... and L to support X" ->
    // "Uses A..F. Also uses G..L to support X"). Only inside the
    // word cap; otherwise the dump stays for the rebuild contest.
    {
      const lead = s.match(/^(Uses|Covers|Spans|Includes|Applies|Combines|Builds|Delivers)\s+(.+)$/)
      const enumItems = summaryEnumerationItems(s)
      if (lead && enumItems.length >= 10
        && wordsOf(whole).length + 3 <= SUMMARY_CRITIC_THRESHOLDS.maxWords) {
        const items = splitParenAwareCommas(lead[2])
        const lastItem = items[items.length - 1]
        const tailAt = lastItem.search(/\s+(?:to|for|by|with|that|which)\b/)
        const tail = tailAt > 0 ? lastItem.slice(tailAt).trim() : ''
        if (tailAt > 0) items[items.length - 1] = lastItem.slice(0, tailAt).trim()
        const cleanItems = items.map((x) => x.replace(/^and\s+/i, '').trim())
        const mid = Math.ceil(cleanItems.length / 2)
        const joinItems = (xs) => xs.length <= 2 ? xs.join(' and ')
          : `${xs.slice(0, -1).join(', ')}, and ${xs[xs.length - 1]}`
        out.push(`${lead[1]} ${joinItems(cleanItems.slice(0, mid))}`,
          `Also ${lead[1].toLowerCase()} ${joinItems(cleanItems.slice(mid))}${tail ? ` ${tail}` : ''}`)
        actions.push(`summary-garble:enumeration-split:${enumItems.length}`)
        return
      }
    }
    if (/^(?:responsibilities|duties|scope|challenge|action|result|problem|solution|impact|business|provider|client|project|context|background)\s*:\s*/i.test(s)) {
      s = s.replace(/^[A-Za-z]+\s*:\s*/, '')
      s = s[0].toUpperCase() + s.slice(1)
      actions.push('summary-garble:label-colon-dropped')
    }
    if (LABEL_LEAK_RE.test(s)) {
      s = s.replace(/^[A-Za-z]+\s+(?=(?:a|an|the)\s+)/i, '')
      s = s[0].toUpperCase() + s.slice(1)
      actions.push('summary-garble:label-leak-dropped')
    }
    if (idx === 0) {
      const colon = s.match(/^([A-Z][A-Za-z&/ -]{2,50}):\s+([a-z][a-z'-]*)\b(.*)$/)
      if (colon && !/\d/.test(colon[1])
        && ['base', 'past', 'present3', 'either'].includes(verbFormOf(colon[2]))) {
        s = `${colon[1].trim()} who ${colon[2]}${colon[3]}`
        actions.push('summary-garble:role-colon->who-clause')
      }
    }
    // Khaali-strip fragment: "Record automating recurring
    // reporting, reducing ..." (from "Proven track record
    // automating ...") — drop the orphan noun, present-tense
    // the gerund via dictionary.
    const orphan = s.match(/^([A-Z][a-z]+)\s+([a-z]+ing)\b(.*)$/)
    if (orphan && !/^(?:strong|skilled|experienced|senior|junior|lead)$/i.test(orphan[1])
      && (verbFormOf(orphan[2]) === 'ing' || localVerbBaseOf(orphan[2]))) {
      const p3 = present3OfGerund(orphan[2])
      if (p3) { s = `${p3[0].toUpperCase()}${p3.slice(1)}${orphan[3]}`
        actions.push('summary-garble:orphan-noun-gerund->present') }
    }
    // 8+ name "using ..." enumeration splits into two prose
    // sentences (Deepanjan shape); list sentences are handled by
    // the list logic below, never split into two list sentences.
    if (!LIST_SENTENCE_RE.test(s)
      && summaryEnumerationItems(s).length >= 8
      && /\susing\s+/i.test(s)
      && wordsOf(whole).length + 3 <= SUMMARY_CRITIC_THRESHOLDS.maxWords) {
      const at = s.search(/\susing\s+/i)
      const head = s.slice(0, at).trim()
      const tailItems = splitParenAwareCommas(
        s.slice(at).replace(/^\s*using\s+/i, ''))
        .map((x) => x.replace(/^and\s+/i, '').trim())
      if (tailItems.length >= 8
        && tailItems.every((x) => wordsOf(x).length <= 4)) {
        const mid = Math.ceil(tailItems.length / 2)
        const joinItems = (xs) => xs.length <= 2 ? xs.join(' and ')
          : `${xs.slice(0, -1).join(', ')}, and ${xs[xs.length - 1]}`
        out.push(`${head} using ${joinItems(tailItems.slice(0, mid))}`,
          `Also uses ${joinItems(tailItems.slice(mid))}`)
        actions.push(`summary-garble:using-enumeration-split:${tailItems.length}`)
        return
      }
    }
    const list = s.match(LIST_SENTENCE_RE)
    if (list) {
      const prefix = s.slice(0, s.length - list[1].length).trim()
      let items = splitListItems(list[1])
      // Generic items out of a long list (frees room for real facts).
      if (items.length >= 4) {
        const kept = items.filter((item) =>
          !isGenericSummaryName(item.replace(/^and\s+/i, '')))
        if (kept.length !== items.length && kept.length >= 3) {
          actions.push('summary-garble:generic-list-item-dropped')
          items = kept
          s = `${prefix} ${items.length <= 2 ? items.join(' and ')
            : `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1].replace(/^and\s+/i, '')}`}`
        }
      }
      const clauseAt = items.findIndex((item, j) =>
        isGerundClauseItem(item, items[j + 1] || ''))
      if (clauseAt >= 1) {
        const names = items.slice(0, clauseAt)
          .map((x) => x.replace(/^and\s+/i, ''))
        let clause = items.slice(clauseAt).join(', ')
          .replace(/,\s+and\s+([a-z]+s)\b/i, ' and $1')
        const first = clause.split(/\s+/)[0]?.replace(/[^A-Za-z'-]/g, '') || ''
        const p3 = present3OfGerund(first)
        if (p3 && names.length >= 2) {
          clause = p3[0].toUpperCase() + p3.slice(1) + clause.slice(first.length)
          const listText = names.length <= 2 ? names.join(' and ')
            : `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`
          out.push(`${prefix} ${listText}`, clause)
          actions.push('summary-garble:list-clause-split')
          return
        }
        if (names.length === 1 && !isGenericSummaryName(names[0])
          && clauseHasPastVerb(clause)) {
          // "Broader work spans Forecasting, cleaning and
          // reconciliation checks reduced errors by 35%": real
          // spans noun + full past clause = two sentences.
          out.push(`${prefix} ${names[0]}`,
            clause[0].toUpperCase() + clause.slice(1))
          actions.push('summary-garble:spans-clause-split')
          return
        }
        if (names.length === 1 && isGenericSummaryName(names[0])) {
          // "Broader work spans Analysis, cutting X by 65%": the
          // gerund clause belongs to the previous sentence; the
          // generic spans noun carries no fact.
          if (out.length) {
            out[out.length - 1] = `${out[out.length - 1]}, ${clause}`
            actions.push('summary-garble:generic-spans-merged')
            return
          }
          if (p3) {
            out.push(p3[0].toUpperCase() + p3.slice(1) + clause.slice(first.length))
            actions.push('summary-garble:generic-spans-dropped')
            return
          }
        }
      }
      // "Broader work spans Forecasting, cleaning ... checks
      // reduced ...": a real spans noun + a full clause needs the
      // coordinator, not a comma splice.
      const splice = s.match(/^(broader work spans\s+[^,]+),\s+([a-z].*)$/i)
      if (splice && clauseAt < 0
        && clauseHasPastVerb(splice[2])) {
        // Split, not coordinate: "spans Forecasting, and checks
        // reduced ..." mixes present/past in one sentence.
        out.push(splice[1],
          splice[2][0].toUpperCase() + splice[2].slice(1))
        actions.push('summary-garble:spans-splice-split')
        return
      }
    }
    out.push(s)
  })
  const text = out.filter(Boolean).join('. ').replace(/\.\./g, '.')
  return { text: text ? `${text}.` : '', actions }
}
// Candidate-stated years ("8+ years", "6 years of experience").
// Copied token only — years are never invented or recomputed here.
export function declaredYearsOf(originalSummary = '') {
  const m = s75(originalSummary)
    .match(/\b(\d+\+?)\s*(?:years?|yrs?)\b/i)
  return m ? m[1] : null
}
export const summaryHasYears = (text = '') =>
  /\b\d+\+?\s*(?:years?|yrs?)\b/i.test(s75(text))

// Strong points = the resume's strongest things that should show in the summary:
// (1) the biggest result metric, (2-3) top bullet-proven
// skills, (4) role/domain word, (5) scope number (scale). Coverage =
// what percent of them came into the summary.
export function measureSummaryCoverage({
  summary = '', bullets = [], skills = [], targetRole = '', domainWords = [],
  originalSummary = '',
} = {}) {
  const text = s75(summary).replace(/\*\*/g, '').trim()
  const words = wordsOf(text).length
  const bulletTexts = (bullets || [])
    .map((b) => (typeof b === 'string' ? b : [b?.rewritten, b?.original, b?.text].find((v) => typeof v === 'string') || ''))
    .filter(Boolean)
  const proven = provenSkillsOf({ skills, bullets })
  // Bullet-proven stack acronyms the wall never listed (28 Dec
  // lane-2: MERN in 2 bullets, absent from the wall, so coverage
  // could not even report it missing). Generic: all-caps token in
  // 2+ bullets, not already part of a proven wall skill.
  const ACRONYM_STOP = new Set(['AND', 'THE', 'FOR', 'ALL', 'NEW', 'USA', 'CEO', 'CTO',
    // Generic labels, not stack facts: "API" filled a must-cover
    // slot in verify9 while Angular/MERN fell out.
    'API', 'SDK', 'UI', 'UX', 'HR', 'IT', 'QA', 'CMS', 'AKS',
    'DEV', 'SIT', 'UAT', 'PROD', 'STG', 'E2E', 'SDLC', 'REST'])
  // SIMPLE DYNAMIC RULES (28 Dec, Sanjana hold): top facts come
  // from the shipped bullets, but an employer/header word is not a
  // top fact. Grammar repair appends "at <EMPLOYER NAME>" to
  // bullets, so GRAND/OPTUM/INDIA repeated across bullets and the
  // acronym lane demanded them in the summary. Generic rule, any
  // candidate: an all-caps token counts as a stack acronym only
  // when it appears OUTSIDE an employer/header context — not a
  // token of any bullet's company/itemName, and not only inside a
  // run of 2+ consecutive ALL-CAPS words ("at OPTUM INDIA",
  // "COREWELL HEALTH GRAND RAPIDS HOSPITALS"). A standalone use
  // anywhere ("EHR/EMR", "MERN stack", "HIPAA, PHI") still counts.
  const employerTokens = new Set((bullets || []).flatMap((b) =>
    (b && typeof b === 'object'
      ? [b.company, b.itemName, b.companyName, b.organization]
      : []).flatMap((name) => s75(name).toUpperCase()
        .match(/\b[A-Z][A-Z0-9]{2,5}\b/g) || [])))
  const acronymFreq = {}
  for (const t of bulletTexts) {
    const headerTokens = new Set()
    for (const run of t.match(/\b[A-Z][A-Z0-9&]*(?:[ \t]+[A-Z][A-Z0-9&]*)+\b/g) || [])
      for (const tok of run.match(/\b[A-Z][A-Z0-9]{2,5}\b/g) || [])
        headerTokens.add(tok)
    for (const tok of new Set(t.match(/\b[A-Z][A-Z0-9]{2,5}\b/g) || [])) {
      if (employerTokens.has(tok) || headerTokens.has(tok)) continue
      acronymFreq[tok] = (acronymFreq[tok] || 0) + 1
    }
  }
  const acronymFacts = []
  for (const [tok, n] of Object.entries(acronymFreq)) {
    // A stack acronym defined once with its expansion ("MERN stack
    // (MongoDB, Express.js, React, Node.js)") or declared in the
    // candidate's own summary is a breadth fact even at n=1
    // (verify9: MERN in one bullet, invisible to coverage).
    const definedOnce = bulletTexts.some((t) => new RegExp(
      `\\b${tok}\\s+(?:stack|platform|architecture)\\s*\\(`).test(t))
      || hasPhrase(s75(originalSummary), tok)
    if ((n < 2 && !definedOnce) || ACRONYM_STOP.has(tok) || /\d$/.test(tok)) continue
    if (proven.some((sk) => norm(sk).split(' ').includes(tok.toLowerCase()))) continue
    proven.push(tok); acronymFacts.push(tok)
  }
  const inSummarySkills = proven.filter((sk) => hasPhrase(text, sk))
  const spec = specificSignals(text)
  // Metric is broad here: "25 hours a month" is also an actual result,
  // not only %/$/scale (Sanjana case). Number + unit = metric.
  const unitMetrics = [...text.matchAll(/\$?\d[\d,]*(?:\.\d+)?\s*(?:%|hours?|hrs?|days?|weeks?|minutes?|records?|users?|employees?|patients?|claims?|teams?|centers?|skus?|million|billion|k\b|m\b)/gi)]
    .map((m) => m[0].trim())
  const metricNumbers = [...new Set([...spec.resultNumbers, ...unitMetrics])]
  const bulletSpec = specificSignals(bulletTexts.join('\n'))
  const khaali = khaaliHits(text)

  // Tool-list opener: the first sentence is like "Skilled in X, Y, Z" or
  // 3+ proven tools joined by commas in the first sentence itself.
  const firstSentence = text.split(/(?<=[.!?])\s+/)[0] || ''
  const firstTools = proven.filter((sk) => hasPhrase(firstSentence, sk))
  const toolListOpener = /^(skilled|proficient|experienced|expertise|hands-on experience|technical skills?)\b[^.]*\b(in|with|using)\b/i.test(firstSentence)
    || (firstTools.length >= SUMMARY_CRITIC_THRESHOLDS.maxToolListOpenerTools
      && (firstSentence.match(/,/g) || []).length >= 2
      && !/\d/.test(firstSentence))

  const roleWords = [...new Set([...wordsOf(targetRole), ...(domainWords || [])]
    .map((w) => w.toLowerCase().replace(/[^a-z-]/g, ''))
    .filter((w) => w.length >= 4
      && !['senior', 'junior', 'lead', 'principal', 'staff'].includes(w)))]
  const roleHit = roleWords.some((w) => hasPhrase(text, w))

  // Point 7 (27 Dec 2026): coverage is error-severity, not review —
  // a weak summary will not ship silently. But a slot is an error only
  // when fulfilling it is possible: if there is no actual metric in the bullets,
  // getting a metric invented would be wrong (review); if there is only 1 proven skill,
  // only 1 is required; if no role word was found at all, review. Protection against becoming formulaic:
  // the slots are required, not the sentence order/voice —
  // the instruction below gives three routes, not one template.
  const bulletHasMetric = bulletSpec.resultNumbers.length > 0
    || /\d/.test(bulletTexts.join(' '))
  const requiredSkills = Math.min(SUMMARY_CRITIC_THRESHOLDS.minProvenSkills, proven.length)
  const slots = [
    { slot: 'metric', severity: bulletHasMetric ? 'error' : 'review',
      ok: metricNumbers.length >= SUMMARY_CRITIC_THRESHOLDS.minMetrics || !bulletHasMetric,
      detail: metricNumbers.length ? `metric ${metricNumbers.join(', ')}` : 'no result metric',
      fix: `Bring the bullet's strongest actual result number into the summary${bulletSpec.resultNumbers.length ? ` (it is in the bullets: ${bulletSpec.resultNumbers.slice(0, 3).join(', ')})` : ''} — do not invent a new number; no suggested metric in the summary.` },
    { slot: 'skills', severity: proven.length ? 'error' : 'review',
      ok: inSummarySkills.length >= requiredSkills,
      detail: `bullet-proven skills in the summary ${inSummarySkills.length} (${inSummarySkills.join(', ') || 'none'})`,
      fix: `Bring at least ${requiredSkills} bullet-proven skills by name into the summary${proven.length ? ` — the proven ones are: ${proven.slice(0, 5).join(', ')}` : ''}; do not bring wall-only unproven skills into the summary.` },
    { slot: 'role_domain', severity: roleWords.length ? 'error' : 'review', ok: roleHit || !roleWords.length,
      detail: roleHit ? 'role/domain word present' : `role/domain word missing (${roleWords.slice(0, 4).join(', ')})`,
      fix: `Bring the role/domain clearly into the summary's first or second sentence (${roleWords.slice(0, 4).join(', ')}) so reading only the summary makes the work clear.` },
    { slot: 'not_tool_list', severity: 'error', ok: !toolListOpener,
      detail: toolListOpener ? `first sentence starts with a tool-list: "${firstSentence.slice(0, 80)}"` : 'the opener is not a tool-list',
      fix: 'Do not start the summary with a tool-list — open the first sentence with the role/domain or the strongest result; tool names should come in a later sentence with the work.' },
    { slot: 'no_khaali', severity: 'error', ok: khaali.length === 0,
      detail: khaali.length ? `empty phrase: ${khaali.join(', ')}` : 'empty phrases 0',
      fix: `Remove these empty phrases: ${khaali.join(', ')} — write the actual work/number in their place; do not touch the rest of the summary.` },
    { slot: 'words', severity: 'error', ok: words >= SUMMARY_CRITIC_THRESHOLDS.minWords && words <= SUMMARY_CRITIC_THRESHOLDS.maxWords,
      detail: `${words} words`,
      fix: `Make the summary exactly ${SUMMARY_CRITIC_THRESHOLDS.minWords}-${SUMMARY_CRITIC_THRESHOLDS.maxWords} words (currently ${words}) — without cutting strong points, keeping it an overview.` },
  ]
  // Top strong points (28 Dec): biggest result metrics + most-proven
  // skills in the bullets. A summary can pass the metric/skills slots
  // with a small number while the resume's top proof never appears —
  // that is the thin-summary fault, measured here for the repair path.
  const metricRank = (n) => {
    const v = Number(String(n).replace(/[^\d.]/g, '')) || 0
    if (/%/.test(n)) return 1000 + v
    if (/million|billion/i.test(n)) return 900 + v
    if (/m$/i.test(n.trim())) return 800 + v
    if (/k$/i.test(n.trim())) return 700 + v
    if (/\$/.test(n)) return 600 + Math.min(v / 1000, 99)
    return Math.min(v / 1000, 599)
  }
  const topMetrics = [...new Set(bulletSpec.resultNumbers)]
    .sort((a, b) => metricRank(b) - metricRank(a)).slice(0, 3)
  // Top-skill ranking (28 Dec lane-2): raw frequency alone buried
  // breadth facts (Docker/Kubernetes/WCAG/Angular/MERN) under the
  // most-repeated stack. Frequency is capped, and a skill the
  // candidate put in their OWN original summary is a declared
  // strong point, so it ranks up. Nothing candidate-specific.
  const origText = s75(originalSummary)
  const skillFreq = proven.filter((sk) => !isGenericSummaryName(sk))
    .map((sk, i) => {
    const n = bulletTexts.filter((t) => hasPhrase(t, sk)).length
    const inOriginal = origText ? hasPhrase(origText, sk) : false
    return { sk, n, i, inOriginal,
      score: Math.min(n, 3) + (inOriginal ? 4 : 0) + (n >= 2 ? 0.5 : 0) }
  }).sort((a, b) => b.score - a.score || b.n - a.n || a.i - b.i)
  const topSkills = [...new Set([...skillFreq.slice(0, 16).map((x) => x.sk),
    ...acronymFacts])]
  const missingTopMetrics = topMetrics.filter((n) => !text.includes(n.replace(/\s+/g, ' ')))
  const missingTopSkills = topSkills
    .filter((sk) => !hasPhrase(text, sk))
  // Must-cover set (28 Dec verify5): the bounded set of top facts a
  // whole-resume overview may not silently drop — bullet-proven
  // skills the candidate declared in their own summary, bullet-
  // proven stack acronyms (MERN), and skills proven in 3+ bullets
  // (Angular breadth). Missing one is an ERROR slot now, not a
  // review note: the repair path appends a breadth clause or the
  // deterministic rebuild ships instead of the thin writer summary.
  // Selection reserves breadth slots (verify9): score order alone
  // filled the cap with the repeated current stack, so declared
  // breadth (Kubernetes/Spring Boot/CI-CD/OAuth), frequent
  // non-declared breadth (Angular) and stack acronyms (MERN) fell
  // out and the shipped summary read thin. Reserve first, then
  // fill by score; every name is still bullet-proven.
  const mustCoverSkills = (() => {
    const cap = SUMMARY_CRITIC_THRESHOLDS.maxMustCoverSkills
    // Word-cap fit rule: the must-cover names themselves must fit
    // inside the summary cap with room for role/metric/prose, or
    // coverage is impossible by construction. Reserve 35 words;
    // a name that would bust the name budget is skipped and a
    // shorter later fact can still enter. Any candidate, no list.
    const nameWordBudget = SUMMARY_CRITIC_THRESHOLDS.maxWords - 35
    const picked = []
    let pickedWords = 0
    const take = (names, limit) => {
      let taken = 0
      for (const sk of names) {
        if (picked.length >= cap || taken >= limit) break
        if (picked.includes(sk)) continue
        const w = wordsOf(sk).length
        if (pickedWords + w > nameWordBudget) continue
        picked.push(sk); pickedWords += w; taken++
      }
    }
    const eligible = skillFreq.filter((x) => x.inOriginal || x.n >= 3
      || acronymFacts.includes(x.sk))
    take(acronymFacts, 2)
    take(eligible.filter((x) => !x.inOriginal && x.n >= 3)
      .map((x) => x.sk), 3)
    // Declared breadth: in the candidate's own summary, proven in
    // 1-2 bullets — exactly the facts a current-stack summary drops.
    take(eligible.filter((x) => x.inOriginal && x.n <= 2)
      .sort((a, b) => a.n - b.n || b.score - a.score || a.i - b.i)
      .map((x) => x.sk), 10)
    take(eligible.map((x) => x.sk), cap)
    return picked
  })()
  const missingMustCoverSkills = mustCoverSkills
    .filter((sk) => !hasPhrase(text, sk))
  const tense = measureSummaryTense(text)
  slots.push(
    { slot: 'top_facts', severity: mustCoverSkills.length ? 'error' : 'review',
      ok: missingMustCoverSkills.length === 0,
      detail: missingMustCoverSkills.length
        ? `top facts missing from the summary: ${missingMustCoverSkills.join(', ')}`
        : `top facts covered (${mustCoverSkills.join(', ') || 'none declared'})`,
      fix: `Cover the missing top fact(s) in the summary by name, woven into the work (not a tool-list opener): ${missingMustCoverSkills.join(', ')}. These are bullet-proven strong points from the candidate's own resume; do not cut them for length.` },
    { slot: 'tense', severity: 'error', ok: tense.ok,
      detail: tense.ok ? 'summary tense consistent (present anchor, no mix)'
        : tense.issues.map((i) => i.detail).join('; '),
      fix: 'Summary tense: current work in present tense, no past-tense verb mixed into a present-tense sentence; completed achievements in their own past-tense sentence.' },
  )
  // Garble/list-dump + candidate-stated years (five-resume verify):
  // coverage-complete list dumps and years-dropped summaries shipped
  // as passes. Both are error slots with the exact fix named.
  const garble = measureSummaryGarble(text)
  const declaredYears = declaredYearsOf(originalSummary)
  const yearsMissing = Boolean(declaredYears && text && !summaryHasYears(text))
  slots.push(
    { slot: 'garble', severity: 'error', ok: garble.ok,
      detail: garble.ok ? 'summary prose clean (no list dump / splice / fragment)'
        : garble.issues.map((i) => i.detail).join('; '),
      fix: 'Rewrite the flagged sentence(s) as natural prose: at most one name-list sentence, no noun list spliced into a clause, no label fragment, no generic spans noun; keep every covered fact and metric.' },
    { slot: 'years', severity: declaredYears ? 'error' : 'review',
      ok: !yearsMissing,
      detail: yearsMissing
        ? `candidate-stated ${declaredYears} years missing from the summary`
        : declaredYears ? `years present (${declaredYears})` : 'no candidate-stated years',
      fix: `State the candidate's own ${declaredYears} years of experience in the summary's first sentence; do not invent or change the number.` },
  )
  const covered = slots.filter((s) => s.ok).length
  const coveragePct = Math.round((100 * covered) / slots.length)
  const issues = slots.filter((s) => !s.ok).map((s) => ({
    type: `summary_coverage_${s.slot}`, slot: s.slot,
    severity: s.severity || 'error',
    detail: `Summary overview coverage ${coveragePct}%: ${s.detail}`,
    fix: s.fix,
  }))
  return {
    ok: coveragePct >= SUMMARY_CRITIC_THRESHOLDS.minCoveragePct && issues.length === 0,
    coveragePct, coveredSlots: covered, totalSlots: slots.length,
    words, provenSkills: proven.slice(0, 10), inSummarySkills,
    resultNumbers: metricNumbers, khaaliPhrases: khaali,
    toolListOpener, roleHit, slots, issues,
    errorIssues: issues.filter((i) => i.severity === 'error'),
    topMetrics, topSkills, missingTopMetrics, missingTopSkills, acronymFacts,
    mustCoverSkills, missingMustCoverSkills, tense, garble, declaredYears, yearsMissing,
    thin: issues.some((i) => i.severity === 'error'),
    requiredSkills, bulletHasMetric,
    thresholds: SUMMARY_CRITIC_THRESHOLDS,
  }
}

// Writer instruction (in the same writer call, not a separate call): the summary
// overview definition in exact words.
export function buildSummaryOverviewInstruction() {
  const th = SUMMARY_CRITIC_THRESHOLDS
  return [
    'SUMMARY OVERVIEW RULE (Aditya 27 Dec 2026): the summary is a short overview of the whole resume — reading only the summary should make the whole resume clear. Not a one-line teaser, no tool-list opener.',
    `All three are required in the summary: (1) role/domain clear, (2) at least ${th.minProvenSkills} bullet-proven skills by name (no wall-only unproven skill), (3) at least ${th.minMetrics} actual result metric from a bullet (no suggested metric in the summary, no invented new number).`,
    'Top facts must not drop (28 Dec): skills the candidate declared in their own summary, proven stack acronyms, and breadth skills proven across several bullets all belong in the overview by name, woven into the work — a summary covering only the current stack is thin and code will fail it.',
    'Summary tense: current work in present tense; never mix a past-tense verb into a present-tense sentence. Completed achievements may sit in their own past-tense sentence.',
    'Summary prose, not a list dump (28 Dec): at most one name-list sentence and no sentence enumerating 10+ names; weave the other names into work clauses. 3-4 sentences, each with a finite main verb — no one-sentence gerund chain, no adjective+gerund ("significant optimizing"), no who-clause subject splice, no "the role produces" meta subject, no subjectless imperative opener, balanced parentheses. No noun list spliced into a gerund clause, no label fragment, no generic spans noun. If the candidate stated years of experience, state that exact number in the first sentence.',
    `Length ${th.minWords}-${th.maxWords} words (aim 55-65; use the room for top facts, never pad), empty phrases ("results-driven", "proven track record", "passionate") 0. Code will measure coverage and tense and the critic will check in the same call — on a gap, an exact fix will come back.`,
    'No one template for everyone: the slots are required, not the sentence order. From the three routes, choose the one matching the candidate\'s voice — (a) strongest result first, then role/domain; (b) role/domain first, then result; (c) if the decision is first-person, the candidate\'s own point first, role by the second sentence. If every candidate\'s summary opens the same way, that is formulaic and wrong.',
    `This is the one summary system (27 Dec, cap reworked 28 Dec): the old clashing templates are finished — length ${th.minWords}-${th.maxWords}, the slots above, order according to voice.`,
  ].join('\n')
}

// Small packet for the critic call — this is the piggyback: the measure is code's,
// the decision is the same critic LLM that is already running. The token increase
// is only this packet + one system line.
export function summaryCriticPacket(measure) {
  if (!measure) return null
  return {
    coveragePct: measure.coveragePct,
    words: measure.words,
    inSummarySkills: measure.inSummarySkills,
    resultNumbers: measure.resultNumbers,
    khaaliPhrases: measure.khaaliPhrases,
    toolListOpener: measure.toolListOpener,
    missingMustCoverSkills: measure.missingMustCoverSkills || [],
    tenseOk: measure.tense ? measure.tense.ok : null,
    missingSlots: measure.issues.map((i) => i.slot),
    ...(measure.garble && !measure.garble.ok
      ? { garble: measure.garble.issues.map((i) => i.type) } : {}),
    ...(measure.yearsMissing
      ? { yearsMissing: measure.declaredYears } : {}),
  }
}

// ---- Thin-summary repair (28 Dec 2026) ------------------------------
// A thin summary used to only get flagged. Repair path, deterministic
// and fact-only: (1) strip first person when the voice decision is
// no-I; (2) append a short clause carrying the top missing metric /
// top missing proven skills, copied from the candidate's own bullets
// (factBullets = ORIGINAL bullets, so a suggested metric can never
// enter the summary); (3) if error slots still remain, build a
// fallback overview from those same fragments and keep whichever
// version measures better. No invented fact, no wall-only skill, USP
// (wall/metrics/JD coverage) untouched. What still fails is returned
// in remainingIssues for the gate/admin flag.
const bulletTextList = (bullets) => (bullets || [])
  .map((b) => (typeof b === 'string' ? b
    : [b?.original, b?.text, b?.rewritten].find((v) => typeof v === 'string') || ''))
  .filter(Boolean)
const firstPersonCount = (t) => (s75(t).match(/\bI\b|\bmy\b|\bme\b/gi) || []).length
// Composite employer framing (28 Dec verify7): the company line
// "Collabera / Bank of America" is vendor / client — a summary saying
// "currently driving ... at Bank of America" claims direct employment
// at the client. Deterministic, fact-preserving repair: never narrow
// a composite company line to one part after "at"; expand to the
// candidate's own full company line. No contractor/vendor label is
// invented (slash alone is not contractor evidence — unlocked lane),
// and when the other part already appears in the summary ("through
// Collabera at Bank of America") the framing is complete, untouched.
const escapeRegExp75 = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
export function expandCompositeEmployerClaim(summary = '', companies = []) {
  let text = s75(summary).replace(/\s+/g, ' ').trim()
  const fixes = []
  if (!text) return { text, changed: false, fixes }
  const names = [...new Set((Array.isArray(companies) ? companies : [])
    .map((c) => (typeof c === 'string' ? c
      : s75(c?.company || c?.itemName || c?.companyName || c?.organization || c?.name)).trim())
    .filter(Boolean))]
  for (const composite of names) {
    const parts = composite.split(/\s*\/\s*/).map((x) => x.trim()).filter(Boolean)
    if (parts.length < 2) continue
    if (!parts.every((part) => part.length >= 3 && /^[A-Z]/.test(part))) continue
    if (text.toLowerCase().includes(composite.toLowerCase())) continue
    for (const part of parts) {
      const others = parts.filter((x) => x !== part)
      if (others.some((o) => text.toLowerCase().includes(o.toLowerCase()))) continue
      // Any employment preposition narrowing the composite line
      // to one part claims that part alone ("driving migration
      // for Bank of America", "through Collabera").
      const re = new RegExp(
        `\\b(at|for|with|through)\\s+${escapeRegExp75(part)}(?![A-Za-z0-9/])`, 'i')
      const hit = text.match(re)
      if (!hit) continue
      text = text.replace(re, `${hit[1]} ${composite}`)
      fixes.push(`summary-composite-employer:${hit[1]} ${part}->${hit[1]} ${composite}`)
      break
    }
  }
  return { text, changed: fixes.length > 0, fixes }
}
// Resume-wide "across" cap (checklist 56: max 6 before skills).
// Verify9 bullets already carried 6 and the deterministic summary
// added 2 more, failing the cap. The summary is the cheapest place
// to rotate: keep its first `budget` uses, rotate the rest to a
// plain preposition. Bullet text is never touched here.
export const ACROSS_CAP = 6
export function capSummaryAcross(summary = '', bulletTexts = []) {
  const text = s75(summary).replace(/\s+/g, ' ').trim()
  const bulletAcross = (Array.isArray(bulletTexts) ? bulletTexts : [])
    .reduce((n, b) => n + ((typeof b === 'string' ? b
      : [b?.rewritten, b?.text, b?.original]
        .find((v) => typeof v === 'string') || '')
      .match(/\bacross\b/gi) || []).length, 0)
  const budget = Math.max(0, ACROSS_CAP - bulletAcross)
  let seen = 0
  const actions = []
  const out = text.replace(
    /\bacross(\s+(?:teams?|departments?|groups?|stakeholders?)\b)?/gi,
    (all, nounTail) => {
      seen += 1
      if (seen <= budget) return all
      const cap = /^[A-Z]/.test(all)
      if (nounTail) {
        actions.push(`summary-across-cap:across${nounTail}->with${nounTail}`)
        return `${cap ? 'With' : 'with'}${nounTail}`
      }
      actions.push('summary-across-cap:across->in')
      return cap ? 'In' : 'in'
    })
  return { text: out, changed: out !== text, actions,
    bulletAcross, budget }
}
const companiesOf = (bullets, companies = []) => [
  ...(Array.isArray(companies) ? companies : []),
  ...(Array.isArray(bullets) ? bullets : [])
    .map((b) => (b && typeof b === 'object'
      ? (b.company || b.itemName || b.companyName || b.organization || '') : '')),
].filter((c) => typeof c === 'string' && c.trim())
// SIMPLE DYNAMIC RULE (28 Dec): every number in the summary must
// trace to the candidate — an original bullet / original summary
// number, or a number declared on a shipped bullet (addedMetrics /
// suggestedBaseline) AND present in that bullet's shipped text
// (declaration alone is a phantom, shipped text alone is
// undeclared; both legs required, same as rewriteGuards). Anything
// else is invented: repair rebuilds from original facts or drops
// the carrying sentence. Not numbers for this rule: years claims
// (YOE lane), calendar years, code numbers (ICD-10). The stricter
// locked lane still applies on top: a suggested RESULT metric
// (%/$/scale) never enters the summary even when declared
// (nonFactMetrics below); declared baseline/plain numbers may.
const summaryNumKey = (value, suffix = '') => {
  const v = parseFloat(String(value).replace(/,/g, ''))
  if (!Number.isFinite(v)) return null
  const unit = /%/.test(suffix) ? '%'
    : /\b(?:k|m|million|billion)\b/i.test(suffix)
      ? suffix.trim().toLowerCase().replace(/\s+/g, '') : ''
  return `${v}|${unit}`
}
const summaryNumberTokens = (text = '') =>
  [...s75(text).matchAll(
    /(?<![A-Za-z0-9.])(?<![A-Za-z]-)(\$?\d[\d,]*(?:\.\d+)?)(\s*(?:%|\+|k\b|m\b|million|billion))?/gi)]
    .map((m) => ({ raw: m[0].trim(),
      key: summaryNumKey(m[1].replace(/^\$/, ''), m[2] || ''),
      tail: s75(text).slice(m.index + m[0].length, m.index + m[0].length + 12) }))
    .filter((t) => t.key
      && !/^\s*(?:years?|yrs?)\b/i.test(t.tail)
      && !(/^(?:19|20)\d{2}$/.test(t.raw) && !t.key.includes('%')))
export function summaryNumberAudit({
  summary = '', bullets = [], factBullets = null, originalSummary = '',
} = {}) {
  const allowed = new Set()
  const addText = (t) => summaryNumberTokens(t)
    .forEach((tok) => allowed.add(tok.key))
  addText(originalSummary)
  for (const b of [...(bullets || []), ...(factBullets || [])]) {
    if (typeof b === 'string') { addText(b); continue }
    if (!b || typeof b !== 'object') continue
    addText(b.original || '')
    // factBullets carry the original text in `text` with no
    // rewritten/original pair — that text is candidate fact.
    if (!b.original && !b.rewritten) addText(b.text || '')
    const shippedKeys = new Set(summaryNumberTokens(
      b.rewritten || b.rewrittenText || '').map((t) => t.key))
    const declarations = [
      ...(Array.isArray(b.addedMetrics) ? b.addedMetrics : []),
      ...(typeof b.suggestedBaseline === 'string' && b.suggestedBaseline.trim()
        ? [b.suggestedBaseline] : []),
    ]
    for (const d of declarations)
      for (const tok of summaryNumberTokens(String(d)))
        if (shippedKeys.has(tok.key)) allowed.add(tok.key)
  }
  const bad = summaryNumberTokens(summary)
    .filter((t) => !allowed.has(t.key)).map((t) => t.raw)
  return { ok: bad.length === 0, bad: [...new Set(bad)],
    allowedCount: allowed.size }
}
const stripLabels = (t) => s75(t)
  .replace(/\b(?:Challenge|Action|Result|Problem|Solution|Impact|Business|Provider|Client|Project|Context|Background)\s*:\s*/gi, '')
  .replace(/\s+/g, ' ').trim()

// Garble clean (28 Dec lane-2): a label+metric fragment sentence
// ("Scope: 25%.") is never a summary sentence — drop it wherever it
// came from. A glued headline ("... React 6 years Cut latency...")
// gets its missing sentence break before the dictionary verb.
export function cleanSummaryGarble(summary = '') {
  let text = s75(summary).replace(/\s+/g, ' ').trim()
  const actions = []
  const kept = text.split(/(?<=[.!?])\s+/).filter((sent) => {
    const s = sent.trim()
    const garble = /^(?:scope|scale|impact|result|metric|outcome|volume|users?)\s*:\s*\$?[\d][\d,.]*\s*(?:%|\+|k|m)?\.?$/i.test(s)
      || /^\$?[\d][\d,.]*\s*(?:%|\+)?\.?$/.test(s)
    if (garble) actions.push(`summary-garble-fragment-dropped:${s}`)
    return !garble
  })
  text = kept.join(' ')
  text = text.replace(/\b(\d+\+?\s+years?)\s+([A-Z][a-z]+)\b/g,
    (all, years, verb) => {
      if (!['base', 'past', 'present3', 'either'].includes(verbFormOf(verb))) return all
      actions.push(`summary-glued-sentence-split:${years} ${verb}`)
      return `${years}. ${verb}`
    })
  return { text: text.replace(/\s+/g, ' ').trim(), actions }
}

// A metric clause may be appended ONLY as a full grammatical
// sentence (28 Dec lane-2): dictionary verb opener (never a gerund
// fragment, never a label), the metric inside, no dangling tail,
// no first person. Otherwise nothing is appended and the missing
// top fact is reported instead — no "Scope: 25%" garble.
export function isGrammaticalMetricClause(clause = '', metric = '') {
  if (/^\s*(?:challenge|action|result|problem|solution|impact|scope|scale|metric|outcome)\s*:/i.test(s75(clause))) return false
  const c = stripLabels(clause).replace(/[.\s]+$/, '')
  const words = wordsOf(c)
  if (words.length < 4) return false
  if (metric && !c.includes(metric)) return false
  if (/^(?:scope|scale|impact|result|metric|outcome)\s*:/i.test(c)) return false
  if (firstPersonCount(c)) return false
  const opener = words[0].replace(/[^A-Za-z'-]/g, '')
  if (!['base', 'past', 'present3', 'either'].includes(verbFormOf(opener))
    && !localVerbBaseOf(opener)) return false
  if (/\b(?:and|by|with|for|to|the|a|an|of|on|at|from|using|through|via|across|while)$/i.test(c)) return false
  return true
}

// Clause of a real bullet around its metric, trimmed to a summary-size
// fragment: "Cut data-retrieval latency by 40% at Abbott Laboratories".
// Labels are stripped and the fragment must start at a verb, so a
// mid-clause cut ("maintainability while cutting ... by 25%") is
// rejected by isGrammaticalMetricClause at the append site.
export function metricFragmentOf(bulletText, metric, { maxWords = 16 } = {}) {
  const t = stripLabels(s75(bulletText).replace(/\*\*/g, ''))
  const idx = t.indexOf(metric)
  if (idx < 0) return ''
  if (t[idx + metric.length] === '+') metric = `${metric}+`
  const candidates = []
  const add = (c) => {
    const clean = s75(c).replace(/[\s.]+$/, '').trim()
    // A fragment carrying a second result number ("sustaining
    // 95%+ ... for 100,000+ bank employees") duplicates a metric
    // claim and truncates badly at the word cap; the trimmed
    // single-metric candidate is the safe one.
    const extraMetric = specificSignals(clean).resultNumbers
      .some((n) => n.replace(/\+$/, '') !== metric.replace(/\+$/, ''))
    if (clean && !extraMetric && isGrammaticalMetricClause(clean, metric)
      && !candidates.includes(clean)) candidates.push(clean)
  }
  // Sentence segment carrying the metric.
  const segStart = Math.max(t.lastIndexOf('. ', idx), t.lastIndexOf('; ', idx)) + 1
  const segEndRaw = t.indexOf('. ', idx)
  const segment = t.slice(segStart, segEndRaw < 0 ? undefined : segEndRaw).trim()
  add(segment)
  // Gerund subclause carrying the metric -> past-tense sentence via
  // dictionary ("while cutting query response times by 25%" ->
  // "Cut query response times by 25%"), short enough to fit.
  for (const sub of segment.split(/(?<!\d),|,(?!\d)|\bwhile\b|\band\b/i)) {
    let c = sub.trim().replace(/^[\s.]+|[\s.]+$/, '')
    if (!c.includes(metric)) continue
    const first = c.split(/\s+/)[0]?.replace(/[^A-Za-z'-]/g, '') || ''
    if (verbFormOf(first) === 'ing' || localPastOfGerund(first)) {
      const past = verbForm(verbBaseOf(first), 'past')
        || localPastOfGerund(first)
      if (past) c = past + c.slice(first.length)
    }
    add(c.replace(/^[a-z]/, (ch) => ch.toUpperCase()))
    // Trimmed gerund subclause (verify9): "sustaining 95%+
    // Lighthouse accessibility scores for 100,000+ bank employees"
    // never fit the remaining cap, so the top metric was skipped
    // for a smaller one. Metric + up to 3 tail nouns, stopping at
    // a preposition, is the same fact at summary size.
    const subWords = c.split(/\s+/).filter(Boolean)
    const at = subWords.findIndex((w) => w.includes(metric.replace(/\+$/, '')))
    if (at > 0) {
      const tail = []
      for (const w of subWords.slice(at + 1, at + 5)) {
        if (/^(using|with|by|through|via|and|across|for|in|on|to|,|;)$/i
          .test(w.replace(/[,;]$/, ''))) break
        tail.push(w.replace(/[,;]$/, ''))
        if (tail.length >= 3) break
      }
      add([...subWords.slice(0, at + 1), ...tail].join(' ')
        .replace(/^[a-z]/, (ch) => ch.toUpperCase()))
    }
  }
  // Verb-start trimmed clause from a clause boundary only (segment
  // start, or after a comma/while/and) — never mid-phrase, where a
  // noun that is also a dictionary verb ("HR Connect platform")
  // would fake a clause ("Connect platform for 100,000+ users").
  const segWords = segment.split(/\s+/).filter(Boolean)
  const metricAt = segWords.findIndex((w) => w.includes(metric.replace(/\+$/, '')))
  if (metricAt > 0) {
    const after = segWords.slice(metricAt + 1)
    const tail = []
    for (const w of after.slice(0, 4)) {
      if (/^(using|with|by|through|via|and|across|for|in|on|,|;)$/i.test(w.replace(/[,;]$/, ''))) break
      tail.push(w.replace(/[,;]$/, ''))
      if (/[.;]$/.test(w)) break
    }
    const starts = [0]
    segWords.forEach((w, i) => {
      if (i > 0 && i < metricAt
        && (/[,;]$/.test(segWords[i - 1]) || /^(while|and)$/i.test(segWords[i - 1])))
        starts.push(i)
    })
    for (const start of starts) {
      let candWords = [...segWords.slice(start, metricAt + 1), ...tail]
      const first = candWords[0]?.replace(/[^A-Za-z'-]/g, '') || ''
      if (verbFormOf(first) === 'ing' || localPastOfGerund(first)) {
        const past = verbForm(verbBaseOf(first), 'past')
          || localPastOfGerund(first)
        if (past) candWords = [past, ...candWords.slice(1)]
      }
      add(candWords.join(' ').replace(/^[a-z]/, (ch) => ch.toUpperCase())
        .replace(/\s+(and|by|with|for|to|the|a|an)$/i, '').trim())
    }
  }
  if (!candidates.length) return ''
  const fitting = candidates.filter((c) => wordsOf(c).length <= maxWords)
    .sort((a, b) => wordsOf(b).length - wordsOf(a).length)
  const chosen = fitting[0]
    || [...candidates].sort((a, b) => wordsOf(a).length - wordsOf(b).length)[0]
  return chosen.length >= 12 ? chosen : ''
}

// Integrated metric clause (28 Dec verify6): a top metric enters the
// summary ONLY as a gerund clause inside an existing sentence —
// never as a standalone tacked-on sentence ("... techniques.
// Contribute to a 30% reduction... Add real-time messaging...,
// cutting latency by 40%."). Dictionary gerund only; a fragment
// whose opener has no dictionary -ing form is omitted and reported
// missing instead. Returns '' when integration is not safe.
export function metricGerundClause(fragment = '') {
  const c = stripLabels(fragment).replace(/[.\s]+$/, '').trim()
  if (!c || firstPersonCount(c) || khaaliHits(c).length) return ''
  const first = c.split(/\s+/)[0]?.replace(/[^A-Za-z'-]/g, '') || ''
  const form = verbFormOf(first)
  if (form === 'ing') return c[0].toLowerCase() + c.slice(1)
  const localBase = localVerbBaseOf(first)
  if (!['base', 'past', 'present3', 'either'].includes(form)
    && !localBase) return ''
  const ing = verbForm(verbBaseOf(first), 'ing')
    || (localBase ? `${localBase.replace(/e$/, '')}ing` : null)
  if (!ing) return ''
  return ing + c.slice(first.length)
}
export function integrateMetricClause(text = '', fragment = '') {
  const clause = metricGerundClause(fragment)
  const base = s75(text).replace(/\s+/g, ' ').trim()
  if (!clause || !base) return ''
  const cand = `${base.replace(/[.\s]+$/, '')}, ${clause}.`
  return wordsOf(cand).length <= SUMMARY_CRITIC_THRESHOLDS.maxWords
    ? cand : ''
}
// Tacked-on trailing metric sentences already in a writer summary
// (imperative/base-verb opener + result number, short, at the end)
// fold into the previous sentence as gerund clauses. A past-tense
// achievement sentence is normal summary writing and stays.
export function integrateTackedMetricSentences(summary = '') {
  const sentences = s75(summary).replace(/\s+/g, ' ').trim()
    .split(/(?<=[.!?])\s+/).filter(Boolean)
  const actions = []
  const isTacked = (s) => {
    const words = wordsOf(s)
    if (words.length < 4 || words.length > 18) return false
    if (!specificSignals(s).resultNumbers.length) return false
    const opener = words[0].replace(/[^A-Za-z'-]/g, '')
    return verbFormOf(opener) === 'base'
      && Boolean(metricGerundClause(s))
  }
  // Fold from the end; the LAST tacked sentence joins with "and"
  // when an earlier tacked clause is already folded in, so two
  // tacked lines read ", contributing to X and adding Y".
  const tackedRun = []
  while (sentences.length > 1 && isTacked(sentences[sentences.length - 1]))
    tackedRun.unshift(sentences.pop())
  if (tackedRun.length) {
    const originalPrev = sentences.pop()
    let prev = originalPrev
    let ok = true
    tackedRun.forEach((tacked, i) => {
      if (!ok) return
      const clause = metricGerundClause(tacked)
      const joiner = i === tackedRun.length - 1 && tackedRun.length > 1
        ? ' and ' : ', '
      const cand = `${prev.replace(/[.\s]+$/, '')}${joiner}${clause}.`
      if (wordsOf(cand).length > SUMMARY_CRITIC_THRESHOLDS.maxWords) {
        ok = false; return
      }
      prev = cand
      actions.push(`summary-tacked-metric-integrated:${specificSignals(tacked).resultNumbers[0] || ''}`)
    })
    if (ok) sentences.push(prev)
    else { sentences.push(originalPrev, ...tackedRun); actions.length = 0 }
  }
  return { text: sentences.join(' '), actions }
}

// Word-cap guard (28 Dec lane B): drop whole trailing sentences
// first; a single over-long sentence is trimmed only at a clause
// boundary (comma/semicolon), never mid-phrase, and re-closed with
// a period. No clause boundary inside the cap = text returned
// unchanged for the caller to flag, never a garbled fragment.
export function capSummaryWords(text = '', maxWords = SUMMARY_CRITIC_THRESHOLDS.maxWords) {
  let t = s75(text).replace(/\s+/g, ' ').trim()
  if (wordsOf(t).length <= maxWords) return t
  const sentences = t.split(/(?<=[.!?])\s+/).filter(Boolean)
  while (sentences.length > 1 && wordsOf(sentences.join(' ')).length > maxWords)
    sentences.pop()
  t = sentences.join(' ')
  if (wordsOf(t).length <= maxWords) return t
  const clauses = t.replace(/[.!?]+$/, '').split(/\s*(?:(?<!\d),|,(?!\d)|;)\s+/)
  const kept = []
  for (const c of clauses) {
    if (kept.length && wordsOf([...kept, c].join(', ')).length > maxWords) break
    kept.push(c)
  }
  const trimmed = kept.join(', ').replace(/\s+(and|by|with|for|to|the|a|an|of)$/i, '').trim()
  return kept.length && wordsOf(trimmed).length <= maxWords && wordsOf(trimmed).length >= 12
    ? `${trimmed}.` : t
}

const normSummaryText = (t) => s75(t).replace(/\*\*/g, '')
  .replace(/\s+/g, ' ').trim().toLowerCase().replace(/[.\s]+$/, '')

// Rebuild from the candidate's ORIGINAL summary facts (28 Dec
// lane-2): when the writer summary cannot be stripped safely
// (first person would garble) or carries a suggested metric, select
// original sentences by coverage value, strip each safely, drop any
// sentence that still carries first person or an empty phrase.
// Deterministic, fact-only, no first person in the output.
export function rebuildSummaryFromOriginal({
  originalSummary = '', bullets = [], factBullets = null, skills = [],
  targetRole = '', domainWords = [], voice = 'no-i',
} = {}) {
  const facts = bulletTextList(factBullets || bullets)
  const factMeasure = measureSummaryCoverage({
    summary: '', bullets: facts, skills, targetRole, domainWords, originalSummary })
  const sentences = s75(originalSummary).replace(/\s+/g, ' ').trim()
    .split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean)
    .map((sent, i) => {
      let s = cleanSummaryGarble(sent).text
      if (voice === 'no-i') s = stripFirstPersonSummary(s).text
      const score = (factMeasure.mustCoverSkills || [])
          .filter((sk) => hasPhrase(s, sk)).length * 5
        + factMeasure.topSkills.filter((sk) => hasPhrase(s, sk)).length * 3
        + factMeasure.topMetrics.filter((n) => s.includes(n)).length * 4
        + (i === 0 ? 3 : 0)
        + specificSignals(s).resultNumbers.length * 2
      return { s, i, score, words: wordsOf(s).length,
        usable: s && (voice !== 'no-i' || firstPersonCount(s) === 0)
          && khaaliHits(s).length === 0 }
    }).filter((x) => x.usable)
  if (!sentences.length) return ''
  const { minWords, maxWords } = SUMMARY_CRITIC_THRESHOLDS
  // Lane B: an over-long original sentence enters only clause-trimmed
  // to the cap (was: first picked sentence could ship at 84 words).
  for (const x of sentences) {
    if (x.words > maxWords) { x.s = capSummaryWords(x.s, maxWords); x.words = wordsOf(x.s).length }
  }
  const picked = []
  let total = 0
  for (const x of [...sentences].sort((a, b) =>
    (b.score / Math.max(b.words, 1)) - (a.score / Math.max(a.words, 1)) || a.i - b.i)) {
    if (total >= minWords) break
    if (total + x.words > maxWords) continue
    picked.push(x); total += x.words
  }
  // Fill remaining room with the next best fitting sentence.
  for (const x of sentences) {
    if (total >= minWords) break
    if (picked.includes(x) || total + x.words > maxWords) continue
    picked.push(x); total += x.words
  }
  // Verify5: reaching the word floor is not coverage — keep adding
  // the best fitting original sentence while a must-cover fact or
  // the top metric is still missing and the cap has room.
  const pickedText = () => picked.map((x) => x.s).join(' ')
  const missingNow = () => {
    const t = pickedText()
    return { skills: (factMeasure.mustCoverSkills || [])
        .filter((sk) => !hasPhrase(t, sk)),
      metric: factMeasure.topMetrics.length
        && !t.includes(factMeasure.topMetrics[0])
        ? factMeasure.topMetrics[0] : null }
  }
  for (;;) {
    const miss = missingNow()
    if (!miss.skills.length && !miss.metric) break
    // Only a sentence that actually gains a missing fact earns room.
    const gainOf = (x) => miss.skills.filter((sk) => hasPhrase(x.s, sk)).length * 5
      + (miss.metric && x.s.includes(miss.metric) ? 4 : 0)
    const next = sentences.filter((x) => !picked.includes(x)
        && total + x.words <= maxWords && gainOf(x) > 0)
      .sort((a, b) => (gainOf(b) / Math.max(b.words, 1))
        - (gainOf(a) / Math.max(a.words, 1)) || a.i - b.i)[0]
    if (!next) break
    picked.push(next); total += next.words
  }
  const text = picked.sort((a, b) => a.i - b.i).map((x) => x.s).join(' ')
    .replace(/\s+/g, ' ').trim()
  // Lane B: 15-word floor, not 25 — the seed is then filled to the
  // word target by top-fact appends from fact bullets; a 22-word
  // usable seed was being discarded and replaced by a thinner
  // bullet-facts fallback. Final thinness is still reported in
  // remainingIssues, never hidden.
  return wordsOf(text).length >= 15 ? text : ''
}

export function repairSummaryCoverage({
  summary = '', bullets = [], factBullets = null, skills = [],
  targetRole = '', domainWords = [], voice = null, originalSummary = '',
  companies = [],
} = {}) {
  const compositeCompanies = companiesOf(
    [...(Array.isArray(bullets) ? bullets : []),
     ...(Array.isArray(factBullets) ? factBullets : [])], companies)
  const actions = []
  const facts = bulletTextList(factBullets || bullets)
  const measure = (text) => measureSummaryCoverage({
    summary: text, bullets, skills, targetRole, domainWords, originalSummary })
  const factMeasureOf = (text) => measureSummaryCoverage({
    summary: text, bullets: facts, skills, targetRole, domainWords, originalSummary })
  const before = measure(summary)
  const cleaned = cleanSummaryGarble(summary)
  let text = cleaned.text
  actions.push(...cleaned.actions)
  // Lane B (28 Dec, verify3): an empty summary or one identical to
  // the original is an UNREWRITTEN summary (rewrite failed / gate
  // needs_rewrite) — it must never ship as-is. Default path here, so
  // every consumer (ship-gate in fullResumeRewrite, gateRepairLoop)
  // gets it without new wiring: seed the pipeline with the
  // deterministic rebuild from original facts (safe per-sentence
  // I-strip, coverage appends below from fact bullets only), and
  // let the original back in ONLY if no rebuild can be built at
  // all, with an admin flag (see return). Voice defaults to no-I
  // for the rebuild unless the caller decided first-person.
  const forcedRebuild = !text
    || (s75(originalSummary).trim()
      && normSummaryText(text) === normSummaryText(originalSummary))
  const effectiveVoice = voice || (forcedRebuild ? 'no-i' : null)
  const rebuild = () => rebuildSummaryFromOriginal({
    originalSummary, bullets, factBullets: facts, skills,
    targetRole, domainWords, voice: effectiveVoice || 'no-i' })
  let rebuildImpossible = false
  if (forcedRebuild) {
    const rebuilt = rebuild()
    if (rebuilt) {
      text = rebuilt
      actions.push('summary-rebuilt-from-original-facts:unrewritten-summary')
    } else if (facts.length) {
      // No usable original sentence, but bullet facts exist: start
      // empty and let the top-fact appends / fallback overview
      // below build the summary from facts. Original stays out.
      text = ''
      actions.push('summary-rebuild-from-bullet-facts:unrewritten-summary')
    } else {
      rebuildImpossible = true // original/empty ships, flagged below
    }
  }
  // Suggested metrics never in the summary: a result number that is
  // in neither the original bullets nor the original summary did not
  // come from the candidate. Rebuild from original facts; failing
  // that, drop the carrying sentence if enough summary remains.
  const factNumbers = new Set(specificSignals(
    `${facts.join('\n')}\n${s75(originalSummary)}`).resultNumbers
    .map((n) => n.replace(/[\s,]/g, '').toLowerCase()))
  const nonFactMetrics = (t) => specificSignals(t).resultNumbers
    .filter((n) => !factNumbers.has(n.replace(/[\s,]/g, '').toLowerCase()))
  // Every-number rule (above): plain invented numbers ("reaching
  // 60 business users" with no original/declared trace) strip or
  // rebuild exactly like a suggested result metric.
  const badNumbers = (t) => summaryNumberAudit({
    summary: t, bullets, factBullets: facts, originalSummary }).bad
  const numberFaults = (t) => [...new Set([...nonFactMetrics(t),
    ...badNumbers(t)])]
  if ((facts.length || (bullets || []).length) && numberFaults(text).length) {
    const rebuilt = rebuild()
    if (rebuilt && !numberFaults(rebuilt).length) {
      actions.push(`summary-rebuilt-from-original-facts:suggested-metric-removed:${numberFaults(text).join(',')}`)
      text = rebuilt
    } else {
      const kept = text.split(/(?<=[.!?])\s+/)
        .filter((s) => !numberFaults(s).length).join(' ')
      if (wordsOf(kept).length >= SUMMARY_CRITIC_THRESHOLDS.minWords) {
        actions.push(`summary-suggested-metric-sentence-dropped:${numberFaults(text).join(',')}`)
        text = kept
      }
    }
  }
  if (effectiveVoice === 'no-i' && firstPersonCount(text)) {
    const stripped = stripFirstPersonSummary(text)
    if (!stripped.remainingFirstPerson) {
      if (stripped.changed) { text = stripped.text
        actions.push(`summary-no-i-strip:${stripped.fixes.join('; ')}`) }
    } else {
      // Unsafe strip would garble: rebuild deterministically from
      // the original summary facts instead of shipping first person
      // or a broken sentence.
      const rebuilt = rebuild()
      if (rebuilt && !firstPersonCount(rebuilt)) {
        text = rebuilt
        actions.push('summary-rebuilt-from-original-facts:unsafe-first-person-strip')
      } else if (stripped.changed) {
        text = stripped.text
        actions.push(`summary-no-i-strip-partial:${stripped.fixes.join('; ')}`)
      }
    }
  }
  // Khaali repair + tacked-metric integration (28 Dec verify6):
  // "leveraging Next.js" shipped despite the gate error, and metric
  // lines sat as standalone tacked sentences. Dictionary-replace
  // khaali phrases (meaning preserved) and fold tacked metric
  // sentences into the previous sentence before any append logic.
  {
    const khaaliFix = stripKhaaliPhrases(text)
    if (khaaliFix.changed) { text = khaaliFix.text
      actions.push(...khaaliFix.fixes.map((f) => `summary-${f}`)) }
    const tackedFix = integrateTackedMetricSentences(text)
    if (tackedFix.actions.length) { text = tackedFix.text
      actions.push(...tackedFix.actions) }
    const compositeFix = expandCompositeEmployerClaim(text, compositeCompanies)
    if (compositeFix.changed) { text = compositeFix.text
      actions.push(...compositeFix.fixes) }
    const garbleFix = repairSummaryGarble(text)
    if (garbleFix.actions.length) { text = garbleFix.text
      actions.push(...garbleFix.actions) }
  }
  // Candidate-stated years insertion (five-resume verify: 8+/6/5+
  // years dropped while list names shipped). Exact copied token,
  // after the role head, only when the word cap has room — else
  // the years error stays and the natural fallback competes.
  const insertYears = (baseText) => {
    const years = declaredYearsOf(originalSummary)
    if (!years || !baseText.trim() || summaryHasYears(baseText)) return ''
    let cand = ''
    if (/\bwith\s+(?:mid-level|senior-level|junior-level)\s+experience\b/i.test(baseText))
      cand = baseText.replace(/\bwith\s+(?:mid-level|senior-level|junior-level)\s+experience\b/i,
        `with ${years} years of experience`)
    else {
      const role = s75(targetRole).trim()
      const roleRe = role ? new RegExp(`^(${escapeRegExp75(role)})\\b`, 'i') : null
      if (roleRe && roleRe.test(baseText))
        cand = baseText.replace(roleRe, `$1 with ${years} years of experience`)
      else {
        const head = baseText.match(/^([A-Z][A-Za-z&/ -]{2,50}?)(?=\s+(?:who|with|in|driving|delivering|working)\b)/)
        if (head) cand = `${head[1]} with ${years} years of experience${baseText.slice(head[1].length)}`
      }
    }
    return cand && wordsOf(cand).length <= SUMMARY_CRITIC_THRESHOLDS.maxWords
      ? cand : ''
  }
  {
    const withYears = insertYears(text)
    if (withYears) { text = withYears
      actions.push(`summary-years-inserted:${declaredYearsOf(originalSummary)}`) }
  }
  // Name insertion into an existing enumeration / list sentence —
  // a missing must-cover name joins prose already on the page
  // instead of a new "Experience also covers X." dump sentence,
  // and fits where a whole breadth clause overflows the cap.
  const insertNamesIntoEnumeration = (baseText, names, knownNames = []) => {
    if (!baseText.trim() || !names.length) return ''
    const baseGarble = measureSummaryGarble(baseText).garbleCount
    const garbleOk = (cand) =>
      measureSummaryGarble(cand).garbleCount <= baseGarble
    const sentences = baseText.split(/(?<=[.!?])\s+/).filter(Boolean)
    const joined = names.join(', ')
    // Prefer a spans/covers list sentence: insert before its
    // final "and <item>".
    for (let i = 0; i < sentences.length; i++) {
      const sent = sentences[i].replace(/[.]$/, '')
      if (!LIST_SENTENCE_RE.test(sent) || (sent.match(/,/g) || []).length < 2) continue
      if (splitListItems(sent.match(LIST_SENTENCE_RE)[1]).length >= 8) continue
      const candSent = /,\s+and\s+[^,]+$/.test(sent)
        ? sent.replace(/,\s+and\s+([^,]+)$/, `, ${joined}, and $1`)
        : `${sent}, ${joined}`
      const cand = [...sentences.slice(0, i), `${candSent}.`,
        ...sentences.slice(i + 1)].join(' ')
      if (wordsOf(cand).length <= SUMMARY_CRITIC_THRESHOLDS.maxWords
        && garbleOk(cand)) return cand
    }
    // Else a comma enumeration in prose: insert after the item
    // carrying a known proven name ("with SQL, <Python>, Power
    // Query, ..."), never after an arbitrary first comma
    // ("at Empower Health Services, Python, delivering ...").
    for (let i = 0; i < sentences.length; i++) {
      const sent = sentences[i]
      if ((sent.match(/,/g) || []).length < 2) continue
      // Prose enumeration cap: inserting into an 8+ name sentence
      // is keyword stuffing, not prose (Deepanjan 9-name sentence).
      if (summaryEnumerationItems(sent).length >= 8) continue
      const items = splitParenAwareCommas(sent.replace(/\.$/, ''))
      const at = items.findIndex((item) => wordsOf(item).length <= 5
        && parenBalance(item).stray === 0 && parenBalance(item).unclosed === 0
        && knownNames.some((kn) => hasPhrase(item, kn)))
      if (at < 0) continue
      const candSent = [...items.slice(0, at + 1), joined,
        ...items.slice(at + 1)].join(', ')
        + (/\.$/.test(sent) ? '.' : '')
      const cand = [...sentences.slice(0, i), candSent,
        ...sentences.slice(i + 1)].join(' ')
      if (wordsOf(cand).length <= SUMMARY_CRITIC_THRESHOLDS.maxWords
        && garbleOk(cand)) return cand
    }
    return ''
  }
  // Swap a non-must-cover list item for a missing must-cover name
  // when the cap is full (word-neutral where possible). A must
  // name is never swapped out, so coverage cannot regress.
  const swapListName = (baseText, name, protectedNames) => {
    const sentences = baseText.split(/(?<=[.!?])\s+/).filter(Boolean)
    for (let i = 0; i < sentences.length; i++) {
      const sent = sentences[i].replace(/[.]$/, '')
      const list = sent.match(LIST_SENTENCE_RE)
      if (!list) {
        // Prose enumeration swap: replace a non-protected name item
        // ("..., R, Power BI...") with the missing must-cover name,
        // item count unchanged, tail clause preserved.
        if (summaryEnumerationItems(sent).length < 5) continue
        const items = splitParenAwareCommas(sent)
        const dropAt = items.map((item, j) => [item, j]).reverse()
          .find(([item]) => {
            const t = item.replace(/^and\s+/i, '').trim()
            return wordsOf(t).length <= 3
              && /^[A-Z]/.test(t)
              && !protectedNames.some((pn) =>
                pn.toLowerCase() === t.toLowerCase())
              && !/\b(?:to|for|by|with|that|which)\b/i.test(t)
          })?.[1]
        if (dropAt === undefined) continue
        const hadAnd = /^and\s+/i.test(items[dropAt])
        items[dropAt] = `${hadAnd ? 'and ' : ''}${name}`
        const cand = [...sentences.slice(0, i),
          `${items.join(', ')}.`, ...sentences.slice(i + 1)].join(' ')
        if (wordsOf(cand).length <= SUMMARY_CRITIC_THRESHOLDS.maxWords
          && measureSummaryGarble(cand).garbleCount
            <= measureSummaryGarble(baseText).garbleCount) return cand
        continue
      }
      const prefix = sent.slice(0, sent.length - list[1].length).trim()
      const items = splitListItems(list[1])
        .map((x) => x.replace(/^and\s+/i, ''))
      const dropAt = items.map((item, j) => [item, j]).reverse()
        .find(([item]) => !protectedNames.some((pn) =>
          pn.toLowerCase() === item.toLowerCase())
          && wordsOf(item).length >= wordsOf(name).length - 1)?.[1]
      if (dropAt === undefined) continue
      items[dropAt] = name
      const candSent = `${prefix} ${items.length <= 2 ? items.join(' and ')
        : `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`}.`
      const cand = [...sentences.slice(0, i), candSent,
        ...sentences.slice(i + 1)].join(' ')
      if (wordsOf(cand).length <= SUMMARY_CRITIC_THRESHOLDS.maxWords
        && measureSummaryGarble(cand).garbleCount
          <= measureSummaryGarble(baseText).garbleCount) return cand
    }
    return ''
  }
  // Breadth clause (28 Dec verify5): ONE grammatical present-tense
  // sentence carrying the missing must-cover facts (up to 7 names),
  // instead of the old 2-skill "Daily work also spans" append that
  // left Docker/Kubernetes/Angular/MERN/WCAG out. Docker+Kubernetes
  // join as the candidate's own compound. Present "spans" also
  // anchors current-work tense.
  const breadthClauseOf = (names, baseText = text) => {
    const list = [...names]
    const di = list.indexOf('Docker'); const ki = list.indexOf('Kubernetes')
    if (di >= 0 && ki >= 0) {
      list.splice(Math.max(di, ki), 1)
      list[Math.min(di, ki)] = 'Docker/Kubernetes'
    }
    const joined = list.length <= 2 ? list.join(' and ')
      : `${list.slice(0, -1).join(', ')}, and ${list[list.length - 1]}`
    // Verify9 shipped two "work spans" sentences back to back.
    // Vary the breadth verb deterministically from what is already
    // in the text; all forms are present-tense anchors.
    if (/\bwork spans\b/i.test(baseText)) return `Experience also covers ${joined}`
    if (/\bexperience spans\b/i.test(baseText)) return `Broader work covers ${joined}`
    return `Broader work spans ${joined}`
  }
  const appendClause = (clause, why) => {
    if (!clause) return false
    const cand = text.trim()
      ? `${text.replace(/[.\s]+$/, '')}. ${clause.replace(/[.\s]+$/, '')}.`
      : `${clause.replace(/[.\s]+$/, '')}.`
    if (wordsOf(cand).length > SUMMARY_CRITIC_THRESHOLDS.maxWords) return false
    text = cand; actions.push(why); return true
  }
  // Top-fact coverage: only from original-bullet facts. A top metric
  // integrates as a gerund clause inside the last existing sentence
  // (verify6: never a standalone tacked-on metric sentence); if it
  // cannot integrate safely it is omitted and reported missing
  // below. Breadth skills keep their one present-tense sentence.
  // Order: a failing metric slot first; otherwise breadth first.
  let m = measure(text)
  let factMeasure = factMeasureOf(text)
  const appendTopMetric = () => {
    m = measure(text); factMeasure = factMeasureOf(text)
    const topMissing = factMeasure.missingTopMetrics
      .filter((n) => !text.includes(n))
    const topMetricMissing = factMeasure.topMetrics.length
      && topMissing.includes(factMeasure.topMetrics[0])
    if (!topMissing.length || !(m.errorIssues.some((i) => i.slot === 'metric')
      || m.words < SUMMARY_CRITIC_THRESHOLDS.minWords || topMetricMissing)) return
    for (const metric of topMissing) {
      const src = facts.find((t) => t.includes(metric))
      // Short metric subclause only: a whole-bullet fragment folds
      // in as a gerund chain with mixed coordinated verbs.
      const frag = src ? metricFragmentOf(src, metric,
        { maxWords: Math.min(12,
          SUMMARY_CRITIC_THRESHOLDS.maxWords - m.words) }) : ''
      if (!frag || !isGrammaticalMetricClause(frag, metric)) continue
      if (text.toLowerCase().includes(frag.toLowerCase().slice(0, 24))) continue
      // Integrated clause only. Empty summary (rebuild-from-facts
      // seed) has no sentence to integrate into: the fragment may
      // seed it, and later breadth/tense finishing applies.
      const integrated = text.trim()
        ? integrateMetricClause(text, frag) : ''
      if (integrated) {
        text = integrated
        actions.push(`summary-top-metric-integrated:${metric}`)
        break
      }
      if (!text.trim()
        && appendClause(frag, `summary-top-metric-seed:${metric}`)) break
    }
  }
  const appendTopSkills = () => {
    m = measure(text); factMeasure = factMeasureOf(text)
    // Union of both measures: a name declared in the candidate's
    // summary and proven in a shipped (rewritten) bullet is a top
    // fact even when the original bullet phrasing hid it
    // (Requirements Gathering / Recurring Reporting, five-resume
    // verify) — factMeasure alone left that error unrepaired.
    // Backed = fact bullet, candidate summary, or shipped bullet;
    // never a wall-only name.
    const shippedTexts = bulletTextList(bullets)
    const backedName = (name) => facts.some((t) => hasPhrase(t, name))
      || hasPhrase(s75(originalSummary), name)
      || shippedTexts.some((t) => hasPhrase(t, name))
    const missingMust = [...new Set([
      ...(factMeasure.missingMustCoverSkills || []),
      ...(m.missingMustCoverSkills || [])])]
      .filter((name) => backedName(name) && !hasPhrase(text, name))
    if (missingMust.length) {
      const protectedNames = [...new Set([
        ...(factMeasure.mustCoverSkills || []),
        ...(m.mustCoverSkills || [])])]
      const remaining = []
      for (const name of missingMust.slice(0, 8)) {
        const inserted = insertNamesIntoEnumeration(text, [name], protectedNames)
        if (inserted) { text = inserted
          actions.push(`summary-must-cover-inserted:${name}`); continue }
        const swapped = swapListName(text, name, protectedNames)
        if (swapped) { text = swapped
          actions.push(`summary-must-cover-swapped-in:${name}`); continue }
        remaining.push(name)
      }
      if (remaining.length) {
        const picked = remaining.slice(0, 7)
        if (!appendClause(breadthClauseOf(picked),
          `summary-breadth-append:${picked.join(',')}`)) {
          // Clause overflowed: insert name by name while room lasts.
          for (const name of picked) {
            const inserted = insertNamesIntoEnumeration(text, [name], protectedNames)
            if (inserted) { text = inserted
              actions.push(`summary-must-cover-inserted:${name}`) }
          }
        }
      }
      return
    }
    const missingSkills = factMeasure.missingTopSkills
    if (!missingSkills.length || !(m.errorIssues.some((i) => i.slot === 'skills')
      || m.words < SUMMARY_CRITIC_THRESHOLDS.minWords)) return
    const picked = missingSkills.slice(0, 3)
    appendClause(breadthClauseOf(picked),
      `summary-top-skills-append:${picked.join(',')}`)
  }
  if (m.errorIssues.some((i) => i.slot === 'metric')) {
    appendTopMetric(); appendTopSkills()
  } else {
    appendTopSkills(); appendTopMetric()
  }
  // Tense gate enforcement (28 Dec verify5): dictionary-normalize
  // mixed / no-present main verbs on the exact text that would ship.
  const tenseFix = normalizeSummaryTense(text)
  if (tenseFix.actions.length) { text = tenseFix.text
    actions.push(...tenseFix.actions) }
  // Appends can push a sentence into run-on / enumeration garble;
  // repair that exact text before the rebuild competition judges
  // it, so a repairable writer summary is not discarded for a
  // fault code itself just created.
  {
    const garbleAgain = repairSummaryGarble(text)
    if (garbleAgain.actions.length && garbleAgain.text) {
      text = garbleAgain.text
      actions.push(...garbleAgain.actions)
      const tenseAgain = normalizeSummaryTense(text)
      if (tenseAgain.actions.length) { text = tenseAgain.text
        actions.push(...tenseAgain.actions) }
    }
  }
  m = measure(text)
  // Fallback overview from real fragments when still thin, competing
  // with an original-facts rebuild; keep whichever measures better
  // (first-person-free first, then error slots, coverage, word fit).
  if (m.errorIssues.length && facts.length) {
    factMeasure = factMeasureOf(text)
    const frags = factMeasure.topMetrics
      .map((n) => { const src = facts.find((t) => t.includes(n))
        return src ? metricFragmentOf(src, n) : '' })
      .filter((f) => f && isGrammaticalMetricClause(f))
    const roleLine = s75(targetRole).trim()
    const skillNames = [...new Set([...(factMeasure.mustCoverSkills || []),
      ...factMeasure.topSkills])]
    const skillLine = skillNames.slice(0, 5).join(', ')
    // Years phrase copied from the candidate's own summary only
    // ("with 6+ years of experience in banking and healthcare" —
    // verify9 fallback dropped years/domains entirely).
    // "with 6 years of experience across payer..." / "with 5+
    // years configuring..." missed the old in-domain regex and
    // years dropped; the copied token alone is the safe phrase.
    const declaredYears = declaredYearsOf(originalSummary)
    const roleHead = roleLine && declaredYears
      ? `${roleLine} with ${declaredYears} years of experience` : roleLine
    const parts = []
    if (roleHead && frags[0]) parts.push(`${roleHead} who ${frags[0][0].toLowerCase()}${frags[0].slice(1)}`)
    else if (frags[0]) parts.push(frags[0])
    else if (roleHead) parts.push(roleHead)
    // No gratuitous "across {domain} delivery": verify9 bullets
    // already sat at the resume-wide across cap (6) and the
    // summary pushed it to 8; domainWords[0] was the role title,
    // so the phrase read as nonsense too.
    const domainWord = s75(domainWords[0]).trim()
    const domainTail = domainWord && wordsOf(domainWord).length <= 3
      && domainWord.toLowerCase() !== roleLine.toLowerCase()
      ? ` in ${domainWord}` : ''
    if (skillLine) parts.push(`Core work spans ${skillLine}${domainTail}`)
    // Second metric integrates into the skill/role sentence as a
    // gerund clause (verify6), never a standalone tacked sentence.
    if (frags[1] && parts.length) {
      const clause = metricGerundClause(frags[1])
      if (clause) parts[parts.length - 1] =
        `${parts[parts.length - 1].replace(/[.\s]+$/, '')}, ${clause}`
    } else if (frags[1]) parts.push(frags[1])
    // Fill to the word floor with whole real fact sentences not
    // already used (copied words only, labels stripped). Whole
    // sentences only — the old 18-word slice shipped truncated
    // fragments ("Achieved WCAG 2.1 AA compliance across.").
    for (const fact of [...facts].sort((a, b) => wordsOf(b).length - wordsOf(a).length)) {
      if (wordsOf(parts.join(' ')).length >= SUMMARY_CRITIC_THRESHOLDS.minWords) break
      const cleanFact = stripLabels(fact).replace(/[\s.]+$/, '')
      if (parts.join(' ').toLowerCase().includes(cleanFact.slice(0, 24).toLowerCase())) continue
      if (parts.some((part) => part.length > 12
        && cleanFact.toLowerCase().includes(part.toLowerCase()))) continue
      for (const sent of cleanFact.split(/(?<=[.!?])\s+/).filter(Boolean)) {
        const cand = sent.replace(/[\s.]+$/, '').trim()
        if (wordsOf(cand).length < 5) continue
        // Context/problem sentences are not candidate work
        // ("A Fortune 500 client had no consolidated view ...").
        if (LABEL_LEAK_RE.test(cand)
          || /^(?:a|an|the)\s+(?:[A-Za-z0-9+]+\s+){0,4}(?:client|company|team|organization|business)\b[^.]*\b(?:had|has|was|were|lacked|faced|needed)\b/i.test(cand)
          || /^(?:currently\s+)?(?:learning|seeking|aiming)\b/i.test(cand)) continue
        if (parts.join(' ').toLowerCase()
          .includes(cand.slice(0, 24).toLowerCase())) continue
        if (wordsOf(parts.join(' ')).length + wordsOf(cand).length
          <= SUMMARY_CRITIC_THRESHOLDS.maxWords) parts.push(cand)
        if (wordsOf(parts.join(' ')).length >= SUMMARY_CRITIC_THRESHOLDS.minWords) break
      }
    }
    let fallback = parts.map((part) => part ? part[0].toUpperCase() + part.slice(1) : part)
      .join('. ').replace(/\.\./g, '.')
    if (fallback && !/[.!?]$/.test(fallback)) fallback += '.'
    if (effectiveVoice === 'no-i') fallback = stripFirstPersonSummary(fallback).text
    const wordGap = (x) => x.words < SUMMARY_CRITIC_THRESHOLDS.minWords
      ? SUMMARY_CRITIC_THRESHOLDS.minWords - x.words
      : Math.max(0, x.words - SUMMARY_CRITIC_THRESHOLDS.maxWords)
    // Rank: first-person, then must-cover missing, then tense,
    // then error slots — a thin/tense-mixed writer summary loses
    // to a rebuild that covers the top facts cleanly (verify5).
    // Garble/invented-number outrank top-fact completeness: a
    // garbled or invented-metric summary must never beat clean
    // prose missing one top fact (six-resume verify shipped both
    // faults at 90-100% coverage). Then first-person, must-cover,
    // years, tense, error count.
    const rank = (t, x) => [x.garble ? x.garble.garbleCount : 0,
      numberFaults(t).length,
      effectiveVoice === 'no-i' ? firstPersonCount(t) : 0,
      (x.missingMustCoverSkills || []).length,
      x.yearsMissing ? 1 : 0,
      x.tense && !x.tense.ok ? 1 : 0,
      x.errorIssues.length,
      // Top-metric coverage breaks ties: a rebuild dropping the
      // 35% result must not beat the writer summary carrying it.
      -x.resultNumbers.length,
      (x.missingTopMetrics || []).length,
      (x.missingTopSkills || []).length,
      -x.coveragePct, wordGap(x)]
    const rankBetter = (a, b) => a.some((v, i) => v !== b[i]
      && a.slice(0, i).every((u, j) => u === b[j]) && v < b[i])
    // Finish a candidate the same way the writer text was finished:
    // breadth clause for missing must-cover facts (if it fits) and
    // tense normalization, so the rebuild is judged at its best.
    const finishCandidate = (cand) => {
      let t = cleanSummaryGarble(cand).text
      t = stripKhaaliPhrases(t).text
      t = integrateTackedMetricSentences(t).text
      if (effectiveVoice === 'no-i') t = stripFirstPersonSummary(t).text
      t = repairSummaryGarble(t).text || t
      const withYears = insertYears(t)
      if (withYears) t = withYears
      // Breadth clause carrying missing must-cover facts first,
      // then missing top skills, name by name while the cap has
      // room (verify9: all-or-nothing slice(0,7) either overflowed
      // and added nothing, or stopped at must-cover and left
      // Docker/WCAG-class top facts out).
      const cm0 = factMeasureOf(t)
      const wm0 = measure(t)
      const shippedTexts = bulletTextList(bullets)
      const backedName = (name) => facts.some((x) => hasPhrase(x, name))
        || hasPhrase(s75(originalSummary), name)
        || shippedTexts.some((x) => hasPhrase(x, name))
      const wantedMust = [...new Set([
        ...(cm0.missingMustCoverSkills || []),
        ...(wm0.missingMustCoverSkills || [])])]
        .filter((name) => backedName(name) && !hasPhrase(t, name))
      const wanted = [...new Set([...wantedMust,
        ...(wordsOf(t).length < 55 ? cm0.missingTopSkills : [])])]
      const knownNames = [...new Set([
        ...(cm0.mustCoverSkills || []), ...(wm0.mustCoverSkills || []),
        ...cm0.topSkills])]
      // Few missing names join an existing enumeration; a breadth
      // sentence is for many names, and only one such sentence.
      if (wantedMust.length && wantedMust.length <= 3) {
        for (const name of wantedMust) {
          const inserted = insertNamesIntoEnumeration(t, [name], knownNames)
          if (inserted) t = inserted
        }
      }
      const picked = []
      // Reserve room for the top-metric gerund clause when the
      // candidate has no metric yet, so breadth names do not fill
      // the cap and push the strongest metric out (verify9 replay:
      // 40% integrated only because 95% no longer fit).
      const breadthLimit = cm0.resultNumbers.length
        ? SUMMARY_CRITIC_THRESHOLDS.maxWords
        : SUMMARY_CRITIC_THRESHOLDS.maxWords - 8
      for (const name of wanted.filter((n) => !hasPhrase(t, n))) {
        // Breadth clause naming >8 skills reads as keyword
        // stuffing, not prose (verify9 replay fallback listed 14).
        if (picked.length >= 7) break
        const trial = [...picked, name]
        const clause = breadthClauseOf(trial, t)
        const withClause = `${t.replace(/[.\s]+$/, '')}. ${clause}.`
        if (wordsOf(withClause).length <= breadthLimit)
          picked.push(name)
      }
      if (picked.length)
        t = `${t.replace(/[.\s]+$/, '')}. ${breadthClauseOf(picked, t)}.`
      for (const name of wantedMust.filter((n) => !hasPhrase(t, n))) {
        const inserted = insertNamesIntoEnumeration(t, [name], knownNames)
          || swapListName(t, name, knownNames)
        if (inserted) t = inserted
      }
      // Top metric integrates as a gerund clause when the candidate
      // has none (rebuild-from-original shipped metric-less in the
      // verify9 replay and still won on must-cover alone).
      const cm1 = factMeasureOf(t)
      if (!cm1.resultNumbers.length && cm1.topMetrics.length) {
        for (const metric of cm1.topMetrics) {
          const src = facts.find((f) => f.includes(metric))
          const frag = src ? metricFragmentOf(src, metric,
            { maxWords: Math.min(12,
              SUMMARY_CRITIC_THRESHOLDS.maxWords - wordsOf(t).length) }) : ''
          const integrated = frag && isGrammaticalMetricClause(frag, metric)
            ? integrateMetricClause(t, frag) : ''
          if (integrated) { t = integrated; break }
        }
      }
      // Remaining must-cover names weave into the lead sentence's
      // years clause ("with 6 years of experience in SQL and cost
      // containment who flagged...") instead of a second list
      // sentence or a silent drop.
      {
        const cm2 = factMeasureOf(t)
        const wm2 = measure(t)
        const remainingMust = [...new Set([
          ...(cm2.missingMustCoverSkills || []),
          ...(wm2.missingMustCoverSkills || [])])]
          .filter((name) => backedName(name) && !hasPhrase(t, name))
          .slice(0, 3)
        if (remainingMust.length
          && /\byears of experience\b/i.test(t)) {
          const joined = remainingMust.length <= 2
            ? remainingMust.join(' and ')
            : `${remainingMust.slice(0, -1).join(', ')}, and ${remainingMust[remainingMust.length - 1]}`
          const cand = t.replace(/\b(years of experience)\b/i,
            `$1 in ${joined}`)
          if (wordsOf(cand).length <= SUMMARY_CRITIC_THRESHOLDS.maxWords
            && measureSummaryGarble(cand).garbleCount
              <= measureSummaryGarble(t).garbleCount) t = cand
        }
      }
      t = repairSummaryGarble(t).text || t
      const yearsFinal = insertYears(t)
      if (yearsFinal) t = yearsFinal
      t = normalizeSummaryTense(t).text
      // Finishing must never manufacture garble the raw candidate
      // did not have (breadth/insertion splices shipped that way).
      if (measureSummaryGarble(t).garbleCount
        > measureSummaryGarble(cand).garbleCount) {
        let minimal = repairSummaryGarble(
          stripKhaaliPhrases(cleanSummaryGarble(cand).text).text).text || cand
        if (effectiveVoice === 'no-i')
          minimal = stripFirstPersonSummary(minimal).text
        const y = insertYears(minimal)
        if (y) minimal = y
        return normalizeSummaryTense(minimal).text
      }
      return t
    }
    // Natural-prose candidate (five-resume verify): the candidate's
    // own summary sentences, selected by must-cover/metric value
    // with room reserved for one breadth sentence — coverage-
    // complete prose instead of the list-dump rebuild. Aspiration
    // and context sentences never enter; no invented fact/metric,
    // no first person (no-I strip per sentence), employer claims
    // stay exactly as the candidate wrote them (composite lines
    // are expanded by the final safety pass, never narrowed).
    const naturalCandidate = (() => {
      const must = [...new Set([
        ...(factMeasure.mustCoverSkills || []),
        ...(m.mustCoverSkills || [])])]
      const sentences = s75(originalSummary).replace(/\s+/g, ' ').trim()
        .split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter(Boolean)
        .map((sent, i) => {
          let x = cleanSummaryGarble(sent).text
          if (effectiveVoice === 'no-i') x = stripFirstPersonSummary(x).text
          x = stripKhaaliPhrases(x).text
          x = repairSummaryGarble(x).text || x
          const usable = x && wordsOf(x).length >= 5
            && (effectiveVoice !== 'no-i' || firstPersonCount(x) === 0)
            && khaaliHits(x).length === 0 && !LABEL_LEAK_RE.test(x)
            && !/^(?:currently\s+)?(?:learning|seeking|aiming)\b/i.test(x)
            && !/^(?:a|an|the)\s+(?:[A-Za-z0-9+]+\s+){0,4}(?:client|company|team|organization|business)\b[^.]*\b(?:had|has|was|were|lacked|faced|needed)\b/i.test(x)
          const score = must.filter((n) => hasPhrase(x, n)).length * 5
            + factMeasure.topSkills.filter((n) => hasPhrase(x, n)).length * 2
            + specificSignals(x).resultNumbers.length * 4
            + (i === 0 && summaryHasYears(x) ? 6 : 0)
            + (i === 0 ? 2 : 0)
          return { x, i, score, words: wordsOf(x).length, usable }
        }).filter((x) => x.usable)
      if (!sentences.length) return ''
      const picked = []
      let total = 0
      const take = (x) => { picked.push(x); total += x.words }
      const first = sentences[0]
      if (first && (summaryHasYears(first.x)
        || must.some((n) => hasPhrase(first.x, n))
        || wordsOf(targetRole).some((w) => w.length >= 4
          && hasPhrase(first.x, w)))) take(first)
      // Reserve room for breadth names + a metric clause.
      for (const x of [...sentences].sort((a, b) =>
        (b.score / Math.max(b.words, 1)) - (a.score / Math.max(a.words, 1))
        || a.i - b.i)) {
        if (picked.includes(x)) continue
        const covered = must.filter((n) =>
          picked.some((p) => hasPhrase(p.x, n)) || hasPhrase(x.x, n)).length
        const reserve = Math.max(0, must.length - covered) + 4
        if (total + x.words + reserve > SUMMARY_CRITIC_THRESHOLDS.maxWords
          && total >= SUMMARY_CRITIC_THRESHOLDS.minWords) continue
        if (total >= 54 && picked.length >= 2) break
        take(x)
      }
      // A metric sentence is mandatory when one exists.
      if (!picked.some((p) => specificSignals(p.x).resultNumbers.length)) {
        const metricSent = sentences.filter((x) => !picked.includes(x)
          && specificSignals(x.x).resultNumbers.length)
          .sort((a, b) => b.score - a.score)[0]
        if (metricSent) {
          while (total + metricSent.words
            > SUMMARY_CRITIC_THRESHOLDS.maxWords - 6 && picked.length > 1) {
            const drop = [...picked].reverse()
              .find((p) => p !== first)
            if (!drop) break
            picked.splice(picked.indexOf(drop), 1); total -= drop.words
          }
          if (total + metricSent.words <= SUMMARY_CRITIC_THRESHOLDS.maxWords)
            take(metricSent)
        }
      }
      let t = picked.sort((a, b) => a.i - b.i).map((x) => x.x).join(' ')
      // Fill to the floor with one grammatical candidate-work fact
      // sentence (verb opener, metric preferred), never context.
      if (wordsOf(t).length < SUMMARY_CRITIC_THRESHOLDS.minWords) {
        for (const fact of facts) {
          const cand = stripLabels(fact).replace(/[\s.]+$/, '')
          const firstWord = cand.split(/\s+/)[0]
            ?.replace(/[^A-Za-z'-]/g, '') || ''
          if (!['base', 'past', 'present3', 'either']
            .includes(verbFormOf(firstWord))) continue
          if (LABEL_LEAK_RE.test(cand) || firstPersonCount(cand)) continue
          if (t.toLowerCase().includes(cand.slice(0, 24).toLowerCase())) continue
          const sentence = cand.split(/(?<=[.!?])\s+/)[0]
          if (wordsOf(t).length + wordsOf(sentence).length
            <= SUMMARY_CRITIC_THRESHOLDS.maxWords) {
            t = `${t.replace(/[.\s]+$/, '')}. ${sentence}.`; break
          }
        }
      }
      return wordsOf(t).length >= 20 ? t : ''
    })()
    // Writer-text candidate with its lowest-value sentence swapped
    // for the breadth clause (verify9: writer summary was rich but
    // 72 words after the composite-employer expansion, so the
    // breadth append overflowed and the thin fallback won). A
    // sentence is droppable only when it carries no result metric
    // and no must-cover skill; the swap competes on rank, it does
    // not automatically ship.
    const writerSwap = (() => {
      const sentences = text.split(/(?<=[.!?])\s+/).filter(Boolean)
      if (sentences.length < 3) return ''
      const must = factMeasure.mustCoverSkills || []
      const droppable = sentences.map((s, i) => ({ s, i }))
        .filter(({ s, i }) => i > 0
          && !specificSignals(s).resultNumbers.length
          && !must.some((sk) => hasPhrase(s, sk)))
        .sort((a, b) => wordsOf(b.s).length - wordsOf(a.s).length)[0]
      if (!droppable) return ''
      return sentences.filter((_, i) => i !== droppable.i).join(' ')
    })()
    const candidates = [
      { raw: naturalCandidate, kind: 'natural' },
      { raw: fallback, kind: 'fallback' },
      { raw: rebuild(), kind: 'rebuild' },
      { raw: writerSwap, kind: 'writer-swap' },
    ].filter((c) => c.raw)
      .map((cand) => ({ ...cand, text: finishCandidate(cand.raw) }))
    // Best candidate only, one action: sequential application
    // logged fallback-built even when writer-swap finally shipped.
    let best = null
    for (const cand of candidates) {
      const cm = measure(cand.text)
      const candRank = rank(cand.text, cm)
      if (rankBetter(candRank, best ? best.rank : rank(text, m)))
        best = { ...cand, cm, rank: candRank }
    }
    if (best) {
      text = best.text; m = best.cm
      actions.push(best.kind === 'natural'
        ? 'summary-natural-prose-from-original-facts'
        : best.kind === 'fallback'
        ? 'summary-fallback-built-from-bullet-facts'
        : best.kind === 'writer-swap'
          ? 'summary-writer-sentence-swapped-for-breadth'
          : 'summary-rebuilt-from-original-facts:thin-summary')
    }
  }
  // Lane B final safety for a forced rebuild: what ships is the
  // rebuild, so it must be garble-free, suggested-metric-free,
  // first-person-free (no-I) and inside the word cap — dropping a
  // carrying sentence beats shipping the fault. Only when nothing
  // safe remains does the original come back, flagged below.
  if (forcedRebuild && text) {
    const safety = cleanSummaryGarble(text)
    if (safety.actions.length) { text = safety.text; actions.push(...safety.actions) }
    const dropSentences = (bad, minKeep, why) => {
      const kept = text.split(/(?<=[.!?])\s+/).filter((s) => !bad(s)).join(' ')
      if (kept !== text && wordsOf(kept).length >= minKeep) {
        text = kept; actions.push(why)
      }
    }
    if (facts.length && nonFactMetrics(text).length)
      dropSentences((s) => nonFactMetrics(s).length > 0, 12,
        'summary-rebuild-suggested-metric-sentence-dropped')
    if (effectiveVoice === 'no-i' && firstPersonCount(text))
      dropSentences((s) => firstPersonCount(s) > 0, 15,
        'summary-rebuild-first-person-sentence-dropped')
    const tenseSafety = normalizeSummaryTense(text)
    if (tenseSafety.actions.length) { text = tenseSafety.text
      actions.push(...tenseSafety.actions) }
    const capped = capSummaryWords(text)
    if (capped !== text) { text = capped; actions.push('summary-rebuild-word-cap-trim') }
    m = measure(text)
  }
  if (forcedRebuild && !text && s75(originalSummary).trim()) {
    text = cleanSummaryGarble(originalSummary).text
    rebuildImpossible = true
    m = measure(text)
  }
  // Final khaali/tacked safety on the exact shipped text (verify6):
  // fallback/breadth/rebuild paths must not reintroduce either.
  if (text) {
    const khaaliFinal = stripKhaaliPhrases(text)
    if (khaaliFinal.changed) { text = khaaliFinal.text
      actions.push(...khaaliFinal.fixes.map((f) => `summary-${f}`)) }
    const tackedFinal = integrateTackedMetricSentences(text)
    if (tackedFinal.actions.length) { text = tackedFinal.text
      actions.push(...tackedFinal.actions) }
    const tenseFinal = normalizeSummaryTense(text)
    if (tenseFinal.actions.length) { text = tenseFinal.text
      actions.push(...tenseFinal.actions) }
    const compositeFinal = expandCompositeEmployerClaim(text, compositeCompanies)
    if (compositeFinal.changed) { text = compositeFinal.text
      actions.push(...compositeFinal.fixes) }
    const garbleFinal = repairSummaryGarble(text)
    if (garbleFinal.actions.length) { text = garbleFinal.text
      actions.push(...garbleFinal.actions) }
    const acrossFinal = capSummaryAcross(text,
      (Array.isArray(bullets) && bullets.length) ? bullets : facts)
    if (acrossFinal.changed) { text = acrossFinal.text
      actions.push(...acrossFinal.actions) }
    // Final every-number safety on the exact shipped text: a
    // fallback/breadth path must not reintroduce an invented
    // number. Dropping the carrying sentence beats shipping it;
    // what cannot be dropped cleanly stays an error below.
    if (numberFaults(text).length) {
      const kept = text.split(/(?<=[.!?])\s+/)
        .filter((s) => !numberFaults(s).length).join(' ')
      if (kept && kept !== text && wordsOf(kept).length >= 15) {
        actions.push(`summary-invented-number-sentence-dropped:${numberFaults(text).join(',')}`)
        text = kept
      }
    }
    m = measure(text)
  }
  const finalFactMeasure = factMeasureOf(text)
  const missingTopFacts = {
    metrics: finalFactMeasure.missingTopMetrics.filter((n) => !text.includes(n)),
    skills: finalFactMeasure.missingTopSkills,
    mustCoverSkills: finalFactMeasure.missingMustCoverSkills || [],
  }
  const remainingIssues = [...m.errorIssues]
  if (effectiveVoice === 'no-i' && firstPersonCount(text)) {
    remainingIssues.push({ type: 'summary_voice_mismatch',
      slot: 'voice', severity: 'error',
      detail: `first-person ${firstPersonCount(text)} times remains after deterministic strip/rebuild (unsafe to guess)`,
      fix: 'Remove "I/my/me" by hand; keep numbers/tools.' })
  }
  if (facts.length && nonFactMetrics(text).length) {
    remainingIssues.push({ type: 'summary_suggested_metric',
      slot: 'metric', severity: 'error',
      detail: `summary metric(s) ${nonFactMetrics(text).join(', ')} are in neither the original bullets nor the original summary (suggested metrics never go in the summary)`,
      fix: 'Remove the suggested metric from the summary; keep only candidate-proven numbers.' })
  }
  if (badNumbers(text).length) {
    remainingIssues.push({ type: 'summary_invented_number',
      slot: 'metric', severity: 'error',
      detail: `summary number(s) ${badNumbers(text).join(', ')} trace to neither an original bullet/summary number nor a declared number shipped in a bullet`,
      fix: 'Remove the invented number from the summary, or declare it on the shipped bullet it came from with prep basis.' })
  }
  // Review remainder only for non-must-cover top facts; must-cover
  // missing is already an error slot in remainingIssues (top_facts).
  const reviewSkills = missingTopFacts.skills
    .filter((s) => !missingTopFacts.mustCoverSkills.includes(s))
  if (missingTopFacts.metrics.length || reviewSkills.length) {
    remainingIssues.push({ type: 'summary_top_fact_missing',
      slot: 'coverage', severity: 'review',
      detail: `top facts not covered in the summary and honestly reported missing: ${[
        ...missingTopFacts.metrics.map((n) => `metric ${n}`),
        ...reviewSkills.map((s) => `skill ${s}`)].join(', ')}`,
      fix: 'Cover the named top fact(s) in the summary if room allows a full grammatical sentence; never append a fragment.' })
  }
  // Source + admin flag (lane B): original-as-is ships ONLY when a
  // rebuild was impossible (no usable original sentence and no
  // bullet facts) or nothing safe remained — and then it is flagged
  // for admin, never silent. A rebuild that reproduces a clean,
  // in-cap, coverage-passing original is not a fault.
  const originalShipped = forcedRebuild && Boolean(text)
    && normSummaryText(text) === normSummaryText(originalSummary)
  const originalFaulty = originalShipped && (rebuildImpossible
    || (effectiveVoice === 'no-i' && firstPersonCount(text) > 0)
    || khaaliHits(text).length > 0 || m.errorIssues.length > 0)
  const adminFlags = []
  // rebuildImpossible stays flagged even if a later I-strip changed
  // the original's wording, unless the result now passes every
  // gate (then the deterministic transform genuinely succeeded).
  const impossibleStillFaulty = rebuildImpossible && Boolean(text)
    && (m.errorIssues.length > 0 || khaaliHits(text).length > 0
      || (effectiveVoice === 'no-i' && firstPersonCount(text) > 0))
  if (forcedRebuild && (!text || originalFaulty || impossibleStillFaulty)) {
    adminFlags.push({ bulletId: null,
      kind: 'summary_rebuild_impossible_original_shipped', severity: 'review',
      action: text
        ? 'Summary rewrite failed / needs_rewrite and no deterministic rebuild could be built from the original summary or bullet facts, so the original summary (at most first-person-stripped) ships. Admin: rewrite the summary by hand before sending.'
        : 'Summary rewrite failed / needs_rewrite and no deterministic rebuild could be built (no original summary, no bullet facts), so no summary ships. Admin: write the summary by hand before sending.' })
    remainingIssues.push({ type: 'summary_original_shipped',
      slot: 'rebuild', severity: 'error',
      detail: 'deterministic summary rebuild impossible; original/empty summary ships with admin flag',
      fix: 'Rewrite the summary by hand from the candidate facts before sending.' })
  }
  // Coverage/tense gate still failing on the shipped text (verify5):
  // never silent — admin flag names the missing top facts / tense.
  const gateFailed = remainingIssues.filter((i) =>
    i.severity === 'error' && ['top_facts', 'tense', 'garble', 'years'].includes(i.slot))
  if (gateFailed.length && text) {
    adminFlags.push({ bulletId: null,
      kind: 'summary_coverage_tense_gate_failed', severity: 'review',
      action: `Shipped summary still fails the coverage/tense gate after deterministic repair and rebuild competition: ${gateFailed.map((i) => i.detail).join('; ')} Admin: fix the summary by hand before sending.` })
  }
  if (text && khaaliHits(text).length) {
    adminFlags.push({ bulletId: null,
      kind: 'summary_khaali_phrase_remaining', severity: 'review',
      action: `Shipped summary still carries empty phrase(s) ${khaaliHits(text).join(', ')} after deterministic dictionary repair. Admin: replace with the actual work/number before sending.` })
  }
  const rebuiltInternally = actions.some((a) =>
    a.startsWith('summary-rebuilt-from-original-facts')
    || a.startsWith('summary-fallback-built-from-bullet-facts')
    || a.startsWith('summary-natural-prose-from-original-facts')
    || a.startsWith('summary-rebuild-'))
  const source = forcedRebuild
    ? (adminFlags.length ? 'original-admin-flag' : 'deterministic-rebuild')
    : rebuiltInternally ? 'deterministic-rebuild'
    : (text !== s75(summary).replace(/\s+/g, ' ').trim()
      ? 'deterministic-repair' : 'rewrite')
  return { summary: text, changed: text !== s75(summary).replace(/\s+/g, ' ').trim(),
    actions, before, after: m, remainingIssues, missingTopFacts,
    source, forcedRebuild, rebuildUsed: source === 'deterministic-rebuild',
    originalShipped: Boolean(originalFaulty), adminFlags }
}

// ---- Ship decision (28 Dec lane B) ----------------------------------
// One entry point for "what summary ships": a good distinct rewrite
// ships untouched; a failed / needs_rewrite / unrewritten summary
// ships the deterministic rebuild; the original ships only when a
// rebuild is impossible, with an admin flag. Note: reportGeneration
// hardcodes status 'needs_rewrite' even when a fresh rewrittenSummary
// exists, so needs_rewrite alone does not discard a distinct rewrite
// that passes the coverage/voice/garble/suggested-metric gates — it
// forces the rebuild when the candidate is the original, empty, or
// gate-failing. An explicit rewrite failure always rebuilds.
export function buildDeterministicSummaryRebuild({
  originalSummary = '', bullets = [], factBullets = null, skills = [],
  targetRole = '', domainWords = [], voice = null, companies = [],
} = {}) {
  // summary === originalSummary (or empty) is the forced-rebuild
  // trigger inside repairSummaryCoverage.
  return repairSummaryCoverage({
    summary: s75(originalSummary), bullets, factBullets, skills,
    targetRole, domainWords, voice: voice || 'no-i', originalSummary,
    companies })
}

export function resolveSummaryShip({
  summary = null, rewrittenSummary = null, originalSummary = '',
  status = '', verdict = '', rewriteFailed = false, degraded = false,
  rewriteError = null, bullets = [], factBullets = null, skills = [],
  targetRole = '', domainWords = [], voice = null, companies = [],
} = {}) {
  const candidate = s75(summary ?? rewrittenSummary ?? '')
  const gateVerdict = s75(status || verdict).toLowerCase()
  const failed = Boolean(rewriteFailed || degraded || rewriteError)
    || /writer_degraded|rewrite_failed|failed|degraded|rejected/.test(gateVerdict)
  const needsRewrite = /needs_rewrite|missing/.test(gateVerdict)
  const unrewritten = !candidate.trim()
    || (s75(originalSummary).trim()
      && normSummaryText(candidate) === normSummaryText(originalSummary))
  const rebuildArgs = { originalSummary, bullets, factBullets, skills,
    targetRole, domainWords, voice, companies }
  if (failed || unrewritten) {
    const rebuilt = buildDeterministicSummaryRebuild(rebuildArgs)
    return { ...rebuilt, verdict: gateVerdict || null,
      decision: failed ? 'rewrite-failed-rebuild-ships'
        : 'unrewritten-rebuild-ships' }
  }
  const effectiveVoice = voice || 'no-i'
  const facts = bulletTextList(factBullets || bullets)
  const factNumbers = new Set(specificSignals(
    `${facts.join('\n')}\n${s75(originalSummary)}`).resultNumbers
    .map((n) => n.replace(/[\s,]/g, '').toLowerCase()))
  const suggested = facts.length
    ? specificSignals(candidate).resultNumbers
      .filter((n) => !factNumbers.has(n.replace(/[\s,]/g, '').toLowerCase()))
    : []
  const measure = measureSummaryCoverage({ summary: candidate, bullets,
    skills, targetRole, domainWords, originalSummary })
  const candidateSafe = measure.errorIssues.length === 0
    && !(effectiveVoice === 'no-i' && firstPersonCount(candidate))
    && cleanSummaryGarble(candidate).actions.length === 0
    && suggested.length === 0
    // Verify7: a narrowed composite employer ("at Bank of America"
    // for "Collabera / Bank of America") is not safe to ship as-is.
    && !expandCompositeEmployerClaim(candidate,
      companiesOf([...(Array.isArray(bullets) ? bullets : []),
        ...(Array.isArray(factBullets) ? factBullets : [])], companies)).changed
    // A summary pushing resume-wide "across" past the cap is not
    // safe to ship untouched either (verify9: bullets 6 + summary 2).
    && !capSummaryAcross(candidate,
      (Array.isArray(bullets) && bullets.length) ? bullets : facts).changed
  if (candidateSafe) {
    return { summary: candidate, changed: false, actions: [],
      source: 'rewrite', forcedRebuild: false, rebuildUsed: false,
      originalShipped: false, adminFlags: [], remainingIssues: [],
      missingTopFacts: { metrics: measure.missingTopMetrics,
        skills: measure.missingTopSkills,
        mustCoverSkills: measure.missingMustCoverSkills || [] },
      before: measure, after: measure, verdict: gateVerdict || null,
      decision: needsRewrite
        ? 'needs-rewrite-verdict-but-distinct-rewrite-passes-untouched'
        : 'good-rewrite-untouched' }
  }
  const repaired = repairSummaryCoverage({ summary: candidate, bullets,
    factBullets, skills, targetRole, domainWords,
    voice: effectiveVoice, originalSummary, companies })
  const repairedSafe = repaired.summary
    && repaired.remainingIssues.every((i) => i.severity !== 'error')
    && !(effectiveVoice === 'no-i' && firstPersonCount(repaired.summary))
    && wordsOf(repaired.summary).length <= SUMMARY_CRITIC_THRESHOLDS.maxWords
  if (repairedSafe) {
    return { ...repaired, verdict: gateVerdict || null,
      decision: 'rewrite-repaired-deterministically' }
  }
  // Rewrite failed the gate even after deterministic repair: the
  // rebuild from original facts is what ships — unless it measures
  // strictly worse than the repaired rewrite (e.g. a 37-word
  // otherwise-clean rewrite vs a 30-word rebuild), where shipping
  // the rebuild would downgrade quality; ties go to the rebuild.
  const rebuilt = buildDeterministicSummaryRebuild(rebuildArgs)
  if (rebuilt.source === 'deterministic-rebuild') {
    const rankOf = (r) => [
      r.after.garble ? r.after.garble.garbleCount : 0,
      summaryNumberAudit({ summary: r.summary, bullets, factBullets,
        originalSummary }).bad.length,
      effectiveVoice === 'no-i' ? firstPersonCount(r.summary) : 0,
      (r.after.missingMustCoverSkills || []).length,
      r.after.yearsMissing ? 1 : 0,
      r.after.tense && !r.after.tense.ok ? 1 : 0,
      r.remainingIssues.filter((i) => i.severity === 'error').length,
      -r.after.coveragePct,
      r.after.words < SUMMARY_CRITIC_THRESHOLDS.minWords
        ? SUMMARY_CRITIC_THRESHOLDS.minWords - r.after.words
        : Math.max(0, r.after.words - SUMMARY_CRITIC_THRESHOLDS.maxWords)]
    const [rb, rp] = [rankOf(rebuilt), rankOf(repaired)]
    const rebuildNoWorse = rb.every((v, i) => v <= rp[i]
      || rb.slice(0, i).some((u, j) => u < rp[j]))
    if (rebuildNoWorse) {
      return { ...rebuilt, verdict: gateVerdict || null,
        decision: 'rewrite-gate-failed-rebuild-ships' }
    }
    return { ...repaired, verdict: gateVerdict || null,
      decision: 'rewrite-gate-failed-rebuild-worse-repaired-ships',
      adminFlags: [...(repaired.adminFlags || []), { bulletId: null,
        kind: 'summary_rewrite_gate_failed', severity: 'review',
        action: 'Summary rewrite still fails the summary gate after deterministic repair, and the rebuild from original facts measured worse, so the repaired rewrite ships. Admin: check the summary by hand before sending.' }] }
  }
  if (repaired.summary
    && !(effectiveVoice === 'no-i' && firstPersonCount(repaired.summary))
    && cleanSummaryGarble(repaired.summary).actions.length === 0) {
    return { ...repaired, verdict: gateVerdict || null,
      decision: 'rebuild-impossible-repaired-rewrite-ships',
      adminFlags: [...(repaired.adminFlags || []), { bulletId: null,
        kind: 'summary_rebuild_impossible_original_shipped',
        severity: 'review',
        action: 'Summary rewrite failed the gate and no deterministic rebuild could be built from original facts; the deterministically repaired rewrite ships instead of the original. Admin: check the summary by hand before sending.' }] }
  }
  return { ...rebuilt, verdict: gateVerdict || null,
    decision: 'rebuild-impossible-original-ships-flagged' }
}

// ---- Shipped summary: single source (28 Dec, verify4 ambiguity) -----
// summaryOptimization used to carry status='needs_rewrite',
// currentSummary=original and rewrittenSummary=<different text> at
// once, so candidate/admin/PDF could each pick a different version.
// stampShippedSummary is now the ONE place that decides what ships:
//   shippedSummary        exact text every consumer must use
//   shippedSummarySource  writer_rewrite | deterministic_rebuild |
//                         original_fallback
//   status                rewritten | rebuilt | needs_rewrite |
//                         missing — describes the SHIPPED version;
//                         needs_rewrite ONLY when the original ships
//                         as fallback (flagged for admin).
// Backward compat: rewrittenSummary/summarySource mirror the shipped
// text/source, currentSummary/originalSummary stay the candidate's
// original, and the original's audit verdict moves to
// originalSummaryStatus (missing|needs_rewrite|strong) so scoring of
// the ORIGINAL resume does not change when a rewrite ships.
const NO_SUMMARY_RE = /no professional summary|not provided/i
const realSummaryText = (v) => {
  const t = s75(v).trim()
  return t && !NO_SUMMARY_RE.test(t) ? t : ''
}
export function shippedSummarySourceOf(rawSource, shippedText = '', originalSummary = '') {
  const raw = s75(rawSource).toLowerCase()
  const shipped = realSummaryText(shippedText)
  const original = realSummaryText(originalSummary)
  if (!shipped) return 'original_fallback'
  const sameAsOriginal = original
    && normSummaryText(shipped) === normSummaryText(original)
  if (/deterministic[-_ ]rebuild|rebuilt/.test(raw)) return 'deterministic_rebuild'
  // Distinct-from-original text cannot be an original fallback, even
  // if a stale summarySource from an earlier stamp says so.
  if (sameAsOriginal) return 'original_fallback'
  return 'writer_rewrite' // rewrite / deterministic-repair / unknown distinct text
}
export function stampShippedSummary(sOptIn, opts = {}) {
  const sOpt = (sOptIn && typeof sOptIn === 'object' && !Array.isArray(sOptIn))
    ? sOptIn : {}
  const ship = (opts.ship && typeof opts.ship === 'object') ? opts.ship : null
  const original = realSummaryText(opts.originalSummary)
    || realSummaryText(sOpt.originalSummary)
    || realSummaryText(sOpt.currentSummary)
  // An explicitly supplied shipped/rewritten text is authoritative
  // even when empty (fresh writer returned nothing): never fall
  // through to a stale shippedSummary from an earlier lane.
  const explicit = [opts.shippedSummary, ship?.summary, opts.rewrittenSummary]
    .find((v) => typeof v === 'string')
  const candidate = explicit !== undefined ? explicit.trim()
    : ([sOpt.shippedSummary, sOpt.rewrittenSummary]
      .map((v) => s75(v).trim()).find(Boolean) || '')
  const shippedSummary = candidate || original
  const shippedSummarySource = shippedSummarySourceOf(
    opts.shippedSummarySource ?? ship?.source ?? opts.summarySource
      ?? sOpt.shippedSummarySource ?? sOpt.summarySource,
    shippedSummary, original)
  const priorAudit = ['missing', 'needs_rewrite', 'strong'].includes(sOpt.originalSummaryStatus)
    ? sOpt.originalSummaryStatus
    : (['missing', 'needs_rewrite', 'strong'].includes(sOpt.status) ? sOpt.status : null)
  sOpt.originalSummaryStatus = priorAudit || (original ? 'needs_rewrite' : 'missing')
  if (original) {
    if (!realSummaryText(sOpt.originalSummary)) sOpt.originalSummary = original
    if (!realSummaryText(sOpt.currentSummary)) sOpt.currentSummary = original
  }
  sOpt.shippedSummary = shippedSummary
  sOpt.shippedSummarySource = shippedSummarySource
  sOpt.rewrittenSummary = shippedSummary
  sOpt.summarySource = shippedSummarySource
  sOpt.status = shippedSummarySource === 'writer_rewrite' ? 'rewritten'
    : shippedSummarySource === 'deterministic_rebuild' ? 'rebuilt'
    : (original ? 'needs_rewrite' : 'missing')
  const adminFlags = [...(Array.isArray(sOpt.summaryAdminFlags) ? sOpt.summaryAdminFlags : []),
    ...(Array.isArray(ship?.adminFlags) ? ship.adminFlags : []),
    ...(Array.isArray(opts.adminFlags) ? opts.adminFlags : [])]
  if (adminFlags.length) sOpt.summaryAdminFlags = adminFlags
  sOpt.shippedSummaryNeedsAdminReview = shippedSummarySource === 'original_fallback'
  if (sOpt.shippedSummaryNeedsAdminReview) sOpt.needsAdminReview = true
  if (ship?.decision) sOpt.summaryDecision = ship.decision
  else if (opts.summaryDecision) sOpt.summaryDecision = opts.summaryDecision
  return sOpt
}
// Consumer pick: shippedSummary first, rewrittenSummary only for
// legacy reports stamped before shippedSummary existed.
export function pickShippedSummary(...holders) {
  for (const h of holders) {
    const t = s75(h?.shippedSummary).trim()
    if (t) return t
  }
  for (const h of holders) {
    const t = s75(h?.rewrittenSummary).trim()
    if (t) return t
  }
  return ''
}
