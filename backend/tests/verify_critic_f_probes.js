/**
 * Critic v10/F exact-break probes (23 Dec 2026). Every variant the
 * critic slipped past a guard is asserted here: A/B wording,
 * tense forms + second clause, Hindi/placeholder allowlist,
 * summary YOE/result claims, unlike-merge primary family, AWS
 * wording, placeholder gaps. Stub data only, no LLM/DB/spend.
 * Run: node backend/tests/verify_critic_f_probes.js
 */
import assert from 'node:assert/strict'
import { detectResumeFaults } from '../agents/resume/faultDetector.js'
import { trimResumeForDensity } from '../services/resumeTrim.js'
import { injectCandidatePlaceholders } from '../services/resumePlaceholders.js'

let passed = 0; let failed = 0
function check(name, fn) {
  try { fn(); passed += 1; console.log(`  PASS ${name}`) } catch (e) {
    failed += 1; console.log(`  FAIL ${name}: ${e.message}`)
  }
}
const base = {
  headline: 'Data Analyst', summary: 'Data Analyst focused on supply chain.',
  skills: ['SQL', 'Python'],
  experiences: [{ role: 'Data Analyst', company: 'PwC', dates: 'Aug 2025 - Present',
    bullets: ['Forecast demand for 1,500+ SKUs in Python.'] }],
  projects: [], education: [],
}
const has = (out, t) => out.faults.some((f) => f.type === t)
const withBullet = (b, extra = {}) => detectResumeFaults({
  ...base, ...extra,
  experiences: [{ role: 'Data Analyst', company: 'Acme', dates: 'Jan 2021 - Present', bullets: [b] }],
}, {})

check('A/B variants all flag (AB/A-B/split/experiments/tested/analysis/methodology/A / B)', () => {
  for (const b of [
    'Ran AB tests on supplier lead times.', 'Ran A-B tests on lead times.',
    'Ran split tests on lead times.', 'Ran A/B experiments on lead times.',
    'A/B tested the new policy.', 'Did A/B analysis of lead times.',
    'Used A/B methodology for lead times.', 'Ran A / B tests on lead times.',
    'Ran A/B tests on lead times.', 'Ran a/b testing on lead times.',
  ]) assert.ok(has(withBullet(b), 'ab_test_without_controlled_method'), b)
  for (const sk of ['AB Testing', 'A-B Testing', 'Split Testing', 'A/B Testing', 'Experimentation (A/B)']) {
    const out = detectResumeFaults({ ...base, skills: [sk] }, {})
    assert.ok(has(out, 'ab_test_without_controlled_method'), sk)
  }
})

check('A/B scanned in summary and project bullets', () => {
  assert.ok(has(detectResumeFaults(
    { ...base, summary: 'Data Analyst running A/B testing for planners.' }, {}),
  'ab_test_without_controlled_method'))
  assert.ok(has(detectResumeFaults({ ...base, projects: [
    { title: 'P', bullets: ['Ran A/B tests on demand scenarios.'] }] }, {}),
  'ab_test_without_controlled_method'))
})

check('A/B negation does not suppress; skills randomized does not suppress bullet', () => {
  assert.ok(has(withBullet('Design A/B tests; assignment was not randomized.'),
    'ab_test_without_controlled_method'))
  assert.ok(has(withBullet('Ran A/B tests on lead times.',
    { skills: ['Randomized trials'] }), 'ab_test_without_controlled_method'))
  assert.ok(!has(withBullet('Ran randomized A/B tests with random assignment.'),
    'ab_test_without_controlled_method'))
})

check('tense: broad present forms + second clause flag; past + gerund clause pass', () => {
  const past = (b) => detectResumeFaults({ ...base, experiences: [
    { role: 'Data Analyst', company: 'Shure', dates: 'Jul 2024 - May 2025', bullets: [b] }] }, {})
  for (const b of [
    'Builds dashboards for operations.', 'Building dashboards for operations.',
    'Owns reporting for operations.', 'Deliver reports weekly.',
    'Delivers reports weekly.', 'Support planners weekly.',
    'Partner with operations weekly.', 'Work with planners weekly.',
    'Drive reporting improvements.', 'Leads weekly reviews.',
    'Automates weekly reporting.', 'Created dashboards and build reports.',
    'Wrote reports; build dashboards.',
  ]) assert.ok(has(past(b), 'tense_mismatch_past_role'), b)
  for (const b of [
    'Built dashboards for operations, tracing errors to source.',
    'Wrote reports and built dashboards for operations.',
    'Flagged bad extracts through validation, tracing issues to root cause.',
    'Wrote Python scripts and SQL on PostgreSQL to extract and validate enterprise data.',
  ]) assert.ok(!has(past(b), 'tense_mismatch_past_role'), b)
})

