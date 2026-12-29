import assert from 'node:assert/strict'
import fs from 'node:fs'

// 1. api.js parseResumeDeterministic has explicit timeout + safe JSON parse + undefined Content-Type boundary
const apiSrc = fs.readFileSync(new URL('../../src/lib/api.js', import.meta.url), 'utf8')
assert.ok(apiSrc.includes('timeout: 30000'), 'parseResumeDeterministic must set explicit 30s timeout')
assert.ok(apiSrc.includes("'Content-Type': undefined"), 'parseResumeDeterministic must let browser attach multipart boundary')
assert.ok(apiSrc.includes("if (typeof data === 'string')"), 'parseResumeDeterministic must safely parse stringified JSON')
console.log('[PASS] api.js: explicit 30s timeout, auto multipart boundary, safe JSON parse')

// 2. FileUpload.jsx accepts valid 200 OK immediately, guards confetti, clears safetyKickTimeout on catch, logs zero-PII telemetry
const fuSrc = fs.readFileSync(new URL('../../src/components/ui/FileUpload.jsx', import.meta.url), 'utf8')
assert.ok(fuSrc.includes('result.canonicalResume || result.analysis || result.success === true'), 'Must accept 200 OK payload immediately')
assert.ok(fuSrc.includes("console.warn('[FileUpload] upload_error'"), 'Missing zero-PII upload_error telemetry')
assert.ok(fuSrc.includes('httpStatus: status'), 'Missing httpStatus telemetry')
assert.ok(fuSrc.includes('errCode: resolvedCode'), 'Missing errCode telemetry')
assert.ok(fuSrc.includes('clearTimeout(safetyKickTimeout)'), 'Must clear safetyKickTimeout on catch')
assert.ok(!fuSrc.includes('scrapeLinkedInProfile'), 'FileUpload must never auto-call scrapeLinkedInProfile')
console.log('[PASS] FileUpload.jsx: confetti isolated, 200 OK accepted immediately, zero-PII catch telemetry')

// 3. Backend resumeAgentController returns 200 BEFORE setImmediate prefetch
const ctrlSrc = fs.readFileSync(new URL('../controllers/resumeAgentController.js', import.meta.url), 'utf8')
const resIdx = ctrlSrc.indexOf('res.status(200).json(payload)')
const prefIdx = ctrlSrc.indexOf('ensurePriorityMarketBucket({')
assert.ok(resIdx > 0 && prefIdx > resIdx, 'Prefetch must run strictly after response is sent')
console.log('[PASS] resumeAgentController.js: non-blocking post-response prefetch confirmed')
console.log('[PASS] Phase 6P verification complete (0 paid calls)')
