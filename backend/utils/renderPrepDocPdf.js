import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import React from 'react'
import { renderToBuffer } from '@react-pdf/renderer'
import { build as esbuild } from 'esbuild'
import { pdfRenderLimiter } from './renderCareerReportPdf.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '../..')
const PDF_JSX_PATH = path.resolve(REPO_ROOT, 'src/components/pdf/InterviewPrepDocPdf.jsx')
const CACHE_DIR = path.resolve(__dirname, '../.cache')
const CACHE_BUNDLE_PATH = path.resolve(CACHE_DIR, 'interview-prep-doc-pdf.mjs')

let _cachedComponentPromise = null

async function loadInterviewPrepDocPdfComponent() {
  if (!_cachedComponentPromise) {
    _cachedComponentPromise = (async () => {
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
      })
      const mod = await import(`${pathToFileURL(CACHE_BUNDLE_PATH).href}?v=${Date.now()}`)
      if (typeof mod?.default !== 'function') {
        throw new Error('InterviewPrepDocPdf default export not found after esbuild bundle')
      }
      return mod.default
    })().catch((err) => {
      _cachedComponentPromise = null
      throw err
    })
  }
  return _cachedComponentPromise
}

export async function renderPrepDocPdfBuffer(prepDoc = {}) {
  return pdfRenderLimiter.run(async () => {
    const InterviewPrepDocPdf = await loadInterviewPrepDocPdfComponent()
    const doc = React.createElement(InterviewPrepDocPdf, { prepDoc: prepDoc || {} })
    return await renderToBuffer(doc)
  })
}

export default renderPrepDocPdfBuffer
