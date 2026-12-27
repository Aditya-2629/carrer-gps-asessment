/**
 * GPT-OSS 120B OpenRouter provider order (Aditya decision, 27 Dec 2026 IST):
 * quality + achhi pricing, like Crusoe bf16.
 *
 * Round-robin par Darshan run 96 paise aaya kyunki mehange providers lage.
 * Order set karne se pehle saste bf16 providers try honge; ek down ya
 * rate-limit ho to agla apne aap chalega (allow_fallbacks true), candidate
 * kabhi rukega nahi. Order ke bahar ke providers bhi last resort rahenge.
 *
 * Rates per 1M tokens in/out (27 Dec 2026 check, poori 19-provider list):
 *   crusoe/bf16     $0.05 / $0.25  bf16 full precision, ~219 tok/s, uptime 99.7%
 *   google-vertex   $0.09 / $0.36  precision not declared, ~266 tok/s, 100%
 *   primeintellect  $0.105 / $0.225 fp4, max output 66K, ~178 tok/s, 100%
 *   baseten         $0.13 / $0.65  fp4, sabse tez (~277 tok/s), last in order
 * Engineer nazar (Aditya correction, 27 Dec 2026 IST): DeepInfra bf16 aur
 * sasta ($0.037/$0.17) hai lekin sirf ~29 tok/s - Crusoe se ~7.5x slow.
 * 3,000 output tokens par Crusoe ~14s, Vertex ~11s, DeepInfra ~103s.
 * Second backup par woh poora report time kha jayega aur lane timeout
 * (60s) cross karke fail bhi ho sakta hai. Isiliye DeepInfra order se
 * SKIP hai, last bhi nahi: slow provider accept kar le to request wahi
 * atki rahegi, tez fallback tak pahunchegi hi nahi. allow_fallbacks true
 * hai, order ke chaaro fail hon to bahar ke providers last resort rahenge.
 * AkashML/CoreWeave/Near AI sabse saste hain ($0.03 in) lekin teeno fp4
 * quantized hain - quality risk ki wajah se order mein NAHI (Aditya: quality
 * providers chahiye, AkashML skip). Cerebras fp16 quality best hai lekin
 * $0.35/$0.75 = Crusoe se ~7x mehenga, order mein nahi; allow_fallbacks
 * ki wajah se last resort mein phir bhi available rahega. DigitalOcean
 * max output sirf 4K, SiliconFlow uptime 78.6%, SambaNova 92.5% - teeno
 * order se bahar.
 *
 * Env override: GPT_OSS_PROVIDER_ORDER="crusoe/bf16,google-vertex,..."
 * Kill switch:  GPT_OSS_PROVIDER_ORDER_ENABLED=false (round-robin wapas)
 */

export const GPT_OSS_MODEL = 'openai/gpt-oss-120b'

export const DEFAULT_GPT_OSS_PROVIDER_ORDER = [
  'crusoe/bf16',
  'google-vertex',
  'primeintellect',
  'baseten',
]

function resolveOrder() {
  const raw = String(process.env.GPT_OSS_PROVIDER_ORDER || '').trim()
  if (!raw) return [...DEFAULT_GPT_OSS_PROVIDER_ORDER]
  const parsed = raw.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
  return parsed.length > 0 ? parsed : [...DEFAULT_GPT_OSS_PROVIDER_ORDER]
}

/**
 * Returns the OpenRouter `provider` routing object for a model, or null when
 * routing must stay untouched: free models (JD lanes), Gemini fallback, Jev,
 * ya kill switch off. Sirf paid GPT-OSS 120B par order lagta hai.
 */
export function providerRoutingForModel(model) {
  if (String(process.env.GPT_OSS_PROVIDER_ORDER_ENABLED || '').trim().toLowerCase() === 'false') {
    return null
  }
  const target = String(model || '').trim().toLowerCase()
  if (target !== GPT_OSS_MODEL) return null
  return {
    order: resolveOrder(),
    allow_fallbacks: true,
  }
}

export default providerRoutingForModel
