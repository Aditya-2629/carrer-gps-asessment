import assert from 'node:assert/strict'
import fs from 'node:fs'

// 1. FileUpload must NOT auto-call scrapeLinkedInProfile on Step 1 upload
const fuSrc = fs.readFileSync(new URL('../../src/components/ui/FileUpload.jsx', import.meta.url), 'utf8')
assert.ok(!fuSrc.includes('scrapeLinkedInProfile'), 'FileUpload.jsx must NOT auto-call scrapeLinkedInProfile during upload!')
assert.ok(fuSrc.includes('TRANSIENT_SERVER_ERROR'), 'FileUpload.jsx must distinguish 502/network errors from invalid resumes')
assert.ok(fuSrc.includes('Temporary Upload Issue — Please Retry'), 'Missing retryable UI title for transient 502 errors')
console.log('[PASS] FileUpload.jsx: 0 auto LinkedIn scrapes + transient 502 separated from Invalid Resume Document')

// 2. resumeAgentController must return 200 BEFORE running MarketJdRetriever prefetch + log finish telemetry
const ctrlSrc = fs.readFileSync(new URL('../controllers/resumeAgentController.js', import.meta.url), 'utf8')
const resJsonIdx = ctrlSrc.indexOf('res.status(200).json(payload)')
const prefetchIdx = ctrlSrc.indexOf('ensurePriorityMarketBucket({')
assert.ok(resJsonIdx > 0 && prefetchIdx > resJsonIdx, 'MarketJdRetriever prefetch MUST run AFTER res.status(200).json(payload)')
assert.ok(ctrlSrc.includes('aborted=${Boolean(req.aborted)}'), 'Missing aborted telemetry in ResumeParse log')
assert.ok(ctrlSrc.includes('writableEnded=${Boolean(res.writableEnded)}'), 'Missing writableEnded telemetry in ResumeParse log')
assert.ok(ctrlSrc.includes('respBytes=${respBytes}'), 'Missing respBytes telemetry in ResumeParse log')
console.log('[PASS] resumeAgentController.js: non-blocking post-response prefetch + full completion telemetry')

// 3. Mascot spacing above FeedbackWidget pill
const mascotSrc = fs.readFileSync(new URL('../../src/components/report/CraftureLivingCopilot.jsx', import.meta.url), 'utf8')
assert.ok(mascotSrc.includes('bottom-[7.5rem] right-6'), 'Missing mascot bottom-[7.5rem] spacing above Feedback pill')
console.log('[PASS] CraftureLivingCopilot.jsx: clear bottom-[7.5rem] gap above Feedback pill')

console.log('[PASS] Phase 6J verification complete (0 paid calls)')
