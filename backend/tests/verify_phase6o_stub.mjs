import assert from 'node:assert/strict'
import fs from 'node:fs'
import {
  sanitizeActionPlanQuality,
  dedupeMissingAgainstAdded,
  hasRedundantApplyingWeave,
} from '../services/dynamicActionPlanAgent.js'
import { redactPiiText } from '../services/dynamicDiagnosis/causeDossier.js'

// 1. Redundant "applying Requirements Gathering" near "business requirements"
assert.equal(hasRedundantApplyingWeave('Worked with stakeholders, applying Requirements Gathering to translate business requirements into system design decisions.'), true)
assert.equal(hasRedundantApplyingWeave('Built automated SQL reporting pipelines for weekly finance reviews.'), false)
console.log('[PASS] hasRedundantApplyingWeave detects redundant "applying Requirements Gathering" phrasing')

// 2. Alias deduplication: "Bills of Materials (BOMs)" in Added removes "BOM" / "BOMs" from Missing
const deduped = dedupeMissingAgainstAdded(['BOM', 'BOMs', 'SQL', 'Oracle'], ['Bills of Materials (BOMs)'])
assert.deepEqual(deduped, ['SQL', 'Oracle'])
console.log('[PASS] dedupeMissingAgainstAdded removed BOM/BOMs when "Bills of Materials (BOMs)" is in Added')

// 3. causeDossier never redacts city names (Ahmedabad, Pune, Austin) into [company]
const masked = redactPiiText('Based in Ahmedabad, worked at Acme Ahmedabad on ERP rollouts in Pune and Austin.', {
  names: ['Jane Doe'],
  companies: ['Acme Ahmedabad'],
  locations: ['Ahmedabad', 'Pune', 'Austin'],
})
assert.ok(masked.includes('Based in Ahmedabad'), `Standalone Ahmedabad was wrongly redacted: ${masked}`)
assert.ok(masked.includes('Pune') && masked.includes('Austin'), `City was wrongly redacted: ${masked}`)
assert.ok(!masked.includes('Acme'), `Company name should be redacted: ${masked}`)
console.log('[PASS] causeDossier.redactPii preserved Ahmedabad/Pune/Austin while redacting company')

// 4. Action plan sanitizer: glued words, "Use 20 words.", "380+ Weekly Apps", non-US H-1B/US work auth/MyVisaJobs, Day 1 guarantee
const raw = {
  summary: 'Check workauthorization and highdemand roles. Use 20 words. Authorized to work in the US with H-1B on MyVisaJobs.',
  target: '380+ Weekly Apps; >= 5 Calls',
  sevenDayQuickPlan: [
    { day: 'Day 2', title: 'Audit bullets' },
    { day: 'Day 3', title: 'Send targeted apps' },
  ],
}
const cleaned = sanitizeActionPlanQuality(raw, { linkedinOff: true, targetLocation: 'Bengaluru, India', phoneSkipped: true })
assert.ok(cleaned.summary.includes('work authorization') && cleaned.summary.includes('high-demand'))
assert.ok(!/Use 20 words|Authorized to work in the US|H-1B|MyVisaJobs/i.test(cleaned.summary), `Leak survived: ${cleaned.summary}`)
assert.ok(!/380\+ Weekly Apps/i.test(cleaned.target), `Mass-apply survived: ${cleaned.target}`)
assert.equal(cleaned.sevenDayQuickPlan[0].day, 'Day 1', 'sevenDayQuickPlan MUST start with Day 1')
console.log('[PASS] sanitizeActionPlanQuality: glued words, Use 20 words, 380+ Weekly Apps, non-US visa, Day 1 guaranteed')

// 5. Static assertions: situationalPlaybookEngine & resumeScorecard
const spSrc = fs.readFileSync(new URL('../utils/situationalPlaybookEngine.js', import.meta.url), 'utf8')
assert.ok(!spSrc.includes('380+ Weekly Apps'), 'situationalPlaybookEngine.js must NOT contain 380+ Weekly Apps')
const scSrc = fs.readFileSync(new URL('../agents/resume/scoring/resumeScorecard.js', import.meta.url), 'utf8')
assert.ok(scSrc.includes("/\\d/.test(String(b.text || ''))"), 'resumeScorecard must verify digit before Clear, quantified accomplishment')
console.log('[PASS] Phase 6O complete verification passed (0 paid calls)')
