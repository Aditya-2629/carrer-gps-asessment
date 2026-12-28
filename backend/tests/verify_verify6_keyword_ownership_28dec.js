/**
 * Verify6 keyword-dropped bullets + ownership inflation
 * (28 Dec 2026, Lane C). No paid calls, no LLM.
 *
 * Replays ~/workspace/your_files/alekya-gptoss-verify6-28dec/
 * report.json allBulletRewrites when present (proofReport
 * keywordRetention dropped 6: React/Node.js/MongoDB/Express.js on
 * exp_002_b01, Kubernetes/Azure on exp_002_b05; ownership
 * contributed->decomposed exp_002_b05, supported->delivered
 * exp_003_b06), plus synthetic dictionary cases. The named three
 * bullets are also embedded verbatim so the suite still covers
 * them where the report file is absent.
 *
 * Run: node backend/tests/verify_verify6_keyword_ownership_28dec.js
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  applyKeywordOwnershipGuard, detectOwnershipInflation,
  restoreDroppedKeywords, droppedProvenKeywords,
} from '../agents/resume/bulletEngine/keywordOwnershipGuard.js'
import { checkBulletEngine } from '../agents/resume/bulletEngine/bulletGuards.js'
import { calibrateBulletClaims } from '../agents/resume/bulletEngine/claimCalibration.js'
import { classifyBullet } from '../agents/resume/bulletEngine/bulletParser.js'
import { buildProofReport } from '../agents/resume/bulletEngine/proofReport.js'

let pass = 0; let fail = 0
function check(name, fn) {
  try { fn(); pass += 1; console.log(`  PASS ${name}`) } catch (err) {
    fail += 1; console.log(`  FAIL ${name}: ${err.message}`)
  }
}

const NAMED_KNOWN = ['React', 'Node.js', 'MongoDB', 'Express.js', 'Kubernetes', 'Azure']
const B01 = {
  bulletId: 'exp_002_b01', section: 'experience', isCurrentRole: false,
  original: 'Developed a large-scale Healthcare Management System on the MERN stack (MongoDB, Express.js, React, Node.js) with Next.js, giving clinical and administrative staff HIPAA-compliant workflows for patient care, medical records, and provider communication.',
  rewritten: 'Built a large-scale Healthcare Management System on the MERN stack with Next.js, delivering HIPAA-compliant workflows for patient care, recorded, and provider communication.',
  addedKeywords: [], addedMetrics: [],
}
const B05 = {
  bulletId: 'exp_002_b05', section: 'experience', isCurrentRole: false,
  original: 'Contributed to decomposing the monolith into Docker-based microservices on Azure Kubernetes Service (AKS) and optimized 30+ MongoDB queries with Mongoose, indexing, and aggregation pipelines, improving scalability and maintainability while shortening query response times by 25%.',
  rewritten: 'Decomposed monolith into Docker microservices on AKS and optimized 30+ MongoDB queries with Mongoose indexing and aggregation pipelines, cutting query response times by 25% and boosted scalability and maintainability, including schema design as part of this work.',
  addedKeywords: ['Schema design'], addedMetrics: [],
}
const B06 = {
  bulletId: 'exp_003_b06', section: 'experience', isCurrentRole: false,
  original: 'Supported product features using Git (GitHub/Bitbucket) and Jira, performing peer code reviews, cross-browser testing, and deployments while collaborating with development and QA teams. Helped deliver features on schedule and reduced post-release defects.',
  rewritten: 'Delivered product features using Git (GitHub/Bitbucket) and Jira, performing peer code reviews, cross-browser testing, and deployments while collaborating with development and QA teams.',
  addedKeywords: [], addedMetrics: [],
}

console.log('== verify6 named bullets ==')
check('exp_002_b01 garbled keyword-dropped rewrite reverts; React/Node/Mongo/Express back, garble gone', () => {
  const r = applyKeywordOwnershipGuard([B01], { knownSkills: NAMED_KNOWN })
  assert.equal(r.repairs.length, 1)
  assert.deepEqual(r.repairs[0].droppedKeywords.sort(),
    ['Express.js', 'MongoDB', 'Node.js', 'React'])
  const out = r.bullets[0].rewritten
  for (const kw of NAMED_KNOWN.slice(0, 4)) assert.ok(out.includes(kw), kw)
  assert.ok(!out.includes('recorded, and provider'), out)
  assert.equal(out, B01.original)
})
check('exp_002_b05 contributed restored + Azure/Kubernetes expanded, weave/metric kept', () => {
  const r = applyKeywordOwnershipGuard([B05], { knownSkills: NAMED_KNOWN })
  assert.equal(r.repairs.length, 1)
  const out = r.bullets[0].rewritten
  assert.match(out, /^Contributed to decomposing monolith/)
  assert.ok(out.includes('Azure Kubernetes Service (AKS)'), out)
  assert.ok(out.includes('including schema design as part of this work'), out)
  assert.ok(out.includes('25%') && out.includes('30+ MongoDB'), out)
  assert.deepEqual(r.bullets[0].addedKeywords, ['Schema design'])
})
check('exp_003_b06 supported restored, delivered gone', () => {
  const r = applyKeywordOwnershipGuard([B06], { knownSkills: NAMED_KNOWN })
  const out = r.bullets[0].rewritten
  assert.match(out, /^Supported product features/)
  assert.ok(!/^Delivered/.test(out), out)
})
check('guard detection: contributed->decomposed and supported->delivered are ownership_inflation errors', () => {
  const res = checkBulletEngine({ bullets: [B05,
    { bulletId: 'x', isCurrentRole: false,
      original: 'Supported Excel reporting for managers',
      rewritten: 'Delivered Excel reporting for managers' }],
    knownSkills: NAMED_KNOWN })
  const ids = res.errors.filter((i) => i.type === 'ownership_inflation')
    .map((i) => i.bulletId)
  assert.ok(ids.includes('exp_002_b05') && ids.includes('x'), ids.join(','))
  assert.ok(res.errors.some((i) => i.type === 'keyword_dropped' &&
    /Kubernetes/.test(i.detail) && /Azure/.test(i.detail)))
})

console.log('== verify6 full report replay ==')
const reportPath = path.join(path.dirname(fileURLToPath(import.meta.url)),
  '..', '..', '..', 'your_files', 'alekya-gptoss-verify6-28dec', 'report.json')
if (fs.existsSync(reportPath)) {
  const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'))
  const wall = Object.values(report.categorizedSkills || {}).flat()
  const knownSkills = [...wall, ...NAMED_KNOWN]
  const bullets = report.allBulletRewrites.map((b) => ({
    ...b, isCurrentRole: b.bulletId.startsWith('exp_001'),
  }))
  check('full replay: exactly the 3 faulty bullets repaired, other 25 untouched', () => {
    const r = applyKeywordOwnershipGuard(bullets, { knownSkills })
    assert.deepEqual(r.repairs.map((x) => x.bulletId).sort(),
      ['exp_002_b01', 'exp_002_b05', 'exp_003_b06'])
    for (const b of r.bullets) {
      if (!['exp_002_b01', 'exp_002_b05', 'exp_003_b06'].includes(b.bulletId)) {
        const orig = bullets.find((x) => x.bulletId === b.bulletId)
        assert.equal(b.rewritten, orig.rewritten, b.bulletId)
      }
    }
  })
  check('full replay after guard: no keyword_dropped / ownership_inflation, retention dropped = []', () => {
    const r = applyKeywordOwnershipGuard(bullets, { knownSkills })
    const res = checkBulletEngine({ bullets: r.bullets, knownSkills })
    assert.ok(!res.errors.some((i) => i.type === 'keyword_dropped'),
      JSON.stringify(res.errors.filter((i) => i.type === 'keyword_dropped')))
    assert.ok(!res.errors.some((i) => i.type === 'ownership_inflation'),
      JSON.stringify(res.errors.filter((i) => i.type === 'ownership_inflation')))
    const proof = buildProofReport({
      classifiedOriginals: bullets.map((b) =>
        classifyBullet(b.original, { bulletId: b.bulletId, knownSkills })),
      rewrittenBullets: r.bullets,
    })
    assert.deepEqual(proof.keywordRetention.dropped, [])
    assert.equal(proof.keywordRetention.retentionPct, 100)
    // Idempotent: second pass repairs nothing.
    assert.equal(applyKeywordOwnershipGuard(r.bullets, { knownSkills }).repairs.length, 0)
  })
} else {
  console.log('  SKIP full report replay (report.json not present); named bullets above cover the faults')
}

console.log('== keyword reinsertion shapes ==')
check('parenthetical expansion restored after retained anchor (no garble)', () => {
  const r = restoreDroppedKeywords(B01.original,
    'Built a large-scale Healthcare Management System on the MERN stack with Next.js, delivering HIPAA-compliant workflows for patient care, medical records, and provider communication.',
    { knownSkills: NAMED_KNOWN })
  assert.equal(r.reverted, false)
  assert.ok(r.text.includes('MERN stack (MongoDB, Express.js, React, Node.js)'), r.text)
  assert.deepEqual(droppedProvenKeywords(B01.original, r.text, { knownSkills: NAMED_KNOWN }), [])
})
check('generic clause reinsertion before weave tail; declarations survive', () => {
  const b = { bulletId: 'g1', section: 'experience', isCurrentRole: false,
    original: 'Automated reports in Python and Pandas with DAX measures, reducing time by 20%',
    rewritten: 'Automated reports in Python, reducing time by 20%, including forecasting as part of this work.',
    addedKeywords: ['Forecasting'], addedMetrics: [] }
  const r = applyKeywordOwnershipGuard([b], { knownSkills: ['Python', 'Pandas', 'DAX'] })
  const out = r.bullets[0].rewritten
  assert.ok(out.includes('using Pandas and DAX'), out)
  assert.ok(out.endsWith('including forecasting as part of this work.'), out)
  assert.deepEqual(r.bullets[0].addedKeywords, ['Forecasting'])
})
check('unclean restore reverts and clears added metric/keyword declarations', () => {
  const b = { bulletId: 'g2', section: 'experience', isCurrentRole: false,
    original: 'Built Pandas pipelines for patient care, medical records, and provider communication across the platform',
    rewritten: `Built pipelines for patient care, recorded, and provider communication ${'across many regional clinic systems '.repeat(8)}covering 40% faster reporting.`,
    addedKeywords: ['Forecasting'], addedMetrics: ['40% faster reporting'] }
  const r = applyKeywordOwnershipGuard([b], { knownSkills: ['Pandas'] })
  assert.equal(r.bullets[0].rewritten, b.original)
  assert.deepEqual(r.bullets[0].addedKeywords, [])
  assert.deepEqual(r.bullets[0].addedMetrics, [])
  assert.deepEqual(r.repairs[0].removedAddedMetrics, ['40% faster reporting'])
})
check('alias rename is not a drop (Postgres -> PostgreSQL untouched)', () => {
  const r = applyKeywordOwnershipGuard([{ bulletId: 'g3', isCurrentRole: false,
    original: 'Wrote Postgres queries for audits',
    rewritten: 'Wrote PostgreSQL queries for audits' }], { knownSkills: [] })
  assert.equal(r.repairs.length, 0)
})

console.log('== ownership dictionary (past + present) ==')
const own = (original, rewritten, isCurrentRole = false) =>
  applyKeywordOwnershipGuard([{ bulletId: 'o', section: 'experience',
    isCurrentRole, original, rewritten }], { knownSkills: [] }).bullets[0].rewritten
check('weak openers restored at original level, tense-aware', () => {
  assert.match(own('Contributed to decomposing the monolith into microservices',
    'Decomposed the monolith into microservices'), /^Contributed to decomposing/)
  assert.match(own('Contributing to decomposing the monolith into microservices',
    'Decompose the monolith into microservices', true), /^Contribute to decomposing/)
  assert.match(own('Supported product features using Git and Jira',
    'Delivered product features using Git and Jira'), /^Supported product features/)
  assert.match(own('Supporting product features using Git and Jira',
    'Deliver product features using Git and Jira', true), /^Support product features/)
  assert.match(own('Collaborated with UX designers using Zeplin to translate wireframes into interfaces',
    'Translated wireframes into pixel-perfect interfaces'), /^Collaborated to translate/)
  assert.match(own('Partnering with QA teams to validate screen-reader compatibility',
    'Validate screen-reader compatibility in JAWS and NVDA', true), /^Partner to validate/)
  assert.match(own('Helped build SQL dashboards for leadership',
    'Built SQL dashboards for leadership'), /^Helped build/)
  assert.match(own('Assisted in developing Excel reporting for managers',
    'Developed Excel reporting for managers'), /^Assisted in developing/)
  assert.match(own('Participated in delivering the migration programme',
    'Delivered the migration programme'), /^Participated in delivering/)
  assert.match(own('Supported the dashboard migration',
    'Co-led the dashboard migration'), /^Supported/)
  assert.match(own('Supported the dashboard migration',
    'Contributed to the dashboard migration'), /^Supported/)
})
check('managing/coordinating escalates only to led-class', () => {
  assert.match(own('Managing DEV, SIT, and UAT releases with Git and Jira in a 3-person team',
    'Led DEV, SIT, and UAT releases with Git and Jira in a 3-person team', true),
    /^Manage DEV/)
  assert.match(own('Coordinated vendor onboarding across regions',
    'Drove vendor onboarding across regions'), /^Coordinated/)
  // Same-level present form is not inflation.
  assert.equal(detectOwnershipInflation(
    'Managing DEV, SIT, and UAT releases with Git and Jira, contributing to a 30% reduction',
    'Manage DEV, SIT, and UAT releases with Git and Jira, contributing to a 30% reduction'), null)
  assert.equal(detectOwnershipInflation(
    'Partnering with QA and offshore teams to validate compatibility',
    'Partner with QA and offshore teams to validate compatibility'), null)
})
check('exemptions: original solo verb, original led, result-first with weak retained', () => {
  assert.equal(detectOwnershipInflation(
    'Implemented Figma prototypes as responsive React components in collaboration with UX designers',
    'Implemented Figma prototypes as responsive React components'), null)
  assert.equal(detectOwnershipInflation(
    'Leading Bootstrap migration of shared UI components',
    'Lead migration of shared UI components'), null)
  assert.equal(detectOwnershipInflation(
    'Drove automated testing using Jasmine and Karma',
    'Drove automated testing using Jasmine and Karma'), null)
  assert.equal(detectOwnershipInflation(
    'Supported Excel reporting for managers, reducing errors',
    'Reduced reporting errors by supporting Excel reporting for managers'), null)
  // Original solo second verb survives opener repair (optimized).
  assert.match(own(B05.original, B05.rewritten), /and optimized 30\+ MongoDB/)
})
check('clause escalation repaired (supported X and delivered Y)', () => {
  const out = own('Supported Excel reporting for managers on ad hoc requests',
    'Supported Excel reporting for managers and delivered weekly packs for leadership')
  assert.ok(!/and delivered/.test(out), out)
  assert.match(out, /supported delivering weekly packs/i)
})
check('claim calibration integration: writer inflation + keyword drop repaired in one pass', () => {
  const r = calibrateBulletClaims([{ bulletId: 'c1', section: 'experience',
    isCurrentRole: false,
    original: 'Supported Pandas reporting for managers, reducing errors by 10%',
    rewritten: 'Delivered reporting for managers, reducing errors by 10%.',
    addedKeywords: [], addedMetrics: [] }],
    { knownSkills: ['Pandas'], claimedSkills: ['Pandas'] })
  assert.match(r.bullets[0].rewritten, /^Supported/)
  assert.ok(r.bullets[0].rewritten.includes('Pandas'), r.bullets[0].rewritten)
  assert.ok(r.changes[0].changes.some((c) =>
    c.type.startsWith('keyword_ownership_')))
})

console.log(`\nverify_verify6_keyword_ownership_28dec: ${pass} pass, ${fail} fail`)
process.exit(fail ? 1 : 0)
