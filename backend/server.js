import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import dotenv from 'dotenv'
import mongoose from 'mongoose'
import rateLimit from 'express-rate-limit'
import multer from 'multer'
import otpRoutes from './routes/otpRoutes.js'
import assessmentRoutes from './routes/assessmentRoutes.js'
import knowledgeBaseRoutes from './routes/knowledgeBaseRoutes.js'
import resumeAgentRoutes from './routes/resumeAgentRoutes.js'
import linkedinAgentRoutes from './routes/linkedinAgentRoutes.js'
import adminRoutes from './routes/adminRoutes.js'
import reportJobRoutes, { releaseRunningJobsForShutdown } from './routes/reportJobRoutes.js'
import feedbackRoutes from './routes/feedbackRoutes.js'
import analyticsRoutes from './routes/analyticsRoutes.js'
import AppSettings, { getGlobalSettings, DEFAULT_SOCIAL_LINKS_CONFIG, normalizeSocialLinksConfig } from './models/AppSettings.js'
import User from './models/User.js'
import { getPublicReportById, getPublicReportPdfById } from './controllers/assessmentController.js'
import { redeemAccessCode } from './controllers/adminAccessCodeController.js'
import { userSessionGuard } from './utils/userAuth.js'
import { initMarketAutoScheduler } from './jobs/marketJd/marketAutoScheduler.js'
import { syncDbApiKeys } from './ai/gateway/roundRobinKeyManager.js'
import { apifyKeyPool } from './utils/smartKeyPool.js'
import { syncRuntimeEngineConfigFromDb } from './controllers/adminDynamicController.js'
import { mongoConnectOptions } from './utils/mongoPool.js'
import { gzipJson } from './utils/gzipJson.js'
import { wrapRouter } from './utils/asyncHandler.js' // Round17 async-crash class
import { sanitizeMongoInputs } from './utils/sanitizeMongoInputs.js' // Round18 shared (multipart bhi)
import { recordError, flushPendingErrors } from './services/errorTracking.js'
import {
  collectHealthReport, healthTransitionRecorder,
  createDbReconnectManager, connectWithRetry, startHealthSelfCheck,
} from './services/healthCheck.js'

// Load environment variables
dotenv.config()

const app = express()
wrapRouter(app) // Round17: app-level async handler throw = honest 500, process crash nahi (4-arg error handler wrap nahi hota)
const PORT = process.env.PORT || 5000

// Watchdog heartbeat (supervisor.js): if the event loop spins, this
// interval stops firing and the supervisor restarts the worker.
if (typeof process.send === 'function') {
  const sendHeartbeat = () => {
    try {
      const m = process.memoryUsage()
      process.send({
        type: 'heartbeat',
        rssMb: Math.round(m.rss / 1048576),
        heapMb: Math.round(m.heapUsed / 1048576),
      })
    } catch {}
  }
  setInterval(sendHeartbeat, 5000).unref?.()
  sendHeartbeat()
}

// Listen-first readiness (27 Dec 2026 freeze/502): the port opens before
// Mongo connects, so a cold start answers /health/live immediately and
// API calls get a fast honest 503 (retry in seconds) instead of hanging
// until the admin proxy returns 502. Set true once Mongo is connected.
// Round12: gate middleware CORS ke BAAD mount hai (neeche) — pehle gate
// sabse pehle tha, cold-start 503 par CORS headers hi nahi jaate the aur
// browser use CORS block dikha kar candidate screen freeze kar deta tha
// (wahi 27 Dec class, sirf cold-start window mein bacha hua).
let dbReady = false

// Trust reverse proxy for accurate req.ip on Render
app.set('trust proxy', 1)

// Hardening: Disable x-powered-by header
app.disable('x-powered-by')

