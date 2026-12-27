import { useState, useEffect } from 'react'
import useAppStore from '../../store/useAppStore'
import { PaperPlaneTilt, UsersThree, Check } from '@phosphor-icons/react'

const OUTREACH_PRESETS = ['0', '1–5', '6–15', '16–30', '30+', 'Not sure']
const REFERRAL_PRESETS = ['0', '1–3', '4–10', '10+', 'Not sure']

export default function OutreachReferralInput({ value, onChange, error }) {
  const { formData, setFormData } = useAppStore()

  const currentObj = typeof value === 'object' && value !== null ? value : {}
  // No fake defaults: nothing pre-selected.
  const [outreach, setOutreach] = useState(currentObj.outreach || formData.outreach || null)
  const [referrals, setReferrals] = useState(currentObj.referralsMonth || formData.referralsMonth || null)

  useEffect(() => {
    if (typeof value === 'object' && value !== null) {
      if (value.outreach) setOutreach(value.outreach)
      if (value.referralsMonth) setReferrals(value.referralsMonth)
    }
  }, [value])

  const handleOutreachSelect = (preset) => {
    setOutreach(preset)
    setFormData('outreach', preset)
    onChange({ outreach: preset, referralsMonth: referrals })
  }

  const handleReferralSelect = (preset) => {
    setReferrals(preset)
    setFormData('referralsMonth', preset)
    onChange({ outreach, referralsMonth: preset })
  }

  return (
    <div className="space-y-6">
      {/* 1. Weekly Personalized Outreach Messages */}
      <div className="space-y-2.5">
        <label className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
          <span className="flex items-center gap-1.5">
            <PaperPlaneTilt size={15} className="text-[var(--primary)] shrink-0" />
            1. Messages you send to recruiters or hiring managers (every week)
          </span>
          <span className="text-[11px] text-[var(--text-muted)] font-normal">To recruiters & hiring managers</span>
        </label>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {OUTREACH_PRESETS.map((preset) => {
            const isSelected = outreach === preset
            return (
              <button
                key={preset}
                type="button"
                onClick={() => handleOutreachSelect(preset)}
                className={`min-h-[44px] p-3 rounded-xl border text-center text-xs font-bold font-mono transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-[var(--primary)] text-white border-[var(--primary)] shadow-sm'
                    : 'bg-[var(--surface-sunken)] border-[var(--border-default)] text-[var(--text-primary)] hover:border-[var(--primary)]/60 hover:bg-[var(--surface-base)]'
                }`}
              >
                {preset}
                <span className="block text-[10px] font-normal text-[var(--text-muted)] mt-0.5 opacity-80">
                  {preset === 'Not sure' ? 'I do not know' : 'msg/wk'}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {/* 2. Monthly Referral Requests */}
      <div className="space-y-2.5">
        <label className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
          <span className="flex items-center gap-1.5">
            <UsersThree size={15} className="text-[#10B981] shrink-0" />
            2. Times you ask a person in a company to refer you (every month)
          </span>
          <span className="text-[11px] text-[var(--text-muted)] font-normal">Internal employee referrals</span>
        </label>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {REFERRAL_PRESETS.map((preset) => {
            const isSelected = referrals === preset
            return (
              <button
                key={preset}
                type="button"
                onClick={() => handleReferralSelect(preset)}
                className={`min-h-[44px] p-3 rounded-xl border text-center text-xs font-bold font-mono transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-[#10B981] text-white border-[#10B981] shadow-sm'
                    : 'bg-[var(--surface-sunken)] border-[var(--border-default)] text-[var(--text-primary)] hover:border-[#10B981]/60 hover:bg-[var(--surface-base)]'
                }`}
              >
                {preset}
                <span className="block text-[10px] font-normal text-[var(--text-muted)] mt-0.5 opacity-80">
                  {preset === 'Not sure' ? 'I do not know' : 'refs/mo'}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      <p className="text-[11px] text-[var(--text-muted)] italic">
        A referral means a person who works in the company sends your resume to their team.
      </p>
    </div>
  )
}
