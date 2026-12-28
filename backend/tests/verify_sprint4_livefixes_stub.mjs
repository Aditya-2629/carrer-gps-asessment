/**
 * Sprint 4 Live-Fix Verification Suite — STUB / LOCAL ONLY (ZERO paid API calls)
 *
 * Tests all 6 Sprint 4 invariants grounded in Muse 022bcf2 live findings:
 *  (a) Empty split bullet or duplicate split bullet -> discarded/reverted (emptyCount===0, duplicateCount===0).
 *  (b) Unbacked Senior/Lead/Principal/Manager injection -> caught by checkRewrite & stripped deterministically.
 *  (c) Verbatim-unchanged bullet with absent/existing skill phrase -> wovenTotal === 0 (never inflated!).
 *  (d) Truly rewritten bullet with proof-backed skill phrase present -> wovenTotal === 1.
 *  (e) action_plan mentioning YouTube / BuiltIn / MyVisaJobs / Google as external resources -> NOT falsely flagged.
 *  (f) Runaway LLM call cap: qualityLanes hard-caps internal calls at LANE_LLM_MAX_CALLS (4) &
 *      broken participle modifier ("processed guides" -> "process guides") repaired cleanly.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '../..')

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

console.log('=== Sprint 4 Live-Fix Verification (STUB / LOCAL ONLY — 0 paid API calls) ===')

// (a) Empty / duplicate split bullets discarded
await test('(a) splitLongCompoundBullets never emits empty, fragment, or duplicate split bullets', async () => {
  const { splitLongCompoundBullets } = await import('../agents/resume/bulletEngine/metricDensity.js')
  const bullets = [
    {
      bulletId: 'exp_001_b07',
      original: 'Built analytics pipelines for enterprise reporting across multiple regions and business units; prepare.',
      rewritten: 'Built analytics pipelines for enterprise reporting across multiple regions and business units delivering automated executive visibility every Monday morning for finance leadership teams; prepare.',
    },
    {
      bulletId: 'exp_001_b08',
      original: 'Prepared compliance reporting packages for regional audit teams; validate compliance reporting packages.',
      rewritten: 'Prepared compliance reporting packages for regional audit teams across all four business divisions every quarter with full traceability and automated validation rules; validate compliance reporting packages.',
    },
  ]
  const res = splitLongCompoundBullets(bullets)
  for (const b of res.bullets) {
    const txt = String(b.rewritten || b.rewrittenText || b.text || '').trim()
    assert.ok(txt.length > 0, `split bullet ${b.bulletId} must never be empty`)
  }
  const ids = res.bullets.map((b) => b.bulletId)
  assert.equal(new Set(ids).size, ids.length, 'bullet IDs must remain unique')
  assert.ok(!ids.includes('exp_001_b07_split'), 'fragment/empty _split bullet must be discarded')
})

// (b) Unbacked Senior/Lead/Principal/Manager caught & stripped
await test('(b) seniority_invented caught by checkRewrite & stripped deterministically', async () => {
  const { checkRewrite, stripInventedSeniority } = await import('../agents/resume/validation/rewriteGuards.js')
  const check = checkRewrite({
    canonicalResume: { experiences: [{ role: 'Data Analyst', title: 'Data Analyst', bullets: ['Built SQL dashboards.'] }] },
    bullets: [{ bulletId: 'exp_001_b01', original: 'Built SQL dashboards.', rewritten: 'Built SQL dashboards for leadership.' }],
    summary: 'Senior Data Analyst with 2 years of experience building SQL dashboards.',
    originalSummary: 'Data Analyst with 2 years of experience building SQL dashboards.',
    verifiedYoe: '2 years',
    existingSkills: ['SQL'],
    targetSkills: [],
  })
  assert.ok(check.errors.some((e) => e.type === 'seniority_invented'), 'must flag unbacked Senior in summary')

  const fixed = stripInventedSeniority('Senior Data Analyst with 2 years of experience building SQL dashboards.', {
    originalSummary: 'Data Analyst with 2 years of experience building SQL dashboards.',
    roleTitles: 'Data Analyst',
    verifiedYears: 2,
  })
  assert.ok(!/\bsenior\b/i.test(fixed.text), `Senior must be stripped, got: ${fixed.text}`)
  assert.deepEqual(fixed.stripped, ['Senior'])

  // Must NOT strip legitimate seniority backed by role title
  const kept = stripInventedSeniority('Senior Data Analyst with 6 years of experience.', {
    originalSummary: '',
    roleTitles: 'Senior Data Analyst',
    verifiedYears: 6,
  })
  assert.ok(/\bSenior\b/.test(kept.text), 'backed Senior must be preserved')
})

// (c) Verbatim-unchanged bullet NEVER inflates wovenTotal
await test('(c) recomputeWeaveGate counts 0 when bullet is verbatim unchanged or skill absent', async () => {
  const { recomputeWeaveGate } = await import('../agents/resume/bulletEngine/jdWeaveFallback.js')
  const unchangedBullets = [
    {
      bulletId: 'exp_001_b01',
      section: 'experience',
      original: 'Built ETL pipelines scheduled via Airflow moving warehouse data to the cloud.',
      rewritten: 'Built ETL pipelines scheduled via Airflow moving warehouse data to the cloud.',
      rewrittenText: 'Built ETL pipelines scheduled via Airflow moving warehouse data to the cloud.',
      proposedRewrite: 'Built ETL pipelines scheduled via Airflow moving warehouse data to the cloud.',
      rewrite: 'Built ETL pipelines scheduled via Airflow moving warehouse data to the cloud.',
      addedKeywords: ['Airflow'],
      wovenMissingSkills: ['Airflow'],
    },
    {
      bulletId: 'exp_001_b02',
      section: 'experience',
      original: 'Designed warehouse tables and transformation models for analytics.',
      rewritten: 'Designed warehouse tables and transformation models for finance analytics.',
      rewrittenText: 'Designed warehouse tables and transformation models for finance analytics.',
      proposedRewrite: 'Designed warehouse tables and transformation models for finance analytics.',
      rewrite: 'Designed warehouse tables and transformation models for finance analytics.',
      addedKeywords: ['dbt'],
      wovenMissingSkills: ['dbt'],
    },
  ]
  const gate = recomputeWeaveGate(unchangedBullets, {
    plans: [
      { skill: 'Airflow', lane: 'weave_anchor', anchorBulletId: 'exp_001_b01' },
      { skill: 'dbt', lane: 'weave_anchor', anchorBulletId: 'exp_001_b02' },
    ],
  })
  assert.equal(gate.wovenTotal, 0, `unchanged/absent bullets must give wovenTotal=0, got ${gate.wovenTotal}`)
})

// (d) Truly rewritten bullet with proof-backed skill present counts 1
await test('(d) recomputeWeaveGate counts 1 when rewritten bullet differs & contains proof-backed skill', async () => {
  const { recomputeWeaveGate } = await import('../agents/resume/bulletEngine/jdWeaveFallback.js')
  const { syncShippedRewriteAliases } = await import('../utils/emptyRewriteGuard.js')
  const orig = 'Trained scikit-learn classification models on customer churn features across 3 cohorts.'
  const rw = 'Trained AI/ML scikit-learn classification models on customer churn features across 3 cohorts.'
  const rwBullet = syncShippedRewriteAliases({
    bulletId: 'exp_001_b01',
    section: 'experience',
    original: orig,
    addedKeywords: ['AI/ML'],
    wovenMissingSkills: ['AI/ML'],
  }, rw)
  const gate = recomputeWeaveGate([rwBullet], {
    plans: [{ skill: 'AI/ML', lane: 'weave_anchor', anchorBulletId: 'exp_001_b01' }],
  })
  assert.equal(gate.wovenTotal, 1, `truly rewritten bullet with proof-backed AI/ML must count 1, got ${gate.wovenTotal}`)
})

// (e) action_plan allows legitimate external platforms (YouTube, BuiltIn, MyVisaJobs, Google)
await test('(e) validateActionPlanOutput does not falsely flag YouTube/BuiltIn/MyVisaJobs/Google', async () => {
  const { validateActionPlanOutput } = await import('../services/dynamicActionPlanAgent.js')
  const samplePlan = {
    recruiterVerdict: 'Your Data Engineer resume needs stronger SQL proof and targeted sponsor-friendly applications.',
    hiringManagerSearchQuery: 'Data Engineer Manager',
    booleanSearchString: 'Data Engineer Manager',
    coldOutreachScript: 'Hi Alex, I build SQL and Python data pipelines at Acme and noticed your open Data Engineer role. Happy to share a brief walkthrough.',
    priorityActions: [
      { title: 'Add proof for SQL and Python', steps: ['Update Acme SQL bullets.', 'Review MyVisaJobs sponsor listings.', 'Check BuiltIn open Data Engineer roles.'] },
      { title: 'Practice walkthroughs', steps: ['Watch short YouTube SQL guides.', 'Record a 15-minute solo mock.', 'Search Google for H-1B sponsor lists.'] },
      { title: 'Focus direct portals', steps: ['Apply via company portals.', 'Track weekly callbacks.', 'Review progress on day 7.'] },
    ],
    sevenDayQuickPlan: Array.from({ length: 7 }, (_, i) => ({
      day: i + 1,
      title: `Day ${i + 1} Data Engineer step`,
      action: `Practice SQL and check BuiltIn and MyVisaJobs sponsor listings on day ${i + 1}.`,
      steps: [`Step A day ${i + 1} for Data Engineer.`, `Watch YouTube SQL walkthrough ${i + 1}.`, `Log Acme bullet update ${i + 1}.`],
      deliverable: `Day ${i + 1} checklist`,
      metricTarget: `1 completed`,
    })),
    milestonePathway: [
      { period: '30 Days', stage: 'Apply', goal: 'Submit focused Data Engineer apps via BuiltIn and MyVisaJobs.', actions: ['Audit SQL bullets.', 'Track responses.', 'Review YouTube guides.'], deliverable: 'Tracker', successSignal: 'More screens' },
      { period: '60 Days', stage: 'Interview', goal: 'Improve Data Engineer interview clarity with Python examples.', actions: ['Refine stories.', 'Practice solo mocks.', 'Check Google company news.'], deliverable: 'Notes', successSignal: 'Tech rounds' },
      { period: '90 Days', stage: 'Close', goal: 'Compare offers carefully using USCIS rules.', actions: ['Verify visa terms.', 'Review base pay.', 'Confirm start date.'], deliverable: 'Decision sheet', successSignal: 'Signed offer' },
    ],
  }
  const v = validateActionPlanOutput(
    { text: JSON.stringify(samplePlan) },
    { targetRole: 'Data Engineer', verifiedSkills: ['SQL', 'Python'], missingSkills: ['Airflow'], presentCompany: 'Acme', expectedSearchQuery: 'Data Engineer Manager' }
  )
  const falseFlags = (v.faults || []).filter((f) => /youtube|builtin|myvisajobs|google|uscis/i.test(f.fault || ''))
  assert.equal(falseFlags.length, 0, `external platforms must NOT be flagged: ${JSON.stringify(falseFlags)}`)
})

// (f) qualityLanes hard cap + broken participle modifier repair
await test('(f) qualityLanes caps internal LLM calls at LANE_LLM_MAX_CALLS & repairs broken participle modifiers', async () => {
  const { runQualityLanes, LANE_LLM_MAX_CALLS } = await import('../agents/resume/validation/qualityLanes.js')
  assert.equal(LANE_LLM_MAX_CALLS, 4)

  let llmCalls = 0
  const hostileGenerate = async () => {
    llmCalls += 1
    // Always return unusable / faulty JSON to try to force maximum retries
    return { text: JSON.stringify({ versions: [{ key: 'v1', summary: 'Bad.' }], score: 2, weakBullets: [] }) }
  }
  const hostileResume = {
    name: 'Test User',
    headline: 'Data Analyst',
    summary: 'Short bad summary.',
    roles: [{ title: 'Data Analyst', company: 'Acme', isCurrentRole: true, bullets: ['Helped with data things every day.'] }],
    skillsLines: [{ category: 'Core', names: ['SQL'] }],
    originalSummary: 'Data Analyst with 3 years experience building SQL reports.',
  }
  await runQualityLanes(hostileResume, {
    llmGenerate: hostileGenerate,
    maxWriterCalls: 0,
    includePrepProse: false,
    originalSummary: hostileResume.originalSummary,
  })
  assert.ok(llmCalls <= LANE_LLM_MAX_CALLS, `qualityLanes must not exceed ${LANE_LLM_MAX_CALLS} calls, got ${llmCalls}`)

  const { repairBrokenParticipleModifiers } = await import('../agents/resume/validation/rewriteGuards.js')
  const fixed = repairBrokenParticipleModifiers('Built processed guides and tested scripts while reviewing processed claims.')
  assert.equal(fixed.text, 'Built process guides and test scripts while reviewing processed claims.')
  assert.equal(fixed.fixes.length, 2)
})

console.log(`\nSummary: ${passed} passed, ${failed} failed (STUB / LOCAL ONLY — 0 paid API calls)`)
process.exit(failed > 0 ? 1 : 0)