// Security Headers Middleware
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  // Round27 API CSP: backend sirf JSON/SSE/attachment deta hai, HTML kabhi
  // nahi — default-src 'none' se API origin par script/object/form sab band.
  // Ek exception: admin prep-doc PDF inline khulta hai, wahan CSP PDF
  // viewer ko tod sakta hai, isliye us path par CSP nahi (X-Frame DENY
  // phir bhi hai). Attachment PDF/docx/CSV par CSP download nahi rokta.
  if (!req.path.includes('/prep-doc/pdf')) {
    res.setHeader('Content-Security-Policy', "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
  }
  // Round27 privacy cache: authenticated report/dossier/OTP-token response
  // par Cache-Control hi nahi tha — browser disk cache/shared device par
  // candidate data reh sakta tha. Default /api = private no-store; jo
  // handler khud Cache-Control set karta hai (avatar-proxy public, SSE
  // no-cache, access-code) woh baad mein override kar deta hai.
  // settings/public jaan-boojh kar exempt (public config, koi PII nahi).
  if (req.path.startsWith('/api/') && req.path !== '/api/settings/public') {
    res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate')
  }
  if (!['development', 'test'].includes(process.env.NODE_ENV)) { // Round22: NODE_ENV unset prod par bhi HSTS
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
  }
  next()
})

// Round18: sanitizer utils/sanitizeMongoInputs.js mein (multipart routes bhi wahi use karte hain)

// Round8: sanitizer mount parsers ke BAAD hai (neeche) — pehle yahan tha,
// req.body tab undefined hota tha, body ke $operator kabhi strip nahi hue.

// 301 redirect legacy Render browser page visits to canonical custom domain (never redirect /api/* or non-GET)
app.use((req, res, next) => {
  if (
    req.method === 'GET' &&
    !req.path.startsWith('/api') &&
    req.hostname === 'carrer-gps-asess.onrender.com'
  ) {
    return res.redirect(301, `https://careergps.crafture.me${req.originalUrl}`)
  }
  next()
})

// Parse comma-separated frontend & admin origins with trailing-slash normalization
const parseOriginList = (raw) =>
  String(raw || '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean)

const adminOrigins = [
  ...parseOriginList(process.env.ADMIN_ORIGIN),
  ...parseOriginList(process.env.ADMIN_APP_URL),
  ...parseOriginList(process.env.ADMIN_FRONTEND_URL),
]
const frontendOrigins = [
  ...parseOriginList(process.env.FRONTEND_URL),
  ...parseOriginList(process.env.CLIENT_URL),
]

// CORS — public web, external admin panels, and localhost.
// Round12 (named fix): localhost origins credentials ke saath PRODUCTION
// mein bhi allowed the — koi bhi local page candidate/admin browser se
// credentialed call kar sakta tha. Ab localhost sirf non-production mein,
// ya explicit ALLOW_LOCALHOST_CORS=1 flag par (local frontend ko prod
// backend se test karna ho to Aditya khud flag lagaye, default band).
// Operator ke env FRONTEND_URL/ADMIN_ORIGIN explicit choice hain, woh
// waise hi rehte hain.
// Round22 fail-closed: NODE_ENV unset/staging par pehle localhost CORS
// credentialed khula tha (adminAuth Round8 jaisa hi class). Ab sirf
// explicit development/test, ya Aditya ka ALLOW_LOCALHOST_CORS=1 flag.
const localhostCorsAllowed = () =>
  ['development', 'test'].includes(process.env.NODE_ENV) || process.env.ALLOW_LOCALHOST_CORS === '1'
const allowedOrigins = [
  'https://careergps.crafture.me',
  'https://careergps.admin.crafture.me',
  'https://admin.crafture.me',
  'https://career-gps-admin.crafture.workers.dev',
  'https://crafture.me',
  'https://www.crafture.me',
  ...(localhostCorsAllowed()
    ? ['http://localhost:5173', 'http://localhost:5174', 'http://localhost:4173']
    : []),
  ...frontendOrigins,
  ...adminOrigins,
].filter(Boolean)

// CORS headers on EVERY response, including errors (27 Dec live bug):
// a 401/429/500 without these headers shows in the browser as a CORS
// block and the candidate screen freezes with no usable message.
const RENDER_FALLBACK_ORIGINS = new Set([
  'https://carrer-gps-asess.onrender.com',
  'https://carrer-gps-asess-backend.onrender.com',
])
const isOriginAllowed = (origin) => {
  if (!origin) return true
  const o = origin.replace(/\/$/, '')
  return allowedOrigins.some((a) => a.replace(/\/$/, '') === o)
    || (localhostCorsAllowed() && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o))
    || /^https:\/\/([a-z0-9-]+\.)*crafture\.(me|workers\.dev)$/i.test(o)
    || RENDER_FALLBACK_ORIGINS.has(o) // Round13: purana regex kisi bhi *carrer-gps*.onrender.com ko credentialed allow karta tha — woh service naam koi bhi register kar sakta hai. Sirf apne exact hosts.
}
app.use((req, res, next) => {
  const origin = req.headers.origin
  if (origin && isOriginAllowed(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Access-Control-Allow-Credentials', 'true')
    res.setHeader('Vary', 'Origin')
  }
  next()
})

app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true)
    const normalizedOrigin = origin.replace(/\/$/, '')
    const isAllowed = allowedOrigins.some((allowed) => allowed.replace(/\/$/, '') === normalizedOrigin)
    const isLocalhost = localhostCorsAllowed()
      && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(normalizedOrigin)
    const isCraftureSubdomain = /^https:\/\/([a-z0-9-]+\.)*crafture\.(me|workers\.dev)$/i.test(normalizedOrigin)
    const isRenderFallback = RENDER_FALLBACK_ORIGINS.has(normalizedOrigin) // Round13 exact-host, upar wala comment

    if (isAllowed || isLocalhost || isCraftureSubdomain || isRenderFallback) {
      return callback(null, true)
    }
    callback(null, false) // no CORS headers for blocked origins; never throw (error page would lose headers)
  },
  credentials: true,
  // Round14: x-user-token gayab tha — ReportChatbot chat-stream par woh
  // header bhejta hai, cross-origin preflight browser wahin block kar
  // deta tha (Authorization saath hone par bhi). x-session-id bhi asal
  // istemal mein hai (scrape/cost attribution).
  allowedHeaders: ['Content-Type', 'Authorization', 'x-admin-token', 'x-admin-api-key', 'x-user-token', 'x-session-id', 'x-requested-with'],
}))

