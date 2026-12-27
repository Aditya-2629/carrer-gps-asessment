// Bullet critic shift tod-phod — 27 Dec 2026 IST, zero-paid mock.
// Critic code transforms ke BAAD final text judge kare; fix se quality
// gire to rollback + flag (standing rule 03:23). Kharcha extra 0:
// critic 1 call, fix sirf issue par — pehle jaisa hi.
// Run: node tests/verify_bullet_critic_shift_27dec.js
import { runFullResumeRewritePass }
  from '../agents/resume/synthesis/fullResumeRewrite.js'
import { readFileSync } from 'node:fs'

let pass = 0, fail = 0
const check = (name, cond) => { if (cond) { pass++; console.log('PASS', name) }
  else { fail++; console.log('FAIL', name) } }

const canonical = {
  candidate: { name: 'Test Candidate', targetRole: 'Data Analyst' },
  summary: 'Data Analyst with 4 years in healthcare analytics using SQL and Tableau.',
  skills: ['SQL', 'Tableau', 'Python', 'Excel'],
  experiences: [{ company: 'HealthCo', role: 'Data Analyst',
    dates: 'Jan 2022 - Present', bullets: [
      'Cleaned claims extracts and removed duplicate records for monthly reporting.',
      'Built Tableau dashboards for operations managers to track claim volumes.',
      'Wrote SQL queries to answer finance questions about claim denials.',
      'Documented metric definitions for finance and operations teams.',
    ] }],
}
const writerBullets = [
  'Cleans monthly claims extracts in SQL and removes duplicate records before finance reporting closes.',
  'Builds Tableau dashboards tracking claim volumes for weekly operations reviews with regional managers.',
  'Writes SQL queries explaining claim denial patterns for finance leaders each month.',
  'Documents metric definitions so finance and operations teams read identical numbers.',
]
const summary = 'Data Analyst with 4 years in healthcare analytics who cleans monthly claims extracts in SQL and builds Tableau dashboards for weekly operations reviews. Documents metric definitions, explains claim denial patterns for finance leaders, and keeps reporting consistent across regional teams every month.'
const categorizedSkills = { Tools: ['SQL', 'Tableau', 'Python', 'Excel'] }

function makeMock({ criticVerdict, fixBullets }) {
  const calls = []
  let criticSeen = null
  const llmGenerate = async ({ purpose, messages }) => {
    calls.push(purpose)
    const system = messages?.[0]?.content || ''
    if (purpose === 'resume_qa_critic') {
      criticSeen = JSON.parse(messages[1].content)
      if (criticVerdict === 'throw') throw new Error('critic down')
      return { text: JSON.stringify(criticVerdict), model: 'mock' }
    }
    if (purpose === 'summary_best_of_2')
      return { text: JSON.stringify({ versionA: summary, versionB: summary }), model: 'mock' }
    if (purpose === 'reader_critic')
      return { text: JSON.stringify({ score: 7.5, summaryPick: 'versionA',
        summaryPickReason: 'clear', deductions: [], weakBullets: [] }), model: 'mock' }
    if (system.includes('fixing specific problems'))
      return { text: JSON.stringify({ bullets: fixBullets }), model: 'mock' }
    if (system.includes('Rewrite each bullet below'))
      return { text: JSON.stringify({ bullets: [] }), model: 'mock' }
    return { text: JSON.stringify({
      rewrittenSummary: summary, categorizedSkills,
      humanRecruiterDiagnosis: [],
      bullets: writerBullets.map((rewritten, i) => ({
        bulletId: `experience_0_b${i}`, rewritten, isNewAdded: false,
        addedMetrics: [], addedKeywords: [], focusNote: 'rewritten' })),
    }), model: 'mock' }
  }
  return { llmGenerate, calls, seen: () => criticSeen }
}
const run = (mock) => runFullResumeRewritePass({
  canonicalResume: canonical, targetRole: 'Data Analyst',
  detectedDomain: 'healthcare', verifiedYoe: '4 years',
  missingRelevantSkills: [], llmGenerate: mock.llmGenerate })

const templateShare = (texts) => {
  const openers = texts.map((t) => t.split(/\s+/)[0].toLowerCase())
  const repeated = openers.filter((o, i) => openers.indexOf(o) !== i).length
  return Math.round(100 * repeated / Math.max(1, texts.length))
}

