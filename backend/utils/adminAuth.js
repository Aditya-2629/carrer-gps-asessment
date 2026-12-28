/**
 * Admin authentication — Zero-dependency HMAC session tokens & API Key Authentication.
 *
 * Credentials come from env (ADMIN_EMAIL / ADMIN_PASSWORD / ADMIN_API_KEY);
 * Tokens are `base64url(payload).hmac` with an expiry, verified with timing-safe comparison.
 */

import crypto from 'crypto'

// Round8 fail-closed: default credentials/secret sirf explicit
// development/test mein. NODE_ENV unset/staging par pehle known default
// password chal jaata tha — ab env na ho to login band, khula nahi.
const isDev = () => ['development', 'test'].includes(process.env.NODE_ENV)

const getSessionSecret = () => {
  if (!process.env.ADMIN_SESSION_SECRET && !isDev()) {
    throw new Error('ADMIN_SESSION_SECRET environment variable must be set outside development.')
  }
  return process.env.ADMIN_SESSION_SECRET || 'crafture-admin-dev-secret-change-me'
}

const getAdminEmail = () => {
  if (!process.env.ADMIN_EMAIL && !isDev()) {
    throw new Error('ADMIN_EMAIL environment variable must be set outside development.')
  }
  return (process.env.ADMIN_EMAIL || 'inspiracustomer@gmail.com').toLowerCase()
}

const getAdminPassword = () => {
  if (!process.env.ADMIN_PASSWORD && !isDev()) {
    throw new Error('ADMIN_PASSWORD environment variable must be set outside development.')
  }
  return process.env.ADMIN_PASSWORD || 'crafture-admin-2026'
}

const TOKEN_TTL_MS = 24 * 60 * 60 * 1000

const sign = (data) => crypto.createHmac('sha256', getSessionSecret()).update(data).digest('base64url')

const timingSafeEqual = (a, b) => {
  if (!a || !b) return false
  const bufA = Buffer.from(String(a))
  const bufB = Buffer.from(String(b))
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

/**
 * Verifies admin credentials; returns a session token or null.
 */
export function adminLogin(email, password) {
  try { getAdminEmail(); getAdminPassword(); getSessionSecret() } catch { return null }
  // Round18: object/array email-password par .trim crash = 500 (401 hona chahiye tha)
  const emailOk = timingSafeEqual(typeof email === 'string' ? email.trim().toLowerCase().slice(0, 254) : '', getAdminEmail())
  const passOk = timingSafeEqual(typeof password === 'string' ? password.slice(0, 512) : '', getAdminPassword())
  if (!emailOk || !passOk) return null

  const payload = { role: 'admin', email: getAdminEmail(), exp: Date.now() + TOKEN_TTL_MS }
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  return `${body}.${sign(body)}`
}

/**
 * Verifies a session token. Returns { valid, email }.
 */
export function verifyAdminToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return { valid: false }
  const parts = token.split('.')
  if (parts.length !== 2) return { valid: false } // Round30: body.sig.extra canonical nahi
  const [body, sig] = parts
  if (!body || !sig) return { valid: false }

  let expected
  try { expected = sign(body) } catch { return { valid: false } }
  if (!timingSafeEqual(sig, expected)) return { valid: false }

  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'))
    if (!Number.isFinite(payload.exp) || payload.exp < Date.now()) return { valid: false } // Round30 exp sirf number
    // Role check is mandatory: user session tokens share this exact
    // base64url(payload).hmac format, and when USER_SESSION_SECRET is not
    // set they are signed with ADMIN_SESSION_SECRET (userAuth fallback).
    // Without this check every OTP-verified candidate token verified as an
    // admin token — userSessionGuard then set isAdmin without userId and
    // coupon redeem always failed 401 (27 Dec 2026 production bug), and a
    // candidate token could pass adminGuard.
    if (payload.role !== 'admin') return { valid: false }
    return { valid: true, email: payload.email }
  } catch (_e) {
    return { valid: false }
  }
}

/**
 * Express guard — accepts:
 * 1. `x-admin-api-key` header (matched against process.env.ADMIN_API_KEY via timingSafeEqual)
 * 2. Authorization: Bearer <token> or x-admin-token
 */
export function adminGuard(req, res, next) {
  // 1. Check API Key header for external headless admin panels / microservices
  const apiKeyHeader = req.headers['x-admin-api-key'] || req.headers['x-api-key']
  const envApiKey = process.env.ADMIN_API_KEY

  if (apiKeyHeader && envApiKey) {
    if (timingSafeEqual(apiKeyHeader, envApiKey)) {
      req.adminAuthType = 'api_key'
      return next()
    }
  }

  // 2. Check Session Token
  const header = req.headers.authorization || ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : req.headers['x-admin-token']
  const { valid, email } = verifyAdminToken(token)

  if (valid) {
    req.adminAuthType = 'bearer_token'
    req.adminEmail = email
    return next()
  }

  return res.status(401).json({ success: false, message: 'Admin authentication required.' })
}

// 28 Dec: admin preview link candidate domain par khulta hai, admin
// token wahan hota hi nahi — bare ?userId= par candidate ka stale
// token/store jeet jaata tha, fully-unlocked report preview mein
// locked dikhta tha. Short-lived signed preview token sirf usi
// candidate ki read-only report ke liye.
const PREVIEW_TTL_MS = 15 * 60 * 1000
export function generatePreviewToken(userId) {
  if (!userId) return null
  const exp = Date.now() + PREVIEW_TTL_MS
  const body = Buffer.from(JSON.stringify({ role: 'preview', userId: String(userId), exp })).toString('base64url')
  return { token: `${body}.${sign(body)}`, expiresAt: new Date(exp).toISOString() }
}
export function verifyPreviewToken(token) {
  if (!token || typeof token !== 'string') return { valid: false }
  const parts = token.split('.')
  if (parts.length !== 2) return { valid: false }
  const [body, sig] = parts
  let expected
  try { expected = sign(body) } catch { return { valid: false } }
  if (!timingSafeEqual(sig, expected)) return { valid: false }
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'))
    if (payload.role !== 'preview' || !payload.userId) return { valid: false }
    if (!Number.isFinite(payload.exp) || payload.exp < Date.now()) return { valid: false }
    return { valid: true, userId: String(payload.userId) }
  } catch { return { valid: false } }
}

export default { adminLogin, verifyAdminToken, adminGuard, generatePreviewToken, verifyPreviewToken }
