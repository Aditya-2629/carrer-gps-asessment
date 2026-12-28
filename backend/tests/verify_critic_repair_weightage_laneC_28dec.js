// Lane C ship-gate/report-blocking audit (28 Dec 2026). Zero paid.
// Rule: repair weightage highest, fallback if repair fails, block
// NEVER for a small fault, candidate/report never wasted.
// needsAdminReview = admin flag only for small faults (report,
// resume, prep all ship). True safety (invented facts, false
// claims, cross-candidate) may hold resume/prep; report still
// ships flagged. Stub evaluate/repair/fallback — no LLM calls.
import assert from 'node:assert/strict'
import {
  computeShipGate, classifyShipGateReason, shipGateDisposition,
  resolveShipGateRepairFirst,
} from '../agents/resume/validation/guardHardening.js'
import { computeAdminTriage }
  from '../agents/resume/validation/adminTriage.js'
import {
  extractShipGate, extractNeedsAdminReview, evaluateShipGateForDeliver,
  leadV2Flags,
} from '../services/adminV2View.js'

let pass = 0, fail = 0
const ck = (name, fn) => {
  try { fn(); pass++; console.log(`PASS ${name}`) }
  catch (e) { fail++; console.log(`FAIL ${name}: ${e.message}`) }
}
const ack = async (name, fn) => {
  try { await fn(); pass++; console.log(`PASS ${name}`) }
  catch (e) { fail++; console.log(`FAIL ${name}: ${e.message}`) }
}

// ---- classification ----
ck('small faults classified small (tense/density/shape/diagnosis/degraded)', () => {
  for (const r of ['code_tense', 'quality_lanes_check_1',
    'quality_lanes_check_39', 'quality_lanes_check_4',
    'diagnosis_judge_rejected', 'quality_lanes_degraded',
    'quality_lanes_rolled_back', 'critic_unresolved',
    'deterministic_echo_rewrite', 'deterministic_metric_stacking',
    'bullet_engine_keyword_dropped', 'code_empty_bullet'])
    assert.equal(classifyShipGateReason(r), 'small', r)
})
ck('safety faults classified safety (invented/false/cross-candidate)', () => {
  for (const r of ['code_invented_skill', 'code_metric_unflagged',
    'deterministic_invented_number', 'bullet_engine_invented_metric',
    'bullet_engine_undeclared_skill_weave', 'code_skill_no_sense',
    'code_yoe_invented', 'code_pii_in_bullet', 'code_unknown_bullet_id',
    'identity_cross_candidate', 'code_negation_flip',
    'quality_lanes_check_24', 'quality_lanes_check_53',
    'quality_lanes_check_70', 'deterministic_x_placeholder'])
    assert.equal(classifyShipGateReason(r), 'safety', r)
})

// ---- small fault: ships flagged, nothing held ----
ck('small fault gate: flagged, not blocked, report+resume+prep ship', () => {
  const g = computeShipGate({
    diagnosisStatus: 'JUDGE_REJECTED',
    codeErrors: [{ type: 'tense', bulletId: 'b1' }],
    qualityLanes: { gatePass: false, blockReasons: [{ check: '39 mid-bullet tense' }] },
    repairAttempted: true, fallbackAttempted: true,
  })
  assert.equal(g.flagged, true)
  assert.equal(g.blocked, false)
  assert.equal(g.reportShips, true)
  assert.equal(g.resumeHeld, false)
  assert.equal(g.prepHeld, false)
  assert.equal(g.resumePrepDeliveryAllowed, true)
  assert.equal(g.needsAdminReview, true) // admin flag only
  assert.deepEqual(g.safetyReasons, [])
})
ck('small fault triage: review not urgent, nothing held', () => {
  const t = computeAdminTriage({
    codeErrors: [{ type: 'tense', bulletId: 'b1' }],
    deterministicIssues: [{ type: 'metric_stacking', bulletId: 'b2', severity: 'error' }],
    degraded: true,
  })
  assert.equal(t.priority, 'review')
  assert.equal(t.needsAdminReview, true)
  assert.equal(t.reportShips, true)
  assert.equal(t.resumeHeld, false)
  assert.equal(t.safetyFaultCount, 0)
})
ck('legacy blocked=true small copy reclassified: delivery allowed', () => {
  const report = { needsAdminReview: false,
    rewriteQualityGate: { shipGate: { blocked: true,
      reasons: ['code_tense', 'critic_unresolved'] } } }
  const g = extractShipGate(report)
  assert.equal(g.blocked, false)
  assert.equal(g.flagged, true)
  assert.equal(extractNeedsAdminReview(report), true)
  const d = evaluateShipGateForDeliver({ aiReport: report }, {})
  assert.equal(d.allowed, true)
  assert.equal(d.resumeAllowed, true)
  assert.equal(d.prepAllowed, true)
  assert.equal(leadV2Flags({ aiReport: report }).shipGateBlocked, false)
  assert.equal(leadV2Flags({ aiReport: report }).shipGateFlagged, true)
})

