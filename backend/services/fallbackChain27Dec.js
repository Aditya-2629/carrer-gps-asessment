/**
 * Fallback chain (Aditya faisla, 27 Dec 2026 IST 02:46):
 * overview/plan/report lane mein pehle GPT-OSS 120B, fail par
 * GPT-OSS par hi ek dobara try (OpenRouter round-robin doosre
 * provider par bhej deta hai, paid call fail hone ke chance bahut
 * kam), phir Gemini Flash-Lite OpenRouter ke through, aur
 * deterministic template sabse aakhri.
 *
 * Har attempt visible/logged hai: fallbackTrace + degraded +
 * adminFlags result mein jaate hain, silent fallback nahi.
 * Gateway ka apna andar wala fallback band rakha jata hai
 * (allowFallback:false) taaki chain bilkul yahi rahe — beech mein
 * koi aur model (llama/deepseek) chupke se na ghuse.
 */
import { recordError } from './errorTracking.js'

export const FALLBACK_CHAIN = [
  { role: 'primary', model: 'openai/gpt-oss-120b' },
  { role: 'gpt_oss_retry', model: 'openai/gpt-oss-120b' },
  { role: 'gemini_fallback', model: 'google/gemini-2.5-flash-lite' },
]

/**
 * @param {Object} args
 * @param {string} args.lane - 'action_plan' | 'report_synthesis' | 'atlas_report'
 * @param {Function} args.generate - gateway generate ya test stand-in
 * @param {Object|Function} args.request - base request, ya (attempt)=>request
 * @param {Function} [args.validate] - (response)=>boolean usable hai ya nahi;
 *   invalid output bhi fail mana jata hai aur chain aage badhti hai
 * @param {string} [args.primaryModel] - primary/retry model override
 * @returns {Promise<{response:Object|null, trace:Array, degraded:boolean,
 *   degradedReason:string|null, adminFlags:Array, usedTemplate:boolean,
 *   actualModel:string|null, attemptRole:string|null}>}
 *   response null = teeno attempt fail, caller template lagaye.
 */
export async function runFallbackChain({ lane, generate, request, validate, primaryModel } = {}) {
  const chain = FALLBACK_CHAIN.map((a) =>
    a.role === 'gemini_fallback' ? a : { ...a, model: primaryModel || a.model })
  const trace = []
  let lastError = null

  for (let i = 0; i < chain.length; i++) {
    const attempt = chain[i]
    const req = typeof request === 'function' ? request(attempt, i) : { ...request }
    try {
      const response = await generate({
        ...req,
        model: attempt.model,
        preferredProvider: 'openrouter',
        // Chain yahin se chalegi; gateway ke andar ka fallback band,
        // warna beech mein aur model ghus jayenge aur trace jhootha hoga.
        allowFallback: false,
      })
      const usable = typeof validate === 'function'
        ? Boolean(validate(response))
        : Boolean(response?.text || response?.content)
      if (!usable) {
        const err = new Error(`[${attempt.model}] output usable nahi tha (khali ya shape galat)`)
        err.code = 'UNUSABLE_OUTPUT'
        throw err
      }
      trace.push({ role: attempt.role, model: response?.actualModel || attempt.model, status: 'success', attemptIndex: i })
      const degraded = i > 0
      if (degraded) {
        console.warn(`[FallbackChain] lane=${lane} ${attempt.role} par safal model=${attempt.model} trace=${JSON.stringify(trace)}`)
      }
      return {
        response,
        trace,
        degraded,
        degradedReason: degraded ? `fallback_${attempt.role}` : null,
        adminFlags: degraded
          ? [{ kind: 'llm_fallback_used', lane, reason: `fallback_${attempt.role}`, action: `${lane} lane mein ${attempt.role} (${attempt.model}) chala; primary fail hua tha, output check kar lo.` }]
          : [],
        usedTemplate: false,
        actualModel: response?.actualModel || attempt.model,
        attemptRole: attempt.role,
      }
    } catch (err) {
      lastError = err
      trace.push({
        role: attempt.role, model: attempt.model, status: 'failed', attemptIndex: i,
        error: String(err?.message || err).slice(0, 200),
        statusCode: err?.statusCode || null,
      })
      console.warn(`[FallbackChain] lane=${lane} attempt=${attempt.role} model=${attempt.model} fail: ${err?.message || err}`)
    }
  }

  // Teeno fail: template sabse aakhri rasta, aur woh bhi chhupa nahi —
  // admin Errors page par dikhega aur result mein flag jayega.
  void recordError({
    step: 'llm',
    code: 'FALLBACK_CHAIN_EXHAUSTED',
    message: `${lane} lane: GPT-OSS, GPT-OSS retry aur Gemini Flash-Lite teeno fail, deterministic template laga.`,
    meta: { lane, attempts: trace.map((t) => `${t.role}:${t.status}`).join(',') },
  })
  return {
    response: null,
    trace,
    degraded: true,
    degradedReason: 'fallback_template_used',
    adminFlags: [{
      kind: 'llm_fallback_template', lane, reason: 'fallback_template_used',
      action: `${lane} lane mein teeno LLM attempt fail hue, deterministic template laga hai; admin review/retry karo.`,
    }],
    usedTemplate: true,
    actualModel: null,
    attemptRole: 'template',
    lastError,
  }
}

export default { FALLBACK_CHAIN, runFallbackChain }
