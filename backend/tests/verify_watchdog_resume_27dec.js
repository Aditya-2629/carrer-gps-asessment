/**
 * Watchdog restart -> report resume tod-phod (27 Dec 2026 night).
 * Zero paid calls: saare "LLM lane" mock counter hain.
 * Run: node tests/verify_watchdog_resume_27dec.js
 *
 * Proof jo Aditya ne manga: restart ke baad wahi report resume ho,
 * finished paid lane dobara na chale (paisa dobara nahi), dusra user
 * atke nahi, queue slow chal sakti hai par lost nahi.
 */
import assert from 'node:assert'
import { ReportJobQueue } from '../utils/reportJobQueue.js'
import {
  claimFilter, claimUpdate, filterCheckpoints, makeCheckpointRunner,
  stuckJobDecision, isLeaseLive, JOB_MAX_ATTEMPTS,
} from '../utils/reportJobResume.js'

let pass = 0
const ok = (name, cond) => { assert(cond, name); pass++; console.log('PASS', name) }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const quiet = { log: () => {}, warn: () => {} }

// ── Fake Mongo job doc + atomic claim simulation ─────────────────────
// Claim filter ka matlab yahan haath se lagu: lease live + dusra worker
// = claim fail. Asli code wahi filter findOneAndUpdate mein deta hai.
function fakeClaim(job, workerId, now = new Date()) {
  const f = claimFilter(job._id, workerId, now)
  assert(f.$or.length === 4, 'claim filter shape')
  if (!['queued', 'running'].includes(job.status)) return null
  if (isLeaseLive(job, now.getTime()) && job.workerId !== workerId) return null
  const u = claimUpdate(workerId, now)
  Object.assign(job, u.$set)
  job.attempts = (job.attempts || 0) + u.$inc.attempts
  return job
}

// 1) Restart mid-job: 2 lane checkpoint, kill, resume — paid lane dobara 0
{
  const paidCalls = { linkedin_scrape: 0, synthesis: 0, full_rewrite: 0, dynamic_diagnosis: 0 }
  const lane = (stage) => async () => { paidCalls[stage]++; return { stage, text: `${stage}-result` } }
  // Durable store = Mongo checkpoints ki nakal (process marne par bachta hai)
  const durable = {}
  const onCheckpoint = async (stage, data) => { durable[stage] = { at: new Date().toISOString(), profileHash: 'h1', data } }

  // Process 1: 2 lane khatm, teesri ke beech watchdog SIGKILL (simulate)
  const run1 = makeCheckpointRunner({ checkpoints: {}, onCheckpoint, log: quiet })
  await run1('linkedin_scrape', lane('linkedin_scrape'))
  await run1('synthesis', lane('synthesis'))
  // <- yahan freeze + SIGKILL. In-memory sab gaya, durable bacha.

  // Process 2 (restart): checkpoints Mongo se wapas, wahi report resume
  const run2 = makeCheckpointRunner({
    checkpoints: filterCheckpoints(durable, 'h1'), onCheckpoint, log: quiet,
  })
  const a = await run2('linkedin_scrape', lane('linkedin_scrape'))
  const b = await run2('synthesis', lane('synthesis'))
  const c = await run2('full_rewrite', lane('full_rewrite'))
  const d = await run2('dynamic_diagnosis', lane('dynamic_diagnosis'))
  ok('restart ke baad finished lane reuse, result wahi', a.text === 'linkedin_scrape-result' && b.text === 'synthesis-result')
  ok('finished paid lane dobara 0 call (paisa dobara nahi)', paidCalls.linkedin_scrape === 1 && paidCalls.synthesis === 1)
  ok('bache hue lane resume mein chale', c.text === 'full_rewrite-result' && d.text === 'dynamic_diagnosis-result'
    && paidCalls.full_rewrite === 1 && paidCalls.dynamic_diagnosis === 1)
}

// 2) Degraded result checkpoint nahi — resume par lane dobara try hogi
{
  const durable = {}
  let calls = 0
  const run = makeCheckpointRunner({
    checkpoints: {}, log: quiet,
    onCheckpoint: async (s, data) => { durable[s] = { data } },
  })
  const degraded = await run('full_rewrite', async () => { calls++; return { degraded: true } }, (r) => !r?.degraded)
  ok('degraded result checkpoint save nahi hua', degraded.degraded === true && !durable.full_rewrite)
  const run2 = makeCheckpointRunner({ checkpoints: filterCheckpoints(durable, 'h1'), log: quiet, onCheckpoint: async () => {} })
  await run2('full_rewrite', async () => { calls++; return { degraded: false } }, (r) => !r?.degraded)
  ok('resume par degraded lane dobara chali (transient failure chipka nahi)', calls === 2)
}