// A: critic pass — critic ko code-transform (planner metric) dikhna chahiye
{
  const mock = makeMock({ criticVerdict: { verdict: 'pass', issues: [] } })
  const r = await run(mock)
  const seen = mock.seen()?.bullets || []
  const writerHasDigit = writerBullets.some((t) => /\d/.test(t))
  const seenHasDigit = seen.some((b) => /\d/.test(b.rewritten || ''))
  check('A writer bullets digit-less (setup)', !writerHasDigit)
  check('A critic sees code-added metric clause (shift proof)', seenHasDigit)
  check('A critic exactly 1 call', mock.calls.filter((c) => c === 'resume_qa_critic').length === 1)
  check('A no fix call on pass', !mock.calls.includes('__fix__')
    && r.qualityGate.retries.filter((x) => x.label === 'critic').length === 0)
  const before = templateShare(writerBullets)
  const after = templateShare(r.bullets.map((b) => b.rewritten))
  console.log(`  generic/template opener share: writer ${before}% -> final ${after}%`)
  const seenMetric = Math.round(100 * seen.filter((b) => /\d/.test(b.rewritten || '')).length / Math.max(1, seen.length))
  console.log(`  critic-seen metric bullets: ${seenMetric}% (writer 0%, pehle critic ko yahi digit-less text milta tha)`)
  check('A final bullets shipped', r.bullets.length >= 4)
  globalThis.__a = r
}

// B: critic issue + fix USP kaate (metric gayab) -> rollback + flag
{
  const issue = { bulletId: 'experience_0_b0', type: 'generic_bullet',
    detail: 'generic', fix: 'make specific' }
  const mock = makeMock({ criticVerdict: { verdict: 'issues', issues: [issue] },
    fixBullets: [{ bulletId: 'experience_0_b0',
      rewritten: 'Handles reporting tasks for the team.',
      isNewAdded: false, addedMetrics: [], addedKeywords: [],
      focusNote: 'fixed' }] })
  const r = await run(mock)
  const rb = r.qualityGate.bulletEngine?.criticFixRollback
    || r.qualityGate.criticFixRollback
  console.log('  B rollback:', JSON.stringify(rb))
  check('B worsening fix rolled back', rb?.rolledBack === true)
  check('B admin flag critic_fix_rolled_back',
    (r.qualityGate.adminFlags || r.adminFlags || []).some((f) => f.kind === 'critic_fix_rolled_back'))
  check('B final bullet not the gutted fix',
    !r.bullets.some((b) => b.rewritten === 'Handles reporting tasks for the team.'))
}

// C: critic issue + achha fix (metric bacha) -> rollback nahi
{
  const issue = { bulletId: 'experience_0_b1', type: 'generic_bullet',
    detail: 'generic', fix: 'sharpen opener' }
  const mock = makeMock({ criticVerdict: { verdict: 'issues', issues: [issue] },
    fixBullets: [{ bulletId: 'experience_0_b1',
      rewritten: 'Tracks claim volumes in Tableau dashboards reviewed weekly by regional operations managers.',
      isNewAdded: false, addedMetrics: [], addedKeywords: [],
      focusNote: 'fixed' }] })
  const r = await run(mock)
  const rb = r.qualityGate.bulletEngine?.criticFixRollback
  console.log('  C rollback:', JSON.stringify(rb))
  check('C good fix kept (no rollback)', rb?.rolledBack === false)
}

// D: critic down -> degraded flag, transformed bullets ship, fake pass nahi
{
  const mock = makeMock({ criticVerdict: 'throw' })
  const r = await run(mock)
  check('D critic degraded honest', r.qualityGate.critic.degraded === true
    || r.qualityGate.criticStatus === 'degraded')
  check('D bullets still ship', r.bullets.length >= 4)
}

// Source order: transforms -> critic -> fix -> transforms -> gate
{
  const src = readFileSync(new URL(
    '../agents/resume/synthesis/fullResumeRewrite.js', import.meta.url), 'utf8')
  const firstTransform = src.indexOf('applyCodeTransforms()')
  const criticAt = src.indexOf('runRewriteCritic({')
  const secondTransform = src.indexOf('applyCodeTransforms()', criticAt)
  check('order transforms<critic<re-transform',
    firstTransform > 0 && firstTransform < criticAt && secondTransform > criticAt)
  check('rollback guard wired', src.includes('critic_fix_rolled_back')
    && src.includes('uspSnapshot'))
}

console.log(`\n${pass}/${pass + fail} = ${Math.round(100 * pass / (pass + fail))}%`)
process.exit(fail ? 1 : 0)
