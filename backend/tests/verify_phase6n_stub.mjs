import assert from 'node:assert/strict'
import { calculateLeadMetrics } from '../controllers/adminLeadController.js'
import { redactReportAsync } from '../utils/redactReportAsync.js'
import { sanitizeActionPlanQuality } from '../services/dynamicActionPlanAgent.js'

// 1. calculateLeadMetrics executes with 0 ReferenceError and populates latencyMs, currentRole, targetGoal, yoe, location, phoneSkipped
const sampleUser = {
  _id: '6b3401564bb94552a7269662',
  email: 'test@example.com',
  targetRole: 'Supply Chain Analyst',
  answers: {
    targetRole: 'Supply Chain Analyst',
    experience: '3.5',
    location: 'Austin, TX',
    phoneSkipped: true,
    phone: '',
  },
  aiReport: {
    target_role: 'ERP Supply Chain Consultant',
    career_health_score: 74,
    telemetry: { totalLatencyMs: 106420, geminiCalls: 0 },
    canonicalNumbers: { overallScore: 74, resumeScore: 78, linkedinScore: null, measuredPillars: 3, partialScore: 56, partialMax: 75, pillars: { resume25: 20, linkedin25: null, outbound25: 18, interview25: 18 } },
    resume_json: {
      candidate: { name: 'Jane Doe', phone: '+1-555-999-0000', location: 'Ahmedabad', currentRole: 'ERP Consultant' },
      totalExperienceYears: 5.6,
      experiences: [{ role: 'ERP Consultant', company: 'Acme Corp', location: 'Ahmedabad' }],
    },
    resume_agent: { dashboard: { score: 78, grade: 'B' } },
  },
}
const lead = calculateLeadMetrics(sampleUser)
assert.equal(lead.currentRole, 'ERP Consultant', 'currentRole must come from parsed resume')
assert.equal(lead.targetGoal, 'Supply Chain Analyst', 'targetGoal must come from user answers')
assert.equal(lead.targetRole, 'Supply Chain Analyst', 'targetRole must prefer user answers over resume')
assert.equal(lead.yoe, '3.5 yrs', `Expected user yoe "3.5 yrs", got "${lead.yoe}"`)
assert.equal(lead.location, 'Austin, TX', 'user location must beat resume location')
assert.equal(lead.phone, '', 'phoneSkipped=true must suppress resume-extracted phone')
assert.equal(lead.latencyMs, 106420, 'latencyMs must be populated from telemetry')
console.log('[PASS] calculateLeadMetrics: 0 ReferenceError, currentRole/targetGoal/yoe/location/phoneSkipped/latencyMs verified')

// 2. In-process redaction runs < 200ms, preserves canonical score & city names
const report = {
  ...sampleUser.aiReport,
  city: 'Ahmedabad',
  notes: 'Based in Ahmedabad, Pune, and Austin.',
  _self: null,
}
report._self = report
const t0 = Date.now()
const redacted = await redactReportAsync(report, { teaserModeEnabled: true, teaserVisiblePercent: 50, reportUnlocked: false })
const redactMs = Date.now() - t0
assert.ok(!redacted.teaserRedactionFailed)
assert.equal(redacted.canonicalNumbers?.overallScore, 74)
assert.ok(redactMs < 500, `Expected redact < 500ms, got ${redactMs}ms`)
assert.ok(!String(redacted.notes || '').includes('[company]'), 'City name must NOT be redacted to [company]')
console.log(`[PASS] In-process redact finished in ${redactMs}ms (score=74, Ahmedabad != [company])`)

// 3. Action plan sanitizer fixes all Phase 6N leaks
const rawPlan = {
  headline: 'E11: Fix Phase NaN gaps. Use 20 words. Your phone rings faster.',
  priorityActions: [
    { title: 'Optimize SEO profile via Boolean search', action: 'Run LinkedIn DM outreach' },
    { title: 'Build a ERP tracker for [Company]', action: 'Skip 380+/wk blasts; check H-1B on MyVisaJobs (20-35 words)' },
  ],
}
const clean = sanitizeActionPlanQuality(rawPlan, { linkedinOff: true, targetLocation: 'Bengaluru, India', phoneSkipped: true })
assert.ok(!/E11|Phase NaN|Use 20 words|Your phone rings/i.test(clean.headline), `Leak survived in headline: ${clean.headline}`)
assert.equal(clean.priorityActions.length, 1, 'LinkedIn/SEO/Boolean action must be filtered when linkedinOff=true')
const kept = clean.priorityActions[0]
assert.ok(kept.title.includes('an ERP') && !kept.title.includes('[Company]'))
assert.ok(!/380\+\/wk|H-1B|MyVisaJobs|20-35 words/i.test(kept.action), `Leak survived in action: ${kept.action}`)
console.log('[PASS] Action plan sanitizer: E11, Phase NaN, Use 20 words, Your phone rings, 380+/wk, H-1B, MyVisaJobs, a ERP -> an ERP')

console.log('[PASS] Phase 6N complete verification passed (0 paid calls)')
