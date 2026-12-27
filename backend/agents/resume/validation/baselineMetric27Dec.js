// Baseline metric — Aditya faisla, 27 Dec 2026 IST 02:52:
// baseline WAPAS lao, achhe se implement karo. Bina-baseline
// Claude average 6.75, baseline-v2 6.5 — score baseline ki galti
// nahi thi; blind judge baseline 100% jeeta (7.65 vs 7.42);
// Claude khud percent ke starting value maang raha hai.
// (02:31 par hataya gaya tha pattern/fake-feel ki wajah se.)
// Wapas laane ki shartein: cap 3/resume, math galti 0%
// (checkBaselineMath sakht wala), wording ghumao par line seedhi
// aur saaf — har bullet ek jaisa "from about X to about Y" nahi,
// ghumavdaar bhasha bhi nahi. Baseline strong-but-defendable,
// badi chhalang (Darshan fill rate 60->81 type) par causal link
// saaf. Prep mein per-bullet suggested_baseline please-check/
// swap/defend disclosure lazmi.

const PERCENT_RE = /(\d+(?:\.\d+)?)\s*%/g
// Improvement claim shabd — sirf percent hona vague nahi hai
// (95% Lighthouse score, 99% accuracy level hai, improvement nahi).
const IMPROVEMENT_RE = /\b(improv\w*|increas\w*|reduc\w*|cut|down|drop\w*|rose|rise|risen|up|gain\w*|lift\w*|shorten\w*|faster|lower\w*|higher|saved?|savings?|efficiency|turnaround|adoption|accuracy improved|fell|fall\w*|declin\w*|sped|accelerat\w*|boost\w*|growth|grew)\b/i
// Baseline pehle se hai: from X to Y, X -> Y, X hours se Y hours,
// "from 8 hours to 4", "8 to 4 hours", baseline shabd, before/after
// dono number ke saath.
const BASELINE_PATTERNS = [
  /\bfrom\s+(?:about\s+|roughly\s+|~\s*)?[\d$][\d,.]*\s*(?:%|hours?|hrs?|days?|weeks?|minutes?|mins?|seconds?|secs?|k|m|million|thousand)?(?:\s+(?:of\s+\w+|a\s+\w+|per\s+(?:\w+\s+)?\w+|in\s+every\s+\d+\s+\w+))?\s+to\s+(?:about\s+|roughly\s+|under\s+|~\s*)?[\d$]/i,
  /[\d$][\d,.]*\s*(?:%|hours?|hrs?|days?|weeks?|minutes?|mins?)?\s*(?:→|->|–|—)\s*[\d$]/,
  /\b\d+(?:\.\d+)?\s*(?:hours?|hrs?|days?|weeks?|minutes?|mins?)\s+(?:to|se)\s+(?:about\s+)?\d/i,
  /\bbaseline\b/i,
  /\bbefore\b[^.]*\d[^.]*\bafter\b/i,
  /\b\d+(?:\.\d+)?\s*%\s*(?:of\s+\w+\s+)?(?:to|se)\s+(?:about\s+)?\d+(?:\.\d+)?\s*%/i,
  // Ghumayi seedhi wording bhi baseline hai (02:52): X before,
  // Y now / X earlier, Y now / down to Y from X / Y now against X.
  /[\d][\d,.]*\s*(?:%|hours?|hrs?|days?|weeks?|minutes?|mins?|seconds?|secs?)?(?:\s+(?:a|per)\s+\w+|\s+of\s+\w+)?\s+(?:before|earlier)\s*[,;—-]\s*(?:about\s+)?[\d][\d,.]*[^.;]{0,24}?\bnow\b/i,
  /\b(?:down|up)\s+to\s+(?:about\s+)?[\d][\d,.]*[^.;]{0,40}?\bfrom\s+(?:about\s+)?[\d]/i,
  /[\d][\d,.]*\s*(?:%|hours?|days?|minutes?)?\s+now\b[^.;]{0,24}?\bagainst\s+(?:about\s+)?[\d]/i,
]
// Level percent: score/accuracy/compliance level, improvement nahi.
const LEVEL_RE = /\b(score|accuracy|compliance|uptime|coverage|pass rate|precision|recall)\b/i

