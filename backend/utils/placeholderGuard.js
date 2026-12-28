/**
 * Clean-resume placeholder guard (28 Dec 2026, bullet/metric audit lane).
 *
 * One definition for every lane that touches shipped bullet text:
 * claimCalibration strips, rewriteGuards errors for writer repair,
 * checklistAudit check 32 fails the final gate. Before this leaf the
 * three pattern lists drifted and numeric-slot placeholders shipped:
 * "Served X+ users", "Delivered in X weeks", "Accuracy reached
 * X percent", "Cut time by __%", "Improved by N%", "[insert %]".
 *
 * Dynamic rule, no candidate patches: a placeholder is a letter/slot
 * sitting in a NUMERIC position — bracketed slot, $X / X% / X+ / Xx,
 * X before a count/unit noun, or X after a quantity preposition
 * (by/of/in/for/to X ...). Legitimate X survives: Gen X, Model X,
 * Project X, X (Twitter), X-ray, 3X/10X multipliers (digit first),
 * multiplication "5 x 3", snake_case.
 */

const s = (v) => (typeof v === 'string' ? v : '')

// Count/unit nouns a placeholder number would quantify. The shape is
// "X <plural-or-unit noun>"; a name-context X (Gen/Model/Project X)
// is excluded by the lookbehind guard in the patterns below.
const COUNT_NOUN = '(?:users?|stakeholders?|customers?|clients?|members?|'
  + 'teams?|engineers?|people|reports?|dashboards?|records?|rows?|'
  + 'projects?|tickets?|cases?|claims?|orders?|requests?|queries|'
  + 'systems?|services?|components?|pages?|views?|jobs?|types?|'
  + 'defects?|bugs?|incidents?|applications?|bookings?|skus?|notes?|'
  + 'sprints?|hours?|days?|weeks?|months?|years?|minutes?|seconds?|'
  + 'percent|percentage|points?|dollars?|rupees?)'
// Name contexts where X is a name, not a number slot.
const NAME_CTX = '(?<!\\b(?:gen|model|project|series|iphone|galaxy|'
  + 'malcolm|space|brand|product|version)\\s)'

const PATTERNS = [
  // Bracketed / templated slots: [X], [insert %], [add metric],
  // {{users}}, [verify], <metric>, TBD, XXX, lorem, placeholder.
  /\[[^\]\n]*\b(?:x|insert|add|metric|todo|tbd|verify|placeholder)\b[^\]\n]*\]/gi,
  /\{\{[^}\n]+\}\}/g,
  /<\s*(?:metric|number|value|insert[^>\n]*)\s*>/gi,
  /\b(?:TBD|XXX|lorem(?:\s+ipsum)?|placeholder)\b/gi,
  // Slot symbols: __%, __ users, N%, $X, X%, XX%, X+, Xx multiplier.
  /\b_{2,}\s*(?:%|percent)?/g,
  /\bN\s*%/g,
  /\$\s*X\b/g,
  new RegExp(`${NAME_CTX}\\bX{1,3}\\s*%`, 'gi'),
  new RegExp(`${NAME_CTX}\\bX\\s*\\+`, 'gi'),
  /\bXx\b/g,
  // X quantifying a count/unit noun: "X users", "x hours",
  // "X percent", "X in 100" handled by preposition pattern below.
  new RegExp(`${NAME_CTX}\\b[Xx]\\s+${COUNT_NOUN}\\b`, 'gi'),
  // Quantity preposition + X: "by X", "team of X", "to X in 100",
  // "in X weeks" (noun pattern also catches), "of X." at clause end.
  new RegExp(`\\b(?:by|of|to|for|in|across|covering|about|around|over|under)\\s+${NAME_CTX}[Xx](?=\\s*(?:[,.;)]|$|\\s+(?:in|per|a|an|the)\\b))`, 'gi'),
]

/** Every placeholder occurrence in text: [{ raw, index }]. */
export function placeholderHits(input) {
  const t = s(input)
  if (!t) return []
  const hits = []
  const spans = []
  for (const re of PATTERNS) {
    re.lastIndex = 0
    for (const m of t.matchAll(re)) {
      const start = m.index
      const end = start + m[0].length
      // Multiplication / dimension guard: "5 x 3", "1920 x 1080" —
      // a digit on both sides is arithmetic, never a slot. The
      // patterns above cannot match those (x before a digit is not
      // a count noun), this is belt-and-braces for future patterns.
      if (/\d\s*$/.test(t.slice(0, start)) && /^\s*\d/.test(t.slice(end))) continue
      if (spans.some(([a, b]) => start < b && end > a)) continue
      spans.push([start, end])
      hits.push({ raw: m[0], index: start })
    }
  }
  return hits.sort((a, b) => a.index - b.index)
}

