/** Round18 critic attack on 95% — PII/PostHog, multipart sanitizer bypass, unbounded admin finds, header/analytics/KB load, LOCAL ONLY zero paid, NO push. */
import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import { sanitizeMongoInputs, sanitizeMultipartBody } from '../utils/sanitizeMongoInputs.js'
import { dailyCostPipeline, foldDailyCostRows, phaseGroupPipeline, foldPhaseRows } from '../utils/adminAggregates.js'
import { adminLogin } from '../utils/adminAuth.js'
let pass = 0, fail = 0
const t = async (n, f) => { try { await f(); pass++; console.log('PASS', n) } catch (e) { fail++; console.log('FAIL', n, e.message) } }
const root = path.resolve(import.meta.dirname, '../..')
const src = (p) => fs.readFileSync(path.join(root, p), 'utf8')

await t('Functional: sanitizer $operator/__proto__/dot-key strip, asal data safe', () => {
  const dirty = JSON.parse('{"email":{"$ne":null},"__proto__":{"polluted":1},"a.b":1,"name":"Asha","nested":{"$where":"x","ok":2},"arr":[{"$gt":1},3]}')
  const clean = sanitizeMongoInputs(dirty)
  assert.deepEqual(clean, { email: {}, name: 'Asha', nested: { ok: 2 }, arr: [{}, 3] })
  assert.equal({}.polluted, undefined, 'prototype polluted')
})

await t('Functional: multipart middleware body sanitize, garbage par throw 0%', () => {
  const req = { body: { answers: '{"x":1}', evil: { $ne: 1 } } }
  let nexted = false
  sanitizeMultipartBody(req, {}, () => { nexted = true })
  assert.equal(nexted, true); assert.deepEqual(req.body.evil, {})
  for (const g of [null, undefined, 'str', 42, []]) {
    const r = { body: g }; sanitizeMultipartBody(r, {}, () => {})
  }
  let deep = {}; let cur = deep
  for (let i = 0; i < 5000; i++) { cur.a = {}; cur = cur.a }
  sanitizeMongoInputs(deep) // depth cap, RangeError nahi
})

await t('Source: har upload route multer ke baad sanitizer (4/4 files)', () => {
  for (const p of ['backend/routes/assessmentRoutes.js', 'backend/routes/linkedinAgentRoutes.js', 'backend/routes/resumeAgentRoutes.js', 'backend/routes/knowledgeBaseRoutes.js']) {
    assert.ok(/upload\.single\('(?:resume|document)'\), sanitizeMultipartBody/.test(src(p)), p)
  }
  // JSON.parse wale spots
  assert.ok(src('backend/controllers/assessmentController.js').includes('answers = sanitizeMongoInputs(answers)'))
  assert.ok(src('backend/routes/reportJobRoutes.js').includes('parsedProfile = sanitizeMongoInputs(parsedProfile)'))
  assert.ok(src('backend/routes/linkedinAgentRoutes.js').includes('linkedinData = sanitizeMongoInputs(linkedinData)'))
})

await t('Functional: admin login garbage types -> null (crash 0%), asal galat creds bhi null', () => {
  process.env.NODE_ENV = 'test'
  for (const [e, p] of [[{}, {}], [[], []], [null, null], [42, 42], [{ $ne: 1 }, 'x']]) {
    assert.equal(adminLogin(e, p), null)
  }
})

await t('Functional: foldDailyCostRows purane per-log ginne ke barabar (equivalence)', () => {
  const rows = [
    { _id: { date: '2026-12-27', kind: 'candidate' }, costUsd: 1.5, calls: 3, promptTokens: 100, completionTokens: 50 },
    { _id: { date: '2026-12-27', kind: 'market' }, costUsd: 0.5, calls: 1, promptTokens: 10, completionTokens: 5 },
    { _id: { date: '2026-12-27', kind: 'apify' }, costUsd: 0.25, calls: 2, promptTokens: 0, completionTokens: 0 },
    { _id: { date: '2026-12-28', kind: 'candidate' }, costUsd: 2, calls: 4, promptTokens: 200, completionTokens: 80 },
    { _id: {}, costUsd: 99, calls: 99 }, null, undefined,
  ]
  const m = foldDailyCostRows(rows)
  assert.equal(m.size, 2)
  assert.deepEqual(m.get('2026-12-27'), { date: '2026-12-27', costUsd: 2.25, candidateReportCostUsd: 1.5, marketScrapeCostUsd: 0.5, calls: 6, promptTokens: 110, completionTokens: 55 })
  assert.equal(m.get('2026-12-28').calls, 4)
  assert.equal(foldDailyCostRows(null).size, 0)
})

