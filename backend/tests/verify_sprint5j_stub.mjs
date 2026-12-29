/**
 * Sprint 5J Verification Suite — STUB / LOCAL ONLY (ZERO paid API calls)
 *
 * Covers P3 (traceability + claim atoms + revert-not-block),
 *        P2 (truncated JSON salvage + item-level partial validation + telemetry),
 *        P1 (mid-sentence checkWeave + piggyback-first reweave gate).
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

console.log('=== Sprint 5J Verification (STUB / LOCAL ONLY — 0 paid API calls) ===')

// --- P3: Dynamic Traceability + Claim Atoms + Revert-Not-Block ---
await test('P3(a) Heavily paraphrased bullet with matching claim atoms survives', async () => {
  const { evaluateBulletTraceability, TRACE_MIN_ANCHORS, TRACE_MAX_UNMATCHED_RUN } = await import('../utils/traceabilityGuard.js')
  const res = evaluateBulletTraceability({
    bulletId: 'exp_001_b01',
    originalText: 'Cut manual invoice review latency by 35% across 4 regional hubs using automated checks.',
    rewrittenText: 'Eliminated billing verification delays by 35% over 4 regional hubs through streamlined automated checks.',
  })
  assert.equal(res.ok, true, `expected paraphrase to survive: ${JSON.stringify(res)}`)
  assert.equal(res.reverted, false)
  console.log(`  P3 TELEMETRY: TRACE_MIN_ANCHORS=${TRACE_MIN_ANCHORS} | TRACE_MAX_UNMATCHED_RUN=${TRACE_MAX_UNMATCHED_RUN} | anchors=${res.anchors} | maxRun=${res.maxRun}`)
})

await test('P3(b) Bullet with fabricated number/tool/ownership reverts to originalText while resume still ships', async () => {
  const { buildShippedReport } = await import('../utils/canonicalShippedSchema.js')
  const rawBullets = [
    {
      bulletId: 'exp_001_b01', section: 'experience', company: 'Acme',
      original: 'Supported weekly reporting for 4 regional teams.',
      rewritten: 'Led weekly Snowflake reporting achieving 99% accuracy for 4 regional teams.',
      addedKeywords: [],
    },
    {
      bulletId: 'proj_001_b01', section: 'projects', projectName: 'Ops Hub',
      original: 'Built SQL queries validating 100K monthly records.',
      rewritten: 'Built SQL queries validating 100K monthly records cleanly.',
      addedKeywords: [],
    },
  ]
  const report = buildShippedReport({
    reportUnlocked: true,
    resume_agent: { allBulletRewrites: rawBullets },
  }, { bullets: rawBullets })

  assert.equal(report.bullets[0].text, rawBullets[0].original, 'bad bullet must revert to originalText')
  assert.equal(report.bullets[0].revertedByTraceability, true)
  assert.equal(report.revertedBullets.length, 1)
  assert.ok(report.bullets[1].text.includes('100K'), 'clean sibling bullet must still ship')
  assert.equal(report.experience[0].bullets[0].text, rawBullets[0].original, 'experience[] must match reverted bullet')
  assert.equal(Object.isFrozen(report), true, 'shippedReport must be deepFrozen')
  console.log(`  P3 REVERTED: bullet=${report.revertedBullets[0].bulletId} | rule=${report.revertedBullets[0].rule}`)
})

await test('P3(c) Canonical order trace -> revert -> sanitize -> group -> recount -> freeze verified', () => {
  const src = read('backend/utils/canonicalShippedSchema.js')
  const iTrace = src.indexOf('evaluateBulletTraceability(')
  const iRevert = src.indexOf('if (trace.reverted && origRaw)')
  const iSan = src.indexOf('const rw = sanitizeFinalShippedText(chosenRw, origRaw, assignedSkills)')
  const iGroup = src.indexOf('groupBulletsBySection(cleanBullets)')
  const iWeave = src.indexOf('computeShippedWeaveCounts(cleanBullets, weavePlan)')
  const iFreeze = src.indexOf('return deepFreeze(')
  assert.ok(iTrace > 0 && iTrace < iRevert && iRevert < iSan && iSan < iGroup && iGroup < iWeave && iWeave < iFreeze,
    'canonical order must be trace -> revert -> sanitize -> group -> recount -> freeze')
})

await test('P3(d) Fortune 500 summary passes; invented $2M revenue still triggers summary_invented_metric', async () => {
  const { checkRewrite } = await import('../agents/resume/validation/rewriteGuards.js')
  const baseResume = {
    headline: 'Data Analyst',
    summary: 'Data Analyst serving Fortune 500 organizations.',
    experiences: [{ company: 'Acme', role: 'Data Analyst', dates: '2022 - Present', bullets: ['Built SQL dashboards for Fortune 500 accounts.'] }],
    skills: ['SQL'],
  }
  const okRes = checkRewrite({
    canonicalResume: baseResume,
    bullets: [{ bulletId: 'exp_001_b01', original: 'Built SQL dashboards for Fortune 500 accounts.', rewritten: 'Built SQL dashboards for Fortune 500 accounts.' }],
    originalSummary: baseResume.summary,
    summary: 'Data Analyst delivering SQL dashboards for Fortune 500 accounts.',
    verifiedYoe: '',
    brief: { missingSkills: [] },
    targetSkills: [],
  })
  assert.equal((okRes.issues || []).filter((i) => i.type === 'summary_invented_metric' && /500/.test(i.detail || '')).length, 0)

  const badRes = checkRewrite({
    canonicalResume: baseResume,
    bullets: [{ bulletId: 'exp_001_b01', original: 'Built SQL dashboards for Fortune 500 accounts.', rewritten: 'Built SQL dashboards for Fortune 500 accounts.' }],
    originalSummary: baseResume.summary,
    summary: 'Data Analyst generating $2M revenue for Fortune 500 accounts.',
    verifiedYoe: '',
    brief: { missingSkills: [] },
    targetSkills: [],
  })
  assert.ok((badRes.issues || []).some((i) => i.type === 'summary_invented_metric'))
})

// --- P2: Action Plan Salvage + Item-Level Partial Validation + Telemetry ---
await test('P2(a) 1 bad item drops ONLY that item; remaining personalized items survive', async () => {
  const { validateAndSalvagePlanItems } = await import('../services/dynamicActionPlanAgent.js')
  const res = validateAndSalvagePlanItems({
    priorityActions: [
      { title: 'Good action 1', steps: ['Practice Oracle SCM Cloud workflows.'] },
      { title: 'Bad employment', steps: ['Highlight your previous role at Oracle during screens.'] },
      { title: 'Bad InMail', steps: ['Send cold InMail blasts daily.'] },
    ],
    sevenDayQuickPlan: [
      { day: 1, title: 'Day 1', action: 'Apply to 15 roles/week on company portals.' },
    ],
    milestonePathway: [],
  }, { presentCompany: 'Acme', targetRole: 'Analyst', linkedinDataAvailable: false })

  assert.equal(res.rawItemCount, 4)
  assert.equal(res.keptItemCount, 2, `expected 2 valid items kept, got ${res.keptItemCount}`)
  assert.equal(res.droppedReasons.length, 2)
  assert.ok(res.droppedReasons.some((r) => r.includes('false_employment:oracle')))
  assert.ok(res.droppedReasons.some((r) => r.includes('unbacked_inmail')))
  console.log(`  P2 SALVAGE: kept=${res.keptItemCount}/${res.rawItemCount} | dropped=${res.droppedReasons.join(', ')}`)
})

await test('P2(b) Truncated JSON salvages valid complete items cleanly', async () => {
  const { salvageTruncatedJson } = await import('../services/dynamicActionPlanAgent.js')
  const truncated = '{"recruiterVerdict":"Sharp SQL profile.","priorityActions":[{"title":"Action 1","steps":["Step A"]},{"title":"Action 2","steps":["Step B"]}],"sevenDayQuickPlan":[{"day":1,"title":"Day 1","action":"Run audit."},{"day":2,"title":"Cut off'
  const res = salvageTruncatedJson(truncated)
  assert.equal(res.parseOk, false)
  assert.equal(res.salvaged, true)
  assert.equal(res.parsed.priorityActions.length, 2)
  assert.equal(res.parsed.sevenDayQuickPlan.length, 1)
})

await test('P2(c) Future target ("apply to 15 roles/week") is NOT blocked as fabricated metric', async () => {
  const { validateAndSalvagePlanItems } = await import('../services/dynamicActionPlanAgent.js')
  const res = validateAndSalvagePlanItems({
    sevenDayQuickPlan: [{ day: 1, title: 'Targeted apps', action: 'Apply to 15 roles/week directly on company career pages.' }],
  }, { presentCompany: 'Acme', targetRole: 'Analyst', linkedinDataAvailable: true })
  assert.equal(res.keptItemCount, 1)
  assert.equal(res.droppedReasons.length, 0)
})

await test('P2(d) < 2 surviving valid items triggers template fallback honestly with full telemetry', async () => {
  const { generateDynamicActionPlan } = await import('../services/dynamicActionPlanAgent.js')
  const plan = await generateDynamicActionPlan({
    targetRole: 'Data Analyst',
    answers: { experienceYears: 2, alreadyTried: ['volume'] },
    options: {
      generateFn: async () => ({
        text: JSON.stringify({
          priorityActions: [{ title: 'Only 1 item', steps: ['Send cold InMail'] }],
          sevenDayQuickPlan: [],
          milestonePathway: [],
        }),
        actualModel: 'openai/gpt-oss-120b',
        finishReason: 'stop',
      }),
    },
  })
  assert.equal(plan.telemetry.templateFallbackUsed, true)
  for (const key of ['attempt', 'finishReason', 'parseOk', 'salvaged', 'rawItemCount', 'keptItemCount', 'droppedReasons', 'softRepaired', 'deterministicFills', 'repairCallUsed', 'templateFallbackUsed', 'fallbackReason', 'latencyMs', 'costInr']) {
    assert.ok(key in plan.telemetry, `missing telemetry key: ${key}`)
  }
})

// --- P1: Mid-Sentence Proof-Backed Weaving (Piggyback-First) ---
await test('P1(a) Mid-sentence weave with >= 2 original trailing words passes checkWeave & Option A', async () => {
  const { checkWeave } = await import('../agents/resume/bulletEngine/jdWeaveFallback.js')
  const res = checkWeave(
    'Built dashboards for weekly leadership reviews.',
    'Built Power BI dashboards for weekly leadership reviews.',
    'Power BI'
  )
  assert.equal(res.ok, true, `expected valid mid-sentence weave: ${JSON.stringify(res)}`)
  assert.ok(res.trailingOriginalWords >= 2)
})

await test('P1(b) Terminal ", using X." fails checkWeave', async () => {
  const { checkWeave } = await import('../agents/resume/bulletEngine/jdWeaveFallback.js')
  const res = checkWeave(
    'Built dashboards for weekly leadership reviews.',
    'Built dashboards for weekly leadership reviews, using Power BI.',
    'Power BI'
  )
  assert.equal(res.ok, false)
})

await test('P1(c) Zero-proof resume ships 0 woven with 0 extra reweave calls', async () => {
  const { shouldTriggerBatchedReweave } = await import('../agents/resume/bulletEngine/jdWeaveFallback.js')
  const { createPipelineRetryBudget } = await import('../utils/pipelineRetryBudget.js')
  const budget = createPipelineRetryBudget({ max: 3 })
  assert.equal(shouldTriggerBatchedReweave({ okCount: 0, eligibleCount: 0, pipelineRetryBudget: budget }), false)
  assert.equal(budget.used, 0)
})

await test('P1(d) Batched reweave respects pipelineRetryBudget (max: 3, geminiCalls=0)', async () => {
  const { shouldTriggerBatchedReweave } = await import('../agents/resume/bulletEngine/jdWeaveFallback.js')
  const { createPipelineRetryBudget } = await import('../utils/pipelineRetryBudget.js')
  const budget = createPipelineRetryBudget({ max: 3 })
  assert.equal(shouldTriggerBatchedReweave({ okCount: 0, eligibleCount: 2, pipelineRetryBudget: budget }), true)
  budget.consume('reweave', 'r1'); budget.consume('reweave', 'r2'); budget.consume('reweave', 'r3')
  assert.equal(shouldTriggerBatchedReweave({ okCount: 0, eligibleCount: 2, pipelineRetryBudget: budget }), false)
})

console.log(`\nSummary: ${passed} passed, ${failed} failed (STUB / LOCAL ONLY — 0 paid API calls)`)
process.exit(failed > 0 ? 1 : 0)
