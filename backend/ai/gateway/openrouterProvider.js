/**
 * OpenRouter Provider Implementation
 * Uses native fetch to interact with OpenRouter's OpenAI-compatible completions API.
 * Paid lanes run GPT-OSS 120B only (gateway chain: GPT-OSS retries;
 * Gemini blocked 28 Dec 2026); JD lanes run free models only.
 */

import { aiConfig } from '../config/aiConfig.js'
import { ProviderError, PROVIDER_ERROR_CODES } from './providerErrors.js'
import { keyPools } from './roundRobinKeyManager.js'
import { providerRoutingForModel } from './gptOssProviderOrder.js'
import { isGeminiModelId, GeminiLaneBlockedError } from './paidLanePolicy.js'
import { reserveLiveCostCap, releaseLiveCostReservation, recordLiveCostCall, CostCapExceededError } from '../../utils/phase5CostCapGuard.js'

export class OpenRouterProvider {
  constructor(config = {}) {
    this.name = 'openrouter'
    this.config = config
    this.apiKey = process.env.OPENROUTER_API_KEY || config.apiKey || ''
    const rawBase = config.baseUrl || process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1'
    this.baseUrl = rawBase.endsWith('/chat/completions')
      ? rawBase
      : `${rawBase.replace(/\/+$/, '')}/chat/completions`
  }

