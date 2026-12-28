/**
 * Sprint 2 P0 Verification Suite — STUB / LOCAL ONLY (ZERO paid API calls)
 *
 * Tests all 6 Sprint 2 invariants:
 *  (a) LinkedIn honesty: could-not-access/null -> zero recruiterSeo/headlines/thoughtLeadership leak;
 *      numeric score alone != verified access; zero invented FE fallbacks.
 *  (b) teaserRedactor: refuses LinkedIn restore without BOTH assessed && normalized slug match;
 *      teaserVisiblePercent drives real server-side redaction.
 *  (c) AppSettings fresh default: teaserModeEnabled === true.
 *  (d) Coupon unlock Option A permanent: redeemed coupon stays unlocked across 5+ regenerations.
 *  (e) Plan reads diagnosis + causeDossier preserves sponsor & jobType + RoadmapTimeline pending state.
 *  (f) ONE canonical score (null != 0), zero fake 50/68 fallbacks, unused batchWeaveBulletsWithLLM removed.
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

console.log('=== Sprint 2 P0 Verification (STUB / LOCAL ONLY — 0 paid API calls) ===')

// (a1) executeSinglePassSynthesis with null / could-not-access LinkedIn
await test('(a1) executeSinglePassSynthesis emits zero LinkedIn advice when unavailable', async () => {
  const { executeSinglePassSynthesis } = await import('../services/reportGeneration.js')
  const stubTriage = {
    targetRole: 'Data Engineer',
    deterministicScores: { overall: 64, marketAlignment: 55, impactAndMetrics: 50, atsCompatibility: 80 },
    quantifiedCount: 2,
    totalBullets: 4,
    metricRatio: 50,
    verifiedSkills: ['SQL', 'Python'],
    clusters: [{ name: 'Core Data', tools: ['SQL', 'Python'], demandPercentage: 80 }],
    clusterEvaluation: { coveragePercentage: 60, clusterBreakdown: [] },
    funnelDiagnosis: { phase: 'Phase 1', phaseName: 'Resume to Calls', totalApps90d: 40, calls90d: 1 },
    bulletPoints: ['Built ETL pipeline in Python.'],
  }
  const stubGenerate = async () => ({
    text: JSON.stringify({
      executiveSummary: 'Data Engineer with SQL and Python background.',
      primaryBottleneck: { title: 'Low callbacks', severity: 'MODERATE', diagnosis: 'Low metrics.', recommendedPivot: 'Add metrics.' },
      bulletRewrites: [],
      strategicRoadmap: [],
    }),
  })

  for (const liInput of [null, { status: 'could-not-access', dataAvailable: false, headline: 'Should Ignore' }]) {
    const out = await executeSinglePassSynthesis({
      triage: stubTriage,
      user: { answers: {} },
      resumeJson: { experience: [{ company: 'Acme', bullets: ['Built ETL pipeline in Python.'] }] },
      liveLinkedinData: liInput,
      liveLinkedinPosts: null,
      options: { generateFn: stubGenerate },
    })
    assert.equal(out.recruiterSeo, null, 'recruiterSeo must be null when LinkedIn unavailable')
    assert.deepEqual(out.optimizedHeadlines, [], 'optimizedHeadlines must be [] when LinkedIn unavailable')
    assert.equal(out.thoughtLeadership, null, 'thoughtLeadership must be null when LinkedIn unavailable')
  }
})

// (a2) linkedinIdentity.js: score != proof
await test('(a2) resolveLinkedInIdentity refuses to treat numeric score as proof of access', async () => {
  const { resolveLinkedInIdentity } = await import('../../src/lib/linkedinIdentity.js')
  const res = resolveLinkedInIdentity({
    linkedin_agent: { dataAvailable: false, score: 78, reason: 'scrape_failed' },
  })
  assert.equal(res.hasLinkedInData, false)
  assert.equal(res.couldNotAccess, true)
  assert.equal(res.score, null)
})

// (a3) LinkedInDeepDiagnosis.jsx: no invented FE defaults
await test('(a3) LinkedInDeepDiagnosis.jsx removes invented defaultSkills/richFallback/yoe=3', () => {
  const src = read('src/components/report/LinkedInDeepDiagnosis.jsx')
  assert.ok(!src.includes("let yoeNum = '3'"), 'yoeNum must not default to 3')
  assert.ok(!src.includes('const defaultSkills = isSoftwareRole'), 'defaultSkills must be removed')
  assert.ok(!src.includes('Over the past ${yoe}+ years, I have focused my engineering career'), 'richFallbackJourney must be removed')
  assert.ok(!src.includes("Client-side deterministic evaluation fallback"), 'client-side recruiterSeo fallback must be removed')
  assert.ok(!src.includes("The headline and About suggestions below are built from your resume only."), 'stale unavailable copy must be removed')
})

// (b1) teaserRedactor: requires BOTH assessed && slug match
await test('(b1) teaserRedactor refuses LinkedIn restore on unassessed or slug mismatch', async () => {
  const { redactReportForTeaser } = await import('../utils/teaserRedactor.js')

  // Case 1: unassessed
  const unassessed = redactReportForTeaser({
    user_answers: { linkedin: 'https://www.linkedin.com/in/alice-dev/' },
    linkedin_json: { fullName: 'Alice Dev', headline: 'Engineer', url: 'https://www.linkedin.com/in/alice-dev/' },
    linkedin_agent: { dataAvailable: false, reason: 'scrape_failed', score: 70 },
  }, { teaserModeEnabled: true, reportUnlocked: false, teaserVisiblePercent: 50 })
  assert.notEqual(unassessed.linkedin_agent?.dataAvailable, true, 'unassessed must not flip dataAvailable=true')
  assert.equal(unassessed.linkedin_json?.fullName, undefined, 'unassessed must not restore fullName')

  // Case 2: assessed=true but slug MISMATCH (bob scraped for alice URL)
  const mismatch = redactReportForTeaser({
    user_answers: { linkedin: 'https://www.linkedin.com/in/alice-dev/' },
    linkedin_json: { fullName: 'Bob Wrong', headline: 'Wrong Guy', url: 'https://www.linkedin.com/in/bob-wrong/' },
    linkedin_agent: { dataAvailable: true, score: 82, url: 'https://www.linkedin.com/in/bob-wrong/' },
  }, { teaserModeEnabled: true, reportUnlocked: false, teaserVisiblePercent: 50 })
  assert.equal(mismatch.linkedin_json?.fullName, undefined, 'slug mismatch must not restore wrong profile')
  assert.notEqual(mismatch.linkedin_agent?.fullName, 'Bob Wrong', 'slug mismatch must not leak wrong fullName')

  // Case 3: assessed=true AND normalized slug MATCH
  const matched = redactReportForTeaser({
    user_answers: { linkedin: 'https://www.linkedin.com/in/Alice-Dev/' },
    linkedin_json: { fullName: 'Alice Dev', headline: 'Senior Engineer', url: 'https://linkedin.com/in/alice-dev' },
    linkedin_agent: { dataAvailable: true, score: 76, url: 'https://linkedin.com/in/alice-dev' },
  }, { teaserModeEnabled: true, reportUnlocked: false, teaserVisiblePercent: 50 })
  assert.equal(matched.linkedin_agent?.dataAvailable, true, 'matching assessed profile must stay available')
  assert.equal(matched.linkedin_agent?.score, 76, 'matching assessed score must restore')
  assert.equal(matched.linkedin_json?.fullName, 'Alice Dev', 'matching assessed name must restore')
})

// (b2) teaserVisiblePercent drives server-side redaction
await test('(b2) teaserVisiblePercent drives real server-side bullet & keyword redaction', async () => {
  const { redactReportForTeaser } = await import('../utils/teaserRedactor.js')
  const hurtingBullets = Array.from({ length: 10 }, (_, i) => ({
    bulletId: `exp_001_b0${i}`,
    original: `Worked on service ${i}`,
    rewrite: `Built service ${i} reducing latency by ${10 + i}%`,
    verdict: 'hurting',
  }))
  const baseReport = {
    resume_agent: {
      dashboard: {
        score: 65,
        bulletAudit: hurtingBullets,
        keywordAlignment: {
          matchPercent: 40,
          missingMarketSkillsRanked: Array.from({ length: 10 }, (_, i) => ({ keyword: `Skill${i}`, percentage: 50 })),
        },
      },
    },
  }
  const lowPct = redactReportForTeaser(baseReport, { teaserModeEnabled: true, reportUnlocked: false, teaserVisiblePercent: 20 })
  const highPct = redactReportForTeaser(baseReport, { teaserModeEnabled: true, reportUnlocked: false, teaserVisiblePercent: 70 })
  const countUnlocked = (r) => (r.resume_agent?.dashboard?.bulletAudit || []).filter((b) => !b.locked).length
  assert.equal(countUnlocked(lowPct), 2, '20% of 10 hurting bullets should leave 2 unlocked')
  assert.equal(countUnlocked(highPct), 7, '70% of 10 hurting bullets should leave 7 unlocked')
  const lowKw = (lowPct.resume_agent?.dashboard?.keywordAlignment?.missingMarketSkillsRanked || []).filter((x) => !x.locked).length
  const highKw = (highPct.resume_agent?.dashboard?.keywordAlignment?.missingMarketSkillsRanked || []).filter((x) => !x.locked).length
  assert.ok(lowKw < highKw, `expected fewer visible missing keywords at 20% (${lowKw}) than 70% (${highKw})`)
})

// (c) AppSettings default teaserModeEnabled === true
await test('(c) AppSettings fresh DB default teaserModeEnabled is true', async () => {
  const { default: AppSettings } = await import('../models/AppSettings.js')
  assert.equal(AppSettings.schema.path('teaserModeEnabled').defaultValue, true)
})

// (d) Coupon unlock Option A permanent
await test('(d) Redeemed coupon stays permanently unlocked after 5+ regenerations', async () => {
  const { regenerationUnlockReset } = await import('../utils/unlockGrant.js')
  let user = {
    reportUnlocked: true,
    unlockedAt: new Date('2026-12-01T00:00:00Z'),
    accessGrant: { source: 'coupon', code: 'TRIAL9', grantedAt: new Date('2026-12-01T00:00:00Z'), preservedRegenerations: 0 },
  }
  for (let i = 1; i <= 5; i++) {
    const res = regenerationUnlockReset(user, { countRegeneration: true })
    assert.equal(res.preserved, true, `regen ${i} must stay preserved`)
    assert.equal(res.exhausted, false, `regen ${i} must never exhaust`)
    assert.equal(res.fields.reportUnlocked, true, `regen ${i} must stay unlocked`)
    assert.equal(res.fields.deliveredAt, null, `regen ${i} must reset deliveredAt`)
    user = { ...user, ...res.fields }
  }
  // Legacy exhausted coupon must also remain unlocked under Option A
  const legacyRes = regenerationUnlockReset({
    reportUnlocked: false,
    accessGrant: { source: 'coupon', code: 'OLD99', exhausted: true, preservedRegenerations: 99 },
  }, { countRegeneration: true })
  assert.equal(legacyRes.preserved, true)
  assert.equal(legacyRes.exhausted, false)
  assert.equal(legacyRes.fields.reportUnlocked, true)

  // Non-coupon unlock still resets on regeneration
  const nonCoupon = regenerationUnlockReset({
    reportUnlocked: true,
    accessGrant: { source: 'call_booked', grantedAt: new Date() },
  }, { countRegeneration: true })
  assert.equal(nonCoupon.preserved, false)
  assert.equal(nonCoupon.fields.reportUnlocked, false)
})

// (e1) causeDossier preserves sponsor & jobType
await test('(e1) causeDossier retains sponsor and jobType answers + evidence', async () => {
  const { buildCauseDossier } = await import('../services/dynamicDiagnosis/causeDossier.js')
  const dossier = buildCauseDossier({
    answers: {
      visa: 'F-1 OPT',
      sponsor: 'Yes, H-1B sponsorship required',
      jobType: 'Full-time',
      applications90d: 120,
      recruiterScreens: 1,
    },
    targetRole: 'Backend Engineer',
  })
  assert.equal(dossier.answers.sponsor, 'Yes, H-1B sponsorship required')
  assert.equal(dossier.answers.jobType, 'Full-time')
  assert.ok(dossier.evidence.some((e) => /sponsorship/i.test(e.label)), 'sponsor evidence must exist')
  assert.ok(dossier.evidence.some((e) => /job type/i.test(e.label)), 'jobType evidence must exist')
})

// (e2) generateDynamicActionPlan receives diagnosis cause/bottleneck in prompt
await test('(e2) generateDynamicActionPlan injects diagnosis cause, bottleneck, sponsor & jobType', async () => {
  const { generateDynamicActionPlan } = await import('../services/dynamicActionPlanAgent.js')
  let capturedPrompt = ''
  await generateDynamicActionPlan({
    targetRole: 'Backend Engineer',
    answers: { sponsor: 'Yes, H-1B required', jobType: 'Full-time', applications90d: 100, recruiterScreens: 1 },
    resumeJson: { experience: [{ company: 'Acme', bullets: ['Built APIs'] }] },
    verifiedSkills: ['Node.js', 'SQL'],
    missingSkills: ['Kubernetes'],
    diagnosis: {
      primaryCause: { statement: 'H-1B sponsorship filter blocks non-sponsor roles early' },
      bottleneck: { title: 'Sponsor Gate', stage: 'application', summary: 'Most roles auto-reject sponsorship.' },
      firstTest: { action: 'Apply to 10 verified sponsor companies this week' },
      unknowns: ['Exact ATS rejection reason'],
    },
    options: {
      generateFn: async (req) => {
        capturedPrompt = req.messages.map((m) => m.content).join('\n')
        return { text: '{}' }
      },
    },
  })
  assert.ok(capturedPrompt.includes('VERIFIED ROOT-CAUSE DIAGNOSIS'), 'prompt must include diagnosis block')
  assert.ok(capturedPrompt.includes('H-1B sponsorship filter blocks non-sponsor roles early'), 'prompt must include primaryCause')
  assert.ok(capturedPrompt.includes('Sponsor Gate'), 'prompt must include bottleneck title')
  assert.ok(capturedPrompt.includes('Yes, H-1B required'), 'prompt must include sponsor signal')
  assert.ok(capturedPrompt.includes('Full-time'), 'prompt must include jobType signal')
})

// (e3) reportGeneration awaits diagnosis before action plan + RoadmapTimeline removes hardcoded fallback
await test('(e3) reportGeneration wires diagnosis->actionPlan and RoadmapTimeline drops fake fallback', () => {
  const rg = read('backend/services/reportGeneration.js')
  assert.ok(rg.includes('const actionPlanPromise = dynamicPromise'), 'actionPlanPromise must await dynamicPromise')
  assert.ok(rg.includes('diagnosis: diag,'), 'diagnosis must be passed to generateDynamicActionPlan')

  const rt = read('src/components/report/RoadmapTimeline.jsx')
  assert.ok(!/:\s*getFallbackSevenDayPlan\(/.test(rt), 'RoadmapTimeline must not call getFallbackSevenDayPlan')
  assert.ok(!rt.includes('const defaultPhases = [phase30, phase60, phase90]'), 'RoadmapTimeline must not fall back to defaultPhases')
  assert.ok(rt.includes('action plan is pending'), 'RoadmapTimeline must render honest pending state')
})

// (f) null score stays null (never 0, 50, or 68) + unused import removed
await test('(f) null score guard + zero fake 50/68 fallbacks + batchWeaveBulletsWithLLM import removed', () => {
  const rg = read('backend/services/reportGeneration.js')
  assert.ok(rg.includes('if (resumeScore100 != null && (missingTargetCount >= 10 || marketMatchLow))'), 'Math.min null->0 bug must be guarded')

  const tp = read('src/components/report/TopPriorities.jsx')
  assert.ok(!tp.includes('|| 50'), 'TopPriorities fake 50 fallback must be removed')

  const guide = read('src/store/useReportGuideStore.js')
  assert.ok(!guide.includes('|| 68'), 'useReportGuideStore fake 68 fallback must be removed')

  const dd = read('src/components/report/DetailedDiagnosis.jsx')
  assert.ok(!dd.includes('88 : 68'), 'DetailedDiagnosis fake 88/68 fallback must be removed')

  const rsc = read('src/components/report/ResumeScoreCard.jsx')
  assert.ok(!rsc.includes('?? 68'), 'ResumeScoreCard fake 68 fallback must be removed')

  const rdd = read('src/components/report/ResumeDeepDiagnosis.jsx')
  assert.ok(!rdd.includes('|| 68'), 'ResumeDeepDiagnosis fake 68 fallback must be removed')

  const ac = read('backend/controllers/assessmentController.js')
  assert.ok(!ac.includes('batchWeaveBulletsWithLLM'), 'unused batchWeaveBulletsWithLLM import must be removed')
})

console.log(`\nSummary: ${passed} passed, ${failed} failed (STUB / LOCAL ONLY — 0 paid API calls)`)
process.exit(failed > 0 ? 1 : 0)
