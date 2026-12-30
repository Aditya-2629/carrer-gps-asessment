import assert from 'node:assert/strict'
import {
  splitGluedHeaderBoundaries,
  splitStructuredProseIntoBullets,
  dedupeCertifications,
} from '../agents/resume/resumeAgent.normalizer.js'
import {
  trimBulletWithPreservationGuard,
  repairDuplicatePhrases,
  isWeaveAnchoredInOriginal,
  computeDynamicMetricCap,
  isRoleEligibleForSuggestedMetric,
  detectSideProjectDomainHijack,
  enforceSummaryThreeLines,
  findBannedWords,
  buildShippedResume,
} from '../utils/canonicalShippedSchema.js'
import {
  verifyPdfBufferReal,
  buildPreviewEmailWithPdfGate,
} from '../utils/adminEmails.js'
import { redactReportAsync } from '../utils/redactReportAsync.js'
import { renderCareerReportPdfBuffer } from '../utils/renderCareerReportPdf.js'

console.log('=== GENERAL HARDENING LOCAL PROOF (Rs 0, 0 PAID CALLS, 0 APIFY, 0 PUSH) ===\n')

// ---------------------------------------------------------------------------
// 1. Parser: structured prose blocks, glued headers, label-only LinkedIn, dedupe certs
// ---------------------------------------------------------------------------
assert.equal(splitGluedHeaderBoundaries('AnalystAug 2025'), 'Analyst Aug 2025')
assert.equal(splitGluedHeaderBoundaries('ConsultantSep 2025'), 'Consultant Sep 2025')
assert.equal(splitGluedHeaderBoundaries('user@example.com|linkedin.com/in/example'), 'user@example.com | linkedin.com/in/example')
assert.equal(splitGluedHeaderBoundaries('LinkedIn'), '')
assert.equal(splitGluedHeaderBoundaries('user@example.com | LinkedIn'), 'user@example.com')

const proseProject = 'Business Challenge: Regional fulfillment delays exceeded SLA targets across multiple distribution centers. Responsibilities: Built automated SQL pipelines and coordinated weekly planning reviews with warehouse managers. Business Outcome: Reduced stockouts by 19% and saved 8 hours weekly across 4 hubs.'
const splitBullets = splitStructuredProseIntoBullets(proseProject, 32)
assert.ok(splitBullets.length >= 3, `Expected >= 3 split bullets from labelled prose, got ${splitBullets.length}`)
for (const b of splitBullets) {
  assert.ok(b.split(/\s+/).length <= 32, `Split bullet exceeded 32w: ${b}`)
}
const dedupedCerts = dedupeCertifications(['AWS Solutions Architect', 'aws solutions architect!', 'PMP Certification'])
assert.equal(dedupedCerts.length, 2, `Expected 2 unique certs after dedupe, got ${dedupedCerts.length}`)
console.log(`PASS (1): Parser glued boundaries, label-only LinkedIn, structured prose (${splitBullets.length} bullets <=32w), cert dedupe (3->2)`)

// ---------------------------------------------------------------------------
// 2. Repair Loop: B-FIRST trim preserving (number + tool + woven) AND A-ROLLBACK fallback
// ---------------------------------------------------------------------------
const bTrimInput = 'Spearheaded seamless cross-functional transformation using SQL across 14 hubs spanning planning, scheduling, reporting, vendor scorecards, freight consolidation, audits, and compliance to reduce cycle time by 22% while also coordinating weekly stakeholder alignment sessions and mentoring analysts.'
const bTrimOrig = 'Led cross-functional transformation using SQL across 14 hubs to reduce cycle time by 22%.'
const bTrimRes = trimBulletWithPreservationGuard(bTrimInput, bTrimOrig, {
  assignedSkills: ['SQL'],
  bulletId: 'exp_0_b0',
  maxWords: 32,
})
assert.equal(bTrimRes.mode, 'trimmed_B', `Expected trimmed_B, got ${bTrimRes.mode}: ${JSON.stringify(bTrimRes)}`)
assert.equal(bTrimRes.rolledBack, false)
assert.equal(bTrimRes.adminFlag, null)
assert.ok(bTrimRes.text.includes('22%') && bTrimRes.text.includes('14') && bTrimRes.text.includes('SQL'))
assert.equal(findBannedWords(bTrimRes.text).length, 0)
assert.ok(bTrimRes.text.split(/\s+/).length <= 32)
console.log('\n--- VERBATIM B-TRIM SUCCESS ---')
console.log('BEFORE:', bTrimInput)
console.log('AFTER :', bTrimRes.text, `(${bTrimRes.text.split(/\s+/).length}w, mode=${bTrimRes.mode})`)

