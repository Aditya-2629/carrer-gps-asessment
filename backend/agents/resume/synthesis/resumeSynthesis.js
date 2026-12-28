/**
 * Resume Synthesis Agent — V3
 *
 * The ONLY stage in the pipeline that makes an LLM call.
 * Receives: compactResume + signals + facts + analyserObservations + targetRole.
 * Produces: final analysis in V2.2 JSON contract.
 *
 * Design rules:
 * - Synthesis decides what becomes an issue (NOT analysers, NOT signals).
 * - Context sent to LLM is compact — no full canonical JSON.
 * - Analyser observations are summarised compactly before injection.
 * - Maintains full V2.2 output contract for frontend compatibility.
 */

import {
  SYNTHESIS_SYSTEM_PROMPT,
  SYNTHESIS_PROMPT_VERSION,
  SYNTHESIS_PROMPT_VERSION_V4,
  RESUME_SYNTHESIS_PROMPT,
  RESUME_SYNTHESIS_PROMPT_V4,
  renderResumeSynthesisPromptV4,
} from './resumeSynthesis.prompt.js'
import { formatCompactSignalSummary } from '../signals/signalEngine.js'
import { formatCompactFactsSummary } from '../facts/resumeFactExtractor.js'
import { filterGroundedObservations } from '../analyzers/evidenceAnalyzer.js'
import { formatPrecomputedSignalsForPrompt } from '../signals/precomputedSignals.js'
import { formatSkillGuidanceForPrompt } from '../skillsEngine/index.js'
import { formatDomainContextForPrompt } from '../market/domainClassifier.js'
import { formatUsMarketSignalsForPrompt } from '../market/usMarketSignals.js'
import { formatMarketProfileForPrompt } from '../market/marketProfileBuilder.js'
import { getDynamicFewShotExamples } from '../../../services/promptExampleService.js'
import {
  computeKeywordAlignment,
  weaveKeywordsIntoBullets,
} from '../market/keywordAlignment.js'
import { inferRoleFromKeywordFrequency } from '../resumeAgent.normalizer.js'

export {
  SYNTHESIS_PROMPT_VERSION,
  SYNTHESIS_PROMPT_VERSION_V4,
  RESUME_SYNTHESIS_PROMPT,
  RESUME_SYNTHESIS_PROMPT_V4,
  renderResumeSynthesisPromptV4,
  weaveKeywordsIntoBullets,
}

// ─── Observation Formatter ────────────────────────────────────────────────────

/**
 * Formats grounded analyser observations into a compact, token-efficient
 * block for injection into the synthesis user prompt.
 *
 * @param {Object} groundedObservations - Output from filterGroundedObservations()
 * @returns {string}
 */
function formatCompactObservations(groundedObservations) {
  if (!groundedObservations || typeof groundedObservations !== 'object') return ''

  const lines = ['## ANALYSER OBSERVATIONS (Pre-computed, Grounded)']
  lines.push('These are evidence and context — NOT automatic issues. Use recruiter judgment to decide significance.\n')

  const WEIGHT_EMOJI = { high: '[HIGH]', medium: '[MED]', low: '[LOW]' }

  for (const [analyzerName, output] of Object.entries(groundedObservations)) {
    const obs = (output?.observations || []).filter((o) => o.evidenceLocated !== false)
    if (obs.length === 0) continue

    const label = analyzerName.replace(/([A-Z])/g, ' $1').toUpperCase().trim()
    lines.push(`### ${label}`)

    for (const o of obs) {
      const weight = WEIGHT_EMOJI[o.weight] || '[LOW]'
      const location = [o.itemId, o.bulletId].filter(Boolean).join(' / ')
      lines.push(`${weight} [${o.type}]${location ? ` @${location}` : ''}`)
      lines.push(`   ${o.description}`)
      if (o.llmGuidance) {
        lines.push(`   GUIDANCE: ${o.llmGuidance}`)
      }
    }
    lines.push('')
  }

  return lines.join('\n')
}

// ─── Classification Formatter (V2.4) ──────────────────────────────────────────

/**
 * Formats evidence classifications into a compact summary for the LLM prompt.
 *
 * @param {Object} evidenceClassifications - Output from classifyAllEvidence()
 * @returns {string}
 */
