/**
 * Admin outreach pitch honest score (28 Dec 2026, lane B audit).
 * Run: node backend/tests/verify_admin_pitch_honest_score_28dec.js
 * Fault: RECRUITER_READY via resumeScore>=80 with no canonical overall
 * still pitched "scored 82/100" (invented) + "guaranteed recruiter
 * visibility" / "direct hiring partner match". Zero paid, zero DB.
 */
import assert from 'node:assert'
import { calculateLeadMetrics } from '../controllers/adminLeadController.js'

let n = 0
const ok = (c, m) => { assert(c, m); n++; console.log('ok', n, m) }

const partial = calculateLeadMetrics({
  _id: 'u1', email: 'a@example.com',
  answers: { name: 'Test Candidate', targetRole: 'Java Developer' },
  aiReport: { resume_agent: { dashboard: { score: 85 }, keywordAlignment: { matchedSkills: ['Java', 'Spring'] } } },
})
ok(partial.leadTier === 'RECRUITER_READY', 'resume-only strong lead is recruiter ready')
ok(partial.overallScore === null, 'partial report overall stays null')
ok(!/82\/100/.test(partial.personalizedPitch + partial.whatsappPitch), 'no invented 82 in pitch')
ok(!/\d+\/100/.test(partial.personalizedPitch + partial.whatsappPitch), 'no score phrase without canonical overall')
ok(!/guaranteed|direct hiring partner match/i.test(partial.personalizedPitch + partial.whatsappPitch), 'no guarantee/match claim')

const scored = calculateLeadMetrics({
  _id: 'u2', email: 'b@example.com',
  answers: { name: 'Test Candidate', targetRole: 'Java Developer' },
  aiReport: {
    score: 81,
    canonicalNumbers: { overallScore: 81 },
    resume_agent: { dashboard: { score: 85 }, keywordAlignment: { matchedSkills: ['Java'] } },
  },
})
if (scored.overallScore !== null) {
  ok((scored.personalizedPitch + scored.whatsappPitch).includes(`${scored.overallScore}/100`),
    'pitch uses the real canonical score')
} else {
  ok(!/\d+\/100/.test(scored.personalizedPitch), 'unmeasurable overall -> no score phrase')
}
console.log(`PASS ${n} checks`)