// DB readiness gate — CORS ke baad (Round12, upar wala comment dekho).
app.use((req, res, next) => {
  if (dbReady || req.path.startsWith('/health')) return next()
  return res.status(503).json({
    success: false,
    message: 'Server is starting. Please retry in a few seconds.',
    retryAfterSeconds: 5,
  })
})

// Reduce JSON/URL-encoded payload limit to 2mb (Multer manages 10mb file uploads separately)
// Bigger limit for widget feedback images (data URLs), only on this path
app.use('/api/feedback/widget', express.json({ limit: '8mb' }))
app.use(express.json({ limit: '2mb' }))
app.use(express.urlencoded({ limit: '2mb', extended: true }))

// NoSQL sanitizer AFTER body parsers (Round8 pinpoint: pehle parser se
// pehle mount tha, isliye JSON body sanitize hoti hi nahi thi).
app.use((req, _res, next) => {
  if (req.body && typeof req.body === 'object') req.body = sanitizeMongoInputs(req.body)
  if (req.query && typeof req.query === 'object') req.query = sanitizeMongoInputs(req.query)
  if (req.params && typeof req.params === 'object') req.params = sanitizeMongoInputs(req.params)
  next()
})

// Round8 honest waiting: har 429 ke saath retryAfterSeconds + Retry-After
// header, taaki UI sach wala countdown dikhaye, user andhere mein drop na ho.
export const rateLimitHandler = (message) => (req, res) => {
  const reset = req.rateLimit?.resetTime ? new Date(req.rateLimit.resetTime).getTime() : Date.now() + 60_000
  const retryAfterSeconds = Math.max(1, Math.ceil((reset - Date.now()) / 1000))
  return res.status(429).set('Retry-After', String(retryAfterSeconds)).json({
    success: false, code: 'RATE_LIMITED', retryAfterSeconds, message,
  })
}

const isExemptAdminOrHealth = (req) => {
  const p = String(req.originalUrl || req.path || '')
  return p.startsWith('/health') || p.startsWith('/api/admin')
}

