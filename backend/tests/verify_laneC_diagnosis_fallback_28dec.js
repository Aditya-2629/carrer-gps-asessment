/**
 * Lane C 28 Dec — diagnosis fallback stub replay (NO paid calls).
 * Replays verify7's two real GPT-OSS diagnosis responses (payload/resp
 * 5 + 8 in ~/workspace/your_files/alekya-gptoss-verify7-28dec/) through
 * the fixed dossier/judge/retry, plus fallback-stage and honesty checks.
 * Run: node tests/verify_laneC_diagnosis_fallback_28dec.js
 */
import fs from 'fs'
import assert from 'assert'
import { buildCauseDossier } from '../services/dynamicDiagnosis/causeDossier.js'
import { judgeDiagnosis } from '../services/dynamicDiagnosis/diagnosisJudge.js'
import { runDynamicDiagnosisDirect, buildFallbackDiagnosis, applyDynamicDiagnosisToReport }
  from '../services/dynamicDiagnosis/dynamicDiagnosisDirect.js'

let pass = 0
const t = (name, fn) => { fn(); pass += 1; console.log('ok -', name) }
const ta = async (name, fn) => { await fn(); pass += 1; console.log('ok -', name) }

const V7 = '/home/hatch/workspace/your_files/alekya-gptoss-verify7-28dec'
const resp = (n) => JSON.parse(fs.readFileSync(`${V7}/resp-${n}.json`, 'utf8'))
  .response.choices[0].message.content
const attempt1 = JSON.parse(resp(5))
const attempt2 = JSON.parse(resp(8))

// verify7-shaped inputs: 300/15/8/3/0 funnel, OPT, ka evidence present,
// synthReport.resume_agent absent, LinkedIn lane result score 72.
const baseInput = {
  answers: {
    name: 'Alekya Maddu', visa: 'F1 OPT / STEM OPT / CPT',
    targetRole: 'Senior Full Stack Software Developer',
    applications90d: 300, recruiterScreens: 15, assessments: 5,
    aiInterviews: 2, technicalRounds: 8, finalRounds: 3, offers: 0,
    frustration: { note: 'I am applying to many matching Full Stack Developer roles, but I rarely get recruiter calls or interviews. I want to know what is blocking me and what to fix first.' },
    biggestChallenge: 'I apply to lots of jobs, but almost nobody calls me back',
    alreadyTried: ['Tailored resume'], externalHelp: 'No — 100% Solo',
    searchMethods: ['Company Career Portals (Direct ATS)', 'Job Boards (Dice, Monster, Indeed, CareerBuilder)', 'Employee Referrals & Warm Introductions', 'LinkedIn Easy Apply'],
    targetedMatchPct: '50%-79%', referralsMonth: '1-3/month',
  },
  targetRole: 'Senior Full Stack Software Developer',
  resumeAgent: null,
  keywordAlignment: {
    matchedInExperience: Array.from({ length: 25 }, (_, i) => `Skill${i}`),
    missingFromResume: ['Kafka', 'Terraform', 'Observability'],
    skillsOnlyUnverified: Array.from({ length: 10 }, (_, i) => `Unverified${i}`),
    marketMatchPct: 25,
  },
  funnelStages: { applications90d: 300, recruiterScreens: 15, assessments: 5, aiInterviews: 2, technicalRounds: 8, finalRounds: 3, offers: 0, easyApplyPct: 50 },
  resumeJson: { experiences: [{ title: 'Senior Full Stack Software Developer', company: 'Collabera', startDate: '2020-01', endDate: '2026-12', bullets: ['Built React apps', 'Cut load time 30%'] }] },
}

t('ka-only resume evidence is dataAvailable, agent score separate', () => {
  const d = buildCauseDossier({ ...baseInput, linkedinAgent: null })
  assert.equal(d.resume.dataAvailable, true)
  assert.equal(d.resume.agentScoreAvailable, false)
  assert.ok(d.dataGaps.some((g) => /score unavailable \(keyword evidence available\)/.test(g)))
  assert.ok(!d.dataGaps.includes('Resume agent output unavailable'))
})

