// v17/M critic: heading stranded + skills-dump tod (K new-chat 6.5).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { polishResume } from '../services/resumeClaudePolish.js'
import { buildTwoVersions } from '../services/resumePlaceholders.js'
let pass = 0, fail = 0
const check = (name, fn) => { try { fn(); pass++; console.log(' PASS', name) } catch (e) { fail++; console.log(' FAIL', name, e.message) } }
const base = () => ({
  summary: 'Data Analyst in supply-chain and manufacturing analytics at PwC, with earlier inventory analytics at Shure and enterprise reporting at KPIT. Forecasts demand for 1,500+ SKUs (accuracy up 22%, excess inventory down 18%); models ERP data in Snowflake (dbt) for demand planning, builds Power BI dashboards for 40+ users. MS in Business Analytics (UIC).',
  experiences: [{ role: 'Data Analyst', company: 'PwC', duration: 'Aug 2025 – Present', bullets: [
    'Build Power BI dashboards around planning-stakeholder requirements: 15+ KPIs for 40+ users.',
    'Automate weekly supply-chain reporting (Python, SQL, Airflow), freeing about 15 analyst hours a week.',
  ] }],
  projects: [{ title: 'RAG-Based Clinical Notes Q&A (Personal Project)', techStack: 'Python • RAG', bullets: [
    'Built a generative AI Q&A pipeline over de-identified clinical notes (RAG, FAISS embeddings).'] }],
  skills: [{ name: 'Power BI (DAX, Power Query)' }, { name: 'Process Improvement' },
    { name: 'Generative AI' }, { name: 'Inventory Management' }],
  education: [{ degree: 'MS', dates: 'Aug 2023 – May 2025' }],
})
const run = (r = base(), opts = { jdDemandedSkills: ['Inventory Management'] }) =>
  buildTwoVersions(polishResume(r, opts).resume)

check('DAX bullet proof: Power BI dashboards (DAX)', () => {
  const b = run().cleanResume.experiences[0].bullets
  assert.ok(/^Build Power BI dashboards \(DAX\)/.test(b[0]), b[0])
})
check('Process Improvement: bullet natural, skill list mein (v18/N niyam)', () => {
  const c = run().cleanResume
  const b = c.experiences[0].bullets
  assert.ok(/^Automate weekly supply-chain reporting/.test(b[1]), b[1])
  assert.ok(!/Drive process improvement by/i.test(b[1]), b[1])
  assert.ok(/freeing about 15 analyst hours/.test(b[1]), b[1])
  assert.ok(c.skills.some((s) => (s.name || s) === 'Process Improvement'), JSON.stringify(c.skills))
})
check('Generative AI proof project bullet mein pehle se hai', () => {
  const t = run().cleanResume.projects[0].bullets[0]
  assert.ok(/generative AI Q&A pipeline/i.test(t), t)
})
check('claimed nahi to weave nahi (invent nahi)', () => {
  const r = base(); r.skills = [{ name: 'Statistics' }]
  const b = run(r, {}).cleanResume.experiences[0].bullets
  assert.ok(!/DAX|process improvement/i.test(b.join(' ')), b.join(' '))
})
check('idempotent: dobara polish par double weave nahi', () => {
  const once = run().cleanResume
  const twice = buildTwoVersions(polishResume(once, { jdDemandedSkills: ['Inventory Management'] }).resume).cleanResume
  assert.equal(JSON.stringify(twice.experiences), JSON.stringify(once.experiences))
  assert.equal((once.experiences[0].bullets.join(' ').match(/DAX/g) || []).length, 1)
})
check('heading keep_with_next generator mein hai (koi heading akeli nahi)', () => {
  const py = fs.readFileSync(new URL('../services/pythonDocxGenerator.py', import.meta.url), 'utf8')
  const header = py.slice(py.indexOf('def add_header'), py.indexOf('# 1. Header'))
  assert.ok(/keep_with_next = True/.test(header), header)
})
check('clean zero X barkarar', () => {
  const t = run().cleanResume.experiences.flatMap((e) => e.bullets).join(' ')
  assert.ok(!/\[[^\]]*(?:\bX\b|disclosable)[^\]]*\]/.test(t), t)
})
console.log(`verify_heading_skills_m: ${pass} pass / ${fail} fail`)
process.exit(fail ? 1 : 0)
