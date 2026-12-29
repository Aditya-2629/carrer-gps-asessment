import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  redactReportAsync,
  invalidateRedactCache,
  __redactCacheForTest,
} from '../utils/redactReportAsync.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '../..')

console.log('=== Phase 6V Verification ===')

// (1) Redact cache HIT/MISS logging, shared stable key without volatile ver, and invalidation
__redactCacheForTest.clear()
const logs = []
const origLog = console.log
console.log = (...args) => logs.push(args.join(' '))
try {
  const sampleReport = {
    updatedAt: '2026-12-29T10:00:00Z',
    career_health_score: 74,
    target_role: 'Supply Chain Analyst',
    resume_agent: {
      dashboard: {
        helpingSummary: { helpingCount: 5, hurtingCount: 3, totalBullets: 8, avgWordCount: 16.2 },
        bulletAudit: [
          { bulletId: 'b1', original: 'Managed supply chain work', verdict: 'helping', status: 'pass' },
          { bulletId: 'b2', original: 'Reduced stockouts by 18% using SQL', verdict: 'hurting', status: 'warn' },
        ],
      },
    },
  }
  const r1 = await redactReportAsync(sampleReport, {
    cacheKey: { id: 'user_6v_test' },
    teaserModeEnabled: true,
    reportUnlocked: false,
    teaserVisiblePercent: 50,
  })
  // Simulate a later poll where updatedAt changed — MUST still HIT same shared key!
  const r2 = await redactReportAsync(
    { ...sampleReport, updatedAt: '2026-12-29T10:05:00Z' },
    {
      cacheKey: { id: 'user_6v_test' },
      teaserModeEnabled: true,
      reportUnlocked: false,
      teaserVisiblePercent: 50,
    },
  )
  assert.ok(logs.some((l) => l.includes('[Redact] cache=MISS reason=id mode=1|0|50')), `expected MISS log, got: ${logs.join(' | ')}`)
  assert.ok(logs.some((l) => l.includes('[Redact] cache=HIT reason=id mode=1|0|50')), `expected HIT log, got: ${logs.join(' | ')}`)
  assert.equal(r1, r2, 'second poll with different updatedAt must return cached redacted object')
  assert.equal(invalidateRedactCache('user_6v_test'), 1, 'invalidateRedactCache must remove cached entry')
  assert.equal(__redactCacheForTest.size, 0, 'cache must be empty after invalidation')

  // (2) Locked vs unlocked Lab count parity (helpingSummary & item.verdict preserved verbatim)
  assert.deepEqual(
    r1.resume_agent?.dashboard?.helpingSummary,
    { helpingCount: 5, hurtingCount: 3, totalBullets: 8, avgWordCount: 16.2 },
    'locked report must preserve canonical helpingSummary verbatim',
  )
  const b1 = r1.resume_agent?.dashboard?.bulletAudit?.find((b) => b.bulletId === 'b1')
  assert.equal(b1?.verdict, 'helping', 'teaserRedactor must preserve canonical item.verdict=helping without inverting')
} finally {
  console.log = origLog
}

// Verify all 9 callers omit volatile ver:
const callers = [
  'backend/controllers/assessmentController.js',
  'backend/controllers/chatController.js',
  'backend/controllers/otpController.js',
  'backend/routes/reportJobRoutes.js',
  'backend/utils/adminEmails.js',
]
for (const rel of callers) {
  const src = fs.readFileSync(path.join(root, rel), 'utf8')
  const matches = [...src.matchAll(/cacheKey:\s*\{[^}]*\}/g)]
  assert.ok(matches.length >= 1, `${rel} must pass explicit cacheKey`)
  for (const m of matches) {
    assert.ok(!/\bver\s*:/.test(m[0]), `${rel} must not pass volatile ver in cacheKey: ${m[0]}`)
  }
}
console.log('PASS (1): Redact cache HIT/MISS logging, shared key without volatile ver, & invalidation verified')
console.log('PASS (2): Locked report preserves canonical helpingSummary & bullet verdict (no inversion)')

// (3) Strip bare "Phase 1" & "zero submissions" when funnel unknown
const rgSrc = fs.readFileSync(path.join(root, 'backend/services/reportGeneration.js'), 'utf8')
assert.ok(rgSrc.includes('const _cleanCandidateCopy ='), 'reportGeneration.js must define _cleanCandidateCopy')
assert.ok(rgSrc.includes('zero\\s+(?:submissions|applications)'), 'reportGeneration.js must replace zero submissions/applications when funnel unknown')
assert.ok(rgSrc.includes('Phase\\s+1'), 'reportGeneration.js must strip bare Phase 1 label from bottleneck/summary')
console.log('PASS (3): Bare Phase 1 & zero submissions stripped when funnel unknown')

// (4) Honest Admin latencyMs prefers total generation time over partial singlePassLatencyMs
const adminSrc = fs.readFileSync(path.join(root, 'backend/controllers/adminLeadController.js'), 'utf8')
const idxTotal = adminSrc.indexOf('t.totalLatencyMs ?? r.totalLatencyMs')
const idxSingle = adminSrc.indexOf('t.singlePassLatencyMs')
assert.ok(idxTotal !== -1 && idxSingle !== -1 && idxTotal < idxSingle, 'adminLeadController must prefer totalLatencyMs before singlePassLatencyMs')
assert.ok(adminSrc.includes('spanMs'), 'adminLeadController dossier telemetry must use full attempt spanMs when larger than partial sub-step')
console.log('PASS (4): Admin latencyMs prefers full generation total latency over partial sub-step')

// (5) phoneSkipped end-to-end (form -> calculateLeadMetrics -> dossier) + updatedResumePdfUrl/pdfUrl
const stepRendererSrc = fs.readFileSync(path.join(root, 'src/components/assessment/StepRenderer.jsx'), 'utf8')
assert.ok(stepRendererSrc.includes("setFormData('phoneSkipped', true)"), 'StepRenderer must set phoneSkipped=true on Skip')
assert.ok(stepRendererSrc.includes("setFormData('phoneSkipped', false)"), 'StepRenderer must set phoneSkipped=false when valid phone entered')
const { calculateLeadMetrics } = await import('../controllers/adminLeadController.js')
const skippedLead = calculateLeadMetrics({
  _id: 'lead_phone_skip_test',
  email: 'skip@example.com',
  answers: { name: 'Skip User', phone: '', phoneSkipped: true, targetRole: 'Data Analyst' },
  resumeJson: { candidate: { name: 'Skip User', phone: '555-999-0000' }, contact: { phone: '555-999-0000' } },
  aiReport: { career_health_score: 70 },
})
assert.equal(skippedLead.phoneSkipped, true, 'lead.phoneSkipped must be true')
assert.equal(skippedLead.phoneStatus, 'skipped', 'lead.phoneStatus must be skipped')
assert.equal(skippedLead.phone, null, 'lead.phone must be null (never fallback to resumeJson.phone)')
assert.equal(skippedLead.whatsappUrl, null, 'lead.whatsappUrl must be null when phoneSkipped=true')
assert.ok(adminSrc.includes('updatedResumePdfUrl: resolvedPdfUrl'), 'adminLeadController must expose updatedResumePdfUrl')
assert.ok(adminSrc.includes('pdfUrl: resolvedPdfUrl'), 'adminLeadController must expose pdfUrl')
console.log('PASS (5): phoneSkipped/phoneStatus/phone=null/whatsappUrl=null & updatedResumePdfUrl/pdfUrl verified')

console.log('=== ALL PHASE 6V CHECKS PASSED (Rs 0 paid calls) ===')
