/**
 * assessmentFormatting.js
 * Utilities for formatting assessment answers for display and persistence.
 */

export const VALID_FORM_KEYS = new Set([
  'opportunityType', 'targetRole', 'apps30d', 'appsWeek', 'targetedMatchPct',
  'searchMethods', 'searchStyle', 'externalHelp', 'outreach', 'referralsMonth', 'funnel90d',
  'applications90d', 'recruiterScreens', 'assessments', 'aiInterviews', 'technicalRounds', 'finalRounds', 'offers', 'joiningStatus',
  'interviews', 'humanScreen', 'DropOffStage', 'biggestChallenge', 'biggestProblem', 'alreadyTried', 'frustration',
  'helpNeed', 'visa', 'location', 'experience', 'profileStage',
  'name', 'email', 'phone', 'linkedin', 'linkedinUrl', 'linkedin-url', 'linkedinData', 'skipLinkedin',
  'applications90dBand', 'applications90dExact', 'applications90dIsEstimate',
  'searchDuration', 'prepLevel', 'SwitchReason',
])

/**
 * Questionnaire answer -> plain text, never "[object Object]".
 * The frustration step sends {selected, note}: if selected is 'Other',
 * the candidate's own words (note) are the answer; if preset + note both exist,
 * both. A nested/garbage object is an empty string.
 * (27 Dec 2026 questionnaire audit: in the plan prompt, the frustration object
 * went straight into the template, 100% "[object Object]", and the candidate's
 * custom words never reached plan/root-cause.)
 */
// Round46: {raw:{...}} -> "[object Object] per week", {raw:true} ->
// "true per week", semantic displayValue object/bool bhi waisa hi
// admin email/prompt mein jaata tha. Sirf asal scalar text bane.
const scalarText = (v) => (typeof v === 'string' ? v.trim()
  : typeof v === 'number' && Number.isFinite(v) ? String(v) : '')

export function answerText(val) {
  if (val == null) return ''
  if (Array.isArray(val)) return val.map(answerText).filter(Boolean).join(', ')
  if (typeof val === 'object') {
    const note = typeof val.note === 'string' ? val.note.trim()
      : typeof val.comment === 'string' ? val.comment.trim() : ''
    const selected = typeof val.selected === 'string' ? val.selected.trim()
      : typeof val.value === 'string' ? val.value.trim()
      : typeof val.raw === 'string' ? val.raw.trim() : ''
    if (note && (!selected || selected.toLowerCase() === 'other')) return note // Round39: 'other' casing
    if (note && selected) return `${selected} — ${note}`
    return selected || note || ''
  }
  if (typeof val === 'boolean') return '' // Round39: true -> "true" prompt mein nahi
  if (typeof val === 'number' && !Number.isFinite(val)) return ''
  const str = String(val).trim()
  return str === 'undefined' || str === 'null' || str === '[object Object]' ? '' : str
}

export function formatAssessmentAnswer(keyOrVal, valIfKey, semanticProfile = null) {
  let key = typeof keyOrVal === 'string' && valIfKey !== undefined ? keyOrVal : ''
  let val = valIfKey !== undefined ? valIfKey : keyOrVal
  if (val == null) return ''

  if (semanticProfile && key && semanticProfile[key]?.displayValue != null
    && semanticProfile[key].displayValue !== '') {
    const sVal = scalarText(semanticProfile[key].displayValue)
    if (sVal && sVal !== 'per' && sVal !== 'undefined' && sVal !== 'null'
      && sVal !== '[object Object]') return sVal
  }

  if (Array.isArray(val)) {
    // Round39: [{selected,note}] -> "[object Object]" tha, [0] -> '' tha.
    return val.map((v) => answerText(v)).filter((v) => v !== '').join(', ')
  }

  if (typeof val === 'object') {
    if (val.formatted && typeof val.formatted === 'string' && val.formatted.trim() !== 'per') {
      return val.formatted.trim()
    }
    const raw = scalarText(val.raw ?? val.value)
    const period = scalarText(val.period)
    if (!raw) return answerText(val) // Round39: {selected,note} object salamat
    return period ? `${raw} per ${period}` : raw
  }

  if (typeof val === 'boolean') return ''
  if (typeof val === 'number' && !Number.isFinite(val)) return ''
  const str = String(val).trim()
  if (str === 'per' || str === 'undefined' || str === 'null' || str === '[object Object]') return ''
  return str
}
