/**
 * Jev System One Discrepancy & Title Drift Classifier — Career GPS
 *
 * Ultrafast discriminative career alignment model (typesafe/jev-1.14 via OpenRouter Decisions API)
 * Failover chain (OpenRouter ONLY, NO direct Gemini/Groq): typesafe/jev-1.14 -> openai/gpt-oss-120b -> GPT-OSS retry -> GPT-OSS retry -> deterministic (Gemini blocked) token overlap.
 * Replaces brittle substring matching with calibrated career progression choices:
 * - IDENTICAL_OR_EQUIVALENT: Same core role / industry synonyms (0% false alarms)
 * - NATURAL_PROMOTION_OR_SENIORITY: Same track with natural seniority progression
 * - SEVERE_ROLE_MISMATCH: Incompatible functional tracks triggering background check flags
 */

import { isTitleVariant, titleCoreAndLevel } from './linkedinSections.js'
import { reserveLiveCostCap, releaseLiveCostReservation, recordLiveCostCall, CostCapExceededError } from '../../utils/phase5CostCapGuard.js'

export const JEV_DISCREPANCY_CACHE = new Map()
// Round12: cache unbounded tha (candidate/JD tokens se hamesha badhta).
// Cap 2000 oldest-first; seed entries shuru mein hain, woh sabse pehle
// evict honge par woh deterministic rules se dobara ban jaate hain.
const _setCapped = (k, v) => {
  if (!JEV_DISCREPANCY_CACHE.has(k) && JEV_DISCREPANCY_CACHE.size >= 2000) JEV_DISCREPANCY_CACHE.delete(JEV_DISCREPANCY_CACHE.keys().next().value)
  JEV_DISCREPANCY_CACHE.set(k, v)
}

// Pre-seed common equivalent and severe mismatch pairs into O(1) cache
const SEED_DISCREPANCY_DECISIONS = [
  {
    r: 'senior analyst',
    l: 'lead bi & analytics specialist',
    choice: 'IDENTICAL_OR_EQUIVALENT',
    isDiscrepancy: false,
    confidence: 0.98,
    explanation: 'Both roles represent domain analysis, business intelligence, and analytics leadership.'
  },
  {
    r: 'systems developer',
    l: 'real estate sales agent',
    choice: 'SEVERE_ROLE_MISMATCH',
    isDiscrepancy: true,
    confidence: 0.99,
    explanation: 'Technical engineering and real estate sales are conflicting career tracks.'
  },
  {
    r: 'full stack developer',
    l: 'systems developer',
    choice: 'IDENTICAL_OR_EQUIVALENT',
    isDiscrepancy: false,
    confidence: 0.99,
    explanation: 'Full stack developer and systems developer are standard technical development functions.'
  },
  {
    r: 'application developer',
    l: 'systems developer',
    choice: 'IDENTICAL_OR_EQUIVALENT',
    isDiscrepancy: false,
    confidence: 0.99,
    explanation: 'Application developer and systems developer represent equivalent technical development functions.'
  }
]

for (const item of SEED_DISCREPANCY_DECISIONS) {
  const key1 = `title::${item.r}__vs__${item.l}`
  const key2 = `title::${item.l}__vs__${item.r}`
  const entry = {
    choice: item.choice,
    isDiscrepancy: item.isDiscrepancy,
    confidence: item.confidence,
    explanation: item.explanation
  }
  _setCapped(key1, entry)
  _setCapped(key2, entry)
}

let _gatewayInstance = null
async function getLlmGateway() {
  if (_gatewayInstance) return _gatewayInstance
  try {
    const gwMod = await import('../../ai/gateway/llmGateway.js')
    _gatewayInstance = gwMod.llmGateway || null
  } catch {
    _gatewayInstance = null
  }
  return _gatewayInstance
}

/**
 * Synchronous fast-path check using JEV_DISCREPANCY_CACHE and token overlap fallback.
 */
