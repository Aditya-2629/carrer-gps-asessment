/**
 * LinkedIn Agent — V2.0 (Hybrid Deterministic-Audit + Generative-Optimizer)
 *
 * Full pipeline:
 * 1. Data Cleaning & Normalization (linkedinNormalizer.js)
 * 2. Deterministic Pre-Audit Engine (linkedinSignalEngine.js)
 * 3. Cross-Agent Discrepancy Engine (linkedinCrossAnalyzer.js)
 * 4. 100-Point Recruiter Rubric Scorecard (linkedinScorecard.js)
 * 5. Generative Optimizer: 1 LLM call for Headlines, About, Skills, & Red Flags (linkedinSynthesis.js)
 *
 * Zero breaking changes: Preserves contract shape (score, grade, grades, checks, issues)
 * so existing frontend components (ResumeScoreCard, LinkedInDeepDiagnosis) render without modification.
 */

import { normalizeLinkedInProfile } from './linkedinNormalizer.js'
import { extractLinkedInSignals } from './linkedinSignalEngine.js'
import { extractLinkedInActivitySignals } from './linkedinActivityEngine.js'
import {
  evaluateThoughtLeadershipAndSocialSeo,
  buildDeterministicThoughtLeadership,
} from './linkedinThoughtLeadershipEvaluator.js'
import { analyzeCrossAgentDiscrepancies } from './linkedinCrossAnalyzer.js'
import { computeLinkedInScorecard } from './linkedinScorecard.js'
import {
  synthesizeLinkedInOptimizations,
  buildDeterministicOptimizations,
} from './linkedinSynthesis.js'
import { buildKeywordMap, recruiterFilterChecklist, pasteGuide, alreadyGoodGate, isInferredProfile, profileEvidence } from './linkedinGuards.js'

export const LINKEDIN_AGENT_VERSION = '4.1.0-v2'

/**
 * Builds the empty/no-data payload when profile is null or unparseable.
 */
function makeNoDataResult(reason = 'not_provided') {
  const na = (label) => ({ score10: null, status: 'not_assessed', label, hurtingReason: 'LinkedIn data available nahi — assess nahi kiya gaya.' })
  return {
    agent: 'linkedin', version: LINKEDIN_AGENT_VERSION, computedAt: new Date().toISOString(),
    dataAvailable: false, status: 'not_assessed', reason,
    score: null, grade: null, gradeLabel: 'Not Assessed', grades: {},
    sectionAudit: { headline: na('Headline'), about: na('About Section'), featured: na('Featured Section'),
      skills: na('Skills Bank'), activityAndNetworking: na('Activity & Networking') },
    checks: [], issues: [], timelineMismatches: [], timelineWarnings: [], titleDrift: [],
    skillGaps: [], discrepancies: [], droppedImpact: [], missingSkills: [], missingSections: [],
    visualAudit: { hasPicture: null, hasBanner: null, issues: [] },
    activitySignals: null, thoughtLeadership: null, optimizations: null,
    keywordMap: null, recruiterFilterChecklist: null, pasteGuide: null,
    summary: { fix: 0, warn: 0, pass: 0 },
  }
}

/**
 * @deprecated Round-2: resume se profile invent karna band. Hamesha null —
 * missing LinkedIn = not_assessed, inferred profile kabhi score nahi hoga.
 */
export function inferProfileFromResume() {
  return null
}

export function resolveEffectiveProfile(rawProfile, resumeContext = {}) {
  // GUARD: resume se profile invent karke score NAHI. Sirf asal scraped profile.
  return normalizeLinkedInProfile(rawProfile)
}

/**
 * Evaluates LinkedIn Recruiter Search Visibility Index (0-100)
 * Simulates recruiter boolean search ranking algorithms on LinkedIn Recruiter.
 */
