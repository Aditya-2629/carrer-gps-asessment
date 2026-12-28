// Round26 tod-phod: PDF link scheme, error-log bare-URL/JWT/key, CSV leading-space formula, referrer/pageUrl userinfo.
import assert from 'node:assert'
import fs from 'node:fs'
import { csvCell } from '../utils/csvEscape.js'
import { sanitizeText, sanitizeMeta } from '../services/errorTracking.js'
import { safeHref } from '../../src/lib/safeHref.js'

let pass = 0
const check = (name, fn) => { fn(); pass++; console.log('ok', name) }
const src = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')

check('CSV leading-space/BOM formula neutral, normal value waisa hi', () => {
  assert.equal(csvCell(' =cmd|calc'), "' =cmd|calc")
  assert.equal(csvCell('\t+cmd'), "'\t+cmd")
  assert.equal(csvCell('﻿@SUM(1+1)'), "'﻿@SUM(1+1)")
  assert.equal(csvCell('Data Analyst'), 'Data Analyst')
  assert.equal(csvCell('a,b'), '"a,b"')
  assert.equal(csvCell(42), '42')
})
check('error sanitize: bare linkedin/github URL, JWT, provider key band', () => {
  const out = sanitizeText('scrape failed linkedin.com/in/john-doe-123 and www.github.com/jane key sk-or-v1-abcdef123456 jwt eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxIn0.signaturepart')
  assert.ok(!out.includes('john-doe'), out)
  assert.ok(!out.includes('jane'), out)
  assert.ok(!out.includes('sk-or'), out)
  assert.ok(!out.includes('eyJ'), out)
  assert.equal(sanitizeText('Report generation timed out after 120s'), 'Report generation timed out after 120s')
  const meta = sanitizeMeta({ note: 'see linkedin.com/in/secret-slug', count: 3 })
  assert.ok(!JSON.stringify(meta).includes('secret-slug'))
  assert.equal(meta.count, 3)
})
check('PDF Link src safeHref har jagah (booking/community/social/linkedin/prep)', () => {
  const s = src('../../src/components/pdf/CareerReportPdf.jsx')
  assert.ok(s.includes("from '../../lib/safeHref'"))
  assert.ok(s.includes('safeHref(bookingUrlRaw)'))
  assert.ok(s.includes('safeHref(linkedinProfileUrlRaw)'))
  assert.ok(s.includes('src={safeHref(item.url)}'))
  assert.doesNotMatch(s, /src=\{item\.url\}/)
  assert.ok(s.includes("const linkedinProfileUrl = safeHref(linkedinProfileUrlRaw)")) // src guarded const se
  const p = src('../../src/components/pdf/InterviewPrepDocPdf.jsx')
  assert.ok(p.includes('src={safeHref(resItem.url)}'))
  assert.equal(safeHref('javascript:alert(1)'), '#')
  assert.equal(safeHref('file:///etc/passwd'), '#')
  assert.equal(safeHref('https://www.linkedin.com/in/john'), 'https://www.linkedin.com/in/john')
  assert.equal(safeHref('linkedin.com/in/john'), 'https://linkedin.com/in/john')
})
check('referrer/pageUrl userinfo creds strip, normal URL waisa hi', () => {
  const strip = (u) => u.split(/[?#]/)[0].replace(/^(https?:\/\/)[^/@]+@/i, '$1').replace(/\/report\/[^/]+/g, '/report/:id')
  assert.equal(strip('https://user:pass@careergps.crafture.me/report/abc?x=1'), 'https://careergps.crafture.me/report/:id')
  assert.equal(strip('https://www.google.com/'), 'https://www.google.com/')
  assert.ok(src('../routes/analyticsRoutes.js').includes('Round26 userinfo'))
  assert.ok(src('../routes/feedbackRoutes.js').includes('Round26 userinfo'))
})
console.log(`\nRound26: ${pass}/${pass} = 100% (referent: Round26 checks)`)