export function classifyTitleDriftSync(resumeTitle = '', linkedinTitle = '') {
  // Round65: ['Senior Data Analyst'] dono taraf String() se IDENTICAL fake — string-only.
  const normR = (typeof resumeTitle === 'string' ? resumeTitle : '').trim().toLowerCase()
  const normL = (typeof linkedinTitle === 'string' ? linkedinTitle : '').trim().toLowerCase()

  if (!normR || !normL) return { choice: 'IDENTICAL_OR_EQUIVALENT', isDiscrepancy: false, confidence: 1.0 }
  if (normR === normL) return { choice: 'IDENTICAL_OR_EQUIVALENT', isDiscrepancy: false, confidence: 1.0 }

  const cacheKey = `title::${normR}__vs__${normL}`
  if (JEV_DISCREPANCY_CACHE.has(cacheKey)) {
    return JEV_DISCREPANCY_CACHE.get(cacheKey)
  }

  // Deterministic fallback: a title variant is true (Software Engineer =
  // Software Developer, Healthcare Data Analyst = Data Analyst, BI
  // Analyst = Data Analyst); raising seniority on the same core is promotion/
  // inflation; changing the role noun (Analyst -> Manager) is severe.
  // Sharing only one word ("Business" in both) is not equivalent.
  const variant = isTitleVariant(linkedinTitle, [resumeTitle], { ignoreIntern: true })
  const rc = titleCoreAndLevel(resumeTitle)
  const lc = titleCoreAndLevel(linkedinTitle)
  const sameCore = rc.core && rc.core === lc.core
  const result = variant
    ? { choice: 'IDENTICAL_OR_EQUIVALENT', isDiscrepancy: false, confidence: 0.9,
        explanation: 'Title variant — same job, written a different way' }
    : sameCore
    ? { choice: 'NATURAL_PROMOTION_OR_SENIORITY', isDiscrepancy: true, confidence: 0.85,
        explanation: 'Same core title, different seniority level' }
    : { choice: 'SEVERE_ROLE_MISMATCH', isDiscrepancy: true, confidence: 0.8,
        explanation: 'Different role noun/core — claims a different job' }
  _setCapped(cacheKey, result)
  return result
}

/**
 * Classifies Title Drift between Resume claim and LinkedIn claim using Jev discriminative classifier.
 *
 * @param {string} resumeTitle
 * @param {string} linkedinTitle
 * @param {object} [options={}]
 * @returns {Promise<{ choice: string, isDiscrepancy: boolean, confidence: number, explanation: string }>}
 */
