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
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { stampCanonicalNumbers } from './unlockedQualityFixes.js'
import { redactReportForTeaser } from './teaserRedactor.js'

const WORKER_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'redactReportWorker.js')
const TIMEOUT_MS = Math.min(60_000, Math.max(5_000, Number(process.env.REDACT_TIMEOUT_MS) || 20_000))
const CACHE_MAX = 8
const cache = new Map() // key -> redacted report (insertion-ordered LRU, bounded <= 8 to release RAM cleanly)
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
  if (value === null || value === undefined || typeof value !== 'object') {
    return (typeof value === 'function' || typeof value === 'symbol') ? undefined : value
  }
  const seen = new WeakSet()
  const sanitize = (v) => {
    if (v === null || v === undefined) return v
    const t = typeof v
    if (t !== 'object') return (t === 'function' || t === 'symbol') ? undefined : v
    if (v instanceof Date) return v.toISOString()
    if (seen.has(v)) return undefined
    seen.add(v)
    if (Array.isArray(v)) {
      const len = v.length
      let changed = false
      const out = new Array(len)
      for (let i = 0; i < len; i++) {
        const orig = v[i]
        if (orig === null || orig === undefined || (typeof orig !== 'object' && typeof orig !== 'function' && typeof orig !== 'symbol')) {
          out[i] = orig
        } else {
          const cleaned = sanitize(orig)
          out[i] = cleaned === undefined ? null : cleaned
          changed = true
        }
      }
      return changed ? out : v.slice()
    }
    const keys = Object.keys(v)
    const out = {}
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i]
      const val = v[k]
      if (val === null || val === undefined || (typeof val !== 'object' && typeof val !== 'function' && typeof val !== 'symbol')) {
        out[k] = val
      } else {
        const cleaned = sanitize(val)
        if (cleaned !== undefined) out[k] = cleaned
      }
    }
    return out
  }
  return sanitize(value)
}

function cacheKeyWithReason(report, options) {
  try {
    const pct = Number.isFinite(Number(options?.teaserVisiblePercent))
      ? Math.min(95, Math.max(10, Number(options.teaserVisiblePercent)))
      : 50
    const mode = `${options?.teaserModeEnabled ? 1 : 0}|${options?.reportUnlocked ? 1 : 0}|${pct}`
    // Explicit cacheKey (string or { id }) takes highest priority so polls/refreshes
    // across all callers share ONE stable key without volatile updatedAt/Date.now() churn.
    const exp = options?.cacheKey
    if (typeof exp === 'string' && exp.trim()) {
      return { key: `id:${exp.trim()}|mode=${mode}`, reason: 'id', mode }
    }
    if (exp && typeof exp === 'object' && exp.id) {
      return { key: `id:${String(exp.id)}|mode=${mode}`, reason: 'id', mode }
    }
    // Fast O(1) cache key when report carries a stable ID (avoids SHA-256 of 500KB+ on every poll)
    const fastId = report?._id || report?.reportId || report?.jobId || report?.id || report?.userId
    if (fastId) {
      return { key: `id:${String(fastId)}|mode=${mode}`, reason: 'id', mode }
    }
    const hash = crypto.createHash('sha256').update(JSON.stringify(report || {})).digest('hex')
    return { key: `sha256:${hash}|mode=${mode}`, reason: 'sha256', mode }
  } catch {
    return { key: null, reason: 'error', mode: '0|0|50' }
  }
}

function cacheKey(report, options) {
  return cacheKeyWithReason(report, options).key
}

