/**
 * Sprint 5F — ONE Shared Pipeline-Wide Global Retry Budget.
 *
 * Replaces fragmented per-lane retry pools (fullResumeRewrite.globalRetryBudget,
 * qualityLanes.LANE_LLM_MAX_CALLS, fallbackChain27Dec 3-per-lane attempts)
 * with ONE shared budget passed across the entire assessment run.
 *
 * Rules:
 *  - Primary (first) call of each lane does NOT consume retry budget.
 *  - Every retry / repair / fallback-retry attempt across ANY lane MUST
 *    call `consume(lane, reason)` before issuing a paid LLM call.
 *  - Clean resume => 0 retries consumed across the entire run.
 *
 * Pure module: zero API calls, zero I/O.
 */

export const DEFAULT_PIPELINE_RETRY_MAX = 3

export function createPipelineRetryBudget({ max = DEFAULT_PIPELINE_RETRY_MAX } = {}) {
  const limit = Number.isFinite(Number(max)) && Number(max) >= 0
    ? Math.floor(Number(max))
    : DEFAULT_PIPELINE_RETRY_MAX
  let used = 0
  let seq = 0
  const byLane = {}
  const reserved = {}
  const laneMax = {}
  const events = []
  const history = []

  const reservedForOtherLanes = (lane = 'unknown') => {
    const key = String(lane || 'unknown')
    let sum = 0
    for (const [k, v] of Object.entries(reserved)) {
      if (k !== key && Number.isFinite(v) && v > 0) sum += v
    }
    return sum
  }
  const setReserved = (lane = 'unknown', count = 0) => {
    const key = String(lane || 'unknown')
    const n = Math.max(0, Math.floor(Number(count) || 0))
    if (n === 0) delete reserved[key]
    else reserved[key] = n
  }
  const releaseReserved = (lane = 'unknown') => {
    const key = String(lane || 'unknown')
    delete reserved[key]
  }
  const setLaneMax = (lane = 'unknown', cap = null) => {
    const key = String(lane || 'unknown')
    if (cap === null || cap === undefined) { delete laneMax[key]; return }
    const n = Math.max(0, Math.floor(Number(cap) || 0))
    laneMax[key] = n
  }
  const clearLaneMax = (lane = 'unknown') => {
    delete laneMax[String(lane || 'unknown')]
  }
  const remaining = () => Math.max(0, limit - used)
  const remainingFor = (lane = 'unknown') => {
    const key = String(lane || 'unknown')
    const poolAvail = Math.max(0, limit - used - reservedForOtherLanes(key))
    if (Object.prototype.hasOwnProperty.call(laneMax, key)) {
      const laneAvail = Math.max(0, laneMax[key] - (byLane[key] || 0))
      return Math.min(poolAvail, laneAvail)
    }
    return poolAvail
  }
  const canRetry = (lane = 'unknown') => remainingFor(lane) > 0

  const pushHistory = (lane, method, reason, allowed, extra = null) => {
    seq += 1
    history.push({
      seq,
      lane: String(lane || 'unknown'),
      method,
      reason: String(reason || 'retry'),
      usedAfter: used,
      remainingForWeave: remainingFor('weave'),
      allowed: Boolean(allowed),
      ...(extra && typeof extra === 'object' ? extra : {}),
    })
  }

  /**
   * Attempt to consume 1 retry slot for a lane/reason.
   * Returns true if allowed, false if budget is exhausted, reserved for another lane, or lane cap reached.
   */
  const consume = (lane = 'unknown', reason = 'retry') => {
    const key = String(lane || 'unknown')
    const avail = remainingFor(key)
    if (avail <= 0) {
      events.push({ lane: key, reason: String(reason || 'retry'), granted: false, used, max: limit, reservedForOthers: reservedForOtherLanes(key), laneMax: laneMax[key] ?? null })
      pushHistory(key, 'consume', reason, false)
      return false
    }
    used += 1
    byLane[key] = (byLane[key] || 0) + 1
    events.push({ lane: key, reason: String(reason || 'retry'), granted: true, used, max: limit })
    pushHistory(key, 'consume', reason, true)
    return true
  }

  /**
   * Record `count` retries already performed inside an inner helper (capped at limit).
   * Strictly for post-hoc telemetry — NOT a substitute for pre-call consume().
   */
  const recordExternal = (lane = 'unknown', count = 1, reason = 'external_retry') => {
    const n = Math.max(0, Math.floor(Number(count) || 0))
    if (n === 0) return 0
    const key = String(lane || 'unknown')
    // Sprint 5P: reserve-aware so post-hoc telemetry NEVER steals another lane's reserved slot.
    const added = Math.min(n, remainingFor(key))
    used = Math.min(limit, used + added)
    if (added > 0) byLane[key] = (byLane[key] || 0) + added
    events.push({ lane: key, reason: String(reason || 'external_retry'), granted: added > 0, requested: n, added, used, max: limit })
    pushHistory(key, 'recordExternal', reason, added > 0, { requested: n, added })
    return added
  }

  const snapshot = () => ({
    used,
    max: limit,
    remaining: remaining(),
    reserved: { ...reserved },
    laneMax: { ...laneMax },
    exhausted: used >= limit,
    byLane: { ...byLane },
  })

  return {
    get max() { return limit },
    get used() { return used },
    set used(v) {
      const next = Math.max(0, Math.floor(Number(v) || 0))
      used = next
    },
    setReserved,
    releaseReserved,
    setLaneMax,
    clearLaneMax,
    remaining,
    remainingFor,
    canRetry,
    consume,
    recordExternal,
    snapshot,
    getEvents: () => [...events],
    getHistory: () => [...history],
  }
}

export default {
  DEFAULT_PIPELINE_RETRY_MAX,
  createPipelineRetryBudget,
}
