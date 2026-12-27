/**
 * Coupon 401 loop tod-phod (27 Dec 2026) — zero paid API, zero DB.
 * Run: node backend/tests/verify_coupon_otp_401_fix_27dec.js
 *
 * Production bug: candidate OTP-verified, coupon apply -> 401 -> OTP panel
 * -> verify -> redeem 401 again ("verify once more" loop). Root cause:
 * USER_SESSION_SECRET unset => user tokens signed with ADMIN_SESSION_SECRET;
 * verifyAdminToken had no role check and userSessionGuard checked admin
 * first, so a verified candidate was classified admin (isAdmin set, userId
 * never set) and redeem — the one route trusting only req.userId — 401'd.
 * Same hole let a candidate token pass adminGuard. Separately, send/resend
 * OTP wiped isVerified + aiReport + report jobs, destroying the report a
 * coupon re-verification was trying to unlock.
 */
process.env.NODE_ENV = 'production'
process.env.ADMIN_SESSION_SECRET = 'test-admin-secret'
process.env.ADMIN_EMAIL = 'admin@example.com'
process.env.ADMIN_PASSWORD = 'test-pass'
delete process.env.USER_SESSION_SECRET

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')
let pass = 0, fail = 0
const failures = []
async function check(name, fn) {
  try { await fn(); pass++; console.log(`  PASS ${name}`) }
  catch (e) { fail++; failures.push(`${name}: ${e.message}`); console.log(`  FAIL ${name} — ${e.message}`) }
}
const assert = (cond, msg) => { if (!cond) throw new Error(msg) }

const { generateUserToken, verifyUserToken, userSessionGuard } = await import('../utils/userAuth.js')
const { verifyAdminToken, adminLogin, adminGuard } = await import('../utils/adminAuth.js')
const { createAccessCodeService } = await import('../services/accessCodeService.js')

const USER_ID = '507f1f77bcf86cd799439011'
const OTHER_ID = '507f1f77bcf86cd799439012'

function mockGuard(guard, req) {
  return new Promise((resolve) => {
    const res = {
      statusCode: null, body: null,
      status(c) { this.statusCode = c; return this },
      json(b) { this.body = b; resolve({ req, res: this, nextCalled: false }); return this },
    }
    guard(req, res, () => resolve({ req, res, nextCalled: true }))
  })
}
const bearer = (token, body = {}) => ({ headers: { authorization: `Bearer ${token}` }, params: {}, body, query: {} })

// In-memory coupon store: one active code, atomic-ish single-use.
function makeStore(userOverrides = {}) {
  const code = { _id: 'code1', code: 'ABC123', status: 'active', batchLabel: 'General Trial', expiresAt: null }
  const user = {
    _id: USER_ID, email: 'cand@example.com', isVerified: true, reportUnlocked: false,
    aiReport: { score: 85 }, save: async function () { this.saved = true },
    ...userOverrides,
  }
  return {
    code, user,
    isValidId: (id) => /^[a-f0-9]{24}$/i.test(String(id || '')),
    findUserById: async (id) => (String(id) === String(user._id) ? user : null),
    findOneAndUpdate: async (q, u) => {
      if (code.code === q.code && code.status === 'active') { Object.assign(code, u.$set); return { ...code } }
      return null
    },
    findOne: async (q) => (code.code === q.code ? { ...code } : null),
    updateOne: async (q, u) => { Object.assign(code, u.$set) },
  }
}

await check('shared secret (USER_SESSION_SECRET unset): user token is NOT an admin token', () => {
  const token = generateUserToken(USER_ID)
  assert(verifyUserToken(token).valid, 'user token must verify as user')
  assert(verifyUserToken(token).userId === USER_ID, 'userId round-trip')
  assert(!verifyAdminToken(token).valid, 'user token must NOT verify as admin')
})

await check('shared secret: guard sets userId (not isAdmin) for verified candidate', async () => {
  const { req, nextCalled } = await mockGuard(userSessionGuard, bearer(generateUserToken(USER_ID), { code: 'ABC123' }))
  assert(nextCalled, 'guard must pass')
  assert(req.userId === USER_ID, `req.userId must be set, got ${req.userId}`)
  assert(!req.isAdmin, 'candidate must not be classified admin')
})

await check('screenshot flow end-to-end: verified candidate redeems, coupon burns exactly once', async () => {
  const store = makeStore()
  const svc = createAccessCodeService(store)
  const { req } = await mockGuard(userSessionGuard, bearer(generateUserToken(USER_ID), { code: 'ABC123' }))
  const out = await svc.redeem({ userId: req.userId, code: 'ABC123', ip: '1.2.3.4' })
  assert(out.status === 200, `redeem must succeed, got ${out.status} ${out.body.message}`)
  assert(store.code.status === 'redeemed', 'coupon burned on success')
  assert(store.user.reportUnlocked === true, 'own report unlocked')
  assert(out.body.report?.score === 85, 'full report returned')
  const again = await svc.redeem({ userId: req.userId, code: 'ABC123', ip: '1.2.3.4' })
  assert(again.status === 400, `already-unlocked second redeem must be 400, got ${again.status}`)
})

