import assert from 'node:assert/strict'
import { normalizeJdUrl, deduplicateJds } from '../agents/resume/market/llmJdSkillAnalyzer.js'
import {
  buildActorInputFor,
  shouldAllowPaidFallback,
  indeedChargeCapUsd,
  actorChargeCapUsd,
  normalizeCompanyString,
  isDailyApifyBudgetExceeded,
  recordDailyApifySpendUsd,
  resetDailyApifySpendForTest,
} from '../integrations/apify/apifyJdScraper.js'
import {
  isMarketAutoSchedulerEnabled,
  recordSchedulerOutcome,
  getSchedulerCircuitState,
  resetSchedulerStateForTest,
  MAX_CONSECUTIVE_FAILURES,
} from '../jobs/marketJd/marketAutoScheduler.js'
import { SmartKeyPool } from '../utils/smartKeyPool.js'
import { buildPreviewEmailContent } from '../utils/adminEmails.js'

console.log('=== Phase 6Z-10 Stop Apify $5 Bleed + Preview Email Verification (Rs 0) ===\n')

// ---------------------------------------------------------------------------
// 1. Bug 2: 83 Indeed viewjob?jk=<unique> -> >= 80 unique; same jk + utm_* -> 1
// ---------------------------------------------------------------------------
const indeedJds = Array.from({ length: 83 }, (_, i) => ({
  title: `Supply Chain Analyst ${i % 5}`,
  company: { name: `UniqueCorp_${i}` },
  location: 'Chicago, IL',
  url: `https://www.indeed.com/viewjob?jk=abc123job${String(i).padStart(3, '0')}&utm_source=feed&ref=home`,
  description: 'A'.repeat(120),
}))
const deduped83 = deduplicateJds(indeedJds)
assert.ok(deduped83.length >= 80, `Expected >= 80 unique Indeed JDs after dedupe, got ${deduped83.length}`)

const sameJkDupes = [
  {
    title: 'Data Engineer',
    company: 'Acme Inc',
    location: 'Austin, TX',
    url: 'https://www.indeed.com/viewjob?jk=same999&utm_source=email&trackingId=1',
    description: 'B'.repeat(120),
  },
  {
    title: 'Data Engineer',
    company: 'Acme Inc',
    location: 'Austin, TX',
    url: 'https://indeed.com/viewjob?jk=same999&utm_medium=social&ref=abc',
    description: 'B'.repeat(120),
  },
]
assert.equal(normalizeJdUrl(sameJkDupes[0].url), normalizeJdUrl(sameJkDupes[1].url), 'Same jk with different utm_* must normalize identically')
assert.equal(deduplicateJds(sameJkDupes).length, 1, 'Same jk with different utm_* must collapse to 1')
assert.equal(normalizeCompanyString({ name: 'Acme Logistics' }), 'Acme Logistics', 'Company object must normalize cleanly')
assert.equal(normalizeCompanyString('[object Object]'), 'Enterprise Employer', '[object Object] must fall back')
console.log(`PASS (1): Indeed jk dedupe (${deduped83.length}/83 unique, same jk+utm -> 1) + normalizeCompanyString verified`)

// ---------------------------------------------------------------------------
// 2. Bug 1: cheap_scraper input from buildActorInputFor (no titles/rows/proxy)
// ---------------------------------------------------------------------------
const cheapInput = buildActorInputFor('cheap_scraper/linkedin-job-scraper', {
  role: 'Supply Chain Analyst',
  specialization: 'general',
  locations: ['United States'],
  maxItems: 35,
  experienceBucket: '3-5',
})
assert.ok(typeof cheapInput.keyword === 'string' && cheapInput.keyword.length > 0, 'cheap_scraper input must have keyword')
assert.equal(cheapInput.maxItems, 35, 'cheap_scraper maxItems must be total requested')
assert.ok(Number(cheapInput.maxTotalChargeUsd) > 0, 'cheap_scraper must include explicit maxTotalChargeUsd')
assert.ok(Array.isArray(cheapInput.jobTitleExclude) && cheapInput.jobTitleExclude.length > 0, 'cheap_scraper must include band-wise jobTitleExclude')
assert.equal(cheapInput.saveOnlyUniqueItems, true, 'cheap_scraper must set saveOnlyUniqueItems: true')
assert.equal(cheapInput.titles, undefined, 'cheap_scraper input must NOT contain bebity titles')
assert.equal(cheapInput.rows, undefined, 'cheap_scraper input must NOT contain bebity rows')
assert.equal(cheapInput.proxy, undefined, 'cheap_scraper input must NOT contain bebity proxy')
console.log(`PASS (2): cheap_scraper schema verified (keyword="${cheapInput.keyword}", maxItems=${cheapInput.maxItems}, cap=$${cheapInput.maxTotalChargeUsd}, no titles/rows/proxy)`)

