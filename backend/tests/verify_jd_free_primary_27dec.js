/**
 * JD Free-Primary tod-phod — 27 Dec 2026 IST 00:45. MOCK ONLY, zero paid:
 * Aditya faisla: saari JD free primary, paid GPT-OSS sirf fallback
 * (free chain saare fail tabhi, visible/logged), paid primary kabhi nahi.
 */
import { JD_PIPELINE_CONFIG, runBucketFill } from '../jobs/marketJd/jdBucketPipeline.js'

let pass = 0, fail = 0
const check = (name, cond) => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name}`) }
const jd = (i) => ({ title: `Dev ${i}`, company: `Co${i}`, url: `https://x/${i}`, description: 'x'.repeat(50) })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const scrapeAll = (n) => async (onItems) => {
  const all = Array.from({ length: n }, (_, i) => jd(i))
  onItems(all)
  return all
}

check('paid primary lane 0 (fastLaneCount=0)', JD_PIPELINE_CONFIG.fastLaneCount === 0)
check('paid fallback model GPT-OSS', JD_PIPELINE_CONFIG.paidFallbackModel === 'openai/gpt-oss-120b')
check('free chain sab :free, pehla Nemotron reasoning-band',
  JD_PIPELINE_CONFIG.backgroundFreeChain.every((m) => m.endsWith(':free'))
  && JD_PIPELINE_CONFIG.backgroundReasoning.effort === 'none')
check('batch 10, concurrency 5',
  JD_PIPELINE_CONFIG.analysisBatchSize === 10 && JD_PIPELINE_CONFIG.analysisConcurrency === 5)

// 1. Free success: paid call 0%, saare batch free_primary, concurrency 5, order.
{
  let paidCalls = 0, running = 0, maxRunning = 0
  const fill = await runBucketFill({
    bucketKey: 'de::3-5', scrapeStream: scrapeAll(100),
    analyzeFreeBatch: async (batch) => {
      running++; maxRunning = Math.max(maxRunning, running)
      await sleep(20); running--
      return { analysedJobs: batch }
    },
    analyzePaidFallbackBatch: async (batch) => { paidCalls++; return { analysedJobs: batch } },
  })
  check('free success par paid call 0%', paidCalls === 0 && fill.paidFallbackCount === 0)
  check('saare 10 batch free_primary', fill.batchLog.length === 10
    && fill.batchLog.every((b) => b.lane === 'free_primary' && b.size === 10))
  check(`concurrency max 5 (asal ${maxRunning})`, maxRunning === 5)
  check('analysed 100%, order preserve',
    fill.analysedCount === 100 && fill.analysedJobs.every((j, i) => j.url === `https://x/${i}`))
}

// 2. Free chain fail ek batch par: paid fallback sirf usi batch par, logged.
{
  let paidCalls = 0
  const warnings = []
  const origWarn = console.warn
  console.warn = (...a) => warnings.push(a.join(' '))
  const fill = await runBucketFill({
    bucketKey: 'de::3-5', scrapeStream: scrapeAll(100),
    config: { ...JD_PIPELINE_CONFIG, paidFallbackEnabled: true }, // explicit opt-in mechanics (Point 9: default band)
    analyzeFreeBatch: async (batch) => {
      if (batch[0].url === 'https://x/30') throw new Error('429 free chain saare fail')
      return { analysedJobs: batch }
    },
    analyzePaidFallbackBatch: async (batch) => { paidCalls++; return { analysedJobs: batch } },
  })
  console.warn = origWarn
  check('free fail par paid fallback chala (1 batch)', paidCalls === 1 && fill.paidFallbackCount === 1)
  check('paid fallback visible/logged', warnings.some((w) => /PAID FALLBACK/.test(w)))
  check('batchLog mein paid_fallback entry', fill.batchLog.some((b) => b.lane === 'paid_fallback'))
  check('analysed phir bhi 100%, order preserve',
    fill.analysedCount === 100 && fill.analysedJobs.every((j, i) => j.url === `https://x/${i}`))
}

// 3. Free + paid dono fail: batch gaya, baaki 90% bacha, error report.
{
  const fill = await runBucketFill({
    bucketKey: 'de::3-5', scrapeStream: scrapeAll(100),
    config: { ...JD_PIPELINE_CONFIG, paidFallbackEnabled: true }, // explicit opt-in mechanics
    analyzeFreeBatch: async (batch) => {
      if (batch[0].url === 'https://x/0') throw new Error('free chain fail')
      return { analysedJobs: batch }
    },
    analyzePaidFallbackBatch: async () => { throw new Error('paid fallback bhi fail') },
  })
  check('dono fail par baaki 90 JD analysed (90%)', fill.analysedCount === 90)
  check('error report hua', Boolean(fill.backgroundError))
}

// 4. Paid fallback band (enabled=false): free fail par paid 0%.
{
  let paidCalls = 0
  const fill = await runBucketFill({
    bucketKey: 'de::3-5', scrapeStream: scrapeAll(20),
    config: { ...JD_PIPELINE_CONFIG, paidFallbackEnabled: false },
    analyzeFreeBatch: async () => { throw new Error('free fail') },
    analyzePaidFallbackBatch: async (batch) => { paidCalls++; return { analysedJobs: batch } },
  })
  check('fallback band par paid call 0%', paidCalls === 0 && fill.analysedCount === 0)
}

// 5. Ulta completion order preserve (dheema pehla batch).
{
  const fill = await runBucketFill({
    bucketKey: 'de::3-5', scrapeStream: scrapeAll(50),
    analyzeFreeBatch: async (batch) => { await sleep(batch[0].url === 'https://x/0' ? 50 : 5); return { analysedJobs: batch } },
    analyzePaidFallbackBatch: async (batch) => ({ analysedJobs: batch }),
  })
  check('ulta completion par order 100% preserve',
    fill.analysedJobs.every((j, i) => j.url === `https://x/${i}`))
}

console.log(`\n${pass}/${pass + fail} pass = ${Math.round(pass / (pass + fail) * 100)}%`)
process.exit(fail ? 1 : 0)
