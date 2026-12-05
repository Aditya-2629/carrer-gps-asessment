import useAppStore from '../../store/useAppStore'
import {
  WarningCircle,
  PaperPlaneTilt,
  PhoneCall,
  Code,
  UsersThree,
  Trophy,
  Cpu,
} from '@phosphor-icons/react'
import { useReportGuideStore } from '../../store/useReportGuideStore'
import CrafturePoseMascot from '../common/CrafturePoseMascot'
import TaperedFunnelDiagram from './TaperedFunnelDiagram'

export default function FunnelAndConversionSection({
  funnelData: _funnelData,
  rejectionData,
  riskData: _riskData,
  reportData: propReport = null,
}) {
  const { triggerGuide } = useReportGuideStore()
  const formData = useAppStore((s) => s.formData) || {}
  const storeReportData = useAppStore((s) => s.reportData)
  const reportData = propReport || storeReportData || {}
  const storeReport = reportData
  const answers = reportData?.user_answers || formData || {}

  // 1. Extract Candidate Real Numbers across all funnel dimensions (exact non-negative integers)
  const parseFunnelCount = (val, fallback = 0) => {
    if (typeof val === 'number' && !isNaN(val)) {
      return Math.max(0, Math.round(val))
    }
    if (!val) return fallback
    const cleaned = String(val).replace(/[^0-9]/g, '')
    const num = parseInt(cleaned, 10)
    if (isNaN(num)) return fallback
    return Math.max(0, Math.round(num))
  }

  const f90 = answers.funnel90d || reportData?.funnel_stages || reportData?.funnel_diagnosis || {}
  const roleBenchmark = reportData?.roleBenchmark || reportData?.funnel_stages?.roleBenchmark || {}

  // 90-Day Application Count (strictly 90-day volume, never divided by 3)
  const rawApps90d =
    reportData?.funnel_diagnosis?.totalApps90d ??
    reportData?.funnel_stages?.applications90d ??
    f90.applications90d ??
    answers.applications90d ??
    answers.totalApps90d ??
    (answers.apps30d != null ? Number(answers.apps30d) * 3 : (answers.appsWeek != null ? Math.round(Number(answers.appsWeek) * 13) : 0))
  const totalApps90d = parseFunnelCount(rawApps90d, 0)

  // Real counts strictly from inputs — strictly recruiter calls, NOT combined with OAs or AI interviews
  const screens = parseFunnelCount(
    reportData?.funnel_diagnosis?.calls90d ??
    reportData?.funnel_stages?.recruiterScreens ??
    reportData?.funnel_stages?.recruiter_calls_count ??
    f90.recruiterScreens ??
    f90.screens ??
    answers.recruiterScreens ??
    answers.calls90d ??
    answers.interviews ??
    answers.humanScreen ??
    0,
    0
  )
  const assessments = parseFunnelCount(f90.assessments ?? answers.assessments ?? answers.oas ?? 0, 0)
  const aiInterviews = parseFunnelCount(f90.aiInterviews ?? answers.aiInterviews ?? 0, 0)
  const technicalRounds = parseFunnelCount(
    reportData?.funnel_diagnosis?.techRounds90d ??
    reportData?.funnel_stages?.technicalRounds ??
    f90.technicalRounds ??
    answers.technicalRounds ??
    0,
    0
  )
  const finalRounds = parseFunnelCount(
    reportData?.funnel_diagnosis?.finalRounds90d ??
    reportData?.funnel_stages?.finalRounds ??
    f90.finalRounds ??
    f90.finals ??
    answers.finalRounds ??
    0,
    0
  )
  const offers = parseFunnelCount(
    reportData?.funnel_diagnosis?.offers90d ??
    reportData?.funnel_stages?.offers ??
    f90.offers ??
    answers.offers ??
    0,
    0
  )
  const joiningStatus = String(f90.joiningStatus || answers.joiningStatus || 'No Offer Yet')

  // Internal progress bar scale references (not shown as rule thresholds)
  const targetCalls = Number(roleBenchmark.expectedCalls90d || 36)
  const targetTech = Number(roleBenchmark.expectedTech90d || 16)
  const targetFinals = Number(roleBenchmark.expectedFinal90d || 6)

  const targetAppsLabel = `${totalApps90d.toLocaleString()} sent / 90d`
  const targetCallsLabel = `${screens} recruiter calls`
  const targetTechLabel = `${technicalRounds} tech rounds`
  const targetFinalLabel = `${finalRounds} final loops`

  // 2. Conversion Velocity Rates (90-Day Math)
  const screenRate = totalApps90d > 0 ? ((screens / totalApps90d) * 100).toFixed(1) : '0.0'
  const screenToTechRate = screens > 0 ? ((technicalRounds / screens) * 100).toFixed(0) : '0'
  const techToFinalRate = technicalRounds > 0 ? ((finalRounds / technicalRounds) * 100).toFixed(0) : '0'
  const finalToOfferRate = finalRounds > 0 ? ((offers / finalRounds) * 100).toFixed(0) : '0'

  const numScreenRate = Number(screenRate)
  const screenRateColor = screens >= targetCalls
    ? 'text-emerald-500'
    : screens >= Math.round(targetCalls * 0.6)
    ? 'text-amber-500'
    : 'text-rose-500'

  const numTechRate = Number(techToFinalRate)
  const techRateColor = technicalRounds >= targetTech
    ? 'text-emerald-500'
    : technicalRounds >= Math.round(targetTech * 0.5)
    ? 'text-amber-500'
    : 'text-rose-500'

  const numOfferRate = Number(finalToOfferRate)
  const offerRateColor = offers > 0
    ? 'text-emerald-500'
    : finalRounds >= targetFinals
    ? 'text-amber-500'
    : 'text-rose-500'

  // 3. Drop-Off Gate Resolution (strictly consistent across all components)
  const phaseId = Number(
    reportData?.phase?.id ??
    reportData?.bottleneckStageId ??
    reportData?.primary_bottleneck?.phaseId ??
    reportData?.primary_bottleneck?.id ??
    reportData?.current_phase_id ??
    reportData?.funnel_stages?.bottleneckStageId ??
    1
  )

  // Funnel stages with quiet neutral slate ramp, highlighting ONLY the detected Drop-Off Gate in #F43F5E
  const FUNNEL_STAGES = [
    {
      id: 1,
      name: 'Applications',
      shortName: 'Apps',
      count: totalApps90d,
      unit: 'sent / 90d',
      icon: PaperPlaneTilt,
      color: phaseId === 1 ? '#F43F5E' : '#15803D',
      isDropOffGate: phaseId === 1,
      dropOffLabel: 'Phase 1: Drop-off before recruiter calls & assessments',
      targetLabel: targetAppsLabel,
    },
    {
      id: 2,
      name: 'Screens',
      shortName: 'Screens',
      count: screens,
      unit: 'recruiter calls',
      icon: PhoneCall,
      color: phaseId === 2 ? '#F43F5E' : '#94A3B8',
      isDropOffGate: phaseId === 2,
      dropOffLabel: 'Phase 2: Drop-off after recruiter calls & assessments',
      targetLabel: targetCallsLabel,
    },
    {
      id: 3,
      name: 'Assessments',
      shortName: 'OAs',
      count: assessments + aiInterviews,
      unit: 'tests & video',
      icon: Cpu,
      color: (phaseId === 2 && (assessments > 0 || aiInterviews > 0)) ? '#F43F5E' : '#CBD5E1',
      isDropOffGate: phaseId === 2 && (assessments > 0 || aiInterviews > 0),
      dropOffLabel: 'OA / CodeSignal Assessment Drop-off',
      targetLabel: 'Tests & AI screens',
    },
    {
      id: 4,
      name: 'Tech Panel',
      shortName: 'Tech',
      count: technicalRounds,
      unit: 'live panels',
      icon: Code,
      color: phaseId === 3 ? '#F43F5E' : '#94A3B8',
      isDropOffGate: phaseId === 3,
      dropOffLabel: 'Phase 3: Live coding / System design panel friction',
      targetLabel: targetTechLabel,
    },
    {
      id: 5,
      name: 'Final Round',
      shortName: 'Final',
      count: finalRounds,
      unit: 'onsite loops',
      icon: UsersThree,
      color: phaseId === 4 ? '#F43F5E' : '#CBD5E1',
      isDropOffGate: phaseId === 4,
      dropOffLabel: 'Phase 4: Final rounds not turning into offers yet',
      targetLabel: targetFinalLabel,
    },
    {
      id: 6,
      name: 'Offers',
      shortName: 'Offers',
      count: offers,
      unit: joiningStatus === 'No Offer Yet' ? 'offers' : joiningStatus,
      icon: Trophy,
      color: offers > 0 ? '#10B981' : '#94A3B8',
      isDropOffGate: false,
      dropOffLabel: 'Offer Secured & Leveling',
      targetLabel: `${offers} written offer${offers === 1 ? '' : 's'}`,
    },
  ]

  return (
    <section id="funnel-sankey" className="space-y-6 break-before-page page-break-before-always">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-[var(--border-default)] pb-4">
        <div className="flex items-center gap-3.5">
          <CrafturePoseMascot
            pose="chart"
            size={74}
            animation="float"
            showShadow={false}
            className="shrink-0 hidden sm:inline-flex"
            alt="Funnel & Pipeline Mascot"
          />
          <div>
            <span className="text-xs font-mono font-medium text-[#15803D] dark:text-emerald-400 block">
              Inside the hiring funnel
            </span>
            <h2 className="text-2xl sm:text-3xl font-semibold text-[var(--text-primary)] tracking-tight">
              Your 90-Day Numbers &amp; How Fast You Move Forward
            </h2>
          </div>
        </div>
        <p className="text-xs sm:text-sm text-[var(--text-secondary)] font-medium">
          Your 90-day hiring numbers for {roleBenchmark.targetRole || 'Software Engineer'} ({roleBenchmark.experienceTier || '3-5'} YOE)
        </p>
      </div>

      {/* ── 1. Tapered Candidate Funnel Flow & Conversion Progression ── */}
      <div className="p-5 sm:p-6 rounded-2xl bg-[var(--surface-card)] border border-[var(--border-default)] shadow-xs space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#15803D] dark:bg-emerald-400" />
            Your Hiring Funnel &amp; Where You Get Stuck
          </span>

          <span className="text-xs font-mono px-2.5 py-1 rounded-md bg-[var(--surface-sunken)] border border-[var(--border-default)] text-[var(--text-secondary)]">
            Where You Get Stuck: <strong className="text-rose-600 dark:text-rose-400 font-semibold">Phase {phaseId}</strong>
          </span>
        </div>

        {/* Responsive Tapered Trapezoid SVG Funnel (Applications → Recruiter Screens → Tech Rounds → Job Offers) */}
        <TaperedFunnelDiagram
          applications={totalApps90d}
          screens={screens}
          technicalRounds={technicalRounds}
          offers={offers}
          phaseId={phaseId}
          screenRate={screenRate}
          techRate={techToFinalRate}
          offerRate={finalToOfferRate}
          leakTitle={storeReport?.phase?.shortName || storeReport?.phase?.name || 'Recruiter Screens'}
          leakDiagnosis={rejectionData?.insight || storeReport?.primary_bottleneck?.diagnosis || storeReport?.primary_bottleneck?.title || ''}
        />

        {/* 3-Column Funnel Diagnosis Grid */}
        {(() => {
          const activeGate = FUNNEL_STAGES.find((s) => s.isDropOffGate) || FUNNEL_STAGES[0]
          const leakTitle = storeReport?.phase?.shortName || storeReport?.phase?.name || activeGate.name
          const whyHappens =
            rejectionData?.insight ||
            activeGate.dropOffLabel ||
            storeReport?.phase?.stuckDescription ||
            storeReport?.primary_bottleneck?.diagnosis ||
            'Candidate pipeline experiences conversion friction at this stage.'
          const immediateFix =
            storeReport?.primary_bottleneck?.recoveryTarget ||
            storeReport?.primary_bottleneck?.recommendedPivot ||
            (phaseId <= 1
              ? 'Upgrade weak bullets with quantified STAR outcomes and weave proven market keywords.'
              : 'Sharpen role-aligned case studies and direct hiring-manager outreach.')
          return (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="p-3.5 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 space-y-1">
                <span className="text-[11px] font-mono font-bold text-rose-700 dark:text-rose-300 uppercase flex items-center gap-1.5">
                  <WarningCircle size={14} weight="fill" /> 1. Where You&apos;re Stuck
                </span>
                <p className="text-xs font-semibold text-[var(--text-primary)] leading-relaxed">
                  Phase {phaseId}: {leakTitle} ({screenRate}% screen rate)
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/40 space-y-1">
                <span className="text-[11px] font-mono font-bold text-amber-700 dark:text-amber-300 uppercase">
                  2. Why It Happens
                </span>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  {whyHappens}
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/40 space-y-1">
                <span className="text-[11px] font-mono font-bold text-emerald-700 dark:text-emerald-300 uppercase">
                  3. Immediate Fix
                </span>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  {immediateFix}
                </p>
              </div>
            </div>
          )
        })()}

        {/* Two Horizontal Conversion Progress Bars */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 sm:p-5 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border-default)] space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[var(--text-primary)]">90-Day Recruiter Screening Calls</span>
              <div className="flex items-center gap-1.5 font-mono tabular-nums">
                <span className={`font-semibold ${screenRateColor}`}>{screens} calls ({screenRate}%)</span>
              </div>
            </div>
            <div className="relative w-full h-2 rounded-full bg-slate-200 dark:bg-[#102118] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  screens >= targetCalls ? 'bg-emerald-500' : screens >= Math.round(targetCalls * 0.6) ? 'bg-amber-500' : 'bg-rose-500'
                }`}
                style={{ width: `${Math.min(100, Math.max(5, (screens / targetCalls) * 100))}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono text-[var(--text-muted)]">
              <span>{screens} calls + {assessments + aiInterviews} assessments</span>
              <span className="font-medium tabular-nums text-[var(--text-secondary)]">
                {screenRate}% callback rate
              </span>
            </div>
          </div>

          <div className="p-4 sm:p-5 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border-default)] space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[var(--text-primary)]">90-Day Technical Interview Rounds</span>
              <div className="flex items-center gap-1.5 font-mono tabular-nums">
                <span className={`font-semibold ${techRateColor}`}>{technicalRounds} rounds ({screenToTechRate}%)</span>
              </div>
            </div>
            <div className="relative w-full h-2 rounded-full bg-slate-200 dark:bg-[#102118] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  technicalRounds >= targetTech ? 'bg-emerald-500' : technicalRounds >= Math.round(targetTech * 0.5) ? 'bg-amber-500' : 'bg-rose-500'
                }`}
                style={{ width: `${Math.min(100, Math.max(5, (technicalRounds / targetTech) * 100))}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono text-[var(--text-muted)]">
              <span>{technicalRounds} technical rounds</span>
              <span className="font-medium tabular-nums text-[var(--text-secondary)]">
                {techToFinalRate}% reach final rounds
              </span>
            </div>
          </div>
        </div>

        {/* 3-Pillar Conversion Velocity Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-[var(--border-default)]">
          <div className="p-3.5 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border-default)]">
            <span className="text-[10px] font-mono font-medium text-[var(--text-muted)] block">
              90-Day Application Volume
            </span>
            <div className="flex items-baseline justify-between gap-2 mt-1">
              <span className="text-xl font-semibold font-mono tabular-nums text-[var(--text-primary)]">
                {totalApps90d.toLocaleString()}
              </span>
              <span className="text-[11px] text-[var(--text-muted)] font-mono">Total sent (90d)</span>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border-default)]">
            <span className="text-[10px] font-mono font-medium text-[var(--text-muted)] block">
              Recruiter Screening Calls
            </span>
            <div className="flex items-baseline justify-between gap-2 mt-1">
              <span className={`text-xl font-semibold font-mono tabular-nums ${screenRateColor}`}>
                {screens}
              </span>
              <span className="text-[11px] text-[var(--text-muted)] font-mono">{screenRate}% callback rate</span>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border-default)]">
            <span className="text-[10px] font-mono font-medium text-[var(--text-muted)] block">
              Tech &amp; Final Loops
            </span>
            <div className="flex items-baseline justify-between gap-2 mt-1">
              <span className={`text-xl font-semibold font-mono tabular-nums ${techRateColor}`}>
                {technicalRounds} <span className="text-xs font-normal text-[var(--text-muted)]">tech</span> → {finalRounds} <span className="text-xs font-normal text-[var(--text-muted)]">finals</span>
              </span>
              <span className="text-[11px] text-[var(--text-muted)] font-mono">{offers} offer{offers === 1 ? '' : 's'}</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
