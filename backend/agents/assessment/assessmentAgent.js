/**
 * Assessment Personalization Agent & V2 Scoring Engine
 *
 * Implements:
 *  - 100-Point Weighted Scoring Rubric (Resume 25, LinkedIn 15, Job Search 20, Networking 15, Hiring Funnel 20, Career Readiness 5)
 *  - 4-Tier Resume ↔ LinkedIn Consistency Classifier
 *  - 5-Phase Hiring Detection Engine & Confidence Engine
 *  - Root Cause Matrix & Prioritized Top Actions
 *  - External Context & SDLC Market Cycle Intelligence
 *  - Persona & Agent Directives (preserved for Maya, Liam, Atlas Coach)
 */

import { answerText } from '../../utils/assessmentFormatting.js'

// Round60: ['80']/true Number()/String() se asal funnel count/phase fake
// ban jaata tha — sirf asal number, saaf numeric string, asal string gine.
const n60 = (v) => (typeof v === 'number' && Number.isFinite(v) ? v
  : typeof v === 'string' && /^-?\d+(?:\.\d+)?$/.test(v.trim()) ? Number(v.trim()) : null)
const s60 = (v) => (typeof v === 'string' ? v : '')


export function cleanTargetRoleTitle(prefixIn, baseIn) {
  // Round49: object/true role "[object Object]"/"true" title banta tha.
  const prefix = typeof prefixIn === 'string' ? prefixIn : ''
  const baseRole = typeof baseIn === 'string' ? baseIn : ''
  if (!baseRole.trim() && !prefix.trim()) return 'Professional'
  if (!baseRole.trim()) return prefix.trim()
  if (!prefix.trim()) {
    return baseRole
      .replace(/^((?:senior|lead|principal|staff|junior|mid-level)\s+)(?:\1)+/i, '$1')
      .trim()
  }
  const clean = baseRole.replace(/^((?:senior|lead|principal|staff|junior|mid-level)\s+)+/i, '').trim()
  return `${prefix.trim()} ${clean}`.trim()
}

export function classifyConsistencyTier({ summary = {}, discrepancies = [], timelineMismatches = [], titleDrift = [] } = {}) {
  const highSev = summary.high ?? discrepancies.filter((d) => d.severity === 'high').length
  const medSev = summary.medium ?? discrepancies.filter((d) => d.severity === 'medium').length
  const timelineCount = summary.timelineMismatchesCount ?? timelineMismatches.length

  const hasMaterialEmployerMismatch = discrepancies.some((d) =>
    d.category === 'employer_mismatch' || (d.severity === 'high' && /employer|company/i.test(d.title || d.diagnosis))
  )
  const hasSignificantTimelineGap = timelineMismatches.some((m) => (m.gapMonths || m.monthsDiff || 0) > 3)

  if (hasMaterialEmployerMismatch || hasSignificantTimelineGap || highSev >= 2) {
    return {
      tier: 'Major Inconsistency',
      points: 0,
      maxPoints: 2,
      badge: 'Major Inconsistency',
      description: 'Material differences in employers, timelines (>3 months), or identity detected that could create recruiter concern.',
    }
  }

  if (highSev === 1 || medSev >= 2 || timelineCount >= 1) {
    return {
      tier: 'Potential Inconsistency',
      points: 1,
      maxPoints: 2,
      badge: 'Potential Inconsistency',
      description: 'Moderate differences in role details or minor timeline variance between resume and LinkedIn.',
    }
  }

  if (medSev === 1 || (summary.low ?? 0) > 0 || (titleDrift && titleDrift.length > 0)) {
    return {
      tier: 'Minor Differences',
      points: 1.5,
      maxPoints: 2,
      badge: 'Minor Differences',
      description: 'Normal title variations or equivalent wording (e.g. Senior Data Analyst vs Data Analyst, Full Stack vs Software Engineer).',
    }
  }

  return {
    tier: 'Strong Match',
    points: 2,
    maxPoints: 2,
    badge: 'Strong Match',
    description: 'High alignment across career history, job titles, and timeline between resume and LinkedIn profile.',
  }
}

// Shared range-safe numeric parser that prevents concatenating range digits (e.g. "30–60" -> 45, never 3060)
export function parseRangeOrNumber(val, fallback = 0) {
  if (val === null || val === undefined) return fallback
  if (typeof val === 'number') return Number.isFinite(val) && val >= 0 ? val : fallback
  // Round45: boolean/array/object fake number banta tha ([5]->5),
  // "1,200" -> 1 (comma par ruk jaata tha, candidate ke 1200 applications
  // funnel mein 1), "-5" -> 5. Sirf asal string, comma hata ke.
  if (typeof val !== 'string') return fallback
  const str = val.trim().replace(/,/g, '')
  if (/^-/.test(str)) return fallback
  // Handle range strings like "30–60", "10-25", "0–5" by taking the midpoint, NEVER concatenating digits!
  // Round45: decimal range "2.5-3.5" integer-match se 4 banta tha.
  const rangeMatch = str.match(/(\d+(?:\.\d+)?)\s*[–—-]\s*(\d+(?:\.\d+)?)/)
  if (rangeMatch) {
    const low = Number(rangeMatch[1])
    const high = Number(rangeMatch[2])
    return Math.round(((low + high) / 2) * 10) / 10
  }
  if (/^\d+(?:\.\d+)?e\d+$/i.test(str)) return Number(str) // Round45 "1e3" -> 1 tha
  const singleMatch = str.match(/(\d+(?:\.\d+)?)/)
  return singleMatch ? Number(singleMatch[1]) : fallback
}

