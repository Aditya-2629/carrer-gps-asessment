/**
 * adminCache — heavy admin GETs ke liye chhota in-memory TTL cache.
 *
 * Kyun (27 Dec 2026 admin-slow profile): AdminShell har 15 second mein
 * analytics/overview poll karta hai aur Overview page ek saath 11 calls
 * maarta hai; stats/overview/leads-stats har baar poori aggregation
 * dobara chalate the (Mongo round-trip ~300ms each). 20s cache se
 * repeat/poll calls turant jawab deti hain; data zyada se zyada 20s
 * purana ho sakta hai — admin dashboard ke liye theek, candidate flow
 * isse bilkul nahi chhoota.
 *
 * Rollback: ADMIN_CACHE=off env -> hamesha miss (purana behaviour).
 */
const store = new Map()
export const ADMIN_CACHE_TTL_MS = 20 * 1000

export function adminCacheEnabled() {
  return !['0', 'false', 'no', 'off'].includes(
    String(process.env.ADMIN_CACHE || 'on').trim().toLowerCase(),
  )
}

export function adminCacheGet(key) {
  if (!adminCacheEnabled()) return null
  const hit = store.get(key)
  if (!hit) return null
  if (Date.now() - hit.at > ADMIN_CACHE_TTL_MS) {
    store.delete(key)
    return null
  }
  return hit.payload
}

export function adminCacheSet(key, payload) {
  if (!adminCacheEnabled()) return payload
  store.set(key, { at: Date.now(), payload })
  return payload
}

/** Test/maintenance helper. */
export function adminCacheClear() {
  store.clear()
}
