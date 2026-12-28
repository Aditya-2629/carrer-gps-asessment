/**
 * End-to-End Cost and Token Tracker — Career GPS Assessment Pipeline
 *
 * Monitors exact operational expenses across:
 * - LLM Token Usage (Prompt Tokens, Completion Tokens, Model Name, Provider, Stage)
 * - Scraper Costs (Apify LinkedIn runs based on execution/items)
 * - Converts cost in USD ($) and converted INR (₹) using live/configurable pricing rates.
 * - Formats a clean console table at the end of each run via `console.table`.
 */

import mongoose from 'mongoose'
import { AsyncLocalStorage } from 'node:async_hooks'
import LlmCallLog from '../models/LlmCallLog.js'
import User from '../models/User.js'
import AppSettings, { getGlobalSettings } from '../models/AppSettings.js'
import { normalizeUsage, summarizeCostEntries } from './llmUsage.js'

const FX_CACHE_TTL_MS = 12 * 60 * 60 * 1000
let _fxCache = { rate: null, fetchedAt: 0 }
let _latestEffectiveRate = 94

/**
 * Resolves the single dynamic USD -> INR exchange rate:
 * - autoSyncUsdRate === true: fetches live INR from open.er-api.com (12h cache), falling back to AppSettings.usdToInrRate.
 * - autoSyncUsdRate === false: uses manual AppSettings.usdToInrRate.
 */
export async function getEffectiveUsdToInrRate() {
  let settings = { usdToInrRate: 94, autoSyncUsdRate: true, usdRateLastSyncedAt: null }
  if (mongoose.connection?.readyState === 1) {
    try {
      settings = await getGlobalSettings()
    } catch {
      // use defaults
    }
  }

  const manualRate = Number(settings?.usdToInrRate) > 0 ? Number(settings.usdToInrRate) : 94
  const autoSync = settings?.autoSyncUsdRate !== false

  if (!autoSync) {
    _latestEffectiveRate = manualRate
    return {
      rate: Number(manualRate.toFixed(2)),
      source: 'manual_admin',
      autoSyncUsdRate: false,
      lastSyncedAt: settings?.usdRateLastSyncedAt || null,
    }
  }

  const now = Date.now()
  if (_fxCache.rate && now - _fxCache.fetchedAt < FX_CACHE_TTL_MS) {
    _latestEffectiveRate = _fxCache.rate
    return {
      rate: _fxCache.rate,
      source: 'live_fx',
      autoSyncUsdRate: true,
      lastSyncedAt: settings?.usdRateLastSyncedAt || new Date(_fxCache.fetchedAt),
    }
  }

  try {
    const res = await fetch('https://open.er-api.com/v6/latest/USD', {
      signal: AbortSignal.timeout(4000),
    })
    if (res.ok) {
      const json = await res.json().catch(() => ({}))
      const inr = Number(json?.rates?.INR)
      if (Number.isFinite(inr) && inr > 10) {
        const cleanRate = Number(inr.toFixed(2))
        const syncedAt = new Date()
        _fxCache = { rate: cleanRate, fetchedAt: now }
        _latestEffectiveRate = cleanRate
        if (mongoose.connection?.readyState === 1) {
          AppSettings.updateOne(
            { key: 'global' },
            { $set: { usdToInrRate: cleanRate, usdRateLastSyncedAt: syncedAt }, $setOnInsert: { key: 'global' } },
            { upsert: true }
          ).catch(() => {})
        }
        return {
          rate: cleanRate,
          source: 'live_fx',
          autoSyncUsdRate: true,
          lastSyncedAt: syncedAt,
        }
      }
    }
  } catch {
    // Fall back cleanly to saved AppSettings.usdToInrRate
  }

  _latestEffectiveRate = manualRate
  return {
    rate: Number(manualRate.toFixed(2)),
    source: 'live_fx',
    autoSyncUsdRate: true,
    lastSyncedAt: settings?.usdRateLastSyncedAt || null,
  }
}

