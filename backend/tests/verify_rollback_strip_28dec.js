/**
 * Partial rollback + clause truncation guard + skill_no_sense strip
 * (28 Dec 2026, Alekya GPT-OSS verify3):
 *  - code-checks fix gate errors 9->10 and critic fix metrics 4->2 /
 *    JD keywords 2->1 rolled back the WHOLE fix, losing improved
 *    bullets and woven skills;
 *  - appended weave clause shipped with wrong casing ("including
 *    spring Framework") and could truncate mid-word;
 *  - false AWS weave in a HIPAA MERN bullet (experience_1_b0) was
 *    flagged skill_no_sense but still shipped.
 * Stub fixtures only. No live LLM / paid API call runs.
 * Run: node backend/tests/verify_rollback_strip_28dec.js
 */
import assert from 'node:assert/strict'
import {
  mergePartialRollback, currentRoleImperativeStyles, bulletRoleKey,
  runFullResumeRewritePass,
} from '../agents/resume/synthesis/fullResumeRewrite.js'
import { repairFinalTenseBullet } from '../agents/resume/validation/dictionaryRepair.js'
import {
  applyJdWeaveFallback, stripNoSenseWeaves, WEAVE_APPEND_MAX_CHARS,
} from '../agents/resume/bulletEngine/jdWeaveFallback.js'

let pass = 0, fail = 0
function check(name, fn) {
  try { fn(); pass += 1; console.log(`PASS ${name}`) } catch (e) {
    fail += 1; console.log(`FAIL ${name}: ${e.message}`)
  }
}

// ---------- (a) partial rollback keeps woven skill + improved bullet ----------
const savedBullets = [
  { bulletId: 'b1', section: 'experience',
    original: 'Designing React proof-of-concepts on Spring Boot microservices for HR modernization.',
    rewritten: 'Design React proof-of-concepts on Spring Boot microservices for HR modernization, including Spring Framework in the service layer.',
    addedKeywords: ['Spring Framework'], wovenMissingSkills: ['Spring Framework'],
    addedMetrics: ['35K+ users served'] },
  { bulletId: 'b2', section: 'experience',
    original: 'Securing CMS microservices with JWT authentication and authorization.',
    rewritten: 'Secure CMS microservices with JWT authentication and method-level authorization.',
    addedKeywords: [], addedMetrics: [] },
  { bulletId: 'b3', section: 'experience',
    original: 'Optimized SQL queries for patient record retrieval across clinics.',
    rewritten: 'Optimize SQL queries for patient record retrieval, cutting response time by 25% across clinics.',
    addedKeywords: ['SQL'], addedMetrics: ['25% response time cut'] },
]
check('partial rollback: improved woven bullet kept, faulty bullets reverted only', () => {
  const current = [
    // b1 improved by fix, weave + metric held -> must be KEPT
    { ...savedBullets[0],
      rewritten: 'Design React/TypeScript proof-of-concepts on Spring Boot microservices to retire the legacy CMS, including Spring Framework in the service layer, serving 35K+ users.' },
    // b2 introduced a new gate error -> reverts alone
    { ...savedBullets[1], rewritten: 'Secured CMS microservices yesterday with JWT.' },
    // b3 lost its metric + keyword -> reverts alone
    { ...savedBullets[2],
      rewritten: 'Optimize database queries for patient record retrieval across clinics.',
      addedKeywords: [], addedMetrics: [] },
  ]
  const merged = mergePartialRollback({
    savedBullets, currentBullets: current,
    savedSummary: 'Old summary.', currentSummary: 'Improved summary.',
    savedWall: { Core: ['Spring Framework', 'AWS', 'SQL'] },
    currentWall: { Core: ['Spring Framework', 'SQL'] }, // AWS dropped
    errorsBefore: [{ type: 'tense', bulletId: 'b9' }],
    errorsAfter: [{ type: 'tense', bulletId: 'b9' },
      { type: 'tense', bulletId: 'b2' }],
  })
  const byId = Object.fromEntries(merged.bullets.map((b) => [b.bulletId, b]))
  assert.ok(merged.kept.includes('b1'), merged.log)
  assert.match(byId.b1.rewritten, /Spring Framework/)
  assert.match(byId.b1.rewritten, /retire the legacy CMS/) // improvement kept
  assert.deepEqual(merged.reverted.map((r) => r.bulletId).sort(), ['b2', 'b3'])
  assert.equal(byId.b2.rewritten, savedBullets[1].rewritten)
  assert.equal(byId.b3.rewritten, savedBullets[2].rewritten) // metric restored
  assert.deepEqual(byId.b3.addedMetrics, ['25% response time cut'])
  assert.equal(merged.summaryKept, true) // no summary error: kept
  assert.equal(merged.wallKept, false) // wall skill lost: wall reverts alone
  assert.ok(Object.values(merged.wall).flat().includes('AWS'))
  console.log(`  log: ${merged.log}`)
})
check('partial rollback: unattributed worsening never whole-rolls-back', () => {
  const current = savedBullets.map((b) => ({ ...b,
    rewritten: b.rewritten.replace(/\.$/, ' for the platform.') }))
  const merged = mergePartialRollback({
    savedBullets, currentBullets: current,
    savedSummary: 'S', currentSummary: 'S',
    savedWall: { Core: ['SQL'] }, currentWall: { Core: ['SQL'] },
    errorsBefore: [], errorsAfter: [{ type: 'generic_bullet', bulletId: null }],
  })
  assert.equal(merged.reverted.length, 0, merged.log)
  assert.equal(merged.kept.length, 3)
  assert.deepEqual(merged.unattributedNewErrors, ['generic_bullet'])
})

