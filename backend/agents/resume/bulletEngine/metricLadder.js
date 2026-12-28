/**
 * Metric Ladder — every number in a rewritten bullet sits on exactly one rung.
 *
 *   verified             number already in the original bullet (exact token)
 *   derived              arithmetic from original words/numbers
 *                        ("about half" -> ~50%, "two-thirds" -> ~66%,
 *                         "from 10 days to 5 days" -> 50% reduction,
 *                         "halved" -> 50%, "doubled" -> 100% increase)
 *   suggested_unverified new number the model proposes. Declared in
 *                        addedMetrics + flagged suggested_unverified =
 *                        honest suggestion: it goes into the DOCX BY DEFAULT
 *                        (Aditya, 22 Dec 2026: "these things must be done
 *                        by default"), disclosed in the preparation document,
 *                        the admin sees the list but the confirm gate does not
 *                        block. Undeclared new numbers (not declared in
 *                        addedMetrics) are a hidden falsehood: blocked, unflagged=error.
 *   none                 no metric in the bullet.
 *
 * DOCX gate alignment: services/confirmationRecord.js gateBulletsForDocx
 * is the authority (sense-based woven skill + declared metric default
 * allow; senseless weave / undeclared metric / unconfirmed isNewAdded
 * blocked). docxEligible + docxGate here mirror that policy using the
 * same anchorScore leaf, so proof report and DOCX agree.
 */

import { extractNumberTokens, foldUnicode } from '../validation/rewriteGuards.js'
import { skillSense } from './anchorScore.js'
import {
  fractionClaimsIn, parseFractionDeclaration, isQualityMetricBasis,
} from './fractionClaims.js'

// Fraction phrases need fraction CONTEXT: "half-day workshop" and
// "first quarter review" are calendar words, not 50%/25% results
// (critic round 22 Dec 2026 — an incidental fraction derived a falsehood).
const FRACTION_PHRASES = [
  { re: /\b(?:about|around|approximately|approx\.?|nearly|almost|roughly)\s+(?:half|one[-\s]half)\b|\bby\s+(?:about\s+|around\s+|nearly\s+)?half\b|\bhalf\s+of\b|\bone[-\s]half\b|\b(?:cut|reduced|reducing|dropped|lowered|slashed|halved)\b[^.]{0,40}\bhalf\b/i, pct: 50, label: 'half' },
  { re: /\btwo[-\s]thirds?\b/i, pct: 66, label: 'two-thirds' },
  { re: /\bone[-\s]third\b/i, pct: 33, label: 'one-third' },
  { re: /\bthree[-\s]quarters?\b/i, pct: 75, label: 'three-quarters' },
  { re: /\b(?:a|one[-\s])quarter\s+of\b|\bby\s+(?:a\s+)?quarter\b/i, pct: 25, label: 'quarter' },
  { re: /\bone[-\s]fifth\b/i, pct: 20, label: 'one-fifth' },
  { re: /\bfour[-\s]fifths?\b/i, pct: 80, label: 'four-fifths' },
  { re: /\bhalved\b/i, pct: 50, label: 'halved' },
  // Base/gerund forms are the same derived claim: "roughly halve run
  // times" / "halving run times" -> ~50% reduction (critic, 22 Dec 2026).
  { re: /\bhalv(?:e|es|ing)\b/i, pct: 50, label: 'halve' },
  { re: /\bdoubl(?:e|es|ing)\b/i, pct: 100, label: 'double' },
  { re: /\btripl(?:e|es|ing)\b/i, pct: 200, label: 'triple' },
  { re: /\bdoubled\b/i, pct: 100, label: 'doubled' },
  { re: /\btripled\b/i, pct: 200, label: 'tripled' },
  { re: /\bquadrupled\b/i, pct: 300, label: 'quadrupled' },
  { re: /\btwofold\b/i, pct: 100, label: 'twofold' },
  { re: /\bthreefold\b/i, pct: 200, label: 'threefold' },
  { re: /\bfourfold\b/i, pct: 300, label: 'fourfold' },
  { re: /\btenfold\b/i, pct: 900, label: 'tenfold' },
]

