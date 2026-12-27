/**
 * Error tracking service (25 Dec 2026 prod-ready pass).
 *
 * recordError({ step, code, message, userId?, reportRef?, meta? })
 * - KABHI throw nahi karta: error tracking khud kabhi report/deliver/
 *   redeem ko nahi gira sakta. Fail ho to console + null return.
 * - Same step+code dobara aaye to count++, lastSeenAt update,
 *   affectedUserIds mein naya candidate id judta hai (distinct count).
 * - Resolved error dobara aaye to khud reopen ho jata hai
 *   (status open, reopenedCount++) — "fix kaam nahi kiya" dikhega.
 * - PRIVACY: email / resume text / LinkedIn URL / coupon code / token
 *   kabhi store nahi hota. Sanitizer meta ke private keys drop karta
 *   hai aur message/meta strings se email + URL hata deta hai.
 *   Sirf userId/reportRef ids rehte hain.
 * - DB hi down ho (database step) to event memory buffer mein rehta
 *   hai (cap 50) aur connection wapas aane par flushPendingErrors()
 *   use likh deta hai — server.js connect/reconnect par bulata hai.
 *
 * Store-agnostic hai (accessCodeService wala pattern): controller/
 * capture points default Mongoose store use karte hain, tests
 * in-memory store wire karke yahi logic chalate hain. Zero paid calls.
 */
import mongoose from 'mongoose'
import ErrorEvent, { ERROR_STEPS } from '../models/ErrorEvent.js'

export { ERROR_STEPS }

// ── Plain-language summaries ────────────────────────────────────────────────
// Admin list mein technical code nahi, ye line dikhegi. Code-specific
// pehle, phir step ka generic.
const CODE_SUMMARIES = {
  SHIP_GATE_BLOCKED: 'Report quality gate par ruka — candidate ko bhejna roka gaya (admin check chahiye)',
  LINKEDIN_SCRAPE_FAILED: 'LinkedIn profile nahi khula — report bina LinkedIn data ke bana',
  COUPON_INVALID: 'Candidate ne galat coupon code dala',
  COUPON_ALREADY_USED: 'Coupon code pehle hi use ho chuka tha, dobara try hua',
  COUPON_EXPIRED_OR_REVOKED: 'Coupon code expire/revoke ho chuka tha, candidate ne use karna chaha',
  COUPON_RATE_LIMITED: 'Ek candidate ne bahut baar galat coupon try kiya — kuch der roka gaya',
  COUPON_REDEEM_FAILED: 'Coupon lagane mein server error aaya — candidate ka report unlock nahi hua',
  PREP_GENERATE_FAILED: 'Interview prep document nahi ban paya',
  PREP_PDF_FAILED: 'Prep document ki PDF nahi ban payi',
  REPORT_PDF_FAILED: 'Report ki PDF nahi ban payi — candidate download nahi kar paya',
  DB_CONNECT_FAILED: 'Database se connection nahi bana — server start/connect fail',
  DB_DISCONNECTED: 'Database connection beech mein toot gaya',
  DB_RUNTIME_ERROR: 'Database ne error diya',
  ADMIN_LOGIN_FAILED: 'Admin login par galat password try hua',
  ADMIN_LOGIN_LOCKED: 'Admin login par baar baar galat password try ho raha hai — kuch der ke liye roka gaya',
  REPORT_GENERATION_FAILED: 'Candidate ka report bante bante ruk gaya — report nahi ban paya',
  DIAGNOSIS_FAILED: 'Report diagnosis wala hissa fail hua — report bina poori diagnosis ke bana',
  RESUME_REWRITE_FAILED: 'Resume rewrite fail hua — purani/original bullets ke saath report bana, admin check chahiye',
  RESUME_DOCX_FAILED: 'ATS resume ki Word file nahi ban payi — admin candidate ko bhej nahi paya',
  JD_SCRAPE_FAILED: 'Job-market data scrape fail hua — purana market data hi chal raha hai',
  HEALTH_DB_DOWN: 'Health check: database connection down hai — server khud reconnect try kar raha hai',
  HEALTH_QUEUE_STUCK: 'Health check: report queue mein job atka hua lag raha hai',
  HEALTH_LLM_NOT_CONFIGURED: 'Health check: AI model (OpenRouter) ki key configured nahi hai — report nahi banega',
  HEALTH_LLM_FAILING: 'Health check: AI model ki aakhri call fail hui thi',
  PROCESS_CRASH: 'Server process crash ho gaya — host use apne aap dobara utha raha hai',
  JOB_STUCK_RECOVERED: 'Atka hua report job saaf kar diya gaya — candidate dobara try kar sakta hai',
}

