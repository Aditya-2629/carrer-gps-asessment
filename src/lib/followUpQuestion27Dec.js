// Conditional follow-up (Point 11, 27 Dec 2026 IST) — zero LLM, code-triggered.
// Only when answers conflict with each other; always just 1 question, always
// skip-able (required:false) so the risk of the candidate running away stays low.
// No conflict = null = the old 11-step flow exactly as it was.
// Rollback flag: VITE_FOLLOWUP_QUESTION=off (build-time) or
// options.enabled===false.

const num = (v) => {
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 ? n : null
}
const funnelOf = (fd = {}) => {
  const f = (fd.funnel90d && typeof fd.funnel90d === 'object') ? fd.funnel90d : {}
  return {
    apps: num(f.applications90d ?? fd.applications90d),
    screens: num(f.recruiterScreens ?? fd.recruiterScreens),
    assessments: num(f.assessments),
    technical: num(f.technicalRounds ?? fd.technicalRounds),
    final: num(f.finalRounds ?? fd.finalRounds),
    offers: num(f.offers ?? fd.offers),
  }
}
const frustrationOf = (fd = {}) => {
  const fr = fd.frustration
  const selected = typeof fr === 'object' && fr !== null ? (fr.selected || '') : (fr || fd.biggestProblem || '')
  const note = typeof fr === 'object' && fr !== null ? (fr.note || '') : ''
  return { selected: String(selected || ''), note: String(note || '') }
}

const step = (kind, label, sublabel, options) => ({
  id: 12,
  name: 'conflictFollowUp',
  type: 'radio',
  required: false,
  skippable: true,
  isFollowUp: true,
  followUpKind: kind,
  label,
  sublabel,
  options: options.map((o) => ({ label: o, value: o })),
  chapter: 'What Is Slowing You Down',
  scene: 'phone-compass',
  sceneTitle: 'One Quick Check',
  kicker: 'ONE QUICK CHECK (OPTIONAL)',
  visual: 'phone-compass',
  icon: '🧭',
})

/**
 * @returns {object|null} follow-up step or null (no conflict).
 * Priority: impossible funnel > comment-vs-funnel > frustration-vs-funnel
 * > alreadyTried conflict. Only the first conflict at a time.
 */
export function detectConflictFollowUp(formData = {}, options = {}) {
  const envOff = typeof import.meta !== 'undefined' && import.meta.env?.VITE_FOLLOWUP_QUESTION === 'off'
  if (options.enabled === false || envOff) return null
  const fd = formData || {}
  const f = funnelOf(fd)
  const { selected, note } = frustrationOf(fd)

  // 1. Impossible funnel: a later number is bigger than the one before it.
  const chain = [['applications', f.apps], ['recruiter calls', f.screens],
    ['technical interviews', f.technical], ['final interviews', f.final], ['offers', f.offers]]
    .filter(([, v]) => v !== null)
  for (let i = 1; i < chain.length; i++) {
    if (chain[i][1] > chain[i - 1][1]) {
      return step('funnel_impossible',
        `Quick check: you wrote ${chain[i][1]} ${chain[i][0]} but ${chain[i - 1][1]} ${chain[i - 1][0]}. Which is closer to the truth?`,
        'This helps us find the right reason. A rough guess is fine.',
        [`My ${chain[i - 1][0]} number is too low`, `My ${chain[i][0]} number is too high`,
         'Both are rough guesses', 'I do not know'])
    }
  }

  // 2. The comment tells an interview story, but interviews are 0 in the funnel.
  const interviews = (f.screens || 0) + (f.technical || 0) + (f.final || 0)
  if (note && interviews === 0 &&
      /interview|recruiter (call|screen)|phone screen|final round|offer/i.test(note) &&
      !/no (interview|call)|never|nobody|ghost/i.test(note)) {
    return step('comment_vs_funnel',
      'Quick check: your note talks about interviews, but your numbers show 0 calls or interviews. Which is true?',
      'This helps us find the right reason.',
      ['I did get calls or interviews — my numbers were wrong',
       'I got no calls or interviews — my note was about trying',
       'I do not know'])
  }

  // 3. Frustration vs funnel conflict.
  if (/nobody calls|no.*call.*back|almost nobody/i.test(selected) && (f.screens || 0) >= 5) {
    return step('frustration_vs_funnel',
      `Quick check: you picked "nobody calls me", but you also wrote ${f.screens} recruiter calls. What stops you most?`,
      'This helps us find the right reason.',
      ['Calls come, but I do not reach the next interview',
       'Calls are from consultancies, not real companies',
       'The call number was a rough guess', 'I do not know'])
  }
  if (/final|salary|visa|behavioral/i.test(selected) && f.final === 0 && (f.offers || 0) === 0 &&
      (f.technical || 0) === 0) {
    return step('frustration_vs_funnel',
      'Quick check: you picked the last-interview problem, but your numbers show 0 interviews. What stops you most?',
      'This helps us find the right reason.',
      ['I do reach interviews — my numbers were wrong',
       'I get no calls at all', 'I do not know'])
  }
  if (/coding tests|technical rounds|online tests/i.test(selected) &&
      f.technical === 0 && f.assessments === 0 && (f.screens || 0) === 0) {
    return step('frustration_vs_funnel',
      'Quick check: you picked the test/interview problem, but your numbers show 0 calls or tests. What stops you most?',
      'This helps us find the right reason.',
      ['I do get tests or interviews — my numbers were wrong',
       'I get no calls at all', 'I do not know'])
  }

  // 3b. Visa contradiction (only judged once the final answer exists, so
  // the step count never changes mid-flow): citizen/GC + no sponsorship
  // needed, yet the biggest problem picked is visa/sponsorship.
  const visa = String(fd.visa || '')
  const sponsor = String(fd.sponsor || '')
  if (/visa|sponsorship/i.test(selected) &&
      /citizen|green card|gc-ead/i.test(visa) && /^no$/i.test(sponsor.trim())) {
    return step('visa_vs_frustration',
      'Quick check: you said you are a US citizen or Green Card holder and need no sponsorship, but you picked visa as your biggest problem. Which is true?',
      'This helps us find the right reason.',
      ['Visa is not my problem — something else stops me',
       'I do need sponsorship — my visa answer was wrong',
       'I do not know'])
  }

  // 4. alreadyTried: "nothing" + some things tried, both.
  const tried = Array.isArray(fd.alreadyTried) ? fd.alreadyTried : []
  if (tried.includes('Nothing structured yet') && tried.length > 1) {
    return step('already_tried_conflict',
      'Quick check: you picked both "I have not tried anything" and things you tried. Which is true?',
      'Then we will not tell you to do the same thing again.',
      ['I have tried those things', 'I have not really tried anything yet', 'I do not know'])
  }
  return null
}

export default { detectConflictFollowUp }