export const DEFAULT_PRICING = {
  // Rates per 1M tokens in USD ($)
  models: {
    // Gemini Flash & Flash-Lite
    'google/gemini-2.5-flash-lite': { input: 0.10, output: 0.40 },
    'google/gemini-3.5-flash-lite': { input: 0.075, output: 0.30 },
    'gemini-3.5-flash-lite': { input: 0.075, output: 0.30 },
    'gemini-1.5-flash': { input: 0.075, output: 0.30 },
    'google/gemini-1.5-flash': { input: 0.075, output: 0.30 },
    'google/gemini-3-flash-preview': { input: 0.075, output: 0.30 },
    'gemini-3.8-flash': { input: 0.075, output: 0.30 },
    'google/gemini-2.5-flash': { input: 0.075, output: 0.30 },
    'gemini-2.5-flash': { input: 0.075, output: 0.30 },
    'google/gemini-3.5-flash': { input: 0.075, output: 0.30 },

    // OpenRouter Specialized & Groq models
    'meta-llama/llama-3.3-70b-instruct': { input: 0.13, output: 0.50 },
    'llama-3.3-70b-versatile': { input: 0.59, output: 0.79 },
    'openai/gpt-oss-120b': { input: 0.15, output: 0.60 },
    'openai/gpt-oss-20b': { input: 0.08, output: 0.20 },
    'deepseek/deepseek-chat': { input: 0.14, output: 0.28 },
    'deepseek/deepseek-v3.2': { input: 0.26, output: 0.38 },

    // Fallback default for unspecified models
    default: { input: 0.10, output: 0.40 },
  },

  // Apify Scraper default cost per successful run (~$0.008)
  apify_scrape_job: 0.008,

  // USD to INR conversion rate
  usd_to_inr: 94,
}

export class CostTracker {
  constructor(pricingConfig = DEFAULT_PRICING, maxRuns = 200) {
    this.pricing = { ...DEFAULT_PRICING, ...pricingConfig }
    this.runs = new Map() // reqId -> Array<Record>
    this.runUserMap = new Map() // runId -> userId
    this.runSessionMap = new Map() // runId -> sessionId
    this.als = new AsyncLocalStorage()
    this.activeRunId = null
    this.maxRuns = maxRuns
    this._pendingPersists = new Set() // Round 4: reconcile race guard
  }

  /**
   * Runs an asynchronous or synchronous function within an AsyncLocalStorage context
   * so concurrent candidate pipeline runs never clobber each other's runId/userId.
   *
   * @param {Object} context
   * @param {string} context.runId
   * @param {string} [context.userId]
   * @param {string} [context.sessionId]
   * @param {Function} fn
   * @returns {*}
   */
  runWithContext({ runId, userId = null, sessionId = null }, fn) {
    const cleanRunId = runId ? String(runId) : null
    const cleanUserId = userId ? String(userId) : null
    const cleanSessionId = sessionId && typeof sessionId === 'string' ? sessionId.trim().slice(0, 128) : null

    if (cleanRunId) {
      this._ensureRunCapacity(cleanRunId)
      if (cleanUserId && mongoose.Types.ObjectId.isValid(cleanUserId)) {
        this.runUserMap.set(cleanRunId, cleanUserId)
      }
      if (cleanSessionId) {
        this.runSessionMap.set(cleanRunId, cleanSessionId)
      }
    }

    const store = {
      runId: cleanRunId,
      userId: cleanUserId,
      sessionId: cleanSessionId,
    }

    return this.als.run(store, fn)
  }

  /**
   * Returns the current AsyncLocalStorage context store if present.
   * @returns {{ runId: string|null, userId: string|null, sessionId: string|null }|null}
   */
  getActiveContext() {
    return this.als.getStore() || null
  }

  /**
   * Internal helper to cap in-memory Map capacity and evict oldest runs (FIFO).
   * @param {string} reqId
   * @private
   */
  _ensureRunCapacity(reqId) {
    if (!this.runs.has(reqId)) {
      if (this.runs.size >= this.maxRuns) {
        const oldestKey = this.runs.keys().next().value
        if (oldestKey) {
          this.runs.delete(oldestKey)
          this.runUserMap.delete(oldestKey)
          this.runSessionMap.delete(oldestKey)
        }
      }
      this.runs.set(reqId, [])
    }
  }

