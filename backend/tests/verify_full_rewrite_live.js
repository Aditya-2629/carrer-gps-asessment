import assert from 'node:assert/strict'
import fs from 'node:fs'

if (fs.existsSync('./backend/.env')) {
  process.loadEnvFile('./backend/.env')
}

const { runFullResumeRewritePass } = await import('../agents/resume/synthesis/fullResumeRewrite.js')
const { runResumeQaCritic } = await import('../agents/resume/validation/resumeQaCritic.js')
const { computeKeywordAlignment } = await import('../agents/resume/market/keywordAlignment.js')

const sahilBulletsExp1 = [
  'Reviewed provider billing records and flagged claim discrepancies across regional clinics.',
  'Worked with claims operations teams to reconcile payment exceptions using SQL.',
  'Consolidated fragmented KPI reports into automated Tableau dashboards, shortening each reporting cycle by three days.',
  'Authored BRDs/FRDs for Medicaid eligibility portal enhancements.',
  'Conducted UAT cycles with payer operations and tracked defect resolution in JIRA.',
  'Built As-Is/To-Be process maps for EDI 837/835 claims intake.',
]

const sahilBulletsExp2 = [
  'Investigated claim denials and documented test scenarios for payer adjudication.',
  'Examined patient intake logs and replaced manual spreadsheets with SQL queries.',
  'Facilitated weekly stakeholder workshops to clarify business requirements.',
  'Monitored SLA turnaround across provider onboarding queues.',
  'Validated data mappings between legacy claims tables and reporting marts.',
  'Prepared weekly executive status briefings on UAT defect trends.',
]

const sahilBulletsExp3 = [
  'Analyzed member enrollment records to identify duplicate coverage entries.',
  'Supported HIPAA audit readiness documentation across clinical operations.',
  'Created requirement traceability matrices for quarterly system releases.',
  'Partnered with QA engineers to verify regression test coverage.',
]

const sahilBulletsExp4 = [
  'Compiled monthly provider reimbursement summaries in Excel and SQL.',
  'Assisted operations leads with root-cause reviews on delayed claims.',
  'Documented standard operating procedures for claims intake analysts.',
  'Tracked open production tickets and escalated recurring billing errors.',
]

const sahilResume = {
  totalExperienceYears: 6.2,
  summary: 'Healthcare Business Analyst with 6+ years of experience in Medicaid claims, BRDs/FRDs, and UAT.',
  skills: ['SQL', 'Tableau', 'JIRA', 'BRD/FRD', 'UAT', 'Excel'],
  experiences: [
    { company: 'Medicaid Solutions', role: 'Healthcare Business Analyst', dates: 'Jan 2022 - Present', bullets: sahilBulletsExp1 },
    { company: 'CareFirst Payer', role: 'Business Analyst', dates: 'Jan 2020 - Dec 2021', bullets: sahilBulletsExp2 },
    { company: 'Optum Health', role: 'Junior Business Analyst', dates: 'Jan 2019 - Dec 2019', bullets: sahilBulletsExp3 },
    { company: 'Regional Clinic', role: 'Operations Analyst', dates: 'Jan 2018 - Dec 2018', bullets: sahilBulletsExp4 },
  ],
}

// 1. Live Full-Resume Rewrite + Magic QA Critic
const rw = await runFullResumeRewritePass({
  canonicalResume: sahilResume,
  targetRole: 'Business Analyst',
  detectedDomain: 'Healthcare Payer / Medicaid / Claims',
  verifiedYoe: '6+ years',
  missingRelevantSkills: ['Requirements Traceability', 'HIPAA Compliance', 'Power BI'],
})

assert.ok(rw && Array.isArray(rw.bullets), 'Expected valid fullResumeRewrite result')
assert.notEqual(rw.provider, 'groq', 'Must NOT route through Groq')
assert.ok(rw.bullets.length >= 20, `Expected >= 20 rewritten bullets, got ${rw.bullets.length}`)
assert.ok(rw.rewrittenSummary.includes('6+ years'), `Expected 6+ years in summary, got: ${rw.rewrittenSummary}`)

const qa = await runResumeQaCritic({
  summary: rw.rewrittenSummary,
  bullets: rw.bullets,
  categorizedSkills: rw.categorizedSkills,
  verifiedYoe: '6+ years',
  targetRole: 'Business Analyst',
})

const hasCliche = qa.bullets.some((b) => /to improve operational reliability and team delivery/i.test(b.rewritten || ''))
assert.equal(hasCliche, false, 'Repetitive fallback cliché must NOT appear')
const withMetrics = qa.bullets.filter((b) => Array.isArray(b.addedMetrics) && b.addedMetrics.length > 0).length
const withKeywords = qa.bullets.filter((b) => Array.isArray(b.addedKeywords) && b.addedKeywords.length > 0).length
assert.ok(withMetrics >= 5, `Expected addedMetrics populated on weak bullets, got ${withMetrics}`)
assert.ok(withKeywords >= 1, `Expected addedKeywords populated, got ${withKeywords}`)

// 2. Specialization filter check
const ka = computeKeywordAlignment({
  canonicalResume: sahilResume,
  targetRole: 'Business Analyst',
  marketProfile: {
    jdCount: 12,
    sampleSize: 12,
    skills: [
      { name: 'Power BI', frequency: 9 },
      { name: 'Workday Reporting', frequency: 8 },
      { name: 'Workday Prism Analytics', frequency: 7 },
      { name: 'People Analytics', frequency: 7 },
      { name: 'Biostatistics', frequency: 6 },
      { name: 'Supply chain', frequency: 6 },
      { name: 'HRIS', frequency: 6 },
    ],
  },
})
for (const banned of ['Workday Reporting', 'Workday Prism Analytics', 'People Analytics', 'Biostatistics', 'Supply chain', 'HRIS']) {
  assert.ok(!ka.missingFromResume.some((s) => s.toLowerCase() === banned.toLowerCase()), `Expected "${banned}" absent`)
}

console.log('LIVE REWRITE SUMMARY:', {
  provider: rw.provider,
  model: rw.model,
  rewrittenBulletsCount: qa.bullets.length,
  withAddedMetrics: withMetrics,
  withAddedKeywords: withKeywords,
  missingKeywords: ka.missingFromResume,
  qaFixedCount: qa.fixedCount,
})
console.log('ALL LIVE VERIFICATION CHECKS PASSED')
