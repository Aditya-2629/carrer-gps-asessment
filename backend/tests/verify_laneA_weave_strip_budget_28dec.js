/**
 * Lane A audit (28 Dec 2026, stub only, zero paid calls): new faults
 * found by adversarial probes in weave/strip/budget counting.
 *  1. stripSkillMention clause form ate every following
 *     ", including X" clause — stripping false AWS also deleted the
 *     anchored JPA weave while its declaration stayed (prep lie +
 *     woven loss).
 *  2. "using AWS and Docker" strip left "Built services and Docker"
 *     (prep removed, dangling and) — grammar garble ships.
 *  3. Writer weaving the SAME skill into two bullets consumed two
 *     budget slots; wovenTotal dedupes to one, so an anchored
 *     candidate was skipped weave_budget_reached at total 5.
 *  4. A skill already present in the bullet's ORIGINAL counted as
 *     woven (writer count + recomputeWeaveGate), inflating
 *     wovenTotal and starving real weaves.
 */
import {
  applyJdWeaveFallback, recomputeWeaveGate, stripSkillMention,
  stripNoSenseWeaves,
} from '../agents/resume/bulletEngine/jdWeaveFallback.js'

let pass = 0; let fail = 0
const ok = (name, cond, extra = '') => {
  if (cond) { pass += 1; console.log(`PASS ${name}`) }
  else { fail += 1; console.log(`FAIL ${name} ${extra}`) }
}
const sync = (b, t) => {
  for (const f of ['proposedRewrite', 'rewrittenText', 'readyToUseRewrite',
    'rewritten', 'rewrite', 'improved']) b[f] = t
  return b
}

// 1. Double-clause strip keeps the anchored second clause.
const s1 = stripSkillMention(
  'Built MERN APIs for HIPAA workflows, including AWS as part of this work, including JPA as part of this work.', 'AWS')
ok('strip false clause keeps following anchored clause',
  s1 === 'Built MERN APIs for HIPAA workflows, including JPA as part of this work.', s1)
const multi = stripNoSenseWeaves([sync({
  bulletId: 'b1',
  original: 'Built MERN stack APIs with JWT authentication and MongoDB for HIPAA workflows.',
  addedKeywords: ['AWS', 'Kafka'],
}, 'Built MERN stack APIs, including AWS as part of this work, including JPA as part of this work, including Kafka as part of this work.')])
ok('stripNoSense two false clauses: both stripped, anchored JPA clause + declaration survive',
  multi.stripped.map((x) => x.skill).join() === 'AWS,Kafka' &&
  multi.bullets[0].rewritten.includes('including JPA') &&
  !multi.bullets[0].rewritten.includes('AWS') &&
  !multi.bullets[0].rewritten.includes('Kafka'),
  JSON.stringify(multi.bullets[0].rewritten))

// 2. Prep + false skill + and + real tool keeps prep + real tool.
ok('strip "using AWS and Docker" -> "using Docker"',
  stripSkillMention('Built services using AWS and Docker for deployment pipelines.', 'AWS') ===
  'Built services using Docker for deployment pipelines.')
ok('strip "with AWS and Docker" -> "with Docker"',
  stripSkillMention('Built APIs with AWS and Docker for internal teams.', 'AWS') ===
  'Built APIs with Docker for internal teams.')

// 3. Duplicate writer weave consumes one budget slot.
const mk = (id, orig, rw, kw = []) => sync(
  { bulletId: id, section: 'experience', original: orig, addedKeywords: kw }, rw)