export function invalidateRedactCache(id) {
  const prefix = id ? `id:${String(id)}|` : ''
  if (!prefix) return 0
  let removed = 0
  for (const k of cache.keys()) {
    if (k.startsWith(prefix)) {
      cache.delete(k)
      removed += 1
    }
  }
  return removed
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

  const { key, reason, mode } = cacheKeyWithReason(report, options)
  if (key && cache.has(key)) {
    const hit = cache.get(key)
    cache.delete(key)
    cache.set(key, hit)
    console.log(`[Redact] cache=HIT reason=${reason} mode=${mode}`)
    return hit
  }
  console.log(`[Redact] cache=MISS reason=${reason} mode=${mode}`)

  const safeReport = cloneJsonSafe(report)
  const safeOptions = cloneJsonSafe(options)
  const startedAt = Date.now()
  let redacted
  try {
    // Phase 6M: fast in-process redaction after cloneJsonSafe (0 extra V8 isolate RAM,
    // eliminates Render Free 20s worker timeouts & 505MB RSS spikes during PDF renders).
    redacted = redactReportForTeaser(safeReport, safeOptions || {})
    // Always preserve canonical score /100 and LinkedIn opt-out flags across teaser & unlocked reads.
    if (safeReport?.canonicalNumbers && (!redacted.canonicalNumbers || typeof redacted.canonicalNumbers !== 'object')) {
      redacted.canonicalNumbers = safeReport.canonicalNumbers
    }
    if (safeReport?.skipLinkedin === true) redacted.skipLinkedin = true
    if (safeReport?.linkedinSectionOmitted === true) {
      redacted.linkedinSectionOmitted = true
      if (redacted.linkedin_agent && typeof redacted.linkedin_agent === 'object') {
        redacted.linkedin_agent.linkedinSectionOmitted = true
      }
    }
    // Phase 6V + 120d215 parity sweep: preserve canonical Resume Lab helpingSummary,
    // numeric dashboard.summary (checksPassed/checksTotal/helping/hurting/xrayTotal),
    // and numeric keywordAlignment.{matched,total,pct,matchPercent,marketMatchPct}
    // verbatim across locked & unlocked views (ZERO rewritten text leaked).
    const srcDash = safeReport?.resume_agent?.dashboard || {}
    const srcHelping = srcDash.helpingSummary
    const srcSummary = srcDash.summary
    const srcKa = srcDash.keywordAlignment || safeReport?.resume_agent?.keywordAlignment || safeReport?.keywordAlignment || null
    if (redacted.resume_agent && typeof redacted.resume_agent === 'object') {
      const nextDash = {
        ...(redacted.resume_agent.dashboard && typeof redacted.resume_agent.dashboard === 'object' ? redacted.resume_agent.dashboard : {}),
      }
      if (srcHelping && typeof srcHelping === 'object') {
        nextDash.helpingSummary = { ...srcHelping }
      }
      if (srcSummary && typeof srcSummary === 'object') {
        const safeSummary = {}
        for (const k of ['fix', 'warn', 'pass', 'checksPassed', 'checksTotal', 'strengths', 'issues', 'helping', 'hurting', 'xrayTotal', 'cutListCount', 'nearMissCount']) {
          if (typeof srcSummary[k] === 'number' && Number.isFinite(srcSummary[k])) safeSummary[k] = srcSummary[k]
        }
        if (Object.keys(safeSummary).length > 0) nextDash.summary = safeSummary
      }
      if (srcKa && typeof srcKa === 'object') {
        const kaTarget = (nextDash.keywordAlignment && typeof nextDash.keywordAlignment === 'object')
          ? { ...nextDash.keywordAlignment }
          : {}
        for (const k of ['matched', 'total', 'pct', 'matchPercent', 'marketMatchPct', 'matchedCount']) {
          if (typeof srcKa[k] === 'number' && Number.isFinite(srcKa[k])) kaTarget[k] = srcKa[k]
        }
        if (Object.keys(kaTarget).length > 0) nextDash.keywordAlignment = kaTarget
      }
      redacted.resume_agent.dashboard = nextDash
    }
    // Phase 6Z-8: preserve masked shippedReport teaser proof counts with ZERO full rewritten text leaked
    const srcShippedBullets = Array.isArray(safeReport?.shippedReport?.bullets) ? safeReport.shippedReport.bullets : null
    if (srcShippedBullets && srcShippedBullets.length > 0) {
      const maskedBullets = srcShippedBullets.map((b, idx) => ({
        id: String(b?.bulletId || b?.id || `b_${idx}`),
        verdict: b?.verdict === 'helping' ? 'helping' : (b?.verdict === 'improved' ? 'improved' : 'hurting'),
        locked: true,
        lockedReason: 'Unlock to view full rewrite',
      }))
      redacted.shippedReport = {
        ...(redacted.shippedReport && typeof redacted.shippedReport === 'object' ? redacted.shippedReport : {}),
        bullets: maskedBullets,
        teaserMeta: {
          shippedBulletsTotal: maskedBullets.length,
          lockedBulletCount: maskedBullets.length,
          unlockedFullTextBulletCount: 0,
        },
      }
    }
  } catch (err) {
    console.error(`[Redact] in-process redaction failed after ${Date.now() - startedAt}ms: ${err?.message || err} — fail-closed minimal locked report`)
    return minimalLockedReport(safeReport)
  }
  const tookMs = Date.now() - startedAt
  if (tookMs > 500) console.warn(`[Redact] slow in-process redaction ${tookMs}ms`)
  if (key) {
    cache.set(key, redacted)
    while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value)
  }
  return redacted
}

export const __redactCacheForTest = cache
export const __redactInFlightForTest = inFlight
