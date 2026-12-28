// Round68: array/object garbage asal text nahi — string-only guard.
const s68=(v)=>typeof v==='string'?v:''
// Baseline metric — Aditya decision, 27 Dec 2026 IST 02:52:
// bring the baseline BACK, implement it well. Without-baseline
// Claude average 6.75, baseline-v2 6.5 — the score was not the baseline
// fault; the blind judge chose baseline 100% (7.65 vs 7.42);
// Claude itself is asking for the starting value of the percent.
// (It was removed at 02:31 because of pattern/fake-feel.)
// Conditions for bringing it back: cap 3/resume, math error 0%
// (the strict checkBaselineMath), vary the wording but keep the line straight
// and clear — not every bullet alike with "from about X to about Y",
// and no convoluted language either. Baseline strong-but-defendable,
// a clear causal link on a big jump (Darshan fill rate 60->81 type).
// In prep, a per-bullet suggested_baseline please-check/
// swap/defend disclosure is mandatory.

const PERCENT_RE = /(\d+(?:\.\d+)?)\s*%/g
// Improvement claim word — a percent alone is not vague
// (95% Lighthouse score, 99% accuracy is a level, not an improvement).
const IMPROVEMENT_RE = /\b(improv\w*|increas\w*|reduc\w*|cut|down|drop\w*|rose|rise|risen|up|gain\w*|lift\w*|shorten\w*|faster|lower\w*|higher|saved?|savings?|efficiency|turnaround|adoption|accuracy improved|fell|fall\w*|declin\w*|sped|accelerat\w*|boost\w*|growth|grew)\b/i
// A baseline already exists: from X to Y, X -> Y, X hours to Y hours (also the Hindi 'se' form),
// "from 8 hours to 4", "8 to 4 hours", the word baseline, before/after
// with both numbers.
const BASELINE_PATTERNS = [
  /\bfrom\s+(?:about\s+|roughly\s+|~\s*)?[\d$][\d,.]*\s*(?:%|hours?|hrs?|days?|weeks?|minutes?|mins?|seconds?|secs?|k|m|million|thousand)?(?:\s+(?:of\s+\w+|a\s+\w+|per\s+(?:\w+\s+)?\w+|in\s+every\s+\d+\s+\w+))?\s+to\s+(?:about\s+|roughly\s+|under\s+|~\s*)?[\d$]/i,
  /[\d$][\d,.]*\s*(?:%|hours?|hrs?|days?|weeks?|minutes?|mins?)?\s*(?:→|->|–|—)\s*[\d$]/,
  /\b\d+(?:\.\d+)?\s*(?:hours?|hrs?|days?|weeks?|minutes?|mins?)\s+(?:to|se)\s+(?:about\s+)?\d/i,
  /\bbaseline\b/i,
  /\bbefore\b[^.]*\d[^.]*\bafter\b/i,
  /\b\d+(?:\.\d+)?\s*%\s*(?:of\s+\w+\s+)?(?:to|se)\s+(?:about\s+)?\d+(?:\.\d+)?\s*%/i,
  // Varied straight wording is also a baseline (02:52): X before,
  // Y now / X earlier, Y now / down to Y from X / Y now against X.
  // Verify7: count-noun pair "about 50 booking errors earlier,
  // about 40 now" — the noun phrase between number and
  // before/earlier must not blind detection (it made the sized
  // pair fail its own gate as "still vague", so no baseline and
  // the writer's fragment declarations shipped phantom).
  /[\d][\d,.]*\s*(?:%|hours?|hrs?|days?|weeks?|minutes?|mins?|seconds?|secs?)?(?:\s+(?:a|per)\s+\w+|\s+of\s+\w+|\s+\w+(?:\s+\w+)?)?\s+(?:before|earlier)\s*[,;—-]\s*(?:about\s+)?[\d][\d,.]*[^.;]{0,24}?\bnow\b/i,
  /\b(?:down|up)\s+to\s+(?:about\s+)?[\d][\d,.]*[^.;]{0,40}?\bfrom\s+(?:about\s+)?[\d]/i,
  /[\d][\d,.]*\s*(?:%|hours?|days?|minutes?)?\s+now\b[^.;]{0,24}?\bagainst\s+(?:about\s+)?[\d]/i,
]
// Level percent: score/accuracy/compliance level, not an improvement.
const LEVEL_RE = /\b(score|accuracy|compliance|uptime|coverage|pass rate|precision|recall)\b/i

// Detection: an improvement percent without before-after = vague.
// rewriteGuards gives a vague_percent_baseline review on this
// (the strongest bullet first, inside the cap of 3/resume).
export function detectVaguePercent(bullet) {
  const text = s68(bullet).replace(/\*\*/g, '')
  const percents = [...text.matchAll(PERCENT_RE)].map((m) => Number(m[1]))
  if (!percents.length) return { vague: false, percents: [], reason: 'no_percent' }
  // One pair definition: extractBaselinePair owns every shape
  // (from-to, before-now, down-to-from, bare per-cycle pair);
  // BASELINE_PATTERNS stays for arrow/word-baseline shapes the
  // extractor does not size. Two lists drifting made a real
  // "(about 20 per cycle to about 13)" baseline read vague.
  if (extractBaselinePair(text)
      || BASELINE_PATTERNS.some((re) => re.test(text))) {
    return { vague: false, percents, reason: 'baseline_present' }
  }
  if (!IMPROVEMENT_RE.test(text)) {
    return { vague: false, percents, reason: 'level_percent' }
  }
  // "accuracy improved 40%" is an improvement; "95% accuracy" is a level.
  if (LEVEL_RE.test(text) && !/\b(improv\w*|increas\w*|rose|up|lift\w*|gain\w*)\b/i.test(text)) {
    return { vague: false, percents, reason: 'level_percent' }
  }
  return { vague: true, percents, reason: 'percent_without_baseline' }
}

export const BASELINE_WRITER_RULE = `BASELINE RULE (27 Dec 2026 IST 02:52, Aditya decision — suggested baseline is BACK, implement it well): a candidate percent with no starting value ("efficiency rose 40%") reads vague, so on at most 3 such bullets per resume — the strongest ones — add a justified before-after baseline sized around the candidate's own percent. The percent itself never changes; you only size the pair around it, strong but defendable: not so small the point looks weak, not so large it looks dangerous in an interview. Use the original bullet's own time/scale first; never invent a new event, outcome or ownership to carry the pair. Every added baseline is declared for the prep document (suggested_baseline entry: original bullet, we added this baseline, basis, please check, swap in your real number, how to defend it) — it is a suggested size, never a verified fact. WORDING: vary the shape so no two bullets read alike, but keep every line plain and easy to follow — rotate simple forms like "about 10 days before, about 7 now", "down to about 8 in every 100 bookings from about 10", "(about 2.5 seconds before, about 1.5 now)", "about 50 a month earlier, about 30 now", "from about 20 per cycle to about 13"; at most ONE bullet per resume may use the "from about X to about Y" form, and never stack two baseline clauses in one bullet. No convoluted phrasing to hide the pattern — a straight line a recruiter reads in one pass. BIG JUMPS need a clear causal link in the same bullet: if the pair is a large move (fill rate about 60% to about 81% type), say plainly how the work caused it (what the flags/checks let people do before the number moved), so the jump does not hang in the air. MATH IS READER ARITHMETIC, ZERO ERROR: percent = change divided by before, whatever the direction word is (8 days to 5 days is a 37.5% cut, NOT "sped up 60%"; 10 days to 7 days is a 30% cut, NOT "efficiency up 40%"; 12 days to 10 days is a 16.7% cut, NOT 15% — if the pair implies 16.7%, either the claim says 17% or the pair is sized to the claim, e.g. about 13 days to about 11 for 15%). Code gate checkBaselineMath enforces this and errors on mismatch. Percent-to-percent pairs: write the change as percentage points ("accuracy up 15 percentage points — about 68% before, about 83% now") or label it relative ("up 22% relative — about 68% before, about 83% now") — never a bare "up 22%" next to a percent-to-percent pair. A baseline the candidate's original already carries is preserved exactly and does not count against the cap of 3.`

// suggested_baseline prep entry (27 Dec 2026 IST 02:52, back):
// ONE entry for every added baseline — original bullet, we added
// this baseline, basis, please check, swap, defend.
// It goes with the existing basis/defence/swap/verify, not a separate
// duplicate section.
export function buildBaselinePrepEntry({ bulletId, originalBullet, rewrittenBullet, baseline, basis } = {}) {
  if (!bulletId || typeof baseline!=='string' || !baseline) return null
  return {
    bulletId,
    kind: 'suggested_baseline',
    status: 'default_allowed_disclosed',
    metric: baseline,
    metrics: [baseline],
    originalBullet: s68(originalBullet),
    rewrittenBullet: s68(rewrittenBullet),
    metricBasis: s68(basis) || `Baseline "${baseline}" was added by us, sized around the own percent of the candidate — this is a suggested size, not a verified fact.`,
    basisMissing: !s68(basis).trim(),
    metricVerify: `Please check: does "${baseline}" match your real before-after or not? If you have your real number, swap it in; if not, confirm whether this size is defendable or not.`,
    metricInterviewQuestion: `Your resume says ${baseline} — what was the starting point, over what period, and how was it measured?`,
    metricDefend: `Explain the before value, the after value, the period and the source behind "${baseline}"; if the real numbers differ, swap them in — the percent stays the candidate's own.`,
    question: `Please confirm: baseline "${baseline}" was added by us; please check and swap in your real number if it is different.`,
  }
}

