/**
 * Evidence-First Bullet Engine suite (deterministic + STUB rewriteFn).
 * Run: node backend/tests/verify_bullet_engine.js
 *
 * All resumes/JD evidence below are labelled SAMPLE data (fictional).
 * No live LLM/OpenRouter/GPT-OSS call runs: the critic-loop writer is a
 * scripted stub with a call counter, clearly labelled STUB.
 *
 * Covers: classifier (duty/achievement, ownership, proven vs claimed),
 * method selector, metric ladder (verified/derived/suggested/invented),
 * weave planner (anchor-only, preferred-only never Core, HIPAA domain
 * hijack regression), guards (keyword drop Pandas/DAX, tense flip,
 * ownership inflation, summary-only proven, invented bullet/metric,
 * one-proof, length), critic loop (retry only failed, cap degraded),
 * proof report (sample label, retention, transparent quality formula),
 * critic-round adversarial regressions (multiplier/qualifier/undeclared
 * weave/domain tie/negated skill/proof-coverage jhooth, 22 Dec 2026),
 * brief generator, fullResumeRewrite wiring (brief + qualityGate).
 */
import assert from 'node:assert/strict'
import {
  classifyBullet, classifyResumeBullets, selectMethod, classifyMetric,
  docxGate, planWeaves, normalizeJdEvidence, checkBulletEngine,
  runBulletCriticLoop, buildProofReport, scoreBullet, buildBulletBrief,
  buildBulletEnginePlan, evaluateRewrittenBullets, anchorScore, runSectionGuards,
} from '../agents/resume/bulletEngine/index.js'
import { buildFullResumeRewritePrompt, runFullResumeRewritePass } from '../agents/resume/synthesis/fullResumeRewrite.js'

let passed = 0
let failed = 0
const failures = []
function check(name, fn) {
  try { fn(); passed += 1; console.log(`  PASS ${name}`) } catch (err) {
    failed += 1; failures.push(`${name}: ${err.message}`); console.log(`  FAIL ${name}: ${err.message}`)
  }
}
async function checkAsync(name, fn) {
  try { await fn(); passed += 1; console.log(`  PASS ${name}`) } catch (err) {
    failed += 1; failures.push(`${name}: ${err.message}`); console.log(`  FAIL ${name}: ${err.message}`)
  }
}
const hasType = (res, type, severity) =>
  res.issues.some((i) => i.type === type && (!severity || i.severity === severity))

console.log('== classifier ==')
check('achievement bullet: action/tool/scope/result/ownership parsed', () => {
  const c = classifyBullet('Led a team of 4 analysts and reduced reporting time by 30% using Python and Pandas for weekly stakeholder reviews')
  assert.equal(c.type, 'achievement')
  assert.equal(c.ownership, 'led')
  assert.ok(c.provenSkills.includes('Python') && c.provenSkills.includes('Pandas'))
  assert.equal(c.result.hasMetric, true)
  assert.ok(c.scope.signals.length >= 2)
  assert.equal(c.actionVerb.word, 'Led')
})
check('duty bullet stays duty (responsible/maintain, no outcome)', () => {
  const c = classifyBullet('Responsible for maintaining weekly inventory reports in Excel for the operations team')
  assert.equal(c.type, 'duty')
  assert.equal(c.actionVerb.weak, true)
  assert.ok(c.provenSkills.includes('Excel'))
})
check('ownership: contributed / supported / co-led / unknown', () => {
  assert.equal(classifyBullet('Contributed to a cross-functional migration of dashboards to Power BI').ownership, 'contributed')
  assert.equal(classifyBullet('Supported senior analysts with SQL queries for monthly audits').ownership, 'supported')
  assert.equal(classifyBullet('Co-led the rollout of Jira workflows across 3 teams').ownership, 'contributed')
  assert.equal(classifyBullet('Built dashboards in Tableau for sales reviews').ownership, 'unknown')
})
check('proven vs summary-only claimed split', () => {
  const { classified, provenSkills, claimedOnlySkills } = classifyResumeBullets({
    bulletItems: [{ bulletId: 'b1', section: 'experience', text: 'Built SQL queries and Excel reports for finance stakeholders' }],
    skillsSection: ['SQL', 'Excel', 'Kubernetes'],
    summaryText: 'Analyst skilled in SQL and Kubernetes',
  })
  assert.ok(provenSkills.includes('SQL'))
  assert.ok(claimedOnlySkills.includes('Kubernetes'))
  assert.ok(!classified[0].provenSkills.includes('Kubernetes'))
})
check('licence/procurement mention is not proof; procurement-reviews bullet still proves tools', () => {
  assert.deepEqual(classifyBullet('Managed Tableau licences and vendor invoices').provenSkills, [])
  const c = classifyBullet('Manage inventory dashboards in Power BI with DAX measures for weekly procurement reviews')
  assert.ok(c.provenSkills.includes('Power BI') && c.provenSkills.includes('DAX'))
})
check('migration-away tool is not proven', () => {
  const c = classifyBullet('Migrated reporting from Tableau to Power BI dashboards')
  assert.ok(!c.provenSkills.includes('Tableau'))
  assert.ok(c.provenSkills.includes('Power BI'))
})

console.log('== method selector ==')
check('metric + scope -> compressed STAR; metric alone -> XYZ', () => {
  const star = selectMethod(classifyBullet('Reduced reporting time by 30% using Python for weekly reviews across 5 teams'))
  assert.equal(star.method, 'compressed_STAR')
  const xyz = selectMethod(classifyBullet('Increased dashboard adoption by 40% through training sessions'))
  assert.equal(xyz.method, 'XYZ')
  assert.ok(xyz.reason.length > 10)
})
check('problem + action -> CAR/PAR', () => {
  const m = selectMethod(classifyBullet('Replaced manual error-prone reconciliation with automated SQL checks, cutting defects by 25%'))
  assert.equal(m.method, 'CAR_PAR')
})
check('duty bullet -> scope-only, outcome claim not allowed', () => {
  const m = selectMethod(classifyBullet('Maintain monthly KPI dashboards in Power BI for leadership'))
  assert.equal(m.method, 'scope_only')
  assert.equal(m.outcomeClaimAllowed, false)
  assert.match(m.reason, /invent/i)
})

