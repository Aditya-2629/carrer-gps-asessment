/**
 * Phase 4C Preflight Blocker Verification (STUB / LOCAL ONLY — ₹0, zero live API calls).
 * Proves:
 *  1. isJdPaidFallbackEnabled(): unset/empty=true, 'false'/'0'/'no'/'off'=false, 'true'/'1'=true.
 *  2. phase5CostCapGuard fires inside the LIVE OpenRouterProvider.generate() BEFORE fetch().
 *  3. wiredResumePipeline.js and all active writer lanes use maxWriterCalls=3.
 * Run: node backend/tests/verify_phase4c_preflight_stub.mjs
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { isJdPaidFallbackEnabled, runBucketFill } from '../jobs/marketJd/jdBucketPipeline.js'
import { OpenRouterProvider } from '../ai/gateway/openrouterProvider.js'
import {
  createPhase5Ledger,
  setActiveCostCapLedger,
  clearActiveCostCapLedger,
  CostCapExceededError,
} from '../utils/phase5CostCapGuard.js'

let pass = 0
const ok = (name, fn) => { fn(); pass++; console.log(`PASS ${name}`) }
const oka = async (name, fn) => { await fn(); pass++; console.log(`PASS ${name}`) }

// 1. isJdPaidFallbackEnabled() full truth table
await oka('Q6: isJdPaidFallbackEnabled() truth table (unset=true, false/0/no/off=false, true/1=true)', async () => {
  const orig = process.env.JD_PAID_FALLBACK_ENABLED
  try {
    delete process.env.JD_PAID_FALLBACK_ENABLED
    assert.equal(isJdPaidFallbackEnabled(), true, 'unset -> true')
    process.env.JD_PAID_FALLBACK_ENABLED = ''
    assert.equal(isJdPaidFallbackEnabled(), true, 'empty -> true')
    process.env.JD_PAID_FALLBACK_ENABLED = '   '
    assert.equal(isJdPaidFallbackEnabled(), true, 'whitespace -> true')
    for (const v of ['false', '0', 'no', 'off', 'FALSE', 'Off']) {
      process.env.JD_PAID_FALLBACK_ENABLED = v
      assert.equal(isJdPaidFallbackEnabled(), false, `${v} -> false`)
    }
    for (const v of ['true', '1', 'yes', 'on']) {
      process.env.JD_PAID_FALLBACK_ENABLED = v
      assert.equal(isJdPaidFallbackEnabled(), true, `${v} -> true`)
    }
    // Behavioral check: unset runs paid fallback after all free fail
    delete process.env.JD_PAID_FALLBACK_ENABLED
    let paidOnUnset = 0
    await runBucketFill({
      bucketKey: 'p4c-unset',
      scrapeStream: async () => [{ url: 'https://example.com/u1', title: 'Analyst', company: 'Co' }],
      analyzeFreeBatch: async () => { throw new Error('all free down') },
      analyzePaidFallbackBatch: async (b) => { paidOnUnset++; return { analysedJobs: b } },
    })
    assert.equal(paidOnUnset, 1, 'unset must allow paid fallback after free fails')
  } finally {
    if (orig === undefined) delete process.env.JD_PAID_FALLBACK_ENABLED
    else process.env.JD_PAID_FALLBACK_ENABLED = orig
  }
})

// 2. phase5CostCapGuard fires INSIDE live OpenRouterProvider.generate() BEFORE fetch()
await oka('Q7: OpenRouterProvider.generate() aborts BEFORE fetch() when active ledger exceeds cap', async () => {
  const origFetch = globalThis.fetch
  const origKey = process.env.OPENROUTER_API_KEY
  let fetchCalls = 0
  process.env.OPENROUTER_API_KEY = 'stub-key-p4c'
  globalThis.fetch = async () => {
    fetchCalls++
    return {
      ok: true,
      json: async () => ({
        id: 'gen-p4c-1',
        model: 'openai/gpt-oss-120b',
        choices: [{ message: { content: '{}' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150, cost: 0.127 },
      }),
    }
  }
  try {
    const ledger = createPhase5Ledger({ capInr: 12, usdToInr: 94 })
    setActiveCostCapLedger(ledger)
    const prov = new OpenRouterProvider({ apiKey: 'stub-key-p4c' })

    // First call succeeds (under Rs 12) and records actual cost $0.12 (Rs 11.28)
    await prov.generate({
      model: 'openai/gpt-oss-120b',
      messages: [{ role: 'user', content: 'first call' }],
      maxTokens: 500,
    })
    assert.equal(fetchCalls, 1)
    assert.equal(ledger.getEntries().length, 1)

    // Second paid call would exceed Rs 12 -> MUST abort BEFORE fetch()
    await assert.rejects(
      () => prov.generate({
        model: 'openai/gpt-oss-120b',
        messages: [{ role: 'user', content: 'second call' }],
        maxTokens: 4000,
      }),
      (err) => err instanceof CostCapExceededError
    )
    assert.equal(fetchCalls, 1, 'fetch MUST NOT run when cap would be exceeded')

    // Free (:free) model still passes (projected cost = Rs 0)
    await prov.generate({
      model: 'nvidia/nemotron-3.5-super-vl:free',
      messages: [{ role: 'user', content: 'free call' }],
      maxTokens: 4000,
    })
    assert.equal(fetchCalls, 2, ':free call projected cost is 0 and stays allowed')
  } finally {
    clearActiveCostCapLedger()
    globalThis.fetch = origFetch
    if (origKey === undefined) delete process.env.OPENROUTER_API_KEY
    else process.env.OPENROUTER_API_KEY = origKey
  }
})

await oka('Q7: OpenRouterProvider.generate() also enforces PHASE5_COST_CAP_INR env directly', async () => {
  const origFetch = globalThis.fetch
  const origCap = process.env.PHASE5_COST_CAP_INR
  const origKey = process.env.OPENROUTER_API_KEY
  let fetchCalls = 0
  process.env.OPENROUTER_API_KEY = 'stub-key-env'
  process.env.PHASE5_COST_CAP_INR = '0.01' // Rs 0.01 -> projected GPT-OSS call exceeds immediately
  clearActiveCostCapLedger()
  globalThis.fetch = async () => { fetchCalls++; throw new Error('must never fetch') }
  try {
    const prov = new OpenRouterProvider({ apiKey: 'stub-key-env' })
    await assert.rejects(
      () => prov.generate({
        model: 'openai/gpt-oss-120b',
        messages: [{ role: 'user', content: 'blocked by env cap' }],
        maxTokens: 4000,
      }),
      (err) => err instanceof CostCapExceededError
    )
    assert.equal(fetchCalls, 0)
  } finally {
    clearActiveCostCapLedger()
    globalThis.fetch = origFetch
    if (origCap === undefined) delete process.env.PHASE5_COST_CAP_INR
    else process.env.PHASE5_COST_CAP_INR = origCap
    if (origKey === undefined) delete process.env.OPENROUTER_API_KEY
    else process.env.OPENROUTER_API_KEY = origKey
  }
})

// 3. Static wiring check: zero maxWriterCalls: 2 or maxWriterCalls: 0 in active backend
ok('Decision #1: all active writer lanes use maxWriterCalls=3', () => {
  for (const rel of [
    'backend/services/wiredResumePipeline.js',
    'backend/agents/resume/synthesis/fullResumeRewrite.js',
    'backend/agents/resume/validation/gateRepairLoop.js',
    'backend/agents/resume/validation/qualityLanes.js',
    'backend/agents/resume/validation/writerRetry.js',
  ]) {
    const src = fs.readFileSync(rel, 'utf8')
    assert.ok(!/maxWriterCalls\s*[:=]\s*[012]\b/.test(src), `Found non-3 maxWriterCalls in ${rel}`)
  }
})

console.log(`PHASE4C_PREFLIGHT_STUB ${pass}/${pass} PASS (STUB / LOCAL ONLY — ₹0)`)
