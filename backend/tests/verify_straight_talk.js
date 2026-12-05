import assert from 'node:assert/strict'
import { buildStraightTalkVerdict } from '../utils/straightTalkVerdict.js'

const FORBIDDEN_CUTOFFS = /\b(35|36|13|16|4|5)\b/

// 1. Sahil-style case: 6000 apps, 20 missing skills, 20 skills-only, 0 referrals, 0 outreach
{
  const missing20 = Array.from({ length: 20 }, (_, i) => `Skill_${i + 1}`)
  const skillsOnly20 = Array.from({ length: 20 }, (_, i) => `Unproven_${i + 1}`)

  const res = buildStraightTalkVerdict({
    answers: {
      targetRole: 'Data Analyst',
      easyApplyPct: 80,
      targetedMatchPct: 'Low (<25%)',
      outreachPerWeek: 0,
      referralsPerMonth: 0,
      funnel90d: {
        applications90d: 6000,
        recruiterScreens90d: 3,
        assessments90d: 0,
        technicalRounds90d: 0,
        finalRounds90d: 0,
        offers90d: 0,
      },
    },
    funnelDiagnosis: { phase: 'Phase 1', phaseId: 1 },
    resumeJson: {
      experiences: [{ role: 'Provider Billing Coordinator', company: 'HealthCorp' }],
    },
    keywordAlignment: {
      marketMatchPct: 15,
      missingMarketSkillsRanked: missing20,
      skillsOnlyUnverified: skillsOnly20,
    },
    linkedinAudit: { score: 85 },
    discrepancies: [],
  })

  assert.equal(res.length, 3, 'Should return top 3 signals')
  const ids = res.map((r) => r.id)
  assert.ok(ids.includes('domain_mismatch'), `Expected domain_mismatch in ${ids}`)
  assert.ok(ids.includes('mass_apply_trap'), `Expected mass_apply_trap in ${ids}`)
  assert.ok(ids.includes('skills_only_mirage'), `Expected skills_only_mirage in ${ids}`)
  assert.ok(res.find((r) => r.id === 'domain_mismatch').proofPill.includes('20'), 'Should include 20 missing core skills')
  assert.ok(res.find((r) => r.id === 'mass_apply_trap').proofPill.includes('67 apps/day'), 'Should include ~67 apps/day')
  assert.ok(res.find((r) => r.id === 'skills_only_mirage').proofPill.includes('20 skills unproven'), 'Should include 20 skills unproven')

  // Also verify zero_direct_pull fires when it isn't crowded out by 3 higher-severity signals
  const resZeroPull = buildStraightTalkVerdict({
    answers: {
      targetRole: 'Data Analyst',
      outreachPerWeek: 0,
      referralsPerMonth: 0,
      funnel90d: { applications90d: 450, recruiterScreens90d: 2 },
    },
    funnelDiagnosis: { phase: 'Phase 1', phaseId: 1 },
    resumeJson: { experiences: [{ role: 'Data Analyst' }] },
    keywordAlignment: { marketMatchPct: 80, missingMarketSkillsRanked: [], skillsOnlyUnverified: [] },
    linkedinAudit: { score: 85 },
  })
  assert.ok(resZeroPull.some((r) => r.id === 'zero_direct_pull'), 'Expected zero_direct_pull to fire')
  console.log('✓ Case 1 (Sahil-style + zero_direct_pull) passed')
}

// 2. Screening-drop case: 40 screens, 4 tech (Phase 2)
{
  const res = buildStraightTalkVerdict({
    answers: {
      targetRole: 'Software Engineer',
      funnel90d: {
        applications90d: 500,
        recruiterScreens90d: 40,
        assessments90d: 0,
        technicalRounds90d: 4,
        finalRounds90d: 0,
        offers90d: 0,
      },
    },
    funnelDiagnosis: { phase: 'Phase 2', phaseId: 2 },
    resumeJson: { experiences: [{ role: 'Software Engineer' }] },
    keywordAlignment: { marketMatchPct: 80, missingMarketSkillsRanked: [], skillsOnlyUnverified: [] },
    linkedinAudit: { score: 85 },
  })

  const screenDrop = res.find((r) => r.id === 'screening_call_drop')
  assert.ok(screenDrop, 'Expected screening_call_drop to fire')
  assert.equal(screenDrop.severity, 'critical')
  assert.ok(!FORBIDDEN_CUTOFFS.test(screenDrop.explanation), `Explanation leaked cutoff number: ${screenDrop.explanation}`)
  assert.ok(!FORBIDDEN_CUTOFFS.test(screenDrop.nextAction), `nextAction leaked cutoff number: ${screenDrop.nextAction}`)
  console.log('✓ Case 2 (Screening-drop Phase 2) passed')
}

// 3. Final-round case: 6 finals, 0 offers (Phase 4)
{
  const res = buildStraightTalkVerdict({
    answers: {
      targetRole: 'Backend Engineer',
      funnel90d: {
        applications90d: 300,
        recruiterScreens90d: 25,
        assessments90d: 5,
        technicalRounds90d: 14,
        finalRounds90d: 6,
        offers90d: 0,
      },
    },
    funnelDiagnosis: { phase: 'Phase 4', phaseId: 4 },
    resumeJson: { experiences: [{ role: 'Backend Engineer' }] },
    keywordAlignment: { marketMatchPct: 85, missingMarketSkillsRanked: [], skillsOnlyUnverified: [] },
    linkedinAudit: { score: 88 },
  })

  const finalLeak = res.find((r) => r.id === 'final_offer_leak')
  assert.ok(finalLeak, 'Expected final_offer_leak to fire')
  assert.equal(finalLeak.severity, 'critical')
  assert.ok(finalLeak.proofPill.includes('6 finals'), 'Should show 6 finals in proof pill')
  assert.ok(!FORBIDDEN_CUTOFFS.test(finalLeak.explanation), `Explanation leaked cutoff number: ${finalLeak.explanation}`)
  console.log('✓ Case 3 (Final-round Phase 4) passed')
}

console.log('ALL STRAIGHT-TALK VERDICT TESTS PASSED')
