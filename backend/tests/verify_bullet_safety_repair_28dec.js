// Bullet safety repair (28 Dec 2026, Lane A): six-resume GPT-OSS
// verify held resume/prep 5/6 on safety faults code could repair
// precisely — invented bullet/unknown _split id (Alekya),
// undeclared weave (Sanjana, Deepanjan), qualifier dropped +
// invented metric (Sahil), invented skill (Darshan). Zero paid,
// no push: unit cases + replay of the saved six report.json
// shipped bullets through repair -> code checks -> bullet-engine
// guards -> ship-gate classification.
// Run: node backend/tests/verify_bullet_safety_repair_28dec.js
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { repairBulletSafety } from '../agents/resume/validation/bulletSafetyRepair.js'
import { checkRewrite, restoreDroppedQualifiers } from '../agents/resume/validation/rewriteGuards.js'
import { checkBulletEngine, skillProvedByOriginal } from '../agents/resume/bulletEngine/bulletGuards.js'
import { repairGuardErrors, computeShipGate, classifyShipGateReason } from '../agents/resume/validation/guardHardening.js'

let pass = 0, fail = 0
const ck = (name, fn) => {
  try { fn(); pass++; console.log(`PASS ${name}`) }
  catch (e) { fail++; console.log(`FAIL ${name}: ${e.message}`) }
}
const B = (over = {}) => ({
  bulletId: 'exp_001_b01', section: 'experience', company: 'Acme',
  isCurrentRole: false, isNewAdded: false,
  original: 'Built reports in SQL for the finance team.',
  rewritten: 'Built reports in SQL for the finance team.',
  addedMetrics: [], addedKeywords: [], metricStatus: 'none',
  ...over,
})
const KNOWN = ['exp_001_b01', 'exp_001_b02']

// ---- structural: unknown / split / duplicate / new-added ----
ck('unknown bullet id dropped + flagged, canonical kept', () => {
  const r = repairBulletSafety([B(), B({ bulletId: 'exp_009_b99', rewritten: 'Invented work in Kubernetes.' })],
    { knownBulletIds: KNOWN })
  assert.equal(r.bullets.length, 1)
  assert.deepEqual(r.dropped, ['exp_009_b99'])
  assert.ok(r.flags.some((f) => f.kind === 'bullet_safety_unknown_dropped'))
})
ck('code _split of canonical id kept with woven skill (Alekya shape)', () => {
  const orig = 'Integrated Jest and Winston for testing, using Microsoft Copilot to accelerate development and surface bottlenecks.'
  const r = repairBulletSafety([
    B({ bulletId: 'exp_001_b01', original: orig, rewritten: 'Integrated Jest and Winston for testing, using Microsoft Copilot.' }),
    B({ bulletId: 'exp_001_b01_split', original: orig, rewritten: 'Used Microsoft Copilot to accelerate development, including observability as part of this work.', addedKeywords: ['Observability'] }),
  ], { knownBulletIds: KNOWN, targetSkills: ['Observability'],
    weavePlan: { plans: [{ skill: 'Observability', lane: 'weave_anchor', anchorBulletId: 'exp_001_b01' }] } })
  assert.equal(r.bullets.length, 2)
  assert.ok(r.bullets[1].rewritten.includes('observability'))
  const code = checkRewrite({ bullets: r.bullets, knownBulletIds: KNOWN, existingSkills: [], targetSkills: ['Observability'] })
  assert.ok(!code.errors.some((e) => e.type === 'unknown_bullet_id'), JSON.stringify(code.errors))
  const guards = checkBulletEngine({ bullets: r.bullets, knownBulletIds: KNOWN, knownSkills: ['Observability'] })
  assert.ok(!guards.errors.some((e) => e.type === 'invented_bullet'), JSON.stringify(guards.errors))
})
ck('writer-forged _split of unknown base still dropped', () => {
  const r = repairBulletSafety([B({ bulletId: 'exp_009_b01_split' })], { knownBulletIds: KNOWN })
  assert.equal(r.bullets.length, 0)
})
ck('duplicate bulletId keeps first only', () => {
  const r = repairBulletSafety([B(), B({ rewritten: 'Built other reports in SQL.' })], { knownBulletIds: KNOWN })
  assert.equal(r.bullets.length, 1)
})
ck('new bullet proving only missing skill dropped; claimed-skill new bullet flagged', () => {
  const missing = repairBulletSafety([B({ bulletId: 'new1', isNewAdded: true, original: '', rewritten: 'Built Snowflake pipelines.', addedKeywords: ['Snowflake'] })],
    { knownBulletIds: KNOWN, claimedSkills: ['SQL'], targetSkills: ['Snowflake'] })
  assert.equal(missing.bullets.length, 0)
  const claimed = repairBulletSafety([B({ bulletId: 'new2', isNewAdded: true, original: '', rewritten: 'Built SQL reports for finance.', addedKeywords: ['SQL'], needsConfirmation: false })],
    { knownBulletIds: KNOWN, claimedSkills: ['SQL'] })
  assert.equal(claimed.bullets.length, 1)
  assert.equal(claimed.bullets[0].needsConfirmation, true)
})
ck('missing canonical bullet restored from original text', () => {
  const r = repairBulletSafety([B()], { knownBulletIds: KNOWN,
    bulletItems: [{ bulletId: 'exp_001_b01', text: B().original }, { bulletId: 'exp_001_b02', text: 'Ran weekly reconciliations in Excel.' }] })
  assert.equal(r.bullets.length, 2)
  assert.equal(r.bullets[1].rewritten, 'Ran weekly reconciliations in Excel.')
})

