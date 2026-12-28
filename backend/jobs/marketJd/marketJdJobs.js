/**
 * Market JD Jobs — Career GPS Resume Agent V3
 *
 * Implements core job logic for single-bucket and multi-bucket background refreshes.
 *
 * Enforces:
 * - Atomic Version Swap (Section 13): never delete old data before validating new
 * - Exactly 5 active JDs (Section 7)
 * - Safe fallback: old version remains active if new scrape fails
 * - Telemetry and error tracking
 */

import JobMarketBucket from '../../models/JobMarketBucket.js'
import JobMarketVersion from '../../models/JobMarketVersion.js'
import {
  fetchMarketJdCandidates,
  buildSearchSpecification,
  buildApifyJdScraperInput,
  buildHarvestActorInput,
  filterJdsBySeniority,
  filterJdsByDomainRelevance,
  runApifyActorScrape,
  streamApifyActorScrape,
  DEFAULT_APIFY_JOB_ACTOR,
} from '../../integrations/apify/apifyJdScraper.js'
import { JD_PIPELINE_CONFIG } from './jdBucketPipeline.js'

export const JD_TARGET_COUNT = 100

/**
 * Hard downgrade guard (Sprint 3): a healthy bucket already at >= minHealthyThreshold
 * (or already at >= incoming) must NEVER be overwritten by a smaller partial/failed scrape.
 */
export function shouldRejectBucketDowngrade(existingCount, incomingCount, { minHealthyThreshold = 35 } = {}) {
  const prev = Number(existingCount) || 0
  const next = Number(incomingCount) || 0
  if (prev >= minHealthyThreshold && next < prev) {
    return { rejected: true, reason: `downgrade_blocked:${prev}_to_${next}` }
  }
  return { rejected: false, reason: null }
}
import { processAndSelectTopJds } from '../../agents/resume/market/jdNormalizer.js'
import { buildMarketProfile } from '../../agents/resume/market/marketProfileBuilder.js'
import { analyzeJdBatchWithGemini, analyzeAndAggregateJdCorpus, pruneJdText, deduplicateJds } from '../../agents/resume/market/llmJdSkillAnalyzer.js'
import { CONTROLLED_ROLES, parseBucketKey, formatSpecializationLabel } from '../../agents/resume/market/marketBucketResolver.js'
import { buildDomainSkillsFromJobs } from '../../agents/resume/market/marketSkillDemandRegistry.js'
import { ApifyClient } from 'apify-client'
import { apifyKeyPool } from '../../utils/smartKeyPool.js'
import { costTracker } from '../../utils/costTracker.js'
import { recordError } from '../../services/errorTracking.js'
export { ensurePriorityMarketBucket } from '../../agents/resume/market/marketJdRetriever.js'

export const MIN_SAMPLE_THRESHOLD = 15
export const RETENTION_DAYS_MS = 60 * 24 * 60 * 60 * 1000 // 60 days retention

export function normalizeCompanyString(company, fallback = 'Enterprise Employer') {
  if (typeof company === 'string') {
    const trimmed = company.trim()
    return trimmed || fallback
  }
  if (company && typeof company === 'object') {
    const name = company.name || company.companyName || company.label || company.title || ''
    if (typeof name === 'string' && name.trim()) return name.trim()
  }
  return fallback
}

/**
 * Executes a refresh for a single Role × Experience bucket.
 *
 * @param {string} bucketKey - e.g. "software-engineer::6-8"
 * @param {Object} [options]
 * @returns {Promise<{ success: boolean, bucketKey: string, version: number, jobCount: number, error?: string }>}
 */
