// Verify11 Lane B tod-phod (28 Dec 2026, Alekya GPT-OSS verify11).
// Zero paid: stub fixtures only, no LLM / paid API call, no push.
// Run: node backend/tests/verify_verify11_laneB_28dec.js
//
// Trace of the verify11 ship gate
// (reasons: code_summary_coverage_top_facts,
//  code_summary_coverage_tense, critic_unresolved):
//  1. Grammar exp_002_b05 TRUE fault shipped clean: "cutting
//     query response times by 25% and boosted scalability" —
//     finite verb coordinated inside a participial clause.
//     Dictionary-first repair -> "and boosting scalability".
//  2. summary_coverage_top_facts TRUE: shipped summary really
//     misses MERN/Angular/FastAPI/Spring Boot/LangGraph/RAG/
//     Kubernetes/CI-CD/OAuth 2.0/WCAG 2.1 AA/Section 508/JWT
//     (6/8 slots = 75%). Summary rebuild is another lane; this
//     lane does not touch it, the block stays honest.
//  3. summary_coverage_tense FALSE: "uses TypeScript ... with
//     documented definitions and validated outputs" — validated
//     is a parallel attributive participle, not a past main verb.
//  4. Critic 8 issues: tense "lifting"/"accelerates" STALE
//     (shipped "lifted"/"accelerated"), JPA skill_no_sense FALSE
//     (declared woven skill, absence from original is the weave),
//     skills_wall category order FALSE (shipped order already
//     matches the fix), Frontend wall order FALSE (Bootstrap
//     4.x/5.x is bullet-proven, version label hid it), and
//     Backend/Testing/Cloud wall order category-TRUE with stale
//     pairs (kept, updated to the shipped pair, review only).
//  5. No declared-metric/baseline critic flag in verify11; the
//     verify10 veto is replayed here to prove it still holds.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {
  repairFinalTenseBullet, repairTenseBullet, neighbourGrammarIssues,
  participialCoordinationFaults,
} from '../agents/resume/validation/dictionaryRepair.js'
import { measureSummaryTense }
  from '../agents/resume/synthesis/summaryCritic27Dec.js'
import { measureSkillsWall }
  from '../agents/resume/synthesis/skillsWallCritic27Dec.js'
import { revalidateCriticIssuesAgainstShipped, buildCriticMessages }
  from '../agents/resume/validation/rewriteCritic.js'
import { computeShipGate }
  from '../agents/resume/validation/guardHardening.js'

let pass = 0, fail = 0
function check(name, fn) {
  try { fn(); pass += 1; console.log(`PASS ${name}`) } catch (e) {
    fail += 1; console.log(`FAIL ${name}: ${e.message}`)
  }
}