// ---- qualifier / dropped number (Sahil shape) ----
ck('qualifier restored precisely, baseline + rewrite kept', () => {
  const orig = 'Streamlined issue investigation with Microsoft Copilot, reducing turnaround time by approximately 40%.'
  const r = repairBulletSafety([B({ original: orig,
    rewritten: 'Streamline issue investigation with Microsoft Copilot, reducing turnaround time by 40% (down to about 6 days from about 10).',
    suggestedBaseline: 'down to about 6 days from about 10', metricStatus: 'suggested_unverified' })],
    { knownBulletIds: KNOWN })
  assert.ok(r.bullets[0].rewritten.includes('by approximately 40%'), r.bullets[0].rewritten)
  assert.ok(r.bullets[0].rewritten.includes('down to about 6 days'))
  assert.equal(r.bullets[0].suggestedBaseline, 'down to about 6 days from about 10')
})
ck('more-than qualifier restored on count and hours', () => {
  const a = restoreDroppedQualifiers('saving more than 8 hours each week', 'saved 8 hours each week')
  assert.equal(a.text, 'saved more than 8 hours each week')
  const b = restoreDroppedQualifiers('Standardized more than 20 claims guides', 'Standardized 20 claims guides')
  assert.equal(b.text, 'Standardized more than 20 claims guides')
})
ck('repairGuardErrors qualifier precise, no full revert', () => {
  const orig = 'Automated reports with Python, saving more than 8 hours of manual work each week.'
  const r = repairGuardErrors([B({ original: orig, rewritten: 'Automated reports with Python, saving 8 hours of manual work each week, including forecasting as part of this work.', addedKeywords: ['Forecasting'] })],
    [{ bulletId: 'exp_001_b01', text: orig }])
  assert.ok(r.bullets[0].rewritten.includes('more than 8 hours'), r.bullets[0].rewritten)
  assert.ok(r.bullets[0].rewritten.includes('forecasting'))
  assert.ok(r.repairs.some((x) => x.kind === 'qualifier_restored'))
})
ck('dropped original number reverts + re-attaches declared metric', () => {
  const orig = 'Cut audit errors by 35% with Python macros.'
  const r = repairBulletSafety([B({ original: orig,
    rewritten: 'Cut audit errors with Python macros across 12 teams.',
    addedMetrics: ['12 teams'], metricStatus: 'suggested_unverified' })],
    { knownBulletIds: KNOWN })
  assert.ok(r.bullets[0].rewritten.includes('35%'), r.bullets[0].rewritten)
  assert.ok(r.bullets[0].rewritten.includes('12 teams'))
})

