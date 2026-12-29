import { useState, useEffect } from 'react'
import useAppStore from '../../store/useAppStore'
import { APPLICATION_BANDS } from '../../lib/formValidation'
import {
  PhoneCall,
  Code,
  UsersThree,
  Trophy,
  PaperPlaneTilt,
  Robot,
  CheckCircle,
  Clock,
  Minus,
  Plus,
} from '@phosphor-icons/react'

const NUMERIC_STAGES = [
  {
    key: 'applications90d',
    label: 'Jobs you applied to',
    sublabel: 'All jobs you applied to in the last 90 days.',
    icon: PaperPlaneTilt,
    color: '#3b82f6',
    presets: [],
    step: 10,
  },
  {
    key: 'recruiterScreens',
    label: 'First calls with a recruiter',
    sublabel: 'Short first calls. The recruiter checks if you fit the job.',
    icon: PhoneCall,
    color: 'var(--primary)',
    presets: [0, 5, 15, 25, 40, 60],
    step: 1,
    defaultFallback: 2,
  },
  {
    key: 'assessments',
    label: 'Online tests with no person',
    sublabel: 'A test link comes by email. No person talks to you. Example: HackerRank.',
    icon: Code,
    color: '#06b6d4',
    presets: [0, 2, 5, 10, 20, 30],
    step: 1,
    defaultFallback: 1,
  },
  {
    key: 'aiInterviews',
    label: 'Recorded video answers with no person',
    sublabel: 'You record answers on camera. No person talks to you. Example: HireVue.',
    icon: Robot,
    color: '#0D9488',
    presets: [0, 2, 5, 10, 15, 25],
    step: 1,
    defaultFallback: 0,
  },
  {
    key: 'technicalRounds',
    label: 'Interviews with a real person about your work',
    sublabel: 'A person asks about your skills and your past work.',
    icon: Code,
    color: '#15803D',
    presets: [0, 3, 8, 13, 18, 25],
    step: 1,
    defaultFallback: 1,
  },
  {
    key: 'finalRounds',
    label: 'Last interviews with the boss or team',
    sublabel: 'The last round. After this, the company says yes or no.',
    icon: UsersThree,
    color: '#ec4899',
    presets: [0, 1, 3, 5, 8, 12],
    step: 1,
    defaultFallback: 0,
  },
  {
    key: 'offers',
    label: 'Job offers you got',
    sublabel: 'A company said: we want to hire you.',
    icon: Trophy,
    color: 'var(--emerald)',
    presets: [0, 1, 2, 3, 5],
    step: 1,
    defaultFallback: 0,
  },
]

const JOINING_STATUS_OPTIONS = [
  { label: 'I am still thinking', value: 'Offer Received — Evaluating / Onboarding Smoothly' },
  { label: 'I said yes. I will join soon.', value: 'Offer Accepted — Joining Soon' },
  { label: 'Joining is late or stuck', value: 'Offer Delayed / Background / Joining Blocked' },
]

