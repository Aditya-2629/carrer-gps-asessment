import assert from 'node:assert/strict'
import { diagnoseFunnelPhase90d, derive90dFunnelFromAnswers } from '../utils/funnelPhaseEngine.js'
import { deriveFunnelFromAnswers, normalizeAtlasShapes, resolveBottleneckStateMachine } from '../services/reportGeneration.js'

console.log('--- RUNNING HASWANTH PHASE 1 VERIFICATION TEST ---')

// 1. Direct Funnel Engine Test with Haswanth's numbers:
// 2,000 apps (90d), 13 recruiter calls, 0 tech rounds, 0 final rounds
{
  const diagnosis = diagnoseFunnelPhase90d({
    totalApps90d: 2000,
    easyApplyCount90d: 500,
    calls90d: 13,
    techRounds90d: 0,
    finalRounds90d: 0,
    offers90d: 0,
    atsScore: 72,
  })

  console.log(`[Engine] Phase: ${diagnosis.phase} (${diagnosis.phaseName}), id=${diagnosis.id}, trigger: "${diagnosis.trigger}"`)
  assert.equal(diagnosis.phase, 'Phase 1')
  assert.equal(diagnosis.phaseNumber, 1)
  assert.equal(diagnosis.id, 1)
  assert.equal(diagnosis.bottleneckStageId, 1)
  assert.equal(diagnosis.biggest_leak_stage, 'resume_ats_screening')
  console.log('✔ Direct Engine diagnosis: Phase 1 (Resume -> Screening Call)')
}

// 2. resolveBottleneckStateMachine Test with Haswanth's numbers
{
  const sm = resolveBottleneckStateMachine({
    totalApps90d: 2000,
    totalScreens: 13,
    technicalRounds: 0,
    finalRounds: 0,
    offers: 0,
    targetRole: 'Software Engineer',
    experienceYears: 3,
  })

  console.log(`[StateMachine] bottleneckStageId=${sm.bottleneckStageId}, id=${sm.id}, name="${sm.phaseName}"`)
  assert.equal(sm.bottleneckStageId, 1)
  assert.equal(sm.id, 1)
  assert.equal(sm.phaseName, 'Resume -> Screening Call')
  assert.equal(sm.biggest_leak_stage, 'resume_ats_screening')
  console.log('✔ StateMachine resolution: bottleneckStageId = 1')
}

// 3. deriveFunnelFromAnswers Test with answers containing Haswanth's numbers
{
  const answers = {
    applications90d: 2000,
    recruiterScreens: 13,
    technicalRounds: 0,
    finalRounds: 0,
    offers: 0,
    targetRole: 'Software Engineer',
    experienceYears: 3,
  }

  const funnel = deriveFunnelFromAnswers(answers)
  console.log(`[deriveFunnelFromAnswers] bottleneckStageId=${funnel.bottleneckStageId}, leak="${funnel.biggest_leak_stage}"`)
  assert.equal(funnel.bottleneckStageId, 1)
  assert.equal(funnel.biggest_leak_stage, 'resume_ats_screening')
  assert.equal(funnel.funnelDiagnosis.phase, 'Phase 1')
  console.log('✔ deriveFunnelFromAnswers: Phase 1 confirmed')
}

// 4. normalizeAtlasShapes Test with report object
{
  const report = {}
  const answers = {
    applications90d: 2000,
    recruiterScreens: 13,
    technicalRounds: 0,
    finalRounds: 0,
    offers: 0,
    targetRole: 'Software Engineer',
    experienceYears: 3,
  }

  normalizeAtlasShapes(report, answers)

  console.log(`[normalizeAtlasShapes] report.phase.id=${report.phase?.id}, bottleneckStageId=${report.bottleneckStageId}, current_phase_id=${report.current_phase_id}`)
  assert.equal(report.phase.id, 1)
  assert.equal(report.phase.shortName, 'Phase 1')
  assert.equal(report.bottleneckStageId, 1)
  assert.equal(report.current_phase_id, 1)
  assert.equal(report.primary_bottleneck.id, 1)
  assert.equal(report.career_journey.current_phase_id, 1)
  assert.equal(report.funnel_stages.biggest_leak_stage, 'resume_ats_screening')
  console.log('✔ normalizeAtlasShapes: All phase IDs strictly locked to 1 (Phase 1)')
}

console.log('--- ALL HASWANTH PHASE 1 ASSERTIONS PASSED WITH 100% SUCCESS ---')
