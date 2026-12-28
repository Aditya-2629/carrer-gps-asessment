/**
 * Suggested-metric stripping for the DOCX confirmation gate.
 * Unconfirmed suggested-metric rewrite: remove the invented number
 * token and render the rewrite without it, instead of reverting to
 * the original bullet (which put past-tense bullets in a current
 * role — Sahil v2 critic, 22 Dec 2026). Fail closed (null) if the
 * number cannot be removed cleanly; caller then excludes the bullet.
 *
 * Critic round 22 Dec 2026: word-form metrics ("twenty-five percent",
 * "25 percent") bypassed the digit stripper and rendered verbatim.
 * Percent-form metrics now strip every percent expression, and any
 * surviving percent expression fails closed.
 *
 * Critic v8/D (23 Dec 2026) MEDIUM: the strip rendered broken lines
 * to the DOCX-bound text — range "2-3 hours" stripped only the "2"
 * ("saving roughly -3 hours"), fraction strip left "cutting requests
 * by about.", scope-disguise percent left "Cutting effort for of
 * reports". Now: ranges strip whole, fraction claims strip by
 * family with their by/about lead-in, dangling qualifiers clean up
 * for every metric kind, and a post-strip grammar check fails
 * closed (null) on any broken remnant so the caller reverts to the
 * candidate's original bullet instead of rendering a torn line.
 */
import { cleanStripGarble, hasStripGarble } from '../utils/stripGarble.js'
import {
  fractionClaimsIn, parseFractionDeclaration,
} from '../agents/resume/bulletEngine/fractionClaims.js'
const WORD_NUMBER = '(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)(?:[-\\s](?:one|two|three|four|five|six|seven|eight|nine))?'
const PERCENT_EXPR_RE = new RegExp(`\\b(\\d[\\d,.]*|${WORD_NUMBER})\\s*(?:%|percent\\b)`, 'gi')
const WORD_VALUES = { one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,twenty:20,thirty:30,forty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90,hundred:100 }
const percentValueOf = (expr) => {
  const m = String(expr || '').trim().toLowerCase().match(/^([\d,.]+|[a-z][a-z\s-]*?)\s*(?:%|percent)?$/)
  if (!m) return null
  if (/^[\d,.]+$/.test(m[1])) return Number(m[1].replace(/,/g, ''))
  const parts = m[1].split(/[-\s]+/).filter(Boolean)
  // Round53: 'constructor' in WORD_VALUES inherited true tha.
  if (parts.some((p) => !Object.prototype.hasOwnProperty.call(WORD_VALUES, p))) return null
  let total = 0
  for (const p of parts) total = p === 'hundred' ? (total || 1) * 100 : total + WORD_VALUES[p]
  return total
}
// Remove only percent expressions carrying the suggested value, so a
// legit original percent elsewhere in the bullet survives.
const stripPercentValue = (text, metric) => {
  const target = percentValueOf(metric)
  return text.replace(PERCENT_EXPR_RE, (whole, numPart) =>
    (target === null || percentValueOf(numPart) === target) ? '' : whole)
}

// Phrase pattern with hyphen/space flexibility between every part:
// "one-third" must match "one third" and vice versa (the old pattern
// deleted hyphens, so "one-third" searched for "onethird" and the
// claim survived the strip). Fold words keep their optional hyphen.
const phrasePattern = (phrase) => String(phrase).trim().toLowerCase()
  .split(/[\s-]+/).filter(Boolean)
  .map((w) => w.replace(/fold$/, '[-\\s]?fold'))
  .join('[-\\s]+')

// Post-strip grammar gate: a torn remnant fails closed (null) and
// the caller reverts to the original bullet. Clean strips only.
function stripGrammarBroken(out, addedMetrics) {
  if (hasStripGarble(out)) return true // verify13 torn hyphen/possessive/article
  if (!out || out.split(/\s+/).filter(Boolean).length < 3) return true
  if (/(^|\s)[-–—]\d/.test(out)) return true // orphan range tail "-3 hours"
  if (/\d\s*[-–—]\s*([,.;:]|$)/.test(out)) return true
  // Double prepositions: "Cutting effort for of reports".
  if (/\b(?:for|of|by|to|with|from|in|on|at)\s+(?:of|for|by|to|with|from)\b/i.test(out)) return true
  // Dangling qualifier/preposition at clause end: "by about."
  if (/\b(?:by|about|around|roughly|approximately|nearly|almost|for|of|to|with|from)\s*([,.;:]|$)/i.test(out)) return true
  // Qualifier left governing nothing: "saving roughly of weekly
  // prep", "saving roughly hours of prep".
  if (/\b(?:roughly|about|around|nearly|almost)\s+of\b/i.test(out)) return true
  // Lane D 28 Dec: "by roughly 60% for weekly" stripped to
  // "by roughly for weekly" shipped — qualifier governing a
  // preposition is torn, fail closed.
  if (/\b(?:by\s+)?(?:roughly|about|around|nearly|almost|approximately)\s+(?:for|with|in|on|at|to|from|across|weekly|daily|monthly)\b/i.test(out)) return true
  if (/\b(?:roughly|about|around|nearly|almost)\s+(?:hours?|days?|weeks?|minutes?|months?|years?|extracts?)\b/i.test(out)) return true
  // Comparative claim gutted its clause: "making prep twice as
  // fast" -> "making prep." A <=3-word final clause after removing
  // a comparative is a fragment, not a bullet ending.
  const comparativeStripped = (addedMetrics || []).some((m) =>
    /twice\s+as|times\s+(?:faster|more|higher)|\b(?:fewer|less)\b/i.test(String(m || '')))
  if (comparativeStripped) {
    const finalClause = out.split(/[,;]/).pop().trim()
    if (finalClause.split(/\s+/).filter(Boolean).length <= 3) return true
  }
  return false
}

