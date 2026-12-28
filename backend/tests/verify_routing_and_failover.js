import assert from 'assert'
import {
  TASK_MODEL_ROUTING,
  PROVIDER_MODEL_FALLBACKS,
  llmGateway,
} from '../ai/gateway/llmGateway.js'
import { aiConfig } from '../ai/config/aiConfig.js'
import { DEFAULT_TASK_POLICIES, resolveTaskPolicy } from '../agents/resume/orchestration/taskPolicy.js'
import { createResumeState } from '../agents/resume/state/resumeState.js'

console.log('======================================================================')
console.log('  VERIFYING WORKLOAD ROUTING & CROSS-PROVIDER INSTANT FAILOVER')
console.log('======================================================================\n')

// 1. Verify TASK_MODEL_ROUTING
console.log('--- TEST 1: TASK_MODEL_ROUTING Mapping ---')
// 27 Dec 2026: completely GPT-OSS paid; JD purposes free-models-only.
assert.strictEqual(TASK_MODEL_ROUTING.resume_synthesis, 'openai/gpt-oss-120b')
assert.strictEqual(TASK_MODEL_ROUTING.bullet_rewrites, 'openai/gpt-oss-120b')
assert.strictEqual(TASK_MODEL_ROUTING.linkedin_synthesis, 'openai/gpt-oss-120b')
assert.strictEqual(TASK_MODEL_ROUTING.thought_leadership, 'openai/gpt-oss-120b')
assert.strictEqual(TASK_MODEL_ROUTING.report_generation, 'openai/gpt-oss-120b')
assert.strictEqual(TASK_MODEL_ROUTING.unified_synthesis, 'openai/gpt-oss-120b')
assert.ok(TASK_MODEL_ROUTING.jd_extraction.endsWith(':free'))
assert.ok(TASK_MODEL_ROUTING.fast_catch.endsWith(':free'))
assert.strictEqual(TASK_MODEL_ROUTING.judge_gate, 'openai/gpt-oss-120b')
assert.strictEqual(TASK_MODEL_ROUTING.jev_decision, 'typesafe/jev-1.14')
assert.strictEqual(TASK_MODEL_ROUTING.skill_validation_decision, 'typesafe/jev-1.14')
assert.strictEqual(TASK_MODEL_ROUTING.bullet_triage_decision, 'typesafe/jev-1.14')
assert.strictEqual(TASK_MODEL_ROUTING.title_drift_decision, 'typesafe/jev-1.14')
console.log('PASS: All 13 task model routings strictly verified.')

// 2. Verify PROVIDER_MODEL_FALLBACKS
console.log('\n--- TEST 2: PROVIDER_MODEL_FALLBACKS Hierarchy ---')
const expectedOpenRouter = [
  'openai/gpt-oss-120b',
  'openai/gpt-oss-120b',
  'openai/gpt-oss-120b',
]
assert.deepStrictEqual(PROVIDER_MODEL_FALLBACKS.openrouter, expectedOpenRouter)
assert.deepStrictEqual(PROVIDER_MODEL_FALLBACKS.groq, ['openai/gpt-oss-120b'])
console.log('PASS: OpenRouter fallback chain: GPT-OSS -> GPT-OSS retry -> GPT-OSS retry (Gemini blocked).')

// 3. Verify Default Policies & aiConfig
console.log('\n--- TEST 3: Default Policies & aiConfig Resolution ---')
assert.strictEqual(aiConfig.defaultResumeModel, 'openai/gpt-oss-120b')
const resolvedPolicy = resolveTaskPolicy('final_synthesis')
assert.strictEqual(resolvedPolicy.model, 'openai/gpt-oss-120b')
console.log(`PASS: Default resume synthesis policy resolves to "${resolvedPolicy.model}".`)

// 4. Gateway execution with a MOCK provider (zero paid calls): primary
// GPT-OSS fails, GPT-OSS retry succeeds, heavy-lane timeout floor applies.
console.log('\n--- TEST 4: Gateway Chain & Timeout Floor (mock provider) ---')
const mockMessages = [{ role: 'user', content: 'Output JSON: {"ping": "pong", "status": "active"}' }]
const attempts = []
const originalGenerate = llmGateway.providers.openrouter.generate.bind(llmGateway.providers.openrouter)
llmGateway.providers.openrouter.generate = async (req) => {
  attempts.push({ model: req.model, timeoutMs: req.timeoutMs })
  if (attempts.length === 1) {
    const err = new Error('mock timeout')
    err.code = 'TIMEOUT'; err.statusCode = 504; err.isRetryable = true
    throw err
  }
  return {
    text: '{"ping":"pong","status":"active"}', actualModel: req.model,
    provider: 'openrouter', latencyMs: 5, finishReason: 'stop',
    tokens: { prompt: 10, completion: 5, total: 15, cost: 0 },
    usage: { prompt_tokens: 10, completion_tokens: 5 },
  }
}
try {
  const result = await llmGateway.generate({
    purpose: 'dynamic_action_plan',
    messages: mockMessages,
    responseFormat: 'json_object',
    temperature: 0.1,
    maxTokens: 50,
    timeoutMs: 15000, // old caller budget: heavy floor must raise per-attempt timeout
  })
  assert.deepStrictEqual(attempts.map((a) => a.model), ['openai/gpt-oss-120b', 'openai/gpt-oss-120b'])
  assert.ok(attempts.every((a) => a.timeoutMs >= 60000), JSON.stringify(attempts))
  assert.strictEqual(result.fallbackTriggered, true)
  assert.ok(result.text.includes('pong'))
  console.log(`PASS: GPT-OSS retry after mock timeout; per-attempt timeouts ${JSON.stringify(attempts.map((a) => a.timeoutMs))}.`)
} finally {
  llmGateway.providers.openrouter.generate = originalGenerate
}

console.log('\n======================================================================')
console.log('  ALL ROUTING & FAILOVER TESTS PASSED SUCCESSFULLY')
console.log('======================================================================')