export async function executeBucketRefresh(bucketKey, options = {}) {
  const startTime = Date.now()
  console.log(`[MarketJdJobs] Executing monthly isolated refresh for bucket: ${bucketKey}`)

  const { roleKey, domainSlug, experienceBucket } = parseBucketKey(bucketKey)
  if (!roleKey || !experienceBucket) {
    throw new Error(`Invalid bucketKey format: "${bucketKey}". Expected "roleKey::experienceBucket".`)
  }
  if (/^(?:professional|general-professional)$/i.test(roleKey)) {
    throw new Error(`Refusing to create generic fallback bucket "${bucketKey}".`)
  }
  const bucketSpec = options.specialization || (domainSlug !== 'general' ? formatSpecializationLabel(domainSlug) : 'general')

  let bucket = await JobMarketBucket.findOne({ bucketKey })
  if (!bucket) {
    const roleDef = CONTROLLED_ROLES.find((r) => r.roleKey === roleKey)
    bucket = await JobMarketBucket.create({
      bucketKey,
      roleKey,
      roleName: roleDef ? roleDef.roleName : roleKey.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      experienceBucket,
      activeVersion: 0,
      status: 'refreshing',
      jobCount: 0,
      lastAttemptedRefreshAt: new Date(),
    })
  } else {
    bucket.status = 'refreshing'
    bucket.lastAttemptedRefreshAt = new Date()
    await bucket.save()
  }

  try {
    // 1. Fetch fresh monthly JDs (HarvestAPI)
    const searchSpec = buildSearchSpecification({
      role: bucket.roleName,
      specialization: bucket.specialization && bucket.specialization !== 'general' ? bucket.specialization : bucketSpec,
      experienceBucket,
    })

    let rawCandidates = options.mockJds || []
    let scrapeResult = { candidates: rawCandidates, actorId: 'mock', totalFetched: rawCandidates.length }

    if (!Array.isArray(options.mockJds) || options.mockJds.length === 0) {
      scrapeResult = await fetchMarketJdCandidates(searchSpec, {
        ...options,
        maxCandidates: parseInt(process.env.MARKET_JD_TARGET_COUNT || String(JD_PIPELINE_CONFIG.scrapeRequestCount), 10),
      })
      rawCandidates = scrapeResult.candidates || []
    }

    rawCandidates = filterJdsBySeniority(deduplicateJds(rawCandidates), experienceBucket)

    if (rawCandidates.length < 5) {
      throw new Error(`Insufficient candidate JDs retrieved (${rawCandidates.length} items). Keeping current active version.`)
    }

    // 2. Run LLM skill analysis in isolation on the fresh monthly corpus
    const analyzedCorpus = await analyzeAndAggregateJdCorpus(rawCandidates, bucketKey)
    const marketSkills = analyzedCorpus.marketSkills || analyzedCorpus.discoveredSkills || []

    if (marketSkills.length === 0) {
      throw new Error('Corpus analysis extracted 0 valid market skills. Keeping current active version.')
    }

    const latestVersionDoc = await JobMarketVersion.findOne({ bucketKey }).sort({ version: -1 })
    const nextVersion = Math.max(bucket.activeVersion || 0, latestVersionDoc?.version || 0) + 1

    const analyzedJobs = analyzedCorpus.analyzedJobs || []
    const mappedJobs = rawCandidates.map((j, idx) => {
      const analyzed = analyzedJobs[idx] || {}
      return {
        title: typeof j.title === 'string' && j.title.trim() ? j.title.trim() : (j.title?.name || bucket.roleName || 'Job Opening'),
        company: typeof j.company === 'string' && j.company.trim() ? j.company.trim() : (j.company?.name || 'Enterprise Employer'),
        location: typeof j.location === 'string' && j.location.trim() ? j.location.trim() : (j.location?.name || 'United States'),
        description: '',
        normalizedDescription: '',
        skills: analyzed.skills || [],
        responsibilities: analyzed.responsibilities || [],
        senioritySignals: analyzed.senioritySignals || [],
        source: 'apify_harvestapi',
        sourceUrl: j.url || null,
        fingerprint: j.fingerprint || `${bucketKey}_v${nextVersion}_${idx}_${Date.now()}`,
      }
    })
    const emptySkillRatio = mappedJobs.filter((j) => !Array.isArray(j.skills) || j.skills.length === 0).length / Math.max(1, mappedJobs.length)
    if (emptySkillRatio > 0.3) {
      throw new Error(`Aborting bucket save for "${bucketKey}": ${Math.round(emptySkillRatio * 100)}% of JDs have empty skills[].`)
    }
    const domainSkills = buildDomainSkillsFromJobs(mappedJobs)

    const freshMarketProfile = {
      bucketKey,
      sampleSize: analyzedCorpus.sampleSize || rawCandidates.length,
      skills: marketSkills,
      domainSkills,
      totalAnalyzed: analyzedCorpus.totalAnalyzed || rawCandidates.length,
      topKeywords: marketSkills.slice(0, 20).map((s) => s.name),
      responsibilities: analyzedCorpus.responsibilities || [],
      senioritySignals: analyzedCorpus.senioritySignals || [],
      version: 'market-profile-v3',
      generatedAt: new Date().toISOString(),
    }

    // 4. Downgrade guard (Sprint 3): never overwrite a healthy/larger bucket with a smaller scrape
    const downgradeCheck = shouldRejectBucketDowngrade(bucket.jobCount, rawCandidates.length)
    if (downgradeCheck.rejected) {
      console.warn(`[MarketJdJobs] DOWNGRADE REJECTED for "${bucketKey}": existing=${bucket.jobCount} JDs > incoming=${rawCandidates.length} JDs. Preserving existing active version.`)
      bucket.status = bucket.activeVersion > 0 ? 'healthy' : 'failed'
      bucket.refreshError = `Rejected downgrade from ${bucket.jobCount} to ${rawCandidates.length} JDs`
      bucket.needsFullEnrichment = (bucket.jobCount || 0) < JD_TARGET_COUNT
      await bucket.save()
      return {
        success: false,
        rejectedDowngrade: true,
        bucketKey,
        version: bucket.activeVersion,
        jobCount: bucket.jobCount,
        incomingJobCount: rawCandidates.length,
        error: downgradeCheck.reason,
      }
    }

    // 4b. Create new version document (staged)
    await JobMarketVersion.create({
      bucketKey,
      version: nextVersion,
      jobs: mappedJobs,
      marketProfile: freshMarketProfile,
      sourceMetadata: {
        actorId: scrapeResult.actorId,
        totalCandidatesFetched: scrapeResult.totalFetched || rawCandidates.length,
        refreshDurationMs: Date.now() - startTime,
      },
      validationSummary: {
        isValid: true,
        checkedAt: new Date(),
        jobCount: rawCandidates.length,
      },
      isArchived: false,
    })

    // 5. ATOMIC SWAP: Archive older versions & point bucket to nextVersion
    await JobMarketVersion.updateMany(
      { bucketKey, version: { $lt: nextVersion } },
      { $set: { isArchived: true } }
    )

    bucket.activeVersion = nextVersion
    bucket.jobCount = rawCandidates.length
    bucket.needsFullEnrichment = rawCandidates.length < JD_TARGET_COUNT
    bucket.status = 'healthy'
    bucket.lastSuccessfulRefreshAt = new Date()
    bucket.refreshError = null
    await bucket.save()

    console.log(`[MarketJdJobs] ✔ Swapped ${bucketKey} to active version v${nextVersion} (${rawCandidates.length} JDs).`)

    // 6. RETENTION PRUNING: Delete archived versions older than 60 days
    const cutoffDate = new Date(Date.now() - RETENTION_DAYS_MS)
    const pruned = await JobMarketVersion.deleteMany({
      bucketKey,
      isArchived: true,
      createdAt: { $lt: cutoffDate },
    })

    if (pruned.deletedCount > 0) {
      console.log(`[MarketJdJobs] Pruned ${pruned.deletedCount} expired archived versions (>60 days old) for ${bucketKey}.`)
    }

    return {
      success: true,
      bucketKey,
      version: nextVersion,
      jobCount: rawCandidates.length,
      durationMs: Date.now() - startTime,
    }
  } catch (err) {
    console.error(`[MarketJdJobs] Refresh failed for ${bucketKey}:`, err.message)
    void recordError({
      step: 'scrape', code: 'JD_SCRAPE_FAILED',
      message: err?.message || String(err),
      meta: { via: 'bucket_refresh', bucketKey },
    })
    // Zero downtime fallback: keep existing version serving users
    bucket.status = bucket.activeVersion > 0 ? 'healthy' : 'failed'
    bucket.refreshError = err.message
    await bucket.save()

    return {
      success: false,
      bucketKey,
      version: bucket.activeVersion,
      jobCount: bucket.jobCount,
      error: err.message,
    }
  }
}

