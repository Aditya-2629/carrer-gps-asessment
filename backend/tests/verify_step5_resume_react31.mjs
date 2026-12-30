import assert from 'node:assert/strict'
import { condenseVerboseBullet } from '../utils/canonicalShippedSchema.js'
import { getCareerHealthAxes } from '../../src/lib/reportMetrics.js'
import { redactReportAsync } from '../utils/redactReportAsync.js'

console.log('=== STEP 5 REACT #31 + OVERVIEW 0%/null% + UNCLOSED PAREN PROOF (LOCAL, Rs 0) ===\n')

// ---------------------------------------------------------------------------
// 1. Unclosed parenthesis condenser proof (exact live bullet from job 6b353c8e)
// ---------------------------------------------------------------------------
const brokenParenShort = 'Partner to drive fill-rate improvement by 35% relative (about 50 % before.'
const fixedShort = condenseVerboseBullet(brokenParenShort, 32)
assert.ok(!fixedShort.includes('(') || (fixedShort.match(/\(/g) || []).length === (fixedShort.match(/\)/g) || []).length, `Unbalanced paren in: ${fixedShort}`)
assert.ok(fixedShort.includes('35%'), `Lost metric 35% in: ${fixedShort}`)
assert.ok(fixedShort.endsWith('.'), `Must end with period: ${fixedShort}`)
assert.ok(fixedShort.split(/\s+/).length <= 32, `Exceeded 32w cap: ${fixedShort}`)

const brokenParenLong = 'Partner to drive fill-rate improvement by 35% relative (about 50 % before implementing new weekly tracking cadence.'
const fixedLong = condenseVerboseBullet(brokenParenLong, 32)
assert.equal((fixedLong.match(/\(/g) || []).length, (fixedLong.match(/\)/g) || []).length, `Unbalanced paren in long: ${fixedLong}`)
assert.ok(fixedLong.includes('35%'), `Lost metric 35% in long: ${fixedLong}`)
assert.ok(fixedLong.endsWith('.'), `Long must end with period: ${fixedLong}`)
assert.ok(fixedLong.split(/\s+/).length <= 32, `Long exceeded 32w cap: ${fixedLong}`)
console.log(`PASS (1a): short unclosed paren -> "${fixedShort}" (${fixedShort.split(/\s+/).length}w)`)
console.log(`PASS (1b): long unclosed paren  -> "${fixedLong}" (${fixedLong.split(/\s+/).length}w)`)

// ---------------------------------------------------------------------------
// 2. Overview keyword match never drops to 0% or {locked: true} object
// ---------------------------------------------------------------------------
const reportWithTeaserKa = {
  skipLinkedin: true,
  linkedinSectionOmitted: true,
  keywordAlignment: {
    pct: { locked: true, lockedReason: 'Locked — Book Free 1:1 Call to Unlock' },
    matchPercent: 55,
    marketMatchPct: 55,
    matchedInExperience: [{ locked: true, lockedReason: 'Locked' }],
    missingFromResume: [{ locked: true, lockedReason: 'Locked' }],
  },
  resume_agent: {
    dashboard: {
      grades: { impact: { score: 72, facts: [{ locked: true, lockedReason: 'Locked' }] } },
    },
  },
  canonicalNumbers: { overallScore: null, pillars: { resume25: 18, linkedin25: null, outbound25: null, interview25: null } },
}
const health = getCareerHealthAxes(reportWithTeaserKa)
const marketAxis = health.axes.find((a) => a.key === 'market')
assert.equal(marketAxis?.current, 55, `Expected canonical market axis 55 (not 0 or object), got ${marketAxis?.current}`)
assert.ok(!JSON.stringify(health).includes('null%'), 'Health axes must never contain "null%"')
console.log(`PASS (2): getCareerHealthAxes ignores {locked: true} on ka.pct and resolves market=${marketAxis.current}%`)

// ---------------------------------------------------------------------------
// 3. teaserRedactor preserves numeric pct & marketMatchPct (no {locked: true} object)
// ---------------------------------------------------------------------------
const redacted = await redactReportAsync({
  reportUnlocked: false,
  keywordAlignment: {
    pct: 55,
    matchPercent: 55,
    marketMatchPct: 55,
    matched: 17,
    total: 31,
    matchedInExperience: ['SAP', 'SQL'],
    missingFromResume: ['Snowflake', 'Tableau'],
  },
  resume_agent: {
    keywordAlignment: {
      pct: 55,
      matchPercent: 55,
      marketMatchPct: 55,
      matchedInExperience: ['SAP', 'SQL'],
      missingFromResume: ['Snowflake', 'Tableau'],
    },
    dashboard: {
      score: 72,
      keywordAlignment: {
        pct: 55,
        matchPercent: 55,
        marketMatchPct: 55,
        matchedInExperience: ['SAP', 'SQL'],
        missingFromResume: ['Snowflake', 'Tableau'],
      },
      bulletAudit: [
        {
          bulletId: 'exp_0_b0',
          status: 'pass',
          verdict: 'helping',
          addedKeywords: ['SAP'],
          addedMetrics: ['22%'],
          focusNote: 'Quantified impact',
          text: 'Led ERP planning across 14 sites.',
          rewritten: 'Led ERP planning across 14 sites.',
        },
      ],
    },
  },
}, { cacheKey: { id: 'step5-react31-proof' }, teaserModeEnabled: true, reportUnlocked: false })

const rKa = redacted.resume_agent?.dashboard?.keywordAlignment || {}
assert.equal(typeof rKa.matchPercent, 'number', `matchPercent must stay numeric, got ${typeof rKa.matchPercent}`)
assert.ok(rKa.pct === undefined || typeof rKa.pct === 'number', `ka.pct must never become a {locked} object, got ${JSON.stringify(rKa.pct)}`)
assert.ok(rKa.marketMatchPct === undefined || typeof rKa.marketMatchPct === 'number', `ka.marketMatchPct must never become a {locked} object, got ${JSON.stringify(rKa.marketMatchPct)}`)

// Verify rendered string fields in teaser bulletAudit are never raw objects
for (const b of (redacted.resume_agent?.dashboard?.bulletAudit || [])) {
  for (const field of ['status', 'verdict', 'focusNote', 'critique', 'whyItWorks', 'reason']) {
    if (b[field] != null) {
      assert.notEqual(typeof b[field], 'object', `Teaser bulletAudit.${field} MUST be primitive, got object: ${JSON.stringify(b[field])}`)
    }
  }
  for (const arrField of ['addedKeywords', 'addedMetrics']) {
    if (Array.isArray(b[arrField])) {
      for (const el of b[arrField]) {
        assert.equal(typeof el, 'string', `Teaser bulletAudit.${arrField}[] MUST be string, got ${typeof el}`)
      }
    }
  }
}
console.log('PASS (3): teaserRedactor preserves numeric pct/matchPercent/marketMatchPct & zero raw object string fields')

console.log('\n=== ALL STEP 5 CHECKS PASSED (Rs 0) ===')
