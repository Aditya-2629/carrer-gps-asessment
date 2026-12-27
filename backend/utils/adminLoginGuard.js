/**
 * Admin login brute-force protection (25 Dec 2026, Aditya ka decision:
 * 2FA/OTP NAHI — multiple log admin dekhte hain — lekin brute force
 * rukna chahiye).
 *
 * Pehle: koi limit nahi thi, jitni baar chaaho password try karo.
 * Ab teen alag hisaab, taaki asal users lock na hon:
 *
 * 1. Pair (IP + account): 5 galat try / 15 min -> lockout. Lockout
 *    har baar dugna: 1, 2, 4, 8… min, zyada se zyada 60 min.
 *    Time-bound hai, permanent kabhi nahi. Lockout mein sahi password
 *    bhi usi IP se nahi chalega (attacker wali IP hi rukti hai).
 * 2. Sirf IP (koi bhi account): 20 galat try / 15 min -> IP lockout,
 *    wahi exponential backoff. Ek IP se kai accounts par try rukta hai.
 * 3. Sirf account (saare IP): 20 galat try / 15 min -> hard lock NAHI,
 *    sirf slow mode (har jawab mein delay) + security error event.
 *    Wajah: attacker account ko lock karke asal admin ko bahar na kar
 *    sake — sahi user dusre IP se hamesha login kar sakta hai.
 *
 * Sahi password par pair + account + IP counter reset (25 Dec fix:
 * office/shared IP par 19 galat try ke baad sahi login + 1 typo par
 * asal admin 429 kha raha tha). Brute force kamzor nahi hota: reset
 * sirf sahi password par hota hai — jiske paas sahi password hai wo
 * waise hi andar hai; bina success ke pair 5 / IP 20 wala lock
 * pehle jaisa hi lagta hai aur reset ke baad phir se arm ho jata hai.
 * Har galat jawab generic hai ("Invalid admin credentials.") — email
 * sahi hai ya password galat, ye kabhi pata nahi chalta. Galat try
 * par badhta delay bhi hai (timing se bhi kuch leak nahi).
 *
 * Locked halat mein har attempt DB write NAHI karta (25 Dec fix):
 * lock lagne wala fail pehle hi record hota hai; uske baad locked
 * attempts sirf har 60s mein ek baar record hote hain (beech wale
 * gin kar suppressedAttempts meta mein jate hain) — hammering se
 * pool-15 par write load nahi padega.
 *
 * Har failed attempt error tracking mein jata hai (step 'security',
 * meta mein sirf IP + counts — password/email kabhi store nahi).
 *
 * Note: counters in-memory hain (ek instance). Multiple instances
 * hon to har instance ka apna hisaab hoga — tab bhi brute force
 * bahut slow ho jata hai; DB-backed counters future ka kaam hai.
 */
import crypto from 'crypto'
import { recordError } from '../services/errorTracking.js'

export const ADMIN_LOGIN_LIMITS = {
  windowMs: 15 * 60 * 1000,
  pairMaxFails: 5,        // IP+account
  ipMaxFails: 20,         // sirf IP, koi bhi account
  accountSlowFails: 20,   // sirf account -> slow mode, hard lock nahi
  baseLockMs: 60 * 1000,  // pehla lockout 1 min
  maxLockMs: 60 * 60 * 1000,
  accountSlowDelayMs: 2000,
  // Locked attempts ka error-record throttle (DB write coalesce).
  lockedRecordThrottleMs: 60 * 1000,
}

const GENERIC_FAIL = 'Invalid admin credentials.'
const GENERIC_LOCKED = 'Too many login attempts. Please try again later.'

const accountKeyOf = (email) =>
  crypto.createHash('sha256').update(String(email || '').trim().toLowerCase()).digest('hex').slice(0, 24)