const dup = applyJdWeaveFallback([
  mk('b1', 'Built REST APIs with JWT authentication and role-based access control for users.',
    'Built REST APIs with JWT authentication, including Secure development as part of this work.', ['Secure development']),
  mk('b2', 'Implemented Spring Security with JWT tokens and RBAC authorization for admin users.',
    'Implemented Spring Security with JWT tokens, including Secure development as part of this work.', ['Secure development']),
  mk('b3', 'Diagnosed production incidents and fixed defects in payment services for users.',
    'Diagnosed production incidents and fixed defects in payment services.'),
  mk('b4', 'Debugged failing checkout flows and resolved defects in order services.',
    'Debugged failing checkout flows and resolved defects in order services.'),
  mk('b6', 'Documented API specifications and wrote technical guides for integration teams.',
    'Documented API specifications and wrote technical guides for integration teams.'),
  mk('b7', 'Added structured logging, metrics dashboards and error tracking with alerts for services.',
    'Added structured logging and error tracking with alerts for services.'),
  mk('b8', 'Designed MongoDB collections with indexes and schema validation for orders.',
    'Designed MongoDB collections with indexes for orders.'),
], { plans: [
  { skill: 'Secure development', lane: 'weave_anchor', anchorBulletId: 'b1' },
  { skill: 'Troubleshooting', lane: 'weave_anchor', anchorBulletId: 'b3' },
  { skill: 'Debugging', lane: 'weave_anchor', anchorBulletId: 'b4' },
  { skill: 'Technical documentation', lane: 'weave_anchor', anchorBulletId: 'b6' },
  { skill: 'Observability', lane: 'weave_anchor', anchorBulletId: 'b7' },
  { skill: 'Schema design', lane: 'weave_anchor', anchorBulletId: 'b8' },
] })
ok('duplicate writer weave: budget counts skill once, wovenTotal reaches 6',
  dup.weaveGate.wovenTotal === 6 &&
  /schema design/i.test(dup.bullets.find((b) => b.bulletId === 'b8').rewritten),
  `total=${dup.weaveGate.wovenTotal} skipped=${JSON.stringify(dup.skipped)}`)

// 4. Original-present skill is proven, not woven.
const origPresent = sync({
  bulletId: 'b1',
  original: 'Built REST APIs with secure development practices and JWT authentication for users.',
  addedKeywords: ['Secure development'],
}, 'Built REST APIs with secure development practices and JWT authentication for users.')
const gate = recomputeWeaveGate([origPresent],
  { plans: [{ skill: 'Secure development', lane: 'weave_anchor', anchorBulletId: 'b1' }] })
ok('recompute: original-present skill not counted woven, not remaining-unwoven',
  gate.wovenTotal === 0 && gate.remainingAnchoredUnwoven.length === 0 &&
  (gate.alreadyPresentInOriginal || []).some((x) => x.skill === 'Secure development'),
  JSON.stringify(gate))
const fb = applyJdWeaveFallback([origPresent,
  mk('b3', 'Diagnosed production incidents and fixed defects in payment services for users.',
    'Diagnosed production incidents and fixed defects in payment services.')],
{ plans: [
  { skill: 'Secure development', lane: 'weave_anchor', anchorBulletId: 'b1' },
  { skill: 'Troubleshooting', lane: 'weave_anchor', anchorBulletId: 'b3' },
] })
ok('fallback: original-present does not eat budget; real weave still appended',
  fb.weaveGate.wovenTotal === 1 &&
  fb.weaveGate.anchoredWoven[0].skill === 'Troubleshooting',
  JSON.stringify(fb.weaveGate.anchoredWoven))

// 5. Planner must not crash on malformed classified entries
// (null entry / missing provenSkills) — a crash kills the report.
import { planWeaves } from '../agents/resume/bulletEngine/weavePlanner.js'
let plannerOk = false
try {
  const r = planWeaves({
    classified: [null,
      { bulletId: 'b1', section: 'experience', text: 'Built REST APIs with JWT authentication and role-based access.' },
      { bulletId: 'b2', section: 'experience', text: 'Diagnosed production incidents and fixed defects.', provenSkills: 'nope' }],
    missingSkillsEvidence: [
      { skill: 'Secure development', jdCount: 50, totalJds: 100 },
      { skill: 'Troubleshooting', jdCount: 40, totalJds: 100 }],
  })
  plannerOk = r.weaveGate.anchoredCandidates === 2
} catch { plannerOk = false }
ok('planner: malformed classified entries do not crash, anchors still assigned', plannerOk)

console.log(`\nlaneA weave strip/budget: ${pass} pass, ${fail} fail`)
process.exit(fail ? 1 : 0)
