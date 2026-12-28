/**
 * Verify12 summary + rollback metric top-up (28 Dec 2026, local stub
 * only — no paid API, no push).
 * Trace: writer summary failed, precise-brief repair introduced
 * first-person, critic rollback restored that failed summary,
 * ship-gate repair rebuilt from original sentences, check-53 acronym
 * strip shipped "learning Generative including RAG" at 75% coverage
 * while the coverage-aware code summary sat unused; rollback metric
 * top-up logged suggested 11->10 budget=0 and replaced nothing.
 * Run: node backend/tests/verify_verify12_summary_metric_topup_28dec.js
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {
  buildCodeSummary, repairUnbackedSummaryAcronyms,
  resolveShippedSummaryCheck53,
} from '../agents/resume/validation/codeEnforcement.js'
import { planDensityMetrics }
  from '../agents/resume/bulletEngine/metricDensity.js'
import { measureSummaryCoverage }
  from '../agents/resume/synthesis/summaryCritic27Dec.js'

let pass = 0, fail = 0
const check = (name, fn) => {
  try { fn(); pass++; console.log('PASS', name) }
  catch (e) { fail++; console.log('FAIL', name, '-', e.message) }
}

const dir = '/home/hatch/workspace/your_files/alekya-gptoss-verify12-28dec'
const report = JSON.parse(fs.readFileSync(`${dir}/report.json`, 'utf8'))
const ra = report.resume_agent
const bullets = ra.fullBulletRewrites
const shipped = bullets.map((b) => b.rewritten)
const factBullets = bullets.map((b) => ({
  bulletId: b.bulletId, original: b.original, rewritten: b.rewritten,
}))
const wall = Object.values(ra.categorizedSkills || {}).flat()
const originalSummary = bullets.length
  ? 'Senior full stack developer with 6+ years of experience in banking and healthcare, building web applications with React, TypeScript, Next.js, Node.js, Express.js, MongoDB, and Java Spring Boot. Strong in accessibility (WCAG 2.1 AA, Section 508), REST API design, secure authentication with JWT and OAuth 2.0, and microservices delivered with Docker, Kubernetes, and CI/CD on AWS and Azure. Currently learning Generative AI, including RAG, LangChain, LangGraph, and multi-agent orchestration, through personal projects.'
  : ''
const coverageContext = {
  factBullets, skills: wall, targetRole: 'Senior Full Stack Developer',
  domainWords: ['banking and healthcare'], originalSummary,
  voice: 'no-i',
}
const codeSummary = buildCodeSummary({
  headline: 'Senior Full Stack Developer',
  roles: [
    { title: 'Senior Full Stack Developer',
      company: 'Collabera / Bank of America',
      bullets: shipped.slice(0, 9) },
    { title: 'Full Stack Developer', company: 'It America',
      bullets: shipped.slice(9, 18) },
    { title: 'Software Developer', company: 'Capgemini',
      bullets: shipped.slice(18, 24) },
  ],
  projects: [{ bullets: shipped.slice(24) }],
  skillsLines: Object.entries(ra.categorizedSkills || {})
    .map(([category, names]) => ({ category, names })),
  originalSummary,
}, { claimableYears: 6, domainLabel: 'banking and healthcare',
  originalSummary, factBullets })
const backingCorpus = shipped.join(' ')

check('phrase-aware acronym strip: Generative AI, including X', () => {
  const lead = 'Senior developer building React and Node.js applications for banking teams with accessible interfaces and secure services. '
  const r = repairUnbackedSummaryAcronyms(
    `${lead}Currently learning Generative AI, including RAG, LangChain, and LangGraph, through personal projects.`,
    'React Node.js RAG LangChain LangGraph personal projects')
  assert.equal(r.summary,
    `${lead}Currently learning RAG, LangChain, and LangGraph, through personal projects.`)
  assert.deepEqual(r.remaining, [])
})

check('phrase-aware acronym strip: AI including / tools / expertise', () => {
  const cases = [
    ['Exploring AI, including RAG and LangChain, through projects.',
      'RAG LangChain projects',
      'Exploring RAG and LangChain, through projects.'],
    ['Built Generative AI-powered tools for support teams.',
      'support teams tools', 'Built tools for support teams.'],
    ['Built Generative AI tools for support teams.',
      'support teams tools', 'Built tools for support teams.'],
    ['Brings expertise in Generative AI and React delivery.',
      'React delivery', 'Brings expertise in React delivery.'],
    ['Ships React, Generative AI, and Node.js services.',
      'React Node.js services', 'Ships React and Node.js services.'],
    ['Currently learning Generative AI, such as RAG and LangChain, through projects.',
      'RAG LangChain projects',
      'Currently learning RAG and LangChain, through projects.'],
    ['Currently learning Artificial Intelligence (AI), including RAG and LangChain, through projects.',
      'RAG LangChain projects',
      'Currently learning RAG and LangChain, through projects.'],
    ['Deployed CI/CD on Azure and AWS, and RAG services for banking teams.',
      'CI/CD Azure RAG banking',
      'Deployed CI/CD on Azure, and RAG services for banking teams.'],
    ['Strong in Azure, AWS and Docker delivery for banking teams.',
      'Azure Docker banking',
      'Strong in Azure and Docker delivery for banking teams.'],
  ]
  const lead = 'Senior developer building React and Node.js applications for banking teams with accessible interfaces and secure services. '
  for (const [input, corpus, expected] of cases) {
    const r = repairUnbackedSummaryAcronyms(lead + input,
      `React Node.js ${corpus}`)
    assert.equal(r.summary, lead + expected, input)
    assert.ok(!/Generative including|AI including/.test(r.summary))
  }
})

check('verify12 original summary: AWS + AI removed without garble', () => {
  const r = repairUnbackedSummaryAcronyms(originalSummary, backingCorpus)
  assert.ok(!/\bAWS\b/.test(r.summary), r.summary)
  assert.ok(!/Generative including/.test(r.summary), r.summary)
  assert.ok(r.summary.includes('learning RAG, LangChain, LangGraph'),
    r.summary)
  assert.ok(r.summary.includes('CI/CD on Azure'), r.summary)
})

check('deterministic rebuild: coverage-complete, capped, no dangling tail', () => {
  const words = codeSummary.split(/\s+/).filter(Boolean).length
  const m = measureSummaryCoverage({
    summary: codeSummary, bullets: factBullets, skills: wall,
    targetRole: 'Senior Full Stack Developer',
    domainWords: ['banking and healthcare'], originalSummary })
  console.log('  code summary:', codeSummary)
  console.log(`  words=${words} coverage=${m.coveragePct}% errors=${m.errorIssues.map((i) => i.slot).join(',')}`)
  assert.ok(words >= 40 && words <= 75, `${words} words`)
  assert.deepEqual(m.missingMustCoverSkills, [])
  assert.ok(m.resultNumbers.length > 0, 'result metric missing')
  for (const name of ['MERN', 'Angular', 'FastAPI'])
    assert.ok(codeSummary.includes(name), `${name} missing`)
  assert.ok(!/\bI\b|\bmy\b|\bme\b/i.test(codeSummary))
  assert.ok(!/lifted provider\.|Generative including/.test(codeSummary))
  assert.ok(!codeSummary.includes('Collabera')
    || codeSummary.includes('Collabera / Bank of America'),
    'composite employer narrowed')
})

check('verify12 replay: failed writer summary yields to deterministic rebuild', () => {
  // resp-9 first-person repair summary restored by critic rollback,
  // then original-like ship-gate rebuild at 75% coverage.
  const shippedSummary = ra.summaryOptimization?.shippedSummary
    || ra.rewrittenSummary
  const r = resolveShippedSummaryCheck53({
    summary: shippedSummary, codeSummary, backingCorpus,
    coverageContext })
  console.log('  resolver:', r.source, JSON.stringify(r.coverage))
  assert.equal(r.source, 'code_summary_adopted')
  assert.equal(r.summary, codeSummary)
  assert.ok(r.applied.some((a) =>
    a.startsWith('summary-code-adopted:coverage-repair-fail:')))
  assert.ok(r.flag?.action.includes('deterministic coverage-aware rebuild'))
  assert.ok(!/Generative including/.test(r.summary))
})

check('good writer summary ships byte-identical (no adoption)', () => {
  const r = resolveShippedSummaryCheck53({
    summary: codeSummary, codeSummary: `${codeSummary} Extra.`,
    backingCorpus, coverageContext })
  assert.equal(r.source, 'writer')
  assert.equal(r.summary, codeSummary)
  assert.deepEqual(r.applied, [])
})

check('invalid code summary: honest unresolved flag, no fake adoption', () => {
  const shippedSummary = ra.summaryOptimization?.shippedSummary
    || ra.rewrittenSummary
  const r = resolveShippedSummaryCheck53({
    summary: shippedSummary,
    codeSummary: `${'word '.repeat(90)}AWS.`,
    backingCorpus, coverageContext })
  assert.notEqual(r.source, 'code_summary_adopted')
  assert.equal(r.flag?.kind, 'summary_coverage_unresolved')
})

check('rollback metric top-up: forced replacement on another bullet', () => {
  const mk = (bulletId, company, isCurrentRole, rewritten) => ({
    bulletId, section: 'experience', company, isCurrentRole,
    original: rewritten, rewritten, addedMetrics: [], addedKeywords: [],
  })
  const fixture = [
    mk('cur_b01', 'CoCurrent', true,
      'Migrated 50+ legacy pages and raised Lighthouse scores to 95%+ for the portal'),
    mk('cur_b02', 'CoCurrent', true,
      'Built accessibility updates across 200+ screens for 100,000+ employees'),
    mk('mid_b01', 'CoMid', false,
      'Cut data-retrieval latency by 40% for provider teams'),
    mk('mid_b02', 'CoMid', false,
      'Reduced booking errors by 20% across the scheduling flow'),
    mk('mid_b03', 'CoMid', false,
      'Built the customer portal application for account teams'),
    mk('old_b01', 'CoOld', false,
      'Shipped reporting features for operations managers'),
    mk('old_b02', 'CoOld', false,
      'Developed the billing platform application for finance teams'),
    mk('old_b03', 'CoOld', false,
      'Maintained internal tools for support staff'),
    mk('old_b04', 'CoOld', false,
      'Created the onboarding portal application for new hires'),
    mk('old_b05', 'CoOld', false,
      'Supported release coordination for product teams'),
  ]
  const opts = { level: 'senior', yearsExperience: 6,
    roleFamily: 'software_engineer', jdLabels: [],
    originalBullets: fixture }
  const normal = planDensityMetrics(fixture, opts)
  assert.equal(normal.density.budget, 0,
    `normal budget ${normal.density.budget} at ${normal.density.beforePct}%`)
  const forced = planDensityMetrics(fixture, {
    ...opts, forceTopUpCount: 1, excludeBulletIds: ['mid_b01'] })
  console.log('  top-up added:',
    forced.added.map((a) => `${a.bulletId}=${a.metric}`).join(' | '),
    JSON.stringify(forced.density))
  assert.equal(forced.density.budget, 1)
  assert.equal(forced.density.forceTopUpCount, 1)
  assert.equal(forced.added.length, 1)
  assert.notEqual(forced.added[0].bulletId, 'mid_b01')
  const target = forced.bullets.find(
    (b) => b.bulletId === forced.added[0].bulletId)
  assert.ok((target.addedMetrics || []).includes(forced.added[0].metric),
    'replacement metric not declared')
  assert.ok(/\d/.test(target.rewritten),
    'replacement metric not in shipped text')
  assert.ok(forced.added[0].metricBasis
    && forced.added[0].metricDefend, 'prep basis/defence missing')
  // Cumulative cap: six real in-text suggested declarations already
  // shipped -> forced top-up adds nothing instead of breaching cap.
  const capped = fixture.map((b, i) => i < 6
    ? { ...b, rewritten: `${b.rewritten} across ${10 + i}+ teams`,
        original: b.original, addedMetrics: [`${10 + i}+ teams`] }
    : b)
  const cappedRun = planDensityMetrics(capped, {
    ...opts, forceTopUpCount: 1, excludeBulletIds: ['mid_b01'] })
  assert.equal(cappedRun.density.forceTopUpCount, 0)
})

console.log(`\n${pass} pass, ${fail} fail`)
process.exit(fail ? 1 : 0)
