/**
 * Lane B (28 Dec 2026) critic/repair weightage — stub verify, NO paid
 * calls, NO push. Rule: critic exact fault -> precise repair first
 * (full detailed brief: span/field, rule, expected fix, supplied
 * facts only); deterministic fallback only if repair fails
 * validation; block NEVER on a small fault; report never waste.
 * Run: node tests/verify_critic_repair_weightage_laneB_28dec.js
 */
import assert from 'node:assert'
import { judgeDiagnosis } from '../services/dynamicDiagnosis/diagnosisJudge.js'
import { buildCauseDossier } from '../services/dynamicDiagnosis/causeDossier.js'
import { runDynamicDiagnosisDirect, repairDiagnosisDeterministic }
  from '../services/dynamicDiagnosis/dynamicDiagnosisDirect.js'
import { checkLinkedInCopy, applyLinkedInCritic, deterministicLinkedInRepair }
  from '../agents/linkedin/linkedinCritic27Dec.js'
import { validateActionPlanOutput, generateDynamicActionPlan }
  from '../services/dynamicActionPlanAgent.js'
import { chooseFinalResumeHeadline } from '../agents/resume/synthesis/fullResumeRewrite.js'

let pass = 0, fail = 0
const t = (name, fn) => { try { fn(); pass++; console.log('PASS', name) } catch (e) { fail++; console.log('FAIL', name, '-', e.message) } }
const ta = async (name, fn) => { try { await fn(); pass++; console.log('PASS', name) } catch (e) { fail++; console.log('FAIL', name, '-', e.message) } }

// ---------- Diagnosis ----------
const diagInput = {
  answers: { visa: 'F1 OPT', targetRole: 'Data Analyst', applications90d: 300,
    recruiterScreens: 15, technicalRounds: 8, finalRounds: 3, offers: 0,
    searchMethods: ['LinkedIn Easy Apply'] },
  targetRole: 'Data Analyst', resumeAgent: null,
  keywordAlignment: { matchedInExperience: ['SQL', 'Python'],
    missingFromResume: ['Kafka', 'Terraform'], skillsOnlyUnverified: [], marketMatchPct: 40 },
  funnelStages: { applications90d: 300, recruiterScreens: 15, technicalRounds: 8, finalRounds: 3, offers: 0 },
  resumeJson: { experiences: [{ title: 'Data Analyst', company: 'SampleCo', bullets: ['Built SQL reports'] }] },
}
const dossier = buildCauseDossier(diagInput)
const goodDiagnosis = {
  bottleneck: { title: 'Resume is screened out: Kafka and Terraform proof missing', stage: 'screening',
    summary: 'You sent 300 applications and got 15 recruiter screens, a 5% application-to-screen rate. Screeners do not see Kafka or Terraform proven in dated bullets, while Python proof is present.' },
  primaryCause: { statement: 'Kafka and Terraform are missing from dated bullets for Data Analyst roles.',
    mechanism: 'Recruiter filters search for Kafka and Terraform; Python alone does not match those filters, so the resume stops before a human call.',
    evidenceRefs: ['E1', 'E13'], confidence: 'medium', confidenceReason: 'Funnel and keyword evidence point the same way.' },
  alternativeCause: { statement: 'OPT sponsorship filtering may cut some applications before screening.',
    evidenceRefs: ['E9'], whyLessLikely: 'Screens still happened, so the filter is not total.',
    whatWouldConfirm: 'Sponsor-matched applications converting at a higher rate.' },
  unknowns: ['LinkedIn data not provided; profile quality is unknown.'],
  playbookFit: { usedSituationIds: [], rejectedSituationIds: [], note: 'No situation fits cleanly.' },
  commentResponse: '',
  firstTest: { action: 'Prove Kafka in one dated bullet from real work, then send a targeted batch.',
    timeframeDays: 7, successSignal: 'Screens rise in the targeted batch.',
    failureSignal: 'No screen movement: constraint sits earlier.' },
}
const smallFaultDiagnosis = JSON.parse(JSON.stringify(goodDiagnosis))
smallFaultDiagnosis.successProbability = 80
smallFaultDiagnosis.bottleneck.stage = 'Screening'
smallFaultDiagnosis.bottleneck.summary = `A results-driven profile: ${smallFaultDiagnosis.bottleneck.summary}`
smallFaultDiagnosis.primaryCause.confidence = 'MEDIUM'
smallFaultDiagnosis.primaryCause.evidenceRefs = ['E1', 'E13', 'E987']
smallFaultDiagnosis.playbookFit.usedSituationIds = ['SIT-99']
smallFaultDiagnosis.commentResponse = 'Invented concern answer the candidate never wrote.'
smallFaultDiagnosis.firstTest.timeframeDays = 99