  /**
   * Sets the active request or run ID context for the current pipeline.
   * @param {string} runId
   * @param {string} [userId]
   * @param {string} [sessionId]
   */
  setActiveRunId(runId, userId = null, sessionId = null) {
    if (runId && typeof runId === 'string') {
      // Round14: setActiveRunId capacity check bypass karta tha — unauth
      // LinkedIn scrape har baar naya runId + attacker sessionId de ke
      // runSessionMap/runUserMap hamesha ke liye badha sakta tha (eviction
      // sirf runWithContext/record par thi). Ab wahi 200-run FIFO cap.
      this._ensureRunCapacity(runId)
      const store = this.als.getStore()
      if (store) {
        store.runId = runId
        if (userId) store.userId = String(userId)
        if (sessionId) store.sessionId = String(sessionId)
      }
      this.activeRunId = runId
      if (userId && mongoose.Types.ObjectId.isValid(String(userId))) {
        this.runUserMap.set(runId, String(userId))
      }
      if (sessionId && typeof sessionId === 'string' && sessionId.trim()) {
        this.runSessionMap.set(runId, sessionId.trim().slice(0, 128))
      }
    }
  }

  _resolveUserId(explicitUserId, resolvedReqId) {
    if (explicitUserId && mongoose.Types.ObjectId.isValid(String(explicitUserId))) {
      return String(explicitUserId)
    }
    const store = this.als.getStore()
    if (store?.userId && mongoose.Types.ObjectId.isValid(String(store.userId))) {
      return String(store.userId)
    }
    if (resolvedReqId && this.runUserMap.has(resolvedReqId)) {
      return this.runUserMap.get(resolvedReqId)
    }
    if (resolvedReqId && mongoose.Types.ObjectId.isValid(String(resolvedReqId))) {
      return String(resolvedReqId)
    }
    const chatMatch = String(resolvedReqId || '').match(/^chat_([a-f0-9]{24})_/i)
    return chatMatch ? chatMatch[1] : null
  }

  _persistCost({
    userId,
    sessionId = null,
    runId,
    stage,
    provider,
    model,
    promptTokens = null,
    completionTokens = null,
    reasoningTokens = null,
    cachedTokens = null,
    totalTokens = null,
    usageStatus = 'missing',
    costUsd = null,
    costInr = null,
    estimatedCostUsd = null,
    costSource = 'unknown',
    costError = null,
    status = 'success',
    errorCode = null,
    generationId = null,
    latencyMs = null,
    isFree = false,
    fallbackReason = null,
    retryAttempt = 0,
  }) {
    if (mongoose.connection?.readyState !== 1) return
    const resolvedUserId = this._resolveUserId(userId, runId)
    const resolvedSessionId = (sessionId && String(sessionId).trim()) || (runId ? this.runSessionMap.get(runId) : null) || this.als.getStore()?.sessionId || null
    const writes = []
    writes.push(LlmCallLog.create({
      userId: resolvedUserId || null,
      sessionId: resolvedSessionId,
      runId: runId || null,
      stage,
      provider,
      model,
      promptTokens,
      completionTokens,
      reasoningTokens,
      cachedTokens,
      totalTokens,
      usageStatus,
      costUsd,
      costInr,
      estimatedCostUsd,
      costSource,
      costError,
      status,
      errorCode,
      generationId,
      latencyMs: typeof latencyMs === 'number' && Number.isFinite(latencyMs) ? Math.round(latencyMs) : null,
      isFree: Boolean(isFree) || String(model || '').endsWith(':free'),
      fallbackReason: fallbackReason ? String(fallbackReason).slice(0, 300) : null,
      retryAttempt: Number.isFinite(retryAttempt) ? retryAttempt : 0,
    }).catch((err) => {
      console.warn('[CostTracker] Failed to write LlmCallLog:', err.message)
    }))

    // Only a provider-reported actual charge moves the candidate total.
    // Unknown cost (null) must not $inc a fake 0 into a breakdown that
    // later reads as "this stage cost nothing".
    if (resolvedUserId && typeof costUsd === 'number' && Number.isFinite(costUsd)) {
      writes.push(User.findByIdAndUpdate(resolvedUserId, {
        $inc: {
          totalCostUsd: costUsd,
          totalCostInr: typeof costInr === 'number' && Number.isFinite(costInr) ? costInr : 0,
        },
      }).catch((err) => {
        console.warn('[CostTracker] Failed to $inc User cost:', err.message)
      }))
    }
    // Round 4 race fix: persist fire-and-forget tha, reconcile usi
    // pal logs padh ke $set kar deta tha — late $inc uske upar jud ke
    // double-count, ya late log-create reconcile se miss. Ab pending
    // writes track hote hain, reconcile pehle inka wait karta hai.
    const tracked = Promise.allSettled(writes)
    this._pendingPersists.add(tracked)
    tracked.finally(() => this._pendingPersists.delete(tracked))
  }