// Check a baseline consistent with the percent: the before/after ratio must
// match the percent (tolerance for rounding).
export function baselineConsistent({ percent, before, after, direction }) {
  if (![percent, before, after].every((n) => Number.isFinite(n) && n > 0)) return false
  const implied = Math.abs(after - before) / before * 100
  return Math.abs(implied - percent) <= Math.max(0.6, percent * 0.03)
}

// Baseline math gate (27 Dec 2026 IST, Claude baseline-zip result):
// Darshan "sped up by roughly 60%, PO cycle 8 days to 5" and
// Deepanjan "efficiency rose 40%, cycle 10 days to 7" — by speed /
// efficiency math they were right (8/1.6=5, 10/1.4=7), but the reader
// reads the percent as a time/count cut: 8->5 = 37.5% less,
// 10->7 = 30% less. Claude caught both, the score dropped. The rule is now
// enforced in code, not only in the prompt: if both percent + before-after
// are present, the math will be the reader one — if it went down,
// (before-after)/before; if it went up, (after-before)/before —
// whatever the direction word (faster/efficiency/shorter) is.
const UNIT_SECONDS = { second: 1, sec: 1, minute: 60, min: 60, hour: 3600, hr: 3600, day: 86400, week: 604800 }
const unitOf = (s) => {
  const m = s68(s).toLowerCase().match(/\b(seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weeks?)\b/)
  return m ? m[1].replace(/s$/, '') : null
}

// Extract the before-after pair from a bullet: "from about 8 days to about 5",
// "from 35% of teams to 56%", "from 10 in every 100 bookings to 8",
// "from 4 hours to under 90 minutes", "(from 8 hours to 4 hours)".
export function extractBaselinePair(bullet) {
  const text = s68(bullet).replace(/\*\*/g, '')
  // Try every "from" one by one: a bullet also has an earlier "data from
  // 6+ source systems" kind of from; that stretched the real baseline
  // pair long and swallowed the claim inside the pair
  // (Haswanth discrepancies case). A real pair is short —
  // if the before part is longer than 45 characters, it is not a pair.
  for (const fromMatch of text.matchAll(/\bfrom\s+/gi)) {
    const rest = text.slice(fromMatch.index)
    const m = rest.match(/^from\s+(.+?)\s+to\s+(?:about\s+|roughly\s+|under\s+|~\s*)?([\d][\d,.]*)\s*(%|seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weeks?)?/i)
    if (!m || m[1].length > 45) continue
    const beforeNum = m[1].match(/([\d][\d,.]*)/)
    if (!beforeNum) continue
    let before = Number(beforeNum[1].replace(/,/g, ''))
    let after = Number(m[2].replace(/,/g, ''))
    const beforeUnit = unitOf(m[1])
    const afterUnit = m[3] && m[3] !== '%' ? unitOf(m[3]) : beforeUnit
    if (beforeUnit && afterUnit && UNIT_SECONDS[beforeUnit] && UNIT_SECONDS[afterUnit]) {
      before *= UNIT_SECONDS[beforeUnit]
      after *= UNIT_SECONDS[afterUnit]
    }
    if (!(before > 0) || !(after > 0)) continue
    return { before, after, pairText: m[0], percentPair: /%/.test(m[1]) && m[3] === '%', rawBefore: Number(beforeNum[1].replace(/,/g, '')), rawAfter: Number(m[2].replace(/,/g, '')), beforeUnit, afterUnit }
  }
  // Varied straight wording (27 Dec 2026 IST 02:52): the pair does not come
  // only in "from X to Y" — "about 10 days before, about 7
  // now", "about 50 a month earlier, about 30 now", "down to
  // about 8 in every 100 bookings from about 10", "(about 2.5
  // seconds before, about 1.5 now)". The math gate, the cap count and
  // prep detection all have to catch this form too, otherwise
  // as soon as the wording varies, the gate will go blind.
  const NUM = '([\\d][\\d,.]*)'
  const UNIT = '(seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weeks?|%)?'
  const varied = [
    // X before/earlier, Y now
    { re: new RegExp(`(?:about\\s+|roughly\\s+|~\\s*)?${NUM}\\s*${UNIT}(?:\\s+\\w+){0,6}?\\s+(?:before|earlier)\\s*[,;—-]\\s*(?:about\\s+|roughly\\s+|~\\s*)?${NUM}\\s*${UNIT}(?:\\s+\\w+)?\\s+now\\b`, 'i'), swap: false },
    // down/up to Y ... from X; "to about 13 days from about 20"
    // Verify7 count-noun: "down to about 40 booking errors from
    // about 50" — noun phrase between after-number and "from".
    { re: new RegExp(`\\b(?:down|up)\\s+to\\s+(?:about\\s+|roughly\\s+|~\\s*)?${NUM}\\s*${UNIT}(?:\\s+in\\s+every\\s+\\d+\\s+\\w+|\\s+(?:a|per)\\s+\\w+|\\s+\\w+(?:\\s+\\w+)?)?\\s+from\\s+(?:about\\s+|roughly\\s+|~\\s*)?${NUM}\\s*${UNIT}`, 'i'), swap: true },
    { re: new RegExp(`\\bto\\s+(?:about\\s+|roughly\\s+|~\\s*)?${NUM}\\s*${UNIT}(?:\\s+\\w+(?:\\s+\\w+)?)?\\s+from\\s+(?:about\\s+|roughly\\s+|~\\s*)?${NUM}\\s*${UNIT}`, 'i'), swap: true },
    // Y now, against X earlier/before
    { re: new RegExp(`(?:about\\s+|roughly\\s+|~\\s*)?${NUM}\\s*${UNIT}\\s+now\\b[^.;]{0,24}?\\bagainst\\s+(?:about\\s+|roughly\\s+|~\\s*)?${NUM}\\s*${UNIT}`, 'i'), swap: true },
    // Bare pair, no from/down-to (28 Dec bullet/metric audit lane):
    // the writer rule itself teaches "about 20 per cycle to about
    // 13" and "down to about 8 in every 100 bookings from about
    // 10", but "(about 20 per cycle to about 13)", "(10 days to
    // 7 days)", "(about 60% to about 81%)" and "(about 8 in every
    // 100 bookings from about 10)" extracted NO pair — math, cap
    // count and prep detection all went blind on those shapes.
    // A unit/%/per/in-every anchor is required, so date ranges
    // ("2020 to 2023"), clock ranges ("9 to 5") and count ranges
    // ("2 to 3 dashboards") never read as baselines.
    { re: new RegExp(`(?:about\\s+|roughly\\s+|~\\s*)?${NUM}\\s*(%|seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weeks?)(?:\\s+\\w+)?\\s+to\\s+(?:about\\s+|roughly\\s+|under\\s+|~\\s*)?${NUM}\\s*${UNIT}`, 'i'), swap: false },
    { re: new RegExp(`(?:about\\s+|roughly\\s+|~\\s*)?${NUM}\\s+(?:per|a|an)\\s+\\w+(?:\\s+\\w+)?\\s+to\\s+(?:about\\s+|roughly\\s+|~\\s*)?${NUM}\\b`, 'i'), swap: false, noUnits: true },
    { re: new RegExp(`(?:about\\s+|roughly\\s+|~\\s*)?${NUM}\\s+in\\s+every\\s+\\d+\\s+\\w+\\s+from\\s+(?:about\\s+|roughly\\s+|~\\s*)?${NUM}\\b`, 'i'), swap: true, noUnits: true },
  ]
  for (const { re, swap, noUnits } of varied) {
    const m = text.match(re)
    if (!m) continue
    let first = Number(m[1].replace(/,/g, ''))
    let second = Number((noUnits ? m[2] : m[3]).replace(/,/g, ''))
    const firstUnit = !noUnits && m[2] && m[2] !== '%' ? unitOf(m[2]) : null
    const secondUnit = !noUnits && m[4] && m[4] !== '%' ? unitOf(m[4]) : firstUnit
    const beforeUnit = swap ? secondUnit : firstUnit
    const afterUnit = swap ? firstUnit : secondUnit
    let before = swap ? second : first
    let after = swap ? first : second
    const rawBefore = before
    const rawAfter = after
    if (beforeUnit && afterUnit && UNIT_SECONDS[beforeUnit] && UNIT_SECONDS[afterUnit]) {
      before *= UNIT_SECONDS[beforeUnit]
      after *= UNIT_SECONDS[afterUnit]
    }
    if (!(before > 0) || !(after > 0)) continue
    return { before, after, pairText: m[0], percentPair: !noUnits && m[2] === '%' && (m[4] === '%' || !m[4]), rawBefore, rawAfter, beforeUnit, afterUnit }
  }
  return null
}

