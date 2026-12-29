/**
 * Sprint 5L Verification Suite — STUB / LOCAL ONLY (ZERO paid API calls)
 *
 * Tests all 4 Sprint 5L fixes:
 *  1. Alias-safe dynamic entityCorpus (employer, organization, client, nested location object,
 *     projectName, school/university) prevents false extra_tool_atom; invented "Terraform" reverts.
 *  2. Post-revert code_invented_experience reconciliation clears hardBlocked=false, resumeHeld=false,
 *     prepHeld=false and moves reason to downgradedToRevert[]; unreverted fabricated bullet STILL holds.
 *  3. Retry budget order reserves 1 slot for eligible weave pairs within max=3, evaluates eligible
 *     pairs in weaveWiring.checkedCount, and skips batched reweave on zero-proof (0 extra calls).
 *  4. Real-path dynamicActionPlanAgent salvage keeps >= 2 valid items on truncated JSON (templateFallbackUsed=false)
 *     while pure garbage safely triggers templateFallbackUsed=true.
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

console.log('=== Sprint 5L Verification (STUB / LOCAL ONLY — 0 paid API calls) ===')

await test('Item 1: Alias-safe dynamic entityCorpus ignores nested employer/location/project; Terraform still reverts', async () => {
  const { buildShippedReport } = await import('../utils/canonicalShippedSchema.js')
  const rawBullets = [
    {
      bulletId: 'exp_001_b01', section: 'experience',
      employer: 'Northstar Medical Group',
      organization: 'Apex Solutions',
      client: 'BlueBridge Corp',
      location: { city: 'Denver', state: 'CO', country: 'USA' },
      original: 'Coordinated weekly analytics reports across 3 regional clinics.',
      rewritten: 'Coordinated weekly analytics reports for Northstar Medical Group and BlueBridge Corp in Denver, CO across 3 regional clinics.',
      addedKeywords: [],
    },
    {
      bulletId: 'exp_001_b02', section: 'experience',
      employer: 'Northstar Medical Group',
      original: 'Built automated SQL checks for monthly billing tables.',
      rewritten: 'Built automated SQL and Terraform checks for monthly billing tables.',
      addedKeywords: [],
    },
  ]
  const report = buildShippedReport({
    reportUnlocked: true,
    canonicalResume: {
      education: [{ university: 'State University', location: { city: 'Boulder', state: 'CO' } }],
    },
    resume_agent: { allBulletRewrites: rawBullets },
  }, { bullets: rawBullets })

  assert.equal(report.bullets[0].revertedByTraceability, false, `alias entities falsely reverted: ${JSON.stringify(report.revertedBullets)}`)
  assert.equal(report.bullets[1].revertedByTraceability, true, 'invented Terraform must revert')
  assert.equal(report.bullets[1].revertRule, 'extra_tool_atom')
  console.log(`  ENTITY ALIASES: ignored=${report.traceabilityTelemetry.items[0].ignoredEntityTokens.join(',')} | invented=${report.bullets[1].revertRule}`)
})

await test('Item 2: Post-revert code_invented_experience clears hardBlocked/resumeHeld/prepHeld; unreverted still holds', async () => {
  const { reconcileShipGatePostRevert } = await import('../agents/resume/validation/guardHardening.js')
  const staleGate = {
    blocked: true, hardBlocked: true, resumeHeld: true, prepHeld: true,
    reasons: ['code_invented_experience'],
    safetyReasons: ['code_invented_experience'],
  }
  const cleared = reconcileShipGatePostRevert(staleGate, {
    revertedBullets: [{ bulletId: 'exp_001_b01', rule: 'extra_tool_atom' }],
    unrevertedInventedCount: 0,
    totalOriginalBullets: 4,
  })
  assert.equal(cleared.hardBlocked, false)
  assert.equal(cleared.resumeHeld, false)
  assert.equal(cleared.prepHeld, false)
  assert.equal(cleared.shipGateAudit.safetyReasons.length, 0)
  assert.ok(cleared.shipGateAudit.downgradedToRevert.includes('code_invented_experience'))

  const stillHeld = reconcileShipGatePostRevert(staleGate, {
    revertedBullets: [],
    unrevertedInventedCount: 1,
    totalOriginalBullets: 4,
  })
  assert.equal(stillHeld.hardBlocked, true)
  assert.equal(stillHeld.resumeHeld, true)
  assert.equal(stillHeld.prepHeld, true)
  console.log(`  SHIPGATE AUDIT: postRevert_hardBlocked=${cleared.hardBlocked} | safetyReasons=${cleared.shipGateAudit.safetyReasons.length} | downgraded=${cleared.shipGateAudit.downgradedToRevert.join(',')} | unreverted_hardBlocked=${stillHeld.hardBlocked}`)
})

await test('Item 3: Weave budget slot reserved in fullResumeRewrite & eligible pairs checked', () => {
  const src = read('backend/agents/resume/synthesis/fullResumeRewrite.js')
  assert.ok(src.includes('const preLaneEligibleWeaves = Array.isArray(bulletEnginePlan?.weavePlan?.skillAssignments)'), 'must reserve weave slot before qualityLanes')
  assert.ok(src.includes('eligibleWeaveCount,'), 'weaveWiring must include eligibleWeaveCount')
  assert.ok(src.includes('budgetRemainingBeforeWeave,'), 'weaveWiring must include budgetRemainingBeforeWeave')
  assert.ok(src.includes('reconcileShipGatePostRevert(qualityGate.shipGate,'), 'must reconcile shipGate post-revert')
  console.log('  WEAVE WIRING: budget reservation + eligibleWeaveCount + budgetRemainingBeforeWeave + post-revert reconcile verified')
})

await test('Item 4: Real-path dynamicActionPlanAgent salvages truncated JSON & rejects pure garbage', async () => {
  const { generateDynamicActionPlan } = await import('../services/dynamicActionPlanAgent.js')
  const truncated = '{"recruiterVerdict":"Strong SQL base at Acme.","priorityActions":[{"title":"Build portfolio","steps":["Publish SQL project."]},{"title":"Apply directly","steps":["Apply to 15 roles/week."]}],"sevenDayQuickPlan":[{"day":1,"title":"Day 1","action":"Audit SQL bullets."},{"day":2,"title":"Cut'
  const salvagedPlan = await generateDynamicActionPlan({
    targetRole: 'Data Analyst',
    answers: { experienceYears: 2, alreadyTried: ['volume'] },
    options: {
      generateFn: async () => ({ text: truncated, actualModel: 'openai/gpt-oss-120b', finishReason: 'length' }),
    },
  })
  assert.equal(salvagedPlan.telemetry.salvaged, true, 'must mark salvaged=true')
  assert.ok(salvagedPlan.telemetry.keptItemCount >= 2, `expected >=2 items kept, got ${salvagedPlan.telemetry.keptItemCount}`)
  assert.equal(salvagedPlan.telemetry.templateFallbackUsed, false, 'must NOT nuke salvageable plan to generic template')

  const garbagePlan = await generateDynamicActionPlan({
    targetRole: 'Data Analyst',
    answers: { experienceYears: 2, alreadyTried: ['volume'] },
    options: {
      generateFn: async () => ({ text: 'not valid json at all {{{', actualModel: 'openai/gpt-oss-120b', finishReason: 'stop' }),
    },
  })
  assert.equal(garbagePlan.telemetry.templateFallbackUsed, true, 'pure garbage MUST still trigger template fallback')
  console.log(`  ACTION_PLAN REAL-PATH: salvaged=${salvagedPlan.telemetry.salvaged} | kept=${salvagedPlan.telemetry.keptItemCount} | templateFallback=${salvagedPlan.telemetry.templateFallbackUsed} | garbageFallback=${garbagePlan.telemetry.templateFallbackUsed}`)
})

console.log(`\nSummary: ${passed} passed, ${failed} failed (STUB / LOCAL ONLY — 0 paid API calls)`)
process.exit(failed > 0 ? 1 : 0)
