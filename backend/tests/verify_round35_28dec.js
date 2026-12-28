// Round35 tod-phod: PDF 15-page cap asal mein, OCR canvas cap, KB PDF lane.
// Zero paid: sab local generated PDF, koi LLM/Apify call nahi.
import assert from 'node:assert'
import fs from 'node:fs'
import { PDFParser } from '../services/documentParser/pdfParser.js'
import { ocrPdfBuffer } from '../services/documentParser/ocrParser.js'

let pass = 0
const check = async (name, fn) => { await fn(); pass++; console.log('ok', name) }
const src = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')

function makePdf(n, w = 612, h = 792, textFor = (i) => `PAGE${i}MARKER resume experience skills projects education summary achievements tools metrics delivery quality ownership leadership collaboration analysis reporting automation`) {
  const objs = ['', '']
  const pageIds = []
  for (let i = 1; i <= n; i++) {
    const content = `BT /F1 12 Tf 72 720 Td (${textFor(i)}) Tj ET`
    objs.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`)
    const cid = objs.length
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Contents ${cid} 0 R /Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >> >>`)
    pageIds.push(objs.length)
  }
  objs[0] = '<< /Type /Catalog /Pages 2 0 R >>'
  objs[1] = `<< /Type /Pages /Kids [${pageIds.map((i) => i + ' 0 R').join(' ')}] /Count ${n} >>`
  let out = '%PDF-1.4\n'
  const offs = []
  objs.forEach((o, i) => { offs[i] = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n` })
  const xref = out.length
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`
  offs.forEach((o) => { out += String(o).padStart(10, '0') + ' 00000 n \n' })
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`
  return Buffer.from(out, 'latin1')
}

await check('pdf 15-page cap asal: 30-page PDF page16/30 nahi, pageCount number', async () => {
  const r = await PDFParser.parse(makePdf(30))
  assert.equal(r.pageCount, 30)
  assert.ok(r.text.includes('PAGE15MARKER'), 'page15 aaya')
  assert.ok(!r.text.includes('PAGE16MARKER'), 'page16 cap ke bahar')
  assert.ok(!r.text.includes('PAGE30MARKER'), 'page30 cap ke bahar')
  assert.equal(r.pages.length, 15)
})

await check('pdf asal 2-page resume salamat, text poora', async () => {
  const r = await PDFParser.parse(makePdf(2))
  assert.equal(r.pageCount, 2)
  assert.ok(r.text.includes('PAGE1MARKER') && r.text.includes('PAGE2MARKER'))
})

await check('ocr canvas cap: 8000x8000pt page render simta hua, hang nahi', async () => {
  // renderPages injection nahi — asal defaultRenderPages chalta hai;
  // worker injection sirf tesseract ki jagah (zero paid, local).
  const t = Date.now()
  const text = await ocrPdfBuffer(makePdf(1, 8000, 8000), {
    timeoutMs: 30000,
    createWorkerImpl: async () => ({
      recognize: async (img) => {
        assert.ok(Buffer.isBuffer(img) && img.length > 0, 'png buffer aaya')
        assert.ok(img.length < 5 * 1024 * 1024, `png simta: ${img.length} bytes`)
        return { data: { text: 'OCR OK' } }
      },
      terminate: async () => {},
    }),
  })
  assert.equal(text, 'OCR OK')
  assert.ok(Date.now() - t < 25000, 'hang nahi')
})

await check('kb pdf lane: PDFParse ctor + capped getText source, paid fallback pehle nahi', async () => {
  const s = src('../controllers/knowledgeBaseController.js')
  assert.ok(s.includes("(await import('pdf-parse')).PDFParse"), 'v2 named export')
  assert.ok(!s.includes("(await import('pdf-parse')).default"), 'purana undefined default gaya')
  assert.ok(s.includes('getText({ first: 100 })'), 'page cap')
  const o = src('../services/documentParser/ocrParser.js')
  assert.ok(o.includes('imageDataUrl: false'), 'base64 copy band')
  assert.ok(o.includes('parsePageInfo: true'), 'dimension pehle')
  const p = src('../services/documentParser/pdfParser.js')
  assert.ok(p.includes('docInfo?.total'), 'total page count')
  assert.ok(!p.includes('await parser.getPageText('), 'private API gaya')
  assert.ok(p.includes('parser.destroy'), 'worker leak band')
})

await check('kb pdf functional: bina koi key extract, paid fallback nahi', async () => {
  const { extractTextFromBuffer } = await import('../controllers/knowledgeBaseController.js')
  const txt = await extractTextFromBuffer(makePdf(3), 'application/pdf', 'kb.pdf')
  assert.ok(txt.includes('PAGE1MARKER') && txt.includes('PAGE3MARKER'))
})

console.log(`\nRound35 backend: ${pass}/${pass} = 100% (referent: Round35 backend checks)`)
