// Verify10 (28 Dec 2026, Alekya GPT-OSS) Lane C replay — zero paid,
// no push. Exact faults from
// ~/workspace/your_files/alekya-gptoss-verify10-28dec/report.json
// rewriteQualityGate.critic:
//  (1) 7 invented_experience errors on DECLARED suggested metrics /
//      baselines (35K+ users, about 2.5, 20+ shared components,
//      about 50 booking errors, 20 hours saved per month,
//      8,500+ users served, 1,000+ document chunks indexed), each
//      declared in addedMetrics, metricStatus suggested_unverified,
//      prep-disclosed — the USP read as invented experience and
//      the fix round deleted real suggested metrics.
//  (2) summary_coverage error citing the pre-fix 107-word summary
//      missing MERN/Express.js/MongoDB, while the shipped summary
//      is 75 words covering all three — stale issue counted as
//      criticUnresolved.
// Fix: critic prompt + payload carry the declaration
// (metricStatus/suggestedBaseline/prep basis), deterministic veto
// of declared-metric complaints, shipped-text revalidation.
// True invention (undeclared number, invented tool/dollar/intern,
// implausible scale) must still flag.
import assert from 'node:assert/strict'
import {
  buildCriticMessages, buildFixRetryMessages, runRewriteCritic,
  vetoDeclaredSuggestedMetricIssues,
  revalidateCriticIssuesAgainstShipped,
} from '../agents/resume/validation/rewriteCritic.js'

let pass = 0, fail = 0
const ck = async (name, fn) => {
  try { await fn(); pass++; console.log(`PASS ${name}`) }
  catch (e) { fail++; console.log(`FAIL ${name}: ${e.message}`) }
}

