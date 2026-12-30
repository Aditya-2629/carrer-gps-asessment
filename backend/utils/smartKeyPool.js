/**
 * SmartKeyPool: In-memory dynamic key manager with Sticky Success & Queue Deprioritization.
 *
 * Behavior:
 * 1. Reads multiple keys from comma-separated env vars OR indexed env vars.
 * 2. Always picks the first key in queue (activeKey).
 * 3. On failure: The failed key is penalized and moved to the VERY END of the queue with a cooldown.
 * 4. On success: If a fallback key succeeded, it is PROMOTED to index 0 (Sticky Success) so all future tasks use it.
 */

import { keyPools } from '../ai/gateway/roundRobinKeyManager.js'

export class SmartKeyPool {
  constructor(serviceName, envVarConfigs = {}) {
    this.serviceName = serviceName
    this.poolKey = String(serviceName || '').toLowerCase()
    this.primaryListEnv = envVarConfigs.listEnv // e.g. 'APIFY_API_KEYS' or ['APIFY_API_KEYS', 'APIFY_API_TOKENS']
    this.singleEnv = envVarConfigs.singleEnv // e.g. 'APIFY_API_TOKEN' or ['APIFY_API_TOKEN', 'APIFY_API_KEY']
    this.fallbackPrefixes = envVarConfigs.prefixes || [] // e.g. ['APIFY_API_TOKEN_', 'APIFY_API_KEY_']

    this.keys = []
    this.cooldowns = new Map() // key -> cooldownExpiryTimestamp
    this.cooldownDurationMs = envVarConfigs.cooldownMs || 15 * 60 * 1000 // 15 mins default

    this.reloadKeys()
  }

  reloadKeys() {
    const rawKeys = []

    // 1. Check comma/semicolon separated list env var(s)
    const listEnvs = Array.isArray(this.primaryListEnv)
      ? this.primaryListEnv
      : [this.primaryListEnv].filter(Boolean)

    for (const envName of listEnvs) {
      if (process.env[envName]) {
        const parts = process.env[envName].split(/[,;]/).map((k) => k.trim())
        rawKeys.push(...parts)
      }
    }

    // 2. Check primary single env var(s)
    const singleEnvs = Array.isArray(this.singleEnv)
      ? this.singleEnv
      : [this.singleEnv].filter(Boolean)

    for (const envName of singleEnvs) {
      if (process.env[envName]) {
        rawKeys.push(process.env[envName].trim())
      }
    }

    // 3. Check numbered fallbacks (e.g. KEY_1, KEY_2, KEY_FALLBACK, KEY_BACKUP)
    for (const prefix of this.fallbackPrefixes) {
      for (let i = 1; i <= 10; i++) {
        const val = process.env[`${prefix}${i}`]
        if (val && val.trim()) rawKeys.push(val.trim())
      }
      if (process.env[`${prefix}FALLBACK`]) rawKeys.push(process.env[`${prefix}FALLBACK`].trim())
      if (process.env[`${prefix}BACKUP`]) rawKeys.push(process.env[`${prefix}BACKUP`].trim())
    }

    // Deduplicate preserving initial order
    this.keys = Array.from(new Set(rawKeys.filter(Boolean)))
    if (this.keys.length > 0) {
      console.log(`[SmartKeyPool:${this.serviceName}] Initialized with ${this.keys.length} key(s). Active key ends with ...${this.keys[0].slice(-4)}`)
    } else if (!/gemini/i.test(String(this.serviceName || ''))) {
      console.warn(`[SmartKeyPool:${this.serviceName}] Warning: No keys configured in environment!`)
    }
  }

  getKeyCount() {
    return this.keys.length
  }

  getActiveKey() {
    const rr = keyPools[this.poolKey]
    if (rr) {
      const ordered = rr.acquireOrderedKeys()
      if (ordered.length > 0) return ordered[0]
    }
    if (this.keys.length === 0) {
      this.reloadKeys()
    }
    if (this.keys.length === 0) return null
    return this.keys[0]
  }

