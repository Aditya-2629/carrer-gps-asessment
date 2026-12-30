import assert from 'node:assert/strict'
import {
  condenseVerboseBullet,
  restoreLeadingPastTense,
  repairWeaveBoundarySpacing,
  buildShippedResume,
} from '../utils/canonicalShippedSchema.js'
import { computeScorecard } from '../agents/resume/scoring/resumeScorecard.js'
import { sanitizeFinalCandidateReport, deriveFunnelFromAnswers, performLocalPreTriage } from '../services/reportGeneration.js'
import { redactReportAsync, __redactCacheForTest } from '../utils/redactReportAsync.js'
import { isFunnelUnknown } from '../utils/canonicalIdentity.js'

console.log('=== Phase 6Z-8 Hostile Local Quality Gate Verification (Rs 0) ===')

const deepFreeze = (obj) => {
  if (!obj || typeof obj !== 'object' || Object.isFrozen(obj)) return obj
  Object.freeze(obj)
  for (const k of Object.keys(obj)) deepFreeze(obj[k])
  return obj
}

// 1. 76-word verbose project bullet -> condensed to <= 45 words without mid-clause truncation
const verbose76 = 'Architected and deployed an end-to-end automated supply chain analytics platform across regional distribution hubs integrating real-time ERP inventory telemetry with weekly executive forecasting reviews to eliminate recurring manual spreadsheet reconciliation steps. Furthermore, coordinated cross-functional engineering, operations, finance, and procurement stakeholders through phased rollout milestones, automated exception alerting, and standardized weekly variance reporting pipelines designed to improve data reliability and decision speed across global business units while reducing manual reporting overhead significantly across every single regional warehouse team.'
const origWords = verbose76.split(/\s+/).length
assert.ok(origWords >= 65, `fixture must be verbose (>=65 words), got ${origWords}`)
const condensed = condenseVerboseBullet(verbose76, 45)
const condensedWords = condensed.split(/\s+/).length
assert.ok(condensedWords <= 45, `expected <=45 words after condense, got ${condensedWords}`)
assert.ok(/[.!?]$/.test(condensed), `condensed bullet must end cleanly on sentence/clause boundary, got: "${condensed.slice(-20)}"`)
console.log(`PASS (1): Verbose ${origWords}-word project bullet condensed cleanly to ${condensedWords} words`)

// 2. Verb tense lock (Built -> Build) restores Built
assert.equal(
  restoreLeadingPastTense('Build automated KPI dashboards saving 6 hours per week.', 'Built automated KPI dashboards for leadership.'),
  'Built automated KPI dashboards saving 6 hours per week.',
  'Built -> Build downgrade must restore Built',
)
assert.equal(
  restoreLeadingPastTense('Manage weekly demand reviews with procurement.', 'Managed weekly demand reviews.'),
  'Managed weekly demand reviews with procurement.',
  'Managed -> Manage downgrade must restore Managed',
)
// Verify buildShippedResume wires tense lock + spacing repair + condense
const shipped = buildShippedResume({
  bullets: [
    {
      bulletId: 'exp_0_b0',
      section: 'experience',
      company: 'Acme',
      original: 'Built SQL dashboards for SAP implementation.',
      rewritten: 'Build SQL dashboards for SAP implementationwith stakeholders.',
    },
  ],
})
assert.ok(shipped.bullets[0].text.startsWith('Built '), `expected Built restored, got: ${shipped.bullets[0].text}`)
assert.ok(shipped.bullets[0].text.includes('implementation with'), `expected spacing repair, got: ${shipped.bullets[0].text}`)
console.log('PASS (2): Verb tense lock (Built -> Build) & buildShippedResume wiring verified')

// 3. Merged spacing integrity preserves NetSuite / PowerBI while separating implementationwith / excessstock
assert.equal(repairWeaveBoundarySpacing('Used implementationwith excessstock across teams.', 'Used SAP across teams.'), 'Used implementation with excess stock across teams.')
assert.equal(repairWeaveBoundarySpacing('Deployed NetSuite and PowerBI dashboards.', 'Deployed ERP tools.'), 'Deployed NetSuite and PowerBI dashboards.')
console.log('PASS (3): Spacing integrity separates implementationwith/excessstock while preserving NetSuite/PowerBI')

// 4. Pillar math & X-Ray count reconciliation matches Math.round(matched/total*100)
const sc = computeScorecard({
  analysis: { issues: [], strengths: [] },
  canonicalResume: {
    candidate: { name: 'A', email: 'a@b.com', phone: '555-010-2030', location: 'Austin, TX' },
    summary: 'Supply Chain Analyst.',
    experiences: [{ company: 'Acme', title: 'Analyst', dates: '2022 - Present', bullets: ['Built SQL dashboards reducing stockouts by 15%.', 'Managed weekly planning reviews.'] }],
    skills: ['SQL', 'SAP'],
  },
  keywordAlignment: {
    matchedCount: 17,
    totalTargetKeywords: 31,
    matchedInExperience: Array.from({ length: 17 }, (_, i) => `k${i}`),
    missingFromResume: Array.from({ length: 14 }, (_, i) => `m${i}`),
    skillsOnlyUnverified: [],
  },
  precomputedSignals: { quantification: { totalBullets: 2, quantifiedBullets: 1, density: 0.5 }, contactMerge: { emailDetected: true, phoneDetected: true }, bulletSignals: [] },
  validation: { warnings: [] },
  targetRole: 'Supply Chain Analyst',
  pageCount: 1,
})
assert.equal(sc.keywordAlignment.pct, Math.round((17 / 31) * 100), 'pct must equal Math.round(17/31*100)')
assert.equal(sc.summary.helping + sc.summary.hurting, sc.summary.xrayTotal, 'helping + hurting must equal xrayTotal')
console.log(`PASS (4): Pillar math (${sc.keywordAlignment.pct}% = 17/31) & X-Ray (${sc.summary.helping}+${sc.summary.hurting}=${sc.summary.xrayTotal}) reconciled`)

