import { useCallback, useState, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { ArrowLeft, ArrowRight, RocketLaunch, WarningCircle, CheckCircle } from '@phosphor-icons/react'
import useAppStore from '../../store/useAppStore'
import { api } from '../../lib/api'
import { trackAnalytics } from '../../lib/analytics'
import PhoneInput from '../ui/PhoneInput'
import RadioGroup from '../ui/RadioGroup'
import CheckboxGroup from '../ui/CheckboxGroup'
import TextInput from '../ui/TextInput'
import LocationSearchInput from '../ui/LocationSearchInput'
import TextareaInput from '../ui/TextareaInput'
import FileUpload from '../ui/FileUpload'
import NumberNAInput from '../ui/NumberNAInput'
import QuantitativeInput from '../ui/QuantitativeInput'
import FunnelGridInput from '../ui/FunnelGridInput'
import TargetRoleInput from '../ui/TargetRoleInput'
import PresetOrNumberInput from '../ui/PresetOrNumberInput'
import FrustrationCustomInput from '../ui/FrustrationCustomInput'
import VisaLocationInput from '../ui/VisaLocationInput'
import OutreachReferralInput from '../ui/OutreachReferralInput'
import { STEPS } from '../../lib/assessmentSteps'
import { normalizeLinkedInUrl } from '../../lib/linkedinUrlUtils'
import { validateVisaStep, validateFunnelStep, validateOutreachStep, checkLinkedIn, parseRangeOrNumber } from '../../lib/formValidation'

export default function StepRenderer({ step, onNext, onBack, isFirst, isLast, stepIndex, totalSteps }) {
  const { formData, setFormData, resumeAnalysis } = useAppStore()
  const [error, setError] = useState('')
  const [shaking, setShaking] = useState(false)
  const [activeReaction, setActiveReaction] = useState(null)

  const currentValue = formData[step.name]
  const isResumeStep = step.name === 'resume' || step.type === 'file'
  const isAnalyzingResume = isResumeStep && resumeAnalysis?.status === 'analyzing'
  // Next stays grey/disabled on the resume step until the upload has fully
  // completed; it turns active green the moment analysis completes.
  const cachedResumeReady = (() => {
    if (!isResumeStep) return false
    try {
      const state = useAppStore.getState()
      if (!(state.resumeFile instanceof File)) return false
      const cached = sessionStorage.getItem('craftureResumeReport')
      if (!cached) return false
      const parsed = JSON.parse(cached)
      return Boolean((parsed?.analysis || parsed?.meta?.canonicalResume)
        && (!parsed?.meta?.filename || parsed.meta.filename === state.resumeFile.name))
    } catch { return false }
  })()
  const isResumeReady =
    isResumeStep &&
    ((resumeAnalysis?.status === 'completed' &&
      Boolean(resumeAnalysis?.data?.canonicalResume || resumeAnalysis?.data?.analysis))
      || cachedResumeReady)
  const isNextDisabled = isResumeStep && (!isResumeReady || resumeAnalysis?.status === 'error' || Boolean(error))

  // One subtle pulse/shine when the upload completes, so the user notices
  // Next is now active. Only on the transition into "completed", not on
  // every render or when returning to an already-completed resume step.
  const [justBecameReady, setJustBecameReady] = useState(false)
  const prevResumeStatusRef = useRef(resumeAnalysis?.status)
  useEffect(() => {
    const prevStatus = prevResumeStatusRef.current
    prevResumeStatusRef.current = resumeAnalysis?.status
    if (!isResumeReady || prevStatus === 'completed') return undefined
    setJustBecameReady(true)
    const timer = setTimeout(() => setJustBecameReady(false), 1800)
    return () => clearTimeout(timer)
  }, [isResumeReady, resumeAnalysis?.status])

  useEffect(() => {
    setActiveReaction(null)
  }, [step.id])

  const triggerError = useCallback((msg) => {
    setError(msg)
    setShaking(true)
    setTimeout(() => setShaking(false), 400)
  }, [])

  const handleValue = useCallback(
    (value) => {
      setFormData(step.name, value)
      setError('')

      // Synchronize backward-compatible keys
      if (step.name === 'funnel90d' && typeof value === 'object' && value !== null) {
        // Null stays null: untouched stage is "not answered", never 0/1000/'No Offer Yet'.
        const screens = value.recruiterScreens ?? value.screens ?? null
        const finals = value.finalRounds ?? value.finals ?? null
        setFormData('interviews', screens)
        setFormData('humanScreen', screens)
        setFormData('recruiterScreens', screens)
        setFormData('assessments', value.assessments ?? null)
        setFormData('aiInterviews', value.aiInterviews ?? null)
        setFormData('technicalRounds', value.technicalRounds ?? null)
        setFormData('finalRounds', finals)
        setFormData('offers', value.offers ?? null)
        setFormData('joiningStatus', value.joiningStatus || null)
        setFormData('applications90d', value.applications90d ?? null)
        setFormData('applications90dExact', value.applications90dExact ?? null)
        setFormData('applications90dBand', value.applications90dBand ?? null)
        setFormData('applications90dIsEstimate', value.applications90dIsEstimate === true) // Round80
      } else if (step.name === 'apps30d') {
        const rawNum = parseRangeOrNumber(value, 0)
        const weekly = Math.round(rawNum / 4.33)
        setFormData('appsWeek', weekly)
      } else if (step.name === 'visa' && typeof value === 'object' && value !== null) {
        setFormData('visa', value.visa ?? null)
        setFormData('location', value.location ?? null)
        setFormData('sponsor', value.sponsor ?? null)
        setFormData('jobType', value.jobType ?? null)
      } else if (step.name === 'outreach' && typeof value === 'object' && value !== null) {
        setFormData('outreach', value.outreach ?? null)
        setFormData('referralsMonth', value.referralsMonth ?? null)
      } else if (step.name === 'searchMethods') {
        let style = null
        if (Array.isArray(value) && value.length > 0) {
          style = 'Speed-Clicker ⚡ — 80%+ LinkedIn \'Easy Apply\' & one-click blasts'
          if (value.some((v) => v.includes('Referrals'))) {
            style = 'Referral Hunter 🤝 — DMing hiring managers, engineers & alumni before applying'
          } else if (value.some((v) => v.includes('Direct Recruiter'))) {
            style = 'The Customizer 🛠️ — Tailoring resume keywords for almost every job description'
          } else if (value.some((v) => v.includes('Company Career'))) {
            style = 'Portal Sniper 🎯 — Applying on direct company career portals with one master resume'
          }
        }
        setFormData('searchStyle', style)
      } else if (step.name === 'frustration' || step.type === 'frustration-custom') {
        const selectedOpt = typeof value === 'object' && value !== null ? value.selected : value
        const note = typeof value === 'object' && value !== null ? (value.note || '') : ''
        // 'Other' alone is not an answer — the candidate's own words are
        // the biggestProblem, otherwise only "Other" reached the report.
        const stated = selectedOpt === 'Other' ? note : (note ? `${selectedOpt} — ${note}` : selectedOpt)
        setFormData('biggestProblem', stated || '')
        setFormData('biggestChallenge', stated || '')
      }

      if (step.reaction?.[value]) {
        setActiveReaction(step.reaction[value])
      }

      if (['name', 'fullName', 'email', 'phone', 'linkedin', 'targetRole'].includes(step.name)) {
        if (window.__craftureDraftPingTimer) clearTimeout(window.__craftureDraftPingTimer)
        window.__craftureDraftPingTimer = setTimeout(() => {
          const fd = useAppStore.getState().formData || {}
          trackAnalytics({
            currentPhase: 'assessment',
            currentStep: String(step.id || ''),
            abandonedDraft: {
              name: fd.name || fd.fullName || '',
              email: fd.email || '',
              phone: fd.phone || '',
              linkedin: fd.linkedin || '',
              targetRole: fd.targetRole || '',
            },
          })
        }, 600)
      }
    },
    [step, setFormData]
  )

  const validate = useCallback(() => {
    const val = formData[step.name]

    if (step.name === 'resume' || step.type === 'file') {
      const storeState = useAppStore.getState()
      const analysis = storeState.resumeAnalysis
      const resumeFile = storeState.resumeFile
      if (analysis?.status === 'analyzing') {
        // Resume extraction currently running; silently prevent advancing without triggering an error alert
        return false
      }
      if (analysis?.status === 'error') {
        triggerError(analysis?.error || 'Please upload a valid resume in PDF or .docx format.')
        return false
      }
      if (!val && !resumeFile && (!analysis?.data || !analysis?.data?.canonicalResume)) {
        triggerError('Please upload your resume to continue.')
        return false
      }
      return true
    }

    if (step.required === false && (val === undefined || val === null || String(val).trim() === '')) {
      return true
    }

    if (step.type === 'funnel-grid') {
      const r = validateFunnelStep(val || {})
      if (!r.ok) { triggerError(r.error); return false }
      return true
    }

    if (step.type === 'visa-location') {
      // handleValue syncs formData.visa to the plain string value (backend
      // shape), overwriting the {visa, location, sponsor, jobType} object
      // VisaLocationInput emits. Rebuild the object from the synced keys
      // or validation always sees visa as empty, even when all 4 cards
      // are filled.
      const visaObj = (val && typeof val === 'object')
        ? val
        : { visa: val || formData.visa, location: formData.location, sponsor: formData.sponsor, jobType: formData.jobType }
      const r = validateVisaStep(visaObj)
      if (!r.ok) { triggerError(r.error); return false }
      return true
    }

    if (step.type === 'outreach-referral') {
      // Same overwrite pattern as visa: formData.outreach is the string.
      const outreachObj = (val && typeof val === 'object')
        ? val
        : { outreach: val || formData.outreach, referralsMonth: formData.referralsMonth }
      const r = validateOutreachStep(outreachObj)
      if (!r.ok) { triggerError(r.error); return false }
      return true
    }

    if (step.type === 'targetRole') {
      const target = val || formData.targetRole
      if (!target || !String(target).trim()) {
        triggerError('Please specify your target role.')
        return false
      }
      return true
    }

    if (step.type === 'frustration-custom') {
      const selected = typeof val === 'object' && val !== null ? val.selected : val
      const note = typeof val === 'object' && val !== null ? (val.note || '') : ''
      if (!selected || !String(selected).trim() || (selected === 'Other' && !String(note).trim())) {
        triggerError('Please pick your biggest problem. If you picked Something else, please write your problem in the box.')
        return false
      }
      return true
    }

    if (val === undefined || val === null || val === '') {
      triggerError('Please pick one answer. A rough guess is fine.')
      return false
    }
    if (val === 'Other') {
      triggerError('Please write your answer in the box, or pick another answer.')
      return false
    }

    if (step.type === 'quantitative') {
      if (typeof val === 'object') {
        if (val.is_na) return true
        if (val.raw === undefined || val.raw === null || String(val.raw).trim() === '') {
          triggerError('Please enter a number or select N/A.')
          return false
        }
      } else if (String(val).trim() === '') {
        triggerError('Please enter a number or select N/A.')
        return false
      }
    }

    if (step.type === 'preset-or-number') {
      if (val === undefined || val === null || String(val).trim() === '') {
        triggerError('Please select a preset or enter a number.')
        return false
      }
    }

    if (Array.isArray(val) && val.length === 0) {
      triggerError('Please pick at least one answer.')
      return false
    }

    if (step.type === 'phone') {
      const digits = String(val).replace(/\D/g, '')
      if (digits.length < 10 || digits.length > 15) {
        triggerError('Please enter a valid phone number with country code, or tap Skip.')
        return false
      }
      setFormData('phoneSkipped', false)
    }

    if (step.name === 'linkedin' || (step.type === 'input' && step.inputType === 'url')) {
      if (val && String(val).trim()) {
        const normalized = normalizeLinkedInUrl(String(val))
        if (normalized) {
          setFormData(step.name, normalized)
          return true
        }
        if (step.name !== 'linkedin' && step.name !== 'phone') {
          try {
            new URL(String(val))
            return true
          } catch {
            try {
              new URL(`https://${String(val).trim()}`)
              setFormData(step.name, `https://${String(val).trim()}`)
              return true
            } catch {}
          }
        }
        triggerError(checkLinkedIn(String(val)).error || 'Please paste a link like linkedin.com/in/your-name.')
        return false
      }
    }
    return true
  }, [formData, step, triggerError, setFormData, handleValue])

  const handleNext = useCallback(() => {
    const storeState = useAppStore.getState()
    const analysis = storeState.resumeAnalysis
    if ((step.name === 'resume' || step.type === 'file') && analysis?.status === 'analyzing') {
      return
    }
    if (!validate()) return

    // Phase 6R item 1: cleared LinkedIn = explicit skip; stale scrape
    // data/cache/promise from an earlier entry must not survive.
    if (step.name === 'linkedin' && !(typeof formData.linkedin === 'string' && formData.linkedin.trim())) {
      useAppStore.getState().setFormData('skipLinkedin', true)
      useAppStore.getState().setFormData('linkedinData', null)
      if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem('craftureLinkedinScrape')
      if (typeof window !== 'undefined') {
        window.__linkedinScrapeInProgress = null
        window.__linkedinScrapePromise = null
      }
    }
    // Step background scrape trigger: non-blocking LinkedIn scrape
    if (step.name === 'linkedin' && typeof formData.linkedin === 'string' && formData.linkedin.trim()) {
      useAppStore.getState().setFormData('skipLinkedin', false)
      const url = normalizeLinkedInUrl(formData.linkedin.trim()) || formData.linkedin.trim()
      const currentSlug = url.toLowerCase().match(/linkedin\.com\/in\/([^/?#]+)/)?.[1] || ''
      const cachedUrl = formData.linkedinData?.url || formData.linkedinData?.profileUrl || ''
      const cachedSlug = cachedUrl.toLowerCase().match(/linkedin\.com\/in\/([^/?#]+)/)?.[1] || ''
      if (currentSlug && cachedSlug && currentSlug !== cachedSlug) {
        useAppStore.getState().setFormData('linkedinData', null)
        if (typeof sessionStorage !== 'undefined') {
          sessionStorage.removeItem('craftureLinkedinScrape')
        }
        if (typeof window !== 'undefined') {
          window.__linkedinScrapeInProgress = null
          window.__linkedinScrapePromise = null
        }
      }
      window.__linkedinScrapePromise = api
        .scrapeLinkedInProfile(url)
        .then((res) => {
          if (res?.success && res?.profile) {
            useAppStore.getState().setFormData('linkedinData', res.profile)
            try {
              sessionStorage.setItem('craftureLinkedinScrape', JSON.stringify(res.profile))
            } catch (_e) {}
            return res.profile
          }
          return null
        })
        .catch(() => null)
    }

    onNext()
  }, [validate, onNext, step.name, formData.linkedin])

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        const tag = document.activeElement?.tagName?.toLowerCase()
        if (tag === 'textarea') return
        if (tag === 'button' && document.activeElement?.type !== 'submit') return
        e.preventDefault()
        handleNext()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [handleNext])

  return (
    <div className="quiz-card p-4 sm:p-8 relative flex flex-col min-h-[calc(100dvh_-_212px)] sm:min-h-0">
      {/* Clean Card Header: Chapter badge + Step X of 14 */}
      <div className="flex items-center justify-between gap-3 mb-3 sm:mb-5">
        {step.chapter ? (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[var(--surface-strong)] border border-[var(--border-default)] text-xs font-semibold tracking-wide text-[var(--primary)]">
            <span className="text-sm select-none">{step.icon || '🧭'}</span>
            <span className="truncate">{step.chapter}</span>
          </span>
        ) : <div />}

        <span
          className="inline-flex items-center px-2.5 py-1 rounded-md font-mono text-xs font-semibold text-[var(--text-secondary)] bg-[var(--surface-sunken)] border border-[var(--border-default)] tabular-nums"
          aria-label={`Step ${Math.min((stepIndex ?? step.id - 1) + 1, totalSteps || STEPS.length)} of ${totalSteps || STEPS.length}`}
        >
          Step {Math.min((stepIndex ?? step.id - 1) + 1, totalSteps || STEPS.length)} of {totalSteps || STEPS.length}
        </span>
      </div>

      {/* Question Header */}
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="mb-4 sm:mb-6"
      >
        <h2
          className="text-xl sm:text-2xl font-bold leading-snug mb-2 text-[var(--text-primary)]"
          style={{ letterSpacing: '-0.02em' }}
        >
          {step.label}
        </h2>

        {step.sublabel && (
          <p
            className="text-sm leading-relaxed text-[var(--text-muted)]"
            style={{ maxWidth: '58ch' }}
          >
            {step.sublabel}
          </p>
        )}

        {/* Interactive Micro Reaction */}
        <AnimatePresence>
          {(activeReaction || (step.reaction && step.reaction[currentValue])) && (
            <motion.div
              initial={{ opacity: 0, y: -4, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -4, scale: 0.96 }}
              transition={{ duration: 0.2 }}
              className="mt-3 px-3 py-1.5 rounded-full bg-[var(--primary-light)] border border-[var(--primary)]/30 text-xs font-semibold text-[var(--primary)] inline-flex items-center gap-2 shadow-xs"
            >
              <CheckCircle size={14} weight="fill" className="text-[var(--primary)] shrink-0" />
              <span>{activeReaction || step.reaction[currentValue]}</span>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

      {/* Input */}
      <motion.div
        className="flex-1 flex flex-col justify-center sm:flex-none"
        animate={shaking ? { x: [0, -5, 5, -4, 4, 0] } : {}}
        transition={{ duration: 0.38 }}
      >
        {step.type === 'phone' && (
          <PhoneInput value={currentValue} onChange={handleValue} error={error} step={step} onNext={handleNext} />
        )}
        {step.type === 'radio' && (
          <RadioGroup
            value={currentValue}
            onChange={handleValue}
            error={error}
            step={step}
          />
        )}
        {step.type === 'checkbox' && (
          <CheckboxGroup value={currentValue} onChange={handleValue} error={error} step={step} />
        )}
        {step.type === 'targetRole' && (
          <TargetRoleInput value={currentValue} onChange={handleValue} error={error} onNext={handleNext} />
        )}
        {step.type === 'visa-location' && (
          <VisaLocationInput value={currentValue} onChange={handleValue} error={error} />
        )}
        {step.type === 'outreach-referral' && (
          <OutreachReferralInput value={currentValue} onChange={handleValue} error={error} />
        )}
        {step.type === 'funnel-grid' && (
          <FunnelGridInput value={currentValue} onChange={handleValue} error={error} />
        )}
        {step.type === 'preset-or-number' && (
          <PresetOrNumberInput
            value={currentValue}
            onChange={handleValue}
            presets={step.presets}
            unit={step.unit}
          />
        )}
        {step.type === 'frustration-custom' && (
          <FrustrationCustomInput
            value={currentValue}
            onChange={handleValue}
            options={step.options}
            optionIcons={step.optionIcons}
            error={error}
          />
        )}
        {(step.type === 'location' || step.name === 'location') && (
          <LocationSearchInput
            value={currentValue}
            onChange={handleValue}
            error={error}
            step={step}
            onNext={handleNext}
          />
        )}
        {step.type === 'input' && step.name !== 'location' && (
          <>
            <TextInput value={currentValue} onChange={handleValue} error={error} step={step} onNext={handleNext} />
            {step.name === 'linkedin' && (
              <div className="flex flex-wrap items-center gap-2 mt-3">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium bg-emerald-50 dark:bg-[#102419] text-[#15803D] dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-500/30 shadow-2xs">
                  <CheckCircle size={13} weight="fill" className="text-[#15803D] dark:text-emerald-400 shrink-0" />
                  <span>We check 40+ things on your LinkedIn and whether it matches your resume</span>
                </span>
              </div>
            )}
          </>
        )}
        {step.type === 'textarea' && (
          <TextareaInput value={currentValue} onChange={handleValue} error={error} step={step} />
        )}
        {step.type === 'file' && (
          <>
            <FileUpload value={currentValue} onChange={handleValue} error={error} step={step} onNext={handleNext} />
            <div className="flex flex-wrap items-center gap-2 mt-3">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium bg-emerald-50 dark:bg-[#102419] text-[#15803D] dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-500/30 shadow-2xs">
                <CheckCircle size={13} weight="fill" className="text-[#15803D] dark:text-emerald-400 shrink-0" />
                <span>We check your numbers and compare your resume with up to 100 real job posts</span>
              </span>
            </div>
          </>
        )}
        {step.type === 'input-na' && (
          <NumberNAInput value={currentValue} onChange={handleValue} error={error} step={step} onNext={handleNext} />
        )}
        {step.type === 'quantitative' && (
          <QuantitativeInput value={currentValue} onChange={handleValue} error={error} step={step} onNext={handleNext} />
        )}

        {/* Error */}
        <AnimatePresence>
          {error && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="flex items-center gap-2 mt-3"
              role="alert"
              aria-live="assertive"
            >
              <WarningCircle size={15} weight="fill" style={{ color: '#ef4444', flexShrink: 0 }} />
              <p className="text-sm" style={{ color: '#ef4444' }}>
                {error}
              </p>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

      {/* Navigation */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.15 }}
        className="flex items-center gap-3 mt-auto pt-5 sm:mt-8 sm:pt-0"
      >
        {!isFirst && (
          <button
            type="button"
            onClick={onBack}
            className="btn-ghost min-h-[44px] active:scale-[0.98] transition-transform select-none"
            id={`back-btn-${step.id}`}
            aria-label="Go to previous question"
          >
            <ArrowLeft size={15} weight="bold" />
            Back
          </button>
        )}

        {step.required === false && step.name !== 'linkedin' && (!isLast || step.skippable) && (
          <button
            type="button"
            onClick={() => {
              // Team E 28 Dec: Skip used to keep a half-typed / wrongly
              // auto-detected WhatsApp number in the submitted answers.
              // Skipping clears an invalid number; a valid one is kept.
              if (step.type === 'phone') {
                setFormData('phone', '')
                setFormData('phoneSkipped', true)
              }
              onNext()
            }}
            className="btn-ghost min-h-[44px] active:scale-[0.98] transition-transform select-none"
            aria-label="Skip this question"
          >
            Skip
          </button>
        )}

        <button
          type="button"
          onClick={handleNext}
          disabled={isNextDisabled}
          className={`btn-primary flex-1 min-h-[44px] active:scale-[0.98] select-none ${
            isNextDisabled
              ? `btn-next-waiting ${isAnalyzingResume ? 'cursor-wait' : 'cursor-not-allowed'}`
              : ''
          } ${justBecameReady ? 'btn-next-ready' : ''}`}
          id={isLast ? `submit-btn-${step.id}` : `next-btn-${step.id}`}
          aria-busy={isAnalyzingResume}
          aria-disabled={isNextDisabled || undefined}
        >
          {isAnalyzingResume ? (
            <span className="flex items-center justify-center gap-2">
              <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              <span>Reading your resume...</span>
            </span>
          ) : isLast ? (
            <>
              <span>See my report</span>
              <RocketLaunch size={16} weight="bold" />
            </>
          ) : (
            <>
              <span>Next</span>
              <ArrowRight size={15} weight="bold" />
            </>
          )}
        </button>
      </motion.div>
    </div>
  )
}
