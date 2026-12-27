// Sanjana retest 6.5/10 fixes (23 Dec 2026 IST): summary sach,
// bullet balance, bolding WHY chain, critic naye check, prep verify.
import assert from 'assert'
import { polishResume } from '../services/resumeClaudePolish.js'
import { criticResume, runCriticLoop, recruiterEyeRead, buildCriticPrompt, recruiterPanel } from '../services/resumeCriticSeat.js'
import { buildTwoVersions } from '../services/resumePlaceholders.js'

const exp = (company, dates, bullets, isCurrent = false) =>
  ({ role: 'Healthcare Data Analyst', company, dates, isCurrent,
     bullets: bullets.map((text) => ({ text })) })
const sanjanaLike = {
  headline: 'Healthcare Data Analyst | SQL | Python | Power BI | Tableau',
  summary: 'Healthcare Data Analyst with experience delivering analytics for health insurance, medical claims, and clinical operations. Proven track record automating recurring reporting and building Power BI and Tableau dashboards. Skilled in SQL, Python, Snowflake, and AWS to extract and validate claims, EHR, and eligibility data.',
  experiences: [
    exp('UnitedHealth Group', 'Jun 2025 - Present', [
      'Analyze medical claims and operational data using SQL, delivering insights on cost and quality.',
      'Write SQL queries and use Python to extract claims, eligibility, and EHR data.',
      'Develop Power BI and Tableau dashboards to monitor PMPM and HEDIS quality measures.',
      'Perform validation using AWS Glue to identify inconsistent records.',
      'Investigate discrepancies tracing issues to source data using SQL and Python.',
      'Collaborate with stakeholders to define metrics and calculation logic.',
      'Prepare recurring management reports on value-based care outcomes.',
      'Document data definitions following HIPAA and PHI standards.'], true),
    exp('Corewell Health', 'Nov 2023 - Apr 2024', [
      'Analyzed EHR and claims data using SQL and Excel.',
      'Developed Power BI and Tableau dashboards for KPIs.',
      'Reviewed datasets and resolved data issues before reporting.',
      'Performed root cause analysis on operational variations.',
      'Gathered requirements using R, reducing report turnaround time for senior management.',
      'Followed HIPAA and PHI data-handling practices.']),
    exp('Optum India', 'May 2021 - Jun 2022', [
      'Analyzed medical claims, eligibility, and membership data using SQL and Tableau.',
      'Used SQL and Excel to extract and prepare data, applying ICD-10 and CPT coding.',
      'Built Tableau dashboards and recurring reports to monitor insurance metrics.',
      'Validated health insurance data with approximately 95% accuracy.',
      'Automated recurring Excel reports, reducing manual effort by 20%.',
      'Analyzed clinical and laboratory datasets to identify trends and patterns.',
      'Performed data reconciliation to improve reporting consistency and data quality.',
      'Refined dashboard processes, contributing to a 15% improvement in process efficiency.',
      'Prepared ad-hoc analyses and reports in Tableau and Python.'])],
  projects: [],
  skills: ['SQL','Python','Power BI','Tableau','Snowflake','AWS','HEDIS','PMPM','HIPAA','ICD-10']
    .map((name) => ({ name, category: 'Skills' })),
  certifications: ['Snowflake Badge: Data Warehousing'],
  education: [{ degree: 'MS', school: 'GVSU', dates: 'Aug 2022 - Apr 2024' }],
}
const { resume } = polishResume(structuredClone(sanjanaLike), {})
assert.ok(!/Snowflake/.test(resume.summary), 'badge-only Snowflake summary skilled-list se bahar')
assert.ok(resume.skills.some((s) => s.name === 'Snowflake'), 'Snowflake wall mein barkarar (USP)')
assert.ok(!/proven track record/i.test(resume.summary), 'ek bullet par proven track record nahi')
assert.ok(!/with experience/i.test(resume.summary), 'vague with experience gaya')
assert.ok(/focused on medical claims, eligibility and EHR analytics/.test(resume.summary),
  `concrete domain focus: ${resume.summary}`)
