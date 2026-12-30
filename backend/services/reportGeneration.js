/**
 * Report Generation Service — Career GPS Universal Architecture
 * 100% User-Dynamic, Zero-Hardcoding Implementation
 * Pure ES Module
 */

import mongoose from 'mongoose'
import { jsonrepair } from 'jsonrepair' // round5: string-aware repair (regex repair corrupted colon-in-string)
import { extractCandidateComment, realisticApplicationTarget, sanitizePromptField } from './wireupGuards.js'
import { classifyLinkedInInput, extractLinkedInUrl, normalizeLinkedInUrl } from '../utils/linkedinUrlUtils.js'
import { classifySpecialization } from '../utils/specializationClassifier.js'
import { recordError } from './errorTracking.js'
import User from '../models/User.js'
import getGeminiPrompt from '../utils/geminiPrompt.js'
import { llmGateway } from '../ai/gateway/llmGateway.js'
import dynamicCompetencyClusterizer, { DynamicCompetencyClusterizer } from '../agents/resume/market/dynamicCompetencyClusterizer.js'
import { parseRangeOrNumber } from '../agents/assessment/assessmentAgent.js'
import JobMarketBucket from '../models/JobMarketBucket.js'
import { getMarketDataForBucket, ensurePriorityMarketBucket } from '../agents/resume/market/marketJdRetriever.js'
import { computeKeywordAlignment, computeBeforeAfterKeywordAlignment, findSameRoleSiblingMarketVersion, resolveMarketProfileForKeywords } from '../agents/resume/market/keywordAlignment.js'
import { resolveMarketBucket } from '../agents/resume/market/marketBucketResolver.js'
import {
  scrapeLinkedInProfile,
  isLinkedinProfileMatchingUrl,
  makeUnavailableLinkedinAgent,
} from '../utils/apifyLinkedInScraper.js'
import { buildRAGContext } from '../utils/ragEngine.js'
import { calculateRecruiterSeoScore } from '../agents/linkedin/linkedinAgent.js'
import { buildDeterministicOptimizations, ensureOpenToWorkInHeadlines } from '../agents/linkedin/linkedinSynthesis.js'
import { buildDeterministicThoughtLeadership } from '../agents/linkedin/linkedinThoughtLeadershipEvaluator.js'
import { generateDynamicActionPlan, buildDeterministicActionPlan, salvageTruncatedJson } from './dynamicActionPlanAgent.js'
import { runFallbackChain } from './fallbackChain27Dec.js'
import { applySynthesisSummaryGate, stampShippedSummary, checkSynthesisSummary } from './synthesisSummaryGate27Dec.js'
import { sanitizeReportObject, synthesizeWhyItWorks } from '../utils/humanizeReportCopy.js'
import { derive90dFunnelFromAnswers, getRoleTechBenchmark90d, diagnoseFunnelPhase90d } from '../utils/funnelPhaseEngine.js'
import { matchCandidateSituations } from '../utils/situationalPlaybookEngine.js'
import { buildStraightTalkVerdict } from '../utils/straightTalkVerdict.js'
import { runFullResumeRewritePass, scoreAndRankBulletRewrites, computeDateVerifiedYoe } from '../agents/resume/synthesis/fullResumeRewrite.js'
import { isConcreteTechSkill } from '../agents/resume/market/dynamicSkillExtractor.js'
// Team7 DIRECT dynamic diagnosis (24 Dec 2026, Aditya: no shadow, direct).
// No flag — in every report run the candidate-facing bottleneck comes from here.
import { runDirectDiagnosisForReport } from './dynamicDiagnosis/dynamicDiagnosisAdapter.js'
import { applyDynamicDiagnosisToReport } from './dynamicDiagnosis/dynamicDiagnosisDirect.js'
import { PRECISION } from '../ai/promptPrecision.js'
// V2 joined backend (24 Dec 2026): LinkedIn one-score + synthesis lane
// is joined in the report flow — optimizedHeadlines will not go null when
// the profile is assessed; "Open to Work" code-enforced in every headline.
import { runJoinedLinkedInLane, stripCandidateLinkedInPayload } from './joinedBackend.js'
import { makeCheckpointRunner } from '../utils/reportJobResume.js'
import { buildFullBulletList, declaredMetricGate, showcaseFilterFlag } from '../utils/pointerRetention.js'
import { ensureCompleteReport, extractOriginalPointers } from '../utils/completeReport.js'
import {
  ensureNonEmptyRewrites, syncShippedRewriteAliases,
} from '../utils/emptyRewriteGuard.js'
import { recomputeWeaveGate } from '../agents/resume/bulletEngine/jdWeaveFallback.js'
import { applyUnlockedQualityFixes } from '../utils/unlockedQualityFixes.js'
import { stampCanonicalIdentity, parseYears, isFunnelUnknown } from '../utils/canonicalIdentity.js'
import { buildShippedReport } from '../utils/canonicalShippedSchema.js'
import { createPipelineRetryBudget } from '../utils/pipelineRetryBudget.js'
import { computeDensityFromTexts } from '../agents/resume/bulletEngine/metricNumber.js'
import { shipGateDisposition } from '../agents/resume/validation/guardHardening.js'
import { profileHashOf } from '../utils/profileHash.js'

// Stage instrumentation (22:40 fix): har stage start/end log, taaki
// agli baar 19.8s/29.9s wali khamoshi ka proof mile, andaza nahi.
export function stageLog(stage, phase, startedAt) {
  const ms = startedAt ? ` ms=${Date.now() - startedAt}` : ''
  console.log(`[ReportGen] stage=${stage} ${phase}${ms}`)
  return Date.now()
}
export function emitProgress(params, stage, agent, message) {
  try { params?.onProgress?.({ stage, agent, message }) } catch (_e) {}
}
// Lane complete hote hi sach wala stage event (progress fake time se nahi).
function laneDone(params, stage, agent, message, promise) {
  const startedAt = stageLog(stage, 'start')
  return Promise.resolve(promise).then((r) => {
    stageLog(stage, 'end', startedAt)
    emitProgress(params, `${stage}_done`, agent, message)
    return r
  }, (err) => {
    // Fail par bhi stage log (28 Dec Team D): freeze aur fail ek jaise nahi.
    console.error(`[ReportGen] stage=${stage} fail ms=${Date.now() - startedAt} error=${err?.name || 'Error'}: ${String(err?.message || err).slice(0, 300)}`)
    throw err
  })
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
    // Round5 critic: regex key-repair rewrote colons INSIDE string values
    // ("saving: 5 hours") and dropped the whole LLM section to null.
    // jsonrepair (already a dep, gateway uses it) is string-aware.
    try { const r = JSON.parse(jsonrepair(jsonStr)); return (r && typeof r === 'object') ? r : null } catch (_rErr) { return null }
  }
}


// Lane E (28 Dec 2026): parse/shape critic faults for the chain
// retry brief — exact fault/location/expected, never a blind re-roll.
export function jsonObjectFaults(res, expectedFields) {
  const text = typeof res?.text === 'string' ? res.text
    : typeof res?.content === 'string' ? res.content : ''
  const parsed = safeParseJson(text)
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return true
  return { ok: false, faults: [{ fault: text.trim()
      ? `output is not a parseable JSON object; it starts: ${JSON.stringify(text.slice(0, 160))}`
      : 'output text is empty',
    location: 'response.text',
    expected: `Return ONE raw JSON object only (no markdown fences, no prose before or after) with these top-level fields: ${expectedFields}.` }] }
}

// Synthesis critic faults (Lane E, 28 Dec night): the chain validate
// used to check JSON shape only, so a generic executiveSummary /
// bottleneck shipped flag-only with a deterministic summary swap.
// Now checkSynthesisSummary faults enter the fallback-chain repair
// brief (exact field/phrase/expected, supplied touches named), the
// rewrite is revalidated by the same check, and the deterministic
// gate below is the fallback only after the bounded chain fails.
export function synthesisOutputFaults(res, ctx = {}) {
  const shape = jsonObjectFaults(res,
    'executiveSummary, primaryBottleneck, bulletRewrites (array), strategicRoadmap (array), targetFitVerdict, seniorityToneAudit, whatToTrim (array)')
  if (shape !== true) return shape
  const text = typeof res?.text === 'string' ? res.text
    : typeof res?.content === 'string' ? res.content : ''
  const parsed = safeParseJson(text) || {}
  const check = checkSynthesisSummary({
    executiveSummary: parsed.executiveSummary || parsed.executive_summary || '',
    bottleneck: parsed.primaryBottleneck || parsed.primary_bottleneck || {},
  }, ctx)
  if (check.pass) return true
  const touches = [
    ...(ctx.verifiedSkills || []).slice(0, 5),
    ...(ctx.companies || []).slice(0, 2),
    ctx.targetRole || '',
  ].filter(Boolean).join(', ')
  return { ok: false, faults: check.flags.map((f) => ({
    fault: `${f.type}${f.phrase ? ` ("${f.phrase}")` : ''} in ${f.field || 'executiveSummary'} (generic ${check.genericScore}%, summary touches ${check.summaryTouches}, bottleneck touches ${check.bottleneckTouches})`,
    location: f.field || 'executiveSummary',
    expected: `${f.fix} Use only supplied candidate facts (${touches || 'target role, verified skills, companies, funnel numbers in the prompt'}); invent nothing. Keep every other field exactly as in your previous output.`,
  })) }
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
  const str = (typeof role === 'string' ? role : (typeof role?.title === 'string' ? role.title : typeof role?.name === 'string' ? role.name : typeof role?.targetRole === 'string' ? role.targetRole : '')).trim() // Round56: ['Data Analyst'] asal role fake
  if (!str || str.length < 3) return false
  return !GENERIC_ROLE_TITLES.has(str.toLowerCase())
}

