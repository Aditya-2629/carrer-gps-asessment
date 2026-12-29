import { motion } from 'framer-motion'
import TeaserLockBlock from '../TeaserLockBlock'
import { SpotlightCard, BorderBeam, ShinyText } from '../motion'
import {
  Warning,
  Lightbulb,
  CheckCircle,
  ArrowRight,
  ShieldWarning,
  EyeSlash,
  Clock,
  Wrench,
  TrendUp,
  MapPin,
  Flag,
} from '@phosphor-icons/react'
import { resolveTopPriorities, resolveReportPhase } from '../../lib/reportMetrics'
import { dedupeActions } from '../../lib/actionDedupe'

function safeText(val, fallback = '') {
  if (!val) return fallback
  if (typeof val === 'string') return val
  if (typeof val === 'number') return String(val)
  if (Array.isArray(val)) {
    const joined = val.map((v) => safeText(v)).filter(Boolean).join(' ')
    return joined || fallback
  }
  if (typeof val === 'object') {
    return (
      val.title ||
      val.text ||
      val.description ||
      val.diagnosis ||
      val.action ||
      val.step ||
      val.message ||
      fallback
    )
  }
  return fallback
}

const FOUR_HIRING_PHASES = [
  { id: 1, name: 'Resume & Screening Calls', shortName: '1. Resume/Screens' },
  { id: 2, name: 'Screening to Tech Rounds', shortName: '2. Tech Defense' },
  { id: 3, name: 'Tech to Final Loops', shortName: '3. Final Loops' },
  { id: 4, name: 'Final Loops to Offers', shortName: '4. Offer Close' },
]

const PHASE_PLAIN_GOALS = {
  1: 'Get more recruiter calls and assessments from your applications.',
  2: 'Turn your recruiter calls and assessments into live technical interviews.',
  3: 'Turn your technical interviews into final rounds.',
  4: 'Find why final interviews are not turning into job offers and close the deal.',
}

// Candidate's own comment + our answer. Rendered by ReportDashboard as the
// FIRST block of the overview (above the hero) — Deepanjan fix: his comment
// must be visibly answered at the top, not buried under the score hero.
export function CommentResponseBlock({ reportData }) {
  const candidateComment = safeText(
    reportData?.candidateComment ||
    reportData?.dynamic_diagnosis?.candidateComment ||
    reportData?.user_answers?.frustration?.note ||
    reportData?.answers?.frustration?.note || ''
  )
  const commentResponse = safeText(
    reportData?.primary_bottleneck?.commentResponse ||
    reportData?.commentResponse ||
    reportData?.dynamic_diagnosis?.commentResponse || ''
  )
  if (!candidateComment && !commentResponse) return null
  return (
    <div data-block="comment-response" className="p-4 sm:p-5 rounded-2xl bg-[var(--surface-card)] border-2 border-[var(--primary)] shadow-xs space-y-3">
      <h3 className="text-base sm:text-lg font-semibold text-[var(--text-primary)]">You told us this problem</h3>
      {candidateComment && (
        <blockquote className="text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed border-l-4 border-[var(--primary)] pl-3">
          {candidateComment}
        </blockquote>
      )}
      <h3 className="text-base sm:text-lg font-semibold text-[var(--text-primary)]">Our answer to your problem</h3>
      <p className="text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed">
        {commentResponse || 'We read your words. Our answer is not ready yet. Please ask us on your free call.'}
      </p>
    </div>
  )
}

