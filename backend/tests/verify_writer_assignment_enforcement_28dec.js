/**
 * Writer assignment enforcement (28 Dec 2026, Alekya GPT-OSS verify
 * run 2): writer skipped anchored assignments (Code reviews only
 * declared in addedKeywords, never written; Technical documentation
 * dropped), fallback then skipped both as no_natural_clause, and
 * CSS was reported missing while CSS3 sat in the resume.
 *
 * Stub fixtures only, blank API keys, no network / paid calls.
 * Run: OPENROUTER_API_KEY= GROQ_API_KEY= node tests/verify_writer_assignment_enforcement_28dec.js
 */
import assert from 'node:assert/strict'
import { applyJdWeaveFallback } from '../agents/resume/bulletEngine/jdWeaveFallback.js'
import { anchorScore, skillSense } from '../agents/resume/bulletEngine/anchorScore.js'
import { canonicalSkillKey, sameSkill } from '../agents/resume/bulletEngine/bulletParser.js'
import { buildBulletEnginePlan } from '../agents/resume/bulletEngine/index.js'
import {
  canonicalizeSkillName, keywordMatchesText, computeKeywordAlignment,
} from '../agents/resume/market/keywordAlignment.js'

let pass = 0, fail = 0
function check(name, fn) {
  try { fn(); pass += 1; console.log(`PASS ${name}`) } catch (e) {
    fail += 1; console.log(`FAIL ${name}: ${e.message}`)
  }
}
const item = (bulletId, text) => ({
  bulletId, section: 'experience', company: 'SampleCo',
  roleTitle: 'Senior Full Stack Developer', isCurrentRole: false, text,
})
const ev = (skill, count) => ({ skill, count, totalJds: 92, requiredCount: count, preferredCount: 0 })

// Alekya-shape: 6 anchored assignments (2 with no hand-written clause
// before this fix, 1 generic unmapped label), AWS/Kafka wall-only.
const bullets = [
  item('experience_0_b4', 'Applied React lazy loading, code splitting and reusable components to optimize data structures'),
  item('experience_0_b3', 'Wrote technical specifications and migration guides for the CMS replacement'),
  item('experience_1_b3', 'Decomposed a monolith into Docker microservices deployed on Azure with automated deployment pipelines'),
  item('experience_1_b8', 'Wrote Python scripts to automate data validation and reporting across MongoDB stores'),
  item('experience_1_b1', 'Built REST APIs with Java and Spring Boot for patient record workflows'),
  item('experience_2_b1', 'Improved performance of reporting queries through index tuning and caching'),
  item('experience_2_b2', 'Built React and Redux interfaces for healthcare management screens'),
]
const plan = buildBulletEnginePlan({
  bulletItems: bullets,
  missingSkillsEvidence: [
    ev('Code reviews', 19), ev('Technical documentation', 8), ev('CI/CD', 20),
    ev('Test Automation', 12), ev('JSON', 15), ev('Performance Optimization', 10),
    ev('AWS', 30), ev('Kafka', 9),
  ],
  jdSampleSize: 92,
})

check('plan anchors 6 assignments; AWS/Kafka wall-only', () => {
  assert.ok(plan.skillAssignments.length >= 6, JSON.stringify(plan.skillAssignments))
  const wall = plan.wallOnlyPrepVerify.map((w) => w.skill)
  assert.ok(wall.includes('AWS') && wall.includes('Kafka'), wall.join(','))
})

check('writer-skipped + declared-only assignments clause-appended, wovenTotal >= 6', () => {
  const writer = bullets.map((b) => ({
    bulletId: b.bulletId, section: 'experience', original: b.text,
    rewritten: `${b.text}.`,
    // Alekya run 2 false weave: declared, never written into text.
    addedKeywords: b.bulletId === 'experience_0_b4' ? ['Code reviews'] : [],
    addedMetrics: [],
  }))
  const r = applyJdWeaveFallback(writer, plan.weavePlan)
  assert.ok(r.weaveGate.wovenTotal >= 6, JSON.stringify(r.weaveGate))
  assert.equal(r.weaveGate.status, 'anchored_weave_target_met')
  assert.equal(r.weaveGate.remainingAnchoredUnwoven.length, 0)
  for (const skill of ['Code reviews', 'Technical documentation']) {
    const w = r.woven.find((x) => x.skill === skill)
    assert.ok(w, `${skill} not force-appended: ${JSON.stringify(r.skipped)}`)
    const bullet = r.bullets.find((b) => b.bulletId === w.bulletId)
    assert.ok(bullet.rewritten.toLowerCase().includes(skill.toLowerCase()), bullet.rewritten)
    assert.ok(skillSense(skill, bullet.original).sense, `${skill} anchor must pass`)
    assert.ok(bullet.addedKeywords.includes(skill))
  }
  for (const w of r.weaveGate.anchoredWoven) assert.ok(w.anchorScore >= 2, JSON.stringify(w))
  const allText = r.bullets.map((b) => b.rewritten).join('\n')
  assert.ok(!/\bAWS\b/.test(allText) && !/\bKafka\b/.test(allText), 'wall-only skill force-woven')
  assert.ok(r.weaveGate.wallOnlyPrepVerify.some((w) => w.skill === 'AWS'))
})

check('skillAssignments-only plan shape is also enforced', () => {
  const writer = bullets.map((b) => ({
    bulletId: b.bulletId, section: 'experience', original: b.text,
    rewritten: `${b.text}.`, addedKeywords: [], addedMetrics: [],
  }))
  const r = applyJdWeaveFallback(writer, {
    skillAssignments: plan.skillAssignments,
    wallOnlyPrepVerify: plan.wallOnlyPrepVerify,
  })
  assert.ok(r.weaveGate.wovenTotal >= 6, JSON.stringify(r.weaveGate))
})

