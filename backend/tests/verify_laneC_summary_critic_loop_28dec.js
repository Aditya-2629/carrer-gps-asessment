// Lane C strict loop (28 Dec 2026 night): summary critic pakde to
// flag = done nahi. Exact faults -> specific reprompt LLM rewrite
// loop -> code validation every round -> deterministic fallback
// ONLY after loop failure. Zero paid: mock LLM only.
// Run: node backend/tests/verify_laneC_summary_critic_loop_28dec.js
import assert from 'node:assert/strict'
import {
  scoreSummaryVersion, runSummaryCriticFix, runSummaryBestOf2,
  summaryCriticFaults,
} from '../agents/resume/validation/qualityLanes.js'
import { runFullResumeRewritePass }
  from '../agents/resume/synthesis/fullResumeRewrite.js'

let pass = 0, fail = 0
const ck = async (name, fn) => {
  try { await fn(); pass++; console.log('PASS', name) }
  catch (e) { fail++; console.log('FAIL', name, '-', e.message) }
}

const resume = {
  headline: 'Data Analyst',
  summaryVoice: 'no-i',
  originalSummary: 'Data Analyst with 8+ years across healthcare services, higher education, and financial operations using SQL, Python, Power BI, Power Query, PivotTables, and Tableau.',
  domainKeywords: ['healthcare'],
  roles: [{ title: 'Data Analyst', company: 'HealthCo',
    dates: 'Jan 2018 - Present', bullets: [
      'Raised enterprise reporting adoption by 60% by turning stakeholder requirements into SQL and Python dashboards.',
      'Cut data refresh time by 65% by automating Power BI validation with DAX and Power Query.',
      'Built Tableau and Advanced Excel PivotTables tracking KPI trends for operations leaders.',
      'Modelled dimensional Star Schema warehouses in BigQuery and Snowflake with HIPAA-compliant data governance.',
    ] }],
  projects: [],
  skillsLines: [{ category: 'Tools', names: [
    'SQL', 'Python', 'Power BI (DAX, Power Query)', 'Tableau',
    'Advanced Excel (PivotTables, XLOOKUP, VBA)', 'KPI',
    'Star Schema', 'BigQuery', 'Snowflake', 'HIPAA',
    'Data Governance', 'R'] }],
  originalBullets: [
    'Raised enterprise reporting adoption by 60% by turning stakeholder requirements into SQL and Python dashboards.',
    'Cut data refresh time by 65% by automating Power BI validation with DAX and Power Query.',
    'Built Tableau and Advanced Excel PivotTables tracking KPI trends for operations leaders.',
    'Modelled dimensional Star Schema warehouses in BigQuery and Snowflake with HIPAA-compliant data governance.',
  ],
  addedMetricMeta: [],
}
const garble = 'Data Analyst with 8+ years across healthcare services, higher education, and financial operations. Turns stakeholder requirements into dashboards and self-service reports using SQL, Python, R, Power BI (DAX), Power Query), KPI, Tableau, and Advanced Excel. Also works with dimensional modeling (Star Schema), cloud warehouses (BigQuery, Snowflake), HIPAA-compliant data governance, and reporting automation. Raised enterprise reporting adoption by 60% in the current role.'
const stillBad = 'I am a Data Analyst with 8+ years who boosted reporting adoption by 97% using SQL, Python, Power BI (DAX), Power Query), KPI, Tableau, and Advanced Excel for healthcare teams across regions and stakeholder groups every month.'
const clean = 'Data Analyst with 8+ years across healthcare services, higher education, and financial operations, raising enterprise reporting adoption by 60%. Turns stakeholder requirements into dashboards and self-service reports using SQL, Python, PivotTables, R, and Power BI (DAX). Also uses Power Query, KPI, Tableau, and Advanced Excel. Also works with dimensional modeling (Star Schema), cloud warehouses (BigQuery, Snowflake), HIPAA-compliant data governance, and reporting automation, cutting data refresh time by 65%.'

await ck('setup: garble invalid, clean valid under same validator', () => {
  const bad = scoreSummaryVersion(garble, resume, { claimableYears: 8 })
  const good = scoreSummaryVersion(clean, resume, { claimableYears: 8 })
  assert.equal(bad.valid, false, JSON.stringify(bad.issues))
  assert.equal(good.valid, true, JSON.stringify(good.issues))
  const faults = summaryCriticFaults(resume, bad, { years: 8 }).join('\n')
  assert.match(faults, /unbalanced parentheses|garble/i)
  assert.match(faults, /PivotTables/)
})

