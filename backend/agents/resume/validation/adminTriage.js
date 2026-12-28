/**
 * Admin triage discrimination (24 Dec 2026, CONTROLLABLE critic).
 *
 * Problem: needsAdminReview was true for 200/200 users because every
 * report carries routine USP flags (suggested_metric to verify on the
 * call, jd_weave_code_fallback disclosure). A flag that catches
 * everything triages nothing.
 *
 * Semantics now:
 * - priority 'urgent'  : ship-blocking — writer degraded, code-check
 *   errors, deterministic corruption/invention issues, bullet-engine
 *   guard errors, identity issues. Fix before anything is sent.
 * - priority 'review'  : admin eyes needed — critic issues unresolved
 *   (incl. echo rewrite), code/guard review issues, non-routine flags
 *   (skills guard rescued, model fallback, woven missing skill).
 * - priority 'routine' : only normal USP verification (suggested
 *   metrics / code-fallback weave disclosure, prep doc carries
 *   basis/swap). Admin send checklist still applies after booking
 *   (prep pending_admin_send); it is not a review alarm.
 * - needsAdminReview = priority !== 'routine'.
 * - adminSendChecklistRequired = any admin flag at all (routine incl.).
 * - score = deterministic queue-sort weight (higher = look first).
 * Admin panel UI is LAST/untouched; this is backend semantics only.
 */

// Round62: ['5']/'xxxxx'/null Number()/.length se fake urgent/review + crash
const n62=(v)=>typeof v==='number'&&Number.isFinite(v)?v:(typeof v==='string'&&/^\d+(?:\.\d+)?$/.test(v.trim())?Number(v.trim()):0)
const list62=(v)=>Array.isArray(v)?v:[]
const ROUTINE_FLAG_KINDS = new Set([
  'suggested_metric',
  'suggested_metric_redistributed_scope_slot',
  'jd_weave_code_fallback',
])

// Deterministic-critic issue types that are quality, not corruption:
// writer echoed originals / generic bullets. Admin review, not urgent.
const REVIEW_DETERMINISTIC_TYPES = new Set([
  'echo_rewrite',
  'generic_bullet',
  'metric_stacking',
])

export function computeAdminTriage({
  adminFlags = [],
  codeErrors = [],
  codeReviews = [],
  criticStatus = null,
  criticDegraded = false,
  criticUnresolved = false,
  deterministicIssues = [],
  identityIssues = [],
  guardErrors = [],
  guardReviews = [],
  degraded = false,
  linkedinTruthIssueCount = 0,
  diagnosisStatus = null,
} = {}) {
  const reasons = []
  const add = (kind, count, severity, weight) => {
    if (count > 0) reasons.push({ kind, count, severity, weight: weight * count })
  }
  const flags = Array.isArray(adminFlags) ? adminFlags : []
  const routineFlags = flags.filter((f) => ROUTINE_FLAG_KINDS.has(f?.kind))
  const nonRoutineFlags = flags.filter((f) => !ROUTINE_FLAG_KINDS.has(f?.kind))
  const detUrgent = list62(deterministicIssues)
    .filter((i) => !REVIEW_DETERMINISTIC_TYPES.has(i?.type))
  const detReview = list62(deterministicIssues)
    .filter((i) => REVIEW_DETERMINISTIC_TYPES.has(i?.type))

  add('writer_degraded', degraded===true ? 1 : 0, 'urgent', 100)
  add('code_check_errors', list62(codeErrors).length, 'urgent', 40)
  add('deterministic_corruption', detUrgent.length, 'urgent', 40)
  add('bullet_engine_guard_errors', list62(guardErrors).length, 'urgent', 40)
  add('identity_issues', list62(identityIssues).length, 'urgent', 30)
  add('critic_degraded', criticDegraded===true ? 1 : 0, 'review', 25)
  add('critic_unresolved', criticUnresolved===true ? 1 : 0, 'review', 20)
  add('deterministic_quality', detReview.length, 'review', 10)
  add('code_check_reviews', list62(codeReviews).length, 'review', 8)
  add('bullet_engine_guard_reviews', list62(guardReviews).length, 'review', 8)
  add('non_routine_admin_flags', nonRoutineFlags.length, 'review', 8)
  add('linkedin_truth_issues', n62(linkedinTruthIssueCount), 'review', 6)
  add('diagnosis_not_success',
    typeof diagnosisStatus==='string' && diagnosisStatus && diagnosisStatus !== 'SUCCESS' ? 1 : 0, 'review', 15)
  add('routine_usp_verification', routineFlags.length, 'routine', 1)

  const priority = reasons.some((r) => r.severity === 'urgent')
    ? 'urgent'
    : reasons.some((r) => r.severity === 'review')
      ? 'review'
      : 'routine'
  const score = reasons.reduce((n, r) => n + r.weight, 0)
  return {
    priority,
    score,
    reasons,
    routineFlagCount: routineFlags.length,
    nonRoutineFlagCount: nonRoutineFlags.length,
    needsAdminReview: priority !== 'routine',
    adminSendChecklistRequired: flags.length > 0,
    criticStatus,
  }
}

export default { computeAdminTriage }
