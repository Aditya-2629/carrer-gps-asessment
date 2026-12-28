// Ship-gate reasons audit (28 Dec 2026, after verify7 lanes A/B/C).
// Zero paid, no push. Lane C note: bulletEngine/qualityLanes blockers
// missing from shipGate.reasons, same fault triple-counted across
// code/deterministic/bullet-engine lanes, needsAdminReview mirroring
// (top-level false hid nested true). Plus audit-hunt faults:
// duplicate metric variant phrasing shipped unflagged, opener repair
// creating gerund-coordination fault, LinkedIn finding hidden in
// diagnosis unknowns.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { computeShipGate } from '../agents/resume/validation/guardHardening.js'
import { computeAdminTriage } from '../agents/resume/validation/adminTriage.js'
import { extractShipGate, extractNeedsAdminReview, extractAdminTriage, leadV2Flags }
  from '../services/adminV2View.js'
import { reconcileShippedMetrics }
  from '../agents/resume/validation/baselineMetric27Dec.js'
import { repairFinalTenseBullet }
  from '../agents/resume/validation/dictionaryRepair.js'
import { buildCauseDossier } from '../services/dynamicDiagnosis/causeDossier.js'
import { judgeDiagnosis } from '../services/dynamicDiagnosis/diagnosisJudge.js'

let pass = 0, fail = 0
const ck = (name, fn) => {
  try { fn(); pass++; console.log(`PASS ${name}`) }
  catch (e) { fail++; console.log(`FAIL ${name}: ${e.message}`) }
}

// ---- reasons understatement ----
ck('bulletEngine-only blocker blocks with reason', () => {
  const g = computeShipGate({ guardErrors: [{ type: 'invented_outcome_claim', bulletId: 'p1' }] })
  assert.equal(g.blocked, true)
  assert.deepEqual(g.reasons, ['bullet_engine_invented_outcome_claim'])
})
ck('qualityLanes gate fail blocks with check numbers', () => {
  const g = computeShipGate({ qualityLanes: { gatePass: false,
    blockReasons: [{ check: '39 mid-bullet tense' }, { check: '53 summary repeat' }] } })
  assert.equal(g.blocked, true)
  assert.deepEqual(g.reasons, ['quality_lanes_check_39', 'quality_lanes_check_53'])
})
ck('qualityLanes degraded + rollback block; reader flag alone does not', () => {
  assert.deepEqual(computeShipGate({ qualityLanes: { degraded: true } }).reasons,
    ['quality_lanes_degraded'])
  assert.deepEqual(computeShipGate({ qualityLanes: { rollback: { rollbackAll: true } } }).reasons,
    ['quality_lanes_rolled_back'])
  assert.equal(computeShipGate({ qualityLanes: { gatePass: true,
    reader: { flag: 'weak', score: 5 } } }).blocked, false)
})
ck('clean lanes stay clear', () => {
  assert.equal(computeShipGate({ diagnosisStatus: 'SUCCESS', codeErrors: [],
    guardErrors: [], qualityLanes: { gatePass: true, blockReasons: [] } }).blocked, false)
})

// ---- triple count ----
const triple = {
  codeErrors: [{ type: 'metric_unflagged', bulletId: 'exp_001_b08' }],
  deterministicIssues: [{ type: 'invented_number', bulletId: 'exp_001_b08', severity: 'error' }],
  guardErrors: [{ type: 'invented_metric', bulletId: 'exp_001_b08' }],
}
ck('same fault 3 lane names = 1 ship-gate reason', () => {
  assert.deepEqual(computeShipGate(triple).reasons, ['code_metric_unflagged'])
})
ck('same fault 3 lane names = triage counted once', () => {
  const t = computeAdminTriage(triple)
  assert.equal(t.priority, 'urgent')
  assert.equal(t.score, 40)
  assert.equal(t.reasons.length, 1)
})
ck('distinct faults on distinct bullets still all count', () => {
  const g = computeShipGate({
    codeErrors: [{ type: 'metric_unflagged', bulletId: 'b1' }],
    guardErrors: [{ type: 'invented_metric', bulletId: 'b2' },
      { type: 'undeclared_skill_weave', bulletId: 'b1' }],
    qualityLanes: { gatePass: false, blockReasons: [{ check: '39 tense' }] },
  })
  assert.deepEqual(g.reasons, ['code_metric_unflagged',
    'bullet_engine_invented_metric', 'bullet_engine_undeclared_skill_weave',
    'quality_lanes_check_39'])
  const t = computeAdminTriage({
    codeErrors: [{ type: 'metric_unflagged', bulletId: 'b1' }],
    guardErrors: [{ type: 'invented_metric', bulletId: 'b2' }] })
  assert.equal(t.score, 80)
})

