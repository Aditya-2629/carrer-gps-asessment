// Lane E critic->specific-reprompt->rewrite loop closure (28 Dec night).
// Hostile stub only — NO paid call. Proves: prep reprompt loop,
// LinkedIn bounded 2-round loop, plan repeat/alreadyTried faults in
// the repair brief + shipped revalidation, deterministic fallback
// only after loop failure, remainder flagged.
import assert from 'node:assert'
import { applyLinkedInCritic, checkLinkedInCopy }
  from '../agents/linkedin/linkedinCritic27Dec.js'
import { generateInterviewPrepDoc, prepCriticFaults, PREP_CRITIC_MAX_ROUNDS }
  from '../services/prepDocGenerator.js'
import { validateActionPlanOutput, shippedPlanValidation, generateDynamicActionPlan }
  from '../services/dynamicActionPlanAgent.js'
import { synthesisOutputFaults } from '../services/reportGeneration.js'

let pass = 0, fail = 0
const t = (name, fn) => { try { fn(); pass++; console.log('PASS', name) }
  catch (e) { fail++; console.log('FAIL', name, '-', e.message) } }
const ta = async (name, fn) => { try { await fn(); pass++; console.log('PASS', name) }
  catch (e) { fail++; console.log('FAIL', name, '-', e.message) } }

// ---------- LinkedIn: round1 partial, round2 exact remainder ----------
const liCtx = { targetRole: 'Data Analyst',
  provenSkills: ['SQL', 'Python', 'Tableau'], companies: ['Acme'],
  metrics: ['cut report time by 30%'] }
const liAbout = 'Data Analyst at Acme. I build SQL pipelines and Python checks for weekly reporting across operations. '
  + 'My Tableau dashboards serve the operations team every Monday morning with fresh numbers and clear definitions. '
  + 'One result from that work: cut report time by 30%. I document every metric definition so each team reads the same figure. '
  + 'I partner with operations leads on SQL evidence, Python validation and Tableau views that answer real weekly questions.'
await ta('linkedin: 2-round loop, round2 brief = exact remaining fault, shipped revalidated clean', async () => {
  const prompts = []
  const stub = async ({ messages }) => {
    prompts.push(messages[1].content)
    if (prompts.length === 1) return { text: JSON.stringify({
      headlineFixes: [{ index: 0,
        headline: 'Data Analyst | SQL, Python | Open to Work' }],
      aboutFix: '' }) }
    return { text: JSON.stringify({
      headlineFixes: [{ index: 0,
        headline: 'Data Analyst | SQL, Python, Tableau | Open to Work' }],
      aboutFix: '' }) }
  }
  // Round1 headline still generic? SQL+Python = 2 touches, role, OTW
  // -> clean. Use a round1 fix that leaves generic phrase behind.
  const stub2 = async ({ messages }) => {
    prompts.push(messages[1].content)
    if (prompts.length === 1) return { text: JSON.stringify({
      headlineFixes: [{ index: 0,
        headline: 'Data Analyst | SQL, results-driven | Open to Work' }],
      aboutFix: '' }) }
    return { text: JSON.stringify({
      headlineFixes: [{ index: 0,
        headline: 'Data Analyst | SQL, Python, Tableau | Open to Work' }],
      aboutFix: '' }) }
  }
  void stub
  const out = await applyLinkedInCritic(
    { headlines: ['Aspiring professional seeking new opportunities'],
      aboutRewrite: { fullText: liAbout } },
    liCtx, { generateFn: stub2 })
  assert.equal(out.critic.callCount, 2, JSON.stringify(out.critic))
  assert.equal(out.critic.rounds.length, 2)
  assert.ok(prompts[1].includes('generic_phrase'), prompts[1])
  assert.ok(prompts[1].includes('results-driven'), prompts[1])
  assert.ok(prompts[1].includes('EXPECTED FIX'), prompts[1])
  const shipped = checkLinkedInCopy(
    { headlines: out.headlines, aboutText: out.aboutRewrite.fullText }, liCtx)
  assert.equal(shipped.flags.length, 0, JSON.stringify(shipped.flags))
  assert.equal(out.adminFlags.length, 0)
})

