// Verify10 Lane B tod-phod (28 Dec 2026, Alekya GPT-OSS verify10).
// Zero paid: stub fixtures only, no LLM / paid API call.
// Run: node backend/tests/verify_verify10_laneB_28dec.js
//
// Faults from the verify10 report:
//  1. wovenTotal shipped 5/6 — critic-fix partial rollback reverted
//     exp_002_b02 for lost_woven_skill:AJAX, but the post-rollback
//     top-up only replanned suggested metrics. AJAX stayed declared
//     on the reverted bullet, never in its shipped text (the second
//     transform pass had skipped it weave_budget_reached), and a
//     declared-not-in-text Frameworks weave masked the shortfall.
//  2. Grammar exp_002_b07: "using Microsoft Copilot to accelerate
//     development and surfaced performance bottlenecks" (infinitive
//     coordination needs base "surface").
//  3. Grammar exp_002_b03: "using JavaScript, and speeding up
//     delivery" (comma strands the result gerund).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { mergePartialRollback }
  from '../agents/resume/synthesis/fullResumeRewrite.js'
import {
  applyWeaveTopUpAfterRollback, recomputeWeaveGate, skillInShippedText,
} from '../agents/resume/bulletEngine/jdWeaveFallback.js'
import {
  repairFinalTenseBullet, repairTenseBullet, neighbourGrammarIssues,
} from '../agents/resume/validation/dictionaryRepair.js'

let pass = 0, fail = 0
function check(name, fn) {
  try { fn(); pass += 1; console.log(`PASS ${name}`) } catch (e) {
    fail += 1; console.log(`FAIL ${name}: ${e.message}`)
  }
}

// ---------- fixture: verify10 woven state at rollback ----------
// 5 anchored weaves in shipped text; Frameworks + AJAX declared on
// their anchor bullets but NOT in the text (count 0 shipped).
const ALIASES = ['proposedRewrite', 'rewrittenText', 'readyToUseRewrite',
  'rewritten', 'rewrite', 'improved']
const bullet = (bulletId, original, rewritten, declared = []) => {
  const b = { bulletId, section: 'experience', original,
    addedKeywords: [...declared], wovenMissingSkills: [...declared],
    addedMetrics: [] }
  for (const f of ALIASES) b[f] = rewritten
  return b
}
const savedBullets = () => [
  bullet('exp_001_b02',
    'Built Spring Boot microservices for HR modernization across enterprise modules.',
    'Built Spring Boot microservices for HR modernization, including JPA in the service layer.',
    ['JPA']),
  bullet('exp_001_b03',
    'Secured CMS APIs with JWT authentication and role-based authorization.',
    'Secured CMS APIs with JWT authentication, including secure development as part of this work.',
    ['Secure development']),
  bullet('exp_002_b02',
    'Connected React to Node.js/Express.js REST APIs and added real-time messaging with WebSockets (Socket.IO), cutting data retrieval latency by 40%.',
    'Cut data retrieval latency by 40% (down to about 1.5 seconds from about 2.5) and lifted provider communication efficiency by 40%, using React, Node.js, REST APIs, Express.js and WebSockets (Socket.IO).',
    ['AJAX']),
  bullet('exp_002_b03',
    'Implemented Figma prototypes as responsive React components with UX designers.',
    'Implemented Figma prototypes as responsive React components with UX designers, using JavaScript and speeding up delivery of new patient-facing features.',
    ['JavaScript']),
  bullet('exp_002_b04',
    'Created scheduling modules with React Hooks, Redux, and Next.js SSR, reducing appointment booking errors by 20%.',
    'Created scheduling, calendar, and patient dashboard modules with React Hooks, Redux, and Next.js SSR, reducing appointment booking errors by 20%.',
    ['Frameworks']),
  bullet('exp_002_b05',
    'Modeled MongoDB collections with Mongoose for patient scheduling data.',
    'Modeled MongoDB collections with Mongoose, including schema design as part of this work.',
    ['Schema design']),
  bullet('exp_002_b07',
    'Integrated Jest and Winston for testing, error tracking, and logging.',
    'Integrated Jest and Winston for testing, error tracking, and logging, enhancing Observability across releases.',
    ['Observability']),
]
// Plan order mirrors verify10: AJAX last, Frameworks ahead of it —
// without lost-first ordering Frameworks would fill the slot.
const weavePlan = { plans: [
  { skill: 'Observability', lane: 'weave_anchor', anchorBulletId: 'exp_002_b07' },
  { skill: 'Secure development', lane: 'weave_anchor', anchorBulletId: 'exp_001_b03' },
  { skill: 'Frameworks', lane: 'weave_anchor', anchorBulletId: 'exp_002_b04' },
  { skill: 'Schema design', lane: 'weave_anchor', anchorBulletId: 'exp_002_b05' },
  { skill: 'JPA', lane: 'weave_anchor', anchorBulletId: 'exp_001_b02' },
  { skill: 'JavaScript', lane: 'weave_anchor', anchorBulletId: 'exp_002_b03' },
  { skill: 'AJAX', lane: 'weave_anchor', anchorBulletId: 'exp_002_b02' },
] }