// ---- verify7 replay shape ----
ck('verify7 shape: reasons now carry bullet-engine + quality-lanes', () => {
  const g = computeShipGate({
    diagnosisStatus: 'JUDGE_REJECTED',
    codeErrors: [{ type: 'metric_unflagged', bulletId: 'exp_001_b08' },
      { type: 'metric_unflagged', bulletId: 'exp_002_b02' }],
    criticUnresolved: true,
    deterministicIssues: [
      { type: 'invented_number', bulletId: 'exp_001_b08', severity: 'error' },
      { type: 'invented_number', bulletId: 'exp_002_b02', severity: 'error' },
      { type: 'invented_number', bulletId: 'exp_002_b03', severity: 'error' },
      { type: 'metric_stacking', bulletId: 'exp_002_b04', severity: 'error' }],
    guardErrors: [
      { type: 'invented_metric', bulletId: 'exp_001_b08' },
      { type: 'invented_metric', bulletId: 'exp_002_b02' },
      { type: 'undeclared_skill_weave', bulletId: 'exp_002_b03' },
      { type: 'invented_metric', bulletId: 'exp_002_b03' },
      { type: 'invented_outcome_claim', bulletId: 'proj_001_b01' }],
    qualityLanes: { gatePass: false, blockReasons: [
      { check: '39 mid-bullet tense' }, { check: '53 summary repeat' }] },
  })
  assert.equal(g.blocked, true)
  for (const r of ['diagnosis_judge_rejected', 'code_metric_unflagged',
    'critic_unresolved', 'deterministic_metric_stacking',
    'bullet_engine_undeclared_skill_weave',
    'bullet_engine_invented_outcome_claim',
    'quality_lanes_check_39', 'quality_lanes_check_53'])
    assert.ok(g.reasons.includes(r), `${r} missing from ${g.reasons}`)
  // exp_002_b03 invented number: deterministic name kept, guard dup gone
  assert.ok(g.reasons.includes('deterministic_invented_number'))
  assert.ok(!g.reasons.includes('bullet_engine_invented_metric'))
})

// ---- mirroring ----
ck('needsAdminReview OR: top false cannot hide nested true/blocked', () => {
  assert.equal(extractNeedsAdminReview({ needsAdminReview: false,
    rewriteQualityGate: { needsAdminReview: true } }), true)
  assert.equal(extractNeedsAdminReview({ needsAdminReview: false,
    shipGate: { blocked: true, reasons: ['code_x'] } }), true)
  assert.equal(extractNeedsAdminReview({ needsAdminReview: false,
    rewriteQualityGate: { needsAdminReview: false,
      adminTriage: { priority: 'urgent', needsAdminReview: true } } }), true)
  assert.equal(extractNeedsAdminReview({ needsAdminReview: false }), false)
  assert.equal(extractNeedsAdminReview({}), null)
})
ck('shipGate merge: unblocked copy cannot shadow blocked copy', () => {
  const g = extractShipGate({ shipGate: { blocked: false, reasons: [] },
    rewriteQualityGate: { shipGate: { blocked: true,
      reasons: ['diagnosis_judge_rejected', 'bullet_engine_invented_metric'] } },
    prep: { shipGate: { blocked: true, reasons: ['code_tense'] } } })
  assert.equal(g.blocked, true)
  assert.deepEqual([...g.reasons].sort(),
    ['bullet_engine_invented_metric', 'code_tense', 'diagnosis_judge_rejected'])
  assert.equal(extractShipGate({ shipGate: { blocked: false, reasons: [] } }).blocked, false)
  assert.equal(extractShipGate({}), null)
})
ck('triage merge: routine copy cannot shadow urgent copy', () => {
  const t = extractAdminTriage({ adminTriage: { priority: 'routine', score: 5 },
    rewriteQualityGate: { adminTriage: { priority: 'urgent', score: 200 } } })
  assert.equal(t.priority, 'urgent')
})
ck('leadV2Flags: blocked gate raises needsAdminReview', () => {
  const f = leadV2Flags({ aiReport: { needsAdminReview: false,
    shipGate: { blocked: true, reasons: ['code_x'] } } })
  assert.equal(f.shipGateBlocked, true)
  assert.equal(f.needsAdminReview, true)
})
ck('verify7 report.json: extract reads true + blocked (real shape)', () => {
  const p = '/home/hatch/workspace/your_files/alekya-gptoss-verify7-28dec/report.json'
  if (!fs.existsSync(p)) return // fixture optional outside this box
  const d = JSON.parse(fs.readFileSync(p, 'utf8'))
  const r = d.aiReport || d.report || d
  assert.equal(r.needsAdminReview, false) // shipped mirror fault
  assert.equal(extractNeedsAdminReview(r), true)
  assert.equal(extractShipGate(r).blocked, true)
  assert.equal(leadV2Flags({ aiReport: r }).needsAdminReview, true)
})

