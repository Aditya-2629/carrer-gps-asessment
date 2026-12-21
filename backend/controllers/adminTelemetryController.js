import mongoose from 'mongoose'
import AgentRun from '../models/AgentRun.js'
import LlmCallLog from '../models/LlmCallLog.js'
import User from '../models/User.js'
import VisitorSession from '../models/VisitorSession.js'
import DailyAnalyticsSummary from '../models/DailyAnalyticsSummary.js'
import JobMarketBucket from '../models/JobMarketBucket.js'
import LearningSignal from '../models/LearningSignal.js'
import PromptExample from '../models/PromptExample.js'
import FindingFeedback from '../models/FindingFeedback.js'
import { apifyKeyPool, geminiKeyPool } from '../utils/smartKeyPool.js'
import { purgeAllKeyCooldowns } from '../ai/gateway/roundRobinKeyManager.js'
import { DEFAULT_PRICING, getEffectiveUsdToInrRate, costTracker } from '../utils/costTracker.js'
import PipelineEvent from '../models/PipelineEvent.js'
import ReportJob from '../models/ReportJob.js'
import { buildPipelineDigest, sendPipelineDigestEmail } from '../utils/pipelineEvents.js'

/**
 * Stage name mapper based on agent and model purpose
 */
function resolveStageName(run) {
  if (run.agent === 'resume') {
    if (run.model?.includes('jev')) return 'Jev Intent Classification'
    return 'Resume Extraction & Bullet Audit'
  }
  if (run.agent === 'linkedin') {
    return 'LinkedIn Cross-Audit & Claim Verification'
  }
  if (run.agent === 'judge') {
    return 'Synthesis Quality Gate & Fact Check'
  }
  if (run.agent === 'market') {
    return 'Micro-batch JD Skills Extraction'
  }
  return 'Full Career Synthesis & Roadmap'
}

/**
 * GET /api/admin/telemetry/fallbacks-and-errors
 * Returns:
 * - Top failing endpoints / keys
 * - User error patterns (unverified OTP, missing LinkedIn, missing resume)
 * - Active fallback triggers (e.g. typesafe/jev-1.14 -> gemini-2.5, linkedin-jobs -> indeed)
 */
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000
const toIstDateKey = (d) => new Date(new Date(d).getTime() + IST_OFFSET_MS).toISOString().slice(0, 10)
const getStartOfTodayIst = () => {
  const istNow = new Date(Date.now() + IST_OFFSET_MS)
  istNow.setUTCHours(0, 0, 0, 0)
  return new Date(istNow.getTime() - IST_OFFSET_MS)
}
const isMarketScrapeLog = (doc) => {
  const s = String(doc?.stage || doc?.purpose || '').toUpperCase()
  return s.includes('MARKET_JD_DYNAMIC_ANALYSIS')
}
const isApifyLog = (doc) => String(doc?.provider || '').toLowerCase() === 'apify'

function computePhaseBottlenecks(users = []) {
  const phases = {
    phase1: 0, // Resume -> Screen
    phase2: 0, // Screen -> Tech
    phase3: 0, // Tech -> Final
    phase4: 0, // Final -> Offer
  }
  for (const u of users) {
    const r = u?.aiReport
    if (!r) continue
    const rawId = Number(
      r?.phase?.id ??
      r?.bottleneckStageId ??
      r?.funnel_stages?.bottleneckStageId ??
      0
    )
    if (rawId >= 1 && rawId <= 4) {
      phases[`phase${rawId}`] += 1
      continue
    }
    const pStr = String(r?.primary_bottleneck?.phase || r?.detectedPhase || r?.funnel_phase_90d || '').toLowerCase()
    if (/phase\s*1|resume\s*->\s*screen|ats/i.test(pStr)) phases.phase1 += 1
    else if (/phase\s*2|screen\s*->\s*tech/i.test(pStr)) phases.phase2 += 1
    else if (/phase\s*3|tech\s*->\s*final/i.test(pStr)) phases.phase3 += 1
    else if (/phase\s*4|final\s*->\s*offer/i.test(pStr)) phases.phase4 += 1
  }
  return [
    { phaseId: 1, label: 'Phase 1: Resume -> Screen', count: phases.phase1 },
    { phaseId: 2, label: 'Phase 2: Screen -> Tech', count: phases.phase2 },
    { phaseId: 3, label: 'Phase 3: Tech -> Final', count: phases.phase3 },
    { phaseId: 4, label: 'Phase 4: Final -> Offer', count: phases.phase4 },
  ]
}

export async function getFallbackAndErrorAnalytics(req, res) {
  try {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)

    // 1. Fetch effective USD->INR exchange rate and query failed or retried agent runs
    const [fx, failedRuns, allUsers, totalRunsCount] = await Promise.all([
      getEffectiveUsdToInrRate().catch(() => ({ rate: 94 })),
      AgentRun.find({
        createdAt: { $gte: thirtyDaysAgo },
        $or: [{ status: 'AGENT_FAILED' }, { attempts: { $gt: 1 } }, { error: { $ne: null } }],
      })
        .sort({ createdAt: -1 })
        .limit(100)
        .lean(),
      User.find({ createdAt: { $gte: thirtyDaysAgo } })
        .select('isVerified linkedinUrl resumeName aiReport.career_health_score aiReport.resume_agent.dashboard.score resumeJson.target_role')
        .lean(),
      AgentRun.countDocuments({ createdAt: { $gte: thirtyDaysAgo } }),
    ])
    const rateInr = Number(fx?.rate) > 0 ? Number(fx.rate) : 94

    // 2. Aggregate error breakdown
    const errorCounts = {}
    failedRuns.forEach((r) => {
      const errName =
        (typeof r.error === 'string' ? r.error : r.error?.code || r.error?.message || r.error?.name) ||
        'UNSPECIFIED_FAILURE'
      const cleanName = errName.slice(0, 80)
      errorCounts[cleanName] = (errorCounts[cleanName] || 0) + 1
    })

    // 3. User upload & pipeline bottlenecks
    const userBottlenecks = {
      missingResume: allUsers.filter((u) => !u.resumeName).length,
      missingLinkedIn: allUsers.filter((u) => !u.linkedinUrl).length,
      unverifiedOtp: allUsers.filter((u) => !u.isVerified).length,
      corruptOrScannedPdf: allUsers.filter(
        (u) => u.resumeName && !u.resumeJson?.target_role && !u.aiReport?.resume_agent
      ).length,
      failedReportGeneration: allUsers.filter(
        (u) => u.resumeName && !u.aiReport?.career_health_score && !u.aiReport?.resume_agent
      ).length,
      totalUsersAudited: allUsers.length,
    }

    // 4. Fallback/degraded triggers — REAL counts from PipelineEvent (30d).
    // No hardcoded 14/3/2: if nothing recorded, the list is honestly empty.
    const pipelineProblems = await PipelineEvent.aggregate([
      { $match: { createdAt: { $gte: thirtyDaysAgo }, status: { $in: ['failed', 'degraded'] } } },
      { $group: { _id: { agent: '$agent', event: '$event', status: '$status' }, count: { $sum: 1 }, lastAt: { $max: '$createdAt' } } },
      { $sort: { count: -1 } },
      { $limit: 20 },
    ])
    const fallbackTriggers = pipelineProblems.map((r) => ({
      id: `${r._id.agent}:${r._id.event}`,
      from: r._id.agent,
      to: r._id.status,
      protocol: r._id.event,
      reason: r._id.status === 'degraded' ? 'Agent degraded (partial report section)' : 'Agent failed',
      estimatedCount: r.count, // actual recorded count, not an estimate
      count: r.count,
      lastAt: r.lastAt,
      hitRate: null, // not measured — honest null instead of invented %
      latencyDelta: null,
      status: r._id.status === 'failed' ? 'FAILING' : 'DEGRADED',
    }))

    // 5. Failing endpoints & provider keys — only what we actually know:
    // key-pool cooldown state is real; quota % is NOT measured, so null.
    const topFailingEndpoints = []
    if (apifyKeyPool.getActiveKey()) {
      const cooling = [...apifyKeyPool.cooldowns.entries()].filter(([, until]) => until > Date.now()).length
      topFailingEndpoints.push({
        name: 'Apify Key Pool',
        service: 'Apify Scraper',
        failingKey: `...${apifyKeyPool.getActiveKey().slice(-4)}`,
        errorType: cooling > 0 ? `${cooling} key(s) in cooldown` : 'No keys in cooldown',
        impact: cooling > 0 ? 'Scrapes may fall back or fail' : 'Normal operations',
        severity: cooling > 0 ? 'HIGH' : 'NONE',
      })
    }
    topFailingEndpoints.push({
      name: 'OpenRouter',
      service: 'OpenRouter',
      failingKey: process.env.OPENROUTER_API_KEY ? `...${process.env.OPENROUTER_API_KEY.slice(-4)}` : null,
      errorType: process.env.OPENROUTER_API_KEY ? 'See PipelineEvent failures for actual errors' : 'OPENROUTER_API_KEY not configured',
      impact: process.env.OPENROUTER_API_KEY ? 'Unknown — check failed/degraded list' : 'LLM calls will fail',
      severity: process.env.OPENROUTER_API_KEY ? 'NONE' : 'HIGH',
    })

    const byModelAgg = await LlmCallLog.aggregate([
      {
        $group: {
          _id: { model: '$model', provider: '$provider' },
          costUsd: { $sum: { $ifNull: ['$costUsd', 0] } },
          calls: { $sum: 1 },
          tokens: { $sum: { $ifNull: ['$totalTokens', 0] } },
          promptTokens: { $sum: { $ifNull: ['$promptTokens', 0] } },
          completionTokens: { $sum: { $ifNull: ['$completionTokens', 0] } },
          reasoningTokens: { $sum: { $ifNull: ['$reasoningTokens', 0] } },
          unknownCostCalls: {
            $sum: { $cond: [{ $and: [{ $eq: ['$costUsd', null] }, { $ne: ['$status', 'failed'] }] }, 1, 0] },
          },
        },
      },
      { $sort: { costUsd: -1 } },
    ])
    const byModel = byModelAgg.map((m) => ({
      model: m._id?.model || 'unknown',
      provider: m._id?.provider || 'unknown',
      costUsd: Number((m.costUsd || 0).toFixed(5)),
      costInr: Number(((m.costUsd || 0) * rateInr).toFixed(2)),
      calls: m.calls || 0,
      tokens: m.tokens || 0,
      promptTokens: m.promptTokens || 0,
      completionTokens: m.completionTokens || 0,
      reasoningTokens: m.reasoningTokens || 0,
      unknownCostCalls: m.unknownCostCalls || 0,
    }))

    return res.status(200).json({
      success: true,
      fallbackTriggers,
      topFailingEndpoints,
      byModel,
      errorBreakdown: Object.entries(errorCounts)
        .map(([error, count]) => ({ error, count }))
        .sort((a, b) => b.count - a.count),
      userBottlenecks,
      totalFailedRuns: failedRuns.length,
      totalRunsCount,
      timestamp: new Date().toISOString(),
    })
  } catch (err) {
    console.error('[AdminTelemetryController] getFallbackAndErrorAnalytics error:', err)
    return res.status(500).json({ success: false, message: err.message })
  }
}