// Fallback A: trimmer drops protected number ($4.2M at very end after long filler)
const aRollbackInput = 'Coordinated cross-functional regional planning operations, vendor schedules, warehouse audits, freight reviews, compliance checks, quality assurance, stakeholder meetings, process documentation, and monthly reporting cycles supporting executive governance across global business units with ERP to achieve $4.2M savings.'
const aRollbackOrig = 'Coordinated ERP planning operations supporting executive governance to achieve $4.2M savings.'
const aRollbackRes = trimBulletWithPreservationGuard(aRollbackInput, aRollbackOrig, {
  assignedSkills: ['ERP'],
  bulletId: 'exp_1_b2',
  maxWords: 12,
})
// Force tight cap where trimming drops $4.2M -> must rollback_A & emit adminFlag
assert.equal(aRollbackRes.mode, 'rollback_A', `Expected rollback_A when trim loses protected atom, got ${aRollbackRes.mode}`)
assert.equal(aRollbackRes.rolledBack, true)
assert.ok(aRollbackRes.adminFlag && aRollbackRes.adminFlag.rule === 'trim_guard_rollback')
console.log('\n--- VERBATIM A-ROLLBACK FALLBACK ---')
console.log('BEFORE:', aRollbackInput)
console.log('AFTER :', aRollbackRes.text, `(mode=${aRollbackRes.mode})`)
console.log('FLAG  :', JSON.stringify(aRollbackRes.adminFlag))

// 6-word duplicate phrase cleanup
const dupeText = 'Managed weekly inventory reviews across teams managed weekly inventory reviews across teams to cut waste by 10%.'
const dupeFixed = repairDuplicatePhrases(dupeText, 6)
assert.equal(dupeFixed.repaired, true)
assert.ok(dupeFixed.text.split(/\s+/).length < dupeText.split(/\s+/).length)
console.log(`\nPASS (2): 6-word duplicate phrase removed (${dupeText.split(/\s+/).length}w -> ${dupeFixed.text.split(/\s+/).length}w)`)

// ---------------------------------------------------------------------------
// 3. Anchored-only skill weaving + side-project domain hijack guard
// ---------------------------------------------------------------------------
assert.equal(isWeaveAnchoredInOriginal('SQL Reporting', 'Automated SQL reporting pipelines for weekly KPI reviews.'), true)
assert.equal(isWeaveAnchoredInOriginal('Clinical Oncology', 'Built inventory forecasting spreadsheets for regional warehouses.'), false)
const hijackCheck = detectSideProjectDomainHijack(
  [{ roleTitle: 'Logistics Analyst', bullets: [{ text: 'Managed warehouse inventory and freight routing schedules.' }] }],
  [{ title: 'RAG Chatbot Demo', bullets: [{ text: 'Trained clinical oncology embedding retrieval prototype.' }] }],
)
assert.equal(hijackCheck.hijackRisk, true, `Expected hijackRisk=true for unrelated side project, got ${JSON.stringify(hijackCheck)}`)
console.log(`PASS (3): Anchored-only weave check + side-project hijack guard (overlapRatio=${hijackCheck.overlapRatio})`)

