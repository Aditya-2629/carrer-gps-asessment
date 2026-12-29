import User from '../models/User.js'
import generateOTP from '../utils/generateOTP.js'
import { generateUserToken } from '../utils/userAuth.js'
import { sendOtpEmail } from '../utils/adminEmails.js'
import { redactReportAsync } from '../utils/redactReportAsync.js'
import { getGlobalSettings } from '../models/AppSettings.js'
import { reserveOtpSend, releaseOtpSend } from '../utils/otpRateLimit.js'
import { normalizeEmail, isRenamableOtpStub } from '../utils/otpStub.js'
import { hashOtp, otpMatches, otpVerifyGate, recordOtpVerifyFail, clearOtpVerifyFails } from '../utils/otpHash.js'


// LOCAL TEST ONLY (Aditya 27 Dec 2026): email/OTP bypass for local
// end-to-end harness. Hard-gated: requires LOCAL_OTP_BYPASS=1 AND
// NODE_ENV !== 'production'. Production default is OFF and can never
// enable it, even if the flag leaks into prod env.
// Round22 fail-closed: NODE_ENV unset prod par flag leak = 000000 OTP
// sabke liye. Ab sirf explicit development/test (local harness
// NODE_ENV=development set kare).
export const localOtpBypassEnabled = () =>
  process.env.LOCAL_OTP_BYPASS === '1' && ['development', 'test'].includes(process.env.NODE_ENV)
export const LOCAL_TEST_OTP = '000000'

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
// Round11: email shape bina garbage string par User record + Resend
// call banta tha (DB bloat, distributed). Book-call wala hi shape.
const isEmailShape = (e) =>
  typeof e === 'string' && e.trim().length <= 254 &&
  /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(e.trim())

