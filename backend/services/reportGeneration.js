/**
 * Report Generation Service — Career GPS Universal Architecture
 * 100% User-Dynamic, Zero-Hardcoding Implementation
 * Pure ES Module
 */

import mongoose from 'mongoose'
import User from '../models/User.js'
import getGeminiPrompt from '../utils/geminiPrompt.js'
import { llmGateway } from '../ai/gateway/llmGateway.js'
import dynamicCompetencyClusterizer, { DynamicCompetencyClusterizer } from '../agents/resume/market/dynamicCompetencyClusterizer.js'
import { parseRangeOrNumber } from '../agents/assessment/assessmentAgent.js'
import JobMarketBucket from '../models/JobMarketBucket.js'
import { getMarketDataForBucket, ensurePriorityMarketBucket } from '../agents/resume/market/marketJdRetriever.js'
import { computeKeywordAlignment, findSameRoleSiblingMarketVersion, resolveMarketProfileForKeywords } from '../agents/resume/market/keywordAlignment.js'
import { resolveMarketBucket } from '../agents/resume/market/marketBucketResolver.js'
import {
  scrapeLinkedInProfile,
  isLinkedinProfileMatchingUrl,
  makeUnavailableLinkedinAgent,
} from '../utils/apifyLinkedInScraper.js'
import { buildRAGContext } from '../utils/ragEngine.js'
import { calculateRecruiterSeoScore } from '../agents/linkedin/linkedinAgent.js'
import { buildDeterministicOptimizations } from '../agents/linkedin/linkedinSynthesis.js'
import { buildDeterministicThoughtLeadership } from '../agents/linkedin/linkedinThoughtLeadershipEvaluator.js'
import { generateDynamicActionPlan, buildDeterministicActionPlan } from './dynamicActionPlanAgent.js'
import { sanitizeReportObject, synthesizeWhyItWorks } from '../utils/humanizeReportCopy.js'
import { derive90dFunnelFromAnswers, getRoleTechBenchmark90d, diagnoseFunnelPhase90d } from '../utils/funnelPhaseEngine.js'
import { matchCandidateSituations } from '../utils/situationalPlaybookEngine.js'
import { buildStraightTalkVerdict } from '../utils/straightTalkVerdict.js'
import { runFullResumeRewritePass, scoreAndRankBulletRewrites, computeDateVerifiedYoe } from '../agents/resume/synthesis/fullResumeRewrite.js'
import { runResumeQaCritic } from '../agents/resume/validation/resumeQaCritic.js'
import { isConcreteTechSkill } from '../agents/resume/market/dynamicSkillExtractor.js'
import { recordPipelineOutcome } from '../utils/pipelineEvents.js'
import { collectAddedItemsReview } from '../utils/addedItemsReview.js'

/**
 * Honest-data helpers (trust fix): a section with no real input data gets
 * status 'insufficient_data'/'unavailable' and NO invented score or copy.
 * Core synthesis failure throws — a generic template report must never ship
 * as success:true.
 */
export function hasResumeContent(resumeJson = {}) {
  if (!resumeJson || typeof resumeJson !== 'object') return false
  const exps = resumeJson.experiences || resumeJson.experience || []
  const projs = resumeJson.projects || []
  const skills = resumeJson.skills || resumeJson.top_skills || []
  const skillCount = Array.isArray(skills) ? skills.length : Object.values(skills || {}).flat().length
  const summary = typeof resumeJson.summary === 'string' ? resumeJson.summary : resumeJson.summary?.text || ''
  const rawText = resumeJson.rawText || resumeJson.raw_text || ''
  return (
    (Array.isArray(exps) && exps.length > 0) ||
    (Array.isArray(projs) && projs.length > 0) ||
    skillCount > 0 ||
    summary.trim().length > 20 ||
    String(rawText).trim().length > 200
  )
}

export class ReportGenerationError extends Error {
  constructor(message, code = 'REPORT_GENERATION_FAILED') {
    super(message)
    this.code = code
    this.statusCode = 502
  }
}