// ---------- 1. grammar: cutting ... and boosted ----------
const B05 = 'Contributed to decomposing monolith into Docker microservices on Azure Kubernetes Service (AKS) and optimized 30+ MongoDB queries with Mongoose indexing and aggregation, cutting query response times by 25% and boosted scalability, including schema design as part of this work.'
check('b05 exact: and boosted -> and boosting, metric+weave kept, clean', () => {
  const r = repairFinalTenseBullet(B05, { current: false })
  assert.ok(r.text.includes('cutting query response times by 25% and boosting scalability'), r.text)
  assert.ok(r.text.includes('including schema design'), 'woven skill kept')
  assert.ok(r.text.includes('30+ MongoDB queries'), 'original metric kept')
  assert.equal(r.issues.length, 0, JSON.stringify(r.issues))
  assert.ok(repairTenseBullet(B05, { current: false }).text
    .includes('and boosting scalability'))
  const issues = neighbourGrammarIssues(B05, { current: false })
  assert.equal(issues.length, 1, JSON.stringify(issues))
  assert.equal(issues[0].subtype, 'participial_coordination')
  assert.equal(issues[0].word, 'boosted')
  assert.equal(issues[0].replacement, 'boosting')
  // Idempotent.
  assert.equal(repairFinalTenseBullet(r.text, { current: false }).text, r.text)
})
check('variants: present3/base/current/by-while/multi-gerund/costs-noun', () => {
  assert.ok(repairFinalTenseBullet(
    'Optimized MongoDB queries, cutting response times and boosts scalability across services.',
    { current: false }).text.includes('and boosting scalability'))
  assert.ok(repairFinalTenseBullet(
    'Optimizes MongoDB queries, cutting response times and boosted scalability across services.',
    { current: true }).text.includes('and boosting scalability'))
  assert.ok(repairFinalTenseBullet(
    'Cut response times by tuning indexes and boosted scalability across services.',
    { current: false }).text.includes('by tuning indexes and boosting scalability'))
  assert.ok(repairFinalTenseBullet(
    'Optimized queries, cutting response times, improving throughput and boosted scalability.',
    { current: false }).text.includes('and boosting scalability'))
  assert.ok(repairFinalTenseBullet(
    'Automated reporting jobs, cutting costs and boosted morale across teams.',
    { current: false }).text.includes('cutting costs and boosting morale'))
})
const GRAMMAR_NEGATIVES = [
  // legal gerund chain
  'Optimized MongoDB queries, cutting response times by 25% and improving scalability.',
  // finite chain, no participial clause head
  'Cut data retrieval latency by 40% and boosted provider communication efficiency by 40%.',
  // comma before and: main-clause coordination available
  'Optimized MongoDB queries, cutting response times, and boosted scalability.',
  // new clause with subject
  'Optimized MongoDB queries, cutting response times and it boosted scalability.',
  // hyphenated adjective, not a gerund clause
  'Built cutting-edge dashboards and boosted adoption across clinics.',
  // unknown coordinated verb never guessed
  'Optimized MongoDB queries, cutting response times and zorped scalability.',
  // no comma, ambiguous attachment: untouched
  'Optimized MongoDB queries cutting response times and boosted scalability.',
  // noun/gerund list
  'Integrated Jest and Winston for testing, error tracking, and logging.',
  // helping + bare infinitive: finite verb coordinates main clause
  'Supported product features, helping deliver features on schedule and reduced post-release defects.',
  // relative clause inside segment: ambiguous, untouched
  'Optimized queries, cutting times that users noticed and boosted scalability.',
]
for (const t of GRAMMAR_NEGATIVES) {
  check(`grammar negative untouched: ${t.slice(0, 60)}...`, () => {
    assert.equal(participialCoordinationFaults(t).length, 0,
      JSON.stringify(participialCoordinationFaults(t)))
    assert.equal(repairFinalTenseBullet(t, { current: false }).text, t)
  })
}

// ---------- 2/3. summary coverage true, tense false ----------
const SHIPPED_SUMMARY = 'Senior Full Stack Software Developer - React / Node.js / Java / Spring with 6 years of experience who cut data retrieval latency by 40% and lifted provider communication efficiency by 40%. Core tools include React Hooks, Redux, Next.js. Day-to-day work uses TypeScript, HTML5, CSS3, jQuery with documented definitions and validated outputs for stakeholder reviews. Now based with Collabera / Bank of America.'
check('coverage top_facts TRUE: 12 named facts absent from shipped summary', () => {
  for (const fact of ['MERN', 'Angular', 'FastAPI', 'Spring Boot',
    'LangGraph', 'RAG', 'Kubernetes', 'CI/CD', 'OAuth 2.0',
    'WCAG 2.1 AA', 'Section 508', 'JWT'])
    assert.ok(!SHIPPED_SUMMARY.includes(fact), `${fact} unexpectedly present`)
})
check('coverage tense FALSE: attributive validated is not a tense mix', () => {
  const tense = measureSummaryTense(SHIPPED_SUMMARY)
  assert.equal(tense.ok, true, JSON.stringify(tense.issues))
  assert.equal(tense.mixed, false)
})
check('tense negatives: real present+past mix still flags', () => {
  assert.equal(measureSummaryTense(
    'Day-to-day work uses TypeScript and validated the outputs for stakeholder reviews.').mixed, true)
  // No parallel attributive before the "and": validated is a
  // coordinated past verb here, the mix is real.
  assert.equal(measureSummaryTense(
    'Day-to-day work uses TypeScript and validated outputs for stakeholder reviews.').mixed, true)
})

