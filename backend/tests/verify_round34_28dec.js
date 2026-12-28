// Round34 tod-phod: DOCX zip-bomb cap, safeHref length, feedback image caps.
import assert from 'node:assert'
import fs from 'node:fs'
import zlib from 'node:zlib'
import { safeHref } from '../../src/lib/safeHref.js'
import { extractDocxFastInfo, fastScanResumeFile } from '../../src/lib/fastResumeScanner.js'

let pass = 0
const check = async (name, fn) => { await fn(); pass++; console.log('ok', name) }
const src = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')
function zip(entries) {
  let off = 0; const locals = []; const cds = []
  for (const e of entries) {
    const name = Buffer.from(e.name)
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(8, 8)
    lh.writeUInt32LE(e.data.length, 18); lh.writeUInt32LE(e.raw, 22); lh.writeUInt16LE(name.length, 26)
    locals.push(lh, name, e.data)
    const cd = Buffer.alloc(46); cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(8, 10)
    cd.writeUInt32LE(e.data.length, 20); cd.writeUInt32LE(e.raw, 24); cd.writeUInt16LE(name.length, 28)
    cd.writeUInt32LE(off, 42); cds.push(cd, name); off += 30 + name.length + e.data.length
  }
  const cdBuf = Buffer.concat(cds); const eo = Buffer.alloc(22)
  eo.writeUInt32LE(0x06054b50, 0); eo.writeUInt16LE(entries.length, 8); eo.writeUInt16LE(entries.length, 10)
  eo.writeUInt32LE(cdBuf.length, 12); eo.writeUInt32LE(off, 16)
  return Buffer.concat([...locals, cdBuf, eo])
}
const ab = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)

await check('docx zip-bomb: 60MB XML truncate graceful, asal docx salamat', async () => {
  const big = '<w:document>' + 'a'.repeat(60 * 1024 * 1024) + '</w:document>'
  const bomb = zip([{ name: 'word/document.xml', data: zlib.deflateRawSync(Buffer.from(big), { level: 9 }), raw: big.length }])
  assert.ok(bomb.length < 200 * 1024, 'bomb chhota file')
  const t = Date.now()
  const r = await extractDocxFastInfo(ab(bomb))
  assert.ok(Date.now() - t < 3000, 'freeze nahi')
  assert.deepEqual(r, { linkedin: '', phone: '' })
  const normal = '<w:document><w:p>linkedin.com/in/test-user +91 99999 88888</w:p></w:document>'
  const ok = zip([{ name: 'word/document.xml', data: zlib.deflateRawSync(Buffer.from(normal)), raw: normal.length }])
  const r2 = await extractDocxFastInfo(ab(ok))
  assert.equal(r2.linkedin, 'https://www.linkedin.com/in/test-user')
  const huge = { name: 'r.docx', type: '', size: 50 * 1024 * 1024, arrayBuffer: async () => { throw new Error('arrayBuffer chala hi nahi chahiye') } }
  assert.deepEqual(await fastScanResumeFile(huge), { linkedin: '', phone: '' })
})

await check('safeHref: unbounded length/tel/mailto band, asal salamat', () => {
  assert.equal(safeHref(`https://example.com/${'a'.repeat(5000)}`), '#')
  assert.equal(safeHref(`tel:+${'9'.repeat(500)}`), '#')
  assert.equal(safeHref(`mailto:${'a'.repeat(300)}@example.com`), '#')
  assert.equal(safeHref('https://www.linkedin.com/in/abc'), 'https://www.linkedin.com/in/abc')
  assert.equal(safeHref('tel:+91-99999-88888'), 'tel:+91-99999-88888')
  assert.equal(safeHref('mailto:candidate@example.com'), 'mailto:candidate@example.com')
})

await check('feedback image: size + dimension caps source', () => {
  const f = src('../../src/components/common/FeedbackWidget.jsx')
  assert.ok(f.includes('file.size > 12 * 1024 * 1024'))
  assert.ok(f.includes('img.width > 8192'))
  assert.ok(f.includes('40 * 1000 * 1000'))
  const sc = src('../../src/lib/fastResumeScanner.js')
  assert.ok(sc.includes('MAX_DECOMPRESSED_CHARS'))
  assert.ok(!sc.includes('return await res.text()'), 'unbounded res.text gaya')
})

console.log(`\nRound34 backend: ${pass}/${pass} = 100% (referent: Round34 backend checks)`)
