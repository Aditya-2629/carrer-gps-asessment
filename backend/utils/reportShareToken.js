/**
 * Report share token — unguessable capability for the shareable report link.
 *
 * The report URL used to be /report/<userObjectId> with no authorization at
 * all: anyone who obtained (or guessed) another candidate's user id could
 * read that candidate's full report and PDF. The share link is a real
 * product flow (admin delivery email / WhatsApp), so instead of locking it
 * to a login session we make the link itself a capability: a 192-bit random
 * token that only travels in the link sent to the candidate.
 *
 * A request to the public report endpoints is authorized when ANY of:
 *   1. ?t=<share token> matches the report owner's stored token, or
 *   2. a valid user session token belongs to the report owner, or
 *   3. a valid admin token / admin API key is presented.
 */

import crypto from 'crypto'
import { verifyUserToken } from './userAuth.js'
import { verifyAdminToken } from './adminAuth.js'

export function generateReportShareToken() {
  return crypto.randomBytes(24).toString('hex') // 192 bits, 48 hex chars
}

/**
 * Ensures the user document has a share token. Mutates the document in
 * memory; persists when the document looks like a Mongoose doc with save().
 * Returns the token (or null when there is no user).
 */
export async function ensureReportShareToken(user) {
  if (!user || typeof user !== 'object') return null
  if (typeof user.reportShareToken === 'string' && user.reportShareToken.length >= 32) {
    return user.reportShareToken
  }
  user.reportShareToken = generateReportShareToken()
  if (typeof user.save === 'function') {
    try {
      await user.save()
    } catch (_e) {
      // Non-fatal: caller still gets a token for this link, but it may not
      // validate later if persistence failed. Report generation also calls
      // this before its own save, which is the primary persistence path.
    }
  }
  return user.reportShareToken
}

export function buildReportShareUrl(frontendBase, user) {
  const base = String(frontendBase || '').replace(/\/+$/, '')
  const id = user?._id || user?.id || ''
  const token = typeof user?.reportShareToken === 'string' ? user.reportShareToken : ''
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
  return timingSafeStringEqual(presentedToken, user.reportShareToken)
}

/**
 * Authorization check for GET /api/report/:id and /api/report/:id/pdf.
 * `user` is the report owner's document (must include reportShareToken).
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
  ensureReportShareToken,
  buildReportShareUrl,
  isValidReportShareToken,
  isAuthorizedReportRequest,
}