// ---- invented / undeclared skill (Darshan, Sanjana, Deepanjan) ----
ck('invented tacked skill stripped, bullet otherwise intact (Golang shape)', () => {
  const orig = 'Took part in UAT for an SAP S/4HANA migration, testing inventory planning and MRP modules ahead of go-live.'
  const r = repairBulletSafety([B({ original: orig,
    rewritten: 'Contributed to UAT for a SAP S/4HANA migration, testing inventory planning and MRP modules, using Golang.' })],
    { knownBulletIds: KNOWN, claimedSkills: ['SAP S/4HANA', 'MRP'] })
  assert.ok(!/golang/i.test(r.bullets[0].rewritten), r.bullets[0].rewritten)
  assert.ok(r.bullets[0].rewritten.includes('MRP modules'))
})
ck('original proves skill under loose matching: no false undeclared weave', () => {
  assert.equal(skillProvedByOriginal('Data Validation',
    'Perform data profiling, validation, and reconciliation using Excel and AWS Glue'), true)
  assert.equal(skillProvedByOriginal('ETL/ELT Pipelines',
    'maintained ETL/ELT cloud pipelines in Google BigQuery'), true)
  assert.equal(skillProvedByOriginal('Golang', 'testing MRP modules in SAP'), false)
  const guards = checkBulletEngine({ bullets: [B({ isCurrentRole: true,
    original: 'Designed dimensional data models and maintained ETL/ELT cloud pipelines in Google BigQuery and dbt.',
    rewritten: 'Engineer dimensional models and maintain ETL/ELT pipelines in Google BigQuery and dbt.',
  })], knownBulletIds: KNOWN, knownSkills: ['ETL/ELT Pipelines', 'dbt', 'Google BigQuery'] })
  assert.ok(!guards.errors.some((e) => e.type === 'undeclared_skill_weave'), JSON.stringify(guards.errors))
})
ck('declared anchored weave never stripped (USP up)', () => {
  const r = repairBulletSafety([B({
    original: 'Built Tableau dashboards for KPI reporting to stakeholders.',
    rewritten: 'Built Tableau dashboards for KPI reporting, including Data Visualization as part of this work.',
    addedKeywords: ['Data Visualization'],
  })], { knownBulletIds: KNOWN, targetSkills: ['Data Visualization'],
    weavePlan: { plans: [{ skill: 'Data Visualization', lane: 'weave_anchor', anchorBulletId: 'exp_001_b01' }] } })
  assert.ok(r.bullets[0].rewritten.includes('Data Visualization'))
  assert.deepEqual(r.bullets[0].addedKeywords, ['Data Visualization'])
})
ck('declared skill from nowhere stripped + declaration removed', () => {
  const r = repairBulletSafety([B({
    rewritten: 'Built reports in SQL for the finance team, using Kubernetes.',
    addedKeywords: ['Kubernetes'],
  })], { knownBulletIds: KNOWN, claimedSkills: ['SQL'] })
  assert.ok(!/kubernetes/i.test(r.bullets[0].rewritten), r.bullets[0].rewritten)
  assert.deepEqual(r.bullets[0].addedKeywords, [])
})
ck('generic function word undeclared is declared, not stripped', () => {
  const r = repairBulletSafety([B({
    original: 'Prepared weekly inventory reports for warehouse teams.',
    rewritten: 'Prepared weekly inventory reports supporting logistics for warehouse teams.',
  })], { knownBulletIds: KNOWN, knownSkills: ['Logistics'] })
  assert.ok(r.bullets[0].rewritten.includes('logistics'))
  assert.ok(r.bullets[0].addedKeywords.some((k) => /logistics/i.test(k)))
})

