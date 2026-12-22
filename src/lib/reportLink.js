// Shared report link resolution.
//
// Canonical format: /report/<24-hex-id>
// Legacy format still in the wild (admin copy/share): /report?userId=<24-hex-id>
//
// Path ID wins when both are present. Query ID is accepted ONLY as a strict
// 24-char hex string (Mongo ObjectId shape) — anything else (empty, short,
// non-hex, markup/XSS-ish) is ignored so it can never reach the API or DOM.

const OBJECT_ID_RE = /^[a-f0-9]{24}$/i

export function isValidReportId(value) {
  return typeof value === 'string' && OBJECT_ID_RE.test(value.trim())
}

export function resolveSharedReportId(pathname, search) {
  const pathMatch = String(pathname || '').match(/^\/report\/([^/]+)\/?$/i)
  if (pathMatch) {
    let pathId = pathMatch[1]
    try {
      pathId = decodeURIComponent(pathId)
    } catch (_e) {
      // Malformed percent-encoding: fall through to query / null.
      pathId = null
    }
    if (pathId) return pathId
  }

  // Legacy query format is only honoured on the report route itself, so a
  // stray ?userId= on the landing page can never hijack it into a report.
  if (!/^\/report\/?$/i.test(String(pathname || ''))) return null

  try {
    const params = new URLSearchParams(String(search || ''))
    const queryId = params.get('userId')
    if (queryId && isValidReportId(queryId)) return queryId.trim()
  } catch (_e) {}

  return null
}

// Classify a shared-report fetch outcome so the UI can tell the truth:
// - 'not_found'   : server answered 404 (report really does not exist)
// - 'load_failed' : network/CORS failure, 5xx, or any other non-OK status
//                   (report may exist; user should retry, not restart)
export function classifySharedReportError({ status = null, networkError = false } = {}) {
  if (!networkError && status === 404) return 'not_found'
  return 'load_failed'
}