export default function FunnelGridInput({ value, onChange, error }) {
  const { formData } = useAppStore()

  const currentObj = typeof value === 'object' && value !== null ? value : {}
  // No fake defaults: untouched = null (not answered), never 1000 / 0 / 'No Offer Yet'.
  const [funnelData, setFunnelData] = useState({
    applications90d: currentObj.applications90d ?? null,
    applications90dExact: currentObj.applications90dExact ?? null,
    applications90dBand: currentObj.applications90dBand ?? null,
    applications90dIsEstimate: currentObj.applications90dIsEstimate ?? false,
    recruiterScreens: currentObj.recruiterScreens ?? currentObj.screens ?? null,
    assessments: currentObj.assessments ?? null,
    aiInterviews: currentObj.aiInterviews ?? null,
    technicalRounds: currentObj.technicalRounds ?? null,
    finalRounds: currentObj.finalRounds ?? currentObj.finals ?? null,
    offers: currentObj.offers ?? null,
    joiningStatus: currentObj.joiningStatus || null,
  })

  useEffect(() => {
    if (typeof value === 'object' && value !== null) {
      setFunnelData((prev) => ({
        ...prev,
        ...value,
        recruiterScreens: value.recruiterScreens ?? value.screens ?? prev.recruiterScreens,
        finalRounds: value.finalRounds ?? value.finals ?? prev.finalRounds,
      }))
    }
  }, [value])

  const handleBandSelect = (band) => {
    const updated = {
      ...funnelData,
      applications90dBand: band.id,
      applications90dExact: null,
      applications90d: band.midpoint,
      applications90dIsEstimate: band.id !== '0' && band.id !== 'not_sure',
    }
    setFunnelData(updated)
    onChange(updated)
  }

  const handleNumericChange = (key, rawVal) => {
    if (rawVal === 'not_sure') {
      const updated = {
        ...funnelData,
        [key]: null,
        [`${key}NotSure`]: true,
        ...(key === 'recruiterScreens' ? { screens: null } : {}),
        ...(key === 'finalRounds' ? { finals: null } : {}),
      }
      setFunnelData(updated)
      onChange(updated)
      return
    }
    const num = Math.max(0, Math.min(99999, parseInt(rawVal, 10) || 0))
    const updated = {
      ...funnelData,
      [key]: num,
      [`${key}NotSure`]: false,
      // Phase 6R item 4: typing 280 is the answer by itself — record
      // it as exact and clear any quick-select band/estimate flag.
      ...(key === 'applications90d'
        ? { applications90dExact: num, applications90dBand: null, applications90dIsEstimate: false }
        : {}),
      // Keep backward-compatible keys aligned (null stays null — never coerce unknown to 0)
      screens: key === 'recruiterScreens' ? num : (funnelData.recruiterScreens ?? null),
      finals: key === 'finalRounds' ? num : (funnelData.finalRounds ?? null),
    }
    setFunnelData(updated)
    onChange(updated)
  }

  const handleStatusChange = (status) => {
    const updated = {
      ...funnelData,
      joiningStatus: status,
    }
    setFunnelData(updated)
    onChange(updated)
  }

  const appsCount = Number(funnelData.applications90d || 0)
  const screensAndOAs =
    Number(funnelData.recruiterScreens || 0) +
    Number(funnelData.assessments || 0) +
    Number(funnelData.aiInterviews || 0)
  const techCount = Number(funnelData.technicalRounds || 0)
  const finalCount = Number(funnelData.finalRounds || 0)
  const offersCount = Number(funnelData.offers || 0)
  const appToScreenPct = appsCount > 0 ? ((screensAndOAs / appsCount) * 100).toFixed(1) : '0.0'

  return (
    <div className="space-y-4">
      {/* Live 90-Day Funnel Summary Strip */}
      <div className="p-3.5 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border-default)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono tabular-nums text-[var(--text-primary)]">
          <span className="px-2 py-0.5 rounded-full bg-[var(--surface-base)] border border-[var(--border-default)] font-semibold">
            {appsCount.toLocaleString()} Apps
          </span>
          <span className="text-[var(--text-muted)]">→</span>
          <span className="px-2 py-0.5 rounded-full bg-[var(--surface-base)] border border-[var(--border-default)] font-semibold">
            {screensAndOAs} Screens/OAs
          </span>
          <span className="text-[var(--text-muted)]">→</span>
          <span className="px-2 py-0.5 rounded-full bg-[var(--surface-base)] border border-[var(--border-default)] font-semibold">
            {techCount} Tech
          </span>
          <span className="text-[var(--text-muted)]">→</span>
          <span className="px-2 py-0.5 rounded-full bg-[var(--surface-base)] border border-[var(--border-default)] font-semibold">
            {finalCount} Final
          </span>
          <span className="text-[var(--text-muted)]">→</span>
          <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 font-semibold">
            {offersCount} Offers
          </span>
        </div>
        <span className="text-[11px] font-mono font-semibold text-emerald-700 dark:text-emerald-400 shrink-0 tabular-nums">
          ~{appToScreenPct}% App-to-Screen Rate
        </span>
      </div>

      {/* 7 Counter Stages (1 full-width entry card + 6 balanced 2x3 grid cards) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {NUMERIC_STAGES.map((stg) => {
          const Icon = stg.icon
          const count = funnelData[stg.key] ?? null
          const step = stg.step || 1
          const isTopEntry = stg.key === 'applications90d'
          return (
            <div
              key={stg.key}
              className={`p-4 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border-default)] hover:border-[var(--border-hover)] transition-all flex flex-col justify-between gap-3 shadow-xs ${
                isTopEntry ? 'md:col-span-2' : ''
              }`}
            >
              {/* Row 1: Full-Width Header (Icon + Title + Sublabel) */}
              <div className="w-full flex items-center gap-2.5">
                <div
                  className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                  style={{ backgroundColor: `${stg.color}18`, color: stg.color }}
                >
                  <Icon size={17} weight="bold" />
                </div>
                <div className="min-w-0 flex-1">
                  <h4 className="font-semibold text-sm text-[var(--text-primary)] leading-snug">
                    {stg.label}
                  </h4>
                  <p className="text-xs text-[var(--text-muted)] leading-tight">
                    {stg.sublabel}
                  </p>
                </div>
              </div>

              {/* Row 2 & Row 3: Dedicated Stepper Bar + Quick Select Presets */}
              <div className={`flex flex-col gap-3 ${isTopEntry ? 'md:flex-row md:items-end md:justify-between' : ''}`}>
                {/* Row 2: Dedicated Stepper Bar */}
                <div className="inline-flex items-center self-start rounded-xl bg-[var(--surface-base)] border border-[var(--border-default)] focus-within:ring-2 focus-within:ring-[var(--primary)] focus-within:border-[var(--primary)] shrink-0 overflow-hidden h-9">
                  <button
                    type="button"
                    onClick={() => handleNumericChange(stg.key, Math.max(0, Number(count || 0) - step))}
                    className="h-9 px-3 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-sunken)] transition-colors cursor-pointer flex items-center justify-center"
                    aria-label={`Decrease ${stg.label}`}
                  >
                    <Minus size={14} weight="bold" />
                  </button>
                  <input
                    type="number"
                    min="0"
                    max="99999"
                    value={count ?? ''}
                    placeholder="?"
                    onChange={(e) => handleNumericChange(stg.key, e.target.value)}
                    className="w-20 h-9 text-center font-bold font-mono tabular-nums text-sm bg-transparent text-[var(--text-primary)] focus:outline-none"
                    aria-label={`${stg.label} count`}
                  />
                  <button
                    type="button"
                    onClick={() => handleNumericChange(stg.key, Number(count || 0) + step)}
                    className="h-9 px-3 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-sunken)] transition-colors cursor-pointer flex items-center justify-center"
                    aria-label={`Increase ${stg.label}`}
                  >
                    <Plus size={14} weight="bold" />
                  </button>
                </div>

                {/* Row 3: Quick Select Presets */}
                <div className={`pt-2.5 border-t border-[var(--border-subtle)]/60 space-y-1.5 ${isTopEntry ? 'md:pt-0 md:border-t-0' : ''}`}>
                  <span className="block text-[11px] text-[var(--text-muted)] font-medium">
                    Quick select:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {stg.key === 'applications90d' && APPLICATION_BANDS.map((band) => (
                      <button
                        key={band.id}
                        type="button"
                        onClick={() => handleBandSelect(band)}
                        className={`min-h-[36px] rounded-full px-3 py-1 text-xs font-medium cursor-pointer ${funnelData.applications90dBand === band.id ? 'bg-[var(--primary)] text-white font-bold' : 'bg-[var(--surface-base)] border border-[var(--border-default)] text-[var(--text-secondary)]'}`}
                      >
                        {band.id === 'not_sure' ? 'I do not know' : band.label}
                      </button>
                    ))}
                    {stg.key !== 'applications90d' && (
                      <button
                        type="button"
                        onClick={() => handleNumericChange(stg.key, 'not_sure')}
                        className={`min-h-[36px] rounded-full px-3 py-1 text-xs font-medium cursor-pointer ${funnelData[`${stg.key}NotSure`] ? 'bg-[var(--primary)] text-white font-bold' : 'bg-[var(--surface-base)] border border-[var(--border-default)] text-[var(--text-secondary)]'}`}
                      >
                        I do not know
                      </button>
                    )}
                    {stg.presets.map((preset) => {
                      const isSelected = count === preset
                      return (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => handleNumericChange(stg.key, preset)}
                          className={`rounded-full px-2.5 py-1 text-xs tabular-nums transition-colors font-medium font-mono cursor-pointer ${
                            isSelected
                              ? 'bg-[var(--primary)] text-white font-bold shadow-2xs'
                              : 'bg-[var(--surface-base)] border border-[var(--border-default)] hover:border-[var(--primary)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {preset.toLocaleString()}
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {/* Joining: only when offers > 0 */}
      {Number(funnelData.offers || 0) > 0 && (
      <div className="p-3.5 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border-default)] space-y-2.5">
        <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
          <Clock size={15} className="text-amber-500" />
          You got an offer. What is happening now?
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {JOINING_STATUS_OPTIONS.map(({ label, value: status }) => {
            const isSelected = funnelData.joiningStatus === status
            return (
              <button
                key={status}
                type="button"
                onClick={() => handleStatusChange(status)}
                className={`p-2.5 rounded-lg border text-left text-xs font-medium transition-all cursor-pointer flex items-center justify-between gap-1.5 ${
                  isSelected
                    ? 'bg-[var(--primary)] text-white border-[var(--primary)] shadow-xs font-semibold'
                    : 'bg-[var(--surface-base)] border-[var(--border-default)] text-[var(--text-primary)] hover:border-[var(--primary)]/60'
                }`}
              >
                <span className="leading-tight">{label}</span>
                {isSelected && <CheckCircle size={14} weight="fill" className="shrink-0" />}
              </button>
            )
          })}
        </div>
      </div>
      )}

      <p className="text-[11px] text-[var(--text-muted)] text-center italic">
        A rough guess is fine. If you do not know a number, tap I do not know.
      </p>
    </div>
  )
}
