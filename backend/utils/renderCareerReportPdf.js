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

function envIntClamped(name, fallback, min, max) {
  const raw = Number.parseInt(String(process.env[name] ?? ''), 10)
  return Number.isFinite(raw) ? Math.min(max, Math.max(min, raw)) : fallback
}

// Hard cap for one PDF render. A healthy render takes seconds; anything
// past this is a layout spin and the worker is terminated so the API
// process (health, admin, candidate traffic) can never freeze with it.
const PDF_RENDER_TIMEOUT_MS = envIntClamped('PDF_RENDER_TIMEOUT_MS', 30000, 5000, 120000)

// Load audit 27 Dec 2026 (zero-paid, local tod-phod):
// - One worker render raised a bare process RSS 62MB -> 220MB; two
//   concurrent workers -> 350MB before the API server's own memory.
//   Render free is 512MB total, so concurrency 2 + 4 report jobs risks
//   OOM-killing the whole backend. Default is now 1 worker; raise via
//   PDF_RENDER_CONCURRENCY only on a bigger instance.
// - The old queue was UNBOUNDED with NO wait timeout: every queued
//   render held its full reportData in memory forever, and a nested
//   limiter call (reportJobRoutes wrapped the preview email in this
//   same limiter, then the email rendered through it again) deadlocked
//   permanently at 2 concurrent preview emails — every later PDF
//   (download, prep, full email) blocked until restart, no log line.
//   Queue is now bounded + wait-timed; callers already treat a render
//   failure as "skip the attachment", so rejecting is always safe.
const PDF_RENDER_CONCURRENCY = envIntClamped('PDF_RENDER_CONCURRENCY', 1, 1, 4)
const PDF_QUEUE_MAX_WAITING = envIntClamped('PDF_QUEUE_MAX_WAITING', 20, 0, 200)
const PDF_QUEUE_WAIT_MS = envIntClamped('PDF_QUEUE_WAIT_MS', 90000, 5000, 600000)
// Per-worker heap cap: a layout spin that balloons memory dies in the
// worker instead of OOM-killing the API process with it.
const PDF_WORKER_MAX_OLD_GEN_MB = envIntClamped('PDF_WORKER_MAX_OLD_GEN_MB', 256, 64, 1024)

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

export class ConcurrencyLimiter {
  constructor(limit = 1, { maxWaiting = 20, waitTimeoutMs = 90000 } = {}) {
    this.limit = Math.max(1, limit)
    this.maxWaiting = Math.max(0, maxWaiting)
    this.waitTimeoutMs = waitTimeoutMs
    this.running = 0
    this.queue = [] // [{ resolve, reject, timer }]
    this.metrics = { completed: 0, rejectedFull: 0, waitTimeouts: 0 }
  }

  stats() {
    return {
      limit: this.limit,
      running: this.running,
      waiting: this.queue.length,
      maxWaiting: this.maxWaiting,
      metrics: { ...this.metrics },
    }
  }

  async run(fn) {
    // Round14 slot-transfer race: pehle finally mein running-- karke
    // waiter resolve hota tha; waiter ke resume hone se pehle naya caller
    // khaali slot dekh ke running++ kar deta, phir waiter bhi ++ — limit
    // 1 par 2 PDF worker (Render 512MB par OOM class). Ab slot seedha
    // waiter ko transfer hota hai: running ghata hi nahi, waiter dobara
    // ginna nahi. Naya caller queue ke peeche hi lagega jab waiter hai.
    let slotTransferred = false
    if (this.running >= this.limit || this.queue.length > 0) {
      if (this.queue.length >= this.maxWaiting) {
        this.metrics.rejectedFull++
        throw new Error(
          `PDF render queue full (${this.queue.length} waiting, limit ${this.limit}) — render skipped`,
        )
      }
      await new Promise((resolve, reject) => {
        const entry = { resolve, reject, timer: null }
        entry.timer = setTimeout(() => {
          const idx = this.queue.indexOf(entry)
          if (idx !== -1) {
            this.queue.splice(idx, 1)
            this.metrics.waitTimeouts++
            reject(
              new Error(
                `PDF render queue wait timed out after ${this.waitTimeoutMs}ms — render skipped`,
              ),
            )
          }
        }, this.waitTimeoutMs)
        if (typeof entry.timer.unref === 'function') entry.timer.unref()
        this.queue.push(entry)
      })
      slotTransferred = true
    }
    if (!slotTransferred) this.running++
    try {
      const result = await fn()
      this.metrics.completed++
      return result
    } finally {
      const next = this.queue.shift()
      if (next) {
        // Slot transfer: running waisa hi, waiter apna slot ginna nahi.
        clearTimeout(next.timer)
        next.resolve()
      } else {
        this.running--
      }
    }
  }
}

export const pdfRenderLimiter = new ConcurrencyLimiter(PDF_RENDER_CONCURRENCY, {
  maxWaiting: PDF_QUEUE_MAX_WAITING,
  waitTimeoutMs: PDF_QUEUE_WAIT_MS,
})

// Render in a worker thread with a hard timeout (27 Dec 2026: a preview-PDF
// layout spin on the main thread froze the whole backend after Darshan's
// report — /health/live dead, admin skeleton/502, zero error logs).
// Callers already treat a render failure as "skip the PDF attachment", so a
// timeout reject is safe and the email still goes without the attachment.
// propName lets the prep-doc renderer reuse this worker (its component
// takes { prepDoc } instead of { reportData }).
export function renderPdfInWorker(bundlePath, propName, propValue) {
  return new Promise((resolve, reject) => {
    const startedAt = Date.now()
    console.log('[PdfRender] start (worker thread)')
    const worker = new Worker(WORKER_PATH, {
      workerData: { bundlePath, propName, propValue: propValue || {} },
      resourceLimits: { maxOldGenerationSizeMb: PDF_WORKER_MAX_OLD_GEN_MB },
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
    return renderPdfInWorker(bundlePath, 'reportData', reportData)
  })
}

export default renderCareerReportPdfBuffer
