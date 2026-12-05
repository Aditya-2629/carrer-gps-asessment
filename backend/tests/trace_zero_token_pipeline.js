import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { llmGateway } from '../ai/gateway/llmGateway.js'
import { runFullResumeRewritePass } from '../agents/resume/synthesis/fullResumeRewrite.js'
import { runResumeQaCritic } from '../agents/resume/validation/resumeQaCritic.js'
import { executeModeC } from '../agents/resume/orchestration/modeC_hybrid.js'
import { computeScorecard } from '../agents/resume/scoring/resumeScorecard.js'
import { computeKeywordAlignment } from '../agents/resume/market/keywordAlignment.js'
import { redactReportForTeaser } from '../utils/teaserRedactor.js'
import { buildCandidateResumeDocx } from '../services/docxResumeService.js'

const sahilBullets = [
  'Reviewed provider billing records and flagged claim discrepancies across regional clinics.',
  'Worked with claims operations teams to reconcile payment exceptions using SQL.',
  'Consolidated fragmented KPI reports into automated Tableau dashboards, shortening each reporting cycle by three days.',
  'Authored BRDs/FRDs for Medicaid eligibility portal enhancements.',
  'Conducted UAT cycles with payer operations and tracked defect resolution in JIRA.',
  'Built As-Is/To-Be process maps for EDI 837/835 claims intake.',
  'Investigated claim denials and documented test scenarios for payer adjudication.',
  'Examined patient intake logs and replaced manual spreadsheets with SQL queries.',
  'Facilitated weekly stakeholder workshops to clarify business requirements.',
  'Monitored SLA turnaround across provider onboarding queues.',
  'Validated data mappings between legacy claims tables and reporting marts.',
  'Prepared weekly executive status briefings on UAT defect trends.',
  'Analyzed member enrollment records to identify duplicate coverage entries.',
  'Supported HIPAA audit readiness documentation across clinical operations.',
  'Created requirement traceability matrices for quarterly system releases.',
  'Partnered with QA engineers to verify regression test coverage.',
  'Compiled monthly provider reimbursement summaries in Excel and SQL.',
  'Assisted operations leads with root-cause reviews on delayed claims.',
  'Documented standard operating procedures for claims intake analysts.',
  'Tracked open production tickets and escalated recurring billing errors.',
]

const sahilResume = {
  totalExperienceYears: 6.2,
  candidate: { name: 'Sahil Kaushik', targetRole: 'Business Analyst', totalExperienceYears: 6.2 },
  summary: 'Healthcare Business Analyst with 6+ years of experience in Medicaid claims, BRDs/FRDs, and UAT.',
  skills: ['SQL', 'Tableau', 'JIRA', 'BRD/FRD', 'UAT', 'Excel'],
  experiences: [
    { company: 'Medicaid Solutions', role: 'Healthcare Business Analyst', dates: 'Jan 2022 - Present', bullets: sahilBullets.slice(0, 6) },
    { company: 'CareFirst Payer', role: 'Business Analyst', dates: 'Jan 2020 - Dec 2021', bullets: sahilBullets.slice(6, 12) },
    { company: 'Optum Health', role: 'Junior Business Analyst', dates: 'Jan 2019 - Dec 2019', bullets: sahilBullets.slice(12, 16) },
    { company: 'Regional Clinic', role: 'Operations Analyst', dates: 'Jan 2018 - Dec 2018', bullets: sahilBullets.slice(16, 20) },
  ],
}

const bulletIds = [
  ...Array.from({ length: 6 }, (_, i) => `experience_0_b${i}`),
  ...Array.from({ length: 6 }, (_, i) => `experience_1_b${i}`),
  ...Array.from({ length: 4 }, (_, i) => `experience_2_b${i}`),
  ...Array.from({ length: 4 }, (_, i) => `experience_3_b${i}`),
]

const mockRewrittenBullets = [
  ...sahilBullets.map((orig, i) => ({
    bulletId: bulletIds[i],
    roleTitle: i < 6 ? 'Healthcare Business Analyst' : i < 12 ? 'Business Analyst' : i < 16 ? 'Junior Business Analyst' : 'Operations Analyst',
    company: i < 6 ? 'Medicaid Solutions' : i < 12 ? 'CareFirst Payer' : i < 16 ? 'Optum Health' : 'Regional Clinic',
    original: orig,
    rewritten: `Streamlined Medicaid claims workflow #${i + 1} with Requirements Traceability and Power BI, cutting cycle time by ${10 + i}% across ${15 + i} clinics.`,
    isNewAdded: false,
    addedMetrics: [`${10 + i}%`, `${15 + i} clinics`],
    addedKeywords: ['Requirements Traceability', 'Power BI'],
    focusNote: 'Added domain metric and woven target keywords.',
  })),
  {
    bulletId: 'new_added_medicaid_1',
    roleTitle: 'Healthcare Business Analyst',
    company: 'Medicaid Solutions',
    original: '',
    rewritten: 'Established HIPAA Compliance audit dashboards in Power BI, avoiding $85K in annual compliance penalties.',
    isNewAdded: true,
    addedMetrics: ['$85K'],
    addedKeywords: ['HIPAA Compliance', 'Power BI'],
    focusNote: 'New bullet added to cover HIPAA Compliance and Power BI.',
  },
]