const declared = (bulletId, original, rewritten, addedMetrics, extra = {}) => ({
  bulletId, section: 'experience', original, rewritten, addedMetrics,
  addedKeywords: [], metricStatus: 'suggested_unverified',
  needsMetricConfirmation: true,
  metricBasis: `Suggested metric "${addedMetrics[0]}" sized from the work; swap in your real number if it differs.`,
  metricVerify: `Verify, adjust or remove "${addedMetrics[0]}" before sending.`,
  suggestedBaseline: '', ...extra,
})
const bullets = [
  declared('exp_001_b03',
    "Securing the new CMS microservices with Spring Security, JWT-based authentication, and method-level authorization, replacing OpenText's legacy session-based model.",
    'Secure the new CMS microservices with Spring Security, JWT-based authentication, and method-level authorization, protecting 35K+ users, and replacing OpenText\'s legacy session-based model.',
    ['35K+ users with secured access']),
  declared('exp_002_b02',
    'Connected React to Node.js/Express.js REST APIs and added real-time messaging with WebSockets (Socket.IO), cutting data retrieval latency by 40% and lifting provider communication efficiency by 40%.',
    'Cut data retrieval latency by 40% (down to about 1.5 seconds from about 2.5) and lifted provider communication efficiency by 40%.',
    ['about 2.5'],
    { suggestedBaseline: 'down to about 1.5 seconds from about 2.5' }),
  declared('exp_002_b03',
    'Implemented Figma prototypes and wireframes as responsive React components in collaboration with UX designers, keeping the UI faithful to approved designs and speeding up delivery of new patient-facing features.',
    'Implemented Figma prototypes and wireframes as responsive React components in collaboration with UX designers, speeding up delivery of new patient-facing features, across 20+ shared components.',
    ['20+ shared components']),
  declared('exp_002_b04',
    'Created scheduling, calendar, and patient dashboard modules with React Hooks, Redux, and Next.js SSR, reducing appointment booking errors by 20%.',
    'Created scheduling, calendar, and patient dashboard modules with React Hooks, Redux, and Next.js SSR, reducing appointment booking errors by 20% (down to about 40 booking errors from about 50).',
    ['about 50 booking errors'],
    { suggestedBaseline: 'down to about 40 booking errors from about 50' }),
  declared('exp_002_b08',
    'Automated data validation, migration, and reporting jobs across the MongoDB data stores with Python scripts and FastAPI services, easing manual data-processing effort and sharpening accuracy of downstream operational reports.',
    'Automated data validation, migration, and reporting jobs across the MongoDB data stores with Python scripts and FastAPI services, saving 20 hours saved per month on manual data-processing effort.',
    ['20 hours saved per month']),
  declared('exp_003_b01',
    'Redesigned the Corporate Customer Onboarding System UI using Angular 10/12, TypeScript, HTML5, and CSS3. Delivered responsive, cross-platform experiences aligned to business requirements.',
    'Redesigned the Corporate Customer Onboarding System UI using Angular 10/12, TypeScript, HTML5, and CSS3, delivering responsive, cross-platform experiences aligned to business requirements, serving 8,500+ users.',
    ['8,500+ users served']),
  declared('proj_001_b01',
    'Implemented an end-to-end RAG chatbot as a self-initiated project to explore LLM applications: ingested PDFs, split them with recursive chunking and overlap, generated embeddings, and stored them in ChromaDB for semantic retrieval.',
    'Implemented an end-to-end RAG chatbot as a self-initiated project: ingested PDFs, split them with recursive chunking and overlap, generated embeddings, and stored 1,000+ document chunks indexed in ChromaDB for semantic retrieval.',
    ['1,000+ document chunks indexed'], { section: 'projects' }),
]
// Exact verify10 critic issues (detail + fix verbatim).
const verify10Issues = [
  { bulletId: 'exp_001_b03', type: 'invented_experience', severity: 'error', detail: 'Adds metric "35K+ users with secured access" not present in original bullet.', fix: 'Remove the "35K+ users with secured access" metric.' },
  { bulletId: 'exp_002_b02', type: 'invented_experience', severity: 'error', detail: 'Adds baseline "about 2.5" seconds not in original bullet.', fix: 'Delete the "about 2.5" metric; keep only the 40% latency reduction.' },
  { bulletId: 'exp_002_b03', type: 'invented_experience', severity: 'error', detail: 'Adds "20+ shared components" metric not in original.', fix: 'Remove the "20+ shared components" metric.' },
  { bulletId: 'exp_002_b04', type: 'invented_experience', severity: 'error', detail: 'Adds "about 50 booking errors" metric not in original.', fix: 'Delete the "about 50 booking errors" metric.' },
  { bulletId: 'exp_002_b08', type: 'invented_experience', severity: 'error', detail: 'Adds "20 hours saved per month" metric not in original.', fix: 'Remove the "20 hours saved per month" metric.' },
  { bulletId: 'exp_003_b01', type: 'invented_experience', severity: 'error', detail: 'Adds "8,500+ users served" metric not in original.', fix: 'Delete the "8,500+ users served" metric.' },
  { bulletId: 'proj_001_b01', type: 'invented_experience', severity: 'error', detail: 'Adds "1,000+ document chunks indexed" metric not in original.', fix: 'Remove the "1,000+ document chunks indexed" metric.' },
]
const shippedSummary = 'Senior Full Stack Software Developer with 6+ years delivering accessible, high-performance web applications in banking and healthcare. Expert in the MERN stack—React, Express.js, Node.js, MongoDB—plus TypeScript, Next.js, and Java Spring Boot. Experience spans WCAG 2.1 AA compliance, JWT/OAuth 2.0 security, microservices, Docker/Kubernetes, CI/CD on AWS and Azure, and Generative AI (RAG, LangChain, LangGraph), contributing to a 30% reduction in monthly release turnaround. Broader work spans Angular, FastAPI, and Section 508, sustaining 95%+ Lighthouse accessibility scores.'
const summaryIssue = {
  bulletId: null, type: 'summary_coverage', severity: 'error',
  detail: 'Summary missing required skills MERN, Express.js, MongoDB and exceeds word limit (107 words).',
  fix: 'Add mention of MERN, Express.js, and MongoDB to the summary and reduce total words to between 40 and 75.',
}