await ta('linkedin: hostile stub never improves -> bounded 2 calls max, deterministic after loop, remainder flagged', async () => {
  let calls = 0
  const stub = async () => { calls++; return { text: JSON.stringify({
    headlineFixes: [{ index: 0, headline: 'Aspiring guru | Open to Work' }],
    aboutFix: '' }) } }
  const out = await applyLinkedInCritic(
    { headlines: ['Aspiring professional seeking new opportunities'],
      aboutRewrite: { fullText: liAbout } },
    liCtx, { generateFn: stub })
  assert.ok(calls <= 2, `calls=${calls}`)
  assert.ok(out.critic.rounds.length >= 1)
  assert.ok(out.adminFlags.length >= 1, 'remainder must be flagged')
})

await ta('linkedin: clean copy -> 0 critic calls (no paid waste)', async () => {
  let calls = 0
  const out = await applyLinkedInCritic(
    { headlines: ['Data Analyst | SQL, Python, Tableau | Open to Work'],
      aboutRewrite: { fullText: liAbout } },
    liCtx, { generateFn: async () => { calls++; return { text: '{}' } } })
  assert.equal(calls, 0)
  assert.equal(out.critic.ran, false)
})

// ---------- Prep: critic faults + reprompt loop ----------
const prepUserDoc = () => ({
  answers: { targetRole: 'Data Analyst' },
  resumeJson: { candidate: { name: 'Test Candidate' },
    summary: 'Data Analyst with SQL and Python reporting work at Acme.',
    experiences: [{ role: 'Data Analyst', company: 'Acme',
      dates: '2022 - Present',
      bullets: ['Built SQL reports for operations team at Acme every week',
        'Automated Python checks for weekly data quality reviews'] }],
    projects: [], skills: ['SQL', 'Python'] },
  aiReport: { fullResumeRewrite: { bullets: [{
    bulletId: 'exp_0_b0', company: 'Acme',
    original: 'Built SQL reports for operations team at Acme every week',
    rewritten: 'Built SQL reports for operations team at Acme, cutting report time by 30%',
    addedKeywords: ['SQL'], addedMetrics: ['30%'] }] } },
  save: async () => {},
})
const goodPrep = () => ({
  executiveBrief: { summary: 'Data Analyst ready to defend SQL reporting work at Acme, with the suggested metric as the main defense risk to verify before interviews.',
    strongestSignals: ['SQL reporting at Acme'], totalPrepHours: 4,
    riskCounts: { high: 1, medium: 0, low: 0 } },
  addedInRewrite: [{ item: '30%', type: 'metric',
    basis: 'The 30% size fits weekly SQL report automation scope at Acme.',
    defenseTip: 'Explain how 30% was counted over the weekly report cycle.',
    swapInstruction: 'Swap 30% with your real measured report time saving.',
    verifyInstruction: 'Verify 30% against your report run records before sending.' }],
  top5Questions: [1, 2, 3, 4, 5].map((i) => ({ rank: i,
    claimTitle: `SQL reporting claim ${i}`,
    question: `How did you build the SQL report in week ${i} at Acme?`,
    whyAsked: 'Checks ownership of the SQL work.',
    quickTip: 'Lead with your exact part in the SQL report.' })),
  claims: [1, 2, 3, 4, 5, 6].map((i) => ({ title: `SQL report claim ${i}`,
    domainTag: 'Data', riskLevel: 'MEDIUM',
    resumeQuote: 'Built SQL reports for operations team at Acme every week',
    whereInterviewersProbe: [{ gapTitle: 'Scope', risk: 'MEDIUM',
      explanation: 'What part of the SQL report was yours?' }],
    questions: [{ difficulty: 3,
      question: `Walk me through SQL report ${i} at Acme.`,
      whyAsked: 'Checks real ownership.',
      goodAnswerCovers: ['Context in one line', 'Your exact part', 'Result source'] }] })),
  prepPlan: [1, 2, 3, 4, 5, 6].map((i) => ({ area: `Defend area ${i}`,
    priority: 'HIGH', estMinutes: 30,
    summary: `Rehearse SQL defence point ${i} out loud once.` })),
})

t('prep critic: missing DEFEND entry + shape faults are exact fault/location/expected', () => {
  const faults = prepCriticFaults(
    { addedInRewrite: [], claims: [], top5Questions: [], prepPlan: [] },
    { expectedDefendItems: [{ kind: 'suggested_metric', bulletId: 'exp_0_b0', metric: '30%' }] })
  assert.ok(faults.some((f) => f.fault.includes('30%') && f.location === 'addedInRewrite'
    && f.expected.includes('basis')), JSON.stringify(faults))
  assert.ok(faults.every((f) => f.fault && f.location && f.expected))
  assert.equal(PREP_CRITIC_MAX_ROUNDS, 2)
})

