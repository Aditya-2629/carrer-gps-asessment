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
  ensureOpenToWorkInHeadlines,
} from './linkedinSynthesis.js'
import { buildKeywordMap, recruiterFilterChecklist, pasteGuide, alreadyGoodGate, isInferredProfile, profileEvidence, jdTitlesWithSource } from './linkedinGuards.js'
import { buildSectionsChecklist, buildTruthIssues, checkDateConsistency, featuredMediaSummary, genericQualityGaps, outcomeMetricCount } from './linkedinSections.js'

export const LINKEDIN_AGENT_VERSION = '4.1.0-v2'

/**
 * No second score will go in the candidate payload — remove it for real,
 * do not just mark it. The candidate gets one final score + scoreReason +
 * truthIssues + search guidance (a critique of the penalties).
 * seoScore/searchScore/trustScore are only in adminDebug, which
 * is built only on the includeAdminDebug opt-in (admin route) and
 * never goes into the candidate payload/route.
 */
export function candidateRecruiterSeoGuidance(recruiterSeo) {
  if (!recruiterSeo || typeof recruiterSeo !== 'object') return null
  return {
    penalties: (Array.isArray(recruiterSeo.penalties) ? recruiterSeo.penalties : [])
      .map((p) => ({ rule: p.rule, critique: p.critique })),
  }
}
/**
 * Only ONE final score will go in the candidate payload. The inner sub-scores
 * (grades.*.score, sectionAudit.*.score10, thoughtLeadership's
 * domainAlignmentScore/substanceVsFluffScore, activitySignals'
 * substanceScore/domainKeywordOverlapScore) are actually stripped from the
 * candidate copy — status/label/reason will remain, the number will not.
 * The real values are available only in the adminDebug opt-in. The scorecard's
 * inner computation does not change because of this; the strip is only at the payload
 * boundary.
 */
export function candidateStripSubScores(value) {
  if (Array.isArray(value)) return value.map(candidateStripSubScores)
  if (!value || typeof value !== 'object') return value
  const out = {}
  for (const [k, v] of Object.entries(value)) {
    if (/score10$/i.test(k) || /score$/i.test(k)) continue
    out[k] = candidateStripSubScores(v)
  }
  return out
}
export function candidateScoreBasis(scoreBasis) {
  if (!scoreBasis || typeof scoreBasis !== 'object') return null
  const { coreGaps, minorGaps, qualityGaps, lieTypes, capsApplied } = scoreBasis
  return { coreGaps, minorGaps, qualityGaps, lieTypes, capsApplied }
}

/**
 * Builds the empty/no-data payload when profile is null or unparseable.
 */
function makeNoDataResult(reason = 'not_provided') {
  const na = (label) => ({ status: 'not_assessed', label, hurtingReason: 'LinkedIn data is not available — this was not assessed.' })
  return {
    agent: 'linkedin', version: LINKEDIN_AGENT_VERSION, computedAt: new Date().toISOString(),
    dataAvailable: false, status: 'not_assessed', reason,
    score: null, grade: null, gradeLabel: 'Not Assessed',
    optimizedHeadlines: null,
    sectionAudit: { headline: na('Headline'), about: na('About Section'), featured: na('Featured Section'),
      skills: na('Skills Bank'), activityAndNetworking: na('Activity & Networking') },
    checks: [], issues: [], timelineMismatches: [], timelineWarnings: [], titleDrift: [],
    skillGaps: [], discrepancies: [], droppedImpact: [], missingSkills: [], missingSections: [],
    visualAudit: { hasPicture: null, hasBanner: null, issues: [] },
    activitySignals: null, thoughtLeadership: null, optimizations: null,
    keywordMap: null, recruiterFilterChecklist: null, pasteGuide: null,
    sectionsChecklist: [], scoreBasis: null, scoreReason: 'LinkedIn data is not available — no score was assessed.', truthIssues: [],
    datesCheck: { status: 'not_assessed', checked: 0, mismatches: 0, entries: [],
      note: 'LinkedIn data is not available — dates were not assessed.' },
    openToWorkTitles: null, openToWorkTitlesSource: null, openToWorkNote: null, jdTitles: null, targetHeldTitles: null, jdTitleCounts: null, jdTitlesSample: null, jdBucketKey: null, jdTargetRole: null,
    summary: { fix: 0, warn: 0, pass: 0 },
  }
}

