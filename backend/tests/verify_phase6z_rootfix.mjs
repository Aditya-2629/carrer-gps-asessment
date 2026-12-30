import assert from 'node:assert/strict'
import { sanitizeFinalCandidateReport, deriveFunnelFromAnswers, performLocalPreTriage } from '../services/reportGeneration.js'
import { sanitizeActionPlanQuality, stripActionPlanPromptLeaks } from '../services/dynamicActionPlanAgent.js'
import { buildShippedResume } from '../utils/canonicalShippedSchema.js'
import { computeScorecard } from '../agents/resume/scoring/resumeScorecard.js'
import { buildDiagnosisMessages } from '../services/dynamicDiagnosis/diagnosisPrompt.js'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname6z = path.dirname(fileURLToPath(import.meta.url))
const root6z = path.resolve(__dirname6z, '../..')

console.log('=== Phase 6Z Root-Cause Verification (job 6b3439d5 shape) ===')

// Reproduce exact job 6b3439d5 shape
const day2Leaked = {
  day: 'Day 2',
  title: 'Run targeted search',
  tag: 'LinkedIn Boolean SEO & Recruiter Discovery',
  skillOrChannel: 'LinkedIn Boolean SEO & Recruiter Discovery',
  steps: ['Filter titles.'],
}
const day4Script = {
  day: 'Day 4',
  title: 'Follow up with teams',
  steps: ['Send the 50-word DM using the coldOutreachScript, customizing the metric.'],
}
const jobShape = {
  skipLinkedin: true,
  linkedinSectionOmitted: true,
  executiveSummary: 'You have 5+ years in SAP. Your resume shows 0 recruiter calls in , so adding numbers helps.',
  primaryBottleneck: {
    title: 'Application stage',
    commentResponse: 'You said you do not know. The data shows you have made no applications in the past 90 days, so no calls came in.',
    diagnosis: '0 recruiter calls in , across an inactive window.',
  },
  priorityActions: [
    { title: 'Submit 5 targeted job applications using easy-apply or one-click methods' },
    { title: 'Quantify top SQL bullets', goal: 'Add verified numbers', steps: ['Step 1', 'Step 2', 'Step 3'] },
    { title: 'Launch 5 Targeted Easy-Apply Submissions', steps: ['Step 1', 'Step 2'] },
    { title: 'Send 15 Personalized Hiring-Manager DMs', steps: ['Step 1', 'Step 2'] },
  ],
  commentResponse: 'You said you don’t know. The data shows you have not submitted any applications in the past 90 days.',
  sectionGuidance: { overview: { commentResponse: 'The data shows you have not submitted any applications in the past 90 days.' } },
  dynamic_diagnosis: {
    diagnosis: { commentResponse: 'The data shows you have not submitted any applications in the past 90 days.' },
    sectionGuidance: { overview: { commentResponse: 'The data shows you have not submitted any applications in the past 90 days.' } },
  },
  primary_bottleneck: { commentResponse: 'The data shows you have not submitted any applications in the past 90 days.' },
  sevenDayQuickPlan: [{ day: 'Day 1', title: 'Audit bullets', steps: ['Tighten metrics.'] }, { ...day2Leaked }, { ...day4Script }],
  action_plan: {
    priorityActions: [
    { title: 'Submit 5 targeted job applications using easy-apply or one-click methods' },
    { title: 'Quantify top SQL bullets', goal: 'Add verified numbers', steps: ['Step 1', 'Step 2', 'Step 3'] },
    { title: 'Launch 5 Targeted Easy-Apply Submissions', steps: ['Step 1', 'Step 2'] },
    { title: 'Send 15 Personalized Hiring-Manager DMs', steps: ['Step 1', 'Step 2'] },
  ],
  commentResponse: 'You said you don’t know. The data shows you have not submitted any applications in the past 90 days.',
  sectionGuidance: { overview: { commentResponse: 'The data shows you have not submitted any applications in the past 90 days.' } },
  dynamic_diagnosis: {
    diagnosis: { commentResponse: 'The data shows you have not submitted any applications in the past 90 days.' },
    sectionGuidance: { overview: { commentResponse: 'The data shows you have not submitted any applications in the past 90 days.' } },
  },
  primary_bottleneck: { commentResponse: 'The data shows you have not submitted any applications in the past 90 days.' },
  sevenDayQuickPlan: [{ day: 'Day 1', title: 'Audit bullets', steps: ['Tighten metrics.'] }, { ...day2Leaked }, { ...day4Script }],
    milestonePathway: [
      { period: '60 Days', horizon: 'Days 31-60', goal: 'Convert apps into calls.' },
      { period: '90 Days', horizon: 'Days 61-90', goal: 'Secure written offer.' },
    ],
  },
  dynamic_action_plan: {
    priorityActions: [
    { title: 'Submit 5 targeted job applications using easy-apply or one-click methods' },
    { title: 'Quantify top SQL bullets', goal: 'Add verified numbers', steps: ['Step 1', 'Step 2', 'Step 3'] },
    { title: 'Launch 5 Targeted Easy-Apply Submissions', steps: ['Step 1', 'Step 2'] },
    { title: 'Send 15 Personalized Hiring-Manager DMs', steps: ['Step 1', 'Step 2'] },
  ],
  commentResponse: 'You said you don’t know. The data shows you have not submitted any applications in the past 90 days.',
  sectionGuidance: { overview: { commentResponse: 'The data shows you have not submitted any applications in the past 90 days.' } },
  dynamic_diagnosis: {
    diagnosis: { commentResponse: 'The data shows you have not submitted any applications in the past 90 days.' },
    sectionGuidance: { overview: { commentResponse: 'The data shows you have not submitted any applications in the past 90 days.' } },
  },
  primary_bottleneck: { commentResponse: 'The data shows you have not submitted any applications in the past 90 days.' },
  sevenDayQuickPlan: [{ day: 'Day 1', title: 'Audit bullets', steps: ['Tighten metrics.'] }, { ...day2Leaked }, { ...day4Script }],
  },
  shippedReport: {
    plan: {
      priorityActions: [
    { title: 'Submit 5 targeted job applications using easy-apply or one-click methods' },
    { title: 'Quantify top SQL bullets', goal: 'Add verified numbers', steps: ['Step 1', 'Step 2', 'Step 3'] },
    { title: 'Launch 5 Targeted Easy-Apply Submissions', steps: ['Step 1', 'Step 2'] },
    { title: 'Send 15 Personalized Hiring-Manager DMs', steps: ['Step 1', 'Step 2'] },
  ],
  commentResponse: 'You said you don’t know. The data shows you have not submitted any applications in the past 90 days.',
  sectionGuidance: { overview: { commentResponse: 'The data shows you have not submitted any applications in the past 90 days.' } },
  dynamic_diagnosis: {
    diagnosis: { commentResponse: 'The data shows you have not submitted any applications in the past 90 days.' },
    sectionGuidance: { overview: { commentResponse: 'The data shows you have not submitted any applications in the past 90 days.' } },
  },
  primary_bottleneck: { commentResponse: 'The data shows you have not submitted any applications in the past 90 days.' },
  sevenDayQuickPlan: [{ day: 'Day 1', title: 'Audit bullets', steps: ['Tighten metrics.'] }, { ...day2Leaked }, { ...day4Script }],
      fallbackTrace: [{ error: 'debug only' }],
      shippedValidation: { ok: false, faults: [] },
      milestonePathway: [
        { period: '60 Days', horizon: 'Days 31-60', goal: 'Convert apps into calls.' },
        { period: '90 Days', horizon: 'Days 61-90', goal: 'Secure written offer.' },
      ],
    },
  },
  milestonePathway: [
    { period: '60 Days', horizon: 'Days 31-60', goal: 'Convert apps into calls.' },
    { period: '90 Days', horizon: 'Days 61-90', goal: 'Secure written offer.' },
  ],
}