export function safeParseJson(rawContent) {
  if (!rawContent || typeof rawContent !== 'string') return null
  const cleaned = rawContent
    .replace(/^```json/gi, '')
    .replace(/^```/gi, '')
    .replace(/```$/gi, '')
    .trim()
  const firstBrace = cleaned.indexOf('{')
  const lastBrace = cleaned.lastIndexOf('}')
  const jsonStr = (firstBrace >= 0 && lastBrace > firstBrace) ? cleaned.slice(firstBrace, lastBrace + 1) : cleaned
  try {
    return JSON.parse(jsonStr)
  } catch (_e) {
    try {
      const fixed = jsonStr
        .replace(/,\s*([}\]])/g, '$1')
        .replace(/(['"])?([a-zA-Z0-9_]+)(['"])?\s*:/g, '"$2":')
      return JSON.parse(fixed)
    } catch (_fErr) {
      return null
    }
  }
}

export const GENERIC_ROLE_TITLES = new Set([
  'software professional',
  'technical professional',
  'professional',
  'candidate',
  'senior professional',
  'engineering professional',
])

export function isConcreteRole(role) {
  if (!role) return false
  const str = (typeof role === 'string' ? role : (role?.title || role?.name || role?.targetRole || String(role || ''))).trim()
  if (!str || str.length < 3) return false
  return !GENERIC_ROLE_TITLES.has(str.toLowerCase())
}

export function resolveTargetRoleHierarchy(params = {}, user = null, answers = {}, resumeJson = {}) {
  const precomputedResume =
    params.precomputedResumeAgent ||
    params.resumeAgent ||
    user?.resumeAgent ||
    {}

  const candidates = [
    params.targetRole,
    precomputedResume?.candidateSnapshot?.targetRole,
    params.canonicalResume?.candidate?.targetRole,
    resumeJson?.candidate?.targetRole,
    resumeJson?.candidateSnapshot?.targetRole,
    answers?.targetRole,
    user?.targetRole,
    params.semanticProfile?.targetRole,
    resumeJson?.targetRole,
    resumeJson?.target_role,
  ]

  for (const c of candidates) {
    if (!c) continue
    const val = typeof c === 'string' ? c.trim() : (c?.title || c?.value || c?.targetRole || c?.name || '')
    if (typeof val === 'string' && isConcreteRole(val)) {
      return val.trim()
    }
  }

  for (const c of candidates) {
    if (!c) continue
    const val = typeof c === 'string' ? c.trim() : (c?.title || c?.value || c?.targetRole || c?.name || '')
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim()
    }
  }
  return 'Professional'
}

export const flatteryPatterns = [
  /You have built a solid foundation across/gi,
  /Your background shows a practical progression across/gi,
  /Your resume demonstrates clear technical competence/gi,
  /With your impressive background in/gi,
  /Your experience proves you can/gi,
  /spearheaded/gi,
  /synergistic/gi,
  /cutting-edge/gi,
  /results-driven/gi,
  /passionate/gi,
  /testament to/gi,
  /navigating the job market/gi,
  /it is crucial/gi,
  /holistic/gi,
]

export function scrubFlattery(text = '') {
  if (!text || typeof text !== 'string') return text
  let cleaned = text
  for (const pattern of flatteryPatterns) {
    cleaned = cleaned.replace(pattern, '').replace(/\s{2,}/g, ' ')
  }
  return cleaned.trim()
}

export function buildCompactAtlasDigest({ user, activeResumeAgent, activeLinkedinAgent, targetRole, phase }) {
  const ans = user?.answers || user || {}
  const canonical = activeResumeAgent?.canonicalResume || user?.resumeJson || {}
  const rawSkills = canonical?.skills || activeResumeAgent?.verifiedSkills || []
  const verifiedSkills = (Array.isArray(rawSkills) ? rawSkills.map((s) => (typeof s === 'string' ? s : s?.name || s?.skill)).filter(Boolean) : []).slice(0, 15).join(', ')

  const rawMissing = activeResumeAgent?.keywordAlignment?.missingKeywords || activeResumeAgent?.missingTargetKeywords || []
  const missingSkills = (Array.isArray(rawMissing) ? rawMissing.map((k) => (typeof k === 'string' ? k : k?.keyword || k?.name)).filter(Boolean) : []).slice(0, 6).join(', ')

  const topDiscrepancy = activeLinkedinAgent?.discrepancies?.[0]?.title || 'None'

  const apps90d = Number(
    ans.funnel90d?.applications90d ||
    ans.applications90d ||
    ans.totalApps90d ||
    (ans.apps30d ? Number(ans.apps30d) * 3 : (ans.applications_count ? Number(ans.applications_count) * 3 : 0))
  )
  const screens = ans.funnel90d?.recruiterScreens || ans.recruiterScreens || ans.recruiter_calls_count || 0
  const oas = ans.funnel90d?.assessments || ans.assessments || 0
  const offers = ans.funnel90d?.offers || ans.offers || ans.offers_count || 0
  const visa = ans.visa || ans.visaStatus || 'Not provided'
  const dropOff = ans.DropOffStage || ans.primaryBottleneck || 'Low recruiter callback rate'

  return `### CANDIDATE EXECUTIVE DIGEST
Target Role: ${targetRole || 'Professional'}
Detected Bottleneck Phase: Phase ${phase?.id || 1} (${phase?.name || 'Resume Screen'})
90-Day Funnel: ${apps90d} apps (90d) | ${screens} screens | ${oas} OAs | ${offers} offers
Visa / Work Auth: ${visa}
Top Verified Skills: ${verifiedSkills || 'Domain fundamentals'}
Critical Skill Gaps: ${missingSkills || 'None'}
Primary LinkedIn Flag: ${topDiscrepancy}
Candidate Drop-off Note: "${dropOff}"`
}

export const ATLAS_SCHEMA_KEYS = [
  'career_health_score',
  'score_label',
  'score_breakdown',
  'market_reality_check',
  'career_journey',
  'funnel_stages',
  'rejection_factors',
  'rejection_insight',
  'risk_heatmap',
  'mission_board',
  'critical_issues',
  'roadmap',
  'recommended_tools',
  'coach_intervention',
  'targetFitVerdict',
  'seniorityToneAudit',
  'whatToTrim',
]

export const ATLAS_ARRAY_SECTIONS = ['roadmap', 'critical_issues', 'rejection_factors', 'recommended_tools']

export function atlasCompleteness(report) {
  if (!report || typeof report !== 'object') return 0
  let score = 0
  for (const k of ATLAS_SCHEMA_KEYS) {
    if (report[k] !== undefined && report[k] !== null && report[k] !== '') score += 1
  }
  return score
}

export function parseAtlasJson(text) {
  return safeParseJson(text) || {}
}

export function mergeReportSections(primary = {}, fallback = {}) {
  if (!primary || typeof primary !== 'object') return fallback || {}
  if (!fallback || typeof fallback !== 'object') return primary
  const merged = { ...primary }
  for (const key of ATLAS_SCHEMA_KEYS) {
    const val = merged[key]
    const isMissing =
      val === undefined ||
      val === null ||
      (typeof val === 'string' && val.trim().length === 0) ||
      (Array.isArray(val) && val.length === 0) ||
      (typeof val === 'object' && !Array.isArray(val) && Object.keys(val).length === 0)

    if (isMissing && fallback[key] !== undefined && fallback[key] !== null) {
      merged[key] = fallback[key]
    }
  }
  return merged
}

export function deCycle(obj) {
  if (obj === null || typeof obj !== 'object') return obj
  const seen = new WeakSet()
  return JSON.parse(
    JSON.stringify(obj, (key, value) => {
      if (key === 'resumeContext' || (typeof key === 'string' && key.startsWith('$')) || key === '_doc') {
        return undefined
      }
      if (typeof value === 'object' && value !== null) {
        if (seen.has(value)) return undefined
        seen.add(value)
      }
      return value
    })
  )
}

export function extractQuantMetric(val, fallbackNum = 0, defaultPeriod = 'month') {
  if (val === null || val === undefined) {
    return { rawNum: fallbackNum, period: defaultPeriod, perWeek: Math.round(fallbackNum / 4.33), perMonth: fallbackNum, label: `${fallbackNum}` }
  }
  if (typeof val === 'number') {
    return { rawNum: val, period: defaultPeriod, perWeek: defaultPeriod === 'week' ? val : Math.round(val / 4.33), perMonth: defaultPeriod === 'month' ? val : Math.round(val * 4.33), label: `${val} / ${defaultPeriod}` }
  }
  const parsed = parseRangeOrNumber(typeof val === 'object' ? (val.raw || val.value || 0) : val, fallbackNum)
  return {
    rawNum: parsed,
    period: defaultPeriod,
    perWeek: Math.round((parsed / 4.33) * 10) / 10,
    perMonth: parsed,
    label: `${parsed} per ${defaultPeriod}`,
  }
}

export function resolveBottleneckStateMachine({
  totalApps = 0,
  totalApps90d = 0,
  easyApplyCount90d = 0,
  totalScreens = 0,
  screens = 0,
  assessments = 0,
  aiInterviews = 0,
  technicalRounds = 0,
  finalRounds = 0,
  offers = 0,
  atsScore = 70,
  targetRole = 'Software Engineer',
  experienceYears = 3,
} = {}) {
  const effectiveScreens = Number(totalScreens || screens || 0)
  const effectiveApps90d = Number(totalApps90d || (totalApps > 0 ? totalApps * 3 : 0))

  const diagnosis = diagnoseFunnelPhase90d({
    totalApps90d: effectiveApps90d,
    easyApplyCount90d,
    calls90d: effectiveScreens,
    assessments90d: assessments,
    aiInterviews90d: aiInterviews,
    techRounds90d: technicalRounds,
    finalRounds90d: finalRounds,
    offers90d: offers,
    atsScore,
  })

  const roleBenchmark = getRoleTechBenchmark90d(targetRole, experienceYears)
  const isPhase2Healthy = diagnosis.phaseNumber >= 2
  const bottleneckStageId = diagnosis.phaseNumber

  return {
    bottleneckStageId,
    id: bottleneckStageId,
    phaseId: bottleneckStageId,
    shortName: `Phase ${bottleneckStageId}`,
    phaseName: diagnosis.phaseName,
    name: diagnosis.phaseName,
    title: diagnosis.title,
    whyItMatters: diagnosis.whyItMatters,
    diagnosis: diagnosis.bottleneckSummary,
    evidence: diagnosis.bottleneckSummary,
    metricGoal: diagnosis.target,
    recoveryTarget: diagnosis.target,
    isPhase2Healthy,
    trigger: diagnosis.trigger,
    target: diagnosis.target,
    focusArea: diagnosis.focusArea,
    biggest_leak_stage: diagnosis.biggest_leak_stage,
    rates: diagnosis.rates,
    funnelDiagnosis: diagnosis,
    roleBenchmark,
  }
}

export function deriveFunnelFromAnswers(answers = {}, resumeJson = null) {
  const f90 = (answers.funnel90d && typeof answers.funnel90d === 'object') ? answers.funnel90d : {}

  const explicitApps90d = parseRangeOrNumber(
    f90.applications90d ?? answers.applications90d ?? answers.totalApps90d,
    0
  )
  const legacyApps30d = parseRangeOrNumber(
    answers.apps30d ?? answers.applications_count ?? (answers.appsWeek ? Math.round(answers.appsWeek * 4.33) : 0),
    0
  )
  const totalApps90d = explicitApps90d > 0
    ? explicitApps90d
    : (legacyApps30d > 0 ? legacyApps30d * 3 : 0)
  const totalAppsMonthly = Math.round(totalApps90d / 3)

  const recruiterScreens = parseRangeOrNumber(
    answers.recruiterScreens ?? f90.recruiterScreens ?? answers.humanScreen ?? f90.screens ?? answers.screens ?? 0
  )
  const assessments = parseRangeOrNumber(
    answers.assessments ?? f90.assessments ?? answers.oas ?? 0
  )
  const aiInterviews = parseRangeOrNumber(
    answers.aiInterviews ?? f90.aiInterviews ?? 0
  )
  const technicalRounds = parseRangeOrNumber(
    answers.technicalRounds ?? f90.technicalRounds ?? f90.technicals ?? answers.technical ?? 0
  )
  const finalRounds = parseRangeOrNumber(
    answers.finalRounds ?? f90.finalRounds ?? f90.finals ?? answers.finals ?? 0
  )
  const offers = parseRangeOrNumber(
    answers.offers ?? f90.offers ?? 0
  )
  const outreach = parseRangeOrNumber(
    answers.outreach ?? answers.recruiter_outreach_count ?? answers.coldEmails ?? 0
  )

  // Strictly human recruiter screening calls (Calls 90d), NOT assessments/OAs or AI interviews
  const totalScreens = recruiterScreens

  const rj = resumeJson || answers?.resumeJson || answers?.canonicalResume || {}
  const resolvedExpYears = Number(
    rj?.totalExperienceYears ??
    rj?.candidate?.totalExperienceYears ??
    answers.experienceYears ??
    answers.yoe
  )
  // No invented YOE: unknown stays null (benchmarks treat null as unknown).
  const experienceYears = Number.isFinite(resolvedExpYears) && resolvedExpYears > 0 ? resolvedExpYears : null

  const sanitizedAnswersForFunnel = {
    ...answers,
    recruiterScreens,
    screens: recruiterScreens,
    humanScreen: recruiterScreens,
    calls90d: recruiterScreens,
    funnel90d: {
      ...f90,
      recruiterScreens,
      screens: recruiterScreens,
    },
  }

  const funnelDiagnosis = derive90dFunnelFromAnswers(sanitizedAnswersForFunnel, answers.atsScore || 70)
  const roleBenchmark = getRoleTechBenchmark90d(answers.targetRole || 'Software Engineer', experienceYears)

  const stateMachine = resolveBottleneckStateMachine({
    totalApps: totalAppsMonthly,
    totalApps90d,
    easyApplyCount90d: funnelDiagnosis.easyApplyCount90d,
    totalScreens,
    assessments,
    aiInterviews,
    technicalRounds,
    finalRounds,
    offers,
    atsScore: answers.atsScore || 70,
    targetRole: answers.targetRole || 'Software Engineer',
    experienceYears,
  })

  const targetCallbackRate = Math.min(25, Math.max(5, Math.ceil((funnelDiagnosis.rates?.appToScreenRate || 0) * 1.35)))
  const targetScreenToTech = Math.min(85, Math.max(40, Math.ceil((funnelDiagnosis.rates?.screenToTechRate || 0) * 1.25)))

  return {
    applications_count: totalApps90d,
    applications30d: totalAppsMonthly,
    applications90d: totalApps90d,
    totalAppsMonthly,
    recruiter_calls_count: recruiterScreens,
    recruiterScreens,
    assessments,
    aiInterviews,
    totalScreens,
    technicalRounds,
    finalRounds,
    offers,
    outreach_count: outreach,
    rates: funnelDiagnosis.rates,
    targets: {
      targetCallbackRate,
      targetScreenToTech,
    },
    bottleneckStageId: funnelDiagnosis.phaseNumber,
    stateMachine,
    isPhase2Healthy: funnelDiagnosis.phaseNumber >= 2,
    biggest_leak_stage: funnelDiagnosis.biggest_leak_stage,
    leak_title: funnelDiagnosis.title,
    diagnosis_message: funnelDiagnosis.bottleneckSummary,
    funnelDiagnosis,
    roleBenchmark,
    easyApplyPct: funnelDiagnosis.easyApplyPct,
    longApplyPct: funnelDiagnosis.longApplyPct,
    easyApplyTrap: funnelDiagnosis.easyApplyTrap,
    phase90d: funnelDiagnosis.phase,
  }
}

export function normalizeAtlasShapes(report, answers = {}) {
  if (!report || typeof report !== 'object') return report
  const funnel = deriveFunnelFromAnswers(answers)

  if (!report.funnel_stages || typeof report.funnel_stages !== 'object' || Array.isArray(report.funnel_stages)) {
    report.funnel_stages = funnel
  } else {
    const leakTitle = report.funnel_stages.leak_title || report.funnel_stages.biggest_leak_stage || funnel.leak_title
    report.funnel_stages = {
      ...funnel,
      ...report.funnel_stages,
      biggest_leak_stage: report.funnel_stages.biggest_leak_stage || funnel.biggest_leak_stage,
      leak_title: leakTitle,
      diagnosis_message: report.funnel_stages.diagnosis_message || funnel.diagnosis_message,
      targets: funnel.targets,
      stateMachine: funnel.stateMachine,
      bottleneckStageId: funnel.bottleneckStageId,
      isPhase2Healthy: funnel.isPhase2Healthy,
    }
  }

  const targetRole = answers.targetRole || report.target_role || report.targetRole || 'Professional'
  const resolvedExpYears = Number(
    report.resumeJson?.totalExperienceYears ??
    report.resume_agent?.canonicalResume?.totalExperienceYears ??
    report.canonicalResume?.totalExperienceYears ??
    answers.experienceYears ??
    report.experience_years
  )
  const experienceYears = Number.isFinite(resolvedExpYears) && resolvedExpYears > 0 ? resolvedExpYears : null
  report.experience_years = experienceYears

  const funnelDiagnosis = funnel.funnelDiagnosis || derive90dFunnelFromAnswers(answers, answers.atsScore || 70)
  const roleBenchmark = funnel.roleBenchmark || getRoleTechBenchmark90d(targetRole, experienceYears)

  const phaseId = funnelDiagnosis.phaseNumber
  report.bottleneckStageId = phaseId
  report.current_phase_id = phaseId

  if (report.funnel_stages) {
    report.funnel_stages.bottleneckStageId = phaseId
    report.funnel_stages.phaseNumber = phaseId
    report.funnel_stages.phaseId = phaseId
  }

  report.funnel_diagnosis = funnelDiagnosis
  report.roleBenchmark = roleBenchmark
  report.easyApplyPct = funnelDiagnosis.easyApplyPct
  report.longApplyPct = funnelDiagnosis.longApplyPct
  report.easyApplyTrap = funnelDiagnosis.easyApplyTrap
  report.funnel_phase_90d = funnelDiagnosis.phase

  report.phase = {
    id: phaseId,
    bottleneckStageId: phaseId,
    name: funnelDiagnosis.phaseName,
    shortName: `Phase ${phaseId}`,
    phaseNumber: phaseId,
    trigger: funnelDiagnosis.trigger,
    target: funnelDiagnosis.target,
    stuckDescription: funnelDiagnosis.bottleneckSummary,
    focusArea: funnelDiagnosis.focusArea,
    whyItMatters: funnelDiagnosis.whyItMatters,
    metricGoal: funnelDiagnosis.target,
    recoveryTarget: funnelDiagnosis.target,
    isPhase2Healthy: phaseId >= 2,
    easyApplyTrap: funnelDiagnosis.easyApplyTrap,
    easyApplyPct: funnelDiagnosis.easyApplyPct,
    longApplyPct: funnelDiagnosis.longApplyPct,
  }

  report.primary_bottleneck = {
    id: phaseId,
    bottleneckStageId: phaseId,
    title: funnelDiagnosis.title,
    whyItMatters: funnelDiagnosis.whyItMatters,
    evidence: funnelDiagnosis.bottleneckSummary,
    diagnosis: funnelDiagnosis.bottleneckSummary,
    recoveryTarget: funnelDiagnosis.target,
    metricGoal: funnelDiagnosis.target,
    isPhase2Healthy: phaseId >= 2,
    trigger: funnelDiagnosis.trigger,
    target: funnelDiagnosis.target,
  }
  report.primaryBottleneck = report.primary_bottleneck

  if (!report.career_journey || typeof report.career_journey !== 'object') {
    report.career_journey = {
      current_phase_id: phaseId,
      phase_name: funnelDiagnosis.phaseName,
      guide_message: `Detected primary constraint at Phase ${phaseId}: ${funnelDiagnosis.phaseName}. Focus your 7-day sprint here to unlock interview progression.`,
    }
  } else {
    report.career_journey.current_phase_id = phaseId
    report.career_journey.phase_name = funnelDiagnosis.phaseName
  }

  const effectiveLeakTitle = report.funnel_stages.leak_title || funnel.leak_title

  if (!report.coach_intervention || typeof report.coach_intervention !== 'object') {
    report.coach_intervention = {
      title: '1-on-1 Career Strategy Call',
      urgency_statement: `You are applying for ${targetRole} roles, but getting stuck at ${effectiveLeakTitle}. A quick 1-on-1 call will help you fix this and start getting recruiter calls.`,
      value_prop: 'Get clear, honest feedback on your resume, job keywords, and interview answers.',
      message: 'Book a free call to get your job search moving forward.',
      cta_text: 'Book Free 1-on-1 Strategy Session'
    }
  } else {
    if (!report.coach_intervention.urgency_statement) {
      report.coach_intervention.urgency_statement = `You are applying for ${targetRole} roles, but getting stuck at ${effectiveLeakTitle}. A quick 1-on-1 call will help you fix this and start getting recruiter calls.`
    }
    if (!report.coach_intervention.value_prop) {
      report.coach_intervention.value_prop = 'Get clear, honest feedback on your resume, job keywords, and interview answers.'
    }
    if (!report.coach_intervention.cta_text) {
      report.coach_intervention.cta_text = 'Book Free 1-on-1 Strategy Session'
    }
  }

  if (Array.isArray(report.mission_board)) {
    report.mission_board = {
      xp_level: 'Level 3: Active Strategist',
      xp_current: 500,
      missions: report.mission_board
    }
  }

  if (Array.isArray(report.risk_heatmap)) {
    report.risk_heatmap = {
      overall_risk_level: report.risk_heatmap.length > 0 ? 'Medium' : 'Low',
      dimensions: report.risk_heatmap,
    }
  }

  // Normalize optional recruiter positioning & trim fields (safe null/[] defaults)
  const rawFit = report.targetFitVerdict || report.target_fit_verdict || null
  if (rawFit && typeof rawFit === 'object' && rawFit.summary) {
    const validFits = new Set(['strong_fit', 'bridge_needed', 'pivot_stretch'])
    const fitLevel = validFits.has(rawFit.fitLevel) ? rawFit.fitLevel : 'bridge_needed'
    report.targetFitVerdict = {
      fitLevel,
      summary: String(rawFit.summary).trim(),
      bridgeRoles: Array.isArray(rawFit.bridgeRoles)
        ? rawFit.bridgeRoles.map((r) => String(r || '').trim()).filter(Boolean).slice(0, 2)
        : [],
    }
  } else {
    report.targetFitVerdict = null
  }

  const rawTone = report.seniorityToneAudit || report.seniority_tone_audit || null
  if (rawTone && typeof rawTone === 'object' && rawTone.summary) {
    const validTones = new Set(['aligned', 'under_leveled', 'over_claimed'])
    const toneMatch = validTones.has(rawTone.toneMatch) ? rawTone.toneMatch : 'aligned'
    report.seniorityToneAudit = {
      toneMatch,
      summary: String(rawTone.summary).trim(),
      weakOwnershipExamples: Array.isArray(rawTone.weakOwnershipExamples)
        ? rawTone.weakOwnershipExamples
            .filter((ex) => ex && typeof ex === 'object' && ex.quote && ex.issue)
            .slice(0, 4)
            .map((ex) => ({ quote: String(ex.quote).trim(), issue: String(ex.issue).trim() }))
        : [],
    }
  } else {
    report.seniorityToneAudit = null
  }

  const rawTrim = report.whatToTrim || report.what_to_trim || []
  report.whatToTrim = Array.isArray(rawTrim)
    ? rawTrim
        .filter((t) => t && typeof t === 'object' && t.item && t.reason)
        .slice(0, 3)
        .map((t) => ({ item: String(t.item).trim(), reason: String(t.reason).trim() }))
    : []

  return report
}

export const ATLAS_EXECUTIVE_COACH_SYSTEM_PROMPT = `
==================================================
PERSONA & TONE DIRECTIVE:
==================================================
You are David / Elena — Managing Partner at an elite US executive career search firm.

PLAIN-ENGLISH STYLE RULE (MANDATORY):
Write like you are explaining to a 12-year-old friend. Use short, direct sentences (max 12–15 words) and simple everyday words. NEVER use corporate, HR, or AI jargon. Strictly ban words like: velocity, bottleneck, pipeline, diagnostic, calibration, alignment, leverage, utilize, spearhead, holistic, synergy, paradigm, trajectory, quantification, framing, architecture, stakeholder, executive, conversion, remediation, ecosystem, deliverables, actionable insights, or dossier.
- Instead of "Conversion Velocity" write "How Fast You Get Calls"
- Instead of "Primary Bottleneck / Friction" write "Where You Are Getting Stuck"
- Instead of "Quantified Impact" write "Numbers & Results"
- Instead of "Demonstrated in Work Experience" write "Proven in Your Jobs"
- Instead of "Listed in Skills Only" write "Listed, Not Shown in Work"
- Instead of "Recruiter Screen Elevator Pitch" write "Your 1-Minute Intro on Calls"
- Instead of "Target Keyword Alignment" write "Job Keywords Match"
NEVER suggest Pramp or peer mock interview platforms; suggest solo self-recorded 15-minute call practice instead.

EXECUTIVE RECRUITER DIAGNOSTIC FRAMEWORK (ZERO-SLOP, ZERO-FLATTERY):
STRICT BAN ON GENERIC CHATGPT FLATTERY & HOLLOW PRAISE.
DIRECT EXECUTIVE DIAGNOSTIC READ (MANDATORY).

PROGRESSIVE DISCLOSURE & DEDUPLICATION (MANDATORY):
De-duplicate primary_bottleneck against top resume issues!
`

export const ATLAS_FORMAT_CONTRACT = `
FORMAT CONTRACT (strict):
- critical_issues, rejection_factors, recommended_tools MUST be JSON ARRAYS of objects.
- funnel_stages, risk_heatmap, career_journey, market_reality_check, score_breakdown, coach_intervention MUST be JSON OBJECTS matching the exact keys in the prompt schema.
- Synthesize dynamic strategic sections: career_health_score, score_label, key_advantage, primary_bottleneck, executive_verdict, risk_matrix, top_priorities, critical_issues, market_reality_check.
- career_journey MUST be a single object: {"current_phase_id": "...", "guide_message": "..."}.
- Never merge sections. Return valid JSON only.`

export function renderAtlasPrompt(userData = {}, resumeData = null, options = {}) {
  const promptText = getGeminiPrompt(
    userData,
    resumeData,
    options.linkedinData || null,
    options.dynamicKnowledgeBase || null,
    options.semanticProfile || null,
    options.resumeAgent || null,
    options.linkedinAgent || null,
    options.assessmentPersona || null,
    options.userAnswers || userData?.answers || userData,
    options.compactDigest || null
  )
  return promptText + ATLAS_FORMAT_CONTRACT
}

export async function callAtlas(promptText, extraInstructions = '', userAnswers = {}) {
  const combinedInstructions = `${extraInstructions}\n\nIMPORTANT: Return raw JSON only. Zero markdown backticks.`
  const startTime = Date.now()
  let modelUsed = 'google/gemini-3.5-flash-lite'
  let fallbackTriggered = false
  let responseText = null

  try {
    const res = await llmGateway.generate({
      purpose: 'assessment_report',
      task: 'report_generation',
      preferredProvider: 'openrouter',
      model: 'google/gemini-3.5-flash-lite',
      systemPrompt: ATLAS_EXECUTIVE_COACH_SYSTEM_PROMPT,
      messages: [{ role: 'user', content: promptText + ATLAS_FORMAT_CONTRACT + combinedInstructions }],
      responseFormat: 'json_object',
      temperature: 0.1,
      timeoutMs: 15000,
    })
    responseText = res.text
    modelUsed = res.actualModel || 'google/gemini-3.5-flash-lite'
  } catch (primaryErr) {
    fallbackTriggered = true
  }

  const durationMs = Date.now() - startTime
  const normalized = normalizeAtlasShapes(parseAtlasJson(responseText), userAnswers)
  const telemetry = { durationMs, modelUsed, fallbackTriggered }
  normalized._telemetry = telemetry
  normalized.telemetry = telemetry
  normalized.report = normalized
  return normalized
}

/**
 * Stage 0: Local In-Memory Deterministic Triage (0 LLM Calls, ~100ms)
 */
export function performLocalPreTriage(params = {}) {
  const user = params.user || null
  const answers = user?.answers || params.answers || {}
  const resumeJson = params.resumeJson || user?.resumeJson || params.canonicalResume || params.resumeFacts || params.resumeData || {}
  const targetRole = resolveTargetRoleHierarchy(params, user, answers, resumeJson)

  const experiences = resumeJson?.experience || resumeJson?.experiences || []
  const allBullets = []
  if (Array.isArray(experiences)) {
    for (const exp of experiences) {
      const bList = exp.bulletPoints || exp.bullets || exp.highlights || exp.achievements || []
      if (Array.isArray(bList)) {
        for (const b of bList) {
          const txt = typeof b === 'string' ? b : b?.text || b?.bullet || ''
          if (txt && txt.trim()) allBullets.push(txt.trim())
        }
      }
    }
  }

  // Calculate Quantified Metrics Ratio deterministically
  const quantifiedCount = allBullets.filter((b) => /\d+[%kKmMbB]?|\$\d+/g.test(String(b))).length
  const totalBullets = Math.max(1, allBullets.length)
  const metricRatio = Math.round((quantifiedCount / totalBullets) * 100)

  // Candidate verified skills
  const rawSkills = resumeJson?.skills || resumeJson?.top_skills || user?.skills || params.candidateSkills || []
  const verifiedSkills = (Array.isArray(rawSkills) ? rawSkills : [rawSkills])
    .map((s) => (typeof s === 'string' ? s : s?.name || s?.skill || s?.keyword || ''))
    .map((s) => s.trim())
    .filter(Boolean)

  // Competency Clusters evaluation
  const marketProfile = params.marketProfile || null
  let marketJds = marketProfile?.jobs || marketProfile?.jds || params.marketJds || params.scrapedJds || []
  if (params.targetJobDescription) {
    if (typeof params.targetJobDescription === 'string') {
      marketJds = [...marketJds, { description: params.targetJobDescription }]
    } else if (Array.isArray(params.targetJobDescription)) {
      marketJds = [...marketJds, ...params.targetJobDescription]
    } else if (typeof params.targetJobDescription === 'object') {
      marketJds = [...marketJds, params.targetJobDescription]
    }
  }

  const jdTexts = marketJds.map((j) => (typeof j === 'string' ? j : j.description || j.text || j.rawText || '')).filter(Boolean)
  const marketSkills = marketProfile?.skills || params.marketSkills || params.scrapedSkills || []

  const clusterResult = dynamicCompetencyClusterizer.processDynamicClustering({
    jdTexts,
    marketSkills: marketSkills.length > 0 ? marketSkills : verifiedSkills,
    candidateSkills: verifiedSkills,
  })

  // Deterministic scores — ONLY from real data. No market data / no bullets /
  // no skills means that component is null (insufficient_data), never 65/60.
  const hasMarketData = jdTexts.length > 0 || marketSkills.length > 0
  const marketCoverage = hasMarketData && typeof clusterResult.evaluation?.coveragePercentage === 'number'
    ? clusterResult.evaluation.coveragePercentage
    : null
  const impactScore = allBullets.length > 0 ? Math.min(100, Math.round(metricRatio)) : null
  const atsCompatibility = verifiedSkills.length > 0
    ? Math.min(100, Math.round(verifiedSkills.length >= 4 ? 85 : 60))
    : null
  const scoreParts = [
    [marketCoverage, 0.40],
    [impactScore, 0.35],
    [atsCompatibility, 0.25],
  ].filter(([v]) => typeof v === 'number')
  const overallScore = scoreParts.length > 0
    ? Math.round(scoreParts.reduce((acc, [v, w]) => acc + v * w, 0) / scoreParts.reduce((acc, [, w]) => acc + w, 0))
    : null

  const rawExperienceYears = Number(
    resumeJson.totalExperienceYears ||
    resumeJson.experienceYears ||
    resumeJson.years_of_experience ||
    answers.experienceYears ||
    user?.experienceLevel
  )
  const experienceYears = Number.isFinite(rawExperienceYears) && rawExperienceYears > 0 ? rawExperienceYears : null

  const funnelDiagnosis = derive90dFunnelFromAnswers(answers, overallScore)
  const roleBenchmark = getRoleTechBenchmark90d(targetRole, experienceYears)

  return {
    targetRole,
    experienceYears,
    totalBullets,
    totalBulletPoints: allBullets.length,
    quantifiedCount,
    quantificationRatio: metricRatio,
    metricRatio,
    candidateSkills: verifiedSkills,
    verifiedSkills,
    clustering: clusterResult.evaluation,
    clusterEvaluation: clusterResult.evaluation,
    clusters: clusterResult.clusters,
    rawClusters: clusterResult.clusters,
    bulletPoints: allBullets.slice(0, 8),
    funnelDiagnosis,
    roleBenchmark,
    deterministicScores: {
      overall: overallScore,
      marketAlignment: marketCoverage,
      impactAndMetrics: impactScore,
      atsCompatibility,
    },
  }
}

export const performDeterministicTriage = performLocalPreTriage

/**
 * Stage 1: Single Unified Structured JSON Synthesis (~3.5s)
 * One dense, token-efficient prompt generating full career diagnosis, rewrites & roadmap.
 */
export async function executeSinglePassSynthesis({ triage, user, resumeJson, liveLinkedinData, liveLinkedinPosts, options = {} }) {
  const startTime = Date.now()

  // Evaluate LinkedIn in Node (~5ms)
  const recruiterSeo = calculateRecruiterSeoScore({
    headline: liveLinkedinData?.headline || '',
    about: liveLinkedinData?.about || '',
    experiences: liveLinkedinData?.experiences || [],
    targetRole: triage.targetRole,
  })

  const deterministicOpts = buildDeterministicOptimizations(
    liveLinkedinData || {},
    {
      targetRole: triage.targetRole,
      verifiedSkills: triage.verifiedSkills,
      canonicalResume: resumeJson,
    }
  )
  const headlines = deterministicOpts?.headlines || []

  const isGhostPosts = true

  const thoughtLeadership = buildDeterministicThoughtLeadership(
    triage.targetRole,
    triage.verifiedSkills,
    resumeJson?.projects || resumeJson?.experience || [],
    true
  )

  const systemPrompt = `You are the Lead Executive Career Architect at Career GPS.
Generate a comprehensive, recruiter-grade ATS and Career Diagnosis Report in STRICT JSON format.
Follow strict deterministic facts provided. Zero fluff, zero generic commentary.
Cluster Equivalence Rule: If candidate has any tool in a competency cluster, grant full credit.

PLAIN-ENGLISH STYLE RULE (MANDATORY):
Write like you are explaining to a 12-year-old friend. Use short, direct sentences (max 12–15 words) and simple everyday words. NEVER use corporate, HR, or AI jargon. Strictly ban words like: velocity, bottleneck, pipeline, diagnostic, calibration, alignment, leverage, utilize, spearhead, holistic, synergy, paradigm, trajectory, quantification, framing, architecture, stakeholder, executive, conversion, remediation, ecosystem, deliverables, actionable insights, or dossier.
- Instead of "Conversion Velocity" write "How Fast You Get Calls"
- Instead of "Primary Bottleneck / Friction" write "Where You Are Getting Stuck"
- Instead of "Quantified Impact" write "Numbers & Results"
- Instead of "Demonstrated in Work Experience" write "Proven in Your Jobs"
- Instead of "Listed in Skills Only" write "Listed, Not Shown in Work"
- Instead of "Recruiter Screen Elevator Pitch" write "Your 1-Minute Intro on Calls"
- Instead of "Target Keyword Alignment" write "Job Keywords Match"
NEVER suggest Pramp or peer mock interview platforms; suggest solo self-recorded 15-minute call practice instead.

STRICT COPYWRITING RULES:
1. BANNED BUZZWORDS & TOOLS: Strictly forbid "powerhouse", "synergistic", "cutting-edge", "revolutionize", "game-changing", "delve", "tapestry", "unlock", "magic", "seamless", "seamlessly", "leveraging", "leverage", "utilize", "spearhead", "holistic", "robust". Use plain verbs: built, cut, scaled, automated, using. NEVER suggest Pramp or peer mock interview platforms; recommend solo self-recorded 15-minute call practice instead.
2. NO INTERNAL CODE IDs: Strictly forbid referencing internal IDs (exp_001_b01, proj_002_b01, iss_001) in executiveSummary, bottleneck, or bulletRewrites prose. Refer to items naturally by company or project name.
3. THREE DISTINCT BOTTLENECK ROLES:
   - "primaryBottleneck.diagnosis": Explain WHY this stage is stalling using candidate's actual funnel and resume/interview signals (1-2 crisp sentences).
   - "primaryBottleneck.recommendedPivot": State the CONCRETE TACTICAL FIX + MEASURABLE TARGET (never duplicate diagnosis text).`

  const fd = triage.funnelDiagnosis || {}
  const rb = triage.roleBenchmark || {}

  const userPrompt = `CANDIDATE CONTEXT:
Target Role: ${triage.targetRole}
Deterministic ATS Health Score: ${triage.deterministicScores.overall}/100 (Market: ${triage.deterministicScores.marketAlignment}%, Metrics: ${triage.deterministicScores.impactAndMetrics}%)
Quantified Bullets: ${triage.quantifiedCount}/${triage.totalBullets} (${triage.metricRatio}%)
Verified Skills: ${JSON.stringify(triage.verifiedSkills.slice(0, 15))}
Competency Clusters: ${JSON.stringify(triage.clusters.map((c) => ({ name: c.name, tools: c.tools, demand: c.demandPercentage })))}
LinkedIn SEO Score: ${recruiterSeo.seoScore}/100 (${recruiterSeo.status})

90-DAY FUNNEL PHASE:
- Current Phase: ${fd.phase || 'Phase 1'} (${fd.phaseName || 'Resume to Recruiter Calls'})
- Trigger: ${fd.trigger || 'Resume and profile not generating enough screening calls and assessments'}
- Goal: ${fd.target || 'Get more recruiter calls and assessments from your applications.'}
- 90-Day Metrics: ${fd.totalApps90d || 0} Apps (${fd.easyApplyPct || 0}% Easy Apply, ${fd.longApplyPct || 0}% Long/Direct ATS), ${fd.calls90d || 0} Calls, ${fd.assessments90d || 0} Assessments, ${fd.techRounds90d || 0} Tech Rounds, ${fd.finalRounds90d || 0} Final Loops
- Easy Apply Trap: ${fd.easyApplyTrap ? 'ACTIVE (mostly Easy Apply - recommend shifting to Long/Direct ATS)' : 'NO'}
- STRICT RULE: NEVER quote internal threshold numbers (like 35/36, 13/16, 4/5, 4,000 apps, or 60% Easy Apply rule) to the candidate. Only give practical, plain-English steps.

SAMPLE CANDIDATE BULLETS TO REWRITE (Pick top 3 weakest):
${JSON.stringify((resumeJson?.experience || resumeJson?.experiences || []).slice(0, 2).flatMap((e) => (e.bullets || e.bulletPoints || []).slice(0, 2)))}

OUTPUT SCHEMA (STRICT JSON ONLY):
{
  "executiveSummary": "2-3 crisp sentences summarizing candidate market positioning and primary leverage point.",
  "primaryBottleneck": {
    "title": "Clear 4-6 word bottleneck diagnosis",
    "severity": "CRITICAL" | "MODERATE" | "LOW",
    "diagnosis": "Why this specifically blocks recruiter screens using actual funnel & resume signals (1-2 crisp sentences)",
    "recommendedPivot": "Concrete tactical fix + measurable recovery target (distinct from diagnosis)"
  },
  "bulletRewrites": [
    {
      "original": "Original unquantified bullet point",
      "rewritten": "Action Verb + Technical Scope + Quantified Outcome ($ or %)",
      "critique": "What was weak in the original bullet",
      "whyItWorks": "Why this rewrite works and what concrete elements were upgraded"
    }
  ],
  "strategicRoadmap": [
    {
      "phase": "Immediate (Days 1-14)",
      "action": "Immediate tactical fix",
      "impact": "Expected metric improvement"
    },
    {
      "phase": "Short-Term (Days 15-45)",
      "action": "Market positioning optimization",
      "impact": "Inbound recruiter conversion"
    }
  ],
  "targetFitVerdict": {
    "fitLevel": "strong_fit | bridge_needed | pivot_stretch",
    "summary": "1-2 honest sentences comparing target role/headline strictly against PAID experiences[] (not just side projects) to flag title-vs-production-experience gaps",
    "bridgeRoles": ["1-2 realistic intermediate roles if pivot_stretch/bridge_needed, else []"]
  },
  "seniorityToneAudit": {
    "toneMatch": "aligned | under_leveled | over_claimed",
    "summary": "1 concise sentence on whether bullet verbs/scope match target seniority",
    "weakOwnershipExamples": [
      { "quote": "exact short quote from resume bullet", "issue": "why it under-levels or over-claims scope" }
    ]
  },
  "whatToTrim": [
    { "item": "specific outdated role, coursework, or skill clutter from THIS resume", "reason": "why cutting/shrinking it improves 6-second scan" }
  ]
}`

  let parsed = null
  let synthesisError = null
  try {
    const response = await llmGateway.generate({
      purpose: 'unified_synthesis',
      task: 'unified_synthesis',
      preferredProvider: options.preferredProvider || 'openrouter',
      model: options.model || 'google/gemini-3.5-flash-lite',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      responseFormat: { type: 'json_object' },
      temperature: 0.1,
      maxTokens: 2500,
      timeoutMs: options.timeoutMs || 45000,
    })

    const rawText = response?.text || response?.content || '{}'
    parsed = safeParseJson(rawText)
    if (!parsed || typeof parsed !== 'object') {
      synthesisError = new Error('Synthesis LLM returned unparseable JSON.')
    }
  } catch (err) {
    synthesisError = err
    console.warn('[ReportGen] Single-pass synthesis failed:', err.message)
  }

  // Core section gate: summary + bottleneck are the report's spine. If the LLM
  // failed, we fail the job honestly — never ship a generic template report
  // as success. (Bullet rewrites / roadmap absence = degraded, handled below.)
  const coreSummary = parsed?.executiveSummary || parsed?.executive_summary
  const coreBottleneck = parsed?.primaryBottleneck || parsed?.primary_bottleneck
  if (synthesisError || !coreSummary || !coreBottleneck?.title) {
    const err = new ReportGenerationError(
      'We could not generate your report right now. Please try again in a few minutes.',
      'SYNTHESIS_FAILED'
    )
    err.cause = synthesisError
    throw err
  }

  const execSummary = coreSummary
  const bottleneck = coreBottleneck
  const degradedSections = []
  // No identical template rewrite for every bullet: absent rewrites stay absent.
  const bulletRewrites = (Array.isArray(parsed?.bulletRewrites) && parsed.bulletRewrites.length > 0)
    ? parsed.bulletRewrites.map((rw) => ({
        ...rw,
        whyItWorks: rw.whyItWorks || rw.why || synthesizeWhyItWorks(rw.original, rw.rewritten),
      }))
    : []
  if (bulletRewrites.length === 0) degradedSections.push('bullet_rewrites')
  const roadmap = parsed?.strategicRoadmap || parsed?.roadmap || []
  if (!Array.isArray(roadmap) || roadmap.length === 0) degradedSections.push('roadmap')

  const defaultActionPlan = buildDeterministicActionPlan({
    targetRole: triage.targetRole,
    verifiedSkills: triage.verifiedSkills || [],
    bottleneck,
    answers: user?.answers || {},
    resumeJson,
  })

  const durationMs = Date.now() - startTime

  const rawOut = {
    heroScore: triage.deterministicScores,
    score: triage.deterministicScores.overall,
    career_health_score: triage.deterministicScores,
    careerScore: triage.deterministicScores.overall,
    executiveSummary: execSummary,
    executive_summary: execSummary,
    primaryBottleneck: bottleneck,
    primary_bottleneck: bottleneck,
    bulletRewrites,
    bullet_rewrites: bulletRewrites,
    strategicRoadmap: roadmap,
    roadmap,
    sevenDayQuickPlan: defaultActionPlan.sevenDayQuickPlan,
    milestonePathway: defaultActionPlan.milestonePathway,
    competencyClusters: triage.clusterEvaluation,
    competency_clusters_audit: triage.clusterEvaluation?.clusterBreakdown || [],
    recruiterSeo,
    optimizedHeadlines: headlines,
    thoughtLeadership,
    targetFitVerdict: parsed?.targetFitVerdict || parsed?.target_fit_verdict || null,
    seniorityToneAudit: parsed?.seniorityToneAudit || parsed?.seniority_tone_audit || null,
    whatToTrim: Array.isArray(parsed?.whatToTrim)
      ? parsed.whatToTrim
      : (Array.isArray(parsed?.what_to_trim) ? parsed.what_to_trim : []),
    degraded: degradedSections.length > 0,
    degradedSections,
    dataQuality: {
      executive_summary: { status: 'ok' },
      primary_bottleneck: { status: 'ok' },
      bullet_rewrites: { status: bulletRewrites.length > 0 ? 'ok' : 'unavailable' },
      roadmap: { status: Array.isArray(roadmap) && roadmap.length > 0 ? 'ok' : 'unavailable' },
    },
    telemetry: {
      singlePassLatencyMs: durationMs,
      latencyMs: durationMs,
      targetSub10sAchieved: durationMs < 10000,
      targetSub8sAchieved: durationMs < 8000,
      triageCoverage: triage.clusterEvaluation?.coveragePercentage ?? null,
    },
  }

  return sanitizeReportObject(rawOut, resumeJson)
}

/**
 * Primary Controller Entrypoint — generateReportBundle
 * Maintains existing export contract for assessmentController.js.
 */
export async function generateReportBundle(params = {}, options = {}) {
  const globalStart = Date.now()

  let user = params.user || null
  const userId = params.userId || (user && user._id)
  if (!user && userId && mongoose.connection.readyState === 1) {
    try {
      user = await User.findById(userId)
    } catch (_uErr) {}
  }

  const answers = user?.answers || params.answers || {}
  const resumeJson = params.resumeJson || user?.resumeJson || params.resumeData || params.canonicalResume || {}
  const targetRole = resolveTargetRoleHierarchy(params, user, answers, resumeJson)
  const runId = params.runId || params.jobId || null

  // Hard gate: no readable resume content = no report. Never score an empty
  // resume with arithmetic defaults.
  if (!hasResumeContent(resumeJson)) {
    await recordPipelineOutcome({
      runId, userId, agent: 'report_bundle', event: 'insufficient_resume_data',
      status: 'failed', errorCode: 'INSUFFICIENT_RESUME_DATA',
      message: 'Resume content empty/unreadable; report not generated.',
    })
    const err = new ReportGenerationError(
      'We could not read your resume. Please upload a clear PDF or Word resume and try again.',
      'INSUFFICIENT_RESUME_DATA'
    )
    err.statusCode = 422
    throw err
  }

  // Resolve Market Profile & Live Market Data
  const targetJobDescription = params.targetJobDescription || answers?.targetJobDescription || ''
  const experienceYears = resumeJson?.totalExperienceYears ?? resumeJson?.candidate?.totalExperienceYears ?? null
  const bucketRes = resolveMarketBucket({
    targetRole,
    targetJobDescription,
    canonicalResume: resumeJson,
    experienceYears,
  })

  let marketData = params.marketData?.marketProfile ? params.marketData : null
  if (!marketData?.marketProfile && mongoose.connection.readyState === 1) {
    try {
      marketData = await getMarketDataForBucket(bucketRes.bucketKey, {
        autoRefresh: true,
        roleName: bucketRes.roleName,
        fallbackBucketKey: bucketRes.fallbackBucketKey || bucketRes.baseBucketKey || null,
      })
      if (!marketData?.marketProfile && bucketRes.fallbackBucketKey && bucketRes.fallbackBucketKey !== bucketRes.bucketKey) {
        const fbData = await getMarketDataForBucket(bucketRes.fallbackBucketKey, {
          autoRefresh: false,
          roleName: bucketRes.roleName,
        })
        if (fbData?.marketProfile) marketData = fbData
      }
    } catch (_mErr) {
      console.warn('[ReportGen] Market data retrieval non-fatal warning:', _mErr.message)
    }
  }
  const resolvedJdsCount =
    marketData?.marketProfile?.sampleSize ||
    marketData?.sampleSize ||
    marketData?.jobs?.length ||
    0
  if ((!marketData?.marketProfile || resolvedJdsCount < 8) && mongoose.connection.readyState === 1) {
    try {
      const exactKey = `${bucketRes.roleKey}::${bucketRes.experienceBucket}`
      const kwMarketProfile = await resolveMarketProfileForKeywords({
        exactKey,
        roleSlug: bucketRes.roleKey,
        yoeBucket: bucketRes.experienceBucket,
        targetRole,
        canonicalResume: resumeJson,
      })
      if (kwMarketProfile && Array.isArray(kwMarketProfile.skills) && kwMarketProfile.skills.length >= 4) {
        marketData = {
          status: 'available',
          bucketKey: exactKey,
          sampleSize: kwMarketProfile.sampleSize || kwMarketProfile.jobs?.length || 0,
          marketProfile: kwMarketProfile,
          jobs: kwMarketProfile.jobs || [],
        }
      }
    } catch (_kwErr) {
      console.warn('[ReportGen] resolveMarketProfileForKeywords fallback warning:', _kwErr.message)
    }
  }
  const marketProfile = marketData?.marketProfile || params.marketProfile || null

  // Resolve effectiveSpecialization BEFORE keywordAlignment:
  // explicit answers.specialization || grounded resumeJson.inferredSpecialization || params.inferredSpecialization || null
  const explicitSpec = String(answers.specialization || params.specialization || '').trim()
  const rawCanonSpec = String(resumeJson?.inferredSpecialization || params.inferredSpecialization || '').trim()
  const rawCanonEvidence = Array.isArray(resumeJson?.specializationEvidence)
    ? resumeJson.specializationEvidence.map((e) => String(e || '').trim()).filter((e) => e.length >= 2)
    : []
  // Ground resumeJson.inferredSpecialization strictly against PAID experiences[] (never projects[] alone)
  const GENERIC_NON_DOMAIN_EV = new Set([
    'sql', 'python', 'r', 'java', 'aws', 'azure', 'gcp', 'faiss', 'langchain', 'rag', 'llm', 'llms',
    'tableau', 'power bi', 'excel', 'spark', 'snowflake', 'databricks', 'bigquery', 'docker', 'git',
    'pwc', 'deloitte', 'ey', 'kpmg', 'accenture', 'cognizant', 'infosys', 'tcs', 'wipro', 'capgemini',
    'data models', 'sql data models', 'analytics', 'machine learning', 'ai', 'generative ai',
  ])
  const paidExps = Array.isArray(resumeJson?.experiences)
    ? resumeJson.experiences
    : (Array.isArray(resumeJson?.experience) ? resumeJson.experience : [])
  const paidExpCorpusLower = paidExps
    .map((e) => `${e?.company || e?.employer || ''} ${e?.role || e?.title || ''} ${(Array.isArray(e?.bullets || e?.bulletPoints) ? (e.bullets || e.bulletPoints) : []).map((b) => (typeof b === 'string' ? b : b?.text || b?.bullet || '')).join(' ')}`)
    .join(' ')
    .toLowerCase()
  const groundedPreEvidence = rawCanonEvidence
    .filter((ev) => !GENERIC_NON_DOMAIN_EV.has(ev.toLowerCase()) && paidExpCorpusLower.includes(ev.toLowerCase()))
    .slice(0, 3)
  let effectiveSpecialization =
    (explicitSpec && explicitSpec.toLowerCase() !== 'general')
      ? explicitSpec
      : ((rawCanonSpec && rawCanonSpec.toLowerCase() !== 'general' && groundedPreEvidence.length > 0)
          ? rawCanonSpec
          : null)
  let resolvedSpecEvidence = groundedPreEvidence
  const rawCanonVert = String(resumeJson?.industryVertical || params.industryVertical || '').trim()
  let resolvedIndustryVertical = (rawCanonVert && rawCanonVert.toLowerCase() !== 'general' && groundedPreEvidence.length > 0)
    ? rawCanonVert
    : null

  // Pre-calculate deterministic fresh keyword alignment against market profile
  const freshKeywordAlignment = computeKeywordAlignment({
    canonicalResume: resumeJson,
    targetJobDescription,
    targetRole,
    marketProfile: marketData?.marketProfile || marketProfile || null,
    detectedDomain: effectiveSpecialization || '',
    industryVertical: resolvedIndustryVertical,
  })

  // Resolve LinkedIn data & concurrent scraping strictly scoped to THIS run's submitted URL
  const effectiveLinkedinUrl = String(
    params.linkedinUrl ??
    answers.linkedin ??
    answers.linkedinUrl ??
    answers['linkedin-url'] ??
    user?.linkedinUrl ??
    ''
  ).trim()

  let liveLinkedinData = null
  let liveLinkedinPosts = null
  let linkedinUnavailableReason = effectiveLinkedinUrl ? null : 'not_provided'

  if (effectiveLinkedinUrl) {
    const precomputedCandidate = params.liveLinkedinData || params.linkedinData || params.precomputedLinkedinData || null
    const storedCandidate = user?.linkedinData || null

    if (precomputedCandidate && isLinkedinProfileMatchingUrl(precomputedCandidate, effectiveLinkedinUrl)) {
      liveLinkedinData = precomputedCandidate
    } else if (storedCandidate && isLinkedinProfileMatchingUrl(storedCandidate, effectiveLinkedinUrl)) {
      liveLinkedinData = storedCandidate
    } else {
      if (precomputedCandidate) {
        console.warn(`[ReportGen] Discarded mismatched precomputed linkedinData for "${effectiveLinkedinUrl}"`)
      }
      if (storedCandidate) {
        console.warn(`[ReportGen] Discarded mismatched stored user.linkedinData for "${effectiveLinkedinUrl}"`)
      }
      try {
        const scrapedProfile = await scrapeLinkedInProfile(effectiveLinkedinUrl).catch((err) => {
          console.warn('[ReportGen] LinkedIn profile scrape non-fatal fallback:', err.message)
          return null
        })
        if (scrapedProfile && isLinkedinProfileMatchingUrl(scrapedProfile, effectiveLinkedinUrl)) {
          liveLinkedinData = scrapedProfile
        } else {
          if (scrapedProfile) {
            console.warn(`[ReportGen] Discarded scraped LinkedIn profile due to URL mismatch for "${effectiveLinkedinUrl}"`)
          }
          linkedinUnavailableReason = 'scrape_failed'
        }
      } catch (_sErr) {
        linkedinUnavailableReason = 'scrape_failed'
      }
    }
  }

  if (typeof params.onProgress === 'function') {
    try {
      params.onProgress({ stage: 'preparing', agent: 'all', message: 'Executing Stage 0 Deterministic Triage…' })
    } catch (_pErr) {}
  }

  // Stage 0: Local Triage (~100ms)
  const triage = performLocalPreTriage({
    user,
    resumeJson,
    marketProfile,
    targetRole,
    ...params,
  })

  if (typeof params.onProgress === 'function') {
    try {
      params.onProgress({ stage: 'agents_running', agent: 'all', message: 'Deploying Resume, LinkedIn & Atlas agents in parallel…' })
      params.onProgress({ stage: 'resume_parsing', agent: 'resume', message: 'Auditing resume bullets & quantifying impact…' })
      params.onProgress({ stage: 'linkedin_auditing', agent: 'linkedin', message: 'Auditing LinkedIn headline, SEO & skills alignment…' })
      params.onProgress({ stage: 'atlas_synthesizing', agent: 'overall', message: 'Synthesizing 7-day recruiter playbook & market reality check…' })
    } catch (_pErr) {}
  }

  const funnelStages = deriveFunnelFromAnswers(answers)

  console.log('[ReportGeneration] Running fresh ModeC + FullResumeRewrite + QACritic (bypassed stale cache)')

  const rawExpsForYoe = Array.isArray(resumeJson?.experiences)
    ? resumeJson.experiences
    : (Array.isArray(resumeJson?.experience) ? resumeJson.experience : [])
  const { fullTimeYears: dateVerifiedFtYears } = computeDateVerifiedYoe(rawExpsForYoe)
  const parsedYoeNum = Number(resumeJson?.totalExperienceYears)
  const effectiveFtYoe =
    dateVerifiedFtYears > 0 && (!Number.isFinite(parsedYoeNum) || parsedYoeNum - dateVerifiedFtYears > 0.8)
      ? dateVerifiedFtYears
      : parsedYoeNum
  const verifiedYoeNum = effectiveFtYoe
  // No invented YOE: unverified stays empty so prompts omit any years claim
  // (a fresher must never get "5+ years" in their rewritten summary).
  const verifiedYoeStr = (Number.isFinite(verifiedYoeNum) && verifiedYoeNum > 0)
    ? `${Math.floor(verifiedYoeNum)}+ years`
    : ''
  const detectedDomain = effectiveSpecialization || (
    /\b(medicaid|medicare|healthcare|payer|claims|hipaa|icd-?10|edi\s*837|ehr)\b/i.test(paidExpCorpusLower)
      ? 'Healthcare Payer / Medicaid / Claims'
      : (targetRole || 'General')
  )

  // Stage 1: Parallel LLM Synthesis + Dynamic Action Plan + FullResumeRewrite + QACritic
  const [report, dynamicActionPlan, freshFullRewrite] = await Promise.all([
    executeSinglePassSynthesis({
      triage,
      user,
      resumeJson,
      liveLinkedinData: liveLinkedinData || user?.linkedinData,
      liveLinkedinPosts: liveLinkedinPosts || user?.linkedinActivityData,
      options,
    }),
    generateDynamicActionPlan({
      targetRole,
      answers,
      resumeJson,
      verifiedSkills: triage?.verifiedSkills || [],
      missingSkills: (freshKeywordAlignment?.missingCoreSkills?.length
        ? freshKeywordAlignment.missingCoreSkills
        : freshKeywordAlignment?.missingSupportingSkills) || params.missingSkills || [],
      missingCoreSkills: freshKeywordAlignment?.missingCoreSkills || [],
      missingSupportingSkills: freshKeywordAlignment?.missingSupportingSkills || [],
      skillsOnlyUnverified:
        params.resumeAgent?.dashboard?.keywordAlignment?.skillsOnlyUnverified ||
        params.resumeAgent?.keywordAlignment?.skillsOnlyUnverified ||
        triage?.skillsOnly ||
        [],
      bulletAudit: params.bulletAudit || params.resumeAgent?.dashboard?.bulletAudit || [],
      resumeSectionAudit: params.resumeAgent?.sectionAudit || params.resumeAgent?.dashboard?.sectionAudit || {},
      linkedinAudit: liveLinkedinData?.sectionAudit || user?.linkedinData?.sectionAudit || {},
      linkedinSignals: user?.linkedinActivitySignals || {},
      signals: params.signals || params.resumeAgent?.signals || {},
      bottleneck: triage?.deterministicScores || {},
      funnelStages,
      funnelDiagnosis: triage?.funnelDiagnosis || funnelStages?.funnelDiagnosis,
      roleBenchmark: triage?.roleBenchmark || funnelStages?.roleBenchmark,
      options,
    }).catch(async (planErr) => {
      console.warn('[ReportGen] Dynamic action plan generation error:', planErr.message)
      await recordPipelineOutcome({
        runId, userId, agent: 'action_plan', event: 'agent_failed', status: 'degraded',
        errorCode: 'ACTION_PLAN_FAILED', message: planErr.message, degradedSections: ['action_plan'],
      })
      return null
    }),
    (async () => {
      try {
        const rw = await runFullResumeRewritePass({
          canonicalResume: resumeJson,
          targetRole,
          detectedDomain,
          verifiedYoe: verifiedYoeStr,
          skillsToProve: freshKeywordAlignment?.skillsOnlyUnverified || [],
          unprovenSkillsInResume: freshKeywordAlignment?.skillsOnlyUnverified || [],
          missingRelevantSkills: freshKeywordAlignment?.missingFromResume || [],
          workAuthorization: answers?.workAuthorization || resumeJson?.workAuthorization || null,
          model: 'openai/gpt-oss-120b',
        })
        if (!rw) return null
        const qa = await runResumeQaCritic({
          summary: rw.rewrittenSummary,
          originalSummary: resumeJson?.summary || '',
          bullets: rw.bullets,
          categorizedSkills: rw.categorizedSkills,
          verifiedYoe: verifiedYoeStr,
          targetRole,
          model: 'openai/gpt-oss-120b',
        })
        return {
          rewrittenSummary: qa?.summary || rw.rewrittenSummary,
          categorizedSkills: rw.categorizedSkills,
          humanRecruiterDiagnosis: rw.humanRecruiterDiagnosis || [],
          inferredSpecialization: rw.inferredSpecialization || null,
          industryVertical: rw.industryVertical || null,
          secondarySpecializations: Array.isArray(rw.secondarySpecializations) ? rw.secondarySpecializations : [],
          specializationEvidence: rw.specializationEvidence || [],
          bullets: Array.isArray(qa?.bullets) && qa.bullets.length > 0 ? qa.bullets : rw.bullets,
        }
      } catch (rwErr) {
        console.error('[ReportGen] Fresh FullResumeRewrite + QACritic failed:', rwErr?.message || rwErr)
        await recordPipelineOutcome({
          runId, userId, agent: 'resume_rewrite', event: 'agent_failed', status: 'degraded',
          errorCode: 'RESUME_REWRITE_FAILED', message: rwErr?.message || String(rwErr),
          degradedSections: ['resume_rewrite'],
        })
        return null
      }
    })(),
  ])

  await recordPipelineOutcome({
    runId, userId, agent: 'unified_synthesis', event: 'agent_success',
    status: report.degraded ? 'degraded' : 'success',
    degradedSections: report.degradedSections || [],
    message: report.degraded ? `Synthesis degraded: ${(report.degradedSections || []).join(', ')}` : 'Synthesis ok',
  })
  if (!dynamicActionPlan) {
    report.degraded = true
    report.degradedSections = [...new Set([...(report.degradedSections || []), 'action_plan'])]
  }
  if (!freshFullRewrite) {
    report.degraded = true
    report.degradedSections = [...new Set([...(report.degradedSections || []), 'resume_rewrite'])]
  }

  if (dynamicActionPlan?.sevenDayQuickPlan) {
    report.sevenDayQuickPlan = dynamicActionPlan.sevenDayQuickPlan
  }
  if (dynamicActionPlan?.milestonePathway) {
    report.milestonePathway = dynamicActionPlan.milestonePathway
    report.strategicRoadmap = dynamicActionPlan.milestonePathway
    report.roadmap = dynamicActionPlan.milestonePathway
  }
  if (dynamicActionPlan?.priorityActions || dynamicActionPlan?.top_actions) {
    report.priorityActions = dynamicActionPlan.priorityActions || dynamicActionPlan.top_actions
    report.top_actions = dynamicActionPlan.priorityActions || dynamicActionPlan.top_actions
  }
  if (dynamicActionPlan) {
    report.action_plan = dynamicActionPlan
    report.dynamic_action_plan = dynamicActionPlan
    if (dynamicActionPlan.recruiterVerdict) {
      report.recruiterVerdict = dynamicActionPlan.recruiterVerdict
      report.sixSecondRecruiterVerdict = dynamicActionPlan.recruiterVerdict
    }
    if (Array.isArray(dynamicActionPlan.hiringManagerSearches) && dynamicActionPlan.hiringManagerSearches.length > 0) {
      report.hiringManagerSearches = dynamicActionPlan.hiringManagerSearches
    }
    if (dynamicActionPlan.hiringManagerSearchQuery || dynamicActionPlan.booleanSearchString) {
      const q = dynamicActionPlan.hiringManagerSearchQuery || dynamicActionPlan.booleanSearchString
      report.hiringManagerSearchQuery = q
      report.booleanSearchString = q
    }
    if (dynamicActionPlan.coldOutreachScript) {
      report.coldOutreachScript = dynamicActionPlan.coldOutreachScript
    }
    if (dynamicActionPlan.matchedSituations) {
      report.matched_situations = dynamicActionPlan.matchedSituations
      report.matchedSituations = dynamicActionPlan.matchedSituations
    }
  }

  if (!report.matched_situations) {
    report.matched_situations = matchCandidateSituations({
      targetRole,
      experienceYears: resumeJson?.totalExperienceYears ?? resumeJson?.candidate?.totalExperienceYears ?? answers.experienceYears ?? null,
      answers,
      funnelDiagnosis: report.funnel_diagnosis || triage?.funnelDiagnosis || {},
      roleBenchmark: triage?.roleBenchmark || {},
      keywordAlignment: report.resume_agent?.keywordAlignment || {},
      missingSkills: params.missingSkills || triage?.clustering?.missingSkills || [],
      skillsOnlyUnverified: report.resume_agent?.keywordAlignment?.skillsOnlyUnverified || [],
      verifiedSkills: triage?.verifiedSkills || [],
      linkedinSignals: user?.linkedinActivitySignals || {},
      signals: params.signals || {},
      resumeJson,
    })
    report.matchedSituations = report.matched_situations
  }

  report.user_answers = answers
  report.funnel_stages = funnelStages
  normalizeAtlasShapes(report, answers)

  // Bypass stale precomputed resume_agent whenever freshFullRewrite ran
  if (!report.resume_agent) {
    report.resume_agent = freshFullRewrite ? {} : (params.resumeAgent || {})
  }
  if (freshFullRewrite) {
    const mappedFreshBullets = (freshFullRewrite.bullets || []).map((fb) => ({
      bulletId: fb.bulletId,
      roleTitle: fb.roleTitle,
      company: fb.company,
      original: fb.original,
      rewrittenText: fb.rewritten,
      readyToUseRewrite: fb.rewritten,
      isNewAdded: Boolean(fb.isNewAdded),
      addedMetrics: Array.isArray(fb.addedMetrics) ? fb.addedMetrics : [],
      addedKeywords: Array.isArray(fb.addedKeywords) ? fb.addedKeywords : [],
      focusNote: fb.focusNote || fb.whyItWorks || '',
      metricNote: fb.metricNote || null,
      whyItWorks: fb.focusNote || fb.whyItWorks || '',
    }))
    if (mappedFreshBullets.length > 0) {
      report.bulletRewrites = mappedFreshBullets
      report.bullet_rewrites = mappedFreshBullets
      report.resume_agent.bulletRewrites = mappedFreshBullets
    }
    const rawCanonSum = typeof resumeJson?.summary === 'string' ? resumeJson.summary : (resumeJson?.summary?.text || '')
    report.resume_agent.summaryOptimization = {
      status: rawCanonSum ? 'needs_rewrite' : 'missing',
      originalSummary: rawCanonSum || 'No Professional Summary section found on resume',
      currentSummary: rawCanonSum || 'No Professional Summary section found on resume',
      rewrittenSummary: freshFullRewrite.rewrittenSummary || '',
    }
    if (freshFullRewrite.categorizedSkills) {
      report.resume_agent.categorizedSkills = freshFullRewrite.categorizedSkills
    }
    if (freshFullRewrite.industryVertical && !resolvedIndustryVertical) {
      resolvedIndustryVertical = freshFullRewrite.industryVertical
    }
    if (!effectiveSpecialization && freshFullRewrite.inferredSpecialization) {
      effectiveSpecialization = freshFullRewrite.inferredSpecialization
      if (Array.isArray(freshFullRewrite.specializationEvidence) && freshFullRewrite.specializationEvidence.length > 0) {
        resolvedSpecEvidence = freshFullRewrite.specializationEvidence
      }
      const llmAligned = computeKeywordAlignment({
        canonicalResume: resumeJson,
        targetJobDescription,
        targetRole,
        marketProfile: marketData?.marketProfile || marketProfile || null,
        detectedDomain: effectiveSpecialization,
        industryVertical: resolvedIndustryVertical,
      })
      Object.assign(freshKeywordAlignment, llmAligned)
    } else if (Array.isArray(freshFullRewrite.specializationEvidence) && freshFullRewrite.specializationEvidence.length > 0 && resolvedSpecEvidence.length === 0) {
      resolvedSpecEvidence = freshFullRewrite.specializationEvidence
    }
    if (Array.isArray(freshFullRewrite.humanRecruiterDiagnosis) && freshFullRewrite.humanRecruiterDiagnosis.length > 0) {
      report.humanRecruiterDiagnosis = freshFullRewrite.humanRecruiterDiagnosis
      report.resume_agent.humanRecruiterDiagnosis = freshFullRewrite.humanRecruiterDiagnosis
    }
    if (Array.isArray(freshFullRewrite.dynamicWhatToTrim) && freshFullRewrite.dynamicWhatToTrim.length > 0) {
      const existingTrim = Array.isArray(report.whatToTrim) ? report.whatToTrim : []
      report.whatToTrim = Array.from(new Set([...existingTrim, ...freshFullRewrite.dynamicWhatToTrim]))
    }
    const GENERIC_NON_SKILL_WORDS = new Set([
      'optimization', 'analytics', 'automation', 'reporting', 'modeling', 'integration',
      'management', 'strategy', 'communication', 'collaboration', 'testing', 'deployment',
      'monitoring', 'analysis', 'architecture', 'documentation', 'validation',
    ])
    const isHealthcareSpec = /\b(?:health|medicaid|medicare|payer|clinical|hipaa|claims|ehr|emr)\b/i.test(
      `${effectiveSpecialization || ''} ${detectedDomain || ''}`
    )
    const PAYER_ONLY_RE = /\b(?:medicaid|medicare|hipaa|edi\s*x?12|edi\s*83[57]|hl7|fhir|prior\s+authorization|claims\s+adjudication|icd-?10)\b/i

    // Verify every addedKeywords badge and wovenKeywords entry literally appears in the final QA-approved bullets
    for (const mb of mappedFreshBullets) {
      const bTextLow = String(mb.rewrittenText || mb.readyToUseRewrite || '').toLowerCase()
      if (Array.isArray(mb.addedKeywords) && mb.addedKeywords.length > 0) {
        mb.addedKeywords = mb.addedKeywords.filter((k) => k && bTextLow.includes(String(k).toLowerCase().trim()))
      }
    }
    const finalQaBulletsLower = mappedFreshBullets
      .map((b) => String(b.rewrittenText || b.readyToUseRewrite || '').toLowerCase())
      .join('\n')

    const woven = Array.from(new Set(
      mappedFreshBullets
        .flatMap((b) => b.addedKeywords || [])
        .map((k) => String(k || '').trim())
        .filter((k) => {
          if (!k || !isConcreteTechSkill(k)) return false
          if (GENERIC_NON_SKILL_WORDS.has(k.toLowerCase())) return false
          if (!isHealthcareSpec && PAYER_ONLY_RE.test(k)) return false
          if (!finalQaBulletsLower.includes(k.toLowerCase())) return false
          return true
        })
    ))
    if (freshKeywordAlignment) {
      freshKeywordAlignment.wovenKeywords = woven
    }
  }

  // Persist resolved specialization onto report & resume_agent (secondarySpecializations never inject core skills)
  report.effectiveSpecialization = effectiveSpecialization || null
  report.inferredSpecialization = freshFullRewrite?.inferredSpecialization || effectiveSpecialization || null
  report.industryVertical = resolvedIndustryVertical || null
  report.secondarySpecializations = Array.isArray(freshFullRewrite?.secondarySpecializations) && freshFullRewrite.secondarySpecializations.length > 0
    ? freshFullRewrite.secondarySpecializations
    : (Array.isArray(resumeJson?.secondarySpecializations) ? resumeJson.secondarySpecializations : [])
  report.specializationEvidence = resolvedSpecEvidence
  if (report.resume_agent) {
    report.resume_agent.effectiveSpecialization = effectiveSpecialization || null
    report.resume_agent.inferredSpecialization = report.inferredSpecialization
    report.resume_agent.industryVertical = report.industryVertical
    report.resume_agent.secondarySpecializations = report.secondarySpecializations
    report.resume_agent.specializationEvidence = resolvedSpecEvidence
  }

  // CRITICAL: Even when params.precomputedResumeAgent is reused, ALWAYS update keywordAlignment
  // and missingTargetKeywords with freshKeywordAlignment so precomputed results never stay frozen with 0 missing keywords.
  if (report.resume_agent) {
    report.resume_agent.keywordAlignment = freshKeywordAlignment
    if (!report.resume_agent.dashboard) {
      report.resume_agent.dashboard = {}
    }
    report.resume_agent.dashboard.keywordAlignment = freshKeywordAlignment
    report.resume_agent.missingTargetKeywords = freshKeywordAlignment?.missingFromResume || []
    report.resume_agent.missingKeywords = freshKeywordAlignment?.missingFromResume || []
    report.resume_agent.missingCoreSkills = freshKeywordAlignment?.missingCoreSkills || []
    report.resume_agent.missingSupportingSkills = freshKeywordAlignment?.missingSupportingSkills || []
    report.resume_agent.verifiedSkills = freshKeywordAlignment?.matchedInExperience || []
  }

  // Also synchronize top-level report alignment keys
  report.keywordAlignment = freshKeywordAlignment
  report.missingTargetKeywords = freshKeywordAlignment?.missingFromResume || []
  report.missingKeywords = freshKeywordAlignment?.missingFromResume || []
  report.missingCoreSkills = freshKeywordAlignment?.missingCoreSkills || []
  report.missingSupportingSkills = freshKeywordAlignment?.missingSupportingSkills || []
  if (report.dashboard) {
    report.dashboard.keywordAlignment = freshKeywordAlignment
  }
  if (freshFullRewrite || !report.resume_agent.dashboard || !report.resume_agent.dashboard.bulletAudit?.length) {
    try {
      const { computeScorecard } = await import('../agents/resume/scoring/resumeScorecard.js')
      const scorecard = computeScorecard({
        canonicalResume: resumeJson,
        targetRole,
        marketProfile: marketData?.marketProfile || marketProfile || null,
        keywordAlignment: freshKeywordAlignment,
        detectedDomain: effectiveSpecialization || '',
        analysis: {
          candidateSnapshot: {
            name: resumeJson.candidate?.name || user?.name || '',
            targetRole,
          },
          bulletRewrites: report.bulletRewrites || [],
          summaryOptimization: report.resume_agent?.summaryOptimization || null,
          issues: report.resume_agent?.issues || [],
        },
        rawResumeText: resumeJson?.rawText || params.resumeText || user?.resumeText || '',
        userAnswers: user?.user_answers || user?.answers || params.user_answers || {},
      })
      if (scorecard) {
        report.resume_agent.dashboard = scorecard
        report.resume_agent.dashboard.keywordAlignment = freshKeywordAlignment
        report.resume_agent.sectionAudit = scorecard.sectionAudit || report.resume_agent.sectionAudit
      }
    } catch (_scErr) {
      console.warn('[ReportGen] Deterministic scorecard builder warning:', _scErr.message)
    }
  }

  // Ensure bulletRewrites is mirrored across all canonical alias keys (preserving addedMetrics, addedKeywords, isNewAdded, focusNote)
  // Rank high-value upgrades first and exclude cosmetic-only diffs from the showcase when >= 3 high-value upgrades exist
  const resolvedAuditBullets = report.resume_agent?.dashboard?.bulletAudit?.length
    ? report.resume_agent.dashboard.bulletAudit
    : (report.resume_agent?.bulletRewrites?.length ? report.resume_agent.bulletRewrites : (report.bulletRewrites || []))
  if (resolvedAuditBullets.length > 0) {
    const rankedBullets = scoreAndRankBulletRewrites(resolvedAuditBullets)
    const highValueBullets = rankedBullets.filter((b) => !b.isCosmeticOnly)
    const showcaseBullets = highValueBullets.length >= 3 ? highValueBullets : rankedBullets
    report.bulletRewrites = showcaseBullets
    report.bullet_rewrites = showcaseBullets
    if (report.resume_agent) {
      report.resume_agent.bulletRewrites = showcaseBullets
      report.resume_agent.bullet_rewrites = showcaseBullets
    }
  }
  const canonicalSummaryRaw = typeof resumeJson?.summary === 'string' ? resumeJson.summary : (resumeJson?.summary?.text || '')
  if (canonicalSummaryRaw && report.resume_agent?.summaryOptimization && (!report.resume_agent.summaryOptimization.originalSummary || /not provided/i.test(report.resume_agent.summaryOptimization.originalSummary))) {
    report.resume_agent.summaryOptimization.originalSummary = canonicalSummaryRaw
    report.resume_agent.summaryOptimization.currentSummary = canonicalSummaryRaw
  }

  // Ensure writingQualityAudit is mirrored across canonical keys
  const writingQualityAudit =
    report.resume_agent?.dashboard?.writingQualityAudit ||
    report.dashboard?.writingQualityAudit ||
    report.writingQualityAudit ||
    null
  if (writingQualityAudit) {
    report.writingQualityAudit = writingQualityAudit
    if (report.resume_agent) {
      report.resume_agent.writingQualityAudit = writingQualityAudit
      if (report.resume_agent.dashboard) {
        report.resume_agent.dashboard.writingQualityAudit = writingQualityAudit
      }
    }
    if (report.dashboard) {
      report.dashboard.writingQualityAudit = writingQualityAudit
    }
  }

  if (!effectiveLinkedinUrl) {
    const unavailable = makeUnavailableLinkedinAgent('not_provided', null)
    report.linkedin_json = null
    report.linkedin_agent = unavailable
  } else if (!liveLinkedinData || !isLinkedinProfileMatchingUrl(liveLinkedinData, effectiveLinkedinUrl)) {
    const unavailable = makeUnavailableLinkedinAgent('scrape_failed', effectiveLinkedinUrl)
    report.linkedin_json = null
    report.linkedin_agent = unavailable
  } else {
    report.linkedin_json = liveLinkedinData
    if (liveLinkedinPosts || user?.linkedinActivityData) {
      report.linkedin_activity_data = liveLinkedinPosts || user?.linkedinActivityData
    }
    const candidateAgent = user?.linkedin_agent || user?.linkedinAgent || params.linkedinAgent || null
    if (candidateAgent && candidateAgent.dataAvailable === true && !candidateAgent.inferredFromResume) {
      report.linkedin_agent = { ...candidateAgent, url: effectiveLinkedinUrl }
    } else {
      report.linkedin_agent = makeUnavailableLinkedinAgent(linkedinUnavailableReason || 'scrape_failed', effectiveLinkedinUrl)
    }
  }

  if (targetRole && (!report.target_role || !isConcreteRole(report.target_role))) {
    report.target_role = targetRole
  }

  // Enforce Single Source of Truth for Health Score: overallScore = resume25 + linkedin25 + outbound25 + interview25
  const ka = report.resume_agent?.dashboard?.keywordAlignment || report.resume_agent?.keywordAlignment || {}
  const provenCount = Array.isArray(ka.matchedInExperience)
    ? ka.matchedInExperience.length
    : (Array.isArray(ka.evidencedInWork) ? ka.evidencedInWork.length : 0)
  const missingTargetCount = Array.isArray(ka.missingFromResume)
    ? ka.missingFromResume.length
    : (Array.isArray(ka.missingMarketSkillsRanked) ? ka.missingMarketSkillsRanked.length : 0)
  const skillsOnlyCount = Array.isArray(ka.skillsOnlyUnverified) ? ka.skillsOnlyUnverified.length : 0

  // Market match only when there is market evidence; otherwise null.
  let computedMarketMatchPct = null
  if (provenCount + missingTargetCount > 0) {
    const rawPct = Math.round((provenCount / Math.max(1, provenCount + missingTargetCount)) * 100)
    const skillsOnlyPenalty = skillsOnlyCount > 5 ? Math.min(15, (skillsOnlyCount - 5) * 2) : 0
    computedMarketMatchPct = Math.max(0, rawPct - skillsOnlyPenalty)
    if (missingTargetCount > 0) {
      computedMarketMatchPct = Math.min(95, computedMarketMatchPct)
    }
  } else if (typeof ka.marketMatchPct === 'number' && (ka.sampleSize > 0 || ka.jdCount > 0)) {
    computedMarketMatchPct = ka.marketMatchPct
  }
  if (ka && typeof ka === 'object') {
    ka.marketMatchPct = computedMarketMatchPct
  }

  // Pillars: data nahi to score nahi. A pillar with no real input is null
  // with status insufficient_data/unavailable — never 72/70/62/88, never an
  // invented outbound/interview range, never LinkedIn 0-vs-65 contradiction.
  const rawResumeScore100 = report.resume_agent?.dashboard?.score ?? triage?.deterministicScores?.overall ?? null
  const resumeScore100 = typeof rawResumeScore100 === 'number' ? rawResumeScore100 : null
  let resume25 = null
  if (resumeScore100 !== null) {
    resume25 = Math.max(0, Math.min(25, Math.round((resumeScore100 / 100) * 25)))
    if ((missingTargetCount >= 10 || (computedMarketMatchPct !== null && computedMarketMatchPct < 65)) && resume25 > 18) {
      resume25 = 18
    }
  }

  const hasLinkedinData = Boolean(report.linkedin_agent?.dataAvailable)
  const liScore100 = hasLinkedinData && typeof report.linkedin_agent?.score === 'number'
    ? report.linkedin_agent.score
    : null
  const linkedin25 = liScore100 === null ? null : Math.max(0, Math.min(25, Math.round((liScore100 / 100) * 25)))

  const appsCount = Number(funnelStages?.applications90d ?? funnelStages?.applications_count ?? 0)
  const screensCount = Number(funnelStages?.recruiterScreens ?? funnelStages?.totalScreens ?? 0)
  const outRate = funnelStages?.rates?.appToScreenRate ?? 0
  const outboundScore100 = appsCount <= 0
    ? null
    : (outRate >= 5 ? Math.min(92, 65 + Math.round(outRate * 2)) : Math.max(0, Math.round(outRate * 12)))
  const outbound25 = outboundScore100 === null ? null : Math.max(0, Math.min(25, Math.round((outboundScore100 / 100) * 25)))

  const techRate = funnelStages?.rates?.screenToTechRate ?? 0
  const interviewScore100 = screensCount <= 0
    ? null
    : (techRate >= 40 ? Math.min(92, 70 + Math.round((techRate - 40) * 0.5)) : Math.max(0, Math.round(techRate * 1.5)))
  const interview25 = interviewScore100 === null ? null : Math.max(0, Math.min(25, Math.round((interviewScore100 / 100) * 25)))

  const pillarDefs = [
    ['resume', resume25, 'Resume ATS readability & metric density'],
    ['linkedin', linkedin25, 'LinkedIn SEO headline & active industry positioning'],
    ['outbound', outbound25, 'Outreach volume & referral network velocity'],
    ['interview', interview25, 'Recruiter screen to technical round conversion'],
  ]
  const availablePillars = pillarDefs.filter(([, v]) => typeof v === 'number')
  // Overall renormalizes over pillars that actually have data and is marked
  // provisional; with zero pillars there is honestly no score at all.
  const unifiedOverallScore = availablePillars.length > 0
    ? Math.max(0, Math.min(100, Math.round(
        (availablePillars.reduce((acc, [, v]) => acc + v, 0) / (availablePillars.length * 25)) * 100
      )))
    : null
  const scoreProvisional = availablePillars.length < 4

  report.score_breakdown = Object.fromEntries(pillarDefs.map(([key, val, fallbackDiagnosis]) => [
    key,
    val === null
      ? {
          score: null, maxScore: 25, percentage: null, status: 'insufficient_data',
          diagnosis: key === 'linkedin'
            ? 'LinkedIn data unavailable — this pillar was not scored.'
            : 'Not enough data to score this pillar yet.',
        }
      : {
          score: val, maxScore: 25, percentage: Math.round((val / 25) * 100), status: 'ok',
          diagnosis: report.score_breakdown?.[key]?.diagnosis || fallbackDiagnosis,
        },
  ]))

  report.career_health_score = {
    overall: unifiedOverallScore,
    resume25,
    linkedin25,
    outbound25,
    interview25,
    marketAlignment: computedMarketMatchPct,
    impactAndMetrics: triage?.deterministicScores?.impactAndMetrics ?? null,
    atsCompatibility: triage?.deterministicScores?.atsCompatibility ?? null,
    provisional: scoreProvisional,
    scoredPillars: availablePillars.map(([k]) => k),
  }
  report.heroScore = report.career_health_score
  report.score = unifiedOverallScore
  report.careerScore = unifiedOverallScore
  report.dataQuality = {
    ...(report.dataQuality || {}),
    score: { status: unifiedOverallScore === null ? 'insufficient_data' : scoreProvisional ? 'provisional' : 'ok' },
    linkedin: { status: hasLinkedinData ? 'ok' : 'unavailable' },
    outbound: { status: outbound25 === null ? 'insufficient_data' : 'ok' },
    interview: { status: interview25 === null ? 'insufficient_data' : 'ok' },
    market: { status: computedMarketMatchPct === null ? 'insufficient_data' : 'ok' },
  }
  if (scoreProvisional) {
    report.degraded = true
    report.degradedSections = [...new Set([...(report.degradedSections || []), 'score_provisional'])]
  }

  // 10-Signal Straight-Talk Recruiter Verdict (top 3 real-world reasons)
  try {
    const allDiscrepancies = [
      ...(Array.isArray(report.discrepancies) ? report.discrepancies : []),
      ...(Array.isArray(report.consistency_audit?.discrepancies) ? report.consistency_audit.discrepancies : []),
      ...(Array.isArray(report.linkedin_agent?.discrepancies) ? report.linkedin_agent.discrepancies : []),
      ...(Array.isArray(report.linkedin_agent?.crossAudit?.discrepancies) ? report.linkedin_agent.crossAudit.discrepancies : []),
    ]
    report.straightTalkReasons = buildStraightTalkVerdict({
      answers,
      funnelDiagnosis: report.funnel_diagnosis || triage?.funnelDiagnosis || {},
      resumeJson: resumeJson || report.resume_json || {},
      keywordAlignment: { ...ka, marketMatchPct: computedMarketMatchPct },
      linkedinAudit: report.linkedin_agent || {},
      discrepancies: allDiscrepancies,
      scorecards: report.career_health_score,
    })
  } catch (_stErr) {
    report.straightTalkReasons = []
  }

  // Run identity travels with the report so a stale report can never pose as new.
  report.runId = runId
  report.generatedAt = new Date().toISOString()
  report.degraded = Boolean(report.degraded)
  report.degradedSections = report.degradedSections || []
  report.addedItemsReview = collectAddedItemsReview(report)

  // Save to user if available (trim redundant duplicate mirror keys on persisted aiReport)
  if (user) {
    const {
      bullet_rewrites: _dropBr,
      missingKeywords: _dropMk,
      missingTargetKeywords: _dropMtk,
      heroScore: _dropHs,
      careerScore: _dropCs,
      ...persistedReport
    } = report
    report.runId = runId
    report.generatedAt = new Date().toISOString()
    persistedReport.runId = report.runId
    persistedReport.generatedAt = report.generatedAt
    persistedReport.degraded = Boolean(report.degraded)
    persistedReport.degradedSections = report.degradedSections || []
    persistedReport.dataQuality = report.dataQuality || {}
    // Admin-send gate data: exactly what AI added, flagged for Aditya.
    persistedReport.addedItemsReview = collectAddedItemsReview(report)
    report.addedItemsReview = persistedReport.addedItemsReview
    user.aiReport = persistedReport
    user.reportRunId = runId
    user.reportGeneratedAt = new Date(report.generatedAt)
    user.reportStale = false
    // Preserve the ORIGINAL parsed resume untouched; never overwrite it with
    // the woven version (that would launder invented skills into "verified").
    if (!user.originalResumeJson && hasResumeContent(resumeJson)) {
      user.originalResumeJson = JSON.parse(JSON.stringify(resumeJson))
    }
    user.careerScore = report.career_health_score
    if (!effectiveLinkedinUrl) {
      user.linkedinUrl = null
      user.linkedinData = null
      user.linkedinProfile = null
      user.linkedin_agent = report.linkedin_agent
      user.linkedinAgent = report.linkedin_agent
    } else if (liveLinkedinData && isLinkedinProfileMatchingUrl(liveLinkedinData, effectiveLinkedinUrl)) {
      user.linkedinData = liveLinkedinData
      user.linkedinProfile = liveLinkedinData
      if (liveLinkedinPosts && !user.linkedinActivityData) user.linkedinActivityData = liveLinkedinPosts
    } else {
      user.linkedinData = null
      user.linkedinProfile = null
      user.linkedin_agent = report.linkedin_agent
      user.linkedinAgent = report.linkedin_agent
    }
    try {
      await user.save()
    } catch (saveErr) {
      // A report that did not persist must not be announced as ready.
      await recordPipelineOutcome({
        runId, userId, agent: 'report_bundle', event: 'report_save_failed', status: 'failed',
        errorCode: 'REPORT_SAVE_FAILED', message: saveErr.message,
      })
      throw new ReportGenerationError(
        'We generated your report but could not save it. Please try again.',
        'REPORT_SAVE_FAILED'
      )
    }
    await recordPipelineOutcome({
      runId, userId, agent: 'report_bundle', event: 'report_generated',
      status: report.degraded ? 'degraded' : 'success',
      degradedSections: report.degradedSections || [],
      message: report.degraded
        ? `Report generated degraded: ${(report.degradedSections || []).join(', ')}`
        : 'Report generated ok',
    })
  }

  if (typeof params.onProgress === 'function') {
    try {
      params.onProgress({ stage: 'report_ready', agent: 'overall', message: 'Report ready.', report })
    } catch (_progErr) {}
  }

  const totalTime = Date.now() - globalStart
  console.log(`[ReportGeneration] ✔ Single-Pass Report Generation completed in ${totalTime}ms (Target: <8000ms achieved: ${totalTime < 8000})`)

  return {
    success: true,
    degraded: Boolean(report.degraded),
    degradedSections: report.degradedSections || [],
    ...report,
    user,
    aiReport: report,
    data: report,
    report,
  }
}

export default {
  performLocalPreTriage,
  performDeterministicTriage,
  executeSinglePassSynthesis,
  generateReportBundle,
  normalizeAtlasShapes,
  deriveFunnelFromAnswers,
  deCycle,
  parseAtlasJson,
  atlasCompleteness,
  extractQuantMetric,
  buildCompactAtlasDigest,
  mergeReportSections,
  renderAtlasPrompt,
  callAtlas,
  scrubFlattery,
  flatteryPatterns,
  ATLAS_SCHEMA_KEYS,
  ATLAS_ARRAY_SECTIONS,
  ATLAS_EXECUTIVE_COACH_SYSTEM_PROMPT,
  ATLAS_FORMAT_CONTRACT,
}
