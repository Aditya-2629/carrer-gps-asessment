/**
 * Sprint 5D Verification Suite — STUB / LOCAL ONLY (ZERO paid API calls)
 *
 * Tests all 4 exact live fault classes from Muse d1c981b smoke (Darshan + Sanjana):
 *  (a) Raw pre-frozen bullets with "; Demand Forecasting added as a skill anchor.",
 *      "; Production Planning (PP) added as a skill anchor.", and ", using Quality Measures."
 *      passed directly into buildShippedReport -> ALL tacked tails stripped cleanly, 0 tacked shipped.
 *  (b) "decisions that reduces", "findings that cuts", and "35%and" repaired inside buildShippedReport.
 *  (c) Genuine clean natural rewrite passes untouched AND counts wovenTotal === 1.
 *  (d) action_plan validator & attachShippedPlanValidation: "Oracle SCM Cloud", "Microsoft Fabric",
 *      "HiringCafe", and "UnitedStates" PASS (false_employment===0), while
 *      "your previous role at Oracle" and "worked at Microsoft" STILL fail strictly.
 *  (e) maxTokens <= 2800 verified in dynamicActionPlanAgent.js.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '../..')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

let passed = 0
let failed = 0
async function test(name, fn) {
  try {
    await fn()
    passed += 1
    console.log(`PASS: ${name}`)
  } catch (err) {
    failed += 1
    console.error(`FAIL: ${name}\n  -> ${err?.message || err}`)
  }
}

console.log('=== Sprint 5D Verification (STUB / LOCAL ONLY — 0 paid API calls) ===')

// (a) Final ship gate strips ALL tacked semicolon-append & dangling-tail variants
await test('(a) buildShippedReport strips all live tacked semicolon-append & dangling-tail clauses', async () => {
  const { buildShippedReport } = await import('../utils/canonicalShippedSchema.js')
  const { hasTackedWeaveClause } = await import('../agents/resume/bulletEngine/jdWeaveFallback.js')

  const rawBullets = [
    {
      bulletId: 'exp_001_b01', section: 'experience',
      original: 'Coordinated quarterly supply plans across 4 plants.',
      rewritten: 'Coordinated quarterly supply plans across 4 plants; Demand Forecasting added as a skill anchor.',
      addedKeywords: ['Demand Forecasting'],
    },
    {
      bulletId: 'exp_001_b02', section: 'experience',
      original: 'Maintained production schedules for assembly lines.',
      rewritten: 'Maintained production schedules for assembly lines; Production Planning (PP) added as a skill anchor.',
      addedKeywords: ['Production Planning'],
    },
    {
      bulletId: 'exp_001_b03', section: 'experience',
      original: 'Audited clinical reporting tables across 3 regions.',
      rewritten: 'Audited clinical reporting tables across 3 regions, using Quality Measures.',
      addedKeywords: ['Quality Measures'],
    },
  ]
  const report = buildShippedReport({
    reportUnlocked: true,
    rewriteQualityGate: { bulletEngine: { weavePlan: { weaveGate: { target: 6 }, skillAssignments: [] } } },
    resume_agent: { allBulletRewrites: rawBullets },
  }, { bullets: rawBullets })

  for (const b of report.bullets) {
    assert.equal(hasTackedWeaveClause(b.text, b.originalText), false, `tacked clause leaked into shipped bullet: "${b.text}"`)
    assert.ok(!/skill anchor|Quality Measures/i.test(b.text), `tacked text must be stripped: "${b.text}"`)
  }
  assert.equal(report.weaves.wovenTotal, 0, 'stripped tacked clauses must count 0 woven')
})

// (b) Subject-verb & percent spacing repaired inside buildShippedReport
await test('(b) buildShippedReport repairs "decisions that reduces", "findings that cuts", and "35%and"', async () => {
  const { buildShippedReport } = await import('../utils/canonicalShippedSchema.js')
  const report = buildShippedReport({
    reportUnlocked: true,
    resume_agent: {
      summaryOptimization: { shippedSummary: 'Analyst delivering decisions that reduces cost by 35%and findings that cuts rework.' },
      allBulletRewrites: [{
        bulletId: 'exp_001_b01', section: 'experience',
        original: 'Produced decisions and findings reducing cost by 35%.',
        rewritten: 'Produced decisions that reduces cost by 35%and findings that cuts rework.',
      }],
    },
  })
  assert.equal(report.summary, 'Analyst delivering decisions that reduce cost by 35% and findings that cut rework.')
  assert.equal(report.bullets[0].text, 'Produced decisions that reduce cost by 35% and findings that cut rework.')
})

// (c) Clean natural rewrite passes untouched and counts wovenTotal === 1
await test('(c) Clean natural proof-backed rewrite passes untouched & counts wovenTotal === 1', async () => {
  const { buildShippedReport } = await import('../utils/canonicalShippedSchema.js')
  const { syncShippedRewriteAliases } = await import('../utils/emptyRewriteGuard.js')
  const orig = 'Trained scikit-learn classification models on churn data.'
  const rw = 'Trained AI/ML scikit-learn classification models on churn data.'
  const b = syncShippedRewriteAliases({
    bulletId: 'exp_001_b01', section: 'experience', original: orig,
    addedKeywords: ['AI/ML'], wovenMissingSkills: ['AI/ML'],
  }, rw)
  const report = buildShippedReport({
    reportUnlocked: true,
    rewriteQualityGate: {
      bulletEngine: {
        weavePlan: {
          skillAssignments: [{ skill: 'AI/ML', bulletId: 'exp_001_b01' }],
          weaveGate: { target: 6 },
        },
      },
    },
    resume_agent: { allBulletRewrites: [b] },
  }, { bullets: [b] })
  assert.equal(report.bullets[0].text, rw)
  assert.equal(report.weaves.wovenTotal, 1)
})

// (d) Product-vs-Employer fix + HiringCafe/UnitedStates + real employment claim still fails
await test('(d) action_plan allows Oracle SCM Cloud / Microsoft Fabric / HiringCafe / UnitedStates; blocks real false employment', async () => {
  const { validateActionPlanOutput } = await import('../services/dynamicActionPlanAgent.js')
  const makePlan = (stepText) => ({
    recruiterVerdict: 'Your Data Engineer resume needs stronger SQL proof and targeted applications.',
    hiringManagerSearchQuery: 'Data Engineer Manager',
    booleanSearchString: 'Data Engineer Manager',
    coldOutreachScript: 'Hi Alex, I build SQL data pipelines at Acme and noticed your Data Engineer role. Happy to share a note.',
    priorityActions: [
      { title: 'Practice target tools', steps: ['Practice Oracle SCM Cloud and Microsoft Fabric concepts.', 'Check HiringCafe listings across UnitedStates.', stepText] },
      { title: 'Sharpen SQL proof', steps: ['Update Acme SQL bullets.', 'Save replies in tracker.csv.', 'Review weekly outcomes.'] },
      { title: 'Direct portal apps', steps: ['Apply via company portals.', 'Track response timing.', 'Adjust on day 7.'] },
    ],
    sevenDayQuickPlan: Array.from({ length: 7 }, (_, i) => ({
      day: i + 1,
      title: `Day ${i + 1} Data Engineer step`,
      action: `Review Oracle SCM Cloud notes and HiringCafe roles on day ${i + 1}.`,
      steps: [`Check Microsoft Fabric tutorial ${i + 1}.`, `Update Acme bullet ${i + 1}.`, `Log day ${i + 1} tracker.`],
      deliverable: `Day ${i + 1} log`,
      metricTarget: '1 done',
    })),
    milestonePathway: [
      { period: '30 Days', stage: 'Apply', goal: 'Submit targeted Data Engineer apps in UnitedStates via HiringCafe.', actions: ['Audit SQL.', 'Check portals.', 'Log replies.'], deliverable: 'Tracker', successSignal: 'More screens' },
      { period: '60 Days', stage: 'Interview', goal: 'Explain Oracle SCM Cloud and Microsoft Fabric fundamentals.', actions: ['Refine Acme stories.', 'Record solo mock.', 'Review notes.'], deliverable: 'Notes', successSignal: 'Tech rounds' },
      { period: '90 Days', stage: 'Close', goal: 'Evaluate offers carefully.', actions: ['Verify terms.', 'Check base pay.', 'Confirm start date.'], deliverable: 'Sheet', successSignal: 'Signed offer' },
    ],
  })

  const clean = validateActionPlanOutput(
    { text: JSON.stringify(makePlan('Focus on SQL and Microsoft Fabric fundamentals.')) },
    { targetRole: 'Data Engineer', verifiedSkills: ['SQL'], missingSkills: ['Python'], presentCompany: 'Acme', expectedSearchQuery: 'Data Engineer Manager' }
  )
  const falseFlags = (clean.faults || []).filter((f) => /oracle|microsoft|hiringcafe|unitedstates|employment/i.test(f.fault || ''))
  assert.equal(falseFlags.length, 0, `product/tool/board names must NOT fire false faults: ${JSON.stringify(falseFlags)}`)

  const badOracle = validateActionPlanOutput(
    { text: JSON.stringify(makePlan('Highlight your previous role at Oracle during screens.')) },
    { targetRole: 'Data Engineer', verifiedSkills: ['SQL'], missingSkills: ['Python'], presentCompany: 'Acme', expectedSearchQuery: 'Data Engineer Manager' }
  )
  assert.ok((badOracle.faults || []).some((f) => /oracle/i.test(f.fault || '') && /employment/i.test(f.fault || '')),
    '"your previous role at Oracle" MUST fail employment check')

  const badMs = validateActionPlanOutput(
    { text: JSON.stringify(makePlan('Mention that you worked at Microsoft on backend systems.')) },
    { targetRole: 'Data Engineer', verifiedSkills: ['SQL'], missingSkills: ['Python'], presentCompany: 'Acme', expectedSearchQuery: 'Data Engineer Manager' }
  )
  assert.ok((badMs.faults || []).some((f) => /microsoft/i.test(f.fault || '') && /employment/i.test(f.fault || '')),
    '"worked at Microsoft" MUST fail employment check')
})

// (e) Cost trim: maxTokens <= 2800
await test('(e) dynamicActionPlanAgent maxTokens <= 2800', () => {
  const src = read('backend/services/dynamicActionPlanAgent.js')
  const m = src.match(/maxTokens:\s*(\d+)/)
  assert.ok(m, 'maxTokens declaration must exist')
  assert.ok(Number(m[1]) <= 2800, `expected maxTokens <= 2800, got ${m[1]}`)
})

// (f) Sprint 5E: all 6 live dangling tails (incl. lowercase connectors & ellipses) stripped + no fullResumeRewrite bypass
await test('(f) Sprint 5E strips all 6 dangling ", using X." tails (incl. ellipses & lowercase connectors) and closes fullResumeRewrite bypass', async () => {
  const { buildShippedReport } = await import('../utils/canonicalShippedSchema.js')
  const { hasTackedWeaveClause } = await import('../agents/resume/bulletEngine/jdWeaveFallback.js')
  const tails = [
    { kw: 'KPI Reporting', tail: ', using KPI Reporting.' },
    { kw: 'HIPAA', tail: ', using HIPAA and PHI.' },
    { kw: 'Recurring Reporting', tail: ', using Recurring Reporting at COREWELL...' },
    { kw: 'Clinical Data', tail: ', using Clinical Data.' },
    { kw: 'Supply Chain', tail: ', using Supply Chain.' },
    { kw: 'FastAPI', tail: ', using FastAPI.' },
  ]
  const rawBullets = tails.map((t, i) => ({
    bulletId: `exp_001_b0${i + 1}`,
    section: 'experience',
    original: `Delivered operational reporting workflow batch ${i + 1} across regional teams.`,
    rewritten: `Delivered operational reporting workflow batch ${i + 1} across regional teams${t.tail}`,
    addedKeywords: [t.kw],
  }))
  const report = buildShippedReport({
    reportUnlocked: true,
    rewriteQualityGate: { bulletEngine: { weavePlan: { weaveGate: { target: 6 }, skillAssignments: [] } } },
    resume_agent: { allBulletRewrites: rawBullets },
  }, { bullets: rawBullets })
  for (let i = 0; i < tails.length; i++) {
    const shipped = report.bullets[i].text
    assert.equal(hasTackedWeaveClause(shipped, report.bullets[i].originalText), false, `tail leaked: "${shipped}"`)
    assert.ok(!/,\s*using\s+/i.test(shipped), `dangling ", using" survived: "${shipped}"`)
  }
  assert.equal(report.weaves.wovenTotal, 0, 'stripped dangling tails must count 0 woven')

  const frr = read('backend/agents/resume/synthesis/fullResumeRewrite.js')
  assert.ok(frr.includes('const finalBulletsShipped = shippedResume.bullets'), 'fullResumeRewrite must return shippedResume.bullets')
  assert.ok(frr.includes('bullets: finalBulletsShipped'), 'fullResumeRewrite return object must use finalBulletsShipped')
  assert.ok(frr.includes('rewrittenSummary: finalSummaryShipped'), 'fullResumeRewrite must return shippedResume.summary')
})

// (g) Sprint 5G Option A: ending-match dangling-tail rule + 3-surface audit
await test('(g) Sprint 5G strips newly appended tails reusing words inside original & preserves verbatim original endings', async () => {
  const { buildShippedReport } = await import('../utils/canonicalShippedSchema.js')
  const { hasTackedWeaveClause } = await import('../agents/resume/bulletEngine/jdWeaveFallback.js')

  const rawBullets = [
    {
      bulletId: 'exp_001_b01', section: 'experience', company: 'Acme',
      original: 'Build dashboards tracking KPI Reporting and HIPAA and PHI metrics.',
      rewritten: 'Built dashboards for compliance, using KPI Reporting.',
      addedKeywords: ['KPI Reporting'],
    },
    {
      bulletId: 'exp_001_b02', section: 'experience', company: 'Acme',
      original: 'Reviewed HIPAA and PHI governance checklists across teams.',
      rewritten: 'Reviewed governance checklists across teams, using HIPAA and PHI.',
      addedKeywords: ['HIPAA'],
    },
    {
      bulletId: 'proj_001_b01', section: 'projects', projectName: 'API Platform',
      original: 'Built APIs in Python, using FastAPI.',
      rewritten: 'Built REST APIs in Python, using FastAPI.',
      addedKeywords: [],
    },
  ]
  const report = buildShippedReport({
    reportUnlocked: true,
    rewriteQualityGate: { bulletEngine: { weavePlan: { weaveGate: { target: 6 }, skillAssignments: [] } } },
    resume_agent: { allBulletRewrites: rawBullets },
  }, { bullets: rawBullets })

  // Case 1 & 2: newly appended tail reusing inner words MUST be stripped
  assert.equal(report.bullets[0].text, 'Built dashboards for compliance.')
  assert.equal(report.bullets[1].text, 'Reviewed governance checklists across teams.')
  // Case 3: original already ended with exact tail -> preserved verbatim
  assert.equal(report.bullets[2].text, 'Built REST APIs in Python, using FastAPI.')

  // Direct 3-surface audit across bullets[], experience[].bullets[], projects[].bullets[]
  const surfaces = [
    report.bullets,
    report.experience.flatMap((e) => e.bullets),
    report.projects.flatMap((p) => p.bullets),
  ]
  for (const list of surfaces) {
    for (const b of list) {
      assert.equal(hasTackedWeaveClause(b.text, b.originalText), false, `newly appended tail leaked: "${b.text}"`)
    }
  }
  assert.equal(report.weaves.wovenTotal, 0)
  console.log('  3-SURFACE AUDIT (5G): bullets[]=0 | experience[].bullets[]=0 | projects[].bullets[]=0 | preserved_original_ending=1')
})

// (h) Sprint 5H Option A: comma-list dangling tails stripped + verbatim original comma-list preserved
await test('(h) Sprint 5H strips comma-list dangling tails & preserves verbatim original comma-list ending', async () => {
  const { buildShippedReport } = await import('../utils/canonicalShippedSchema.js')
  const { hasTackedWeaveClause } = await import('../agents/resume/bulletEngine/jdWeaveFallback.js')

  const rawBullets = [
    {
      bulletId: 'exp_001_b01', section: 'experience', company: 'Acme Health',
      original: 'Processed 835 remittance transactions daily using HL7 and FHIR pipelines.',
      rewritten: 'Processed 835 remittance transactions, using HL7, FHIR and REST API.',
      addedKeywords: ['REST API'],
    },
    {
      bulletId: 'exp_001_b02', section: 'experience', company: 'Acme Health',
      original: 'Validated 500K+ claim records per month in SQL and Microsoft Excel.',
      rewritten: 'Validated 500K+ claim records per month, using SQL, Medical Claims Analysis and Microsoft Excel.',
      addedKeywords: ['Medical Claims Analysis'],
    },
    {
      bulletId: 'proj_001_b01', section: 'projects', projectName: 'Claims Hub',
      original: 'Built automated claim validation pipeline, using SQL, Python and Airflow.',
      rewritten: 'Engineered automated claim validation pipeline, using SQL, Python and Airflow.',
      addedKeywords: [],
    },
    {
      bulletId: 'proj_001_b02', section: 'projects', projectName: 'Claims Hub',
      original: 'Built operational reporting dashboards for leadership teams.',
      rewritten: 'Built operational reporting dashboards, using SQL, reducing manual effort by 30%.',
      addedKeywords: [],
    },
  ]
  const report = buildShippedReport({
    reportUnlocked: true,
    rewriteQualityGate: { bulletEngine: { weavePlan: { weaveGate: { target: 6 }, skillAssignments: [] } } },
    resume_agent: { allBulletRewrites: rawBullets },
  }, { bullets: rawBullets })

  // Newly appended comma-list tails MUST be stripped
  assert.equal(report.bullets[0].text, 'Processed 835 remittance transactions.')
  assert.equal(report.bullets[1].text, 'Validated 500K+ claim records per month.')
  // Verbatim original comma-list ending MUST be preserved
  assert.equal(report.bullets[2].text, 'Engineered automated claim validation pipeline, using SQL, Python and Airflow.')
  // Mid-sentence ", using SQL, reducing ..." outcome clause MUST NOT be chopped
  assert.equal(report.bullets[3].text, 'Built operational reporting dashboards, using SQL, reducing manual effort by 30%.')

  const surfaces = [
    ['shippedReport.bullets[]', report.bullets],
    ['shippedReport.experience[].bullets[]', report.experience.flatMap((e) => e.bullets)],
    ['shippedReport.projects[].bullets[]', report.projects.flatMap((p) => p.bullets)],
  ]
  for (const [label, list] of surfaces) {
    for (const b of list) {
      assert.equal(hasTackedWeaveClause(b.text, b.originalText), false, `${label} leaked tail: "${b.text}"`)
    }
  }
  assert.equal(report.weaves.wovenTotal, 0, 'stripped comma-list tails must count 0 woven')
  console.log('  3-SURFACE AUDIT (5H): bullets[]=0 | experience[].bullets[]=0 | projects[].bullets[]=0 | preserved_original_comma_ending=1')
})

console.log(`\nSummary: ${passed} passed, ${failed} failed (STUB / LOCAL ONLY — 0 paid API calls)`)
process.exit(failed > 0 ? 1 : 0)