export const hasPlaceholder = (input) => placeholderHits(input).length > 0

/**
 * Remove placeholder phrases grammar-safely: the slot leaves with
 * its governing preposition and quantified noun where keeping them
 * would garble ("Delivered in X weeks" -> "Delivered", never
 * "Delivered in weeks"; "team of X engineers" -> "team", never
 * "team engineers"). Story words, digits and tools stay.
 */
export function stripPlaceholders(input) {
  let t = s(input)
  const before = t
  if (!t) return { text: t, changed: false }
  // Bracketed/templated slots first, with a governing preposition.
  t = t.replace(/\s*\b(?:by|of|to|for|in|across|covering)\s+\[[^\]\n]*\b(?:x|insert|add|metric|todo|tbd|verify|placeholder)\b[^\]\n]*\]/gi, '')
  t = t.replace(/\s*\[[^\]\n]*\b(?:x|insert|add|metric|todo|tbd|verify|placeholder)\b[^\]\n]*\]/gi, '')
  t = t.replace(/\s*\{\{[^}\n]+\}\}/g, '')
  t = t.replace(/\s*<\s*(?:metric|number|value|insert[^>\n]*)\s*>/gi, '')
  // "by __%" / "by N%" / "by X%" / "by $X" — preposition leaves too.
  t = t.replace(/\s*\b(?:by|of|to|for|about|around|over|under)\s+(?:_{2,}\s*%?|N\s*%|\$\s*X\b|X{1,3}\s*%|X\s*\+)/gi, '')
  t = t.replace(/\s*(?:_{2,}\s*%|N\s*%|\$\s*X\b|X{1,3}\s*%)/gi, '')
  // "in X weeks" / "for X users": preposition + slot + noun leaves.
  t = t.replace(new RegExp(`\\s*\\b(?:in|for|across|covering|over|within|by)\\s+${NAME_CTX}[Xx](?:\\s*\\+)?\\s+${COUNT_NOUN}\\b`, 'gi'), '')
  // "team of X engineers" -> "team"; "of X" at clause end -> gone.
  t = t.replace(new RegExp(`\\s*\\bof\\s+${NAME_CTX}[Xx](?:\\s*\\+)?(?:\\s+${COUNT_NOUN}\\b)?`, 'gi'), '')
  t = t.replace(/\s*\b[Xx]\s+(?:percent|percentage\s+points?)\b/gi, '')
  // Bare slot + noun: "Served X+ users" -> "Served users" is wrong
  // (served whom?); keep the noun as the object: "Served users".
  // The noun is real story, only the fake number leaves.
  t = t.replace(new RegExp(`\\b${NAME_CTX}[Xx](?:\\s*\\+)?\\s+(?=${COUNT_NOUN}\\b)`, 'gi'), '')
  // "to X in 100" -> "to fewer in 100" would invent; drop the slot
  // phrase whole: "Cut errors to X in 100" -> "Cut errors".
  t = t.replace(/\s*\b(?:to|by)\s+[Xx]\s+in\s+\d[\d,]*/gi, '')
  // Multiplier slot: "Grew revenue Xx" -> "Grew revenue".
  t = t.replace(/\s*\bXx\b/g, '')
  t = t.replace(/\s*\b(?:TBD|XXX)\b/gi, '')
  // Grammar repair: dangling preposition/conjunction at the end,
  // doubled spaces, space before punctuation, empty parens.
  t = t.replace(/\(\s*\)/g, '')
    .replace(/\s+([,.;:])/g, '$1')
    .replace(/([,;])\s*([.;])/g, '$2')
    .replace(/,\s*,/g, ',')
    .replace(/\s+\b(?:by|of|to|for|in|with|and|across|covering)\s*([.;]|$)/gi, '$1')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,;]+/, '')
    .trim()
  if (t && !/[.!?]$/.test(t) && /[.!?]$/.test(before.trim())) t += '.'
  return { text: t, changed: t !== before }
}

export default { placeholderHits, hasPlaceholder, stripPlaceholders }
