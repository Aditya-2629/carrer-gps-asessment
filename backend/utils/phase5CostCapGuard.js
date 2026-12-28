/**
 * Phase 5 Cost Cap Guard & OpenRouter Reconciliation Ledger.
 *
 * Planning default: Rs 12 INR hard cap. Actual paid spend requires
 * Aditya's fresh explicit approval before running any live call.
 *
 * Sprint 3 hardening:
 *  - Unknown cost != 0: non-free calls with missing cost metadata compute a
 *    conservative fallback estimate from token counts / maxTokens.
 *  - In-flight reservations: concurrent/parallel calls reserve projected
 *    spend synchronously before fetch so they cannot overshoot the cap.
 *
 * Pure module: zero API calls, zero network I/O.
 */

export const DEFAULT_PHASE5_CAP_INR = 12
export const DEFAULT_USD_TO_INR = 94

// Conservative worst-case fallback rates ($/1M tokens) when OpenRouter omits cost
const FALLBACK_IN_RATE_PER_1M = 0.50
const FALLBACK_OUT_RATE_PER_1M = 2.00

export function estimateFallbackCostUsd({
  model = 'openai/gpt-oss-120b',
  inputTokens = null,
  outputTokens = null,
  maxTokens = 4096,
} = {}) {
  if (String(model || '').endsWith(':free')) return 0
  const estIn = Number.isFinite(inputTokens) && inputTokens >= 0 ? inputTokens : 1500
  const estOut = Number.isFinite(outputTokens) && outputTokens >= 0
    ? outputTokens
    : Math.max(256, Math.min(Number(maxTokens) || 2048, 8192))
  return Number(((estIn * FALLBACK_IN_RATE_PER_1M + estOut * FALLBACK_OUT_RATE_PER_1M) / 1_000_000).toFixed(6))
}

