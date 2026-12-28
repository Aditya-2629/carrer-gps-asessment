/**
 * Paid-lane policy (Aditya, 28 Dec 2026): paid lane sirf GPT-OSS 120B
 * via OpenRouter. Gemini (direct ya OpenRouter google/gemini-*) kisi bhi
 * paid/fallback chain mein nahi chalega — attempt block + ADMIN_FLAG,
 * uski jagah GPT-OSS retry. Free (:free) JD chain aur Jev decision lane
 * is policy se untouched hain; sirf Gemini model id block hota hai.
 */
export const GPT_OSS_MODEL = 'openai/gpt-oss-120b'

export function isGeminiModelId(modelId) {
  if (typeof modelId !== 'string') return false
  const m = modelId.trim().toLowerCase()
  if (!m || m.includes('capgemini')) return false
  return m === 'gemini'
    || /(^|[/_-])gemini([/_-]|$)/.test(m)
    || /flash-lite/.test(m)
}

export function flagGeminiBlocked(context, model, action = 'blocked') {
  const flag = {
    kind: 'gemini_lane_blocked',
    context: String(context || 'unknown'),
    model: typeof model === 'string' ? model : String(model ?? ''),
    action,
    reason: 'Paid lane is GPT-OSS 120B via OpenRouter only; Gemini attempt blocked and flagged, not executed.',
  }
  console.warn(`[ADMIN_FLAG] gemini_lane_blocked context=${flag.context} model=${flag.model} action=${action}`)
  return flag
}

export class GeminiLaneBlockedError extends Error {
  constructor(context, model) {
    const flag = flagGeminiBlocked(context, model, 'blocked_not_executed')
    super(`Gemini lane blocked (${context}): model "${flag.model}" was not executed; paid lane is GPT-OSS 120B via OpenRouter only.`)
    this.name = 'GeminiLaneBlockedError'
    this.code = 'GEMINI_LANE_BLOCKED'
    this.statusCode = 403
    this.isRetryable = false
    this.provider = 'gemini'
    this.model = flag.model
    this.adminFlag = flag
  }
}
