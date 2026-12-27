/** Admin audit tod-phod 27 Dec 2026. Zero paid, no DB. Run: node tests/verify_admin_audit_27dec.js */
import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createAccessCodeService, normalizeAccessCode } from '../services/accessCodeService.js'
import { buildAttempts, leadV2Flags, evaluateShipGateForDeliver, buildV2Dossier } from '../services/adminV2View.js'
import { sanitizeText, plainSummary, normalizeErrorInput } from '../services/errorTracking.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const app = path.join(here, '../..')
const adminSync = path.join(app, '../admin-sync-25dec/admin-ui')
const read = (p) => fs.readFileSync(p, 'utf8')
let pass = 0, fail = 0
const t = async (name, fn) => { try { await fn(); pass++; console.log('PASS', name) } catch (e) { fail++; console.log('FAIL', name, '-', e.message) } }

function match(doc, q) {
  for (const [k, v] of Object.entries(q)) {
    if (k === '$or') { if (!v.some((x) => match(doc, x))) return false; continue }
    if (k === '$and') { if (!v.every((x) => match(doc, x))) return false; continue }
    const dv = doc[k]
    if (v instanceof RegExp) { if (!v.test(String(dv || ''))) return false; continue }
    if (v && typeof v === 'object' && !(v instanceof Date)) {
      if ('$in' in v && !v.$in.includes(dv)) return false
      if ('$gt' in v && !(dv && new Date(dv) > v.$gt)) return false
      if ('$lte' in v && !(dv && new Date(dv) <= v.$lte)) return false
      if ('$ne' in v && String(dv) === String(v.$ne)) return false
      continue
    }
    if (String(dv ?? null) !== String(v ?? null)) return false
  }
  return true
}
function makeStore(users) {
  const codes = []; let seq = 0
  return { codes, isValidId: (id) => /^[a-f0-9]{24}$/i.test(String(id)),
    find: async (q, { sort, skip = 0, limit } = {}) => { let o = codes.filter((c) => match(c, q)); if (sort?.createdAt === -1) o = [...o].sort((a, b) => b.createdAt - a.createdAt); return o.slice(skip, limit ? skip + limit : undefined) },
    count: async (q) => codes.filter((c) => match(c, q)).length,
    insertMany: async (docs) => docs.map((d) => { const doc = { _id: String(++seq).padStart(24, '0'), createdAt: new Date(), redeemedByUserId: null, redeemedByEmail: null, redeemedAt: null, ...d }; codes.push(doc); return doc }),
    findOneAndUpdate: async (q, { $set }) => { const d = codes.find((c) => match(c, q)); if (!d) return null; Object.assign(d, $set); return d },
    findOne: async (q) => codes.find((c) => match(c, q)) || null,
    findById: async (id) => codes.find((c) => String(c._id) === String(id)) || null,
    updateOne: async (q, { $set }) => { const d = codes.find((c) => match(c, q)); if (d) Object.assign(d, $set) },
    findUserById: async (id) => users.get(String(id)) || null }
}
const U1 = 'a'.repeat(24), U2 = 'b'.repeat(24)
const mkUser = (id, email, extra = {}) => ({ _id: id, email, isVerified: true, reportUnlocked: false, unlockedAt: null, aiReport: { x: 1 }, save: async function () {}, markModified() {}, ...extra })