// Detection: improvement percent bina before-after = vague.
// rewriteGuards ispar vague_percent_baseline review deta hai
// (cap 3/resume ke andar sabse majboot bullet pehle).
export function detectVaguePercent(bullet) {
  const text = String(bullet || '').replace(/\*\*/g, '')
  const percents = [...text.matchAll(PERCENT_RE)].map((m) => Number(m[1]))
  if (!percents.length) return { vague: false, percents: [], reason: 'no_percent' }
  if (BASELINE_PATTERNS.some((re) => re.test(text))) {
    return { vague: false, percents, reason: 'baseline_present' }
  }
  if (!IMPROVEMENT_RE.test(text)) {
    return { vague: false, percents, reason: 'level_percent' }
  }
  // "accuracy improved 40%" improvement hai; "95% accuracy" level hai.
  if (LEVEL_RE.test(text) && !/\b(improv\w*|increas\w*|rose|up|lift\w*|gain\w*)\b/i.test(text)) {
    return { vague: false, percents, reason: 'level_percent' }
  }
  return { vague: true, percents, reason: 'percent_without_baseline' }
}

export const BASELINE_WRITER_RULE = `BASELINE RULE (27 Dec 2026 IST 02:52, Aditya decision — suggested baseline is BACK, implement it well): a candidate percent with no starting value ("efficiency rose 40%") reads vague, so on at most 3 such bullets per resume — the strongest ones — add a justified before-after baseline sized around the candidate's own percent. The percent itself never changes; you only size the pair around it, strong but defendable: not so small the point looks weak, not so large it looks dangerous in an interview. Use the original bullet's own time/scale first; never invent a new event, outcome or ownership to carry the pair. Every added baseline is declared for the prep document (suggested_baseline entry: original bullet, baseline humne add kiya hai, basis, please check, swap in your real number, how to defend it) — it is a suggested size, never a verified fact. WORDING: vary the shape so no two bullets read alike, but keep every line plain and easy to follow — rotate simple forms like "about 10 days before, about 7 now", "down to about 8 in every 100 bookings from about 10", "(about 2.5 seconds before, about 1.5 now)", "about 50 a month earlier, about 30 now", "from about 20 per cycle to about 13"; at most ONE bullet per resume may use the "from about X to about Y" form, and never stack two baseline clauses in one bullet. No convoluted phrasing to hide the pattern — a straight line a recruiter reads in one pass. BIG JUMPS need a clear causal link in the same bullet: if the pair is a large move (fill rate about 60% to about 81% type), say plainly how the work caused it (what the flags/checks let people do before the number moved), so the jump does not hang in the air. MATH IS READER ARITHMETIC, ZERO ERROR: percent = change divided by before, whatever the direction word is (8 days to 5 days is a 37.5% cut, NOT "sped up 60%"; 10 days to 7 days is a 30% cut, NOT "efficiency up 40%"; 12 days to 10 days is a 16.7% cut, NOT 15% — if the pair implies 16.7%, either the claim says 17% or the pair is sized to the claim, e.g. about 13 days to about 11 for 15%). Code gate checkBaselineMath enforces this and errors on mismatch. Percent-to-percent pairs: write the change as percentage points ("accuracy up 15 percentage points — about 68% before, about 83% now") or label it relative ("up 22% relative — about 68% before, about 83% now") — never a bare "up 22%" next to a percent-to-percent pair. A baseline the candidate's original already carries is preserved exactly and does not count against the cap of 3.`

// suggested_baseline prep entry (27 Dec 2026 IST 02:52, wapas):
// har added baseline ki EK entry — original bullet, baseline
// humne add kiya hai, basis, please check, swap, defend.
// Existing basis/defence/swap/verify ke saath jati hai, alag
// duplicate section nahi.
export function buildBaselinePrepEntry({ bulletId, originalBullet, rewrittenBullet, baseline, basis } = {}) {
  if (!bulletId || !baseline) return null
  return {
    bulletId,
    kind: 'suggested_baseline',
    status: 'default_allowed_disclosed',
    metric: baseline,
    metrics: [baseline],
    originalBullet: originalBullet || '',
    rewrittenBullet: rewrittenBullet || '',
    metricBasis: basis || `Baseline "${baseline}" humne add kiya hai candidate ke apne percent ke aas-paas size karke — ye suggested size hai, verified fact nahi.`,
    basisMissing: !String(basis || '').trim(),
    metricVerify: `Please check: "${baseline}" asal before-after se match karta hai ya nahi? Apna asal number ho to swap kar dein, nahi to ye size defend karne layak hai ya nahi confirm karein.`,
    metricInterviewQuestion: `Your resume says ${baseline} — what was the starting point, over what period, and how was it measured?`,
    metricDefend: `Explain the before value, the after value, the period and the source behind "${baseline}"; if the real numbers differ, swap them in — the percent stays the candidate's own.`,
    question: `Confirm karein: baseline "${baseline}" humne add kiya hai, please check karke apna asal number swap kar dein agar alag hai.`,
  }
}

