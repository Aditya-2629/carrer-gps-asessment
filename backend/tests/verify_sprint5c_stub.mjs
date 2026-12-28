/**
 * Sprint 5C Verification Suite — STUB / LOCAL ONLY (ZERO paid API calls)
 *
 * Tests all 4 Sprint 5C fixes grounded in Muse 67473bc Rs 2.32 smoke:
 *  (a) Structural semicolon-append & dangling-tail patterns caught & stripped (woven===0, never shipped).
 *  (b) Subject-verb agreement repaired ("actions that reduces" -> "actions that reduce",
 *      "processes refines" -> "processes refine").
 *  (c) Canonical shippedReport.bullets[].text equals shipped rewritten text while
 *      originalText stays untouched, and wovenTotal counts only real changed weaves.
 *  (d) Dynamic invented_experience / keyword_dropped: genuine paraphrased rewrite preserving
 *      original metrics is NOT a hard invented_experience hold; real fabrication still fails.
 *  (e) action_plan InMail rule (only when LinkedIn available) + fallback template revalidation
 *      + rejectedReasons tracked in fallbackChain27Dec.
 */
import assert from 'node:assert/strict'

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

console.log('=== Sprint 5C Verification (STUB / LOCAL ONLY — 0 paid API calls) ===')

// (a) Structural semicolon-append & dangling tail patterns caught & stripped
await test('(a) Semicolon-append & dangling-tail tacked clauses caught, stripped & counted 0', async () => {
  const { hasTackedWeaveClause, stripTackedWeaveClause, recomputeWeaveGate } = await import('../agents/resume/bulletEngine/jdWeaveFallback.js')
  const { syncShippedRewriteAliases } = await import('../utils/emptyRewriteGuard.js')

  const orig = 'Managed vendor contracts across 5 regional sites.'
  const c1 = 'Managed vendor contracts across 5 regional sites; Functional Specifications adds to ensure alignment with stakeholder goals, using Supply Chain.'
  const c2 = 'Managed vendor contracts across 5 regional sites; Purchasing processes refines to enhance supplier collaboration.'
  assert.equal(hasTackedWeaveClause(c1, orig), true, 'must catch semicolon-append #1')
  assert.equal(hasTackedWeaveClause(c2, orig), true, 'must catch semicolon-append #2')

  const s1 = stripTackedWeaveClause(c1, orig)
  assert.equal(s1.stripped, true)
  assert.equal(s1.text, 'Managed vendor contracts across 5 regional sites.')
  const s2 = stripTackedWeaveClause(c2, orig)
  assert.equal(s2.stripped, true)
  assert.equal(s2.text, 'Managed vendor contracts across 5 regional sites.')

  const tackedBullet = syncShippedRewriteAliases({
    bulletId: 'exp_001_b01', section: 'experience', original: orig,
    addedKeywords: ['Supply Chain'], wovenMissingSkills: ['Supply Chain'],
  }, c1)
  const gate = recomputeWeaveGate([tackedBullet], {
    plans: [{ skill: 'Supply Chain', lane: 'weave_anchor', anchorBulletId: 'exp_001_b01' }],
  })
  assert.equal(gate.wovenTotal, 0, 'tacked clause bullet must never count as woven')
})

// (b) Subject-verb agreement repaired deterministically
await test('(b) Subject-verb agreement repairs "actions that reduces" & "processes refines"', async () => {
  const { repairSubjectVerbAgreement } = await import('../agents/resume/validation/rewriteGuards.js')
  const r1 = repairSubjectVerbAgreement('Implemented corrective actions that reduces defects by 20%.')
  assert.equal(r1.text, 'Implemented corrective actions that reduce defects by 20%.')
  assert.equal(r1.fixes.length, 1)

  const r2 = repairSubjectVerbAgreement('Standardized purchasing processes refines vendor handoffs.')
  assert.equal(r2.text, 'Standardized purchasing processes refine vendor handoffs.')
  assert.equal(r2.fixes.length, 1)
})

