/**
 * Teaser redaction off the main thread (27 Dec 2026 22:40 freeze fix).
 *
 * redactReportForTeaser is a 4,641-line regex-heavy synchronous module.
 * It ran on the main event loop in the poll endpoint (every 2.5s once a
 * report existed), the SSE terminal event, getReport, OTP verify, chat
 * dossier and the preview email. A pathological report could spin the
 * loop past the supervisor heartbeat (45s) — worker SIGKILL, and the
 * first poll after reboot re-ran the same redaction and froze again.
 *
 * Now: worker thread + hard timeout + terminate, same pattern as the
 * PDF renders. Results are cached (bounded) so repeated polls of the
 * same report do not re-redact. On timeout/failure we fail CLOSED with
 * a minimal locked payload — never the unredacted report, never a
 * frozen API.
 */
import { Worker } from 'node:worker_threads'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { stampCanonicalNumbers } from './unlockedQualityFixes.js'

const WORKER_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'redactReportWorker.js')
const TIMEOUT_MS = Math.min(60_000, Math.max(5_000, Number(process.env.REDACT_TIMEOUT_MS) || 20_000))
const CACHE_MAX = 24
const cache = new Map() // key -> redacted report (insertion-ordered LRU)
// Round3 root fix (28 Dec): 21 timeouts pre-deploy. Single big redact
// ~284ms local, 21 concurrent workers on 1 CPU = ~12.5s EACH (44x
// thrash) -> Render slower CPU + generation load crossed 20s timeout,
// cache never filled, every poll re-spawned. Fix: identical reports
// join ONE in-flight promise; at most 2 workers run at once, rest
// queue (timeout clock starts at worker start, not queue wait).
const MAX_CONCURRENT_REDACT = Math.max(1, Math.min(4, Number(process.env.REDACT_MAX_CONCURRENT) || 2))
const inFlight = new Map() // key -> Promise<redacted report>
let activeWorkers = 0
const workerQueue = []
// Round15: queue unbounded + wait-timeout nahi tha — 100 distinct report
// poll ek saath aayein to har waiter poora report object memory mein
// pakde khada rehta tha (PDF limiter Round8 se bounded hai, ye nahi tha).
// Cap/timeout par fail-closed minimal locked (refresh par phir try hoga,
// leak kabhi nahi, hang kabhi nahi).
const MAX_WAITING_REDACT = Math.max(0, Math.min(200, Number(process.env.REDACT_MAX_WAITING) || 40))
const QUEUE_WAIT_MS = Math.min(120_000, Math.max(5_000, Number(process.env.REDACT_QUEUE_WAIT_MS) || 45_000))
function acquireWorkerSlot() {
  if (activeWorkers < MAX_CONCURRENT_REDACT && workerQueue.length === 0) { activeWorkers += 1; return Promise.resolve(true) }
  if (workerQueue.length >= MAX_WAITING_REDACT) return Promise.resolve(false)
  return new Promise((resolve) => {
    const entry = { resolve, timer: null }
    entry.timer = setTimeout(() => {
      const i = workerQueue.indexOf(entry)
      if (i !== -1) { workerQueue.splice(i, 1); resolve(false) }
    }, QUEUE_WAIT_MS)
    entry.timer.unref?.()
    workerQueue.push(entry)
  })
}
function releaseWorkerSlot() {
  const next = workerQueue.shift()
  if (next) { clearTimeout(next.timer); next.resolve(true) } // slot transfers, activeWorkers unchanged
  else activeWorkers = Math.max(0, activeWorkers - 1)
}
export const __redactQueueForTest = () => ({ waiting: workerQueue.length, active: activeWorkers, maxWaiting: MAX_WAITING_REDACT })

function cloneJsonSafe(value) {
  const seen = new WeakSet()
  const sanitize = (v) => {
    if (v === null || v === undefined) return v
    const t = typeof v
    if (t === 'function' || t === 'symbol') return undefined
    if (t !== 'object') return v
    if (v instanceof Date) return v.toISOString()
    if (seen.has(v)) return undefined
    seen.add(v)
    if (Array.isArray(v)) {
      return v.map((item) => {
        const cleaned = sanitize(item)
        return cleaned === undefined ? null : cleaned
      })
    }
    const out = {}
    for (const [k, val] of Object.entries(v)) {
      const cleaned = sanitize(val)
      if (cleaned !== undefined) out[k] = cleaned
    }
    return out
  }
  return sanitize(value)
}