const deepFreeze = (obj) => {
  if (!obj || typeof obj !== 'object' || Object.isFrozen(obj)) return obj
  Object.freeze(obj)
  for (const k of Object.keys(obj)) deepFreeze(obj[k])
  return obj
}
deepFreeze(jobShape.shippedReport)

const clean = sanitizeFinalCandidateReport(jobShape, { skipLinkedin: true, funnelUnknown: true })

// (1) tag & skillOrChannel LinkedIn Boolean SEO stripped across ALL 4 copies
for (const [label, arr] of [
  ['aiReport.sevenDayQuickPlan', clean.sevenDayQuickPlan],
  ['action_plan.sevenDayQuickPlan', clean.action_plan.sevenDayQuickPlan],
  ['dynamic_action_plan.sevenDayQuickPlan', clean.dynamic_action_plan.sevenDayQuickPlan],
  ['shippedReport.plan.sevenDayQuickPlan', clean.shippedReport.plan.sevenDayQuickPlan],
]) {
  assert.ok(!/LinkedIn Boolean SEO|Recruiter Discovery/i.test(JSON.stringify(arr)), `${label} must strip Day 2 tag/skillOrChannel`)
}
const planFiltered = sanitizeActionPlanQuality({ sevenDayQuickPlan: [day2Leaked] }, { linkedinOff: true })
assert.equal(planFiltered.sevenDayQuickPlan.length, 0, 'sanitizeActionPlanQuality must drop tag/skillOrChannel LinkedIn item')
console.log('PASS (1): tag & skillOrChannel LinkedIn Boolean SEO stripped across all 4 copies')

