import express from 'express'
import rateLimit from 'express-rate-limit'
import { sendOtp, resendOtp, verifyOtp } from '../controllers/otpController.js'
import { wrapRouter } from '../utils/asyncHandler.js' // Round17 async-crash class: har handler surakshit

const router = express.Router()
wrapRouter(router) // Round17: async throw = honest 500, poora process crash nahi

// Round10: pehle key email+IP thi — distributed IPs se ek victim email
// par unlimited OTP bomb + Resend quota burn. Ab per-email global cap
// (5/15min, honest countdown) + per-IP cap alag se neeche.
const sendLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.toLowerCase().trim().slice(0, 254) : 'noemail' // Round8: object email par crash band
    return `email:${email}`
  },
  handler: (req, res) => {
    const reset = req.rateLimit?.resetTime ? new Date(req.rateLimit.resetTime).getTime() : Date.now() + 900_000
    const retryAfterSeconds = Math.max(1, Math.ceil((reset - Date.now()) / 1000))
    return res.status(429).set('Retry-After', String(retryAfterSeconds)).json({
      success: false, code: 'OTP_COOLDOWN', retryAfterSeconds,
      message: `Too many verification code requests for this email. Please wait ${retryAfterSeconds} seconds before requesting again.`,
    })
  },
})

// Max 10 verification attempts per IP per 15 min (brute-force defense)
const verifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.ip,
  handler: (req, res) => {
    const reset = req.rateLimit?.resetTime ? new Date(req.rateLimit.resetTime).getTime() : Date.now() + 900_000
    const retryAfterSeconds = Math.max(1, Math.ceil((reset - Date.now()) / 1000))
    return res.status(429).set('Retry-After', String(retryAfterSeconds)).json({
      success: false, code: 'OTP_COOLDOWN', retryAfterSeconds,
      message: `Too many verification attempts. Please wait ${retryAfterSeconds} seconds before trying again.`,
    })
  },
})

const sendIpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => req.ip,
  handler: (req, res) => {
    const reset = req.rateLimit?.resetTime ? new Date(req.rateLimit.resetTime).getTime() : Date.now() + 900_000
    const retryAfterSeconds = Math.max(1, Math.ceil((reset - Date.now()) / 1000))
    return res.status(429).set('Retry-After', String(retryAfterSeconds)).json({
      success: false, code: 'OTP_COOLDOWN', retryAfterSeconds,
      message: `Too many verification code requests. Please wait ${retryAfterSeconds} seconds before requesting again.`,
    })
  },
})

router.post('/send-otp', sendIpLimiter, sendLimiter, sendOtp)
router.post('/resend-otp', sendIpLimiter, sendLimiter, resendOtp)
router.post('/verify-otp', verifyLimiter, verifyOtp)

export default router