t('verify7 attempt2: no LinkedIn/resume false-positive flags (old dossier shape)', () => {
  // Even with LinkedIn genuinely absent, listing it in unknowns and
  // citing keyword evidence ("resume shows") must not flag.
  const d = buildCauseDossier({ ...baseInput, linkedinAgent: null })
  const j = judgeDiagnosis({ diagnosis: attempt2, dossier: d, playbookReference: [{ id: 'SIT-01' }, { id: 'SIT-05' }, { id: 'SIT-07' }, { id: 'SIT-09' }] })
  assert.ok(!j.flags.some((f) => /LinkedIn data does not exist/.test(f)), JSON.stringify(j.flags))
  assert.ok(!j.flags.some((f) => /Resume .* does not exist/.test(f)), JSON.stringify(j.flags))
  console.log('   remaining attempt2 flags:', JSON.stringify(j.flags))
})

t('real LinkedIn lane result reaches dossier (score 72, no not_provided gap)', () => {
  const d = buildCauseDossier({ ...baseInput, linkedinAgent: { dataAvailable: true, score: 72, headline: 'Senior Full Stack Developer', issues: [], discrepancies: [] } })
  assert.equal(d.linkedin.dataAvailable, true)
  assert.equal(d.linkedin.score, 72)
  assert.ok(!d.dataGaps.some((g) => /LinkedIn/.test(g)))
})

t('LinkedIn claim outside unknowns still flags when absent', () => {
  const d = buildCauseDossier({ ...baseInput, linkedinAgent: null })
  const bad = JSON.parse(JSON.stringify(attempt2))
  bad.bottleneck.summary += ' Your LinkedIn headline is weak and visibility is low.'
  const j = judgeDiagnosis({ diagnosis: bad, dossier: d, playbookReference: [] })
  assert.ok(j.flags.some((f) => /LinkedIn data does not exist/.test(f)), JSON.stringify(j.flags))
})

t('invented resume agent score still flags; keyword citation does not', () => {
  const d = buildCauseDossier({ ...baseInput, linkedinAgent: null })
  const bad = JSON.parse(JSON.stringify(attempt2))
  bad.primaryCause.mechanism += ' Your resume score is 42.'
  const j = judgeDiagnosis({ diagnosis: bad, dossier: d, playbookReference: [] })
  assert.ok(j.flags.some((f) => /Resume agent score does not exist/.test(f)), JSON.stringify(j.flags))
})

t('fallback stage: 300/15 (5%) + 3 finals = screening, not final', () => {
  const d = buildCauseDossier({ ...baseInput, linkedinAgent: null })
  const fb = buildFallbackDiagnosis(d)
  assert.equal(fb.bottleneck.stage, 'screening', fb.bottleneck.title)
  assert.ok(/5%/.test(fb.bottleneck.summary), fb.bottleneck.summary)
  assert.ok(/Kafka/.test(fb.bottleneck.summary), fb.bottleneck.summary)
  assert.ok(/labelled fallback/.test(fb.bottleneck.summary))
  assert.equal(fb.isFallback, true)
})

t('fallback stage: healthy rate + finals = final (unchanged)', () => {
  const fb = buildFallbackDiagnosis({ targetRole: 'Data Analyst', answers: {},
    funnel: { applications90d: 100, recruiterScreens90d: 20, technicalRounds90d: 10, finalRounds90d: 4, offers90d: 0, rates: { appToScreenPct: 20 } },
    resume: { keywordAlignment: { missingFromResume: [] } } })
  assert.equal(fb.bottleneck.stage, 'final', fb.bottleneck.title)
})

t('apply fallback sets needsAdminReview + admin flag', () => {
  const d = buildCauseDossier({ ...baseInput, linkedinAgent: null })
  const report = { primary_bottleneck: { title: 'old' }, adminFlags: [] }
  applyDynamicDiagnosisToReport(report, { status: 'JUDGE_REJECTED', judge: { flags: ['x'] },
    fallbackDiagnosis: buildFallbackDiagnosis(d), candidateComment: null, evidenceScore: null })
  assert.equal(report.needsAdminReview, true)
  assert.ok(report.adminFlags.some((f) => f.kind === 'dynamic_diagnosis_fallback'))
  assert.equal(report.primary_bottleneck.stage, 'screening')
  assert.equal(report.detectedPhase, 'Phase 2')
})

