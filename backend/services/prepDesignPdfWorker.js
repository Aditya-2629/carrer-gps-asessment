// Worker-thread entry for prep-v2 design PDF rendering (27 Dec 2026 hang
// fix, second freeze): buildPrepPdf (pdfkit) renders synchronously and
// tries up to 11 layout combos. On the main thread a pathological document
// froze the whole backend — /health/live dead, zero error logs. Here the
// parent hard-terminates on timeout and the API stays up.
// Protocol: workerData = { designData, outPath },
// replies { ok: true, pages, validation } | { ok: false, error }.
import { parentPort, workerData } from 'node:worker_threads'
import { renderPrepDesignPdf } from './prepDesignAdapter.js'

try {
  const result = await renderPrepDesignPdf(workerData.designData, workerData.outPath)
  parentPort.postMessage({
    ok: true,
    pages: result?.pages ?? null,
    validation: result?.validation ?? null,
  })
} catch (err) {
  parentPort.postMessage({ ok: false, error: err?.message || String(err) })
}