// ---- invented metric ----
ck('undeclared number declared suggested_unverified with disclosure', () => {
  const r = repairBulletSafety([B({
    rewritten: 'Built reports in SQL for the finance team, covering 250K+ members.',
  })], { knownBulletIds: KNOWN })
  assert.ok(r.bullets[0].addedMetrics.length >= 1, JSON.stringify(r.bullets[0].addedMetrics))
  assert.equal(r.bullets[0].metricStatus, 'suggested_unverified')
  assert.ok(r.bullets[0].metricBasis.length >= 20)
  assert.ok(r.bullets[0].rewritten.includes('250K+'))
})
ck('baseline pair with cleared declaration re-declared, not double-counted', () => {
  const orig = 'Reduced report turnaround by 40% for the finance team.'
  const r = repairBulletSafety([B({ original: orig,
    rewritten: 'Reduced report turnaround by 40% (down to about 6 days from about 10) for the finance team.',
    suggestedBaseline: '', addedMetrics: [], metricStatus: 'none' })],
    { knownBulletIds: KNOWN })
  assert.equal(r.bullets[0].suggestedBaseline, 'down to about 6 days from about 10')
  assert.deepEqual(r.bullets[0].addedMetrics, [])
})
ck('too-large suggested percent stripped, original percent kept', () => {
  const orig = 'Automated compliance reports with Python and Excel macros.'
  const r = repairBulletSafety([B({ original: orig,
    rewritten: 'Automated compliance reports with Python and Excel macros, cutting errors by 95%.',
    addedMetrics: ['95%'], metricStatus: 'suggested_unverified' })],
    { knownBulletIds: KNOWN })
  assert.ok(!r.bullets[0].rewritten.includes('95%'), r.bullets[0].rewritten)
})
ck('multiplier declared; version number exempt', () => {
  const r = repairBulletSafety([B({
    original: 'Built React applications for the finance team.',
    rewritten: 'Built React 19 applications for the finance team, doubled report adoption.',
  })], { knownBulletIds: KNOWN, claimedSkills: ['React'] })
  assert.ok(r.bullets[0].addedMetrics.some((m) => /doubled/i.test(m)), JSON.stringify(r.bullets[0].addedMetrics))
  assert.ok(!r.bullets[0].addedMetrics.some((m) => String(m).includes('19')))
})

// ---- other safety classes ----
ck('placeholder + PII stripped; invented label reverts', () => {
  const p = repairBulletSafety([B({ rewritten: 'Built reports in SQL serving X+ users, contact jane@example.com for finance.' })],
    { knownBulletIds: KNOWN })
  assert.ok(!p.bullets[0].rewritten.includes('X+'), p.bullets[0].rewritten)
  assert.ok(!p.bullets[0].rewritten.includes('@'))
  const l = repairBulletSafety([B({ section: 'projects',
    original: 'Built a dashboard in Tableau for sales data.',
    rewritten: 'Built a personal project dashboard in Tableau for sales data.' })],
    { knownBulletIds: KNOWN, claimedSkills: ['Tableau'] })
  assert.equal(l.bullets[0].rewritten, 'Built a dashboard in Tableau for sales data.')
})
ck('invented outcome rolled back to original', () => {
  const orig = 'Built SQL reports for the finance team each week.'
  const r = repairBulletSafety([B({ original: orig,
    rewritten: 'Built SQL reports for the finance team, instituted test automation across releases.' })],
    { knownBulletIds: KNOWN })
  assert.equal(r.bullets[0].rewritten, orig)
})
ck('small fault still flag-only; safety remainder still holds', () => {
  assert.equal(classifyShipGateReason('code_tense'), 'small')
  assert.equal(classifyShipGateReason('bullet_engine_bullet_too_long'), 'small')
  const g = computeShipGate({ codeErrors: [{ type: 'tense', bulletId: 'x' }] })
  assert.equal(g.resumeHeld, false)
  assert.equal(g.flagged, true)
  const g2 = computeShipGate({ codeErrors: [{ type: 'invented_skill', bulletId: 'x' }] })
  assert.equal(g2.resumeHeld, true)
  assert.equal(g2.reportShips, true)
})

