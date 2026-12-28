// Parallel skills-wall repair ∥ targeted bullet retry (28 Dec 2026).
// Zero-paid delayed stub: proves the two disjoint lanes overlap,
// output is deterministic/identical across runs, and each lane's
// failure is isolated from the other. NOT live GPT-OSS proof.
// Run: node tests/verify_parallel_wall_retry_28dec.js
import assert from 'node:assert/strict'
import { runFullResumeRewritePass }
  from '../agents/resume/synthesis/fullResumeRewrite.js'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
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
const summary = 'Data Analyst with 4 years in healthcare analytics who cleans monthly claims extracts in SQL and builds Tableau dashboards for weekly operations reviews. Documents metric definitions, explains claim denial patterns for finance leaders, and keeps reporting consistent across regional teams every month.'
const RETRY_TEXT = 'Cleans monthly claims extracts in SQL, removing duplicate records before finance reporting closes each month.'
const writerBullets = [
  // b0 returned unchanged + hurting => targeted retry lane fires
  'Cleaned claims extracts and removed duplicate records for monthly reporting.',
  'Builds Tableau dashboards tracking claim volumes for weekly operations reviews with regional managers.',
  'Writes SQL queries explaining claim denial patterns for finance leaders each month.',
  'Documents metric definitions so finance and operations teams read identical numbers.',
]

function makeStub({ failRepair = false, failRetry = false, delayMs = 300 } = {}) {
  const marks = {}
  const calls = []
  const llmGenerate = async ({ purpose, messages }) => {
    const system = messages?.[0]?.content || ''
    if (system.includes('categorizedSkills you return must contain')) {
      calls.push('wall_repair'); marks.repairStart = Date.now()
      await sleep(delayMs); marks.repairEnd = Date.now()
      if (failRepair) throw new Error('wall repair down (stub)')
      const input = JSON.parse(messages[1].content)
      const wall = JSON.parse(JSON.stringify(input.currentSkills || {}))
      for (const e of input.missingSkills) (wall[e.category || 'Tools'] ||= []).push(e.name)
      return { text: JSON.stringify({ categorizedSkills: wall,
        categorizedSkillsCount: input.requiredCount }), model: 'stub' }
    }
    if (system.includes('Rewrite each bullet below')) {
      calls.push('bullet_retry'); marks.retryStart = Date.now()
      await sleep(delayMs); marks.retryEnd = Date.now()
      if (failRetry) throw new Error('bullet retry down (stub)')
      return { text: JSON.stringify({ bullets: [{
        bulletId: 'experience_0_b0', rewritten: RETRY_TEXT, isNewAdded: false,
        addedMetrics: [], addedKeywords: [], focusNote: 'retried' }] }), model: 'stub' }
    }
    if (purpose === 'resume_qa_critic')
      return { text: JSON.stringify({ verdict: 'pass', issues: [] }), model: 'stub' }
    if (purpose === 'summary_best_of_2')
      return { text: JSON.stringify({ versionA: summary, versionB: summary }), model: 'stub' }
    if (purpose === 'reader_critic')
      return { text: JSON.stringify({ score: 7.5, summaryPick: 'versionA',
        summaryPickReason: 'clear', deductions: [], weakBullets: [] }), model: 'stub' }
    if (system.includes('fixing specific problems'))
      return { text: JSON.stringify({ bullets: [] }), model: 'stub' }
    calls.push('writer')
    return { text: JSON.stringify({
      rewrittenSummary: summary,
      // Excel dropped by writer => skills-wall repair lane fires
      categorizedSkills: { Tools: ['SQL', 'Tableau', 'Python'] },
      humanRecruiterDiagnosis: [],
      bullets: writerBullets.map((rewritten, i) => ({
        bulletId: `experience_0_b${i}`, rewritten, isNewAdded: false,
        addedMetrics: [], addedKeywords: [], focusNote: 'rewritten' })),
    }), model: 'stub' }
  }
  return { llmGenerate, marks, calls }
}
const run = (stub) => runFullResumeRewritePass({
  canonicalResume: canonical, targetRole: 'Data Analyst',
  detectedDomain: 'healthcare', verifiedYoe: '4 years',
  missingRelevantSkills: [], hurtingBulletIds: ['experience_0_b0'],
  llmGenerate: stub.llmGenerate })
const wallSkills = (r) => Object.values(r.categorizedSkills || {}).flat()
const b0 = (r) => r.bullets.find((b) => b.bulletId === 'experience_0_b0')
const strip = (r) => JSON.parse(JSON.stringify(r, (k, v) =>
  /latency|duration|elapsed|timestamp|generatedAt/i.test(k) ? undefined : v))

// 1) Overlap + merged output
const s1 = makeStub()
const t0 = Date.now()
const r1 = await run(s1)
const pairMs = Math.max(s1.marks.repairEnd, s1.marks.retryEnd)
  - Math.min(s1.marks.repairStart, s1.marks.retryStart)
assert.ok(s1.calls.includes('wall_repair') && s1.calls.includes('bullet_retry'),
  `both lanes called: ${s1.calls}`)
assert.ok(s1.marks.repairStart < s1.marks.retryEnd
  && s1.marks.retryStart < s1.marks.repairEnd,
  `lanes overlap: ${JSON.stringify(s1.marks)}`)
assert.ok(pairMs < 550, `pair wall ${pairMs}ms < sequential 600ms+`)
assert.ok(wallSkills(r1).includes('Excel'), `wall repaired: ${wallSkills(r1)}`)
assert.ok(b0(r1).rewritten.includes('removing duplicate records'),
  `retry bullet merged: ${b0(r1).rewritten}`)
assert.equal(r1.skillsWriterAudit.repairAttempted, true)
assert.equal(r1.skillsWriterAudit.repairSucceeded, true)
console.log(`PASS overlap pair=${pairMs}ms (2x300ms lanes) total=${Date.now() - t0}ms`)

// 2) Identical output across runs (deterministic merge order)
const r2 = await run(makeStub())
assert.deepEqual(strip(r2), strip(r1), 'identical output vs repeat run')
console.log('PASS identical output across runs')

// 3) Failure isolation: wall repair throws, bullet retry still merges
const r3 = await run(makeStub({ failRepair: true }))
assert.ok(b0(r3).rewritten.includes('removing duplicate records'),
  'retry merged despite wall failure')
assert.ok(wallSkills(r3).includes('Excel'),
  'guard merge-back still restores wall')
assert.equal(r3.skillsWriterAudit.repairAttempted, true)
assert.equal(r3.skillsWriterAudit.repairSucceeded, false)
console.log('PASS wall-failure isolation (retry merged, guard rescued wall)')

// 4) Failure isolation: bullet retry throws, wall repair still merges
const r4 = await run(makeStub({ failRetry: true }))
assert.ok(wallSkills(r4).includes('Excel'), 'wall repaired despite retry failure')
assert.equal(r4.skillsWriterAudit.repairSucceeded, true)
assert.ok(b0(r4).rewritten.length > 0, 'b0 still shipped (original kept)')
console.log('PASS retry-failure isolation (wall repaired, bullet kept)')

console.log('PASS parallel wall-repair ∥ bullet-retry (stub proof, not live GPT-OSS)')