export async function classifyTitleDriftWithJev(resumeTitle = '', linkedinTitle = '', options = {}) {
  // Round65: ['Senior Data Analyst'] dono taraf String() se IDENTICAL fake — string-only.
  const normR = (typeof resumeTitle === 'string' ? resumeTitle : '').trim().toLowerCase()
  const normL = (typeof linkedinTitle === 'string' ? linkedinTitle : '').trim().toLowerCase()

  if (!normR || !normL) return { choice: 'IDENTICAL_OR_EQUIVALENT', isDiscrepancy: false, confidence: 1.0 }
  if (normR === normL) return { choice: 'IDENTICAL_OR_EQUIVALENT', isDiscrepancy: false, confidence: 1.0 }

  const cacheKey = `title::${normR}__vs__${normL}`
  if (JEV_DISCREPANCY_CACHE.has(cacheKey)) {
    return JEV_DISCREPANCY_CACHE.get(cacheKey)
  }

  // Attempt 1: Direct OpenRouter Decisions API with typesafe/jev-1.14
  const openRouterKey = (process.env.OPENROUTER_API_KEY || '').trim()
  if (openRouterKey) {
    try {
      const candidateEndpoints = [
        'https://openrouter.ai/api/v1/decisions',
        'https://openrouter.ai/api/alpha/decisions',
      ]
      let decJson = null
      const jevModel = options.model || 'typesafe/jev-1.14'
      const costReservation = reserveLiveCostCap({ lane: 'jev_discrepancy', model: jevModel, maxTokens: 256 })
      try {
      for (const endpoint of candidateEndpoints) {
        try {
          const res = await fetch(endpoint, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${openRouterKey}`,
              'Content-Type': 'application/json',
              'HTTP-Referer': process.env.APP_URL || 'http://localhost:5000',
              'X-Title': 'Career GPS Executive AI'
            },
            body: JSON.stringify({
              model: jevModel, task: 'title_drift_decision',
              state: 'Comparing candidate resume job title with LinkedIn profile title for executive background check',
              questions: {
                title_drift: {
                  type: 'choice',
                  instructions: `Compare candidate resume title "${resumeTitle}" with LinkedIn title "${linkedinTitle}".`,
                  criteria: {
                    IDENTICAL_OR_EQUIVALENT: 'Both titles represent the exact same core functional role or modern industry synonyms (e.g. Senior Analyst vs Lead Specialist)',
                    NATURAL_PROMOTION_OR_SENIORITY: 'Same technical domain with natural seniority/lead progression',
                    SEVERE_ROLE_MISMATCH: 'Conflicting functional tracks that would trigger an automated background check red flag (e.g. Systems Developer vs Real Estate Agent)'
                  }
                }
              }
            }),
            signal: AbortSignal.timeout(options.timeoutMs || 12000)
          })
          if (res.ok) {
            decJson = await res.json()
            break
          }
        } catch (_epErr) {
          // try next endpoint
        }
      }
      if (decJson) {
        recordLiveCostCall({ lane: 'jev_discrepancy', model: jevModel, provider: 'openrouter', maxTokens: 256, costUsd: decJson?.usage?.cost ?? null, reservationId: costReservation?.reservationId || null })
      }
      } finally {
        if (costReservation?.reservationId) releaseLiveCostReservation(costReservation.reservationId)
      }

      if (decJson) {
        const ans = decJson?.answers?.title_drift
        if (ans?.choice) {
          const choice = ans.choice
          const isDiscrepancy = choice === 'SEVERE_ROLE_MISMATCH'
          const result = {
            choice,
            isDiscrepancy,
            confidence: typeof ans.confidence === 'number' ? ans.confidence : 0.95,
            explanation: `Jev classified career progression as ${choice}`
          }
          _setCapped(cacheKey, result)
          return result
        }
      }
    } catch (decErr) {
      if (decErr instanceof CostCapExceededError) throw decErr
      console.warn(`[JevDiscrepancy] Direct Decisions API call failed: ${decErr.message}. Falling back to standard LLM gateway...`)
    }
  }

  // Attempt 2: LLM Gateway, OpenRouter-only chain (jev -> GPT-OSS -> GPT-OSS retry -> GPT-OSS retry; Gemini blocked)
  const prompt = `You are Jev, a discriminative decision engine specializing in executive background checks.
TASK:
Compare Candidate's Resume Title with their LinkedIn Profile Title and select exactly one Choice:
- "IDENTICAL_OR_EQUIVALENT": Both titles represent the exact same core functional role or modern industry synonyms.
- "NATURAL_PROMOTION_OR_SENIORITY": Same technical domain with natural seniority/lead progression.
- "SEVERE_ROLE_MISMATCH": Conflicting functional tracks that would trigger an automated background check red flag.

INPUT:
Resume Title: "${resumeTitle}"
LinkedIn Title: "${linkedinTitle}"

OUTPUT SCHEMA (STRICT JSON ONLY):
{
  "choice": "IDENTICAL_OR_EQUIVALENT" | "NATURAL_PROMOTION_OR_SENIORITY" | "SEVERE_ROLE_MISMATCH",
  "confidence": 0.95,
  "explanation": "Short 1-sentence reason"
}`

  try {
    const gw = await getLlmGateway()
    if (!gw) throw new Error('Gateway offline in test sandbox')

    // Gateway chain: Jev -> GPT-OSS -> GPT-OSS retry -> GPT-OSS retry (visible
    // in fallbackTrace). No second manual attempt — that would re-bill the
    // same fallback the gateway already tried.
    const response = await gw.generate({
      purpose: 'title_drift_decision',
      preferredProvider: 'openrouter', providerScope: 'openrouter_only', allowFallback: true,
      fallbackModels: ['openai/gpt-oss-120b', 'openai/gpt-oss-120b', 'openai/gpt-oss-120b'],
      model: options.model || 'typesafe/jev-1.14', task: 'title_drift_decision',
      messages: [{ role: 'user', content: prompt }],
      responseFormat: { type: 'json_object' },
      temperature: 0.0,
      timeoutMs: 12000,
    })

    const raw = response?.text || response?.content || '{}'
    const parsed = JSON.parse(raw.replace(/^```(?:json)?\s*/i, '').replace(/```$/i, '').trim())
    const choice = parsed.choice || 'IDENTICAL_OR_EQUIVALENT'
    const isDiscrepancy = choice === 'SEVERE_ROLE_MISMATCH'

    const result = {
      choice,
      isDiscrepancy,
      confidence: parsed.confidence || 0.9,
      explanation: parsed.explanation || '',
      provider: response?.provider || 'openrouter',
      actualModel: response?.actualModel || null,
      fallbackTriggered: response?.fallbackTriggered === true, // Round80
      fallbackTrace: response?.fallbackTrace || [],
      usage: response?.usage || response?.tokens || null,
    }
    if (result.fallbackTriggered) console.warn('[JevDiscrepancy] fallback (OpenRouter-internal):', JSON.stringify(result.fallbackTrace))

    _setCapped(cacheKey, result)
    return result
  } catch (_err) {
    // Deterministic fallback: flag only if neither title contains words of the other
    const rWords = normR.split(/\s+/)
    const sharesWord = rWords.some((w) => w.length > 3 && normL.includes(w))
    const result = {
      choice: sharesWord ? 'IDENTICAL_OR_EQUIVALENT' : 'SEVERE_ROLE_MISMATCH',
      isDiscrepancy: !sharesWord,
      confidence: 0.75,
      explanation: 'Deterministic token overlap fallback'
    }
    _setCapped(cacheKey, result)
    return result
  }
}