function formatCompactClassificationSummary(evidenceClassifications) {
  if (!evidenceClassifications?.items?.length) return ''
  const lines = ['## INTERNAL EVIDENCE CLASSIFICATION (V2.4 Consistency Context)']
  lines.push('Guidelines: Prefer STRONG for strengths. Prefer WEAK for issues. Omit BORDERLINE/NEUTRAL unless strongly justified. Do NOT use the same bullet as both strength and issue.\n')

  const strongItems = evidenceClassifications.items.filter((i) => i.classification === 'STRONG')
  const borderlineItems = evidenceClassifications.items.filter((i) => i.classification === 'BORDERLINE')
  const weakItems = evidenceClassifications.items.filter((i) => i.classification === 'WEAK')

  if (strongItems.length > 0) {
    lines.push('Strong Evidence Candidates (prefer for strengths):')
    for (const item of strongItems.slice(0, 6)) {
      lines.push(`- [${item.bulletId}] STRONG: "${item.text.slice(0, 80)}..." (${item.reasons[0] || 'standout impact'})`)
    }
  }

  if (borderlineItems.length > 0) {
    lines.push('\nBorderline Evidence (legitimate technical work, do NOT force into strengths or issues):')
    for (const item of borderlineItems.slice(0, 6)) {
      lines.push(`- [${item.bulletId}] BORDERLINE: "${item.text.slice(0, 80)}..." (${item.reasons[0] || 'legitimate work without metric'})`)
    }
  }

  if (weakItems.length > 0) {
    lines.push('\nWeak Evidence (meaningful defects, prefer for issues):')
    for (const item of weakItems.slice(0, 6)) {
      lines.push(`- [${item.bulletId}] WEAK: "${item.text.slice(0, 80)}..." (${item.reasons[0] || 'vague responsibility or ownership'})`)
    }
  }

  return lines.join('\n')
}

// ─── Role-Specific Context Builder ───────────────────────────────────────────

/**
 * Builds a dynamic ROLE CONTEXT block based on the target role string.
 * Gives the LLM recruiter-specific focus areas for the role level.
 *
 * @param {string} targetRole
 * @returns {string}
 */
function buildRoleContextBlock(targetRole) {
  if (!targetRole || typeof targetRole !== 'string') return ''

  const role = targetRole.toLowerCase()
  const hints = []

  // Seniority signals
  if (/senior|lead|principal|staff|architect|director/i.test(role)) {
    hints.push('Look for: system design ownership, architectural decisions, cross-team impact, mentorship evidence, and initiative beyond assigned tasks.')
    hints.push('Weakness signal: bullets that describe execution only with no ownership or strategic framing.')
  } else if (/junior|entry|graduate|intern|associate/i.test(role)) {
    hints.push('Look for: learning trajectory, project quality, code contribution clarity, and skill application evidence.')
    hints.push('Context: Do NOT penalize for missing leadership or business metrics — focus on demonstrated technical ability and growth signals.')
  } else if (/mid|engineer ii|software engineer|developer/i.test(role)) {
    hints.push('Look for: independent ownership of features, measurable technical outcomes, and clear demonstration of core stack skills.')
  }

  // Domain signals
  if (/ai|ml|machine learning|deep learning|llm|nlp/i.test(role)) {
    hints.push('Domain focus: evaluate model deployment, MLOps evidence, research-to-production signals, and dataset/training pipeline ownership. Generic "used PyTorch" bullets without outcome context are a weak signal.')
  }
  if (/full.?stack|frontend|backend|web/i.test(role)) {
    hints.push('Domain focus: assess API design quality, frontend-backend integration evidence, and performance optimization outcomes.')
  }
  if (/data|analytics|bi|reporting/i.test(role)) {
    hints.push('Domain focus: look for pipeline ownership, data quality outcomes, query/dashboard impact, and stakeholder communication evidence.')
  }
  if (/security|devsecops|cybersec/i.test(role)) {
    hints.push('Domain focus: security controls, compliance outcomes, vulnerability reduction, and proactive threat modeling are first-class impact for this role.')
  }
  if (/devops|sre|platform|infrastructure|cloud/i.test(role)) {
    hints.push('Domain focus: uptime/reliability improvements, deployment velocity, automation scope, and infrastructure cost outcomes are the primary strength signals.')
  }

  if (hints.length === 0) return ''

  return `ROLE CONTEXT (${targetRole}):\n${hints.map((h) => `- ${h}`).join('\n')}`
}

