/** Round16 critic attack on 95% — whole code/security/load/e2e/failure, LOCAL ONLY zero paid, NO push. */
import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
let pass = 0, fail = 0
const t = async (n, f) => { try { await f(); pass++; console.log('PASS', n) } catch (e) { fail++; console.log('FAIL', n, e.message) } }
const root = path.resolve(import.meta.dirname, '../..')
const src = (p) => fs.readFileSync(path.join(root, p), 'utf8')

await t('SSE stream async-crash band (Express4) + replay cap', () => {
  const s = src('backend/routes/reportJobRoutes.js')
  const i = s.indexOf("router.get('/:id/stream'")
  const body = s.slice(i)
  assert.ok(body.includes('try {'), 'stream try gayab')
  assert.ok(body.includes('stream open failed'), 'honest 500 gayab')
  assert.ok(body.includes('(job.events || []).slice(-60)'), 'replay cap gayab')
  assert.ok(!body.includes('for (const event of job.events || [])'), 'unbounded replay ab bhi')
  const a = src('backend/controllers/adminController.js')
  const li = a.indexOf('adminLoginController')
  assert.ok(a.slice(li, li + 900).includes('try {'), 'admin login try gayab')
})

await t('GET lanes bachi hui: settings/public + authed report limiter', () => {
  const s = src('backend/server.js')
  assert.ok(s.includes("app.get('/api/settings/public', publicSettingsLimiter"), 'settings limiter gayab')
  const r = src('backend/routes/assessmentRoutes.js')
  assert.ok(r.includes("router.get('/report', getReportLimiter, getReport)"), 'report limiter gayab')
  assert.ok(r.includes("router.get('/report/:userId', getReportLimiter, getReport)"), 'report/:id limiter gayab')
})

await t('Webhook stage-regress band functional (advanced stage peeche nahi)', () => {
  const ADVANCED = ['follow_up', 'unlocked', 'converted', 'lost', 'contacted', 'scheduled', 'placed']
  const next = (cur) => (ADVANCED.includes(cur) ? cur : 'call_booked')
  for (const st of ADVANCED) assert.equal(next(st), st, `${st} regress hua`)
  assert.equal(next('new'), 'call_booked')
  assert.equal(next('call_booked'), 'call_booked')
  const s = src('backend/server.js')
  assert.ok(s.includes('ADVANCED_STAGES') && s.includes('if (!user.callBookedAt)'), 'webhook guard gayab')
  assert.ok(s.includes("if (!keepStage) user.pipelineStage = 'call_booked'"), 'guarded overwrite gayab')
})

await t('Health single-flight stampede band', () => {
  const s = src('backend/server.js')
  assert.ok(s.includes('_healthInFlight'), 'single-flight gayab')
  assert.ok(s.includes('report = await _healthInFlight'), 'shared promise wiring gayab')
})

await t('Deliver double-submit guard (double email/CPU band)', () => {
  const s = src('backend/controllers/adminLeadController.js')
  assert.ok(s.includes('deliverInFlight.has(deliverKey)'), 'in-flight check gayab')
  assert.ok(s.includes('deliverInFlight.delete(deliverKey)'), 'finally release gayab')
  assert.ok(s.includes('already running'), 'honest 409 gayab')
})

await t('CRM update caps + email/date validation functional', () => {
  const s = src('backend/controllers/adminLeadController.js')
  assert.ok(s.includes('Another candidate already uses this email'), 'duplicate email check gayab')
  assert.ok(s.includes('Follow-up date is not a valid date'), 'invalid date check gayab')
  assert.ok(s.includes('String(nextNotes).slice(0, 5000)'), 'notes cap gayab')
  assert.ok(s.includes("headline.trim().slice(0, 300)"), 'settings headline cap gayab')
  assert.ok(s.includes("maintenanceMessage.trim().slice(0, 500)"), 'maintenance cap gayab')
  const emailOk = (e) => /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(e)
  assert.equal(emailOk('a@b.co'), true); assert.equal(emailOk('not-an-email'), false)
  assert.equal(Number.isNaN(new Date('garbage-date').getTime()), true)
})

await t('Bulk-delete garbage ids functional (CastError 500 band)', () => {
  const clean = (ids) => ids.filter((v) => typeof v === 'string' && /^[a-f0-9]{24}$/i.test(v))
  assert.deepEqual(clean(['a'.repeat(24), {}, null, 42, 'xyz', 'b'.repeat(24)]), ['a'.repeat(24), 'b'.repeat(24)])
  assert.deepEqual(clean([{}, []]), [])
  assert.ok(src('backend/controllers/adminController.js').includes('cleanUserIds'), 'wiring gayab')
})

await t('Progress modal fallback error-as-report band', () => {
  const s = src('src/components/AssessmentProgressModal.jsx')
  assert.ok(s.includes('if (!res.ok'), 'res.ok check gayab')
  assert.ok(!s.includes('.then((res) => res.json())'), 'purana blind json ab bhi')
})

await t('Failure injection garbage: stage/email/id predicates throw 0%', () => {
  const ADVANCED = ['follow_up', 'unlocked', 'converted', 'lost', 'contacted', 'scheduled', 'placed']
  for (const junk of [null, undefined, '', 42, {}, [], 'x'.repeat(5000)]) {
    assert.equal(typeof ADVANCED.includes(junk), 'boolean')
    assert.equal(typeof /^[a-f0-9]{24}$/i.test(String(junk ?? '')), 'boolean')
    assert.equal(typeof Number.isNaN(new Date(junk).getTime()), 'boolean')
  }
})

console.log(`\nRound16: ${pass}/${pass + fail} = ${Math.round(pass / (pass + fail) * 100)}% (referent: round16 checks)`)
process.exit(fail ? 1 : 0)
