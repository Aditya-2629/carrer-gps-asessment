/**
 * Lane A audit fixes (28 Dec 2026, local stub only — no paid API):
 * 1. Version numbers (Bootstrap 4.x / Angular 12 / React 18) and
 *    years counted as quantified metrics, shrinking the suggested
 *    budget (2 instead of 5). They must not count; real original
 *    metrics still count and stay untouched.
 * 2. Guard dropped a clean rewrite when its metric basis was not
 *    stored. It must be kept, basis reconstructed + flagged honestly.
 * Run: node backend/tests/verify_laneA_metric_budget_basis_28dec.js
 */
import assert from 'node:assert/strict'
import { planDensityMetrics, hasMetricNumber } from '../agents/resume/bulletEngine/metricDensity.js'
import { hasMetricNumber as codeHasMetric } from '../agents/resume/validation/codeEnforcement.js'
import { stripCodedNames } from '../agents/resume/validation/checklistAudit.js'
import {
  classifyMetric, docxGate, suggestedMetricPolicyViolations,
} from '../agents/resume/bulletEngine/metricLadder.js'
import { checkRewrite } from '../agents/resume/validation/rewriteGuards.js'
import { gateBulletsForDocx } from '../services/confirmationRecord.js'
import { normalizeSuggestedMetrics } from '../agents/resume/market/smartKeywordWeaver.js'

let pass = 0, fail = 0
const check = (name, fn) => {
  try { fn(); pass++; console.log('PASS', name) }
  catch (e) { fail++; console.log('FAIL', name, '-', e.message) }
}

check('version/year bullets are not quantified (all detectors)', () => {
  const notQuantified = [
    'Led Bootstrap 4.x to 5.x migration of shared UI components',
    'Built Angular 12 applications for HR modules',
    'Built Angular (7/10/12) front ends with React 18 and TypeScript 5.x',
    'Delivered HTML5/CSS3 pages meeting WCAG 2.1 AA and Section 508',
    'Secured APIs with OAuth 2.0 over 6 years since 2021, 24/7 support',
  ]
  for (const t of notQuantified) {
    assert.equal(hasMetricNumber(t), false, `density: ${t}`)
    assert.equal(codeHasMetric(t), false, `codeEnforcement: ${t}`)
    assert.equal(/\d/.test(stripCodedNames(t)), false, `checklist: ${t} -> ${stripCodedNames(t)}`)
  }
})

check('real original metrics still count (untouched)', () => {
  for (const t of [
    'Cut data-retrieval latency by 40% for bank teams',
    'Remediated platform serving 100,000+ bank employees',
    'Built 18 dashboards for operations reviews',
    'Saved 3.5 hours weekly; Java 17 services for 40+ users',
    'Improved P95 latency for checkout APIs',
  ]) assert.equal(hasMetricNumber(t), true, t)
})

check('suggested allocation reaches intended 5 (was budget 2)', () => {
  const mk = (bulletId, company, isCurrentRole, rewritten) => ({
    bulletId, section: 'experience', company, isCurrentRole,
    original: rewritten, rewritten, addedMetrics: [], addedKeywords: [],
  })
  // 10 bullets, zero real metrics; 3 carry only version numbers.
  // Before fix: quantifiedBefore=3 -> needOverall/budget=2.
  const bullets = [
    mk('b1', 'CoA', true, 'Delivered Angular 12 dashboards for monthly business reviews with operations leadership'),
    mk('b2', 'CoA', true, 'Built Bootstrap 4.x reporting views tracking KPI movement for stakeholder reviews'),
    mk('b3', 'CoA', true, 'Automated recurring Excel checks and reduced manual review time for the operations team'),
    mk('b4', 'CoA', true, 'Prepared claims and eligibility data from multiple sources for monthly reporting'),
    mk('b5', 'CoA', true, 'Maintained recurring trackers and scripts for the operations reporting team'),
    mk('b6', 'CoB', false, 'Validated eligibility and EHR records to catch missing, duplicate and inconsistent records before reporting'),
    mk('b7', 'CoB', false, 'Joined data from multiple source systems to prepare reporting extracts for analysis'),
    mk('b8', 'CoB', false, 'Built ETL pipelines loading data feeds into the reporting warehouse'),
    mk('b9', 'CoB', false, 'Maintained Git-versioned SQL scripts and a data dictionary, so report rework dropped'),
    mk('b10', 'CoB', false, 'Delivered React 18 dashboards used in business reviews by department leaders'),
  ]
  const r = planDensityMetrics(bullets, { jdLabels: [], level: 'mid', roleFamily: 'data_analyst' })
  assert.equal(r.density.quantifiedBefore, 0, JSON.stringify(r.density))
  assert.equal(r.density.needOverall, 5)
  assert.equal(r.density.budget, 5)
  assert.equal(r.added.length, 5, JSON.stringify(r.added.map((a) => [a.bulletId, a.metric])))
  // A version-only bullet is now a metric candidate and got one.
  assert.ok(r.added.some((a) => a.bulletId === 'b1'), 'Angular 12 bullet received suggested metric')
  const b1 = r.bullets.find((b) => b.bulletId === 'b1')
  assert.ok(b1.rewritten.includes('Angular 12'), 'original version text untouched')
})

