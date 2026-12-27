import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Worker } from 'node:worker_threads'
import { build as esbuild } from 'esbuild'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '../..')
const PDF_JSX_PATH = path.resolve(REPO_ROOT, 'src/components/pdf/CareerReportPdf.jsx')
const CACHE_DIR = path.resolve(__dirname, '../.cache')
const CACHE_BUNDLE_PATH = path.resolve(CACHE_DIR, 'career-report-pdf.mjs')
const WORKER_PATH = path.resolve(__dirname, 'renderCareerReportPdfWorker.js')

// Hard cap for one PDF render. A healthy render takes seconds; anything
// past this is a layout spin and the worker is terminated so the API
// process (health, admin, candidate traffic) can never freeze with it.
const PDF_RENDER_TIMEOUT_MS = (() => {
  const raw = Number.parseInt(String(process.env.PDF_RENDER_TIMEOUT_MS ?? ''), 10)
  return Number.isFinite(raw) ? Math.min(120000, Math.max(5000, raw)) : 30000
})()

let _bundlePromise = null

async function ensurePdfBundle() {
  if (!_bundlePromise) {
    _bundlePromise = (async () => {
      fs.mkdirSync(CACHE_DIR, { recursive: true })
      await esbuild({
        entryPoints: [PDF_JSX_PATH],
        outfile: CACHE_BUNDLE_PATH,
        bundle: true,
        platform: 'node',
        format: 'esm',
        jsx: 'automatic',
        loader: {
          '.jpg': 'dataurl',
          '.jpeg': 'dataurl',
          '.png': 'dataurl',
          '.webp': 'dataurl',
        },
        external: ['react', 'react/jsx-runtime', '@react-pdf/renderer'],
        logLevel: 'silent',
      })
      return CACHE_BUNDLE_PATH
    })().catch((err) => {
      _bundlePromise = null
      throw err
    })
  }
  return _bundlePromise
}

class ConcurrencyLimiter {
  constructor(limit = 2) {
    this.limit = limit
    this.running = 0
    this.queue = []
  }

  async run(fn) {
    if (this.running >= this.limit) {
      await new Promise((resolve) => this.queue.push(resolve))
    }
    this.running++
    try {
      return await fn()
    } finally {
      this.running--
      if (this.queue.length > 0) {
        const next = this.queue.shift()
        next()
      }
    }
  }
}

export const pdfRenderLimiter = new ConcurrencyLimiter(2)

// Render in a worker thread with a hard timeout (27 Dec 2026: a preview-PDF
// layout spin on the main thread froze the whole backend after Darshan's
// report — /health/live dead, admin skeleton/502, zero error logs).
// Callers already treat a render failure as "skip the PDF attachment", so a
// timeout reject is safe and the email still goes without the attachment.
function renderInWorker(bundlePath, reportData) {
  return new Promise((resolve, reject) => {
    const startedAt = Date.now()
    console.log('[PdfRender] start (worker thread)')
    const worker = new Worker(WORKER_PATH, {
      workerData: { bundlePath, reportData: reportData || {} },
    })
    let settled = false
    const finish = (fn, value) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      void worker.terminate().catch(() => {})
      fn(value)
    }
    const timer = setTimeout(() => {
      console.error(
        `[PdfRender] TIMEOUT after ${PDF_RENDER_TIMEOUT_MS}ms — worker terminated, API unaffected`,
      )
      finish(reject, new Error(`PDF render timed out after ${PDF_RENDER_TIMEOUT_MS}ms`))
    }, PDF_RENDER_TIMEOUT_MS)
    if (typeof timer.unref === 'function') timer.unref()
    worker.once('message', (msg) => {
      if (msg?.ok) {
        console.log(`[PdfRender] done in ${Date.now() - startedAt}ms`)
        finish(resolve, Buffer.from(msg.buffer))
      } else {
        finish(reject, new Error(msg?.error || 'PDF render failed in worker'))
      }
    })
    worker.once('error', (err) => finish(reject, err))
    worker.once('exit', (code) => {
      if (!settled && code !== 0) {
        finish(reject, new Error(`PDF render worker exited with code ${code}`))
      }
    })
  })
}

export async function renderCareerReportPdfBuffer(reportData = {}) {
  return pdfRenderLimiter.run(async () => {
    const bundlePath = await ensurePdfBundle()
    return renderInWorker(bundlePath, reportData)
  })
}

export default renderCareerReportPdfBuffer