// ---- safety fault: report ships, resume/prep held ----
ck('safety gate: report ships flagged, resume/prep held', () => {
  const g = computeShipGate({
    codeErrors: [{ type: 'invented_skill', bulletId: 'b1' },
      { type: 'tense', bulletId: 'b2' }],
    repairAttempted: true, fallbackAttempted: true,
  })
  assert.equal(g.blocked, true)
  assert.equal(g.reportShips, true)
  assert.equal(g.reportDeliveryAllowed, true)
  assert.equal(g.resumeHeld, true)
  assert.equal(g.prepHeld, true)
  assert.deepEqual(g.safetyReasons, ['code_invented_skill'])
  assert.deepEqual(g.smallFaultReasons, ['code_tense'])
})
ck('safety triage urgent + deliver holds resume/prep, report allowed, override releases', () => {
  const t = computeAdminTriage({
    codeErrors: [{ type: 'metric_unflagged', bulletId: 'b1' }] })
  assert.equal(t.priority, 'urgent')
  assert.equal(t.resumeHeld, true)
  assert.equal(t.reportShips, true)
  const user = { aiReport: { shipGate: { blocked: true,
    reasons: ['code_invented_skill'] } } }
  const d = evaluateShipGateForDeliver(user, {})
  assert.equal(d.allowed, true) // report/unlock never held
  assert.equal(d.resumeAllowed, false)
  assert.equal(d.prepAllowed, false)
  const o = evaluateShipGateForDeliver(user, { overrideShipGate: true })
  assert.equal(o.resumeAllowed, true)
  assert.equal(o.override, true)
})
ck('unresolved identity safety holds; resolved-by-repair identity flags only', () => {
  const held = computeShipGate({ identityIssues:
    [{ type: 'cross_candidate', bulletId: 'b1' }] })
  assert.equal(held.resumeHeld, true)
  assert.equal(held.reportShips, true)
  const repaired = computeShipGate({ identityIssues:
    [{ type: 'invented_skill', bulletId: 'b1', resolved: true }] })
  assert.equal(repaired.flagged, false)
  assert.equal(repaired.resumeHeld, false)
})
ck('unclassified reason: report ships, resume held until classified', () => {
  const g = shipGateDisposition(['code_brand_new_fault'])
  assert.equal(g.reportShips, true)
  assert.equal(g.resumeHeld, true)
  assert.deepEqual(g.unknownReasons, ['code_brand_new_fault'])
})

// ---- repair first, fallback second, flag/hold last (stubs) ----
await ack('repair attempted first and fixes small fault: no fallback, ships clean', async () => {
  const order = []
  const r = await resolveShipGateRepairFirst({
    initial: { faults: ['code_tense'] },
    evaluate: (s) => computeShipGate({
      codeErrors: s.faults.map((f) => ({ type: f.replace('code_', '') })) }),
    repair: (s) => { order.push('repair'); return { faults: [] } },
    fallback: (s) => { order.push('fallback'); return s },
  })
  assert.deepEqual(order, ['repair'])
  assert.equal(r.shipGate.flagged, false)
  assert.equal(r.repairAttempted, true)
  assert.equal(r.fallbackAttempted, false)
})
await ack('repair fails, fallback attempted second: small remainder ships flagged', async () => {
  const order = []
  const r = await resolveShipGateRepairFirst({
    initial: { faults: ['code_tense'] },
    evaluate: (s) => computeShipGate({
      codeErrors: s.faults.map((f) => ({ type: f.replace('code_', '') })) }),
    repair: (s) => { order.push('repair'); return s }, // repair cannot fix
    fallback: (s) => { order.push('fallback'); return s }, // fallback keeps original, tense remains
  })
  assert.deepEqual(order, ['repair', 'fallback'])
  assert.equal(r.shipGate.flagged, true)
  assert.equal(r.shipGate.blocked, false)
  assert.equal(r.shipGate.reportShips, true)
  assert.equal(r.shipGate.resumeHeld, false)
  assert.equal(r.shipGate.needsAdminReview, true)
})
await ack('repair+fallback fail on safety: report ships, only resume held', async () => {
  const order = []
  const r = await resolveShipGateRepairFirst({
    initial: { faults: ['code_invented_skill'] },
    evaluate: (s) => computeShipGate({
      codeErrors: s.faults.map((f) => ({ type: f.replace('code_', '') })) }),
    repair: (s) => { order.push('repair'); return s },
    fallback: (s) => { order.push('fallback'); return s },
  })
  assert.deepEqual(order, ['repair', 'fallback'])
  assert.equal(r.shipGate.reportShips, true)
  assert.equal(r.shipGate.resumeHeld, true)
  assert.equal(r.shipGate.prepHeld, true)
})
await ack('throwing repair/fallback never wastes candidate: small ships flagged', async () => {
  const r = await resolveShipGateRepairFirst({
    initial: { faults: ['code_tense'] },
    evaluate: (s) => computeShipGate({
      codeErrors: s.faults.map((f) => ({ type: f.replace('code_', '') })) }),
    repair: () => { throw new Error('repair boom') },
    fallback: () => { throw new Error('fallback boom') },
  })
  assert.equal(r.shipGate.reportShips, true)
  assert.equal(r.shipGate.resumeHeld, false)
  assert.ok(r.attempts.some((a) => a.startsWith('repair_failed')))
})

console.log(`\ncritic-repair-weightage-laneC: ${pass} pass, ${fail} fail`)
process.exit(fail ? 1 : 0)
