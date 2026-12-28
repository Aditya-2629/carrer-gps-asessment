/**
 * Audit lane 28 Dec — diagnosis/action-plan/prep/LinkedIn (NO paid).
 * Run: node tests/verify_lane_diag_plan_prep_28dec.js
 */
import assert from 'assert'
import { validateActionPlanOutput, generateDynamicActionPlan }
  from '../services/dynamicActionPlanAgent.js'
import { applyDynamicDiagnosisToReport }
  from '../services/dynamicDiagnosis/dynamicDiagnosisDirect.js'
import { normalizePrepDocPayload, repairPrepDocGrounding, generateInterviewPrepDoc }
  from '../services/prepDocGenerator.js'
import { buildPrepBrief } from '../services/prepBrief.js'
import { ensureOpenToWork } from '../agents/linkedin/linkedinSynthesis.js'

let pass = 0
const t = (name, fn) => { fn(); pass += 1; console.log('ok -', name) }
const ta = async (name, fn) => { await fn(); pass += 1; console.log('ok -', name) }

const day = (i, step) => ({ day: i + 1, title: `Day ${i + 1}`, action: 'x',
  steps: [step], deliverable: 'd', metricTarget: 'm' })
const planJson = (step) => JSON.stringify({
  recruiterVerdict: 'v', priorityActions: [],
  sevenDayQuickPlan: Array.from({ length: 7 }, (_, i) => day(i, `${step} Day ${i + 1} proof differs.`)),
  milestonePathway: [0, 1, 2].map((i) => ({ period: `${30 * (i + 1)} Days`,
    goal: 'g', actions: [`${step} Milestone ${i + 1} proof differs.`], deliverable: 'd', successSignal: 's' })),
})
const ctx = { targetRole: 'Supply Chain Analyst', answers: {},
  verifiedSkills: ['SAP'], missingSkills: ['Tableau'], presentCompany: 'Acme',
  linkedinDataAvailable: false }

t('plan validator: clean grounded plan passes', () => {
  const r = validateActionPlanOutput(
    { text: planJson('Prove SAP work at Acme for Supply Chain Analyst roles.') }, ctx)
  assert.equal(r.ok, true, JSON.stringify(r.faults))
})
t('plan validator: markdown + guarantee + linkedin-absent + domain leak + generic', () => {
  const cases = [
    ['**Prove SAP** at Acme', /markdown/],
    ['SAP at Acme: this will get you an interview, 40% more callbacks', /guarantee|promises/],
    ['SAP at Acme; your LinkedIn headline is weak and banner is missing', /LinkedIn/],
    ['SAP at Acme; learn HIPAA and HEDIS rules', /healthcare/],
    ['Do good work every day and stay positive', /fit any candidate/],
  ]
  for (const [step, re] of cases) {
    const r = validateActionPlanOutput({ text: planJson(step) }, ctx)
    assert.equal(r.ok, false, step)
    assert.ok(r.faults.some((f) => re.test(f.fault)), `${step} -> ${JSON.stringify(r.faults)}`)
  }
})
t('plan validator: empty/truncated output faults with repair brief', () => {
  for (const text of ['', '{"sevenDayQuickPlan":[{"day":1']) {
    const r = validateActionPlanOutput({ text }, ctx)
    assert.equal(r.ok, false)
    assert.ok(r.faults[0].expected.includes('JSON'))
  }
})

await ta('action plan: prompt seeds no invented outreach/LinkedIn/company; stated problem filled', async () => {
  let seenPrompt = ''
  const plan = JSON.parse(planJson('Prove SAP work for Supply Chain Analyst roles with dated proof.'))
  const out = await generateDynamicActionPlan({
    targetRole: 'Supply Chain Analyst', answers: {
      frustration: { note: 'Warehouse vendor delays keep blocking my shipments every single week' },
    },
    resumeJson: {}, verifiedSkills: ['SAP'], missingSkills: ['Tableau'],
    options: { generateFn: async (req) => {
      seenPrompt = req.messages.map((m) => m.content).join('\n')
      return { text: JSON.stringify(plan) }
    } },
  })
  assert.ok(!seenPrompt.includes('0 DMs/wk'), 'outreach seeded as zero')
  assert.ok(!seenPrompt.includes('Featured section empty'), 'linkedin gaps invented')
  assert.ok(!seenPrompt.includes('Recent Role'), 'fake company seeded')
  assert.ok(seenPrompt.includes('Not specified (unknown, not zero)'))
  const day1 = out.sevenDayQuickPlan[0].steps.join(' ')
  assert.ok(day1.includes('Warehouse vendor delays'), `stated problem not in Day1: ${day1}`)
  assert.ok((out.deterministicFilledFields || []).includes('statedProblemDay1Step'))
})

t('diagnosis SUCCESS mirrors sectionGuidance + commentResponse top-level', () => {
  const report = { sectionGuidance: { old: true }, priorityActions: [] }
  const d = {
    bottleneck: { title: 'Screened out', stage: 'screening', summary: 's' },
    primaryCause: { statement: 'cause', mechanism: 'mech', evidenceRefs: [], confidence: 'low', confidenceReason: 'r' },
    alternativeCause: { statement: 'alt', evidenceRefs: [], whyLessLikely: 'w', whatWouldConfirm: 'c' },
    unknowns: ['u'], commentResponse: 'You said X; numbers show Y.',
    playbookFit: { usedSituationIds: [], rejectedSituationIds: [], note: '' },
    firstTest: { action: 'Send 10 targeted applications', timeframeDays: 7, successSignal: 'screens', failureSignal: 'none' },
  }
  applyDynamicDiagnosisToReport(report, { status: 'SUCCESS', diagnosis: d,
    candidateComment: 'rarely get calls', evidenceScore: null, otherFreeText: [] })
  assert.equal(report.commentResponse, d.commentResponse)
  assert.equal(report.sectionGuidance.sevenDayFocus.action, d.firstTest.action)
  assert.equal(report.sectionGuidance.old, true)
})

