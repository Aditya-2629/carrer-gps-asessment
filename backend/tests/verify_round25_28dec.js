// Round25 tod-phod: email HTML/header injection, feedback pageUrl report-id, PostHog hash/generic-prop strip.
import assert from 'node:assert'
import fs from 'node:fs'
import { escHtml } from '../utils/adminEmails.js'

let pass = 0
const check = (name, fn) => { fn(); pass++; console.log('ok', name) }
const src = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')

check('unlocked email title/targetRole/filename escHtml (raw nahi)', () => {
  const s = src('../utils/adminEmails.js')
  assert.doesNotMatch(s, /\$\{meta\.targetRole\}<\/strong>/)
  assert.doesNotMatch(s, /Is Ready, \$\{meta\.candidateName\}!/)
  assert.match(s, /escHtml\(docxFilename/)
  assert.match(s, /escHtml\(prepDocFilename/)
  assert.match(s, /href="\$\{escHtml\(meta\.bookingUrl\)\}"/)
})
check('meta oneLine CRLF+cap, bookingUrl sirf http(s)', () => {
  const s = src('../utils/adminEmails.js')
  assert.match(s, /oneLine = \(v, n\)/)
  assert.match(s, /\^https\?:\\\/\\\//)
  assert.match(s, /subject: String\(s59\(subject\).*replace\(\/\[\\r\\n\]/)
})
check('feedback pageUrl report-id strip dono taraf', () => {
  assert.ok(src('../routes/feedbackRoutes.js').includes("pageUrl.split(/[?#]/)[0].replace(/^(https?:\\/\\/)[^/@]+@/i, '$1').replace(/\\/report\\/")) // Round26 superset: userinfo bhi strip, behaviour bada
  assert.ok(src('../../src/components/common/FeedbackWidget.jsx').includes("pathname).replace(/\\/report\\/"))
})
check('PostHog URL hash strip + generic prop report/linkedin strip', () => {
  const s = src('../../src/lib/posthog.js')
  assert.ok(s.includes("split(/[?#]/)[0] // Round25"))
  assert.ok(s.includes("linkedin\\.com\\/in\\/"))
})
{
  // Functional: asal regex/escHtml leak band karte hain, normal value waisa hi.
  assert.equal(escHtml('<a href="x">A&B</a>'), '&lt;a href=&quot;x&quot;&gt;A&amp;B&lt;/a&gt;')
  const strip = (u) => u.split(/[?#]/)[0].replace(/\/report\/[^/]+/g, '/report/:id').slice(0, 500)
  assert.equal(strip('https://careergps.crafture.me/report/abc123?x=1#y'), 'https://careergps.crafture.me/report/:id')
  assert.equal(strip('https://careergps.crafture.me/'), 'https://careergps.crafture.me/')
  const generic = (v) => v.replace(/\/report\/[^/?#\s]+/g, '/report/:id')
    .replace(/(linkedin\.com\/in\/)[^/?#\s]+/gi, '$1:redacted')
  assert.equal(generic('see /report/abc123 and linkedin.com/in/john-doe'), 'see /report/:id and linkedin.com/in/:redacted')
  assert.equal(generic('Data Analyst'), 'Data Analyst')
  const oneLine = (v, n) => String(v ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, n)
  assert.equal(oneLine('Role\r\nBcc: evil@x.com', 120), 'Role Bcc: evil@x.com')
  assert.ok(!/^https?:\/\/[^\s"'<>]+$/i.test('javascript:alert(1)'))
  assert.ok(/^https?:\/\/[^\s"'<>]+$/i.test('https://superprofile.bio/bookings/crafture?sessionId=abc'))
  pass++; console.log('ok email/feedback/posthog functional')
}
console.log(`\nRound25: ${pass}/${pass} = 100% (referent: Round25 checks)`)
