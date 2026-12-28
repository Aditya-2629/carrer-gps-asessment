// Round32 tod-phod: avatar-proxy userinfo/port, image-guard hostname
// labels, safeHref bare-domain query/fragment/port.
import assert from 'node:assert'
import fs from 'node:fs'
import { isPublicHttpsImageUrl } from '../../src/lib/publicHttpsImageUrl.js'
import { isPublicHttpsImageUrl as backendGuard } from '../utils/publicHttpsImageUrl.js'
import { safeHref } from '../../src/lib/safeHref.js'

let pass = 0
const check = async (name, fn) => { await fn(); pass++; console.log('ok', name) }
const src = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')

await check('image guard: invalid labels band, public pass', () => {
  for (const bad of [
    'https://.example.com/x.png', 'https://a..b.com/x.png',
    'https://exa_mple.com/x.png', 'https://-evil.com/x.png',
    'https://evil-.com/x.png', `https://${'a'.repeat(64)}.com/x.png`,
    'https://example.123/x.png', 'https://192.0.2.1/x.png',
  ]) {
    assert.equal(isPublicHttpsImageUrl(bad), false, bad)
    assert.equal(backendGuard(bad), false, `backend ${bad}`)
  }
  for (const good of [
    'https://media.licdn.com/dms/image/abc.jpg',
    'https://cdn.example.co.in/logo.png', 'https://a-b.example.com/x.png',
  ]) {
    assert.equal(isPublicHttpsImageUrl(good), true, good)
    assert.equal(backendGuard(good), true, `backend ${good}`)
  }
})

await check('safeHref: bare query/fragment/port pass, userinfo band', () => {
  assert.equal(safeHref('example.com?ref=x'), 'https://example.com?ref=x')
  assert.equal(safeHref('example.com#about'), 'https://example.com#about')
  assert.equal(safeHref('example.com:8080/p'), 'https://example.com:8080/p')
  assert.equal(safeHref('www.linkedin.com/in/abc'), 'https://www.linkedin.com/in/abc')
  for (const bad of [
    'example.com:99999/p', 'evil.com@good.com', 'example.com\\@evil.com',
    'javascript:alert(1)', 'https://crafture.me@evil.example/',
    'mailto:a@b.com?bcc=evil@x.com',
  ]) assert.equal(safeHref(bad), '#', bad)
})

await check('avatar-proxy: userinfo/non-443/length source guard', () => {
  const f = src('../routes/linkedinAgentRoutes.js')
  assert.ok(f.includes('parsed.username || parsed.password'))
  assert.ok(f.includes("parsed.port !== '443'"))
  assert.ok(f.includes('targetUrl.length > 2048'))
  assert.ok(f.includes("redirect: 'error'"))
})

console.log(`\nRound32 backend: ${pass}/${pass} = 100% (referent: Round32 backend checks)`)
