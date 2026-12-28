// Lane C (28 Dec 2026): summary garble shipped in the six-resume
// GPT-OSS verify — Haswanth who-clause splice, Deepanjan unbalanced
// paren from a comma-split wall name, Darshan adjective+gerund
// run-on, Sanjana meta-subject gerund chain, Sahil 12-name
// enumeration, Alekya/Sahil top-fact holds (Microsoft Copilot /
// UAT invisible to the repair measure). Zero paid: replay of the
// saved six reports + synthetic hostile shapes only, no LLM.
// Run: node backend/tests/verify_laneC_summary_garble_six_28dec.js
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {
  measureSummaryCoverage, measureSummaryGarble, repairSummaryGarble,
  repairSummaryCoverage, resolveSummaryShip, summaryNumberAudit,
  provenSkillsOf,
} from '../agents/resume/synthesis/summaryCritic27Dec.js'
import {
  buildCodeSummary, resolveShippedSummaryCheck53,
} from '../agents/resume/validation/codeEnforcement.js'

let pass = 0, fail = 0
const ck = (name, fn) => {
  try { fn(); pass++; console.log('PASS', name) }
  catch (e) { fail++; console.log('FAIL', name, '-', e.message) }
}
const words = (t) => t.split(/\s+/).filter(Boolean).length

// ---- six-resume replay ----
const NAMES = ['alekya', 'sanjana', 'haswanth', 'sahil', 'darshan', 'deepanjan']
const replay = {}
for (const name of NAMES) {
  const dir = `/home/hatch/workspace/your_files/six-resume-verify-28dec/${name}`
  if (!fs.existsSync(`${dir}/report.json`)) {
    console.log('SKIP (no report)', name); continue
  }
  const d = JSON.parse(fs.readFileSync(`${dir}/report.json`, 'utf8')).report
  const so = d.summaryOptimization
  const bullets = d.allBulletRewrites.map((b) => ({
    bulletId: b.bulletId, company: b.itemName,
    original: b.original || '', rewritten: b.rewritten || b.text || '',
    addedMetrics: b.addedMetrics || [],
    suggestedBaseline: b.suggestedBaseline || '' }))
  const factBullets = bullets.map((b) => ({
    bulletId: b.bulletId, company: b.company, text: b.original }))
  const skills = Object.values(d.categorizedSkills || {}).flat()
  const args = { bullets, factBullets, skills,
    targetRole: d.target_role, domainWords: [],
    originalSummary: so.originalSummary, voice: 'no-i' }
  const ship = resolveSummaryShip({ summary: so.shippedSummary, ...args })
  replay[name] = { d, so, args, ship }
  console.log(`  ${name} (${words(ship.summary)}w, ${ship.decision}):`,
    ship.summary)
  ck(`${name}: shipped garble detected before repair`, () => {
    const before = measureSummaryCoverage(
      { summary: so.shippedSummary, ...args })
    assert.ok(before.errorIssues.length > 0,
      'shipped summary must not measure clean')
  })
  ck(`${name}: repaired summary garble/tense/words/voice clean`, () => {
    assert.equal(measureSummaryGarble(ship.summary).garbleCount, 0,
      JSON.stringify(measureSummaryGarble(ship.summary).issues))
    const m = measureSummaryCoverage({ summary: ship.summary, ...args })
    assert.ok(m.tense.ok, JSON.stringify(m.tense.issues))
    assert.ok(words(ship.summary) >= 40 && words(ship.summary) <= 75,
      `${words(ship.summary)} words`)
    assert.ok(!/\bI\b|\bmy\b|\bme\b/i.test(ship.summary))
    assert.ok(!m.yearsMissing, `years ${m.declaredYears} missing`)
    assert.deepEqual(m.missingMustCoverSkills, [],
      `must-cover missing ${m.missingMustCoverSkills}`)
    assert.equal(ship.remainingIssues
      .filter((i) => i.severity === 'error').length, 0,
      JSON.stringify(ship.remainingIssues))
  })
  ck(`${name}: no invented number in repaired summary`, () => {
    const audit = summaryNumberAudit({ summary: ship.summary,
      bullets, factBullets, originalSummary: so.originalSummary })
    assert.deepEqual(audit.bad, [])
  })
}
ck('alekya: Microsoft Copilot top fact covered', () =>
  assert.ok(replay.alekya.ship.summary.includes('Microsoft Copilot')))
