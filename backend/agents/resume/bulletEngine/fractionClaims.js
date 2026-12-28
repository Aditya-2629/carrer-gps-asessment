/**
 * Fraction result claims + metric-basis quality — shared leaf.
 *
 * Critic v8/D (23 Dec 2026) HIGH break: fraction-word result claims
 * ("cutting requests by one-third", "by a quarter", declared
 * "two-thirds" = 67%) bypassed the undeclared-metric gate, the
 * resume-wide cap AND the 50% suggested-size limit, because
 * classifyMetric only knew digit tokens + multiplier words and the
 * one hand-written "a third" pattern, while resultClaimTokensIn knew
 * a different hand-written fraction list. Two lists drift; this leaf
 * is the ONE tokenizer every lane (classifyMetric, resultClaimTokensIn,
 * declaredResultClaim, checkRewrite, section claims via
 * multiplierClaims) reads, so a fraction claim cannot be a result in
 * one lane and invisible in another.
 *
 * Result-context only: "first quarter review", "half-day workshop",
 * "third-party tool" and scope shares ("one-third of SKUs" with no
 * result verb) are calendar/scope words, not result claims. A
 * fraction becomes a claim when the sentence does result work with
 * it: "by/about/down <fraction>", "<fraction> fewer/less/faster/
 * reduction", a result verb governing it ("cutting effort for
 * one-third of reports" — scope-share disguise), or "down to
 * <fraction> of ..." (remaining share; the claim magnitude is the
 * complement, like the ratio lane's "down to 1 in 4" = 75%).
 *
 * Pure leaf: no imports, safe for rewriteGuards (which metricLadder
 * imports from) without a cycle.
 */

const NUMERATORS = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5,
  six: 6, seven: 7, eight: 8, nine: 9,
}
const DENOMINATORS = {
  half: 2, halves: 2, third: 3, thirds: 3, quarter: 4, quarters: 4,
  fifth: 5, fifths: 5, sixth: 6, sixths: 6, eighth: 8, eighths: 8,
  tenth: 10, tenths: 10,
}
const NUM_WORD = { 1: 'one', 2: 'two', 3: 'three', 4: 'four', 5: 'five', 6: 'six', 7: 'seven', 8: 'eight', 9: 'nine' }
const DEN_WORD = { 2: 'half', 3: 'third', 4: 'quarter', 5: 'fifth', 6: 'sixth', 8: 'eighth', 10: 'tenth' }

const FRACTION_TOKEN_RE = new RegExp(
  `\\b(a|an|one|two|three|four|five|six|seven|eight|nine)[-\\s]` +
  `(halves|half|thirds|third|quarters|quarter|fifths|fifth|sixths|sixth|eighths|eighth|tenths|tenth)\\b`,
  'gi')
// Bare "half" is a fraction claim only in result phrasing ("by half",
// "about half", "in half", "half fewer"); "half-day" never matches
// because the lookahead rejects a hyphenated compound tail.
const BARE_HALF_RE = /\bhalf\b(?![-\w])/gi

const QUALIFIER = '(?:about|around|roughly|nearly|almost|approximately|approx\\.?)'
const RESULT_VERB_RE =
  /\b(?:cut\w*|reduc\w*|drop\w*|lower\w*|slash\w*|decreas\w*|increas\w*|improv\w*|grew|grow\w*|rose|ris\w*|fell|fall\w*|shrank|shrink\w*|trim\w*|sav\w*|eliminat\w*|halv\w*|doubl\w*|tripl\w*|sped|speed\w*|boost\w*|lift\w*)\b[^,.;]{0,40}$/i

function claimLabel(num, den) {
  const denWord = DEN_WORD[den] + (num > 1 && den !== 2 ? 's' : den === 2 && num > 1 ? 'ves' : '')
  return `${NUM_WORD[num]}-${denWord}`
}

/**
 * Fraction result claims in a text, in order, one entry per textual
 * occurrence: [{ raw, label, family, value, index }]. label is the
 * canonical spelling ("a third" / "one third" -> "one-third"),
 * family is "num/den" so declaration matching is spelling-blind,
 * value is the result magnitude in percent (down-to remaining-share
 * phrasing returns the complement).
 */