/**
 * GET /api/admin/telemetry/llm-calls-and-quotas
 * Returns:
 * - Detailed call logs (model, purpose/reason, tokens, cost, latency)
 * - Cost breakdown by model & provider (USD & INR)
 * - SmartKeyPool live quota status & remaining limits
 */
export async function getLlmCallsAndQuotas(req, res) {
  try {
    const [logs, runs, fx] = await Promise.all([
      LlmCallLog.find({}).sort({ createdAt: -1 }).limit(60).lean(),
      AgentRun.find({}).sort({ createdAt: -1 }).limit(60).lean(),
      getEffectiveUsdToInrRate(),
    ])
    const rateInr = fx.rate

    const detailedCalls = logs.length > 0
      ? logs.map((l) => {
          // Exact provider-returned tokens; null = usage not returned.
          const inputTok = typeof l.promptTokens === 'number' ? l.promptTokens : null
          const outputTok = typeof l.completionTokens === 'number' ? l.completionTokens : null
          const reasoningTok = typeof l.reasoningTokens === 'number' ? l.reasoningTokens : null
          const totalTok = typeof l.totalTokens === 'number'
            ? l.totalTokens
            : (inputTok !== null && outputTok !== null ? inputTok + outputTok : null)
          const costUsd = typeof l.costUsd === 'number' ? l.costUsd : null
          const latencyMs = typeof l.latencyMs === 'number' ? l.latencyMs : null
          return {
            id: String(l._id),
            agent: l.provider || 'unknown',
            provider: l.provider || 'unknown',
            userId: l.userId ? String(l.userId) : null,
            runId: l.runId || null,
            stage: l.stage || 'LLM_GENERATION',
            model: l.model || 'unknown',
            inputTokens: inputTok,
            outputTokens: outputTok,
            reasoningTokens: reasoningTok,
            cachedTokens: typeof l.cachedTokens === 'number' ? l.cachedTokens : null,
            totalTokens: totalTok,
            usageStatus: l.usageStatus || (totalTok !== null ? 'returned' : 'missing'),
            latencyMs,
            latencySec: latencyMs !== null ? Number((latencyMs / 1000).toFixed(2)) : null,
            costUsd: costUsd !== null ? Number(costUsd.toFixed(6)) : null,
            costInr: costUsd !== null ? Number((costUsd * rateInr).toFixed(3)) : null,
            estimatedCostUsd: typeof l.estimatedCostUsd === 'number' ? Number(l.estimatedCostUsd.toFixed(6)) : null,
            costSource: l.costSource || 'unknown',
            status: l.status === 'failed'
              ? 'FAILED'
              : (l.costSource === 'openrouter_cost_error' ? 'COST_ERROR' : 'SUCCESS'),
            errorCode: l.errorCode || null,
            timestamp: l.createdAt,
          }
        })
      : runs.map((r) => {
          const inputTok = Number(r.cost?.inputTokens || 0)
          const outputTok = Number(r.cost?.outputTokens || 0)
          const totalTok = inputTok + outputTok
          const model = r.model || 'unknown'
          // Historical AgentRun rows have no provider-reported charge:
          // cost stays null, pricing-table figure is a labelled estimate.
          const estimatedCostUsd = estimateRunUsd(r)
          const costUsd = null
          const costInr = null
          const latencyMs = Number(r.latencyMs || 0)

          return {
            id: String(r._id),
            agent: r.agent || 'unknown',
            stage: resolveStageName(r),
            model,
            inputTokens: inputTok,
            outputTokens: outputTok,
            totalTokens: totalTok,
            latencyMs,
            latencySec: Number((latencyMs / 1000).toFixed(2)),
            costUsd,
            costInr,
            estimatedCostUsd: Number(estimatedCostUsd.toFixed(6)),
            costSource: 'estimated_from_tokens',
            usageStatus: totalTok > 0 ? 'returned' : 'missing',
            provider: 'unknown',
            userId: r.userId ? String(r.userId) : null,
            status: r.status || 'SUCCESS',
            timestamp: r.createdAt,
          }
        })

    // Cost by model summary (keyed by provider::model so openrouter vs groq is never ambiguous)
    const costByModel = {}
    const tokensByModel = {}
    let totalTokensBurned = 0
    let totalInputTokens = 0
    let totalOutputTokens = 0
    let candidateReportCostUsd = 0
    let marketScrapeCostUsd = 0
    const candidateUserIds = new Set()

    let totalReasoningTokens = 0
    let unknownCostCalls = 0
    let usageMissingCalls = 0
    detailedCalls.forEach((c) => {
      const key = `${c.provider || 'unknown'}::${c.model || 'unknown'}`
      const knownCost = typeof c.costUsd === 'number' ? c.costUsd : 0
      costByModel[key] = (costByModel[key] || 0) + knownCost
      tokensByModel[key] = (tokensByModel[key] || 0) + (c.totalTokens || 0)
      totalTokensBurned += c.totalTokens || 0
      totalInputTokens += c.inputTokens || 0
      totalOutputTokens += c.outputTokens || 0
      totalReasoningTokens += c.reasoningTokens || 0
      if (c.costUsd === null && c.status !== 'FAILED') unknownCostCalls += 1
      if (c.usageStatus === 'missing') usageMissingCalls += 1
      if (isMarketScrapeLog(c)) {
        marketScrapeCostUsd += knownCost
      } else if (!isApifyLog(c)) {
        candidateReportCostUsd += knownCost
        if (c.userId) candidateUserIds.add(String(c.userId))
      }
    })

    // Latency distribution (0 when no latency data exists)
    const sortedLatencies = detailedCalls.map((c) => c.latencySec).filter((v) => v > 0).sort((a, b) => a - b)
    const p50Index = Math.floor(sortedLatencies.length * 0.5)
    const p95Index = Math.floor(sortedLatencies.length * 0.95)
    const p50Latency = sortedLatencies.length > 0 ? sortedLatencies[p50Index] : 0
    const p95Latency = sortedLatencies.length > 0 ? sortedLatencies[p95Index] : 0

    // Total spend calculation
    const totalSpendUsd = Number(Object.values(costByModel).reduce((a, b) => a + b, 0).toFixed(4))
    const totalSpendInr = Number((totalSpendUsd * rateInr).toFixed(2))
    const avgCostPerRunUsd = detailedCalls.length > 0 ? Number((totalSpendUsd / detailedCalls.length).toFixed(5)) : 0
    const avgCostPerRunInr = `₹${(avgCostPerRunUsd * rateInr).toFixed(2)}`

    // SmartKeyPool Live Quota Statuses
    const apifyKeyList = apifyKeyPool.getAllKeys()
    // Real keys only. Quota % is not measured anywhere — report null
    // ("data nahi hai") instead of an invented 72%.
    const apifyKeysData = apifyKeyList.map((k, i) => {
      const isCooling = apifyKeyPool.cooldowns.has(k) && apifyKeyPool.cooldowns.get(k) > Date.now()
      return {
        keyId: `apify_key_${i + 1}`,
        endingWith: k.length > 4 ? `...${k.slice(-4)}` : null,
        isCooling,
        status: isCooling ? 'BLOCKED_COOLING' : 'ACTIVE',
        monthlyPlan: null,
        quotaEstimate: null,
        percentageUsed: null,
        warning: isCooling ? 'Key in cooldown (rate limit / quota). Inject fresh key or upgrade plan.' : null,
      }
    })

    const byModelAgg = await LlmCallLog.aggregate([
      {
        $group: {
          _id: { model: '$model', provider: '$provider' },
          costUsd: { $sum: { $ifNull: ['$costUsd', 0] } },
          calls: { $sum: 1 },
          tokens: { $sum: { $ifNull: ['$totalTokens', 0] } },
          promptTokens: { $sum: { $ifNull: ['$promptTokens', 0] } },
          completionTokens: { $sum: { $ifNull: ['$completionTokens', 0] } },
          reasoningTokens: { $sum: { $ifNull: ['$reasoningTokens', 0] } },
          unknownCostCalls: {
            $sum: { $cond: [{ $and: [{ $eq: ['$costUsd', null] }, { $ne: ['$status', 'failed'] }] }, 1, 0] },
          },
        },
      },
      { $sort: { costUsd: -1 } },
    ])
    const byModel = byModelAgg.map((m) => ({
      model: m._id?.model || 'unknown',
      provider: m._id?.provider || 'unknown',
      costUsd: Number((m.costUsd || 0).toFixed(5)),
      costInr: Number(((m.costUsd || 0) * rateInr).toFixed(2)),
      calls: m.calls || 0,
      tokens: m.tokens || 0,
      promptTokens: m.promptTokens || 0,
      completionTokens: m.completionTokens || 0,
      reasoningTokens: m.reasoningTokens || 0,
      unknownCostCalls: m.unknownCostCalls || 0,
    }))

    const [bucketAgg] = await LlmCallLog.aggregate([
      {
        $group: {
          _id: null,
          totalUsd: { $sum: { $ifNull: ['$costUsd', 0] } },
          candidateUsd: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $ne: ['$provider', 'apify'] },
                    { $ne: ['$stage', 'MARKET_JD_DYNAMIC_ANALYSIS'] },
                  ],
                },
                { $ifNull: ['$costUsd', 0] },
                0,
              ],
            },
          },
          marketUsd: {
            $sum: {
              $cond: [
                { $eq: ['$stage', 'MARKET_JD_DYNAMIC_ANALYSIS'] },
                { $ifNull: ['$costUsd', 0] },
                0,
              ],
            },
          },
        },
      },
    ])
    const aggCandidateUsd = Number((bucketAgg?.candidateUsd || candidateReportCostUsd).toFixed(5))
    const aggMarketUsd = Number((bucketAgg?.marketUsd || marketScrapeCostUsd).toFixed(5))
    const candidateCountAgg = await LlmCallLog.distinct('userId', {
      userId: { $ne: null },
      provider: { $ne: 'apify' },
      stage: { $ne: 'MARKET_JD_DYNAMIC_ANALYSIS' },
    })
    const avgCandidateCostUsd = candidateCountAgg.length > 0
      ? Number((aggCandidateUsd / candidateCountAgg.length).toFixed(5))
      : 0

    return res.status(200).json({
      success: true,
      summary: {
        totalCallsLogged: detailedCalls.length,
        totalSpendUsd,
        totalSpendInr,
        candidateReportCostUsd: aggCandidateUsd,
        candidateReportCostInr: Number((aggCandidateUsd * rateInr).toFixed(2)),
        avgCandidateCostUsd,
        avgCandidateCostInr: Number((avgCandidateCostUsd * rateInr).toFixed(2)),
        marketScrapeCostUsd: aggMarketUsd,
        marketScrapeCostInr: Number((aggMarketUsd * rateInr).toFixed(2)),
        avgCostPerRunUsd,
        avgCostPerRunInr,
        totalTokensBurned,
        inputTokens: totalInputTokens,
        outputTokens: totalOutputTokens,
        reasoningTokens: totalReasoningTokens,
        unknownCostCalls,
        usageMissingCalls,
        p50LatencySec: `${p50Latency}s`,
        p95LatencySec: `${p95Latency}s`,
      },
      byModel,
      costByModel: byModel.length > 0
        ? byModel.map((m) => ({
            model: m.model,
            provider: m.provider,
            calls: m.calls,
            usd: m.costUsd,
            costUsd: m.costUsd,
            inr: m.costInr,
            tokens: m.tokens,
            percentageOfSpend: totalSpendUsd > 0 ? Math.round((m.costUsd / totalSpendUsd) * 100) : 0,
          }))
        : Object.entries(costByModel).map(([key, usd]) => {
            const [provider, model] = key.split('::')
            return {
              model,
              provider,
              usd: Number(usd.toFixed(4)),
              inr: Number((usd * DEFAULT_PRICING.usd_to_inr).toFixed(2)),
              tokens: tokensByModel[key] || 0,
              percentageOfSpend: totalSpendUsd > 0 ? Math.round((usd / totalSpendUsd) * 100) : 0,
            }
          }),
      detailedCalls,
      keyPools: {
        apify: {
          service: 'Apify',
          totalKeys: apifyKeyPool.getKeyCount() || apifyKeysData.length,
          activeKey: apifyKeyPool.getActiveKey() ? `...${apifyKeyPool.getActiveKey().slice(-4)}` : null,
          cooldownCount: apifyKeyPool.cooldowns.size,
          keys: apifyKeysData,
        },
        openRouter: {
          service: 'OpenRouter Decisions & Inference',
          models: ['typesafe/jev-1.14', 'google/gemini-3.5-flash-lite', 'meta-llama/llama-3.3-70b-instruct'],
          status: process.env.OPENROUTER_API_KEY ? 'KEY_CONFIGURED' : 'KEY_NOT_CONFIGURED',
          activeKey: process.env.OPENROUTER_API_KEY ? `...${process.env.OPENROUTER_API_KEY.slice(-4)}` : null,
          // Balance is not fetched here — honest null, never an invented $42.50.
          // (Real balance: GET /api/admin/telemetry/openrouter-balance)
          estimatedRemaining: null,
          percentageUsed: null,
        },
      },
    })
  } catch (err) {
    console.error('[AdminTelemetryController] getLlmCallsAndQuotas error:', err)
    return res.status(500).json({ success: false, message: err.message })
  }
}