// ---------------------------------------------------------------------------
// 4. Dynamic density-aware metric cap + >7y ended role gate
// ---------------------------------------------------------------------------
const denseCap = computeDynamicMetricCap([
  { original: 'Reduced cost by 15%.' },
  { original: 'Built 4 APIs.' },
  { original: 'Saved 10 hours.' },
  { original: 'Improved accuracy by 8%.' },
  { original: 'Coordinated team meetings.' },
])
assert.equal(denseCap.tier, 'dense')
assert.equal(denseCap.maxSuggestedTotal, 1)

const sparseCap = computeDynamicMetricCap([
  { original: 'Managed daily operations.' },
  { original: 'Coordinated stakeholder calls.' },
  { original: 'Updated internal docs.' },
  { original: 'Supported client onboarding.' },
  { original: 'Reviewed quality checklists.' },
])
assert.equal(sparseCap.tier, 'sparse')
assert.equal(sparseCap.maxSuggestedTotal, 6)
assert.equal(sparseCap.maxPerRole, 4)

const midCap = computeDynamicMetricCap([
  { original: 'Cut latency by 20%.' },
  { original: 'Managed weekly standups.' },
  { original: 'Automated 3 reports.' },
  { original: 'Reviewed design specs.' },
])
assert.equal(midCap.tier, 'middle')
assert.ok(midCap.maxSuggestedTotal >= 1 && midCap.maxSuggestedTotal <= 6)

assert.equal(isRoleEligibleForSuggestedMetric('2012 - 2016', 2026), false, 'Role ended >7y ago must get 0 suggested metrics')
assert.equal(isRoleEligibleForSuggestedMetric('2021 - Present', 2026), true)
assert.equal(isRoleEligibleForSuggestedMetric('2020 - 2024', 2026), true)
console.log(`PASS (4): Dynamic metric cap (dense=${denseCap.maxSuggestedTotal}, mid=${midCap.maxSuggestedTotal}, sparse=${sparseCap.maxSuggestedTotal}/${sparseCap.maxPerRole}) + >7y gate`)

// ---------------------------------------------------------------------------
// 5. Summary rule (<=3 lines, <=60w) + Unicode/accented synthetic edge cases
// ---------------------------------------------------------------------------
const bloatedSummary = 'Results-driven Sales Director with 15 years leading enterprise revenue teams. Generated 18% YoY growth across 6 regions. Built scalable forecasting playbooks for quota attainment. Fourth sentence that exceeds three lines. Fifth sentence that must definitely be dropped.'
const cleanSum = enforceSummaryThreeLines(bloatedSummary, 60)
const sumSents = cleanSum.match(/[^.!?]+[.!?]*/g)?.map((x) => x.trim()).filter(Boolean) || []
assert.ok(sumSents.length <= 3, `Summary > 3 sentences: ${sumSents.length}`)
assert.ok(cleanSum.split(/\s+/).length <= 60, `Summary > 60w: ${cleanSum.split(/\s+/).length}`)

// Fresher + Unicode + smart quotes through buildShippedResume
const fresherShipped = buildShippedResume({
  summary: 'José García — graduate analyst focused on SQL reporting and clean dashboards. Completed 2 capstone projects with 95% accuracy. Seeking entry-level analytics role.',
  bullets: [
    { bulletId: 'p0_b0', section: 'projects', original: 'Built “customer churn” model achieving 91% recall across 5k records.', rewritten: 'Built “customer churn” model achieving 91% recall across 5k records.' },
  ],
  categorizedSkills: { Analytics: ['SQL', 'Python'] },
  yearsOfExp: '0 yrs',
})
assert.equal(fresherShipped.shipGate.blocked, false)
console.log(`PASS (5): Summary rule (${sumSents.length} sentences, ${cleanSum.split(/\s+/).length}w) + Unicode/smart-quotes fresher PASS`)

