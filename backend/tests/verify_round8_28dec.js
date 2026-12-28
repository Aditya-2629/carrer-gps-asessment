/** Round8 critic attack on 87% + rate-limit/load, LOCAL ONLY zero paid, NO push. */
import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { hashOtp, otpMatches, otpVerifyGate, recordOtpVerifyFail, clearOtpVerifyFails, _resetOtpVerifyForTest } from '../utils/otpHash.js'
import { ReportJobQueue } from '../utils/reportJobQueue.js'
import { gzipJson } from '../utils/gzipJson.js'
import { createAccessCodeService } from '../services/accessCodeService.js'
let pass = 0, fail = 0
const t = async (n, f) => { try { await f(); pass++; console.log('PASS', n) } catch (e) { fail++; console.log('FAIL', n, e.message) } }
const root = path.resolve(import.meta.dirname, '../..')
const src = (p) => fs.readFileSync(path.join(root, p), 'utf8')

await t('sanitizer mount AFTER json parser (body $operator strip hoga)', () => {
  const s = src('backend/server.js')
  const parserAt = s.indexOf("express.json({ limit: '2mb' })")
  const sanitizeAt = s.indexOf('req.body = sanitizeMongoInputs')
  assert.ok(parserAt > 0 && sanitizeAt > parserAt, `parser=${parserAt} sanitize=${sanitizeAt}`)
  assert.ok(src('backend/utils/sanitizeMongoInputs.js').includes("'__proto__'"), 'proto key strip missing') // Round18 shared util
})

await t('admin fail-closed: NODE_ENV unset par default password/secret band', async () => {
  const saved = { ...process.env }
  delete process.env.NODE_ENV; delete process.env.ADMIN_EMAIL; delete process.env.ADMIN_PASSWORD; delete process.env.ADMIN_SESSION_SECRET
  try {
    const { adminLogin, verifyAdminToken } = await import('../utils/adminAuth.js?round8=' + Date.now())
    assert.equal(adminLogin('inspiracustomer@gmail.com', 'crafture-admin-2026'), null)
    assert.equal(verifyAdminToken('e30.forged').valid, false)
  } finally { Object.assign(process.env, saved) }
})

await t('OTP hash: stored plaintext nahi, sahi code match, galat nahi, legacy ek baar', () => {
  const h = hashOtp('A@B.com', '123456')
  assert.ok(h.startsWith('hmac256:') && !h.includes('123456'))
  assert.ok(otpMatches('a@b.com', '123456', h))
  assert.ok(!otpMatches('a@b.com', '123457', h))
  assert.ok(!otpMatches('other@b.com', '123456', h), 'email-bound nahi hai')
  assert.ok(otpMatches('a@b.com', '123456', '123456'), 'legacy in-flight code')
  assert.ok(!otpMatches('a@b.com', { $ne: null }, h))
})

await t('OTP per-email verify cap: 8 galat ke baad gate band + countdown, reset sahi par', () => {
  _resetOtpVerifyForTest()
  for (let i = 0; i < 8; i++) recordOtpVerifyFail('victim@b.com')
  const gate = otpVerifyGate('victim@b.com')
  assert.equal(gate.allowed, false)
  assert.ok(gate.retryAfterSeconds > 0 && gate.retryAfterSeconds <= 600)
  assert.equal(otpVerifyGate('other@b.com').allowed, true, 'doosra candidate band nahi')
  clearOtpVerifyFails('victim@b.com')
  assert.equal(otpVerifyGate('victim@b.com').allowed, true)
})

await t('coupon 429 retryAfterSeconds + honest message', async () => {
  const store = {
    isValidId: () => true,
    findUserById: async () => ({ _id: 'u1', email: 'a@b.com', isVerified: true, reportUnlocked: false, aiReport: { x: 1 }, save: async () => {} }),
    findOneAndUpdate: async () => null,
    findOne: async () => null,
  }
  const svc = createAccessCodeService(store)
  let last
  for (let i = 0; i < 6; i++) last = await svc.redeem({ userId: 'u1', code: 'ABC234', ip: '1.2.3.4' })
  assert.equal(last.status, 429)
  assert.ok(last.body.retryAfterSeconds > 0, JSON.stringify(last.body))
})

await t('queue honest ETA: position 100 = ~37min estimate, 0 = 0, FIFO 100 done', async () => {
  const q = new ReportJobQueue({ concurrency: 4, maxWaiting: 100, estJobSeconds: 90 })
  assert.equal(q.estimatedWaitSeconds(0), 0)
  assert.equal(q.estimatedWaitSeconds(100), 25 * 90)
  let done = 0
  const runs = []
  for (let i = 0; i < 100; i++) {
    const r = q.enqueue(`j${i}`, async () => { await new Promise((res) => setTimeout(res, 2)); done++ })
    assert.ok(r.accepted, `job ${i} rejected`)
    if (i === 99) assert.ok(r.estimatedWaitSeconds > 1800, `eta=${r.estimatedWaitSeconds}`)
  }
  await new Promise((res) => setTimeout(res, 300))
  assert.equal(done, 100)
  // queue full honest reject
  const q2 = new ReportJobQueue({ concurrency: 1, maxWaiting: 2, estJobSeconds: 90 })
  q2.enqueue('a', () => new Promise((r) => setTimeout(r, 50)))
  q2.enqueue('b', async () => {}); q2.enqueue('c', async () => {})
  const full = q2.enqueue('d', async () => {})
  assert.equal(full.accepted, false)
  assert.ok(full.retryAfterSeconds >= 90)
})

