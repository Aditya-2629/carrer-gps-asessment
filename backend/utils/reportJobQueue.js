/**
 * Report-job FIFO queue + semaphore (25 Dec 2026 concurrency fix).
 *
 * Before: processJob was fire-and-forget — 100 (or 1000) jobs all started
 * immediately, then died on the LLM queue (4/provider, depth 50, 30 s wait)
 * as queue-rejection failures the candidate saw as a failed report.
 *
 * Now: at most REPORT_JOB_CONCURRENCY jobs run at once (default 4, matching
 * the OpenRouter LLM-queue concurrency — raise only after staging load
 * test), the rest wait FIFO with a candidate-visible position, and only a
 * full waiting queue (REPORT_JOB_QUEUE_DEPTH, default 100) rejects, with a
 * Retry-After estimate instead of a silent failure.
 *
 * Single-instance in-memory (same architecture as the event bus / guard).
 * Multi-instance scale-out needs Redis/DB queue — see staging notes.
 */

function envInt(name, fallback, min = 1) {
  const v = Number.parseInt(process.env[name] || '', 10)
  return Number.isFinite(v) && v >= min ? v : fallback
}

export class ReportJobQueue {
  constructor({
    concurrency = envInt('REPORT_JOB_CONCURRENCY', 1),
    maxWaiting = envInt('REPORT_JOB_QUEUE_DEPTH', 100),
    // Rough per-job wall time used ONLY for the Retry-After estimate.
    estJobSeconds = envInt('REPORT_JOB_EST_SECONDS', 90),
    onPosition = null,
  } = {}) {
    // Round45: NaN concurrency par pump kabhi chalta hi nahi tha
    // (running.size < NaN = false) — candidate hamesha waiting mein.
    const sane = (v, fb, min) => (Number.isFinite(v) && v >= min ? Math.floor(v) : fb)
    this.concurrency = sane(concurrency, 1, 1)
    this.maxWaiting = sane(maxWaiting, 100, 0)
    this.estJobSeconds = sane(estJobSeconds, 90, 1)
    this.onPosition = onPosition
    this.running = new Set()
    this.runningSince = new Map() // jobId -> start ts (stuck detection)
    this.waiting = [] // FIFO [{ jobId, run, resolve, reject }]
    this.stopped = false // graceful shutdown: no new pumps, DB keeps jobs queued
    this.metrics = { enqueued: 0, completed: 0, failed: 0, rejectedFull: 0, droppedOnStop: 0, duplicateCompleted: 0 }
    this.completedIds = new Map() // round5: tombstone, completed job re-enqueue = double-bill risk
  }

  /** 0 = running now, 1..n = waiting position, -1 = not in queue. */
  positionOf(jobId) {
    if (this.running.has(jobId)) return 0
    const idx = this.waiting.findIndex((w) => w.jobId === jobId)
    return idx === -1 ? -1 : idx + 1
  }

  stats(now = Date.now()) {
    const ages = [...this.runningSince.values()].map((ts) => Math.max(0, now - ts))
    return {
      concurrency: this.concurrency,
      running: this.running.size,
      waiting: this.waiting.length,
      maxWaiting: this.maxWaiting,
      // How long the oldest running job has been running — the health
      // check tells "stuck or not" from this.
      oldestRunningAgeMs: ages.length ? Math.max(...ages) : 0,
      metrics: { ...this.metrics },
    }
  }

  /** jobIds running for longer than the threshold (stuck candidates). */
  stuckRunningIds(stuckMs, now = Date.now()) {
    return [...this.runningSince.entries()]
      .filter(([, ts]) => now - ts > stuckMs)
      .map(([jobId]) => jobId)
  }

  retryAfterSeconds() {
    const waves = Math.ceil((this.waiting.length + 1) / this.concurrency)
    return Math.max(30, waves * this.estJobSeconds)
  }

  // Round8 honest waiting: position ke saath sach wala andaaz wait bhi.
  // "starts soon" position 100 par jhooth tha (~37 min). Estimate hai,
  // labelled — frontend "about X min" dikhata hai, guarantee nahi.
  estimatedWaitSeconds(position) {
    if (!position || position <= 0) return 0
    const waves = Math.ceil(position / this.concurrency)
    return waves * this.estJobSeconds
  }

  /**
   * Enqueue a job. Resolves { accepted:true, position } immediately when
   * admitted (position 0 = starts now); { accepted:false, retryAfterSeconds }
   * when the waiting queue is full. The job itself runs async via run().
   */
  /** Graceful shutdown: running jobs finish/release, waiting jobs stay
   *  queued in Mongo and the next boot's orphan sweep re-queues them. */
  stop() {
    this.stopped = true
    // Round5: waiting entries stranded in-memory reported position forever
    // in the dying process; DB orphan sweep owns them now, drop local copies.
    this.metrics.droppedOnStop += this.waiting.length
    this.waiting = []
  }

  enqueue(jobId, run) {
    if (this.stopped) {
      return { accepted: false, retryAfterSeconds: 30, shuttingDown: true }
    }
    if (this.positionOf(jobId) !== -1) {
      return { accepted: true, position: this.positionOf(jobId), duplicate: true }
    }
    const doneAt = this.completedIds.get(jobId)
    if (doneAt && Date.now() - doneAt < 10 * 60 * 1000) {
      this.metrics.duplicateCompleted++
      return { accepted: true, position: -1, duplicate: true, alreadyCompleted: true }
    }
    if (this.running.size >= this.concurrency && this.waiting.length >= this.maxWaiting) {
      this.metrics.rejectedFull++
      return { accepted: false, retryAfterSeconds: this.retryAfterSeconds() }
    }
    this.metrics.enqueued++
    const entry = { jobId, run }
    this.waiting.push(entry)
    const position = this.waiting.length // 1-based before pump
    this.pump()
    this.notifyPositions()
    const nowPosition = this.positionOf(jobId)
    const finalPosition = nowPosition === -1 ? position : nowPosition
    return { accepted: true, position: finalPosition, estimatedWaitSeconds: this.estimatedWaitSeconds(finalPosition) }
  }

  notifyPositions() {
    if (!this.onPosition) return
    this.waiting.forEach((w, i) => {
      try { this.onPosition(w.jobId, i + 1) } catch (_e) { /* listener gone */ }
    })
  }

  pump() {
    if (this.stopped) return
    while (this.running.size < this.concurrency && this.waiting.length > 0) {
      const entry = this.waiting.shift()
      this.running.add(entry.jobId)
      this.runningSince.set(entry.jobId, Date.now())
      // Notify remaining waiters their position moved up.
      this.notifyPositions()
      Promise.resolve()
        .then(() => entry.run())
        .then(() => { this.metrics.completed++; this.completedIds.set(entry.jobId, Date.now()); if (this.completedIds.size > 500) this.completedIds.delete(this.completedIds.keys().next().value) })
        .catch(() => { this.metrics.failed++ })
        .finally(() => {
          this.running.delete(entry.jobId)
          this.runningSince.delete(entry.jobId)
          this.pump()
        })
    }
  }
}

export const reportJobQueue = new ReportJobQueue()
export default reportJobQueue
