import assert from 'node:assert/strict'
import { toPresentTense } from '../agents/resume/signals/patterns.js'
import { computeWritingQualityAudit } from '../agents/resume/signals/precomputedSignals.js'
import { computeKeywordAlignment } from '../agents/resume/market/keywordAlignment.js'
import { buildFivePartPlaybookRewrite, generateDeterministicRewrite } from '../agents/resume/scoring/resumeScorecard.js'
import { generateAtsResumeDocx } from '../utils/resumeDocxGenerator.js'
import { ResumeNormalizer } from '../agents/resume/resumeAgent.normalizer.js'
import { TASK_MODEL_ROUTING } from '../ai/gateway/llmGateway.js'
import { getModel } from '../ai/config/modelRegistry.js'
import { extractAddedMetrics, extractAddedKeywords } from '../agents/resume/synthesis/fullResumeRewrite.js'

// 1. Zero verb-stemming corruption
assert.equal(toPresentTense('Investigated'), 'Investigate')
assert.equal(toPresentTense('Examined'), 'Examine')
assert.equal(toPresentTense('Replaced'), 'Replace')
assert.equal(toPresentTense('Compared'), 'Compare')
assert.equal(toPresentTense('Reviewed'), 'Review')
console.log('✓ 1. Zero verb-stemming corruption passed')

// 2. Summary extraction with trailing colon
const segmented = ResumeNormalizer.segmentSections([
  'SAHIL KAUSHIK',
  'sahil@example.com | (555) 123-4567',
  'PROFESSIONAL SUMMARY:',
  'Healthcare Business Analyst with 6+ years of Medicaid claims and UAT experience.',
  'EXPERIENCE',
  'HealthTech Corp | Senior BA | Jan 2022 - Present',
])
assert.ok(segmented.summary.length > 0 && segmented.summary[0].includes('Medicaid claims'), 'Expected summary extracted')
console.log('✓ 2. Summary extraction passed')

// 3. Keyword Alignment equivalence + Healthcare domain filtering
const sahilResume = {
  totalExperienceYears: 6.2,
  summary: 'Healthcare Business Analyst with 6+ years in Medicaid claims, BRDs/FRDs, and UAT.',
  skills: ['SQL', 'Tableau', 'JIRA', 'BRD', 'FRD', 'Requirements Gathering'],
  experiences: [
    {
      company: 'Medicaid Solutions',
      role: 'Healthcare Business Analyst',
      dates: 'Jan 2022 - Present',
      bullets: [
        'Authored BRDs/FRDs and maintained a requirements traceability matrix across 4 Medicaid claims modules.',
        'Created As-Is/To-Be maps and led root-cause reviews to resolve EDI 837 claim rejections.',
        'Captured requirements and clarified requirements with clinical stakeholders for UAT sign-off.',
        'Consolidated fragmented KPI reports into Tableau dashboards, shortening each reporting cycle by three days.',
      ],
    },
    {
      company: 'CareFirst Payer',
      role: 'Business Analyst',
      dates: 'Jan 2020 - Dec 2021',
      bullets: [
        'Reviewed provider billing records and flagged claim discrepancies across regional clinics.',
        'Worked with claims operations teams to reconcile payment exceptions using SQL.',
      ],
    },
    {
      company: 'Optum Health',
      role: 'Junior Business Analyst',
      dates: 'Jan 2019 - Dec 2019',
      bullets: ['Investigated claim denials and documented UAT test scripts in JIRA.'],
    },
    {
      company: 'Regional Clinic',
      role: 'Operations Analyst',
      dates: 'Jan 2018 - Dec 2018',
      bullets: ['Examined patient intake logs and replaced manual spreadsheets with SQL queries.'],
    },
  ],
  projects: [
    {
      name: 'Medicaid Claims Audit Tracker',
      technologies: ['SQL', 'Tableau'],
      bullets: ['Built automated SQL reconciliation checks to surface billing anomalies.'],
    },
  ],
  education: [{ degree: 'B.S. Health Informatics', school: 'State University', dates: '2017' }],
  certifications: ['CBAP', 'SQL Data Analytics'],
}

