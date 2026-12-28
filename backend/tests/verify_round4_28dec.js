/**
 * Round 4 tod-phod (28 Dec 2026, LOCAL ONLY, zero paid).
 * OCR worker-per-job, coupon safe default, Apify actor schema +
 * dataset limit, cost reconcile race guard, 100-user queue sim.
 */
import assert from 'node:assert'
import { ocrPdfBuffer, __ocrTest } from '../services/documentParser/ocrParser.js'
import { regenerationUnlockReset, MAX_PRESERVED_REGENERATIONS } from '../utils/unlockGrant.js'
import { createAccessCodeService } from '../services/accessCodeService.js'
import {
  classifyApifyJobActor, datasetLimitForInput,
  buildHarvestActorInput, buildApifyJdScraperInput,
} from '../integrations/apify/apifyJdScraper.js'
import { summarizeCostEntries } from '../utils/llmUsage.js'
import { ReportJobQueue } from '../utils/reportJobQueue.js'
import { readFileSync } from 'node:fs'

let pass = 0, fail = 0
const t = async (name, fn) => {
  try { await fn(); pass++; console.log(`PASS ${name}`) }
  catch (e) { fail++; console.log(`FAIL ${name}: ${e.message}`) }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// ── OCR worker-per-job ──
await t('ocr: har job fresh worker, khatam par terminate', async () => {
  let created = 0, terminated = 0
  const mk = async () => { created++; return {
    recognize: async () => ({ data: { text: 'Resume text here' } }),
    terminate: async () => { terminated++ },
  } }
  const render = async () => [{ data: Buffer.from('x') }]
  const a = await ocrPdfBuffer(Buffer.from('p'), { renderPages: render, createWorkerImpl: mk })
  const b = await ocrPdfBuffer(Buffer.from('p'), { renderPages: render, createWorkerImpl: mk })
  assert.equal(a, 'Resume text here'); assert.equal(b, 'Resume text here')
  assert.equal(created, 2); assert.equal(terminated, 2)
  assert.equal(__ocrTest.stats().runningOcr, 0)
})
await t('ocr: stuck recognize timeout par terminate, agli job fresh chalti hai', async () => {
  let terminated = 0
  const stuck = async () => ({
    recognize: () => new Promise(() => {}), // kabhi resolve nahi
    terminate: async () => { terminated++ },
  })
  const render = async () => [{ data: Buffer.from('x') }]
  const started = Date.now()
  const out = await ocrPdfBuffer(Buffer.from('p'), { renderPages: render, createWorkerImpl: stuck, timeoutMs: 300 })
  assert.equal(out, ''); assert.equal(terminated, 1)
  assert.ok(Date.now() - started < 1500, 'timeout budget ke andar fail')
  const ok = await ocrPdfBuffer(Buffer.from('p'), {
    renderPages: render, timeoutMs: 2000,
    createWorkerImpl: async () => ({ recognize: async () => ({ data: { text: 'fresh ok' } }), terminate: async () => {} }),
  })
  assert.equal(ok, 'fresh ok')
})
await t('ocr: concurrency cap 1, dusri job queue, teesri budget par saaf fail', async () => {
  let active = 0, maxActive = 0
  const mk = async () => ({
    recognize: async () => { active++; maxActive = Math.max(maxActive, active); await sleep(400); active--; return { data: { text: 't' } } },
    terminate: async () => {},
  })
  const render = async () => [{ data: Buffer.from('x') }]
  const [a, b, c] = await Promise.all([
    ocrPdfBuffer(Buffer.from('p'), { renderPages: render, createWorkerImpl: mk, timeoutMs: 3000 }),
    ocrPdfBuffer(Buffer.from('p'), { renderPages: render, createWorkerImpl: mk, timeoutMs: 3000 }),
    ocrPdfBuffer(Buffer.from('p'), { renderPages: render, createWorkerImpl: mk, timeoutMs: 150 }),
  ])
  assert.equal(maxActive, 1); assert.equal(a, 't'); assert.equal(b, 't'); assert.equal(c, '')
  assert.equal(__ocrTest.stats().runningOcr, 0)
})

// ── Coupon safe default ──
const couponUser = (used = 0) => ({
  reportUnlocked: true, unlockedAt: new Date('2026-12-28T00:00:00Z'),
  accessGrant: { source: 'coupon', code: 'ABC234', grantedAt: new Date('2026-12-28T00:00:00Z'), preservedRegenerations: used },
})
await t('coupon: regeneration preserve, count sirf generation entry par', () => {
  const save = regenerationUnlockReset(couponUser(0))
  assert.equal(save.preserved, true); assert.equal(save.fields.reportUnlocked, true)
  assert.equal(save.fields.accessGrant, undefined) // save-answers count nahi
  const gen = regenerationUnlockReset(couponUser(0), { countRegeneration: true })
  assert.equal(gen.fields.accessGrant.preservedRegenerations, 1)
  assert.equal(gen.fields.deliveredAt, null)
})
await t('coupon: cap ke baad re-lock + exhausted flag', () => {
  const r = regenerationUnlockReset(couponUser(MAX_PRESERVED_REGENERATIONS), { countRegeneration: true })
  assert.equal(r.preserved, false); assert.equal(r.exhausted, true)
  assert.equal(r.fields.reportUnlocked, false); assert.equal(r.fields.accessGrant.exhausted, true)
})
await t('coupon: call/admin unlock preserve nahi, locked user locked hi', () => {
  const call = regenerationUnlockReset({ reportUnlocked: true, unlockedAt: new Date(), accessGrant: null }, { countRegeneration: true })
  assert.equal(call.fields.reportUnlocked, false)
  const locked = regenerationUnlockReset({ reportUnlocked: false, accessGrant: { source: 'coupon', code: 'X' } })
  assert.equal(locked.fields.reportUnlocked, false)
  assert.equal(regenerationUnlockReset(null).fields.reportUnlocked, false)
})
await t('coupon: exhausted code par saaf message, rate-limit burn nahi', async () => {
  const user = { _id: 'u1', email: 'a@b.c', isVerified: true, reportUnlocked: false,
    aiReport: { x: 1 }, accessGrant: { source: 'coupon', code: 'ABC234', exhausted: true }, save: async () => {} }
  const store = {
    isValidId: () => true, findUserById: async () => user,
    findOneAndUpdate: async () => { throw new Error('consume nahi hona chahiye') },
    findOne: async () => null, find: async () => [], count: async () => 0,
    insertMany: async () => [], findById: async () => null, updateOne: async () => {},
  }
  const svc = createAccessCodeService(store)
  for (let i = 0; i < 7; i++) {
    const r = await svc.redeem({ userId: 'u1', code: 'ABC234', ip: '1.2.3.4' })
    assert.equal(r.status, 409); assert.equal(r.body.code, 'COUPON_EXHAUSTED')
  }
})
await t('coupon: wiring 4 reset sites par helper, stream redact actual state', () => {
  const ac = readFileSync(new URL('../controllers/assessmentController.js', import.meta.url), 'utf8')
  const rj = readFileSync(new URL('../routes/reportJobRoutes.js', import.meta.url), 'utf8')
  assert.ok((ac.match(/regenerationUnlockReset/g) || []).length >= 4)
  assert.ok(rj.includes('regenerationUnlockReset(unlockUser, { countRegeneration: true })'))
  assert.ok(ac.includes('reportUnlocked: streamReset.preserved'))
  assert.ok(!ac.includes('reportUnlocked: false, // a new report always starts locked'))
  assert.ok(rj.includes('Queue-full par report bana hi nahi'))
})

// ── Apify actor schema ──
await t('apify: actor classifier harvest/cheap/bebity/indeed/unknown', () => {
  assert.deepEqual(classifyApifyJobActor('harvestapi/linkedin-job-search'), { schema: 'harvest', known: true })
  assert.equal(classifyApifyJobActor('cheap_scraper/linkedin-jobs-scraper').schema, 'linkedin-jobs')
  assert.equal(classifyApifyJobActor('bebity/linkedin-jobs-scraper').known, true)
  assert.equal(classifyApifyJobActor('misceres/indeed-scraper').schema, 'indeed')
  assert.deepEqual(classifyApifyJobActor('someone/mystery-actor'), { schema: 'linkedin-jobs', known: false })
  assert.equal(classifyApifyJobActor('').known, false)
})
await t('apify: dataset limit per-title truncation fix (110 target)', () => {
  const harvest = buildHarvestActorInput({ role: 'Data Analyst', specialization: 'healthcare', maxItems: 110 })
  assert.ok(harvest.maxItems < 110, 'per-title divide hota hai')
  const limit = datasetLimitForInput(harvest, 110)
  assert.ok(limit >= 110, `limit ${limit} >= 110`)
  const bebity = buildApifyJdScraperInput('Data Analyst', { rows: 110 })
  assert.ok(datasetLimitForInput(bebity, 110) >= 110)
  assert.equal(bebity.saveOnlyUniqueItems, true)
  assert.ok(datasetLimitForInput({ maxItems: 9999 }) <= 250)
})
await t('apify: stream/live cost settle wired, schema branch wired', () => {
  const src = readFileSync(new URL('../integrations/apify/apifyJdScraper.js', import.meta.url), 'utf8')
  assert.ok(src.includes("stage: 'APIFY_STREAMING_SCRAPE', itemsScraped: items.length, durationMs: Date.now() - streamStart, costUsd: settled.costUsd"))
  assert.ok(src.includes("stage: 'APIFY_LIVE_SCRAPE'"))
  assert.ok(src.includes('warnIfUnknownActor(actorId'))
  const mj = readFileSync(new URL('../jobs/marketJd/marketJdJobs.js', import.meta.url), 'utf8')
  assert.ok(mj.includes('totalLimit: JD_PIPELINE_CONFIG.scrapeRequestCount'))
  assert.ok(mj.includes('Math.ceil(fastCatchCount / 4)'))
})

// ── Cost ledger ──
await t('cost: reconcile pending persist wait karta hai (race guard wired)', () => {
  const src = readFileSync(new URL('../utils/costTracker.js', import.meta.url), 'utf8')
  assert.ok(src.includes('this._pendingPersists = new Set()'))
  assert.ok(src.includes('await this._awaitPendingPersists()'))
})
await t('cost: summary exact, openrouter/apify split, unknown floor labelled', () => {
  const logs = [
    { stage: 'FULL_REWRITE', provider: 'openrouter', costUsd: 0.01, promptTokens: 1000, completionTokens: 500, usageStatus: 'reported', status: 'success' },
    { stage: 'SYNTHESIS', provider: 'openrouter', costUsd: 0.005, promptTokens: 800, completionTokens: 300, usageStatus: 'reported', status: 'success' },
    { stage: 'APIFY_STREAMING_SCRAPE', provider: 'apify', costUsd: 0.02, usageStatus: 'missing', status: 'success' },
    { stage: 'APIFY_ACTOR_SCRAPE', provider: 'apify', costUsd: null, usageStatus: 'missing', status: 'success' },
    { stage: 'ACTION_PLAN', provider: 'openrouter', costUsd: null, estimatedCostUsd: 0.003, promptTokens: 100, completionTokens: 50, usageStatus: 'reported', status: 'success' },
  ]
  const s = summarizeCostEntries(logs, { inrPerUsd: 94 })
  assert.equal(s.totalCostUsd, 0.035)
  assert.equal(s.openrouterCostUsd, 0.015)
  assert.equal(s.apifyCostUsd, 0.02)
  assert.equal(s.apifyUnknownCostCalls, 1)
  assert.ok(s.unknownCostCalls >= 2, 'unknown counted, total floor hai')
})

// ── 100-user simulated queue (Render limits: concurrency 4, depth 100) ──
await t('queue: 100 users FIFO, isolation, sab done, position truth', async () => {
  const q = new ReportJobQueue({ concurrency: 4, maxWaiting: 100, estJobSeconds: 90 })
  const done = [], started = []
  let maxRunning = 0
  const jobs = []
  for (let i = 0; i < 100; i++) {
    const id = `user-${i}`
    const admitted = q.enqueue(id, async () => {
      started.push(id)
      maxRunning = Math.max(maxRunning, q.stats().running)
      await sleep(5 + (i % 7))
      done.push(id) // har job sirf apna marker — cross-user leak check
    })
    assert.equal(admitted.accepted, true)
    if (i === 50) assert.ok(admitted.position >= 40, `position ${admitted.position} sach ke paas`)
    jobs.push(id)
  }
  // 101st..104th waiting cap: running 4 + waiting 96 = 100 admitted;
  // aur 4 waiting bharega, 105th reject Retry-After ke saath
  let rejected = null
  for (let i = 100; i < 110 && !rejected; i++) {
    const a = q.enqueue(`extra-${i}`, async () => { await sleep(5); done.push(`extra-${i}`) })
    if (!a.accepted) rejected = a
  }
  assert.ok(rejected && rejected.retryAfterSeconds >= 30, 'queue full = 429-class reject + Retry-After')
  const deadline = Date.now() + 15000
  while (q.stats().running + q.stats().waiting > 0 && Date.now() < deadline) await sleep(20)
  assert.equal(maxRunning, 4)
  assert.equal(new Set(done).size, done.length, 'koi job do baar nahi')
  assert.ok(jobs.every((j) => done.includes(j)), '100/100 users done')
  assert.deepEqual(started.slice(0, 4), jobs.slice(0, 4), 'FIFO start')
  const st = q.stats()
  assert.equal(st.metrics.failed, 0)
  console.log(`  queue sim: done=${done.length} rejectedFull=${st.metrics.rejectedFull} maxRunning=${maxRunning}`)
})
await t('queue: ek job fail = baaki 99 quality par asar nahi', async () => {
  const q = new ReportJobQueue({ concurrency: 4, maxWaiting: 100 })
  let done = 0
  for (let i = 0; i < 20; i++) {
    q.enqueue(`j${i}`, async () => { await sleep(2); if (i === 3) throw new Error('boom'); done++ })
  }
  const deadline = Date.now() + 5000
  while (q.stats().running + q.stats().waiting > 0 && Date.now() < deadline) await sleep(10)
  assert.equal(done, 19); assert.equal(q.stats().metrics.failed, 1)
})

console.log(`\nRound4: ${pass}/${pass + fail} = ${Math.round((pass / (pass + fail)) * 100)}% (referent: round4 checks)`)
process.exit(fail ? 1 : 0)
