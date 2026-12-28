/**
 * Access codes / coupons — V2 port (25 Dec 2026 admin-sync upgrade).
 * Core logic lives in services/accessCodeService.js; this file only
 * wires the Mongoose store adapter + Express handlers.
 *
 * Routes (admin UI contract):
 *   GET  /api/admin/access-codes
 *   POST /api/admin/access-codes/bulk-generate {count, batchLabel, expiresAt}
 *   POST /api/admin/access-codes/:id/revoke
 * Aliases kept for the old backend: POST .../bulk, PATCH .../:id/revoke.
 * Candidate redeem: POST /api/report/redeem-code (userSessionGuard in server.js).
 */
import mongoose from 'mongoose'
import AccessCode from '../models/AccessCode.js'
import User from '../models/User.js'
import { createAccessCodeService } from '../services/accessCodeService.js'
import { recordError } from '../services/errorTracking.js'
import { syncRewritesForCandidateRead, stampCanonicalNumbers } from '../utils/unlockedQualityFixes.js'

export { normalizeAccessCode, generateAccessCode } from '../services/accessCodeService.js'

const mongooseStore = {
  find: (query, { sort, skip, limit } = {}) => {
    let q = AccessCode.find(query)
    if (sort) q = q.sort(sort)
    if (skip) q = q.skip(skip)
    if (limit) q = q.limit(limit)
    return q.lean()
  },
  count: (query) => AccessCode.countDocuments(query),
  insertMany: (docs) => AccessCode.insertMany(docs, { ordered: false }),
  findOneAndUpdate: (query, update) => AccessCode.findOneAndUpdate(query, update, { new: true }).lean(),
  findOne: (query) => AccessCode.findOne(query).lean(),
  findById: (id) => AccessCode.findById(id).lean(),
  updateOne: (query, update) => AccessCode.updateOne(query, update),
  findUserById: (id) => User.findById(id),
  isValidId: (id) => mongoose.Types.ObjectId.isValid(id),
}

const service = createAccessCodeService(mongooseStore)
export const resetRedeemRateLimiterForTest = service.resetRateLimiterForTest

const handler = (fn, label) => async (req, res) => {
  try {
    const { status, body } = await fn(req)
    return res.status(status).json(body)
  } catch (err) {
    console.error(`[AccessCodeController] ${label} error: ${err?.message || err}`, err)
    return res.status(500).json({ success: false, message: `Failed to ${label}. Please try again.` })
  }
}

export const bulkCreateAccessCodes = handler(
  (req) => service.bulkCreate(req.body || {}), 'generate access codes')
export const listAccessCodes = handler(
  (req) => service.list(req.query || {}), 'retrieve access codes')
export const revokeAccessCode = handler(
  (req) => service.revoke({ id: req.params?.id }), 'revoke access code')

export async function redeemAccessCode(req, res) {
  res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate')
  res.setHeader('Pragma', 'no-cache')
  try {
    // req.userId comes only from userSessionGuard's verified user token;
    // an admin token sets req.isAdmin without userId and cannot redeem
    // for a candidate. Body userId is never trusted here.
    const { status, body } = await service.redeem({
      userId: req.userId,
      code: req.body?.code,
      ip: req.ip || req.headers['x-forwarded-for'],
    })
    // Error tracking: real redeem fails should show grouped. The coupon code
    // value is NEVER recorded (it is a secret) — only the fail type.
    // 401 (not auth) and 400 (report already unlocked) are not errors.
    const failCode = {
      404: 'COUPON_INVALID', 409: 'COUPON_ALREADY_USED',
      410: 'COUPON_EXPIRED_OR_REVOKED', 429: 'COUPON_RATE_LIMITED',
    }[status]
    if (failCode) {
      void recordError({
        step: 'coupon', code: failCode, userId: req.userId,
        message: body?.message || `Coupon redeem failed (${status})`,
        meta: { status },
      })
    }
    if (status === 429 && body?.retryAfterSeconds) res.setHeader('Retry-After', String(body.retryAfterSeconds))
    // 28 Dec: coupon-unlocked resume phir locked lagta tha — redeem
    // raw aiReport bhejta tha jisme audit rewrites null the, jabki
    // getReport sync karke deta tha. Wahi sync yahan bhi, taaki
    // unlock ke turant baad resume pura khula dikhe.
    if (status === 200 && body?.report) {
      body.report = {
        ...stampCanonicalNumbers(syncRewritesForCandidateRead(body.report)),
        reportUnlocked: true,
        __teaserRedacted: false,
      }
    }
    return res.status(status).json(body)
  } catch (err) {
    console.error(`[AccessCodeController] redeemAccessCode error: ${err?.message || err}`, err)
    void recordError({
      step: 'coupon', code: 'COUPON_REDEEM_FAILED', userId: req.userId,
      message: err?.message || String(err), meta: { status: 500 },
    })
    return res.status(500).json({ success: false, message: 'Failed to redeem access code. Please try again.' })
  }
}