check('shipped recount: declared-not-in-text AJAX/Frameworks count 0, woven 5/6', () => {
  const gate = recomputeWeaveGate(savedBullets(), weavePlan, null)
  assert.equal(gate.wovenTotal, 5, JSON.stringify(gate.anchoredWoven))
  assert.equal(gate.shortfall, 1)
  assert.ok(gate.remainingAnchoredUnwoven.some((x) => x.skill === 'AJAX'))
})

check('rollback -> weave top-up restores AJAX, woven 5->6 target met', () => {
  const saved = savedBullets()
  // Critic fix guts exp_002_b02 and drops the AJAX declaration.
  const current = saved.map((b) => b.bulletId === 'exp_002_b02'
    ? bullet(b.bulletId, b.original,
        'Connected React to REST APIs with WebSockets.', [])
    : b)
  const merged = mergePartialRollback({
    savedBullets: saved, currentBullets: current,
    savedSummary: 'S', currentSummary: 'S',
    savedWall: { Core: ['AJAX'] }, currentWall: { Core: ['AJAX'] },
    errorsBefore: [], errorsAfter: [],
  })
  assert.deepEqual(merged.reverted.map((r) => r.bulletId), ['exp_002_b02'])
  const lost = merged.reverted.flatMap((r) => r.reasons)
    .filter((r) => r.startsWith('lost_woven_skill:'))
    .map((r) => r.slice('lost_woven_skill:'.length))
  assert.deepEqual(lost, ['AJAX'])
  const topUp = applyWeaveTopUpAfterRollback(
    merged.bullets, weavePlan, { lostSkills: lost })
  assert.equal(topUp.wovenBefore, 5)
  assert.equal(topUp.wovenAfter, 6, JSON.stringify(topUp.weaveGate))
  assert.equal(topUp.toppedUp, true)
  assert.deepEqual(topUp.restoredSkills, ['AJAX'],
    'lost AJAX restored before Frameworks fills the slot')
  const b02 = topUp.bullets.find((b) => b.bulletId === 'exp_002_b02')
  assert.ok(skillInShippedText('AJAX', b02).present,
    'AJAX in every shipped alias')
  assert.ok(b02.addedKeywords.includes('AJAX'))
  assert.ok(b02.wovenMissingSkills.includes('AJAX'))
  assert.equal(b02.keywordStatus, 'suggested_unverified')
  assert.match(topUp.woven[0].disclosure, /prep doc/)
  const b04 = topUp.bullets.find((b) => b.bulletId === 'exp_002_b04')
  assert.ok(!/Frameworks/.test(b04.rewritten),
    'budget spent on AJAX only, Frameworks not stuffed in')
  assert.equal(topUp.weaveGate.status, 'anchored_weave_target_met')
  // Idempotent: a second top-up at target changes nothing.
  const again = applyWeaveTopUpAfterRollback(
    topUp.bullets, weavePlan, { lostSkills: lost })
  assert.equal(again.toppedUp, false)
  assert.equal(again.wovenAfter, 6)
  assert.equal(
    again.bullets.find((b) => b.bulletId === 'exp_002_b02').rewritten,
    b02.rewritten)
})

check('negative: no anchored candidate -> honest shortfall, never force-woven', () => {
  const bullets = savedBullets()
    .filter((b) => b.bulletId !== 'exp_002_b04')
    .map((b) => b.bulletId === 'exp_002_b02'
      ? bullet(b.bulletId,
          'Prepared weekly status reports for clinic managers and stakeholders.',
          'Prepared weekly status reports for clinic managers, cutting review time by 40%.',
          ['AJAX'])
      : b)
  const before = JSON.stringify(bullets.map((b) => b.rewritten))
  const topUp = applyWeaveTopUpAfterRollback(
    bullets, weavePlan, { lostSkills: ['AJAX'] })
  assert.equal(topUp.wovenBefore, 5)
  assert.equal(topUp.wovenAfter, 5)
  assert.equal(topUp.toppedUp, false)
  assert.equal(topUp.weaveGate.shortfall, 1)
  // Lane B six-verify: wording-only naturalization of the machine
  // tacked clause is allowed; no skill is added or removed.
  assert.ok(!topUp.bullets.some((b) => b.rewritten.includes('as part of this work')))
  assert.equal(topUp.bullets.length, bullets.length)
  assert.ok(!topUp.bullets.some((b) => /\bAJAX\b/.test(b.rewritten)))
})

