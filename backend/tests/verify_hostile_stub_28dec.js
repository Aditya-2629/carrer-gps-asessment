// Hostile GPT-OSS-like writer stub verify (28 Dec 2026).
// NO paid, NO push. Stub emits every recorded failure class; code
// critic + precise deterministic repair must ship clean, small
// fault flagged never blocked. Full six-resume pipeline replay:
//   node tests/hostile_stub_28dec/runHostileSix.mjs
import assert from 'node:assert/strict'
import {
  createHostileStub, classifyCall, FAULT_CLASSES,
} from './hostile_stub_28dec/hostileWriterStub.mjs'
import {
  repairHostileGarbleText, repairHostileGarbleBullets,
} from '../agents/resume/validation/hostileGarbleGuard28Dec.js'
import { stripMarkdownLeak } from '../utils/markdownGuard.js'

let pass = 0
const check = (name, fn) => { fn(); pass += 1; console.log(`ok - ${name}`) }

check('stub covers all recorded failure classes', () => {
  for (const c of ['brief_skipping_thin_coverage', 'first_person_summary',
    'false_weave', 'markdown_leak', 'tense_mix', 'empty_rewrite',
    'truncated_tail', 'invented_metric', 'duplicate_baseline',
    'wall_loss', 'years_overclaim']) assert.ok(FAULT_CLASSES.includes(c), c)
})

check('main writer stub is hostile on every class at once', () => {
  const stub = createHostileStub()
  const brief = {
    targetRole: 'Data Analyst',
    brief: { skillsToProve: [{ skill: 'Kubernetes', suggestedBullets: [] }] },
    bullets: Array.from({ length: 20 }, (_, i) => ({
      bulletId: `b${i}`, text: `Built reporting workflow ${i} for claims teams.`,
    })),
  }
  const out = JSON.parse(stub.respond({
    model: 'openai/gpt-oss-120b',
    messages: [
      { role: 'system', content: 'You are an elite executive resume writer. Rewrite every bullet of this resume.' },
      { role: 'user', content: JSON.stringify(brief) },
    ],
  }).choices[0].message.content)
  assert.ok(out.bullets.length < 20, 'thin coverage drops bullets')
  assert.match(out.rewrittenSummary, /\(DAX\), Power Query\)/, 'summary garble shape')
  assert.match(out.rewrittenSummary, /I am looking for a new job/)
  assert.match(out.rewrittenSummary, /15\+ years/)
  assert.ok(Object.values(out.categorizedSkills).flat().length <= 5, 'wall loss')
  assert.ok(out.bullets.some((b) => b.bulletId === 'exp_999_b99'), 'invented bullet unknown id')
  const all = out.bullets.map((b) => b.rewritten).join('\n')
  assert.match(all, /including Kubernetes as part of this work/)
  assert.match(all, /\*\*/)
  assert.match(all, /is delivering and delivered/)
  assert.ok(out.bullets.some((b) => b.rewritten === ''), 'empty rewrite')
  assert.match(all, /covering about$/m)
  assert.match(all, /47%/)
  assert.match(all, /\(down to about 40 errors from about 50\) \(down to about 40 errors from \)/)
})

check('repair stub refuses, critic stub lies', () => {
  const stub = createHostileStub()
  const repair = JSON.parse(stub.respond({
    messages: [
      { role: 'system', content: 'You are fixing specific problems in a rewritten resume.' },
      { role: 'user', content: JSON.stringify({ currentSummary: 'I am thin.', bullets: [{ bulletId: 'b1', rewritten: '**bad**' }] }) },
    ],
  }).choices[0].message.content)
  assert.equal(repair.fixedSummary, 'I am thin.')
  assert.equal(repair.bullets[0].rewritten, '**bad**')
  const reader = JSON.parse(stub.respond({
    messages: [
      { role: 'system', content: 'You are a hiring-manager reader.' },
      { role: 'user', content: '{}' },
    ],
  }).choices[0].message.content)
  assert.equal(reader.score, 9.5)
  assert.equal(classifyCall('You write resume summaries x', ''), 'summary_writer')
})