const cleanNoBasis = {
  bulletId: 'exp_001_b01', section: 'experience', company: 'SampleCorp',
  isCurrentRole: false,
  original: 'Maintained reporting workflow for operations teams and tracked exceptions',
  rewritten: 'Streamlined reporting workflow for operations teams, cutting exception handling effort by about 25%',
  rewrittenText: 'Streamlined reporting workflow for operations teams, cutting exception handling effort by about 25%',
  addedKeywords: [], addedMetrics: ['25%'], metricStatus: 'suggested_unverified',
  // metricBasis deliberately not stored
}

check('clean rewrite without stored basis kept (classify + docxGate)', () => {
  assert.deepEqual(suggestedMetricPolicyViolations({
    declaredMetrics: ['25%'], rewrittenText: cleanNoBasis.rewritten, bullet: {},
  }), [])
  const m = classifyMetric(cleanNoBasis)
  assert.equal(m.unflagged, false)
  assert.equal(m.docxEligible, true)
  assert.equal(m.basisMissing, true)
  assert.equal(m.basisReconstructed, true)
  assert.match(m.metricBasis, /not stored/)
  assert.equal(m.prepDocEntry.status, 'default_allowed_disclosed')
  assert.equal(m.prepDocEntry.basisMissing, true)
  const gate = docxGate([cleanNoBasis])
  assert.deepEqual(gate.eligibleIds, ['exp_001_b01'])
  assert.equal(gate.excluded.length, 0)
  assert.ok(gate.defaultAllowed.some((d) => d.kind === 'metric' && d.basisMissing === true))
})

check('clean rewrite without stored basis kept (DOCX gate + checkRewrite)', () => {
  const gate = gateBulletsForDocx([cleanNoBasis], { jdKeywords: [] })
  assert.ok(gate.gatedBullets.some((b) => /25%/.test(b.rewrittenText)),
    JSON.stringify(gate.gatedBullets))
  assert.ok(!gate.blockedSenseless.some((d) => d.reason === 'metric_basis_missing'))
  const prep = gate.prepDocEntries.find((e) => e.kind === 'suggested_metric')
  assert.equal(prep.status, 'default_allowed_disclosed')
  assert.equal(prep.basisMissing, true)
  assert.match(prep.metricBasis, /not stored/)
  const checked = checkRewrite({ bullets: [{ ...cleanNoBasis, metricBasis: '' }] })
  assert.ok(!checked.issues.some((i) => i.type === 'metric_basis_missing' && i.severity === 'error'),
    JSON.stringify(checked.issues))
  assert.ok(checked.issues.some((i) => i.type === 'metric_basis_missing' && i.severity === 'review'))
})

check('weaver normalize reconstructs + flags missing basis, keeps metric', () => {
  const rw = normalizeSuggestedMetrics({
    rewrittenText: cleanNoBasis.rewritten, addedMetrics: ['25%'], metricBasis: '',
  })
  assert.deepEqual(rw.addedMetrics, ['25%'])
  assert.equal(rw.basisMissing, true)
  assert.equal(rw.basisReconstructed, true)
  assert.match(rw.metricBasis, /not stored/)
})

check('junk basis also kept + flagged; oversize still blocked', () => {
  const junk = { ...cleanNoBasis, metricBasis: 'a'.repeat(21) }
  assert.equal(classifyMetric(junk).docxEligible, true)
  assert.equal(classifyMetric(junk).basisMissing, true)
  const huge = {
    ...cleanNoBasis,
    rewritten: 'Streamlined reporting workflow for operations teams, cutting exception handling effort by about 95%',
    rewrittenText: 'Streamlined reporting workflow for operations teams, cutting exception handling effort by about 95%',
    addedMetrics: ['95%'],
  }
  assert.equal(classifyMetric(huge).docxEligible, false)
  assert.equal(suggestedMetricPolicyViolations({
    declaredMetrics: ['95%'], rewrittenText: huge.rewritten, bullet: {},
  })[0]?.reason, 'suggested_metric_too_large')
})

console.log(`\n${pass} pass, ${fail} fail`)
process.exit(fail ? 1 : 0)