// ---------- (b) truncation guard + casing ----------
const weavePlan = (skill, bulletId) => ({ plans: [
  { skill, lane: 'weave_anchor', anchorBulletId: bulletId, anchorScore: 3 },
] })
check('append: full clause with proper casing on a fitting bullet', () => {
  const bullet = { bulletId: 'experience_0_b1', section: 'experience',
    original: 'Designing React/TypeScript proof-of-concepts on Spring Boot and PostgreSQL microservices to retire the third-party OpenText CMS, validating a bank-owned architecture for enterprise HR modernization.',
    rewritten: 'Design React/TypeScript proof-of-concepts on Spring Boot and PostgreSQL microservices to retire the third-party OpenText CMS, validating a bank-owned architecture for enterprise HR modernization.',
    addedKeywords: [] }
  const r = applyJdWeaveFallback([bullet], weavePlan('Spring Framework', 'experience_0_b1'))
  assert.equal(r.woven.length, 1, JSON.stringify(r.skipped))
  assert.match(r.bullets[0].rewritten, /, using Spring Framework in the service layer\.$/)
  assert.ok(!r.bullets[0].rewritten.includes('spring Framework'))
})
check('append: over-cap bullet skips whole clause, wall-only/prep flag, no garble', () => {
  const longText = 'Design React/TypeScript proof-of-concepts on Spring Boot and PostgreSQL microservices to retire the third-party OpenText CMS, validating a bank-owned architecture for enterprise HR modernization across HR, benefits, payroll, onboarding, and internal communications platforms used by clinical, administrative, and corporate staff in multiple regions every single day.'
  assert.ok(longText.length + 40 > WEAVE_APPEND_MAX_CHARS)
  const bullet = { bulletId: 'b1', section: 'experience',
    original: longText, rewritten: longText, addedKeywords: [] }
  const r = applyJdWeaveFallback([bullet], weavePlan('Spring Framework', 'b1'))
  assert.equal(r.woven.length, 0)
  assert.equal(r.bullets[0].rewritten, longText) // untouched, no half clause
  assert.ok(!r.bullets[0].rewritten.includes('including'))
  const skip = r.skipped.find((s) => s.skill === 'Spring Framework')
  assert.equal(skip.reason, 'append_would_exceed_bullet_cap')
  assert.equal(skip.disposition, 'wall_only_prep_verify')
  assert.ok(skip.disclosure.includes('wall-only'))
  assert.ok(r.weaveGate.wallOnlyPrepVerify
    .some((w) => w.skill === 'Spring Framework'))
})
check('append: already-truncated base is never appended onto', () => {
  const bullet = { bulletId: 'b1', section: 'experience',
    original: 'Designing proof-of-concepts on Spring Boot microservices for HR modernization.',
    rewritten: 'Design proof-of-concepts on Spring Boot microservices for enterprise HR modernization, including spring Framewo...',
    addedKeywords: [] }
  const r = applyJdWeaveFallback([bullet], weavePlan('Spring Framework', 'b1'))
  assert.equal(r.woven.length, 0)
  assert.ok(r.skipped.some((s) => s.reason === 'append_base_already_truncated'))
})

