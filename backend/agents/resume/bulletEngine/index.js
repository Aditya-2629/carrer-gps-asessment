/**
 * Evidence-First Bullet Engine — adapter / integration point.
 *
 * Why here: backend/agents/resume/bulletEngine/ sits beside validation/,
 * market/ and synthesis/. It is pure deterministic code (no LLM, no I/O,
 * no DB imports — keywordAlignment's heavy market/DB graph is deliberately
 * NOT imported; tier rule is mirrored from computeMarketSkillTier).
 * It reuses rewriteGuards primitives instead of duplicating them.
 *
 * Wiring (fullResumeRewrite, 22 Dec 2026):
 * - buildFullResumeRewritePrompt: brief.bulletEngine = light per-bullet
 *   brief (method/anchor/JD evidence/metric rule/tense). Additive only.
 * - runFullResumeRewritePass: qualityGate.bulletEngine = { guards,
 *   proofReport, weavePlan summary }; bullet-engine errors join
 *   needsAdminReview + adminFlags. Existing checkRewrite + critic +
 *   fix rounds are untouched (no extra model calls, no retry-count change).
 * - runBulletCriticLoop is exported for the per-bullet fix path with an
 *   injectable rewriteFn (stub in tests). Auto-invoking it in production
 *   adds model calls per failed bullet — that cost decision is Aditya's;
 *   until then it is the documented integration point, not silently on.
 */

import { classifyResumeBullets, classifyBullet } from './bulletParser.js'
import { selectMethods } from './methodSelector.js'
import { planWeaves, normalizeJdEvidence } from './weavePlanner.js'
import { checkBulletEngine } from './bulletGuards.js'
import { buildBulletBrief } from './briefGenerator.js'
import { buildProofReport } from './proofReport.js'
import { classifyMetrics, docxGate } from './metricLadder.js'

export * from './bulletParser.js'
export * from './methodSelector.js'
export * from './metricLadder.js'
export * from './weavePlanner.js'
export * from './bulletGuards.js'
export * from './criticLoop.js'
export * from './proofReport.js'
export * from './briefGenerator.js'
export * from './claimCalibration.js'

function skillsFromCanonical(canonicalResume = {}) {
  const raw = canonicalResume?.skills
  if (Array.isArray(raw)) {
    return raw.map((s) => (typeof s === 'string' ? s : s?.name || s?.skill || '')).filter(Boolean)
  }
  if (raw && typeof raw === 'object') {
    return Object.values(raw).flat().map((s) => String(s || '')).filter(Boolean)
  }
  return []
}

function bulletItemsFromCanonical(canonicalResume = {}) {
  const items = []
  const exps = canonicalResume?.experiences || canonicalResume?.experience || []
  exps.forEach((exp, eIdx) => {
    const dates = exp?.dates || `${exp?.startDate || ''} - ${exp?.endDate || ''}`
    // Round80: array isCurrent Boolean() se current fake tha — ===true hi.
    const isCurrent = exp?.isCurrent === true || Boolean( /\b(?:present|currently|current|now|till\s+date|to\s+date|till\s+now|ongoing)\b/i.test(dates))
    ;(exp?.bullets || []).forEach((b, bIdx) => {
      const text = typeof b === 'string' ? b : b?.text || b?.original || ''
      if (!text.trim()) return
      items.push({
        bulletId: (typeof b === 'object' && b?.id) ? b.id : `experience_${eIdx}_b${bIdx}`,
        section: 'experience', company: exp?.company || exp?.employer || null,
        roleTitle: exp?.role || exp?.title || null, dates, isCurrentRole: isCurrent, text: text.trim(),
      })
    })
  })
  ;(canonicalResume?.projects || []).forEach((proj, pIdx) => {
    ;(proj?.bullets || []).forEach((b, bIdx) => {
      const text = typeof b === 'string' ? b : b?.text || b?.original || ''
      if (!text.trim()) return
      items.push({
        bulletId: (typeof b === 'object' && b?.id) ? b.id : `projects_${pIdx}_b${bIdx}`,
        section: 'projects', company: proj?.name || proj?.title || null,
        roleTitle: 'Project', dates: proj?.dates || '', isCurrentRole: false, text: text.trim(),
      })
    })
  })
  return items
}

/**
 * Plan phase (before writing): classify + weave plan + light brief.
 * bulletItems may be supplied by fullResumeRewrite (identity-locked ids);
 * otherwise derived from canonicalResume with the same id scheme.
 */