assert.ok(!/\d+\s*(years|yrs)/i.test(resume.summary), 'YOE invent nahi')
const counts = resume.experiences.map((e) => e.bullets.length)
assert.ok(counts[2] <= counts[0], `purana role current se bada nahi: ${counts}`)
assert.ok(counts[2] >= 6 && counts[2] <= 7, `Optum 6-7 target, 4 nahi: ${counts[2]}`)
const allText = JSON.stringify(resume)
for (const pct of ['95%', '20%', '15%']) assert.ok(allText.includes(pct), `${pct} metric bullet barkarar`)

// Critic tod-phod: purani galtiyon par teen naye check
const findings = criticResume(sanjanaLike, { boldSpans: ['SQL', 'Python', 'Power BI'] })
const types = findings.map((f) => f.type)
assert.ok(findings.some((f) => f.type === 'recruiter-eye' && f.key === 'summary-claim'),
  'fresh-read summary daava bullet se milakar pakde')
assert.ok(findings.some((f) => f.key === 'current-achievement' && f.fixable === false && f.route === 'prep-verify'),
  'six-second scan: current achievement nahi, candidate fact prep-verify')
const eyeOnly = recruiterEyeRead(sanjanaLike, { boldSpans: ['SQL', 'Python'] })
assert.ok(eyeOnly.length >= 3, 'bina checklist fresh read teen jagah atka')
const prompt = buildCriticPrompt(sanjanaLike)
assert.ok(prompt.indexOf('PASS 1') < prompt.indexOf('PASS 2'), 'pehle fresh read, phir checklist')
assert.ok(/six-second scan/i.test(prompt) && /NO checklist/i.test(prompt), 'prompt mein fresh-read niyam')
assert.ok(types.includes('bullet-balance'), 'critic bullet balance pakde')
assert.ok(findings.some((f) => f.type === 'bolding' && /accomplishment/.test(f.why)),
  'critic tool-only bolding pakde')
assert.ok(findings.every((f) => f.quote && f.why), 'exact quote + wajah har finding mein')
const loop = runCriticLoop(structuredClone(sanjanaLike), { jdLabels: ['SQL', 'Snowflake', 'HEDIS'] })
assert.ok(loop.rounds.length <= 2, 'max two round')
assert.ok(!/Snowflake/.test(loop.resume.summary), 'loop summary fix lagaye')
assert.ok(loop.resume.skills.some((s) => s.name === 'Snowflake'), 'USP guard wall barkarar')
assert.ok(loop.resume.experiences[2].bullets.length <= loop.resume.experiences[0].bullets.length,
  'loop bullet balance fix lagaye')

// Prep verify candidate fact, resume mein invent/label nahi
const two = buildTwoVersions(resume)
const prepIds = two.prepVerify.map((x) => x.id)
for (const id of ['current_role_results', 'current_role_scale',
  'percent_baseline_95', 'percent_baseline_20', 'percent_baseline_15', 'timeline_gap', 'turnaround_quantification']) {
  assert.ok(prepIds.includes(id), `prep verify mein ${id}: ${prepIds}`)
}
assert.ok(!/intern|part-time/i.test(JSON.stringify(two.cleanResume)), 'timeline label nahi')
const panel = recruiterPanel(resume, { boldSpans: ['SQL', 'reducing manual effort by 20%'],
  jdLabels: ['SQL', 'Snowflake', 'HEDIS'], links: ['mailto:a@b.com'],
  sections: { summary: true, experience: true, projects: true, skills: true, education: true },
  strandedHeadings: [], pages: 2 })
assert.equal(panel.seats.length, 5, 'paanch seat')
assert.ok(panel.seats.every((x) => x.verdict && x.why), 'har seat verdict + kyun')
assert.equal(panel.seats[2].verdict, 'forward', 'seat3 ATS coverage forward, skills cut nahi')
assert.ok(panel.overall !== 'not-yet', `panel forward layak: ${panel.overall}`)
assert.ok(/one API call, five lenses/.test(panel.design), 'ek call paanch lens design')
assert.ok(/five experienced recruiters in ONE call/.test(buildCriticPrompt(resume)), 'prompt panel design')
console.log('verify_sanjana_retest: PASS', counts.join('/'), prepIds.join(','))
