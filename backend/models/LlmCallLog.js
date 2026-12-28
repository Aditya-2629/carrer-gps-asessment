/**
 * LlmCallLog — per-call LLM & Apify cost ledger tied to a candidate (User) and pipeline run.
 *
 * Exactness contract (22 Dec 2026): token fields hold exactly what the
 * provider API returned (reasoning/thinking tokens included as their own
 * field). When the provider returned no usage, token fields are null and
 * usageStatus is 'missing' — never a fake 0, never estimated from word
 * counts. costUsd is the provider-reported actual charge (OpenRouter
 * usage.cost); providers that return tokens but no charge (Groq/Gemini)
 * leave costUsd null and any pricing-table estimate goes in
 * estimatedCostUsd, which admin totals never sum.
 */

import mongoose from 'mongoose'

const llmCallLogSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    sessionId: { type: String, default: null, index: true },
    runId: { type: String, default: null, index: true },
    stage: { type: String, required: true, index: true },
    provider: { type: String, required: true },
    model: { type: String, required: true },
    // Exact provider-returned tokens; null = provider did not return usage.
    promptTokens: { type: Number, default: null },
    completionTokens: { type: Number, default: null },
    reasoningTokens: { type: Number, default: null },
    cachedTokens: { type: Number, default: null },
    totalTokens: { type: Number, default: null },
    usageStatus: { type: String, enum: ['returned', 'missing'], default: 'missing' },
    // Actual charged cost; null = provider did not report a charge.
    costUsd: { type: Number, default: null },
    costInr: { type: Number, default: null },
    // Pricing-table estimate for providers with no reported charge.
    // Labelled estimate only — excluded from every admin total.
    estimatedCostUsd: { type: Number, default: null },
    costSource: { type: String, default: 'unknown' },
    costError: { type: String, default: null },
    status: { type: String, enum: ['success', 'failed'], default: 'success' },
    errorCode: { type: String, default: null },
    generationId: { type: String, default: null },
    latencyMs: { type: Number, default: null },
    isFree: { type: Boolean, default: false },
    fallbackReason: { type: String, default: null },
    retryAttempt: { type: Number, default: 0 },
  },
  { timestamps: true }
)

llmCallLogSchema.index({ createdAt: -1 })
llmCallLogSchema.index({ userId: 1, stage: 1, createdAt: -1 })
llmCallLogSchema.index({ sessionId: 1, createdAt: -1 })

const LlmCallLog = mongoose.model('LlmCallLog', llmCallLogSchema)
export default LlmCallLog