// Tolerance (27 Dec 2026 IST 02:31, made strict): the old
// max(3pp, 8% of the claim) had passed the Sanjana case —
// KPI cycle 12 days to 10 = 16.7% cut, claim 15%, difference 1.7pp.
// The reader does the math on the printed numbers, so:
//  - Exact claim (no roughly/about with the claim): tolerance
//    max(0.6pp, 3% of the claim). 0.6pp is only room to round the implied
//    value to an integer (37.5 -> "38%", 16.7 -> "17%");
//    3% is the scale of that same rounding on a big claim. Sanjana
//    16.7 vs 15 (difference 1.7pp > 0.6) will now be caught.
//  - Qualified claim ("roughly/about/around/approximately/nearly
//    60%", "~60%"): tolerance max(2.6pp, 5% of the claim). Reason:
//    a qualified claim is usually rounded to the nearest 5,
//    its max rounding error is 2.5pp — "roughly 60%, 8 to 3"
//    (implied 62.5, difference 2.5) and "roughly 40%, 8 to 5"
//    (implied 37.5, difference 2.5) is correct rounding, not wrong;
//    do not catch it. 2.6 is a little breathing room above that 2.5.
//  - "about" with the pair numbers (from about 12 to about 10) does
//    NOT raise the tolerance: it comes like a template in every bullet,
//    and that was exactly the Sanjana case — the reader
//    still does the math on the printed 12/10 and gets 16.7.
//    A qualifier works only when it sits directly before
//    the claim percent.
const QUALIFIER_RE = /(roughly|about|around|approximately|approx\.?|nearly|~)\s*$/i

export function checkBaselineMath(bullet) {
  const text = s68(bullet).replace(/\*\*/g, '')
  const pair = extractBaselinePair(text)
  if (!pair) return { ok: true, issues: [], reason: 'no_pair' }
  const { before, after } = pair
  const implied = Math.abs(after - before) / before * 100
  const ppDiff = Math.abs(after - before)
  const issues = []

  // Percentage-points claim ("up 15 percentage points, from 68% to
  // 83%"): it is not a percent claim, but its math will also be checked —
  // it must match ppDiff, tolerance the same exact one (0.6pp).
  const ppClaim = text.match(/(\d+(?:\.\d+)?)\s*(?:percentage[- ]points?|pp\b)/i)
  if (ppClaim && pair.percentPair) {
    const claim = Number(ppClaim[1])
    if (Math.abs(ppDiff - claim) > 0.6) {
      issues.push({
        kind: 'percentage_points_mismatch',
        claimPercent: claim, before, after,
        impliedPercent: Math.round(implied * 10) / 10,
        correctPercent: Math.round(ppDiff * 10) / 10,
        fix: `Percentage-points mismatch: claim ${claim} percentage points but ${before}% to ${after}% is ${Math.round(ppDiff * 10) / 10} percentage points. Fix exactly one number: change the claim to ${Math.round(ppDiff * 10) / 10} percentage points, or keep the candidate's original pair and drop the points claim. Touch nothing else.`,
      })
    }
    return { ok: issues.length === 0, issues, pair, impliedPercent: Math.round(implied * 10) / 10 }
  }

  // The own percents of the pair (35% -> 56%) are not claims; after removing the pair,
  // the remaining percents are the claims.
  // A bullet can have two separate claims (Haswanth: accuracy
  // 22% with a pair, inventory 18% separate) — only the claim closest to the pair
  // is its claim; do not match the rest with the pair.
  const pairAt = text.indexOf(pair.pairText)
  const claimMatches = [...text.matchAll(PERCENT_RE)]
    .filter((x) => x.index < pairAt || x.index >= pairAt + pair.pairText.length)
    .map((x) => ({
      value: Number(x[1]),
      index: x.index,
      qualified: QUALIFIER_RE.test(text.slice(Math.max(0, x.index - 16), x.index)),
      // "22% relative" is clear; a bare "22%" with a percent-pair is
      // ambiguous (the check below).
      relativeLabelled: /^\s*relative\b/i.test(text.slice(x.index + x[0].length, x.index + x[0].length + 16))
        || /\brelative\s+(?:increase|rise|gain|improvement)\s+(?:of\s+)?$/i.test(text.slice(Math.max(0, x.index - 32), x.index)),
      dist: Math.min(Math.abs(x.index - pairAt), Math.abs(x.index - (pairAt + pair.pairText.length))),
    }))
    .sort((a, b) => a.dist - b.dist)
  if (!claimMatches.length) {
    // Fraction/multiplier claim beside a pair ("cut errors by half
    // (about 20 per cycle to about 13)" = 35%, not half) is the
    // same reader-math fault with no % sign — gate it too.
    const frac = text.match(/\bby\s+(?:about\s+|roughly\s+)?(half|a\s+half|a\s+third|one[-\s]third|two[-\s]thirds|a\s+quarter|one[-\s]quarter|three[-\s]quarters)\b/i)
    const mult = text.match(/\b(halved|doubled|tripled|quadrupled)\b/i)
    const fracValue = frac
      ? { half: 50, 'a half': 50, 'a third': 100 / 3, 'one third': 100 / 3,
          'one-third': 100 / 3, 'two thirds': 200 / 3, 'two-thirds': 200 / 3,
          'a quarter': 25, 'one quarter': 25, 'one-quarter': 25,
          'three quarters': 75, 'three-quarters': 75 }[frac[1].toLowerCase().replace(/\s+/g, ' ')]
      : mult ? { halved: 50, doubled: 100, tripled: 200, quadrupled: 300 }[mult[1].toLowerCase()]
      : null
    if (fracValue && Math.abs(implied - fracValue) > Math.max(2.6, fracValue * 0.05)) {
      issues.push({
        kind: 'baseline_math_mismatch',
        claimPercent: Math.round(fracValue * 10) / 10, before, after,
        impliedPercent: Math.round(implied * 10) / 10,
        correctPercent: Math.round(implied),
        fix: `Baseline math mismatch: claim "${(frac || mult)[0]}" (about ${Math.round(fracValue)}%) but before-to-after math is about ${Math.round(implied)}%. Fix exactly one: state the percent the pair implies (about ${Math.round(implied)}%), or resize the pair to the fraction claim. Touch nothing else.`,
      })
      return { ok: false, issues, pair, impliedPercent: Math.round(implied * 10) / 10 }
    }
    return { ok: true, issues: [], reason: 'no_claim_percent', pair }
  }
  const claim = claimMatches[0]

  // Percent-to-percent ambiguity (Haswanth type: 68% -> 83%):
  // a bare "up 22%" can also look like percentage-points to the reader
  // (the real pp difference is 15, relative is 22% — both readings are close
  // to each other, so the confusion is real). Code catches it when
  // both readings are within 10pp; if they are farther apart (35% -> 56%,
  // relative 60% vs 21pp), the printed claim itself tells that it is
  // relative, and the gate will not give a false-positive. The writer rule asks for a
  // pp/relative label on every percent-pair; the gate gives an error only on
  // close ambiguity.
  if (pair.percentPair && !claim.relativeLabelled
      && Math.abs(implied - claim.value) <= Math.max(0.6, claim.value * 0.03)
      && Math.abs(implied - ppDiff) <= 10) {
    issues.push({
      kind: 'ambiguous_percent_pair',
      claimPercent: claim.value, before, after,
      impliedPercent: Math.round(implied * 10) / 10,
      correctPercent: Math.round(ppDiff * 10) / 10,
      fix: `Ambiguous percent pair: bare "${claim.value}%" next to ${before}% to ${after}% reads as percentage points too (the points change is ${Math.round(ppDiff * 10) / 10}). Rewrite the claim exactly one way, touch nothing else: "${Math.round(ppDiff * 10) / 10} percentage points, from about ${before}% to about ${after}%", or label it "${claim.value}% relative".`,
    })
    return { ok: false, issues, pair, impliedPercent: Math.round(implied * 10) / 10 }
  }

  const tolerance = claim.qualified
    ? Math.max(2.6, claim.value * 0.05)
    : Math.max(0.6, claim.value * 0.03)
  if (Math.abs(implied - claim.value) > tolerance) {
    // Say the correct after in the own scale of the candidate (days not
    // in seconds): math on rawBefore, the same unit.
    const rawBefore = pair.rawBefore ?? before
    const correctAfter = after < before ? rawBefore * (1 - claim.value / 100) : rawBefore * (1 + claim.value / 100)
    // On a percent-pair, if the claim equals the pp difference, also give the
    // correct pp form in the fix ("up 15%" on 68->83 is actually
    // 15 percentage points).
    const ppHint = pair.percentPair
      ? ` Or write it as "${Math.round(ppDiff * 10) / 10} percentage points" (that is the points change from ${before}% to ${after}%).`
      : ''
    issues.push({
      kind: 'baseline_math_mismatch',
      claimPercent: claim.value,
      before, after,
      impliedPercent: Math.round(implied * 10) / 10,
      correctPercent: Math.round(implied),
      correctAfter: Math.round(correctAfter * 10) / 10,
      fix: `Baseline math mismatch: claim ${claim.value}% but before-to-after is about ${Math.round(implied)}% (${after < before ? 'cut' : 'rise'}). The reader reads the percent as a time/count ${after < before ? 'cut' : 'rise'}, not as speed/efficiency math. Fix exactly one: change the claim to about ${Math.round(implied)}%, or change the after value to about ${Math.round(correctAfter * 10) / 10} (same unit/scale as before).${ppHint} Touch nothing else, keep the point strong and defendable.`,
    })
  }
  return { ok: issues.length === 0, issues, pair, impliedPercent: Math.round(implied * 10) / 10 }
}