ck('sahil: UAT top fact covered, enumeration split', () => {
  assert.ok(/\bUAT\b/.test(replay.sahil.ship.summary))
  assert.ok(!/Uses SQL, KPI, Prior Authorization, Acceptance Criteria, Medicare, Python, Power BI/.test(replay.sahil.ship.summary))
})
ck('haswanth: who-splice + imperative repaired', () => {
  assert.ok(!/who cleaned and reconciliation/.test(replay.haswanth.ship.summary))
  assert.ok(!/\. Gather requirements/.test(replay.haswanth.ship.summary))
})
ck('deepanjan: parens balanced, Power Query clean name', () => {
  const t = replay.deepanjan.ship.summary
  assert.equal((t.match(/\(/g) || []).length, (t.match(/\)/g) || []).length, t)
  assert.ok(t.includes('Power Query') && !t.includes('Power Query)'))
})
ck('darshan: adjective-gerund + run-on repaired', () => {
  assert.ok(!/significant optimizing/.test(replay.darshan.ship.summary))
  assert.ok(replay.darshan.ship.summary.split(/(?<=[.!?])\s+/).length >= 2)
})
ck('sanjana: meta subject gone', () =>
  assert.ok(!/the role produces|for the organization daily/
    .test(replay.sanjana.ship.summary)))

// ---- wall-name parsing (root cause) ----
ck('proven skills: paren wall names expand cleanly', () => {
  const proven = provenSkillsOf({
    skills: ['Power BI (DAX, Power Query)', 'Salesforce (UAT)',
      'Angular (7/10/12)', 'Advanced Excel (PivotTables, XLOOKUP, VBA)'],
    bullets: ['Built Power BI dashboards with DAX and Power Query',
      'Coordinated Salesforce UAT releases',
      'Built Angular apps and Advanced Excel PivotTables with XLOOKUP and VBA'] })
  for (const n of ['Power BI', 'DAX', 'Power Query', 'Salesforce',
    'UAT', 'Angular', 'Advanced Excel', 'PivotTables'])
    assert.ok(proven.includes(n), `${n} missing from ${proven}`)
  assert.ok(!proven.some((n) => /[()]/.test(n)), proven.join(','))
})

// ---- synthetic hostile shapes: measure + repair ----
const garbleCases = [
  ['unbalanced parens',
    'Data Analyst using SQL, Power BI (DAX), Power Query), and Tableau for reporting teams across regions.',
    (t) => !t.includes('Power Query)')],
  ['adjective gerund',
    'Consultant delivering ERP solutions and achieving significant optimizing demand forecasting for clients.',
    (t) => !/significant optimizing/.test(t)],
  ['who splice',
    'Data Analyst with 3+ years of experience who cleaned and reconciliation checks reduced reporting errors by 35%.',
    (t) => !/who cleaned and reconciliation/.test(t)
      && t.includes('35%')],
  ['meta subject',
    'Delivering reporting with rigorous quality, the role produces dashboards for the organization daily.',
    null],
  ['run-on gerund chain',
    'ERP Consultant with 5+ years delivering SAP solutions that enhance procurement and inventory planning, cutting manual reporting time by 60% through SQL analytics, and integrating cross-functional processes across global manufacturing and healthcare clients, maintaining 99% data accuracy ahead of milestones.',
    (t) => t.split(/(?<=[.!?])\s+/).length >= 2],
  ['subjectless imperative',
    'Gather requirements from stakeholders and build Power BI dashboards for inventory KPIs used by operations teams.',
    (t) => /^Gathers requirements/.test(t) && t.includes('builds Power BI')],
  ['enumeration dump',
    'Uses SQL, KPI, Prior Authorization, Acceptance Criteria, Medicare, Python, Power BI, Tableau, EDI X12, HL7 concepts, REST APIs, and JSON validation to support operational analysis.',
    (t) => t.includes('Also uses')],
  ['label colon',
    'Responsibilities: Mapped inventory data flows from SAP into Snowflake and built the reporting layer.',
    (t) => !/^Responsibilities:/.test(t)],
]
for (const [name, input, okFn] of garbleCases) {
  ck(`garble measured: ${name}`, () =>
    assert.ok(measureSummaryGarble(input).garbleCount > 0,
      JSON.stringify(measureSummaryGarble(input))))
  if (okFn) ck(`garble repaired: ${name}`, () => {
    const fixed = repairSummaryGarble(input)
    assert.ok(okFn(fixed.text), fixed.text)
  })
}
ck('clean prose is not garble (no false positive)', () => {
  const clean = 'Healthcare data analyst working on claims and clinical operations for a national payer. SQL and Python pipelines feed Power BI dashboards that replaced about 25 hours a month of manual reporting, and utilization views now guide monthly business reviews across regions.'
  assert.equal(measureSummaryGarble(clean).garbleCount, 0,
    JSON.stringify(measureSummaryGarble(clean).issues))
})

