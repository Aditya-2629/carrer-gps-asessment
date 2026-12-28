/**
 * Market Profile Builder — Career GPS Resume Agent V3
 *
 * Deterministically aggregates exactly 5 normalized JDs into a compact,
 * evidence-grounded MarketProfile.
 *
 * Enforces:
 * - Deterministic aggregation: NO LLM call
 * - Skill frequency, responsibility frequency, seniority signals
 * - Sample size calculation (target: 5)
 * - Traceable references to individual JD evidence snippets
 */

import { extractSkillsFromJd, extractResponsibilitiesFromJd, extractSenioritySignalsFromJd } from './jdNormalizer.js'
import { dynamicClusterizer } from './dynamicCompetencyClusterizer.js'
import { normalizeCanonicalSkill } from './llmJdSkillAnalyzer.js'
import { canonicalizeExtractedSkill, isConcreteTechSkill } from './dynamicSkillExtractor.js'
import { computeMarketSkillTier } from './keywordAlignment.js'

export const MARKET_PROFILE_VERSION = 'market-profile-v1'

// Round60: ['80']/true Number()/String() se asal market JD count/skill fake
// ban jaata tha — sirf asal number, saaf numeric string, asal string gine.
const n60 = (v) => (typeof v === 'number' && Number.isFinite(v) ? v
  : typeof v === 'string' && /^-?\d+(?:\.\d+)?$/.test(v.trim()) ? Number(v.trim()) : null)
const s60 = (v) => (typeof v === 'string' ? v : '')


export function rebalanceMarketProfileSkills(rawSkills = [], totalJds = 0) {
  const merged = new Map()
  for (const s of (Array.isArray(rawSkills) ? rawSkills : [])) {
    const rawName = typeof s === 'string' ? s : (s && !Array.isArray(s) ? (s60(s.name) || s60(s.skill) || s60(s.tool)) : '')
    const canon = canonicalizeExtractedSkill(normalizeCanonicalSkill(rawName) || rawName)
    if (!canon || !isConcreteTechSkill(canon)) continue
    const key = canon.toLowerCase()
    const count = s && typeof s === 'object' && !Array.isArray(s) ? (n60(s.count ?? s.frequency ?? s.jdMatchCount) ?? 0) : 1
    const existing = merged.get(key)
    if (existing) {
      existing.count = Math.max(existing.count, count)
      existing.frequency = existing.count
    } else {
      merged.set(key, {
        ...(s && typeof s === 'object' && !Array.isArray(s) ? s : {}),
        name: canon,
        skill: canon,
        count,
        frequency: count,
      })
    }
  }
  const totalParsed = n60(totalJds) ?? 0
  const effectiveTotal = Math.max(1, totalParsed)
  return Array.from(merged.values())
    .map((item) => {
      const pct = totalParsed > 0 ? Math.min(100, Math.round((item.count / effectiveTotal) * 100)) : (n60(item.percentage) ?? 0)
      const category = computeMarketSkillTier(item.count, totalParsed > 0 ? totalParsed : 100, null, true)
      return {
        ...item,
        percentage: pct,
        frequencyRatio: totalParsed > 0 ? Number((item.count / effectiveTotal).toFixed(2)) : (n60(item.frequencyRatio) ?? 0),
        category,
        tier: category,
        priority: category === 'Core' ? 'HIGH' : (category === 'Supporting' ? 'MEDIUM' : 'LOW'),
      }
    })
    .sort((a, b) => b.count - a.count || b.percentage - a.percentage)
}

/**
 * Builds a deterministic aggregated market profile from an array of normalized JDs.
 * Supports both (bucketKey, jobs) and (jobs, options) signatures.
 *
 * @param {string|Array<Object>} bucketKeyOrJobs
 * @param {Array<Object>|Object} jobsOrOptions
 * @returns {Object} Deterministic MarketProfile
 */
