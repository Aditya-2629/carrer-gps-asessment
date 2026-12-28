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
  // Round37: "gzip;q=0" matlab client gzip NAHI chahta — pehle regex
  // sirf shabd dekh ke gzip bhej deta tha, candidate ko garbled/failed
  // JSON mil sakta tha. q-value parse: explicit gzip jeet-ta hai, warna *.
  const qOf = (name) => {
    for (const part of accept.split(',')) {
      const [tok, ...params] = part.trim().split(';').map((x) => x.trim())
      if (tok.toLowerCase() !== name) continue
      // Round45: "gzip ; q = 0" (spaces) q parse miss karke gzip bhej
      // deta tha jab client ne saaf mana kiya tha — garbled JSON risk.
      const q = params.find((x) => /^q\s*=/i.test(x))
      const v = q ? Number.parseFloat(q.replace(/^q\s*=\s*/i, '')) : 1
      return Number.isFinite(v) ? v : 0
    }
    return null
  }
  const gzipQ = qOf('gzip') ?? qOf('*') ?? 0
  if (!(gzipQ > 0)) return next()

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
      // Round8 load pinpoint: gzipSync level-6 main thread par har bade
      // JSON (report/poll/admin) ko block karta tha — 1-CPU Render par
      // yahi easy-saturation ka ek root tha. Async zlib threadpool par.
      zlib.gzip(text, { level: 6 }, (err, gz) => {
        if (err || res.headersSent || res.writableEnded) {
          if (!res.headersSent && !res.writableEnded) originalJson(body)
          return
        }
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.setHeader('Content-Encoding', 'gzip')
        const vary = res.getHeader('Vary')
        res.setHeader('Vary', vary ? `${vary}, Accept-Encoding` : 'Accept-Encoding')
        res.removeHeader('Content-Length')
        res.end(gz)
      })
      return res
    } catch {
      return originalJson(body)
    }
  }
  return next()
}
