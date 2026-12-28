/**
 * Exact LLM usage parsing + cost summarisation.
 *
 * Aditya's rule (22 Dec 2026): tokens/cost must be EXACTLY what the provider
 * API returned — reasoning/thinking tokens included. Never estimate tokens
 * from the words we sent, never fake a zero when usage is missing.
 *
 * - Missing usage  -> token fields are `null`, usageStatus 'missing'.
 * - Provider gave tokens but no cost (Groq/Gemini) -> costUsd `null`,
 *   costStatus 'missing'; a pricing-table estimate may travel separately as
 *   estimatedCostUsd, clearly labelled, and is NEVER summed into totals.
 * - OpenRouter `usage.cost` (usage accounting: request sends
 *   `usage: { include: true }`; streaming final chunk carries the same
 *   object) is the actual charged cost.
 *
 * Reasoning tokens are a subset of completion_tokens on OpenRouter/Groq
 * (billed as output), so total = prompt + completion (or provider total).
 * They are reported separately, never added on top.
 */

// Round58: ['100']/true Number() se asal token/cost fake ban jaata tha
// (exact-cost rule tootta) — asal number ya saaf numeric string hi.
function num58(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string' && /^-?\d+(?:\.\d+)?$/.test(value.trim())) return Number(value.trim())
  return null
}
function toTokenCount(value) {
  if (value === null || value === undefined || value === '') return null
  const n = num58(value)
  if (n === null) return null
  if (!Number.isFinite(n) || n < 0) return null
  return Math.round(n)
}

function toCost(value) {
  if (value === null || value === undefined || value === '') return null
  const n = num58(value)
  if (n === null) return null
  if (!Number.isFinite(n) || n < 0) return null
  return n
}

export function roundUsd(value, digits = 6) {
  const n = num58(value)
  if (n === null) return null
  if (typeof digits !== 'number' || !Number.isInteger(digits) || digits < 0 || digits > 12) digits = 6
  const f = 10 ** digits
  return Math.round(n * f) / f
}

/**
 * Parse an OpenAI-shaped usage object (OpenRouter / Groq chat completions,
 * including the final streaming chunk):
 * { prompt_tokens, completion_tokens, total_tokens, cost?,
 *   prompt_tokens_details: { cached_tokens },
 *   completion_tokens_details: { reasoning_tokens } }
 * Only fields actually present are returned; absent fields stay null.
 */
export function parseOpenAiUsage(usage) {
  if (!usage || typeof usage !== 'object') {
    return {
      promptTokens: null,
      completionTokens: null,
      reasoningTokens: null,
      cachedTokens: null,
      totalTokens: null,
      costUsd: null,
      usageStatus: 'missing',
    }
  }
  const promptTokens = toTokenCount(usage.prompt_tokens)
  const completionTokens = toTokenCount(usage.completion_tokens)
  const reasoningTokens = toTokenCount(usage.completion_tokens_details?.reasoning_tokens)
  const cachedTokens = toTokenCount(usage.prompt_tokens_details?.cached_tokens)
  let totalTokens = toTokenCount(usage.total_tokens)
  if (totalTokens === null && promptTokens !== null && completionTokens !== null) {
    totalTokens = promptTokens + completionTokens
  }
  const costUsd = toCost(usage.cost)
  const hasTokens = promptTokens !== null || completionTokens !== null || totalTokens !== null
  return {
    promptTokens,
    completionTokens,
    reasoningTokens,
    cachedTokens,
    totalTokens,
    costUsd,
    usageStatus: hasTokens ? 'returned' : 'missing',
  }
}

/**
 * Parse Gemini usageMetadata:
 * { promptTokenCount, candidatesTokenCount, thoughtsTokenCount,
 *   cachedContentTokenCount, totalTokenCount }
 * Gemini does not return a charged cost, so costUsd stays null.
 * thoughtsTokenCount (thinking) is billed as output and is already inside
 * totalTokenCount; candidatesTokenCount may exclude thoughts, so completion
 * is reported as candidates + thoughts only when both were returned —
 * otherwise the returned field is kept as-is.
 */
