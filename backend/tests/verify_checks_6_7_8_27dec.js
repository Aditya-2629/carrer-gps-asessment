// Points 6,7,8 tod-phod (27 Dec 2026 IST, Aditya approve) — zero-paid
// mock, paid API 0. Har point: quality girne wali condition tod-phod,
// achha case pass, rollback flag, token badhotri naap.
import assert from 'assert'
import { checkPlanAlreadyTried, finalizeOverviewPlan, decidePlanRollback,
  resolveFirstActionClash, alreadyTriedHit, triedConceptsOf }
  from '../services/overviewRepeatGate27Dec.js'
import { generateDynamicActionPlan } from '../services/dynamicActionPlanAgent.js'
import { measureSummaryCoverage, buildSummaryOverviewInstruction }
  from '../agents/resume/synthesis/summaryCritic27Dec.js'
import { checkRewrite } from '../agents/resume/validation/rewriteGuards.js'
import { measureSkillsWall, skillsWallCriticPacket, vetoWallCutIssues,
  applySkillsWallFix } from '../agents/resume/synthesis/skillsWallCritic27Dec.js'
import { buildCriticMessages, buildFixRetryMessages, runRewriteCritic }
  from '../agents/resume/validation/rewriteCritic.js'

let pass = 0, total = 0
const t = (name, fn) => { total++; try { fn(); pass++; console.log('PASS', name) } catch (e) { console.log('FAIL', name, e.message) } }
const ta = async (name, fn) => { total++; try { await fn(); pass++; console.log('PASS', name) } catch (e) { console.log('FAIL', name, e.message) } }
const ctx = { missingSkills: ['Snowflake'], targetRole: 'Data Analyst', presentCompany: 'UnitedHealth' }

// ---------- Point 6: alreadyTried repeat repair ----------
const triedAll = ['Rewrote resume for ATS', 'Optimized LinkedIn profile',
  'Increased application volume', 'Reached out to recruiters/vendors',
  'Practiced mock technical/HR interviews', 'Course or certificate']
