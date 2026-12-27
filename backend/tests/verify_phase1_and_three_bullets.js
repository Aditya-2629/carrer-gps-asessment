import assert from 'node:assert'
import { deriveFunnelFromAnswers, resolveBottleneckStateMachine } from '../services/reportGeneration.js'
import { derive90dFunnelFromAnswers, diagnoseFunnelPhase90d } from '../utils/funnelPhaseEngine.js'
import { generateDynamicActionPlan, buildDeterministicActionPlan } from '../services/dynamicActionPlanAgent.js'

async function runTests() {
  console.log('=== Starting Phase 1 & 3-Bullet Plan Verification ===\n')

  // Test 1: Haswanth Funnel Input (6000 apps, 3 recruiterScreens, 22 assessments, 11 aiInterviews)
  console.log('Test 1: Verifying Haswanth inputs (6000 apps, 3 recruiterScreens, 22 OA, 11 AI)...')
  const haswanthAnswers = {
    targetRole: 'Data Analyst',
    experienceYears: 3,
    applications90d: 6000,
    recruiterScreens: 3,
    assessments: 22,
    aiInterviews: 11,
    technicalRounds: 0,
    finalRounds: 0,
    offers: 0,
    atsScore: 70,
    funnel90d: {
      applications90d: 6000,
      recruiterScreens: 3,
      screens: 36, // even if composite 36 is present
      assessments: 22,
      aiInterviews: 11,
      technicalRounds: 0,
      finalRounds: 0,
      offers: 0,
    },
  }

  const funnelResult = deriveFunnelFromAnswers(haswanthAnswers)
  console.log('  Funnel Phase:', funnelResult.funnelDiagnosis?.phase)
  console.log('  Phase Number:', funnelResult.funnelDiagnosis?.phaseNumber)
  console.log('  Calls 90d evaluated:', funnelResult.funnelDiagnosis?.calls90d)
  console.log('  Screens+OA+AI evaluated:', funnelResult.funnelDiagnosis?.screensAndAssessments90d)

  // Under the new Phase 1-4 rule: screensAndAssessments = 3 + 22 + 11 = 36 >= 36 -> Phase 2
  assert.strictEqual(funnelResult.funnelDiagnosis?.phaseNumber, 2, 'Phase must be Phase 2 (screensAndAssessments = 36)')
  assert.strictEqual(funnelResult.funnelDiagnosis?.phase, 'Phase 2', 'Phase must be "Phase 2"')
  assert.strictEqual(funnelResult.funnelDiagnosis?.calls90d, 3, 'Calls 90d must be strictly 3 (recruiterScreens)')

  // Also verify Phase 1 when screensAndAssessments <= 35 && tech <= 12
  const phase1Result = deriveFunnelFromAnswers({
    ...haswanthAnswers,
    assessments: 10,
    aiInterviews: 5, // 3 + 10 + 5 = 18 <= 35
    funnel90d: { ...haswanthAnswers.funnel90d, assessments: 10, aiInterviews: 5 },
  })
  assert.strictEqual(phase1Result.funnelDiagnosis?.phaseNumber, 1, 'Phase must be Phase 1 when screensAndAssessments <= 35 && tech <= 12')
  console.log('  ✔ Test 1 Passed: Phase 1 & Phase 2 diagnosed correctly under new gapless rules.\n')

  // Test 2: Top 3 Prioritized Actions have 2 steps each (27 Dec 2026:
  // template step 39 se 26, Aditya fallback faisla; LLM lane 3 step)
  console.log('Test 2: Verifying deterministic action plan has 2 steps per Top 3 Action and 2 actions per 30/60/90 milestone...')
  const deterministicPlan = buildDeterministicActionPlan({
    targetRole: 'Data Analyst',
    answers: haswanthAnswers,
    funnelStages: funnelResult,
    options: {
      funnelDiagnosis: funnelResult.funnelDiagnosis,
      roleBenchmark: funnelResult.roleBenchmark,
    },
  })

  assert.strictEqual(deterministicPlan.priorityActions.length, 3, 'Must have exactly 3 priority actions')
  deterministicPlan.priorityActions.forEach((act, idx) => {
    console.log(`  Action ${idx + 1}: "${act.title}" - steps count: ${act.steps?.length}`)
    assert.strictEqual(Array.isArray(act.steps), true, `Action ${idx + 1} steps must be an array`)
    assert.strictEqual(act.steps.length, 2, `Action ${idx + 1} must have exactly 2 steps`)
    act.steps.forEach((step, sIdx) => {
      assert.strictEqual(typeof step, 'string', `Action ${idx + 1} step ${sIdx + 1} must be string`)
      assert.ok(step.trim().length > 15, `Action ${idx + 1} step ${sIdx + 1} must be non-trivial (>15 chars)`)
    })
  })
  console.log('  ✔ Test 2 Passed: All 3 priority actions have 2 detailed steps.\n')

  // Test 3: 30 / 60 / 90 Milestone Pathway has 2 actions each (27 Dec)
  console.log('Test 3: Verifying milestonePathway has 3 cards with 2 concrete actions each...')
  assert.strictEqual(deterministicPlan.milestonePathway.length, 3, 'Must have exactly 3 milestones')
  deterministicPlan.milestonePathway.forEach((m, idx) => {
    console.log(`  Milestone ${idx + 1} (${m.period}): "${m.stage}" - actions count: ${m.actions?.length}`)
    assert.strictEqual(Array.isArray(m.actions), true, `Milestone ${idx + 1} actions must be an array`)
    assert.strictEqual(m.actions.length, 2, `Milestone ${idx + 1} must have exactly 2 actions`)
    m.actions.forEach((act, aIdx) => {
      assert.strictEqual(typeof act, 'string', `Milestone ${idx + 1} action ${aIdx + 1} must be string`)
      assert.ok(act.trim().length > 15, `Milestone ${idx + 1} action ${aIdx + 1} must be non-trivial (>15 chars)`)
    })
  })
  console.log('  ✔ Test 3 Passed: All 3 milestones have 2 detailed actions.\n')

  // Test 4: 7-Day Quick Plan has 7 days with 2 steps each (27 Dec)
  console.log('Test 4: Verifying 7-Day Quick Plan has 7 days with 2 steps each...')
  assert.strictEqual(deterministicPlan.sevenDayQuickPlan.length, 7, 'Must have 7 days')
  deterministicPlan.sevenDayQuickPlan.forEach((day, idx) => {
    assert.strictEqual(Array.isArray(day.steps), true, `Day ${idx + 1} steps must be array`)
    assert.strictEqual(day.steps.length, 2, `Day ${idx + 1} must have 2 steps`)
  })
  console.log('  ✔ Test 4 Passed: All 7 days have 2 steps.\n')

  console.log('========================================================')
  console.log(' ALL 4 VERIFICATION TESTS PASSED SUCCESSFULLY! (100%)')
  console.log('========================================================')
}

runTests().catch((err) => {
  console.error('VERIFICATION TEST FAILED:', err)
  process.exit(1)
})
