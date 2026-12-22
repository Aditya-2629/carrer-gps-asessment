// Focused tests: shared report link resolution + error classification.
// Run: node backend/tests/verify_report_link.js
import assert from 'node:assert'
import { resolveSharedReportId, isValidReportId, classifySharedReportError } from '../../src/lib/reportLink.js'

const ID = '0123456789abcdef01234567'
const OTHER = 'aaaaaaaaaaaaaaaaaaaaaaaa'
let passed = 0
const check = (name, actual, expected) => {
  assert.deepStrictEqual(actual, expected, name)
  passed++
  console.log(`ok - ${name}`)
}

// Fix A: link formats
check('path id', resolveSharedReportId(`/report/${ID}`, ''), ID)
check('path id trailing slash', resolveSharedReportId(`/report/${ID}/`, ''), ID)
check('query id (legacy admin format)', resolveSharedReportId('/report', `?userId=${ID}`), ID)
check('query id with other params', resolveSharedReportId('/report', `?code=ABC123&userId=${ID}`), ID)
check('path wins over query', resolveSharedReportId(`/report/${OTHER}`, `?userId=${ID}`), OTHER)
check('uppercase hex query accepted', resolveSharedReportId('/report', `?userId=${ID.toUpperCase()}`), ID.toUpperCase())
check('no id anywhere', resolveSharedReportId('/report', ''), null)
check('empty query id', resolveSharedReportId('/report', '?userId='), null)
check('short query id rejected', resolveSharedReportId('/report', '?userId=abc123'), null)
check('long query id rejected', resolveSharedReportId('/report', `?userId=${ID}ff`), null)
check('non-hex query id rejected', resolveSharedReportId('/report', '?userId=zzzzzzzzzzzzzzzzzzzzzzzz'), null)
check('xss-ish query rejected', resolveSharedReportId('/report', '?userId=<script>alert(1)</script>'), null)
check('quote/injection query rejected', resolveSharedReportId('/report', `?userId=${ID}' OR '1'='1`), null)
check('path traversal-ish query rejected', resolveSharedReportId('/report', '?userId=../../etc/passwd'), null)
check('unrelated route query ignored (no landing hijack)', resolveSharedReportId('/', `?userId=${ID}`), null)
check('isValidReportId true', isValidReportId(ID), true)
check('isValidReportId false on markup', isValidReportId('<b>x</b>'), false)
check('isValidReportId false on null', isValidReportId(null), false)

// Fix B: error classification
check('404 -> not_found', classifySharedReportError({ status: 404 }), 'not_found')
check('500 -> load_failed', classifySharedReportError({ status: 500 }), 'load_failed')
check('403 -> load_failed (retryable, not masked as not found)', classifySharedReportError({ status: 403 }), 'load_failed')
check('network/CORS -> load_failed', classifySharedReportError({ networkError: true }), 'load_failed')
check('unknown -> load_failed', classifySharedReportError({}), 'load_failed')

console.log(`\n${passed} checks passed`)
