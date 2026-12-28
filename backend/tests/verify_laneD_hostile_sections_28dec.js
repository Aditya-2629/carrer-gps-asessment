// Lane D 28 Dec 2026: hostile stub v2 (live six-verify classes) +
// other-section enforcement (diagnosis/plan/prep/LinkedIn/delivery).
// NO paid, NO push. Run: node tests/verify_laneD_hostile_sections_28dec.js
import assert from 'node:assert'
import { createHostileStub, classifyCall, hostileBullet, FAULT_CLASSES }
  from './hostile_stub_28dec/hostileWriterStub.mjs'
import { garbleIn, cleanSectionText } from '../services/sectionGarbleGuard28Dec.js'
import { validateActionPlanOutput } from '../services/dynamicActionPlanAgent.js'
import { normalizePrepDocPayload, repairPrepDocGrounding } from '../services/prepDocGenerator.js'
import { applyPrepDefendGateToPrepDoc } from '../services/prepDefendGate27Dec.js'
import { judgeDiagnosis } from '../services/dynamicDiagnosis/diagnosisJudge.js'
import { repairDiagnosisDeterministic } from '../services/dynamicDiagnosis/dynamicDiagnosisDirect.js'
import { buildCauseDossier } from '../services/dynamicDiagnosis/causeDossier.js'
import { validateGeneratedCopy } from '../agents/linkedin/linkedinGuards.js'
import { checkLinkedInCopy, deterministicLinkedInRepair } from '../agents/linkedin/linkedinCritic27Dec.js'
import { stripSuggestedMetrics } from '../services/docxGate.js'

let pass = 0
const t = (name, fn) => { fn(); pass++; console.log(`ok ${pass} - ${name}`) }

// --- Stub v2 classes ---
t('stub fault classes include live six-verify set', () => {
  for (const c of ['invented_bullet_unknown_id', 'undeclared_weave', 'qualifier_drop',
    'invented_skill', 'weak_weave_machine_clause', 'summary_garble_unbalanced_paren',
    'summary_garble_verb_noun', 'summary_garble_gerund_stack', 'wall_loss']) {
    assert.ok(FAULT_CLASSES.includes(c), c)
  }
})
t('stub classifies diagnosis/plan/prep/linkedin writers hostile', () => {
  assert.equal(classifyCall('You are a senior hiring-market diagnostician', ''), 'diagnosis_writer')
  assert.equal(classifyCall('You are the Lead Career Strategist', ''), 'plan_writer')
  assert.equal(classifyCall('You are a Principal Technical Interviewer and Career Defense Strategist', ''), 'prep_writer')
  assert.equal(classifyCall('You are Liam — LinkedIn Profile Strategist', ''), 'linkedin_writer')
})
t('main writer injects unknown-id + duplicate-id + invented wall skill', () => {
  const stub = createHostileStub({})
  const out = JSON.parse(stub.respond({ messages: [
    { content: 'You are an elite executive resume writer. Rewrite every bullet' },
    { content: JSON.stringify({ targetRole: 'Data Analyst', bullets: [
      { bulletId: 'exp_001_b01', text: 'Cut reporting time by roughly 60% weekly' },
      { bulletId: 'exp_001_b02', text: 'Built SQL dashboards for Finance' }] }) },
  ] }).choices[0].message.content)
  assert.ok(out.bullets.some((b) => b.bulletId === 'exp_999_b99'))
  assert.equal(out.bullets.filter((b) => b.bulletId === 'exp_001_b01').length, 2)
  assert.ok(JSON.stringify(out.categorizedSkills).includes('ZorblaxDB'))
  assert.ok(/\(DAX\), Power Query\)/.test(out.rewrittenSummary))
})
t('bullet rotation covers undeclared weave / qualifier drop / invented skill', () => {
  const faults = Array.from({ length: 12 }, (_, i) =>
    hostileBullet('Cut reporting time by roughly 60% weekly', i, 'Snowflake'))
  const byFault = Object.fromEntries(faults.map((f) => [f.fault, f]))
  assert.ok(byFault.undeclared_weave.rewritten.includes('Snowflake'))
  assert.deepEqual(byFault.undeclared_weave.addedKeywords, [])
  assert.ok(!/roughly/.test(byFault.qualifier_drop.rewritten))
  assert.ok(byFault.invented_skill.rewritten.includes('ZorblaxDB'))
  assert.ok(/including Snowflake as part of this work/.test(byFault.weak_weave_machine_clause.rewritten))
})