// ---- competition: garble/invented never beats clean prose ----
ck('invented metric summary loses to clean rebuild', () => {
  const bullets = [
    { original: 'Built SQL dashboards cutting reporting time by 30% for claims teams', rewritten: 'Build SQL dashboards cutting reporting time by 30%' },
    { original: 'Power BI views track PMPM for 200K+ patient records using Python', rewritten: 'Power BI views track PMPM for 200K+ patient records' }]
  const out = repairSummaryCoverage({
    summary: 'Data Analyst with 8+ years of experience who boosted reporting adoption by 97% using SQL, Python, Power BI, and Tableau for regional claims teams across service lines and stakeholder groups.',
    originalSummary: 'Data Analyst with 8+ years across healthcare. Turns requirements into dashboards using SQL, Python, Power BI, and Tableau. Raised adoption by 60%.',
    bullets, factBullets: bullets,
    skills: ['SQL', 'Python', 'Power BI', 'Tableau'],
    targetRole: 'Data Analyst', voice: 'no-i' })
  assert.ok(!out.summary.includes('97%'), out.summary)
})
ck('first-person summary ships no-I', () => {
  const bullets = [
    { original: 'Built SQL dashboards cutting reporting time by 30% for claims teams', rewritten: 'Build SQL dashboards cutting reporting time by 30%' }]
  const out = repairSummaryCoverage({
    summary: 'I am a Data Analyst with 8+ years of experience and I built SQL dashboards that cut my reporting time by 30% for claims teams across regional service lines and stakeholder groups.',
    originalSummary: 'Data Analyst with 8+ years across healthcare building SQL dashboards for claims teams.',
    bullets, factBullets: bullets, skills: ['SQL'],
    targetRole: 'Data Analyst', voice: 'no-i' })
  assert.ok(!/\bI\b|\bmy\b|\bme\b/i.test(out.summary), out.summary)
})

// ---- final stage: check53 repair candidate ----
ck('check53: top-fact repair candidate ships, not flagged writer', () => {
  const { so, args } = replay.alekya
  const r = resolveShippedSummaryCheck53({
    summary: so.shippedSummary, codeSummary: '',
    backingCorpus: args.bullets.map((b) => b.rewritten).join(' ')
      + ' ' + args.bullets.map((b) => b.original).join(' '),
    coverageContext: { bullets: args.bullets,
      factBullets: args.factBullets, skills: args.skills,
      targetRole: args.targetRole, domainWords: [],
      originalSummary: so.originalSummary, voice: 'no-i' } })
  assert.equal(r.source, 'writer_repaired', JSON.stringify(r))
  assert.ok(r.summary.includes('Microsoft Copilot'), r.summary)
  assert.equal(measureSummaryGarble(r.summary).garbleCount, 0)
})

// ---- code summary builder: one list sentence max ----
ck('code summary builder: prose, not list dump', () => {
  const { d, args } = replay.alekya
  const code = buildCodeSummary({
    headline: d.target_role,
    roles: [{ title: d.target_role, company: 'Collabera / Bank of America',
      bullets: args.bullets.map((b) => b.rewritten) }],
    projects: [],
    skillsLines: Object.entries(d.categorizedSkills || {})
      .map(([category, names]) => ({ category, names })),
    originalSummary: replay.alekya.so.originalSummary,
  }, { claimableYears: 6, domainLabel: 'banking and healthcare',
    originalSummary: replay.alekya.so.originalSummary,
    factBullets: args.factBullets })
  console.log('  code summary:', code)
  const g = measureSummaryGarble(code)
  assert.equal(g.garbleCount, 0, JSON.stringify(g.issues))
  assert.ok(g.listSentences <= 1, `${g.listSentences} list sentences`)
  assert.ok(words(code) >= 40 && words(code) <= 75, `${words(code)} words`)
})

console.log(`laneC summary garble six 28dec: ${pass}/${pass + fail}`)
process.exit(fail ? 1 : 0)
