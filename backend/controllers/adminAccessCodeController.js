import crypto from 'crypto'
import mongoose from 'mongoose'
import AccessCode, { CROCKFORD_ALPHABET } from '../models/AccessCode.js'
import User from '../models/User.js'

const FAILED_WINDOW_MS = 15 * 60 * 1000
const MAX_FAILED_ATTEMPTS = 5
const failedAttemptsByKey = new Map() // key -> Array<timestamp>

function pruneAttempts(key, now = Date.now()) {
  const existing = failedAttemptsByKey.get(key)
  if (!existing || existing.length === 0) return []
  const fresh = existing.filter((ts) => now - ts < FAILED_WINDOW_MS)
  if (fresh.length === 0) {
    failedAttemptsByKey.delete(key)
  } else {
    failedAttemptsByKey.set(key, fresh)
  }
  return fresh
}

function isRateLimited(ipKey, userKey) {
  const now = Date.now()
  return (
    pruneAttempts(ipKey, now).length >= MAX_FAILED_ATTEMPTS ||
    pruneAttempts(userKey, now).length >= MAX_FAILED_ATTEMPTS
  )
}

function recordFailedAttempt(ipKey, userKey) {
  const now = Date.now()
  for (const key of [ipKey, userKey]) {
    if (!key) continue
    const list = pruneAttempts(key, now)
    list.push(now)
    failedAttemptsByKey.set(key, list)
  }
  // Opportunistic sweep to keep memory bounded
  if (failedAttemptsByKey.size > 5000) {
    for (const [k] of failedAttemptsByKey) {
      pruneAttempts(k, now)
    }
  }
}

export function resetRedeemRateLimiterForTest() {
  failedAttemptsByKey.clear()
}

export function normalizeAccessCode(raw) {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
}

export function generateAccessCode(length = 6) {
  let code = ''
  const alphabetLen = CROCKFORD_ALPHABET.length
  for (let i = 0; i < length; i++) {
    code += CROCKFORD_ALPHABET[crypto.randomInt(0, alphabetLen)]
  }
  return code
}

function setNoStoreHeaders(res) {
  res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate')
  res.setHeader('Pragma', 'no-cache')
}

// ─── POST /api/report/redeem-code ───────────────────────────────────────────

export async function redeemAccessCode(req, res) {
  setNoStoreHeaders(res)

  try {
    // Strictly require OTP-verified authenticated userId from sessionToken (no anonymous or unscoped admin calls)
    const userId = req.userId
    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required. Please verify your email via OTP.',
      })
    }

    const clientIp = String(req.ip || req.headers['x-forwarded-for'] || 'unknown').split(',')[0].trim()
    const ipKey = `ip:${clientIp}`
    const userKey = `user:${String(userId)}`

    if (isRateLimited(ipKey, userKey)) {
      return res.status(429).json({
        success: false,
        message: 'Too many invalid access code attempts. Please wait 15 minutes and try again.',
      })
    }

    const normalized = normalizeAccessCode(req.body?.code)
    if (!normalized || normalized.length !== 6) {
      recordFailedAttempt(ipKey, userKey)
      return res.status(404).json({
        success: false,
        message: 'Invalid access code.',
      })
    }

    // Load user from MongoDB (never trust frontend flags)
    const user = await User.findById(userId)
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User account not found.',
      })
    }

    if (!user.isVerified) {
      return res.status(401).json({
        success: false,
        message: 'Please verify your email via OTP before redeeming an access code.',
      })
    }

    // Anti-waste guard: never burn a fresh code if this user already has full access
    if (user.reportUnlocked === true) {
      return res.status(400).json({
        success: false,
        message: 'Your report is already unlocked.',
      })
    }

    const now = new Date()

    // Atomic single-use redemption
    const updatedCode = await AccessCode.findOneAndUpdate(
      {
        code: normalized,
        status: 'active',
        $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
      },
      {
        $set: {
          status: 'redeemed',
          redeemedByUserId: user._id,
          redeemedByEmail: user.email || null,
          redeemedAt: now,
        },
      },
      { new: true }
    )

    if (!updatedCode) {
      recordFailedAttempt(ipKey, userKey)
      const existing = await AccessCode.findOne({ code: normalized }).select('status expiresAt').lean()
      if (!existing) {
        return res.status(404).json({
          success: false,
          message: 'Invalid access code.',
        })
      }
      if (existing.status === 'redeemed') {
        return res.status(409).json({
          success: false,
          message: 'This code has already been used.',
        })
      }
      return res.status(410).json({
        success: false,
        message: 'This code has expired or been revoked.',
      })
    }

    // Grant full report access on User document (with rollback if save fails)
    const accessGrant = {
      source: 'coupon',
      code: updatedCode.code,
      batchLabel: updatedCode.batchLabel || 'General Trial',
      grantedAt: now,
    }
    try {
      user.reportUnlocked = true
      user.unlockedAt = user.unlockedAt || now
      user.accessGrant = accessGrant
      user.markModified('accessGrant')
      await user.save()
    } catch (saveErr) {
      await AccessCode.updateOne(
        { _id: updatedCode._id, redeemedByUserId: user._id },
        {
          $set: {
            status: 'active',
            redeemedByUserId: null,
            redeemedByEmail: null,
            redeemedAt: null,
          },
        }
      ).catch(() => {})
      throw saveErr
    }

    const fullReport = user.aiReport
      ? {
          ...user.aiReport,
          userId: String(user._id),
          email: user.email,
          reportUnlocked: true,
          accessGrant,
          __teaserRedacted: false,
          linkedinActivityData: user.linkedinActivityData || user.aiReport.linkedin_activity_data || null,
          linkedinActivitySignals: user.linkedinActivitySignals || user.aiReport.linkedin_activity_signals || null,
        }
      : null

    return res.status(200).json({
      success: true,
      message: 'Access code applied! Your full report is now unlocked.',
      reportUnlocked: true,
      accessGrant,
      report: fullReport,
    })
  } catch (err) {
    console.error(`[AccessCodeController] redeemAccessCode error: ${err?.message || err}`, err)
    return res.status(500).json({
      success: false,
      message: 'Failed to redeem access code. Please try again.',
    })
  }
}

