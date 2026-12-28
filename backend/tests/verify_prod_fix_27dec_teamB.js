/**
 * Team B prod-fix verification (27 Dec 2026) — mock/unit only, zero paid
 * OpenRouter/Apify calls.
 * Run: node tests/verify_prod_fix_27dec_teamB.js
 */
import assert from 'node:assert'

process.env.OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY || 'test-key-not-used'
process.env.JD_PAID_FALLBACK_ENABLED='false' // kill-switch check ke liye

const {
  TASK_MODEL_ROUTING, PROVIDER_MODEL_FALLBACKS, normalizePaidModelId, buildModelChain,
  GPT_OSS_MODEL, FLASH_LITE_MODEL, JD_FREE_MODEL,
} = await import('../ai/gateway/llmGateway.js')
const { aiConfig } = await import('../ai/config/aiConfig.js')
const { DEFAULT_TASK_POLICIES } = await import('../agents/resume/orchestration/taskPolicy.js')
const { LINKEDIN_OPENROUTER_MODELS } = await import('../agents/linkedin/linkedinGuards.js')
const { FALLBACK_CHAIN } = await import('../services/fallbackChain27Dec.js')
const { parseResumeWithAI, PARSER_ATTEMPTS } = await import('../agents/resume/parser/aiResumeParserAgent.js')
const { ResumeNormalizer, assessDeterministicParse } = await import('../agents/resume/resumeAgent.normalizer.js')
const { resumeFileHash, getCachedParsedResume, setCachedParsedResume, clearParsedResumeCache } =
  await import('../agents/resume/resumeAgent.js')
const { categorizeStage, emptyStageBreakdown } = await import('../controllers/adminLeadController.js')
const { reserveOtpSend, releaseOtpSend, _resetOtpRateLimitForTest } = await import('../utils/otpRateLimit.js')
const { JD_PIPELINE_CONFIG } = await import('../jobs/marketJd/jdBucketPipeline.js')
const { getModel } = await import('../ai/config/modelRegistry.js')

let passed = 0
const check = (name, fn) => { fn(); passed++; console.log(`  ok ${name}`) }
const checkAsync = async (name, fn) => { await fn(); passed++; console.log(`  ok ${name}`) }

// ── (2) Completely GPT-OSS paid ─────────────────────────────────────────────
check('aiConfig defaults are GPT-OSS, timeouts production-realistic', () => {
  assert.strictEqual(aiConfig.defaultResumeModel, GPT_OSS_MODEL)
  assert.strictEqual(aiConfig.openRouter.defaultModel, GPT_OSS_MODEL)
  assert.ok(aiConfig.openRouter.timeoutMs >= 60000)
  assert.ok(aiConfig.totalDeadlineMs >= 240000)
})

check('gateway routing: paid purposes GPT-OSS, JD purposes free only', () => {
  for (const [purpose, model] of Object.entries(TASK_MODEL_ROUTING)) {
    assert.ok(!/gemini-3\.5-flash(?!-lite)/.test(model), `${purpose} -> ${model}`)
    assert.ok(!/gemini-2\.5-flash/.test(model), `${purpose} -> ${model}`)
    if (/jd|fast_catch/.test(purpose)) assert.ok(model.endsWith(':free'), `${purpose} must be free`)
    else if (!model.startsWith('typesafe/')) assert.strictEqual(model, GPT_OSS_MODEL, purpose)
  }
  assert.strictEqual(TASK_MODEL_ROUTING.dynamic_action_plan, GPT_OSS_MODEL)
  assert.strictEqual(TASK_MODEL_ROUTING.jd_extraction, JD_FREE_MODEL)
})

check('gateway chain: GPT-OSS retries only (Gemini blocked), free never gains paid', () => {
  assert.deepStrictEqual(PROVIDER_MODEL_FALLBACKS.openrouter,
    [GPT_OSS_MODEL, GPT_OSS_MODEL, GPT_OSS_MODEL])
  assert.deepStrictEqual(buildModelChain(GPT_OSS_MODEL),
    [GPT_OSS_MODEL, GPT_OSS_MODEL, GPT_OSS_MODEL])
  assert.deepStrictEqual(buildModelChain(FLASH_LITE_MODEL),
    [GPT_OSS_MODEL, GPT_OSS_MODEL, GPT_OSS_MODEL])
  assert.deepStrictEqual(buildModelChain('typesafe/jev-1.14'),
    ['typesafe/jev-1.14', GPT_OSS_MODEL, GPT_OSS_MODEL, GPT_OSS_MODEL])
  assert.deepStrictEqual(buildModelChain(JD_FREE_MODEL), [JD_FREE_MODEL])
})