check('Hindi broader + placeholder allowlist; English placeholders pass', () => {
  for (const b of ['Own modeling [jankari bharen].', 'Own modeling [details daalo].',
    'Own modeling [ERP kaun sa hai].', 'Own modeling [ERP naam].']) {
    assert.ok(has(withBullet(b), 'hindi_word_in_output'), b)
  }
  for (const b of ['Own modeling from [ERP name] extracts.',
    'Accuracy improved by 22% [forecast accuracy (MAPE/WAPE): X% to Y% over period].',
    'Cut inventory by 18% [excess inventory: X to Y over period; about $X, only if disclosable].']) {
    assert.ok(!has(withBullet(b), 'hindi_word_in_output'), b)
  }
})

check('summary YOE variants detected (yrs/months/several years)', () => {
  const edu = [{ degree: 'MS', school: 'UIC', dates: 'Aug 2023 - May 2025' }]
  const roles = [{ role: 'Data Analyst', company: 'Shure', dates: 'Jul 2024 - May 2025',
    bullets: ['Wrote reports.'] }]
  for (const summary of [
    'Data Analyst with 3+ yrs in supply chain.',
    'Data Analyst with 36 months of experience in supply chain.',
    'Data Analyst with several years of experience in supply chain.',
    'Data Analyst with 3+ years of experience in supply chain.',
  ]) {
    const out = detectResumeFaults(
      { ...base, summary, experiences: roles, education: edu }, {})
    assert.ok(out.meta.yoeClaim, summary)
  }
})

check('summary models-improved without % flags; positioning passes', () => {
  assert.ok(has(detectResumeFaults(
    { ...base, summary: 'Forecasting models improved accuracy for planners.' }, {}),
  'summary_claim_check'))
  assert.ok(!has(detectResumeFaults(
    { ...base, summary: 'Data Analyst focused on supply chain and forecasting demand.' }, {}),
  'summary_claim_check'))
})

check('unlike-merge: tuning bullet with reporting/scheduled word never folds into automation', () => {
  for (const tune of [
    'Tune slow SQL reporting queries in Athena.',
    'Tune scheduled SQL queries in Athena warehouse.',
    'Tune slow SQL queries in Athena.',
  ]) {
    const { resume, merged } = trimResumeForDensity({ experiences: [{
      company: 'PwC', bullets: [
        'Automate weekly supply-chain reporting (Python, SQL, Airflow), freeing about 15 analyst hours a week.',
        tune,
        'Forecast demand for 1,500+ SKUs in Python with regression and ARIMA models.',
        'Own data modeling for a Snowflake star schema from 6+ source systems.',
        'Build Power BI dashboards for 15+ KPIs used by 40+ users weekly.',
        'Compare delivery before and after a policy change using t-tests in Python.',
        'Run UAT and root-cause analysis, tracing 30+ anomalies to source errors.',
      ] }], projects: [] }, { targetDomain: 'supply chain' })
    assert.equal(merged.length, 0, tune)
    assert.equal(resume.experiences[0].bullets.length, 7, tune)
  }
})

check('AWS wording: Redshift not over S3, PySpark scale reconnected, transaction restored', () => {
  const { resume } = trimResumeForDensity({ experiences: [{ company: 'PwC', bullets: [
    'Query 10M+ row tables in Athena and Redshift over data stored in S3. Tune slow SQL (CTEs, window functions). Process large tables with PySpark.',
  ] }], projects: [] }, {})
  const t = resume.experiences[0].bullets[0]
  assert.match(t, /Athena over data stored in S3 and in Redshift/)
  assert.match(t, /10M\+ row transaction tables/)
  assert.match(t, /same large transaction tables with PySpark/)
  assert.doesNotMatch(t, /Athena and Redshift over/)
})

check('placeholders v12: baselines prep-verify, X sirf ERP/role/dollar cap 4', () => {
  const { resume, placeholders, prepVerify } = injectCandidatePlaceholders({ experiences: [
    { company: 'PwC', role: 'Data Analyst', duration: 'Aug 2025 - Present', bullets: [
      'Forecast demand; accuracy improved by 22%, helping cut excess inventory by 18%.',
      'Own modeling from ERP extracts; tests cut discrepancies by 40%.',
      'Query tables in Athena. Tune slow SQL (CTEs, window functions).',
    ] },
    { company: 'Shure', role: 'Data Analyst', duration: 'Jul 2024 - May 2025', bullets: [
      'Combined SQL Server, MySQL, ERP exports and flat files; checks reduced reporting errors by 35%.',
    ] },
  ], projects: [] })
  const text = JSON.stringify(resume)
  for (const gone of [
    '[forecast accuracy (MAPE/WAPE): X% to Y% over period]',
    '[excess inventory: X to Y over period; about $X, only if disclosable]',
    '[discrepancies: X to Y (unit) per period]',
    '[runtime: X to Y (unit)]',
    '[ERP name] exports',
  ]) assert.ok(!text.includes(gone), gone)
  assert.ok(text.includes('[about $X]') && !/disclosable/.test(text))
  assert.ok(text.includes('ERP [name: X]'))
  assert.ok(placeholders.length <= 4, `${placeholders.length}`)
  const prepIds = prepVerify.map((x) => x.id)
  for (const id of ['accuracy_baseline', 'inventory_baseline',
    'discrepancy_count_period', 'sql_runtime', 'error_count_period']) {
    assert.ok(prepIds.includes(id), id)
  }
})

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
