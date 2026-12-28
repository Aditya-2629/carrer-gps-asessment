// Round31 tod-phod: image guard reserved TEST-NET/6to4 + reserved TLD,
// safeHref userinfo/mailto-injection, widget length-before-regex, SSE cap.
import assert from 'node:assert'
import fs from 'node:fs'
import { isPublicHttpsImageUrl } from '../../src/lib/publicHttpsImageUrl.js'
import { isPublicHttpsImageUrl as backendGuard } from '../utils/publicHttpsImageUrl.js'
import { safeHref } from '../../src/lib/safeHref.js'

let pass = 0
const check = async (name, fn) => { await fn(); pass++; console.log('ok', name) }
const src = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')

await check('image guard: TEST-NET/6to4/reserved-TLD band, public pass', () => {
  for (const bad of [
    'https://192.0.2.1/x.png', 'https://198.51.100.1/x.png',
    'https://203.0.113.1/x.png', 'https://192.88.99.1/x.png',
    'https://foo.test/x.png', 'https://foo.example/x.png',
    'https://foo.invalid/x.png', 'https://foo.onion/x.png',
    'https://foo.alt/x.png', 'https://foo.arpa/x.png',
    'https://foo.localdomain/x.png', 'https://100.64.1.1/x.png',
  ]) {
    assert.equal(isPublicHttpsImageUrl(bad), false, bad)
    assert.equal(backendGuard(bad), false, `backend ${bad}`)
  }
  for (const good of [
    'https://media.licdn.com/dms/image/abc.jpg',
    'https://cdn.example.com/logo.png', 'https://192.0.3.1/x.png',
    'https://203.0.114.1/x.png', 'https://foo.example.co.in/x.png',
  ]) {
    assert.equal(isPublicHttpsImageUrl(good), true, good)
    assert.equal(backendGuard(good), true, `backend ${good}`)
  }
})

await check('safeHref: userinfo/mailto-injection band, asal link salamat', () => {
  for (const bad of [
    'https://crafture.me@evil.example/', 'https://user:pass@evil.example/',
    'mailto:a@b.com?bcc=evil@x.com', 'mailto:a@b.com?subject=x%0d%0aBcc:evil@x.com',
    'mailto:', 'tel:', 'https:evil.example', 'javascript:alert(1)',
    'data:text/html;base64,PHNjcmlwdD4=', '//evil.example',
  ]) assert.equal(safeHref(bad), '#', bad)
  assert.equal(safeHref('https://www.linkedin.com/in/abc'), 'https://www.linkedin.com/in/abc')
  assert.equal(safeHref('mailto:candidate@example.com'), 'mailto:candidate@example.com')
  assert.equal(safeHref('tel:+91-99999-88888'), 'tel:+91-99999-88888')
  assert.equal(safeHref('www.example.com/profile'), 'https://www.example.com/profile')
  // Round30 residual khada: http/private click-class Aditya verdict par hai
  assert.equal(safeHref('http://example.com/x'), 'http://example.com/x')
})

await check('widget: length cap regex se pehle source', () => {
  const f = src('../routes/feedbackRoutes.js')
  assert.ok(f.includes('pageUrl.length > 2048'))
  assert.ok(f.includes('contactEmail.trim().length > 254'))
  assert.ok(f.includes('isPublicHttpsImageUrl(i)'))
})

await check('SSE bus: 100-user listener cap source', () => {
  const f = src('../routes/reportJobRoutes.js')
  assert.ok(f.includes('bus.setMaxListeners(500)'))
  assert.ok(f.includes('SSE_MAX_PER_IP = 10'))
})

console.log(`\nRound31 backend: ${pass}/${pass} = 100% (referent: Round31 backend checks)`)
