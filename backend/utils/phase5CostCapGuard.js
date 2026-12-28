/**
 * Phase 5 Cost Cap Guard & OpenRouter Reconciliation Ledger.
 *
 * Planning default: Rs 12 INR hard cap. Actual paid spend requires
 * Aditya's fresh explicit approval before running any live call.
 *
 * Pure module: zero API calls, zero network I/O.
 */

export const DEFAULT_PHASE5_CAP_INR = 12
export const DEFAULT_USD_TO_INR = 94

export class CostCapExceededError extends Error {
  constructor({ capInr, spentInr, projectedInr, lane, model }) {
    super(`Cost cap exceeded before "${lane}" (${model}): spent Rs ${spentInr.toFixed(2)} + projected Rs ${projectedInr.toFixed(2)} > cap Rs ${capInr.toFixed(2)}. Aborted before issuing call.`)
    this.name = 'CostCapExceededError'
    this.code = 'COST_CAP_EXCEEDED'
    this.capInr = capInr
    this.spentInr = spentInr
    this.projectedInr = projectedInr
    this.lane = lane
    this.model = model
  }
}

export function createPhase5Ledger({
  capInr = DEFAULT_PHASE5_CAP_INR,
  usdToInr = DEFAULT_USD_TO_INR,
} = {}) {
  const effectiveCapInr = Number.isFinite(Number(capInr)) && Number(capInr) >= 0
    ? Number(capInr)
    : DEFAULT_PHASE5_CAP_INR
  const fx = Number.isFinite(Number(usdToInr)) && Number(usdToInr) > 0
    ? Number(usdToInr)
    : DEFAULT_USD_TO_INR
  const entries = []

  const totalCostUsd = () => entries.reduce((sum, e) => sum + (Number.isFinite(e.costUsd) ? e.costUsd : 0), 0)
  const totalCostInr = () => totalCostUsd() * fx

  /**
   * Hard pre-flight check: aborts BEFORE issuing the next call if
   * actual + projected spend would exceed the local INR cap.
   */
  const assertWithinCap = ({ lane = 'unknown', model = 'unknown', projectedUsd = 0 } = {}) => {
    const isFree = String(model || '').endsWith(':free')
    const projInr = isFree ? 0 : Math.max(0, Number(projectedUsd) || 0) * fx
    const spentInr = totalCostInr()
    if (spentInr + projInr > effectiveCapInr) {
      throw new CostCapExceededError({
        capInr: effectiveCapInr,
        spentInr,
        projectedInr: projInr,
        lane,
        model,
      })
    }
    return { allowed: true, spentInr, projectedInr: projInr, remainingInr: effectiveCapInr - spentInr }
  }

  /**
   * Record one exact per-call ledger entry (compatible with OpenRouter Activity logs).
   */
  const recordCall = ({
    timestamp = new Date().toISOString(),
    lane = 'unknown',
    purpose = null,
    model = 'unknown',
    provider = 'openrouter',
    isFree = null,
    inputTokens = null,
    outputTokens = null,
    costUsd = null,
    fallbackReason = null,
    retryAttempt = 0,
    generationId = null,
  } = {}) => {
    const exactModel = String(model || 'unknown')
    const entry = {
      timestamp,
      lane: String(purpose || lane || 'unknown'),
      model: exactModel,
      provider: String(provider || 'openrouter'),
      isFree: typeof isFree === 'boolean' ? isFree : exactModel.endsWith(':free'),
      inputTokens: Number.isFinite(inputTokens) ? inputTokens : null,
      outputTokens: Number.isFinite(outputTokens) ? outputTokens : null,
      costUsd: Number.isFinite(costUsd) ? Number(costUsd) : null,
      costInr: Number.isFinite(costUsd) ? Number((Number(costUsd) * fx).toFixed(4)) : null,
      fallbackReason: fallbackReason ? String(fallbackReason) : null,
      retryAttempt: Number.isFinite(retryAttempt) ? retryAttempt : 0,
      generationId: generationId ? String(generationId) : null,
    }
    entries.push(entry)
    return entry
  }

  /**
   * Produce OpenRouter Activity-compatible reconciliation summary.
   */
  const getReconciliationSummary = ({ openrouterActivityTotalUsd = null } = {}) => {
    const sumUsd = Number(totalCostUsd().toFixed(6))
    const sumInr = Number((sumUsd * fx).toFixed(2))
    const freeCalls = entries.filter((e) => e.isFree).length
    const paidCalls = entries.filter((e) => !e.isFree).length
    const fallbackCalls = entries.filter((e) => Boolean(e.fallbackReason)).length
    const totalInputTokens = entries.reduce((s, e) => s + (e.inputTokens || 0), 0)
    const totalOutputTokens = entries.reduce((s, e) => s + (e.outputTokens || 0), 0)
    const deltaUsd = Number.isFinite(openrouterActivityTotalUsd)
      ? Number((sumUsd - openrouterActivityTotalUsd).toFixed(6))
      : null

    return {
      capInr: effectiveCapInr,
      usdToInr: fx,
      totalCalls: entries.length,
      freeCalls,
      paidCalls,
      fallbackCalls,
      totalInputTokens,
      totalOutputTokens,
      ledgerTotalUsd: sumUsd,
      ledgerTotalInr: sumInr,
      withinCap: sumInr <= effectiveCapInr,
      openrouterActivityTotalUsd: Number.isFinite(openrouterActivityTotalUsd) ? openrouterActivityTotalUsd : null,
      reconciliationDeltaUsd: deltaUsd,
      entries: [...entries],
    }
  }

  return {
    capInr: effectiveCapInr,
    usdToInr: fx,
    assertWithinCap,
    recordCall,
    getReconciliationSummary,
    getEntries: () => [...entries],
  }
}