await t('coupon: bulk generate + list status counts', async () => {
  const svc = createAccessCodeService(makeStore(new Map()))
  const r = await svc.bulkCreate({ count: 3, batchLabel: 'feedback' })
  assert.equal(r.status, 201); assert.equal(r.body.codes.length, 3)
  assert.ok(r.body.codes.every((c) => c.status === 'active' && c.code.length === 6))
  const l = await svc.list({}); assert.equal(l.body.summary.active, 3)
})
await t('coupon: redeem unlocks own report, lowercase/hyphen normalized', async () => {
  const users = new Map([[U1, mkUser(U1, 'a@x.com')]])
  const svc = createAccessCodeService(makeStore(users))
  const { body } = await svc.bulkCreate({ count: 1 })
  const code = body.codes[0].code
  const r = await svc.redeem({ userId: U1, code: ` ${code.slice(0, 3).toLowerCase()}-${code.slice(3)} `, ip: '1.1.1.1' })
  assert.equal(r.status, 200); assert.equal(users.get(U1).reportUnlocked, true)
  assert.equal(users.get(U1).accessGrant.source, 'coupon')
  const l = await svc.list({ status: 'redeemed' }); assert.equal(l.body.codes[0].redeemedByEmail, 'a@x.com'); assert.ok(l.body.codes[0].redeemedAt)
})
await t('coupon: second redeem (other candidate) fails 409, isolation', async () => {
  const users = new Map([[U1, mkUser(U1, 'a@x.com')], [U2, mkUser(U2, 'b@x.com')]])
  const svc = createAccessCodeService(makeStore(users))
  const code = (await svc.bulkCreate({ count: 1 })).body.codes[0].code
  await svc.redeem({ userId: U1, code, ip: '1.1.1.1' })
  const r2 = await svc.redeem({ userId: U2, code, ip: '2.2.2.2' })
  assert.equal(r2.status, 409); assert.equal(users.get(U2).reportUnlocked, false)
})
await t('coupon: already-unlocked candidate code burn nahi hota', async () => {
  const users = new Map([[U1, mkUser(U1, 'a@x.com', { reportUnlocked: true })]])
  const svc = createAccessCodeService(makeStore(users))
  const code = (await svc.bulkCreate({ count: 1 })).body.codes[0].code
  assert.equal((await svc.redeem({ userId: U1, code, ip: '1.1.1.1' })).status, 400)
  assert.equal((await svc.list({})).body.summary.active, 1)
})
await t('coupon: revoke + expired + invalid count/date tod-phod', async () => {
  const svc = createAccessCodeService(makeStore(new Map([[U1, mkUser(U1, 'a@x.com')]])))
  assert.equal((await svc.bulkCreate({ count: 0 })).status, 400)
  assert.equal((await svc.bulkCreate({ count: 201 })).status, 400)
  assert.equal((await svc.bulkCreate({ count: 1, expiresAt: '2000-01-01' })).status, 400)
  const c = (await svc.bulkCreate({ count: 1 })).body.codes[0]
  assert.equal((await svc.revoke({ id: c.id })).status, 200)
  assert.equal((await svc.redeem({ userId: U1, code: c.code, ip: '1.1.1.1' })).status, 410)
  assert.equal((await svc.revoke({ id: c.id })).status, 409)
})
await t('coupon: rate limit 5 fail ke baad 429', async () => {
  const svc = createAccessCodeService(makeStore(new Map([[U1, mkUser(U1, 'a@x.com')]])))
  for (let i = 0; i < 5; i++) await svc.redeem({ userId: U1, code: 'ZZZZZZ', ip: '9.9.9.9' })
  assert.equal((await svc.redeem({ userId: U1, code: 'ZZZZZZ', ip: '9.9.9.9' })).status, 429)
})
await t('coupon: candidate web report mein redeem UI wired (UnlockModal+api+dashboard)', () => {
  assert.match(read(path.join(app, 'src/components/UnlockModal.jsx')), /redeemAccessCode|redeem-code/)
  assert.match(read(path.join(app, 'src/lib/api.js')), /redeem-code/)
  assert.match(read(path.join(app, 'src/components/report/ReportDashboard.jsx')), /onCouponUnlocked/)
})
await t('coupon: admin-sync UI generation/status/used page + api', () => {
  const page = read(path.join(adminSync, 'src/pages/AccessCodesPage.jsx'))
  assert.match(page, /Redeemed/); assert.match(page, /Used:/); assert.match(page, /bulk|Generate/i)
  assert.match(read(path.join(adminSync, 'src/lib/api.js')), /access-codes\/bulk-generate/)
})
await t('coupon: CRM lead payload accessGrant deta hai (badge data)', () => {
  const src = read(path.join(app, 'backend/controllers/adminLeadController.js'))
  assert.match(src, /'accessGrant'/)
  assert.match(src, /accessGrant: user\.accessGrant/)
})
await t('CRM IST: attempts exact ISO + source + lower-bound honest', () => {
  const r = buildAttempts({ user: { _id: U1, createdAt: '2026-12-25T10:12:00Z', updatedAt: '2026-12-25T10:20:00Z', aiReport: { x: 1 } },
    reportJobs: [{ _id: 'j1', status: 'done', createdAt: '2026-12-25T10:12:00Z', updatedAt: '2026-12-25T10:20:00Z' }] })
  assert.equal(r.attempts[0].attemptedAt, '2026-12-25T10:12:00.000Z')
  assert.equal(r.attemptsMeta.countIsLowerBound, true)
  const bad = buildAttempts({ user: { _id: U1, createdAt: 'garbage' } })
  assert.equal(bad.attempts.length, 1) // user_record fallback, invalid date null-safe downstream
  assert.match(read(path.join(adminSync, 'src/lib/v2Display.js')), /Asia\/Kolkata/)
  assert.match(read(path.join(adminSync, 'src/pages/CandidatesCRMPage.jsx')), /Attempt \/ Report \(IST\)/)
})
await t('token/cost/callCounts: backend aggregate tokens+calls expose karta hai', () => {
  const src = read(path.join(app, 'backend/controllers/adminLeadController.js'))
  assert.match(src, /promptTokens completionTokens totalTokens/)
  assert.match(src, /tokenUsage/)
  assert.match(src, /callCounts/)
  assert.match(src, /costBreakdownDetail/)
})
await t('token/cost UI: admin-sync dossier Calls column + tokens', () => {
  const src = read(path.join(adminSync, 'src/components/crm/CandidateDossierDrawer.jsx'))
  assert.match(src, /costBreakdownDetail/)
  assert.match(src, />Calls</)
})
await t('flags: template/diagnosis lead flags + ship-gate 409/override', () => {
  const f = leadV2Flags({ aiReport: { usedTemplate: true, shipGate: { blocked: true, reasons: ['x'] } } })
  assert.equal(f.templateUsed, true); assert.equal(f.shipGateBlocked, true); assert.equal(f.needsAdminReview, true)
  const d = evaluateShipGateForDeliver({ aiReport: { shipGate: { blocked: true, reasons: ['x'] } } }, {})
  assert.equal(d.allowed, false); assert.equal(d.status, 409)
  assert.equal(evaluateShipGateForDeliver({ aiReport: { shipGate: { blocked: true, reasons: [] } } }, { overrideShipGate: true }).override, true)
  assert.equal(buildV2Dossier({ aiReport: {} }).linkedin.score, null)
})
await t('errors: sanitize secret/email + plain summary', () => {
  const s = sanitizeText('fail for a@x.com Bearer abcdefghijklmnop')
  assert.ok(!s.includes('a@x.com')); assert.ok(!s.includes('abcdefghijklmnop'))
  assert.ok(plainSummary('coupon', 'X').length > 3)
  assert.ok(normalizeErrorInput({ step: 'coupon', code: 'REDEEM_FAILED' }))
  assert.match(read(path.join(adminSync, 'src/pages/ErrorsPage.jsx')), /error/i)
})
await t('bucket renew: paid LLM default band (config+analyzer+admin path)', () => {
  const cfg = read(path.join(app, 'backend/jobs/marketJd/jdBucketPipeline.js'))
  assert.match(cfg, /paidFallbackEnabled:.*JD_PAID_FALLBACK_ENABLED/)
  const an = read(path.join(app, 'backend/agents/resume/market/llmJdSkillAnalyzer.js'))
  assert.match(an, /allowPaidFallback === true/)
  assert.match(an, /JD_FREE_FAILED_PAID_DISABLED/)
  assert.match(read(path.join(app, 'backend/jobs/marketJd/marketJdJobs.js')), /preferFreeModels: true/)
  assert.match(read(path.join(app, 'backend/controllers/adminMarketController.js')), /enqueueBucketRefresh/)
})
await t('prep/resume admin se: deliver ship-gate + prep source + candidate download band', () => {
  const src = read(path.join(app, 'backend/controllers/adminLeadController.js'))
  assert.match(src, /evaluateShipGateForDeliver/); assert.match(src, /resolvePrepSource/); assert.match(src, /buildCandidateResumeDocx/)
  const routes = read(path.join(app, 'backend/routes/adminRoutes.js'))
  assert.match(routes, /prep-doc\/pdf/); assert.match(routes, /router\.use\(adminGuard\)/)
})
await t('normalize coupon garbage', () => { assert.equal(normalizeAccessCode(' ab-cd 12 '), 'ABCD12'); assert.equal(normalizeAccessCode(null), '') })

console.log(`\n${pass}/${pass + fail} PASS = ${Math.round((pass / (pass + fail)) * 100)}%`)
process.exit(fail ? 1 : 0)