// (2) Zero "coldOutreachScript" in any candidate-facing step/text + debug keys removed from shippedReport.plan
const cleanJson = JSON.stringify(clean)
assert.ok(!/coldOutreachScript/.test(cleanJson), 'zero coldOutreachScript allowed in candidate-facing JSON')
assert.ok(!/coldOutreachScript/.test(stripActionPlanPromptLeaks('Use the coldOutreachScript now.')))
assert.equal(clean.shippedReport.plan.fallbackTrace, undefined, 'fallbackTrace must be stripped from shippedReport.plan')
assert.equal(clean.shippedReport.plan.shippedValidation, undefined, 'shippedValidation must be stripped from shippedReport.plan')
console.log('PASS (2): Zero coldOutreachScript & debug traces stripped from shippedReport.plan')

// (3) milestonePathway strictly sorted [30, 60, 90]
const periods = clean.milestonePathway.map((m) => parseInt(String(m.period).match(/\d+/)[0], 10))
assert.deepEqual(periods, [30, 60, 90], `expected [30, 60, 90], got ${JSON.stringify(periods)}`)
const apPeriods = clean.action_plan.milestonePathway.map((m) => parseInt(String(m.period).match(/\d+/)[0], 10))
assert.deepEqual(apPeriods, [30, 60, 90], `expected action_plan [30, 60, 90], got ${JSON.stringify(apPeriods)}`)
console.log('PASS (3): milestonePathway strictly sorted [30, 60, 90]')

// (4) bullet.woven === true when addedKeywords literally exist in bullet.text
const shipped = buildShippedResume({
  bullets: [
    {
      bulletId: 'experience_0_b0',
      section: 'experience',
      company: 'Acme',
      original: 'Translated business needs into ERP design sessions.',
      rewritten: 'Led Requirements Gathering sessions translating business needs into ERP design.',
      addedKeywords: ['Requirements Gathering'],
      woven: false,
    },
    {
      bulletId: 'experience_0_b1',
      section: 'experience',
      company: 'Acme',
      original: 'Built reports.',
      rewritten: 'Built weekly KPI reports for stakeholders.',
      addedKeywords: ['Snowflake'],
      woven: false,
    },
  ],
})
const b0 = shipped.bullets.find((b) => b.bulletId === 'experience_0_b0')
const b1 = shipped.bullets.find((b) => b.bulletId === 'experience_0_b1')
assert.equal(b0.woven, true, 'bullet with Requirements Gathering present in text must have woven=true')
assert.equal(b0.isNewAdded, true, 'bullet with verified in-text addedKeyword must have isNewAdded=true')
assert.equal(b1.woven, false, 'bullet missing addedKeyword in text must remain woven=false')
console.log('PASS (4): bullet.woven synced to verified in-text addedKeywords')

// (5) All-7-null funnel produces zero "made no applications", zero "0 recruiter calls in ,", zero "in ,"
assert.ok(!/made no applications/i.test(cleanJson), 'must not emit "made no applications"')
assert.ok(!/0 recruiter calls in ,/i.test(cleanJson), 'must not emit "0 recruiter calls in ,"')
assert.ok(!/\bin\s*,/i.test(cleanJson), 'must not emit dangling "in ,"')
console.log('PASS (5): Zero "made no applications", zero "0 recruiter calls in ,", zero "in ,"')

