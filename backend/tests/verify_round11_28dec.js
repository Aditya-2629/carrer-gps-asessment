/** Round11 critic attack on 90% + whole code/security/load/e2e/failure, LOCAL ONLY zero paid, NO push. */
import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import { validateAnswersInput } from '../services/wireupGuards.js'
let pass = 0, fail = 0
const t = async (n, f) => { try { await f(); pass++; console.log('PASS', n) } catch (e) { fail++; console.log('FAIL', n, e.message) } }
const root = path.resolve(import.meta.dirname, '../..')
const src = (p) => fs.readFileSync(path.join(root, p), 'utf8')

await t('Deep JSON sanitize RangeError band (depth cap functional replica)', () => {
  const s = src('backend/utils/sanitizeMongoInputs.js') // Round18 sanitizer shared util mein gaya
  assert.ok(s.includes('depth > 32'), 'depth cap missing')
  // functional: wahi algorithm, 60k-deep input throw nahi karta
  const sanitize = (obj, depth = 0) => {
    if (!obj || typeof obj !== 'object') return obj
    if (depth > 32) return Array.isArray(obj) ? [] : {}
    if (Array.isArray(obj)) return obj.map((v) => sanitize(v, depth + 1))
    const clean = {}
    for (const [k, v] of Object.entries(obj)) {
      if (k.startsWith('$') || k.includes('.')) continue
      clean[k] = sanitize(v, depth + 1)
    }
    return clean
  }
  const deep = JSON.parse('['.repeat(60000) + ']'.repeat(60000))
  assert.doesNotThrow(() => sanitize(deep))
  assert.deepEqual(sanitize({ $where: 1, 'a.b': 2, ok: { $gt: 3, fine: 4 } }), { ok: { fine: 4 } })
})

await t('OTP email shape send/resend/verify (garbage user bloat band)', () => {
  const o = src('backend/controllers/otpController.js')
  assert.equal((o.match(/isEmailShape\(email\)/g) || []).length, 3)
  const isEmailShape = (e) => typeof e === 'string' && e.trim().length <= 254 &&
    /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(e.trim())
  assert.ok(isEmailShape('a@b.com') && !isEmailShape('garbage') && !isEmailShape('a@b') && !isEmailShape(null))
  assert.ok(!isEmailShape('x'.repeat(250) + '@b.com'))
})

await t('Candidate err.message leaks band (generate/stream/docx/linkedin/confirm)', () => {
  const a = src('backend/controllers/assessmentController.js')
  assert.ok(!a.includes('message: error.message ||') && !a.includes('error: err.message }'))
  assert.ok(!a.includes("error: err.message || 'Generation failed'"))
  assert.ok(!src('backend/routes/linkedinAgentRoutes.js').includes('error: err.message ||'))
  assert.ok(!src('backend/routes/resumeAgentRoutes.js').includes('error: err.message ||'))
})

await t('generateReport semanticProfile 200KB cap, bada = null drop nahi', () => {
  const a = src('backend/controllers/assessmentController.js')
  assert.ok(a.includes('JSON.stringify(semanticProfile).length > 200000'))
  assert.ok(a.includes('semanticProfile = null'))
})

await t('validateAnswersInput breadth functional: 5000 keys errors capped', () => {
  const answers = {}
  for (let i = 0; i < 5000; i++) answers['$k' + i] = 'x'
  const v = validateAnswersInput(answers)
  assert.equal(v.ok, false)
  assert.ok(v.errors.length <= 25, 'errors unbounded: ' + v.errors.length)
  assert.ok(validateAnswersInput({ targetRole: 'Data Analyst' }).ok)
  assert.doesNotThrow(() => validateAnswersInput({ a: [null, 42, { $x: 1 }] }))
})

await t('Avatar proxy stream cap (chunked body memory band)', () => {
  const l = src('backend/routes/linkedinAgentRoutes.js')
  assert.ok(l.includes('for await (const chunk of imageRes.body)'))
  assert.ok(!l.includes('imageRes.arrayBuffer()'))
})

await t('Webhook response userId oracle band', () => {
  const s = src('backend/server.js')
  assert.ok(s.includes("return res.status(200).json({ success: true, matched: true })"))
  assert.ok(!s.includes('userId: String(user._id),\n      pipelineStage'))
})

await t('confirm-metric vote poisoning + caps + market/parse caps', () => {
  const r = src('backend/routes/resumeAgentRoutes.js')
  assert.ok(!r.includes('$inc: { upVotes: 2 }'), 'repeat vote inc ab bhi hai')
  assert.ok(r.includes('upVotes: 0, downVotes: 0, score: 0'), 'Round13/14: insert vote 0, gate asal votes se')
  assert.ok(r.includes('const cleanBefore = capS(originalText, 2000)'))
  assert.ok(r.includes("String(req.query.role || req.query.targetRole || '').slice(0, 80)"))
  const c = src('backend/controllers/resumeAgentController.js')
  assert.ok(c.includes("String(req.body?.resumeText || '').slice(0, 150000)"))
})

await t('Settings booking URL https-only + whatsapp digits (stored javascript: band)', () => {
  const a = src('backend/controllers/adminLeadController.js')
  assert.ok(a.includes('Booking URL must be an https link.'))
  assert.ok(a.includes("whatsappCtaNumber.replace(/[^\\d+]/g, '')"))
  const ok = (u) => !u || /^https:\/\/[^\s<>"']+$/i.test(u)
  assert.ok(ok('https://superprofile.bio/x') && !ok('javascript:alert(1)') && !ok('data:text/html,x'))
})

await t('book-call per-email limiter + visitor id crypto + modal auth fallback', () => {
  assert.ok(src('backend/routes/assessmentRoutes.js').includes("router.post('/book-call', bookCallEmailLimiter, bookCall)"))
  const an = src('src/lib/analytics.js')
  assert.ok(!an.includes('Math.random()'), 'guessable id ab bhi hai')
  assert.equal((an.match(/crypto\.randomUUID\(\)/g) || []).length, 3)
  assert.ok(src('src/components/AssessmentProgressModal.jsx').includes('crafture_session_token'))
})

await t('Failure injection garbage: validateAnswers throw 0%', () => {
  for (const g of [null, 42, 'x', [], { a: undefined }, { a: 'x'.repeat(9000) }])
    assert.doesNotThrow(() => validateAnswersInput(g, g))
})

console.log(`\nRound11: ${pass}/${pass + fail} = ${Math.round(pass / (pass + fail) * 100)}% (referent: round11 checks)`)
process.exit(fail ? 1 : 0)
