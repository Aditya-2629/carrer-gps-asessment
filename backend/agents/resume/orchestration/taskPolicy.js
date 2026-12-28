/**
 * AI Task Policy Configuration — Career GPS Resume Agent V3.1
 *
 * Implements Section 7: Config-driven model routing for multi-agent and
 * benchmark orchestration without hardcoded provider/model strings.
 */

import { aiConfig } from '../../../ai/config/aiConfig.js'
import { getModel } from '../../../ai/config/modelRegistry.js'

/**
 * @typedef {'resume_audit' | 'jd_match' | 'market_gap' | 'evidence_validation' | 'final_synthesis'} AITaskType
 *
 * @typedef {Object} AITaskPolicy
 * @property {AITaskType} task
 * @property {string} provider
 * @property {string} model
 * @property {number} [temperature]
 * @property {number} [maxTokens]
 */

/**
 * Default Task Policies for Resume Agent Orchestration
 */
export const DEFAULT_TASK_POLICIES = {
  // Mode A & General Primary Synthesis
  final_synthesis: {
    task: 'final_synthesis',
    provider: 'auto',
    model: aiConfig.defaultResumeModel || 'openai/gpt-oss-120b',
    temperature: 0.2,
    maxTokens: 8192,
  },

  // Mode B: Agent 1 — Resume Auditor
  resume_audit: {
    task: 'resume_audit',
    provider: 'auto',
    model: 'openai/gpt-oss-120b',
    temperature: 0.1,
    maxTokens: 4096,
  },

  // Mode B: Agent 2 — Target JD Matcher
  jd_match: {
    task: 'jd_match',
    provider: 'auto',
    model: 'openai/gpt-oss-120b',
    temperature: 0.1,
    maxTokens: 3072,
  },

  // Mode B: Agent 3 — Market Gap Analyst
  market_gap: {
    task: 'market_gap',
    provider: 'auto',
    model: 'openai/gpt-oss-120b',
    temperature: 0.1,
    maxTokens: 3072,
  },

  // Mode B: Agent 4 — Evidence / Claim Validator
  evidence_validation: {
    task: 'evidence_validation',
    provider: 'openrouter',
    model: 'openai/gpt-oss-120b',
    temperature: 0.0,
    maxTokens: 3072,
  },
}

/**
 * Resolves effective policy for a given task, merging defaults with custom overrides.
 *
 * @param {AITaskType} task
 * @param {Object} [overrides]
 * @returns {AITaskPolicy}
 */
export function resolveTaskPolicy(task, overrides = {}) {
  // Round75: array task/model/provider coercion se paid policy fake tha.
  const taskKey = typeof task === 'string' ? task : ''
  const base = DEFAULT_TASK_POLICIES[taskKey] || DEFAULT_TASK_POLICIES.final_synthesis
  const rawCustom = (overrides && typeof overrides === 'object' && !Array.isArray(overrides))
    ? (overrides[taskKey] || overrides) : {}
  const custom = (rawCustom && typeof rawCustom === 'object' && !Array.isArray(rawCustom)) ? rawCustom : {}

  const policy = {
    ...base,
    ...(typeof custom.model === 'string' && custom.model ? { model: custom.model } : {}),
    ...(typeof custom.provider === 'string' && custom.provider ? { provider: custom.provider } : {}),
    // Round78: array temperature/maxTokens paid policy mein passthrough tha — finite number hi.
    ...(typeof custom.temperature === 'number' && Number.isFinite(custom.temperature) ? { temperature: custom.temperature } : {}),
    ...(typeof custom.maxTokens === 'number' && Number.isFinite(custom.maxTokens) && custom.maxTokens > 0 ? { maxTokens: custom.maxTokens } : {}),
  }

  // Infer provider from model registry if not explicitly matching
  const modelMeta = getModel(policy.model)
  if (modelMeta && modelMeta.provider && (!custom.provider || custom.provider === 'auto')) {
    policy.provider = modelMeta.provider
  }

  return policy
}

export default {
  DEFAULT_TASK_POLICIES,
  resolveTaskPolicy,
}
