// Regression: Alekya live test 28 Dec (Senior Full Stack) — backend/data fixes.
// 0 paid calls, 0 network. Run: node tests/verify_alekya_28dec_backend_fixes.js
import assert from 'node:assert'
import { VALID_FORM_KEYS } from '../utils/assessmentFormatting.js'
import { makeUnavailableLinkedinAgent } from '../utils/apifyLinkedInScraper.js'
import { resolveTargetRoleHierarchy, deriveFunnelFromAnswers } from '../services/reportGeneration.js'
import { derive90dFunnelFromAnswers, diagnoseFunnelPhase90d } from '../utils/funnelPhaseEngine.js'
import { applyDynamicDiagnosisToReport } from '../services/dynamicDiagnosis/dynamicDiagnosisDirect.js'
import { computeKeywordAlignment, weaveKeywordsIntoBullets, getTalkingPointsForKeyword } from '../agents/resume/market/keywordAlignment.js'
import { getTalkingScript, getResumeSentence } from '../agents/resume/market/interviewDefenseGenerator.js'
import { isTrueQuantified, computeScorecard } from '../agents/resume/scoring/resumeScorecard.js'
import { computeEvidenceScore } from '../services/dynamicDiagnosis/evidenceScore.js'

let pass = 0
const ok = (name, cond) => { assert.ok(cond, name); pass += 1; console.log(`ok - ${name}`) }

// 1. LinkedIn wiring / honest states
ok('linkedinUrl form key kept', VALID_FORM_KEYS.has('linkedinUrl') && VALID_FORM_KEYS.has('linkedin'))
const scrapeFailed = makeUnavailableLinkedinAgent('scrape_failed', 'https://www.linkedin.com/in/x')
ok('scrape_failed is not blank/not_provided', scrapeFailed.reason === 'scrape_failed'
  && /could not access/i.test(scrapeFailed.scoreReason) && /does not mean your profile is blank/i.test(scrapeFailed.scoreReason)
  && scrapeFailed.score === null && scrapeFailed.sectionAudit.headline.status === 'not_assessed')
ok('invalid_format kept distinct', makeUnavailableLinkedinAgent('invalid_format').reason === 'invalid_format')
ok('not_provided distinct', makeUnavailableLinkedinAgent('not_provided').reason === 'not_provided')

// 2. Target role hierarchy: candidate target beats resume-inferred role
ok('answers targetRole beats resume-inferred', resolveTargetRoleHierarchy(
  {}, null, { targetRole: 'Senior Full Stack Developer' },
  { candidate: { targetRole: 'Data Analyst' } }) === 'Senior Full Stack Developer')
ok('resume-inferred only as fallback', resolveTargetRoleHierarchy(
  {}, null, {}, { candidate: { targetRole: 'Data Analyst' } }) === 'Data Analyst')

// Full Stack alignment with a real software bucket: no data-eng chips forced
const resume = {
  candidate: { targetRole: 'Data Analyst' },
  summary: 'Full stack developer building React and Node.js services.',
  skills: ['React', 'Node.js', 'TypeScript', 'PostgreSQL', 'Docker'],
  experiences: [{ role: 'Senior Full Stack Developer', company: 'Acme', bullets: [
    'Built 50+ REST APIs in Node.js and TypeScript serving production traffic.',
    'Led a 3-person team delivering React dashboards for internal users.',
  ] }],
  projects: [],
}
const marketProfile = {
  bucketKey: 'software-engineer::full-stack::6-8', sampleSize: 100,
  skills: ['React', 'Node.js', 'TypeScript', 'PostgreSQL', 'Docker', 'Kubernetes', 'GraphQL', 'AWS', 'Redis', 'CI/CD']
    .map((name, i) => ({ name, count: 60 - i * 4, percentage: 60 - i * 4, category: 'Core' })),
  jobs: Array.from({ length: 100 }, () => ({ title: 'Senior Full Stack Developer', skills: ['React', 'Node.js'] })),
}
const ka = computeKeywordAlignment({ canonicalResume: resume, targetRole: 'Senior Full Stack Developer', marketProfile })
ok('full-stack missing chips are software skills', ka.missingFromResume.every((s) =>
  !/bigquery|looker|databricks|airflow|dbt|snowflake/i.test(s)))
