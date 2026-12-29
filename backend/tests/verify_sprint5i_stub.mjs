/**
 * Sprint 5I Verification Suite — STUB / LOCAL ONLY (ZERO paid API calls)
 *
 * Tests all 3 proven live defects from Muse d5e8178 smoke:
 *  (a) All 3 passive/noun semicolon tacked-clause variants are stripped cleanly
 *      (0 survive across all 3 shipped surfaces; wovenTotal === 0), while 2
 *      natural proof-backed weaves stay intact (wovenTotal === 2) and verbatim
 *      original semicolon endings are preserved.
 *  (b) summary_repair (runSummaryCriticRewriteLoop) halts at <= 2 rounds,
 *      charges pipelineRetryBudget, and stops immediately on repeating fault.
 *  (c) "Fortune 500" inside original resume text does NOT trigger
 *      summary_invented_metric (while invented "$2M revenue" STILL fails).
 *  (d) Direct 3-surface audit + action_plan HARD OUTPUT CONSTRAINTS upfront.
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

console.log('=== Sprint 5I Verification (STUB / LOCAL ONLY — 0 paid API calls) ===')

// (a) Semicolon passive/noun tacked clauses stripped; natural weaves & original semicolon preserved
await test('(a) Strips all 3 passive/noun semicolon tacked clauses & preserves 2 natural weaves + verbatim original semicolon', async () => {
  const { buildShippedReport } = await import('../utils/canonicalShippedSchema.js')
  const { hasTackedWeaveClause } = await import('../agents/resume/bulletEngine/jdWeaveFallback.js')
  const { syncShippedRewriteAliases } = await import('../utils/emptyRewriteGuard.js')

  const badBullets = [
    {
      bulletId: 'exp_001_b01', section: 'experience', company: 'Acme Supply',
      original: 'Coordinated ERP rollout specifications with operations teams.',
      rewritten: 'Coordinated ERP rollout specifications with operations teams; Functional Specifications were documented to guide implementation.',
      addedKeywords: ['Functional Specifications'],
    },
    {
      bulletId: 'exp_001_b02', section: 'experience', company: 'Acme Supply',
      original: 'Managed supplier spend dashboards across 4 plants.',
      rewritten: 'Managed supplier spend dashboards across 4 plants; Purchasing insights guides stakeholder decisions.',
      addedKeywords: ['Purchasing'],
    },
    {
      bulletId: 'proj_001_b01', section: 'projects', projectName: 'Supply Forecast',
      original: 'Built nightly ETL jobs feeding weekly inventory tables.',
      rewritten: 'Built nightly ETL jobs feeding weekly inventory tables; Demand Forecasting techniques were embedded in the data pipeline.',
      addedKeywords: ['Demand Forecasting'],
    },
  ]
  const badReport = buildShippedReport({
    reportUnlocked: true,
    rewriteQualityGate: { bulletEngine: { weavePlan: { weaveGate: { target: 6 }, skillAssignments: [] } } },
    resume_agent: { allBulletRewrites: badBullets },
  }, { bullets: badBullets })

  const surfaces = [
    ['bullets[]', badReport.bullets],
    ['experience[].bullets[]', badReport.experience.flatMap((e) => e.bullets)],
    ['projects[].bullets[]', badReport.projects.flatMap((p) => p.bullets)],
  ]
  for (const [label, list] of surfaces) {
    for (const b of list) {
      assert.equal(hasTackedWeaveClause(b.text, b.originalText, b.addedKeywords), false, `${label} leaked semicolon clause: "${b.text}"`)
      assert.ok(!/were documented|were embedded|guides stakeholder/i.test(b.text), `${label} still has filler clause: "${b.text}"`)
    }
  }
  assert.equal(badReport.weaves.wovenTotal, 0, 'stripped semicolon clauses must count 0 woven')

  // Verbatim original semicolon preserved + 2 natural weaves counted
  const nat1 = syncShippedRewriteAliases({
    bulletId: 'exp_002_b01', section: 'experience', company: 'HealthCorp',
    original: 'Built clinical SQL reporting tables for weekly audits.',
    addedKeywords: ['Data Quality'],
  }, 'Built clinical SQL reporting tables with Data Quality checks for weekly audits.')
  const nat2 = syncShippedRewriteAliases({
    bulletId: 'proj_002_b01', section: 'projects', projectName: 'Analytics Hub',
    original: 'Processed monthly claims records in Python pipelines; audited exceptions.',
    addedKeywords: ['SQL'],
  }, 'Processed monthly claims records in Python and SQL pipelines; audited exceptions.')
  const goodReport = buildShippedReport({
    reportUnlocked: true,
    rewriteQualityGate: {
      bulletEngine: {
        weavePlan: {
          weaveGate: { target: 6 },
          skillAssignments: [
            { skill: 'Data Quality', bulletId: 'exp_002_b01' },
            { skill: 'SQL', bulletId: 'proj_002_b01' },
          ],
        },
      },
    },
    resume_agent: { allBulletRewrites: [nat1, nat2] },
  }, { bullets: [nat1, nat2] })

  assert.equal(goodReport.weaves.wovenTotal, 2, `expected 2 natural weaves, got ${goodReport.weaves.wovenTotal}`)
  assert.ok(goodReport.bullets[1].text.endsWith('; audited exceptions.'), 'verbatim original semicolon ending must be preserved')
  console.log('  3-SURFACE AUDIT (5I): bullets[]=0 | experience[].bullets[]=0 | projects[].bullets[]=0 | natural_woven=2')
})

// (b) summary_repair capped at <= 2 rounds, charges pipelineRetryBudget, halts on repeating fault
await test('(b) summary_repair halts at <= 2 rounds & charges pipelineRetryBudget', async () => {
  const { runSummaryCriticRewriteLoop, SUMMARY_CRITIC_LOOP_MAX_ROUNDS } = await import('../agents/resume/validation/qualityLanes.js')
  const { createPipelineRetryBudget } = await import('../utils/pipelineRetryBudget.js')
  assert.ok(SUMMARY_CRITIC_LOOP_MAX_ROUNDS <= 2, `expected max rounds <= 2, got ${SUMMARY_CRITIC_LOOP_MAX_ROUNDS}`)

  const budget = createPipelineRetryBudget({ max: 3 })
  let calls = 0
  const stubGen = async () => {
    calls += 1
    // Always return invalid short summary -> triggers repeating fault halt
    return { text: JSON.stringify({ summary: 'Short summary.' }) }
  }
  const res = await runSummaryCriticRewriteLoop(
    { targetRole: 'Data Analyst', experience: [], skills: ['SQL'], bullets: [] },
    { summary: 'Initial short summary.', issues: ['word_count_low'], valid: false },
    { llmGenerate: stubGen, maxRounds: 5, pipelineRetryBudget: budget }
  )
  assert.ok(calls <= 2, `summary_repair must never exceed 2 calls, ran ${calls}`)
  assert.equal(budget.used, calls, `pipelineRetryBudget.used (${budget.used}) must match calls (${calls})`)
  assert.equal(res.accepted, false)
  console.log(`  SUMMARY_REPAIR GUARD: calls=${calls} (<=2) | budget_used=${budget.used} | reason=${res.reason}`)
})

// (c) Fortune 500 in original resume text does NOT trigger summary_invented_metric; "$2M revenue" STILL fails
await test('(c) "Fortune 500" in original text is allowed; invented "$2M revenue" still triggers summary_invented_metric', async () => {
  const { checkRewrite } = await import('../agents/resume/validation/rewriteGuards.js')
  const baseResume = {
    headline: 'Supply Chain Analyst',
    summary: 'Supply Chain Analyst supporting Fortune 500 enterprise clients.',
    experiences: [{
      company: 'Acme Corp', role: 'Supply Chain Analyst', dates: '2022 - Present',
      bullets: ['Built SQL dashboards tracking quarterly inventory accuracy for Fortune 500 clients.'],
    }],
    skills: ['SQL', 'Excel'],
  }
  const cleanCheck = checkRewrite({
    canonicalResume: baseResume,
    bullets: [{ bulletId: 'exp_001_b01', original: 'Built SQL dashboards tracking quarterly inventory accuracy for Fortune 500 clients.', rewritten: 'Built SQL dashboards tracking quarterly inventory accuracy for Fortune 500 clients.' }],
    originalSummary: baseResume.summary,
    summary: 'Supply Chain Analyst with hands-on SQL experience supporting Fortune 500 clients with accurate quarterly inventory dashboards.',
    verifiedYoe: '',
    brief: { missingSkills: [] },
    targetSkills: [],
  })
  const f500Err = (cleanCheck.issues || []).filter((i) => i.type === 'summary_invented_metric' && /500/.test(i.detail || ''))
  assert.equal(f500Err.length, 0, `Fortune 500 must NOT trigger summary_invented_metric: ${JSON.stringify(f500Err)}`)

  const badCheck = checkRewrite({
    canonicalResume: baseResume,
    bullets: [{ bulletId: 'exp_001_b01', original: 'Built SQL dashboards tracking quarterly inventory accuracy for Fortune 500 clients.', rewritten: 'Built SQL dashboards tracking quarterly inventory accuracy for Fortune 500 clients.' }],
    originalSummary: baseResume.summary,
    summary: 'Supply Chain Analyst delivering $2M revenue growth via SQL dashboards for Fortune 500 clients.',
    verifiedYoe: '',
    brief: { missingSkills: [] },
    targetSkills: [],
  })
  const revErr = (badCheck.issues || []).filter((i) => i.type === 'summary_invented_metric')
  assert.ok(revErr.length >= 1, `genuinely invented "$2M revenue" MUST still trigger summary_invented_metric; got: ${JSON.stringify(badCheck.issues)}`)
})

// (d) action_plan leads prompt with HARD OUTPUT CONSTRAINTS
await test('(d) dynamicActionPlanAgent leads userPrompt with HARD OUTPUT CONSTRAINTS', () => {
  const src = read('backend/services/dynamicActionPlanAgent.js')
  assert.ok(src.includes('HARD OUTPUT CONSTRAINTS (attempt #1 MUST pass these):'), 'must lead with HARD OUTPUT CONSTRAINTS')
  assert.ok(src.includes('Do NOT invent callback percentages, interview rates, or outcome counts'), 'must ban invented outcome counts upfront')
  assert.ok(src.includes('pipelineRetryBudget: options.pipelineRetryBudget || null'), 'must wire shared pipelineRetryBudget into fallback chain')
})

console.log(`\nSummary: ${passed} passed, ${failed} failed (STUB / LOCAL ONLY — 0 paid API calls)`)
process.exit(failed > 0 ? 1 : 0)