const STEP_SUMMARIES = {
  diagnosis: 'Report diagnosis banane mein gadbad hui',
  resume: 'Resume rewrite/check mein gadbad hui',
  linkedin: 'LinkedIn check mein gadbad hui',
  prep: 'Interview prep document mein gadbad hui',
  deliver: 'Report candidate ko bhejne/unlock karne mein gadbad hui',
  coupon: 'Coupon code mein gadbad hui',
  scrape: 'Job-market data scrape karne mein gadbad hui',
  pdf: 'PDF banane mein gadbad hui',
  database: 'Database mein gadbad hui',
  llm: 'AI model call fail hua — jawab nahi aaya',
  security: 'Security se judi gadbad hui — koi bina permission ghusne ki koshish kar sakta hai',
  other: 'Backend mein kuch gadbad hui',
}

export function plainSummary(step, code) {
  if (CODE_SUMMARIES[code]) return CODE_SUMMARIES[code]
  if (step === 'llm' && /RATE_LIMIT|429/.test(code || '')) {
    return 'AI model ki limit khatm ho gayi (rate limit) — kuch der baad khud theek hoga'
  }
  if (step === 'llm' && /TIMEOUT/.test(code || '')) {
    return 'AI model ne time par jawab nahi diya (timeout)'
  }
  return STEP_SUMMARIES[step] || STEP_SUMMARIES.other
}

// ── Sanitizers (privacy hard rule) ──────────────────────────────────────────
const PRIVATE_KEY_RE = /email|resume|password|passwd|token|secret|api[-_]?key|phone|mobile|whatsapp|linkedin|url|prompt|content|text|name|address|coupon|code_value|otp/i
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g
const URL_RE = /https?:\/\/\S+/gi
// Connection strings (DB error message mein aa sakti hain — host/user/
// password kuch nahi bachega). Mongo pehle, phir koi bhi scheme://user:pass@host.
const MONGO_URI_RE = /mongodb(?:\+srv)?:\/\/\S+/gi
const CREDENTIAL_URI_RE = /\b[a-z][a-z0-9+.-]*:\/\/[^\s/@:]+(?::[^\s/@]*)?@[^\s]+/gi
const BEARER_RE = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi
const SECRET_ASSIGN_RE = /\b(api[-_]?key|access[-_]?token|token|secret|password|passwd|otp)\s*[:=]\s*\S+/gi
// Phone: +91/91/0 prefix wala Indian mobile, 5-5 / 3-3-4 grouped, aur
// bare 10-digit mobile (6-9 se shuru). Aam counts saal/status/JD range
// (35-50, 429, 2026) isse nahi kat-te — wo chhote hain ya group shape
// alag hai. ObjectId ke andar ke digits bhi nahi kat-te (\b word ke
// beech mein nahi lagta).
const PHONE_RE = /(?:\+\d{1,3}[\s.-]?)?(?:\(\d{3}\)\s?|\d{3}[- ])\d{3}[- ]\d{4}\b|\b(?:\+91[\s-]?|91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}\b|\+\d{1,3}[\s.-]\d{4,5}[\s.-]\d{4,6}\b/g

export function sanitizeText(value, maxLen = 500) {
  return String(value ?? '')
    .replace(MONGO_URI_RE, '[mongodb-uri]')
    .replace(CREDENTIAL_URI_RE, '[uri]')
    .replace(BEARER_RE, 'Bearer [token]')
    .replace(SECRET_ASSIGN_RE, '$1=[redacted]')
    .replace(EMAIL_RE, '[email]')
    .replace(URL_RE, '[url]')
    .replace(PHONE_RE, '[phone]')
    .slice(0, maxLen)
}