export function buildMarketProfile(bucketKeyOrJobs, jobsOrOptions = []) {
  let bucketKey = 'default'
  let jobs = []

  if (typeof bucketKeyOrJobs === 'string') {
    bucketKey = bucketKeyOrJobs
    jobs = Array.isArray(jobsOrOptions) ? jobsOrOptions : []
  } else if (Array.isArray(bucketKeyOrJobs)) {
    jobs = bucketKeyOrJobs
    if (typeof jobsOrOptions === 'string') {
      bucketKey = jobsOrOptions
    } else if (jobsOrOptions && typeof jobsOrOptions === 'object') {
      bucketKey = jobsOrOptions.bucketKey || 'default'
    }
  }

  const sampleSize = Array.isArray(jobs) ? jobs.length : 0
  if (sampleSize === 0) {
    return {
      bucketKey,
      sampleSize: 0,
      skills: [],
      competencyClusters: [],
      responsibilities: [],
      senioritySignals: [],
      topKeywords: [],
      marketEvidence: [],
      version: MARKET_PROFILE_VERSION,
      generatedAt: new Date().toISOString(),
    }
  }

  const skillCounts = new Map()
  const skillEvidence = new Map()
  const responsibilityCounts = new Map()
  const seniorityCounts = new Map()

  jobs.forEach((job, idx) => {
    const jobId = job.sourceJobId || `job_${idx + 1}`

    // 1. Skills frequency & evidence snippets (auto extract if empty)
    const rawSkills = job.skills && job.skills.length > 0
      ? job.skills
      : extractSkillsFromJd(job.normalizedDescription || job.description || '')

    // Normalize & canonicalize each skill before deduplicating in Set so 1 JD never counts twice
    const normalizedSkills = rawSkills
      .map((s) => canonicalizeExtractedSkill(normalizeCanonicalSkill(s) || s))
      .filter((s) => s && typeof s === 'string' && s.trim().length >= 2 && isConcreteTechSkill(s))

    const uniqueJobSkills = new Set(normalizedSkills)

    uniqueJobSkills.forEach((skill) => {
      skillCounts.set(skill, (skillCounts.get(skill) || 0) + 1)

      if (!skillEvidence.has(skill)) {
        skillEvidence.set(skill, [])
      }
      skillEvidence.get(skill).push({
        jobId,
        company: job.company || 'Market Sample',
        title: job.title,
        signal: skill,
        source: 'market_jd',
      })
    })

    // 2. Responsibilities
    const uniqueJobResps = new Set(
      (job.responsibilities || []).map((r) => r.slice(0, 80).trim())
    )
    uniqueJobResps.forEach((resp) => {
      if (!resp) return
      responsibilityCounts.set(resp, (responsibilityCounts.get(resp) || 0) + 1)
    })

    // 3. Seniority signals
    const uniqueSeniority = new Set(job.senioritySignals || [])
    uniqueSeniority.forEach((sig) => {
      seniorityCounts.set(sig, (seniorityCounts.get(sig) || 0) + 1)
    })
  })

  // Format skills with frequency, percentage, and auto-tiered category (Core / Supporting / Bonus)
  const skills = Array.from(skillCounts.entries())
    .map(([name, frequency]) => {
      const percentage = Math.min(100, Math.round((frequency / sampleSize) * 100))
      const category = computeMarketSkillTier(frequency, sampleSize, null, true)
      return {
        name,
        frequency,
        count: frequency,
        percentage,
        frequencyRatio: Number((frequency / sampleSize).toFixed(2)),
        category,
        tier: category,
      }
    })
    .sort((a, b) => b.frequency - a.frequency)

  // Format responsibilities
  const responsibilities = Array.from(responsibilityCounts.entries())
    .map(([name, frequency]) => ({
      name,
      frequency,
      frequencyRatio: Number((frequency / sampleSize).toFixed(2)),
    }))
    .sort((a, b) => b.frequency - a.frequency)
    .slice(0, 10)

  // Format seniority signals
  const senioritySignals = Array.from(seniorityCounts.entries())
    .map(([name, frequency]) => ({
      name,
      frequency,
      frequencyRatio: Number((frequency / sampleSize).toFixed(2)),
    }))
    .sort((a, b) => b.frequency - a.frequency)

  // Top keywords for search/indexing
  const topKeywords = skills.slice(0, 30).map((s) => s.name)

  // Flatten evidence snippets for top skills
  const marketEvidence = []
  skills.slice(0, 10).forEach((s) => {
    const snippets = skillEvidence.get(s.name) || []
    marketEvidence.push(...snippets.slice(0, 2))
  })

  const jdTexts = (jobs || []).map((j) => j.description || j.text || j.jobDescription || '')
  let competencyClusters = []
  try {
    const { clusters } = dynamicClusterizer.processDynamicClustering({
      jdTexts,
      marketSkills: skills,
      candidateSkills: [],
    })
    competencyClusters = clusters || []
  } catch (_cErr) {
    competencyClusters = []
  }

  return {
    bucketKey,
    sampleSize,
    skills,
    competencyClusters,
    responsibilities,
    senioritySignals,
    topKeywords,
    marketEvidence,
    version: MARKET_PROFILE_VERSION,
    generatedAt: new Date().toISOString(),
  }
}

/**
 * Formats a MarketProfile into a compact, token-efficient text block for prompt injection.
 * (Section 18 & Section 36: NO full 5 raw JDs, only structured aggregate facts).
 *
 * @param {Object} marketProfile
 * @returns {string} Compact text representation
 */
export function formatMarketProfileForPrompt(marketProfile) {
  if (!marketProfile || !marketProfile.sampleSize || marketProfile.sampleSize === 0) {
    return ''
  }

  const { bucketKey, sampleSize, skills = [], responsibilities = [], senioritySignals = [] } = marketProfile

  const lines = [
    `## SAMPLED MARKET INTELLIGENCE (${bucketKey})`,
    `Aggregated from exactly ${sampleSize} active market JDs for this role & experience level.`,
    `Treat as factual market observations ("Appeared in X of ${sampleSize} sampled JDs"). Never frame frequency as an absolute requirement.\n`,
  ]

  if (skills.length > 0) {
    lines.push('Top Market Skills:')
    const topSkills = skills.slice(0, 12).map((s) => `- ${s.name}: ${s.frequency}/${sampleSize} JDs (${Math.round(s.frequencyRatio * 100)}%)`)
    lines.push(topSkills.join('\n'))
  }

  if (senioritySignals.length > 0) {
    lines.push('\nSeniority & Ownership Expectations in Market:')
    const topSeniority = senioritySignals.slice(0, 6).map((s) => `- ${s.name}: ${s.frequency}/${sampleSize} JDs`)
    lines.push(topSeniority.join('\n'))
  }

  if (responsibilities.length > 0) {
    lines.push('\nCommon Core Responsibilities:')
    const topResps = responsibilities.slice(0, 5).map((r) => `- ${r.name} (${r.frequency}/${sampleSize} JDs)`)
    lines.push(topResps.join('\n'))
  }

  return lines.join('\n')
}

export default {
  buildMarketProfile,
  formatMarketProfileForPrompt,
  MARKET_PROFILE_VERSION,
}
