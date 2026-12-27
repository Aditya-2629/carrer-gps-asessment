/**
 * gzipJson — gzip JSON responses without a new dependency.
 *
 * Why (27 Dec 2026 admin-slow profile): there was no compression on the server
 * at all. The admin leads payload was going ~1.27 MB uncompressed; on gzip
 * the same is ~113 KB (11x smaller). This middleware wraps only res.json
 * — SSE streams, CSV and PDF (res.send) are completely untouched.
 *
 * Safety:
 * - The client did not send Accept-Encoding: gzip -> the old behaviour.
 * - A body smaller than 1 KB -> no benefit from gzip, skip.
 * - Headers already sent -> skip.
 * - If gzip fails -> send the original JSON; the request must never fall.
 * - Rollback: GZIP_JSON=off env -> middleware no-op.
 */
import zlib from 'node:zlib'

const MIN_BYTES = 1024

export function gzipJsonEnabled() {
  return !['0', 'false', 'no', 'off'].includes(
    String(process.env.GZIP_JSON || 'on').trim().toLowerCase(),
  )
}

export function gzipJson(req, res, next) {
  if (!gzipJsonEnabled()) return next()
  const accept = String(req.headers?.['accept-encoding'] || '')
  if (!/\bgzip\b/i.test(accept)) return next()

  const originalJson = res.json.bind(res)
  res.json = (body) => {
    try {
      if (res.headersSent || res.getHeader('Content-Encoding')) {
        return originalJson(body)
      }
      const text = JSON.stringify(body)
      if (!text || Buffer.byteLength(text) < MIN_BYTES) {
        return originalJson(body)
      }
      const gz = zlib.gzipSync(text, { level: 6 })
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.setHeader('Content-Encoding', 'gzip')
      const vary = res.getHeader('Vary')
      res.setHeader('Vary', vary ? `${vary}, Accept-Encoding` : 'Accept-Encoding')
      res.removeHeader('Content-Length')
      return res.end(gz)
    } catch {
      return originalJson(body)
    }
  }
  return next()
}
