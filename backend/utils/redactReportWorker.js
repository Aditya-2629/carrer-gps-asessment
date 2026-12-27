// Worker thread: teaser redaction (4.6k-line regex-heavy module) kabhi
// main event loop par nahi chalegi. 27 Dec 22:40 freeze ka sabse probable
// sync path yahi tha — poll/SSE/preview-email teeno completion ke baad
// main thread par redact karte the, aur reboot ke baad pehla poll phir
// wahi kaam karke dobara freeze kar sakta tha.
import { parentPort, workerData } from 'node:worker_threads'
import { redactReportForTeaser } from './teaserRedactor.js'

try {
  const { report, options } = workerData || {}
  const safe = redactReportForTeaser(report, options || {})
  parentPort.postMessage({ ok: true, report: safe })
} catch (err) {
  parentPort.postMessage({ ok: false, error: err?.message || String(err) })
}