/**
 * @deprecated Round-2: inventing a profile from the resume is stopped. Always null —
 * missing LinkedIn = not_assessed, an inferred profile will never be scored.
 */
export function inferProfileFromResume() {
  return null
}

export function resolveEffectiveProfile(rawProfile, resumeContext = {}) {
  // GUARD: NO scoring by inventing a profile from the resume. Only the real scraped profile.
  return normalizeLinkedInProfile(rawProfile)
}

/**
 * Evaluates LinkedIn Recruiter Search Visibility Index (0-100)
 * Simulates recruiter boolean search ranking algorithms on LinkedIn Recruiter.
 */
export function calculateRecruiterSeoScore({ headline = '', about = '', experiences = [], targetRole = '',
  skills = null, skillsCount = null, resumeSkills = null, featured = null, featuredCount = null,
  featuredKnown = true,
  recommendationsCount = null, recommendations = null, connectionsCount = null, profileUrl = '' } = {}) {
  // Search-visibility parts (inner parts; the candidate sees only one final
  // score): full credit for shine in recruiter search —
  // target title, keyword decoration, skills bank, featured, connections.
  // Being generic/template/inflated is not punished here; that is counted in the proof/trust
  // part and truthIssues. The only fault is a lie.
  const penalties = []
  const headlineLower = (headline || '').toLowerCase()
  let score = 0
  // RERATE2: unknown section (field absent in scrape) is NOT known
  // zero. Renormalize over assessed components only.
  let assessedMax = 100
  const add = (points, rule, critique) => {
    score += points
    if (critique) penalties.push({ rule, impact: `${Math.round(points * 10) / 10} pts`, critique })
  }
  // Calibration (critic rerate: very-messed-up 24/24 exactly 34 template
  // score, excellent-thin avg 64): coarse buckets (skills 5/10/15,
  // connections 0/1/3/5) stuck same-shape profiles on one and the same number.
  // Now every part is continuous on the real quantity —
  // anchors are on the old bucket points, interpolation in between,
  // diminishing returns above (20 skills = 13, 35+ = 15; the EXC 94-97
  // top-end inflation also shrinks right here).
  const curve = (x, anchors) => {
    if (!Number.isFinite(x) || x <= anchors[0][0]) return anchors[0][1]
    for (let i = 1; i < anchors.length; i++) {
      if (x <= anchors[i][0]) {
        const [x0, y0] = anchors[i - 1]; const [x1, y1] = anchors[i]
        return y0 + (y1 - y0) * (x - x0) / (x1 - x0)
      }
    }
    return anchors[anchors.length - 1][1]
  }

  // 1. Target title in the headline (20). A title variant (seniority/domain
  // prefix less) gets near-exact credit — the core title itself is the search match.
  const targetCore = (targetRole || '').toLowerCase()
    .replace(/\b(senior|sr|lead|principal|staff|junior|jr|healthcare|clinical|financial|product)\b\s*/g, '')
    .replace(/\s+/g, ' ').trim()
  const heldTitles = (Array.isArray(experiences) ? experiences : [])
    .map((e) => String(e?.title || '').toLowerCase().trim()).filter((t) => t.length >= 4)
  if (targetRole && headlineLower.includes(targetRole.toLowerCase())) score += 20
  else if (targetCore && targetCore.split(' ').length >= 2 && headlineLower.includes(targetCore)) score += 16
  else if (heldTitles.some((t) => headlineLower.includes(t))) {
    // Held structured professional title: real search match, exact
    // target title still better (20) — was partial-word 8 (excellent 61).
    add(15, 'HELD_TITLE_NOT_TARGET', `Your headline has your actual held title; adding the exact target title "${targetRole}" will make recruiter search stronger.`)
  }
  else if (targetRole && targetRole.toLowerCase().split(/\s+/)
      .filter((w) => w.length > 2).some((w) => headlineLower.includes(w))) {
    add(8, 'PARTIAL_ROLE_TITLE', `Your headline does not contain the exact target title "${targetRole}" — an exact title match carries the most weight in recruiter boolean search.`)
  } else {
    add(0, 'MISSING_EXACT_ROLE_TITLE', targetRole
      ? `Your headline does not contain exact keyword "${targetRole}", burying you in recruiter boolean queries.`
      : 'Your headline has no clear role title.')
  }

  // 2. Structured headline: separator + skills/proof segment (10)
  const segments = (headline || '').split(/[|•·]/).map((x) => x.trim()).filter(Boolean)
  if (segments.length >= 2 && segments.slice(1).join(' ').length >= 8) score += 10
  else add(segments.length >= 2 ? 4 : 0, 'UNSTRUCTURED_HEADLINE',
    'Headline lacks structured separator syntax (Role | Core Stack | Impact Metric).')

  // 3. No weak-intent words (10)
  if (!/\b(aspiring|seeking|looking for|fresher|entry[\s-]level|actively looking)\b/i.test(headlineLower)) score += 10
  else add(0, 'WEAK_INTENT_KEYWORD',
    'Recruiter search algorithms prioritize active practitioners, not "aspiring" titles.')

  // 4. About: length + keyword/metric shine (15). A generic or keyword-
  // stuffed About will show in search, so full credit here; being generic
  // will be counted in the trust part, not punished in search.
  const aboutText = about || ''
  const aboutMetrics = outcomeMetricCount(aboutText)
  // Length curve on the old anchors (100->5, 300->9, 600->11, 1200->12)
  // + metric proof up to +3; concise proof-dense About (180+ chars,
  // 2+ metrics) gets a floor of 13 — short real proof will not fall below
  // long filler.
  let aboutScore = curve(aboutText.length, [[0, 0], [100, 5], [300, 10.5], [600, 12], [1200, 12.5]])
    + Math.min(3, aboutMetrics * 1.5)
  if (aboutText.length >= 180 && aboutMetrics >= 2) aboutScore = Math.max(aboutScore, 13)
  aboutScore = Math.min(15, aboutScore)
  if (aboutScore >= 14) score += aboutScore
  else if (aboutText.length >= 180 && aboutMetrics >= 2 && aboutText.length < 600)
    add(aboutScore, 'CONCISE_PROOF_ABOUT', 'Your About section is concise and proof-dense; you can add one project story to make it deeper.')
  else if (aboutText.length >= 600 && aboutMetrics === 0)
    add(aboutScore, 'ABOUT_NO_METRIC', 'Your About section is long but has no number- or result-based claim — put your strongest result in the first line.')
  else if (aboutText.length >= 300)
    add(aboutScore, 'SPECIFIC_ABOUT', 'Your About section is specific; putting your strongest proven result (with a number) in the first line will make it deeper — do not pad it for length.')
  else add(aboutScore, 'INSUFFICIENT_ABOUT_LENGTH', aboutText.length >= 100
    ? 'About section is too brief to pass recruiter semantic search filters.'
    : 'Your About section is empty or very short — your profile will not rank in semantic search.')

  // 5. Skills bank (15) — if there is no data, no points, no guessing
  const skillNames = Array.isArray(skills)
    ? [...new Set(skills.map((x) => String(typeof x === 'string' ? x : x?.name || '').toLowerCase().trim()).filter(Boolean))]
    : null
  const skillTotal = skillNames ? skillNames.length
    : (typeof skillsCount === 'number' ? skillsCount : null)
  // Claimed skills show in the search filter, so full credit for the count;
  // inflated skills without proof are in truthIssues + the trust cap.
  if (skillTotal === null) { assessedMax -= 15; add(0, 'SKILLS_NOT_ASSESSED', 'Skills data is not available — skills points were not assessed for search visibility.') }
  else {
    const skillScore = curve(skillTotal, [[0, 0], [3, 4], [5, 7], [8, 10], [12, 12.5], [20, 14], [35, 15]])
    if (skillTotal >= 20) score += skillScore
    else if (skillTotal >= 5) add(skillScore, 'SKILLS_BANK_FOCUSED', skillTotal >= 10
      ? `${skillTotal} skills are listed — add more proven, relevant skills, not padding.`
      : `${skillTotal} focused skills are listed — add only skills proven in your actual work, not to make the list longer.`)
    else add(skillScore, 'SKILLS_BANK_EMPTY', 'Your skills bank is empty or nearly empty.')
  }

  // 6. Featured proof (10): real separate media/link, not title-only
  const featuredSummary = featuredMediaSummary({
    featured: Array.isArray(featured) ? featured : [],
    featuredCount: typeof featuredCount === 'number' ? featuredCount
      : (Array.isArray(featured) ? featured.length : 0),
    url: profileUrl,
  })
  if (featuredSummary.withMedia >= 2)
    score += curve(featuredSummary.withMedia, [[2, 8.5], [3, 10]])
  else if (featuredSummary.withMedia === 1) add(6, 'FEATURED_THIN', 'Featured has only 1 actual media/link item — pin one more case study or demo.')
  else if (featuredSummary.titleOnly >= 2) add(curve(featuredSummary.titleOnly, [[2, 6], [4, 7.5]]), 'FEATURED_TITLE_ONLY', 'Featured has 2+ items, but no media/link data came through in the scrape — pin an actual case study or demo link so the proof is visible.')
  else if (featuredSummary.titleOnly === 1) add(3, 'FEATURED_TITLE_ONLY', 'Featured has 1 item, but no media/link data came through — pin an actual case study or demo link.')
  else if (featuredSummary.count > 0 && !featuredSummary.mediaAssessed) {
    add(3, 'FEATURED_NOT_ASSESSED', 'Media data for your Featured items is not available — proof was not assessed.')
  } else if (!featuredKnown) {
    assessedMax -= 10
    add(0, 'FEATURED_NOT_ASSESSED', 'Featured data did not come through in the scrape — it was not assessed and was not treated as empty.')
  } else add(0, 'FEATURED_NO_PROOF', featuredSummary.count > 0
    ? 'Your Featured item(s) have no actual file, link or media (only a title, duplicate or profile link) — they provide no proof.'
    : 'Your Featured section is empty — there is no visual proof.')

  // 7. Recommendations (5) + connections (5) — continuous: 800 vs
  // 2000 connections and 1 vs 3 recommendations should give different numbers,
  // not one bucket number (the template score has to be broken).
  const recTotal = typeof recommendationsCount === 'number' ? recommendationsCount
    : (Array.isArray(recommendations) ? recommendations.length : null)
  if (recTotal !== null) {
    const recScore = curve(recTotal, [[0, 0], [1, 3], [2, 4.5], [3, 5]])
    if (recTotal >= 2) score += recScore
    else if (recTotal === 1) add(recScore, 'RECOMMENDATIONS_THIN', 'You have only 1 recommendation — 2-3 real recommendations build trust.')
    else add(0, 'NO_RECOMMENDATIONS', 'You have 0 recommendations — proof from real people is missing.')
  } else { assessedMax -= 5; add(0, 'RECOMMENDATIONS_NOT_ASSESSED', 'Recommendations data is not available — this was not assessed.') }
  if (typeof connectionsCount === 'number') {
    const connScore = curve(Math.log10(Math.max(1, connectionsCount)),
      [[1, 0], [2, 1], [2.3, 3], [2.7, 4.3], [3, 4.7], [3.7, 5]])
    if (connectionsCount >= 500) score += connScore
    else if (connectionsCount >= 200) add(connScore, 'CONNECTIONS_THIN', `${connectionsCount} connections — search reach grows at 500+.`)
    else add(connScore, 'CONNECTIONS_LOW', connectionsCount >= 100
      ? `${connectionsCount} connections is low — 2nd/3rd-degree search reach is limited.`
      : `${connectionsCount} connections is very low.`)
  } else { assessedMax -= 5; add(0, 'CONNECTIONS_NOT_ASSESSED', 'Connections data is not available — this was not assessed.') }

  // 8. Experience metric shine (10): a number/metric claim in the description
  // shows in search/semantic ranking, full credit. Whether the claim is
  // template/generic or real proof is a question for the trust part.
  const expList = Array.isArray(experiences) ? experiences : []
  const expWithMetric = expList.filter((e) =>
    outcomeMetricCount(String(e?.description || e?.summary || '')) > 0).length
  const expWithDesc = expList.filter((e) => String(e?.description || e?.summary || '').length > 60).length
  // Ratio-continuous: desc coverage up to 3 points, metric coverage up to 7
  // — on 1/2 roles with a metric the old ~6 stays, but real differences like 2/3, 3/4
  // show in the number.
  const expScore = expList.length
    ? 3 * (expWithDesc / expList.length) + 7 * (expWithMetric / expList.length) : 0
  if (expWithMetric >= 2 && expScore >= 9) score += expScore
  else if (expWithMetric >= 1) add(expScore, 'EXPERIENCE_PROOF_THIN', 'Only some role(s) have a metric or proof — put an outcome number in every role.')
  else if (expWithDesc > 0) add(expScore, 'EXPERIENCE_NO_METRICS', 'Your experience descriptions have no quantified proof.')
  else add(0, 'EXPERIENCE_NO_PROOF', 'Your experience entries have no detail or proof.')

  const finalScore = Math.max(0, Math.min(
    Math.round((assessedMax > 0 ? (score / assessedMax) * 100 : score) * 10) / 10, 100))
  return {
    // Admin/debug only — seoScore is not used in the candidate render;
    // the candidate sees only one final score + scoreReason + truthIssues,
    // and as search guidance only a critique of the penalties.
    visibility: 'admin_debug', candidateRender: false,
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
export function analyzeLinkedInProfile(rawProfile, resumeContext = {}, activitySignals = null, options = {}) {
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
  const otw = jdTitlesWithSource(resumeContext, targetRole)
  const datesCheck = checkDateConsistency(profile, resumeContext)
  // Lie/mismatch list before the score: a lie-cap will apply to the final score,
  // and below one score the candidate will see every item with proof + fix.
  // The search/trust parts are only in scoreBasis (admin/debug).
  const truthIssues = buildTruthIssues(profile, resumeContext, {
    datesCheck, crossAnalysis,
    allowedTitles: [...(otw.jdTitles || []), ...(otw.targetHeldTitles || [])],
  })
  // Search part BEFORE the scorecard — the final one score is made of search (60) +
  // proof/trust (40), with a cap on lies.
  const recruiterSeo = calculateRecruiterSeoScore({
    headline: profile.headline || '',
    about: profile.about || '',
    experiences: profile.experiences || [],
    targetRole,
    skills: profile.skills || [], skillsCount: profile.skillsCount,
    resumeSkills: resumeContext?.canonicalResume?.skills || resumeContext?.canonicalResume?.technical_skills || null,
    featured: profile.featured || [], featuredCount: profile.featuredCount, featuredKnown: profile.featuredKnown !== false,
    recommendationsCount: profile.recommendationsCount, recommendations: profile.recommendations || null,
    connectionsCount: profile.connectionsCount,
    profileUrl: profile.url || '',
  })
  const scorecard = computeLinkedInScorecard(
    { ...signals, recruiterSeo, qualityGaps: genericQualityGaps(profile, resumeContext), truthIssues },
    crossAnalysis, targetRole, activitySignals)

  return {
    agent: 'linkedin',
    version: LINKEDIN_AGENT_VERSION,
    computedAt: new Date().toISOString(),
    dataAvailable: true,
    inferredFromResume: profile.inferredFromResume === true, // Round80
    signals,
    score: scorecard.score,
    grade: scorecard.grade,
    gradeLabel: scorecard.gradeLabel,
    // Candidate payload: the inner score parts are actually removed
    scoreBasis: candidateScoreBasis(scorecard.scoreBasis),
    scoreReason: scorecard.scoreReason || null,
    truthIssues,
    // Grades/sub-scores NOT in the candidate payload (RERATE 24 Dec:
    // the grades object was on 85/85 scored users). Only one final score +
    // scoreReason + truthIssues will go to the candidate; the real grade
    // numbers only in the adminDebug opt-in. In sectionAudit,
    // status/label/reason will remain, the .score10 number will not.
    sectionAudit: candidateStripSubScores(scorecard.sectionAudit || {}),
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
    activitySignals: activitySignals ? candidateStripSubScores(activitySignals) : null,
    thoughtLeadership: null,
    recruiterSeo: candidateRecruiterSeoGuidance(recruiterSeo),
    // Admin/debug parts only on opt-in, in a separate field — the candidate
    // route never sets this, so it does not go to the candidate.
    // The stripped sub-scores (the real numbers of grades/sectionAudit/activitySignals)
    // are also available only here.
    ...(options?.includeAdminDebug
      ? { adminDebug: { scoreBasis: scorecard.scoreBasis || null, recruiterSeo,
          grades: scorecard.grades || null,
          sectionAudit: scorecard.sectionAudit || null,
          activitySignals: activitySignals || null } }
      : {}),
    sectionsChecklist: buildSectionsChecklist(profile, resumeContext),
    datesCheck,
    keywordMap: buildKeywordMap(profile, resumeContext),
    recruiterFilterChecklist: recruiterFilterChecklist(profile, resumeContext),
    pasteGuide: pasteGuide(),
    openToWorkTitles: otw.titles, openToWorkTitlesSource: otw.source, openToWorkNote: otw.note,
    jdTitles: otw.jdTitles, targetHeldTitles: otw.targetHeldTitles,
    jdTitleCounts: otw.jdTitleCounts, jdTitlesSample: otw.jdTitlesSample,
    jdBucketKey: otw.jdBucketKey, jdTargetRole: otw.jdTargetRole,
    alreadyGoodGate: alreadyGoodGate(profile, resumeContext, targetRole, truthIssues),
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

  // GUARD (inside the agent): missing/invalid/inferred profile = honest not-assessed.
  // Never score by inventing a profile from the resume, never fake/sample/previous data.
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
    baseResult = analyzeLinkedInProfile(normalized, resumeContext, activitySignals,
      { includeAdminDebug: options?.includeAdminDebug === true })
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
        // Test seam: stand-in/mock generateFn (0 paid calls).
        // Production undefined = llmGateway OpenRouter-only.
        generateFn: typeof options?.generateFn === 'function' ? options.generateFn : undefined,
        truthIssues: baseResult.truthIssues || [],
      }
    ).catch((synthErr) => {
      console.warn('[LinkedInAgent] Generative synthesis encountered error, falling back to deterministic:', synthErr.message)
      return buildDeterministicOptimizations(
        normalized,
        resumeContext,
        baseResult.missingSkills || [],
        baseResult.discrepancies || [],
        baseResult.truthIssues || []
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
      baseResult.missingSkills || [],
      baseResult.discrepancies || [],
      baseResult.truthIssues || []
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
    skills: normalized.skills || [], skillsCount: normalized.skillsCount,
    resumeSkills: resumeContext?.canonicalResume?.skills || resumeContext?.canonicalResume?.technical_skills || null,
    featured: normalized.featured || [], featuredCount: normalized.featuredCount, featuredKnown: normalized.featuredKnown !== false,
    recommendationsCount: normalized.recommendationsCount, recommendations: normalized.recommendations || null,
    connectionsCount: normalized.connectionsCount,
    profileUrl: normalized.url || '',
  })

  // "Open to Work" in every rewritten headline — enforce at the exit point.
  const headlines = ensureOpenToWorkInHeadlines(optimizations?.headlines || [])

  const networkingRecommendation =
    activitySignals?.networkingRecommendation ||
    baseResult?.activitySignals?.networkingRecommendation ||
    null

  const visualPrompts = optimizations?.visualPrompts || null

  const candidateSeo = candidateRecruiterSeoGuidance(recruiterSeo)
  // The thoughtLeadership/activitySignals sub-scores are stripped from the candidate copy;
  // the real values are in the adminDebug opt-in (the adminDebug that came from baseResult
  // is only on opt-in, never to the candidate).
  const candidateThoughtLeadership = thoughtLeadership
    ? candidateStripSubScores(thoughtLeadership) : thoughtLeadership
  const candidateActivitySignals = activitySignals
    ? candidateStripSubScores(activitySignals) : activitySignals
  return {
    ...baseResult,
    ...(baseResult.adminDebug
      ? { adminDebug: { ...baseResult.adminDebug,
          thoughtLeadership: thoughtLeadership || null,
          activitySignals: activitySignals || null } }
      : {}),
    inferredFromResume: normalized.inferredFromResume === true,
    activitySignals: candidateActivitySignals,
    networkingRecommendation,
    thoughtLeadership: candidateThoughtLeadership,
    recruiterSeo: candidateSeo,
    visualPrompts,
    optimizedHeadlines: headlines,
    keywordMap: optimizations?.keywordMap || buildKeywordMap(normalized, resumeContext),
    recruiterFilterChecklist: optimizations?.recruiterFilterChecklist || recruiterFilterChecklist(normalized, resumeContext),
    pasteGuide: optimizations?.pasteGuide || pasteGuide(),
    openToWorkTitles: optimizations?.openToWorkTitles || jdTitlesWithSource(resumeContext, targetRole).titles,
    openToWorkTitlesSource: optimizations?.openToWorkTitlesSource || jdTitlesWithSource(resumeContext, targetRole).source,
    openToWorkNote: optimizations?.openToWorkNote || jdTitlesWithSource(resumeContext, targetRole).note,
    jdTitles: optimizations?.jdTitles ?? jdTitlesWithSource(resumeContext, targetRole).jdTitles,
    targetHeldTitles: optimizations?.targetHeldTitles ?? jdTitlesWithSource(resumeContext, targetRole).targetHeldTitles,
    jdTitleCounts: optimizations?.jdTitleCounts ?? jdTitlesWithSource(resumeContext, targetRole).jdTitleCounts,
    jdTitlesSample: optimizations?.jdTitlesSample ?? jdTitlesWithSource(resumeContext, targetRole).jdTitlesSample,
    jdBucketKey: optimizations?.jdBucketKey ?? jdTitlesWithSource(resumeContext, targetRole).jdBucketKey,
    jdTargetRole: optimizations?.jdTargetRole ?? jdTitlesWithSource(resumeContext, targetRole).jdTargetRole,
    alreadyGoodGate: optimizations?.alreadyGoodGate || alreadyGoodGate(normalized, resumeContext, targetRole, baseResult.truthIssues || []),
    sectionsChecklist: optimizations?.sectionsChecklist || buildSectionsChecklist(normalized, resumeContext),
    datesCheck: optimizations?.datesCheck || checkDateConsistency(normalized, resumeContext),
    validationFlags: optimizations?.validationFlags || [],
    optimizations: {
      ...(optimizations || {}),
      thoughtLeadership: candidateThoughtLeadership,
      recruiterSeo: candidateSeo,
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
