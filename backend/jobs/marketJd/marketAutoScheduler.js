/**
 * Market Auto Scheduler — Traffic-Aware, Staggered 1-Bucket-at-a-Time Background Scheduler
 * 
 * Logic:
 * 1. Checks every 3 minutes for system idle state (zero recent visitors, zero running report jobs, zero in-flight Fast-Catch).
 * 2. If system is active with live candidate traffic, defers immediately ('deferred_traffic_active') and re-checks next tick.
 * 3. Enforces single mutex lock (`isEnriching`) + minimum 10-minute cooldown between bucket enrichments.
 * 4. Priority 1 (35 -> 100 JD Enrichment): Finds ONE bucket with needsFullEnrichment: true (or jobCount >= 8 and < 100).
 * 5. Priority 2 (Staggered Monthly Refresh): If Priority 1 is empty, finds ONE bucket older than 30 days.
 * 6. Exposes live schedulerState for Admin Market Library telemetry.
 */

import JobMarketBucket from '../../models/JobMarketBucket.js'
import VisitorSession from '../../models/VisitorSession.js'
import ReportJob from '../../models/ReportJob.js'
import { inFlightFastCatch } from '../../agents/resume/market/marketJdRetriever.js'
import { runDetachedBackgroundScrape, executeBucketRefresh, JD_TARGET_COUNT } from './marketJdJobs.js'
import { runSelfLearningRollup } from '../../agents/resume/market/marketLearning.js'
import { isDailyApifyBudgetExceeded, getDailyApifySpendUsd } from '../../integrations/apify/apifyJdScraper.js'

export { JD_TARGET_COUNT }
export const MAX_CONSECUTIVE_FAILURES = 3

/**
 * Sprint 3: deterministic enrichment eligibility check.
 * Partial buckets (including 35-99 JDs) and stale/flagged buckets MUST top up toward 100.
 */
export function bucketNeedsFullEnrichment(bucket, { nowMs = Date.now() } = {}) {
  if (!bucket || typeof bucket !== 'object') return false
  if (bucket.needsFullEnrichment === true) return true
  const count = Number(bucket.jobCount) || 0
  if (count < JD_TARGET_COUNT) return true
  if (!bucket.lastSuccessfulRefreshAt) return true
  const ageMs = nowMs - new Date(bucket.lastSuccessfulRefreshAt).getTime()
  return !Number.isFinite(ageMs) || ageMs >= THIRTY_DAYS_MS
}

export const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000
export const ENRICHMENT_COOLDOWN_MS = 10 * 60 * 1000 // 10 minutes minimum cooldown
export const TICK_FREQUENCY_MS = 3 * 60 * 1000 // Evaluate every 3 minutes

// Internal mutex and telemetry state
let isEnriching = false
let tickRunning = false // Round15 sync tick mutex (neeche)
let lastEnrichmentFinishedAt = null
let lastRunAt = null
let currentBucket = null
let schedulerStatus = 'idle' // 'idle' | 'enriching' | 'deferred_traffic_active' | 'cooling_down' | 'circuit_open' | 'budget_paused'
let deferredReason = null
let consecutiveFailures = 0
let circuitBroken = false

export function getSchedulerCircuitState() {
  return { consecutiveFailures, circuitBroken, status: schedulerStatus }
}

export function resetSchedulerStateForTest() {
  isEnriching = false
  tickRunning = false
  lastEnrichmentFinishedAt = null
  lastRunAt = null
  currentBucket = null
  schedulerStatus = 'idle'
  deferredReason = null
  consecutiveFailures = 0
  circuitBroken = false
}

export function isMarketAutoSchedulerEnabled() {
  // Bug 4: Default OFF — ONLY enable when explicitly opted in!
  return process.env.ENABLE_MARKET_AUTO_SCHEDULER === 'true'
}

