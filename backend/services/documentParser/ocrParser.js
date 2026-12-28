/**
 * OCR fallback for scanned / image-only PDFs (27 Dec 2026; Round 4
 * worker-per-job, 28 Dec 2026).
 * Common case: candidate prints/screenshots a resume to PDF (e.g. from
 * Claude) - the file has pictures of text, no text layer, so normal
 * extraction returns almost nothing. Render pages to PNG with pdf-parse
 * and read them with Tesseract (free, local, no paid vision call).
 * Only runs when text extraction came back nearly empty.
 *
 * Round 4 fix: pehle ek shared singleton worker tha. Ek stuck scan
 * (caller ka 45s race timeout) worker ko busy chhod deta tha, aur agli
 * scanned upload usi atke worker ke peeche queue ho jaati thi —
 * ek kharab file sabke liye OCR band kar sakti thi. Ab:
 *  - har job ka apna worker, job khatam/timeout par terminate
 *  - internal timeout (default 40s, caller race 45s se pehle) —
 *    timeout par worker terminate, atka recognize kabhi leak nahi
 *  - concurrency cap 1 (Render 1 CPU: 2 Tesseract ek saath dono ko
 *    dheema + memory pressure; dusri job queue mein wait karti hai,
 *    wait bhi usi timeout budget mein ginna hai — fail saaf, hang nahi)
 */

const DEFAULT_TIMEOUT_MS = 40000
const MAX_CONCURRENT_OCR = 1

let runningOcr = 0
const ocrWaiters = []

const MAX_OCR_WAITERS = 3 // Round9: unauth parse OCR queue bhar ke asal candidate ko starve kar sakta tha
function acquireOcrSlot(deadlineMs) {
  if (runningOcr >= MAX_CONCURRENT_OCR && ocrWaiters.length >= MAX_OCR_WAITERS) {
    return Promise.resolve(false) // queue full: saaf scanned-file fail, hang/starve nahi
  }
  if (runningOcr < MAX_CONCURRENT_OCR) {
    runningOcr += 1
    return Promise.resolve(true)
  }
  return new Promise((resolve) => {
    const waiter = { resolve, timer: null }
    const waitMs = Math.max(0, deadlineMs - Date.now())
    waiter.timer = setTimeout(() => {
      const idx = ocrWaiters.indexOf(waiter)
      if (idx !== -1) ocrWaiters.splice(idx, 1)
      resolve(false) // budget khatam queue mein hi — saaf fail
    }, waitMs)
    ocrWaiters.push(waiter)
  })
}

function releaseOcrSlot() {
  const next = ocrWaiters.shift()
  if (next) {
    clearTimeout(next.timer)
    next.resolve(true) // slot seedha agle ko, runningOcr same rehta hai
  } else {
    runningOcr = Math.max(0, runningOcr - 1)
  }
}

async function defaultRenderPages(buffer, maxPages) {
  const { PDFParse } = await import('pdf-parse')
  const parser = new PDFParse({ data: buffer })
  try {
    // Round35 canvas-bomb: scale 2 fixed tha — 8000x8000pt MediaBox
    // wala chhota PDF 16000x16000 canvas maangta tha (node-proven:
    // render 15s+ atka raha, Render 384MB par OOM class). Pehle page
    // dimensions lo, scale itna rakho ki asal A4/Letter resume
    // (scale 2 = ~1224x1684) bilkul na badle, par vishaal page
    // 2000x2800 / ~5.6MP ke andar simat jaaye. imageDataUrl band:
    // har page PNG ke saath base64 copy bhi memory mein banti thi,
    // OCR ko sirf buffer chahiye.
    let scale = 2
    try {
      const info = await parser.getInfo({ parsePageInfo: true, first: maxPages })
      const dims = (info?.pages || []).filter((pg) => pg?.width > 0 && pg?.height > 0)
      if (dims.length) {
        const maxW = Math.max(...dims.map((pg) => pg.width))
        const maxH = Math.max(...dims.map((pg) => pg.height))
        scale = Math.min(2, 2000 / maxW, 2800 / maxH, Math.sqrt(5_600_000 / (maxW * maxH)))
        if (!Number.isFinite(scale) || scale <= 0) scale = 0.1
      }
    } catch { /* dimensions na mile to desiredWidth wali surakshit lane neeche */ scale = null }
    const shots = scale === null
      ? await parser.getScreenshot({ desiredWidth: 1224, first: maxPages, imageDataUrl: false })
      : await parser.getScreenshot({ scale, first: maxPages, imageDataUrl: false })
    return shots?.pages || shots?.screenshots || []
  } finally {
    await parser.destroy?.().catch(() => {})
  }
}

async function defaultCreateWorker() {
  const { createWorker } = await import('tesseract.js')
  return createWorker('eng')
}

/**
 * @param {Buffer} buffer
 * @param {object} [opts]
 * @param {number} [opts.maxPages=3]
 * @param {number} [opts.timeoutMs=40000] poora budget: queue wait +
 *   render + recognize. Timeout = '' (caller scanned-file message deta
 *   hai), worker terminate ho jaata hai.
 * @param {Function} [opts.renderPages] test injection
 * @param {Function} [opts.createWorkerImpl] test injection
 */
export async function ocrPdfBuffer(buffer, {
  maxPages = 3,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  renderPages = defaultRenderPages,
  createWorkerImpl = defaultCreateWorker,
} = {}) {
  const deadlineMs = Date.now() + timeoutMs
  const gotSlot = await acquireOcrSlot(deadlineMs)
  if (!gotSlot) {
    console.warn('[OCR] queue wait budget khatam — scanned-file fail, hang nahi')
    return ''
  }

  let worker = null
  let timer = null
  try {
    const work = (async () => {
      const pageImages = await renderPages(buffer, maxPages)
      if (!pageImages?.length) return ''
      worker = await createWorkerImpl()
      const texts = []
      for (const page of pageImages) {
        const data = page.data || page.buffer || page.image
        if (!data) continue
        const img = Buffer.isBuffer(data) ? data : Buffer.from(data)
        const { data: result } = await worker.recognize(img)
        if (result?.text?.trim()) texts.push(result.text.trim())
      }
      return texts.join('\n')
    })()
    // Timeout ke baad work reject kare to unhandled rejection na bane.
    work.catch(() => {})
    const timeout = new Promise((resolve) => {
      timer = setTimeout(() => resolve(null), Math.max(0, deadlineMs - Date.now()))
    })
    const result = await Promise.race([work, timeout])
    if (result === null) {
      console.warn(`[OCR] ${timeoutMs}ms budget khatam — worker terminate, agli upload fresh worker legi`)
      return ''
    }
    return result
  } finally {
    if (timer) clearTimeout(timer)
    if (worker) await worker.terminate?.().catch(() => {})
    releaseOcrSlot()
  }
}

export const __ocrTest = {
  stats: () => ({ runningOcr, waiting: ocrWaiters.length, maxConcurrent: MAX_CONCURRENT_OCR }),
}
