// Verify6 (28 Dec 2026, Alekya GPT-OSS) Lane B replay — zero paid.
// Faults: (1) shippedSummary carried khaali "leveraging Next.js"
// despite the summary_khaali_phrase gate error, with tacked-on
// standalone metric sentences ("Contribute to a 30% reduction...",
// "Add real-time messaging..., cutting latency by 40%") from
// summary-top-metric-append; (2) vague_percent_baseline reviews on
// exp_001_b08 (30%) and exp_002_b02 (40%) with no baseline added and
// no prep disclosure; (3) exp_002_b03 declared addedMetrics ['19']
// with garble "including React. 19 as part of this work", and
// exp_002_b02 stacked ungrounded "1,000+ document chunks indexed"
// on an already-quantified latency bullet.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { repairSummaryCoverage, measureSummaryCoverage,
  integrateTackedMetricSentences } from '../agents/resume/synthesis/summaryCritic27Dec.js'
import { stripKhaaliPhrases, khaaliHits }
  from '../agents/resume/synthesis/summaryVoice27Dec.js'
import { applyDeterministicBaselines, detectVaguePercent,
  checkBaselineMath, buildBaselinePrepEntry }
  from '../agents/resume/validation/baselineMetric27Dec.js'
import { sanitizeMetricDeclarations, isJunkMetricDeclaration,
  repairVersionWeaveGarble } from '../agents/resume/validation/rewriteCritic.js'
import { ensureSummaryResultMetric }
  from '../agents/resume/validation/writingQuality28Dec.js'
import { retainDeclaredMetrics }
  from '../agents/resume/synthesis/fullResumeRewrite.js'

let pass = 0, fail = 0
const ck = (name, fn) => {
  try { fn(); pass++; console.log(`PASS ${name}`) }
  catch (e) { fail++; console.log(`FAIL ${name}: ${e.message}`) }
}

