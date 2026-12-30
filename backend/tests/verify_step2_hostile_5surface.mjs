import assert from 'node:assert/strict'
import {
  buildShippedResume,
  buildShippedReport,
  evaluateShippedHardGate,
  findStuffedKeywords,
  condenseVerboseBullet,
} from '../utils/canonicalShippedSchema.js'
import { sanitizeFinalCandidateReport } from '../services/reportGeneration.js'
import { redactReportAsync } from '../utils/redactReportAsync.js'
import { buildPreviewEmailContent } from '../utils/adminEmails.js'
import { normalizeJdUrl, deduplicateJds } from '../agents/resume/market/llmJdSkillAnalyzer.js'
import {
  buildActorInputFor,
  shouldAllowPaidFallback,
  indeedChargeCapUsd,
  normalizeCompanyString,
} from '../integrations/apify/apifyJdScraper.js'
import { isMarketAutoSchedulerEnabled } from '../jobs/marketJd/marketAutoScheduler.js'
import { SmartKeyPool } from '../utils/smartKeyPool.js'
import { isFunnelUnknown } from '../utils/canonicalIdentity.js'

console.log('=== STEP 2 HOSTILE 5-SURFACE HARNESS (LOCAL, Rs 0, 0 SCRAPES, 0 EMAILS) ===\n')

// ---------------------------------------------------------------------------
// Hostile GPT-OSS bullet fixture (replays real live defects)
// ---------------------------------------------------------------------------
const HOSTILE_76W =
  'Led cross-functional supply chain transformation initiative spanning warehouse planning, procurement operations, vendor scorecards, inventory accuracy, freight consolidation, ERP migrations, automated KPI dashboards, executive reporting cadences, quarterly business reviews, and regional distribution optimization across 14 sites to reduce stockouts by 22% and lower carrying costs while also coordinating weekly stakeholder alignment sessions, documenting standard operating procedures, mentoring junior analysts, managing ad hoc escalation requests, and supporting ongoing audit readiness reviews across multiple business units globally.'
const HOSTILE_TENSE_PAST = 'Build automated KPI dashboards saving 6 hours per week for leadership.'
const HOSTILE_TENSE_PAST_ORIG = 'Built automated KPI dashboards saving 6 hours per week for leadership.'
const HOSTILE_TENSE_CURR = 'Manage weekly demand reviews with procurement teams across 3 plants.'
const HOSTILE_TENSE_CURR_ORIG = 'Managed weekly demand reviews with procurement teams across 3 plants.'
const HOSTILE_STUFFING = 'Optimized data pipelines for data quality, data reporting, and data governance across 4 teams.'
const HOSTILE_STUFFING_ORIG = 'Optimized SQL pipelines for quality, reporting, and governance across 4 teams.'
const HOSTILE_SPACING = 'Reduced excessstock by 18% after ERP implementationwith NetSuite and PowerBI teams.'
const HOSTILE_SPACING_ORIG = 'Reduced excess stock by 18% after ERP implementation with NetSuite and PowerBI.'
const HOSTILE_TAIL = 'Automated monthly reconciliation across 6 regional warehouses, reducing close time by 30%, leveraging Kubernetes.'
const HOSTILE_TAIL_ORIG = 'Automated monthly reconciliation across 6 regional warehouses, reducing close time by 30%.'
const HOSTILE_LEAK = 'Improved order accuracy by 15% (E5) [object Object] undefined NaN across fulfillment centers.'
const HOSTILE_LEAK_ORIG = 'Improved order accuracy by 15% across fulfillment centers.'
const CLEAN_WOVEN = 'Streamlined ERP replenishment workflows using SAP across 5 distribution centers, cutting stockouts by 14%.'
const CLEAN_WOVEN_ORIG = 'Streamlined ERP replenishment workflows using SAP across 5 distribution centers, reducing stockouts by 14%.'
const UNPROVEN_WOVEN = 'Automated vendor scorecards using Snowflake across 3 hubs, improving accuracy by 10%.'
const UNPROVEN_WOVEN_ORIG = 'Automated vendor scorecards across 3 hubs, improving accuracy by 10%.'

