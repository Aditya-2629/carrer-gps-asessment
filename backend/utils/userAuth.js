/**
 * Zero-dependency HMAC user session authentication & IDOR defense.
 * Issues and validates 24h session tokens bound to user._id.
 */
import crypto from 'crypto'
import { verifyAdminToken, verifyPreviewToken } from './adminAuth.js'

const isDev = process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test'
const devEphemeralSecret = isDev ? crypto.randomBytes(32).toString('hex') : ''

const getUserSessionSecret = () => {
  return (
    process.env.USER_SESSION_SECRET ||
    process.env.ADMIN_SESSION_SECRET ||
    (isDev ? devEphemeralSecret : '') // Team5 S08: hardcoded dev secret hata
  )
}

const TOKEN_TTL_MS = 24 * 60 * 60 * 1000 // 24 hours

const sign = (data) => {
  const secret = getUserSessionSecret()
  if (!secret) throw new Error('USER_SESSION_SECRET must be configured in production.')
  return crypto.createHmac('sha256', secret).update(data).digest('base64url')
}

const timingSafeEqual = (a, b) => {
  if (!a || !b) return false
  const bufA = Buffer.from(String(a))
  const bufB = Buffer.from(String(b))
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

export function generateUserToken(userId) {
  if (!userId) return null
  const payload = {
    userId: String(userId),
    exp: Date.now() + TOKEN_TTL_MS,
  }
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  return `${body}.${sign(body)}`
}

export function verifyUserToken(token) {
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
    // An admin token must never act as a user token (same format, and the
    // secret falls back to ADMIN_SESSION_SECRET when USER_SESSION_SECRET
    // is unset): require a userId and reject the admin role outright.
    if (!payload.userId || payload.role === 'admin') return { valid: false }
    return { valid: true, userId: payload.userId }
  } catch (_e) {
    return { valid: false }
  }
}

/**
 * Express Guard to prevent IDOR and unauthenticated access.
 * Allows Admin tokens (API key / Bearer) or valid User session tokens.
 */
export async function userSessionGuard(req, res, next) {
  // 1. Admin bypass (API Key or Admin session token)
  const apiKeyHeader = req.headers['x-admin-api-key'] || req.headers['x-api-key']
  const envApiKey = process.env.ADMIN_API_KEY
  if (apiKeyHeader && envApiKey) {
    const bufA = Buffer.from(String(apiKeyHeader))
    const bufB = Buffer.from(String(envApiKey))
    if (bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB)) {
      req.isAdmin = true
      return next()
    }
  }

  // Admin preview token: SIRF GET report read. Generation/coupon/chat
  // par kabhi nahi — preview dekhna paid kaam trigger nahi karega.
  const preview = verifyPreviewToken(req.headers['x-preview-token'])
  if (preview.valid && req.method === 'GET' && /^\/report(\/[A-Za-z0-9_-]+)?$/.test(req.path || '')) {
    req.isPreview = true
    req.userId = preview.userId
    const target = req.params?.userId || req.query?.userId
    if (target && String(target) !== String(preview.userId)) {
      return res.status(403).json({ success: false, message: 'Forbidden: preview link is for a different report.' })
    }
    return next()
  }

  const authHeader = req.headers.authorization || ''
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null

  // 2. User session token check FIRST (Bearer header or x-user-token;
  // Team5 S09: token not in a query-param (log leak) — header only).
  // Order matters: user and admin tokens share one format and, when
  // USER_SESSION_SECRET is unset, one secret. Checking admin first
  // misclassified every verified candidate as admin (isAdmin set, userId
  // never set), so coupon redeem — the one route that trusts only
  // req.userId — always returned 401 (27 Dec 2026 production bug).
  const userToken = bearerToken || req.headers['x-user-token']
  const { valid: userValid, userId } = userToken
    ? verifyUserToken(userToken)
    : { valid: false, userId: null }

  if (!userValid || !userId) {
    // 3. Admin session token fallback (role-checked in verifyAdminToken).
    const adminToken = bearerToken || req.headers['x-admin-token']
    if (adminToken && verifyAdminToken(adminToken).valid) {
      req.isAdmin = true
      return next()
    }
    if (!userToken) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required. Please verify your email via OTP.',
      })
    }
    return res.status(401).json({
      success: false,
      message: 'Session token invalid or expired. Please verify your email via OTP.',
    })
  }

  req.userId = userId

  // 4. IDOR Prevention: If a target userId is in params, body, or query, enforce match
  const targetUserId = req.params?.userId || req.body?.userId || req.query?.userId
  if (targetUserId && String(targetUserId) !== String(userId)) {
    return res.status(403).json({
      success: false,
      message: 'Forbidden: You do not have permission to access this resource.',
    })
  }

  return next()
}

export default { generateUserToken, verifyUserToken, userSessionGuard }
