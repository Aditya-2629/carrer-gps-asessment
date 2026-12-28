/**
 * Fallback chain (Aditya decision, 27 Dec 2026 IST 02:46):
 * in the overview/plan/report lanes, first GPT-OSS 120B; on failure,
 * one retry on GPT-OSS itself (OpenRouter round-robin sends it to another
 * provider, so the chance of a paid call failing is very
 * low), then Gemini Flash-Lite through OpenRouter, and
 * the deterministic template last of all.
 *
 * Every attempt is visible/logged: fallbackTrace + degraded +
 * adminFlags go into the result; no silent fallback.
 * The gateway's own inner fallback is kept off
 * (allowFallback:false) so the chain stays exactly this — no other
 * model (llama/deepseek) can slip in quietly in between.
 */
import { recordError } from './errorTracking.js'

export const FALLBACK_CHAIN = [
  { role: 'primary', model: 'openai/gpt-oss-120b' },
  { role: 'gpt_oss_retry', model: 'openai/gpt-oss-120b' },
  { role: 'gemini_fallback', model: 'google/gemini-3.5-flash-lite' },
]

/**
 * @param {Object} args
 * @param {string} args.lane - 'action_plan' | 'report_synthesis' | 'atlas_report'
 * @param {Function} args.generate - gateway generate or a test stand-in
 * @param {Object|Function} args.request - base request, or (attempt)=>request
 * @param {Function} [args.validate] - (response)=>boolean, whether usable;
 *   invalid output also counts as failure and the chain moves ahead
 * @param {string} [args.primaryModel] - primary/retry model override
 * @returns {Promise<{response:Object|null, trace:Array, degraded:boolean,
 *   degradedReason:string|null, adminFlags:Array, usedTemplate:boolean,
 *   actualModel:string|null, attemptRole:string|null}>}
 *   response null = teeno attempt fail, caller template lagaye.
 */
export async function runFallbackChain({ lane, generate, request, validate, primaryModel } = {}) {
  // Round55: primaryModel ['evil/model'] paid lane tak, text ['ok']
  // usable fake, actualModel array trace/admin tak — sirf asal string.
  if (typeof lane !== 'string' || !lane) lane = 'unknown'
  const safePrimary = typeof primaryModel === 'string' && primaryModel.trim()
    ? primaryModel.trim() : null
  const chain = FALLBACK_CHAIN.map((a) =>
    a.role === 'gemini_fallback' ? a : { ...a, model: safePrimary || a.model })
  const trace = []
  let lastError = null

  for (let i = 0; i < chain.length; i++) {
    const attempt = chain[i]
    const reqRaw = typeof request === 'function' ? request(attempt, i) : request
    const req = reqRaw && typeof reqRaw === 'object' && !Array.isArray(reqRaw) ? { ...reqRaw } : {}
    try {
      const response = await generate({
        ...req,
        model: attempt.model,
        preferredProvider: 'openrouter',
        // The chain runs from here; the gateway's inner fallback stays off,
        // otherwise other models would slip in and the trace would be false.
        allowFallback: false,
      })
      const usable = typeof validate === 'function'
        ? Boolean(validate(response))
        : Boolean((typeof response?.text === 'string' && response.text)
          || (typeof response?.content === 'string' && response.content))
      if (!usable) {
        const err = new Error(`[${attempt.model}] output was not usable (empty or wrong shape)`)
        err.code = 'UNUSABLE_OUTPUT'
        throw err
      }
      const actualModel = typeof response?.actualModel === 'string' && response.actualModel ? response.actualModel : attempt.model
      trace.push({ role: attempt.role, model: actualModel, status: 'success', attemptIndex: i })
      const degraded = i > 0
      if (degraded) {
        console.warn(`[FallbackChain] lane=${lane} succeeded on ${attempt.role} model=${attempt.model} trace=${JSON.stringify(trace)}`)
      }
      return {
        response,
        trace,
        degraded,
        degradedReason: degraded ? `fallback_${attempt.role}` : null,
        adminFlags: degraded
          ? [{ kind: 'llm_fallback_used', lane, reason: `fallback_${attempt.role}`, action: `In the ${lane} lane, ${attempt.role} (${attempt.model}) ran; the primary had failed, please check the output.` }]
          : [],
        usedTemplate: false,
        actualModel,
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

  // All three failed: the template is the last resort, and not hidden either —
  // it will show on the admin Errors page and a flag will go into the result.
  void recordError({
    step: 'llm',
    code: 'FALLBACK_CHAIN_EXHAUSTED',
    message: `${lane} lane: GPT-OSS, the GPT-OSS retry and Gemini Flash-Lite all failed; the deterministic template was used.`,
    meta: { lane, attempts: trace.map((t) => `${t.role}:${t.status}`).join(',') },
  })
  return {
    response: null,
    trace,
    degraded: true,
    degradedReason: 'fallback_template_used',
    adminFlags: [{
      kind: 'llm_fallback_template', lane, reason: 'fallback_template_used',
      action: `In the ${lane} lane, all three LLM attempts failed and the deterministic template was used; admin, please review/retry.`,
    }],
    usedTemplate: true,
    actualModel: null,
    attemptRole: 'template',
    lastError,
  }
}

export default { FALLBACK_CHAIN, runFallbackChain }
