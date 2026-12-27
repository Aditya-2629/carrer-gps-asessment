/**
 * gzipJson — bina nayi dependency ke JSON responses gzip karo.
 *
 * Kyun (27 Dec 2026 admin-slow profile): server par compression tha hi
 * nahi. Admin leads payload ~1.27 MB uncompressed ja raha tha; gzip
 * par wahi ~113 KB (11x chhota). Ye middleware sirf res.json ko
 * lapet-ta hai — SSE streams, CSV aur PDF (res.send) bilkul untouched.
 *
 * Safety:
 * - Client ne Accept-Encoding: gzip nahi bheja -> purana behaviour.
 * - 1 KB se chhota body -> gzip ka fayda nahi, skip.
 * - Headers pehle se bheje gaye -> skip.
 * - Gzip fail ho jaye -> original JSON bhej do, request kabhi na gire.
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
