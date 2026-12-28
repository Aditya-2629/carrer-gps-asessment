/**
 * Lane B density budget (28 Dec 2026, local stub only — no paid API).
 * Verify9 Alekya: shipped density 33% (8/24 experience bullets),
 * suggested digit metrics only 3 of budget 6. Trace: shape library
 * was data-analyst-shaped — software bullets (CMS microservices,
 * security, Bootstrap migration, page-load optimisation, Highcharts
 * dashboards, unit tests) got no_defensible_shape; scale_type_repeat
 * hard-banned a second user_scope even with budget unfilled; a
 * phantom declared metric (not in text) blocked its bullet from
 * replanning; critic partial rollback had no metric top-up after it.
 * Fix must raise density honestly: mechanism-sized suggested scope
 * with prep basis, original numbers untouched, no invented events,
 * duplicate metrics deduped, baseline cap 3 unchanged.
 * Run: node backend/tests/verify_laneB_density_budget_28dec.js
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { planDensityMetrics, hasMetricNumber } from '../agents/resume/bulletEngine/metricDensity.js'
import { isTrueQuantified } from '../agents/resume/scoring/resumeScorecard.js'
import { computeBulletSignals } from '../agents/resume/signals/precomputedSignals.js'

let pass = 0, fail = 0
const check = (name, fn) => {
  try { fn(); pass++; console.log('PASS', name) }
  catch (e) { fail++; console.log('FAIL', name, '-', e.message) }
}

// Alekya verify9 originals (report.json fullBulletRewrites.original),
// companies labelled by role so per-role caps behave as in production.
const report = JSON.parse(fs.readFileSync(
  '/home/hatch/workspace/your_files/alekya-gptoss-verify9-28dec/report.json', 'utf8'))
const roleOf = (id) => id.startsWith('exp_001') ? 'CoCurrent'
  : id.startsWith('exp_002') ? 'CoMid' : id.startsWith('exp_003') ? 'CoOlder'
  : id.startsWith('proj_001') ? 'ProjRag' : 'ProjFinance'
const alekya = report.fullBulletRewrites.map((b) => ({
  bulletId: b.bulletId,
  section: b.bulletId.startsWith('proj') ? 'projects' : 'experience',
  company: roleOf(b.bulletId),
  isCurrentRole: b.bulletId.startsWith('exp_001'),
  original: b.original, rewritten: b.original, text: b.original,
  addedMetrics: [], addedKeywords: [],
}))
const opts = { level: 'senior', yearsExperience: 6.7, roleFamily: 'software_engineer', jdLabels: [], originalBullets: alekya }

check('verify9 trace: budget 6, need 7, quantified before 7/28', () => {
  const r = planDensityMetrics(alekya, opts)
  assert.equal(r.density.quantifiedBefore, 7, JSON.stringify(r.density))
  assert.equal(r.density.needOverall, 7)
  assert.equal(r.density.budget, 6)
})

check('software shapes fill the budget (was 3 digit metrics)', () => {
  const r = planDensityMetrics(alekya, opts)
  const digit = r.added.filter((a) => a.type !== 'project_finding' && /\d/.test(a.metric))
  console.log('  added:', digit.map((a) => `${a.bulletId}=${a.metric}`).join(' | '))
  console.log('  density:', JSON.stringify(r.density))
  assert.ok(digit.length >= 5, `digit suggested ${digit.length} < 5`)
  assert.ok(r.density.afterPct >= 43, `afterPct ${r.density.afterPct} < 43`)
  assert.ok(r.density.currentQuantifiedAfter >= 5,
    `current ${r.density.currentQuantifiedAfter}/9 < 5 (was 3/9 = 33%)`)
  // No duplicate suggested metric, one per bullet, prep basis on each.
  const metrics = digit.map((a) => a.metric.toLowerCase())
  assert.equal(new Set(metrics).size, metrics.length, 'duplicate suggested metric')
  assert.equal(new Set(digit.map((a) => a.bulletId)).size, digit.length, 'stacked on one bullet')
  for (const a of digit) {
    assert.ok(a.metricBasis && a.metricVerify && a.metricDefend, `prep basis missing ${a.bulletId}`)
    assert.equal(a.metricStatus, 'suggested_unverified')
    const b = r.bullets.find((x) => x.bulletId === a.bulletId)
    assert.ok(b.rewritten.includes(a.metric.replace(/\+$/, '+')) ||
      /\d/.test(b.rewritten), `metric not in shipped text ${a.bulletId}`)
  }
  // Original numbers untouched.
  for (const orig of alekya) {
    const out = r.bullets.find((x) => x.bulletId === orig.bulletId)
    for (const n of orig.original.match(/\d+(?:\.\d+)?%?\+?/g) || []) {
      assert.ok(out.rewritten.includes(n), `${orig.bulletId} lost original number ${n}`)
    }
  }
})

check('phantom declared metric does not block replanning', () => {
  const bullets = alekya.map((b) => b.bulletId === 'exp_001_b05'
    ? { ...b, addedMetrics: ['55+'], metricStatus: 'suggested_unverified' } : b)
  const r = planDensityMetrics(bullets, opts)
  const b05 = r.bullets.find((x) => x.bulletId === 'exp_001_b05')
  assert.ok(!(b05.addedMetrics || []).includes('55+'), 'phantom declaration kept')
  // Budget is density-derived: the lost slot is restored somewhere
  // defensible, not necessarily the same bullet.
  assert.ok(r.density.afterPct >= 43, `density not restored: ${r.density.afterPct}%`)
  assert.ok(!r.rejected.some((x) => x.bulletId === 'exp_001_b05' &&
    x.reason === 'writer_metric_already_declared'), 'phantom still blocks b05')
})

check('second scale metric allowed on a different role when budget unfilled', () => {
  const mk = (bulletId, company, isCurrentRole, rewritten) => ({
    bulletId, section: 'experience', company, isCurrentRole,
    original: rewritten, rewritten, addedMetrics: [], addedKeywords: [],
  })
  const bullets = [
    mk('a1', 'CoA', true, 'Built the customer portal application for account teams'),
    mk('a2', 'CoA', true, 'Shipped reporting features for operations managers'),
    mk('b1', 'CoB', false, 'Developed the billing platform application for finance teams'),
    mk('b2', 'CoB', false, 'Maintained internal tools for support staff'),
    mk('c1', 'CoC', false, 'Created the onboarding portal application for new hires'),
    mk('c2', 'CoC', false, 'Supported release coordination for product teams'),
  ]
  const r = planDensityMetrics(bullets, { level: 'mid', yearsExperience: 4, roleFamily: 'software_engineer', jdLabels: [] })
  const digit = r.added.filter((a) => /\d/.test(a.metric))
  console.log('  scale-repeat added:', digit.map((a) => `${a.bulletId}=${a.metric}`).join(' | '))
  assert.ok(digit.length >= 2, `only ${digit.length} suggested; scale repeat still hard-banned`)
  const metrics = digit.map((a) => a.metric.toLowerCase())
  assert.equal(new Set(metrics).size, metrics.length, 'exact duplicate metric shipped')
})

check('shipped-density counting: checks/views count, versions do not', () => {
  assert.equal(isTrueQuantified('added 70 validation checks to catch bad records'), true)
  assert.equal(isTrueQuantified('dashboard across 20 dashboard views'), true)
  assert.equal(isTrueQuantified('serving 35K+ users'), true)
  assert.equal(isTrueQuantified('including React.js 19 as part of this work'), false)
  assert.equal(isTrueQuantified('Built Angular 12 applications with Bootstrap 5.x'), false)
  assert.equal(hasMetricNumber('identified the step, with proj_002_b02 concentrated among users'), false)
})

check('signals quantifier ignores version numbers', () => {
  const sig = computeBulletSignals('exp_003_b01',
    'Redesigned the UI using Angular 10/12, TypeScript, HTML5 and CSS3', [])
  assert.equal(sig.hasQuantifier, false, JSON.stringify(sig.quantifierMatches))
  const real = computeBulletSignals('exp_001_b01',
    'Remediated gaps across 50+ legacy pages for 100,000+ employees', [])
  assert.equal(real.hasQuantifier, true)
  // Currency regex matched "rs," inside "designers," (verify9
  // exp_002_b03 counted quantified with no number at all).
  const designers = 'Implemented Figma prototypes in collaboration with UX designers, keeping the UI faithful to approved designs'
  assert.equal(computeBulletSignals('exp_002_b03', designers, []).hasQuantifier, false)
  assert.equal(isTrueQuantified(designers), false)
  assert.equal(isTrueQuantified('saved Rs 50,000 monthly'), true)
})

console.log(`\n${pass} pass, ${fail} fail`)
process.exit(fail ? 1 : 0)
