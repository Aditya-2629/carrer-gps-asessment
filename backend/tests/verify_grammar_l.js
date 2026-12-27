// v16/L critic: grammar tod-phod (K clean 8/10 review + prompt-chat 6.5).
import assert from 'node:assert/strict'
import { polishResume } from '../services/resumeClaudePolish.js'
import { buildTwoVersions } from '../services/resumePlaceholders.js'
let pass = 0, fail = 0
const check = (name, fn) => { try { fn(); pass++; console.log(' PASS', name) } catch (e) { fail++; console.log(' FAIL', name, e.message) } }
const base = () => ({
  summary: 'Data Analyst in supply-chain and manufacturing analytics at PwC, with earlier inventory analytics at Shure and enterprise reporting at KPIT. Forecasts demand for 1,500+ SKUs (accuracy up 22%, excess inventory down 18%); models ERP data in Snowflake (dbt) for demand planning, builds Power BI dashboards for 40+ users. MS in Business Analytics (UIC).',
  experiences: [
    { role: 'Data Analyst', company: 'PwC', duration: 'Aug 2025 – Present', bullets: [
      'Forecast demand for 1,500+ SKUs in Python; forecast accuracy improved by 22%, helping cut excess inventory by 18%.',
      'Query 10M+ row transaction tables in Athena (S3) and Redshift to support supply-chain reporting; tunes slow SQL with CTEs and window functions.',
      'Compare on-time delivery before and after supplier lead-time policy changes using t-tests in Python (SciPy); on-time delivery was 8% higher after the change than before it.',
      'Run UAT and root cause analysis on reporting issues, tracing 30+ anomalies to source errors; documents definitions in JIRA through Agile sprints.',
      'Build Power BI dashboards for 40+ users.',
    ] },
    { role: 'Data Analyst', company: 'KPIT Technologies', duration: 'May 2022 – Jul 2023', bullets: [
      'Replaced static spreadsheet packs with automated Power BI reports and Excel, giving 25+ users self-service access to metrics.',
      'Wrote Python scripts and SQL (joins, CTEs) on PostgreSQL and MySQL to extract and validate enterprise data for downstream reporting workflows.',
      'Explored performance data (Pandas EDA) and turned findings into 10+ business recommendations for downstream reporting workflows used by 25+ users.',
    ] },
  ],
  projects: [{ title: 'Demand Prediction & Scenario Analysis (Personal Project)', techStack: 'Python', bullets: [
    'Trained machine learning models (regression, classification; Scikit-learn) on cleaned demand data to rank demand scenarios by predicted impact for planning decisions.'] }],
  skills: [{ name: 'Inventory Management' }, { name: 'Statistics' }],
  education: [{ degree: 'MS', dates: 'Aug 2023 – May 2025' }],
})
const run = (r = base(), opts) => buildTwoVersions(polishResume(r, opts).resume)

check('secondary verb base form: tune/document, tunes/documents nahi', () => {
  const t = run().cleanResume.experiences[0].bullets.join(' ')
  assert.ok(/; tune slow SQL/.test(t), t)
  assert.ok(/; document definitions/.test(t), t)
  assert.ok(!/\b(tunes|documents) \w/.test(t), t)
})
check('purana tuned/document input bhi base form banta hai (idempotent)', () => {
  const r = base()
  r.experiences[0].bullets[1] = r.experiences[0].bullets[1].replace('tunes slow', 'tuned slow')
  r.experiences[0].bullets[3] = r.experiences[0].bullets[3].replace('documents definitions', 'document definitions')
  const once = run(r).cleanResume
  const twice = buildTwoVersions(polishResume(once).resume).cleanResume
  assert.ok(once.experiences[0].bullets.some((b) => /; tune slow SQL/.test(b)))
  assert.equal(JSON.stringify(twice.experiences), JSON.stringify(once.experiences))
})
check('one-off completed analysis past: Compared ... was 8% higher, ongoing present', () => {
  // Bullet order strength se hai, content se check karo.
  const b = run().cleanResume.experiences[0].bullets
  assert.ok(b.some((x) => /^Compared on-time delivery/.test(x)), b.join(' // '))
  assert.ok(b.some((x) => /^Forecast demand/.test(x)) &&
    b.some((x) => /^Query /.test(x)) && b.some((x) => /^Build /.test(x)))
})
check('KPIT recommendations bullet saaf, downstream/25+ repetition nahi', () => {
  const kpit = run().cleanResume.experiences[1].bullets
  assert.ok(kpit.includes('Explored performance data (Pandas EDA) and turned findings into 10+ business recommendations.'))
  assert.equal((kpit.join(' ').match(/downstream reporting workflows/g) || []).length, 1)
  assert.equal((kpit.join(' ').match(/25\+ users/g) || []).length, 1)
})
check('recommendations specific tabhi jab phrase doosre bullet mein na ho', () => {
  const r = base()
  r.experiences[1].bullets = ['Explored performance data (Pandas EDA) and turned findings into 10+ business recommendations.']
  // role mein koi downstream/users data hi nahi -> kuch invent nahi
  assert.ok(/recommendations\.$/.test(run(r).cleanResume.experiences[1].bullets[0]))
})
check('demand project: rank scenarios, demand dohra nahi', () => {
  const t = run().cleanResume.projects[0].bullets[0]
  assert.ok(/cleaned demand data to rank scenarios by predicted impact/.test(t), t)
})
check('Inventory Management claimed hai to hamesha rahe (chamak gate, guard change)', () => {
  assert.ok(run(base(), { jdDemandedSkills: ['Inventory Management'] }).cleanResume.skills
    .some((s) => s.name === 'Inventory Management'))
  assert.ok(run().cleanResume.skills.some((s) => s.name === 'Inventory Management'))
})
check('clean zero X, summary third-person Forecasts/builds barkarar', () => {
  const { cleanResume } = run(base(), { jdDemandedSkills: ['Inventory Management'] })
  assert.ok(!/\[[^\]]*(?:\bX\b|disclosable)[^\]]*\]/.test(cleanResume.experiences.flatMap(e=>e.bullets).join(' ')))
  assert.ok(/Forecasts demand/.test(cleanResume.summary) && /builds Power BI/.test(cleanResume.summary))
})
console.log(`verify_grammar_l: ${pass} pass / ${fail} fail`)
process.exit(fail ? 1 : 0)
