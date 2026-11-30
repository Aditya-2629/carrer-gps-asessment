import assert from 'node:assert'
import fs from 'node:fs'

console.log('=== Verifying 9-Question (12-Step) Assessment Schema in src/lib/assessmentSteps.js ===\n')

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
assert.strictEqual(RAW_STEPS.length, 12, `Must have exactly 12 steps (3 setup + 9 questions), found ${RAW_STEPS.length}`)
assert.strictEqual(STEPS.length, 12, `STEPS length must be 12, found ${STEPS.length}`)
console.log('   ✔ RAW_STEPS.length === 12, STEPS.length === 12')

// 2. DropOffStage is completely removed
console.log('2. Checking DropOffStage is completely removed...')
const hasDropOff = RAW_STEPS.some((s) => s.name === 'DropOffStage')
assert.strictEqual(hasDropOff, false, 'DropOffStage must not exist in RAW_STEPS')
assert.strictEqual(Boolean(EXPERIENCE[11]?.title?.includes('get stuck')), false, 'EXPERIENCE[11] must not be DropOffStage')
console.log('   ✔ DropOffStage is completely removed')

// 3. Question numbering 1..9
console.log('3. Checking question numbering 1..9...')
const questionSteps = RAW_STEPS.filter((s) => !s.isSetup)
assert.strictEqual(questionSteps.length, 9, `Must have exactly 9 questions, found ${questionSteps.length}`)

questionSteps.forEach((q, idx) => {
  const expectedQNum = idx + 1
  const expectedKicker = `QUESTION ${expectedQNum} OF 9`
  assert.strictEqual(q.questionNumber, expectedQNum, `Step ${q.name} questionNumber must be ${expectedQNum}`)
  assert.strictEqual(EXPERIENCE[q.id].kicker, expectedKicker, `Step ${q.name} kicker must be "${expectedKicker}"`)
  console.log(`   ✔ Q${expectedQNum}: ${q.name} (id: ${q.id}) -> ${expectedKicker}`)
})

// 4. Final merged Question 9 (id: 12)
console.log('4. Checking final merged Question 9 (id: 12)...')
const finalStep = RAW_STEPS.find((s) => s.id === 12)
assert.ok(finalStep, 'Step with id 12 must exist')
assert.strictEqual(finalStep.isSubmitStep, true, 'Final step must have isSubmitStep: true')
assert.strictEqual(finalStep.type, 'frustration-custom', 'Final step type must be frustration-custom')
assert.strictEqual(EXPERIENCE[12].title, 'What is your biggest problem in your job search right now?')
assert.strictEqual(EXPERIENCE[12].helper, 'Pick the one that hurts most right now — we already calculate your exact stage from your 90-day numbers.')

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
assert.deepStrictEqual(CHAPTERS[2].range, [5, 9])
assert.deepStrictEqual(CHAPTERS[3].range, [10, 10])
assert.deepStrictEqual(CHAPTERS[4].range, [11, 12])
console.log('   ✔ CHAPTERS coverage spans [1, 3], [4, 4], [5, 9], [10, 10], [11, 12] with zero gaps.')

console.log('\n===============================================================')
console.log(' ✔ ALL 9-QUESTION SCHEMA VERIFICATION CHECKS PASSED (100%)!')
console.log('===============================================================')
