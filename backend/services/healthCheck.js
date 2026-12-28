/**
 * Health check + auto-recovery (25 Dec 2026, Aditya: "it checks itself,
 * then gets back up on its own if it is down").
 *
 * /health does not just say "alive" — the real state of every part:
 *   database : mongoose readyState (+ ping, with timeout)
 *   queue    : how many running/waiting, whether the oldest running job is stuck
 *   llm      : whether the OpenRouter key is configured + the status of the last
 *              real call. Checking NEVER makes a paid call.
 * Every part has status 'ok' or 'dikkat', with plain detail.
 * No secret/masked key goes in the response — only counts.
 *
 * When a problem comes, record it in error tracking (only on transition, no DB
 * write on every probe); when fixed, the same group resolves itself.
 *
 * Auto-recovery that is actually possible:
 *   - If the DB connection breaks, reconnect with backoff (below,
 *     createDbReconnectManager) + flush buffered error events.
 *   - Stuck orphan job: profile stored hai to orphan sweep use checkpoint
 *     se resume karega — health use failed NAHI karega (warna candidate
 *     retry = naya paid run). Sirf resume-impossible job (profile nahi /
 *     attempts khatm / bahut purana) failed hota hai (recoverStuckJobs).
 *   - Restarting on a process crash is the hosting job (Render/systemd/
 *     scripts/supervise.js) — server.js exits cleanly with exit(1) on crash
 *     so the host can restart it. Setup note in FIX-ROUND.md.
 */
import mongoose from 'mongoose'
import { recordError, resolveErrorByStepCode, flushPendingErrors } from './errorTracking.js'
import { reportJobQueue } from '../utils/reportJobQueue.js'
import { getLastLlmCallStatus } from '../ai/gateway/llmGateway.js'
import { keyPools } from '../ai/gateway/roundRobinKeyManager.js'
import ReportJob from '../models/ReportJob.js'
import { stuckJobDecision } from '../utils/reportJobResume.js'

export const STUCK_JOB_MS = (() => {
  const v = Number.parseInt(process.env.REPORT_JOB_STUCK_MS || '', 10)
  return Number.isFinite(v) && v >= 60_000 ? v : 15 * 60 * 1000
})()

const READY_STATE_LABEL = {
  0: 'disconnected', 1: 'connected', 2: 'connecting', 3: 'disconnecting',
}

/**
 * Pure report builder — all inputs injectable; tests run this one.
 * llmKeys: a getStats()-like list (maskedKey does not go further than here,
 * only counts come out).
 */
