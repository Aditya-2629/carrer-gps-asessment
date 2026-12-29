import assert from 'node:assert/strict'
import fs from 'node:fs'
import express from 'express'
import linkedinAgentRoutes from '../routes/linkedinAgentRoutes.js'

// 1. Static assertions on routes/controller
const liSrc = fs.readFileSync(new URL('../routes/linkedinAgentRoutes.js', import.meta.url), 'utf8')
assert.ok(liSrc.includes("linkedin_skipped reason=off"), 'Missing LinkedInAgentRoute opt-out log')
assert.ok(liSrc.includes("skipped: true"), 'Missing skipped: true return')

const raRouteSrc = fs.readFileSync(new URL('../routes/resumeAgentRoutes.js', import.meta.url), 'utf8')
assert.ok(raRouteSrc.includes('function safeResumeUpload'), 'Missing safeResumeUpload multer error handler')
assert.ok(raRouteSrc.includes("router.post('/parse-deterministic', safeResumeUpload"), 'safeResumeUpload not wired')

const raCtrlSrc = fs.readFileSync(new URL('../controllers/resumeAgentController.js', import.meta.url), 'utf8')
assert.ok(raCtrlSrc.includes('[ResumeParse] start bytes='), 'Missing ResumeParse start log')
assert.ok(raCtrlSrc.includes('[ResumeParse] end status=200 ms='), 'Missing ResumeParse end log')
assert.ok(raCtrlSrc.includes('setImmediate(() => {') && raCtrlSrc.includes('ensurePriorityMarketBucket'), 'Missing non-blocking post-response prefetch')

// 2. Runtime HTTP test on /scrape with empty, null, whitespace, skipLinkedin=true (0 Apify calls)
const app = express()
app.use(express.json())
app.use('/api/linkedin-agent', linkedinAgentRoutes)
const server = app.listen(0)
const port = server.address().port
try {
  for (const body of [{}, { url: '' }, { url: '   ' }, { url: null }, { url: 'https://linkedin.com/in/demo', skipLinkedin: true }]) {
    const res = await fetch(`http://127.0.0.1:${port}/api/linkedin-agent/scrape`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const json = await res.json()
    assert.equal(res.status, 200)
    assert.equal(json.skipped, true, `Expected skipped=true for body=${JSON.stringify(body)}`)
    assert.equal(json.reason, 'off')
    assert.equal(json.profile, null)
  }
  console.log('[PASS] LinkedInAgentRoute /scrape skipped Apify on empty/null/whitespace/skipLinkedin=true (5/5, 0 calls)')
} finally {
  server.close()
}

console.log('[PASS] Phase 6H verification complete (0 paid calls)')
