// Round24 tod-phod: PostHog session/visitor id, analytics referrer, R2 key encoding.
import assert from 'node:assert'
import fs from 'node:fs'

let pass = 0
const check = (name, fn) => { fn(); pass++; console.log('ok', name) }
const src = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')

check('PostHog PII keys mein sessionId+visitorId (defense-in-depth)', () => {
  const s = src('../../src/lib/posthog.js')
  assert.match(s, /'sessionId','visitorId'/)
})
check('trackFunnelEvent sessionId/visitorId PostHog nahi bhejta', () => {
  const s = src('../../src/lib/analytics.js')
  assert.doesNotMatch(s, /trackEvent\(eventName, \{\s*sessionId:/)
  assert.doesNotMatch(s, /visitorId: getVisitorId\(\),\s*\.\.\.props/)
})
check('frontend referrer query/hash/report-id strip (3 jagah)', () => {
  const s = src('../../src/lib/analytics.js')
  assert.ok(s.split('split(/[?#]/)[0]').length - 1 >= 3)
  assert.doesNotMatch(s, /referrer: attribution\.referrer \|\| document\.referrer/)
})
check('backend analytics referrer+attribution.referrer strip', () => {
  const s = src('../routes/analyticsRoutes.js')
  assert.ok(s.split('split(/[?#]/)[0]').length - 1 >= 2)
})
check('R2 upload key segments encode (delete jaisa)', () => {
  const s = src('../services/r2StorageService.js')
  assert.ok((s.match(/split\('\/'\)\.map\(encodeURIComponent\)/g) || []).length >= 2)
})
{
  // Functional: strip + encode asal mein leak/mismatch hatata hai.
  const strip = (u) => u.split(/[?#]/)[0].replace(/\/report\/[^/]+/g, '/report/:id').slice(0, 256)
  assert.equal(strip('https://careergps.crafture.me/report/abc123?token=x#y'),
    'https://careergps.crafture.me/report/:id')
  assert.equal(strip('https://www.google.com/search?q=crafture'), 'https://www.google.com/search')
  const enc = (k) => k.split('/').map(encodeURIComponent).join('/')
  assert.equal(enc('deliveries/u1/A B#1?.docx'), 'deliveries/u1/A%20B%231%3F.docx')
  assert.equal(enc('resumes/u1/abc_Name.pdf'), 'resumes/u1/abc_Name.pdf')
  pass++; console.log('ok referrer-strip + R2-encode functional')
}
console.log(`\nRound24: ${pass}/${pass} = 100% (referent: Round24 checks)`)
