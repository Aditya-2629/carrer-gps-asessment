import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { sanitizeFinalCandidateReport } from '../services/reportGeneration.js'
import { sanitizeActionPlanQuality } from '../services/dynamicActionPlanAgent.js'
import { computeScorecard } from '../agents/resume/scoring/resumeScorecard.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '../..')

console.log('=== Phase 6W Leak Verification ===')

// (1) + (2) + (3) Exact verbatim leaks with all-7-unknown funnel + skipLinkedin=true
const dirtyReport = {
  skipLinkedin: true,
  user_answers: {
    funnel90d: {
      applications90d: 'I do not know',
      recruiterScreens: 'I do not know',
      assessments: null,
      aiInterviews: null,
      technicalRounds: 'I do not know',
      finalRounds: null,
      offers: null,
    },
  },
  executiveSummary: 'Candidate submitted zero applications with a 0.0% callback rate (E1) [object Object] across 4,000+ apps.',
  primaryBottleneck: {
    title: 'Phase 1: 0Step Low visibility (E5)',
    diagnosis: 'E7: [object Object] You submitted zero applications in 90 days (E9).',
    recommendedPivot: '0Step Fix your resume bullets cleanly.',
  },
  sevenDayQuickPlan: [
    { day: 'Day 1', focus: 'Resume Bullet Calibration', tasks: 'Tighten your top 3 bullets with verified proof.' },
    { day: 'Day 2', focus: 'LinkedIn Boolean SEO & Recruiter Discovery', tasks: 'Update headline with 3 Boolean titles.' },
    { day: 'Day 3', focus: 'Direct Company Portals', tasks: 'Apply directly on target company career portals.' },
  ],
  action_plan: {
    sevenDayQuickPlan: [
      { day: 'Day 1', title: 'Audit top 3 bullets', action: 'Verify metrics (E1).' },
      { day: 'DAY 02', title: 'LinkedIn Boolean SEO', action: 'Rewrite LinkedIn headline and Boolean string.' },
    ],
  },
  roadmap: [
    { period: '30 Days', goal: 'Validate reply trend', executionPlan: 'Track direct portals and LinkedIn Boolean SEO.' },
    { period: '60 Days', goal: 'Sharpen interview stories', executionPlan: 'Practice 3 concise project stories.' },
  ],
}

const clean = sanitizeFinalCandidateReport(dirtyReport, { skipLinkedin: true, funnelUnknown: true })
const serialized = JSON.stringify(clean)

assert.ok(!/\[object Object\]/i.test(serialized), 'must strip [object Object]')
assert.ok(!/\(E[1579]\)|\[E\d+\]|\bE7:/i.test(serialized), 'must strip (E1)/(E5)/(E7)/(E9)/E7:')
assert.ok(!/0Step/i.test(serialized), 'must strip 0Step')
console.log('PASS (1): [object Object], (E1)/(E5)/(E7)/(E9), and 0Step stripped cleanly')

assert.ok(!/submitted zero applications/i.test(serialized), 'must not say submitted zero applications')
assert.ok(!/0\.0%\s*callback/i.test(serialized), 'must not say 0.0% callback')
assert.ok(!/4,?000\+\s*apps/i.test(serialized), 'must not say 4,000+ apps')
assert.ok(/unmeasured/i.test(clean.executiveSummary), 'executiveSummary must use neutral unmeasured wording')
console.log('PASS (2): All-7-unknown funnel emits neutral wording (zero fake 0 / 0.0% / 4,000+ apps)')

assert.ok(!clean.sevenDayQuickPlan.some((d) => /LinkedIn|Boolean/i.test(`${d.focus} ${d.tasks}`)), 'sevenDayQuickPlan must drop Day 2 LinkedIn Boolean SEO')
assert.ok(!clean.action_plan.sevenDayQuickPlan.some((d) => /LinkedIn|Boolean/i.test(`${d.title} ${d.action}`)), 'action_plan.sevenDayQuickPlan must drop DAY 02 LinkedIn Boolean SEO')
assert.ok(!clean.roadmap.some((r) => /LinkedIn|Boolean/i.test(r.executionPlan || '')), 'roadmap must drop LinkedIn Boolean SEO when skipLinkedin=true')