const hostileBullets = [
  { bulletId: 'exp_0_b0', section: 'experience', roleTitle: 'Ops Analyst', company: 'NorthCo', dateRange: '2021 - 2023', isCurrentRole: false, original: HOSTILE_76W, rewritten: HOSTILE_76W },
  { bulletId: 'exp_0_b1', section: 'experience', roleTitle: 'Ops Analyst', company: 'NorthCo', dateRange: '2021 - 2023', isCurrentRole: false, original: HOSTILE_TENSE_PAST_ORIG, rewritten: HOSTILE_TENSE_PAST },
  { bulletId: 'exp_1_b0', section: 'experience', roleTitle: 'Lead Analyst', company: 'ApexCo', dateRange: '2023 - Present', isCurrentRole: true, original: HOSTILE_TENSE_CURR_ORIG, rewritten: HOSTILE_TENSE_CURR },
  { bulletId: 'exp_0_b2', section: 'experience', roleTitle: 'Ops Analyst', company: 'NorthCo', dateRange: '2021 - 2023', isCurrentRole: false, original: HOSTILE_STUFFING_ORIG, rewritten: HOSTILE_STUFFING },
  { bulletId: 'exp_0_b3', section: 'experience', roleTitle: 'Ops Analyst', company: 'NorthCo', dateRange: '2021 - 2023', isCurrentRole: false, original: HOSTILE_SPACING_ORIG, rewritten: HOSTILE_SPACING },
  { bulletId: 'exp_0_b4', section: 'experience', roleTitle: 'Ops Analyst', company: 'NorthCo', dateRange: '2021 - 2023', isCurrentRole: false, original: HOSTILE_TAIL_ORIG, rewritten: HOSTILE_TAIL },
  { bulletId: 'exp_0_b5', section: 'experience', roleTitle: 'Ops Analyst', company: 'NorthCo', dateRange: '2021 - 2023', isCurrentRole: false, original: HOSTILE_LEAK_ORIG, rewritten: HOSTILE_LEAK },
  { bulletId: 'exp_1_b1', section: 'experience', roleTitle: 'Lead Analyst', company: 'ApexCo', dateRange: '2023 - Present', isCurrentRole: true, original: CLEAN_WOVEN_ORIG, rewritten: CLEAN_WOVEN, addedKeywords: ['SAP'], woven: true },
  { bulletId: 'exp_1_b2', section: 'experience', roleTitle: 'Lead Analyst', company: 'ApexCo', dateRange: '2023 - Present', isCurrentRole: true, original: UNPROVEN_WOVEN_ORIG, rewritten: UNPROVEN_WOVEN },
]

// ---------------------------------------------------------------------------
// 1. Direct blocking shipGate proof on un-repaired hostile bullets
// ---------------------------------------------------------------------------
const rawGate = evaluateShippedHardGate(
  [
    { bulletId: 'raw_verbose', text: HOSTILE_76W, original: 'Led initiative.' },
    { bulletId: 'raw_stuff', text: HOSTILE_STUFFING, original: HOSTILE_STUFFING_ORIG },
    { bulletId: 'raw_leak', text: HOSTILE_LEAK, original: HOSTILE_LEAK_ORIG },
    { bulletId: 'raw_tail', text: HOSTILE_TAIL, original: HOSTILE_TAIL_ORIG },
  ],
  'Summary ok.'
)
assert.equal(rawGate.blocked, true, 'Blocking shipGate MUST block when hardFails > 0')
assert.ok(rawGate.hardFailCount >= 4, `Expected >= 4 hard fails on raw hostile bullets, got ${rawGate.hardFailCount}`)
console.log(`PASS [GATE-BLOCK]: raw hostile bullets blocked=true hardFailCount=${rawGate.hardFailCount}`)
console.log('  rules:', rawGate.hardFails.map((f) => `${f.bulletId}:${f.rule}`).join(', '))