export function buildHealthReport({
  dbReadyState = 0,
  dbPingOk = null, // true/false/null (ping did not happen)
  queueStats = {},
  stuckJobCount = 0,
  llmKeys = [],
  lastLlmCall = null,
  now = new Date(),
  uptimeSeconds = Math.round(process.uptime()),
  stuckMs = STUCK_JOB_MS,
} = {}) {
  // Round55: garbage now crash, ['1'] state 'connected' fake,
  // queue ['5']/true/'0x4' admin tak, llmKeys [null] crash,
  // uptime '0x10' passthrough — sirf asal type/number chalega.
  const safeNow = now instanceof Date && Number.isFinite(now.getTime()) ? now : new Date()
  const numOr = (v, d) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : d)
  dbReadyState = [0, 1, 2, 3].includes(dbReadyState) ? dbReadyState : 0
  queueStats = queueStats && typeof queueStats === 'object' && !Array.isArray(queueStats) ? queueStats : {}
  stuckJobCount = numOr(stuckJobCount, 0)
  uptimeSeconds = numOr(uptimeSeconds, 0)
  stuckMs = numOr(stuckMs, STUCK_JOB_MS) || STUCK_JOB_MS
  now = safeNow
  const dbOk = dbReadyState === 1 && dbPingOk !== false
  const database = {
    status: dbOk ? 'ok' : 'dikkat',
    state: READY_STATE_LABEL[dbReadyState] || 'unknown',
    detail: dbOk
      ? 'Database is connected'
      : dbReadyState === 1
        ? 'Database looks connected but the ping failed'
        : 'Database is not connected — reconnect is being tried automatically',
  }

  const running = numOr(queueStats.running, 0)
  const waiting = numOr(queueStats.waiting, 0)
  const queueDikkat = stuckJobCount > 0
  const queue = {
    status: queueDikkat ? 'dikkat' : 'ok',
    running,
    waiting,
    concurrency: numOr(queueStats.concurrency, null),
    oldestRunningAgeSeconds: Math.round(numOr(queueStats.oldestRunningAgeMs, 0) / 1000),
    stuckJobs: stuckJobCount,
    detail: queueDikkat
      ? `${stuckJobCount} report job(s) stuck for more than ${Math.round(stuckMs / 60000)} minutes`
      : running + waiting > 0
        ? `${running} reports are being made, ${waiting} are in the queue`
        : 'The queue is empty, no report is being made',
  }

  const keysTotal = Array.isArray(llmKeys) ? llmKeys.length : 0
  const keysActive = (Array.isArray(llmKeys) ? llmKeys : [])
    .filter((k) => k && typeof k === 'object' && k.status === 'active').length
  const lastCallAtMs = lastLlmCall && typeof lastLlmCall === 'object'
    && (typeof lastLlmCall.at === 'string' || typeof lastLlmCall.at === 'number')
    ? new Date(lastLlmCall.at).getTime() : NaN
  const lastCallAgeMs = Number.isFinite(lastCallAtMs)
    ? now.getTime() - lastCallAtMs
    : null
  // The last call failed and it is also recent (15 min) = a problem.
  // If no call happened after an old failure, we cannot say for sure.
  const llmFailing = Boolean(
    lastLlmCall && lastLlmCall.ok === false
    && lastCallAgeMs !== null && lastCallAgeMs < 15 * 60 * 1000,
  )
  const llm = {
    status: keysTotal === 0 || llmFailing ? 'dikkat' : 'ok',
    configured: keysTotal > 0,
    keysActive,
    keysTotal,
    lastCall: lastLlmCall && typeof lastLlmCall === 'object' && !Array.isArray(lastLlmCall)
      ? {
        ok: lastLlmCall.ok === true,
        at: typeof lastLlmCall.at === 'string' ? lastLlmCall.at : null,
        ...(lastLlmCall.ok === true ? {} : { code: typeof lastLlmCall.code === 'string' && lastLlmCall.code ? lastLlmCall.code : 'LLM_CALL_FAILED' }),
      }
      : null,
    detail: keysTotal === 0
      ? 'The OpenRouter key is not configured — reports will not be made'
      : llmFailing
        ? 'The last AI model call had failed'
        : lastLlmCall?.ok === true
          ? 'The AI model is configured, the last call went fine'
          : 'The AI model is configured (no call has happened yet in this process)',
  }

  const checks = { database, queue, llm }
  const dikkatWale = Object.entries(checks)
    .filter(([, c]) => c.status !== 'ok')
    .map(([name]) => name)
  return {
    // Old contract: status 'UP' when all is fine. On a problem, a clear
    // 'DIKKAT' + which part it is in.
    status: dikkatWale.length ? 'DIKKAT' : 'UP',
    ok: dikkatWale.length === 0,
    dikkat: dikkatWale,
    checkedAt: now.toISOString(),
    uptimeSeconds,
    checks,
  }
}

/** Report with real inputs (the endpoint + self-check loop use this). */
export async function collectHealthReport({ pingTimeoutMs = 5000 } = {}) {
  const readyState = mongoose.connection.readyState
  let dbPingOk = null
  if (readyState === 1 && mongoose.connection.db) {
    // Generation load (0.1 CPU) par ek slow ping false HEALTH_DB_DOWN
    // deta tha jabki DB connected tha aur job save ho raha tha.
    // Ek retry: dono fail tabhi dikkat.
    const pingOnce = (ms) => Promise.race([
      mongoose.connection.db.admin().ping().then(() => true).catch(() => false),
      new Promise((r) => setTimeout(() => r(false), ms)),
    ])
    dbPingOk = await pingOnce(pingTimeoutMs)
    // Retry chhota (28 Dec Team D): 5s+5s = /health worst-case 10s rukta
    // tha, admin proxy timeout/502 ke paas. 5s+2s mein wahi false-alarm
    // protection, health jawab tez. Dono fail tabhi HEALTH_DB_DOWN.
    if (!dbPingOk) {
      dbPingOk = await pingOnce(2000)
      console.warn(`[Health] DB ping pehle fail, retry ${dbPingOk ? 'ok — false alarm tha, DB down nahi' : 'bhi fail — HEALTH_DB_DOWN sach ho sakta hai'} (readyState=${readyState})`)
    }
  }
  let llmKeys = []
  try { llmKeys = keyPools.openrouter.getStats() } catch { llmKeys = [] }
  return buildHealthReport({
    dbReadyState: readyState,
    dbPingOk,
    queueStats: reportJobQueue.stats(),
    stuckJobCount: reportJobQueue.stuckRunningIds(STUCK_JOB_MS).length,
    llmKeys,
    lastLlmCall: getLastLlmCallStatus(),
  })
}

