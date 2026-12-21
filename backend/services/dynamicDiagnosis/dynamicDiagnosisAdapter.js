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

export async function runShadowDiagnosisForReport(input = {}) {
  const bannedSlopPattern = await loadBannedSlopPattern()
  return runDynamicDiagnosisShadow(input, {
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