const ka = computeKeywordAlignment({
  canonicalResume: sahilResume,
  targetRole: 'Business Analyst',
  marketProfile: {
    jdCount: 12,
    sampleSize: 12,
    skills: [
      { name: 'BRD', frequency: 10 },
      { name: 'FRD', frequency: 9 },
      { name: 'As-Is/To-Be process mapping', frequency: 8 },
      { name: 'Gap and root-cause analysis', frequency: 8 },
      { name: 'Requirements traceability', frequency: 8 },
      { name: 'Requirements Gathering', frequency: 9 },
      { name: 'Workday', frequency: 6 },
      { name: 'HRIS', frequency: 6 },
      { name: 'Supply chain', frequency: 5 },
      { name: 'Alteryx', frequency: 5 },
      { name: 'SAS', frequency: 5 },
      { name: 'Power BI', frequency: 7 },
    ],
  },
})

for (const expectedProven of ['BRD', 'FRD', 'As-Is/To-Be process mapping', 'Gap and root-cause analysis', 'Requirements traceability', 'Requirements Gathering']) {
  assert.ok(
    ka.matchedInExperience.some((s) => s.toLowerCase() === expectedProven.toLowerCase()),
    `Expected "${expectedProven}" in matchedInExperience, got: ${JSON.stringify(ka.matchedInExperience)}`
  )
}
for (const bannedCrossDomain of ['Workday', 'HRIS', 'Supply chain', 'Alteryx', 'SAS']) {
  assert.ok(
    !ka.missingFromResume.some((s) => s.toLowerCase() === bannedCrossDomain.toLowerCase()),
    `Irrelevant cross-domain tool "${bannedCrossDomain}" leaked into missingFromResume`
  )
}
assert.equal(ka.missingKeywordsNote, 'Only add these if you have actually used them in your work.')
console.log('✓ 3. Keyword Alignment equivalence & Healthcare domain filtering passed')

// 4. STAR check across ALL 27 bullets (even when bulletSignalsList only has 3 items)
const bullets27 = Array.from({ length: 27 }, (_, i) =>
  i < 10
    ? `Automated claim audit checks using SQL, reducing manual errors by ${10 + i}% across regional clinics.`
    : `Reviewed provider claim batch #${i + 1} for compliance.`
)
const wq = computeWritingQualityAudit(
  {
    experiences: [{ company: 'TestCo', role: 'BA', dates: '2020 - 2024', bullets: bullets27.slice(0, 22) }],
    projects: [{ name: 'Proj', bullets: bullets27.slice(22) }],
  },
  [
    { bulletId: 'exp_0_b0', text: bullets27[0] },
    { bulletId: 'exp_0_b1', text: bullets27[1] },
    { bulletId: 'exp_0_b2', text: bullets27[2] },
  ]
)
assert.equal(wq.starMethodAudit.totalBullets, 27, `Expected 27 bullets audited, got ${wq.starMethodAudit.totalBullets}`)
assert.ok(wq.starMethodAudit.compliantCount >= 10, `Expected >= 10 STAR compliant bullets, got ${wq.starMethodAudit.compliantCount}`)
console.log('✓ 4. STAR check across all 27 bullets passed')

// 5. No static metric injection or broken "Automate partner" / "Review" grammar
const rwWorked = buildFivePartPlaybookRewrite('Worked with claims operations teams to reconcile payment exceptions using SQL.', { targetRole: 'Business Analyst', isCurrentRole: false })
const rwReviewed = buildFivePartPlaybookRewrite('Reviewed provider billing records and flagged claim discrepancies.', { targetRole: 'Business Analyst', isCurrentRole: false })
const rwDet = generateDeterministicRewrite('Worked with claims operations teams to reconcile payment exceptions using SQL.', null, false, 'Business Analyst')
assert.ok(!/automate\s+partner/i.test(rwWorked) && !/automate\s+partner/i.test(rwDet), 'Must never output Automate partner')
assert.ok(/^Partnered with\b/.test(rwWorked) && /^Partnered with\b/.test(rwDet), `Expected Partnered with, got: ${rwWorked} / ${rwDet}`)
assert.ok(/^Reviewed\b/.test(rwReviewed), `Expected Reviewed, got: ${rwReviewed}`)
assert.ok(!/by 35%|by 24%|campaign conversion|batch data ingestion/i.test(rwWorked + rwReviewed + rwDet), 'Must never inject static fake metrics')
console.log('✓ 5. Zero Automate partner / Review typos / static fake metrics passed')