check('normalizePaidModelId kills non-lite flash / llama / deepseek / 20b', () => {
  for (const m of ['google/gemini-3.5-flash', 'gemini-3.5-flash', 'google/gemini-2.5-flash',
    'meta-llama/llama-3.3-70b-instruct', 'deepseek/deepseek-v3.2', 'openai/gpt-oss-20b']) {
    assert.strictEqual(normalizePaidModelId(m), GPT_OSS_MODEL, m)
  }
  assert.strictEqual(normalizePaidModelId('google/gemini-2.5-flash-lite'), GPT_OSS_MODEL)
  assert.strictEqual(normalizePaidModelId(JD_FREE_MODEL), JD_FREE_MODEL)
  assert.strictEqual(normalizePaidModelId('typesafe/jev-1.14'), 'typesafe/jev-1.14')
})

check('taskPolicy + linkedin lanes + fallback chain are GPT-OSS only', () => {
  for (const policy of Object.values(DEFAULT_TASK_POLICIES)) {
    assert.strictEqual(policy.model, GPT_OSS_MODEL)
  }
  assert.deepStrictEqual(LINKEDIN_OPENROUTER_MODELS, [GPT_OSS_MODEL, GPT_OSS_MODEL, GPT_OSS_MODEL])
  assert.deepStrictEqual(FALLBACK_CHAIN.map((a) => a.model),
    [GPT_OSS_MODEL, GPT_OSS_MODEL, GPT_OSS_MODEL])
})

check('JD paid fallback kill switch OFF rakhe to OFF, free chain registered', () => {
  assert.strictEqual(JD_PIPELINE_CONFIG.paidFallbackEnabled, false)
  for (const m of JD_PIPELINE_CONFIG.backgroundFreeChain) {
    assert.ok(m.endsWith(':free'), m)
    assert.ok(getModel(m), `${m} must be in MODEL_REGISTRY`)
  }
  assert.ok(JD_PIPELINE_CONFIG.backgroundTimeoutMs >= 120000)
  assert.ok(JD_PIPELINE_CONFIG.scrapeTimeoutMs >= 300000)
})

// ── Parser chain (mock generateFn, 0 paid) ──────────────────────────────────
await checkAsync('AI parser: GPT-OSS x3 only (Gemini blocked), stage resume_parsing', async () => {
  assert.deepStrictEqual(PARSER_ATTEMPTS.map((a) => a.model),
    [GPT_OSS_MODEL, GPT_OSS_MODEL, GPT_OSS_MODEL])
  const calls = []
  const generateFn = async (req) => {
    calls.push(req)
    if (calls.length < 3) throw new Error('mock failure')
    return {
      actualModel: req.model,
      text: JSON.stringify({
        candidate: { name: 'Test Person', targetRole: 'Data Analyst', contact: {} },
        experiences: [{ company: 'Acme', role: 'Data Analyst', bullets: ['Built dashboards'] }],
        skills: [{ category: 'Tools', skills: ['SQL'] }],
        education: [], projects: [], certifications: [],
      }),
    }
  }
  const parsed = await parseResumeWithAI('x'.repeat(200), 'Data Analyst', { generateFn })
  assert.strictEqual(calls.length, 3)
  assert.deepStrictEqual(calls.map((c) => c.model), [GPT_OSS_MODEL, GPT_OSS_MODEL, GPT_OSS_MODEL])
  for (const c of calls) {
    assert.strictEqual(c.stage, 'resume_parsing')
    assert.strictEqual(c.purpose, 'resume_parsing')
    assert.strictEqual(c.allowFallback, false)
    assert.ok(c.timeoutMs >= 60000)
  }
  assert.strictEqual(parsed.parserMeta.degraded, true)
  assert.strictEqual(parsed.parserMeta.fallbackTrace.length, 3)
})