// ---- (1) Verify6 shipped summary replay ----
const shippedSummary = 'Senior Full Stack Software Developer with 6+ years delivering high-impact banking and healthcare solutions, building React/TypeScript and Angular front-ends and Node.js/Express.js back-ends, securing APIs with JWT, leveraging Next.js for server-side rendering, integrating MongoDB, SQL databases and Java Spring Boot services, and deploying with Docker; currently exploring Generative AI RAG techniques. Contribute to a 30% reduction in monthly release turnaround. Add real-time messaging with WebSockets (Socket.IO), cutting data retrieval latency by 40%.'
const originalSummary = 'Senior full stack developer with 6+ years of experience in banking and healthcare, building web applications with React, TypeScript, Next.js, Node.js, Express.js, MongoDB, and Java Spring Boot. Strong in accessibility (WCAG 2.1 AA, Section 508), REST API design, secure authentication with JWT and OAuth 2.0, and microservices delivered with Docker, Kubernetes, and CI/CD on AWS and Azure. Currently learning Generative AI, including RAG, LangChain, LangGraph, and multi-agent orchestration, through personal projects.'
const factBullets = [
  'Managing DEV, SIT, and UAT releases with Git, Bitbucket, Jira, and WinSCP in a 3-person team, contributing to a 30% reduction in monthly release turnaround.',
  'Connected React to Node.js/Express.js REST APIs and added real-time messaging with WebSockets (Socket.IO), cutting data retrieval latency by 40% and lifting provider communication efficiency by 40%.',
  'Building React and TypeScript front-ends with Node.js and Express.js back-ends, securing APIs with JWT and integrating MongoDB and Java Spring Boot services with Docker.',
]
const repaired = repairSummaryCoverage({
  summary: shippedSummary, bullets: factBullets, factBullets,
  skills: ['React', 'TypeScript', 'Angular', 'Node.js', 'Express.js',
    'MongoDB', 'Spring Boot', 'Docker', 'Next.js'],
  targetRole: 'Senior Full Stack Software Developer',
  domainWords: ['banking', 'healthcare'], voice: 'no-i', originalSummary,
})
ck('verify6 summary: leveraging deterministically replaced, meaning kept', () => {
  assert.ok(!/leveraging/i.test(repaired.summary), repaired.summary)
  assert.ok(repaired.summary.includes('using Next.js for server-side rendering'))
  assert.equal(khaaliHits(repaired.summary).length, 0)
  assert.ok(repaired.actions.some((a) => a.includes('khaali:leveraging->using')))
})
ck('verify6 summary: no tacked standalone metric sentences, metrics integrated', () => {
  assert.ok(!/\. Contribute to a 30%/.test(repaired.summary), repaired.summary)
  assert.ok(!/\. Add real-time/.test(repaired.summary), repaired.summary)
  assert.ok(repaired.summary.includes(
    'contributing to a 30% reduction in monthly release turnaround and adding real-time messaging'))
  assert.ok(repaired.summary.includes('cutting data retrieval latency by 40%'))
  assert.ok(repaired.actions.filter(
    (a) => a.startsWith('summary-tacked-metric-integrated')).length === 2)
})
ck('verify6 summary: passes khaali/coverage/tense gates, in word cap', () => {
  assert.equal(repaired.remainingIssues.filter(
    (i) => i.severity === 'error').length, 0,
    JSON.stringify(repaired.remainingIssues))
  assert.ok(repaired.after.words >= 40 && repaired.after.words <= 75,
    `${repaired.after.words} words`)
  assert.ok(measureSummaryCoverage({ summary: repaired.summary,
    bullets: factBullets, skills: ['React', 'TypeScript'],
    targetRole: 'Senior Full Stack Software Developer' }).khaaliPhrases.length === 0)
})
ck('khaali dictionary: other phrases repair, none remain', () => {
  const r = stripKhaaliPhrases(
    'Results-driven developer with a proven track record, passionate about leveraging React in a fast-paced team.')
  assert.equal(r.remaining.length, 0, r.text)
  assert.ok(r.text.includes('using React'))
})
ck('past-tense achievement sentence is not folded (normal summary writing)', () => {
  const s = 'Senior developer building React applications for healthcare teams. Cut data retrieval latency by 40% at Abbott Laboratories.'
  assert.equal(integrateTackedMetricSentences(s).text, s)
})
ck('top-metric coverage integrates as clause, never standalone append', () => {
  const facts = [
    'Connected React to REST APIs and added real-time messaging with WebSockets, cutting data retrieval latency by 40% for providers.',
    'Built React and TypeScript dashboards with Node.js services for healthcare teams across patient workflows.']
  const r = repairSummaryCoverage({
    summary: 'Senior Full Stack Developer with 6+ years building React and TypeScript applications for healthcare teams, securing APIs with JWT and integrating Node.js services with MongoDB databases across patient and provider workflows daily.',
    bullets: facts, factBullets: facts,
    skills: ['React', 'TypeScript', 'Node.js', 'MongoDB'],
    targetRole: 'Senior Full Stack Developer',
    domainWords: ['healthcare'], voice: 'no-i', originalSummary: '' })
  assert.ok(r.summary.includes('40%'), r.summary)
  assert.ok(!r.actions.some((a) => a.includes('summary-top-metric-append')),
    r.actions.join(';'))
  assert.ok(r.actions.some((a) => a.startsWith('summary-top-metric-integrated')))
  assert.ok(!/\. [A-Z][a-z]+ [^.]*40%/.test(r.summary), r.summary)
})
ck('ensureSummaryResultMetric integrates, no standalone sentence', () => {
  const r = ensureSummaryResultMetric(
    'Data analyst with SQL depth across finance reporting teams.',
    [{ text: 'Led migration to Snowflake, cutting query time by 40% across finance teams' }],
    'old summary')
  assert.ok(r.changed && r.summary.includes(', leading migration')
    && r.summary.includes('40%') && !r.summary.includes('. Led'), r.summary)
})