// (6) keywordAlignment.pct === 55 for matchedCount=17, totalTargetKeywords=31 (separate from allResumeKeywordsPct=77)
const sc = computeScorecard({
  analysis: { issues: [], strengths: [] },
  canonicalResume: {
    candidate: { name: 'A', email: 'a@b.com', phone: '555-010-2030', location: 'Austin, TX' },
    summary: 'ERP Consultant.',
    experiences: [{ company: 'Acme', title: 'Consultant', dates: '2022 - Present', bullets: ['Delivered SAP rollout.'] }],
    skills: ['SAP'],
  },
  keywordAlignment: {
    matchedCount: 17,
    totalTargetKeywords: 31,
    matchedInExperience: Array.from({ length: 33 }, (_, i) => `k${i}`),
    missingFromResume: Array.from({ length: 10 }, (_, i) => `m${i}`),
    skillsOnlyUnverified: [],
  },
  precomputedSignals: { quantification: { totalBullets: 1, quantifiedBullets: 0, density: 0 }, contactMerge: {}, bulletSignals: [] },
  validation: { warnings: [] },
  targetRole: 'ERP Supply Chain Consultant',
  pageCount: 1,
})
assert.equal(sc.keywordAlignment.pct, 55, 'pct must be 55 (17/31)')
assert.equal(sc.keywordAlignment.matchPercent, 55, 'matchPercent must be 55')
assert.equal(sc.keywordAlignment.marketMatchPct, 55, 'marketMatchPct must be 55')
assert.equal(sc.keywordAlignment.matched, 17, 'matched must be 17')
assert.equal(sc.keywordAlignment.total, 31, 'total must be 31')
assert.equal(sc.keywordAlignment.allResumeKeywordsPct, 77, 'allResumeKeywordsPct must remain separate at 77 (33/43)')
console.log('PASS (6): keywordAlignment.pct=55 (17/31) separate from allResumeKeywordsPct=77 (33/43)')

// (7) Strictly numeric sevenDayQuickPlan[].day [1..7] (backfilled cleanly when skipLinkedin=true)
const dayNums = clean.sevenDayQuickPlan.map((d) => d.day)
assert.deepEqual(dayNums, [1, 2, 3, 4, 5, 6, 7], `expected backfilled numeric [1..7], got ${JSON.stringify(dayNums)}`)
const planDayNums = clean.shippedReport.plan.sevenDayQuickPlan.map((d) => d.day)
assert.deepEqual(planDayNums, [1, 2, 3, 4, 5, 6, 7], `expected shippedReport.plan numeric [1..7], got ${JSON.stringify(planDayNums)}`)
const sixDayClean = sanitizeFinalCandidateReport({
  sevenDayQuickPlan: ['Day 1', 'Day 2', 'Day 3', 'Day 4', 'Day 5', 'Day 6'].map((day, i) => ({ day, title: `Task ${i + 1}`, steps: ['Do task'] })),
}, { skipLinkedin: true, funnelUnknown: true })
assert.deepEqual(sixDayClean.sevenDayQuickPlan.map((d) => d.day), [1, 2, 3, 4, 5, 6, 7], '6 string Day items must backfill & normalize to numeric [1..7]')
const rtSrc = fs.readFileSync(path.join(root6z, 'src/components/report/RoadmapTimeline.jsx'), 'utf8')
assert.ok(rtSrc.includes("replace(/\\D+/g, '')"), 'RoadmapTimeline must strip non-digits from day before prefixing DAY 0')
console.log('PASS (7): sevenDayQuickPlan[].day strictly numeric [1..7] & RoadmapTimeline guards DAY 0Day N')

// (8) Duplicate priorityActions (incl. firstTest overlapping easy-apply) deduped & DM filtered when skipLinkedin=true
assert.equal(clean.priorityActions.length, 2, `expected 2 unique non-DM priorityActions, got ${clean.priorityActions.length}: ${JSON.stringify(clean.priorityActions.map((p) => p.title))}`)
assert.ok(clean.priorityActions.every((p) => Array.isArray(p.steps) && p.steps.length > 0), 'must keep structured item with steps > 0 over stepsLen: null firstTest')
assert.ok(!clean.priorityActions.some((p) => /Hiring-Manager DMs/i.test(p.title)), 'must filter Hiring-Manager DM item when skipLinkedin=true')
console.log('PASS (8): Overlapping firstTest deduped (kept steps > 0) & Hiring-Manager DMs filtered')

// (10) All 6 commentResponse paths + evidence + primaryCause.statement + executiveSummary neutralized
const allPaths = [
  clean.commentResponse,
  clean.sectionGuidance?.overview?.commentResponse,
  clean.dynamic_diagnosis?.diagnosis?.commentResponse,
  clean.dynamic_diagnosis?.sectionGuidance?.overview?.commentResponse,
  clean.primary_bottleneck?.commentResponse,
  clean.primaryBottleneck?.commentResponse,
  clean.primaryBottleneck?.evidence,
  clean.primaryBottleneck?.primaryCause?.statement,
  clean.executiveSummary,
]
for (const val of allPaths) {
  if (typeof val === 'string') {
    assert.ok(!/not submitted any applications/i.test(val), `leaked "not submitted any applications": ${val}`)
    assert.ok(!/not submitting any job applications/i.test(val), `leaked "not submitting any job applications": ${val}`)
    assert.ok(!/zero recruiter calls so far/i.test(val), `leaked "zero recruiter calls so far": ${val}`)
  }
}
console.log('PASS (10): All 6 commentResponse paths + evidence + primaryCause.statement + executiveSummary neutralized')