function cacheKey(report, options) {
  try {
    const hash = crypto.createHash('sha256').update(JSON.stringify(report || {})).digest('hex')
    const pct = Number.isFinite(Number(options?.teaserVisiblePercent))
      ? Math.min(95, Math.max(10, Number(options.teaserVisiblePercent)))
      : 50
    return `${hash}|${options?.teaserModeEnabled ? 1 : 0}|${options?.reportUnlocked ? 1 : 0}|${pct}`
  } catch {
    return null
  }
}

function minimalLockedReport(report) {
  // Fail-closed: scalar identity/score fields only, everything else locked.
  const r = report && typeof report === 'object' ? report : {}
  return {
    teaserRedactionFailed: true,
    reportLocked: true,
    score: typeof r.score === 'number' ? r.score : null,
    careerScore: typeof r.careerScore === 'number' ? r.careerScore : null,
    canonicalNumbers: (r.canonicalNumbers && typeof r.canonicalNumbers === 'object')
      ? r.canonicalNumbers : null,
    target_role: typeof r.target_role === 'string' ? r.target_role : '',
    message: 'Your report is ready. Please refresh in a moment to view it.',
  }
}

export async function redactReportAsync(report, options = {}) {
  if (!report || typeof report !== 'object') return report
  // Lane C (28 Dec, admin 75 vs candidate 69): EVERY candidate read
  // funnels through here (getReport, public report + PDF, OTP verify,
  // report-job poll/SSE, chat dossier, preview email, generation
  // return) — restamp canonical numbers from the FULL stored report
  // before any redaction, so locked/unlocked/admin all read one
  // number even on old reports saved before the stamp existed. The
  // teaser redactor preserves canonicalNumbers; legacy score fields
  // are mirrored by the stamp. Stored doc is not mutated.
  report = stampCanonicalNumbers(report)
  if (!options.teaserModeEnabled || options.reportUnlocked) return report
  const joinKey = cacheKey(report, options)
  if (joinKey && inFlight.has(joinKey)) return inFlight.get(joinKey)
  const promise = redactReportOnce(report, options)
  if (joinKey) {
    inFlight.set(joinKey, promise)
    promise.finally(() => { if (inFlight.get(joinKey) === promise) inFlight.delete(joinKey) }).catch(() => {})
  }
  return promise
}

async function redactReportOnce(report, options = {}) {
  if (!report || typeof report !== 'object') return report
  // Unlocked / teaser off: redactor is a pass-through, no worker needed.
  if (!options.teaserModeEnabled || options.reportUnlocked) return report

  const key = cacheKey(report, options)
  if (key && cache.has(key)) {
    const hit = cache.get(key)
    cache.delete(key)
    cache.set(key, hit)
    return hit
  }

  const slotOk = await acquireWorkerSlot()
  if (!slotOk) {
    console.error('[Redact] queue full/wait timeout — fail-closed minimal locked report')
    return minimalLockedReport(report)
  }
  const safeReport = cloneJsonSafe(report)
  const safeOptions = cloneJsonSafe(options)
  const startedAt = Date.now()
  let result
  try {
  result = await new Promise((resolve) => {
    let settled = false
    let worker
    try {
      worker = new Worker(WORKER_PATH, {
        workerData: { report: safeReport, options: safeOptions },
        resourceLimits: { maxOldGenerationSizeMb: 256 },
      })
    } catch (err) {
      resolve({ ok: false, error: err?.message || String(err) })
      return
    }
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      worker.terminate().catch(() => {})
      resolve({ ok: false, error: `redaction timeout ${TIMEOUT_MS}ms` })
    }, TIMEOUT_MS)
    timer.unref?.()
    worker.once('message', (msg) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      worker.terminate().catch(() => {})
      resolve(msg || { ok: false, error: 'empty worker reply' })
    })
    worker.once('error', (err) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({ ok: false, error: err?.message || String(err) })
    })
    worker.once('exit', (code) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({ ok: false, error: `redaction worker exited code=${code}` })
    })
  })
  } finally { releaseWorkerSlot() }

  const tookMs = Date.now() - startedAt
  if (!result.ok) {
    console.error(`[Redact] worker failed after ${tookMs}ms: ${result.error} — fail-closed minimal locked report`)
    return minimalLockedReport(report)
  }
  if (tookMs > 3000) console.warn(`[Redact] slow redaction ${tookMs}ms (worker thread, API unaffected)`)
  if (key) {
    cache.set(key, result.report)
    while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value)
  }
  return result.report
}

export const __redactCacheForTest = cache
export const __redactInFlightForTest = inFlight