// Percent se consistent baseline check: before/after ratio percent
// se mel khaye (tolerance rounding ke liye).
export function baselineConsistent({ percent, before, after, direction }) {
  if (![percent, before, after].every((n) => Number.isFinite(n) && n > 0)) return false
  const implied = Math.abs(after - before) / before * 100
  return Math.abs(implied - percent) <= Math.max(0.6, percent * 0.03)
}

// Baseline math gate (27 Dec 2026 IST, Claude baseline-zip result):
// Darshan "sped up by roughly 60%, PO cycle 8 days to 5" aur
// Deepanjan "efficiency rose 40%, cycle 10 days to 7" — speed /
// efficiency hisaab se sahi the (8/1.6=5, 10/1.4=7), par reader
// percent ko time/count cut padhta hai: 8->5 = 37.5% kam,
// 10->7 = 30% kam. Claude ne dono pakde, score gira. Rule ab code
// mein enforce hai, sirf prompt mein nahi: percent + before-after
// dono hon to hisaab reader wala hoga — kam hua to
// (before-after)/before, badha to (after-before)/before —
// direction shabd (faster/efficiency/shorter) kuchh bhi ho.
const UNIT_SECONDS = { second: 1, sec: 1, minute: 60, min: 60, hour: 3600, hr: 3600, day: 86400, week: 604800 }
const unitOf = (s) => {
  const m = String(s || '').toLowerCase().match(/\b(seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weeks?)\b/)
  return m ? m[1].replace(/s$/, '') : null
}

