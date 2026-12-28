/**
 * Gemini paid lane blocked (28 Dec 2026, Aditya): paid lane sirf
 * GPT-OSS 120B via OpenRouter (provider order Crusoe -> Vertex ->
 * Prime Intellect, Baseten last). Zero paid calls: blank keys, mock
 * provider, koi network nahi.
 * Run: node backend/tests/verify_gemini_blocked_28dec.js
 */
process.env.OPENROUTER_API_KEY = ''
process.env.GEMINI_API_KEY = ''
process.env.GEMINI_API_KEYS = ''
process.env.GEMINI_MODEL = 'gemini-3.5-flash-lite'
process.env.GEMINI_FORCE_MODELS = 'gemini-3.5-flash-lite'
process.env.GEMINI_VERIFIED_MODELS = 'gemini-3.5-flash-lite'
process.env.JD_PAID_FALLBACK_MODEL = 'google/gemini-3.5-flash-lite'
process.env.FALLBACK_MODEL = 'google/gemini-3.5-flash-lite'
process.env.RESUME_PRIMARY_MODEL = 'google/gemini-3.5-flash-lite'
process.env.LLM_DIRECT_PROVIDER_TESTING = '1'

import assert from 'node:assert'

const GPT = 'openai/gpt-oss-120b'
let pass = 0
const ok = (name, cond) => { assert.ok(cond, name); pass++; console.log('PASS', name) }
const noGemini = (arr) => arr.every((m) => !/gemini|flash-lite/i.test(String(m)))

const gw = await import('../ai/gateway/llmGateway.js')
const { providerRoutingForModel } = await import('../ai/gateway/gptOssProviderOrder.js')
const { FALLBACK_CHAIN, runFallbackChain } = await import('../services/fallbackChain27Dec.js')
const { PARSER_ATTEMPTS } = await import('../agents/resume/parser/aiResumeParserAgent.js')
const { LINKEDIN_OPENROUTER_MODELS } = await import('../agents/linkedin/linkedinGuards.js')
const { JD_PIPELINE_CONFIG } = await import('../jobs/marketJd/jdBucketPipeline.js')
const { aiConfig } = await import('../ai/config/aiConfig.js')
const { getModel, isModelAllowedForData, listModelsForPurpose } = await import('../ai/config/modelRegistry.js')
const { generateContentWithFallback, embedContentWithFallback, callGeminiApiWithRetry } = await import('../utils/geminiClient.js')
const { GeminiProvider } = await import('../ai/gateway/geminiProvider.js')
const { discoverVerifiedGeminiModels, getVerifiedGeminiAllowlist } = await import('../ai/gateway/geminiModelDiscovery.js')
const { OpenRouterProvider } = await import('../ai/gateway/openrouterProvider.js')

// 1. Chains mein Gemini nahi, GPT-OSS retry pehle
ok('buildModelChain GPT primary = 3x GPT-OSS', JSON.stringify(gw.buildModelChain(GPT)) === JSON.stringify([GPT, GPT, GPT]))
ok('buildModelChain Gemini primary -> 3x GPT-OSS', JSON.stringify(gw.buildModelChain('google/gemini-3.5-flash-lite')) === JSON.stringify([GPT, GPT, GPT]))
ok('buildModelChain Jev -> Jev + 3x GPT-OSS', JSON.stringify(gw.buildModelChain('typesafe/jev-1.14')) === JSON.stringify(['typesafe/jev-1.14', GPT, GPT, GPT]))
ok('buildModelChain free primary akela (JD free-only)', JSON.stringify(gw.buildModelChain('nvidia/nemotron-3.5-super-vl:free')) === JSON.stringify(['nvidia/nemotron-3.5-super-vl:free']))
ok('PROVIDER_MODEL_FALLBACKS no Gemini', noGemini(gw.PROVIDER_MODEL_FALLBACKS.openrouter))
ok('TASK_METADATA fallbackModel sab GPT-OSS', Object.values(gw.TASK_METADATA).every((m) => m.fallbackModel === GPT || String(m.fallbackModel).endsWith(':free')))
ok('FALLBACK_CHAIN 3x GPT-OSS roles', JSON.stringify(FALLBACK_CHAIN.map((a) => a.role)) === JSON.stringify(['primary', 'gpt_oss_retry', 'gpt_oss_retry_2']) && noGemini(FALLBACK_CHAIN.map((a) => a.model)))
ok('PARSER_ATTEMPTS 3x GPT-OSS (deterministic parser pehle, LLM baad mein)', noGemini(PARSER_ATTEMPTS.map((a) => a.model)) && PARSER_ATTEMPTS.length === 3)
ok('LINKEDIN_OPENROUTER_MODELS 3x GPT-OSS', JSON.stringify(LINKEDIN_OPENROUTER_MODELS) === JSON.stringify([GPT, GPT, GPT]))

