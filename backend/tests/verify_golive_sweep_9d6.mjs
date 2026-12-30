import assert from 'node:assert/strict'
import fs from 'node:fs'
import { sanitizeFinalCandidateReport } from '../services/reportGeneration.js'

console.log('=== GO-LIVE BLOCKER SWEEP CHECK (LOCAL, Rs 0) ===\n')

// B1: Pre-unlock React #31 in ResumeWritingQuality.jsx (repeat.alternatives locked objects)
const rwq = fs.readFileSync('src/components/report/ResumeWritingQuality.jsx', 'utf8')
assert.ok(rwq.includes("typeof a === 'string' && a.trim()"), 'B1: ResumeWritingQuality must filter non-string alternatives')
assert.ok(rwq.includes('lockedCount'), 'B1: ResumeWritingQuality must render lockedCount pill instead of raw object')
assert.ok(rwq.includes("typeof repeat?.phrase === 'string'"), 'B1: ResumeWritingQuality must guard repeat.phrase')
console.log('PASS [B1]: ResumeWritingQuality.jsx guards {locked} objects in repeat.alternatives & repeat.phrase')

// B3: LinkedIn OFF leak in 7-day plan tags
const rt = fs.readFileSync('src/components/report/RoadmapTimeline.jsx', 'utf8')
assert.ok(rt.includes('DEFAULT_DAY_TAGS_NO_LINKEDIN'), 'B3: RoadmapTimeline missing DEFAULT_DAY_TAGS_NO_LINKEDIN')
assert.ok(rt.includes('Direct ATS Apply'), 'B3: RoadmapTimeline missing Direct ATS Apply replacement')
assert.ok(rt.includes('/linkedin/i.test(String(rawTag))'), 'B3: RoadmapTimeline must replace LinkedIn tags when skipLinkedin=true')
console.log('PASS [B3]: RoadmapTimeline.jsx eliminates LinkedIn SEO fallback tag when skipLinkedin=true')

// B4: canonicalNumbers.funnel nulled when unknown
const san = sanitizeFinalCandidateReport({
  skipLinkedin: true,
  user_answers: {
    applications90dBand: 'not_sure',
    funnel90d: { applications90d: null, recruiterScreens: null, assessments: null, aiInterviews: null, technicalRounds: null, finalRounds: null, offers: null },
  },
  canonicalNumbers: {
    overallScore: null,
    funnel: { applications90d: 0, recruiterScreens: 0, assessments: 0, aiInterviews: 0, technicalRounds: 0, finalRounds: 0, offers: 0 },
  },
})
for (const k of ['applications90d', 'recruiterScreens', 'assessments', 'aiInterviews', 'technicalRounds', 'finalRounds', 'offers']) {
  assert.equal(san.canonicalNumbers.funnel[k], null, `B4: canonicalNumbers.funnel.${k} must be null when unknown`)
}
console.log('PASS [B4]: sanitizeFinalCandidateReport nulls all 7 canonicalNumbers.funnel fields when unknown')

// B5: Honest loading copy
const ec = fs.readFileSync('src/lib/easyCopy.js', 'utf8')
assert.ok(ec.includes('Usually takes 60–90 seconds'), 'B5: easyCopy.js missing honest 60-90s loading copy')
console.log('PASS [B5]: easyCopy.js shows "Usually takes 60–90 seconds. Please keep this page open."')

console.log('\n=== ALL GO-LIVE SWEEP CHECKS PASSED (Rs 0) ===')
