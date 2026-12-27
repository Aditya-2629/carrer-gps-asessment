/**
 * Admin login brute-force protection (25 Dec 2026, Aditya's decision:
 * NO 2FA/OTP — multiple people see admin — but brute force
 * must stop).
 *
 * Before: there was no limit; try the password as many times as you like.
 * Now three separate counts, so real users do not get locked:
 *
 * 1. Pair (IP + account): 5 wrong tries / 15 min -> lockout. The lockout
 *    doubles every time: 1, 2, 4, 8… min, at most 60 min.
 *    It is time-bound, never permanent. In lockout, even the correct password
 *    will not work from that same IP (only the attacker's IP is stopped).
 * 2. IP only (any account): 20 wrong tries / 15 min -> IP lockout,
 *    the same exponential backoff. Tries on many accounts from one IP stop.
 * 3. Account only (all IPs): 20 wrong tries / 15 min -> NO hard lock,
 *    only slow mode (a delay in every answer) + a security error event.
 *    Reason: an attacker must not lock the account and keep the real admin out
 *    — the correct user can always log in from another IP.
 *
 * On the correct password, pair + account + IP counters reset (25 Dec fix:
 * on an office/shared IP, after 19 wrong tries, a correct login + 1 typo was giving
 * the real admin a 429). Brute force does not get weak: the reset
 * happens only on the correct password — whoever has the correct password is
 * inside anyway; without success, the pair 5 / IP 20 lock
 * applies as before and re-arms after the reset.
 * Every wrong answer is generic ("Invalid admin credentials.") — whether the email
 * is correct or the password is wrong is never known. On a wrong try
 * there is also a rising delay (nothing leaks from timing either).
 *
 * In the locked state, every attempt does NOT do a DB write (25 Dec fix):
 * the fail that applies the lock is already recorded first; after that, locked
 * attempts are recorded only once every 60s (the ones in between
 * are counted and go into suppressedAttempts meta) — hammering will not put
 * write load on pool-15.
 *
 * Every failed attempt goes into error tracking (step 'security',
 * only IP + counts in meta — password/email are never stored).
 *
 * Note: counters are in-memory (one instance). If there are multiple instances,
 * every instance will have its own count — even then brute force
 * becomes very slow; DB-backed counters are future work.
 */
import crypto from 'crypto'
import { recordError } from '../services/errorTracking.js'

export const ADMIN_LOGIN_LIMITS = {
  windowMs: 15 * 60 * 1000,
  pairMaxFails: 5,        // IP+account
  ipMaxFails: 20,         // IP only, any account
  accountSlowFails: 20,   // account only -> slow mode, no hard lock
  baseLockMs: 60 * 1000,  // first lockout 1 min
  maxLockMs: 60 * 60 * 1000,
  accountSlowDelayMs: 2000,
  // The error-record throttle for locked attempts (DB write coalesce).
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

  // Clean old buckets from time to time — the Map will not grow without reason.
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
      // DB write coalesce: every locked attempt is not recorded, only
      // once in the throttle window (the ones in between are counted).
      // The fail that applied the lock has already recorded ADMIN_LOGIN_LOCKED,
      // so even the first locked attempt can stop here.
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
      // Correct password: pair + account + IP all three reset. The office/shared
      // IP trap is off: on 19 wrong + a correct login + 1 typo, the real admin
      // will not get a 429. The reset is only on success, so an attacker without
      // the correct password gets nothing from this.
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
    // The lock-transition is recorded — now locked attempts will not do a DB write
    // until the throttle window (the coalesce above).
    if (pairLocked || ipLocked) {
      pair.lastLockedRecordAt = t; ipB.lastLockedRecordAt = t
    }

    // Rising delay: from the 3rd fail, 0.5s, 1s, 2s… cap 5s. In account slow
    // mode, at least accountSlowDelayMs. The correct user will not even feel
    // a delay on one or two mistakes.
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