const repeatSteps = [
  'Rewrite your resume for ATS with more keywords this week.',
  'Optimize your LinkedIn profile headline and about section.',
  'Apply to many more jobs daily to increase application volume.',
  'Message recruiters and hiring managers on LinkedIn today.',
  'Practice mock interviews with a friend this weekend.',
  'Take a course and get a certificate in Snowflake.',
]
t('P6 chhah concept repeat pakde jate hain', () => {
  const tried = triedConceptsOf(triedAll)
  assert.strictEqual(tried.concepts.length, 6)
  repeatSteps.forEach((s, i) => assert(alreadyTriedHit(s, tried), `step ${i}`))
})
t('P6 next-level framing repeat nahi hai (false positive 0)', () => {
  const tried = triedConceptsOf(triedAll)
  const ok = [
    'You already changed your resume once, so measure calls per twenty applications before touching it again.',
    'Compare the results of your LinkedIn edit and change only one variable.',
    'Prove Snowflake from your UnitedHealth work with one dated proof line.',
  ]
  ok.forEach((s) => assert.strictEqual(alreadyTriedHit(s, tried), null, s))
})
t('P6 Nothing structured yet par koi rok nahi', () => {
  const plan = { priorityActions: [{ title: 'Rewrite resume for ATS', steps: repeatSteps.slice(0, 2) }],
    sevenDayQuickPlan: [], milestonePathway: [] }
  const out = finalizeOverviewPlan(plan, { ...ctx, alreadyTried: ['Nothing structured yet'] })
  assert.strictEqual(out.overview_repeat_check.alreadyTried.repeatsAfter, 0)
  assert.strictEqual(out.priorityActions[0].steps[0], repeatSteps[0])
})
t('P6 Other free-text repeat pakda jata hai', () => {
  const tried = triedConceptsOf(['Other: paid a consultancy for job placement help'])
  assert.strictEqual(alreadyTriedHit('Pay a consultancy for placement help again this month.', tried), 'other')
})
let p6Before = 0, p6After = 0
t('P6 finalize: repeat step next-level se badle, count wahi, pass', () => {
  const plan = {
    priorityActions: [{ title: 'Rewrite your resume for ATS', whatToDo: repeatSteps[0], steps: repeatSteps.slice(0, 3) }],
    sevenDayQuickPlan: [{ title: 'Day 1', steps: repeatSteps.slice(3, 5) }],
    milestonePathway: [{ goal: 'Grow', actions: [repeatSteps[5], 'Prove SQL from UnitedHealth claims work with a dated number.'] }],
  }
  p6Before = checkPlanAlreadyTried(plan, triedAll).flags.length
  const out = finalizeOverviewPlan(plan, { ...ctx, alreadyTried: triedAll })
  p6After = out.overview_repeat_check.alreadyTried.repeatsAfter
  assert(p6Before >= 7, `before ${p6Before}`)
  assert.strictEqual(p6After, 0)
  assert.strictEqual(out.overview_repeat_check.pass, true)
  assert.strictEqual(out.priorityActions[0].steps.length, 3)
  assert(!/rewrite your resume/i.test(out.priorityActions[0].title))
})
t('P6 rollback faisla: quality gire to rollback, sudhre to nahi', () => {
  assert.strictEqual(decidePlanRollback(
    { alreadyTriedRepeats: 3, repeatFlags: 0, stepCount: 10, cardCount: 5 },
    { alreadyTriedRepeats: 4, repeatFlags: 0, stepCount: 10, cardCount: 5 }).rollback, true)
  assert.strictEqual(decidePlanRollback(
    { alreadyTriedRepeats: 3, repeatFlags: 0, stepCount: 10, cardCount: 5 },
    { alreadyTriedRepeats: 0, repeatFlags: 0, stepCount: 10, cardCount: 5 }).rollback, false)
  assert.strictEqual(decidePlanRollback(
    { alreadyTriedRepeats: 3, repeatFlags: 0, stepCount: 10, cardCount: 5 },
    { alreadyTriedRepeats: 0, repeatFlags: 0, stepCount: 9, cardCount: 5 }).rollback, true)
})
t('P6 firstAction alreadyTried + Day-1 takraav dono repair', () => {
  const r = resolveFirstActionClash({
    firstAction: { title: 'Rewrite your resume for ATS keywords', why: 'cause' },
    sevenDayQuickPlan: [{ title: 'Day 1', steps: ['Rewrite your resume for ATS keywords today now please.', 'Prove SQL proof line.'] }],
    alreadyTried: ['Rewrote resume for ATS'], ctx })
  assert.strictEqual(r.firstAction.reframedNextLevel, true)
  assert(!/rewrite your resume/i.test(r.firstAction.title))
  assert.notStrictEqual(r.sevenDayQuickPlan[0].steps[0], 'Rewrite your resume for ATS keywords today now please.')
  assert.strictEqual(r.sevenDayQuickPlan[0].steps[1], 'Prove SQL proof line.')
})
await ta('P6 mock LLM plan: repeat repair, call count bounded, paid 0', async () => {
  let calls = 0
  const mockPlan = {
    recruiterVerdict: 'x', priorityActions: [{ title: 'Rewrite resume for ATS', category: 'Resume',
      whyItMatters: 'w', whatToDo: repeatSteps[0], steps: repeatSteps.slice(0, 3) }],
    sevenDayQuickPlan: Array.from({ length: 7 }, (_, i) => ({ day: i + 1, title: `Day ${i + 1}`,
      action: 'a', steps: [repeatSteps[i % 6], `Prove SQL step ${i} from UnitedHealth.`, `Note reply count ${i}.`],
      deliverable: 'd', metricTarget: 'm' })),
    milestonePathway: Array.from({ length: 3 }, (_, i) => ({ period: `${(i + 1) * 30} Days`,
      goal: 'g', actions: [repeatSteps[i], `Track calls ${i}.`, `Review proof ${i}.`], successSignal: 's' })),
  }
  const out = await generateDynamicActionPlan({
    targetRole: 'Data Analyst', answers: { alreadyTried: triedAll, applicationsLast30Days: 30 },
    verifiedSkills: ['SQL'], missingSkills: ['Snowflake'], presentCompany: 'UnitedHealth',
    options: { generateFn: async () => { calls++; return { text: JSON.stringify(mockPlan) } } },
  })
  assert.strictEqual(calls, 1)
  assert.strictEqual(out.overview_repeat_check.alreadyTried.repeatsAfter, 0,
    JSON.stringify(out.overview_repeat_check.alreadyTried.flags))
  assert(out.overview_repeat_check.alreadyTried.repairedSteps >= 5)
})