// ── Problem transition recording ────────────────────────────────────────────
// recordError on every health probe = DB write hammering. Only when the state
// changes: record on ok->dikkat, resolve on dikkat->ok.
const HEALTH_ERRORS = {
  database: { step: 'database', code: 'HEALTH_DB_DOWN' },
  queue: { step: 'other', code: 'HEALTH_QUEUE_STUCK' },
  llm: null, // the code depends on the reason: not configured vs last call failed
}

export function createHealthTransitionRecorder({
  recordErrorFn = recordError,
  resolveFn = resolveErrorByStepCode,
} = {}) {
  const prev = { database: 'ok', queue: 'ok', llm: 'ok' }
  const prevLlmCode = { current: null }

  async function observe(report) {
    const actions = []
    for (const name of ['database', 'queue', 'llm']) {
      const status = report?.checks?.[name]?.status === 'ok' ? 'ok' : 'dikkat'
      const llmCode = name === 'llm'
        ? (report.checks.llm.configured ? 'HEALTH_LLM_FAILING' : 'HEALTH_LLM_NOT_CONFIGURED')
        : null
      const target = name === 'llm'
        ? { step: 'llm', code: llmCode }
        : HEALTH_ERRORS[name]

      if (status === 'dikkat' && prev[name] !== 'dikkat') {
        void recordErrorFn({
          step: target.step, code: target.code,
          message: report.checks[name].detail,
          meta: { via: 'health_check' },
        })
        actions.push(`record:${target.code}`)
        if (name === 'llm') prevLlmCode.current = llmCode
      } else if (status === 'dikkat' && name === 'llm' && prevLlmCode.current !== llmCode) {
        // The reason changed (key missing -> call failed, or the reverse): resolve
        // the old group, record a new one.
        void resolveFn('llm', prevLlmCode.current)
        void recordErrorFn({
          step: 'llm', code: llmCode,
          message: report.checks.llm.detail, meta: { via: 'health_check' },
        })
        actions.push(`record:${llmCode}`)
        prevLlmCode.current = llmCode
      } else if (status === 'ok' && prev[name] === 'dikkat') {
        const code = name === 'llm' ? prevLlmCode.current : target.code
        if (code) void resolveFn(target.step, code)
        actions.push(`resolve:${code}`)
        if (name === 'llm') prevLlmCode.current = null
      }
      prev[name] = status
    }
    return actions
  }

  return { observe, _prev: prev }
}

export const healthTransitionRecorder = createHealthTransitionRecorder()

// ── DB reconnect (auto-recovery) ────────────────────────────────────────────
/**
 * If the connection breaks, tries to reconnect with backoff
 * (2s, 4s, 8s… cap 60s). On an Atlas replica-set the driver also
 * reconnects itself; this is for the case where the connection closes
 * completely (readyState 0) and the driver does not recover itself.
 * On reconnecting, flush buffered error events + resolve the DB error
 * groups — the Errors page will show "fixed".
 */
export function createDbReconnectManager({
  connect,
  getReadyState = () => mongoose.connection.readyState,
  recordErrorFn = recordError,
  resolveFn = resolveErrorByStepCode,
  flushFn = flushPendingErrors,
  setTimeoutFn = setTimeout,
  clearTimeoutFn = clearTimeout,
  baseDelayMs = 2000,
  maxDelayMs = 60_000,
  log = console,
} = {}) {
  let timer = null
  let attempts = 0
  let stopped = false

  function schedule() {
    if (stopped || timer) return
    const delay = Math.min(maxDelayMs, baseDelayMs * 2 ** attempts)
    attempts += 1
    log.warn?.(`[Health] DB reconnect try ${attempts} — in ${Math.round(delay / 1000)}s`)
    timer = setTimeoutFn(async () => {
      timer = null
      if (stopped) return
      if (getReadyState() === 1) { onConnected(); return }
      try {
        await connect()
        if (getReadyState() === 1) onConnected()
        else schedule()
      } catch (err) {
        log.warn?.('[Health] DB reconnect fail:', err?.message || err)
        schedule()
      }
    }, delay)
    timer?.unref?.()
  }

  function onDisconnected() {
    void recordErrorFn({
      step: 'database', code: 'DB_DISCONNECTED',
      message: 'MongoDB connection disconnected',
    })
    schedule()
  }

  function onConnected() {
    const wasDown = attempts > 0
    attempts = 0
    if (timer) { clearTimeoutFn(timer); timer = null }
    void flushFn()
    if (wasDown) {
      void resolveFn('database', 'DB_DISCONNECTED')
      void resolveFn('database', 'HEALTH_DB_DOWN')
      log.log?.('[Health] Database reconnected — error groups resolved')
    }
  }

  function stop() {
    stopped = true
    if (timer) { clearTimeoutFn(timer); timer = null }
  }

  return { onDisconnected, onConnected, schedule, stop, _attempts: () => attempts }
}

