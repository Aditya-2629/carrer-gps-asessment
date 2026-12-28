/**
 * Sprint 5 Live-Polish Verification Suite — STUB / LOCAL ONLY (ZERO paid API calls)
 *
 * Tests all 3 Sprint 5 live defects from Muse 9d42df6 report:
 *  (a) TACKED_CLAUSE_BAN_RE rejects meta/tacked clauses ("adds as an anchor skill",
 *      "added as an anchor skill", "showcasing Data Visualization expertise", etc.)
 *      and recomputeWeaveGate returns wovenTotal === 0 for them.
 *  (b) Natural rewrite passes (wovenTotal === 1) + prompt jargon removed.
 *  (c) action_plan validator accepts Google/Oracle job boards, MAPE, and CSV tracker
 *      on attempt #1 while STILL rejecting false candidate-employment claims ("your experience at Google").
 *  (d) Deterministic grammar/term-echo guard repairs "stored procedures) and store procedures"
 *      and "Billed of Materials" -> "Bill of Materials".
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

console.log('=== Sprint 5 Live-Polish Verification (STUB / LOCAL ONLY — 0 paid API calls) ===')

// (a) Meta/tacked clauses rejected & wovenTotal === 0
await test('(a) TACKED_CLAUSE_BAN_RE rejects meta/tacked clauses & counts 0 woven', async () => {
  const { hasTackedWeaveClause, recomputeWeaveGate } = await import('../agents/resume/bulletEngine/jdWeaveFallback.js')
  const { syncShippedRewriteAliases } = await import('../utils/emptyRewriteGuard.js')

  const badPhrases = [
    'Trained scikit-learn models, Purchasing adds as an anchor skill.',
    'Managed ERP workflows, Production Planning (PP) added as an anchor skill.',
    'Built dashboards showcasing Data Visualization expertise.',
    'Automated ETL pipelines demonstrating Python proficiency.',
    'Created SQL reports highlighting analytics expertise.',
  ]
  for (const s of badPhrases) {
    assert.equal(hasTackedWeaveClause(s), true, `must reject meta/tacked clause: "${s}"`)
  }

  const badBullet = syncShippedRewriteAliases({
    bulletId: 'exp_001_b01',
    section: 'experience',
    original: 'Trained scikit-learn classification models on customer churn data across 3 cohorts.',
    addedKeywords: ['AI/ML'],
    wovenMissingSkills: ['AI/ML'],
  }, 'Trained scikit-learn classification models on customer churn data, showcasing AI/ML expertise.')
  const gate = recomputeWeaveGate([badBullet], {
    plans: [{ skill: 'AI/ML', lane: 'weave_anchor', anchorBulletId: 'exp_001_b01' }],
  })
  assert.equal(gate.wovenTotal, 0, 'meta/tacked clause bullet must count 0 woven')
})

// (b) Natural rewrite passes (wovenTotal === 1) + prompt meta-jargon removed
await test('(b) Natural rewrite passes (wovenTotal=1) & anchor-skill jargon removed from prompts', async () => {
  const { hasTackedWeaveClause, recomputeWeaveGate } = await import('../agents/resume/bulletEngine/jdWeaveFallback.js')
  const { syncShippedRewriteAliases } = await import('../utils/emptyRewriteGuard.js')

  const goodText = 'Trained AI/ML scikit-learn classification models on customer churn data, improving observability of production issues.'
  assert.equal(hasTackedWeaveClause(goodText), false, 'natural rewrite must NOT be flagged')
  const goodBullet = syncShippedRewriteAliases({
    bulletId: 'exp_001_b01',
    section: 'experience',
    original: 'Trained scikit-learn classification models on customer churn data across 3 cohorts.',
    addedKeywords: ['AI/ML'],
    wovenMissingSkills: ['AI/ML'],
  }, goodText)
  const gate = recomputeWeaveGate([goodBullet], {
    plans: [{ skill: 'AI/ML', lane: 'weave_anchor', anchorBulletId: 'exp_001_b01' }],
  })
  assert.equal(gate.wovenTotal, 1, 'natural proof-backed weave must count 1')

  const briefSrc = read('backend/agents/resume/bulletEngine/briefGenerator.js')
  assert.ok(!/Weave an anchor skill/i.test(briefSrc), 'briefGenerator must not say "anchor skill"')
  const rwSrc = read('backend/agents/resume/synthesis/fullResumeRewrite.js')
  assert.ok(!/weave an anchor skill only into its anchor bullet/i.test(rwSrc), 'fullResumeRewrite must not say "anchor skill"')
})

// (c) action_plan accepts Google/Oracle boards, MAPE, CSV tracker; rejects fake employment claim
await test('(c) action_plan accepts Google/Oracle/MAPE/CSV tracker & rejects fake employment claim', async () => {
  const { validateActionPlanOutput } = await import('../services/dynamicActionPlanAgent.js')
  const makePlan = (extraLine) => ({
    recruiterVerdict: 'Your Data Analyst resume needs stronger SQL proof and clearer MAPE results.',
    hiringManagerSearchQuery: 'Data Analyst Manager',
    booleanSearchString: 'Data Analyst Manager',
    coldOutreachScript: 'Hi Sam, I build SQL reports at Acme and saw your Data Analyst opening. Happy to share a short note.',
    priorityActions: [
      { title: 'Add MAPE metrics', steps: ['Update Acme forecasting bullets with MAPE.', 'Save notes in application_tracker.csv.', extraLine] },
      { title: 'Research job boards', steps: ['Search Google for sponsor listings.', 'Check Oracle careers portal.', 'Review BuiltIn listings.'] },
      { title: 'Direct applications', steps: ['Apply to targeted roles.', 'Track weekly replies.', 'Review progress on day 7.'] },
    ],
    sevenDayQuickPlan: Array.from({ length: 7 }, (_, i) => ({
      day: i + 1,
      title: `Day ${i + 1} Data Analyst task`,
      action: `Review SQL forecasting notes and update job_tracker.csv on day ${i + 1}.`,
      steps: [`Check Oracle careers board ${i + 1}.`, `Search Google for Data Analyst roles ${i + 1}.`, `Refine Acme bullet ${i + 1}.`],
      deliverable: `Day ${i + 1} tracker`,
      metricTarget: '1 done',
    })),
    milestonePathway: [
      { period: '30 Days', stage: 'Apply', goal: 'Submit targeted Data Analyst apps using BuiltIn and Oracle portals.', actions: ['Update SQL bullets.', 'Log in job_tracker.csv.', 'Check MyVisaJobs.'], deliverable: 'Tracker', successSignal: 'More screens' },
      { period: '60 Days', stage: 'Interview', goal: 'Explain MAPE results clearly for Data Analyst loops.', actions: ['Practice solo mocks.', 'Review Acme stories.', 'Check YouTube guides.'], deliverable: 'Notes', successSignal: 'Tech rounds' },
      { period: '90 Days', stage: 'Close', goal: 'Compare offers calmly using USCIS rules.', actions: ['Check visa terms.', 'Review base pay.', 'Confirm start date.'], deliverable: 'Sheet', successSignal: 'Signed offer' },
    ],
  })

  const clean = validateActionPlanOutput(
    { text: JSON.stringify(makePlan('Browse Oracle and Google job boards.')) },
    { targetRole: 'Data Analyst', verifiedSkills: ['SQL'], missingSkills: ['Python'], presentCompany: 'Acme', expectedSearchQuery: 'Data Analyst Manager' }
  )
  const cleanFalse = (clean.faults || []).filter((f) => /google|oracle|mape|csv/i.test(f.fault || ''))
  assert.equal(cleanFalse.length, 0, `valid references must NOT be flagged: ${JSON.stringify(cleanFalse)}`)

  const fakeEmp = validateActionPlanOutput(
    { text: JSON.stringify(makePlan('Highlight your experience at Google from last year.')) },
    { targetRole: 'Data Analyst', verifiedSkills: ['SQL'], missingSkills: ['Python'], presentCompany: 'Acme', expectedSearchQuery: 'Data Analyst Manager' }
  )
  assert.ok((fakeEmp.faults || []).some((f) => /google/i.test(f.fault || '') && /employment/i.test(f.fault || '')),
    'false employment claim "your experience at Google" MUST still be rejected')
})

// (d) Broken term echo & "Billed of Materials" repaired deterministically
await test('(d) Deterministic grammar guard repairs term echoes and "Billed of Materials"', async () => {
  const { repairBrokenParticipleModifiers, repairTermEchoes } = await import('../agents/resume/validation/rewriteGuards.js')
  const bom = repairBrokenParticipleModifiers('Updated Billed of Materials records across 4 plants.')
  assert.equal(bom.text, 'Updated Bill of Materials records across 4 plants.')
  assert.equal(bom.fixes.length, 1)

  const echo = repairTermEchoes('Built SQL pipelines (stored procedures) and store procedures for nightly reporting.')
  assert.equal(echo.text, 'Built SQL pipelines (stored procedures) for nightly reporting.')
  assert.equal(echo.fixes.length, 1)
})

console.log(`\nSummary: ${passed} passed, ${failed} failed (STUB / LOCAL ONLY — 0 paid API calls)`)
process.exit(failed > 0 ? 1 : 0)
