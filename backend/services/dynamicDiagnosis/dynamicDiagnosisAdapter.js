/**
 * Real wiring — dynamic diagnosis DIRECT (Team7, 24 Dec 2026).
 * No flag: reportGeneration calls this on every run.
 * Fallback chain (Aditya, 27 Dec 2026 IST 02:46): GPT-OSS primary,
 * on fail GPT-OSS again, then Gemini Flash-Lite through OpenRouter,
 * then a labelled deterministic fallback. The gateway's inner
 * fallback is off so the chain stays exactly this. The actual
 * model/provider is recorded in every result.
 */
import { llmGateway } from '../../ai/gateway/llmGateway.js'
import { runFallbackChain } from '../fallbackChain27Dec.js'
import { runDynamicDiagnosisDirect, DYNAMIC_DIAGNOSIS_MODEL } from './dynamicDiagnosisDirect.js'

export async function runDirectDiagnosisForReport(input = {}, deps = {}) {
  const generateFn = deps.generateFn || (async ({ messages }) => {
    const chainResult = await runFallbackChain({
      lane: 'overview_diagnosis',
      generate: (req) => llmGateway.generate(req),
      primaryModel: DYNAMIC_DIAGNOSIS_MODEL,
      request: {
        purpose: 'dynamic_diagnosis',
        task: 'dynamic_diagnosis',
        messages,
        responseFormat: { type: 'json_object' },
        temperature: 0.2,
        maxTokens: 1800,
        timeoutMs: 60000,
      },
      validate: (res) => {
        try { return Boolean(JSON.parse(res?.text || res?.content || '')) } catch { return false }
      },
    })
    if (!chainResult.response) {
      const err = new Error('overview diagnosis: all three LLM attempts failed, the labelled fallback will apply')
      err.fallbackTrace = chainResult.trace
      err.adminFlags = chainResult.adminFlags
      throw err
    }
    return {
      ...chainResult.response,
      fallbackTrace: chainResult.trace,
      degraded: chainResult.degraded,
      degradedReason: chainResult.degradedReason,
      adminFlags: chainResult.adminFlags,
    }
  })
  return runDynamicDiagnosisDirect(input, { generateFn, bannedSlopPattern: deps.bannedSlopPattern || null })
}

export default { runDirectDiagnosisForReport }
