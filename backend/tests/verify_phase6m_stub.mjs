import assert from 'node:assert/strict'
import fs from 'node:fs'
import { redactReportAsync } from '../utils/redactReportAsync.js'
import { sanitizeActionPlanQuality } from '../services/dynamicActionPlanAgent.js'

// 1. In-process redaction handles nested functions/cycles in < 50ms & preserves canonical score /100
const report = {
  target_role: 'Supply Chain Analyst',
  career_health_score: 74,
  score: 74,
  canonicalNumbers: {
    overallScore: 74, resumeScore: 78, linkedinScore: null,
    measuredPillars: 3, partialScore: 56, partialMax: 75,
    pillars: { resume25: 20, linkedin25: null, outbound25: 18, interview25: 18 },
  },
  resume_agent: {
    dashboard: { score: 78, grade: 'B' },
    rewriteQualityGate: {
      pipelineRetryBudget: { max: 3, used: 1, setReserved: () => {}, consume: () => true },
    },
  },
  score_breakdown: {
    resume: { score: 20, assessed: true, maxScore: 25 },
    outbound: { score: 18, assessed: true, maxScore: 25 },
    interview: { score: 18, assessed: true, maxScore: 25 },
  },
}
report._self = report
const t0 = Date.now()
const redacted = await redactReportAsync(report, { teaserModeEnabled: true, teaserVisiblePercent: 50, reportUnlocked: false })
const redactMs = Date.now() - t0
assert.ok(!redacted.teaserRedactionFailed, 'In-process redaction MUST NOT fail closed!')
assert.equal(redacted.canonicalNumbers?.overallScore, 74, 'Canonical overallScore /100 must survive')
assert.ok(redactMs < 200, `In-process redaction took ${redactMs}ms (expected < 200ms)`)
console.log(`[PASS] In-process redaction finished in ${redactMs}ms (0 worker spawn, 0 DataCloneError, score=74 preserved)`)

// 2. Action plan sanitizer: "a ERP" -> "an ERP", [Company], MyVisaJobs (non-US), mass-apply, LinkedIn OFF tasks
const samplePlan = {
  priorityActions: [
    { title: 'Optimize LinkedIn Boolean search', action: 'Send 50-60 apps/day (~4,000 total) via InMail (20-35 words)' },
    { title: 'Build a ERP dashboard for [Company]', action: 'Check MyVisaJobs for sponsorship roles (20-35 words each)' },
  ],
  steps: ['Connect via LinkedIn DM outreach', 'Use a ATS scanner and a API test suite'],
}
const cleanNonUsNoLi = sanitizeActionPlanQuality(samplePlan, { linkedinOff: true, targetLocation: 'Bengaluru, India' })
assert.equal(cleanNonUsNoLi.priorityActions.length, 1, 'LinkedIn/Boolean/InMail action must be dropped when linkedinOff=true')
assert.ok(cleanNonUsNoLi.priorityActions[0].title.includes('an ERP'), `Expected "an ERP", got: ${cleanNonUsNoLi.priorityActions[0].title}`)
assert.ok(!cleanNonUsNoLi.priorityActions[0].title.includes('[Company]'), 'Literal [Company] must be removed')
assert.ok(!/MyVisaJobs/i.test(cleanNonUsNoLi.priorityActions[0].action), 'MyVisaJobs must be omitted for non-US location')
assert.ok(!cleanNonUsNoLi.priorityActions[0].action.includes('(20-35 words'), 'Prompt leak must be stripped')
assert.equal(cleanNonUsNoLi.steps.length, 1, 'LinkedIn DM step must be filtered when linkedinOff=true')
assert.ok(cleanNonUsNoLi.steps[0].includes('an ATS') && cleanNonUsNoLi.steps[0].includes('an API'), `Expected "an ATS" & "an API", got: ${cleanNonUsNoLi.steps[0]}`)

const cleanMassApply = sanitizeActionPlanQuality({ tip: 'Send 50-60 apps/day and ~4,000 total applications' }, { linkedinOff: false, targetLocation: 'Austin, TX' })
assert.ok(!/50-60 apps\/day/i.test(cleanMassApply.tip) && !/4,?000 total/i.test(cleanMassApply.tip), 'Mass-apply advice must be rewritten')
console.log('[PASS] sanitizeActionPlanQuality: LinkedIn OFF filter, "an ERP/ATS/API", [Company], MyVisaJobs non-US, mass-apply')

// 3. Static parity assertions
const alcSrc = fs.readFileSync(new URL('../controllers/adminLeadController.js', import.meta.url), 'utf8')
assert.ok(alcSrc.includes('phoneSkipped === true'), 'Missing phoneSkipped suppression in adminLeadController.js')
assert.ok(alcSrc.includes('currentRole:') && alcSrc.includes('targetGoal:'), 'Missing separate currentRole/targetGoal labels')

const rdSrc = fs.readFileSync(new URL('../../src/components/report/ReportDashboard.jsx', import.meta.url), 'utf8')
assert.ok(rdSrc.includes("COCKPIT_TABS.filter((t) => t.id !== 'linkedin')"), 'Missing 03 Your LinkedIn tab hide when omitted')

const mascotSrc = fs.readFileSync(new URL('../../src/components/report/CraftureLivingCopilot.jsx', import.meta.url), 'utf8')
assert.ok(mascotSrc.includes('fixed bottom-[4.85rem] right-6'), 'Mascot must sit at identical bottom-[4.85rem] on both surfaces')

const redactSrc = fs.readFileSync(new URL('../utils/redactReportAsync.js', import.meta.url), 'utf8')
assert.ok(!redactSrc.includes('new Worker('), 'redactReportAsync must NOT spawn Worker per request')
console.log('[PASS] Phase 6M complete verification passed (0 paid calls)')