t('diagnosis: good fixture passes judge (fixture sanity)', () => {
  const j = judgeDiagnosis({ diagnosis: goodDiagnosis, dossier, playbookReference: [] })
  assert.equal(j.pass, true, JSON.stringify(j.flags))
})
t('diagnosis: small faults flag with exact field + Expected fix (precise brief)', () => {
  const j = judgeDiagnosis({ diagnosis: smallFaultDiagnosis, dossier, playbookReference: [] })
  assert.equal(j.pass, false)
  for (const f of j.flags) assert.match(f, /Expected fix:/, f)
  assert.ok(j.flags.some((f) => /bottleneck\.summary/.test(f) && /results-driven/.test(f)), JSON.stringify(j.flags))
})
t('diagnosis: offer-holder / title-stage flags are precise, not generic', () => {
  const d2 = { ...dossier, funnel: { ...dossier.funnel, hasOffer: true } }
  const bad = JSON.parse(JSON.stringify(goodDiagnosis))
  const j = judgeDiagnosis({ diagnosis: bad, dossier: d2, playbookReference: [] })
  const f = j.flags.find((x) => /Offer-holder/.test(x)) || ''
  assert.match(f, /bottleneck\.title/); assert.match(f, /Expected fix:/)
})
t('diagnosis: deterministic repair fixes small faults, invents nothing, re-judges pass', () => {
  const { diagnosis, applied } = repairDiagnosisDeterministic(smallFaultDiagnosis, dossier, [])
  assert.ok(applied.length >= 5, JSON.stringify(applied))
  assert.equal(diagnosis.successProbability, undefined)
  assert.equal(diagnosis.firstTest.timeframeDays, 30)
  assert.equal(diagnosis.commentResponse, '')
  const j = judgeDiagnosis({ diagnosis, dossier, playbookReference: [] })
  assert.equal(j.pass, true, JSON.stringify(j.flags))
})
await ta('diagnosis: LLM repair brief first, deterministic tier second, no small-fault block/waste', async () => {
  const seen = []
  const r = await runDynamicDiagnosisDirect({ ...diagInput, userId: 'laneB-small' }, {
    generateFn: async ({ messages, attempt }) => {
      seen.push({ attempt, user: messages[1].content })
      return { text: JSON.stringify(smallFaultDiagnosis) }
    },
  })
  assert.equal(seen.length, 2, 'identical repeat flags stop the re-roll (no 3rd paid call)')
  assert.match(seen[1].user, /REPAIR BRIEF/)
  assert.match(seen[1].user, /FAULT:.*Expected fix:/s)
  assert.match(seen[1].user, /YOUR PREVIOUS DIAGNOSIS/)
  assert.equal(r.status, 'SUCCESS', JSON.stringify(r.judge?.flags))
  assert.equal(r.deterministicRepair.pass, true)
  assert.ok(r.diagnosis && !r.fallbackDiagnosis, 'real diagnosis ships, not the template fallback')
})
await ta('diagnosis: unfixable fault -> labelled deterministic fallback only after repair fails', async () => {
  const bad = JSON.parse(JSON.stringify(goodDiagnosis))
  bad.bottleneck.summary += ' You sent 999 applications and will definitely get an offer.'
  const r = await runDynamicDiagnosisDirect({ ...diagInput, userId: 'laneB-bad' }, {
    generateFn: async () => ({ text: JSON.stringify(bad) }),
  })
  assert.equal(r.status, 'JUDGE_REJECTED')
  assert.ok(r.fallbackDiagnosis?.isFallback, 'labelled fallback ships, report not wasted')
  assert.equal(r.diagnosis, null)
})

// ---------- LinkedIn headline/about ----------
const CTX = { targetRole: 'Data Analyst', provenSkills: ['SQL', 'Python', 'Tableau', 'Power BI'],
  companies: ['SampleCo'], metrics: ['Cut reporting time 30% at SampleCo'] }
const GENERIC_H = [
  { headline: 'Aspiring Data Analyst | results-driven team player' },
  { headline: 'Seasoned professional | passionate about data' },
]
const GENERIC_ABOUT = 'Dynamic professional with a holistic approach and robust skill set. Detail-oriented team player seeking new opportunities.'
const STRONG_ABOUT = ('Data Analyst at SampleCo building SQL and Python reporting for operations teams. '
  + 'Cut reporting time 30% at SampleCo by automating weekly Tableau dashboards used by 12 regions. '
  + 'Power BI models replaced manual Excel packs, and Python checks catch bad rows before leadership reviews. ').repeat(3)

