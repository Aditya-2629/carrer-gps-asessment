import assert from 'node:assert'
import fs from 'node:fs'

console.log('=== Simulating End-to-End 11-Step Assessment Flow ===\n')

const stepsFile = fs.readFileSync('src/lib/assessmentSteps.js', 'utf8')
const evalCode = stepsFile
  .replace(/import\s+.*?from\s+['"].*?['"];?/g, '')
  .replace(/export\s+default\s+\{[\s\S]*?\}\s*$/m, '')
  .replace(/export\s+const\s+/g, 'const ')
  .replace(/export\s+function\s+/g, 'function ')
  + `\nreturn { CHAPTERS, EXPERIENCE, RAW_STEPS, STEPS, buildSemanticAssessmentPayload };`

const { CHAPTERS, EXPERIENCE, RAW_STEPS, STEPS, buildSemanticAssessmentPayload } = new Function(evalCode)()

// 1. Validate exactly 11 steps
assert.strictEqual(STEPS.length, 11, `Expected 11 steps, found ${STEPS.length}`)

// 2. Validate setup vs question structure
const setups = STEPS.filter((s) => s.isSetup)
const questions = STEPS.filter((s) => !s.isSetup)
assert.strictEqual(setups.length, 3, `Expected 3 setups, found ${setups.length}`)
assert.strictEqual(questions.length, 8, `Expected 8 questions, found ${questions.length}`)

// 3. Step IDs must be sequential 1..11
STEPS.forEach((step, idx) => {
  const expectedId = idx + 1
  assert.strictEqual(step.id, expectedId, `Step at index ${idx} must have id ${expectedId}, got ${step.id}`)
  if (step.isSetup) {
    assert.strictEqual(step.questionNumber, null, `Setup step ${step.name} should have null questionNumber`)
  } else {
    const qIdx = questions.indexOf(step) + 1
    assert.strictEqual(step.questionNumber, qIdx, `Question ${step.name} must have questionNumber ${qIdx}`)
    assert.strictEqual(step.kicker, `QUESTION ${qIdx} OF 8`)
  }
})

// 4. Last step must be submit step
const lastStep = STEPS[10]
assert.strictEqual(lastStep.id, 11)
assert.strictEqual(lastStep.isSubmitStep, true)
assert.strictEqual(lastStep.name, 'frustration')

// 5. Simulate form data completion across all 11 steps
const formData = {
  resume: { name: 'resume.pdf', size: 1024, type: 'application/pdf' },
  linkedin: 'https://linkedin.com/in/testuser',
  phone: '+1 (555) 123-4567',
  visa: { visa: 'H1B', location: 'Nationwide' },
  targetedMatchPct: '80%–100% (Highly Targeted 🎯)',
  searchMethods: ['Company Career Portals (Direct ATS)', 'Employee Referrals & Warm Introductions'],
  externalHelp: 'No — 100% Solo (Applying & networking on my own) 🚶',
  outreach: { outreach: '6–15', referralsMonth: '1–3' },
  funnel90d: {
    applications90d: 3000,
    recruiterScreens: 3,
    assessments: 2,
    aiInterviews: 1,
    technicalRounds: 0,
    finalRounds: 0,
    offers: 0,
    joiningStatus: 'No Offer Yet',
  },
  alreadyTried: ['Rewrote resume for ATS', 'Optimized LinkedIn profile'],
  frustration: 'I apply to lots of jobs, but almost nobody calls me back',
}

const semanticPayload = buildSemanticAssessmentPayload(formData)
assert.ok(semanticPayload.resume)
assert.ok(semanticPayload.funnel90d)
assert.strictEqual(semanticPayload.funnel90d.rawAnswer.applications90d, 3000)

// 6. Test funnel derivation with 90d numbers
import('../../backend/utils/funnelPhaseEngine.js').then(({ derive90dFunnelFromAnswers }) => {
  const diagnosis = derive90dFunnelFromAnswers({
    ...formData,
    targetRole: 'Data Analyst',
    experienceYears: 4,
  })

  assert.strictEqual(diagnosis.totalApps90d, 3000, `Expected 3000 totalApps90d, got ${diagnosis.totalApps90d}`)
  assert.strictEqual(diagnosis.phaseNumber, 1, `Expected Phase 1 since calls < 36, got ${diagnosis.phaseNumber}`)
  assert.strictEqual(diagnosis.calls90d, 3)

  console.log('✔ All 11 steps verified sequentially from Step 1 to Submit!')
  console.log('✔ 90-day applications (3000) correctly recognized without any 30-day conversion!')
  console.log('✔ Phase diagnosis correctly returned Phase 1 (Calls: 3 < 36)!')
  console.log('\n===============================================================')
  console.log(' ✔ 11-STEP END-TO-END FLOW VERIFICATION 100% PASSED!')
  console.log('===============================================================')
}).catch((err) => {
  console.error(err)
  process.exit(1)
})
