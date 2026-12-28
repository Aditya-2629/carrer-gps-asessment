/**
 * Error tracking service (25 Dec 2026 prod-ready pass).
 *
 * recordError({ step, code, message, userId?, reportRef?, meta? })
 * - NEVER throws: error tracking itself can never crash report/deliver/
 *   redeem. On failure, console + return null.
 * - If the same step+code comes again, count++, lastSeenAt updates,
 *   a new candidate id joins affectedUserIds (distinct count).
 * - If a resolved error comes again, it reopens itself
 *   (status open, reopenedCount++) — "the fix did not work" will show.
 * - PRIVACY: email / resume text / LinkedIn URL / coupon code / token
 *   is never stored. The sanitizer drops private keys from meta
 *   and removes email + URL from message/meta strings.
 *   Only userId/reportRef ids remain.
 * - If the DB itself is down (database step), the event stays in a memory buffer
 *   (cap 50) and flushPendingErrors() writes it when the connection returns
 *   — server.js calls it on connect/reconnect.
 *
 * It is store-agnostic (the accessCodeService pattern): controller/
 * capture points use the default Mongoose store; tests wire an
 * in-memory store and run the same logic. Zero paid calls.
 */
import mongoose from 'mongoose'
import ErrorEvent, { ERROR_STEPS } from '../models/ErrorEvent.js'

export { ERROR_STEPS }

// ── Plain-language summaries ────────────────────────────────────────────────
// In the admin list, not the technical code, this line will show. Code-specific
// first, then the generic one for the step.
const CODE_SUMMARIES = {
  SHIP_GATE_BLOCKED: 'Stopped at the report quality gate — sending to the candidate was blocked (admin check needed)',
  LINKEDIN_SCRAPE_FAILED: 'The LinkedIn profile did not open — the report was made without LinkedIn data',
  COUPON_INVALID: 'The candidate entered a wrong coupon code',
  COUPON_ALREADY_USED: 'The coupon code had already been used; it was tried again',
  COUPON_EXPIRED_OR_REVOKED: 'The coupon code had expired/been revoked; the candidate tried to use it',
  COUPON_RATE_LIMITED: 'One candidate tried a wrong coupon many times — blocked for a while',
  COUPON_REDEEM_FAILED: 'A server error came while applying the coupon — the report of the candidate did not unlock',
  PREP_GENERATE_FAILED: 'The interview prep document could not be made',
  PREP_PDF_FAILED: 'The PDF of the prep document could not be made',
  REPORT_PDF_FAILED: 'The PDF of the report could not be made — the candidate could not download it',
  DB_CONNECT_FAILED: 'The database connection was not made — server start/connect failed',
  DB_DISCONNECTED: 'The database connection broke in between',
  DB_RUNTIME_ERROR: 'The database gave an error',
  ADMIN_LOGIN_FAILED: 'A wrong password was tried at admin login',
  ADMIN_LOGIN_LOCKED: 'A wrong password is being tried again and again at admin login — blocked for a while',
  REPORT_GENERATION_FAILED: 'The report of the candidate stopped while being made — the report could not be made',
  DIAGNOSIS_FAILED: 'The report diagnosis part failed — the report was made without the full diagnosis',
  RESUME_REWRITE_FAILED: 'Resume rewrite failed — the report was made with the old/original bullets, admin check needed',
  RESUME_DOCX_FAILED: 'The Word file of the ATS resume could not be made — admin could not send it to the candidate',
  JD_SCRAPE_FAILED: 'Job-market data scrape failed — the old market data is still running',
  HEALTH_DB_DOWN: 'Health check: the database connection is down — the server is trying to reconnect itself',
  HEALTH_QUEUE_STUCK: 'Health check: a job looks stuck in the report queue',
  HEALTH_LLM_NOT_CONFIGURED: 'Health check: the AI model (OpenRouter) key is not configured — reports will not be made',
  HEALTH_LLM_FAILING: 'Health check: the last AI model call had failed',
  PROCESS_CRASH: 'The server process crashed — the host is restarting it on its own',
  JOB_STUCK_RECOVERED: 'The stuck report job was cleared — the candidate can try again',
}

const STEP_SUMMARIES = {
  diagnosis: 'Something went wrong while making the report diagnosis',
  resume: 'Something went wrong in resume rewrite/check',
  linkedin: 'Something went wrong in the LinkedIn check',
  prep: 'Something went wrong in the interview prep document',
  deliver: 'Something went wrong while sending/unlocking the report for the candidate',
  coupon: 'Something went wrong with the coupon code',
  scrape: 'Something went wrong while scraping job-market data',
  pdf: 'Something went wrong while making the PDF',
  database: 'Something went wrong in the database',
  llm: 'The AI model call failed — no answer came',
  security: 'Something security-related went wrong — someone may be trying to enter without permission',
  other: 'Something went wrong in the backend',
}