// Multiplier words are metrics with no digit: an invented "doubled /
// tenfold throughput" must land on the suggested rung, not "none".
export const MULTIPLIER_WORDS = [
  'doubled', 'doubling', 'double', 'tripled', 'tripling', 'triple',
  'quadrupled', 'halved', 'halving', 'halve', 'twofold', 'threefold',
  'fourfold', 'fivefold', 'tenfold', 'hundredfold',
]
export function multiplierClaims(text = '') {
  const clean = foldUnicode(text).toLowerCase()
  const claims = MULTIPLIER_WORDS.filter((w) =>
    new RegExp(`\\b${w}\\b`).test(clean) ||
    // Hyphenated fold forms are the same claim: "two-fold improvement"
    // bypassed the \btwofold\b check (critic, 22 Dec 2026).
    (/fold$/.test(w) && new RegExp(`\\b${w.replace(/fold$/, '')}[-\\s]fold\\b`).test(clean)))
  // Fraction / spelled-times claims carry no digit and no fold word:
  // "cut turnaround in half", "five times faster" are invented metrics
  // when the original never said them (critic, 22 Dec 2026).
  // Fraction-word result claims (critic v8/D HIGH): "by one-third",
  // "by a quarter", "two-thirds fewer", "by about a third" are
  // suggested result claims exactly like 33%/25%/67% — they must
  // declare, basis and cap-count, not slip past because they carry
  // no digit and no percent sign. ONE tokenizer (fractionClaims.js
  // leaf) feeds classify, cap, size and checkRewrite so the lanes
  // cannot drift apart again. Canonical labels: "a third" and
  // "one third" both arrive as "one-third" (family 1/3).
  for (const f of fractionClaimsIn(clean)) {
    if (!claims.includes(f.label)) claims.push(f.label)
  }
  // Bare ordinal comparatives with no numerator ("third faster")
  // are the same claim in shorthand; numerator forms are already
  // counted by the fraction tokenizer above.
  const bareFaster = clean.match(/\b(quarter|third)\s+(?:faster|quicker|more|less|higher|lower)\b/)
  if (bareFaster && !/(?:a|an|one)[-\s]$/.test(clean.slice(0, bareFaster.index))) {
    claims.push(`${bareFaster[1]} faster`)
  }
  if (/\bone\s+in\s+(?:three|four|five)\s+(?:fewer|less)\b/.test(clean)) {
    claims.push('one in fewer')
  }
  // Spelled-times / twice claims carry no digit either: "five times
  // faster", "twice as fast" invented in a rewrite are metrics.
  const times = clean.match(/\b(one|two|three|four|five|six|seven|eight|nine|ten)\s+times\s+(?:faster|higher|more|better|greater)\b/)
  if (times) claims.push(`${times[1]} times`)
  if (/\btwice\s+as\s+(?:fast|much|many|high|efficient)\b/.test(clean)) claims.push('twice as fast')
  const vague = clean.match(/\b(dozens|hundreds|thousands|millions)\s+of\s+(?:teams?|users?|clients?|customers?|reports?|records?|rows?|tickets?|projects?|stakeholders?|people|engineers?|accounts?|leads?|regions?|locations?)\b/)
  if (vague) claims.push(`${vague[1]} of`)
  if (/\b(?:near[-\s]?zero|zero)\s+(?:errors?|defects?|downtime|incidents?|bugs?)\b/.test(clean)) {
    claims.push('zero errors')
  }
  return claims
}
const multiplierFamily = (w) => ({
  doubled: 'x2', doubling: 'x2', double: 'x2', twofold: 'x2',
  tripled: 'x3', tripling: 'x3', triple: 'x3', threefold: 'x3',
  quadrupled: 'x4', fourfold: 'x4',
  // "halved" and "by half" / "one-half" are one family (1/2): a
  // rewrite rephrasing the candidate's own halving is preservation,
  // not a new undeclared claim.
  halved: '1/2', halving: '1/2', halve: '1/2',
  fivefold: 'x5', tenfold: 'x10', hundredfold: 'x100',
  'in half': '1/2', 'twice as fast': 'x2',
}[w] || parseFractionDeclaration(w)?.family || w)

/** Percent values honestly derivable from the original bullet. */
export function derivablePercents(original = '') {
  const clean = foldUnicode(original)
  const out = []
  for (const f of FRACTION_PHRASES) {
    if (f.re.test(clean)) out.push({ pct: f.pct, derivedFrom: f.label })
  }
  for (const f of fractionClaimsIn(clean)) {
    if (!out.some((o) => Math.abs(o.pct - f.value) <= 1)) {
      out.push({ pct: f.value, derivedFrom: f.label })
    }
  }
  // "from 10 days to 5 days" / "10 -> 5 days" arithmetic. A unit is
  // mandatory: "worked from 9 to 5" is a shift, not a 44% result.
  const fromTo = clean.match(/\bfrom\s+(\d+(?:\.\d+)?)\s*(?:days?|hours?|weeks?|minutes?|months?|%|users?|reports?|tickets?|records?|rows?)\s+to\s+(\d+(?:\.\d+)?)/i) ||
    clean.match(/\bfrom\s+(\d+(?:\.\d+)?)\s+to\s+(\d+(?:\.\d+)?)\s*(?:days?|hours?|weeks?|minutes?|months?|%|users?|reports?|tickets?|records?|rows?)\b/i) ||
    clean.match(/\b(\d+(?:\.\d+)?)\s*(?:->|→)\s*(\d+(?:\.\d+)?)\s*(?:days?|hours?|weeks?|minutes?|%)/i) ||
    clean.match(/\b(\d+(?:\.\d+)?)\s*(?:days?|hours?|weeks?|minutes?)\s+to\s+(\d+(?:\.\d+)?)\s*(?:days?|hours?|weeks?|minutes?)\b/i)
  if (fromTo) {
    const a = parseFloat(fromTo[1])
    const b = parseFloat(fromTo[2])
    if (a > 0 && b >= 0 && a !== b) {
      const change = Math.round(Math.abs(((b - a) / a) * 100))
      if (change > 0 && change <= 1000) {
        out.push({ pct: change, derivedFrom: `from ${a} to ${b}` })
      }
    }
  }
  return out
}

// ---------- metric cap / suggested-size policy (v7, 23 Dec 2026) ----------
//
// v6 metric lane added 9 suggested metrics and percentage density alone
// made the resume read fabricated (blind-review tie). The cap is now
// code, not brief: at most RESULT_PERCENT_CAP percentage/result claims
// in the final bullets resume-wide. Candidate-original result claims
// (and derived arithmetic from them) are preserved preferentially and
// consume slots first; declared suggested result claims only fill the
// remaining slots, strongest first. Scope/time/count numbers (SKUs,
// users, hours, dashboards, "80% of SKUs" coverage share) are NOT
// result claims and are never capped. A suggested result claim over
// SUGGESTED_PERCENT_MAX (95% cut, "doubled", 2x) is blocked outright —
// scope-share percentages are the only >50 exception. A declared
// metric whose basis was not stored is KEPT with a reconstructed,
// flagged basis (Lane A audit, 28 Dec — see metricBasisDisclosure);
// declaration + cap + size still govern it.
export const RESULT_PERCENT_CAP = 6
// Round63: ['8']/['10']/true Number()/String() se asal score/YOE/role fake
const n63=(v)=>typeof v==='number'&&Number.isFinite(v)?v:typeof v==='string'&&/^-?\d+(?:\.\d+)?$/.test(v.trim())?Number(v.trim()):null
const s63=(v)=>typeof v==='string'?v:''
export const SUGGESTED_PERCENT_MAX = 50

const MULTIPLIER_RESULT_VALUE = {
  doubled: 100, doubling: 100, double: 100, twofold: 100, 'twice as fast': 100,
  tripled: 200, tripling: 200, triple: 200, threefold: 200,
  quadrupled: 300, fourfold: 300, fivefold: 400, tenfold: 900, hundredfold: 9900,
  halved: 50, halving: 50, halve: 50, 'in half': 50,
  'quarter faster': 25, 'third faster': 33, 'half faster': 50,
  'zero errors': 100,
}
const TIMES_WORD_VALUE = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 }

