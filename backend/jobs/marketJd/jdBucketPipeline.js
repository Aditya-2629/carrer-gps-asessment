/**
 * JD Bucket Pipeline — Aditya architecture 26 Dec 2026 IST 22:54-22:56
 *
 * 1. Bucket check on resume upload; if empty/thin (<35 analysed), the scraper
 *    runs at once, in parallel during the user's question time.
 * 2. Scrape only ONCE, the full 100 JDs in one call.
 *    (Running twice 50-50 gave 72% duplicates — proof 26 Dec.)
 * 3. All JDs free lane primary (Aditya decision 27 Dec 2026 IST 00:45:
 *    he was satisfied at 30 JD/minute; free is giving 72-73 JD/minute).
 *    Analysis at once as a batch forms, no waiting for Apify to complete.
 * 4. Paid GPT-OSS only as fallback — only when all free-chain models
 *    fail, visible/logged. Never paid primary.
 * 5. Matching/report on however many JDs have been analysed
 *    (35 minimum; more ready, more used).
 * 6. Free chain fail = paid fallback for one batch, log certain.
 *    Paid also fails = keep analysed-so-far, report the error.
 */

export const JD_PIPELINE_CONFIG = {
  scrapeTarget: 100,          // bucket target 100 JD
  scrapeExtra: 10,            // ask for 10 extra for duplicates/filter (Aditya 26 Dec)
  scrapeRequestCount: 110,    // 100+10=110 in one call; the 75 cap was removed (27 Dec 2026 IST)
  matchingReadyCount: 35,     // minimum analysed for matching to be ready (there is no paid lane)
  fastLaneCount: 0,           // DEPRECATED: paid primary lane removed (27 Dec 00:45), always 0
  thinThreshold: 35,          // fewer than 35 analysed in the bucket = thin, scrape trigger
  backgroundBatchSize: 10,    // batch 10 verified best: skills correct 99.5%, invented 0.2% (batch 5: 97.3%, batch 20: 98.2%)
  analysisBatchSize: 10,      // both lanes batch 10, into the queue as they arrive
  // Paid fallback DEFAULT ON (Aditya decision 27 Dec 2026 IST evening):
  // free primary always; paid GPT-OSS ONLY after the whole free chain
  // (all three free models) fails, so the candidate never gets stuck.
  // "Free ka matlab bilkul free nahi kar dena, candidate ruk jayega."
  // Kill switch only: JD_PAID_FALLBACK_ENABLED=false/0/no/off.
  // Env JD_PAID_FALLBACK_MODEL Gemini/other paid model de to bhi paid
  // fallback sirf GPT-OSS chalega (28 Dec 2026). Kill switch neeche wala
  // JD_PAID_FALLBACK_ENABLED hi hai, woh untouched hai.
  // Q6 Option A kill switch: DEFAULT ON when unset/empty; only explicit
  // kill values ('0','false','no','off') disable paid GPT-OSS fallback.
  // Paid GPT-OSS still fires ONLY after all free Nemotron models fail.
  paidFallbackModel: 'openai/gpt-oss-120b',
  get paidFallbackEnabled() { return isJdPaidFallbackEnabled() },
  // Probe (Aditya 26 Dec 2026 23:03-23:08): only in background refresh,
  // first a 20 JD purity check, then the big call. In front of the user (bucket zero,
  // user waiting) NO probe at all — straight to the 100 call; the user's
  // time is more expensive than Apify's money.
  probeCount: 20,
  probeMinPurity: 0.5, // specialization JDs under 50% = change the filter, probe again
  // Purity weight in matching: specialization JDs more weight,
  // off-spec less — even if a wrong filter comes, the report stays right.
  purityWeights: { onSpec: 1.0, partial: 0.5, offSpec: 0.25 },
  // Free chain primary — the order is fixed. Paid after this only as fallback.
  backgroundFreeChain: [
    'nvidia/nemotron-3.5-super-vl:free',
    'particle-ai/particle-1:free',
    'nvidia/nemotron-3.5-lightning:free',
  ],
  // Reasoning OFF fixed (Aditya decision 26 Dec 2026 23:24): batch 10
  // on the reasoning-off band already has skills correct 99.5%, the best; reasoning-on
  // only makes it slower (batch 10 measured 95-171s, on the reasoning-off band
  // 30-40s). The reasoning-on quality mode was removed.
  backgroundReasoning: { effort: 'none', exclude: true },
  backgroundMaxTokens: 8192,
  backgroundTimeoutMs: 120000,
  // One scrape of 110 JDs: the Apify actor needs minutes, not seconds
  // (apifyJdScraper DEFAULT_TIMEOUT_MS is 300s for 100 items). Streaming
  // analysis starts on the first batches long before this deadline.
  scrapeTimeoutMs: 300000,
  // Concurrency (Aditya 27 Dec 2026 IST 00:19-00:29): batch-10 calls
  // not one after another; 5 batches TOGETHER. 5 batches = only 5 requests
  // (each batch one request, 10 JDs inside it), within the RPM cap of 20.
  // Not 10 together — on big/many requests the provider blocks with 429.
  // All free batches concurrent; paid fallback also in the same slot.
  analysisConcurrency: 5,
}