// ---- Deterministic baseline insertion (28 Dec verify6) -------------
// Writer omission left vague_percent_baseline reviews on the shipped
// bullets (30% release turnaround, 40% latency) with no baseline and
// no prep disclosure. Code now inserts a defendable baseline for an
// ORIGINAL percent claim lacking one, cap 3/resume (writer-added
// baselines count against the cap; a candidate's own pair does not),
// varied plain wording, reader math exact (checkBaselineMath gate on
// the result — a pair that fails the gate is never inserted), and
// suggestedBaseline/baselineBasis set so the existing prep entry
// (buildBaselinePrepEntry) discloses please-check/swap/defend.
// Unsafe to size (no time/count/rate noun to anchor the pair, or a
// percent outside 3-90) = explicit baselineFlag, never silent, and
// the percent itself never changes.
const BASELINE_TIME_NOUNS = [
  [/\b(latency|response time|load time|page load|query time|retrieval)\b/i, 'seconds', [2.5, 5, 10, 4, 2, 8, 20]],
  [/\b(turnaround|cycle time|lead time)\b/i, 'days', [10, 20, 5, 8, 4, 15, 30]],
  [/\b(time|duration|wait|delay|processing|reporting cycle|release)\b/i, 'days', [10, 20, 5, 8, 4, 15]],
]
// Verify7: phrase first — "appointment booking errors" sizes as
// "booking errors", never the bare modifier "booking" (the writer's
// "(down to about 40 booking from about 50)" garble).
const BASELINE_COUNT_NOUNS = /\b(booking errors?|errors?|defects?|tickets?|incidents?|claims?|bookings?|orders?|reports?|queries|requests?|cases?|bugs?|failures?|complaints?|applications?)\b/i
const BASELINE_RATE_NOUNS = /\b(rate|adoption|coverage|accuracy|fill|conversion|retention|compliance|uptime|utilization|utilisation)\b/i
const BASELINE_DOWN_RE = /\b(reduc\w*|cut|down|drop\w*|lower\w*|shorten\w*|faster|fell|fall\w*|declin\w*|saved?|savings?|less)\b/i
const BASELINE_UP_RE = /\b(increas\w*|improv\w*|lift\w*|rose|rise|risen|gain\w*|boost\w*|higher|growth|grew|accelerat\w*|sped)\b/i

const fmtBaselineNum = (n) => String(Math.round(n * 10) / 10)
// Pair sized around the percent with exact reader math: pick a
// before value whose after lands on a clean number (<=1 decimal).
function baselinePairFor(percent, direction, befores) {
  for (const before of befores) {
    const after = direction === 'down'
      ? before * (1 - percent / 100) : before * (1 + percent / 100)
    if (after <= 0) continue
    if (Math.abs(after * 10 - Math.round(after * 10)) < 0.01
      && Math.round(after * 10) / 10 !== before)
      return { before, after: Math.round(after * 10) / 10 }
  }
  return null
}
// Varied plain shapes, rotated by insertion index so no two bullets
// read alike; at most the rotation reaches the down-to form once.
function baselineClause({ before, after, unit, noun }, shape) {
  const b = fmtBaselineNum(before); const a = fmtBaselineNum(after)
  const u = unit ? ` ${unit}` : ''
  const n = noun ? ` ${noun}` : ''
  switch (shape % 4) {
    case 1: return `about ${b}${u}${n} earlier, about ${a} now`
    case 2: return after < before
      ? `down to about ${a}${u}${n} from about ${b}`
      : `up to about ${a}${u}${n} from about ${b}`
    case 3: return `about ${b}${u}${n} before, about ${a}${u} now`
    default: return `about ${b}${u}${n} before, about ${a} now`
  }
}

// ---- Verify14 duplicate truncated baseline (Lane A, 28 Dec) -------
// Shipped exp_002_b04: "...errors by 20% (down to about 40 booking
// errors from about 50) (down to about 40 booking errors from ),
// including frameworks as part of this work." The writer left a
// truncated baseline parenthetical (dangling "from", no before
// value); it does not register as a baseline pair, so the percent
// still read vague and code inserted a complete baseline right
// beside the fragment — duplicate_phrase gate error. Contract:
// a truncated baseline fragment (dangling from/to/about/against,
// or "earlier, about" with no after value) is stripped/replaced,
// never kept beside a complete or code-inserted baseline; an
// already-merged full + truncated duplicate dedupes to exactly
// one complete baseline, surrounding clauses (the weave tail)
// and the candidate percent/numbers kept. Only baseline-shaped
// dangling fragments are touched, a fragment carrying a complete pair is
// never stripped, and two DIFFERENT complete baselines/metrics
// are never eaten (identical adjacent complete parentheticals
// dedupe to one, unless the candidate original itself carried
// that clause twice). No strip = byte-identical text returned.
const TRUNCATED_BASELINE_CONTENT_RE = /^(?:baseline\s*:\s*)?(?:(?:down|up)\s+to\s+(?:about\s+|roughly\s+|~\s*)?\d[\d,.]*[^()]{0,60}?\bfrom\s*(?:about|roughly|~)?|(?:down|up)\s+from\s+(?:about\s+|roughly\s+|~\s*)?\d[\d,.]*[^()]{0,60}?\bto\s*(?:about|roughly|~)?|from\s+(?:about\s+|roughly\s+|~\s*)?\d[\d,.]*[^()]{0,60}?\bto\s*(?:about|roughly|~)?|(?:about\s+|roughly\s+|~\s*)?\d[\d,.]*[^()]{0,60}?\b(?:before|earlier)\s*[,;]?\s*(?:about|roughly|~)?|(?:about\s+|roughly\s+|~\s*)?\d[\d,.]*[^()]{0,40}?\bnow\s*[,;]?\s*against\s*(?:about|roughly|~)?)$/i
// Bare / unclosed form: same dangling shapes ending right before
// punctuation or end of bullet ("...20% down to about 40 booking
// errors from , including frameworks..."). A complete pair can
// never match: after the connector a number follows, not
// punctuation, and the segment cannot cross a comma/paren.
const TRUNCATED_BASELINE_BARE_RE = /(?:\(\s*)?\b(?:baseline\s*:\s*)?(?:(?:down|up)\s+to\s+(?:about\s+|roughly\s+|~\s*)?\d[\d,.]*[^,.;()]{0,60}?\bfrom\s*(?:about|roughly|~)?|(?:down|up)\s+from\s+(?:about\s+|roughly\s+|~\s*)?\d[\d,.]*[^,.;()]{0,60}?\bto\s*(?:about|roughly|~)?|from\s+(?:about\s+|roughly\s+|~\s*)?\d[\d,.]*[^,.;()]{0,60}?\bto\s*(?:about|roughly|~)?|(?:about\s+|roughly\s+|~\s*)?\d[\d,.]*[^,.;()]{0,60}?\b(?:before|earlier)\s*,\s*(?:about|roughly|~)?|(?:about\s+|roughly\s+|~\s*)?\d[\d,.]*[^,.;()]{0,40}?\bnow\s*,?\s*against\s*(?:about|roughly|~)?)\s*\)?\s*(?=[,.;]|$)/gi
const normalizeBaselineClause = (s) => s68(s).toLowerCase()
  .replace(/\s+/g, ' ').trim().replace(/[.,;]+$/, '')