// (9) dynamicDiagnosis prompt with all-null funnel includes NOT PROVIDED and zero "0 applications" coercion
const diagMsgs = buildDiagnosisMessages({
  dossier: { funnel: { applications90d: null, recruiterScreens90d: null, technicalRounds90d: null, finalRounds90d: null, offers90d: null } },
})
const userMsg = diagMsgs.find((m) => m.role === 'user')?.content || ''
assert.ok(userMsg.includes('Applications: NOT PROVIDED'), 'diagnosisPrompt must include Applications: NOT PROVIDED when funnel unknown')
assert.ok(userMsg.includes("do NOT write 'submitted no applications'"), 'diagnosisPrompt must forbid claiming submitted no applications')
assert.ok(!/Applications:\s*0\b/i.test(userMsg), 'diagnosisPrompt must never coerce null applications to 0')
console.log('PASS (9): dynamicDiagnosis prompt emits Applications: NOT PROVIDED with zero 0-coercion')

// (11) "submitted no applications" / "used no Easy Apply jobs" / "Without any applications" neutralized across all 7 paths
const submittedNoMsg = 'In the past 90 days the candidate submitted no applications and used no Easy Apply jobs. Without any applications the funnel cannot produce screens.'
const subClean = sanitizeFinalCandidateReport({
  primaryBottleneck: { diagnosis: submittedNoMsg, summary: submittedNoMsg },
  primary_bottleneck: { diagnosis: submittedNoMsg, summary: submittedNoMsg },
  sectionGuidance: { overview: { summary: submittedNoMsg } },
  dynamic_diagnosis: {
    diagnosis: { bottleneck: { summary: submittedNoMsg } },
    sectionGuidance: { overview: { summary: submittedNoMsg } },
  },
}, { skipLinkedin: true, funnelUnknown: true })
const subJson = JSON.stringify(subClean)
assert.ok(!/submitted no applications/i.test(subJson), 'must neutralize "submitted no applications" across all 7 paths')
assert.ok(!/used no Easy Apply jobs/i.test(subJson), 'must neutralize "used no Easy Apply jobs"')
assert.ok(!/Without any applications/i.test(subJson), 'must neutralize "Without any applications"')
assert.ok(userMsg.includes("submitted no applications"), 'diagnosisPrompt must forbid "submitted no applications"')
const directSrc = fs.readFileSync(path.join(root6z, 'backend/services/dynamicDiagnosis/dynamicDiagnosisDirect.js'), 'utf8')
assert.ok(directSrc.includes('_firstOverlapsStructured'), 'dynamicDiagnosisDirect must skip prepending overlapping firstTest over structured card')
console.log('PASS (11): All 7 paths neutralized & firstTest overlap guard wired in dynamicDiagnosisDirect')

// (12) Phase 6Z-5 checks (verified from job 6b34bc59e62a42ff45ac2f60)
assert.ok(rtSrc.includes('Days 1 to {visibleDays.length'), 'RoadmapTimeline must use dynamic Days 1 to N heading')
const pdfSrc = fs.readFileSync(path.join(root6z, 'src/components/pdf/CareerReportPdf.jsx'), 'utf8')
assert.ok(pdfSrc.includes('DAYS 1 TO {sevenDayTasks.length}'), 'CareerReportPdf must use dynamic DAYS 1 TO N heading')
assert.ok(directSrc.includes('_allDedupedStructured') && directSrc.includes('_firstIsUnstructured'), 'dynamicDiagnosisDirect must preserve 3 structured cards over unstructured firstTest')

const nullFunnel = deriveFunnelFromAnswers({
  funnel90d: { applications90d: null, applications90dBand: 'not_sure', recruiterScreens: null, technicalRounds: null, offers: null },
})
assert.equal(nullFunnel.applications90d, null, 'deriveFunnelFromAnswers must keep applications90d=null when not_sure')
assert.equal(nullFunnel.easyApplyPct, null, 'deriveFunnelFromAnswers must keep easyApplyPct=null when not_sure')
assert.equal(nullFunnel.callbackRate, null, 'deriveFunnelFromAnswers must keep callbackRate=null when not_sure')