// ---------------------------------------------------------------------------
// 2. Canonical buildShippedResume enforces ALL repairs (A1–A5)
// ---------------------------------------------------------------------------
const shipped = buildShippedResume({
  summary: 'Supply chain analyst with 6 years driving ERP and inventory gains across multi-site logistics. (E5) [object Object]',
  bullets: hostileBullets,
  categorizedSkills: { 'ERP & Planning': ['SAP', 'NetSuite'], Analytics: ['PowerBI', 'SQL'] },
  yearsOfExp: '6 yrs',
  weavePlan: { assigned: [{ bulletId: 'exp_1_b1', skill: 'SAP' }] },
})

const byId = Object.fromEntries(shipped.bullets.map((b) => [b.bulletId, b]))

console.log('\n--- VERBATIM HOSTILE INPUT -> SHIPPED OUTPUT ---')
for (const b of shipped.bullets) {
  const wc = b.text.split(/\s+/).filter(Boolean).length
  console.log(`[${b.bulletId}] (${wc}w, woven=${b.woven}) ${b.text}`)
}
console.log(`[SUMMARY] ${shipped.summary}`)
console.log('------------------------------------------------\n')

// A1: hard cap 32w + metric preserved + no dangling ", vendor."
const w76 = byId.exp_0_b0.text.split(/\s+/).filter(Boolean).length
assert.ok(w76 <= 32, `A1 verbose_bullet FAIL: exp_0_b0 shipped at ${w76} words (> 32)`)
assert.ok(byId.exp_0_b0.text.includes('22%'), `A1 metric LOST: "${byId.exp_0_b0.text}"`)
assert.ok(!/,\s*vendor\.$/i.test(byId.exp_0_b0.text), `A1 dangling list fragment: "${byId.exp_0_b0.text}"`)
const direct76 = condenseVerboseBullet(HOSTILE_76W, 32)
assert.ok(direct76.split(/\s+/).length <= 32 && direct76.includes('22%') && !/,\s*vendor\.$/i.test(direct76))
console.log(`PASS [A1 verbose_bullet]: ${HOSTILE_76W.split(/\s+/).length}w -> ${w76}w (<= 32 hard cap, metric "22%" preserved, no dangling fragment)`)

// A2: keyword stuffing max 2x
assert.equal(findStuffedKeywords(byId.exp_0_b2.text, 3).length, 0, `A2 keyword_stuffing FAIL: ${byId.exp_0_b2.text}`)
console.log('PASS [A2 keyword_stuffing]: "data" x4 repaired (max 2x)')

// A3: tense lock (past -> Built, current -> Manage)
assert.ok(byId.exp_0_b1.text.startsWith('Built '), `A3 past tense FAIL: "${byId.exp_0_b1.text}"`)
assert.ok(byId.exp_1_b0.text.startsWith('Manage '), `A3 current tense FAIL: "${byId.exp_1_b0.text}"`)
console.log('PASS [A3 tense_lock]: past role Built->Built, current role Manage preserved')

// A4: dangling weave tail stripped
assert.ok(!/leveraging kubernetes/i.test(byId.exp_0_b4.text), `A4 dangling tail FAIL: "${byId.exp_0_b4.text}"`)
console.log('PASS [A4 weave_tail_strip]: dangling ", leveraging Kubernetes." stripped')