// A percent is scope (share/coverage), not a result, only in explicit
// share phrasing: "80% of SKUs", "80% coverage", "coverage of 80%".
// "Coverage improved by 80%" / "accuracy to 95%" stay result claims.
function isScopePercentContext(before, after) {
  // Result verb governing the percent ("cutting effort for 95% of
  // reports") is a result claim in scope-share disguise.
  if (/\b(?:cut\w*|reduc\w*|lower\w*|eliminat\w*|sav\w*|improv\w*)\b[^,.;]{0,40}$/i.test(before)) return false
  if (/^\s+of\b/i.test(after)) return true
  if (/^\s+(?:coverage|share|proportion)\b/i.test(after)) return true
  if (/\b(?:coverage|share|proportion)\s+(?:of\s+[^,.;]{0,30}?\s)?(?:at\s+|to\s+|:|=)?\s*$/i.test(before) &&
      /\b(?:coverage|share|proportion)\b[^,.;]{0,40}$/i.test(before) &&
      !/\b(?:improv\w*|increas\w*|rais\w*|grew|rose|climbed|by)\b[^,.;]{0,20}$/i.test(before)) return true
  return false
}

/**
 * Percentage/result claims in a text: % tokens (digit or spelled),
 * multiplier words (doubled/halved/...), and Nx claims. Scope-share
 * percents are returned with scope:true so callers can exempt them
 * from the cap and the suggested-size limit. Plain counts, hours,
 * money and other scope numbers are not result claims.
 */
export function resultClaimTokensIn(text = '') {
  const clean = foldUnicode(typeof text === 'string' ? text : '') // Round72 array metric token fake nahi
  const claims = []
  let cursor = 0
  for (const t of extractNumberTokens(clean)) {
    if (t.unit !== '%' && t.unit !== 'x') continue
    const idx = clean.toLowerCase().indexOf(String(t.raw).toLowerCase(), cursor)
    const start = idx >= 0 ? idx : cursor
    if (idx >= 0) cursor = idx + String(t.raw).length
    const before = clean.slice(Math.max(0, start - 48), start)
    const after = clean.slice(start + String(t.raw).length, start + String(t.raw).length + 32)
    if (t.unit === '%') {
      claims.push({
        raw: t.raw, value: parseFloat(t.value), kind: 'percent',
        scope: isScopePercentContext(before, after),
      })
    } else {
      const mult = parseFloat(t.value)
      if (Number.isFinite(mult) && mult > 0 && mult !== 1) {
        claims.push({
          raw: t.raw, kind: 'x', scope: false,
          value: Math.round(Math.abs(mult > 1 ? (mult - 1) * 100 : (1 - mult) * 100)),
        })
      }
    }
  }
  for (const w of multiplierClaims(clean)) {
    // Fraction labels are counted once, by the fraction lane below
    // with kind 'fraction' (down-to complement included).
    if (parseFractionDeclaration(w)) continue
    let value = MULTIPLIER_RESULT_VALUE[w]
    if (value === undefined) {
      const times = w.match(/^(\w+) times$/)
      if (times && TIMES_WORD_VALUE[times[1]]) value = (TIMES_WORD_VALUE[times[1]] - 1) * 100
    }
    if (value === undefined) continue // dozens/hundreds-of = scope count
    // "double-check" is a verb phrase, not a doubled result.
    if (w === 'double' && /\bdouble[-\s]check/i.test(clean) &&
        !/\bdouble[ds]?\b(?![-\s]check)/i.test(clean.replace(/\bdouble[-\s]check\w*/gi, ''))) continue
    claims.push({ raw: w, value, kind: 'multiplier', scope: false })
  }
  // Fraction-word claims from the shared tokenizer: every spelling
  // ("one-third", "a third", "one third", "a quarter", "two-thirds",
  // "three-quarters", "one-fifth", "by half") counts once per textual
  // occurrence, at its result magnitude. Dedupe only against a
  // multiplier claim of the same value ("halved" + "by half" in one
  // bullet is one halving claim, v7 double-count lesson).
  for (const f of fractionClaimsIn(clean)) {
    if (f.family === '1/2' &&
        claims.some((c) => c.kind === 'multiplier' && c.value === f.value)) continue
    claims.push({ raw: f.raw, value: f.value, kind: 'fraction', scope: false })
  }
  // Ratio result claims (v8): "down to roughly 1 in 4 of the earlier
  // volume" is a 75% reduction; "1 in 4 fewer" is 25%. Counted and
  // size-checked like any percentage so the non-round phrasing the
  // brief prefers cannot bypass the cap or the >50% suggested limit.
  const ratio = clean.match(/\b(\d+)\s+in\s+(\d+)\b/)
  if (ratio) {
    const num = parseFloat(ratio[1]); const den = parseFloat(ratio[2])
    if (den > 0 && num > 0 && num < den) {
      const before = clean.slice(Math.max(0, ratio.index - 40), ratio.index)
      const after = clean.slice(ratio.index + ratio[0].length, ratio.index + ratio[0].length + 24)
      const fewer = /^\s+(?:fewer|less|lower)\b/i.test(after)
      const downTo = /\b(?:down|reduced|cut|dropped|fell|to|at)\b[^,.;]{0,24}$/i.test(before)
      if (fewer || downTo) {
        claims.push({
          raw: ratio[0], kind: 'ratio', scope: false,
          value: Math.round((fewer ? num / den : 1 - num / den) * 100),
        })
      }
    }
  }
  return claims
}

/**
 * The result claim a declared addedMetrics entry carries, if any.
 * Scope is judged from the declaration itself ("80% of SKUs") and from
 * the rewritten bullet's phrasing for the same value. Returns null for
 * scope/time/count declarations ("1,500+ SKUs", "6 hours", "12+").
 */