// (c) Canonical shippedReport.bullets[].text equals shipped rewritten text
await test('(c) shippedReport.bullets[].text === rewritten & originalText preserved separately', async () => {
  const { buildShippedReport } = await import('../utils/canonicalShippedSchema.js')
  const { syncShippedRewriteAliases } = await import('../utils/emptyRewriteGuard.js')
  const orig = 'Trained scikit-learn classification models on churn data.'
  const rw = 'Trained AI/ML scikit-learn classification models on churn data.'
  const bullet = syncShippedRewriteAliases({
    bulletId: 'exp_001_b01',
    section: 'experience',
    original: orig,
    addedKeywords: ['AI/ML'],
    wovenMissingSkills: ['AI/ML'],
  }, rw)
  const report = buildShippedReport({
    reportUnlocked: true,
    rewriteQualityGate: {
      bulletEngine: {
        weavePlan: {
          skillAssignments: [{ skill: 'AI/ML', bulletId: 'exp_001_b01' }],
          weaveGate: { target: 6 },
        },
      },
    },
    resume_agent: { allBulletRewrites: [bullet] },
  }, { bullets: [bullet] })

  assert.equal(report.bullets[0].text, rw, 'bullets[].text must equal shipped rewritten text')
  assert.equal(report.bullets[0].originalText, orig, 'bullets[].originalText must preserve untouched source')
  assert.equal(report.experience[0].bullets[0].text, rw, 'experience[].bullets[].text must equal shipped rewritten text')
  assert.equal(report.experience[0].bullets[0].originalText, orig)
  assert.equal(report.weaves.wovenTotal, 1)
  assert.equal(Object.isFrozen(report.bullets[0]), true)
})

// (d) Dynamic invented_experience: metric-preserving paraphrase != hard invented_experience hold
await test('(d) Metric-preserving paraphrased rewrite is weak_traceability review, real fabrication stays error', async () => {
  const { checkRewrite } = await import('../agents/resume/validation/rewriteGuards.js')
  const cleanPara = checkRewrite({
    canonicalResume: { experiences: [{ role: 'Analyst', bullets: ['Compiled weekly store inventory reports across 14 sites.'] }] },
    bullets: [{
      bulletId: 'exp_001_b01',
      original: 'Compiled weekly store inventory reports across 14 sites.',
      rewritten: 'Delivered automated merchandising visibility spanning 14 locations each cycle.',
    }],
    summary: 'Analyst experienced across 14 sites.',
    originalSummary: 'Analyst experienced across 14 sites.',
    verifiedYoe: '3 years',
    existingSkills: [],
    targetSkills: [],
  })
  assert.equal(
    cleanPara.errors.some((e) => e.type === 'invented_experience'),
    false,
    'metric-preserving paraphrase must NOT trigger hard invented_experience hold'
  )

  const realFake = checkRewrite({
    canonicalResume: { experiences: [{ role: 'Analyst', bullets: ['Compiled weekly store inventory reports across 14 sites.'] }] },
    bullets: [{
      bulletId: 'exp_001_b01',
      original: 'Compiled weekly store inventory reports across 14 sites.',
      rewritten: 'Launched blockchain payment rails saving $2M annually.',
    }],
    summary: 'Analyst experienced across 14 sites.',
    originalSummary: 'Analyst experienced across 14 sites.',
    verifiedYoe: '3 years',
    existingSkills: [],
    targetSkills: [],
  })
  assert.equal(
    realFake.errors.some((e) => e.type === 'invented_experience' || e.type === 'dropped_number'),
    true,
    'real fabrication with dropped metric / invented $ MUST stay hard error'
  )
})

// (e) action_plan InMail rule + fallback template revalidation + fallbackChain rejectedReasons
await test('(e) action_plan sanitizes InMail without LinkedIn data & fallbackChain tracks rejectedReasons', async () => {
  const { sanitizePlanInMail } = await import('../services/dynamicActionPlanAgent.js')
  const raw = {
    recruiterVerdict: 'Send a short LinkedIn InMail to hiring managers.',
    priorityActions: [{ title: 'Outreach', steps: ['Send 3 InMails this week.'] }],
  }
  const stripped = sanitizePlanInMail(raw, { linkedinDataAvailable: false })
  assert.ok(!/inmail/i.test(JSON.stringify(stripped)), 'InMail must be sanitized when LinkedIn data is unavailable')
  const kept = sanitizePlanInMail(raw, { linkedinDataAvailable: true })
  assert.ok(/inmail/i.test(JSON.stringify(kept)), 'InMail may stay when LinkedIn data is available')

  const { runFallbackChain } = await import('../services/fallbackChain27Dec.js')
  const res = await runFallbackChain({
    lane: 'action_plan',
    generate: async () => ({ text: '{}' }),
    request: () => ({ messages: [] }),
    validate: () => ({ ok: false, faults: [{ location: 'plan text', fault: 'repeats already tried (volume)' }] }),
  })
  assert.equal(res.usedTemplate, true)
  assert.ok(Array.isArray(res.rejectedReasons) && res.rejectedReasons.some((r) => /volume/i.test(r)),
    'fallbackChain must expose structured rejectedReasons')
})

console.log(`\nSummary: ${passed} passed, ${failed} failed (STUB / LOCAL ONLY — 0 paid API calls)`)
process.exit(failed > 0 ? 1 : 0)
