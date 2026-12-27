/**
 * Dynamic pipeline suite — candidateProfile + dynamicScorer +
 * profile-driven polish (23 Dec 2026 IST). Local only, no LLM call.
 * Run: node backend/tests/verify_dynamic_pipeline.js
 *
 * Cover: experience bands, multi-domain evidence, claimed vs proved,
 * gap/overlap, years-claim mismatch, checklist weights, trust
 * penalty (bina baseline %, summary bina saboot, years), caps
 * (current role 0 number = max 7, core tool wall-only, timeline),
 * fault list pipeline/candidate alag, before/after sudhaar ginati,
 * improvement loop (pipeline fault fix + re-score, USP guard par
 * coverage girane wala fix reject), headline cap, bullet budget,
 * summary dump rewrite domain-template nahi banta.
 */
import assert from 'node:assert/strict'
import { buildCandidateProfile, bulletBudgetForRole, projectBulletBudget }
  from '../agents/resume/candidateProfile.js'
import { scoreResume, compareBeforeAfter, runImprovementLoop, CHECKLIST_WEIGHTS }
  from '../agents/resume/dynamicScorer.js'
import { polishResume } from '../services/resumeClaudePolish.js'

let passed = 0, failed = 0
function check(name, fn) {
  try { fn(); passed++; console.log(`  PASS ${name}`) }
  catch (err) { failed++; console.log(`  FAIL ${name}: ${err.message}`) }
}
const NOW = '2026-12-23'
const exp = (role, company, dates, bullets, isCurrent = false) =>
  ({ role, company, dates, isCurrent, bullets: bullets.map((text) => ({ text })) })
const skills = (names) => names.map((name, i) =>
  ({ id: `sk${i}`, name, category: i % 3 === 0 ? 'Data' : i % 3 === 1 ? 'Tools' : 'Domain' }))

console.log('== candidateProfile: bands ==')
check('fresher: koi role nahi', () => {
  const p = buildCandidateProfile({ experiences: [], projects: [], skills: [], education: [] }, { now: NOW })
  assert.equal(p.band, 'fresher')
  assert.equal(p.hasCurrentRole, false)
  assert.equal(p.shape.leadWith, 'projects+skills')
  assert.equal(projectBulletBudget(p.band), 4)
})
check('early 1-3 saal, Present = system date', () => {
  const p = buildCandidateProfile({ experiences: [
    exp('Data Analyst', 'Acme', 'Jan 2025 - Present', ['Built SQL reports for 20 users.'], true)],
    skills: skills(['SQL']), education: [], projects: [] }, { now: NOW })
  assert.equal(p.band, 'early')
  assert.equal(p.totalMonths, 24)
  assert.equal(p.hasCurrentRole, true)
  assert.equal(p.currentRole.quantifiedBullets, 1)
})
check('mid 3-6, senior 6+', () => {
  const mid = buildCandidateProfile({ experiences: [
    exp('Analyst', 'A', 'Jan 2022 - Dec 2025', ['x 1'])], skills: [], education: [], projects: [] }, { now: NOW })
  assert.equal(mid.band, 'mid')
  const senior = buildCandidateProfile({ experiences: [
    exp('Developer', 'A', 'Jan 2019 - Present', ['x 1'], true)], skills: [], education: [], projects: [] }, { now: NOW })
  assert.equal(senior.band, 'senior')
  assert.ok(senior.totalMonths >= 72)
})

