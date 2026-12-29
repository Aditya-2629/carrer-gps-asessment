/**
 * Sprint 5Q Verification Suite — STUB / LOCAL ONLY (ZERO paid API calls)
 *
 * Tests all 3 Sprint 5Q items:
 *  - Item 1: Flat-vs-nested canonical sync guarantees experience[].bullets[] and
 *            projects[].bullets[] match flat bullets[] 100% (canonicalFlatNestedMismatchCount === 0),
 *            even when an upstream nested object carried stale garbled text.
 *  - Item 2: adminTriage aligns strictly with post-revert shipGate: resumeHeld=false,
 *            prepHeld=false, safetyFaultCount=0 when downgradedToRevert holds the items
 *            (while genuine unreverted shipGate.resumeHeld=true stays urgent/held).
 *  - Item 3: "over 5+ years" -> "over 5 years", "more than 5+ years" -> "more than 5 years",
 *            and synthesis fallback emits synthesisFallbackReason / synthesisAttemptCount / synthesisLastParseOk.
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

console.log('=== Sprint 5Q Verification (STUB / LOCAL ONLY — 0 paid API calls) ===')

await test('Item 1: Flat-vs-nested sync guarantees 100% match & repairs stale garbled nested text', async () => {
  const { assertAndSyncFlatToNested, buildShippedReport } = await import('../utils/canonicalShippedSchema.js')
  const syncRes = assertAndSyncFlatToNested({
    bullets: [
      { bulletId: 'exp_001_b01', text: 'Clean experience bullet.' },
      { bulletId: 'proj_001_b01', text: 'Clean reverted project bullet.' },
    ],
    experience: [{ bullets: [{ bulletId: 'exp_001_b01', text: 'Clean experience bullet.' }] }],
    projects: [{ bullets: [{ bulletId: 'proj_001_b01', text: 'GARBLED TRUNCATED...' }] }],
  })
  assert.equal(syncRes.canonicalFlatNestedMismatchCount, 0)
  assert.equal(syncRes.repairedCount, 1)
  assert.deepEqual(syncRes.repairedNestedSyncIds, ['proj_001_b01'])

  const report = buildShippedReport({
    reportUnlocked: true,
    resume_agent: {
      allBulletRewrites: [
        { bulletId: 'exp_001_b01', section: 'experience', original: 'Built SQL queries.', rewritten: 'Built SQL queries.' },
        { bulletId: 'proj_001_b01', section: 'projects', projectName: 'Hub', original: 'Ran weekly checks.', rewritten: 'Ran weekly checks.' },
      ],
    },
  })
  assert.equal(report.traceabilityTelemetry.canonicalFlatNestedMismatchCount, 0)
  assert.equal(report.projects[0].bullets[0].text, report.bullets[1].text)
  console.log(`  CANONICAL SYNC: repaired=${syncRes.repairedNestedSyncIds.join(',')} | mismatchCount=${report.traceabilityTelemetry.canonicalFlatNestedMismatchCount}`)
})

await test('Item 2: adminTriage matches post-revert shipGate (no urgent hold on downgraded items)', async () => {
  const { computeAdminTriage } = await import('../agents/resume/validation/adminTriage.js')
  const downgraded = computeAdminTriage({
    codeErrors: [{ type: 'invented_experience' }, { type: 'duplicate_bullet' }],
    shipGate: {
      blocked: false, hardBlocked: false, resumeHeld: false, prepHeld: false,
      safetyReasons: [],
      shipGateAudit: {
        hardBlocked: false, resumeHeld: false, prepHeld: false, safetyReasons: [],
        downgradedToRevert: ['code_invented_experience', 'code_duplicate_bullet'],
      },
    },
  })
  assert.equal(downgraded.resumeHeld, false)
  assert.equal(downgraded.prepHeld, false)
  assert.equal(downgraded.safetyFaultCount, 0)
  assert.equal(downgraded.downgradedToRevertCount, 2)
  assert.notEqual(downgraded.priority, 'urgent')

  const realHold = computeAdminTriage({
    codeErrors: [{ type: 'invented_experience' }],
    shipGate: {
      blocked: true, hardBlocked: true, resumeHeld: true, prepHeld: true,
      safetyReasons: ['code_invented_experience'],
      shipGateAudit: { hardBlocked: true, resumeHeld: true, prepHeld: true, safetyReasons: ['code_invented_experience'] },
    },
  })
  assert.equal(realHold.resumeHeld, true)
  assert.equal(realHold.prepHeld, true)
  assert.ok(realHold.safetyFaultCount >= 1)
  console.log(`  ADMIN TRIAGE: downgraded_held=${downgraded.resumeHeld} | safetyCount=${downgraded.safetyFaultCount} | priority=${downgraded.priority} | realHold=${realHold.resumeHeld}`)
})

await test('Item 3: Redundant "over 5+ years" fixed & synthesis fallback telemetry wired', async () => {
  const { repairRedundantYearsQualifier } = await import('../agents/resume/validation/rewriteGuards.js')
  const { buildShippedReport } = await import('../utils/canonicalShippedSchema.js')

  const r1 = repairRedundantYearsQualifier('Engineer with over 5+ years of experience and more than 3+ yrs leading teams.')
  assert.equal(r1.text, 'Engineer with over 5 years of experience and more than 3 yrs leading teams.')

  const report = buildShippedReport({
    reportUnlocked: true,
    resume_agent: { summaryOptimization: { shippedSummary: 'Analyst with over 5+ years delivering SQL reporting.' } },
  })
  assert.equal(report.summary, 'Analyst with over 5 years delivering SQL reporting.')

  const rg = read('backend/services/reportGeneration.js')
  assert.ok(rg.includes('synthesisFallbackReason:'), 'must emit synthesisFallbackReason')
  assert.ok(rg.includes('synthesisAttemptCount:'), 'must emit synthesisAttemptCount')
  assert.ok(rg.includes('synthesisLastParseOk'), 'must emit synthesisLastParseOk')
  assert.ok(rg.includes('salvageTruncatedJson(responseText)'), 'must wire safe truncated-JSON salvage in callAtlas')
  assert.ok(rg.includes('synthesisSalvaged'), 'must emit synthesisSalvaged telemetry')

  // Sprint 5R: verify executeSinglePassSynthesis emits all 4 fields on the assembled report object
  const { executeSinglePassSynthesis } = await import('../services/reportGeneration.js')
  const synthReport = await executeSinglePassSynthesis({
    triage: {
      targetRole: 'Data Analyst',
      verifiedSkills: ['SQL'],
      missingSkills: ['Python'],
      clusters: [],
      quantifiedCount: 1,
      totalBullets: 2,
      metricRatio: 50,
      deterministicScores: { overall: 70, marketAlignment: 70, impactAndMetrics: 50 },
      clusterEvaluation: { coveragePercentage: 70, clusterBreakdown: [] },
      funnelDiagnosis: { totalApps90d: 10, calls90d: 1, assessments90d: 0, phaseName: 'Phase 1' },
    },
    user: { name: 'Alex' },
    resumeJson: { experience: [{ company: 'Acme', role: 'Data Analyst', bullets: ['Built SQL reports.'] }], skills: ['SQL'] },
    options: {
      generateFn: async () => { throw new Error('simulated synthesis outage') },
    },
  })
  for (const key of ['synthesisFallbackReason', 'synthesisAttemptCount', 'synthesisLastParseOk', 'synthesisSalvaged']) {
    assert.ok(key in synthReport.telemetry, `assembled report.telemetry missing key: ${key}`)
    assert.ok(key in synthReport, `assembled report missing top-level key: ${key}`)
  }
  console.log(`  SYNTHESIS TELEMETRY (5R): reason=${synthReport.telemetry.synthesisFallbackReason} | attempts=${synthReport.telemetry.synthesisAttemptCount} | parseOk=${synthReport.telemetry.synthesisLastParseOk} | salvaged=${synthReport.telemetry.synthesisSalvaged}`)
  console.log(`  YEARS FIX: "${r1.text}"`)
})

console.log(`\nSummary: ${passed} passed, ${failed} failed (STUB / LOCAL ONLY — 0 paid API calls)`)
process.exit(failed > 0 ? 1 : 0)
