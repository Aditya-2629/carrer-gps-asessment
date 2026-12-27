/**
 * Tod-phod: GPT-OSS provider order (27 Dec 2026). Zero paid calls - mock fetch.
 * Run: node backend/tests/verify_provider_order_27dec.js
 */
import assert from 'node:assert'
import { providerRoutingForModel, DEFAULT_GPT_OSS_PROVIDER_ORDER } from '../ai/gateway/gptOssProviderOrder.js'
import { OpenRouterProvider } from '../ai/gateway/openrouterProvider.js'

let pass = 0
const ok = (name, cond) => { assert.ok(cond, name); pass++; console.log('PASS', name) }

// 1. Paid GPT-OSS par order lagta hai, Crusoe pehle, AkashML nahi
const r = providerRoutingForModel('openai/gpt-oss-120b')
ok('order Crusoe pehle', r.order[0] === 'crusoe/bf16')
ok('Vertex dusra (tez backup)', r.order[1] === 'google-vertex')
ok('Prime teesra', r.order[2] === 'primeintellect')
ok('DeepInfra slow skip (29 tok/s)', !r.order.some((s) => s.includes('deepinfra')))
ok('AkashML fp4 skip', !r.order.some((s) => s.includes('akashml')))
ok('allow_fallbacks true (candidate nahi rukega)', r.allow_fallbacks === true)
ok('Baseten last', r.order[r.order.length - 1] === 'baseten')
ok('order exact 4 providers', r.order.join() === 'crusoe/bf16,google-vertex,primeintellect,baseten')

// 2. Free/JD/Gemini/Jev lanes untouched
ok('free model null', providerRoutingForModel('openai/gpt-oss-120b:free') === null)
ok('gemini null', providerRoutingForModel('google/gemini-3.5-flash-lite') === null)
ok('nemotron free null', providerRoutingForModel('nvidia/nemotron-3-nano-30b-a3b:free') === null)
ok('empty null', providerRoutingForModel('') === null)
ok('null null', providerRoutingForModel(null) === null)

// 3. Kill switch
process.env.GPT_OSS_PROVIDER_ORDER_ENABLED = 'false'
ok('kill switch off = null', providerRoutingForModel('openai/gpt-oss-120b') === null)
delete process.env.GPT_OSS_PROVIDER_ORDER_ENABLED

// 4. Env override
process.env.GPT_OSS_PROVIDER_ORDER = 'google-vertex, crusoe/bf16'
ok('env override order', providerRoutingForModel('openai/gpt-oss-120b').order.join() === 'google-vertex,crusoe/bf16')
delete process.env.GPT_OSS_PROVIDER_ORDER
ok('override hatne par default wapas', providerRoutingForModel('openai/gpt-oss-120b').order[0] === 'crusoe/bf16')

// 5. Gateway payload mock: paid GPT-OSS mein provider order jata hai
process.env.OPENROUTER_API_KEY = 'mock-key-not-real'
let captured = null
globalThis.fetch = async (url, opts) => {
  captured = JSON.parse(opts.body)
  return {
    ok: true,
    json: async () => ({
      id: 'gen-mock', model: captured.model,
      choices: [{ message: { content: '{"ok":true}' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15, cost: 0.0001 },
    }),
  }
}
const provider = new OpenRouterProvider({})
await provider.generate({ model: 'openai/gpt-oss-120b', messages: [{ role: 'user', content: 'hi' }] })
ok('gateway payload provider order', captured.provider?.order?.[0] === 'crusoe/bf16' && captured.provider.allow_fallbacks === true)

// 6. Gateway payload mock: free model mein provider field NAHI jata
await provider.generate({ model: 'nvidia/nemotron-3-nano-30b-a3b:free', messages: [{ role: 'user', content: 'hi' }] })
ok('free payload provider field nahi', captured.provider === undefined)

// 7. Gateway payload mock: Gemini fallback mein provider field NAHI jata
await provider.generate({ model: 'google/gemini-3.5-flash-lite', messages: [{ role: 'user', content: 'hi' }] })
ok('gemini payload provider field nahi', captured.provider === undefined)

console.log(`\n${pass} pass, 0 fail - zero paid calls`)
