/**
 * Durable report-job resume helpers (27 Dec 2026 night, Aditya: watchdog
 * restart par chal raha report ruk sakta hai — queue + checkpoint resume
 * chahiye taaki restart ke baad wahi report wapas resume ho, dobara paisa
 * na lage, dusre user ka process na atke).
 *
 * Sach pehle: freeze mein graceful shutdown possible nahi — event loop
 * atka hai, koi code chal hi nahi sakta, supervisor SIGKILL marta hai.
 * Isiliye safety teen cheezon se aati hai, graceful par nirbhar nahi:
 *  1. Lease/claim — ek job ek hi worker chala sakta hai (atomic Mongo
 *     claim). Deploy overlap ya watchdog refork mein dusra worker claim
 *     haar jata hai, paid lane dobara nahi chalti.
 *  2. Checkpoint — har finished paid lane Mongo mein save; resume par
 *     wahi result reuse, 0 LLM call us lane ke liye.
 *  3. Orphan sweep — lease expire hote hi job wapas queue mein, candidate
 *     tab band karke gaya ho tab bhi. Slow delivery theek hai, lost nahi.
 *
 * Pure helpers yahan hain taaki tod-phod zero-paid mock se proof ho;
 * routes/health/generation teeno yahi use karte hain (test-only nahi).
 */
import crypto from 'node:crypto'

function envInt(name, fallback, min = 1) {
  const v = Number.parseInt(process.env[name] || '', 10)
  return Number.isFinite(v) && v >= min ? v : fallback
}

// Ek process = ek worker id. Restart ke baad naya id, purana lease expire
// hone par hi naya worker claim kar sakta hai.
export const WORKER_ID = `${process.pid}-${crypto.randomBytes(4).toString('hex')}`
export const JOB_LEASE_MS = envInt('REPORT_JOB_LEASE_MS', 60_000, 10_000)
export const JOB_HEARTBEAT_MS = Math.max(5_000, Math.floor(JOB_LEASE_MS / 3))
export const JOB_MAX_ATTEMPTS = envInt('REPORT_JOB_MAX_ATTEMPTS', 6)
export const JOB_MAX_AGE_MS = envInt('REPORT_JOB_MAX_AGE_MS', 24 * 3600e3, 3600e3)

export function isLeaseLive(job, now = Date.now()) {
  const exp = (typeof job?.leaseExpiresAt === 'string' || job?.leaseExpiresAt instanceof Date) ? new Date(job.leaseExpiresAt).getTime() : 0 // Round73 array lease date coercion nahi
  return Number.isFinite(exp) && exp > now
}

/**
 * Atomic claim filter: job queued/running ho AUR (lease nahi hai, ya lease
 * expire ho chuka hai, ya lease isi worker ka hai). findOneAndUpdate ke
 * saath yehi filter do workers ko ek job par paid run karne se rokta hai.
 */
const s73 = (v) => (typeof v === 'string' ? v : '') // Round73 array job/worker id Mongo claim mein passthrough nahi (queue lane)
export function claimFilter(jobId, workerId = WORKER_ID, now = new Date()) {
  return {
    _id: s73(jobId),
    status: { $in: ['queued', 'running'] },
    $or: [
      { leaseExpiresAt: { $exists: false } },
      { leaseExpiresAt: null },
      { leaseExpiresAt: { $lte: now } },
      { workerId: s73(workerId) },
    ],
  }
}

export function claimUpdate(workerId = WORKER_ID, now = new Date(), leaseMs = JOB_LEASE_MS) {
  return {
    $set: {
      status: 'running',
      workerId: s73(workerId),
      heartbeatAt: now,
      leaseExpiresAt: new Date(now.getTime() + leaseMs),
      lastResumedAt: now,
    },
    $inc: { attempts: 1 },
  }
}

/**
 * Checkpoint sirf tab reuse ho jab woh isi profile (same answers) ka ho.
 * Legacy checkpoint (profileHash nahi) reuse hota hai — woh isi job ke
 * purane run ka hai. Hash mismatch = answers badle, purana paid result
 * naye profile par chipkana galat hoga, isiliye drop.
 */
export function filterCheckpoints(checkpoints, profileHash) {
  const out = {}
  if (!checkpoints || typeof checkpoints !== 'object') return out
  for (const [stage, saved] of Object.entries(checkpoints)) {
    if (!saved || saved.data == null) continue
    if (saved.profileHash && profileHash && saved.profileHash !== profileHash) continue
    out[stage] = saved
  }
  return out
}

/**
 * Checkpoint runner: finished lane reuse (0 paid call), naya result
 * turant persist (await) phir aage. Degraded/failed result checkpoint
 * NAHI hota (shouldCheckpoint predicate) — warna resume hamesha wahi
 * degraded result reuse karega aur transient failure kabhi theek nahi
 * hoga. Checkpoint save fail ho to lane result phir bhi use hota hai
 * (report rukna nahi chahiye), sirf resume par woh lane dobara chalegi.
 */
export function makeCheckpointRunner({ checkpoints = {}, onCheckpoint = null, log = console } = {}) {
  return async function runCheckpointed(stage, fn, shouldCheckpoint = null) {
    const saved = checkpoints[stage]
    if (saved && saved.data != null) {
      log.log?.(`[ReportGen] Checkpoint hit stage=${stage} — reusing finished lane, 0 LLM calls.`)
      return saved.data
    }
    const result = await fn()
    const worthSaving = result != null
      && (typeof shouldCheckpoint !== 'function' || shouldCheckpoint(result))
    if (worthSaving && typeof onCheckpoint === 'function') {
      try {
        await onCheckpoint(stage, result)
        checkpoints[stage] = { at: new Date().toISOString(), data: result }
      } catch (cpErr) {
        log.warn?.(`[ReportGen] Checkpoint save failed stage=${stage}:`, cpErr?.message || cpErr)
      }
    }
    return result
  }
}

/**
 * Stuck orphan ka faisla. Pehle health sweep har 15-min purane orphan ko
 * failed kar deta tha — candidate retry = naya paid run, checkpoint
 * bekaar. Ab: profile stored hai aur attempts bache hain to job resume
 * ke liye chhodo ('resume'); sirf tab fail karo jab resume possible hi
 * nahi (profile nahi / attempts khatm / bahut purana).
 */
export function stuckJobDecision(job, now = Date.now()) {
  if (!job || (job.status !== 'queued' && job.status !== 'running')) return 'ignore'
  if (isLeaseLive(job, now)) return 'wait' // koi worker abhi chala raha hai
  const createdAt = job.createdAt ? new Date(job.createdAt).getTime() : 0
  if (createdAt && now - createdAt > JOB_MAX_AGE_MS) return 'fail'
  if ((job.attempts || 0) >= JOB_MAX_ATTEMPTS) return 'fail'
  const hasProfile = job.hasProfile ?? (job.semanticProfile != null)
  if (!hasProfile) return 'fail'
  return 'resume'
}
