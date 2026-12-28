// Regex-audit fixes (28 Dec 2026) — zero paid, stub data only.
// Dynamic-regex audit found crash / mis-match sites beyond verify8
// (rewriteCritic/baselineMetric/fullResumeRewrite, untouched here):
//  1. resumeClaudePolish fixSummaryClaims: raw tool interpolation
//     crashed on a C++ summary ("Nothing to repeat"); C# boundary
//     (\b never fires after #/+). Escaped form + lookarounds now.
//  2. pointerRetention metricPresentInText: "$1,000+" built
//     /\$\s*1000\s*+/ and threw. Suffix branched like
//     metricPresentLocal, suffix still required.
//  3. metricDensity orderSkillsWithinCategory: lone '+'/'*'/'?'
//     skill threw (/\b+\b/). Escaped + lookarounds; C++ must not
//     "prove" a lone '+'.
//  4. Unescaped-dot mis-matches: validator 'next.js' matched
//     'nextXjs', critic-seat 'Node.js' matched 'NodeXjs',
//     rewriteGuards "2.5" matched "2x5 years" and exempted an
//     invented summary metric.
//  5. Guard isolation: fixSummaryClaims callers (polishSummary,
//     recruiterEyeRead, criticResume) had no try/catch — a polish
//     guard crash must degrade (skip + log/flag, summary/resume
//     kept), never kill the writer/report.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fixSummaryClaims, safeFixSummaryClaims, polishResume }
  from '../services/resumeClaudePolish.js'
import { recruiterEyeRead, criticResume, runCriticLoop }
  from '../services/resumeCriticSeat.js'
import { metricPresentInText } from '../utils/pointerRetention.js'
import { orderSkillsWithinCategory }
  from '../agents/resume/bulletEngine/metricDensity.js'
import { checkRewrite } from '../agents/resume/validation/rewriteGuards.js'

let pass = 0, fail = 0
const ck = (name, fn) => {
  try { fn(); pass++; console.log(`PASS ${name}`) }
  catch (e) { fail++; console.log(`FAIL ${name}: ${e.message}`) }
}
const src = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8')

const mkResume = (bullets) => ({
  headline: 'Software Engineer | Python',
  skills: [
    { name: 'C++', category: 'Programming' },
    { name: 'C#', category: 'Programming' },
    { name: 'Node.js', category: 'Programming' },
    { name: 'Python', category: 'Programming' },
  ],
  experiences: [{ role: 'Engineer', company: 'Acme',
    dates: 'Jan 2024 - Present', bullets }],
  projects: [], education: [],
})
const pyOnly = () => mkResume(['Built Python APIs for reporting teams serving 500 users.'])

