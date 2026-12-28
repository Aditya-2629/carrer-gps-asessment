/**
 * Market JD Retriever — Career GPS Resume Agent V3
 *
 * Retrieves the exactly 15 active market JDs and their deterministic MarketProfile
 * for a resolved bucket. If the bucket has insufficient JDs, automatically enqueues
 * a background refresh and returns a transparent status.
 *
 * Enforces:
 * - Never fabricate market data
 * - Transparent status ("available", "refreshing", "unavailable")
 * - Automatic background queueing for missing or stale buckets
 */

import mongoose from 'mongoose'
import JobMarketBucket from '../../../models/JobMarketBucket.js'
import JobMarketVersion from '../../../models/JobMarketVersion.js'
import { fetchFastCatchJds, enqueueFullBackgroundBucket, fetchBucketJdsStreaming, saveUpgradedMarketVersion } from '../../../jobs/marketJd/marketJdJobs.js'
import { runBucketFill, JD_PIPELINE_CONFIG, withPurityWeights, planBucketFill } from '../../../jobs/marketJd/jdBucketPipeline.js'
import { analyzeJdBatchWithGemini, analyzeAndAggregateJdCorpus, pruneJdText, deduplicateJds } from './llmJdSkillAnalyzer.js'
import { CONTROLLED_ROLES, resolveMarketBucket, normalizeRoleTaxonomy, mapYearsToBucket, parseBucketKey, formatSpecializationLabel } from './marketBucketResolver.js'
import { rebalanceMarketProfileSkills } from './marketProfileBuilder.js'
import { filterJdsByDomainRelevance } from '../../../integrations/apify/apifyJdScraper.js'

export const MIN_SAMPLE_THRESHOLD = 8
// Round63: ['8']/['10']/true Number()/String() se asal score/YOE/role fake
const n63=(v)=>typeof v==='number'&&Number.isFinite(v)?v:typeof v==='string'&&/^-?\d+(?:\.\d+)?$/.test(v.trim())?Number(v.trim()):null
const s63=(v)=>typeof v==='string'?v:''
export const MIN_SKILLS_THRESHOLD = 4

// In-flight deduplication locking to prevent duplicate fast-catch calls for cold buckets
export const inFlightFastCatch = (globalThis.__inFlightFastCatch ||= new Map())

// Round15: prefetch (unauth, pre-OTP) par sirf concurrent cap 3 tha —
// sequential distinct roles se sustained 100-JD Apify scrape burn chalta
// rehta tha (LinkedIn scrape hourly cap Round13 jaisa yahan gayab tha).
// Prefetch-source naye fills par global hourly cap; generation-source
// (candidate wait kar raha hai) kabhi cap nahi. Cap par deferred honest
// — bucket generation time par wahi se trigger ho jaayega.
const prefetchFillHits = []
export function tryReservePrefetchFill(now = Date.now()) {
  const max = Math.max(1, Number(process.env.PREFETCH_FASTCATCH_MAX_PER_HOUR) || 30)
  while (prefetchFillHits.length && now - prefetchFillHits[0] >= 3600_000) prefetchFillHits.shift()
  if (prefetchFillHits.length >= max) return false
  prefetchFillHits.push(now)
  return true
}
export function _prefetchFillHitsForTest() { return prefetchFillHits.length }
export function _resetPrefetchFillsForTest() { prefetchFillHits.length = 0 }

/**
 * Helper to ensure a Fast-Catch run starts or returns existing in-flight Promise for a bucketKey.
 * @param {string} bucketKey
 * @param {Object} options
 * @returns {Promise<Object>}
 */