await ck('loop: exact faults reprompt, invalid rewrite rounds again, clean ships', async () => {
  const prompts = []
  let round = 0
  const llmGenerate = async ({ purpose, messages }) => {
    assert.equal(purpose, 'summary_critic_rewrite')
    prompts.push(messages.map((m) => m.content).join('\n'))
    round++
    return { text: JSON.stringify({ summary: round === 1 ? stillBad : clean }) }
  }
  const version = { key: 'versionA',
    ...scoreSummaryVersion(garble, resume, { claimableYears: 8 }) }
  const out = await runSummaryCriticFix(resume, [version],
    { llmGenerate, years: 8 })
  assert.equal(out.criticFix.method, 'summary-critic-rewrite-loop')
  assert.equal(out.criticFix.accepted, true)
  assert.equal(out.criticFix.criticCalls, 2)
  assert.equal(out.criticFix.loop.rounds.length, 2)
  assert.equal(out.criticFix.loop.rounds[0].accepted, false)
  assert.equal(out.criticFix.loop.rounds[1].accepted, true)
  assert.equal(out.criticFix.deterministicFallback.attempted, false)
  assert.match(prompts[0], /PivotTables/)
  assert.match(prompts[0], /unbalanced parentheses|garble/i)
  assert.match(prompts[1], /97%|invented-number/)
  assert.match(prompts[1], /first-person/)
  assert.equal(out.versions[0].summary, clean)
  assert.equal(out.versions[0].valid, true)
  console.log('  loop evidence:', JSON.stringify(out.criticFix.loop.rounds
    .map((r) => ({ round: r.round, accepted: r.accepted,
      issuesBefore: r.issuesBefore, issuesAfter: r.issuesAfter }))))
})

await ck('loop failure: deterministic fallback only after 3 validated rounds', async () => {
  let calls = 0
  const llmGenerate = async () => {
    calls++
    return { text: JSON.stringify({ unsure: true }) }
  }
  const version = { key: 'versionA',
    ...scoreSummaryVersion(garble, resume, { claimableYears: 8 }) }
  const out = await runSummaryCriticFix(resume, [version],
    { llmGenerate, years: 8 })
  assert.equal(calls, 3)
  assert.equal(out.criticFix.loop.accepted, false)
  assert.equal(out.criticFix.loop.rounds.length, 3)
  assert.equal(out.criticFix.deterministicFallback.attempted, true)
  assert.ok(!out.versions[0].summary.includes('Power Query)'),
    out.versions[0].summary)
  console.log('  fallback evidence:', out.criticFix.method,
    JSON.stringify(out.criticFix.deterministicFallback))
})

await ck('valid version: zero loop calls, zero deterministic fallback', async () => {
  let calls = 0
  const version = { key: 'versionA',
    ...scoreSummaryVersion(clean, resume, { claimableYears: 8 }) }
  const out = await runSummaryCriticFix(resume, [version], {
    llmGenerate: async () => { calls++; return { text: '{}' } },
    years: 8 })
  assert.equal(calls, 0)
  assert.equal(out.criticFix.attempted, false)
  assert.equal(out.criticFix.deterministicFallback.attempted, false)
})

await ck('best-of-2: raw garble loops before any deterministic repair', async () => {
  const purposes = []
  let loopRound = 0
  const llmGenerate = async ({ purpose }) => {
    purposes.push(purpose)
    if (purpose === 'summary_best_of_2')
      return { text: JSON.stringify({ versionA: garble, versionB: garble }) }
    if (purpose === 'summary_critic_rewrite') {
      loopRound++
      return { text: JSON.stringify({
        summary: loopRound === 1 ? stillBad : clean }) }
    }
    return { text: JSON.stringify({ unsure: true }) }
  }
  const out = await runSummaryBestOf2(resume, { llmGenerate })
  assert.deepEqual(purposes,
    ['summary_best_of_2', 'summary_critic_rewrite', 'summary_critic_rewrite'])
  assert.equal(out.criticFix.accepted, true)
  assert.equal(out.criticFix.deterministicFallback.attempted, false)
  assert.ok(out.versions.some((v) => v.valid && v.summary === clean))
})