export function buildBulletEnginePlan({
  canonicalResume = {},
  bulletItems = null,
  existingSkills = null,
  skillsToProve = [],
  missingSkillsEvidence = [],
  jdSampleSize = 0,
  isSampleJdData = false,
} = {}) {
  const items = Array.isArray(bulletItems) && bulletItems.length
    ? bulletItems
    : bulletItemsFromCanonical(canonicalResume)
  const skillsSection = (existingSkills || skillsFromCanonical(canonicalResume))
    .map((s) => (typeof s === 'string' ? s : s?.name || s?.skill || ''))
    .filter(Boolean)
  const summaryText = typeof canonicalResume?.summary === 'string'
    ? canonicalResume.summary
    : canonicalResume?.summary?.text || ''
  const evidence = (missingSkillsEvidence || [])
    .map((e) => normalizeJdEvidence(e, { jdSampleSize, isSample: isSampleJdData }))
    .filter(Boolean)
  const knownSkills = [
    ...skillsSection,
    ...(skillsToProve || []).map((s) => (typeof s === 'string' ? s : s?.skill || s?.keyword || s?.name || '')),
    ...evidence.map((e) => e.skill),
  ].filter(Boolean)

  const { classified, provenSkills, claimedOnlySkills } = classifyResumeBullets({
    bulletItems: items, knownSkills, skillsSection, summaryText,
  })
  const weavePlan = planWeaves({
    classified, missingSkillsEvidence, skillsToProve, jdSampleSize, isSampleJdData,
  })
  const brief = buildBulletBrief({ classified, weavePlan })
  return {
    bulletItems: items,
    classified,
    methods: selectMethods(classified),
    provenSkills,
    claimedOnlySkills,
    weavePlan,
    brief,
    jdEvidence: evidence,
    knownSkills,
  }
}

/**
 * Evaluate phase (after writing): guards + proof report + admin flags.
 * Safe to call inside qualityGate; pure, no model calls.
 */
export function evaluateRewrittenBullets({
  plan = null,
  canonicalResume = {},
  rewrittenBullets = [],
  existingSkills = null,
  skillsToProve = [],
  missingSkillsEvidence = [],
  jdSampleSize = 0,
  isSampleJdData = false,
  alignmentCoverage = null,
  skillsWall = [],
  jdSkillSet = [],
  summaryText = '',
} = {}) {
  const p = plan || buildBulletEnginePlan({
    canonicalResume, existingSkills, skillsToProve, missingSkillsEvidence,
    jdSampleSize, isSampleJdData,
  })
  const classifiedById = new Map(p.classified.map((c) => [String(c.bulletId), c]))
  const guardResult = checkBulletEngine({
    bullets: rewrittenBullets,
    classifiedById,
    claimedOnlySkills: p.claimedOnlySkills,
    knownSkills: p.knownSkills,
    knownBulletIds: p.bulletItems.map((b) => b.bulletId),
    weavePlan: p.weavePlan,
  })
  const proofReport = buildProofReport({
    classifiedOriginals: p.classified,
    rewrittenBullets,
    jdEvidence: p.jdEvidence,
    jdSampleSize: jdSampleSize || null,
    isSampleJdData,
    guardResult,
    knownSkills: p.knownSkills,
    alignmentCoverage,
    skillsWall,
    jdSkillSet,
    summaryText,
  })
  const metricFlags = classifyMetrics(rewrittenBullets)
    .map((m) => m.adminFlag).filter(Boolean)
  const errorFlags = guardResult.errors.map((i) => ({
    bulletId: i.bulletId, kind: `bullet_engine_${i.type}`,
    action: `${i.detail} ${i.fix}`,
  }))
  return {
    guards: guardResult,
    proofReport,
    weavePlanSummary: {
      primaryDomain: p.weavePlan.primaryDomain,
      secondaryDomains: p.weavePlan.secondaryDomains,
      missingCoreSkills: p.weavePlan.missingCoreSkills,
      secondaryNotes: p.weavePlan.secondaryNotes,
      plans: p.weavePlan.plans.map((x) => ({
        skill: x.skill, lane: x.lane, anchorBulletId: x.anchorBulletId,
        missingCore: x.missingCore, jdEvidence: x.jdEvidence?.label || null, reason: x.reason,
      })),
    },
    claimedOnlySkills: p.claimedOnlySkills,
    provenSkills: p.provenSkills,
    docxGate: docxGate(rewrittenBullets, { missingSkills: (p.jdEvidence || []).map((e) => e.skill) }),
    adminFlags: [...errorFlags, ...metricFlags],
  }
}

export { classifyBullet }
export default { buildBulletEnginePlan, evaluateRewrittenBullets }