  async _awaitPendingPersists(timeoutMs = 5000) {
    if (!this._pendingPersists.size) return
    await Promise.race([
      Promise.allSettled([...this._pendingPersists]),
      new Promise((r) => setTimeout(r, timeoutMs)),
    ])
  }

  /**
   * Reconciles all LlmCallLog entries for a candidate (matching userId OR sessionId,
   * including early Step 1/2 Resume & LinkedIn calls) and writes the exact total to User.
   */
  async reconcileCandidateCosts({ userId, sessionId = null } = {}) {
    if (mongoose.connection?.readyState !== 1) return null
    await this._awaitPendingPersists()
    if (!userId || !mongoose.Types.ObjectId.isValid(String(userId))) return null
    const uid = new mongoose.Types.ObjectId(String(userId))
    const cleanSessionId = sessionId && typeof sessionId === 'string' ? sessionId.trim().slice(0, 128) : ''

    if (cleanSessionId) {
      await LlmCallLog.updateMany(
        { sessionId: cleanSessionId, userId: null },
        { $set: { userId: uid } }
      ).catch(() => {})
    }

    const match = cleanSessionId
      ? { $or: [{ userId: uid }, { sessionId: cleanSessionId }] }
      : { userId: uid }

    const logs = await LlmCallLog.find(match)
      .select('stage provider promptTokens completionTokens reasoningTokens cachedTokens totalTokens usageStatus costUsd estimatedCostUsd costSource status')
      .lean()
      .catch(() => [])

    // Total is the sum of the stage entries by construction
    // (summarizeCostEntries); no separate saved/estimated total is mixed in.
    const fx = await getEffectiveUsdToInrRate().catch(() => ({ rate: _latestEffectiveRate || 94 }))
    const summary = summarizeCostEntries(logs, { inrPerUsd: fx.rate })

    if (logs.length > 0) {
      await User.findByIdAndUpdate(uid, {
        $set: {
          totalCostUsd: summary.totalCostUsd,
          totalCostInr: summary.totalCostInr,
          costBreakdown: summary.costBreakdown,
        },
      }).catch(() => {})
    }
    return {
      totalCostUsd: summary.totalCostUsd,
      totalCostInr: summary.totalCostInr,
      costBreakdown: summary.costBreakdown,
      costStageDetails: summary.costStageDetails,
      tokenUsage: summary.tokenUsage,
      unknownCostCalls: summary.unknownCostCalls,
      usageMissingCalls: summary.usageMissingCalls,
    }
  }

  /**
   * Gets the currently active run ID. Prioritizes the current AsyncLocalStorage store if present.
   * @returns {string|null}
   */
  getActiveRunId() {
    const store = this.als.getStore()
    return store?.runId || this.activeRunId || null
  }