// ---------------------------------------------------------------------------
// 3. Bug 3: Primary 0 results -> 0 paid fallback calls allowed
// ---------------------------------------------------------------------------
resetDailyApifySpendForTest()
assert.equal(shouldAllowPaidFallback({ primaryCount: 0, targetCount: 8 }), false, 'Primary 0 MUST block paid fallback')
assert.equal(shouldAllowPaidFallback({ primaryCount: 3, targetCount: 8 }), true, 'Thin primary (3 > 0 && < 8) allows capped fallback inside budget')
assert.equal(shouldAllowPaidFallback({ primaryCount: 10, targetCount: 8 }), false, 'Sufficient primary (10 >= 8) skips fallback')

// Daily spend hard-stop blocks fallback
const prevBudget = process.env.APIFY_DAILY_BUDGET_USD
process.env.APIFY_DAILY_BUDGET_USD = '0.50'
recordDailyApifySpendUsd(0.55)
assert.equal(isDailyApifyBudgetExceeded(), true, 'Daily spend >= limit must trip hard-stop')
assert.equal(shouldAllowPaidFallback({ primaryCount: 3, targetCount: 8 }), false, 'Exceeded daily budget must block fallback')
if (prevBudget === undefined) delete process.env.APIFY_DAILY_BUDGET_USD
else process.env.APIFY_DAILY_BUDGET_USD = prevBudget
resetDailyApifySpendForTest()
console.log('PASS (3): Primary 0 blocks paid fallback + APIFY_DAILY_BUDGET_USD hard-stop verified')

// ---------------------------------------------------------------------------
// 4. Bug 3: Every actor call has explicit maxTotalChargeUsd (Indeed included)
// ---------------------------------------------------------------------------
const indeedInput = buildActorInputFor('misceres/indeed-scraper', { role: 'Product Manager', maxItems: 30 })
assert.ok(Number(indeedInput.maxTotalChargeUsd) > 0, 'Indeed input must include explicit maxTotalChargeUsd')
assert.ok(indeedChargeCapUsd(30) > 0, 'indeedChargeCapUsd must return positive cap')
assert.ok(actorChargeCapUsd('harvestapi/linkedin-job-search', 30) > 0, 'Harvest charge cap must be positive')
assert.ok(actorChargeCapUsd('cheap_scraper/linkedin-job-scraper', 30) > 0, 'Cheap charge cap must be positive')
console.log(`PASS (4): Explicit maxTotalChargeUsd on all actors (indeed=$${indeedInput.maxTotalChargeUsd}, cheap=$${cheapInput.maxTotalChargeUsd})`)

// ---------------------------------------------------------------------------
// 5. Bug 4: Scheduler default OFF, fake success blocked, 3 failures circuit break
// ---------------------------------------------------------------------------
const prevSched = process.env.ENABLE_MARKET_AUTO_SCHEDULER
const prevNodeEnv = process.env.NODE_ENV
delete process.env.ENABLE_MARKET_AUTO_SCHEDULER
process.env.NODE_ENV = 'production'
assert.equal(isMarketAutoSchedulerEnabled(), false, 'Scheduler MUST default OFF even in production')
process.env.ENABLE_MARKET_AUTO_SCHEDULER = 'true'
assert.equal(isMarketAutoSchedulerEnabled(), true, 'Scheduler enables ONLY when ENABLE_MARKET_AUTO_SCHEDULER=true')
if (prevSched === undefined) delete process.env.ENABLE_MARKET_AUTO_SCHEDULER
else process.env.ENABLE_MARKET_AUTO_SCHEDULER = prevSched
if (prevNodeEnv === undefined) delete process.env.NODE_ENV
else process.env.NODE_ENV = prevNodeEnv

resetSchedulerStateForTest()
const logs = []
const origLog = console.log
console.log = (...args) => { logs.push(args.join(' ')) }
try {
  const r1 = recordSchedulerOutcome({ bucketKey: 'test::3-5', prevCount: 10, result: { success: false, jobCount: 10 } })
  const r2 = recordSchedulerOutcome({ bucketKey: 'test::3-5', prevCount: 10, result: { success: true, jobCount: 10 } }) // no increase = not complete
  const r3 = recordSchedulerOutcome({ bucketKey: 'test::3-5', prevCount: 10, error: new Error('boom') })
  assert.equal(r1.ok, false)
  assert.equal(r2.ok, false)
  assert.equal(r3.ok, false)
  assert.equal(r3.consecutiveFailures, MAX_CONSECUTIVE_FAILURES)
  assert.equal(r3.circuitBroken, true)
  assert.equal(getSchedulerCircuitState().circuitBroken, true)
  assert.equal(logs.some((l) => l.includes('Successfully completed')), false, 'Fake "Successfully completed" MUST NOT be logged on failure/zero-increase')
} finally {
  console.log = origLog
  resetSchedulerStateForTest()
}
console.log('PASS (5): Scheduler default OFF, no fake success log, 3-failure circuit breaker verified')

