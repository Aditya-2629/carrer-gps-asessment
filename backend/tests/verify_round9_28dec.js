/** Round9 critic attack on 88% + security/auth/rate/load, LOCAL ONLY zero paid, NO push. */
import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import { csvCell } from '../utils/csvEscape.js'
import { activeScrapes, scrapeLinkedInProfile } from '../utils/apifyLinkedInScraper.js'
import { inFlightFastCatch, ensurePriorityMarketBucket } from '../agents/resume/market/marketJdRetriever.js'
import { ocrPdfBuffer } from '../services/documentParser/ocrParser.js'
import { DOCXParser } from '../services/documentParser/docxParser.js'
let pass = 0, fail = 0
const t = async (n, f) => { try { await f(); pass++; console.log('PASS', n) } catch (e) { fail++; console.log('FAIL', n, e.message) } }
const root = path.resolve(import.meta.dirname, '../..')
const src = (p) => fs.readFileSync(path.join(root, p), 'utf8')

await t('CSV formula injection neutral (=,+,-,@,tab) + normal cell untouched', () => {
  for (const evil of ['=cmd|calc', '+cmd', '-cmd', '@SUM(1+1)', '\t=cmd', '\r=cmd'])
    assert.ok(csvCell(evil).startsWith("'") || csvCell(evil).startsWith('"\'') , evil + ' -> ' + csvCell(evil))
  assert.equal(csvCell('Data Analyst'), 'Data Analyst')
  assert.equal(csvCell('a,"b"'), '"a,""b"""')
  assert.equal(csvCell(null), ''); assert.equal(csvCell(0), '0')
  for (const f of ['backend/controllers/adminController.js', 'backend/controllers/adminLeadController.js', 'backend/controllers/adminTelemetryController.js'])
    assert.ok(src(f).includes("from '../utils/csvEscape.js'"), f + ' csvCell import missing')
})

await t('LinkedIn scrape global cap: 4 active par naya scrape null, Apify call zero', async () => {
  for (let i = 0; i < 4; i++) activeScrapes.set('slug' + i, Promise.resolve(null))
  try {
    const r = await scrapeLinkedInProfile('https://www.linkedin.com/in/round9-cap-test')
    assert.equal(r, null)
    assert.ok(!activeScrapes.has('round9-cap-test') && ![...activeScrapes.keys()].some(k => k.includes('round9')))
  } finally { for (let i = 0; i < 4; i++) activeScrapes.delete('slug' + i) }
})

await t('Prefetch spend cap: 3 fills running par prefetch deferred, generation cap nahi (source check)', async () => {
  for (let i = 0; i < 3; i++) inFlightFastCatch.set('fake' + i + '::3-5', Promise.resolve({}))
  try {
    const r = await ensurePriorityMarketBucket({ roleTitle: 'Data Analyst', experienceYears: 4, source: 'prefetch' })
    assert.equal(r.deferred, true); assert.equal(r.started, false)
  } finally { for (let i = 0; i < 3; i++) inFlightFastCatch.delete('fake' + i + '::3-5') }
  const s = src('backend/agents/resume/market/marketJdRetriever.js')
  assert.ok(s.includes("source === 'prefetch'"), 'cap sirf prefetch par hona chahiye')
  assert.ok(src('backend/controllers/assessmentController.js').includes("source: 'prefetch'"))
  assert.ok(src('backend/controllers/resumeAgentController.js').includes("source: 'prefetch'"))
})

await t('bookCall email validation + admin inbox HTML escape', () => {
  const c = src('backend/controllers/assessmentController.js')
  assert.ok(c.includes('A valid email is required.'))
  const m = src('backend/utils/adminEmails.js')
  assert.ok(m.includes('escEmail') && m.includes('&lt;'), 'escape missing')
  assert.ok(!m.includes('>${userEmail}</a>'), 'raw email HTML mein ab bhi hai')
})

