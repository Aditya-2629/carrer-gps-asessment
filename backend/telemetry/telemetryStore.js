/**
 * Telemetry Ring Buffer Store — Career GPS In-Memory Observability
 *
 * Implements a bounded, high-speed ring buffer for real-time telemetry:
 * - Granular LLM invocations (model, stage, tokens, latency, cost)
 * - Fallback occurrences (from, to, reason, latency delta)
 * - User error patterns and pipeline drop-offs
 */

class TelemetryRingBuffer {
  constructor(maxSize = 250) {
    this.maxSize = maxSize
    this.calls = []
    this.fallbacks = []
    this.userErrors = []
    this.cursor = 0
  }

  recordCall(rawCall) {
    const call = rawCall && typeof rawCall === 'object' && !Array.isArray(rawCall) ? rawCall : {}
    const s75 = (v, d) => (typeof v === 'string' && v ? v : d) // Round75: array model/cost telemetry fake tha
    const n75 = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
    const entry = {
      id: s75(call.id, '') || `req_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      agent: s75(call.agent, 'resume'),
      stage: s75(call.stage, 'General Synthesis'),
      model: s75(call.model, 'google/gemini-3.5-flash-lite'),
      inputTokens: n75(call.inputTokens),
      outputTokens: n75(call.outputTokens),
      totalTokens: n75(call.inputTokens) + n75(call.outputTokens),
      latencyMs: n75(call.latencyMs),
      latencySec: Number((n75(call.latencyMs) / 1000).toFixed(2)),
      costUsd: n75(call.costUsd),
      costInr: Number((n75(call.costUsd) * 86.5).toFixed(3)),
      status: s75(call.status, 'SUCCESS'),
      timestamp: s75(call.timestamp, '') || new Date().toISOString(),
    }

    if (this.calls.length < this.maxSize) {
      this.calls.unshift(entry)
    } else {
      this.calls.pop()
      this.calls.unshift(entry)
    }
    return entry
  }

  recordFallback(fb) {
    const entry = {
      from: fb.from,
      to: fb.to,
      reason: fb.reason,
      hitRate: fb.hitRate || '100%',
      latencyDelta: fb.latencyDelta || '0ms',
      status: fb.status || 'ACTIVE_HEALTHY_FALLBACK',
      timestamp: new Date().toISOString(),
    }
    this.fallbacks.unshift(entry)
    if (this.fallbacks.length > 50) this.fallbacks.pop()
    return entry
  }

  recordUserError(err) {
    const entry = {
      type: err.type || 'PARSING_ERROR',
      email: err.email || 'anonymous',
      message: err.message || 'Unknown bottleneck',
      timestamp: new Date().toISOString(),
    }
    this.userErrors.unshift(entry)
    if (this.userErrors.length > 50) this.userErrors.pop()
    return entry
  }

  getCalls(limit = 60) {
    return this.calls.slice(0, limit)
  }

  getFallbacks() {
    return this.fallbacks
  }

  getUserErrors() {
    return this.userErrors
  }
}

export const telemetryStore = new TelemetryRingBuffer(250)
export default telemetryStore

