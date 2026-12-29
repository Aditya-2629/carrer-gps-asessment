import assert from 'node:assert/strict'
import fs from 'node:fs'
import { redactReportAsync, __redactCacheForTest } from '../utils/redactReportAsync.js'

// (a) redactReportAsync with user.aiReport (NO top-level _id) + explicit cacheKey hits cache in < 5ms on 2nd call
__redactCacheForTest.clear()
const aiReportNoId = {
  target_role: 'Supply Chain Analyst',
  career_health_score: 74,
  score: 74,
  canonicalNumbers: { overallScore: 74, resumeScore: 78, linkedinScore: null, measuredPillars: 3, partialScore: 56, partialMax: 75, pillars: { resume25: 20, linkedin25: null, outbound25: 18, interview25: 18 } },
  score_breakdown: { resume: { score: 20, assessed: true, maxScore: 25 }, outbound: { score: 18, assessed: true, maxScore: 25 }, interview: { score: 18, assessed: true, maxScore: 25 } },
}
const opts = { cacheKey: { id: 'user_6t_001', ver: '2026-12-29T21:00:00Z' }, teaserModeEnabled: true, teaserVisiblePercent: 50, reportUnlocked: false }
const cold = await redactReportAsync(aiReportNoId, opts)
const tWarm = Date.now()
const warm = await redactReportAsync(aiReportNoId, opts)
const warmMs = Date.now() - tWarm
assert.ok(warmMs < 5, `Expected explicit cacheKey hit < 5ms, got ${warmMs}ms`)
assert.deepEqual(warm.canonicalNumbers, cold.canonicalNumbers)
assert.ok(__redactCacheForTest.size <= 8)
console.log(`[PASS] (a) explicit cacheKey hit in ${warmMs}ms with no top-level _id (LRU=${__redactCacheForTest.size})`)

// Verify all 9 callers pass cacheKey
const callerFiles = [
  ['../controllers/assessmentController.js', 5],
  ['../controllers/chatController.js', 1],
  ['../controllers/otpController.js', 1],
  ['../routes/reportJobRoutes.js', 1],
  ['../utils/adminEmails.js', 1],
]
for (const [rel, minCount] of callerFiles) {
  const src = fs.readFileSync(new URL(rel, import.meta.url), 'utf8')
  const count = (src.match(/cacheKey:\s*\{/g) || []).length
  assert.ok(count >= minCount, `${rel}: expected >= ${minCount} cacheKey passes, got ${count}`)
}
console.log('[PASS] All 9 redactReportAsync callers pass explicit cacheKey')

// (b) FunnelGridInput preserves null on unknown / never coerces ?? 0
const fgSrc = fs.readFileSync(new URL('../../src/components/ui/FunnelGridInput.jsx', import.meta.url), 'utf8')
assert.ok(!fgSrc.includes('funnelData.recruiterScreens ?? 0'), 'recruiterScreens must NOT coerce ?? 0')
assert.ok(!fgSrc.includes('funnelData.finalRounds ?? 0'), 'finalRounds must NOT coerce ?? 0')
assert.ok(fgSrc.includes('funnelData.recruiterScreens ?? null'), 'recruiterScreens must stay null')
assert.ok(fgSrc.includes('funnelData.finalRounds ?? null'), 'finalRounds must stay null')
const rgSrc = fs.readFileSync(new URL('../services/reportGeneration.js', import.meta.url), 'utf8')
assert.ok(rgSrc.includes('const _optFunnel ='), 'reportGeneration must preserve null unknown funnel values')
const apSrc = fs.readFileSync(new URL('../services/dynamicActionPlanAgent.js', import.meta.url), 'utf8')
assert.ok(apSrc.includes('const _toNullableNum =') && apSrc.includes(": 'unknown'"), 'dynamicActionPlanAgent must preserve null and unknown callbackRate')
console.log('[PASS] (b) Frontend + backend keep unknown funnel stages null (0 invented 0% conversion)')

// (c) resumeScorecard single source of truth & ResumeBulletAudit reads backend helpingSummary
const scSrc = fs.readFileSync(new URL('../agents/resume/scoring/resumeScorecard.js', import.meta.url), 'utf8')
assert.ok(scSrc.includes('avgWordCount: canonicalAvgWordCount'), 'helpingSummary must include avgWordCount')
assert.ok(scSrc.includes('Average bullet length: ${shownAvg} words'), 'Brevity must use shownAvg instead of raw len.avg')
assert.ok(!scSrc.includes('Average bullet length: ${len.avg} words'), 'Raw len.avg must be replaced')
const baSrc = fs.readFileSync(new URL('../../src/components/report/ResumeBulletAudit.jsx', import.meta.url), 'utf8')
assert.ok(baSrc.includes('backendSummary.helpingCount'), 'ResumeBulletAudit must prefer backend helpingSummary')
console.log('[PASS] (c) resumeScorecard & ResumeBulletAudit share canonical helpingSummary + avgWordCount')

// (d) fullResumeRewrite logs wovenBeforeGuards & wovenAfterGuards honestly
const fwSrc = fs.readFileSync(new URL('../agents/resume/synthesis/fullResumeRewrite.js', import.meta.url), 'utf8')
assert.ok(fwSrc.includes('wovenBeforeGuards=${wovenBeforeGuards} wovenAfterGuards=${wovenAfterGuards}'), 'Missing wovenBeforeGuards/wovenAfterGuards log')
console.log('[PASS] (d) fullResumeRewrite logs wovenBeforeGuards & wovenAfterGuards honestly')
console.log('[PASS] Phase 6T surgical verification complete (0 paid calls)')