const mockSummary = 'Healthcare Business Analyst with 6+ years of experience optimizing Medicaid claims, BRDs/FRDs, and UAT with SQL, Tableau, and Power BI.'
const mockCategorizedSkills = {
  'Business Analysis': ['BRD/FRD', 'Requirements Traceability', 'UAT'],
  'Healthcare Payer': ['Medicaid Claims', 'EDI 837/835', 'HIPAA Compliance'],
  'Data & Reporting': ['SQL', 'Tableau', 'Power BI', 'Excel'],
  'Tools & Governance': ['JIRA'],
}

// 0-token mock of llmGateway.generate
llmGateway.generate = async ({ purpose }) => {
  if (purpose === 'full_resume_rewrite') {
    return {
      provider: 'mock-openrouter',
      actualModel: 'google/gemini-3.5-flash',
      tokens: { prompt: 0, completion: 0, total: 0 },
      text: JSON.stringify({
        rewrittenSummary: mockSummary,
        categorizedSkills: mockCategorizedSkills,
        humanRecruiterDiagnosis: [
          {
            severity: 'high',
            area: 'Domain & Metrics',
            finding: 'Medicaid Solutions (Jan 2022 - Present) and CareFirst Payer (Jan 2020 - Dec 2021) lack quantified claims volume.',
            whyRecruitersCare: 'Healthcare payer recruiters screen for claims scale and EDI/HIPAA scope in the first 6 seconds.',
            exactFix: 'Add exact weekly or monthly Medicaid claims volume and EDI 837/835 defect counts.',
          },
        ],
        bullets: mockRewrittenBullets,
      }),
    }
  }
  if (purpose === 'resume_qa_critic') {
    return {
      provider: 'mock-openrouter',
      actualModel: 'google/gemini-3.5-flash',
      tokens: { prompt: 0, completion: 0, total: 0 },
      text: JSON.stringify({ fixedSummary: '', bulletFixes: [], issuesFixed: [] }),
    }
  }
  // Mode C main synthesis mock
  return {
    provider: 'mock-openrouter',
    actualModel: 'google/gemini-3.5-flash',
    tokens: { prompt: 0, completion: 0, total: 0 },
    text: JSON.stringify({
      candidateSnapshot: { name: 'Sahil Kaushik', targetRole: 'Business Analyst', totalExperienceYears: 6.2 },
      summaryOptimization: {
        status: 'needs_rewrite',
        originalSummary: sahilResume.summary,
        currentSummary: sahilResume.summary,
        rewrittenSummary: mockSummary,
      },
      overallReview: { summary: 'Strong Medicaid claims background with 6+ years of experience.' },
      issues: [],
      strengths: [{ title: 'Medicaid Domain Depth', evidence: '6+ years in Medicaid claims and UAT.' }],
      bulletRewrites: [],
    }),
  }
}

const trace = []
const countMetrics = (arr = []) => arr.filter((b) => Array.isArray(b?.addedMetrics) && b.addedMetrics.length > 0).length
const countKeywords = (arr = []) => arr.filter((b) => Array.isArray(b?.addedKeywords) && b.addedKeywords.length > 0).length

// STEP 1: runFullResumeRewritePass + runResumeQaCritic
const step1Rw = await runFullResumeRewritePass({
  canonicalResume: sahilResume,
  targetRole: 'Business Analyst',
  detectedDomain: 'Healthcare Payer / Medicaid / Claims',
  verifiedYoe: '6+ years',
  missingRelevantSkills: ['Requirements Traceability', 'HIPAA Compliance', 'Power BI'],
})
const step1Qa = await runResumeQaCritic({
  summary: step1Rw.rewrittenSummary,
  bullets: step1Rw.bullets,
  categorizedSkills: step1Rw.categorizedSkills,
  verifiedYoe: '6+ years',
  targetRole: 'Business Analyst',
})
trace.push({
  step: '1. FullResumeRewrite + QACritic',
  bulletsLen: step1Qa.bullets.length,
  withMetrics: countMetrics(step1Qa.bullets),
  withKeywords: countKeywords(step1Qa.bullets),
  hasOrigSummary: Boolean(sahilResume.summary),
  has6PlusYoe: step1Qa.summary.includes('6+ years'),
})