ok('keyword match assessed from bucket', ka.matchPercent != null && ka.marketDataPending === false)

// 3. Evidence score: keyword proof measured when alignment present
const ev = computeEvidenceScore({
  funnel: {}, linkedin: { dataAvailable: false, reason: 'scrape_failed' },
  resume: { score: 70, bullets: { total: 28, quantified: 10 },
    keywordAlignment: { provenInExperience: ['React', 'Node.js'], missingFromResume: ['Kubernetes'],
      skillsOnlyUnverified: ['Docker'], marketDataPending: false } },
})
const kwCheck = ev.pillars.resume.checks.find((c) => c.id === 'resume_keyword_proof')
ok('resume keyword proof measured', kwCheck.status === 'measured')
const evPending = computeEvidenceScore({
  funnel: {}, linkedin: { dataAvailable: false },
  resume: { score: 70, bullets: { total: 28, quantified: 10 },
    keywordAlignment: { provenInExperience: ['React'], missingFromResume: [], skillsOnlyUnverified: [], marketDataPending: true } },
})
ok('empty bucket keyword honestly unavailable',
  evPending.pillars.resume.checks.find((c) => c.id === 'resume_keyword_proof').status === 'unavailable')

// 4. Funnel: entered counts + consistent denominators
const funnel = deriveFunnelFromAnswers({
  applications90d: 200, recruiterScreens: 10, assessments: 5, aiInterviews: 2,
  technicalRounds: 8, finalRounds: 3, offers: 0,
  funnel90d: { assessments: 7, technicalRounds: 99 },
})
ok('entered assessments kept (5 not 7)', funnel.assessments === 5 && funnel.funnelDiagnosis.assessments90d === 5)
ok('entered technical kept', funnel.technicalRounds === 8 && funnel.funnelDiagnosis.techRounds90d === 8)
const sr = Object.fromEntries(funnel.stageRates.map((r) => [r.id, r]))
ok('screening denominator = calls+assessments+AI', sr.screening_to_technical.denominator === 17
  && sr.screening_to_technical.numerator === 8
  && Math.abs(sr.screening_to_technical.pct - 47.1) < 0.05)
ok('app-to-screening same chain', sr.applications_to_screening.numerator === 17
  && sr.applications_to_screening.denominator === 200)
ok('rates match stageRates', funnel.rates.screenToTechRate === sr.screening_to_technical.pct)
const d90 = derive90dFunnelFromAnswers({ applications90d: 200, recruiterScreens: 10, assessments: '5', technicalRounds: 8, finalRounds: 3, offers: 0 })
ok('derive90d entered order consistent', d90.assessments90d === 5 && d90.techRounds90d === 8)
const diag = diagnoseFunnelPhase90d({ totalApps90d: 100, calls90d: 15, assessments90d: 6, techRounds90d: 8, finalRounds90d: 2 })
ok('no 38 vs 53 mix: one screen-to-tech denominator', diag.screenToTechPct === 38.1 && diag.rates.screenToTechRate === 38.1)

// Phase sync across mirrors
const report = { phase: { id: 1 }, funnel_stages: { bottleneckStageId: 1 }, funnel_phase_90d: 'Phase 1', career_journey: { current_phase_id: 1 } }
applyDynamicDiagnosisToReport(report, { status: 'SUCCESS', diagnosis: {
  bottleneck: { title: 'Finals not converting', stage: 'final', summary: 'x' },
  primaryCause: { statement: 'y', mechanism: 'z' },
  alternativeCause: { statement: 'a', whyLessLikely: 'b', whatWouldConfirm: 'c' },
  unknowns: [], commentResponse: '', firstTest: { action: 'do', timeframeDays: 7, successSignal: 's', failureSignal: 'f' },
}, evidenceScore: null })
ok('phase synced everywhere', report.phase.id === 4 && report.funnel_stages.bottleneckStageId === 4
  && report.funnel_phase_90d === 'Phase 4' && report.career_journey.current_phase_id === 4
  && report.primary_bottleneck.phaseNumber === 4)

