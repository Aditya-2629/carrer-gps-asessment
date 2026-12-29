import assert from 'node:assert/strict'
import fs from 'node:fs'
import { redactReportAsync, __redactCacheForTest } from '../utils/redactReportAsync.js'
import { checkSynthesisSummary } from '../services/synthesisSummaryGate27Dec.js'
import { stripActionPlanPromptLeaks, sanitizeActionPlanQuality } from '../services/dynamicActionPlanAgent.js'

// 1. Pre-unlock payload preserves skipLinkedin & linkedinSectionOmitted identically
__redactCacheForTest.clear()
const report = {
  userId: 'phase6s_user_001',
  career_health_score: 74,
  score: 74,
  skipLinkedin: true,
  linkedinSectionOmitted: true,
  linkedin_agent: { dataAvailable: false, reason: 'not_provided', linkedinSectionOmitted: true },
  canonicalNumbers: { overallScore: 74, resumeScore: 78, linkedinScore: null, measuredPillars: 3, partialScore: 56, partialMax: 75, pillars: { resume25: 20, linkedin25: null, outbound25: 18, interview25: 18 } },
  score_breakdown: { resume: { score: 20, assessed: true, maxScore: 25 }, outbound: { score: 18, assessed: true, maxScore: 25 }, interview: { score: 18, assessed: true, maxScore: 25 } },
}
const redacted = await redactReportAsync(report, { teaserModeEnabled: true, teaserVisiblePercent: 50, reportUnlocked: false })
assert.equal(redacted.skipLinkedin, true, 'Pre-unlock payload must preserve skipLinkedin=true')
assert.equal(redacted.linkedinSectionOmitted, true, 'Pre-unlock payload must preserve linkedinSectionOmitted=true')
console.log('[PASS] Pre-unlock redacted payload preserves skipLinkedin & linkedinSectionOmitted')

// 2. Redact cache hit across callers using userId + overallScore & bounded LRU <= 8
const tHit = Date.now()
const hit = await redactReportAsync(report, { teaserModeEnabled: true, teaserVisiblePercent: 50, reportUnlocked: false })
const hitMs = Date.now() - tHit
assert.equal(hit.canonicalNumbers?.overallScore ?? hit.canonicalNumbers?.partialScore, redacted.canonicalNumbers?.overallScore ?? redacted.canonicalNumbers?.partialScore)
assert.ok(hitMs < 15, `Expected cache hit < 15ms, got ${hitMs}ms`)
for (let i = 0; i < 12; i++) {
  await redactReportAsync({ ...report, userId: `u_${i}` }, { teaserModeEnabled: true, teaserVisiblePercent: 50, reportUnlocked: false })
}
assert.ok(__redactCacheForTest.size <= 8, `Expected LRU cache <= 8, got ${__redactCacheForTest.size}`)
console.log(`[PASS] Redact cache hit=${hitMs}ms & LRU bounded size=${__redactCacheForTest.size} (<= 8)`)

// 3. ReportBottomNav uses dynamic tabList.length (never hardcoded "Completed All 4 Sections")
const bnSrc = fs.readFileSync(new URL('../../src/components/report/ReportBottomNav.jsx', import.meta.url), 'utf8')
assert.ok(!bnSrc.includes('Completed All 4 Sections'), 'Hardcoded "Completed All 4 Sections" must be removed')
assert.ok(bnSrc.includes('Completed All {tabList.length} Sections'), 'Bottom nav must derive count from tabList.length')
console.log('[PASS] ReportBottomNav dynamically displays tabList.length')

// 4. Internal token stripper: E1/E2/E9, (20 words), 0 Step Tool —
const leaked = 'E1: 0 Step Tool — Fix your summary (20 words) [E9] cleanly.'
const cleaned = stripActionPlanPromptLeaks(leaked)
assert.ok(!/\bE1\b|\bE9\b|0 Step Tool|\(20 words\)/i.test(cleaned), `Internal leak survived: ${cleaned}`)
const qCleaned = sanitizeActionPlanQuality({ summary: leaked }, { linkedinOff: true, targetLocation: 'Austin, TX' })
assert.ok(!/\bE1\b|\bE9\b|0 Step Tool|\(20 words\)/i.test(qCleaned.summary))
console.log('[PASS] Internal tokens (E1/E9, 0 Step Tool —, (20 words)) stripped cleanly')

// 5. Synthesis combined touches check (does not fail attempt #1 when combined touches >= 2)
const syn = checkSynthesisSummary(
  {
    executiveSummary: 'For Supply Chain Analyst, your SAP and SQL work delivered clear results.',
    bottleneck: { title: 'Screening', diagnosis: 'Early stage drop-off across 100 applications.', recommendedPivot: 'Tighten bullets for screens.' },
  },
  { targetRole: 'Supply Chain Analyst', verifiedSkills: ['SAP', 'SQL'], totalApps90d: 100, calls90d: 3 }
)
assert.ok(!syn.flags.some((f) => f.type === 'summary_generic_swap'), 'Should not fail summary_generic_swap when combined touches >= 2')
console.log(`[PASS] synthesisSummaryGate combined touches: summary=${syn.summaryTouches} bottleneck=${syn.bottleneckTouches}`)

// 6. Mascot bottom-[79px] alignment & phoneSkipped API suppression
const mascotSrc = fs.readFileSync(new URL('../../src/components/report/CraftureLivingCopilot.jsx', import.meta.url), 'utf8')
assert.ok(mascotSrc.includes('bottom-[79px] right-6'), 'Mascot must sit at bottom-[79px] right-6')
const alcSrc = fs.readFileSync(new URL('../controllers/adminLeadController.js', import.meta.url), 'utf8')
assert.ok(alcSrc.includes('phoneSkipped === true') && alcSrc.includes('whatsappUrl'), 'Missing phoneSkipped/whatsappUrl handling')
console.log('[PASS] Phase 6S verification complete (0 paid calls)')