// AI Evaluation & Heavy Job Limiter (15 req / 15 min per IP)
const aiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.method === 'GET' || isExemptAdminOrHealth(req),
  handler: rateLimitHandler('Many people are using Career GPS right now. Your place is safe — please wait for the countdown and try again.'),
})

// Feedback Limiter (10 req / 15 min per IP)
const feedbackLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: rateLimitHandler('Too many feedback submissions. Please wait for the countdown and try again.'),
})

// JSON gzip (admin payload 11x smaller; SSE/CSV/PDF untouched, GZIP_JSON=off rollback)
app.use(gzipJson)

// Mount rate limiters on public entrypoints
app.use('/api/assessment', aiLimiter)
// /api/report-jobs has its own limiters (create strict, poll-sized reads);
// the AI limiter here froze the loading screen's resume checks.
app.use('/api/resume-agent', aiLimiter)
app.use('/api/linkedin-agent', aiLimiter)
app.use('/api/feedback', feedbackLimiter)

// Round8: public report/PDF pehle unlimited the — PDF render CPU-heavy hai,
// ek IP loop se Render free saturate ho sakta tha. Candidate ka normal
// use (report kholna + PDF) is budget ke andar aaram se hai.
const publicReportLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false,
  handler: rateLimitHandler('Too many report requests. Please wait for the countdown and try again.'),
})
const publicPdfLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, max: 15, standardHeaders: true, legacyHeaders: false,
  handler: rateLimitHandler('Too many PDF downloads. Please wait for the countdown and try again.'),
})
app.use('/api/report/:id/pdf', publicPdfLimiter)
app.use('/api/report/:id', publicReportLimiter)

// Mount routes
app.use('/api/otp', otpRoutes)
app.use('/api/assessment', assessmentRoutes)
app.use('/api/knowledge-base', knowledgeBaseRoutes)
app.use('/api/admin/knowledge-base', knowledgeBaseRoutes) // Admin unified alias
app.use('/api/resume-agent', resumeAgentRoutes)
app.use('/api/linkedin-agent', linkedinAgentRoutes)
app.use('/api/admin', adminRoutes)
app.use('/api/report-jobs', reportJobRoutes)
app.use('/api/feedback', feedbackRoutes)
app.use('/api/analytics', analyticsRoutes)

// Public Teaser & CTA Settings
// Round16: teaser-config par limiter laga tha, iski behen settings/public
// unauth + unlimited DB hit bachi thi (report load par 1 call normal).
const publicSettingsLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, max: 120, standardHeaders: true, legacyHeaders: false,
  handler: rateLimitHandler('Too many settings requests. Please wait for the countdown and try again.'),
})
app.get('/api/settings/public', publicSettingsLimiter, async (_req, res) => {
  try {
    const s = await getGlobalSettings()
    return res.status(200).json({
      teaserModeEnabled: Boolean(s.teaserModeEnabled),
      teaserVisiblePercent: Number(s.teaserVisiblePercent ?? 50),
      bookingUrl: s.callBookingUrl || 'https://superprofile.bio/bookings/crafture?sessionId=678f9349e36a40199ee74cbe',
      whatsappNumber: s.whatsappCtaNumber || '',
      ctaHeadline: s.ctaHeadline || '50% Preview — Unlock Your Complete Career GPS Report & Updated ATS Resume',
      ctaSubtext: s.ctaSubtext || 'Book your free 15-min strategy call or message us on WhatsApp to unlock all bullet rewrites, missing keywords, LinkedIn positioning & your updated ATS resume.',
      ctaButtonLabel: s.ctaButtonLabel || 'Book Free 1:1 Strategy Call',
      communityUrl: s.communityUrl || 'https://www.linkedin.com/company/crafture',
      socialLinks: {
        linkedin: s.socialLinks?.linkedin || 'https://www.linkedin.com/company/crafture',
        instagram: s.socialLinks?.instagram || 'https://www.instagram.com/crafture.ai',
        youtube: s.socialLinks?.youtube || 'https://www.youtube.com/@crafture',
        website: s.socialLinks?.website || 'https://crafture.in',
      },
      socialLinksConfig: normalizeSocialLinksConfig(s.socialLinksConfig),
    })
  } catch {
    return res.status(200).json({
      teaserModeEnabled: true, // fail-closed: settings fail = teaser ON
      teaserVisiblePercent: 50,
      bookingUrl: 'https://superprofile.bio/bookings/crafture?sessionId=678f9349e36a40199ee74cbe',
      whatsappNumber: '',
      ctaHeadline: '50% Preview — Unlock Your Complete Career GPS Report & Updated ATS Resume',
      ctaSubtext: 'Book your free 15-min strategy call or message us on WhatsApp to unlock all bullet rewrites, missing keywords, LinkedIn positioning & your updated ATS resume.',
      ctaButtonLabel: 'Book Free 1:1 Strategy Call',
      communityUrl: 'https://www.linkedin.com/company/crafture',
      socialLinks: {
        linkedin: 'https://www.linkedin.com/company/crafture',
        instagram: 'https://www.instagram.com/crafture.ai',
        youtube: 'https://www.youtube.com/@crafture',
        website: 'https://crafture.in',
      },
      socialLinksConfig: DEFAULT_SOCIAL_LINKS_CONFIG,
    })
  }
})