export function plainSummary(step, codeIn) {
  const code = typeof codeIn === 'string' ? codeIn : ''
  if (Object.hasOwn(CODE_SUMMARIES, code)) return CODE_SUMMARIES[code]
  if (step === 'llm' && /RATE_LIMIT|429/.test(code)) {
    return 'The AI model limit is over (rate limit) — it will fix itself after a while'
  }
  if (step === 'llm' && /TIMEOUT/.test(code)) {
    return 'The AI model did not answer in time (timeout)'
  }
  return (typeof step === 'string' && Object.hasOwn(STEP_SUMMARIES, step)
    ? STEP_SUMMARIES[step] : STEP_SUMMARIES.other)
}

// ── Sanitizers (privacy hard rule) ──────────────────────────────────────────
const PRIVATE_KEY_RE = /email|resume|password|passwd|token|secret|api[-_]?key|phone|mobile|whatsapp|linkedin|url|prompt|content|text|name|address|coupon|code_value|otp/i
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g
const URL_RE = /https?:\/\/\S+/gi
// Connection strings (they can come in a DB error message — host/user/
// password, nothing will remain). Mongo first, then any scheme://user:pass@host.
const MONGO_URI_RE = /mongodb(?:\+srv)?:\/\/\S+/gi
const CREDENTIAL_URI_RE = /\b[a-z][a-z0-9+.-]*:\/\/[^\s/@:]+(?::[^\s/@]*)?@[^\s]+/gi
const BEARER_RE = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi
// Round26: scheme-less URL (linkedin.com/in/<slug>, www.…/path) URL_RE se
// bachta tha aur ErrorEvent DB/admin view mein pehchaan jaati thi; bare
// JWT/provider key bhi (err.message mein provider echo kar sakta hai).
const BARE_URL_RE = /\b(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|in|io|me|dev|app|space|net|org|co)(?:\/[^\s]*)?/gi
const JWT_RE = /\beyJ[A-Za-z0-9_-]{10,}(?:\.[A-Za-z0-9_-]+){1,2}\b/g
const PROVIDER_KEY_RE = /\b(?:sk-[A-Za-z0-9_-]{8,}|phc_[A-Za-z0-9]{8,}|apify_api_[A-Za-z0-9]+|re_[A-Za-z0-9_]{8,})\b/g
const SECRET_ASSIGN_RE = /\b(api[-_]?key|access[-_]?token|token|secret|password|passwd|otp)\s*[:=]\s*\S+/gi
// Phone: an Indian mobile with a +91/91/0 prefix, 5-5 / 3-3-4 grouped, and a
// bare 10-digit mobile (starting 6-9). Common counts like year/status/JD range
// (35-50, 429, 2026) are not cut by this — they are small or the group shape is
// different. Digits inside an ObjectId are also not cut (\b does not fall in the
// middle of a word).
const PHONE_RE = /(?:\+\d{1,3}[\s.-]?)?(?:\(\d{3}\)\s?|\d{3}[- ])\d{3}[- ]\d{4}\b|\b(?:\+91[\s-]?|91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}\b|\+\d{1,3}[\s.-]\d{4,5}[\s.-]\d{4,6}\b/g

export function sanitizeText(value, maxLen = 500) {
  // Round54: ['boom']/{x:1} String() se '[object Object]' DB mein jaata tha.
  const cap = Number.isFinite(maxLen) && maxLen > 0 ? Math.trunc(maxLen) : 500
  return (typeof value === 'string' ? value : '')
    .replace(MONGO_URI_RE, '[mongodb-uri]')
    .replace(CREDENTIAL_URI_RE, '[uri]')
    .replace(BEARER_RE, 'Bearer [token]')
    .replace(JWT_RE, '[token]') // Round26
    .replace(PROVIDER_KEY_RE, '[key]') // Round26
    .replace(SECRET_ASSIGN_RE, '$1=[redacted]')
    .replace(EMAIL_RE, '[email]')
    .replace(URL_RE, '[url]')
    .replace(BARE_URL_RE, '[url]') // Round26 scheme-less bhi
    .replace(PHONE_RE, '[phone]')
    .slice(0, cap)
}