// ---------------------------------------------------------------------------
// 6. Bug 4: SmartKeyPool immediate lockout on Monthly usage hard limit exceeded
// ---------------------------------------------------------------------------
const pool = new SmartKeyPool('ApifyTestLockout', { listEnv: 'UNUSED_TEST_ENV_LIST_6Z10' })
pool.keys = ['test_hard_limit_key_1234']
let invokeCount = 0
const t0 = Date.now()
let lockoutErr = null
try {
  await pool.executeWithRetry(async () => {
    invokeCount += 1
    const e = new Error('Monthly usage hard limit exceeded')
    e.statusCode = 403
    throw e
  }, { backoffMs: 3000 })
} catch (err) {
  lockoutErr = err
}
const elapsedMs = Date.now() - t0
assert.ok(lockoutErr, 'SmartKeyPool must throw on hard usage limit')
assert.equal(invokeCount, 1, `Expected 1 invocation (0 retries) on hard limit, got ${invokeCount}`)
assert.ok(elapsedMs < 1500, `Expected immediate lockout without 3s backoff, took ${elapsedMs}ms`)
assert.ok((pool.cooldowns.get('test_hard_limit_key_1234') || 0) > Date.now() + 3600_000, 'Key must be placed on long cooldown')
console.log(`PASS (6): SmartKeyPool immediate lockout (invocations=${invokeCount}, elapsed=${elapsedMs}ms, 0 retries)`)

// ---------------------------------------------------------------------------
// 7. Part B: Preview Email Scenario A (null score + unknown funnel + currentRole !== targetRole)
// ---------------------------------------------------------------------------
const scenarioA = buildPreviewEmailContent({
  user: {
    _id: '507f1f77bcf86cd799439011',
    email: 'candidate@example.com',
    answers: {
      name: 'Aarav',
      currentRole: 'ERP Supply Chain Consultant',
      targetRole: 'Supply Chain Analyst',
      funnel90d: {
        applications90d: null,
        recruiterScreens: null,
        technicalRounds: null,
        finalRounds: null,
        offers: null,
      },
      applications90dBand: 'not_sure',
    },
    resumeJson: {
      candidate: { name: 'Aarav' },
      target_role: 'ERP Supply Chain Consultant',
    },
  },
  aiReport: {
    primary_bottleneck: {
      headline: 'Insufficient recruiter calls — Phase 2 screening conversion',
    },
  },
  settings: { whatsappCtaNumber: '919999999999' },
})

console.log('\n--- SCENARIO A (VERBATIM SUBJECT) ---')
console.log(scenarioA.subject)
console.log('\n--- SCENARIO A (VERBATIM TEXT BODY) ---')
console.log(scenarioA.text)
console.log('---------------------------------------\n')

for (const bad of ['null/100', 'undefined/100', 'NaN/100', 'ERP Supply Chain Consultant', 'insufficient recruiter calls', 'no recruiter callbacks', 'STAR Method', '.docx']) {
  assert.ok(!scenarioA.subject.toLowerCase().includes(bad.toLowerCase()), `Subject leaked "${bad}"`)
  assert.ok(!scenarioA.text.toLowerCase().includes(bad.toLowerCase()), `Text leaked "${bad}"`)
  assert.ok(!scenarioA.html.toLowerCase().includes(bad.toLowerCase()), `HTML leaked "${bad}"`)
}
assert.ok(scenarioA.subject.includes('Supply Chain Analyst'))
assert.ok(scenarioA.text.includes("Application funnel metrics not provided — we'll map this together during your strategy call."))
assert.ok(scenarioA.text.includes('proof-backed ATS resume bullet rewrites'))
console.log('PASS (7): Preview Email Scenario A verified')

// ---------------------------------------------------------------------------
// 8. Part B: Preview Email Scenario B (canonical score 62 + known funnel)
// ---------------------------------------------------------------------------
const scenarioB = buildPreviewEmailContent({
  user: {
    _id: '507f1f77bcf86cd799439012',
    email: 'known@example.com',
    answers: {
      name: 'Meera',
      targetRole: 'Product Operations Manager',
      funnel90d: { applications90d: 45, recruiterScreens: 6, technicalRounds: 2, finalRounds: 1, offers: 0 },
    },
    resumeJson: { candidate: { name: 'Meera' } },
  },
  aiReport: {
    canonicalNumbers: { overallScore: 62 },
    overallScore: 62,
    career_health_score: { overall: 62 },
    primary_bottleneck: { headline: 'Low conversion from technical round to final round' },
  },
  settings: { whatsappCtaNumber: '919999999999' },
})
assert.ok(scenarioB.subject.includes('(62/100)'))
assert.ok(scenarioB.text.includes('Career Health Score: 62/100'))
assert.ok(scenarioB.html.includes('62/100'))
console.log('PASS (8): Preview Email Scenario B verified (62/100)')

console.log('\n=== ALL 8 PHASE 6Z-10 STOP-BLEED & EMAIL CHECKS PASSED (Rs 0 paid calls, 0 scrapes, 0 emails) ===')