export function isJdPaidFallbackEnabled() {
  const raw = String(process.env.JD_PAID_FALLBACK_ENABLED ?? '').trim().toLowerCase()
  if (!raw) return true
  return !['0', 'false', 'no', 'off'].includes(raw)
}

export function assertFreeModel(model) {
  if (!String(model || '').endsWith(':free')) {
    throw new Error(`HARDCORE RULE violation: paid model "${model}" will never run in the background lane.`)
  }
  return model
}
JD_PIPELINE_CONFIG.backgroundFreeChain.forEach(assertFreeModel)

// In-flight guard: one scrape per bucket; a duplicate trigger will join it.
export const inFlightBucketFill = (globalThis.__inFlightBucketFill ||= new Map())

/**
 * Upload-time trigger. Bucket state is injectable (mock in tests).
 * @returns {Promise<{ready:boolean, started:boolean, bucketKey:string, analysedCount:number, promise?:Promise}>}
 */
export async function ensureBucketOnUpload({ bucketKey, getAnalysedCount, startFill }) {
  const analysedCount = Number(await getAnalysedCount(bucketKey)) || 0
  if (analysedCount >= JD_PIPELINE_CONFIG.thinThreshold) {
    return { ready: true, started: false, bucketKey, analysedCount }
  }
  if (inFlightBucketFill.has(bucketKey)) {
    return { ready: false, started: false, joined: true, bucketKey, analysedCount, promise: inFlightBucketFill.get(bucketKey) }
  }
  const promise = Promise.resolve()
    .then(() => startFill(bucketKey))
    .finally(() => inFlightBucketFill.delete(bucketKey))
  inFlightBucketFill.set(bucketKey, promise)
  promise.catch(() => {}) // the caller will get notice; no unhandled crash
  return { ready: false, started: true, bucketKey, analysedCount, promise }
}

/**
 * One scrape (100) + batch-10 streaming analysis queue (Aditya refinement
 * 26 Dec 2026 IST 22:58): JDs keep arriving in batches and go to the LLM as they arrive,
 * fully async. Verified batch size is 10 (skills correct 99.5%,
 * invented 0.2% — the best; batch 5 at 97.3%, batch 20 at 98.2%).
 * All JDs free primary batch 10; paid only as free-chain-fail fallback.
 * All external work is injectable — tests with mocks, production with Apify/LLM.
 *
 * scrapeStream(onItems): one Apify call; onItems(cumulativeItems) on every poll.
 * prepareJds(items): valid JD list after map+filter+dedupe.
 * analyzeFreeBatch(jds): free primary, batch <=10, throws on free chain fail.
 * analyzePaidFallbackBatch(jds): paid GPT-OSS, ONLY on free chain fail.
 * Old names (analyzeBackgroundBatch/analyzeFastBatch) run as aliases
 * — the fast one is now paid FALLBACK, never primary.
 * onAnalysed(snapshot): analysed-so-far after every batch (for matching).
 */