// ---------- Point 7: summary coverage error-severity ----------
const bullets = [
  { bulletId: 'b1', original: 'Built SQL and Python dashboards cutting reporting time by 30% for claims teams', rewritten: 'SQL and Python dashboards cut reporting time by 30% for claims teams' },
  { bulletId: 'b2', original: 'Power BI views track PMPM for 200K+ patient records', rewritten: 'Power BI views track PMPM across 200K+ patient records' },
]
const skills = ['SQL', 'Python', 'Power BI', 'Snowflake']
const base = { bullets, skills, targetRole: 'Healthcare Data Analyst' }
const good = 'Healthcare data analyst working on claims and clinical operations for a national payer. SQL and Python pipelines feed Power BI dashboards that replaced about 25 hours a month of manual reporting, and utilization views now guide monthly business reviews across regions.'
t('P7 achhi summary error 0, coverage 100%', () => {
  const g = measureSummaryCoverage({ summary: good, ...base })
  assert.strictEqual(g.coveragePct, 100); assert.strictEqual(g.errorIssues.length, 0)
})
const weakCases = {
  noMetric: good.replace('about 25 hours a month', 'a large amount of time'),
  toolList: 'Skilled in SQL, Python, Power BI and Tableau with experience across healthcare claims, clinical operations and payer reporting programs, building dashboards and pipelines that replaced about 25 hours a month of manual reporting work for regional teams.',
  noSkill: 'Healthcare data analyst working on claims and clinical operations for a national payer, building reporting that replaced about 25 hours a month of manual work and guiding monthly business reviews with utilization and quality views across regional programs and teams.',
  noRole: 'Reporting specialist building dashboards for regional programs and monthly reviews. SQL and Python pipelines feed Power BI views that replaced about 25 hours a month of manual reporting, and utilization tracking now guides business decisions across teams and service lines every month.',
  short: 'Healthcare data analyst. SQL and Python dashboards cut reporting by 30%.',
}
let p7Weak = 0, p7Error = 0
for (const [name, summary] of Object.entries(weakCases)) {
  t(`P7 kamzor summary (${name}) error-severity, ship nahi`, () => {
    p7Weak++
    const m = measureSummaryCoverage({ summary, ...base })
    assert(m.errorIssues.length >= 1, JSON.stringify(m.issues))
    p7Error++
  })
}
t('P7 checkRewrite mein coverage error hai, review nahi', () => {
  const r = checkRewrite({ bullets, summary: weakCases.noMetric,
    originalSummary: '', brief: { targetRole: 'Healthcare Data Analyst' },
    existingSkills: skills, targetRole: 'Healthcare Data Analyst' })
  assert(r.errors.some((i) => i.type.startsWith('summary_coverage')),
    JSON.stringify(r.errors.map((i) => i.type)))
})
t('P7 role slot hamesha-pass band: targetRole bina role gayab pakda', () => {
  const m = measureSummaryCoverage({ summary: weakCases.noRole, ...base })
  assert(m.errorIssues.some((i) => i.slot === 'role_domain'))
})
t('P7 applicability: bullet mein metric hi nahi to invent nahi karwayega', () => {
  const noMetricBullets = [{ bulletId: 'b1', original: 'Built SQL and Python dashboards for claims teams', rewritten: 'SQL and Python dashboards for claims teams' }]
  const m = measureSummaryCoverage({ summary: weakCases.noMetric,
    bullets: noMetricBullets, skills, targetRole: 'Healthcare Data Analyst' })
  assert(!m.errorIssues.some((i) => i.slot === 'metric'))
})
t('P7 applicability: proven skill 1 hi hai to 1 hi lazmi', () => {
  const oneProven = [{ bulletId: 'b1', original: 'SQL dashboards cut reporting by 30%', rewritten: 'SQL dashboards cut reporting by 30%' }]
  const s = 'Healthcare data analyst working on claims and clinical operations for a national payer, building SQL reporting that replaced about 25 hours a month of manual work and guiding monthly business reviews with utilization views across regional programs.'
  const m = measureSummaryCoverage({ summary: s, bullets: oneProven, skills, targetRole: 'Healthcare Data Analyst' })
  assert(!m.errorIssues.some((i) => i.slot === 'skills'), JSON.stringify(m.issues))
})
t('P7 formulaic nahi: alag order wali summary bhi pass', () => {
  const resultFirst = 'Cut manual reporting by about 25 hours a month with SQL and Python pipelines feeding Power BI dashboards. Healthcare data analyst on claims and clinical operations for a national payer, guiding monthly utilization reviews across regional programs and service lines.'
  const m = measureSummaryCoverage({ summary: resultFirst, ...base })
  assert.strictEqual(m.errorIssues.length, 0, JSON.stringify(m.issues))
  assert(buildSummaryOverviewInstruction().includes('No one template for everyone'))
})

// ---------- Point 8: skills wall critic piggyback + USP veto ----------
const wall = { 'Additional Skills': ['Snowflake', 'dbt', 'Airflow'],
  'Data Tools': ['Tableau', 'SQL', 'Python'] }
