// Lane B (28 Dec 2026): summary coverage/garble, dynamic rule-based
// only. Five-resume verify shipped list-like deterministic rebuilds
// at 88-100% coverage: two spans/covers dump sentences, noun lists
// spliced into gerund clauses, a label leak ("Business A Fortune
// 500 client had ..."), generic spans nouns (Analysis/Provider),
// candidate-stated years dropped (8+/6/5+), must-cover names
// missing with no repair (Power BI/Python/Requirements Gathering/
// Recurring Reporting). Stub replay of the six shipped reports
// (five + Alekya verify14), zero paid: repaired summary must be
// coverage-complete natural prose — garble/years/top-facts clean,
// 40-75 words, no first person, no invented metric, at most one
// list sentence, composite employer never narrowed.
// Run: node tests/verify_laneB_summary_garble_natural_28dec.js
import fs from 'node:fs'
import { repairSummaryCoverage, measureSummaryCoverage,
  measureSummaryGarble, repairSummaryGarble, declaredYearsOf }
  from '../agents/resume/synthesis/summaryCritic27Dec.js'

let pass = 0, fail = 0
const ck = (name, cond, extra = '') => {
  if (cond) { pass++; console.log('PASS', name) }
  else { fail++; console.log('FAIL', name, extra) }
}
const words = (t) => t.split(/\s+/).filter(Boolean).length

// ---- unit: garble measure + precise repair ----
const garbleCases = [
  ['list-clause splice',
    'Core work spans SLA, DAX, JIRA, identifying manual handoffs, and supports workflow changes that shortened cycle time by 41%.',
    (t) => t.includes('Identifies manual handoffs and supports')
      && t.includes('Core work spans SLA, DAX, and JIRA.')],
  ['label leak',
    'Business A Fortune 500 client had no consolidated view of stock across 20+ centers.',
    (t) => t.startsWith('A Fortune 500 client had')],
  ['generic spans merge',
    'Designs Star Schema models for KPI tracking. Broader work spans Analysis, cutting data refresh time by 65%.',
    (t) => t.includes('KPI tracking, cutting data refresh')
      && !/spans Analysis/.test(t)],
  ['spans clause split',
    'Broader work spans Forecasting, cleaning and reconciliation checks reduced reporting errors by 35%.',
    (t) => t.includes('spans Forecasting. Cleaning and reconciliation')],
  ['role-colon fragment',
    'Healthcare Data Analyst: validated health insurance data with 95% accuracy.',
    (t) => t.startsWith('Healthcare Data Analyst who validated')],
  ['orphan noun gerund',
    'Record automating recurring reporting, reducing manual effort by 20%.',
    (t) => t.startsWith('Automates recurring reporting')],
  ['generic list item',
    'Experience also covers User Stories, Medicaid, Provider, SQL, and Prior Authorization.',
    (t) => !/\bProvider\b/.test(t) && t.includes('SQL')],
]
for (const [name, input, okFn] of garbleCases) {
  ck(`garble measured: ${name}`, !measureSummaryGarble(input).ok)
  const fixed = repairSummaryGarble(input)
  ck(`garble repaired: ${name}`, okFn(fixed.text), fixed.text)
}
ck('list dump measured (2 dump sentences)',
  measureSummaryGarble('Core work spans SQL, Python, Tableau, and Snowflake. Experience also covers EHR, CPT, HIPAA, PHI, and DRG.').issues
    .some((i) => i.type === 'list_dump'))
ck('one breadth list is prose, not dump',
  measureSummaryGarble('Data Analyst with 8+ years building SQL dashboards that cut reporting time by 30% for claims teams. Broader work spans Python, Tableau, Snowflake, and dbt.').ok)
ck('declared years copied token', declaredYearsOf('Analyst with 8+ years across healthcare.') === '8+'
  && declaredYearsOf('Analyst delivering dashboards.') === null)