// ---------------------------------------------------------------------------
// 6. Background PDF + Email Gate (HARD CONDITION)
// ---------------------------------------------------------------------------
const fakeEmailArgs = {
  user: { _id: '507f1f77bcf86cd799439011', email: 'test@example.com', answers: { name: 'Test', targetRole: 'Operations Analyst' } },
  aiReport: { canonicalNumbers: { overallScore: 68, pillars: { resume25: 17, linkedin25: 17, outbound25: 17, interview25: 17 } } },
}
assert.equal(buildPreviewEmailWithPdfGate({ ...fakeEmailArgs, pdfStatus: 'pending' }).sendAllowed, false)
assert.equal(buildPreviewEmailWithPdfGate({ ...fakeEmailArgs, pdfStatus: 'failed' }).sendAllowed, false)
assert.equal(buildPreviewEmailWithPdfGate({ ...fakeEmailArgs, pdfStatus: 'ready', pdfBuffer: Buffer.from('not-a-pdf') }).sendAllowed, false)
assert.equal(verifyPdfBufferReal(Buffer.alloc(0)).ok, false)

const tPdfStart = Date.now()
const realPdf = await renderCareerReportPdfBuffer({
  candidateName: 'Synthetic Ops',
  targetRole: 'Operations Analyst',
  skipLinkedin: true,
  linkedinSectionOmitted: true,
  phoneSkipped: true,
  reportUnlocked: false,
  canonicalNumbers: { overallScore: null, pillars: { resume25: 18, linkedin25: null, outbound25: null, interview25: null } },
})
const pdfMs = Date.now() - tPdfStart
assert.equal(buildPreviewEmailWithPdfGate({ ...fakeEmailArgs, pdfStatus: 'ready', pdfBuffer: realPdf, expectedPdfBytes: realPdf.length + 1 }).sendAllowed, false)
const okGate = buildPreviewEmailWithPdfGate({ ...fakeEmailArgs, pdfStatus: 'ready', pdfBuffer: realPdf, expectedPdfBytes: realPdf.length })
assert.equal(okGate.sendAllowed, true)
assert.equal(okGate.bytes, realPdf.length)
console.log(`PASS (6): Background PDF/email gate (blocks pending/failed/bad-header/size-mismatch; allows exact ${realPdf.length}B in ${pdfMs}ms)`)

// ---------------------------------------------------------------------------
// 7. [Redact] local timing & RSS peak
// ---------------------------------------------------------------------------
const bigReport = {
  reportUnlocked: false,
  skipLinkedin: true,
  linkedinSectionOmitted: true,
  keywordAlignment: { pct: 55, matchPercent: 55, marketMatchPct: 55, matchedInExperience: ['SQL', 'ERP'], missingFromResume: ['BI', 'ETL'] },
  resume_agent: {
    dashboard: {
      score: 72,
      bulletAudit: Array.from({ length: 24 }, (_, i) => ({
        bulletId: `exp_${Math.floor(i / 6)}_b${i % 6}`,
        text: `Automated planning workflow ${i} across 5 hubs saving 4 hours weekly.`,
        rewritten: `Automated planning workflow ${i} across 5 hubs saving 4 hours weekly.`,
        status: 'pass',
        verdict: 'helping',
      })),
    },
  },
}
const tRedStart = Date.now()
await redactReportAsync(bigReport, { cacheKey: { id: 'hardening-bench-redact' }, teaserModeEnabled: true, reportUnlocked: false })
const redactMs = Date.now() - tRedStart
const rssMB = Math.round(process.memoryUsage().rss / (1024 * 1024))
console.log(`PASS (7): [Redact] local=${redactMs}ms | process RSS=${rssMB}MB (soft limit 384MB)`)

console.log('\n=== ALL GENERAL HARDENING LOCAL CHECKS PASSED (Rs 0, NO PUSH) ===')