// --- 1. C++ / C# summary claims (crash + boundary) ---
ck('C++ summary: no crash, unproven claim removed, rest intact', () => {
  const ch = []
  const out = fixSummaryClaims(
    'Expert in C++. Built Python APIs for reporting teams.', pyOnly(), ch)
  assert.equal(out, 'Built Python APIs for reporting teams.')
  assert.ok(ch.some((c) => c.includes('C++') && c.includes('skills wall')))
})
ck('C++ + Node.js expert sentence: no "js." fragment left', () => {
  const out = fixSummaryClaims(
    'Expert in C++ and Node.js. Built Python APIs.', pyOnly(), [])
  assert.equal(out, 'Built Python APIs.')
})
ck('C# boundary: expert / skilled-list / strong-in / list-end all strip', () => {
  assert.equal(fixSummaryClaims(
    'Expert in C# services. Built Python APIs.', pyOnly(), []),
    'Built Python APIs.')
  assert.ok(!fixSummaryClaims(
    'Engineer skilled in C#, Python and SQL. Built APIs.', pyOnly(), [])
    .includes('C#'))
  assert.ok(!fixSummaryClaims(
    'Engineer skilled in Python, SQL, and C#. Built APIs.', pyOnly(), [])
    .includes('C#'))
  assert.ok(!fixSummaryClaims(
    'Engineer strong in C#. Built Python APIs.', pyOnly(), [])
    .includes('C#'))
  assert.equal(fixSummaryClaims(
    'Engineer working on C++ and Python services. Built APIs.', pyOnly(), []),
    'Engineer working on Python services. Built APIs.')
})
ck('proved C++ / C# stay in summary (bullet proof wins)', () => {
  assert.equal(fixSummaryClaims('Expert in C++. Built APIs.',
    mkResume(['Built C++ services for trading teams.']), []),
    'Expert in C++. Built APIs.')
  assert.equal(fixSummaryClaims('Strong in C#. Built APIs.',
    mkResume(['Built C# services for billing teams.']), []),
    'Strong in C#. Built APIs.')
})
ck('Node.js literal in polish: NodeXjs untouched, Node.js stripped', () => {
  assert.equal(fixSummaryClaims(
    'Engineer working with NodeXjs and Python. Built APIs.', pyOnly(), []),
    'Engineer working with NodeXjs and Python. Built APIs.')
  assert.equal(fixSummaryClaims(
    'Engineer working with Node.js and Python. Built APIs.', pyOnly(), []),
    'Engineer working with Python. Built APIs.')
})
ck('polishResume end-to-end: C++ summary no crash, wall keeps C++ (USP)', () => {
  const resume = { ...pyOnly(),
    summary: 'Expert in C++ and Node.js. Built Python APIs for reporting teams serving 500 users.' }
  const p = polishResume(structuredClone(resume))
  assert.ok(!p.resume.summary.includes('C++'), p.resume.summary)
  assert.ok(!p.resume.summary.startsWith('js.'), p.resume.summary)
  assert.ok(p.resume.skills.some((s) => s.name === 'C++'),
    'claimed C++ must stay in the skills wall')
  assert.ok(!p.changes.some((c) => /degraded/.test(c)),
    `unexpected degrade: ${p.changes.join(' | ')}`)
})

// --- 2. $1,000+ pointer metric ---
ck('$1,000+ metric: no crash, suffix required, commas optional', () => {
  assert.equal(metricPresentInText('$1,000+ savings',
    'Delivered $1,000+ in savings.'), true)
  assert.equal(metricPresentInText('$1,000+ savings',
    'Delivered $1000+ in savings.'), true)
  assert.equal(metricPresentInText('$1,000+ savings',
    'Delivered $1,000 in savings.'), false) // '+' declared, absent
  assert.equal(metricPresentInText('$1,000+ savings',
    'Delivered savings for teams.'), false)
  assert.equal(metricPresentInText('$50K savings',
    'Delivered $50K savings.'), true)
  assert.equal(metricPresentInText('$50K savings',
    'Delivered $50 savings.'), false)
  assert.equal(metricPresentInText('$1000 savings',
    'Delivered $10000 savings.'), false) // no prefix match
  assert.equal(metricPresentInText('$1.2M revenue',
    'Supported $1.2M revenue.'), true)
  assert.equal(metricPresentInText('$1.2M revenue',
    'Supported $1x2M revenue.'), false) // dot is literal
})

// --- 3. Lone single-char skills ---
ck("lone '+'/'*'/'?'/'R' skill: no crash, proof semantics exact", () => {
  for (const sk of ['+', '*', '?', 'R']) {
    const proved = orderSkillsWithinCategory(
      [{ name: sk, category: 'Tools' }],
      [{ text: 'Built + * ? r things for teams' }])
    assert.deepEqual(proved.unsupportedSkills, [], `${sk} should be proved`)
    const unproved = orderSkillsWithinCategory(
      [{ name: sk, category: 'Tools' }],
      [{ text: 'Built C++ services for trading teams' }])
    assert.deepEqual(unproved.unsupportedSkills, [sk],
      `${sk} must not be proved by C++ / absent text`)
    assert.equal(unproved.skills.length, 1, 'wall term never cut (USP)')
  }
})