const fcsSrc = fs.readFileSync(path.join(root6z, 'src/components/report/FunnelAndConversionSection.jsx'), 'utf8')
assert.ok(fcsSrc.includes('Application volume not provided'), 'FunnelAndConversionSection must guard null applications with neutral label')
assert.ok(userMsg.includes('0% Easy Apply') && userMsg.includes('Easy Apply share'), 'diagnosisPrompt must forbid 0% Easy Apply / Easy Apply share when unknown')

const easyApplyDirty = {
  primaryBottleneck: { diagnosis: 'In the past 90 days the candidate had a 0% Easy Apply share.' },
  dynamic_diagnosis: {
    diagnosis: { bottleneck: { summary: 'With 0% Easy Apply share, no calls came in.' } },
    evidenceScore: { pillars: { funnel: { checks: [{ basis: 'Insufficient sample (need >=30 applications reported; have 0).' }] } } },
  },
}
const easyApplyClean = sanitizeFinalCandidateReport(easyApplyDirty, { skipLinkedin: true, funnelUnknown: true })
assert.ok(!/0%\s+Easy\s+Apply\s+share/i.test(JSON.stringify(easyApplyClean)), 'must neutralize 0% Easy Apply share across all root paths')
assert.ok(!/;\s*have\s+0\b/i.test(JSON.stringify(easyApplyClean)), 'must neutralize "; have 0" in evidenceScore basis')

const frozenOverlapReport = deepFreeze({
  shippedReport: {
    bullets: [
      { bulletId: 'experience_1_b2', woven: true, isNewAdded: true, verdict: 'hurting', addedKeywords: ['Demand Forecasting'] },
    ],
  },
  resume_agent: {
    dashboard: {
      keywordAlignment: {
        missingFromResume: ['Demand Forecasting', 'Netsuite'],
        missingMarketRanked: ['Demand Forecasting', 'BOMs'],
        skillsOnlyUnverified: ['Demand Forecasting', 'Purchasing'],
      },
    },
    keywordAlignment: {
      missingFromResume: ['Demand Forecasting', 'Netsuite'],
      missingMarketRanked: ['Demand Forecasting', 'BOMs'],
      skillsOnlyUnverified: ['Demand Forecasting', 'Purchasing'],
    },
  },
})
const overlapFixed = sanitizeFinalCandidateReport(frozenOverlapReport, { skipLinkedin: true, funnelUnknown: true })
assert.equal(overlapFixed.shippedReport.bullets[0].verdict, 'improved', 'woven+newAdded bullet must not retain stale hurting verdict')
assert.deepEqual(overlapFixed.resume_agent.dashboard.keywordAlignment.missingFromResume, ['Netsuite'], 'woven skill must be removed from missingFromResume')
assert.deepEqual(overlapFixed.resume_agent.dashboard.keywordAlignment.missingMarketRanked, ['BOMs'], 'woven skill must be removed from missingMarketRanked')
assert.deepEqual(overlapFixed.resume_agent.dashboard.keywordAlignment.skillsOnlyUnverified, ['Purchasing'], 'woven skill must be removed from skillsOnlyUnverified')

const scPhoneSkipped = computeScorecard({
  analysis: { issues: [], strengths: [] },
  canonicalResume: {
    candidate: { name: 'A', email: 'a@b.com', phone: '', phoneSkipped: true, location: 'Austin, TX' },
    summary: 'ERP Consultant.',
    experiences: [{ company: 'Acme', title: 'Consultant', dates: '2022 - Present', bullets: ['Delivered SAP rollout.'] }],
    skills: ['SAP'],
  },
  userAnswers: { phoneSkipped: true, email: 'a@b.com' },
  precomputedSignals: { quantification: { totalBullets: 1, quantifiedBullets: 0, density: 0 }, contactMerge: { emailDetected: true, phoneDetected: false }, bulletSignals: [] },
  validation: { warnings: [] },
  targetRole: 'ERP Supply Chain Consultant',
  pageCount: 1,
})
assert.ok(
  !/Missing direct email or phone number/i.test(String(scPhoneSkipped.sectionAudit?.headerAndContact?.whatsHurting || '')),
  'phoneSkipped=true with hasEmail=true must NOT emit missing direct email or phone penalty',
)
console.log('PASS (12): Dynamic 6-day headings, structured Top 3 guard, null funnel_stages, 0% Easy Apply neutralized, woven verdict+overlap cleaned, phoneSkipped header unpenalized')

// (13) Phase 6Z-6 checks (verified from job 6b34c05064a0bb4156d681c2)
const trSrc = fs.readFileSync(path.join(root6z, 'backend/utils/teaserRedactor.js'), 'utf8')
assert.ok(trSrc.includes("Boolean(i && typeof i === 'object') && ((i.percentage"), 'teaserRedactor must guard null item before reading i.percentage')

