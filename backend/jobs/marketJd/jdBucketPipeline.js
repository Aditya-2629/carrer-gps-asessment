/**
 * JD Bucket Pipeline — Aditya architecture 26 Dec 2026 IST 22:54-22:56
 *
 * 1. Resume upload par bucket check; khaali/thin (<35 analysed) hai to scraper
 *    turant chale, user ke question time mein parallel.
 * 2. Scrape EK hi baar, poori 100 JD ek call mein.
 *    (Do baar 50-50 chalane se 72% duplicate aaya tha — proof 26 Dec.)
 * 3. Saari JD free lane primary (Aditya faisla 27 Dec 2026 IST 00:45:
 *    30 JD/minute par satisfied tha, free se 72-73 JD/minute aa raha hai).
 *    Batch bante hi analysis turant, Apify complete ka wait nahi.
 * 4. Paid GPT-OSS sirf fallback — free chain ke saare model fail ho
 *    jayein tabhi, visible/logged. Paid primary kabhi nahi.
 * 5. Matching/report jitni JD analyse ho chuki hain un par ho
 *    (35 minimum, zyada taiyaar to zyada).
 * 6. Free chain fail = paid fallback ek batch ke liye, log pakka.
 *    Paid bhi fail = analysed-so-far rakho, error report karo.
 */

export const JD_PIPELINE_CONFIG = {
  scrapeTarget: 100,          // bucket target 100 JD
  scrapeExtra: 10,            // duplicate/filter ke liye 10 extra mangao (Aditya 26 Dec)
  scrapeRequestCount: 110,    // ek call mein 100+10=110; 75 wala cap hata diya (27 Dec 2026 IST)
  matchingReadyCount: 35,     // matching taiyaar hone ka minimum analysed (paid lane nahi hai)
  fastLaneCount: 0,           // DEPRECATED: paid primary lane hata di (27 Dec 00:45), hamesha 0
  thinThreshold: 35,          // bucket mein 35 se kam analysed = thin, scrape trigger
  backgroundBatchSize: 10,    // batch 10 verified sabse best: skills sahi 99.5%, invented 0.2% (batch 5: 97.3%, batch 20: 98.2%)
  analysisBatchSize: 10,      // dono lane batch 10, aate-aate queue mein
  // Paid fallback DEFAULT BAND (Aditya free-only rule, Point 9 faisla
  // 27 Dec 2026 IST): free chain fail ho to STOP + flag, paid chup-chaap
  // kabhi nahi. Sirf explicit opt-in par chalega: config mein
  // paidFallbackEnabled:true jaan-boojh kar, ya env
  // JD_PAID_FALLBACK_ENABLED=true (Aditya ki fresh approval ke baad hi).
  paidFallbackModel: process.env.JD_PAID_FALLBACK_MODEL || 'openai/gpt-oss-120b',
  paidFallbackEnabled: ['1','true','yes','on'].includes(String(process.env.JD_PAID_FALLBACK_ENABLED || '').trim().toLowerCase()),
  // Probe (Aditya 26 Dec 2026 23:03-23:08): sirf background refresh mein
  // pehle 20 JD purity check, phir badi call. User ke saamne (bucket zero,
  // user wait kar raha) probe BILKUL nahi — seedha 100 wali call, user ka
  // time Apify ke paise se mehenga hai.
  probeCount: 20,
  probeMinPurity: 0.5, // specialization JD 50% se kam = filter badlo, probe dobara
  // Purity wazan matching mein: specialization wali JD zyada wazan,
  // off-spec kam — galat filter aaye to bhi report sahi rahe.
  purityWeights: { onSpec: 1.0, partial: 0.5, offSpec: 0.25 },
  // Free chain primary — order pakka hai. Paid iske baad sirf fallback.
  backgroundFreeChain: [
    'nvidia/nemotron-3.5-super-vl:free',
    'particle-ai/particle-1:free',
    'nvidia/nemotron-3.5-lightning:free',
  ],
  // Reasoning BAND pakka (Aditya faisla 26 Dec 2026 23:24): batch 10
  // reasoning-band par skills sahi 99.5% already best hai, reasoning-on
  // sirf dheema karta hai (batch 10 par 95-171s measured, reasoning-band
  // par 30-40s). Reasoning-on quality mode hata diya.
  backgroundReasoning: { effort: 'none', exclude: true },
  backgroundMaxTokens: 8192,
  backgroundTimeoutMs: 120000,
  // Concurrency (Aditya 27 Dec 2026 IST 00:19-00:29): batch 10 ki calls
  // ek ke baad ek nahi, 5 batch EK SAATH. 5 batch = 5 request hi hain
  // (har batch ek request, 10 JD uske andar), RPM cap 20 ke andar hai.
  // 10 ek saath nahi — badi/zyada request par provider 429 rok deta hai.
  // Saare free batch concurrent; paid fallback bhi usi slot mein.
  analysisConcurrency: 5,
}

