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
  const chs = (typeof reportData?.career_health_score === 'object' && reportData?.career_health_score !== null)
    ? reportData.career_health_score
    : {}

  // A pillar is scored ONLY from real data. Missing pillar = null
  // (insufficient_data), never 72/68/56/64 defaults — an empty report must
  // not render 65/100, and a real 0 must stay 0 (not become 18/25).
  const pillar = (entry, chsVal, score100) => {
    if (typeof entry?.points === 'number') return Math.max(0, Math.min(25, Math.round(entry.points)))
    if (typeof entry?.score === 'number' && entry.score <= 25 && entry?.status !== 'insufficient_data') {
      return Math.max(0, Math.min(25, Math.round(entry.score)))
    }
    if (typeof chsVal === 'number') return Math.max(0, Math.min(25, Math.round(chsVal)))
    if (typeof score100 === 'number') return Math.max(0, Math.min(25, Math.round((score100 / 100) * 25)))
    if (typeof entry?.score === 'number' && entry.score > 25) {
      return Math.max(0, Math.min(25, Math.round((entry.score / 100) * 25)))
    }
    return null
  }

  const resume25 = pillar(sb?.resume, chs.resume25, reportData?.resume_agent?.dashboard?.score)
  const linkedin25 = pillar(
    sb?.linkedin, chs.linkedin25,
    reportData?.linkedin_agent?.dataAvailable === false ? null : reportData?.linkedin_agent?.score
  )
  const outbound25 = pillar(sb?.outbound || sb?.outreach, chs.outbound25, reportData?.scores?.outreach?.score)
  const interview25 = pillar(sb?.interview || sb?.interviews, chs.interview25, reportData?.scores?.interview?.score)

  const available = [resume25, linkedin25, outbound25, interview25].filter((v) => typeof v === 'number')
  const overallScore = available.length > 0
    ? Math.max(0, Math.min(100, Math.round((available.reduce((a, b) => a + b, 0) / (available.length * 25)) * 100)))
    : null

  return {
    resume25,
    linkedin25,
    outbound25,
    interview25,
    overallScore,
    provisional: available.length < 4,
    scoredPillars: available.length,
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

  const impactScore = typeof (grades.impact?.score ?? rawScores?.impactAndMetrics) === 'number'
    ? Math.round(grades.impact?.score ?? rawScores?.impactAndMetrics)
    : (pillars.resume25 === null ? null : Math.round((pillars.resume25 / 25) * 100))
  const atsScore = typeof (grades.ats_readability?.score ?? rawScores?.atsCompatibility) === 'number'
    ? Math.round(grades.ats_readability?.score ?? rawScores?.atsCompatibility)
    : null
  const kaMarket =
    reportData?.keywordAlignment?.marketMatchPct ??
    reportData?.resume_agent?.keywordAlignment?.marketMatchPct ??
    reportData?.resume_agent?.keywordAlignment?.matchPercent ??
    reportData?.resume_agent?.keywordAlignment?.matchPercentage
  const resolvedMarket = typeof kaMarket === 'number'
    ? kaMarket
    : (typeof rawScores?.marketAlignment === 'number' ? rawScores.marketAlignment : null)
  const marketScore = resolvedMarket === null ? null : Math.round(resolvedMarket)
  const positioningScore = typeof grades.positioning?.score === 'number'
    ? Math.round(grades.positioning.score)
    : (pillars.linkedin25 === null ? null : Math.round((pillars.linkedin25 / 25) * 100))
  const outreachScore = typeof reportData?.scores?.outreach?.score === 'number'
    ? Math.round(reportData.scores.outreach.score)
    : (pillars.outbound25 === null ? null : Math.round((pillars.outbound25 / 25) * 100))
  const interviewScore = typeof reportData?.scores?.interview?.score === 'number'
    ? Math.round(reportData.scores.interview.score)
    : (pillars.interview25 === null ? null : Math.round((pillars.interview25 / 25) * 100))

  const axes = [
    {
      key: 'impact',
      subject: 'Impact Metrics',
      label: 'Impact & Quantification',
      current: impactScore,
      target: impactScore === null ? null : Math.min(98, impactScore + 28),
      fullMark: 100,
      desc: 'Quantified CAR achievement density',
    },
    {
      key: 'ats',
      subject: 'ATS Safety',
      label: 'ATS Safety & Readability',
      current: atsScore,
      target: atsScore === null ? null : Math.min(100, atsScore + 10),
      fullMark: 100,
      desc: 'Layout, headers & parsing safety',
    },
    {
      key: 'market',
      subject: 'Market Match',
      label: 'Market Keyword Alignment',
      current: marketScore,
      target: marketScore === null ? null : Math.min(96, marketScore + 18),
      fullMark: 100,
      desc: 'Core stack & keyword alignment',
    },
    {
      key: 'positioning',
      subject: 'Positioning',
      label: 'Executive Role Positioning',
      current: positioningScore,
      target: positioningScore === null ? null : Math.min(95, positioningScore + 22),
      fullMark: 100,
      desc: 'Seniority specialization proof',
    },
    {
      key: 'outbound',
      subject: 'Outbound',
      label: 'Outbound & Referral Velocity',
      current: outreachScore,
      target: outreachScore === null ? null : Math.min(92, outreachScore + 38),
      fullMark: 100,
      desc: 'Recruiter networking velocity',
    },
    {
      key: 'interview',
      subject: 'Interview',
      label: 'Technical & Interview Loop',
      current: interviewScore,
      target: interviewScore === null ? null : Math.min(95, interviewScore + 32),
      fullMark: 100,
      desc: 'Screen-to-offer pass rate',
    },
  ]

  return {
    axes,
    overallScore: overall,
    impactScore,
    atsScore,
    marketScore,
    positioningScore,
    outreachScore,
    interviewScore,
  }
}

export default getCareerHealthAxes
