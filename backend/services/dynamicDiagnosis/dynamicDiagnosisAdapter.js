/**
 * Real wiring — dynamic diagnosis DIRECT (Team7, 24 Dec 2026).
 * No flag: reportGeneration calls this on every run.
 * Fallback chain (Aditya, 27 Dec 2026 IST 02:46): GPT-OSS primary,
 * on fail GPT-OSS again, then GPT-OSS retry (Gemini blocked),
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
      // Lane E: parse fault reaches the chain retry as an exact
      // repair brief (fault/location/expected), not a blind re-roll.
      // Content faults are the diagnosis judge's loop above this.
      validate: (res) => {
        const text = typeof res?.text === 'string' ? res.text
          : typeof res?.content === 'string' ? res.content : ''
        try {
          const parsed = JSON.parse(text)
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return true
          return { ok: false, faults: [{ fault: `top-level JSON is ${Array.isArray(parsed) ? 'an array' : typeof parsed}, not the diagnosis object`,
            location: 'response.text (top level)',
            expected: 'Return ONE JSON object with bottleneck, primaryCause, alternativeCause, unknowns, playbookFit, commentResponse, firstTest — exactly the schema in the original prompt.' }] }
        } catch (e) {
          return { ok: false, faults: [{ fault: `output is not parseable JSON (${String(e?.message || e).slice(0, 160)}); it starts: ${JSON.stringify(text.slice(0, 160))}`,
            location: 'response.text',
            expected: 'Return the complete diagnosis as ONE raw JSON object only: no markdown fences, no prose, bottleneck/primaryCause/alternativeCause/unknowns/playbookFit/commentResponse/firstTest exactly as schema.' }] }
        }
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
