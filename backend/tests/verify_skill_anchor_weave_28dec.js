/**
 * Skill-anchor weave + invented-outcome guard (28 Dec 2026, Alekya
 * GPT-OSS local run: only 2 added keywords woven, AWS woven with no
 * anchor, C++/troubleshooting/debugging/Windows/Bash/Redis never
 * assigned).
 *
 * Fix 1: code-side skill -> anchored-bullet mapping in the writer
 * brief; wovenTotal >= 6 counting ONLY anchored weaves (anchor check
 * per woven skill); no-anchor skills explicitly wall-only +
 * prep-verify, never woven; fewer than 6 anchored candidates is an
 * honest shortfall, never a forced false weave.
 * Fix 6: a new outcome phrase absent from the original bullet and
 * the metric plan rolls back to the original + flag; suggested
 * metrics from the metric plan stay allowed.
 *
 * Stub fixtures only. No live LLM/OpenRouter/Apify call runs.
 * Run: OPENROUTER_API_KEY= APIFY_TOKEN= node backend/tests/verify_skill_anchor_weave_28dec.js
 */
import assert from 'node:assert/strict'
import { anchorScore, skillSense } from '../agents/resume/bulletEngine/anchorScore.js'
import { buildBulletEnginePlan, evaluateRewrittenBullets } from '../agents/resume/bulletEngine/index.js'
import { applyJdWeaveFallback } from '../agents/resume/bulletEngine/jdWeaveFallback.js'
import {
  checkBulletEngine, detectInventedOutcomes, applyInventedOutcomeGuard,
} from '../agents/resume/bulletEngine/bulletGuards.js'

let pass = 0, fail = 0
const fails = []
function check(name, fn) {
  try { fn(); pass += 1; console.log(`PASS ${name}`) } catch (e) {
    fail += 1; fails.push(`${name}: ${e.message}`); console.log(`FAIL ${name}: ${e.message}`)
  }
}
const item = (bulletId, text) => ({
  bulletId, section: 'experience', company: 'SampleCo',
  roleTitle: 'Software Engineer', isCurrentRole: false, text,
})
const ev = (skill, count) => ({ skill, count, totalJds: 50, requiredCount: count, preferredCount: 0 })

// ---------- anchor sense: activity labels vs named tools ----------
check('troubleshooting/debugging anchor on defect-fixing work', () => {
  const b = 'Fixed defects and bugs in payment APIs, tracing root causes with the QA team'
  assert.ok(skillSense('troubleshooting', b).sense, JSON.stringify(anchorScore('troubleshooting', b)))
  assert.ok(skillSense('debugging', b).sense, JSON.stringify(anchorScore('debugging', b)))
})
check('debugging does NOT anchor on incident/support work alone', () => {
  const b = 'Resolved production issues and incidents for the support team during releases'
  assert.ok(skillSense('troubleshooting', b).sense)
  assert.ok(!skillSense('debugging', b).sense, JSON.stringify(anchorScore('debugging', b)))
})
check('named tools stay blocked without naming: C++/Windows/Bash/Redis/AWS', () => {
  assert.equal(anchorScore('C++', 'Built Java and TypeScript microservices with REST APIs').blocked, true)
  assert.equal(anchorScore('Bash', 'Wrote shell scripts to automate deployment and server configuration').blocked, true)
  assert.equal(anchorScore('Windows', 'Automated deployment pipelines across server environments').blocked, true)
  assert.equal(anchorScore('Redis', 'Optimized MongoDB queries and added in-memory caching to cut API response time').blocked, true)
  assert.equal(anchorScore('AWS', 'Prototyped Spring AI within Spring Boot microservices for HR CMS tagging').blocked, true)
  assert.ok(skillSense('Bash', 'Wrote Bash scripts to automate deployment checks').sense)
})

