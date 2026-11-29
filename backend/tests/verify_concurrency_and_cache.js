import assert from 'node:assert/strict'
import { costTracker } from '../utils/costTracker.js'
import { BULLET_REWRITE_CACHE, MAX_CACHE_SIZE as MAX_REWRITE_CACHE } from '../agents/resume/market/smartKeywordWeaver.js'
import { JD_SKILL_CACHE, MAX_CACHE_SIZE as MAX_JD_CACHE } from '../agents/resume/market/dynamicSkillExtractor.js'
import { TAXONOMY_CANONICAL_CACHE, MAX_CACHE_SIZE as MAX_TAX_CACHE, setTaxonomyCanonicalCache } from '../agents/resume/market/llmJdSkillAnalyzer.js'
import { JEV_BULLET_CACHE, MAX_CACHE_SIZE as MAX_BULLET_CACHE, setJevBulletCache } from '../agents/resume/scoring/jevBulletTriager.js'
import { JEV_INTENT_CACHE, MAX_CACHE_SIZE as MAX_INTENT_CACHE, setJevIntentCache } from '../agents/resume/scoring/jevChatIntentClassifier.js'
import { pdfRenderLimiter } from '../utils/renderCareerReportPdf.js'

console.log('--- STARTING CONCURRENCY & CACHE VERIFICATION SUITE ---')

// ─── TEST 1: AsyncLocalStorage Context Isolation ─────────────────────────────
console.log('\n--- 1. Testing AsyncLocalStorage Context Isolation Under Concurrency ---')

async function simulateCandidatePipeline(jobId, candidateName, delayMs, tokenCount) {
  return costTracker.runWithContext({ runId: jobId, userId: null }, async () => {
    // Stage 1
    await new Promise((r) => setTimeout(r, delayMs))
    costTracker.trackLlmCall({
      model: 'google/gemini-3.5-flash-lite',
      provider: 'openrouter',
      stage: 'RESUME_ANALYSIS',
      promptTokens: tokenCount,
      completionTokens: Math.floor(tokenCount / 2),
    })

    // Sub-stage async jump without passing runId
    await new Promise((r) => setTimeout(r, delayMs / 2))
    assert.equal(costTracker.getActiveRunId(), jobId, `Active runId must remain ${jobId} inside async chain`)

    costTracker.trackLlmCall({
      model: 'google/gemini-3.5-flash-lite',
      provider: 'openrouter',
      stage: 'REPORT_SYNTHESIS',
      promptTokens: tokenCount * 2,
      completionTokens: tokenCount,
    })

    return costTracker.getRunSummary(jobId)
  })
}

// Fire 3 simultaneous candidate pipelines with overlapping asynchronous delays
const [summaryA, summaryB, summaryC] = await Promise.all([
  simulateCandidatePipeline('job_candidate_A', 'Alice', 30, 500),
  simulateCandidatePipeline('job_candidate_B', 'Bob', 15, 1000),
  simulateCandidatePipeline('job_candidate_C', 'Charlie', 20, 2000),
])

assert.equal(summaryA.reqId, 'job_candidate_A')
assert.equal(summaryA.totalLLMCalls, 2)
assert.equal(summaryA.totalPromptTokens, 500 + 1000)
assert.equal(summaryA.totalCompletionTokens, 250 + 500)

assert.equal(summaryB.reqId, 'job_candidate_B')
assert.equal(summaryB.totalLLMCalls, 2)
assert.equal(summaryB.totalPromptTokens, 1000 + 2000)
assert.equal(summaryB.totalCompletionTokens, 500 + 1000)

assert.equal(summaryC.reqId, 'job_candidate_C')
assert.equal(summaryC.totalLLMCalls, 2)
assert.equal(summaryC.totalPromptTokens, 2000 + 4000)
assert.equal(summaryC.totalCompletionTokens, 1000 + 2000)

console.log('✔ AsyncLocalStorage strictly isolated concurrent pipelines: Zero cross-talk or token leakage!')

// ─── TEST 2: In-Memory Map Max Size Capping (MAX_CACHE_SIZE = 500) ─────────────
console.log('\n--- 2. Testing In-Memory Cache Capping & Oldest Key Eviction ---')

