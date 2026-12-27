/**
 * Critic tod-phod v11/G: break each Alekya universal WHY rule with
 * adversarial cases. Rejected patterns must NOT be enforced:
 * no 9-bullet quota, no 111-entry wall, no named-client density
 * requirement, no senior/years inflation. Stub data, no spend.
 * Run: node backend/tests/verify_alekya_g_probes.js
 */
import assert from 'node:assert/strict'
import {
  cleanHeadline, metricAttachmentIssues, attributionUpgrade,
  applyProjectLabel, summaryStructureIssues, unprovenSkillEntries,
  orderBulletsStrongestFirst, roleWeightSanity, bulletStrengthScore,
} from '../services/alekyaPatterns.js'
import { trimResumeForDensity } from '../services/resumeTrim.js'
import { detectResumeFaults } from '../agents/resume/faultDetector.js'
import { auditBullet } from '../services/bulletStrength.js'

let passed = 0; let failed = 0
function check(name, fn) {
  try { fn(); passed += 1; console.log(`  PASS ${name}`) } catch (e) {
    failed += 1; console.log(`  FAIL ${name}: ${e.message}`)
  }
}
const has = (out, t) => out.faults.some((f) => f.type === t)

check('headline: senior inflation + unproven tool strip; proven senior kept', () => {
  const r = cleanHeadline('Senior Data Analyst | Supply Chain Analytics | SAP | SQL | Python', {
    roles: [{ role: 'Data Analyst' }],
    bulletCorpus: 'Forecast demand in Python with SQL queries.',
    skills: ['SAP', 'SQL', 'Python'],
    jdDemand: { SQL: 21, Python: 12, SAP: 11 },
  })
  assert.equal(r.headline, 'Data Analyst | Supply Chain Analytics | SQL | Python')
  const senior = cleanHeadline('Senior Data Analyst | SQL', {
    roles: [{ role: 'Senior Data Analyst' }], bulletCorpus: 'SQL reports',
    skills: ['SQL'] })
  assert.equal(senior.headline, 'Senior Data Analyst | SQL')
  const demand = cleanHeadline('Data Analyst | Python | Power BI | SQL', {
    roles: [{ role: 'Data Analyst' }],
    bulletCorpus: 'Python Power BI SQL dashboards',
    skills: ['Python', 'Power BI', 'SQL'],
    jdDemand: { SQL: 21, 'Power BI': 19, Python: 12 } })
  assert.equal(demand.headline, 'Data Analyst | SQL | Power BI | Python')
})

check('metric attachment: bare % flags, named object + scope share pass', () => {
  assert.ok(metricAttachmentIssues('Improved by 22% through better models.').length)
  assert.ok(metricAttachmentIssues('Achieved 30% improvement across the board.').length)
  assert.equal(metricAttachmentIssues('Forecast accuracy improved by 22% for 1,500+ SKUs.').length, 0)
  assert.equal(metricAttachmentIssues('Cut discrepancies by 40% across 6+ source systems.').length, 0)
  assert.equal(metricAttachmentIssues('Covered 80% of SKUs with weekly forecasts.').length, 0)
  assert.equal(metricAttachmentIssues('Delivered a 25% reduction in latency for checkout.').length, 0)
  // Placeholder % never counts as proof or as a fault.
  assert.equal(metricAttachmentIssues('Accuracy improved by 22% [forecast accuracy: X% to Y%].').length, 0)
})

check('attribution: sole-ownership upgrade blocks, honest help passes', () => {
  assert.ok(attributionUpgrade(
    'Contributed to forecasting that helped cut excess inventory by 18%.',
    'Led forecasting, cutting excess inventory by 18%.'))
  assert.ok(attributionUpgrade(
    'Partnered with QA on release checks.', 'Owned release checks end to end.'))
  assert.equal(attributionUpgrade(
    'Helped cut excess inventory by 18%.',
    'Forecast demand in Python, helping cut excess inventory by 18%.'), null)
  assert.equal(attributionUpgrade(
    'Built dashboards for planners.', 'Led dashboard delivery for planners.'), null)
  // bulletStrength: helping-clause is not filler; vague opener is.
  assert.ok(!auditBullet('Forecast demand in Python, helping cut excess inventory by 18%.')
    .issues.some((i) => i.startsWith('filler')))
  assert.ok(auditBullet('Helped with various reporting tasks for the team.')
    .issues.some((i) => i.startsWith('filler') || i.startsWith('weak opener')))
})

