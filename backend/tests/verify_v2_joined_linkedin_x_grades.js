// V2 joined-lane tod-phod (24 Dec 2026, local only, 0 paid calls).
// Mock generateFn = stand-in; production synthesis = llmGateway
// OpenRouter-only. Covers RERATE veto items 1/2/5 + X12 false flag.
import assert from 'node:assert'
import { runJoinedLinkedInLane, stripCandidateLinkedInPayload, buildUnifiedSynthesis }
  from '../services/joinedBackend.js'
import { findXPlaceholders, runDeterministicResumeCritic }
  from '../agents/resume/validation/rewriteCritic.js'
import { ensureOpenToWork } from '../agents/linkedin/linkedinSynthesis.js'

let pass = 0, fail = 0
const check = async (name, fn) => {
  try { await fn(); pass++; console.log('PASS', name) }
  catch (e) { fail++; console.log('FAIL', name, '-', e.message) }
}

const profile = {
  fullName: 'Sample Healthcare Analyst',
  headline: 'Healthcare Data Analyst',
  about: 'Healthcare data analyst working with claims data and SQL reporting for payer operations teams.',
  url: 'https://www.linkedin.com/in/sample-healthcare-analyst',
  skills: ['SQL', 'EDI X12', '837 Claims', 'Excel', 'Tableau'],
  experiences: [{
    title: 'Healthcare Data Analyst', company: 'Sample Payer',
    dates: 'Jan 2022 – Present',
    description: 'Validated EDI X12 837 claim files and built SQL reports on denial rates for operations reviews every week.',
  }],
  education: [{ school: 'Sample University', degree: 'BCA', dates: '2018 – 2021' }],
  connectionsCount: 320,
}
const resumeJson = {
  candidate: { name: 'Sample Healthcare Analyst', targetRole: 'Healthcare Data Analyst' },
  skills: ['SQL', 'EDI X12', '837 Claims', 'Excel', 'Tableau'],
  experiences: profile.experiences,
}

// Mock synthesis: headlines WITHOUT "Open to Work" — code must enforce.
let mockCalls = 0
const mockGenerateFn = async (req) => {
  mockCalls++
  assert.equal(req.purpose, 'linkedin_analysis')
  return {
    provider: 'mock-standin', actualModel: 'mock', fallbackTriggered: false,
    text: JSON.stringify({
      headlines: [
        { headline: 'Healthcare Data Analyst | SQL, EDI X12, 837 Claims | Denial Reporting', whyItWorks: 'Role + proven skills.' },
        { headline: 'Healthcare Data Analyst | Tableau, Excel, SQL | Claims Operations Analytics', whyItWorks: 'Alternative.' },
      ],
      aboutRewrite: {
        professionalJourney: 'Healthcare data analyst working with claims data.',
        specializationAndProof: 'EDI X12 837 validation and SQL denial reporting.',
        directionAndNetworking: 'Targeting Healthcare Data Analyst roles.',
        keywordsUsed: ['SQL', 'EDI X12'],
      },
    }),
  }
}

await check('joined lane: optimizedHeadlines non-null + Open to Work enforced', async () => {
  const r = await runJoinedLinkedInLane(
    { linkedinData: profile, targetRole: 'Healthcare Data Analyst', resumeJson, answers: {} },
    { linkedinGenerateFn: mockGenerateFn })
  assert.equal(r.dataAvailable, true, 'profile assessed')
  assert.equal(typeof r.score, 'number', 'one final score')
  assert.ok(Array.isArray(r.optimizedHeadlines) && r.optimizedHeadlines.length >= 1,
    'headlines non-null: ' + JSON.stringify(r.optimizedHeadlines))
  for (const h of r.optimizedHeadlines) {
    const text = typeof h === 'string' ? h : h.headline
    assert.ok(text.includes('Open to Work'), 'OTW in: ' + text)
    assert.ok(text.length <= 220, 'headline <=220: ' + text.length)
  }
  assert.ok(mockCalls >= 1, 'synthesis LLM lane called (mock), calls=' + mockCalls)
  assert.ok(!('grades' in r), 'grades object candidate payload mein nahi')
  assert.ok(!('adminDebug' in r), 'adminDebug candidate payload mein nahi')
  const numericScoreKeys = []
  const scan = (v, path) => {
    if (Array.isArray(v)) v.forEach((x, i) => scan(x, `${path}[${i}]`))
    else if (v && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) {
        if (typeof x === 'number' && /score/i.test(k)) numericScoreKeys.push(`${path}.${k}`)
        scan(x, `${path}.${k}`)
      }
    }
  }
  scan(JSON.parse(JSON.stringify(r)), '')
  assert.deepEqual(numericScoreKeys, ['.score'],
    'ek hi numeric score candidate payload mein: ' + numericScoreKeys.join(','))
})