export function parseGeminiUsage(usageMetadata) {
  if (!usageMetadata || typeof usageMetadata !== 'object') {
    return {
      promptTokens: null,
      completionTokens: null,
      reasoningTokens: null,
      cachedTokens: null,
      totalTokens: null,
      costUsd: null,
      usageStatus: 'missing',
    }
  }
  const promptTokens = toTokenCount(usageMetadata.promptTokenCount)
  const candidates = toTokenCount(usageMetadata.candidatesTokenCount)
  const reasoningTokens = toTokenCount(usageMetadata.thoughtsTokenCount)
  const cachedTokens = toTokenCount(usageMetadata.cachedContentTokenCount)
  let totalTokens = toTokenCount(usageMetadata.totalTokenCount)
  const completionTokens =
    candidates !== null && reasoningTokens !== null
      ? candidates + reasoningTokens
      : candidates
  if (totalTokens === null && promptTokens !== null && completionTokens !== null) {
    totalTokens = promptTokens + completionTokens
  }
  const hasTokens = promptTokens !== null || completionTokens !== null || totalTokens !== null
  return {
    promptTokens,
    completionTokens,
    reasoningTokens,
    cachedTokens,
    totalTokens,
    costUsd: null,
    usageStatus: hasTokens ? 'returned' : 'missing',
  }
}

/**
 * Normalise whatever a provider returned into one shape. Accepts a raw
 * OpenAI-shaped `usage`, a Gemini `usageMetadata`, or a pre-parsed `tokens`
 * object ({ prompt, completion, reasoning, cached, total, cost }).
 * Explicit token arguments win over the usage object.
 */
export function normalizeUsage({ usage = null, usageMetadata = null, tokens = null, explicit = {} } = {}) {
  if (!explicit || typeof explicit !== 'object' || Array.isArray(explicit)) explicit = {}
  let parsed
  if (usage && typeof usage === 'object' && Object.keys(usage).length > 0) {
    parsed = parseOpenAiUsage(usage)
  } else if (usageMetadata && typeof usageMetadata === 'object') {
    parsed = parseGeminiUsage(usageMetadata)
  } else if (tokens && typeof tokens === 'object') {
    const promptTokens = toTokenCount(tokens.prompt ?? tokens.promptTokens)
    const completionTokens = toTokenCount(tokens.completion ?? tokens.completionTokens)
    let totalTokens = toTokenCount(tokens.total ?? tokens.totalTokens)
    if (totalTokens === null && promptTokens !== null && completionTokens !== null) {
      totalTokens = promptTokens + completionTokens
    }
    parsed = {
      promptTokens,
      completionTokens,
      reasoningTokens: toTokenCount(tokens.reasoning ?? tokens.reasoningTokens),
      cachedTokens: toTokenCount(tokens.cached ?? tokens.cachedTokens),
      totalTokens,
      costUsd: toCost(tokens.cost ?? tokens.costUsd),
      usageStatus:
        promptTokens !== null || completionTokens !== null || totalTokens !== null
          ? 'returned'
          : 'missing',
    }
  } else {
    parsed = parseOpenAiUsage(null)
  }

  const pick = (explicitValue, parsedValue) => {
    const v = toTokenCount(explicitValue)
    return v !== null ? v : parsedValue
  }
  const promptTokens = pick(explicit.promptTokens, parsed.promptTokens)
  const completionTokens = pick(explicit.completionTokens, parsed.completionTokens)
  const reasoningTokens = pick(explicit.reasoningTokens, parsed.reasoningTokens)
  const cachedTokens = pick(explicit.cachedTokens, parsed.cachedTokens)
  let totalTokens = pick(explicit.totalTokens, parsed.totalTokens)
  if (totalTokens === null && promptTokens !== null && completionTokens !== null) {
    totalTokens = promptTokens + completionTokens
  }
  const explicitCost = toCost(explicit.costUsd)
  const costUsd = explicitCost !== null ? explicitCost : parsed.costUsd
  const hasTokens = promptTokens !== null || completionTokens !== null || totalTokens !== null
  return {
    promptTokens,
    completionTokens,
    reasoningTokens,
    cachedTokens,
    totalTokens,
    costUsd,
    usageStatus: hasTokens ? 'returned' : 'missing',
  }
}

/**
 * Every raw stage the pipeline logs maps into exactly one admin category.
 * Before this map existed, only ~14 stage names were mapped and every other
 * stage (RESUME_ANALYSIS, ASSESSMENT_REPORT, BULLET_BATCH_REWRITE,
 * THOUGHT_LEADERSHIP, REPORT_CHATBOT, market/JD, Jev decisions, ...) fell
 * out of the stage list the admin panel renders — roughly half the spend
 * vanished from the breakdown while staying in the total.
 * Unknown future stages land in 'other', which is always present in the
 * payload when non-empty, so the breakdown sum can never silently drop a call.
 */