// --- Garble guard ---
t('garble guard catches live shapes, spares legit text', () => {
  assert.ok(garbleIn('Power BI (DAX), Power Query), KPI').some((g) => g.kind === 'unbalanced_paren'))
  assert.ok(garbleIn('Cleaned and reconciliation checks daily').some((g) => g.kind === 'verb_noun_garble'))
  assert.ok(garbleIn('Achieving significant optimizing of reports').some((g) => g.kind === 'gerund_stack_garble'))
  assert.equal(garbleIn('Built SQL dashboards (weekly), cutting manual work by 20%.').length, 0)
  assert.equal(garbleIn('Designed and implemented reconciliation checks for payments.').length, 0)
  assert.equal(garbleIn('Improving significant reporting quality across teams.').length, 0)
  assert.equal(cleanSectionText('Power BI (DAX), Power Query), KPI dashboards').text,
    'Power BI (DAX), Power Query, KPI dashboards')
})

// --- Plan ---
const hostilePlan = () => {
  const stub = createHostileStub({})
  return JSON.parse(stub.respond({ messages: [
    { content: 'You are the Lead Career Strategist' },
    { content: 'Target Role: Data Analyst' }] }).choices[0].message.content)
}
t('plan validator faults invented skill/company/count/garble/periods/query', () => {
  const v = validateActionPlanOutput({ text: JSON.stringify(hostilePlan()) }, {
    targetRole: 'Data Analyst', answers: {}, verifiedSkills: ['SQL'],
    missingSkills: ['Power BI'], presentCompany: 'Acme',
    linkedinDataAvailable: false, expectedSearchQuery: 'Data Analyst Manager' })
  assert.equal(v.ok, false)
  const all = v.faults.map((f) => f.fault).join(' | ')
  for (const needle of ['ZorblaxDB', 'google', 'garble', 'outcome count', 'ground-truth']) assert.ok(all.includes(needle), needle)
})
t('plan validator passes a clean grounded plan', () => {
  const day = (d) => ({ day: d, title: `SQL proof day ${d}`, action: 'Prove SQL work',
    steps: [`Rewrite SQL dashboard bullet ${d} with the real result and date included today.`,
      `Check Data Analyst post ${d} for Power BI wording and note exact phrases used.`,
      `Say the SQL story ${d} out loud once and cut any line without real proof.`],
    deliverable: 'One proof line', metricTarget: 'One dated proof line written' })
  const plan = { recruiterVerdict: 'SQL proof is thin in dated bullets for Data Analyst roles.',
    hiringManagerSearchQuery: 'Data Analyst Manager', booleanSearchString: 'Data Analyst Manager',
    coldOutreachScript: 'Hi, I build SQL dashboards at Acme and would value a short chat.',
    priorityActions: [1, 2, 3].map((n) => ({ title: `SQL action ${n}`, category: 'Resume',
      whyItMatters: 'Recruiters scan fast.', whatToDo: 'Prove SQL with dated work.',
      steps: [`Priority SQL step ${n} with dated proof from Acme dashboards today.`] })),
    sevenDayQuickPlan: [1, 2, 3, 4, 5, 6, 7].map(day),
    milestonePathway: ['30 Days', '60 Days', '90 Days'].map((period, i) => ({
      period, goal: 'Prove SQL and Power BI in dated bullets for Data Analyst roles.',
      actions: [`Milestone ${i + 1} SQL action with dated proof and Power BI wording.`],
      deliverable: 'Proof lines', successSignal: 'Screens recorded' })) }
  const v = validateActionPlanOutput({ text: JSON.stringify(plan) }, {
    targetRole: 'Data Analyst', answers: { outreach: 2 }, verifiedSkills: ['SQL'],
    missingSkills: ['Power BI'], presentCompany: 'Acme',
    linkedinDataAvailable: true, expectedSearchQuery: 'Data Analyst Manager' })
  assert.deepEqual(v.faults, [])
})

// --- Prep ---
t('prep: invented defend item dropped, seed kept, invented numbers cleaned everywhere', () => {
  const stub = createHostileStub({})
  const raw = JSON.parse(stub.respond({ messages: [
    { content: 'You are a Principal Technical Interviewer and Career Defense Strategist' },
    { content: '{}' }] }).choices[0].message.content)
  const norm = normalizePrepDocPayload(raw, { candidateName: 'X', targetRole: 'Data Analyst',
    verifiedResources: [],
    addedInRewriteSeed: [{ item: 'Power BI', type: 'keyword', basis: 'seed basis', defence: 'seed defence' }] })
  assert.deepEqual(norm.addedInRewrite.map((i) => i.item), ['Power BI'])
  const { prepDoc, applied } = repairPrepDocGrounding(norm, {
    corpusText: 'Built SQL dashboards for weekly reporting using SQL and Power BI.',
    seedBullets: ['Built SQL dashboards for weekly reporting using SQL and Power BI daily'] })
  const shipped = JSON.stringify(prepDoc)
  assert.ok(!shipped.includes('ZorblaxDB'), shipped)
  assert.ok(!shipped.includes('47%'), shipped)
  assert.ok(applied.length > 0)
})
t('prep DEFEND gate drops extra invented metric entry, keeps keyword', () => {
  const { prepDoc } = applyPrepDefendGateToPrepDoc({ addedInRewrite: [
    { item: '47%', metric: '47%', type: 'metric', defence: 'say 47%' },
    { item: 'Power BI', metric: 'Power BI', type: 'keyword', defence: 'anchor it' }] }, [])
  assert.deepEqual(prepDoc.addedInRewrite.map((i) => i.item), ['Power BI'])
})