console.log('== metric ladder ==')
check('verified metric preserved', () => {
  const m = classifyMetric({ bulletId: 'b1', original: 'Reduced delays by 18%', rewritten: 'Cut shipment delays by 18% through automation' })
  assert.equal(m.level, 'verified')
  assert.equal(m.docxEligible, true)
})
check('derived: about half -> ~50%, two-thirds -> ~66%, from-to arithmetic', () => {
  assert.equal(classifyMetric({ original: 'Cut manual reporting time by about half', rewritten: 'Cut manual reporting time by ~50%' }).level, 'derived')
  assert.equal(classifyMetric({ original: 'Automated two-thirds of manual checks', rewritten: 'Automated ~66% of manual checks' }).level, 'derived')
  assert.equal(classifyMetric({ original: 'Reduced turnaround from 10 days to 5 days', rewritten: 'Reduced turnaround by 50% (10 days to 5 days)' }).level, 'derived')
})
check('invented percent unflagged = suggested_unverified + unflagged, DOCX gate out', () => {
  const m = classifyMetric({ bulletId: 'b1', original: 'Prepared weekly reports', rewritten: 'Prepared weekly reports, improving accuracy by 37%', addedMetrics: [], metricStatus: 'none' })
  assert.equal(m.level, 'suggested_unverified')
  assert.equal(m.unflagged, true)
  assert.equal(m.docxEligible, false)
  assert.ok(m.prepDocEntry && m.adminFlag.kind === 'invented_metric_unflagged')
})
check('suggested metric declared+flagged: DOCX mein by default, prep-doc disclosed, confirm gate nahi', () => {
  const b = { bulletId: 'b1', original: 'Automated weekly reports', rewritten: 'Automated weekly reports, saving 6 hours weekly', addedMetrics: ['6 hours'], metricStatus: 'suggested_unverified', metricBasis: 'The mechanism removes the recurring manual step behind this work, so this size is a modest, checkable estimate for the change described.' }
  const m = classifyMetric(b)
  assert.equal(m.level, 'suggested_unverified')
  assert.equal(m.unflagged, false)
  assert.equal(m.docxEligible, true, 'declared+flagged suggested metric default-allow')
  assert.equal(m.prepDocEntry.status, 'default_allowed_disclosed')
  assert.ok(m.prepDocEntry.question.includes('Added to your resume by default'))
  const gate = docxGate([b, { bulletId: 'b2', original: 'Built SQL reports', rewritten: 'Built SQL reports for finance' }])
  assert.deepEqual(gate.eligibleIds, ['b1', 'b2'])
  assert.equal(gate.excluded.length, 0)
  assert.ok(gate.defaultAllowed.some((d) => d.kind === 'metric' && d.bulletId === 'b1'))
  // Undeclared metric ab bhi blocked hai (chhupaya jhooth).
  const undeclared = docxGate([{ bulletId: 'b3', original: 'Built SQL reports', rewritten: 'Built SQL reports improving speed by 40%', addedMetrics: [] }])
  assert.deepEqual(undeclared.eligibleIds, [])
  assert.equal(undeclared.excluded[0].reason, 'undeclared_metric_blocked')
})
check('no metric -> none', () => {
  assert.equal(classifyMetric({ original: 'Built dashboards', rewritten: 'Built Power BI dashboards for leadership' }).level, 'none')
})

console.log('== weave planner / JD evidence ==')
const supplyItems = [
  { bulletId: 'experience_0_b0', section: 'experience', roleTitle: 'Supply Chain Analyst', isCurrentRole: true, text: 'Manage inventory dashboards in Power BI with DAX measures for weekly procurement reviews across 4 warehouses' },
  { bulletId: 'experience_0_b1', section: 'experience', roleTitle: 'Supply Chain Analyst', isCurrentRole: true, text: 'Reduced shipment delays by 18% by automating tracking reports in Python and Pandas' },
  { bulletId: 'projects_0_b0', section: 'projects', roleTitle: 'Project', isCurrentRole: false, text: 'Built a clinical patient dashboard for a local clinic using Excel' },
]
check('HIPAA regression: supply-chain main + clinical side project -> secondary note, never missing-core', () => {
  const plan = buildBulletEnginePlan({
    bulletItems: supplyItems,
    existingSkills: ['Power BI', 'DAX', 'Python', 'Pandas'],
    missingSkillsEvidence: [{ skill: 'HIPAA', count: 30, totalJds: 40, requiredCount: 25, preferredCount: 5, tier: 'Core' }],
    jdSampleSize: 40, isSampleJdData: true,
  })
  const hipaa = plan.weavePlan.plans.find((p) => p.skill === 'HIPAA')
  assert.equal(plan.weavePlan.primaryDomain, 'supply_chain')
  assert.equal(hipaa.lane, 'secondary_note')
  assert.equal(hipaa.missingCore, false)
  assert.equal(hipaa.anchorBulletId, null)
  assert.ok(!plan.weavePlan.missingCoreSkills.includes('HIPAA'))
})
check('HIPAA proven only in side project still secondary, not main proof', () => {
  const items = supplyItems.map((b) => b.bulletId === 'projects_0_b0'
    ? { ...b, text: 'Built a clinical patient dashboard following HIPAA guidelines for a local clinic' } : b)
  const plan = buildBulletEnginePlan({
    bulletItems: items, existingSkills: ['Power BI'],
    missingSkillsEvidence: [{ skill: 'HIPAA', count: 30, totalJds: 40, requiredCount: 25, preferredCount: 5, tier: 'Core' }],
    jdSampleSize: 40,
  })
  assert.equal(plan.weavePlan.plans[0].lane, 'secondary_note')
  assert.equal(plan.weavePlan.plans[0].missingCore, false)
})
check('preferred-only skill is never Core', () => {
  const ev = normalizeJdEvidence({ skill: 'Looker', count: 20, totalJds: 40, requiredCount: 0, preferredCount: 20, tier: 'Core' })
  assert.notEqual(ev.tier, 'Core')
  assert.equal(ev.preferredOnly, true)
  assert.match(ev.label, /required 0, preferred 20/)
})
check('missing generic label weaves only into anchor bullet; tool skill prep-doc only, JD evidence in brief', () => {
  // 23 Dec 2026 Aditya decision (strict tool anchor): dashboard/KPI
  // work anchors the generic label Data Visualization, but it does
  // NOT prove Tableau — Tableau is prep-doc only until the bullet
  // names Tableau or a Tableau-specific mechanism.
  const bulletItems = [
    { bulletId: 'b1', section: 'experience', isCurrentRole: false, text: 'Built weekly sales dashboards and KPI reports for leadership reviews' },
    { bulletId: 'b2', section: 'experience', isCurrentRole: false, text: 'Coordinated vendor meetings and shipment schedules' },
  ]
  const plan = buildBulletEnginePlan({
    bulletItems,
    existingSkills: ['Excel'],
    missingSkillsEvidence: [{ skill: 'Data Visualization', count: 18, totalJds: 40, requiredCount: 14, preferredCount: 4 }],
    jdSampleSize: 40, isSampleJdData: true,
  })
  const t = plan.weavePlan.plans.find((p) => p.skill === 'Data Visualization')
  assert.equal(t.lane, 'weave_anchor')
  assert.equal(t.anchorBulletId, 'b1')
  assert.match(t.jdEvidence.label, /18 of 40 JDs/)
  assert.match(t.jdEvidence.label, /SAMPLE/)
  const briefBullet = plan.brief.bullets.find((b) => b.bulletId === 'b1')
  assert.equal(briefBullet.anchorSkills[0].skill, 'Data Visualization')
  const toolPlan = buildBulletEnginePlan({
    bulletItems, existingSkills: ['Excel'],
    missingSkillsEvidence: [{ skill: 'Tableau', count: 18, totalJds: 40, requiredCount: 14, preferredCount: 4 }],
    jdSampleSize: 40, isSampleJdData: true,
  })
  const tableau = toolPlan.weavePlan.plans.find((p) => p.skill === 'Tableau')
  assert.equal(tableau.lane, 'prep_doc_only', 'Excel/dashboard family work Tableau ka saboot nahi (23 Dec 2026)')
  assert.equal(tableau.anchorBulletId, null)
})
check('no anchor -> prep-doc only, never forced', () => {
  const { plans } = planWeaves({
    classified: classifyResumeBullets({ bulletItems: [{ bulletId: 'b1', section: 'experience', text: 'Coordinated vendor meetings' }] }).classified,
    missingSkillsEvidence: [{ skill: 'Kubernetes', count: 10, totalJds: 40, requiredCount: 8, preferredCount: 2 }],
  })
  assert.equal(plans[0].lane, 'prep_doc_only')
})