// ── Deterministic-first ─────────────────────────────────────────────────────
const richResume = [
  'Deepanjan Rane', 'Data Analyst', 'deepanjan@example.com', '+91 98765 43210', '',
  'Summary', 'Data analyst with four years of experience building dashboards and pipelines.', '',
  'Experience',
  'Data Analyst, Acme Analytics, Jan 2022 - Present',
  '- Built SQL dashboards used by 40 stakeholders every week',
  '- Automated ETL pipelines cutting manual reporting time by 60%',
  'Business Analyst, Beta Corp, Jun 2020 - Dec 2021',
  '- Analysed churn cohorts and lifted retention by 8%',
  '- Shipped A/B test readouts for the growth team',
  'Data Analyst, Gamma Labs, Jan 2019 - May 2020',
  '- Wrote Python scripts for data quality checks',
  '- Maintained Tableau workbooks for finance reporting',
  'Junior Analyst, Delta Systems, Jun 2018 - Dec 2018',
  '- Cleaned and joined sales data from three source systems',
  '- Prepared weekly KPI packs for leadership reviews', '',
  'Skills',
  'SQL, Python, Tableau, Power BI, Excel, dbt, Snowflake, Airflow, Git, Pandas, NumPy, Looker, BigQuery, Spark, Kafka, Docker, AWS, Azure, Statistics, A/B Testing', '',
  'Education', 'B.Tech, Computer Science, Example University, 2014 - 2018',
].join('\n')

await checkAsync('deterministic parse sufficient -> AI parser never runs (0 paid)', async () => {
  let aiCalls = 0
  const canonical = await ResumeNormalizer.normalizeAsync(
    { rawText: richResume }, 'Data Analyst',
    { aiParserFn: async () => { aiCalls++; throw new Error('must not be called') } })
  assert.strictEqual(aiCalls, 0)
  assert.strictEqual(canonical.metadata.parserSource, 'deterministic')
  const assessment = assessDeterministicParse(canonical, richResume)
  assert.ok(assessment.counts.experiences >= 3, JSON.stringify(assessment.counts))
  assert.ok(assessment.counts.skills >= 10, JSON.stringify(assessment.counts))
})

await checkAsync('deterministic parse insufficient -> AI parser runs once', async () => {
  const broken = [
    'Some Person', 'someone@example.com', '',
    'Experience',
    'A long narrative paragraph about work history that the deterministic',
    'parser cannot structure into roles, companies or bullets at all, even',
    'though it keeps going for several lines describing many projects and',
    'responsibilities in prose form without any headings or dates anywhere.',
    'More prose follows here to make the document long enough to matter and',
    'to prove that structure was lost rather than simply absent from input.',
  ].join('\n')
  let aiCalls = 0
  const canonical = await ResumeNormalizer.normalizeAsync(
    { rawText: broken }, 'Data Analyst',
    {
      aiParserFn: async () => {
        aiCalls++
        return {
          candidate: { name: 'Some Person', targetRole: 'Data Analyst', contact: { email: 'someone@example.com' } },
          experiences: [{
            company: 'Acme', role: 'Data Analyst', startDate: 'Jan 2022', endDate: 'Present',
            bullets: ['Built dashboards for stakeholders', 'Automated weekly reporting'],
          }],
          projects: [], education: [], certifications: [],
          skills: [{ category: 'Tools', skills: ['SQL', 'Python', 'Tableau', 'Excel', 'dbt'] }],
          parserMeta: { fallbackTrace: [{ role: 'primary', model: GPT_OSS_MODEL, status: 'success' }], degraded: false },
        }
      },
    })
  assert.strictEqual(aiCalls, 1)
  assert.strictEqual(canonical.metadata.parserSource, 'ai_gpt_oss')
  assert.ok((canonical.experience || []).length >= 1)
})

// ── File-hash parsed-resume cache ───────────────────────────────────────────
check('file-hash cache: same bytes hit, clone isolation, different bytes miss', () => {
  clearParsedResumeCache()
  const hash = resumeFileHash(Buffer.from('resume-bytes-v1'))
  assert.strictEqual(hash, resumeFileHash(Buffer.from('resume-bytes-v1')))
  assert.notStrictEqual(hash, resumeFileHash(Buffer.from('resume-bytes-v2')))
  setCachedParsedResume(hash, {
    parsedDoc: { rawText: 'raw' },
    canonicalResume: { candidate: { name: 'A' }, experience: [{ role: 'Analyst' }] },
  })
  const hit = getCachedParsedResume(hash)
  assert.strictEqual(hit.canonicalResume.candidate.name, 'A')
  hit.canonicalResume.candidate.name = 'MUTATED'
  assert.strictEqual(getCachedParsedResume(hash).canonicalResume.candidate.name, 'A')
  assert.strictEqual(getCachedParsedResume(resumeFileHash(Buffer.from('other'))), null)
  clearParsedResumeCache()
})

