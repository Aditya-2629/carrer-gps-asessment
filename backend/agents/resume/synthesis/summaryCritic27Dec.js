// Summary critic (Aditya 27 Dec 2026 IST 03:09): summary poore resume
// ka chhota overview ho — saare strong point cover hon, skills bhi
// metrics bhi, sirf summary padhke poora resume samajh aa jaye. Ek
// line teaser nahi, tool-list se shuru bhi nahi.
// Piggyback rule: alag LLM call NAHI. Code naap yahan hota hai, naap
// usi rewrite-critic call mein jata hai jo already chal rahi hai
// (buildCriticMessages), aur gate (checkRewrite) exact fix deta hai.
// Chhoti kami = chhota specific change, gate re-check (small-fault).

import { khaaliHits, specificSignals } from './summaryVoice27Dec.js'

export const SUMMARY_CRITIC_THRESHOLDS = Object.freeze({
  minWords: 40, maxWords: 60,
  minProvenSkills: 2,     // bullet-proven skill/tool summary mein kam se kam 2
  minMetrics: 1,          // asal result number kam se kam 1
  minCoveragePct: 60,     // strong-point coverage isse neeche = review
  maxToolListOpenerTools: 3, // pehle vaakya mein 3+ tool comma-list = tool-list shuruaat
})

const wordsOf = (t) => String(t || '').trim().split(/\s+/).filter(Boolean)
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9+#.]+/g, ' ').trim()
const hasPhrase = (text, phrase) => {
  const p = norm(phrase)
  return p.length >= 2 && ` ${norm(text)} `.includes(` ${p} `)
    || norm(text).includes(p)
}

// Bullet-proven skill: skills wall wala shabd jo kisi bullet mein bhi
// hai. Wall-only (bina proof) skill summary mein nahi jayega (USP rule:
// headline/summary sirf bullet-proven).
export function provenSkillsOf({ skills = [], bullets = [] } = {}) {
  const bulletText = (bullets || [])
    .map((b) => (typeof b === 'string' ? b : b?.rewritten || b?.original || b?.text || ''))
    .join('\n')
  const flat = (skills || []).flatMap((s) => {
    if (typeof s === 'string') return s.split(/[,•|]/).map((x) => x.trim())
    if (Array.isArray(s?.items)) return s.items
    if (Array.isArray(s?.skills)) return s.skills
    return [s?.name || s?.skill || '']
  }).map((s) => String(s || '').replace(/\*\*/g, '').trim())
    .filter((s) => s.length >= 2 && s.length <= 40 && !s.includes(':'))
  const seen = new Set(); const proven = []
  for (const sk of flat) {
    const key = norm(sk)
    if (!key || seen.has(key)) continue
    seen.add(key)
    // Parenthetical wala hissa hata kar core naam se proof dekho.
    const core = sk.replace(/\s*\([^)]*\)\s*/g, ' ').trim()
    if (core && hasPhrase(bulletText, core)) proven.push(core)
  }
  return proven
}