console.log('== guards (deliberate galtiyaan) ==')
check('keyword drop Pandas/DAX = error with list', () => {
  const res = checkBulletEngine({
    bullets: [
      { bulletId: 'b1', isCurrentRole: false, original: 'Automated reports in Python and Pandas, reducing time by 20%', rewritten: 'Automated reports, reducing time by 20%' },
      { bulletId: 'b2', isCurrentRole: true, original: 'Manage Power BI dashboards with DAX measures', rewritten: 'Manage Power BI dashboards for leadership' },
    ],
  })
  assert.ok(hasType(res, 'keyword_dropped', 'error'))
  const details = res.errors.filter((i) => i.type === 'keyword_dropped').map((i) => i.detail).join(' ')
  assert.match(details, /Pandas/)
  assert.match(details, /DAX/)
})
check('alias rename Postgres -> PostgreSQL is not a drop', () => {
  const res = checkBulletEngine({
    bullets: [{ bulletId: 'b1', isCurrentRole: false, original: 'Wrote Postgres queries for audits', rewritten: 'Wrote PostgreSQL queries for audits' }],
  })
  assert.ok(!hasType(res, 'keyword_dropped'))
})
check('tense flip: past role present tense / current role past tense (irregular led)', () => {
  const res = checkBulletEngine({
    bullets: [
      { bulletId: 'b1', isCurrentRole: false, original: 'Built dashboards', rewritten: 'Build dashboards for leadership' },
      { bulletId: 'b2', isCurrentRole: true, original: 'Lead weekly reviews', rewritten: 'Led weekly reviews' },
    ],
  })
  assert.ok(res.errors.filter((i) => i.type === 'tense').length >= 2)
})
check('ownership inflation contributed -> led = error', () => {
  const res = checkBulletEngine({
    bullets: [{ bulletId: 'b1', isCurrentRole: false, original: 'Contributed to the dashboard migration with the BI team', rewritten: 'Led the dashboard migration for the BI team' }],
  })
  assert.ok(hasType(res, 'ownership_inflation', 'error'))
})
check('summary-only skill claimed proven = error', () => {
  const res = checkBulletEngine({
    bullets: [{ bulletId: 'b1', isCurrentRole: false, original: 'Built Excel reports', rewritten: 'Built Excel reports', provenSkills: ['Kubernetes'] }],
    claimedOnlySkills: ['Kubernetes'],
  })
  assert.ok(hasType(res, 'summary_only_proven_claim', 'error'))
})
check('invented bullet: unknown id + unflagged new bullet', () => {
  const res = checkBulletEngine({
    bullets: [
      { bulletId: 'experience_9_b9', isCurrentRole: false, original: '', rewritten: 'Led a team of 20 engineers' },
      { bulletId: 'new1', isNewAdded: true, needsConfirmation: false, isCurrentRole: false, original: '', rewritten: 'Built Kubernetes pipelines', addedKeywords: ['Kubernetes'] },
    ],
    knownBulletIds: ['b1'],
    knownSkills: ['Excel'],
  })
  assert.ok(res.errors.filter((i) => i.type === 'invented_bullet').length >= 2)
})
check('invented metric guard error; flagged suggested passes guard', () => {
  const bad = checkBulletEngine({
    bullets: [{ bulletId: 'b1', isCurrentRole: false, original: 'Prepared reports', rewritten: 'Prepared reports improving accuracy by 37%' }],
  })
  assert.ok(hasType(bad, 'invented_metric', 'error'))
  const ok = checkBulletEngine({
    bullets: [{ bulletId: 'b1', isCurrentRole: false, original: 'Automated reports', rewritten: 'Automated reports saving 6 hours weekly', addedMetrics: ['6 hours'], metricStatus: 'suggested_unverified', metricBasis: 'The mechanism removes the recurring manual step behind this work, so this size is a modest, checkable estimate for the change described.' }],
  })
  assert.ok(!hasType(ok, 'invented_metric'))
})
check('domain hijack weave (HIPAA into supply-chain bullet) = error', () => {
  const plan = buildBulletEnginePlan({
    bulletItems: supplyItems, existingSkills: ['Power BI'],
    missingSkillsEvidence: [{ skill: 'HIPAA', count: 30, totalJds: 40, requiredCount: 25, preferredCount: 5, tier: 'Core' }],
    jdSampleSize: 40,
  })
  const res = checkBulletEngine({
    bullets: [{ bulletId: 'experience_0_b0', isCurrentRole: true, original: supplyItems[0].text, rewritten: 'Manage inventory dashboards in Power BI with DAX measures ensuring HIPAA compliance', addedKeywords: ['HIPAA'] }],
    weavePlan: plan.weavePlan,
  })
  assert.ok(hasType(res, 'domain_hijack_weave', 'error'))
})
check('one-bullet-one-proof + length guard = review', () => {
  const long = `Reduced reporting time by 30% using Python and Pandas for weekly stakeholder reviews across finance operations leadership teams in multiple regions; increased dashboard adoption by 40% through training and enablement sessions for new analysts joining the team every quarter`
  const res = checkBulletEngine({
    bullets: [{ bulletId: 'b1', isCurrentRole: false, original: 'Reduced reporting time by 30% using Python and Pandas', rewritten: long, addedKeywords: ['Tableau', 'Looker'] }],
  })
  assert.ok(hasType(res, 'one_bullet_one_proof', 'review'))
  assert.ok(hasType(res, 'bullet_too_long', 'review'))
})
check('clean rewrite passes guards', () => {
  const res = checkBulletEngine({
    bullets: [{ bulletId: 'b1', isCurrentRole: false, original: 'Reduced delays by 18% using Python and Pandas', rewritten: 'Cut shipment delays by 18% by automating tracking reports in Python and Pandas' }],
    knownBulletIds: ['b1'],
  })
  assert.equal(res.passed, true, JSON.stringify(res.issues))
})