export async function triggerFastCatchForBucket(bucketKey, options = {}) {
  const targetCount = options.targetCount || 35
  const timeoutMs = options.timeoutMs || JD_PIPELINE_CONFIG.scrapeTimeoutMs

  if (inFlightFastCatch.has(bucketKey)) {
    console.log(`[MarketJdRetriever] triggerFastCatchForBucket: Fast-Catch already in-flight for ${bucketKey}. Joining shared promise...`)
    return inFlightFastCatch.get(bucketKey)
  }

  const fastCatchPromise = (async () => {
    try {
      console.log(`[MarketJdRetriever] Bucket fill: one scrape of ${JD_PIPELINE_CONFIG.scrapeRequestCount} JDs streaming, batch ${JD_PIPELINE_CONFIG.analysisBatchSize} analysis queue, all free primary, paid only as fallback — ${bucketKey}`)
      const { roleKey, domainSlug, experienceBucket: expBucket } = parseBucketKey(bucketKey)
      const roleDef = Array.isArray(CONTROLLED_ROLES) ? CONTROLLED_ROLES.find((r) => r.roleKey === roleKey) : null
      const roleClean = options.roleName || roleDef?.roleName || roleKey.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
      const resolvedSpec = options.specialization || (domainSlug !== 'general' ? formatSpecializationLabel(domainSlug) : 'general')

      // Aggregation after every batch on the analysed-so-far set — matching uses
      // as many as are analysed (35 minimum, more if more are ready).
      let lastAnalysis = null
      const aggregate = async (jobs) => {
        const { fallbackCorpusExtraction } = await import('./llmJdSkillAnalyzer.js')
        return fallbackCorpusExtraction(jobs, roleClean)
      }
      // The user is waiting: absolutely no probe, straight to the 100 call.
      // Purity is handled in the matching weights.
      const fillPlan = planBucketFill({ mode: 'user_facing' })
      const specKeywords = /full[- ]?stack/i.test(resolvedSpec)
        ? ['react', 'spring', 'java', 'full stack']
        : String(resolvedSpec).toLowerCase().split(/[^a-z0-9+#.]+/).filter((w) => w.length > 2 && w !== 'general')
      const fill = await runBucketFill({
        bucketKey,
        scrapeStream: async (onItems) => {
          // fetchBucketJdsStreaming gives valid JDs to onJds; the pipeline needs
          // the cumulative valid list, and prepareJds stays the identity.
          const valid = await fetchBucketJdsStreaming({
            role: roleClean, bucketKey, specialization: resolvedSpec,
            mockJds: options.mockJds || null,
            timeoutMs,
            onJds: (validJds) => onItems(validJds),
          })
          return valid
        },
        prepareJds: (jds) => withPurityWeights(deduplicateJds(jds || []), specKeywords),
        // Free primary always; paid GPT-OSS only as a fallback if the free chain
        // fails (Aditya 27 Dec 2026 IST 00:45), visible/logged in the pipeline.
        analyzeFreeBatch: async (batch) => {
          const r = await analyzeJdBatchWithGemini(roleClean, batch, { experienceBucket: expBucket, allowPaidFallback: false })
          lastAnalysis = r
          return r
        },
        // Free-only rule (Point 9): the paid fallback is off by default;
        // without the pipeline config opt-in this fn is not called at all, and
        // even if called, without allowPaidFallback explicitly true the analyzer
        // will not run paid (stop + flag).
        analyzePaidFallbackBatch: async (batch) => {
          const r = await analyzeJdBatchWithGemini(roleClean, batch, { experienceBucket: expBucket, paidFallbackOnly: true, allowPaidFallback: JD_PIPELINE_CONFIG.paidFallbackEnabled === true })
          lastAnalysis = r
          return r
        },
        onAnalysed: () => {},
      })

      const uniqueFastJds = fill.analysedJobs
      if (uniqueFastJds.length >= MIN_SAMPLE_THRESHOLD) {
        const analysis = await aggregate(uniqueFastJds)
        const discoveredSkills = rebalanceMarketProfileSkills(analysis.marketSkills || [], uniqueFastJds.length)
        const fastMarketProfile = {
          bucketKey,
          sampleSize: uniqueFastJds.length, // matching analysed count par
          skills: discoveredSkills,
          responsibilities: analysis.responsibilities || [],
          senioritySignals: analysis.senioritySignals || [],
          createdAt: new Date(),
        }
        let stagedVersion = 1
        try {
          stagedVersion = await saveUpgradedMarketVersion(bucketKey, uniqueFastJds, {
            discoveredSkills, analyzedJobs: uniqueFastJds,
            sampleSize: uniqueFastJds.length, totalAnalyzed: uniqueFastJds.length,
            responsibilities: analysis.responsibilities || [],
            senioritySignals: analysis.senioritySignals || [],
          }, { source: 'jd_bucket_pipeline_100_streaming', scrapedCount: fill.scrapedCount, backgroundComplete: fill.backgroundComplete })
        } catch (persistErr) {
          console.warn(`[MarketJdRetriever] Failed to persist bucket fill: ${persistErr.message}`)
        }
        // Never a second scrape — the background JDs were the rest of this same scrape.
        return {
          status: 'healthy', bucketKey, version: stagedVersion,
          sampleSize: uniqueFastJds.length, marketProfile: fastMarketProfile,
          backgroundComplete: fill.backgroundComplete, backgroundError: fill.backgroundError,
          freeFailureCount: fill.freeFailureCount || 0, adminFlags: fill.adminFlags || [],
        }
      }
      console.warn(`[MarketJdRetriever] Bucket fill insufficient sample (${uniqueFastJds.length} < ${MIN_SAMPLE_THRESHOLD}) for ${bucketKey}.`)
      return { status: 'unavailable', bucketKey, sampleSize: uniqueFastJds.length, marketProfile: null,
        freeFailureCount: fill.freeFailureCount || 0, adminFlags: fill.adminFlags || [],
        backgroundError: fill.backgroundError }
    } catch (err) {
      console.warn(`[MarketJdRetriever] Fast-Catch error for ${bucketKey}:`, err.message)
      return {
        status: 'failed',
        bucketKey,
        error: err.message,
        marketProfile: null,
      }
    } finally {
      inFlightFastCatch.delete(bucketKey)
    }
  })()

  inFlightFastCatch.set(bucketKey, fastCatchPromise)
  return fastCatchPromise
}

/**
 * Ensures a priority Market JD bucket exists with at least MIN_SAMPLE_THRESHOLD (8) JDs.
 * If sampleSize >= 8: returns immediately { ready: true, started: false, bucketKey, totalJds: sampleSize, inFlight: false }.
 * If sampleSize < 8: immediately starts a Priority Fast-Sprint (25-35 JDs + LLM skill extraction)
 * deduplicated via inFlightFastCatch so concurrent calls share the exact same Promise.
 *
 * @param {Object} params
 * @param {string} params.roleTitle - Raw or normalized target role title
 * @param {number|string} [params.experienceYears] - Candidate experience in years or string (e.g. 4, "3-5 yrs")
 * @param {string} [params.experienceLevel] - e.g. "Senior / Lead / 8+ Yrs"
 * @param {Object} [params.canonicalResume] - Optional parsed resume JSON
 * @returns {Promise<{ ready: boolean, started: boolean, bucketKey: string, totalJds: number, inFlight: boolean, promise?: Promise }>}
 */
export async function ensurePriorityMarketBucket({
  roleTitle = '',
  experienceYears = null,
  experienceLevel = '',
  canonicalResume = null,
  userAnswerYoe = null,
  source = 'generation',
} = {}) {
  const cleanRole = (s63(roleTitle) || s63(canonicalResume?.candidate?.targetRole) || s63(canonicalResume?.targetRole)).trim()

  if (!cleanRole || cleanRole.length < 2) {
    return { ready: false, started: false, bucketKey: null, totalJds: 0, inFlight: false }
  }

  // 1. Resolve canonical market bucket with totalExperienceYears prioritized over experienceLevel
  const resumeYears = n63(canonicalResume?.totalExperienceYears) ?? n63(canonicalResume?.candidate?.totalExperienceYears) ?? 0
  const rawUserAnswer = [userAnswerYoe, experienceYears, experienceLevel].find((v) => typeof v === 'number' || typeof v === 'string') ?? ''
  experienceYears = n63(experienceYears) ?? (typeof experienceYears === 'string' ? experienceYears : null)
  experienceLevel = s63(experienceLevel)
  const bucketRes = resolveMarketBucket({
    targetRole: cleanRole,
    canonicalResume,
    userAnswerYoe: rawUserAnswer,
    experienceYears: resumeYears > 0 ? resumeYears : experienceYears,
    totalExperienceYears: resumeYears > 0 ? resumeYears : null,
    experienceLevel: resumeYears > 0 ? null : experienceLevel,
  })
  const bucketKey = bucketRes?.bucketKey || `${normalizeRoleTaxonomy(cleanRole).roleKey}::${mapYearsToBucket(rawUserAnswer || 4)}`
  // Round9 spend guard: prefetch pre-OTP unauth hai — arbitrary role strings
  // se distinct buckets bana ke 100-JD Apify scrape trigger ho sakta tha,
  // sirf per-IP limiter tha. Prefetch-source par global concurrent cap;
  // generation-source (candidate wait kar raha hai) kabhi cap nahi hota —
  // deferred bucket generation time par wahi se trigger ho jaayega.
  if (source === 'prefetch' && !inFlightFastCatch.has(bucketKey) &&
      inFlightFastCatch.size >= Math.max(1, Number(process.env.PREFETCH_FASTCATCH_MAX_CONCURRENT) || 3)) {
    console.warn(`[FastCatch] ADMIN_FLAG prefetch_cap: ${inFlightFastCatch.size} fills running, deferring prefetch ${bucketKey}`)
    return { ready: false, started: false, deferred: true, bucketKey, totalJds: 0, inFlight: false }
  }
  const baseBucketKey = bucketRes?.baseBucketKey || bucketKey
  const domainSlug = bucketRes?.domainSlug || 'general'
  const resolvedSpecialization = bucketRes?.specialization || 'general'

  // 3. Check MongoDB for existing valid sample
  let sampleSize = 0
  try {
    const bucketDoc = await JobMarketBucket.findOne({ bucketKey }).lean()
    if (bucketDoc?.activeVersion > 0) {
      const versionDoc = await JobMarketVersion.findOne({ bucketKey, version: bucketDoc.activeVersion }).lean()
      sampleSize = versionDoc?.jobs?.length || versionDoc?.marketProfile?.sampleSize || bucketDoc.jobCount || 0
    } else if (bucketDoc) {
      sampleSize = bucketDoc.jobCount || 0
    }
  } catch (_dbErr) {}

  // 4. If the bucket has >= 35 analysed JDs it is ready; if thin (<35), the
  // scraper runs immediately on upload (in parallel during question time).
  if (sampleSize >= JD_PIPELINE_CONFIG.thinThreshold) {
    return {
      ready: true,
      started: false,
      bucketKey,
      totalJds: sampleSize,
      inFlight: false,
    }
  }

  // 4a. If domain-scoped bucket (< 8 JDs), warm it in background and fall back to baseBucketKey (role::yoe) if populated
  if (baseBucketKey && baseBucketKey !== bucketKey) { // domain or specialization bucket: warm it, give the base fallback
    // Round15 hourly cap: domain warm bhi asal scrape hai, ginna padega.
    // Cap par warm skip, base fallback phir bhi milega (candidate drop nahi).
    const warmAllowed = source !== 'prefetch' || inFlightFastCatch.has(bucketKey) || tryReservePrefetchFill()
    if (warmAllowed) triggerFastCatchForBucket(bucketKey, {
      targetCount: 35,
      timeoutMs: JD_PIPELINE_CONFIG.scrapeTimeoutMs,
      autoRefresh: true,
      roleName: cleanRole,
      specialization: resolvedSpecialization,
    }).catch((err) => console.warn(`[FastCatch] Domain warm notice for ${bucketKey}:`, err.message))
    else console.warn(`[FastCatch] ADMIN_FLAG prefetch_hourly_cap: domain warm deferred ${bucketKey}`)

    try {
      const baseDoc = await JobMarketBucket.findOne({ bucketKey: baseBucketKey }).lean()
      if (baseDoc?.activeVersion > 0) {
        const baseVer = await JobMarketVersion.findOne({ bucketKey: baseBucketKey, version: baseDoc.activeVersion }).lean()
        const baseSize = baseVer?.jobs?.length || baseVer?.marketProfile?.sampleSize || baseDoc.jobCount || 0
        if (baseSize >= MIN_SAMPLE_THRESHOLD && baseVer?.marketProfile) {
          console.log(`[KeywordAlignment] Warming "${bucketKey}" in background; falling back to "${baseBucketKey}" (${baseSize} JDs).`)
          return {
            ready: true,
            started: true,
            bucketKey: baseBucketKey,
            originalBucketKey: bucketKey,
            totalJds: baseSize,
            inFlight: true,
            marketProfile: baseVer.marketProfile,
          }
        }
      }
    } catch (_baseErr) {}
  }

  // 4b. Sibling Tier Fallback: Before treating as 0 JDs or waiting for a cold scrape, check if sibling tier exists with >= 8 JDs
  const siblingFallback = await findNearestPopulatedBucket(baseBucketKey)
  if (siblingFallback) {
    const sibSize = siblingFallback.version?.jobs?.length || siblingFallback.version?.marketProfile?.sampleSize || siblingFallback.bucket?.jobCount || 0
    if (sibSize >= MIN_SAMPLE_THRESHOLD) {
      console.log(`[KeywordAlignment] Using same-role sibling bucket "${siblingFallback.bucket.bucketKey}" (${sibSize} JDs) for "${bucketKey}".`)
      return {
        ready: true,
        started: false,
        bucketKey: siblingFallback.bucket.bucketKey,
        originalBucketKey: bucketKey,
        totalJds: sibSize,
        inFlight: false,
        marketProfile: siblingFallback.version.marketProfile,
      }
    }
  }

  // 5. If under-sampled (<8 JDs), immediately start or join Priority Fast-Sprint (25-35 JDs)
  // Round15: sprint asal 100-JD scrape hai — prefetch hourly cap yahan.
  if (source === 'prefetch' && !inFlightFastCatch.has(bucketKey) && !tryReservePrefetchFill()) {
    console.warn(`[FastCatch] ADMIN_FLAG prefetch_hourly_cap: deferring prefetch sprint ${bucketKey}`)
    return { ready: false, started: false, deferred: true, bucketKey, totalJds: sampleSize, inFlight: false }
  }
  console.log(`[FastCatch] priority sprint started: Bucket "${bucketKey}" for role "${cleanRole}" has ${sampleSize} analysed JDs (< ${JD_PIPELINE_CONFIG.thinThreshold}). Starting bucket fill (one scrape of 100, batch 10 queue)...`)

  const sprintPromise = triggerFastCatchForBucket(bucketKey, {
    targetCount: 35,
    timeoutMs: JD_PIPELINE_CONFIG.scrapeTimeoutMs,
    autoRefresh: true,
    roleName: cleanRole,
    specialization: resolvedSpecialization,
  })

  // Fire-and-forget catch handler so async errors don't crash unhandled
  sprintPromise.catch((err) => {
    console.warn(`[FastCatch] Priority sprint notice for ${bucketKey}:`, err.message)
  })

  return {
    ready: false,
    started: true,
    bucketKey,
    totalJds: sampleSize,
    inFlight: true,
    promise: sprintPromise,
  }
}

/**
 * Finds the nearest populated adjacent experience bucket for the same roleKey.
 * e.g., if "ui-ux-designer::6-8" is cold, checks "3-5", "8+", "0-2".
 */
async function findNearestPopulatedBucket(bucketKey) {
  try {
    const { roleKey, experienceBucket: currentExp, middleSlug } = parseBucketKey(bucketKey)
    if (!roleKey) return null
    const ownMiddle = String(bucketKey).split('::').filter(Boolean).length >= 3 ? middleSlug : null

    const expOrderMap = {
      '0-2': ['3-5', '6-8', '8+'],
      '3-5': ['6-8', '0-2', '8+'],
      '5-8': ['6-8', '3-5', '8+', '0-2'],
      '6-8': ['3-5', '8+', '0-2'],
      '8+': ['6-8', '3-5', '0-2'],
    }
    const searchOrder = expOrderMap[currentExp] || ['6-8', '3-5', '8+', '0-2']

    for (const adjacentExp of searchOrder) {
      const candidateKey = `${roleKey}::${adjacentExp}`
      const candidateBucket = await JobMarketBucket.findOne({
        bucketKey: candidateKey,
        $or: [{ activeVersion: { $gt: 0 } }, { jobCount: { $gte: MIN_SAMPLE_THRESHOLD } }],
      }).lean()

      if (candidateBucket) {
        const candidateVersion =
          (await JobMarketVersion.findOne({
            bucketKey: candidateKey,
            version: candidateBucket.activeVersion,
            isArchived: false,
          }).lean()) ||
          (await JobMarketVersion.findOne({
            bucketKey: candidateKey,
            isArchived: false,
          }).sort({ version: -1 }).lean())

        const sampleSize = candidateVersion?.jobs?.length || candidateVersion?.marketProfile?.sampleSize || candidateBucket.jobCount || 0
        const skillsCount = Array.isArray(candidateVersion?.marketProfile?.skills) ? candidateVersion.marketProfile.skills.length : 0

        if (candidateVersion?.marketProfile && sampleSize >= MIN_SAMPLE_THRESHOLD && skillsCount >= MIN_SKILLS_THRESHOLD) {
          return {
            bucket: candidateBucket,
            version: candidateVersion,
            adjacentExp,
          }
        }
      }
    }

    // Role-prefix query fallback: find any bucket matching the same role prefix with >= MIN_SAMPLE_THRESHOLD JDs
    const escapedRole = roleKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const siblingBuckets = await JobMarketBucket.find({
      bucketKey: { $regex: new RegExp(`^${escapedRole}::`, 'i') },
      $or: [{ activeVersion: { $gt: 0 } }, { jobCount: { $gte: MIN_SAMPLE_THRESHOLD } }],
    }).sort({ jobCount: -1 }).lean()

    for (const candBucket of siblingBuckets) {
      if (candBucket.bucketKey === bucketKey) continue
      // Dusri specialization/domain ka bucket sibling nahi (Full Stack
      // par healthcare/data bucket ke chips aa jaate the). Sirf base
      // role bucket ya same-middle specialization chalega.
      const candParts = String(candBucket.bucketKey || '').split('::').filter(Boolean)
      const candMiddle = candParts.length >= 3 ? candParts[1] : null
      if (candMiddle && candMiddle !== ownMiddle) continue
      const candVersion =
        (await JobMarketVersion.findOne({
          bucketKey: candBucket.bucketKey,
          version: candBucket.activeVersion,
          isArchived: false,
        }).lean()) ||
        (await JobMarketVersion.findOne({
          bucketKey: candBucket.bucketKey,
          isArchived: false,
        }).sort({ version: -1 }).lean())

      const sampleSize = candVersion?.jobs?.length || candVersion?.marketProfile?.sampleSize || candBucket.jobCount || 0
      const skillsCount = Array.isArray(candVersion?.marketProfile?.skills) ? candVersion.marketProfile.skills.length : 0

      if (candVersion?.marketProfile && sampleSize >= MIN_SAMPLE_THRESHOLD && skillsCount >= MIN_SKILLS_THRESHOLD) {
        const { experienceBucket: candExp } = parseBucketKey(candBucket.bucketKey)
        return {
          bucket: candBucket,
          version: candVersion,
          adjacentExp: candExp || 'sibling',
        }
      }
    }
  } catch (err) {
    console.warn(`[MarketJdRetriever] Nearest bucket search failed for ${bucketKey}:`, err.message)
  }
  return null
}

/**
 * Retrieves market intelligence for a specific bucket key.
 *
 * Implements Two-Phase Progressive Scraping:
 * - Phase 1: Fast-catch 12-15 JDs synchronously if bucket is empty/cold (~8-10s)
 * - Phase 2: Asynchronously enqueues full 50 JDs in background
 * - In-Flight Locking: Prevents thundering herd on cold buckets
 * - Adjacent Fallback: Reuses populated adjacent experience bucket when available
 *
 * @param {string} bucketKey - e.g. "software-engineer::6-8"
 * @param {Object} [options]
 * @param {boolean} [options.autoRefresh=true] - Auto-enqueue refresh if missing/empty
 * @param {boolean} [options.bypassFastCatch=false] - Skip synchronous fast-catch
 * @returns {Promise<Object>} Market intelligence state
 */
export async function getMarketDataForBucket(bucketKey, options = {}) {
  const autoRefresh = options.autoRefresh !== false

  if (!bucketKey || typeof bucketKey !== 'string') {
    return {
      status: 'unavailable',
      bucketKey: null,
      reason: 'No valid bucketKey specified.',
    }
  }

  // Gracefully degrade when running in offline tests/benchmarks without MongoDB connection
  if (!mongoose.connection || mongoose.connection.readyState !== 1) {
    return {
      status: 'unavailable',
      bucketKey,
      reason: 'Database not connected (offline mode).',
    }
  }

  // In-flight locking: deduplicate concurrent fast-catch calls for the exact same bucketKey
  if (inFlightFastCatch.has(bucketKey)) {
    console.log(`[MarketJdRetriever] Fast-Catch already in-flight for bucket ${bucketKey}. Awaiting shared promise...`)
    return inFlightFastCatch.get(bucketKey)
  }

  try {
    const bucket = await JobMarketBucket.findOne({ bucketKey }).lean()

    // 1. If valid active version exists in MongoDB (sampleSize >= 10 and skills >= 4), serve instantly (0ms)
    if (bucket && (bucket.activeVersion > 0 || bucket.status === 'refreshing' || bucket.status === 'healthy')) {
      const activeVersion =
        (await JobMarketVersion.findOne({ bucketKey, version: bucket.activeVersion }).lean()) ||
        (await JobMarketVersion.findOne({ bucketKey, isArchived: false }).sort({ version: -1 }).lean())

      const sampleSize = activeVersion?.jobs?.length || activeVersion?.marketProfile?.sampleSize || 0
      const skillsCount = Array.isArray(activeVersion?.marketProfile?.skills) ? activeVersion.marketProfile.skills.length : 0

      if (
        activeVersion &&
        activeVersion.marketProfile &&
        sampleSize >= MIN_SAMPLE_THRESHOLD &&
        skillsCount >= MIN_SKILLS_THRESHOLD
      ) {
        return {
          status: 'available',
          bucketKey,
          version: activeVersion.version,
          sampleSize,
          marketProfile: activeVersion.marketProfile,
          jobs: activeVersion.jobs || [],
          lastRefreshedAt: bucket.lastSuccessfulRefreshAt,
        }
      } else if (activeVersion) {
        console.warn(
          `[MarketJdRetriever] Bucket ${bucketKey} active version v${activeVersion.version} has insufficient sample (${sampleSize} JDs < ${MIN_SAMPLE_THRESHOLD} or ${skillsCount} skills < ${MIN_SKILLS_THRESHOLD}). Treating as cold to prevent cache poisoning.`
        )
      }
    }

    // 2. If domain-scoped bucket is cold and fallbackBucketKey (e.g. role::yoe) is already populated, serve it immediately and warm domain bucket in background
    if (options.fallbackBucketKey && options.fallbackBucketKey !== bucketKey) {
      const fbBucket = await JobMarketBucket.findOne({ bucketKey: options.fallbackBucketKey }).lean()
      if (fbBucket && (fbBucket.activeVersion > 0 || fbBucket.status === 'refreshing' || fbBucket.status === 'healthy')) {
        const fbVer =
          (await JobMarketVersion.findOne({ bucketKey: options.fallbackBucketKey, version: fbBucket.activeVersion }).lean()) ||
          (await JobMarketVersion.findOne({ bucketKey: options.fallbackBucketKey, isArchived: false }).sort({ version: -1 }).lean())
        const fbSize = fbVer?.jobs?.length || fbVer?.marketProfile?.sampleSize || 0
        const fbSkills = Array.isArray(fbVer?.marketProfile?.skills) ? fbVer.marketProfile.skills.length : 0
        if (fbVer?.marketProfile && fbSize >= MIN_SAMPLE_THRESHOLD && fbSkills >= MIN_SKILLS_THRESHOLD) {
          console.log(`[KeywordAlignment] Using base bucket "${options.fallbackBucketKey}" (${fbSize} JDs) for cold domain bucket "${bucketKey}".`)
          if (autoRefresh) {
            enqueueFullBackgroundBucket(bucketKey).catch(() => {})
          }
          return {
            status: 'available',
            bucketKey: options.fallbackBucketKey,
            originalBucketKey: bucketKey,
            isFallback: true,
            fallbackReason: 'Base role+YOE bucket fallback',
            version: fbVer.version,
            sampleSize: fbSize,
            marketProfile: fbVer.marketProfile,
            jobs: fbVer.jobs || [],
            lastRefreshedAt: fbBucket.lastSuccessfulRefreshAt,
          }
        }
      }
    }

    // 2b. If exact is cold: check findNearestPopulatedBucket FIRST if options.preferSiblingBeforeScrape is true
    if (options.preferSiblingBeforeScrape) {
      const earlyAdjacentFallback = await findNearestPopulatedBucket(bucketKey)
      if (earlyAdjacentFallback) {
        const sibSize = earlyAdjacentFallback.version?.jobs?.length || earlyAdjacentFallback.version?.marketProfile?.sampleSize || 0
        console.log(`[KeywordAlignment] Using same-role sibling bucket "${earlyAdjacentFallback.bucket.bucketKey}" (${sibSize} JDs) for "${bucketKey}".`)
        if (autoRefresh) {
          enqueueFullBackgroundBucket(bucketKey).catch(() => {})
        }
        return {
          status: 'available',
          bucketKey: earlyAdjacentFallback.bucket.bucketKey,
          originalBucketKey: bucketKey,
          isFallback: true,
          fallbackReason: `Adjacent experience level (${earlyAdjacentFallback.adjacentExp})`,
          version: earlyAdjacentFallback.version.version,
          sampleSize: sibSize,
          marketProfile: earlyAdjacentFallback.version.marketProfile,
          jobs: earlyAdjacentFallback.version.jobs || [],
          lastRefreshedAt: earlyAdjacentFallback.bucket.lastSuccessfulRefreshAt,
        }
      }
    }

    // 3. EMPTY / COLD BUCKET: Trigger Synchronous Fast-Catch (one 110-JD scrape, streaming analysis; scrape deadline 300s)
    if (!options.bypassFastCatch) {
      const fastCatchRes = await triggerFastCatchForBucket(bucketKey, {
        targetCount: options.targetCount || 35,
        timeoutMs: options.timeoutMs || JD_PIPELINE_CONFIG.scrapeTimeoutMs,
        autoRefresh,
        mockJds: options.mockJds || null,
        roleName: options.roleName || bucket?.roleName || null,
      })
      if (fastCatchRes?.marketProfile) {
        return {
          status: 'available',
          bucketKey: fastCatchRes.bucketKey || bucketKey,
          version: fastCatchRes.version || 1,
          sampleSize: fastCatchRes.sampleSize || fastCatchRes.marketProfile?.sampleSize || 0,
          marketProfile: fastCatchRes.marketProfile,
          jobs: fastCatchRes.jobs || [],
        }
      }

      // 4. Fallback to nearest populated experienceBucket for the same roleKey if fast-catch did not return marketProfile
      const adjacentFallback = await findNearestPopulatedBucket(bucketKey)
      if (adjacentFallback) {
        const sibSize = adjacentFallback.version?.jobs?.length || adjacentFallback.version?.marketProfile?.sampleSize || 0
        console.log(`[KeywordAlignment] Using same-role sibling bucket "${adjacentFallback.bucket.bucketKey}" (${sibSize} JDs) for "${bucketKey}".`)
        if (autoRefresh) {
          enqueueFullBackgroundBucket(bucketKey).catch(() => {})
        }
        return {
          status: 'available',
          bucketKey: adjacentFallback.bucket.bucketKey,
          originalBucketKey: bucketKey,
          isFallback: true,
          fallbackReason: `Adjacent experience level (${adjacentFallback.adjacentExp})`,
          version: adjacentFallback.version.version,
          sampleSize: sibSize,
          marketProfile: adjacentFallback.version.marketProfile,
          jobs: adjacentFallback.version.jobs || [],
          lastRefreshedAt: adjacentFallback.bucket.lastSuccessfulRefreshAt,
        }
      }

      // 4. Background queue fallback if no adjacent bucket exists
      if (autoRefresh) {
        console.log(`[MarketJdRetriever] Enqueueing full background refresh for ${bucketKey}...`)
        enqueueFullBackgroundBucket(bucketKey).catch(() => {})
        return {
          status: 'refreshing',
          bucketKey,
          version: bucket?.activeVersion || 0,
          sampleSize: bucket?.jobCount || 0,
          message: 'Market data is actively refreshing in the background.',
          marketProfile: null,
        }
      }

      return {
        status: 'unavailable',
        bucketKey,
        reason: 'Bucket has no active market data.',
        marketProfile: null,
      }
    }

    // If fast-catch was explicitly bypassed, check adjacent fallback or enqueue
    const adjacentFallback = await findNearestPopulatedBucket(bucketKey)
    if (adjacentFallback) {
      if (autoRefresh) {
        enqueueFullBackgroundBucket(bucketKey).catch(() => {})
      }
      return {
        status: 'available',
        bucketKey: adjacentFallback.bucket.bucketKey,
        originalBucketKey: bucketKey,
        isFallback: true,
        fallbackReason: `Adjacent experience level (${adjacentFallback.adjacentExp})`,
        version: adjacentFallback.version.version,
        sampleSize: adjacentFallback.version.jobs?.length || adjacentFallback.version.marketProfile?.sampleSize || 0,
        marketProfile: adjacentFallback.version.marketProfile,
        jobs: adjacentFallback.version.jobs || [],
        lastRefreshedAt: adjacentFallback.bucket.lastSuccessfulRefreshAt,
      }
    }

    if (autoRefresh) {
      console.log(`[MarketJdRetriever] Enqueueing full background refresh for ${bucketKey}...`)
      enqueueFullBackgroundBucket(bucketKey).catch(() => {})
      return {
        status: 'refreshing',
        bucketKey,
        version: bucket?.activeVersion || 0,
        sampleSize: bucket?.jobCount || 0,
        message: 'Market data is actively refreshing in the background.',
        marketProfile: null,
      }
    }

    return {
      status: 'unavailable',
      bucketKey,
      reason: 'Bucket has no active market data.',
      marketProfile: null,
    }
  } catch (err) {
    console.error(`[MarketJdRetriever] Error retrieving data for ${bucketKey}:`, err.message)
    return {
      status: 'unavailable',
      bucketKey,
      reason: err.message,
    }
  }
}

export default {
  getMarketDataForBucket,
  MIN_SAMPLE_THRESHOLD,
  MIN_SKILLS_THRESHOLD,
}