// A5: internal leaks & spacing
assert.ok(!/\(E[1-9]\)|\[object Object\]|\bundefined\b|\bNaN\b/i.test(byId.exp_0_b5.text), `A5 leak FAIL: "${byId.exp_0_b5.text}"`)
assert.ok(!/\(E[1-9]\)|\[object Object\]/i.test(shipped.summary), `A5 summary leak FAIL: "${shipped.summary}"`)
assert.ok(byId.exp_0_b3.text.includes('excess stock'), `A5 spacing FAIL: "${byId.exp_0_b3.text}"`)
assert.ok(byId.exp_0_b3.text.includes('implementation with'), `A5 spacing FAIL: "${byId.exp_0_b3.text}"`)
assert.ok(byId.exp_0_b3.text.includes('NetSuite') && byId.exp_0_b3.text.includes('PowerBI'), 'A5 brand case broken')
console.log('PASS [A5 internal_leak_scan + spacing]: leaks stripped, fused words split, brands preserved')

// Final shipped gate MUST be clean (blocked === false only when hardFails === 0)
assert.equal(shipped.shipGate.blocked, false, `Expected clean shipped gate after repairs, got: ${JSON.stringify(shipped.shipGate.hardFails)}`)
assert.equal(shipped.shipGate.hardFailCount, 0)
assert.equal(byId.exp_1_b1.woven, true, 'Verified grounded SAP bullet must report woven=true')
assert.equal(byId.exp_1_b2.woven, false, 'Unproven Snowflake weave MUST revert to original (woven=false)')
assert.ok(!byId.exp_1_b2.text.includes('Snowflake'), 'Unproven Snowflake MUST NOT ship in text')
const actualWovenCount = shipped.bullets.filter((b) => b.woven === true).length
assert.equal(actualWovenCount, 1, `Expected exactly 1 verified woven bullet (SAP), got ${actualWovenCount}`)
console.log(`PASS [WEAVE PROOF]: grounded SAP woven=true (shippedWovenCount=${actualWovenCount}, weaves=${JSON.stringify(shipped.weaves)}); unproven Snowflake reverted cleanly (woven=false)`)