// 5. Docker script: unsupported never verified / invented job
const dockerPoints = getTalkingPointsForKeyword('Docker', 'cloud_slot', { provenInBullet: false })
ok('docker unsupported not verified', dockerPoints.verifiedInExperience === false
  && dockerPoints.evidenceStatus === 'suggested_unverified'
  && !/65%|containerized our/i.test(dockerPoints.sampleInterviewAnswer)
  && /will not invent/i.test(dockerPoints.sampleInterviewAnswer))
const woven = weaveKeywordsIntoBullets(
  [{ company: 'Acme', role: 'Analyst', bullets: ['Built ETL pipelines moving warehouse data for weekly reporting across regions.'] }],
  ['Docker'], [])
ok('docker not woven into random ETL bullet', woven.length === 0)
const woven2 = weaveKeywordsIntoBullets(
  [{ company: 'Acme', role: 'Engineer', bullets: ['Deployed microservices to cloud infrastructure with automated release pipelines.'] }],
  ['Docker'], [])
ok('woven docker flagged unverified', woven2.length === 0
  || (woven2[0].verifiedInExperience === false && woven2[0].evidenceStatus === 'suggested_unverified'
    && woven2[0].interviewTalkingPoints.verifiedInExperience === false))
ok('defence script unverified honest', /does not yet prove Docker/i.test(getTalkingScript('Docker', 'Full Stack', 'Acme'))
  && getResumeSentence('Docker', 'Acme') === '')

// 6. Metrics quantification + helping consistency
ok('50+ APIs quantified', isTrueQuantified('Built 50+ REST APIs in Node.js serving production traffic.'))
ok('3-person team quantified', isTrueQuantified('Led a 3-person team delivering React dashboards.'))
ok('version number not quantified', !isTrueQuantified('Used React 19 and Node 20 for the frontend.'))
const card = computeScorecard({
  analysis: { issues: [{ category: 'weak_positioning', severity: 'low', title: 'Polish',
    evidence: [{ bulletId: 'experience_0_b0' }] }], strengths: [] },
  canonicalResume: resume,
  precomputedSignals: { quantification: { totalBullets: 28, quantifiedBullets: 0, density: 0 }, bulletSignalsList: [] },
  usMarketSignals: { flags: {}, observations: [] },
  validation: { warnings: [] },
  targetRole: 'Senior Full Stack Developer',
  keywordAlignment: ka,
})
ok('quantified count from bullets not stale rollup', card.quantification.quantifiedBullets >= 2)
ok('quantified check agrees', card.checks.find((c) => c.id === 'quantified_evidence').detail
  .startsWith(`${card.quantification.quantifiedBullets} of`))
ok('quantified STAR bullets helping despite minor issue', card.helpingSummary.helpingCount >= 1)
ok('helping+hurting = total', card.helpingSummary.helpingCount + card.helpingSummary.hurtingCount
  === card.helpingSummary.totalBullets)

const { computeCareerGpsScore } = await import('../agents/assessment/assessmentAgent.js')
const gps = computeCareerGpsScore({ answers: {}, resumeAgent: { dashboard: { score: 80 } },
  linkedinAgent: { dataAvailable: false, reason: 'scrape_failed', score: null } })
ok('linkedin pillar not invented 65', gps.four_pillars.linkedin.score === null
  && gps.four_pillars.linkedin.assessed === false && gps.pillarsMeasured === 3)

console.log(`\nPASS ${pass}/${pass} — Alekya 28 Dec backend fixes`)
