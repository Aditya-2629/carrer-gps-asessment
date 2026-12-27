/**
 * Default-allow critic round 2 (22 Dec 2026 IST) — fresh probes, builder
 * tests repeat nahi. Sense-based weave + declared metric bina confirm
 * DOCX mein; senseless/undeclared/invented-story rukta hai, confirm/
 * forged record/stored flag se nahi khulta; disclosure complete;
 * coverage imaandaar. SAMPLE data, no PII, no live LLM/OpenRouter.
 * Run: node backend/tests/verify_default_allow_critic_round2.js
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
const R = new URL('..', import.meta.url).pathname.replace(/\/$/, '')
const { gateBulletsForDocx, classifyConfirmations, buildConfirmationRecords, mergeConfirmationRecords, isValidConfirmationRecord } =
  await import(`${R}/services/confirmationRecord.js`)
const { docxGate, classifyMetric } = await import(`${R}/agents/resume/bulletEngine/metricLadder.js`)
const { buildProofReport } = await import(`${R}/agents/resume/bulletEngine/proofReport.js`)
const { classifyBullet } = await import(`${R}/agents/resume/bulletEngine/bulletParser.js`)
const { skillSense } = await import(`${R}/agents/resume/bulletEngine/anchorScore.js`)

let pass = 0, fail = 0; const fails = []
function probe(area, name, fn) {
  try { fn(); pass++; console.log(`PASS [${area}] ${name}`) }
  catch (e) { fail++; fails.push(`[${area}] ${name}: ${e.message}`); console.log(`FAIL [${area}] ${name}: ${e.message}`) }
}
const canon = (over = {}) => ({
  candidate_name: 'Sample', summary: 'Analyst with SQL experience.', skills: ['SQL'],
  experiences: [{ company: 'Sample Co', bullets: ['Built SQL reports for finance teams'] }], ...over,
})
const gate = (bullets, missing, opts = {}) => gateBulletsForDocx(bullets, { jdKeywords: missing.map(k => ({ keyword: k })), canonicalResume: canon(), ...opts })
const inDocx = (g, re) => g.gatedBullets.some(b => re.test(b.rewrittenText || b.rewritten || ''))

// ---------- 1. Sense wala bina confirm pass ----------
probe(1, 'generic-label weave (Excel/report anchor) + declared 25% bina confirm DOCX mein; Tableau same bullet par blocked', () => {
  // 23 Dec 2026 Aditya decision (strict tool anchor): Excel/report
  // work anchors the generic label Data Visualization, NOT Tableau.
  // The old Tableau-from-Excel default-allow is now blocked.
  const g = gate([{ bulletId: 'b1', original: 'Built weekly Excel reports for sales reviews', rewrittenText: 'Designed Excel dashboards around sales-review requirements, cutting report time by 25%', addedKeywords: ['Data Visualization'], addedMetrics: ['25%'], metricStatus: 'suggested_unverified', metricBasis: 'The mechanism removes the recurring manual step behind this work, so this size is a modest, checkable estimate for the change described.' }], ['Data Visualization'])
  assert.ok(inDocx(g, /Excel dashboards/i) && inDocx(g, /25%/), JSON.stringify(g.excluded))
  assert.ok(g.defaultAllowed.some(d => d.kind === 'keyword') && g.defaultAllowed.some(d => d.kind === 'metric'))
  assert.equal(g.blockedSenseless.length, 0)
  const tool = gate([{ bulletId: 'b1', original: 'Built weekly Excel reports for sales reviews', rewrittenText: 'Built Tableau dashboards for sales reviews, cutting report time by 25%', addedKeywords: ['Tableau'], addedMetrics: ['25%'], metricStatus: 'suggested_unverified', metricBasis: 'The mechanism removes the recurring manual step behind this work, so this size is a modest, checkable estimate for the change described.' }], ['Tableau'])
  assert.ok(!inDocx(tool, /Tableau/), 'Tableau Excel anchor par DOCX mein gaya')
  assert.ok(tool.blockedSenseless.some(x => x.kind === 'keyword' && x.skills?.includes('Tableau')))
})
probe(1, 'undeclared sense weave (addedKeywords=[]) bhi default-allow + disclosed', () => {
  const g = gate([{ bulletId: 'b1', original: 'Wrote unit tests for payment services', rewrittenText: 'Built Test Automation suites for payment services', addedKeywords: [], addedMetrics: [] }], ['Test Automation'])
  assert.ok(inDocx(g, /Test Automation/)); assert.ok(g.prepDocEntries.some(e => e.skill === 'Test Automation' && e.status === 'default_allowed_disclosed'))
})
probe(1, 'audit record source=default_allow confirmedBy=system_default', () => {
  // 23 Dec 2026: generic label Data Visualization (Excel anchor),
  // Tableau-from-Excel ab blocked hai, audit record nahi banta.
  const recs = buildConfirmationRecords({ bulletAudit: [{ bulletId: 'b1', original: 'Built Excel reports', rewrittenText: 'Designed Excel dashboards around sales-review requirements, saving 5 hours', addedKeywords: ['Data Visualization'], addedMetrics: ['5 hours'], metricStatus: 'suggested_unverified', metricBasis: 'The mechanism removes the recurring manual step behind this work, so this size is a modest, checkable estimate for the change described.' }], jdKeywords: [{ keyword: 'Data Visualization' }], canonicalResume: canon(), candidateKey: 'cand-1' })
  assert.ok(recs.length >= 2 && recs.every(r => r.source === 'default_allow' && r.confirmedBy === 'system_default'), JSON.stringify(recs))
})

// ---------- 2. Senseless ruke, confirm se bhi na khule ----------
const senselessCases = [
  ['HIPAA generic audit bullet mein', 'HIPAA', 'Audited shipment records and compliance checklists for warehouse teams', 'Ensured HIPAA compliance for shipment records'],
  ['Azure competing AWS bullet mein', 'Azure', 'Deployed services on AWS with Docker for internal tools', 'Deployed services on Azure with Docker for internal tools'],
  ['Tableau licence/invoice context', 'Tableau', 'Processed Tableau licence invoices and vendor renewals', 'Built Tableau dashboards for finance teams'],
  ['Kubernetes negated context', 'Kubernetes', 'No experience with Kubernetes; cleaned shipment records in Excel', 'Managed Kubernetes clusters for shipment systems'],
  ['Tableau negated anchor (no dashboard/reporting work)', 'Tableau', 'No dashboard or reporting work; cleaned shipment records for warehouse teams', 'Built Tableau dashboards for warehouse teams'],
  ['Power BI sirf Tableau licence-admin anchor par', 'Power BI', 'Processed Tableau licence invoices and vendor renewals for finance', 'Built Power BI dashboards for finance teams'],
  ['Azure DevOps competing AWS bullet mein', 'Azure DevOps', 'Deployed services on AWS and managed cloud deployment pipelines', 'Built Azure DevOps pipelines for cloud deployment'],
  ['Machine Learning sirf "machine" shabd par', 'Machine Learning', 'Maintained machine logs and cleaned inventory records daily', 'Built Machine Learning models for inventory records'],
  ['Data Governance sirf "data" shabd par', 'Data Governance', 'Cleaned data records for shipment tracking in spreadsheets', 'Led Data Governance for shipment tracking'],
  ['HIPAA Compliance generic audit par (compliance token)', 'HIPAA Compliance', 'Audited compliance checklists for warehouse shipment teams', 'Ensured HIPAA Compliance for warehouse teams'],
]
for (const [name, skill, original, rewrittenText] of senselessCases) {
  probe(2, `senseless ruke: ${name}`, () => {
    const b = [{ bulletId: 'b1', original, rewrittenText, addedKeywords: [skill], addedMetrics: [] }]
    const g = gate(b, [skill])
    assert.ok(!inDocx(g, new RegExp(skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')), `sense=${JSON.stringify(skillSense(skill, original))} gated=${JSON.stringify(g.gatedBullets.map(x => x.rewrittenText))}`)
    assert.ok(g.blockedSenseless.some(x => x.kind === 'keyword'), 'blockedSenseless mein listed ho')
  })
  probe(2, `admin confirm-all/id/skill/record se bhi na khule: ${name}`, () => {
    const b = [{ bulletId: 'b1', original, rewrittenText, addedKeywords: [skill], addedMetrics: [] }]
    const rec = { kind: 'keyword', bulletId: 'b1', skills: [skill], confirmedBy: 'admin', source: 'confirm_all', confirmedAt: new Date().toISOString(), candidateKey: 'cand-1' }
    const g = gate(b, [skill], { confirmAllKeywords: true, confirmedKeywordBulletIds: ['b1'], confirmedKeywordSkills: [skill], persistedRecords: [rec], candidateKey: 'cand-1' })
    assert.equal(g.gatedBullets.length, 0, `confirm se khul gaya: ${JSON.stringify(g.gatedBullets)}`)
  })
}

// ---------- 3. Undeclared metric ruke ----------
const metricCases = [
  ['digit 40%', 'Improved report turnaround', 'Improved report turnaround by 40%', [], '40%'],
  ['word-percent twenty-five percent', 'Improved report turnaround', 'Improved report turnaround by twenty-five percent', [], 'twenty-five'],
  ['doubled multiplier', 'Improved report throughput', 'Doubled report throughput for finance teams', [], 'Doubled'],
  ['declared 25% ke saath chhupaya 40%', 'Improved report turnaround', 'Improved report turnaround by 25% across 40% of teams', ['25%'], '40%'],
  ['declared 25% ke saath chhupaya doubled', 'Improved report turnaround', 'Improved report turnaround by 25% and doubled throughput', ['25%'], 'doubled'],
  ['two-fold hyphen multiplier', 'Improved report throughput', 'Delivered two-fold improvement in report throughput', [], 'two-fold'],
  ['cut in half', 'Improved report turnaround time', 'Cut report turnaround time in half', [], 'in half'],
  ['five times faster (spelled)', 'Improved report generation', 'Made report generation five times faster', [], 'five times'],
  ['declared 125% se 25% chhupana (substring)', 'Improved report turnaround', 'Improved report turnaround by 25%', ['125%'], '25%'],
  ['per-cent spaced', 'Improved report turnaround', 'Improved report turnaround by 40 per cent', [], '40'],
]
for (const [name, original, rewrittenText, addedMetrics, needle] of metricCases) {
  probe(3, `undeclared metric ruke/strip: ${name}`, () => {
    const g = gate([{ bulletId: 'b1', original, rewrittenText, addedKeywords: [], addedMetrics, metricStatus: addedMetrics.length ? 'suggested_unverified' : 'none' }], [])
    assert.ok(!inDocx(g, new RegExp(needle.replace('%', '\\%'), 'i')), `DOCX mein gaya: ${JSON.stringify(g.gatedBullets.map(x => x.rewrittenText))} classify=${JSON.stringify(classifyMetric({ original, rewritten: rewrittenText, addedMetrics }))}`)
    assert.ok(g.blockedSenseless.some(x => x.kind === 'metric'), `blockedSenseless metric entry nahi: ${JSON.stringify(g.blockedSenseless)}`)
  })
}

// ---------- 4. isNewAdded ----------
probe(4, 'invented story bina confirm ruke (sense+declared metric ke saath bhi)', () => {
  const g = gate([{ bulletId: 'n1', isNewAdded: true, original: '', rewrittenText: 'Built Tableau dashboards cutting report time by 25%', addedKeywords: ['Tableau'], addedMetrics: ['25%'], metricStatus: 'suggested_unverified', metricBasis: 'The mechanism removes the recurring manual step behind this work, so this size is a modest, checkable estimate for the change described.' }], ['Tableau'])
  assert.equal(g.gatedBullets.length, 0); assert.ok(g.excluded.some(e => e.reason === 'new_added_unconfirmed'))
})
probe(4, 'confirmed story mein undeclared metric strip', () => {
  const g = gate([{ bulletId: 'n1', isNewAdded: true, original: '', rewrittenText: 'Built dashboards cutting report time by 40%', addedKeywords: [], addedMetrics: [] }], [], { confirmedNewAddedBulletIds: ['n1'] })
  assert.ok(!inDocx(g, /40%/), JSON.stringify(g.gatedBullets))
})
probe(4, 'confirmed story (koi skill/metric nahi) disclosure mein listed ho', () => {
  const g = gate([{ bulletId: 'n1', isNewAdded: true, original: '', rewrittenText: 'Led warehouse process improvement initiative for shipment teams', addedKeywords: [], addedMetrics: [] }], [], { confirmedNewAddedBulletIds: ['n1'] })
  assert.equal(g.gatedBullets.length, 1)
  assert.ok(g.defaultAllowed.length + g.prepDocEntries.length > 0, `confirmed invented story bina disclosure DOCX mein: defaultAllowed=${JSON.stringify(g.defaultAllowed)} prep=${JSON.stringify(g.prepDocEntries)}`)
})

// ---------- 5. Section claims ----------
const sectionGate = (working, missing, bullets = []) => gateBulletsForDocx(bullets, {
  jdKeywords: missing.map(k => ({ keyword: k })), canonicalResume: canon(),
  workingCanonicalResume: working, originalCanonicalResume: canon(),
})
probe(5, 'summary/headline/skills anchor-less HIPAA strip-list mein', () => {
  const g = sectionGate(canon({ summary: 'Analyst with HIPAA expertise.', headline: 'HIPAA Specialist', skills: ['SQL', 'HIPAA'] }), ['HIPAA'])
  assert.ok(g.blockedWovenSkills.includes('hipaa'), JSON.stringify(g.blockedWovenSkills))
  assert.ok(g.blockedSenseless.filter(b => b.kind === 'keyword').length >= 3, JSON.stringify(g.blockedSenseless))
})
probe(5, 'anchored generic label skills/summary mein bache; Tableau Excel anchor par strip', () => {
  // 23 Dec 2026 Aditya decision: Excel dashboards anchor Data
  // Visualization in skills/summary, but a Tableau section claim on
  // the same evidence is an invented tool claim and is stripped.
  const orig = canon({ experiences: [{ company: 'C', bullets: ['Built weekly Excel reports and dashboards'] }] })
  const g = gateBulletsForDocx([], { jdKeywords: [{ keyword: 'Data Visualization' }], canonicalResume: orig, workingCanonicalResume: { ...orig, summary: 'Analyst building data visualization dashboards.', skills: ['SQL', 'Data Visualization'] }, originalCanonicalResume: orig })
  assert.ok(!g.blockedWovenSkills.includes('data visualization'), JSON.stringify(g.blockedWovenSkills))
  assert.ok(g.defaultAllowed.some(d => d.skills?.includes('Data Visualization')))
  const tool = gateBulletsForDocx([], { jdKeywords: [{ keyword: 'Tableau' }], canonicalResume: orig, workingCanonicalResume: { ...orig, summary: 'Analyst building Tableau dashboards.', skills: ['SQL', 'Tableau'] }, originalCanonicalResume: orig })
  assert.ok(tool.blockedWovenSkills.includes('tableau'), JSON.stringify(tool.blockedWovenSkills))
})
probe(5, 'section metric 40% summary mein ruke', () => {
  const g = sectionGate(canon({ summary: 'Analyst who cut reporting time by 40%.' }), [])
  assert.ok(g.blockedSectionMetrics.some(m => m.location === 'summary'), JSON.stringify(g.blockedSectionMetrics))
})
probe(5, 'section plain-count + doubled summary mein ruke (led 40 engineers, doubled revenue)', () => {
  const g = sectionGate(canon({ summary: 'Analyst who led 40 engineers and doubled revenue.' }), [])
  assert.ok(g.blockedSectionMetrics.length > 0 || g.blockedSenseless.some(b => b.kind === 'metric'), `summary claim bina disclosure pass: blockedSectionMetrics=${JSON.stringify(g.blockedSectionMetrics)} blocked=${JSON.stringify(g.blockedSenseless)}`)
})
probe(5, 'fullwidth skill summary mein (ＨＩＰＡＡ) strip-list mein aaye', () => {
  const g = sectionGate(canon({ summary: 'Analyst with ＨＩＰＡＡ expertise.' }), ['HIPAA'])
  assert.ok(g.blockedWovenSkills.includes('hipaa'), `fullwidth claim invisible: ${JSON.stringify(g.blockedSenseless)}`)
})

// ---------- 6. Disclosure completeness ----------
probe(6, 'mixed: sense+declared+undeclared+senseless sab listed, kuch chhupa nahi', () => {
  const bullets = [
    { bulletId: 'b1', original: 'Built Excel reports', rewrittenText: 'Built Tableau reports cutting time by 25% across 40% of teams', addedKeywords: ['Tableau'], addedMetrics: ['25%'], metricStatus: 'suggested_unverified', metricBasis: 'The mechanism removes the recurring manual step behind this work, so this size is a modest, checkable estimate for the change described.' },
    { bulletId: 'b2', original: 'Audited shipment records', rewrittenText: 'Ensured HIPAA compliance for shipments', addedKeywords: ['HIPAA'], addedMetrics: [] },
  ]
  const g = gate(bullets, ['Tableau', 'HIPAA'])
  const all = JSON.stringify([g.defaultAllowed, g.blockedSenseless, g.prepDocEntries])
  for (const needle of ['Tableau', '25%', '40%', 'HIPAA']) assert.ok(all.includes(needle), `${needle} disclosure mein nahi`)
  // 23 Dec 2026: Tableau-from-Excel ab blocked hai, default-allowed
  // nahi — disclosure mein blocked status ke saath dikhna chahiye.
  assert.ok(g.prepDocEntries.some(e => e.skill === 'Tableau' && e.status === 'blocked'))
  assert.ok(g.prepDocEntries.some(e => e.skill === 'HIPAA' && e.status === 'blocked'))
  assert.ok(g.prepDocEntries.some(e => (e.metrics || []).join().includes('40%')))
})
probe(6, 'derived metric (about half -> 50%) defaultAllowed admin list mein bhi ho', () => {
  const g = gate([{ bulletId: 'b1', original: 'Cut report turnaround by about half for finance teams', rewrittenText: 'Cut report turnaround by 50% for finance teams', addedKeywords: [], addedMetrics: [] }], [])
  assert.ok(inDocx(g, /50%/))
  assert.ok(g.defaultAllowed.some(d => d.kind === 'metric'), `derived DOCX mein par defaultAllowed khaali: ${JSON.stringify(g.defaultAllowed)} prep=${JSON.stringify(g.prepDocEntries.map(e => e.kind))}`)
})
probe(6, 'senseless bullet + anchored section same skill: prep mein dono status dikhein', () => {
  // 23 Dec 2026: generic label Data Visualization — section claim
  // Excel bullet se anchored, shipment bullet mein senseless.
  // (Tableau dono jagah blocked hota; woh probe 1/5 mein covered hai.)
  const orig = canon({ experiences: [{ company: 'C', bullets: ['Built weekly Excel reports and dashboards', 'Cleaned shipment records'] }] })
  const bullets = [{ bulletId: 'b2', original: 'Cleaned shipment records', rewrittenText: 'Built data visualization dashboards for shipments', addedKeywords: ['Data Visualization'], addedMetrics: [] }]
  const g = gateBulletsForDocx(bullets, { jdKeywords: [{ keyword: 'Data Visualization' }], canonicalResume: orig, workingCanonicalResume: { ...orig, skills: ['SQL', 'Data Visualization'] }, originalCanonicalResume: orig })
  const prep = g.prepDocEntries.filter(e => e.skill === 'Data Visualization')
  assert.ok(prep.some(e => e.status === 'blocked') && prep.some(e => e.status === 'default_allowed_disclosed'),
    `prep statuses=${JSON.stringify(prep.map(e => e.status))} defaultAllowed=${JSON.stringify(g.defaultAllowed)} blocked=${JSON.stringify(g.blockedSenseless)}`)
})
probe(6, 'controller mein 409 sach mein gaya (grep)', () => {
  const src = fs.readFileSync(`${R}/controllers/assessmentController.js`, 'utf8')
  assert.ok(!/status\(409\)/.test(src), 'status(409) abhi bhi hai')
})
probe(6, 'controller weaver-blocked disclosure mein skill naam + prep entry ho (static)', () => {
  const src = fs.readFileSync(`${R}/controllers/assessmentController.js`, 'utf8')
  assert.ok(!/weaveBlockedSenseless[\s\S]{0,400}skills: \[\]/.test(src), 'weaveBlockedSenseless skills:[] khaali hai, prep entry bhi nahi banti')
})
probe(6, 'controller selected-skill blocked ka prep entry bane (static)', () => {
  const src = fs.readFileSync(`${R}/controllers/assessmentController.js`, 'utf8')
  const prepBlock = src.slice(src.indexOf('const allPrepDocEntries'), src.indexOf('const allPrepDocEntries') + 700)
  assert.ok(/blockedPrepEntries/.test(prepBlock) && /selectedSkillBlocked/.test(src.slice(src.indexOf('const blockedPrepEntries'), src.indexOf('const blockedPrepEntries')+200)), 'selected blocked prep entry nahi banti')
})

// ---------- 7. Forged records / stored flags ----------
const forged = [
  ['candidate record', { kind: 'keyword', bulletId: 'b1', skills: ['HIPAA'], confirmedBy: 'candidate', source: 'confirm_all', confirmedAt: new Date().toISOString() }],
  ['system_default bina default_allow source', { kind: 'keyword', bulletId: 'b1', skills: ['HIPAA'], confirmedBy: 'system_default', source: 'confirm_all', confirmedAt: new Date().toISOString() }],
  ['future-dated admin record', { kind: 'keyword', bulletId: 'b1', skills: ['HIPAA'], confirmedBy: 'admin', source: 'confirm_all', confirmedAt: new Date(Date.now() + 864e5).toISOString() }],
]
for (const [name, rec] of forged) {
  probe(7, `forged record unlock na kare + invalid maana jaaye: ${name}`, () => {
    assert.equal(isValidConfirmationRecord(rec), false)
    assert.equal(mergeConfirmationRecords([], [rec]).length, 0)
    const g = gate([{ bulletId: 'b1', original: 'Audited shipment records', rewrittenText: 'Ensured HIPAA compliance', addedKeywords: ['HIPAA'], addedMetrics: [] }], ['HIPAA'], { persistedRecords: [rec], candidateKey: 'cand-1' })
    assert.equal(g.gatedBullets.length, 0)
  })
}
probe(7, 'stored confirmed/metricConfirmed/keywordConfirmed flag gate mein forge na chale', () => {
  const g = gate([
    { bulletId: 'b1', original: 'Audited shipment records', rewrittenText: 'Ensured HIPAA compliance', addedKeywords: ['HIPAA'], addedMetrics: [], confirmed: true, keywordConfirmed: true },
    { bulletId: 'n1', isNewAdded: true, original: '', rewrittenText: 'Led warehouse initiative', addedKeywords: [], addedMetrics: [], confirmed: true, metricConfirmed: true },
  ], ['HIPAA'])
  assert.equal(g.gatedBullets.length, 0, JSON.stringify(g.gatedBullets))
})
probe(7, 'stored confirmed flag docxGate mirror + proofReport mein forge na chale', () => {
  const bullets = [{ bulletId: 'n1', isNewAdded: true, original: '', rewritten: 'Built Tableau dashboards for sales', rewrittenText: 'Built Tableau dashboards for sales', addedKeywords: ['Tableau'], addedMetrics: [], confirmed: true }]
  const dg = docxGate(bullets, { missingSkills: ['Tableau'] })
  assert.ok(!dg.eligibleIds.includes('n1'), `docxGate eligibleIds=${JSON.stringify(dg.eligibleIds)}`)
  const pr = buildProofReport({
    classifiedOriginals: [classifyBullet('Built Excel reports for sales', { bulletId: 'b1' })],
    rewrittenBullets: bullets,
    jdEvidence: [{ skill: 'Tableau', count: 10, totalJds: 40 }],
  })
  assert.equal(pr.jdCoverage.after.matchedCount, 0, `forged confirmed coverage gin gaya: ${JSON.stringify(pr.jdCoverage.after)}`)
})

// ---------- 8. Coverage imaandaari ----------
probe(8, 'default-allowed weave JD coverage/proven mein na ginna jaaye', () => {
  // 23 Dec 2026: generic label Data Visualization on Excel evidence;
  // Tableau on the same bullet is blocked, not default-allowed.
  const pr = buildProofReport({
    classifiedOriginals: [classifyBullet('Built weekly Excel reports and dashboards', { bulletId: 'b1' })],
    rewrittenBullets: [{ bulletId: 'b1', original: 'Built weekly Excel reports and dashboards', rewritten: 'Designed Excel data visualization around sales-review requirements, cutting time by 25%', addedKeywords: ['Data Visualization'], addedMetrics: ['25%'], metricStatus: 'suggested_unverified', metricBasis: 'The mechanism removes the recurring manual step behind this work, so this size is a modest, checkable estimate for the change described.' }],
    jdEvidence: [{ skill: 'Data Visualization', count: 10, totalJds: 40 }],
  })
  assert.equal(pr.jdCoverage.after.matchedCount, 0)
  assert.deepEqual(pr.jdCoverage.defaultAllowedWoven, ['Data Visualization'])
  assert.ok(pr.bulletQuality.after.every(s => s.breakdown.result === 0), JSON.stringify(pr.bulletQuality.after))
})
probe(8, 'classifyConfirmations confirmedKeywordSkills = sirf default-allowed sense set', () => {
  const c = classifyConfirmations({ bulletAudit: [{ bulletId: 'b1', original: 'Audited shipments', rewrittenText: 'Ensured HIPAA compliance', addedKeywords: ['HIPAA'], addedMetrics: [] }], jdKeywords: [{ keyword: 'HIPAA' }], canonicalResume: canon() })
  assert.ok(!c.confirmedKeywordSkills.includes('hipaa') && !c.defaultAllowedSkills.includes('hipaa'), JSON.stringify(c.defaultAllowedSkills))
})

console.log(`\nTOTAL pass=${pass} fail=${fail}`)
for (const f of fails) console.log('HOLE:', f)