export function assertFreeModel(model) {
  if (!String(model || '').endsWith(':free')) {
    throw new Error(`HARDCORE RULE violation: background lane mein paid model "${model}" kabhi nahi chalega.`)
  }
  return model
}
JD_PIPELINE_CONFIG.backgroundFreeChain.forEach(assertFreeModel)

// In-flight guard: ek bucket ka ek hi scrape, duplicate trigger join karega.
export const inFlightBucketFill = (globalThis.__inFlightBucketFill ||= new Map())

/**
 * Upload-time trigger. Bucket state injectable hai (test mein mock).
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
  promise.catch(() => {}) // caller ko notice milega, unhandled crash nahi
  return { ready: false, started: true, bucketKey, analysedCount, promise }
}

/**
 * Ek scrape (100) + batch-10 streaming analysis queue (Aditya refinement
 * 26 Dec 2026 IST 22:58): JD batch mein aati jayein aur aate-aate hi LLM ko
 * bhejte jao, bilkul async. Verified batch size 10 hai (skills sahi 99.5%,
 * invented 0.2% — sabse best; batch 5 par 97.3%, batch 20 par 98.2%).
 * Saari JD free primary batch 10; paid sirf free-chain-fail fallback.
 * Sab bahari kaam injectable hai — test mock se, production Apify/LLM se.
 *
 * scrapeStream(onItems): ek hi Apify call; onItems(cumulativeItems) har poll par.
 * prepareJds(items): map+filter+dedupe karke valid JD list.
 * analyzeFreeBatch(jds): free primary, batch <=10, free chain fail par throw.
 * analyzePaidFallbackBatch(jds): paid GPT-OSS, SIRF free chain fail par.
 * Purane naam (analyzeBackgroundBatch/analyzeFastBatch) alias ke roop mein
 * chalte hain — fast wala ab paid FALLBACK hai, primary kabhi nahi.
 * onAnalysed(snapshot): har batch ke baad analysed-so-far (matching ke liye).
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
  const pending = []        // scrape se aayi, analysis queue ke liye taiyaar
  const freeBatchFn = analyzeFreeBatch || analyzeBackgroundBatch
  const paidFallbackFn = analyzePaidFallbackBatch || analyzeFastBatch || null
  let backgroundError = null
  let paidFallbackError = null
  let paidFallbackCount = 0
  let freeFailureCount = 0
  const adminFlags = []
  const batchLog = []
  // Concurrency pool: 5 batch ek saath, order preserve — har batch ka
  // result uske apne slot mein, analysed list hamesha asal JD order mein.
  const concurrency = Math.max(1, config.analysisConcurrency || 5)
  const batchResults = []   // slot = batch number, value = analysed jobs ya null
  const tasks = []
  let running = 0
  const waiters = []
  const acquire = () => running < concurrency
    ? (running++, Promise.resolve())
    : new Promise((resolve) => waiters.push(resolve))
  const release = () => {
    const next = waiters.shift()
    if (next) next() // slot seedha agle ko, running wahi rehta hai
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
  const keyOf = (jd) => String(jd?.url || jd?.jobUrl || jd?.sourceJobId || jd?.id || `${jd?.title || ''}::${jd?.company || ''}`).toLowerCase()

  const enqueueBatch = (batch) => {
    batchLog.push({ lane: 'free_primary', size: batch.length })
    const slot = batchResults.length
    batchResults.push(null)
    tasks.push((async () => {
      await acquire()
      try {
        // Free primary hamesha pehle. Ek batch fail ho to baaki nahi rukte.
        try {
          const result = await freeBatchFn(batch)
          batchResults[slot] = result?.analysedJobs || batch
        } catch (freeErr) {
          freeFailureCount++
          if (!paidFallbackFn || config.paidFallbackEnabled !== true) {
            // Free fail = stop + flag (free-only rule). Paid silent kabhi nahi.
            adminFlags.push({ kind: 'jd_free_analysis_failed', severity: 'review', bucketKey,
              reason: freeErr.message,
              action: 'JD free chain fail hui; paid fallback band hai (free-only rule). Bucket analysed-so-far par hai; free model wapas aane par refresh karo ya Aditya se paid approval lo.' })
            console.warn(`[JdBucketPipeline] FREE FAIL STOP (${bucketKey}): ${freeErr.message}. Paid fallback band hai — flag laga, batch ruka.`)
            throw freeErr
          }
          // PAID FALLBACK: free chain saare fail, tabhi paid. Visible log pakka.
          paidFallbackCount++
          batchLog.push({ lane: 'paid_fallback', size: batch.length, reason: freeErr.message })
          console.warn(`[JdBucketPipeline] PAID FALLBACK (${bucketKey}): free chain fail (${freeErr.message}), paid GPT-OSS fallback batch ${batch.length} JD. Paid primary kabhi nahi.`)
          const result = await paidFallbackFn(batch)
          batchResults[slot] = result?.analysedJobs || batch
        }
        onAnalysed(snapshot())
      } catch (err) {
        if (paidFallbackCount > 0 && /paid/i.test(err.message || '')) paidFallbackError = paidFallbackError || err
        backgroundError = backgroundError || err
        console.warn(`[JdBucketPipeline] Batch fail (${bucketKey}): ${err.message}. Analysed-so-far bacha rahega.`)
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
    // Batch 10 poora hote hi free queue mein; final par bachi hui sab.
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
 * Purity wazan (Aditya 26 Dec 2026 23:08): specialization keywords JD ke
 * title+description mein kitne mile, us par wazan.
 * - aadhe ya zyada keywords mile = onSpec (1.0)
 * - kuch mile = partial (0.5)
 * - ek bhi nahi = offSpec (0.25) — JD phir bhi ginti mein hai, wazan kam.
 * Angular-only JD full-stack (React/Spring/Java) bucket mein partial/offSpec
 * padegi, React+Angular dono wali onSpec — dynamic demand ka wazan bana rahega.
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

/** Bucket purity: onSpec JD ka hissa (0-1). Probe faisla isi par hota hai. */
export function bucketPurity(jobs = [], specializationKeywords = [], config = JD_PIPELINE_CONFIG) {
  if (!jobs.length) return 0
  const onSpec = jobs.filter((jd) => purityWeightFor(jd, specializationKeywords, config) >= config.purityWeights.onSpec).length
  return onSpec / jobs.length
}

