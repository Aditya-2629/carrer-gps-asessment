/**
 * Exact LLM usage/costing regression tests (no DB / no LLM / no network).
 * Run: node backend/tests/verify_llm_usage_costing.js
 *
 * Aditya's rule (22 Dec 2026): tokens/cost EXACT from the provider API,
 * reasoning/thinking tokens included; no word-count estimates, no fake
 * zeros; stage-wise sum must equal the total.
 */
import assert from 'node:assert'
import {
  parseOpenAiUsage,
  parseGeminiUsage,
  normalizeUsage,
  stageCategoryFor,
  summarizeCostEntries,
} from '../utils/llmUsage.js'
import { CostTracker } from '../utils/costTracker.js'
import { settleApifyRunCost } from '../utils/apifyRunCost.js'

let passed = 0
const check = (name, fn) => {
  fn()
  passed += 1
  console.log(`ok - ${name}`)
}

// Sample OpenRouter chat-completion usage (usage accounting shape):
// reasoning tokens are inside completion_tokens, cost is the actual charge.
const openRouterUsage = {
  prompt_tokens: 4210,
  completion_tokens: 1830,
  total_tokens: 6040,
  cost: 0.001843,
  prompt_tokens_details: { cached_tokens: 512 },
  completion_tokens_details: { reasoning_tokens: 640 },
}

check('openrouter usage: exact prompt/completion/reasoning/cached/total/cost', () => {
  const u = parseOpenAiUsage(openRouterUsage)
  assert.equal(u.promptTokens, 4210)
  assert.equal(u.completionTokens, 1830)
  assert.equal(u.reasoningTokens, 640)
  assert.equal(u.cachedTokens, 512)
  assert.equal(u.totalTokens, 6040) // reasoning NOT added on top
  assert.equal(u.costUsd, 0.001843)
  assert.equal(u.usageStatus, 'returned')
})

check('missing usage: nulls + usageStatus missing, never zero/estimate', () => {
  for (const bad of [null, undefined, {}, 'nope']) {
    const u = parseOpenAiUsage(bad)
    assert.equal(u.promptTokens, null)
    assert.equal(u.completionTokens, null)
    assert.equal(u.reasoningTokens, null)
    assert.equal(u.totalTokens, null)
    assert.equal(u.costUsd, null)
    assert.equal(u.usageStatus, 'missing')
  }
})

check('groq usage: tokens exact incl reasoning, cost null (not returned)', () => {
  const u = parseOpenAiUsage({
    prompt_tokens: 900,
    completion_tokens: 500,
    total_tokens: 1400,
    completion_tokens_details: { reasoning_tokens: 210 },
  })
  assert.equal(u.reasoningTokens, 210)
  assert.equal(u.costUsd, null)
  assert.equal(u.usageStatus, 'returned')
})

check('gemini usageMetadata: thoughts = reasoning, completion includes thoughts', () => {
  const u = parseGeminiUsage({
    promptTokenCount: 1200,
    candidatesTokenCount: 300,
    thoughtsTokenCount: 450,
    cachedContentTokenCount: 100,
    totalTokenCount: 1950,
  })
  assert.equal(u.promptTokens, 1200)
  assert.equal(u.completionTokens, 750)
  assert.equal(u.reasoningTokens, 450)
  assert.equal(u.cachedTokens, 100)
  assert.equal(u.totalTokens, 1950)
  assert.equal(u.costUsd, null)
  assert.equal(parseGeminiUsage(null).usageStatus, 'missing')
})

check('normalizeUsage: explicit fields win, missing stays missing', () => {
  const u = normalizeUsage({ usage: openRouterUsage, explicit: { costUsd: 0.002 } })
  assert.equal(u.costUsd, 0.002)
  assert.equal(u.reasoningTokens, 640)
  const none = normalizeUsage({})
  assert.equal(none.usageStatus, 'missing')
  assert.equal(none.totalTokens, null)
})

