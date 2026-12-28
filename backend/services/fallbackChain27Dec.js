/**
 * Fallback chain (Aditya decision, 27 Dec 2026 IST 02:46):
 * in the overview/plan/report lanes, first GPT-OSS 120B; on failure,
 * one retry on GPT-OSS itself (OpenRouter round-robin sends it to another
 * provider, so the chance of a paid call failing is very
 * low), then one more GPT-OSS retry, and the deterministic template
 * last of all. (28 Dec 2026: Gemini paid lane blocked, chain mein nahi.)
 *
 * Every attempt is visible/logged: fallbackTrace + degraded +
 * adminFlags go into the result; no silent fallback.
 * The gateway's own inner fallback is kept off
 * (allowFallback:false) so the chain stays exactly this — no other
 * model (llama/deepseek) can slip in quietly in between.
 */
import { recordError } from './errorTracking.js'
import { isGeminiModelId, flagGeminiBlocked } from '../ai/gateway/paidLanePolicy.js'


// ---- Critic->repair brief (lane E, 28 Dec 2026) ----------------------
// A validation failure is a critic verdict; the retry is the repair
// call. The exact fault, its location and the expected fix MUST reach
// that repair call — retrying the identical prompt is a generic brief
// and the model rotates into a new fault. validate() may return:
//   true                      -> usable
//   false                     -> unusable, chain derives precise faults
//   { ok, faults: [...] }     -> faults: [{fault, location, expected}]
//   [fault, ...]              -> non-empty = unusable with those faults
// Transport errors (503/timeout) get NO brief: there is no output
// fault to repair, and brief tokens would be wasted spend.
const sFault = (v) => (typeof v === 'string' ? v : '')
export function normalizeFaults(raw) {
  const list = Array.isArray(raw) ? raw : []
  return list.map((f) => (typeof f === 'string'
    ? { fault: f, location: 'response', expected: 'Fix exactly this and return the complete corrected JSON object.' }
    : {
        fault: sFault(f?.fault) || sFault(f?.message) || 'output failed validation',
        location: sFault(f?.location) || sFault(f?.field) || 'response',
        expected: sFault(f?.expected) || sFault(f?.fix) || 'Fix exactly this and return the complete corrected JSON object.',
      })).filter((f) => f.fault)
}
export function outputTextOf(response) {
  return typeof response?.text === 'string' ? response.text
    : typeof response?.content === 'string' ? response.content : ''
}
// Precise default faults when a lane validate() only returns false.
export function deriveOutputFaults(response) {
  const text = outputTextOf(response)
  if (!text.trim()) {
    return [{ fault: 'response text is empty', location: 'response.text',
      expected: 'Return the complete JSON object required by the original prompt, raw JSON only, no markdown fences, no prose before or after.' }]
  }
  try {
    const parsed = JSON.parse(text)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return [{ fault: `top-level JSON is ${Array.isArray(parsed) ? 'an array' : typeof parsed}, not an object`,
        location: 'response.text (top level)',
        expected: 'Return ONE JSON object with exactly the top-level fields named in the original prompt schema.' }]
    }
    return [{ fault: `JSON parsed but failed the lane shape check; top-level fields present: ${Object.keys(parsed).join(', ') || '(none)'}`,
      location: 'response.text (top-level fields)',
      expected: 'Keep every valid field value unchanged; add/fix only the missing or wrong-shaped top-level fields named in the original prompt schema, with the exact field names and array/object shapes shown there.' }]
  } catch (e) {
    return [{ fault: `response is not parseable JSON (${String(e?.message || e).slice(0, 160)}); output starts: ${JSON.stringify(text.slice(0, 160))}`,
      location: 'response.text',
      expected: 'Return raw JSON only: one complete JSON object, no markdown fences, no prose before or after, every string quoted and escaped, no trailing commas.' }]
  }
}
export function buildRepairBrief({ lane = 'unknown', faults = [], previousOutput = '' } = {}) {
  const lines = [
    `REPAIR BRIEF (${lane}): your previous output was rejected by the quality check for the exact fault(s) below. Fix ONLY these; keep every other field and value exactly as in your previous output. Return the COMPLETE corrected JSON object only — raw JSON, no markdown, no explanation.`,
  ]
  normalizeFaults(faults).forEach((f, i) => {
    lines.push(`${i + 1}. FAULT: ${f.fault} | LOCATION: ${f.location} | EXPECTED FIX: ${f.expected}`)
  })
  if (previousOutput) {
    lines.push(`YOUR PREVIOUS OUTPUT (repair this, do not start over): ${String(previousOutput).slice(0, 3000)}`)
  }
  return lines.join('\n')
}

export const FALLBACK_CHAIN = [
  { role: 'primary', model: 'openai/gpt-oss-120b' },
  { role: 'gpt_oss_retry', model: 'openai/gpt-oss-120b' },
  { role: 'gpt_oss_retry_2', model: 'openai/gpt-oss-120b' },
]

/**
 * @param {Object} args
 * @param {string} args.lane - 'action_plan' | 'report_synthesis' | 'atlas_report'
 * @param {Function} args.generate - gateway generate or a test stand-in
 * @param {Object|Function} args.request - base request, or (attempt)=>request
 * @param {Function} [args.validate] - (response)=>boolean|{ok,faults}|faults[],
 *   whether usable; invalid output counts as failure and its exact
 *   faults are appended to the next attempt as a repair brief
 * @param {string} [args.primaryModel] - primary/retry model override
 * @returns {Promise<{response:Object|null, trace:Array, degraded:boolean,
 *   degradedReason:string|null, adminFlags:Array, usedTemplate:boolean,
 *   actualModel:string|null, attemptRole:string|null}>}
 *   response null = teeno attempt fail, caller template lagaye.
 */