/** Startup connect: a few tries with backoff, then giving up and
 *  exiting is the caller decision (the host will restart the process). */
export async function connectWithRetry(connect, {
  maxAttempts = 5,
  baseDelayMs = 2000,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  log = console,
} = {}) {
  let lastErr
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await connect()
    } catch (err) {
      lastErr = err
      log.warn?.(`[Health] DB connect try ${attempt}/${maxAttempts} fail:`, err?.message || err)
      if (attempt < maxAttempts) await sleep(baseDelayMs * 2 ** (attempt - 1))
    }
  }
  throw lastErr
}

// ── Stuck job recovery ──────────────────────────────────────────────────────
/**
 * Orphan job ka faisla (27 Dec night): pehle ye har 15-min purane orphan ko
 * failed kar deta tha — checkpoint hote hue bhi candidate ko naya paid run
 * karna padta. Ab stuckJobDecision: profile stored + attempts bache = job
 * orphan sweep ke resume ke liye chhodo; sirf resume-impossible (profile
 * nahi / attempts khatm / 24h se purana) failed + activeKey free.
 * Queue mein chal raha ya live lease wala job haath nahi lagta.
 */
export async function recoverStuckJobs({
  jobModel = ReportJob,
  queue = reportJobQueue,
  stuckMs = STUCK_JOB_MS,
  now = new Date(),
  recordErrorFn = recordError,
} = {}) {
  const cutoff = new Date(now.getTime() - stuckMs)
  const candidates = await jobModel.find({
    status: { $in: ['queued', 'running'] },
    updatedAt: { $lt: cutoff },
  }).select('_id userId status updatedAt createdAt attempts leaseExpiresAt').lean()

  const recovered = []
  for (const job of candidates || []) {
    if (queue.positionOf(String(job._id)) !== -1) continue // really running
    let hasProfile = job.hasProfile ?? (job.semanticProfile != null)
    if (job.hasProfile == null && job.semanticProfile == null && typeof jobModel.exists === 'function') {
      // Profile bada hota hai — select mein nahi manga, sirf existence check.
      hasProfile = Boolean(await jobModel.exists({ _id: job._id, semanticProfile: { $ne: null } }).catch(() => null))
    }
    const decision = stuckJobDecision({ ...job, hasProfile }, now.getTime())
    if (decision !== 'fail') continue // resume/wait: sweep heal karega
    // Atomic: status + updatedAt wahi ho tabhi fail — claim race mein
    // resume shuru ho gaya ho to use failed mat karo.
    const res = await jobModel.updateOne(
      { _id: job._id, status: { $in: ['queued', 'running'] }, updatedAt: { $lt: cutoff } },
      {
        $set: {
          status: 'failed',
          workerId: null,
          leaseExpiresAt: null,
          error: 'Your report could not be completed. Please try again.',
        },
        $unset: { activeKey: 1 },
      },
    )
    if (res && res.modifiedCount === 0) continue
    recovered.push(String(job._id))
    void recordErrorFn({
      step: 'diagnosis', code: 'JOB_STUCK_RECOVERED',
      userId: job.userId, reportRef: String(job._id),
      message: `Stuck ${job.status} job recovered after ${Math.round(stuckMs / 60000)}+ min`,
      meta: { via: 'stuck_job_sweep', previousStatus: job.status },
    })
  }
  return recovered
}

// ── Self-check loop ─────────────────────────────────────────────────────────
/**
 * On every interval: build the health report, record/resolve problem
 * transitions, clean stuck orphan jobs. The loop itself will never crash
 * the server (every step is in a catch).
 */
export function startHealthSelfCheck({
  intervalMs = (() => {
    const v = Number.parseInt(process.env.HEALTH_CHECK_INTERVAL_MS || '', 10)
    return Number.isFinite(v) && v >= 10_000 ? v : 60_000
  })(),
  collect = collectHealthReport,
  recorder = healthTransitionRecorder,
  sweep = recoverStuckJobs,
  log = console,
} = {}) {
  let running = false
  const tick = async () => {
    if (running) return
    running = true
    try {
      const report = await collect()
      await recorder.observe(report)
      if (mongoose.connection.readyState === 1) {
        const recovered = await sweep()
        if (recovered.length) {
          log.warn?.(`[Health] Cleaned ${recovered.length} stuck job(s):`, recovered.join(', '))
        }
      }
    } catch (err) {
      log.warn?.('[Health] Self-check fail (non-fatal):', err?.message || err)
    } finally {
      running = false
    }
  }
  const timer = setInterval(tick, intervalMs)
  timer.unref?.()
  // First check immediately (orphan jobs at startup will also be cleaned).
  void tick()
  return { stop: () => clearInterval(timer), tick }
}
