/**
 * Sprint 5K Verification Suite — STUB / LOCAL ONLY (ZERO paid API calls)
 *
 * Proves:
 *  (a) P1 wired: fullResumeRewrite.js calls checkWeave() and shouldTriggerBatchedReweave()
 *      directly in the live rewrite pipeline and populates weaveWiring telemetry.
 *  (b) P3 entity tokens: role's own company + multi-word location ("Acme Health Systems"
 *      in "Austin, TX") do NOT trigger extra_tool_atom; invented "Kubernetes" STILL reverts.
 *  (c) ShipGate: single low-overlap bullet + soft summary omission does NOT hardBlock
 *      (downgradedToRevert / downgradedToWarn); truly empty/corrupt resume STILL holds.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '../..')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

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

console.log('=== Sprint 5K Verification (STUB / LOCAL ONLY — 0 paid API calls) ===')

await test('P1(a) checkWeave and shouldTriggerBatchedReweave are wired in live fullResumeRewrite.js', () => {
  const src = read('backend/agents/resume/synthesis/fullResumeRewrite.js')
  assert.ok(src.includes('const cw = checkWeave(orig, cur, sk)'), 'must call checkWeave in live post-writer loop')
  assert.ok(src.includes('shouldTriggerBatchedReweave({'), 'must gate batched reweave with shouldTriggerBatchedReweave')
  assert.ok(src.includes('const weaveWiring = {'), 'must populate weaveWiring telemetry object')
  assert.ok(src.includes('weaveWiring,'), 'must export weaveWiring in return/qualityGate payload')
})

await test('P1(b) Eligible stub passes checkWeave; zero-proof skips batched reweave with 0 extra calls', async () => {
  const { checkWeave, shouldTriggerBatchedReweave } = await import('../agents/resume/bulletEngine/jdWeaveFallback.js')
  const { createPipelineRetryBudget } = await import('../utils/pipelineRetryBudget.js')
  const cw = checkWeave(
    'Built quarterly reporting dashboards for regional directors.',
    'Built SQL quarterly reporting dashboards for regional directors.',
    'SQL'
  )
  assert.equal(cw.ok, true, `expected honest mid-sentence weave to pass: ${JSON.stringify(cw)}`)
  const budget = createPipelineRetryBudget({ max: 3 })
  assert.equal(shouldTriggerBatchedReweave({ okCount: 0, eligibleCount: 0, pipelineRetryBudget: budget }), false)
  assert.equal(budget.used, 0)
  assert.equal(shouldTriggerBatchedReweave({ okCount: 1, eligibleCount: 2, pipelineRetryBudget: budget }), true)
  console.log(`  P1 WIRING: cw_ok=${cw.ok} | trailingWords=${cw.trailingOriginalWords} | zeroProofReweave=false`)
})

await test('P3(a) Dynamic resume entity tokens (company + location) do NOT trigger extra_tool_atom', async () => {
  const { buildShippedReport } = await import('../utils/canonicalShippedSchema.js')
  const rawBullets = [
    {
      bulletId: 'exp_001_b01',
      section: 'experience',
      company: 'Acme Health Systems',
      location: 'Austin, TX',
      roleTitle: 'Data Analyst',
      original: 'Automated weekly claims reporting across 3 regional clinics.',
      rewritten: 'Automated weekly claims reporting for Acme Health Systems in Austin, TX across 3 regional clinics.',
      addedKeywords: [],
    },
    {
      bulletId: 'exp_001_b02',
      section: 'experience',
      company: 'Acme Health Systems',
      location: 'Austin, TX',
      roleTitle: 'Data Analyst',
      original: 'Built SQL validation scripts for monthly audit tables.',
      rewritten: 'Built SQL and Kubernetes validation scripts for monthly audit tables.',
      addedKeywords: [],
    },
  ]
  const report = buildShippedReport({
    reportUnlocked: true,
    resume_agent: { allBulletRewrites: rawBullets },
  }, { bullets: rawBullets })

  // Bullet 1: company + location MUST NOT revert!
  assert.equal(report.bullets[0].revertedByTraceability, false, `company/location falsely reverted: ${JSON.stringify(report.revertedBullets)}`)
  assert.ok(report.bullets[0].text.includes('Austin'), 'legitimate entity location must remain')
  assert.ok(report.traceabilityTelemetry.items[0].ignoredEntityTokens.length > 0, 'ignoredEntityTokens must record dynamic entity tokens')

  // Bullet 2: invented "Kubernetes" MUST still revert!
  assert.equal(report.bullets[1].revertedByTraceability, true, 'invented Kubernetes must revert')
  assert.equal(report.bullets[1].revertRule, 'extra_tool_atom')
  console.log(`  P3 ENTITY: ignored=${report.traceabilityTelemetry.items[0].ignoredEntityTokens.join(',')} | invented_reverted=${report.bullets[1].revertRule}`)
})

await test('ShipGate splits catastrophic vs recoverable (single low-overlap / soft summary never hardBlocks)', async () => {
  const { computeShipGate, classifyShipGateAudit } = await import('../agents/resume/validation/guardHardening.js')
  const softGate = computeShipGate({
    codeErrors: [{ type: 'weak_traceability', bulletId: 'exp_001_b01' }],
    deterministicIssues: [{ severity: 'error', type: 'summary_coverage' }],
  })
  assert.equal(softGate.hardBlocked, false, 'single-bullet / soft summary fault must NOT hardBlock')
  assert.equal(softGate.blocked, false)
  assert.ok(softGate.shipGateAudit.downgradedToRevert.length >= 1)
  assert.ok(softGate.shipGateAudit.downgradedToWarn.length >= 1)

  const catAudit = classifyShipGateAudit(['empty_resume'], { totalOriginalBullets: 0, schemaCorrupted: true })
  assert.equal(catAudit.hardBlocked, true, 'empty/corrupted resume MUST still hardBlock')
  assert.ok(catAudit.blockingRules.includes('corrupted_schema'))
  assert.ok(catAudit.blockingRules.includes('zero_original_bullets'))
  console.log(`  SHIPGATE AUDIT: soft_hardBlocked=${softGate.hardBlocked} | revert=${softGate.shipGateAudit.downgradedToRevert.length} | warn=${softGate.shipGateAudit.downgradedToWarn.length} | cat_hardBlocked=${catAudit.hardBlocked}`)
})

console.log(`\nSummary: ${passed} passed, ${failed} failed (STUB / LOCAL ONLY — 0 paid API calls)`)
process.exit(failed > 0 ? 1 : 0)
