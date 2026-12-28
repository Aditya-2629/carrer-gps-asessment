/** Round17 critic attack on 95% — async crash class ALL handlers + whole code/security/load/e2e, LOCAL ONLY zero paid, NO push. */
import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import express from 'express'
import { asyncHandler, wrapRouter } from '../utils/asyncHandler.js'
let pass = 0, fail = 0
const t = async (n, f) => { try { await f(); pass++; console.log('PASS', n) } catch (e) { fail++; console.log('FAIL', n, e.message) } }
const root = path.resolve(import.meta.dirname, '../..')
const src = (p) => fs.readFileSync(path.join(root, p), 'utf8')

await t('Functional: async throw handler -> next(err), process zinda', async () => {
  let got = null
  const h = asyncHandler(async () => { throw new Error('db hiccup') })
  h({}, { headersSent: false }, (e) => { got = e })
  await new Promise((r) => setTimeout(r, 20))
  assert.equal(got?.message, 'db hiccup')
})

await t('Functional: sync throw + await-before-try throw dono pakde', async () => {
  const errs = []
  asyncHandler(() => { throw new Error('sync') })({}, { headersSent: false }, (e) => errs.push(e.message))
  asyncHandler(async () => { await Promise.reject(new Error('pre-try')) })({}, { headersSent: false }, (e) => errs.push(e.message))
  await new Promise((r) => setTimeout(r, 20))
  assert.deepEqual(errs, ['sync', 'pre-try'])
})

await t('Functional: headersSent (SSE beech) throw -> res.end, next(err) nahi', async () => {
  let ended = false, nextCalled = false
  const res = { headersSent: true, writableEnded: false, end: () => { ended = true } }
  asyncHandler(async () => { throw new Error('mid-stream') })({}, res, () => { nextCalled = true })
  await new Promise((r) => setTimeout(r, 20))
  assert.equal(ended, true); assert.equal(nextCalled, false)
})

await t('Functional: normal handler + guard next + 4-arg error handler untouched', async () => {
  let nextArg = 'unset'
  asyncHandler((req, res, next) => next())({}, {}, (e) => { nextArg = e ?? null })
  assert.equal(nextArg, null)
  const errMw = (err, req, res, next) => {}
  assert.equal(asyncHandler(errMw), errMw, 'error middleware wrap ho gaya (arity tootegi)')
  assert.equal(asyncHandler('not-a-function'), 'not-a-function')
  assert.equal(asyncHandler(null), null)
})

await t('Functional e2e: asli Express app, throw wala route 500, agla route 200 (crash 0%)', async () => {
  const app = express()
  wrapRouter(app)
  app.get('/boom', async () => { throw new Error('secret db detail') })
  app.get('/sync-boom', () => { throw new Error('sync secret') })
  app.get('/ok', (req, res) => res.json({ ok: true }))
  app.use((err, req, res, next) => res.status(500).json({ success: false, message: 'Something went wrong. Please try again.' }))
  const server = app.listen(0)
  try {
    const base = `http://127.0.0.1:${server.address().port}`
    for (const p of ['/boom', '/sync-boom']) {
      const r = await fetch(base + p)
      const body = await r.json()
      assert.equal(r.status, 500, p)
      assert.ok(!JSON.stringify(body).includes('secret'), 'err detail leak')
    }
    const ok = await fetch(base + '/ok')
    assert.equal(ok.status, 200, 'throw ke baad process/route zinda nahi')
  } finally { server.close() }
})

await t('Saare router + app wrap hue (class band, ek-ek patch nahi)', () => {
  const routeFiles = fs.readdirSync(path.join(root, 'backend/routes')).filter((f) => f.endsWith('.js'))
  assert.ok(routeFiles.length >= 9, `route files ${routeFiles.length}`)
  for (const f of routeFiles) {
    const s = src(`backend/routes/${f}`)
    assert.ok(s.includes('wrapRouter(router)'), `${f} wrap nahi`)
    assert.ok(s.includes("from '../utils/asyncHandler.js'"), `${f} import nahi`)
  }
  assert.ok(src('backend/server.js').includes('wrapRouter(app)'), 'app wrap nahi')
})

await t('SSE onEvent async redact throw band (EventEmitter promise ignore karta hai)', () => {
  const s = src('backend/routes/reportJobRoutes.js')
  const i = s.indexOf('const onEvent = async')
  const body = s.slice(i, i + 1600)
  assert.ok(body.includes('try {'), 'onEvent try gayab')
  assert.ok(body.includes('stream event fail (process surakshit)'), 'honest catch gayab')
  assert.ok(body.includes("stage: 'job_failed'"), 'generic terminal gayab')
})

await t('Catch-async save + llmQueue pump rejection band', () => {
  assert.ok(src('backend/controllers/adminDynamicController.js').includes('await bucket.save().catch(() => {})'), 'catch-save guard gayab')
  const q = src('backend/ai/queue/llmQueue.js')
  assert.ok(!q.includes('setTimeout(() => this.pump(provider)'), 'bare pump timer ab bhi')
  assert.ok(!q.includes('setImmediate(() => this.pump(provider))'), 'bare pump immediate ab bhi')
  assert.ok((q.match(/this\.pump\(provider\)\.catch/g) || []).length >= 4, 'pump catch kam')
})

await t('Stream write guards: chat + generate-stream catch/callback throw band', () => {
  const c = src('backend/controllers/chatController.js')
  assert.ok(c.includes('!res.writableEnded) res.write(`data: ${JSON.stringify({ token })'), 'onToken guard gayab')
  const a = src('backend/controllers/assessmentController.js')
  assert.ok(a.includes('try { if (!res.writableEnded) res.write'), 'sendProgress guard gayab')
})

await t('Failure injection garbage: wrapper har junk par throw 0%', async () => {
  for (const junk of [null, undefined, 42, {}, [], 'x']) {
    assert.doesNotThrow(() => asyncHandler(junk))
  }
  // res hi na ho / next hi na ho tab bhi crash nahi
  asyncHandler(async () => { throw new Error('x') })({}, null, null)
  asyncHandler(() => { throw new Error('y') })({}, { headersSent: false, status: () => { throw new Error('z') } }, null)
  await new Promise((r) => setTimeout(r, 20))
})

console.log(`\nRound17: ${pass}/${pass + fail} = ${Math.round(pass / (pass + fail) * 100)}% (referent: round17 checks)`)
process.exit(fail ? 1 : 0)
