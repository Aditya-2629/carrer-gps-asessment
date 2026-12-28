/**
 * Sprint 3 P1 Verification Suite — STUB / LOCAL ONLY (ZERO paid API calls)
 *
 * Tests all 5 Sprint 3 invariants:
 *  (a) JD bucket at 50 triggers top-up (bucketNeedsFullEnrichment === true); scheduler no-op fixed.
 *  (b) JD downgrade attempt (100 -> 6) is REJECTED and keeps 100.
 *  (c) phase5CostCapGuard reserves cost for parallel calls (cannot overshoot Rs 12) +
 *      refuses unknown non-free cost = 0 + wired on all bypass lanes.
 *  (d) Candidate PDF & DOCX audit: zero Inter, Q4 Option B margins (0.55–0.65in),
 *      line spacing (1.12–1.18), body 10–10.5pt, Certifications bold runs = 0.
 *  (e) Secondary redactReportAsync callers forward teaserVisiblePercent +
 *      RoadmapTimeline dead fallbacks removed + mascot index has zero missing imports.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import zlib from 'node:zlib'

function readZipEntryUtf8(zipBuf, targetName) {
  // Minimal pure-Node ZIP reader (zero external deps)
  let offset = 0
  while (offset + 30 <= zipBuf.length) {
    if (zipBuf.readUInt32LE(offset) !== 0x04034b50) break
    const method = zipBuf.readUInt16LE(offset + 8)
    const compSize = zipBuf.readUInt32LE(offset + 18)
    const nameLen = zipBuf.readUInt16LE(offset + 26)
    const extraLen = zipBuf.readUInt16LE(offset + 28)
    const name = zipBuf.subarray(offset + 30, offset + 30 + nameLen).toString('utf8')
    const dataStart = offset + 30 + nameLen + extraLen
    const flags = zipBuf.readUInt16LE(offset + 6)
    if (name === targetName) {
      if (compSize > 0) {
        const comp = zipBuf.subarray(dataStart, dataStart + compSize)
        return (method === 8 ? zlib.inflateRawSync(comp) : comp).toString('utf8')
      }
    }
    if (compSize === 0 && (flags & 0x08)) {
      // Data descriptor fallback: scan for central directory match
      break
    }
    offset = dataStart + compSize
  }
  // Central directory fallback (handles streaming ZIPs with data descriptor flag 0x08)
  const eocdSig = 0x06054b50
  let eocd = -1
  for (let i = zipBuf.length - 22; i >= Math.max(0, zipBuf.length - 65558); i--) {
    if (zipBuf.readUInt32LE(i) === eocdSig) { eocd = i; break }
  }
  if (eocd < 0) return ''
  const cdOffset = zipBuf.readUInt32LE(eocd + 16)
  const cdCount = zipBuf.readUInt16LE(eocd + 10)
  let p = cdOffset
  for (let i = 0; i < cdCount && p + 46 <= zipBuf.length; i++) {
    if (zipBuf.readUInt32LE(p) !== 0x02014b50) break
    const method = zipBuf.readUInt16LE(p + 10)
    const compSize = zipBuf.readUInt32LE(p + 20)
    const nameLen = zipBuf.readUInt16LE(p + 28)
    const extraLen = zipBuf.readUInt16LE(p + 30)
    const commentLen = zipBuf.readUInt16LE(p + 32)
    const localOff = zipBuf.readUInt32LE(p + 42)
    const name = zipBuf.subarray(p + 46, p + 46 + nameLen).toString('utf8')
    if (name === targetName) {
      const lNameLen = zipBuf.readUInt16LE(localOff + 26)
      const lExtraLen = zipBuf.readUInt16LE(localOff + 28)
      const start = localOff + 30 + lNameLen + lExtraLen
      const comp = zipBuf.subarray(start, start + compSize)
      return (method === 8 ? zlib.inflateRawSync(comp) : comp).toString('utf8')
    }
    p += 46 + nameLen + extraLen + commentLen
  }
  return ''
}

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '../..')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

let passed = 0
let failed = 0
async function test(name, fn) {
  try {
    await fn()
    passed += 1
    console.log(`PASS: ${name}`)
  } catch (err) {
    failed += 1
    console.error(`FAIL: ${name}\n  -> ${err?.message || err}`)
  }
}

console.log('=== Sprint 3 P1 Verification (STUB / LOCAL ONLY — 0 paid API calls) ===')

// (a) JD bucket 35-99 top-up
await test('(a) JD bucket at 50 triggers top-up & scheduler no-op removed', async () => {
  const { bucketNeedsFullEnrichment, JD_TARGET_COUNT } = await import('../jobs/marketJd/marketAutoScheduler.js')
  assert.equal(JD_TARGET_COUNT, 100)
  assert.equal(bucketNeedsFullEnrichment({ jobCount: 50, needsFullEnrichment: false, lastSuccessfulRefreshAt: new Date() }), true)
  assert.equal(bucketNeedsFullEnrichment({ jobCount: 99, needsFullEnrichment: false, lastSuccessfulRefreshAt: new Date() }), true)
  assert.equal(bucketNeedsFullEnrichment({ jobCount: 100, needsFullEnrichment: false, lastSuccessfulRefreshAt: new Date() }), false)
  assert.equal(bucketNeedsFullEnrichment({ jobCount: 100, needsFullEnrichment: false, lastSuccessfulRefreshAt: new Date(Date.now() - 40 * 86400 * 1000) }), true)

  const jobsSrc = read('backend/jobs/marketJd/marketJdJobs.js')
  assert.ok(!jobsSrc.includes("reason: 'SINGLE_SCRAPE_ARCHITECTURE'"), 'runDetachedBackgroundScrape no-op must be replaced')
  assert.ok(jobsSrc.includes("executeBucketRefresh(bucketKey, { source: 'top_up_enrichment'"), 'runDetachedBackgroundScrape must delegate to executeBucketRefresh')

  const schedSrc = read('backend/jobs/marketJd/marketAutoScheduler.js')
  assert.ok(!schedSrc.includes('{ jobCount: { $gte: 8, $lt: 45 } }'), 'scheduler must not stop at 45 JDs')
  assert.ok(schedSrc.includes('{ jobCount: { $lt: JD_TARGET_COUNT } }'), 'scheduler must target < 100 JDs')
})

// (b) JD downgrade guard
await test('(b) JD downgrade attempt (100 -> 6) is REJECTED and preserves 100', async () => {
  const { shouldRejectBucketDowngrade } = await import('../jobs/marketJd/marketJdJobs.js')
  const blocked = shouldRejectBucketDowngrade(100, 6)
  assert.equal(blocked.rejected, true)
  assert.equal(blocked.reason, 'downgrade_blocked:100_to_6')
  assert.equal(shouldRejectBucketDowngrade(50, 100).rejected, false)
  assert.equal(shouldRejectBucketDowngrade(10, 6).rejected, false)

  const jobsSrc = read('backend/jobs/marketJd/marketJdJobs.js')
  const matches = jobsSrc.match(/DOWNGRADE REJECTED/g) || []
  assert.ok(matches.length >= 2, `expected downgrade rejection log in both refresh and save paths, found ${matches.length}`)
})

// (c) Cap guard: parallel reservation + unknown cost != 0 + bypass lanes wired
await test('(c) phase5CostCapGuard prevents parallel overshoot & refuses unknown cost = 0', async () => {
  const { createPhase5Ledger, CostCapExceededError } = await import('../utils/phase5CostCapGuard.js')
  const ledger = createPhase5Ledger({ capInr: 12, usdToInr: 94 })

  // Unknown cost on paid model MUST NOT record as 0
  const unknownEntry = ledger.recordCall({
    lane: 'test_unknown',
    model: 'openai/gpt-oss-120b',
    costUsd: null,
    maxTokens: 2048,
  })
  assert.ok(unknownEntry.costUsd > 0, `unknown non-free cost must be > 0, got ${unknownEntry.costUsd}`)
  assert.equal(unknownEntry.costEstimated, true)
  assert.equal(unknownEntry.costSource, 'conservative_fallback_estimate')

  // Free model records 0 honestly
  const freeEntry = ledger.recordCall({
    lane: 'test_free',
    model: 'nvidia/nemotron-3-super:free',
    costUsd: null,
  })
  assert.equal(freeEntry.costUsd, 0)
  assert.equal(freeEntry.costSource, 'free_tier')

  // Parallel reservation prevents overshoot of Rs 12
  const rLedger = createPhase5Ledger({ capInr: 12, usdToInr: 94 })
  const r1 = rLedger.reserveCost({ lane: 'p1', model: 'openai/gpt-oss-120b', projectedUsd: 0.08 }) // Rs 7.52
  assert.ok(r1.reservationId)
  assert.equal(rLedger.getInFlightCount(), 1)
  assert.throws(
    () => rLedger.reserveCost({ lane: 'p2', model: 'openai/gpt-oss-120b', projectedUsd: 0.08 }),
    (err) => err instanceof CostCapExceededError && err.code === 'COST_CAP_EXCEEDED',
    'concurrent second reservation must abort before overshooting Rs 12'
  )
  // After first settles cheaply ($0.02 = Rs 1.88), second reservation succeeds
  rLedger.recordCall({ lane: 'p1', model: 'openai/gpt-oss-120b', costUsd: 0.02, reservationId: r1.reservationId })
  assert.equal(rLedger.getInFlightCount(), 0)
  const r2 = rLedger.reserveCost({ lane: 'p2', model: 'openai/gpt-oss-120b', projectedUsd: 0.08 })
  assert.ok(r2.reservationId)
  rLedger.releaseReservation(r2.reservationId)
  assert.equal(rLedger.getInFlightCount(), 0)

  // Verify ALL bypass lanes import & call reserveLiveCostCap
  for (const rel of [
    'backend/ai/gateway/openrouterProvider.js',
    'backend/controllers/chatController.js',
    'backend/agents/linkedin/jevDiscrepancyClassifier.js',
    'backend/agents/resume/market/jevDecisionClassifier.js',
    'backend/agents/resume/scoring/jevBulletTriager.js',
    'backend/agents/resume/scoring/jevChatIntentClassifier.js',
  ]) {
    const src = read(rel)
    assert.ok(src.includes('reserveLiveCostCap'), `${rel} must call reserveLiveCostCap`)
    assert.ok(src.includes('releaseLiveCostReservation'), `${rel} must call releaseLiveCostReservation`)
  }
})

// (d) Candidate PDF & DOCX Q4 Option B parity
await test('(d) Candidate PDF & DOCX comply with Q4 Option B (no Inter, margins, spacing, 0 cert bold)', async () => {
  const { renderCandidateResumePdf } = await import('../utils/renderCandidateResumePdf.js')
  const { buildAtsTailoredDocx } = await import('../services/docxResumeService.js')

  const sampleResume = {
    name: 'Test Candidate',
    headline: 'Senior Software Engineer | Python, AWS',
    contact: { location: 'Austin, TX', phone: '555-0100', email: 'test@example.com', linkedin: 'linkedin.com/in/test' },
    summary: 'Software Engineer with 5+ years building distributed APIs in Python and AWS.',
    roles: [{
      title: 'Senior Software Engineer',
      company: 'Acme Corp',
      dates: '2022 – Present',
      bullets: ['Built distributed ingestion service in Python and AWS reducing latency by 35% across 120K requests.'],
    }],
    skillsLines: [{ category: 'Languages & Cloud', names: ['Python', 'AWS', 'SQL'] }],
    education: [{ degree: 'B.S. Computer Science', school: 'State University', dates: '2018 – 2022' }],
    certifications: [{ name: 'AWS Certified Solutions Architect', issuer: 'Amazon', year: '2025' }],
  }

  const { buffer: pdfBuf, audit } = await renderCandidateResumePdf(sampleResume)
  assert.ok(pdfBuf.length > 500)
  assert.equal(audit.font, 'Helvetica')
  assert.equal(audit.hasInter, false)
  assert.ok(audit.marginIn >= 0.55 && audit.marginIn <= 0.65, `PDF marginIn ${audit.marginIn} out of 0.55-0.65`)
  assert.ok(audit.lineSpacing >= 1.12 && audit.lineSpacing <= 1.18, `PDF lineSpacing ${audit.lineSpacing} out of 1.12-1.18`)
  assert.ok(audit.bodySizePt >= 10 && audit.bodySizePt <= 10.5, `PDF bodySizePt ${audit.bodySizePt} out of 10-10.5`)
  assert.equal(audit.certBoldRuns, 0, 'PDF Certifications must have 0 bold runs')
  const pdfLatin = pdfBuf.toString('latin1')
  assert.ok(!/\/BaseFont\s*\/Inter/i.test(pdfLatin), 'PDF must not embed Inter font')

  const docxRes = await buildAtsTailoredDocx({
    candidate_name: sampleResume.name,
    target_role: 'Senior Software Engineer',
    headline: sampleResume.headline,
    contact: sampleResume.contact,
    summary: sampleResume.summary,
    experiences: [{ role: 'Senior Software Engineer', company: 'Acme Corp', dates: '2022 – Present', bullets: sampleResume.roles[0].bullets }],
    skills: ['Python', 'AWS', 'SQL'],
    education: sampleResume.education,
    certifications: sampleResume.certifications,
  })
  const docxBuf = Buffer.isBuffer(docxRes) ? docxRes : docxRes?.buffer
  assert.ok(Buffer.isBuffer(docxBuf) && docxBuf.length > 1000, 'DOCX buffer must be generated')
  const docXml = readZipEntryUtf8(docxBuf, 'word/document.xml')
  assert.ok(docXml.includes('Calibri'), 'DOCX must use Calibri')
  assert.ok(!/w:ascii="Inter"/i.test(docXml), 'DOCX must not use Inter')
  const stylesXml = readZipEntryUtf8(docxBuf, 'word/styles.xml')
  assert.ok(/w:line="27[0-9]|w:line="28[0-3]/.test(stylesXml), 'DOCX default line spacing must be in 1.12-1.18 (270-283)')
  // Check Certifications section has zero <w:b/> bold runs
  const certIdx = docXml.indexOf('CERTIFICATIONS')
  assert.ok(certIdx > 0, 'DOCX must contain CERTIFICATIONS section')
  const certTail = docXml.slice(certIdx + 'CERTIFICATIONS'.length)
  const afterCertHeader = certTail.slice(certTail.indexOf('</w:p>') + 6)
  assert.ok(!/<w:b\s*\/>|<w:b\s+w:val="true"/i.test(afterCertHeader), 'DOCX Certifications must have 0 bold runs')
})

// (e) Secondary redactReportAsync callers + RoadmapTimeline cleanup + mascot index
await test('(e) Secondary redactReportAsync callers forward teaserVisiblePercent + cleanups', () => {
  for (const rel of [
    'backend/controllers/assessmentController.js',
    'backend/controllers/chatController.js',
    'backend/controllers/otpController.js',
  ]) {
    const src = read(rel)
    const idxs = [...src.matchAll(/redactReportAsync\(/g)].map((m) => m.index)
    assert.ok(idxs.length > 0, `${rel} must have redactReportAsync calls`)
    for (const start of idxs) {
      let depth = 0
      let end = start + 'redactReportAsync('.length - 1
      for (let i = end; i < src.length; i++) {
        if (src[i] === '(') depth += 1
        else if (src[i] === ')') {
          depth -= 1
          if (depth === 0) { end = i + 1; break }
        }
      }
      const callText = src.slice(start, end)
      assert.ok(callText.includes('teaserVisiblePercent'), `${rel} call missing teaserVisiblePercent: ${callText.slice(0, 140)}`)
    }
  }

  const rt = read('src/components/report/RoadmapTimeline.jsx')
  assert.ok(!rt.includes('getFallbackSevenDayPlan'), 'RoadmapTimeline must not declare dead getFallbackSevenDayPlan')
  assert.ok(!rt.includes('let phase30, phase60, phase90'), 'RoadmapTimeline must not declare dead phase30/60/90')

  const mascot = read('src/assets/mascot/index.js')
  assert.ok(!mascot.includes("from './mascot_"), 'mascot/index.js must not import missing local mascot_*.webp files')
  const refs = [...mascot.matchAll(/'\/mascot\/posters\/([^']+)'/g)].map((m) => m[1])
  assert.ok(refs.length >= 12, 'mascot/index.js must reference real poster assets')
  for (const file of new Set(refs)) {
    assert.ok(fs.existsSync(path.join(ROOT, 'public/mascot/posters', file)), `missing poster file: ${file}`)
  }
})

console.log(`\nSummary: ${passed} passed, ${failed} failed (STUB / LOCAL ONLY — 0 paid API calls)`)
process.exit(failed > 0 ? 1 : 0)