export function sanitizeMeta(meta, depth = 0) {
  if (!meta || typeof meta !== 'object' || depth > 2) return {}
  const out = {}
  for (const [key, val] of Object.entries(meta).slice(0, 20)) {
    if (PRIVATE_KEY_RE.test(key)) continue
    // A 10-digit mobile that came as a number is still a phone
    // (a timestamp is 13-digit; that is not cut).
    if (typeof val === 'number' && Number.isInteger(val) && /^[6-9]\d{9}$/.test(String(val))) out[key] = '[phone]'
    else if (typeof val === 'number' && Number.isFinite(val)) out[key] = val
    else if (typeof val === 'boolean' || val === null) out[key] = val
    else if (typeof val === 'string') out[key] = sanitizeText(val, 200)
    else if (Array.isArray(val)) {
      out[key] = val.slice(0, 10).map((v) =>
        typeof v === 'string' ? sanitizeText(v, 120)
          : (typeof v === 'number' || typeof v === 'boolean' ? v : '[object]'))
    } else if (val && typeof val === 'object') out[key] = sanitizeMeta(val, depth + 1)
  }
  return out
}

const validObjectId = (v) =>
  (typeof v === 'string' && mongoose.Types.ObjectId.isValid(v)) ? v : null

// reportRef must stay an id-like string — an email/URL cannot enter at all.
const cleanReportRef = (v) => {
  if (typeof v !== 'string' && typeof v !== 'number') return null
  const s = String(v).trim()
  return /^[A-Za-z0-9_-]{1,64}$/.test(s) ? s : null
}

export function normalizeErrorInput(inputIn = {}) {
  const input = inputIn && typeof inputIn === 'object' && !Array.isArray(inputIn) ? inputIn : {}
  const step = ERROR_STEPS.includes(input.step) ? input.step : 'other'
  const code = (typeof input.code === 'string' && input.code.trim() ? input.code : 'UNSPECIFIED')
    .trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_').slice(0, 80) || 'UNSPECIFIED'
  return {
    step,
    code,
    summary: plainSummary(step, code),
    message: sanitizeText(input.message, 500),
    userId: validObjectId(input.userId),
    reportRef: cleanReportRef(input.reportRef),
    meta: sanitizeMeta(input.meta),
  }
}

// ── WhatsApp alert — design/TODO only, NOT actually sent ────────────────────
// TODO (after Aditya approval): when a new step+code comes for the first time
// OR the count crosses 5 in 1 hour, one line goes to the admin WhatsApp:
// summary + count + link to the admin errors page. Cooldown
// per step+code (6 hours) so there is no spam; the number from env
// ERROR_ALERT_WHATSAPP_NUMBER. No candidate data in the message —
// only summary/count. For now this hook is deliberately a no-op.
function maybeAlertWhatsApp(_event) { /* TODO: see the design above */ }

// ── Affected candidates cap ─────────────────────────────────────────────────
// affectedUserIds used to grow without a cap (a common error = thousands of ids in one
// document; the list query pulled the full array every time). Now only the
// last 100 ids remain; the total distinct count grows separately in
// affectedCandidateCount. One limit: an id that has fallen beyond the cap, if it
// comes again, can raise the count once more (keeping the exact distinct
// account would need the full list — that is the same growth).
export const AFFECTED_USER_IDS_CAP = 100

export function nextAffectedState(existingIds, existingCount, userId) {
  const ids = (Array.isArray(existingIds) ? existingIds : [])
    .filter((x) => typeof x === 'string' || typeof x === 'number').map(String)
  // Round54: count ['5'] par 5, userId {x:1} par '[object Object]' id +
  // fake affected count banta tha.
  const countNum = typeof existingCount === 'number' && Number.isFinite(existingCount)
    ? Math.max(0, Math.trunc(existingCount))
    : (typeof existingCount === 'string' && /^\d+$/.test(existingCount.trim())
      ? parseInt(existingCount, 10) : 0)
  let count = Math.max(countNum, ids.length)
  if (typeof userId !== 'string' && typeof userId !== 'number') {
    return { affectedUserIds: ids.slice(-AFFECTED_USER_IDS_CAP), affectedCandidateCount: count }
  }
  const id = String(userId)
  if (!ids.includes(id)) {
    ids.push(id)
    count += 1
  }
  return { affectedUserIds: ids.slice(-AFFECTED_USER_IDS_CAP), affectedCandidateCount: count }
}