t('linkedin: deterministic repair uses supplied facts only and improves score', () => {
  const before = checkLinkedInCopy({ headlines: GENERIC_H, aboutText: GENERIC_ABOUT }, CTX)
  const det = deterministicLinkedInRepair({ headlines: GENERIC_H, aboutText: GENERIC_ABOUT }, CTX, {})
  const after = checkLinkedInCopy({ headlines: det.headlines, aboutText: det.aboutText }, CTX)
  assert.ok(det.applied.length >= 3, JSON.stringify(det.applied))
  assert.ok(after.genericScore < before.genericScore, `${before.genericScore} -> ${after.genericScore}`)
  assert.ok(det.headlines.every((h) => /\bOpen to Work\b/.test(h.headline) && h.headline.length <= 220))
  assert.ok(!/results-driven|team player|Aspiring/.test(det.headlines.map((h) => h.headline).join(' ')))
})
await ta('linkedin: bad LLM fix -> deterministic tier ships better copy, never generic rollback', async () => {
  const bad = JSON.stringify({ headlineFixes: [
    { index: 0, headline: 'Dynamic professional | synergistic team player | Open to Work' },
    { index: 1, headline: 'Seasoned professional | Open to Work' }],
    aboutFix: 'Dynamic professional with holistic approach and robust skill set.' })
  const r = await applyLinkedInCritic({ headlines: GENERIC_H, aboutRewrite: { fullText: GENERIC_ABOUT } }, CTX,
    { generateFn: async () => ({ text: bad }) })
  assert.equal(r.critic.rolledBack, false, JSON.stringify(r.adminFlags))
  assert.ok(r.critic.deterministicRepair?.applied.length, 'deterministic tier recorded')
  assert.ok(r.critic.genericScore.after < r.critic.genericScore.before)
  assert.ok(r.adminFlags.some((f) => f.reason === 'deterministic_repair_applied'), 'not silent')
})
await ta('linkedin: per-field acceptance — good headline fix ships despite bad About fix', async () => {
  const fix = JSON.stringify({ headlineFixes: [
    { index: 0, headline: 'Data Analyst | SQL, Python, Tableau | Open to Work' },
    { index: 1, headline: 'Data Analyst | Power BI, SQL | Cut reporting time 30% | Open to Work' }],
    aboutFix: 'Short generic blurb that shrinks the about badly and says nothing specific at all here.' })
  const r = await applyLinkedInCritic({ headlines: GENERIC_H, aboutRewrite: { fullText: STRONG_ABOUT } }, CTX,
    { generateFn: async () => ({ text: fix }) })
  assert.ok(r.headlines[0].headline.includes('SQL, Python, Tableau'), JSON.stringify(r.headlines))
  assert.equal(r.aboutRewrite.fullText, STRONG_ABOUT, 'strong About not replaced by the bad fix')
})
await ta('linkedin: critic unavailable -> deterministic tier, fenced JSON repair parses', async () => {
  const r1 = await applyLinkedInCritic({ headlines: GENERIC_H, aboutRewrite: { fullText: GENERIC_ABOUT } }, CTX, {})
  assert.ok(r1.critic.deterministicRepair?.applied.length, JSON.stringify(r1.adminFlags))
  assert.ok(r1.critic.genericScore.after < r1.critic.genericScore.before)
  const fenced = '```json\n' + JSON.stringify({ headlineFixes: [
    { index: 0, headline: 'Data Analyst | SQL, Python, Tableau | Open to Work' },
    { index: 1, headline: 'Data Analyst | Power BI, SQL | Open to Work' }],
    aboutFix: STRONG_ABOUT }) + '\n```'
  const r2 = await applyLinkedInCritic({ headlines: GENERIC_H, aboutRewrite: { fullText: GENERIC_ABOUT } }, CTX,
    { generateFn: async () => ({ text: fenced }) })
  assert.equal(r2.critic.callCount, 1)
  assert.ok(r2.headlines[0].headline.includes('SQL, Python, Tableau'), 'fenced repair applied, not rolled back')
})

// ---------- Action plan ----------
t('plan: validate faults are precise (fault + location + expected)', () => {
  const v = validateActionPlanOutput({ text: JSON.stringify({ sevenDayQuickPlan: [{ day: 1, steps: [] }], milestonePathway: [] }) })
  assert.equal(v.ok, false)
  for (const f of v.faults) { assert.ok(f.fault && f.location && f.expected, JSON.stringify(f)) }
  assert.ok(v.faults.some((f) => f.location === 'sevenDayQuickPlan[0].steps'))
})
const planDay = (i) => ({ day: i + 1, title: `Day ${i + 1}`, action: 'Do the concrete task',
  steps: ['Step one concrete', 'Step two concrete', 'Step three concrete'],
  deliverable: 'Artifact', metricTarget: 'Done' })