// ---- synthetic: years + single-name insertion position ----
{
  const bullets = [
    { original: 'Built SQL and Python dashboards cutting reporting time by 30% for claims teams', rewritten: 'Build SQL and Python dashboards cutting reporting time by 30%' },
    { original: 'Power BI views track PMPM for 200K+ patient records using Python', rewritten: 'Power BI views track PMPM for 200K+ patient records' },
  ]
  const out = repairSummaryCoverage({
    summary: 'Data Analyst driving reporting adoption at Acme Health, delivering self-service BI with SQL, Power Query, Power BI and Tableau; boosts adoption by 60% and reduces build time for regional claims teams across service lines.',
    originalSummary: 'Data Analyst with 8+ years across healthcare. Turns requirements into dashboards using SQL, Python, Power BI, and Tableau. Raised adoption by 60%.',
    bullets, factBullets: bullets,
    skills: ['SQL', 'Python', 'Power BI', 'Tableau', 'Power Query'],
    targetRole: 'Data Analyst', voice: 'no-i' })
  ck('synthetic: years inserted, Python woven after SQL',
    out.summary.includes('with 8+ years of experience')
      && out.summary.includes('with SQL, Python, Power Query'), out.summary)
  ck('synthetic: no first person / no invented metric',
    !/\bI\b|\bmy\b|\bme\b/i.test(out.summary)
      && !/85%|99%/.test(out.summary), out.summary)
}
// Fresher: no candidate-stated years -> none invented.
{
  const bullets = [{ original: 'Built SQL dashboards for a college project cutting manual reporting by 20%', rewritten: 'Build SQL dashboards cutting manual reporting by 20%' }]
  const out = repairSummaryCoverage({
    summary: 'Data Analyst building SQL dashboards for reporting teams and automating manual checks that cut reporting time by 20% across weekly operational reviews and stakeholder updates for service lines.',
    originalSummary: 'Data Analyst building SQL dashboards and automating manual reporting checks.',
    bullets, factBullets: bullets, skills: ['SQL'],
    targetRole: 'Data Analyst', voice: 'no-i' })
  ck('fresher: years never invented', !/\d+\+?\s+years/.test(out.summary), out.summary)
}
// Composite employer: natural rebuild never narrows vendor/client.
{
  const bullets = [
    { original: 'Cut data-retrieval latency by 40% with React and TypeScript at Collabera / Bank of America', rewritten: 'Cut latency by 40% with React and TypeScript', company: 'Collabera / Bank of America' },
    { original: 'Built Angular and Kubernetes services with WCAG checks for banking users', rewritten: 'Build Angular and Kubernetes services with WCAG checks', company: 'Collabera / Bank of America' },
  ]
  const out = repairSummaryCoverage({
    summary: 'Senior Developer: cut latency by 40%. Core tools include React, TypeScript, Angular, and Kubernetes. Broader experience spans WCAG, Docker, and CI/CD. Additional tools include Node.js, MongoDB, and REST APIs.',
    originalSummary: 'Senior developer with 6+ years in banking, building web applications with React, TypeScript, and Node.js. Strong in accessibility (WCAG), REST API design, and microservices with Docker and Kubernetes.',
    bullets, factBullets: bullets,
    skills: ['React', 'TypeScript', 'Angular', 'Kubernetes', 'WCAG', 'Docker', 'CI/CD', 'Node.js', 'MongoDB', 'REST APIs'],
    targetRole: 'Senior Developer', voice: 'no-i',
    companies: ['Collabera / Bank of America'] })
  ck('composite employer never narrowed to client alone',
    !/\b(?:at|for|through) Bank of America\b/.test(out.summary)
      || out.summary.includes('Collabera / Bank of America'), out.summary)
  ck('composite case: garble-free prose', measureSummaryGarble(out.summary).ok, out.summary)
}

// ---- stub replay: five-resume verify + Alekya verify14 ----
const DIRS = [
  'sanjana', 'haswanth', 'sahil', 'darshan', 'deepanjan',
].map((n) => `/home/hatch/workspace/your_files/five-resume-verify-28dec/${n}`)
DIRS.push('/home/hatch/workspace/your_files/alekya-gptoss-verify14-28dec')
for (const dir of DIRS) {
  if (!fs.existsSync(`${dir}/report.json`)) {
    console.log('SKIP (no report)', dir); continue
  }
  const name = dir.split('/').pop()
  const r = JSON.parse(fs.readFileSync(`${dir}/report.json`, 'utf8'))
  const so = r.summaryOptimization || {}
  const all = r.allBulletRewrites || r.fullBulletRewrites || []
  const skills = Object.entries(r.categorizedSkills || {})
    .map(([category, items]) => ({ category, items }))
  const args = {
    summary: so.shippedSummary || '',
    originalSummary: so.originalSummary || so.currentSummary || '',
    bullets: all.map((b) => ({ rewritten: b.rewritten || b.text,
      original: b.original, company: b.itemName })),
    factBullets: all.map((b) => ({ original: b.original, company: b.itemName })),
    skills, targetRole: r.target_role || '', voice: 'no-i',
    companies: [...new Set(all.map((b) => b.itemName).filter(Boolean))],
  }
  const out = repairSummaryCoverage(args)
  const m = measureSummaryCoverage({ summary: out.summary,
    bullets: args.factBullets, skills, targetRole: args.targetRole,
    originalSummary: args.originalSummary })
  console.log(`  ${name} (${words(out.summary)}w, cov ${m.coveragePct}%):`, out.summary)
  ck(`${name}: coverage complete, no error remaining`,
    m.errorIssues.length === 0
      && out.remainingIssues.every((i) => i.severity !== 'error'),
    out.remainingIssues.map((i) => `${i.slot}:${i.detail}`).join(' | '))
  ck(`${name}: must-cover complete`, m.missingMustCoverSkills.length === 0,
    m.missingMustCoverSkills.join(','))
  ck(`${name}: garble-free, <=1 list sentence`,
    m.garble.ok && m.garble.listSentences <= 1,
    JSON.stringify(m.garble.issues))
  ck(`${name}: years stated when candidate stated them`,
    !m.yearsMissing, `declared ${m.declaredYears}`)
  ck(`${name}: 40-75 words, no first person`,
    words(out.summary) >= 40 && words(out.summary) <= 75
      && !/\bI\b|\bmy\b|\bme\b/i.test(out.summary))
  // No invented metric: every %/$ number traces to original
  // bullets or the candidate's own summary.
  const factText = `${args.factBullets.map((b) => b.original).join('\n')}\n${args.originalSummary}`
  const invented = (out.summary.match(/\$?\d[\d,.]*\s*(?:%|K|M)\b/g) || [])
    .filter((n) => !factText.replace(/,/g, '').includes(n.replace(/[\s,]/g, '')))
  ck(`${name}: no invented metric`, invented.length === 0, invented.join(','))
}

console.log(`laneB summary garble/natural: ${pass}/${pass + fail}`)
process.exit(fail ? 1 : 0)
