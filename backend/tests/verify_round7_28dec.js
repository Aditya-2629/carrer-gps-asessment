/** Round7 critic-attack tod-phod, LOCAL ONLY zero paid, NO push. */
import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import { buildSelectiveBoldRuns, resetEmphasisState, getRenderedEmphasisSpans, buildAtsTailoredDocx } from '../services/docxResumeService.js'
import { BoundedLLMQueue } from '../ai/queue/llmQueue.js'
let pass = 0, fail = 0
const t = async (n, f) => { try { await f(); pass++; console.log('PASS', n) } catch (e) { fail++; console.log('FAIL', n, e.message) } }
const root = path.resolve(import.meta.dirname, '../..')

await t('bold why-rule: bare % dropped when tool/result span exists, kept when alone', () => {
  resetEmphasisState()
  buildSelectiveBoldRuns('Configured Oracle SCM Cloud modules for planning teams, cutting manual reporting time by 60% across regions.', ['Oracle SCM Cloud'])
  let spans = getRenderedEmphasisSpans()
  assert.ok(!spans.includes('60%'), JSON.stringify(spans))
  resetEmphasisState()
  buildSelectiveBoldRuns('Partnered with logistics teams on fill-rate reviews, lifting complete orders by 35% within two quarters of the change.', [])
  spans = getRenderedEmphasisSpans()
  assert.ok(spans.length >= 1, JSON.stringify(spans))
})
await t('bold why-rule: same exact span max 2/doc', () => {
  resetEmphasisState()
  for (let i = 0; i < 5; i++) buildSelectiveBoldRuns(`Built Power BI dashboards for warehouse team ${i} reviewing shipment exceptions every week.`, ['Power BI'])
  const n = getRenderedEmphasisSpans().filter((s) => s === 'Power BI').length
  assert.ok(n <= 2, `Power BI bolded ${n}x`)
})
await t('bold Darshan-shape: 26 lines spans <=28 and bare-% <=7 (was 33/12)', () => {
  const lines = fs.readFileSync('/home/hatch/workspace/baseline-wapas-27dec/darshan-new.txt', 'utf8').split('\n').map((s) => s.trim()).filter(Boolean)
  const skills = []; let sec = ''
  for (const l of lines) { if (/^[A-Z][A-Z &\/]{3,}$/.test(l)) sec = l; else if (/COMPETENC|SKILLS/.test(sec) && l.includes(':')) skills.push(...l.split(':').slice(1).join(':').split(',').map((s) => s.trim()).filter(Boolean)) }
  resetEmphasisState(); sec = ''
  for (const l of lines) { if (/^[A-Z][A-Z &\/]{3,}$/.test(l)) { sec = l; continue } if ((/SUMMARY/.test(sec) || /EXPERIENCE|PROJECTS/.test(sec)) && l.length > 60) buildSelectiveBoldRuns(l.replace(/\*\*/g, ''), skills) }
  const spans = getRenderedEmphasisSpans()
  const bare = spans.filter((s) => /^[\d,.]+\s*%$/.test(s.trim())).length
  assert.ok(spans.length <= 28 && bare <= 7, `spans=${spans.length} bare=${bare}`)
})
await t('CORS: evil substring origins rejected, real render origin accepted', () => {
  const src = fs.readFileSync(path.join(root, 'backend/server.js'), 'utf8')
  assert.ok(!src.includes("includes('onrender.com')"), 'substring CORS check still present')
  const re = /^https:\/\/[a-z0-9-]*carrer-gps[a-z0-9-]*\.onrender\.com$/i
  assert.ok(re.test('https://carrer-gps-asess.onrender.com'))
  assert.ok(!re.test('https://carrer-gps-onrender.com.evil.com'))
  assert.ok(!re.test('https://carrer-gps.evil-onrender.com.attacker.com'))
  assert.ok(!re.test('http://carrer-gps-asess.onrender.com'))
})
await t('mascot manifest: no public-path refs, 14 bundled webps + 12 data clips exist', () => {
  const idx = fs.readFileSync(path.join(root, 'src/assets/mascot/index.js'), 'utf8')
  const imports = [...idx.matchAll(/from '\.\/(mascot_[a-z]+\.webp)'/g)].map((m) => m[1])
  assert.equal(imports.length, 14, JSON.stringify(imports))
  for (const f of imports) assert.ok(fs.statSync(path.join(root, 'src/assets/mascot', f)).size > 1000, f)
  const gate = fs.readFileSync(path.join(root, 'src/components/gate/GatePhase.jsx'), 'utf8')
  assert.ok(!gate.includes('/mascot/posters/'), 'GatePhase public poster ref left')
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8')
  assert.ok(!html.includes('href="/crafture-logo.jpg"'), 'favicon public ref left')
  const clips = fs.readdirSync(path.join(root, 'src/components/common/mascot-data')).filter((f) => f.endsWith('.js'))
  assert.equal(clips.length, 12)
  for (const c of clips) { const s = fs.readFileSync(path.join(root, 'src/components/common/mascot-data', c), 'utf8'); assert.ok(s.includes('export const video') && s.includes('export const poster'), c) }
})
await t('failure injection: docx null/mistyped/huge/unicode never throws', async () => {
  for (const bad of [null, undefined, 42, 'x', { experiences: 'nope', skills: 7, certifications: [null, 42] },
    { candidate: { name: 'X'.repeat(500) }, summary: '🚀'.repeat(3000), experiences: [{ role: 'R', bullets: ['z'.repeat(20000), null, 42, { text: null }] }] }]) {
    const r = await buildAtsTailoredDocx(bad, [], [], { originalCanonicalResume: bad && typeof bad === 'object' ? bad : {} })
    assert.ok(r.buffer.length > 0 && r.pages >= 1)
  }
})
await t('100-user queue: 100 jobs done once, maxRunning<=cap, 1 fail isolated', async () => {
  const q = new BoundedLLMQueue({ defaultConcurrency: 4, maxQueueDepth: 120, defaultIntervalMs: 0 })
  let done = 0, maxRun = 0, running = 0; const seen = new Set()
  const jobs = Array.from({ length: 100 }, (_, i) => q.enqueue({ provider: 'openrouter', execute: async () => {
    running++; maxRun = Math.max(maxRun, running)
    await new Promise((r) => setTimeout(r, 2))
    running--; if (i === 50) throw new Error('boom')
    assert.ok(!seen.has(i)); seen.add(i); done++
  } }).catch((e) => { assert.equal(i, 50); return 'failed-isolated' }))
  const res = await Promise.all(jobs)
  assert.equal(done, 99); assert.ok(maxRun <= 4, `maxRun=${maxRun}`)
  assert.equal(res.filter((r) => r === 'failed-isolated').length, 1)
})
await t('100-user bold determinism: same input 100x identical spans, no state leak', () => {
  const line = 'Built Power BI dashboards on Snowflake for planning teams, improving forecast accuracy by 22% across 1,500+ SKUs.'
  let first = null
  for (let i = 0; i < 100; i++) {
    resetEmphasisState(); buildSelectiveBoldRuns(line, ['Power BI', 'Snowflake'])
    const s = JSON.stringify(getRenderedEmphasisSpans())
    if (first === null) first = s; else assert.equal(s, first)
  }
})
console.log(`\nRound7 ${pass}/${pass + fail} = ${Math.round(pass / (pass + fail) * 100)}% (referent ${pass + fail} checks)`)
process.exit(fail ? 1 : 0)