// ---- (2) Verify6 baselines replay ----
const verify6Bullets = [
  { bulletId: 'exp_001_b08',
    original: 'Managing DEV, SIT, and UAT releases with Git, Bitbucket, Jira, and WinSCP in a 3-person team, contributing to a 30% reduction in monthly release turnaround.',
    rewritten: 'Manage DEV, SIT, and UAT releases with Git, Bitbucket, Jira, and WinSCP in a 3-person team, contributing to a 30% reduction in monthly release turnaround.',
    addedMetrics: [], addedKeywords: [] },
  { bulletId: 'exp_002_b02',
    original: 'Connected React to Node.js/Express.js REST APIs and added real-time messaging with WebSockets (Socket.IO), cutting data retrieval latency by 40% and lifting provider communication efficiency by 40%.',
    rewritten: 'Connected React to Node.js/Express.js REST APIs and added real-time messaging with WebSockets (Socket.IO), cutting data retrieval latency by 40% and lifting provider communication efficiency by 40%, achieving 1,000+ document chunks indexed.',
    addedMetrics: ['1,000+ document chunks indexed'], addedKeywords: [] },
  { bulletId: 'exp_002_b03',
    original: 'Implemented Figma prototypes and wireframes as responsive React components in collaboration with UX designers, keeping the UI faithful to approved designs and speeding up delivery of new patient-facing features.',
    rewritten: 'Implemented Figma prototypes as responsive React components, keeping UI faithful to approve designs and speeding delivery of new patient-facing features, including React. 19 as part of this work.',
    addedMetrics: ['19'], addedKeywords: [] },
]
const sanitized = sanitizeMetricDeclarations(verify6Bullets)
const based = applyDeterministicBaselines(sanitized.bullets)
const byId = Object.fromEntries(based.bullets.map((b) => [b.bulletId, b]))
ck('baseline exp_001_b08: 30% gets defendable pair, math exact, percent unchanged', () => {
  const b = byId.exp_001_b08
  assert.ok(b.rewritten.includes('30% reduction in monthly release turnaround (about 10 days before, about 7 now)'), b.rewritten)
  assert.ok(checkBaselineMath(b.rewritten).ok)
  assert.ok(!detectVaguePercent(b.rewritten).vague)
  assert.equal(b.suggestedBaseline, 'about 10 days before, about 7 now')
})
ck('baseline exp_002_b02: 40% latency pair, varied wording, math exact', () => {
  const b = byId.exp_002_b02
  assert.ok(b.rewritten.includes('latency by 40% (about 2.5 seconds earlier, about 1.5 now)'), b.rewritten)
  assert.ok(checkBaselineMath(b.rewritten).ok)
  assert.ok(!detectVaguePercent(b.rewritten).vague)
  assert.notEqual(b.suggestedBaseline, byId.exp_001_b08.suggestedBaseline)
})
ck('baseline prep disclosure entries for both inserted baselines', () => {
  for (const id of ['exp_001_b08', 'exp_002_b02']) {
    const b = byId[id]
    const entry = buildBaselinePrepEntry({ bulletId: id,
      originalBullet: b.original, rewrittenBullet: b.rewritten,
      baseline: b.suggestedBaseline, basis: b.baselineBasis })
    assert.equal(entry.kind, 'suggested_baseline')
    assert.ok(/added by us/.test(entry.metricBasis))
    assert.ok(/Please check/.test(entry.metricVerify)
      && /swap/.test(entry.metricVerify))
    assert.ok(entry.metricDefend.length > 10)
  }
})
ck('baseline idempotent + cap 3 + unsafe flagged, never silent', () => {
  const again = applyDeterministicBaselines(based.bullets)
  assert.equal(again.inserted.length, 0)
  const many = applyDeterministicBaselines([1, 2, 3, 4].map((n) => ({
    bulletId: `b${n}`, original: `Cut report turnaround by ${20 + n * 5}% for the team.`,
    rewritten: `Cut report turnaround by ${20 + n * 5}% for the team.` })))
  assert.equal(many.inserted.length, 3)
  assert.ok(many.flags.some((f) => f.kind === 'vague_percent_baseline_cap'))
  const unsafe = applyDeterministicBaselines([{
    bulletId: 'u1', original: 'Improved efficiency by 40%.',
    rewritten: 'Improved efficiency by 40% through automation.' }])
  assert.equal(unsafe.inserted.length, 0)
  assert.ok(unsafe.flags.some(
    (f) => f.kind === 'vague_percent_baseline_unsafe'))
  assert.ok(unsafe.bullets[0].baselineFlag)
})
ck('baseline: suggested-only percent and candidate pair untouched', () => {
  const r = applyDeterministicBaselines([
    { bulletId: 's1', original: 'Built dashboards for claims teams.',
      rewritten: 'Built dashboards cutting report time by 30% for claims teams.' },
    { bulletId: 's2', original: 'Cut cycle time by 30%, from about 10 days to about 7.',
      rewritten: 'Cut cycle time by 30%, from about 10 days to about 7.' }])
  assert.equal(r.inserted.length, 0)
  assert.ok(!r.bullets[1].suggestedBaseline)
})