// Decode HTML entities (handles &amp;, &Amp;, &lt;, &gt;, &quot;, &#39;, &apos;)
export function decodeHtmlEntities(str) {
  // Round74: array passthrough — caller .trim() par crash/fake answer.
  if (!str || typeof str !== 'string') return ''
  return str
    .replace(/&(?:amp|Amp);?/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
}

// Clean whole-word string truncation preventing sliced words like "human recrui..."
export function truncateAtWord(str, maxLen = 65) {
  if (!str || typeof str !== 'string') return ''
  const trimmed = str.trim()
  if (trimmed.length <= maxLen) return trimmed
  const truncated = trimmed.slice(0, maxLen)
  const lastSpace = truncated.lastIndexOf(' ')
  if (lastSpace > 0) {
    return `${truncated.slice(0, lastSpace).trim()}...`
  }
  return `${truncated}...`
}

// Helper: parse numbers from strings or quantitative objects
export function extractQuantMetric(val, fallbackNum = 0, defaultPeriod = 'month') {
  if (val === null || val === undefined) {
    return { rawNum: fallbackNum, period: defaultPeriod, perWeek: Math.round(fallbackNum / 4.33), perMonth: fallbackNum, label: `${fallbackNum}` }
  }
  if (typeof val === 'number') {
    if (!Number.isFinite(val) || val < 0) return { rawNum: fallbackNum, period: defaultPeriod, perWeek: Math.round(fallbackNum / 4.33), perMonth: fallbackNum, label: `${fallbackNum}` }
    return { rawNum: val, period: defaultPeriod, perWeek: defaultPeriod === 'week' ? val : Math.round(val / 4.33), perMonth: defaultPeriod === 'month' ? val : Math.round(val * 4.33), label: `${val} / ${defaultPeriod}` }
  }
  if (val && typeof val === 'object' && !Array.isArray(val)) {
    if (val.is_na || val.isNA || val.raw === 'N/A' || val.rawAnswer === 'N/A') {
      return { rawNum: 0, period: val.period || val.selectedPeriod || defaultPeriod, perWeek: 0, perMonth: 0, label: '0' }
    }
    const rawVal = val.raw ?? val.rawAnswer ?? val.value ?? val.normalizedPerMonth ?? val.normalizedPerWeek ?? ''
    const num = parseRangeOrNumber(rawVal, fallbackNum)
    const period = val.period === 'week' || val.period === 'month'
      ? val.period
      : val.selectedPeriod === 'week' || val.selectedPeriod === 'month'
      ? val.selectedPeriod
      : defaultPeriod
    const perWeek = n60(val.per_week) ?? n60(val.normalizedPerWeek) ?? (period === 'week' ? num : Math.round((num / 4.33) * 10) / 10)
    const perMonth = n60(val.per_month) ?? n60(val.normalizedPerMonth) ?? (period === 'month' ? num : Math.round(num * 4.33))
    return {
      rawNum: isNaN(num) ? fallbackNum : num,
      period,
      perWeek: isNaN(perWeek) ? 0 : perWeek,
      perMonth: isNaN(perMonth) ? 0 : perMonth,
      label: `${isNaN(num) ? fallbackNum : num} per ${period}`,
    }
  }
  const parsed = parseRangeOrNumber(val, fallbackNum)
  const period = /week/i.test(String(val)) ? 'week' : /month/i.test(String(val)) ? 'month' : defaultPeriod
  return {
    rawNum: parsed,
    period,
    perWeek: period === 'week' ? parsed : Math.round((parsed / 4.33) * 10) / 10,
    perMonth: period === 'month' ? parsed : Math.round(parsed * 4.33),
    label: `${parsed} per ${period}`,
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. 100-Point Weighted Scoring Rubric Engine
// ─────────────────────────────────────────────────────────────────────────────

export function computeCareerGpsScore({
  answers = {},
  resumeAgent = null,
  linkedinAgent = null,
  semanticProfile = null,
} = {}) {
  const ans = { ...answers }

  // ── Pillar 1: Resume & ATS Integrity (Max 25 pts, Weight: 25%) ──
  // Score na ho to invented 68 nahi: pillar not_assessed, GPS
  // measured pillars par renormalize hoga (neeche).
  const resumeScoreRaw = resumeAgent?.dashboard?.score ?? resumeAgent?.score ?? null
  const resumeAssessed = typeof resumeScoreRaw === 'number' && Number.isFinite(resumeScoreRaw)
  const resumeScore100 = resumeAssessed ? resumeScoreRaw : 0
  const resumeEarned = resumeAssessed ? Math.min(25, Math.max(0, Math.round((resumeScore100 / 100) * 25))) : null
  const resumeRatio = resumeScore100 / 100

  const resumeChecks = [
    { name: 'Target-role alignment', max: 4, points: Math.round(4 * resumeRatio * 10) / 10 },
    { name: 'Recent & relevant experience', max: 3, points: Math.round(3 * resumeRatio * 10) / 10 },
    { name: 'Achievements & measurable impact', max: 4, points: Math.round(4 * resumeRatio * 10) / 10 },
    { name: 'Career timeline consistency', max: 3, points: Math.round(3 * resumeRatio * 10) / 10 },
    { name: 'Job-title consistency', max: 2, points: Math.round(2 * resumeRatio * 10) / 10 },
    { name: 'Relevant skills', max: 2, points: Math.round(2 * resumeRatio * 10) / 10 },
    { name: 'Repetitive / weak content', max: 2, points: Math.round(2 * resumeRatio * 10) / 10 },
    { name: 'Excessive AI / buzzwords', max: 1, points: Math.round(1 * resumeRatio * 10) / 10 },
    { name: 'Formatting & readability', max: 1, points: Math.round(1 * resumeRatio * 10) / 10 },
    { name: 'White space & layout', max: 1, points: Math.round(1 * resumeRatio * 10) / 10 },
    { name: 'Section completeness', max: 1, points: Math.round(1 * resumeRatio * 10) / 10 },
    { name: 'Overall resume relevance', max: 1, points: Math.round(1 * resumeRatio * 10) / 10 },
  ]

  // ── Pillar 2: LinkedIn & Cross-Channel Consistency (Max 25 pts, Weight: 25%) ──
  // Profile assess na hua ho to invented 65 kabhi nahi (28 Dec:
  // URL diya, scrape fail, phir bhi andar 65 chal raha tha).
  const liAssessed = linkedinAgent?.dataAvailable === true
    && typeof linkedinAgent?.score === 'number' && Number.isFinite(linkedinAgent.score)
  const liScore100 = liAssessed ? linkedinAgent.score : 0
  const liBasePts = Math.round((liScore100 / 100) * 20) // Scaled to 20 pts

  // Resume ↔ LinkedIn consistency (up to 5 pts)
  const crossSummary = linkedinAgent?.discrepanciesAnalysis?.summary || {}
  const consistencyClassifier = classifyConsistencyTier({
    summary: crossSummary,
    discrepancies: linkedinAgent?.discrepancies || [],
    timelineMismatches: linkedinAgent?.discrepanciesAnalysis?.timelineMismatches || [],
    titleDrift: linkedinAgent?.discrepanciesAnalysis?.titleDrift || [],
  })
  const rawConsistencyPts = consistencyClassifier.points ?? 1.5 // 0 to 2
  const consistencyPts = liAssessed
    ? Math.min(5, Math.max(0, Math.round((rawConsistencyPts / 2) * 5 * 10) / 10)) : null
  const liEarned = liAssessed
    ? Math.min(25, Math.max(0, Math.round(liBasePts + consistencyPts))) : null
  const liRatio = liScore100 / 100

  const liCheck = (name, max, pts) => liAssessed
    ? { name, max, points: pts, status: 'measured' }
    : { name, max, points: null, status: 'not_assessed' }
  const liChecks = [
    liCheck('Headline & positioning', 4, Math.min(4, Math.round(4 * liRatio * 10) / 10)),
    liCheck('About section', 4, Math.min(4, Math.round(4 * liRatio * 10) / 10)),
    liCheck('Experience quality', 4, Math.min(4, Math.round(4 * liRatio * 10) / 10)),
    liCheck('Target-role alignment', 3, Math.min(3, Math.round(3 * liRatio * 10) / 10)),
    liCheck('Skills & expertise', 3, Math.min(3, Math.round(3 * liRatio * 10) / 10)),
    liCheck('Profile completeness', 2, Math.min(2, Math.round(2 * liRatio * 10) / 10)),
    liCheck('Resume ↔ LinkedIn consistency', 5, consistencyPts),
  ]

  // ── Pillar 3: Outreach & Pipeline Sourcing Velocity (Max 25 pts, Weight: 25%) ──
  const matchPctList = Array.isArray(ans.targetedMatchPct)
    ? ans.targetedMatchPct
    : [String(ans.targetedMatchPct || '')]
  let targetedAppPts = 3
  if (matchPctList.some((m) => /80%|Highly/i.test(m))) targetedAppPts = 6
  else if (matchPctList.some((m) => /50%|Moderately/i.test(m))) targetedAppPts = 4.5
  else if (matchPctList.some((m) => /20%|Broad/i.test(m))) targetedAppPts = 3
  else if (matchPctList.some((m) => /Under/i.test(m))) targetedAppPts = 1.5

  const methods = Array.isArray(ans.searchMethods) ? ans.searchMethods : [String(ans.searchMethods || '')]
  const hasDirectAts = methods.some((m) => /Career Pages|Direct ATS/i.test(m))
  const hasReferrals = methods.some((m) => /Referral/i.test(m))
  const hasDirectOutreach = methods.some((m) => /Recruiter|Hiring Manager Outreach/i.test(m))
  const hasOnlyJobBoards = methods.length === 1 && /Easy Apply|Job Boards/i.test(methods[0])

  let channelMixPts = 4
  if (hasDirectAts && (hasReferrals || hasDirectOutreach)) channelMixPts = 8
  else if (hasDirectAts || hasReferrals || hasDirectOutreach) channelMixPts = 6
  else if (hasOnlyJobBoards) channelMixPts = 2

  const outreachRaw = extractQuantMetric(ans.outreach, 5, 'week').rawNum
  let outreachVolPts = 1
  if (outreachRaw >= 25) outreachVolPts = 6
  else if (outreachRaw >= 15) outreachVolPts = 5
  else if (outreachRaw >= 5) outreachVolPts = 4
  else if (outreachRaw > 0) outreachVolPts = 2.5

  const refStr = String(ans.referralsMonth || '')
  let referralPts = 1
  if (/10\+/i.test(refStr)) referralPts = 5
  else if (/4[–-]10/i.test(refStr)) referralPts = 4
  else if (/1[–-]3/i.test(refStr)) referralPts = 2.5

  const outreachEarned = Math.min(25, Math.max(0, Math.round(targetedAppPts + channelMixPts + outreachVolPts + referralPts)))

  const jobSearchChecks = [
    { name: 'Targeted application percentage', max: 6, points: targetedAppPts },
    { name: 'Channel distribution mix', max: 8, points: channelMixPts },
    { name: 'Weekly outreach volume', max: 6, points: outreachVolPts },
    { name: 'Referral frequency', max: 5, points: referralPts },
  ]
  const networkingChecks = jobSearchChecks

  // ── Pillar 4: Interview Defense & Funnel Conversion (Max 25 pts, Weight: 25%) ──
  const rawApps30d = extractQuantMetric(ans.apps30d ?? (ans.appsWeek ? ans.appsWeek * 4.33 : null), 30, 'month').rawNum
  const f90 = (ans.funnel90d && typeof ans.funnel90d === 'object') ? ans.funnel90d : {}

  const screens = parseRangeOrNumber(ans.recruiterScreens ?? f90.recruiterScreens ?? ans.humanScreen ?? f90.screens ?? ans.screens ?? ans.interviews ?? 0)
  const techs = parseRangeOrNumber(f90.technicalRounds ?? f90.technicals ?? ans.technicalRounds ?? 0)
  const finals = parseRangeOrNumber(f90.finalRounds ?? f90.finals ?? ans.finalRounds ?? 0)
  const offers = parseRangeOrNumber(f90.offers ?? ans.offers ?? 0)

  const appToScreenRate = rawApps30d > 0 ? (screens / rawApps30d) * 100 : 0
  let appToScreenPts = 1.5
  if (appToScreenRate >= 8) appToScreenPts = 7
  else if (appToScreenRate >= 4) appToScreenPts = 5.5
  else if (appToScreenRate >= 2) appToScreenPts = 4
  else if (screens >= 1) appToScreenPts = 2.5

  const screenToTechRate = screens > 0 ? (techs / screens) * 100 : 0
  let screenToTechPts = screens > 0 ? (screenToTechRate >= 50 ? 6 : screenToTechRate >= 25 ? 4.5 : (techs >= 1 ? 3 : 1.5)) : (techs >= 1 ? 3 : 2)

  const techToFinalRate = techs > 0 ? (finals / techs) * 100 : 0
  let techToFinalPts = techs > 0 ? (techToFinalRate >= 40 ? 6 : techToFinalRate >= 20 ? 4.5 : (finals >= 1 ? 3 : 1.5)) : (finals >= 1 ? 3 : 2)

  let finalToOfferPts = offers >= 1 ? 6 : (finals >= 1 ? 3.5 : 2)

  const interviewEarned = Math.min(25, Math.max(0, Math.round(appToScreenPts + screenToTechPts + techToFinalPts + finalToOfferPts)))

  const hiringFunnelChecks = [
    { name: 'App-to-Screen callback rate', max: 7, points: appToScreenPts },
    { name: 'Screen-to-Tech conversion', max: 6, points: screenToTechPts },
    { name: 'Tech-to-Final conversion', max: 6, points: techToFinalPts },
    { name: 'Final-to-Offer closing rate', max: 6, points: finalToOfferPts },
  ]

  // ── Area 6: Career Readiness (Preserved for backward compatibility) ──
  const alreadyTried = Array.isArray(ans.alreadyTried) ? ans.alreadyTried : [String(ans.alreadyTried || '')]
  const hasClarity = Boolean(ans.opportunityType && ans.targetRole)
  const careerReadinessChecks = [
    { name: 'Career clarity', max: 1, points: hasClarity ? 1 : 0.5 },
    { name: 'Understanding target role', max: 1, points: ans.targetRole ? 1 : 0.5 },
    { name: 'Skill development', max: 1, points: alreadyTried.length >= 1 ? 1 : 0.5 },
    { name: 'Interview preparation', max: 1, points: alreadyTried.some((t) => /mock|LeetCode/i.test(t)) ? 1 : 0.5 },
    { name: 'Willingness to change strategy', max: 1, points: 1 },
  ]
  const careerReadinessEarned = Math.min(5, Math.round(careerReadinessChecks.reduce((a, c) => a + c.points, 0)))

  // Total GPS Score: measured pillars par renormalize; not_assessed
  // pillar invented points nahi dega. Coverage saath jaata hai.
  const _pillarPts = [resumeEarned, liEarned, outreachEarned, interviewEarned]
  const _measuredPts = _pillarPts.filter((v) => v != null)
  const gpsCoverage = _measuredPts.length / 4
  const gps_score = _measuredPts.length
    ? Math.min(100, Math.max(0, Math.round(
        (_measuredPts.reduce((a, b) => a + b, 0) / (_measuredPts.length * 25)) * 100)))
    : null

  const grade = gps_score == null ? null : gps_score >= 85 ? 'A' : gps_score >= 70 ? 'B' : gps_score >= 55 ? 'C' : 'D'
  const gradeLabel = gps_score == null ? 'Not Assessed' : gps_score >= 85 ? 'Excellent' : gps_score >= 70 ? 'Good' : gps_score >= 55 ? 'Needs Optimization' : 'Critical Focus Required'

  // Four Balanced Pillars (25% Each)
  const four_pillars = {
    resume: {
      score: resumeAssessed ? Math.round((resumeEarned / 25) * 100) : null,
      assessed: resumeAssessed,
      points: resumeEarned,
      maxPoints: 25,
      weight: '25%',
      title: 'Resume & ATS Integrity',
    },
    linkedin: {
      score: liAssessed ? Math.round((liEarned / 25) * 100) : null,
      assessed: liAssessed,
      reason: liAssessed ? null : (linkedinAgent?.reason || 'not_provided'),
      points: liEarned,
      maxPoints: 25,
      weight: '25%',
      title: 'LinkedIn & Cross-Channel Consistency',
      consistencyTier: liAssessed ? consistencyClassifier.tier : null,
      consistencyDetails: liAssessed ? consistencyClassifier : null,
    },
    outreach: {
      score: Math.round((outreachEarned / 25) * 100),
      points: outreachEarned,
      maxPoints: 25,
      weight: '25%',
      title: 'Outreach & Pipeline Sourcing Velocity',
    },
    interviews: {
      score: Math.round((interviewEarned / 25) * 100),
      points: interviewEarned,
      maxPoints: 25,
      weight: '25%',
      title: 'Interview Defense & Funnel Conversion',
    },
  }

  return {
    gps_score,
    gpsCoverage,
    pillarsMeasured: _measuredPts.length,
    grade,
    gradeLabel,
    four_pillars,
    areas: {
      resume: {
        points: resumeEarned,
        assessed: resumeAssessed,
        maxPoints: 25,
        percentage: resumeAssessed ? Math.round((resumeEarned / 25) * 100) : null,
        title: 'Resume & Career Documents',
        checks: resumeChecks,
      },
      linkedin: {
        points: liAssessed ? Math.round((liEarned / 25) * 15) : null,
        assessed: liAssessed,
        maxPoints: 15,
        percentage: liAssessed ? Math.round((liEarned / 25) * 100) : null,
        title: 'LinkedIn & Professional Brand',
        consistencyTier: liAssessed ? consistencyClassifier.tier : null,
        consistencyDetails: liAssessed ? consistencyClassifier : null,
        checks: liChecks,
      },
      jobSearch: {
        points: Math.round((outreachEarned / 25) * 20),
        maxPoints: 20,
        percentage: Math.round((outreachEarned / 25) * 100),
        title: 'Job Search & Application Strategy',
        checks: jobSearchChecks,
      },
      networking: {
        points: Math.round((outreachEarned / 25) * 15),
        maxPoints: 15,
        percentage: Math.round((outreachEarned / 25) * 100),
        title: 'Networking & Referral Velocity',
        checks: networkingChecks,
      },
      hiringFunnel: {
        points: Math.round((interviewEarned / 25) * 20),
        maxPoints: 20,
        percentage: Math.round((interviewEarned / 25) * 100),
        title: 'Interview & Hiring Funnel',
        checks: hiringFunnelChecks,
      },
      careerReadiness: {
        points: careerReadinessEarned,
        maxPoints: 5,
        percentage: Math.round((careerReadinessEarned / 5) * 100),
        title: 'Career Readiness & Execution',
        checks: careerReadinessChecks,
      },
    },
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. Configurable Six-Phase Detection Engine (Yash's Framework)
// ─────────────────────────────────────────────────────────────────────────────

export const PHASE_THRESHOLDS = {
  minApps30dForActiveSearch: 8,        // Below this -> Phase 6 (Readiness) or Provisional
  minResumeScoreForReadiness: 50,      // Below this with low apps -> Phase 6
  phase1MaxScreens30d: 10,             // < 10 screening calls + assessments + AI interviews in 30d -> Phase 1
  phase2MinScreens30d: 3,              // Opportunity gate to evaluate Phase 2 (or >= 6 in 90d)
  phase2MaxTechRounds30d: 5,           // < 5 technical rounds in 30d despite screens -> Phase 2
  phase3MinTechRounds30d: 2,           // Opportunity gate to evaluate Phase 3 (or >= 3 in 90d)
  phase3MaxFinalRounds30d: 3,          // < 3 final rounds in 30d despite tech rounds -> Phase 3
  phase4MinFinalRounds30d: 3,          // >= 3 final rounds (or >= 2 in 30d / >= 3 in 90d) with 0 offers -> Phase 4
}

export const HIRING_PHASES = {
  1: {
    id: 1,
    name: 'Application → Screening',
    shortName: 'Top of Funnel',
    stuckDescription: 'Submitting applications consistently, but receiving almost no recruiter screening calls or assessments.',
    metricGoal: 'Achieve >5% application-to-screen callback conversion.',
  },
  2: {
    id: 2,
    name: 'Screening / Assessment → Technical',
    shortName: 'Recruiter Screen Stage',
    stuckDescription: 'Getting recruiter calls or automated assessments, but not reaching live technical rounds.',
    metricGoal: 'Convert >50% of recruiter screens into hiring manager/tech rounds.',
  },
  3: {
    id: 3,
    name: 'Technical → Final Round',
    shortName: 'Technical Gate',
    stuckDescription: 'Passing screens, but dropping off in live coding, system design, or technical assessments.',
    metricGoal: 'Pass >40% of technical rounds to reach final onsite panels.',
  },
  4: {
    id: 4,
    name: 'Final Round → Offer',
    shortName: 'Final Decision Gate',
    stuckDescription: 'Reaching final managerial/onsite rounds, but not converting them into formal offers.',
    metricGoal: 'Convert final interview rounds into competitive formal written offers.',
  },
  5: {
    id: 5,
    name: 'Offer → Joining',
    shortName: 'Offer & Onboarding Gate',
    stuckDescription: 'Offer received, but onboarding, background verification, or joining is delayed or blocked.',
    metricGoal: 'Clear background verification and finalize onboarding smoothly.',
  },
  6: {
    id: 6,
    name: 'Resume → Application Readiness',
    shortName: 'Readiness & Asset Prep',
    stuckDescription: 'Not yet applying consistently (<8 apps/month) or core assets need baseline calibration before market launch.',
    metricGoal: 'Complete asset audit and build daily application habit (10–15 apps/week).',
  },
}

export function detectHiringPhase({ answers = {}, resumeAgent = null, linkedinAgent = null } = {}) {
  const ans = { ...answers }

  // 1. Funnel Metric Normalization (30-Day Pace & 90-Day Totals)
  // Questionnaire gives applications90d (band estimate); derive the
  // 30-day pace from it when apps30d/appsWeek are absent, otherwise a
  // 4,000-application candidate read as 0 apps/month -> Phase 6.
  const apps90dRaw = n60(ans.funnel90d?.applications90d ?? ans.applications90d) ?? 0
  const apps90d = apps90dRaw > 0 ? apps90dRaw : 0
  const apps30d = extractQuantMetric(ans.apps30d ?? (ans.appsWeek ? ans.appsWeek * 4.33 : (apps90d ? Math.round(apps90d / 3) : null)), 0, 'month').rawNum
  const clean = (v) => { const n = n60(v); return n != null && n > 0 ? n : 0 }
  const recruiterScreens = clean(ans.recruiterScreens ?? ans.funnel90d?.recruiterScreens ?? ans.humanScreen ?? ans.funnel90d?.screens ?? ans.screens ?? ans.interviews ?? 0)
  const assessments = clean(ans.funnel90d?.assessments ?? ans.assessments ?? ans.oas ?? ans.oa ?? 0)
  const aiInterviews = clean(ans.funnel90d?.aiInterviews ?? ans.aiInterviews ?? 0)

  // Screening volume = recruiter calls + assessments + AI interviews,
  // same definition as the 90-day engine (36-rule) and the threshold
  // comment above; recruiter-only made 40 assessments read as Phase 6.
  const totalScreens = recruiterScreens + assessments + aiInterviews
  const screens90d = totalScreens
  const screens30d = Math.max(Math.round(screens90d / 3), clean(ans.screens30d))

  const techs90d = clean(ans.funnel90d?.technicalRounds ?? ans.funnel90d?.technicals ?? ans.funnel90d?.techs ?? ans.technicalRounds ?? ans.technical ?? 0)
  const techs30d = Math.max(Math.round(techs90d / 3), clean(ans.technicalRounds30d ?? ans.techs30d))

  const finals90d = clean(ans.funnel90d?.finalRounds ?? ans.funnel90d?.finals ?? ans.finalRounds ?? ans.finals ?? 0)
  const finals30d = Math.max(Math.round(finals90d / 3), clean(ans.finalRounds30d ?? ans.finals30d))

  const offers90d = clean(ans.funnel90d?.offers ?? ans.offers ?? 0)
  const joiningStatus = (s60(ans.funnel90d?.joiningStatus) || s60(ans.joiningStatus)).trim()

  const resumeScore = resumeAgent?.dashboard?.score ?? 68
  const dropOffStage = s60(ans.DropOffStage).toLowerCase()
  const phaseMatch = dropOffStage.match(/phase\s*(\d)/i)
  const selfReportedPhase = phaseMatch ? Number(phaseMatch[1]) : null

  let detectedPhaseId = 1
  let detectionSource = 'observed_funnel'

  // 2. Detection Priority Rule:
  // Gate 1: Offer / Onboarding Gate (Phase 5)
  if (offers90d >= 1 && (joiningStatus.toLowerCase().includes('delayed') || joiningStatus.toLowerCase().includes('blocked') || selfReportedPhase === 5 || dropOffStage.includes('offer') || dropOffStage.includes('joining') || finals90d >= 1)) {
    detectedPhaseId = 5
  }
  // Gate 2: Final Round -> Offer (Phase 4): If finalRounds >= 1 and offers === 0
  else if ((finals90d >= 1 || finals30d >= 1) && offers90d === 0) {
    detectedPhaseId = 4
  }
  // Gate 3: Screening -> Technical Round Choke Point (Phase 2): High screens (>=4) but low technical conversion (<=20%)
  else if (totalScreens >= 4 && techs90d <= 1 && (techs90d / totalScreens) <= 0.2) {
    detectedPhaseId = 2
  }
  // Gate 4: Technical -> Final Round (Phase 3): If technicalRounds >= 1 and finalRounds === 0
  else if (techs90d >= 1 || techs30d >= 1) {
    detectedPhaseId = 3
  }
  // Gate 5: Screening -> Technical Round (Phase 2): If totalScreens >= 3 and technicalRounds < 1
  else if (totalScreens >= 3 || screens30d >= 2) {
    detectedPhaseId = 2
  }
  // Gate 5: Application -> Screening (Phase 1): Only if totalScreens < 3 and apps >= 10
  else if (apps30d >= 10 && totalScreens < 3) {
    detectedPhaseId = 1
  }
  // Gate 6: Resume -> Application Readiness (Phase 6): Low applications (<10) & 0 screens
  else if (apps30d < 10 && totalScreens === 0) {
    detectedPhaseId = 6
  }
  // Fallback to Self-Reported Phase if observed funnel had no volume
  else if (selfReportedPhase) {
    detectionSource = 'self_reported'
    detectedPhaseId = selfReportedPhase
  }
  else {
    detectedPhaseId = 1
  }

  // 3. Provisional & Confidence Logic
  let confidence = 'Medium'
  let isProvisional = false
  let provisionalLabel = null

  if (apps30d < 5 && screens90d === 0 && techs90d === 0) {
    isProvisional = true
    confidence = 'Low'
    provisionalLabel = 'Provisional Diagnosis (Insufficient 30-Day Funnel Volume)'
  } else if (apps30d >= 20 || screens90d >= 5) {
    confidence = 'High'
  } else if (apps30d >= 5) {
    confidence = 'Medium'
  } else {
    confidence = 'Low'
  }

  // Phase 4 Confidence Calibration: require multiple verified final rounds for high statistical certainty
  if (detectedPhaseId === 4 && finals90d < 2) {
    confidence = finals90d === 0 ? 'Preliminary' : 'Moderate'
  }

  const phaseMeta = HIRING_PHASES[detectedPhaseId] || HIRING_PHASES[1]

  return {
    id: detectedPhaseId,
    name: phaseMeta.name,
    shortName: phaseMeta.shortName,
    stuckDescription: phaseMeta.stuckDescription,
    metricGoal: phaseMeta.metricGoal,
    confidence,
    isProvisional,
    provisionalLabel,
    detectionSource,
    funnelSummary: {
      applications30d: apps30d,
      applications90d: apps90d || (apps30d * 3),
      recruiterScreens,
      assessments,
      aiInterviews,
      screens90d,
      screens30d,
      technicalRounds: techs90d,
      finalRounds: finals90d,
      offers: offers90d,
      joiningStatus: joiningStatus || 'No Offer Yet',
    },
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. Root Cause Matrix & Action Mapping (6-Phase Library)
// ─────────────────────────────────────────────────────────────────────────────

export function synthesizeRootCauseAndActions({
  phase,
  scores,
  answers = {},
  resumeAgent = null,
  linkedinAgent = null,
  seniorityTier = 'Mid-Level',
} = {}) {
  const ans = { ...answers }
  // Questionnaire audit 27 Dec: biggestChallenge is often only 'Other'
  // (the frontend synced the selected value, not the note) — the real
  // answer is frustration.note. That is what goes into the evidence.
  const statedChallenge = answerText(ans.frustration)
    || (ans.biggestChallenge && ans.biggestChallenge !== 'Other' ? answerText(ans.biggestChallenge) : '')
  if (statedChallenge) ans.biggestChallenge = statedChallenge
  const areas = scores?.areas || {}

  // Find strongest area by percentage
  let strongestAreaKey = 'resume'
  let maxPct = -1
  for (const [key, area] of Object.entries(areas)) {
    if (area.percentage > maxPct) {
      maxPct = area.percentage
      strongestAreaKey = key
    }
  }
  const strongestArea = `${areas[strongestAreaKey]?.title || 'Resume'} (${areas[strongestAreaKey]?.points || 0}/${areas[strongestAreaKey]?.maxPoints || 0})`

  const parseNum = (v) => {
    if (v == null) return 0
    if (typeof v === 'number') return v
    if (v && typeof v === 'object' && !Array.isArray(v)) return n60(v.raw) ?? n60(v.value) ?? 0
    if (typeof v !== 'string') return 0
    const m = v.match(/\d+/)
    return m ? Number(m[0]) : 0
  }

  const rawApps30 = parseNum(ans.apps30d) || (parseNum(ans.appsWeek) * 4) || 0
  const rawApps90 = parseNum(ans.applications90d) || parseNum(ans.funnel90d?.applications90d) || (rawApps30 * 3) || 0
  const rawScreens90 = parseNum(ans.recruiterScreens) || parseNum(ans.funnel90d?.recruiterScreens) || parseNum(ans.screens) || parseNum(ans.interviews) || 0
  const rawFinals90 = parseNum(ans.finalRounds) || parseNum(ans.funnel90d?.finalRounds) || parseNum(ans.finals) || parseNum(ans.funnel90d?.finals) || 0
  const rawTechs90 = parseNum(ans.technicalRounds) || parseNum(ans.funnel90d?.technicalRounds) || parseNum(ans.technical) || 0
  const appToScreenRate = rawApps90 > 0 ? ((rawScreens90 / rawApps90) * 100) : 0

  // Select Primary Bottleneck & Secondary Problem based on Phase (1–6)
  // Progressive disclosure: Primary bottleneck reflects SYSTEMIC FUNNEL LEAKS, independent of line-by-line resume audits.
  let primary_bottleneck = {
    title: 'Top-of-Page ATS Keyword Alignment & Metric Gaps',
    category: 'ats_readability',
    whyItMatters: 'Recruiters scan applications in under 10 seconds. Missing metrics and generic task bullets cause automated screening drops before humans review.',
    evidence: rawApps90 > 0
      ? `Candidate submitted ${rawApps90} applications yielding ${rawScreens90} recruiter screening calls (${appToScreenRate.toFixed(1)}% conversion rate), indicating top-of-funnel ATS keyword filtering.`
      : (ans.DropOffStage ? `Application pipeline stalling at stage: "${ans.DropOffStage}".` : 'Outbound application pipeline has low volume (<15 submissions) with 0 recruiter screening callbacks.'),
  }

  let secondary_problem = {
    title: 'Low Direct Recruiter & Referral Outreach Volume',
    category: 'networking',
    description: 'Pipeline relies excessively on public Easy Apply job boards rather than direct hiring manager outreach or employee introductions.',
  }

  let next_best_action = 'Rewrite your top 5 resume achievement bullets with hard numbers and business impact metrics.'

  const isHighVolumeLowCallback = phase.id === 1 && rawFinals90 === 0 && rawTechs90 === 0 && (rawApps90 >= 250 || rawApps30 >= 70) && (rawScreens90 <= 3 || (rawScreens90 / Math.max(1, rawApps90)) < 0.01)

  if (isHighVolumeLowCallback) {
    primary_bottleneck = {
      title: 'High-Volume Portal Black Hole (ATS Keyword & Targeting Mismatch)',
      category: 'ats_readability',
      whyItMatters: 'Submitting hundreds of applications with near-zero callbacks (<1%) confirms applications are disappearing in ATS portal filters or untargeted keyword rejection.',
      evidence: `Candidate submitted ${rawApps90 || rawApps30}+ applications with fewer than ${Math.max(1, rawScreens90)} screening calls (<1% conversion rate).`,
    }
    secondary_problem = {
      title: 'Over-Reliance on High-Competition Portals Without Referral Outreach',
      category: 'job_search',
      description: 'Applying broadly on high-competition public job boards without direct hiring manager outreach or targeted ATS customization.',
    }
    next_best_action = 'Pause cold portal blasts; align resume bullets with exact job description keywords and initiate 5-to-1 targeted outreach to hiring managers.'
  } else if (phase.id === 6) {
    primary_bottleneck = {
      title: 'Incomplete / Unquantified Resume & Application Momentum Gaps',
      category: 'readiness',
      whyItMatters: 'Before scaling application volume, core documents and daily search rhythm must be established to avoid burning target employer opportunities.',
      evidence: ans.DropOffStage || 'Candidate submits fewer than 8 applications/month or is just beginning active search.',
    }
    secondary_problem = {
      title: 'Inconsistent Weekly Application Volume (<8 Applications / Month)',
      category: 'execution',
      description: 'Without a predictable daily outbound schedule, pipeline feedback loops cannot calibrate.',
    }
    next_best_action = 'Audit and calibrate your top 5 resume bullets to STAR format and commit to submitting 10 targeted applications per week.'
  } else if (phase.id === 1) {
      primary_bottleneck = {
        title: 'ATS Keyword & Role-Level Mismatch on Top-of-Funnel Submissions',
        category: 'resume_impact',
        whyItMatters: 'With applications submitting but almost no recruiter callbacks, the document is getting dropped in ATS filters or the recruiter 6-second scan.',
        evidence: rawApps90 > 0
          ? `Submitted ${rawApps90} applications yielding ${rawScreens90} callbacks (${appToScreenRate.toFixed(1)}% conversion rate); top-of-funnel conversion requires exact job description keyword calibration.`
          : (ans.biggestChallenge || 'Candidate reports submitting regular applications but experiencing automated ATS rejections before human screening.'),
      }
      secondary_problem = {
        title: 'Over-Reliance on LinkedIn Easy Apply Without Direct ATS & Referral Outreach',
        category: 'job_search',
        description: 'Applying broadly on high-competition public job boards without direct career page submissions lowers callback probability.',
      }
      next_best_action = 'Diversify application volume to direct company ATS portals and send 15 personalized recruiter messages per week.'
  } else if (phase.id === 2) {
    primary_bottleneck = {
      title: 'Recruiter Screen Elevator Pitch & Technical Assessment Drop-off',
      category: 'screening_delivery',
      whyItMatters: 'Recruiter screens verify communication, technical summary clarity, and compensation alignment. Failing to convert calls means the live elevator pitch is stalling.',
      evidence: ans.biggestChallenge || 'Candidate reports receiving initial recruiter screens/assessments but struggling to advance to live technical rounds.',
    }
    secondary_problem = {
      title: 'Unclear Project Responsibility Framing on 15-Minute Recruiter Screens',
      category: 'communication',
      description: 'Stumbling on past project architecture or verbal ownership creates hesitation with talent acquisition screeners.',
    }
    next_best_action = 'Script and drill your crisp 60-second verbal project pitch and practice timed coding OA tests.'
  } else if (phase.id === 3) {
    primary_bottleneck = {
      title: 'Inability to Explain Project Architecture & Live Coding Execution',
      category: 'technical_execution',
      whyItMatters: 'You are advancing through recruiter screens but stalling at live coding, SQL, or system design rounds. Technical panels require structured trade-off reasoning.',
      evidence: ans.biggestChallenge || 'Candidate drops off during technical assessments or live problem-solving rounds.',
    }
    secondary_problem = {
      title: 'Low Verbal Confidence & Lack of Structured Trade-off Storytelling',
      category: 'technical_depth',
      description: 'Answering questions technically without articulating "Why this tool?" vs alternative approaches weakens senior impressions.',
    }
    next_best_action = 'Conduct 3 live timed mock technical interviews focusing on system design trade-offs and live coding.'
  } else if (phase.id === 4) {
    const candidateRole = ans.targetRole || 'Software Professional'
    const challengeText = ans.biggestChallenge ? ` (${truncateAtWord(ans.biggestChallenge, 65)})` : ''
    const isVerifiedFinalRound = rawFinals90 >= 2
    primary_bottleneck = {
      title: isVerifiedFinalRound
        ? `Final-Round Offer Conversion & Executive Alignment${challengeText}`
        : `Preliminary Technical Foundation & Pipeline Expansion${challengeText}`,
      category: isVerifiedFinalRound ? 'closing_conversion' : 'pipeline_expansion',
      whyItMatters: isVerifiedFinalRound
        ? `Reaching final rounds for ${candidateRole} confirms verified technical capabilities. Converting at the final decision gate requires aligning on leadership presence, cultural fit, and strategic project vision.`
        : `With limited final-round sample size, your primary bottleneck is expanding technical conversion volume and securing multiple parallel final rounds for ${candidateRole}.`,
      evidence: ans.biggestChallenge || answerText(ans.frustration) || (isVerifiedFinalRound
        ? `Candidate completed ${rawFinals90} final interview rounds but has not yet converted to a formal written offer.`
        : `Candidate has limited final-round volume (${rawFinals90} recorded); pipeline expansion is required before assessing closing friction.`),
    }

    if (ans.visa && /opt|cpt|h-?1b|sponsor|visa/i.test(ans.visa)) {
      secondary_problem = {
        title: 'Work Authorization & Sponsorship Transparency at Decision Gate',
        category: 'work_auth',
        description: `Final round hiring teams evaluate ${ans.visa} sponsorship feasibility, E-Verify requirements, and start date runway before issuing formal written offers.`,
      }
    } else {
      secondary_problem = {
        title: 'Closing Differentiation & Multi-Threaded Offer Leverage',
        category: 'closing_strategy',
        description: 'Single-thread final rounds leave the candidate without negotiation leverage. Parallel final-round pipelines prevent stalled offers.',
      }
    }
    next_best_action = `Script your strategic closing framework for ${candidateRole} roles, debrief past interview rounds, and prepare explicit answers for leadership trade-offs.`
  } else if (phase.id === 5) {
    primary_bottleneck = {
      title: 'Background Verification, Documentation Delays, or Onboarding Friction',
      category: 'offer_closing',
      whyItMatters: 'Delays or friction after receiving offers risk formal offer rescissions or extended bench downtime.',
      evidence: ans.DropOffStage || 'Offer received but background checks or contract negotiation created roadblocks.',
    }
    secondary_problem = {
      title: 'Work Authorization & Credential Verification Clarity',
      category: 'work_auth',
      description: 'Ensure all immigration documents and employer references are aligned for immediate E-Verify verification.',
    }
    next_best_action = 'Pre-compile W-2s, references, and official employment verification documents to clear HR checks within 48 hours.'
  }

  // Dynamic Top 3 Prioritized Actions tailored to candidate's phase, answers & gaps
  const candidateRole = ans.targetRole || 'Software Professional'
  const missingKeywords = (resumeAgent?.keywordAlignment?.missingKeywords || [])
    .map((k) => (typeof k === 'string' ? k : k?.keyword))
    .filter(Boolean)
  const hasVisaSponsorship = Boolean(ans.visa && /opt|cpt|h-?1b|sponsor|visa/i.test(ans.visa))

  // Action 1: Phase-specific primary bottleneck action
  let action1 = {
    title: phase.id === 6
      ? 'Calibrate Core Resume & Build Daily Rhythm'
      : (phase.id === 1
        ? `Quantify Top 5 Bullets for ${candidateRole}`
        : (phase.id === 2
          ? `Script 60-Second Recruiter Pitch for ${candidateRole}`
          : (phase.id === 3
            ? 'Master Live Technical Architecture Walkthrough'
            : (phase.id === 4
              ? `Master Executive Alignment & Final-Round Closing for ${candidateRole}`
              : 'Pre-compile Onboarding Verification Documents')))),
    category: phase.id === 6
      ? 'Asset Preparation'
      : (phase.id === 1
        ? 'Resume Optimization'
        : (phase.id === 2
          ? 'Screening Pitch'
          : (phase.id === 3
            ? 'Technical Prep'
            : (phase.id === 4
              ? 'Closing Strategy'
              : 'Offer Verification')))),
    whyItMatters: primary_bottleneck.whyItMatters,
    whatToDo: next_best_action,
    resourceTool: seniorityTier === 'Staff / Principal / Lead'
      ? (phase.id === 4 ? 'Executive Alignment Matrix & Architecture Trade-off Playbook' : 'System Design Primer & Executive Alignment Matrix')
      : (seniorityTier === 'Junior'
        ? (phase.id === 1 || phase.id === 6 ? 'Production GitHub Repo Proof & Single-Column ATS Template' : 'LeetCode Fundamentals & Starter Projects')
        : (phase.id === 1 || phase.id === 6
          ? 'Crafture STAR Bullet Builder'
          : (phase.id === 2
            ? 'Recruiter Scripting Framework'
            : (phase.id === 4
              ? 'Executive Alignment Matrix & Closing Playbook'
              : 'System Design Primer & LeetCode')))),
    duration: seniorityTier === 'Staff / Principal / Lead'
      ? '4–6 hours'
      : (seniorityTier === 'Junior'
        ? '2–3 hours'
        : (phase.id === 4 ? '2–3 hours' : '3–5 hours')),
    successMetric: phase.id === 1 || phase.id === 6
      ? '100% of top role bullets include quantified metrics'
      : (phase.id === 4
        ? 'Formal written offer received within 30 days'
        : 'Scheduled recruiter calls convert at >50%'),
    followUp: phase.id === 4 ? 'Conduct debrief on past final interview questions.' : 'Track response rate over next 10 targeted applications.',
  }

  // Action 2: Pipeline Sourcing & Channel Strategy (Visa-aware & volume-aware)
  let action2
  if (hasVisaSponsorship) {
    action2 = {
      title: 'Target E-Verify & Verified Sponsor Channels',
      category: 'Sponsorship Pipeline',
      whyItMatters: 'Applying to non-sponsoring employers wastes job search runway and leads to automated portal rejections.',
      whatToDo: `Focus 70% of weekly outbound on E-Verify certified employers and active H-1B sponsors for ${candidateRole}; engage directly with engineering leads.`,
      resourceTool: 'USCIS H-1B Employer Data Hub & MyVisaJobs',
      duration: '45 mins / day',
      successMetric: 'Pipeline consists 100% of verified sponsorship-friendly employers',
      followUp: 'Confirm sponsorship criteria on first recruiter screen.',
    }
  } else if (phase.id === 4) {
    action2 = {
      title: 'Build Multiple Competing Offers for Salary Negotiation',
      category: 'Pipeline Speed',
      whyItMatters: 'Competing final rounds give you strong negotiation power and increase formal offer pay by 15–25%.',
      whatToDo: `Continue active outreach and keep 3–5 parallel opportunities in motion while closing final rounds for ${candidateRole}.`,
      resourceTool: 'Career Pipeline Kanban & Recruiter Tracker',
      duration: '1 hour / day',
      successMetric: 'Minimum 2 concurrent final round processes',
      followUp: 'Schedule debrief calls immediately after each interview round.',
    }
  } else {
    action2 = {
      title: 'Implement 5-to-1 Targeted Outbound System',
      category: 'Networking & Strategy',
      whyItMatters: 'Direct messages to hiring managers bypass portal queues and achieve 4x higher response rates.',
      whatToDo: `Identify 5 verified hiring managers or alumni weekly at target firms for ${candidateRole}; send personalized 50-word notes before applying.`,
      resourceTool: 'LinkedIn Sales Navigator / Apollo & InMail Templates',
      duration: '45 mins / day',
      successMetric: 'At least 2 warm recruiter replies weekly',
      followUp: 'Log referral requests in your weekly tracking spreadsheet.',
    }
  }

  // Action 3: Technical Depth, Skill Gap Closure, or LinkedIn Brand Authority
  let action3
  if (missingKeywords.length > 0) {
    const missingSkillsStr = missingKeywords.slice(0, 3).join(', ')
    action3 = {
      title: `Bridge High-Demand Skill Gaps: ${missingSkillsStr}`,
      category: 'Technical Alignment',
      whyItMatters: 'Applicant tracking systems and screening engineers scan specifically for verified proof of these core competencies.',
      whatToDo: `Integrate ${missingSkillsStr} into your resume skills section and draft project bullets showcasing measurable application.`,
      resourceTool: 'Career GPS Skill Injection Matrix',
      duration: '2 hours',
      successMetric: '100% of high-priority target skills evidenced with project achievements',
      followUp: 'Re-run resume keyword analysis against target job description.',
    }
  } else {
    action3 = {
      title: 'Synchronize LinkedIn & Resume Brand Authority',
      category: 'Digital Presence',
      whyItMatters: 'Recruiters cross-reference your profile during screening. Inconsistencies or weak headlines create instant doubt.',
      whatToDo: `Update your LinkedIn headline with ${candidateRole} keywords and add 2 featured case studies demonstrating technical depth.`,
      resourceTool: 'Crafture LinkedIn Recruiter Optimizer',
      duration: '2 hours',
      successMetric: 'Profile strength All-Star with target keywords indexed in search',
      followUp: 'Review LinkedIn search appearances after 7 days.',
    }
  }

  const top_actions = [action1, action2, action3]

  // Guard: If candidate provided a valid LinkedIn URL/profile, NEVER assign Blank LinkedIn bottleneck
  const hasValidLinkedin = Boolean(
    (ans.linkedin && typeof ans.linkedin === 'string' && ans.linkedin.trim().length > 3) ||
    (ans.linkedinUrl && typeof ans.linkedinUrl === 'string' && ans.linkedinUrl.trim().length > 3) ||
    (typeof ans.contact?.linkedin === 'string' && ans.contact.linkedin.trim().length > 3) ||
    linkedinAgent?.dataAvailable === true
  )

  if (hasValidLinkedin && (primary_bottleneck.title.toLowerCase().includes('blank linkedin') || primary_bottleneck.title.toLowerCase().includes('blank profile'))) {
    primary_bottleneck = {
      title: 'Top-of-Page ATS Keyword Alignment & Metric Gaps',
      category: 'ats_readability',
      whyItMatters: 'Recruiters scan applications in under 10 seconds. Missing metrics and generic task bullets cause automated screening drops before humans review.',
      evidence: rawApps90 > 0
        ? `Submitted ${rawApps90} applications with ${rawScreens90} recruiter screening callbacks (${appToScreenRate.toFixed(1)}% conversion rate); top-of-funnel conversion requires exact job description keyword calibration.`
        : (ans.DropOffStage ? `Application pipeline stalling at stage: "${ans.DropOffStage}".` : 'Outbound application pipeline has low volume with 0 recruiter screening callbacks.'),
    }
  }

  return {
    primary_bottleneck,
    secondary_problem,
    strongest_area: strongestArea,
    next_best_action,
    top_actions,
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. External Context & SDLC Market Cycle Intelligence
// ─────────────────────────────────────────────────────────────────────────────

export function getExternalContext({ targetRole = '', answers = {}, semanticProfile = null } = {}) {
  const now = new Date()
  const month = now.getMonth() // 0-indexed
  const isDataRole = /data|analyst|analytics|bi\b|business intelligence|tableau|power bi|sql/i.test(targetRole)

  let cycleTitle = isDataRole
    ? 'Data Analytics, BI & Cloud Warehouse Wave'
    : 'Core Software & Engineering Wave'
  let cycleDesc = isDataRole
    ? 'Mid-year hiring cycle actively screening for analytical modeling, SQL/dbt data transforms, and BI dashboard capacity.'
    : 'Mid-year hiring cycle actively screening for full-stack and cloud product engineering capacity.'
  let priorityRoles = isDataRole
    ? 'Data Analyst, BI Developer, Analytics Engineer, SQL Specialist'
    : 'Full-Stack, Backend, Distributed Systems'

  if (month >= 0 && month <= 2) {
    cycleTitle = isDataRole ? 'Q1 Analytics Budget Release & Data Platform Expansion' : 'Q1 Annual Budget Release & Strategic Expansion'
    cycleDesc = isDataRole
      ? 'Enterprise data analytics budgets unlock in January. Senior Analysts, Analytics Engineers, and BI Leads see immediate opening surges.'
      : 'Enterprise hiring budgets unlock in January. Product Managers, Technical Leads, and Architecture roles see immediate opening surges.'
    priorityRoles = isDataRole ? 'Analytics Engineering, BI Architecture, Senior Data Analyst' : 'Engineering Leadership, Architecture, PM/PO'
  } else if (month >= 3 && month <= 5) {
    cycleTitle = isDataRole ? 'Q2 Business Intelligence & Insights Wave' : 'Q2 Engineering Execution & Insights Wave'
    cycleDesc = isDataRole
      ? 'Mid-spring hiring targets Data Analytics, BI Developers, and Analytics Engineers to support executive decision systems.'
      : 'Mid-spring hiring targets Core Software, Data Analytics, and AI/ML engineers to support product feature roadmap execution.'
    priorityRoles = isDataRole ? 'Data Analytics, BI, dbt, SQL, Power BI/Tableau' : 'Full Stack, Cloud, Data Engineering, AI/ML'
  } else if (month >= 6 && month <= 8) {
    cycleTitle = isDataRole ? 'Q3 Data Warehouse Optimization & Metric Governance' : 'Q3 Mid-Year Testing & Infrastructure Optimization'
    cycleDesc = isDataRole
      ? 'Summer hiring emphasizes single-source-of-truth data modeling, warehouse cost optimization (Snowflake/BigQuery), and dashboard governance.'
      : 'Summer hiring emphasizes QA/SDET, Platform Reliability (SRE), and Cloud Security to harden infrastructure before Q4 code freezes.'
    priorityRoles = isDataRole ? 'Data Modeling, Snowflake, BigQuery, BI Governance' : 'DevOps, SRE, QA Automation, Security'
  } else {
    cycleTitle = isDataRole ? 'Q4 Analytics Year-End Sprint & Planning Wave' : 'Q4 Year-End Sprint & Advance Referral Seeding'
    cycleDesc = isDataRole
      ? 'Formal corporate offers slow in late November. Elite analysts use this window to curate project portfolios and seed referrals for January.'
      : 'Formal corporate offers slow in late November. Elite candidates use this window to cultivate warm referrals and prep interviews for January budget release.'
    priorityRoles = isDataRole ? 'Analytics Pipeline, Contract Analytics, BI Staffing' : 'Referral Pipeline, Contract/Burst Staffing'
  }

  // Recruiter Priority Funnel position based on candidate's primary sourcing method & US conversion hierarchy
  const rawMethods = Array.isArray(answers.searchMethods) ? answers.searchMethods : [String(answers.searchMethods || '')]
  const methods = rawMethods.map((m) => String(m).trim()).filter(Boolean)

  const sourcingHierarchy = [
    'Tier 1: Internal Mobility & Promotions',
    'Tier 2: Employee Referrals & Direct Engineering Hiring Manager Outreach (18–25% response rate)',
    'Tier 3: Direct Career Page ATS Submissions (5–8% response rate)',
    'Tier 4: Exclusive Direct-Hire Staffing Agencies (W2)',
    'Tier 5: Public Job Boards & LinkedIn Easy Apply (<2% response rate — The "Black Hole")',
  ]

  const hasTier2 = methods.some((m) => /referral|coffee chat|hiring manager|alumni|direct outreach/i.test(m))
  const hasTier3 = methods.some((m) => /career page|company website|direct ats/i.test(m) && !/easy apply/i.test(m))
  const hasTier4 = methods.some((m) => /staffing|agency/i.test(m))
  const isTier5Dominant =
    methods.length === 0 ||
    methods.every((m) => /easy apply|job board|portal|indeed|ziprecruiter|monster|cold blast/i.test(m)) ||
    (methods.length === 1 && /easy apply/i.test(methods[0]))

  let funnelTier = 'Tier 5: Public Job Boards & LinkedIn Easy Apply (<2% response rate — The "Black Hole")'
  let funnelAdvise = 'Lowest recruiter conversion channel (<2% callback). Pivot at least 50% of your weekly volume to Tier 2 (Employee Referrals & Direct HM Outreach) and Tier 3 (Direct Company ATS).'
  let channelWarning = null

  if (isTier5Dominant || (methods.some((m) => /easy apply/i.test(m)) && !hasTier2 && !hasTier3)) {
    funnelTier = 'Tier 5: Public Job Boards & LinkedIn Easy Apply (<2% response rate — The "Black Hole")'
    funnelAdvise = 'WARNING: Sourcing relies heavily on Tier 5 (<2% callback rate). Immediately reallocate at least 50% of weekly volume to Tier 2 (Employee Referrals & HM Outreach, 18–25%) and Tier 3 (Direct Career Pages, 5–8%).'
    channelWarning = 'Pipeline relies >=70% on public job boards / Easy Apply ("Black Hole" <2% conversion). Reallocate 50% of outreach to Tier 2 (Referrals) and Tier 3 (Direct ATS).'
  } else if (hasTier2) {
    funnelTier = 'Tier 2: Employee Referrals & Direct Engineering Hiring Manager Outreach (18–25% response rate)'
    funnelAdvise = 'Highest conversion channel (18–25% response rate). Prioritize warm coffee chats and direct engineering lead introductions.'
  } else if (hasTier3) {
    funnelTier = 'Tier 3: Direct Career Page ATS Submissions (5–8% response rate)'
    funnelAdvise = 'Strong direct enterprise channel (5–8% response rate). Ensure single-column ATS formatted resumes with high keyword density.'
  } else if (hasTier4) {
    funnelTier = 'Tier 4: Exclusive Direct-Hire Staffing Agencies (W2)'
    funnelAdvise = 'Agency channel. Partner with 2-3 niche tech staffing account executives with direct client exclusivity.'
  }

  // Constraints note calibrated to US Work Authorization (Never penalizing GPS score!)
  const rawVisa = String(answers.visa || semanticProfile?.visa?.rawAnswer || answers.workAuthorization || '').trim()
  let constraintsNote = 'US Citizen / Green Card: Unrestricted federal, defense, and healthcare enterprise mobility without corporate sponsorship overhead.'

  if (/stem\s*opt|opt\s*stem|f-?1\s*stem/i.test(rawVisa)) {
    constraintsNote = 'Candidate is on F-1 STEM OPT (subject to 90-day maximum cumulative unemployment clock and mandatory employer E-Verify registration). Focus outbound 75% on verified sponsor tech firms.'
  } else if (/opt|f-?1/i.test(rawVisa)) {
    constraintsNote = 'Candidate is on F-1 Initial OPT (subject to 90-day maximum cumulative unemployment clock and mandatory employer E-Verify registration). Focus outbound 75% on verified sponsor tech firms.'
  } else if (/h-?1b/i.test(rawVisa)) {
    constraintsNote = 'Candidate requires H-1B Transfer (subject to 60-day grace period between employers and USCIS prevailing wage compliance). Focus on direct Tier-1/Tier-2 enterprise sponsors.'
  } else if (/cpt/i.test(rawVisa)) {
    constraintsNote = 'Candidate is on F-1 CPT (subject to curricular practical training authorization and mandatory employer E-Verify registration). Focus outbound 75% on verified sponsor tech firms.'
  }

  // Consultancy & External Support Tracking (never penalizing score!)
  const helpList = Array.isArray(answers.externalHelp)
    ? answers.externalHelp
    : [String(answers.externalHelp || semanticProfile?.externalHelp?.rawAnswer || '')]

  let consultancyContext = {
    mode: 'Solo Search',
    description: '100% self-directed job hunt. You own full compensation negotiation and direct employer relationships.',
    recommendation: 'Prioritize internal employee referrals and direct career page submissions to maximize callback rates without middleman fee deductions.',
  }

  if (helpList.some((h) => /Freelanc|Contractor|Client Gigs/i.test(h))) {
    consultancyContext = {
      mode: 'Freelance & Independent Contracting',
      description: 'Operating as an independent contractor or taking direct client projects alongside your job hunt.',
      recommendation: 'Package freelance and contract client deliverables as enterprise-grade architecture case studies with hard deliverable milestones to demonstrate self-directed leadership.',
    }
  } else if (helpList.some((h) => /C2C|Bench/i.test(h))) {
    consultancyContext = {
      mode: 'C2C Consultancy / Bench Marketing',
      description: 'Working with a consulting firm or vendor marketing your profile on corp-to-corp contracts.',
      recommendation: 'Ensure your verified resume aligns with vendor marketing claims and protect billable hourly rate margins with direct Tier-1 client visibility.',
    }
  } else if (helpList.some((h) => /Staffing|Agency/i.test(h))) {
    consultancyContext = {
      mode: 'W2 Staffing / Placement Agency',
      description: 'Partnering with placement agencies on contract or direct-hire openings.',
      recommendation: 'Establish weekly touchpoints with account recruiters for exclusive job orders before they hit public boards.',
    }
  } else if (helpList.some((h) => /Coach|Resume Writer|Prep/i.test(h))) {
    consultancyContext = {
      mode: 'External Coaching / Interview Prep',
      description: 'Using career mentoring or specialized interview preparation services.',
      recommendation: 'Translate mock interview learnings into live screening pitches with structured STAR storytelling.',
    }
  }

  return {
    sdlc_market_cycle: {
      title: cycleTitle,
      description: cycleDesc,
      priorityRoles,
      currentQuarter: `Q${Math.floor(month / 3) + 1}`,
    },
    recruiter_priority_funnel: {
      currentTier: funnelTier,
      recommendation: funnelAdvise,
      hierarchy: sourcingHierarchy,
      warning: channelWarning,
    },
    constraints_note: constraintsNote,
    consultancy_context: consultancyContext,
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. Full Assessment Persona & Directives (Preserves V1 compatibility)
// ─────────────────────────────────────────────────────────────────────────────

export function evaluateAssessmentPersona({
  answers = {},
  semanticProfile = {},
  resumeContext = {},
  resumeAgent = null,
  linkedinAgent = null,
} = {}) {
  const ans = { ...answers }

  // 1. Compute 100-Point Weighted Scoring Rubric
  const scores = computeCareerGpsScore({
    answers: ans,
    resumeAgent,
    linkedinAgent,
    semanticProfile,
  })

  // 2. Detect 5-Phase Hiring Stage & Confidence
  const phase = detectHiringPhase({
    answers: ans,
    resumeAgent,
    linkedinAgent,
  })

  // 3. Resolve Market parameter, Seniority Leveling, and Trajectory
  const rawTargetRole = resumeContext?.targetRole || ans.targetRole || 'Software Professional'
  const targetRole = cleanTargetRoleTitle('', rawTargetRole)
  const canonicalResume = resumeContext?.canonicalResume || resumeContext?.resumeJson || {}
  const parameter = resolveMarketparameter(
    { answers: ans, user_answers: ans, targetRole: rawTargetRole, ...resumeContext },
    canonicalResume
  )
  const seniorityTier = parameter.seniorityTier
  const trajectoryArchetype = parameter.trajectoryArchetype

  // 4. Synthesize Root Cause & Prioritized Actions (Level-aware)
  const rootCauses = synthesizeRootCauseAndActions({
    phase,
    scores,
    answers: ans,
    resumeAgent,
    linkedinAgent,
    seniorityTier,
  })

  // 5. External SDLC Market Cycle Context
  const externalContext = getExternalContext({
    targetRole,
    answers: ans,
    semanticProfile,
  })

  // 6. Preserved Persona & Directives
  const rawVisa = String(ans.visa || semanticProfile?.visa?.rawAnswer || '').trim()
  let visaCategory = 'Other'
  let requiresSponsorship = parameter.requiresSponsorship
  let isStudentOrOpt = false
  let urgencyNote = 'Candidate requires clarity on US work authorization pathways.'

  if (/CPT/i.test(rawVisa)) {
    visaCategory = 'CPT'
    isStudentOrOpt = true
    requiresSponsorship = true
    urgencyNote = 'F-1 Student CPT status.'
  } else if (/OPT/i.test(rawVisa)) {
    visaCategory = /STEM/i.test(rawVisa) ? 'STEM OPT' : 'Initial OPT'
    isStudentOrOpt = true
    requiresSponsorship = true
    urgencyNote = 'OPT runway requires E-Verify verified employer sponsors.'
  } else if (/H-?1B/i.test(rawVisa)) {
    visaCategory = 'H-1B'
    requiresSponsorship = true
    urgencyNote = 'Looking for clean H-1B transfer petition.'
  } else if (/Green Card|GC|Citizen|USC/i.test(rawVisa)) {
    visaCategory = /Citizen|USC/i.test(rawVisa) ? 'U.S. Citizen' : 'Green Card'
    requiresSponsorship = false
    urgencyNote = 'Unrestricted US employment authorization.'
  }

  const rawApps = extractQuantMetric(ans.apps30d ?? ans.appsWeek, 30, 'month')
  const rawOutreach = extractQuantMetric(ans.outreach, 5, 'week')
  const rawScreens = n60(ans.funnel90d?.screens ?? ans.interviews ?? ans.humanScreen) ?? 0

  // Seniority & Trajectory Level-Specific Directives for Downstream LLM Agents
  let seniorityDirective = ''
  if (seniorityTier === 'Staff / Principal / Lead') {
    seniorityDirective = 'Focus on multi-team technical strategy, business-critical architectural trade-offs, executive presence, and organizational leverage.'
  } else if (seniorityTier === 'Senior') {
    seniorityDirective = 'Focus on system architecture, concurrency, distributed caching, cross-team impact, and mentorship.'
  } else if (seniorityTier === 'Mid-Level') {
    seniorityDirective = 'Focus on end-to-end service ownership, business metrics, and database/API performance tuning.'
  } else {
    seniorityDirective = 'Focus on verifiable production repositories, unit test coverage, and avoiding generic tutorial clones.'
  }

  let trajectoryDirective = ''
  if (trajectoryArchetype === 'Career Transitioner / Pivot') {
    trajectoryDirective = 'TRAJECTORY GUIDANCE: Candidate is executing a career pivot/transition. Direct resume and LinkedIn agents to highlight transferable domain logic and bridge technical projects.'
  } else if (trajectoryArchetype === 'Scaling Technical Leader') {
    trajectoryDirective = 'TRAJECTORY GUIDANCE: Candidate is a scaling technical leader. Direct resume and LinkedIn agents to emphasize organizational leverage, architecture trade-offs, and multi-team technical vision.'
  } else if (trajectoryArchetype === 'High-Velocity Accelerator') {
    trajectoryDirective = 'TRAJECTORY GUIDANCE: Candidate is an accelerator aiming for higher leveling. Highlight end-to-end service ownership, system design, and production velocity.'
  } else if (trajectoryArchetype === 'Stalled / Re-Entering Professional') {
    trajectoryDirective = 'TRAJECTORY GUIDANCE: Candidate is re-entering or overcoming search momentum friction. Emphasize modern production stack proof, recent hands-on projects, and high-velocity outbound channels.'
  }

  const resumeDirectives = [
    `TARGET ROLE FOCUS: Align bullet achievements directly with ${targetRole} (${seniorityTier} Level).`,
    `SENIORITY LEVEL DIRECTIVE (${seniorityTier}): ${seniorityDirective}`,
    trajectoryDirective,
    `HIRING PHASE DIRECTIVE: Candidate is in Phase ${phase.id} (${phase.name}). ${rootCauses.next_best_action}`,
  ].filter(Boolean)

  const linkedInDirectives = [
    `ALIGNMENT: Match headline and skills with target role "${targetRole}" at ${seniorityTier} tier.`,
    `SENIORITY LEVEL DIRECTIVE: ${seniorityDirective}`,
    trajectoryDirective,
    `CONSISTENCY BADGE: Consistency is classified as "${scores.areas.linkedin.consistencyTier.badge}".`,
  ].filter(Boolean)

  const atlasDirectives = [
    `EXECUTIVE SUMMARY PERSONA: Candidate target: ${targetRole} | Seniority: ${seniorityTier} | Trajectory: ${trajectoryArchetype}.`,
    `SENIORITY TONE DIRECTIVE: ${seniorityDirective}`,
    trajectoryDirective,
    `US MARKET SOURCING CONSTRAINT: ${externalContext.constraints_note}`,
    `RECRUITER SOURCING FUNNEL: ${externalContext.recruiter_priority_funnel.recommendation}`,
  ].filter(Boolean).join('\n')

  const candidateContextBrief = `Candidate is a ${targetRole} (${seniorityTier}) targeting ${ans.opportunityType || 'Full-Time roles'}. Trajectory: ${trajectoryArchetype}. Work Authorization: ${parameter.workAuthStatus}. Currently in Hiring Phase ${phase.id} (${phase.name}) with confidence: ${phase.confidence}. Primary bottleneck: ${rootCauses.primary_bottleneck.title}. Total Career GPS Score: ${scores.gps_score}/100.`

  return {
    gpsScore: scores.gps_score,
    grade: scores.grade,
    gradeLabel: scores.gradeLabel,
    scores,
    phase,
    rootCauses,
    primary_bottleneck: rootCauses.primary_bottleneck,
    secondary_problem: rootCauses.secondary_problem,
    strongest_area: rootCauses.strongest_area,
    next_best_action: rootCauses.next_best_action,
    top_actions: rootCauses.top_actions,
    external_context: externalContext,

    candidateProfile: {
      targetRole,
      opportunityType: ans.opportunityType || 'Full-Time W2 Role 🏢',
      experienceLevel: ans.experience || seniorityTier,
      seniorityTier,
      trajectoryArchetype,
      effectiveYoe: parameter.effectiveYoe,
      visa: ans.visa || 'Not specified',
      workAuthDetails: {
        status: parameter.workAuthStatus,
        requiresSponsorship: parameter.requiresSponsorship,
        searchPipelineModel: parameter.searchPipelineModel,
      },
    },
    candidatePersona: {
      archetype: phase.shortName,
      summary: phase.stuckDescription,
      confidence: phase.confidence === 'High' ? 0.95 : (phase.confidence === 'Medium' ? 0.75 : 0.55),
      seniorityTier,
      trajectoryArchetype,
    },
    workAuthContext: {
      visa: visaCategory,
      rawVisa,
      requiresSponsorship: parameter.requiresSponsorship,
      isStudentOrOpt,
      urgencyNote,
      status: parameter.workAuthStatus,
      searchPipelineModel: parameter.searchPipelineModel,
    },
    funnelMetrics: {
      applications_count: rawApps.rawNum,
      outreach_count: rawOutreach.rawNum,
      recruiter_calls_count: rawScreens,
      phaseId: phase.id,
      phaseName: phase.name,
    },
    agentDirectives: {
      forAtlas: atlasDirectives,
      forResumeAgent: resumeDirectives.join('\n'),
      forLinkedInAgent: linkedInDirectives.join('\n'),
      forChatbotAgent: candidateContextBrief,
    },
  }
}

/**
 * Helper to classify domain divergence for Career Transitioner / Pivot archetype.
 */
export function detectDomainDivergence(targetRole = '', pastTitles = []) {
  if (!targetRole || pastTitles.length === 0) return false
  const tr = targetRole.toLowerCase()
  const ptText = pastTitles.map((t) => (typeof t === 'string' ? t : t?.title || t?.role || '')).join(' ').toLowerCase()

  const isTargetData = /data|analytics|bi\b|ai\b|machine learning|ml\b/i.test(tr)
  const isTargetSWE = /software|full stack|backend|frontend|web developer|swe/i.test(tr)
  const isTargetCloud = /cloud|devops|sre|infrastructure/i.test(tr)
  const isTargetQA = /qa|sdet|test automation|quality assurance/i.test(tr)
  const isTargetPM = /product manager|program manager|technical product/i.test(tr)

  const pastHasData = /data|analytics|bi\b|machine learning/i.test(ptText)
  const pastHasSWE = /software engineer|developer|full stack|backend|frontend/i.test(ptText)
  const pastHasCloud = /cloud|devops|sre|infrastructure/i.test(ptText)
  const pastHasQA = /qa|sdet|tester|quality assurance/i.test(ptText)
  const pastHasNonTech = /mechanical|civil|chemical|manufacturing|sales|support|helpdesk|operations|finance|accounting/i.test(ptText)

  // Explicit transitions:
  // 1. SWE to Data Engineer / AI
  if (isTargetData && pastHasSWE && !pastHasData) return true
  // 2. QA to SWE / Data / Cloud
  if (pastHasQA && (isTargetSWE || isTargetData || isTargetCloud) && !pastHasSWE) return true
  // 3. Support / Helpdesk to Cloud / SWE
  if (/support|helpdesk/i.test(ptText) && (isTargetSWE || isTargetCloud) && !pastHasSWE && !pastHasCloud) return true
  // 4. Non-Tech / Engineering Pivot (Mechanical/Civil -> Tech)
  if (pastHasNonTech && (isTargetSWE || isTargetData || isTargetCloud) && !pastHasSWE && !pastHasData && !pastHasCloud) return true
  // 5. SWE to Product Management
  if (isTargetPM && pastHasSWE && !/product manager|pm\b/i.test(ptText)) return true

  return false
}

/**
 * Reconciles parsed resume timeline, questionnaire answers, and work authorization
 * to calculate accurate career parameter and sourcing constraints.
 */
export function resolveMarketparameter(user = {}, canonicalResume = {}) {
  const experiences =
    canonicalResume?.experiences ||
    canonicalResume?.experience ||
    user?.resume_json?.experiences ||
    user?.resume_json?.experience ||
    user?.experiences ||
    []

  let earliestYear = Infinity
  let latestYear = -Infinity
  let mostRecentEndDate = null
  let hasCurrentRole = false
  const currentYear = new Date().getFullYear()

  const allTitles = []

  experiences.forEach((exp, idx) => {
    const title = exp.title || exp.role || exp.position || ''
    if (title) allTitles.push(title)

    const dateStr = [exp.duration, exp.dates, exp.startDate, exp.endDate].filter(Boolean).join(' ')
    const matches = dateStr.match(/\b(19\d\d|20\d\d)\b/g)
    if (matches) {
      matches.forEach((m) => {
        const y = parseInt(m, 10)
        if (y >= 1990 && y <= currentYear + 1) {
          if (y < earliestYear) earliestYear = y
          if (y > latestYear) latestYear = y
        }
      })
    }
    const isCurrent = /present|current/i.test(dateStr) || exp.isCurrent === true // Round80
    if (isCurrent) {
      hasCurrentRole = true
      latestYear = currentYear
    } else if (idx === 0 && matches && matches.length > 0) {
      mostRecentEndDate = matches[matches.length - 1]
    }
  })

  const timelineYoe = (earliestYear !== Infinity && latestYear !== -Infinity && latestYear >= earliestYear)
    ? (latestYear - earliestYear + 1)
    : 0

  const parsedYoe = n60(
    canonicalResume?.candidate?.yearsOfExperience ??
    user?.resume_agent?.canonicalResume?.candidate?.yearsOfExperience ??
    user?.resume_agent?.candidateSnapshot?.yearsOfExperience ??
    user?.resume_json?.years_of_experience ??
    user?.yearsOfExperience ??
    user?.yoe
  ) ?? 0

  const answeredYoe = parseRangeOrNumber(
    user?.answers?.experience ||
    user?.user_answers?.experience ||
    user?.experience ||
    ''
  )

  const effectiveYoe = Math.max(parsedYoe, timelineYoe, answeredYoe)

  const recentTitles = experiences.slice(0, 3).map((e) => e?.title || e?.role || e?.position || '').filter(Boolean)
  const titlesStr = allTitles.join(' ')
  const isStaffTitle = /staff|principal|lead architect|head of engineering|director/i.test(titlesStr) ||
    /staff|principal|lead architect|head of engineering|director/i.test(recentTitles.join(' '))

  // 4 Distinct Seniority Tiers:
  // - Staff / Principal / Lead: >= 10 YOE or principal/lead titles
  // - Senior: >= 6 YOE
  // - Mid-Level: >= 3 YOE
  // - Junior: 0–2 YOE
  let seniorityTier = 'Junior'
  if (effectiveYoe >= 10 || isStaffTitle) {
    seniorityTier = 'Staff / Principal / Lead'
  } else if (effectiveYoe >= 6) {
    seniorityTier = 'Senior'
  } else if (effectiveYoe >= 3) {
    seniorityTier = 'Mid-Level'
  } else {
    seniorityTier = 'Junior'
  }

  // Target role resolution
  const targetRole = String(
    user?.targetRole ||
    user?.answers?.targetRole ||
    user?.user_answers?.targetRole ||
    canonicalResume?.candidate?.targetRole ||
    ''
  ).trim()

  // 4 Distinct Trajectory Archetypes:
  // 1. Career Transitioner / Pivot
  // 2. Stalled / Re-Entering Professional
  // 3. Scaling Technical Leader
  // 4. High-Velocity Accelerator
  let trajectoryArchetype = 'High-Velocity Accelerator'

  const rawApps30 = parseRangeOrNumber(
    user?.answers?.apps30d ?? user?.answers?.appsWeek ?? user?.user_answers?.apps30d ?? 30
  )
  const isPivotAnswer = /pivot|transition|switch|changing career|new field/i.test(
    String(user?.answers?.biggestChallenge || user?.answers?.DropOffStage || user?.user_answers?.biggestChallenge || '')
  )
  const isDomainDivergent = detectDomainDivergence(targetRole, allTitles)

  // Employment gap (> 6 months) detection:
  const hasEmploymentGap = Boolean(
    !hasCurrentRole && mostRecentEndDate && (currentYear - parseInt(mostRecentEndDate, 10)) >= 1
  )
  const isLowMomentum = rawApps30 > 0 && rawApps30 < 8

  if (isDomainDivergent || isPivotAnswer) {
    trajectoryArchetype = 'Career Transitioner / Pivot'
  } else if (hasEmploymentGap || (isLowMomentum && seniorityTier !== 'Staff / Principal / Lead')) {
    trajectoryArchetype = 'Stalled / Re-Entering Professional'
  } else if (seniorityTier === 'Staff / Principal / Lead' || (seniorityTier === 'Senior' && (effectiveYoe >= 7 || /lead|architect|staff/i.test(targetRole)))) {
    trajectoryArchetype = 'Scaling Technical Leader'
  } else {
    trajectoryArchetype = 'High-Velocity Accelerator'
  }

  const rawAuth = String(
    user?.user_answers?.workAuthorization ||
    user?.user_answers?.visa ||
    user?.answers?.workAuthorization ||
    user?.answers?.visa ||
    user?.workAuthorization ||
    user?.visa ||
    ''
  ).trim()

  const isCitizenOrGc = /citizen|permanent resident|green card|usc|us citizen/i.test(rawAuth)
  const requiresSponsorship = !isCitizenOrGc && /opt|cpt|h-?1b|sponsor|visa|f-?1|stem/i.test(rawAuth)

  let workAuthStatus = 'US Citizen / Permanent Resident'
  if (/stem\s*opt|opt\s*stem/i.test(rawAuth)) {
    workAuthStatus = 'F-1 STEM OPT'
  } else if (/opt/i.test(rawAuth)) {
    workAuthStatus = 'F-1 Initial OPT'
  } else if (/h-?1b/i.test(rawAuth)) {
    workAuthStatus = 'H-1B Transfer'
  } else if (/cpt/i.test(rawAuth)) {
    workAuthStatus = 'F-1 CPT'
  } else if (isCitizenOrGc) {
    workAuthStatus = /citizen|usc/i.test(rawAuth) ? 'US Citizen' : 'Permanent Resident (Green Card)'
  } else if (rawAuth) {
    workAuthStatus = rawAuth
  }

  const searchPipelineModel = requiresSponsorship ? 'Sponsorship-Optimized Direct Sourcing' : 'Standard Market Inbound/Outbound'

  return {
    parsedYoe,
    timelineYoe,
    effectiveYoe,
    seniorityTier,
    trajectoryArchetype,
    workAuthStatus,
    requiresSponsorship,
    searchPipelineModel,
  }
}

export default {
  computeCareerGpsScore,
  detectHiringPhase,
  synthesizeRootCauseAndActions,
  getExternalContext,
  evaluateAssessmentPersona,
  resolveMarketparameter,
  extractQuantMetric,
  parseRangeOrNumber,
  decodeHtmlEntities,
  HIRING_PHASES,
}