// ---------- (c) skill_no_sense strip ----------
check('strip: false AWS in HIPAA MERN bullet removed cleanly + flag data', () => {
  const bullet = { bulletId: 'experience_1_b0', section: 'experience',
    original: 'Delivered HIPAA-compliant Healthcare Management System on MERN stack, enabling clinical and admin staff to manage patient care, records, and provider communication.',
    rewritten: 'Delivered HIPAA-compliant Healthcare Management System on MERN stack, used AWS, enabled clinical and admin staff to manage patient care, records, and provider communication.',
    addedKeywords: ['AWS'] }
  const r = stripNoSenseWeaves([bullet])
  assert.equal(r.stripped.length, 1)
  assert.equal(r.stripped[0].skill, 'AWS')
  assert.match(r.stripped[0].disclosure, /stripped before shipping/)
  const text = r.bullets[0].rewritten
  assert.ok(!/\bAWS\b/.test(text), text)
  assert.equal(text, 'Delivered HIPAA-compliant Healthcare Management System on MERN stack, enabled clinical and admin staff to manage patient care, records, and provider communication.')
  assert.deepEqual(r.bullets[0].addedKeywords, [])
})
check('strip: clause and list forms leave clean grammar', () => {
  const clause = stripNoSenseWeaves([{ bulletId: 'b1', section: 'experience',
    original: 'Built REST APIs with Express and MongoDB for patient record workflows across clinics.',
    rewritten: 'Built REST APIs with Express and MongoDB for patient record workflows across clinics, including AWS as part of this work.',
    addedKeywords: ['AWS'] }])
  assert.equal(clause.bullets[0].rewritten,
    'Built REST APIs with Express and MongoDB for patient record workflows across clinics.')
  const list = stripNoSenseWeaves([{ bulletId: 'b2', section: 'experience',
    original: 'Built patient portals with React and Node.js for clinic staff workflows.',
    rewritten: 'Built patient portals with React, AWS, and Node.js for clinic staff workflows.',
    addedKeywords: ['AWS'] }])
  assert.equal(list.bullets[0].rewritten,
    'Built patient portals with React and Node.js for clinic staff workflows.')
})
check('strip: anchored weave and original skill untouched', () => {
  const anchored = stripNoSenseWeaves([{ bulletId: 'b1', section: 'experience',
    original: 'Designing proof-of-concepts on Spring Boot microservices for HR modernization.',
    rewritten: 'Design proof-of-concepts on Spring Boot microservices for HR modernization, including Spring Framework in the service layer.',
    addedKeywords: ['Spring Framework'], wovenMissingSkills: ['Spring Framework'] }])
  assert.equal(anchored.stripped.length, 0)
  assert.match(anchored.bullets[0].rewritten, /Spring Framework/)
  const own = stripNoSenseWeaves([{ bulletId: 'b2', section: 'experience',
    original: 'Deployed services on AWS with Lambda and S3 for report generation.',
    rewritten: 'Deploy services on AWS with Lambda and S3 for weekly report generation.',
    addedKeywords: ['AWS'] }])
  assert.equal(own.stripped.length, 0)
  assert.match(own.bullets[0].rewritten, /\bAWS\b/)
})
check('strip runs inside applyJdWeaveFallback and is reported in weaveGate', () => {
  const bullet = { bulletId: 'experience_1_b0', section: 'experience',
    original: 'Delivered HIPAA-compliant Healthcare Management System on MERN stack, enabling clinical staff to manage patient care and records.',
    rewritten: 'Delivered HIPAA-compliant Healthcare Management System on MERN stack, used AWS, enabled clinical staff to manage patient care and records.',
    addedKeywords: ['AWS'] }
  const r = applyJdWeaveFallback([bullet], { plans: [] })
  assert.ok(!/\bAWS\b/.test(r.bullets[0].rewritten), r.bullets[0].rewritten)
  assert.equal(r.stripped.length, 1)
  assert.equal(r.weaveGate.strippedNoSenseWeaves.length, 1)
  assert.ok(r.weaveGate.unanchoredWriterWeaves
    .some((w) => w.skill === 'AWS' && w.source === 'writer_unanchored_stripped'))
})