export function declaredResultClaim(metric, rewrittenText = '') {
  let declaredClaims = resultClaimTokensIn(typeof metric === 'string' ? metric : '')
  if (declaredClaims.length === 0) {
    // Bare fraction declaration ("about a third", "two-thirds",
    // "a quarter") carries no result context of its own; judge it
    // in the bullet's phrasing, where the same family is the
    // counted claim (down-to complement value included). This is
    // what makes declared "two-thirds" a 67% claim the 50%
    // suggested-size limit and the cap can see (critic v8/D HIGH).
    const frac = parseFractionDeclaration(metric)
    if (frac) {
      const inBullet = fractionClaimsIn(rewrittenText)
        .find((c) => c.family === frac.family)
      if (inBullet) {
        declaredClaims = [{
          raw: metric, value: inBullet.value, kind: 'fraction', scope: false,
        }]
      }
    }
    // Bare ratio declaration ("1 in 4") likewise: value comes from
    // the bullet's down-to / fewer phrasing.
    const bare = (typeof metric === 'string' ? metric : '').trim().toLowerCase()
    const bareRatio = bare.match(/^(?:roughly\s+|about\s+)?(\d+\s+in\s+\d+)$/)
    if (bareRatio) {
      const inBullet = resultClaimTokensIn(rewrittenText)
        .find((c) => c.kind === 'ratio' && c.raw.replace(/\s+/g, ' ') === bareRatio[1].replace(/\s+/g, ' '))
      if (inBullet) declaredClaims = [{ ...inBullet, raw: metric }]
    }
  }
  if (declaredClaims.length === 0) return null
  const claim = declaredClaims[0]
  if (claim.scope) return claim
  const inRewrite = resultClaimTokensIn(rewrittenText)
    .filter((c) => c.value === claim.value && (c.kind === claim.kind || ['fraction','multiplier','ratio'].includes(c.kind)))
  // Scope only if every occurrence of that value in the bullet is
  // share phrasing; one result occurrence makes it a result claim.
  if (inRewrite.length > 0 && inRewrite.every((c) => c.scope)) {
    return { ...claim, scope: true }
  }
  return claim
}

/**
 * Basis contract: a quality basis is isQualityMetricBasis in the
 * fractionClaims leaf, shared with checkRewrite (junk filler like
 * 21 repetitions of "a" is not a basis). A missing/junk basis does
 * not drop a clean rewrite (Lane A audit, 28 Dec): the basis is
 * reconstructed honestly and flagged — see below.
 */
export function metricBasisRequired(bullet = {}) {
  return Boolean(bullet && typeof bullet === 'object')
}
export function hasMetricBasis(bullet = {}) {
  return isQualityMetricBasis(bullet?.metricBasis)
}

/**
 * Lane A audit (28 Dec): a clean rewrite was dropped when its metric
 * basis was not stored (writer basis lost in a storage mapping, or
 * never returned). Basis absence is a disclosure gap, not a false
 * bullet: the rewrite + declared suggested metric are KEPT, the
 * basis is reconstructed honestly (it says the writer basis was not
 * stored — it never pretends to be the writer's justification) and
 * flagged basisMissing/basisReconstructed for prep/admin verify.
 * Size (>50%) and undeclared-number blocks are unchanged.
 */
export function reconstructedMetricBasis(bullet = {}, metrics = []) {
  const list = (Array.isArray(metrics) ? metrics : [metrics])
    .filter((m) => typeof m === 'string' && m.trim())
  const label = list.length ? list.join(', ') : 'the suggested metric'
  const where = bullet?.company
    ? `this ${bullet?.section === 'projects' ? 'project' : 'role'} work at ${bullet.company}`
    : `this ${bullet?.section === 'projects' ? 'project' : 'role'} work`
  return `Basis reconstructed by code: the writer basis for "${label}" was not stored, so no writer justification is claimed. "${label}" is a suggested size for ${where}, not a verified fact; swap in your real number if it is better, keep it only if you can defend the scope, period and source in interview.`
}
export function metricBasisDisclosure(bullet = {}, metrics = []) {
  if (hasMetricBasis(bullet)) {
    return { metricBasis: bullet.metricBasis, basisMissing: false, basisReconstructed: false }
  }
  return {
    metricBasis: reconstructedMetricBasis(bullet, metrics),
    basisMissing: true, basisReconstructed: true,
  }
}

/**
 * Per-bullet suggested-metric policy violations (size + basis), before
 * the resume-wide cap allocation. Returns [{ metric, reason, value }].
 */
export function suggestedMetricPolicyViolations({
  declaredMetrics = [], rewrittenText = '', bullet = {},
} = {}) {
  const declared = (Array.isArray(declaredMetrics) ? declaredMetrics : []).filter(Boolean)
  if (declared.length === 0) return []
  // Missing/junk basis no longer blocks (Lane A audit): kept +
  // reconstructed/flagged via metricBasisDisclosure. Only the
  // suggested-size limit blocks here.
  const violations = []
  for (const metric of declared) {
    const claim = declaredResultClaim(metric, rewrittenText)
    if (claim && !claim.scope && claim.value > SUGGESTED_PERCENT_MAX) {
      violations.push({ metric, reason: 'suggested_metric_too_large', value: claim.value })
    }
  }
  return violations
}

/**
 * Result claims in the final text that trace to the candidate's
 * original bullet (exact kind+value, multiset) or to derived
 * arithmetic from it ("about half" -> 50%). These consume cap slots
 * before any suggested claim is considered.
 */
export function preservedResultClaimCount(original = '', finalText = '') {
  const origClaims = resultClaimTokensIn(original).filter((c) => !c.scope)
  const finalClaims = resultClaimTokensIn(finalText).filter((c) => !c.scope)
  const pool = [...origClaims]
  let preserved = 0
  const unmatchedFinal = []
  for (const c of finalClaims) {
    // Fraction and multiplier spellings of one claim ("halved" ->
    // "by half") preserve each other; percent stays its own kind.
    const kindGroup = (k) => (k === 'fraction' || k === 'multiplier' ? 'word' : k)
    const i = pool.findIndex((o) => kindGroup(o.kind) === kindGroup(c.kind) && o.value === c.value)
    if (i >= 0) { pool.splice(i, 1); preserved += 1 } else unmatchedFinal.push(c)
  }
  // One derived percent from original fraction/from-to arithmetic is
  // candidate-grounded, not suggested (classifyMetric 'derived' rung).
  const derivable = derivablePercents(original)
  if (derivable.length > 0) {
    const derived = unmatchedFinal.find((c) => c.kind === 'percent' &&
      derivable.some((d) => Math.abs(c.value - d.pct) <= 1))
    if (derived) preserved += 1
  }
  return preserved
}

