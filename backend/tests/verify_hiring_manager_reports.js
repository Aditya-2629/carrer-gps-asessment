import assert from 'node:assert'
import fs from 'node:fs'
import {
  buildDynamicPlaybookPlan,
  getHiringManagerSearchQuery as backendGetQuery
} from '../utils/situationalPlaybookEngine.js'
import {
  generateDynamicActionPlan,
  buildDeterministicActionPlan
} from '../services/dynamicActionPlanAgent.js'
import { getHiringManagerSearchQuery as frontendGetQuery } from '../../src/lib/hiringManagerQuery.js'

// Extract normalizeReportData from src/lib/api.js
const apiContent = fs.readFileSync('src/lib/api.js', 'utf8')
const normalizerStartIndex = apiContent.indexOf('export function normalizeReportData(data) {')
const functionCode = apiContent.slice(normalizerStartIndex).replace('export function normalizeReportData', 'function normalizeReportData')
const evaluator = new Function(`${functionCode}; return normalizeReportData;`)
const normalizeReportData = evaluator()

console.log('=== Verifying Hiring Manager Query on AI Analyst & Software Engineer ===\n')

const AI_ANALYST_QUERY = '("Analytics Manager" OR "Head of Data" OR "Director of Analytics" OR "Data Science Manager" OR "BI Manager") AND ("Hiring" OR "Data" OR "Analytics")'
const SWE_QUERY = '("Engineering Manager" OR "Director of Engineering" OR "VP of Engineering" OR "Head of Engineering") AND ("Hiring" OR "Software" OR "Engineering")'

// 1. Backend & Frontend function parity
console.log('1. Checking Backend & Frontend Query Generator Parity...')
assert.strictEqual(backendGetQuery('AI Analyst'), AI_ANALYST_QUERY)
assert.strictEqual(frontendGetQuery('AI Analyst'), AI_ANALYST_QUERY)
assert.strictEqual(backendGetQuery('Software Engineer'), SWE_QUERY)
assert.strictEqual(frontendGetQuery('Software Engineer'), SWE_QUERY)
console.log('  ✔ Function parity confirmed for AI Analyst and Software Engineer.')

// 2. buildDynamicPlaybookPlan for AI Analyst
console.log('\n2. Testing buildDynamicPlaybookPlan for AI Analyst...')
const aiAnalystPlan = buildDynamicPlaybookPlan({
  targetRole: 'AI Analyst',
  answers: {
    funnel90d: { applications90d: 500, recruiterScreens: 2, technicalRounds: 0, finalRounds: 0, offers: 0 }
  },
  funnelDiagnosis: { phase: 'Phase 1', phaseName: 'Resume -> Screening Call', phaseNumber: 1, calls90d: 2 },
  roleBenchmark: { targetRole: 'AI Analyst', expectedCalls90d: 36 },
  verifiedSkills: ['Python', 'SQL', 'Tableau'],
  missingSkills: ['Snowflake']
})

assert.strictEqual(aiAnalystPlan.hiringManagerSearchQuery, AI_ANALYST_QUERY)
assert.strictEqual(aiAnalystPlan.booleanSearchString, AI_ANALYST_QUERY)
console.log('  ✔ AI Analyst hiringManagerSearchQuery:', aiAnalystPlan.hiringManagerSearchQuery)
console.log('  ✔ AI Analyst booleanSearchString:', aiAnalystPlan.booleanSearchString)

// 3. buildDynamicPlaybookPlan for Software Engineer
console.log('\n3. Testing buildDynamicPlaybookPlan for Software Engineer...')
const swePlan = buildDynamicPlaybookPlan({
  targetRole: 'Software Engineer',
  answers: {
    funnel90d: { applications90d: 1200, recruiterScreens: 4, technicalRounds: 1, finalRounds: 0, offers: 0 }
  },
  funnelDiagnosis: { phase: 'Phase 1', phaseName: 'Resume -> Screening Call', phaseNumber: 1, calls90d: 4 },
  roleBenchmark: { targetRole: 'Software Engineer', expectedCalls90d: 36 },
  verifiedSkills: ['TypeScript', 'React', 'Node.js'],
  missingSkills: ['AWS', 'Docker']
})

assert.strictEqual(swePlan.hiringManagerSearchQuery, SWE_QUERY)
assert.strictEqual(swePlan.booleanSearchString, SWE_QUERY)
console.log('  ✔ Software Engineer hiringManagerSearchQuery:', swePlan.hiringManagerSearchQuery)
console.log('  ✔ Software Engineer booleanSearchString:', swePlan.booleanSearchString)

// 4. buildDeterministicActionPlan & generateDynamicActionPlan
console.log('\n4. Testing buildDeterministicActionPlan...')
const detAiPlan = buildDeterministicActionPlan({
  targetRole: 'AI Analyst',
  answers: {},
  funnelStages: { applications90d: 600, recruiterScreens: 3 }
})
assert.strictEqual(detAiPlan.hiringManagerSearchQuery, AI_ANALYST_QUERY)
assert.strictEqual(detAiPlan.booleanSearchString, AI_ANALYST_QUERY)
console.log('  ✔ buildDeterministicActionPlan verified for AI Analyst')

const detSwePlan = buildDeterministicActionPlan({
  targetRole: 'Software Engineer',
  answers: {},
  funnelStages: { applications90d: 1500, recruiterScreens: 5 }
})
assert.strictEqual(detSwePlan.hiringManagerSearchQuery, SWE_QUERY)
assert.strictEqual(detSwePlan.booleanSearchString, SWE_QUERY)
console.log('  ✔ buildDeterministicActionPlan verified for Software Engineer')

// 5. Normalizer in src/lib/api.js
console.log('\n5. Testing normalizeReportData in src/lib/api.js...')
const normalizedAi = normalizeReportData({
  target_role: 'AI Analyst',
  hiringManagerSearchQuery: aiAnalystPlan.hiringManagerSearchQuery,
  booleanSearchString: aiAnalystPlan.booleanSearchString
})
assert.strictEqual(normalizedAi.hiringManagerSearchQuery, AI_ANALYST_QUERY)
assert.strictEqual(normalizedAi.booleanSearchString, AI_ANALYST_QUERY)

const normalizedSwe = normalizeReportData({
  target_role: 'Software Engineer',
  hiringManagerSearchQuery: swePlan.hiringManagerSearchQuery,
  booleanSearchString: swePlan.booleanSearchString
})
assert.strictEqual(normalizedSwe.hiringManagerSearchQuery, SWE_QUERY)
assert.strictEqual(normalizedSwe.booleanSearchString, SWE_QUERY)
console.log('  ✔ normalizeReportData correctly preserved hiringManagerSearchQuery and booleanSearchString for both roles!')

console.log('\n=============================================================')
console.log(' ✔ ALL HIRING MANAGER VERIFICATION CHECKS PASSED (100%)!')
console.log('=============================================================')
