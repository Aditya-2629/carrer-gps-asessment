/** Round15 critic attack on 94% — whole code/security/load/e2e/failure, LOCAL ONLY zero paid, NO push. */
import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
process.env.PREFETCH_FASTCATCH_MAX_PER_HOUR = '3'
const { tryReservePrefetchFill, _prefetchFillHitsForTest, _resetPrefetchFillsForTest } =
  await import('../agents/resume/market/marketJdRetriever.js')
import { acquirePaidLane, _resetPaidLanesForTest, _paidLaneSizeForTest } from '../utils/paidLaneGuard.js'
import { redactReportAsync, __redactQueueForTest } from '../utils/redactReportAsync.js'
import { safeHref } from '../../src/lib/safeHref.js'
let pass = 0, fail = 0
const t = async (n, f) => { try { await f(); pass++; console.log('PASS', n) } catch (e) { fail++; console.log('FAIL', n, e.message) } }
const root = path.resolve(import.meta.dirname, '../..')
const src = (p) => fs.readFileSync(path.join(root, p), 'utf8')

await t('Prefetch unauth hourly cap functional: cap 3 ke baad reserve band, window baad khula', () => {
  _resetPrefetchFillsForTest()
  const now = Date.now()
  assert.equal(tryReservePrefetchFill(now), true)
  assert.equal(tryReservePrefetchFill(now), true)
  assert.equal(tryReservePrefetchFill(now), true)
  assert.equal(tryReservePrefetchFill(now), false, 'hourly cap ke baad bhi scrape reserve')
  assert.equal(_prefetchFillHitsForTest(), 3)
  assert.equal(tryReservePrefetchFill(now + 3600_001), true, 'window ke baad bhi band')
  const s = src('backend/agents/resume/market/marketJdRetriever.js')
  assert.ok(s.includes("source === 'prefetch' && !inFlightFastCatch.has(bucketKey) && !tryReservePrefetchFill()"), 'sprint cap wiring gayab')
  assert.ok(s.includes('prefetch_hourly_cap'), 'ADMIN_FLAG gayab')
  _resetPrefetchFillsForTest()
})

await t('paidLane quadratic band + hard map bound functional', () => {
  _resetPaidLanesForTest()
  // parse-global jaisi badi lane: 20000 acquire/release, hits store nahi hona chahiye
  for (let i = 0; i < 20000; i++) {
    const g = acquirePaidLane('parse-global', 'all', { maxPerHour: 100000, maxConcurrent: 4 })
    assert.equal(g.allowed, true); g.release()
  }
  // concurrent cap ab bhi asal hai
  const held = [0, 1, 2, 3].map(() => acquirePaidLane('parse-global', 'all', { maxPerHour: 100000, maxConcurrent: 4 }))
  assert.equal(acquirePaidLane('parse-global', 'all', { maxPerHour: 100000, maxConcurrent: 4 }).allowed, false)
  held.forEach((g) => g.release())
  // chhoti lane hourly cap ab bhi
  for (let i = 0; i < 3; i++) acquirePaidLane('chat', 'u1', { maxPerHour: 3, maxConcurrent: 9 }).release()
  assert.equal(acquirePaidLane('chat', 'u1', { maxPerHour: 3, maxConcurrent: 9 }).allowed, false, 'hourly cap toota')
  // rotating keys map bound
  for (let i = 0; i < 11000; i++) acquirePaidLane('parse-ip', `10.${i}`, { maxPerHour: 60, maxConcurrent: 2 }).release()
  assert.ok(_paidLaneSizeForTest() <= 10000, `map ${_paidLaneSizeForTest()} > 10000`)
  _resetPaidLanesForTest()
})

await t('Redact queue bounded + fail-closed functional: 30 distinct report, hang/leak 0%', async () => {
  assert.equal(__redactQueueForTest().maxWaiting, 40)
  const reports = Array.from({ length: 30 }, (_, i) => ({
    career_health_score: { overall: 50 + i }, target_role: 'Data Analyst',
    resume_agent: { dashboard: { score: 50 }, bulletAudit: [{ originalText: `b${i}`, recommendation: 'SECRET_REWRITE' }] },
  }))
  const out = await Promise.all(reports.map((r) => redactReportAsync(r, { teaserModeEnabled: true, reportUnlocked: false })))
  assert.equal(out.length, 30)
  for (const o of out) assert.ok(o && typeof o === 'object', 'null report')
  assert.equal(__redactQueueForTest().waiting, 0)
  const s = src('backend/utils/redactReportAsync.js')
  assert.ok(s.includes('MAX_WAITING_REDACT') && s.includes('minimalLockedReport(report)'), 'fail-closed gayab')
})