await ck('verify10: all 7 declared suggested metric/baseline issues vetoed', () => {
  const { kept, vetoed } = vetoDeclaredSuggestedMetricIssues(verify10Issues, bullets)
  assert.equal(kept.length, 0, JSON.stringify(kept))
  assert.equal(vetoed.length, 7)
  assert.ok(vetoed.every((i) => i.vetoReason === 'declared_suggested_metric_or_baseline'))
})

await ck('baseline-only declaration (no addedMetrics) also vetoed', () => {
  const b = [{ bulletId: 'x1', original: 'Cut latency by 40%.',
    rewritten: 'Cut latency by 40% (down to about 1.5 seconds from about 2.5).',
    addedMetrics: [], metricStatus: 'suggested_unverified',
    suggestedBaseline: 'down to about 1.5 seconds from about 2.5' }]
  const { kept, vetoed } = vetoDeclaredSuggestedMetricIssues(
    [{ bulletId: 'x1', type: 'invented_experience',
      detail: 'Adds baseline "about 2.5" seconds not in original bullet.',
      fix: 'Delete the "about 2.5" metric.' }], b)
  assert.equal(kept.length, 0); assert.equal(vetoed.length, 1)
})

await ck('true invented still flags: undeclared number', () => {
  const { kept } = vetoDeclaredSuggestedMetricIssues(
    [{ bulletId: 'exp_001_b03', type: 'invented_experience',
      detail: 'Adds "99K+ users" not present in original bullet.',
      fix: 'Remove the "99K+ users" metric.' }], bullets)
  assert.equal(kept.length, 1)
})

await ck('true invented still flags: invented tool beside declared metric', () => {
  const { kept } = vetoDeclaredSuggestedMetricIssues(
    [{ bulletId: 'exp_001_b03', type: 'invented_experience',
      detail: 'Adds "35K+ users" and claims "Kubernetes" work not in original.',
      fix: 'Remove the Kubernetes claim.' }], bullets)
  assert.equal(kept.length, 1)
})

await ck('true invented still flags: dollar / intern / implausible scale', () => {
  const issues = [
    { bulletId: 'exp_001_b03', type: 'invented_experience',
      detail: 'Adds "$2M savings" beside the 35K+ users metric.', fix: 'Remove it.' },
    { bulletId: 'proj_001_b01', type: 'metric_no_sense',
      detail: 'The 1,000+ document chunks indexed claim is implausible and overscaled for a personal project.',
      fix: 'Right-size it.' },
    { bulletId: 'exp_002_b03', type: 'invented_experience',
      detail: 'Frames the 20+ shared components work as an internship.', fix: 'Remove intern framing.' },
  ]
  const { kept, vetoed } = vetoDeclaredSuggestedMetricIssues(issues, bullets)
  assert.equal(kept.length, 3, JSON.stringify(vetoed))
})

await ck('metric_no_sense for mere newness vetoed; bare claim without metric evidence kept', () => {
  const { kept, vetoed } = vetoDeclaredSuggestedMetricIssues([
    { bulletId: 'exp_003_b01', type: 'metric_no_sense',
      detail: 'The "8,500+ users served" metric is unverified and not in the original.',
      fix: 'Remove the "8,500+ users served" metric.' },
    { bulletId: 'exp_003_b01', type: 'invented_experience',
      detail: 'Bullet claims team leadership not traceable to the original.',
      fix: 'Remove the leadership claim.' },
  ], bullets)
  assert.equal(vetoed.length, 1)
  assert.equal(kept.length, 1)
  assert.match(kept[0].detail, /leadership/)
})

