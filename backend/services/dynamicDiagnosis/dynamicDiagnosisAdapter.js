/**
 * Real wiring for the dynamic diagnosis shadow run.
 *
 * This adapter is ONLY imported (dynamically) when
 * DYNAMIC_DIAGNOSIS_SHADOW=true, so with the flag off none of this code —
 * gateway, AgentRun model, judge regex — is even loaded by the report path.
 *
 * Model route: GPT-OSS 120B through the existing LLM gateway with
 * preferredProvider 'openrouter' (the gateway maps openai/gpt-oss-120b to
 * OpenRouter when preferred; Groq is the registry provider). Fallback is
 * disabled for this call on purpose: shadow comparison data must come from
 * one known model, and a failure is stored as an ERROR row instead of
 * silently mixing models. The actual model/provider returned by the
 * gateway is stored on every row.
 */

import mongoose from 'mongoose'
import { llmGateway } from '../../ai/gateway/llmGateway.js'
import AgentRun from '../../models/AgentRun.js'
import {
  runDynamicDiagnosisShadow,
  DYNAMIC_DIAGNOSIS_MODEL,
} from './dynamicDiagnosisShadow.js'

async function loadBannedSlopPattern() {
  try {
    // Reuse the existing judge's slop pattern when it loads cleanly.
    const judge = await import('../../agents/judge/judgeAgent.js')
    return judge.BANNED_AI_SLOP_REGEX || null
  } catch (_e) {
    return null // core judge has its own default pattern
  }
}

// ── Cost / concurrency guards (shadow must never starve production) ────
// Env knobs (all optional):
//   DYNAMIC_DIAGNOSIS_SHADOW_DAILY_CAP   default 50 runs/day
//   DYNAMIC_DIAGNOSIS_SHADOW_CONCURRENCY default 2 simultaneous runs
//   DYNAMIC_DIAGNOSIS_SHADOW_DEDUPE_HOURS default 24h per user+evidence
const MAX_QUEUE = 10
let activeRuns = 0
const waitQueue = []

function concurrencyLimit() {
  const n = Number(process.env.DYNAMIC_DIAGNOSIS_SHADOW_CONCURRENCY)
  return Number.isFinite(n) && n > 0 ? Math.min(n, 8) : 2
}

async function acquireSlot() {
  if (activeRuns < concurrencyLimit()) {
    activeRuns += 1
    return true
  }
  if (waitQueue.length >= MAX_QUEUE) return false // drop shadow work, never queue unbounded
  await new Promise((resolve) => waitQueue.push(resolve))
  activeRuns += 1
  return true
}

function releaseSlot() {
  activeRuns = Math.max(0, activeRuns - 1)
  const next = waitQueue.shift()
  if (next) next()
}

export async function runShadowDiagnosisForReport(input = {}) {
  const acquired = await acquireSlot()
  if (!acquired) {
    console.warn('[dynamicDiagnosisShadow] queue full — shadow run dropped (candidate report unaffected)')
    return { status: 'SKIPPED_QUEUE_FULL' }
  }
  try {
    return await runShadowDiagnosisInner(input)
  } finally {
    releaseSlot()
  }
}

async function runShadowDiagnosisInner(input = {}) {
  const bannedSlopPattern = await loadBannedSlopPattern()
  const dailyCapRaw = Number(process.env.DYNAMIC_DIAGNOSIS_SHADOW_DAILY_CAP)
  const dailyCap = Number.isFinite(dailyCapRaw) && dailyCapRaw > 0 ? dailyCapRaw : 50
  const dedupeHoursRaw = Number(process.env.DYNAMIC_DIAGNOSIS_SHADOW_DEDUPE_HOURS)
  const dedupeHours = Number.isFinite(dedupeHoursRaw) && dedupeHoursRaw > 0 ? dedupeHoursRaw : 24
  const dbReady = () => mongoose.connection.readyState === 1
  return runDynamicDiagnosisShadow(input, {
    dailyCap,
    findRecentRunFn: async ({ userId, inputHash }) => {
      if (!dbReady()) return null
      return AgentRun.findOne({
        agent: 'dynamic_diagnosis_shadow',
        userId,
        inputHash,
        status: { $in: ['SUCCESS', 'JUDGE_REJECTED'] },
        createdAt: { $gte: new Date(Date.now() - dedupeHours * 60 * 60 * 1000) },
      })
        .select('_id')
        .lean()
    },
    countTodayFn: async () => {
      if (!dbReady()) return 0
      const startOfDay = new Date()
      startOfDay.setHours(0, 0, 0, 0)
      return AgentRun.countDocuments({
        agent: 'dynamic_diagnosis_shadow',
        createdAt: { $gte: startOfDay },
      })
    },
    bannedSlopPattern,
    generateFn: ({ messages }) =>
      llmGateway.generate({
        purpose: 'dynamic_diagnosis',
        task: 'dynamic_diagnosis',
        preferredProvider: 'openrouter',
        model: DYNAMIC_DIAGNOSIS_MODEL,
        messages,
        responseFormat: { type: 'json_object' },
        temperature: 0.2,
        maxTokens: 1800,
        timeoutMs: 45000,
        allowFallback: false,
      }),
    persistFn: async (row) => {
      if (mongoose.connection.readyState !== 1) return
      await AgentRun.create(row)
    },
  })
}

export default { runShadowDiagnosisForReport }