console.log('== candidateProfile: domain / skills / timeline ==')
const multiDomain = {
  headline: 'Senior Full Stack Developer | React | Node.js',
  summary: 'Senior developer with 6+ years of experience in banking and healthcare, building React applications.',
  experiences: [
    exp('Senior Developer', 'Bank Client', 'Apr 2025 - Present', [
      'Remediated WCAG gaps across 50+ banking pages for 100,000+ bank employees with React.',
      'Built microservices with Node.js and Docker for payments workflows.'], true),
    exp('Developer', 'Health Client', 'Feb 2023 - Feb 2025', [
      'Built healthcare patient dashboard with React and REST APIs, cutting latency by 40%.',
      'Secured clinical records and HIPAA workflows for hospital staff.']),
    exp('Developer', 'Agency', 'Mar 2019 - Dec 2021', [
      'Built Angular banking onboarding UI with TypeScript.'])],
  projects: [], education: [{ degree: 'M.S. CS', school: 'State U', dates: 'Jan 2022 - May 2023' }],
  skills: skills(['React', 'Node.js', 'Docker', 'Kubernetes', 'AWS']),
}
check('multi-domain: banking + healthcare + software teeno evidence se', () => {
  const p = buildCandidateProfile(multiDomain, { now: NOW })
  const names = p.domains.map((d) => d.name)
  assert.ok(names.includes('banking'), names.join(','))
  assert.ok(names.includes('healthcare'), names.join(','))
  assert.ok(names.includes('software-engineering'), names.join(','))
})
check('6+ years banking+healthcare jhootha mismatch nahi (Alekya sabak)', () => {
  const p = buildCandidateProfile(multiDomain, { now: NOW })
  assert.equal(p.yearsClaim.multiIndustry, true)
  assert.equal(p.yearsClaimMismatch, false)
})
check('claimed vs proved alag', () => {
  const p = buildCandidateProfile(multiDomain, { now: NOW })
  assert.ok(p.skills.proved.includes('React'))
  assert.ok(p.skills.claimedOnly.includes('Kubernetes'))
  assert.ok(p.skills.claimedOnly.includes('AWS'))
})
check('gap + degree overlap list, number density', () => {
  const p = buildCandidateProfile({
    experiences: [
      exp('Analyst', 'NewCo', 'Jun 2025 - Present', ['Analyze claims data with SQL.', 'Build dashboards.'], true),
      exp('Analyst', 'OldCo', 'May 2021 - Jun 2022', ['Validated data with 95% accuracy.'])],
    education: [{ degree: 'B.Tech', school: 'Uni', dates: 'Jun 2018 - Jun 2022' }],
    skills: skills(['SQL']), projects: [], summary: '', headline: '',
  }, { now: NOW })
  assert.ok(p.unexplainedGaps.some((g) => g.months >= 30))
  assert.ok(p.overlaps.some((o) => o.kind === 'role-degree'))
  assert.equal(p.numberDensity.currentRatio, 0)
  assert.equal(p.currentRole.quantifiedBullets, 0)
})
check('years mismatch flag date-maths se', () => {
  const p = buildCandidateProfile({
    summary: 'Analyst with 8 years of experience in healthcare analytics.',
    experiences: [exp('Analyst', 'A', 'Jan 2024 - Present', ['Built SQL reports.'], true)],
    skills: [], education: [], projects: [],
  }, { now: NOW })
  assert.equal(p.yearsClaimMismatch, true)
  assert.equal(p.yearsClaim.verifiedYears, 3) // Jan 2024-Dec 2026 = 36 mahine
})

check('reality rule: college last-year job poora gina, minus nahi', () => {
  // Degree Jul 2019-May 2023, job Jan 2023-Dec 2026 (48 mahine,
  // 5 mahine degree overlap). Claim 4 years kul se milta hai,
  // degree-bahar 43 mahine se zyada hai — phir bhi mismatch nahi,
  // score cut nahi, overlap sirf confirm list mein.
  const resume = {
    headline: 'Data Analyst | SQL | Python',
    summary: 'Data Analyst with 4 years of experience in healthcare analytics using SQL and Python.',
    experiences: [exp('Data Analyst', 'HealthCo', 'Jan 2023 - Present', [
      'Analyze medical claims data using SQL, reducing manual reporting effort by 20% across 40 monthly reports.',
      'Build Python validation checks for eligibility data covering 100000 records monthly.'], true)],
    skills: skills(['SQL', 'Python']), projects: [],
    education: [{ degree: "Bachelor's in Computer Science", school: 'X University', dates: 'Jul 2019 - May 2023' }],
  }
  const p = buildCandidateProfile(resume, { now: NOW })
  assert.equal(p.totalMonths, 48)
  assert.equal(p.outsideDegreeMonths, 43)
  assert.equal(p.yearsClaimMismatch, false)
  assert.ok(p.overlaps.some((o) => o.kind === 'role-degree' && o.months === 5))
  const s = scoreResume(resume, { jdLabels: ['SQL', 'Python'], now: NOW })
  assert.ok(!s.faultList.faults.some((f) => f.type === 'years_claim_degree_overlap'))
  assert.equal(s.areas.titlesDates.score, 14)
})

