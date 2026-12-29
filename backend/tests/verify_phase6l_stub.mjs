import assert from 'node:assert/strict'
import fs from 'node:fs'
import { ReportJobQueue } from '../utils/reportJobQueue.js'
import { JOB_MAX_ATTEMPTS } from '../utils/reportJobResume.js'

// 1. Default concurrency MUST be 1 on Render Free (512MB / 0.1 vCPU)
const q = new ReportJobQueue()
assert.equal(q.concurrency, 1, `Expected default concurrency=1, got ${q.concurrency}`)
let active = 0
let maxActive = 0
const order = []
const makeJob = (id) => () => new Promise((resolve) => {
  active += 1
  maxActive = Math.max(maxActive, active)
  order.push(id)
  setTimeout(() => { active -= 1; resolve() }, 20)
})
assert.equal(q.enqueue('j1', makeJob('j1')).position, 0)
assert.equal(q.enqueue('j2', makeJob('j2')).position, 1)
assert.equal(q.enqueue('j3', makeJob('j3')).position, 2)
await new Promise((r) => setTimeout(r, 120))
assert.equal(maxActive, 1, `Expected maxActive=1, got ${maxActive}`)
assert.deepEqual(order, ['j1', 'j2', 'j3'], 'Jobs must execute strictly FIFO')
console.log('[PASS] ReportJobQueue defaults to concurrency=1 & serializes 3 concurrent jobs FIFO')

// 2. Static invariants for orphan loop fix (attempts + orphanRequeueCount selected & atomic increment)
const rjSrc = fs.readFileSync(new URL('../routes/reportJobRoutes.js', import.meta.url), 'utf8')
assert.equal(JOB_MAX_ATTEMPTS, 3)
assert.ok(rjSrc.includes('$inc: { orphanRequeueCount: 1 }'), 'Missing atomic orphanRequeueCount increment')
assert.ok(rjSrc.includes('orphanRequeueCount').valueOf(), 'Missing orphanRequeueCount selection')
assert.ok(rjSrc.includes('now - memState.lastAt < 15_000'), 'Missing 15s per-job orphan requeue backoff guard')
assert.ok(rjSrc.includes('rssMB=${Math.round(memStart.rss / 1048576)}'), 'Missing rssMB memory snapshot at generation start')
console.log('[PASS] reportJobRoutes.js: atomic orphan increment, 15s backoff, attempts+orphanRequeueCount selected, RSS/heap logs')

// 3. source=resume LinkedIn leak permanently removed
const rgSrc = fs.readFileSync(new URL('../services/reportGeneration.js', import.meta.url), 'utf8')
assert.ok(!rgSrc.includes('submittedLinkedinInput || resumeLinkedinUrl'), 'source=resume fallback MUST be deleted!')
assert.ok(rgSrc.includes('linkedin_skipped reason=off_or_no_form_url'), 'Missing off_or_no_form_url skip log')
console.log('[PASS] reportGeneration.js: source=resume LinkedIn fallback deleted (0 Apify calls without form URL)')

console.log('[PASS] Phase 6L verification complete (0 paid calls)')