  /**
   * Finds matching model pricing rate per 1M tokens.
   * @param {string} modelName
   * @returns {{ input: number, output: number }}
   */
  getModelPricing(modelName = '') {
    const raw = String(modelName || '').toLowerCase().trim()
    if (this.pricing.models[raw]) return this.pricing.models[raw]

    // Strip leading provider path if present (e.g. "google/gemini-3.5-flash-lite" -> "gemini-3.5-flash-lite")
    const parts = raw.split('/')
    const baseModel = parts[parts.length - 1]
    if (this.pricing.models[baseModel]) return this.pricing.models[baseModel]

    // Partial pattern matching
    if (raw.includes('gemini-3.5-flash-lite') || raw.includes('gemini-1.5-flash') || raw.includes('flash-lite')) {
      return this.pricing.models['google/gemini-3.5-flash-lite']
    }
    if (raw.includes('llama-3.3-70b')) {
      return this.pricing.models['llama-3.3-70b-versatile']
    }
    if (raw.includes('gpt-oss-120b')) {
      return this.pricing.models['openai/gpt-oss-120b']
    }
    if (raw.includes('gpt-oss-20b')) {
      return this.pricing.models['openai/gpt-oss-20b']
    }
    if (raw.includes('deepseek')) {
      return this.pricing.models['deepseek/deepseek-chat']
    }

    return this.pricing.models.default
  }

  /**
   * Tracks one actual LLM invocation with the EXACT usage the provider
   * returned. Pass the raw provider usage (`usage` OpenAI-shaped or
   * `usageMetadata` Gemini-shaped) or pre-parsed token fields; missing
   * usage stays null with usageStatus 'missing' — never estimated from
   * word counts, never a fake zero.
   *
   * costUsd is only the provider-reported actual charge (OpenRouter
   * usage.cost / generation API). Groq/Gemini return tokens but no charge:
   * costUsd stays null and the pricing-table figure is stored separately
   * as estimatedCostUsd, excluded from every total.
   */
  trackLLM({
    reqId = null,
    runId = null,
    userId = null,
    sessionId = null,
    stage = 'LLM_GENERATION',
    provider = 'unknown',
    model = 'unknown',
    usage = null,
    usageMetadata = null,
    tokens = null,
    promptTokens = null,
    completionTokens = null,
    reasoningTokens = null,
    cachedTokens = null,
    totalTokens = null,
    directCost = null,
    costSource = null,
    costError = null,
    status = 'success',
    errorCode = null,
    generationId = null,
    latencyMs = null,
    isFree = null,
    fallbackReason = null,
    retryAttempt = 0,
  } = {}) {
    try {
      const store = this.als.getStore()
      const explicitRunId = runId || (reqId && !String(reqId).startsWith('span_') ? reqId : null)
      const resolvedReqId = explicitRunId || store?.runId || this.activeRunId || reqId || 'default_run'
      const normalizedProvider = String(provider || 'unknown').toLowerCase()

      const parsed = normalizeUsage({
        usage,
        usageMetadata,
        tokens,
        explicit: { promptTokens, completionTokens, reasoningTokens, cachedTokens, totalTokens, costUsd: directCost },
      })

      let costUsd = null
      let estimatedCostUsd = null
      let source
      if (costSource === 'openrouter_cost_error') {
        // OpenRouter was asked for usage accounting and the charge still
        // could not be read: cost is unknown, not zero.
        source = 'openrouter_cost_error'
      } else if (parsed.costUsd !== null) {
        costUsd = parsed.costUsd
        source = costSource || (normalizedProvider === 'openrouter' ? 'openrouter_actual' : 'provider_actual')
      } else if (status === 'failed') {
        source = costSource || 'usage_not_returned_failed_call'
      } else {
        source = costSource || 'provider_cost_not_returned'
        if (parsed.promptTokens !== null || parsed.completionTokens !== null) {
          const rates = this.getModelPricing(model)
          estimatedCostUsd =
            ((parsed.promptTokens || 0) * rates.input + (parsed.completionTokens || 0) * rates.output) / 1_000_000
        }
      }

      const usdToInr = parseFloat(process.env.USD_TO_INR_RATE) || _latestEffectiveRate || this.pricing.usd_to_inr || 94
      const costInr = costUsd !== null ? costUsd * usdToInr : null

      const record = {
        type: 'LLM',
        // Normalize hyphens/spaces: 'resume-parsing' must land in the same
        // RESUME_PARSING bucket the admin ledger maps, or stage totals
        // silently miss the parser cost and stop matching the run total.
        stage: String(stage || 'LLM_GENERATION').toUpperCase().replace(/[^A-Z0-9_]/g, '_'),
        provider: String(provider || 'unknown'),
        model: String(model || 'unknown'),
        promptTokens: parsed.promptTokens,
        completionTokens: parsed.completionTokens,
        reasoningTokens: parsed.reasoningTokens,
        cachedTokens: parsed.cachedTokens,
        totalTokens: parsed.totalTokens,
        usageStatus: parsed.usageStatus,
        costUsd,
        costInr,
        estimatedCostUsd,
        source,
        costError: costError || null,
        status,
        errorCode: errorCode || null,
        timestamp: new Date().toISOString(),
      }

      this._ensureRunCapacity(resolvedReqId)
      this.runs.get(resolvedReqId).push(record)
      this._persistCost({
        userId,
        sessionId,
        runId: resolvedReqId,
        stage: record.stage,
        provider: record.provider,
        model: record.model,
        promptTokens: parsed.promptTokens,
        completionTokens: parsed.completionTokens,
        reasoningTokens: parsed.reasoningTokens,
        cachedTokens: parsed.cachedTokens,
        totalTokens: parsed.totalTokens,
        usageStatus: parsed.usageStatus,
        costUsd,
        costInr,
        estimatedCostUsd,
        costSource: source,
        costError: costError || null,
        status,
        errorCode: errorCode || null,
        generationId,
        latencyMs,
        isFree: typeof isFree === 'boolean' ? isFree : String(model || '').endsWith(':free'),
        fallbackReason: fallbackReason ? String(fallbackReason).slice(0, 300) : null,
        retryAttempt: Number.isFinite(retryAttempt) ? retryAttempt : 0,
      })

      return {
        reqId: resolvedReqId,
        costUsd,
        costInr,
        estimatedCostUsd,
        costSource: source,
        costError: costError || null,
        promptTokens: parsed.promptTokens,
        completionTokens: parsed.completionTokens,
        reasoningTokens: parsed.reasoningTokens,
        totalTokens: parsed.totalTokens,
        usageStatus: parsed.usageStatus,
      }
    } catch (err) {
      console.warn(`[CostTracker] Error tracking LLM tokens (non-fatal): ${err.message}`)
      return { costUsd: null, costInr: null, promptTokens: null, completionTokens: null, totalTokens: null, usageStatus: 'missing' }
    }
  }

