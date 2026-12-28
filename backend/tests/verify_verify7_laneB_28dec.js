// Verify7 (28 Dec 2026, Alekya GPT-OSS) Lane B replay — zero paid,
// no push. Exact shipped faults from
// ~/workspace/your_files/alekya-gptoss-verify7-28dec/report.json:
//  (1) summary "Leverage React, Angular ..." khaali phrase shipped
//      (khaaliHits had only "leveraging", base form passed) and
//      "Currently driving ... at Bank of America" claimed direct
//      employment at the client (company line: Collabera / Bank of
//      America, vendor / client).
//  (2) "Cut data retrieval latency by 40% (down to about 1.5 seconds
//      from about 2.5) and lifting provider communication efficiency
//      by 40%" — lift missing from verb dictionary, either-form head
//      "Cut" excluded from gerund coordination, and the baseline
//      decimal points broke the segment boundary.
//  (3) "keeping UI faithful to approve designs" — attributive
//      participle written as base verb.
//  (4) "helping deliver features on scheduled and reduced ..." —
//      idiom noun "on schedule" written as adjective with no noun.
// Dictionary-first only; negatives prove legal forms stay untouched.
import assert from 'node:assert/strict'
import { repairFinalTenseBullet, neighbourGrammarIssues,
  gerundCoordinationFaults } from '../agents/resume/validation/dictionaryRepair.js'
import { repairWritingGrammar }
  from '../agents/resume/validation/writingQuality28Dec.js'
import { repairSummaryCoverage, expandCompositeEmployerClaim }
  from '../agents/resume/synthesis/summaryCritic27Dec.js'
import { stripKhaaliPhrases, khaaliHits, checkSummaryVoiceOutput }
  from '../agents/resume/synthesis/summaryVoice27Dec.js'

let pass = 0, fail = 0
const ck = (name, fn) => {
  try { fn(); pass++; console.log(`PASS ${name}`) }
  catch (e) { fail++; console.log(`FAIL ${name}: ${e.message}`) }
}

// ---- (2) Cut ... and lifting (ended role) ----
const cutBullet = 'Cut data retrieval latency by 40% (down to about 1.5 seconds from about 2.5) and lifting provider communication efficiency by 40%; connected React to Node.js/Express.js REST APIs and added real-time messaging with WebSockets (Socket.IO).'
ck('verify7 bullet: Cut ... and lifting -> and lifted, baseline intact', () => {
  const r = repairFinalTenseBullet(cutBullet, { current: false })
  assert.ok(r.text.includes('and lifted provider communication efficiency by 40%'), r.text)
  assert.ok(r.text.includes('(down to about 1.5 seconds from about 2.5)'), r.text)
  assert.equal(r.issues.length, 0, JSON.stringify(r.issues))
  assert.ok(neighbourGrammarIssues(cutBullet, { current: false })
    .some((i) => i.word === 'lifting' && i.replacement === 'lifted'))
})
ck('current role: Cut ... and lifting -> and lift (role tense, not past)', () => {
  const r = repairFinalTenseBullet(
    'Cut page load times and lifting responsiveness across HR apps.',
    { current: true })
  assert.ok(r.text.includes('and lift responsiveness'), r.text)
})
ck('legal gerund chain untouched: Connected ..., cutting ... and lifting ...', () => {
  const t = 'Connected React to Node.js/Express.js REST APIs and added real-time messaging with WebSockets (Socket.IO), cutting data retrieval latency by 40% and lifting provider communication efficiency by 40%.'
  assert.equal(repairFinalTenseBullet(t, { current: false }).text, t)
  assert.equal(gerundCoordinationFaults(t, { current: false }).length, 0)
})
ck('either-head without role context is not guessed', () => {
  assert.equal(gerundCoordinationFaults(
    'Cut latency by 40% and lifting efficiency by 40%.').length, 0)
})

// ---- (3) faithful to approve designs ----
const faithfulBullet = 'Implemented Figma prototypes and wireframes as responsive React components, keeping UI faithful to approve designs and speeding delivery of new patient-facing features, including React.js 19 as part of this work.'
ck('verify7 bullet: faithful to approve designs -> approved designs', () => {
  const r = repairFinalTenseBullet(faithfulBullet, { current: false })
  assert.ok(r.text.includes('faithful to approved designs'), r.text)
  assert.equal(r.issues.length, 0, JSON.stringify(r.issues))
  assert.ok(repairWritingGrammar(faithfulBullet, 'past')
    .includes('faithful to approved designs'))
  assert.ok(neighbourGrammarIssues(faithfulBullet, { current: false })
    .some((i) => i.subtype === 'idiom_word_form' && i.word === 'approve'))
})
ck('legal forms untouched: faithful to approved / asked to approve', () => {
  for (const t of [
    'Implemented components, keeping the UI faithful to approved designs.',
    'Partnered with UX designers who were asked to approve designs before release.',
  ]) assert.equal(repairFinalTenseBullet(t, { current: false }).text, t, t)
})