export function calculateRecruiterSeoScore({ headline = '', about = '', experiences = [], targetRole = '' }) {
  let score = 100
  const penalties = []
  const headlineLower = (headline || '').toLowerCase()

  // 1. Weak / Desperate phrasing penalty
  if (/\b(aspiring|seeking|looking for|open to work|fresher|entry[\s-]level|actively looking)\b/i.test(headlineLower)) {
    score -= 21
    penalties.push({
      rule: 'WEAK_INTENT_KEYWORD',
      impact: '-21 pts',
      critique: 'Recruiter search algorithms prioritize active practitioners, not "aspiring" titles.',
    })
  }

  // 2. Missing target role anchor in headline
  if (targetRole && !headlineLower.includes(targetRole.toLowerCase())) {
    score -= 22
    penalties.push({
      rule: 'MISSING_EXACT_ROLE_TITLE',
      impact: '-22 pts',
      critique: `Your headline does not contain exact keyword "${targetRole}", burying you in recruiter boolean queries.`,
    })
  }

  // 3. Lack of primary tech stack / proof metric in headline
  if (!headline.includes('|') && !headline.includes('•') && !headline.includes('–')) {
    score -= 15
    penalties.push({
      rule: 'UNSTRUCTURED_HEADLINE',
      impact: '-15 pts',
      critique: 'Headline lacks structured separator syntax (Role | Core Stack | Impact Metric).',
    })
  }

  // 4. Empty or generic About section
  if (!about || about.length < 100) {
    score -= 15
    penalties.push({
      rule: 'INSUFFICIENT_ABOUT_LENGTH',
      impact: '-15 pts',
      critique: 'About section is too brief (<150 characters) to pass recruiter semantic search filters.',
    })
  }

  const finalScore = Math.max(25, Math.min(score, 100))

  return {
    seoScore: finalScore,
    status: finalScore >= 80 ? 'RECRUITER_MAGNET' : finalScore >= 60 ? 'AVERAGE_VISIBILITY' : 'SEARCH_INVISIBLE',
    penalties,
  }
}

/**
 * Deterministic analysis of the candidate's scraped LinkedIn profile and resume context.
 * Can be run synchronously or used as the deterministic base for LLM synthesis.
 *
 * @param {Object} rawProfile - scraped or raw LinkedIn profile data
 * @param {Object} [resumeContext] - { canonicalResume, extractedFacts, targetRole }
 * @param {Object} [activitySignals] - deterministic activity & social signals
 * @returns {Object} Canonical LinkedIn Agent report
 */
export function analyzeLinkedInProfile(rawProfile, resumeContext = {}, activitySignals = null) {
  const profile = normalizeLinkedInProfile(rawProfile)
  if (isInferredProfile(rawProfile) || profile.inferredFromResume) {
    return makeNoDataResult('inferred_profile_rejected')
  }
  if (!profile.isValid) return makeNoDataResult('not_provided')
  if (!profileEvidence(profile).sufficient) return makeNoDataResult('insufficient_profile_evidence')

  const rawTargetRole =
    resumeContext?.targetRole ||
    resumeContext?.canonicalResume?.candidate?.targetRole ||
    ''
  const targetRole = (
    typeof rawTargetRole === 'string'
      ? rawTargetRole
      : (rawTargetRole?.title || rawTargetRole?.value || rawTargetRole?.label || rawTargetRole?.name || rawTargetRole?.targetRole || String(rawTargetRole || ''))
  ).trim()

  const signals = extractLinkedInSignals(profile, resumeContext)
  const crossAnalysis = analyzeCrossAgentDiscrepancies(profile, resumeContext, signals)
  const scorecard = computeLinkedInScorecard(signals, crossAnalysis, targetRole, activitySignals)

  const recruiterSeo = calculateRecruiterSeoScore({
    headline: profile.headline || '',
    about: profile.about || '',
    experiences: profile.experiences || [],
    targetRole,
  })

  return {
    agent: 'linkedin',
    version: LINKEDIN_AGENT_VERSION,
    computedAt: new Date().toISOString(),
    dataAvailable: true,
    inferredFromResume: Boolean(profile.inferredFromResume),
    signals,
    score: scorecard.score,
    grade: scorecard.grade,
    gradeLabel: scorecard.gradeLabel,
    grades: scorecard.grades,
    sectionAudit: scorecard.sectionAudit,
    checks: scorecard.checks,
    issues: scorecard.issues,
    timelineMismatches: crossAnalysis.timelineMismatches,
    timelineWarnings: crossAnalysis.timelineWarnings || crossAnalysis.timelineMismatches || [],
    titleDrift: crossAnalysis.titleDrift,
    skillGaps: crossAnalysis.skillGaps,
    discrepancies: crossAnalysis.discrepancies,
    droppedImpact: crossAnalysis.droppedImpact,
    missingSkills: crossAnalysis.missingSkills,
    missingSections: crossAnalysis.missingSections || [],
    visualAudit: crossAnalysis.visualAudit || { hasPicture: false, hasBanner: false, issues: [] },
    activitySignals: activitySignals || null,
    thoughtLeadership: null,
    recruiterSeo,
    keywordMap: buildKeywordMap(profile, resumeContext),
    recruiterFilterChecklist: recruiterFilterChecklist(profile, resumeContext),
    pasteGuide: pasteGuide(),
    alreadyGoodGate: alreadyGoodGate(profile, resumeContext, targetRole),
    optimizedHeadlines: null,
    optimizations: null,
    summary: {
      ...scorecard.summary,
      discrepanciesTotal: crossAnalysis.summary.total,
    },
  }
}

