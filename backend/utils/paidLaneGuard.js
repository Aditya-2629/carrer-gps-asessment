/**
 * paidLaneGuard (Round12): per-user paid-lane cap.
 *
 * Round12 critic pinpoint: report-job lane par 5/hour + queue tha, par
 * direct generate-report / generate-report-stream / chat / evaluate
 * lanes sirf per-IP aiLimiter (15/15min) ke peeche the — ek OTP-verified
 * user distributed IPs se queue bypass karke paid LLM burn + Render
 * saturation kar sakta tha. Ye guard userId par concurrent + hourly cap
 * lagata hai; admin bypass caller karta hai (admin tooling na toote).
 * Cap par honest retryAfterSeconds — candidate drop nahi, countdown.
 * In-memory single-instance (report-job guard jaisa hi); map bounded.
 */
const lanes = new Map() // `${lane}:${userId}` -> { hits: number[], running: number }
const WINDOW_MS = 3600_000
// Cross-lane generation hold: report-job lane and direct
// generate/stream lane had separate guards, so one candidate could
// run BOTH at once — double paid generation, double coupon-regen
// count, last-writer-wins stale report. One hold per user across
// every generation lane; direct lane checks it in acquirePaidLane,
// report-job lane checks isGenerationRunning before creating a job.
const generationHolds = new Map() // userId -> holderId
export function holdGeneration(userId, holderId) {
  const key = typeof userId === 'string' && userId ? userId : null
  if (!key) return false
  const existing = generationHolds.get(key)
  if (existing && existing !== holderId) return false
  generationHolds.set(key, holderId)
  return true
}
export function releaseGeneration(userId, holderId) {
  const key = typeof userId === 'string' && userId ? userId : null
  if (key && generationHolds.get(key) === holderId) generationHolds.delete(key)
}
export function isGenerationRunning(userId) {
  const key = typeof userId === 'string' && userId ? userId : 'unknown'
  if (generationHolds.has(key)) return true
  const entry = lanes.get(`generation:${key}`)
  return Boolean(entry && entry.running > 0)
}

// Round71: array lane/userId String() se asal user ka concurrent slot
// kabza kar leta tha (candidate error/DoS) — sirf asal string identity.
const s71 = (v) => (typeof v === 'string' && v ? v : 'unknown')
export function acquirePaidLane(lane, userId, { maxPerHour = 5, maxConcurrent = 1 } = {}) {
  const key = `${s71(lane)}:${s71(userId)}`
  const now = Date.now()
  let entry = lanes.get(key)
  if (!entry) {
    if (lanes.size > 5000) {
      for (const [k, v] of lanes) {
        if (!v.running && (!v.hits.length || now - v.hits[v.hits.length - 1] >= WINDOW_MS)) lanes.delete(k)
      }
    }
    // Round15 hard bound: rotating IPs/userIds ek ghante ke andar sweep
    // se nahi nikalte the, map bina bound badhta tha. 10000 par sabse
    // purana non-running entry FIFO evict (uska hourly count reset —
    // rotating attacker ke liye waise bhi naya key hai; running kabhi nahi).
    while (lanes.size >= 10000) {
      let evicted = false
      for (const [k, v] of lanes) { if (!v.running) { lanes.delete(k); evicted = true; break } }
      if (!evicted) break
    }
    entry = { hits: [], running: 0 }
    lanes.set(key, entry)
  }
  // Round15 quadratic CPU: parse-global lane maxPerHour=100000 hai, hits
  // array har call par poora filter hota tha (10k parse = ~50M ops).
  // Badi hourly limit wali lane asal mein concurrent-only hai — hits
  // ginna hi band, concurrent cap waisa hi.
  const trackHits = maxPerHour < 10000
  if (trackHits) entry.hits = entry.hits.filter((t) => now - t < WINDOW_MS)
  if (lane === 'generation' && generationHolds.has(s71(userId))) {
    return { allowed: false, reason: 'concurrent', retryAfterSeconds: 30, release: () => {} }
  }
  if (entry.running >= maxConcurrent) {
    return { allowed: false, reason: 'concurrent', retryAfterSeconds: 30, release: () => {} }
  }
  if (trackHits && entry.hits.length >= maxPerHour) {
    return {
      allowed: false,
      reason: 'hourly',
      retryAfterSeconds: Math.max(1, Math.ceil((entry.hits[0] + WINDOW_MS - now) / 1000)),
      release: () => {},
    }
  }
  if (trackHits) entry.hits.push(now)
  entry.running += 1
  let released = false
  return {
    allowed: true,
    release: () => {
      if (released) return
      released = true
      entry.running = Math.max(0, entry.running - 1)
    },
  }
}

export function paidLane429(res, guard, message) {
  const retryAfterSeconds = Math.max(1, guard.retryAfterSeconds || 60)
  return res.status(guard.reason === 'concurrent' ? 409 : 429)
    .set('Retry-After', String(retryAfterSeconds))
    .json({ success: false, code: 'RATE_LIMITED', retryAfterSeconds, message: typeof message === 'string' ? message : 'Please wait and try again.' })
}

export function _resetPaidLanesForTest() { lanes.clear(); generationHolds.clear() }
export function _paidLaneSizeForTest() { return lanes.size }
