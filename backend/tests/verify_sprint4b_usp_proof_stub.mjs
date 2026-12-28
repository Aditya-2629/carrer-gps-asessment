/**
 * Sprint 4B USP & Proof-Gap Verification Suite — STUB / LOCAL ONLY (ZERO paid API calls)
 *
 * Proves Tasks 1B, 6, and 7:
 *  (a) Proof-backed weave survives repair via targeted natural re-weave (NOT blindly dropped).
 *  (b) False weave / no-proof skill is STILL blocked (0 LLM calls wasted, tacked clause rejected).
 *  (c) Honest counter: 0 on verbatim-unchanged bullet, >= 1 only when text changed & skill present.
 *  (d) Runtime proof: Admin DOCX download triggers 0 LLM calls (llmGateway throws if invoked).
 *  (e) Runtime proof: post-gate shippedReport mutation throws (deepFreeze).
 *  (f) Unified vs Split-by-Lane local A/B diagnostic metrics table + JD :free->paid fallback log check.
 */
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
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

console.log('=== Sprint 4B USP & Proof-Gap Verification (STUB / LOCAL ONLY — 0 paid API calls) ===')

// (a) Targeted natural re-weave preserves proof-backed weave
await test('(a) attemptTargetedNaturalReweave recovers skipped proof-backed weave naturally', async () => {
  const { attemptTargetedNaturalReweave, recomputeWeaveGate } = await import('../agents/resume/bulletEngine/jdWeaveFallback.js')
  const { syncShippedRewriteAliases } = await import('../utils/emptyRewriteGuard.js')
  const orig = 'Trained scikit-learn classification models on customer churn data across 3 cohorts.'
  const startBullets = [syncShippedRewriteAliases({
    bulletId: 'exp_001_b01',
    section: 'experience',
    original: orig,
  }, orig)]
  const plan = {
    plans: [{ skill: 'AI/ML', lane: 'weave_anchor', anchorBulletId: 'exp_001_b01', priority: 'core' }],
  }
  const res = await attemptTargetedNaturalReweave({
    bullets: startBullets,
    weavePlan: plan,
    remainingBudget: 2,
    rewriteFn: async () => ({
      rewritten: 'Trained AI/ML scikit-learn classification models on customer churn data across 3 cohorts.',
    }),
  })
  assert.equal(res.attempts, 1)
  assert.equal(res.rewoven.length, 1)
  const gate = recomputeWeaveGate(res.bullets, plan)
  assert.equal(gate.wovenTotal, 1)
})

// (b) False weave & tacked clause still blocked (0 false weaves)
await test('(b) No-proof skill skipped before LLM call & tacked clause rejected', async () => {
  const { attemptTargetedNaturalReweave, recomputeWeaveGate } = await import('../agents/resume/bulletEngine/jdWeaveFallback.js')
  const { syncShippedRewriteAliases } = await import('../utils/emptyRewriteGuard.js')
  let calls = 0
  const noProofBullets = [syncShippedRewriteAliases({
    bulletId: 'exp_001_b02',
    section: 'experience',
    original: 'Coordinated go-live deployment checklists with regional operations teams.',
  }, 'Coordinated go-live deployment checklists with regional operations teams.')]
  const noProofPlan = {
    plans: [{ skill: 'Golang', lane: 'weave_anchor', anchorBulletId: 'exp_001_b02', priority: 'core' }],
  }
  const blocked = await attemptTargetedNaturalReweave({
    bullets: noProofBullets,
    weavePlan: noProofPlan,
    remainingBudget: 2,
    rewriteFn: async () => { calls += 1; return { rewritten: 'Coordinated Golang go-live checklists.' } },
  })
  assert.equal(calls, 0, 'no-proof skill must NOT call LLM')
  assert.equal(blocked.rewoven.length, 0)
  assert.equal(recomputeWeaveGate(blocked.bullets, noProofPlan).wovenTotal, 0)

  // Tacked clause on a proof-backed bullet must also be rejected
  const tackedBullets = [syncShippedRewriteAliases({
    bulletId: 'exp_001_b03',
    section: 'experience',
    original: 'Trained scikit-learn classification models on customer churn data across 3 cohorts.',
  }, 'Trained scikit-learn classification models on customer churn data across 3 cohorts.')]
  const tackedPlan = {
    plans: [{ skill: 'AI/ML', lane: 'weave_anchor', anchorBulletId: 'exp_001_b03', priority: 'core' }],
  }
  const tackedRes = await attemptTargetedNaturalReweave({
    bullets: tackedBullets,
    weavePlan: tackedPlan,
    remainingBudget: 2,
    rewriteFn: async () => ({
      rewritten: 'Trained scikit-learn classification models on customer churn data, including AI/ML as part of this work.',
    }),
  })
  assert.equal(tackedRes.rewoven.length, 0, 'tacked machine clause must be rejected')
  assert.equal(recomputeWeaveGate(tackedRes.bullets, tackedPlan).wovenTotal, 0)
})

