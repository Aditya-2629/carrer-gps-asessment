import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { computeScorecard } from '../agents/resume/scoring/resumeScorecard.js'
import {
  validateActionPlanOutput,
  sanitizeActionPlanQuality,
  attachShippedPlanValidation,
} from '../services/dynamicActionPlanAgent.js'
import { buildAdminUpdatedResume } from '../utils/adminUpdatedResume.js'
import { resumeToExportedText } from '../utils/renderCandidateResumePdf.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '../..')

console.log('=== Phase 6U Verification ===')

// (a) resumeScorecard runs end-to-end with 0 TDZ errors / 0 warnings / valid non-zero scores
const sampleCanonical = {
  candidate: {
    name: 'Test Candidate',
    email: 'test@example.com',
    phone: '555-010-2030',
    location: 'Austin, TX',
    totalExperienceYears: 4,
    contact: { email: 'test@example.com', phone: '555-010-2030', location: 'Austin, TX' },
  },
  summary: 'Supply Chain Analyst with 4 years of experience improving forecast accuracy and inventory turnover using SQL and Excel.',
  experiences: [
    {
      company: 'Acme Corp',
      title: 'Supply Chain Analyst',
      dates: '2022 - Present',
      bullets: [
        'Reduced stockouts by 18% across 3 regional warehouses using SQL forecasting queries.',
        'Managed weekly demand planning reviews with cross-functional procurement teams.',
        'Automated KPI dashboard reporting in Excel, saving 6 hours per week for leadership.',
      ],
    },
  ],
  skills: ['SQL', 'Excel', 'Demand Planning', 'Inventory Management'],
  education: [{ school: 'UT Austin', degree: 'BS Supply Chain', year: '2021' }],
}

const origWarn = console.warn
const warnings = []
console.warn = (...args) => warnings.push(args.join(' '))
let sc
try {
  sc = computeScorecard({
    analysis: { issues: [], strengths: ['Strong SQL proof'] },
    canonicalResume: sampleCanonical,
    precomputedSignals: {
      quantification: { totalBullets: 3, quantifiedBullets: 2, density: 0.67 },
      contactMerge: { emailDetected: true, phoneDetected: true, urlDetected: false, isContactMerged: false },
      bulletSignals: [],
    },
    validation: { warnings: [] },
    targetRole: 'Supply Chain Analyst',
    pageCount: 1,
  })
} finally {
  console.warn = origWarn
}
assert.ok(sc && typeof sc.score === 'number' && sc.score > 0, `expected non-zero scorecard score, got ${sc?.score}`)
const tdzWarnings = warnings.filter((w) => /before initialization|ReferenceError|TDZ|not defined|scorecard/i.test(w))
assert.equal(tdzWarnings.length, 0, `expected 0 TDZ/ReferenceError warnings from computeScorecard, got: ${tdzWarnings.join(' | ')}`)
assert.ok(sc.helpingSummary && sc.helpingSummary.avgWordCount > 0, `expected avgWordCount > 0, got ${sc.helpingSummary?.avgWordCount}`)
assert.ok(
  sc.grades?.brevity?.facts?.some((f) => /Average bullet length:\s*[1-9]\d*/.test(f)),
  `expected non-zero brevity average fact, got: ${JSON.stringify(sc.grades?.brevity?.facts)}`,
)
console.log(`PASS (a): resumeScorecard score=${sc.score}, avgWordCount=${sc.helpingSummary.avgWordCount}, warnings=0`)

// (b) Zero unimported resumeAgent references in ResumeBulletAudit.jsx + passed by ResumeDeepDiagnosis.jsx
const bulletAuditSrc = fs.readFileSync(path.join(root, 'src/components/report/ResumeBulletAudit.jsx'), 'utf8')
const deepDiagSrc = fs.readFileSync(path.join(root, 'src/components/report/ResumeDeepDiagnosis.jsx'), 'utf8')
assert.match(bulletAuditSrc, /export default function ResumeBulletAudit\s*\(\s*\{[^}]*\bresumeAgent\b[^}]*\}/, 'ResumeBulletAudit must declare resumeAgent prop')
assert.match(bulletAuditSrc, /export default function ResumeBulletAudit\s*\(\s*\{[^}]*\breportData\b[^}]*\}/, 'ResumeBulletAudit must declare reportData prop')
assert.match(deepDiagSrc, /<ResumeBulletAudit[\s\S]*?resumeAgent=\{resumeAgent\}/, 'ResumeDeepDiagnosis must pass resumeAgent prop')
console.log('PASS (b): ResumeBulletAudit declares & receives resumeAgent/reportData (no ReferenceError)')