check('wiring: critic rollback block runs weave top-up after metric top-up', () => {
  const src = readFileSync(new URL(
    '../agents/resume/synthesis/fullResumeRewrite.js', import.meta.url), 'utf8')
  const metricAt = src.indexOf('metric top-up after rollback:')
  const weaveAt = src.indexOf('applyWeaveTopUpAfterRollback(')
  assert.ok(metricAt > 0 && weaveAt > metricAt,
    'weave top-up wired after the metric top-up in the rollback block')
  assert.match(src, /lost_woven_skill:/)
})

// ---------- grammar: exp_002_b07 infinitive coordination ----------
const B07 = 'Integrated Jest, React Testing Library, Supertest, and Winston for testing, error tracking, and logging, enhancing Observability and using Microsoft Copilot to accelerate development and surfaced performance bottlenecks.'
check('b07 and surfaced -> and surface (final + deterministic lanes)', () => {
  const r = repairFinalTenseBullet(B07, { current: false })
  assert.ok(r.text.includes('to accelerate development and surface performance bottlenecks'), r.text)
  assert.equal(r.issues.length, 0, JSON.stringify(r.issues))
  assert.ok(repairTenseBullet(B07, { current: false }).text
    .includes('and surface performance bottlenecks'))
  const issues = neighbourGrammarIssues(B07, { current: false })
  assert.equal(issues.length, 1, JSON.stringify(issues))
  assert.equal(issues[0].word, 'surfaced')
  assert.equal(issues[0].replacement, 'surface')
})
check('b07 variants: present3 surfaces / leveraging adjunct -> base', () => {
  assert.ok(repairFinalTenseBullet(
    'Integrated Winston logging, leveraging Copilot to accelerate development and surfaces performance bottlenecks.',
    { current: false }).text.includes('and surface performance bottlenecks'))
  assert.ok(repairFinalTenseBullet(
    'Integrated Winston logging, using Copilot to draft tests and reviewed each suggestion.',
    { current: true }).text.includes('and review each suggestion'))
})

// ---------- grammar: exp_002_b03 participial comma ----------
const B03 = 'Implemented Figma prototypes and wireframes as responsive React components in collaboration with UX designers, using JavaScript, and speeding up delivery of new patient-facing features, across 20+ shared components.'
check('b03 using JavaScript, and speeding -> using JavaScript and speeding', () => {
  const r = repairFinalTenseBullet(B03, { current: false })
  assert.ok(r.text.includes('using JavaScript and speeding up delivery'), r.text)
  assert.ok(r.text.includes('20+ shared components'), 'metric preserved')
  assert.equal(r.issues.length, 0, JSON.stringify(r.issues))
  assert.ok(repairTenseBullet(B03, { current: false }).text
    .includes('using JavaScript and speeding up delivery'))
  const issues = neighbourGrammarIssues(B03, { current: false })
  assert.equal(issues.length, 1, JSON.stringify(issues))
  assert.equal(issues[0].subtype, 'participial_comma_and')
})
check('b03 variant: leveraging TypeScript, and cutting -> joined chain', () => {
  assert.ok(repairFinalTenseBullet(
    'Built patient dashboards, leveraging TypeScript, and cutting load times across clinics.',
    { current: false }).text.includes('leveraging TypeScript and cutting load times'))
})

// ---------- grammar negatives: legal shapes stay untouched ----------
const NEGATIVES = [
  // purpose infinitive after finite main verb: real past verb chain
  'Built tooling to speed reviews and shipped it to production teams.',
  // already-parallel infinitive
  'Integrated Jest and Winston, using Microsoft Copilot to accelerate development and surface performance bottlenecks.',
  // comma before and = main-clause coordination
  'Integrated Jest and Winston, using Microsoft Copilot to accelerate development, and surfaced performance bottlenecks in review.',
  // result-participle Oxford list
  'Built dashboards, reducing errors, and improving speed for HR teams.',
  // Oxford noun list
  'Created modules with React, Redux, and Next.js SSR, reducing booking errors by 20%.',
  // already-joined participial chain
  'Implemented components, using React and speeding up delivery of new features.',
  // unknown gerund never guessed
  'Implemented components, using JavaScript, and zorping up delivery of new features.',
  // unknown coordinated verb never guessed
  'Integrated Winston logging, using Copilot to accelerate development and zorped performance bottlenecks.',
]
for (const t of NEGATIVES) {
  check(`negative untouched: ${t.slice(0, 64)}...`, () => {
    assert.equal(repairFinalTenseBullet(t, { current: false }).text, t)
    assert.equal(neighbourGrammarIssues(t, { current: false }).length, 0,
      JSON.stringify(neighbourGrammarIssues(t, { current: false })))
  })
}

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