// Access-code redeem: OTP-verified candidate only, unlocks own report only.
app.post('/api/report/redeem-code', userSessionGuard, redeemAccessCode)

// Public Shareable Report Route (zero extra DB storage; reads from existing User/Assessment record)
app.get('/api/report/:id', getPublicReportById)
app.get('/api/report/:id/pdf', getPublicReportPdfById)

// Booking Webhook Auto-Sync (SuperProfile / Calendly)
// Round9: webhook par koi limiter nahi tha (DB write + user lookup loop).
const webhookLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false,
  handler: rateLimitHandler('Too many webhook calls. Please wait for the countdown and try again.'),
})
app.post('/api/webhooks/booking', webhookLimiter, async (req, res) => {
  try {
    // Webhook spoof guard (27 Dec fault-injection): if BOOKING_WEBHOOK_SECRET is set,
    // the header must match (the same secret must be entered in SuperProfile/Calendly).
    // If not set, the old flow runs (fallback) —
    // the webhook only marks callBooked, it does NOT unlock the report,
    // so there is no leak risk, only fake-booking risk. Setting the secret
    // is a one-step job for Aditya (flag in audit report).
    const webhookSecret = (process.env.BOOKING_WEBHOOK_SECRET || '').trim()
    if (!webhookSecret && !['development', 'test'].includes(process.env.NODE_ENV)) { // Round22 unset par bhi flag
      // Fail-closed nahi kiya: secret SuperProfile mein set na ho to asal
      // booking sync toot jaayega. Webhook sirf callBooked mark karta hai,
      // report unlock nahi — par Aditya ko subah dikhna chahiye.
      console.warn('[Webhook/booking] ADMIN_FLAG booking_webhook_secret_missing: BOOKING_WEBHOOK_SECRET set nahi hai')
    }
    if (webhookSecret) {
      const given = String(req.headers['x-webhook-secret'] || req.headers['x-booking-secret'] || '')
      const a = Buffer.from(given), bBuf = Buffer.from(webhookSecret)
      const { timingSafeEqual } = await import('node:crypto')
      if (a.length !== bBuf.length || !timingSafeEqual(a, bBuf)) {
        return res.status(401).json({ success: false, message: 'Invalid webhook secret.' })
      }
    }
    const b = req.body || {}
    const rawEmail =
      b.email ||
      b.payload?.email ||
      b.invitee?.email ||
      b.customer?.email ||
      b.data?.email ||
      b.attendee?.email ||
      ''
    const rawPhone =
      b.phone ||
      b.mobile ||
      b.phoneNumber ||
      b.payload?.phone ||
      b.customer?.phone ||
      b.data?.phone ||
      ''

    const normalizedEmail = String(rawEmail).trim().toLowerCase()
    const digits = String(rawPhone).replace(/\D/g, '')
    const last10 = digits.length >= 10 ? digits.slice(-10) : ''

    if (!normalizedEmail && !last10) {
      return res.status(400).json({ success: false, message: 'Booking payload must include email or phone.' })
    }

    let user = null
    if (normalizedEmail) {
      user = await User.findOne({ email: normalizedEmail })
    }
    if (!user && last10) {
      user = await User.findOne({
        $or: [
          { 'answers.phone': new RegExp(`${last10}$`) },
          { 'resumeJson.candidate.phone': new RegExp(`${last10}$`) },
        ],
      })
    }

    if (!user) {
      return res.status(200).json({ success: true, matched: false, message: 'No matching candidate found.' })
    }

    const now = new Date()
    user.callBooked = true
    if (!user.callBookedAt) user.callBookedAt = now
    // Round16 stage-regress: webhook replay / doosri booking delivered-
    // converted-unlocked lead ko wapas call_booked kar deti thi (CRM
    // peeche). Stage sirf aage badhega; lost/placed bhi peeche nahi.
    const ADVANCED_STAGES = ['follow_up', 'unlocked', 'converted', 'lost', 'contacted', 'scheduled', 'placed']
    const keepStage = ADVANCED_STAGES.includes(user.pipelineStage)
    if (!keepStage) user.pipelineStage = 'call_booked'
    user.answers = user.answers || {}
    user.answers.callBooked = true
    user.answers.leadPipeline = {
      ...(user.answers.leadPipeline || {}),
      stage: keepStage ? user.pipelineStage : 'call_booked',
      lastContactedAt: now,
      updatedAt: now,
    }
    user.markModified('answers')
    await user.save()

    // Round11: unauth webhook response mein userId/pipeline leak band
    // (secret unset ho to email->userId oracle banta tha). SuperProfile
    // ko sirf matched chahiye.
    return res.status(200).json({ success: true, matched: true })
  } catch (err) {
    console.error('[Webhook/booking] Error:', err)
    return res.status(500).json({ success: false, message: 'Failed to process booking webhook.' })
  }
})

