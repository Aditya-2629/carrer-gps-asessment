// Worker-thread entry for Career Report PDF rendering (27 Dec 2026 hang fix).
//
// Why a worker: @react-pdf/renderer's layout engine can spin in a
// synchronous CPU loop on certain report content (page-break layout never
// settling). On the main thread that freezes the whole backend —
// /health/live stops answering, admin shows skeletons, then 502 — with no
// error log, because the event loop never gets a turn. In a worker thread
// the parent can hard-terminate the render on timeout and the API stays up.
//
// Protocol: workerData = { bundlePath, reportData }
// Replies once: { ok: true, buffer } | { ok: false, error }
import { parentPort, workerData } from 'node:worker_threads'
import { pathToFileURL } from 'node:url'
import React from 'react'
import { renderToBuffer } from '@react-pdf/renderer'

try {
  const mod = await import(pathToFileURL(workerData.bundlePath).href)
  if (typeof mod?.default !== 'function') {
    throw new Error('CareerReportPdf default export not found after esbuild bundle')
  }
  const doc = React.createElement(mod.default, { reportData: workerData.reportData || {} })
  const buffer = await renderToBuffer(doc)
  parentPort.postMessage({ ok: true, buffer })
} catch (err) {
  parentPort.postMessage({ ok: false, error: err?.message || String(err) })
}
