/**
 * Health check + auto-recovery (25 Dec 2026, Aditya: "apne aap check
 * karta hai, phir apne aap hi uth jata hai agar down hai to").
 *
 * /health sirf "zinda hai" nahi batata — har hisse ki asal halat:
 *   database : mongoose readyState (+ ping, timeout ke saath)
 *   queue    : kitne running/waiting, sabse purana running job atka to nahi
 *   llm      : OpenRouter key configured hai ya nahi + aakhri asal call
 *              ka status. Paid call karke check KABHI nahi hota.
 * Har hisse ka status 'ok' ya 'dikkat', plain detail ke saath.
 * Koi secret/masked key response mein nahi jata — sirf counts.
 *
 * Dikkat aaye to error tracking mein record (transition par hi, har
 * probe par DB write nahi); theek ho jaye to wahi group khud resolve.
 *
 * Auto-recovery jo asal mein mumkin hai:
 *   - DB connection toote to reconnect backoff ke saath (neeche
 *     createDbReconnectManager) + buffer hue error events flush.
 *   - Atka orphan job (restart ke baad queue mein nahi, DB mein
 *     running/queued pada hai) fail karke user ko free karna
 *     (recoverStuckJobs). Requeue mumkin nahi: job doc mein
 *     semanticProfile store nahi hota, isliye candidate dobara try
 *     karega — jhootha requeue claim nahi.
 *   - Process crash par restart hosting ka kaam hai (Render/systemd/
 *     scripts/supervise.js) — server.js crash par saaf exit(1) karta
 *     hai taaki host use utha sake. Setup note FIX-ROUND.md mein.
 */
import mongoose from 'mongoose'
import { recordError, resolveErrorByStepCode, flushPendingErrors } from './errorTracking.js'
import { reportJobQueue } from '../utils/reportJobQueue.js'
import { getLastLlmCallStatus } from '../ai/gateway/llmGateway.js'
import { keyPools } from '../ai/gateway/roundRobinKeyManager.js'
import ReportJob from '../models/ReportJob.js'

export const STUCK_JOB_MS = (() => {
  const v = Number.parseInt(process.env.REPORT_JOB_STUCK_MS || '', 10)
  return Number.isFinite(v) && v >= 60_000 ? v : 15 * 60 * 1000
})()

const READY_STATE_LABEL = {
  0: 'disconnected', 1: 'connected', 2: 'connecting', 3: 'disconnecting',
}

/**
 * Shudh report builder — saare inputs injectable, tests isi ko chalate
 * hain. llmKeys: getStats() jaisi list (maskedKey yahan se aage nahi
 * jata, sirf counts nikalte hain).
 */
export function buildHealthReport({
  dbReadyState = 0,
  dbPingOk = null, // true/false/null (ping nahi hua)
  queueStats = {},
  stuckJobCount = 0,
  llmKeys = [],
  lastLlmCall = null,
  now = new Date(),
  uptimeSeconds = Math.round(process.uptime()),
  stuckMs = STUCK_JOB_MS,
} = {}) {
  const dbOk = dbReadyState === 1 && dbPingOk !== false
  const database = {
    status: dbOk ? 'ok' : 'dikkat',
    state: READY_STATE_LABEL[dbReadyState] || 'unknown',
    detail: dbOk
      ? 'Database connected hai'
      : dbReadyState === 1
        ? 'Database connected dikh raha hai par ping fail hua'
        : 'Database connected nahi hai — reconnect apne aap try ho raha hai',
  }

  const running = queueStats.running ?? 0
  const waiting = queueStats.waiting ?? 0
  const queueDikkat = stuckJobCount > 0
  const queue = {
    status: queueDikkat ? 'dikkat' : 'ok',
    running,
    waiting,
    concurrency: queueStats.concurrency ?? null,
    oldestRunningAgeSeconds: Math.round((queueStats.oldestRunningAgeMs || 0) / 1000),
    stuckJobs: stuckJobCount,
    detail: queueDikkat
      ? `${stuckJobCount} report job ${Math.round(stuckMs / 60000)} minute se zyada se atka hai`
      : running + waiting > 0
        ? `${running} report ban rahe hain, ${waiting} line mein hain`
        : 'Queue khali hai, koi report nahi ban raha',
  }

  const keysTotal = Array.isArray(llmKeys) ? llmKeys.length : 0
  const keysActive = (Array.isArray(llmKeys) ? llmKeys : [])
    .filter((k) => k.status === 'active').length
  const lastCallAgeMs = lastLlmCall?.at
    ? now.getTime() - new Date(lastLlmCall.at).getTime()
    : null
  // Aakhri call fail hui aur wo bhi haal ki hai (15 min) = dikkat.
  // Purani fail ke baad koi call hi nahi hui to pakka nahi keh sakte.
  const llmFailing = Boolean(
    lastLlmCall && lastLlmCall.ok === false
    && lastCallAgeMs !== null && lastCallAgeMs < 15 * 60 * 1000,
  )
  const llm = {
    status: keysTotal === 0 || llmFailing ? 'dikkat' : 'ok',
    configured: keysTotal > 0,
    keysActive,
    keysTotal,
    lastCall: lastLlmCall
      ? {
        ok: Boolean(lastLlmCall.ok),
        at: lastLlmCall.at,
        ...(lastLlmCall.ok ? {} : { code: lastLlmCall.code || 'LLM_CALL_FAILED' }),
      }
      : null,
    detail: keysTotal === 0
      ? 'OpenRouter ki key configured nahi hai — report nahi banega'
      : llmFailing
        ? 'AI model ki aakhri call fail hui thi'
        : lastLlmCall?.ok
          ? 'AI model configured hai, aakhri call theek gayi thi'
          : 'AI model configured hai (is process mein abhi koi call nahi hui)',
  }

  const checks = { database, queue, llm }
  const dikkatWale = Object.entries(checks)
    .filter(([, c]) => c.status !== 'ok')
    .map(([name]) => name)
  return {
    // Purana contract: status 'UP' jab sab theek. Dikkat ho to saaf
    // 'DIKKAT' + kaun se hisse mein hai.
    status: dikkatWale.length ? 'DIKKAT' : 'UP',
    ok: dikkatWale.length === 0,
    dikkat: dikkatWale,
    checkedAt: now.toISOString(),
    uptimeSeconds,
    checks,
  }
}

