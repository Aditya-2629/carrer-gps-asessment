import { useState, useEffect } from 'react'
import useAppStore from '../../store/useAppStore'
import { IdentificationCard, Compass, Check } from '@phosphor-icons/react'

const VISA_OPTIONS = [
  { label: 'US citizen or Green Card', value: 'US Citizen / Green Card / GC-EAD' },
  { label: 'Student work permit (F-1 OPT, STEM OPT, or CPT)', value: 'F1 OPT / STEM OPT / CPT' },
  { label: 'H-1B work visa', value: 'H-1B (Transfer / Cap)' },
  { label: 'Work permit through my spouse (H4 EAD or L2 EAD)', value: 'H4 EAD / L2 EAD' },
  { label: 'Something else, or I live outside the US', value: 'Other / Outside US' },
  { label: 'I do not want to say', value: 'Prefer not to say' },
]
const SPONSOR_OPTIONS = ['Yes, now', 'Yes, later', 'No', 'I am not sure']
const JOB_TYPE_OPTIONS = ['Full-time job', 'Contract job', 'Full-time or contract, both are fine']

const LOCATION_OPTIONS = [
  { label: 'Anywhere in the US. I can move.', value: 'Nationwide (Open to Relocate Anywhere in US) ✈️' },
  { label: 'Only near my city or state', value: 'Specific Metro / State Only 📍' },
  { label: 'Work from home only', value: 'Remote Only 🌐' },
  { label: 'Work from home or office, both are fine', value: 'Remote or hybrid' },
]

export default function VisaLocationInput({ value, onChange, error }) {
  const { formData, setFormData } = useAppStore()

  const currentObj = typeof value === 'object' && value !== null ? value : {}
  // No fake defaults: nothing pre-selected. Not answered = null.
  const [selectedVisa, setSelectedVisa] = useState(currentObj.visa || formData.visa || null)
  const [selectedLoc, setSelectedLoc] = useState(currentObj.location || formData.location || null)
  const [sponsor, setSponsor] = useState(currentObj.sponsor || formData.sponsor || null)
  const [jobType, setJobType] = useState(currentObj.jobType || formData.jobType || null)

  useEffect(() => {
    if (typeof value === 'object' && value !== null) {
      if (value.visa) setSelectedVisa(value.visa)
      if (value.location) setSelectedLoc(value.location)
    }
  }, [value])

  const emit = (patch) => onChange({ visa: selectedVisa, location: selectedLoc, sponsor, jobType, ...patch })
  const handleVisaSelect = (opt) => { setSelectedVisa(opt); setFormData('visa', opt); emit({ visa: opt }) }
  const handleLocSelect = (opt) => { setSelectedLoc(opt); setFormData('location', opt); emit({ location: opt }) }
  const handleSponsorSelect = (opt) => { setSponsor(opt); setFormData('sponsor', opt); emit({ sponsor: opt }) }
  const handleJobTypeSelect = (opt) => { setJobType(opt); setFormData('jobType', opt); emit({ jobType: opt }) }

  return (
    <div className="space-y-6">
      {/* 1. Work Authorization */}
      <div className="space-y-2.5">
        <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
          <IdentificationCard size={15} className="text-[var(--primary)]" />
          1. What papers do you have now?
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {VISA_OPTIONS.map(({ label, value: opt }) => {
            const isSelected = selectedVisa === opt
            return (
              <button
                key={opt}
                type="button"
                onClick={() => handleVisaSelect(opt)}
                className={`p-3 rounded-xl border text-left text-xs font-medium transition-all cursor-pointer flex items-center justify-between gap-2 ${
                  isSelected
                    ? 'bg-[var(--primary)] text-white border-[var(--primary)] shadow-sm font-semibold'
                    : 'bg-[var(--surface-sunken)] border-[var(--border-default)] text-[var(--text-primary)] hover:border-[var(--primary)]/60 hover:bg-[var(--surface-base)]'
                }`}
              >
                <span>{label}</span>
                {isSelected && <Check size={14} weight="bold" className="shrink-0" />}
              </button>
            )
          })}
        </div>
      </div>

      <div className="space-y-2.5">
        <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">2. Will a company need to sponsor your visa?</label>
        <div className="grid grid-cols-2 gap-2">
          {SPONSOR_OPTIONS.map((opt) => (
            <button key={opt} type="button" onClick={() => handleSponsorSelect(opt)} className={`min-h-[44px] p-3 rounded-xl border text-left text-xs font-medium cursor-pointer ${sponsor === opt ? 'bg-[var(--primary)] text-white border-[var(--primary)] font-semibold' : 'bg-[var(--surface-sunken)] border-[var(--border-default)] text-[var(--text-primary)]'}`}>{opt}</button>
          ))}
        </div>
      </div>
      <div className="space-y-2.5">
        <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">3. What type of job do you want?</label>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {JOB_TYPE_OPTIONS.map((opt) => (
            <button key={opt} type="button" onClick={() => handleJobTypeSelect(opt)} className={`min-h-[44px] p-3 rounded-xl border text-left text-xs font-medium cursor-pointer ${jobType === opt ? 'bg-[var(--primary)] text-white border-[var(--primary)] font-semibold' : 'bg-[var(--surface-sunken)] border-[var(--border-default)] text-[var(--text-primary)]'}`}>{opt}</button>
          ))}
        </div>
      </div>

      {/* Where can you work */}
      <div className="space-y-2.5">
        <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
          <Compass size={15} className="text-[var(--primary)]" />
          4. Where can you work? (you can skip this)
        </label>
        <div className="space-y-2">
          {LOCATION_OPTIONS.map(({ label, value: opt }) => {
            const isSelected = selectedLoc === opt
            return (
              <button
                key={opt}
                type="button"
                onClick={() => handleLocSelect(opt)}
                className={`w-full p-3 rounded-xl border text-left text-xs font-medium transition-all cursor-pointer flex items-center justify-between gap-2 ${
                  isSelected
                    ? 'bg-[var(--primary)] text-white border-[var(--primary)] shadow-sm font-semibold'
                    : 'bg-[var(--surface-sunken)] border-[var(--border-default)] text-[var(--text-primary)] hover:border-[var(--primary)]/60 hover:bg-[var(--surface-base)]'
                }`}
              >
                <span>{label}</span>
                {isSelected && <Check size={14} weight="bold" className="shrink-0" />}
              </button>
            )
          })}
        </div>
      </div>

      <p className="text-[11px] text-[var(--text-muted)] italic">
        We use your answers only to give you the right advice. We do not share your answers with companies.
      </p>
    </div>
  )
}