const sanitizedPlan = sanitizeActionPlanQuality(
  {
    sevenDayQuickPlan: [
      { day: 'Day 1', focus: 'Resume polish', tasks: 'Polish top 3 bullets.' },
      { day: 'Day 2', focus: 'LinkedIn Boolean SEO & Recruiter Discovery', tasks: 'Update headline.' },
    ],
  },
  { linkedinOff: true },
)
assert.ok(!sanitizedPlan.sevenDayQuickPlan.some((d) => /LinkedIn|Boolean/i.test(`${d.focus} ${d.tasks}`)), 'sanitizeActionPlanQuality must drop focus/tasks LinkedIn Boolean SEO')

const playbookSrc = fs.readFileSync(path.join(root, 'backend/utils/situationalPlaybookEngine.js'), 'utf8')
assert.ok(!/across 4,000\+ apps|of your 4,000\+ apps|submit 4,000\+ apps|4,000\+ Apps but Calls/i.test(playbookSrc), 'situationalPlaybookEngine must not contain hardcoded 4,000+ apps triggers')

const roadmapSrc = fs.readFileSync(path.join(root, 'src/components/report/RoadmapTimeline.jsx'), 'utf8')
assert.ok(roadmapSrc.includes('skipLinkedin') && roadmapSrc.includes('_liTaskRe'), 'RoadmapTimeline.jsx must filter LinkedIn/Boolean days when skipLinkedin=true')
console.log('PASS (3): DAY 02 LinkedIn Boolean SEO stripped across backend, action_plan, roadmap, and RoadmapTimeline.jsx')

// (4) Keyword % parity: one canonical { matched, total, pct } across matchPercent / marketMatchPct / matchRate / score
const sc = computeScorecard({
  analysis: { issues: [], strengths: [] },
  canonicalResume: {
    candidate: { name: 'A', email: 'a@b.com', phone: '555-010-2030', location: 'Austin, TX' },
    summary: 'Data Analyst with SQL and Python.',
    experiences: [{ company: 'Acme', title: 'Analyst', dates: '2022 - Present', bullets: ['Built SQL dashboards.'] }],
    skills: ['SQL', 'Python'],
  },
  keywordAlignment: {
    score: 67,
    matchPercent: 67,
    marketMatchPct: 67,
    matchedInExperience: Array.from({ length: 17 }, (_, i) => `k${i}`),
    missingFromResume: Array.from({ length: 14 }, (_, i) => `m${i}`),
    skillsOnlyUnverified: [],
  },
  precomputedSignals: { quantification: { totalBullets: 1, quantifiedBullets: 0, density: 0 }, contactMerge: {}, bulletSignals: [] },
  validation: { warnings: [] },
  targetRole: 'Data Analyst',
  pageCount: 1,
})
const ka = sc.keywordAlignment
assert.equal(ka.matched, 17, 'canonical matched must be 17')
assert.equal(ka.total, 31, 'canonical total must be 31')
assert.equal(ka.pct, 55, 'canonical pct must be 55 (17/31)')
assert.equal(ka.matchPercent, 55, 'matchPercent must match canonical 55')
assert.equal(ka.marketMatchPct, 55, 'marketMatchPct must match canonical 55')
assert.equal(ka.matchRate, 55, 'matchRate must match canonical 55')
assert.equal(ka.score, 55, 'score must match canonical 55')
console.log(`PASS (4): Canonical keywordAlignment parity verified (${ka.pct}% = ${ka.matched}/${ka.total})`)

console.log('=== ALL PHASE 6W CHECKS PASSED (Rs 0 paid calls) ===')