export function stripTruncatedBaselineFragments(text, original = '') {
  const src = s68(text)
  if (!src) return { text: src, stripped: [] }
  let out = src
  const stripped = []
  const origNorm = normalizeBaselineClause(original)
  for (let pass = 0; pass < 8; pass += 1) {
    let changed = false
    // Closed truncated parenthetical: "(down to about 40 booking
    // errors from )" — whole parenthetical goes, weave tail stays.
    out = out.replace(/\(([^()]*)\)/g, (whole, content) => {
      const c = content.trim().replace(/[.,;]+$/, '').trim()
      if (c.length > 90 || !TRUNCATED_BASELINE_CONTENT_RE.test(c)
        || extractBaselinePair(c)) return whole
      stripped.push(whole.trim()); changed = true; return ''
    })
    // Bare / unclosed truncated clause before punctuation/end.
    out = out.replace(TRUNCATED_BASELINE_BARE_RE, (whole) => {
      if (whole.trim().length > 110) return whole
      stripped.push(whole.trim()); changed = true; return ''
    })
    // Adjacent identical COMPLETE baseline parentheticals (writer
    // + code both inserted the same clause): keep the first only.
    const parens = [...out.matchAll(/\(([^()]*)\)/g)]
    for (let i = 1; i < parens.length; i += 1) {
      const prev = parens[i - 1]; const cur = parens[i]
      const gap = out.slice(prev.index + prev[0].length, cur.index)
      if (!/^\s*(?:,\s*)?$/.test(gap)) continue
      const a = normalizeBaselineClause(prev[1])
      if (!a || a !== normalizeBaselineClause(cur[1]) || a.length > 90
        || !extractBaselinePair(prev[1])) continue
      // Candidate-own: original itself carried the clause twice.
      if (origNorm && origNorm.split(a).length - 1 >= 2) continue
      out = out.slice(0, prev.index + prev[0].length)
        + out.slice(cur.index + cur[0].length)
      stripped.push(cur[0].trim()); changed = true; break
    }
    if (!changed) break
    // Punctuation/spacing cleanup only on a bullet we stripped:
    // "(full) (trunc), including" -> "(full), including", nested
    // "((trunc))" leaves no empty "()" behind.
    out = out.replace(/\(\s*\)/g, '').replace(/\s{2,}/g, ' ')
      .replace(/\s+([,.;:!?])/g, '$1').replace(/([,;])\s*[,;]+/g, '$1')
      .replace(/\(\s*[,;]\s*/g, '(').replace(/\s*[,;]\s*\)/g, ')')
      .replace(/^[\s,;]+/, '').trim()
  }
  return { text: stripped.length ? out : src, stripped }
}
const truncatedBaselineFlag = (bulletId, stripped) => ({
  bulletId: bulletId || null,
  kind: 'duplicate_truncated_baseline_stripped',
  action: `Truncated/duplicate baseline fragment ${stripped.slice(0, 3).map((f) => `"${f}"`).join(', ')}${stripped.length > 3 ? ` (+${stripped.length - 3} more)` : ''} was stripped before shipping so it never sits beside a complete or code-inserted baseline; the percent and surrounding clauses were kept. Admin: check the bullet carries exactly one complete suggested baseline (or the explicit unsafe/cap flag) before sending.` })
const truncatedBaselineAction = (bulletId, stripped) =>
  `duplicate-truncated-baseline-stripped:${bulletId || null}:${String(stripped[0] || '').replace(/[;\n\r]+/g, ' ')}${stripped.length > 1 ? ` (+${stripped.length - 1} more)` : ''}`

export function planDeterministicBaseline(bullet = {}, shape = 0) {
  const rewrittenRaw = s68(bullet.rewritten || bullet.rewrittenText || bullet.text)
  const original = s68(bullet.original || bullet.originalText)
  if (!rewrittenRaw || bullet.isNewAdded) return null
  // Verify14: plan on the fragment-stripped text, so the sized
  // clause replaces the writer's truncated parenthetical instead
  // of landing beside it. Strip failure = unsafe, never insert
  // blind beside a fragment we could not remove.
  let rewritten
  try {
    rewritten = stripTruncatedBaselineFragments(rewrittenRaw, original).text
  } catch {
    return { unsafe: true,
      percent: [...rewrittenRaw.matchAll(PERCENT_RE)]
        .map((m) => Number(m[1]))[0],
      reason: 'truncated baseline fragment could not be stripped safely' }
  }
  const vague = detectVaguePercent(rewritten)
  if (!vague.vague) return null
  // Original percent claims only: a suggested percent the writer
  // added gets no code-sized baseline stacked on it.
  const origPercents = new Set([...original.matchAll(PERCENT_RE)]
    .map((m) => Number(m[1])))
  const percent = vague.percents.find((p) => origPercents.has(p))
  if (percent === undefined)
    return { unsafe: true, percent: vague.percents[0],
      reason: 'percent is not an original candidate claim' }
  if (percent < 3 || percent > 90)
    return { unsafe: true, percent,
      reason: `percent ${percent}% is outside the defendable 3-90 sizing band` }
  const pctAt = rewritten.indexOf(`${percent}%`)
  const window = rewritten.slice(Math.max(0, pctAt - 90), pctAt + 90)
  let unit = ''; let noun = ''; let befores = null; let kind = ''
  for (const [re, u, bs] of BASELINE_TIME_NOUNS) {
    if (re.test(window)) { unit = u; befores = bs; kind = 'time'; break }
  }
  if (!kind && BASELINE_COUNT_NOUNS.test(window)) {
    noun = window.match(BASELINE_COUNT_NOUNS)[1].toLowerCase()
    befores = [50, 20, 100, 40, 25, 10]; kind = 'count'
  }
  if (!kind && BASELINE_RATE_NOUNS.test(window)) {
    unit = '%'; befores = [50, 40, 60, 25, 20]; kind = 'rate'
  }
  if (!kind)
    return { unsafe: true, percent,
      reason: 'no time/count/rate noun near the percent to anchor a defendable pair' }
  const direction = kind === 'time'
    ? 'down'
    : BASELINE_DOWN_RE.test(window) && !BASELINE_UP_RE.test(window)
      ? 'down' : 'up'
  const pair = baselinePairFor(percent, direction, befores)
  if (!pair || (kind === 'rate' && pair.after > 100))
    return { unsafe: true, percent,
      reason: `no clean before-after pair sizes exactly around ${percent}%` }
  const clause = baselineClause({ ...pair, unit, noun }, shape)
  // Insert as a parenthetical right after the percent claim; a
  // percent-pair (rate) claim is labelled relative so the reader
  // cannot misread it as percentage points.
  let text = rewritten
  let insertAt = pctAt + `${percent}%`.length
  // "30% reduction in monthly release turnaround" — the pair sits
  // after the noun phrase, not between percent and noun.
  const nounTail = text.slice(insertAt).match(
    /^\s+(?:reduction|increase|improvement|decrease|drop|rise|lift|gain|cut)\s+(?:in|of|to)\s+[^,.;]+?(?=\s*(?:,|;|\.|$|\s+and\b))/i)
  if (nounTail) insertAt += nounTail[0].length
  const relative = kind === 'rate'
    && !/^\s*relative\b/i.test(text.slice(insertAt, insertAt + 16))
    ? ' relative' : ''
  text = `${text.slice(0, insertAt)}${relative} (${clause})${text.slice(insertAt)}`
  // Math gate on the exact result; never insert a failing pair.
  const math = checkBaselineMath(text)
  if (!math.ok || detectVaguePercent(text).vague)
    return { unsafe: true, percent,
      reason: `sized pair failed the baseline math gate (${math.issues[0]?.kind || 'still vague'})` }
  return { text, clause, percent, direction, kind, pair }
}

/**
 * Apply deterministic baselines to final bullets (idempotent).
 * Returns { bullets, inserted: [{bulletId, clause, percent}],
 * flags: [{bulletId, kind, action}], actions: [string] } — flags
 * cover both inserted (prep disclosure pointer) is via
 * suggestedBaseline, and unsafe cases explicitly. Input bullets
 * are not mutated.
 */