// ---------- Lane C: imperative sibling style ----------
check('imperative: base-style siblings normalize present3 bullet', () => {
  const bullets = [
    { bulletId: 'experience_0_b0', section: 'experience', company: 'BankCo',
      isCurrentRole: true, rewritten: 'Design React proof-of-concepts on Spring Boot microservices.' },
    { bulletId: 'experience_0_b1', section: 'experience', company: 'BankCo',
      isCurrentRole: true, rewritten: 'Secure CMS microservices with JWT authentication.' },
    { bulletId: 'experience_0_b2', section: 'experience', company: 'BankCo',
      isCurrentRole: true, rewritten: 'Cuts response time and uses caching for patient records.' },
  ]
  const roles = currentRoleImperativeStyles(bullets)
  assert.ok(roles.has(bulletRoleKey(bullets[2])), [...roles].join(','))
  const fixed = repairFinalTenseBullet(bullets[2].rewritten,
    { current: true, imperative: roles.has(bulletRoleKey(bullets[2])) })
  assert.equal(fixed.text, 'Cut response time and use caching for patient records.')
})
check('imperative: present3-majority role keeps default present3', () => {
  const bullets = [
    { bulletId: 'experience_0_b0', section: 'experience', company: 'HealthCo',
      isCurrentRole: true, rewritten: 'Cleans monthly claims extracts in SQL.' },
    { bulletId: 'experience_0_b1', section: 'experience', company: 'HealthCo',
      isCurrentRole: true, rewritten: 'Builds Tableau dashboards for operations managers.' },
    { bulletId: 'experience_0_b2', section: 'experience', company: 'HealthCo',
      isCurrentRole: true, rewritten: 'Document metric definitions for finance teams.' },
  ]
  const roles = currentRoleImperativeStyles(bullets)
  assert.equal(roles.size, 0)
  const kept = repairFinalTenseBullet(bullets[0].rewritten, { current: true })
  assert.equal(kept.text, bullets[0].rewritten)
})

// ---------- Lane B: degraded writer ships rebuilt summary ----------
try {
  const canonical = {
    candidate: { name: 'Test Candidate', targetRole: 'Data Analyst' },
    summary: 'Data Analyst with 4 years in healthcare analytics using SQL and Tableau.',
    skills: ['SQL', 'Tableau', 'Python', 'Excel'],
    experiences: [{ company: 'HealthCo', role: 'Data Analyst',
      dates: 'Jan 2022 - Present', bullets: [
        'Cleaned claims extracts and removed duplicate records for monthly reporting.',
        'Built Tableau dashboards for operations managers to track claim volumes.',
        'Wrote SQL queries to answer finance questions about claim denials.',
        'Documented metric definitions for finance and operations teams.',
      ] }],
  }
  const r = await runFullResumeRewritePass({
    canonicalResume: canonical, targetRole: 'Data Analyst',
    detectedDomain: 'healthcare', verifiedYoe: '4 years',
    missingRelevantSkills: [],
    llmGenerate: async () => { throw new Error('writer down (stub)') },
  })
  assert.equal(r.degraded, true)
  assert.ok(r.rewrittenSummary && r.rewrittenSummary.trim().length > 20,
    `rewrittenSummary=${JSON.stringify(r.rewrittenSummary)}`)
  assert.ok(r.summarySource, 'summarySource set')
  assert.ok(r.adminFlags.some((f) => f.kind === 'writer_degraded'))
  assert.ok(r.qualityGate.adminFlags.some((f) => f.kind === 'writer_degraded'))
  pass += 1
  console.log(`PASS degraded: rebuilt summary ships (source=${r.summarySource}, decision=${r.summaryDecision})`)
  console.log(`  summary: ${r.rewrittenSummary}`)
} catch (e) {
  fail += 1; console.log(`FAIL degraded summary ship: ${e.message}`)
}

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