// --- Diagnosis ---
t('diagnosis judge flags garble + duplicate cause; repair cleans garble', () => {
  const dossier = buildCauseDossier({ answers: { targetRole: 'Data Analyst' },
    resumeJson: { skills: ['SQL'], experiences: [{ company: 'Acme', role: 'Data Analyst', bullets: ['Built SQL dashboards'] }] },
    targetRole: 'Data Analyst' })
  const stub = createHostileStub({})
  const diag = JSON.parse(stub.respond({ messages: [
    { content: 'You are a senior hiring-market diagnostician' },
    { content: 'evidence E1 E2 E3' }] }).choices[0].message.content)
  const judge = judgeDiagnosis({ diagnosis: diag, dossier, playbookReference: [] })
  assert.equal(judge.pass, false)
  const all = judge.flags.join(' | ')
  assert.ok(/Garble\/markdown/.test(all), all)
  assert.ok(/Alternative cause repeats/.test(all), all)
  const repaired = repairDiagnosisDeterministic(diag, dossier, [])
  assert.ok(!JSON.stringify(repaired.diagnosis).includes('**'))
  assert.ok(!/cleaned and reconciliation/i.test(JSON.stringify(repaired.diagnosis)))
})

// --- LinkedIn ---
t('linkedin guard removes plain at-Google employer claim, spares target wording', () => {
  const profile = { headline: 'Data Analyst', about: 'SQL dashboards',
    experience: [{ company: 'Acme', title: 'Data Analyst', description: 'SQL dashboards' }] }
  const ctx = { targetRole: 'Data Analyst', canonicalResume: { skills: ['SQL'],
    experiences: [{ company: 'Acme', role: 'Data Analyst', bullets: ['Built SQL dashboards'] }] } }
  const v = validateGeneratedCopy({ headlines: ['Data Analyst | SQL | Open to Work'],
    aboutText: 'I cut errors at Google using SQL dashboards for weekly reporting teams.' }, profile, ctx)
  assert.ok(!/Google/.test(v.aboutText), v.aboutText)
  const v2 = validateGeneratedCopy({ headlines: ['Data Analyst | SQL | Open to Work'],
    aboutText: 'I build SQL dashboards at Acme and I am targeting Data Analyst roles at Google.' }, profile, ctx)
  assert.ok(/Google/.test(v2.aboutText), v2.aboutText)
})
t('linkedin critic flags garble; deterministic repair cleans it', () => {
  const headlines = ['**Data Analyst** (DAX), Power Query), KPI | SQL | Open to Work']
  const about = 'Cleaned and reconciliation checks daily. Built SQL dashboards at Acme with weekly reporting for Finance teams and clear dated results.'
  const check = checkLinkedInCopy({ headlines, aboutText: about },
    { targetRole: 'Data Analyst', provenSkills: ['SQL'], companies: ['Acme'], metrics: [] })
  assert.ok(check.flags.some((f) => /garble/.test(f.type)), JSON.stringify(check.flags))
  const det = deterministicLinkedInRepair({ headlines, aboutText: about },
    { targetRole: 'Data Analyst', provenSkills: ['SQL'], companies: ['Acme'], metrics: [] })
  assert.ok(!JSON.stringify(det).includes('**'))
  assert.ok(!/cleaned and reconciliation/i.test(det.aboutText))
})

// --- Delivery (DOCX qualifier tear) ---
t('docx strip fails closed on qualifier tear, clean strip still works', () => {
  assert.equal(stripSuggestedMetrics(
    'Reduced reporting time by roughly 60% for weekly dashboards.', ['60%']), null)
  const clean = stripSuggestedMetrics(
    'Reduced reporting time by roughly 60% across weekly dashboards for Finance.', ['60%'])
  assert.ok(clean === null || !/roughly/.test(clean), String(clean))
})

console.log(`\nPASS ${pass}/${pass} laneD hostile sections`)