// 3) Profile hash mismatch checkpoint drop (answers badle to purana result nahi)
{
  const cps = { synthesis: { profileHash: 'purana', data: { x: 1 } }, action_plan: { data: { y: 2 } } }
  const filtered = filterCheckpoints(cps, 'naya')
  ok('hash mismatch checkpoint drop, legacy (bina hash) reuse', !filtered.synthesis && Boolean(filtered.action_plan))
}

// 4) Lease claim: do worker, ek jeeta; lease expire par dusra resume kar sakta
{
  const job = { _id: 'j1', status: 'queued', attempts: 0, leaseExpiresAt: null, workerId: null }
  ok('pehla worker claim jeeta', Boolean(fakeClaim(job, 'worker-A')))
  ok('dusra worker live lease par claim haara (double paid run 0)', fakeClaim(job, 'worker-B') === null)
  ok('wahi worker heartbeat/claim renew kar sakta hai', Boolean(fakeClaim(job, 'worker-A')))
  // Watchdog kill: worker-A mar gaya, lease expire
  job.leaseExpiresAt = new Date(Date.now() - 1000)
  const resumed = fakeClaim(job, 'worker-B')
  ok('lease expire ke baad naya worker resume claim jeeta', Boolean(resumed) && job.workerId === 'worker-B')
  ok('attempts gin raha hai (infinite resume loop guard)', job.attempts === 3)
  const doneJob = { _id: 'j2', status: 'done', attempts: 1 }
  ok('done job claim nahi hota (completed report dobara bill 0)', fakeClaim(doneJob, 'worker-B') === null)
}

// 5) Stuck faisla: resumable job failed NAHI hoga
{
  const base = { status: 'running', createdAt: new Date(), attempts: 1, hasProfile: true, leaseExpiresAt: null }
  ok('profile wala orphan = resume (health fail nahi karega)', stuckJobDecision(base) === 'resume')
  ok('profile nahi = fail (resume possible nahi)', stuckJobDecision({ ...base, hasProfile: false }) === 'fail')
  ok('attempts khatm = fail', stuckJobDecision({ ...base, attempts: JOB_MAX_ATTEMPTS }) === 'fail')
  ok('live lease = wait (chal raha hai)', stuckJobDecision({ ...base, leaseExpiresAt: new Date(Date.now() + 60_000) }) === 'wait')
  ok('24h se purana = fail', stuckJobDecision({ ...base, createdAt: new Date(Date.now() - 25 * 3600e3) }) === 'fail')
}

// 6) Concurrent users: ek freeze/resume dusron ko permanent nahi rokta
{
  const q = new ReportJobQueue({ concurrency: 2, maxWaiting: 10 })
  const done = []
  // User 1 ka job "freeze" — kabhi resolve nahi hota (watchdog kill se pehle)
  q.enqueue('user1-frozen', () => new Promise(() => {}))
  q.enqueue('user2', async () => { await sleep(20); done.push('user2') })
  const third = q.enqueue('user3', async () => { await sleep(20); done.push('user3') })
  ok('teesra user queue position ke saath wait mein hai', third.position === 1)
  await sleep(80)
  ok('dusra user khatm, teesra bhi chal pada (freeze ne sab nahi roka)',
    done.includes('user2') && done.includes('user3'))
  // Restart simulation: nayi queue (process naya), DB se queued job wapas
  const q2 = new ReportJobQueue({ concurrency: 2, maxWaiting: 10 })
  const resumedDone = []
  q2.enqueue('user1-frozen', async () => { resumedDone.push('user1') }) // checkpoint resume
  q2.enqueue('user4', async () => { resumedDone.push('user4') })
  await sleep(50)
  ok('restart ke baad frozen user + naya user dono khatm', resumedDone.length === 2)
}

// 7) Graceful stop: pump band, waiting job lost nahi (DB queued rahega)
{
  const q = new ReportJobQueue({ concurrency: 1, maxWaiting: 5 })
  let release
  q.enqueue('running1', () => new Promise((r) => { release = r }))
  q.enqueue('waiting1', async () => {})
  await sleep(10) // pump microtask: running1 asal mein shuru ho
  q.stop()
  release()
  await sleep(30)
  ok('stop ke baad waiting job pump nahi hua (next boot sweep lega)', q.positionOf('waiting1') === 1)
  const rejected = q.enqueue('naya', async () => {})
  ok('shutdown mein naya job saaf reject + retry-after', rejected.accepted === false && rejected.retryAfterSeconds >= 30)
}

console.log(`\n${pass}/${pass} PASS — watchdog resume tod-phod, zero paid calls`)