// Health Check — the real state, not just alive (25 Dec 2026).
// database / queue / llm: each part ok|dikkat with plain detail.
// If the database is down, 503 (traffic/host learns the truth, gets a chance
// to restart); on other problems 200 + status DIKKAT (so an LLM key does not
// cause a restart loop). A problem transition is recorded in error tracking,
// and resolves itself when fixed.
// PERF: health used to ping the DB every time (~330ms away); 10s cache.
let _healthCache = { at: 0, report: null }
let _healthInFlight = null // Round16 single-flight: cache expiry par 100 concurrent /health = 100 DB ping stampede tha
app.get('/health', async (req, res) => {
  try {
    let report
    if (_healthCache.report && Date.now() - _healthCache.at < 10 * 1000) {
      report = _healthCache.report
    } else {
      if (!_healthInFlight) {
        _healthInFlight = collectHealthReport()
          .then((r) => { _healthCache = { at: Date.now(), report: r }; return r })
          .finally(() => { _healthInFlight = null })
      }
      report = await _healthInFlight
    }
    void healthTransitionRecorder.observe(report)
    const httpStatus = report.checks.database.status === 'ok' ? 200 : 503
    const commitSha = process.env.RENDER_GIT_COMMIT || process.env.GIT_SHA || process.env.VERCEL_GIT_COMMIT_SHA || null
    const buildTime = process.env.BUILD_TIME || null
    return res.status(httpStatus).json({
      ...report,
      commitSha,
      buildTime,
      message: report.ok
        ? 'Career GPS API is running smoothly.'
        : `There is a problem: ${report.dikkat.join(', ')} — details are in checks.`,
    })
  } catch (err) {
    console.error('[Health] Report fail:', err?.message || err)
    return res.status(503).json({ status: 'DIKKAT', ok: false, dikkat: ['health_check'] })
  }
})

