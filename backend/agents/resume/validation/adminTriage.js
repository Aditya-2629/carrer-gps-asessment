/**
 * Admin triage discrimination (24 Dec 2026, CONTROLLABLE critic).
 *
 * Problem: needsAdminReview was true for 200/200 users because every
 * report carries routine USP flags (suggested_metric to verify on the
 * call, jd_weave_code_fallback disclosure). A flag that catches
 * everything triages nothing.
 *
 * Semantics now (repair-weightage, 28 Dec Lane C):
 * - priority 'urgent'  : true safety remainder only — invented/false
 *   claims, cross-candidate/identity/PII still in shipped text.
 *   Resume/prep may hold; the candidate report still ships flagged.
 * - priority 'review'  : admin eyes needed, NOTHING held — small
 *   faults (tense/density/shape/echo/generic), writer degraded with
 *   original-pointer fallback, critic unresolved, code/guard review
 *   issues, non-routine flags. Report/resume/prep ship flagged.
 * - priority 'routine' : only normal USP verification (suggested
 *   metrics / code-fallback weave disclosure, prep doc carries
 *   basis/swap). Admin send checklist still applies after booking
 *   (prep pending_admin_send); it is not a review alarm.
 * - needsAdminReview = priority !== 'routine'.
 * - adminSendChecklistRequired = any admin flag at all (routine incl.).
 * - score = deterministic queue-sort weight (higher = look first).
 * Admin panel UI is LAST/untouched; this is backend semantics only.
 */

import { faultClassKey, classifyShipGateReason } from './guardHardening.js'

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
  shipGate = null,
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

  // Same fault, three lane names (verify7: metric_unflagged +
  // invented_number + invented_metric on one bullet scored 40x3).
  // Count each bullet+fault-class once across the urgent lanes, in
  // code -> deterministic -> bullet-engine order; priority unchanged.
  const seenFaults = new Set()
  // Safety vs small split per lane (same dedupe order as before):
  // only a safety/unclassified remainder is urgent + resume-held;
  // a small remainder is review + ships flagged. Writer degraded
  // ships on the original-pointer fallback, so it is review.
  const splitSafety = (issues) => {
    const uniq = list62(issues).filter((i) => {
      const key = faultClassKey(i)
      if (!key) return true
      if (seenFaults.has(key)) return false
      seenFaults.add(key)
      return true
    })
    const safety = uniq.filter((i) =>
      classifyShipGateReason(i?.type || i?.kind) !== 'small').length
    return { safety, small: uniq.length - safety }
  }
  const codeSplit = splitSafety(codeErrors)
  const detSplit = splitSafety(detUrgent)
  const guardSplit = splitSafety(guardErrors)
  const identityList = list62(identityIssues)
  const identitySafety = identityList.filter((i) => i?.resolved !== true
    && classifyShipGateReason(i?.type || i?.kind) !== 'small').length
  add('safety_code_check_errors', codeSplit.safety, 'urgent', 40)
  add('safety_deterministic_corruption', detSplit.safety, 'urgent', 40)
  add('safety_bullet_engine_guard_errors', guardSplit.safety, 'urgent', 40)
  add('safety_identity_issues', identitySafety, 'urgent', 30)
  add('writer_degraded', degraded===true ? 1 : 0, 'review', 25)
  add('small_code_check_errors', codeSplit.small, 'review', 12)
  add('small_deterministic_errors', detSplit.small, 'review', 12)
  add('small_bullet_engine_guard_errors', guardSplit.small, 'review', 12)
  add('identity_issues_resolved_or_small',
    identityList.length - identitySafety, 'review', 8)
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
  const rawSafetyCount = codeSplit.safety + detSplit.safety + guardSplit.safety + identitySafety
  // Sprint 5Q: align adminTriage strictly with canonical post-revert shipGate.
  // Downgraded-to-revert items stay review/audit notes — NEVER resumeHeld/prepHeld/safetyFaultCount.
  const hasPostRevertGate = shipGate && typeof shipGate === 'object'
  const gateResumeHeld = hasPostRevertGate
    ? Boolean(shipGate.resumeHeld ?? shipGate.hardBlocked ?? shipGate.shipGateAudit?.hardBlocked)
    : null
  const gatePrepHeld = hasPostRevertGate
    ? Boolean(shipGate.prepHeld ?? gateResumeHeld)
    : null
  const gateSafetyList = hasPostRevertGate && Array.isArray(shipGate.shipGateAudit?.safetyReasons)
    ? shipGate.shipGateAudit.safetyReasons
    : (hasPostRevertGate && Array.isArray(shipGate.safetyReasons) ? shipGate.safetyReasons : null)
  const alignedSafetyCount = hasPostRevertGate
    ? (gateResumeHeld ? Math.max(gateSafetyList ? gateSafetyList.length : rawSafetyCount, gateSafetyList?.length || 0) : 0)
    : rawSafetyCount
  const alignedResumeHeld = hasPostRevertGate ? gateResumeHeld : (priority === 'urgent')
  const alignedPrepHeld = hasPostRevertGate ? gatePrepHeld : (priority === 'urgent')
  const alignedPriority = (hasPostRevertGate && !gateResumeHeld && priority === 'urgent')
    ? 'review'
    : priority
  const downgradedCount = hasPostRevertGate && Array.isArray(shipGate.shipGateAudit?.downgradedToRevert)
    ? shipGate.shipGateAudit.downgradedToRevert.length : 0
  return {
    priority: alignedPriority,
    score,
    reasons,
    routineFlagCount: routineFlags.length,
    nonRoutineFlagCount: nonRoutineFlags.length,
    needsAdminReview: alignedPriority !== 'routine',
    adminSendChecklistRequired: flags.length > 0,
    // Disposition mirror: report never held; resume/prep held only
    // on a safety remainder. needsAdminReview alone holds nothing.
    reportShips: true,
    resumeHeld: alignedResumeHeld,
    prepHeld: alignedPrepHeld,
    safetyFaultCount: alignedSafetyCount,
    downgradedToRevertCount: downgradedCount,
    smallFaultCount: codeSplit.small + detSplit.small + guardSplit.small,
    criticStatus,
  }
}

export default { computeAdminTriage }
