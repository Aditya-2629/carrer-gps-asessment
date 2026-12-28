/**
 * Method Selector — which bullet structure the evidence can honestly carry.
 *
 * compressed STAR | XYZ | CAR/PAR | scope-only, chosen from the classified
 * bullet type with the reason recorded (brief + proof report show it).
 * A duty bullet is NEVER dressed as an achievement: no result in the
 * original means scope-only (scale / frequency / stakeholder), not an
 * invented outcome.
 */

export const METHODS = {
  XYZ: 'XYZ',
  STAR: 'compressed_STAR',
  CAR: 'CAR_PAR',
  SCOPE: 'scope_only',
}

const TEMPLATES = {
  XYZ: 'Accomplished [X result] as measured by [Y verified metric], by doing [Z action/tool]',
  compressed_STAR: '[Situation/task in a clause], [action + tool], [result with verified metric]',
  CAR_PAR: '[Problem/challenge], [action taken], [result — metric only if verified/derived]',
  scope_only: '[Action verb] [work + tool] for [scale/frequency/stakeholder scope]; no outcome claim',
}

export function selectMethod(classified = {}) {
  const hasMetric = classified.result?.hasMetric === true // Round79 array hasMetric XYZ fake nahi
  const hasResult = classified.result?.hasResult === true
  const hasProblem = classified.problem?.hasProblem === true
  const scopeCount = classified.scope?.signals?.length || 0
  const isDuty = classified.type === 'duty'

  let method
  let reason
  if (isDuty && !hasResult) {
    method = METHODS.SCOPE
    reason = 'Duty bullet with no proven outcome: scope-only (scale/frequency/stakeholder). Turning it into an achievement would invent impact.'
  } else if (hasProblem && (hasResult || hasMetric)) {
    method = METHODS.CAR
    reason = `Problem evidence ("${classified.problem?.evidence || 'problem'}") + action + result: CAR/PAR tells the honest story.`
  } else if (hasProblem && hasResult) {
    method = METHODS.CAR
    reason = `Problem evidence ("${classified.problem?.evidence || 'problem'}") + action + qualitative result, no verified number: CAR/PAR with qualitative result only.`
  } else if (hasMetric && scopeCount >= 2) {
    method = METHODS.STAR
    reason = 'Verified metric + rich scope (2+ scope signals): compressed STAR carries situation, action and result in one bullet.'
  } else if (hasMetric) {
    method = METHODS.XYZ
    reason = 'Verified metric present: XYZ (result measured by the number, achieved by the action).'
  } else if (hasResult) {
    method = METHODS.STAR
    reason = 'Qualitative result proven but no number: compressed STAR with qualitative outcome; no metric may be invented.'
  } else {
    method = METHODS.SCOPE
    reason = hasProblem
      ? `Problem word ("${classified.problem?.evidence || 'problem'}") but no proven result: scope-only. CAR/PAR would invent the result slot.`
      : 'No verified result or metric: scope-only. Strengthen with scale/frequency/stakeholder already in the bullet, never an invented outcome.'
  }

  return {
    bulletId: classified.bulletId || null,
    method,
    reason,
    template: TEMPLATES[method],
    // What the writer may / may not do under this method.
    metricAllowed: hasMetric ? 'preserve_verified_only' : 'none_unless_flagged_suggested',
    outcomeClaimAllowed: hasResult,
  }
}

export function selectMethods(classifiedList = []) {
  // Round78: object par .map crash tha — array hi.
  return (Array.isArray(classifiedList) ? classifiedList : []).map(selectMethod)
}

export default { selectMethod, selectMethods, METHODS }