export function recordSchedulerOutcome({ bucketKey, prevCount = 0, result = null, error = null } = {}) {
  const newCount = Number(result?.jobCount ?? result?.totalJobs ?? 0) || 0
  const ok = !error && Boolean(result?.success) && (newCount > prevCount || Number(result?.addedCount || 0) > 0)
  if (ok) {
    consecutiveFailures = 0
    console.log(`[MarketAutoScheduler] Successfully completed ${bucketKey} (jobCount: ${prevCount} -> ${newCount}). Cooldown started (10m).`)
    return { ok: true, circuitBroken: false, consecutiveFailures }
  }
  consecutiveFailures += 1
  const reason = error?.message || result?.error || result?.reason || `success=${Boolean(result?.success)} jobCount=${prevCount}->${newCount}`
  console.error(`[MarketAutoScheduler] FAILED ${bucketKey} (${consecutiveFailures}/${MAX_CONSECUTIVE_FAILURES}): ${reason}`)
  if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
    circuitBroken = true
    schedulerStatus = 'circuit_open'
    console.error(`[MarketAutoScheduler] ALARM: Circuit breaker OPEN after ${consecutiveFailures} consecutive failures — pausing scheduler.`)
  }
  return { ok: false, circuitBroken, consecutiveFailures }
}

/**
 * Traffic & Load Guard: Checks whether the system is truly idle.
 * Defer if any user had a heartbeat in the last 5 minutes, if any report jobs are running/queued,
 * or if any Fast-Catch scrapes are in flight.
 * @returns {Promise<{ idle: boolean, reason?: string, details?: Object }>}
 */
export async function isSystemIdle() {
  const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000)

  // Round15: DB error par catch 0 deta tha = "idle" — DB down hote hue
  // scheduler scrape shuru kar deta tha. Ab DB na mile to defer (honest).
  let activeVisitors, runningJobs
  try {
    ;[activeVisitors, runningJobs] = await Promise.all([
      VisitorSession.countDocuments({ lastHeartbeatAt: { $gte: fiveMinutesAgo } }),
      ReportJob.countDocuments({ status: { $in: ['queued', 'running'] } }),
    ])
  } catch {
    return { idle: false, reason: 'Database unavailable — deferring background enrichment', details: { activeVisitors: -1, runningJobs: -1, fastCatchCount: inFlightFastCatch?.size || 0 } }
  }

  const fastCatchCount = inFlightFastCatch?.size || 0

  if (activeVisitors > 0) {
    return {
      idle: false,
      reason: `Live candidate traffic active (${activeVisitors} active session${activeVisitors === 1 ? '' : 's'})`,
      details: { activeVisitors, runningJobs, fastCatchCount },
    }
  }

  if (runningJobs > 0) {
    return {
      idle: false,
      reason: `Report generation jobs in progress (${runningJobs} job${runningJobs === 1 ? '' : 's'})`,
      details: { activeVisitors, runningJobs, fastCatchCount },
    }
  }

  if (fastCatchCount > 0) {
    return {
      idle: false,
      reason: `Real-time Fast-Catch scrape in flight (${fastCatchCount} active)`,
      details: { activeVisitors, runningJobs, fastCatchCount },
    }
  }

  return {
    idle: true,
    details: { activeVisitors: 0, runningJobs: 0, fastCatchCount: 0 },
  }
}

/**
 * Returns current scheduler telemetry for Admin Market Library.
 */