// --- 4. Unescaped-dot mis-matches ---
ck('critic Node.js literal: NodeXjs no finding, Node.js flagged+fixed', () => {
  const base = { ...pyOnly(), summary: 'Skilled in NodeXjs and Python.' }
  assert.ok(!recruiterEyeRead(base)
    .some((f) => f.key === 'summary-claim'))
  const hit = recruiterEyeRead(
    { ...pyOnly(), summary: 'Skilled in Node.js and Python.' })
    .find((f) => f.key === 'summary-claim')
  assert.ok(hit, 'unproven Node.js must be a summary-claim finding')
  assert.ok(!hit.fixed.includes('Node.js'), hit.fixed)
  assert.ok(hit.fixed.includes('Python'), hit.fixed)
})
ck("validator 'next.js' escaped (branch is correctedText-only; source pin)", () => {
  // detectUnsupportedClaims never calls checkTextField with a
  // .correctedText field today, so this branch is not reachable
  // behaviourally — pin the escaped form in source instead.
  const s = src('../agents/resume/resumeAgent.validator.js')
  assert.ok(!s.includes('`\\\\b${tech}\\\\b`'),
    'raw tech interpolation is back in validator')
  assert.ok(s.includes("tech.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&')"),
    'escaped tech form missing in validator')
})
ck('rewriteGuards 2.5 literal: 2.5y exempt, 2x5y and 12.5y not', () => {
  const base = {
    canonicalResume: { experiences: [{ company: 'Acme', bullets: [] }] },
    bullets: [{ bulletId: 'b1', original: 'Built Python APIs for reporting.',
      rewritten: 'Built Python APIs for reporting.' }],
    originalSummary: 'Engineer building Python APIs for reporting teams.',
    verifiedYoe: '2.5 years', existingSkills: ['Python'],
  }
  const invented = (summary) => checkRewrite({ ...base, summary }).issues
    .filter((i) => i.type === 'summary_invented_metric')
  assert.deepEqual(invented(
    'Engineer with 2.5 years building Python APIs, cutting report time across 2.5 dashboards for teams.'),
    [], 'verified 2.5 years must exempt the 2.5 token')
  assert.equal(invented(
    'Engineer with 2x5 years building Python APIs, cutting report time across 2.5 dashboards for teams.').length,
    1, '"2x5 years" must not exempt an invented 2.5 metric')
  assert.equal(invented(
    'Engineer building Python APIs, cutting report time across 2.5 dashboards for teams over 12.5 years.').length,
    1, '"12.5 years" must not exempt a 2.5 metric')
})

// --- 5. Guard isolation ---
ck('safeFixSummaryClaims: guard crash degrades, summary kept + flag', () => {
  const ch = []
  // Crash injection: skills is a string, .filter inside the guard throws.
  const out = safeFixSummaryClaims('Expert in C++.',
    { skills: 'not-an-array', experiences: [] }, ch)
  assert.equal(out, 'Expert in C++.')
  assert.ok(ch.some((c) => /summary-claim guard degraded/.test(c)), ch.join())
})
ck('polishResume: polish crash degrades to unpolished resume + flag', () => {
  const p = polishResume({ summary: 'Expert in C++.',
    skills: 'not-an-array', experiences: 'nope' })
  assert.equal(p.resume.summary, 'Expert in C++.')
  assert.ok(p.changes.some((c) => /polish guard degraded/.test(c)),
    p.changes.join())
  assert.deepEqual(p.prepVerify, [])
})
ck('critic paths survive C++ summary (no writer/report kill)', () => {
  const resume = { ...pyOnly(),
    summary: 'Expert in C++ and Node.js. Built Python APIs for reporting teams serving 500 users.' }
  assert.ok(Array.isArray(criticResume(structuredClone(resume))))
  const loop = runCriticLoop(structuredClone(resume))
  assert.ok(loop.resume && typeof loop.resume.summary === 'string')
  assert.ok(!loop.resume.summary.startsWith('js.'), loop.resume.summary)
})
ck('callers use the safe wrapper, no direct fixSummaryClaims call left', () => {
  const polish = src('../services/resumeClaudePolish.js')
  const critic = src('../services/resumeCriticSeat.js')
  assert.ok(polish.includes('sClean = safeFixSummaryClaims('))
  assert.ok(!critic.includes('= fixSummaryClaims('),
    'critic still calls fixSummaryClaims unguarded')
  assert.equal((critic.match(/safeFixSummaryClaims\(/g) || []).length, 2,
    'both critic callers (recruiterEyeRead + criticResume) must be wrapped')
})

console.log(`\n${pass} passed, ${fail} failed`)
if (fail > 0) process.exit(1)
