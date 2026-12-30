import { Check, Trophy } from '@phosphor-icons/react'
import CrafturePoseMascot from '../common/CrafturePoseMascot'
import { dedupeActions } from '../../lib/actionDedupe'

const DEFAULT_DAY_TAGS = [
  'ATS Keywords',
  'Metric Proof',
  'Formatting',
  'LinkedIn SEO',
  'Outbound Sourcing',
  'Portal Sprint',
  'Funnel Calibration',
]
const DEFAULT_DAY_TAGS_NO_LINKEDIN = [
  'ATS Keywords',
  'Metric Proof',
  'Formatting',
  'Direct ATS Apply',
  'Email Outreach',
  'Portal Sprint',
  'Interview Prep',
]

export default function RoadmapTimeline({ roadmapData, currentPhaseId: _currentPhaseId, onNavigateSection: _onNavigateSection, reportData, isTeaserLocked = false }) {
  const targetRole =
    reportData?.resume_agent?.candidateSnapshot?.targetRole ||
    reportData?.resume_json?.target_role ||
    reportData?.user_answers?.targetRole ||
    'Target Role'

  const skipLinkedin = reportData?.skipLinkedin === true || reportData?.linkedinSectionOmitted === true
  const _liTaskRe = /\b(linkedin|boolean(?:\s+(?:search|string|seo|query|operator|filter|title))?|inmail|connection\s+request|seo[\s-]+profile|profile\s+seo|sales\s+navigator)\b/i
  const rawSevenDayPlan =
    (Array.isArray(reportData?.sevenDayQuickPlan) && reportData.sevenDayQuickPlan.length > 0)
      ? reportData.sevenDayQuickPlan
      : (Array.isArray(reportData?.seven_day_quick_plan) && reportData.seven_day_quick_plan.length > 0)
      ? reportData.seven_day_quick_plan
      : (Array.isArray(reportData?.action_plan?.sevenDayQuickPlan) && reportData.action_plan.sevenDayQuickPlan.length > 0)
      ? reportData.action_plan.sevenDayQuickPlan
      : []
  const sevenDayPlan = skipLinkedin
    ? rawSevenDayPlan.filter((d) => {
        if (!d || typeof d !== 'object') return !_liTaskRe.test(String(d || ''))
        const txt = `${d.day || ''} ${d.title || ''} ${d.tag || ''} ${d.skillOrChannel || ''} ${d.focus || ''} ${d.tasks || ''} ${d.action || ''} ${d.deliverable || ''} ${(Array.isArray(d.steps) ? d.steps.join(' ') : '')}`
        return !_liTaskRe.test(txt)
      })
    : rawSevenDayPlan

  const _baseMilestones =
    (Array.isArray(reportData?.milestonePathway) && reportData.milestonePathway.length > 0)
      ? reportData.milestonePathway
      : (Array.isArray(reportData?.milestone_pathway) && reportData.milestone_pathway.length > 0)
      ? reportData.milestone_pathway
      : (Array.isArray(reportData?.strategicRoadmap) && reportData.strategicRoadmap.length > 0)
      ? reportData.strategicRoadmap
      : (Array.isArray(reportData?.action_plan?.milestonePathway) && reportData.action_plan.milestonePathway.length > 0)
      ? reportData.action_plan.milestonePathway
      : (Array.isArray(roadmapData) && roadmapData.length > 0)
      ? roadmapData
      : []
  const _filteredMilestones = skipLinkedin
    ? _baseMilestones.filter((m) => !_liTaskRe.test(`${m?.title || ''} ${m?.goal || ''} ${m?.plan || ''}`))
    : _baseMilestones
  const _horizonNum = (m) => {
    const p = String(m?.period || '').match(/\d+/)
    if (p) return parseInt(p[0], 10)
    const h = String(m?.horizon || '').match(/(\d+)\s*$/)
    if (h) return parseInt(h[1], 10)
    return 999
  }
  const rawAiMilestones = [..._filteredMilestones].sort((a, b) => _horizonNum(a) - _horizonNum(b))

  // Full plan hamesha ek saath: Days 1-7 aur 30/60/90, koi
  // show-more button nahi (28 Dec directive).
  const cappedWeek = dedupeActions(sevenDayPlan.slice(0, 7), [], (d) => d?.title)
  const visibleDays = cappedWeek

  const aiMilestones = rawAiMilestones.slice(0, 3).map((p) => {
    let actionsList = Array.isArray(p.actions) ? p.actions.filter(Boolean) : []
    if (actionsList.length < 3 && typeof p.plan === 'string' && p.plan.length > 20) {
      const splitPlan = p.plan.split(/(?<=[.!?])\s+/).filter(Boolean)
      actionsList = [...actionsList, ...splitPlan]
    }
    return {
      ...p,
      actions: actionsList.slice(0, 3),
    }
  })

  return (
    <section
      id="sprint-roadmap"
      data-mascot-cue="Action plan & milestone pathway: follow the 7-day tactical sprint and 30/60/90-day targets."
      data-mascot-chip="Action Plan"
      data-mascot-emotion="thinking"
      className="space-y-6"
    >
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-[var(--border-default)] pb-4">
        <div className="flex items-center gap-3.5">
          <CrafturePoseMascot
            pose='clipboard'
            size={74}
            animation="float"
            showShadow={false}
            className="shrink-0 hidden sm:inline-flex"
            alt='Action Plan Mascot'
          />
          <div>
            <span className="text-xs font-mono font-medium text-[#15803D] dark:text-emerald-400 block">
              Your Step-by-Step Action Plan
            </span>
            <h2
              className="text-2xl sm:text-3xl font-semibold text-[var(--text-primary)] tracking-tight"
              style={{ fontFamily: 'var(--font-head)' }}
            >
              Your Weekly Plan &amp; 30-60-90 Day Goals
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] font-medium mt-0.5">
              Tailored for {targetRole} roles and where you are getting stuck
            </p>
          </div>
        </div>

      </div>

      {/* ── 1. 7-Day Rapid Triage Plan (Compact 2-Column Checklist Grid) ── */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#15803D] dark:bg-emerald-400" />
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              Your 7-day plan
            </span>
          </div>
          <span className="text-[11px] font-mono font-medium px-2.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/50 text-emerald-800 dark:text-emerald-300">
            Days 1 to {visibleDays.length > 0 ? visibleDays.length : 7}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {visibleDays.length === 0 && (
            <div className="md:col-span-2 p-5 rounded-xl bg-[var(--surface-card)] border border-[var(--border-default)] text-xs text-[var(--text-secondary)]">
              Your personalized 7-day action plan is pending and will appear once diagnosis and planning finish.
            </div>
          )}
          {visibleDays.map((item, idx) => {
            if (isTeaserLocked && (item?.locked || reportData?.__teaserRedacted)) {
              return (
                <div
                  key={`skel_${idx}`}
                  className={`p-3.5 sm:p-4 rounded-xl bg-[var(--surface-card)] border border-[var(--border-default)] shadow-xs space-y-2.5 ${
                    idx === 6 ? 'md:col-span-2' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="h-5 w-16 bg-slate-200/80 dark:bg-[#102118] animate-none rounded" />
                    <div className="h-5 w-24 bg-slate-200/80 dark:bg-[#102118] animate-none rounded" />
                  </div>
                  <div className="h-4 w-3/4 bg-slate-200/80 dark:bg-[#102118] animate-none rounded" />
                  <div className="h-3.5 w-full bg-slate-200/80 dark:bg-[#102118] animate-none rounded" />
                </div>
              )
            }
            const dayNum = String(item.day ?? idx + 1).replace(/\D+/g, '') || String(idx + 1)
            const fallbackTags = skipLinkedin ? DEFAULT_DAY_TAGS_NO_LINKEDIN : DEFAULT_DAY_TAGS
            const rawTag = item.tag || item.skillOrChannel || fallbackTags[idx] || 'Sprint Execution'
            const dayTag = (skipLinkedin && /linkedin/i.test(String(rawTag))) ? (fallbackTags[idx] || 'Direct ATS Apply') : rawTag
            const isFullWidthDay = idx === 6

            return (
              <div
                key={dayNum}
                className={`p-3.5 sm:p-4 rounded-xl bg-[var(--surface-card)] border border-[var(--border-default)] shadow-xs flex flex-col justify-between space-y-2.5 hover:border-slate-300 dark:hover:border-slate-700 transition-colors ${
                  isFullWidthDay ? 'md:col-span-2' : ''
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/50 text-emerald-800 dark:text-emerald-300 shrink-0">
                      DAY 0{dayNum}
                    </span>
                    <span className="text-xs font-mono text-[var(--text-muted)] bg-[var(--surface-sunken)] px-2 py-0.5 rounded border border-[var(--border-default)] truncate max-w-[180px]">
                      {dayTag}
                    </span>
                  </div>

                  <h4 className="text-xs font-semibold text-[var(--text-primary)] leading-snug">
                    {item.title}
                  </h4>

                  {(() => {
                    const rawSteps = item.steps || item.actions || item.bullets || (
                      typeof item.action === 'string' && item.action.includes('. ')
                        ? item.action.split(/(?<=\.)\s+/).filter(Boolean)
                        : null
                    )
                    const stepsList = Array.isArray(rawSteps) && rawSteps.length > 0 ? rawSteps : [item.action]

                    return (
                      <div className="space-y-2 pt-0.5">
                        {stepsList.length > 1 ? (
                          <ul className="space-y-1.5 list-none pl-0">
                            {stepsList.map((step, sIdx) => (
                              <li key={sIdx} className="text-xs text-[var(--text-secondary)] flex items-start gap-2 leading-relaxed font-normal">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0 mt-1.5" />
                                <span>{String(step || '').replace(/\b0\s*Step(?:\s+Tool\s*[\u2014\u2013-]?\s*)?/gi, '').replace(/\s{2,}/g, ' ').trim()}</span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-xs text-[var(--text-secondary)] leading-relaxed font-normal">
                            {item.action}
                          </p>
                        )}

                        {item.exampleScript && (
                          <div className="p-2.5 rounded-lg bg-[var(--surface-sunken)] border border-[var(--border-subtle)] space-y-1 text-xs">
                            <span className="text-[10px] font-mono font-semibold text-emerald-700 dark:text-emerald-400 block">
                              Tactical Example Script:
                            </span>
                            <p className="text-[11px] font-mono text-[var(--text-primary)] leading-relaxed">
                              "{item.exampleScript}"
                            </p>
                          </div>
                        )}
                      </div>
                    )
                  })()}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-default)] text-xs font-mono">
                  {item.deliverable && (
                    <div className="flex items-start gap-1.5">
                      <span className="text-[var(--text-muted)] font-sans shrink-0">What you finish:</span>
                      <span className="text-[var(--text-secondary)] font-medium">{item.deliverable}</span>
                    </div>
                  )}
                  {item.metricTarget && (
                    <div className="flex items-center gap-1.5 ml-auto">
                      <span className="text-[var(--text-muted)] font-sans">Target:</span>
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold tabular-nums">{item.metricTarget}</span>
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* ── 2. 30 / 60 / 90 Day Milestone Pathway (Compact 3-Column Grid) ── */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-600 dark:bg-emerald-400" />
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              Your goals for 30, 60, and 90 days
            </span>
          </div>
          <span className="text-[11px] font-mono font-medium px-2.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/50 text-emerald-700 dark:text-emerald-300">
            30, 60 and 90-day goals
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {aiMilestones.length === 0 && (
            <div className="lg:col-span-3 p-5 rounded-xl bg-[var(--surface-card)] border border-[var(--border-default)] text-xs text-[var(--text-secondary)]">
              Your 30, 60, and 90-day milestones are pending and will appear once your action plan is ready.
            </div>
          )}
          {aiMilestones.map((p, idx) => (
            <div
              key={p.period || idx}
              className={`p-4 sm:p-5 rounded-xl border flex flex-col justify-between space-y-4 transition-colors ${
                p.isGoal
                  ? 'bg-amber-500/5 border-amber-500/30 shadow-xs'
                  : p.active
                  ? 'bg-emerald-500/5 border-emerald-500/30 shadow-xs'
                  : 'bg-[var(--surface-card)] border-[var(--border-default)] shadow-xs'
              }`}
            >
              <div className="space-y-3">
                {/* Milestone Period Badge + Phase Index */}
                <div className="flex items-center justify-between">
                  <span
                    className={`text-xs font-mono px-2.5 py-1 rounded-md font-medium ${
                      p.isGoal
                        ? 'bg-amber-400 text-black'
                        : p.active
                        ? 'bg-emerald-600 text-white'
                        : 'bg-[var(--surface-sunken)] text-[var(--text-secondary)] border border-[var(--border-default)]'
                    }`}
                  >
                    {p.period}
                  </span>

                  {p.isGoal ? (
                    <Trophy size={16} weight="fill" className="text-amber-500" />
                  ) : (
                    <span className="text-xs font-mono font-semibold text-[var(--text-muted)] tabular-nums">
                      0{idx + 1}
                    </span>
                  )}
                </div>

                {/* Stage Title & Goal */}
                <div className="space-y-1">
                  <h4 className="text-sm font-semibold text-[var(--text-primary)] tracking-tight">
                    {p.stage}
                  </h4>
                  <p className="text-[11px] text-[var(--text-secondary)] font-medium leading-relaxed">
                    {p.goal}
                  </p>
                </div>

                {/* Actions: 3 Problem-Calibrated Tactical Bullets */}
                <div className="space-y-1.5 pt-1">
                  <span className="text-[10px] font-mono font-semibold text-emerald-700 dark:text-emerald-400 block uppercase tracking-wider">
                    Core Action Steps:
                  </span>
                  <ul className="space-y-2 list-none pl-0 text-[11px] font-medium text-[var(--text-primary)]">
                    {(p.actions || []).map((act, aIdx) => (
                      <li key={aIdx} className="flex items-start gap-2 leading-relaxed">
                        <Check
                          size={13}
                          weight="bold"
                          className={`shrink-0 mt-0.5 ${
                            p.active || p.isGoal ? 'text-emerald-600 dark:text-emerald-400' : 'text-[var(--text-muted)]'
                          }`}
                        />
                        <span className="text-xs text-[var(--text-secondary)] font-normal">{act}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Deliverable & Success Signal Footers */}
              <div className="space-y-2 pt-2 border-t border-[var(--border-default)] text-xs font-mono">
                {p.deliverable && (
                  <div className="space-y-0.5">
                    <span className="text-[var(--text-muted)] font-sans block text-xs">What you finish:</span>
                    <p className="text-[var(--text-secondary)] font-medium leading-tight">{p.deliverable}</p>
                  </div>
                )}
                {p.successSignal && (
                  <div className="space-y-0.5 pt-1">
                    <span className="text-emerald-600 dark:text-emerald-400 font-sans block text-xs font-medium">How you know it worked:</span>
                    <p className="text-[var(--text-secondary)] font-medium leading-tight">{p.successSignal}</p>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