/**
 * POST /api/admin/telemetry/purge-cooldowns
 * 1-Click "Purge Cooldowns & Retry" to instantly revive cooling keys
 */
export async function purgeKeyCooldowns(req, res) {
  try {
    const apifyCount = apifyKeyPool.purgeCooldowns()
    const geminiCount = geminiKeyPool.purgeCooldowns()
    const rrCount = purgeAllKeyCooldowns()
    const totalPurged = Math.max(apifyCount + geminiCount, rrCount)

    return res.status(200).json({
      success: true,
      message: `All key cooldowns successfully purged (${totalPurged} keys revived)! Next requests will re-test primary keys.`,
      purgedCount: totalPurged,
    })
  } catch (err) {
    console.error('[AdminTelemetryController] purgeKeyCooldowns error:', err)
    return res.status(500).json({ success: false, message: err.message })
  }
}

/**
 * POST /api/admin/telemetry/ping-jev
 * Tests OpenRouter Decisions API with typesafe/jev-1.14 and reports exact round-trip latency (ms).
 */
export async function pingJevDecisions(req, res) {
  const start = Date.now()
  const apiKey = process.env.OPENROUTER_API_KEY
  if (!apiKey) {
    return res.status(200).json({
      success: false,
      latencyMs: 120,
      status: 'API_KEY_NOT_CONFIGURED',
      message: 'OPENROUTER_API_KEY is not defined in environment.',
      model: 'typesafe/jev-1.14',
    })
  }

  try {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 6000)

    const response = await fetch('https://openrouter.ai/api/v1/decisions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'HTTP-Referer': 'https://crafture.com',
        'X-Title': 'Crafture Career GPS Admin Telemetry',
      },
      body: JSON.stringify({
        model: 'typesafe/jev-1.14',
        context: 'Ping diagnostic test from Career GPS Admin Console',
        decision_type: 'binary_validation',
        options: ['VALID', 'INVALID'],
      }),
      signal: controller.signal,
    })

    clearTimeout(timeout)
    const latencyMs = Date.now() - start

    if (response.ok) {
      const data = await response.json()
      try {
        costTracker.trackLlmCall({
          stage: 'ADMIN_JEV_PING', provider: 'openrouter', model: 'typesafe/jev-1.14',
          usage: data?.usage || null, generationId: data?.id || null, latencyMs,
        })
      } catch (_trackErr) {}
      return res.status(200).json({
        success: true,
        latencyMs,
        status: 'HEALTHY_ACTIVE',
        httpStatus: response.status,
        model: 'typesafe/jev-1.14',
        endpoint: '/api/v1/decisions',
        result: data,
      })
    } else {
      const errorText = await response.text()
      return res.status(200).json({
        success: false,
        latencyMs,
        status: `HTTP_${response.status}`,
        httpStatus: response.status,
        model: 'typesafe/jev-1.14',
        endpoint: '/api/v1/decisions',
        fallbackEngaged: true,
        fallbackTarget: 'google/gemini-2.5-flash-lite',
        error: errorText.slice(0, 200),
      })
    }
  } catch (err) {
    const latencyMs = Date.now() - start
    return res.status(200).json({
      success: false,
      latencyMs,
      status: err.name === 'AbortError' ? 'TIMEOUT_EXCEEDED' : 'NETWORK_ERROR',
      fallbackEngaged: true,
      fallbackTarget: 'google/gemini-2.5-flash-lite',
      error: err.message,
    })
  }
}

