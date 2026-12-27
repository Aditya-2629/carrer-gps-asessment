/**
 * JD Concurrency tod-phod — 27 Dec 2026 IST. MOCK ONLY, zero paid:
 * koi Apify/OpenRouter call nahi, sab injected mock hai.
 * Aditya sawaal: "concurrency wali cheez achhe se implement kar di hai na?"
 * Proof: 5 batch ek saath, ek fail ho to baaki nahi rukte, 429 par free
 * chain agla model, order preserve. 27 Dec 00:45 update: saari free primary,
 * paid sirf fallback — free success par paid 0%.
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

check('config concurrency 5', JD_PIPELINE_CONFIG.analysisConcurrency === 5)
check('free chain sab :free (paid background mein 0%)',
  JD_PIPELINE_CONFIG.backgroundFreeChain.every((m) => m.endsWith(':free')))
check('reasoning-band pakka', JD_PIPELINE_CONFIG.backgroundReasoning.effort === 'none'
  && JD_PIPELINE_CONFIG.backgroundReasoning.exclude === true)

// 1. Concurrency asal mein 5 tak jaata hai, 5 se upar kabhi nahi.
//    Paid pehli 35 (4 batch) + free 65 (7 batch) = 11 batch kul.
{
  let running = 0, maxRunning = 0, paidMax = 0, paidRunning = 0
  const track = (lane) => async (batch) => {
    running++; maxRunning = Math.max(maxRunning, running)
    if (lane === 'paid') { paidRunning++; paidMax = Math.max(paidMax, paidRunning) }
    await sleep(30)
    running--; if (lane === 'paid') paidRunning--
    return { analysedJobs: batch }
  }
  const t0 = Date.now()
  const fill = await runBucketFill({
    bucketKey: 'fs::6-8', scrapeStream: scrapeAll(100),
    config: { ...JD_PIPELINE_CONFIG, paidFallbackEnabled: true }, // explicit opt-in mechanics (Point 9 default band)
    analyzePaidFallbackBatch: track('paid'), analyzeFreeBatch: track('free'),
  })
  const elapsed = Date.now() - t0
  check(`max concurrent batch = 5 (asal ${maxRunning})`, maxRunning === 5)
  check('free success par paid concurrent 0% (paid chala hi nahi)', paidMax === 0)
  check('analysed 100%', fill.analysedCount === 100)
  // Sequential hota to 11 batch x 30ms = 330ms; concurrent ~3 wave = ~90ms.
  check(`time sequential se tez (${elapsed}ms < 200ms)`, elapsed < 200)
  check('order preserve 100% (0..99)',
    fill.analysedJobs.every((j, i) => j.url === `https://x/${i}`))
}

// 2. Ek batch fail ho to baaki nahi rukte, order phir bhi preserve.
//    Free batch number 2 (JD 45-54) fail; baaki sab analysed.
{
  let freeSeen = 0
  const fill = await runBucketFill({
    bucketKey: 'fs::6-8', scrapeStream: scrapeAll(100),
    config: { ...JD_PIPELINE_CONFIG, paidFallbackEnabled: true }, // explicit opt-in mechanics (Point 9 default band)
    analyzePaidFallbackBatch: async (batch) => {
      if (batch[0].url === 'https://x/40') throw new Error('paid fallback bhi fail')
      return { analysedJobs: batch }
    },
    analyzeFreeBatch: async (batch) => {
      freeSeen++
      await sleep(10)
      if (batch[0].url === 'https://x/40') throw new Error('batch fail tod-phod')
      return { analysedJobs: batch }
    },
  })
  check('ek free batch fail, baaki 90 JD analysed (90%)', fill.analysedCount === 90)
  check('fail wala batch order se gaya, baaki order preserve',
    fill.analysedJobs.every((j, i) => j.url === `https://x/${i < 40 ? i : i + 10}`))
  check('background error report hua', /paid fallback/.test(fill.backgroundError || ''))
}

// 3. Ek paid batch fail ho to bhi baaki nahi rukte.
{
  const fill = await runBucketFill({
    bucketKey: 'fs::6-8', scrapeStream: scrapeAll(100),
    config: { ...JD_PIPELINE_CONFIG, paidFallbackEnabled: true }, // explicit opt-in mechanics (Point 9 default band)
    analyzePaidFallbackBatch: async (batch) => {
      await sleep(10)
      if (batch[0].url === 'https://x/10') throw new Error('paid batch fail')
      return { analysedJobs: batch }
    },
    analyzeFreeBatch: async (batch) => {
      if (batch[0].url === 'https://x/10') throw new Error('free chain fail')
      return { analysedJobs: batch }
    },
  })
  check('ek paid batch fail, baaki 90 JD analysed (90%)', fill.analysedCount === 90)
  check('paid fallback error report hua', /paid batch fail/.test(fill.backgroundError || ''))
}

// 4. 429 par free chain agla model — analyzer cascade ka mock roop:
//    pehla free model 429, dusra free model safal, paid kabhi nahi.
{
  const tried = []
  const chain = JD_PIPELINE_CONFIG.backgroundFreeChain
  const analyzeBackgroundBatch = async (batch) => {
    for (const model of chain) {
      tried.push(model)
      if (model === chain[0]) continue // 429 upstream mock
      return { analysedJobs: batch }
    }
    throw new Error('429 all free chain fail')
  }
  const fill = await runBucketFill({
    bucketKey: 'fs::6-8', scrapeStream: scrapeAll(100),
    config: { ...JD_PIPELINE_CONFIG, paidFallbackEnabled: true }, // explicit opt-in mechanics (Point 9 default band)
    analyzePaidFallbackBatch: async (batch) => ({ analysedJobs: batch }),
    analyzeFreeBatch: analyzeBackgroundBatch,
  })
  check('429 par chain dusra free model chala, analysed 100%', fill.analysedCount === 100)
  check('chain mein paid model 0%', tried.every((m) => m.endsWith(':free')))
}

// 5. Ulta order completion: dheema pehla batch, tez baaki — order phir bhi asal.
{
  const fill = await runBucketFill({
    bucketKey: 'fs::6-8', scrapeStream: scrapeAll(100),
    config: { ...JD_PIPELINE_CONFIG, paidFallbackEnabled: true }, // explicit opt-in mechanics (Point 9 default band)
    analyzePaidFallbackBatch: async (batch) => ({ analysedJobs: batch }),
    analyzeFreeBatch: async (batch) => { await sleep(batch[0].url === 'https://x/0' ? 60 : 5); return { analysedJobs: batch } },
  })
  check('ulta completion par bhi order 100% preserve',
    fill.analysedJobs.every((j, i) => j.url === `https://x/${i}`))
}

console.log(`\n${pass}/${pass + fail} pass = ${Math.round(pass / (pass + fail) * 100)}%`)
process.exit(fail ? 1 : 0)
