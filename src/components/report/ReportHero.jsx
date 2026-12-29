import { useState, useMemo } from 'react'
import {
  ResponsiveContainer,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  Tooltip,
} from 'recharts'
import { ArrowUpRight } from '@phosphor-icons/react'
import { NumberRoll } from '../number-roll'
import { useReportGuideStore, GUIDE_EMOTIONS } from '../../store/useReportGuideStore'
import { getCareerHealthAxes, resolveOverallDisplay } from '../../lib/reportMetrics'
import CrafturePoseMascot from '../common/CrafturePoseMascot'
import { moodForScore } from '../common/MascotReaction'
import { BlurText, CountUp } from '../motion'

export default function ReportHero({ reportData, user }) {
  const { triggerGuide } = useReportGuideStore()
  const [activeMetric, setActiveMetric] = useState(null)

  const health = useMemo(() => getCareerHealthAxes(reportData), [reportData])
  const radarData = health.measuredAxes
  // Same helper as the header pill — header/body can never diverge.
  const overallDisplay = useMemo(() => resolveOverallDisplay(reportData), [reportData])
  const overall = overallDisplay && !overallDisplay.isPartial ? overallDisplay.score : null
  const overallShown = Math.round(overallDisplay?.score ?? 0)
  const overallMax = overallDisplay?.max ?? 0
  const axisVal = (k) => health.axes.find((a) => a.key === k)?.current ?? null
  const impactScore = axisVal('impact')
  const atsScore = axisVal('ats')
  const marketScore = axisVal('market')

  const role =
    user?.targetRole ||
    reportData?.targetRole ||
    reportData?.target_role ||
    reportData?.resume_agent?.candidateSnapshot?.targetRole ||
    reportData?.resume_json?.target_role ||
    'Senior Professional'

  const candidateName =
    reportData?.resume_agent?.candidateSnapshot?.name ||
    reportData?.resume_json?.candidate?.name ||
    reportData?.resume_json?.candidate_name ||
    user?.name ||
    ''

  // Dynamic Ring Stroke Color — ring and text both use canonical rounded integer
  const RING_CIRC = 2 * Math.PI * 45
  const ringPct = overallMax > 0 ? Math.max(0, Math.min(100, (overallShown / overallMax) * 100)) : 0
  const ringColor =
    overallShown >= 80 ? 'text-emerald-500' : overallShown >= 60 ? 'text-[#15803D]' : 'text-amber-500'
  const strokeDashoffset = RING_CIRC - (RING_CIRC * ringPct) / 100

  // Telemetry Strip Items
  const telemetryMetrics = [
    {
      id: 'overall',
      label: overall != null ? 'Your score' : 'Score so far (some parts not assessed)',
      valueNode: (
        <span className="flex items-baseline">
          <NumberRoll value={overallShown} duration={850} />
          <span className="text-sm font-semibold text-[var(--text-muted)]">/{overallMax}</span>
        </span>
      ),
      value: `${overallShown}/${overallMax}`,
      caption: overallShown >= 80 ? 'Interview Ready' : overallShown >= 60 ? 'Competitive' : 'Action Required',
      color: ringColor,
      onClick: () => {
        setActiveMetric('overall')
        triggerGuide({
          nodeId: 'primary-bottleneck',
          emotion: overallShown >= 75 ? GUIDE_EMOTIONS.VICTORY : GUIDE_EMOTIONS.ALERT,
          headline: `Your score is ${overallShown} out of ${overallMax} - the sum of the measured parts of this report.`,
          metricChip: `Score: ${overallShown}/${overallMax}`,
        })
      },
    },
    {
      id: 'ats',
      label: 'Resume readability',
      valueNode: (
        <span className="flex items-baseline">
          {atsScore == null ? <span>—</span> : <NumberRoll value={atsScore} duration={850} />}
          <span className="text-sm font-semibold text-[var(--text-muted)]">%</span>
        </span>
      ),
      value: `${atsScore}%`,
      caption: atsScore == null ? 'Not assessed yet' : atsScore >= 80 ? 'Easy to read' : 'Hard to read',
      color: atsScore >= 80 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400',
      onClick: () => {
        setActiveMetric('ats')
        triggerGuide({
          nodeId: 'resume-audit',
          emotion: GUIDE_EMOTIONS.INSPECT,
          headline: `ATS Score: ${atsScore}%. Verified single-column geometry and clean section headers.`,
          metricChip: `ATS: ${atsScore}%`,
        })
      },
    },
    {
      id: 'impact',
      label: 'Resume proof',
      valueNode: (
        <span className="flex items-baseline">
          {impactScore == null ? <span>—</span> : <NumberRoll value={impactScore} duration={850} />}
          <span className="text-sm font-semibold text-[var(--text-muted)]">%</span>
        </span>
      ),
      value: `${impactScore}%`,
      caption: impactScore == null ? 'Not assessed yet' : impactScore >= 70 ? 'Good proof' : 'Needs more proof',
      color: impactScore >= 70 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400',
      onClick: () => {
        setActiveMetric('impact')
        triggerGuide({
          nodeId: 'resume-audit',
          emotion: GUIDE_EMOTIONS.ALERT,
          headline: `Impact Score: ${impactScore}%. Several achievement bullets omit hard numbers or scale.`,
          metricChip: `Impact: ${impactScore}%`,
        })
      },
    },
    {
      id: 'market',
      label: 'Job keyword match',
      valueNode: (
        <span className="flex items-baseline">
          {marketScore == null ? <span>—</span> : <NumberRoll value={marketScore} duration={850} />}
          <span className="text-sm font-semibold text-[var(--text-muted)]">%</span>
        </span>
      ),
      value: `${marketScore}%`,
      caption: marketScore == null ? 'Not assessed yet' : 'Skills job posts ask for',
      color: 'text-[#15803D] dark:text-emerald-400',
      onClick: () => {
        setActiveMetric('market')
        triggerGuide({
          nodeId: 'resume-audit',
          emotion: GUIDE_EMOTIONS.COACH,
          headline: `Market Match: ${marketScore}%. Core skills matched against live hiring requirements.`,
          metricChip: `Match: ${marketScore}%`,
        })
      },
    },
  ]

  return (
    <div className="bg-[var(--surface-card)] rounded-3xl border border-[var(--border-default)] shadow-sm overflow-hidden space-y-6">
      <div className="h-1.5 bg-gradient-to-r from-emerald-600 via-emerald-400 to-teal-300" />
      {/* ── Top Editorial Header & Radar Section ── */}
      <div className="p-6 sm:p-8 pb-0">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 pb-6 border-b border-[var(--border-default)]">
          <div className="space-y-2 max-w-xl">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono uppercase font-bold tracking-wider px-2.5 py-0.5 rounded-full bg-[var(--surface-sunken)] border border-[var(--border-default)] text-[var(--text-secondary)]">
                Your report
              </span>
              <span className="text-[11px] font-mono text-[var(--text-muted)]">
                Target Role: {role}
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-semibold text-[var(--text-primary)] tracking-tight leading-tight">
              <BlurText
                text={candidateName ? `${candidateName}'s Career Health Report` : 'Career Health Diagnostic Report'}
                delay={0.06}
              />
            </h1>

            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              One clear picture: where you are stuck, what your numbers say, and the three things to do first.
              Every score below comes from the same measured parts - nothing is guessed.
            </p>
          </div>

          {/* Overall Index Score Dial + Mascot Welcome */}
          <div className="flex items-center gap-3 sm:gap-4 bg-[var(--surface-sunken)] p-3 sm:p-4 rounded-xl border border-[var(--border-default)] shrink-0">
            <CrafturePoseMascot
              pose={moodForScore(overallShown)}
              size={76}
              animation="float"
              showShadow={false}
              className="hidden sm:inline-flex shrink-0"
              alt="Crafture Welcome Guide"
            />
            <div className="relative w-20 h-20 flex items-center justify-center shrink-0">
              <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
                <circle
                  cx="50"
                  cy="50"
                  r="45"
                  className="text-slate-200 dark:text-slate-700 stroke-current"
                  strokeWidth="8"
                  fill="transparent"
                />
                <circle
                  cx="50"
                  cy="50"
                  r="45"
                  className={`${ringColor} stroke-current transition-all duration-700 ease-out`}
                  strokeWidth="8"
                  strokeDasharray={RING_CIRC}
                  strokeDashoffset={strokeDashoffset}
                  strokeLinecap="round"
                  fill="transparent"
                />
              </svg>
              <div className="absolute flex flex-col items-center">
                <CountUp
                  to={overallShown}
                  duration={1.2}
                  className="text-xl font-semibold font-mono text-[var(--text-primary)] tabular-nums"
                />
                <span className="text-[9px] font-mono text-[var(--text-muted)]">
                  /{overallMax}
                </span>
              </div>
            </div>

            <div className="space-y-1">
              <div className="text-xs font-bold text-[var(--text-primary)]">
                {(() => {
                  const isUnlocked = reportData?.reportUnlocked === true || reportData?.unlocked === true
                  const pct = overallMax > 0 ? Math.round((overallShown / overallMax) * 100) : overallShown
                  if (overall == null && !isUnlocked) return 'Score (based on assessed sections)'
                  return pct >= 80 ? 'Strong' : pct >= 60 ? 'Getting there' : 'Needs work first'
                })()}
              </div>
              <p className="text-[11px] text-[var(--text-muted)] max-w-[150px] leading-snug">
                {overall == null
                  ? 'Scored across your assessed sections with no hidden weights.'
                  : 'The fixes below show exactly what to change first.'}
              </p>
            </div>
          </div>
        </div>

        {/* ── 6-Axis Career Health Radar Visualizer ── */}
        <div className="pt-6 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          <div className="md:col-span-7 h-[230px] sm:h-[260px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radarData} outerRadius="62%" margin={{ top: 10, right: 26, bottom: 10, left: 26 }}>
                <PolarGrid stroke="var(--border-default, #E2E8F0)" />
                <PolarAngleAxis
                  dataKey="subject"
                  tick={{ fill: 'var(--text-secondary, #475569)', fontSize: 10, fontWeight: 600 }}
                />
                <PolarRadiusAxis
                  angle={30}
                  domain={[0, 100]}
                  tick={{ fill: 'var(--text-muted, #94A3B8)', fontSize: 9 }}
                />
                <Radar
                  name="Current"
                  dataKey="current"
                  stroke="#15803D"
                  fill="#15803D"
                  fillOpacity={0.25}
                  strokeWidth={2}
                  isAnimationActive={true}
                  animationDuration={1100}
                  animationEasing="ease-out"
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--surface-card, #FFFFFF)',
                    borderRadius: '12px',
                    border: '1px solid var(--border-default, #E2E8F0)',
                    color: 'var(--text-primary, #0F172A)',
                    fontSize: '12px',
                    boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
                  }}
                />
              </RadarChart>
            </ResponsiveContainer>
          </div>

          <div className="md:col-span-5 space-y-3 bg-[var(--surface-sunken)] p-4 rounded-2xl border border-[var(--border-default)]">
            <div className="flex items-center justify-between text-xs font-bold text-[var(--text-primary)]">
              <span>Where you are stronger and weaker</span>
            </div>

            <div className="space-y-1.5 text-xs text-[var(--text-secondary)]">
              {radarData.map((d) => (
                <div
                  key={d.subject}
                  className="flex items-center justify-between py-1 border-b border-[var(--border-default)] text-[11px]"
                >
                  <span className="font-medium text-[var(--text-secondary)]">{d.label}<span className="block text-[10px] text-[var(--text-muted)] font-normal">{d.desc}</span></span>
                  {/* Plain final values, no count-up: below-fold/static/print
                      capture must never read 0% for a real score. */}
                  <div className="flex items-center gap-2 font-mono" data-axis={d.subject}>
                    <span className="text-[var(--text-primary)] font-semibold tabular-nums" data-axis-current>{d.current}%</span>
                  </div>
                </div>
              ))}
            </div>
            <p className="text-[10px] text-[var(--text-muted)] leading-normal pt-1">
              Points nearer the edge are stronger. Parts we could not measure are left out, not guessed.
            </p>
          </div>
        </div>
      </div>

      {/* ── Unified Executive Telemetry Strip (Hairline 1px Dividers, Fira Code Metrics) ── */}
      <div className="border-t border-[var(--border-default)] bg-[var(--surface-sunken)]">
        <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[var(--border-default)]">
          {telemetryMetrics.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={m.onClick}
              className={`p-4 text-left transition-all hover:bg-[var(--surface-card)] cursor-pointer group ${
                activeMetric === m.id ? 'bg-[var(--surface-card)] shadow-xs' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-1 mb-1">
                <span className="text-[10px] font-mono text-[var(--text-muted)] group-hover:text-[var(--text-primary)]">
                  {m.label}
                </span>
                <ArrowUpRight className="w-3 h-3 text-[var(--text-muted)] group-hover:text-[#15803D] dark:group-hover:text-emerald-400 transition-colors" />
              </div>
              <div className="font-mono text-xl sm:text-2xl font-semibold text-[var(--text-primary)] tracking-tight tabular-nums">
                {m.valueNode || m.value}
              </div>
              <p className="text-[10px] text-[var(--text-muted)] font-medium mt-0.5">
                {m.caption}
              </p>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