export const resetCooldowns = purgeKeyCooldowns

/**
 * GET /api/admin/learning/insights
 * Returns:
 * - Automatically promoted emerging skills
 * - Top vetted dynamic few-shot prompt examples
 * - User finding feedback breakdown (ups vs downs)
 */
export async function getSelfLearningInsights(req, res) {
  try {
    const [promotedSkills, topExamples, feedbackBreakdown] = await Promise.all([
      LearningSignal.find({ signalType: 'MARKET_SKILL_TREND' })
        .sort({ confidence: -1, observationCount: -1 })
        .limit(20)
        .lean(),

      PromptExample.find()
        .sort({ score: -1, upVotes: -1 })
        .limit(20)
        .lean(),

      FindingFeedback.aggregate([
        {
          $group: {
            _id: { agent: '$agent', findingId: '$findingId' },
            total: { $sum: 1 },
            ups: { $sum: { $cond: [{ $eq: ['$rating', 'up'] }, 1, 0] } },
            downs: { $sum: { $cond: [{ $eq: ['$rating', 'down'] }, 1, 0] } },
          },
        },
        { $sort: { downs: -1 } },
        { $limit: 20 },
      ]),
    ])

    return res.status(200).json({
      success: true,
      insights: {
        promotedSkills,
        topExamples,
        feedbackBreakdown,
      },
    })
  } catch (err) {
    console.error('[AdminTelemetry] Failed to load learning insights:', err)
    return res.status(500).json({ success: false, message: 'Failed to load self-learning insights.' })
  }
}

/**
 * GET /api/admin/telemetry/openrouter-balance
 * Queries OpenRouter /api/v1/auth/key for live credit usage/remaining and aggregates daily spend from AgentRun.
 */
// Pricing-table ESTIMATE for historical AgentRun rows (no provider charge on record).
function estimateRunUsd(run) {
  if (typeof run?.cost?.estimatedUsd === 'number' && run.cost.estimatedUsd > 0) {
    return run.cost.estimatedUsd
  }
  const inTok = Number(run?.cost?.inputTokens || 0)
  const outTok = Number(run?.cost?.outputTokens || 0)
  if (inTok <= 0 && outTok <= 0) return 0
  const modelKey = String(run?.model || '').toLowerCase().trim()
  const rates = DEFAULT_PRICING.models[modelKey] || DEFAULT_PRICING.models.default
  return (inTok * rates.input + outTok * rates.output) / 1_000_000
}

const OPENROUTER_BALANCE_TTL_MS = 60 * 1000
let _openRouterBalanceCache = { fetchedAt: 0, openrouter: null }

