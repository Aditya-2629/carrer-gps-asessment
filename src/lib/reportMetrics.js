/**
 * src/lib/reportMetrics.js
 * Single source of truth for Health Score math (4 pillars /25)
 * and the 6-Axis Career Health Radar across both Web Cockpit and PDF.
 */

/**
 * Resolves the 4 equal-weight pillars (/25 each) and guarantees that
 * overallScore = resume25 + linkedin25 + outbound25 + interview25 (0–100).
 */
export function resolveFourPillars(reportData) {
  const sb = reportData?.score_breakdown || reportData?.gps_scores?.four_pillars || reportData?.four_pillars || {}

  // A pillar is a number ONLY when real data backs it. Missing data is
  // null ("Not provided"), never a default like 17/25, and the overall
  // renormalizes over available pillars (same rule as backend
  // computeCareerGpsScore + reportGeneration score_breakdown).
  const fromBreakdown = (entry) => {
    if (!entry || entry.dataAvailable === false) return null
    if (typeof entry.points === 'number') return entry.points
    if (typeof entry.score === 'number') return entry.score <= 25 ? entry.score : Math.round((entry.score / 100) * 25)
    if (typeof entry.percentage === 'number') return Math.round((entry.percentage / 100) * 25)
    return null
  }
  const fromScore100 = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round((v / 100) * 25) : null)

  const linkedinUnavailable =
    reportData?.linkedin_agent?.dataAvailable === false ||
    reportData?.linkedin_agent?.inferredFromResume === true ||
    sb?.linkedin?.dataAvailable === false

  let resume25 = fromBreakdown(sb?.resume)
  if (resume25 == null) resume25 = fromScore100(reportData?.resume_agent?.dashboard?.score)

  let linkedin25 = linkedinUnavailable ? null : fromBreakdown(sb?.linkedin)
  if (linkedin25 == null && !linkedinUnavailable) linkedin25 = fromScore100(reportData?.linkedin_agent?.score)

  let outbound25 = fromBreakdown(sb?.outbound || sb?.outreach)
  if (outbound25 == null) outbound25 = fromScore100(reportData?.scores?.outreach?.score)

  let interview25 = fromBreakdown(sb?.interview || sb?.interviews)
  if (interview25 == null) interview25 = fromScore100(reportData?.scores?.interview?.score)

  const clamp25 = (v) => (v == null ? null : Math.max(0, Math.min(25, Math.round(v))))
  resume25 = clamp25(resume25)
  linkedin25 = clamp25(linkedin25)
  outbound25 = clamp25(outbound25)
  interview25 = clamp25(interview25)

  const pillars = [
    { id: 'resume', value: resume25 },
    { id: 'linkedin', value: linkedin25 },
    { id: 'outbound', value: outbound25 },
    { id: 'interview', value: interview25 },
  ]
  const available = pillars.filter((x) => x.value != null)
  const overallScore = available.length
    ? Math.max(0, Math.min(100, Math.round((available.reduce((a, x) => a + x.value, 0) / (available.length * 25)) * 100)))
    : null

  return {
    resume25,
    linkedin25,
    outbound25,
    interview25,
    overallScore,
    scoreCoverage: available.length / 4,
    isPartialScore: available.length < 4,
    unavailablePillars: pillars.filter((x) => x.value == null).map((x) => x.id),
  }
}

export function resolveOverallScore(reportData) {
  return resolveFourPillars(reportData).overallScore
}

/**
 * Resolves the top up to 3 strategic priorities consistently across Web and PDF.
 */
export function resolveTopPriorities(reportData) {
  const candidates = [
    reportData?.top_priorities,
    reportData?.priorityActions,
    reportData?.priority_actions,
    reportData?.top_actions,
    reportData?.action_plan?.priorityActions,
    reportData?.dynamic_action_plan?.priorityActions,
    reportData?.resume_agent?.priorityActions,
  ]
  const raw = candidates.find((arr) => Array.isArray(arr) && arr.length > 0) || []
  return raw
    .filter(Boolean)
    .slice(0, 3)
    .map((item, idx) => {
      if (typeof item === 'string') {
        return {
          priority: idx + 1,
          title: item,
          action: '',
          why: 'High-impact priority from your career assessment.',
          reason: 'High-impact priority from your career assessment.',
          expectedDirection: 'Improves recruiter conversion and interview velocity.',
          targetSection: 'resume-ai',
          impact: idx === 0 ? 'Highest Impact' : 'High Impact',
        }
      }
      const title = item.title || item.name || item.headline || 'Strategic Priority'
      const action = typeof item.action === 'string'
        ? item.action
        : (item.action?.description || item.action?.text || item.whatToDo || item.recommendation || '')
      const reason = item.reason || item.why || item.whyItMatters || item.diagnosis || 'High-impact priority from your career assessment.'
      return {
        ...item,
        priority: item.priority || idx + 1,
        title,
        action,
        why: item.why || reason,
        reason,
        whatToDo: item.whatToDo || action,
        whyItMatters: item.whyItMatters || reason,
        expectedDirection: item.expectedDirection || item.impact || 'Improves recruiter conversion and interview velocity.',
        targetSection: item.targetSection || 'resume-ai',
        impact: idx === 0 ? 'Highest Impact' : 'High Impact',
      }
    })
}

