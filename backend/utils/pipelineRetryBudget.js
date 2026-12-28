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
  const events = []

  const remaining = () => Math.max(0, limit - used)
  const canRetry = () => used < limit

  /**
   * Attempt to consume 1 retry slot for a lane/reason.
   * Returns true if allowed, false if budget is exhausted.
   */
  const consume = (lane = 'unknown', reason = 'retry') => {
    if (used >= limit) {
      events.push({ lane: String(lane || 'unknown'), reason: String(reason || 'retry'), granted: false, used, max: limit })
      return false
    }
    used += 1
    const key = String(lane || 'unknown')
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
    remaining,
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
