// Writer-retry + code enforcement tests — 26 Dec 2026 evening.
// Local, 0 paid. Run: node tests/verify_enforcement_26dec.js
import { enforceAll, stripMarkdown, judgeInventedEvents, buildCodeSummary, summaryNeedsRebuild }
  from '../agents/resume/validation/codeEnforcement.js'
import { buildRetryInstructions, estimateRetryCostPaise, runWriterRetryLoop, densityTopUpPlan }
  from '../agents/resume/validation/writerRetry.js'
import { runGateRepairLoopSync } from '../agents/resume/validation/gateRepairLoop.js'

let pass = 0, fail = 0
const check = (name, cond) => { if (cond) { pass++; console.log('PASS', name) }
  else { fail++; console.log('FAIL', name) } }

check('markdown strip', stripMarkdown('leveraging **SQL** and *Power BI*') === 'leveraging SQL and Power BI')

const meta = []
const roles = [0, 1].map((ri) => ({ title: 'Analyst', company: `Co${ri}`,
  dates: ri === 0 ? 'Jan 2023 - Present' : 'Jan 2020 - Dec 2022',
  bullets: Array.from({ length: 8 }, (_, bi) => {
    meta.push({ roleIndex: ri, bulletIndex: bi, metric: `${10 + ri * 8 + bi} reports per month`,
      original: 'Prepared reports for the team.' })
    return `Prepared ${10 + ri * 8 + bi} reports per month for the team.`
  }) }))
const capped = enforceAll({ name: 'T', headline: 'Analyst', summary: 'Analyst.',
  roles, projects: [], skillsLines: [{ category: 'Tools', names: ['SQL', 'Excel'] }],
  addedMetricMeta: meta, prepCards: meta.map((m) => ({ metric: m.metric })) })
check('cap total 6', capped.resume.addedCount === 6)
check('cap per role 4', Object.values(capped.resume.metricAllocation.perRole).every((n) => n <= 4))
check('excess reverted to original', capped.resume.roles.flatMap((r) => r.bullets)
  .filter((b) => b.startsWith('Prepared reports')).length === 10)
check('prep pruned to kept', capped.resume.prepCards.length === 6)

const events = judgeInventedEvents([
  { roleIndex: 0, bulletIndex: 0, metric: 'turnaround from 2 days to 1 day' },
  { roleIndex: 0, bulletIndex: 1, metric: '65% recall for diabetic cases' },
  { roleIndex: 0, bulletIndex: 2, metric: '18 KPIs' }])
check('invented-event judge flags 2/3', events.length === 2)

const summary = buildCodeSummary({ headline: 'Data Analyst | SQL',
  roles: [{ title: 'Data Analyst', company: 'HealthCo', dates: 'Jan 2022 - Present',
    bullets: ['Built dashboards for managers.', 'Cut duplicate records 24% in monthly claims extracts using SQL.'] }],
  skillsLines: [{ category: 'Tools', names: ['SQL', 'Excel'] }] },
  { claimableYears: 4, domainLabel: 'healthcare analytics' })
check('code summary lead result + years', /4 years/.test(summary) && /24%/.test(summary.split('.')[0] + summary.split('.')[1]))

const instr = buildRetryInstructions([{ check: '1 density', detail: '3/9' },
  { check: '64 summary-experience alignment', detail: 'x' }],
  { claimableYears: 4, addedMetricMeta: [], roles: [{ title: 'Analyst', company: 'Co',
    dates: 'Jan 2022 - Present', bullets: ['Prepared weekly reports for managers.',
    'Cleaned claims data before uploads.', 'Maintained dashboards for teams.',
    'Answered ad hoc questions from stakeholders.'] }] })
check('retry instructions specific only, no generic', instr.includes('SPECIFIC FIX ONLY')
  && instr.includes('density top-up EXACT') && !instr.includes('Tense:'))
const est = estimateRetryCostPaise(instr)
check('retry cost estimate sane paise', est.estPaise > 0 && est.estPaise < 10)

// Rule-ignoring writer output -> enforcement + stand-in retry -> gate.
const badResume = { name: 'Casey Reed', headline: 'Data Analyst | SQL | Tableau',
  summary: 'Data Analyst delivering weekly sales reports in Excel and maintaining Tableau dashboards; skilled at turning data into insights.',
  roles: [
    { title: 'Data Analyst', company: 'RetailCo', dates: 'Jan 2023 - Present', bullets: [
      'Build weekly sales reports in **Excel** for regional managers.',
      'Query transaction data in SQL to answer merchandising questions.',
      'Maintain Tableau dashboards for inventory levels.',
      'Clean product data before monthly uploads.',
      'Present stock-out findings in weekly meetings.'] },
    { title: 'Reporting Analyst', company: 'ShopMart', dates: 'Jun 2021 - Dec 2022', bullets: [
      'Prepared daily sales summaries for store leads.',
      'Validated promotion data against point-of-sale records.',
      'Documented report definitions for the analytics team.',
      'Supported ad-hoc requests from finance.'] }],
  projects: [], skillsLines: [{ category: 'Analytics', names: ['SQL', 'Excel', 'Tableau', 'Python'] }],
  education: [{ degree: 'BS, Statistics', school: 'State University', dates: 'Aug 2017 - May 2021' }],
  certifications: [], contact: {}, addedMetricMeta: [], addedCount: 0, addedCurrentCount: 0 }