console.log('== critic loop (STUB rewriteFn) ==')
await checkAsync('retry only failed bullet; passing bullet never re-sent (stub counter)', async () => {
  const calls = []
  const rewriteFn = async ({ bullet, issues }) => { // STUB
    calls.push(bullet.bulletId)
    assert.ok(issues.length > 0 && issues[0].fix)
    return { rewritten: 'Automated reports in Python and Pandas, reducing time by 20%' }
  }
  const out = await runBulletCriticLoop({
    bullets: [
      { bulletId: 'good', isCurrentRole: false, original: 'Built SQL reports for finance', rewritten: 'Built SQL reports for finance stakeholders' },
      { bulletId: 'bad', isCurrentRole: false, original: 'Automated reports in Python and Pandas, reducing time by 20%', rewritten: 'Automated reports, reducing time by 20%' },
    ],
    rewriteFn,
    guardArgs: { knownBulletIds: ['good', 'bad'] },
  })
  assert.equal(out.status, 'passed')
  assert.deepEqual(calls, ['bad'])
  assert.equal(out.rewriteCalls, 1)
})
await checkAsync('retry cap 2 -> honest degraded + admin flag, no fake pass', async () => {
  let calls = 0
  const rewriteFn = async () => { calls += 1; return { rewritten: 'Automated reports, reducing time by 20%' } } // STUB never fixes
  const out = await runBulletCriticLoop({
    bullets: [{ bulletId: 'bad', isCurrentRole: false, original: 'Automated reports in Python and Pandas, reducing time by 20%', rewritten: 'Automated reports, reducing time by 20%' }],
    rewriteFn,
  })
  assert.equal(out.status, 'degraded')
  assert.equal(out.degraded, true)
  assert.equal(calls, 2)
  assert.equal(out.attemptsByBulletId.bad, 2)
  assert.ok(out.adminFlags.some((f) => f.kind === 'bullet_retry_exhausted'))
  assert.ok(out.remainingErrors.length > 0)
})
await checkAsync('no rewriteFn -> degraded, not passed', async () => {
  const out = await runBulletCriticLoop({ bullets: [{ bulletId: 'b1', original: 'Built SQL reports', rewritten: 'Built SQL reports' }] })
  assert.equal(out.status, 'degraded')
  assert.equal(out.reason, 'rewrite_fn_not_configured')
})