check('every known pipeline stage maps to a rendered category (none dropped)', () => {
  const expected = {
    RESUME_ANALYSIS: 'resume',
    RESUME_SYNTHESIS: 'resume',
    RESUME_AUDIT: 'resume',
    RESUME_PARSING: 'resume',
    'RESUME-PARSING': 'resume',
    FULL_RESUME_REWRITE: 'resume',
    RESUME_QA_CRITIC: 'resume',
    BULLET_BATCH_REWRITE: 'resume',
    BULLET_REPETITION_REPAIR: 'resume',
    BULLET_BATCH_WEAVE: 'resume',
    JD_MATCH: 'resume',
    MARKET_GAP: 'resume',
    MARKET_JD_ANALYSIS: 'resume',
    MARKET_JD_DYNAMIC_ANALYSIS: 'resume',
    BATCH_1SHOT_JD_EXTRACTION: 'resume',
    EVIDENCE_VALIDATION: 'resume',
    JEV_SKILL_VALIDATION_DECISION: 'resume',
    JEV_BULLET_TRIAGE_DECISION: 'resume',
    LINKEDIN_SYNTHESIS: 'linkedin',
    LINKEDIN_ANALYSIS: 'linkedin',
    THOUGHT_LEADERSHIP: 'linkedin',
    JEV_TITLE_DRIFT_DECISION: 'linkedin',
    LINKEDIN_PROFILE_SCRAPE: 'apify',
    APIFY_ACTOR_SCRAPE: 'apify',
    INDEED_FALLBACK_SCRAPE: 'apify',
    FULL_BUCKET_JD_SCRAPE: 'apify',
    UNIFIED_SYNTHESIS: 'synthesis',
    FINAL_SYNTHESIS: 'synthesis',
    ASSESSMENT_REPORT: 'synthesis',
    REPORT_GENERATION: 'synthesis',
    REPORT_CHATBOT: 'synthesis',
    REPORT_CHATBOT_STREAM: 'synthesis',
    JEV_CHAT_INTENT_DECISION: 'synthesis',
    ADMIN_JEV_PING: 'synthesis',
    KNOWLEDGE_BASE_EXTRACTION: 'synthesis',
    ACTION_PLAN_GENERATION: 'actionPlan',
    DYNAMIC_ACTION_PLAN: 'actionPlan',
    INTERVIEW_PREP_DOC: 'actionPlan',
  }
  for (const [stage, category] of Object.entries(expected)) {
    assert.equal(stageCategoryFor(stage), category, stage)
  }
  assert.equal(stageCategoryFor('SOME_FUTURE_STAGE'), 'other')
})

// The screenshot bug: total Rs1.67, stage sum Rs0.83, tokens empty.
// Rebuild that shape: many stages, only some previously mapped.
check('stage-wise sum === total, tokens present per stage', () => {
  const logs = [
    { stage: 'RESUME_ANALYSIS', provider: 'openrouter', promptTokens: 4000, completionTokens: 1500, reasoningTokens: 500, totalTokens: 5500, usageStatus: 'returned', costUsd: 0.004 },
    { stage: 'FULL_RESUME_REWRITE', provider: 'openrouter', promptTokens: 6000, completionTokens: 3000, reasoningTokens: 900, totalTokens: 9000, usageStatus: 'returned', costUsd: 0.005 },
    { stage: 'LINKEDIN_SYNTHESIS', provider: 'openrouter', promptTokens: 3000, completionTokens: 1200, reasoningTokens: 0, totalTokens: 4200, usageStatus: 'returned', costUsd: 0.002 },
    { stage: 'THOUGHT_LEADERSHIP', provider: 'openrouter', promptTokens: 1500, completionTokens: 600, totalTokens: 2100, usageStatus: 'returned', costUsd: 0.001 },
    { stage: 'UNIFIED_SYNTHESIS', provider: 'openrouter', promptTokens: 5000, completionTokens: 2000, reasoningTokens: 700, totalTokens: 7000, usageStatus: 'returned', costUsd: 0.003 },
    { stage: 'ACTION_PLAN_GENERATION', provider: 'openrouter', promptTokens: 2500, completionTokens: 1100, totalTokens: 3600, usageStatus: 'returned', costUsd: 0.0015 },
    { stage: 'REPORT_CHATBOT_STREAM', provider: 'openrouter', promptTokens: 1800, completionTokens: 400, totalTokens: 2200, usageStatus: 'returned', costUsd: 0.0008 },
    { stage: 'JEV_BULLET_TRIAGE_DECISION', provider: 'openrouter', promptTokens: null, completionTokens: null, totalTokens: null, usageStatus: 'missing', costUsd: null },
    { stage: 'LINKEDIN_PROFILE_SCRAPE', provider: 'apify', promptTokens: null, completionTokens: null, totalTokens: null, usageStatus: 'missing', costUsd: 0.008 },
  ]
  const s = summarizeCostEntries(logs, { inrPerUsd: 94 })
  const stageSum = s.costStageDetails.reduce((sum, e) => sum + e.costUsd, 0)
  assert.equal(Number(stageSum.toFixed(6)), s.totalCostUsd)
  const categorySum = Object.values(s.costBreakdown).reduce((sum, e) => sum + e.costUsd, 0)
  assert.equal(Number(categorySum.toFixed(6)), s.totalCostUsd)
  assert.equal(s.costStageDetails.length, 9) // no stage dropped
  // Tokens column data: every category carries exact token sums.
  assert.equal(s.costBreakdown.resume.promptTokens, 10000)
  assert.equal(s.costBreakdown.resume.reasoningTokens, 1400)
  assert.equal(s.costBreakdown.resume.totalTokens, 14500)
  assert.equal(s.costBreakdown.resume.tokens, 14500)
  assert.equal(s.tokenUsage.totalTokens, 5500 + 9000 + 4200 + 2100 + 7000 + 3600 + 2200)
  assert.equal(s.tokenUsage.reasoningTokens, 500 + 900 + 0 + 700)
  // Unknown-cost Jev call: counted, total is a floor, not silently zero-filled.
  assert.equal(s.unknownCostCalls, 1)
  assert.equal(s.usageMissingCalls, 1) // apify scrape is not a token call
  assert.equal(s.costComplete, false)
  assert.equal(s.openrouterCostUsd, Number((0.004 + 0.005 + 0.002 + 0.001 + 0.003 + 0.0015 + 0.0008).toFixed(6)))
})