check('project label: personal only where true', () => {
  assert.equal(applyProjectLabel({ title: 'Demand Forecast', bullets: ['Trained models.'] }),
    'Demand Forecast (Personal Project)')
  assert.equal(applyProjectLabel({ title: 'Demand Forecast (Personal Project)', bullets: [] }),
    'Demand Forecast (Personal Project)')
  assert.equal(applyProjectLabel({ title: 'Client Dashboard', company: 'Acme',
    bullets: ['Built for the client.'] }), 'Client Dashboard')
  assert.equal(applyProjectLabel({ title: 'Capstone: Churn Model',
    bullets: ['Course project for MS capstone.'] }), 'Capstone: Churn Model')
  assert.equal(applyProjectLabel({ title: 'OSS Tool', projectType: 'open-source',
    bullets: ['Maintained library.'] }), 'OSS Tool')
  assert.equal(applyProjectLabel({ title: 'Wrong Label (Personal Project)',
    bullets: ['Freelance client project for a retailer.'] }), 'Wrong Label')
})

check('summary structure: learning claimed as experience flags, honest tail passes', () => {
  const opts = { domainKeywords: ['supply chain'],
    provenTools: ['Python', 'SQL'], projectOnlyAreas: ['Generative AI'] }
  assert.ok(summaryStructureIssues(
    'Data Analyst in supply chain with Python and experience in Generative AI delivery.', opts)
    .some((i) => i.includes('project-only')))
  assert.equal(summaryStructureIssues(
    'Data Analyst focused on supply chain. Core stack: Python, SQL. Generative AI (RAG) through personal projects.', opts).length, 0)
  assert.ok(summaryStructureIssues('Hard-working analyst seeking opportunities.', opts).length >= 2)
})

check('skills wall: unproven entries named, alias-proven labels pass, no count quota', () => {
  const corpus = 'Forecast demand for 1,500+ SKUs in Python; t-tests; Power BI dashboards for planners; supply-chain reporting'
  const unproven = unprovenSkillEntries(
    ['Python', 'Power BI', 'Statistics', 'Data Visualization', 'SAP', 'Kubernetes'], corpus)
  assert.deepEqual(unproven.sort(), ['Kubernetes', 'SAP'])
  // Small wall is fine when proven — 111-entry quota rejected.
  assert.equal(unprovenSkillEntries(['Python'], corpus).length, 0)
})

check('bullet order strongest-first, equal scores keep writer order, nothing dropped', () => {
  const weak = 'Documented definitions in JIRA through Agile sprints.'
  const strong = 'Forecast demand for 1,500+ SKUs in Python; accuracy improved by 22%, helping cut excess inventory by 18%.'
  const mid = 'Built Power BI dashboards for 40+ users.'
  const ordered = orderBulletsStrongestFirst([weak, mid, strong])
  assert.deepEqual(ordered, [strong, mid, weak])
  const a = 'Built SQL reports for operations.'
  const b = 'Wrote Python scripts for operations.'
  assert.equal(bulletStrengthScore(a), bulletStrengthScore(b))
  assert.deepEqual(orderBulletsStrongestFirst([a, b]), [a, b])
  assert.equal(orderBulletsStrongestFirst([weak, mid, strong]).length, 3)
})

check('role weight sanity only: inverted noted, never pads/trims; 9-bullet quota rejected', () => {
  assert.equal(roleWeightSanity([{ bullets: [1, 2, 3] }, { bullets: [1] }]).inverted, false)
  assert.equal(roleWeightSanity([{ bullets: [1] }, { bullets: [1, 2, 3] }]).inverted, true)
  const { resume } = trimResumeForDensity({ experiences: [
    { company: 'New', role: 'Data Analyst', duration: 'Jan 2025 - Present',
      bullets: ['Built SQL dashboards for 40+ users, cutting requests by about a third.'] },
    { company: 'Old', role: 'Data Analyst', duration: 'Jan 2020 - Dec 2024',
      bullets: ['Built SQL reports for operations.', 'Wrote Python scripts for operations.',
        'Analyzed inventory trends in Pandas for operations.'] },
  ], projects: [], skills: [], summary: 'Data Analyst focused on supply chain.' })
  // Older heavier role keeps all proof; recent is not padded to 9.
  assert.equal(resume.experiences[0].bullets.length, 1)
  assert.equal(resume.experiences[1].bullets.length, 3)
})

