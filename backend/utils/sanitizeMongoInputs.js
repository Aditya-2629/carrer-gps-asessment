/**
 * sanitizeMongoInputs — recursive NoSQL/prototype sanitizer.
 * Round18: server.js wala sanitizer sirf JSON/urlencoded body par chalta
 * tha; multer multipart body uske BAAD parse hoti hai, isliye multipart
 * fields (aur unke andar JSON.parse hue answers/semanticProfile/
 * linkedinData) bina sanitize store ho jaate the ($operator/__proto__
 * keys Mixed fields mein). Ab ek hi helper: server + har upload route
 * (multer ke baad) + JSON.parse wale controller spots.
 */
export function sanitizeMongoInputs(obj, depth = 0) {
  if (!obj || typeof obj !== 'object') return obj
  if (depth > 32) return Array.isArray(obj) ? [] : {}
  if (Array.isArray(obj)) return obj.map((v) => sanitizeMongoInputs(v, depth + 1))
  const clean = {}
  for (const [key, val] of Object.entries(obj)) {
    if (key.startsWith('$') || key.includes('.') || key === '__proto__' || key === 'constructor' || key === 'prototype') continue
    clean[key] = sanitizeMongoInputs(val, depth + 1)
  }
  return clean
}

/** Express middleware: multer ke baad req.body sanitize (file untouched). */
export function sanitizeMultipartBody(req, _res, next) {
  if (req.body && typeof req.body === 'object') req.body = sanitizeMongoInputs(req.body)
  next()
}
export default sanitizeMongoInputs
