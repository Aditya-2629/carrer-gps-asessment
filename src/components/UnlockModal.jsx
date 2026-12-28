import { useEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import {
  X,
  LockKeyOpen,
  CalendarBlank,
  WhatsappLogo,
  CheckCircle,
  ArrowRight,
  ShieldCheck,
} from '@phosphor-icons/react'
import { trackEvent } from '../lib/posthog'
import { api } from '../lib/api'
import useAppStore from '../store/useAppStore'
import { safeHref } from '../lib/safeHref'
import { SpotlightCard, MagnetButton, ShimmerButton, ShinyText } from './motion'

const DEFAULT_HEADLINE = 'See your full report'
const DEFAULT_SUBTEXT =
  'Book your free 15-min strategy call or message us on WhatsApp to unlock all bullet rewrites, missing keywords, LinkedIn positioning & your updated ATS resume.'


// Shared coupon form: used inside the unlock modal AND inside the small
// coupon modal opened from the floating "Have a coupon?" button on the
// locked report. A verified session applies the coupon directly; if the
// session is missing/expired (401) the OTP step appears right here, the
// code is auto-sent to the known email, and after verification the same
// coupon is retried automatically — no dead end, no re-typing the coupon.
const OTP_RESEND_COOLDOWN_SECONDS = 30

export function CouponUnlockForm({ onCouponUnlocked, source = 'unlock_modal', idSuffix = 'modal' }) {
  const [couponCode, setCouponCode] = useState('')
  const [couponState, setCouponState] = useState({ busy: false, error: '', done: false })
  const [needsOtp, setNeedsOtp] = useState(false)
  const [otp, setOtp] = useState('')
  const [otpStatus, setOtpStatus] = useState('idle') // idle | sending | sent | error
  const [otpMessage, setOtpMessage] = useState('')
  const [resendCooldown, setResendCooldown] = useState(0)
  const [hasSentOtp, setHasSentOtp] = useState(false)
  const savedEmail = useAppStore((st) => st.email)
  const [otpEmail, setOtpEmail] = useState('')
  const effectiveEmail = (otpEmail || savedEmail || '').trim()
  const setSessionToken = useAppStore((st) => st.setSessionToken)
  const setUserId = useAppStore((st) => st.setUserId)
  const otpSendInFlightRef = useRef(false)

  // Resend cooldown countdown; the Resend button stays disabled until it ends.
  useEffect(() => {
    if (resendCooldown <= 0) return undefined
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0))
    }, 1000)
    return () => clearInterval(timer)
  }, [resendCooldown > 0])

  const sendOtpCode = async (email) => {
    const target = (email || effectiveEmail || '').trim()
    if (!target) {
      setOtpStatus('error')
      setOtpMessage('Enter your email above, then tap Send OTP.')
      return false
    }
    if (otpSendInFlightRef.current || resendCooldown > 0) return false
    otpSendInFlightRef.current = true
    // Immediate feedback the moment sending starts.
    setOtpStatus('sending')
    setOtpMessage(`Sending a code to ${target}…`)
    try {
      // First code via send-otp; later codes via resend-otp (same contract
      // as the assessment gate OTP step).
      const data = hasSentOtp
        ? await api.resendOtp({ email: target })
        : await api.sendOtp({ email: target })
      setHasSentOtp(true)
      setOtpStatus('sent')
      setOtpMessage(`Code sent to ${target}. Enter the 6-digit code below.`)
      const retryAfter = Number(data?.retryAfterSeconds || data?.cooldownSeconds)
      setResendCooldown(retryAfter > 0 ? Math.ceil(retryAfter) : OTP_RESEND_COOLDOWN_SECONDS)
      return true
    } catch (err) {
      setOtpStatus('error')
      if (err.status === 429) {
        const retryAfter = Number(err.retryAfterSeconds)
        const wait = retryAfter > 0 ? Math.ceil(retryAfter) : OTP_RESEND_COOLDOWN_SECONDS
        setResendCooldown(wait)
        setOtpMessage(`Too many codes requested. Please wait ${wait} seconds, then tap Resend OTP.`)
      } else {
        setOtpMessage(err.message || 'We could not send the code. Please tap Send OTP to try again.')
      }
      return false
    } finally {
      otpSendInFlightRef.current = false
    }
  }

  const finishCouponApplied = (data) => {
    setNeedsOtp(false)
    setCouponState({ busy: false, error: '', done: true })
    trackEvent('coupon_redeemed', { source })
    if (typeof onCouponUnlocked === 'function') onCouponUnlocked(data)
  }

  // Coupon fail = only an inline error; the call/WhatsApp path always
  // stays visible, nothing locks or breaks.
  const applyCoupon = async () => {
    const code = couponCode.trim()
    if (!code || couponState.busy) return
    setCouponState({ busy: true, error: '', done: false })
    try {
      const data = await api.redeemAccessCode(code)
      finishCouponApplied(data)
    } catch (err) {
      // Session token missing/expired (e.g. report restored after refresh):
      // do not dead-end. Re-verify OTP right here, then retry the same coupon.
      if (err.status === 401) {
        setNeedsOtp(true)
        setCouponState({ busy: false, error: '', done: false })
        // Auto-send the OTP right away so the candidate is not left
        // waiting for a code that was never sent. With no known email,
        // the panel below asks for the email and shows Send OTP.
        if (effectiveEmail) {
          await sendOtpCode(effectiveEmail)
        } else {
          setOtpStatus('idle')
          setOtpMessage('Enter your email, then tap Send OTP.')
        }
      } else {
        setCouponState({
          busy: false,
          error: err.message || 'This coupon could not be applied. Please check the code and try again.',
          done: false,
        })
      }
    }
  }

  const verifyAndRetry = async () => {
    if (!effectiveEmail || otp.trim().length < 6 || couponState.busy) return
    setCouponState({ busy: true, error: '', done: false })
    let verified = false
    try {
      const data = await api.verifyOtp({ email: effectiveEmail, otp: otp.trim() })
      verified = true
      if (data.sessionToken) setSessionToken(data.sessionToken)
      if (data.userId) setUserId(data.userId)
      // Auto-retry the same coupon now that the session is verified.
      const redeemed = await api.redeemAccessCode(couponCode.trim())
      finishCouponApplied(redeemed)
    } catch (err) {
      if (verified && err.status === 401) {
        // Verified, but the session was still not accepted for the coupon.
        // Never send the candidate back into another OTP round — that loop
        // is exactly what stranded a verified candidate on 27 Dec 2026.
        // Close the OTP panel; tapping Apply coupon re-checks with the
        // fresh session, and WhatsApp is the human fallback.
        setOtp('')
        setNeedsOtp(false)
        setCouponState({
          busy: false,
          error: 'Your email is verified, but we could not apply the coupon yet. Please tap Apply coupon once more, or message us on WhatsApp and we will unlock your report for you.',
          done: false,
        })
      } else if (verified) {
        // Email is verified now, so the OTP panel is no longer needed;
        // the candidate can fix the coupon code and tap Apply coupon.
        setNeedsOtp(false)
        setCouponState({
          busy: false,
          error: err.message || 'This coupon could not be applied. Please check the code and try again.',
          done: false,
        })
      } else {
        setCouponState({
          busy: false,
          error: err.message || 'That code did not work. Please check it and try again.',
          done: false,
        })
      }
    }
  }

  const handleOtpEmailChange = (value) => {
    setOtpEmail(value)
    // A code sent to the previous email will not verify a new one.
    if (otpStatus === 'sent' || otpStatus === 'error') {
      setOtpStatus('idle')
      setOtpMessage('')
      setOtp('')
      setResendCooldown(0)
      setHasSentOtp(false)
    }
  }

  const inputId = `coupon-code-${idSuffix}`
  const otpInputId = `coupon-otp-${idSuffix}`
  const sendOtpDisabled = otpStatus === 'sending' || resendCooldown > 0 || !effectiveEmail
  const sendOtpLabel =
    otpStatus === 'sending'
      ? 'Sending…'
      : resendCooldown > 0
        ? `Resend OTP in ${resendCooldown}s`
        : hasSentOtp
          ? 'Resend OTP'
          : 'Send OTP'
  return (
    <div className="rounded-xl bg-[var(--surface-sunken)] border border-[var(--border-default)] p-3.5 space-y-2">
      <label htmlFor={inputId} className="text-xs font-bold text-[var(--text-primary)]">
        Have a coupon code? Enter it here and your report will unlock right away
      </label>
      <div className="flex gap-2">
        <input
          id={inputId}
          value={couponCode}
          onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
          onKeyDown={(e) => { if (e.key === 'Enter') applyCoupon() }}
          placeholder="ABC123"
          maxLength={12}
          autoComplete="off"
          className="min-w-0 flex-1 rounded-lg border border-[var(--border-default)] bg-[var(--surface-raised)] px-3 py-2 text-sm font-mono tracking-widest text-[var(--text-primary)]"
        />
        <button
          type="button"
          onClick={applyCoupon}
          disabled={couponState.busy || !couponCode.trim()}
          className="shrink-0 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold px-4 py-2 cursor-pointer"
        >
          {couponState.busy ? 'Checking…' : 'Apply coupon'}
        </button>
      </div>
      {couponState.error && (
        <p role="alert" className="text-xs text-red-600 dark:text-red-400">{couponState.error}</p>
      )}
      {needsOtp && (
        <div className="space-y-2 rounded-lg border border-[var(--border-default)] p-2.5">
          <div className="space-y-0.5">
            <p className="text-xs font-semibold text-[var(--text-primary)]">One quick step: verify your email</p>
            <p className="text-xs text-[var(--text-secondary)]">
              We have not applied your coupon yet. After you verify, we will apply it automatically.
            </p>
          </div>
          <div className="flex gap-2">
            <input value={otpEmail || savedEmail || ''} onChange={(e) => handleOtpEmailChange(e.target.value)} placeholder="Your email" type="email" autoComplete="email" aria-label="Your email" className="min-w-0 flex-1 rounded-lg border border-[var(--border-default)] bg-[var(--surface-raised)] px-3 py-2 text-sm text-[var(--text-primary)]" />
            <button type="button" onClick={() => sendOtpCode()} disabled={sendOtpDisabled} className="shrink-0 rounded-lg border border-emerald-600 text-emerald-700 dark:text-emerald-400 disabled:opacity-50 text-xs font-semibold px-3 py-2 cursor-pointer">{sendOtpLabel}</button>
          </div>
          {otpMessage && (
            <p role="status" aria-live="polite" className={`text-xs ${otpStatus === 'error' ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}`}>{otpMessage}</p>
          )}
          <div className="flex gap-2">
            <input
              id={otpInputId}
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
              onKeyDown={(e) => { if (e.key === 'Enter') verifyAndRetry() }}
              placeholder="6-digit code"
              inputMode="numeric"
              autoComplete="one-time-code"
              aria-label="6-digit verification code"
              className="min-w-0 flex-1 rounded-lg border border-[var(--border-default)] bg-[var(--surface-raised)] px-3 py-2 text-sm tracking-widest text-[var(--text-primary)]"
            />
            <button type="button" onClick={verifyAndRetry} disabled={couponState.busy || otp.length < 6 || !effectiveEmail} className="shrink-0 rounded-lg bg-emerald-600 disabled:opacity-50 text-white text-xs font-semibold px-3 py-2 cursor-pointer">{couponState.busy ? 'Verifying…' : 'Verify & apply'}</button>
          </div>
        </div>
      )}
      {couponState.done && (
        <p role="status" className="text-xs text-emerald-600 dark:text-emerald-400">Coupon applied — your full report is unlocked.</p>
      )}
    </div>
  )
}

