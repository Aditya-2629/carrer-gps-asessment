import { useState, useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useMutation } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import { EnvelopeSimple, SpinnerGap, ArrowRight, WarningCircle } from '@phosphor-icons/react'
import useAppStore, { GATE_STEPS, showToast } from '../../store/useAppStore'
import { api } from '../../lib/api'
import { getFriendlyErrorMessage } from '../../lib/errorMessages'
import { trackAnalytics } from '../../lib/analytics'
import { BlurText, MagnetButton, ShimmerButton } from '../motion'
import CraftureAnimatedMascot from '../common/CraftureAnimatedMascot'

const schema = z.object({
  email: z.string().email('Please enter a valid email address'),
})

export default function EmailStep() {
  const { setEmail, setGateStep } = useAppStore()
  const [shaking, setShaking] = useState(false)

  useEffect(() => {
    trackAnalytics({ currentPhase: 'gate', currentStep: 'email' })
  }, [])

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver: zodResolver(schema) })

  const mutation = useMutation({
    mutationFn: api.sendOtp,
    onSuccess: (data, variables) => {
      setEmail(variables.email)
      const setDevOtp = useAppStore.getState().setDevOtp
      if (data?.dev_otp) {
        setDevOtp(data.dev_otp)
      } else {
        setDevOtp('')
      }
      setGateStep(GATE_STEPS.OTP)
    },
    onError: (err) => {
      setShaking(true)
      setTimeout(() => setShaking(false), 500)
      showToast(getFriendlyErrorMessage(err, 'Failed to send verification code. Please check your email and try again.'), 'error')
    },
  })

  const onSubmit = (data) => {
    trackAnalytics({ currentPhase: 'gate', currentStep: 'email', abandonedDraft: { email: data.email } })
    mutation.mutate({ email: data.email })
  }

  return (
    <div>
      <div className="mb-6 flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2
            className="text-2xl font-bold mb-1.5 text-[var(--text-primary)]"
            style={{ fontFamily: 'var(--font-head)' }}
          >
            <BlurText text="Your Career GPS is ready!" delay={0.06} />
          </h2>
          <p className="text-[var(--text-secondary)] text-sm leading-relaxed" style={{ fontFamily: 'var(--font-body)' }}>
            Enter your email to unlock your personalized AI analysis.
          </p>
        </div>
        <CraftureAnimatedMascot pose="wave" size={76} interactive={false} className="shrink-0" />
      </div>

      <form onSubmit={handleSubmit(onSubmit)} noValidate>
        <motion.div
          className={shaking ? 'shake' : ''}
          animate={shaking ? { x: [0, -8, 8, -6, 6, 0] } : {}}
          transition={{ duration: 0.4 }}
        >
          <div className="mb-4 flex flex-col gap-2">
            <label
              htmlFor="email-input"
              className="text-xs font-semibold tracking-wider text-[var(--text-tertiary)] uppercase"
            >
              Email Address
            </label>
            <div className="relative">
              <input
                {...register('email')}
                id="email-input"
                type="email"
                placeholder="you@example.com"
                autoFocus
                onBlur={(e) => {
                  const val = e.target.value?.trim()
                  if (val) {
                    trackAnalytics({ currentPhase: 'gate', currentStep: 'email', abandonedDraft: { email: val } })
                  }
                }}
                className={`premium-input ${errors.email ? 'error' : ''}`}
                aria-invalid={!!errors.email}
                aria-describedby={errors.email ? 'email-error' : undefined}
              />
            </div>
            {errors.email && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                id="email-error"
                className="flex items-center gap-1.5 mt-1 text-sm"
                style={{ color: '#ef4444' }}
                role="alert"
              >
                <WarningCircle size={15} weight="fill" />
                <span>{errors.email.message}</span>
              </motion.div>
            )}
          </div>

          {mutation.isError && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="mb-4 p-3 rounded-xl text-sm flex items-center gap-2"
              style={{
                background: 'rgba(239,68,68,0.08)',
                border: '1px solid rgba(239,68,68,0.2)',
                color: '#ef4444',
              }}
              role="alert"
            >
              <WarningCircle size={16} weight="fill" />
              <span>{mutation.error?.message || 'Something went wrong. Please try again.'}</span>
            </motion.div>
          )}

          <MagnetButton
            as="div"
            className="w-full"
            disabled={mutation.isPending}
          >
            <ShimmerButton
              type="submit"
              id="send-otp-btn"
              className="w-full min-h-[44px]"
              disabled={mutation.isPending}
            >
              {mutation.isPending ? (
                <>
                  <SpinnerGap size={18} className="animate-spin" />
                  <span>Sending secure code...</span>
                </>
              ) : (
                <>
                  <span>Unlock Report</span>
                  <ArrowRight size={16} weight="bold" />
                </>
              )}
            </ShimmerButton>
          </MagnetButton>
        </motion.div>
      </form>
    </div>
  )
}