  /**
   * Alias for trackLLM for consistency.
   */
  trackLlmCall(params) {
    return this.trackLLM(params)
  }

  /**
   * Tracks an Apify scraper execution run.
   *
   * @param {Object} params
   * @param {string} [params.reqId]
   * @param {string} [params.stage='APIFY_SCRAPE']
   * @param {number} [params.itemsScraped=0]
   * @param {number} [params.durationMs=0]
   * @param {number} [params.costUsd=null]
   * @returns {Object} Calculated cost metrics
   */
  trackApify({
    reqId = null,
    runId = null,
    userId = null,
    stage = 'APIFY_SCRAPE',
    itemsScraped = 0,
    durationMs = 0,
    costUsd = null,
  } = {}) {
    try {
      const store = this.als.getStore()
      const explicitRunId = runId || (reqId && !String(reqId).startsWith('span_') ? reqId : null)
      const resolvedReqId = explicitRunId || store?.runId || this.activeRunId || reqId || 'default_run'
      // Apify callers pass the settled usageTotalUsd re-read from the run
      // endpoint (see apifyRunCost.js). The call() return value reports 0
      // before charges accrue, so 0 here means "not returned" — unknown
      // (null), never recorded as a $0 actual.
      const finalCostUsd = typeof costUsd === 'number' && Number.isFinite(costUsd) && costUsd > 0 ? costUsd : null

      const usdToInr = parseFloat(process.env.USD_TO_INR_RATE) || _latestEffectiveRate || this.pricing.usd_to_inr || 94
      const costInr = finalCostUsd !== null ? finalCostUsd * usdToInr : null

      const record = {
        type: 'SCRAPER',
        stage: String(stage || 'APIFY_SCRAPE').toUpperCase(),
        provider: 'apify',
        model: 'linkedin-jobs-scraper',
        itemsScraped: parseInt(itemsScraped, 10) || 0,
        durationMs: parseInt(durationMs, 10) || 0,
        promptTokens: null,
        completionTokens: null,
        reasoningTokens: null,
        totalTokens: null,
        usageStatus: 'missing',
        costUsd: finalCostUsd,
        costInr,
        source: finalCostUsd !== null ? 'apify_actual' : 'apify_cost_not_returned',
        timestamp: new Date().toISOString(),
      }

      this._ensureRunCapacity(resolvedReqId)
      this.runs.get(resolvedReqId).push(record)
      this._persistCost({
        userId,
        runId: resolvedReqId,
        stage: record.stage,
        provider: 'apify',
        model: 'linkedin-jobs-scraper',
        promptTokens: null,
        completionTokens: null,
        totalTokens: null,
        usageStatus: 'missing',
        costUsd: finalCostUsd,
        costInr,
        costSource: finalCostUsd !== null ? 'apify_actual' : 'apify_cost_not_returned',
      })

      return {
        reqId: resolvedReqId,
        costUsd: finalCostUsd,
        costInr,
        itemsScraped: record.itemsScraped,
      }
    } catch (err) {
      console.warn(`[CostTracker] Error tracking Apify run (non-fatal): ${err.message}`)
      return { costUsd: 0, costInr: 0, itemsScraped: 0 }
    }
  }