check('trim: headline + project label + summary tail use real evidence only', () => {
  const { resume, patternChanges } = trimResumeForDensity({
    headline: 'Senior Data Analyst | SAP | SQL',
    summary: 'Data Analyst focused on supply chain reporting for planners.',
    skills: [{ name: 'SAP' }, { name: 'SQL' }, { name: 'Python' },
      { name: 'Power BI' }, { name: 'Snowflake' }],
    experiences: [{ company: 'PwC', role: 'Data Analyst',
      duration: 'Aug 2025 - Present', bullets: [
        'Forecast demand in Python and SQL; accuracy improved by 22%.',
        'Built Power BI dashboards on Snowflake for 40+ users.'] }],
    projects: [{ title: 'Notes Q&A', techStack: 'Python • RAG • Streamlit',
      bullets: ['Built a RAG pipeline over clinical notes.'] },
      { title: 'Client Portal', company: 'Acme', techStack: 'React',
        bullets: ['Built for the client.'] }],
    education: [],
  }, { targetDomain: 'supply chain', jdDemand: { SQL: 21 } })
  assert.equal(resume.headline, 'Data Analyst | SQL')
  assert.ok(resume.summary.includes('Generative AI (RAG) through personal projects.'))
  assert.ok(!resume.summary.includes('FAISS'), 'no hardcoded FAISS tail')
  assert.equal(resume.projects.find((p) => p.title.includes('Notes')).title,
    'Notes Q&A (Personal Project)')
  assert.equal(resume.projects.find((p) => p.title.includes('Client')).title,
    'Client Portal')
  assert.ok(patternChanges.length >= 2)
})

check('detector: each new rule fires adversarially and stays clean on honest resume', () => {
  const bad = detectResumeFaults({
    headline: 'Senior Data Analyst | SAP | SQL',
    summary: 'Data Analyst in supply chain with experience in Generative AI delivery and SQL.',
    skills: ['SQL', 'SAP', 'Kubernetes'],
    experiences: [{ role: 'Data Analyst', company: 'Acme', dates: 'Jan 2024 - Present',
      bullets: ['Documented definitions in JIRA.',
        'Forecast demand for 1,500+ SKUs in Python and SQL; accuracy improved by 22%.',
        'Improved by 30% through better work.'] }],
    projects: [{ title: 'Churn (Personal Project)', techStack: 'Python • RAG',
      bullets: ['Capstone course project; built a RAG pipeline.'] }],
    education: [],
  }, {})
  for (const t of ['senior_title_inflation', 'headline_tool_unproven',
    'metric_without_named_object', 'project_label_mismatch',
    'summary_learning_claimed_as_experience', 'bullet_order_weak_first',
    'skills_wall_unproven_entries']) {
    assert.ok(has(bad, t), t)
  }
  const good = detectResumeFaults({
    headline: 'Data Analyst | SQL | Python',
    summary: 'Data Analyst focused on supply chain. Core stack: SQL, Python. Generative AI (RAG) through personal projects.',
    skills: ['SQL', 'Python'],
    experiences: [{ role: 'Data Analyst', company: 'Acme', dates: 'Jan 2024 - Present',
      bullets: ['Forecast demand for 1,500+ SKUs in Python and SQL; accuracy improved by 22%, helping cut excess inventory by 18%.',
        'Built SQL dashboards for 40+ users.'] }],
    projects: [{ title: 'Notes Q&A (Personal Project)', techStack: 'Python • RAG',
      bullets: ['Built a generative AI RAG pipeline over notes.'] }],
    education: [],
  }, {})
  for (const t of ['senior_title_inflation', 'headline_tool_unproven',
    'metric_without_named_object', 'project_label_mismatch',
    'summary_learning_claimed_as_experience', 'bullet_order_weak_first',
    'skills_wall_unproven_entries', 'role_weight_inverted']) {
    assert.ok(!has(good, t), t)
  }
})

check('rejected patterns not enforced: no named-client requirement', () => {
  const out = detectResumeFaults({
    headline: 'Data Analyst | SQL',
    summary: 'Data Analyst focused on supply chain with SQL.',
    skills: ['SQL'],
    experiences: [{ role: 'Data Analyst', company: 'Acme', dates: 'Jan 2024 - Present',
      bullets: ['Built SQL dashboards for 40+ users, cutting ad hoc requests by about a third.'] }],
    projects: [], education: [],
  }, {})
  assert.ok(!out.faults.some((f) => /named.client|client density/i.test(f.type + f.explanation)))
})

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
