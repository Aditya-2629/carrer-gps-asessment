/**
 * Access-code (coupon) core logic — ported from the old backend
 * (report-link-fix-work adminAccessCodeController) into V2, 25 Dec 2026.
 *
 * Store-agnostic: the controller wires a Mongoose adapter, tests wire an
 * in-memory adapter, both run THIS logic. Single-use is enforced by the
 * store's atomic findOneAndUpdate on {code, status:'active', not expired};
 * redeem only ever unlocks the authenticated user's own report.
 *
 * Store interface:
 *   find(query, {sort, skip, limit}) -> Promise<doc[]>
 *   count(query) -> Promise<number>
 *   insertMany(docs) -> Promise<doc[]>  (may throw {code:11000, insertedDocs})
 *   findOneAndUpdate(query, {$set}) -> Promise<doc|null>
 *   findOne(query) -> Promise<doc|null>
 *   findById(id) -> Promise<doc|null>
 *   updateOne(query, {$set}) -> Promise<any>
 *   findUserById(id) -> Promise<user|null>  (user.save(), user.markModified?)
 *   isValidId(id) -> boolean
 */
import crypto from 'crypto'

export const CROCKFORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

const FAILED_WINDOW_MS = 15 * 60 * 1000
const MAX_FAILED_ATTEMPTS = 5

