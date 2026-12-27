// v14/J critic: Claude re-review fixes tod-phod.
import assert from 'node:assert/strict'
import { polishResume } from '../services/resumeClaudePolish.js'
import { injectCandidatePlaceholders } from '../services/resumePlaceholders.js'
let pass = 0, fail = 0
const check = (name, fn) => { try { fn(); pass++; console.log(' PASS', name) } catch (e) { fail++; console.log(' FAIL', name, e.message) } }
const base = () => ({
  summary: 'Data Analyst focused on supply chain. MS in Business Analytics (UIC). Core stack: SQL, Python, XLOOKUP. Generative AI (RAG, FAISS) through personal projects.',
  experiences: [{ role: 'Data Analyst', company: 'PwC', duration: 'Aug 2025 - Present', bullets: [
    'Forecast demand for 1,500+ SKUs in Python; accuracy improved by 22%, helping cut excess inventory by 18% [about $X, only if disclosable].',
    'Own data modeling from 6+ source systems, including [ERP name] and inventory extracts; tests cut discrepancies by 40%.',
    'Build Power BI dashboards for 40+ users.',
    'Automate weekly reporting (Python, SQL, Airflow), freeing about 15 analyst hours a week (about 60 hours a month).',
    'Query 10M+ row transaction tables in Athena over data stored in S3 and in Redshift. Tune slow SQL (CTEs, window functions). Process the same large transaction tables with PySpark.',
    'Compare on-time delivery before and after policy changes using t-tests in Python (SciPy); after one change, delivery improved by 8%.',
  ] }, { role: 'Data Analyst', company: 'Shure', duration: 'Jul 2024 - May 2025', bullets: [
    'Wrote reports in Advanced Excel (Power Query, Pivot Tables, XLOOKUP) for the weekly review.',
    'Analyzed trends (Pandas, Seaborn), found root causes.',
  ] }],
  projects: [{ title: 'Demand (Personal Project)', techStack: 'Python • Matplotlib • Advanced Excel', bullets: ['Trained models on demand data.'] }],
  skills: [{ name: 'XLOOKUP' }, { name: 'Pivot Tables' }, { name: 'Matplotlib' }, { name: 'Seaborn' }, { name: 'PySpark' }, { name: 'Statistics' }, { name: 'SQL' }],
  education: [{ degree: 'MS', dates: 'Aug 2023 - May 2025' }],
})
const run = (r, opts) => injectCandidatePlaceholders(polishResume(r, opts).resume)
const allText = (r) => JSON.stringify(r)

check('summary narrative, no Core stack, results+experience framing, no 3+', () => {
  const { resume } = run(base())
  assert.ok(!/Core stack/.test(resume.summary))
  assert.ok(/accuracy up 22%/.test(resume.summary))
  assert.ok(/at PwC/.test(resume.summary) && /Shure/.test(resume.summary))
  assert.ok(!/3\+/.test(resume.summary))
})
check('basics trimmed skills+bullets+techStack, JD label kept', () => {
  const { resume } = run(base())
  for (const b of ['XLOOKUP', 'Pivot Tables', 'Matplotlib', 'Seaborn']) assert.ok(!allText(resume).includes(b), b)
  // Guard change 23 Dec 2026: claimed PySpark wall mein rahega (bullet sentence alag se hata hai)
  assert.ok(resume.skills.some((s) => s.name === 'PySpark'))
  assert.ok(allText(resume).includes('Statistics'))
})
check('JD-demanded basic kept', () => {
  const { resume } = run(base(), { jdDemandedSkills: ['XLOOKUP'] })
  assert.ok(resume.skills.some((s) => s.name === 'XLOOKUP'))
})
check('metrics named, delivery non-causal, prep ask not dropped', () => {
  const out = run(base()); const t = allText(out.resume)
  assert.ok(/forecast accuracy improved by 22%/.test(t))
  assert.ok(/on-time delivery was 8% higher after/.test(t))
  assert.ok(out.prepVerify.some((x) => x.id === 'accuracy_baseline'))
  assert.ok(out.prepVerify.some((x) => x.id === 'delivery_before_after'))
})
check('AWS purpose, no PySpark sentence', () => {
  const t = allText(run(base()).resume)
  assert.ok(/Query 10M\+ row transaction tables in Athena \(S3\) and Redshift to support/.test(t))
})
check('monthly bracket gone, current role present tense ek niyam', () => {
  const t = allText(run(base()).resume)
  assert.ok(!/hours a month/.test(t)); assert.ok(/Forecast demand/.test(t)); assert.ok(/Automate weekly/.test(t)); assert.ok(!/Forecasted|Automated weekly/.test(t))
})
check('placeholders droppable: strip brackets -> complete sentences, clean dollar', () => {
  const out = run(base()); const t = allText(out.resume)
  assert.ok(t.includes('[about $X]') && !/disclosable/.test(t))
  assert.ok(t.includes('ERP [name: X]'))
  const stripped = out.resume.experiences[0].bullets.join(' ').replace(/\s*\[[^\]]*\]/g, '')
  assert.ok(/excess inventory by 18%\./.test(stripped))
  assert.ok(/including ERP and inventory extracts/.test(stripped))
  assert.equal(out.placeholders.length, 2)
})
check('no intern/part-time placeholder anywhere, idempotent', () => {
  const once = run(base()); const twice = run(once.resume)
  assert.ok(!/Intern\/Part-time/.test(allText(twice.resume)))
  assert.equal(allText(twice.resume), allText(once.resume))
})
console.log(`verify_claude_polish_j: ${pass} pass / ${fail} fail`)
process.exit(fail ? 1 : 0)