// Small focused coupon modal, opened from the floating "Have a coupon?"
// button that stays visible across the locked report. The full unlock
// modal (call / WhatsApp) remains available from locked sections.
export function CouponModal({ isOpen, onClose, onCouponUnlocked }) {
  const dialogRef = useRef(null)
  const reduceMotion = useReducedMotion()

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (isOpen) {
      if (!dialog.open) dialog.showModal()
    } else if (dialog.open) {
      dialog.close()
    }
  }, [isOpen])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const handleClose = () => {
      if (isOpen && typeof onClose === 'function') onClose()
    }
    let pressedOutside = false
    const isOutside = (e) => {
      const r = dialog.getBoundingClientRect()
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
    }
    const handlePointerDown = (e) => { pressedOutside = isOutside(e) }
    const handlePointerUp = (e) => {
      if (pressedOutside && isOutside(e) && dialog.open) dialog.close()
      pressedOutside = false
    }
    dialog.addEventListener('close', handleClose)
    dialog.addEventListener('pointerdown', handlePointerDown)
    dialog.addEventListener('pointerup', handlePointerUp)
    return () => {
      dialog.removeEventListener('close', handleClose)
      dialog.removeEventListener('pointerdown', handlePointerDown)
      dialog.removeEventListener('pointerup', handlePointerUp)
    }
  }, [isOpen, onClose])

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby="coupon-modal-title"
      className="m-0 mt-auto sm:m-auto w-full sm:max-w-md max-w-none max-h-[90vh] overflow-y-auto bg-transparent p-0 border-0 outline-none"
    >
      {isOpen && (
        <motion.div
          initial={reduceMotion ? false : { opacity: 0, scale: 0.96, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 380, damping: 30 }}
          className="w-full rounded-t-2xl sm:rounded-2xl bg-[var(--surface-raised)] border border-emerald-500/25 dark:border-emerald-400/25 shadow-2xl p-5 sm:p-6 space-y-3 text-left"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-1">
              <h2 id="coupon-modal-title" className="text-base sm:text-lg font-bold text-[var(--text-primary)] leading-snug">
                Unlock with a coupon
              </h2>
              <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                Enter your coupon code and your full report will unlock right away.
              </p>
            </div>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label="Close coupon dialog"
              className="w-9 h-9 rounded-lg flex items-center justify-center border border-[var(--border-default)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-sunken)] transition-colors duration-150 cursor-pointer shrink-0"
            >
              <X size={16} weight="bold" />
            </button>
          </div>
          <CouponUnlockForm
            source="floating_coupon_button"
            idSuffix="floating"
            onCouponUnlocked={(data) => {
              if (typeof onCouponUnlocked === 'function') onCouponUnlocked(data)
              dialogRef.current?.close()
            }}
          />
        </motion.div>
      )}
    </dialog>
  )
}

