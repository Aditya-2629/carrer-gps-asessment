// Lane A (28 Dec): critic/gate repair weightage — precise repair
// FIRST with full brief (exact fault, summary NO first-person, exact
// coverage skills/metric, word cap), deterministic fallback ONLY if
// repair fails validation, small fault never blocks/wastes report.
// Stub only, NO paid. Run: node tests/verify_critic_repair_weightage_laneA_28dec.js
import assert from 'node:assert/strict'
import { buildFixRetryMessages, buildSummaryRepairBrief,
  validateSummaryRepair, resolveSummaryRepair }
  from '../agents/resume/validation/rewriteCritic.js'
import { runBulletCriticLoop }
  from '../agents/resume/bulletEngine/criticLoop.js'
import { buildRetryInstructions, runWriterRetryLoop }
  from '../agents/resume/validation/writerRetry.js'
import { enforceAll } from '../agents/resume/validation/codeEnforcement.js'

let n = 0
const ok = (cond, msg) => { assert(cond, msg); n++; console.log('ok', n, msg) }

const bullets = [
  { bulletId: 'exp_001_b01', section: 'experience', company: 'HealthCo',
    isCurrentRole: true,
    original: 'Cleaned claims extracts in SQL and cut duplicate records 24%.',
    rewritten: 'Cleans claims extracts in SQL, cutting duplicate records 24% for finance reporting.',
    addedMetrics: [], addedKeywords: [] },
  { bulletId: 'exp_001_b02', section: 'experience', company: 'HealthCo',
    isCurrentRole: true,
    original: 'Built Tableau dashboards in SQL for managers.',
    rewritten: 'Builds Tableau dashboards from SQL extracts tracking claim volumes for operations managers.',
    addedMetrics: [], addedKeywords: [] },
  { bulletId: 'exp_001_b03', section: 'experience', company: 'HealthCo',
    isCurrentRole: true,
    original: 'Wrote SQL checks and Tableau views for weekly reviews.',
    rewritten: 'Writes SQL validation checks and Tableau views for weekly claims reviews with regional teams.',
    addedMetrics: [], addedKeywords: [] },
]
const originalSummary = 'Data Analyst using SQL and Tableau for healthcare reporting.'
const thinSummary = 'I am a data analyst and I used SQL for my reports.'

// 1. Brief: exact fault + NO first-person + exact coverage + word cap
{
  const msgs = buildFixRetryMessages({ bullets, summary: thinSummary,
    originalSummary, targetRole: 'Data Analyst',
    brief: { claimedSkills: ['SQL', 'Tableau'],
      summaryVoice: { voice: 'no-i' } },
    issues: [{ bulletId: null, type: 'summary_coverage',
      detail: 'Summary missing "Tableau" and result metric; first-person present',
      fix: 'Add "Tableau" and the 24% result, remove first-person' }] })
  const user = JSON.parse(msgs[1].content)
  const brief = user.summaryRepairBrief
  ok(brief && brief.noFirstPerson === true
    && /NO first-person/.test(msgs[0].content),
    'summary brief carries NO-first-person constraint')
  ok(brief.missingMustCoverSkills.includes('Tableau')
    && brief.mustCoverSkills.includes('SQL'),
    'summary brief names exact coverage skills (missing Tableau)')
  ok(brief.exactMetrics.some((m) => m.includes('24')),
    'summary brief names exact bullet metric 24%')
  ok(brief.wordCap.min === 40 && brief.wordCap.max === 75
    && brief.wordCap.current === thinSummary.split(/\s+/).length
    && /40-75 words/.test(msgs[0].content),
    'summary brief carries word cap 40-75 + current count')
  ok(brief.faults[0].rule === 'summary_coverage'
    && /Tableau/.test(brief.faults[0].detail),
    'summary brief carries exact critic fault')
}

