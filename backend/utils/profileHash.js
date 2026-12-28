/**
 * Canonical profile hash (27 Dec 2026 22:40 fix).
 *
 * Old hash = sha256(JSON.stringify(profile)) — key order or a volatile
 * field (timestamps, session ids, file metadata) changed the hash, so a
 * refresh missed the done-job reuse check and could create a second
 * paid job. Canonical form: recursively sorted keys, volatile keys
 * stripped. Checkpoint compatibility: a job stores ONE profileHash and
 * its checkpoints are stamped with that same hash, so in-flight jobs
 * keep matching; reuse lookups accept BOTH the canonical and the legacy
 * hash so jobs created before this change still reuse.
 */
import crypto from 'node:crypto'

const VOLATILE_KEYS = new Set([
  'timestamp', 'timestamps', 'createdat', 'updatedat', 'sessionid', 'session_id',
  'filemetadata', 'analyzedat', 'submittedat', 'requestid', 'runid',
])

// Round43: JSON.stringify NaN/Infinity ko null bana deta tha, -0 ko 0,
// BigInt/circular par throw -> hash '' (reuse miss, duplicate paid job
// risk), aur __proto__ key plain object par assign hote hi gayab —
// alag profiles ka ek hi hash, galat job reuse. Special values tagged
// form mein jaate hain; asal normal profile ka hash bilkul wahi rehta
// hai (stored jobs ka reuse nahi tootta).
export function canonicalizeProfile(value, seen = new WeakSet()) {
  if (typeof value === 'number' && !Number.isFinite(value)) return { __num: String(value) }
  if (Object.is(value, -0)) return { __num: '-0' }
  if (typeof value === 'bigint') return { __bigint: String(value) }
  if (value instanceof Date) return { __date: Number.isNaN(value.getTime()) ? 'Invalid' : value.toISOString() }
  if (Array.isArray(value)) {
    if (seen.has(value)) return { __circular: true }
    seen.add(value)
    const out = value.map((v) => canonicalizeProfile(v, seen))
    seen.delete(value)
    return out
  }
  if (value && typeof value === 'object') {
    if (seen.has(value)) return { __circular: true }
    seen.add(value)
    const out = Object.create(null)
    for (const key of Object.keys(value).sort()) {
      if (VOLATILE_KEYS.has(key.toLowerCase())) continue
      const v = canonicalizeProfile(value[key], seen)
      if (v !== undefined) out[key] = v
    }
    seen.delete(value)
    return out
  }
  return value
}

export function profileHashOf(profile) {
  try {
    return crypto.createHash('sha256').update(JSON.stringify(canonicalizeProfile(profile || {}))).digest('hex')
  } catch {
    return ''
  }
}

export function legacyProfileHashOf(profile) {
  try {
    return crypto.createHash('sha256').update(JSON.stringify(profile || {})).digest('hex')
  } catch {
    return ''
  }
}

/** Both hashes a stored job might carry for this exact profile. */
export function profileHashCandidates(profile) {
  return [...new Set([profileHashOf(profile), legacyProfileHashOf(profile)].filter(Boolean))]
}
