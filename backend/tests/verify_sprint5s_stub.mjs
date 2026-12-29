/**
 * Sprint 5S Verification Suite — STUB / LOCAL ONLY (ZERO paid API calls)
 *
 * Tests all 3 dynamic Sprint 5S fixes:
 *  - Item 1: ", delivering process improvement." and "and embedding SRS." rejected by
 *            checkWeave() AND stripped by Option A (unless verbatim in originalText);
 *            natural mid-sentence weave with >= 2 trailing words still passes.
 *  - Item 2: Summary ending in truncated dangling clause gets trimmed cleanly to the
 *            last complete sentence (summaryTruncationRepaired=true); clean summary untouched.
 *  - Item 3: Case/hyphen/slash variant of a selected skill matches in checkWeave() mid-sentence
 *            (still rejects terminal & absent skills); synthesisPrimaryFailReason emitted on
 *            final assembled report object.
 */
import assert from 'node:assert/strict'
import { buildShippedReport } from '../utils/canonicalShippedSchema.js'
import { checkWeave, stripTackedWeaveClause } from '../agents/resume/bulletEngine/jdWeaveFallback.js'
import { executeSinglePassSynthesis } from '../services/reportGeneration.js'

let passed = 0
let failed = 0
async function test(name, fn) {
  try {
    await fn()
    passed += 1
    console.log(`PASS: ${name}`)
  } catch (err) {
    failed += 1
    console.error(`FAIL: ${name}\n  -> ${err?.message || err}`)
  }
}

console.log('=== Sprint 5S Verification (STUB / LOCAL ONLY — 0 paid API calls) ===')

await test('Item 1: Terminal ", delivering X." and "and embedding X." rejected & stripped; natural weave passes', () => {
  const orig = 'Streamlined weekly reporting workflows for operations teams.'
  const bad1 = 'Streamlined weekly reporting workflows for operations teams, delivering process improvement.'
  const bad2 = 'Streamlined weekly reporting workflows for operations teams and embedding SRS.'
  assert.equal(checkWeave(orig, bad1, 'process improvement').ok, false, '", delivering X." must fail checkWeave')
  assert.equal(checkWeave(orig, bad2, 'SRS').ok, false, '"and embedding X." must fail checkWeave')

  const s1 = stripTackedWeaveClause(bad1, orig)
  const s2 = stripTackedWeaveClause(bad2, orig)
  assert.equal(s1.text, 'Streamlined weekly reporting workflows for operations teams.')
  assert.equal(s2.text, 'Streamlined weekly reporting workflows for operations teams.')

  // Natural verbatim original ending preserved
  const origWithVerb = 'Built reporting workflows, delivering process improvement.'
  assert.equal(stripTackedWeaveClause(origWithVerb, origWithVerb).text, origWithVerb)

  // Natural mid-sentence weave passes
  const good = checkWeave(
    'Built dashboards for weekly executive reviews.',
    'Built KPI dashboards for weekly executive reviews.',
    'KPI'
  )
  assert.equal(good.ok, true)
  console.log(`  OPTION A (5S): bad1_stripped=true | bad2_stripped=true | natural_mid_ok=${good.ok}`)
})

await test('Item 2: Zero-cost repairTruncatedSummary trims broken tail & leaves clean summary untouched', () => {
  const truncReport = buildShippedReport({
    reportUnlocked: true,
    resume_agent: {
      summaryOptimization: {
        shippedSummary: 'Data Analyst building automated SQL pipelines for weekly finance audits. Delivered clean reporting for regional leaders and lifted accuracy.',
      },
    },
  })
  assert.equal(truncReport.traceabilityTelemetry.summaryTruncationRepaired, true)
  assert.equal(truncReport.summary, 'Data Analyst building automated SQL pipelines for weekly finance audits.')

  const cleanReport = buildShippedReport({
    reportUnlocked: true,
    resume_agent: {
      summaryOptimization: {
        shippedSummary: 'Data Analyst building automated SQL pipelines for weekly finance audits. Reduced reporting cycle time across regional teams.',
      },
    },
  })
  assert.equal(cleanReport.traceabilityTelemetry.summaryTruncationRepaired, false)
  assert.ok(cleanReport.summary.includes('Reduced reporting cycle time'))
  console.log(`  SUMMARY TRUNC (5S): truncRepaired=${truncReport.traceabilityTelemetry.summaryTruncationRepaired} | cleanRepaired=${cleanReport.traceabilityTelemetry.summaryTruncationRepaired}`)
})

await test('Item 3: Normalized skill match in checkWeave() & synthesisPrimaryFailReason on final report', async () => {
  const variant = checkWeave(
    'Built automated validation scripts for weekly finance audits.',
    'Built automated CI-CD validation scripts for weekly finance audits.',
    'CI/CD'
  )
  assert.equal(variant.ok, true, `slash/hyphen variant must match mid-sentence: ${JSON.stringify(variant)}`)

  const plural = checkWeave(
    'Automated quarterly compliance reviews across regional hubs.',
    'Automated KPI dashboards quarterly compliance reviews across regional hubs.',
    'KPI dashboard'
  )
  assert.equal(plural.ok, true, `plural variant must match mid-sentence: ${JSON.stringify(plural)}`)

  const absent = checkWeave(
    'Built automated validation scripts for weekly finance audits.',
    'Built automated validation scripts for weekly finance audits.',
    'Kubernetes'
  )
  assert.equal(absent.ok, false)

  const synthReport = await executeSinglePassSynthesis({
    triage: {
      targetRole: 'Data Analyst',
      verifiedSkills: ['SQL'],
      missingSkills: ['Python'],
      clusters: [],
      quantifiedCount: 1,
      totalBullets: 2,
      metricRatio: 50,
      deterministicScores: { overall: 70, marketAlignment: 70, impactAndMetrics: 50 },
      clusterEvaluation: { coveragePercentage: 70, clusterBreakdown: [] },
      funnelDiagnosis: { totalApps90d: 10, calls90d: 1, assessments90d: 0, phaseName: 'Phase 1' },
    },
    user: { name: 'Alex' },
    resumeJson: { experience: [{ company: 'Acme', role: 'Data Analyst', bullets: ['Built SQL reports.'] }], skills: ['SQL'] },
    options: {
      generateFn: async () => { throw new Error('simulated primary timeout') },
    },
  })
  assert.ok('synthesisPrimaryFailReason' in synthReport, 'top-level report must have synthesisPrimaryFailReason')
  assert.ok('synthesisPrimaryFailReason' in synthReport.telemetry, 'report.telemetry must have synthesisPrimaryFailReason')
  assert.ok(String(synthReport.synthesisPrimaryFailReason).includes('timeout'))
  console.log(`  CHECK_WEAVE (5S): variant_ok=${variant.ok} | plural_ok=${plural.ok} | synthesisPrimaryFailReason="${synthReport.synthesisPrimaryFailReason}"`)
})

console.log(`\nSummary: ${passed} passed, ${failed} failed (STUB / LOCAL ONLY — 0 paid API calls)`)
process.exit(failed > 0 ? 1 : 0)