// ── Store interface ─────────────────────────────────────────────────────────
// store.upsertGrouped(normalized, now) -> doc (count/first/last/status handled)
// store.list({ status, step, skip, limit }) -> { docs, total }
// store.getById(id) -> doc|null
// store.resolve(id, now) -> doc|null
// store.resolveByStepCode(step, code, now) -> doc|null (health recovery)
export function createErrorTracker(store) {
  async function recordError(input) {
    try {
      const normalized = normalizeErrorInput(input)
      const doc = await store.upsertGrouped(normalized, new Date())
      maybeAlertWhatsApp(doc)
      return doc
    } catch (err) {
      console.error('[ErrorTracking] recordError fail (non-fatal):', err?.message || err)
      return null
    }
  }

  async function listErrors({ status = 'open', step = '', page = 1, limit = 50 } = {}) {
    const safeLimit = Math.min(200, Math.max(1, parseInt(limit, 10) || 50))
    const safePage = Math.max(1, parseInt(page, 10) || 1)
    const safeStatus = ['open', 'resolved', 'all'].includes(status) ? status : 'open'
    const safeStep = ERROR_STEPS.includes(step) ? step : ''
    const { docs, total } = await store.list({
      status: safeStatus, step: safeStep,
      skip: (safePage - 1) * safeLimit, limit: safeLimit,
    })
    return {
      total, page: safePage, pages: Math.ceil(total / safeLimit) || 1,
      errors: docs.map((d) => shapeError(d)),
    }
  }

  async function getError(id) {
    if (!validObjectId(id)) return null
    const doc = await store.getById(String(id))
    return doc ? shapeError(doc, { detail: true }) : null
  }

  async function resolveError(id) {
    if (!validObjectId(id)) return null
    const doc = await store.resolve(String(id), new Date())
    return doc ? shapeError(doc, { detail: true }) : null
  }

  // Health auto-recovery: when the problem is fixed, the group with the same
  // step+code marks itself resolved. Never throws.
  async function resolveErrorByStepCode(step, code) {
    try {
      if (!ERROR_STEPS.includes(step) || !code || typeof store.resolveByStepCode !== 'function') return null
      const doc = await store.resolveByStepCode(step, String(code).toUpperCase(), new Date())
      return doc ? shapeError(doc, { detail: true }) : null
    } catch (err) {
      console.error('[ErrorTracking] resolveByStepCode fail (non-fatal):', err?.message || err)
      return null
    }
  }

  return { recordError, listErrors, getError, resolveError, resolveErrorByStepCode }
}

// ── Shaping (admin API) ─────────────────────────────────────────────────────
const istFmt = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric',
  hour: 'numeric', minute: '2-digit', hour12: true,
})
// Round74: array date coercion se asal IST time fake, invalid string par
// RangeError crash. Sirf asal string/number/Date, baaki null honest.
export const toIst = (d) => {
  if (typeof d !== 'string' && typeof d !== 'number' && !(d instanceof Date)) return null
  const dt = new Date(d)
  return Number.isNaN(dt.getTime()) ? null : `${istFmt.format(dt)} IST`
}

const safeDateIso = (v) => {
  if (typeof v !== 'string' && typeof v !== 'number' && !(v instanceof Date)) return null
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}
const safeCount = (v) => (typeof v === 'number' && Number.isFinite(v)
  ? Math.max(0, Math.trunc(v))
  : (typeof v === 'string' && /^\d+$/.test(v.trim()) ? parseInt(v, 10) : 0))
export function shapeError(docIn, { detail = false } = {}) {
  const doc = docIn && typeof docIn === 'object' && !Array.isArray(docIn) ? docIn : {}
  const affected = (Array.isArray(doc.affectedUserIds) ? doc.affectedUserIds : [])
    .filter((x) => typeof x === 'string' || typeof x === 'number')
  const base = {
    // Round54: id 'undefined', step array, count '0x10' admin tak jaata tha.
    id: (typeof doc._id === 'string' || typeof doc._id === 'number') ? String(doc._id)
      : (doc._id && typeof doc._id.toHexString === 'function' ? doc._id.toHexString() : null),
    step: typeof doc.step === 'string' ? doc.step : 'other',
    code: typeof doc.code === 'string' ? doc.code : 'UNSPECIFIED',
    summary: typeof doc.summary === 'string' ? doc.summary : plainSummary(doc.step, doc.code),
    count: safeCount(doc.count),
    status: typeof doc.status === 'string' ? doc.status : 'open',
    reopenedCount: safeCount(doc.reopenedCount),
    // The total distinct count is in a separate field (ids cap is 100); on a legacy
    // doc, if the field is absent, the array length is the truth.
    affectedCandidateCount: Math.max(safeCount(doc.affectedCandidateCount), affected.length),
    firstSeenAt: safeDateIso(doc.firstSeenAt),
    lastSeenAt: safeDateIso(doc.lastSeenAt),
    firstSeenIst: safeDateIso(doc.firstSeenAt) ? toIst(doc.firstSeenAt) : null,
    lastSeenIst: safeDateIso(doc.lastSeenAt) ? toIst(doc.lastSeenAt) : null,
    resolvedAt: safeDateIso(doc.resolvedAt),
  }
  if (!detail) return base
  return {
    ...base,
    // In detail, the real (sanitized) message + meta; ids only, no private data.
    message: typeof doc.message === 'string' ? doc.message : '',
    meta: sanitizeMeta(doc.meta || {}),
    lastUserId: (typeof doc.lastUserId === 'string' || typeof doc.lastUserId === 'number')
      ? String(doc.lastUserId) : null,
    lastReportRef: typeof doc.lastReportRef === 'string' ? doc.lastReportRef : null,
    // ONE contract (25 Dec fix round): the UI reads this shape —
    // reportRefs = affected report/job ids (for now the last one is stored),
    // affectedUserIds = the last 100 candidate ids.
    reportRefs: typeof doc.lastReportRef === 'string' && doc.lastReportRef
      ? [doc.lastReportRef] : [],
    affectedUserIds: affected.map(String),
  }
}