// 2. Repair attempted before fallback; fallback only on validation fail
{
  const brief = buildSummaryRepairBrief({ summary: thinSummary,
    originalSummary, bullets, skills: ['SQL', 'Tableau'],
    targetRole: 'Data Analyst', voice: 'no-i', issues: [] })
  const good = 'Data Analyst with healthcare reporting experience in SQL and Tableau, cutting duplicate claims records 24% through validated SQL extracts, building Tableau dashboards that track claim volumes for operations managers, and writing validation checks that give regional teams a trusted view of claims quality in every weekly review cycle.'
  let fallbackCalls = 0
  const spy = () => { fallbackCalls++; return 'fallback summary' }
  const valid = resolveSummaryRepair({ before: thinSummary,
    candidate: good, brief, fallbackFn: spy })
  ok(valid.repairValid && valid.source === 'writer_repair'
    && fallbackCalls === 0,
    'valid writer repair ships; deterministic fallback never runs')
  const bad = resolveSummaryRepair({ before: thinSummary,
    candidate: 'I fixed my summary with SQL.', brief,
    fallbackFn: () => { fallbackCalls++; return good } })
  ok(!bad.repairValid && bad.fallbackApplied
    && bad.summary === good && fallbackCalls === 1
    && bad.candidateFaults.some((f) => /first_person/.test(f)),
    'repair fails validation (first-person) -> deterministic fallback ships')
  const hopeless = resolveSummaryRepair({ before: thinSummary,
    candidate: 'I tried.', brief, fallbackFn: () => 'Still short.' })
  ok(hopeless.blocked === false && hopeless.summary.length > 0,
    'small summary fault never blocks: best available ships with faults')
  ok(!validateSummaryRepair(good, brief).faults.length,
    'validator accepts brief-compliant summary')
}

// 3. Bullet criticLoop: precise repair first, original-rollback fallback
{
  let calls = 0
  const checkerFn = (list) => {
    const errors = list.filter((b) => /BADWORD/.test(b.rewritten || ''))
      .map((b) => ({ bulletId: b.bulletId, type: 'grammar_corruption',
        severity: 'error', detail: '"BADWORD" corrupts the bullet',
        fix: 'Remove "BADWORD"', span: 'BADWORD' }))
    return { issues: errors, errors, reviews: [] }
  }
  const out = await runBulletCriticLoop({
    bullets: [{ bulletId: 'exp_001_b01', section: 'experience',
      isCurrentRole: true,
      original: 'Cleans claims extracts in SQL for finance reporting teams.',
      rewritten: 'Cleans BADWORD claims extracts in SQL for finance teams.',
      addedMetrics: ['24%'], addedKeywords: [] }],
    checkerFn,
    rewriteFn: async ({ feedback }) => {
      calls++
      assert(/rule=grammar_corruption/.test(feedback)
        && /span="BADWORD"/.test(feedback)
        && /present tense/.test(feedback),
        'bullet brief: exact span/rule/constraints')
      return { rewritten: 'Cleans BADWORD claims extracts in SQL again.' }
    },
  })
  ok(calls === 2, 'precise bullet repair attempted (2 rounds) before fallback')
  ok(out.fallbackRollbacks.length === 1
    && out.bullets[0].rewritten.startsWith('Cleans claims extracts')
    && out.bullets[0].addedMetrics.length === 0,
    'repair failed validation -> deterministic original-rollback fallback')
  ok(out.status !== 'degraded' && out.passed === true
    && out.adminFlags.some((f) => f.kind === 'bullet_repair_fallback_original'),
    'small bullet fault: not blocked/degraded, fallback flagged for admin')

  const fixed = await runBulletCriticLoop({
    bullets: [{ bulletId: 'exp_001_b01', section: 'experience',
      isCurrentRole: true,
      original: 'Cleans claims extracts in SQL for finance reporting teams.',
      rewritten: 'Cleans BADWORD claims extracts in SQL for finance teams.',
      addedMetrics: [], addedKeywords: [] }],
    checkerFn,
    rewriteFn: async () => ({ rewritten: 'Cleans claims extracts in SQL for finance reporting teams monthly.' }),
  })
  ok(fixed.passed && fixed.fallbackRollbacks.length === 0,
    'successful repair: no fallback rollback')
}