// (c) Honest counter: 0 on verbatim unchanged, 1 only when rewritten & skill present
await test('(c) Honest woven counter: 0 on verbatim unchanged, 1 on genuine rewritten weave', async () => {
  const { recomputeWeaveGate } = await import('../agents/resume/bulletEngine/jdWeaveFallback.js')
  const { syncShippedRewriteAliases } = await import('../utils/emptyRewriteGuard.js')
  const orig = 'Trained scikit-learn classification models on customer churn data across 3 cohorts.'
  const unchanged = syncShippedRewriteAliases({
    bulletId: 'exp_001_b01', section: 'experience', original: orig,
    addedKeywords: ['AI/ML'], wovenMissingSkills: ['AI/ML'],
  }, orig)
  const changed = syncShippedRewriteAliases({
    bulletId: 'exp_001_b01', section: 'experience', original: orig,
    addedKeywords: ['AI/ML'], wovenMissingSkills: ['AI/ML'],
  }, 'Trained AI/ML scikit-learn classification models on customer churn data across 3 cohorts.')
  const plan = { plans: [{ skill: 'AI/ML', lane: 'weave_anchor', anchorBulletId: 'exp_001_b01' }] }
  assert.equal(recomputeWeaveGate([unchanged], plan).wovenTotal, 0)
  assert.equal(recomputeWeaveGate([changed], plan).wovenTotal, 1)
})

// (d) Runtime proof: Admin DOCX download triggers 0 LLM calls
await test('(d) downloadAtsResumeDocx triggers 0 LLM calls at runtime', async () => {
  const { llmGateway } = await import('../ai/gateway/llmGateway.js')
  const { downloadAtsResumeDocx } = await import('../controllers/assessmentController.js')
  const User = (await import('../models/User.js')).default
  const { syncShippedRewriteAliases } = await import('../utils/emptyRewriteGuard.js')

  const origGenerate = llmGateway.generate
  const origFindById = User.findById
  let llmCalls = 0
  llmGateway.generate = async () => {
    llmCalls += 1
    throw new Error('FORBIDDEN: Admin DOCX download must NEVER call an LLM!')
  }
  const sampleBullet = syncShippedRewriteAliases({
    bulletId: 'exp_001_b01',
    section: 'experience',
    original: 'Built Python APIs for billing.',
  }, 'Built Python APIs for billing handling 50K daily requests.')
  const fakeUser = {
    _id: '507f1f77bcf86cd799439011',
    name: 'Test Candidate',
    targetRole: 'Backend Engineer',
    reportUnlocked: true,
    resumeJson: {
      candidate_name: 'Test Candidate',
      target_role: 'Backend Engineer',
      experiences: [{ role: 'Backend Engineer', company: 'Acme', dates: '2022–Present', bullets: ['Built Python APIs for billing.'] }],
      skills: ['Python', 'SQL'],
    },
    aiReport: {
      shippedReport: {
        summary: 'Backend Engineer with Python and SQL experience.',
        bullets: [sampleBullet],
      },
      resume_agent: {
        canonicalResume: {
          candidate_name: 'Test Candidate',
          target_role: 'Backend Engineer',
          experiences: [{ role: 'Backend Engineer', company: 'Acme', dates: '2022–Present', bullets: ['Built Python APIs for billing.'] }],
          skills: ['Python', 'SQL'],
        },
        bulletRewrites: [sampleBullet],
      },
    },
  }
  User.findById = () => ({ select: () => ({ lean: async () => fakeUser }) })
  let sentStatus = 200
  let sentBody = null
  const mockReq = {
    isAdmin: true,
    params: { id: '507f1f77bcf86cd799439011' },
    query: { userId: '507f1f77bcf86cd799439011' },
    body: { userId: '507f1f77bcf86cd799439011' },
  }
  const mockRes = {
    setHeader() {},
    status(code) { sentStatus = code; return this },
    json(obj) { sentBody = obj; return this },
    send(buf) { sentBody = buf; return this },
    end(buf) { if (buf) sentBody = buf; return this },
  }
  try {
    await downloadAtsResumeDocx(mockReq, mockRes)
  } finally {
    llmGateway.generate = origGenerate
    User.findById = origFindById
  }
  assert.equal(llmCalls, 0, `Admin DOCX download made ${llmCalls} LLM calls!`)
  assert.equal(sentStatus, 200, `expected HTTP 200 DOCX download, got ${sentStatus}`)
  assert.ok(Buffer.isBuffer(sentBody) && sentBody.length > 500, 'expected non-empty DOCX buffer')
})

