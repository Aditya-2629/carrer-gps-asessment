import assert from 'assert'
import { checkOverviewRepetition, dedupeOverviewPlan, textSimilarity } from '../services/overviewRepeatGate27Dec.js'
import { buildDeterministicActionPlan } from '../services/dynamicActionPlanAgent.js'

let pass = 0, total = 0
const t = (name, fn) => { total++; try { fn(); pass++; console.log('PASS', name) } catch (e) { console.log('FAIL', name, e.message) } }

t('identical suggestion pakda jata hai', () => {
  const plan = { priorityActions: [
    { title: 'Apply on company sites and message hiring managers today', steps: ['Send five direct messages to hiring managers this week now'] },
    { title: 'Apply on company sites and message hiring managers today', steps: ['Send five direct messages to hiring managers this week now'] },
  ] }
  const r = checkOverviewRepetition(plan)
  assert.strictEqual(r.pass, false)
  assert(r.flags.some((f) => f.type === 'duplicate_step'))
})
t('template phrase pakda jata hai', () => {
  const r = checkOverviewRepetition({ priorityActions: [{ title: 'X', steps: ['Audit your current assets against domain standards and target job descriptions.'] }] })
  assert(r.flags.some((f) => f.type === 'template_phrase'))
})
t('dedupe duplicate step badalta hai', () => {
  const plan = { priorityActions: [
    { title: 'A', steps: ['Send five direct messages to hiring managers this week'] },
    { title: 'B', steps: ['Send five direct messages to hiring managers this week'] },
  ], sevenDayQuickPlan: [], milestonePathway: [] }
  const out = dedupeOverviewPlan(plan, { missingSkills: ['Snowflake'], targetRole: 'Data Analyst', presentCompany: 'UnitedHealth' })
  assert.notStrictEqual(out.priorityActions[0].steps[0], out.priorityActions[1].steps[0])
  assert(out.priorityActions[1].steps[0].includes('Snowflake'))
  assert.strictEqual(out.overview_repeat_check.replacedSteps, 1)
})
t('alag suggestion pass hota hai', () => {
  const r = checkOverviewRepetition({ priorityActions: [
    { title: 'Prove Snowflake in UnitedHealth claims bullets', steps: ['Add dated Snowflake proof to the claims pipeline bullet'] },
    { title: 'Fix Optum degree overlap label', steps: ['Check Optum start date against degree end date'] },
  ] })
  assert.strictEqual(r.pass, true)
})
t('similarity identical 100%', () => {
  assert.strictEqual(textSimilarity('apply on company sites today now please', 'apply on company sites today now please'), 1)
})
t('deterministic plan gate metadata deta hai', () => {
  const p = buildDeterministicActionPlan({ targetRole: 'Data Analyst', verifiedSkills: ['SQL'], missingSkills: ['Snowflake'], presentCompany: 'UnitedHealth', answers: { experienceYears: 8 }, resumeJson: { experience: [{ company: 'UnitedHealth' }] }, options: { variationSeed: 42 } })
  assert(p.overview_repeat_check)
  assert.strictEqual(typeof p.overview_repeat_check.pass, 'boolean')
})
console.log(`\n${pass}/${total} = ${Math.round(pass / total * 100)}%`)
if (pass !== total) process.exit(1)