// ---- (3) Declared metric junk replay ----
ck('junk: bare 19 / version / year are not metrics, real metrics are', () => {
  assert.ok(isJunkMetricDeclaration('19'))
  assert.ok(isJunkMetricDeclaration('2.0'))
  assert.ok(isJunkMetricDeclaration('2026'))
  assert.ok(!isJunkMetricDeclaration('35K+ users'))
  assert.ok(!isJunkMetricDeclaration('40%'))
  assert.ok(!isJunkMetricDeclaration('70 validation checks'))
  assert.deepEqual(retainDeclaredMetrics(['19', '35K+ users']), ['35K+ users'])
})
ck('exp_002_b03: React. 19 garble stripped, junk declaration dropped', () => {
  const b = byId.exp_002_b03
  assert.ok(!b.rewritten.includes('React. 19'), b.rewritten)
  assert.ok(!b.rewritten.includes('as part of this work'), b.rewritten)
  assert.deepEqual(b.addedMetrics, [])
  assert.ok(sanitized.removed.some((r) => r.bulletId === 'exp_002_b03'
    && r.reason === 'junk_token_not_a_metric'))
  assert.ok(sanitized.removed.some((r) => r.bulletId === 'exp_002_b03'
    && r.reason === 'version_weave_garble_stripped'))
})
ck('declared React.js 19 weave label restored whole, not stripped', () => {
  const r = repairVersionWeaveGarble(
    'Built React components, including React. 19 as part of this work.',
    ['React.js 19'])
  assert.ok(r.text.includes('including React.js 19 as part of this work'), r.text)
  assert.equal(r.removed.length, 0)
})
ck('exp_002_b02: ungrounded 1,000+ chunks stripped from quantified bullet', () => {
  const b = byId.exp_002_b02
  assert.ok(!b.rewritten.includes('document chunks'), b.rewritten)
  assert.deepEqual(b.addedMetrics, [])
  assert.ok(sanitized.removed.some((r) => r.bulletId === 'exp_002_b02'
    && r.reason === 'ungrounded_metric_stacked_on_quantified_bullet'))
})
ck('grounded scope + scope on unquantified bullet kept (USP)', () => {
  const r = sanitizeMetricDeclarations([
    { bulletId: 'k1', original: 'Created a Next.js dashboard with Highcharts charts.',
      rewritten: 'Created a Next.js dashboard with Highcharts charts, across 20 dashboard views.',
      addedMetrics: ['20 dashboard views'], addedKeywords: [] },
    { bulletId: 'k2', original: 'Secured workflows with JWT authentication.',
      rewritten: 'Secured workflows with JWT authentication, serving 35K+ users.',
      addedMetrics: ['35K+ users served'], addedKeywords: [] }])
  assert.deepEqual(r.bullets[0].addedMetrics, ['20 dashboard views'])
  assert.deepEqual(r.bullets[1].addedMetrics, ['35K+ users served'])
})

// ---- Wiring: final ship path runs sanitize + baselines ----
ck('fullResumeRewrite wires final sanitize + baselines + prep entries', () => {
  const src = fs.readFileSync(new URL(
    '../agents/resume/synthesis/fullResumeRewrite.js', import.meta.url), 'utf8')
  assert.ok(src.includes('applyDeterministicBaselines(bullets)'))
  assert.ok(src.includes('sanitizeMetricDeclarations(bullets)'))
  assert.ok(src.includes('buildBaselinePrepEntry({'))
  assert.ok(!src.includes('summary-top-metric-append'))
})

console.log(`\n${pass} pass, ${fail} fail`)
if (fail) process.exit(1)