const frozen6z6 = deepFreeze({
  user_answers: { phoneSkipped: true, phone: '555-867-5309' },
  funnel_stages: {
    funnelDiagnosis: {
      totalApps90d: 0, easyApplyCount90d: 0, longDirectApps90d: 0, easyApplyPct: 0, longApplyPct: 0,
      calls90d: 0, callRatePct: 0, appToScreeningPct: 0, screenToTechPct: 0, techToFinalPct: 0, finalToOfferPct: 0,
      stageRates: [{ id: 's1', numerator: 0, denominator: 0, pct: 0 }],
      rates: { appToScreenRate: 0, callRate: 0 },
    },
  },
  shippedReport: {
    bullets: [
      { bulletId: 'experience_2_b4', woven: true, isNewAdded: true, verdict: 'hurting', addedKeywords: ['Bills of Materials (BOMs)'] },
    ],
  },
  resume_agent: {
    canonicalResume: { candidate: { phoneSkipped: true, phone: '555-867-5309' } },
    dashboard: {
      bulletAudit: [{ bulletId: 'experience_2_b4', woven: false, isNewAdded: true, verdict: 'hurting' }],
    },
    bulletRewrites: [{ bulletId: 'experience_2_b4', woven: false, isNewAdded: true, verdict: 'hurting' }],
    rewriteQualityGate: {
      qualityLanes: {
        stages: {
          final: { warns: [{ detail: 'Header line contains 555-867-5309 near summary.' }] },
        },
      },
    },
  },
})
const fixed6z6 = sanitizeFinalCandidateReport(frozen6z6, { skipLinkedin: true, funnelUnknown: true })
assert.equal(fixed6z6.shippedReport.bullets[0].verdict, 'improved', 'shippedReport bullet verdict must update to improved')
assert.equal(fixed6z6.resume_agent.dashboard.bulletAudit[0].woven, true, 'bulletAudit must sync woven=true')
assert.equal(fixed6z6.resume_agent.dashboard.bulletAudit[0].verdict, 'improved', 'bulletAudit must sync verdict=improved')
assert.equal(fixed6z6.resume_agent.bulletRewrites[0].woven, true, 'bulletRewrites must sync woven=true')
assert.equal(fixed6z6.resume_agent.bulletRewrites[0].verdict, 'improved', 'bulletRewrites must sync verdict=improved')
assert.equal(fixed6z6.funnel_stages.funnelDiagnosis.totalApps90d, null, 'nested funnelDiagnosis.totalApps90d must be null')
assert.equal(fixed6z6.funnel_stages.funnelDiagnosis.easyApplyPct, null, 'nested funnelDiagnosis.easyApplyPct must be null')
assert.equal(fixed6z6.funnel_stages.funnelDiagnosis.stageRates[0].pct, null, 'nested stageRates[0].pct must be null')
assert.equal(fixed6z6.funnel_stages.funnelDiagnosis.rates.appToScreenRate, null, 'nested rates.appToScreenRate must be null')
assert.ok(!fixed6z6.resume_agent.rewriteQualityGate.qualityLanes.stages.final.warns[0].detail.includes('867-5309'), 'phoneSkipped must scrub digits from qualityLanes warns')
assert.ok(fixed6z6.resume_agent.rewriteQualityGate.qualityLanes.stages.final.warns[0].detail.includes('[phone omitted]'), 'scrubbed phone must be replaced with [phone omitted]')
assert.ok(fcsSrc.includes('isFunnelUnknown'), 'FunnelAndConversionSection must guard unknown funnel values')
assert.ok(pdfSrc.includes("totalApps90d > 0 ? `${screenRate}% Callback` : 'Not provided'"), 'CareerReportPdf must guard unknown screenRate')
console.log('PASS (13): teaserRedactor null-safe, bulletAudit/bulletRewrites synced, nested funnelDiagnosis nulled, qualityLanes phone scrubbed')