const corpus = 'Built SAP reports at Acme cutting report time by 30% for supply chain team'
t('prep grounding: invented quote/number/markdown/domain repaired', () => {
  const norm = normalizePrepDocPayload({
    executiveBrief: { summary: '**Strong** candidate. Grew revenue 87% last year.' },
    claims: [{ title: 'SAP claim', domainTag: 'Healthcare Payer', riskLevel: 'HIGH',
      resumeQuote: 'Led a team of 40 nurses at a hospital',
      questions: [{ difficulty: 3, question: 'How?', whyAsked: 'probe',
        goodAnswerCovers: ['Cut runtime from 12 min to 6 min', 'Name your part'] }] }],
    top5Questions: [{ rank: 1, claimTitle: 'SAP claim', question: 'How?',
      whyAsked: 'probe', quickTip: 'Quote the 200 clinician questions you answered' }],
    prepPlan: [], addedInRewrite: [],
  }, { candidateName: 'A', targetRole: 'Supply Chain Analyst',
    verifiedResources: [], addedInRewriteSeed: [] })
  const { prepDoc, applied } = repairPrepDocGrounding(norm,
    { corpusText: corpus, seedBullets: [] })
  assert.equal(prepDoc.claims[0].resumeQuote, '')
  assert.equal(prepDoc.claims[0].domainTag, 'Core Experience')
  assert.deepEqual(prepDoc.claims[0].questions[0].goodAnswerCovers, ['Name your part'])
  assert.ok(!prepDoc.top5Questions[0].quickTip.includes('200'))
  assert.ok(!prepDoc.executiveBrief.summary.includes('87%'))
  assert.ok(!prepDoc.executiveBrief.summary.includes('**'))
  assert.ok(applied.length >= 4, JSON.stringify(applied))
})
t('prep grounding: empty sections seeded from own bullets; real quote kept', () => {
  const norm = normalizePrepDocPayload({ claims: [], top5Questions: [], prepPlan: [] },
    { candidateName: 'A', targetRole: 'Supply Chain Analyst',
      verifiedResources: [], addedInRewriteSeed: [{ item: '30%', type: 'metric' }] })
  const { prepDoc } = repairPrepDocGrounding(norm, { corpusText: corpus,
    seedBullets: [{ rewritten: corpus }] })
  assert.equal(prepDoc.claims.length, 1)
  assert.equal(prepDoc.claims[0].resumeQuote, corpus)
  assert.equal(prepDoc.top5Questions.length, 1)
  assert.equal(prepDoc.prepPlan.length, 1)
})

await ta('prep doc: LLM timeout/empty -> labelled deterministic fallback, no throw', async () => {
  const userDoc = {
    answers: { targetRole: 'Supply Chain Analyst' },
    resumeJson: { candidate: { name: 'Test Person' }, skills: ['SAP'],
      experiences: [{ role: 'Analyst', company: 'Acme', bullets: [corpus] }] },
    aiReport: { fullResumeRewrite: { bullets: [{ rewritten: corpus, original: corpus }] } },
    save: async () => {},
  }
  for (const generateFn of [
    async () => { throw new Error('timeout after 90000ms') },
    async () => ({ text: '' }),
    async () => ({ text: 'not json at all' }),
  ]) {
    const { prepDoc, meta } = await generateInterviewPrepDoc(
      JSON.parse(JSON.stringify(userDoc)), { force: true, generateFn })
    assert.equal(meta.degraded, true)
    assert.ok(prepDoc.generationNote.includes('deterministic fallback'))
    assert.ok(prepDoc.claims.length >= 1)
  }
})

t('prep brief: empty slots filled, unknowns not a question, no LinkedIn claim when absent', () => {
  const brief = buildPrepBrief({
    name: 'A', targetRole: 'Supply Chain Analyst',
    cards: [{ id: 'C-01', kind: 'suggested_metric', metric: '30%' }],
    unknowns: ['LinkedIn profile details'], linkedin: { dataAvailable: false },
    resume: { bullets: [{ original: corpus, rewritten: corpus }] },
  })
  assert.ok(brief.markdown.includes('Basis not recorded'))
  assert.ok(!brief.questions.some((q) => q.question.includes('LinkedIn profile details work')))
  assert.ok(brief.markdown.includes('LinkedIn was not assessed'))
})

t('linkedin headline: exact Open to Work within 220, variants normalized', () => {
  for (const h of ['Supply Chain Analyst | SAP #OpenToWork',
    `Supply Chain Analyst | ${'SAP, Tableau, Excel, Forecasting, '.repeat(8)}`,
    '']) {
    const out = ensureOpenToWork(h)
    assert.ok(out.includes('Open to Work'), out)
    assert.ok(out.length <= 220, `${out.length}: ${out}`)
  }
})

console.log(`\n${pass} passed`)