// 4. Gate lane ordering: summary rebuild deferred, precise [summary]
//    repair first; fallback rebuild only if repair still fails.
const structured = () => ({ name: 'Casey Reed',
  headline: 'Data Analyst | SQL | Tableau',
  summary: thinSummary, originalSummary,
  summaryVoice: { voice: 'no-i' },
  roles: [{ title: 'Data Analyst', company: 'HealthCo',
    dates: 'Jan 2023 - Present', bullets: [
      'Cleans claims extracts in SQL, cutting duplicate records 24% for finance reporting teams.',
      'Builds Tableau dashboards tracking claim volumes for 12 regional operations teams monthly.',
      'Writes SQL validation checks covering 40,000 claims records for weekly quality reviews.',
      'Presents stock-out and claims findings to 6 regional managers in weekly meetings.',
      'Maintains Tableau views for inventory and claims levels across 8 departments daily.'] },
    { title: 'Reporting Analyst', company: 'ShopMart',
      dates: 'Jun 2021 - Dec 2022', bullets: [
        'Prepared daily sales summaries for 25 store leads across regional retail teams.',
        'Validated promotion data against point-of-sale records for 40 stores each week.',
        'Documented report definitions for the analytics team and 30 dashboard users.',
        'Supported ad-hoc finance requests covering 12 product categories every month.'] }],
  projects: [],
  skillsLines: [{ category: 'Analytics', names: ['SQL', 'Tableau', 'Excel', 'Python'] }],
  education: [{ degree: 'BS, Statistics', school: 'State University',
    dates: 'Aug 2017 - May 2021' }],
  certifications: [], contact: {}, addedMetricMeta: [],
  addedCount: 0, addedCurrentCount: 0 })

{
  const instr = buildRetryInstructions(
    [{ check: '10 summary words floor/length', detail: '11 words' }],
    structured())
  ok(/- \[summary\]/.test(instr) && /NO first-person/.test(instr)
    && /40-75 words/.test(instr) && /Tableau/.test(instr),
    'gate summary fault -> exact [summary] repair brief, not code-admin block')

  const deferred = enforceAll(structured(), { deferSummaryRebuild: true })
  ok(deferred.resume.summary === thinSummary
    && deferred.applied.some((a) =>
      a.startsWith('summary-rebuild-deferred-for-repair')),
    'enforceAll defers summary rebuild when repair lane exists')

  const goodSummary = 'Data Analyst with 5 years of healthcare reporting experience in SQL and Tableau, cutting duplicate claims records 24% through validated SQL extracts, building Tableau dashboards that track claim volumes for operations managers, and writing validation checks that give regional teams a trusted view of claims quality in every weekly review cycle.'
  let writerSawSummaryBrief = false
  const loop = await runWriterRetryLoop(structured(), {
    maxWriterCalls: 2,
    writerRetryFn: async ({ resume, instructions }) => {
      if (/- \[summary\]/.test(instructions)
          && /NO first-person/.test(instructions)
          && /exactly "5 years"/.test(instructions))
        writerSawSummaryBrief = true
      return { ...resume, summary: goodSummary }
    } })
  ok(writerSawSummaryBrief && loop.writerCalls >= 1,
    'writer repair attempted first with precise summary brief')
  ok(loop.resume.summary === goodSummary && !loop.summaryFallback?.kept,
    'writer summary repair ships; deterministic rebuild fallback unused')
  ok(!loop.history.some((h) => (h.enforcementApplied || [])
      .some((a) => a.startsWith('summary-code-rebuild'))),
    'no summary code-rebuild before/during repair rounds')

  const loopBad = await runWriterRetryLoop(structured(), {
    maxWriterCalls: 2,
    writerRetryFn: async ({ resume }) => ({ ...resume,
      summary: 'I still write my summary in first person with SQL.' }) })
  ok(loopBad.summaryFallback?.attempted
    && loopBad.resume.summary !== 'I still write my summary in first person with SQL.'
    && loopBad.resume.summary.split(/\s+/).length >= 40,
    'repair keeps failing -> deterministic summary rebuild fallback ships')
  ok(!(loopBad.blockReasons || []).some((f) =>
      /summary words|summary.*length/i.test(f.check || '')),
    'small summary fault does not block after fallback')
}

console.log(`\nPASS ${n}/${n} critic repair weightage Lane A`)