/**
 * Do haalat alag-alag (Aditya 26 Dec 2026 23:06-23:08):
 * - user_facing (bucket zero/thin, user wait kar raha): probe BILKUL nahi,
 *   seedha ek 100 wali call. Purity ka khel matching ke wazan mein.
 * - background_refresh (koi user nahi khada): pehle 20 JD probe, purity
 *   check, sahi to badi call; galat to filter badal ke probe dobara —
 *   nuksaan sirf 20 JD ka paisa, time free hai.
 */
export function planBucketFill({ mode = 'user_facing' } = {}, config = JD_PIPELINE_CONFIG) {
  if (mode === 'background_refresh') {
    return { mode, probe: true, probeCount: config.probeCount, scrapeTarget: config.scrapeTarget, scrapeRequestCount: config.scrapeRequestCount || 110 }
  }
  return { mode: 'user_facing', probe: false, probeCount: 0, scrapeTarget: config.scrapeTarget, scrapeRequestCount: config.scrapeRequestCount || 110 }
}

/**
 * Background refresh probe flow. Sab bahari kaam injectable (test mock se).
 * probeScrape(count) -> JD list; fullScrape() -> poora fill result.
 * User-facing mode mein ye function chalana hi galti hai — throw karega.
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
    throw new Error('Probe user ke saamne kabhi nahi lagta — user_facing mein seedha 100 wali call chalao.')
  }
  const probeJds = (await probeScrape(plan.probeCount)) || []
  const purity = bucketPurity(probeJds, specializationKeywords, config)
  if (purity < config.probeMinPurity) {
    return { probed: true, probeCount: probeJds.length, purity, proceed: false, reason: 'filter_badlo_probe_dobara' }
  }
  const fill = await fullScrape()
  return { probed: true, probeCount: probeJds.length, purity, proceed: true, fill }
}

/** Matching ke liye: jitni analyse hui, utni use karo. 35 se kam = taiyaar nahi.
 *  Purity wazan saath: effectiveSampleSize = wazan ka jod. */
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
 * Weighted skill frequency: har JD ka yogdaan uske purityWeight ke barabar.
 * Off-spec JD ke skills matching mein kam wazan se aayenge.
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