/** Asal inputs ke saath report (endpoint + self-check loop yahi use karte hain). */
export async function collectHealthReport({ pingTimeoutMs = 2000 } = {}) {
  const readyState = mongoose.connection.readyState
  let dbPingOk = null
  if (readyState === 1 && mongoose.connection.db) {
    dbPingOk = await Promise.race([
      mongoose.connection.db.admin().ping().then(() => true).catch(() => false),
      new Promise((r) => setTimeout(() => r(false), pingTimeoutMs)),
    ])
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

// ── Dikkat transition recording ─────────────────────────────────────────────
// Har health probe par recordError = DB write hammering. Sirf jab halat
// badle: ok->dikkat par record, dikkat->ok par resolve.
const HEALTH_ERRORS = {
  database: { step: 'database', code: 'HEALTH_DB_DOWN' },
  queue: { step: 'other', code: 'HEALTH_QUEUE_STUCK' },
  llm: null, // code wajah par hai: configured nahi vs aakhri call fail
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
        // Wajah badal gayi (key gayab -> call fail, ya ulta): purana
        // group resolve, naya record.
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
 * Connection toote to backoff ke saath reconnect try karta hai
 * (2s, 4s, 8s… cap 60s). Atlas replica-set par driver khud bhi
 * reconnect karta hai; ye us case ke liye hai jahan connection poori
 * tarah band ho jaye (readyState 0) aur driver khud na uthe.
 * Wapas judne par buffer hue error events flush + DB wale error
 * groups resolve — Errors page par "theek ho gaya" dikhega.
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
    log.warn?.(`[Health] DB reconnect try ${attempts} — ${Math.round(delay / 1000)}s mein`)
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
      log.log?.('[Health] Database wapas jud gaya — error groups resolve kar diye')
    }
  }

  function stop() {
    stopped = true
    if (timer) { clearTimeoutFn(timer); timer = null }
  }

  return { onDisconnected, onConnected, schedule, stop, _attempts: () => attempts }
}

/** Startup connect: kuch try backoff ke saath, phir haar maan kar
 *  exit ka faisla caller ka (host process ko restart karega). */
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

// ── Atke job ki recovery ────────────────────────────────────────────────────
/**
 * Orphan job saaf karo: DB mein queued/running pada hai, threshold se
 * purana hai, aur is process ki queue mein hai hi nahi (restart ke
 * baad ka bacha hua). Use failed mark karke activeKey free kar do —
 * candidate hamesha ke liye atka nahi rahega, dobara try kar sakega.
 * Queue mein chal raha job yahan HAATH nahi lagta (wo khatm hokar khud
 * done/failed hoga; health mein dikkat dikhegi).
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
  }).select('_id userId status updatedAt').lean()

  const recovered = []
  for (const job of candidates || []) {
    if (queue.positionOf(String(job._id)) !== -1) continue // asal mein chal raha hai
    await jobModel.updateOne(
      { _id: job._id },
      {
        $set: {
          status: 'failed',
          error: 'Report job atka hua tha (server restart) — saaf kar diya gaya, dobara try karein.',
        },
        $unset: { activeKey: 1 },
      },
    )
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
 * Har interval par: health report banao, dikkat transition record/
 * resolve karo, atke orphan job saaf karo. Loop khud kabhi server ko
 * nahi girayega (har kadam catch mein hai).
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
          log.warn?.(`[Health] ${recovered.length} atka job saaf kiya:`, recovered.join(', '))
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
  // Pehla check turant (startup par orphan job bhi saaf ho jayenge).
  void tick()
  return { stop: () => clearInterval(timer), tick }
}
