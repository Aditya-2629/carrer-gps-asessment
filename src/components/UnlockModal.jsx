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
  Ticket,
  SpinnerGap,
} from '@phosphor-icons/react'
import { api } from '../lib/api'
import { trackEvent } from '../lib/posthog'
import { SpotlightCard, MagnetButton, ShimmerButton, ShinyText } from './motion'

const DEFAULT_HEADLINE = '50% Preview — Unlock Your Complete Career GPS Report & Updated ATS Resume'
const DEFAULT_SUBTEXT =
  'Book your free 15-min strategy call or message us on WhatsApp to unlock all bullet rewrites, missing keywords, LinkedIn positioning & your updated ATS resume.'

export default function UnlockModal({
  isOpen,
  onClose,
  contextLabel = '',
  teaserSettings = {},
  candidateName = 'Candidate',
  targetRole = 'your target role',
  healthScore = null,
  onBookCall,
  onUnlocked,
}) {
  const dialogRef = useRef(null)
  const reduceMotion = useReducedMotion()
  const [showCodeForm, setShowCodeForm] = useState(false)
  const [accessCode, setAccessCode] = useState('')
  const [isRedeeming, setIsRedeeming] = useState(false)
  const [codeError, setCodeError] = useState('')

  useEffect(() => {
    if (!isOpen) return
    setCodeError('')
    try {
      const pending = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('pendingAccessCode') : null
      if (pending) {
        const clean = String(pending).trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
        if (clean) {
          setAccessCode(clean)
          setShowCodeForm(true)
        }
      }
    } catch (_e) {}
  }, [isOpen])

  const handleApplyCode = async (e) => {
    e?.preventDefault()
    const clean = String(accessCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
    if (clean.length !== 6) {
      setCodeError('Please enter a valid 6-character access code.')
      return
    }
    setIsRedeeming(true)
    setCodeError('')
    try {
      const res = await api.redeemAccessCode({ code: clean })
      if (!res?.success || !res?.reportUnlocked) {
        throw new Error(res?.message || 'Unable to apply access code.')
      }
      try {
        sessionStorage.removeItem('pendingAccessCode')
      } catch (_e) {}
      trackEvent('access_code_redeemed', { source: 'unlock_modal', targetRole })
      setAccessCode('')
      setShowCodeForm(false)
      if (typeof onUnlocked === 'function') {
        onUnlocked(res.report || null, res.accessGrant || null)
      }
      dialogRef.current?.close()
    } catch (err) {
      setCodeError(err?.message || 'Invalid access code.')
    } finally {
      setIsRedeeming(false)
    }
  }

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
  const ctaButtonLabel = teaserSettings?.ctaButtonLabel || 'Book Free 1:1 Strategy Call'

  const cleanWa = String(
    teaserSettings?.whatsappNumber || teaserSettings?.whatsappCtaNumber || ''
  ).replace(/\D/g, '')
  const waMessage = `Hi Crafture team, I'm ${candidateName || 'a candidate'} targeting ${
    targetRole || 'my next role'
  }${healthScore == null ? '' : ` (Career Health Score: ${healthScore}/100)`} and would like to unlock my complete Career GPS Report.`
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
              <ShinyText>50% Preview • Unlock Complete Report</ShinyText>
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

          {/* Secondary Access Code Toggle (subtle, keeps Call Booking as primary CTA) */}
          <div className="pt-1 border-t border-[var(--border-default)]">
            {!showCodeForm ? (
              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setShowCodeForm(true)
                    setCodeError('')
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] underline underline-offset-2 transition-colors cursor-pointer"
                >
                  <Ticket size={14} weight="duotone" />
                  <span>Have an access code?</span>
                </button>
              </div>
            ) : (
              <form onSubmit={handleApplyCode} className="space-y-2 pt-1.5">
                <label
                  htmlFor="access-code-input"
                  className="block text-[11px] font-semibold text-[var(--text-secondary)]"
                >
                  Enter your 6-character access code
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="access-code-input"
                    type="text"
                    inputMode="text"
                    autoComplete="off"
                    maxLength={6}
                    value={accessCode}
                    onChange={(e) => {
                      const next = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
                      setAccessCode(next)
                      if (codeError) setCodeError('')
                    }}
                    placeholder="e.g. AB2CD3"
                    disabled={isRedeeming}
                    className="flex-1 min-h-[40px] px-3 rounded-lg bg-[var(--surface-sunken)] border border-[var(--border-default)] focus:border-emerald-500 focus:outline-none text-sm font-mono font-semibold tracking-widest uppercase text-[var(--text-primary)] placeholder:tracking-normal placeholder:font-normal placeholder:text-[var(--text-muted)]"
                  />
                  <button
                    type="submit"
                    disabled={isRedeeming || accessCode.length !== 6}
                    className="min-h-[40px] px-4 rounded-lg bg-[var(--text-primary)] hover:opacity-90 disabled:opacity-50 text-[var(--surface-base)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-opacity cursor-pointer disabled:cursor-not-allowed shrink-0"
                  >
                    {isRedeeming ? (
                      <>
                        <SpinnerGap size={14} className="animate-spin" />
                        <span>Applying…</span>
                      </>
                    ) : (
                      <span>Apply</span>
                    )}
                  </button>
                </div>
                {codeError && (
                  <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                    {codeError}
                  </p>
                )}
              </form>
            )}
          </div>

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
