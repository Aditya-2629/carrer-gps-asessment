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
  /[\d][\d,.]*\s*(?:%|hours?|hrs?|days?|weeks?|minutes?|mins?|seconds?|secs?)?(?:\s+(?:a|per)\s+\w+|\s+of\s+\w+)?\s+(?:before|earlier)\s*[,;—-]\s*(?:about\s+)?[\d][\d,.]*[^.;]{0,24}?\bnow\b/i,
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
  if (BASELINE_PATTERNS.some((re) => re.test(text))) {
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
    { re: new RegExp(`\\b(?:down|up)\\s+to\\s+(?:about\\s+|roughly\\s+|~\\s*)?${NUM}\\s*${UNIT}(?:\\s+in\\s+every\\s+\\d+\\s+\\w+|\\s+(?:a|per)\\s+\\w+)?\\s+from\\s+(?:about\\s+|roughly\\s+|~\\s*)?${NUM}\\s*${UNIT}`, 'i'), swap: true },
    { re: new RegExp(`\\bto\\s+(?:about\\s+|roughly\\s+|~\\s*)?${NUM}\\s*${UNIT}\\s+from\\s+(?:about\\s+|roughly\\s+|~\\s*)?${NUM}\\s*${UNIT}`, 'i'), swap: true },
    // Y now, against X earlier/before
    { re: new RegExp(`(?:about\\s+|roughly\\s+|~\\s*)?${NUM}\\s*${UNIT}\\s+now\\b[^.;]{0,24}?\\bagainst\\s+(?:about\\s+|roughly\\s+|~\\s*)?${NUM}\\s*${UNIT}`, 'i'), swap: true },
  ]
  for (const { re, swap } of varied) {
    const m = text.match(re)
    if (!m) continue
    let first = Number(m[1].replace(/,/g, ''))
    let second = Number(m[3].replace(/,/g, ''))
    const firstUnit = m[2] && m[2] !== '%' ? unitOf(m[2]) : null
    const secondUnit = m[4] && m[4] !== '%' ? unitOf(m[4]) : firstUnit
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
    return { before, after, pairText: m[0], percentPair: m[2] === '%' && m[4] === '%', rawBefore, rawAfter, beforeUnit, afterUnit }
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
  if (!claimMatches.length) return { ok: true, issues: [], reason: 'no_claim_percent', pair }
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
