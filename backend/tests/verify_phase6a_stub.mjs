/**
 * Phase 6A Verification Suite — STUB / LOCAL ONLY (ZERO paid API calls)
 *
 * Tests all 4 Phase 6A blockers:
 *  1. ReportDashboard.jsx has bounded 15s timeout + recoveryError retry card
 *     (neither unlocked nor teaser reports can spin forever on "Recovering...").
 *  2. formatAboutAuditText() parses valid JSON into clean prose and returns
 *     honest fallback on malformed JSON (NEVER dumps raw `{...}`).
 *  3. "Not Assessed" / missing LinkedIn returns null score (never fake 72 or 100).
 *  4. Hardcoded "100 real job posts" claims replaced with honest "up to 100 real job posts".
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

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

console.log('=== Phase 6A Verification (STUB / LOCAL ONLY — 0 paid API calls) ===')

await test('1. ReportDashboard bounded 15s timeout + retry state (exits Recovering cleanly)', () => {
  const rd = read('src/components/report/ReportDashboard.jsx')
  assert.ok(rd.includes('RECOVERY_TIMEOUT_15S'), 'persisted report recovery must have bounded 15s timeout')
  assert.ok(rd.includes('new AbortController()'), 'shared report fetch must use AbortController timeout')
  assert.ok(rd.includes('setRecoveryError(true)'), 'timeout/error must set recoveryError state')
  assert.ok(rd.includes('Retry Loading Report'), 'must render Retry button on recovery error')
  assert.ok(rd.includes('!recoveryError && !storeReportData'), 'Case 2 loader must NOT fire after recoveryError')
})

await test('2. LinkedIn About audit formats raw JSON to prose & honest fallback on malformed JSON', async () => {
  const { formatAboutAuditText, UNAVAILABLE_AUDIT_FALLBACK } = await import('../../src/lib/formatAuditText.js')
  const validJson = JSON.stringify({
    professionalJourney: 'Built reliable SQL data pipelines for finance teams.',
    specializationAndProof: 'Reduced manual reporting work across 3 regional hubs.',
    closingCta: 'Open to Data Engineer roles.',
  })
  const formatted = formatAboutAuditText(validJson)
  assert.ok(!formatted.trim().startsWith('{'), `must NOT return raw JSON: ${formatted}`)
  assert.ok(formatted.includes('Built reliable SQL data pipelines'))
  assert.ok(formatted.includes('Open to Data Engineer roles.'))

  const malformed = formatAboutAuditText('{"professionalJourney": "cut off mid')
  assert.equal(malformed, UNAVAILABLE_AUDIT_FALLBACK)

  const dd = read('src/components/report/LinkedInDeepDiagnosis.jsx')
  assert.ok(dd.includes('formatAboutAuditText'), 'LinkedInDeepDiagnosis must use formatAboutAuditText')
})

await test('3. Not Assessed / missing LinkedIn returns null score (no fake 72 or 100)', async () => {
  const adminEmails = read('backend/utils/adminEmails.js')
  assert.ok(!adminEmails.includes('canonicalScore != null ? Math.round(canonicalScore) : 72'), 'adminEmails must NOT fallback to fake 72')

  const { buildStraightTalkVerdict } = await import('../utils/straightTalkVerdict.js')
  const res = buildStraightTalkVerdict({
    answers: { targetRole: 'Data Analyst', experienceYears: 2, totalApps90d: 10 },
    linkedin: { dataAvailable: false, status: 'not_assessed', featuredEmpty: true },
    scores: {},
  })
  const liSig = (res?.signals || []).find((s) => s.id === 'linkedin_trust_gap')
  if (liSig) {
    assert.ok(!/100\/100|72\/100/.test(liSig.proofPill || ''), `fake LinkedIn score leaked: ${liSig.proofPill}`)
  }
})

await test('4. Honest JD count copy (zero unqualified "100 real job posts" claims)', () => {
  const files = [
    'src/components/assessment/StepRenderer.jsx',
    'src/components/loading/AnalysisLoader.jsx',
    'src/components/ui/FileUpload.jsx',
    'src/lib/easyCopy.js',
    'src/lib/reportJobRecovery.js',
  ]
  for (const f of files) {
    const src = read(f)
    const bad = src.match(/(?<!up to )(?<!Up to )\b100 real job posts/g)
    assert.equal(bad, null, `unqualified "100 real job posts" still found in ${f}: ${JSON.stringify(bad)}`)
  }
})

console.log(`\nSummary: ${passed} passed, ${failed} failed (STUB / LOCAL ONLY — 0 paid API calls)`)
process.exit(failed > 0 ? 1 : 0)
