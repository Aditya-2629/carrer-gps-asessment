/**
 * Fallback chain tod-phod (27 Dec 2026, Aditya faisla 02:46):
 * GPT-OSS primary -> GPT-OSS retry -> GPT-OSS retry (Gemini blocked
 * 28 Dec 2026) -> deterministic template aakhri. Zero-paid mock, koi paid call nahi.
 */
import assert from 'assert'
import { runFallbackChain, FALLBACK_CHAIN } from '../services/fallbackChain27Dec.js'
import { generateDynamicActionPlan, buildDeterministicActionPlan } from '../services/dynamicActionPlanAgent.js'
import { executeSinglePassSynthesis, performLocalPreTriage } from '../services/reportGeneration.js'
import { textSimilarity } from '../services/overviewRepeatGate27Dec.js'

let pass = 0, total = 0
const t = async (name, fn) => { total++; try { await fn(); pass++; console.log('PASS', name) } catch (e) { console.log('FAIL', name, e.message) } }

const failGen = (failCount, okText = '{"ok":true}') => {
  const calls = []
  const gen = async (req) => {
    calls.push(req)
    if (calls.length <= failCount) { const e = new Error('mock 503'); e.statusCode = 503; throw e }
    return { text: okText, actualModel: req.model }
  }
  gen.calls = calls
  return gen
}

await t('chain order exact: gpt-oss, gpt-oss retry, gpt-oss retry_2 (no Gemini)', async () => {
  assert.deepStrictEqual(FALLBACK_CHAIN.map((a) => a.model),
    ['openai/gpt-oss-120b', 'openai/gpt-oss-120b', 'openai/gpt-oss-120b'])
  assert.deepStrictEqual(FALLBACK_CHAIN.map((a) => a.role),
    ['primary', 'gpt_oss_retry', 'gpt_oss_retry_2'])
})
await t('primary pass: ek hi call, degraded nahi, gateway fallback band', async () => {
  const gen = failGen(0)
  const r = await runFallbackChain({ lane: 'test', generate: gen, request: { messages: [] } })
  assert.strictEqual(gen.calls.length, 1)
  assert.strictEqual(gen.calls[0].model, 'openai/gpt-oss-120b')
  assert.strictEqual(gen.calls[0].allowFallback, false)
  assert.strictEqual(r.degraded, false)
  assert.strictEqual(r.usedTemplate, false)
  assert.strictEqual(r.adminFlags.length, 0)
})
await t('primary fail, GPT-OSS retry pass', async () => {
  const gen = failGen(1)
  const r = await runFallbackChain({ lane: 'test', generate: gen, request: {} })
  assert.strictEqual(gen.calls.length, 2)
  assert.strictEqual(gen.calls[1].model, 'openai/gpt-oss-120b')
  assert.strictEqual(r.attemptRole, 'gpt_oss_retry')
  assert.strictEqual(r.degraded, true)
  assert.strictEqual(r.adminFlags[0].kind, 'llm_fallback_used')
  assert.strictEqual(r.trace[0].status, 'failed')
  assert.strictEqual(r.trace[1].status, 'success')
})
await t('dono GPT-OSS fail, GPT-OSS retry_2 pass', async () => {
  const gen = failGen(2)
  const r = await runFallbackChain({ lane: 'test', generate: gen, request: {} })
  assert.strictEqual(gen.calls.length, 3)
  assert.strictEqual(gen.calls[2].model, 'openai/gpt-oss-120b')
  assert.strictEqual(r.attemptRole, 'gpt_oss_retry_2')
  assert.strictEqual(r.usedTemplate, false)
})
await t('teeno fail: template, degraded + admin flag, response null', async () => {
  const gen = failGen(99)
  const r = await runFallbackChain({ lane: 'test', generate: gen, request: {} })
  assert.strictEqual(gen.calls.length, 3)
  assert.strictEqual(r.response, null)
  assert.strictEqual(r.usedTemplate, true)
  assert.strictEqual(r.degradedReason, 'fallback_template_used')
  assert.strictEqual(r.adminFlags[0].kind, 'llm_fallback_template')
})
await t('invalid output bhi fail: chain aage badhti hai', async () => {
  let n = 0
  const gen = async (req) => ({ text: ++n === 1 ? 'garbage not json' : '{"ok":true}', actualModel: req.model })
  const r = await runFallbackChain({
    lane: 'test', generate: gen, request: {},
    validate: (res) => { try { return Boolean(JSON.parse(res.text).ok) } catch { return false } },
  })
  assert.strictEqual(n, 2)
  assert.strictEqual(r.attemptRole, 'gpt_oss_retry')
})

