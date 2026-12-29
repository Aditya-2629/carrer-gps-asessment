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
  const byLane = {}
  const reserved = {}
  const events = []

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
  const remaining = () => Math.max(0, limit - used)
  const remainingFor = (lane = 'unknown') => Math.max(0, limit - used - reservedForOtherLanes(lane))
  const canRetry = (lane = 'unknown') => remainingFor(lane) > 0

  /**
   * Attempt to consume 1 retry slot for a lane/reason.
   * Returns true if allowed, false if budget is exhausted or reserved for another lane.
   */
  const consume = (lane = 'unknown', reason = 'retry') => {
    const key = String(lane || 'unknown')
    const avail = remainingFor(key)
    if (avail <= 0) {
      events.push({ lane: key, reason: String(reason || 'retry'), granted: false, used, max: limit, reservedForOthers: reservedForOtherLanes(key) })
      return false
    }
    used += 1
    byLane[key] = (byLane[key] || 0) + 1
    events.push({ lane: key, reason: String(reason || 'retry'), granted: true, used, max: limit })
    return true
  }

  /**
   * Record `count` retries already performed inside an inner helper (capped at limit).
   */
  const recordExternal = (lane = 'unknown', count = 1, reason = 'external_retry') => {
    const n = Math.max(0, Math.floor(Number(count) || 0))
    if (n === 0) return 0
    const key = String(lane || 'unknown')
    const added = Math.min(n, remaining())
    used = Math.min(limit, used + n)
    if (added > 0) byLane[key] = (byLane[key] || 0) + added
    events.push({ lane: key, reason: String(reason || 'external_retry'), granted: added > 0, count: n, used, max: limit })
    return added
  }

  const snapshot = () => ({
    used,
    max: limit,
    remaining: remaining(),
    reserved: { ...reserved },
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
    remaining,
    remainingFor,
    canRetry,
    consume,
    recordExternal,
    snapshot,
    getEvents: () => [...events],
  }
}

export default {
  DEFAULT_PIPELINE_RETRY_MAX,
  createPipelineRetryBudget,
}
