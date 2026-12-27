/**
 * OCR fallback for scanned / image-only PDFs (27 Dec 2026).
 * Common case: candidate prints/screenshots a resume to PDF (e.g. from
 * Claude) - the file has pictures of text, no text layer, so normal
 * extraction returns almost nothing. Render pages to PNG with pdf-parse
 * and read them with Tesseract (free, local, no paid vision call).
 * Only runs when text extraction came back nearly empty.
 */

let workerPromise = null

async function getWorker() {
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker } = await import('tesseract.js')
      return createWorker('eng')
    })().catch((err) => {
      workerPromise = null
      throw err
    })
  }
  return workerPromise
}

export async function ocrPdfBuffer(buffer, { maxPages = 3 } = {}) {
  const { PDFParse } = await import('pdf-parse')
  const parser = new PDFParse({ data: buffer })
  const shots = await parser.getScreenshot({ scale: 2, first: maxPages })
  const pageImages = shots?.pages || shots?.screenshots || []
  if (!pageImages.length) return ''

  const worker = await getWorker()
  const texts = []
  for (const page of pageImages) {
    const data = page.data || page.buffer || page.image
    if (!data) continue
    const img = Buffer.isBuffer(data) ? data : Buffer.from(data)
    const { data: result } = await worker.recognize(img)
    if (result?.text?.trim()) texts.push(result.text.trim())
  }
  return texts.join('\n')
}
