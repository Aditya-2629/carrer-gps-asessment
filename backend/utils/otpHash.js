/**
 * OTP storage hash (Round8): pehle OTP plaintext DB mein tha — DB leak =
 * kisi ka bhi report unlock. Ab HMAC-SHA256 (email-bound) store hota hai.
 * Secret: OTP_PEPPER ya USER/ADMIN session secret; kuch na ho to per-process
 * random (restart par pending OTP invalid — 10-min code ke liye theek,
 * plaintext se behtar). Legacy plaintext codes deploy ke baad bhi ek baar
 * verify ho jaate hain (in-flight candidate drop na ho), naye hashed hain.
 */
import crypto from 'node:crypto'

const ephemeral = crypto.randomBytes(32).toString('hex')
const secret = () =>
  process.env.OTP_PEPPER ||
  process.env.USER_SESSION_SECRET ||
  process.env.ADMIN_SESSION_SECRET ||
  ephemeral

// Round70: array email/otp String() coercion se asal OTP hash ban jaata tha
// (['a@b.com']+['123456'] = asal hash, type-confusion). Sirf asal string.
const s70 = (v) => (typeof v === 'string' ? v : '')
export function hashOtp(email, otp) {
  const mac = crypto
    .createHmac('sha256', secret())
    .update(`${s70(email).toLowerCase().trim()}:${s70(otp)}`)
    .digest('hex')
  return `hmac256:${mac}`
}

function timingSafeEqual(a, b) {
  const ba = Buffer.from(String(a || ''))
  const bb = Buffer.from(String(b || ''))
  return ba.length === bb.length && ba.length > 0 && crypto.timingSafeEqual(ba, bb)
}

export function otpMatches(email, candidateOtp, stored) {
  if (!candidateOtp || !stored || typeof candidateOtp !== 'string' || typeof stored !== 'string') return false
  if (stored.startsWith('hmac256:')) {
    return timingSafeEqual(hashOtp(email, candidateOtp), stored)
  }
  // Legacy plaintext (deploy se pehle issue hua code).
  return timingSafeEqual(candidateOtp, stored)
}

/**
 * Per-email verify attempt cap (Round8): pehle sirf per-IP 10/15min tha —
 * distributed IPs se 6-digit code brute-force ho sakta tha. Ab email par
 * bhi cap: 8 galat / 10 min, phir honest countdown ke saath 429.
 * Sahi code par counter reset — typo wala candidate lock nahi hota
 * jab tak 8 galti na kare.
 */
export const OTP_VERIFY_MAX_FAILS = 8
export const OTP_VERIFY_WINDOW_MS = 10 * 60_000
const failsByEmail = new Map()

export function otpVerifyGate(email, now = Date.now()) {
  const key = s70(email).toLowerCase().trim()
  // Round44: future fail timestamp retryAfter saalon ka (31,536,600s
  // proven) — clamp now par, zyada se zyada asal 10-min window.
  const fresh = (failsByEmail.get(key) || [])
    .map((t) => Math.min(t, now))
    .filter((t) => now - t < OTP_VERIFY_WINDOW_MS)
  if (fresh.length) failsByEmail.set(key, fresh)
  else failsByEmail.delete(key)
  if (fresh.length >= OTP_VERIFY_MAX_FAILS) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((OTP_VERIFY_WINDOW_MS - (now - fresh[0])) / 1000)),
    }
  }
  return { allowed: true }
}

export function recordOtpVerifyFail(email, now = Date.now()) {
  const key = s70(email).toLowerCase().trim()
  const list = (failsByEmail.get(key) || [])
    .map((t) => Math.min(t, now))
    .filter((t) => now - t < OTP_VERIFY_WINDOW_MS)
  list.push(now)
  failsByEmail.set(key, list)
  if (failsByEmail.size > 5000) {
    for (const [k, v] of failsByEmail) {
      if (!v.some((t) => now - t < OTP_VERIFY_WINDOW_MS)) failsByEmail.delete(k)
    }
  }
  return list.length
}

export function clearOtpVerifyFails(email) {
  failsByEmail.delete(s70(email).toLowerCase().trim())
}

export function _resetOtpVerifyForTest() { failsByEmail.clear() }