export function sanitizeMeta(meta, depth = 0) {
  if (!meta || typeof meta !== 'object' || depth > 2) return {}
  const out = {}
  for (const [key, val] of Object.entries(meta).slice(0, 20)) {
    if (PRIVATE_KEY_RE.test(key)) continue
    // Number ke roop mein aaya 10-digit mobile bhi phone hi hai
    // (timestamp 13-digit hota hai, wo nahi katta).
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
  v && mongoose.Types.ObjectId.isValid(String(v)) ? String(v) : null

// reportRef sirf id jaisi string rahe — email/URL ghus hi nahi sakta.
const cleanReportRef = (v) => {
  if (!v) return null
  const s = String(v).trim()
  return /^[A-Za-z0-9_-]{1,64}$/.test(s) ? s : null
}

export function normalizeErrorInput(input = {}) {
  const step = ERROR_STEPS.includes(input.step) ? input.step : 'other'
  const code = String(input.code || 'UNSPECIFIED')
    .trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_').slice(0, 80) || 'UNSPECIFIED'
  return {
    step,
    code,
    summary: plainSummary(step, code),
    message: sanitizeText(input.message || '', 500),
    userId: validObjectId(input.userId),
    reportRef: cleanReportRef(input.reportRef),
    meta: sanitizeMeta(input.meta),
  }
}

// ── WhatsApp alert — sirf design/TODO, asal bhej NAHI ───────────────────────
// TODO (Aditya ke approval ke baad): jab koi naya step+code pehli baar
// aaye YA count 1 ghante mein 5 cross kare, to admin WhatsApp par ek
// line jaye: summary + count + admin errors page ka link. Cooldown
// per step+code (6 ghante) taaki spam na ho; number env
// ERROR_ALERT_WHATSAPP_NUMBER se. Candidate ka koi data message mein
// nahi — sirf summary/count. Abhi ye hook jaan-boojh kar no-op hai.
function maybeAlertWhatsApp(_event) { /* TODO: upar design dekho */ }

// ── Affected candidates cap ─────────────────────────────────────────────────
// affectedUserIds bina cap ke phoolta tha (common error = hazaron ids ek
// document mein, list query har baar poori array kheenchti thi). Ab sirf
// aakhri 100 ids rehte hain; kul distinct count affectedCandidateCount
// mein alag se badhta hai. Ek seema: jo id cap se bahar gir chuki hai wo
// dobara aaye to count ek baar aur badh sakta hai (distinct ka exact
// hisaab rakhne ke liye poori list rakhni padti — wahi phoolna hai).
export const AFFECTED_USER_IDS_CAP = 100

export function nextAffectedState(existingIds, existingCount, userId) {
  const ids = (Array.isArray(existingIds) ? existingIds : []).map(String)
  // Legacy doc: count field nahi hai to array ki length hi base hai.
  let count = Math.max(Number(existingCount) || 0, ids.length)
  if (!userId) return { affectedUserIds: ids.slice(-AFFECTED_USER_IDS_CAP), affectedCandidateCount: count }
  const id = String(userId)
  if (!ids.includes(id)) {
    ids.push(id)
    count += 1
  }
  return { affectedUserIds: ids.slice(-AFFECTED_USER_IDS_CAP), affectedCandidateCount: count }
}

// ── Store interface ─────────────────────────────────────────────────────────
// store.upsertGrouped(normalized, now) -> doc (count/first/last/status sambhala hua)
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

  // Health auto-recovery: dikkat theek ho jaye to usi step+code wala
  // group khud resolved mark ho jaye. Kabhi throw nahi karta.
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
export const toIst = (d) => (d ? `${istFmt.format(new Date(d))} IST` : null)

export function shapeError(doc, { detail = false } = {}) {
  const affected = Array.isArray(doc.affectedUserIds) ? doc.affectedUserIds : []
  const base = {
    id: String(doc._id),
    step: doc.step,
    code: doc.code,
    summary: doc.summary,
    count: doc.count,
    status: doc.status,
    reopenedCount: doc.reopenedCount || 0,
    // Kul distinct count alag field mein hai (ids cap 100 hai); legacy
    // doc par field na ho to array length hi sach hai.
    affectedCandidateCount: Math.max(Number(doc.affectedCandidateCount) || 0, affected.length),
    firstSeenAt: doc.firstSeenAt ? new Date(doc.firstSeenAt).toISOString() : null,
    lastSeenAt: doc.lastSeenAt ? new Date(doc.lastSeenAt).toISOString() : null,
    firstSeenIst: toIst(doc.firstSeenAt),
    lastSeenIst: toIst(doc.lastSeenAt),
    resolvedAt: doc.resolvedAt ? new Date(doc.resolvedAt).toISOString() : null,
  }
  if (!detail) return base
  return {
    ...base,
    // Detail mein asal (sanitized) message + meta; ids hi, private data nahi.
    message: doc.message || '',
    meta: sanitizeMeta(doc.meta || {}),
    lastUserId: doc.lastUserId ? String(doc.lastUserId) : null,
    lastReportRef: doc.lastReportRef || null,
    // EK contract (25 Dec fix round): UI yahi shape padhta hai —
    // reportRefs = affected report/job ids (abhi aakhri wala store
    // hota hai), affectedUserIds = aakhri 100 candidate ids.
    reportRefs: doc.lastReportRef ? [String(doc.lastReportRef)] : [],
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
        // Cap wala hisaab: aakhri 100 ids + kul count alag field mein.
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
      // List halki rahe: ids/message/meta sirf detail mein aate hain,
      // count affectedCandidateCount field se milta hai.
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

// DB down ho to buffer (database-step events DB mein tabhi likhe ja
// sakte hain jab DB wapas aaye). Cap 50 — buffer khud leak nahi banega.
const pendingBuffer = []
export function pendingErrorCount() { return pendingBuffer.length }

export async function recordError(input) {
  try {
    if (mongoose.connection.readyState !== 1) {
      if (pendingBuffer.length < 50) pendingBuffer.push(input)
      console.error('[ErrorTracking] DB connected nahi — error buffer mein rakha:',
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
