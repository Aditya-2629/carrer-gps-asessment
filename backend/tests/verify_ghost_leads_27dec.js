// Ghost leads tod-phod (27 Dec 2026): completed lead drop-off mein kabhi nahi,
// genuine ghost hamesha andar, exact step label hamesha.
import assert from 'node:assert'
import {
  buildConvertedIndex,
  filterTrueGhosts,
  isConvertedGhost,
  dropOffStepLabel,
  stepOrder,
} from '../services/ghostLeads.js'

let pass = 0
const check = (name, fn) => { fn(); pass++; console.log('✔', name) }

const completedSessions = [
  { visitorId: 'vid_1', abandonedDraft: { email: 'Done@Example.com', linkedin: 'https://www.linkedin.com/in/done/', phone: '+1 555 010 2233' } },
]
const reportUsers = [
  { email: 'report@example.com', linkedinUrl: 'https://linkedin.com/in/reportuser', answers: { phone: '9876543210' } },
]
const index = buildConvertedIndex(completedSessions, reportUsers)

check('email match report user -> converted (case alag bhi)', () => {
  assert.equal(isConvertedGhost({ abandonedDraft: { email: 'REPORT@example.com' } }, index), true)
})
check('linkedin match (www/slash alag) -> converted', () => {
  assert.equal(isConvertedGhost({ abandonedDraft: { linkedin: 'linkedin.com/in/reportuser/' } }, index), true)
})
check('phone match (country code alag) -> converted', () => {
  assert.equal(isConvertedGhost({ abandonedDraft: { phone: '+91 98765 43210' } }, index), true)
})
check('same browser + same email completed session -> converted', () => {
  assert.equal(isConvertedGhost({ visitorId: 'vid_1', abandonedDraft: { email: 'done@example.com' } }, index), true)
})
check('completed flag / convertedElsewhere -> converted', () => {
  assert.equal(isConvertedGhost({ completed: true, abandonedDraft: {} }, index), true)
  assert.equal(isConvertedGhost({ convertedElsewhere: true, abandonedDraft: {} }, index), true)
})
check('genuine ghost (nayi identity) -> andar rehta hai', () => {
  assert.equal(isConvertedGhost({ visitorId: 'vid_new', abandonedDraft: { email: 'new@example.com', phone: '1112223333' } }, index), false)
})
check('same browser par doosra banda (email alag, koi match nahi) -> ghost rehta hai', () => {
  assert.equal(isConvertedGhost({ visitorId: 'vid_1', abandonedDraft: { email: 'other@example.com' } }, index), false)
})
check('khali draft -> crash nahi, ghost', () => {
  assert.equal(isConvertedGhost({}, index), false)
  assert.equal(isConvertedGhost({ abandonedDraft: {} }, index), false)
})
check('filterTrueGhosts sirf genuine rakhta hai', () => {
  const rows = filterTrueGhosts([
    { sessionId: 'a', abandonedDraft: { email: 'report@example.com' } },
    { sessionId: 'b', abandonedDraft: { email: 'fresh@example.com' } },
  ], index)
  assert.deepEqual(rows.map((r) => r.sessionId), ['b'])
})

check('step label exact: step 1, 9, 11, email, otp, loading', () => {
  assert.equal(dropOffStepLabel({ currentStep: '1' }), 'Step 1/11 — Upload your resume')
  assert.equal(dropOffStepLabel({ currentStep: '9' }), 'Step 9/11 — Your last 90 days, in numbers')
  assert.equal(dropOffStepLabel({ currentStep: '11' }), 'Step 11/11 — Your biggest problem right now')
  assert.equal(dropOffStepLabel({ currentStep: 'email' }), 'Email gate (after Step 11/11)')
  assert.equal(dropOffStepLabel({ currentStep: 'otp' }), 'OTP verification (after Step 11/11)')
  assert.equal(dropOffStepLabel({ currentPhase: 'loading' }), 'Report generating (after OTP)')
})
check('stored label use hota hai, step number ke saath', () => {
  assert.equal(
    dropOffStepLabel({ currentStep: '5', currentStepLabel: 'Think of the jobs you applied to' }),
    'Step 5/11 — Think of the jobs you applied to'
  )
})
check('unknown step par saaf fallback, crash nahi', () => {
  assert.equal(dropOffStepLabel({}), 'Unknown step')
  assert.equal(dropOffStepLabel({ currentPhase: 'assessment' }), 'Assessment (step not recorded)')
})
check('stepOrder monotonic: landing < step < email < otp < loading < report', () => {
  assert.ok(stepOrder('landing', 'landing') < stepOrder('1', 'assessment'))
  assert.ok(stepOrder('11', 'assessment') < stepOrder('email', 'gate'))
  assert.ok(stepOrder('email', 'gate') < stepOrder('otp', 'gate'))
  assert.ok(stepOrder('otp', 'gate') < stepOrder('loading', 'loading'))
  assert.ok(stepOrder('loading', 'loading') < stepOrder('report', 'report'))
  // Gate heartbeat landing ping order 0 hai — existing otp (13) se peeche, guard rokega.
  assert.ok(stepOrder('landing', 'landing') < stepOrder('otp', 'gate'))
})

console.log(`\nGhost leads tod-phod: ${pass}/${pass} pass`)
