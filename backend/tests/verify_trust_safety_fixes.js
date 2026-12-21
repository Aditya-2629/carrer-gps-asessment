/**
 * Trust-and-safety regression tests (no DB / no LLM / no network).
 * Run: node backend/tests/verify_trust_safety_fixes.js
 * Asserts the silent-failure cases from the 22 Dec 2026 audit now produce
 * honest degraded/null states instead of invented data.
 */
import assert from 'node:assert'
import { computeCareerGpsScore } from '../agents/assessment/assessmentAgent.js'
import { collectAddedItemsReview } from '../utils/addedItemsReview.js'
import { resolveFourPillars } from '../../src/lib/reportMetrics.js'
// NOTE: src/lib/api.js is not Node-importable (Vite aliases); its null-score
// behaviour is covered by the frontend build + code review, not this test.

let passed = 0
const check = (name, fn) => {
  fn()
  passed += 1
  console.log(`ok - ${name}`)
}

// 1. Empty report must NOT render 65/100; pillars null.
check('empty report pillars null, overall null', () => {
  const p = resolveFourPillars({})
  assert.equal(p.resume25, null)
  assert.equal(p.linkedin25, null)
  assert.equal(p.overallScore, null)
})

// 2. Real 0 score stays 0, not 18/25.
check('real zero stays zero', () => {
  const p = resolveFourPillars({ score_breakdown: { resume: { score: 0 } } })
  assert.equal(p.resume25, 0)
  assert.equal(p.overallScore, 0)
})

// 3. Assessment score: no resume/linkedin agent = null pillars, provisional.
check('computeCareerGpsScore no defaults 68/65', () => {
  const s = computeCareerGpsScore({ answers: {}, resumeAgent: null, linkedinAgent: null })
  assert.equal(s.four_pillars.resume.score, null)
  assert.equal(s.four_pillars.linkedin.score, null)
  assert.equal(s.provisional, true)
})

// 4. LinkedIn unavailable (dataAvailable false) is unscored, not 65 and not 0.
check('linkedin unavailable unscored', () => {
  const s = computeCareerGpsScore({
    answers: {},
    resumeAgent: { dashboard: { score: 80 } },
    linkedinAgent: { dataAvailable: false, score: 0 },
  })
  assert.equal(s.four_pillars.linkedin.score, null)
  assert.equal(s.four_pillars.resume.score, 80)
})


// 6. Added items review flags woven skills, added metrics, new bullets.
check('collectAddedItemsReview flags additions', () => {
  const review = collectAddedItemsReview({
    bulletRewrites: [
      {
        bulletId: 'exp_001_b01',
        original: 'Built dashboards',
        rewrittenText: 'Built Snowflake dashboards, cutting report time by 40%',
        addedKeywords: ['Snowflake'],
        addedMetrics: ['40%'],
      },
      {
        bulletId: 'exp_001_new_01',
        isNewAdded: true,
        rewrittenText: 'Led Kafka migration',
        addedKeywords: ['Kafka'],
      },
    ],
    keywordAlignment: { wovenKeywords: ['dbt'] },
  })
  assert.equal(review.requiresAdminReview, true)
  assert.deepEqual(review.addedSkills.map((x) => x.skill).sort(), ['Kafka', 'Snowflake', 'dbt'])
  assert.equal(review.addedMetrics.length, 1)
  assert.equal(review.newBullets.length, 1)
  assert.ok(review.addedSkills.every((x) => x.flagged))
})

// 7. Clean report needs no admin review gate.
check('clean report no review required', () => {
  const review = collectAddedItemsReview({
    bulletRewrites: [{ original: 'Built dashboards', rewrittenText: 'Built dashboards for ops team' }],
  })
  assert.equal(review.requiresAdminReview, false)
})

console.log(`\nAll ${passed} trust-safety checks passed.`)