// STEP 2: modeC_hybrid (executeModeC) + computeScorecard
const state = {
  canonicalResume: sahilResume,
  targetRole: 'Business Analyst',
  keywordAlignment: computeKeywordAlignment({
    canonicalResume: sahilResume,
    targetRole: 'Business Analyst',
    industryVertical: 'Healthcare Payer',
    marketProfile: {
      jdCount: 12,
      sampleSize: 12,
      skills: [
        { name: 'Power BI', frequency: 9 },
        { name: 'Workday Reporting', frequency: 8 },
        { name: 'Biostatistics', frequency: 6 },
      ],
      domainSkills: {
        'hr-workday': [{ name: 'Workday Reporting', jdCount: 8, pct: 67 }],
        'clinical-trials': [{ name: 'Biostatistics', jdCount: 6, pct: 50 }],
      },
    },
  }),
  signals: { quantification: { totalBullets: 20, quantifiedBullets: 1, density: 0.05 }, bulletSignalsList: [], contactMerge: {} },
}
const modeCRes = await executeModeC({
  canonicalResume: sahilResume,
  state,
  targetRole: 'Business Analyst',
  policy: { model: 'google/gemini-3.5-flash', provider: 'openrouter', temperature: 0.2 },
})
const analysis = modeCRes.analysis || modeCRes
const scorecard = computeScorecard({
  analysis,
  precomputedSignals: state.signals,
  canonicalResume: sahilResume,
  targetRole: 'Business Analyst',
})
trace.push({
  step: '2. modeC_hybrid + Scorecard',
  bulletRewritesLen: analysis.bulletRewrites?.length || 0,
  bulletAuditLen: scorecard.bulletAudit.length,
  withMetrics: countMetrics(scorecard.bulletAudit),
  withKeywords: countKeywords(scorecard.bulletAudit),
  origSummary: analysis.summaryOptimization?.originalSummary?.slice(0, 35) + '...',
  has6PlusYoe: Boolean(analysis.summaryOptimization?.rewrittenSummary?.includes('6+ years')),
})

// STEP 3: reportGeneration assembled payload
const assembledReport = {
  score: scorecard.score,
  bulletRewrites: scorecard.bulletAudit,
  bullet_rewrites: scorecard.bulletAudit,
  dashboard: scorecard,
  resume_agent: {
    ...analysis,
    dashboard: scorecard,
    bulletRewrites: scorecard.bulletAudit,
    keywordAlignment: state.keywordAlignment,
  },
  keywordAlignment: state.keywordAlignment,
  summaryOptimization: analysis.summaryOptimization,
}
trace.push({
  step: '3. reportGeneration assembled',
  bulletRewritesLen: assembledReport.bulletRewrites.length,
  bulletAuditLen: assembledReport.dashboard.bulletAudit.length,
  withMetrics: countMetrics(assembledReport.bulletRewrites),
  withKeywords: countKeywords(assembledReport.bulletRewrites),
  missingKeywords: assembledReport.keywordAlignment.missingFromResume,
})

// STEP 4: teaserRedactor (unlocked & locked)
const unlockedReport = redactReportForTeaser(assembledReport, false)
const lockedReport = redactReportForTeaser(assembledReport, true)
trace.push({
  step: '4a. teaserRedactor (unlocked)',
  bulletRewritesLen: unlockedReport.bulletRewrites.length,
  withMetrics: countMetrics(unlockedReport.bulletRewrites),
  withKeywords: countKeywords(unlockedReport.bulletRewrites),
  hasOrigSummary: Boolean(unlockedReport.resume_agent?.summaryOptimization?.originalSummary),
})
trace.push({
  step: '4b. teaserRedactor (locked)',
  bulletRewritesLen: lockedReport.resume_agent?.dashboard?.bulletAudit?.length || 0,
  withMetrics: countMetrics(lockedReport.resume_agent?.dashboard?.bulletAudit),
  withKeywords: countKeywords(lockedReport.resume_agent?.dashboard?.bulletAudit),
})

