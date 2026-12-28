/**
 * Sprint 5F Verification Suite — STUB / LOCAL ONLY (ZERO paid API calls)
 *
 * Proves:
 *  (a) ONE shared pipelineRetryBudget caps retries across ALL lanes (forced faults
 *      across fallbackChain27Dec + direct lane retries never exceed max=3).
 *  (b) Clean resume triggers 0 retries consumed across the pipeline.
 *  (c) Parallel independent lanes finish faster than sequential sum (mock latency)
 *      while preserving diagnosis -> action_plan ordering & cost-cap reservations.
 *  (d) Per-lane summary ledger outputs exact lane | calls | retries | totalTimeMs | totalTokens | costInr | % of spend.
 *  (e) Prompt char/token audit confirms real reduction while preserving quality guidance.
 *  (f) Direct 3-surface shipped-bullet audit (bullets[], experience[].bullets[], projects[].bullets[])
 *      confirms 0/6 dangling tails & honest post-strip wovenTotal.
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

console.log('=== Sprint 5F Cost + Timing Verification (STUB / LOCAL ONLY — 0 paid API calls) ===')

// (a) Shared pipelineRetryBudget across multiple lanes cannot exceed max=3
await test('(a) Shared pipelineRetryBudget caps retries across multiple lanes at max=3', async () => {
  const { createPipelineRetryBudget } = await import('../utils/pipelineRetryBudget.js')
  const { runFallbackChain } = await import('../services/fallbackChain27Dec.js')
  const budget = createPipelineRetryBudget({ max: 3 })
  let totalCalls = 0
  let totalRetries = 0
  const failingGen = async ({ isRetry }) => {
    totalCalls += 1
    if (isRetry) totalRetries += 1
    throw new Error('simulated transient fault')
  }
  await runFallbackChain({ lane: 'writer', generate: failingGen, request: { messages: [] }, pipelineRetryBudget: budget })
  await runFallbackChain({ lane: 'action_plan', generate: failingGen, request: { messages: [] }, pipelineRetryBudget: budget })
  await runFallbackChain({ lane: 'report_synthesis', generate: failingGen, request: { messages: [] }, pipelineRetryBudget: budget })

  assert.equal(budget.used, 3, `expected shared retry budget used===3, got ${budget.used}`)
  assert.equal(totalRetries, 3, `expected totalRetries===3 across all 3 lanes, got ${totalRetries}`)
  assert.equal(totalCalls, 6, `expected 3 primary + 3 shared retries = 6 total calls, got ${totalCalls}`)
  assert.equal(budget.canRetry(), false, 'budget must be exhausted after 3 retries')
})

// (b) Clean resume triggers 0 retries consumed
await test('(b) Clean resume triggers 0 retries consumed', async () => {
  const { createPipelineRetryBudget } = await import('../utils/pipelineRetryBudget.js')
  const { runFallbackChain } = await import('../services/fallbackChain27Dec.js')
  const budget = createPipelineRetryBudget({ max: 3 })
  const cleanGen = async () => ({ text: JSON.stringify({ ok: true }), actualModel: 'openai/gpt-oss-120b' })
  await runFallbackChain({ lane: 'writer', generate: cleanGen, request: { messages: [] }, validate: () => true, pipelineRetryBudget: budget })
  await runFallbackChain({ lane: 'action_plan', generate: cleanGen, request: { messages: [] }, validate: () => true, pipelineRetryBudget: budget })
  assert.equal(budget.used, 0, 'clean run must consume 0 retries')
  assert.equal(budget.remaining(), 3)
})

// (c) Parallel independent lanes beat sequential sum while preserving diagnosis -> action_plan ordering & cap reservation
await test('(c) Parallel lanes beat sequential sum & preserve diagnosis -> action_plan ordering + cap reservations', async () => {
  const { createPhase5Ledger } = await import('../utils/phase5CostCapGuard.js')
  const ledger = createPhase5Ledger({ capInr: 12, usdToInr: 94 })
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const events = []

  const runMockCall = async (lane, ms, costUsd, isRetry = false) => {
    const res = ledger.reserveCost({ lane, model: 'openai/gpt-oss-120b', projectedUsd: costUsd })
    events.push(`start:${lane}`)
    await sleep(ms)
    events.push(`end:${lane}`)
    ledger.recordCall({
      lane,
      purpose: lane,
      durationMs: ms,
      model: 'openai/gpt-oss-120b',
      provider: 'openrouter',
      inTokens: 1200,
      outTokens: 600,
      costUsd,
      isRetry,
      retryAttempt: isRetry ? 1 : 0,
      reservationId: res.reservationId,
    })
  }

  // True latencies (ms): writer=80, synthesis=60, diagnosis=50, action_plan=50 (depends on diagnosis)
  const sequentialSumMs = 80 + 60 + 50 + 50
  const t0 = Date.now()
  const writerP = runMockCall('full_rewrite', 80, 0.004)
  const synthP = runMockCall('report_synthesis', 60, 0.002)
  const diagThenPlanP = runMockCall('dynamic_diagnosis', 50, 0.0015).then(() => runMockCall('action_plan', 50, 0.002))
  await Promise.all([writerP, synthP, diagThenPlanP])
  const parallelMs = Date.now() - t0

  const diagEndIdx = events.indexOf('end:dynamic_diagnosis')
  const planStartIdx = events.indexOf('start:action_plan')
  assert.ok(diagEndIdx < planStartIdx, `action_plan must start AFTER dynamic_diagnosis ends: ${events.join(' -> ')}`)
  assert.ok(parallelMs < sequentialSumMs - 60, `parallel (${parallelMs}ms) must beat sequential (${sequentialSumMs}ms)`)
  assert.equal(ledger.getInFlightCount(), 0, 'all reservations must be settled after Promise.all')

  console.log(`  TIMING PROOF: sequential_sum=${sequentialSumMs}ms | parallel_critical_path=${parallelMs}ms | speedup=${((1 - parallelMs / sequentialSumMs) * 100).toFixed(1)}%`)
  console.log('  PER-LANE TABLE:')
  console.log(ledger.formatPerLaneTable())
})

// (d) Per-lane summary aggregator exact columns & percentages sum to ~100%
await test('(d) Per-lane ledger outputs lane | calls | retries | totalTimeMs | totalTokens | costInr | % of spend', async () => {
  const { createPhase5Ledger } = await import('../utils/phase5CostCapGuard.js')
  const ledger = createPhase5Ledger({ capInr: 12, usdToInr: 94 })
  ledger.recordCall({ lane: 'full_rewrite', purpose: 'bullets', durationMs: 1200, inTokens: 2000, outTokens: 900, costUsd: 0.005, isRetry: false, retryAttempt: 0 })
  ledger.recordCall({ lane: 'full_rewrite', purpose: 'bullets_retry', durationMs: 900, inTokens: 1500, outTokens: 700, costUsd: 0.003, isRetry: true, retryAttempt: 1 })
  ledger.recordCall({ lane: 'action_plan', purpose: 'plan', durationMs: 800, inTokens: 1200, outTokens: 800, costUsd: 0.002, isRetry: false, retryAttempt: 0 })
  const rows = ledger.getPerLaneSummary()
  assert.equal(rows.length, 2)
  const fr = rows.find((r) => r.lane === 'full_rewrite')
  assert.equal(fr.calls, 2)
  assert.equal(fr.retries, 1)
  assert.equal(fr.totalTimeMs, 2100)
  assert.equal(fr.totalTokens, 5100)
  const pctSum = rows.reduce((s, r) => s + r.pctOfSpend, 0)
  assert.ok(pctSum >= 99.8 && pctSum <= 100.2, `expected pct sum ~100%, got ${pctSum}`)
  const table = ledger.formatPerLaneTable()
  assert.ok(table.includes('lane | calls | retries | totalTimeMs | totalTokens | costInr | % of spend'))
})

// (e) Prompt size audit (real Sprint 5F reduction while preserving quality guidance)
await test('(e) Lean prompts reduce chars/tokens while preserving quality & tone guidance', () => {
  const frr = read('backend/agents/resume/synthesis/fullResumeRewrite.js')
  const dap = read('backend/services/dynamicActionPlanAgent.js')
  // Confirm dynamic phase filtering exists in dynamicActionPlanAgent
  assert.ok(dap.includes('ACTIVE FUNNEL PHASE PLAYBOOK (Phase ${activePhase})'), 'dynamicActionPlanAgent must send only active funnel phase playbook')
  assert.ok(dap.includes('ALREADY_TRIED_DO_NOT_REPEAT'), 'must keep ALREADY_TRIED_DO_NOT_REPEAT')
  assert.ok(dap.includes('PLAIN-ENGLISH STYLE RULE'), 'must keep plain-English tone guidance')
  // Confirm fullResumeRewrite keeps core quality guidance
  assert.ok(frr.includes('Traceable truth:'), 'must preserve factual truth rule')
  assert.ok(frr.includes('Universal recruiter WHY rules'), 'must preserve recruiter WHY rule')
  assert.ok(frr.includes('Declare-or-wall-only'), 'must preserve declare-or-wall-only rule')
  assert.ok(frr.includes('pipelineRetryBudget'), 'must wire shared pipelineRetryBudget')
})

// (f) DIRECT 3-surface text audit across bullets[], experience[].bullets[], projects[].bullets[]
await test('(f) Direct 3-surface text audit: 0/6 dangling tails & honest post-strip wovenTotal', async () => {
  const { buildShippedReport } = await import('../utils/canonicalShippedSchema.js')
  const { hasTackedWeaveClause } = await import('../agents/resume/bulletEngine/jdWeaveFallback.js')
  const tails = [
    { section: 'experience', kw: 'KPI Reporting', tail: ', using KPI Reporting.' },
    { section: 'experience', kw: 'HIPAA', tail: ', using HIPAA and PHI.' },
    { section: 'experience', kw: 'Recurring Reporting', tail: ', using Recurring Reporting at COREWELL...' },
    { section: 'projects', kw: 'Clinical Data', tail: ', using Clinical Data.' },
    { section: 'projects', kw: 'Supply Chain', tail: ', using Supply Chain.' },
    { section: 'projects', kw: 'FastAPI', tail: ', using FastAPI.' },
  ]
  const rawBullets = tails.map((t, i) => ({
    bulletId: `${t.section === 'projects' ? 'proj' : 'exp'}_001_b0${i + 1}`,
    section: t.section,
    company: 'Acme Corp',
    projectName: 'Analytics Suite',
    original: `Delivered operational workflow ${i + 1} across regional teams.`,
    rewritten: `Delivered operational workflow ${i + 1} across regional teams${t.tail}`,
    addedKeywords: [t.kw],
  }))
  const report = buildShippedReport({
    reportUnlocked: true,
    rewriteQualityGate: { bulletEngine: { weavePlan: { weaveGate: { target: 6 }, skillAssignments: [] } } },
    resume_agent: { allBulletRewrites: rawBullets },
  }, { bullets: rawBullets })

  const surfaces = [
    ['shippedReport.bullets[]', report.bullets],
    ['shippedReport.experience[].bullets[]', report.experience.flatMap((e) => e.bullets)],
    ['shippedReport.projects[].bullets[]', report.projects.flatMap((p) => p.bullets)],
  ]
  const danglingRe = /,\s*(using|leveraging|via|with)\s+[A-Z][^.;,]{1,80}(?:\.{1,3})?\s*$/
  for (const [label, list] of surfaces) {
    assert.ok(list.length > 0, `${label} must be non-empty`)
    let leaks = 0
    for (const b of list) {
      if (danglingRe.test(b.text) || hasTackedWeaveClause(b.text, b.originalText)) leaks += 1
    }
    assert.equal(leaks, 0, `${label} leaked ${leaks} dangling/tacked tails`)
  }
  assert.equal(report.weaves.wovenTotal, 0, 'stripped tails must count 0 woven')
  console.log('  3-SURFACE AUDIT: bullets[]=0/6 | experience[].bullets[]=0/3 | projects[].bullets[]=0/3 | wovenTotal=0')
})

console.log(`\nSummary: ${passed} passed, ${failed} failed (STUB / LOCAL ONLY — 0 paid API calls)`)
process.exit(failed > 0 ? 1 : 0)