// 5. skipLinkedin=true with 5 days backfills cleanly to 7 distinct non-LinkedIn days (1..7)
const frozen5Day = deepFreeze({
  skipLinkedin: true,
  sevenDayQuickPlan: [
    { day: 1, title: 'Keyword & Bullet Audit', steps: ['Step A'] },
    { day: 2, title: 'Follow-Up Email Sprint', steps: ['Step B'] },
    { day: 3, title: 'Direct Company Portal Applications', steps: ['Step C'] },
    { day: 4, title: 'Self-Recorded Call Practice', steps: ['Step D'] },
    { day: 5, title: 'Funnel Velocity & Callback Calibration', steps: ['Step E'] },
  ],
})
const sevenDayOut = sanitizeFinalCandidateReport(frozen5Day, { skipLinkedin: true, funnelUnknown: true })
assert.equal(sevenDayOut.sevenDayQuickPlan.length, 7, `expected 7 days, got ${sevenDayOut.sevenDayQuickPlan.length}`)
assert.deepEqual(sevenDayOut.sevenDayQuickPlan.map((d) => d.day), [1, 2, 3, 4, 5, 6, 7])
const titlesSet = new Set(sevenDayOut.sevenDayQuickPlan.map((d) => d.title.toLowerCase()))
assert.equal(titlesSet.size, 7, 'all 7 backfilled days must be distinct')
assert.ok(!/linkedin/i.test(JSON.stringify(sevenDayOut.sevenDayQuickPlan)), 'zero LinkedIn references allowed in 7-day plan')
console.log('PASS (5): 5-day non-LinkedIn plan backfilled cleanly to 7 distinct days [1..7]')

// 6. Pre-unlock teaser with 18 shipped bullets preserves teaserMeta (locked > 0, unlocked === 0, zero leaks)
__redactCacheForTest.clear()
const raw18 = {
  skipLinkedin: true,
  user_answers: { phoneSkipped: true, phone: '555-867-5309' },
  canonicalNumbers: { overallScore: 72 },
  shippedReport: {
    bullets: Array.from({ length: 18 }, (_, i) => ({
      bulletId: `b_${i}`,
      verdict: i % 3 === 0 ? 'helping' : 'hurting',
      text: `Confidential full rewritten bullet text number ${i} with real metric ${i * 10}%.`,
      rewritten: `Confidential full rewritten bullet text number ${i} with real metric ${i * 10}%.`,
    })),
  },
}
const red18 = await redactReportAsync(raw18, {
  cacheKey: { id: 'hostile_6z8_18' },
  teaserModeEnabled: true,
  reportUnlocked: false,
  teaserVisiblePercent: 50,
})
assert.equal(red18.shippedReport.teaserMeta.shippedBulletsTotal, 18)
assert.equal(red18.shippedReport.teaserMeta.lockedBulletCount, 18)
assert.equal(red18.shippedReport.teaserMeta.unlockedFullTextBulletCount, 0)
const red18Json = JSON.stringify(red18)
assert.ok(!red18Json.includes('Confidential full rewritten bullet text'), 'zero full rewritten bullet text may leak')
assert.ok(!/867|5309/.test(red18Json), 'zero raw phone digits may leak')
assert.ok(!/LinkedIn Messaging/i.test(red18Json), 'zero LinkedIn Messaging may leak')
console.log('PASS (6): Pre-unlock teaser preserves 18 locked stubs with 0 full text, 0 phone digits, 0 LinkedIn Messaging')

// 7. Single canonical isFunnelUnknown helper drives null everywhere (zero 0 / 0.0%)
const unknownAns = { funnel90d: { applications90d: null, applications90dBand: 'not_sure', recruiterScreens: null, technicalRounds: null, offers: null } }
assert.equal(isFunnelUnknown(unknownAns), true)
assert.equal(isFunnelUnknown({ funnel90d: { applications90d: 50, recruiterScreens: 3 } }), false)
const df = deriveFunnelFromAnswers(unknownAns)
assert.equal(df.applications90d, null)
assert.equal(df.easyApplyPct, null)
assert.equal(df.callbackRate, null)
assert.equal(df.funnelDiagnosis.totalApps90d, null)
const pt = performLocalPreTriage({ resumeJson: { experiences: [], skills: ['SQL'] }, answers: unknownAns })
assert.equal(pt.funnelDiagnosis.totalApps90d, null)
assert.equal(pt.funnelDiagnosis.callRatePct, null)
console.log('PASS (7): Canonical isFunnelUnknown helper drives null everywhere (zero 0 / 0.0%)')

console.log('=== ALL PHASE 6Z-8 CHECKS PASSED (Rs 0 paid calls) ===')