await t('Functional: foldPhaseRows count-weighted, purana classifier wahi', () => {
  const rows = [
    { _id: { pid: 1 }, count: 5 }, { _id: { pid: '2' }, count: 3 },
    { _id: { pid: 0, p1: 'Phase 3: Tech -> Final' }, count: 2 },
    { _id: { pid: null, p2: 'ats screening' }, count: 4 },
    { _id: { pid: 9, p3: 'unknown' }, count: 7 }, { _id: { pid: 4 }, count: 0 }, null,
  ]
  assert.deepEqual(foldPhaseRows(rows), { 1: 9, 2: 3, 3: 2, 4: 0 })
})

await t('Source: admin stats/overview/balance unbounded find hata, aggregate laga', () => {
  const a = src('backend/controllers/adminController.js')
  const t2 = src('backend/controllers/adminTelemetryController.js')
  assert.ok(!a.includes("LlmCallLog.find({ createdAt: { $gte: new Date(startOfTodayIst"), 'stats 30d find bacha')
  assert.ok(!t2.includes('90 * 24 * 60 * 60 * 1000) } })\n        .select'), 'overview 90d find bacha')
  assert.ok(!t2.includes("LlmCallLog.find({ createdAt: { $gte: sevenDaysAgoIst } })"), 'balance 7d find bacha')
  assert.ok(a.includes('dailyCostPipeline') && t2.includes('dailyCostPipeline'))
  const pipe = dailyCostPipeline(new Date())
  assert.equal(pipe[1].$group._id.date.$dateToString.timezone, 'Asia/Kolkata')
  assert.ok(phaseGroupPipeline()[0].$match.aiReport)
})

await t('Source: PostHog PII band — maskAllInputs, autocapture off, phone/naam/filename/userId nahi', () => {
  const ph = src('src/lib/posthog.js')
  assert.ok(ph.includes('maskAllInputs: true') && !ph.includes('maskAllInputs: false'))
  assert.ok(ph.includes('autocapture: false'))
  assert.ok(ph.includes("maskTextSelector: '*'"))
  assert.ok(!ph.includes('cleanTraits.phone') && !ph.includes('cleanTraits.name'))
  assert.ok(ph.includes('/report/:id'), 'report-id URL strip nahi')
  const an = src('src/lib/analytics.js')
  assert.ok(!an.includes('filename: abandonedDraft.resumeFilename'))
  assert.ok(!an.includes("trackFunnelEvent('report_viewed', { userId })"))
})

await t('Source: header cap + public report no-referrer/noindex + analytics session cap + KB zip-bomb', () => {
  const ac = src('backend/controllers/assessmentController.js')
  assert.ok(ac.includes('ledgerB64.length <= 24000') && ac.includes('summaryB64.length <= 24000'))
  assert.equal((ac.match(/X-Robots-Tag/g) || []).length, 2)
  assert.equal((ac.match(/no-referrer/g) || []).length, 2)
  const an = src('backend/routes/analyticsRoutes.js')
  assert.ok(an.includes('allowNewSession') && an.includes('SESSION_CAP'))
  const kb = src('backend/controllers/knowledgeBaseController.js')
  assert.ok(kb.includes('zipUncompressedTotal') && kb.includes('buffer.length > 5 * 1024 * 1024'))
  assert.ok(src('backend/controllers/adminLeadController.js').includes('.limit(100) // Round18'))
  assert.ok(src('backend/controllers/adminMarketController.js').includes('skills.slice(0, 500)'))
})

await t('Failure injection: fold/sanitize garbage inputs par throw 0%', () => {
  for (const g of [null, undefined, 'x', 42, {}, [null, { _id: null }, { count: 'x' }]]) {
    foldDailyCostRows(g); foldPhaseRows(g); sanitizeMongoInputs(g)
  }
})

console.log(`\nRound18: ${pass}/${pass + fail} = ${Math.round(pass / (pass + fail) * 100)}% (referent: round18 checks)`)
process.exit(fail ? 1 : 0)