// ─── POST /api/admin/access-codes/bulk ──────────────────────────────────────

export async function bulkCreateAccessCodes(req, res) {
  try {
    const rawCount = Number(req.body?.count)
    if (!Number.isInteger(rawCount) || rawCount < 1 || rawCount > 200) {
      return res.status(400).json({
        success: false,
        message: 'count must be an integer between 1 and 200.',
      })
    }

    const batchLabel = String(req.body?.batchLabel || 'General Trial').trim().slice(0, 120) || 'General Trial'

    let expiresAt = null
    if (req.body?.expiresAt) {
      const parsedDate = new Date(req.body.expiresAt)
      if (Number.isNaN(parsedDate.getTime())) {
        return res.status(400).json({
          success: false,
          message: 'expiresAt must be a valid date string.',
        })
      }
      if (parsedDate.getTime() <= Date.now()) {
        return res.status(400).json({
          success: false,
          message: 'expiresAt must be in the future.',
        })
      }
      expiresAt = parsedDate
    }

    // Generate guaranteed-unique 6-char Crockford Base32 codes
    const generated = new Set()
    const createdDocs = []
    let safetyRounds = 0

    while (createdDocs.length < rawCount && safetyRounds < 10) {
      safetyRounds++
      const needed = rawCount - createdDocs.length
      const candidates = []
      while (candidates.length < needed) {
        const candidate = generateAccessCode(6)
        if (!generated.has(candidate)) {
          generated.add(candidate)
          candidates.push(candidate)
        }
      }

      const existing = await AccessCode.find({ code: { $in: candidates } })
        .select('code')
        .lean()
      const existingSet = new Set(existing.map((e) => e.code))
      const freshCodes = candidates.filter((c) => !existingSet.has(c))

      if (freshCodes.length === 0) continue

      const docsToInsert = freshCodes.map((code) => ({
        code,
        status: 'active',
        batchLabel,
        expiresAt,
      }))

      try {
        const inserted = await AccessCode.insertMany(docsToInsert, { ordered: false })
        createdDocs.push(...inserted)
      } catch (insertErr) {
        // Handle rare concurrent unique-index collisions while keeping successfully inserted docs
        if (Array.isArray(insertErr?.insertedDocs) && insertErr.insertedDocs.length > 0) {
          createdDocs.push(...insertErr.insertedDocs)
        } else if (insertErr?.code !== 11000) {
          throw insertErr
        }
      }
    }

    return res.status(201).json({
      success: true,
      count: createdDocs.length,
      batchLabel,
      expiresAt,
      codes: createdDocs.map((doc) => ({
        id: String(doc._id),
        code: doc.code,
        status: doc.status,
        batchLabel: doc.batchLabel,
        expiresAt: doc.expiresAt,
        createdAt: doc.createdAt,
      })),
    })
  } catch (err) {
    console.error(`[AccessCodeController] bulkCreateAccessCodes error: ${err?.message || err}`, err)
    return res.status(500).json({
      success: false,
      message: 'Failed to generate access codes.',
    })
  }
}