// (c) dynamicActionPlanAgent: spreadsheet headers allowed, Day 11 Boolean stripped when LinkedIn OFF, E1/E7/E8 & invented $ stripped
const fakePlan = {
  recruiterVerdict: 'Your resume shows solid SQL proof (E1) and you can target verified improvements.',
  hiringManagerSearchQuery: 'Supply Chain Analyst',
  booleanSearchString: 'Supply Chain Analyst',
  coldOutreachScript: 'Hi team, sharing my concise SQL supply chain work.',
  priorityActions: [
    {
      title: 'Track applications cleanly (E7, E8)',
      category: 'Tracking',
      whyItMatters: 'Consistent tracking shows what converts without guessing.',
      whatToDo: 'Build a sheet with columns ResumeVersion, FollowUpSent, and DateApplied formatted YYYY-MM-DD.',
      steps: [
        'Add columns ResumeVersion, FollowUpSent, AppliedDate, and format dates as YYYY-MM-DD.',
        'Record every tailored application using the same ResumeVersion label so comparisons stay honest.',
        'Check FollowUpSent weekly and focus follow-ups on direct company portals.',
      ],
    },
    {
      title: 'Quantify SQL bullet impact',
      category: 'Resume',
      whyItMatters: 'Hard numbers prove scope in 6 seconds.',
      whatToDo: 'Document verified outcomes instead of placeholder $18,000 or $42,000 estimates.',
      steps: [
        'Review your top three SQL bullets and pull exact counts from your work logs.',
        'Replace vague phrasing with clear action, mechanism, and verified outcome.',
        'Save each updated draft with a dated ResumeVersion label.',
      ],
    },
    {
      title: 'Prepare concise interview stories',
      category: 'Interviews',
      whyItMatters: 'Clear stories shorten screening prep.',
      whatToDo: 'Draft three short stories tied to verified warehouse outcomes.',
      steps: [
        'Pick three projects with measurable operational outcomes.',
        'Outline the challenge, your exact action, and the final result in four sentences.',
        'Practice delivering each story aloud in under ninety seconds.',
      ],
    },
  ],
  sevenDayQuickPlan: [
    { day: 'Day 1', title: 'Audit top 3 bullets', action: 'Tighten your top 3 SQL bullets.', steps: ['Pick top 3 bullets', 'Verify metrics', 'Remove fluff'], deliverable: 'Updated resume', metricTarget: '3 bullets' },
    { day: 'Day 11', title: 'Run Boolean Search for managers', action: 'Execute a Boolean string to locate hiring managers.', steps: ['Copy Boolean query', 'Filter by title'], deliverable: 'Contact list', metricTarget: '10 managers' },
    { day: 'Day 2', title: 'Track ResumeVersion sheet', action: 'Log dates in YYYY-MM-DD format.', steps: ['Create columns ResumeVersion and FollowUpSent', 'Log 5 apps'], deliverable: 'Tracker sheet', metricTarget: '5 rows' },
  ],
  milestonePathway: [
    { period: '30 Days', goal: 'Validate callback lift', actions: ['Log ResumeVersion', 'Track FollowUpSent', 'Review results'], deliverable: 'Tracker', successSignal: 'Clear reply trend' },
    { period: '60 Days', goal: 'Deepen proof stories', actions: ['Refine stories', 'Run mock drills', 'Tighten weak bullets'], deliverable: 'Story bank', successSignal: 'Consistent screen passes' },
    { period: '90 Days', goal: 'Convert target loops', actions: ['Focus on direct roles', 'Compare ResumeVersion outcomes', 'Prep final loops'], deliverable: 'Offer readiness', successSignal: 'Active final rounds' },
  ],
}

