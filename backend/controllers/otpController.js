import User from '../models/User.js'
import generateOTP from '../utils/generateOTP.js'
import ReportJob from '../models/ReportJob.js'
import { generateUserToken } from '../utils/userAuth.js'
import { sendOtpEmail } from '../utils/adminEmails.js'
import { redactReportForTeaser } from '../utils/teaserRedactor.js'
import { getGlobalSettings } from '../models/AppSettings.js'
import { reserveOtpSend, releaseOtpSend } from '../utils/otpRateLimit.js'

function tooManyOtpRequests(res, retryAfterSeconds) {
  const seconds = Math.max(1, retryAfterSeconds || 60)
  return res.status(429).set('Retry-After', String(seconds)).json({
    success: false,
    code: 'OTP_COOLDOWN',
    retryAfterSeconds: seconds,
    message: `Please wait ${seconds} seconds before asking for a new code.`,
  })
}

// Send OTP (First-time or re-test)
export const sendOtp = async (req, res) => {
  const { email } = req.body

  if (!email) {
    return res.status(400).json({ success: false, message: 'Email address is required.' })
  }

  const normalizedEmail = email.toLowerCase().trim()
  // Cooldown first, reserved synchronously: repeated clicks (or the same
  // email from many IPs) get a clear 429 instead of another email. Nothing
  // is reset or deleted until a send is actually allowed.
  const existing = await User.findOne({ email: normalizedEmail }).select('otpLastSentAt').lean().catch(() => null)
  const reservation = reserveOtpSend({ email: normalizedEmail, ip: req.ip, lastSentAt: existing?.otpLastSentAt || null })
  if (!reservation.allowed) return tooManyOtpRequests(res, reservation.retryAfterSeconds)

  try {
    const otp = generateOTP()
    const otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000)

    let user = await User.findOne({ email: normalizedEmail })
    if (user) {
      user.otp = otp
      user.otpExpiresAt = otpExpiresAt
      user.otpLastSentAt = new Date()
      user.isVerified = false
      user.aiReport = null // Reset previous report on re-test, but keep linkedinData & resumeJson intact
      await user.save()
    } else {
      user = await User.create({
        email: normalizedEmail,
        otp,
        otpExpiresAt,
        otpLastSentAt: new Date(),
        isVerified: false,
      })
    }

    // Clean up any stale in-flight or completed jobs for this user
    await ReportJob.deleteMany({ userId: user._id }).catch(() => {})

    const mailResult = await sendOtpEmail(normalizedEmail, otp)
    if (!mailResult.ok) {
      releaseOtpSend({ email: normalizedEmail, ip: req.ip })
      console.error('[OTP] Email send failed:', mailResult.error)
      return res.status(502).json({
        success: false,
        message: 'Failed to send verification code. Please check your email and try again.',
      })
    }

    return res.status(200).json({ success: true, message: 'Verification code sent to your email.' })
  } catch (error) {
    releaseOtpSend({ email: normalizedEmail, ip: req.ip })
    console.error('Error in sendOtp controller:', error)
    return res.status(500).json({ success: false, message: 'Internal server error.' })
  }
}

// Resend OTP
export const resendOtp = async (req, res) => {
  const { email } = req.body

  if (!email) {
    return res.status(400).json({ success: false, message: 'Email address is required.' })
  }

  const normalizedEmail = email.toLowerCase().trim()
  const existing = await User.findOne({ email: normalizedEmail }).select('otpLastSentAt').lean().catch(() => null)
  const reservation = reserveOtpSend({ email: normalizedEmail, ip: req.ip, lastSentAt: existing?.otpLastSentAt || null })
  if (!reservation.allowed) return tooManyOtpRequests(res, reservation.retryAfterSeconds)

  try {
    let user = await User.findOne({ email: normalizedEmail })

    const otp = generateOTP()
    const otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000)

    if (!user) {
      user = await User.create({
        email: normalizedEmail,
        otp,
        otpExpiresAt,
        otpLastSentAt: new Date(),
        isVerified: false,
      })
    } else {
      user.otp = otp
      user.otpExpiresAt = otpExpiresAt
      user.otpLastSentAt = new Date()
      user.isVerified = false
      await user.save()
    }

    await ReportJob.deleteMany({ userId: user._id }).catch(() => {})

    const mailResult = await sendOtpEmail(normalizedEmail, otp)
    if (!mailResult.ok) {
      releaseOtpSend({ email: normalizedEmail, ip: req.ip })
      console.error('[OTP] Email resend failed:', mailResult.error)
      return res.status(502).json({
        success: false,
        message: 'Failed to resend verification code. Please try again.',
      })
    }

    return res.status(200).json({ success: true, message: 'Verification code resent to your email.' })
  } catch (error) {
    releaseOtpSend({ email: normalizedEmail, ip: req.ip })
    console.error('Error in resendOtp controller:', error)
    return res.status(500).json({ success: false, message: 'Failed to resend verification code.' })
  }
}

// Verify OTP
export const verifyOtp = async (req, res) => {
  const { email, otp } = req.body

  if (!email || !otp) {
    return res.status(400).json({ success: false, message: 'Email and verification code are required.' })
  }

  try {
    const user = await User.findOne({ email: email.toLowerCase().trim() })

    if (!user || user.otp !== otp) {
      return res.status(400).json({ success: false, message: 'Invalid verification code.' })
    }

    // Expiry check (10 minutes)
    if (user.otpExpiresAt && new Date() > new Date(user.otpExpiresAt)) {
      return res.status(400).json({
        success: false,
        message: 'Verification code expired. Please click Resend OTP.',
      })
    }

    // Update verified status and clear OTP
    user.isVerified = true
    user.otp = null
    user.otpExpiresAt = null
    await user.save()

    const sessionToken = generateUserToken(user._id)

    // Teaser lock (27 Dec break-test): before, on verify after resend-OTP, the
    // FULL unredacted aiReport was given — a locked teaser bypass.
    // The report always goes redacted according to the teaser state;
    // if settings fail, fail-closed (assume teaser ON).
    const settings = await getGlobalSettings().catch(() => null)
    const teaserModeEnabled = settings ? Boolean(settings.teaserModeEnabled) : true
    const reportUnlocked = Boolean(user.reportUnlocked)
    const safeReport = user.aiReport
      ? redactReportForTeaser(user.aiReport, { teaserModeEnabled, reportUnlocked })
      : null

    return res.status(200).json({
      success: true,
      message: 'Email verified successfully.',
      userId: user._id,
      sessionToken,
      report: safeReport,
      teaserModeEnabled,
      reportUnlocked,
      hasAnswers: Boolean(user.answers && Object.keys(user.answers).length > 0),
    })
  } catch (error) {
    console.error('Error in verifyOtp controller:', error)
    return res.status(500).json({ success: false, message: 'Internal server error.' })
  }
}
