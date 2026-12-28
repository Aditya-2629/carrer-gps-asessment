/**
 * Sprint 5B Smoke-Fix Verification Suite — STUB / LOCAL ONLY (ZERO paid API calls)
 *
 * Tests all 3 exact live bugs from Muse 67473bc Rs 2.44 smoke:
 *  (a) Reversed-order tacked clauses ("adds as a skill anchor", semicolon tag,
 *      dangling ", using Supply Chain.") are ALL rejected (hasTackedWeaveClause===true, woven===0).
 *  (b) Zero literal "anchor skill" phrase exists in fullResumeRewrite.js prompt text.
 *  (c) If intermediate rewrite had weaves but final shippedReport.bullets reverted
 *      to original unchanged text -> shippedReport.weaves.wovenTotal === 0.
 *  (d) action_plan accepts InMail & generic Microsoft references while still
 *      rejecting "your experience at Microsoft" and injecting ALREADY_TRIED_DO_NOT_REPEAT.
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

console.log('=== Sprint 5B Smoke-Fix Verification (STUB / LOCAL ONLY — 0 paid API calls) ===')

// (a) Reversed-order tacked clauses + dangling ", using X." rejected
await test('(a) Reversed-order tacked clauses & dangling ", using X." are rejected (woven=0)', async () => {
  const { hasTackedWeaveClause, recomputeWeaveGate } = await import('../agents/resume/bulletEngine/jdWeaveFallback.js')
  const { syncShippedRewriteAliases } = await import('../utils/emptyRewriteGuard.js')

  const orig = 'Coordinated procurement documents across regional suppliers.'
  const badCases = [
    'Functional Specifications adds as a skill anchor, using Supply Chain.',
    'Purchasing adds as a skill anchor.',
    'Demand Forecasting added as a skill anchor.',
    'Managed supplier schedules; Purchasing adds as something extra.',
    'Coordinated procurement documents across regional suppliers, using Supply Chain.',
  ]
  for (const text of badCases) {
    assert.equal(hasTackedWeaveClause(text, orig), true, `must reject: "${text}"`)
  }

  // Legitimate ", using SQL." ALREADY in original must NOT be false-flagged
  assert.equal(
    hasTackedWeaveClause('Built executive dashboards, using SQL.', 'Created dashboards, using SQL.'),
    false,
    'original-backed ", using SQL." must NOT be flagged'
  )

  const b = syncShippedRewriteAliases({
    bulletId: 'exp_001_b01',
    section: 'experience',
    original: 'Trained scikit-learn classification models on customer churn data.',
    addedKeywords: ['AI/ML'],
    wovenMissingSkills: ['AI/ML'],
  }, 'Trained scikit-learn classification models, AI/ML added as a skill anchor.')
  assert.equal(recomputeWeaveGate([b], { plans: [{ skill: 'AI/ML', lane: 'weave_anchor', anchorBulletId: 'exp_001_b01' }] }).wovenTotal, 0)
})

// (b) Zero literal "anchor skill" phrase in fullResumeRewrite.js writer/re-weave prompts
await test('(b) Zero literal "anchor skill" phrase exists in fullResumeRewrite.js prompts', () => {
  const src = read('backend/agents/resume/synthesis/fullResumeRewrite.js')
  assert.equal(/anchor skill/i.test(src), false, 'fullResumeRewrite.js must NOT contain literal "anchor skill"')
})

// (c) shippedReport.weaves.wovenTotal === 0 when final bullets reverted to original
await test('(c) shippedReport.weaves.wovenTotal is strictly 0 when shipped bullets equal original text', async () => {
  const { buildShippedReport } = await import('../utils/canonicalShippedSchema.js')
  const { syncShippedRewriteAliases } = await import('../utils/emptyRewriteGuard.js')
  const orig = 'Built analytics dashboards in SQL and Tableau.'
  const revertedBullets = [
    syncShippedRewriteAliases({
      bulletId: 'exp_001_b01', section: 'experience', original: orig,
      addedKeywords: ['SQL'], wovenMissingSkills: ['SQL'],
    }, orig),
    syncShippedRewriteAliases({
      bulletId: 'exp_001_b02', section: 'experience', original: 'Tracked monthly inventory.',
      addedKeywords: ['Supply Chain'], wovenMissingSkills: ['Supply Chain'],
    }, 'Tracked monthly inventory.'),
  ]
  const shipped = buildShippedReport({
    reportUnlocked: true,
    rewriteQualityGate: {
      bulletEngine: {
        weavePlan: {
          weaveGate: { wovenTotal: 3, target: 6 }, // stale intermediate count
          skillAssignments: [
            { skill: 'SQL', bulletId: 'exp_001_b01' },
            { skill: 'Supply Chain', bulletId: 'exp_001_b02' },
          ],
        },
      },
    },
    resume_agent: { allBulletRewrites: revertedBullets },
  }, { bullets: revertedBullets })
  assert.equal(shipped.weaves.wovenTotal, 0, `expected 0 from final unchanged shipped bullets, got ${shipped.weaves.wovenTotal}`)
})

// (d) action_plan accepts InMail & generic Microsoft, rejects fake employment claim, emits ALREADY_TRIED block
await test('(d) action_plan accepts InMail/Microsoft advice, rejects employment claim & emits ALREADY_TRIED block', async () => {
  const { validateActionPlanOutput, generateDynamicActionPlan } = await import('../services/dynamicActionPlanAgent.js')
  const makePlan = (extraStep) => ({
    recruiterVerdict: 'Your Data Engineer resume needs stronger SQL proof and targeted applications.',
    hiringManagerSearchQuery: 'Data Engineer Manager',
    booleanSearchString: 'Data Engineer Manager',
    coldOutreachScript: 'Hi Alex, I build SQL data pipelines at Acme and noticed your Data Engineer opening. Happy to share a note.',
    priorityActions: [
      { title: 'Send focused InMail notes', steps: ['Send 5 short LinkedIn InMail messages.', 'Check Microsoft Careers portal for open roles.', extraStep] },
      { title: 'Sharpen SQL proof', steps: ['Update Acme SQL bullets.', 'Log replies in tracker.csv.', 'Review weekly results.'] },
      { title: 'Direct portal apps', steps: ['Apply via company portals.', 'Track response timing.', 'Adjust on day 7.'] },
    ],
    sevenDayQuickPlan: Array.from({ length: 7 }, (_, i) => ({
      day: i + 1,
      title: `Day ${i + 1} Data Engineer step`,
      action: `Send 1 LinkedIn InMail and update Acme notes on day ${i + 1}.`,
      steps: [`Check Microsoft Careers ${i + 1}.`, `Update SQL example ${i + 1}.`, `Log day ${i + 1} progress.`],
      deliverable: `Day ${i + 1} log`,
      metricTarget: '1 done',
    })),
    milestonePathway: [
      { period: '30 Days', stage: 'Apply', goal: 'Send targeted Data Engineer apps and InMail notes.', actions: ['Audit SQL.', 'Check Microsoft listings.', 'Log replies.'], deliverable: 'Tracker', successSignal: 'More screens' },
      { period: '60 Days', stage: 'Interview', goal: 'Practice Data Engineer technical walkthroughs.', actions: ['Refine Acme stories.', 'Record solo mock.', 'Review notes.'], deliverable: 'Notes', successSignal: 'Tech rounds' },
      { period: '90 Days', stage: 'Close', goal: 'Evaluate offers carefully.', actions: ['Verify terms.', 'Check base pay.', 'Confirm start date.'], deliverable: 'Sheet', successSignal: 'Signed offer' },
    ],
  })

  const clean = validateActionPlanOutput(
    { text: JSON.stringify(makePlan('Search Microsoft and BuiltIn job boards.')) },
    { targetRole: 'Data Engineer', verifiedSkills: ['SQL'], missingSkills: ['Python'], presentCompany: 'Acme', expectedSearchQuery: 'Data Engineer Manager' }
  )
  const falseFlags = (clean.faults || []).filter((f) => /inmail|microsoft/i.test(f.fault || ''))
  assert.equal(falseFlags.length, 0, `InMail / generic Microsoft must NOT be flagged: ${JSON.stringify(falseFlags)}`)

  const fakeEmp = validateActionPlanOutput(
    { text: JSON.stringify(makePlan('Highlight your experience at Microsoft from last year.')) },
    { targetRole: 'Data Engineer', verifiedSkills: ['SQL'], missingSkills: ['Python'], presentCompany: 'Acme', expectedSearchQuery: 'Data Engineer Manager' }
  )
  assert.ok((fakeEmp.faults || []).some((f) => /microsoft/i.test(f.fault || '') && /employment/i.test(f.fault || '')),
    'false employment claim "your experience at Microsoft" MUST still be rejected')

  let captured = ''
  await generateDynamicActionPlan({
    targetRole: 'Data Engineer',
    answers: { alreadyTried: ['High volume Easy Apply', 'Cold LinkedIn outreach'] },
    resumeJson: { experience: [{ company: 'Acme', bullets: ['Built SQL pipelines'] }] },
    verifiedSkills: ['SQL'],
    missingSkills: ['Python'],
    options: { generateFn: async (req) => { captured = req.messages.map((m) => m.content).join('\n'); return { text: '{}' } } },
  })
  assert.ok(captured.includes('ALREADY_TRIED_DO_NOT_REPEAT'), 'prompt must include ALREADY_TRIED_DO_NOT_REPEAT block')
  assert.ok(captured.includes('High volume Easy Apply'), 'prompt must list candidate already-tried tactic')
})

console.log(`\nSummary: ${passed} passed, ${failed} failed (STUB / LOCAL ONLY — 0 paid API calls)`)
process.exit(failed > 0 ? 1 : 0)