await ta('prep: hostile first output -> specific reprompt -> revalidated clean, no deterministic remainder', async () => {
  const prompts = []
  const stub = async ({ messages, purpose }) => {
    prompts.push({ purpose, text: messages.map((m) => m.content).join('\n') })
    if (prompts.length === 1) return { text: JSON.stringify({
      ...goodPrep(), addedInRewrite: [], claims: [], top5Questions: [] }) }
    return { text: JSON.stringify(goodPrep()) }
  }
  const { prepDoc, meta } = await generateInterviewPrepDoc(
    prepUserDoc(), { force: true, generateFn: stub })
  assert.equal(prompts.length, 2, JSON.stringify(prompts.map((p) => p.purpose)))
  assert.equal(prompts[1].purpose, 'interview_prep_doc_repair')
  assert.ok(prompts[1].text.includes('REPAIR BRIEF'), prompts[1].text.slice(0, 400))
  assert.ok(prompts[1].text.includes('30%'))
  assert.ok(prompts[1].text.includes('YOUR PREVIOUS OUTPUT'))
  assert.equal(meta.criticLoop.rounds.length, 1)
  assert.equal(meta.criticLoop.rounds[0].accepted, true)
  assert.equal(meta.criticLoop.remainingFaults.length, 0,
    JSON.stringify(meta.criticLoop.remainingFaults))
  assert.equal(meta.shippedValidation.ok, true)
  assert.ok(prepDoc.addedInRewrite.some((e) => e.item === '30%'))
})

await ta('prep: hostile stub never fixes -> bounded rounds, deterministic DEFEND after loop, remainder flagged in meta', async () => {
  let calls = 0
  const stub = async () => { calls++; return { text: JSON.stringify({
    ...goodPrep(), addedInRewrite: [], claims: [], top5Questions: [] }) } }
  const { prepDoc, meta } = await generateInterviewPrepDoc(
    prepUserDoc(), { force: true, generateFn: stub })
  assert.ok(calls <= 1 + PREP_CRITIC_MAX_ROUNDS, `calls=${calls}`)
  assert.equal(meta.criticLoop.deterministicFallbackAfterLoop, true)
  assert.ok(meta.criticLoop.remainingFaults.length > 0)
  assert.equal(meta.needsAdminReview, true)
  // Deterministic DEFEND still ships a defended metric (USP not cut).
  assert.equal(meta.shippedValidation.ok, true)
  assert.ok(prepDoc.addedInRewrite.some((e) => e.item === '30%'))
})

// ---------- Plan: repeat/alreadyTried in brief + shipped revalidate ----------
const planCtx = { targetRole: 'Data Analyst', answers: {},
  verifiedSkills: ['SQL'], missingSkills: ['Tableau'],
  presentCompany: 'Acme', linkedinDataAvailable: false,
  alreadyTried: ['Rewrote resume for ATS'] }
const dayCard = (i, step) => ({ day: i + 1, title: `Day ${i + 1} SQL proof`,
  action: `Data Analyst SQL work at Acme day ${i + 1}`, steps: [step],
  deliverable: 'proof line', metricTarget: 'replies' })
const planJson = (steps) => JSON.stringify({
  recruiterVerdict: 'Data Analyst SQL proof at Acme is the constraint.',
  priorityActions: [],
  sevenDayQuickPlan: steps.map((s, i) => dayCard(i, s)),
  milestonePathway: [0, 1, 2].map((i) => ({ period: `${30 * (i + 1)} Days`,
    goal: `Data Analyst SQL milestone ${i + 1} at Acme`,
    actions: [`Milestone ${i + 1}: prove Tableau work with SQL evidence from Acme reporting`],
    deliverable: 'd', successSignal: 's' })),
})
const distinctSteps = [
  'Write one dated SQL proof line from Acme reporting for Data Analyst posts.',
  'Check two Data Analyst posts for Tableau words your Acme SQL work proves.',
  'Say your Python data quality story from Acme out loud once, timed.',
  'List Tableau gaps against SQL evidence and pick one chart to rebuild.',
  'Draft a hiring manager note naming SQL proof and Tableau learning plan.',
  'Track replies per ten Data Analyst applications with match level noted.',
  'Review which SQL proof line earned replies and keep the stronger opener.',
]