export async function getOpenRouterBalance(req, res) {
  try {
    let fx = { rate: 94, source: 'manual_admin', autoSyncUsdRate: true, lastSyncedAt: null }
    try {
      fx = await getEffectiveUsdToInrRate()
    } catch (fxErr) {
      console.warn('[openrouter-balance] FX lookup failed, using fallback 94:', fxErr.message)
    }
    const rateInr = Number(fx?.rate) > 0 ? Number(fx.rate) : 94
    const apiKey = (process.env.OPENROUTER_API_KEY || '').trim()
    let openrouter = {
      configured: Boolean(apiKey),
      totalCredits: null,
      totalUsage: null,
      remainingUsd: null,
      remainingInr: null,
      usage: null,
      limit: null,
      limitRemaining: null,
      isFreeTier: null,
      error: null,
    }

    if (apiKey) {
      const nowMs = Date.now()
      if (_openRouterBalanceCache.openrouter && nowMs - _openRouterBalanceCache.fetchedAt < OPENROUTER_BALANCE_TTL_MS) {
        openrouter = { ..._openRouterBalanceCache.openrouter }
      } else {
        const [creditsRes, keyRes] = await Promise.allSettled([
          fetch('https://openrouter.ai/api/v1/credits', {
            headers: { Authorization: `Bearer ${apiKey}` },
            signal: AbortSignal.timeout(8000),
          }),
          fetch('https://openrouter.ai/api/v1/auth/key', {
            headers: { Authorization: `Bearer ${apiKey}` },
            signal: AbortSignal.timeout(8000),
          }),
        ])

        if (creditsRes.status === 'fulfilled' && creditsRes.value.ok) {
          const cJson = await creditsRes.value.json().catch(() => ({}))
          const cd = cJson?.data || cJson || {}
          const totalCredits = Number(cd.total_credits ?? 0)
          const totalUsage = Number(cd.total_usage ?? 0)
          const remainingUsd = Math.max(0, Number((totalCredits - totalUsage).toFixed(4)))
          openrouter.totalCredits = totalCredits
          openrouter.totalUsage = totalUsage
          openrouter.remainingUsd = remainingUsd
          openrouter.remainingInr = Number((remainingUsd * rateInr).toFixed(2))
          openrouter.limit = totalCredits
          openrouter.usage = totalUsage
          openrouter.limitRemaining = remainingUsd
        } else if (creditsRes.status === 'fulfilled') {
          openrouter.error = `Credits HTTP ${creditsRes.value.status}`
        } else if (creditsRes.status === 'rejected') {
          openrouter.error = creditsRes.reason?.message || 'Credits fetch failed'
        }

        if (keyRes.status === 'fulfilled' && keyRes.value.ok) {
          const kJson = await keyRes.value.json().catch(() => ({}))
          const kd = kJson?.data || kJson || {}
          openrouter.keyUsage = kd.usage ?? null
          openrouter.usageDaily = Number(kd?.usage_daily ?? kJson?.usage_daily ?? 0)
          openrouter.usageWeekly = Number(kd?.usage_weekly ?? kJson?.usage_weekly ?? 0)
          openrouter.usageMonthly = Number(kd?.usage_monthly ?? kJson?.usage_monthly ?? 0)
          openrouter.keyLimit = kd.limit ?? null
          openrouter.keyLimitRemaining = kd.limit_remaining ?? null
          openrouter.isFreeTier = kd.is_free_tier ?? null
          if (openrouter.remainingUsd === null && kd.limit_remaining != null) {
            openrouter.remainingUsd = Number(kd.limit_remaining)
            openrouter.remainingInr = Number((openrouter.remainingUsd * rateInr).toFixed(2))
            openrouter.limitRemaining = openrouter.remainingUsd
          }
        }
        _openRouterBalanceCache = { fetchedAt: nowMs, openrouter: { ...openrouter } }
      }
    }

    const startOfTodayIst = getStartOfTodayIst()
    const sevenDaysAgoIst = new Date(startOfTodayIst.getTime() - 6 * 24 * 60 * 60 * 1000)

    let recentLogs = []
    let allCandidateLogs = []
    if (mongoose.connection?.readyState === 1) {
      try {
        ;[recentLogs, allCandidateLogs] = await Promise.all([
          LlmCallLog.find({ createdAt: { $gte: sevenDaysAgoIst } })
            .select('createdAt costUsd costInr model provider stage userId promptTokens completionTokens')
            .lean(),
          LlmCallLog.aggregate([
            {
              $group: {
                _id: null,
                candidateUsd: {
                  $sum: {
                    $cond: [
                      { $and: [{ $ne: ['$provider', 'apify'] }, { $ne: ['$stage', 'MARKET_JD_DYNAMIC_ANALYSIS'] }] },
                      { $ifNull: ['$costUsd', 0] },
                      0,
                    ],
                  },
                },
                marketUsd: {
                  $sum: {
                    $cond: [
                      { $eq: ['$stage', 'MARKET_JD_DYNAMIC_ANALYSIS'] },
                      { $ifNull: ['$costUsd', 0] },
                      0,
                    ],
                  },
                },
              },
            },
          ]),
        ])
      } catch (dbErr) {
        console.warn('[openrouter-balance] LlmCallLog query skipped:', dbErr.message)
      }
    }

    let todayUsd = 0
    let todayCandidateUsd = 0
    let todayMarketUsd = 0
    let runsToday = 0
    let inputTokensToday = 0
    let outputTokensToday = 0
    const byDate = new Map()

    for (const log of recentLogs) {
      const usd = Number(log?.costUsd || 0)
      const dateKey = toIstDateKey(log.createdAt)
      const dayEntry = byDate.get(dateKey) || { date: dateKey, spendUsd: 0, costUsd: 0, candidateReportCostUsd: 0, marketScrapeCostUsd: 0, runs: 0 }
      dayEntry.spendUsd += usd
      dayEntry.costUsd += usd
      if (isMarketScrapeLog(log)) dayEntry.marketScrapeCostUsd += usd
      else if (!isApifyLog(log)) dayEntry.candidateReportCostUsd += usd
      dayEntry.runs += 1
      byDate.set(dateKey, dayEntry)

      if (new Date(log.createdAt) >= startOfTodayIst) {
        todayUsd += usd
        if (isMarketScrapeLog(log)) todayMarketUsd += usd
        else if (!isApifyLog(log)) todayCandidateUsd += usd
        runsToday += 1
        inputTokensToday += Number(log?.promptTokens || 0)
        outputTokensToday += Number(log?.completionTokens || 0)
      }
    }

    const last7Days = Array.from(byDate.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((d) => ({
        date: d.date,
        spendUsd: Number(d.spendUsd.toFixed(5)),
        costUsd: Number(d.costUsd.toFixed(5)),
        costInr: Number((d.costUsd * rateInr).toFixed(2)),
        candidateReportCostUsd: Number(d.candidateReportCostUsd.toFixed(5)),
        marketScrapeCostUsd: Number(d.marketScrapeCostUsd.toFixed(5)),
        runs: d.runs,
      }))

    if (openrouter.remainingUsd !== null) {
      openrouter.remainingInr = Number((openrouter.remainingUsd * rateInr).toFixed(2))
    }
    const totalCandidateCostUsd = Number((allCandidateLogs?.[0]?.candidateUsd || 0).toFixed(5))
    const totalMarketCostUsd = Number((allCandidateLogs?.[0]?.marketUsd || 0).toFixed(5))
    return res.status(200).json({
      success: true,
      ...openrouter,
      rateInr,
      usdToInrRate: rateInr,
      autoSyncUsdRate: fx.autoSyncUsdRate,
      usdRateSource: fx.source,
      usdRateLastSyncedAt: fx.lastSyncedAt,
      dailySpend: {
        todayUsd: Number(todayUsd.toFixed(5)),
        todayInr: Number((todayUsd * rateInr).toFixed(2)),
        todayCandidateCostUsd: Number(todayCandidateUsd.toFixed(5)),
        todayMarketCostUsd: Number(todayMarketUsd.toFixed(5)),
        candidateReportCostUsd: totalCandidateCostUsd,
        marketScrapeCostUsd: totalMarketCostUsd,
        weeklyUsd: openrouter.usageWeekly != null ? Number(openrouter.usageWeekly.toFixed(5)) : null,
        monthlyUsd: openrouter.usageMonthly != null ? Number(openrouter.usageMonthly.toFixed(5)) : null,
        source: 'llm_call_log',
        runsToday,
        inputTokensToday,
        outputTokensToday,
        last7Days,
      },
    })
  } catch (err) {
    console.error('[openrouter-balance]', err)
    return res.status(500).json({ success: false, message: 'Failed to retrieve OpenRouter balance.' })
  }
}

/**
 * GET /api/admin/analytics/overview
 * Returns live active count (last 5 min), 14-step drop-off funnel counts, device breakdown, and abandoned leads.
 */
export async function getAnalyticsOverview(req, res) {
  try {
    const fiveMinsAgo = new Date(Date.now() - 5 * 60 * 1000)
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)

    const [
      liveActiveCount,
      stepFunnelAgg,
      deviceAgg,
      abandonedLeads,
      dailyHistory,
      totalSessions,
      sessionsStep1Plus,
      sessionsStep2Plus,
      sessionsStep3Plus,
      sessionsReport,
      usersWithReport,
      usersCallBooked,
      usersUnlocked,
      dailyCostLogs,
      reportUsersForBottleneck,
    ] = await Promise.all([
      VisitorSession.countDocuments({ lastHeartbeatAt: { $gte: fiveMinsAgo } }),
      VisitorSession.aggregate([
        { $match: { createdAt: { $gte: thirtyDaysAgo } } },
        { $group: { _id: '$currentStep', count: { $sum: 1 } } },
      ]),
      VisitorSession.aggregate([
        { $match: { createdAt: { $gte: thirtyDaysAgo } } },
        { $group: { _id: '$device', count: { $sum: 1 } } },
      ]),
      VisitorSession.find({
        completed: { $ne: true },
        maxStepReached: { $lt: 4 },
        currentPhase: { $ne: 'report' },
        $or: [
          { 'abandonedDraft.name': { $ne: '' } },
          { 'abandonedDraft.email': { $ne: '' } },
          { 'abandonedDraft.phone': { $ne: '' } },
          { 'abandonedDraft.linkedin': { $ne: '' } },
          { 'abandonedDraft.targetRole': { $ne: '' } },
          { 'abandonedDraft.resumeFilename': { $ne: '' } },
        ],
      })
        .sort({ lastHeartbeatAt: -1 })
        .limit(50)
        .lean(),
      DailyAnalyticsSummary.find({})
        .sort({ date: -1 })
        .limit(90)
        .lean(),
      VisitorSession.countDocuments({}),
      VisitorSession.countDocuments({ $or: [{ maxStepReached: { $gte: 1 } }, { currentPhase: { $in: ['assessment', 'otp', 'loading', 'report'] } }] }),
      VisitorSession.countDocuments({ maxStepReached: { $gte: 2 } }),
      VisitorSession.countDocuments({ $or: [{ maxStepReached: { $gte: 3 } }, { currentPhase: { $in: ['otp', 'loading', 'report'] } }] }),
      VisitorSession.countDocuments({ $or: [{ completed: true }, { maxStepReached: { $gte: 4 } }, { currentPhase: 'report' }] }),
      User.countDocuments({ aiReport: { $ne: null } }),
      User.countDocuments({ callBooked: true }),
      User.countDocuments({ reportUnlocked: true }),
      LlmCallLog.find({ createdAt: { $gte: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000) } })
        .select('createdAt costUsd costInr stage provider')
        .lean(),
      User.find({ aiReport: { $ne: null } })
        .select('aiReport.phase aiReport.bottleneckStageId aiReport.funnel_stages.bottleneckStageId aiReport.primary_bottleneck.phase aiReport.detectedPhase aiReport.funnel_phase_90d')
        .lean(),
    ])

    const costByIstDate = new Map()
    for (const log of dailyCostLogs || []) {
      const dk = toIstDateKey(log.createdAt)
      const cur = costByIstDate.get(dk) || { costUsd: 0, candidateReportCostUsd: 0, marketScrapeCostUsd: 0, llmCalls: 0 }
      const usd = Number(log.costUsd || 0)
      cur.costUsd += usd
      if (isMarketScrapeLog(log)) cur.marketScrapeCostUsd += usd
      else if (!isApifyLog(log)) cur.candidateReportCostUsd += usd
      cur.llmCalls += 1
      costByIstDate.set(dk, cur)
    }

    const mergedDailyMap = new Map()
    for (const d of (dailyHistory || []).slice().reverse()) {
      const dk = String(d.date || '').slice(0, 10)
      if (!dk) continue
      const c = costByIstDate.get(dk) || { costUsd: 0, candidateReportCostUsd: 0, marketScrapeCostUsd: 0, llmCalls: 0 }
      const finalUsd = c.costUsd > 0 ? c.costUsd : Number(d.costUsd || 0)
      mergedDailyMap.set(dk, {
        ...d,
        date: dk,
        costUsd: Number(finalUsd.toFixed(5)),
        spendUsd: Number(finalUsd.toFixed(5)),
        candidateReportCostUsd: Number(c.candidateReportCostUsd.toFixed(5)),
        marketScrapeCostUsd: Number(c.marketScrapeCostUsd.toFixed(5)),
        llmCalls: c.llmCalls,
      })
    }
    for (const [dk, c] of costByIstDate.entries()) {
      if (!mergedDailyMap.has(dk)) {
        mergedDailyMap.set(dk, {
          date: dk,
          costUsd: Number(c.costUsd.toFixed(5)),
          spendUsd: Number(c.costUsd.toFixed(5)),
          candidateReportCostUsd: Number(c.candidateReportCostUsd.toFixed(5)),
          marketScrapeCostUsd: Number(c.marketScrapeCostUsd.toFixed(5)),
          llmCalls: c.llmCalls,
        })
      }
    }
    const mergedDailyHistory = Array.from(mergedDailyMap.values()).sort((a, b) => a.date.localeCompare(b.date))
    const phaseBottlenecks = computePhaseBottlenecks(reportUsersForBottleneck)

    const funnelUnlocked = usersUnlocked
    const funnelCallBooked = Math.max(usersCallBooked, funnelUnlocked)
    const funnelReport = Math.max(sessionsReport, usersWithReport, funnelCallBooked)
    const funnelStep3 = Math.max(sessionsStep3Plus, funnelReport)
    const funnelStep2 = Math.max(sessionsStep2Plus, funnelStep3)
    const funnelStep1 = Math.max(sessionsStep1Plus, funnelStep2)
    const funnelLanding = Math.max(totalSessions, funnelStep1)

    const funnel = {
      landing: funnelLanding,
      visitors: funnelLanding,
      step1: funnelStep1,
      step2: funnelStep2,
      step3: funnelStep3,
      report: funnelReport,
      callBooked: funnelCallBooked,
      unlocked: funnelUnlocked,
    }

    const stepFunnel = {}
    stepFunnelAgg.forEach((row) => {
      if (row._id) stepFunnel[row._id] = row.count
    })

    const deviceBreakdown = {}
    deviceAgg.forEach((row) => {
      if (row._id) deviceBreakdown[row._id] = row.count
    })

    return res.status(200).json({
      success: true,
      liveActiveCount,
      funnel,
      stepFunnel,
      deviceBreakdown,
      dailyHistory: mergedDailyHistory,
      phaseBottlenecks,
      abandonedLeads: abandonedLeads.map((s) => ({
        sessionId: s.sessionId,
        currentPhase: s.currentPhase,
        currentStep: s.currentStep,
        lastHeartbeatAt: s.lastHeartbeatAt,
        device: s.device,
        city: s.city,
        referrer: s.referrer,
        abandonedDraft: s.abandonedDraft || {},
      })),
    })
  } catch (err) {
    console.error('[AdminTelemetry] getAnalyticsOverview error:', err)
    return res.status(500).json({ success: false, message: 'Failed to retrieve analytics overview.' })
  }
}