const STAGE_CATEGORY_RULES = [
  ['apify', /APIFY|SCRAPE|SCRAPER|INDEED_FALLBACK/],
  ['linkedin', /LINKEDIN|THOUGHT_LEADERSHIP|TITLE_DRIFT/],
  ['actionPlan', /ACTION_PLAN|INTERVIEW_PREP/],
  [
    'resume',
    /RESUME|BULLET|JD_MATCH|MARKET|JD_|SKILL_VALIDATION|EVIDENCE_VALIDATION|KEYWORD|WEAVE/,
  ],
  [
    'synthesis',
    /SYNTHESIS|ASSESSMENT|REPORT|CHATBOT|CHAT_|JEV|DECISION|JUDGE|KNOWLEDGE|LLM_GENERATION|LLM_EXECUTE|GEMINI|GROQ|OPENROUTER/,
  ],
]

export function stageCategoryFor(stage) {
  const key = (typeof stage === 'string' ? stage : '').trim().toUpperCase().replace(/-/g, '_')
  if (!key) return 'other'
  for (const [category, pattern] of STAGE_CATEGORY_RULES) {
    if (pattern.test(key)) return category
  }
  return 'other'
}

function emptyBucket() {
  return {
    costUsd: 0,
    costInr: 0,
    promptTokens: null,
    completionTokens: null,
    reasoningTokens: null,
    cachedTokens: null,
    totalTokens: null,
    calls: 0,
    failedCalls: 0,
    usageMissingCalls: 0,
    unknownCostCalls: 0,
    estimatedCostUsd: 0,
  }
}

function addTokens(bucket, log) {
  const add = (field, value) => {
    const v = toTokenCount(value)
    if (v !== null) bucket[field] = (bucket[field] ?? 0) + v
  }
  add('promptTokens', log.promptTokens)
  add('completionTokens', log.completionTokens)
  add('reasoningTokens', log.reasoningTokens)
  add('cachedTokens', log.cachedTokens)
  add('totalTokens', log.totalTokens)
}

function finalizeBucket(bucket, inrPerUsd) {
  return {
    costUsd: roundUsd(bucket.costUsd),
    costInr: Number((roundUsd(bucket.costUsd) * inrPerUsd).toFixed(2)),
    promptTokens: bucket.promptTokens,
    completionTokens: bucket.completionTokens,
    reasoningTokens: bucket.reasoningTokens,
    cachedTokens: bucket.cachedTokens,
    totalTokens: bucket.totalTokens,
    // Admin frontend (asStageCost) reads `tokens`/`totalTokens` + `costUsd`.
    tokens: bucket.totalTokens,
    calls: bucket.calls,
    failedCalls: bucket.failedCalls,
    usageMissingCalls: bucket.usageMissingCalls,
    unknownCostCalls: bucket.unknownCostCalls,
    estimatedCostUsd: roundUsd(bucket.estimatedCostUsd),
  }
}

/**
 * Summarise LlmCallLog-shaped entries into the admin payload.
 *
 * Guarantee: totalCostUsd is computed as the sum of the per-stage entries
 * (costStageDetails), and the category breakdown (costBreakdown) is the
 * same entries grouped — so stage-wise jod === total by construction.
 * There is no separate saved/estimated total mixed in.
 *
 * Entries with unknown actual cost (costUsd null — Groq/Gemini return
 * tokens but no charge; or usage missing) contribute 0 to the known total
 * and are counted in unknownCostCalls so the UI can say the total is a
 * floor, not the full bill. Estimates are summed separately, never into
 * the total.
 */