assert.equal(MAX_REWRITE_CACHE, 500, 'BULLET_REWRITE_CACHE cap must be 500')
assert.equal(MAX_JD_CACHE, 500, 'JD_SKILL_CACHE cap must be 500')
assert.equal(MAX_TAX_CACHE, 500, 'TAXONOMY_CANONICAL_CACHE cap must be 500')
assert.equal(MAX_BULLET_CACHE, 500, 'JEV_BULLET_CACHE cap must be 500')
assert.equal(MAX_INTENT_CACHE, 500, 'JEV_INTENT_CACHE cap must be 500')

// Test TAXONOMY_CANONICAL_CACHE
TAXONOMY_CANONICAL_CACHE.clear()
for (let i = 0; i < 550; i++) {
  setTaxonomyCanonicalCache(`skill_term_${i}`, `Canonical Skill ${i}`)
}
assert.ok(TAXONOMY_CANONICAL_CACHE.size <= 500, `TAXONOMY_CANONICAL_CACHE size (${TAXONOMY_CANONICAL_CACHE.size}) must be <= 500`)
assert.equal(TAXONOMY_CANONICAL_CACHE.has('skill_term_0'), false, 'Oldest key skill_term_0 must be evicted')
assert.equal(TAXONOMY_CANONICAL_CACHE.has('skill_term_549'), true, 'Newest key skill_term_549 must exist')
console.log(`✔ TAXONOMY_CANONICAL_CACHE eviction verified: size capped at ${TAXONOMY_CANONICAL_CACHE.size}`)

// Test JEV_BULLET_CACHE
JEV_BULLET_CACHE.clear()
for (let i = 0; i < 550; i++) {
  setJevBulletCache(`bullet_key_${i}`, { status: 'pass', score: 85 })
}
assert.ok(JEV_BULLET_CACHE.size <= 500, `JEV_BULLET_CACHE size (${JEV_BULLET_CACHE.size}) must be <= 500`)
assert.equal(JEV_BULLET_CACHE.has('bullet_key_0'), false, 'Oldest key bullet_key_0 must be evicted')
assert.equal(JEV_BULLET_CACHE.has('bullet_key_549'), true, 'Newest key bullet_key_549 must exist')
console.log(`✔ JEV_BULLET_CACHE eviction verified: size capped at ${JEV_BULLET_CACHE.size}`)

// Test JEV_INTENT_CACHE
JEV_INTENT_CACHE.clear()
for (let i = 0; i < 550; i++) {
  setJevIntentCache(`query_${i}`, { intent: 'REWRITE_BULLET' })
}
assert.ok(JEV_INTENT_CACHE.size <= 500, `JEV_INTENT_CACHE size (${JEV_INTENT_CACHE.size}) must be <= 500`)
assert.equal(JEV_INTENT_CACHE.has('query_0'), false, 'Oldest key query_0 must be evicted')
assert.equal(JEV_INTENT_CACHE.has('query_549'), true, 'Newest key query_549 must exist')
console.log(`✔ JEV_INTENT_CACHE eviction verified: size capped at ${JEV_INTENT_CACHE.size}`)

// ─── TEST 3: PDF Generation Concurrency Limiter (Max 2 Concurrent) ─────────────
console.log('\n--- 3. Testing PDF Generation Concurrency Limiter (Max 2) ---')

let activeConcurrent = 0
let maxObservedConcurrent = 0

async function mockPdfJob(id, durationMs) {
  return pdfRenderLimiter.run(async () => {
    activeConcurrent++
    if (activeConcurrent > maxObservedConcurrent) {
      maxObservedConcurrent = activeConcurrent
    }
    await new Promise((r) => setTimeout(r, durationMs))
    activeConcurrent--
    return `pdf_${id}_done`
  })
}

// Launch 6 simultaneous PDF render tasks
const pdfResults = await Promise.all([
  mockPdfJob(1, 40),
  mockPdfJob(2, 40),
  mockPdfJob(3, 30),
  mockPdfJob(4, 30),
  mockPdfJob(5, 20),
  mockPdfJob(6, 20),
])

assert.equal(pdfResults.length, 6)
assert.ok(maxObservedConcurrent <= 2, `Max observed concurrent PDF jobs (${maxObservedConcurrent}) must be <= 2`)
console.log(`✔ PDF Concurrency Limiter verified: peak concurrent jobs was ${maxObservedConcurrent} (strict limit <= 2)`)

console.log('\n=================================================================')
console.log('✔ ALL CONCURRENCY & CACHE VERIFICATION TESTS PASSED (100%)!')
console.log('=================================================================')
