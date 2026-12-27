import { useState } from 'react'
import { motion } from 'framer-motion'
import { dedupeActions } from '../../lib/actionDedupe'
import { FileText, LinkedinLogo, MagnifyingGlass, Code, UserCheck, Lightning, Target, Briefcase, ChatCircleText } from '@phosphor-icons/react'

export default function MissionBoard({ data, excludeTitles = [] }) {
  const [showAll, setShowAll] = useState(false)
  const safeData = data || {}
  const xpLevel = safeData.xp_level || "Level 4: Career Explorer"
  const xpCurrent = Math.max(0, Number(safeData.xp_current || safeData.xpCurrent || 410))
  const xpGoal = 1000
  const xpPct = Math.min(Math.max((xpCurrent / xpGoal) * 100, 0), 100).toFixed(0)
  
  // No invented missions: only real backend missions, minus Top-3 duplicates.
  // Dedupe vs Top-3 AND within missions, incl. reworded duplicates.
  const allMissions = dedupeActions(
    Array.isArray(safeData.missions) ? safeData.missions : [],
    excludeTitles,
    (m) => (typeof m === 'string' ? m : m?.title),
  )
  // Initially collapsed: Top-3 + Day 1-3 are the visible plan (6 cards);
  // Extra opens on demand instead of adding 3 more duplicate-feel cards.
  const missions = showAll ? allMissions : []
  const hiddenMissionCount = allMissions.length - missions.length
  if (allMissions.length === 0) return null

  // Map keywords to Phosphor icons and colors
  const getIconConfig = (title) => {
    const t = String(title || '').toLowerCase()
    if (t.includes('resume') || t.includes('cv')) return { icon: FileText, color: 'text-blue-400', border: 'border-blue-500/30' }
    if (t.includes('linkedin') || t.includes('profile')) return { icon: LinkedinLogo, color: 'text-sky-400', border: 'border-sky-500/30' }
    if (t.includes('ats') || t.includes('search')) return { icon: MagnifyingGlass, color: 'text-amber-400', border: 'border-amber-500/30' }
    if (t.includes('interview') || t.includes('mock')) return { icon: UserCheck, color: 'text-emerald-400', border: 'border-emerald-500/30' }
    if (t.includes('project') || t.includes('code')) return { icon: Code, color: 'text-teal-400', border: 'border-teal-500/30' }
    if (t.includes('network') || t.includes('outreach')) return { icon: ChatCircleText, color: 'text-pink-400', border: 'border-pink-500/30' }
    if (t.includes('apply') || t.includes('job')) return { icon: Briefcase, color: 'text-orange-400', border: 'border-orange-500/30' }
    
    return { icon: Target, color: 'text-emerald-400', border: 'border-emerald-500/30' } // default
  }

  return (
    <div
      id="top-priorities"
      data-mascot-cue="High-ROI mission board: complete top priorities first to generate immediate recruiter callbacks."
      data-mascot-chip="Top Priorities"
      data-mascot-emotion="coach"
      className="quiz-card p-6 md:p-8 border border-[var(--border-default)] space-y-6"
    >
      {/* Executive Section Header */}
      <div className="flex items-center justify-between">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-[var(--surface-sunken)] text-xs font-mono text-[var(--text-muted)] border border-[var(--border-default)] shadow-2xs">
            <span>Later, not now</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-semibold text-[var(--text-primary)] tracking-tight" style={{ fontFamily: 'var(--font-head)' }}>
            Extra things to do later
          </h2>
          <p className="text-sm sm:text-base text-[var(--text-muted)] font-medium">
            Do these only after your top 3 things are done.
          </p>
        </div>
      </div>

      {/* Mission Action Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-2">
        {missions.map((m, idx) => {
          const { icon: Icon, color, border } = getIconConfig(m.title)
          return (
            <motion.div
              key={idx}
              whileHover={{ y: -2 }}
              transition={{ duration: 0.15 }}
              className={`quiz-card p-4 rounded-xl border ${border} bg-[var(--surface-sunken)] flex flex-col items-center text-center space-y-3 shadow-xs`}
            >
              <div className={`w-10 h-10 rounded-lg bg-[var(--surface-card)] border border-[var(--border-default)] flex items-center justify-center ${color}`}>
                <Icon size={22} weight="fill" />
              </div>

              <h4 className="text-sm font-semibold text-[var(--text-primary)] leading-snug tracking-tight" style={{ fontFamily: 'var(--font-head)' }}>
                {m.title}
              </h4>

              <div className="space-y-1 w-full pt-1.5 border-t border-[var(--border-default)] mt-auto">
                                <span className="text-xs text-[var(--text-muted)] block font-mono">{m.impact}</span>
              </div>
            </motion.div>
          )
        })}
      </div>

      {hiddenMissionCount > 0 && (
        <button type="button" onClick={() => setShowAll(true)} className="min-h-[44px] w-full rounded-xl border border-[var(--border-default)] text-sm font-semibold text-[var(--text-primary)] cursor-pointer">
          Show {hiddenMissionCount} extra things for later
        </button>
      )}
      {showAll && allMissions.length > 0 && (
        <button type="button" onClick={() => setShowAll(false)} className="min-h-[44px] w-full rounded-xl border border-[var(--border-default)] text-sm font-semibold text-[var(--text-primary)] cursor-pointer">
          Show less
        </button>
      )}
    </div>
  )
}
