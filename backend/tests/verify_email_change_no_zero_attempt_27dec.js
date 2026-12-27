// Tod-phod: email change before verification must not create a second
// zero-score attempt record (27 Dec 2026, Aditya live test: wrong email
// dar@crafture.me corrected to crafture.space showed as a 0/100 attempt).
// Zero paid calls, no DB: exercises the pure stub guard + a fake store
// running the same branch sendOtp runs, plus source checks that the
// wiring (frontend previousEmail, admin exclusion) is present.
import assert from 'node:assert'
import { readFileSync } from 'node:fs'
import { normalizeEmail, isRenamableOtpStub, OTP_STUB_EXCLUSION } from '../utils/otpStub.js'

let pass = 0
const check = (name, fn) => { fn(); pass++; console.log(`PASS ${name}`) }

// Fake store + the exact sendOtp branch: existing new-email user wins;
// else rename a renamable previous stub; else create.
function sendOtpBranch(store, email, previousEmail) {
  const normalizedEmail = normalizeEmail(email)
  const normalizedPreviousEmail = normalizeEmail(previousEmail)
  let user = store.find((u) => u.email === normalizedEmail) || null
  if (!user && normalizedPreviousEmail && normalizedPreviousEmail !== normalizedEmail) {
    const previousUser = store.find((u) => u.email === normalizedPreviousEmail) || null
    if (isRenamableOtpStub(previousUser)) {
      previousUser.email = normalizedEmail
      user = previousUser
    }
  }
  if (!user) {
    user = { email: normalizedEmail, isVerified: false, aiReport: null, resumeJson: null, answers: {} }
    store.push(user)
  }
  user.otp = '123456'
  return user
}

check('wrong email then corrected email = one record, renamed', () => {
  const store = []
  sendOtpBranch(store, 'dar@crafture.me', '')
  const user = sendOtpBranch(store, 'dar@crafture.space', 'dar@crafture.me')
  assert.equal(store.length, 1)
  assert.equal(store[0].email, 'dar@crafture.space')
  assert.equal(user.otp, '123456')
})

check('second correction renames again, still one record', () => {
  const store = []
  sendOtpBranch(store, 'a@x.me', '')
  sendOtpBranch(store, 'b@x.me', 'a@x.me')
  sendOtpBranch(store, 'c@x.me', 'b@x.me')
  assert.equal(store.length, 1)
  assert.equal(store[0].email, 'c@x.me')
})

check('case/space differences still rename', () => {
  const store = [{ email: 'dar@crafture.me', isVerified: false, aiReport: null, resumeJson: null, answers: {} }]
  sendOtpBranch(store, ' Dar@Crafture.Space ', 'DAR@crafture.me')
  assert.equal(store.length, 1)
  assert.equal(store[0].email, 'dar@crafture.space')
})

check('verified previous record is never renamed', () => {
  const store = [{ email: 'real@x.me', isVerified: true, aiReport: { score: 55 }, resumeJson: null, answers: {} }]
  sendOtpBranch(store, 'new@x.me', 'real@x.me')
  assert.equal(store.length, 2)
  assert.equal(store[0].email, 'real@x.me')
})

check('record with report/resume/answers/spend is never renamed', () => {
  for (const extra of [
    { aiReport: { score: 40 } },
    { resumeJson: { name: 'X' } },
    { answers: { targetRole: 'Data Analyst' } },
    { linkedinData: { headline: 'X' } },
    { totalCostUsd: 0.01 },
    { reportUnlocked: true },
    { callBooked: true },
  ]) {
    const stub = { email: 'old@x.me', isVerified: false, aiReport: null, resumeJson: null, answers: {}, ...extra }
    assert.equal(isRenamableOtpStub(stub), false, JSON.stringify(extra))
  }
})

check('existing account under new email is untouched, no merge', () => {
  const store = [
    { email: 'wrong@x.me', isVerified: false, aiReport: null, resumeJson: null, answers: {} },
    { email: 'right@x.me', isVerified: true, aiReport: { score: 61 }, resumeJson: null, answers: {} },
  ]
  const user = sendOtpBranch(store, 'right@x.me', 'wrong@x.me')
  assert.equal(store.length, 2)
  assert.equal(store[0].email, 'wrong@x.me')
  assert.equal(user.aiReport.score, 61)
})

check('same email resend does not rename or duplicate', () => {
  const store = []
  sendOtpBranch(store, 'a@x.me', '')
  sendOtpBranch(store, 'a@x.me', 'a@x.me')
  assert.equal(store.length, 1)
})

check('no previousEmail = old behaviour (create)', () => {
  const store = []
  sendOtpBranch(store, 'fresh@x.me', undefined)
  assert.equal(store.length, 1)
})

check('admin exclusion matches stub shape only', () => {
  const cond = OTP_STUB_EXCLUSION.$nor[0]
  assert.deepEqual(cond, { isVerified: { $ne: true }, aiReport: null, resumeJson: null })
})

// Wiring source checks (the branch above is only useful if called).
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
check('otpController wires previousEmail rename', () => {
  const src = read('../controllers/otpController.js')
  assert.match(src, /previousEmail/)
  assert.match(src, /isRenamableOtpStub\(previousUser\)/)
  assert.match(src, /previousUser\.email = normalizedEmail/)
})
check('admin leads + stats exclude OTP stubs', () => {
  const src = read('../controllers/adminLeadController.js')
  assert.equal((src.match(/OTP_STUB_EXCLUSION/g) || []).length, 3) // import + list + stats
})
check('frontend sends previousEmail', () => {
  assert.match(read('../../src/components/gate/EmailStep.jsx'), /previousEmail/)
  assert.match(read('../../src/lib/api.js'), /previousEmail/)
})

console.log(`\n${pass} pass, 0 fail`)
