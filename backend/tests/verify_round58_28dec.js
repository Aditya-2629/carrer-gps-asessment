// Round58 verify: completeReport crash/fake, actionPlan crash/fake,
// llmUsage array token/cost, adminUpdatedResume fake metric/summary,
// linkedin classify array + qualityGate garbage, scriptFold array,
// prepDesign array name/role
import assert from 'node:assert'
let n = 0; const ok = (c, m) => { assert(c, m); n++; console.log('ok', n, m) }
const cr = await import('../utils/completeReport.js')
const r1 = { allBulletRewrites: [] }
cr.ensureCompleteReport(r1, { summary: { text: ['Real summary'] }, skills: [['SQL'], true, { name: ['Python'] }, 'dbt'], experiences: [{ company: ['Acme'], bullets: [{ text: ['Built SQL'] }, 'Built SQL dashboards for five teams weekly'] }] })
const r2 = { allBulletRewrites: [] }
cr.ensureCompleteReport(r2, { summary: 'Real summary here', skills: ['SQL', 'dbt'], experiences: [{ company: 'Acme', role: 'Analyst', bullets: ['Built SQL dashboards for five teams weekly'] }] })
ok(cr.extractOriginalPointers(null).length === 0
  && r1.resume_agent.summaryOptimization.rewrittenSummary === undefined
  && JSON.stringify(r1.resume_agent.categorizedSkills) === '{"Skills":["dbt"]}'
  && r1.allBulletRewrites.length === 1 && r1.allBulletRewrites[0].company === ''
  && r2.resume_agent.summaryOptimization.rewrittenSummary === 'Real summary here'
  && r2.allBulletRewrites[0].company === 'Acme' && r2.completeness.pointerRetentionPercent === 100,
  'completeReport array crash/fake nahi, asal pointer/summary/wall salamat')
const dap = await import('../services/dynamicActionPlanAgent.js')
const garbagePlan = dap.buildDeterministicActionPlan({ targetRole: ['Data Analyst'], verifiedSkills: [{ name: ['SQL'] }, ['Python']], missingSkills: [{ skill: ['dbt'] }], presentCompany: ['Acme'], answers: null, options: null, resumeJson: null })
const realPlan = dap.buildDeterministicActionPlan({ targetRole: 'Data Analyst', verifiedSkills: ['SQL'], missingSkills: ['dbt'], presentCompany: 'Acme', answers: {}, options: {} })
ok(garbagePlan.priorityActions.length === 3 && !JSON.stringify(garbagePlan).includes('Acme')
  && realPlan.priorityActions.length === 3 && JSON.stringify(realPlan).includes('Acme'),
  'actionPlan array role/company/skill crash-fake nahi, asal plan salamat')
const lu = await import('../utils/llmUsage.js')
const sumG = lu.summarizeCostEntries([{ costUsd: ['0.5'], promptTokens: ['100'], stage: ['resume'], provider: ['openrouter'] }, { costUsd: 0.5, promptTokens: 100, stage: 'resume', provider: 'openrouter' }], { inrPerUsd: ['94'] })
ok(lu.roundUsd(['1.2345678']) === null && lu.roundUsd(1.2345678) === 1.234568
  && lu.parseOpenAiUsage({ prompt_tokens: ['100'], completion_tokens: true }).usageStatus === 'missing'
  && lu.parseOpenAiUsage({ prompt_tokens: 100, completion_tokens: 50, cost: 0.01 }).totalTokens === 150
  && sumG.totalCostUsd === 0.5 && sumG.totalCostInr === 47 && lu.stageCategoryFor(['resume']) === 'other'
  && lu.stageCategoryFor('resume_rewrite') === 'resume',
  'llmUsage array token/cost/stage fake nahi, asal exact cost salamat')
const au = await import('../utils/adminUpdatedResume.js')
const builtG = au.buildAdminUpdatedResume({ canonical: { summary: ['S'], experiences: [{ company: ['Acme'], bullets: [{ text: ['Built SQL'] }] }] }, rewrites: [{ original: ['Built SQL'], rewrite: ['Built SQL better'] }], summaryRewrite: ['New summary'], categorizedSkills: { Tools: ['SQL', true, ['dbt']] } })
const builtR = au.buildAdminUpdatedResume({ canonical: { summary: 'Old summary', experiences: [{ company: 'Acme', bullets: [{ text: 'Built SQL dashboards' }] }] }, rewrites: [{ original: 'Built SQL dashboards', rewrite: 'Built SQL dashboards for teams', addedMetrics: ['25% faster reporting'] }], summaryRewrite: 'New summary', categorizedSkills: { Tools: ['SQL', 'dbt'] } })
ok(au.cleanRewriteText(['Built SQL']) === ''
  && au.weaveMetrics('Built dashboards for teams', [{ value: ['25%'] }, ['30%'], '40%']) === 'Built dashboards for teams, with 40%.'
  && builtG.summary === '' && builtG.experience[0].company === '' && JSON.stringify(builtG.skills) === '{"Tools":["SQL"]}'
  && builtR.summary === 'New summary' && builtR.experience[0].company === 'Acme'
  && builtR.experience[0].bullets[0].rewritten.includes('25%'),
  'adminUpdatedResume array fake nahi, asal preview/metric salamat')
const li = await import('../utils/linkedinUrlUtils.js')
const qg = await import('../utils/qualityGateLog.js')
ok(li.classifyLinkedInInput(['linkedin.com/in/jane']).state === 'invalid_format'
  && li.classifyLinkedInInput('linkedin.com/in/jane').state === 'ok'
  && li.classifyLinkedInInput('').state === 'not_provided'
  && qg.formatCodeErrorReasons([['a', 'b'], true, { type: ['x'], detail: ['d'] }, 'real']) === 'error | error | error | real'
  && qg.formatShipGateReasons({ reasons: [['a'], true, 'real'] }) === 'real',
  'linkedin classify + qualityGate array fake nahi, asal salamat')
const sf = await import('../utils/scriptFold.js')
ok(sf.hindiNumber41(['paanch']) === null && sf.hindiNumber41('paanch') === 5
  && sf.ordinalNumber41(['teesra']) === null && sf.ordinalNumber41('teesra') === 3
  && sf.foldDigits41(['१२३']) === '' && sf.foldDigits41('१२३') === '123'
  && sf.hasDevImperative41(['करो']) === false && sf.hasDevImperative41('करो') === true,
  'scriptFold array number/digit/imperative fake nahi, asal salamat')
const pd = await import('../services/prepDesignAdapter.js')
const prepG = pd.buildPrepDesignData({ name: ['Jane'], targetRole: ['Data Analyst'] })
const prepR = pd.buildPrepDesignData({ name: 'Jane', targetRole: 'Data Analyst' })
ok(prepG.name === 'Candidate' && prepG.role === 'Target role' && prepG.headline === ''
  && prepR.name === 'Jane' && prepR.role === 'Data Analyst' && prepR.headline.includes('Data Analyst'),
  'prepDesign array name/role fake nahi, asal prep salamat')
console.log(`ROUND58 ${n}/${n} PASS`)
