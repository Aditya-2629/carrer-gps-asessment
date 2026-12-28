/**
 * Gemini Provider — BLOCKED (28 Dec 2026). Paid lane sirf GPT-OSS 120B
 * via OpenRouter hai; yeh provider koi call execute nahi karta, attempt
 * block + ADMIN_FLAG hota hai. Class sirf import-compat ke liye hai.
 */

import { GeminiLaneBlockedError } from './paidLanePolicy.js'
import { ProviderError, PROVIDER_ERROR_CODES } from './providerErrors.js'

export const DEFAULT_ATTEMPT_TIMEOUT_MS = 12000
export const DEFAULT_TOTAL_DEADLINE_MS = 25000

export class GeminiProvider {
  constructor() {
    this.name = 'gemini'
  }

  async generate({ model = 'gemini' } = {}) {
    throw new GeminiLaneBlockedError('gemini_provider', model)
  }
}

export default GeminiProvider
