import assert from 'node:assert/strict'
import { buildPreviewEmailContent } from '../utils/adminEmails.js'

console.log('=== Phase 6Z-10 Preview Email Verification ===\n')

// ---------------------------------------------------------------------------
// Scenario A: unknown score (null), unknown funnel, currentRole !== targetRole
// ---------------------------------------------------------------------------
const scenarioA = buildPreviewEmailContent({
  user: {
    _id: '507f1f77bcf86cd799439011',
    email: 'candidate@example.com',
    answers: {
      name: 'Aarav',
      currentRole: 'ERP Supply Chain Consultant',
      targetRole: 'Supply Chain Analyst',
      funnel90d: {
        applications90d: null,
        recruiterScreens: null,
        technicalRounds: null,
        finalRounds: null,
        offers: null,
        easyApplyShare: null,
        referrals: null,
      },
      applications90dBand: 'not_sure',
    },
    resumeJson: {
      candidate: { name: 'Aarav' },
      target_role: 'ERP Supply Chain Consultant',
      current_role: 'ERP Supply Chain Consultant',
    },
  },
  aiReport: {
    overall_score: null,
    primary_bottleneck: {
      headline: 'Insufficient recruiter calls — Phase 2 screening conversion',
    },
  },
  settings: {
    whatsappCtaNumber: '919999999999',
  },
})

console.log('--- SCENARIO A (VERBATIM SUBJECT) ---')
console.log(scenarioA.subject)
console.log('\n--- SCENARIO A (VERBATIM TEXT BODY) ---')
console.log(scenarioA.text)
console.log('---------------------------------------\n')

// Assert 1: never null/undefined/NaN score
for (const bad of ['null/100', 'undefined/100', 'NaN/100']) {
  assert.ok(!scenarioA.subject.includes(bad), `Subject leaked ${bad}`)
  assert.ok(!scenarioA.text.includes(bad), `Text leaked ${bad}`)
  assert.ok(!scenarioA.html.includes(bad), `HTML leaked ${bad}`)
}
assert.ok(!scenarioA.subject.includes('/100'), 'Subject should omit /100 when score is null')
assert.ok(!scenarioA.text.includes('Career Health Score'), 'Text should omit Career Health Score when score is null')
assert.ok(!scenarioA.html.includes('Career Health Score'), 'HTML should omit Career Health Score when score is null')

// Assert 2: Target Goal strictly, NOT Current Role
assert.ok(scenarioA.subject.includes('Supply Chain Analyst'), 'Subject must contain targetRole')
assert.ok(!scenarioA.subject.includes('ERP Supply Chain Consultant'), 'Subject must NOT contain currentRole')
assert.ok(scenarioA.text.includes('Supply Chain Analyst'), 'Text must contain targetRole')
assert.ok(!scenarioA.text.includes('ERP Supply Chain Consultant'), 'Text must NOT contain currentRole')
assert.ok(scenarioA.html.includes('Supply Chain Analyst'), 'HTML must contain targetRole')
assert.ok(!scenarioA.html.includes('ERP Supply Chain Consultant'), 'HTML must NOT contain currentRole')

// Assert 3: Unknown funnel neutral copy (zero false bottleneck claims)
for (const bad of [
  'insufficient recruiter calls',
  'no recruiter callbacks',
  'no applications',
  'zero recruiter calls',
  'screening conversion',
]) {
  assert.ok(!scenarioA.text.toLowerCase().includes(bad), `Text leaked false funnel claim: ${bad}`)
  assert.ok(!scenarioA.html.toLowerCase().includes(bad), `HTML leaked false funnel claim: ${bad}`)
}
assert.ok(
  scenarioA.text.includes("Application funnel metrics not provided — we'll map this together during your strategy call."),
  'Text must use neutral unknown-funnel message'
)

// Assert 4: Honest STAR & delivery-lock copy
assert.ok(!/STAR Method/i.test(scenarioA.text), 'Text must NOT mention STAR Method')
assert.ok(!/STAR Method/i.test(scenarioA.html), 'HTML must NOT mention STAR Method')
assert.ok(!/\.docx/i.test(scenarioA.text), 'Text must NOT promise instant .docx download')
assert.ok(!/\.docx/i.test(scenarioA.html), 'HTML must NOT promise instant .docx download')
assert.ok(
  scenarioA.text.includes('proof-backed ATS resume bullet rewrites'),
  'Text must say proof-backed ATS resume bullet rewrites'
)
assert.ok(
  scenarioA.text.includes('prepared and shared by our team after your free 1:1 strategy call'),
  'Text must state team delivery after strategy call'
)

// ---------------------------------------------------------------------------
// Scenario B: valid canonical score 62 + known funnel
// ---------------------------------------------------------------------------
const scenarioB = buildPreviewEmailContent({
  user: {
    _id: '507f1f77bcf86cd799439012',
    email: 'known@example.com',
    answers: {
      name: 'Meera',
      targetRole: 'Product Operations Manager',
      funnel90d: {
        applications90d: 45,
        recruiterScreens: 6,
        technicalRounds: 2,
        finalRounds: 1,
        offers: 0,
      },
    },
    resumeJson: {
      candidate: { name: 'Meera' },
    },
  },
  aiReport: {
    canonicalNumbers: { overallScore: 62 },
    overallScore: 62,
    career_health_score: { overall: 62 },
    primary_bottleneck: {
      headline: 'Low conversion from technical round to final round',
    },
  },
  settings: {
    whatsappCtaNumber: '919999999999',
  },
})

assert.ok(scenarioB.subject.includes('(62/100)'), `Scenario B subject missing (62/100): ${scenarioB.subject}`)
assert.ok(scenarioB.subject.includes('Product Operations Manager'), 'Scenario B subject missing targetRole')
assert.ok(scenarioB.text.includes('Career Health Score: 62/100'), 'Scenario B text missing 62/100')
assert.ok(scenarioB.html.includes('62/100'), 'Scenario B HTML missing 62/100')
assert.ok(
  scenarioB.text.includes('Low conversion from technical round to final round'),
  'Scenario B should preserve verified non-funnel bottleneck headline'
)

console.log('ALL Phase 6Z-10 assertions PASSED (Scenario A + Scenario B).')