// STEP 5: src/lib/api.js normalizeReportData
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' })
let normalized = null
try {
  const { normalizeReportData } = await server.ssrLoadModule('/src/lib/api.js')
  normalized = normalizeReportData(unlockedReport)
} finally {
  await server.close()
}
trace.push({
  step: '5. src/lib/api.js normalize',
  bulletRewritesLen: normalized.bulletRewrites?.length || 0,
  withMetrics: countMetrics(normalized.bulletRewrites),
  withKeywords: countKeywords(normalized.bulletRewrites),
  hasOrigSummary: Boolean(normalized.summaryOptimization?.originalSummary),
  has6PlusYoe: Boolean(normalized.summaryOptimization?.rewrittenSummary?.includes('6+ years')),
})

// STEP 6: docxResumeService
const docxRes = await buildCandidateResumeDocx({
  resume_agent: {
    canonicalResume: sahilResume,
    categorizedSkills: analysis.categorizedSkills || mockCategorizedSkills,
    summaryOptimization: analysis.summaryOptimization,
    dashboard: scorecard,
  },
}, 'updated')
// Note: buildCandidateResumeDocx returns { buffer, filename, version }
trace.push({
  step: '6. docxResumeService',
  docxBytes: docxRes.buffer.length,
  filename: docxRes.filename,
})

console.table(trace)

// Strict Assertions across Steps 1-6
assert.ok(step1Qa.bullets.length >= 20)
assert.ok(countMetrics(scorecard.bulletAudit) >= 15, 'Step 2 withMetrics must be >= 15')

// Zero duplicate bullets across experiences & projects in DOCX sanitization
const { sanitizeAndValidateResume } = await import('../services/resumeValidator.js')
const { sanitizedResume } = sanitizeAndValidateResume(sahilResume, scorecard.bulletAudit)
const renderedBulletTexts = [
  ...(sanitizedResume.experiences || []).flatMap((e) => (e.bullets || []).map((b) => (typeof b === 'string' ? b : b?.text || '').trim().toLowerCase())),
  ...(sanitizedResume.projects || []).flatMap((p) => (p.bullets || []).map((b) => (typeof b === 'string' ? b : b?.text || '').trim().toLowerCase())),
].filter(Boolean)
assert.equal(new Set(renderedBulletTexts).size, renderedBulletTexts.length, 'Expected zero duplicate bullets across experiences and projects')

// Verify 60-JD bucket auto-tiering & <5% Bonus noise exclusion
const { computeMarketSkillTier } = await import('../agents/resume/market/keywordAlignment.js')
assert.equal(computeMarketSkillTier(32, 60, 'Core', true), 'Core')
assert.equal(computeMarketSkillTier(4, 60, 'Core', true), 'Supporting')
assert.equal(computeMarketSkillTier(1, 60, 'Core', true), 'Bonus')
const ka60 = computeKeywordAlignment({
  canonicalResume: { summary: 'Data Analyst using SQL.', experience: [{ company: 'Acme', role: 'Analyst', bullets: ['Built SQL pipelines.'] }], skills: ['SQL'] },
  targetRole: 'Data Analyst',
  marketProfile: {
    sampleSize: 60,
    skills: [
      { name: 'SQL', count: 55, percentage: 92, category: 'Core' },
      { name: 'Python', count: 32, percentage: 53, category: 'Core' },
      { name: 'Tableau', count: 4, percentage: 7, category: 'Core' },
      { name: 'Rust', count: 1, percentage: 2, category: 'Core' },
      { name: 'usd', count: 1, percentage: 2, category: 'Core' },
    ],
  },
})
assert.ok(!ka60.missingFromResume.includes('Rust'), 'Expected 2% Bonus skill excluded from missingFromResume')
assert.ok(!ka60.missingFromResume.includes('usd'), 'Expected generic noise excluded from missingFromResume')
assert.equal(ka60.totalTargetKeywords, 3, 'Expected only Core + Supporting (3 skills) in matchRate denominator')

// Verify 14-point checklist never reports "0 of 0 bullets" or "Average 0 words"
const checklistJson = JSON.stringify(scorecard.checks || [])
assert.ok(!checklistJson.includes('0 of 0 bullets'), 'Checklist must not report 0 of 0 bullets')
assert.ok(!checklistJson.includes('Average 0 words'), 'Checklist must not report Average 0 words')
assert.ok(!checklistJson.includes('1-Page discipline'), 'Checklist must use Zero fluff & concise phrasing')
assert.ok(countKeywords(scorecard.bulletAudit) >= 15, 'Step 2 withKeywords must be >= 15')
assert.ok(countMetrics(assembledReport.bulletRewrites) >= 15, 'Step 3 withMetrics must be >= 15')
assert.ok(countMetrics(normalized.bulletRewrites) >= 15, 'Step 5 withMetrics must be >= 15')
assert.ok(countKeywords(normalized.bulletRewrites) >= 15, 'Step 5 withKeywords must be >= 15')
assert.ok(normalized.summaryOptimization?.originalSummary?.includes('Medicaid claims'), 'originalSummary must be present')
assert.ok(normalized.summaryOptimization?.rewrittenSummary?.includes('6+ years'), 'rewrittenSummary must say 6+ years')
assert.ok(!state.keywordAlignment.missingFromResume.some((s) => /workday|biostatistics/i.test(s)), 'Workday/Biostatistics must be absent')
assert.ok(docxRes.buffer.length > 8000, 'DOCX buffer must be valid')

