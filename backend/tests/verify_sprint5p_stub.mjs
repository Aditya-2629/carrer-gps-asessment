/**
 * Sprint 5P Verification Suite — STUB / LOCAL ONLY (ZERO paid API calls)
 *
 * Proves:
 *  (a) With max=3, setReserved('weave', 1), setLaneMax('action_plan', 1), action_plan (1) +
 *      code_checks (1) already used (used=2, remWeave=1):
 *      bullet_critic_loop pre-call consume('bullet_critic_loop', 'rewrite_retry') returns false,
 *      remainingFor('weave') === 1, and weave gets slot 3 (used=3/3).
 *  (b) recordExternal('bullet_critic_loop', 2, 'rewrite_retry') with remWeave===1 adds 0
 *      and leaves remainingFor('weave') === 1 (logs requested: 2, added: 0 in history[]).
 *  (c) fullResumeRewrite.js gates bullet_critic_loop pre-call & removed redundant recordExternal.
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

console.log('=== Sprint 5P Verification (STUB / LOCAL ONLY — 0 paid API calls) ===')

await test('(a) bullet_critic_loop pre-call consume() blocked when weave slot reserved; weave gets slot 3', async () => {
  const { createPipelineRetryBudget } = await import('../utils/pipelineRetryBudget.js')
  const budget = createPipelineRetryBudget({ max: 3 })
  budget.setReserved('weave', 1)
  budget.setLaneMax('action_plan', 1)

  assert.equal(budget.consume('action_plan', 'fallback_retry_1'), true)
  assert.equal(budget.consume('code_checks', 'fix_round_1'), true)
  assert.equal(budget.used, 2)
  assert.equal(budget.remainingFor('weave'), 1)

  // bullet_critic_loop pre-call MUST be denied!
  assert.equal(budget.consume('bullet_critic_loop', 'rewrite_retry'), false)
  assert.equal(budget.remainingFor('weave'), 1)
  assert.equal(budget.used, 2)

  // weave gets slot 3 cleanly!
  assert.equal(budget.consume('weave', 'batched_reweave'), true)
  budget.releaseReserved('weave')
  assert.equal(budget.used, 3)

  const granted = budget.getHistory().filter((e) => e.allowed)
  assert.deepEqual(granted.map((e) => e.lane), ['action_plan', 'code_checks', 'weave'])
  console.log(`  BUDGET LEDGER: ${granted.map((e) => `#${e.seq}:${e.lane}(used=${e.usedAfter})`).join(' -> ')} | total_used=${budget.used}/${budget.max}`)
})

await test('(b) recordExternal() is reserve-aware & logs requested vs added in history[]', async () => {
  const { createPipelineRetryBudget } = await import('../utils/pipelineRetryBudget.js')
  const budget = createPipelineRetryBudget({ max: 3 })
  budget.setReserved('weave', 1)
  budget.setLaneMax('action_plan', 1)

  assert.equal(budget.consume('action_plan', 'retry_1'), true)
  assert.equal(budget.consume('code_checks', 'fix_1'), true)
  assert.equal(budget.remainingFor('weave'), 1)

  const added = budget.recordExternal('bullet_critic_loop', 2, 'rewrite_retry')
  assert.equal(added, 0, 'recordExternal must NOT steal reserved weave slot')
  assert.equal(budget.remainingFor('weave'), 1, 'remainingFor("weave") must remain 1')
  assert.equal(budget.used, 2, 'used must remain 2')

  const last = budget.getHistory().at(-1)
  assert.equal(last.requested, 2)
  assert.equal(last.added, 0)
  assert.equal(last.allowed, false)
  console.log(`  RECORD_EXTERNAL AUDIT: requested=${last.requested} | added=${last.added} | remWeave=${budget.remainingFor('weave')}`)
})

await test('(c) fullResumeRewrite.js uses pre-call consume() for bullet_critic_loop without redundant recordExternal', () => {
  const frr = read('backend/agents/resume/synthesis/fullResumeRewrite.js')
  assert.ok(frr.includes("globalRetryBudget.remainingFor('bullet_critic_loop')"), 'must use remainingFor("bullet_critic_loop")')
  assert.ok(frr.includes("if (!globalRetryBudget.consume('bullet_critic_loop', 'rewrite_retry')) return null"), 'must pre-call consume() inside rewriteFn')
  assert.ok(!frr.includes("globalRetryBudget.recordExternal('bullet_critic_loop'"), 'must remove redundant post-hoc recordExternal for bullet_critic_loop')
})

console.log(`\nSummary: ${passed} passed, ${failed} failed (STUB / LOCAL ONLY — 0 paid API calls)`)
process.exit(failed > 0 ? 1 : 0)