console.log('== dynamicScorer: weight / trust / cap ==')
check('checklist weight kul 100', () => {
  assert.equal(Object.values(CHECKLIST_WEIGHTS).reduce((a, b) => a + b, 0), 100)
})
const noNumberCurrent = {
  headline: 'Healthcare Data Analyst | SQL | Python | Power BI',
  summary: 'Healthcare Data Analyst focused on medical claims and eligibility analytics with SQL and Python.',
  experiences: [
    exp('Healthcare Data Analyst', 'HealthCo', 'Jun 2025 - Present', [
      'Analyze medical claims and eligibility data using SQL for performance reporting.',
      'Write Python queries to validate claims and EHR data for recurring reporting.',
      'Develop Power BI dashboards to monitor utilization and HEDIS quality measures.',
      'Document data definitions following HIPAA standards.'], true),
    exp('Healthcare Data Analyst', 'OldHealth', 'May 2021 - Jun 2022', [
      'Validated health insurance data with 95% accuracy.',
      'Automated Excel reports, reducing manual effort by 20%.',
      'Refined KPI tracking, improving process efficiency by 15%.'])],
  projects: [{ title: 'Claims Project (Personal Project)', techStack: 'SQL',
    bullets: [{ text: 'Analyzed claims data with SQL.' }] }],
  education: [{ degree: 'M.S.', school: 'Uni', dates: 'Aug 2022 - Apr 2024' }],
  skills: skills(['SQL', 'Python', 'Power BI', 'HEDIS', 'HIPAA', 'Snowflake', 'Databricks', 'Tableau']),
}
check('cap: current role 0 number = ladder max 7', () => {
  const s = scoreResume(noNumberCurrent, { now: NOW, jdLabels: ['SQL', 'Python', 'Power BI', 'HEDIS', 'HIPAA'] })
  assert.ok(s.caps.some((c) => c.cap === 7 && c.type === 'current_role_no_number'))
  assert.ok(s.ladder <= 7, `ladder ${s.ladder}`)
  assert.ok(s.candidateFaults.some((f) => f.type === 'current_role_no_results'))
})
check('trust penalty: bina baseline % checklist se neeche laata hai', () => {
  const pctHeavy = {
    headline: 'Business Analyst | SQL | Power BI',
    summary: 'Business Analyst with 5 years of experience in healthcare claims.',
    experiences: [exp('Business Analyst', 'Payer', 'Jan 2022 - Present', [
      'Improved resolution time by 35% across claims teams using SQL.',
      'Cut audit errors by 35% with Python automation.',
      'Improved forecast accuracy by 15% in Power BI.',
      'Reduced turnaround by 40% for stakeholder reporting.',
      'Lowered cancellations by 14% through churn analysis.',
      'Raised SLA compliance by 18% across provider operations.'], true)],
    projects: [], education: [{ degree: 'M.S.', school: 'Uni', dates: '2018 - 2020' }],
    skills: skills(['SQL', 'Power BI', 'Python']),
  }
  const s = scoreResume(pctHeavy, { now: NOW })
  assert.ok(s.trustPenalties.some((p) => p.type === 'percent_without_baseline'))
  assert.ok(s.trustAdjustedScore < s.checklistScore - 5,
    `${s.checklistScore} -> ${s.trustAdjustedScore}`)
  assert.ok(s.ladder <= s.checklistLadder)
})
check('trust penalty: summary daava bina bullet saboot + pipeline owner', () => {
  const s = scoreResume({
    ...noNumberCurrent,
    summary: 'Healthcare Data Analyst skilled in SQL, Snowflake and Databricks for claims analytics.',
  }, { now: NOW })
  assert.ok(s.trustPenalties.some((p) => p.type === 'summary_claim_unproven' && p.owner === 'pipeline'))
  assert.ok(s.pipelineFaults.some((f) => f.type === 'summary_claim_unproven'))
})
check('cap: core tool sirf wall mein = max 7.5', () => {
  const s = scoreResume(noNumberCurrent, { now: NOW,
    jdLabels: ['SQL', 'Snowflake', 'Databricks', 'Tableau', 'HEDIS', 'HIPAA', 'Redshift', 'QuickSight'] })
  assert.ok(s.coverage.wallOnly.length >= 3)
  assert.ok(s.caps.some((c) => c.type === 'core_tool_wall_only' && c.cap === 7.5))
})
check('fault list v1 shape, pipeline/candidate alag, exact quote', () => {
  const s = scoreResume(noNumberCurrent, { now: NOW })
  assert.equal(s.faultList.schema, 'dynamic-fault-list/v1')
  assert.ok(s.faultList.faults.every((f) => f.rank >= 1 && f.evidence && f.whyItMatters && f.fixOrQuestion))
  assert.ok(s.faultList.faults.every((f) => ['pipeline', 'candidate'].includes(f.owner)))
  assert.equal(s.faultList.summary.pipelineOwned, s.pipelineFaults.length)
  assert.equal(s.faultList.summary.candidateOwned, s.candidateFaults.length)
  assert.ok(!JSON.stringify(s.faultList).match(/intern\/part-time label|labelling them/i))
})