await ck('full rewrite shipped summary: loop-clean, evidence in quality gate', async () => {
  const canonical = {
    candidate: { name: 'Test Candidate', targetRole: 'Data Analyst' },
    headline: 'Data Analyst',
    summary: resume.originalSummary,
    skills: resume.skillsLines[0].names,
    experiences: [{ company: 'HealthCo', role: 'Data Analyst',
      dates: 'Jan 2018 - Present',
      bullets: resume.originalBullets }],
  }
  const writerBullets = [
    'Raises enterprise reporting adoption by 60% by turning stakeholder requirements into SQL and Python dashboards.',
    'Cuts data refresh time by 65% by automating Power BI validation with DAX and Power Query.',
    'Builds Tableau and Advanced Excel PivotTables tracking KPI trends for operations leaders.',
    'Models dimensional Star Schema warehouses in BigQuery and Snowflake with HIPAA-compliant data governance.',
  ]
  const purposes = []
  let loopRound = 0
  const llmGenerate = async ({ purpose, messages }) => {
    purposes.push(purpose)
    const system = messages?.[0]?.content || ''
    if (purpose === 'summary_best_of_2')
      return { text: JSON.stringify({ versionA: garble, versionB: garble }),
        model: 'mock' }
    if (purpose === 'summary_critic_rewrite') {
      loopRound++
      return { text: JSON.stringify({
        summary: loopRound === 1 ? stillBad : clean }), model: 'mock' }
    }
    if (purpose === 'critic_tense_fallback')
      return { text: JSON.stringify({ unsure: true }), model: 'mock' }
    if (purpose === 'reader_critic')
      return { text: JSON.stringify({ score: 7.5, summaryPick: 'versionA',
        summaryPickReason: 'clear', deductions: [], weakBullets: [] }),
        model: 'mock' }
    if (purpose === 'resume_qa_critic')
      return { text: JSON.stringify({ verdict: 'pass', issues: [] }),
        model: 'mock' }
    if (system.includes('fixing specific problems'))
      return { text: JSON.stringify({ bullets: [] }), model: 'mock' }
    if (system.includes('Rewrite each bullet below'))
      return { text: JSON.stringify({ bullets: [] }), model: 'mock' }
    if (system.includes('categorizedSkills'))
      return { text: JSON.stringify({
        categorizedSkills: { Tools: resume.skillsLines[0].names },
        categorizedSkillsCount: resume.skillsLines[0].names.length }),
        model: 'mock' }
    return { text: JSON.stringify({
      rewrittenSummary: garble,
      categorizedSkills: { Tools: resume.skillsLines[0].names },
      humanRecruiterDiagnosis: [],
      bullets: writerBullets.map((rewritten, i) => ({
        bulletId: `experience_0_b${i}`, rewritten, isNewAdded: false,
        addedMetrics: [], addedKeywords: [], focusNote: 'rewritten' })),
    }), model: 'mock' }
  }
  const r = await runFullResumeRewritePass({
    canonicalResume: canonical, targetRole: 'Data Analyst',
    detectedDomain: 'healthcare', verifiedYoe: '8 years',
    missingRelevantSkills: [], llmGenerate })
  console.log('  purposes:', purposes.join(','))
  console.log('  shipped summary:', r.shippedSummary)
  assert.equal(r.shippedSummary, clean)
  assert.ok(!r.shippedSummary.includes('Power Query)'))
  const laneSummary = r.qualityGate?.qualityLanes?.summary
  console.log('  lane loop evidence:', JSON.stringify(
    laneSummary?.criticFix?.loop?.rounds?.map((x) => ({
      round: x.round, accepted: x.accepted,
      issuesAfter: x.issuesAfter }))))
  assert.equal(laneSummary?.criticFix?.accepted, true)
  assert.equal(laneSummary?.criticFix?.deterministicFallback?.attempted, false)
  assert.equal(purposes.filter((p) => p === 'summary_critic_rewrite').length, 2)
})

console.log(`laneC summary critic loop 28dec: ${pass}/${pass + fail}`)
process.exit(fail ? 1 : 0)