export function normalizeAccessCode(raw) {
  // Round50: ['ABC123'] array String() se asal coupon ban ke redeem ho
  // jaata tha — sirf asal string code (candidate type karta hai).
  return (typeof raw === 'string' ? raw : '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
}

export function generateAccessCode(length = 6) {
  // Round50: [10]/'abc' length garbage code banata tha — band 4-12, garbage par 6.
  const len = Number.isInteger(length) && length >= 4 && length <= 12 ? length : 6
  let code = ''
  for (let i = 0; i < len; i++) {
    code += CROCKFORD_ALPHABET[crypto.randomInt(0, CROCKFORD_ALPHABET.length)]
  }
  return code
}

const publicCode = (d, now = new Date()) => ({
  id: String(d._id),
  code: d.code,
  status: d.status === 'active' && d.expiresAt && new Date(d.expiresAt) <= now ? 'expired' : d.status,
  batchLabel: d.batchLabel,
  redeemedByUserId: d.redeemedByUserId ? String(d.redeemedByUserId) : null,
  redeemedByEmail: d.redeemedByEmail || null,
  redeemedAt: d.redeemedAt || null,
  expiresAt: d.expiresAt || null,
  createdAt: d.createdAt,
})

export function createAccessCodeService(store) {
  const failedAttemptsByKey = new Map()
  const prune = (key, now = Date.now()) => {
    const fresh = (failedAttemptsByKey.get(key) || []).filter((ts) => now - ts < FAILED_WINDOW_MS)
    if (fresh.length) failedAttemptsByKey.set(key, fresh)
    else failedAttemptsByKey.delete(key)
    return fresh
  }
  const isRateLimited = (ipKey, userKey) =>
    prune(ipKey).length >= MAX_FAILED_ATTEMPTS || prune(userKey).length >= MAX_FAILED_ATTEMPTS
  const recordFailed = (ipKey, userKey) => {
    for (const key of [ipKey, userKey]) {
      if (!key) continue
      const list = prune(key)
      list.push(Date.now())
      failedAttemptsByKey.set(key, list)
    }
    if (failedAttemptsByKey.size > 5000) for (const [k] of failedAttemptsByKey) prune(k)
  }

  async function redeem({ userId, code, ip }) {
    if (!userId || !store.isValidId(userId)) {
      return { status: 401, body: { success: false, message: 'Authentication required. Please verify your email via OTP.' } }
    }
    const ipKey = `ip:${String(ip || 'unknown').split(',')[0].trim()}`
    const userKey = `user:${String(userId)}`
    if (isRateLimited(ipKey, userKey)) {
      const oldest = Math.min(...[...prune(ipKey), ...prune(userKey)].filter(Boolean), Date.now())
      const retryAfterSeconds = Math.max(1, Math.ceil((FAILED_WINDOW_MS - (Date.now() - oldest)) / 1000))
      return { status: 429, body: { success: false, code: 'COUPON_RATE_LIMITED', retryAfterSeconds, message: `Too many invalid access code attempts. Please wait ${Math.ceil(retryAfterSeconds / 60)} minutes and try again — your coupon is not used up by waiting.` } }
    }
    const normalized = normalizeAccessCode(code)
    if (!normalized || normalized.length !== 6) {
      // Team E 28 Dec: a typo (missing/extra character) is not a brute-force
      // guess — it must not burn one of the 5 lockout attempts. Only
      // well-formed 6-character guesses count toward the rate limit.
      return { status: 404, body: { success: false, message: 'Invalid access code. Please check the 6-character code and try again.' } }
    }
    const user = await store.findUserById(userId)
    if (!user) return { status: 404, body: { success: false, message: 'User account not found.' } }
    if (!user.isVerified) {
      return { status: 401, body: { success: false, message: 'Please verify your email via OTP before redeeming an access code.' } }
    }
    if (user.reportUnlocked === true) {
      return { status: 400, body: { success: false, message: 'Your report is already unlocked.' } }
    }
    if (user.accessGrant?.exhausted && normalizeAccessCode(code) === user.accessGrant.code) {
      // Round 4: coupon apni preserved regenerations poori kar chuka —
      // "already used" se candidate confuse hota hai, saaf raasta batao.
      // Yeh guess nahi hai, rate-limit attempt bhi burn nahi hoga.
      return { status: 409, body: { success: false, code: 'COUPON_EXHAUSTED', message: 'This coupon already unlocked your earlier report and its free regenerations are over. Book the free 1:1 call or message us on WhatsApp to unlock this report.' } }
    }
    if (user.reportStaleAt) {
      // Previous report after a new submission: redeeming now would
      // unlock the stale report and burn the single-use coupon.
      return { status: 409, body: { success: false, code: 'REPORT_STALE', message: 'Your new report is still being made, so your coupon has not been used. Please apply it after your new report is ready.' } }
    }
    if (!user.aiReport) {
      // Team E 28 Dec: redeeming before a report exists burned the
      // single-use coupon, and report generation then reset the unlock.
      // Refuse without consuming the code.
      return { status: 409, body: { success: false, code: 'NO_REPORT_YET', message: 'Your report is not ready yet, so your coupon has not been used. Please apply it after your report is generated.' } }
    }
    const now = new Date()
    // Atomic single-use redemption — only this code, only for this user.
    const updatedCode = await store.findOneAndUpdate(
      { code: normalized, status: 'active', $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }] },
      { $set: { status: 'redeemed', redeemedByUserId: user._id, redeemedByEmail: user.email || null, redeemedAt: now } },
    )
    if (!updatedCode) {
      recordFailed(ipKey, userKey)
      const existing = await store.findOne({ code: normalized })
      if (!existing) return { status: 404, body: { success: false, message: 'Invalid access code.' } }
      if (existing.status === 'redeemed') {
        return { status: 409, body: { success: false, message: 'This code has already been used.' } }
      }
      return { status: 410, body: { success: false, message: 'This code has expired or been revoked.' } }
    }
    const accessGrant = {
      source: 'coupon', code: updatedCode.code,
      batchLabel: updatedCode.batchLabel || 'General Trial', grantedAt: now,
    }
    try {
      user.reportUnlocked = true
      user.unlockedAt = user.unlockedAt || now
      user.accessGrant = accessGrant
      // 28 Dec: coupon unlock ke baad bhi pipeline stage 'new' rehta
      // tha — admin ko unlock temporary/fake lagta tha. Permanent
      // stage bhi wahi save mein (converted/placed peeche nahi).
      if (!['converted', 'placed'].includes(user.pipelineStage)) {
        user.pipelineStage = 'unlocked'
      }
      user.markModified?.('accessGrant')
      await user.save()
    } catch (saveErr) {
      await store.updateOne(
        { _id: updatedCode._id, redeemedByUserId: user._id },
        { $set: { status: 'active', redeemedByUserId: null, redeemedByEmail: null, redeemedAt: null } },
      ).catch(() => {})
      throw saveErr
    }
    const fullReport = user.aiReport
      ? {
          ...user.aiReport, userId: String(user._id), email: user.email,
          reportUnlocked: true, accessGrant, __teaserRedacted: false,
          linkedinActivityData: user.linkedinActivityData || user.aiReport.linkedin_activity_data || null,
          linkedinActivitySignals: user.linkedinActivitySignals || user.aiReport.linkedin_activity_signals || null,
        }
      : null
    return {
      status: 200,
      body: {
        success: true, message: 'Access code applied! Your full report is now unlocked.',
        reportUnlocked: true, accessGrant, report: fullReport,
      },
    }
  }

  async function bulkCreate(input = {}) {
    const { count, batchLabel: rawLabel, expiresAt: rawExpires } =
      input && typeof input === 'object' && !Array.isArray(input) ? input : {}
    // Round53: count ['2']/true Number() se asal coupon batch,
    // batchLabel object '[object Object]', expiresAt array asal date.
    const rawCount = typeof count === 'number' || (typeof count === 'string' && /^\d+$/.test(count.trim()))
      ? Number(count) : NaN
    if (!Number.isInteger(rawCount) || rawCount < 1 || rawCount > 200) {
      return { status: 400, body: { success: false, message: 'count must be an integer between 1 and 200.' } }
    }
    const batchLabel = (typeof rawLabel === 'string' ? rawLabel : '').trim().slice(0, 120) || 'General Trial'
    let expiresAt = null
    if (rawExpires) {
      if (typeof rawExpires !== 'string' && typeof rawExpires !== 'number' && !(rawExpires instanceof Date)) {
        return { status: 400, body: { success: false, message: 'expiresAt must be a valid date string.' } }
      }
      const parsed = new Date(rawExpires)
      if (Number.isNaN(parsed.getTime())) {
        return { status: 400, body: { success: false, message: 'expiresAt must be a valid date string.' } }
      }
      if (parsed.getTime() <= Date.now()) {
        return { status: 400, body: { success: false, message: 'expiresAt must be in the future.' } }
      }
      expiresAt = parsed
    }
    const generated = new Set()
    const createdDocs = []
    let safetyRounds = 0
    while (createdDocs.length < rawCount && safetyRounds < 10) {
      safetyRounds++
      const candidates = []
      while (candidates.length < rawCount - createdDocs.length) {
        const c = generateAccessCode(6)
        if (!generated.has(c)) { generated.add(c); candidates.push(c) }
      }
      const existing = await store.find({ code: { $in: candidates } })
      const existingSet = new Set(existing.map((e) => e.code))
      const fresh = candidates.filter((c) => !existingSet.has(c))
      if (!fresh.length) continue
      try {
        const inserted = await store.insertMany(
          fresh.map((code) => ({ code, status: 'active', batchLabel, expiresAt })),
        )
        createdDocs.push(...inserted)
      } catch (insertErr) {
        if (Array.isArray(insertErr?.insertedDocs) && insertErr.insertedDocs.length) {
          createdDocs.push(...insertErr.insertedDocs)
        } else if (insertErr?.code !== 11000) throw insertErr
      }
    }
    return {
      status: 201,
      body: {
        success: true, count: createdDocs.length, batchLabel, expiresAt,
        codes: createdDocs.map((d) => publicCode(d)),
      },
    }
  }

  async function list(input = {}) {
    const { page: rawPage, limit: rawLimit, status: rawStatus, q: rawQ } =
      input && typeof input === 'object' && !Array.isArray(input) ? input : {}
    // Round53: page ['2']/status ['active']/q object String() se
    // asal filter/search ban jaate the.
    const intOf = (v) => (typeof v === 'number' && Number.isInteger(v) ? v
      : typeof v === 'string' && /^\d+$/.test(v.trim()) ? parseInt(v, 10) : NaN)
    const page = Math.min(1000, Math.max(1, intOf(rawPage) || 1)) // Round29 huge skip cap (baaki admin lists jaisa)
    const limit = Math.min(200, Math.max(5, intOf(rawLimit) || 50))
    const status = (typeof rawStatus === 'string' ? rawStatus : '').trim().toLowerCase()
    const q = (typeof rawQ === 'string' ? rawQ : '').trim().slice(0, 100) // Round29 uncapped regex length band
    const now = new Date()
    const query = {}
    if (status && ['active', 'redeemed', 'revoked', 'expired'].includes(status)) {
      if (status === 'active') {
        query.status = 'active'
        query.$or = [{ expiresAt: null }, { expiresAt: { $gt: now } }]
      } else if (status === 'expired') {
        query.$or = [{ status: 'expired' }, { status: 'active', expiresAt: { $ne: null, $lte: now } }]
      } else query.status = status
    }
    if (q) {
      const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
      const searchClause = { $or: [{ code: re }, { batchLabel: re }, { redeemedByEmail: re }] }
      if (query.$or) { query.$and = [{ $or: query.$or }, searchClause]; delete query.$or }
      else Object.assign(query, searchClause)
    }
    const [total, docs, active, redeemed, revoked, expired] = await Promise.all([
      store.count(query),
      store.find(query, { sort: { createdAt: -1 }, skip: (page - 1) * limit, limit }),
      store.count({ status: 'active', $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }] }),
      store.count({ status: 'redeemed' }),
      store.count({ status: 'revoked' }),
      store.count({ $or: [{ status: 'expired' }, { status: 'active', expiresAt: { $ne: null, $lte: now } }] }),
    ])
    return {
      status: 200,
      body: {
        success: true, total, page, pages: Math.ceil(total / limit) || 1,
        summary: { active, redeemed, revoked, expired },
        codes: docs.map((d) => publicCode(d, now)),
      },
    }
  }

  async function revoke({ id }) {
    if (!id || !store.isValidId(id)) {
      return { status: 400, body: { success: false, message: 'Invalid access code ID.' } }
    }
    const updated = await store.findOneAndUpdate({ _id: id, status: 'active' }, { $set: { status: 'revoked' } })
    if (!updated) {
      const existing = await store.findById(id)
      if (!existing) return { status: 404, body: { success: false, message: 'Access code not found.' } }
      return { status: 409, body: { success: false, message: `Cannot revoke code ${existing.code} because its status is "${existing.status}".` } }
    }
    return { status: 200, body: { success: true, code: publicCode(updated) } }
  }

  return { redeem, bulkCreate, list, revoke, resetRateLimiterForTest: () => failedAttemptsByKey.clear() }
}

export default { createAccessCodeService, normalizeAccessCode, generateAccessCode, CROCKFORD_ALPHABET }