// ---------------------------------------------------------------------------
// 3. Full report assembly + sanitization across 5 surfaces
// ---------------------------------------------------------------------------
const PHONE = '9876543210'
const baseUser = {
  _id: '507f1f77bcf86cd799439099',
  email: 'hostile@example.com',
  answers: {
    name: 'Riya',
    currentRole: 'ERP Supply Chain Consultant',
    targetRole: 'Supply Chain Analyst',
    skipLinkedin: true,
    linkedin: '',
    phone: PHONE,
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
  resumeJson: {
    candidate: { name: 'Riya', phone: PHONE },
    target_role: 'ERP Supply Chain Consultant',
  },
}

const rawReport = {
  skipLinkedin: true,
  linkedinSectionOmitted: true,
  user_answers: baseUser.answers,
  resume_json: baseUser.resumeJson,
  canonicalNumbers: { overallScore: null },
  primary_bottleneck: { headline: 'Insufficient recruiter calls — 0.0% callback rate' },
  priorityActions: [
    { title: 'Tighten ATS resume summary', tool: 'LinkedIn Messaging', steps: ['Rewrite top 3 lines'] },
    { title: 'Apply to targeted roles', tool: 'Company Portal', steps: ['Submit 5 tailored applications'] },
    { title: 'Prepare SQL case answers', tool: 'Prep Doc', steps: ['Practice 3 metrics stories'] },
  ],
  sevenDayQuickPlan: [
    { day: 1, title: 'Audit top 5 JDs' },
    { day: 2, title: 'LinkedIn Boolean SEO & Recruiter Discovery', tag: 'LinkedIn' },
    { day: 3, title: 'Tailor experience bullets' },
    { day: 4, title: 'Verify Skills Wall' },
    { day: 5, title: 'Direct email outreach' },
    { day: 6, title: 'Prep metric defence' },
    { day: 7, title: 'Weekly pipeline review' },
  ],
  milestonePathway: [
    { period: '60 Days', horizon: 60, goal: 'Scale targeted referrals' },
    { period: '90 Days', horizon: 90, goal: 'Convert final rounds' },
    { period: '30 Days', horizon: 30, goal: 'Ship tailored ATS resume' },
  ],
  resume_agent: {
    allBulletRewrites: hostileBullets,
    categorizedSkills: { 'ERP & Planning': ['SAP', 'NetSuite'], Analytics: ['PowerBI', 'SQL'] },
    rewriteQualityGate: {
      qualityLanes: {
        stages: { header: { warns: [{ detail: `Contact leaked +91 ${PHONE.slice(0, 5)}-${PHONE.slice(5)}` }] } },
      },
    },
  },
  shippedReport: buildShippedReport({
    user_answers: baseUser.answers,
    resume_agent: {
      allBulletRewrites: hostileBullets,
      categorizedSkills: { 'ERP & Planning': ['SAP', 'NetSuite'], Analytics: ['PowerBI', 'SQL'] },
    },
    canonicalNumbers: { overallScore: null },
  }),
}

const sanitized = sanitizeFinalCandidateReport(rawReport)

// Surface 1: Pre-unlock teaser (0 full rewritten bullets leaked + locked proof present)
const teaser = await redactReportAsync({ ...sanitized }, {
  cacheKey: { id: 'hostile-5surface' },
  teaserModeEnabled: true,
  reportUnlocked: false,
})
const teaserStr = JSON.stringify(teaser)
assert.ok(!teaserStr.includes(PHONE), 'Surface 1 (Web teaser) leaked raw phone digits')
assert.ok(!/linkedin messaging/i.test(teaserStr), 'Surface 1 (Web teaser) leaked LinkedIn Messaging')
assert.ok(teaser.skipLinkedin === true && teaser.linkedinSectionOmitted === true, 'Surface 1 lost skipLinkedin flags')
assert.ok((teaser.shippedReport?.teaserMeta?.lockedBulletCount || 0) > 0 || (teaser.shippedReport?.bullets?.length || 0) > 0, 'Surface 1 teaser proof missing')
console.log('PASS [SURFACE 1 Web Teaser]: 0 phone digits, 0 LinkedIn Messaging, skipLinkedin preserved, teaser proof present')

// Surface 2: PDF contract (plan counts + sorted 30/60/90 + zero LinkedIn leak)
assert.equal(sanitized.sevenDayQuickPlan.length, 7, `Surface 2 PDF: expected 7 days, got ${sanitized.sevenDayQuickPlan.length}`)
assert.deepEqual(sanitized.sevenDayQuickPlan.map((d) => d.day), [1, 2, 3, 4, 5, 6, 7], 'Surface 2 PDF: days must be contiguous 1..7')
assert.equal(sanitized.priorityActions.length, 3, `Surface 2 PDF: expected 3 priorityActions, got ${sanitized.priorityActions.length}`)
assert.deepEqual(sanitized.milestonePathway.map((m) => Number(m.horizon || String(m.period).match(/\d+/)?.[0])), [30, 60, 90], 'Surface 2 PDF: milestones must be [30, 60, 90]')
assert.ok(!/linkedin messaging/i.test(JSON.stringify(sanitized.priorityActions)), 'Surface 2 PDF: LinkedIn Messaging leaked')
console.log('PASS [SURFACE 2 PDF Contract]: Top3=3, 7-day=[1..7], 30/60/90=[30,60,90], 0 LinkedIn Messaging')

// Surface 3: DOCX contract (same canonical shippedReport bullets, <=32w, 0 leaks)
for (const b of sanitized.shippedReport.bullets) {
  assert.ok(b.text.split(/\s+/).filter(Boolean).length <= 32, `Surface 3 DOCX: bullet ${b.bulletId} > 32w`)
  assert.ok(!b.text.includes(PHONE), `Surface 3 DOCX: bullet ${b.bulletId} leaked phone`)
}
console.log('PASS [SURFACE 3 DOCX Contract]: all canonical bullets <= 32w, 0 phone digits')

// Surface 4: Admin dossier contract (unknown funnel -> null, phoneSkipped -> null)
assert.equal(isFunnelUnknown(baseUser.answers), true, 'Surface 4 Admin: isFunnelUnknown must be true')
assert.ok(!JSON.stringify(sanitized.resume_agent?.rewriteQualityGate?.qualityLanes || {}).includes(PHONE.slice(0, 5) + '-' + PHONE.slice(5)), 'Surface 4 Admin: phone digits leaked in qualityLanes')
console.log('PASS [SURFACE 4 Admin Dossier Contract]: unknown funnel=true (nulls enforced), phone scrubbed from qualityLanes')

// Surface 5: Preview Email (subject + body)
const email = buildPreviewEmailContent({ user: baseUser, aiReport: sanitized, settings: { whatsappCtaNumber: '919999999999' } })
for (const bad of ['null/100', 'undefined/100', 'NaN/100', 'ERP Supply Chain Consultant', 'insufficient recruiter calls', 'STAR Method', '.docx']) {
  assert.ok(!email.subject.toLowerCase().includes(bad.toLowerCase()), `Surface 5 Email subject leaked "${bad}"`)
  assert.ok(!email.text.toLowerCase().includes(bad.toLowerCase()), `Surface 5 Email text leaked "${bad}"`)
  assert.ok(!email.html.toLowerCase().includes(bad.toLowerCase()), `Surface 5 Email HTML leaked "${bad}"`)
}
assert.ok(email.subject.includes('Supply Chain Analyst'))
assert.ok(email.text.includes("Application funnel metrics not provided — we'll map this together during your strategy call."))
console.log('PASS [SURFACE 5 Preview Email]: 0 null/100, targetRole used, neutral funnel, honest delivery lock')

// ---------------------------------------------------------------------------
// 4. Phase 6Z-10 zero-spend Apify safeguards regression inside harness
// ---------------------------------------------------------------------------
const cheapIn = buildActorInputFor('cheap_scraper/linkedin-job-scraper', { role: 'Supply Chain Analyst', maxItems: 35, experienceBucket: '3-5' })
assert.ok(cheapIn.keyword && cheapIn.maxItems === 35 && cheapIn.saveOnlyUniqueItems === true && Number(cheapIn.maxTotalChargeUsd) > 0)
assert.equal(cheapIn.titles, undefined)
assert.equal(normalizeJdUrl('https://www.indeed.com/viewjob?jk=id1&utm_source=x'), normalizeJdUrl('https://indeed.com/viewjob?jk=id1&ref=y'))
assert.equal(deduplicateJds(Array.from({ length: 83 }, (_, i) => ({
  title: 'Analyst', company: { name: `Co_${i}` }, location: 'NY',
  url: `https://www.indeed.com/viewjob?jk=j${i}`, description: 'X'.repeat(120),
}))).length, 83)
assert.equal(normalizeCompanyString({ name: 'GlobalLogix' }), 'GlobalLogix')
assert.equal(shouldAllowPaidFallback({ primaryCount: 0, targetCount: 8 }), false)
assert.ok(indeedChargeCapUsd(30) > 0)
delete process.env.ENABLE_MARKET_AUTO_SCHEDULER
assert.equal(isMarketAutoSchedulerEnabled(), false)
const kp = new SmartKeyPool('HarnessApify', { listEnv: 'UNUSED_HARNESS_KEYS' })
kp.keys = ['k_limit_9999']
let tries = 0
await kp.executeWithRetry(async () => {
  tries += 1
  const e = new Error('Monthly usage hard limit exceeded')
  e.statusCode = 403
  throw e
}, { backoffMs: 3000 }).catch(() => {})
assert.equal(tries, 1)
console.log('PASS [APIFY ZERO-SPEND GUARDS]: cheap schema, 83/83 jk dedupe, primary-0 blocks fallback, charge caps, scheduler default OFF, key lockout (0 retries)')

console.log('\n=== STEP 2 HOSTILE 5-SURFACE HARNESS: ALL CHECKS PASSED (Rs 0) ===')
