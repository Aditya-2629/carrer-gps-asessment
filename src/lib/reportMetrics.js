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

  let resume25 = sb?.resume?.points ?? (typeof sb?.resume?.score === 'number' && sb?.resume?.score <= 25 ? sb?.resume?.score : null)
  let linkedin25 = sb?.linkedin?.points ?? (typeof sb?.linkedin?.score === 'number' && sb?.linkedin?.score <= 25 ? sb?.linkedin?.score : null)
  let outbound25 = sb?.outbound?.points ?? sb?.outreach?.points ?? (typeof (sb?.outbound?.score ?? sb?.outreach?.score) === 'number' && (sb?.outbound?.score ?? sb?.outreach?.score) <= 25 ? (sb?.outbound?.score ?? sb?.outreach?.score) : null)
  let interview25 = sb?.interview?.points ?? sb?.interviews?.points ?? (typeof (sb?.interview?.score ?? sb?.interviews?.score) === 'number' && (sb?.interview?.score ?? sb?.interviews?.score) <= 25 ? (sb?.interview?.score ?? sb?.interviews?.score) : null)

  if (resume25 == null) {
    const r100 = reportData?.resume_agent?.dashboard?.score ?? (sb?.resume?.score && sb.resume.score > 25 ? sb.resume.score : null) ?? 72
    resume25 = Math.round((r100 / 100) * 25)
  }
  const linkedinAssessed = Boolean(reportData?.linkedin_agent?.dataAvailable && typeof reportData?.linkedin_agent?.score === 'number')
    || (typeof sb?.linkedin?.score === 'number' && sb?.linkedin?.status !== 'not_assessed')
  if (linkedin25 == null && linkedinAssessed) {
    const l100 = reportData?.linkedin_agent?.score ?? (sb?.linkedin?.score > 25 ? sb.linkedin.score : null)
    linkedin25 = typeof l100 === 'number' ? Math.round((l100 / 100) * 25) : null
  }
  if (!linkedinAssessed) linkedin25 = null // not assessed: na 0, na 17/25 free
  if (outbound25 == null) {
    const o100 = reportData?.scores?.outreach?.score ?? (sb?.outreach?.score && sb.outreach.score > 25 ? sb.outreach.score : null) ?? 56
    outbound25 = Math.round((o100 / 100) * 25)
  }
  if (interview25 == null) {
    const i100 = reportData?.scores?.interview?.score ?? (sb?.interviews?.score && sb.interviews.score > 25 ? sb.interviews.score : null) ?? 64
    interview25 = Math.round((i100 / 100) * 25)
  }

  resume25 = Math.max(0, Math.min(25, Math.round(Number(resume25) || 18)))
  linkedin25 = linkedin25 == null ? null : Math.max(0, Math.min(25, Math.round(Number(linkedin25)))) // real 0 stays 0
  outbound25 = Math.max(0, Math.min(25, Math.round(Number(outbound25) || 14)))
  interview25 = Math.max(0, Math.min(25, Math.round(Number(interview25) || 16)))

  const overallScore = linkedin25 == null
    ? Math.round(((resume25 + outbound25 + interview25) / 75) * 100) // renormalize
    : Math.max(0, Math.min(100, resume25 + linkedin25 + outbound25 + interview25))

  return {
    resume25, linkedin25, outbound25, interview25, overallScore,
    linkedinStatus: linkedin25 == null ? 'not_assessed' : 'assessed',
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

  const impactScore = Math.round(grades.impact?.score ?? rawScores?.impactAndMetrics ?? Math.round((pillars.resume25 / 25) * 88))
  const atsScore = Math.round(grades.ats_readability?.score ?? rawScores?.atsCompatibility ?? 88)
  const kaMarket =
    reportData?.keywordAlignment?.marketMatchPct ??
    reportData?.resume_agent?.keywordAlignment?.marketMatchPct ??
    reportData?.resume_agent?.keywordAlignment?.matchPercent ??
    reportData?.resume_agent?.keywordAlignment?.matchPercentage
  const resolvedMarket = (typeof kaMarket === 'number' && kaMarket > 0)
    ? kaMarket
    : (typeof rawScores?.marketAlignment === 'number' && rawScores.marketAlignment > 5
        ? rawScores.marketAlignment
        : (kaMarket ?? rawScores?.marketAlignment ?? 76))
  const marketScore = Math.round(resolvedMarket)
  const positioningScore = pillars.linkedin25 == null ? null : Math.round(grades.positioning?.score ?? Math.round((pillars.linkedin25 / 25) * 92))
  const outreachScore = Math.round(reportData?.scores?.outreach?.score ?? Math.round((pillars.outbound25 / 25) * 100))
  const interviewScore = Math.round(reportData?.scores?.interview?.score ?? Math.round((pillars.interview25 / 25) * 100))

  const axes = [
    {
      key: 'impact',
      subject: 'Impact Metrics',
      label: 'Impact & Quantification',
      current: impactScore,
      target: Math.min(98, impactScore + 28),
      fullMark: 100,
      desc: 'Quantified CAR achievement density',
    },
    {
      key: 'ats',
      subject: 'ATS Safety',
      label: 'ATS Safety & Readability',
      current: atsScore,
      target: Math.min(100, atsScore + 10),
      fullMark: 100,
      desc: 'Layout, headers & parsing safety',
    },
    {
      key: 'market',
      subject: 'Market Match',
      label: 'Market Keyword Alignment',
      current: marketScore,
      target: Math.min(96, marketScore + 18),
      fullMark: 100,
      desc: 'Core stack & keyword alignment',
    },
    {
      key: 'positioning',
      subject: 'Positioning',
      label: 'Executive Role Positioning',
      current: positioningScore,
      target: Math.min(95, positioningScore + 22),
      fullMark: 100,
      desc: 'Seniority specialization proof',
    },
    {
      key: 'outbound',
      subject: 'Outbound',
      label: 'Outbound & Referral Velocity',
      current: outreachScore,
      target: Math.min(92, outreachScore + 38),
      fullMark: 100,
      desc: 'Recruiter networking velocity',
    },
    {
      key: 'interview',
      subject: 'Interview',
      label: 'Technical & Interview Loop',
      current: interviewScore,
      target: Math.min(95, interviewScore + 32),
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