let retryCalls = 0
const standInRetry = ({ resume }) => {
  retryCalls++
  const r = JSON.parse(JSON.stringify(resume))
  // stand-in writer adds size metrics within cap, weakest role first
  const sizes = ['for 40+ stores', 'across 12 product categories', 'for 6 regional teams',
    'covering 300+ SKUs', 'for 25 store leads', 'across 8 departments']
  let n = 0
  r.addedMetricMeta = r.addedMetricMeta || []
  for (const [ri, role] of r.roles.entries())
    for (const [bi, b] of role.bullets.entries()) {
      if (n >= 4 || /\d/.test(b)) continue
      if (ri === 0 && role.bullets.filter((x) => /\d/.test(x)).length >= 3) continue
      if (r.addedMetricMeta.some((m) => m.roleIndex === ri && m.bulletIndex === bi)) continue
      const metric = sizes[n].replace(/^for |^across |^covering /, '')
      role.bullets[bi] = b.replace(/\.$/, '') + ' ' + sizes[n] + '.'
      r.addedMetricMeta.push({ roleIndex: ri, bulletIndex: bi, metric, original: b })
      n++
    }
  return r
}
const loop = await runWriterRetryLoop(badResume, { writerRetryFn: standInRetry, maxWriterCalls: 2 })
if (!loop.pass) console.log(JSON.stringify(loop.history, null, 1), loop.resume.summary)
check('retry loop gate passes after stand-in fix', loop.pass)
check('retry calls bounded + counted', loop.writerCalls >= 1 && loop.writerCalls <= 2 && retryCalls === loop.writerCalls)
check('retry est cost counted', loop.estRetryCostPaise > 0)

const syncBlocked = runGateRepairLoopSync(badResume, { maxWriterCalls: 0 })
check('no writer fn -> blocked with reasons, no silent pass',
  syncBlocked.blocked && syncBlocked.blockReasons.length > 0)

// --- 26 Dec late fixes: summary floor, wall union, density top-up ---
const wordsOf = (x) => x.split(/\s+/).filter(Boolean).length
const short30 = 'Data analyst with 4 years of experience in healthcare reporting who built dashboards for managers using SQL and Tableau for weekly reviews across regional teams and clinics daily.'
check('30-word summary triggers rebuild (floor gap closed)',
  summaryNeedsRebuild(short30, { claimableYears: 4 }) !== null)
const rebuilt = enforceAll({ name: 'Test Person', headline: 'Data Analyst | SQL',
  summary: short30,
  roles: [{ title: 'Data Analyst', company: 'HealthCo', dates: 'Jan 2022 - Present',
    bullets: ['Built 18 dashboards for 40 managers using SQL.',
      'Cut duplicate records 24% in monthly claims extracts.',
      'Compare monthly claim volumes across 12 regions for finance reviews.',
      'Validated 300K claim records each cycle for reporting accuracy.'] }],
  projects: [], skillsLines: [{ category: 'Tools', names: ['SQL', 'Tableau'] }],
  addedMetricMeta: [] }, { claimableYears: 4, domainLabel: 'healthcare analytics' })
const rw = wordsOf(rebuilt.resume.summary)
check(`rebuilt summary 40-60 words unified (${rw})`, rw >= 40 && rw <= 60)
check('no "Also compare" tense slip', !/Also compare\b/.test(rebuilt.resume.summary))

const unioned = enforceAll({ name: 'T', headline: 'Analyst',
  summary: rebuilt.resume.summary,
  roles: [{ title: 'Analyst', company: 'Co', dates: 'Jan 2022 - Present',
    bullets: ['Built 18 dashboards for managers.'] }],
  projects: [], skillsLines: [{ category: 'Tools', names: ['SQL'] }],
  inputSkillsLines: [{ category: 'Tools', names: ['SQL', 'Excel', 'Tableau'] },
    { category: 'Domain', names: ['Claims'] }],
  addedMetricMeta: [] }, { claimableYears: 4 })
const wallNames = unioned.resume.skillsLines.flatMap((l) => l.names)
check('wall union restores dropped skills, no dup',
  ['SQL', 'Excel', 'Tableau', 'Claims'].every((x) => wallNames.includes(x))
  && wallNames.filter((x) => x === 'SQL').length === 1)

const planResume = { addedMetricMeta: [{ roleIndex: 0, bulletIndex: 0, metric: '18 dashboards', original: 'Built dashboards.' }],
  roles: [
    { company: 'NowCo', dates: 'Jan 2024 - Present', bullets: [
      'Built 18 dashboards for managers.', 'Wrote SQL queries for claims data.',
      'Presented findings to finance leads.', 'Maintained report definitions.'] },
    { company: 'OldCo', dates: 'Jan 2021 - Dec 2023', bullets: [
      'Prepared weekly summaries.', 'Validated promotion data.',
      'Documented definitions.', 'Supported ad-hoc requests.'] }] }
const plan = densityTopUpPlan(planResume)
check('density plan exact need within cap', plan.need > 0 && plan.need <= 5
  && plan.targets.length === plan.need)
check('density plan weakest role first', plan.targets[0].roleIndex === 1)
const topInstr = buildRetryInstructions(
  [{ check: '1 density', detail: 'low' }], { ...planResume, claimableYears: 5 })
check('top-up instructions list exact bullet keys',
  topInstr.includes('EXACTLY') && /\[\d_\d\]/.test(topInstr)
  && topInstr.includes('never a new event'))

const { runWriterRetryPass } = await import(
  '../agents/resume/synthesis/fullResumeRewrite.js')
const retryOut = await runWriterRetryPass({ resume: planResume,
  instructions: 'density top-up',
  llmGenerate: async () => ({ text: JSON.stringify({ bullets: {
    '1_0': 'Prepared weekly summaries for 25 store leads.' } }) }) })
check('retry-added metric registered in meta+prep',
  retryOut.addedMetricMeta.length === 2
  && retryOut.prepCards?.length === 1
  && retryOut.addedCount === 2)

console.log(`\n${pass}/${pass + fail} pass`)
process.exit(fail ? 1 : 0)
