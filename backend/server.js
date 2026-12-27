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
import reportJobRoutes from './routes/reportJobRoutes.js'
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
import { recordError, flushPendingErrors } from './services/errorTracking.js'
import {
  collectHealthReport, healthTransitionRecorder,
  createDbReconnectManager, connectWithRetry, startHealthSelfCheck,
} from './services/healthCheck.js'

// Load environment variables
dotenv.config()

const app = express()
const PORT = process.env.PORT || 5000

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
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
  }
  next()
})

// Recursive NoSQL Injection Sanitizer
function sanitizeMongoInputs(obj) {
  if (!obj || typeof obj !== 'object') return obj
  if (Array.isArray(obj)) return obj.map(sanitizeMongoInputs)
  const clean = {}
  for (const [key, val] of Object.entries(obj)) {
    // Strip keys starting with $ or containing . to prevent operator injection and path traversal
    if (key.startsWith('$') || key.includes('.')) continue
    clean[key] = sanitizeMongoInputs(val)
  }
  return clean
}

app.use((req, _res, next) => {
  if (req.body && typeof req.body === 'object') req.body = sanitizeMongoInputs(req.body)
  if (req.query && typeof req.query === 'object') req.query = sanitizeMongoInputs(req.query)
  if (req.params && typeof req.params === 'object') req.params = sanitizeMongoInputs(req.params)
  next()
})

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

// CORS — public web, external admin panels, and localhost
const allowedOrigins = [
  'https://careergps.crafture.me',
  'https://careergps.admin.crafture.me',
  'https://admin.crafture.me',
  'https://career-gps-admin.crafture.workers.dev',
  'https://crafture.me',
  'https://www.crafture.me',
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:4173',
  ...frontendOrigins,
  ...adminOrigins,
].filter(Boolean)

app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true)
    const normalizedOrigin = origin.replace(/\/$/, '')
    const isAllowed = allowedOrigins.some((allowed) => allowed.replace(/\/$/, '') === normalizedOrigin)
    const isLocalhost = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(normalizedOrigin)
    const isCraftureSubdomain = /^https:\/\/([a-z0-9-]+\.)*crafture\.(me|workers\.dev)$/i.test(normalizedOrigin)
    const isRenderFallback = normalizedOrigin.includes('carrer-gps') && normalizedOrigin.includes('onrender.com')

    if (isAllowed || isLocalhost || isCraftureSubdomain || isRenderFallback) {
      return callback(null, true)
    }
    callback(new Error(`CORS blocked: ${origin} not in allowed list`))
  },
  credentials: true,
  allowedHeaders: ['Content-Type', 'Authorization', 'x-admin-token', 'x-admin-api-key', 'x-requested-with'],
}))

// Reduce JSON/URL-encoded payload limit to 2mb (Multer manages 10mb file uploads separately)
// Widget feedback images (data URLs) ke liye bada limit, sirf is path par
app.use('/api/feedback/widget', express.json({ limit: '8mb' }))
app.use(express.json({ limit: '2mb' }))
app.use(express.urlencoded({ limit: '2mb', extended: true }))

// AI Evaluation & Heavy Job Limiter (15 req / 15 min per IP)
const aiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.method === 'GET',
  message: {
    success: false,
    message: 'Too many requests to AI evaluation services. Please try again in 15 minutes.',
  },
})

// Feedback Limiter (10 req / 15 min per IP)
const feedbackLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many feedback submissions. Please try again in 15 minutes.',
  },
})

// JSON gzip (admin payload 11x chhota; SSE/CSV/PDF untouched, GZIP_JSON=off rollback)
app.use(gzipJson)