export class CostCapExceededError extends Error {
  constructor({ capInr, spentInr, reservedInr = 0, projectedInr, lane, model }) {
    super(`Cost cap exceeded before "${lane}" (${model}): spent Rs ${spentInr.toFixed(2)} + reserved Rs ${reservedInr.toFixed(2)} + projected Rs ${projectedInr.toFixed(2)} > cap Rs ${capInr.toFixed(2)}. Aborted before issuing call.`)
    this.name = 'CostCapExceededError'
    this.code = 'COST_CAP_EXCEEDED'
    this.capInr = capInr
    this.spentInr = spentInr
    this.reservedInr = reservedInr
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
  const inFlightReservations = new Map()
  let nextReservationSeq = 1

  const totalCostUsd = () => entries.reduce((sum, e) => sum + (Number.isFinite(e.costUsd) ? e.costUsd : 0), 0)
  const totalCostInr = () => totalCostUsd() * fx
  const totalReservedUsd = () => {
    let sum = 0
    for (const r of inFlightReservations.values()) sum += r.usd
    return sum
  }
  const totalReservedInr = () => totalReservedUsd() * fx

  /**
   * Hard pre-flight check: aborts BEFORE issuing the next call if
   * settled + in-flight reserved + projected spend would exceed the INR cap.
   */
  const assertWithinCap = ({ lane = 'unknown', model = 'unknown', projectedUsd = null, maxTokens = 4096, messages = [] } = {}) => {
    const isFree = String(model || '').endsWith(':free')
    const rawEstUsd = isFree
      ? 0
      : (Number.isFinite(projectedUsd) && projectedUsd > 0
          ? projectedUsd
          : estimateProjectedUsd(model, maxTokens, messages))
    const projInr = Math.max(0, rawEstUsd) * fx
    const spentInr = totalCostInr()
    const reservedInr = totalReservedInr()
    if (spentInr + reservedInr + projInr > effectiveCapInr) {
      throw new CostCapExceededError({
        capInr: effectiveCapInr,
        spentInr,
        reservedInr,
        projectedInr: projInr,
        lane,
        model,
      })
    }
    return {
      allowed: true,
      spentInr,
      reservedInr,
      projectedInr: projInr,
      remainingInr: Math.max(0, effectiveCapInr - spentInr - reservedInr),
    }
  }

  /**
   * Synchronously reserves projected cost for an in-flight call so concurrent
   * parallel requests cannot overshoot the cap simultaneously.
   */
  const reserveCost = ({ lane = 'unknown', model = 'unknown', projectedUsd = null, maxTokens = 4096, messages = [] } = {}) => {
    const isFree = String(model || '').endsWith(':free')
    const estUsd = isFree
      ? 0
      : (Number.isFinite(projectedUsd) && projectedUsd > 0
          ? projectedUsd
          : estimateProjectedUsd(model, maxTokens, messages))
    const check = assertWithinCap({ lane, model, projectedUsd: estUsd, maxTokens, messages })
    const reservationId = `res_${nextReservationSeq++}`
    inFlightReservations.set(reservationId, {
      reservationId,
      lane: String(lane || 'unknown'),
      model: String(model || 'unknown'),
      usd: estUsd,
      inr: estUsd * fx,
      createdAt: Date.now(),
    })
    return {
      reservationId,
      reservedUsd: estUsd,
      reservedInr: estUsd * fx,
      spentInr: check.spentInr,
      remainingInr: Math.max(0, effectiveCapInr - check.spentInr - totalReservedInr()),
    }
  }

  const releaseReservation = (reservationId) => {
    if (!reservationId) return false
    return inFlightReservations.delete(reservationId)
  }

  /**
   * Record one exact per-call ledger entry (compatible with OpenRouter Activity logs).
   * Unknown non-free cost is NEVER silently stored as 0 — applies conservative fallback.
   */
  const recordCall = ({
    timestamp = new Date().toISOString(),
    lane = 'unknown',
    purpose = null,
    model = 'unknown',
    provider = 'openrouter',
    isFree = null,
    durationMs = 0,
    inputTokens = null,
    outputTokens = null,
    inTokens = null,
    outTokens = null,
    maxTokens = 4096,
    costUsd = null,
    fallbackReason = null,
    isRetry = null,
    retryAttempt = 0,
    generationId = null,
    reservationId = null,
  } = {}) => {
    if (reservationId) inFlightReservations.delete(reservationId)
    const exactModel = String(model || 'unknown')
    const resolvedIsFree = typeof isFree === 'boolean' ? isFree : exactModel.endsWith(':free')
    const resolvedInTokens = Number.isFinite(inputTokens) ? inputTokens : (Number.isFinite(inTokens) ? inTokens : null)
    const resolvedOutTokens = Number.isFinite(outputTokens) ? outputTokens : (Number.isFinite(outTokens) ? outTokens : null)
    const resolvedRetryAttempt = Number.isFinite(retryAttempt) ? retryAttempt : 0
    const resolvedIsRetry = typeof isRetry === 'boolean' ? isRetry : resolvedRetryAttempt > 0
    const resolvedDurationMs = Number.isFinite(durationMs) && durationMs >= 0 ? Math.round(durationMs) : 0
    let resolvedCostUsd = null
    let costEstimated = false
    let costSource = 'openrouter_actual'

    if (resolvedIsFree) {
      resolvedCostUsd = 0
      costSource = 'free_tier'
    } else if (Number.isFinite(costUsd) && costUsd >= 0) {
      resolvedCostUsd = Number(costUsd)
      costSource = 'openrouter_actual'
    } else {
      resolvedCostUsd = estimateFallbackCostUsd({ model: exactModel, inputTokens: resolvedInTokens, outputTokens: resolvedOutTokens, maxTokens })
      costEstimated = true
      costSource = 'conservative_fallback_estimate'
    }

    const resolvedLane = String(lane || purpose || 'unknown')
    const resolvedPurpose = String(purpose || lane || 'unknown')
    const entry = {
      timestamp,
      lane: resolvedLane,
      purpose: resolvedPurpose,
      durationMs: resolvedDurationMs,
      model: exactModel,
      provider: String(provider || 'openrouter'),
      isFree: resolvedIsFree,
      inputTokens: resolvedInTokens,
      outputTokens: resolvedOutTokens,
      inTokens: resolvedInTokens,
      outTokens: resolvedOutTokens,
      costUsd: resolvedCostUsd,
      costInr: Number((resolvedCostUsd * fx).toFixed(4)),
      costEstimated,
      costSource,
      fallbackReason: fallbackReason ? String(fallbackReason) : null,
      isRetry: resolvedIsRetry,
      retryAttempt: resolvedRetryAttempt,
      generationId: generationId ? String(generationId) : null,
    }
    entries.push(entry)
    return entry
  }

  /**
   * Sprint 5F: Per-lane time & cost aggregator.
   */
  const getPerLaneSummary = () => {
    const map = new Map()
    let totalInr = 0
    for (const e of entries) {
      const key = e.lane || e.purpose || 'unknown'
      if (!map.has(key)) {
        map.set(key, { lane: key, calls: 0, retries: 0, totalTimeMs: 0, totalTokens: 0, costInr: 0 })
      }
      const row = map.get(key)
      row.calls += 1
      if (e.isRetry) row.retries += 1
      row.totalTimeMs += e.durationMs || 0
      row.totalTokens += (e.inTokens || 0) + (e.outTokens || 0)
      row.costInr += e.costInr || 0
      totalInr += e.costInr || 0
    }
    return [...map.values()].map((r) => ({
      ...r,
      costInr: Number(r.costInr.toFixed(4)),
      pctOfSpend: totalInr > 0 ? Number(((r.costInr / totalInr) * 100).toFixed(1)) : 0,
    }))
  }

  const formatPerLaneTable = () => {
    const rows = getPerLaneSummary()
    const header = 'lane | calls | retries | totalTimeMs | totalTokens | costInr | % of spend'
    const sep = '---|---|---|---|---|---|---'
    const body = rows.map((r) => `${r.lane} | ${r.calls} | ${r.retries} | ${r.totalTimeMs} | ${r.totalTokens} | ${r.costInr.toFixed(4)} | ${r.pctOfSpend.toFixed(1)}%`)
    return [header, sep, ...body].join('\n')
  }

  /**
   * Produce OpenRouter Activity-compatible reconciliation summary.
   */
  const getReconciliationSummary = ({ openrouterActivityTotalUsd = null } = {}) => {
    const sumUsd = Number(totalCostUsd().toFixed(6))
    const sumInr = Number((sumUsd * fx).toFixed(2))
    const freeCalls = entries.filter((e) => e.isFree).length
    const paidCalls = entries.filter((e) => !e.isFree).length
    const estimatedCalls = entries.filter((e) => e.costEstimated).length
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
      estimatedCalls,
      fallbackCalls,
      inFlightCount: inFlightReservations.size,
      reservedInr: Number(totalReservedInr().toFixed(4)),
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
    reserveCost,
    releaseReservation,
    recordCall,
    getPerLaneSummary,
    formatPerLaneTable,
    getReconciliationSummary,
    getInFlightCount: () => inFlightReservations.size,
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
  const estInTokens = Math.max(250, Math.ceil(chars / 4))
  const estOutTokens = Math.max(256, Math.min(Number(maxTokens) || 2048, 8192))
  // Conservative GPT-OSS 120B OpenRouter rate ($0.15/1M in, $0.60/1M out)
  return (estInTokens * 0.15 + estOutTokens * 0.60) / 1_000_000
}

/**
 * Live pre-flight check invoked inside OpenRouterProvider / bypass lanes BEFORE fetch.
 * No-op when neither an active ledger nor PHASE5_COST_CAP_INR is configured.
 */
export function enforceLiveCostCap({ lane = 'openrouter', model = 'unknown', maxTokens = 4096, messages = [], projectedUsd = null } = {}) {
  const ledger = getActiveCostCapLedger()
  if (!ledger) return null
  return ledger.assertWithinCap({ lane, model, maxTokens, messages, projectedUsd })
}

export function reserveLiveCostCap({ lane = 'openrouter', model = 'unknown', maxTokens = 4096, messages = [], projectedUsd = null } = {}) {
  const ledger = getActiveCostCapLedger()
  if (!ledger) return null
  return ledger.reserveCost({ lane, model, maxTokens, messages, projectedUsd })
}

export function releaseLiveCostReservation(reservationId) {
  const ledger = getActiveCostCapLedger()
  if (!ledger || !reservationId) return false
  return ledger.releaseReservation(reservationId)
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
  estimateFallbackCostUsd,
  createPhase5Ledger,
  setActiveCostCapLedger,
  clearActiveCostCapLedger,
  getActiveCostCapLedger,
  estimateProjectedUsd,
  enforceLiveCostCap,
  reserveLiveCostCap,
  releaseLiveCostReservation,
  recordLiveCostCall,
}
