// Summary top-facts + invented-number rules (28 Dec 2026, Sanjana
// hostile-stub hold). NO paid, NO push.
//
// SIMPLE DYNAMIC RULES (any candidate, no name lists):
// 1. Top facts come from the shipped bullets, but an employer/
//    header word is not a top fact: an all-caps token counts as a
//    stack acronym only outside employer context (not a company/
//    itemName token, not only inside a 2+ ALL-CAPS-word run like
//    "at OPTUM INDIA"). Standalone use (EHR/EMR, MERN) still counts.
// 2. The must-cover set must fit the summary word cap: name words
//    budgeted at maxWords-35, shorter facts can still enter.
// 3. Every summary number traces to an original bullet/summary
//    number or a declared (addedMetrics/suggestedBaseline) number
//    present in that bullet's shipped text; else strip/rebuild.
//    Years/calendar/code numbers (ICD-10) are not metric numbers.
// 4. Code checks + deterministic critic measure the exact final
//    shipped text (fullResumeRewrite final recompute) — a number
//    declared by a late guard is not a stale invented_number hold.
// 5. Summary coverage remainder = small fault, never unknown-held.
import assert from 'node:assert/strict'
import {
  measureSummaryCoverage, repairSummaryCoverage, summaryNumberAudit,
} from '../agents/resume/synthesis/summaryCritic27Dec.js'
import { classifyShipGateReason } from '../agents/resume/validation/guardHardening.js'
import { runDeterministicResumeCritic } from '../agents/resume/validation/rewriteCritic.js'

let pass = 0
const check = (name, fn) => { fn(); pass += 1; console.log(`ok - ${name}`) }

// Sanjana-shaped, synthetic: employer tails appended to shipped
// bullets, real skills proven, summary covers the real facts.
const bullets = [
  { bulletId: 'b1', itemName: 'COREWELL HEALTH GRAND RAPIDS HOSPITALS',
    original: 'Developed Power BI dashboards to track healthcare KPIs.',
    rewritten: 'Developed Power BI dashboards to track healthcare KPIs, reaching 60 business users at COREWELL HEALTH GRAND RAPIDS HOSPITALS.',
    addedMetrics: ['60'] },
  { bulletId: 'b2', itemName: 'COREWELL HEALTH GRAND RAPIDS HOSPITALS',
    original: 'Analyzed EHR/EMR and claims data for utilization trends.',
    rewritten: 'Analyzed EHR/EMR and claims data for utilization trends at COREWELL HEALTH GRAND RAPIDS HOSPITALS.',
    addedMetrics: [] },
  { bulletId: 'b3', itemName: 'OPTUM INDIA',
    original: 'Automated recurring Excel reports, reducing manual effort by 20%.',
    rewritten: 'Automated recurring Excel reports, reducing manual effort by 20% (about 50 reports earlier, about 40 now) at OPTUM INDIA.',
    addedMetrics: [], suggestedBaseline: 'about 50 reports earlier, about 40 now' },
  { bulletId: 'b4', itemName: 'OPTUM INDIA',
    original: 'Validated claims with SQL and Python, maintaining 95% data accuracy.',
    rewritten: 'Validated claims with SQL and Python, maintaining 95% data accuracy at OPTUM INDIA.',
    addedMetrics: [] },
  { bulletId: 'b5', itemName: 'OPTUM INDIA',
    original: 'Built Tableau views for quality measures and ICD-10 coding checks.',
    rewritten: 'Built Tableau views for quality measures and ICD-10 coding checks at OPTUM INDIA.',
    addedMetrics: [] },
]
const skills = ['Power BI', 'SQL', 'Python', 'Tableau', 'Excel']
const summary = 'Healthcare Data Analyst delivering analytics for medical claims and clinical operations. '
  + 'Automates recurring reporting, reducing manual effort by 20% while maintaining 95% data accuracy, '
  + 'and builds Power BI and Tableau dashboards for quality measures. '
  + 'Broader work spans EHR, SQL, Python, and Excel across claims validation and utilization reporting.'

check('employer fragments are not must-cover top facts', () => {
  const m = measureSummaryCoverage({ summary, bullets, skills,
    targetRole: 'Healthcare Data Analyst', originalSummary: summary })
  for (const tok of ['GRAND', 'RAPIDS', 'OPTUM', 'INDIA', 'COREWELL', 'HEALTH'])
    assert.ok(!m.mustCoverSkills.includes(tok), `${tok} in ${m.mustCoverSkills}`)
  assert.ok(!m.acronymFacts.includes('GRAND'))
  assert.deepEqual(m.missingMustCoverSkills, [])
  assert.ok(!m.issues.some((i) => i.type === 'summary_coverage_top_facts'))
})