// Strong point = resume ki sabse mazboot cheezein jo summary mein
// dikhni chahiye: (1) sabse bada result metric, (2-3) top bullet-proven
// skill, (4) role/domain shabd, (5) scope number (scale). Coverage =
// summary mein kitne percent aaye.
export function measureSummaryCoverage({
  summary = '', bullets = [], skills = [], targetRole = '', domainWords = [],
} = {}) {
  const text = String(summary || '').replace(/\*\*/g, '').trim()
  const words = wordsOf(text).length
  const bulletTexts = (bullets || [])
    .map((b) => (typeof b === 'string' ? b : b?.rewritten || b?.original || b?.text || ''))
    .filter(Boolean)
  const proven = provenSkillsOf({ skills, bullets })
  const inSummarySkills = proven.filter((sk) => hasPhrase(text, sk))
  const spec = specificSignals(text)
  // Metric yahan chauda hai: "25 hours a month" bhi asal result hai,
  // sirf %/$/scale nahi (Sanjana case). Number + unit = metric.
  const unitMetrics = [...text.matchAll(/\$?\d[\d,]*(?:\.\d+)?\s*(?:%|hours?|hrs?|days?|weeks?|minutes?|records?|users?|employees?|patients?|claims?|teams?|centers?|skus?|million|billion|k\b|m\b)/gi)]
    .map((m) => m[0].trim())
  const metricNumbers = [...new Set([...spec.resultNumbers, ...unitMetrics])]
  const bulletSpec = specificSignals(bulletTexts.join('\n'))
  const khaali = khaaliHits(text)

  // Tool-list shuruaat: pehla vaakya "Skilled in X, Y, Z" jaisa ya
  // pehle vaakya mein hi 3+ proven tool comma se jude hue.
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

  // Point 7 (27 Dec 2026): coverage error-severity hai, review nahi —
  // kamzor summary chup-chaap ship nahi hogi. Par slot tabhi error
  // jab pura karna mumkin ho: bullet mein asal metric hi nahi to
  // metric invent karwana galat hoga (review), proven skill 1 hi hai
  // to 1 hi lazmi, role shabd hi nahi mila to review. Formulaic
  // banne se bachav: slot lazmi hain, vaakya ka order/awaaz nahi —
  // neeche instruction teen raaste deti hai, ek template nahi.
  const bulletHasMetric = bulletSpec.resultNumbers.length > 0
    || /\d/.test(bulletTexts.join(' '))
  const requiredSkills = Math.min(SUMMARY_CRITIC_THRESHOLDS.minProvenSkills, proven.length)
  const slots = [
    { slot: 'metric', severity: bulletHasMetric ? 'error' : 'review',
      ok: metricNumbers.length >= SUMMARY_CRITIC_THRESHOLDS.minMetrics || !bulletHasMetric,
      detail: metricNumbers.length ? `metric ${metricNumbers.join(', ')}` : 'koi result metric nahi',
      fix: `Summary mein bullet ka sabse mazboot asal result number lao${bulletSpec.resultNumbers.length ? ` (bullet mein hai: ${bulletSpec.resultNumbers.slice(0, 3).join(', ')})` : ''} — naya number invent mat karo, suggested metric summary mein nahi.` },
    { slot: 'skills', severity: proven.length ? 'error' : 'review',
      ok: inSummarySkills.length >= requiredSkills,
      detail: `bullet-proven skill summary mein ${inSummarySkills.length} (${inSummarySkills.join(', ') || 'koi nahi'})`,
      fix: `Summary mein kam se kam ${requiredSkills} bullet-proven skill naam se lao${proven.length ? ` — proven hain: ${proven.slice(0, 5).join(', ')}` : ''}; wall-only bina-proof skill summary mein mat lao.` },
    { slot: 'role_domain', severity: roleWords.length ? 'error' : 'review', ok: roleHit || !roleWords.length,
      detail: roleHit ? 'role/domain shabd hai' : `role/domain shabd gayab (${roleWords.slice(0, 4).join(', ')})`,
      fix: `Summary ke pehle-doosre vaakya mein role/domain saaf lao (${roleWords.slice(0, 4).join(', ')}) taaki sirf summary padhke kaam samajh aa jaye.` },
    { slot: 'not_tool_list', severity: 'error', ok: !toolListOpener,
      detail: toolListOpener ? `pehla vaakya tool-list se shuru: "${firstSentence.slice(0, 80)}"` : 'shuruaat tool-list nahi hai',
      fix: 'Summary tool-list se shuru mat karo — pehla vaakya role/domain ya sabse mazboot result se kholo, tool naam baad ke vaakya mein kaam ke saath aayein.' },
    { slot: 'no_khaali', severity: 'error', ok: khaali.length === 0,
      detail: khaali.length ? `khaali phrase: ${khaali.join(', ')}` : 'khaali phrase 0',
      fix: `Ye khaali phrase hatao: ${khaali.join(', ')} — unki jagah asal kaam/number likho, baaki summary mat chhedo.` },
    { slot: 'words', severity: 'error', ok: words >= SUMMARY_CRITIC_THRESHOLDS.minWords && words <= SUMMARY_CRITIC_THRESHOLDS.maxWords,
      detail: `${words} words`,
      fix: `Summary exact ${SUMMARY_CRITIC_THRESHOLDS.minWords}-${SUMMARY_CRITIC_THRESHOLDS.maxWords} words karo (abhi ${words}) — strong point kaate bina, overview bana rahe.` },
  ]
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
    requiredSkills, bulletHasMetric,
    thresholds: SUMMARY_CRITIC_THRESHOLDS,
  }
}

// Writer instruction (usi writer call mein, alag call nahi): summary
// overview definition exact shabdon mein.
export function buildSummaryOverviewInstruction() {
  const th = SUMMARY_CRITIC_THRESHOLDS
  return [
    'SUMMARY OVERVIEW RULE (Aditya 27 Dec 2026): summary poore resume ka chhota overview hai — sirf summary padhke poora resume samajh aa jaye. Ek line teaser nahi, tool-list se shuruaat nahi.',
    `Summary mein teeno lazmi: (1) role/domain saaf, (2) kam se kam ${th.minProvenSkills} bullet-proven skill naam se (wall-only bina-proof skill nahi), (3) kam se kam ${th.minMetrics} asal result metric bullet se (suggested metric summary mein nahi, naya number invent nahi).`,
    `Lambai exact ${th.minWords}-${th.maxWords} words, khaali phrase ("results-driven", "proven track record", "passionate") 0. Code coverage naapega aur critic usi call mein check karega — kami par exact fix wapas aayega.`,
    'Ek template sab par nahi: slot lazmi hain, vaakya ka order nahi. Teen raaston mein se candidate ki awaaz wala chuno — (a) sabse mazboot result pehle, phir role/domain; (b) role/domain pehle, phir result; (c) first-person faisla ho to candidate ki apni baat pehle, role dusre vaakya tak. Har candidate ki summary ek jaisi khule to woh formulaic hai, galat hai.',
    'Yehi ek summary system hai (27 Dec): purane takraate template (role-se-kholo / result-se-kholo / 55-70 words) khatm — lambai 40-60, slot upar wale, order awaaz ke hisaab se.',
  ].join('\n')
}

// Critic call ke liye chhota packet — yahi piggyback hai: naap code ka,
// faisla usi critic LLM ka jo already chal raha hai. Token badhotri
// sirf ye packet + ek system line hai.
export function summaryCriticPacket(measure) {
  if (!measure) return null
  return {
    coveragePct: measure.coveragePct,
    words: measure.words,
    inSummarySkills: measure.inSummarySkills,
    resultNumbers: measure.resultNumbers,
    khaaliPhrases: measure.khaaliPhrases,
    toolListOpener: measure.toolListOpener,
    missingSlots: measure.issues.map((i) => i.slot),
  }
}
