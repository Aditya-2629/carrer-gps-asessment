import assert from 'node:assert/strict'
import {
  matchCandidateSituations,
  buildDynamicPlaybookPlan,
  PLAYBOOK_SITUATIONS,
  PLAYBOOK_SPRINT_STEPS_BY_PHASE,
  PLAYBOOK_ROADMAP
} from '../utils/situationalPlaybookEngine.js'
import { derive90dFunnelFromAnswers, getRoleTechBenchmark90d } from '../utils/funnelPhaseEngine.js'
import { buildDeterministicActionPlan } from '../services/dynamicActionPlanAgent.js'

console.log('--- Starting Situational Solutions Playbook Engine Verification ---')

// 1. Verify static registry completeness
assert.equal(PLAYBOOK_SITUATIONS.length, 29, 'Expected 29 situational playbook rules')
assert.equal(Object.keys(PLAYBOOK_SPRINT_STEPS_BY_PHASE).length, 4, 'Expected 4 sprint phases')
for (const [phase, steps] of Object.entries(PLAYBOOK_SPRINT_STEPS_BY_PHASE)) {
  assert.equal(steps.length, 7, `Expected 7 sprint days for ${phase}`)
}
assert.equal(PLAYBOOK_ROADMAP.length, 8, 'Expected 8 roadmap milestones')
console.log('✔ Static playbook registries verified (29 situations, 28 sprint days, 8 roadmap milestones)')

// 2. Test Profile A: F1 OPT / AI Analyst / Phase 1 / High Easy Apply
console.log('\n--- Testing Case A: F1 OPT AI Analyst (Phase 1) ---')
const answersA = {
  workAuth: 'F1 OPT',
  targetRole: 'AI Analyst',
  experienceYears: 3,
  totalApps90d: 2000,
  easyApplyCount90d: 1400,
  calls90d: 13,
  techRounds90d: 4,
  finalRounds90d: 1,
  offers90d: 0,
  externalHelp: '100% Solo',
}
const funnelA = derive90dFunnelFromAnswers(answersA, 72)
assert.equal(funnelA.phase, 'Phase 1', 'Case A should be Phase 1')
assert.equal(funnelA.easyApplyTrap, true, 'Case A should trigger Easy Apply trap')

const planA = buildDynamicPlaybookPlan({
  targetRole: answersA.targetRole,
  experienceYears: answersA.experienceYears,
  answers: answersA,
  funnelDiagnosis: funnelA,
  roleBenchmark: getRoleTechBenchmark90d(answersA.targetRole, answersA.experienceYears),
  missingSkills: ['SQL', 'Tableau', 'Python', 'AWS'],
  skillsOnlyUnverified: ['PowerBI', 'Snowflake'],
  verifiedSkills: ['Pandas', 'Excel'],
})

const matchedIdsA = planA.matchedSituations.map(s => s.id)
console.log('Case A Matched Situations:', matchedIdsA)
assert.ok(matchedIdsA.includes('SIT-01'), 'Must match SIT-01 (F1 OPT)')
assert.ok(matchedIdsA.includes('SIT-11'), 'Must match SIT-11 (Easy Apply trap)')
assert.ok(matchedIdsA.includes('SIT-18'), 'Must match SIT-18 (Phase 1 stuck)')

assert.equal(planA.sevenDayQuickPlan.length, 7, 'Case A must have 7 daily sprint tasks')
assert.equal(planA.sevenDayQuickPlan[0].title, 'Single-Column Plain Layout & JDC Acronym Repair', 'Day 1 should focus on Single-Column Plain Layout & JDC Acronym Repair')
assert.ok(planA.sevenDayQuickPlan[0].action.includes('1-column'), 'Day 1 action should specify 1-column layout')
for (let i = 0; i < 7; i++) {
  assert.equal(planA.sevenDayQuickPlan[i].steps.length, 3, `Case A Day ${i + 1} must have exactly 3 bulleted steps`)
}

assert.equal(planA.priorityActions.length, 3, 'Case A must have exactly 3 priority actions')
for (let i = 0; i < 3; i++) {
  assert.equal(planA.priorityActions[i].steps.length, 3, `Case A Priority Action ${i + 1} must have exactly 3 bulleted steps`)
}

assert.equal(planA.milestonePathway.length, 3, 'Case A must have 3 milestone cards')
for (let i = 0; i < 3; i++) {
  assert.ok(planA.milestonePathway[i].actions.length >= 3, `Case A Milestone ${i + 1} must have at least 3 bulleted actions`)
}
assert.equal(planA.milestonePathway[0].phaseFocus, 'Visa / OPT Track', 'Case A 30-day milestone should be Visa / OPT Track')
assert.ok(planA.milestonePathway[0].stage.includes('Eliminate Auto-Rejects'), '30-day stage should address sponsor filtering')
console.log('✔ Case A verified successfully (3 bullets per card confirmed)')