export async function getSchedulerTelemetry() {
  const cutoffDate = new Date(Date.now() - THIRTY_DAYS_MS)

  const [pendingEnrichmentCount, staleBucketsCount] = await Promise.all([
    JobMarketBucket.countDocuments({
      $or: [
        { needsFullEnrichment: true },
        { jobCount: { $gte: 8, $lt: 100 } },
      ],
      status: { $ne: 'refreshing' },
    }).catch(() => 0),
    JobMarketBucket.countDocuments({
      $or: [
        { lastSuccessfulRefreshAt: { $lt: cutoffDate } },
        { lastSuccessfulRefreshAt: { $exists: false } },
        { lastSuccessfulRefreshAt: null },
        { activeVersion: 0 },
      ],
      status: { $ne: 'refreshing' },
    }).catch(() => 0),
  ])

  const nextEligibleAt = lastEnrichmentFinishedAt
    ? new Date(lastEnrichmentFinishedAt.getTime() + ENRICHMENT_COOLDOWN_MS)
    : new Date()

  return {
    status: schedulerStatus,
    currentBucket,
    isEnriching,
    deferredReason,
    pendingEnrichmentCount,
    staleBucketsCount,
    lastRunAt,
    lastEnrichmentFinishedAt,
    nextEligibleAt,
    cooldownRemainingMs: lastEnrichmentFinishedAt
      ? Math.max(0, ENRICHMENT_COOLDOWN_MS - (Date.now() - lastEnrichmentFinishedAt.getTime()))
      : 0,
  }
}

/**
 * Main Scheduler Tick: Processes strictly 1 bucket at a time when system is idle.
 */
export async function checkAndScheduleStaleBuckets() {
  // Round15 race: isEnriching mutex idle-check + bucket-find ke BAAD
  // lagta tha — slow DB par do tick ek saath dono pass karke do scrape
  // chala sakte the. Tick guard synchronously, pehle await se pehle.
  if (tickRunning) return
  tickRunning = true
  try {
    return await checkAndScheduleStaleBucketsInner()
  } finally {
    tickRunning = false
  }
}

async function checkAndScheduleStaleBucketsInner() {
  if (circuitBroken) {
    schedulerStatus = 'circuit_open'
    console.warn(`[MarketAutoScheduler] Circuit breaker OPEN (${consecutiveFailures} consecutive failures). Skipping tick.`)
    return
  }

  if (isDailyApifyBudgetExceeded()) {
    schedulerStatus = 'budget_paused'
    console.warn(`[MarketAutoScheduler] ALARM: Daily Apify spend hard-stop reached (spent=$${getDailyApifySpendUsd().toFixed(4)}, limit=$${process.env.APIFY_DAILY_BUDGET_USD}). Skipping tick.`)
    return
  }

  if (isEnriching) {
    console.log(`[MarketAutoScheduler] Already enriching bucket "${currentBucket}". Skipping tick.`)
    return
  }

  // Check 10-minute cooldown
  if (lastEnrichmentFinishedAt) {
    const elapsed = Date.now() - lastEnrichmentFinishedAt.getTime()
    if (elapsed < ENRICHMENT_COOLDOWN_MS) {
      schedulerStatus = 'cooling_down'
      const remainingSec = Math.round((ENRICHMENT_COOLDOWN_MS - elapsed) / 1000)
      console.log(`[MarketAutoScheduler] Cooldown active. Next bucket eligible in ${remainingSec}s.`)
      return
    }
  }

  // Check system idle
  const idleCheck = await isSystemIdle()
  if (!idleCheck.idle) {
    schedulerStatus = 'deferred_traffic_active'
    deferredReason = idleCheck.reason
    console.log(`[MarketAutoScheduler] Deferring background enrichment: ${idleCheck.reason}`)
    return
  }

  deferredReason = null
  lastRunAt = new Date()

  try {
    // ── Priority 1: Pick ONE bucket needing < 100 JD top-up enrichment (incl. 35-99) ──
    let targetBucket = await JobMarketBucket.findOne({
      $or: [
        { needsFullEnrichment: true },
        { jobCount: { $lt: JD_TARGET_COUNT } },
      ],
      status: { $ne: 'refreshing' },
    }).sort({ updatedAt: 1 })

    let isEnrichmentTask = true

    // ── Priority 2: Staggered Monthly Refresh (Only when Priority 1 is empty) ──
    if (!targetBucket) {
      isEnrichmentTask = false
      const cutoffDate = new Date(Date.now() - THIRTY_DAYS_MS)
      targetBucket = await JobMarketBucket.findOne({
        $or: [
          { lastSuccessfulRefreshAt: { $lt: cutoffDate } },
          { lastSuccessfulRefreshAt: { $exists: false } },
          { lastSuccessfulRefreshAt: null },
          { activeVersion: 0 },
        ],
        status: { $ne: 'refreshing' },
      }).sort({ lastSuccessfulRefreshAt: 1 })
    }

    if (!targetBucket) {
      schedulerStatus = 'idle'
      currentBucket = null
      console.log('[MarketAutoScheduler] All market buckets are enriched (>= 100 JDs) and up to date. Zero jobs needed.')
      // Self-learning rollup throttled to 6h (27 Dec load audit: quiet
      // system par har 3-min tick = 480 full FindingFeedback aggregations
      // per day on 0.1 CPU, bina naye feedback ke bhi).
      if (Date.now() - (globalThis.__lastLearningRollupAt || 0) > 6 * 60 * 60 * 1000) {
        globalThis.__lastLearningRollupAt = Date.now()
        await runSelfLearningRollup().catch(() => {})
      }
      return
    }

    // Acquire mutex lock
    isEnriching = true
    currentBucket = targetBucket.bucketKey
    schedulerStatus = 'enriching'

    console.log(`[MarketAutoScheduler] Starting isolated ${isEnrichmentTask ? '35->100 JD enrichment' : 'monthly refresh'} for bucket: "${targetBucket.bucketKey}"`)

    const prevCount = Number(targetBucket.jobCount) || 0
    try {
      let res = null
      if (isEnrichmentTask) {
        res = await runDetachedBackgroundScrape(targetBucket.bucketKey)
        const reachedTarget = Boolean(res?.success && (Number(res?.jobCount) || 0) >= JD_TARGET_COUNT)
        await JobMarketBucket.updateOne(
          { bucketKey: targetBucket.bucketKey },
          { $set: { needsFullEnrichment: !reachedTarget } }
        ).catch(() => {})
      } else {
        res = await executeBucketRefresh(targetBucket.bucketKey, { source: 'auto_scheduler' })
      }
      recordSchedulerOutcome({ bucketKey: targetBucket.bucketKey, prevCount, result: res })
    } catch (bucketErr) {
      recordSchedulerOutcome({ bucketKey: targetBucket.bucketKey, prevCount, error: bucketErr })
    } finally {
      isEnriching = false
      currentBucket = null
      lastEnrichmentFinishedAt = new Date()
      if (!circuitBroken) schedulerStatus = 'cooling_down'
    }
  } catch (error) {
    console.error('[MarketAutoScheduler] Error in scheduler tick:', error.message)
    schedulerStatus = 'idle'
    currentBucket = null
    isEnriching = false
  }
}

