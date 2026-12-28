/** Round14 critic attack on 93% — whole code/security/load/e2e/failure, LOCAL ONLY zero paid, NO push. */
import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import { ConcurrencyLimiter } from '../utils/renderCareerReportPdf.js'
import { CostTracker } from '../utils/costTracker.js'
import { reserveOtpSend, _resetOtpRateLimitForTest, _otpRateLimitSizesForTest } from '../utils/otpRateLimit.js'
let pass = 0, fail = 0
const t = async (n, f) => { try { await f(); pass++; console.log('PASS', n) } catch (e) { fail++; console.log('FAIL', n, e.message) } }
const root = path.resolve(import.meta.dirname, '../..')
const src = (p) => fs.readFileSync(path.join(root, p), 'utf8')

await t('Feedback prompt-poison band: vote uniqueness (example,user) atomic, findingId/flip se inflate nahi', () => {
  const s = src('backend/routes/feedbackRoutes.js')
  assert.ok(s.includes("[voterField]: { $ne: userId }"), 'atomic voter filter gayab')
  assert.ok(s.includes("$addToSet: { [voterField]: userId }"))
  assert.ok(s.includes('score: rating === \'up\' ? 1 : -1'), 'score stale rahega')
  assert.ok(!s.includes('voteCounts'), 'purana findingId-keyed voteCounts ab bhi hai')
  const m = src('backend/models/PromptExample.js')
  assert.ok(m.includes('upVoters') && m.includes('downVoters'))
  assert.ok(src('backend/controllers/adminTelemetryController.js').includes("select('-upVoters -downVoters')"), 'voter ids admin payload mein leak')
  assert.ok(src('backend/services/promptExampleService.js').includes('upVotes: { $gte: 2 }'), 'gate kamzor hua')
})

await t('CORS allowedHeaders: x-user-token + x-session-id (chat-stream preflight)', () => {
  const s = src('backend/server.js')
  const line = s.split('\n').find((l) => l.includes('allowedHeaders:'))
  assert.ok(line.includes("'x-user-token'"), line)
  assert.ok(line.includes("'x-session-id'"), line)
  assert.ok(src('src/components/report/ReportChatbot.jsx').includes("reqHeaders['x-user-token']"), 'frontend header hi nahi bhejta — test bekaar')
})

await t('PDF limiter slot race functional: limit 1 par kabhi 2 concurrent nahi, waiter+naya caller', async () => {
  const lim = new ConcurrencyLimiter(1, { maxWaiting: 20, waitTimeoutMs: 5000 })
  let running = 0, maxSeen = 0
  const job = (ms) => async () => {
    running++; maxSeen = Math.max(maxSeen, running)
    await new Promise((r) => setTimeout(r, ms))
    running--
  }
  const p1 = lim.run(job(30))
  const p2 = lim.run(job(30)) // waiter
  // p1 khatm hote hi naya caller ghusne ki koshish (race window)
  const p3 = p1.then(() => lim.run(job(10)))
  const p4 = lim.run(job(10))
  await Promise.all([p1, p2, p3, p4])
  assert.equal(maxSeen, 1, `max concurrent ${maxSeen} — slot race ab bhi hai`)
  assert.equal(lim.running, 0)
  assert.equal(lim.queue.length, 0)
})

await t('costTracker setActiveRunId bounded functional: 500 unauth scrape runId par maps <=200', () => {
  const ct = new CostTracker({}, 200)
  for (let i = 0; i < 500; i++) ct.setActiveRunId(`li_scrape_${i}`, null, `session-${i}`)
  assert.ok(ct.runSessionMap.size <= 200, `runSessionMap ${ct.runSessionMap.size}`)
  assert.ok(ct.runs.size <= 200, `runs ${ct.runs.size}`)
})

await t('OTP sendsByIp global prune functional: expired rotating IPs sweep hote hain', () => {
  _resetOtpRateLimitForTest()
  const t0 = Date.now()
  for (let i = 0; i < 5001; i++) {
    reserveOtpSend({ email: `u${i}@x.com`, ip: `10.0.${Math.floor(i / 250)}.${i % 250}`, now: t0 })
  }
  const before = _otpRateLimitSizesForTest().ips
  // 16 min baad ek aur reserve — sweep expired IPs ko saaf karega
  reserveOtpSend({ email: 'fresh@x.com', ip: '192.168.1.1', now: t0 + 16 * 60_000 })
  const after = _otpRateLimitSizesForTest().ips
  assert.ok(before > 5000, `setup hi nahi bana: ${before}`)
  assert.ok(after < 100, `sweep nahi hua: ${before} -> ${after}`)
  _resetOtpRateLimitForTest()
})

await t('Python DOCX fallback: timeout kill + stderr drain + cleanup + module-relative path', () => {
  const s = src('backend/services/docxResumeService.js')
  const i = s.indexOf('generateDocxViaPython')
  const body = s.slice(i, i + 2600)
  assert.ok(body.includes("py.kill('SIGKILL')"))
  assert.ok(body.includes('py.stderr?.resume()'))
  assert.ok(body.includes('await cleanup()'))
  assert.ok(!body.includes('process.cwd()'), 'cwd-dependent path ab bhi hai')
})

await t('Unauth parse-deterministic global+IP concurrency cap wiring + release', () => {
  const s = src('backend/controllers/resumeAgentController.js')
  assert.ok(s.includes("acquirePaidLane('parse-global', 'all'"))
  assert.ok(s.includes("acquirePaidLane('parse-ip'"))
  assert.ok(s.includes('parseGlobal.release()') && s.includes('parseIp.release()'))
  assert.ok(s.indexOf("acquirePaidLane('parse-global'") < s.indexOf('prepareCanonicalContext'), 'guard parse ke baad hai')
})

await t('Filename length cap + lead stats cursor (unbounded find band)', () => {
  for (const f of ['backend/services/docxResumeService.js', 'backend/controllers/assessmentController.js',
    'backend/controllers/adminLeadController.js', 'backend/utils/adminEmails.js']) {
    assert.ok(src(f).includes(".slice(0, 60)"), `${f} mein filename cap gayab`)
  }
  const s = src('backend/controllers/adminLeadController.js')
  const i = s.indexOf('getLeadStats')
  assert.ok(s.slice(i, i + 900).includes('.cursor()'), 'lead stats cursor nahi')
  assert.ok(!s.slice(i, i + 900).includes('computed.'), 'computed array ab bhi hai')
})

await t('Failure injection: limiter/costTracker garbage par throw 0%', async () => {
  const lim = new ConcurrencyLimiter(1, { maxWaiting: 2, waitTimeoutMs: 5000 })
  await assert.rejects(() => lim.run(async () => { throw new Error('boom') }))
  assert.equal(lim.running, 0, 'throw par slot leak')
  const ct = new CostTracker({}, 5)
  for (const junk of [null, undefined, '', 42, {}, []]) {
    try { ct.setActiveRunId(junk, junk, junk) } catch (e) { assert.fail(`throw on ${String(junk)}: ${e.message}`) }
  }
  // queue full honest reject, hang nahi
  const slow = lim.run(() => new Promise((r) => setTimeout(r, 200)))
  const w1 = lim.run(async () => {})
  const w2 = lim.run(async () => {})
  await assert.rejects(() => lim.run(async () => {}), /queue full/)
  await Promise.all([slow, w1, w2])
})

console.log(`\nRound14: ${pass}/${pass + fail} = ${Math.round(pass / (pass + fail) * 100)}% (referent: round14 checks)`)
process.exit(fail ? 1 : 0)
