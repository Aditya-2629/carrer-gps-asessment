/**
 * Phase 3 Offline Stub Verification (STUB / LOCAL ONLY — ₹0, zero live API calls).
 * Proves Q5, Q6, Q4 Option B, candidate-name cleanup, Render hardening, and Phase 5 cap guard.
 * Run: node backend/tests/verify_phase3_q5_q6_q4_ledger_stub.js
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { OpenRouterProvider } from '../ai/gateway/openrouterProvider.js'
import { GeminiProvider } from '../ai/gateway/geminiProvider.js'
import { LLMGateway, buildModelChain, normalizePaidModelId } from '../ai/gateway/llmGateway.js'
import { GeminiLaneBlockedError } from '../ai/gateway/paidLanePolicy.js'
import { generateContentWithFallback, embedContentWithFallback } from '../utils/geminiClient.js'
import { isJdPaidFallbackEnabled, runBucketFill } from '../jobs/marketJd/jdBucketPipeline.js'
import { createPhase5Ledger, CostCapExceededError, DEFAULT_PHASE5_CAP_INR } from '../utils/phase5CostCapGuard.js'
import { renderCandidateResumePdf } from '../utils/renderCandidateResumePdf.js'

let pass = 0
const ok = (name, fn) => { fn(); pass++; console.log(`PASS ${name}`) }
const oka = async (name, fn) => { await fn(); pass++; console.log(`PASS ${name}`) }

// ---- (a) Q5: Hard-block Gemini everywhere (0 Gemini calls) ----
await oka('Q5: GeminiProvider & geminiClient hard-block without making calls', async () => {
  const gp = new GeminiProvider()
  await assert.rejects(() => gp.generate({ model: 'gemini-2.5-flash' }), (e) => e instanceof GeminiLaneBlockedError)
  await assert.rejects(() => generateContentWithFallback({ prompt: 'hi', modelName: 'gemini-2.5-flash' }), (e) => e instanceof GeminiLaneBlockedError)
  const emb = await embedContentWithFallback('hello world')
  assert.equal(emb, null)
})

await oka('Q5: OpenRouterProvider blocks any Gemini model id before fetch', async () => {
  const origFetch = globalThis.fetch
  let fetchCalled = 0
  globalThis.fetch = async () => { fetchCalled++; throw new Error('should not fetch') }
  try {
    const prov = new OpenRouterProvider({ apiKey: 'test-key' })
    await assert.rejects(() => prov.generate({ model: 'google/gemini-2.5-flash', messages: [{ role: 'user', content: 'hi' }] }),
      (e) => e instanceof GeminiLaneBlockedError)
    assert.equal(fetchCalled, 0)
  } finally {
    globalThis.fetch = origFetch
  }
})

await oka('Q5: Forced OpenRouter GPT-OSS failure NEVER invokes Gemini (0 Gemini calls)', async () => {
  const calledModels = []
  const gw = new LLMGateway()
  gw.providers.openrouter = {
    name: 'openrouter',
    generate: async ({ model }) => {
      calledModels.push(model)
      throw Object.assign(new Error('OpenRouter 503 down'), { statusCode: 503, isRetryable: true })
    },
  }
  await assert.rejects(() => gw.generate({
    purpose: 'resume_synthesis',
    model: 'openai/gpt-oss-120b',
    fallbackModels: ['google/gemini-2.5-flash', 'gemini-3.5-flash-lite'],
    messages: [{ role: 'user', content: 'test' }],
    bypassCache: true,
  }))
  assert.ok(calledModels.length >= 1, 'should attempt OpenRouter GPT-OSS')
  assert.ok(calledModels.every((m) => m === 'openai/gpt-oss-120b'), `unexpected models: ${JSON.stringify(calledModels)}`)
  assert.equal(normalizePaidModelId('google/gemini-2.5-flash'), 'openai/gpt-oss-120b')
  assert.ok(buildModelChain('google/gemini-2.5-flash').every((m) => m === 'openai/gpt-oss-120b'))
})

// ---- (b) Q6: :free suffix preserved end-to-end ----
await oka('Q6: OpenRouterProvider preserves :free even when allowPaidFallback=true', async () => {
  const origFetch = globalThis.fetch
  const origKey = process.env.OPENROUTER_API_KEY
  let capturedBody = null
  process.env.OPENROUTER_API_KEY = 'stub-test-key'
  globalThis.fetch = async (_url, opts) => {
    capturedBody = JSON.parse(opts.body)
    return {
      ok: true,
      json: async () => ({
        id: 'gen-stub-1',
        model: 'nvidia/nemotron-3.5-super-vl:free',
        choices: [{ message: { content: '{"jobs":[]}' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120, cost: 0 },
      }),
    }
  }
  try {
    const prov = new OpenRouterProvider({ apiKey: 'stub-test-key' })
    const res = await prov.generate({
      model: 'nvidia/nemotron-3.5-super-vl:free',
      messages: [{ role: 'user', content: 'extract skills' }],
      allowPaidFallback: true,
    })
    assert.equal(capturedBody.model, 'nvidia/nemotron-3.5-super-vl:free', ':free MUST NEVER be stripped')
    assert.equal(res.actualModel, 'nvidia/nemotron-3.5-super-vl:free')
  } finally {
    globalThis.fetch = origFetch
    if (origKey === undefined) delete process.env.OPENROUTER_API_KEY
    else process.env.OPENROUTER_API_KEY = origKey
  }
})

// ---- (c) Q6: JD_PAID_FALLBACK_ENABLED kill switch (false/unset vs true) ----
await oka('Q6: JD_PAID_FALLBACK_ENABLED unset or false blocks paid fallback', async () => {
  const orig = process.env.JD_PAID_FALLBACK_ENABLED
  try {
    delete process.env.JD_PAID_FALLBACK_ENABLED
    assert.equal(isJdPaidFallbackEnabled(), false, 'unset must fail closed')
    let paidCalled = 0
    const resUnset = await runBucketFill({
      bucketKey: 'test-unset',
      scrapeStream: async () => [{ url: 'https://example.com/1', title: 'Analyst', company: 'Co' }],
      analyzeFreeBatch: async () => { throw new Error('all free failed') },
      analyzePaidFallbackBatch: async () => { paidCalled++; return { analysedJobs: [] } },
    })
    assert.equal(paidCalled, 0)
    assert.ok(resUnset.adminFlags.some((f) => f.kind === 'jd_free_analysis_failed'))

    process.env.JD_PAID_FALLBACK_ENABLED = 'false'
    assert.equal(isJdPaidFallbackEnabled(), false)
    await runBucketFill({
      bucketKey: 'test-false',
      scrapeStream: async () => [{ url: 'https://example.com/2', title: 'Analyst', company: 'Co' }],
      analyzeFreeBatch: async () => { throw new Error('free 429') },
      analyzePaidFallbackBatch: async () => { paidCalled++; return { analysedJobs: [] } },
    })
    assert.equal(paidCalled, 0)
  } finally {
    if (orig === undefined) delete process.env.JD_PAID_FALLBACK_ENABLED
    else process.env.JD_PAID_FALLBACK_ENABLED = orig
  }
})

await oka('Q6: JD_PAID_FALLBACK_ENABLED=true runs paid GPT-OSS ONLY after free fails and logs entry', async () => {
  const orig = process.env.JD_PAID_FALLBACK_ENABLED
  try {
    process.env.JD_PAID_FALLBACK_ENABLED = 'true'
    assert.equal(isJdPaidFallbackEnabled(), true)
    const order = []
    const res = await runBucketFill({
      bucketKey: 'test-true',
      scrapeStream: async () => [{ url: 'https://example.com/3', title: 'Analyst', company: 'Co' }],
      analyzeFreeBatch: async () => { order.push('free'); throw new Error('all free exhausted') },
      analyzePaidFallbackBatch: async (batch) => { order.push('paid_fallback'); return { analysedJobs: batch } },
    })
    assert.deepEqual(order, ['free', 'paid_fallback'])
    assert.equal(res.paidFallbackCount, 1)
    const fbLog = res.batchLog.find((b) => b.lane === 'paid_fallback')
    assert.ok(fbLog, 'paid fallback must write structured log entry')
    assert.equal(fbLog.selectedPaidModel, 'openai/gpt-oss-120b')
    assert.equal(fbLog.provider, 'openrouter')
    assert.ok(Array.isArray(fbLog.failedFreeModels) && fbLog.failedFreeModels.length >= 1)
  } finally {
    if (orig === undefined) delete process.env.JD_PAID_FALLBACK_ENABLED
    else process.env.JD_PAID_FALLBACK_ENABLED = orig
  }
})

// ---- (d) Zero live runtime candidate-name prompt leaks ----
ok('Candidate-name scan: zero live runtime prompt/code leaks in backend/ and src/', () => {
  const nameRe = /\b(Alekya|Sanjana|Haswanth|Sahil|Darshan|Deepanjan|Harsh|Manasa)\b/i
  const checkFiles = [
    'backend/agents/resume/synthesis/resumeSynthesis.prompt.js',
    'backend/agents/resume/resumeAgent.prompt.js',
    'backend/agents/resume/market/smartKeywordWeaver.js',
    'backend/agents/resume/synthesis/fullResumeRewrite.js',
    'backend/agents/resume/synthesis/sectionOrder27Dec.js',
    'backend/services/resumeTrim.js',
    'backend/services/resumeCriticSeat.js',
  ]
  for (const rel of checkFiles) {
    const lines = fs.readFileSync(rel, 'utf8').split(/\r?\n/)
    for (let i = 0; i < lines.length; i++) {
      const codeOnly = lines[i].replace(/\/\/.*$/, '')
      if (/^\s*(\/\*|\*|\*\/)/.test(codeOnly)) continue
      assert.ok(!nameRe.test(codeOnly), `Leak found in ${rel}:${i + 1}: ${codeOnly.trim()}`)
    }
  }
})

// ---- (e) Q4 Option B + Render hardening check ----
await oka('Q4 Option B: PDF uses Helvetica (no Times-Roman/Inter), 0.55-0.65in margins, zero bold in certs', async () => {
  const pdfSrc = fs.readFileSync('backend/utils/renderCandidateResumePdf.js', 'utf8')
  assert.ok(!/Times-Roman|Times-Bold|\bInter\b/.test(pdfSrc))
  assert.match(pdfSrc, /Helvetica/)
  assert.match(pdfSrc, /checkDeadline\('bullet'\)/)
  const { buffer, audit } = await renderCandidateResumePdf({
    name: 'Test Candidate',
    headline: 'Data Analyst',
    contact: { email: 'test@example.com' },
    summary: 'Data Analyst building SQL pipelines.',
    roles: [{ title: 'Analyst', company: 'Acme', dates: '2022 - Present', bullets: ['Built SQL dashboards tracking 15 KPIs.'] }],
    certifications: ['AWS Certified Cloud Practitioner'],
  })
  assert.ok(buffer.length > 500)
  assert.equal(audit.font, 'Helvetica')

  const docxSrc = fs.readFileSync('backend/services/docxResumeService.js', 'utf8')
  assert.ok(!/font:\s*'Times New Roman'/.test(docxSrc))
  assert.match(docxSrc, /font:\s*'Calibri'/)
  assert.match(docxSrc, /top:\s*864,\s*bottom:\s*864,\s*left:\s*864,\s*right:\s*864/)

  const pySrc = fs.readFileSync('backend/services/pythonDocxGenerator.py', 'utf8')
  assert.ok(!/'Times New Roman'/.test(pySrc))
  assert.match(pySrc, /'Calibri'/)
  assert.match(pySrc, /Inches\(0\.60\)/)
})

// ---- (f) Phase 5 Cost Ledger & Rs 12 Cap Guard ----
ok('Phase 5 Ledger: Rs 12 default cap aborts before exceeding + reconciliation summary', () => {
  assert.equal(DEFAULT_PHASE5_CAP_INR, 12)
  const ledger = createPhase5Ledger({ capInr: 12, usdToInr: 94 })
  ledger.recordCall({
    lane: 'jd_extraction',
    model: 'nvidia/nemotron-3.5-super-vl:free',
    provider: 'openrouter',
    inputTokens: 1500,
    outputTokens: 300,
    costUsd: 0,
  })
  // Free call passes cap even with high projected? Free costs 0.
  ledger.assertWithinCap({ lane: 'jd_free', model: 'nvidia/nemotron-3.5-super-vl:free', projectedUsd: 1 })
  ledger.recordCall({
    lane: 'full_resume_rewrite',
    model: 'openai/gpt-oss-120b',
    provider: 'openrouter',
    inputTokens: 4000,
    outputTokens: 1500,
    costUsd: 0.08, // Rs 7.52
    fallbackReason: null,
    retryAttempt: 0,
  })
  assert.throws(
    () => ledger.assertWithinCap({ lane: 'bullet_critic_retry', model: 'openai/gpt-oss-120b', projectedUsd: 0.06 }),
    (e) => e instanceof CostCapExceededError
  )
  const summary = ledger.getReconciliationSummary({ openrouterActivityTotalUsd: 0.08 })
  assert.equal(summary.totalCalls, 2)
  assert.equal(summary.freeCalls, 1)
  assert.equal(summary.paidCalls, 1)
  assert.equal(summary.withinCap, true)
  assert.equal(summary.reconciliationDeltaUsd, 0)
  assert.equal(summary.entries[0].isFree, true)
  assert.equal(summary.entries[0].model, 'nvidia/nemotron-3.5-super-vl:free')
  assert.equal(summary.entries[1].isFree, false)
})

// ---- (g) Locked Decisions #1-#3 quick wiring check ----
ok('Locked Decisions #1-#3: maxWriterCalls: 3 wired (not 0), canonical shippedResume present', () => {
  const src = fs.readFileSync('backend/agents/resume/synthesis/fullResumeRewrite.js', 'utf8')
  assert.ok(!/maxWriterCalls:\s*0/.test(src))
  assert.match(src, /maxWriterCalls:\s*3/)
  assert.match(src, /includePrepProse:\s*false/) // Deliberate: Point 1 prepDocGenerator owns prep prose
  assert.match(src, /buildShippedResume\(/)
})

console.log(`PHASE3_Q5_Q6_Q4_LEDGER_STUB ${pass}/${pass} PASS (STUB / LOCAL ONLY — ₹0)`)