  getAllKeys() {
    if (this.keys.length === 0) {
      this.reloadKeys()
    }
    return [...this.keys]
  }

  /**
   * Dynamically adds a new token with optional immediate sticky promotion to primary.
   */
  addKey(token, promote = true) {
    if (!token || typeof token !== 'string') return false
    const cleanToken = token.trim()
    if (!cleanToken) return false
    this.cooldowns.delete(cleanToken)
    this.keys = this.keys.filter((k) => k !== cleanToken)
    if (promote) {
      this.keys.unshift(cleanToken)
      console.log(`[SmartKeyPool:${this.serviceName}] Injected key (...${cleanToken.slice(-4)}) and promoted to PRIMARY!`)
    } else {
      this.keys.push(cleanToken)
      console.log(`[SmartKeyPool:${this.serviceName}] Injected key (...${cleanToken.slice(-4)}) at end of queue.`)
    }
    return true
  }

  /**
   * Penalizes a failed key by moving it to the back of the queue and setting a cooldown.
   */
  reportFailure(failedKey, errorReason = 'Rate limit or Quota error', statusCode = 429) {
    if (!failedKey) return
    const rr = keyPools[this.poolKey]
    if (rr) rr.recordFailure(failedKey, statusCode, errorReason)
    const keySuffix = failedKey.length > 4 ? failedKey.slice(-4) : failedKey

    // Set cooldown
    const expiresAt = Date.now() + this.cooldownDurationMs
    this.cooldowns.set(failedKey, expiresAt)

    // Push to back of the queue
    const oldIdx = this.keys.indexOf(failedKey)
    if (oldIdx !== -1) {
      this.keys.splice(oldIdx, 1)
      this.keys.push(failedKey)
    }

    console.warn(`[SmartKeyPool:${this.serviceName}] Key (...${keySuffix}) failed [${errorReason}]. Moved to END of queue. Cooldown: ${Math.round(this.cooldownDurationMs / 60000)}m. Next active key: ...${this.keys[0]?.slice(-4) || 'none'}`)
  }

  /**
   * Promotes a successful key to index 0 (Sticky Success) so next operations immediately use it.
   */
  reportSuccess(successfulKey) {
    if (!successfulKey) return
    const rr = keyPools[this.poolKey]
    if (rr) rr.recordSuccess(successfulKey)
    if (this.keys.length <= 1) return

    // Clear any previous cooldown for this key
    this.cooldowns.delete(successfulKey)

    const currentIdx = this.keys.indexOf(successfulKey)
    if (currentIdx > 0) {
      // It wasn't the first key, so promote it to index 0!
      this.keys.splice(currentIdx, 1)
      this.keys.unshift(successfulKey)
      console.log(`[SmartKeyPool:${this.serviceName}] Key (...${successfulKey.slice(-4)}) SUCCEEDED and promoted to PRIMARY! Future requests will use this key.`)
    }
  }

  /**
   * Instantly purges all cooldown locks on this pool.
   * @returns {number} count of purged cooling keys
   */
  purgeCooldowns() {
    const count = this.cooldowns.size
    this.cooldowns.clear()
    console.log(`[SmartKeyPool:${this.serviceName}] Purged ${count} cooling key(s).`)
    return count
  }

