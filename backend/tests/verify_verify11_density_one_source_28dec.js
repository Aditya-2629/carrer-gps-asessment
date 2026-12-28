// Verify11 density one-source (28 Dec 2026): canonical said
// 7/28 = 25% (originals, narrow regex), quality lanes 43%
// (shipped, exp-only), action plan 14 unquantified (stale flags).
// Stub replay of that shape: originals 7/28 quantified, shipped
// rewrites 12/28 quantified. Every consumer must read 12/28 = 43%,
// unquantified 16. NO paid calls.
import assert from 'node:assert'
let n = 0
const ok = (c, m) => { assert(c, m); n++; console.log('ok', n, m) }

const uq = await import('../utils/unlockedQualityFixes.js')
const { computeBulletDensity, computeOriginalBulletDensity, hasMetricNumber } =
  await import('../agents/resume/bulletEngine/metricNumber.js')
const { auditMetricDensity } = await import('../agents/resume/bulletEngine/metricDensity.js')
const { auditChecklist } = await import('../agents/resume/validation/checklistAudit.js')
const { buildDynamicPlaybookPlan } = await import('../utils/situationalPlaybookEngine.js')
const { redactReportForTeaser } = await import('../utils/teaserRedactor.js')

// 24 experience + 4 project bullets; originals 7 quantified,
// shipped 12 quantified (10 exp + 2 project).
const word = (i) => String.fromCharCode(97 + (i % 26)) + String.fromCharCode(97 + Math.floor(i / 26))
const bullets = Array.from({ length: 28 }, (_, i) => ({
  bulletId: i < 24 ? `exp_0_b${i + 1}` : `proj_0_b${i - 23}`,
  section: i < 24 ? 'experience' : 'projects',
  original: i < 7
    ? `Cut reporting time by 20% for the ${word(i)} finance pack`
    : `Worked on reporting tasks for stakeholders in the ${word(i)} stream`,
  rewritten: (i < 10 || (i >= 24 && i < 26))
    ? `Delivered the ${word(i)} reporting pack, cutting turnaround by 20% for finance stakeholders`
    : `Delivered the ${word(i)} reporting pack for finance stakeholders with weekly KPI reviews`,
  verdict: i % 2 ? 'helping' : 'hurting',
  // Stale flags: 14 marked unquantified (the verify11 action-plan count).
  hasQuantifier: i >= 14,
  needsMetric: i < 14,
}))

const shipped = computeBulletDensity(bullets)
ok(shipped.quantified === 12 && shipped.total === 28 && shipped.quantifiedPct === 43 &&
   shipped.unquantified === 16, '1 shipped density 12/28 = 43%, unquantified 16')
const original = computeOriginalBulletDensity(bullets)
ok(original.quantified === 7 && original.quantifiedPct === 25 &&
   original.source === 'original_bullets', '2 original density labelled 7/28 = 25%, never shipped')
ok(hasMetricNumber('Built Angular 12 screens with Bootstrap 4.x') === false &&
   hasMetricNumber('Led a 3-person team') === true &&
   hasMetricNumber('Cut turnaround by roughly half') === true &&
   hasMetricNumber('Maintained 70 validation checks') === true,
  '3 predicate: versions no, team-size/word-fraction/scope-count yes')

const guard = auditMetricDensity(bullets, [])
ok(guard.quantifiedBullets === 12 && guard.totalBullets === 28 && guard.densityPct === 43,
  '4 planner guard same 12/28 = 43%')
const checklist = auditChecklist(
  bullets.map((b) => ({ ...b, text: b.original })), {})
ok(checklist.density.withNumber === 12 && checklist.density.total === 28 &&
   checklist.density.pct === 43,
  '5 quality-lane checklist density all shipped bullets 12/28 = 43% (not exp-only)')

const plan = buildDynamicPlaybookPlan({
  targetRole: 'Data Analyst', bulletAudit: bullets, resumeJson: {},
})
ok(plan.unquantifiedBulletsCount === 16 && plan.totalBulletsCount === 28 &&
   plan.quantifiedBulletsCount === 12 && plan.quantifiedPct === 43,
  '6 action plan from shipped audit 12/28, unquantified 16 (not stale-flag 14)')

