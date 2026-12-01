import { useState, useEffect } from 'react'
import useAppStore from '../../store/useAppStore'
import { parseRangeOrNumber } from '../../../backend/agents/assessment/assessmentAgent'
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
    label: 'Total Applications (90d)',
    sublabel: 'Estimated total jobs applied in 90 days',
    icon: PaperPlaneTilt,
    color: '#3b82f6',
    presets: [500, 1000, 2000, 4000, 6000],
    step: 100,
    defaultFallback: 1000,
  },
  {
    key: 'recruiterScreens',
    label: 'Recruiter / Vendor Screens',
    sublabel: 'Initial HR, talent acquisition, or vendor calls',
    icon: PhoneCall,
    color: 'var(--primary)',
    presets: [0, 5, 15, 25, 40, 60],
    step: 1,
    defaultFallback: 2,
  },
  {
    key: 'assessments',
    label: 'Online Coding / Take-Homes',
    sublabel: 'HackerRank, CodeSignal, or OA tests',
    icon: Code,
    color: '#06b6d4',
    presets: [0, 2, 5, 10, 20, 30],
    step: 1,
    defaultFallback: 1,
  },
  {
    key: 'aiInterviews',
    label: 'AI / Video Screens',
    sublabel: 'HireVue or one-way recorded AI screenings',
    icon: Robot,
    color: '#0D9488',
    presets: [0, 2, 5, 10, 15, 25],
    step: 1,
    defaultFallback: 0,
  },
  {
    key: 'technicalRounds',
    label: 'Live Technical Interviews',
    sublabel: 'System design, live coding, or architecture rounds',
    icon: Code,
    color: '#15803D',
    presets: [0, 3, 8, 13, 18, 25],
    step: 1,
    defaultFallback: 1,
  },
  {
    key: 'finalRounds',
    label: 'Final / Managerial Rounds',
    sublabel: 'Hiring manager, director, or onsite panel rounds',
    icon: UsersThree,
    color: '#ec4899',
    presets: [0, 1, 3, 5, 8, 12],
    step: 1,
    defaultFallback: 0,
  },
  {
    key: 'offers',
    label: 'Job Offers Received',
    sublabel: 'Formal written or verbal offers',
    icon: Trophy,
    color: 'var(--emerald)',
    presets: [0, 1, 2, 3, 5],
    step: 1,
    defaultFallback: 0,
  },
]

const JOINING_STATUS_OPTIONS = [
  'No Offer Yet',
  'Offer Received — Evaluating / Onboarding Smoothly',
  'Offer Delayed / Background / Joining Blocked',
]

export default function FunnelGridInput({ value, onChange, error }) {
  const { formData } = useAppStore()

  const currentObj = typeof value === 'object' && value !== null ? value : {}
  const defaultApps90 =
    currentObj.applications90d ??
    (formData.applications90d || (formData.apps30d ? parseRangeOrNumber(formData.apps30d, 0) * 3 : 1000))

  const [funnelData, setFunnelData] = useState({
    applications90d: defaultApps90,
    recruiterScreens: currentObj.recruiterScreens ?? currentObj.screens ?? 0,
    assessments: currentObj.assessments ?? 0,
    aiInterviews: currentObj.aiInterviews ?? 0,
    technicalRounds: currentObj.technicalRounds ?? 0,
    finalRounds: currentObj.finalRounds ?? currentObj.finals ?? 0,
    offers: currentObj.offers ?? 0,
    joiningStatus: currentObj.joiningStatus || 'No Offer Yet',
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

  const handleNumericChange = (key, rawVal) => {
    const num = Math.max(0, parseInt(rawVal, 10) || 0)
    const updated = {
      ...funnelData,
      [key]: num,
      // Keep backward-compatible keys aligned
      screens: key === 'recruiterScreens' ? num : (funnelData.recruiterScreens ?? 0),
      finals: key === 'finalRounds' ? num : (funnelData.finalRounds ?? 0),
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
          const count = funnelData[stg.key] ?? 0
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
                    onClick={() => handleNumericChange(stg.key, Math.max(0, Number(count) - step))}
                    className="h-9 px-3 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-sunken)] transition-colors cursor-pointer flex items-center justify-center"
                    aria-label={`Decrease ${stg.label}`}
                  >
                    <Minus size={14} weight="bold" />
                  </button>
                  <input
                    type="number"
                    min="0"
                    max="99999"
                    value={count}
                    onChange={(e) => handleNumericChange(stg.key, e.target.value)}
                    className="w-20 h-9 text-center font-bold font-mono tabular-nums text-sm bg-transparent text-[var(--text-primary)] focus:outline-none"
                    aria-label={`${stg.label} count`}
                  />
                  <button
                    type="button"
                    onClick={() => handleNumericChange(stg.key, Number(count) + step)}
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

      {/* 8. Offer & Joining Status */}
      <div className="p-3.5 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border-default)] space-y-2.5">
        <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
          <Clock size={15} className="text-amber-500" />
          8. Current Offer & Joining Status
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {JOINING_STATUS_OPTIONS.map((status) => {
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
                <span className="leading-tight">{status}</span>
                {isSelected && <CheckCircle size={14} weight="fill" className="shrink-0" />}
              </button>
            )
          })}
        </div>
      </div>

      <p className="text-[11px] text-[var(--text-muted)] text-center italic">
        📊 Tip: Even ballpark estimates allow our Career GPS engine to calculate your exact conversion rates.
      </p>
    </div>
  )
}
