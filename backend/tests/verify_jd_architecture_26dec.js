/**
 * JD Architecture tod-phod — 26 Dec 2026. MOCK ONLY, zero paid:
 * koi Apify/OpenRouter call nahi chalti, sab injected mock hai.
 */
import { JD_PIPELINE_CONFIG, assertFreeModel, ensureBucketOnUpload, runBucketFill, matchingSample, purityWeightFor, withPurityWeights, bucketPurity, planBucketFill, runBackgroundRefreshWithProbe, weightedSkillFrequencies } from '../jobs/marketJd/jdBucketPipeline.js'

let pass = 0, fail = 0
const check = (name, cond) => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name}`) }
const jd = (i) => ({ title: `Full Stack Developer ${i}`, company: `Co${i}`, url: `https://x/${i}`, description: 'x'.repeat(200) })

// 1. Config pakka
check('scrape target 100', JD_PIPELINE_CONFIG.scrapeTarget === 100)
check('paid primary lane 0, matching ready 35 (27 Dec 00:45)', JD_PIPELINE_CONFIG.fastLaneCount === 0 && JD_PIPELINE_CONFIG.matchingReadyCount === 35)
check('batch 10 verified', JD_PIPELINE_CONFIG.analysisBatchSize === 10 && JD_PIPELINE_CONFIG.backgroundBatchSize === 10)
check('free chain order Nemotron->Particle->Lightning',
  JD_PIPELINE_CONFIG.backgroundFreeChain.join() === 'nvidia/nemotron-3.5-super-vl:free,particle-ai/particle-1:free,nvidia/nemotron-3.5-lightning:free')
check('paid model background mein block', (() => { try { assertFreeModel('google/gemini-2.5-flash-lite'); return false } catch { return true } })())
// TeamF 28 Dec: Aditya 27 Dec shaam rule — paid fallback default ON,
// sirf poori free chain fail hone par; kill switch env se band.
check('paid fallback default ON, sirf all-free-fail par (27 Dec shaam rule)',
  JD_PIPELINE_CONFIG.paidFallbackModel === 'openai/gpt-oss-120b' && JD_PIPELINE_CONFIG.paidFallbackEnabled === true)

// 2. Upload trigger: thin bucket par scraper turant, duplicate join, bhara bucket ready
{
  let starts = 0
  const startFill = async () => { starts++; await new Promise(r => setTimeout(r, 30)); return {} }
  const a = await ensureBucketOnUpload({ bucketKey: 'fs::6-8', getAnalysedCount: async () => 0, startFill })
  const b = await ensureBucketOnUpload({ bucketKey: 'fs::6-8', getAnalysedCount: async () => 0, startFill })
  check('upload par thin bucket scrape trigger', a.started === true)
  check('duplicate trigger join, doosra scrape nahi', b.joined === true)
  await a.promise
  check('scrape sirf ek baar chala', starts === 1)
  const c = await ensureBucketOnUpload({ bucketKey: 'fs::6-8', getAnalysedCount: async () => 64, startFill })
  check('bhara bucket (>=35) ready, scrape nahi', c.ready === true && c.started === false && starts === 1)
}

// 3. Streaming batch-10 queue: 35 se pehle analysis shuru, lane hisaab, duplicate guard
{
  const events = []
  const scrapeStream = async (onItems) => {
    const all = []
    for (let n = 10; n <= 100; n += 10) {
      all.push(...Array.from({ length: 10 }, (_, i) => jd(n - 10 + i)))
      onItems([...all, jd(0), jd(1)]) // duplicate ghusao tod-phod ke liye
      events.push(`scrape:${n}`)
      await new Promise(r => setTimeout(r, 5))
    }
    return all
  }
  const fill = await runBucketFill({
    bucketKey: 'fs::6-8', scrapeStream,
    analyzePaidFallbackBatch: async (batch) => { events.push(`paid:${batch.length}`); return { analysedJobs: batch } },
    analyzeFreeBatch: async (batch) => { events.push(`free:${batch.length}`); return { analysedJobs: batch } },
  })
  check('analysed 100% (100 JD)', fill.analysedCount === 100)
  check('duplicate guard: scraped unique 100', fill.scrapedCount === 100)
  check('batch log saare free_primary 10x10, paid 0%',
    JSON.stringify(fill.batchLog.map(b => `${b.lane}:${b.size}`)) ===
    JSON.stringify(Array(10).fill('free_primary:10')) && fill.paidFallbackCount === 0)
  check('analysis scrape complete se pehle shuru (async)',
    events.indexOf('free:10') < events.indexOf('scrape:100'))
  check('matching analysed count 100 ready', matchingSample(fill.analysedJobs).ready && matchingSample(fill.analysedJobs).sampleSize === 100)
}