// Full report with every consumer born stale, verify11 style.
const staleQualityLanes = () => ({
  gatePass: true,
  stages: { final: { fails: [{ check: '1 density', detail: '10/24 41.7%' }], warns: [] } },
})
const report = {
  score_breakdown: {
    resume: { score: 17 }, linkedin: { score: 17 },
    outbound: { score: 18 }, interview: { score: 17 },
  },
  allBulletRewrites: bullets,
  resume_agent: {
    dashboard: {
      score: 68,
      bulletAudit: bullets.map((b) => ({ ...b })),
      quantification: { totalBullets: 28, quantifiedBullets: 7, density: 0.25 },
      bulletStats: { totalBullets: 28, quantifiedBullets: 7 },
      checks: [{ id: 'quantified_evidence', status: 'warn', detail: '7 of 28 bullets include a hard number' }],
      sectionAudit: { experience: { hurtingReason: 'Only 7 of 28 bullets (25%) contain measurable metrics.' } },
      helpingSummary: { totalBullets: 28, helpingCount: 0, hurtingCount: 0 },
    },
    quantification: { totalBullets: 28, quantifiedBullets: 7 },
    rewriteQualityGate: { qualityLanes: staleQualityLanes() },
  },
  linkedin_agent: { dataAvailable: true, score: 68 },
  dynamic_action_plan: { unquantifiedBulletsCount: 14, totalBulletsCount: 28 },
  action_plan: { unquantifiedBulletsCount: 14, totalBulletsCount: 28 },
  score_parts: [{ id: 'resume_proof', percentage: 25, basis: '7 of 28 bullets carry a number.' }],
  telemetry: { durationMs: 1 },
  _telemetry: { durationMs: 1 },
  qualityLanes: staleQualityLanes(),
  triage: { quantifiedCount: 7, totalBullets: 28, metricRatio: 25 },
}
uq.applyUnlockedQualityFixes(report, { canonicalResume: {}, answers: {} })
const cn = report.canonicalNumbers
ok(cn.bullets.quantified === 12 && cn.bullets.total === 28 &&
   cn.bullets.quantifiedPct === 43 && cn.bullets.unquantified === 16 &&
   cn.bullets.originalQuantified === 7 && cn.bullets.originalQuantifiedPct === 25,
  '7 canonical shipped 12/28 = 43%, original labelled 7/28 = 25%')
const dash = report.resume_agent.dashboard
ok(dash.quantification.quantifiedBullets === 12 && dash.quantification.totalBullets === 28 &&
   dash.quantification.densityPct === 43 && dash.bulletStats.quantifiedBullets === 12 &&
   report.resume_agent.quantification.quantifiedBullets === 12,
  '8 dashboard/bulletStats/resume_agent quantification 12/28 = 43%')
ok(report.dynamic_action_plan.unquantifiedBulletsCount === 16 &&
   report.dynamic_action_plan.quantifiedBulletsCount === 12 &&
   report.dynamic_action_plan.quantifiedPct === 43 &&
   report.action_plan.unquantifiedBulletsCount === 16,
  '9 action plan restamped unquantified 16 (was 14)')
ok(report.score_parts[0].percentage === 43 &&
   report.score_parts[0].basis === '12 of 28 bullets carry a number.',
  '10 score_parts resume proof 43%')
ok(report.telemetry.bulletDensity.quantified === 12 &&
   report.telemetry.bulletDensity.total === 28 &&
   report.telemetry.bulletDensity.quantifiedPct === 43 &&
   report._telemetry.bulletDensity.quantifiedPct === 43,
  '11 telemetry same stamp 12/28 = 43%')
ok(report.qualityLanes.density.quantified === 12 &&
   report.qualityLanes.stages.final.fails[0].detail === '12/28 43%' &&
   report.resume_agent.rewriteQualityGate.qualityLanes.density.quantifiedPct === 43,
  '12 quality lanes density + gate detail 12/28 43%')
ok(dash.sectionAudit.experience.hurtingReason.includes('Only 12 of 28 bullets (43%)') &&
   dash.checks[0].detail === '12 of 28 bullets include a hard number',
  '13 section-audit prose + quantified check 12/28 = 43%')
ok(report.triage.metricRatio === 43 && report.triage.quantifiedCount === 12,
  '14 stored triage rollup restamped 43%')

// Old stored report read path: stale canonical stamp (7/28) must
// restamp from shipped bullets; stored doc never mutated.
const stored = structuredClone(report)
stored.canonicalNumbers = { overallScore: 69, bullets: { total: 28, quantified: 7, unquantified: 21, quantifiedPct: 25 } }
stored.dynamic_action_plan = { unquantifiedBulletsCount: 14, totalBulletsCount: 28 }
const read = uq.stampCanonicalNumbers(stored)
ok(read.canonicalNumbers.bullets.quantified === 12 &&
   read.canonicalNumbers.bullets.quantifiedPct === 43 &&
   read.dynamic_action_plan.unquantifiedBulletsCount === 16 &&
   stored.canonicalNumbers.bullets.quantified === 7 &&
   stored.dynamic_action_plan.unquantifiedBulletsCount === 14,
  '15 read restamp shipped 12/28, stored doc untouched')

const teaser = redactReportForTeaser(structuredClone(report), {})
ok(teaser.canonicalNumbers.bullets.quantified === 12 &&
   teaser.canonicalNumbers.bullets.quantifiedPct === 43,
  '16 locked teaser density = unlocked 12/28 = 43%')

console.log(`VERIFY11-DENSITY-ONE-SOURCE ${n}/${n} PASS`)