// 3. Test Profile B: H1B / Senior Backend Engineer / Phase 2 / Screen Drop
console.log('\n--- Testing Case B: H1B Senior Backend Engineer (Phase 2) ---')
const answersB = {
  workAuth: 'H1B',
  targetRole: 'Backend Engineer',
  experienceYears: 7,
  totalApps90d: 4200,
  easyApplyCount90d: 1000,
  calls90d: 45,
  techRounds90d: 12,
  finalRounds90d: 2,
  offers90d: 0,
  externalHelp: 'W2 Staffing Agency',
  interviewStruggle: 'intro pitch and screening calls',
}
const funnelB = derive90dFunnelFromAnswers(answersB, 78)
assert.equal(funnelB.phase, 'Phase 2', 'Case B should be Phase 2')

const planB = buildDynamicPlaybookPlan({
  targetRole: answersB.targetRole,
  experienceYears: answersB.experienceYears,
  answers: answersB,
  funnelDiagnosis: funnelB,
  roleBenchmark: getRoleTechBenchmark90d(answersB.targetRole, answersB.experienceYears),
  missingSkills: ['System Design', 'Kafka', 'Redis'],
  verifiedSkills: ['Go', 'PostgreSQL', 'Docker'],
})

const matchedIdsB = planB.matchedSituations.map(s => s.id)
console.log('Case B Matched Situations:', matchedIdsB)
assert.ok(matchedIdsB.includes('SIT-02'), 'Must match SIT-02 (H1B transfer)')
assert.ok(matchedIdsB.includes('SIT-07'), 'Must match SIT-07 (Senior 6-8+ YOE)')
assert.ok(matchedIdsB.includes('SIT-19'), 'Must match SIT-19 (Phase 2 stuck)')
assert.ok(matchedIdsB.includes('SIT-22'), 'Must match SIT-22 (Intro pitch struggle)')

assert.equal(planB.sevenDayQuickPlan.length, 7)
assert.equal(planB.sevenDayQuickPlan[0].title, 'Call Discipline & 15-30 Min Response SLA', 'Case B Day 1 should focus on Call Discipline & 15-30 Min Response SLA')
for (let i = 0; i < 7; i++) {
  assert.equal(planB.sevenDayQuickPlan[i].steps.length, 3, `Case B Day ${i + 1} must have exactly 3 bulleted steps`)
}
assert.equal(planB.priorityActions.length, 3, 'Case B must have exactly 3 priority actions')
for (let i = 0; i < 3; i++) {
  assert.equal(planB.priorityActions[i].steps.length, 3, `Case B Priority Action ${i + 1} must have exactly 3 bulleted steps`)
}
assert.ok(planB.recruiterVerdict.includes('H1B'), 'Verdict must address H1B visa transfer')
console.log('✔ Case B verified successfully (3 bullets per card confirmed)')

// 4. Test Profile C: US Citizen / Principal Product Manager / Phase 4 / Final Round Drop
console.log('\n--- Testing Case C: US Citizen Principal Product Manager (Phase 4) ---')
const answersC = {
  workAuth: 'US Citizen',
  targetRole: 'Product Manager',
  experienceYears: 9,
  totalApps90d: 3800,
  easyApplyCount90d: 500,
  calls90d: 52,
  techRounds90d: 28,
  finalRounds90d: 7,
  offers90d: 0,
  externalHelp: '100% Solo',
}
const funnelC = derive90dFunnelFromAnswers(answersC, 85)
assert.equal(funnelC.phase, 'Phase 4', 'Case C should be Phase 4')

const planC = buildDynamicPlaybookPlan({
  targetRole: answersC.targetRole,
  experienceYears: answersC.experienceYears,
  answers: answersC,
  funnelDiagnosis: funnelC,
  roleBenchmark: getRoleTechBenchmark90d(answersC.targetRole, answersC.experienceYears),
  verifiedSkills: ['Product Strategy', 'Roadmapping', 'Agile', 'SQL'],
})

const matchedIdsC = planC.matchedSituations.map(s => s.id)
console.log('Case C Matched Situations:', matchedIdsC)
assert.ok(matchedIdsC.includes('SIT-21'), 'Must match SIT-21 (Phase 4 stuck)')
assert.ok(matchedIdsC.includes('SIT-04'), 'Must match SIT-04 (US Citizen)')
assert.ok(matchedIdsC.includes('SIT-07'), 'Must match SIT-07 (Senior 6-8+ YOE)')

