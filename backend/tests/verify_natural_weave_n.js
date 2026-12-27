// v18/N critic: keyword front-load tod (M prompt test still 6.5).
// USP guard: natural bullet ke chakkar mein JD keyword/coverage nahi girna.
import assert from 'node:assert/strict'
import { polishResume } from '../services/resumeClaudePolish.js'
import { buildTwoVersions } from '../services/resumePlaceholders.js'
let pass = 0, fail = 0
const check = (name, fn) => { try { fn(); pass++; console.log(' PASS', name) } catch (e) { fail++; console.log(' FAIL', name, e.message) } }
const base = (bullet) => ({
  summary: 'Data Analyst in supply-chain and manufacturing analytics at PwC, with earlier inventory analytics at Shure and enterprise reporting at KPIT. Forecasts demand for 1,500+ SKUs (accuracy up 22%, excess inventory down 18%); models ERP data in Snowflake (dbt) for demand planning, builds Power BI dashboards for 40+ users. MS in Business Analytics (UIC).',
  experiences: [{ role: 'Data Analyst', company: 'PwC', duration: 'Aug 2025 – Present', bullets: [
    'Build Power BI dashboards around planning-stakeholder requirements: 15+ KPIs for 40+ users.',
    bullet,
  ] }],
  projects: [],
  skills: [{ name: 'Power BI (DAX, Power Query)' }, { name: 'Process Improvement' },
    { name: 'Inventory Management' }],
  education: [{ degree: 'MS', dates: 'Aug 2023 – May 2025' }],
})
const NAT = 'Automate weekly supply-chain reporting (Python, SQL, Airflow), freeing about 15 analyst hours a week.'
const FRONT = 'Drive process improvement by automating weekly supply-chain reporting (Python, SQL, Airflow), freeing about 15 analyst hours a week.'
const run = (b) => buildTwoVersions(polishResume(base(b),
  { jdDemandedSkills: ['Inventory Management'] }).resume).cleanResume

check('natural bullet waisa hi rehta hai (front-load nahi judta)', () => {
  assert.equal(run(NAT).experiences[0].bullets[1], NAT)
})
check('pehle se front-loaded bullet natural roop mein wapas', () => {
  assert.equal(run(FRONT).experiences[0].bullets[1], NAT)
})
check('USP guard: Process Improvement + Inventory Management skills mein barkarar', () => {
  const names = run(NAT).skills.map((s) => s.name || s)
  assert.ok(names.includes('Process Improvement'), names.join('|'))
  assert.ok(names.includes('Inventory Management'), names.join('|'))
})
check('concrete tool weave natural jagah par barkarar (DAX)', () => {
  assert.ok(/^Build Power BI dashboards \(DAX\)/.test(run(NAT).experiences[0].bullets[0]))
})
check('idempotent: dobara polish par bullet nahi badalta', () => {
  const once = run(FRONT)
  const twice = buildTwoVersions(polishResume(once,
    { jdDemandedSkills: ['Inventory Management'] }).resume).cleanResume
  assert.equal(JSON.stringify(twice.experiences), JSON.stringify(once.experiences))
})
check('clean zero X', () => {
  const t = JSON.stringify(run(NAT))
  assert.ok(!/\[[^\]]*(?:\bX\b|disclosable|Intern\/Part-time)[^\]]*\]/.test(t), t)
})
check('summary grammar: demand planning and builds (missing and)', () => {
  const s = run(NAT).summary
  assert.ok(/for demand planning and builds Power BI dashboards/.test(s), s)
  assert.ok(!/planning, builds/.test(s), s)
})
console.log(`verify_natural_weave_n: ${pass} pass / ${fail} fail`)
process.exit(fail ? 1 : 0)
