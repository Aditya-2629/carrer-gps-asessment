import assert from 'node:assert/strict'
import {
  diagnoseFunnelPhase90d,
  derive90dFunnelFromAnswers,
  getRoleTechBenchmark90d,
  isValidUsWorkAuth,
  VALID_US_WORK_AUTHORIZATIONS,
} from '../utils/funnelPhaseEngine.js'

console.log('--- RUNNING 90-DAY FUNNEL PHASE & BENCHMARK VERIFICATION SUITE ---')

// 1. Phase 1 Test (calls < 36)
{
  const res = diagnoseFunnelPhase90d({
    totalApps90d: 1000,
    easyApplyCount90d: 300,
    calls90d: 28,
    techRounds90d: 5,
    finalRounds90d: 1,
    offers90d: 0,
    atsScore: 68,
  })
  assert.equal(res.phase, 'Phase 1')
  assert.equal(res.phaseNumber, 1)
  assert.equal(res.easyApplyTrap, false)
  assert.equal(res.easyApplyPct, 30)
  assert.equal(res.longApplyPct, 70)
  assert.equal(res.longDirectApps90d, 700)
  console.log('✔ Phase 1 Test Passed: calls=28 -> Phase 1 (Resume -> Screening Call)')
}

// 2. Phase 2 Test (calls >= 36, tech < 16)
{
  const res = diagnoseFunnelPhase90d({
    totalApps90d: 1500,
    easyApplyCount90d: 400,
    calls90d: 45,
    techRounds90d: 12,
    finalRounds90d: 2,
    offers90d: 0,
    atsScore: 78,
  })
  assert.equal(res.phase, 'Phase 2')
  assert.equal(res.phaseNumber, 2)
  assert.equal(res.calls90d, 45)
  assert.equal(res.techRounds90d, 12)
  console.log('✔ Phase 2 Test Passed: calls=45, tech=12 -> Phase 2 (Screening -> Technical Round)')
}

// 3. Phase 3 Test (calls >= 36, tech >= 16, final < 6)
{
  const res = diagnoseFunnelPhase90d({
    totalApps90d: 2000,
    easyApplyCount90d: 500,
    calls90d: 55,
    techRounds90d: 20,
    finalRounds90d: 4,
    offers90d: 0,
    atsScore: 82,
  })
  assert.equal(res.phase, 'Phase 3')
  assert.equal(res.phaseNumber, 3)
  assert.equal(res.finalRounds90d, 4)
  console.log('✔ Phase 3 Test Passed: calls=55, tech=20, final=4 -> Phase 3 (Technical -> Final Round)')
}

// 4. Phase 4 Test (calls >= 36, tech >= 16, final >= 6)
{
  const res = diagnoseFunnelPhase90d({
    totalApps90d: 3000,
    easyApplyCount90d: 600,
    calls90d: 75,
    techRounds90d: 32,
    finalRounds90d: 12,
    offers90d: 2,
    atsScore: 85,
  })
  assert.equal(res.phase, 'Phase 4')
  assert.equal(res.phaseNumber, 4)
  assert.equal(res.offers90d, 2)
  console.log('✔ Phase 4 Test Passed: calls=75, tech=32, final=12 -> Phase 4 (Final Round -> Offer)')
}

// 5. Easy Apply Trap Test (>= 60%)
{
  const res = diagnoseFunnelPhase90d({
    totalApps90d: 1000,
    easyApplyCount90d: 700,
    calls90d: 10,
    techRounds90d: 2,
    finalRounds90d: 0,
    offers90d: 0,
    atsScore: 65,
  })
  assert.equal(res.easyApplyTrap, true)
  assert.equal(res.easyApplyPct, 70)
  assert.equal(res.longApplyPct, 30)
  console.log('✔ Easy Apply Trap Test Passed: 70% Easy Apply -> easyApplyTrap=true')
}

// 6. Work Auth Check: Valid US Auth vs strictly excluded L2 EAD
{
  assert.equal(isValidUsWorkAuth('US Citizen'), true)
  assert.equal(isValidUsWorkAuth('Green Card'), true)
  assert.equal(isValidUsWorkAuth('H1B'), true)
  assert.equal(isValidUsWorkAuth('STEM OPT'), true)
  assert.equal(isValidUsWorkAuth('F1 OPT'), true)
  assert.equal(isValidUsWorkAuth('H4 EAD'), true)
  assert.equal(isValidUsWorkAuth('TN'), true)
  assert.equal(isValidUsWorkAuth('L2 EAD'), false)
  assert.equal(isValidUsWorkAuth('L2'), false)
  assert.ok(!VALID_US_WORK_AUTHORIZATIONS.includes('L2 EAD'))
  console.log('✔ Work Auth Guardrails Passed: Valid US auths supported, L2 EAD strictly rejected.')
}

// 7. Role Tech Benchmark Lookup Test
{
  const benchJunior = getRoleTechBenchmark90d('software engineer', 1)
  assert.equal(benchJunior.canonicalRole, 'Software Engineer')
  assert.equal(benchJunior.experienceTier, '0-2')
  assert.equal(benchJunior.targetApps90d, 5000)
  assert.equal(benchJunior.minAtsTarget, 75)
  assert.equal(benchJunior.expectedCalls90d, 36)
  assert.equal(benchJunior.expectedTech90d, 16)
  assert.equal(benchJunior.expectedFinal90d, 6)

  const benchMid = getRoleTechBenchmark90d('software engineer', 4)
  assert.equal(benchMid.canonicalRole, 'Software Engineer')
  assert.equal(benchMid.experienceTier, '3-5')
  assert.equal(benchMid.targetApps90d, 4500)
  assert.equal(benchMid.minAtsTarget, 80)
  assert.equal(benchMid.expectedCalls90d, 42)
  assert.equal(benchMid.expectedTech90d, 18)
  assert.equal(benchMid.expectedFinal90d, 7)

  const benchSenior = getRoleTechBenchmark90d('Data Engineer', 7)
  assert.equal(benchSenior.canonicalRole, 'Data Engineer')
  assert.equal(benchSenior.experienceTier, '6-8')
  assert.equal(benchSenior.targetApps90d, 4150)
  assert.equal(benchSenior.minAtsTarget, 83)
  assert.equal(benchSenior.expectedCalls90d, 48)
  assert.equal(benchSenior.expectedTech90d, 20)
  assert.equal(benchSenior.expectedFinal90d, 8)
  console.log('✔ Role Tech Benchmarks Lookup Passed: Correct role mapping, tier resolution, and targets.')
}

// 8. Integration from Answers Test
{
  const answers = {
    applications90d: 1200,
    easyApplyCount90d: 300,
    recruiterScreens: 40,
    interviewsHeld: 18,
    finalRounds: 7,
    offersCount: 1,
    targetRole: 'Full Stack Engineer',
    experienceYears: 5,
  }
  const derived = derive90dFunnelFromAnswers(answers, 82)
  assert.equal(derived.phase, 'Phase 4')
  assert.equal(derived.phaseNumber, 4)
  assert.equal(derived.calls90d, 40)
  assert.equal(derived.techRounds90d, 18)
  assert.equal(derived.finalRounds90d, 7)
  assert.equal(derived.easyApplyPct, 25)
  assert.equal(derived.longApplyPct, 75)
  console.log('✔ Integration from Answers Passed: Correctly resolved Phase 4 with full 90d metrics.')
}

console.log('--- ALL 90-DAY FUNNEL SUITE TESTS PASSED WITH 100% SUCCESS ---')