  /**
   * Generates summary metrics for a given run ID.
   * @param {string} [reqId]
   * @returns {Object}
   */
  getRunSummary(reqId = null) {
    const store = this.als.getStore()
    const targetReqId = reqId || store?.runId || this.activeRunId || 'default_run'
    const records = this.runs.get(targetReqId) || []

    let totalPromptTokens = 0
    let totalCompletionTokens = 0
    let totalReasoningTokens = 0
    let totalTokens = 0
    let totalCostUsd = 0
    let totalCostInr = 0
    let llmCount = 0
    let scraperCount = 0
    let totalItemsScraped = 0
    let usageMissingCalls = 0
    let unknownCostCalls = 0

    for (const r of records) {
      if (typeof r.costUsd === 'number') totalCostUsd += r.costUsd
      if (typeof r.costInr === 'number') totalCostInr += r.costInr
      if (r.usageStatus === 'missing' && r.type === 'LLM') usageMissingCalls++
      if (r.costUsd === null && r.status !== 'failed') unknownCostCalls++

      if (r.type === 'LLM') {
        llmCount++
        totalPromptTokens += r.promptTokens || 0
        totalCompletionTokens += r.completionTokens || 0
        totalReasoningTokens += r.reasoningTokens || 0
        totalTokens += r.totalTokens || 0
      } else if (r.type === 'SCRAPER') {
        scraperCount++
        totalItemsScraped += r.itemsScraped || 0
      }
    }

    return {
      reqId: targetReqId,
      totalLLMCalls: llmCount,
      totalScraperRuns: scraperCount,
      totalItemsScraped,
      totalPromptTokens,
      totalCompletionTokens,
      totalReasoningTokens,
      totalTokens,
      totalCostUsd,
      totalCostInr,
      usageMissingCalls,
      unknownCostCalls,
      records,
    }
  }

