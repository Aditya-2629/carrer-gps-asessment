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
import { SpotlightCard, MagnetButton, ShimmerButton, ShinyText } from './motion'

const DEFAULT_HEADLINE = 'See your full report'
const DEFAULT_SUBTEXT =
  'Book your free 15-min strategy call or message us on WhatsApp to unlock all bullet rewrites, missing keywords, LinkedIn positioning & your updated ATS resume.'


// Shared coupon form: used inside the unlock modal AND directly on the
// locked teaser report, so a candidate with a coupon can always see
// where to enter it without hunting for a locked section to click.
export function CouponUnlockForm({ onCouponUnlocked, source = 'unlock_modal', idSuffix = 'modal' }) {
  const [couponCode, setCouponCode] = useState('')
  const [couponState, setCouponState] = useState({ busy: false, error: '', done: false })
  const [needsOtp, setNeedsOtp] = useState(false)
  const [otp, setOtp] = useState('')
  const [otpSent, setOtpSent] = useState(false)
  const savedEmail = useAppStore((st) => st.email)
  const setSessionToken = useAppStore((st) => st.setSessionToken)
  const setUserId = useAppStore((st) => st.setUserId)
  // Coupon fail = only an inline error; the call/WhatsApp path always
  // stays visible, nothing locks or breaks.
  const applyCoupon = async () => {
    const code = couponCode.trim()
    if (!code || couponState.busy) return
    setCouponState({ busy: true, error: '', done: false })
    try {
      const data = await api.redeemAccessCode(code)
      setCouponState({ busy: false, error: '', done: true })
      trackEvent('coupon_redeemed', { source })
      if (typeof onCouponUnlocked === 'function') onCouponUnlocked(data)
    } catch (err) {
      // Session token missing/expired (e.g. report restored after refresh):
      // do not dead-end. Re-verify OTP right here, then retry the same coupon.
      if (err.status === 401) {
        setNeedsOtp(true)
        setCouponState({ busy: false, error: 'Please verify your email once more below. Your coupon has not been used yet.', done: false })
      } else {
        setCouponState({ busy: false, error: err.message || 'The coupon code could not be applied.', done: false })
      }
    }
  }
  const verifyAndRetry = async () => {
    if (!savedEmail || otp.trim().length < 6 || couponState.busy) return
    setCouponState({ busy: true, error: '', done: false })
    try {
      const data = await api.verifyOtp({ email: savedEmail, otp: otp.trim() })
      if (data.sessionToken) setSessionToken(data.sessionToken)
      if (data.userId) setUserId(data.userId)
      setNeedsOtp(false)
      const redeemed = await api.redeemAccessCode(couponCode.trim())
      setCouponState({ busy: false, error: '', done: true })
      trackEvent('coupon_redeemed', { source })
      if (typeof onCouponUnlocked === 'function') onCouponUnlocked(redeemed)
    } catch (err) {
      setCouponState({ busy: false, error: err.message || 'Verification failed. Please try again.', done: false })
    }
  }
  const sendOtpAgain = async () => {
    if (!savedEmail) return
    try { await api.sendOtp({ email: savedEmail }); setOtpSent(true) } catch (_e) {}
  }
  const inputId = `coupon-code-${idSuffix}`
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
          {couponState.busy ? 'Checking…' : 'Apply'}
        </button>
      </div>
      {couponState.error && (
        <p role="alert" className="text-xs text-red-600 dark:text-red-400">{couponState.error}</p>
      )}
      {needsOtp && (
        <div className="space-y-2 rounded-lg border border-[var(--border-default)] p-2.5">
          <p className="text-xs text-[var(--text-secondary)]">We sent a code to {savedEmail || 'your email'}. Enter it here:</p>
          <div className="flex gap-2">
            <input value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="6-digit code" inputMode="numeric" className="min-w-0 flex-1 rounded-lg border border-[var(--border-default)] bg-[var(--surface-raised)] px-3 py-2 text-sm tracking-widest text-[var(--text-primary)]" />
            <button type="button" onClick={verifyAndRetry} disabled={couponState.busy || otp.length < 6} className="shrink-0 rounded-lg bg-emerald-600 disabled:opacity-50 text-white text-xs font-semibold px-3 py-2 cursor-pointer">Verify &amp; apply</button>
          </div>
          <button type="button" onClick={sendOtpAgain} className="text-xs underline text-[var(--text-secondary)] cursor-pointer">{otpSent ? 'Code sent again' : 'Send a new code'}</button>
        </div>
      )}
      {couponState.done && (
        <p className="text-xs text-emerald-600 dark:text-emerald-400">Coupon applied — your full report is unlocked.</p>
      )}
    </div>
  )
}

export default function UnlockModal({
  isOpen,
  onClose,
  contextLabel = '',
  teaserSettings = {},
  candidateName = 'Candidate',
  targetRole = 'your target role',
  healthScore = 72,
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
  } (Career Health Score: ${healthScore ?? 72}/100) and would like to unlock my complete Career GPS Report.`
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
                href={bookingUrl}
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
