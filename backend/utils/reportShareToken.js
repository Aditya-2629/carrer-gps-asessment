/**
 * Report share token — unguessable capability for the shareable report link.
 *
 * The report URL used to be /report/<userObjectId> with no authorization at
 * all: anyone who obtained another candidate's user id could read that
 * candidate's full report and PDF. The share link is a real product flow
 * (admin delivery email / WhatsApp), so instead of locking it to a login
 * session we make the link itself a capability: a 192-bit random token
 * that only travels in the link sent to the candidate.
 *
 * Storage: only the SHA-256 HASH of the token is persisted
 * (reportShareTokenHash), with a 90-day expiry
 * (reportShareTokenExpiresAt). The plaintext exists only transiently on
 * the in-memory user object (_reportShareTokenPlaintext) at link-build
 * time. Because the plaintext cannot be recovered from the hash, every
 * delivery/preview that needs a link ROTATES the token: the newest link
 * works, older links stop working. That is deliberate lifecycle hygiene.
 *
 * A request to the public report endpoints is authorized when ANY of:
 *   1. ?t=<share token> hashes to the owner's stored hash (not expired), or
 *   2. a valid user session token belongs to the report owner, or
 *   3. a valid admin token / admin API key is presented.
 */

import crypto from 'crypto'
import { verifyUserToken } from './userAuth.js'
import { verifyAdminToken } from './adminAuth.js'

export const REPORT_SHARE_TOKEN_TTL_MS = 90 * 24 * 60 * 60 * 1000

export function generateReportShareToken() {
  return crypto.randomBytes(24).toString('hex') // 192 bits, 48 hex chars
}

export function hashReportShareToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex')
}

/**
 * Sets a fresh token on the user object (hash + expiry persisted fields,
 * plaintext transient). Does not save. Returns the plaintext.
 */
export function rotateReportShareToken(user) {
  if (!user || typeof user !== 'object') return null
  const token = generateReportShareToken()
  user.reportShareTokenHash = hashReportShareToken(token)
  user.reportShareTokenExpiresAt = new Date(Date.now() + REPORT_SHARE_TOKEN_TTL_MS)
  user.reportShareToken = null // legacy plaintext field: never written again
  user._reportShareTokenPlaintext = token
  return token
}

/**
 * Ensures a usable share link can be built for this user: rotates when the
 * plaintext is not in memory (normal DB-loaded case), when expired, or
 * when only a legacy plaintext token exists. Persists via save() when the
 * document supports it and THROWS on save failure — sending a link that
 * will 403 is worse than failing the delivery loudly.
 */
export async function ensureReportShareToken(user) {
  if (!user || typeof user !== 'object') return null
  const expiresAt = user.reportShareTokenExpiresAt
    ? new Date(user.reportShareTokenExpiresAt).getTime()
    : null
  const hasUsablePlaintext =
    typeof user._reportShareTokenPlaintext === 'string' &&
    user._reportShareTokenPlaintext.length >= 32 &&
    typeof user.reportShareTokenHash === 'string' &&
    expiresAt != null &&
    expiresAt > Date.now()
  if (hasUsablePlaintext) return user._reportShareTokenPlaintext

  const token = rotateReportShareToken(user)
  if (typeof user.save === 'function') {
    await user.save() // throws on failure: caller must not send a dead link
  }
  return token
}

export function buildReportShareUrl(frontendBase, user) {
  const base = String(frontendBase || '').replace(/\/+$/, '')
  const id = user?._id || user?.id || ''
  const token = typeof user?._reportShareTokenPlaintext === 'string'
    ? user._reportShareTokenPlaintext
    : ''
  return token ? `${base}/report/${id}?t=${token}` : `${base}/report/${id}`
}

function timingSafeStringEqual(a, b) {
  if (!a || !b) return false
  const bufA = Buffer.from(String(a))
  const bufB = Buffer.from(String(b))
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

export function isValidReportShareToken(user, presentedToken) {
  if (!user || !presentedToken) return false
  if (user.reportShareTokenExpiresAt) {
    if (new Date(user.reportShareTokenExpiresAt).getTime() <= Date.now()) return false
  }
  if (typeof user.reportShareTokenHash === 'string' && user.reportShareTokenHash) {
    return timingSafeStringEqual(hashReportShareToken(presentedToken), user.reportShareTokenHash)
  }
  // Legacy plaintext tokens (pre-hash): accepted until next rotation,
  // which ensureReportShareToken performs on the next delivery/preview.
  return timingSafeStringEqual(presentedToken, user.reportShareToken)
}

/**
 * Authorization check for GET /api/report/:id and /api/report/:id/pdf.
 * `user` is the report owner's document (must include the token hash).
 */
export function isAuthorizedReportRequest(req, user) {
  if (!req || !user) return false

  // 1. Share-link capability token
  const shareToken = req.query?.t || req.headers?.['x-report-share-token']
  if (isValidReportShareToken(user, shareToken)) return true

  // 2. Admin API key / admin session token
  const apiKeyHeader = req.headers?.['x-admin-api-key'] || req.headers?.['x-api-key']
  const envApiKey = process.env.ADMIN_API_KEY
  if (apiKeyHeader && envApiKey && timingSafeStringEqual(apiKeyHeader, envApiKey)) return true

  const authHeader = req.headers?.authorization || ''
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null
  const adminToken = bearer || req.headers?.['x-admin-token']
  if (adminToken) {
    try {
      if (verifyAdminToken(adminToken)?.valid) return true
    } catch (_e) { /* fall through */ }
  }

  // 3. Owner's own user session token (header or ?token= for downloads)
  const userToken = bearer || req.headers?.['x-user-token'] || req.query?.token
  if (userToken) {
    try {
      const { valid, userId } = verifyUserToken(userToken)
      if (valid && String(userId) === String(user._id)) return true
    } catch (_e) { /* fall through */ }
  }

  return false
}

export default {
  generateReportShareToken,
  hashReportShareToken,
  rotateReportShareToken,
  ensureReportShareToken,
  buildReportShareUrl,
  isValidReportShareToken,
  isAuthorizedReportRequest,
}
