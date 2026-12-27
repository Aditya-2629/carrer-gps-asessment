import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build as esbuild } from 'esbuild'
import { pdfRenderLimiter, renderPdfInWorker } from './renderCareerReportPdf.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '../..')
const PDF_JSX_PATH = path.resolve(REPO_ROOT, 'src/components/pdf/InterviewPrepDocPdf.jsx')
const CACHE_DIR = path.resolve(__dirname, '../.cache')
const CACHE_BUNDLE_PATH = path.resolve(CACHE_DIR, 'interview-prep-doc-pdf.mjs')

// Load audit 27 Dec 2026: this used to renderToBuffer on the MAIN thread
// inside the limiter — limiter bounded count, not freeze. A layout spin
// here froze the whole backend exactly like the 27 Dec preview-PDF hang,
// with no timeout to save it. Now it renders in the same worker thread
// (30s hard timeout, heap cap) as the report PDF; callers already treat
// a failure as non-fatal (prep attachment skipped / 500 on admin preview).
let _bundlePromise = null

async function ensurePrepPdfBundle() {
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
        external: ['react', 'react/jsx-runtime', '@react-pdf/renderer'],
        logLevel: 'silent',
        loader: {
          '.jpg': 'dataurl',
          '.jpeg': 'dataurl',
          '.png': 'dataurl',
          '.webp': 'dataurl',
        },
      })
      return CACHE_BUNDLE_PATH
    })().catch((err) => {
      _bundlePromise = null
      throw err
    })
  }
  return _bundlePromise
}

export async function renderPrepDocPdfBuffer(prepDoc = {}) {
  return pdfRenderLimiter.run(async () => {
    const bundlePath = await ensurePrepPdfBundle()
    return renderPdfInWorker(bundlePath, 'prepDoc', prepDoc || {})
  })
}

export default renderPrepDocPdfBuffer
