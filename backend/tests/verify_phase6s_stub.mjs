import assert from 'node:assert/strict'
import fs from 'node:fs'
import { redactReportAsync, __redactCacheForTest } from '../utils/redactReportAsync.js'
import { redactReportForTeaser } from '../utils/teaserRedactor.js'
import { checkSynthesisSummary } from '../services/synthesisSummaryGate27Dec.js'
import { stripActionPlanPromptLeaks, sanitizeActionPlanQuality } from '../services/dynamicActionPlanAgent.js'
import { repairHostileGarbleBullets } from '../agents/resume/validation/hostileGarbleGuard28Dec.js'
import { computeCanonicalBulletMetrics, resolveReportFunnel } from '../../src/lib/reportMetrics.js'
import { STAGE_PROGRESS } from '../../src/lib/reportJobRecovery.js'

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
const directRedacted = redactReportForTeaser(report, { teaserModeEnabled: true, teaserVisiblePercent: 50, reportUnlocked: false })
assert.equal(directRedacted.skipLinkedin, true, 'teaserRedactor must preserve skipLinkedin=true')
assert.equal(directRedacted.linkedinSectionOmitted, true, 'teaserRedactor must preserve linkedinSectionOmitted=true')
const bnSrc = fs.readFileSync(new URL('../../src/components/report/ReportBottomNav.jsx', import.meta.url), 'utf8')
assert.ok(!bnSrc.includes('Completed All 4 Sections'), 'Hardcoded "Completed All 4 Sections" must be removed')
assert.ok(bnSrc.includes('Completed All {tabList.length} Sections'), 'Bottom nav must derive count from tabList.length')
console.log('[PASS] 1. Pre-unlock LinkedIn opt-out & dynamic bottom nav count')

// 2. Weave retention: minor dropped number preserves woven keywords inline when <= 45 words
const weaveRes = repairHostileGarbleBullets([
  {
    bulletId: 'exp_0_b0',
    original: 'Built SQL reporting workflows across 12 teams reducing manual effort.',
    rewritten: 'Built automated SQL and Airflow reporting workflows across business teams, cutting manual effort.',
    addedKeywords: ['Airflow'],
  },
])
assert.equal(weaveRes.skillsWovenCount, 1, 'Expected skillsWovenCount=1 after inline number preservation')
assert.ok(weaveRes.bullets[0].rewritten.includes('Airflow'), 'Woven keyword must be retained')
assert.ok(weaveRes.bullets[0].rewritten.includes('12'), 'Dropped original number must be preserved inline')
console.log(`[PASS] 2. Weave retention preserved keyword & number (woven=${weaveRes.skillsWovenCount}, added=${weaveRes.skillsAddedCount})`)

// 3. Summary critic rewrite JSON fence guard present
const qlSrc = fs.readFileSync(new URL('../agents/resume/validation/qualityLanes.js', import.meta.url), 'utf8')
assert.ok(qlSrc.includes("replace(/^```(?:json)?\\s*/i, '')"), 'summary_critic_rewrite must strip markdown JSON fences')
console.log('[PASS] 3. Summary critic rewrite JSON fence parsing guard')

// 4. Canonical Resume Lab metrics (checklist, X-Ray, Brevity share one computation)
const m = computeCanonicalBulletMetrics([
  { verdict: 'helping', proposedRewrite: 'Automated ETL pipeline with Airflow cutting latency by 30%' },
  { verdict: 'hurting', original: 'Worked on SQL queries' },
  { verdict: 'helping', isNewAdded: true, proposedRewrite: 'Built dbt models for executive reporting' },
])
assert.equal(m.total, 3)
assert.equal(m.helpingCount, 2)
assert.equal(m.hurtingCount, 1)
assert.equal(m.newAddedCount, 1)
assert.ok(m.avgWordCount > 0, 'Average word count must be derived from active bullets')
console.log(`[PASS] 4. Canonical Resume Lab metrics (helping=${m.helpingCount}, hurting=${m.hurtingCount}, avgWords=${m.avgWordCount})`)

// 5. Internal token stripper: E1/E2/E9, (20 words), 0 Step Tool —, Phase 1:
const leaked = 'E1: Phase 1: 0 Step Tool — Fix your summary (20 words) [E9] cleanly.'
const cleaned = stripActionPlanPromptLeaks(leaked)
assert.ok(!/\bE1\b|\bE9\b|0 Step Tool|\(20 words\)|Phase 1:/i.test(cleaned), `Internal leak survived: ${cleaned}`)
const qCleaned = sanitizeActionPlanQuality({ summary: leaked }, { linkedinOff: true, targetLocation: 'Austin, TX' })
assert.ok(!/\bE1\b|\bE9\b|0 Step Tool|\(20 words\)|Phase 1:/i.test(qCleaned.summary))
console.log('[PASS] 5. Internal tokens (E1/E9, 0 Step Tool —, (20 words), Phase 1:) stripped')