// ── Default Mongoose store ──────────────────────────────────────────────────
const mongooseStore = {
  async upsertGrouped(n, now) {
    const existing = await ErrorEvent.findOne({ step: n.step, code: n.code })
      .select('_id status affectedUserIds affectedCandidateCount').lean()
    const affected = nextAffectedState(
      existing?.affectedUserIds, existing?.affectedCandidateCount, n.userId,
    )
    const update = {
      $inc: { count: 1 },
      $set: {
        summary: n.summary,
        message: n.message,
        lastSeenAt: now,
        status: 'open',
        resolvedAt: null,
        meta: n.meta,
        // The cap account: the last 100 ids + the total count in a separate field.
        affectedUserIds: affected.affectedUserIds,
        affectedCandidateCount: affected.affectedCandidateCount,
        ...(n.userId ? { lastUserId: n.userId } : {}),
        ...(n.reportRef ? { lastReportRef: n.reportRef } : {}),
      },
      $setOnInsert: { step: n.step, code: n.code, firstSeenAt: now },
    }
    if (existing?.status === 'resolved') update.$inc.reopenedCount = 1
    return ErrorEvent.findOneAndUpdate(
      { step: n.step, code: n.code }, update,
      { upsert: true, new: true },
    ).lean()
  },
  async list({ status, step, skip, limit }) {
    const query = {}
    if (status !== 'all') query.status = status
    if (step) query.step = step
    const [docs, total] = await Promise.all([
      // The list must stay light: ids/message/meta come only in detail;
      // the count comes from the affectedCandidateCount field.
      ErrorEvent.find(query).select('-affectedUserIds -message -meta')
        .sort({ lastSeenAt: -1 }).skip(skip).limit(limit).lean(),
      ErrorEvent.countDocuments(query),
    ])
    return { docs, total }
  },
  getById: (id) => ErrorEvent.findById(id).lean(),
  resolve: (id, now) => ErrorEvent.findByIdAndUpdate(
    id, { $set: { status: 'resolved', resolvedAt: now } }, { new: true },
  ).lean(),
  resolveByStepCode: (step, code, now) => ErrorEvent.findOneAndUpdate(
    { step, code, status: 'open' },
    { $set: { status: 'resolved', resolvedAt: now } },
    { new: true },
  ).lean(),
}

const defaultTracker = createErrorTracker(mongooseStore)

// If the DB is down, buffer (database-step events can be written to the DB only
// when the DB returns). Cap 50 — the buffer itself will not become a leak.
const pendingBuffer = []
export function pendingErrorCount() { return pendingBuffer.length }

export async function recordError(input) {
  try {
    if (mongoose.connection.readyState !== 1) {
      if (pendingBuffer.length < 50) pendingBuffer.push(input)
      console.error('[ErrorTracking] DB not connected — error kept in buffer:',
        input?.step, input?.code)
      return null
    }
    return await defaultTracker.recordError(input)
  } catch (err) {
    console.error('[ErrorTracking] recordError fail (non-fatal):', err?.message || err)
    return null
  }
}

export async function flushPendingErrors() {
  if (mongoose.connection.readyState !== 1 || !pendingBuffer.length) return 0
  const batch = pendingBuffer.splice(0, pendingBuffer.length)
  let flushed = 0
  for (const input of batch) {
    if (await defaultTracker.recordError(input)) flushed++
  }
  return flushed
}

export const listErrors = defaultTracker.listErrors
export const getError = defaultTracker.getError
export const resolveError = defaultTracker.resolveError
export const resolveErrorByStepCode = defaultTracker.resolveErrorByStepCode
export default recordError
