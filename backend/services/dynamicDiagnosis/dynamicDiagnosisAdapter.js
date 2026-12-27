/**
 * Real wiring — dynamic diagnosis DIRECT (Team7, 24 Dec 2026).
 * Koi flag nahi: reportGeneration har run mein yahi bulata hai.
 * Fallback chain (Aditya, 27 Dec 2026 IST 02:46): GPT-OSS primary,
 * fail par GPT-OSS dobara, phir Gemini Flash-Lite OpenRouter se,
 * phir labelled deterministic fallback. Gateway ka andar wala
 * fallback band hai taaki chain bilkul yahi rahe. Actual
 * model/provider har result mein record hota hai.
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
        timeoutMs: 45000,
      },
      validate: (res) => {
        try { return Boolean(JSON.parse(res?.text || res?.content || '')) } catch { return false }
      },
    })
    if (!chainResult.response) {
      const err = new Error('overview diagnosis: teeno LLM attempt fail, labelled fallback lagega')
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