/**
 * Initializes the background scheduler on server startup.
 */
export function initMarketAutoScheduler() {
  const isEnabled = isMarketAutoSchedulerEnabled()
  if (!isEnabled) {
    console.log('[MarketAutoScheduler] Disabled (default OFF — set ENABLE_MARKET_AUTO_SCHEDULER=true to enable).')
    return
  }

  console.log('[MarketAutoScheduler] Initializing traffic-aware 1-bucket background scheduler (3m tick, 10m cooldown)...')

  // Initial check boot ke 90s baad (22:40 freeze fix): boot ke pehle
  // seconds mein scheduler + orphan sweep + pehle poll ek saath heavy
  // kaam karke heartbeat starve kar sakte the.
  setTimeout(() => {
    checkAndScheduleStaleBuckets().catch(() => {})
  }, 90000)

  // Recurring check every 3 minutes
  setInterval(() => {
    checkAndScheduleStaleBuckets().catch(() => {})
  }, TICK_FREQUENCY_MS)
}

export default {
  checkAndScheduleStaleBuckets,
  initMarketAutoScheduler,
  isSystemIdle,
  getSchedulerTelemetry,
  bucketNeedsFullEnrichment,
  JD_TARGET_COUNT,
  THIRTY_DAYS_MS,
  ENRICHMENT_COOLDOWN_MS,
  TICK_FREQUENCY_MS,
}