check('assigned bullet blocked -> reassigned to another anchored bullet', () => {
  const two = [
    item('r1', 'Ran regression testing and UAT checks before each release'),
    item('r2', 'Automated regression tests and validation checks for stakeholder reporting'),
    item('r3', 'Built React dashboards for stakeholder reporting'),
  ]
  // Hand-built plan: Test Automation assigned r2, Stakeholder r3.
  const weavePlan = { plans: [
    { skill: 'Test Automation', lane: 'weave_anchor', anchorBulletId: 'r2' },
    { skill: 'Stakeholder Management', lane: 'weave_anchor', anchorBulletId: 'r3' },
  ] }
  // Writer puts Stakeholder Management on r2 (anchored there), blocking
  // Test Automation's assigned bullet; r1 also anchors Test Automation.
  const writer = two.map((b) => ({
    bulletId: b.bulletId, section: 'experience', original: b.text,
    rewritten: b.bulletId === 'r2'
      ? `${b.text}, including stakeholder management across the reporting cycle.`
      : `${b.text}.`,
    addedKeywords: b.bulletId === 'r2' ? ['Stakeholder Management'] : [],
    addedMetrics: [],
  }))
  const r = applyJdWeaveFallback(writer, weavePlan)
  const w = r.woven.find((x) => x.skill === 'Test Automation')
  assert.ok(w, JSON.stringify({ woven: r.woven, skipped: r.skipped }))
  assert.equal(w.bulletId, 'r1')
  assert.equal(w.source, 'code_fallback_anchored_reassigned')
  assert.ok(skillSense('Test Automation', r.bullets.find((b) => b.bulletId === w.bulletId).original).sense)
})

check('honest shortfall when no anchored candidates remain (never faked)', () => {
  const few = [item('h1', 'Built REST APIs with Java and Spring Boot for patient workflows')]
  const p = buildBulletEnginePlan({
    bulletItems: few,
    missingSkillsEvidence: [ev('JSON', 15), ev('AWS', 30), ev('Kafka', 9), ev('Terraform', 8)],
    jdSampleSize: 92,
  })
  const writer = few.map((b) => ({
    bulletId: b.bulletId, section: 'experience', original: b.text,
    rewritten: `${b.text}.`, addedKeywords: [], addedMetrics: [],
  }))
  const r = applyJdWeaveFallback(writer, p.weavePlan)
  assert.equal(r.weaveGate.wovenTotal, 1, JSON.stringify(r.weaveGate))
  assert.equal(r.weaveGate.honestShortfall, true)
  assert.equal(r.weaveGate.status, 'honest_shortfall_no_anchor')
  assert.equal(r.weaveGate.remainingAnchoredUnwoven.length, 0)
  assert.ok(!/AWS|Kafka|Terraform/.test(r.bullets[0].rewritten))
})

// ---------- CSS / CSS3 alias ----------
check('CSS/CSS3 alias at shared normalization points', () => {
  assert.equal(canonicalizeSkillName('CSS3'), 'CSS')
  assert.equal(canonicalizeSkillName('css'), 'CSS')
  assert.equal(canonicalSkillKey('CSS3'), canonicalSkillKey('CSS'))
  assert.ok(sameSkill('CSS', 'CSS3'))
  assert.ok(keywordMatchesText('CSS', 'Skills: HTML5, CSS3, React'))
  assert.ok(keywordMatchesText('CSS3', 'Skills: HTML, CSS, React'))
  assert.ok(!keywordMatchesText('CSS', 'Skills: HTML5, React'))
  assert.equal(anchorScore('CSS', 'Styled responsive layouts with CSS3 and Flexbox').score, 3)
  assert.equal(anchorScore('CSS3', 'Styled layouts with CSS grid').score, 3)
})

check('CSS3 in resume => CSS not missing in keyword alignment', () => {
  const resume = {
    candidate: { targetRole: 'Senior Full Stack Developer' },
    summary: 'Full stack developer building React and Java services.',
    skills: ['React', 'Java', 'HTML5', 'CSS3', 'TypeScript'],
    experiences: [{ role: 'Senior Full Stack Developer', company: 'Acme', bullets: [
      'Built React interfaces with HTML5 and CSS3 for enterprise HR applications.',
      'Built Java Spring Boot REST APIs serving production traffic.',
    ] }],
    projects: [],
  }
  const marketProfile = {
    bucketKey: 'software-engineer::full-stack::6-8', sampleSize: 92,
    skills: [
      { name: 'React', count: 60, percentage: 65, category: 'Core' },
      { name: 'Java', count: 58, percentage: 63, category: 'Core' },
      { name: 'CSS3', count: 20, percentage: 22, category: 'Core' },
      { name: 'CSS', count: 15, percentage: 16, category: 'Core' },
      { name: 'Kafka', count: 14, percentage: 15, category: 'Core' },
    ],
    jobs: Array.from({ length: 92 }, () => ({ title: 'Senior Full Stack Developer', skills: ['React', 'Java'] })),
  }
  const ka = computeKeywordAlignment({ canonicalResume: resume, targetRole: 'Senior Full Stack Developer', marketProfile })
  const missing = [...(ka.missingFromResume || []), ...(ka.missingCoreSkills || [])]
  assert.ok(!missing.some((s) => /^css3?$/i.test(s)), `CSS wrongly missing: ${missing.join(',')}`)
  assert.ok(!(ka.targetKeywords || []).includes('CSS3'), 'CSS3/CSS must merge to one canonical target')
})

console.log(`\nTOTAL pass=${pass} fail=${fail}`)
if (fail > 0) process.exitCode = 1