export async function runBucketFill({
  bucketKey,
  scrapeStream,
  prepareJds = (items) => items,
  analyzeFreeBatch,
  analyzePaidFallbackBatch,
  analyzeFastBatch,        // deprecated alias -> paid fallback
  analyzeBackgroundBatch,  // deprecated alias -> free primary
  onAnalysed = () => {},
  config = JD_PIPELINE_CONFIG,
}) {
  const seenKeys = new Set()
  const pending = []        // arrived from scrape, ready for the analysis queue
  const freeBatchFn = analyzeFreeBatch || analyzeBackgroundBatch
  const paidFallbackFn = analyzePaidFallbackBatch || analyzeFastBatch || null
  let backgroundError = null
  let paidFallbackError = null
  let paidFallbackCount = 0
  let freeFailureCount = 0
  const adminFlags = []
  const batchLog = []
  // Concurrency pool: 5 batches together, order preserved — every batch's
  // result in its own slot; the analysed list always in actual JD order.
  const concurrency = Math.max(1, config.analysisConcurrency || 5)
  const batchResults = []   // slot = batch number, value = analysed jobs or null
  const tasks = []
  let running = 0
  const waiters = []
  const acquire = () => running < concurrency
    ? (running++, Promise.resolve())
    : new Promise((resolve) => waiters.push(resolve))
  const release = () => {
    const next = waiters.shift()
    if (next) next() // slot straight to the next one; running stays the same
    else running--
  }
  const analysedSoFar = () => batchResults.flatMap((jobs) => jobs || [])
  const snapshot = () => {
    const analysedJobs = analysedSoFar()
    return {
      bucketKey,
      analysedCount: analysedJobs.length,
      analysedJobs,
      readyForMatching: analysedJobs.length >= (config.matchingReadyCount || 35),
    }
  }
  // TeamF 28 Dec: tracking-param/www/http variant ek hi JD hai;
  // title::company::location fallback taaki alag sheher ki opening bache.
  const keyOf = (jd) => {
    const url = String(jd?.url || jd?.jobUrl || jd?.sourceUrl || '').trim().toLowerCase()
      .replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[?#]/)[0].replace(/\/+$/, '')
    if (url) return `url:${url}`
    const id = String(jd?.sourceJobId || jd?.id || '').trim().toLowerCase()
    if (id) return `id:${id}`
    return `tc:${String(jd?.title || '').toLowerCase()}::${String(jd?.company || '').toLowerCase()}::${String(jd?.location || '').toLowerCase()}`
  }

  const enqueueBatch = (batch) => {
    batchLog.push({ lane: 'free_primary', size: batch.length })
    const slot = batchResults.length
    batchResults.push(null)
    tasks.push((async () => {
      await acquire()
      try {
        // Free primary always first. If one batch fails, the rest do not stop.
        try {
          const result = await freeBatchFn(batch)
          batchResults[slot] = result?.analysedJobs || batch
        } catch (freeErr) {
          freeFailureCount++
          const paidAllowed = Object.prototype.hasOwnProperty.call(config, 'paidFallbackEnabled')
            && config !== JD_PIPELINE_CONFIG
            ? config.paidFallbackEnabled === true
            : isJdPaidFallbackEnabled()
          if (!paidFallbackFn || !paidAllowed) {
            // Only reachable if the kill switch JD_PAID_FALLBACK_ENABLED=false
            // or unset (fail-closed).
            adminFlags.push({ kind: 'jd_free_analysis_failed', severity: 'review', bucketKey,
              reason: freeErr.message,
              action: 'JD free chain failed and paid fallback is disabled by env kill switch (false or unset). The bucket is on analysed-so-far.' })
            console.warn(`[JdBucketPipeline] FREE FAIL STOP (${bucketKey}): ${freeErr.message}. Paid fallback disabled by env — flag set, batch stopped.`)
            throw freeErr
          }
          // PAID FALLBACK: all of the free chain failed, only then paid. Visible log certain.
          paidFallbackCount++
          const fallbackEntry = {
            lane: 'paid_fallback',
            bucketKey,
            size: batch.length,
            reason: freeErr.message,
            failedFreeModels: [...(config.backgroundFreeChain || JD_PIPELINE_CONFIG.backgroundFreeChain)],
            selectedPaidModel: config.paidFallbackModel || 'openai/gpt-oss-120b',
            provider: 'openrouter',
          }
          batchLog.push(fallbackEntry)
          console.warn(`[JdBucketPipeline] PAID FALLBACK ${JSON.stringify(fallbackEntry)}`)
          const result = await paidFallbackFn(batch)
          batchResults[slot] = result?.analysedJobs || batch
        }
        onAnalysed(snapshot())
      } catch (err) {
        if (paidFallbackCount > 0 && /paid/i.test(err.message || '')) paidFallbackError = paidFallbackError || err
        backgroundError = backgroundError || err
        console.warn(`[JdBucketPipeline] Batch fail (${bucketKey}): ${err.message}. Analysed-so-far will be kept.`)
      } finally {
        release()
      }
    })())
  }

  const ingest = (validJds, { final = false } = {}) => {
    const ingestCap = config.scrapeRequestCount || ((config.scrapeTarget || 100) + (config.scrapeExtra || 0))
    for (const jd of validJds.slice(0, ingestCap)) {
      const k = keyOf(jd)
      if (!seenKeys.has(k)) { seenKeys.add(k); pending.push(jd) }
    }
    // Into the free queue as soon as a batch of 10 completes; on final, all the rest.
    for (;;) {
      if (pending.length >= config.backgroundBatchSize) {
        enqueueBatch(pending.splice(0, config.backgroundBatchSize))
      } else if (final && pending.length > 0) {
        enqueueBatch(pending.splice(0, pending.length))
      } else break
    }
  }

  const finalItems = await scrapeStream((cumulative) => ingest(prepareJds(cumulative || [])))
  ingest(prepareJds(finalItems || []), { final: true })
  await Promise.all(tasks)
  const analysed = analysedSoFar()

  return {
    bucketKey,
    scrapedCount: seenKeys.size,
    analysedCount: analysed.length,
    analysedJobs: analysed,
    batchLog,
    backgroundComplete: !backgroundError && analysed.length >= seenKeys.size,
    backgroundError: backgroundError ? backgroundError.message : null,
    paidFallbackCount,
    paidFallbackEnabled: config.paidFallbackEnabled === true,
    freeFailureCount,
    adminFlags,
    paidFallbackError: paidFallbackError ? paidFallbackError.message : null,
    fastError: paidFallbackError ? paidFallbackError.message : null, // deprecated alias
  }
}

/**
 * Purity weight (Aditya 26 Dec 2026 23:08): weight based on how many specialization keywords
 * are found in the JD title+description.
 * - half or more keywords found = onSpec (1.0)
 * - some found = partial (0.5)
 * - not even one = offSpec (0.25) — the JD is still in the count, weight lower.
 * An Angular-only JD in a full-stack (React/Spring/Java) bucket will fall partial/offSpec,
 * one with both React+Angular onSpec — the dynamic demand weight will stay.
 */
export function purityWeightFor(jd, specializationKeywords = [], config = JD_PIPELINE_CONFIG) {
  const keywords = (specializationKeywords || []).map((k) => String(k).toLowerCase()).filter(Boolean)
  if (!keywords.length) return config.purityWeights.onSpec
  const text = `${jd?.title || jd?.jobTitle || ''}\n${jd?.description || jd?.jobDescription || jd?.normalizedDescription || ''}`.toLowerCase()
  const hits = keywords.filter((k) => text.includes(k)).length
  if (hits * 2 >= keywords.length) return config.purityWeights.onSpec
  if (hits > 0) return config.purityWeights.partial
  return config.purityWeights.offSpec
}

export function withPurityWeights(jobs = [], specializationKeywords = [], config = JD_PIPELINE_CONFIG) {
  return jobs.map((jd) => ({ ...jd, purityWeight: purityWeightFor(jd, specializationKeywords, config) }))
}

/** Bucket purity: the onSpec JD share (0-1). The probe decision happens on this. */
export function bucketPurity(jobs = [], specializationKeywords = [], config = JD_PIPELINE_CONFIG) {
  if (!jobs.length) return 0
  const onSpec = jobs.filter((jd) => purityWeightFor(jd, specializationKeywords, config) >= config.purityWeights.onSpec).length
  return onSpec / jobs.length
}

/**
 * Two separate states (Aditya 26 Dec 2026 23:06-23:08):
 * - user_facing (bucket zero/thin, user waiting): NO probe at all,
 *   straight to one 100 call. The purity game is in the matching weight.
 * - background_refresh (no user standing there): first a 20 JD probe, purity
 *   check; if right, the big call; if wrong, change the filter and probe again —
 *   the loss is only the money for 20 JDs; time is free.
 */
export function planBucketFill({ mode = 'user_facing' } = {}, config = JD_PIPELINE_CONFIG) {
  if (mode === 'background_refresh') {
    return { mode, probe: true, probeCount: config.probeCount, scrapeTarget: config.scrapeTarget, scrapeRequestCount: config.scrapeRequestCount || 110 }
  }
  return { mode: 'user_facing', probe: false, probeCount: 0, scrapeTarget: config.scrapeTarget, scrapeRequestCount: config.scrapeRequestCount || 110 }
}

/**
 * Background refresh probe flow. All external work injectable (tests with mocks).
 * probeScrape(count) -> JD list; fullScrape() -> full fill result.
 * Running this function in user-facing mode is itself a mistake — it will throw.
 */
export async function runBackgroundRefreshWithProbe({
  mode = 'background_refresh',
  specializationKeywords = [],
  probeScrape,
  fullScrape,
  config = JD_PIPELINE_CONFIG,
}) {
  const plan = planBucketFill({ mode }, config)
  if (!plan.probe) {
    throw new Error('A probe never runs in front of the user — in user_facing run the straight 100 call.')
  }
  const probeJds = (await probeScrape(plan.probeCount)) || []
  const purity = bucketPurity(probeJds, specializationKeywords, config)
  if (purity < config.probeMinPurity) {
    return { probed: true, probeCount: probeJds.length, purity, proceed: false, reason: 'filter_badlo_probe_dobara' }
  }
  const fill = await fullScrape()
  return { probed: true, probeCount: probeJds.length, purity, proceed: true, fill }
}

/** For matching: use however many were analysed. Under 35 = not ready.
 *  Purity weight along: effectiveSampleSize = sum of weights. */
export function matchingSample(analysedJobs = [], config = JD_PIPELINE_CONFIG) {
  const effectiveSampleSize = analysedJobs.reduce(
    (sum, jd) => sum + (Number.isFinite(jd?.purityWeight) ? jd.purityWeight : 1), 0)
  return {
    ready: analysedJobs.length >= (config.matchingReadyCount || 35),
    sampleSize: analysedJobs.length,
    effectiveSampleSize: Math.round(effectiveSampleSize * 100) / 100,
    jobs: analysedJobs,
  }
}

/**
 * Weighted skill frequency: every JD's contribution equals its purityWeight.
 * Skills from off-spec JDs will come into matching with lower weight.
 * @returns {Map<string,{name:string,weightedCount:number,count:number,weightedPercentage:number}>}
 */
export function weightedSkillFrequencies(analysedJobs = []) {
  const totalWeight = analysedJobs.reduce(
    (sum, jd) => sum + (Number.isFinite(jd?.purityWeight) ? jd.purityWeight : 1), 0) || 1
  const map = new Map()
  for (const jd of analysedJobs) {
    const w = Number.isFinite(jd?.purityWeight) ? jd.purityWeight : 1
    for (const skill of new Set((jd.skills || []).map((s) => String(s).trim()).filter(Boolean))) {
      const key = skill.toLowerCase()
      if (!map.has(key)) map.set(key, { name: skill, weightedCount: 0, count: 0, weightedPercentage: 0 })
      const entry = map.get(key)
      entry.weightedCount += w
      entry.count += 1
    }
  }
  for (const entry of map.values()) {
    entry.weightedCount = Math.round(entry.weightedCount * 100) / 100
    entry.weightedPercentage = Math.round((entry.weightedCount / totalWeight) * 1000) / 10
  }
  return map
}

export default {
  JD_PIPELINE_CONFIG, assertFreeModel, ensureBucketOnUpload, runBucketFill, matchingSample,
  purityWeightFor, withPurityWeights, bucketPurity, planBucketFill,
  runBackgroundRefreshWithProbe, weightedSkillFrequencies,
}
