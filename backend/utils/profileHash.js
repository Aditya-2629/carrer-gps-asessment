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

export function canonicalizeProfile(value) {
  if (Array.isArray(value)) return value.map(canonicalizeProfile)
  if (value && typeof value === 'object') {
    const out = {}
    for (const key of Object.keys(value).sort()) {
      if (VOLATILE_KEYS.has(key.toLowerCase())) continue
      const v = canonicalizeProfile(value[key])
      if (v !== undefined) out[key] = v
    }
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
