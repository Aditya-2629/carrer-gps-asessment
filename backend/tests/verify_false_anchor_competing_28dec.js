/**
 * False anchors — competing technology / version mismatch
 * (28 Dec 2026, Lane B audit). Stub only: no LLM/OpenRouter/DB.
 *
 * Faults: SQL anchored on a MongoDB bullet through the generic
 * database/query group, REST anchored on a GraphQL bullet through
 * the generic api group, and Java 21 anchored on a Java 8 bullet
 * because the version token was treated as a pure qualifier.
 *
 * Fix contract, checked against BOTH anchorScore implementations
 * (bulletEngine gate + rewriteGuards brief mirror) so they can
 * never disagree:
 *   - Rival-paradigm bullet, no own-paradigm evidence: blocked.
 *     SQL -/-> MongoDB/NoSQL, NoSQL -/-> SQL/PostgreSQL,
 *     REST/REST API/RESTful APIs -/-> GraphQL.
 *   - Own-paradigm evidence in the same bullet still anchors
 *     (MongoDB + PostgreSQL anchors SQL; REST + GraphQL anchors
 *     REST), and generic family work still anchors the generic
 *     label (database queries -> SQL, APIs -> REST) as before.
 *   - Explicit different version blocks (Java 21 -/-> Java 8 /
 *     Java8 / JDK 8 / Java 1.8, React.js 19 -/-> React 18);
 *     generic tool work still anchors the versioned skill
 *     (React.js 19 on a React bullet — prior Alekya fix preserved,
 *     Java 21 on a Java bullet), a matching explicit version
 *     anchors, generic Java anchors on a Java 8 bullet, and
 *     Java 1.8 counts as Java 8.
 *
 * Run: node backend/tests/verify_false_anchor_competing_28dec.js
 */
import assert from 'node:assert/strict'
import { anchorScore, skillSense } from '../agents/resume/bulletEngine/anchorScore.js'
import {
  anchorScore as briefAnchorScore,
  strictToolAnchor,
  competingToolInBullet,
} from '../agents/resume/validation/rewriteGuards.js'

let pass = 0, fail = 0
const fails = []
function check(name, fn) {
  try { fn(); pass += 1; console.log(`PASS ${name}`) }
  catch (e) { fail += 1; fails.push(`${name}: ${e.message}`); console.log(`FAIL ${name}: ${e.message}`) }
}

function assertBlocked(skill, bullet) {
  const gate = anchorScore(skill, bullet)
  const brief = briefAnchorScore(skill, bullet)
  assert.equal(gate.blocked, true, `gate ${skill}: ${JSON.stringify(gate)}`)
  assert.equal(gate.score, 0, `gate ${skill} score=${gate.score}`)
  assert.equal(brief.blocked, true, `brief ${skill}: ${JSON.stringify(brief)}`)
  assert.equal(brief.score, 0, `brief ${skill} score=${brief.score}`)
  assert.equal(skillSense(skill, bullet).sense, false, `skillSense ${skill}`)
}
function assertAnchors(skill, bullet) {
  const gate = anchorScore(skill, bullet)
  const brief = briefAnchorScore(skill, bullet)
  assert.ok(!gate.blocked && gate.score >= 2, `gate ${skill}: ${JSON.stringify(gate)}`)
  assert.ok(!brief.blocked && brief.score >= 2, `brief ${skill}: ${JSON.stringify(brief)}`)
  assert.equal(skillSense(skill, bullet).sense, true, `skillSense ${skill}`)
}

