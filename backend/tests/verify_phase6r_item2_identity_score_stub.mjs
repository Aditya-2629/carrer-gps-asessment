// Phase 6R item 2 stub: canonical identity/score parity, ₹0, no LLM/DB.
import assert from 'node:assert'
import { resolveCanonicalIdentity, stampCanonicalIdentity } from '../utils/canonicalIdentity.js'
import { stampCanonicalNumbers, computeCanonicalNumbers } from '../utils/unlockedQualityFixes.js'
import { redactReportForTeaser } from '../utils/teaserRedactor.js'
import { calculateLeadMetrics } from '../controllers/adminLeadController.js'
import { resolveFourPillars, resolveOverallDisplay, resolveCanonicalIdentity as feIdentity }
  from '../../src/lib/reportMetrics.js'

const answers = { name: 'Darshan Patel', currentRole: 'Supply Chain Analyst',
  targetRole: 'ERP Supply Chain Consultant', location: 'Chicago, IL',
  yoe: 3.5, phone: '', phoneSkipped: true }
const resumeJson = { candidate: { name: 'Darshan Patel', phone: '+1 555 0100',
    location: 'Pune, India', currentRole: 'ERP Supply Chain Consultant', targetRole: 'Supply Chain Analyst' },
  totalExperienceYears: 5.6, experiences: [{ role: 'ERP Supply Chain Consultant' }] }

// user yoe/location win; current != target; phone suppressed
const id = resolveCanonicalIdentity({ answers, resumeJson, report: {} })
assert.equal(id.yearsOfExperience, 3.5)
assert.equal(id.location, 'Chicago, IL')
assert.equal(id.currentRole, 'Supply Chain Analyst')
assert.equal(id.targetGoal, 'ERP Supply Chain Consultant')
assert.equal(id.phone, ''); assert.equal(id.phoneSkipped, true)

// pre/post unlock parity: teaser identity == unlocked identity
const report = stampCanonicalIdentity({
  user_answers: answers, resume_json: resumeJson,
  resume_agent: { candidateSnapshot: { name: 'Darshan Patel', targetRole: 'Supply Chain Analyst',
    location: 'Pune, India', yearsExperience: 5.6 }, dashboard: { score: 68 } },
  score_breakdown: {
    resume: { score: 17, maxScore: 25, assessed: true },
    linkedin: { score: 20, maxScore: 100, assessed: true },
    outbound: { score: 15, maxScore: 25, assessed: true },
    interview: { score: 12, maxScore: 25, assessed: true },
  },
  canonicalNumbers: { overallScore: 99, pillars: { resume25: 17, linkedin25: 5, outbound25: 15, interview25: 12 } },
}, { answers, resumeJson })
const unlocked = stampCanonicalNumbers(report)
const teaser = redactReportForTeaser(unlocked, { teaserModeEnabled: true, reportUnlocked: false })
for (const surface of [unlocked, teaser]) {
  assert.equal(surface.canonicalIdentity.yearsOfExperience, 3.5)
  assert.equal(surface.canonicalIdentity.location, 'Chicago, IL')
  assert.equal(surface.canonicalIdentity.currentRole, 'Supply Chain Analyst')
  assert.equal(surface.canonicalIdentity.targetGoal, 'ERP Supply Chain Consultant')
  assert.equal(surface.user_answers.phone, '')
  assert.equal(surface.resume_agent.candidateSnapshot.yearsOfExperience, 3.5)
}
// pillars sum = overall, single scale (linkedin 20/100 -> 5/25, not 20)
assert.equal(unlocked.canonicalNumbers.overallScore, 17 + 5 + 15 + 12)
assert.equal(teaser.canonicalNumbers.overallScore, unlocked.canonicalNumbers.overallScore)
const fe = resolveFourPillars(unlocked)
assert.equal(fe.resume25 + fe.linkedin25 + fe.outbound25 + fe.interview25, fe.overallScore)
assert.equal(resolveOverallDisplay({ canonicalNumbers: { overallScore: 99,
  pillars: { resume25: 17, linkedin25: 5, outbound25: 15, interview25: 12 } } }).score, 49)
assert.equal(feIdentity(unlocked).yearsOfExperience, 3.5)
assert.equal(feIdentity(teaser).location, 'Chicago, IL')

// admin list metrics: same identity, no resume phone leak
const lead = calculateLeadMetrics({ _id: 'x1', email: 'd@example.com', answers,
  resumeJson, aiReport: unlocked, createdAt: new Date() })
assert.equal(lead.phone, ''); assert.equal(lead.phoneSkipped, true)
assert.equal(lead.currentRole, 'Supply Chain Analyst')
assert.equal(lead.targetGoal, 'ERP Supply Chain Consultant')
assert.equal(lead.location, 'Chicago, IL')
assert.equal(lead.yoe, '3.5 yrs')
assert.equal(lead.overallScore, 49)

// stored mixed-scale stamp repaired to pillar sum
const repaired = computeCanonicalNumbers({ canonicalNumbers:
  { overallScore: 99, pillars: { resume25: 10, linkedin25: 10, outbound25: 10, interview25: 10 } } })
assert.equal(repaired.overallScore, 40)

console.log('phase6r item2 identity/score stub: ALL PASS')