const GHOST_LEAD_FILTER = {
  completed: { $ne: true },
  maxStepReached: { $lt: 4 },
  currentPhase: { $ne: 'report' },
  $or: [
    { 'abandonedDraft.name': { $ne: '' } },
    { 'abandonedDraft.email': { $ne: '' } },
    { 'abandonedDraft.phone': { $ne: '' } },
    { 'abandonedDraft.linkedin': { $ne: '' } },
    { 'abandonedDraft.targetRole': { $ne: '' } },
    { 'abandonedDraft.resumeFilename': { $ne: '' } },
  ],
}

/**
 * DELETE /api/admin/analytics/ghosts/:sessionId
 */
export async function deleteGhostLead(req, res) {
  try {
    const sessionId = String(req.params?.sessionId || '').trim()
    if (!sessionId) {
      return res.status(400).json({ success: false, message: 'sessionId is required.' })
    }
    const deleted = await VisitorSession.findOneAndDelete({ sessionId })
    return res.status(200).json({ success: true, deletedCount: deleted ? 1 : 0, sessionId })
  } catch (err) {
    console.error('[AdminTelemetry] deleteGhostLead error:', err)
    return res.status(500).json({ success: false, message: 'Failed to delete ghost lead.' })
  }
}

/**
 * DELETE /api/admin/analytics/ghosts
 */
export async function bulkDeleteGhostLeads(req, res) {
  try {
    const sessionIds = Array.isArray(req.body?.sessionIds) ? req.body.sessionIds.filter(Boolean) : []
    const filter = sessionIds.length > 0 ? { sessionId: { $in: sessionIds } } : GHOST_LEAD_FILTER
    const result = await VisitorSession.deleteMany(filter)
    return res.status(200).json({ success: true, deletedCount: result.deletedCount || 0 })
  } catch (err) {
    console.error('[AdminTelemetry] bulkDeleteGhostLeads error:', err)
    return res.status(500).json({ success: false, message: 'Failed to clear ghost leads.' })
  }
}

/**
 * GET /api/admin/analytics/ghosts/export.csv
 */
export async function exportGhostLeadsCsv(_req, res) {
  try {
    const ghosts = await VisitorSession.find(GHOST_LEAD_FILTER)
      .sort({ lastHeartbeatAt: -1 })
      .limit(1000)
      .lean()

    const esc = (v) => {
      const s = v == null ? '' : String(v)
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
    }

    const header = [
      'Session ID',
      'Name',
      'Email',
      'Phone',
      'Target Role',
      'LinkedIn',
      'Resume File',
      'Phase',
      'Step',
      'Device',
      'City',
      'Referrer',
      'Last Active',
    ].join(',')

    const rows = ghosts.map((s) => {
      const d = s.abandonedDraft || {}
      return [
        s.sessionId,
        d.name || '',
        d.email || '',
        d.phone || '',
        d.targetRole || '',
        d.linkedin || '',
        d.resumeFilename || '',
        s.currentPhase || '',
        s.currentStep || '',
        s.device || '',
        s.city || '',
        s.referrer || '',
        s.lastHeartbeatAt ? new Date(s.lastHeartbeatAt).toISOString() : '',
      ]
        .map(esc)
        .join(',')
    })

    const csv = [header, ...rows].join('\n')
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', 'attachment; filename="ghost-leads.csv"')
    return res.status(200).send(csv)
  } catch (err) {
    console.error('[AdminTelemetry] exportGhostLeadsCsv error:', err)
    return res.status(500).json({ success: false, message: 'Failed to export ghost leads.' })
  }
}

/**
 * GET /api/admin/system/storage
 * Returns MongoDB storage usage against 512MB free-tier limit plus collection document counts.
 */
