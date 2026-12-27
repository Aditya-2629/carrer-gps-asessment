// v15/K critic: clean send version zero X + summary/tense/skill fixes.
import assert from 'node:assert/strict'
import { polishResume } from '../services/resumeClaudePolish.js'
import { buildTwoVersions, renderCleanResume } from '../services/resumePlaceholders.js'
let pass = 0, fail = 0
const check = (name, fn) => { try { fn(); pass++; console.log(' PASS', name) } catch (e) { fail++; console.log(' FAIL', name, e.message) } }
const base = () => ({
  summary: 'Data Analyst with supply-chain analytics experience across PwC, Shure Incorporated, KPIT Technologies. At PwC, forecasted demand for 1,500+ SKUs (forecast accuracy up 22%, excess inventory down 18%), modeled ERP and inventory data in Snowflake (dbt) for demand planning, and built Power BI dashboards for 40+ users; SQL and Python automation freed about 15 analyst hours a week. MS in Business Analytics (UIC). Generative AI (RAG, FAISS) through personal projects.',
  experiences: [
    { role: 'Data Analyst', company: 'PwC', duration: 'Aug 2025 – Present', bullets: [
      'Forecasted demand for 1,500+ SKUs in Python; forecast accuracy improved by 22%, helping cut excess inventory by 18%.',
      'Own data modeling for a Snowflake star schema (dbt) from 6+ source systems, including ERP and inventory extracts; tests cut discrepancies by 40%.',
      'Build Power BI dashboards for 40+ users.',
      'Automated weekly reporting, freeing about 15 analyst hours a week.',
      'Queried 10M+ row tables in Athena (S3) and Redshift; tuned slow SQL with CTEs.',
      'Run UAT on reporting issues; document definitions in JIRA.',
    ] },
    { role: 'Data Analyst', company: 'Shure Incorporated', duration: 'Jul 2024 – May 2025', bullets: [
      'Analyzed manufacturing and inventory trends, found root causes of recurring exceptions.'] },
    { role: 'Data Analyst', company: 'KPIT Technologies', duration: 'May 2022 – Jul 2023', bullets: [
      'Replaced static packs with automated Power BI reports, giving 25+ users self-service access.',
      'Wrote SQL to extract enterprise data for downstream reporting workflows.',
      'Explored performance data (Pandas) and turned findings into 10+ business recommendations.'] },
  ],
  projects: [{ title: 'Demand Prediction (Personal Project)', techStack: 'Python', bullets: [
    'Trained machine learning models on cleaned demand data to rank scenarios by predicted impact for planning decisions.'] }],
  skills: [{ name: 'Inventory Management' }, { name: 'Statistics' }, { name: 'SQL' }],
  education: [{ degree: 'MS', dates: 'Aug 2023 – May 2025' }],
})
const run = (r = base(), opts) => buildTwoVersions(polishResume(r, opts).resume)
const XRE = /\[[^\]]*(?:\bX\b|ERP name|Intern\/Part-time|disclosable)[^\]]*\]/

check('clean version: zero X/bracket, dollar clause gira, ERP sirf ERP, sentence poora', () => {
  const { cleanResume, draftResume, placeholders } = run()
  const clean = JSON.stringify(cleanResume)
  assert.ok(!XRE.test(clean), clean.match(XRE)?.[0])
  assert.ok(!/\[[^\]]*\]/.test(cleanResume.experiences.flatMap(e=>e.bullets).join(' ')))
  assert.ok(/excess inventory by 18%\./.test(clean))
  assert.ok(/including ERP and inventory extracts/.test(clean))
  assert.equal(placeholders.length, 2)
  assert.ok(XRE.test(JSON.stringify(draftResume))) // draft mein X hai bharne ko
})
check('clean idempotent + draft se dobara clean wahi', () => {
  const { cleanResume, draftResume } = run()
  assert.equal(JSON.stringify(renderCleanResume(cleanResume)), JSON.stringify(cleanResume))
  assert.equal(JSON.stringify(renderCleanResume(draftResume)), JSON.stringify(cleanResume))
})
check('summary tight, KPIT supply-chain mein nahi, results wapas', () => {
  const { cleanResume } = run()
  assert.ok(cleanResume.summary.length <= 400, String(cleanResume.summary.length))
  assert.ok(/enterprise reporting at KPIT/.test(cleanResume.summary))
  assert.ok(!/experience across/.test(cleanResume.summary))
  assert.ok(/1,500\+ SKUs/.test(cleanResume.summary) && /22%/.test(cleanResume.summary))
})
check('current role ek tense niyam present, past role past', () => {
  const { cleanResume } = run()
  const cur = cleanResume.experiences[0].bullets.join(' ')
  assert.ok(/^Forecast demand/.test(cleanResume.experiences[0].bullets[0]))
  assert.ok(!/\b(Forecasted|Automated|Queried|tuned slow|tunes slow|documents definitions)\b/.test(cur), cur) // v16/L base form tune/document sahi
  assert.ok(/Analyzed manufacturing/.test(cleanResume.experiences[1].bullets[0]))
  assert.ok(/Replaced static/.test(cleanResume.experiences[2].bullets[0]))
})
check('claimed Inventory Management saboot bina bhi rahe (guard change), prep verify mein jaye', () => {
  assert.ok(run().cleanResume.skills.some((s) => s.name === 'Inventory Management'))
  assert.ok(run().prepVerify.some((x) => x.id === 'claimed_skill_proof' && x.skills.includes('Inventory Management')))
  const withProof = base(); withProof.experiences[1].bullets.push('Set safety stock and reorder points for key parts.')
  assert.ok(run(withProof).cleanResume.skills.some((s) => s.name === 'Inventory Management'))
  assert.ok(run(base(), { jdDemandedSkills: ['Inventory Management'] }).cleanResume.skills
    .some((s) => s.name === 'Inventory Management'))
})
check('generic recommendations repetition bina, project rank scenarios, number invent nahi', () => {
  const t = JSON.stringify(run().cleanResume)
  // v16/L: repetition guard — downstream/25+ doosre bullet mein hai, yahan dobara nahi
  assert.ok(/10\+ business recommendations\./.test(t))
  assert.ok(/rank scenarios by predicted impact/.test(t))
})
check('no intern label kahin, prep verify barkarar', () => {
  const out = run()
  assert.ok(!/Intern\/Part-time/.test(JSON.stringify(out.cleanResume) + JSON.stringify(out.draftResume)))
  assert.ok(out.prepVerify.some((x) => x.id === 'accuracy_baseline'))
  assert.ok(out.prepVerify.some((x) => x.id === 'project_dataset_result'))
})
check('named ERP ho to draft mein bhi ERP X nahi', () => {
  const r = base(); r.experiences[0].bullets[1] = r.experiences[0].bullets[1].replace('including ERP', 'including SAP ERP')
  const out = run(r)
  assert.ok(!/\[name: X\]/.test(JSON.stringify(out.draftResume)))
  assert.ok(/SAP ERP/.test(JSON.stringify(out.cleanResume)))
})
console.log(`verify_clean_draft_k: ${pass} pass / ${fail} fail`)
process.exit(fail ? 1 : 0)