// Liveness: whether the process is alive, only that (for host restart).
app.get('/health/live', (req, res) => {
  res.status(200).json({
    status: 'UP',
    uptimeSeconds: Math.round(process.uptime()),
    commitSha: process.env.RENDER_GIT_COMMIT || process.env.GIT_SHA || process.env.VERCEL_GIT_COMMIT_SHA || null,
    buildTime: process.env.BUILD_TIME || null,
  })
})

// ─── Global Error Handler ─────────────────────────────────────────────────────
// Must define 4 arguments (err, req, res, next) so Express treats it as error middleware
app.use((err, req, res, next) => {
  if (res.headersSent) {
    return next(err)
  }

  // 1. Multer upload errors (File size limits, unexpected fields, etc.)
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        success: false,
        message: 'File is too large. Please upload a PDF or DOCX under 10MB.',
      })
    }
    return res.status(400).json({
      success: false,
      message: 'Invalid file upload. Please upload a single PDF or DOCX resume.',
    })
  }

  // 2. Unsupported file type errors from Multer fileFilter (e.g., .png, .exe, .zip)
  if (
    err.message &&
    (err.message.includes('Only PDF') ||
      err.message.includes('supported') ||
      err.message.includes('allowed'))
  ) {
    return res.status(400).json({
      success: false,
      message: err.message,
    })
  }

  // 3. Malformed JSON payload errors from body-parser
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      success: false,
      message: 'Invalid request payload.',
    })
  }

  // 4. Other explicit client/validation errors (HTTP 400–499)
  if (err.status && err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({
      success: false,
      message: err.message || 'Bad request.',
    })
  }

  // 5. Unhandled internal server errors (HTTP 500)
  // Log err.stack internally ONLY; never leak database or stack details to the client
  console.error('[UnhandledServerError]', err?.stack || err?.message || err)
  return res.status(500).json({
    success: false,
    message: 'Something went wrong. Please try again.',
  })
})