// (14) Phase 6Z-6HF: execute performLocalPreTriage directly with applications90dBand='not_sure' (no appsProvided ReferenceError)
const triageResult = performLocalPreTriage({
  resumeJson: {
    candidate: { name: 'Test User', email: 'a@b.com', location: 'Austin, TX' },
    experiences: [{ company: 'Acme', title: 'Analyst', dates: '2022 - Present', bullets: ['Built SQL KPI reports saving 5 hrs/wk.'] }],
    skills: ['SQL', 'Excel'],
  },
  answers: {
    targetRole: 'Data Analyst',
    funnel90d: { applications90d: null, applications90dBand: 'not_sure', recruiterScreens: null, technicalRounds: null, offers: null },
  },
})
assert.equal(triageResult.funnelDiagnosis.totalApps90d, null, 'performLocalPreTriage must null totalApps90d when not_sure')
assert.equal(triageResult.funnelDiagnosis.easyApplyPct, null, 'performLocalPreTriage must null easyApplyPct when not_sure')
assert.equal(triageResult.funnelDiagnosis.callRatePct, null, 'performLocalPreTriage must null callRatePct when not_sure')
console.log('PASS (14): performLocalPreTriage executes cleanly with applications90dBand=not_sure (zero ReferenceError)')

// (15) Phase 6Z-7: LinkedIn resourceTool scrub, separator-agnostic phoneSkipped scrub, & [object Object] adminFlags cleanup
const frozen6z7 = deepFreeze({
  skipLinkedin: true,
  user_answers: { phoneSkipped: true, phone: '(555) 867-5309' },
  priorityActions: [{ title: 'Launch Daily Outreach Sprint', resourceTool: 'LinkedIn Messaging', steps: ['Send email', 'Follow up'] }],
  top_actions: [{ title: 'Launch Daily Outreach Sprint', resourceTool: 'LinkedIn Messaging', steps: ['Send email', 'Follow up'] }],
  action_plan: {
    priorityActions: [{ title: 'Launch Daily Outreach Sprint', resourceTool: 'LinkedIn Messaging', steps: ['Send email', 'Follow up'] }],
  },
  shippedReport: { bullets: [] },
  rewriteQualityGate: {
    adminFlags: [{ action: 'Checklist warning: [object Object] remains.' }],
    qualityLanes: {
      stages: {
        preGate: { warns: [{ detail: 'Detected contact digits +1 (555) 867.5309 inside header.' }] },
      },
    },
  },
  resume_agent: {
    canonicalResume: { candidate: { phoneSkipped: true, phone: '5558675309' } },
    rewriteAdminFlags: [{ action: 'Gate remainder: [object Object]' }],
    rewriteQualityGate: {
      adminFlags: [{ action: 'Remainder [object Object] found.' }],
      qualityLanes: {
        stages: {
          final: { warns: [{ detail: 'Raw text has 555 - 867 - 5309 near summary.' }] },
        },
      },
    },
  },
})
const fixed6z7 = sanitizeFinalCandidateReport(frozen6z7, { skipLinkedin: true, funnelUnknown: true })
assert.equal(fixed6z7.priorityActions[0].resourceTool, 'Direct Email & Company Portal', 'priorityActions.resourceTool must replace LinkedIn Messaging')
assert.equal(fixed6z7.top_actions[0].resourceTool, 'Direct Email & Company Portal', 'top_actions.resourceTool must replace LinkedIn Messaging')
assert.equal(fixed6z7.action_plan.priorityActions[0].resourceTool, 'Direct Email & Company Portal', 'action_plan.priorityActions.resourceTool must replace LinkedIn Messaging')
assert.ok(!/867|5309/.test(fixed6z7.rewriteQualityGate.qualityLanes.stages.preGate.warns[0].detail), 'top-level qualityLanes must scrub separator-formatted phone')
assert.ok(fixed6z7.rewriteQualityGate.qualityLanes.stages.preGate.warns[0].detail.includes('[phone omitted]'))
assert.ok(!/867|5309/.test(fixed6z7.resume_agent.rewriteQualityGate.qualityLanes.stages.final.warns[0].detail), 'resume_agent qualityLanes must scrub separator-formatted phone')
assert.ok(fixed6z7.resume_agent.rewriteQualityGate.qualityLanes.stages.final.warns[0].detail.includes('[phone omitted]'))
assert.ok(!/\[object Object\]/i.test(JSON.stringify(fixed6z7.rewriteQualityGate.adminFlags)), 'top-level adminFlags must strip [object Object]')
assert.ok(!/\[object Object\]/i.test(JSON.stringify(fixed6z7.resume_agent.rewriteQualityGate.adminFlags)), 'resume_agent adminFlags must strip [object Object]')
assert.ok(!/\[object Object\]/i.test(JSON.stringify(fixed6z7.resume_agent.rewriteAdminFlags)), 'rewriteAdminFlags must strip [object Object]')
console.log('PASS (15): LinkedIn resourceTool replaced, separator-agnostic phone scrubbed, [object Object] cleaned from adminFlags')

console.log('=== ALL PHASE 6Z CHECKS PASSED (Rs 0 paid calls) ===')