  async generate({
    model = 'openai/gpt-oss-120b',
    messages = [],
    temperature = 0.3,
    maxTokens = 4096,
    responseFormat = 'json_object',
    supportsJsonObject = false,
    reasoning = null,
    signal = null,
    timeoutMs = 60000,
    requestId = null,
    lane = null,
    purpose = null,
    isRetry = null,
    retryAttempt = 0,
    allowPaidFallback = false,
  } = {}) {
    // Defense-in-depth: gateway bypass karke direct provider call aaye to
    // bhi Gemini execute nahi hoga (block + ADMIN_FLAG, key check se pehle).
    if (isGeminiModelId(String(model || ''))) throw new GeminiLaneBlockedError('openrouter_provider', String(model))
    const activeApiKey = (process.env.OPENROUTER_API_KEY || this.apiKey || this.config.apiKey || '').trim()
    if (!activeApiKey) {
      throw new ProviderError('OPENROUTER_KEY_MISSING', 'OpenRouter API key is not configured in .env', {
        provider: 'openrouter',
        code: PROVIDER_ERROR_CODES.INVALID_AUTH,
        statusCode: 401,
      })
    }

    // Q6 HARD RULE: NEVER strip `:free` suffix inside the provider — free
    // models must never be silently billed as paid. Paid GPT-OSS fallback is
    // requested explicitly by the JD pipeline using `openai/gpt-oss-120b`
    // only after all free candidates fail and JD_PAID_FALLBACK_ENABLED=true.
    const rawModel = String(model || 'openai/gpt-oss-120b').trim()
    const targetModel = rawModel
    void allowPaidFallback

    const payload = {
      model: targetModel,
      messages,
      temperature,
      max_tokens: maxTokens,
      usage: { include: true },
    }

    // Paid GPT-OSS: quality+price provider order (Crusoe bf16 pehle),
    // allow_fallbacks true - provider down ho to agla, candidate nahi rukega.
    // Free/JD/Jev lanes par null, routing untouched.
    const providerRouting = providerRoutingForModel(targetModel)
    if (providerRouting) {
      payload.provider = providerRouting
    }

    if (reasoning) {
      payload.reasoning = reasoning?.effort === 'none' ? { effort: 'minimal' } : reasoning
    } else if (
      responseFormat === 'json_object' ||
      responseFormat?.type === 'json_object' ||
      supportsJsonObject
    ) {
      payload.response_format = { type: 'json_object' }
      if (!targetModel.includes('-lite')) {
        payload.reasoning = { effort: 'minimal' }
      }
    }

    // Phase 5 live cost cap guard: MUST synchronously RESERVE projected cost
    // BEFORE issuing any HTTP fetch so parallel calls cannot overshoot the cap.
    const costReservation = reserveLiveCostCap({
      lane: requestId || 'openrouter',
      model: targetModel,
      maxTokens,
      messages,
    })

    const effectiveTimeoutMs = timeoutMs || this.config.timeoutMs || 60000
    const orderedKeys = keyPools.openrouter.acquireOrderedKeys()
    const keysToTry = orderedKeys.length > 0 ? orderedKeys : (activeApiKey ? [activeApiKey] : [])
    let lastError = null

    try {
    for (const keyInUse of keysToTry) {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), effectiveTimeoutMs)

      if (signal) {
        if (signal.aborted) {
          controller.abort()
        } else {
          signal.addEventListener('abort', () => controller.abort(), { once: true })
        }
      }

      const startTime = Date.now()
      try {
        const res = await fetch(this.baseUrl, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${keyInUse}`,
            'HTTP-Referer': process.env.APP_URL || this.config.appUrl || 'http://localhost:5000',
            'X-Title': 'Career GPS Executive AI',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        })

        clearTimeout(timer)
        const latencyMs = Date.now() - startTime

        if (!res.ok) {
          const errText = await res.text().catch(() => '')
          let errorCode = `OPENROUTER_HTTP_${res.status}`
          if (res.status === 429) errorCode = PROVIDER_ERROR_CODES.RATE_LIMIT
          else if (res.status === 401 || res.status === 402 || res.status === 403) errorCode = PROVIDER_ERROR_CODES.INVALID_AUTH
          else if (res.status === 408 || res.status === 504) errorCode = PROVIDER_ERROR_CODES.TIMEOUT

          keyPools.openrouter.recordFailure(keyInUse, res.status, errText || res.statusText)

          const pErr = new ProviderError(
            errorCode,
            `[OpenRouter ${res.status}] ${errText || res.statusText}`,
            {
              provider: 'openrouter',
              statusCode: res.status,
              model: targetModel,
              details: errText,
              isRetryable: res.status === 429 || res.status >= 500,
            }
          )
          lastError = pErr
          if (res.status === 429 || res.status === 401 || res.status === 402 || res.status === 403) {
            continue // Instant roll-over to next Round-Robin key
          }
          throw pErr
        }

        keyPools.openrouter.recordSuccess(keyInUse)
        const data = await res.json()
        const text = data.choices?.[0]?.message?.content || ''
        const finishReason = data.choices?.[0]?.finish_reason || 'stop'

        let exactCost = data.usage?.cost != null ? Number(data.usage.cost) : null
        let costSource = Number.isFinite(exactCost) && exactCost >= 0 ? 'openrouter_actual' : null
        let costError = null

        if (costSource === null && data?.id) {
          await new Promise((resolve) => setTimeout(resolve, 250))
          try {
            const genRes = await fetch(`https://openrouter.ai/api/v1/generation?id=${encodeURIComponent(data.id)}`, {
              method: 'GET',
              headers: { Authorization: `Bearer ${keyInUse}` },
              signal: AbortSignal.timeout(4000),
            })
            if (genRes.ok) {
              const genJson = await genRes.json().catch(() => ({}))
              const totalCost = genJson?.data?.total_cost
              if (totalCost != null && Number.isFinite(Number(totalCost)) && Number(totalCost) >= 0) {
                exactCost = Number(totalCost)
                costSource = 'openrouter_generation_api'
              } else {
                costSource = 'openrouter_cost_error'
                costError = 'total_cost missing in OpenRouter /generation response'
              }
            } else {
              costSource = 'openrouter_cost_error'
              costError = `OpenRouter /generation returned HTTP ${genRes.status}`
            }
          } catch (genErr) {
            costSource = 'openrouter_cost_error'
            costError = `OpenRouter /generation lookup failed: ${genErr.message}`
          }
        } else if (costSource === null) {
          costSource = 'openrouter_cost_error'
          costError = 'usage.cost missing and no generation id returned'
        }

        if (costSource === 'openrouter_cost_error') {
          exactCost = null
          console.warn(`[OpenRouterProvider] ${costError} (model=${data?.model || targetModel}, id=${data?.id || 'none'})`)
        }

        recordLiveCostCall({
          lane: lane || requestId || 'openrouter',
          purpose: purpose || lane || requestId || 'openrouter',
          durationMs: latencyMs,
          model: data?.model || targetModel,
          provider: 'openrouter',
          isFree: String(data?.model || targetModel).endsWith(':free'),
          inTokens: data.usage?.prompt_tokens ?? null,
          outTokens: data.usage?.completion_tokens ?? null,
          inputTokens: data.usage?.prompt_tokens ?? null,
          outputTokens: data.usage?.completion_tokens ?? null,
          maxTokens,
          costUsd: exactCost,
          isRetry: typeof isRetry === 'boolean' ? isRetry : retryAttempt > 0,
          retryAttempt: Number.isFinite(retryAttempt) ? retryAttempt : 0,
          generationId: data?.id || requestId || null,
          reservationId: costReservation?.reservationId || null,
        })

        return {
          text: text.trim(),
          actualModel: data?.model || targetModel,
          provider: 'openrouter',
          finishReason,
          requestId: data?.id || requestId,
          latencyMs,
          usage: data.usage || {},
          costSource,
          costError,
          tokens: {
            prompt: data.usage?.prompt_tokens ?? null,
            completion: data.usage?.completion_tokens ?? null,
            total: data.usage?.total_tokens ?? null,
            cost: exactCost,
          },
          rawResponse: data,
        }
      } catch (err) {
        clearTimeout(timer)
        if (err instanceof CostCapExceededError) throw err
        if (err instanceof ProviderError) {
          lastError = err
          if (err.statusCode === 429 || err.statusCode === 401 || err.statusCode === 402 || err.statusCode === 403) {
            continue
          }
          throw err
        }

        if (err.name === 'AbortError' || controller.signal.aborted) {
          throw new ProviderError('OPENROUTER_TIMEOUT', `OpenRouter request timed out after ${effectiveTimeoutMs}ms`, {
            provider: 'openrouter',
            code: PROVIDER_ERROR_CODES.TIMEOUT,
            model: targetModel,
            statusCode: 504,
            isRetryable: true,
          })
        }

        throw new ProviderError(
          PROVIDER_ERROR_CODES.SERVER_ERROR,
          err.message || 'Network error communicating with OpenRouter',
          {
            provider: 'openrouter',
            model: targetModel,
            statusCode: 500,
            details: err.stack,
            isRetryable: true,
          }
        )
      }
    }

    throw lastError || new ProviderError(PROVIDER_ERROR_CODES.RATE_LIMIT, 'All OpenRouter keys failed.', {
      provider: 'openrouter',
      statusCode: 429,
    })
    } finally {
      if (costReservation?.reservationId) releaseLiveCostReservation(costReservation.reservationId)
    }
  }
}

export default OpenRouterProvider
