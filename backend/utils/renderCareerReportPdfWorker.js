// Worker-thread entry for Career Report / Prep Doc PDF rendering
// (27 Dec 2026 hang fix; prep doc moved here in the 27 Dec load audit —
// it was still rendering on the main thread with no timeout, the exact
// freeze class that killed the backend).
//
// Why a worker: @react-pdf/renderer's layout engine can spin in a
// synchronous CPU loop on certain report content (page-break layout never
// settling). On the main thread that freezes the whole backend —
// /health/live stops answering, admin shows skeletons, then 502 — with no
// error log, because the event loop never gets a turn. In a worker thread
// the parent can hard-terminate the render on timeout and the API stays up.
//
// Protocol: workerData = { bundlePath, propName, propValue }
//   (legacy shape { bundlePath, reportData } still accepted)
// Replies once: { ok: true, buffer } | { ok: false, error }
import { parentPort, workerData } from 'node:worker_threads'
import { pathToFileURL } from 'node:url'
import React from 'react'
import { renderToBuffer } from '@react-pdf/renderer'

try {
  const mod = await import(pathToFileURL(workerData.bundlePath).href)
  if (typeof mod?.default !== 'function') {
    throw new Error('PDF component default export not found after esbuild bundle')
  }
  const propName = workerData.propName || 'reportData'
  const propValue = workerData.propValue ?? workerData.reportData ?? {}
  const doc = React.createElement(mod.default, { [propName]: propValue })
  const buffer = await renderToBuffer(doc)
  parentPort.postMessage({ ok: true, buffer })
} catch (err) {
  parentPort.postMessage({ ok: false, error: err?.message || String(err) })
}