// ---- replay: saved six-resume verify reports (no LLM) ----
const base = path.join(os.homedir(), 'workspace/your_files/six-resume-verify-28dec')
const LANE_A_CODE = ['unknown_bullet_id', 'qualifier_dropped', 'dropped_number', 'invented_skill', 'metric_unflagged']
const LANE_A_GUARD = ['invented_bullet', 'undeclared_skill_weave', 'invented_metric']
for (const name of ['alekya', 'sanjana', 'haswanth', 'sahil', 'darshan', 'deepanjan']) {
  ck(`replay ${name}: Lane A safety faults repaired before hold`, () => {
    const report = JSON.parse(fs.readFileSync(path.join(base, name, 'report.json'), 'utf8'))
    const ra = report.resume_agent
    const bullets = ra.fullBulletRewrites
    const canonicalIds = bullets.map((b) => b.bulletId).filter((id) => !/_split\d*$/.test(id))
    const wall = Object.values(ra.categorizedSkills || {}).flat()
    const claimed = [...new Set([...wall, ...(ra.verifiedSkills || [])])]
    const target = ra.missingTargetKeywords || []
    const plan = ra.rewriteQualityGate?.bulletEngine?.weavePlan || {}
    const weavePlan = { plans: (plan.skillAssignments || []).map((a) => ({
      skill: a.skill, lane: 'weave_anchor', anchorBulletId: a.bulletId })) }
    const beforeKw = bullets.reduce((n, b) => n + (b.addedKeywords || []).length, 0)
    const r = repairBulletSafety(bullets, {
      knownBulletIds: canonicalIds, knownSkills: claimed,
      claimedSkills: claimed, targetSkills: target, weavePlan,
    })
    console.log(`  ${name}: repairs=[${r.repairs.join('; ') || 'none'}]`)
    const code = checkRewrite({ bullets: r.bullets, knownBulletIds: canonicalIds,
      existingSkills: claimed, targetSkills: target })
    const codeLeft = code.errors.filter((e) => LANE_A_CODE.includes(e.type))
    assert.deepEqual(codeLeft, [], `code remainder ${JSON.stringify(codeLeft)}`)
    const guards = checkBulletEngine({ bullets: r.bullets, knownBulletIds: canonicalIds,
      knownSkills: [...claimed, ...target],
      claimedOnlySkills: ra.rewriteQualityGate?.bulletEngine?.claimedOnlySkills || [],
      weavePlan })
    const guardLeft = guards.errors.filter((e) => LANE_A_GUARD.includes(e.type))
    assert.deepEqual(guardLeft, [], `guard remainder ${JSON.stringify(guardLeft)}`)
    // USP: declared woven keywords survive except a stripped
    // false claim (at most the offender count).
    const afterKw = r.bullets.reduce((n, b) => n + (b.addedKeywords || []).length, 0)
    assert.ok(afterKw >= beforeKw - 1, `woven keywords ${beforeKw}->${afterKw}`)
    if (name === 'alekya') {
      assert.ok(r.bullets.some((b) => b.bulletId === 'exp_002_b07_split'
        && /observability/i.test(b.rewritten)), 'split + woven Observability kept')
    }
    if (name === 'sahil') {
      const b08 = r.bullets.find((b) => b.bulletId === 'exp_001_b08')
      assert.ok(b08.rewritten.includes('approximately 40%'), b08.rewritten)
      assert.ok(b08.rewritten.includes('down to about 6 days'))
    }
    if (name === 'darshan') {
      assert.ok(!r.bullets.some((b) => /golang/i.test(b.rewritten)), 'Golang stripped')
    }
  })
}

console.log(`\n${pass} pass, ${fail} fail`)
process.exit(fail ? 1 : 0)
