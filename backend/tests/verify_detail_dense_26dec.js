// Tod-phod 26 Dec 2026 evening: metric-dense suggested-zero +
// detail/depth gate wiring (sync+async common gateOfResume) +
// check78 cert bold zero. Local, 0 paid, no LLM.
import { enforceMetricCap } from '../agents/resume/validation/codeEnforcement.js'
import { runGateRepairLoopSync, runGateRepairLoop }
  from '../agents/resume/validation/gateRepairLoop.js'

let pass = 0, fail = 0
const check = (name, cond, detail = '') => {
  if (cond) { pass += 1; console.log(`PASS ${name}`) }
  else { fail += 1; console.log(`FAIL ${name} ${detail}`) }
}

const base = () => ({
  name: 'Test Candidate', headline: 'Data Analyst | SQL | Python',
  contact: { location: 'Austin, TX', email: 't@example.com', linkedin: 'linkedin.com/in/test-sample' },
  summary: 'Data Analyst with 5 years in retail analytics who cut reporting time by 38% in monthly packs. Builds SQL and Python pipelines in Snowflake for store operations. Partners with finance on promotion measurement.',
  roles: [
    { title: 'Data Analyst', company: 'Northwind Retail', dates: 'Mar 2022 - Present', bullets: [
      'Cut weekly sales reporting time by 38% in the merchandising pack by automating SQL extracts in Snowflake.',
      'Build Power BI dashboards covering 240 stores for regional managers reviewing sell-through each Monday.',
      'Validate promotion uplift with Python notebooks for 12 campaigns each quarter before finance sign-off.',
      'Reconcile point-of-sale feeds against warehouse totals and log breaks for data engineering.',
      'Present forecast variance drivers to category leads in the monthly trading review.'] },
    { title: 'Business Analyst', company: 'CityMart Group', dates: 'Jun 2020 - Feb 2022', bullets: [
      'Reduced manual price-check effort by 25% in store audits through Excel templates with validation rules.',
      'Mapped replenishment workflows for 3 distribution centres and documented exception handling.',
      'Tracked stock-outs and flagged repeat gaps to buyers each week.',
      'Wrote requirements for a returns dashboard used by customer service supervisors.'] },
  ],
  projects: [], skillsLines: [
    { category: 'Analytics', names: ['SQL', 'Python', 'Power BI', 'Excel', 'Snowflake', 'Tableau'] },
    { category: 'Domain', names: ['Retail Analytics', 'Forecasting', 'Inventory'] }],
  education: [{ degree: 'BS, Computer Science', school: 'State University', dates: 'Aug 2014 - May 2018' }],
  certifications: [], addedCount: 0, addedCurrentCount: 0,
})
const baseBullets = () => base().roles.flatMap((r) => r.bullets)

// 1) Metric-dense: original 4/10 numbered = 40% (boundary) ->
// suggested keepBudget 0, dono suggested revert, prep prune.
{
  const bullets = [
    'Cut reporting time by 30% for finance packs.', 'Built dashboards for 240 stores.',
    'Validated 12 campaigns each quarter.', 'Reduced audit effort by 25% in stores.',
    'Wrote SQL queries for claims data.', 'Presented findings to finance leads.',
    'Maintained report definitions for managers.', 'Documented data checks for reviewers.',
    'Supported ad-hoc requests from buyers.', 'Tracked gaps for category teams.']
  const resume = { roles: [{ company: 'NowCo', dates: 'Jan 2024 - Present',
      bullets: [...bullets] }],
    addedMetricMeta: [
      { roleIndex: 0, bulletIndex: 4, metric: '40 queries', original: bullets[4] },
      { roleIndex: 0, bulletIndex: 5, metric: '15 leads', original: bullets[5] }],
    prepCards: [{ metric: '40 queries' }, { metric: '15 leads' }] }
  resume.roles[0].bullets[4] = 'Wrote 40 SQL queries for claims data.'
  resume.roles[0].bullets[5] = 'Presented findings to 15 finance leads.'
  const applied = enforceMetricCap(resume)
  check('dense 40% suggested kept 0%', resume.addedCount === 0
    && resume.addedMetricMeta.length === 0, JSON.stringify(resume.metricAllocation))
  check('dense suggested bullets reverted to original',
    resume.roles[0].bullets[4] === bullets[4]
    && resume.roles[0].bullets[5] === bullets[5])
  check('dense prep pruned + allocation flag',
    resume.prepCards.length === 0 && resume.metricAllocation.metricDense === true
    && resume.metricAllocation.keepBudget === 0
    && applied.some((a) => a.startsWith('metric-dense-suggested-zero')))
}
// Control: original 3/10 = 30% (<40%) -> existing budget, suggested kept.
{
  const bullets = [
    'Cut reporting time by 30% for finance packs.', 'Built dashboards for 240 stores.',
    'Validated 12 campaigns each quarter.', 'Reduced audit effort in stores.',
    'Wrote SQL queries for claims data.', 'Presented findings to finance leads.',
    'Maintained report definitions for managers.', 'Documented data checks for reviewers.',
    'Supported ad-hoc requests from buyers.', 'Tracked gaps for category teams.']
  const resume = { roles: [{ company: 'NowCo', dates: 'Jan 2024 - Present',
      bullets: [...bullets] }],
    addedMetricMeta: [
      { roleIndex: 0, bulletIndex: 4, metric: '40 queries', original: bullets[4] },
      { roleIndex: 0, bulletIndex: 5, metric: '15 leads', original: bullets[5] }],
    prepCards: [{ metric: '40 queries' }, { metric: '15 leads' }] }
  resume.roles[0].bullets[4] = 'Wrote 40 SQL queries for claims data.'
  resume.roles[0].bullets[5] = 'Presented findings to 15 finance leads.'
  enforceMetricCap(resume)
  check('non-dense 30% suggested kept (existing budget)',
    resume.addedCount === 2 && resume.metricAllocation.metricDense === false,
    JSON.stringify(resume.metricAllocation))
}

