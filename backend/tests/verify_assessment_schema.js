import assert from 'node:assert'
import fs from 'node:fs'

console.log('=== Verifying 8-Question (11-Step) Assessment Schema in src/lib/assessmentSteps.js ===\n')

const stepsFile = fs.readFileSync('src/lib/assessmentSteps.js', 'utf8')

// Eval exported objects from assessmentSteps.js safely
const evalCode = stepsFile
  .replace(/import\s+.*?from\s+['"].*?['"];?/g, '')
  .replace(/export\s+default\s+\{[\s\S]*?\}\s*$/m, '')
  .replace(/export\s+const\s+/g, 'const ')
  .replace(/export\s+function\s+/g, 'function ')
  + `\nreturn { CHAPTERS, EXPERIENCE, RAW_STEPS, STEPS, SEMANTIC_REGISTRY };`

const { CHAPTERS, EXPERIENCE, RAW_STEPS, STEPS } = new Function(evalCode)()

// 1. Total Steps count
console.log('1. Checking total steps count...')
assert.strictEqual(RAW_STEPS.length, 11, `Must have exactly 11 steps (3 setup + 8 questions), found ${RAW_STEPS.length}`)
assert.strictEqual(STEPS.length, 11, `STEPS length must be 11, found ${STEPS.length}`)
console.log('   ✔ RAW_STEPS.length === 11, STEPS.length === 11')

// 2. DropOffStage and apps30d are completely removed
console.log('2. Checking DropOffStage and apps30d are completely removed...')
const hasDropOff = RAW_STEPS.some((s) => s.name === 'DropOffStage')
assert.strictEqual(hasDropOff, false, 'DropOffStage must not exist in RAW_STEPS')
const hasApps30d = RAW_STEPS.some((s) => s.name === 'apps30d')
assert.strictEqual(hasApps30d, false, 'apps30d must not exist in RAW_STEPS')
assert.strictEqual(Boolean(EXPERIENCE[5]?.title?.includes('30 days')), false, 'apps30d must not exist in EXPERIENCE')
console.log('   ✔ DropOffStage and apps30d are completely removed')

// 3. Question numbering 1..8
console.log('3. Checking question numbering 1..8...')
const questionSteps = RAW_STEPS.filter((s) => !s.isSetup)
assert.strictEqual(questionSteps.length, 8, `Must have exactly 8 questions, found ${questionSteps.length}`)

questionSteps.forEach((q, idx) => {
  const expectedQNum = idx + 1
  const expectedKicker = `QUESTION ${expectedQNum} OF 8`
  assert.strictEqual(q.questionNumber, expectedQNum, `Step ${q.name} questionNumber must be ${expectedQNum}`)
  assert.strictEqual(EXPERIENCE[q.id].kicker, expectedKicker, `Step ${q.name} kicker must be "${expectedKicker}"`)
  console.log(`   ✔ Q${expectedQNum}: ${q.name} (id: ${q.id}) -> ${expectedKicker}`)
})

// 4. Final merged Question 8 (id: 11)
console.log('4. Checking final merged Question 8 (id: 11)...')
const finalStep = RAW_STEPS.find((s) => s.id === 11)
assert.ok(finalStep, 'Step with id 11 must exist')
assert.strictEqual(finalStep.isSubmitStep, true, 'Final step must have isSubmitStep: true')
assert.strictEqual(finalStep.type, 'frustration-custom', 'Final step type must be frustration-custom')
assert.strictEqual(EXPERIENCE[11].title, 'What is your biggest problem in your job search right now?')
assert.strictEqual(EXPERIENCE[11].helper, 'Pick the one that hurts most right now — we already calculate your exact stage from your 90-day numbers.')

const expectedOptions = [
  'I apply to lots of jobs, but almost nobody calls me back',
  "Recruiters call me, but I don't reach technical interviews",
  'I get stuck in coding tests, SQL, or technical rounds',
  'I reach final rounds, but struggle with salary, visa, or behavioral questions',
  "I rely on a consultancy or don't have a clear daily plan",
]

assert.deepStrictEqual(finalStep.options, expectedOptions, 'Final step options must match exact plain-English spec')
expectedOptions.forEach((opt) => {
  assert.ok(finalStep.optionIcons[opt], `Missing icon for option: ${opt}`)
})
console.log('   ✔ Final merged step has exact title, subtitle, and 5 plain-English options with icons.')

// 5. Chapters coverage
console.log('5. Checking CHAPTERS coverage...')
assert.strictEqual(CHAPTERS.length, 5)
assert.deepStrictEqual(CHAPTERS[0].range, [1, 3])
assert.deepStrictEqual(CHAPTERS[1].range, [4, 4])
assert.deepStrictEqual(CHAPTERS[2].range, [5, 8])
assert.deepStrictEqual(CHAPTERS[3].range, [9, 9])
assert.deepStrictEqual(CHAPTERS[4].range, [10, 11])
console.log('   ✔ CHAPTERS coverage spans [1, 3], [4, 4], [5, 8], [9, 9], [10, 11] with zero gaps.')

console.log('\n===============================================================')
console.log(' ✔ ALL 8-QUESTION (11-STEP) SCHEMA VERIFICATION CHECKS PASSED!')
console.log('===============================================================')
