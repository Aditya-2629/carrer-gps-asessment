import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { getCareerHealthAxes } from '../../src/lib/reportMetrics.js'
import { renderCareerReportPdfBuffer } from '../utils/renderCareerReportPdf.js'
import { computeShipGate } from '../agents/resume/validation/guardHardening.js'
import { condenseVerboseBullet, evaluateShippedHardGate } from '../utils/canonicalShippedSchema.js'
import { buildPreviewEmailContent } from '../utils/adminEmails.js'
import { resolveAdminBottleneckText, UNKNOWN_FUNNEL_BOTTLENECK_MSG } from '../controllers/adminLeadController.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
console.log('=== STEP 4 LIVE CRASH & BLOCKING SHIPGATE PROOF (LOCAL, Rs 0) ===\n')

// ---------------------------------------------------------------------------
// 1. getCareerHealthAxes + real PDF buffer with missing matchedInExperience,
//    all-IDK funnel, skipLinkedin=true, phoneSkipped=true
// ---------------------------------------------------------------------------
const crashShape = {
  skipLinkedin: true,
  linkedinSectionOmitted: true,
  phoneSkipped: true,
  reportUnlocked: false,
  candidateName: 'Riya',
  targetRole: 'Supply Chain Analyst',
  user_answers: {
    name: 'Riya',
    targetRole: 'Supply Chain Analyst',
    skipLinkedin: true,
    phoneSkipped: true,
    applications90dBand: 'not_sure',
    funnel90d: {
      applications90d: null,
      recruiterScreens: null,
      assessments: null,
      aiInterviews: null,
      technicalRounds: null,
      finalRounds: null,
      offers: null,
    },
  },
  // Exact trigger for reading 'length': missingFromResume has items while matchedInExperience is undefined!
  keywordAlignment: {
    missingFromResume: ['SQL', 'Python', 'Tableau'],
    matchedInExperience: undefined,
  },
  resume_agent: {
    dashboard: {
      grades: null,
      quantification: { totalBullets: 0, quantifiedBullets: 0 },
    },
  },
  canonicalNumbers: { overallScore: null, pillars: { resume25: 18, linkedin25: null, outbound25: null, interview25: null } },
}

const health = getCareerHealthAxes(crashShape)
assert.ok(Array.isArray(health.axes) && health.axes.length === 6, 'getCareerHealthAxes must return 6 axes safely')
const marketAxis = health.axes.find((a) => a.key === 'market')
assert.equal(marketAxis?.current, null, `Expected market axis=null (honest, never fake 0%) when matchedInExperience is undefined, got ${marketAxis?.current}`)
const liAxis = health.axes.find((a) => a.key === 'positioning')
assert.equal(liAxis?.current, null, 'LinkedIn axis must be null when skipLinkedin=true')
console.log(`PASS (1a): getCareerHealthAxes safe on undefined matchedInExperience + all-IDK + skipLinkedin (market=${marketAxis.current}, linkedin=${liAxis.current})`)

// Ensure PDF cache bundle rebuilds with patched src/lib/reportMetrics.js
const cacheBundle = path.resolve(__dirname, '../.cache/career-report-pdf.mjs')
try { if (fs.existsSync(cacheBundle)) fs.unlinkSync(cacheBundle) } catch (_) {}

const pdfBuf = await renderCareerReportPdfBuffer(crashShape)
assert.ok(Buffer.isBuffer(pdfBuf) && pdfBuf.length > 500, 'PDF buffer must be valid')
assert.equal(pdfBuf.subarray(0, 5).toString('ascii'), '%PDF-', 'PDF buffer must start with %PDF-')
console.log(`PASS (1b): renderCareerReportPdfBuffer succeeded on crash shape (${pdfBuf.length} bytes, zero 'length'/'props' crash)`)

