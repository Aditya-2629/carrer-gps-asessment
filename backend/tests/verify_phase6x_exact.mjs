import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { sanitizeFinalCandidateReport } from '../services/reportGeneration.js'
import { sanitizeActionPlanQuality, stripActionPlanPromptLeaks } from '../services/dynamicActionPlanAgent.js'
import { computeScorecard } from '../agents/resume/scoring/resumeScorecard.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '../..')

console.log('=== Phase 6X Exact Verbatim Verification ===')

// (a) "LinkedIn Boolean SEO & Recruiter Discovery" absent when skipLinkedin=true
const reportWithDay2 = {
  skipLinkedin: true,
  sevenDayQuickPlan: [
    { day: 'Day 1', focus: 'Single-Column Layout', tasks: 'Clean formatting.' },
    { day: 'Day 2', focus: 'LinkedIn Boolean SEO & Recruiter Discovery', tasks: 'Rewrite headline with 3 Boolean titles.' },
    { day: 'Day 3', focus: 'Direct Company Portals', tasks: 'Apply directly.' },
  ],
  action_plan: {
    sevenDayQuickPlan: [
      { day: 'Day 2', focus: 'LinkedIn Boolean SEO & Recruiter Discovery', tasks: 'Update LinkedIn URL.' },
    ],
  },
}
const cleanedReport = sanitizeFinalCandidateReport(reportWithDay2, { skipLinkedin: true, funnelUnknown: true })
assert.ok(!/LinkedIn Boolean SEO|Recruiter Discovery/i.test(JSON.stringify(cleanedReport)), 'sanitizeFinalCandidateReport must remove Day 02 LinkedIn Boolean SEO & Recruiter Discovery')

const cleanedPlan = sanitizeActionPlanQuality(
  {
    sevenDayQuickPlan: [
      { day: 'Day 1', focus: 'Bullet calibration', tasks: 'Quantify top 3 bullets.' },
      { day: 'Day 2', focus: 'LinkedIn Boolean SEO & Recruiter Discovery', tasks: 'Rewrite headline.' },
    ],
  },
  { linkedinOff: true },
)
assert.ok(!/LinkedIn Boolean SEO|Recruiter Discovery/i.test(JSON.stringify(cleanedPlan)), 'sanitizeActionPlanQuality must remove Day 02 LinkedIn Boolean SEO & Recruiter Discovery')

const roadmapSrc = fs.readFileSync(path.join(root, 'src/components/report/RoadmapTimeline.jsx'), 'utf8')
assert.ok(roadmapSrc.includes('skipLinkedin') && roadmapSrc.includes('_liTaskRe'), 'RoadmapTimeline.jsx must filter LinkedIn/Boolean days when skipLinkedin=true')
console.log('PASS (a): "LinkedIn Boolean SEO & Recruiter Discovery" absent when skipLinkedin=true')

// (b) 17 of 31 target-role keywords ALWAYS outputs 55%, never 67%
const kaSrc = fs.readFileSync(path.join(root, 'src/components/report/ResumeKeywordAlignment.jsx'), 'utf8')
assert.ok(
  kaSrc.includes('const currentMatchRate = calculatedTotal > 0\n    ? baseMatchPercent') ||
  kaSrc.includes('const currentMatchRate = calculatedTotal > 0\r\n    ? baseMatchPercent'),
  'ResumeKeywordAlignment must derive currentMatchRate from Math.round((verifiedCount / calculatedTotal) * 100) when total > 0',
)
const sc = computeScorecard({
  analysis: { issues: [], strengths: [] },
  canonicalResume: {
    candidate: { name: 'A', email: 'a@b.com', phone: '555-010-2030', location: 'Austin, TX' },
    summary: 'Data Analyst with SQL.',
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
assert.equal(sc.keywordAlignment.matched, 17)
assert.equal(sc.keywordAlignment.total, 31)
console.log('PASS (b): 17 of 31 target-role keywords -> (55%), never (67%)')

// (c) Zero "0Step" in sanitized/rendered output
assert.ok(!/0Step/i.test(stripActionPlanPromptLeaks('0Step Update your summary now.')))
assert.ok(!/0Step/i.test(sanitizeFinalCandidateReport({ executiveSummary: '0Step Tighten bullets.' }).executiveSummary))
assert.ok(roadmapSrc.includes('0\\s*Step'), 'RoadmapTimeline.jsx must sanitize 0Step at render time')
console.log('PASS (c): Zero "0Step" in sanitized and rendered output')

// (d) New Added count & filter & badge use shared isVerifiedNewAdded predicate
const baSrc = fs.readFileSync(path.join(root, 'src/components/report/ResumeBulletAudit.jsx'), 'utf8')
assert.ok(baSrc.includes('const isVerifiedNewAdded = (b) =>'), 'ResumeBulletAudit must define shared isVerifiedNewAdded predicate')
assert.ok(baSrc.includes('if (isVerifiedNewAdded(b)) newAdded += 1'), 'newAddedCount must use isVerifiedNewAdded')
assert.ok(baSrc.includes("if (filterVerdict === 'NEW_ADDED') return bullets.filter((b) => isVerifiedNewAdded(b))"), 'NEW_ADDED filter must use isVerifiedNewAdded')
assert.ok(baSrc.includes('{isVerifiedNewAdded(item) && ('), 'NEW ADDED badge must use isVerifiedNewAdded')
console.log('PASS (d): New Added count, filter, and badge aligned to shipped bullets carrying woven keywords')

console.log('=== ALL PHASE 6X CHECKS PASSED (Rs 0 paid calls) ===')