// Strongest suggested claim first: a believable 8-35% with a real
// basis/verify/defend outranks a heroic 45% with a thin basis; resume
// order (earlier = more recent role) breaks ties deterministically.
function suggestedClaimScore(c) {
  const v = n63(c?.value) ?? 0
  let score = v >= 8 && v <= 35 ? 100 - Math.abs(v - 20) * 0.5
    : v < 8 ? 70 + v
      : 60 - (v - 35)
  const basisLen = s63(c?.metricBasis).trim().length
  score += basisLen >= 40 ? 15 : basisLen >= 15 ? 8 : basisLen > 0 ? 4 : 0
  if (s63(c?.metricVerify).trim()) score += 3
  if (s63(c?.metricDefend).trim()) score += 3
  if (s63(c?.metricInterviewQuestion).trim()) score += 3
  return score
}

/**
 * Allocate the resume-wide cap. preservedCount = original/derived/
 * admin result claims already in the final bullets. candidates =
 * [{ key, value, metricBasis, metricVerify, metricDefend,
 *    metricInterviewQuestion, order }] declared suggested result
 * claims that already passed size/basis policy. Returns kept/dropped
 * candidate keys plus the slot arithmetic for disclosure.
 */
export function allocateResultPercentCap(opts = {}) {
  const preservedCount = Math.max(0, n63(opts?.preservedCount) ?? 0)
  const candidates = Array.isArray(opts?.candidates) ? opts.candidates.filter((c) => c && typeof c === 'object' && !Array.isArray(c)) : []
  const slots = Math.max(0, RESULT_PERCENT_CAP - preservedCount)
  const ranked = [...candidates]
    .map((c, i) => ({ ...c, order: n63(c.order) ?? i, score: suggestedClaimScore(c) }))
    .sort((a, b) => b.score - a.score || a.order - b.order)
  const kept = ranked.slice(0, slots)
  const dropped = ranked.slice(slots)
  return {
    limit: RESULT_PERCENT_CAP,
    preservedCount,
    suggestedSlots: slots,
    keptKeys: new Set(kept.map((c) => c.key)),
    kept,
    dropped,
  }
}

/**
 * Classify the metric rung for one rewritten bullet.
 * bullet: { bulletId, original, rewritten, addedMetrics, metricStatus,
 *           isNewAdded, confirmed, metricConfirmed }
 */