  /**
   * Executes an async operation with automatic retry & rotation through all available keys.
   * @param {Function} taskFn - async function(activeKey) => Promise<result>
   * @param {Object} [options]
   * @param {number} [options.maxAttempts]
   */
  async executeWithRetry(taskFn, options = {}) {
    if (this.keys.length === 0) {
      // Re-check once in case process.env was loaded late
      this.reloadKeys()
      if (this.keys.length === 0) {
        throw new Error(`[SmartKeyPool:${this.serviceName}] No API keys available to execute operation.`)
      }
    }

    const maxAttempts = options.maxAttempts || this.keys.length
    let lastError = null

    // Snapshot keys order for this execution cycle
    const candidateKeys = [...this.keys]

    for (let attempt = 0; attempt < Math.min(candidateKeys.length, maxAttempts); attempt++) {
      const currentKey = candidateKeys[attempt]

      // Check cooldown (only skip if we have other non-cooling keys)
      const isCooling = this.cooldowns.has(currentKey) && this.cooldowns.get(currentKey) > Date.now()
      if (isCooling && candidateKeys.length > 1 && attempt < candidateKeys.length - 1) {
        continue
      }

      try {
        const result = await taskFn(currentKey)
        // Mark sticky success!
        this.reportSuccess(currentKey)
        return result
      } catch (err) {
        lastError = err

        const errMsg = String(err?.message || err || '')
        const isHardUsageLimit = /monthly usage hard limit exceeded|hard limit exceeded/i.test(errMsg)
        const isProviderHttpError =
          isHardUsageLimit ||
          err.statusCode === 401 ||
          err.statusCode === 403 ||
          err.statusCode === 429 ||
          /rate limit|quota exceeded|quota|invalid token|unauthorized|forbidden|cooldown|credit limit|exhausted|insufficient balance|free users are limited|limited to \d+ runs/i.test(errMsg)

        if (!isProviderHttpError) {
          // Local Mongoose validation error or JS syntax error — rethrow immediately!
          // DO NOT penalize the Apify token!
          throw err
        }

        // Immediate lockout on Monthly usage hard limit exceeded — NEVER retry after 3s!
        if (isHardUsageLimit) {
          const lockoutMs = 24 * 60 * 60 * 1000
          this.cooldowns.set(currentKey, Date.now() + lockoutMs)
          const rr = keyPools[this.poolKey]
          if (rr) rr.recordFailure(currentKey, err.statusCode || 403, 'Monthly usage hard limit exceeded')
          const oldIdx = this.keys.indexOf(currentKey)
          if (oldIdx !== -1 && this.keys.length > 1) {
            this.keys.splice(oldIdx, 1)
            this.keys.push(currentKey)
          }
          const keySuffix = currentKey.length > 4 ? currentKey.slice(-4) : currentKey
          console.error(`[SmartKeyPool:${this.serviceName}] HARD LOCKOUT key (...${keySuffix}) — Monthly usage hard limit exceeded. Immediate lockout (24h), 0 retries.`)
          if (this.keys.length <= 1) {
            lastError = err
            break
          }
          continue
        }

        // Safeguard single-key setups (non-hard-limit transient provider errors only):
        if (this.keys.length <= 1) {
          console.warn(`[SmartKeyPool:${this.serviceName}] Single key encountered provider error (${err.message || err}). Retrying once after 3s backoff instead of setting 20-minute lockout.`)
          const backoff = options.backoffMs !== undefined ? options.backoffMs : 3000
          if (backoff > 0) {
            await new Promise((resolve) => setTimeout(resolve, backoff))
          }
          try {
            const retryResult = await taskFn(currentKey)
            this.reportSuccess(currentKey)
            return retryResult
          } catch (retryErr) {
            lastError = retryErr
            break
          }
        }

        this.reportFailure(currentKey, 'Quota/RateLimit')
      }
    }

    throw new Error(`[SmartKeyPool:${this.serviceName}] All ${this.keys.length} key(s) failed. Last error: ${lastError?.message || lastError}`)
  }
}

// Global Singletons
export const apifyKeyPool = new SmartKeyPool('Apify', {
  listEnv: ['APIFY_API_KEYS', 'APIFY_API_TOKENS'],
  singleEnv: ['APIFY_API_TOKEN', 'APIFY_API_KEY'],
  prefixes: ['APIFY_API_TOKEN_', 'APIFY_API_KEY_'],
  cooldownMs: 20 * 60 * 1000, // 20 min cooldown on rate limit
})

export const geminiKeyPool = new SmartKeyPool('Gemini', {
  listEnv: 'GEMINI_API_KEYS',
  singleEnv: 'GEMINI_API_KEY',
  prefixes: ['GEMINI_API_KEY_FALLBACK_', 'GEMINI_API_KEY_'],
  cooldownMs: 15 * 60 * 1000,
})