/**
 * Full hybrid evaluation pipeline: deterministic audit + cross-analysis + generative synthesis.
 *
 * @param {Object} params
 * @param {Object} [params.linkedinData] - scraped or raw LinkedIn data
 * @param {Object} [params.profile] - alternative alias for linkedinData
 * @param {Object} [params.resumeContext] - { canonicalResume, extractedFacts, targetRole }
 * @param {boolean} [params.runLlm=true] - whether to run LLM synthesis
 * @returns {Promise<Object>} Complete LinkedIn analysis bundle
 */
export async function evaluateLinkedIn({
  linkedinData = null,
  profile = null,
  activityData = null,
  resumeContext = {},
  answers = null,
  runLlm = true,
  onProgress = null,
  excludeProvider = null,
  preferredProvider = null,
  options = {},
}) {
  const effectiveAnswers = answers || resumeContext?.answers || null
  const rawData = linkedinData || profile || null
  let normalized = normalizeLinkedInProfile(rawData)

  // GUARD (agent ke andar): missing/invalid/inferred profile = honest not-assessed.
  // Resume se profile invent karke score kabhi nahi, fake/sample/previous data kabhi nahi.
  if (isInferredProfile(rawData) || normalized.inferredFromResume) {
    return makeNoDataResult('inferred_profile_rejected')
  }
  if (!normalized.isValid) return makeNoDataResult('not_provided')
  if (!profileEvidence(normalized).sufficient) return makeNoDataResult('insufficient_profile_evidence')

  // Extract candidate ground truth for signals & thought leadership
  const rawTargetRole =
    resumeContext?.targetRole ||
    resumeContext?.canonicalResume?.candidate?.targetRole ||
    normalized?.headline ||
    ''
  const targetRole = (
    typeof rawTargetRole === 'string'
      ? rawTargetRole
      : (rawTargetRole?.title || rawTargetRole?.value || rawTargetRole?.label || rawTargetRole?.name || rawTargetRole?.targetRole || String(rawTargetRole || ''))
  ).trim()

  const canonical = resumeContext?.canonicalResume || {}
  const rawSkills = canonical?.skills || canonical?.top_skills || canonical?.technical_skills || []
  const coreSkills = (Array.isArray(rawSkills) ? rawSkills : [])
    .map((s) => (typeof s === 'string' ? s : s?.name || s?.skill))
    .filter(Boolean)
  const resumeProjects = Array.isArray(canonical?.projects)
    ? canonical.projects
    : Array.isArray(canonical?.featuredProjects)
    ? canonical.featuredProjects
    : []

  // Extract deterministic activity signals (Phase 2)
  const activitySignals = extractLinkedInActivitySignals(activityData, targetRole, coreSkills)

  // 1. Run deterministic base (scorecard + cross-analysis)
  if (onProgress) {
    onProgress({
      stage: 'cross_audit',
      agent: 'linkedin',
      message: 'Cross-auditing resume claims against LinkedIn profile & detecting section omissions…',
    })
  }
  let baseResult
  try {
    baseResult = analyzeLinkedInProfile(normalized, resumeContext, activitySignals)
  } catch (baseErr) {
    console.warn('[LinkedInAgent] analyzeLinkedInProfile encountered error, generating fallback base:', baseErr.message)
    baseResult = makeNoDataResult()
  }
  if (!baseResult.dataAvailable) return baseResult

  // 2. Run generative optimizer and thought leadership evaluation
  let optimizations = null
  let thoughtLeadership = null

  if (runLlm) {
    if (onProgress) {
      onProgress({
        stage: 'llm_synthesis',
        agent: 'linkedin',
        message: 'Synthesizing All-Star headlines, 3-paragraph story, thought leadership, and Canva blueprint…',
      })
    }

    const signals = baseResult.signals || extractLinkedInSignals(normalized, resumeContext)

    const optPromise = synthesizeLinkedInOptimizations(
      normalized,
      resumeContext,
      baseResult.missingSkills || [],
      baseResult.discrepancies || [],
      signals,
      {
        answers: effectiveAnswers,
      }
    ).catch((synthErr) => {
      console.warn('[LinkedInAgent] Generative synthesis encountered error, falling back to deterministic:', synthErr.message)
      return buildDeterministicOptimizations(
        normalized,
        resumeContext,
        baseResult.missingSkills || []
      )
    })

    const tlPromise = evaluateThoughtLeadershipAndSocialSeo({
      activitySignals,
      posts: Array.isArray(activityData?.posts) ? activityData.posts : [],
      resumeContext,
      options: {
        runLlm: true,
        answers: effectiveAnswers,
        ...options,
      },
    }).catch((tlErr) => {
      console.warn('[LinkedInAgent] Thought leadership evaluation failed:', tlErr.message)
      return buildDeterministicThoughtLeadership(
        targetRole,
        coreSkills,
        resumeProjects,
        activitySignals?.isGhostProfile
      )
    })

    const [resolvedOptimizations, resolvedThoughtLeadership] = await Promise.all([optPromise, tlPromise])
    optimizations = resolvedOptimizations
    thoughtLeadership = resolvedThoughtLeadership
  } else {
    optimizations = buildDeterministicOptimizations(
      normalized,
      resumeContext,
      baseResult.missingSkills || []
    )
    thoughtLeadership = buildDeterministicThoughtLeadership(
      targetRole,
      coreSkills,
      resumeProjects,
      activitySignals?.isGhostProfile
    )
  }

  const recruiterSeo = calculateRecruiterSeoScore({
    headline: normalized.headline || '',
    about: normalized.about || '',
    experiences: normalized.experiences || [],
    targetRole,
  })

  const headlines = optimizations?.headlines || []

  const networkingRecommendation =
    activitySignals?.networkingRecommendation ||
    baseResult?.activitySignals?.networkingRecommendation ||
    null

  const visualPrompts = optimizations?.visualPrompts || null

  return {
    ...baseResult,
    inferredFromResume: Boolean(normalized.inferredFromResume),
    activitySignals,
    networkingRecommendation,
    thoughtLeadership,
    recruiterSeo,
    visualPrompts,
    optimizedHeadlines: headlines,
    keywordMap: optimizations?.keywordMap || buildKeywordMap(normalized, resumeContext),
    recruiterFilterChecklist: optimizations?.recruiterFilterChecklist || recruiterFilterChecklist(normalized, resumeContext),
    pasteGuide: optimizations?.pasteGuide || pasteGuide(),
    alreadyGoodGate: optimizations?.alreadyGoodGate || alreadyGoodGate(normalized, resumeContext, targetRole),
    validationFlags: optimizations?.validationFlags || [],
    optimizations: {
      ...(optimizations || {}),
      thoughtLeadership,
      recruiterSeo,
      headlines,
      networkingRecommendation,
      visualPrompts,
    },
  }
}

export class LinkedInAgent {
  static evaluate(params) {
    return evaluateLinkedIn(params)
  }
  static analyze(profile, resumeContext) {
    return analyzeLinkedInProfile(profile, resumeContext)
  }
  static calculateRecruiterSeoScore(params) {
    return calculateRecruiterSeoScore(params)
  }
}

export default {
  LinkedInAgent,
  evaluateLinkedIn,
  analyzeLinkedInProfile,
  calculateRecruiterSeoScore,
  LINKEDIN_AGENT_VERSION,
}