// 2a) Thin fail: original har bullet double-length (same words, so
// pointer 100%) -> sirf detail-thin fail, gate blocked (sync).
{
  const originalBullets = baseBullets().map((b) => `${b} ${b}`)
  const r = runGateRepairLoopSync(base(), { maxWriterCalls: 0,
    gateOpts: { originalBullets, keywords: ['SQL'] } })
  check('thin bullet length gate FAIL (detail-thin)', r.blocked
    && r.gate.fails.some((f) => f.check === 'detail-thin')
    && !r.gate.fails.some((f) => f.check === 'detail-pointer'),
    JSON.stringify(r.gate.fails))
  check('thin audit length ratio <90%',
    r.audit.detailDepth.length.ratioPct < 90,
    JSON.stringify(r.audit.detailDepth?.length))
  // Async path bhi wahi common gateOfResume se block kare.
  const ra = await runGateRepairLoop(base(), { maxWriterCalls: 0,
    gateOpts: { originalBullets, keywords: ['SQL'] } })
  check('async thin gate FAIL (detail-thin)', ra.blocked
    && ra.gate.fails.some((f) => f.check === 'detail-thin'),
    JSON.stringify(ra.gate.fails))
}
// 2b) Pointer fail: original same-length, bilkul alag vocabulary ->
// retention <85% detail-pointer fail, thin nahi.
{
  const originalBullets = [
    'Orchestrated Kubernetes clusters hosting microservices across availability zones with autoscaling policies.',
    'Designed GraphQL federation gateway stitching subgraphs for mobile clients under strict latency budgets.',
    'Implemented Kafka streaming consumers processing clickstream events into lakehouse tables hourly.',
    'Migrated monolith modules toward hexagonal architecture boundaries using strangler fig patterns gradually.',
    'Tuned JVM garbage collection flags reducing pause spikes during peak checkout traffic surges.',
    'Built Terraform modules provisioning VPC networking peering routes security groups bastion hosts.',
    'Authored Rust parsers decoding binary telemetry frames from embedded sensor firmware devices.',
    'Led accessibility remediation sprints fixing contrast ratios focus traps screen reader labels.',
    'Negotiated vendor contracts consolidating observability tooling licences across engineering departments globally.']
  const r = runGateRepairLoopSync(base(), { maxWriterCalls: 0,
    gateOpts: { originalBullets, keywords: ['SQL'] } })
  check('pointer retention gate FAIL (detail-pointer)', r.blocked
    && r.gate.fails.some((f) => f.check === 'detail-pointer'),
    JSON.stringify(r.gate.fails))
  check('pointer audit retention <85%',
    r.audit.detailDepth.retention.retentionPct < 85,
    JSON.stringify(r.audit.detailDepth?.retention?.retentionPct))
}
// 2c) Full pass: original = new bullets, keywords SQL (bullet proof)
// + Kubernetes (no proof) -> gate pass, weaving proof-only audit mein.
{
  const r = runGateRepairLoopSync(base(), { maxWriterCalls: 0,
    gateOpts: { originalBullets: baseBullets(), keywords: ['SQL', 'Kubernetes'] } })
  check('full detail gate PASS', r.pass, JSON.stringify(r.gate.fails))
  check('full retention/length 100%',
    r.audit.detailDepth.retention.retentionPct === 100
    && r.audit.detailDepth.length.ratioPct === 100,
    JSON.stringify(r.audit.detailDepth))
  check('weavingPlan proof-only in audit (no-proof excluded)',
    r.audit.weavingPlan.length > 0
    && r.audit.weavingPlan.every((p) => p.proof !== 'none')
    && r.audit.weavingPlan.some((p) => p.keyword === 'SQL')
    && !r.audit.weavingPlan.some((p) => p.keyword === 'Kubernetes')
    && r.audit.detailDepth.weavingPlan
      .find((p) => p.keyword === 'Kubernetes')?.action.startsWith('skip'),
    JSON.stringify(r.audit.weavingPlan))
}
// Bina originalBullets detail gate nahi chalta (purana behaviour).
{
  const r = runGateRepairLoopSync(base(), { maxWriterCalls: 0 })
  check('no originalBullets -> detail gate skipped, pass',
    r.pass && !r.audit.detailDepth, JSON.stringify(r.gate.fails))
}

// 3) Check78 cert bold zero: **cert** -> gate FAIL 78.
{
  const resume = base()
  resume.certifications = ['**AWS Certified Solutions Architect** - Amazon, 2024']
  const r = runGateRepairLoopSync(resume, { maxWriterCalls: 0 })
  check('cert bold gate FAIL (check78)', r.blocked
    && r.gate.fails.some((f) => f.check === '78 certifications bold zero')
    && r.audit.certificationBold.status === 'fail'
    && r.audit.certificationBold.flags === 1,
    JSON.stringify(r.gate.fails))
  const clean = base()
  clean.certifications = ['AWS Certified Solutions Architect - Amazon, 2024']
  const rc = runGateRepairLoopSync(clean, { maxWriterCalls: 0 })
  check('cert no-bold check78 pass', rc.pass
    && rc.audit.certificationBold.status === 'pass',
    JSON.stringify(rc.gate.fails))
}

const total = pass + fail
console.log(`verify_detail_dense_26dec: ${pass}/${total} = ${Math.round(pass / total * 100)}% pass`)
process.exit(fail ? 1 : 0)