// 2. Normalize: Gemini -> GPT-OSS, free/Jev untouched
ok('normalize google/gemini -> GPT-OSS', gw.normalizePaidModelId('google/gemini-3.5-flash-lite') === GPT)
ok('normalize bare gemini -> GPT-OSS', gw.normalizePaidModelId('gemini-2.5-flash') === GPT)
ok('normalize free untouched', gw.normalizePaidModelId('nvidia/nemotron-3.5-super-vl:free') === 'nvidia/nemotron-3.5-super-vl:free')
ok('normalize Jev untouched', gw.normalizePaidModelId('typesafe/jev-1.14') === 'typesafe/jev-1.14')
ok('isGeminiModelId Capgemini false', gw.isGeminiModelId('Capgemini') === false)

// 3. Provider order Crusoe -> Vertex -> Prime Intellect, Baseten last
const routing = providerRoutingForModel(GPT)
ok('provider order exact', JSON.stringify(routing.order) === JSON.stringify(['crusoe/bf16', 'google-vertex', 'primeintellect', 'baseten']))
ok('provider routing free/Jev null', providerRoutingForModel('nvidia/nemotron-3.5-super-vl:free') === null && providerRoutingForModel('typesafe/jev-1.14') === null)

// 4. JD free-primary + paid kill switch untouched, paid model GPT-OSS
ok('JD free chain sab :free', JD_PIPELINE_CONFIG.backgroundFreeChain.every((m) => m.endsWith(':free')))
ok('JD paidFallbackModel env Gemini ke bawjood GPT-OSS', JD_PIPELINE_CONFIG.paidFallbackModel === GPT)
ok('JD paid fallback default ON (kill switch alag)', JD_PIPELINE_CONFIG.paidFallbackEnabled === true)

// 5. Env/config/registry se Gemini wapas nahi
ok('aiConfig defaultResumeModel env Gemini ke bawjood GPT-OSS', aiConfig.defaultResumeModel === GPT)
ok('aiConfig gemini.defaultModel GPT-OSS (GEMINI_MODEL ignore)', aiConfig.gemini.defaultModel === GPT)
ok('registry getModel(gemini) null', getModel('gemini') === null)
ok('registry Gemini models disabled', isModelAllowedForData('google/gemini-3.5-flash-lite').allowed === false && isModelAllowedForData('gemini-3.5-flash-lite').allowed === false)
ok('listModelsForPurpose mein Gemini nahi', noGemini(listModelsForPurpose('resume_analysis').map((m) => m.id)))
gw.setModelOverrides({ resume_synthesis: 'google/gemini-3.5-flash-lite', jd_extraction: 'google/gemini-3.5-flash-lite:free' })
ok('admin override Gemini -> GPT-OSS, free Gemini drop', gw.getModelOverrides().resume_synthesis === GPT && !('jd_extraction' in gw.getModelOverrides()))
gw.setModelOverrides({})