export default function PrimaryBottleneck({ reportData, onNavigateSection, isTeaserLocked = false, bookingUrl = '', onOpenUnlockModal }) {
  const resolvedPhase = resolveReportPhase(reportData)
  const phaseId = resolvedPhase.id
  const phase = {
    id: phaseId,
    name: resolvedPhase.short,
    shortName: resolvedPhase.short,
    label: resolvedPhase.label,
    stuckDescription: reportData?.phase?.stuckDescription || '',
    metricGoal: PHASE_PLAIN_GOALS[phaseId],
    confidence: reportData?.phase?.confidence,
    isProvisional: resolvedPhase.source !== 'diagnosis',
  }
  const isPhase2Healthy = phaseId >= 2
  let primaryBottleneck = reportData?.primary_bottleneck ?? {
    title: resolvedPhase.label,
    whyItMatters: 'This is the step where your own numbers stop moving. The detailed cause will appear here once the diagnosis is complete.',
    evidence: '',
  }

  const answers = reportData?.user_answers || reportData?.answers || {}
  const hasValidLinkedin = Boolean(
    (answers.linkedin && typeof answers.linkedin === 'string' && answers.linkedin.trim().length > 3) ||
    (answers.linkedinUrl && typeof answers.linkedinUrl === 'string' && answers.linkedinUrl.trim().length > 3) ||
    (answers['linkedin-url'] && typeof answers['linkedin-url'] === 'string' && answers['linkedin-url'].trim().length > 3) ||
    (typeof answers.contact?.linkedin === 'string' && answers.contact.linkedin.trim().length > 3) ||
    (reportData?.linkedin_json && Object.keys(reportData.linkedin_json).length > 0) ||
    (reportData?.linkedin_agent?.dataAvailable === true) ||
    (reportData?.linkedin_agent?.inferredFromResume === true)
  )
  const isPhase3Or4 = phaseId >= 3

  const bottleneckTitle = safeText(primaryBottleneck.title || primaryBottleneck)
  if ((hasValidLinkedin || isPhase3Or4) && /blank linkedin|blank profile|completely blank linkedin/i.test(bottleneckTitle)) {
    primaryBottleneck = {
      title: resolvedPhase.label,
      whyItMatters: 'Your profile is not blank, so we are not calling it blank. The cause at this step is what the rest of this report works on.',
      evidence: reportData?.resume_agent?.issues?.[0]?.diagnosis || '',
    }
  }

  const whyItMattersText = safeText(primaryBottleneck.whyItMatters || primaryBottleneck.diagnosis)
  const phaseStuckText = safeText(phase.stuckDescription)

  // Guarantee non-repetition between Where You Are Stuck and Why You Are Stuck
  const effectivePhaseDescription =
    phaseStuckText && phaseStuckText !== whyItMattersText
      ? phaseStuckText
      : `You are stuck at ${phase.name}: ${phase.label.toLowerCase()}.`

  const effectiveWhyItMatters =
    whyItMattersText && whyItMattersText !== phaseStuckText
      ? whyItMattersText
      : (primaryBottleneck.diagnosis || primaryBottleneck.summary || 'The detailed cause will appear here once the diagnosis is complete.')

  const secondaryProblem = reportData?.secondary_problem ?? null

  // Top 3 Prioritized Actions (shared with PDF via resolveTopPriorities)
  const sharedPriorities = resolveTopPriorities(reportData)
  const topActions = sharedPriorities.slice(0, 3)
  const laterActions = Array.isArray(reportData?.laterActions) ? reportData.laterActions.slice(0, 6) : []

  return (
    <section id="bottleneck" className="space-y-6">
      {/* Section Title */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <span className="text-xs font-mono text-amber-600 dark:text-amber-400 block">
            Your last 90 days
          </span>
          <h2
            className="text-2xl sm:text-3xl font-semibold text-[var(--text-primary)] tracking-tight"
            style={{ fontFamily: 'var(--font-head)' }}
          >
            Where are you stuck?
          </h2>
        </div>
        <p className="text-xs sm:text-sm text-[var(--text-muted)] font-medium">
          We used your numbers from the last 90 days.
        </p>
      </div>

      {/* 4-Phase Pipeline Stepper with Micro-Motion */}
      <div className="p-4 sm:p-5 rounded-2xl bg-[var(--surface-card)] border border-[var(--border-default)] shadow-xs">
        <div className="flex items-center justify-between mb-3 text-xs">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
            <span className="font-semibold text-[var(--text-primary)]">Your Hiring Journey</span>
          </div>
          <span className="text-[11px] font-mono text-[var(--text-muted)]">
            Getting stuck at Phase {Number(phase.id || 1)}
          </span>
        </div>

        <div className="relative flex items-center justify-between py-2 overflow-x-auto no-scrollbar">
          {/* Background Connector Track */}
          <div className="absolute top-5 left-6 right-6 h-1 bg-[var(--border-default)] -translate-y-1/2 -z-0 rounded-full overflow-hidden">
            <motion.div
              className="h-full bg-gradient-to-r from-[#15803D] via-[#22C55E] to-rose-500 rounded-full"
              initial={{ width: '0%' }}
              animate={{ width: `${Math.min(100, Math.max(10, ((Number(phase.id || 1) - 1) / 3) * 100))}%` }}
              transition={{ duration: 0.8, ease: 'easeOut' }}
            />
          </div>

          {FOUR_HIRING_PHASES.map((p) => {
            const currentPhaseNum = Number(phase.id || 1)
            const isCompleted = p.id < currentPhaseNum
            const isCurrent = p.id === currentPhaseNum

            return (
              <div key={p.id} className="relative z-10 flex flex-col items-center px-1 sm:px-2 shrink-0">
                <div className="relative flex items-center justify-center">
                  {/* Active Bottleneck Pulsing Halo Ring */}
                  {isCurrent && (
                    <motion.span
                      className="absolute -inset-1.5 rounded-full border-2 border-rose-500/50"
                      animate={{ scale: [1, 1.28, 1], opacity: [0.75, 0, 0.75] }}
                      transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
                    />
                  )}

                  {/* Node Circle */}
                  <div
                    className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center border-2 text-xs font-mono font-bold transition-all ${
                      isCompleted
                        ? 'bg-[#15803D] border-[#15803D] text-white shadow-xs'
                        : isCurrent
                        ? 'bg-rose-500 border-rose-500 text-white shadow-md'
                        : 'bg-[var(--surface-sunken)] border-[var(--border-default)] text-[var(--text-muted)]'
                    }`}
                  >
                    {isCompleted ? (
                      <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                        <motion.path
                          d="M3 8.5L6.5 12L13 4"
                          stroke="#FFFFFF"
                          strokeWidth="2.4"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          initial={{ pathLength: 0 }}
                          animate={{ pathLength: 1 }}
                          transition={{ duration: 0.45, ease: 'easeOut', delay: p.id * 0.08 }}
                        />
                      </svg>
                    ) : (
                      <span>{p.id}</span>
                    )}
                  </div>
                </div>

                <span
                  className={`mt-2 text-[10px] sm:text-[11px] font-semibold text-center whitespace-nowrap ${
                    isCurrent
                      ? 'text-rose-600 dark:text-rose-400 font-bold'
                      : isCompleted
                      ? 'text-[#15803D] dark:text-emerald-400 font-medium'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  {p.shortName}
                </span>

                <span className="text-[9px] font-mono text-[var(--text-muted)]">
                  {isCurrent ? '⚠️ Stuck Here' : isCompleted ? '✓ Cleared' : 'Pending'}
                </span>
              </div>
            )
          })}
        </div>
      </div>

      {/* 2-Part Framework: WHERE YOU ARE STUCK vs WHY YOU ARE STUCK */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* WHERE YOU ARE STUCK (Current Phase) */}
        <SpotlightCard className="lg:col-span-5 p-5 sm:p-6 rounded-xl bg-[var(--surface-card)] border border-[var(--border-default)] flex flex-col justify-between shadow-xs relative overflow-hidden">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[var(--surface-sunken)] text-xs font-mono text-[var(--text-primary)] border border-[var(--border-default)]">
                <MapPin size={14} weight="bold" />
                Where You Are Stuck
              </span>
              <span className={`px-2 py-0.5 rounded text-[10px] font-mono border ${phase.isProvisional ? 'bg-amber-500/10 text-amber-500 border-amber-500/20' : 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'}`}>
                {phase.isProvisional ? 'Provisional' : `Confidence: ${phase.confidence || 'High'}`}
              </span>
            </div>

            <div>
              <span className="text-xs font-mono text-[var(--text-muted)] block mb-1">
                Detected Hiring Phase
              </span>
              <h3
                className="text-xl sm:text-2xl font-semibold text-[var(--text-primary)] tracking-tight leading-tight"
                style={{ fontFamily: 'var(--font-head)' }}
              >
                Phase {phase.id}: {phase.name}
              </h3>
            </div>

            <div className="p-3.5 rounded-lg bg-[var(--surface-sunken)] border border-[var(--border-default)]">
              <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                {effectivePhaseDescription}
              </p>
            </div>

            <div className="space-y-1">
              <span className="text-[10px] text-[var(--text-muted)] font-mono block">
                Your Phase Goal:
              </span>
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                {PHASE_PLAIN_GOALS[Number(phase.id || phaseId)] || phase.metricGoal || PHASE_PLAIN_GOALS[1]}
              </p>
            </div>
          </div>

          <div className="pt-4 border-t border-[var(--border-subtle)] mt-4">
            <span className="text-[11px] text-[var(--text-muted)] font-mono">
              Phase priority evaluated using deterministic 90-day funnel data.
            </span>
          </div>
        </SpotlightCard>

        {/* WHY YOU ARE STUCK (Primary & Secondary Root Cause) */}
        <SpotlightCard
          className="lg:col-span-7 p-5 sm:p-6 rounded-xl bg-[var(--surface-card)] border border-[var(--border-default)] flex flex-col justify-between shadow-xs relative overflow-hidden"
          data-mascot-cue={`Critical root bottleneck detected: "${safeText(primaryBottleneck.title)}". Focus your immediate efforts here.`}
          data-mascot-chip="Bottleneck Focus"
          data-mascot-emotion="alert"
        >
          <BorderBeam size={160} duration={8} colorFrom="#22C55E" colorTo="#15803D" />
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[var(--surface-sunken)] text-xs font-mono text-[var(--text-primary)] border border-[var(--border-default)]">
                <ShieldWarning size={14} weight="bold" />
                Why You Are Getting Stuck
              </span>
              <span className="text-xs font-mono text-red-600 font-semibold">
                Main Problem
              </span>
            </div>

            {/* Primary Root Cause */}
            <div className="space-y-2">
              <span className="text-[10px] text-red-600 font-mono block">
                1. Main Problem
              </span>
              <h3
                className="text-lg sm:text-xl font-semibold text-[var(--text-primary)] tracking-tight leading-snug"
                style={{ fontFamily: 'var(--font-head)' }}
              >
                &ldquo;{primaryBottleneck.title}&rdquo;
              </h3>
              <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                {effectiveWhyItMatters}
              </p>
            </div>

            {secondaryProblem ? (
            <div className="pt-3 border-t border-[var(--border-subtle)] space-y-1.5">
              <span className="text-[10px] text-amber-600 font-mono block">
                2. Other Problem
              </span>
              <h4 className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]">
                {secondaryProblem.title}
              </h4>
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                {secondaryProblem.description}
              </p>
            </div>
            ) : null}
          </div>

          {/* Next Best Action Banner */}
          <div className="mt-4 p-3.5 rounded-lg bg-[var(--surface-sunken)] border border-[var(--border-default)] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="text-[10px] text-emerald-700 dark:text-emerald-400 font-mono block">
                What To Do Next
              </span>
              <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                {reportData?.next_best_action || topActions[0]?.title || 'Start with your top action below'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (onNavigateSection) onNavigateSection('resume-ai')
                else document.getElementById('resume-ai')?.scrollIntoView({ behavior: 'smooth' })
              }}
              className="shrink-0 text-xs font-bold text-[var(--primary)] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Start here</span>
              <ArrowRight size={13} weight="bold" />
            </button>
          </div>
        </SpotlightCard>
      </div>

      {/* 10-Signal Straight-Talk Recruiter Verdict */}
      {Array.isArray(reportData?.straightTalkReasons) && reportData.straightTalkReasons.length > 0 && (
        <div className="p-5 sm:p-6 rounded-2xl bg-[var(--surface-card)] border border-[var(--border-default)] shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="text-[11px] font-mono uppercase tracking-wider text-rose-600 dark:text-rose-400 block">
                Straight-Talk Recruiter Verdict
              </span>
              <h3 className="text-lg sm:text-xl font-semibold text-[var(--text-primary)] tracking-tight">
                Why You&apos;re Really Not Getting Responses
              </h3>
            </div>
            <span className="text-xs font-mono text-[var(--text-muted)]">
              Top {Math.min(3, reportData.straightTalkReasons.length)} real-world blockers
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {reportData.straightTalkReasons.slice(0, 3).map((item, idx) => {
              const sevStyles = item.severity === 'critical'
                ? 'border-rose-500/40 bg-rose-500/5'
                : item.severity === 'high'
                ? 'border-amber-500/40 bg-amber-500/5'
                : 'border-sky-500/40 bg-sky-500/5'
              const pillStyles = item.severity === 'critical'
                ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30'
                : item.severity === 'high'
                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30'
                : 'bg-sky-500/15 text-sky-700 dark:text-sky-400 border-sky-500/30'
              const badgeStyles = item.severity === 'critical'
                ? 'text-rose-600 dark:text-rose-400'
                : item.severity === 'high'
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-sky-600 dark:text-sky-400'

              return (
                <div key={item.id || idx} className={`p-4 rounded-xl border ${sevStyles} flex flex-col justify-between gap-3`}>
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <span className={`text-[10px] font-mono font-bold uppercase ${badgeStyles}`}>
                        #{idx + 1} · {item.severity || 'high'}
                      </span>
                      {item.proofPill && (
                        <span className={`text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap ${pillStyles}`}>
                          {item.proofPill}
                        </span>
                      )}
                    </div>
                    <h4 className="text-sm font-semibold text-[var(--text-primary)] leading-snug">
                      {item.title}
                    </h4>
                    <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                      {item.explanation}
                    </p>
                  </div>

                  {item.nextAction && (
                    <div className="pt-2.5 border-t border-[var(--border-subtle)] text-xs">
                      <span className="font-semibold text-[var(--text-primary)]">Next: </span>
                      <span className="text-[var(--text-secondary)]">{item.nextAction}</span>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Top 3 Prioritized Actions Section */}
      <div className="space-y-3 pt-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Flag size={18} weight="bold" className="text-[var(--primary)]" />
            <h3 className="text-lg sm:text-xl font-semibold text-[var(--text-primary)] tracking-tight">
              Your top 3 things to do
            </h3>
          </div>
          <span className="text-xs font-mono text-[var(--text-muted)]">
            Do these first, in this order. Other things can wait.
          </span>
        </div>

        {topActions.length === 0 ? (
          <p className="text-sm text-[var(--text-muted)]">Your priority actions will appear here once the diagnosis is complete.</p>
        ) : null}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {topActions.map((action, idx) => {
            if (isTeaserLocked && action?.locked) {
              return (
                <TeaserLockBlock
                  key={idx}
                  variant="fade"
                  isLocked={true}
                  bookingUrl={bookingUrl}
                  onUnlock={onOpenUnlockModal}
                  contextLabel="Priority Action #3"
                  label="Unlock Action #3 in your free 15-min call →"
                  heightClass="max-h-[240px]"
                >
                  <div className="p-5 rounded-xl bg-[var(--surface-card)] border border-[var(--border-default)] space-y-4 h-full">
                    <div className="flex items-center justify-between">
                      <span className="w-6 h-6 rounded-md bg-[var(--surface-sunken)] text-[var(--text-primary)] text-xs font-semibold flex items-center justify-center font-mono border border-[var(--border-default)]">
                        #3
                      </span>
                      <div className="h-5 w-24 bg-slate-200/80 dark:bg-[#102118] animate-none rounded" />
                    </div>
                    <div className="h-5 w-4/5 bg-slate-200/80 dark:bg-[#102118] animate-none rounded" />
                    <div className="h-14 w-full bg-slate-200/80 dark:bg-[#102118] animate-none rounded" />
                    <div className="h-16 w-full bg-slate-200/80 dark:bg-[#102118] animate-none rounded" />
                  </div>
                </TeaserLockBlock>
              )
            }
            const actionCard = (
              <SpotlightCard
                key={idx}
                className="p-5 rounded-xl bg-[var(--surface-card)] border border-[var(--border-default)] hover:border-[var(--border-hover)] transition-colors flex flex-col justify-between shadow-xs space-y-4 break-inside-avoid page-break-inside-avoid print-card h-full"
              >
                <div className="space-y-3">
                  {/* Header: Priority Number + Category */}
                  <div className="flex items-center justify-between">
                    <span className="w-6 h-6 rounded-md bg-[var(--surface-sunken)] text-[var(--text-primary)] text-xs font-semibold flex items-center justify-center font-mono border border-[var(--border-default)]">
                      #{idx + 1}
                    </span>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-[var(--surface-sunken)] border border-[var(--border-default)] text-[var(--text-muted)]">
                      {action.category || 'What to do'}
                    </span>
                  </div>

                  {/* Action Title */}
                  <h4 className="text-sm sm:text-base font-semibold text-[var(--text-primary)] leading-snug">
                    {action.title}
                  </h4>

                  {/* Why It Matters */}
                  <div className="space-y-1">
                    <span className="text-[10px] font-mono text-[var(--text-muted)] block">
                      Why It Matters:
                    </span>
                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                      {action.whyItMatters}
                    </p>
                  </div>

                  {/* Concrete What To Do: 3-Bullet Checklist */}
                  {(() => {
                    const rawSteps = action.steps || action.actions || action.bullets || (
                      typeof action.whatToDo === 'string' && action.whatToDo.includes('. ')
                        ? action.whatToDo.split(/(?<=\.)\s+/).filter(Boolean)
                        : null
                    )
                    const allSteps = (Array.isArray(rawSteps) && rawSteps.length > 0 ? rawSteps : [action.whatToDo]).filter(Boolean)
                    const stepsList = allSteps.slice(0, 3)
                    const extraSteps = allSteps.slice(3)
                    if (stepsList.length === 0) return null

                    return (
                      <div className="p-3 rounded-lg bg-[var(--surface-sunken)] border border-[var(--border-subtle)] space-y-2">
                        <div className="flex items-center justify-between text-[10px] font-mono text-[var(--text-muted)]">
                          <span>Action Steps:</span>
                          <span className="text-emerald-700 dark:text-emerald-400 font-semibold">{stepsList.length} Step{stepsList.length === 1 ? '' : 's'}</span>
                        </div>
                        <ul className="space-y-1.5 list-none pl-0">
                          {stepsList.map((step, sIdx) => (
                            <li key={sIdx} className="text-xs text-[var(--text-primary)] flex items-start gap-2 leading-relaxed font-normal">
                              <span className="w-4 h-4 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-mono text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5 border border-emerald-500/20">
                                {sIdx + 1}
                              </span>
                              <span>{step}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )
                  })()}
                </div>

                {/* Action Metadata: Resource, Duration, Metric */}
                <div className="pt-3 border-t border-[var(--border-subtle)] space-y-1.5 text-[11px]">
                  <div className="flex items-center justify-between text-[var(--text-muted)]">
                    <span className="flex items-center gap-1">
                      <Wrench size={13} />
                      Tool:
                    </span>
                    <span className="font-semibold text-[var(--text-secondary)] truncate max-w-[160px]">
                      {action.resourceTool || '—'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-[var(--text-muted)]">
                    <span className="flex items-center gap-1">
                      <Clock size={13} />
                      Effort:
                    </span>
                    <span className="font-semibold text-[var(--text-secondary)] font-mono">
                      {action.duration || '—'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-[var(--text-muted)]">
                    <span className="flex items-center gap-1">
                      <TrendUp size={13} />
                      Good sign:
                    </span>
                    <span className="font-semibold text-emerald-500 truncate max-w-[160px]">
                      {action.successSignal || action.successMetric || '—'}
                    </span>
                  </div>
                </div>
              </SpotlightCard>
            )

            if (isTeaserLocked && idx === 2) {
              return (
                <TeaserLockBlock
                  key={idx}
                  variant="fade"
                  isLocked={true}
                  bookingUrl={bookingUrl}
                  onUnlock={onOpenUnlockModal}
                  contextLabel="Priority Action #3"
                  label="Unlock Action #3 in your free 15-min call →"
                  heightClass="max-h-[240px]"
                >
                  {actionCard}
                </TeaserLockBlock>
              )
            }

            return actionCard
          })}
        </div>
        {laterActions.length > 0 ? (
          <p className="text-xs text-[var(--text-muted)]">Later, after the top 3: {laterActions.map((a) => (typeof a === 'string' ? a : a?.title)).filter(Boolean).join(' · ')}</p>
        ) : null}
      </div>
    </section>
  )
}