// ---------- Fix 1: assignment mapping + brief + fallback to >= 6 ----------
const sixBullets = [
  item('b1', 'Fixed defects and bugs in payment APIs, tracing root causes with the QA team'),
  item('b2', 'Resolved production issues and incidents for the support team during releases'),
  item('b3', 'Ran regression testing and UAT checks with business users before each release'),
  item('b4', 'Automated deployment pipelines for Spring Boot services across environments'),
  item('b5', 'Built REST APIs with Spring Boot and MongoDB for patient records'),
  item('b6', 'Ran data quality checks on reporting tables before weekly stakeholder reporting'),
  item('b7', 'Gathered requirements with stakeholders and wrote acceptance criteria for workflow changes'),
  item('b8', 'Traced reporting anomalies back to their root causes in source systems'),
]
const sixMissing = [
  ev('troubleshooting', 5), ev('debugging', 5), ev('Test Automation', 8),
  ev('CI/CD', 9), ev('JSON', 7), ev('Stakeholder Management', 6), ev('Root Cause Analysis', 6),
]
const plan6 = buildBulletEnginePlan({ bulletItems: sixBullets, missingSkillsEvidence: sixMissing, jdSampleSize: 50 })

check('plan assigns anchored bullets (matching, not greedy starvation)', () => {
  assert.ok(plan6.skillAssignments.length >= 6, JSON.stringify(plan6.skillAssignments))
  const bySkill = Object.fromEntries(plan6.skillAssignments.map((a) => [a.skill, a.bulletId]))
  // debugging only anchors b1; troubleshooting must take b2, not starve it.
  assert.equal(bySkill.debugging, 'b1', JSON.stringify(bySkill))
  assert.equal(bySkill.troubleshooting, 'b2', JSON.stringify(bySkill))
  for (const a of plan6.skillAssignments) assert.ok(a.anchorScore >= 2, JSON.stringify(a))
  assert.equal(plan6.weaveGate.honestShortfall, false)
})
check('brief carries skillAssignments + per-bullet anchor instruction', () => {
  assert.ok(plan6.brief.skillAssignments.length >= 6)
  assert.equal(plan6.brief.weaveGate.target, 6)
  const anchored = plan6.brief.bullets.filter((b) => b.anchorSkills.length > 0)
  assert.ok(anchored.length >= 6, `anchored brief bullets=${anchored.length}`)
  assert.match(anchored[0].anchorSkills[0].instruction, /Weave .* into this bullet only/)
  assert.ok(plan6.brief.rules.some((r) => /skillAssignments is the code-side mapping/.test(r)))
})
check('fallback fills to wovenTotal >= 6, every counted weave anchored', () => {
  const writer = sixBullets.map((b) => ({
    bulletId: b.bulletId, section: 'experience', original: b.text,
    rewritten: `${b.text}.`, addedKeywords: [], addedMetrics: [],
  }))
  const r = applyJdWeaveFallback(writer, plan6.weavePlan)
  assert.ok(r.weaveGate.wovenTotal >= 6, JSON.stringify(r.weaveGate))
  assert.equal(r.weaveGate.status, 'anchored_weave_target_met')
  for (const w of r.weaveGate.anchoredWoven) {
    assert.ok(w.anchorScore >= 2, JSON.stringify(w))
    const bullet = r.bullets.find((b) => b.bulletId === w.bulletId)
    assert.ok(bullet.rewritten.toLowerCase().includes(w.skill.toLowerCase()),
      `${w.skill} not literally in ${w.bulletId}: ${bullet.rewritten}`)
    assert.ok(skillSense(w.skill, bullet.original).sense, `${w.skill} anchor check failed`)
  }
})