// ── (3) Admin cost ledger stages ────────────────────────────────────────────
check('parser stage categorized; every stage lands in a named bucket', () => {
  assert.strictEqual(categorizeStage('RESUME_PARSING'), 'parser')
  assert.strictEqual(categorizeStage('RESUME-PARSING'), 'parser')
  assert.strictEqual(categorizeStage('resume_parsing'), 'parser')
  assert.strictEqual(categorizeStage('DYNAMIC_ACTION_PLAN'), 'actionPlan')
  assert.strictEqual(categorizeStage('FULL_RESUME_REWRITE'), 'resume')
  assert.strictEqual(categorizeStage('LINKEDIN_SYNTHESIS'), 'linkedin')
  assert.strictEqual(categorizeStage('UNIFIED_SYNTHESIS'), 'synthesis')
  assert.strictEqual(categorizeStage('REPORT_CHATBOT'), 'chatbot')
  assert.strictEqual(categorizeStage('INTERVIEW_PREP_DOC'), 'prep')
  assert.strictEqual(categorizeStage('SOMETHING_NEW'), 'other')
  const bd = emptyStageBreakdown()
  assert.ok('parser' in bd)
  // Stage total equals run total when every log is categorized.
  const logs = [
    { stage: 'RESUME-PARSING', costUsd: 0.01 },
    { stage: 'FULL_RESUME_REWRITE', costUsd: 0.02 },
    { stage: 'DYNAMIC_ACTION_PLAN', costUsd: 0.005 },
    { stage: 'UNIFIED_SYNTHESIS', costUsd: 0.015 },
  ]
  let runTotal = 0
  for (const log of logs) { bd[categorizeStage(log.stage)] += log.costUsd; runTotal += log.costUsd }
  const stageTotal = Object.values(bd).reduce((a, b) => a + b, 0)
  assert.ok(Math.abs(stageTotal - runTotal) < 1e-9, `${stageTotal} vs ${runTotal}`)
})

// ── (5) OTP cooldown ────────────────────────────────────────────────────────
check('OTP cooldown: repeated clicks blocked per email, release on failure', () => {
  _resetOtpRateLimitForTest()
  const t0 = 1_700_000_000_000
  assert.strictEqual(reserveOtpSend({ email: 'a@example.com', ip: '1.1.1.1', now: t0 }).allowed, true)
  const second = reserveOtpSend({ email: 'a@example.com', ip: '1.1.1.1', now: t0 + 1000 })
  assert.strictEqual(second.allowed, false)
  assert.ok(second.retryAfterSeconds >= 59 && second.retryAfterSeconds <= 60)
  // Same email from a different IP is still blocked (no victim spam).
  assert.strictEqual(reserveOtpSend({ email: 'a@example.com', ip: '2.2.2.2', now: t0 + 2000 }).allowed, false)
  // DB lastSentAt (survives restart) blocks even with empty memory.
  _resetOtpRateLimitForTest()
  assert.strictEqual(reserveOtpSend({
    email: 'a@example.com', ip: '3.3.3.3', now: t0 + 5000, lastSentAt: new Date(t0),
  }).allowed, false)
  // After the cooldown a new code is allowed.
  assert.strictEqual(reserveOtpSend({
    email: 'a@example.com', ip: '3.3.3.3', now: t0 + 61_000, lastSentAt: new Date(t0),
  }).allowed, true)
  // A failed email send releases the slot for an immediate retry.
  releaseOtpSend({ email: 'a@example.com', ip: '3.3.3.3' })
  assert.strictEqual(reserveOtpSend({ email: 'a@example.com', ip: '3.3.3.3', now: t0 + 62_000 }).allowed, true)
  _resetOtpRateLimitForTest()
})

console.log(`\nAll ${passed} Team B prod-fix checks passed (mock/unit only, 0 paid calls).`)
