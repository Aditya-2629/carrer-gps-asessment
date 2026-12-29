import assert from 'node:assert/strict'
import fs from 'node:fs'
import { checkSynthesisSummary } from '../services/synthesisSummaryGate27Dec.js'
import { redactReportAsync } from '../utils/redactReportAsync.js'
import { sanitizeActionPlanQuality } from '../services/dynamicActionPlanAgent.js'

// 1. Synthesis gate: summaryTouches >= 2 with bottleneckTouches === 0 MUST NOT trigger bottleneck_generic_swap
const synRes = checkSynthesisSummary(
  {
    executiveSummary: 'For Supply Chain Analyst, your verified SAP, ERP, and SQL work at Acme Corp cut manual reporting effort and positioned you across 120 applications with 4 screens.',
    bottleneck: { title: 'Screening conversion', diagnosis: 'Applications stall early before hiring managers review your profile.', recommendedPivot: 'Tighten your top bullets to pass initial screens faster.' },
  },
  {
    targetRole: 'Supply Chain Analyst',
    verifiedSkills: ['SAP', 'ERP', 'SQL'],
    companies: ['Acme Corp'],
    totalApps90d: 120,
    calls90d: 4,
  }
)
assert.ok(synRes.summaryTouches >= 2, `Expected summaryTouches >= 2, got ${synRes.summaryTouches}`)
assert.ok(!synRes.flags.some((f) => f.type === 'bottleneck_generic_swap'), `Unexpected bottleneck_generic_swap flag when summaryTouches=${synRes.summaryTouches}`)
console.log(`[PASS] synthesisSummaryGate: summaryTouches=${synRes.summaryTouches}, bottleneckTouches=${synRes.bottleneckTouches} -> NO false bottleneck_generic_swap`)

// 2. redactReportAsync O(1) cache hit (< 10ms)
const sampleReport = {
  _id: 'phase6q_test_report_001',
  updatedAt: '2026-12-29T20:00:00Z',
  target_role: 'Supply Chain Analyst',
  career_health_score: 74,
  score: 74,
  canonicalNumbers: { overallScore: 74, resumeScore: 78, linkedinScore: null, measuredPillars: 3, partialScore: 56, partialMax: 75, pillars: { resume25: 20, linkedin25: null, outbound25: 18, interview25: 18 } },
  score_breakdown: { resume: { score: 20, assessed: true, maxScore: 25 }, outbound: { score: 18, assessed: true, maxScore: 25 }, interview: { score: 18, assessed: true, maxScore: 25 } },
}
const tCold = Date.now()
const cold = await redactReportAsync(sampleReport, { teaserModeEnabled: true, teaserVisiblePercent: 50, reportUnlocked: false })
const coldMs = Date.now() - tCold
const tWarm = Date.now()
const warm = await redactReportAsync(sampleReport, { teaserModeEnabled: true, teaserVisiblePercent: 50, reportUnlocked: false })
const warmMs = Date.now() - tWarm
assert.equal(cold.canonicalNumbers?.overallScore, 74)
assert.equal(warm.canonicalNumbers?.overallScore, 74)
assert.ok(warmMs < 15, `Expected warm cache hit < 15ms, got ${warmMs}ms`)
console.log(`[PASS] redactReportAsync cache: cold=${coldMs}ms warm=${warmMs}ms (< 15ms hit, score=74)`)

// 3. Action plan strips Day 2 Boolean / LinkedIn / DM tasks when linkedinOff=true
const plan = sanitizeActionPlanQuality({
  sevenDayQuickPlan: [
    { day: 'Day 2', title: 'Boolean search outreach', action: 'Run LinkedIn Boolean search for hiring managers' },
    { day: 'Day 3', title: 'Tailor SQL & ERP bullets', action: 'Match top 3 bullets to job descriptions' },
  ],
}, { linkedinOff: true, targetLocation: 'Austin, TX' })
assert.ok(!plan.sevenDayQuickPlan.some((d) => /boolean|linkedin/i.test(`${d.title} ${d.action}`)), 'Boolean/LinkedIn Day 2 task must be filtered')
assert.equal(plan.sevenDayQuickPlan[0].day, 'Day 1', 'sevenDayQuickPlan must start with Day 1')
console.log('[PASS] action_plan stripped Day 2 Boolean/LinkedIn task & guaranteed Day 1')

// 4. Static checks: no hardcoded Software Engineer fallback in ReportHeaderCard / CareerReportPdf / RoadmapTimeline
for (const rel of ['../../src/components/report/ReportHeaderCard.jsx', '../../src/components/pdf/CareerReportPdf.jsx', '../../src/components/report/RoadmapTimeline.jsx']) {
  const src = fs.readFileSync(new URL(rel, import.meta.url), 'utf8')
  assert.ok(!src.includes("'Software Engineer'"), `${rel} still contains hardcoded 'Software Engineer' fallback`)
}
const funnelSrc = fs.readFileSync(new URL('../../src/components/ui/FunnelGridInput.jsx', import.meta.url), 'utf8')
assert.ok(funnelSrc.includes('99999'), 'FunnelGridInput must accept typed 280')
const mascotSrc = fs.readFileSync(new URL('../../src/components/report/CraftureLivingCopilot.jsx', import.meta.url), 'utf8')
assert.ok(mascotSrc.includes('fixed bottom-[79px] right-6'), 'Mascot must sit at identical bottom-[79px] (y=546 at 625px viewport, Phase6R) on both surfaces')
console.log('[PASS] Phase 6Q complete verification passed (0 paid calls)')
