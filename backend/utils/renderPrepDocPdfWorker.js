// Worker-thread entry for Interview Prep Doc PDF rendering (27 Dec 2026
// hang fix, second freeze): @react-pdf/renderer's layout engine can spin
// in a synchronous CPU loop on certain content. On the main thread that
// froze the whole backend; here the parent hard-terminates on timeout and
// the API stays up. Protocol mirrors renderCareerReportPdfWorker:
// workerData = { bundlePath, prepDoc }, replies { ok, buffer | error }.
import { parentPort, workerData } from 'node:worker_threads'
import { pathToFileURL } from 'node:url'
import React from 'react'
import { renderToBuffer } from '@react-pdf/renderer'

try {
  const mod = await import(pathToFileURL(workerData.bundlePath).href)
  if (typeof mod?.default !== 'function') {
    throw new Error('InterviewPrepDocPdf default export not found after esbuild bundle')
  }
  const doc = React.createElement(mod.default, { prepDoc: workerData.prepDoc || {} })
  const buffer = await renderToBuffer(doc)
  parentPort.postMessage({ ok: true, buffer })
} catch (err) {
  parentPort.postMessage({ ok: false, error: err?.message || String(err) })
}