// 6. Gateway stub: Gemini request + Gemini fallbackModels, mock provider
//    pehle 2 attempts fail, teesra pass — teeno GPT-OSS hone chahiye.
const attempts = []
gw.llmGateway.providers.openrouter.generate = async (req) => {
  attempts.push(req.model)
  if (attempts.length < 3) { const e = new Error('mock 503'); e.statusCode = 503; e.isRetryable = true; throw e }
  return { text: '{"ok":true}', actualModel: req.model, provider: 'openrouter', latencyMs: 1, finishReason: 'stop', tokens: { prompt: 1, completion: 1, total: 2, cost: 0 }, usage: {} }
}
const res = await gw.llmGateway.generate({
  purpose: 'resume_synthesis',
  model: 'google/gemini-3.5-flash-lite',
  fallbackModels: ['google/gemini-3.5-flash-lite'],
  messages: [{ role: 'user', content: 'hi' }],
  responseFormat: 'json_object',
})
ok('gateway attempts teeno GPT-OSS (Gemini execute nahi)', JSON.stringify(attempts) === JSON.stringify([GPT, GPT, GPT]))
ok('gateway result geminiBlocked + adminFlags', res.geminiBlocked === true && res.adminFlags.some((f) => f.kind === 'gemini_lane_blocked'))

// 7. Benchmark Gemini bhi block, free Gemini bhi block (paid mein convert nahi)
await assert.rejects(
  () => gw.llmGateway.generate({ purpose: 'resume_synthesis', model: 'gemini-3.5-flash-lite', isBenchmark: true, messages: [{ role: 'user', content: 'hi' }] }),
  (e) => e.code === 'GEMINI_LANE_BLOCKED',
)
ok('benchmark Gemini blocked + flagged', true)
await assert.rejects(
  () => gw.llmGateway.generate({ purpose: 'jd_extraction', model: 'google/gemini-3.5-flash-lite:free', messages: [{ role: 'user', content: 'hi' }] }),
  (e) => e.code === 'GEMINI_LANE_BLOCKED',
)
ok('free Gemini blocked (JD paid burn nahi)', true)

// 8. Fallback chain stand-in: Gemini primaryModel override bhi GPT-OSS
const chainCalls = []
const chainRes = await runFallbackChain({
  lane: 'test',
  primaryModel: 'google/gemini-3.5-flash-lite',
  generate: async (req) => { chainCalls.push(req.model); return { text: '{"ok":true}', actualModel: req.model } },
  request: { messages: [] },
})
ok('fallbackChain Gemini override -> GPT-OSS call', chainCalls.length === 1 && chainCalls[0] === GPT && chainRes.actualModel === GPT)

// 9. Direct Gemini paths block (koi network nahi)
await assert.rejects(() => generateContentWithFallback({ contents: 'hi', modelName: 'gemini-3.5-flash-lite' }), (e) => e.code === 'GEMINI_LANE_BLOCKED')
ok('direct geminiClient generate blocked', true)
await assert.rejects(() => callGeminiApiWithRetry(async () => 'x'), (e) => e.code === 'GEMINI_LANE_BLOCKED')
ok('callGeminiApiWithRetry blocked', true)
ok('Gemini embedding null (keyword fallback)', (await embedContentWithFallback('hello')) === null)
await assert.rejects(() => new GeminiProvider().generate({ model: 'gemini-3.5-flash-lite', messages: [] }), (e) => e.code === 'GEMINI_LANE_BLOCKED')
ok('GeminiProvider blocked', true)
ok('discovery allowlist khaali (env ke bawjood)', getVerifiedGeminiAllowlist().length === 0)
ok('discovery [] bina fetch', (await discoverVerifiedGeminiModels('fake-key')).length === 0)
await assert.rejects(
  () => new OpenRouterProvider({}).generate({ model: 'google/gemini-3.5-flash-lite', messages: [{ role: 'user', content: 'hi' }] }),
  (e) => e.code === 'GEMINI_LANE_BLOCKED',
)
ok('OpenRouterProvider direct Gemini blocked', true)

console.log(`\n${pass} pass, 0 fail - zero paid calls, blank keys, no network`)
