// Round27 tod-phod: frontend CSP (vercel+render same, rewrites salamat),
// backend API CSP + private no-store, OTP resend local bypass,
// PDF image fetch public-https-only.
import assert from 'node:assert'
import fs from 'node:fs'
import { isPublicHttpsImageUrl } from '../../src/lib/publicHttpsImageUrl.js'

let pass = 0
const check = (name, fn) => { fn(); pass++; console.log('ok', name) }
const src = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')

check('vercel.json: original rewrites salamat + CSP headers', () => {
  const v = JSON.parse(src('../../vercel.json'))
  assert.deepEqual(v.rewrites, [
    { source: '/api/:path*', destination: 'https://careergps.api.crafture.me/api/:path*' },
    { source: '/(.*)', destination: '/index.html' },
  ])
  const headers = Object.fromEntries(v.headers[0].headers.map((h) => [h.key, h.value]))
  const csp = headers['Content-Security-Policy']
  assert.ok(csp.includes("default-src 'self'"))
  assert.ok(csp.includes("object-src 'none'"))
  assert.ok(csp.includes("frame-ancestors 'none'"))
  assert.ok(csp.includes("base-uri 'self'"))
  assert.ok(csp.includes("form-action 'self'"))
  // script-src mein unsafe-inline/eval kabhi nahi (style mein hai, woh alag)
  const scriptSrc = csp.split(';').find((d) => d.trim().startsWith('script-src'))
  assert.ok(!scriptSrc.includes('unsafe-inline'), scriptSrc)
  assert.ok(!/'unsafe-eval'/.test(scriptSrc), scriptSrc)
  // asal runtime origins: fonts, PostHog lazy scripts, mascot/feedback data:, blob worker/PDF
  for (const need of ['https://fonts.googleapis.com', 'https://fonts.gstatic.com',
    'https://us-assets.i.posthog.com', 'https://eu-assets.i.posthog.com',
    "img-src 'self' data: blob: https:", "media-src 'self' data: blob:",
    "worker-src 'self' blob:", "connect-src 'self' https:"]) {
    assert.ok(csp.includes(need), need)
  }
  assert.equal(headers['X-Content-Type-Options'], 'nosniff')
  assert.equal(headers['X-Frame-Options'], 'DENY')
  assert.ok(headers['Referrer-Policy'])
  assert.ok(headers['Permissions-Policy'].includes('camera=()'))
})

check('render.yaml CSP vercel.json ke barabar (drift band)', () => {
  const v = JSON.parse(src('../../vercel.json'))
  const csp = v.headers[0].headers.find((h) => h.key === 'Content-Security-Policy').value
  const render = src('../../render.yaml')
  assert.ok(render.includes(`value: "${csp}"`), 'render CSP alag hai')
  assert.ok(render.includes('name: X-Frame-Options'))
})

check('backend API CSP + private no-store, prep-pdf/settings exempt', () => {
  const s = src('../server.js')
  assert.ok(s.includes("default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"))
  assert.ok(s.includes("req.path.includes('/prep-doc/pdf')"))
  assert.ok(s.includes("'Cache-Control', 'private, no-store, no-cache, must-revalidate'"))
  assert.ok(s.includes("req.path !== '/api/settings/public'"))
  // avatar-proxy apna public cache override karta hai (middleware ke baad)
  assert.ok(src('../routes/linkedinAgentRoutes.js').includes("public, max-age=86400"))
})

check('OTP resend local bypass sendOtp jaisa (000000)', () => {
  const s = src('../controllers/otpController.js')
  const occurrences = s.split('localOtpBypassEnabled() ? LOCAL_TEST_OTP : generateOTP()').length - 1
  assert.equal(occurrences, 2, 'send + resend dono')
})

check('PDF image fetch sirf public https, private/http band, URL console mein nahi', () => {
  const s = src('../../src/lib/downloadFullReport.js')
  assert.ok(!s.includes("console.warn('[PDF] Skipping unreachable/CORS-blocked image asset:', url"))
  assert.ok(s.includes("referrerPolicy: 'no-referrer'"))
  assert.equal(isPublicHttpsImageUrl('https://media.licdn.com/dms/image/photo.jpg'), true)
  assert.equal(isPublicHttpsImageUrl('https://upload.wikimedia.org/logo.png'), true)
  assert.equal(isPublicHttpsImageUrl('http://media.licdn.com/photo.jpg'), false)
  assert.equal(isPublicHttpsImageUrl('https://localhost:5000/admin'), false)
  assert.equal(isPublicHttpsImageUrl('https://127.0.0.1/photo.jpg'), false)
  assert.equal(isPublicHttpsImageUrl('https://192.168.1.1/photo.jpg'), false)
  assert.equal(isPublicHttpsImageUrl('https://169.254.169.254/latest/meta-data'), false)
  assert.equal(isPublicHttpsImageUrl('https://10.0.0.5/photo.jpg'), false)
  assert.equal(isPublicHttpsImageUrl('javascript:alert(1)'), false)
  assert.equal(isPublicHttpsImageUrl('not a url'), false)
})

console.log(`\nRound27: ${pass}/${pass} = 100% (referent: Round27 checks)`)
