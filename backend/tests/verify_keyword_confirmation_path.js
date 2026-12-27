/**
 * Default-allow disclosure path regression suite (22 Dec 2026 IST).
 * Aditya correction: "Admin pe confirm kyun karna hai, by default ye
 * cheezein karni hi hain humein." Sense-based woven skill aur
 * declared+flagged suggested metric bina admin confirm DOCX mein
 * jaate hain, prep doc + admin list mein disclosed. Sirf senseless
 * weave (original bullet mein anchor nahi), undeclared metric,
 * anchor-less section claim aur unconfirmed isNewAdded rukte hain.
 * SAMPLE fictional bullets (Alekya/Sanjana/Sahil/Haswanth shapes from
 * the four-resume V2 report). No PII, no live LLM/OpenRouter.
 * Run: node backend/tests/verify_keyword_confirmation_path.js
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'

import {
  classifyConfirmations,
  buildConfirmationRecords,
  mergeConfirmationRecords,
  confirmedIdsFromRecords,
  confirmationSummary,
  gateBulletsForDocx,
  CONFIRMATION_POLICY,
} from '../services/confirmationRecord.js'

let passed = 0
let failed = 0
const failures = []
function check(name, fn) {
  try { fn(); passed += 1; console.log(`  PASS ${name}`) } catch (err) {
    failed += 1; failures.push(`${name}: ${err.message}`); console.log(`  FAIL ${name}: ${err.message}`)
  }
}

const canonical = (skills) => ({
  candidate_name: 'Sample Candidate',
  target_role: 'Data Analyst',
  summary: 'Analyst with SQL and Python experience.',
  skills,
  experiences: [{ company: 'Sample Co', bullets: ['Built SQL reports for finance teams'] }],
})

// --- Alekya: Test Automation weave (anchor: unit tests) + 2 suggested ---
const alekyaBullets = [
  { bulletId: 'exp_0_b0', original: 'Wrote unit tests for payment services', rewrittenText: 'Built Test Automation suites for payment services', addedKeywords: ['Test Automation'], addedMetrics: [] },
  { bulletId: 'exp_0_b1', original: 'Improved API response handling', rewrittenText: 'Improved API response handling by 30%', addedKeywords: [], addedMetrics: ['30%'], metricStatus: 'suggested_unverified', metricBasis: 'The mechanism removes the recurring manual step behind this work, so this size is a modest, checkable estimate for the change described.' },
  { bulletId: 'exp_0_b2', original: 'Mentored junior engineers', rewrittenText: 'Mentored 5 junior engineers', addedKeywords: [], addedMetrics: ['5'], metricStatus: 'suggested_unverified', metricBasis: 'The mechanism removes the recurring manual step behind this work, so this size is a modest, checkable estimate for the change described.' },
]
const alekyaMissing = [{ keyword: 'Test Automation' }, { keyword: 'C++' }]

check('Alekya bina confirm: sense weave + dono declared metric DOCX mein, disclosure + prep entries', () => {
  const c = classifyConfirmations({ bulletAudit: alekyaBullets, jdKeywords: alekyaMissing, canonicalResume: canonical(['Java', 'React']) })
  assert.equal(c.policy, 'default_allow_disclosed')
  assert.equal(c.blockedSenseless.length, 0)
  assert.equal(c.pendingKeywordConfirmations.length, 0)
  assert.equal(c.pendingMetricConfirmations.length, 0)
  assert.equal(c.defaultAllowed.filter((d) => d.kind === 'keyword').length, 1)
  assert.equal(c.defaultAllowed.filter((d) => d.kind === 'metric').length, 2)
  // Prep doc mein har added cheez: 1 skill + 2 metric.
  assert.equal(c.prepDocEntries.length, 3)
  assert.ok(c.prepDocEntries.some((e) => e.kind === 'woven_skill' && e.skill === 'Test Automation'))
  assert.equal(c.prepDocEntries.filter((e) => e.kind === 'suggested_metric').length, 2)
  const g = gateBulletsForDocx(alekyaBullets, { jdKeywords: alekyaMissing, canonicalResume: canonical(['Java', 'React']) })
  assert.equal(g.gatedBullets.length, 3)
  assert.ok(g.gatedBullets.some((b) => /30%/.test(b.rewrittenText)), 'declared metric bina confirm jaata hai')
  assert.deepEqual(g.blockedWovenSkills, [])
})

check('Alekya audit records: system_default/default_allow, admin confirm par admin record', () => {
  const records = buildConfirmationRecords({
    bulletAudit: alekyaBullets, jdKeywords: alekyaMissing, canonicalResume: canonical(['Java']),
    confirmedAt: '2026-12-22T08:00:00.000Z', candidateKey: 'cand-A',
  })
  assert.equal(records.length, 3)
  assert.ok(records.every((r) => r.confirmedBy === 'system_default' && r.source === 'default_allow' && r.candidateKey === 'cand-A'))
  const adminRecords = buildConfirmationRecords({
    bulletAudit: alekyaBullets, jdKeywords: alekyaMissing, canonicalResume: canonical(['Java']),
    confirmAllKeywords: true, confirmedMetricBulletIds: ['exp_0_b1', 'exp_0_b2'],
    confirmedAt: '2026-12-22T08:00:00.000Z',
  })
  assert.equal(adminRecords.length, 3)
  assert.ok(adminRecords.every((r) => r.confirmedBy === 'admin'))
  assert.equal(adminRecords.find((r) => r.kind === 'keyword').source, 'confirm_all')
})

// --- Sanjana: 12+ dashboards / estimated 25% suggested ---
const sanjanaBullets = [
  { bulletId: 'exp_0_b0', original: 'Built dashboards for clinical teams', rewrittenText: 'Built 12+ dashboards for clinical teams', addedKeywords: [], addedMetrics: ['12+'], metricStatus: 'suggested_unverified', metricBasis: 'The mechanism removes the recurring manual step behind this work, so this size is a modest, checkable estimate for the change described.' },
  { bulletId: 'exp_0_b1', original: 'Reduced manual reporting effort', rewrittenText: 'Reduced manual reporting effort by an estimated 25%', addedKeywords: [], addedMetrics: ['25%'], metricStatus: 'suggested_unverified', metricBasis: 'The mechanism removes the recurring manual step behind this work, so this size is a modest, checkable estimate for the change described.' },
]

check('Sanjana: dono declared number bina confirm DOCX mein, prep doc mein disclosed', () => {
  const c = classifyConfirmations({ bulletAudit: sanjanaBullets, jdKeywords: [], canonicalResume: canonical(['SQL', 'R']) })
  assert.equal(c.blockedSenseless.length, 0)
  assert.equal(c.prepDocEntries.filter((e) => e.kind === 'suggested_metric').length, 2)
  const g = gateBulletsForDocx(sanjanaBullets, { jdKeywords: [], canonicalResume: canonical(['SQL', 'R']) })
  assert.ok(g.gatedBullets.some((b) => /12\+/.test(b.rewrittenText)))
  assert.ok(g.gatedBullets.some((b) => /25%/.test(b.rewrittenText)))
})

// --- Sahil: Data Visualization weave (anchor: Excel reports) + 25+/40+ ---
const sahilBullets = [
  { bulletId: 'exp_0_b0', original: 'Prepared stakeholder reports in Excel', rewrittenText: 'Designed data visualization around stakeholder requirements in Excel', addedKeywords: ['Data Visualization'], addedMetrics: [] },
  { bulletId: 'exp_0_b1', original: 'Supported provider operations teams', rewrittenText: 'Supported 25+ provider operations teams across 40+ facilities', addedKeywords: [], addedMetrics: ['25+', '40+'], metricStatus: 'suggested_unverified', metricBasis: 'The mechanism removes the recurring manual step behind this work, so this size is a modest, checkable estimate for the change described.' },
]
const sahilMissing = [{ keyword: 'Data Visualization' }]
const sahilCanonical = canonical({ Analytics: ['SQL', 'Excel', 'Data Visualization'] })

check('Sahil: sense weave + declared volume bina confirm jaaye, skills-section claim bhi anchored', () => {
  const g = gateBulletsForDocx(sahilBullets, { jdKeywords: sahilMissing, canonicalResume: sahilCanonical })
  assert.equal(g.gatedBullets.length, 2)
  assert.deepEqual(g.blockedWovenSkills, [], 'anchored skill Technical Skills se strip nahi hogi')
  const c = classifyConfirmations({ bulletAudit: sahilBullets, jdKeywords: sahilMissing, canonicalResume: sahilCanonical })
  assert.equal(c.blockedSenseless.length, 0)
  assert.ok(c.defaultAllowed.some((d) => d.kind === 'keyword' && d.skills.includes('Data Visualization')))
  assert.ok(c.prepDocEntries.some((e) => e.kind === 'woven_skill'))
  assert.ok(c.prepDocEntries.some((e) => e.kind === 'suggested_metric'))
})

// --- Haswanth: Data Visualization sense, HIPAA senseless ---
const haswanthBullets = [
  { bulletId: 'exp_0_b0', original: 'Analyzed supply chain data in Power BI', rewrittenText: 'Designed Power BI dashboards around supply-chain review requirements for planners', addedKeywords: ['Data Visualization'], addedMetrics: [] },
  { bulletId: 'exp_0_b1', original: 'Cleaned shipment datasets', rewrittenText: 'Cleaned shipment datasets under HIPAA rules', addedKeywords: ['HIPAA'], addedMetrics: [] },
]
const haswanthMissing = [{ keyword: 'Data Visualization' }, { keyword: 'HIPAA' }]
const haswanthCanonical = canonical({ Data: ['SQL', 'Power BI', 'HIPAA', 'Data Visualization'] })

check('Haswanth: sense DV bina confirm jaaye, senseless HIPAA ruke + strip list + prep blocked entry', () => {
  const g = gateBulletsForDocx(haswanthBullets, { jdKeywords: haswanthMissing, canonicalResume: haswanthCanonical })
  assert.deepEqual(g.gatedBullets.map((b) => b.bulletId), ['exp_0_b0'])
  assert.deepEqual(g.blockedWovenSkills, ['hipaa'], 'HIPAA har section se strip hoga')
  assert.equal(g.excluded[0].reason, 'senseless_woven_skill_blocked')
  const c = classifyConfirmations({ bulletAudit: haswanthBullets, jdKeywords: haswanthMissing, canonicalResume: haswanthCanonical })
  assert.ok(c.blockedSenseless.some((b) => b.kind === 'keyword' && b.skills.includes('HIPAA')))
  assert.ok(c.prepDocEntries.some((e) => e.kind === 'blocked_senseless_skill' && e.skill === 'HIPAA'))
  assert.ok(c.prepDocEntries.some((e) => e.kind === 'woven_skill' && e.skill === 'Data Visualization'))
})

check('Haswanth: admin confirm / confirm-all / record senseless HIPAA nahi kholta, admin edit kholta hai disclosed', () => {
  for (const opts of [
    { confirmedKeywordBulletIds: ['exp_0_b1'] },
    { confirmAllKeywords: true },
    { confirmedKeywordSkills: ['HIPAA'] },
    { confirmationRecords: [{ kind: 'keyword', bulletId: 'exp_0_b1', skills: ['HIPAA'], confirmedBy: 'admin', confirmedAt: '2026-12-22T09:00:00.000Z', source: 'bullet_id' }] },
  ]) {
    const g = gateBulletsForDocx(haswanthBullets, { jdKeywords: haswanthMissing, canonicalResume: haswanthCanonical, ...opts })
    assert.deepEqual(g.gatedBullets.map((b) => b.bulletId), ['exp_0_b0'], JSON.stringify(opts))
  }
  const edited = gateBulletsForDocx(haswanthBullets, {
    jdKeywords: haswanthMissing, canonicalResume: haswanthCanonical,
    editedBulletIds: ['exp_0_b1'],
  })
  assert.equal(edited.gatedBullets.length, 2, 'admin ke apne shabd (edited bullet) jaate hain')
  assert.ok(edited.defaultAllowed.some((d) => d.source === 'admin_edited'))
})

// --- Undeclared metric: chhupaya jhooth rukta hai ---
check('undeclared metric strip, declared saath wala bacha, prep doc dono listed', () => {
  const b = [{ bulletId: 'x1', original: 'Supported provider teams', rewrittenText: 'Supported 25+ provider teams improving speed by 40%', addedKeywords: [], addedMetrics: ['25+'], metricStatus: 'suggested_unverified', metricBasis: 'The mechanism removes the recurring manual step behind this work, so this size is a modest, checkable estimate for the change described.' }]
  const g = gateBulletsForDocx(b, { jdKeywords: [], canonicalResume: canonical(['SQL']) })
  assert.equal(g.gatedBullets.length, 1)
  assert.ok(/25\+/.test(g.gatedBullets[0].rewrittenText), 'declared metric rehta hai')
  assert.ok(!/40%/.test(g.gatedBullets[0].rewrittenText), 'undeclared metric strip')
  assert.ok(g.blockedSenseless.some((x) => x.reason === 'undeclared_metric_blocked'))
  assert.ok(g.prepDocEntries.some((e) => e.kind === 'suggested_metric'))
  assert.ok(g.prepDocEntries.some((e) => e.kind === 'blocked_undeclared_metric'))
})

// --- Forged flags / records kuch unlock nahi karte ---
check('stored flags + candidate/forged record: senseless band, sense bina unke bhi jaata hai', () => {
  const senseless = [{ bulletId: 'x1', original: 'Cleaned shipment records for teams', rewrittenText: 'Built Data Visualization for 25+ teams', addedKeywords: ['Data Visualization'], addedMetrics: ['25+'], metricStatus: 'suggested_unverified', metricBasis: 'The mechanism removes the recurring manual step behind this work, so this size is a modest, checkable estimate for the change described.', metricConfirmed: true, keywordConfirmed: true, confirmed: true }]
  const g = gateBulletsForDocx(senseless, { jdKeywords: sahilMissing, canonicalResume: canonical(['SQL']) })
  assert.equal(g.gatedBullets.length, 0, 'anchor-less weave forged flag se nahi ghusti')
  const candRec = [{ kind: 'keyword', bulletId: 'exp_0_b0', skills: ['Data Visualization'], confirmedBy: 'candidate', confirmedAt: '2026-12-22T09:00:00.000Z', source: 'bullet_id' }]
  assert.equal(confirmedIdsFromRecords(candRec, 'keyword').size, 0)
  assert.equal(CONFIRMATION_POLICY, 'default_allow_disclosed')
  const summary = confirmationSummary({ records: candRec })
  assert.equal(summary.confirmed.length, 0)
  assert.equal(summary.invalidRecords.length, 1)
})

check('records merge: system_default audit persist, admin record outrank kare, forged drop', () => {
  const sys = buildConfirmationRecords({
    bulletAudit: sahilBullets, jdKeywords: sahilMissing, canonicalResume: sahilCanonical,
    confirmedAt: '2026-12-22T09:00:00.000Z',
  })
  assert.ok(sys.length >= 2 && sys.every((r) => r.confirmedBy === 'system_default'))
  const admin = buildConfirmationRecords({
    bulletAudit: sahilBullets, jdKeywords: sahilMissing, canonicalResume: sahilCanonical,
    confirmedKeywordBulletIds: ['exp_0_b0'], confirmedAt: '2026-12-22T08:30:00.000Z',
  })
  const merged = mergeConfirmationRecords(sys, admin)
  const kw = merged.find((r) => r.kind === 'keyword' && r.bulletId === 'exp_0_b0')
  assert.equal(kw.confirmedBy, 'admin', 'admin verification system_default se upar')
  const forged = [{ kind: 'keyword', bulletId: 'exp_0_b0', skills: ['HIPAA'], confirmedBy: 'system_default', confirmedAt: '2026-12-22T09:00:00.000Z', source: 'bullet_id' }]
  assert.ok(!mergeConfirmationRecords([], forged).some((r) => r.skills?.includes('HIPAA')),
    'system_default bina default_allow source ke forged hai, drop')
})

check('summary disclosure: policy + defaultAllowed + blockedSenseless + prepDocEntries + pending alias label', () => {
  const c = classifyConfirmations({ bulletAudit: haswanthBullets, jdKeywords: haswanthMissing, canonicalResume: haswanthCanonical })
  const summary = confirmationSummary({
    records: buildConfirmationRecords({ bulletAudit: haswanthBullets, jdKeywords: haswanthMissing, canonicalResume: haswanthCanonical }),
    defaultAllowed: c.defaultAllowed,
    blockedSenseless: c.blockedSenseless,
    prepDocEntries: c.prepDocEntries,
    pendingKeywordConfirmations: c.pendingKeywordConfirmations,
    pendingMetricConfirmations: c.pendingMetricConfirmations,
    persisted: true,
  })
  assert.equal(summary.policy, 'default_allow_disclosed')
  assert.ok(summary.defaultAllowed.length > 0)
  assert.ok(summary.blockedSenseless.some((b) => b.skills?.includes('HIPAA')))
  assert.ok(summary.prepDocEntries.length >= 2)
  assert.equal(summary.pendingMeaning, 'blocked_senseless_only_not_awaiting_confirmation')
  assert.ok(summary.defaultAllowedRecords.length > 0)
  assert.equal(summary.confirmed.length, 0)
})

// --- Controller + docx service wiring (source checks; partial repo) ---
const controllerSrc = fs.readFileSync(new URL('../controllers/assessmentController.js', import.meta.url), 'utf8')
const docxSrc = fs.readFileSync(new URL('../services/docxResumeService.js', import.meta.url), 'utf8')

check('controller: teenon 409 confirm block gayab, disclosure header mein defaultAllowed/blocked/prep', () => {
  assert.ok(!controllerSrc.includes('WOVEN_MISSING_SKILL_CONFIRMATION_REQUIRED'))
  assert.ok(!controllerSrc.includes('WOVEN_KEYWORD_CONFIRMATION_REQUIRED'))
  assert.ok(!controllerSrc.includes('ADDED_METRICS_CONFIRMATION_REQUIRED'))
  assert.ok(!/res\.status\(409\)/.test(controllerSrc))
  assert.match(controllerSrc, /defaultAllowed: allDefaultAllowed/)
  assert.match(controllerSrc, /blockedSenseless: allBlockedSenseless/)
  assert.match(controllerSrc, /prepDocEntries: allPrepDocEntries/)
  assert.match(controllerSrc, /X-Confirmation-Summary/)
  assert.match(controllerSrc, /user\.aiReport\.confirmationRecords = allConfirmationRecords/)
  assert.match(controllerSrc, /editedBulletIds: editedConfirmIds/)
})

check('controller: confirm inputs sirf isAdmin, isNewAdded gate alag se wired', () => {
  assert.match(controllerSrc, /isAdmin && Array\.isArray\(req\.body\?\.confirmedKeywordBulletIds\)/)
  assert.match(controllerSrc, /isAdmin && Array\.isArray\(req\.body\?\.confirmedNewAddedBulletIds\)/)
  assert.match(controllerSrc, /confirmedNewAddedBulletIds: confirmAllNewAdded/)
})

check('docx service: shared sense gate + blocked strip + disclosure confirmationGate mein', () => {
  assert.match(docxSrc, /gateBulletsForDocx\(tailoredBullets/)
  assert.match(docxSrc, /blockedWoven/)
  assert.match(docxSrc, /defaultAllowed: gate\.defaultAllowed/)
  assert.match(docxSrc, /prepDocEntries: gate\.prepDocEntries/)
  assert.match(docxSrc, /editedBulletIds: options\.editedBulletIds/)
})

console.log(`\n${passed} passed, ${failed} failed (SAMPLE data, no live LLM)`)
if (failures.length) { console.log(failures.join('\n')); process.exit(1) }