export function getCareerHealthAxes(reportData) {
  const pillars = resolveFourPillars(reportData)
  const overall = pillars.overallScore

  const grades = reportData?.resume_agent?.dashboard?.grades || {}
  const rawScores =
    reportData?.heroScore ||
    (typeof reportData?.career_health_score === 'object' && reportData?.career_health_score !== null
      ? reportData.career_health_score
      : null)

  const numOrNull = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null)
  const impactScore = numOrNull(grades.impact?.score ?? rawScores?.impactAndMetrics ?? (pillars.resume25 != null ? (pillars.resume25 / 25) * 100 : null))
  const atsScore = numOrNull(grades.ats_readability?.score ?? rawScores?.atsCompatibility)
  const kaMarket =
    reportData?.keywordAlignment?.marketMatchPct ??
    reportData?.resume_agent?.keywordAlignment?.marketMatchPct ??
    reportData?.resume_agent?.keywordAlignment?.matchPercent ??
    reportData?.resume_agent?.keywordAlignment?.matchPercentage
  const marketScore = numOrNull(
    typeof kaMarket === 'number' ? kaMarket : rawScores?.marketAlignment
  )
  const positioningScore = numOrNull(grades.positioning?.score ?? (pillars.linkedin25 != null ? (pillars.linkedin25 / 25) * 100 : null))
  const outreachScore = numOrNull(reportData?.scores?.outreach?.score ?? (pillars.outbound25 != null ? (pillars.outbound25 / 25) * 100 : null))
  const interviewScore = numOrNull(reportData?.scores?.interview?.score ?? (pillars.interview25 != null ? (pillars.interview25 / 25) * 100 : null))

  const axes = [
    {
      key: 'impact',
      subject: 'Impact Metrics',
      label: 'Impact & Quantification',
      current: impactScore,
      target: impactScore == null ? null : Math.min(98, impactScore + 28),
      fullMark: 100,
      desc: 'Quantified CAR achievement density',
    },
    {
      key: 'ats',
      subject: 'ATS Safety',
      label: 'ATS Safety & Readability',
      current: atsScore,
      target: atsScore == null ? null : Math.min(100, atsScore + 10),
      fullMark: 100,
      desc: 'Layout, headers & parsing safety',
    },
    {
      key: 'market',
      subject: 'Market Match',
      label: 'Market Keyword Alignment',
      current: marketScore,
      target: marketScore == null ? null : Math.min(96, marketScore + 18),
      fullMark: 100,
      desc: 'Core stack & keyword alignment',
    },
    {
      key: 'positioning',
      subject: 'Positioning',
      label: 'Executive Role Positioning',
      current: positioningScore,
      target: positioningScore == null ? null : Math.min(95, positioningScore + 22),
      fullMark: 100,
      desc: 'Seniority specialization proof',
    },
    {
      key: 'outbound',
      subject: 'Outbound',
      label: 'Outbound & Referral Velocity',
      current: outreachScore,
      target: outreachScore == null ? null : Math.min(92, outreachScore + 38),
      fullMark: 100,
      desc: 'Recruiter networking velocity',
    },
    {
      key: 'interview',
      subject: 'Interview',
      label: 'Technical & Interview Loop',
      current: interviewScore,
      target: interviewScore == null ? null : Math.min(95, interviewScore + 32),
      fullMark: 100,
      desc: 'Screen-to-offer pass rate',
    },
  ]

  return {
    axes,
    overallScore: overall,
    scoreCoverage: pillars.scoreCoverage,
    isPartialScore: pillars.isPartialScore,
    unavailablePillars: pillars.unavailablePillars,
    impactScore,
    atsScore,
    marketScore,
    positioningScore,
    outreachScore,
    interviewScore,
  }
}

export default getCareerHealthAxes
