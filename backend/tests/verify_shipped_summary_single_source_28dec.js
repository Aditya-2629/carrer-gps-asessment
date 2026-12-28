// Shipped-summary single source (28 Dec, verify4 ambiguity):
// summaryOptimization shippedSummary + shippedSummarySource decide
// what candidate/admin/PDF use; status describes the SHIPPED version
// (rewritten/rebuilt; needs_rewrite ONLY when original fallback
// ships, flagged). Zero paid: stubs only.
// Run: node backend/tests/verify_shipped_summary_single_source_28dec.js
import { stampShippedSummary, pickShippedSummary, resolveSummaryShip }
  from '../agents/resume/synthesis/summaryCritic27Dec.js'
import { ensureCompleteReport } from '../utils/completeReport.js'
import { redactReportForTeaser } from '../utils/teaserRedactor.js'

let pass = 0, total = 0
const ck = (name, cond) => { total++; if (cond) { pass++; console.log('PASS', name) } else console.log('FAIL', name) }

const original = 'I am a data analyst with experience in finance reporting and dashboards.'
const rewrite = 'Data analyst who cut finance reporting time by 30% with SQL and Tableau dashboards for regional stakeholders.'
const rebuild = 'Data analyst building SQL and Tableau dashboards for finance stakeholders, cutting reporting time by 30% across regions.'

// 1. Writer rewrite distinct (the verify4 shape: status was
// needs_rewrite, current=original, rewritten=different text).
const s1 = stampShippedSummary({
  status: 'needs_rewrite', currentSummary: original,
  originalSummary: original, rewrittenSummary: rewrite })
ck('1 shipped = writer rewrite', s1.shippedSummary === rewrite
  && s1.shippedSummarySource === 'writer_rewrite')
ck('1 status rewritten, not needs_rewrite', s1.status === 'rewritten')
ck('1 original audit verdict preserved', s1.originalSummaryStatus === 'needs_rewrite'
  && s1.currentSummary === original && s1.originalSummary === original)
ck('1 legacy mirror agrees', s1.rewrittenSummary === s1.shippedSummary
  && s1.summarySource === 'writer_rewrite'
  && s1.shippedSummaryNeedsAdminReview === false)

// 2. Failed / needs_rewrite with deterministic rebuild -> rebuild ships.
const ship = resolveSummaryShip({
  summary: '', rewriteFailed: true, originalSummary:
    'I am a data analyst with experience in finance reporting. I built dashboards in SQL and Tableau for my team and I cut reporting time by 30% for finance stakeholders across regions. I also automated reconciliation work in Python for the monthly close.',
  bullets: ['Cut reporting time by 30% using SQL and Tableau dashboards for finance stakeholders across regions.',
    'Automated weekly reconciliation for 40,000 records using Python and SQL, replacing manual spreadsheet checks.'],
  factBullets: ['Cut reporting time by 30% using SQL and Tableau dashboards for finance stakeholders across regions.',
    'Automated weekly reconciliation for 40,000 records using Python and SQL, replacing manual spreadsheet checks.'],
  skills: ['SQL', 'Tableau', 'Python'], targetRole: 'Data Analyst',
  domainWords: ['finance'], voice: 'no-i' })
const s2 = stampShippedSummary(
  { status: 'needs_rewrite', currentSummary: original, rewrittenSummary: original },
  { ship })
ck('2 shipped = deterministic rebuild', s2.shippedSummary === ship.summary
  && s2.shippedSummary !== original
  && s2.shippedSummarySource === 'deterministic_rebuild')
ck('2 status rebuilt, not needs_rewrite', s2.status === 'rebuilt')
const s2b = stampShippedSummary(
  { status: 'needs_rewrite', currentSummary: original, rewrittenSummary: rebuild },
  { summarySource: 'deterministic-rebuild' })
ck('2b legacy summarySource maps to rebuilt', s2b.status === 'rebuilt'
  && s2b.shippedSummarySource === 'deterministic_rebuild'
  && s2b.shippedSummary === rebuild)

// 3. Original fallback -> needs_rewrite + admin flag.
const s3 = stampShippedSummary({
  status: 'needs_rewrite', currentSummary: original,
  originalSummary: original, rewrittenSummary: original })
ck('3 shipped = original fallback', s3.shippedSummary === original
  && s3.shippedSummarySource === 'original_fallback')
ck('3 status needs_rewrite + flag', s3.status === 'needs_rewrite'
  && s3.shippedSummaryNeedsAdminReview === true && s3.needsAdminReview === true)
const s3b = stampShippedSummary(
  { status: 'rewritten', shippedSummary: rewrite, rewrittenSummary: rewrite,
    currentSummary: original },
  { shippedSummary: '' }) // fresh writer returned nothing: no stale ship
ck('3b explicit empty shipped -> original fallback, stale rewrite dropped',
  s3b.shippedSummary === original && s3b.status === 'needs_rewrite'
  && s3b.shippedSummaryNeedsAdminReview === true)
const s3c = stampShippedSummary({ status: 'missing', rewrittenSummary: '' })
ck('3c no original + no rewrite -> missing, empty shipped',
  s3c.status === 'missing' && s3c.shippedSummary === ''
  && s3c.shippedSummarySource === 'original_fallback')

// 4. Re-stamp idempotent; original becoming known later relabels.
const s4 = stampShippedSummary({ ...s1 })
ck('4 re-stamp idempotent', s4.status === 'rewritten'
  && s4.shippedSummary === rewrite && s4.originalSummaryStatus === 'needs_rewrite')
const s4b = stampShippedSummary(
  { status: 'rewritten', shippedSummary: original, rewrittenSummary: original },
  { originalSummary: original })
ck('4b shipped == original relabelled original_fallback',
  s4b.shippedSummarySource === 'original_fallback' && s4b.status === 'needs_rewrite')

// 5. Consumers: pick prefers shippedSummary over legacy rewritten.
ck('5 pickShippedSummary prefers shipped',
  pickShippedSummary({ shippedSummary: rewrite, rewrittenSummary: original }) === rewrite
  && pickShippedSummary({ rewrittenSummary: rewrite }) === rewrite
  && pickShippedSummary(null, { shippedSummary: rebuild }) === rebuild)

// 6. ensureCompleteReport stamps the final report (any path).
const report = { resume_agent: { summaryOptimization: {
  status: 'needs_rewrite', currentSummary: original, rewrittenSummary: rewrite } } }
ensureCompleteReport(report, { summary: original, experiences: [] })
ck('6 completeReport shipped/status truthful + top-level mirror',
  report.resume_agent.summaryOptimization.shippedSummary === rewrite
  && report.resume_agent.summaryOptimization.status === 'rewritten'
  && report.summaryOptimization.shippedSummary === rewrite)

// 7. Teaser must not leak shippedSummary (locked rewrite content).
const teaser = redactReportForTeaser(JSON.parse(JSON.stringify({
  resume_agent: { summaryOptimization: { ...s1 } },
  summaryOptimization: { ...s1 },
})))
const teaserJson = JSON.stringify(teaser)
ck('7 teaser strips shippedSummary text everywhere',
  !teaserJson.includes(rewrite)
  && Boolean(teaser.resume_agent.summaryOptimization.summaryRewriteLocked))

console.log(`\n${pass}/${total} passed`)
process.exit(pass === total ? 0 : 1)
