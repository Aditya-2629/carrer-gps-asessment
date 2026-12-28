/**
 * Weave anchor classification — Alekya verify5 root fix (28 Dec 2026).
 *
 * Verify5: wovenTotal=0, anchoredCandidates=0, all missing13 + held/
 * prove skills prep_doc_only, writer got zero assignments. Root
 * causes pinned here:
 *  1. Version token treated as sub-product: "React.js 19" blocked on
 *     every React bullet (remainder "19" had to be named).
 *  2. No anchor groups for JPA / AJAX / Monitoring / Observability /
 *     Secure development / Frameworks, although the bullets carry
 *     the work (Spring Boot service, real-time messaging, Winston
 *     logging, JWT/RBAC, named frameworks) — only the JD label word
 *     was missing. JPA group existed in rewriteGuards but not in
 *     bulletEngine/anchorScore.js (mirror drift).
 *  3. "Schema design" anchored on "responsive design" via the bare
 *     token "design", and on any query bullet via the SQL group.
 * False equivalence must stay wall-only: GitHub != GitLab,
 * Azure != GCP/EC2/AWS, Java != C++, Maven != Gradle,
 * JUnit/Jest != Mockito, UAT/testing != Selenium/Cypress,
 * generic authentication != JWT, React != React Router/Angular.
 *
 * Fixture section runs the real planner on the Alekya harness
 * fixture v2 input (deterministic parse, keyword alignment, then
 * buildBulletEnginePlan exactly as fullResumeRewrite feeds it:
 * skillsToProve.slice(0,15), missing evidence UNSLICED — the old
 * evidence.slice(0,12) cut the 13th missing skill, Schema design,
 * before the planner; removed 28 Dec follow-up, asserted below).
 * Stub + deterministic parse only. No paid API call, no network.
 * Run: OPENROUTER_API_KEY= APIFY_TOKEN= node backend/tests/verify_weave_anchor_alekya_28dec.js
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { anchorScore, skillSense } from '../agents/resume/bulletEngine/anchorScore.js'
import { anchorScore as guardAnchorScore } from '../agents/resume/validation/rewriteGuards.js'
import { buildBulletEnginePlan } from '../agents/resume/bulletEngine/index.js'
import { applyJdWeaveFallback } from '../agents/resume/bulletEngine/jdWeaveFallback.js'

let pass = 0, fail = 0
const fails = []
function check(name, fn) {
  try { fn(); pass += 1; console.log(`PASS ${name}`) } catch (e) {
    fail += 1; fails.push(`${name}: ${e.message}`); console.log(`FAIL ${name}: ${e.message}`)
  }
}
const sense = (skill, bullet) => skillSense(skill, bullet).sense
// Planner and guard must never disagree on sense for these pairs.
function bothSense(skill, bullet) {
  const a = sense(skill, bullet)
  const g = guardAnchorScore(skill, bullet).score >= 2 && !guardAnchorScore(skill, bullet).blocked
  assert.equal(a, g, `planner/guard disagree on ${skill}: planner=${a} guard=${g} ${JSON.stringify(anchorScore(skill, bullet))} vs ${JSON.stringify(guardAnchorScore(skill, bullet))}`)
  return a
}

// ---------- 1. version token is a qualifier, not a sub-product ----------
check('React.js 19 / Java 17 / Angular 12 anchor on the named tool work', () => {
  assert.ok(bothSense('React.js 19', 'Built responsive React components with Redux for patient dashboards'))
  assert.ok(bothSense('Java 17', 'Built Java Spring Boot REST APIs serving production traffic'))
  assert.ok(bothSense('Angular 12', 'Redesigned the onboarding UI using Angular and TypeScript'))
  assert.ok(bothSense('React Router 7.x', 'Implemented React Router routes with lazy-loaded pages'))
})
check('real sub-product remainder still must be named (Tableau Prep / AWS Lambda)', () => {
  assert.ok(!bothSense('Tableau Prep', 'Built Tableau dashboards for weekly KPI reporting'))
  assert.ok(!bothSense('AWS Lambda', 'Deployed services on AWS with EC2 instances'))
  assert.ok(bothSense('AWS Lambda', 'Built AWS Lambda functions behind API Gateway'))
})

// ---------- 2. held/prove + missing-label anchor families ----------
check('JPA anchors on Spring Boot / Hibernate work, not bare Java/PostgreSQL', () => {
  assert.ok(bothSense('JPA', 'Designing React proof-of-concepts on Spring Boot and PostgreSQL microservices'))
  assert.ok(bothSense('JPA', 'Mapped entities with Hibernate for the billing service'))
  assert.ok(!bothSense('JPA', 'Built Java and SQL backend APIs for customer onboarding'))
  assert.ok(!bothSense('JPA', 'Optimized PostgreSQL queries for reporting dashboards'))
})
check('AJAX anchors on async frontend API work, not backend-only REST', () => {
  assert.ok(bothSense('AJAX', 'Connected React to REST APIs and added real-time messaging with WebSockets'))
  assert.ok(bothSense('AJAX', 'Integrated the Angular frontend with backend APIs, enabling real-time data synchronization'))
  assert.ok(!bothSense('AJAX', 'Built REST APIs with Java and Spring Boot for patient workflows'))
})
check('Monitoring/Observability anchor on logging + error tracking work', () => {
  const b = 'Integrated Jest and Winston for testing, error tracking, and logging, shrinking time spent diagnosing production issues'
  assert.ok(bothSense('Monitoring', b))
  assert.ok(bothSense('Observability', b))
  assert.ok(!bothSense('Monitoring', 'Built React dashboards for stakeholder reporting'))
})
check('Secure development anchors on JWT/RBAC/Spring Security work', () => {
  assert.ok(bothSense('Secure development', 'Secured workflows by implementing JWT authentication, OAuth 2.0, and RBAC through Express.js middleware'))
  assert.ok(bothSense('Secure development', 'Securing microservices with Spring Security and method-level authorization'))
  assert.ok(!bothSense('Secure development', 'Built React dashboards for stakeholder reporting'))
})
check('Frameworks anchors on named-framework work; named frameworks stay strict', () => {
  assert.ok(bothSense('Frameworks', 'Optimizing React applications with lazy loading and reusable components'))
  assert.ok(bothSense('Frameworks', 'Built Spring Boot microservices for enterprise HR modules'))
  assert.ok(!bothSense('Angular', 'Optimizing React applications with lazy loading and reusable components'))
  assert.ok(!bothSense('Flask', 'Built Django services for the finance tracker'))
})
check('ES6+ anchors on modern JavaScript work', () => {
  assert.ok(bothSense('ES6+', 'Developed the healthcare system on the MERN stack (MongoDB, Express.js, React, Node.js)'))
  assert.ok(!bothSense('ES6+', 'Built Java Spring Boot REST APIs serving production traffic'))
})
check('Schema design anchors on Mongoose/indexing, not responsive design or queries', () => {
  assert.ok(bothSense('Schema design', 'Optimized MongoDB queries with Mongoose, indexing, and aggregation pipelines'))
  assert.ok(!bothSense('Schema design', 'Optimizing React applications with responsive design and reusable components'))
  assert.ok(!bothSense('Schema design', 'Wrote SQL queries against PostgreSQL reporting tables'))
})

// ---------- 3. false equivalence stays wall-only ----------
check('named-tool false equivalence blocked: GitLab/GCP/EC2/AWS/Gradle/Mockito/Selenium/Cypress/Kafka/Terraform/C++/JWT/React Router', () => {
  const cases = [
    ['GitLab', 'Supported features using Git (GitHub/Bitbucket) and Jira, performing peer code reviews'],
    ['GCP', 'Decomposed the monolith into Docker microservices on Azure Kubernetes Service (AKS)'],
    ['EC2', 'Decomposed the monolith into Docker microservices on Azure Kubernetes Service (AKS)'],
    ['EC2', 'Deployed services on AWS with S3 storage and Lambda functions'],
    ['AWS', 'Shipped Node.js services through Jenkins CI/CD pipelines with Docker'],
    ['Gradle', 'Built Java services with Maven and Spring Boot'],
    ['Mockito', 'Drove Automated Testing and TDD using Jasmine, Karma, and Protractor'],
    ['Mockito', 'Integrated Jest, React Testing Library, and Supertest for testing'],
    ['Selenium', 'Drove Automated Testing, Integration Testing, and TDD using Jasmine and Karma'],
    ['Cypress', 'Integrated Jest and React Testing Library for component testing'],
    ['Kafka', 'Added real-time messaging with WebSockets (Socket.IO)'],
    ['Terraform', 'Containerized the app with Docker and shipped through Jenkins CI/CD'],
    ['C++', 'Built Java and TypeScript microservices with REST APIs'],
    ['JWT', 'Implemented authentication and authorization for patient workflows'],
    ['React Router 7.x', 'Optimizing React applications with lazy loading and code splitting'],
    ['MySQL', 'Designing proof-of-concepts on Spring Boot and PostgreSQL microservices'],
  ]
  for (const [skill, bullet] of cases) {
    assert.ok(!bothSense(skill, bullet), `${skill} must not anchor on: ${bullet} :: ${JSON.stringify(anchorScore(skill, bullet))}`)
  }
})

// ---------- 4. Alekya fixture: planner + writer brief assignments ----------
const fixturePath = join(homedir(), 'workspace', 'your_files', 'alekya-harness-fixture', 'alekya-harness-fixture.json')
check('Alekya fixture file present', () => assert.ok(fs.existsSync(fixturePath), fixturePath))

const fix = JSON.parse(fs.readFileSync(fixturePath, 'utf8'))
const { DocumentParser } = await import('../services/documentParser/index.js')
const { ResumeNormalizer } = await import('../agents/resume/resumeAgent.normalizer.js')
const { computeKeywordAlignment } = await import('../agents/resume/market/keywordAlignment.js')
const doc = await DocumentParser.parse({
  buffer: fs.readFileSync(join(homedir(), fix.resumePdf)),
  mimeType: 'application/pdf', filename: 'Alekya_Maddu_Resume.pdf', text: '',
})
const canon = await ResumeNormalizer.normalizeAsync(doc, fix.targetRole)
const ka = computeKeywordAlignment({
  canonicalResume: canon, targetRole: fix.targetRole,
  marketProfile: fix.marketData.marketProfile,
})

check('fixture preflight shape: targetKeywords 21, held 7, missing 13', () => {
  assert.equal((ka.targetKeywords || []).length, 21)
  assert.equal((ka.missingMarketSkillsRanked || []).length, 13)
  assert.equal((ka.benchmarkMatched || []).length + (ka.benchmarkSkillsOnly || []).length, 7)
})

// Production shape exactly as fullResumeRewrite feeds the planner:
// skillsToProve capped at 15, missing evidence passed in full.
const plan = buildBulletEnginePlan({
  canonicalResume: canon,
  existingSkills: canon.skills,
  skillsToProve: (ka.skillsOnlyUnverified || []).slice(0, 15),
  missingSkillsEvidence: ka.missingMarketSkillsRanked || [],
  jdSampleSize: fix.marketData.marketProfile.sampleSize,
})
console.log('assignments:', JSON.stringify(plan.skillAssignments.map((a) => `${a.skill}->${a.bulletId}(${a.anchorScore})`)))
console.log('wall:', JSON.stringify(plan.wallOnlyPrepVerify.map((w) => w.skill)))
console.log('weaveGate:', JSON.stringify(plan.weaveGate))

check('anchoredCandidates > 0 and meets target 6 on Alekya fixture input', () => {
  assert.ok(plan.weaveGate.anchoredCandidates > 0, JSON.stringify(plan.weaveGate))
  assert.ok(plan.weaveGate.anchoredCandidates >= 6, JSON.stringify(plan.weaveGate))
  assert.equal(plan.weaveGate.honestShortfall, false)
  for (const a of plan.skillAssignments) assert.ok(a.anchorScore >= 2, JSON.stringify(a))
  // Max 1 new skill per bullet.
  const bullets = plan.skillAssignments.map((a) => a.bulletId)
  assert.equal(new Set(bullets).size, bullets.length, bullets.join(','))
})
check('held/prove skills with bullet evidence are assigned (JPA, React.js 19, ES6+, AJAX)', () => {
  const assigned = plan.skillAssignments.map((a) => a.skill)
  for (const sk of ['JPA', 'React.js 19', 'ES6+', 'AJAX']) {
    assert.ok(assigned.includes(sk), `${sk} not assigned: ${assigned.join(', ')}`)
  }
})
check('adjacent-anchor missing labels assigned (Observability, Secure development, Frameworks)', () => {
  const assigned = plan.skillAssignments.map((a) => a.skill)
  for (const sk of ['Observability', 'Secure development', 'Frameworks']) {
    assert.ok(assigned.includes(sk), `${sk} not assigned: ${assigned.join(', ')}`)
  }
})
check('unanchorable skills stay wall-only + prep-verify (incl. EC2/AWS/MySQL/React Router)', () => {
  const wall = plan.wallOnlyPrepVerify.map((w) => w.skill)
  for (const sk of ['Selenium', 'Gradle', 'GitLab', 'Kafka', 'Terraform', 'Mockito',
    'GCP', 'Cypress', 'MySQL', 'AWS', 'EC2', 'React Router 7.x']) {
    assert.ok(wall.includes(sk), `${sk} not wall-only: ${wall.join(', ')}`)
    assert.ok(!plan.skillAssignments.some((a) => a.skill === sk), `${sk} assigned`)
  }
  // Monitoring shares its only anchor bullet with Observability
  // (max 1 new skill per bullet): exactly one of the pair is woven,
  // the other is honest prep-doc, never force-woven.
  const pair = ['Monitoring', 'Observability']
  assert.equal(pair.filter((s) => plan.skillAssignments.some((a) => a.skill === s)).length, 1)
  assert.equal(pair.filter((s) => wall.includes(s)).length, 1)
})
check('writer brief receives the assignments + per-bullet anchor instructions', () => {
  assert.equal(plan.brief.skillAssignments.length, plan.skillAssignments.length)
  assert.ok(plan.brief.skillAssignments.length >= 6)
  const anchored = plan.brief.bullets.filter((b) => b.anchorSkills.length > 0)
  assert.equal(anchored.length, plan.skillAssignments.length)
  for (const b of anchored) {
    assert.match(b.anchorSkills[0].instruction, /Weave .* into this bullet only/)
  }
  assert.ok(plan.brief.wallOnlyPrepVerify.some((w) => w.skill === 'EC2'))
})
check('production plan (full missing13, no slice) assigns Schema design, 13th skill included', () => {
  const full = buildBulletEnginePlan({
    canonicalResume: canon, existingSkills: canon.skills,
    skillsToProve: ka.skillsOnlyUnverified || [],
    missingSkillsEvidence: ka.missingMarketSkillsRanked || [],
    jdSampleSize: fix.marketData.marketProfile.sampleSize,
  })
  const schema = full.skillAssignments.find((a) => a.skill === 'Schema design')
  assert.ok(schema, JSON.stringify(full.skillAssignments))
  assert.equal(schema.bulletId, 'exp_002_b05', JSON.stringify(schema))
  assert.ok(full.weaveGate.anchoredCandidates >= 7, JSON.stringify(full.weaveGate))
})
check('writer skipping every assignment: fallback weaves >= 6 anchored, wall skills never woven', () => {
  const writer = plan.bulletItems.map((b) => ({
    bulletId: b.bulletId, section: b.section, original: b.text,
    rewritten: `${b.text.replace(/\.$/, '')}.`, addedKeywords: [], addedMetrics: [],
  }))
  const r = applyJdWeaveFallback(writer, plan.weavePlan)
  console.log('fallback wovenTotal:', r.weaveGate.wovenTotal,
    JSON.stringify(r.weaveGate.anchoredWoven.map((w) => `${w.skill}->${w.bulletId}`)))
  assert.ok(r.weaveGate.wovenTotal >= 6, JSON.stringify(r.weaveGate))
  for (const w of r.weaveGate.anchoredWoven) {
    assert.ok(w.anchorScore >= 2, JSON.stringify(w))
    const bullet = r.bullets.find((b) => b.bulletId === w.bulletId)
    assert.ok(skillSense(w.skill, bullet.original).sense, `${w.skill} anchor check failed`)
  }
  const allText = r.bullets.map((b) => b.rewritten).join('\n')
  for (const sk of ['Selenium', 'Gradle', 'GitLab', 'Kafka', 'Terraform', 'Mockito', 'GCP', 'Cypress']) {
    assert.ok(!new RegExp(`\\b${sk}\\b`).test(allText), `${sk} force-woven`)
  }
})
check('honest shortfall when truly no anchor exists (never faked)', () => {
  const item = (bulletId, text) => ({
    bulletId, section: 'experience', company: 'SampleCo',
    roleTitle: 'Software Engineer', isCurrentRole: false, text,
  })
  const p = buildBulletEnginePlan({
    bulletItems: [item('h1', 'Built Java Spring Boot REST APIs for patient workflows')],
    missingSkillsEvidence: [
      { skill: 'Kafka', count: 7, totalJds: 92 },
      { skill: 'GCP', count: 6, totalJds: 92 },
      { skill: 'Selenium', count: 9, totalJds: 92 },
    ],
    skillsToProve: ['EC2'],
    jdSampleSize: 92,
  })
  assert.equal(p.weaveGate.anchoredCandidates, 0, JSON.stringify(p.weaveGate))
  assert.equal(p.weaveGate.honestShortfall, true)
  assert.equal(p.weaveGate.status, 'honest_shortfall_no_anchor')
  assert.equal(p.brief.skillAssignments.length, 0)
  assert.equal(p.wallOnlyPrepVerify.length, 4)
})

console.log(`\nTOTAL pass=${pass} fail=${fail}`)
for (const f of fails) console.log('HOLE:', f)
if (fail > 0) process.exitCode = 1
