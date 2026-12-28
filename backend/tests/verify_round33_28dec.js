// Round33 tod-phod: image-guard port/length, PDF image size caps.
import assert from 'node:assert'
import fs from 'node:fs'
import { isPublicHttpsImageUrl } from '../../src/lib/publicHttpsImageUrl.js'
import { isPublicHttpsImageUrl as backendGuard } from '../utils/publicHttpsImageUrl.js'

let pass = 0
const check = async (name, fn) => { await fn(); pass++; console.log('ok', name) }
const src = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')

await check('image guard: non-443 port + long URL band, asal pass', () => {
  for (const bad of [
    'https://media.licdn.com:8443/x.jpg',
    'https://example.com:22/x.png',
    `https://example.com/${'a'.repeat(5000)}.png`,
  ]) {
    assert.equal(isPublicHttpsImageUrl(bad), false, bad.slice(0, 60))
    assert.equal(backendGuard(bad), false, `backend ${bad.slice(0, 60)}`)
  }
  for (const good of [
    'https://media.licdn.com/dms/image/abc.jpg',
    'https://media.licdn.com:443/dms/image/abc.jpg',
    'https://cdn.example.co.in/logo.png',
  ]) {
    assert.equal(isPublicHttpsImageUrl(good), true, good)
    assert.equal(backendGuard(good), true, `backend ${good}`)
  }
})

await check('downloadFullReport: data-URI/blob/dimension caps source', () => {
  const f = src('../../src/lib/downloadFullReport.js')
  assert.ok(f.includes('MAX_IMAGE_BYTES'))
  assert.ok(f.includes('url.length <= MAX_IMAGE_BYTES * 1.4'))
  assert.ok(f.includes("res.headers.get('content-length')"))
  assert.ok(f.includes('total > MAX_IMAGE_BYTES'))
  assert.ok(f.includes('bitmap.width > 4096'))
  // timer headers par clear wala purana pattern gaya
  assert.ok(!/const res = await fetch\(url[^\n]*\n\s*clearTimeout\(timer\)/.test(f))
})

console.log(`\nRound33 backend: ${pass}/${pass} = 100% (referent: Round33 backend checks)`)
