/**
 * Critic fix-round verification (pure modules only, no DB / LLM keys).
 *
 * Run: node backend/tests/verify_critic_fixes.js
 *
 * Covers judge bypasses (H4), playbook redaction (H5), dossier redaction
 * gaps (H6), shadow dedupe/cap (H7), evidence-score defaults (M1/M3),
 * reportMetrics null pillars + renormalization (H1/H2), and strict
 * two-candidate isolation (M4). Auth + computeCareerGpsScore unit tests
 * live in verify_auth_and_gps_unit.js.
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCauseDossier, redactPiiText } from '../services/dynamicDiagnosis/causeDossier.js'
import { computeEvidenceScore } from '../services/dynamicDiagnosis/evidenceScore.js'
import { judgeDiagnosis } from '../services/dynamicDiagnosis/diagnosisJudge.js'
import { summarizePlaybookReference } from '../services/dynamicDiagnosis/diagnosisPrompt.js'
import { runDynamicDiagnosisShadow } from '../services/dynamicDiagnosis/dynamicDiagnosisShadow.js'
import { resolveFourPillars, getCareerHealthAxes } from '../../src/lib/reportMetrics.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const fixtures = JSON.parse(
  fs.readFileSync(path.join(here, '../services/dynamicDiagnosis/fixtures/sampleProfiles.json'), 'utf8')
)
const profiles = fixtures.profiles || fixtures

let passed = 0
let failed = 0
function check(name, condition, detail = '') {
  if (condition) { passed += 1; console.log(`  PASS ${name}`) }
  else { failed += 1; console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`) }
}

const opt = profiles.find((p) => p.id?.includes('opt')) || profiles[0]
const dossier = buildCauseDossier(opt.input)
const mockDiagnosis = opt.mockNewDiagnosis
const playbookReference = summarizePlaybookReference(opt.input.matchedSituations || [])

// ── H4 judge bypasses ────────────────────────────────────────────────────
{
  const sneaky = structuredClone(mockDiagnosis)
  sneaky.unknowns = ['LinkedIn headline is weak and profile score is low.']
  const v = judgeDiagnosis({ diagnosis: sneaky, dossier, playbookReference })
  check('H4 LinkedIn claim hidden in unknowns rejected', !v.pass, v.flags.join(' | '))
}
{
  const sneaky = structuredClone(mockDiagnosis)
  sneaky.firstTest = { ...(sneaky.firstTest || {}), successSignal: '90% chance of an offer in 30 days.' }
  const v = judgeDiagnosis({ diagnosis: sneaky, dossier, playbookReference })
  check('H4 prediction hidden in firstTest rejected', !v.pass, v.flags.join(' | '))
}
{
  const dup = structuredClone(mockDiagnosis)
  const firstRef = dup.primaryCause.evidenceRefs[0]
  dup.primaryCause.evidenceRefs = [firstRef, firstRef]
  const v = judgeDiagnosis({ diagnosis: dup, dossier, playbookReference })
  check('H4 duplicate evidence refs rejected', !v.pass, v.flags.join(' | '))
}
{
  const honest = structuredClone(mockDiagnosis)
  honest.unknowns = [...(honest.unknowns || []), 'LinkedIn not provided, so profile quality is unknown.']
  const v = judgeDiagnosis({ diagnosis: honest, dossier, playbookReference })
  check('H4 honest "LinkedIn not provided" allowed', v.pass, v.flags.join(' | '))
}

// ── H5 playbook reference: id+trigger only, redacted ────────────────────
{
  const summary = summarizePlaybookReference([
    {
      id: 'S1',
      trigger: 'Candidate Priya Sharma applied via linkedin.com/in/priya with Docker/AWS defaults',
      rootCause: 'Priya Sharma got 12 calls from 1800 applications at Acme Corp',
      actionableFix: 'Email priya@example.com',
      phase: 1,
    },
  ], 4, 'Priya Sharma')
  const text = JSON.stringify(summary)
  check('H5 playbook summary has no rootCause/fix text', !text.includes('1800') && !text.includes('Acme') && !text.includes('priya@example.com'))
  check('H5 playbook trigger redacted', !text.includes('Priya') && !text.includes('linkedin.com'))
  check('H5 playbook summary keeps id+phase', summary[0]?.id === 'S1' && summary[0]?.phase === 1)
}

// ── H6 dossier redaction gaps ────────────────────────────────────────────
{
  const d = buildCauseDossier({
    candidateName: '',
    answers: { name: '', targetRole: 'Data Analyst' },
    resumeJson: { candidate_name: 'Jo Lee' },
    resumeAgent: {
      dashboard: { score: 60 },
      candidateSnapshot: { coreSkills: ['SQL', 'github.com/jolee/secret-repo'] },
      issues: [{ title: 'Weak bullets', detail: 'Jo Lee worked at linkedin.com/company/acme and github.com/jolee' }],
    },
    linkedinAgent: { dataAvailable: false, reason: 'not_provided' },
  })
  const text = JSON.stringify(d)
  check('H6 resumeJson.candidate_name redacted', !text.includes('Jo Lee'))
  check('H6 github/linkedin-company URLs redacted', !text.includes('github.com') && !text.includes('linkedin.com/company'))
  check('H6 stringList fields redacted', !text.includes('secret-repo'))
  check('H6 short name parts redacted', !/\bJo\b/.test(redactPiiText('Jo applied widely', 'Jo Lee')))
}

// ── M1/M3 evidence score ─────────────────────────────────────────────────
{
  const d = structuredClone(dossier)
  d.funnel = { ...d.funnel, targetedMatchPct: 'banana', searchMethods: ['Carrier pigeon'], referralsPerMonth: 'sometimes-ish' }
  const score = computeEvidenceScore(d)
  const pipeline = score.pillars.pipeline.checks
  check('M1 unrecognized targeting unavailable', pipeline.find((c) => c.id === 'pipeline_targeting')?.status === 'unavailable')
  check('M1 unrecognized channel unavailable', pipeline.find((c) => c.id === 'pipeline_channels')?.status === 'unavailable')
  check('M1 unrecognized referrals unavailable', pipeline.find((c) => c.id === 'pipeline_referrals')?.status === 'unavailable')
}
{
  const inferred = structuredClone(dossier)
  inferred.linkedin = { dataAvailable: true, inferredFromResume: true, score: 80, discrepancies: [] }
  const score = computeEvidenceScore(inferred)
  check('M3 inferred LinkedIn pillar unavailable', score.pillars.linkedin.percentage === null)
}

// ── H7 shadow dedupe + daily cap (no LLM spend) ─────────────────────────
{
  let llmCalls = 0
  const generateFn = async () => { llmCalls += 1; return { text: JSON.stringify(mockDiagnosis) } }
  const deduped = await runDynamicDiagnosisShadow(
    { ...opt.input, userId: 'user-1' },
    { generateFn, persistFn: async () => {}, findRecentRunFn: async () => ({ _id: 'run-1' }) }
  )
  check('H7 dedupe skips LLM', deduped.status === 'DEDUPED' && llmCalls === 0)

  const capped = await runDynamicDiagnosisShadow(
    { ...opt.input, userId: 'user-1' },
    { generateFn, persistFn: async () => {}, countTodayFn: async () => 50, dailyCap: 50 }
  )
  check('H7 daily cap skips LLM', capped.status === 'SKIPPED_DAILY_CAP' && llmCalls === 0)
}

// ── H1/H2 reportMetrics ──────────────────────────────────────────────────
{
  const pillars = resolveFourPillars({
    score_breakdown: {
      resume: { score: 25, percentage: 100, dataAvailable: true },
      linkedin: { score: null, percentage: null, dataAvailable: false },
      outbound: { score: 25, percentage: 100, dataAvailable: true },
      interview: { score: 25, percentage: 100, dataAvailable: true },
    },
    linkedin_agent: { dataAvailable: false },
  })
  check('H1 missing LinkedIn pillar is null, not 17', pillars.linkedin25 === null)
  check('H2 perfect available pillars renormalize to 100, not 75', pillars.overallScore === 100)
  check('H2 partial score labelled with coverage', pillars.isPartialScore === true && pillars.scoreCoverage === 0.75)

  const empty = resolveFourPillars({})
  check('H1 empty report has no invented pillars/score',
    empty.resume25 === null && empty.linkedin25 === null && empty.overallScore === null)

  const axes = getCareerHealthAxes({ linkedin_agent: { dataAvailable: false } })
  check('H1 radar positioning null without LinkedIn',
    axes.axes.find((a) => a.key === 'positioning')?.current === null)
}

// ── M4 strict two-candidate isolation ────────────────────────────────────
{
  const [a, b] = profiles
  const dossierA = buildCauseDossier(a.input)
  const dossierB = buildCauseDossier(b.input)
  const textA = JSON.stringify(dossierA)
  const textB = JSON.stringify(dossierB)
  const emailA = a.input.answers?.email || a.input.candidateEmail || ''
  const emailB = b.input.answers?.email || b.input.candidateEmail || ''
  check('M4 candidate A email absent from both dossiers', !emailA || (!textA.includes(emailA) && !textB.includes(emailA)))
  check('M4 candidate B email absent from both dossiers', !emailB || (!textA.includes(emailB) && !textB.includes(emailB)))
  check('M4 dossiers differ in evidence', textA !== textB)
  const crossJudge = judgeDiagnosis({
    diagnosis: a.mockNewDiagnosis,
    dossier: dossierB,
    playbookReference: [],
  })
  check('M4 diagnosis for A fails judge against B dossier (swap test)', !crossJudge.pass, crossJudge.flags.join(' | '))
}

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