await t('gzip async: badi body gzip hoti hai, event loop block nahi (sync nahi)', async () => {
  assert.ok(!src('backend/utils/gzipJson.js').includes('zlib.gzipSync'), 'gzipSync ab bhi hai')
  const body = { data: 'x'.repeat(50000), rows: Array.from({ length: 500 }, (_, i) => ({ i, v: 'candidate report section' })) }
  const out = await new Promise((resolve) => {
    const headers = {}
    const res = {
      headersSent: false, writableEnded: false,
      getHeader: (k) => headers[k], setHeader: (k, v) => { headers[k] = v }, removeHeader: () => {},
      json: (b) => resolve({ plain: b, headers }),
      end: (buf) => resolve({ buf, headers }),
    }
    gzipJson({ headers: { 'accept-encoding': 'gzip' } }, res, () => {})
    res.json(body)
  })
  assert.equal(out.headers['Content-Encoding'], 'gzip')
  assert.deepEqual(JSON.parse(zlib.gunzipSync(out.buf).toString()), body)
})

await t('poll light: semanticProfile har poll load nahi, events cap 60, ETA payload', () => {
  const s = src('backend/routes/reportJobRoutes.js')
  assert.ok(s.includes("select('status events aiReport error userId leaseExpiresAt')"), 'light select missing')
  assert.ok(s.includes('job.events.slice(-60)'))
  assert.ok(s.includes('estimatedWaitSeconds: reportJobQueue.estimatedWaitSeconds(queuePosition)'))
  assert.ok(s.includes("code: 'RATE_LIMITED', retryAfterSeconds"), '5/hour honest 429 missing')
})

await t('public report/PDF limiter + no-store; avatar redirect/size/type guard', () => {
  const s = src('backend/server.js')
  assert.ok(s.includes("app.use('/api/report/:id/pdf', publicPdfLimiter)"))
  assert.ok(s.includes("app.use('/api/report/:id', publicReportLimiter)"))
  const c = src('backend/controllers/assessmentController.js')
  assert.ok((c.match(/private, no-store/g) || []).length >= 2)
  const li = src('backend/routes/linkedinAgentRoutes.js')
  assert.ok(li.includes("redirect: 'error'"))
  assert.ok(li.includes('2 * 1024 * 1024'))
  assert.ok(li.includes("'image/jpeg'"))
})

await t('feedback auth guard (widget public), OTP type guards', () => {
  const f = src('backend/routes/feedbackRoutes.js')
  assert.ok(f.includes("router.post('/', userSessionGuard,"))
  assert.ok(f.includes("router.post('/widget', async"))
  const o = src('backend/controllers/otpController.js')
  assert.ok(o.includes('isEmailShape(email)') && o.includes("typeof e === 'string'")) // Round11: type guard helper mein, shape bhi
  assert.ok(o.includes('hashOtp(normalizedEmail, otp)'))
  assert.ok(!o.includes('user.otp !== otp'))
})

await t('frontend honest waiting: queueWaitText + QUEUE_FULL auto-retry + poll 4s', () => {
  const r = src('src/lib/reportJobRecovery.js')
  assert.ok(r.includes('queueWaitText'))
  const loader = src('src/components/loading/AnalysisLoader.jsx')
  assert.ok(loader.includes("err?.code === 'QUEUE_FULL'"))
  assert.ok(loader.includes('setInterval(pollOnce, 4000)'))
  assert.ok(loader.includes('queueWaitText(job.queuePosition'))
})

await t('failure injection: hash/queue/gzip garbage par throw nahi', async () => {
  assert.equal(otpMatches(null, null, null), false)
  assert.ok(hashOtp(null, null).startsWith('hmac256:'))
  const q = new ReportJobQueue({ concurrency: 2, maxWaiting: 5 })
  assert.equal(q.estimatedWaitSeconds(undefined), 0)
  assert.equal(q.estimatedWaitSeconds(-3), 0)
  const circular = {}; circular.self = circular
  await new Promise((resolve) => {
    const res = { headersSent: false, writableEnded: false, getHeader: () => null, setHeader: () => {}, removeHeader: () => {}, json: () => resolve(), end: () => resolve() }
    gzipJson({ headers: { 'accept-encoding': 'gzip' } }, res, () => {})
    res.json(circular) // stringify throw -> originalJson fallback
  })
})

console.log(`\nRound8: ${pass}/${pass + fail} = ${Math.round((pass / (pass + fail)) * 100)}% (referent: ${pass + fail} checks)`)
process.exit(fail ? 1 : 0)
