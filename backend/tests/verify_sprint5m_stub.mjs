/**
 * Sprint 5M Verification Suite — STUB / LOCAL ONLY (ZERO paid API calls)
 *
 * Tests all 3 exact root-cause seams:
 *  - Seam 1: buildShippedReport(report, { canonicalResume }) (when report.canonicalResume
 *            is undefined) keeps canonicalResumePresent=true, entityCorpusSize>0, ignores
 *            employer/location metadata, and still reverts fabricated "Terraform".
 *  - Seam 2: reconcileShipGatePostRevert removes downgraded 'code_invented_experience'
 *            from reasons[], and reportGeneration.js diagnosis-merge preserves shipGateAudit
 *            with hardBlocked=false, resumeHeld=false, prepHeld=false (while unreverted still holds).
 *  - Seam 3: Shared pipelineRetryBudget (max: 3) with setReserved('weave', 1) prevents
 *            parallel action_plan (2 retries) + code_checks fixRound from consuming slot 3,
 *            leaving remainingFor('weave') >= 1, and releases cleanly on zero-proof.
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

console.log('=== Sprint 5M Verification (STUB / LOCAL ONLY — 0 paid API calls) ===')

await test('Seam 1: buildShippedReport(report, { canonicalResume }) populates entityCorpus & reverts Terraform', async () => {
  const { buildShippedReport } = await import('../utils/canonicalShippedSchema.js')
  const rawBullets = [
    {
      bulletId: 'exp_001_b01', section: 'experience',
      original: 'Delivered weekly operational reporting across 3 regional hubs.',
      rewritten: 'Delivered weekly operational reporting for Meridian Health Partners in Seattle, WA across 3 regional hubs.',
      addedKeywords: [],
    },
    {
      bulletId: 'exp_001_b02', section: 'experience',
      original: 'Built SQL validation checks for monthly billing tables.',
      rewritten: 'Built SQL and Terraform validation checks for monthly billing tables.',
      addedKeywords: [],
    },
  ]
  // Notice report.canonicalResume is intentionally undefined!
  const report = buildShippedReport({
    reportUnlocked: true,
    resume_agent: { allBulletRewrites: rawBullets },
  }, {
    bullets: rawBullets,
    canonicalResume: {
      experience: [{ employer: 'Meridian Health Partners', location: { city: 'Seattle', state: 'WA' } }],
    },
  })

  assert.equal(report.traceabilityTelemetry.canonicalResumePresent, true)
  assert.ok(report.traceabilityTelemetry.entityCorpusSize > 0)
  assert.equal(report.bullets[0].revertedByTraceability, false, 'employer/location from options.canonicalResume must NOT revert')
  assert.equal(report.bullets[1].revertedByTraceability, true, 'invented Terraform must still revert')
  assert.equal(report.bullets[1].revertRule, 'extra_tool_atom')

  const rg = read('backend/services/reportGeneration.js')
  assert.ok(rg.includes('canonicalResume: resumeJson || null'), 'reportGeneration.js must pass canonicalResume: resumeJson into buildShippedReport')
  console.log(`  SEAM 1 TELEMETRY: canonicalResumePresent=${report.traceabilityTelemetry.canonicalResumePresent} | entityCorpusSize=${report.traceabilityTelemetry.entityCorpusSize} | terraformReverted=${report.bullets[1].revertedByTraceability}`)
})

await test('Seam 2: Downgraded code_invented_experience removed from reasons[] & shipGateAudit preserved on merge', async () => {
  const { reconcileShipGatePostRevert } = await import('../agents/resume/validation/guardHardening.js')
  const reconciled = reconcileShipGatePostRevert({
    blocked: true, hardBlocked: true, resumeHeld: true, prepHeld: true,
    reasons: ['code_invented_experience', 'generic_bullet'],
    safetyReasons: ['code_invented_experience'],
  }, {
    revertedBullets: [{ bulletId: 'exp_001_b01', rule: 'extra_tool_atom' }],
    unrevertedInventedCount: 0,
    totalOriginalBullets: 5,
  })
  assert.ok(!reconciled.reasons.includes('code_invented_experience'), 'downgraded reason must be removed from reasons[]')
  assert.ok(reconciled.shipGateAudit.downgradedToRevert.includes('code_invented_experience'))
  assert.equal(reconciled.hardBlocked, false)
  assert.equal(reconciled.resumeHeld, false)
  assert.equal(reconciled.prepHeld, false)

  const rg = read('backend/services/reportGeneration.js')
  assert.ok(rg.includes('priorDowngraded'), 'reportGeneration diagnosis-merge must filter prior downgradedToRevert reasons')
  assert.ok(rg.includes('const priorAudit = prior?.shipGateAudit || null'), 'reportGeneration diagnosis-merge must preserve prior.shipGateAudit')

  // Unreverted fabrication must STILL hold strictly
  const unreverted = reconcileShipGatePostRevert({
    blocked: true, hardBlocked: true, resumeHeld: true, prepHeld: true,
    reasons: ['code_invented_experience'],
    safetyReasons: ['code_invented_experience'],
  }, { revertedBullets: [], unrevertedInventedCount: 1, totalOriginalBullets: 5 })
  assert.equal(unreverted.hardBlocked, true)
  console.log(`  SEAM 2 AUDIT: reasons=${JSON.stringify(reconciled.reasons)} | downgraded=${reconciled.shipGateAudit.downgradedToRevert.join(',')} | hardBlocked=${reconciled.hardBlocked} | unrevertedHeld=${unreverted.hardBlocked}`)
})

await test('Seam 3: pipelineRetryBudget (max=3) reserves 1 slot for weave against action_plan & code_checks', async () => {
  const { createPipelineRetryBudget } = await import('../utils/pipelineRetryBudget.js')
  const budget = createPipelineRetryBudget({ max: 3 })
  budget.setReserved('weave', 1)

  // action_plan takes 2 retries -> succeeds
  assert.equal(budget.consume('action_plan', 'retry_1'), true)
  assert.equal(budget.consume('action_plan', 'retry_2'), true)
  // code_checks tries to take slot 3 -> BLOCKED by weave reservation!
  assert.equal(budget.consume('code_checks', 'fix_round'), false)
  // weave STILL has its reserved slot!
  assert.equal(budget.remainingFor('weave'), 1)
  assert.equal(budget.consume('weave', 'batched_reweave'), true)
  budget.releaseReserved('weave')
  assert.equal(budget.used, 3)
  assert.equal(budget.max, 3)

  // Zero-proof release check
  const b2 = createPipelineRetryBudget({ max: 3 })
  b2.setReserved('weave', 1)
  b2.releaseReserved('weave')
  assert.equal(b2.used, 0)
  assert.equal(b2.remainingFor('code_checks'), 3)

  const frr = read('backend/agents/resume/synthesis/fullResumeRewrite.js')
  assert.ok(frr.includes("globalRetryBudget.consume('code_checks'"), 'fixRound must use globalRetryBudget.consume')
  console.log(`  SEAM 3 BUDGET: max=${budget.max} | used=${budget.used} | budgetRemainingBeforeWeave=1 | zeroProofUsed=${b2.used}`)
})

console.log(`\nSummary: ${passed} passed, ${failed} failed (STUB / LOCAL ONLY — 0 paid API calls)`)
process.exit(failed > 0 ? 1 : 0)