console.log('== before/after + improvement loop ==')
const wrapHeadline = {
  headline: 'Healthcare Business Analyst | Medicaid & Medicare | Claims, Prior Authorization & UAT | SQL | Power BI',
  summary: 'Healthcare Business Analyst with 8 years of experience across Medicaid and Medicare claims, skilled in SQL, Power BI and Snowflake.',
  experiences: [exp('Healthcare Business Analyst', 'PayerCo', 'Feb 2024 - Present', [
    'Translate Medicaid business needs into specifications for 12+ claims system changes.',
    'Coordinate UAT with 150+ test scenarios in Azure DevOps for claims releases.',
    'Examine claims cost drivers in SQL, identifying $1.5M in cost-containment opportunities.',
    'Build Power BI dashboards for SLA performance, saving 20 hours each month.'], true)],
  projects: [], education: [{ degree: 'M.S.', school: 'Uni', dates: 'Dec 2022 - Aug 2024' }],
  skills: skills(['SQL', 'Power BI', 'Snowflake', 'Medicaid', 'Medicare', 'UAT']),
}
check('before/after table area-wise sudhaar gin kar', () => {
  const { resume: after } = polishResume(structuredClone(wrapHeadline))
  const cmp = compareBeforeAfter(wrapHeadline, after, { now: NOW, jdLabels: ['SQL', 'Power BI', 'Medicaid', 'UAT'] })
  assert.ok(cmp.table.includes('| Area | Max | Before (raw) | After (pipeline) | Improvement |'))
  assert.ok(cmp.table.includes('Trust-adjusted'))
  assert.equal(cmp.rows.length, 10)
  assert.ok(after.headline.length <= 100, after.headline)
  assert.ok(!/Snowflake/.test(after.summary), after.summary)
  assert.ok(!/8 years/.test(after.summary), after.summary)
})
check('loop: pipeline fault fix + re-score, candidate fact prep mein', () => {
  const loop = runImprovementLoop(structuredClone(noNumberCurrent),
    { now: NOW, jdLabels: ['SQL', 'Python', 'Power BI', 'HEDIS', 'HIPAA'] })
  assert.ok(loop.rounds.length >= 1)
  assert.ok(loop.candidatePrepVerify.some((f) => f.type === 'current_role_no_results'))
  assert.ok(loop.caps.some((c) => c.cap === 7))
  assert.ok(loop.beforeAfter.table.includes('Checklist total'))
})
check('loop USP guard: coverage girane wala fix reject', () => {
  const loop = runImprovementLoop(structuredClone(wrapHeadline), {
    now: NOW, jdLabels: ['SQL', 'Power BI', 'Medicaid'],
    fixPipelineFaults: (res) => ({ resume: { ...res, skills: [], summary: 'Analyst.', headline: 'Analyst', experiences: res.experiences.map((e) => ({ ...e, bullets: [] })) }, changes: ['sab hata diya'] }),
  })
  assert.equal(loop.stoppedReason, 'usp-guard-coverage-drop')
  assert.deepEqual(loop.finalResume.skills.length, wrapHeadline.skills.length)
})