// Bullet se before-after pair nikalo: "from about 8 days to about 5",
// "from 35% of teams to 56%", "from 10 in every 100 bookings to 8",
// "from 4 hours to under 90 minutes", "(from 8 hours to 4 hours)".
export function extractBaselinePair(bullet) {
  const text = String(bullet || '').replace(/\*\*/g, '')
  // Har "from" ko bari-bari try karo: bullet mein pehle "data from
  // 6+ source systems" jaisa from bhi hota hai, woh asal baseline
  // pair ko lamba kheench ke claim ko pair ke andar nigal leta tha
  // (Haswanth discrepancies case). Asal pair chhota hota hai —
  // before hissa 45 character se lamba ho to woh pair nahi hai.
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
  // Ghumayi hui seedhi wording (27 Dec 2026 IST 02:52): pair sirf
  // "from X to Y" mein nahi aata — "about 10 days before, about 7
  // now", "about 50 a month earlier, about 30 now", "down to
  // about 8 in every 100 bookings from about 10", "(about 2.5
  // seconds before, about 1.5 now)". Math gate, cap gin-ti aur
  // prep detection teeno ko ye roop bhi pakadne hain, warna
  // wording ghumate hi gate andha ho jayega.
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

// Tolerance (27 Dec 2026 IST 02:31, sakht kiya): purani
// max(3pp, claim ka 8%) ne Sanjana case pass kar diya tha —
// KPI cycle 12 days to 10 = 16.7% cut, claim 15%, farak 1.7pp.
// Reader printed numbers ka hisaab karta hai, isliye:
//  - Exact claim (claim ke saath roughly/about nahi): tolerance
//    max(0.6pp, claim ka 3%). 0.6pp sirf implied ko integer mein
//    round karne ki gunjaish hai (37.5 -> "38%", 16.7 -> "17%");
//    3% bade claim par usi rounding ka scale hai. Sanjana
//    16.7 vs 15 (farak 1.7pp > 0.6) ab pakda jayega.
//  - Qualified claim ("roughly/about/around/approximately/nearly
//    60%", "~60%"): tolerance max(2.6pp, claim ka 5%). Wajah:
//    qualified claim aam taur par nearest 5 par round hota hai,
//    uski max rounding galti 2.5pp hai — "roughly 60%, 8 to 3"
//    (implied 62.5, farak 2.5) aur "roughly 40%, 8 to 5"
//    (implied 37.5, farak 2.5) sahi rounding hai, galat nahi
//    pakadna. 2.6 usi 2.5 ke upar chhoti si saans hai.
//  - Pair ke numbers ke saath "about" (from about 12 to about 10)
//    tolerance NAHI badhata: woh har bullet mein template ki
//    tarah aata hai, aur Sanjana case mein wahi tha — reader
//    phir bhi printed 12/10 ka hisaab karke 16.7 nikaalta hai.
//    Qualifier sirf tab kaam kare jab woh claim percent ke
//    seedha pehle laga ho.
const QUALIFIER_RE = /(roughly|about|around|approximately|approx\.?|nearly|~)\s*$/i

export function checkBaselineMath(bullet) {
  const text = String(bullet || '').replace(/\*\*/g, '')
  const pair = extractBaselinePair(text)
  if (!pair) return { ok: true, issues: [], reason: 'no_pair' }
  const { before, after } = pair
  const implied = Math.abs(after - before) / before * 100
  const ppDiff = Math.abs(after - before)
  const issues = []

  // Percentage-points claim ("up 15 percentage points, from 68% to
  // 83%"): percent claim nahi hai, par uska hisaab bhi check hoga —
  // ppDiff se mel khaye, tolerance wahi exact wali (0.6pp).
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

  // Pair ke apne percent (35% -> 56%) claim nahi hain; pair hata ke
  // bache percent hi claim hain.
  // Bullet mein do alag claim ho sakte hain (Haswanth: accuracy
  // 22% pair ke saath, inventory 18% alag) — pair se sabse paas
  // wala claim hi uska claim hai, baaki ko pair se mat milao.
  const pairAt = text.indexOf(pair.pairText)
  const claimMatches = [...text.matchAll(PERCENT_RE)]
    .filter((x) => x.index < pairAt || x.index >= pairAt + pair.pairText.length)
    .map((x) => ({
      value: Number(x[1]),
      index: x.index,
      qualified: QUALIFIER_RE.test(text.slice(Math.max(0, x.index - 16), x.index)),
      // "22% relative" saaf hai; bare "22%" percent-pair ke saath
      // ambiguous hai (neeche wala check).
      relativeLabelled: /^\s*relative\b/i.test(text.slice(x.index + x[0].length, x.index + x[0].length + 16))
        || /\brelative\s+(?:increase|rise|gain|improvement)\s+(?:of\s+)?$/i.test(text.slice(Math.max(0, x.index - 32), x.index)),
      dist: Math.min(Math.abs(x.index - pairAt), Math.abs(x.index - (pairAt + pair.pairText.length))),
    }))
    .sort((a, b) => a.dist - b.dist)
  if (!claimMatches.length) return { ok: true, issues: [], reason: 'no_claim_percent', pair }
  const claim = claimMatches[0]

  // Percent-to-percent ambiguity (Haswanth type: 68% -> 83%):
  // bare "up 22%" reader ko percentage-points bhi lag sakta hai
  // (asli pp farak 15 hai, relative 22% hai — dono reading paas
  // paas hain, isliye confusion asal hai). Code tab pakadta hai
  // jab dono reading 10pp ke andar hon; usse door hon (35% -> 56%,
  // relative 60% vs 21pp) to printed claim khud bata deta hai ki
  // relative hai, gate false-positive nahi dega. Writer rule har
  // percent-pair par pp/relative label mangta hai, gate sirf
  // paas-wali ambiguity par error deta hai.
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
    // Sahi after candidate ke apne scale mein bolo (days ko
    // seconds mein nahi): rawBefore par hisaab, unit wahi.
    const rawBefore = pair.rawBefore ?? before
    const correctAfter = after < before ? rawBefore * (1 - claim.value / 100) : rawBefore * (1 + claim.value / 100)
    // Percent-pair par claim agar pp farak ke barabar hai to fix
    // mein pp wala sahi roop bhi do ("up 15%" 68->83 asal mein
    // 15 percentage points hai).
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
      fix: `Baseline math mismatch: claim ${claim.value}% but before-to-after is about ${Math.round(implied)}% (${after < before ? 'cut' : 'rise'}). Reader percent ko time/count ${after < before ? 'cut' : 'rise'} padhta hai, speed/efficiency hisaab nahi. Fix exactly one: change the claim to about ${Math.round(implied)}%, or change the after value to about ${Math.round(correctAfter * 10) / 10} (same unit/scale as before).${ppHint} Touch nothing else, keep the point strong and defendable.`,
    })
  }
  return { ok: issues.length === 0, issues, pair, impliedPercent: Math.round(implied * 10) / 10 }
}