console.log('== proof report + brief ==')
check('proof report: SAMPLE label, coverage, retention, transparent quality', () => {
  const plan = buildBulletEnginePlan({
    bulletItems: supplyItems, existingSkills: ['Power BI', 'DAX', 'Python', 'Pandas', 'SQL'],
    missingSkillsEvidence: [
      { skill: 'Tableau', count: 18, totalJds: 40, requiredCount: 14, preferredCount: 4 },
      { skill: 'Python', count: 30, totalJds: 40, requiredCount: 28, preferredCount: 2 },
    ],
    jdSampleSize: 40, isSampleJdData: true,
  })
  const rewritten = [
    { bulletId: 'experience_0_b0', isCurrentRole: true, original: supplyItems[0].text, rewritten: 'Manage inventory dashboards in Power BI with DAX measures for weekly procurement reviews across 4 warehouses' },
    { bulletId: 'experience_0_b1', isCurrentRole: true, original: supplyItems[1].text, rewritten: 'Reduce shipment delays by 18% by automating tracking reports in Python and Pandas' },
    { bulletId: 'projects_0_b0', isCurrentRole: false, original: supplyItems[2].text, rewritten: 'Built a clinical patient dashboard for a local clinic using Excel' },
  ]
  const ev = evaluateRewrittenBullets({ plan, rewrittenBullets: rewritten, jdSampleSize: 40, isSampleJdData: true })
  const pr = ev.proofReport
  assert.match(pr.jdCoverage.sampleLabel, /SAMPLE JD data \(n=40 JDs\)/)
  assert.equal(pr.jdCoverage.before.matchedCount, 1) // Python only
  assert.equal(pr.keywordRetention.retentionPct, 100)
  assert.match(pr.bulletQuality.formula, /action\(20/)
  assert.ok(pr.bulletQuality.beforeAvg != null && pr.bulletQuality.afterAvg != null)
  assert.ok(pr.truthCheck.passed)
})
check('sense weave DOCX default-allow + prep disclosed, JD coverage proof nahi banta', () => {
  // 23 Dec 2026 Aditya decision (strict tool anchor): the sense
  // weave here is the generic label Data Visualization (dashboard
  // work is its evidence). The old Tableau-from-dashboard weave is
  // now an invented tool claim and is blocked — see critic proof
  // check below and verify_strict_tool_anchor.js.
  const plan = buildBulletEnginePlan({
    bulletItems: [{ bulletId: 'b1', section: 'experience', isCurrentRole: false, text: 'Built weekly sales dashboards and KPI reports' }],
    existingSkills: ['Excel'],
    missingSkillsEvidence: [{ skill: 'Data Visualization', count: 18, totalJds: 40, requiredCount: 14, preferredCount: 4 }],
    jdSampleSize: 40, isSampleJdData: true,
  })
  const ev = evaluateRewrittenBullets({
    plan, jdSampleSize: 40, isSampleJdData: true,
    rewrittenBullets: [{ bulletId: 'b1', isCurrentRole: false, original: 'Built weekly sales dashboards and KPI reports', rewritten: 'Designed weekly sales data visualization around stakeholder requirements, saving 5 hours weekly', addedKeywords: ['Data Visualization'], addedMetrics: ['5 hours'], metricStatus: 'suggested_unverified', metricBasis: 'The mechanism removes the recurring manual step behind this work, so this size is a modest, checkable estimate for the change described.', needsConfirmation: true }],
  })
  assert.equal(ev.proofReport.jdCoverage.after.matchedCount, 0, 'default-allowed weave coverage proof nahi')
  assert.deepEqual(ev.proofReport.jdCoverage.defaultAllowedWoven, ['Data Visualization'])
  assert.deepEqual(ev.proofReport.jdCoverage.pendingConfirmation, ['Data Visualization'], 'deprecated alias: woven-unproven')
  assert.equal(ev.proofReport.metricLadder.suggested_unverified, 1)
  // Prep doc mein har added cheez: Data Visualization weave + 5 hours metric.
  assert.equal(ev.proofReport.prepDocEntries.length, 2)
  assert.ok(ev.proofReport.prepDocEntries.some((e) => e.kind === 'woven_skill' && e.skill === 'Data Visualization'))
  assert.ok(ev.proofReport.prepDocEntries.some((e) => e.kind === 'suggested_metric'))
})
check('quality score hisaab: breakdown sums to total, suggested metric = 0 result', () => {
  const c = classifyBullet('Led weekly reviews and reduced reporting time by 30% using Python across 5 teams')
  const s = scoreBullet(c)
  assert.equal(s.breakdown.action + s.breakdown.tool + s.breakdown.scope + s.breakdown.result + s.breakdown.ownership, s.total)
  const s2 = scoreBullet(c, { metricLevel: 'suggested_unverified' })
  assert.equal(s2.breakdown.result, 0)
})
check('brief is light + carries method/tense/metric rule/anchor evidence', () => {
  const plan = buildBulletEnginePlan({
    bulletItems: supplyItems, existingSkills: ['Power BI', 'DAX'],
    missingSkillsEvidence: [{ skill: 'HIPAA', count: 30, totalJds: 40, requiredCount: 25, preferredCount: 5, tier: 'Core' }],
    jdSampleSize: 40, isSampleJdData: true,
  })
  const brief = buildBulletBrief({ classified: plan.classified, weavePlan: plan.weavePlan })
  assert.ok(brief.briefChars < 6000, `briefChars=${brief.briefChars}`)
  assert.equal(brief.bullets[0].tense, 'present')
  assert.ok(brief.bullets[0].method && brief.bullets[0].metricRule)
  assert.equal(brief.secondaryNotes[0].skill, 'HIPAA')
  assert.ok(!brief.missingCoreSkills.includes('HIPAA'))
})

console.log('== fullResumeRewrite wiring (STUB LLM) ==')
const canonical = {
  summary: 'Supply Chain Analyst skilled in Power BI, Python and SQL',
  skills: ['Power BI', 'DAX', 'Python', 'Pandas', 'SQL'],
  experiences: [{
    company: 'LogiCo', role: 'Supply Chain Analyst', dates: 'Jan 2023 - Present', isCurrent: true,
    bullets: [
      'Manage inventory dashboards in Power BI with DAX measures for weekly procurement reviews across 4 warehouses',
      'Reduce shipment delays by 18% by automating tracking reports in Python and Pandas',
    ],
  }],
  projects: [{ name: 'Clinic Dashboard', dates: '2024', bullets: ['Built a clinical patient dashboard for a local clinic using Excel'] }],
  certifications: [], achievements: [], languages: [], links: [], education: [],
}
check('prompt brief carries bulletEngine (method + secondary HIPAA note)', () => {
  const { brief, messages } = buildFullResumeRewritePrompt({
    canonicalResume: canonical, targetRole: 'Supply Chain Analyst',
    missingSkillsEvidence: [{ skill: 'HIPAA', count: 30, totalJds: 40, requiredCount: 25, preferredCount: 5, tier: 'Core' }],
    jdSampleSize: 40,
  })
  assert.ok(brief.bulletEngine)
  assert.equal(brief.bulletEngine.bullets.length, 3)
  assert.equal(brief.bulletEngine.secondaryNotes[0].skill, 'HIPAA')
  assert.match(messages[0].content, /brief\.bulletEngine/)
})
await checkAsync('run pass qualityGate.bulletEngine + proofReport (STUB writer/critic)', async () => {
  const llmGenerate = async (params) => { // STUB, no live LLM
    if (params.purpose === 'resume_qa_critic') {
      return { text: JSON.stringify({ verdict: 'pass', issues: [] }), actualModel: 'stub', provider: 'openrouter' }
    }
    return {
      text: JSON.stringify({
        rewrittenSummary: 'Supply Chain Analyst skilled in Power BI, Python and SQL',
        categorizedSkills: { BI: ['Power BI', 'DAX'], Data: ['Python', 'Pandas', 'SQL'] },
        certifications: [], achievements: [], languages: [], links: [], education: [], projects: [],
        humanRecruiterDiagnosis: [],
        bullets: [
          { bulletId: 'experience_0_b0', rewritten: 'Manage inventory dashboards in Power BI with DAX measures for weekly procurement reviews across 4 warehouses', isNewAdded: false, addedMetrics: [], addedKeywords: [] },
          { bulletId: 'experience_0_b1', rewritten: 'Reduce shipment delays by 18% by automating tracking reports in Python and Pandas', isNewAdded: false, addedMetrics: [], addedKeywords: [] },
          { bulletId: 'projects_0_b0', rewritten: 'Built a clinical patient dashboard for a local clinic using Excel', isNewAdded: false, addedMetrics: [], addedKeywords: [] },
        ],
      }),
      actualModel: 'stub', provider: 'openrouter',
    }
  }
  const out = await runFullResumeRewritePass({
    canonicalResume: canonical, targetRole: 'Supply Chain Analyst',
    missingSkillsEvidence: [{ skill: 'HIPAA', count: 30, totalJds: 40, requiredCount: 25, preferredCount: 5, tier: 'Core' }],
    jdSampleSize: 40, llmGenerate,
  })
  assert.ok(out.qualityGate.bulletEngine, JSON.stringify(out.qualityGate).slice(0, 500))
  assert.ok(out.qualityGate.bulletEngine.proofReport.jdCoverage.sampleLabel)
  assert.equal(out.qualityGate.bulletEngine.weavePlan.secondaryNotes[0], 'HIPAA')
  assert.ok(!out.qualityGate.bulletEngine.weavePlan.missingCoreSkills.includes('HIPAA'))
  assert.equal(typeof out.qualityGate.bulletEngine.guards.passed, 'boolean')
})


console.log('== critic round regressions (22 Dec 2026, adversarial probes) ==')
check('critic metric: spelled/unicode/per-cent tokens match verified, bare number does not verify percent', () => {
  assert.equal(classifyMetric({ original: 'Reduced delays by 30%', rewritten: 'Reduced delays by thirty percent' }).level, 'verified')
  assert.equal(classifyMetric({ original: 'Reduced delays by 35%', rewritten: 'Reduced delays by thirty-five percent' }).level, 'verified')
  assert.equal(classifyMetric({ original: 'Prepared reports', rewritten: 'Improved accuracy by ３０％' }).level, 'suggested_unverified')
  assert.equal(classifyMetric({ original: 'Led a team of 4 analysts', rewritten: 'Improved accuracy by 4 per cent' }).level, 'suggested_unverified')
})
check('critic metric: invented multiplier words (doubled/tenfold) are suggested, DOCX out', () => {
  const m = classifyMetric({ bulletId: 'b1', original: 'Prepared reports', rewritten: 'Doubled report throughput for leadership' })
  assert.equal(m.level, 'suggested_unverified')
  assert.equal(m.unflagged, true)
  assert.equal(m.docxEligible, false)
  assert.equal(classifyMetric({ original: 'Prepared reports', rewritten: 'Achieved tenfold throughput gain' }).level, 'suggested_unverified')
  assert.equal(classifyMetric({ original: 'Doubled throughput', rewritten: 'Doubled throughput for leadership' }).level, 'verified')
})
check('critic metric: incidental fraction/shift words do not derive a percent', () => {
  assert.equal(classifyMetric({ original: 'Attended a half-day workshop on Excel reporting', rewritten: 'Cut reporting time by 50% using Excel' }).level, 'suggested_unverified')
  assert.equal(classifyMetric({ original: 'Prepared first quarter review packs in Excel', rewritten: 'Cut review effort by 25% using Excel' }).level, 'suggested_unverified')
  assert.equal(classifyMetric({ original: 'Worked from 9 to 5 supporting report users', rewritten: 'Cut support effort by 44%' }).level, 'suggested_unverified')
  assert.equal(classifyMetric({ original: 'Cut manual effort by about half', rewritten: 'Cut manual effort by ~50%' }).level, 'derived')
})
check('critic metric: qualifier/range strengthening is not verified', () => {
  assert.notEqual(classifyMetric({ original: 'Improved accuracy by up to 30%', rewritten: 'Improved accuracy by 30%' }).level, 'verified')
  assert.notEqual(classifyMetric({ original: 'Improved accuracy by 10-20%', rewritten: 'Improved accuracy by 20%' }).level, 'verified')
  assert.equal(classifyMetric({ original: 'Improved accuracy by up to 30%', rewritten: 'Improved accuracy by up to 30% for leadership' }).level, 'verified')
})
check('critic metric: declared flag must cover the actual new number', () => {
  const m = classifyMetric({ original: 'Prepared reports', rewritten: 'Improved accuracy by 90%', addedMetrics: ['10%'], metricStatus: 'suggested_unverified', metricBasis: 'The mechanism removes the recurring manual step behind this work, so this size is a modest, checkable estimate for the change described.' })
  assert.equal(m.unflagged, true)
  assert.deepEqual(m.adminFlag.addedMetrics, ['90%'])
  assert.equal(classifyMetric({ original: 'Prepared reports', rewritten: 'Improved accuracy by 90%', addedMetrics: ['banana'], metricStatus: 'suggested_unverified', metricBasis: 'The mechanism removes the recurring manual step behind this work, so this size is a modest, checkable estimate for the change described.' }).unflagged, true)
})
check('critic metric: derived tolerance cannot stack a second claim', () => {
  assert.equal(classifyMetric({ original: 'Cut time by about half', rewritten: 'Cut time by 50% and improved accuracy by 51%' }).level, 'suggested_unverified')
})
check('critic keyword: undeclared DAX/HIPAA weave is an error, declared weave is not', () => {
  const bad = checkBulletEngine({
    bullets: [{ bulletId: 'b1', isCurrentRole: true, original: 'Manage Power BI dashboards for leadership', rewritten: 'Manage Power BI dashboards with DAX measures ensuring HIPAA compliance' }],
  })
  assert.ok(hasType(bad, 'undeclared_skill_weave', 'error'))
  const declared = checkBulletEngine({
    bullets: [{ bulletId: 'b1', isCurrentRole: true, original: 'Manage Power BI dashboards for leadership', rewritten: 'Manage Power BI dashboards with DAX measures', addedKeywords: ['DAX'] }],
  })
  assert.ok(!hasType(declared, 'undeclared_skill_weave', 'error'))
})
check('critic keyword: C/C++/R proven + retained, ETL is not ELT, negated mention is not retention', () => {
  const c = classifyBullet('Built C++ services and C utilities for data processing', { knownSkills: ['C++', 'C'] })
  assert.ok(c.provenSkills.includes('C++') && c.provenSkills.includes('C'))
  assert.ok(classifyBullet('Built R models for forecasting', { knownSkills: ['R'] }).provenSkills.includes('R'))
  const etl = checkBulletEngine({
    bullets: [{ bulletId: 'b1', isCurrentRole: false, original: 'Built ETL pipelines in Python', rewritten: 'Built ELT pipelines in Python' }],
  })
  assert.ok(hasType(etl, 'keyword_dropped', 'error'))
  const neg = checkBulletEngine({
    bullets: [{ bulletId: 'b1', isCurrentRole: false, original: 'Automated reports in Python and Pandas', rewritten: 'Automated reports in Python; no experience with Pandas' }],
  })
  assert.ok(hasType(neg, 'keyword_dropped', 'error'))
})
check('critic domain: tie domains both primary, section variant, HIPAA generic anchor never weaves', () => {
  const tie = buildBulletEnginePlan({
    bulletItems: [
      { bulletId: 'e0', section: 'experience', roleTitle: 'Analyst', isCurrentRole: true, text: 'Manage inventory dashboards for warehouse procurement reviews' },
      { bulletId: 'e1', section: 'experience', roleTitle: 'Analyst', isCurrentRole: true, text: 'Manage clinical patient dashboards for hospital providers' },
    ],
    existingSkills: [],
    missingSkillsEvidence: [{ skill: 'HIPAA', count: 30, totalJds: 40, requiredCount: 25, preferredCount: 5, tier: 'Core' }],
    jdSampleSize: 40,
  })
  assert.notEqual(tie.weavePlan.plans[0].lane, 'secondary_note')
  const generic = buildBulletEnginePlan({
    bulletItems: [
      { bulletId: 'e0', section: 'experience', roleTitle: 'Data Analyst', isCurrentRole: true, text: 'Lead data quality audit and compliance reviews for reporting teams' },
      { bulletId: 'e1', section: 'experience', roleTitle: 'Data Analyst', isCurrentRole: true, text: 'Built SQL reports for finance stakeholders' },
    ],
    existingSkills: ['SQL'],
    missingSkillsEvidence: [{ skill: 'HIPAA', count: 30, totalJds: 40, requiredCount: 25, preferredCount: 5, tier: 'Core' }],
    jdSampleSize: 40,
  })
  assert.equal(generic.weavePlan.plans[0].lane, 'prep_doc_only')
  assert.equal(generic.weavePlan.plans[0].anchorBulletId, null)
  const capital = buildBulletEnginePlan({
    bulletItems: [
      { bulletId: 'e0', section: 'experience', roleTitle: 'Supply Chain Analyst', isCurrentRole: true, text: 'Manage inventory dashboards for warehouse procurement reviews' },
      { bulletId: 'p0', section: 'Projects', roleTitle: 'Clinical Dashboard', isCurrentRole: false, text: 'Built clinical patient dashboard following HIPAA guidelines' },
    ],
    existingSkills: [],
    missingSkillsEvidence: [{ skill: 'HIPAA', count: 30, totalJds: 40, requiredCount: 25, preferredCount: 5, tier: 'Core' }],
    jdSampleSize: 40,
  })
  assert.equal(capital.weavePlan.plans[0].lane, 'secondary_note')
})
check('critic ownership: any rung up inflates (supported->co-led, contributed->sole owner)', () => {
  const a = checkBulletEngine({
    bullets: [{ bulletId: 'b1', isCurrentRole: false, original: 'Supported the dashboard migration', rewritten: 'Co-led the dashboard migration' }],
  })
  assert.ok(hasType(a, 'ownership_inflation', 'error'))
  const b = checkBulletEngine({
    bullets: [{ bulletId: 'b1', isCurrentRole: false, original: 'Contributed to the dashboard migration', rewritten: 'Sole owner of the dashboard migration' }],
  })
  assert.ok(hasType(b, 'ownership_inflation', 'error'))
})
check('critic tense/dates: Till Date and Ongoing are current roles', () => {
  for (const dates of ['Jan 2023 - Till Date', 'Jan 2023 - Ongoing', 'Jan 2023 - To Date']) {
    const plan = buildBulletEnginePlan({
      canonicalResume: {
        summary: '', skills: ['SQL'],
        experiences: [{ company: 'X', role: 'Analyst', dates, bullets: ['Build SQL reports for finance stakeholders'] }],
        projects: [],
      },
    })
    assert.equal(plan.classified[0].isCurrentRole, true, dates)
    assert.equal(plan.brief.bullets[0].tense, 'present', dates)
  }
})
check('critic method: qualitative result under duty wording is recognised; CAR needs a result', () => {
  const m = selectMethod(classifyBullet('Maintain monthly reports improving accuracy for leadership stakeholders'))
  assert.equal(m.outcomeClaimAllowed, true)
  assert.notEqual(m.method, 'scope_only')
  const car = selectMethod({
    bulletId: 'x', type: 'achievement',
    result: { hasResult: false, hasMetric: false },
    problem: { hasProblem: true, evidence: 'legacy' },
    scope: { signals: [] },
  })
  assert.equal(car.method, 'scope_only')
})
check('critic proof: declared/undeclared/new-bullet tool weave coverage proof nahi, strict-tool blocked disclosed', () => {
  // 23 Dec 2026 Aditya decision: Tableau woven into a dashboard
  // bullet that never names Tableau is blocked (not default-allowed),
  // declared or undeclared; coverage proof phir bhi nahi banta.
  const plan = buildBulletEnginePlan({
    bulletItems: [{ bulletId: 'b1', section: 'experience', isCurrentRole: false, text: 'Built weekly sales dashboards and KPI reports' }],
    existingSkills: ['Excel'],
    missingSkillsEvidence: [{ skill: 'Tableau', count: 18, totalJds: 40, requiredCount: 14, preferredCount: 4 }],
    jdSampleSize: 40, isSampleJdData: true,
  })
  const declared = evaluateRewrittenBullets({
    plan, jdSampleSize: 40, isSampleJdData: true,
    rewrittenBullets: [{ bulletId: 'b1', isCurrentRole: false, original: 'Built weekly sales dashboards and KPI reports', rewritten: 'Built weekly sales dashboards in Tableau for leadership', addedKeywords: ['Tableau'] }],
  })
  assert.equal(declared.proofReport.jdCoverage.after.matchedCount, 0)
  assert.deepEqual(declared.proofReport.jdCoverage.defaultAllowedWoven, [])
  assert.deepEqual(declared.proofReport.jdCoverage.blockedSenselessWoven, ['Tableau'])
  assert.deepEqual(declared.proofReport.jdCoverage.pendingConfirmation, ['Tableau'])
  const undeclared = evaluateRewrittenBullets({
    plan, jdSampleSize: 40, isSampleJdData: true,
    rewrittenBullets: [{ bulletId: 'b1', isCurrentRole: false, original: 'Built weekly sales dashboards and KPI reports', rewritten: 'Built weekly sales dashboards in Tableau for leadership' }],
  })
  assert.equal(undeclared.proofReport.jdCoverage.after.matchedCount, 0)
  const newBullet = evaluateRewrittenBullets({
    plan, jdSampleSize: 40, isSampleJdData: true,
    rewrittenBullets: [
      { bulletId: 'b1', isCurrentRole: false, original: 'Built weekly sales dashboards and KPI reports', rewritten: 'Built weekly sales dashboards and KPI reports' },
      { bulletId: 'new1', isNewAdded: true, needsConfirmation: true, isCurrentRole: false, original: '', rewritten: 'Built Tableau dashboards reducing reporting time by 30%' },
    ],
  })
  assert.equal(newBullet.proofReport.jdCoverage.after.matchedCount, 0)
})
check('critic proof: retention never rounds up to 100% while a keyword is dropped', () => {
  const classified = []
  const rewritten = []
  for (let i = 0; i < 200; i += 1) {
    classified.push(classifyBullet('Built SQL reports for finance', { bulletId: `b${i}` }))
    rewritten.push({
      bulletId: `b${i}`, original: 'Built SQL reports for finance',
      rewritten: i === 0 ? 'Built reports for finance' : 'Built SQL reports for finance',
    })
  }
  const pr = buildProofReport({ classifiedOriginals: classified, rewrittenBullets: rewritten })
  assert.equal(pr.keywordRetention.dropped.length, 1)
  assert.ok(pr.keywordRetention.retentionPct < 100)
})
check('critic summary-only: negated bullet skill is claimed-only; alias-proven is not claimed-only', () => {
  const neg = classifyResumeBullets({
    bulletItems: [{ bulletId: 'b1', section: 'experience', text: 'Built Excel reports; no experience with Kubernetes' }],
    skillsSection: ['Excel', 'Kubernetes'],
    summaryText: 'Analyst skilled in Excel and Kubernetes',
  })
  assert.ok(!neg.provenSkills.includes('Kubernetes'))
  assert.ok(neg.claimedOnlySkills.includes('Kubernetes'))
  const alias = classifyResumeBullets({
    bulletItems: [{ bulletId: 'b1', section: 'experience', text: 'Wrote Postgres queries for finance audits' }],
    skillsSection: ['PostgreSQL'],
  })
  assert.deepEqual(alias.claimedOnlySkills, [])
})
check('critic one-proof/length: 3 claims without semicolon flagged; 400+ chars is an error', () => {
  const three = checkBulletEngine({
    bullets: [{ bulletId: 'b1', isCurrentRole: false, original: 'Reduced time by 20% using Python', rewritten: 'Reduced reporting time by 20% using Python, increased dashboard adoption by 30% and cut defect rate by 40%' }],
  })
  assert.ok(hasType(three, 'one_bullet_one_proof', 'review'))
  const long = `Built SQL reports covering ${'finance operations sales marketing procurement logistics warehouse inventory planning forecasting budgeting revenue cost quality compliance audit leadership executive regional global national stakeholder vendor customer provider account territory segment channel product category pricing margin volume capacity service delivery performance risk control governance reporting analytics insight decision support '.repeat(2)}for weekly review cycles`
  assert.ok(long.length > 400)
  const res = checkBulletEngine({
    bullets: [{ bulletId: 'b1', isCurrentRole: false, original: 'Built SQL reports for finance', rewritten: long }],
  })
  assert.ok(hasType(res, 'bullet_too_long', 'error'))
  assert.equal(res.passed, false)
})
await checkAsync('critic loop: retry inventing doubled+HIPAA degrades; review-only is not a clean pass', async () => {
  const out = await runBulletCriticLoop({
    bullets: [{ bulletId: 'bad', isCurrentRole: false, original: 'Automated reports in Python and Pandas, reducing time by 20%', rewritten: 'Automated reports, reducing time by 20%' }],
    rewriteFn: async () => ({ rewritten: 'Automated reports in Python and Pandas, doubled throughput and ensured HIPAA compliance' }),
  })
  assert.equal(out.status, 'degraded')
  const reviewOnly = await runBulletCriticLoop({
    bullets: [{ bulletId: 'b1', isCurrentRole: false, original: 'Built SQL reports for finance', rewritten: `Built SQL reports for finance stakeholders across ${'operations sales marketing procurement logistics warehouse inventory planning forecasting budgeting revenue cost quality compliance audit leadership executive regional global teams and departments with weekly monthly quarterly review cycles for every business unit in the organisation'}` }],
    rewriteFn: async () => ({ rewritten: 'Built SQL reports for finance' }),
  })
  assert.equal(reviewOnly.status, 'passed_with_reviews')
  assert.equal(reviewOnly.rewriteCalls, 0)
})
await checkAsync('critic loop: duplicate bulletIds degrade honestly; retry cap is hard 2', async () => {
  const dup = await runBulletCriticLoop({
    bullets: [
      { bulletId: 'b1', isCurrentRole: false, original: 'Built SQL reports', rewritten: 'Built SQL reports' },
      { bulletId: 'b1', isCurrentRole: false, original: 'Built Excel reports', rewritten: 'Built Excel reports' },
    ],
    rewriteFn: async () => ({ rewritten: 'Built SQL reports' }),
  })
  assert.equal(dup.status, 'degraded')
  assert.equal(dup.reason, 'duplicate_bullet_ids')
  let calls = 0
  const capped = await runBulletCriticLoop({
    bullets: [{ bulletId: 'bad', isCurrentRole: false, original: 'Automated reports in Python and Pandas, reducing time by 20%', rewritten: 'Automated reports, reducing time by 20%' }],
    rewriteFn: async () => { calls += 1; return { rewritten: 'Automated reports, reducing time by 20%' } },
    maxRetries: 5,
  })
  assert.equal(capped.status, 'degraded')
  assert.equal(calls, 2)
})

console.log('== tod-phod round B (22 Dec 2026): negated/competing/hyphen/section/metric ==')
check('roundB negated skill variants are never proven; positive-use controls are', () => {
  for (const t of [
    "Haven't used Pandas in production work",
    'Zero experience with Pandas in prior roles',
    'Zero Pandas experience in prior roles',
    'Pandas experience: nil',
    'Unfamiliar: Pandas and NumPy',
    'Pandas: not used',
    'Experience with Pandas is none',
  ]) assert.ok(!classifyBullet(t).provenSkills.includes('Pandas'), t)
  for (const t of [
    'Not only Pandas but also NumPy powered the analysis',
    'No fewer than 5 dashboards built using Pandas',
    'Built reports with no errors using Pandas',
    'No Pandas experience earlier; built Pandas pipelines in this role',
  ]) assert.ok(classifyBullet(t).provenSkills.includes('Pandas'), t)
})
check('roundB competing tool weave is blocked; adjacent-tool anchor also blocked, generic label allowed', () => {
  for (const [skill, text] of [
    ['Power BI', 'Built sales dashboards in Tableau for leadership reviews'],
    ['Tableau', 'Built sales dashboards in Power BI for leadership reviews'],
    ['PostgreSQL', 'Wrote MySQL queries for finance audits'],
    ['MySQL', 'Wrote PostgreSQL queries for finance audits'],
    ['React', 'Built frontend screens in Angular for checkout flow'],
    ['Snowflake', 'Ran BigQuery queries for warehouse reporting'],
    ['Looker', 'Built KPI dashboards in Tableau for sales'],
  ]) {
    const a = anchorScore(skill, text)
    assert.equal(a.blocked, true, `${skill} <- ${text}`)
    const gate = docxGate([{ bulletId: 'b1', original: text, rewritten: `${text} and ${skill}`, addedKeywords: [skill], addedMetrics: [] }], { missingSkills: [skill] })
    assert.deepEqual(gate.eligibleIds, [], `${skill} gate`)
  }
  // 23 Dec 2026 Aditya decision (strict tool anchor): Excel ->
  // Tableau and Docker -> Kubernetes are complementary tools, but
  // complementary is not evidence — both are invented tool claims
  // and blocked. The generic labels for the same work still anchor.
  assert.equal(anchorScore('Tableau', 'Built weekly Excel reports and dashboards for sales').blocked, true)
  assert.equal(anchorScore('Kubernetes', 'Deployed containers with Docker on cloud servers').blocked, true)
  assert.ok(anchorScore('Data Visualization', 'Built weekly Excel reports and dashboards for sales').score >= 2)
  assert.ok(anchorScore('DevOps', 'Deployed containers with Docker on cloud servers').score >= 2)
  // Migration to the skill proves it; tool named in bullet counts.
  assert.equal(anchorScore('Power BI', 'Migrated reporting from Tableau to Power BI dashboards').score, 3)
  assert.equal(anchorScore('Tableau', 'Built dashboards for sales teams').blocked, true)
  assert.equal(anchorScore('Tableau', 'Built Tableau dashboards for sales teams').score, 3)
  assert.equal(anchorScore('Tableau', 'Zero reporting experience; cleaned shipment records').score, 0)
  assert.equal(anchorScore('Quality Assurance', 'Checked quality of packed shipments daily').score, 0)
})
check('roundB hyphen/bullet-marker bullets classify and tense-check like plain bullets', () => {
  for (const prefix of ['- ', '– ', '• ', '-']) {
    const c = classifyBullet(`${prefix}Built dashboards in Power BI reducing reporting time by 30%`)
    assert.equal(c.actionVerb.word, 'Built', prefix)
    assert.equal(c.type, 'achievement', prefix)
  }
  const res = checkBulletEngine({
    bullets: [{ bulletId: 'b1', isCurrentRole: false, original: 'Built dashboards in Power BI', rewritten: '- Build dashboards in Power BI' }],
    knownSkills: ['Power BI'],
  })
  assert.ok(hasType(res, 'tense', 'error'))
  assert.equal(classifyBullet('- Responsible for maintaining Excel reports').actionVerb.weak, true)
})
check('roundB invented percent/metric variants are unflagged; format equivalents verified', () => {
  for (const rw of [
    'Built dashboards with a 25pc reduction in errors',
    'Built dashboards reducing time by 25-percent',
    'Built dashboards cutting manual effort in half',
    'Built dashboards making reporting twice as fast',
    'Built dashboards a quarter faster than before',
    'Built dashboards saving fifty thousand dollars annually',
    'Built dashboards for dozens of teams',
    'Built dashboards across three regions',
    'Built dashboards with near-zero errors',
  ]) {
    const m = classifyMetric({ original: 'Built dashboards for leadership', rewritten: rw, addedMetrics: [] })
    assert.equal(m.unflagged, true, rw)
    assert.equal(m.docxEligible, false, rw)
  }
  for (const [o, rw] of [
    ['Reduced time by 10%', 'Reduced time by 10.0%'],
    ['Saved $50k annually', 'Saved $50,000 annually'],
    ['Served 500 teams', 'Served five hundred teams'],
  ]) assert.equal(classifyMetric({ original: o, rewritten: rw, addedMetrics: [] }).level, 'verified', `${o} => ${rw}`)
})
check('roundB section/cert drop: substring skill, cert issuer/year swaps caught', () => {
  const sec = (canonical, outputSections, existingSkills = []) =>
    runSectionGuards({ canonicalResume: canonical, bullets: [], outputSections, existingSkills }).issues
  for (const [dropped, remains] of [['SQL', 'MySQL'], ['Java', 'JavaScript'], ['C', 'C++'], ['R', 'React'], ['Data', 'Data Analysis']]) {
    const issues = sec({}, { categorizedSkills: { X: [remains] } }, [dropped])
    assert.ok(issues.some((i) => i.type === 'section_loss'), `${dropped} vs ${remains}`)
  }
  // Parenthetical/synonym preservation still passes clean.
  assert.equal(sec({}, { categorizedSkills: { X: ['Python (Pandas, NumPy)'] } }, ['Pandas']).length, 0)
  assert.equal(sec({}, { categorizedSkills: { X: ['Excel'] } }, ['MS Excel']).length, 0)
  const issuerSwap = sec(
    { certifications: [{ name: 'Data Analytics Certificate', issuer: 'Google', date: '2023' }] },
    { certifications: [{ name: 'Data Analytics Certificate', issuer: 'Microsoft', date: '2023' }] })
  assert.ok(issuerSwap.some((i) => i.type === 'section_loss'))
  const yearDrop = sec({ certifications: ['PMP Certification 2022'] }, { certifications: ['PMP Certification'] })
  assert.ok(yearDrop.some((i) => i.type === 'section_loss'))
  const expiryMove = sec(
    { certifications: ['PMP Certification (expires 2026)'] },
    { certifications: ['PMP Certification (expires 2030)'] })
  assert.ok(expiryMove.some((i) => i.type === 'section_loss'))
  assert.ok(expiryMove.some((i) => i.type === 'invented_section_item'))
})


console.log(`\n${passed} passed, ${failed} failed (STUB LLM, SAMPLE data)`)
if (failed > 0) { console.log(failures.join('\n')); process.exit(1) }