export function applyDeterministicBaselines(bullets = [], { cap = 3 } = {}) {
  const list = (Array.isArray(bullets) ? bullets : [])
    .map((b) => (b && typeof b === 'object' ? { ...b } : b))
  const inserted = []
  const flags = []
  const actions = []
  // Verify14 pre-pass, before cap counting and before any insert:
  // strip writer truncated baseline fragments / adjacent duplicate
  // complete clauses, so a code-sized baseline replaces the
  // fragment and an already-merged full + truncated duplicate
  // dedupes to one — even on bullets that already carry a pair
  // (the main loop below skips those). Per-bullet guard: a strip
  // failure flags and skips insertion on that bullet only, never
  // inserts blind beside the fragment, other bullets still run.
  const stripFailed = new Set()
  for (const b of list) {
    if (!b || typeof b !== 'object' || b.isNewAdded) continue
    try {
      const prevText = s68(b.rewritten || b.rewrittenText || b.text)
      if (!prevText) continue
      const deduped = stripTruncatedBaselineFragments(prevText,
        s68(b.original || b.originalText))
      if (!deduped.stripped.length) continue
      b.rewritten = deduped.text
      if (typeof b.rewrittenText === 'string'
        && (!b.rewrittenText || b.rewrittenText === prevText))
        b.rewrittenText = deduped.text
      if (typeof b.text === 'string' && b.text === prevText)
        b.text = deduped.text
      actions.push(truncatedBaselineAction(b.bulletId, deduped.stripped))
      flags.push(truncatedBaselineFlag(b.bulletId, deduped.stripped))
    } catch (err) {
      stripFailed.add(b)
      actions.push(`duplicate-truncated-baseline-guard-degraded:${b.bulletId || null}`)
      flags.push({ bulletId: b.bulletId || null,
        kind: 'duplicate_truncated_baseline_guard_degraded',
        action: `Truncated-baseline strip failed on this bullet (${err?.message || err}); no code baseline was inserted beside a possible fragment — admin, check the bullet for a duplicate/truncated baseline by hand before sending.` })
    }
  }
  // Writer/code baselines already declared count against the cap; a
  // pair the candidate's original already carries does not.
  let used = list.filter((b) => {
    if (!b || typeof b !== 'object') return false
    if (s68(b.suggestedBaseline).trim()) return true
    const pair = extractBaselinePair(s68(b.rewritten))
    if (!pair || extractBaselinePair(s68(b.original))) return false
    // Percent-anchored only; migration/version from-to pairs and
    // candidate-own numbers do not consume the baseline cap.
    const origNums = new Set(metricNumbersOf(s68(b.original)))
    return /\d+(?:\.\d+)?%/.test(s68(b.rewritten))
      && !(origNums.has(String(pair.rawBefore))
        && origNums.has(String(pair.rawAfter)))
  }).length
  let shape = used
  for (const b of list) {
    if (!b || typeof b !== 'object' || b.isNewAdded) continue
    if (stripFailed.has(b)) continue
    if (extractBaselinePair(s68(b.rewritten))) continue
    // Stale declaration: a fix round rewrote the bullet and lost the
    // pair, but suggestedBaseline stayed — prep would defend a
    // baseline that is not in the text. Clear and re-plan.
    if (s68(b.suggestedBaseline).trim()) {
      b.suggestedBaseline = ''; b.baselineBasis = ''
    }
    const plan = planDeterministicBaseline(b, shape)
    if (!plan) continue
    if (plan.unsafe) {
      b.baselineFlag = { kind: 'vague_percent_baseline_unsafe',
        percent: plan.percent, reason: plan.reason }
      flags.push({ bulletId: b.bulletId || null,
        kind: 'vague_percent_baseline_unsafe',
        action: `Percent claim ${plan.percent}% has no baseline and code could not size a defendable pair (${plan.reason}); no baseline was invented. Admin: ask the candidate for the real before-after or accept the bare percent.` })
      continue
    }
    if (used >= cap) {
      b.baselineFlag = { kind: 'vague_percent_baseline_cap',
        percent: plan.percent, reason: `baseline cap ${cap}/resume reached` }
      flags.push({ bulletId: b.bulletId || null,
        kind: 'vague_percent_baseline_cap',
        action: `Percent claim ${plan.percent}% has no baseline; the ${cap}-per-resume baseline cap is already used, so no further baseline was added. Admin: swap in the candidate's real before-after if this bullet matters more.` })
      continue
    }
    const prevRewritten = s68(b.rewritten)
    b.rewritten = plan.text
    if (typeof b.rewrittenText === 'string'
      && (!b.rewrittenText || b.rewrittenText === prevRewritten))
      b.rewrittenText = plan.text
    if (typeof b.text === 'string' && b.text === prevRewritten)
      b.text = plan.text
    b.suggestedBaseline = plan.clause
    b.baselineBasis = `Baseline "${plan.clause}" was added by us, sized around the candidate's own ${plan.percent}% claim (percent unchanged, reader math exact: change divided by before). This is a suggested size, not a verified fact — please check, swap in the real before-after, and defend the starting point, period and source.`
    delete b.baselineFlag
    used += 1; shape += 1
    inserted.push({ bulletId: b.bulletId || null, clause: plan.clause,
      percent: plan.percent, kind: plan.kind })
  }
  return { bullets: list, inserted, flags, actions }
}

// ---- Verify7 shipped-metric reconciliation (Lane A, 28 Dec) --------
// Verify7 shipped faults, all on the FINAL bullet list after every
// lane had run: baseline pair numbers flagged invented/unflagged
// (exp_001_b08 "about 7 days", exp_002_b02 "about 1.5" blocked in
// prep), a truncated tail ", with about 10." on exp_001_b08,
// declared metrics 8 vs in-text 5 (exp_002_b04 "40 booking" /
// "about 50" and proj_001_b02 "70 validation checks" declared but
// absent from the shipped text), and the same "35K+ users" claim
// on exp_002_b06 + exp_002_b09 (declared "35K+ users served" vs
// "35K", so exact-string dedup missed it). Root causes: writer /
// critic declared baseline HALVES as addedMetrics fragments, later
// lanes stripped the pair clause but kept the declaration (or wove
// the fragment back as a dangling tail), and no final pass made
// declaration == shipped text. This pass runs on the exact shipped
// bullets, after every repair lane, before gates/prep/DOCX:
//  1. truncated dangling tail (", with about 10.") stripped, never
//     shipped; an unclosed baseline parenthetical stripped too.
//  2. a baseline pair in the text (not in the original) becomes
//     the suggestedBaseline declaration + basis (prep-disclosed,
//     please-check/swap/defend via buildBaselinePrepEntry);
//     baseline-half fragment declarations leave addedMetrics.
//     A pair failing checkBaselineMath is stripped + flagged —
//     the candidate percent never changes to rescue bad math.
//  3. declared metric absent from shipped text: declaration
//     removed + admin flag (prep never defends a phantom number;
//     the number was not in the shipped resume, so no USP text
//     is lost). Declared count == in-text count after this pass.
//  4. duplicate metric claim across bullets (canonical number +
//     unit, context nouns overlap or one side bare): first claim
//     kept, later declaration + appended clause stripped + flag.
//  5. remaining vague original percents get the deterministic
//     baseline (cap 3, math-gated) or an explicit unsafe/cap flag.
// Idempotent; input bullets are not mutated.
const metricNumbersOf = (s) => [...s68(s).replace(/,/g, '')
  .matchAll(/\d+(?:\.\d+)?/g)].map((m) => m[0])
const metricPresentLocal = (metric, text) => {
  const m = s68(metric).trim()
  const t = s68(text)
  if (!m || !t) return false
  if (t.toLowerCase().includes(m.toLowerCase())) return true
  const core = m.replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*([kKmMbB%]|\+)?/)
  if (!core) return false
  const flat = t.replace(/,/g, '').toLowerCase()
  const escNum = core[1].replace(/\./g, '\\.')
  const suffix = (core[2] || '').toLowerCase()
  if (suffix === 'k' || suffix === 'm' || suffix === 'b')
    return new RegExp(`\\b${escNum}\\s*${suffix}\\b`).test(flat)
      || flat.includes(`${core[1]}${suffix}`)
  if (suffix === '%') return new RegExp(`\\b${escNum}\\s*%`).test(flat)
  if (suffix === '+') return new RegExp(`\\b${escNum}\\+`).test(flat)
  return new RegExp(`\\b${escNum}\\b`).test(flat)
}
const METRIC_STOP = new Set(['about', 'roughly', 'with', 'per', 'the',
  'and', 'served', 'saved', 'earlier', 'before', 'now', 'from', 'down',
  'up', 'to', 'in', 'of', 'a', 'an', 'monthly', 'per-month'])
const metricContextNouns = (metric) => new Set(s68(metric).toLowerCase()
  .replace(/[^a-z\s-]/g, ' ').split(/[\s-]+/)
  .filter((w) => w.length >= 3 && !METRIC_STOP.has(w))
  .map((w) => w.replace(/(ing|ed|es|s)$/, '')))
const metricCoreKey = (metric) => {
  const core = s68(metric).replace(/,/g, '')
    .match(/(\d+(?:\.\d+)?)\s*([kKmMbB%]|\+)?/)
  return core ? `${core[1]}${(core[2] || '').toLowerCase()}` : null
}
// Verify8 crash: building the duplicate-clause number pattern by
// string surgery on the core (core.replace(/([kmb%+])$/,
// '\s*$1\+?')) turned core "1000+" into /\b1000\s*+\+?/ —
// "Nothing to repeat" — and killed the writer. Build the pattern
// from parsed parts instead: dot escaped, thousands commas
// optional ("1,000+" == "1000+"), suffix escaped per kind:
// "+" -> \s*\+, "%" -> \s*%, k/m/b -> \s*k\+? (etc).
// Mirror of rewriteCritic.metricCorePattern — keep in sync.
export function metricCorePattern(core) {
  const m = String(core || '').match(/^(\d+(?:\.\d+)?)([kmb%+])?$/i)
  if (!m) return null
  const [intPart, decPart] = m[1].split('.')
  const numRe = decPart
    ? `${intPart.split('').join(',?')}\\.${decPart}`
    : intPart.split('').join(',?')
  const suffix = (m[2] || '').toLowerCase()
  const suffixRe = suffix === '+' ? '\\s*\\+'
    : suffix === '%' ? '\\s*%'
    : suffix ? `\\s*${suffix}\\+?` : ''
  return `\\b${numRe}${suffixRe}(?![\\d])`
}
const sameMetricClaim = (a, b) => {
  const ka = metricCoreKey(a); const kb = metricCoreKey(b)
  if (!ka || ka !== kb) return false
  const na = metricContextNouns(a); const nb = metricContextNouns(b)
  if (!na.size || !nb.size) return true
  return [...na].some((w) => nb.has(w))
}
// Strip an appended tail clause carrying `numberRe` (", serving
// 35K+ users." / "; 70 validation checks ..."). Only a trailing
// clause after , or ; — original sentence structure is untouched.
function stripAppendedClause(text, numberRe) {
  const tail = new RegExp(
    `[,;]\\s*[^,;.]*${numberRe}[^,;.]*\\.?\\s*$`, 'i')
  if (!tail.test(text)) return { text, stripped: false }
  let t = text.replace(tail, '').trim()
  if (t && !/[.!?]$/.test(t)) t += '.'
  return { text: t, stripped: true }
}