/**
 * Retrieves existing Role × Experience buckets from MongoDB.
 * Zero auto-seeding: pre-built bucket auto-creation is disabled.
 * Buckets are created exclusively on-demand via the Admin Panel.
 */
export async function ensureConfiguredBucketsExist() {
  return await JobMarketBucket.find({}).lean()
}

/**
 * Dynamic Fast-Catch Scraper for ANY Target Role
 * Targets 35 JDs with strict seniority filtering and automated Indeed fallback (min 15 JDs).
 */
/**
 * Strips restrictive seniority prefixes, specializations, and consult/specialist suffixes
 * to form a broad 1-3 word role search query when exact queries yield < 5 JDs.
 */
export function getBroaderRoleQuery(roleTitle = '') {
  let broader = String(roleTitle || '')
    .replace(/\b(senior|sr\.?|lead|principal|staff|director|head\s+of|vp|vice\s+president|junior|jr\.?|entry[\s-]level|associate|intern)\b/gi, '')
    .replace(/\b(consultant|specialist|expert|coordinator|advisor)\b/gi, '')
    .replace(/[^\w\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  if (broader.length < 3) {
    broader = String(roleTitle || '').replace(/[^\w\s-]/g, ' ').replace(/\s+/g, ' ').trim()
  }
  return broader
}

export async function fetchFastCatchJds({
  role = '',
  bucketKey = '',
  targetCount = 35,
  timeoutMs = 240000,
  mockJds = null,
  specialization = '',
} = {}) {
  // If mock JDs are provided for testing, return immediately
  if (Array.isArray(mockJds) && mockJds.length > 0) {
    return mockJds.slice(0, targetCount)
  }

  // 1. Resolve role and experience bucket dynamically from parameters or bucketKey
  let resolvedRole = String(role || '').trim()
  let expBucket = '3-5'
  let rolePart = ''

  if (bucketKey) {
    const parsedKey = parseBucketKey(bucketKey)
    rolePart = parsedKey.roleKey
    if (parsedKey.experienceBucket) expBucket = parsedKey.experienceBucket
    if (!specialization && parsedKey.domainSlug && parsedKey.domainSlug !== 'general') {
      specialization = formatSpecializationLabel(parsedKey.domainSlug)
    }
    if (!resolvedRole && rolePart && rolePart !== 'default') {
      resolvedRole = rolePart
        .split('-')
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ')
    }
  }

  const roleKey = rolePart || (resolvedRole ? resolvedRole.toLowerCase().replace(/[^a-z0-9]+/g, '-') : 'general')
  let targetRoleTitle = resolvedRole || 'Professional'

  // Prepend Senior for '6-8' and '8+' buckets if not already present
  const hasSeniorTerm = /\b(senior|lead|principal|staff|director|head|vp)\b/i.test(targetRoleTitle)
  if ((expBucket === '6-8' || expBucket === '8+') && !hasSeniorTerm) {
    targetRoleTitle = `Senior ${targetRoleTitle}`
  } else if (expBucket === '0-2' && !/\b(junior|entry[\s-]level|associate)\b/i.test(targetRoleTitle)) {
    targetRoleTitle = `Junior ${targetRoleTitle}`
  }

  // Resolve specialization from parameter or bucket metadata
  let resolvedSpecialization = specialization || 'general'
  if (bucketKey && resolvedSpecialization === 'general') {
    try {
      const existingBucket = await JobMarketBucket.findOne({ bucketKey }).lean()
      if (existingBucket?.specialization && existingBucket.specialization !== 'general') {
        resolvedSpecialization = existingBucket.specialization
      }
    } catch (_bErr) {
      // ignore bucket lookup failure
    }
  }

  if (apifyKeyPool.getKeyCount() === 0) {
    console.warn('[MarketJdJobs] No Apify tokens configured in environment for fast-catch.')
    return []
  }

  const fastCatchCount = Math.max(10, parseInt(targetCount || 15, 10))
  console.log(`[MarketJdJobs] Starting Real Fast-Catch scrape for role: "${targetRoleTitle}" (Bucket: ${expBucket}, Specialization: ${resolvedSpecialization}, Target: ${fastCatchCount} JDs, Timeout: ${timeoutMs}ms)...`)

  // Attempt 1: Fast API-based actor (harvestapi/linkedin-job-search)
  const actorId = process.env.APIFY_JOB_ACTOR_ID || DEFAULT_APIFY_JOB_ACTOR
  const isHarvestApi = actorId.includes('harvestapi')

  const searchRoleTitle = targetRoleTitle
  const actorInput = isHarvestApi
    ? buildHarvestActorInput({
        role: searchRoleTitle,
        specialization: resolvedSpecialization,
        location: 'United States',
        maxItems: fastCatchCount,
        experienceBucket: expBucket,
      })
    : buildApifyJdScraperInput(`${searchRoleTitle} ${resolvedSpecialization !== 'general' ? resolvedSpecialization : ''}`.trim(), {
        locations: ['United States', 'Remote', 'New York, NY', 'San Francisco, CA'],
        rows: fastCatchCount,
        maxJobs: fastCatchCount,
      })

  let primaryItems = []
  let primaryError = null
  try {
    primaryItems = await runApifyActorScrape(actorId, actorInput, Math.min(timeoutMs, 120000))
  } catch (primErr) {
    primaryError = primErr
    console.warn(`[MarketJdJobs] Primary scrape attempt encountered error: ${primErr.message}`)
  }

  // Task 2: Log [FastCatch] bucket=<key> query="<role>" items=<count> error=<msg> clearly on every Apify run
  console.log(`[FastCatch] bucket=${bucketKey || 'unknown'} query="${searchRoleTitle}" items=${primaryItems?.length || 0} error=${primaryError?.message || 'none'}`)

  // Broader query retry if initial LinkedIn query returned < 5 JDs
  if ((primaryItems?.length || 0) < 5) {
    const broaderRole = getBroaderRoleQuery(searchRoleTitle)
    console.warn(`[MarketJdJobs] Initial scrape returned low items (${primaryItems?.length || 0} < 5). Retrying once with broader query: "${broaderRole}"...`)

    const broaderActorInput = isHarvestApi
      ? {
          jobTitles: [broaderRole, broaderRole.includes(' ') ? broaderRole.split(' ').slice(0, 2).join(' ') : broaderRole],
          locations: ['United States', 'Remote'],
          // Round 4: harvest maxItems per title x location hai —
          // fastCatchCount seedha = 2x2=4 guna charge-risk tha.
          maxItems: Math.max(1, Math.ceil(fastCatchCount / 4)),
          postedLimit: 'month',
          sortBy: 'relevance',
        }
      : buildApifyJdScraperInput(broaderRole, {
          locations: ['United States', 'Remote', 'New York, NY', 'San Francisco, CA'],
          rows: fastCatchCount,
          maxJobs: fastCatchCount,
        })

    let broaderItems = []
    let broaderError = null
    try {
      broaderItems = await runApifyActorScrape(actorId, broaderActorInput, Math.min(timeoutMs, 120000))
    } catch (broadErr) {
      broaderError = broadErr
      console.warn(`[MarketJdJobs] Broader retry attempt encountered error: ${broadErr.message}`)
    }

    console.log(`[FastCatch] bucket=${bucketKey || 'unknown'} query="${broaderRole}" items=${broaderItems?.length || 0} error=${broaderError?.message || 'none'}`)

    if (Array.isArray(broaderItems) && broaderItems.length > 0) {
      const seenUrls = new Set((primaryItems || []).map((it) => it.linkedinUrl || it.url || it.link || `${it.title}_${it.company?.name || it.companyName}`))
      for (const item of broaderItems) {
        const key = item.linkedinUrl || item.url || item.link || `${item.title}_${item.company?.name || item.companyName}`
        if (!seenUrls.has(key)) {
          seenUrls.add(key)
          primaryItems.push(item)
        }
      }
    }
  }

  // Filter valid text descriptions (at least 100 chars)
  const rawJds = (primaryItems || []).map((item) => ({
    title: item.title || item.jobTitle || targetRoleTitle,
    company: normalizeCompanyString(item.company?.name || item.companyName || item.company),
    location: typeof item.location === 'object' ? (item.location?.name || item.location?.city || item.location?.label || 'United States') : (item.location || 'United States'),
    description: item.descriptionText || item.description || item.text || item.body || '',
    url: item.linkedinUrl || item.url || item.link || '',
  })).filter((j) => (j.description || '').length >= 100)

  // Seniority post-scrape filter & domain relevance guard
  let validJds = filterJdsByDomainRelevance(filterJdsBySeniority(rawJds, expBucket), roleKey, resolvedSpecialization)

  // FAILSAFE RETRY: If filtered JDs < 15, fall back to Indeed scraper
  if (validJds.length < 15) {
    const indeedQuery = (resolvedSpecialization !== 'general' && !targetRoleTitle.toLowerCase().includes(resolvedSpecialization.toLowerCase()))
      ? `${resolvedSpecialization} ${targetRoleTitle}`.trim()
      : targetRoleTitle
    console.warn(`[MarketJdJobs] Primary scrape returned low sample (${validJds.length} < 15 after seniority & domain filters). Switching to Indeed fallback on Apify...`)

    let fallbackItems = []
    let fbError = null
    try {
      fallbackItems = await runApifyActorScrape('misceres/indeed-scraper', {
        position: indeedQuery,
        country: 'US',
        location: 'United States',
        maxItems: Math.max(15, fastCatchCount),
      }, Math.min(120000, timeoutMs))
    } catch (fbErr) {
      fbError = fbErr
      console.warn(`[MarketJdJobs] Fallback scraper also failed: ${fbErr.message}`)
    }

    console.log(`[FastCatch] bucket=${bucketKey || 'unknown'} query="${indeedQuery}" (indeed) items=${fallbackItems?.length || 0} error=${fbError?.message || 'none'}`)

    const rawFallback = (fallbackItems || []).map((item) => ({
      title: item.positionName || item.title || targetRoleTitle,
      company: normalizeCompanyString(item.company?.name || item.company || item.companyName),
      location: typeof item.location === 'object' ? (item.location?.name || item.location?.city || item.location?.label || 'United States') : (item.location || 'United States'),
      description: item.descriptionText || item.description || item.jobDescription || item.text || item.body || '',
      url: item.linkedinUrl || item.url || item.link || '',
    })).filter((j) => (j.description || '').length >= 100)

    const filteredFallback = filterJdsByDomainRelevance(filterJdsBySeniority(rawFallback, expBucket), roleKey, resolvedSpecialization)

    if (filteredFallback.length >= 15) {
      validJds = filteredFallback
      console.log(`[MarketJdJobs] Fallback Indeed scraper succeeded with ${validJds.length} real JDs.`)
    } else if (validJds.length + filteredFallback.length >= 15) {
      const seen = new Set(validJds.map((j) => `${j.title}_${j.company}`.toLowerCase()))
      for (const item of filteredFallback) {
        const key = `${item.title}_${item.company}`.toLowerCase()
        if (!seen.has(key)) {
          seen.add(key)
          validJds.push(item)
        }
      }
      console.log(`[MarketJdJobs] Combined primary and fallback scrapers for ${validJds.length} JDs.`)
    }
  }

  validJds = deduplicateJds(validJds)
  console.log(`[MarketJdJobs] Scraped ${validJds.length} valid unique JDs for role: "${targetRoleTitle}" (Bucket: ${expBucket})`)

  if (validJds.length < 8) {
    throw new Error(`[MarketJdJobs] Critical: Unable to fetch required minimum 8 live JDs for "${targetRoleTitle}". Found ${validJds.length}. Aborting to prevent fake data.`)
  }

  return validJds
}

/**
 * One scrape, all 100 JDs, streaming (Aditya architecture 26 Dec 2026).
 * onJds(validJdsCumulative) on every poll — as soon as the first 35 arrive, the caller can start
 * paid analysis. Never a second scrape (duplicate proof).
 */
export async function fetchBucketJdsStreaming({ role = '', bucketKey = '', specialization = '', mockJds = null, onJds = () => {}, timeoutMs = JD_PIPELINE_CONFIG.scrapeTimeoutMs } = {}) {
  const { roleKey, domainSlug, experienceBucket: expBucket } = parseBucketKey(bucketKey)
  const resolvedRole = role || roleKey.replace(/-/g, ' ')
  const resolvedSpec = specialization || (domainSlug !== 'general' ? formatSpecializationLabel(domainSlug) : 'general')
  const prepare = (items) => {
    const raw = (items || []).map((item) => ({
      title: item.title || item.jobTitle || resolvedRole,
      company: normalizeCompanyString(item.company?.name || item.companyName || item.company),
      location: typeof item.location === 'object' ? (item.location?.name || item.location?.city || 'United States') : (item.location || 'United States'),
      description: item.descriptionText || item.description || item.jobDescription || item.text || item.body || '',
      url: item.linkedinUrl || item.url || item.link || '',
    })).filter((j) => (j.description || '').length >= 100)
    return deduplicateJds(filterJdsByDomainRelevance(filterJdsBySeniority(raw, expBucket), roleKey, resolvedSpec))
  }
  if (Array.isArray(mockJds)) {
    const valid = prepare(mockJds)
    onJds(valid)
    return valid
  }
  const actorId = process.env.APIFY_JOB_ACTOR_ID || DEFAULT_APIFY_JOB_ACTOR
  const input = actorId.includes('harvestapi')
    ? buildHarvestActorInput({ role: resolvedRole, specialization: resolvedSpec, location: 'United States', maxItems: JD_PIPELINE_CONFIG.scrapeRequestCount, experienceBucket: expBucket })
    : buildApifyJdScraperInput(`${resolvedRole} ${resolvedSpec !== 'general' ? resolvedSpec : ''}`.trim(), {
        locations: ['United States'], rows: JD_PIPELINE_CONFIG.scrapeRequestCount, maxJobs: JD_PIPELINE_CONFIG.scrapeRequestCount,
      })
  const items = await streamApifyActorScrape(actorId, input, {
    timeoutMs,
    totalLimit: JD_PIPELINE_CONFIG.scrapeRequestCount,
    onItems: (cumulative) => onJds(prepare(cumulative)),
  })
  return prepare(items)
}

/**
 * Persists an upgraded Market Version to MongoDB atomically swapping previous versions.
 */
export async function saveUpgradedMarketVersion(bucketKey, validJds, analysis, sourceMetadata = {}) {
  const { roleKey, domainSlug, specializationSlug, experienceBucket: parsedExp } = parseBucketKey(bucketKey)
  if (/^(?:professional|general-professional)$/i.test(roleKey)) {
    throw new Error(`Refusing to save generic fallback bucket "${bucketKey}".`)
  }
  const validBuckets = ['0-2', '3-5', '6-8', '8+']
  const experienceBucket = validBuckets.includes(parsedExp) ? parsedExp : (parsedExp || '6-8')
  const dedupedJds = filterJdsBySeniority(deduplicateJds(validJds), experienceBucket)
  const sanitizedBucketKey = domainSlug && domainSlug !== 'general'
    ? `${roleKey}::${domainSlug}::${experienceBucket}`
    : `${roleKey}::${experienceBucket}`

  let bucket = await JobMarketBucket.findOne({ bucketKey: sanitizedBucketKey })
  if (!bucket) {
    const roleDef = CONTROLLED_ROLES.find((r) => r.roleKey === roleKey)
    const roleName = roleDef ? roleDef.roleName : roleKey.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
    bucket = await JobMarketBucket.create({
      bucketKey: sanitizedBucketKey,
      roleKey,
      roleName: roleName || roleKey.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      specialization: specializationSlug ? formatSpecializationLabel(specializationSlug) : (domainSlug !== 'general' ? formatSpecializationLabel(domainSlug) : 'general'),
      experienceBucket,
      activeVersion: 0,
      status: 'refreshing',
      jobCount: 0,
    })
  }

  const discoveredSkills = analysis.discoveredSkills || analysis.marketSkills || []
  const analyzedJobs = analysis.analyzedJobs || []

  const latestVersionDoc = await JobMarketVersion.findOne({ bucketKey: sanitizedBucketKey }).sort({ version: -1 })
  const maxExistingVersion = latestVersionDoc ? latestVersionDoc.version : 0
  const nextVersion = Math.max(bucket.activeVersion || 0, maxExistingVersion) + 1

  const mappedJobs = dedupedJds.map((j, idx) => {
    const analyzed = analyzedJobs[idx] || {}
    return {
      title: typeof j.title === 'string' && j.title.trim() ? j.title.trim() : (j.title?.name || bucket.roleName || 'Job Opening'),
      company: typeof j.company === 'string' && j.company.trim() ? j.company.trim() : (j.company?.name || 'Enterprise Employer'),
      location: typeof j.location === 'string' && j.location.trim() ? j.location.trim() : (j.location?.name || 'United States'),
      description: j.description || '',
      normalizedDescription: analyzed.normalizedDescription || pruneJdText(j.description || ''),
      skills: analyzed.skills || [],
      responsibilities: analyzed.responsibilities || [],
      senioritySignals: analyzed.senioritySignals || [],
      source: sourceMetadata.source || 'apify_background_worker',
      sourceUrl: j.url || null,
      fingerprint: `${sanitizedBucketKey}_v${nextVersion}_${idx}_${Date.now()}`,
    }
  })
  const emptySkillRatio = mappedJobs.filter((j) => !Array.isArray(j.skills) || j.skills.length === 0).length / Math.max(1, mappedJobs.length)
  if (emptySkillRatio > 0.3) {
    throw new Error(`Aborting bucket save for "${sanitizedBucketKey}": ${Math.round(emptySkillRatio * 100)}% of JDs have empty skills[].`)
  }
  const domainSkills = buildDomainSkillsFromJobs(mappedJobs)

  const marketProfile = {
    bucketKey: sanitizedBucketKey,
    sampleSize: analysis.sampleSize || dedupedJds.length,
    skills: discoveredSkills,
    domainSkills,
    totalAnalyzed: analysis.totalAnalyzed || dedupedJds.length,
    topKeywords: discoveredSkills.slice(0, 20).map((s) => s.name),
    responsibilities: analysis.responsibilities || [],
    senioritySignals: analysis.senioritySignals || [],
    version: 'market-profile-v3',
    generatedAt: new Date().toISOString(),
  }

  // Hard downgrade guard (Sprint 3): never overwrite a healthy bucket with a smaller partial result
  const downgradeCheck = shouldRejectBucketDowngrade(bucket.jobCount, dedupedJds.length)
  if (downgradeCheck.rejected) {
    console.warn(`[MarketJdJobs] DOWNGRADE REJECTED for "${sanitizedBucketKey}": existing=${bucket.jobCount} JDs > incoming=${dedupedJds.length} JDs. Preserving existing active version.`)
    return bucket.activeVersion
  }

  await JobMarketVersion.create({
    bucketKey: sanitizedBucketKey,
    version: nextVersion,
    jobs: mappedJobs,
    marketProfile,
    sourceMetadata,
    validationSummary: {
      isValid: true,
      checkedAt: new Date(),
      jobCount: dedupedJds.length,
    },
    isArchived: false,
  })

  // Atomic swap: archive older versions
  await JobMarketVersion.updateMany(
    { bucketKey: sanitizedBucketKey, version: { $lt: nextVersion } },
    { $set: { isArchived: true } }
  )

  bucket.activeVersion = nextVersion
  bucket.jobCount = dedupedJds.length
  bucket.needsFullEnrichment = dedupedJds.length < JD_TARGET_COUNT
  bucket.status = 'healthy'
  bucket.lastSuccessfulRefreshAt = new Date()
  bucket.refreshError = null
  await bucket.save()

  // 60-day retention pruning on background upgrade
  const cutoffDate = new Date(Date.now() - RETENTION_DAYS_MS)
  const prunedUpgrade = await JobMarketVersion.deleteMany({
    bucketKey,
    isArchived: true,
    createdAt: { $lt: cutoffDate },
  })
  if (prunedUpgrade.deletedCount > 0) {
    console.log(`[MarketJdJobs] Pruned ${prunedUpgrade.deletedCount} expired archived versions (>60 days old) for ${bucketKey}.`)
  }

  return nextVersion
}

/**
 * Detached Persistent Background Scraper (Full 60-80 JDs)
 * Uses native Apify long-polling (.start() + .waitForFinish()) detached from HTTP request lifecycle.
 */
export async function runDetachedBackgroundScrape(bucketKey) {
  const existingBucket = await JobMarketBucket.findOne({ bucketKey }).lean().catch(() => null)
  const currentCount = Number(existingBucket?.jobCount) || 0
  if (existingBucket && !existingBucket.needsFullEnrichment && currentCount >= JD_TARGET_COUNT) {
    console.log(`[MarketJdJobs] runDetachedBackgroundScrape(${bucketKey}) skipped: already enriched (${currentCount} >= ${JD_TARGET_COUNT} JDs).`)
    return { success: true, skipped: true, bucketKey, jobCount: currentCount }
  }
  console.log(`[MarketJdJobs] Running top-up enrichment for "${bucketKey}" (${currentCount} -> ${JD_TARGET_COUNT} JDs) via single canonical refresh path...`)
  return await executeBucketRefresh(bucketKey, { source: 'top_up_enrichment', targetCount: JD_TARGET_COUNT })
  // eslint-disable-next-line no-unreachable
  console.log(`[MarketJdJobs] Starting detached background scrape for bucket: ${bucketKey}...`)
  const [roleKey, experienceBucket] = bucketKey.split('::')
  let bucket = await JobMarketBucket.findOne({ bucketKey })
  const roleName = bucket?.roleName || roleKey.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())

  if (apifyKeyPool.getKeyCount() === 0) {
    console.warn('[MarketJdJobs] No Apify tokens configured for background runner.')
    return null
  }

  const actorId = process.env.APIFY_JOB_ACTOR_ID || 'harvestapi/linkedin-job-search'
  const isHarvestApi = actorId.includes('harvestapi')

  return await apifyKeyPool.executeWithRetry(async (activeToken) => {
    const apifyClient = new ApifyClient({
      token: activeToken,
      timeoutSecs: isHarvestApi ? 90 : 360,
    })

    const bgPayload = isHarvestApi
      ? {
          jobTitles: [roleName],
          locations: ['United States'],
          maxItems: 50,
          postedLimit: 'month',
          sortBy: 'relevance',
        }
      : buildApifyJdScraperInput(roleName, {
          locations: ['United States', 'Remote', 'New York, NY', 'San Francisco, CA'],
          rows: JD_PIPELINE_CONFIG.scrapeRequestCount,
          maxJobs: JD_PIPELINE_CONFIG.scrapeRequestCount,
        })

    let run
    try {
      run = await apifyClient.actor(actorId).start(bgPayload)
    } catch (callErr) {
      if (/residential|proxy/i.test(callErr.message) && bgPayload.proxy?.apifyProxyGroups) {
        console.warn('[MarketJdJobs] Background residential proxy rejected. Retrying with default proxy...')
        bgPayload.proxy = { useApifyProxy: true }
        run = await apifyClient.actor(actorId).start(bgPayload)
      } else {
        throw callErr
      }
    }

    if (!run || !run.id) {
      throw new Error('Apify actor start did not return run ID')
    }

    console.log(`[MarketJdJobs] Background Apify Run started: ${run.id} (${actorId}). Awaiting completion...`)
    const waitSecs = isHarvestApi ? 60 : 300
    const finishedRun = await apifyClient.run(run.id).waitForFinish({ waitSecs })

    let items = []
    if (finishedRun?.status === 'SUCCEEDED' && finishedRun.defaultDatasetId) {
      const res = await apifyClient.dataset(finishedRun.defaultDatasetId).listItems({
        limit: 50,
        clean: true,
      })
      items = res.items || []
    }

    let validBackgroundJds = (items || []).map((j) => ({
      title: j.title || j.jobTitle || roleName,
      company: normalizeCompanyString(j.company?.name || j.companyName || j.company),
      location: typeof j.location === 'object' ? (j.location?.name || j.location?.city || j.location?.label || 'United States') : (j.location || 'United States'),
      description: j.descriptionText || j.description || j.text || j.body || '',
      url: j.linkedinUrl || j.url || j.link || '',
    })).filter((j) => (j.description || '').length >= 100)

    // Failsafe secondary fallback if primary returns < 15
    if (validBackgroundJds.length < 15) {
      console.warn(`[MarketJdJobs] Background LinkedIn scrape returned ${validBackgroundJds.length} JDs. Running Indeed fallback...`)
      try {
        const fallbackRun = await apifyClient.actor('misceres/indeed-scraper').start({
          position: roleName,
          country: 'US',
          location: 'United States',
          maxItems: 60,
        })
        const finishedFallback = await apifyClient.run(fallbackRun.id).waitForFinish({ waitSecs: 180 })
        if (finishedFallback?.status === 'SUCCEEDED' && finishedFallback.defaultDatasetId) {
          const fbRes = await apifyClient.dataset(finishedFallback.defaultDatasetId).listItems({
            limit: 60,
            clean: true,
          })
          const validFb = (fbRes.items || []).map((j) => ({
            title: j.positionName || j.title || roleName,
            company: normalizeCompanyString(j.company),
            description: j.description || j.jobDescription || j.text || '',
            url: j.url || '',
          })).filter((j) => (j.description || '').length >= 200)

          if (validFb.length >= 15) {
            validBackgroundJds = validFb
            console.log(`[MarketJdJobs] Background fallback scraper succeeded with ${validFb.length} JDs.`)
          }
        }
      } catch (fbErr) {
        console.warn(`[MarketJdJobs] Background fallback scraper error: ${fbErr.message}`)
      }
    }

    validBackgroundJds = deduplicateJds(validBackgroundJds)

    if (validBackgroundJds.length >= 15) {
      console.log(`[MarketJdJobs] Analyzing ${validBackgroundJds.length} background JDs dynamically via free chain (paid GPT-OSS fallback only)...`)
      // TeamF 28 Dec: free primary, paid sirf saare free fail par.
      const bgAnalysis = await analyzeJdBatchWithGemini(roleName, validBackgroundJds, {
        preferFreeModels: true,
        allowPaidFallback: JD_PIPELINE_CONFIG.paidFallbackEnabled === true,
      })
      const nextVersion = await saveUpgradedMarketVersion(bucketKey, validBackgroundJds, bgAnalysis, {
        source: 'apify_background_worker',
        actorId: 'bebity/linkedin-jobs-scraper',
        runId: run.id,
      })
      console.log(`[MarketJdJobs] Background run successfully upgraded ${bucketKey} to v${nextVersion} with ${validBackgroundJds.length} real JDs.`)
      return { success: true, version: nextVersion, jobCount: validBackgroundJds.length }
    } else {
      console.warn(`[MarketJdJobs] Background run yielded insufficient JDs (${validBackgroundJds.length} < 15). Keeping current version.`)
      return { success: false, reason: 'INSUFFICIENT_BACKGROUND_SAMPLE' }
    }
  }, { maxAttempts: 2 })
}

/**
 * Enqueues a full 60-80 JD background bucket refresh to complete the bucket asynchronously.
 * Completely detached from Express request lifecycle.
 */
export async function enqueueFullBackgroundBucket(bucketKey) {
  // DEPRECATED (Aditya architecture 26 Dec 2026): never a second scrape.
  // Background JDs come from that same one 100 scrape, in the free lane.
  // A separate 50-scrape has 72% duplicate proof — so this is now a no-op.
  console.log(`[MarketJdJobs] enqueueFullBackgroundBucket(${bucketKey}) skipped: single-scrape architecture, the background will come from that same scrape.`)
  return { status: 'skipped_single_scrape_architecture', bucketKey }
}

export default {
  executeBucketRefresh,
  ensureConfiguredBucketsExist,
  fetchFastCatchJds,
  saveUpgradedMarketVersion,
  runDetachedBackgroundScrape,
  enqueueFullBackgroundBucket,
  MIN_SAMPLE_THRESHOLD,
  RETENTION_DAYS_MS,
}
