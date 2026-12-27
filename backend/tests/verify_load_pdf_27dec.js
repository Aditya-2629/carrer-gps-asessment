// Load-audit tod-phod 27 Dec 2026 (zero paid): PDF limiter deadlock,
// bounded queue, wait timeout, prep-doc worker render.
// Run: node tests/verify_load_pdf_27dec.js   (from backend/)
import assert from 'node:assert/strict'
import {
  ConcurrencyLimiter,
  pdfRenderLimiter,
  renderCareerReportPdfBuffer,
} from '../utils/renderCareerReportPdf.js'
import { renderPrepDocPdfBuffer } from '../utils/renderPrepDocPdf.js'

const tick = () => new Promise((r) => setImmediate(r))

// 1) Deadlock regression: 2 concurrent "preview emails" where the email
//    awaits (dynamic import) before rendering through the SAME limiter.
//    Old route code wrapped the email in the limiter too -> permanent
//    deadlock. Fixed pattern: only the inner render takes a slot.
{
  const inner = () => pdfRenderLimiter.run(async () => 'pdf')
  const previewEmail = async () => { await tick(); return inner() }
  const two = Promise.all([previewEmail(), previewEmail(), previewEmail()])
  const verdict = await Promise.race([
    two.then(() => 'COMPLETED'),
    new Promise((r) => setTimeout(() => r('DEADLOCK'), 5000)),
  ])
  assert.equal(verdict, 'COMPLETED', 'concurrent preview emails must not deadlock')
  console.log('✔ 1. concurrent preview-email pattern completes (no nested-limiter deadlock)')
}

// 2) Concurrency cap really holds under burst.
{
  const lim = new ConcurrencyLimiter(2, { maxWaiting: 50, waitTimeoutMs: 10000 })
  let active = 0
  let peak = 0
  await Promise.all(Array.from({ length: 10 }, () => lim.run(async () => {
    active++; peak = Math.max(peak, active)
    await new Promise((r) => setTimeout(r, 30))
    active--
  })))
  assert.equal(peak, 2)
  console.log('✔ 2. concurrency cap holds (peak = limit)')
}

// 3) Bounded queue: overflow rejects fast instead of piling up in memory.
{
  const lim = new ConcurrencyLimiter(1, { maxWaiting: 2, waitTimeoutMs: 10000 })
  const slow = () => lim.run(() => new Promise((r) => setTimeout(r, 200)))
  const jobs = [slow(), slow(), slow()] // 1 running + 2 waiting = full
  await assert.rejects(slow(), /queue full/)
  assert.equal(lim.stats().metrics.rejectedFull, 1)
  await Promise.all(jobs)
  console.log('✔ 3. bounded queue rejects overflow fast')
}

// 4) Queue-wait timeout: a waiter never hangs forever.
{
  const lim = new ConcurrencyLimiter(1, { maxWaiting: 5, waitTimeoutMs: 100 })
  const blocker = lim.run(() => new Promise((r) => setTimeout(r, 400)))
  await assert.rejects(lim.run(async () => 'never'), /queue wait timed out/)
  assert.equal(lim.stats().metrics.waitTimeouts, 1)
  await blocker
  // Slot is usable again after the timeout (no leaked waiter).
  assert.equal(await lim.run(async () => 'ok'), 'ok')
  console.log('✔ 4. queue-wait timeout fires and slot recovers')
}

// 5) Real report PDF still renders in the worker (heap cap on).
{
  const buf = await renderCareerReportPdfBuffer({ candidateName: 'Load Test', targetRole: 'Data Analyst' })
  assert.ok(Buffer.isBuffer(buf) && buf.length > 10000, 'report PDF buffer')
  assert.equal(buf.subarray(0, 4).toString(), '%PDF')
  console.log(`✔ 5. report PDF renders via worker (${Math.round(buf.length / 1024)} KB)`)
}

// 6) Prep-doc PDF renders via worker now (was main-thread, no timeout).
{
  const buf = await renderPrepDocPdfBuffer({ candidateName: 'Load Test', targetRole: 'Data Analyst' })
  assert.ok(Buffer.isBuffer(buf) && buf.length > 1000, 'prep PDF buffer')
  assert.equal(buf.subarray(0, 4).toString(), '%PDF')
  console.log(`✔ 6. prep-doc PDF renders via worker (${Math.round(buf.length / 1024)} KB)`)
}

// 7) Burst of real renders: all complete, limiter drains to zero.
{
  const bufs = await Promise.all(
    Array.from({ length: 4 }, () => renderCareerReportPdfBuffer({ candidateName: 'Burst', targetRole: 'Analyst' })),
  )
  assert.equal(bufs.length, 4)
  const s = pdfRenderLimiter.stats()
  assert.equal(s.running, 0)
  assert.equal(s.waiting, 0)
  console.log(`✔ 7. 4-render burst completes, limiter drained (limit=${s.limit})`)
}

console.log('\nALL LOAD-PDF CHECKS PASSED')