export function classifyMetric(bullet = {}, { confirmed: confirmedOpt = false } = {}) {
  const original = String(bullet.original || '')
  const rewritten = String(bullet.rewritten || bullet.rewrittenText || '')
  const origTokens = extractNumberTokens(original)
  const origKeys = new Set(origTokens.map((t) => t.key))
  const rwTokens = extractNumberTokens(rewritten)
  // Strengthened claims are new claims: "up to 30%" -> "30%", "5+" -> "5"
  // and range-top-only ("10-20%" -> "20%") keep the token key but change
  // the truth, so they must not ride the verified rung.
  const rangedIn = (text, tok) => {
    const v = String(tok.value).replace('.', '\\.')
    return new RegExp(`\\b${v}\\s*[-–—]\\s*\\d|\\d\\s*[-–—]\\s*${v}\\b`).test(foldUnicode(text))
  }
  const strengthened = rwTokens.filter((t) => {
    if (!origKeys.has(t.key)) return false
    const orig = origTokens.find((o) => o.key === t.key)
    if (orig?.qualifier && !t.qualifier) return true
    if (orig?.plus && !t.plus && !t.qualifier) return true
    if (rangedIn(original, t) && !rangedIn(rewritten, t)) return true
    return false
  })
  let newTokens = [
    ...rwTokens.filter((t) => !origKeys.has(t.key)),
    ...strengthened,
  ]
  // Verify9 Lane A: a number inside a declared addedKeyword phrase
  // ("React.js 19") is a version, not an invented metric — it blocked
  // the bullet from DOCX as undeclared. Credit only as many token
  // occurrences as the keyword phrase carries in the text; an extra
  // bare "19 users" beside it stays a new undeclared token.
  {
    const credit = new Map()
    for (const kw of Array.isArray(bullet.addedKeywords) ? bullet.addedKeywords : []) {
      const phrase = String(kw || '').trim()
      if (!phrase || !/\d/.test(phrase)) continue
      const occurrences = rewritten.toLowerCase()
        .split(phrase.toLowerCase()).length - 1
      if (!occurrences) continue
      for (const t of extractNumberTokens(phrase)) {
        credit.set(t.value, (credit.get(t.value) || 0) + occurrences)
      }
    }
    if (credit.size) {
      newTokens = newTokens.filter((t) => {
        const left = credit.get(t.value) || 0
        if (left > 0 && !t.unit) { credit.set(t.value, left - 1); return false }
        return true
      })
    }
  }
  const origMultiplierFamilies = new Set(multiplierClaims(original).map(multiplierFamily))
  const newMultipliers = multiplierClaims(rewritten)
    .filter((w) => !origMultiplierFamilies.has(multiplierFamily(w)))
  const declared = Array.isArray(bullet.addedMetrics) ? bullet.addedMetrics.filter(Boolean) : []
  // Stored bullet flags (confirmed/metricConfirmed) are forgeable and
  // unlock nothing; only a trusted caller passing { confirmed } for an
  // admin-verified bullet counts (critic, 22 Dec 2026).
  const confirmed = confirmedOpt === true

  if (rwTokens.length === 0 && newMultipliers.length === 0) {
    return {
      bulletId: bullet.bulletId || null,
      // A preserved multiplier word ("doubled" -> "doubled") is a
      // verified metric, not "none".
      level: multiplierClaims(rewritten).length > 0 ? 'verified' : 'none',
      newTokens: [], derivedFrom: null, unflagged: false,
      prepDocEntry: null, docxEligible: !bullet.isNewAdded || confirmed,
      adminFlag: null,
    }
  }
  if (newTokens.length === 0 && newMultipliers.length === 0) {
    return {
      bulletId: bullet.bulletId || null, level: 'verified',
      newTokens: [], derivedFrom: null, unflagged: false,
      prepDocEntry: null, docxEligible: !bullet.isNewAdded || confirmed,
      adminFlag: null,
    }
  }

  // Derived check: every NEW percent must trace to an original fraction /
  // from-to arithmetic (tolerance +-1 for two-thirds 66 vs 67 rounding),
  // and there must be no other kind of new number.
  const derivable = derivablePercents(original)
  const newPercents = newTokens.filter((t) => t.unit === '%' || /%|percent/i.test(t.raw))
  const nonPercentNew = newTokens.filter((t) => !newPercents.includes(t))
  // One derived claim only: "about half" -> "50% and 51%" stacks a second
  // invented claim inside the +-1 rounding tolerance.
  const uniqueNewPercentValues = new Set(newPercents.map((t) => t.value))
  if (derivable.length > 0 && newPercents.length > 0 && nonPercentNew.length === 0 &&
      newMultipliers.length === 0 && uniqueNewPercentValues.size === 1) {
    const allDerived = newPercents.every((t) =>
      derivable.some((d) => Math.abs(parseFloat(t.value) - d.pct) <= 1))
    if (allDerived) {
      return {
        bulletId: bullet.bulletId || null, level: 'derived',
        newTokens: newTokens.map((t) => t.raw),
        derivedFrom: derivable.map((d) => d.derivedFrom).join(', '),
        unflagged: false, prepDocEntry: null,
        docxEligible: !bullet.isNewAdded || confirmed, adminFlag: null,
      }
    }
  }

  // Suggested / invented rung. Declared + flagged = honest suggestion,
  // Into the DOCX by default (disclosed in prep doc + admin list, no confirm
  // gate). Undeclared = a hidden falsehood: blocked from DOCX.
  const allNewRaws = [...new Set([...newTokens.map((t) => t.raw), ...newMultipliers])]
  // Declared flag must cover the ACTUAL new numbers: declaring "10%" (or
  // "banana") does not flag an invented "90%" in the bullet text.
  // Verify7: suggestedBaseline is a declaration too — pair numbers
  // are prep-disclosed suggested sizes (please-check/swap/defend),
  // not undeclared invented numbers. Without this every honest
  // baseline classified blocked_undeclared_metric in prep/DOCX.
  const baselineDeclaration = typeof bullet.suggestedBaseline === 'string'
    && bullet.suggestedBaseline.trim() ? [bullet.suggestedBaseline.trim()] : []
  const allDeclarations = [...declared, ...baselineDeclaration]
  const declaredTokens = allDeclarations
    .flatMap((d) => extractNumberTokens(String(d)))
  const declaredText = allDeclarations.join(' ').toLowerCase()
  // Declared "25+" covers rewrite "25+ provider teams" (same value, unit
  // word only in the rewrite) and declared "25+ provider teams" covers
  // bare "25+". A strong unit (%/x/k/m) must match exactly: declaring a
  // bare "4" never flags an invented "4%" (critic round).
  // Boundary-aware: declaring "125%" must not flag an invented "25%"
  // hiding inside it as a substring (critic, 22 Dec 2026).
  const declaredIncludesRaw = (raw) => new RegExp(
    `(?<![\\d.])${String(raw).toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\d])`).test(declaredText)
  const tokenDeclared = (t) => declaredIncludesRaw(t.raw) ||
    declaredTokens.some((d) => d.value === t.value &&
      (['%', 'x', 'k', 'm', 'b'].includes(t.unit)
        ? d.unit === t.unit
        : (!d.unit || !t.unit || d.unit === t.unit)))
  // Fraction declarations match by family, spelling-blind: declared
  // "about a third" covers bullet "by one-third" and vice versa;
  // declared "a quarter" does NOT cover an invented "two-thirds".
  const declaredFamilies = new Set(declared
    .map((d) => parseFractionDeclaration(d)?.family).filter(Boolean))
  const multiplierDeclared = (w) => declaredText.includes(w) ||
    declaredFamilies.has(multiplierFamily(w))
  const declaredNewTokens = [
    ...newTokens.filter(tokenDeclared).map((t) => t.raw),
    ...newMultipliers.filter(multiplierDeclared),
  ]
  const undeclaredNewTokens = [
    ...newTokens.filter((t) => !tokenDeclared(t)).map((t) => t.raw),
    ...newMultipliers.filter((w) => !multiplierDeclared(w)),
  ]
  const everyNewDeclared = undeclaredNewTokens.length === 0
  // Flagged = declared in addedMetrics and not dressed up as verified.
  // metricStatus 'suggested_unverified' / needsMetricConfirmation is the
  // pipeline flag; an ABSENT metricStatus (older/dashboard bulletAudit
  // shapes) still counts declared — addedMetrics itself is the
  // disclosure, and the prep doc labels it suggested_unverified either
  // way. An explicit 'none'/'confirmed' status contradicting a non-empty
  // addedMetrics is unflagged metadata: blocked, disclosed.
  const statusFlagged = bullet.metricStatus === 'suggested_unverified' ||
    bullet.needsMetricConfirmation === true ||
    // A baseline declaration is itself the suggested_unverified
    // disclosure (prep entry kind suggested_baseline); a stale
    // metricStatus 'none' beside it does not unflag the pair.
    baselineDeclaration.length > 0 ||
    bullet.metricStatus == null || bullet.metricStatus === ''
  // Size policy (v7): a declared 95% is blocked even though it was
  // declared honestly. Missing basis is kept + reconstructed/flagged
  // (Lane A audit). Admin-confirmed story is exempt from size block.
  const policyBlockedMetrics = confirmed ? [] : suggestedMetricPolicyViolations({
    declaredMetrics: declared, rewrittenText: rewritten, bullet,
  })
  const flagged = allDeclarations.length > 0 && statusFlagged && everyNewDeclared &&
    policyBlockedMetrics.length === 0
  const policyReason = policyBlockedMetrics[0]?.reason || null
  // Baseline-only: the basis is baselineBasis, not a reconstructed
  // generic metric basis.
  const basisDisclosure = declared.length === 0
    && baselineDeclaration.length > 0
    && typeof bullet.baselineBasis === 'string' && bullet.baselineBasis.trim()
    ? { metricBasis: bullet.baselineBasis, basisMissing: false,
        basisReconstructed: false }
    : metricBasisDisclosure(bullet, declared)
  const prepDocEntry = {
    bulletId: bullet.bulletId || null,
    kind: flagged
      ? (declared.length > 0 ? 'suggested_metric' : 'suggested_baseline')
      : policyBlockedMetrics.length > 0 && undeclaredNewTokens.length === 0
        ? 'suggested_metric' : 'blocked_undeclared_metric',
    status: flagged ? 'default_allowed_disclosed' : 'blocked',
    ...(policyReason && !flagged ? { reason: policyReason } : {}),
    // Declared form is the human label ("25+"), token raws lose the +/unit.
    metrics: flagged ? (declared.length > 0 ? declared : baselineDeclaration)
      : policyBlockedMetrics.length > 0 && undeclaredNewTokens.length === 0
        ? policyBlockedMetrics.map((p) => p.metric) : undeclaredNewTokens,
    ...(flagged ? {} : { declaredMetrics: declaredNewTokens }),
    ...(flagged ? {
      metricBasis: basisDisclosure.metricBasis,
      basisMissing: basisDisclosure.basisMissing,
      basisReconstructed: basisDisclosure.basisReconstructed,
    } : {}),
    question: flagged
      ? `Added to your resume by default: "${allDeclarations.join(', ')}" is a suggested number for this work, not a verified fact.${basisDisclosure.basisMissing ? ' Its writer basis was not stored, so the basis in this document was reconstructed by code and flagged — verify the real scope before defending it.' : ''} Be ready to explain the real number in the interview; if it is not true, tell admin and it will be corrected.`
      : policyReason === 'suggested_metric_too_large'
        ? `Not added to your resume: the suggested number "${policyBlockedMetrics.map((p) => p.metric).join(', ')}" is over the ${SUGGESTED_PERCENT_MAX}% limit for a suggested result, so it was removed. If a change that large is real, tell admin with the baseline so it can be added honestly.`
        : `Not added to your resume: "${undeclaredNewTokens.join(', ')}" appeared without being declared as a suggested metric. If this number is real, tell admin so it can be added honestly.`,
  }
  return {
    bulletId: bullet.bulletId || null,
    level: 'suggested_unverified',
    newTokens: allNewRaws,
    declaredNewTokens: [...new Set(declaredNewTokens)],
    undeclaredNewTokens: [...new Set(undeclaredNewTokens)],
    derivedFrom: null,
    unflagged: !flagged,
    flagStatusOk: statusFlagged,
    everyNewDeclared,
    policyBlockedMetrics,
    basisMissing: flagged ? basisDisclosure.basisMissing : false,
    basisReconstructed: flagged ? basisDisclosure.basisReconstructed : false,
    metricBasis: flagged ? basisDisclosure.metricBasis : (bullet.metricBasis || null),
    prepDocEntry,
    // Default-allow: a declared+flagged suggested metric goes into the DOCX
    // without admin confirm. If an isNewAdded bullet is itself unconfirmed,
    // the bullet itself is out (the invented-story gate is separate).
    docxEligible: flagged && (!bullet.isNewAdded || confirmed),
    adminFlag: {
      bulletId: bullet.bulletId || null,
      kind: flagged
        ? (declared.length > 0 ? 'suggested_metric' : 'suggested_baseline')
        : 'invented_metric_unflagged',
      metricStatus: 'suggested_unverified',
      addedMetrics: prepDocEntry.metrics,
      ...(flagged && basisDisclosure.basisMissing
        ? { basisMissing: true, basisReconstructed: true, metricBasis: basisDisclosure.metricBasis } : {}),
      action: flagged
        ? `Suggested metric added to DOCX by default and disclosed in the preparation document; verify/adjust with the candidate on the call. No confirmation gate blocks it.${basisDisclosure.basisMissing ? ' Writer basis was not stored: basis reconstructed by code and flagged basisMissing — verify real scope on the call.' : ''}`
        : 'New number appeared without addedMetrics/suggested_unverified declaration. Blocked from DOCX as an undeclared claim; declare it honestly or remove it.',
    },
  }
}