// ---- (4) on scheduled ----
const scheduledBullet = 'Supported product features using Git (GitHub/Bitbucket) and Jira, performing peer code reviews, cross-browser testing and deployments while collaborating with development and QA teams, helping deliver features on scheduled and reduced post-release defects.'
ck('verify7 bullet: on scheduled and -> on schedule and', () => {
  const r = repairFinalTenseBullet(scheduledBullet, { current: false })
  assert.ok(r.text.includes('deliver features on schedule and reduced'), r.text)
  assert.equal(r.issues.length, 0, JSON.stringify(r.issues))
  assert.ok(repairWritingGrammar(scheduledBullet, 'past')
    .includes('on schedule and reduced'))
})
ck('legal adjective untouched: on scheduled maintenance / on schedule', () => {
  for (const t of [
    'Supported releases on scheduled maintenance windows and reduced defects.',
    'Helped deliver features on schedule and reduced post-release defects.',
  ]) assert.equal(repairFinalTenseBullet(t, { current: false }).text, t, t)
})

// ---- (1) summary Leverage + contractor framing ----
const shippedSummary = 'Senior Full Stack Software Developer with 6+ years delivering enterprise-grade web solutions in banking and healthcare. Leverage React, Angular, TypeScript, Next.js, Node.js, Express.js, MongoDB, Java Spring Boot, FastAPI, and SQL to build secure REST APIs, employing JWT for authentication and Docker for containerization. Achieve 95%+ Lighthouse accessibility for 100,000+ users and cut data latency by 40% while ensuring HIPAA compliance. Currently driving micro-service migration and secure authentication at Bank of America.'
const originalSummary = 'Senior full stack developer with 6+ years of experience in banking and healthcare, building web applications with React, TypeScript, Next.js, Node.js, Express.js, MongoDB, and Java Spring Boot.'
const factBullets = [
  { company: 'Collabera / Bank of America',
    original: 'Designing React and TypeScript proof-of-concepts on Spring Boot and PostgreSQL microservices for enterprise HR modernization with JWT authentication and Docker.' },
  { company: 'It America / Abbott Laboratories',
    original: 'Connected React to Node.js REST APIs, cutting data retrieval latency by 40% and lifting provider communication efficiency by 40% for 100,000+ users with 95%+ Lighthouse accessibility.' },
]
ck('khaali gate catches base Leverage and dictionary repair runs', () => {
  assert.deepEqual(khaaliHits(shippedSummary), ['leverage'])
  const r = stripKhaaliPhrases(shippedSummary)
  assert.ok(r.text.includes('Use React, Angular'), r.text)
  assert.equal(r.remaining.length, 0)
  assert.equal(checkSummaryVoiceOutput(shippedSummary, { voice: 'no-i' })
    .issues.some((i) => i.type === 'summary_khaali_phrase'), true)
})
ck('composite employer: at Bank of America -> at Collabera / Bank of America', () => {
  const r = expandCompositeEmployerClaim(shippedSummary,
    ['Collabera / Bank of America', 'It America / Abbott Laboratories'])
  assert.ok(r.text.endsWith('at Collabera / Bank of America.'), r.text)
  assert.ok(!/contractor|vendor|client/i.test(r.text), r.text)
})
ck('complete framing untouched: through Collabera at Bank of America', () => {
  const t = 'Currently driving micro-service migration through Collabera at Bank of America.'
  assert.equal(expandCompositeEmployerClaim(t,
    ['Collabera / Bank of America']).changed, false)
  const direct = 'Currently driving micro-service migration at Capgemini Technology Services.'
  assert.equal(expandCompositeEmployerClaim(direct,
    ['Collabera / Bank of America']).changed, false)
})
ck('verify7 summary replay: Leverage + direct-client claim both repaired', () => {
  const r = repairSummaryCoverage({
    summary: shippedSummary, bullets: factBullets, factBullets,
    skills: ['React', 'Angular', 'TypeScript', 'Next.js', 'Node.js',
      'Spring Boot', 'Docker', 'SQL'],
    targetRole: 'Senior Full Stack Software Developer',
    domainWords: ['banking', 'healthcare'], voice: 'no-i', originalSummary,
  })
  assert.ok(!/\bleverag/i.test(r.summary), r.summary)
  assert.ok(r.summary.includes('Use React, Angular'), r.summary)
  assert.ok(r.summary.endsWith('at Collabera / Bank of America.'), r.summary)
  assert.ok(r.actions.some((a) => a.includes('khaali:leverage->use')),
    r.actions.join(';'))
  assert.ok(r.actions.some((a) => a.startsWith('summary-composite-employer')),
    r.actions.join(';'))
  assert.equal(r.remainingIssues.filter((i) => i.severity === 'error').length,
    0, JSON.stringify(r.remainingIssues))
  assert.ok(r.after.words >= 40 && r.after.words <= 75, `${r.after.words} words`)
})

console.log(`\n${pass} pass, ${fail} fail`)
process.exit(fail ? 1 : 0)