t('plan validator: duplicate step is a critic fault with exact location/expected', () => {
  const steps = [...distinctSteps]
  steps[3] = steps[0]
  const r = validateActionPlanOutput({ text: planJson(steps) }, planCtx)
  assert.equal(r.ok, false)
  assert.ok(r.faults.some((f) => /duplicate/.test(f.fault) && f.expected),
    JSON.stringify(r.faults))
})

t('plan validator: alreadyTried repeat is a critic fault, not deterministic-only', () => {
  const steps = [...distinctSteps]
  steps[0] = 'Rewrite your resume for ATS keywords again and reapply everywhere.'
  const r = validateActionPlanOutput({ text: planJson(steps) }, planCtx)
  assert.ok(r.faults.some((f) => /already tried/.test(f.fault)),
    JSON.stringify(r.faults))
})

t('plan shipped revalidation: clean shipped plan passes, faulty shipped plan faults', () => {
  const clean = JSON.parse(planJson(distinctSteps))
  assert.equal(shippedPlanValidation(clean, planCtx).ok, true,
    JSON.stringify(shippedPlanValidation(clean, planCtx).faults))
  const bad = JSON.parse(planJson(distinctSteps))
  bad.sevenDayQuickPlan[2].steps = [bad.sevenDayQuickPlan[0].steps[0]]
  assert.equal(shippedPlanValidation(bad, planCtx).ok, false)
})

await ta('plan: hostile duplicate first, repair brief carries repeat fault, shipped plan revalidated', async () => {
  const prompts = []
  const stub = async ({ messages }) => {
    prompts.push(messages.map((m) => m.content).join('\n'))
    if (prompts.length === 1) {
      const steps = [...distinctSteps]; steps[3] = steps[0]
      return { text: planJson(steps), actualModel: 'openai/gpt-oss-120b' }
    }
    return { text: planJson(distinctSteps), actualModel: 'openai/gpt-oss-120b' }
  }
  const plan = await generateDynamicActionPlan({
    targetRole: 'Data Analyst', answers: { alreadyTried: [] },
    verifiedSkills: ['SQL'], missingSkills: ['Tableau'],
    options: { generateFn: stub, presentCompany: 'Acme' },
  })
  assert.ok(prompts.length >= 2, `calls=${prompts.length}`)
  assert.ok(prompts[1].includes('REPAIR BRIEF'), prompts[1].slice(0, 300))
  assert.ok(/duplicate/.test(prompts[1]), prompts[1].slice(0, 600))
  assert.ok(plan.shippedValidation, 'shippedValidation must be attached')
  assert.equal(typeof plan.shippedValidation.ok, 'boolean')
})

t('synthesis: generic summary/bottleneck are critic faults with exact field/expected, clean passes', () => {
  const ctx = { targetRole: 'Data Analyst', verifiedSkills: ['SQL', 'Python'],
    companies: ['Acme'], metricRatio: 40, totalApps90d: 90, calls90d: 3 }
  const bad = synthesisOutputFaults({ text: JSON.stringify({
    executiveSummary: 'A results-driven professional with a proven track record of success in various roles and industries.',
    primaryBottleneck: { title: 'Market gaps', diagnosis: 'Skills are missing.', recommendedPivot: 'Skills are missing.' },
  }) }, ctx)
  assert.equal(bad.ok, false)
  assert.ok(bad.faults.every((f) => f.fault && f.location && f.expected
    && f.expected.includes('SQL')), JSON.stringify(bad.faults))
  const good = synthesisOutputFaults({ text: JSON.stringify({
    executiveSummary: 'Data Analyst at Acme with SQL and Python reporting proof; only 40% of bullets carry a number, so quantified proof is the first fix.',
    primaryBottleneck: { title: 'Screening stall', diagnosis: 'SQL proof at Acme is strong but quantified bullets are only 40%, so screens stall.', recommendedPivot: 'Add a real number to the top SQL bullets at Acme and track screens per twenty applications.' },
  }) }, ctx)
  assert.equal(good, true, JSON.stringify(good))
})

console.log(`\n${pass}/${pass + fail} pass (${Math.round((pass / (pass + fail)) * 100)}%)`)
if (fail) process.exit(1)