let _activeLedger = null
let _envLedger = null
let _envLedgerKey = null

export function setActiveCostCapLedger(ledger) {
  _activeLedger = ledger || null
}

export function clearActiveCostCapLedger() {
  _activeLedger = null
  _envLedger = null
  _envLedgerKey = null
}

export function getActiveCostCapLedger() {
  if (_activeLedger) return _activeLedger
  const rawCap = process.env.PHASE5_COST_CAP_INR
  if (rawCap !== undefined && String(rawCap).trim() !== '') {
    const cap = Number(rawCap)
    const fx = Number(process.env.USD_TO_INR_RATE) > 0 ? Number(process.env.USD_TO_INR_RATE) : DEFAULT_USD_TO_INR
    const key = `${cap}|${fx}`
    if (Number.isFinite(cap) && cap >= 0) {
      if (!_envLedger || _envLedgerKey !== key) {
        _envLedger = createPhase5Ledger({ capInr: cap, usdToInr: fx })
        _envLedgerKey = key
      }
      return _envLedger
    }
  }
  return null
}

export function estimateProjectedUsd(model = 'openai/gpt-oss-120b', maxTokens = 4096, messages = []) {
  if (String(model || '').endsWith(':free')) return 0
  const chars = (Array.isArray(messages) ? messages : [])
    .reduce((n, m) => n + String(m?.content || '').length, 0)
  const estInTokens = Math.ceil(chars / 4)
  const estOutTokens = Math.max(256, Math.min(Number(maxTokens) || 2048, 8192))
  // Conservative GPT-OSS 120B OpenRouter rate ($0.15/1M in, $0.60/1M out)
  return (estInTokens * 0.15 + estOutTokens * 0.60) / 1_000_000
}

/**
 * Live pre-flight check invoked inside OpenRouterProvider BEFORE fetch.
 * No-op when neither an active ledger nor PHASE5_COST_CAP_INR is configured.
 */
export function enforceLiveCostCap({ lane = 'openrouter', model = 'unknown', maxTokens = 4096, messages = [], projectedUsd = null } = {}) {
  const ledger = getActiveCostCapLedger()
  if (!ledger) return null
  const estUsd = Number.isFinite(projectedUsd) ? projectedUsd : estimateProjectedUsd(model, maxTokens, messages)
  return ledger.assertWithinCap({ lane, model, projectedUsd: estUsd })
}

export function recordLiveCostCall(entry = {}) {
  const ledger = getActiveCostCapLedger()
  if (!ledger) return null
  return ledger.recordCall(entry)
}

export default {
  DEFAULT_PHASE5_CAP_INR,
  DEFAULT_USD_TO_INR,
  CostCapExceededError,
  createPhase5Ledger,
  setActiveCostCapLedger,
  clearActiveCostCapLedger,
  getActiveCostCapLedger,
  estimateProjectedUsd,
  enforceLiveCostCap,
  recordLiveCostCall,
}