// ---------- 4. critic revalidation: verify11 exact 8 issues ----------
const shippedBullets = [
  { bulletId: 'exp_001_b02',
    original: 'Designing React/TypeScript proof-of-concepts on Spring Boot and PostgreSQL microservices to retire the third-party OpenText CMS, validating a bank-owned architecture for enterprise HR modernization.',
    rewritten: 'Design React/TypeScript proof-of-concepts on Spring Boot and PostgreSQL microservices to retire the third-party OpenText CMS, validating a bank-owned architecture for enterprise HR modernization, including JPA as part of this work.',
    addedKeywords: ['JPA'], addedMetrics: [] },
  { bulletId: 'exp_001_b04',
    original: 'Leading Bootstrap 4.x to 5.x migration of shared UI components across enterprise HR modules.',
    rewritten: 'Lead migration from Bootstrap 4.x to 5.x for shared UI components across HR modules, removing jQuery plugins.',
    addedKeywords: [], addedMetrics: [] },
  { bulletId: 'exp_001_b05',
    original: 'Optimizing React applications, cutting page load times and improving responsiveness.',
    rewritten: 'Cut page-load times and boost responsiveness by optimizing React applications with responsive design.',
    addedKeywords: [], addedMetrics: [] },
  { bulletId: 'exp_002_b02',
    original: 'Connected React to REST APIs, cutting data retrieval latency by 40% and lifting provider communication efficiency by 40%.',
    rewritten: 'Cut data retrieval latency by 40% (down to about 1.5 seconds from about 2.5) and lifted provider communication efficiency by 40%; connected React to Node.js/Express.js REST APIs.',
    addedKeywords: [], addedMetrics: [],
    metricStatus: 'suggested_unverified',
    suggestedBaseline: 'down to about 1.5 seconds from about 2.5' },
  { bulletId: 'exp_002_b05',
    original: 'Contributed to decomposing the monolith and optimized 30+ MongoDB queries, improving scalability while shortening query response times by 25%.',
    rewritten: B05, addedKeywords: ['Schema design'], addedMetrics: [] },
  { bulletId: 'exp_002_b07',
    original: 'Integrated Jest and Winston, using Microsoft Copilot to accelerate development and surface performance bottlenecks.',
    rewritten: 'Integrated Jest and Winston for TDD testing and logging; Microsoft Copilot accelerated development and surfaced performance bottlenecks, raising release quality.',
    addedKeywords: [], addedMetrics: [] },
]
const shippedWall = {
  Frontend: ['Bootstrap 4.x/5.x (Migration Experience)', 'Responsive Design'],
  Backend: ['Spring Boot', 'REST APIs', 'Microservices Architecture', 'Node.js'],
  Databases: ['MongoDB'],
  'Cloud & DevOps': ['Docker', 'Microsoft Azure', 'Kubernetes (AKS)'],
  'Testing & Quality': ['TDD', 'Automated Testing', 'Jest'],
  'Security & Accessibility': ['JWT'],
  'AI / LLM': ['LangGraph'],
  'Tools & Methodologies': ['Jira'],
}
const verify11CriticIssues = [
  { type: 'skills_wall_order', severity: 'review', bulletId: null,
    detail: 'In category "Frontend", bullet-proven "Responsive Design" is after unproven "Bootstrap 4.x/5.x (Migration Experience)" — proven should come first.',
    fix: 'In "Frontend", put proven skills first ("Responsive Design" before "Bootstrap 4.x/5.x (Migration Experience)"). Change only the order, do not cut any skill.' },
  { type: 'skills_wall_order', severity: 'review', bulletId: null,
    detail: 'In category "Backend", bullet-proven "REST APIs" is after unproven "Microservices Architecture" — proven should come first.',
    fix: 'In "Backend", put proven skills first ("REST APIs" before "Microservices Architecture"). Change only the order, do not cut any skill.' },
  { type: 'skills_wall_order', severity: 'review', bulletId: null,
    detail: 'In category "Testing & Quality", bullet-proven "TDD" is after unproven "Automated Testing" — proven should come first.',
    fix: 'In "Testing & Quality", put proven skills first ("TDD" before "Automated Testing"). Change only the order, do not cut any skill.' },
  { type: 'skills_wall_order', severity: 'review', bulletId: null,
    detail: 'In category "Cloud & DevOps", bullet-proven "Docker" is after unproven "Microsoft Azure" — proven should come first.',
    fix: 'In "Cloud & DevOps", put proven skills first ("Docker" before "Microsoft Azure"). Change only the order, do not cut any skill.' },
  { type: 'tense', severity: 'error', bulletId: 'exp_002_b02', source: 'critic',
    detail: 'Verb "lifting" should be past tense to match ended role.',
    fix: 'Change "lifting" to "lifted".' },
  { type: 'tense', severity: 'error', bulletId: 'exp_002_b07', source: 'critic',
    detail: 'Verb "accelerates" is present tense in a past-role bullet.',
    fix: 'Change "accelerates" to "accelerated".' },
  { type: 'skill_no_sense', severity: 'error', bulletId: 'exp_001_b02', source: 'critic',
    detail: 'Added keyword "JPA" is not present in the original bullet.',
    fix: 'Remove "JPA" or ensure it is reflected in the original work.' },
  { type: 'skills_wall', severity: 'error', bulletId: null, source: 'critic',
    detail: 'Skills wall categories are out of the recommended order.',
    fix: 'Reorder categories to a logical hierarchy (e.g., Frontend, Backend, Databases, Cloud & DevOps, Testing & Quality, Security & Accessibility, AI / LLM, Tools & Methodologies, Programming).' },
]
check('wall proven: Bootstrap 4.x/5.x label is bullet-proven, Frontend clean', () => {
  const m = measureSkillsWall({ categorizedSkills: shippedWall, bullets: shippedBullets })
  assert.ok(!m.issues.some((i) => i.detail.includes('"Frontend"')),
    JSON.stringify(m.issues))
  // Category-true order faults remain visible with current pairs.
  for (const cat of ['Backend', 'Testing & Quality', 'Cloud & DevOps'])
    assert.ok(m.issues.some((i) => i.detail.includes(`"${cat}"`)), cat)
})
check('critic replay: 5 false/stale vetoed, 3 true wall reviews kept current', () => {
  const { kept, vetoed } = revalidateCriticIssuesAgainstShipped(
    verify11CriticIssues, { bullets: shippedBullets,
      summary: SHIPPED_SUMMARY, categorizedSkills: shippedWall })
  assert.equal(vetoed.length, 5, JSON.stringify(vetoed.map((v) => v.vetoReason)))
  assert.deepEqual(vetoed.map((v) => v.vetoReason).sort(), [
    'declared_woven_skill_absence_from_original',
    'skills_wall_category_order_already_shipped',
    'skills_wall_order_resolved_in_shipped_wall',
    'tense_word_resolved_in_shipped_bullet',
    'tense_word_resolved_in_shipped_bullet',
  ].sort())
  assert.equal(kept.length, 3, JSON.stringify(kept))
  assert.ok(kept.every((i) => i.type === 'skills_wall_order'
    && i.severity === 'review'), 'no error-severity critic issue remains')
  assert.ok(kept.some((i) => i.detail.includes('"Node.js"')),
    'Backend pair updated to shipped truth')
  assert.ok(kept.some((i) => i.detail.includes('"Jest"')))
  assert.ok(kept.some((i) => i.detail.includes('"Kubernetes (AKS)"')))
})
check('critic negatives: true tense/sense/undeclared/order issues keep', () => {
  const issues = [
    // tense word still in shipped text
    { type: 'tense', severity: 'error', bulletId: 'exp_002_b02',
      detail: 'Verb "lifted" should be present tense.', fix: 'Change "lifted" to "lifts".' },
    // declared weave but genuine sense mismatch named
    { type: 'skill_no_sense', severity: 'error', bulletId: 'exp_001_b02',
      detail: 'Added keyword "JPA" is unrelated to this bullet and does not fit the work; it is not present in the original bullet.',
      fix: 'Remove "JPA".' },
    // undeclared skill absence
    { type: 'skill_no_sense', severity: 'error', bulletId: 'exp_002_b07',
      detail: 'Added keyword "Kafka" is not present in the original bullet.',
      fix: 'Remove "Kafka".' },
    // category order genuinely wrong in shipped wall
    { type: 'skills_wall', severity: 'error', bulletId: null,
      detail: 'Skills wall categories are out of the recommended order.',
      fix: 'Reorder categories (e.g., Backend, Frontend, Databases, Cloud & DevOps).' },
  ]
  const { kept, vetoed } = revalidateCriticIssuesAgainstShipped(issues,
    { bullets: shippedBullets, summary: SHIPPED_SUMMARY,
      categorizedSkills: shippedWall })
  assert.equal(kept.length, 4, JSON.stringify({ kept, vetoed }))
  assert.equal(vetoed.length, 0)
})
check('declared metric/baseline flags veto; undeclared number keeps', () => {
  const bullets = [...shippedBullets, {
    bulletId: 'exp_001_b03',
    original: 'Securing CMS microservices with Spring Security.',
    rewritten: 'Secure CMS microservices with Spring Security, protecting 35K+ users with secured access.',
    addedKeywords: [], addedMetrics: ['35K+ users with secured access'],
    metricStatus: 'suggested_unverified' }]
  const issues = [
    { type: 'invented_experience', severity: 'error', bulletId: 'exp_001_b03',
      detail: '"35K+ users" is not in the original bullet.',
      fix: 'Remove the 35K+ users claim.' },
    { type: 'invented_experience', severity: 'error', bulletId: 'exp_002_b02',
      detail: 'Baseline "about 1.5 seconds from about 2.5" is not in the original.',
      fix: 'Remove the about 1.5 / about 2.5 baseline.' },
    { type: 'invented_experience', severity: 'error', bulletId: 'exp_001_b03',
      detail: '"900K users" is not in the original bullet.',
      fix: 'Remove the 900K users claim.' },
  ]
  const { kept, vetoed } = revalidateCriticIssuesAgainstShipped(issues,
    { bullets, summary: SHIPPED_SUMMARY, categorizedSkills: shippedWall })
  assert.equal(vetoed.length, 2, JSON.stringify(vetoed))
  assert.equal(kept.length, 1)
  assert.ok(kept[0].detail.includes('900K'))
})
check('critic prompt/input carry woven declaration + USP exception', () => {
  const msgs = buildCriticMessages({ summary: SHIPPED_SUMMARY,
    bullets: shippedBullets, brief: { categorizedSkills: shippedWall } })
  assert.match(msgs[0].content, /declared woven skill/)
  assert.match(msgs[0].content, /absence from the original bullet is EXPECTED/)
  const payload = JSON.parse(msgs[1].content)
  const b02 = payload.bullets.find((b) => b.bulletId === 'exp_001_b02')
  assert.deepEqual(b02.addedKeywords, ['JPA'])
  assert.ok('wovenMissingSkills' in b02 && 'keywordStatus' in b02)
})