// --- Negatives: competing paradigm -------------------------------------
check('SQL does not anchor on MongoDB / NoSQL bullets', () => {
  assertBlocked('SQL', 'Optimized MongoDB database queries and indexing for patient records')
  assertBlocked('SQL', 'Built NoSQL database queries with MongoDB aggregation pipelines')
  assertBlocked('SQL', 'Designed Cassandra database queries for high-volume event data')
  assert.equal(
    competingToolInBullet('SQL', 'Optimized MongoDB database queries'),
    'MongoDB')
})
check('NoSQL does not anchor on SQL / PostgreSQL bullets', () => {
  assertBlocked('NoSQL', 'Wrote SQL queries against PostgreSQL database tables')
})
check('REST does not anchor on GraphQL bullets (all skill forms)', () => {
  assertBlocked('REST', 'Built GraphQL APIs with schema resolvers for patient records')
  assertBlocked('REST API', 'Built GraphQL API endpoints and resolvers')
  assertBlocked('RESTful APIs', 'Developed GraphQL APIs and integrated frontend clients')
  assert.equal(
    competingToolInBullet('REST', 'Built GraphQL APIs with resolvers'),
    'GraphQL')
})

// --- Negatives: explicit version mismatch ------------------------------
check('Java 21 does not anchor on Java 8 bullets (spaced / joined / JDK / 1.8)', () => {
  assertBlocked('Java 21', 'Built Java 8 Spring Boot microservices for payments')
  assertBlocked('Java 21', 'Built Java8 services with Maven')
  assertBlocked('Java 21', 'Built Java services on JDK 8 with Maven')
  assertBlocked('Java 21', 'Maintained Java 1.8 batch services')
  const strict = strictToolAnchor('Java 21', 'Built Java 8 Spring Boot microservices')
  assert.equal(strict.proven, false)
  assert.equal(strict.versionMismatch, '8')
  assert.match(strict.reasons[0], /different explicit version/)
})
check('explicit different framework version does not anchor', () => {
  assertBlocked('React.js 19', 'Built React 18 components with Redux')
  assertBlocked('Angular 17', 'Built Angular 12 applications')
  assertBlocked('Spring Boot 3', 'Built Spring Boot 2 microservices')
})

// --- Positives: own paradigm / generic family preserved ----------------
check('SQL anchors on SQL, relational, both-present and generic database work', () => {
  assertAnchors('SQL', 'Wrote SQL queries on PostgreSQL for finance reporting')
  assertAnchors('SQL', 'Wrote PostgreSQL queries for reporting dashboards')
  assertAnchors('SQL', 'Built MongoDB collections and PostgreSQL database queries')
  assertAnchors('SQL', 'Wrote complex database queries and joins for reporting')
})
check('NoSQL anchors on MongoDB work', () => {
  assertAnchors('NoSQL', 'Optimized MongoDB queries and indexing for patient records')
})
check('REST anchors on REST, both-present and generic API work', () => {
  assertAnchors('REST', 'Built REST APIs with Spring Boot for patient records')
  assertAnchors('REST', 'Built REST and GraphQL APIs for partner integrations')
  assertAnchors('REST', 'Built APIs and microservice integrations for onboarding')
})

// --- Positives: version qualifier preserved -----------------------------
check('versioned skill anchors on generic and matching-version work', () => {
  // Prior Alekya fix: version token is a qualifier, not a sub-product.
  assertAnchors('React.js 19', 'Built responsive React components with Redux')
  assertAnchors('React.js 19', 'Built React 19 components with server rendering')
  assertAnchors('Java 21', 'Built Java Spring Boot microservices')
  assertAnchors('Java 21', 'Built Java 21 Spring Boot microservices')
  assertAnchors('Java 21', 'Upgraded Java 8 services to Java 21')
  assertAnchors('Angular 12', 'Built Angular 10/12 applications')
  assert.equal(
    strictToolAnchor('React.js 19', 'Built responsive React components').proven,
    true)
})
check('generic Java anchors on Java 8; Java 1.8 is Java 8', () => {
  assertAnchors('Java', 'Built Java 8 Spring Boot microservices')
  assertAnchors('Java 8', 'Built Java 1.8 services')
})
check('mechanism version and metric counts are not tool versions', () => {
  assertAnchors('Java 21', 'Built Spring Boot 3.2 microservices in Java')
  assertAnchors('Java 21', 'Scaled Java services to 8,000 requests a minute')
})

console.log(`\n${pass} passed, ${fail} failed`)
if (fail > 0) {
  console.log(fails.join('\n'))
  process.exit(1)
}