console.log('== profile-driven polish ==')
check('bullet budget: purana role current se zyada nahi', () => {
  assert.ok(bulletBudgetForRole({ months: 40, isRecent: false, recentBulletCount: 3 }) <= 3)
  assert.equal(bulletBudgetForRole({ months: 6, isRecent: false, recentBulletCount: 8 }), 6)
  assert.equal(bulletBudgetForRole({ months: 14, isRecent: false, recentBulletCount: 8 }), 7)
})
check('summary dump rewrite supply-chain template nahi banta', () => {
  const banking = {
    headline: 'Full Stack Developer | React | Node.js',
    summary: 'Developer. Core stack: React, Node.js, Kubernetes, AWS, GraphQL.',
    experiences: [exp('Developer', 'BankCo', 'Jan 2023 - Present', [
      'Built React banking dashboard for 50,000+ customers, cutting load time by 30%.',
      'Built Node.js payments microservices with Docker.'], true)],
    projects: [], education: [{ degree: 'B.S. CS', school: 'Uni', dates: '2015 - 2019' }],
    skills: skills(['React', 'Node.js', 'Docker', 'Kubernetes', 'AWS']),
  }
  const { resume } = polishResume(structuredClone(banking))
  assert.ok(!/supply-chain|SKU|Snowflake \(dbt\)|UIC/i.test(resume.summary), resume.summary)
  assert.ok(/banking|software/i.test(resume.summary), resume.summary)
  assert.ok(!/Kubernetes|AWS/.test(resume.summary), resume.summary)
})
check('fresher summary: years daava nahi, project aage', () => {
  const fresher = {
    headline: 'Data Analyst | SQL | Python | Tableau | Excel',
    summary: 'Analyst. Core stack: SQL, Python, Tableau, Excel.',
    experiences: [],
    projects: [{ title: 'Sales Dashboard (Personal Project)', techStack: 'SQL • Tableau',
      bullets: [{ text: 'Built Tableau dashboard on 10,000 sales records with SQL.' }] }],
    education: [{ degree: 'BCA', school: 'Uni', dates: '2022 - 2025' }],
    skills: skills(['SQL', 'Python', 'Tableau', 'Excel']),
  }
  const { resume } = polishResume(structuredClone(fresher))
  assert.ok(!/\d+\+? years/.test(resume.summary), resume.summary)
  assert.ok(/Sales Dashboard/.test(resume.summary), resume.summary)
  const toolSegs = resume.headline.split('|').length - 1
  assert.ok(toolSegs <= 3, resume.headline)
})

console.log(`\nverify_dynamic_pipeline: ${passed} pass, ${failed} fail`)
process.exit(failed ? 1 : 0)