  /**
   * Formats a clean console table and prints structured ASCII breakdown of total cost in $ and ₹.
   *
   * @param {string} [reqId]
   * @returns {Object} Summary object
   */
  printRunSummary(reqId = null) {
    try {
      const summary = this.getRunSummary(reqId)
      const targetReqId = summary.reqId
      const records = summary.records

      if (records.length === 0) {
        console.log(`[CostTracker] No recorded usage metrics found for runId: "${targetReqId}"`)
        return summary
      }

      const usdToInr = parseFloat(process.env.USD_TO_INR_RATE) || this.pricing.usd_to_inr || 94

      const tableRows = records.map((r, i) => ({
        '#': i + 1,
        Stage: r.stage,
        Provider: r.provider,
        Model: r.model.length > 28 ? `${r.model.slice(0, 25)}...` : r.model,
        'Prompt Tok': r.promptTokens != null ? r.promptTokens.toLocaleString() : 'not returned',
        'Compl Tok': r.completionTokens != null ? r.completionTokens.toLocaleString() : 'not returned',
        'Reason Tok': r.reasoningTokens != null ? r.reasoningTokens.toLocaleString() : '-',
        'Total Tok': r.totalTokens != null ? r.totalTokens.toLocaleString() : 'not returned',
        'Cost ($)': r.costUsd === null ? 'unknown' : `$${r.costUsd < 0.00001 && r.costUsd > 0 ? r.costUsd.toExponential(2) : r.costUsd.toFixed(5)}`,
        'Cost (₹)': r.costInr === null ? 'unknown' : `₹${r.costInr.toFixed(3)}`,
        Source: r.source || 'unknown',
      }))

      console.log(`\n================================================================================`)
      console.log(`💰 PIPELINE COST & TOKEN AUDIT BREAKDOWN [Run: ${targetReqId}]`)
      console.log(`================================================================================`)
      console.table(tableRows)

      console.log(`--------------------------------------------------------------------------------`)
      console.log(`📊 TOTAL SUMMARY:`)
      console.log(`   • Total LLM Invocations: ${summary.totalLLMCalls}`)
      if (summary.totalScraperRuns > 0) {
        console.log(`   • Total Scraper Runs:    ${summary.totalScraperRuns} (${summary.totalItemsScraped} items scraped)`)
      }
      console.log(`   • Total Prompt Tokens:   ${summary.totalPromptTokens.toLocaleString()}`)
      console.log(`   • Total Compl Tokens:    ${summary.totalCompletionTokens.toLocaleString()} (incl. reasoning ${summary.totalReasoningTokens.toLocaleString()})`)
      if (summary.usageMissingCalls > 0) console.log(`   • Usage NOT returned:    ${summary.usageMissingCalls} call(s) — tokens unknown, not estimated`)
      if (summary.unknownCostCalls > 0) console.log(`   • Cost unknown:          ${summary.unknownCostCalls} call(s) — total below is a floor`)
      console.log(`   • Combined Tokens:       ${summary.totalTokens.toLocaleString()}`)
      console.log(`   • TOTAL RUN COST (USD):  $${summary.totalCostUsd.toFixed(5)}`)
      console.log(`   • TOTAL RUN COST (INR):  ₹${summary.totalCostInr.toFixed(3)} (Rate: ₹${usdToInr}/$)`)
      console.log(`================================================================================\n`)

      return summary
    } catch (err) {
      console.warn(`[CostTracker] Error printing run summary (non-fatal): ${err.message}`)
      return this.getRunSummary(reqId)
    }
  }

  /**
   * Alias for printRunSummary for backward compatibility.
   */
  printConsoleSummary(reqId = null) {
    return this.printRunSummary(reqId)
  }

  /**
   * Resets stored run records.
   * @param {string} [reqId] - If provided, clears only that run; otherwise clears all.
   */
  reset(reqId = null) {
    if (reqId) {
      this.runs.delete(reqId)
      this.runUserMap.delete(reqId)
      this.runSessionMap.delete(reqId)
      if (this.activeRunId === reqId) this.activeRunId = null
      const store = this.als.getStore()
      if (store && store.runId === reqId) store.runId = null
    } else {
      this.runs.clear()
      this.runUserMap.clear()
      this.runSessionMap.clear()
      this.activeRunId = null
    }
  }
}

// Global Singleton Instance
export const costTracker = new CostTracker()
export default costTracker