export function classifyMetrics(bullets = []) {
  return (bullets || []).map(classifyMetric)
}

/**
 * DOCX gate mirror: which rewritten bullets may enter a send-ready DOCX
 * under the default-allow policy (authority: confirmationRecord.js).
 * Sense-based woven missing skill (anchorScore >= 2 vs original) and
 * declared+flagged suggested metric go in BY DEFAULT, disclosed.
 * Blocked: senseless woven skill (no anchor), undeclared metric,
 * unconfirmed isNewAdded invented-story bullet.
 */
export function docxGate(bullets = [], { missingSkills = [], confirmedBulletIds = [] } = {}) {
  // Admin confirmation arrives as trusted caller input (bullet ids),
  // never as a stored flag on the bullet itself — a forged
  // confirmed:true in stored bulletAudit unlocks nothing.
  const confirmedIds = new Set((confirmedBulletIds || []).map(String))
  const missingSet = new Set((missingSkills || [])
    .map((s) => String(typeof s === 'string' ? s : (s?.keyword || s?.name || s?.skill || '')).toLowerCase().trim())
    .filter(Boolean))
  const eligibleIds = []
  const excluded = []
  const defaultAllowed = []
  const blockedSenseless = []
  const rows = (bullets || []).map((b, order) => {
    const confirmed = confirmedIds.has(String(b.bulletId || ''))
    const m = classifyMetric(b, { confirmed })
    const wovenMissing = [
      ...(Array.isArray(b.wovenMissingSkills) ? b.wovenMissingSkills : []),
      ...(Array.isArray(b.addedKeywords) ? b.addedKeywords.filter((k) => missingSet.has(String(k).toLowerCase().trim())) : []),
    ]
    const original = String(b.original || b.originalBullet || b.originalText || '')
    const rewritten = String(b.rewritten || b.rewrittenText || '')
    const senseless = wovenMissing.filter((kw) => !skillSense(kw, original).sense)
    const senseWoven = wovenMissing.filter((kw) => skillSense(kw, original).sense)
    // An admin-confirmed isNewAdded bullet is verified story; its woven
    // skills ride with that confirmation (no original to anchor to).
    const senselessBlocked = b.isNewAdded && confirmed ? [] : senseless
    const policyBlocked = m.policyBlockedMetrics || []
    const undeclaredMetric = m.level === 'suggested_unverified' && m.unflagged &&
      (m.undeclaredNewTokens || []).length > 0
    const eligible = m.docxEligible && (!b.isNewAdded || confirmed) && senselessBlocked.length === 0
    return {
      b, order, confirmed, m, original, rewritten, senseWoven,
      senselessBlocked, policyBlocked, undeclaredMetric, eligible,
    }
  })
  // Resume-wide result-% cap (v7): original/derived/admin-confirmed
  // claims consume slots first; declared suggested claims fill the
  // rest, strongest first. Excess bullets are excluded here (the
  // confirmationRecord gate strips instead) with the reason visible.
  let preservedCount = 0
  const capCandidates = []
  for (const r of rows) {
    if (r.b.isNewAdded && r.confirmed) {
      preservedCount += resultClaimTokensIn(r.rewritten).filter((c) => !c.scope).length
    } else if (r.eligible) {
      preservedCount += preservedResultClaimCount(r.original, r.rewritten)
      ;(Array.isArray(r.b.addedMetrics) ? r.b.addedMetrics : []).forEach((metric, i) => {
        const claim = declaredResultClaim(metric, r.rewritten)
        if (claim && !claim.scope) {
          capCandidates.push({
            key: `${r.order}:${i}`, row: r, metric, value: claim.value, order: r.order,
            metricBasis: r.b.metricBasis, metricVerify: r.b.metricVerify,
            metricDefend: r.b.metricDefend, metricInterviewQuestion: r.b.metricInterviewQuestion,
          })
        }
      })
    } else if (!r.b.isNewAdded) {
      // Excluded rewrite => original bullet renders, its claims count.
      preservedCount += resultClaimTokensIn(r.original).filter((c) => !c.scope).length
    }
  }
  const cap = allocateResultPercentCap({ preservedCount, candidates: capCandidates })
  const capDroppedByRow = new Map()
  for (const d of cap.dropped) {
    if (!capDroppedByRow.has(d.row)) capDroppedByRow.set(d.row, [])
    capDroppedByRow.get(d.row).push(d.metric)
  }
  for (const r of rows) {
    const { b, m, senseWoven, senselessBlocked, policyBlocked, undeclaredMetric } = r
    const capDropped = capDroppedByRow.get(r) || []
    if (r.eligible && capDropped.length === 0) {
      eligibleIds.push(b.bulletId || null)
      for (const kw of senseWoven) {
        defaultAllowed.push({ kind: 'keyword', bulletId: b.bulletId || null, skills: [kw], source: 'default_allow' })
      }
      if (m.level === 'suggested_unverified' && !m.unflagged) {
        defaultAllowed.push({ kind: 'metric', bulletId: b.bulletId || null, metrics: m.declaredNewTokens, source: 'default_allow',
          ...(m.basisMissing ? { basisMissing: true, basisReconstructed: true, metricBasis: m.metricBasis } : {}) })
      }
    } else {
      const reason = senselessBlocked.length > 0
        ? 'senseless_woven_skill_blocked'
        : (b.isNewAdded && !r.confirmed
          ? 'new_added_unconfirmed'
          : capDropped.length > 0 ? 'metric_cap_exceeded'
            : policyBlocked.length > 0 && !undeclaredMetric ? policyBlocked[0].reason
              : (undeclaredMetric ? 'undeclared_metric_blocked' : `metric_${m.level}`))
      excluded.push({
        bulletId: b.bulletId || null,
        reason,
        ...(senselessBlocked.length ? { wovenMissingSkills: senselessBlocked } : {}),
        ...(undeclaredMetric ? { undeclaredMetrics: m.undeclaredNewTokens } : {}),
        ...(policyBlocked.length ? { policyBlockedMetrics: policyBlocked } : {}),
        ...(capDropped.length ? { metricCapDropped: capDropped } : {}),
      })
      if (senselessBlocked.length > 0) {
        blockedSenseless.push({ kind: 'keyword', bulletId: b.bulletId || null, skills: senselessBlocked, reason })
      }
      if (undeclaredMetric) {
        blockedSenseless.push({ kind: 'metric', bulletId: b.bulletId || null, metrics: m.undeclaredNewTokens, reason: 'undeclared_metric_blocked' })
      }
      for (const p of policyBlocked) {
        blockedSenseless.push({ kind: 'metric', bulletId: b.bulletId || null, metrics: [p.metric], reason: p.reason })
      }
      if (capDropped.length > 0) {
        blockedSenseless.push({ kind: 'metric', bulletId: b.bulletId || null, metrics: capDropped, reason: 'metric_cap_exceeded' })
      }
    }
  }
  return {
    eligibleIds, excluded, defaultAllowed, blockedSenseless,
    policy: 'default_allow_disclosed',
    metricCap: {
      limit: cap.limit, preservedResultPercentCount: cap.preservedCount,
      suggestedSlots: cap.suggestedSlots, suggestedKeptCount: cap.kept.length,
      droppedByCap: cap.dropped.map((d) => ({
        bulletId: d.row.b.bulletId || null, metrics: [d.metric], reason: 'metric_cap_exceeded',
      })),
    },
  }
}

export default { classifyMetric, classifyMetrics, derivablePercents, docxGate, multiplierClaims }