check('estimate never enters total; unknown cost counted separately', () => {
  const s = summarizeCostEntries([
    { stage: 'RESUME_ANALYSIS', provider: 'groq', promptTokens: 1000, completionTokens: 500, reasoningTokens: 200, totalTokens: 1500, usageStatus: 'returned', costUsd: null, estimatedCostUsd: 0.00045 },
    { stage: 'UNIFIED_SYNTHESIS', provider: 'openrouter', promptTokens: 2000, completionTokens: 800, totalTokens: 2800, usageStatus: 'returned', costUsd: 0.001 },
    { stage: 'RESUME_AUDIT', provider: 'openrouter', promptTokens: null, completionTokens: null, totalTokens: null, usageStatus: 'missing', costUsd: null, status: 'failed' },
  ], { inrPerUsd: 94 })
  assert.equal(s.totalCostUsd, 0.001)
  assert.equal(s.estimatedCostUsd, 0.00045)
  assert.equal(s.unknownCostCalls, 1) // failed call does not make total a floor
  assert.equal(s.failedCalls, 1)
  assert.equal(s.usageMissingCalls, 1)
})

check('costTracker.trackLLM: openrouter exact, groq estimate separated, missing honest', () => {
  const tracker = new CostTracker()
  const or = tracker.trackLLM({
    runId: 'test_run', stage: 'resume_analysis', provider: 'openrouter',
    model: 'google/gemini-3.5-flash', usage: openRouterUsage,
  })
  assert.equal(or.costUsd, 0.001843)
  assert.equal(or.promptTokens, 4210)
  assert.equal(or.reasoningTokens, 640)
  assert.equal(or.costSource, 'openrouter_actual')

  const groq = tracker.trackLLM({
    runId: 'test_run', stage: 'BULLET_BATCH_REWRITE', provider: 'groq',
    model: 'openai/gpt-oss-120b',
    usage: { prompt_tokens: 900, completion_tokens: 500, total_tokens: 1400, completion_tokens_details: { reasoning_tokens: 210 } },
  })
  assert.equal(groq.costUsd, null) // Groq returns no charge: unknown, not estimated-as-actual
  assert.ok(groq.estimatedCostUsd > 0)
  assert.equal(groq.reasoningTokens, 210)
  assert.equal(groq.costSource, 'provider_cost_not_returned')

  const missing = tracker.trackLLM({
    runId: 'test_run', stage: 'JEV_CHAT_INTENT_DECISION', provider: 'openrouter',
    model: 'typesafe/jev-1.14', usage: null,
    costSource: 'openrouter_cost_error', costError: 'usage.cost missing',
  })
  assert.equal(missing.costUsd, null)
  assert.equal(missing.promptTokens, null)
  assert.equal(missing.usageStatus, 'missing')

  const summary = tracker.getRunSummary('test_run')
  assert.equal(summary.totalLLMCalls, 3)
  assert.equal(summary.totalReasoningTokens, 640 + 210)
  assert.equal(summary.usageMissingCalls, 1)
  assert.equal(summary.unknownCostCalls, 2)
  assert.equal(Number(summary.totalCostUsd.toFixed(6)), 0.001843)
})

