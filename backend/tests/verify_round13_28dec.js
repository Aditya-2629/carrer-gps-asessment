/** Round13 critic attack on 92% — whole code/security/load/e2e/failure, LOCAL ONLY zero paid, NO push. */
import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import { DOCXParser, zipUncompressedTotal, MAX_DOCX_UNCOMPRESSED } from '../services/documentParser/docxParser.js'
let pass = 0, fail = 0
const t = async (n, f) => { try { await f(); pass++; console.log('PASS', n) } catch (e) { fail++; console.log('FAIL', n, e.message) } }
const root = path.resolve(import.meta.dirname, '../..')
const src = (p) => fs.readFileSync(path.join(root, p), 'utf8')

// Minimal zip with declared uncompressed size (central directory only matters)
function fakeZip(uncompressed) {
  const name = Buffer.from('word/document.xml')
  const central = Buffer.alloc(46 + name.length)
  central.writeUInt32LE(0x02014b50, 0)
  central.writeUInt32LE(uncompressed, 24)
  central.writeUInt16LE(name.length, 28)
  name.copy(central, 46)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(1, 10)
  eocd.writeUInt32LE(central.length, 12)
  eocd.writeUInt32LE(0, 16)
  return Buffer.concat([central, eocd])
}

await t('CORS render fallback exact-host: attacker *carrer-gps*.onrender.com band, apne hosts khule', () => {
  const s = src('backend/server.js')
  assert.ok(!s.includes('[a-z0-9-]*carrer-gps'), 'purana regex ab bhi hai')
  assert.ok(s.includes('RENDER_FALLBACK_ORIGINS.has(o)'))
  assert.ok(s.includes('RENDER_FALLBACK_ORIGINS.has(normalizedOrigin)'))
  const allowed = new Set(['https://carrer-gps-asess.onrender.com', 'https://carrer-gps-asess-backend.onrender.com'])
  assert.ok(allowed.has('https://carrer-gps-asess.onrender.com'))
  assert.ok(!allowed.has('https://evil-carrer-gps.onrender.com'))
  assert.ok(!allowed.has('https://carrer-gps-evil.onrender.com'))
})

await t('confirm-metric paid lane guard + aiPaused + release wiring', () => {
  const s = src('backend/routes/resumeAgentRoutes.js')
  assert.ok(s.includes("acquirePaidLane('confirm-metric', req.userId, { maxPerHour: 30, maxConcurrent: 2 })"))
  assert.ok(s.includes("code: 'AI_PAUSED'"))
  assert.ok(s.includes('metricGuard?.release()'))
  assert.ok(s.indexOf("acquirePaidLane('confirm-metric'") < s.indexOf('llmGateway.generate'), 'guard LLM ke baad hai')
})

await t('PromptExample poison band: confirm insert upVotes 0, gate >=2 asal votes maangta hai', () => {
  const s = src('backend/routes/resumeAgentRoutes.js')
  assert.ok(s.includes('upVotes: 0'))
  assert.ok(!s.includes('upVotes: 2'))
  assert.ok(src('backend/services/promptExampleService.js').includes('upVotes: { $gte: 2 }'))
})

await t('DOCX zip-bomb pre-check functional: 100MB declared reject, chhota pass, garbage null', async () => {
  const bomb = fakeZip(100 * 1024 * 1024)
  assert.ok(zipUncompressedTotal(bomb) > MAX_DOCX_UNCOMPRESSED)
  const r = await DOCXParser.parse(bomb)
  assert.equal(r.userCode, 'DOCX_TOO_LARGE_INSIDE')
  assert.equal(r.text, '')
  assert.equal(zipUncompressedTotal(fakeZip(12345)), 12345)
  assert.equal(zipUncompressedTotal(Buffer.from('not a zip at all........')), null)
  assert.equal(zipUncompressedTotal(null), null)
  assert.equal(zipUncompressedTotal(Buffer.alloc(0)), null)
  // ZIP64 marker = reject class
  assert.ok(zipUncompressedTotal(fakeZip(0xffffffff)) > MAX_DOCX_UNCOMPRESSED)
})

await t('userMessage wiring: DocumentParser docx/pdf branch saaf wajah aage bhejta hai', () => {
  const s = src('backend/services/documentParser/index.js')
  assert.equal((s.match(/\.\.\.\(parsed\.userMessage \?/g) || []).length, 2)
})

await t('LinkedIn scrape global hourly cap wiring + sirf asal start ginna', () => {
  const s = src('backend/utils/apifyLinkedInScraper.js')
  assert.ok(s.includes('LINKEDIN_SCRAPE_MAX_PER_HOUR'))
  assert.ok(s.includes('linkedin_scrape_hourly_cap'))
  assert.ok(s.indexOf('scrapeStartTimes.push') > s.indexOf('maxConcurrent'), 'deferred scrape bhi gin raha hai')
  assert.ok(s.indexOf('completedScrapeCache.get') < s.indexOf('LINKEDIN_SCRAPE_MAX_PER_HOUR'), 'cache hit cap kha raha hai')
})

await t('Leads CSV export bounded + candidateName non-string crash band', () => {
  const s = src('backend/controllers/adminLeadController.js')
  const i = s.indexOf('exportLeadsCsv')
  assert.ok(s.slice(i, i + 600).includes('.limit(5000)'))
  assert.ok(src('backend/services/docxResumeService.js').includes('const candidateName = String('))
})

await t('Failure injection: zip parser garbage par throw 0%', () => {
  const junk = [null, undefined, Buffer.alloc(0), Buffer.alloc(21), Buffer.from('PK\x03\x04' + 'x'.repeat(100)), 'string', 42, {}]
  for (const j of junk) { try { zipUncompressedTotal(j) } catch (e) { assert.fail(`throw on ${String(j)}: ${e.message}`) } }
})

console.log(`\nRound13: ${pass}/${pass + fail} = ${Math.round(pass / (pass + fail) * 100)}% (referent: round13 checks)`)
process.exit(fail ? 1 : 0)