function reconcileShippedMetricsInner(bullets = [], { cap = 3 } = {}) {
  const list = (Array.isArray(bullets) ? bullets : [])
    .map((b) => (b && typeof b === 'object' && !Array.isArray(b)
      ? { ...b, addedMetrics: Array.isArray(b.addedMetrics)
          ? [...b.addedMetrics] : [] }
      : b))
  const flags = []
  const actions = []
  const flag = (bulletId, kind, action) =>
    flags.push({ bulletId: bulletId || null, kind, action })

  for (const b of list) {
    if (!b || typeof b !== 'object' || Array.isArray(b)) continue
    // Verify8 guard isolation: exception restores this bullet
    // as shipped + admin flag; other bullets still reconcile.
    const snapshot = { ...b, addedMetrics: [...b.addedMetrics] }
    const flagsBefore = flags.length
    const actionsBefore = actions.length
    try {
      const original = s68(b.original || b.originalText)
      let text = s68(b.rewritten || b.rewrittenText || b.text)
      if (!text) continue
      const prevText = text

      // 1a) Verify14 duplicate truncated baseline: writer fragment
      // "(down to about 40 booking errors from )" beside a complete
      // (code-inserted) baseline, or alone before the step-5 insert.
      // Strip/dedupe to exactly one complete baseline first, weave
      // tail and percent kept, admin flag + action recorded; the
      // declaration step below then declares the surviving clause.
      const deduped = stripTruncatedBaselineFragments(text, original)
      if (deduped.stripped.length) {
        text = deduped.text
        actions.push(truncatedBaselineAction(b.bulletId, deduped.stripped))
        const f = truncatedBaselineFlag(b.bulletId, deduped.stripped)
        flag(f.bulletId, f.kind, f.action)
      }

      // 1) Truncated tails: ", with about 10." (bare number, no noun)
      // and an unclosed digit parenthetical at the end. A tail with a
      // real noun (", serving 35K+ users.") is a clause, not a tail.
      for (let guard = 0; guard < 3; guard += 1) {
        const bareTail = text.match(
          /[,;]\s*(?:with|covering|reaching|achieving|delivering|surfacing|backed by|serving)?\s*(?:about\s+|roughly\s+)?(\d+(?:\.\d+)?)\s*(%|[kKmM]\+?|\+)?\s*\.?\s*$/)
        const unitTail = !bareTail && text.match(
          /[,;]\s*(?:with|covering|reaching|serving)?\s*(?:about\s+|roughly\s+)?(\d+(?:\.\d+)?)\s+(?:seconds?|minutes?|hours?|days?|weeks?)\s*\.?\s*$/i)
        const unclosed = !bareTail && !unitTail
          && /\([^)]*\d[^)]*$/.test(text)
          && (text.match(/\(/g) || []).length
            > (text.match(/\)/g) || []).length
        if (bareTail) {
          text = `${text.slice(0, bareTail.index).replace(/[\s,;]+$/, '')}.`
          actions.push(`truncated-tail-stripped:${b.bulletId}:${bareTail[0].trim()}`)
          flag(b.bulletId, 'truncated_metric_tail_stripped',
            `Truncated metric tail "${bareTail[0].trim()}" was stripped before shipping; a bare number with no unit/noun never ships. Admin: check the bullet reads whole.`)
        } else if (unitTail
          && text.slice(0, unitTail.index).includes(unitTail[1])) {
          // ", with about 10 days." repeating a number already claimed
          // in the bullet (baseline half woven back as a tail).
          text = `${text.slice(0, unitTail.index).replace(/[\s,;]+$/, '')}.`
          actions.push(`truncated-tail-stripped:${b.bulletId}:${unitTail[0].trim()}`)
          flag(b.bulletId, 'truncated_metric_tail_stripped',
            `Repeated metric tail "${unitTail[0].trim()}" was stripped before shipping; the number is already claimed in the bullet.`)
        } else if (unclosed) {
          const at = text.lastIndexOf('(')
          text = `${text.slice(0, at).replace(/[\s,;]+$/, '')}.`
          actions.push(`truncated-tail-stripped:${b.bulletId}:unclosed-parenthetical`)
          flag(b.bulletId, 'truncated_metric_tail_stripped',
            'Unclosed parenthetical tail was stripped before shipping; a truncated baseline clause never ships.')
        } else break
      }

      // 2) Baseline pair declaration / math gate.
      const pair = extractBaselinePair(text)
      const origPair = extractBaselinePair(original)
      // A baseline sizes a candidate PERCENT claim. A from-to pair
      // with no percent (Bootstrap 4.x to 5.x migration) or whose
      // numbers are both the candidate's own is not a suggested
      // baseline — declaring it ate the cap of 3 in the 28-bullet
      // verify7 replay and blocked the real exp_002_b04 baseline.
      const origNums = new Set(metricNumbersOf(original))
      const pairIsBaseline = pair && /\d+(?:\.\d+)?%/.test(text)
        && !(origNums.has(String(pair.rawBefore))
          && origNums.has(String(pair.rawAfter)))
      if (pair && pairIsBaseline && !origPair && !b.isNewAdded) {
        const math = checkBaselineMath(text)
        if (!math.ok) {
          const paren = text.match(/\([^)]*\)/)
          if (paren && paren[0].includes(pair.pairText.slice(0, 12))) {
            text = text.replace(paren[0], '').replace(/\s{2,}/g, ' ')
              .replace(/\s+([,.;])/g, '$1').trim()
          } else {
            text = text.replace(pair.pairText, '')
              .replace(/\s{2,}/g, ' ').replace(/\s+([,.;])/g, '$1').trim()
          }
          if (text && !/[.!?]$/.test(text)) text += '.'
          b.suggestedBaseline = ''; b.baselineBasis = ''
          actions.push(`baseline-math-stripped:${b.bulletId}:${pair.pairText}`)
          flag(b.bulletId, 'baseline_math_mismatch_stripped',
            `Baseline pair "${pair.pairText}" failed the reader-math gate (${math.issues[0]?.kind || 'mismatch'}) and was stripped; the candidate percent is unchanged. Admin: ask for the real before-after.`)
        } else {
          const paren = text.match(/\(([^)]*)\)/)
          const clause = paren && paren[1].includes(pair.pairText.slice(0, 12))
            ? paren[1].trim() : pair.pairText.trim()
          if (s68(b.suggestedBaseline).trim() !== clause) {
            b.suggestedBaseline = clause
            actions.push(`baseline-declared:${b.bulletId}:${clause}`)
          }
          if (!s68(b.baselineBasis).trim()) {
            b.baselineBasis = `Baseline "${clause}" was added by us, sized around the candidate's own percent claim (percent unchanged, reader math exact: change divided by before). This is a suggested size, not a verified fact — please check, swap in the real before-after, and defend the starting point, period and source.`
          }
          delete b.baselineFlag
          // Baseline halves are not separate suggested metrics.
          const pairNums = new Set([String(pair.rawBefore),
            String(pair.rawAfter)])
          b.addedMetrics = b.addedMetrics.filter((m) => {
            const nums = metricNumbersOf(m)
            const fragment = nums.length > 0
              && nums.every((n) => pairNums.has(n))
              && s68(m).trim().split(/\s+/).length <= 4
            if (fragment) {
              actions.push(`baseline-fragment-declaration-removed:${b.bulletId}:${m}`)
              flag(b.bulletId, 'baseline_fragment_declaration_removed',
                `Declared metric "${m}" is one half of the suggested baseline "${clause}", not a separate metric; it now discloses once as the baseline in prep.`)
            }
            return !fragment
          })
        }
      } else if (s68(b.suggestedBaseline).trim()) {
        // No valid suggested pair in the shipped text (pair absent,
        // candidate-own pair, or a non-baseline from-to pair): the
        // declaration is stale/false and prep must not defend it.
        // Stale declaration: pair was stripped by a later lane, prep
        // would defend a baseline that is not in the text.
        actions.push(`baseline-declaration-cleared:${b.bulletId}:${b.suggestedBaseline}`)
        flag(b.bulletId, 'baseline_declaration_cleared',
          `Suggested baseline "${b.suggestedBaseline}" is not in the shipped bullet text; the declaration was cleared so prep does not defend a phantom baseline.`)
        b.suggestedBaseline = ''; b.baselineBasis = ''
      }

      if (text !== prevText) {
        b.rewritten = text
        if (typeof b.rewrittenText === 'string') b.rewrittenText = text
        if (typeof b.text === 'string' && b.text === prevText) b.text = text
      }
      b._reconcileText = text
    } catch (err) {
      for (const k of Object.keys(b)) if (!(k in snapshot)) delete b[k]
      Object.assign(b, snapshot)
      flags.length = flagsBefore
      actions.length = actionsBefore
      const safeId = typeof b.bulletId === 'string' ? b.bulletId : null
      actions.push(`metric-reconcile-guard-degraded:${safeId}`)
      flag(safeId, 'metric_reconcile_guard_degraded',
        `Shipped-metric reconciliation failed on this bullet (${err?.message || err}); writer bullet kept as-is — admin, check its declared metrics/baseline by hand before sending.`)
      console.error('[reconcileShippedMetrics] guard degraded for bullet',
        b.bulletId || null, err?.message || err)
    }
  }

  // 3) Declared == shipped text, and 4) duplicate claim dedup.
  // Duplicate check first across bullets in shipped order: a later
  // duplicate loses declaration + appended clause even though its
  // number is in its own text.
  const seenClaims = []
  for (const b of list) {
    if (!b || typeof b !== 'object' || Array.isArray(b)) continue
    // Verify8 guard isolation: exception restores this bullet
    // as shipped + admin flag; other bullets still reconcile.
    const snapshot = { ...b, addedMetrics: [...b.addedMetrics] }
    const flagsBefore = flags.length
    const actionsBefore = actions.length
    try {
      let text = s68(b._reconcileText || b.rewritten || b.rewrittenText)
      const original = s68(b.original || b.originalText)
      const kept = []
      for (const m of b.addedMetrics.map((x) => s68(x).trim()).filter(Boolean)) {
        const dupOf = seenClaims.find((s) => sameMetricClaim(s.metric, m))
        if (dupOf && dupOf.bulletId === b.bulletId) {
          // Same bullet declaring one claim twice: drop the second
          // declaration only; the number stays once in text, flagged.
          actions.push(`duplicate-metric-removed:${b.bulletId}:${m}`)
          flag(b.bulletId, 'duplicate_metric_claim_removed',
            `Suggested metric "${m}" duplicates "${dupOf.metric}" declared on the same bullet; the duplicate declaration was removed so declared count matches the one claim in the text.`)
          continue
        }
        if (dupOf && dupOf.bulletId !== b.bulletId) {
          const numRe = metricCorePattern(metricCoreKey(m))
          let stripped = false
          if (numRe && !metricPresentLocal(m, original)) {
            const r = stripAppendedClause(text, numRe)
            text = r.text; stripped = r.stripped
          }
          if (!stripped && metricPresentLocal(m, text)
              && !metricPresentLocal(m, original)) {
            // Audit hunt 28 Dec: variant phrasing ("serving 35K+ users
            // daily") escapes the appended-clause strip. Removing the
            // declaration then shipped the number UNFLAGGED while
            // declared==inText masked it. Keep the declaration instead:
            // duplicate claim stays prep-disclosed + admin-flagged,
            // never an unflagged invented metric.
            actions.push(`duplicate-metric-kept-flagged:${b.bulletId}:${m}`)
            flag(b.bulletId, 'duplicate_metric_claim_kept_flagged',
              `Suggested metric "${m}" duplicates "${dupOf.metric}" already claimed on ${dupOf.bulletId}, and its clause could not be stripped safely, so the declaration was KEPT flagged for prep/admin instead of shipping the number unflagged. Admin: remove or resize one of the two claims before sending.`)
            kept.push(m)
            continue
          }
          actions.push(`duplicate-metric-removed:${b.bulletId}:${m}`)
          flag(b.bulletId, 'duplicate_metric_claim_removed',
            `Suggested metric "${m}" duplicates "${dupOf.metric}" already claimed on ${dupOf.bulletId}; the duplicate declaration${stripped ? ' and its appended clause were' : ' was'} removed so the same size is never claimed twice.${stripped ? '' : ' Admin: the number is still in the bullet text — remove it by hand before sending.'}`)
          continue
        }
        if (!metricPresentLocal(m, text)) {
          actions.push(`declared-metric-not-in-text-removed:${b.bulletId}:${m}`)
          flag(b.bulletId, 'declared_metric_not_in_text_removed',
            `Declared suggested metric "${m}" is not in the shipped bullet text; the declaration was removed so declared count matches shipped text and prep does not defend a phantom number. Admin: if the size is real, weave it into the bullet properly and re-declare.`)
          continue
        }
        kept.push(m)
        seenClaims.push({ metric: m, bulletId: b.bulletId || null })
      }
      b.addedMetrics = kept
      if (text && text !== s68(b.rewritten)) {
        b.rewritten = text
        if (typeof b.rewrittenText === 'string') b.rewrittenText = text
        if (typeof b.text === 'string'
          && s68(b.text) !== s68(b.original)) b.text = text
      }
      delete b._reconcileText
    } catch (err) {
      for (const k of Object.keys(b)) if (!(k in snapshot)) delete b[k]
      Object.assign(b, snapshot)
      flags.length = flagsBefore
      actions.length = actionsBefore
      const safeId = typeof b.bulletId === 'string' ? b.bulletId : null
      actions.push(`metric-reconcile-guard-degraded:${safeId}`)
      flag(safeId, 'metric_reconcile_guard_degraded',
        `Shipped-metric reconciliation failed on this bullet (${err?.message || err}); writer bullet kept as-is — admin, check its declared metrics/baseline by hand before sending.`)
      console.error('[reconcileShippedMetrics] guard degraded for bullet',
        b.bulletId || null, err?.message || err)
    }
  }

  // 5) Deterministic baseline for remaining vague original percents
  // (cap + math gate inside; unsafe/cap flag explicit, never silent).
  let out = list
  try {
    const withBaselines = applyDeterministicBaselines(list, { cap })
    out = withBaselines.bullets
    for (const ins of withBaselines.inserted)
      actions.push(`baseline-inserted:${ins.bulletId}:${ins.clause}`)
    // Verify14: apply-lane strip actions (normally already stripped
    // in step 1a above) still reach the metricReconcile log.
    for (const a of withBaselines.actions || []) actions.push(a)
    for (const f of withBaselines.flags) flags.push(f)
  } catch (err) {
    // Verify8 guard isolation: baseline lane failure keeps the
    // reconciled writer bullets, flagged — never kills writer.
    actions.push('baseline-guard-degraded:all')
    flag(null, 'baseline_guard_degraded',
      `Deterministic baseline lane failed (${err?.message || err}); shipped bullets kept without code-inserted baselines — admin, check vague percents by hand before sending.`)
    console.error('[reconcileShippedMetrics] baseline guard degraded:',
      err?.message || err)
  }

  // Status sync: baseline-only bullets are suggested_unverified too.
  let declared = 0
  let inText = 0
  try {
    for (const b of out) {
      if (!b || typeof b !== 'object' || Array.isArray(b)) continue
      const metrics = Array.isArray(b.addedMetrics) ? b.addedMetrics : []
      const text = s68(b.rewritten || b.rewrittenText || b.text)
      declared += metrics.length
      inText += metrics.filter((m) => metricPresentLocal(m, text)).length
      if (metrics.length > 0 || s68(b.suggestedBaseline).trim()) {
        b.metricStatus = 'suggested_unverified'
        b.needsMetricConfirmation = true
        b.needsConfirmation = true
      } else if (b.metricStatus === 'suggested_unverified') {
        b.metricStatus = 'none'
        b.needsMetricConfirmation = false
        if (!b.isNewAdded) b.needsConfirmation = false
        b.metricNote = null
      }
    }
  } catch (err) {
    actions.push('metric-reconcile-guard-degraded:status-sync')
    flag(null, 'metric_reconcile_guard_degraded',
      `Metric status sync failed (${err?.message || err}); shipped bullets kept — admin, check declared metrics by hand before sending.`)
    console.error('[reconcileShippedMetrics] status sync degraded:',
      err?.message || err)
  }
  return { bullets: out, flags, actions, declared, inText }
}

// Verify8: top-level guard isolation — a failure outside the
// per-bullet wraps returns writer bullets untouched + admin flag,
// never throws into the writer path.
export function reconcileShippedMetrics(bullets = [], opts = {}) {
  try {
    return reconcileShippedMetricsInner(bullets, opts)
  } catch (err) {
    console.error('[reconcileShippedMetrics] guard degraded:',
      err?.message || err)
    const list = Array.isArray(bullets) ? bullets : []
    let declared = 0
    for (const b of list) {
      try {
        declared += Array.isArray(b?.addedMetrics) ? b.addedMetrics.length : 0
      } catch { /* throwing getter: count unknown, flag covers it */ }
    }
    return { bullets: list, declared, inText: 0,
      actions: ['metric-reconcile-guard-degraded:all'],
      flags: [{ bulletId: null, kind: 'metric_reconcile_degraded',
        action: `Shipped-metric reconciliation failed (${err?.message || err}); writer bullets kept as-is — admin, check declared metrics/baselines by hand before sending.` }] }
  }
}