export function summarizeCostEntries(logs = [], { inrPerUsd = 94 } = {}) {
  if (!Array.isArray(logs)) logs = []
  const rateNum = num58(inrPerUsd)
  const rate = rateNum !== null && rateNum > 0 ? rateNum : 94
  const byStage = new Map()
  const byCategory = new Map()
  const byProvider = new Map()
  const overall = emptyBucket()

  for (const log of logs || []) {
    if (!log) continue
    const stage = (typeof log.stage === 'string' && log.stage.trim() ? log.stage : 'LLM_GENERATION').trim().toUpperCase().replace(/-/g, '_')
    const category = stageCategoryFor(stage)
    const provider = (typeof log.provider === 'string' && log.provider ? log.provider : 'unknown').toLowerCase()
    if (!byStage.has(stage)) byStage.set(stage, { stage, category, bucket: emptyBucket() })
    if (!byCategory.has(category)) byCategory.set(category, emptyBucket())
    if (!byProvider.has(provider)) byProvider.set(provider, emptyBucket())

    const failed = log.status === 'failed'
    const actualCost = toCost(log.costUsd)
    const estimated = toCost(log.estimatedCostUsd)
    // Historical rows written before usageStatus existed: tokens 0 + cost 0
    // with an error source means usage never came back; a plain 0/0 row is
    // indistinguishable from a free call, so only flag the explicit cases.
    const usageMissing =
      provider !== 'apify' &&
      (log.usageStatus === 'missing' ||
        (log.usageStatus == null && log.costSource === 'openrouter_cost_error'))

    for (const bucket of [overall, byStage.get(stage).bucket, byCategory.get(category), byProvider.get(provider)]) {
      bucket.calls += 1
      if (failed) bucket.failedCalls += 1
      if (usageMissing) bucket.usageMissingCalls += 1
      if (actualCost !== null) bucket.costUsd += actualCost
      else if (!failed) bucket.unknownCostCalls += 1
      if (estimated !== null) bucket.estimatedCostUsd += estimated
      addTokens(bucket, log)
    }
  }

  const costStageDetails = [...byStage.values()]
    .map(({ stage, category, bucket }) => ({ stage, category, ...finalizeBucket(bucket, rate) }))
    .sort((a, b) => b.costUsd - a.costUsd || a.stage.localeCompare(b.stage))

  // Total IS the sum of the stage entries — nothing else enters it.
  const totalCostUsd = roundUsd(costStageDetails.reduce((sum, s) => sum + s.costUsd, 0))

  const costBreakdown = {}
  for (const category of ['resume', 'linkedin', 'synthesis', 'actionPlan', 'apify', 'other']) {
    const bucket = byCategory.get(category)
    if (bucket || category !== 'other') {
      costBreakdown[category] = finalizeBucket(bucket || emptyBucket(), rate)
    }
  }

  const providerTotals = {}
  for (const [provider, bucket] of byProvider.entries()) {
    providerTotals[provider] = finalizeBucket(bucket, rate)
  }
  const openrouterCostUsd = providerTotals.openrouter?.costUsd ?? 0
  // Apify share for the admin cost toggle: actual returned charges only.
  // Rows with null/0 cost are scrapes whose charge was never returned
  // (old call()-return reads) — counted so the UI labels its estimate.
  const apifyCostUsd = providerTotals.apify?.costUsd ?? 0
  const apifyCalls = providerTotals.apify?.calls ?? 0
  const apifyUnknownCostCalls = (logs || []).filter(
    (log) =>
      log &&
      (typeof log.provider === 'string' ? log.provider.toLowerCase() : '') === 'apify' &&
      log.status !== 'failed' &&
      !(typeof log.costUsd === 'number' && log.costUsd > 0)
  ).length

  const totals = finalizeBucket(overall, rate)
  return {
    // Known actual spend only. If unknownCostCalls > 0 this is a floor.
    totalCostUsd,
    totalCostInr: Number((totalCostUsd * rate).toFixed(2)),
    openrouterCostUsd,
    openrouterCostInr: Number((openrouterCostUsd * rate).toFixed(2)),
    apifyCostUsd,
    apifyCostInr: Number((apifyCostUsd * rate).toFixed(2)),
    apifyCalls,
    apifyUnknownCostCalls,
    costBreakdown,
    costStageDetails,
    providerTotals,
    tokenUsage: {
      promptTokens: totals.promptTokens,
      completionTokens: totals.completionTokens,
      reasoningTokens: totals.reasoningTokens,
      cachedTokens: totals.cachedTokens,
      totalTokens: totals.totalTokens,
      usageMissingCalls: totals.usageMissingCalls,
    },
    calls: totals.calls,
    failedCalls: totals.failedCalls,
    usageMissingCalls: totals.usageMissingCalls,
    unknownCostCalls: totals.unknownCostCalls,
    estimatedCostUsd: totals.estimatedCostUsd,
    costComplete: totals.unknownCostCalls === 0,
    inrPerUsd: rate,
  }
}