const planMile = (p) => ({ period: p, goal: 'Goal', actions: ['A1', 'A2', 'A3'],
  deliverable: 'D', successSignal: 'S' })
await ta('plan: invalid shape -> precise repair brief on retry (not identical re-roll), then ships', async () => {
  const calls = []
  const valid = { recruiterVerdict: 'Verdict.', coldOutreachScript: 'Hi there.',
    hiringManagerSearchQuery: 'Head of Data',
    priorityActions: [1, 2, 3].map((i) => ({ title: `P${i}`, steps: ['s1', 's2', 's3'] })),
    sevenDayQuickPlan: Array.from({ length: 7 }, (_, i) => planDay(i)),
    milestonePathway: ['30 Days', '60 Days', '90 Days'].map(planMile) }
  const r = await generateDynamicActionPlan({
    targetRole: 'Data Analyst', answers: {}, resumeJson: {},
    verifiedSkills: ['SQL'], missingSkills: ['Kafka'],
    options: { generateFn: async (req) => {
      calls.push(req.messages.map((m) => m.content).join('\n'))
      return { text: JSON.stringify(calls.length === 1
        ? { sevenDayQuickPlan: [planDay(0)], milestonePathway: [] } : valid) }
    } },
  })
  assert.equal(calls.length, 2)
  assert.match(calls[1], /REPAIR BRIEF/)
  assert.match(calls[1], /FAULT:.*LOCATION: sevenDayQuickPlan.*EXPECTED FIX:/s)
  assert.notEqual(calls[1], calls[0], 'retry is a repair, not an identical re-roll')
  assert.equal(r.isDynamic, true)
  assert.equal(r.sevenDayQuickPlan.length, 7)
})
await ta('plan: small fault (thin priorityActions) -> deterministic fill + admin flag, plan not wasted', async () => {
  const thin = { sevenDayQuickPlan: Array.from({ length: 7 }, (_, i) => planDay(i)),
    milestonePathway: ['30 Days', '60 Days', '90 Days'].map(planMile) }
  const r = await generateDynamicActionPlan({
    targetRole: 'Data Analyst', answers: {}, resumeJson: {},
    verifiedSkills: ['SQL'], missingSkills: ['Kafka'],
    options: { generateFn: async () => ({ text: JSON.stringify(thin) }) },
  })
  assert.equal(r.isDynamic, true, 'good days+milestones ship; no template waste')
  assert.equal(r.priorityActions.length, 3, 'deterministic fill completes the cards')
  assert.ok(r.deterministicFilledFields?.includes('priorityActions'), JSON.stringify(r.deterministicFilledFields))
  assert.ok(r.adminFlags?.some((f) => f.kind === 'action_plan_deterministic_fill'), 'fill is not silent')
})

// ---------- Resume headline ----------
t('resume headline: specific honest canonical kept; generic/wall-only -> proven built', () => {
  const built = 'Data Analyst — SQL / Python'
  const base = { builtHeadline: built, targetRole: 'Data Analyst',
    provenTools: ['SQL', 'Python'], claimedSkills: ['SQL', 'Python', 'Kafka'] }
  assert.equal(chooseFinalResumeHeadline({ ...base,
    canonicalHeadline: 'Data Analyst | Supply Chain | SQL, Python' }),
    'Data Analyst | Supply Chain | SQL, Python')
  assert.equal(chooseFinalResumeHeadline({ ...base,
    canonicalHeadline: 'Aspiring professional | results-driven team player' }), built)
  assert.equal(chooseFinalResumeHeadline({ ...base,
    canonicalHeadline: 'Data Analyst | Kafka, Terraform' }), built,
    'wall-only unproven skill must not headline')
  assert.equal(chooseFinalResumeHeadline({ ...base, canonicalHeadline: '' }), built)
  assert.equal(chooseFinalResumeHeadline({ ...base,
    canonicalHeadline: 'Supply Chain Analyst | SQL dashboards' }),
    'Supply Chain Analyst | SQL dashboards', 'proven tool makes it specific even off-target title')
})

console.log(`\n${pass}/${pass + fail} pass (${Math.round(100 * pass / (pass + fail))}%)`)
process.exit(fail ? 1 : 0)