// ---------- ship gate after Lane B ----------
check('ship gate: tense reason gone, true top_facts block remains', () => {
  const gate = computeShipGate({
    codeErrors: [{ type: 'summary_coverage_top_facts', bulletId: null }],
    criticUnresolved: true, // 3 true wall-order reviews remain
  })
  assert.equal(gate.blocked, true)
  assert.deepEqual(gate.reasons,
    ['code_summary_coverage_top_facts', 'critic_unresolved'])
  assert.ok(!gate.reasons.some((r) => r.includes('tense')))
})

// ---------- stub replay: verify11 report.json if present ----------
check('report.json replay: only b05 changes, critic errors all resolve', () => {
  const p = '/home/hatch/workspace/your_files/alekya-gptoss-verify11-28dec/report.json'
  if (!fs.existsSync(p)) return // fixture optional outside this box
  const d = JSON.parse(fs.readFileSync(p, 'utf8'))
  const bullets = d.resume_agent.allBulletRewrites
    .map((b) => ({ ...b, rewritten: b.rewrite }))
  const changed = []
  for (const b of bullets) {
    const r = repairFinalTenseBullet(b.rewritten,
      { current: b.bulletId.startsWith('exp_001'), original: b.original })
    if (r.text !== b.rewritten) changed.push(b.bulletId)
    assert.equal(r.issues.length, 0,
      `${b.bulletId} issues ${JSON.stringify(r.issues)}`)
  }
  assert.deepEqual(changed, ['exp_002_b05'])
  const { kept, vetoed } = revalidateCriticIssuesAgainstShipped(
    d.rewriteQualityGate.critic.issues, { bullets,
      summary: d.resume_agent.summaryOptimization.shippedSummary,
      categorizedSkills: d.resume_agent.categorizedSkills })
  assert.equal(vetoed.length, 5, JSON.stringify(vetoed.map((v) => v.vetoReason)))
  assert.ok(kept.every((i) => i.severity === 'review'),
    JSON.stringify(kept))
  assert.equal(measureSummaryTense(
    d.resume_agent.summaryOptimization.shippedSummary).ok, true)
})

console.log(`\nverify11-laneB: ${pass} pass, ${fail} fail`)
process.exit(fail ? 1 : 0)