t('P8 code naap: dump category + proven order pakda', () => {
  const m = measureSkillsWall({ categorizedSkills: wall, bullets })
  assert(m.issues.some((i) => i.type === 'skills_wall_dump_category'))
  assert(m.issues.some((i) => i.type === 'skills_wall_order'))
  assert.strictEqual(m.total, 6)
})
t('P8 achhi wall: issue 0', () => {
  const m = measureSkillsWall({ categorizedSkills: {
    'Data Platforms & Pipelines': ['SQL', 'Python', 'Snowflake'],
    'Healthcare Domain': ['Power BI', 'Claims Analytics'] }, bullets })
  assert.strictEqual(m.issues.length, 0, JSON.stringify(m.issues))
})
t('P8 critic packet usi call mein, alag call nahi', () => {
  const msgs = buildCriticMessages({ summary: good, bullets,
    brief: { categorizedSkills: wall, claimedSkills: skills }, targetRole: 'Healthcare Data Analyst' })
  const user = JSON.parse(msgs[1].content)
  assert.strictEqual(user.skillsWall.totalSkills, 6)
  assert(msgs[0].content.includes('USP-VETO'))
  const packetChars = JSON.stringify(user.skillsWall).length
  console.log(`  P8 packet chars=${packetChars} estTokens=${Math.ceil(packetChars / 4)}`)
})
t('P8 USP veto: wall trim wala critic fix girta hai', () => {
  const { kept, vetoed } = vetoWallCutIssues([
    { type: 'skills_wall', detail: 'Wall too long', fix: 'Trim the skills wall to 10 skills' },
    { type: 'skills_wall', detail: 'Wrong category', fix: 'Move Snowflake to Data Platforms & Pipelines' },
  ])
  assert.strictEqual(vetoed.length, 1); assert.strictEqual(kept.length, 1)
})
t('P8 wall fix apply: category/order badla, set exact wahi', () => {
  const fixed = { 'Data Platforms & Pipelines': ['Snowflake', 'dbt', 'Airflow'],
    'Data Tools': ['SQL', 'Python', 'Tableau'] }
  const r = applySkillsWallFix(wall, fixed)
  assert.strictEqual(r.applied, true)
  assert.strictEqual(Object.values(r.wall).flat().length, 6)
})
t('P8 wall fix tod-phod: skill gira to rollback purani wall', () => {
  const bad = { 'Data Tools': ['SQL', 'Python'] }
  const r = applySkillsWallFix(wall, bad)
  assert.strictEqual(r.applied, false); assert.strictEqual(r.rolledBack, true)
  assert.deepStrictEqual(r.wall, wall)
  const renamed = { 'Additional Skills': ['Snowflake', 'dbt', 'Airflow'],
    'Data Tools': ['Tableau', 'SQL', 'Python3'] }
  assert.strictEqual(applySkillsWallFix(wall, renamed).applied, false)
})
t('P8 fix retry schema mein fixedCategorizedSkills, count rule ke saath', () => {
  const msgs = buildFixRetryMessages({ bullets,
    issues: [{ bulletId: null, type: 'skills_wall_dump_category', detail: 'd', fix: 'f' }],
    brief: { categorizedSkills: wall } })
  assert(msgs[0].content.includes('fixedCategorizedSkills'))
  assert(msgs[0].content.includes('count unchanged'))
  assert(!msgs[0].content.includes('fixedSummary'))
})
await ta('P8 mock critic: 1 call, trim veto, code wall issue merge', async () => {
  let calls = 0
  const r = await runRewriteCritic({
    llmGenerate: async () => { calls++; return { text: JSON.stringify({
      verdict: 'issues', issues: [{ bulletId: null, type: 'skills_wall',
        detail: 'Wall is long', fix: 'Cut the skills wall down to the top 8 skills' }] }) } },
    summary: good, bullets, brief: { categorizedSkills: wall, claimedSkills: skills },
    targetRole: 'Healthcare Data Analyst' })
  assert.strictEqual(calls, 1)
  assert(!r.issues.some((i) => /cut the skills wall/i.test(i.fix)))
  assert(r.issues.some((i) => i.type === 'skills_wall_dump_category'))
  assert.strictEqual(r.deterministic.skillsWall.vetoedWallCutIssues, 1)
})

console.log(`\nP6 repeats before=${p6Before} after=${p6After}; P7 weak=${p7Weak} error-blocked=${p7Error}`)
console.log(`checks-6-7-8 tod-phod: ${pass}/${total} = ${Math.round((100 * pass) / total)}%`)
if (pass !== total) process.exit(1)