export async function runFallbackChain({ lane, generate, request, validate, primaryModel, pipelineRetryBudget = null } = {}) {
  // Round55: primaryModel ['evil/model'] paid lane tak, text ['ok']
  // usable fake, actualModel array trace/admin tak — sirf asal string.
  if (typeof lane !== 'string' || !lane) lane = 'unknown'
  // Paid lane sirf GPT-OSS: primaryModel override Gemini ya koi aur paid
  // model ho to block + flag, chain GPT-OSS hi chalegi.
  let safePrimary = typeof primaryModel === 'string' && primaryModel.trim()
    ? primaryModel.trim() : null
  if (safePrimary && safePrimary !== 'openai/gpt-oss-120b') {
    flagGeminiBlocked(`fallback_chain:${lane}`, safePrimary, isGeminiModelId(safePrimary) ? 'replaced_with_gpt_oss' : 'non_gpt_oss_paid_model_replaced')
    safePrimary = 'openai/gpt-oss-120b'
  }
  const chain = FALLBACK_CHAIN.map((a) => ({ ...a, model: safePrimary || a.model }))
  const trace = []
  let lastError = null
  let repairFaults = null
  let repairPreviousOutput = ''
  const rejectedReasons = []

  for (let i = 0; i < chain.length; i++) {
    const attempt = chain[i]
    // Sprint 5F: attempt 0 is the primary call; retries (i > 0) share the ONE pipelineRetryBudget.
    if (i > 0 && pipelineRetryBudget && typeof pipelineRetryBudget.consume === 'function') {
      if (!pipelineRetryBudget.consume(lane, `fallback_${attempt.role}`)) {
        trace.push({ role: attempt.role, model: attempt.model, status: 'skipped_budget_exhausted', attemptIndex: i })
        break
      }
    }
    const repairBrief = repairFaults?.length
      ? buildRepairBrief({ lane, faults: repairFaults, previousOutput: repairPreviousOutput }) : null
    const reqRaw = typeof request === 'function' ? request(attempt, i, repairBrief) : request
    const req = reqRaw && typeof reqRaw === 'object' && !Array.isArray(reqRaw) ? { ...reqRaw } : {}
    if (repairBrief && !req.repairBriefApplied) {
      // Append, never mutate the caller's messages array (static
      // request objects are reused across attempts).
      const msgs = Array.isArray(req.messages) ? [...req.messages] : []
      msgs.push({ role: 'user', content: repairBrief })
      req.messages = msgs
    }
    try {
      const response = await generate({
        ...req,
        lane,
        isRetry: i > 0,
        retryAttempt: i,
        model: attempt.model,
        preferredProvider: 'openrouter',
        // The chain runs from here; the gateway's inner fallback stays off,
        // otherwise other models would slip in and the trace would be false.
        allowFallback: false,
      })
      if (/gemini|flash-lite/i.test(String(response?.actualModel || ''))) {
        flagGeminiBlocked(`fallback_chain:${lane}`, response.actualModel, 'response_rejected')
        const err = new Error('Gemini response rejected: paid lane is GPT-OSS 120B via OpenRouter only.')
        err.code = 'GEMINI_LANE_BLOCKED'
        throw err
      }
      let usable
      let faults = []
      if (typeof validate === 'function') {
        const verdict = validate(response)
        if (Array.isArray(verdict)) { faults = normalizeFaults(verdict); usable = faults.length === 0 }
        else if (verdict && typeof verdict === 'object') {
          faults = normalizeFaults(verdict.faults)
          usable = verdict.ok === true && faults.length === 0
        } else usable = Boolean(verdict)
        if (!usable && !faults.length) faults = deriveOutputFaults(response)
      } else {
        usable = Boolean(outputTextOf(response))
        if (!usable) faults = deriveOutputFaults(response)
      }
      if (!usable) {
        const err = new Error(`[${attempt.model}] output was not usable: ${faults.map((f) => `${f.location}: ${f.fault}`).join('; ').slice(0, 300)}`)
        err.code = 'UNUSABLE_OUTPUT'
        err.faults = faults
        err.previousOutput = outputTextOf(response)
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
      // Only an output fault earns a repair brief on the next attempt;
      // a transport error retries the original prompt unchanged.
      repairFaults = err?.code === 'UNUSABLE_OUTPUT' ? (err.faults || []) : null
      repairPreviousOutput = err?.code === 'UNUSABLE_OUTPUT' ? (err.previousOutput || '') : ''
      if (repairFaults?.length) {
        for (const f of repairFaults.slice(0, 6)) {
          const line = `${f.location || 'response'}: ${f.fault}`
          if (!rejectedReasons.includes(line)) rejectedReasons.push(line)
        }
      }
      trace.push({
        role: attempt.role, model: attempt.model, status: 'failed', attemptIndex: i,
        error: String(err?.message || err).slice(0, 300),
        statusCode: err?.statusCode || null,
        ...(repairFaults?.length ? { faults: repairFaults } : {}),
      })
      console.warn(`[FallbackChain] lane=${lane} attempt=${attempt.role} model=${attempt.model} fail: ${err?.message || err}`)
    }
  }

  // All three GPT-OSS attempts failed: template last resort, hidden nahi —
  // it will show on the admin Errors page and a flag will go into the result.
  void recordError({
    step: 'llm',
    code: 'FALLBACK_CHAIN_EXHAUSTED',
    message: `${lane} lane: GPT-OSS and both GPT-OSS retries all failed; the deterministic template was used.`,
    meta: { lane, attempts: trace.map((t) => `${t.role}:${t.status}`).join(',') },
  })
    return {
    response: null,
    trace,
    rejectedReasons,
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

export default { FALLBACK_CHAIN, runFallbackChain, buildRepairBrief, deriveOutputFaults, normalizeFaults }