// Round65: array text/basis String() se asal fraction/metric-basis fake — string-only.
export function fractionClaimsIn(text = '') {
  const clean = typeof text === 'string' ? text : ''
  if (!clean) return []
  const claims = []
  const spans = []
  const consider = (raw, index, num, den) => {
    if (!num || !den || num >= den) return
    const before = clean.slice(Math.max(0, index - 56), index)
    const after = clean.slice(index + raw.length, index + raw.length + 36)
    // Calendar / compound tails are never result claims.
    if (/^\s*[-–—]\s*(?:party|day|week|month|year|life|time)\b/i.test(after)) return
    if (den === 4 && /^\s+(?:review|results?|earnings|planning|close)\b/i.test(after) &&
        !new RegExp(`\\bby\\s+(?:${QUALIFIER}\\s+)?$`, 'i').test(before)) return
    const downTo = new RegExp(
      `\\b(?:down|reduced|cut|dropped|fell|shrunk)\\s+to\\s+(?:${QUALIFIER}\\s+)?$`, 'i').test(before) &&
      /^\s+of\b/i.test(after)
    const byContext = new RegExp(
      `\\b(?:by|down|up)\\s+(?:${QUALIFIER}\\s+)?$`, 'i').test(before) ||
      new RegExp(`\\b${QUALIFIER}\\s+$`, 'i').test(before) ||
      /\b(?:in|to)\s+$/i.test(before) && den === 2 && num === 1
    const afterContext =
      /^\s+(?:fewer|less|lower|more|higher|faster|quicker|reduction|drop|decrease|decline|increase|improvement|growth)\b/i.test(after)
    const verbContext = RESULT_VERB_RE.test(before)
    if (!downTo && !byContext && !afterContext && !verbContext) return
    const fracPct = Math.round((num / den) * 100)
    claims.push({
      raw, label: claimLabel(num, den), family: `${num}/${den}`,
      value: downTo ? 100 - fracPct : fracPct, index,
    })
    spans.push([index, index + raw.length])
  }
  for (const m of clean.matchAll(FRACTION_TOKEN_RE)) {
    consider(m[0], m.index, NUMERATORS[m[1].toLowerCase()], DENOMINATORS[m[2].toLowerCase()])
  }
  for (const m of clean.matchAll(BARE_HALF_RE)) {
    // Skip the "half" inside an already-matched "one-half".
    if (spans.some(([s, e]) => m.index >= s && m.index < e)) continue
    consider(m[0], m.index, 1, 2)
  }
  return claims.sort((a, b) => a.index - b.index)
}

/**
 * Parse an addedMetrics declaration that names a fraction, in any
 * spelling the writer uses: "about a third", "two-thirds",
 * "by one-third", "a quarter fewer", "three quarters". Returns
 * { label, family, value } or null. A bare declaration carries no
 * result context of its own, so it is judged against the bullet's
 * claim of the same family (down-to complement included) by callers.
 */
export function parseFractionDeclaration(metric = '') {
  const bare = (typeof metric === 'string' ? metric : '').trim().toLowerCase()
    .replace(/^(?:by\s+)?(?:about\s+|around\s+|roughly\s+|nearly\s+|almost\s+|approximately\s+|approx\.?\s+)?/, '')
    .replace(/\s+(?:fewer|less|lower|more|higher|faster|quicker|reduction|drop|decrease|increase)$/, '')
    .trim()
  const m = bare.match(
    /^(a|an|one|two|three|four|five|six|seven|eight|nine)[-\s](halves|half|thirds|third|quarters|quarter|fifths|fifth|sixths|sixth|eighths|eighth|tenths|tenth)$/)
  if (m) {
    const num = NUMERATORS[m[1]]
    const den = DENOMINATORS[m[2]]
    if (num && den && num < den) {
      return { label: claimLabel(num, den), family: `${num}/${den}`, value: Math.round((num / den) * 100) }
    }
    return null
  }
  if (bare === 'half') return { label: 'one-half', family: '1/2', value: 50 }
  return null
}

/**
 * Basis quality (critic v8/D MEDIUM-LOW): the old contract was a
 * bare >=20-char length check, so 21 repetitions of "a" justified a
 * suggested number. A real basis is a sentence fragment explaining
 * why the size fits: several distinct real words, mostly letters,
 * no filler tokens, no repeated-character/word stuffing. Thin but
 * real bases ("Rough guess from memory.") still pass — they score
 * lower in cap allocation instead of being blocked as junk.
 */
const FILLER_WORDS = new Set([
  'lorem', 'ipsum', 'dolor', 'asdf', 'qwerty', 'xxx', 'tbd', 'n/a',
  'placeholder', 'filler', 'test', 'testing', 'dummy', 'blah', 'abc',
])
export function isQualityMetricBasis(basis = '') {
  const text = typeof basis === 'string' ? basis.trim() : ''
  if (text.length < 20) return false
  const words = text.toLowerCase().match(/[a-z][a-z'-]*/g) || []
  if (words.length < 4) return false
  const contentWords = words.filter((w) => w.replace(/[^a-z]/g, '').length >= 3)
  if (new Set(contentWords).size < 3) return false
  if (words.some((w) => FILLER_WORDS.has(w))) return false
  // Repeated-word stuffing: one word dominating the basis.
  const counts = new Map()
  for (const w of words) counts.set(w, (counts.get(w) || 0) + 1)
  if (Math.max(...counts.values()) > Math.max(2, words.length / 2)) return false
  // Repeated-character stuffing ("aaaaaaaa...") inside any token.
  if (/(.)\1{4,}/.test(text.toLowerCase().replace(/\s+/g, ''))) return false
  const letters = (text.match(/[a-z]/gi) || []).length
  const nonSpace = text.replace(/\s+/g, '').length
  return nonSpace > 0 && letters / nonSpace >= 0.6
}

export default { fractionClaimsIn, parseFractionDeclaration, isQualityMetricBasis }
