import express from 'express'
import multer from 'multer'
import rateLimit from 'express-rate-limit'
import { saveAnswers, generateReport, generateReportStream, bookCall, chatResume, getReport, getTeaserConfig, downloadAtsResumeDocx, prefetchMarket } from '../controllers/assessmentController.js'
import { handleChatStream, handleChatMessage } from '../controllers/chatController.js'
import { userSessionGuard } from '../utils/userAuth.js'
import { wrapRouter } from '../utils/asyncHandler.js' // Round17 async-crash class: har handler surakshit
import { sanitizeMultipartBody } from '../utils/sanitizeMongoInputs.js' // Round18 multipart sanitizer bypass band

const router = express.Router()
wrapRouter(router) // Round17: async throw = honest 500, poora process crash nahi

// Multer configuration: Store uploaded resume files in memory as Buffers
const storage = multer.memoryStorage()
const upload = multer({
  storage: storage,
  limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 30, parts: 35, fieldSize: 1024 * 1024 }, // Round10: parts/fields unbounded = memory DoS
  fileFilter: (req, file, cb) => {
    const ext = (file.originalname || '').toLowerCase()
    const isAllowedExt = ext.endsWith('.pdf') || ext.endsWith('.docx') || ext.endsWith('.doc')

    if (isAllowedExt) {
      cb(null, true)
    } else {
      cb(new Error('Only PDF, DOC, and DOCX files are allowed.'), false)
    }
  },
})

// Public booking & teaser config endpoints
// Round11: per-IP aiLimiter ke peeche bhi distributed IPs ek email se
// admin inbox flood kar sakte the. Per-email 3/hour cap, honest 429.
const bookCallEmailLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, max: 3, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => `book:${String(req.body?.email || '').toLowerCase().trim().slice(0, 254)}`,
  handler: (req, res) => res.status(429).json({ message: 'We already have your call request — we will contact you shortly.' }),
})
router.post('/book-call', bookCallEmailLimiter, bookCall)
// Round15: teaser-config GET unauth + aiLimiter GET-skip = unlimited DB
// hit. Report load par ek call normal hai; 120/15min/IP aaram se kaafi.
const teaserConfigLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, max: 120, standardHeaders: true, legacyHeaders: false,
  handler: (req, res) => res.status(429).json({ teaserModeEnabled: true, reportUnlocked: false }),
})
router.get('/teaser-config', teaserConfigLimiter, getTeaserConfig)
router.post('/prefetch-market', prefetchMarket)

// Protect all remaining assessment, report generation, and AI chat endpoints
router.use(userSessionGuard)

// Configure routes
router.post('/save-answers', upload.single('resume'), sanitizeMultipartBody, saveAnswers)
router.post('/generate-report', generateReport)
router.get('/generate-report-stream', generateReportStream)
// Round16: authed GET report aiLimiter GET-skip se unlimited tha — har
// hit poora user doc + redact worker. Poll-fallback budget ke andar cap.
const getReportLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, max: 240, standardHeaders: true, legacyHeaders: false,
  handler: (req, res) => res.status(429).json({ success: false, code: 'RATE_LIMITED', message: 'Too many report requests. Please wait a moment and try again.' }),
})
router.get('/report', getReportLimiter, getReport)
router.get('/report/:userId', getReportLimiter, getReport)
router.get('/user/:userId/download-resume-docx', downloadAtsResumeDocx)
router.post('/user/:userId/download-resume-docx', downloadAtsResumeDocx)
router.get('/report/:userId/download-resume-docx', downloadAtsResumeDocx)
router.post('/report/:userId/download-resume-docx', downloadAtsResumeDocx)
router.get('/download-resume-docx', downloadAtsResumeDocx)
router.post('/download-resume-docx', downloadAtsResumeDocx)
router.post('/resume-talk', handleChatMessage)
router.post('/chat', handleChatMessage)
router.post('/chat-stream', handleChatStream)

export default router