await check('no LinkedIn data: score null + headlines null, kuch invent nahi', async () => {
  const r = await runJoinedLinkedInLane(
    { linkedinData: null, targetRole: 'Healthcare Data Analyst', resumeJson, answers: {} },
    { linkedinGenerateFn: mockGenerateFn })
  assert.equal(r.dataAvailable, false)
  assert.equal(r.score, null)
  assert.equal(r.optimizedHeadlines, null)
  assert.ok(!('grades' in r), 'no-data payload mein bhi grades nahi')
})

await check('strip helper: purana precomputed grades payload saaf', () => {
  const old = { score: 72, grade: 'B', grades: { headline: { score: 80, grade: 'B' } },
    adminDebug: { grades: {} }, optimizations: { grades: { x: 1 }, headlines: [] } }
  const clean = stripCandidateLinkedInPayload(old)
  assert.ok(!('grades' in clean) && !('adminDebug' in clean))
  assert.ok(!('grades' in clean.optimizations))
  assert.equal(clean.score, 72, 'ek final score barkarar')
})

await check('unified synthesis: headlines carry, ek score', async () => {
  const linkedin = await runJoinedLinkedInLane(
    { linkedinData: profile, targetRole: 'Healthcare Data Analyst', resumeJson, answers: {} },
    { linkedinGenerateFn: mockGenerateFn })
  const s = buildUnifiedSynthesis({ diagnosis: null, resume: null, linkedin,
    actionPlan: { priorityActions: [], laterActions: [] }, answers: {} })
  assert.ok(s.linkedin.optimizedHeadlines.length >= 1)
  assert.ok(s.linkedin.optimizedHeadlines[0].headline.includes('Open to Work'))
})

await check('ensureOpenToWork: variant normalize + cap', () => {
  assert.ok(ensureOpenToWork('Data Analyst #OpenToWork').includes('Open to Work'))
  assert.ok(!ensureOpenToWork('Data Analyst #OpenToWork').includes('#OpenToWork'))
  const long = ensureOpenToWork('Healthcare Data Analyst | ' + 'SQL, Tableau, Excel, Python, '.repeat(12))
  assert.ok(long.includes('Open to Work') && long.length <= 220, long)
})

await check('X placeholder: EDI X12 / 837 / ICD-10 legit, flag nahi', () => {
  for (const t of [
    'Validated EDI X12 837/835 claim files for payer operations',
    'Mapped ICD-10 codes and HL7 feeds; 3x faster reconciliation',
    'Built X12 277CA rejection reports in SQL',
  ]) assert.equal(findXPlaceholders(t).length, 0, t)
})

await check('X placeholder: asal X/TBD ab bhi pakda jata hai', () => {
  for (const t of [
    'Improved denial rate by X%', 'Served X users across regions',
    'Cut processing time by [X] hours', 'Reduced errors by XX percent',
    'Achieved TBD improvement in accuracy',
  ]) assert.ok(findXPlaceholders(t).length >= 1, t)
})

await check('deterministic critic: X12 bullet par x_placeholder nahi, X bullet par hai', () => {
  const clean = runDeterministicResumeCritic({ bullets: [{
    bulletId: 'b1', original: 'Validated EDI X12 837 files',
    rewritten: 'Validated EDI X12 837 claim files and cut rejection rework across payer operations',
    addedMetrics: [], addedKeywords: ['EDI X12'],
  }] })
  assert.ok(!clean.issues.some((i) => i.type === 'x_placeholder'),
    JSON.stringify(clean.issues))
  const dirty = runDeterministicResumeCritic({ bullets: [{
    bulletId: 'b1', original: 'Validated claim files',
    rewritten: 'Validated claim files, improving accuracy by X%',
    addedMetrics: [], addedKeywords: [],
  }] })
  assert.ok(dirty.issues.some((i) => i.type === 'x_placeholder'),
    'asal X placeholder flag hona chahiye')
})

await check('reportGeneration import + joined wiring resolve', async () => {
  const rg = await import('../services/reportGeneration.js')
  assert.equal(typeof rg.generateReportBundle, 'function')
})

console.log(`\n${pass} pass, ${fail} fail (mock synthesis, 0 paid calls)`)
process.exit(fail ? 1 : 0)
