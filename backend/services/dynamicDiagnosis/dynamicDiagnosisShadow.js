/**
 * Dynamic diagnosis — shadow runner (Phase 1).
 *
 * Feature flag: DYNAMIC_DIAGNOSIS_SHADOW=true (default OFF).
 *  - Flag OFF: this module is never imported by the report path (the hook
 *    in reportGeneration dynamically imports the adapter only when the flag
 *    is on), so existing behaviour is byte-for-byte the old behaviour.
 *  - Flag ON: after the candidate's normal report is built and saved, the
 *    new diagnosis runs in the background, is judged, and is stored next to
 *    the old bottleneck/score for side-by-side comparison. The candidate
 *    always sees the old report. Nothing here can break report generation:
 *    every failure is caught and stored as an error row (or dropped).
 *
 * Dependencies are injected (generateFn, persistFn) so the core is testable
 * with a mock LLM and no database. The real wiring lives in
 * dynamicDiagnosisAdapter.js.
 */

import crypto from 'crypto'
import { buildCauseDossier } from './causeDossier.js'
import { buildDiagnosisMessages, summarizePlaybookReference } from './diagnosisPrompt.js'
import { judgeDiagnosis } from './diagnosisJudge.js'
import { computeEvidenceScore } from './evidenceScore.js'

export const DYNAMIC_DIAGNOSIS_FLAG = 'DYNAMIC_DIAGNOSIS_SHADOW'
export const DYNAMIC_DIAGNOSIS_MODEL = 'openai/gpt-oss-120b'
export const DYNAMIC_DIAGNOSIS_AGENT_ID = 'dynamic_diagnosis_shadow'
export const DYNAMIC_DIAGNOSIS_VERSION = 'phase1-v1'

export function isDynamicDiagnosisShadowEnabled(env = process.env) {
  return String(env?.[DYNAMIC_DIAGNOSIS_FLAG] || '').toLowerCase() === 'true'
}

export function parseDiagnosisJson(rawText) {
  if (!rawText || typeof rawText !== 'string') return null
  try {
    return JSON.parse(rawText)
  } catch (_e) {
    const fenced = rawText.match(/```(?:json)?\s*([\s\S]*?)```/i)
    if (fenced) {
      try { return JSON.parse(fenced[1]) } catch (_e2) { /* fall through */ }
    }
    const start = rawText.indexOf('{')
    const end = rawText.lastIndexOf('}')
    if (start >= 0 && end > start) {
      try { return JSON.parse(rawText.slice(start, end + 1)) } catch (_e3) { return null }
    }
    return null
  }
}

/**
 * @param {Object} input - same shape as buildCauseDossier input, plus:
 * @param {string|null} input.userId
 * @param {Array}  input.matchedSituations - playbook matches for reference
 * @param {Object} input.oldResult - { bottleneck, score, scoreBreakdown } from the live report
 * @param {Function} deps.generateFn - async ({messages}) => { text, actualModel, provider, tokens }
 * @param {Function} deps.persistFn  - async (row) => void
 * @param {RegExp} [deps.bannedSlopPattern] - from existing judgeAgent when available
 */
export async function runDynamicDiagnosisShadow(input = {}, deps = {}) {
  const startedAt = Date.now()
  const { generateFn, persistFn, bannedSlopPattern = null } = deps
  if (typeof generateFn !== 'function') throw new Error('runDynamicDiagnosisShadow requires deps.generateFn')

  const dossier = buildCauseDossier(input)
  const playbookReference = summarizePlaybookReference(input.matchedSituations || [])
  const evidenceScore = computeEvidenceScore(dossier)

  const attempts = []
  let diagnosis = null
  let judge = null
  let modelMeta = null
  let error = null

  try {
    for (let attempt = 1; attempt <= 2; attempt++) {
      const messages = buildDiagnosisMessages({
        dossier,
        playbookReference,
        judgeFeedback: attempt === 2 ? judge?.flags : null,
      })
      const response = await generateFn({ messages, attempt })
      modelMeta = {
        requestedModel: DYNAMIC_DIAGNOSIS_MODEL,
        actualModel: response?.actualModel || null,
        provider: response?.provider || null,
        tokens: response?.tokens || null,
      }
      diagnosis = parseDiagnosisJson(response?.text || response?.content || '')
      if (!diagnosis) {
        judge = { pass: false, flags: ['Model output was not valid JSON.'] }
        attempts.push({ attempt, parseError: true, judge })
        continue
      }
      judge = judgeDiagnosis({ diagnosis, dossier, playbookReference, bannedSlopPattern })
      attempts.push({ attempt, diagnosis, judge })
      if (judge.pass) break
    }
  } catch (err) {
    error = { message: err?.message || String(err) }
  }

  const status = error
    ? 'ERROR'
    : judge?.pass
      ? 'SUCCESS'
      : 'JUDGE_REJECTED'

  const row = {
    agent: DYNAMIC_DIAGNOSIS_AGENT_ID,
    agentVersion: DYNAMIC_DIAGNOSIS_VERSION,
    // Candidate-scoped hash: shadow rows are never used as a cross-candidate
    // cache, and the hash cannot collide two candidates into one record.
    inputHash: crypto
      .createHash('sha256')
      .update(`${input.userId || 'anonymous'}:${JSON.stringify(dossier.evidence)}`)
      .digest('hex')
      .slice(0, 32),
    userId: input.userId || null,
    status,
    cached: false,
    model: modelMeta?.actualModel || DYNAMIC_DIAGNOSIS_MODEL,
    provider: modelMeta?.provider || null,
    latencyMs: Date.now() - startedAt,
    attempts: attempts.length,
    cost: {
      inputTokens: modelMeta?.tokens?.prompt ?? null,
      outputTokens: modelMeta?.tokens?.completion ?? null,
      estimatedUsd: null,
    },
    error,
    output: {
      shadow: true,
      flag: DYNAMIC_DIAGNOSIS_FLAG,
      // Side-by-side comparison payload for the admin endpoint.
      old: input.oldResult || null,
      new: {
        diagnosis: judge?.pass ? diagnosis : null,
        rejectedDiagnosis: judge?.pass ? null : diagnosis,
        judge,
        attempts: attempts.map((a) => ({ attempt: a.attempt, judge: a.judge })),
        evidenceScore,
      },
      dossier,
      playbookReferenceIds: playbookReference.map((s) => s.id),
      model: modelMeta,
    },
  }

  if (typeof persistFn === 'function') {
    await persistFn(row)
  }
  return row
}

export default {
  DYNAMIC_DIAGNOSIS_FLAG,
  DYNAMIC_DIAGNOSIS_MODEL,
  DYNAMIC_DIAGNOSIS_AGENT_ID,
  isDynamicDiagnosisShadowEnabled,
  parseDiagnosisJson,
  runDynamicDiagnosisShadow,
}