const valRes = validateActionPlanOutput({ parsed: fakePlan }, {
  targetRole: 'Supply Chain Analyst',
  verifiedSkills: ['SQL', 'Excel'],
  missingSkills: ['Power BI'],
  expectedSearchQuery: 'Supply Chain Analyst',
})
const badToolFaults = (valRes.faults || []).filter((f) => /ResumeVersion|FollowUpSent|YYYY|\bMM\b|\bDD\b/i.test(f.fault))
assert.equal(badToolFaults.length, 0, `unexpected false-positive tool faults: ${JSON.stringify(badToolFaults)}`)

const shippedPlan = attachShippedPlanValidation(fakePlan, {
  skipLinkedin: true,
  linkedinDataAvailable: false,
  targetRole: 'Supply Chain Analyst',
  verifiedSkills: ['SQL', 'Excel'],
  missingSkills: ['Power BI'],
  expectedSearchQuery: 'Supply Chain Analyst',
})
const serializedPlan = JSON.stringify(shippedPlan)
assert.ok(!shippedPlan.sevenDayQuickPlan.some((d) => /Day\s*11/i.test(d.day) || /boolean/i.test(`${d.title} ${d.action}`)), 'Day 11 Boolean task must be stripped when skipLinkedin=true')
assert.ok(!/\bE[178]\b/.test(serializedPlan), `E1/E7/E8 tag leaked in plan: ${serializedPlan.match(/\bE[178]\b/)}`)
assert.ok(!/\$18,000|\$42,000/.test(serializedPlan), 'invented dollar examples ($18,000/$42,000) must be stripped')
console.log('PASS (c): ResumeVersion/FollowUpSent/YYYY allowed, Day 11 Boolean stripped, E1/E7/E8 & $18,000/$42,000 stripped')

// (d) Unknown (null) funnel never formats as "zero applications" or "0%"
const planSrc = fs.readFileSync(path.join(root, 'backend/services/dynamicActionPlanAgent.js'), 'utf8')
const reportSrc = fs.readFileSync(path.join(root, 'backend/services/reportGeneration.js'), 'utf8')
assert.ok(planSrc.includes('not provided (unknown — do NOT state "zero applications" or 0%)'), 'dynamicActionPlanAgent prompt must label unknown apps90d as not provided')
assert.ok(planSrc.includes('apps90d != null && apps90d > 0 && screens != null'), 'dynamicActionPlanAgent prompt must guard callRatePct against null')
assert.ok(reportSrc.includes('not provided (unknown — do NOT state "zero applications" or 0%)'), 'reportGeneration prompt must label unknown totalApps90d as not provided')
assert.ok(!reportSrc.includes('fd.totalApps90d || 0} Apps'), 'reportGeneration must not coerce null totalApps90d to 0 Apps')
console.log('PASS (d): Unknown funnel prompts guard against "zero applications" and "0%"')

// (e) phoneSkipped === true suppresses phone in resume header helpers
const updated = buildAdminUpdatedResume({
  canonical: { candidate: { name: 'A', email: 'a@b.com', phone: '555-999-0000' }, contact: { phone: '555-999-0000', email: 'a@b.com' }, experiences: [] },
  original: { candidate: { name: 'A', phone: '555-999-0000' } },
  candidate: { name: 'A', email: 'a@b.com', phone: '555-999-0000', phoneSkipped: true },
})
assert.equal(updated.header.phone, '', 'buildAdminUpdatedResume must blank header.phone when phoneSkipped=true')
assert.equal(updated.candidate.phone, '', 'buildAdminUpdatedResume must blank candidate.phone when phoneSkipped=true')

const exported = resumeToExportedText({
  name: 'Test User',
  headline: 'Analyst',
  contact: { location: 'Austin, TX', phone: '555-999-0000', email: 'a@b.com', phoneSkipped: true },
})
assert.ok(!exported.includes('555-999-0000'), 'resumeToExportedText must omit phone when phoneSkipped=true')
assert.ok(exported.includes('a@b.com'), 'resumeToExportedText must keep email when phoneSkipped=true')

const docxSrc = fs.readFileSync(path.join(root, 'backend/utils/resumeDocxGenerator.js'), 'utf8')
assert.ok(docxSrc.includes('contact.phoneSkipped === true'), 'resumeDocxGenerator must suppress phone when phoneSkipped=true')
console.log('PASS (e): phoneSkipped=true suppresses phone in adminUpdatedResume, PDF exported text, and DOCX generator')

console.log('=== ALL PHASE 6U CHECKS PASSED (Rs 0 paid calls) ===')