check('costTracker.trackApify: no reported charge = null, never fake zero', () => {
  const tracker = new CostTracker()
  const unknown = tracker.trackApify({ runId: 'apify_run', stage: 'LINKEDIN_PROFILE_SCRAPE', itemsScraped: 1 })
  assert.equal(unknown.costUsd, null)
  // The old bug: call() returns usageTotalUsd=0 before charges accrue.
  // That 0 must be stored as unknown, not as a $0 "actual".
  const zero = tracker.trackApify({ runId: 'apify_run', stage: 'LINKEDIN_PROFILE_SCRAPE', itemsScraped: 1, costUsd: 0 })
  assert.equal(zero.costUsd, null)
  const actual = tracker.trackApify({ runId: 'apify_run', stage: 'LINKEDIN_PROFILE_SCRAPE', itemsScraped: 1, costUsd: 0.008 })
  assert.equal(actual.costUsd, 0.008)
})

check('summarize: apify actual vs unknown split for the cost toggle', () => {
  const s = summarizeCostEntries([
    { stage: 'RESUME_ANALYSIS', provider: 'openrouter', totalTokens: 100, usageStatus: 'returned', costUsd: 0.01 },
    { stage: 'LINKEDIN_PROFILE_SCRAPE', provider: 'apify', totalTokens: null, usageStatus: 'missing', costUsd: 0.0042 },
    { stage: 'LINKEDIN_PROFILE_SCRAPE', provider: 'apify', totalTokens: null, usageStatus: 'missing', costUsd: 0 },
    { stage: 'LINKEDIN_PROFILE_SCRAPE', provider: 'apify', totalTokens: null, usageStatus: 'missing', costUsd: null },
  ], { inrPerUsd: 94 })
  assert.equal(s.openrouterCostUsd, 0.01) // OR-only number
  assert.equal(s.apifyCostUsd, 0.0042) // actual returned charge only
  assert.equal(s.apifyCalls, 3)
  assert.equal(s.apifyUnknownCostCalls, 2) // 0 and null both unknown
  assert.equal(s.totalCostUsd, 0.0142) // All-cost actual = OR + Apify actual
})

// Mock Apify client (zero paid calls): call() reported 0, the run
// endpoint settles 0 -> partial -> final -> stable.
const mockClient = (sequence) => {
  let i = 0
  return {
    run: (id) => ({
      get: async () => ({ id, usageTotalUsd: sequence[Math.min(i++, sequence.length - 1)] }),
    }),
  }
}
const noSleep = async () => {}

const settleChecks = [
  ['settleApifyRunCost: re-reads until charge settles', async () => {
    const r = await settleApifyRunCost(
      mockClient([0, 0.0031, 0.0042, 0.0042]),
      { id: 'run1', usageTotalUsd: 0 },
      { sleep: noSleep }
    )
    assert.equal(r.costUsd, 0.0042)
    assert.equal(r.source, 'apify_actual')
  }],
  ['settleApifyRunCost: never settles above zero = unknown null', async () => {
    const r = await settleApifyRunCost(
      mockClient([0, 0, null, 0, 0]),
      { id: 'run2', usageTotalUsd: 0 },
      { sleep: noSleep }
    )
    assert.equal(r.costUsd, null)
    assert.equal(r.source, 'apify_cost_not_returned')
  }],
  ['settleApifyRunCost: read errors do not lose a settled charge', async () => {
    let i = 0
    const flaky = {
      run: (id) => ({
        get: async () => {
          i += 1
          if (i === 1) throw new Error('transient')
          return { id, usageTotalUsd: 0.005 }
        },
      }),
    }
    const r = await settleApifyRunCost(flaky, { id: 'run3', usageTotalUsd: 0 }, { sleep: noSleep })
    assert.equal(r.costUsd, 0.005)
  }],
]

for (const [name, fn] of settleChecks) {
  await fn()
  passed += 1
  console.log(`ok - ${name}`)
}

console.log(`\n${passed} checks passed`)
