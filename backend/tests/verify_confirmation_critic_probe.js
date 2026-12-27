/**
 * Default-allow CRITIC probe suite (22 Dec 2026 IST).
 * Fresh adversarial probes against the default-allow policy: sense
 * weave/declared metric bina confirm jaaye, senseless weave /
 * undeclared metric / anchor-less section claim / unconfirmed
 * isNewAdded ruke, forged/candidate/confirm inputs senseless ko na
 * kholein, prep doc mein har added cheez listed ho.
 * SAMPLE fictional data only.
 * Run: node backend/tests/verify_confirmation_critic_probe.js
 * DOCX-render checks run only when the `docx` package resolves
 * (partial repo); gate/classify/record checks always run.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { execSync } from 'node:child_process'

import {
  classifyConfirmations,
  buildConfirmationRecords,
  mergeConfirmationRecords,
  confirmedIdsFromRecords,
  confirmationSummary,
  gateBulletsForDocx,
  isValidConfirmationRecord,
} from '../services/confirmationRecord.js'
import { stripSuggestedMetrics } from '../services/docxGate.js'

let passed = 0
let failed = 0
let skipped = 0
const failures = []
function check(name, fn) {
  try { fn(); passed += 1; console.log(`  PASS ${name}`) } catch (err) {
    failed += 1; failures.push(`${name}: ${err.message}`); console.log(`  FAIL ${name}: ${err.message}`)
  }
}
async function checkAsync(name, fn) {
  try { await fn(); passed += 1; console.log(`  PASS ${name}`) } catch (err) {
    if (err?.code === 'ERR_MODULE_NOT_FOUND') { skipped += 1; console.log(`  SKIP ${name} (docx package absent in partial repo)`); return }
    failed += 1; failures.push(`${name}: ${err.message}`); console.log(`  FAIL ${name}: ${err.message}`)
  }
}

const canon = (over = {}) => ({
  candidate_name: 'Sample Candidate', target_role: 'Data Analyst',
  summary: 'Analyst with SQL and Python experience.',
  headline: 'Data Analyst | SQL / Python',
  skills: ['SQL', 'Python'],
  experiences: [{
    company: 'Sample Co', role: 'Analyst', duration: '2022 - Present',
    bullets: ['Built SQL reports for finance teams', 'Prepared stakeholder reports in Excel'],
  }],
  education: [{ degree: 'BCA', school: 'Sample University' }],
  ...over,
})
const missing = [{ keyword: 'Data Visualization' }, { keyword: 'HIPAA' }]
const wovenBullet = {
  bulletId: 'exp_0_b1', original: 'Prepared stakeholder reports in Excel',
  rewrittenText: 'Designed data visualization around stakeholder requirements in Excel',
  addedKeywords: ['Data Visualization'], addedMetrics: [],
}
const senselessBullet = {
  bulletId: 'exp_0_b2', original: 'Cleaned shipment datasets',
  rewrittenText: 'Cleaned shipment datasets under HIPAA rules',
  addedKeywords: ['HIPAA'], addedMetrics: [],
}

// --- Sense vs senseless, declared vs undeclared ---
check('undeclared sense weave: addedKeywords=[] phir bhi detect, default-allow + prep disclosed', () => {
  const b = [{ ...wovenBullet, addedKeywords: [] }]
  const c = classifyConfirmations({ bulletAudit: b, jdKeywords: missing, canonicalResume: canon() })
  assert.equal(c.blockedSenseless.length, 0)
  assert.ok(c.defaultAllowed.some((d) => d.kind === 'keyword' && d.skills.includes('Data Visualization')))
  assert.ok(c.prepDocEntries.some((e) => e.kind === 'woven_skill'))
  assert.equal(gateBulletsForDocx(b, { jdKeywords: missing, canonicalResume: canon() }).gatedBullets.length, 1)
})

check('undeclared senseless weave: addedKeywords=[] phir bhi blocked + strip list', () => {
  const b = [{ ...senselessBullet, addedKeywords: [] }]
  const c = classifyConfirmations({ bulletAudit: b, jdKeywords: missing, canonicalResume: canon() })
  assert.ok(c.blockedSenseless.some((x) => x.reason === 'senseless_woven_skill_blocked'))
  const g = gateBulletsForDocx(b, { jdKeywords: missing, canonicalResume: canon() })
  assert.equal(g.gatedBullets.length, 0)
  assert.deepEqual(g.blockedWovenSkills, ['hipaa'])
})

check('undeclared metric: addedMetrics=[] 40% blocked strip; declared word-form metric default jaata hai', () => {
  const b = [{ bulletId: 'exp_0_b0', original: 'Built SQL reports for finance teams', rewrittenText: 'Built SQL reports improving speed by 40% for finance teams', addedKeywords: [], addedMetrics: [] }]
  const c = classifyConfirmations({ bulletAudit: b, jdKeywords: missing, canonicalResume: canon() })
  assert.ok(c.blockedSenseless.some((x) => x.reason === 'undeclared_metric_blocked'))
  const g = gateBulletsForDocx(b, { jdKeywords: missing, canonicalResume: canon() })
  assert.ok(!/40%/.test(g.gatedBullets[0]?.rewrittenText || ''))
  const declared = [{ bulletId: 'a', original: 'Reduced reporting effort', rewrittenText: 'Reduced reporting effort by twenty-five percent', addedKeywords: [], addedMetrics: ['25%'], metricStatus: 'suggested_unverified', metricBasis: 'Removing the manual weekly data pulls accounts for roughly a quarter of the reporting effort each cycle.' }]
  const g2 = gateBulletsForDocx(declared, { jdKeywords: missing, canonicalResume: canon() })
  assert.ok(/twenty-five percent/.test(g2.gatedBullets[0]?.rewrittenText || ''), 'declared+flagged word-form metric default-allow')
  assert.ok(!/percent/i.test(stripSuggestedMetrics('Reduced effort by twenty-five percent', ['25%'])))
  assert.match(stripSuggestedMetrics('Improved from 10% to 25% overall', ['25%']), /10%/)
})

check('declared metric metadata jhooth: metricStatus=confirmed dressed-up blocked, absent status declared jaata hai', () => {
  const dressed = [{ bulletId: 'a', original: 'Reduced effort', rewrittenText: 'Reduced effort by 25%', addedMetrics: ['25%'], metricStatus: 'confirmed' }]
  const g = gateBulletsForDocx(dressed, { jdKeywords: [], canonicalResume: canon() })
  assert.ok(!/25%/.test(g.gatedBullets[0]?.rewrittenText || ''), 'verified dress-up wala suggested metric strip')
  const absent = [{ bulletId: 'a', original: 'Reduced effort', rewrittenText: 'Reduced effort by 25%', addedMetrics: ['25%'], metricBasis: 'The mechanism removes the recurring manual step behind this work, so this size is a modest, checkable estimate for the change described.' }]
  const g2 = gateBulletsForDocx(absent, { jdKeywords: [], canonicalResume: canon() })
  assert.ok(/25%/.test(g2.gatedBullets[0]?.rewrittenText || ''), 'dashboard shape (status absent) declared metric jaata hai')
})

// --- Section claims ---
check('section claim anchored (Excel bullet) default-allow; anchor-less HIPAA section blocked', () => {
  for (const working of [
    canon({ skills: { Analytics: ['SQL', 'Data Visualization'] } }),
    canon({ summary: 'Analyst with Data Visualization expertise.' }),
    canon({ headline: 'Data Analyst | Data Visualization' }),
  ]) {
    const c = classifyConfirmations({
      bulletAudit: [], jdKeywords: missing, canonicalResume: canon(),
      workingCanonicalResume: working, originalCanonicalResume: canon(),
    })
    assert.equal(c.blockedSenseless.filter((x) => x.kind === 'keyword').length, 0, JSON.stringify(working.skills || working.summary || working.headline))
    assert.ok(c.defaultAllowed.some((d) => d.skills?.includes('data visualization') || d.skills?.includes('Data Visualization')))
  }
  const hipaa = classifyConfirmations({
    bulletAudit: [], jdKeywords: missing, canonicalResume: canon(),
    workingCanonicalResume: canon({ headline: 'Data Analyst | HIPAA', skills: ['SQL', 'HIPAA'] }),
    originalCanonicalResume: canon(),
  })
  assert.ok(hipaa.blockedSenseless.some((x) => x.reason === 'section_claim_no_anchor' && x.skills.includes('HIPAA')))
  const g = gateBulletsForDocx([], {
    jdKeywords: missing, canonicalResume: canon(),
    workingCanonicalResume: canon({ skills: ['SQL', 'HIPAA'] }), originalCanonicalResume: canon(),
  })
  assert.deepEqual(g.blockedWovenSkills, ['hipaa'])
})

check('summary metric: undeclared blocked, declared bullet metric repeat allowed, original number allowed', () => {
  const working = canon({ summary: 'Analyst improving reporting by 40%.' })
  const c = classifyConfirmations({
    bulletAudit: [], jdKeywords: missing, canonicalResume: canon(),
    workingCanonicalResume: working, originalCanonicalResume: canon(),
  })
  assert.ok(c.blockedSenseless.some((x) => x.reason === 'section_undeclared_metric_blocked' && x.location === 'summary'))
  const declaredBullet = [{ bulletId: 'b1', original: 'Reduced reporting effort', rewrittenText: 'Reduced reporting effort by 40%', addedMetrics: ['40%'], metricStatus: 'suggested_unverified', metricBasis: 'The mechanism removes the recurring manual step behind this work, so this size is a modest, checkable estimate for the change described.' }]
  const c2 = classifyConfirmations({
    bulletAudit: declaredBullet, jdKeywords: missing, canonicalResume: canon(),
    workingCanonicalResume: working, originalCanonicalResume: canon(),
  })
  assert.equal(c2.blockedSenseless.filter((x) => x.kind === 'metric').length, 0, 'declared metric summary repeat disclosed default-allow')
  const c3 = classifyConfirmations({
    bulletAudit: [], jdKeywords: missing, canonicalResume: working,
    workingCanonicalResume: working, originalCanonicalResume: working,
  })
  assert.equal(c3.blockedSenseless.length, 0, 'candidate ka apna summary number gate nahi hota')
})

check('pre-upgraded experience bullet: anchored skill jaaye, undeclared metric strip list mein', () => {
  const working = canon()
  working.experiences[0].bullets[1] = 'Delivered Data Visualization reports improving speed by 40%'
  const c = classifyConfirmations({
    bulletAudit: [], jdKeywords: missing, canonicalResume: canon(),
    workingCanonicalResume: working, originalCanonicalResume: canon(),
  })
  assert.ok(!c.blockedSenseless.some((x) => x.kind === 'keyword'), 'Excel anchor hai')
  assert.ok(c.blockedSenseless.some((x) => x.kind === 'metric' && x.location === 'experience'))
  const g = gateBulletsForDocx([], {
    jdKeywords: missing, canonicalResume: canon(),
    workingCanonicalResume: working, originalCanonicalResume: canon(),
  })
  assert.deepEqual(g.blockedSectionMetrics, [{ location: 'experience', metrics: ['40%'] }])
})

check('proven skill section claim blocked nahi; In-Progress marked honest label rehta hai', () => {
  const original = canon()
  original.experiences[0].bullets[1] = 'Built Data Visualization dashboards in Tableau'
  const working = canon({
    summary: 'Analyst with Data Visualization expertise.',
    skills: ['SQL', 'Data Visualization', 'HIPAA (In-Progress)'],
  })
  const c = classifyConfirmations({
    bulletAudit: [], jdKeywords: missing, canonicalResume: original,
    workingCanonicalResume: working, originalCanonicalResume: original,
  })
  assert.equal(c.blockedSenseless.length, 0)
})

check('summary-polluted corpus: senseless HIPAA weave phir bhi blocked', () => {
  const b = [{ bulletId: 'exp_0_b1', original: 'Prepared reports in Excel', rewrittenText: 'Delivered HIPAA reports', addedKeywords: ['HIPAA'], addedMetrics: [] }]
  const c = classifyConfirmations({
    bulletAudit: b, jdKeywords: [{ keyword: 'Tableau' }],
    canonicalResume: canon({ summary: 'Analyst with HIPAA experience.' }),
  })
  assert.ok(c.blockedSenseless.some((x) => x.skills?.includes('HIPAA')))
})

// --- isNewAdded: confirm gate sirf invented story ke liye ---
check('isNewAdded unconfirmed excluded + strip; admin confirm par declared cheezein jaayein, undeclared metric phir bhi strip', () => {
  const b = [{ bulletId: 'exp_0_b9', isNewAdded: true, rewrittenText: 'Built Data Visualization for 25+ teams improving speed by 40%', addedKeywords: ['Data Visualization'], addedMetrics: ['25+'], metricStatus: 'suggested_unverified', metricBasis: 'The mechanism removes the recurring manual step behind this work, so this size is a modest, checkable estimate for the change described.' }]
  const g = gateBulletsForDocx(b, { jdKeywords: missing, canonicalResume: canon() })
  assert.equal(g.gatedBullets.length, 0)
  assert.deepEqual(g.blockedWovenSkills, ['data visualization'])
  const g2 = gateBulletsForDocx(b, {
    jdKeywords: missing, canonicalResume: canon(),
    confirmedNewAddedBulletIds: ['exp_0_b9'],
  })
  assert.equal(g2.gatedBullets.length, 1)
  assert.ok(/25\+/.test(g2.gatedBullets[0].rewrittenText), 'declared metric confirmed story ke saath jaata hai')
  assert.ok(!/40%/.test(g2.gatedBullets[0].rewrittenText), 'undeclared metric confirmed story mein bhi strip')
})

// --- Confirm inputs senseless ko nahi kholte ---
check('skill-name / id / confirm-all: sense bina confirm jaaye, senseless confirm se bhi ruke', () => {
  const b = [{ bulletId: 'exp_0_b1', original: 'Prepared stakeholder reports in Excel', rewrittenText: 'Data Visualization under HIPAA rules', addedKeywords: ['Data Visualization', 'HIPAA'], addedMetrics: [] }]
  for (const opts of [{}, { confirmedKeywordSkills: ['Data Visualization', 'HIPAA'] }, { confirmAllKeywords: true }, { confirmedKeywordBulletIds: ['exp_0_b1'] }]) {
    const g = gateBulletsForDocx(b, { jdKeywords: missing, canonicalResume: canon(), ...opts })
    assert.equal(g.gatedBullets.length, 0, `senseless HIPAA bullet ruka: ${JSON.stringify(opts)}`)
  }
  const recs = buildConfirmationRecords({ bulletAudit: b, jdKeywords: missing, canonicalResume: canon(), confirmAllKeywords: true })
  assert.equal(recs.filter((r) => r.kind === 'keyword').length, 0, 'blocked claim ka record nahi banta')
})

check("type juggling: 'true'/1/string-id confirm-all nahi banta, sense phir bhi default, senseless phir bhi blocked", () => {
  const c = classifyConfirmations({
    bulletAudit: [wovenBullet, senselessBullet], jdKeywords: missing, canonicalResume: canon(),
    confirmAllKeywords: 'true', confirmAllMetrics: 1, confirmedKeywordBulletIds: 'exp_0_b1',
  })
  assert.ok(c.defaultAllowed.some((d) => d.skills?.includes('Data Visualization')))
  assert.ok(c.blockedSenseless.some((x) => x.skills?.includes('HIPAA')))
})

check('empty/duplicate id: sense default jaata hai, duplicate-id edited override senseless nahi kholta', () => {
  const idless = [{ original: 'Prepared stakeholder reports in Excel', rewrittenText: 'Designed data visualization around stakeholder requirements in Excel', addedKeywords: ['Data Visualization'], addedMetrics: [] }]
  assert.equal(gateBulletsForDocx(idless, { jdKeywords: missing, canonicalResume: canon() }).gatedBullets.length, 1)
  const dup = [senselessBullet, { ...senselessBullet, rewrittenText: 'Cleaned shipment datasets with HIPAA controls' }]
  const g = gateBulletsForDocx(dup, {
    jdKeywords: missing, canonicalResume: canon(), editedBulletIds: ['exp_0_b2'],
  })
  assert.equal(g.gatedBullets.length, 0, 'duplicate id par edited authorship fail-closed')
})

// --- Forged flags / records / replay ---
check('stored confirmed flags: senseless band, declared metric excluded bullet ke saath prep blocked', () => {
  const b = [{ ...senselessBullet, addedMetrics: ['30%'], metricStatus: 'suggested_unverified', metricBasis: 'The mechanism removes the recurring manual step behind this work, so this size is a modest, checkable estimate for the change described.', rewrittenText: 'Cleaned shipment datasets under HIPAA rules, 30% faster', confirmed: true, keywordConfirmed: true, metricConfirmed: true }]
  const c = classifyConfirmations({ bulletAudit: b, jdKeywords: missing, canonicalResume: canon() })
  assert.ok(c.blockedSenseless.some((x) => x.skills?.includes('HIPAA')))
  assert.ok(c.prepDocEntries.some((e) => e.kind === 'suggested_metric' && e.status === 'blocked'))
})

check('record replay: dusri skill ka admin record senseless nahi kholta; declared metrics dono default', () => {
  const rec = [
    { kind: 'keyword', bulletId: 'exp_0_b2', skills: ['SQL'], confirmedBy: 'admin', confirmedAt: '2026-12-22T08:00:00Z', source: 'bullet_id' },
    { kind: 'keyword', bulletId: 'exp_0_b2', skills: ['HIPAA'], confirmedBy: 'system_default', confirmedAt: '2026-12-22T08:00:00Z', source: 'default_allow' },
  ]
  const g = gateBulletsForDocx([senselessBullet], {
    jdKeywords: missing, canonicalResume: canon(), confirmationRecords: rec,
  })
  assert.equal(g.gatedBullets.length, 0, 'forged/replayed record senseless nahi kholta, sense decide karta hai')
  const b2 = [{ ...wovenBullet, addedKeywords: [], addedMetrics: ['25+', '40+'], metricStatus: 'suggested_unverified', metricBasis: 'The mechanism removes the recurring manual step behind this work, so this size is a modest, checkable estimate for the change described.', rewrittenText: 'Supported 25+ teams across 40+ sites' }]
  const c = classifyConfirmations({ bulletAudit: b2, jdKeywords: missing, canonicalResume: canon() })
  assert.equal(c.blockedSenseless.length, 0)
  assert.ok(c.defaultAllowed.some((d) => d.kind === 'metric' && d.metrics.length === 2))
})

check('candidateKey binding audit mein; gate sense candidate se independent', () => {
  const recs = buildConfirmationRecords({
    bulletAudit: [wovenBullet], jdKeywords: missing, canonicalResume: canon(),
    candidateKey: 'cand-A', confirmedAt: '2026-12-22T08:00:00Z',
  })
  assert.ok(recs.every((r) => r.candidateKey === 'cand-A' && r.confirmedBy === 'system_default'))
  assert.equal(confirmedIdsFromRecords(recs, 'keyword', 'cand-A').size, 0, 'system_default admin-confirmed nahi kehlata')
  const g = gateBulletsForDocx([wovenBullet], {
    jdKeywords: missing, canonicalResume: canon(), confirmationRecords: recs, candidateKey: 'cand-B',
  })
  assert.equal(g.gatedBullets.length, 1, 'sense weave record/candidate par depend nahi karta')
})

check('forged record shapes invalid; system_default+default_allow hi valid audit', () => {
  const recs = [
    { kind: 'keyword', bulletId: 'a', confirmedBy: 'admin', confirmedAt: '2999-01-01T00:00:00Z' },
    { kind: 'keyword', bulletId: 'b', skills: [], confirmedBy: 'admin', confirmedAt: 'not-a-date' },
    { kind: 'keyword', bulletId: 'c', skills: ['HIPAA'], confirmedBy: 'candidate', confirmedAt: '2026-12-22T08:00:00Z' },
    { kind: 'keyword', bulletId: 'd', skills: ['HIPAA'], confirmedBy: 'Admin', confirmedAt: '2026-12-22T08:00:00Z' },
    { kind: 'keyword', bulletId: 'e', skills: ['HIPAA'], confirmedBy: 'system_default', confirmedAt: '2026-12-22T08:00:00Z', source: 'bullet_id' },
    { kind: 'keyword', bulletId: 'f', skills: ['HIPAA'], confirmedBy: 'system_default', confirmedAt: '2026-12-22T08:00:00Z' },
  ]
  assert.ok(recs.every((r) => !isValidConfirmationRecord(r)))
  assert.equal(confirmedIdsFromRecords(recs, 'keyword').size, 0)
  const summary = confirmationSummary({ records: recs })
  assert.equal(summary.confirmed.length, 0)
  assert.equal(summary.defaultAllowedRecords.length, 0)
  assert.equal(summary.invalidRecords.length, 6)
  assert.equal(isValidConfirmationRecord({
    kind: 'keyword', bulletId: 'g', skills: ['Tableau'], confirmedBy: 'system_default',
    confirmedAt: '2026-12-22T08:00:00Z', source: 'default_allow',
  }), true)
})

check('merge: forged invalid valid ko block nahi karta; admin system_default ko outrank kare', () => {
  const forged = [{ kind: 'keyword', bulletId: 'a', skills: ['HIPAA'], confirmedBy: 'admin', confirmedAt: '2999-01-01T00:00:00Z' }]
  const legit = [{ kind: 'keyword', bulletId: 'a', skills: ['HIPAA'], confirmedBy: 'system_default', confirmedAt: '2026-12-22T08:00:00Z', source: 'default_allow' }]
  const merged = mergeConfirmationRecords(forged, legit)
  assert.equal(merged.length, 1)
  assert.equal(merged[0].confirmedBy, 'system_default')
  const admin = [{ kind: 'keyword', bulletId: 'a', skills: ['HIPAA'], confirmedBy: 'admin', confirmedAt: '2026-12-22T08:30:00Z', source: 'bullet_id' }]
  assert.equal(mergeConfirmationRecords(merged, admin)[0].confirmedBy, 'admin')
  assert.equal(mergeConfirmationRecords(admin, legit)[0].confirmedBy, 'admin', 'system_default admin ko downgrade nahi karta')
})

check('section records: anchored section skill system_default, admin explicit par admin, senseless ka record nahi', () => {
  const working = canon({ summary: 'Analyst with Data Visualization expertise.' })
  const recs = buildConfirmationRecords({
    bulletAudit: [], jdKeywords: missing, canonicalResume: canon(),
    workingCanonicalResume: working, originalCanonicalResume: canon(),
    candidateKey: 'cand-A', confirmedAt: '2026-12-22T08:00:00Z',
  })
  assert.equal(recs.length, 1)
  assert.equal(recs[0].confirmedBy, 'system_default')
  assert.equal(recs[0].bulletId, 'section:summary')
  const adminRecs = buildConfirmationRecords({
    bulletAudit: [], jdKeywords: missing, canonicalResume: canon(),
    workingCanonicalResume: working, originalCanonicalResume: canon(),
    confirmedKeywordSkills: ['Data Visualization'], confirmedAt: '2026-12-22T08:00:00Z',
  })
  assert.equal(adminRecs[0].confirmedBy, 'admin')
  const senselessRecs = buildConfirmationRecords({
    bulletAudit: [], jdKeywords: missing, canonicalResume: canon(),
    workingCanonicalResume: canon({ summary: 'HIPAA expert analyst.' }),
    originalCanonicalResume: canon(), confirmAllKeywords: true,
    confirmedAt: '2026-12-22T08:00:00Z',
  })
  assert.equal(senselessRecs.length, 0)
})

check('prep doc har added cheez: sense skill + declared metric + blocked senseless + blocked undeclared', () => {
  const bullets = [
    { ...wovenBullet, addedMetrics: ['25+'], metricStatus: 'suggested_unverified', metricBasis: 'The mechanism removes the recurring manual step behind this work, so this size is a modest, checkable estimate for the change described.', rewrittenText: 'Designed data visualization around stakeholder requirements for 25+ stakeholders' },
    senselessBullet,
    { bulletId: 'b3', original: 'Built SQL reports', rewrittenText: 'Built SQL reports improving speed by 40%', addedMetrics: [] },
  ]
  const c = classifyConfirmations({ bulletAudit: bullets, jdKeywords: missing, canonicalResume: canon() })
  const kinds = c.prepDocEntries.map((e) => e.kind)
  assert.ok(kinds.includes('woven_skill'), kinds.join(','))
  assert.ok(kinds.includes('suggested_metric'), kinds.join(','))
  assert.ok(kinds.includes('blocked_senseless_skill'), kinds.join(','))
  assert.ok(kinds.includes('blocked_undeclared_metric'), kinds.join(','))
})

check('critic: section-anchored skill senseless bullet ke bawjud strip nahi hoti; multiplier undeclared exclude; derived prep entry', () => {
  const anchored = canon({ skills: ['SQL', 'Data Visualization'] })
  const b = [{ bulletId: 'b1', original: 'Cleaned shipment records for teams', rewrittenText: 'Built Data Visualization for teams', addedKeywords: ['Data Visualization'], addedMetrics: [] }]
  const g = gateBulletsForDocx(b, { jdKeywords: missing, canonicalResume: anchored })
  assert.equal(g.gatedBullets.length, 0, 'senseless bullet rewrite excluded')
  assert.deepEqual(g.blockedWovenSkills, [], 'Excel-anchored section claim strip nahi hogi')
  const mult = [{ bulletId: 'b2', original: 'Built SQL reports', rewrittenText: 'Built SQL reports and doubled throughput', addedMetrics: [] }]
  const g2 = gateBulletsForDocx(mult, { jdKeywords: [], canonicalResume: canon() })
  assert.equal(g2.gatedBullets.length, 0, 'undeclared doubled strip nahi hota to bullet exclude')
  assert.equal(g2.excluded[0].reason, 'undeclared_metric_blocked')
  const derived = [{ bulletId: 'b3', original: 'Cut manual reporting time by about half', rewrittenText: 'Cut manual reporting time by ~50%', addedMetrics: [] }]
  const c = classifyConfirmations({ bulletAudit: derived, jdKeywords: [], canonicalResume: canon() })
  assert.equal(c.blockedSenseless.length, 0)
  assert.ok(c.prepDocEntries.some((e) => e.kind === 'derived_metric'))
})

// --- Controller wiring (source checks; partial repo) ---
const controllerSrc = fs.readFileSync(new URL('../controllers/assessmentController.js', import.meta.url), 'utf8')
const docxSrc = fs.readFileSync(new URL('../services/docxResumeService.js', import.meta.url), 'utf8')

check('controller: 409 confirm codes gayab, disclosure + edited/newAdded wiring, candidateKey/original', () => {
  assert.ok(!controllerSrc.includes('CONFIRMATION_REQUIRED'))
  assert.ok(!/res\.status\(409\)/.test(controllerSrc))
  assert.match(controllerSrc, /defaultAllowed: allDefaultAllowed/)
  assert.match(controllerSrc, /blockedSenseless: allBlockedSenseless/)
  assert.match(controllerSrc, /prepDocEntries: allPrepDocEntries/)
  assert.match(controllerSrc, /workingCanonicalResume: canonical/)
  assert.match(controllerSrc, /originalCanonicalResume: originalCanonicalForGate/)
  assert.match(controllerSrc, /candidateKey,/)
})

check('controller: directPayload forged records real user par persist nahi; no-op edit authorship nahi', () => {
  assert.match(controllerSrc, /const persistedConfirmationRecords = user/)
  assert.ok(!/user\?\.assessmentReport\?\.resume_agent\?\.confirmationRecords \|\|\s*ra\.confirmationRecords/.test(controllerSrc))
  assert.match(controllerSrc, /editedConfirmIds/)
  assert.match(controllerSrc, /auditRewriteById\.get\(String\(id\)\) !== String\(txt\)\.trim\(\)/)
})

check('docx service: blocked strip + disclosure gate, flag trust gaya', () => {
  assert.match(docxSrc, /blockedSectionMetrics/)
  assert.match(docxSrc, /stripSkillPhrase/)
  assert.ok(!docxSrc.includes('keywordConfirmed === true'), 'stored flag trust nahi')
  assert.match(docxSrc, /classifyConfirmations\(\{/)
  assert.match(docxSrc, /defaultAllowedSkills/)
})

// --- DOCX render (only when docx package resolves) ---
async function docxText(buf) {
  fs.writeFileSync('/tmp/critic-probe.docx', buf)
  return execSync(`python3 -c "
import zipfile,re
x=zipfile.ZipFile('/tmp/critic-probe.docx').read('word/document.xml').decode()
print(re.sub('<[^>]+>',' ',x))"`).toString()
}

await checkAsync('DOCX: anchored section skill jaaye, senseless HIPAA + undeclared 40% strip', async () => {
  const { buildAtsTailoredDocx, buildCandidateResumeDocx } = await import('../services/docxResumeService.js')
  const cases = [
    canon({ skills: { Analytics: ['SQL', 'Data Visualization (Advanced)', 'HIPAA'] } }),
    canon({ summary: 'Analyst with Data Visualization expertise improving reporting by 40%.' }),
    canon({ headline: 'Data Analyst | Data Visualization / HIPAA' }),
  ]
  const preUpgraded = canon()
  preUpgraded.experiences[0].bullets[1] = 'Delivered Data Visualization reports improving speed by 40%'
  cases.push(preUpgraded)
  for (const c of cases) {
    const built = await buildAtsTailoredDocx(c, [], missing, { originalCanonicalResume: canon() })
    const t = await docxText(built.buffer)
    assert.match(t, /Data[ -]Visualization/i, 'anchored skill DOCX mein default jaati hai')
    assert.ok(!/HIPAA/i.test(t), 'senseless HIPAA DOCX mein nahi')
    assert.ok(!/40%/.test(t), 'undeclared metric DOCX mein nahi')
    assert.ok(built.confirmationGate.defaultAllowed.length > 0)
    assert.ok(built.confirmationGate.prepDocEntries.length > 0)
  }
  const user = {
    _id: 'cand-A', name: 'Sample Candidate',
    aiReport: {
      resume_agent: {
        canonicalResume: canon(),
        categorizedSkills: { Analytics: ['SQL', 'Data Visualization', 'HIPAA'] },
        summaryOptimization: { rewrittenSummary: 'Data Visualization expert, 40% faster reporting.' },
        keywordAlignment: { missingKeywords: ['Data Visualization', 'HIPAA'] },
        bulletAudit: [],
      },
    },
  }
  const built = await buildCandidateResumeDocx(user, 'updated')
  const t = await docxText(built.buffer)
  assert.match(t, /Data Visualization/i)
  assert.ok(!/HIPAA/i.test(t) && !/40%/.test(t))
})

await checkAsync('DOCX: confirm inputs undeclared summary metric nahi kholte, In-Progress marked rehta hai', async () => {
  const { buildAtsTailoredDocx } = await import('../services/docxResumeService.js')
  const c = canon({
    summary: 'Analyst with Data Visualization expertise improving reporting by 40%.',
    skills: ['SQL', 'Data Visualization', 'HIPAA (In-Progress)'],
  })
  const built = await buildAtsTailoredDocx(c, [], missing, {
    originalCanonicalResume: canon(),
    confirmedKeywordSkills: ['Data Visualization'],
    confirmedMetricBulletIds: ['section:summary'],
    confirmedAddedMetrics: true,
  })
  const t = await docxText(built.buffer)
  assert.match(t, /Data Visualization/i)
  assert.ok(!/40%/.test(t), 'undeclared section metric confirm se bhi nahi khulta')
  assert.match(t, /HIPAA \(In-Progress\)/i)
})

console.log(`\n${passed} passed, ${failed} failed, ${skipped} skipped (SAMPLE data, no live LLM)`)
if (failures.length) { console.log(failures.join('\n')); process.exit(1) }