await check('candidate token cannot pass adminGuard (privilege escalation closed)', async () => {
  const { res, nextCalled } = await mockGuard(adminGuard, bearer(generateUserToken(USER_ID)))
  assert(!nextCalled && res.statusCode === 401, 'adminGuard must 401 a candidate token')
})

await check('admin token still works as admin, never as user', async () => {
  const adminToken = adminLogin('admin@example.com', 'test-pass')
  assert(adminToken, 'admin login issues token')
  assert(verifyAdminToken(adminToken).valid, 'admin token verifies as admin')
  assert(!verifyUserToken(adminToken).valid, 'admin token must NOT verify as user')
  const g = await mockGuard(userSessionGuard, bearer(adminToken, { code: 'ABC123' }))
  assert(g.nextCalled && g.req.isAdmin && !g.req.userId, 'guard: admin path, no userId')
  const svc = createAccessCodeService(makeStore())
  const out = await svc.redeem({ userId: g.req.userId, code: 'ABC123', ip: '1.2.3.4' })
  assert(out.status === 401, 'admin token alone cannot redeem for a candidate')
  const a = await mockGuard(adminGuard, bearer(adminToken))
  assert(a.nextCalled, 'adminGuard passes real admin')
})

await check('no token / garbage token / tampered token -> 401, coupon untouched', async () => {
  for (const req of [
    { headers: {}, params: {}, body: {}, query: {} },
    bearer('not-a-token'),
    bearer(generateUserToken(USER_ID).slice(0, -2) + 'xx'),
  ]) {
    const { res, nextCalled } = await mockGuard(userSessionGuard, req)
    assert(!nextCalled && res.statusCode === 401, `expected 401, got ${res.statusCode}`)
  }
})

await check('expired user token -> 401 (genuine OTP re-verify case)', async () => {
  const crypto = await import('node:crypto')
  const body = Buffer.from(JSON.stringify({ userId: USER_ID, exp: Date.now() - 1000 })).toString('base64url')
  const sig = crypto.createHmac('sha256', process.env.ADMIN_SESSION_SECRET).update(body).digest('base64url')
  const { res, nextCalled } = await mockGuard(userSessionGuard, bearer(`${body}.${sig}`))
  assert(!nextCalled && res.statusCode === 401, 'expired token must 401')
})

await check('IDOR: body userId of another candidate -> 403', async () => {
  const { res, nextCalled } = await mockGuard(
    userSessionGuard, bearer(generateUserToken(USER_ID), { userId: OTHER_ID, code: 'ABC123' }))
  assert(!nextCalled && res.statusCode === 403, `expected 403, got ${res.statusCode}`)
})

await check('unverified user redeem -> 401 and coupon NOT burned', async () => {
  const store = makeStore({ isVerified: false })
  const svc = createAccessCodeService(store)
  const out = await svc.redeem({ userId: USER_ID, code: 'ABC123', ip: '1.2.3.4' })
  assert(out.status === 401, `expected 401, got ${out.status}`)
  assert(store.code.status === 'active', 'coupon must stay active')
})

await check('distinct USER_SESSION_SECRET: user/admin tokens fully separated', async () => {
  process.env.USER_SESSION_SECRET = 'test-user-secret'
  try {
    const token = generateUserToken(USER_ID)
    assert(verifyUserToken(token).valid, 'user token verifies with own secret')
    assert(!verifyAdminToken(token).valid, 'user token not admin')
    const adminToken = adminLogin('admin@example.com', 'test-pass')
    assert(!verifyUserToken(adminToken).valid, 'admin token not user')
    const { req, nextCalled } = await mockGuard(userSessionGuard, bearer(token, { code: 'ABC123' }))
    assert(nextCalled && req.userId === USER_ID && !req.isAdmin, 'guard sets userId')
  } finally {
    delete process.env.USER_SESSION_SECRET
  }
})

await check('OTP send/resend are non-destructive (source audit)', () => {
  const ctrl = read('backend/controllers/otpController.js')
  assert(!ctrl.includes('aiReport = null'), 'send/resend must not null aiReport')
  assert(!ctrl.includes('ReportJob.deleteMany'), 'send/resend must not delete report jobs')
  const sendBlock = ctrl.slice(ctrl.indexOf('export const sendOtp'), ctrl.indexOf('// Verify OTP'))
  assert(!sendBlock.includes('user.isVerified = false'),
    'send/resend must not unverify an existing candidate')
})

await check('frontend: verified-but-401 never loops back into OTP (source audit)', () => {
  const ui = read('src/components/UnlockModal.jsx')
  assert(!ui.includes('request a new code below and verify once more'),
    'old OTP-loop message must be gone')
  assert(ui.includes('tap Apply coupon once more'), 'clear non-loop next step present')
})

await check('render.yaml documents both session secrets without values', () => {
  const yaml = read('render.yaml')
  assert(/- key: USER_SESSION_SECRET\n\s+sync: false/.test(yaml), 'USER_SESSION_SECRET sync:false')
  assert(/- key: ADMIN_SESSION_SECRET\n\s+sync: false/.test(yaml), 'ADMIN_SESSION_SECRET sync:false')
})

console.log(`\n${pass} passed, ${fail} failed`)
if (fail) { console.log(failures.join('\n')); process.exit(1) }