// 4. Free fail = paid fallback (27 Dec shaam); kill switch par ruk jao + flag
{
  let freeCalls = 0
  const fill = await runBucketFill({
    bucketKey: 'fs::6-8',
    scrapeStream: async (onItems) => { const all = Array.from({ length: 100 }, (_, i) => jd(i)); onItems(all); return all },
    analyzePaidFallbackBatch: async (batch) => ({ analysedJobs: batch }),
    analyzeFreeBatch: async () => { freeCalls++; throw new Error('429 upstream') },
  })
  // 27 Dec shaam rule: saare free fail -> paid fallback, candidate atke nahi.
  check('saare free fail par paid fallback, analysed 100%', fill.analysedCount === 100 && fill.paidFallbackCount === 10)
  check('saare 10 free batch pehle try hue', freeCalls === 10 && fill.freeFailureCount === 10)
  check('paid fallback batchLog mein visible (chup nahi)', fill.batchLog.filter((b) => b.lane === 'paid_fallback').length === 10)
  check('matching ready (paid fallback se sample pura)', matchingSample(fill.analysedJobs).ready === true)
  // Kill switch: paid band ho to free fail = stop + flag, paid 0%.
  const killed = await runBucketFill({
    bucketKey: 'fs::6-8',
    config: { ...JD_PIPELINE_CONFIG, paidFallbackEnabled: false },
    scrapeStream: async (onItems) => { const all = Array.from({ length: 20 }, (_, i) => jd(i)); onItems(all); return all },
    analyzePaidFallbackBatch: async (batch) => ({ analysedJobs: batch }),
    analyzeFreeBatch: async () => { throw new Error('429 upstream') },
  })
  check('kill switch par paid call 0%, flag laga, error report', killed.paidFallbackCount === 0 && killed.adminFlags.length === 2 && Boolean(killed.backgroundError))
}

// 5. Kam JD mili (20) — honest sample, matching taiyaar nahi
{
  const fill = await runBucketFill({
    bucketKey: 'fs::6-8',
    scrapeStream: async (onItems) => { const all = Array.from({ length: 20 }, (_, i) => jd(i)); onItems(all); return all },
    analyzePaidFallbackBatch: async (batch) => ({ analysedJobs: batch }),
    analyzeFreeBatch: async (batch) => ({ analysedJobs: batch }),
  })
  check('20 JD analysed 20', fill.analysedCount === 20)
  check('matching 20 par ready nahi (35 minimum)', matchingSample(fill.analysedJobs).ready === false)
}

// 6. Purity wazan: specialization zyada, off-spec kam
{
  const kw = ['react', 'spring', 'java', 'full stack']
  const onSpec = { title: 'Full Stack Developer', description: 'React Spring Java full stack role' }
  const angularOnly = { title: 'Angular Developer', description: 'Angular TypeScript frontend only' }
  const partial = { title: 'Java Developer', description: 'Java backend APIs' }
  check('on-spec JD wazan 1.0', purityWeightFor(onSpec, kw) === 1.0)
  check('Angular-only JD wazan kam (0.25)', purityWeightFor(angularOnly, kw) === 0.25)
  check('partial JD wazan 0.5', purityWeightFor(partial, kw) === 0.5)
  const weighted = withPurityWeights([onSpec, angularOnly], kw)
  check('matching effective sample wazan se kam', matchingSample(weighted).effectiveSampleSize === 1.25)
  const freq = weightedSkillFrequencies([
    { skills: ['React'], purityWeight: 1.0 },
    { skills: ['Angular'], purityWeight: 0.25 },
  ])
  // Bina wazan dono 50%; wazan se Angular 20%, React 80%.
  check('off-spec skill weighted % kam (20% vs bina wazan 50%)',
    freq.get('angular').weightedPercentage === 20 && freq.get('react').weightedPercentage === 80)
  check('bucket purity hisaab', bucketPurity([onSpec, angularOnly], kw) === 0.5)
}

// 7. Probe: user-facing par kabhi nahi, background refresh mein pehle 20
{
  check('user_facing probe nahi', planBucketFill({ mode: 'user_facing' }).probe === false)
  check('background_refresh probe 20', planBucketFill({ mode: 'background_refresh' }).probe === true
    && planBucketFill({ mode: 'background_refresh' }).probeCount === 20)
  let threw = false
  try {
    await runBackgroundRefreshWithProbe({ mode: 'user_facing', probeScrape: async () => [], fullScrape: async () => ({}) })
  } catch { threw = true }
  check('probe user-facing par throw (kabhi nahi lagta)', threw)
  const kw = ['react', 'spring', 'java', 'full stack']
  const bad = await runBackgroundRefreshWithProbe({
    mode: 'background_refresh', specializationKeywords: kw,
    probeScrape: async (n) => Array.from({ length: n }, () => ({ title: 'Angular Dev', description: 'Angular only' })),
    fullScrape: async () => { throw new Error('badi call nahi chalni chahiye thi') },
  })
  check('probe purity kam = badi call nahi, filter badlo', bad.proceed === false && bad.purity === 0)
  const good = await runBackgroundRefreshWithProbe({
    mode: 'background_refresh', specializationKeywords: kw,
    probeScrape: async (n) => Array.from({ length: n }, () => ({ title: 'Full Stack', description: 'React Spring Java full stack' })),
    fullScrape: async () => ({ analysedCount: 100 }),
  })
  check('probe purity sahi = badi call chali', good.proceed === true && good.purity === 1)
}

console.log(`\n${pass}/${pass + fail} pass = ${Math.round(pass / (pass + fail) * 100)}%`)
process.exit(fail ? 1 : 0)