// 6. Full untruncated DOCX generation with 27+ bullets + Summary + Categorized Skills
const expWith27Bullets = [
  { company: 'Medicaid Solutions', role: 'Healthcare Business Analyst', dates: 'Jan 2022 - Present', bullets: bullets27.slice(0, 10) },
  { company: 'CareFirst Payer', role: 'Business Analyst', dates: 'Jan 2020 - Dec 2021', bullets: bullets27.slice(10, 18) },
  { company: 'Optum Health', role: 'Junior Business Analyst', dates: 'Jan 2019 - Dec 2019', bullets: bullets27.slice(18, 22) },
  { company: 'Regional Clinic', role: 'Operations Analyst', dates: 'Jan 2018 - Dec 2018', bullets: sahilResume.experiences[3].bullets },
]
const docxBuf = await generateAtsResumeDocx({
  candidateName: 'Sahil Kaushik',
  targetRole: 'Business Analyst',
  summaryText: sahilResume.summary,
  experiences: expWith27Bullets,
  projects: [{ name: 'Medicaid Claims Audit Tracker', technologies: ['SQL', 'Tableau'], bullets: bullets27.slice(22) }],
  skills: {
    'Business Analysis': ['BRD/FRD', 'As-Is/To-Be Mapping', 'Requirements Traceability'],
    'Healthcare Payer': ['Medicaid Claims', 'EDI 837/835', 'HIPAA'],
    'Data & Reporting': ['SQL', 'Tableau'],
    'Tools & Governance': ['JIRA', 'UAT'],
  },
  education: sahilResume.education,
  certifications: sahilResume.certifications,
})
assert.ok(Buffer.isBuffer(docxBuf) && docxBuf.length > 8000, 'Expected valid non-empty 27+ bullet DOCX buffer')
console.log('✓ 6. Full untruncated 27+ bullet DOCX buffer generated:', docxBuf.length, 'bytes')

// 7. Primary resume routing skips Groq (uses OpenRouter/Gemini)
for (const taskKey of ['resume_analysis', 'resume_synthesis', 'full_resume_rewrite', 'bullet_rewrites']) {
  const modelId = TASK_MODEL_ROUTING[taskKey]
  const meta = getModel(modelId)
  assert.equal(meta?.provider, 'openrouter', `Expected ${taskKey} (${modelId}) to route via openrouter, got ${meta?.provider}`)
}
console.log('✓ 7. Primary resume routing skips Groq (all OpenRouter)')

// 8. addedMetrics & addedKeywords extraction
const origSample = 'Reviewed provider billing records and flagged claim discrepancies.'
const rwSample = 'Reviewed provider billing records using Requirements traceability and triaged 40+ UAT defects across 3 release cycles.'
const addedM = extractAddedMetrics(origSample, rwSample)
const addedK = extractAddedKeywords(origSample, rwSample, ['Requirements traceability', 'SQL'])
assert.ok(addedM.some((m) => /40\+ UAT defects/i.test(m)), `Expected 40+ UAT defects in ${JSON.stringify(addedM)}`)
assert.ok(addedM.some((m) => /3 release cycles/i.test(m)), `Expected 3 release cycles in ${JSON.stringify(addedM)}`)
assert.deepEqual(addedK, ['Requirements traceability'])
console.log('✓ 8. addedMetrics & addedKeywords extraction passed')

console.log('ALL SAHIL FULL-RESUME VERIFICATION TESTS PASSED')