export function stripSuggestedMetrics(text, addedMetrics = []) {
  // Round53: text array String() se asal bullet, metrics string
  // char-char / object crash, metric true 'true' shabd strip karta
  // tha. Sirf asal string text + array of string/number metrics;
  // garbage metric par fail-closed (null), bullet exclude hoga.
  if (typeof text !== 'string' || !Array.isArray(addedMetrics)) return null
  const metrics = []
  for (const metric of addedMetrics) {
    if (typeof metric === 'string' && metric.trim()) metrics.push(metric)
    else if (typeof metric === 'number' && Number.isFinite(metric)) metrics.push(String(metric))
    else return null
  }
  let out = text
  for (const metric of metrics) {
    const raw = metric
    if (/%|percent/i.test(raw)) {
      out = stripPercentValue(out, raw)
      continue
    }
    // Fraction claims strip by family with their lead-in, whatever
    // spelling the declaration used: metric "one-third" removes
    // "by about a third" whole, leaving a clean clause.
    const fracFamily = parseFractionDeclaration(raw)?.family
    if (fracFamily) {
      const claim = fractionClaimsIn(out).find((f) => f.family === fracFamily)
      if (claim) {
        const leadIn = out.slice(0, claim.index)
          .match(/\b(?:by\s+)?(?:about\s+|around\s+|roughly\s+|nearly\s+|almost\s+)?$/i)
        const start = claim.index - (leadIn ? leadIn[0].length : 0)
        out = out.slice(0, start) + out.slice(claim.index + claim.raw.length)
      }
      continue
    }
    // Ranges strip whole: "2-3 hours" must never leave "-3 hours".
    const token = raw.match(/\$?\d[\d,.]*(?:\s*[-–—]\s*\d[\d,.]*)?\s*(?:%|\+|k|m|x)?/i)?.[0]?.trim()
    if (!token) {
      // Multiplier / fraction phrases have no digit: "doubled",
      // "two-fold", "in half", "five times" must strip as phrases,
      // otherwise an undeclared claim renders verbatim (critic).
      const phrase = raw.trim().toLowerCase()
      // Verb multipliers ("and doubled throughput") cannot strip
      // cleanly — removing the verb breaks the sentence, so fail
      // closed and let the caller exclude/drop the sentence.
      if (/^(?:doubled|doubling|double|tripled|tripling|triple|quadrupled|halved|halving|halve)$/.test(phrase)) {
        return null
      }
      if (/^[a-z][a-z\s-]*$/.test(phrase)) {
        const pat = phrasePattern(phrase)
        out = out.replace(new RegExp(`\\b${pat}\\b\\s*`, 'gi'), '')
      }
      continue
    }
    const esc = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*')
    out = out.replace(new RegExp(`\\b${esc}\\s*`, 'i'), '')
  }
  // A stripped percent must not leave a dangling qualifier behind:
  // "cutting rework by about 25%" -> "cutting rework", never
  // "cutting rework by about." (metric-cap strip, v7).
  // Dangling-qualifier cleanup for every metric kind, not just
  // percents: "cutting requests by about." -> "cutting requests".
  out = out
    // Round53: "cutting effort by 25% weekly" strip ke baad
    // "effort by weekly" torn line bachta tha — dangling by hatao.
    .replace(/\s+\bby\s+(?=(?:weekly|daily|monthly|annually|yearly|across)\b)/gi, ' ')
    .replace(/\s+\bby\s+(?:about|around|roughly|approximately|approx\.?|nearly|almost)?\s*(?=[,.;:]|$)/gi, '')
    .replace(/\s+\b(?:about|around|roughly|approximately|approx\.?|nearly|almost)\s*(?=[,.;:]|$)/gi, '')
  out = cleanStripGarble(out.replace(/\s{2,}/g, ' ').replace(/\s+([,.;:])/g, '$1').trim())
  for (const metric of metrics) {
    const raw = metric
    if (/%|percent/i.test(raw)) {
      const target = percentValueOf(raw)
      const surviving = [...out.matchAll(PERCENT_EXPR_RE)]
        .some((m) => target === null || percentValueOf(m[1]) === target)
      if (surviving) return null
    }
    const num = raw.match(/\d[\d,.]*/)?.[0]
    if (num && new RegExp(`(^|[^\\d])${num.replace(/\./g, '\\.')}([^\\d]|$)`).test(out)) return null
    if (!num && !/%|percent/i.test(raw)) {
      const phrase = raw.trim().toLowerCase()
      if (/^[a-z][a-z\s-]*$/.test(phrase)) {
        const pat = phrasePattern(phrase)
        if (new RegExp(`\\b${pat}\\b`, 'i').test(out)) return null
      }
    }
  }
  // A surviving fraction claim of a stripped family fails closed.
  for (const metric of metrics) {
    const family = parseFractionDeclaration(metric)?.family
    if (family && fractionClaimsIn(out).some((f) => f.family === family)) return null
  }
  if (stripGrammarBroken(out, metrics)) return null
  return out || null
}

export default { stripSuggestedMetrics }
