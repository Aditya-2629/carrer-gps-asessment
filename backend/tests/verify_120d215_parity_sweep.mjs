import assert from 'node:assert/strict'
import fs from 'node:fs'
import { buildCandidateSpecificSummary } from '../services/synthesisSummaryGate27Dec.js'
import { sanitizeFinalCandidateReport } from '../services/reportGeneration.js'
import { redactReportAsync } from '../utils/redactReportAsync.js'

console.log('=== 120d215 REGRESSION & PARITY SWEEP PROOF (LOCAL, Rs 0) ===\n')

// (b) Summary fallback: max 2 natural skills, no 3+ comma keyword dump, <=3 sentences
const sumFallback = buildCandidateSpecificSummary({
  targetRole: 'Operations Analyst',
  verifiedSkills: ['SQL', 'ERP', 'Tableau', 'Python'],
  companies: ['NorthCo'],
  totalApps90d: null,
  metricRatio: 45,
})
assert.ok(!sumFallback.includes('Tableau') && !sumFallback.includes('Python'), `Summary dumped 3rd/4th keyword: ${sumFallback}`)
assert.ok(sumFallback.includes('SQL and ERP'), `Summary missing natural 2-skill phrasing: ${sumFallback}`)
assert.ok((sumFallback.match(/[.!?]+/g) || []).length <= 3, `Summary > 3 sentences: ${sumFallback}`)
console.log('PASS (b): Summary fallback ->', sumFallback)

// (c) Woven vs missing reconciliation from FINAL shippedReport.bullets text
const recon = sanitizeFinalCandidateReport({
  skipLinkedin: true,
  user_answers: { applications90dBand: 'not_sure', funnel90d: { applications90d: null, offers: null } },
  shippedReport: {
    bullets: [
      { bulletId: 'b1', text: 'Automated SQL reporting across 5 hubs.', addedKeywords: ['SQL'], woven: true },
      { bulletId: 'b2', text: 'Coordinated weekly planning meetings.', addedKeywords: ['Snowflake'], woven: true },
    ],
  },
  resume_agent: {
    keywordAlignment: { missingFromResume: ['SQL', 'Snowflake'] },
  },
})
const b1 = recon.shippedReport.bullets.find((b) => b.bulletId === 'b1')
const b2 = recon.shippedReport.bullets.find((b) => b.bulletId === 'b2')
assert.equal(b1.woven, true, 'b1 contains SQL verbatim -> woven=true')
assert.equal(b2.woven, false, 'b2 does NOT contain Snowflake verbatim -> woven must be false')
assert.ok(!recon.resume_agent.keywordAlignment.missingFromResume.includes('SQL'), 'SQL is woven verbatim -> must leave missingFromResume')
assert.ok(recon.resume_agent.keywordAlignment.missingFromResume.includes('Snowflake'), 'Snowflake NOT in final text -> must remain in missingFromResume')
console.log('PASS (c): Woven vs missing reconciled from final text (SQL removed from missing, Snowflake kept & woven=false)')

// (f) LinkedIn OFF demand removed from useReportGuideStore.js
const storeSrc = fs.readFileSync('src/store/useReportGuideStore.js', 'utf8')
assert.ok(!storeSrc.includes('Add a public LinkedIn URL to get an honest profile score.'), 'useReportGuideStore still demands LinkedIn URL')
assert.ok(storeSrc.includes('LinkedIn review skipped'), 'useReportGuideStore missing honest skipped message')
console.log('PASS (f): useReportGuideStore.js zero LinkedIn URL demand when omitted')

// (g) redactReportAsync preserves dashboard.summary & numeric keywordAlignment verbatim pre-unlock
const preUnlock = await redactReportAsync({
  reportUnlocked: false,
  skipLinkedin: true,
  resume_agent: {
    keywordAlignment: { matched: 17, total: 31, pct: 55, matchPercent: 55, marketMatchPct: 55 },
    dashboard: {
      summary: { fix: 0, warn: 3, pass: 15, checksPassed: 9, checksTotal: 14, helping: 15, hurting: 3, xrayTotal: 18 },
      helpingSummary: { helping: 15, hurting: 3, total: 18 },
      keywordAlignment: { matched: 17, total: 31, pct: 55, matchPercent: 55, marketMatchPct: 55 },
    },
  },
}, { cacheKey: { id: 'parity-120d215' }, teaserModeEnabled: true, reportUnlocked: false })

const pd = preUnlock.resume_agent.dashboard
assert.equal(pd.summary.checksPassed, 9)
assert.equal(pd.summary.checksTotal, 14)
assert.equal(pd.summary.helping, 15)
assert.equal(pd.summary.hurting, 3)
assert.equal(pd.summary.xrayTotal, 18)
assert.equal(pd.keywordAlignment.matched, 17)
assert.equal(pd.keywordAlignment.total, 31)
assert.equal(pd.keywordAlignment.pct, 55)
assert.equal(pd.keywordAlignment.marketMatchPct, 55)
console.log('PASS (g): Pre-unlock parity verified (checklist 9/14, helping/hurting 15/3, xray 18, keywords 17/31 55%)')

console.log('\n=== ALL 120d215 PARITY SWEEP CHECKS PASSED (Rs 0) ===')
