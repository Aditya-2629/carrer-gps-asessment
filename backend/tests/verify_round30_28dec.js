// Round30 tod-phod: image guard CGNAT/benchmark/LAN-name completion,
// feedback widget + AppSettings backend guard, token canonicalization,
// bulk-delete bucket element cap.
import assert from 'node:assert'
import fs from 'node:fs'
import { isPublicHttpsImageUrl } from '../../src/lib/publicHttpsImageUrl.js'
import { isPublicHttpsImageUrl as backendGuard } from '../utils/publicHttpsImageUrl.js'
import { normalizeSocialLinksConfig } from '../models/AppSettings.js'

let pass = 0
const check = async (name, fn) => { await fn(); pass++; console.log('ok', name) }
const src = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')

await check('image guard: CGNAT/benchmark/192.0.0/LAN naam band, public pass', () => {
  for (const bad of [
    'https://100.64.1.1/x.png', 'https://100.127.255.1/x.png',
    'https://198.18.0.1/x.png', 'https://198.19.0.1/x.png',
    'https://192.0.0.1/x.png', 'https://foo.lan/x.png',
    'https://foo.home.arpa/x.png', 'https://foo.corp/x.png',
    'https://foo.intranet/x.png', 'https://foo.home/x.png',
    'https://localhost./x.png', 'https://169.254.169.254/x.png',
  ]) {
    assert.equal(isPublicHttpsImageUrl(bad), false, bad)
    assert.equal(backendGuard(bad), false, `backend ${bad}`)
  }
  for (const good of [
    'https://media.licdn.com/dms/image/abc.jpg',
    'https://100.63.1.1/x.png', 'https://100.128.1.1/x.png',
    'https://198.20.0.1/x.png', 'https://cdn.example.co.in/a.webp',
  ]) {
    assert.equal(isPublicHttpsImageUrl(good), true, good)
    assert.equal(backendGuard(good), true, `backend ${good}`)
  }
})

await check('AppSettings customLogoUrl: private https store nahi, public/data salamat', () => {
  const cfg = normalizeSocialLinksConfig({ items: [
    { key: 'a', label: 'A', url: 'https://example.com', customLogoUrl: 'https://169.254.169.254/logo.png', enabled: true },
    { key: 'b', label: 'B', url: 'https://example.com', customLogoUrl: 'https://foo.lan/logo.png', enabled: true },
    { key: 'c', label: 'C', url: 'https://example.com', customLogoUrl: 'https://cdn.example.com/logo.png', enabled: true },
    { key: 'd', label: 'D', url: 'https://example.com', customLogoUrl: 'data:image/png;base64,iVBORw0KGgo=', enabled: true },
  ] })
  assert.equal(cfg.items[0].customLogoUrl, '')
  assert.equal(cfg.items[1].customLogoUrl, '')
  assert.equal(cfg.items[2].customLogoUrl, 'https://cdn.example.com/logo.png')
  assert.ok(cfg.items[3].customLogoUrl.startsWith('data:image/png'))
})

await check('feedback widget: https image backend guard wired', () => {
  const f = src('../routes/feedbackRoutes.js')
  assert.ok(f.includes('isPublicHttpsImageUrl(i)'))
  assert.ok(!f.includes('/^https:\\/\\/[^\\s]+$/.test(i)'), 'raw https image regex ab bhi hai')
})

await check('token canonical: body.sig.extra band, exp sirf number', async () => {
  process.env.NODE_ENV = 'test'
  const { generateUserToken, verifyUserToken } = await import('../utils/userAuth.js')
  const { adminLogin, verifyAdminToken } = await import('../utils/adminAuth.js')
  const ut = generateUserToken('507f1f77bcf86cd799439011')
  assert.equal(verifyUserToken(ut).valid, true)
  assert.equal(verifyUserToken(`${ut}.extra`).valid, false)
  assert.equal(verifyUserToken(`${ut}.`).valid, false)
  const at = adminLogin('inspiracustomer@gmail.com', 'crafture-admin-2026')
  assert.ok(at)
  assert.equal(verifyAdminToken(at).valid, true)
  assert.equal(verifyAdminToken(`${at}.extra`).valid, false)
  for (const fp of ['../utils/userAuth.js', '../utils/adminAuth.js']) {
    assert.ok(src(fp).includes('parts.length !== 2'), fp)
    assert.ok(src(fp).includes('Number.isFinite(payload.exp)'), fp)
  }
})

await check('bulkDeleteBuckets: element type/length cap source', () => {
  const m = src('../controllers/adminMarketController.js')
  assert.ok(m.includes("typeof k === 'string' && k.trim() && k.length <= 200"))
  assert.ok(m.includes('No valid bucketKeys provided.'))
})

console.log(`\nRound30 backend: ${pass}/${pass} = 100% (referent: Round30 backend checks)`)