export default function UnlockModal({
  isOpen,
  onClose,
  contextLabel = '',
  teaserSettings = {},
  candidateName = 'Candidate',
  targetRole = 'your target role',
  healthScore = null,
  healthScoreMax = 100,
  onBookCall,
  onCouponUnlocked,
}) {
  const dialogRef = useRef(null)
  const reduceMotion = useReducedMotion()

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (isOpen) {
      if (!dialog.open) {
        dialog.showModal()
      }
    } else if (dialog.open) {
      dialog.close()
    }
  }, [isOpen])

  // Sync native close (Esc, closedby="any", form method="dialog") with React state
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    const handleClose = () => {
      if (isOpen && typeof onClose === 'function') {
        onClose()
      }
    }

    // Safari fallback for closedby="any" backdrop click
    let pressedOutside = false
    const isOutside = (e) => {
      const r = dialog.getBoundingClientRect()
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
    }
    const handlePointerDown = (e) => {
      pressedOutside = isOutside(e)
    }
    const handlePointerUp = (e) => {
      if (pressedOutside && isOutside(e) && dialog.open) {
        dialog.close()
      }
      pressedOutside = false
    }

    dialog.addEventListener('close', handleClose)
    dialog.addEventListener('pointerdown', handlePointerDown)
    dialog.addEventListener('pointerup', handlePointerUp)
    return () => {
      dialog.removeEventListener('close', handleClose)
      dialog.removeEventListener('pointerdown', handlePointerDown)
      dialog.removeEventListener('pointerup', handlePointerUp)
    }
  }, [isOpen, onClose])

  const bookingUrl =
    teaserSettings?.bookingUrl ||
    teaserSettings?.callBookingUrl ||
    'https://superprofile.bio/bookings/crafture?sessionId=678f9349e36a40199ee74cbe'
  const ctaHeadline = teaserSettings?.ctaHeadline || DEFAULT_HEADLINE
  const ctaSubtext = teaserSettings?.ctaSubtext || DEFAULT_SUBTEXT
  const ctaButtonLabel = teaserSettings?.ctaButtonLabel || 'Book my free 15-minute call'

  const cleanWa = String(
    teaserSettings?.whatsappNumber || teaserSettings?.whatsappCtaNumber || ''
  ).replace(/\D/g, '')
  const waMessage = `Hi Crafture team, I'm ${candidateName || 'a candidate'} targeting ${
    targetRole || 'my next role'
  }${typeof healthScore === 'number' ? ` (Career Health Score: ${healthScore}/${healthScoreMax})` : ''} and would like to unlock my complete Career GPS Report.`
  const whatsappUrl = cleanWa
    ? `https://wa.me/${cleanWa}?text=${encodeURIComponent(waMessage)}`
    : `https://wa.me/?text=${encodeURIComponent(waMessage)}`

  const unlockItems = [
    'Remaining hurting bullet diagnostics & STAR Method rewrites',
    'All hidden high-impact ATS keywords & skills gaps',
    'Full LinkedIn About rewrite, Headlines #2–#3 & Experience upgrades',
    'Complete 30-day execution roadmap & ATS-ready .docx resume',
  ]

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby="unlock-modal-title"
      className="m-0 mt-auto sm:m-auto w-full sm:max-w-md max-w-none max-h-[90vh] overflow-y-auto bg-transparent p-0 border-0 outline-none"
    >
      {isOpen && (
        <motion.div
          initial={reduceMotion ? false : { opacity: 0, scale: 0.96, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={
            reduceMotion
              ? { duration: 0 }
              : { type: 'spring', stiffness: 380, damping: 30 }
          }
          className="w-full rounded-t-2xl sm:rounded-2xl bg-[var(--surface-raised)] border border-emerald-500/25 dark:border-emerald-400/25 shadow-2xl p-5 sm:p-6 pb-7 sm:pb-6 space-y-4 text-left"
        >
          {/* Top Bar: Preview Badge + X Close */}
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-[#102419] border border-emerald-500/30">
              <ShinyText>See your full report</ShinyText>
            </span>

            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label="Close unlock dialog"
              className="w-9 h-9 rounded-lg flex items-center justify-center border border-[var(--border-default)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-sunken)] transition-colors duration-150 cursor-pointer shrink-0"
            >
              <X size={16} weight="bold" />
            </button>
          </div>

          {/* Optional context chip */}
          {contextLabel && (
            <div className="px-3 py-1.5 rounded-lg bg-[var(--surface-sunken)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-secondary)]">
              Selected: <span className="font-semibold text-[var(--text-primary)]">{contextLabel}</span>
            </div>
          )}

          {/* Dynamic Headline & FOMO Subtext */}
          <div className="space-y-1.5">
            <h1
              id="unlock-modal-title"
              className="text-lg sm:text-xl font-bold text-[var(--text-primary)] leading-snug tracking-tight"
              style={{ fontFamily: 'var(--font-head)' }}
            >
              {ctaHeadline}
            </h1>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              {ctaSubtext}
            </p>
          </div>

          {/* What You Unlock Mini-List */}
          <SpotlightCard className="p-3.5 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border-default)] space-y-2">
            <div className="text-xs font-bold text-[var(--text-primary)]">
              What you unlock for {targetRole || 'your target role'}:
            </div>
            <ul className="space-y-1.5">
              {unlockItems.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2 text-xs text-[var(--text-secondary)] leading-snug">
                  <CheckCircle size={15} weight="fill" className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </SpotlightCard>

          {/* Action Buttons */}
          <div className="space-y-2.5 pt-1">
            <MagnetButton as="div" className="w-full">
              <ShimmerButton
                as="a"
                href={safeHref(bookingUrl)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  if (typeof onBookCall === 'function') onBookCall()
                }}
                className="w-full min-h-[44px] px-4 py-2.5 text-xs sm:text-sm no-underline"
              >
                <CalendarBlank size={17} weight="bold" />
                <span>{ctaButtonLabel}</span>
                <ArrowRight size={14} weight="bold" />
              </ShimmerButton>
            </MagnetButton>

            <MagnetButton
              as="a"
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => trackEvent('whatsapp_cta_clicked', { source: 'unlock_modal', targetRole })}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold shadow-sm transition-colors duration-150 no-underline cursor-pointer"
            >
              <WhatsappLogo size={17} weight="fill" />
              <span>Connect on WhatsApp</span>
            </MagnetButton>
          </div>

          <CouponUnlockForm
            source="unlock_modal"
            idSuffix="modal"
            onCouponUnlocked={(data) => {
              if (typeof onCouponUnlocked === 'function') onCouponUnlocked(data)
              dialogRef.current?.close()
            }}
          />

          {/* Trust Footer */}
          <div className="pt-1 flex items-center justify-center gap-1.5 text-xs text-[var(--text-muted)]">
            <ShieldCheck size={14} weight="fill" className="text-emerald-600 dark:text-emerald-400" />
            <span>100% Free • Instant Unlock After Call</span>
          </div>
        </motion.div>
      )}
    </dialog>
  )
}