assert.equal(planC.sevenDayQuickPlan.length, 7)
assert.equal(planC.sevenDayQuickPlan[0].title, 'Executive ROI & Business Alignment', 'Case C Day 1 should focus on Executive ROI & Business Alignment')
for (let i = 0; i < 7; i++) {
  assert.equal(planC.sevenDayQuickPlan[i].steps.length, 3, `Case C Day ${i + 1} must have exactly 3 bulleted steps`)
}
assert.equal(planC.priorityActions.length, 3, 'Case C must have exactly 3 priority actions')
for (let i = 0; i < 3; i++) {
  assert.equal(planC.priorityActions[i].steps.length, 3, `Case C Priority Action ${i + 1} must have exactly 3 bulleted steps`)
}
assert.equal(planC.milestonePathway[2].phaseFocus, 'Offer Closing', 'Case C 90d milestone should focus on Offer Closing')
console.log('✔ Case C verified successfully (3 bullets per card confirmed)')

// 5. Verify Distinction Across All 3 Profiles
console.log('\n--- Verifying Profile Distinction ---')
assert.notEqual(planA.sevenDayQuickPlan[0].title, planB.sevenDayQuickPlan[0].title, 'Day 1 title must differ between Phase 1 and Phase 2')
assert.notEqual(planB.sevenDayQuickPlan[0].title, planC.sevenDayQuickPlan[0].title, 'Day 1 title must differ between Phase 2 and Phase 4')
assert.notEqual(planA.milestonePathway[0].stage, planC.milestonePathway[0].stage, '30-day milestone must differ based on work auth (Visa/OPT vs US Citizen)')
assert.notEqual(planA.recruiterVerdict, planB.recruiterVerdict, 'Recruiter verdict must be unique per profile')
assert.notEqual(planB.recruiterVerdict, planC.recruiterVerdict, 'Recruiter verdict must be unique per profile')

// 6. Verify Plain English Style (No Banned Buzzwords)
console.log('\n--- Verifying Plain English Style Rule ---')
const bannedBuzzwords = ['leverage', 'utilize', 'spearhead', 'holistic', 'synergy', 'paradigm', 'trajectory']
const allTexts = [
  planA.recruiterVerdict,
  planB.recruiterVerdict,
  planC.recruiterVerdict,
  ...planA.sevenDayQuickPlan.map(s => s.action),
  ...planB.sevenDayQuickPlan.map(s => s.action),
  ...planC.sevenDayQuickPlan.map(s => s.action),
  ...planA.sevenDayQuickPlan.flatMap(s => s.steps || []),
  ...planB.sevenDayQuickPlan.flatMap(s => s.steps || []),
  ...planC.sevenDayQuickPlan.flatMap(s => s.steps || []),
  ...planA.priorityActions.flatMap(a => a.steps || []),
  ...planB.priorityActions.flatMap(a => a.steps || []),
  ...planC.priorityActions.flatMap(a => a.steps || []),
  ...planA.milestonePathway.flatMap(m => m.actions || []),
  ...planB.milestonePathway.flatMap(m => m.actions || []),
  ...planC.milestonePathway.flatMap(m => m.actions || []),
]

for (const text of allTexts) {
  for (const buzz of bannedBuzzwords) {
    const regex = new RegExp(`\\b${buzz}\\b`, 'i')
    assert.ok(!regex.test(text), `Found banned buzzword "${buzz}" in output: "${text.slice(0, 80)}..."`)
  }
}
console.log('✔ All generated text conforms strictly to plain English with ZERO banned buzzwords')

// 7. Test integration via buildDeterministicActionPlan
console.log('\n--- Verifying buildDeterministicActionPlan Integration ---')
const integratedPlan = buildDeterministicActionPlan({
  targetRole: 'Data Scientist',
  verifiedSkills: ['Python', 'Pandas'],
  missingSkills: ['PyTorch', 'MLOps'],
  answers: {
    workAuth: 'F1 OPT',
    experienceYears: 2,
    totalApps90d: 1200,
    calls90d: 8,
  }
})
assert.ok(Array.isArray(integratedPlan.matchedSituations), 'integratedPlan must include matchedSituations')
assert.ok(integratedPlan.matchedSituations.length >= 2, 'Must match at least 2 situations')
assert.equal(integratedPlan.sevenDayQuickPlan.length, 7, 'Must have 7 days in quick plan')
assert.equal(integratedPlan.milestonePathway.length, 3, 'Must have 3 milestone periods')
console.log('✔ buildDeterministicActionPlan correctly returns dynamic playbook plan and matched situations')

console.log('\n======================================================')
console.log('✔ ALL SITUATIONAL PLAYBOOK ENGINE TESTS PASSED (100%)!')
console.log('======================================================')
