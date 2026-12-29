import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { sanitizeFinalCandidateReport } from '../services/reportGeneration.js'
import { computeScorecard } from '../agents/resume/scoring/resumeScorecard.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '../..')

console.log('=== Phase 6Y Exact Verbatim Verification ===')

// (1) "0 applications in the last 90 days" neutralized when funnelUnknown=true
const dirtyDiag = {
  skipLinkedin: true,
  executiveSummary: 'You logged 0 applications in the last 90 days and 0 apps in the past 90 days.',
  primaryBottleneck: {
    title: 'Low visibility',
    diagnosis: 'With 0 applications in the last 90 days, there is no funnel signal yet.',
  },
  milestonePathway: [
    { period: '30 Days', goal: 'Build LinkedIn SEO headline and apply', actions: ['Optimize LinkedIn profile'] },
    { period: '60 Days', goal: 'Deepen proof stories', actions: ['Practice 3 project walkthroughs'] },
  ],
}
const clean = sanitizeFinalCandidateReport(dirtyDiag, { skipLinkedin: true, funnelUnknown: true })
const cleanJson = JSON.stringify(clean)
assert.ok(!/0 applications in the last 90 days/i.test(cleanJson), 'must never emit "0 applications in the last 90 days" when funnel unknown')
assert.ok(!/0 apps in the past 90 days/i.test(cleanJson), 'must never emit "0 apps in the past 90 days" when funnel unknown')
assert.ok(/applications not provided \(unmeasured\)/i.test(clean.executiveSummary), 'must replace with neutral unmeasured wording')
console.log('PASS (1): "0 applications in the last 90 days" neutralized when funnel unknown')

// (2) Never render "0 Steps" / "Steps (0)" when an action has 0 steps
const pbSrc = fs.readFileSync(path.join(root, 'src/components/report/PrimaryBottleneck.jsx'), 'utf8')
assert.ok(pbSrc.includes('if (stepsList.length === 0) return null'), 'PrimaryBottleneck must hide Action Steps block when stepsList.length === 0')
assert.ok(!pbSrc.includes('Steps (0)'), 'PrimaryBottleneck must never contain literal Steps (0)')
console.log('PASS (2): PrimaryBottleneck hides Action Steps block when stepsList.length === 0 (never "0 Steps")')

// (3) 30-60-90 Plan populates all 3 horizons when skipLinkedin=true (never falls back to "Plan Pending")
assert.equal(clean.milestonePathway.length, 3, `expected all 3 horizons (30/60/90) after skipLinkedin filter, got ${clean.milestonePathway.length}`)
assert.ok(clean.milestonePathway.some((m) => /30/.test(m.period)), 'must include 30-day horizon')
assert.ok(clean.milestonePathway.some((m) => /60/.test(m.period)), 'must include 60-day horizon')
assert.ok(clean.milestonePathway.some((m) => /90/.test(m.period)), 'must include 90-day horizon')
assert.ok(!/LinkedIn/i.test(JSON.stringify(clean.milestonePathway)), 'backfilled milestones must stay non-LinkedIn')
const rtSrc = fs.readFileSync(path.join(root, 'src/components/report/RoadmapTimeline.jsx'), 'utf8')
assert.ok(rtSrc.includes('reportData.milestonePathway.length > 0'), 'RoadmapTimeline must accept non-empty milestonePathway instead of dropping <3 to pending')
console.log('PASS (3): All 3 horizons (30/60/90) populated cleanly when skipLinkedin=true (no "Plan Pending")')

// (4) "Job keyword match" == "Target Keyword Match" == 55% for 17/31
const rgSrc = fs.readFileSync(path.join(root, 'backend/services/reportGeneration.js'), 'utf8')
assert.ok(rgSrc.includes('ka.matched = hasTargetRatio ? Number(ka.matchedCount) : provenCount'), 'reportGeneration must stamp canonical ka.matched')
assert.ok(rgSrc.includes('ka.total = hasTargetRatio ? Number(ka.totalTargetKeywords) : (provenCount + missingTargetCount)'), 'reportGeneration must stamp canonical ka.total')
assert.ok(rgSrc.includes('ka.pct = computedMarketMatchPct'), 'reportGeneration must stamp canonical ka.pct')
assert.ok(rgSrc.includes('ka.matchPercent = computedMarketMatchPct'), 'reportGeneration must sync ka.matchPercent to canonical pct')
const sc = computeScorecard({
  analysis: { issues: [], strengths: [] },
  canonicalResume: {
    candidate: { name: 'A', email: 'a@b.com', phone: '555-010-2030', location: 'Austin, TX' },
    summary: 'Data Analyst.',
    experiences: [{ company: 'Acme', title: 'Analyst', dates: '2022 - Present', bullets: ['Built SQL dashboards.'] }],
    skills: ['SQL'],
  },
  keywordAlignment: {
    score: 67,
    matchPercent: 67,
    matchedInExperience: Array.from({ length: 17 }, (_, i) => `k${i}`),
    missingFromResume: Array.from({ length: 14 }, (_, i) => `m${i}`),
  },
  precomputedSignals: { quantification: { totalBullets: 1, quantifiedBullets: 0, density: 0 }, contactMerge: {}, bulletSignals: [] },
  validation: { warnings: [] },
  targetRole: 'Data Analyst',
  pageCount: 1,
})
assert.equal(sc.keywordAlignment.pct, 55)
assert.equal(sc.keywordAlignment.matchPercent, 55)
assert.equal(sc.keywordAlignment.marketMatchPct, 55)
assert.equal(sc.keywordAlignment.score, 55)
console.log('PASS (4): "Job keyword match" == "Target Keyword Match" == 55% for 17/31')

console.log('=== ALL PHASE 6Y CHECKS PASSED (Rs 0 paid calls) ===')