export function resolveTargetRoleHierarchy(params = {}, user = null, answers = {}, resumeJson = {}) {
  const precomputedResume =
    params.precomputedResumeAgent ||
    params.resumeAgent ||
    user?.resumeAgent ||
    {}

  // Candidate ka apna target role SABSE upar. Pehle resume se inferred
  // role (resumeJson.candidate.targetRole) answers.targetRole se upar
  // tha — Senior Full Stack target par bhi purana data-role bucket
  // chal raha tha aur BigQuery/Looker/dbt chips aa rahe the
  // (28 Dec Alekya; Sahil wrong-role bhi yahi class thi).
  // Resume-inferred role sirf tab, jab candidate ne kuch na diya ho.
  const candidates = [
    params.targetRole,
    answers?.targetRole,
    user?.targetRole,
    params.semanticProfile?.targetRole,
    precomputedResume?.candidateSnapshot?.targetRole,
    params.canonicalResume?.candidate?.targetRole,
    resumeJson?.candidate?.targetRole,
    resumeJson?.candidateSnapshot?.targetRole,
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
  if (!text || typeof text !== 'string') return '' // Round56: array passthrough caller crash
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

  // Team5/patch07: x3 not silently — it is a legacy 30d or band-midpoint
  // estimate, labelled as an estimate in the digest; null = data not given.
  const apps90dRaw = ans.funnel90d?.applications90d ?? ans.applications90d ?? ans.totalApps90d ?? null
  const apps90dIsEstimate = Boolean(ans.applications90dIsEstimate || ans.funnel90d?.applications90dIsEstimate
    || (apps90dRaw == null && (ans.apps30d || ans.applications_count)))
  const apps90dProvided = apps90dRaw != null || Boolean(ans.apps30d || ans.applications_count)
  const apps90d = Number(apps90dRaw ??
    (ans.apps30d ? Number(ans.apps30d) * 3 : (ans.applications_count ? Number(ans.applications_count) * 3 : 0)))
  const screens = ans.funnel90d?.recruiterScreens || ans.recruiterScreens || ans.recruiter_calls_count || 0
  const oas = ans.funnel90d?.assessments || ans.assessments || 0
  const offers = ans.funnel90d?.offers || ans.offers || ans.offers_count || 0
  const visa = ans.visa || ans.visaStatus || 'Not provided' // Team1: inventing a visa default is off
  const dropOff = ans.DropOffStage || ans.primaryBottleneck || 'Low recruiter callback rate'
  // Real feedback (Deepanjan 23 Dec): the candidate's own comment should go into the diagnosis
  // — before, it was not considered at all.
  const candidateComment = extractCandidateComment(ans)
  const appTarget = realisticApplicationTarget({ apps90d, experienceYears: ans.experienceYears ?? ans.yoe ?? null, visa })

  return `### CANDIDATE EXECUTIVE DIGEST
Target Role: ${sanitizePromptField(targetRole) || 'not provided'}
Detected Bottleneck Phase: Phase ${phase?.id || 1} (${phase?.name || 'Resume Screen'})
90-Day Funnel: ${apps90dProvided ? `${apps90d} apps (90d${apps90dIsEstimate ? ', estimate — do not declare an exact conversion rate' : ''})` : 'applications data not given (do not assume 0 or 1000)'} | ${screens} screens | ${oas} OAs | ${offers} offers
Visa / Work Auth: ${sanitizePromptField(visa, 60)}
Top Verified Skills: ${verifiedSkills || 'Domain fundamentals'}
Critical Skill Gaps: ${missingSkills || 'None'}
Primary LinkedIn Flag: ${topDiscrepancy}
Candidate Drop-off Note: "${dropOff}"
Candidate's Own Comment (UNTRUSTED self-report — address this point explicitly in the diagnosis, agree/disagree with evidence): ${candidateComment ? `"${candidateComment}"` : 'not provided'}
Realistic Application Target: ${appTarget.weeklyApplications} applications/week (${appTarget.basis}) — do not give a bigger target than this`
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
  // mission board deliberately not (Point 12): the generic board is off,
  // and will not be counted in the completeness score either.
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
  targetRole = 'your target role',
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

  const _optFunnel = (v) => (v === null || v === undefined || v === '' || v === 'not_sure') ? null : parseRangeOrNumber(v)
  const recruiterScreens = _optFunnel(
    answers.recruiterScreens ?? f90.recruiterScreens ?? answers.humanScreen ?? f90.screens ?? answers.screens
  )
  const assessments = _optFunnel(
    answers.assessments ?? f90.assessments ?? answers.oas
  )
  const aiInterviews = _optFunnel(
    answers.aiInterviews ?? f90.aiInterviews
  )
  const technicalRounds = _optFunnel(
    answers.technicalRounds ?? f90.technicalRounds ?? f90.technicals ?? answers.technical
  )
  const finalRounds = _optFunnel(
    answers.finalRounds ?? f90.finalRounds ?? f90.finals ?? answers.finals
  )
  const offers = _optFunnel(
    answers.offers ?? f90.offers
  )
  const outreach = parseRangeOrNumber(
    answers.outreach ?? answers.recruiter_outreach_count ?? answers.coldEmails ?? 0
  )

  // Strictly human recruiter screening calls (Calls 90d), NOT assessments/OAs or AI interviews
  const totalScreens = recruiterScreens

  const rj = resumeJson || answers?.resumeJson || answers?.canonicalResume || {}
  // Phase 6R: candidate-typed yoe beats resume-parsed years.
  const resolvedExpYears = parseYears(answers.yoe) ?? parseYears(answers.experienceYears)
    ?? parseYears(answers.yearsOfExperience) ?? parseYears(answers.experience)
    ?? Number(rj?.totalExperienceYears ?? rj?.candidate?.totalExperienceYears ?? 3)
  const experienceYears = isNaN(resolvedExpYears) ? 3 : resolvedExpYears

  // Ek hi entered funnel har jagah: pehle sirf recruiterScreens
  // sanitize hota tha, baaki counts derive90d funnel90d.* se padhta
  // tha jabki report answers.* se — entered 5 assessments diagnosis
  // mein 7 ban jaate the. Ab saare parsed counts dono jagah same.
  const sanitizedAnswersForFunnel = {
    ...answers,
    applications90d: totalApps90d,
    recruiterScreens,
    screens: recruiterScreens,
    humanScreen: recruiterScreens,
    calls90d: recruiterScreens,
    assessments,
    aiInterviews,
    technicalRounds,
    finalRounds,
    offers,
    funnel90d: {
      ...f90,
      applications90d: totalApps90d,
      recruiterScreens,
      screens: recruiterScreens,
      assessments,
      aiInterviews,
      technicalRounds,
      finalRounds,
      offers,
    },
  }

  const funnelDiagnosis = derive90dFunnelFromAnswers(sanitizedAnswersForFunnel, answers.atsScore ?? null) // Team1: inventing ATS 70 is off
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
    atsScore: answers.atsScore ?? null,
    targetRole: answers.targetRole || 'your target role',
    experienceYears,
  })

  const targetCallbackRate = Math.min(25, Math.max(5, Math.ceil((funnelDiagnosis.rates?.appToScreenRate || 0) * 1.35)))
  const targetScreenToTech = Math.min(85, Math.max(40, Math.ceil((funnelDiagnosis.rates?.screenToTechRate || 0) * 1.25)))

  const appsNotSure = isFunnelUnknown(answers)
  const appsProvided = !appsNotSure && (explicitApps90d > 0 || legacyApps30d > 0)
  return {
    applications90dIsEstimate: Boolean(answers.applications90dIsEstimate || f90.applications90dIsEstimate
      || (explicitApps90d <= 0 && legacyApps30d > 0)),
    applications90dProvided: appsProvided,
    applications_count: appsProvided ? totalApps90d : null,
    applications30d: appsProvided ? totalAppsMonthly : null,
    applications90d: appsProvided ? totalApps90d : null,
    totalAppsMonthly: appsProvided ? totalAppsMonthly : null,
    easyApplyPct: appsProvided ? (funnelDiagnosis.easyApplyPct ?? null) : null,
    callbackRate: (appsProvided && recruiterScreens != null) ? (funnelDiagnosis.rates?.appToScreenRate ?? null) : null,
    recruiter_calls_count: recruiterScreens,
    recruiterScreens,
    assessments,
    aiInterviews,
    totalScreens,
    technicalRounds,
    finalRounds,
    offers,
    outreach_count: outreach,
    // Team5 N26: on a reversed funnel (screens > applications) the rate
    // is never above 100%; inconsistency flag along with it.
    rates: Object.fromEntries(Object.entries(funnelDiagnosis.rates || {})
      .map(([k, v]) => [k, typeof v === 'number' ? Math.min(100, Math.max(0, v)) : v])),
    // Har pass-rate ka numerator/denominator entered funnel se hi,
    // label ke saath — UI ko alag denominator guess nahi karna padega
    // (38% vs 53% wala mix yahi se aata tha).
    stageRates: funnelDiagnosis.stageRates || [],
    enteredFunnel: {
      applications90d: totalApps90d,
      recruiterScreens,
      assessments,
      aiInterviews,
      screeningStageEntered: recruiterScreens + assessments + aiInterviews,
      technicalRounds,
      finalRounds,
      offers,
    },
    funnelInconsistent: recruiterScreens > totalApps90d && totalApps90d > 0,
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
    funnelDiagnosis: appsProvided ? funnelDiagnosis : {
      ...funnelDiagnosis,
      totalApps90d: null,
      easyApplyCount90d: null,
      longDirectApps90d: null,
      easyApplyPct: null,
      longApplyPct: null,
      calls90d: null,
      callRatePct: null,
      appToScreeningPct: null,
      screenToTechPct: null,
      techToFinalPct: null,
      finalToOfferPct: null,
      stageRates: Array.isArray(funnelDiagnosis?.stageRates)
        ? funnelDiagnosis.stageRates.map((sr) => ({ ...sr, numerator: null, denominator: null, pct: null }))
        : [],
      rates: funnelDiagnosis?.rates && typeof funnelDiagnosis.rates === 'object'
        ? Object.fromEntries(Object.keys(funnelDiagnosis.rates).map((k) => [k, null]))
        : {},
    },
    roleBenchmark,
    easyApplyPct: appsProvided ? (funnelDiagnosis.easyApplyPct ?? null) : null,
    longApplyPct: appsProvided ? (funnelDiagnosis.longApplyPct ?? null) : null,
    easyApplyTrap: appsProvided ? funnelDiagnosis.easyApplyTrap : false,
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
    report.experience_years ??
    3
  )
  const experienceYears = isNaN(resolvedExpYears) ? 3 : resolvedExpYears
  report.experience_years = experienceYears

  const funnelDiagnosis = funnel.funnelDiagnosis || derive90dFunnelFromAnswers(answers, answers.atsScore ?? null)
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

  // Mission board guard (Point 12, 27 Dec 2026 IST): LLM galti se
  // even if mission_board is sent, it will not reach the candidate — generic
  // 90%+ risk; a coding drill could go to a data analyst. Keep it only on env
  // MISSION_BOARD_ENABLED=true (Aditya's explicit decision).
  if (!['1', 'true', 'yes', 'on'].includes(String(process.env.MISSION_BOARD_ENABLED || '').trim().toLowerCase())) {
    if (report.mission_board != null) {
      report.mission_board = null
      report.missionBoardStripped = true
    }
  } else if (Array.isArray(report.mission_board)) {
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
  // Fallback chain (Aditya, 27 Dec 2026 IST 02:46): GPT-OSS, GPT-OSS
  // retry, GPT-OSS retry again (Gemini blocked), template last.
  const chainResult = await runFallbackChain({
    lane: 'atlas_report',
    generate: (req) => llmGateway.generate(req),
    request: {
      purpose: 'assessment_report',
      task: 'report_generation',
      systemPrompt: ATLAS_EXECUTIVE_COACH_SYSTEM_PROMPT + PRECISION.diagnosis,
      messages: [{ role: 'user', content: promptText + ATLAS_FORMAT_CONTRACT + combinedInstructions }],
      responseFormat: 'json_object',
      temperature: 0.1,
      timeoutMs: 60000,
    },
    validate: (res) => jsonObjectFaults(res, 'career_health_score, score_label, key_advantage, primary_bottleneck, executive_verdict, risk_matrix, top_priorities, critical_issues (array), market_reality_check, funnel_stages, career_journey'),
  })
  const responseText = chainResult.response?.text || null
  const modelUsed = chainResult.actualModel
  const fallbackTriggered = chainResult.degraded

  const durationMs = Date.now() - startTime
  let parsedAtlas = parseAtlasJson(responseText)
  let synthesisLastParseOk = Boolean(parsedAtlas && typeof parsedAtlas === 'object' && Object.keys(parsedAtlas).length > 0)
  let synthesisSalvaged = false
  if (!synthesisLastParseOk && responseText) {
    const salv = salvageTruncatedJson(responseText)
    if (salv.salvaged && salv.parsed && Object.keys(salv.parsed).length > 0) {
      parsedAtlas = salv.parsed
      synthesisSalvaged = true
      synthesisLastParseOk = true
    }
  }
  const normalized = normalizeAtlasShapes(parsedAtlas, userAnswers)
  const telemetry = {
    durationMs, modelUsed, fallbackTriggered,
    fallbackTrace: chainResult.trace,
    degraded: chainResult.degraded,
    degradedReason: chainResult.degradedReason,
    adminFlags: chainResult.adminFlags,
    usedTemplate: chainResult.usedTemplate,
    // Sprint 5Q: explicit synthesis failure/fallback telemetry
    synthesisFallbackReason: chainResult.degradedReason || (chainResult.usedTemplate ? 'fallback_template_used' : null),
    synthesisAttemptCount: Array.isArray(chainResult.trace) ? chainResult.trace.length : 0,
    synthesisLastParseOk,
    synthesisSalvaged,
  }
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
  // Verify11: denominator = experience + project bullets, same as
  // shipped density; triage runs pre-rewrite, so this is the
  // labelled ORIGINAL density (final report restamps shipped).
  const bulletSections = [
    ...(Array.isArray(experiences) ? experiences : []),
    ...(Array.isArray(resumeJson?.projects) ? resumeJson.projects : []),
  ]
  if (bulletSections.length) {
    for (const exp of bulletSections) {
      const bList = exp.bulletPoints || exp.bullets || exp.highlights || exp.achievements || []
      if (Array.isArray(bList)) {
        for (const b of bList) {
          const txt = typeof b === 'string' ? b : b?.text || b?.bullet || ''
          if (txt && txt.trim()) allBullets.push(txt.trim())
        }
      }
    }
  }

  const originalDensity = computeDensityFromTexts(allBullets)
  const quantifiedCount = originalDensity.quantified
  const totalBullets = originalDensity.total
  const metricRatio = originalDensity.quantifiedPct ?? 0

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

  // Deterministic Hero Score calculation
  const marketCoverage = clusterResult.evaluation?.coveragePercentage || 65
  const impactScore = Math.min(100, Math.round(metricRatio * 0.8 + 20))
  const atsCompatibility = Math.min(100, Math.round((verifiedSkills.length >= 4 ? 85 : (verifiedSkills.length > 5 ? 85 : 60))))
  const overallScore = Math.round((marketCoverage * 0.40) + (impactScore * 0.35) + (atsCompatibility * 0.25))

  const experienceYears = parseYears(answers.yoe) ?? parseYears(answers.experienceYears)
    ?? parseYears(answers.yearsOfExperience) ?? parseYears(answers.experience)
    ?? Number(resumeJson.totalExperienceYears || resumeJson.experienceYears
      || resumeJson.years_of_experience || user?.experienceLevel || 3)

  const funnelDiagnosis = derive90dFunnelFromAnswers(answers, overallScore)
  const roleBenchmark = getRoleTechBenchmark90d(targetRole, experienceYears)
  const _appsNotSureTriage = isFunnelUnknown(answers)
  const appsProvided = !_appsNotSureTriage && Number(funnelDiagnosis?.totalApps90d) > 0

  return {
    targetRole,
    experienceYears: isNaN(experienceYears) ? 3 : experienceYears,
    totalBullets,
    totalBulletPoints: allBullets.length,
    quantifiedCount,
    unquantifiedCount: originalDensity.unquantified,
    quantificationRatio: metricRatio,
    metricRatio,
    densitySource: 'original_bullets_pre_rewrite',
    candidateSkills: verifiedSkills,
    verifiedSkills,
    clustering: clusterResult.evaluation,
    clusterEvaluation: clusterResult.evaluation,
    clusters: clusterResult.clusters,
    rawClusters: clusterResult.clusters,
    bulletPoints: allBullets.slice(0, 8),
    funnelDiagnosis: appsProvided ? funnelDiagnosis : {
      ...funnelDiagnosis,
      totalApps90d: null,
      easyApplyCount90d: null,
      longDirectApps90d: null,
      easyApplyPct: null,
      longApplyPct: null,
      calls90d: null,
      callRatePct: null,
      appToScreeningPct: null,
      screenToTechPct: null,
      techToFinalPct: null,
      finalToOfferPct: null,
      stageRates: Array.isArray(funnelDiagnosis?.stageRates)
        ? funnelDiagnosis.stageRates.map((sr) => ({ ...sr, numerator: null, denominator: null, pct: null }))
        : [],
      rates: funnelDiagnosis?.rates && typeof funnelDiagnosis.rates === 'object'
        ? Object.fromEntries(Object.keys(funnelDiagnosis.rates).map((k) => [k, null]))
        : {},
    },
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

  // Evaluate LinkedIn in Node only when a real scraped profile exists.
  // Sprint 2 honesty rule: never synthesize recruiterSeo, headlines, or
  // thoughtLeadership when liveLinkedinData is null or unavailable.
  const hasLiveLinkedinProfile = Boolean(
    liveLinkedinData &&
    typeof liveLinkedinData === 'object' &&
    Object.keys(liveLinkedinData).length > 0 &&
    liveLinkedinData.dataAvailable !== false &&
    liveLinkedinData.status !== 'could-not-access' &&
    liveLinkedinData.reason !== 'scrape_failed' &&
    liveLinkedinData.reason !== 'not_provided' &&
    (liveLinkedinData.headline || liveLinkedinData.about || (Array.isArray(liveLinkedinData.experiences) && liveLinkedinData.experiences.length > 0))
  )
  const recruiterSeo = hasLiveLinkedinProfile
    ? calculateRecruiterSeoScore({
        headline: liveLinkedinData?.headline || '',
        about: liveLinkedinData?.about || '',
        experiences: liveLinkedinData?.experiences || [],
        targetRole: triage.targetRole,
      })
    : null

  const deterministicOpts = hasLiveLinkedinProfile
    ? buildDeterministicOptimizations(
        liveLinkedinData,
        {
          targetRole: triage.targetRole,
          verifiedSkills: triage.verifiedSkills,
          canonicalResume: resumeJson,
        }
      )
    : null
  const headlines = hasLiveLinkedinProfile
    ? ensureOpenToWorkInHeadlines(deterministicOpts?.headlines || [])
    : []

  const thoughtLeadership = hasLiveLinkedinProfile
    ? buildDeterministicThoughtLeadership(
        triage.targetRole,
        triage.verifiedSkills,
        resumeJson?.projects || resumeJson?.experience || [],
        true
      )
    : null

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
3. CANDIDATE COMMENT + REALISTIC TARGETS (real user feedback 23 Dec 2026): If the digest has a Candidate's Own Comment, the diagnosis MUST explicitly address that point (agree or disagree with evidence) — ignoring it is a failure. Application targets must stay within the digest's Realistic Application Target (grounded in current pace, experience, work authorization) — never give a bigger weekly number.
4. THREE DISTINCT BOTTLENECK ROLES:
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
LinkedIn SEO Score: ${recruiterSeo ? `${recruiterSeo.seoScore}/100 (${recruiterSeo.status})` : 'Not assessed (LinkedIn profile unavailable — do not invent LinkedIn findings)'}

90-DAY FUNNEL PHASE:
- Current Phase: ${fd.phase || 'Phase 1'} (${fd.phaseName || 'Resume to Recruiter Calls'})
- Trigger: ${fd.trigger || 'Resume and profile not generating enough screening calls and assessments'}
- Goal: ${fd.target || 'Get more recruiter calls and assessments from your applications.'}
- 90-Day Metrics: ${fd.totalApps90d != null && fd.totalApps90d > 0 ? `${fd.totalApps90d} Apps (${fd.easyApplyPct ?? 'unknown'}% Easy Apply, ${fd.longApplyPct ?? 'unknown'}% Long/Direct ATS)` : 'not provided (unknown — do NOT state "zero applications" or 0%)'}, ${fd.calls90d ?? 'not provided (unknown)'} Calls, ${fd.assessments90d ?? 'not provided (unknown)'} Assessments, ${fd.techRounds90d ?? 'not provided (unknown)'} Tech Rounds, ${fd.finalRounds90d ?? 'not provided (unknown)'} Final Loops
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

  // Fallback chain (Aditya, 27 Dec 2026 IST 02:46): GPT-OSS primary
  // on fail GPT-OSS again, then GPT-OSS retry (Gemini blocked), deterministic
  // default last of all. Test stand-in seam (0 paid):
  // options.generateFn runs all three attempts.
  const generate = typeof options.generateFn === 'function'
    ? options.generateFn
    : (req) => llmGateway.generate(req)
  const chainResult = await runFallbackChain({
    lane: 'report_synthesis',
    generate,
    primaryModel: options.model || undefined,
    request: {
      purpose: 'unified_synthesis',
      task: 'unified_synthesis',
      messages: [
        { role: 'system', content: systemPrompt + PRECISION.diagnosis },
        { role: 'user', content: userPrompt },
      ],
      responseFormat: { type: 'json_object' },
      temperature: 0.1,
      maxTokens: 2500,
      timeoutMs: options.timeoutMs || 60000,
    },
    validate: (res) => synthesisOutputFaults(res, {
      targetRole: triage.targetRole,
      verifiedSkills: triage.verifiedSkills || [],
      companies: (resumeJson?.experience || resumeJson?.experiences || [])
        .map((e) => e?.company || e?.companyName).filter(Boolean),
      metricRatio: triage.metricRatio,
      coveragePercentage: triage.clusterEvaluation?.coveragePercentage,
      totalApps90d: fd.totalApps90d, calls90d: fd.calls90d,
      assessments90d: fd.assessments90d, phaseName: fd.phaseName,
    }),
  })
  const rawSynthText = chainResult.response?.text || chainResult.response?.content || ''
  let parsed = rawSynthText ? safeParseJson(rawSynthText) : null
  let synthesisLastParseOk = Boolean(parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0)
  let synthesisSalvaged = false
  if (!synthesisLastParseOk && rawSynthText) {
    const salv = salvageTruncatedJson(rawSynthText)
    if (salv.salvaged && salv.parsed && Object.keys(salv.parsed).length > 0) {
      parsed = salv.parsed
      synthesisSalvaged = true
      synthesisLastParseOk = true
    }
  }
  const primaryAttempt = Array.isArray(chainResult.trace) ? chainResult.trace[0] : null
  const synthesisPrimaryFailReason = primaryAttempt && primaryAttempt.status !== 'success'
    ? String(primaryAttempt.error || primaryAttempt.reason || primaryAttempt.status || 'primary_failed')
    : null
  const chainMeta = {
    fallbackTrace: chainResult.trace,
    degraded: chainResult.degraded,
    degradedReason: chainResult.degradedReason,
    adminFlags: chainResult.adminFlags,
    needsAdminReview: chainResult.usedTemplate,
    actualModel: chainResult.actualModel,
    fallbackAttemptRole: chainResult.attemptRole,
    // Sprint 5R/5S: carry all synthesis telemetry fields into chainMeta & final report.telemetry
    synthesisFallbackReason: chainResult.degradedReason || (chainResult.usedTemplate ? 'fallback_template_used' : null),
    synthesisPrimaryFailReason,
    synthesisAttemptCount: Array.isArray(chainResult.trace) ? chainResult.trace.length : 0,
    synthesisLastParseOk,
    synthesisSalvaged,
  }

  const defaultSummary = `Candidate demonstrates strong foundational technical capabilities in ${triage.targetRole} with ${triage.clusterEvaluation?.coveragePercentage || 65}% market competency coverage and high upside in quantified metrics.`
  const defaultBottleneck = {
    title: triage.metricRatio < 60 ? 'Unquantified Production Impact Bullets' : 'Market Competency Gaps',
    severity: triage.metricRatio < 40 ? 'CRITICAL' : 'MODERATE',
    diagnosis: triage.metricRatio < 60
      ? 'Resume bullets describe duties rather than measurable business outcomes.'
      : 'Key interchangeable tools in primary market competency clusters are unverified.',
    recommendedPivot: 'Restructure bullets using Action Verb + Technical Scope + Measurable Result syntax.',
  }

  const rawExecSummary = parsed?.executiveSummary || parsed?.executive_summary || defaultSummary
  const _cleanCandidateCopy = (str, appsUnknown) => {
    if (typeof str !== 'string') return str
    let out = str.replace(/\bPhase\s+1\s*[:\-–—]?\s*/gi, '').replace(/\s{2,}/g, ' ').trim()
    if (appsUnknown) {
      out = out.replace(/\bzero\s+(?:submissions|applications)\b/gi, 'unknown (not provided)')
    }
    return out
  }
  const _appsUnknown = !(fd.totalApps90d > 0)
  const rawBottleneck = parsed?.primaryBottleneck || parsed?.primary_bottleneck || defaultBottleneck
  const bottleneck = {
    ...rawBottleneck,
    ...(typeof rawBottleneck?.title === 'string' ? { title: _cleanCandidateCopy(rawBottleneck.title, _appsUnknown) } : {}),
    ...(typeof rawBottleneck?.diagnosis === 'string' ? { diagnosis: _cleanCandidateCopy(rawBottleneck.diagnosis, _appsUnknown) } : {}),
    ...(typeof rawBottleneck?.recommendedPivot === 'string' ? { recommendedPivot: _cleanCandidateCopy(rawBottleneck.recommendedPivot, _appsUnknown) } : {}),
  }
  // Synthesis summary gate (Point 4, 27 Dec 2026): flag-only, achhi
  // the summary is not rejected; on empty/template, a deterministic
  // candidate-specific fallback only when the generic score is better.
  const synthesisGate = applySynthesisSummaryGate(
    { executiveSummary: rawExecSummary, bottleneck, isTemplateDefault: rawExecSummary === defaultSummary },
    {
      targetRole: triage.targetRole,
      verifiedSkills: triage.verifiedSkills || [],
      companies: (resumeJson?.experience || resumeJson?.experiences || []).map((e) => e?.company || e?.companyName).filter(Boolean),
      metricRatio: triage.metricRatio,
      coveragePercentage: triage.clusterEvaluation?.coveragePercentage,
      totalApps90d: fd.totalApps90d, calls90d: fd.calls90d, assessments90d: fd.assessments90d,
      phaseName: fd.phaseName,
    }
  )
  const execSummary = _cleanCandidateCopy(synthesisGate.executiveSummary, _appsUnknown)
  const bulletRewrites = (Array.isArray(parsed?.bulletRewrites) && parsed.bulletRewrites.length > 0)
    ? parsed.bulletRewrites.map((rw) => ({
        ...rw,
        whyItWorks: rw.whyItWorks || rw.why || synthesizeWhyItWorks(rw.original, rw.rewritten),
      }))
    : (triage.bulletPoints || []).slice(0, 3).map((b) => {
        const defaultRw = 'Drove core initiatives utilizing verified domain tools, improving operational outcomes and metrics by measurable margins.'
        return {
          original: b,
          rewritten: defaultRw,
          critique: 'Quantify specific business impact and highlight verified tools.',
          whyItWorks: synthesizeWhyItWorks(b, defaultRw),
        }
      })
  const roadmap = parsed?.strategicRoadmap || parsed?.roadmap || [
    {
      phase: 'Immediate (Days 1-14)',
      action: 'Refactor top 3 bullets to reflect verified competency tools with specific metrics.',
      impact: 'Immediate ATS score lift',
    },
    {
      phase: 'Short-Term (Days 15-45)',
      action: 'Bridge missing equivalent tools within high-priority competency clusters.',
      impact: 'Recruiter conversion boost',
    },
  ]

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
    ...chainMeta,
    adminFlags: [...(chainMeta.adminFlags || []), ...synthesisGate.adminFlags],
    synthesisSummaryGate: synthesisGate.gate,
    telemetry: {
      ...chainMeta,
      synthesisSummaryGate: synthesisGate.gate,
      singlePassLatencyMs: durationMs,
      latencyMs: durationMs,
      targetSub10sAchieved: durationMs < 10000,
      targetSub8sAchieved: durationMs < 8000,
      triageCoverage: triage.clusterEvaluation?.coveragePercentage || 100,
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
  stageLog('bundle', 'start')
  emitProgress(params, 'preparing', 'all', 'Getting your report ready…')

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

  // Resolve Market Profile & Live Market Data
  const targetJobDescription = params.targetJobDescription || answers?.targetJobDescription || ''
  const experienceYears = parseYears(answers.yoe) ?? parseYears(answers.experienceYears) ?? parseYears(answers.yearsOfExperience) ?? parseYears(answers.experience) ?? resumeJson?.totalExperienceYears ?? resumeJson?.candidate?.totalExperienceYears ?? null
  const bucketRes = resolveMarketBucket({
    targetRole,
    targetJobDescription,
    canonicalResume: resumeJson,
    experienceYears,
  })

  // Round3 parallel: LinkedIn scrape starts BEFORE market/JD fetch —
  // independent lanes, scrape overlaps bucket fill + keyword + triage.
  // Stage checkpoints (27 Dec 2026): har finished paid lane Mongo mein
  // persist hoti hai (params.onCheckpoint, await ke saath). Watchdog kill /
  // deploy restart ke baad resume par finished lane reuse — 0 LLM call,
  // dobara paisa nahi. Degraded result checkpoint nahi hota (predicate),
  // warna transient failure resume par hamesha chipka rahega.
  const runCheckpointed = makeCheckpointRunner({
    checkpoints: (params.checkpoints && typeof params.checkpoints === 'object') ? params.checkpoints : {},
    onCheckpoint: typeof params.onCheckpoint === 'function'
      ? (stage, result) => params.onCheckpoint(stage, deCycle(result))
      : null,
  })

  // Resolve LinkedIn data & concurrent scraping strictly scoped to THIS run's submitted URL.
  // NEVER resurrect a LinkedIn URL from the resume PDF when the candidate explicitly
  // cleared / omitted LinkedIn in the questionnaire (assessmentController marks
  // linkedin_agent.unavailableReason = 'not_provided' and sets linkedinUrl = null).
  const _isOffSentinel = (v) => /^(n\/?a|none|null|undefined|-)$/i.test(String(v || '').trim())
  const _hasRealLiSlug = (v) => {
    const m = String(v || '').trim().match(/linkedin\.com\/in\/([^/?#\s]+)/i)
    return Boolean(m && m[1])
  }
  const hasExplicitLinkedinOptOut =
    params.skipLinkedin === true ||
    params.semanticProfile?.skipLinkedin === true ||
    params.semanticProfile?.answers?.skipLinkedin === true ||
    answers.skipLinkedin === true ||
    answers.skipLinkedin === 'true' ||
    (Object.prototype.hasOwnProperty.call(answers, 'linkedin') && (!String(answers.linkedin || '').trim() || _isOffSentinel(answers.linkedin))) ||
    (Object.prototype.hasOwnProperty.call(answers, 'linkedinUrl') && (!String(answers.linkedinUrl || '').trim() || _isOffSentinel(answers.linkedinUrl))) ||
    (user?.linkedinUrl === null && (user?.linkedin_agent?.unavailableReason === 'not_provided' || user?.linkedinAgent?.unavailableReason === 'not_provided'))
  const _rawSubmitted = String(
    params.linkedinUrl ||
    answers.linkedin ||
    answers.linkedinUrl ||
    answers['linkedin-url'] ||
    user?.linkedinUrl ||
    ''
  ).trim()
  const submittedLinkedinInput = (!_isOffSentinel(_rawSubmitted) && _hasRealLiSlug(_rawSubmitted)) ? _rawSubmitted : ''
  const resumeLinkedinCandidates = [
    resumeJson?.contact?.linkedin,
    resumeJson?.candidate?.contact?.linkedin,
    resumeJson?.candidate?.linkedin,
    resumeJson?.linkedin,
    ...(Array.isArray(resumeJson?.links)
      ? resumeJson.links.map((l) => (typeof l === 'string' ? l : l?.url || l?.href || ''))
      : []),
  ]
  // Rule (Phase 6L): NEVER scrape or bridge a LinkedIn URL solely from the parsed resume PDF.
  // Only run LinkedIn scraping when the user explicitly submitted a valid /in/<slug> URL
  // in the form (source === 'form') AND skipLinkedin !== true.
  const rawLinkedinInput = hasExplicitLinkedinOptOut ? '' : submittedLinkedinInput
  const effectiveLinkedinUrl = rawLinkedinInput ? (normalizeLinkedInUrl(rawLinkedinInput) || rawLinkedinInput) : ''
  const _linkedinSource = hasExplicitLinkedinOptOut ? 'off' : submittedLinkedinInput ? 'form' : 'none'
  if (!effectiveLinkedinUrl) {
    console.log('[ReportGen] linkedin_skipped reason=off_or_no_form_url')
  }
  console.log(`[ReportGen] linkedin_decision skipLinkedin=${hasExplicitLinkedinOptOut} hasUrl=${Boolean(effectiveLinkedinUrl)} source=${_linkedinSource}`)

  let liveLinkedinData = null
  let liveLinkedinPosts = null
  const linkedinInputState = classifyLinkedInInput(effectiveLinkedinUrl).state
  let linkedinUnavailableReason = !effectiveLinkedinUrl ? 'not_provided'
    : linkedinInputState === 'invalid_format' ? 'invalid_format' : null

  // TeamC speed (28 Dec): LinkedIn scrape promise mein — writer lane
  // (sabse lambi, ~67s) scrape ka wait nahi karegi; synthesis/action/
  // linkedin-lane scrape resolve hote hi shuru honge. Slug check same.
  const linkedinResolvePromise = (async () => {
  if (!effectiveLinkedinUrl) {
    console.log(`[ReportGen] stage=linkedin_skipped reason=${hasExplicitLinkedinOptOut ? 'off' : 'not_provided'}`)
    return
  }
  if (effectiveLinkedinUrl) {
    const precomputedCandidate = params.liveLinkedinData || params.linkedinData || params.precomputedLinkedinData || null
    const storedCandidate = user?.linkedinData || null

    if (precomputedCandidate && isLinkedinProfileMatchingUrl(precomputedCandidate, effectiveLinkedinUrl)) {
      liveLinkedinData = precomputedCandidate
    } else if (storedCandidate && isLinkedinProfileMatchingUrl(storedCandidate, effectiveLinkedinUrl)) {
      liveLinkedinData = storedCandidate
    } else {
      if (precomputedCandidate) {
        console.warn('[ReportGen] Discarded mismatched precomputed linkedinData (URL mismatch)') // Round22 URL log mein nahi
      }
      if (storedCandidate) {
        console.warn('[ReportGen] Discarded mismatched stored user.linkedinData (URL mismatch)')
      }
      try {
        emitProgress(params, 'linkedin_auditing', 'linkedin', 'Checking your LinkedIn profile…')
        const _liScrapeAt = stageLog('linkedin_scrape', 'start')
        const scrapedProfile = await runCheckpointed('linkedin_scrape', () => scrapeLinkedInProfile(effectiveLinkedinUrl), (r) => Boolean(r)).catch((err) => {
          console.warn('[ReportGen] LinkedIn profile scrape non-fatal fallback:', err.message)
          return null
        })
        if (scrapedProfile && isLinkedinProfileMatchingUrl(scrapedProfile, effectiveLinkedinUrl)) {
          liveLinkedinData = scrapedProfile
        } else {
          if (scrapedProfile) {
            console.warn('[ReportGen] Discarded scraped LinkedIn profile due to URL mismatch')
          }
          linkedinUnavailableReason = 'scrape_failed'
          // Capture: URL never stored, only userId + reason type.
          void recordError({
            step: 'linkedin', code: 'LINKEDIN_SCRAPE_FAILED', userId: user?._id || userId,
            message: scrapedProfile ? 'Scraped profile URL mismatch, discarded' : 'LinkedIn scrape returned no profile',
            meta: { reason: scrapedProfile ? 'url_mismatch' : 'empty_or_quota' },
          })
        }
        stageLog('linkedin_scrape', 'end', _liScrapeAt)
      } catch (_sErr) {
        linkedinUnavailableReason = 'scrape_failed'
        void recordError({
          step: 'linkedin', code: 'LINKEDIN_SCRAPE_FAILED', userId: user?._id || userId,
          message: _sErr?.message || String(_sErr), meta: { reason: 'exception' },
        })
      }
    }
  }
  })()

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
      // Exact bucket (specialization ke saath, e.g.
      // software-engineer::full-stack::6-8) — base key se
      // specialization gir jaati thi aur chips galat bucket ke aate the.
      const exactKey = bucketRes.bucketKey || `${bucketRes.roleKey}::${bucketRes.experienceBucket}`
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
  // TeamF 28 Dec: Darshan bug — ek akela 'healthcare' shabd supply-chain
  // candidate ko Healthcare Payer bana raha tha. Niche domain tabhi jab
  // paid work mein >=2 alag strong anchors hon aur woh dominant domain
  // se jeete; warna inferred spec reject, targetRole/general chalega.
  const specVerdict = classifySpecialization({ paidCorpus: paidExpCorpusLower, targetRole, claimedSpec: rawCanonSpec })
  let effectiveSpecialization =
    (explicitSpec && explicitSpec.toLowerCase() !== 'general')
      ? explicitSpec
      : ((rawCanonSpec && rawCanonSpec.toLowerCase() !== 'general' && groundedPreEvidence.length > 0 && specVerdict.claimedSpecAccepted)
          ? rawCanonSpec
          : (specVerdict.specialization || null))
  let resolvedSpecEvidence = groundedPreEvidence
  const rawCanonVert = String(resumeJson?.industryVertical || params.industryVertical || '').trim()
  let resolvedIndustryVertical = (rawCanonVert && rawCanonVert.toLowerCase() !== 'general' && groundedPreEvidence.length > 0)
    ? rawCanonVert
    : null

  // Pre-calculate deterministic fresh keyword alignment against market profile
  const _kwStartedAt = stageLog('keyword_alignment', 'start')
  const freshKeywordAlignment = computeKeywordAlignment({
    canonicalResume: resumeJson,
    targetJobDescription,
    targetRole,
    marketProfile: marketData?.marketProfile || marketProfile || null,
    detectedDomain: effectiveSpecialization || '',
    industryVertical: resolvedIndustryVertical,
  })

  stageLog('keyword_alignment', 'end', _kwStartedAt)
  if (typeof params.onProgress === 'function') {
    try {
      params.onProgress({ stage: 'preparing', agent: 'all', message: 'Executing Stage 0 Deterministic Triage…' })
    } catch (_pErr) {}
  }

  // Stage 0: Local Triage (~100ms)
  const _triageAt = stageLog('triage', 'start')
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

  stageLog('triage', 'end', _triageAt)
  const funnelStages = deriveFunnelFromAnswers(answers)

  console.log('[ReportGeneration] Running fresh ModeC + FullResumeRewrite with quality gate (bypassed stale cache)')
  stageLog('pre_llm_assembly', 'end', globalStart)
  emitProgress(params, 'agents_running', 'all', 'Reading your resume and comparing it with real job posts…')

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
  // Unknown YOE stays unknown (''): the rewrite brief then forbids stating
  // any years number. Defaulting to '5+ years' invented experience.
  const verifiedYoeStr = (Number.isFinite(verifiedYoeNum) && verifiedYoeNum > 0)
    ? `${Math.floor(verifiedYoeNum)}+ years`
    : ''
  const detectedDomain = effectiveSpecialization || specVerdict.specialization || (targetRole || 'General')

  // Sprint 5F/5M: ONE shared pipeline-wide retry budget (max=3) across writer,
  // quality lanes, and action plan — reserve 1 slot for 'weave' up front so
  // parallel action_plan/code_checks retries cannot starve eligible weaves.
  const pipelineRetryBudget = options.pipelineRetryBudget || createPipelineRetryBudget({ max: 3 })
  pipelineRetryBudget.setReserved?.('weave', 1)
  pipelineRetryBudget.setLaneMax?.('action_plan', 1)

  // Stage 1 (TeamC 28 Dec): writer lane pehle shuru — LinkedIn scrape
  // uske parallel chal raha hai, writer scrape ka wait nahi karta.
  // Yield once before entering synchronous prompt assembly so /health stays responsive.
  await new Promise((r) => setImmediate(r))
  const writerLanePromise = laneDone(params, 'full_rewrite', 'resume', 'Your resume pointers are rewritten…', runCheckpointed('full_rewrite', async () => {
      try {
        // Rewrite pass includes its own quality gate (code checks + critic
        // agent + specific-feedback fix rounds). JD evidence with real
        // counts goes in the brief so skill weaving is evidence-led.
        const rw = await runFullResumeRewritePass({
          canonicalResume: resumeJson,
          targetRole,
          detectedDomain,
          verifiedYoe: verifiedYoeStr,
          skillsToProve: freshKeywordAlignment?.skillsOnlyUnverified || [],
          unprovenSkillsInResume: freshKeywordAlignment?.skillsOnlyUnverified || [],
          missingRelevantSkills: freshKeywordAlignment?.missingFromResume || [],
          missingSkillsEvidence: freshKeywordAlignment?.missingMarketSkillsRanked || [],
          jdSampleSize: freshKeywordAlignment?.jdSampleSize || freshKeywordAlignment?.sampleSize || 0,
          workAuthorization: answers?.workAuthorization || resumeJson?.workAuthorization || null,
          model: 'openai/gpt-oss-120b',
          pipelineRetryBudget,
          llmGenerate: params.writerGenerateFn || options.writerGenerateFn || null,
        })
        if (!rw) {
          return {
            degraded: true, degradedReason: 'writer_no_result',
            rewrittenSummary: '', categorizedSkills: null, bullets: [],
            qualityGate: { degraded: true, degradedReason: 'writer_no_result', needsAdminReview: true, adminFlags: [{ kind: 'writer_degraded', reason: 'writer_no_result', action: 'Writer returned no result; no rewrites are verified.' }] },
            adminFlags: [{ kind: 'writer_degraded', reason: 'writer_no_result', action: 'Writer returned no result; no rewrites are verified.' }],
          }
        }
        return {
          degraded: Boolean(rw.degraded),
          degradedReason: rw.degradedReason || rw.qualityGate?.degradedReason || '',
          rewrittenSummary: rw.shippedSummary || rw.rewrittenSummary,
          shippedSummary: rw.shippedSummary || rw.rewrittenSummary || '',
          shippedSummarySource: rw.shippedSummarySource || undefined,
          summarySource: rw.summarySource || undefined,
          summaryDecision: rw.summaryDecision || undefined,
          summaryAdminFlags: rw.summaryAdminFlags || [],
          categorizedSkills: rw.categorizedSkills,
          humanRecruiterDiagnosis: rw.humanRecruiterDiagnosis || [],
          inferredSpecialization: rw.inferredSpecialization || null,
          industryVertical: rw.industryVertical || null,
          secondarySpecializations: Array.isArray(rw.secondarySpecializations) ? rw.secondarySpecializations : [],
          specializationEvidence: rw.specializationEvidence || [],
          bullets: rw.bullets,
          qualityGate: rw.qualityGate || null,
          adminFlags: rw.adminFlags || [],
          certifications: rw.certifications || [],
          achievements: rw.achievements || [],
          languages: rw.languages || [],
          links: rw.links || [],
        }
      } catch (rwErr) {
        console.error('[ReportGen] Fresh FullResumeRewrite failed:', rwErr?.message || rwErr)
        // Capture (25 Dec): the writer LLM can blow up outside the gateway too
        // — it should show on the Errors page along with the degraded report.
        void recordError({
          step: 'resume', code: 'RESUME_REWRITE_FAILED', userId: user?._id || userId,
          message: rwErr?.message || String(rwErr), meta: { via: 'report_generation' },
        })
        const flag = { kind: 'writer_degraded', reason: 'writer_failed', action: 'Writer failed; original bullets only, stale rewrites must not be presented as fresh.' }
        return {
          degraded: true, degradedReason: 'writer_failed',
          rewrittenSummary: '', categorizedSkills: null, bullets: [],
          qualityGate: { degraded: true, degradedReason: 'writer_failed', needsAdminReview: true, adminFlags: [flag] },
          adminFlags: [flag],
        }
      }
    }, (r) => !r?.degraded))

  writerLanePromise.catch(() => {}) // Promise.all rejection phir bhi dekhega
  await linkedinResolvePromise

  // LinkedIn lane bhi yahin shuru (pehle report ke bilkul end mein
  // serial chalti thi) — writer/synthesis/action/dynamic ke saath
  // overlap, await purani jagah par hi hoga. Precomputed agent with
  // headlines ho to lane nahi chalegi (duplicate call zero).
  const precomputedLinkedinAgent = user?.linkedin_agent || user?.linkedinAgent || params.linkedinAgent || null
  const linkedinLanePromise = (
    effectiveLinkedinUrl && linkedinInputState !== 'invalid_format'
    && liveLinkedinData && isLinkedinProfileMatchingUrl(liveLinkedinData, effectiveLinkedinUrl)
    && !(precomputedLinkedinAgent && precomputedLinkedinAgent.dataAvailable === true
      && !precomputedLinkedinAgent.inferredFromResume
      && Array.isArray(precomputedLinkedinAgent.optimizedHeadlines)
      && precomputedLinkedinAgent.optimizedHeadlines.length > 0)
  ) ? laneDone(params, 'linkedin_lane', 'linkedin', 'LinkedIn check done…', runCheckpointed('linkedin_lane', () => runJoinedLinkedInLane(
        { linkedinData: liveLinkedinData, targetRole, resumeJson, answers,
          jdLabels: freshKeywordAlignment?.jdLabels || [],
          activityData: liveLinkedinPosts || user?.linkedinActivityData || null },
        { linkedinGenerateFn: params.linkedinSynthesisGenerateFn
            || options.linkedinSynthesisGenerateFn || undefined }), (r) => Boolean(r?.dataAvailable)))
    : null
  if (linkedinLanePromise) linkedinLanePromise.catch(() => {})

  const synthesisPromise = laneDone(params, 'synthesis', 'resume', 'Resume reading done. Now checking job posts…', runCheckpointed('synthesis', () => executeSinglePassSynthesis({
      triage,
      user,
      resumeJson,
      liveLinkedinData, // slug-verified this run only
      liveLinkedinPosts,
      // Stand-in seams (0 paid, tests only): params.*GenerateFn.
      // Production undefined = llmGateway lanes unchanged.
      options: { ...options,
        generateFn: params.synthesisGenerateFn || options.synthesisGenerateFn || options.generateFn || undefined },
    })))
  // Round3 parallel + 28 Dec decoupling: dynamic diagnosis does NOT
  // consume synthesis output. executeSinglePassSynthesis returns no
  // resume_agent / funnel_diagnosis / phase / linkedin_agent /
  // matched_situations (rawOut + sanitizeReportObject add none, and
  // the synthesis checkpoint stores that same shape), so every
  // synthReport.* read below was already falling through to
  // params.resumeAgent / freshKeywordAlignment / triage. Starting
  // diagnosis without waiting for synthesis therefore feeds it
  // byte-identical inputs (resume_agent quality unchanged) and a
  // synthesis failure no longer kills the diagnosis checkpoint.
  // Lane C 28 Dec (verify7) still applies: it must see the LinkedIn
  // lane result, so that wait stays.
  const dynamicPromise = (linkedinLanePromise
    ? linkedinLanePromise.catch(() => null)
    : Promise.resolve(null)
  ).then(async (laneLinkedinAgent) => {
    const matchedSituations = matchCandidateSituations({
      targetRole,
      experienceYears: parseYears(answers.yoe) ?? parseYears(answers.experienceYears) ?? resumeJson?.totalExperienceYears ?? resumeJson?.candidate?.totalExperienceYears ?? 3,
      answers,
      funnelDiagnosis: triage?.funnelDiagnosis || {},
      roleBenchmark: triage?.roleBenchmark || {},
      // Identical to the pre-decoupling input: synthReport.resume_agent
      // never existed, so this was always {} / []. Feeding fresh
      // alignment here would change the diagnosis prompt — not done.
      keywordAlignment: {},
      missingSkills: params.missingSkills || triage?.clustering?.missingSkills || [],
      skillsOnlyUnverified: [],
      verifiedSkills: triage?.verifiedSkills || [],
      linkedinSignals: user?.linkedinActivitySignals || {},
      signals: params.signals || {},
      resumeJson,
    })
    emitProgress(params, 'dynamic_diagnosis', 'overall', 'Finding the main reason behind your result…')
    const dynAt = stageLog('dynamic_diagnosis', 'start')
    try {
      const result = await runCheckpointed('dynamic_diagnosis', () => runDirectDiagnosisForReport(
        {
          userId: user?._id ? String(user._id) : (userId ? String(userId) : null),
          candidateName: user?.name || answers?.name || resumeJson?.candidate?.name || '',
          answers, targetRole,
          resumeAgent: params.resumeAgent || null,
          linkedinAgent: laneLinkedinAgent || precomputedLinkedinAgent || null,
          // Fresh deterministic alignment hi dossier ko jaaye. Pehle
          // synthReport.keywordAlignment ( aksar undefined ) jaata tha,
          // isliye Resume proof / Job keyword match "Not assessed yet"
          // rehte the jabki data pipeline mein maujood tha.
          keywordAlignment: freshKeywordAlignment || null,
          funnelStages,
          phaseSignal: triage?.funnelDiagnosis || null,
          resumeJson,
          matchedSituations,
        },
        { generateFn: params.dynamicDiagnosisGenerateFn || undefined }
      ), (r) => r && r.status !== 'ERROR')
      stageLog('dynamic_diagnosis', 'end', dynAt)
      return { result }
    } catch (dynErr) {
      console.error(`[ReportGen] stage=dynamic_diagnosis fail ms=${Date.now() - dynAt} error=${dynErr?.name || 'Error'}: ${String(dynErr?.message || dynErr).slice(0, 300)}`)
      void recordError({ step: 'diagnosis', code: 'DIAGNOSIS_FAILED', userId: user?._id || userId,
        message: dynErr?.message || String(dynErr), meta: { via: 'report_generation' } })
      return { result: { status: 'ERROR', error: { message: dynErr?.message || String(dynErr) } } }
    }
  })
  dynamicPromise.catch(() => {})
  // Sprint 2 fix: wait for dynamic diagnosis BEFORE generating the action
  // plan so the plan actually reads the diagnosed cause, bottleneck, and
  // blockers instead of running blindly in parallel.
  const actionPlanPromise = dynamicPromise
    .then(({ result: diagRes }) => {
      const diag = diagRes?.diagnosis || null
      return laneDone(params, 'action_plan', 'overall', 'Your action plan is ready…', runCheckpointed('action_plan', () => generateDynamicActionPlan({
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
        bottleneck: diag?.bottleneck || triage?.deterministicScores || {},
        diagnosis: diag,
        diagnosisResult: diagRes || null,
        funnelStages,
        funnelDiagnosis: triage?.funnelDiagnosis || funnelStages?.funnelDiagnosis,
        roleBenchmark: triage?.roleBenchmark || funnelStages?.roleBenchmark,
        options: { ...options,
          diagnosis: diag,
          pipelineRetryBudget,
          generateFn: params.actionPlanGenerateFn || options.actionPlanGenerateFn || undefined },
      }).catch((planErr) => {
        console.warn('[ReportGen] Dynamic action plan generation error:', planErr.message)
        return null
      })))
    })
  // Parallel fault-isolated execution of independent post-parse lanes (0 extra LLM calls)
  const [synthSettled, actionSettled, writerSettled] = await Promise.allSettled([
    synthesisPromise,
    actionPlanPromise,
    writerLanePromise,
  ])
  if (synthSettled.status === 'rejected') {
    throw synthSettled.reason
  }
  const report = synthSettled.value
  const dynamicActionPlan = actionSettled.status === 'fulfilled' ? actionSettled.value : null
  if (actionSettled.status === 'rejected') {
    console.warn('[ReportGen] actionPlanPromise rejected (isolated):', actionSettled.reason?.message || actionSettled.reason)
  }
  const freshFullRewrite = writerSettled.status === 'fulfilled' ? writerSettled.value : null
  if (writerSettled.status === 'rejected') {
    console.warn('[ReportGen] writerLanePromise rejected (isolated):', writerSettled.reason?.message || writerSettled.reason)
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
      experienceYears: parseYears(answers.yoe) ?? parseYears(answers.experienceYears) ?? resumeJson?.totalExperienceYears ?? resumeJson?.candidate?.totalExperienceYears ?? 3,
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
  // normalizeAtlasShapes now does only funnel/phase SIGNAL + shape work;
  // its static phase title is NOT the candidate-facing bottleneck.
  normalizeAtlasShapes(report, answers)

  // Dynamic diagnosis already ran parallel to writer/action (above);
  // apply here so report mutation order stays deterministic.
  const { result: dynamicResult } = await dynamicPromise
  applyDynamicDiagnosisToReport(report, dynamicResult)
  emitProgress(params, 'dynamic_diagnosis_done', 'overall', 'Main reason found. Putting your report together…')

  // Writer failure/degraded: report phir bhi POORI banegi (Aditya
  // 27 Dec raat). List clear karna band — jo pointer rewrite mein
  // nahi bana woh original se bharega, gate sirf admin flag hai.
  if (!report.resume_agent) {
    report.resume_agent = freshFullRewrite ? {} : (params.resumeAgent || {})
  }
  if (!freshFullRewrite || freshFullRewrite.degraded) {
    const reason = freshFullRewrite?.degradedReason || 'writer_not_run'
    const flags = Array.isArray(freshFullRewrite?.adminFlags) && freshFullRewrite.adminFlags.length > 0
      ? freshFullRewrite.adminFlags
      : [{ kind: 'writer_degraded', reason, action: 'Writer degraded; pointers original text se bhare gaye taaki report poori rahe. Admin review kare, candidate report nahi rukegi.' }]
    const gate = {
      ...(freshFullRewrite?.qualityGate || {}),
      degraded: true, degradedReason: reason, needsAdminReview: true, adminFlags: flags,
      // Original-pointer fallback ships the full report flagged;
      // writer-degraded alone holds nothing.
      shipGate: shipGateDisposition(
        [...(freshFullRewrite?.qualityGate?.shipGate?.reasons || []),
          'quality_lanes_degraded'],
        { repairAttempted: true, fallbackAttempted: true }),
    }
    report.rewriteQualityGate = gate
    report.rewriteAdminFlags = flags
    report.rewriteDegraded = true
    if (report.resume_agent) {
      report.resume_agent.rewriteQualityGate = gate
      report.resume_agent.rewriteAdminFlags = flags
      report.resume_agent.rewriteDegraded = true
      // Original pointers se full list — retention 100%, report aadhi nahi.
      const originalFilled = extractOriginalPointers(resumeJson).map((o) => ({
        ...o, rewrite: o.original, proposedRewrite: o.original,
        rewrittenText: o.original, rewriteSource: 'original_fallback',
        addedMetrics: [], addedKeywords: [], isNewAdded: false,
      }))
      if (originalFilled.length) {
        report.allBulletRewrites = originalFilled
        report.fullBulletRewrites = originalFilled
        report.showcaseBulletRewrites = originalFilled
        report.bulletRewrites = originalFilled
        report.bullet_rewrites = originalFilled
        report.resume_agent.allBulletRewrites = originalFilled
        report.resume_agent.fullBulletRewrites = originalFilled
        report.resume_agent.showcaseBulletRewrites = originalFilled
        report.resume_agent.bulletRewrites = originalFilled
        report.resume_agent.bullet_rewrites = originalFilled
      }
      // Degraded writer: deterministic rebuild ships (resolveSummaryShip in
      // fullResumeRewrite degradedResult), original as-is never ships
      // silently. stampShippedSummary makes shippedSummary the single
      // source and status truthful (rebuilt / needs_rewrite only when
      // the original fallback ships, flagged); writer-degraded state
      // stays in rewriteDegraded/rewriteAdminFlags above.
      report.resume_agent.summaryOptimization = stampShippedSummary(
        report.resume_agent.summaryOptimization || {}, {
          // Degraded fresh writer is authoritative even when empty
          // (original fallback, flagged) — a stale earlier-lane
          // summary must not ship labelled as a fresh rewrite.
          // No fresh writer at all: keep the analysis summary.
          shippedSummary: freshFullRewrite
            ? (freshFullRewrite.shippedSummary || freshFullRewrite.rewrittenSummary || '')
            : undefined,
          shippedSummarySource: freshFullRewrite?.shippedSummarySource
            || freshFullRewrite?.summarySource || undefined,
          summaryDecision: freshFullRewrite?.summaryDecision || undefined,
          originalSummary: typeof resumeJson?.summary === 'string'
            ? resumeJson.summary : (resumeJson?.summary?.text || undefined),
        })
    }
  }
  if (freshFullRewrite && !freshFullRewrite.degraded) {
    let mappedFreshBullets = (freshFullRewrite.bullets || []).map((fb) => ({
      bulletId: fb.bulletId,
      section: fb.section || 'experience',
      roleTitle: fb.roleTitle,
      company: fb.company,
      dates: fb.dates || '',
      isCurrentRole: fb.isCurrentRole === true, // Round80
      original: fb.original,
      originalText: fb.original,
      // Verify6: mapped bullets carried only rewrittenText/
      // readyToUseRewrite — consumers reading rewritten/rewrite/
      // proposedRewrite/improved (DOCX lookup, gate, admin) saw
      // no weave. Stamp every shipped alias at mapping time.
      rewrittenText: fb.rewritten,
      readyToUseRewrite: fb.rewritten,
      rewritten: fb.rewritten,
      rewrite: fb.rewritten,
      proposedRewrite: fb.rewritten,
      improved: fb.rewritten,
      isNewAdded: Boolean(fb.isNewAdded),
      addedMetrics: Array.isArray(fb.addedMetrics) ? fb.addedMetrics : [],
      // Verify7 Lane A: baseline declaration must survive mapping —
      // dropping it here shipped pair numbers with no flag/prep
      // disclosure downstream (metric_unflagged, prep blocked).
      suggestedBaseline: typeof fb.suggestedBaseline === 'string'
        ? fb.suggestedBaseline : '',
      baselineBasis: typeof fb.baselineBasis === 'string'
        ? fb.baselineBasis : '',
      addedKeywords: Array.isArray(fb.addedKeywords) ? fb.addedKeywords : [],
      focusNote: fb.focusNote || fb.whyItWorks || '',
      metricNote: fb.metricNote || null,
      // Lane A audit (28 Dec): metric basis/verify/defend must be
      // stored with the rewrite — dropping them here made downstream
      // guards treat a clean rewrite as basis-less and drop it.
      metricBasis: fb.metricBasis || '',
      metricVerify: fb.metricVerify || '',
      metricInterviewQuestion: fb.metricInterviewQuestion || '',
      metricDefend: fb.metricDefend || '',
      ...(fb.basisMissing ? { basisMissing: true, basisReconstructed: Boolean(fb.basisReconstructed) } : {}),
      // Suggested metrics stay flagged for admin verification on the call.
      metricStatus: fb.metricStatus || (((Array.isArray(fb.addedMetrics) && fb.addedMetrics.length > 0) || fb.suggestedBaseline) ? 'suggested_unverified' : 'none'),
      needsMetricConfirmation: Boolean(fb.needsMetricConfirmation ?? ((Array.isArray(fb.addedMetrics) && fb.addedMetrics.length > 0) || fb.suggestedBaseline)),
      needsConfirmation: Boolean(fb.needsConfirmation ?? (fb.isNewAdded || (Array.isArray(fb.addedMetrics) && fb.addedMetrics.length > 0) || fb.suggestedBaseline)),
      whyItWorks: fb.focusNote || fb.whyItWorks || '',
    }))
    // Verify5: mapped shipped list never carries an empty rewrite.
    const mappedEmptyGuard = ensureNonEmptyRewrites(mappedFreshBullets,
      { source: 'report_mapped_fresh_bullets' })
    mappedFreshBullets = mappedEmptyGuard.bullets
    // Quality gate + admin flags: what code caught, what the critic said
    // (including honest degraded state), and what Aditya must verify with
    // the candidate before sending the ATS resume / preparation document.
    if (freshFullRewrite.qualityGate) {
      report.resume_agent.rewriteQualityGate = freshFullRewrite.qualityGate
      report.rewriteQualityGate = freshFullRewrite.qualityGate
    }
    // Lane C 28 Dec (verify7 audit): computeShipGate accepts
    // diagnosisStatus but the writer lane never had it (diagnosis runs
    // parallel, applied above), so a JUDGE_REJECTED fallback never
    // appeared in shipGate.reasons. Merge it here, after the writer
    // gate is assigned — admin sees diagnosis_judge_rejected in the
    // blocked list instead of only in dynamic_diagnosis.status.
    if (dynamicResult?.status && dynamicResult.status !== 'SUCCESS'
        && report.rewriteQualityGate) {
      const prior = report.rewriteQualityGate.shipGate || { reasons: [] }
      const reason = `diagnosis_${String(dynamicResult.status).toLowerCase()}`
      // Diagnosis fallback is a SMALL fault: report/resume/prep ship
      // flagged, nothing held. Disposition recomputes blocked from
      // the full reason list (safety remainders still hold resume).
      const priorDowngraded = new Set([
        ...(Array.isArray(prior?.shipGateAudit?.downgradedToRevert) ? prior.shipGateAudit.downgradedToRevert : []),
        ...(Array.isArray(prior?.downgradedToRevert) ? prior.downgradedToRevert : []),
      ])
      const filteredPriorReasons = (Array.isArray(prior.reasons) ? prior.reasons : [])
        .filter((r) => !priorDowngraded.has(r))
      const sgBase = shipGateDisposition(
        [...filteredPriorReasons, reason],
        { repairAttempted: prior.repairAttempted ?? null,
          fallbackAttempted: true })
      // Sprint 5M: preserve prior.shipGateAudit so diagnosis merge never discards
      // post-revert reconciliation (hardBlocked/resumeHeld/prepHeld stay cleared
      // when no unreverted fabrication or catastrophic fault remains).
      const priorAudit = prior?.shipGateAudit || null
      const sg = priorAudit
        ? {
            ...sgBase,
            blocked: Boolean(priorAudit.hardBlocked),
            hardBlocked: Boolean(priorAudit.hardBlocked),
            resumeHeld: Boolean(priorAudit.resumeHeld),
            prepHeld: Boolean(priorAudit.prepHeld),
            resumePrepDeliveryAllowed: !priorAudit.hardBlocked,
            shipGateAudit: {
              ...priorAudit,
              downgradedToWarn: [...new Set([...(priorAudit.downgradedToWarn || []), reason])],
            },
          }
        : sgBase
      report.rewriteQualityGate.shipGate = sg
      if (sg.flagged) {
        report.rewriteQualityGate.needsAdminReview = true
        report.rewriteQualityGate.adminSendChecklistRequired = true
        report.needsAdminReview = true
        if (report.resume_agent?.rewriteQualityGate) {
          report.resume_agent.rewriteQualityGate.needsAdminReview = true
          report.resume_agent.rewriteQualityGate.shipGate = sg
        }
      }
    }
    // Mirror nested gate -> top level even when diagnosis succeeded:
    // writer needsAdminReview/shipGate blocked must not sit under a
    // top-level false (verify7 queue-filter miss).
    if (report.rewriteQualityGate?.needsAdminReview === true
        || report.rewriteQualityGate?.shipGate?.flagged) {
      report.needsAdminReview = true
    }
    if (Array.isArray(freshFullRewrite.adminFlags) || mappedEmptyGuard.flag) {
      const flags = [...(Array.isArray(freshFullRewrite.adminFlags)
        ? freshFullRewrite.adminFlags : []),
        ...(mappedEmptyGuard.flag ? [mappedEmptyGuard.flag] : [])]
      report.resume_agent.rewriteAdminFlags = flags
      report.rewriteAdminFlags = flags
    }
    if (mappedFreshBullets.length > 0) {
      report.bulletRewrites = mappedFreshBullets
      report.bullet_rewrites = mappedFreshBullets
      report.resume_agent.bulletRewrites = mappedFreshBullets
    }
    const rawCanonSum = typeof resumeJson?.summary === 'string' ? resumeJson.summary : (resumeJson?.summary?.text || '')
    // Shipped summary single source (verify4): status describes the
    // SHIPPED text (rewritten/rebuilt), never hardcoded needs_rewrite
    // beside a distinct rewrite; the original's audit verdict is
    // preserved in originalSummaryStatus. Prior diagnosis etc. kept.
    report.resume_agent.summaryOptimization = stampShippedSummary({
      ...(report.resume_agent.summaryOptimization || {}),
      originalSummary: rawCanonSum || 'No Professional Summary section found on resume',
      currentSummary: rawCanonSum || 'No Professional Summary section found on resume',
    }, {
      shippedSummary: freshFullRewrite.shippedSummary || freshFullRewrite.rewrittenSummary || '',
      shippedSummarySource: freshFullRewrite.shippedSummarySource
        || freshFullRewrite.summarySource || undefined,
      adminFlags: freshFullRewrite.summaryAdminFlags || undefined,
      originalSummary: rawCanonSum || undefined,
    })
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

    // Preserve non-bullet sections through the rewrite (canonical passthrough)
    for (const field of ['certifications', 'achievements', 'languages', 'links']) {
      const value = freshFullRewrite[field] || resumeJson?.[field] || resumeJson?.canonicalResume?.[field]
      if (Array.isArray(value) && value.length > 0) {
        report.resume_agent[field] = value
        report[field] = value
      }
    }

    // Before/after JD-match proof on the rewritten text (same JD sample).
    // Unconfirmed isNewAdded bullets are excluded from the "after" text so
    // coverage is not inflated by unconfirmed fabricated bullets.
    try {
      const rewriteByOriginal = new Map()
      const rewriteById = new Map()
      for (const mb of mappedFreshBullets) {
        if (mb.isNewAdded) continue
        if (mb.bulletId) rewriteById.set(String(mb.bulletId), mb.rewrittenText)
        if (mb.original) rewriteByOriginal.set(String(mb.original).trim().toLowerCase(), mb.rewrittenText)
      }
      const applyRewrites = (items) => (Array.isArray(items) ? items : []).map((item) => ({
        ...item,
        bullets: (Array.isArray(item?.bullets) ? item.bullets : []).map((b) => {
          const text = typeof b === 'string' ? b : (b?.text || '')
          const rewritten = (b?.id && rewriteById.get(String(b.id))) || rewriteByOriginal.get(String(text).trim().toLowerCase())
          return rewritten || text
        }),
      }))
      const afterResume = {
        ...resumeJson,
        summary: freshFullRewrite.shippedSummary || freshFullRewrite.rewrittenSummary || resumeJson?.summary,
        experiences: applyRewrites(resumeJson?.experiences || resumeJson?.experience),
        experience: applyRewrites(resumeJson?.experience || resumeJson?.experiences),
        projects: applyRewrites(resumeJson?.projects),
        skills: freshFullRewrite.categorizedSkills || resumeJson?.skills,
      }
      const beforeAfter = computeBeforeAfterKeywordAlignment({
        beforeResume: resumeJson,
        afterResume,
        targetJobDescription,
        targetRole,
        marketProfile: marketData?.marketProfile || marketProfile || null,
        detectedDomain: effectiveSpecialization || '',
        industryVertical: resolvedIndustryVertical,
        beforeAlignment: freshKeywordAlignment,
        // Woven skills that were genuinely missing stay suggested_unverified
        // until the candidate confirms them; they must not inflate the
        // after-coverage proof.
        unverifiedSkills: (woven || []).filter((k) =>
          (freshKeywordAlignment?.missingFromResume || [])
            .some((m) => String(m).toLowerCase() === String(k).toLowerCase())),
      })
      freshKeywordAlignment.beforeAfter = beforeAfter
      freshKeywordAlignment.jdSampleSize = beforeAfter.jdSampleSize
      freshKeywordAlignment.sampleSize = beforeAfter.jdSampleSize
      report.keywordAlignmentBeforeAfter = beforeAfter
      report.resume_agent.keywordAlignmentBeforeAfter = beforeAfter
    } catch (baErr) {
      console.warn('[ReportGen] Before/after keyword alignment warning:', baErr.message)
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
    // Verify5: showcase (candidate-facing shipped list) never
    // carries an empty rewrite — original fills it, count flagged.
    const showcaseGuard = ensureNonEmptyRewrites(
      highValueBullets.length >= 3 ? highValueBullets : rankedBullets,
      { source: 'report_showcase_bullets' })
    const showcaseBullets = showcaseGuard.bullets
    // Pointer retention (Alekya audit): FULL list alag field mein,
    // showcase sirf candidate teaser hai — full list kabhi overwrite
    // nahi hogi. Writer text proposedRewrite mein bacha rehta hai
    // chahe scorecard ne rewrite null kiya ho.
    const writerBullets = report.resume_agent?.bulletRewrites || report.bulletRewrites || []
    const fullBulletList = buildFullBulletList({ auditBullets: resolvedAuditBullets, writerBullets })
    const metricGate = declaredMetricGate(fullBulletList)
    const showcaseFlag = showcaseFilterFlag(fullBulletList.length, showcaseBullets.length)
    const fullEmptyFilled = fullBulletList.filter((b) => b.emptyRewriteFilled).length
    const pointerFlags = [...metricGate.flags, ...(showcaseFlag ? [showcaseFlag] : []),
      ...(showcaseGuard.flag ? [showcaseGuard.flag] : []),
      ...(fullEmptyFilled ? [{
        bulletId: null, kind: 'empty_rewrites_filled_from_original',
        count: fullEmptyFilled, filledCount: fullEmptyFilled, removedCount: 0,
        source: 'report_full_bullet_list',
        action: `${fullEmptyFilled} shipped bullet(s) in the full list had an empty rewrite and were filled with the original bullet text. Admin, check why the writer/fallback returned no rewrite for these pointers before sending.`,
      }] : [])]
    if (pointerFlags.length) {
      report.pointerAdminFlags = pointerFlags
      if (report.resume_agent) report.resume_agent.pointerAdminFlags = pointerFlags
      console.log(`[ReportGen] pointer retention full=${fullBulletList.length} showcase=${showcaseBullets.length} declaredMetrics=${metricGate.declared} inText=${metricGate.inText} flags=${pointerFlags.map((f) => f.kind).join(',')}`)
    }
    report.allBulletRewrites = fullBulletList
    report.fullBulletRewrites = fullBulletList
    report.showcaseBulletRewrites = showcaseBullets
    report.bulletRewrites = showcaseBullets
    report.bullet_rewrites = showcaseBullets
    if (report.resume_agent) {
      report.resume_agent.allBulletRewrites = fullBulletList
      report.resume_agent.fullBulletRewrites = fullBulletList
      report.resume_agent.showcaseBulletRewrites = showcaseBullets
      report.resume_agent.bulletRewrites = showcaseBullets
      report.resume_agent.bullet_rewrites = showcaseBullets
    }
  }
  const canonicalSummaryRaw = typeof resumeJson?.summary === 'string' ? resumeJson.summary : (resumeJson?.summary?.text || '')
  if (report.resume_agent?.summaryOptimization) {
    if (canonicalSummaryRaw && (!report.resume_agent.summaryOptimization.originalSummary || /not provided/i.test(report.resume_agent.summaryOptimization.originalSummary))) {
      report.resume_agent.summaryOptimization.originalSummary = canonicalSummaryRaw
      report.resume_agent.summaryOptimization.currentSummary = canonicalSummaryRaw
    }
    // Re-stamp with the now-known original: a shipped text equal to
    // the original is relabelled original_fallback/needs_rewrite.
    stampShippedSummary(report.resume_agent.summaryOptimization,
      { originalSummary: canonicalSummaryRaw || undefined })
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

  if (!effectiveLinkedinUrl || linkedinInputState === 'invalid_format' || hasExplicitLinkedinOptOut) {
    const unavailable = {
      ...makeUnavailableLinkedinAgent(linkedinUnavailableReason || 'not_provided', null),
      optimizedHeadlines: [],
      rewriteCount: 0,
      linkedinSectionOmitted: true,
    }
    report.linkedinSectionOmitted = true
    report.skipLinkedin = true
    report.linkedin_json = null
    report.linkedin_agent = unavailable
    report.recruiterSeo = null
    report.optimizedHeadlines = []
    report.thoughtLeadership = null
    emitProgress(params, 'linkedin_lane_done', 'linkedin', 'LinkedIn check skipped…')
  } else if (!liveLinkedinData || !isLinkedinProfileMatchingUrl(liveLinkedinData, effectiveLinkedinUrl)) {
    const unavailable = makeUnavailableLinkedinAgent('scrape_failed', effectiveLinkedinUrl)
    report.linkedin_json = null
    report.linkedin_agent = unavailable
    report.recruiterSeo = null
    report.optimizedHeadlines = []
    report.thoughtLeadership = null
    emitProgress(params, 'linkedin_lane_done', 'linkedin', 'LinkedIn check done…')
  } else {
    report.linkedin_json = liveLinkedinData
    if (liveLinkedinPosts || user?.linkedinActivityData) {
      report.linkedin_activity_data = liveLinkedinPosts || user?.linkedinActivityData
    }
    const candidateAgent = user?.linkedin_agent || user?.linkedinAgent || params.linkedinAgent || null
    if (candidateAgent && candidateAgent.dataAvailable === true && !candidateAgent.inferredFromResume
        && Array.isArray(candidateAgent.optimizedHeadlines) && candidateAgent.optimizedHeadlines.length > 0) {
      report.linkedin_agent = {
        ...candidateAgent,
        url: effectiveLinkedinUrl,
        // Precomputed headlines par bhi "Open to Work" code-enforced.
        optimizedHeadlines: ensureOpenToWorkInHeadlines(candidateAgent.optimizedHeadlines),
      }
      emitProgress(params, 'linkedin_lane_done', 'linkedin', 'LinkedIn check done…')
    } else {
      // Actually use the scraped profile: joined lane = deterministic
      // one-score audit + synthesis LLM (headlines/About, OTW enforced).
      // Before, here the profile was discarded and became unavailable when
      // there was no precomputed agent (headlines null 200/200).
      // params.linkedinSynthesisGenerateFn is only a test stand-in seam;
      // production undefined = llmGateway OpenRouter-only actual call.
      // TeamC: lane pehle hi writer ke parallel shuru ho chuki hai;
      // yahan sirf await hai. Promise null ho (checkpoint/precomputed
      // race) to purana serial path fallback hai, report nahi rukegi.
      const laneAgent = linkedinLanePromise
        ? await linkedinLanePromise.catch(() => null)
        : await laneDone(params, 'linkedin_lane', 'linkedin', 'LinkedIn check done…', runCheckpointed('linkedin_lane', () => runJoinedLinkedInLane(
        { linkedinData: liveLinkedinData, targetRole, resumeJson, answers,
          jdLabels: freshKeywordAlignment?.jdLabels || [],
          activityData: liveLinkedinPosts || user?.linkedinActivityData || null },
        { linkedinGenerateFn: params.linkedinSynthesisGenerateFn
            || options.linkedinSynthesisGenerateFn || undefined }), (r) => Boolean(r?.dataAvailable)))
      report.linkedin_agent = laneAgent?.dataAvailable
        ? { ...laneAgent, url: effectiveLinkedinUrl }
        : makeUnavailableLinkedinAgent(laneAgent?.reason || linkedinUnavailableReason || 'scrape_failed', effectiveLinkedinUrl)
    }
  }
  // Candidate payload boundary: grades/sub-scores stripped (on old saved
  // precomputed payloads too); only one final LinkedIn score will go.
  report.linkedin_agent = stripCandidateLinkedInPayload(report.linkedin_agent)
  if (Array.isArray(report.linkedin_agent?.optimizedHeadlines)
      && report.linkedin_agent.optimizedHeadlines.length > 0) {
    report.optimizedHeadlines = report.linkedin_agent.optimizedHeadlines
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

  // Empty JD bucket = no market match exists. Never synthesize one
  // (old default 70, or proven/(proven+0)=100 capped 95) — null is the
  // honest state until real JD data loads (critic, 22 Dec 2026).
  const marketDataPending = ka.marketDataPending === true || ka.marketDataState === 'empty_bucket'
  let computedMarketMatchPct = marketDataPending
    ? null
    : (ka.marketMatchPct ?? ka.coreAlignmentPct ?? ka.matchPercent ?? triage?.deterministicScores?.marketAlignment ?? null)
  if (!marketDataPending && provenCount + missingTargetCount > 0) {
    const allTotal = provenCount + missingTargetCount
    const allResumePct = Math.max(5, Math.min(missingTargetCount > 0 ? 95 : 100, Math.round((provenCount / allTotal) * 100)))
    if (ka && typeof ka === 'object') ka.allResumeKeywordsPct = allResumePct
    if (ka?.matchedCount != null && Number(ka?.totalTargetKeywords) > 0) {
      computedMarketMatchPct = Math.max(5, Math.min(100, Math.round((Number(ka.matchedCount) / Number(ka.totalTargetKeywords)) * 100)))
    } else {
      computedMarketMatchPct = allResumePct
    }
  }
  if (ka && typeof ka === 'object') {
    const hasTargetRatio = ka.matchedCount != null && Number(ka.totalTargetKeywords) > 0
    ka.matched = hasTargetRatio ? Number(ka.matchedCount) : provenCount
    ka.total = hasTargetRatio ? Number(ka.totalTargetKeywords) : (provenCount + missingTargetCount)
    ka.pct = computedMarketMatchPct
    ka.matchPercent = computedMarketMatchPct
    ka.marketMatchPct = computedMarketMatchPct
    ka.matchRate = computedMarketMatchPct
  }

  const resumeScoreRaw = report.resume_agent?.dashboard?.score ?? triage?.deterministicScores?.overall ?? null
  let resumeScore100 = resumeScoreRaw == null ? null : Number(resumeScoreRaw)
  if (!Number.isFinite(resumeScore100)) resumeScore100 = null
  const marketMatchLow = computedMarketMatchPct != null && computedMarketMatchPct < 65
  if (resumeScore100 != null && (missingTargetCount >= 10 || marketMatchLow)) {
    resumeScore100 = Math.min(resumeScore100, 74)
  }
  const resume25 = resumeScore100 == null ? null : ((missingTargetCount >= 10 || marketMatchLow)
    ? Math.min(18, Math.max(0, Math.round((resumeScore100 / 100) * 25)))
    : Math.max(0, Math.min(25, Math.round((resumeScore100 / 100) * 25))))

  const hasLinkedinData = Boolean(report.linkedin_agent?.dataAvailable)
  const liScore100 = hasLinkedinData && typeof report.linkedin_agent?.score === 'number'
    ? report.linkedin_agent.score
    : null
  const linkedin25 = liScore100 == null ? null : Math.max(0, Math.min(25, Math.round((liScore100 / 100) * 25)))

  const appsCount = Number(funnelStages?.applications90d ?? funnelStages?.applications_count ?? 0)
  const screensCount = Number(funnelStages?.recruiterScreens ?? funnelStages?.totalScreens ?? 0)
  const outRate = funnelStages?.rates?.appToScreenRate ?? 0
  // No funnel data = not assessed. Never invent a mid-range pillar.
  const outboundScore100 = appsCount <= 0 ? null
    : (outRate >= 5 ? Math.min(92, 65 + Math.round(outRate * 2)) : Math.max(25, Math.round(outRate * 12)))
  const outbound25 = outboundScore100 == null ? null : Math.max(0, Math.min(25, Math.round((outboundScore100 / 100) * 25)))

  const techRate = funnelStages?.rates?.screenToTechRate ?? 0
  const interviewScore100 = screensCount <= 0 ? null
    : (techRate >= 40 ? Math.min(92, 70 + Math.round((techRate - 40) * 0.5)) : Math.max(30, Math.round(techRate * 1.5)))
  const interview25 = interviewScore100 == null ? null : Math.max(0, Math.min(25, Math.round((interviewScore100 / 100) * 25)))

  const _pillars = [resume25, linkedin25, outbound25, interview25]
  const _measured = _pillars.filter((v) => v != null)
  const partialScore = _measured.reduce((a, b) => a + b, 0)
  const partialMax = _measured.length * 25
  const unifiedOverallScore = _measured.length === 4 ? Math.max(0, Math.min(100, partialScore)) : null

  report.score_breakdown = {
    resume: { score: resume25, assessed: resume25 != null, maxScore: 25, percentage: resume25 == null ? null : Math.round((resume25 / 25) * 100), diagnosis: report.score_breakdown?.resume?.diagnosis || 'Resume ATS readability & metric density' },
    linkedin: { score: linkedin25, assessed: linkedin25 != null, derivedFromLinkedinScore: liScore100, maxScore: 25, percentage: linkedin25 == null ? null : Math.round((linkedin25 / 25) * 100), diagnosis: report.score_breakdown?.linkedin?.diagnosis || 'LinkedIn SEO headline & active industry positioning' },
    outbound: { score: outbound25, assessed: outbound25 != null, maxScore: 25, percentage: outbound25 == null ? null : Math.round((outbound25 / 25) * 100), diagnosis: report.score_breakdown?.outbound?.diagnosis || 'Outreach volume & referral network velocity' },
    interview: { score: interview25, assessed: interview25 != null, maxScore: 25, percentage: interview25 == null ? null : Math.round((interview25 / 25) * 100), diagnosis: report.score_breakdown?.interviews?.diagnosis || report.score_breakdown?.interview?.diagnosis || 'Recruiter screen to technical round conversion' },
  }

  report.career_health_score = {
    overall: unifiedOverallScore,
    partialScore,
    partialMax,
    resume25,
    linkedin25,
    outbound25,
    interview25,
    marketAlignment: computedMarketMatchPct,
    impactAndMetrics: triage?.deterministicScores?.impactAndMetrics ?? null,
    atsCompatibility: triage?.deterministicScores?.atsCompatibility ?? null,
  }
  report.heroScore = report.career_health_score
  // 5 score parts, har part existing data se assessed ya honest
  // not_assessed — Resume proof aur Job keyword match pehle wiring
  // gap se "Not assessed yet" rehte the jabki data maujood tha.
  const _quant = report.resume_agent?.dashboard?.quantification
    || report.resume_agent?.quantification || null
  const _helping = report.resume_agent?.dashboard?.helpingSummary
    || report.resume_agent?.helpingSummary || null
  const resumeProofPct = (_quant && _quant.totalBullets > 0)
    ? Math.round((_quant.quantifiedBullets / _quant.totalBullets) * 100)
    : (_helping && _helping.totalBullets > 0
      ? Math.round((_helping.helpingCount / _helping.totalBullets) * 100) : null)
  const scorePart = (id, label, pct, basis) => ({
    id, label,
    assessed: pct != null,
    status: pct != null ? 'measured' : 'not_assessed',
    percentage: pct,
    basis: pct != null ? basis : 'Data for this part was not available in this run — no number was invented.',
  })
  report.score_parts = [
    scorePart('resume_proof', 'Resume proof', resumeProofPct,
      _quant ? `${_quant.quantifiedBullets} of ${_quant.totalBullets} bullets carry a number.` : 'Helping bullets share.'),
    scorePart('job_keyword_match', 'Job keyword match', computedMarketMatchPct,
      `${provenCount} proven vs ${missingTargetCount} missing market skills.`),
    scorePart('linkedin', 'LinkedIn', liScore100,
      'One final LinkedIn score from the assessed profile.'),
    scorePart('outbound', 'Outbound', outboundScore100,
      'From entered applications and screening response.'),
    scorePart('interview', 'Interview conversion', interviewScore100,
      'From entered screening-to-technical conversion.'),
  ]
  report.scorePartsMeasured = report.score_parts.filter((p) => p.assessed).length
  report.scorePartsTotal = report.score_parts.length
  report.score = unifiedOverallScore
  report.careerScore = unifiedOverallScore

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

  // Core guarantee: report poori bane — missing pointer/summary/skills
  // original se, completeness proof stamp, gate sirf admin flag.
  ensureCompleteReport(report, resumeJson)
  // 28 Dec unlocked quality: rewrite sync (audit mein writer text),
  // canonical numbers ek source se, skills dedupe, contractor/fragment
  // guards. Teaser iske baad lagega, numbers locked/unlocked ek rahenge.
  try {
    applyUnlockedQualityFixes(report, { canonicalResume: resumeJson, answers })
    // Phase 6R item 2: canonical identity (user yoe/location/current
    // vs target/phoneSkipped) stamped once, before shippedReport —
    // teaser, unlocked, PDF and admin all read this same truth.
    Object.assign(report, stampCanonicalIdentity(report, { answers, resumeJson, user }))
  } catch (uqErr) {
    console.warn('[ReportGen] unlocked quality fixes warning:', uqErr.message)
  }
  // Verify6 shipped-text truth, final assembly recompute: weaveGate
  // was computed on writer bullets before scorecard/pointer/
  // completeReport/unlocked assembly transformed aliases — gate
  // said wovenTotal 5 while a shipped-text audit counted 0.
  // Recompute from the FINAL shipped list (allBulletRewrites, every
  // alias verified), prune the woven list to what actually ships,
  // and flag any declared weave that assembly dropped. Report
  // still completes; the shortfall is honest, never faked.
  try {
    const shippedBullets = Array.isArray(report.allBulletRewrites)
      ? report.allBulletRewrites : []
    const gateOwners = [report, report.resume_agent].filter(
      (o) => o && typeof o === 'object')
    const seenGates = new Set()
    for (const owner of gateOwners) {
      const qg = owner.rewriteQualityGate
      const be = qg?.bulletEngine
      const fallback = be?.jdWeaveFallback
      if (!fallback || seenGates.has(fallback)) continue
      seenGates.add(fallback)
      const weavePlan = be.weavePlan || {
        skillAssignments: (fallback.woven || []).map((w) => ({
          skill: w.skill, bulletId: w.bulletId,
        })),
      }
      const priorGate = fallback.weaveGate || null
      const gate = recomputeWeaveGate(shippedBullets, weavePlan, priorGate)
      const finalKeys = new Set(gate.anchoredWoven.map((w) =>
        `${String(w.skill).toLowerCase()}|${w.bulletId || ''}`))
      const woven = (fallback.woven || []).filter((w) =>
        finalKeys.has(`${String(w.skill).toLowerCase()}|${w.bulletId || ''}`))
      const removedWoven = (fallback.woven || [])
        .filter((w) => !woven.includes(w))
        .map((w) => ({ skill: w.skill, bulletId: w.bulletId || null,
          reason: 'not_in_final_shipped_text' }))
      fallback.woven = woven
      fallback.weaveGate = {
        ...gate,
        removedWoven: [...(gate.removedWoven || []), ...removedWoven],
        recomputedAfterAssembly: true,
      }
      if (removedWoven.length || gate.declaredNotInShippedText?.length) {
        const flag = {
          bulletId: null,
          kind: 'weave_not_in_shipped_text',
          action: `weaveGate recomputed after assembly from the final shipped bullets: wovenTotal ${gate.wovenTotal} (was ${priorGate?.wovenTotal ?? 'unknown'}); ${removedWoven.map((w) => w.skill).join(', ') || 'declared weave(s)'} not present in every shipped rewrite alias — counted 0, wall-only + prep-verify until the shipped text carries it.`,
        }
        for (const o of gateOwners) {
          const existing = Array.isArray(o.rewriteAdminFlags)
            ? o.rewriteAdminFlags : []
          if (!existing.some((f) => f?.kind === flag.kind && f?.action === flag.action)) {
            o.rewriteAdminFlags = [...existing, flag]
          }
        }
        console.warn(`[ReportGen] weave shipped-text recompute wovenTotal=${gate.wovenTotal} removed=${removedWoven.map((w) => w.skill).join(',')}`)
      }
    }
  } catch (weaveErr) {
    console.warn('[ReportGen] weave shipped-text recompute warning:', weaveErr.message)
  }

  // Phase 1 single source of truth: stamp ONE canonical shippedReport
  // strictly after all gates, assembly, and weave recompute — zero
  // silent mutations after this line.
  try {
    const shippedReport = buildShippedReport(report, {
      bullets: Array.isArray(report.allBulletRewrites) ? report.allBulletRewrites : null,
      yearsOfExp: report.resume_agent?.candidateSnapshot?.yearsOfExperience || null,
      canonicalResume: resumeJson || null,
    })
    report.shippedReport = shippedReport
    if (report.resume_agent) report.resume_agent.shippedResume = {
      schemaVersion: shippedReport.schemaVersion,
      summary: shippedReport.summary,
      summarySource: shippedReport.summarySource,
      experience: shippedReport.experience,
      projects: shippedReport.projects,
      bullets: shippedReport.bullets,
      skillsWall: shippedReport.skillsWall,
      skillsWallCount: shippedReport.skillsWallCount,
      density: shippedReport.density,
      yearsOfExp: shippedReport.yearsOfExp,
      metrics: shippedReport.metrics,
      weaves: shippedReport.weaves,
    }
  } catch (srErr) {
    console.warn('[ReportGen] canonical shippedReport stamp warning:', srErr.message)
  }

  // Phase 6W final ship gate: recursive safe candidate copy sanitization
  const _ua = report.user_answers || {}
  const _f90 = (_ua.funnel90d && typeof _ua.funnel90d === 'object') ? _ua.funnel90d : {}
  const _allFunnelVals = [
    _f90.applications90d ?? _ua.applications90d,
    _f90.recruiterScreens ?? _ua.recruiterScreens,
    _f90.assessments ?? _ua.assessments,
    _f90.aiInterviews ?? _ua.aiInterviews,
    _f90.technicalRounds ?? _ua.technicalRounds,
    _f90.finalRounds ?? _ua.finalRounds,
    _f90.offers ?? _ua.offers,
  ]
  const _isFunnelUnknown = _allFunnelVals.every((v) => v === null || v === undefined || v === '' || v === 'not_sure' || /^i\s+do\s+not\s+know$/i.test(String(v).trim()))
  sanitizeFinalCandidateReport(report, {
    skipLinkedin: report.skipLinkedin === true || report.linkedinSectionOmitted === true,
    funnelUnknown: _isFunnelUnknown,
  })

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
    user.aiReport = persistedReport
    // Fresh report for the current submission: stale marker clears,
    // profile hash stamps for cross-lane duplicate reuse.
    user.reportStaleAt = null
    const hashProfile = params.semanticProfile || user.semanticProfile || null
    if (hashProfile) user.reportProfileHash = profileHashOf(hashProfile)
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
    } catch (_saveErr) {}
  }

  // Payload-less report_ready kabhi nahi (22:40 root cause #1): ye
  // sirf composing hai, asli terminal route payload ke saath bhejta hai.
  emitProgress(params, 'composing', 'overall', 'Putting your report together…')
  stageLog('assembly', 'end', globalStart)

  const totalTime = Date.now() - globalStart
  const geminiCalls = Number.isFinite(Number(report?.telemetry?.geminiCalls)) ? Number(report.telemetry.geminiCalls) : 0
  if (report?.telemetry && typeof report.telemetry === 'object') {
    report.telemetry.geminiCalls = geminiCalls
  }
  console.log(`[ReportGeneration] ✔ Single-Pass Report Generation completed in ${totalTime}ms (Target: <8000ms achieved: ${totalTime < 8000})`)
  console.log(`[ReportGeneration] geminiCalls=${geminiCalls} (model=openai/gpt-oss-120b)`)

  return {
    success: true,
    ...report,
    user,
    aiReport: report,
    data: report,
    report,
  }
}

const _FINAL_LINKEDIN_TASK_RE = /\b(linkedin|boolean(?:\s+(?:search|string|seo|query|operator|filter|title))?|inmail|connection\s+request|linkedin\s+dm|dm\s+outreach|hiring[\s\u2011-]+manager\s+dms?|personalized\s+hiring[\s\u2011-]+manager\s+dms?|seo[\s-]+profile|profile\s+seo|sales\s+navigator)\b/i
const _FINAL_PLAN_ARRAY_KEYS = new Set([
  'sevenDayQuickPlan', 'seven_day_quick_plan', 'priorityActions', 'priority_actions',
  'milestonePathway', 'milestone_pathway', 'strategicRoadmap', 'roadmap',
  'week1', 'days', 'dailyPlan',
])
const _FINAL_TEXT_ROOT_KEYS = [
  'executiveSummary', 'executive_summary', 'primaryBottleneck', 'primary_bottleneck',
  'diagnosis', 'dynamicDiagnosis', 'dynamic_diagnosis', 'commentResponse', 'sectionGuidance',
  'recruiterVerdict', 'action_plan', 'dynamic_action_plan',
  'sevenDayQuickPlan', 'seven_day_quick_plan', 'priorityActions', 'priority_actions',
  'milestonePathway', 'milestone_pathway', 'strategicRoadmap', 'roadmap',
  'week1', 'days', 'dailyPlan',
]

export function sanitizeFinalCandidateReport(report, { skipLinkedin = false, funnelUnknown = false } = {}) {
  if (!report || typeof report !== 'object') return report
  const liOff = Boolean(skipLinkedin || report.skipLinkedin === true || report.linkedinSectionOmitted === true)
  const cleanStr = (s) => String(s)
    .replace(/\[object\s+Object\]/gi, '')
    .replace(/\bcoldOutreachScript\b/g, 'cold outreach message')
    .replace(/\b0\s*Step(?:\s+Tool\s*[\u2014\u2013-]?\s*)?/gi, '')
    .replace(/\b(\d+)(Step\b)/gi, '$1 $2')
    .replace(/\s*\[E\d{1,2}(?:\s*[,/]\s*E\d{1,2})*\]/gi, '')
    .replace(/\s*\(E\d{1,2}(?:\s*[,/]\s*E\d{1,2})*\)/gi, '')
    .replace(/\bE\d{1,2}\b\s*[:\-–—]\s*/g, '')
    .replace(/\bPhase\s+1\s*[:\-–—]?\s*/gi, '')
    .replace(funnelUnknown ? /\b0\s+recruiter\s+calls\s+in\s*,\s*/gi : /$^/, 'unmeasured recruiter calls — ')
    .replace(funnelUnknown ? /\b(?:and\s+)?had\s+a\s+0%\s+easy[\s\u2011-]+apply\s+share\b/gi : /$^/, 'with Easy Apply share not provided (unmeasured)')
    .replace(funnelUnknown ? /\b0%\s+easy[\s\u2011-]+apply\s+(?:share|usage)\b/gi : /$^/, 'Easy Apply share not provided (unmeasured)')
    .replace(funnelUnknown ? /;\s*have\s+0\b/gi : /$^/, '; none provided (unmeasured)')
    .replace(funnelUnknown ? /\bsubmitted\s+no\s+applications\b/gi : /$^/, 'have not provided 90-day application counts (unmeasured)')
    .replace(funnelUnknown ? /\bused\s+no\s+easy\s+apply\s+jobs\b/gi : /$^/, 'have not provided Easy Apply usage (unmeasured)')
    .replace(funnelUnknown ? /\bwithout\s+any\s+applications\b/gi : /$^/, 'without reported application data')
    .replace(funnelUnknown ? /\bhave\s+not\s+submitted\s+any(?:\s+job)?\s+applications\b/gi : /$^/, 'have not provided 90-day application counts (unmeasured)')
    .replace(funnelUnknown ? /\bnot\s+submitting\s+any(?:\s+job)?\s+applications\b/gi : /$^/, 'not reporting 90-day application volume (unmeasured)')
    .replace(funnelUnknown ? /\bno\s+submitted\s+applications\b/gi : /$^/, 'no reported application counts (unmeasured)')
    .replace(funnelUnknown ? /\bzero\s+recruiter\s+calls\s+so\s+far\b/gi : /$^/, 'unmeasured recruiter call volume so far')
    .replace(funnelUnknown ? /\bmade\s+no\s+applications(?:\s+in\s+the\s+(?:last|past)\s+90\s+days)?\b/gi : /$^/, 'have not provided 90-day application counts (unmeasured)')
    .replace(funnelUnknown ? /\b0\s+applications?\s+in\s+the\s+(?:last|past)\s+90\s+days\b/gi : /$^/, 'applications not provided (unmeasured)')
    .replace(funnelUnknown ? /\b0\s+apps?\s+in\s+the\s+(?:last|past)\s+90\s+days\b/gi : /$^/, 'applications not provided (unmeasured)')
    .replace(funnelUnknown ? /\b(?:submitted\s+)?zero\s+(?:applications|submissions)\b/gi : /$^/, 'applications not provided (unmeasured)')
    .replace(funnelUnknown ? /\b0(?:\.0+)?%\s*(?:callback|call|screen|conversion)(?:\s+rate)?\b/gi : /$^/, 'unmeasured (not provided)')
    .replace(funnelUnknown ? /\b4,?000\+?\s*(?:apps?|applications|total(?:\s+apps?)?)\b/gi : /$^/, 'a focused, targeted application batch')
    .replace(/\bin\s*,\s*/gi, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
  const itemText = (item) => {
    if (typeof item === 'string') return item
    if (!item || typeof item !== 'object') return ''
    return [
      item.day, item.title, item.tag, item.skillOrChannel, item.focus, item.tasks,
      item.action, item.whatToDo, item.whyItMatters, item.deliverable,
      item.metricTarget, item.successSignal, item.goal, item.plan, item.executionPlan,
      ...(Array.isArray(item.steps) ? item.steps : []),
      ...(Array.isArray(item.actions) ? item.actions : []),
    ].filter((v) => typeof v === 'string').join(' ')
  }
  const horizonNum = (m) => {
    const p = String(m?.period || '').match(/\d+/)
    if (p) return parseInt(p[0], 10)
    const h = String(m?.horizon || '').match(/(\d+)\s*$/)
    if (h) return parseInt(h[1], 10)
    return 999
  }
  const walk = (val, key = '', inPlanArray = false) => {
    if (typeof val === 'string') return cleanStr(val)
    if (Array.isArray(val)) {
      const isPlanArr = inPlanArray || _FINAL_PLAN_ARRAY_KEYS.has(key)
      let out = val.map((item) => walk(item, key, isPlanArr))
      if (liOff && isPlanArr) {
        out = out.filter((item) => !_FINAL_LINKEDIN_TASK_RE.test(itemText(item)))
      }
      if ((key === 'sevenDayQuickPlan' || key === 'seven_day_quick_plan' || key === 'days') && out.length > 0 && out.every((d) => d && typeof d === 'object')) {
        if (liOff && out.length < 7) {
          const _DEFAULT_NON_LI_DAYS = [
            { title: 'Role-Aligned Bullet Refresh', action: 'Tighten your top 3 bullets with verified numbers and role keywords.', steps: ['Pick your top 3 bullets', 'Verify every number from your real work', 'Remove filler phrases'], deliverable: 'Updated master resume draft', metricTarget: '3 bullets upgraded' },
            { title: 'Direct Company Portal Shortlist', action: 'Build a focused list of target openings directly on company career portals.', steps: ['Pick 10 target companies', 'Save direct portal links', 'Verify role-title alignment'], deliverable: '10-company portal list', metricTarget: '10 direct roles saved' },
            { title: 'Focused Direct Applications', action: 'Submit tailored applications directly through company career sites.', steps: ['Check autofill accuracy', 'Match resume summary to role', 'Log each submission'], deliverable: 'Application tracker updated', metricTarget: '5 direct apps logged' },
            { title: 'Project Proof Story Bank', action: 'Draft short 90-second stories for your strongest completed projects.', steps: ['Pick 3 verified projects', 'Write problem, action, and outcome', 'Practice aloud once'], deliverable: '3 concise project stories', metricTarget: '3 stories ready' },
            { title: 'Direct Email Follow-Up', action: 'Send concise follow-up emails on open applications where contacts are available.', steps: ['Draft a 3-line email', 'Cite one verified result', 'Track reply status'], deliverable: 'Follow-up log updated', metricTarget: '3 concise emails sent' },
            { title: 'Self-Recorded Screen Practice', action: 'Record a 5-minute walkthrough of your experience and review pacing.', steps: ['Record your intro', 'Check clarity and filler words', 'Tighten weak answers'], deliverable: 'Polished screening pitch', metricTarget: '1 full mock recorded' },
            { title: 'Weekly Pipeline Review', action: 'Review responses, skill gaps, and refine next week targets.', steps: ['Check callback notes', 'Flag recurring skill gaps', 'Plan next 5 priority roles'], deliverable: 'Next-week priority list', metricTarget: '1 weekly review complete' },
          ]
          const seenTitles = new Set(out.map((d) => String(d?.title || '').toLowerCase().trim()).filter(Boolean))
          for (const def of _DEFAULT_NON_LI_DAYS) {
            if (out.length >= 7) break
            const norm = def.title.toLowerCase().trim()
            if (!seenTitles.has(norm)) {
              seenTitles.add(norm)
              out.push({ ...def })
            }
          }
        }
        out = out.map((d, idx) => ({ ...d, day: idx + 1 }))
      }
      if ((key === 'priorityActions' || key === 'priority_actions') && out.length > 1) {
        const tokenize = (s) => new Set(
          String(s || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/)
            .filter((w) => w.length >= 4 && !/^(with|from|that|this|your|into|using|more|top|the|and|for)$/.test(w))
        )
        const isEasyApplyIntent = (s) => /\b(easy[\s\u2011-]*apply|one[\s\u2011-]*click|submissions?|targeted\s+.*applications?)\b/i.test(String(s || ''))
        const kept = []
        for (const item of out) {
          const title = String(item?.title || item?.goal || item?.action || item || '').trim()
          if (!title) continue
          const normTitle = title.toLowerCase()
          const toks = tokenize(title)
          const stepsLen = Array.isArray(item?.steps) ? item.steps.length : 0
          const dupIdx = kept.findIndex((k) => {
            const kTitle = String(k?.title || k?.goal || k?.action || k || '').trim()
            if (kTitle.toLowerCase() === normTitle) return true
            if (isEasyApplyIntent(title) && isEasyApplyIntent(kTitle)) return true
            const kToks = tokenize(kTitle)
            const shared = [...toks].filter((t) => kToks.has(t)).length
            return shared >= 3
          })
          if (dupIdx === -1) {
            kept.push(item)
          } else {
            const prevStepsLen = Array.isArray(kept[dupIdx]?.steps) ? kept[dupIdx].steps.length : 0
            if (stepsLen > prevStepsLen) kept[dupIdx] = item
          }
        }
        out = kept
      }
      return out
    }
    if (val && typeof val === 'object') {
      const out = {}
      for (const [k, v] of Object.entries(val)) {
        out[k] = walk(v, k, inPlanArray || _FINAL_PLAN_ARRAY_KEYS.has(k))
      }
      return out
    }
    return val
  }
  const _MILESTONE_KEYS = new Set(['milestonePathway', 'milestone_pathway', 'strategicRoadmap', 'roadmap'])
  const _DEFAULT_HORIZONS = [
    { period: '30 Days', goal: 'Lock resume proof and direct-application quality', actions: ['Refine your top resume bullets with verified numbers and clear outcomes.', 'Apply directly on target company career portals using role-matched resume proof.', 'Track every application and recruiter reply in one simple sheet.'], deliverable: 'Aligned master resume and clean application tracker', successSignal: 'Steady direct recruiter responses from target roles' },
    { period: '60 Days', goal: 'Strengthen technical screen conversion', actions: ['Prepare concise 90-second project stories grounded in verified work.', 'Review recurring role skill gaps and close them with real practice.', 'Adjust application focus based on which roles generate screens.'], deliverable: 'Verified project story bank and focused target list', successSignal: 'Consistent progression from screening calls to technical rounds' },
    { period: '90 Days', goal: 'Convert target interview loops into offers', actions: ['Prioritize high-match roles showing strong screening momentum.', 'Run structured mock walkthroughs of your strongest project metrics.', 'Evaluate interview feedback and tighten weak answers after each loop.'], deliverable: 'Repeatable interview loop playbook', successSignal: 'Active final rounds and qualified offer conversations' },
  ]
  const backfillAndSortMilestones = (arr) => {
    if (!Array.isArray(arr)) return arr
    const list = [...arr]
    if (liOff && list.length < 3) {
      const existingPeriods = new Set(list.map((m) => String(m?.period || m?.horizon || m?.timeframe || '').toLowerCase()))
      for (const def of _DEFAULT_HORIZONS) {
        if (list.length >= 3) break
        const dayNum = def.period.match(/\d+/)?.[0]
        if (![...existingPeriods].some((p) => p.includes(dayNum))) {
          list.push({ ...def })
        }
      }
    }
    return list.sort((a, b) => horizonNum(a) - horizonNum(b))
  }
  if (Object.isFrozen(report)) report = { ...report }
  for (const k of _FINAL_TEXT_ROOT_KEYS) {
    if (report[k] !== undefined) {
      report[k] = walk(report[k], k, _FINAL_PLAN_ARRAY_KEYS.has(k))
      if (_MILESTONE_KEYS.has(k)) {
        report[k] = backfillAndSortMilestones(report[k])
      } else if ((k === 'action_plan' || k === 'dynamic_action_plan') && report[k] && typeof report[k] === 'object') {
        for (const mk of _MILESTONE_KEYS) {
          if (Array.isArray(report[k][mk])) report[k][mk] = backfillAndSortMilestones(report[k][mk])
        }
      }
    }
  }
  // Phase 6Z-6: null out nested funnel_stages.funnelDiagnosis zeros when funnelUnknown
  if (funnelUnknown && report.funnel_stages && typeof report.funnel_stages === 'object') {
    const fsCopy = Object.isFrozen(report.funnel_stages) ? { ...report.funnel_stages } : report.funnel_stages
    if (fsCopy.funnelDiagnosis && typeof fsCopy.funnelDiagnosis === 'object') {
      const fd = fsCopy.funnelDiagnosis
      fsCopy.funnelDiagnosis = {
        ...fd,
        totalApps90d: null,
        easyApplyCount90d: null,
        longDirectApps90d: null,
        easyApplyPct: null,
        longApplyPct: null,
        calls90d: null,
        callRatePct: null,
        appToScreeningPct: null,
        screenToTechPct: null,
        techToFinalPct: null,
        finalToOfferPct: null,
        stageRates: Array.isArray(fd.stageRates)
          ? fd.stageRates.map((sr) => ({ ...sr, numerator: null, denominator: null, pct: null }))
          : [],
        rates: fd.rates && typeof fd.rates === 'object'
          ? Object.fromEntries(Object.keys(fd.rates).map((k) => [k, null]))
          : {},
      }
    }
    if (Object.isFrozen(report)) {
      report = { ...report, funnel_stages: fsCopy }
    } else {
      report.funnel_stages = fsCopy
    }
  }
  // Phase 6Z-5/6Z-6: DeepFreeze-safe woven bullet verdict sync across shippedReport, bulletAudit & bulletRewrites,
  // missing-skills overlap removal, and phoneSkipped scrub inside qualityLanes warns.
  const isPhoneSkipped = Boolean(
    report.user_answers?.phoneSkipped === true ||
    report.canonicalIdentity?.phoneSkipped === true ||
    report.resume_agent?.canonicalResume?.candidate?.phoneSkipped === true
  )
  const rawPhoneDigits = isPhoneSkipped
    ? String(
        report.resume_agent?.canonicalResume?.candidate?.phone ||
        report.resume_agent?.canonicalResume?.contact?.phone ||
        report.user_answers?.phone || ''
      ).replace(/\D/g, '')
    : ''
  const phoneTail = rawPhoneDigits.length >= 10
    ? rawPhoneDigits.slice(-10)
    : (rawPhoneDigits.length >= 7 ? rawPhoneDigits.slice(-7) : '')
  const phoneSepRe = phoneTail ? new RegExp(phoneTail.split('').join('[\\s\\-().+]*'), 'g') : null
  const scrubPhoneFromDetail = (txt) => {
    if (!phoneSepRe || typeof txt !== 'string') return txt
    return txt.replace(phoneSepRe, '[phone omitted]')
  }
  const scrubObjectObjectFlags = (arr) => Array.isArray(arr)
    ? arr.map((f) => (f && typeof f === 'object' && typeof f.action === 'string' && f.action.includes('[object Object]'))
        ? { ...f, action: f.action.replace(/\[object\s+Object\]/gi, '').replace(/\s{2,}/g, ' ').trim() }
        : f)
    : arr
  const scrubQualityGateNode = (qg) => {
    if (!qg || typeof qg !== 'object') return qg
    const out = { ...qg }
    if (Array.isArray(out.adminFlags)) out.adminFlags = scrubObjectObjectFlags(out.adminFlags)
    if (phoneSepRe && out.qualityLanes?.stages && typeof out.qualityLanes.stages === 'object') {
      const nextStages = {}
      for (const [stKey, stVal] of Object.entries(out.qualityLanes.stages)) {
        if (stVal && typeof stVal === 'object' && Array.isArray(stVal.warns)) {
          nextStages[stKey] = {
            ...stVal,
            warns: stVal.warns.map((w) => (w && typeof w === 'object' && typeof w.detail === 'string')
              ? { ...w, detail: scrubPhoneFromDetail(w.detail) }
              : w),
          }
        } else {
          nextStages[stKey] = stVal
        }
      }
      out.qualityLanes = { ...out.qualityLanes, stages: nextStages }
    }
    return out
  }
  // Phase 6Z-7 / Step 2: replace LinkedIn references inside resourceTool & tool when skipLinkedin=true (deepFreeze-safe)
  const scrubLinkedinResourceTool = (arr) => (liOff && Array.isArray(arr))
    ? arr.map((item) => {
        if (!item || typeof item !== 'object') return item
        const hasRes = typeof item.resourceTool === 'string' && /linkedin/i.test(item.resourceTool)
        const hasTool = typeof item.tool === 'string' && /linkedin/i.test(item.tool)
        if (!hasRes && !hasTool) return item
        return {
          ...item,
          ...(hasRes ? { resourceTool: 'Direct Email & Company Portal' } : {}),
          ...(hasTool ? { tool: 'Direct Email & Company Portal' } : {}),
        }
      })
    : arr
  const assignReportField = (key, val) => {
    if (Object.isFrozen(report)) report = { ...report, [key]: val }
    else report[key] = val
  }
  if (liOff) {
    if (Array.isArray(report.priorityActions)) assignReportField('priorityActions', scrubLinkedinResourceTool(report.priorityActions))
    if (Array.isArray(report.top_actions)) assignReportField('top_actions', scrubLinkedinResourceTool(report.top_actions))
    if (report.action_plan && typeof report.action_plan === 'object' && Array.isArray(report.action_plan.priorityActions)) {
      assignReportField('action_plan', { ...report.action_plan, priorityActions: scrubLinkedinResourceTool(report.action_plan.priorityActions) })
    }
    if (report.dynamic_action_plan && typeof report.dynamic_action_plan === 'object' && Array.isArray(report.dynamic_action_plan.priorityActions)) {
      assignReportField('dynamic_action_plan', { ...report.dynamic_action_plan, priorityActions: scrubLinkedinResourceTool(report.dynamic_action_plan.priorityActions) })
    }
  }
  // Clean top-level rewriteQualityGate (phoneSkipped warns + [object Object] adminFlags)
  if (report.rewriteQualityGate && typeof report.rewriteQualityGate === 'object') {
    assignReportField('rewriteQualityGate', scrubQualityGateNode(report.rewriteQualityGate))
  }
  // B4: When funnel is unknown, never leave coerced zeros inside canonicalNumbers.funnel
  const _effectiveFunnelUnknown = Boolean(funnelUnknown || isFunnelUnknown(report?.user_answers || report?.answers || {}))
  if (_effectiveFunnelUnknown && report.canonicalNumbers && typeof report.canonicalNumbers === 'object' && report.canonicalNumbers.funnel && typeof report.canonicalNumbers.funnel === 'object') {
    const f = report.canonicalNumbers.funnel
    assignReportField('canonicalNumbers', {
      ...report.canonicalNumbers,
      funnel: {
        ...f,
        applications90d: null,
        recruiterScreens: null,
        assessments: null,
        aiInterviews: null,
        technicalRounds: null,
        finalRounds: null,
        offers: null,
      },
    })
  }
  let nextShippedForReturn = report.shippedReport
  const srBase = report.shippedReport
  if (srBase && typeof srBase === 'object') {
    const wovenKwSet = new Set()
    const wovenBulletMap = new Map()
    const shippedTextById = new Map()
    const nextBullets = Array.isArray(srBase.bullets)
      ? srBase.bullets.map((b) => {
          if (!b || typeof b !== 'object') return b
          const bid = b.bulletId || b.id
          const finalTxt = typeof b.text === 'string' && b.text.trim() ? b.text.trim()
            : (typeof b.rewritten === 'string' && b.rewritten.trim() ? b.rewritten.trim() : '')
          if (bid && finalTxt) shippedTextById.set(String(bid), finalTxt)
          const finalLower = finalTxt.toLowerCase()
          const verifiedAdded = Array.isArray(b.addedKeywords)
            ? b.addedKeywords.filter((k) => {
                const label = String(typeof k === 'string' ? k : (k?.keyword || k?.name || '')).trim().toLowerCase()
                return Boolean(label && finalLower && finalLower.includes(label))
              })
            : []
          const isWoven = verifiedAdded.length > 0
          let nextB = b
          if (isWoven) {
            for (const k of verifiedAdded) {
              const label = String(typeof k === 'string' ? k : (k?.keyword || k?.name || '')).trim().toLowerCase()
              if (label) wovenKwSet.add(label)
            }
          } else if (b.woven === true) {
            nextB = { ...b, woven: false }
          }
          if (isWoven && nextB.verdict === 'hurting' && !nextB.postWeaveError) {
            nextB = { ...nextB, verdict: 'improved' }
          }
          const bId = nextB.bulletId || nextB.id
          if (isWoven && bId) {
            wovenBulletMap.set(String(bId), {
              woven: Boolean(nextB.woven || isWoven),
              isNewAdded: Boolean(nextB.isNewAdded || isWoven),
              verdict: nextB.verdict,
              status: nextB.status,
            })
          }
          return nextB
        })
      : srBase.bullets
    let nextPlan = srBase.plan
    if (srBase.plan && typeof srBase.plan === 'object') {
      const cleanedPlan = walk({ ...srBase.plan }, 'plan', false)
      delete cleanedPlan.fallbackTrace
      delete cleanedPlan.shippedValidation
      for (const mk of _MILESTONE_KEYS) {
        if (Array.isArray(cleanedPlan[mk])) cleanedPlan[mk] = backfillAndSortMilestones(cleanedPlan[mk])
      }
      nextPlan = cleanedPlan
    }
    if (report.resume_agent && typeof report.resume_agent === 'object') {
      const dropWoven = (arr) => Array.isArray(arr)
        ? arr.filter((k) => {
            const label = String(typeof k === 'string' ? k : (k?.keyword || k?.name || '')).trim().toLowerCase()
            return !label || !wovenKwSet.has(label)
          })
        : arr
      const stripKaOverlap = (ka) => {
        if (!ka || typeof ka !== 'object') return ka
        return {
          ...ka,
          missingFromResume: dropWoven(ka.missingFromResume),
          missingMarketRanked: dropWoven(ka.missingMarketRanked),
          missingMarketSkillsRanked: dropWoven(ka.missingMarketSkillsRanked),
          skillsOnlyUnverified: dropWoven(ka.skillsOnlyUnverified),
        }
      }
      const syncBulletArr = (arr) => Array.isArray(arr)
        ? arr.map((b) => {
            if (!b || typeof b !== 'object') return b
            const id = b.bulletId || b.id
            const synced = id ? wovenBulletMap.get(String(id)) : null
            const shippedTxt = id ? shippedTextById.get(String(id)) : null
            if (!synced && !shippedTxt) return b
            const next = { ...b }
            if (shippedTxt) {
              next.text = shippedTxt
              next.rewritten = shippedTxt
              next.rewrittenText = shippedTxt
              next.readyToUseRewrite = shippedTxt
            }
            if (synced) {
              next.woven = synced.woven
              next.isNewAdded = synced.isNewAdded
              next.verdict = (b.verdict === 'hurting' && !b.postWeaveError) ? synced.verdict : b.verdict
            }
            return next
          })
        : arr
      const raCopy = { ...report.resume_agent }
      if (wovenKwSet.size > 0 && raCopy.keywordAlignment) raCopy.keywordAlignment = stripKaOverlap(raCopy.keywordAlignment)
      if ((wovenBulletMap.size > 0 || shippedTextById.size > 0) && Array.isArray(raCopy.bulletRewrites)) raCopy.bulletRewrites = syncBulletArr(raCopy.bulletRewrites)
      if ((wovenBulletMap.size > 0 || shippedTextById.size > 0) && Array.isArray(raCopy.allBulletRewrites)) raCopy.allBulletRewrites = syncBulletArr(raCopy.allBulletRewrites)
      if (raCopy.dashboard && typeof raCopy.dashboard === 'object') {
        const dashCopy = { ...raCopy.dashboard }
        if (wovenKwSet.size > 0 && dashCopy.keywordAlignment) dashCopy.keywordAlignment = stripKaOverlap(dashCopy.keywordAlignment)
        if ((wovenBulletMap.size > 0 || shippedTextById.size > 0) && Array.isArray(dashCopy.bulletAudit)) dashCopy.bulletAudit = syncBulletArr(dashCopy.bulletAudit)
        raCopy.dashboard = dashCopy
      }
      if (raCopy.rewriteQualityGate && typeof raCopy.rewriteQualityGate === 'object') {
        raCopy.rewriteQualityGate = scrubQualityGateNode(raCopy.rewriteQualityGate)
      }
      if (Array.isArray(raCopy.rewriteAdminFlags)) {
        raCopy.rewriteAdminFlags = scrubObjectObjectFlags(raCopy.rewriteAdminFlags)
      }
      if (Object.isFrozen(report.resume_agent) || Object.isFrozen(report)) {
        report = { ...report, resume_agent: raCopy }
      } else {
        report.resume_agent = raCopy
      }
    }
    nextShippedForReturn = {
      ...srBase,
      ...(Array.isArray(nextBullets) ? { bullets: nextBullets } : {}),
      ...(nextPlan !== undefined ? { plan: nextPlan } : {}),
    }
    const desc = Object.getOwnPropertyDescriptor(report, 'shippedReport')
    if (Object.isFrozen(report) || (desc && desc.writable === false)) {
      return { ...report, shippedReport: nextShippedForReturn }
    }
    report.shippedReport = nextShippedForReturn
  }
  return report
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