// ---------- AWS no-anchor + honest shortfall (Alekya shape) ----------
const alekyaBullets = [
  item('a1', 'Prototyped Spring AI within Spring Boot microservices to explore AI-assisted content tagging for the HR CMS'),
  item('a2', 'Built REST APIs with Java, Spring Boot and MongoDB supporting patient care workflows'),
  item('a3', 'Developed React and Redux interfaces for healthcare management screens'),
]
const planShort = buildBulletEnginePlan({
  bulletItems: alekyaBullets,
  missingSkillsEvidence: [ev('C++', 18), ev('Windows', 4), ev('Bash', 3), ev('Redis', 3), ev('JSON', 7)],
  skillsToProve: ['AWS', 'Git'],
  jdSampleSize: 50,
})
check('no-anchor skills are wall-only + prep-verify in plan and brief, never assigned', () => {
  const wall = planShort.wallOnlyPrepVerify.map((w) => w.skill)
  for (const sk of ['C++', 'Windows', 'Bash', 'Redis', 'AWS', 'Git']) {
    assert.ok(wall.includes(sk), `${sk} not wall-only: ${wall}`)
    const p = planShort.weavePlan.plans.find((x) => x.skill === sk)
    assert.equal(p.disposition, 'wall_only_prep_verify', JSON.stringify(p))
    assert.equal(p.anchorBulletId, null)
  }
  const briefWall = planShort.brief.wallOnlyPrepVerify.map((w) => w.skill)
  assert.ok(briefWall.includes('AWS') && briefWall.includes('C++'))
  assert.match(planShort.brief.wallOnlyPrepVerify[0].instruction, /Never weave/)
  assert.ok(!planShort.skillAssignments.some((a) => a.skill === 'AWS'))
})
check('<6 anchored candidates = honest shortfall, no forced weave', () => {
  assert.equal(planShort.weaveGate.anchoredCandidates, 1, JSON.stringify(planShort.weaveGate))
  assert.equal(planShort.weaveGate.shortfall, 5)
  assert.equal(planShort.weaveGate.honestShortfall, true)
  assert.equal(planShort.weaveGate.status, 'honest_shortfall_no_anchor')
  const writer = alekyaBullets.map((b) => ({
    bulletId: b.bulletId, section: 'experience', original: b.text,
    rewritten: `${b.text}.`, addedKeywords: [], addedMetrics: [],
  }))
  const r = applyJdWeaveFallback(writer, planShort.weavePlan)
  assert.equal(r.weaveGate.wovenTotal, 1, JSON.stringify(r.weaveGate))
  assert.equal(r.weaveGate.honestShortfall, true)
  const allText = r.bullets.map((b) => b.rewritten).join('\n')
  for (const sk of ['C++', 'Windows', 'Bash', 'Redis', 'AWS']) {
    assert.ok(!allText.includes(sk), `${sk} force-woven into: ${allText}`)
  }
  assert.ok(r.weaveGate.wallOnlyPrepVerify.some((w) => w.skill === 'AWS'))
})
check('writer AWS weave with no anchor does not count toward wovenTotal', () => {
  const writer = alekyaBullets.map((b) => ({
    bulletId: b.bulletId, section: 'experience', original: b.text,
    rewritten: b.bulletId === 'a1' ? `${b.text} on AWS.` : `${b.text}.`,
    addedKeywords: b.bulletId === 'a1' ? ['AWS'] : [], addedMetrics: [],
  }))
  const r = applyJdWeaveFallback(writer, planShort.weavePlan)
  assert.ok(!r.weaveGate.anchoredWoven.some((w) => w.skill === 'AWS'), JSON.stringify(r.weaveGate))
  assert.ok(r.weaveGate.unanchoredWriterWeaves.some((w) => w.skill === 'AWS'))
  const evaluated = evaluateRewrittenBullets({ plan: planShort, rewrittenBullets: writer })
  assert.ok(!evaluated.weaveGate.anchoredWoven.some((w) => w.skill === 'AWS'))
  assert.ok(evaluated.weaveGate.unanchoredWoven.some((w) => w.skill === 'AWS'))
  assert.equal(evaluated.weavePlanSummary.wovenGate.honestShortfall, true)
})