check('standalone acronym still a top fact; caps-run-only is not', () => {
  const m = measureSummaryCoverage({
    summary: 'Full Stack Developer building web apps with React and Node.js for customer portals and internal tools across product teams daily.',
    bullets: [
      { original: 'Built MERN stack apps with React.', rewritten: 'Built MERN stack apps with React at ACME GLOBAL SYSTEMS.' },
      { original: 'Shipped MERN services on Node.js.', rewritten: 'Shipped MERN services on Node.js at ACME GLOBAL SYSTEMS.' },
      { original: 'Wrote tests for APIs.', rewritten: 'Wrote tests for APIs at ACME GLOBAL SYSTEMS.' },
    ],
    skills: ['React', 'Node.js'], targetRole: 'Full Stack Developer',
    originalSummary: '' })
  assert.ok(m.acronymFacts.includes('MERN'), JSON.stringify(m.acronymFacts))
  for (const tok of ['ACME', 'GLOBAL', 'SYSTEMS'])
    assert.ok(!m.acronymFacts.includes(tok), tok)
})

check('must-cover names fit the word-cap budget', () => {
  const many = Array.from({ length: 20 }, (_, i) =>
    `Very Long Skill Name Number ${i}`)
  const m = measureSummaryCoverage({
    summary, skills: many, targetRole: 'Healthcare Data Analyst',
    originalSummary: many.join(', '),
    bullets: many.map((s) => ({ original: `Used ${s} in production work.`,
      rewritten: `Used ${s} in production work.` })) })
  const nameWords = m.mustCoverSkills
    .reduce((n, s) => n + s.split(/\s+/).length, 0)
  assert.ok(nameWords <= 40, `nameWords=${nameWords}`)
  assert.ok(m.mustCoverSkills.length >= 5)
})

check('summary numbers: original and declared-shipped trace, invented does not', () => {
  const ok = summaryNumberAudit({
    summary: 'Reduced manual effort by 20% at 95% accuracy, reaching 60 business users, about 50 reports earlier and about 40 now, with ICD-10 checks over 6 years since 2021.',
    bullets, originalSummary: '' })
  assert.deepEqual(ok.bad, [], JSON.stringify(ok))
  const bad = summaryNumberAudit({
    summary: 'Reaching 75 business users across 12 hospitals.',
    bullets, originalSummary: '' })
  assert.deepEqual(bad.bad, ['75', '12'])
  // Declared but phantom (not in shipped text) earns no credit.
  const phantom = summaryNumberAudit({
    summary: 'Reaching 88 business users.',
    bullets: [{ original: 'Built dashboards.', rewritten: 'Built dashboards.',
      addedMetrics: ['88 business users'] }], originalSummary: '' })
  assert.deepEqual(phantom.bad, ['88'])
})

check('repair strips invented plain number, keeps declared/original', () => {
  const r = repairSummaryCoverage({
    summary: `${summary} Dashboards reach 75 business users across 12 hospitals.`,
    bullets, skills, targetRole: 'Healthcare Data Analyst',
    voice: 'no-i', originalSummary: summary })
  assert.ok(!/\b75\b|\b12 hospitals\b/.test(r.summary), r.summary)
  assert.ok(r.summary.includes('20%') && r.summary.includes('95%'))
  assert.ok(!r.remainingIssues.some((i) => i.type === 'summary_invented_number'),
    JSON.stringify(r.remainingIssues))
})

check('declared shipped number is not invented_number on final text', () => {
  const d = runDeterministicResumeCritic({ bullets, summary,
    originalSummary: summary, categorizedSkills: { Tools: skills },
    claimedSkills: skills })
  assert.ok(!d.issues.some((i) => i.type === 'invented_number'),
    JSON.stringify(d.issues))
})

check('ship-gate classes: coverage small, invented safety', () => {
  assert.equal(classifyShipGateReason('code_summary_coverage_top_facts'), 'small')
  assert.equal(classifyShipGateReason('deterministic_invented_number'), 'safety')
  assert.equal(classifyShipGateReason('summary_invented_number'), 'safety')
})

console.log(`verify_summary_topfacts_numbers_28dec: ${pass} PASS`)