export const sendOtp = async (req, res) => {
  const { email, previousEmail } = req.body || {}

  if (!isEmailShape(email)) {
    return res.status(400).json({ success: false, message: 'A valid email address is required.' })
  }

  const normalizedEmail = normalizeEmail(email)
  const normalizedPreviousEmail = normalizeEmail(previousEmail)
  // Cooldown first, reserved synchronously: repeated clicks (or the same
  // email from many IPs) get a clear 429 instead of another email. Nothing
  // is reset or deleted until a send is actually allowed.
  const existing = await User.findOne({ email: normalizedEmail }).select('otpLastSentAt').lean().catch(() => null)
  const reservation = reserveOtpSend({ email: normalizedEmail, ip: req.ip, lastSentAt: existing?.otpLastSentAt || null })
  if (!reservation.allowed) return tooManyOtpRequests(res, reservation.retryAfterSeconds)

  try {
    const otp = localOtpBypassEnabled() ? LOCAL_TEST_OTP : generateOTP()
    const otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000)

    let user = await User.findOne({ email: normalizedEmail })
    if (!user && normalizedPreviousEmail && normalizedPreviousEmail !== normalizedEmail) {
      // Email change before verification (candidate typed a wrong email,
      // went back and corrected it): rename the old OTP stub instead of
      // creating a second record. Without this the wrong email stayed in
      // admin as a separate zero-score "attempt" (27 Dec 2026). Only a
      // stub with nothing candidate-owned in it may move — a verified
      // user or a record with a report/resume/answers is never renamed
      // on this unauthenticated endpoint, and an existing account under
      // the new email is never merged or touched.
      const previousUser = await User.findOne({ email: normalizedPreviousEmail })
      if (isRenamableOtpStub(previousUser)) {
        previousUser.email = normalizedEmail
        user = previousUser
      }
    }
    if (user) {
      // OTP issue must NEVER destroy candidate state. This endpoint is
      // unauthenticated and is also used to re-verify an already verified
      // candidate (e.g. coupon unlock after the 24h session token lapses):
      // the old code set isVerified=false, nulled aiReport and deleted all
      // report jobs here, so a coupon re-verification wiped the very report
      // being unlocked (27 Dec 2026 production bug, DB-confirmed), and
      // anyone who knew a candidate's email could wipe their report.
      // A re-test overwrites aiReport when its new report job completes;
      // a same-answers job is reused by profileHash, changed answers run
      // fresh — no pre-emptive reset is needed.
      user.otp = hashOtp(normalizedEmail, otp) // Round8: plaintext DB mein nahi
      user.otpExpiresAt = otpExpiresAt
      user.otpLastSentAt = new Date()
      await user.save()
    } else {
      user = await User.create({
        email: normalizedEmail,
        otp: hashOtp(normalizedEmail, otp),
        otpExpiresAt,
        otpLastSentAt: new Date(),
        isVerified: false,
      })
    }

    const mailResult = localOtpBypassEnabled() ? { ok: true, localBypass: true } : await sendOtpEmail(normalizedEmail, otp)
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
  const { email } = req.body || {}

  if (!isEmailShape(email)) {
    return res.status(400).json({ success: false, message: 'A valid email address is required.' })
  }

  const normalizedEmail = email.toLowerCase().trim()
  const existing = await User.findOne({ email: normalizedEmail }).select('otpLastSentAt').lean().catch(() => null)
  const reservation = reserveOtpSend({ email: normalizedEmail, ip: req.ip, lastSentAt: existing?.otpLastSentAt || null })
  if (!reservation.allowed) return tooManyOtpRequests(res, reservation.retryAfterSeconds)

  try {
    let user = await User.findOne({ email: normalizedEmail })

    // Round27 local e2e fault: resend par random OTP banta tha par local
    // bypass mein email jaata hi nahi tha — resend ke baad 000000 kaam
    // nahi karta tha, local harness wahin atak jaata tha. sendOtp jaisa hi.
    const otp = localOtpBypassEnabled() ? LOCAL_TEST_OTP : generateOTP()
    const otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000)

    if (!user) {
      user = await User.create({
        email: normalizedEmail,
        otp: hashOtp(normalizedEmail, otp),
        otpExpiresAt,
        otpLastSentAt: new Date(),
        isVerified: false,
      })
    } else {
      // Same non-destructive rule as sendOtp: resending a code must not
      // unverify the candidate or delete their report jobs.
      user.otp = hashOtp(normalizedEmail, otp) // Round8: plaintext DB mein nahi
      user.otpExpiresAt = otpExpiresAt
      user.otpLastSentAt = new Date()
      await user.save()
    }

    const mailResult = localOtpBypassEnabled() ? { ok: true, localBypass: true } : await sendOtpEmail(normalizedEmail, otp)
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
  const { email, otp } = req.body || {}
  // Round8 type guard: object email/otp ($operator class) par .toLowerCase
  // crash / query injection dono band.
  if (!isEmailShape(email) || (typeof otp !== 'string' && typeof otp !== 'number') || !otp) {
    return res.status(400).json({ success: false, message: 'Email and verification code are required.' })
  }
  const normalizedEmail = normalizeEmail(email)
  const gate = otpVerifyGate(normalizedEmail)
  if (!gate.allowed) return tooManyOtpRequests(res, gate.retryAfterSeconds)

  try {
    const user = await User.findOne({ email: normalizedEmail })

    if (!user || !otpMatches(normalizedEmail, String(otp), user.otp)) {
      recordOtpVerifyFail(normalizedEmail)
      return res.status(400).json({ success: false, message: 'Invalid verification code.' })
    }
    clearOtpVerifyFails(normalizedEmail)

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
    const teaserVisiblePercent = Number(settings?.teaserVisiblePercent ?? 50)
    const reportUnlocked = Boolean(user.reportUnlocked)
    const safeReport = user.aiReport
      ? await redactReportAsync(user.aiReport, {
          cacheKey: { id: String(user._id), ver: user.updatedAt || user.aiReport?.generatedAt || '' },
          teaserModeEnabled, teaserVisiblePercent, reportUnlocked,
        })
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