// ---------- Fix 6: invented outcome rollback ----------
check('invented outcome "identified drop-off steps" rolls back + flag', () => {
  const bullets = [{
    bulletId: 'x1', section: 'experience',
    original: 'Built React dashboards tracking weekly KPI trends for business users',
    rewritten: 'Built React dashboards and identified drop-off steps in the signup funnel.',
    addedKeywords: [], addedMetrics: [],
  }]
  const r = applyInventedOutcomeGuard(bullets)
  assert.equal(r.bullets[0].rewritten, bullets[0].original)
  assert.equal(r.rolledBack.length, 1)
  assert.match(r.rolledBack[0].phrases.join(' '), /identified drop-off steps/)
  assert.equal(r.bullets[0].inventedOutcomeRollback.kind, 'invented_outcome_rollback')
  // Idempotent: rolled-back bullet does not re-trigger.
  assert.equal(applyInventedOutcomeGuard(r.bullets).rolledBack.length, 0)
})
check('invented outcome "instituted test automation" (no test work) rolls back via fallback path', () => {
  const writer = [{
    bulletId: 'a2', section: 'experience',
    original: 'Built REST APIs with Java, Spring Boot and MongoDB supporting patient care workflows',
    rewritten: 'Delivered Java Spring Boot services and instituted test automation to ensure reliable patient-care workflows.',
    addedKeywords: ['Test Automation'], addedMetrics: [],
  }]
  const r = applyJdWeaveFallback(writer, planShort.weavePlan)
  assert.equal(r.rolledBack.length, 1, JSON.stringify(r.rolledBack))
  // Invented phrase is gone; writer-assignment enforcement then
  // clause-appends the anchored JSON assignment onto the safe
  // rolled-back text (28 Dec 2026) — original work preserved verbatim.
  assert.ok(!/instituted test automation/i.test(r.bullets[0].rewritten), r.bullets[0].rewritten)
  assert.ok(r.bullets[0].rewritten.startsWith(writer[0].original), r.bullets[0].rewritten)
  assert.deepEqual(r.bullets[0].addedKeywords, ['JSON'])
})
check('suggested metric from metric plan stays allowed (no rollback)', () => {
  const bullet = {
    bulletId: 'm1', section: 'experience',
    original: 'Automated weekly manual reporting workflows for the operations team',
    rewritten: 'Automated weekly reporting workflows and achieved 20% turnaround reduction for the operations team.',
    addedKeywords: [], addedMetrics: ['20% turnaround reduction'],
    metricBasis: 'Suggested turnaround reduction from automating the weekly manual workflow; verify actuals.',
  }
  assert.deepEqual(detectInventedOutcomes(bullet), [])
  assert.equal(applyInventedOutcomeGuard([bullet]).rolledBack.length, 0)
})
check('anchored assigned skill phrase allowed; same phrase unanchored is invented', () => {
  const bullet = {
    bulletId: 'b3', section: 'experience',
    original: 'Ran regression testing and UAT checks with business users before each release',
    rewritten: 'Ran regression testing and instituted test automation framework before each release.',
    addedKeywords: ['Test Automation'], addedMetrics: [],
  }
  assert.ok(detectInventedOutcomes(bullet).length > 0, 'unanchored should flag')
  assert.deepEqual(detectInventedOutcomes(bullet, { anchoredSkills: ['Test Automation'] }), [])
})
check('legitimate paraphrase of original work is not rolled back', () => {
  const bullet = {
    bulletId: 'p1', section: 'experience',
    original: 'Implemented REST APIs and identified root causes of API defects',
    rewritten: 'Implemented REST APIs for patient records and identified root causes of recurring defects.',
    addedKeywords: [], addedMetrics: [],
  }
  assert.deepEqual(detectInventedOutcomes(bullet), [])
})
check('checkBulletEngine errors invented_outcome_claim when rollback has not run', () => {
  const r = checkBulletEngine({
    bullets: [{
      bulletId: 'x1', section: 'experience', isCurrentRole: false,
      original: 'Built React dashboards tracking weekly KPI trends for business users',
      rewritten: 'Built React dashboards and identified drop-off steps in the signup funnel.',
      addedKeywords: [], addedMetrics: [],
    }],
  })
  assert.ok(r.errors.some((i) => i.type === 'invented_outcome_claim'), JSON.stringify(r.issues))
})

console.log(`\nTOTAL pass=${pass} fail=${fail}`)
for (const f of fails) console.log('HOLE:', f)
if (fail > 0) process.exitCode = 1