// ─── GET /api/admin/access-codes ────────────────────────────────────────────

export async function listAccessCodes(req, res) {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1)
    const limit = Math.min(200, Math.max(5, parseInt(req.query.limit, 10) || 50))
    const status = String(req.query.status || '').trim().toLowerCase()
    const q = String(req.query.q || '').trim()
    const now = new Date()

    const query = {}
    if (status && ['active', 'redeemed', 'revoked', 'expired'].includes(status)) {
      if (status === 'active') {
        query.status = 'active'
        query.$or = [{ expiresAt: null }, { expiresAt: { $gt: now } }]
      } else if (status === 'expired') {
        query.$or = [
          { status: 'expired' },
          { status: 'active', expiresAt: { $ne: null, $lte: now } },
        ]
      } else {
        query.status = status
      }
    }

    if (q) {
      const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const re = new RegExp(escaped, 'i')
      const searchClause = {
        $or: [{ code: re }, { batchLabel: re }, { redeemedByEmail: re }],
      }
      if (query.$or) {
        query.$and = [{ $or: query.$or }, searchClause]
        delete query.$or
      } else {
        Object.assign(query, searchClause)
      }
    }

    const [total, docs, activeCount, redeemedCount, revokedCount, expiredCount] = await Promise.all([
      AccessCode.countDocuments(query),
      AccessCode.find(query)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      AccessCode.countDocuments({
        status: 'active',
        $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
      }),
      AccessCode.countDocuments({ status: 'redeemed' }),
      AccessCode.countDocuments({ status: 'revoked' }),
      AccessCode.countDocuments({
        $or: [
          { status: 'expired' },
          { status: 'active', expiresAt: { $ne: null, $lte: now } },
        ],
      }),
    ])

    const codes = docs.map((d) => {
      const effectiveStatus =
        d.status === 'active' && d.expiresAt && new Date(d.expiresAt) <= now
          ? 'expired'
          : d.status
      return {
        id: String(d._id),
        code: d.code,
        status: effectiveStatus,
        batchLabel: d.batchLabel,
        redeemedByUserId: d.redeemedByUserId ? String(d.redeemedByUserId) : null,
        redeemedByEmail: d.redeemedByEmail || null,
        redeemedAt: d.redeemedAt || null,
        expiresAt: d.expiresAt || null,
        createdAt: d.createdAt,
      }
    })

    return res.status(200).json({
      success: true,
      total,
      page,
      pages: Math.ceil(total / limit) || 1,
      summary: {
        active: activeCount,
        redeemed: redeemedCount,
        revoked: revokedCount,
        expired: expiredCount,
      },
      codes,
    })
  } catch (err) {
    console.error(`[AccessCodeController] listAccessCodes error: ${err?.message || err}`, err)
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve access codes.',
    })
  }
}

// ─── PATCH /api/admin/access-codes/:id/revoke ───────────────────────────────

export async function revokeAccessCode(req, res) {
  try {
    const { id } = req.params
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid access code ID.',
      })
    }

    const updated = await AccessCode.findOneAndUpdate(
      { _id: id, status: 'active' },
      { $set: { status: 'revoked' } },
      { new: true }
    ).lean()

    if (!updated) {
      const existing = await AccessCode.findById(id).select('status code').lean()
      if (!existing) {
        return res.status(404).json({
          success: false,
          message: 'Access code not found.',
        })
      }
      return res.status(409).json({
        success: false,
        message: `Cannot revoke code ${existing.code} because its status is "${existing.status}".`,
      })
    }

    return res.status(200).json({
      success: true,
      code: {
        id: String(updated._id),
        code: updated.code,
        status: updated.status,
        batchLabel: updated.batchLabel,
        redeemedByUserId: updated.redeemedByUserId ? String(updated.redeemedByUserId) : null,
        redeemedByEmail: updated.redeemedByEmail || null,
        redeemedAt: updated.redeemedAt || null,
        expiresAt: updated.expiresAt || null,
        createdAt: updated.createdAt,
      },
    })
  } catch (err) {
    console.error(`[AccessCodeController] revokeAccessCode error: ${err?.message || err}`, err)
    return res.status(500).json({
      success: false,
      message: 'Failed to revoke access code.',
    })
  }
}