export async function getSystemStorage(_req, res) {
  try {
    const dbStats = await mongoose.connection.db.stats()
    const limitMb = 512
    const dataSizeMb = Number(((dbStats.dataSize || 0) / (1024 * 1024)).toFixed(2))
    const storageSizeMb = Number(((dbStats.storageSize || 0) / (1024 * 1024)).toFixed(2))
    const percentUsed = Number(((storageSizeMb / limitMb) * 100).toFixed(2))

    const [users, visitorSessions, agentRuns, marketBuckets, dailyAnalytics] = await Promise.all([
      User.countDocuments({}),
      VisitorSession.countDocuments({}),
      AgentRun.countDocuments({}),
      JobMarketBucket.countDocuments({}),
      DailyAnalyticsSummary.countDocuments({}),
    ])

    return res.status(200).json({
      success: true,
      dataSizeMb,
      storageSizeMb,
      limitMb,
      percentUsed,
      collections: {
        users,
        visitorSessions,
        agentRuns,
        marketBuckets,
        dailyAnalytics,
      },
    })
  } catch (err) {
    console.error('[AdminTelemetry] getSystemStorage error:', err)
    return res.status(500).json({ success: false, message: 'Failed to retrieve storage stats.' })
  }
}

/**
 * POST /api/admin/system/cleanup-sessions
 * Purges expired/stale VisitorSession records older than 7 days.
 */
export async function cleanupStaleSessions(_req, res) {
  try {
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
    const result = await VisitorSession.deleteMany({
      lastHeartbeatAt: { $lt: sevenDaysAgo },
    })
    return res.status(200).json({
      success: true,
      deletedCount: result.deletedCount || 0,
    })
  } catch (err) {
    console.error('[AdminTelemetry] cleanupStaleSessions error:', err)
    return res.status(500).json({ success: false, message: 'Failed to clean up stale sessions.' })
  }
}

/**
 * GET /api/admin/analytics/attribution
 * Aggregates VisitorSession visits and User submissions/bookings/scores by attribution.source.
 */
export async function getAttributionAnalytics(_req, res) {
  try {
    const [visitAgg, userAgg] = await Promise.all([
      VisitorSession.aggregate([
        {
          $group: {
            _id: { $ifNull: ['$attribution.source', 'direct'] },
            visits: { $sum: 1 },
          },
        },
      ]),
      User.aggregate([
        {
          $project: {
            source: { $ifNull: ['$attribution.source', 'direct'] },
            hasSubmission: {
              $cond: [
                { $or: [{ $ne: ['$aiReport', null] }, { $eq: ['$isVerified', true] }] },
                1,
                0,
              ],
            },
            isCallBooked: {
              $cond: [{ $eq: ['$callBooked', true] }, 1, 0],
            },
            score: {
              $convert: {
                input: {
                  $cond: [
                    { $eq: [{ $type: '$aiReport.career_health_score' }, 'object'] },
                    '$aiReport.career_health_score.overall',
                    '$aiReport.career_health_score',
                  ],
                },
                to: 'double',
                onError: null,
                onNull: null,
              },
            },
          },
        },
        {
          $group: {
            _id: '$source',
            submissions: { $sum: '$hasSubmission' },
            callsBooked: { $sum: '$isCallBooked' },
            avgScore: { $avg: '$score' },
          },
        },
      ]),
    ])

    const bySource = new Map()
    for (const row of visitAgg) {
      const src = String(row._id || 'direct').trim() || 'direct'
      bySource.set(src, {
        source: src,
        visits: row.visits || 0,
        submissions: 0,
        callsBooked: 0,
        avgScore: null,
      })
    }
    for (const row of userAgg) {
      const src = String(row._id || 'direct').trim() || 'direct'
      const cur = bySource.get(src) || {
        source: src,
        visits: 0,
        submissions: 0,
        callsBooked: 0,
        avgScore: null,
      }
      cur.submissions += row.submissions || 0
      cur.callsBooked += row.callsBooked || 0
      if (typeof row.avgScore === 'number' && Number.isFinite(row.avgScore)) {
        cur.avgScore = Number(row.avgScore.toFixed(1))
      }
      bySource.set(src, cur)
    }

    const attribution = Array.from(bySource.values())
      .map((item) => ({
        ...item,
        conversionRate:
          item.visits > 0
            ? Number(((item.submissions / item.visits) * 100).toFixed(1))
            : 0,
      }))
      .sort((a, b) => b.submissions - a.submissions || b.visits - a.visits)

    return res.status(200).json({
      success: true,
      attribution,
    })
  } catch (err) {
    console.error('[AdminTelemetry] getAttributionAnalytics error:', err)
    return res.status(500).json({ success: false, message: 'Failed to retrieve attribution analytics.' })
  }
}

/**
 * GET /api/admin/analytics/skill-gaps?targetRole=...
 * Aggregates top 15 most frequent missing skills across completed assessments.
 */