const validPlan = JSON.stringify({
  recruiterVerdict: 'Test verdict',
  priorityActions: [{ title: 'A', steps: ['s1', 's2', 's3'] }],
  // Grounded steps: plan validator swap test (28 Dec) rejects a plan
  // naming neither role nor skill nor company.
  sevenDayQuickPlan: Array.from({ length: 7 }, (_, i) => ({ day: i + 1, title: `Day ${i + 1}`, steps: [`Prove SQL work at UnitedHealth for Healthcare Data Analyst roles, proof ${i + 1} differs.`, `b${i}`, `c${i}`] })),
  milestonePathway: ['30 Days', '60 Days', '90 Days'].map((period, i) => ({ period, goal: 'g', actions: [`Close the Snowflake gap with one honest proof line, milestone ${i + 1} differs.`, `b${i}`, `c${i}`] })),
})
const planArgs = {
  targetRole: 'Healthcare Data Analyst',
  verifiedSkills: ['SQL', 'Python'],
  missingSkills: ['Snowflake'],
  answers: { experienceYears: 8, frustration: 'Call nahi aata' },
  resumeJson: { experience: [{ company: 'UnitedHealth' }] },
}
await t('plan lane: dono GPT-OSS fail, GPT-OSS retry_2 se dynamic plan', async () => {
  const gen = failGen(2, validPlan)
  const plan = await generateDynamicActionPlan({ ...planArgs, options: { generateFn: gen, variationSeed: 42 } })
  assert.strictEqual(gen.calls.length, 3)
  assert.strictEqual(plan.isDynamic, true)
  assert.strictEqual(plan.fallbackAttemptRole, 'gpt_oss_retry_2')
  assert.strictEqual(plan.degraded, true)
  assert.strictEqual(plan.fallbackTrace.length, 3)
})
await t('plan lane: teeno fail to hi template, 26 step, admin flag', async () => {
  const gen = failGen(99)
  const plan = await generateDynamicActionPlan({ ...planArgs, options: { generateFn: gen, variationSeed: 42 } })
  assert.strictEqual(gen.calls.length, 3)
  assert.strictEqual(plan.isDynamic, false)
  assert.strictEqual(plan.degradedReason, 'fallback_template_used')
  assert.strictEqual(plan.needsAdminReview, true)
  assert(plan.adminFlags.some((f) => f.kind === 'llm_fallback_template'))
  const steps = [...plan.priorityActions, ...plan.sevenDayQuickPlan, ...plan.milestonePathway]
    .flatMap((c) => [...(c.steps || []), ...(c.actions || [])])
  assert.strictEqual(steps.length, 26)
})

const triage = performLocalPreTriage({
  answers: { experienceYears: 8 },
  resumeJson: { experience: [{ company: 'UnitedHealth', bullets: ['Built SQL reports for claims'] }], skills: ['SQL'] },
})
await t('report lane: primary fail, GPT-OSS retry pass, degraded dikha', async () => {
  const gen = failGen(1, JSON.stringify({ executiveSummary: 'Retry summary', primaryBottleneck: { title: 'T', diagnosis: 'D', recommendedPivot: 'P' } }))
  const out = await executeSinglePassSynthesis({ triage, user: { answers: {} }, resumeJson: {}, options: { generateFn: gen } })
  assert.strictEqual(gen.calls.length, 2)
  assert.strictEqual(gen.calls[0].model, 'openai/gpt-oss-120b')
  assert.strictEqual(out.fallbackAttemptRole, 'gpt_oss_retry')
  assert.strictEqual(out.degraded, true)
  assert(out.executiveSummary.includes('Retry summary'))
})
await t('report lane: teeno fail to deterministic default + admin flag', async () => {
  const gen = failGen(99)
  const out = await executeSinglePassSynthesis({ triage, user: { answers: {} }, resumeJson: {}, options: { generateFn: gen } })
  assert.strictEqual(gen.calls.length, 3)
  assert.strictEqual(gen.calls[2].model, 'openai/gpt-oss-120b')
  assert.strictEqual(out.degradedReason, 'fallback_template_used')
  assert(out.adminFlags.some((f) => f.kind === 'llm_fallback_template'))
  assert(out.executiveSummary.length > 10)
})