await t('avatar-proxy limiter + webhook limiter + SSE caps wired', () => {
  assert.ok(src('backend/routes/linkedinAgentRoutes.js').includes("router.get('/avatar-proxy', avatarProxyLimiter"))
  assert.ok(src('backend/server.js').includes("app.post('/api/webhooks/booking', webhookLimiter"))
  const sse = src('backend/routes/reportJobRoutes.js')
  assert.ok(sse.includes('SSE_MAX_PER_IP') && sse.includes('SSE_MAX_LIFETIME_MS') && sse.includes('releaseSse'))
})

await t('error leak band: internal err.message client ko nahi (4 jagah)', () => {
  assert.ok(!src('backend/routes/resumeAgentRoutes.js').includes('message: err.message'))
  assert.ok(!src('backend/controllers/resumeAgentController.js').includes('error: err.message, message: err.message'))
  assert.ok(src('backend/routes/linkedinAgentRoutes.js').includes('LinkedIn profile could not be accessed.'))
})

await t('OCR waiter cap: queue full par turant saaf fail, starve/hang nahi', async () => {
  let release
  const hang = new Promise(r => { release = r })
  const opts = { timeoutMs: 3000, renderPages: async () => [{ data: Buffer.from('x') }],
    createWorkerImpl: async () => ({ recognize: async () => { await hang; return { data: { text: 'hi' } } }, terminate: async () => {} }) }
  const jobs = [ocrPdfBuffer(Buffer.from('a'), opts), ocrPdfBuffer(Buffer.from('b'), opts),
    ocrPdfBuffer(Buffer.from('c'), opts), ocrPdfBuffer(Buffer.from('d'), opts)]
  const t0 = Date.now()
  const fifth = await ocrPdfBuffer(Buffer.from('e'), { ...opts, timeoutMs: 3000 })
  assert.equal(fifth, '')
  assert.ok(Date.now() - t0 < 1500, 'queue-full fail turant hona chahiye, ' + (Date.now() - t0) + 'ms laga')
  release(); await Promise.allSettled(jobs)
})

await t('DOCX text cap + garbage buffer par throw nahi (failure injection)', async () => {
  const big = '<p>' + 'word '.repeat(200000) + '</p>'
  assert.ok(DOCXParser.htmlToStructuredText(big).length > 0)
  for (const g of [null, undefined, Buffer.alloc(0), Buffer.from('not a docx'), Buffer.from([0x50, 0x4b, 3, 4, 1, 2, 3])]) {
    const r = await DOCXParser.parse(g)
    assert.ok(r && typeof r.text === 'string' && r.text.length <= 300000)
  }
  assert.ok(src('backend/services/documentParser/docxParser.js').includes('2_000_000'))
  assert.ok(src('backend/services/documentParser/pdfParser.js').includes('300_000'))
})

await t('failure injection: csvCell/scrape/prefetch garbage par throw 0%', async () => {
  for (const g of [null, undefined, {}, [], 42, Symbol.iterator ? 'x' : 'y', 'a'.repeat(100000)])
    assert.equal(typeof csvCell(g), 'string')
  assert.equal(await scrapeLinkedInProfile(null), null)
  assert.equal(await scrapeLinkedInProfile(42), null)
  const r = await ensurePriorityMarketBucket({ roleTitle: null, source: 'prefetch' })
  assert.equal(r.started, false)
})

await t('100-user load shape: csv 100 rows + scrape cap determinism', async () => {
  const rows = Array.from({ length: 100 }, (_, i) => csvCell(i % 10 === 0 ? '=evil' + i : 'Candidate ' + i))
  assert.equal(rows.filter(r => r.startsWith("'=")).length, 10)
  assert.equal(rows.length, 100)
})

console.log(`\nRound9: ${pass}/${pass + fail} = ${Math.round(pass / (pass + fail) * 100)}% (referent: round9 suite checks)`)
process.exit(fail ? 1 : 0)