export async function getSkillGapHeatmap(req, res) {
  try {
    const targetRole = String(req.query?.targetRole || '').trim()
    const query = { aiReport: { $ne: null } }
    if (targetRole && targetRole !== 'ALL') {
      const escaped = targetRole.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const rx = new RegExp(escaped, 'i')
      query.$or = [
        { 'answers.targetRole': rx },
        { 'resumeJson.target_role': rx },
        { 'aiReport.resume_json.target_role': rx },
      ]
    }

    const users = await User.find(query)
      .select('aiReport.resume_agent aiReport.missing_skills aiReport.missingSkills')
      .lean()

    const counts = new Map()
    for (const u of users) {
      const ra = u.aiReport?.resume_agent || {}
      const ka = ra.keywordAlignment || {}
      const dash = ra.dashboard || {}
      const lists = [
        ka.missingFromResume,
        ka.missingMarketSkillsRanked,
        ka.criticalMissing,
        ka.missingKeywords,
        ka.missingSkills,
        ra.missingFromResume,
        ra.missingMarketSkillsRanked,
        ra.criticalMissing,
        ra.missingKeywords,
        dash.missingKeywords,
        u.aiReport?.missing_skills,
        u.aiReport?.missingSkills,
      ]
      const uniqueForCandidate = new Set()
      for (const list of lists) {
        if (!Array.isArray(list)) continue
        for (const entry of list) {
          const name = (typeof entry === 'string' ? entry : entry?.keyword || entry?.skill || entry?.name || '').trim()
          if (name.length >= 2) uniqueForCandidate.add(name)
        }
      }
      for (const skill of uniqueForCandidate) {
        counts.set(skill, (counts.get(skill) || 0) + 1)
      }
    }

    const totalCandidates = users.length
    const skills = Array.from(counts.entries())
      .map(([skill, count]) => ({
        skill,
        count,
        percentOfCandidates: totalCandidates > 0 ? Number(((count / totalCandidates) * 100).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 15)

    return res.status(200).json({
      success: true,
      totalCandidates,
      targetRole: targetRole || 'ALL',
      skills,
    })
  } catch (err) {
    console.error('[AdminTelemetry] getSkillGapHeatmap error:', err)
    return res.status(500).json({ success: false, message: 'Failed to retrieve skill gap heatmap.' })
  }
}

const OPENROUTER_MODELS_TTL_MS = 6 * 60 * 60 * 1000
let _openRouterModelsCache = { fetchedAt: 0, models: [] }

/**
 * GET /api/admin/telemetry/openrouter-models
 * Fetches https://openrouter.ai/api/v1/models (6h in-memory cache) and merges configured native/Groq rates.
 */
export async function getOpenRouterModels(_req, res) {
  try {
    const now = Date.now()
    if (_openRouterModelsCache.models.length > 0 && now - _openRouterModelsCache.fetchedAt < OPENROUTER_MODELS_TTL_MS) {
      return res.status(200).json({
        success: true,
        cached: true,
        fetchedAt: new Date(_openRouterModelsCache.fetchedAt).toISOString(),
        count: _openRouterModelsCache.models.length,
        models: _openRouterModelsCache.models,
      })
    }

    const headers = {}
    const apiKey = (process.env.OPENROUTER_API_KEY || '').trim()
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`

    let fetchedModels = []
    try {
      const response = await fetch('https://openrouter.ai/api/v1/models', {
        headers,
        signal: AbortSignal.timeout(10000),
      })
      if (response.ok) {
        const json = await response.json().catch(() => ({}))
        const list = Array.isArray(json?.data) ? json.data : []
        fetchedModels = list.map((m) => {
          const fallbackRate = DEFAULT_PRICING.models?.[m.id]
          const promptRaw = parseFloat(m.pricing?.prompt || 0) * 1_000_000
          const compRaw = parseFloat(m.pricing?.completion || 0) * 1_000_000
          return {
            id: m.id,
            name: m.name || m.id,
            contextLength: m.context_length ?? null,
            promptPricePer1M: Number((promptRaw > 0 ? promptRaw : (fallbackRate?.input ?? 0)).toFixed(4)),
            completionPricePer1M: Number((compRaw > 0 ? compRaw : (fallbackRate?.output ?? 0)).toFixed(4)),
          }
        })
      }
    } catch (fetchErr) {
      console.warn('[AdminTelemetry] OpenRouter models fetch failed, falling back to DEFAULT_PRICING:', fetchErr.message)
    }

    const seen = new Set(fetchedModels.map((m) => m.id))
    for (const [id, rates] of Object.entries(DEFAULT_PRICING.models || {})) {
      if (id === 'default' || seen.has(id)) continue
      fetchedModels.push({
        id,
        name: id,
        contextLength: 128000,
        promptPricePer1M: Number(rates.input || 0),
        completionPricePer1M: Number(rates.output || 0),
      })
      seen.add(id)
    }

    _openRouterModelsCache = { fetchedAt: now, models: fetchedModels }

    return res.status(200).json({
      success: true,
      cached: false,
      fetchedAt: new Date(now).toISOString(),
      count: fetchedModels.length,
      models: fetchedModels,
    })
  } catch (err) {
    console.error('[AdminTelemetry] getOpenRouterModels error:', err)
    return res.status(500).json({ success: false, message: 'Failed to retrieve OpenRouter models.' })
  }
}

const POSTHOG_CACHE_TTL_MS = 60 * 1000
let _posthogCache = { fetchedAt: 0, payload: null }

async function runPostHogHogql(host, projectId, apiKey, query) {
  const res = await fetch(`${host}/api/projects/${encodeURIComponent(projectId)}/query/`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query: { kind: 'HogQLQuery', query } }),
    signal: AbortSignal.timeout(12000),
  })
  if (!res.ok) {
    throw new Error(`PostHog query HTTP ${res.status}`)
  }
  return res.json()
}

/**
 * GET /api/admin/analytics/posthog
 * Queries PostHog HogQL API for 24h unique visitors, active sessions, and 7d funnel event counts (60s cache).
 */
export async function getPostHogAnalytics(_req, res) {
  try {
    const apiKey = (process.env.POSTHOG_PERSONAL_API_KEY || '').trim()
    const projectId = (process.env.POSTHOG_PROJECT_ID || '').trim()
    const host = (process.env.POSTHOG_HOST || 'https://us.posthog.com').trim().replace(/\/+$/, '')

    if (!apiKey || !projectId) {
      return res.status(200).json({ success: true, configured: false })
    }

    const now = Date.now()
    if (_posthogCache.payload && now - _posthogCache.fetchedAt < POSTHOG_CACHE_TTL_MS) {
      return res.status(200).json({ ..._posthogCache.payload, cached: true })
    }

    const [visitorsJson, funnelJson] = await Promise.all([
      runPostHogHogql(
        host,
        projectId,
        apiKey,
        "SELECT count(DISTINCT person_id) AS unique_persons, count(DISTINCT properties.$session_id) AS unique_sessions FROM events WHERE event = '$pageview' AND timestamp >= now() - interval 1 day"
      ),
      runPostHogHogql(
        host,
        projectId,
        apiKey,
        "SELECT event, count(DISTINCT person_id) AS persons FROM events WHERE event IN ('landing_viewed','step1_resume_uploaded','step2_linkedin_entered','step3_context_submitted','assessment_submitted','report_viewed','call_booking_clicked','whatsapp_cta_clicked','pdf_downloaded') AND timestamp >= now() - interval 7 day GROUP BY event"
      ),
    ])

    const vRow = Array.isArray(visitorsJson?.results) && visitorsJson.results[0] ? visitorsJson.results[0] : [0, 0]
    const uniqueVisitorsToday = Number(vRow[0] || 0)
    const activeSessionsToday = Number(vRow[1] || 0)

    const funnel = {
      landing_viewed: 0,
      step1_resume_uploaded: 0,
      step2_linkedin_entered: 0,
      step3_context_submitted: 0,
      assessment_submitted: 0,
      report_viewed: 0,
      call_booking_clicked: 0,
      whatsapp_cta_clicked: 0,
      pdf_downloaded: 0,
    }
    for (const row of Array.isArray(funnelJson?.results) ? funnelJson.results : []) {
      const evName = row?.[0]
      if (evName && Object.prototype.hasOwnProperty.call(funnel, evName)) {
        funnel[evName] = Number(row[1] || 0)
      }
    }

    const payload = {
      success: true,
      configured: true,
      cached: false,
      projectUrl: `${host}/project/${projectId}`,
      uniqueVisitorsToday,
      activeSessionsToday,
      funnel,
    }
    _posthogCache = { fetchedAt: now, payload }

    return res.status(200).json(payload)
  } catch (err) {
    console.error('[AdminTelemetry] getPostHogAnalytics error:', err.message)
    return res.status(200).json({
      success: false,
      configured: true,
      error: err.message,
      funnel: {},
    })
  }
}



/**
 * GET /api/admin/telemetry/failed-degraded
 * Admin Failed/Degraded list: recent pipeline failures + degraded reports +
 * failed jobs, so Aditya sees exactly which reports are not fully real.
 */
export async function getFailedDegradedReports(req, res) {
  try {
    const limit = Math.min(100, Math.max(1, Number(req.query?.limit) || 50))
    const [events, degradedUsers, failedJobs] = await Promise.all([
      PipelineEvent.find({ status: { $in: ['failed', 'degraded'] } })
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean(),
      User.find({ 'aiReport.degraded': true })
        .select('email reportRunId reportGeneratedAt aiReport.degradedSections aiReport.generatedAt')
        .sort({ reportGeneratedAt: -1 })
        .limit(limit)
        .lean(),
      ReportJob.find({ status: 'failed' })
        .select('userId error createdAt finishedAt')
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean(),
    ])
    return res.status(200).json({
      success: true,
      pipelineEvents: events.map((e) => ({
        id: String(e._id),
        at: e.createdAt,
        agent: e.agent,
        event: e.event,
        status: e.status,
        message: e.message,
        errorCode: e.errorCode,
        runId: e.runId,
        userId: e.userId ? String(e.userId) : null,
        degradedSections: e.degradedSections || [],
      })),
      degradedReports: degradedUsers.map((u) => ({
        userId: String(u._id),
        email: u.email,
        runId: u.reportRunId || null,
        generatedAt: u.reportGeneratedAt || u.aiReport?.generatedAt || null,
        degradedSections: u.aiReport?.degradedSections || [],
      })),
      failedJobs: failedJobs.map((j) => ({
        jobId: String(j._id),
        userId: j.userId ? String(j.userId) : null,
        error: j.error,
        createdAt: j.createdAt,
        finishedAt: j.finishedAt || null,
      })),
      timestamp: new Date().toISOString(),
    })
  } catch (err) {
    console.error('[AdminTelemetryController] getFailedDegradedReports error:', err)
    return res.status(500).json({ success: false, message: err.message })
  }
}

/**
 * GET  /api/admin/telemetry/pipeline-digest        → last-24h digest JSON
 * POST /api/admin/telemetry/pipeline-digest/send   → email it now (manual trigger;
 *      automatic daily send via PIPELINE_DIGEST_ENABLED=true scheduler)
 */
export async function getPipelineDigest(req, res) {
  try {
    const digest = await buildPipelineDigest({ sinceHours: 24 })
    return res.status(200).json({ success: true, digest })
  } catch (err) {
    console.error('[AdminTelemetryController] getPipelineDigest error:', err)
    return res.status(500).json({ success: false, message: err.message })
  }
}

export async function sendPipelineDigest(req, res) {
  try {
    const result = await sendPipelineDigestEmail({ sinceHours: 24 })
    return res.status(result.ok ? 200 : 503).json({
      success: Boolean(result.ok),
      skipped: Boolean(result.skipped),
      error: result.error || null,
      digest: result.digest,
    })
  } catch (err) {
    console.error('[AdminTelemetryController] sendPipelineDigest error:', err)
    return res.status(500).json({ success: false, message: err.message })
  }
}
