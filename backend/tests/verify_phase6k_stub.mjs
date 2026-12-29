import assert from 'node:assert/strict'
import fs from 'node:fs'
import { redactReportAsync } from '../utils/redactReportAsync.js'
import { stripActionPlanPromptLeaks } from '../services/dynamicActionPlanAgent.js'
import { resolveMarketBucket } from '../agents/resume/market/marketBucketResolver.js'

// 1. Redact worker must survive nested functions (DataCloneError fix) and preserve canonical scores
const reportWithFn = {
  target_role: 'Supply Chain Analyst',
  career_health_score: 74,
  score: 74,
  canonicalNumbers: {
    overallScore: 74,
    resumeScore: 78,
    linkedinScore: null,
    measuredPillars: 3,
    partialScore: 56,
    partialMax: 75,
    pillars: { resume25: 20, linkedin25: null, outbound25: 18, interview25: 18 },
  },
  resume_agent: {
    dashboard: { score: 78, grade: 'B', grades: { impact: { score: 80, grade: 'B' } } },
    rewriteQualityGate: {
      pipelineRetryBudget: {
        max: 3,
        used: 1,
        setReserved: (lane = 'unknown', count = 0) => ({ lane, count }),
        consume: () => true,
      },
    },
  },
  score_breakdown: {
    resume: { score: 20, assessed: true, maxScore: 25 },
    outbound: { score: 18, assessed: true, maxScore: 25 },
    interview: { score: 18, assessed: true, maxScore: 25 },
  },
}
const redacted = await redactReportAsync(reportWithFn, { teaserModeEnabled: true, teaserVisiblePercent: 50, reportUnlocked: false })
assert.ok(!redacted.teaserRedactionFailed, 'Redact worker MUST NOT fail closed on DataCloneError!')
assert.equal(redacted.canonicalNumbers?.overallScore, 74, 'Canonical overallScore must survive redaction')
console.log('[PASS] Redact worker handled nested functions with 0 DataCloneError & preserved canonical score=74')

// 2. Action plan prompt-leak sanitizer
const leaked = {
  priorityActions: [{
    title: 'Fix resume bullets (20-35 words)',
    steps: ['Rewrite top 3 bullets with numbers (20-35 words each)', 'Send cold DM (<45 words) to hiring manager'],
  }],
  goal: 'Land 3 recruiter calls in 30 days (20–30 words)',
}
const cleaned = stripActionPlanPromptLeaks(leaked)
assert.equal(cleaned.priorityActions[0].title, 'Fix resume bullets')
assert.equal(cleaned.priorityActions[0].steps[0], 'Rewrite top 3 bullets with numbers')
assert.equal(cleaned.priorityActions[0].steps[1], 'Send cold DM to hiring manager')
assert.equal(cleaned.goal, 'Land 3 recruiter calls in 30 days')
console.log('[PASS] stripActionPlanPromptLeaks removed (20-35 words), (<45 words), (20–30 words)')

// 3. Static invariants for LinkedIn omit, triage, funnel 280, mascot gap, DOCX route
const rgSrc = fs.readFileSync(new URL('../services/reportGeneration.js', import.meta.url), 'utf8')
assert.ok(rgSrc.includes('report.linkedinSectionOmitted = true'), 'Missing report.linkedinSectionOmitted = true')
const liUiSrc = fs.readFileSync(new URL('../../src/components/report/LinkedInDeepDiagnosis.jsx', import.meta.url), 'utf8')
assert.ok(liUiSrc.includes('linkedinSectionOmitted === true'), 'Missing UI linkedinSectionOmitted check')
const alcSrc = fs.readFileSync(new URL('../controllers/adminLeadController.js', import.meta.url), 'utf8')
assert.ok(alcSrc.includes('triage: triagePayload'), 'Missing triage in dossier response')
const funnelSrc = fs.readFileSync(new URL('../../src/components/ui/FunnelGridInput.jsx', import.meta.url), 'utf8')
assert.ok(funnelSrc.includes('99999'), 'FunnelGridInput must accept 280')
const mascotSrc = fs.readFileSync(new URL('../../src/components/report/CraftureLivingCopilot.jsx', import.meta.url), 'utf8')
assert.ok(/bottom-\[4\.85rem\] right-6/.test(mascotSrc), 'Missing mascot bottom-[4.85rem] alignment')
const routesSrc = fs.readFileSync(new URL('../routes/assessmentRoutes.js', import.meta.url), 'utf8')
assert.ok(routesSrc.includes('download-resume-docx'), 'Missing DOCX download route')

// 4. User-entered YOE precedence
const r = resolveMarketBucket({
  targetRole: 'Supply Chain Analyst',
  canonicalResume: { experiences: [{ role: 'Analyst', startDate: 'Jan 2018', endDate: 'Jan 2026', bullets: ['SQL'] }] },
  userAnswerYoe: '5.6',
})
assert.equal(r.experienceBucket, '3-5')
console.log('[PASS] User YOE 5.6 overrides resume dates -> 3-5')
console.log('[PASS] Phase 6K complete verification passed (0 paid calls)')
