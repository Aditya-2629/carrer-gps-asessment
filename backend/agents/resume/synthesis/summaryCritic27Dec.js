// Summary critic (Aditya 27 Dec 2026 IST 03:09): the summary should be a short overview of the whole resume
// — all strong points covered, skills too and
// metrics too, so reading only the summary makes the whole resume clear. Not a one-
// line teaser, and not starting with a tool-list either.
// Piggyback rule: NO separate LLM call. Code measures here, the measure
// goes into the same rewrite-critic call that is already running
// (buildCriticMessages), and the gate (checkRewrite) gives the exact fix.
// Small gap = small specific change, gate re-check (small-fault).

import { khaaliHits, specificSignals } from './summaryVoice27Dec.js'

export const SUMMARY_CRITIC_THRESHOLDS = Object.freeze({
  minWords: 40, maxWords: 60,
  minProvenSkills: 2,     // at least 2 bullet-proven skills/tools in the summary
  minMetrics: 1,          // at least 1 actual result number
  minCoveragePct: 60,     // strong-point coverage below this = review
  maxToolListOpenerTools: 3, // 3+ tools comma-listed in the first sentence = tool-list opener
})

const s75 = (v) => (typeof v === 'string' ? v : '') // Round75: array summary coverage fake tha
const wordsOf = (t) => s75(t).trim().split(/\s+/).filter(Boolean)
const norm = (s) => s75(s).toLowerCase().replace(/[^a-z0-9+#.]+/g, ' ').trim()
const hasPhrase = (text, phrase) => {
  const p = norm(phrase)
  return p.length >= 2 && ` ${norm(text)} `.includes(` ${p} `)
    || norm(text).includes(p)
}

// Bullet-proven skill: a skills-wall word that is also in some bullet.
// A wall-only (unproven) skill will not go into the summary (USP rule:
// headline/summary only bullet-proven).
export function provenSkillsOf({ skills = [], bullets = [] } = {}) {
  const bulletText = (bullets || [])
    .map((b) => (typeof b === 'string' ? b : [b?.rewritten, b?.original, b?.text].find((v) => typeof v === 'string') || ''))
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
    // Remove the parenthetical part and check proof by the core name.
    const core = sk.replace(/\s*\([^)]*\)\s*/g, ' ').trim()
    if (core && hasPhrase(bulletText, core)) proven.push(core)
  }
  return proven
}

// Strong points = the resume's strongest things that should show in the summary:
// (1) the biggest result metric, (2-3) top bullet-proven
// skills, (4) role/domain word, (5) scope number (scale). Coverage =
// what percent of them came into the summary.
export function measureSummaryCoverage({
  summary = '', bullets = [], skills = [], targetRole = '', domainWords = [],
} = {}) {
  const text = s75(summary).replace(/\*\*/g, '').trim()
  const words = wordsOf(text).length
  const bulletTexts = (bullets || [])
    .map((b) => (typeof b === 'string' ? b : [b?.rewritten, b?.original, b?.text].find((v) => typeof v === 'string') || ''))
    .filter(Boolean)
  const proven = provenSkillsOf({ skills, bullets })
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

// Writer instruction (in the same writer call, not a separate call): the summary
// overview definition in exact words.
export function buildSummaryOverviewInstruction() {
  const th = SUMMARY_CRITIC_THRESHOLDS
  return [
    'SUMMARY OVERVIEW RULE (Aditya 27 Dec 2026): the summary is a short overview of the whole resume — reading only the summary should make the whole resume clear. Not a one-line teaser, no tool-list opener.',
    `All three are required in the summary: (1) role/domain clear, (2) at least ${th.minProvenSkills} bullet-proven skills by name (no wall-only unproven skill), (3) at least ${th.minMetrics} actual result metric from a bullet (no suggested metric in the summary, no invented new number).`,
    `Length exactly ${th.minWords}-${th.maxWords} words, empty phrases ("results-driven", "proven track record", "passionate") 0. Code will measure coverage and the critic will check in the same call — on a gap, an exact fix will come back.`,
    'No one template for everyone: the slots are required, not the sentence order. From the three routes, choose the one matching the candidate\'s voice — (a) strongest result first, then role/domain; (b) role/domain first, then result; (c) if the decision is first-person, the candidate\'s own point first, role by the second sentence. If every candidate\'s summary opens the same way, that is formulaic and wrong.',
    'This is the one summary system (27 Dec): the old clashing templates (open-with-role / open-with-result / 55-70 words) are finished — length 40-60, the slots above, order according to voice.',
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
    missingSlots: measure.issues.map((i) => i.slot),
  }
}
