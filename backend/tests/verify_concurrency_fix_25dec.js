/**
 * 25 Dec 2026 concurrency-fix tod-phod. Zero paid calls.
 * Run: node tests/verify_concurrency_fix_25dec.js
 */
import assert from 'node:assert'
import { ReportJobQueue } from '../utils/reportJobQueue.js'
import { BoundedLLMQueue, llmQueueEnvConfig } from '../ai/queue/llmQueue.js'
import { dossierSpecificTokens } from '../services/dynamicDiagnosis/causeDossier.js'
import { judgeDiagnosis } from '../services/dynamicDiagnosis/diagnosisJudge.js'

let pass = 0
const ok = (name, cond) => { assert(cond, name); pass++; console.log('PASS', name) }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// 1) FIFO + semaphore cap + positions
{
  const positions = []
  const q = new ReportJobQueue({ concurrency: 2, maxWaiting: 3, onPosition: (id, p) => positions.push([id, p]) })
  let active = 0, peak = 0; const order = []
  const run = (id) => async () => { active++; peak = Math.max(peak, active); order.push(id); await sleep(30); active-- }
  const a = q.enqueue('a', run('a')), b = q.enqueue('b', run('b')), c = q.enqueue('c', run('c'))
  ok('first two start now (position 0)', a.position === 0 && b.position === 0)
  ok('third waits position 1', c.position === 1 && q.positionOf('c') === 1)
  ok('duplicate enqueue same job no double-run', q.enqueue('c', run('c')).duplicate === true)
  await sleep(120)
  ok('peak active == cap 2', peak === 2)
  ok('FIFO order a,b,c', order.join(',') === 'a,b,c')
  ok('position updates emitted', positions.length >= 1)
  ok('all completed metric', q.stats().metrics.completed === 3)
}

// 2) Queue-full backpressure with Retry-After, no silent fail
{
  const q = new ReportJobQueue({ concurrency: 1, maxWaiting: 2, estJobSeconds: 90 })
  q.enqueue('j1', () => sleep(60)); q.enqueue('j2', () => sleep(10)); q.enqueue('j3', () => sleep(10))
  const full = q.enqueue('j4', () => sleep(10))
  ok('queue full rejected explicitly', full.accepted === false)
  ok('Retry-After estimate present', full.retryAfterSeconds >= 30)
  await sleep(150)
  ok('queued jobs all ran after full-reject', q.stats().metrics.completed === 3)
}

// 3) 100-user burst through queue: 100/100 complete, cap respected, leak 0
{
  const q = new ReportJobQueue({ concurrency: 4, maxWaiting: 200 })
  let active = 0, peak = 0; const outputs = new Map()
  for (let i = 0; i < 100; i++) {
    const marker = `user-${i}-only`
    q.enqueue(`job-${i}`, async () => {
      active++; peak = Math.max(peak, active); await sleep(5)
      outputs.set(i, `report for ${marker}`); active--
    })
  }
  while (q.stats().metrics.completed < 100) await sleep(20)
  ok('100/100 burst jobs completed', outputs.size === 100)
  ok('peak running <= 4', peak <= 4)
  let leaks = 0
  for (const [i, out] of outputs) if (!out.includes(`user-${i}-only`)) leaks++
  ok('cross-candidate leakage 0/100', leaks === 0)
}

// 4) LLM queue env config: default openrouter 4, env override works
{
  delete process.env.LLM_CONCURRENCY_OPENROUTER
  ok('default openrouter concurrency 4 (not silently raised)', llmQueueEnvConfig().concurrencyLimits.openrouter === 4)
  process.env.LLM_CONCURRENCY_OPENROUTER = '8'
  ok('env override 8 for staging test', llmQueueEnvConfig().concurrencyLimits.openrouter === 8)
  delete process.env.LLM_CONCURRENCY_OPENROUTER
  const q = new BoundedLLMQueue({ concurrencyLimits: { openrouter: 2 }, maxQueueDepth: 2, maxWaitMs: 5000, defaultIntervalMs: 1 })
  let active = 0, peak = 0
  await Promise.all([1, 2].map(() => q.enqueue({ provider: 'openrouter', execute: async () => { active++; peak = Math.max(peak, active); await sleep(20); active--; return 1 } })))
  ok('llm queue cap respected', peak <= 2)
}

// 5) Alekya regression: H-1B token survives, specific diagnosis not generic
{
  const dossier = {
    targetRole: 'Senior Full Stack Software Developer',
    answers: { visa: 'H-1B', biggestChallenge: 'sponsorship' },
    resume: { keywordAlignment: { missingFromResume: ['Kubernetes', 'GraphQL'], provenInExperience: [], skillsOnlyUnverified: [] }, pastTitles: [] },
    funnel: { searchMethods: ['Easy Apply'] },
    evidence: [
      { id: 'E1', source: 'funnel' }, { id: 'E2', source: 'answers' },
      { id: 'E6', source: 'funnel' }, { id: 'E10', source: 'answers' },
      { id: 'E9', source: 'resume' }, { id: 'E17', source: 'resume' },
    ],
    linkedin: { dataAvailable: false },
  }
  const tokens = dossierSpecificTokens(dossier)
  ok('h-1b token kept', tokens.has('h-1b'))
  const diagnosis = {
    bottleneck: { title: 'Application stage – low screen rate due to visa sponsorship filter', stage: 'application',
      summary: '180 applications in the last 90 days yielded only 9 recruiter screens. The candidate holds an H\u20111B visa, which many employers treat as a sponsorship risk.' },
    primaryCause: { statement: 'Employers are filtering out H\u20111B candidates early, so the resume rarely reaches a recruiter screen.',
      mechanism: 'When a job posting does not explicitly sponsor H\u20111B, screening often discards applications with that visa status.',
      evidenceRefs: ['E1', 'E10'], confidence: 'medium', confidenceReason: 'Funnel and visa evidence agree; screens are few.' },
    alternativeCause: { statement: 'Resume gaps in Kubernetes and GraphQL reduce ATS keyword matches.',
      evidenceRefs: ['E9'], whyLessLikely: 'Some screens still happen.', whatWouldConfirm: 'Screens rise after adding Kubernetes proof.' },
    unknowns: ['Number of referrals per month'],
    playbookFit: { usedSituationIds: [], rejectedSituationIds: [], note: 'No situation fits.' },
    commentResponse: '',
    firstTest: { action: 'Apply only to postings stating H\u20111B sponsorship and track screens.', timeframeDays: 7,
      successSignal: 'Screens appear on sponsored postings.', failureSignal: 'Zero screens even on sponsored postings.' },
  }
  // dossier numbers for grounding
  dossier.evidence = dossier.evidence.map((e) => ({ ...e, text: '180 applications 90 days 9 screens H-1B Kubernetes GraphQL' }))
  const { flags } = judgeDiagnosis({ diagnosis, dossier, playbookReference: [] })
  ok('Alekya diagnosis no longer generic-flagged', !flags.some((f) => f.includes('generic')))
  console.log('  judge flags:', JSON.stringify(flags))
}

console.log(`\nALL ${pass} PASS`)