// 6. Score presentation (no "Partial score" literal in ReportHero)
const heroSrc = fs.readFileSync(new URL('../../src/components/report/ReportHero.jsx', import.meta.url), 'utf8')
assert.ok(!heroSrc.includes("'Partial score'"), 'ReportHero must not render "Partial score" literal')
console.log('[PASS] 6. Score presentation removes "Partial score" label')

// 7. Unknown funnel stays null (NEVER coerced to 0)
const funnel = resolveReportFunnel({
  user_answers: {
    applications90d: '25',
    recruiterScreens: 'I do not know',
    technicalRounds: 'unknown',
    finalRounds: null,
  },
})
assert.equal(funnel.applications90d, 25)
assert.equal(funnel.recruiterScreens, null, 'Unknown recruiterScreens must stay null, never 0')
assert.equal(funnel.technicalRounds, null, 'Unknown technicalRounds must stay null, never 0')
assert.equal(funnel.finalRounds, null, 'Missing finalRounds must stay null, never 0')
console.log('[PASS] 7. Unknown funnel rows stay null, never coerced to 0')

// 8. Redact cache hit across callers using userId + overallScore, bounded LRU <= 8, synthesis combined touches, STAGE_PROGRESS checkpoints
const tHit = Date.now()
const hit = await redactReportAsync(report, { teaserModeEnabled: true, teaserVisiblePercent: 50, reportUnlocked: false })
const hitMs = Date.now() - tHit
assert.equal(hit.canonicalNumbers?.overallScore ?? hit.canonicalNumbers?.partialScore, redacted.canonicalNumbers?.overallScore ?? redacted.canonicalNumbers?.partialScore)
assert.ok(hitMs < 15, `Expected cache hit < 15ms, got ${hitMs}ms`)
for (let i = 0; i < 12; i++) {
  await redactReportAsync({ ...report, userId: `u_${i}` }, { teaserModeEnabled: true, teaserVisiblePercent: 50, reportUnlocked: false })
}
assert.ok(__redactCacheForTest.size <= 8, `Expected LRU cache <= 8, got ${__redactCacheForTest.size}`)
const syn = checkSynthesisSummary(
  {
    executiveSummary: 'For Supply Chain Analyst, your SAP and SQL work delivered clear results.',
    bottleneck: { title: 'Screening', diagnosis: 'Early stage drop-off across 100 applications.', recommendedPivot: 'Tighten bullets for screens.' },
  },
  { targetRole: 'Supply Chain Analyst', verifiedSkills: ['SAP', 'SQL'], totalApps90d: 100, calls90d: 3 }
)
assert.ok(!syn.flags.some((f) => f.type === 'summary_generic_swap'), 'Should not fail summary_generic_swap when combined touches >= 2')
for (const ck of ['pre_llm_assembly', 'prompt_build', 'diagnosis', 'synthesis', 'action_plan', 'full_rewrite', 'assembly']) {
  assert.ok(STAGE_PROGRESS[ck], `Missing STAGE_PROGRESS checkpoint: ${ck}`)
}
console.log(`[PASS] 8. Redact cache hit=${hitMs}ms, LRU=${__redactCacheForTest.size} (<=8), synthesis touches, checkpoints`)

// 9. Mascot bottom-[79px] alignment & phoneSkipped API suppression + null whatsappUrl
const mascotSrc = fs.readFileSync(new URL('../../src/components/report/CraftureLivingCopilot.jsx', import.meta.url), 'utf8')
assert.ok(mascotSrc.includes('bottom-[79px] right-6'), 'Mascot must sit at bottom-[79px] right-6')
const alcSrc = fs.readFileSync(new URL('../controllers/adminLeadController.js', import.meta.url), 'utf8')
assert.ok(alcSrc.includes('const whatsappUrl = phoneSkipped') && alcSrc.includes('? null'), 'whatsappUrl must be null when phoneSkipped is true')
console.log('[PASS] 9. Mascot alignment & phoneSkipped API suppression')

console.log('[PASS] Phase 6S ALL 9 checks complete (0 paid calls)')
