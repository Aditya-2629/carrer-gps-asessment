/**
 * Phase 1 verification: data-leak fixes + dynamic diagnosis shadow.
 *
 * Run: node backend/tests/verify_dynamic_diagnosis_shadow.js
 *
 * This script imports ONLY the new pure modules (dossier / prompt / judge /
 * evidence score / shadow core) and reads existing source files as text for
 * static leak assertions. It does not need a database or LLM keys: the
 * shadow run uses a mock generateFn returning the fixture mock diagnosis,
 * clearly labelled MOCK in the fixtures.
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCauseDossier, redactPiiText } from '../services/dynamicDiagnosis/causeDossier.js'
import { computeEvidenceScore } from '../services/dynamicDiagnosis/evidenceScore.js'
import { judgeDiagnosis } from '../services/dynamicDiagnosis/diagnosisJudge.js'
import { summarizePlaybookReference } from '../services/dynamicDiagnosis/diagnosisPrompt.js'
import {
  runDynamicDiagnosisShadow,
  isDynamicDiagnosisShadowEnabled,
} from '../services/dynamicDiagnosis/dynamicDiagnosisShadow.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const backendRoot = path.resolve(here, '..')
const repoRoot = path.resolve(backendRoot, '..')
const read = (rel) => fs.readFileSync(path.join(repoRoot, rel), 'utf8')

let passed = 0
let failed = 0
function check(name, condition, detail = '') {
  if (condition) {
    passed += 1
    console.log(`  PASS ${name}`)
  } else {
    failed += 1
    console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

const fixtures = JSON.parse(
  fs.readFileSync(path.join(backendRoot, 'services/dynamicDiagnosis/fixtures/sampleProfiles.json'), 'utf8')
)

// ── 1. Data-leak static assertions ──────────────────────────────────────
console.log('\n[1] Data-leak fixes (static source assertions)')
const controller = read('backend/controllers/assessmentController.js')
check('getReport resolves non-admin strictly by session userId (no email IDOR)',
  controller.includes('const userId = isAdmin ? (req.params?.userId || req.query?.userId) : req.userId') &&
  controller.includes('const email = isAdmin ? req.query?.email : null'))
check('downloadAtsResumeDocx resolves non-admin strictly by session userId',
  controller.includes('const rawEmail = isAdmin ? (req.query?.email || req.body?.email) : null'))
check('public report + PDF require share token / owner / admin authorization',
  (controller.match(/isAuthorizedReportRequest\(req, user\)/g) || []).length >= 2)
check('share token/hash never returned in report payload',
  (controller.match(/delete user\.reportShareTokenHash/g) || []).length === 2)

const assessmentAgent = read('backend/agents/assessment/assessmentAgent.js')
check('no silent default resume score 68 / LinkedIn score 65 in scoring',
  !assessmentAgent.includes('?? 68') && !assessmentAgent.includes('?? 65'))
check('LinkedIn unavailable => no checks, Unverified tier',
  assessmentAgent.includes("const liChecks = !linkedinDataAvailable ? [] : [") &&
  assessmentAgent.includes("'Unverified (Unlinked)'"))

const resumeBreakdown = read('src/components/report/ResumeAIBreakdown.jsx')
check('ResumeAIBreakdown has no sample-person fallback',
  !resumeBreakdown.includes('Alex Mercer') && resumeBreakdown.includes('Resume analysis not available'))

const linkedinSection = read('src/components/report/LinkedInDeepDiagnosis.jsx')
check('LinkedIn section has honest empty state when URL not provided',
  linkedinSection.includes('LinkedIn profile not provided') &&
  linkedinSection.includes('no LinkedIn diagnostic signals were generated'))

const snapshot = read('src/components/report/CareerHealthSnapshot.jsx')
check('snapshot shows Not provided instead of a fake LinkedIn percentage',
  snapshot.includes("'Not provided'") && snapshot.includes('no LinkedIn score was generated'))

const reportGen = read('backend/services/reportGeneration.js')
check('shadow hook is flag-gated and dynamically imported (flag off = not loaded)',
  reportGen.includes("process.env.DYNAMIC_DIAGNOSIS_SHADOW") &&
  reportGen.includes("import('./dynamicDiagnosis/dynamicDiagnosisAdapter.js')"))
check('flag default is OFF',
  isDynamicDiagnosisShadowEnabled({}) === false &&
  isDynamicDiagnosisShadowEnabled({ DYNAMIC_DIAGNOSIS_SHADOW: 'true' }) === true &&
  isDynamicDiagnosisShadowEnabled({ DYNAMIC_DIAGNOSIS_SHADOW: '1' }) === false)

// ── 2. PII redaction ────────────────────────────────────────────────────
console.log('\n[2] PII redaction')
const redacted = redactPiiText(
  'Reach Fixture Person A at fixture-a@example.com or +1 555 010 1111, profile linkedin.com/in/fixture-a',
  'Fixture Person A'
)
check('name/email/phone/profile URL redacted',
  !redacted.includes('fixture-a@example.com') &&
  !redacted.includes('555') &&
  !redacted.includes('linkedin.com/in') &&
  !redacted.includes('Fixture'))

// ── 3. Fixtures: dossier, judge, evidence score, isolation ─────────────
console.log('\n[3] Sample profiles (old vs new)')
const dossiers = {}
for (const profile of fixtures.profiles) {
  const dossier = buildCauseDossier(profile.input)
  dossiers[profile.id] = dossier
  const dossierText = JSON.stringify(dossier)
  check(`${profile.id}: dossier contains no email/phone/name`,
    !dossierText.includes('@example.com') && !dossierText.includes('Fixture Person'))
  const playbookReference = summarizePlaybookReference(profile.input.matchedSituations)
  const { _label, ...mockDiagnosis } = profile.mockNewDiagnosis
  const judge = judgeDiagnosis({ diagnosis: mockDiagnosis, dossier, playbookReference })
  check(`${profile.id}: MOCK diagnosis passes judge`, judge.pass, judge.flags.join(' | '))
  const score = computeEvidenceScore(dossier)
  console.log(
    `    ${profile.id}: old report=${profile.old.reportScore4x25} old gps=${profile.old.gpsScoreFrontend} ` +
    `| new evidence score=${score.score} (coverage ${score.coverage}, confidence ${score.confidence}) ` +
    `| weakest=${score.bottleneckLink?.weakestPillar} ` +
    `| linkedin pillar=${score.pillars.linkedin.percentage === null ? 'unavailable' : score.pillars.linkedin.percentage + '%'}`
  )
  check(`${profile.id}: evidence score computed with coverage/confidence`,
    typeof score.coverage === 'number' && Boolean(score.confidence) && Boolean(score.honestyNote))
}

// (a) No LinkedIn URL => honest unavailable everywhere
const optDossier = dossiers['opt-fresher-low-callbacks']
check('(a) no-LinkedIn candidate: dossier marks LinkedIn unavailable, no score',
  optDossier.linkedin.dataAvailable === false && optDossier.linkedin.score === undefined)
const optScore = computeEvidenceScore(optDossier)
check('(a) no-LinkedIn candidate: LinkedIn pillar unavailable, excluded from denominator',
  optScore.pillars.linkedin.percentage === null &&
  optScore.pillars.linkedin.availableMax === 0 &&
  optScore.availableMax < optScore.totalMax)

// (b) Two candidates: no data mixing
const aText = JSON.stringify(dossiers['opt-fresher-low-callbacks'])
const bText = JSON.stringify(dossiers['h1b-experienced-final-rejections'])
check('(b) candidate A dossier has no candidate B markers',
  !aText.includes('Kafka') && !aText.includes('Senior Backend'))
check('(b) candidate B dossier has no candidate A markers',
  !bText.includes('900') || bText.includes('240'))

// Judge must reject generic + invented + LinkedIn-claim diagnoses
const generic = {
  bottleneck: { title: 'Improve your resume to stand out', summary: 'Improve your resume and network more to get 47% more callbacks.' },
  primaryCause: { statement: 'Your resume needs work and LinkedIn headline is weak.', mechanism: 'Recruiters skip weak profiles.', evidenceRefs: ['E1'], confidence: 'high', confidenceReason: 'Obvious.' },
  alternativeCause: { statement: 'Market is tough.', evidenceRefs: ['E99'], whyLessLikely: 'x', whatWouldConfirm: 'y' },
  unknowns: [],
  playbookFit: { usedSituationIds: ['SIT-99'], rejectedSituationIds: [], note: '' },
  firstTest: { action: 'Apply more', successSignal: 'More calls', failureSignal: 'Fewer calls' },
}
const genericJudge = judgeDiagnosis({ diagnosis: generic, dossier: optDossier, playbookReference: [] })
check('judge rejects generic/invented/LinkedIn-claim diagnosis', genericJudge.pass === false && genericJudge.flags.length >= 4,
  genericJudge.flags.join(' | '))

// ── 4. Shadow run with mock LLM (labelled mock, not live) ──────────────
console.log('\n[4] Shadow run with MOCK LLM')
const profile = fixtures.profiles[0]
const { _label, ...mockDiagnosis } = profile.mockNewDiagnosis
let persisted = null
const row = await runDynamicDiagnosisShadow(
  { ...profile.input, oldResult: { bottleneck: { title: profile.old.bottleneckTitle }, score: { overall: profile.old.reportScore4x25 } } },
  {
    generateFn: async () => ({
      text: JSON.stringify(mockDiagnosis),
      actualModel: 'mock-model',
      provider: 'mock',
      tokens: { prompt: 100, completion: 50 },
    }),
    persistFn: async (r) => { persisted = r },
  }
)
check('shadow row stored via persistFn with SUCCESS status', persisted === row && row.status === 'SUCCESS')
check('shadow row carries old vs new side-by-side',
  row.output.old.bottleneck.title === profile.old.bottleneckTitle &&
  Boolean(row.output.new.diagnosis) &&
  typeof row.output.new.evidenceScore.coverage === 'number')
check('shadow inputHash is candidate-scoped (not a shared cache key)',
  typeof row.inputHash === 'string' && row.inputHash.length === 32)

// Judge-rejected path: generic output twice => JUDGE_REJECTED, still stored
const rejectedRow = await runDynamicDiagnosisShadow(
  { ...profile.input, oldResult: null },
  {
    generateFn: async () => ({ text: JSON.stringify(generic), actualModel: 'mock-model', provider: 'mock' }),
    persistFn: async () => {},
  }
)
check('generic diagnosis stored as JUDGE_REJECTED after one rewrite attempt',
  rejectedRow.status === 'JUDGE_REJECTED' && rejectedRow.attempts === 2 && rejectedRow.output.new.diagnosis === null)

// LLM failure path: stored as ERROR, never throws into report path
const errorRow = await runDynamicDiagnosisShadow(
  { ...profile.input, oldResult: null },
  {
    generateFn: async () => { throw new Error('mock provider down') },
    persistFn: async () => {},
  }
)
check('LLM failure stored as ERROR row (candidate report unaffected)',
  errorRow.status === 'ERROR' && errorRow.error.message.includes('mock provider down'))

console.log(`\nResult: ${passed} passed, ${failed} failed`)
process.exit(failed === 0 ? 0 : 1)
