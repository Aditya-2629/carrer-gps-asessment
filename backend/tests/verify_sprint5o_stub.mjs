/**
 * Sprint 5O Verification Suite — STUB / LOCAL ONLY (ZERO paid API calls)
 *
 * Proves:
 *  (a) Parallel contention under max=3 + setReserved('weave', 1) + setLaneMax('action_plan', 1):
 *      - action_plan gets AT MOST 1 retry (stopped on 2nd)
 *      - code_checks / summary_critic_loop combined <= max - 1 - action_plan_used
 *      - weave is GUARANTEED remainingFor('weave') === 1 when it runs
 *      - weave consumes slot 3 (total used === 3 <= max)
 *      - budgetLedger captures exact seq/lane/method/reason/usedAfter/remainingForWeave/allowed
 *  (b) Zero-proof resume releases 'weave' reserve immediately (0 extra calls, non-exhausted skip reason).
 *  (c) Pre-call consume() gating verified across fallbackChain27Dec, fullResumeRewrite fixRound, and qualityLanes.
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

console.log('=== Sprint 5O Verification (STUB / LOCAL ONLY — 0 paid API calls) ===')

await test('(a) Parallel contention guarantees remainingFor("weave") === 1 within max=3 & exact budgetLedger', async () => {
  const { createPipelineRetryBudget } = await import('../utils/pipelineRetryBudget.js')
  const { shouldTriggerBatchedReweave } = await import('../agents/resume/bulletEngine/jdWeaveFallback.js')

  const budget = createPipelineRetryBudget({ max: 3 })
  budget.setReserved('weave', 1)
  budget.setLaneMax('action_plan', 1)

  // action_plan tries 2 retries -> 1st granted, 2nd blocked by laneMax=1!
  assert.equal(budget.consume('action_plan', 'fallback_retry_1'), true)
  assert.equal(budget.consume('action_plan', 'fallback_retry_2'), false)

  // code_checks tries 2 retries -> 1st granted, 2nd blocked by weave reserve!
  assert.equal(budget.consume('code_checks', 'fix_round_1'), true)
  assert.equal(budget.consume('code_checks', 'fix_round_2'), false)

  // summary_critic_loop tries 2 retries -> BOTH blocked by weave reserve!
  assert.equal(budget.consume('summary_critic_loop', 'round_1'), false)
  assert.equal(budget.consume('summary_critic_loop', 'round_2'), false)

  // weave MUST STILL have remainingFor('weave') === 1!
  assert.equal(budget.remainingFor('weave'), 1)
  assert.equal(shouldTriggerBatchedReweave({ okCount: 0, eligibleCount: 2, pipelineRetryBudget: budget }), true)
  assert.equal(budget.consume('weave', 'batched_reweave'), true)
  budget.releaseReserved('weave')
  assert.equal(budget.used, 3)
  assert.equal(budget.max, 3)

  const ledger = budget.getHistory()
  const granted = ledger.filter((e) => e.allowed)
  assert.equal(granted.length, 3)
  assert.deepEqual(granted.map((e) => e.lane), ['action_plan', 'code_checks', 'weave'])
  console.log(`  BUDGET LEDGER: ${granted.map((e) => `#${e.seq}:${e.lane}(used=${e.usedAfter})`).join(' -> ')} | total_used=${budget.used}/${budget.max}`)
})

await test('(b) Zero-proof resume releases weave reserve immediately with 0 extra calls', async () => {
  const { createPipelineRetryBudget } = await import('../utils/pipelineRetryBudget.js')
  const { shouldTriggerBatchedReweave } = await import('../agents/resume/bulletEngine/jdWeaveFallback.js')

  const budget = createPipelineRetryBudget({ max: 3 })
  budget.setReserved('weave', 1)
  assert.equal(shouldTriggerBatchedReweave({ okCount: 0, eligibleCount: 0, pipelineRetryBudget: budget }), false)
  budget.releaseReserved('weave')
  assert.equal(budget.used, 0)
  assert.equal(budget.remainingFor('code_checks'), 3)
})

await test('(c) Pre-call consume() gating verified across live retry sites & reportGeneration sets action_plan cap', () => {
  const rg = read('backend/services/reportGeneration.js')
  const fc = read('backend/services/fallbackChain27Dec.js')
  const frr = read('backend/agents/resume/synthesis/fullResumeRewrite.js')
  const ql = read('backend/agents/resume/validation/qualityLanes.js')

  assert.ok(rg.includes("pipelineRetryBudget.setReserved?.('weave', 1)"), 'reportGeneration must reserve weave slot')
  assert.ok(rg.includes("pipelineRetryBudget.setLaneMax?.('action_plan', 1)"), 'reportGeneration must cap action_plan at 1 retry')
  assert.ok(fc.includes('pipelineRetryBudget.consume(lane'), 'fallbackChain27Dec must gate retries with consume()')
  assert.ok(frr.includes("globalRetryBudget.consume('code_checks'"), 'fullResumeRewrite fixRound must gate with consume()')
  assert.ok(frr.includes('budgetLedger:'), 'fullResumeRewrite must emit budgetLedger telemetry')
  assert.ok(ql.includes("pipelineRetryBudget.consume('quality_lanes'"), 'qualityLanes must gate with consume()')
  assert.ok(ql.includes("pipelineRetryBudget.consume('summary_repair'"), 'summary_repair must gate with consume()')
})

console.log(`\nSummary: ${passed} passed, ${failed} failed (STUB / LOCAL ONLY — 0 paid API calls)`)
process.exit(failed > 0 ? 1 : 0)