export function createAdminLoginGuard({
  now = () => Date.now(),
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  recordErrorFn = recordError,
  limits = ADMIN_LOGIN_LIMITS,
} = {}) {
  // key -> { fails: number[] (timestamps), lockUntil, lockCount }
  const buckets = new Map()
  const bucket = (key) => {
    let b = buckets.get(key)
    if (!b) { b = { fails: [], lockUntil: 0, lockCount: 0 }; buckets.set(key, b) }
    return b
  }
  const prune = (b, t) => { b.fails = b.fails.filter((ts) => t - ts < limits.windowMs) }
  const lockMsFor = (lockCount) =>
    Math.min(limits.maxLockMs, limits.baseLockMs * 2 ** lockCount)

  function maybeLock(b, maxFails, t) {
    prune(b, t)
    if (b.fails.length >= maxFails && b.lockUntil <= t) {
      b.lockUntil = t + lockMsFor(b.lockCount)
      b.lockCount += 1
      b.fails = []
      return true
    }
    return false
  }

  // Beech-beech mein purane buckets saaf — Map bina wajah nahi badhega.
  function sweep(t) {
    if (buckets.size < 1000) return
    for (const [k, b] of buckets) {
      prune(b, t)
      if (!b.fails.length && b.lockUntil <= t) buckets.delete(k)
    }
  }

  /**
   * verify(email, password) -> token | null (adminAuth.adminLogin).
   * Return: { ok, token?, status, message?, retryAfterSeconds? }
   */
  async function attempt({ ip, email, password, verify }) {
    const t = now()
    sweep(t)
    const safeIp = String(ip || 'unknown').split(',')[0].trim() || 'unknown'
    const acct = accountKeyOf(email)
    const pair = bucket(`pair:${safeIp}:${acct}`)
    const ipB = bucket(`ip:${safeIp}`)
    const acctB = bucket(`acct:${acct}`)

    const lockedUntil = Math.max(pair.lockUntil, ipB.lockUntil)
    if (lockedUntil > t) {
      const retryAfterSeconds = Math.ceil((lockedUntil - t) / 1000)
      // DB write coalesce: har locked attempt record nahi hota, sirf
      // throttle window mein ek baar (beech wale gine jate hain).
      // Lock lagne wala fail pehle hi ADMIN_LOGIN_LOCKED record kar
      // chuka hai, isliye pehla locked attempt bhi yahan ruk sakta hai.
      const throttleMs = limits.lockedRecordThrottleMs ?? 60 * 1000
      const lastRecorded = pair.lastLockedRecordAt || ipB.lastLockedRecordAt || 0
      if (t - lastRecorded >= throttleMs) {
        const suppressedAttempts = (pair.suppressedLockedAttempts || 0)
          + (ipB.suppressedLockedAttempts || 0)
        pair.lastLockedRecordAt = t; ipB.lastLockedRecordAt = t
        pair.suppressedLockedAttempts = 0; ipB.suppressedLockedAttempts = 0
        void recordErrorFn({
          step: 'security', code: 'ADMIN_LOGIN_LOCKED',
          message: 'Admin login attempt while locked out',
          meta: { ip: safeIp, retryAfterSeconds, suppressedAttempts },
        })
      } else {
        pair.suppressedLockedAttempts = (pair.suppressedLockedAttempts || 0) + 1
      }
      return { ok: false, status: 429, message: GENERIC_LOCKED, retryAfterSeconds }
    }

    const token = verify(email, password)

    if (token) {
      // Sahi password: pair + account + IP teeno reset. Office/shared
      // IP trap band: 19 galat + sahi login + 1 typo par asal admin
      // 429 nahi khayega. Reset sirf success par hai, isliye bina
      // sahi password wala attacker isse kuch nahi paata.
      pair.fails = []; pair.lockUntil = 0; pair.lockCount = 0
      acctB.fails = []; acctB.lockCount = 0
      ipB.fails = []; ipB.lockUntil = 0; ipB.lockCount = 0
      return { ok: true, status: 200, token }
    }

    for (const b of [pair, ipB, acctB]) { prune(b, t); b.fails.push(t) }
    const pairLocked = maybeLock(pair, limits.pairMaxFails, t)
    const ipLocked = maybeLock(ipB, limits.ipMaxFails, t)
    const accountSlow = acctB.fails.length >= limits.accountSlowFails

    void recordErrorFn({
      step: 'security',
      code: pairLocked || ipLocked ? 'ADMIN_LOGIN_LOCKED' : 'ADMIN_LOGIN_FAILED',
      message: 'Admin login failed (wrong credentials)',
      meta: {
        ip: safeIp,
        pairFailsInWindow: pair.fails.length,
        ipFailsInWindow: ipB.fails.length,
        accountFailsInWindow: acctB.fails.length,
        locked: Boolean(pairLocked || ipLocked),
        accountSlowMode: accountSlow,
      },
    })
    // Lock-transition record ho gaya — ab locked attempts throttle
    // window tak DB write nahi karenge (upar wala coalesce).
    if (pairLocked || ipLocked) {
      pair.lastLockedRecordAt = t; ipB.lastLockedRecordAt = t
    }

    // Badhta delay: 3rd fail se 0.5s, 1s, 2s… cap 5s. Account slow
    // mode mein kam se kam accountSlowDelayMs. Sahi user ko ek-do
    // galti par delay mehsoos bhi nahi hoga.
    const pairFails = pairLocked ? limits.pairMaxFails : pair.fails.length
    let delayMs = pairFails >= 3 ? Math.min(5000, 500 * 2 ** (pairFails - 3)) : 0
    if (accountSlow) delayMs = Math.max(delayMs, limits.accountSlowDelayMs)
    if (delayMs > 0) await sleep(delayMs)

    if (pairLocked || ipLocked) {
      const retryAfterSeconds = Math.ceil((Math.max(pair.lockUntil, ipB.lockUntil) - now()) / 1000)
      return { ok: false, status: 429, message: GENERIC_LOCKED, retryAfterSeconds }
    }
    return { ok: false, status: 401, message: GENERIC_FAIL }
  }

  return { attempt, _buckets: buckets }
}

export const adminLoginGuard = createAdminLoginGuard()
export default adminLoginGuard