// Mount rate limiters on public entrypoints
app.use('/api/assessment', aiLimiter)
app.use('/api/report-jobs', aiLimiter)
app.use('/api/resume-agent', aiLimiter)
app.use('/api/linkedin-agent', aiLimiter)
app.use('/api/feedback', feedbackLimiter)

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
app.get('/api/settings/public', async (_req, res) => {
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
app.post('/api/webhooks/booking', async (req, res) => {
  try {
    // Webhook spoof guard (27 Dec tod-phod): BOOKING_WEBHOOK_SECRET set
    // ho to header match zaroori (SuperProfile/Calendly mein wahi secret
    // daalna hoga). Set na ho to purana flow chalta hai (fallback) —
    // webhook sirf callBooked mark karta hai, report unlock NAHI karta,
    // isliye leak risk nahi, sirf fake-booking risk hai. Secret set
    // karna Aditya ka ek-step kaam hai (flag in audit report).
    const webhookSecret = (process.env.BOOKING_WEBHOOK_SECRET || '').trim()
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
    user.callBookedAt = now
    user.pipelineStage = 'call_booked'
    user.answers = user.answers || {}
    user.answers.callBooked = true
    user.answers.leadPipeline = {
      ...(user.answers.leadPipeline || {}),
      stage: 'call_booked',
      lastContactedAt: now,
      updatedAt: now,
    }
    user.markModified('answers')
    await user.save()

    return res.status(200).json({
      success: true,
      matched: true,
      userId: String(user._id),
      pipelineStage: user.pipelineStage,
      callBooked: user.callBooked,
      callBookedAt: user.callBookedAt,
    })
  } catch (err) {
    console.error('[Webhook/booking] Error:', err)
    return res.status(500).json({ success: false, message: 'Failed to process booking webhook.' })
  }
})

// Health Check — asal halat, sirf zinda nahi (25 Dec 2026).
// database / queue / llm har hisse ka ok|dikkat plain detail ke saath.
// Database down ho to 503 (traffic/host ko sach pata chale, restart ka
// mauka mile); baaki dikkat par 200 + status DIKKAT (LLM key ki wajah
// se restart-loop na bane). Dikkat transition error tracking mein
// record hota hai, theek hone par khud resolve.
// PERF: health har baar DB ping (~330ms doori) karta tha; 10s cache.
let _healthCache = { at: 0, report: null }
app.get('/health', async (req, res) => {
  try {
    let report
    if (_healthCache.report && Date.now() - _healthCache.at < 10 * 1000) {
      report = _healthCache.report
    } else {
      report = await collectHealthReport()
      _healthCache = { at: Date.now(), report }
    }
    void healthTransitionRecorder.observe(report)
    const httpStatus = report.checks.database.status === 'ok' ? 200 : 503
    return res.status(httpStatus).json({
      ...report,
      message: report.ok
        ? 'Career GPS API is running smoothly.'
        : `Dikkat hai: ${report.dikkat.join(', ')} — detail checks mein hai.`,
    })
  } catch (err) {
    console.error('[Health] Report fail:', err?.message || err)
    return res.status(503).json({ status: 'DIKKAT', ok: false, dikkat: ['health_check'] })
  }
})

// Liveness: process zinda hai ya nahi, bas itna (host restart ke liye).
app.get('/health/live', (req, res) => {
  res.status(200).json({ status: 'UP', uptimeSeconds: Math.round(process.uptime()) })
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
  try {
    const mongoUri = process.env.MONGO_URI || 'mongodb://localhost:27017/career-gps'
    // Explicit pool (utils/mongoPool.js): default maxPoolSize 100/instance
    // Atlas M0 ke ~500 total limit ko kha jata; queue 4 reports ke hisaab
    // se 15 kaafi hai. Env se override: MONGO_MAX_POOL_SIZE aadi.
    // Startup par DB thodi der down ho to backoff ke saath kuch try;
    // phir bhi na jude to exit(1) — host (Render/systemd/supervisor)
    // process ko dobara uthayega.
    await connectWithRetry(() => mongoose.connect(mongoUri, mongoConnectOptions()))
    console.log('Successfully connected to MongoDB database.')

    // DB-down ke time buffer hue error events ab likh do. Runtime mein
    // connection toote to record + backoff reconnect (apne aap uthna);
    // wapas jude to flush + DB error groups khud resolve. recordError
    // kabhi throw nahi karta, ye listeners server ko nahi gira sakte.
    void flushPendingErrors()
    const dbReconnect = createDbReconnectManager({
      connect: () => mongoose.connect(mongoUri, mongoConnectOptions()),
    })
    mongoose.connection.on('disconnected', () => dbReconnect.onDisconnected())
    mongoose.connection.on('error', (err) => {
      void recordError({ step: 'database', code: 'DB_RUNTIME_ERROR', message: err?.message || String(err) })
    })
    mongoose.connection.on('connected', () => dbReconnect.onConnected())
    mongoose.connection.on('reconnected', () => dbReconnect.onConnected())
    // Apne aap check: har minute health + dikkat record/resolve +
    // atke orphan job ki safai.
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

    // Crash par zombie process nahi: record karke saaf exit(1), taaki
    // host (Render/systemd/scripts/supervise.js) use apne aap uthaye.
    const crashExit = (kind, err) => {
      console.error(`[Server] ${kind} — restart ke liye exit kar raha hoon:`, err?.stack || err)
      Promise.race([
        recordError({
          step: 'other', code: 'PROCESS_CRASH',
          message: `${kind}: ${err?.message || String(err)}`,
        }),
        new Promise((r) => setTimeout(r, 2000)),
      ]).finally(() => process.exit(1))
    }
    process.on('uncaughtException', (err) => crashExit('uncaughtException', err))
    process.on('unhandledRejection', (err) => crashExit('unhandledRejection', err))
  } catch (error) {
    console.error('Failed to initialize connection or start server:', error)
    // Capture: connect ke BAAD ki startup step fail ho to DB up hai aur
    // event likh jayega. Connect hi fail ho to DB down hai — event sirf
    // buffer/console mein rahega aur process exit ke saath jayega; us
    // case mein upar wala console log hi saboot hai (jhoothi guarantee nahi).
    await recordError({
      step: 'database', code: 'DB_CONNECT_FAILED',
      message: error?.message || String(error),
    }).catch(() => {})
    process.exit(1)
  }
}

startServer()