// Verify zero skills from canonicalResume.skills are lost in categorizedSkills
const allCategorizedFlat = Object.values(step1Qa.categorizedSkills || {}).flat().map((s) => String(s).toLowerCase())
for (const origSkill of sahilResume.skills) {
  assert.ok(
    allCategorizedFlat.some((s) => s === origSkill.toLowerCase() || s.includes(origSkill.toLowerCase()) || origSkill.toLowerCase().includes(s)),
    `Expected original skill "${origSkill}" to be preserved in categorizedSkills`
  )
}
// Verify zero categories in categorizedSkills have only 1 item
for (const [cat, items] of Object.entries(step1Qa.categorizedSkills || {})) {
  assert.ok(Array.isArray(items) && items.length > 1, `Expected category "${cat}" to have > 1 item (got ${items?.length})`)
}
// Verify zero bullets end with ", and <Keyword>." tail-stuffing
for (const bText of renderedBulletTexts) {
  assert.ok(!/,\s+and\s+(?:data visualization|power bi|tableau|sql|jira|uat)\.?$/i.test(bText), `Unexpected tail-append stuffing in bullet: "${bText}"`)
}

// Verify domain-scoped bucket resolution & Apify specialization query builder
const { detectCandidateDomainSlug, normalizeRoleTaxonomy, hasWordToken } = await import('../agents/resume/market/marketBucketResolver.js')
assert.equal(hasWordToken('building enterprise suite', 'ui'), false, 'ui must not match build/suite')
assert.equal(hasWordToken('capital capabilities', 'api'), false, 'api must not match capital/capabilities')
assert.equal(hasWordToken('backend c++ and c# services', 'c++'), true, 'c++ must match')
assert.equal(hasWordToken('backend c++ and c# services', 'c#'), true, 'c# must match')
const fsTax = normalizeRoleTaxonomy('Full Stack Engineer building enterprise suite')
assert.notEqual(fsTax.specialization, 'ui-frontend', 'Full Stack Engineer building suite must not match ui-frontend')
const hcTax = normalizeRoleTaxonomy('Data Analyst in Healthcare')
assert.equal(hcTax.specialization, 'healthcare', 'Data Analyst in Healthcare must detect healthcare')
const uxTax = normalizeRoleTaxonomy('UI/UX Designer')
assert.equal(uxTax.roleKey, 'ui-ux-designer', 'UI/UX Designer must match ui-ux-designer')
const { buildHarvestActorInput, filterJdsByDomainRelevance } = await import('../integrations/apify/apifyJdScraper.js')
assert.equal(detectCandidateDomainSlug(sahilResume, 'Business Analyst'), 'healthcare', 'Expected Sahil resume to detect healthcare domain')
const harvestHealthcare = buildHarvestActorInput({ role: 'Analytics Consultant', specialization: 'Healthcare' })
assert.ok(harvestHealthcare.jobTitles.some((t) => t === 'Healthcare Analytics Consultant'), 'Expected Healthcare Analytics Consultant in jobTitles')
assert.ok(harvestHealthcare.jobTitles.some((t) => t === 'Analytics Consultant Healthcare'), 'Expected Analytics Consultant Healthcare in jobTitles')
assert.ok(String(harvestHealthcare.queryFilter || '').includes('-chemical'), 'Expected off-domain negative exclusions in queryFilter')
const filteredHealthJds = filterJdsByDomainRelevance([
  { title: 'Analytics Consultant', description: 'Workday HRIS implementation across enterprise HR modules.' },
  { title: 'Healthcare Business Analyst', description: 'Analyze Medicaid claims and HIPAA EDI 837 workflows using SQL.' },
], 'business-analyst', 'Healthcare')
assert.equal(filteredHealthJds.length, 1, 'Expected off-domain Workday HRIS JD to be rejected when specialization=Healthcare')

console.log('ALL 6 TRACE STEPS PASSED WITH 0 LIVE TOKENS')