// ---- hunt: duplicate metric variant phrasing ----
ck('duplicate metric unstrippable clause stays declared+flagged, never unflagged', () => {
  const r = reconcileShippedMetrics([
    { bulletId: 'a', original: 'Built dashboards.',
      rewritten: 'Built dashboards for 35K+ users.',
      addedMetrics: ['35K+ users'], metricStatus: 'suggested_unverified' },
    { bulletId: 'b', original: 'Built APIs.',
      rewritten: 'Built APIs serving 35K+ users daily.',
      addedMetrics: ['35K+ users'], metricStatus: 'suggested_unverified' }])
  assert.deepEqual(r.bullets[1].addedMetrics, ['35K+ users'])
  assert.equal(r.bullets[1].metricStatus, 'suggested_unverified')
  assert.ok(r.flags.some((f) => f.kind === 'duplicate_metric_claim_kept_flagged'))
  assert.equal(r.declared, r.inText)
})
ck('duplicate declaration same bullet deduped, text once', () => {
  const r = reconcileShippedMetrics([
    { bulletId: 'a', original: 'Built dashboards.',
      rewritten: 'Built dashboards for 35K+ users.',
      addedMetrics: ['35K+ users', '35K users'],
      metricStatus: 'suggested_unverified' }])
  assert.equal(r.bullets[0].addedMetrics.length, 1)
  assert.equal(r.declared, r.inText)
})

// ---- hunt: opener repair creating gerund fault ----
ck('opener ing->base then coordinated gerund repaired same pass', () => {
  const r = repairFinalTenseBullet(
    'Cutting latency and lifting efficiency across apps.', { current: true })
  assert.equal(r.text, 'Cut latency and lift efficiency across apps.')
  assert.equal(r.issues.length, 0)
  const r2 = repairFinalTenseBullet(
    'Building dashboards and lifting efficiency across apps.', { current: true })
  assert.equal(r2.text, 'Build dashboards and lift efficiency across apps.')
})
ck('legal participle chain untouched by second pass', () => {
  const t = 'Connected React to APIs, cutting latency by 40% and lifting efficiency by 40%.'
  assert.equal(repairFinalTenseBullet(t, { current: false }).text, t)
})

// ---- hunt: LinkedIn finding hidden in unknowns ----
ck('judge: LinkedIn finding in unknowns flags; honest absence passes', () => {
  const V7 = '/home/hatch/workspace/your_files/alekya-gptoss-verify7-28dec'
  if (!fs.existsSync(`${V7}/resp-8.json`)) return
  const att2 = JSON.parse(JSON.parse(
    fs.readFileSync(`${V7}/resp-8.json`, 'utf8'))
    .response.choices[0].message.content)
  const dossier = buildCauseDossier({
    answers: { name: 'A', visa: 'F1 OPT',
      targetRole: 'Senior Full Stack Software Developer',
      applications90d: 300, recruiterScreens: 15, technicalRounds: 8,
      finalRounds: 3, offers: 0 },
    targetRole: 'Senior Full Stack Software Developer', resumeAgent: null,
    keywordAlignment: { matchedInExperience: ['React'],
      missingFromResume: ['Kafka'], marketMatchPct: 25 },
    funnelStages: { applications90d: 300, recruiterScreens: 15,
      technicalRounds: 8, finalRounds: 3, offers: 0 },
    resumeJson: { experiences: [{ title: 'Dev', company: 'Collabera',
      bullets: ['Built React apps'] }] },
    linkedinAgent: null,
  })
  const playbook = [{ id: 'SIT-01' }, { id: 'SIT-05' }, { id: 'SIT-07' }, { id: 'SIT-09' }]
  const bad = JSON.parse(JSON.stringify(att2))
  bad.unknowns = ['Your LinkedIn headline is weak and visibility is low, recruiters cannot find you.']
  assert.ok(judgeDiagnosis({ diagnosis: bad, dossier, playbookReference: playbook })
    .flags.some((f) => /LinkedIn data does not exist/.test(f)))
  const honest = JSON.parse(JSON.stringify(att2))
  honest.unknowns = ['LinkedIn profile was not provided, so headline quality is unknown.']
  assert.ok(!judgeDiagnosis({ diagnosis: honest, dossier, playbookReference: playbook })
    .flags.some((f) => /LinkedIn data does not exist/.test(f)))
})

console.log(`\nshipgate-reasons-audit: ${pass} pass, ${fail} fail`)
process.exit(fail ? 1 : 0)