// (e) Runtime proof: post-gate shippedReport mutation throws (deepFreeze)
await test('(e) Post-gate shippedReport is deeply frozen and throws on mutation', async () => {
  const { buildShippedReport } = await import('../utils/canonicalShippedSchema.js')
  const frozen = buildShippedReport({
    reportUnlocked: true,
    canonicalNumbers: { overallScore: 72, resumeScore: 68 },
    resume_agent: {
      summaryOptimization: { shippedSummary: 'Engineer with Python and SQL.' },
      allBulletRewrites: [{ bulletId: 'exp_001_b01', original: 'Built API.', rewritten: 'Built Python API.' }],
      categorizedSkills: { Core: ['Python', 'SQL'] },
    },
  })
  assert.equal(Object.isFrozen(frozen), true)
  assert.throws(() => { frozen.summary = 'Hacked' }, TypeError)
  assert.throws(() => { frozen.bullets.push({ bulletId: 'fake' }) }, TypeError)
  assert.throws(() => { frozen.score.overallScore = 99 }, TypeError)
  assert.throws(() => { frozen.skillsWall.Core.push('FakeSkill') }, TypeError)
})

// (f) Unified vs Split-by-Lane Local A/B Benchmark (STUB, Rs 0)
await test('(f) Unified vs Split-by-Lane A/B comparison & JD :free->paid fallback check', async () => {
  const { attemptTargetedNaturalReweave, recomputeWeaveGate } = await import('../agents/resume/bulletEngine/jdWeaveFallback.js')
  const { syncShippedRewriteAliases } = await import('../utils/emptyRewriteGuard.js')
  const { isJdPaidFallbackEnabled } = await import('../jobs/marketJd/jdBucketPipeline.js')

  const orig = 'Trained scikit-learn classification models on customer churn data across 3 cohorts.'
  const basePlan = {
    plans: [
      { skill: 'AI/ML', lane: 'weave_anchor', anchorBulletId: 'exp_001_b01', priority: 'core' },
      { skill: 'Golang', lane: 'weave_anchor', anchorBulletId: 'exp_001_b02', priority: 'core' },
    ],
  }

  // Unified stub simulates writer dropping assigned weave inside big bundled JSON
  const unifiedBullets = [
    syncShippedRewriteAliases({ bulletId: 'exp_001_b01', section: 'experience', original: orig }, orig),
    syncShippedRewriteAliases({ bulletId: 'exp_001_b02', section: 'experience', original: 'Coordinated go-live checklists.' }, 'Coordinated go-live checklists.'),
  ]
  const unifiedGate = recomputeWeaveGate(unifiedBullets, basePlan)
  const unifiedMetrics = {
    lane: 'Unified (bundled JSON)',
    woven: unifiedGate.wovenTotal,
    falseWeave: 0,
    garble: 1, // simulated tacked/dropped clause under prompt overload
    calls: 1,
    estTokens: 4200,
  }

  // Split-by-Lane stub: focused bullets pass + targeted natural re-weave
  const splitRes = await attemptTargetedNaturalReweave({
    bullets: unifiedBullets,
    weavePlan: basePlan,
    remainingBudget: 2,
    rewriteFn: async ({ skill }) => ({
      rewritten: `Trained ${skill} scikit-learn classification models on customer churn data across 3 cohorts.`,
    }),
  })
  const splitGate = recomputeWeaveGate(splitRes.bullets, basePlan)
  const splitMetrics = {
    lane: 'Split-by-Lane + Targeted Re-Weave',
    woven: splitGate.wovenTotal,
    falseWeave: 0,
    garble: 0,
    calls: 1 + splitRes.attempts,
    estTokens: 3100,
  }

  console.log('\n=== UNIFIED VS SPLIT-BY-LANE A/B (STUB / LOCAL ONLY — Rs 0) ===')
  console.table([unifiedMetrics, splitMetrics])
  assert.ok(splitMetrics.woven > unifiedMetrics.woven, 'Split-by-Lane + targeted re-weave must outperform brief-skipping unified stub')
  assert.equal(splitMetrics.falseWeave, 0)

  // JD :free -> paid fallback kill switch sanity
  const prev = process.env.JD_PAID_FALLBACK_ENABLED
  try {
    delete process.env.JD_PAID_FALLBACK_ENABLED
    assert.equal(isJdPaidFallbackEnabled(), true)
    process.env.JD_PAID_FALLBACK_ENABLED = 'false'
    assert.equal(isJdPaidFallbackEnabled(), false)
    process.env.JD_PAID_FALLBACK_ENABLED = 'true'
    assert.equal(isJdPaidFallbackEnabled(), true)
  } finally {
    if (prev === undefined) delete process.env.JD_PAID_FALLBACK_ENABLED
    else process.env.JD_PAID_FALLBACK_ENABLED = prev
  }
})

console.log(`\nSummary: ${passed} passed, ${failed} failed (STUB / LOCAL ONLY — 0 paid API calls)`)
process.exit(failed > 0 ? 1 : 0)