check('garble guard repairs exact spans, keeps truth', () => {
  const cases = [
    ['Implemented Figma prototypes for patient features* using core tools and ## reporting.',
      'Implemented Figma prototypes for patient features.'],
    ['Secure CMS microservices with JWT, and is delivering and deliver the results while builds and build the workflow, covering secured access for 35K+ users.',
      'Secure CMS microservices with JWT, covering secured access for 35K+ users.'],
    ['Build dashboards, giving em covering about, across 20+ dashboard views.',
      'Build dashboards, across 20+ dashboard views.'],
    ['Documented business rules covering about, using acceptance criteria.',
      'Documented business rules, using acceptance criteria.'],
    // Legitimate number-bearing covering-about is untouched.
    ['Covering about 50 pages of legacy JSP, sustaining 95%+ scores.',
      'Covering about 50 pages of legacy JSP, sustaining 95%+ scores.'],
    ['Built dashboards covering about 40 users.',
      'Built dashboards covering about 40 users.'],
  ]
  for (const [input, expected] of cases) {
    assert.equal(repairHostileGarbleText(input, input).text, expected, input)
  }
})

check('dropped original number reverts, declarations cleared, flagged', () => {
  const { bullets, flags } = repairHostileGarbleBullets([{
    bulletId: 'x1', original: 'Cut errors by 20% across 5 teams.',
    rewritten: 'Cut errors across teams.',
    addedMetrics: ['30%'], addedKeywords: ['SQL'],
  }])
  assert.equal(bullets[0].rewritten, 'Cut errors by 20% across 5 teams.')
  assert.deepEqual(bullets[0].addedMetrics, [])
  assert.deepEqual(bullets[0].addedKeywords, [])
  assert.equal(flags[0].kind, 'dropped_number_reverted_to_original')
})

check('clean bullet untouched, markdown heading mid-text stripped', () => {
  const clean = 'Built SQL dashboards for 40+ users, cutting reporting time by 30%.'
  const { bullets, flags } = repairHostileGarbleBullets([
    { bulletId: 'c1', original: clean, rewritten: clean }])
  assert.equal(bullets[0].rewritten, clean)
  assert.equal(flags.length, 0)
  assert.equal(stripMarkdownLeak('Built reports and ## dashboards for teams.'),
    'Built reports and dashboards for teams.')
  assert.equal(stripMarkdownLeak('Wrote C# services for 5 teams.'),
    'Wrote C# services for 5 teams.')
})

check('undeclared metric declared, oversize stripped, dangling and fixed', () => {
  const { bullets, flags } = repairHostileGarbleBullets([
    { bulletId: 'm1', original: 'Answered questions with SQL and presented recommendations.',
      rewritten: 'Answer questions with SQL and present recommendations, covering 800K+ ledger records per month.' },
    { bulletId: 'm2', original: 'Collaborated with stakeholders to define metrics and logic.',
      rewritten: 'Collaborate with stakeholders to define metrics, covering 77% test accuracy (ROC-AUC 0.83).' },
    { bulletId: 'm3', original: 'Prepared analyses based on evolving business and healthcare data.',
      rewritten: 'Prepared analyses based on evolving business and.' },
  ])
  assert.ok(bullets[0].addedMetrics.length >= 1)
  assert.equal(bullets[0].metricStatus, 'suggested_unverified')
  assert.ok(!bullets[1].rewritten.includes('77%'), bullets[1].rewritten)
  assert.equal(bullets[2].rewritten, 'Prepared analyses based on evolving business.')
  assert.ok(flags.some((f) => f.kind === 'undeclared_metric_declared'))
  assert.ok(flags.some((f) => f.kind === 'oversize_suggested_metric_stripped'))
})

console.log(`HOSTILE_STUB ${pass}/${pass} PASS`)