await ta('stub replay verify7: attempt1 flags, attempt2 now passes (2 calls)', async () => {
  const replies = [resp(5), resp(8)]
  const seenFeedback = []
  let i = 0
  const result = await runDynamicDiagnosisDirect(
    { ...baseInput, userId: 'laneC-replay', linkedinAgent: { dataAvailable: true, score: 72, headline: 'Senior Full Stack Developer', issues: [], discrepancies: [] },
      matchedSituations: [{ id: 'SIT-01', trigger: 'x' }, { id: 'SIT-05', trigger: 'x' }, { id: 'SIT-07', trigger: 'x' }, { id: 'SIT-09', trigger: 'x' }] },
    { generateFn: async ({ messages }) => {
        seenFeedback.push(messages[1].content)
        return { text: replies[Math.min(i++, replies.length - 1)], actualModel: 'stub', provider: 'stub' }
      } })
  console.log('   replay status:', result.status, 'llmCalls:', result.llmCalls,
    'attempt flags:', JSON.stringify(result.attempts.map((a) => a.judge.flags)))
  assert.equal(result.status, 'SUCCESS')
  assert.equal(result.llmCalls, 2)
  assert.ok(/REJECTED BY THE QUALITY JUDGE/.test(seenFeedback[1]))
})

await ta('stub replay: rotating flags get a 3rd attempt, cumulative feedback', async () => {
  const withClaim = JSON.parse(resp(8))
  withClaim.bottleneck.summary += ' Your LinkedIn headline is weak and visibility is low.'
  const replies = [resp(5), JSON.stringify(withClaim), resp(8)]
  const seenFeedback = []
  let i = 0
  const result = await runDynamicDiagnosisDirect(
    { ...baseInput, userId: 'laneC-rotating', linkedinAgent: null,
      matchedSituations: [{ id: 'SIT-01', trigger: 'x' }, { id: 'SIT-05', trigger: 'x' }, { id: 'SIT-07', trigger: 'x' }, { id: 'SIT-09', trigger: 'x' }] },
    { generateFn: async ({ messages }) => {
        seenFeedback.push(messages[1].content)
        return { text: replies[Math.min(i++, replies.length - 1)], actualModel: 'stub', provider: 'stub' }
      } })
  console.log('   rotating status:', result.status, 'llmCalls:', result.llmCalls,
    'attempt flags:', JSON.stringify(result.attempts.map((a) => a.judge.flags)))
  assert.equal(result.status, 'SUCCESS')
  assert.equal(result.llmCalls, 3)
  // cumulative: attempt-3 prompt carries attempt-1 AND attempt-2 flags
  assert.ok(/Numbers not present/.test(seenFeedback[2]) && /LinkedIn data does not exist/.test(seenFeedback[2]))
})

await ta('stub replay: identical repeat flags stop at 2 (no wasted call)', async () => {
  let calls = 0
  const result = await runDynamicDiagnosisDirect(
    { ...baseInput, userId: 'laneC-stuck', linkedinAgent: null, matchedSituations: [{ id: 'SIT-01', trigger: 'x' }, { id: 'SIT-05', trigger: 'x' }, { id: 'SIT-07', trigger: 'x' }, { id: 'SIT-09', trigger: 'x' }] },
    { generateFn: async () => { calls += 1; return { text: resp(5), actualModel: 'stub', provider: 'stub' } } })
  console.log('   stuck status:', result.status, 'calls:', calls)
  assert.equal(calls, 2)
  assert.equal(result.status, 'JUDGE_REJECTED')
  assert.equal(result.fallbackDiagnosis.bottleneck.stage, 'screening')
})

console.log(`\nLANE C DIAGNOSIS: ${pass} checks passed (stub replay, 0 paid)`)