// Database Connection & Server Startup
const startServer = async () => {
  // Open the port FIRST (cold-start fix above): Render marks the service
  // live and /health/live answers while Mongo is still connecting.
  const server = app.listen(PORT, () => {
    console.log(`Server is currently listening on port ${PORT}`)
  })
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`\n[Server Error] Port ${PORT} is already in use by another process.`)
      console.error(`To release port ${PORT} on Windows PowerShell, run:`)
      console.error(`  Get-Process -Id (Get-NetTCPConnection -LocalPort ${PORT}).OwningProcess | Stop-Process -Force\n`)
    } else {
      console.error('[Server Error]', err)
    }
    process.exit(1)
  })
  try {
    const mongoUri = process.env.MONGO_URI || 'mongodb://localhost:27017/career-gps'
    // Explicit pool (utils/mongoPool.js): default maxPoolSize 100/instance
    // would eat the Atlas M0 ~500 total limit; for a queue of 4 reports,
    // 15 is enough. Override via env: MONGO_MAX_POOL_SIZE etc.
    // If the DB is down for a short while at startup, a few tries with backoff;
    // if it still does not connect, exit(1) — the host (Render/systemd/supervisor)
    // will restart the process.
    await connectWithRetry(() => mongoose.connect(mongoUri, mongoConnectOptions()))
    dbReady = true
    console.log('Successfully connected to MongoDB database.')

    // Write the error events buffered during DB-down now. At runtime, if the
    // connection breaks: record + backoff reconnect (recover on its own);
    // on reconnect: flush + DB error groups resolve themselves. recordError
    // never throws; these listeners cannot crash the server.
    void flushPendingErrors()
    const dbReconnect = createDbReconnectManager({
      connect: () => mongoose.connect(mongoUri, mongoConnectOptions()),
    })
    mongoose.connection.on('disconnected', () => { dbReady = false; dbReconnect.onDisconnected() })
    mongoose.connection.on('error', (err) => {
      void recordError({ step: 'database', code: 'DB_RUNTIME_ERROR', message: err?.message || String(err) })
    })
    mongoose.connection.on('connected', () => { dbReady = true; dbReconnect.onConnected() })
    mongoose.connection.on('reconnected', () => { dbReady = true; dbReconnect.onConnected() })
    // Self-check: every minute health + problem record/resolve +
    // cleanup of stuck orphan jobs.
    startHealthSelfCheck()

    await syncDbApiKeys()
    await syncRuntimeEngineConfigFromDb()
    try {
      const settingsDoc = await AppSettings.findOne({ key: 'global' }).select('apiKeys').lean()
      const savedApifyKeys = Array.isArray(settingsDoc?.apiKeys?.apify) ? settingsDoc.apiKeys.apify : []
      for (const k of savedApifyKeys) {
        if (typeof k === 'string' && k.trim()) apifyKeyPool.addKey(k.trim(), true)
      }
    } catch (_apErr) {
      console.warn('[Startup] Apify DB key sync warning:', _apErr.message)
    }

    initMarketAutoScheduler()

    // Graceful Shutdown on SIGTERM (Render/Kubernetes) and SIGINT (Ctrl+C)
    const shutdown = async (signal) => {
      console.log(`\n[Server] Received ${signal}. Initiating graceful shutdown...`)

      // 10-second timeout fallback to prevent hung connections from stalling exit
      const forceExitTimer = setTimeout(() => {
        console.error('[Server] Forceful shutdown initiated after 10s timeout.')
        process.exit(1)
      }, 10000)
      forceExitTimer.unref()

      try {
        // 0. Running report jobs wapas queued + lease clear (27 Dec
        // night): next boot sweep checkpoint se resume karega, dobara
        // paisa nahi. Freeze/SIGKILL mein ye chal nahi sakta — wahan
        // lease expiry + sweep hi rasta hai.
        await Promise.race([
          releaseRunningJobsForShutdown().catch(() => {}),
          new Promise((r) => setTimeout(r, 3000)),
        ])

        // 1. Stop accepting new HTTP requests and drain active sockets
        await new Promise((resolve, reject) => {
          server.close((err) => {
            if (err) return reject(err)
            resolve()
          })
        })
        console.log('[Server] HTTP server closed.')

        // 2. Disconnect from MongoDB
        await mongoose.connection.close(false)
        console.log('[Server] MongoDB connection closed.')

        clearTimeout(forceExitTimer)
        process.exit(0)
      } catch (err) {
        console.error('[Server] Error during graceful shutdown:', err)
        clearTimeout(forceExitTimer)
        process.exit(1)
      }
    }

    process.on('SIGTERM', () => shutdown('SIGTERM'))
    process.on('SIGINT', () => shutdown('SIGINT'))

    // No zombie process on crash: record and exit(1) cleanly, so the
    // host (Render/systemd/scripts/supervise.js) restarts it on its own.
    const crashExit = (kind, err) => {
      console.error(`[Server] ${kind} — exiting for restart:`, err?.stack || err)
      Promise.race([
        recordError({
          step: 'other', code: 'PROCESS_CRASH',
          message: `${kind}: ${err?.message || String(err)}`,
        }),
        new Promise((r) => setTimeout(r, 2000)),
      ]).finally(() => process.exit(1))
    }
    process.on('uncaughtException', (err) => crashExit('uncaughtException', err))
    // Do NOT crash the entire live server on a single unhandled promise rejection
    // (e.g., transient LLM/network timeout or background fire-and-forget error).
    // Log + record cleanly so active users and Admin stay alive without 502/503 restarts.
    process.on('unhandledRejection', (err) => {
      console.error('[Server] unhandledRejection (contained, not exiting):', err?.stack || err)
      void recordError({
        step: 'other', code: 'UNHANDLED_REJECTION',
        message: `unhandledRejection: ${err?.message || String(err)}`,
      }).catch(() => {})
    })
  } catch (error) {
    console.error('Failed to initialize connection or start server:', error)
    // Capture: if a startup step AFTER connect fails, the DB is up and the
    // event will be written. If connect itself fails, the DB is down — the event
    // stays only in buffer/console and goes with the process exit; in that
    // case the console log above is the only proof (no false guarantee).
    await recordError({
      step: 'database', code: 'DB_CONNECT_FAILED',
      message: error?.message || String(error),
    }).catch(() => {})
    process.exit(1)
  }
}

startServer()
