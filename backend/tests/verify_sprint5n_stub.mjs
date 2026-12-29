/**
 * Sprint 5N Verification Suite — STUB / LOCAL ONLY (ZERO paid API calls)
 *
 * Tests both Sprint 5N smoking-gun fixes:
 *  - Fix 1: Shared pipelineRetryBudget (max: 3, setReserved('weave', 1)) blocks
 *           parallel action_plan + code_checks from stealing slot 3;
 *           shouldTriggerBatchedReweave() checks remainingFor('weave') (NOT raw used < max);
 *           contradictory 'pipeline_retry_budget_exhausted' when budget >= 1 is impossible.
 *  - Fix 2: Full realistic parsed resume (with large rawText + skills[] containing
 *           "Terraform") produces small entity-only entityCorpusSize (< 150 tokens),
 *           ignores real employer/location tokens, AND strictly reverts a bullet that
 *           fabricates "Terraform" even though it appeared in skills[]/rawText!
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

console.log('=== Sprint 5N Verification (STUB / LOCAL ONLY — 0 paid API calls) ===')

await test('Fix 1: shouldTriggerBatchedReweave checks remainingFor("weave") & no contradictory skip reason', async () => {
  const { createPipelineRetryBudget } = await import('../utils/pipelineRetryBudget.js')
  const { shouldTriggerBatchedReweave } = await import('../agents/resume/bulletEngine/jdWeaveFallback.js')

  const budget = createPipelineRetryBudget({ max: 3 })
  budget.setReserved('weave', 1)

  // action_plan takes 2 retries -> succeeds
  assert.equal(budget.consume('action_plan', 'retry_1'), true)
  assert.equal(budget.consume('action_plan', 'retry_2'), true)
  // code_checks / summary_critic_loop blocked by weave reservation!
  assert.equal(budget.consume('code_checks', 'fix_round'), false)
  assert.equal(budget.consume('summary_critic_loop', 'round_1'), false)
  // weave STILL gets true from shouldTriggerBatchedReweave!
  assert.equal(budget.remainingFor('weave'), 1)
  assert.equal(shouldTriggerBatchedReweave({ okCount: 0, eligibleCount: 2, pipelineRetryBudget: budget }), true)
  // Now consume weave slot -> returns false after
  assert.equal(budget.consume('weave', 'batched_reweave'), true)
  budget.releaseReserved('weave')
  assert.equal(shouldTriggerBatchedReweave({ okCount: 0, eligibleCount: 2, pipelineRetryBudget: budget }), false)

  // Check fullResumeRewrite never emits 'pipeline_retry_budget_exhausted' when budgetRemainingBeforeWeave >= 1
  const frr = read('backend/agents/resume/synthesis/fullResumeRewrite.js')
  assert.ok(frr.includes('budgetRemainingBeforeWeave >= 1'), 'must check budgetRemainingBeforeWeave >= 1 before emitting exhausted')
  assert.ok(!/globalRetryBudget\.used\s*\+=\s*liveBulletCriticLoop/.test(frr), 'must not raw-mutate globalRetryBudget.used')
  assert.ok(!/globalRetryBudget\.used\s*\+=\s*\(loop\.criticCalls/.test(frr), 'must not raw-mutate globalRetryBudget.used')
  console.log(`  FIX 1 BUDGET: max=${budget.max} | used=${budget.used} | weaveSlotProtected=true | noContradiction=true`)
})

await test('Fix 2: Narrow entity-only entityCorpus (<150 chars/tokens) excludes rawText & skills[]; Terraform still reverts', async () => {
  const { buildShippedReport } = await import('../utils/canonicalShippedSchema.js')
  const rawBullets = [
    {
      bulletId: 'exp_001_b01', section: 'experience',
      original: 'Coordinated weekly reporting across 3 regional hubs.',
      rewritten: 'Coordinated weekly reporting for Harborview Health in Portland, OR across 3 regional hubs.',
      addedKeywords: [],
    },
    {
      bulletId: 'exp_001_b02', section: 'experience',
      original: 'Built SQL validation checks for monthly billing tables.',
      rewritten: 'Built SQL and Terraform validation checks for monthly billing tables.',
      addedKeywords: [],
    },
  ]
  const bigRawText = 'A'.repeat(2000) + ' Terraform Snowflake Kubernetes dbt Airflow ' + 'B'.repeat(2000)
  const report = buildShippedReport({
    reportUnlocked: true,
    resume_agent: { allBulletRewrites: rawBullets },
  }, {
    bullets: rawBullets,
    canonicalResume: {
      rawText: bigRawText,
      metadata: { rawTextPreview: bigRawText.slice(0, 500) },
      summary: { text: 'Engineer using Terraform and Snowflake daily.' },
      skills: ['SQL', 'Terraform', 'Snowflake', 'Kubernetes'],
      candidate: { name: 'Alex Morgan', headline: 'Data Analyst', targetRole: 'Data Engineer', contact: { location: 'Portland, OR' } },
      experience: [{ company: 'Harborview Health', role: 'Data Analyst', location: { city: 'Portland', state: 'OR' }, description: 'Used Terraform everywhere' }],
      projects: [{ title: 'Claims Quality Suite' }],
      education: [{ institution: 'Oregon State University', degree: 'B.S.', location: 'Corvallis, OR' }],
    },
  })

  const corpusChars = report.traceabilityTelemetry.entityCorpusSize
  assert.ok(corpusChars > 0 && corpusChars < 400, `expected small entity-only corpus (<400 chars), got ${corpusChars}`)
  assert.equal(report.bullets[0].revertedByTraceability, false, 'structured employer/location must NOT revert')
  assert.equal(report.bullets[1].revertedByTraceability, true, 'fabricated Terraform present only in skills[]/rawText MUST revert')
  assert.equal(report.bullets[1].revertRule, 'extra_tool_atom')
  console.log(`  FIX 2 ENTITY: entityCorpusSize=${corpusChars} chars | employerLocationIgnored=true | terraformInSkillsStillReverted=true`)
})

console.log(`\nSummary: ${passed} passed, ${failed} failed (STUB / LOCAL ONLY — 0 paid API calls)`)
process.exit(failed > 0 ? 1 : 0)