// ─── Message Builder ──────────────────────────────────────────────────────────

/**
 * Builds the system and user messages for the Synthesis LLM call.
 *
 * @param {Object} state - Full ResumeState
 * @returns {Array<{role: string, content: string}>}
 */
export async function buildSynthesisMessages(state) {
// Round63: ['8']/['10']/true Number()/String() se asal score/YOE/role fake
const n63=(v)=>typeof v==='number'&&Number.isFinite(v)?v:typeof v==='string'&&/^-?\d+(?:\.\d+)?$/.test(v.trim())?Number(v.trim()):null
const s63=(v)=>typeof v==='string'?v:''
  const compactResume = state.compactResume || ''
  const signals = state.signals
  const resumeFacts = state.resumeFacts
  const analyzerObservations = state.analyzerObservations || {}
  const evidenceClassifications = state.evidenceClassifications || null
  const targetRole = state.metadata?.targetRole || ''

  // Format compact signal summary (existing V2.3 format)
  const signalSummary = signals ? formatCompactSignalSummary(signals) : ''

  // Format compact facts summary (new V3 layer)
  const factsSummary = resumeFacts ? formatCompactFactsSummary(resumeFacts) : ''

  // Format grounded analyser observations
  const groundedObs = filterGroundedObservations(analyzerObservations)
  const observationsSummary = formatCompactObservations(groundedObs)

  // Format evidence classifications (V2.4 layer)
  const classificationSummary = evidenceClassifications ? formatCompactClassificationSummary(evidenceClassifications) : ''

  // Resolve dynamic role without defaulting to Software Engineer
  const experiences = state.canonicalResume?.experience || state.canonicalResume?.experiences || []
  const resumeTextForRole = [
    state.canonicalResume?.summary?.text || '',
    experiences.map((e) => `${e.role || ''} ${e.title || ''} ${(e.bullets || []).map((b) => (typeof b === 'string' ? b : b?.text || '')).join(' ')}`).join(' '),
    (state.canonicalResume?.skills || []).map((s) => (typeof s === 'string' ? s : s?.name || '')).join(' '),
    compactResume || '',
  ].filter(Boolean).join(' ')
  const inferredRole = inferRoleFromKeywordFrequency(resumeTextForRole)
  const resolvedTargetRole = (typeof targetRole === 'string' && targetRole.trim())
    ? targetRole.trim()
    : (inferredRole && inferredRole !== 'Professional' ? inferredRole : 'Professional')

  // Build user prompt — send only compact context
  let userPrompt = `CANDIDATE RESUME:\n${compactResume}`

  // Precomputed Signals Block (V2.5 Phase 1) injected right after resume content
  if (state.precomputedSignals) {
    const formattedSignals = formatPrecomputedSignalsForPrompt(state.precomputedSignals)
    if (formattedSignals) {
      userPrompt += `\n\n${formattedSignals}`
    }
  }

  if (targetRole) {
    userPrompt += `\n\nTARGET ROLE: ${targetRole}`
  } else if (resolvedTargetRole && resolvedTargetRole !== 'Professional') {
    userPrompt += `\n\nTARGET ROLE: ${resolvedTargetRole}`
  }

  const answers = state.answers || {}
  if (answers && Object.keys(answers).length > 0) {
    userPrompt += `\n\n### CANDIDATE ASSESSMENT CONTEXT (Use this to personalize your critique, summary rewrite, and bullet rewrites):
- Target Role: ${answers.targetRole || targetRole || 'Not specified'}
- Opportunity Type: ${answers.opportunityType || 'Full-Time W2'}
- Experience Level: ${answers.experience || 'Mid-Level'}
- Work Authorization / Visa: ${answers.visa || 'Not specified'}
- Applications Submitted (30d): ${answers.apps30d || answers.appsWeek?.raw || 'Not specified'}
- Active Drop-Off Stage: ${answers.DropOffStage || 'Phase 1'}
- Key Hiring Challenge: ${answers.biggestChallenge || 'Not specified'}
- Candidate's Core Frustration: ${answers.frustration || 'Not specified'}
- What Candidate Already Tried: ${Array.isArray(answers.alreadyTried) ? answers.alreadyTried.join(', ') : (answers.alreadyTried || 'None')}

CRITICAL INSTRUCTION: Tailor the Professional Summary Rewrite and Bullet Rewrites specifically for a candidate at this experience level (${answers.experience || 'Mid-Level'}) and target role (${answers.targetRole || targetRole}), addressing their specific hiring challenge ("${answers.biggestChallenge || 'conversion'}"). Never provide generic text.`
  }

  // Target Job Description (Primary Benchmark — Section 15 priority)
  if (state.targetJobDescription && state.targetJobDescription.trim()) {
    userPrompt += `\n\nTARGET JOB DESCRIPTION (Primary Priority Goal):\n${state.targetJobDescription.trim().slice(0, 5000)}`
  }

  // Sampled Market Intelligence block (V3 Market Intelligence — Section 18)
  const activeMarketProfile = state.marketProfile || state.marketContext?.marketProfile
  if (activeMarketProfile) {
    const marketBlock = formatMarketProfileForPrompt(activeMarketProfile)
    if (marketBlock) {
      userPrompt += `\n\n${marketBlock}`
    }
  }

  // Domain Context block (V3.1 — IT vs non-IT impact vocabulary & metric discovery)
  if (state.domainProfile) {
    const domainContext = formatDomainContextForPrompt(state.domainProfile)
    if (domainContext) {
      userPrompt += `\n\n${domainContext}`
    }
  }

  // US Market Signals block (V3.1 — non-US convention coaching)
  if (state.usMarketSignals) {
    const usMarketContext = formatUsMarketSignalsForPrompt(state.usMarketSignals)
    if (usMarketContext) {
      userPrompt += `\n\n${usMarketContext}`
    }
  }

  // Role-specific context block (Phase 2.4 — V2.6 injection)
  const roleContext = buildRoleContextBlock(resolvedTargetRole)
  if (roleContext) {
    userPrompt += `\n\n${roleContext}`
  }

  let fewShotBlock = ''
  try {
    fewShotBlock = await getDynamicFewShotExamples(resolvedTargetRole, 'bullet_rewrite', 2)
  } catch (_e) {
    fewShotBlock = ''
  }
  if (fewShotBlock) {
    userPrompt += `\n\n${fewShotBlock}`
  }

  if (signalSummary && signalSummary.trim()) {
    userPrompt += `\n\n${signalSummary.trim()}`
  }

  if (factsSummary && factsSummary.trim()) {
    userPrompt += `\n\n${factsSummary.trim()}`
  }

  if (observationsSummary && observationsSummary.trim()) {
    userPrompt += `\n\n${observationsSummary.trim()}`
  }

  if (classificationSummary && classificationSummary.trim()) {
    userPrompt += `\n\n${classificationSummary.trim()}`
  }

  // Skill Framework Guidance (STAR Method and Metric Discovery)
  const allBullets = []
  for (const exp of state.canonicalResume?.experience || []) {
    for (const b of exp.bullets || []) {
      if (b.id && b.text) allBullets.push({ id: b.id, text: b.text })
    }
  }
  for (const proj of state.canonicalResume?.projects || []) {
    for (const b of proj.bullets || []) {
      if (b.id && b.text) allBullets.push({ id: b.id, text: b.text })
    }
  }
  const skillGuidance = formatSkillGuidanceForPrompt(allBullets)
  if (skillGuidance && skillGuidance.trim()) {
    userPrompt += `\n\n${skillGuidance.trim()}`
  }

  // ── Keyword Alignment & Keyword Weaver (V4 Dynamic Recruiter Roast Engine) ──
  const currentExp = experiences[0] || {}
  const currentTitle = s63(currentExp.role) || s63(currentExp.title) || s63(resolvedTargetRole) || 'Professional'
  const currentCompany = s63(currentExp.company) || s63(currentExp.employer) || 'Recent Organization'
  const candidateName = s63(state.canonicalResume?.candidate?.name) || s63(state.canonicalResume?.candidate_name) || s63(state.candidateSnapshot?.name) || 'Candidate'
  // YOE Single Source of Truth: always derive from parsed canonicalResume.totalExperienceYears first
  const parsedYoeNum = n63(state.canonicalResume?.totalExperienceYears)
  const yearsOfExperience =
    (Number.isFinite(parsedYoeNum) && parsedYoeNum > 0 ? `${Math.floor(parsedYoeNum)}+ years` : null) ||
    s63(state.canonicalResume?.years_of_experience) ||
    '5+ years'

  let missingKeywords = (Array.isArray(state.keywordAlignment?.missingFromResume) ? state.keywordAlignment.missingFromResume : Array.isArray(state.keywordAlignment?.missingKeywords) ? state.keywordAlignment.missingKeywords : []).filter((x) => typeof x === 'string')
  let skillsOnlyKeywords = (Array.isArray(state.keywordAlignment?.skillsOnlyUnverified) ? state.keywordAlignment.skillsOnlyUnverified : []).filter((x) => typeof x === 'string')

  if ((!missingKeywords.length && !skillsOnlyKeywords.length) && state.canonicalResume) {
    const computedKw = computeKeywordAlignment({
      canonicalResume: state.canonicalResume,
      targetRole: resolvedTargetRole,
      targetJd: state.targetJobDescription || '',
    })
    state.keywordAlignment = computedKw
    missingKeywords = computedKw.missingFromResume || computedKw.missingKeywords || []
    skillsOnlyKeywords = computedKw.skillsOnlyUnverified || []
  }

  // Pre-compute deterministic keyword weaving across experiences
  const wovenRewrites = weaveKeywordsIntoBullets(experiences, missingKeywords, skillsOnlyKeywords)
  state.wovenBulletRewrites = wovenRewrites
  state.keywordWeaverResults = wovenRewrites

  // Format experience bullets with stable IDs for prompt
  const expBulletsText = experiences.flatMap((exp, expIdx) => {
    const comp = exp.company || exp.employer || `Company ${expIdx + 1}`
    const role = exp.role || exp.title || ''
    return (exp.bullets || []).map((b, bIdx) => {
      const bId = (typeof b === 'object' && b?.id) ? b.id : `exp_${String(expIdx + 1).padStart(3, '0')}_b${String(bIdx + 1).padStart(2, '0')}`
      const bText = typeof b === 'string' ? b : b?.text || ''
      return `[${bId}] (${comp} | ${role}): "${bText}"`
    })
  }).join('\n')

  // Render V4 Silicon Valley Executive Recruiter Teardown block
  const v4RoastBlock = renderResumeSynthesisPromptV4({
    targetRole: resolvedTargetRole,
    candidateName,
    currentTitle,
    currentCompany,
    yearsOfExperience,
    missingKeywords,
    skillsOnlyKeywords,
    experienceBullets: expBulletsText,
  })

  userPrompt += `\n\n==================================================\nSENIOR SILICON VALLEY EXECUTIVE RECRUITER TEARDOWN INSTRUCTIONS (V4)\n==================================================\n${v4RoastBlock}`

  if (wovenRewrites.length > 0) {
    const wovenSummary = wovenRewrites.map((rw) =>
      `- [${rw.bulletId}] (${rw.slot}) Wove "${rw.wovenKeyword}": "${rw.readyToUseRewrite}"`
    ).join('\n')
    userPrompt += `\n\n### DETERMINISTIC KEYWORD WEAVER BENCHMARKS (Pre-computed for injection):\n${wovenSummary}`
  }

  userPrompt += `\n\nAnalyze this resume as a standalone document using the recruiter persona, rules, and required JSON schema above. Return ONLY the valid JSON object now.`

  return [
    { role: 'system', content: SYNTHESIS_SYSTEM_PROMPT },
    { role: 'user', content: userPrompt },
  ]
}

export class ResumeSynthesis {
  /**
   * Builds synthesis messages for the LLM.
   *
   * @param {Object} state - Full ResumeState (V3)
   * @returns {Array<{role: string, content: string}>}
   */
  static async buildMessages(state) {
    return await buildSynthesisMessages(state)
  }

  /**
   * Returns the current synthesis prompt version.
   * @returns {string}
   */
  static get promptVersion() {
    return SYNTHESIS_PROMPT_VERSION
  }
}

export default ResumeSynthesis