await t('Scheduler tick mutex sync + DB-down defer (idle jhooth band)', () => {
  const s = src('backend/jobs/marketJd/marketAutoScheduler.js')
  const i = s.indexOf('export async function checkAndScheduleStaleBuckets()')
  const head = s.slice(i, i + 700)
  assert.ok(head.includes('if (tickRunning) return') && head.includes('tickRunning = true'), 'sync tick guard gayab')
  assert.ok(head.indexOf('tickRunning = true') < head.indexOf('await checkAndScheduleStaleBucketsInner'), 'guard await ke baad hai')
  assert.ok(s.includes('Database unavailable — deferring'), 'DB-down defer gayab')
  assert.ok(!s.includes("countDocuments({ lastHeartbeatAt: { $gte: fiveMinutesAgo } }).catch(() => 0)"), 'DB error = idle ab bhi')
})

await t('Leads filter $and (q/role/stage overwrite band) + cursor stream + caps', () => {
  const s = src('backend/controllers/adminLeadController.js')
  const i = s.indexOf('export async function listLeads')
  const body = s.slice(i, i + 6000)
  assert.ok(body.includes('andClauses.push'), '$and clauses gayab')
  assert.ok(!body.includes('query.$or ='), 'purana $or overwrite ab bhi')
  assert.ok(body.includes(".slice(0, 100)"), 'q/role cap gayab')
  assert.ok(body.includes('.lean().cursor()'), 'tier path cursor nahi')
  assert.ok(!body.includes('allMatchingUsers'), 'poori collection array ab bhi')
  assert.ok(src('backend/controllers/adminController.js').includes("query.q.trim().slice(0, 100)"))
})

await t('GET lanes limiter: market-context + teaser-config unlimited nahi', () => {
  assert.ok(src('backend/routes/resumeAgentRoutes.js').includes("router.get('/market-context', marketContextLimiter"))
  assert.ok(src('backend/routes/assessmentRoutes.js').includes("router.get('/teaser-config', teaserConfigLimiter"))
})

await t('safeHref bache hue spots band functional', () => {
  assert.equal(safeHref('javascript:alert(1)'), '#')
  assert.equal(safeHref('data:text/html,x'), '#')
  assert.equal(safeHref('https://superprofile.bio/bookings/crafture'), 'https://superprofile.bio/bookings/crafture')
  for (const f of ['src/components/UnlockModal.jsx', 'src/components/TeaserLockBlock.jsx',
    'src/components/report/ResumeBulletAudit.jsx', 'src/components/report/ResumeKeywordAlignment.jsx']) {
    const s = src(f)
    assert.ok(s.includes('safeHref'), `${f} safeHref gayab`)
    assert.ok(!s.includes('window.open(bookingUrl'), `${f} raw window.open ab bhi`)
    assert.ok(!s.includes('href={bookingUrl}'), `${f} raw href ab bhi`)
  }
})

await t('pageFit semaphore queue cap (estimate fallback, hang nahi)', () => {
  const s = src('backend/services/pageFit.js')
  assert.ok(s.includes('this.queue.length >= 20'), 'queue cap gayab')
})

await t('Failure injection garbage: prefetch/paidLane/safeHref throw 0%', () => {
  _resetPrefetchFillsForTest(); _resetPaidLanesForTest()
  for (const junk of [null, undefined, '', 42, {}, [], 'x'.repeat(5000)]) {
    assert.equal(typeof safeHref(junk), 'string')
    const g = acquirePaidLane('junk', junk, { maxPerHour: 2, maxConcurrent: 1 })
    assert.equal(typeof g.allowed, 'boolean'); g.release()
  }
  assert.equal(typeof tryReservePrefetchFill(), 'boolean')
  _resetPrefetchFillsForTest(); _resetPaidLanesForTest()
})

console.log(`\nRound15: ${pass}/${pass + fail} = ${Math.round(pass / (pass + fail) * 100)}% (referent: round15 checks)`)
process.exit(fail ? 1 : 0)