await t('template chhah candidate: similarity aur shared step ghate, 26 step', async () => {
  const CANDS = [
    { targetRole: 'Senior Full Stack Developer', verifiedSkills: ['React', 'TypeScript'], missingSkills: ['Kubernetes'], presentCompany: 'Bank of America', answers: { experienceYears: 6, frustration: 'System design par atak jaati hoon' }, resumeJson: { experience: [{ company: 'Bank of America' }] } },
    { targetRole: 'Healthcare Data Analyst', verifiedSkills: ['SQL', 'HEDIS'], missingSkills: ['Snowflake'], presentCompany: 'UnitedHealth', answers: { experienceYears: 8, frustration: 'Call hi nahi aata' }, resumeJson: { experience: [{ company: 'UnitedHealth' }] } },
    { targetRole: 'Data Analyst Supply Chain', verifiedSkills: ['Excel', 'Power BI'], missingSkills: ['Databricks'], presentCompany: 'KPIT', answers: { experienceYears: 4, frustration: 'Forecasting samjha nahi paata' }, resumeJson: { experience: [{ company: 'KPIT' }] } },
    { targetRole: 'Healthcare Business Analyst', verifiedSkills: ['UAT', 'EDI 837'], missingSkills: ['HEDIS'], presentCompany: 'Optum', answers: { experienceYears: 6, frustration: 'Technical sawal zyada aate hain' }, resumeJson: { experience: [{ company: 'Optum' }] } },
    { targetRole: 'ERP Supply Chain Consultant', verifiedSkills: ['SAP MM', 'Oracle SCM'], missingSkills: ['SAP IBP'], presentCompany: 'Accenture', answers: { experienceYears: 7, frustration: 'Mera kaam alag nahi dikhta' }, resumeJson: { experience: [{ company: 'Accenture' }] } },
    { targetRole: 'Data Analyst', verifiedSkills: ['BigQuery', 'Looker'], missingSkills: ['Spark'], presentCompany: 'Feat Systems', answers: { experienceYears: 8, frustration: 'Percent par recruiter sawal karta hai' }, resumeJson: { experience: [{ company: 'Feat Systems' }] } },
  ]
  const plans = CANDS.map((c) => buildDeterministicActionPlan({ ...c, options: { variationSeed: 42 } }))
  const text = (p) => [...p.priorityActions, ...p.sevenDayQuickPlan, ...p.milestonePathway]
    .map((c) => [c.title, c.whyItMatters, c.whatToDo, c.action, c.goal, ...(c.steps || []), ...(c.actions || [])].filter(Boolean).join(' ')).join(' ')
  const texts = plans.map(text)
  const sims = []
  for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) sims.push(textSimilarity(texts[i], texts[j]))
  const avg = sims.reduce((a, b) => a + b, 0) / sims.length
  console.log(`  similarity avg ${(avg * 100).toFixed(1)}% (pehle 76.4%)`)
  assert(avg < 0.65, `similarity ${(avg * 100).toFixed(1)}% zyada hai`)
  for (const p of plans) {
    const steps = [...p.priorityActions, ...p.sevenDayQuickPlan, ...p.milestonePathway]
      .flatMap((c) => [...(c.steps || []), ...(c.actions || [])])
    assert.strictEqual(steps.length, 26)
    assert.strictEqual(p.overview_repeat_check.pass, true)
  }
})

console.log(`\n${pass}/${total} = ${Math.round(pass / total * 100)}%`)
if (pass !== total) process.exit(1)