await ck('critic payload carries declaration + prep disclosure; prompt hard rule', () => {
  const [system, user] = buildCriticMessages({
    summary: shippedSummary, bullets, targetRole: 'Senior Full Stack Software Developer',
    brief: { claimedSkills: ['React', 'MERN', 'Express.js', 'MongoDB'] },
  })
  assert.match(system.content, /never invented_experience/)
  assert.match(system.content, /Never tell the writer to remove\/delete a declared suggested metric/)
  assert.match(system.content, /do not recount words/)
  const payload = JSON.parse(user.content)
  const b02 = payload.bullets.find((b) => b.bulletId === 'exp_002_b02')
  assert.equal(b02.metricStatus, 'suggested_unverified')
  assert.match(b02.suggestedBaseline, /about 2\.5/)
  assert.equal(b02.prepDisclosed, true)
  assert.ok(b02.metricBasis.length > 0 && b02.metricVerify.length > 0)
  assert.equal(payload.summaryCoverage.words, shippedSummary.split(/\s+/).length)
})

await ck('fix-retry prompt: never remove declared metric, declaration sent', () => {
  const [system, user] = buildFixRetryMessages({
    bullets, issues: [verify10Issues[0]], summary: shippedSummary })
  assert.match(system.content, /never remove\/delete it/)
  const payload = JSON.parse(user.content)
  assert.equal(payload.bullets[0].metricStatus, 'suggested_unverified')
})

await ck('runRewriteCritic stub: verify10 verdict vetoed, no error issues', async () => {
  const llmGenerate = async () => ({
    text: JSON.stringify({ verdict: 'issues', issues: verify10Issues
      .map(({ bulletId, type, detail, fix }) => ({ bulletId, type, detail, fix })) }),
    actualModel: 'stub', tokens: null,
  })
  const res = await runRewriteCritic({
    llmGenerate, summary: shippedSummary, bullets,
    targetRole: 'Senior Full Stack Software Developer',
    brief: { claimedSkills: ['React', 'MERN', 'Express.js', 'MongoDB'],
      categorizedSkills: {} },
  })
  assert.equal(res.vetoedCriticIssues.length, 7, JSON.stringify(res.issues))
  assert.ok(!res.issues.some((i) => i.type === 'invented_experience'),
    JSON.stringify(res.issues))
})

await ck('summary_coverage stale vs shipped (107w old -> 75w shipped) vetoed', () => {
  assert.equal(shippedSummary.split(/\s+/).filter(Boolean).length, 75)
  const { kept, vetoed } = revalidateCriticIssuesAgainstShipped(
    [summaryIssue], { bullets, summary: shippedSummary,
      skills: ['React', 'MERN', 'Express.js', 'MongoDB', 'Angular'],
      targetRole: 'Senior Full Stack Software Developer' })
  assert.equal(kept.length, 0, JSON.stringify(kept))
  assert.equal(vetoed[0].vetoReason, 'summary_coverage_resolved_in_shipped_summary')
})

await ck('summary_coverage still true of shipped summary keeps', () => {
  const thin = 'Senior developer building web applications with React and TypeScript for banking clients, focused on accessible interfaces and reliable delivery across teams and products in production environments today.'
  const { kept } = revalidateCriticIssuesAgainstShipped(
    [summaryIssue], { bullets, summary: thin,
      skills: ['React', 'MERN', 'Express.js', 'MongoDB'],
      targetRole: 'Senior Full Stack Software Developer' })
  assert.equal(kept.length, 1)
})

await ck('summary_coverage false against the summary in the critic payload vetoed', async () => {
  const llmGenerate = async () => ({
    text: JSON.stringify({ verdict: 'issues', issues: [
      { bulletId: null, type: 'summary_coverage',
        detail: summaryIssue.detail, fix: summaryIssue.fix }] }),
    actualModel: 'stub', tokens: null,
  })
  const res = await runRewriteCritic({
    llmGenerate, summary: shippedSummary, bullets,
    targetRole: 'Senior Full Stack Software Developer',
    brief: { claimedSkills: ['React', 'MERN', 'Express.js', 'MongoDB'],
      categorizedSkills: {} },
  })
  assert.ok(!res.issues.some((i) => i.type === 'summary_coverage'),
    JSON.stringify(res.issues))
  assert.equal(res.vetoedCriticIssues.length, 1)
})

console.log(`\n${pass} pass, ${fail} fail`)
process.exit(fail ? 1 : 0)