// ---------------------------------------------------------------------------
// 2. True blocking shipGate on 35w and 33w bullets (NEVER blocked=false with codeErrors > 0)
// ---------------------------------------------------------------------------
const bullet35 = 'Managed cross-functional warehouse inventory optimization programs across multiple regional facilities coordinating procurement analysts planning supervisors logistics coordinators vendor partners and executive stakeholders to improve weekly order fulfillment accuracy metrics and reduce backorder escalation volume consistently.'
const bullet33 = 'Developed automated executive reporting dashboards combining procurement schedules warehouse capacity metrics supplier lead times freight costs and inventory turnover data for weekly leadership reviews across regional distribution centers supporting continuous operational improvement initiatives.'
assert.ok(bullet35.split(/\s+/).length >= 35, `Expected >= 35w, got ${bullet35.split(/\s+/).length}`)
assert.ok(bullet33.split(/\s+/).length >= 33, `Expected >= 33w, got ${bullet33.split(/\s+/).length}`)

const gateWithErrors = computeShipGate({
  codeErrors: [
    { type: 'verbose_bullet', severity: 'error', bulletId: 'exp_0_b0' },
    { type: 'verbose_bullet', severity: 'error', bulletId: 'exp_0_b1' },
  ],
  repairAttempted: true,
})
assert.equal(gateWithErrors.blocked, true, 'computeShipGate MUST return blocked=true when unresolved codeErrors > 0')
assert.equal(gateWithErrors.unresolvedCodeErrorCount, 2)
assert.equal(gateWithErrors.resumeHeld, true)

const condensed35 = condenseVerboseBullet(bullet35, 32)
const condensed33 = condenseVerboseBullet(bullet33, 32)
assert.ok(condensed35.split(/\s+/).length <= 32, `condensed35 > 32w: ${condensed35.split(/\s+/).length}`)
assert.ok(condensed33.split(/\s+/).length <= 32, `condensed33 > 32w: ${condensed33.split(/\s+/).length}`)
const raw35Gate = evaluateShippedHardGate([{ bulletId: 'b35', text: bullet35, original: bullet35 }], 'ok')
assert.equal(raw35Gate.blocked, true, 'evaluateShippedHardGate MUST block uncondensed 35w bullet')
console.log(`PASS (2): computeShipGate blocked=true on codeErrors=2; condensed 35w->${condensed35.split(/\s+/).length}w, 33w->${condensed33.split(/\s+/).length}w`)

// ---------------------------------------------------------------------------
// 3. Preview Email attachment claim honesty (hasPdfAttachment: false)
// ---------------------------------------------------------------------------
const emailNoPdf = buildPreviewEmailContent({
  user: { _id: '507f1f77bcf86cd799439011', email: 'a@b.com', answers: crashShape.user_answers, resumeJson: {} },
  aiReport: crashShape,
  hasPdfAttachment: false,
})
assert.ok(!/attached to this email/i.test(emailNoPdf.html), 'Email HTML MUST NOT claim PDF is attached when hasPdfAttachment=false')
assert.ok(!/pdf is attached/i.test(emailNoPdf.text), 'Email text MUST NOT claim PDF is attached when hasPdfAttachment=false')
assert.ok(/view your executive preview online/i.test(emailNoPdf.text), 'Email text should direct user to online preview link')

const emailWithPdf = buildPreviewEmailContent({
  user: { _id: '507f1f77bcf86cd799439011', email: 'a@b.com', answers: crashShape.user_answers, resumeJson: {} },
  aiReport: crashShape,
  hasPdfAttachment: true,
})
assert.ok(/attached to this email/i.test(emailWithPdf.html), 'Email HTML SHOULD mention attached PDF when hasPdfAttachment=true')
console.log('PASS (3): Email attachment claim honest (absent when hasPdfAttachment=false, present when true)')

// ---------------------------------------------------------------------------
// 4. Admin bottleneck parity on isFunnelUnknown
// ---------------------------------------------------------------------------
const adminBn = resolveAdminBottleneckText(
  crashShape.user_answers,
  'Application stage — unstructured Easy Apply outreach causing low callbacks',
)
assert.equal(adminBn, UNKNOWN_FUNNEL_BOTTLENECK_MSG, `Admin bottleneck leaked unverified funnel claim: ${adminBn}`)
assert.ok(!/easy apply/i.test(adminBn), 'Admin bottleneck must NOT mention Easy Apply when funnel is unknown')
assert.equal(emailNoPdf.meta.bottleneckHeadline, adminBn, 'Admin dossier and Preview Email bottleneck copy must match identically')
console.log(`PASS (4): Admin bottleneck parity verified ("${adminBn}")`)

console.log('\n=== ALL STEP 4 CHECKS PASSED (Rs 0) ===')
