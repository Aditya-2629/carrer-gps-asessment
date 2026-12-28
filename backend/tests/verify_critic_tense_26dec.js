// Critic tense fallback + check-40 calibration — 26 Dec 2026 evening.
// 28 Dec lane-2: fixture verb orchestrate entered the dictionary, so
// the unknown-verb fixture is now galvanize (still not in dictionary).
// Run: node tests/verify_critic_tense_26dec.js  (0 paid)
import { collectCriticTenseTasks, buildCriticTenseInstruction,
  validateCriticTenseAnswer, applyCriticTenseFix, bulletGrammarIssues,
  runCriticTenseFallbackSync }
  from '../agents/resume/validation/criticTenseFallback.js'
import { repairTenseBullet } from '../agents/resume/validation/dictionaryRepair.js'
import { auditChecklist } from '../agents/resume/validation/checklistAudit.js'

let pass = 0, fail = 0
const check = (name, cond) => { if (cond) { pass++; console.log('PASS', name) }
  else { fail++; console.log('FAIL', name) } }

const ended = { roles: [{ company: 'OldCo', dates: 'Jan 2020 - Dec 2022',
  bullets: ['Galvanizes sales reporting for 25 managers.'] }] }
const tasks = collectCriticTenseTasks(ended)
check('unknown verb task, ended=past', tasks.length === 1
  && tasks[0].word === 'Galvanizes' && tasks[0].requiredTense === 'past')
check('dictionary verb no critic task', collectCriticTenseTasks(
  { roles: [{ company: 'OldCo', dates: 'Jan 2020 - Dec 2022',
    bullets: ['Build sales reports and run queries.'] }] }).length === 0)
check('gerund/adjective/noun-list no task', collectCriticTenseTasks(
  { roles: [{ company: 'OldCo', dates: 'Jan 2020 - Dec 2022',
    bullets: ['Built reports, shortening cycles for expired contracts, claims, and dashboards.'] }] }).length === 0)
const ins = buildCriticTenseInstruction(tasks[0])
check('instruction: neighbours + aux check + word-only + unsure',
  ins.includes('Neighbouring words') && ins.includes('has/have/had')
  && ins.includes('neighbourFixes') && ins.includes('ENDED')
  && ins.includes('Never guess'))
check('valid replacement applies one word only', (() => {
  const v = validateCriticTenseAnswer(tasks[0], { replacement: 'galvanized' })
  const out = applyCriticTenseFix(ended, tasks[0], v)
  return out.ok && out.text === 'Galvanized sales reporting for 25 managers.' })())
check('unsure blocks', !validateCriticTenseAnswer(tasks[0], { unsure: true }).ok)
check('malformed blocks', !validateCriticTenseAnswer(tasks[0],
  { replacement: 'galvanizeed' }).ok)
check('different verb blocks', !validateCriticTenseAnswer(tasks[0],
  { replacement: 'managed' }).ok)
check('present form for past blocks', !validateCriticTenseAnswer(tasks[0],
  { replacement: 'galvanizing' }).ok)
check('neighbour non-adjacent blocks', !validateCriticTenseAnswer(tasks[0],
  { replacement: 'galvanized',
    neighbourFixes: [{ word: 'managers', replacement: 'leaders' }] }).ok)
check('neighbour fix adjacent applies', (() => {
  const r = { roles: [{ company: 'OldCo', dates: 'Jan 2020 - Dec 2022',
    bullets: ['Galvanizes migration reviews across 25 managers.'] }] }
  const t = collectCriticTenseTasks(r)[0]
  const v = validateCriticTenseAnswer(t, { replacement: 'galvanized',
    neighbourFixes: [{ word: 'across', replacement: 'for' }] })
  const out = applyCriticTenseFix(r, t, v)
  return out.ok && out.text === 'Galvanized migration reviews for 25 managers.' })())
check('aux neighbour decides form: is+present3 task, passive ok', (() => {
  const r = { roles: [{ company: 'NowCo', dates: 'Jan 2023 - Present',
    bullets: ['Builds reports for 40 stakeholders; each suggestion is reviews before commit.'] }] }
  const t = collectCriticTenseTasks(r).find((x) => x.word === 'reviews')
  return !!t && validateCriticTenseAnswer(t, { replacement: 'reviewed' }).ok
    && !validateCriticTenseAnswer(t, { replacement: 'reviewingg' }).ok })())
check('grammar recheck catches has/is/they + present3',
  bulletGrammarIssues('Has galvanizes reviews.').length > 0
  && bulletGrammarIssues('They galvanizes reviews.').length > 0
  && bulletGrammarIssues('Galvanized reviews.').length === 0)
check('passive tail not converted: is reviewed stays',
  repairTenseBullet('Builds reports; each suggestion is reviewed before commit.',
    { current: true }).text.includes('is reviewed'))
check('no critic wired -> unresolved block', (() => {
  const out = runCriticTenseFallbackSync(ended, null)
  return out.unresolved.length === 1 && out.calls === 0 })())
// Check 40 calibration
const c40 = (text) => auditChecklist([{ text, isCurrentRole: true }])
  .repeatedTermInBullet.status
check('check40 UI/HR natural warn', c40(
  'Builds UI screens for HR teams, testing UI flows with HR partners for 40 stakeholders.') === 'warn')
check('check40 one bigram x2 warn', c40(
  'Builds reports across demographic variables, showing cost varied across demographic variables for 40 stakeholders.') === 'warn')
check('check40 stutter fail', c40(
  'Builds claims claims reports in SQL for 40 stakeholders.') === 'fail')
check('check40 three acronyms fail', c40(
  'Builds dashboards to monitor KPIs, PMPM and HEDIS, giving a view of 18 KPIs across PMPM and HEDIS measures.') === 'fail')
check('check40 clean pass', c40(
  'Builds weekly claims reports in SQL for 40 stakeholders.') === 'pass')

console.log(`\n${pass}/${pass + fail} pass`)
process.exit(fail ? 1 : 0)
