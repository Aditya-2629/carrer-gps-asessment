/**
 * adminCache — a small in-memory TTL cache for heavy admin GETs.
 *
 * Why (27 Dec 2026 admin-slow profile): AdminShell polls
 * analytics/overview every 15 seconds and the Overview page makes 11 calls
 * at once; stats/overview/leads-stats ran the full aggregation
 * again every time (Mongo round-trip ~300ms each). With a 20s cache,
 * repeat/poll calls answer immediately; data can be at most 20s
 * old — fine for the admin dashboard, and the candidate flow
 * is not touched by this at all.
 *
 * Rollback: ADMIN_CACHE=off env -> always a miss (the old behaviour).
 */
const store = new Map()
export const ADMIN_CACHE_TTL_MS = 20 * 1000

export function adminCacheEnabled() {
  return !['0', 'false', 'no', 'off'].includes(
    String(process.env.ADMIN_CACHE || 'on').trim().toLowerCase(),
  )
}

export function adminCacheGet(key, ttlMs = ADMIN_CACHE_TTL_MS) {
  if (typeof key !== 'string' || !key) return null // Round78: array key cache poison tha
  if (!adminCacheEnabled()) return null
  const hit = store.get(key)
  if (!hit) return null
  // Expired = miss, but keep the payload for adminCacheGetStale fallback.
  if (Date.now() - hit.at > ttlMs) return null
  return hit.payload
}

/** Last payload even if expired — serve stale instead of a 500/502 when
 *  Mongo hiccups (27 Dec 2026 admin Overview zeros). Null if never set. */
export function adminCacheGetStale(key) {
  if (typeof key !== 'string' || !key) return null // Round78
  if (!adminCacheEnabled()) return null
  return store.get(key)?.payload ?? null
}

export function adminCacheSet(key, payload) {
  if (typeof key !== 'string' || !key) return payload // Round78
  if (!adminCacheEnabled()) return payload
  // Bound the store: keyed entries (leads pages/filters) must not grow
  // forever on a long-lived process. Oldest-first eviction is enough.
  if (store.size >= 200 && !store.has(key)) {
    store.delete(store.keys().next().value)
  }
  store.set(key, { at: Date.now(), payload })
  return payload
}

/** Drop every entry whose key starts with prefix (mutation invalidation,
 *  e.g. a lead unlock must not serve the cached locked list). */
export function adminCacheInvalidate(prefix) {
  if (typeof prefix !== 'string') return // Round78: array prefix/key crash nahi
  for (const key of store.keys()) {
    if (typeof key === 'string' && key.startsWith(prefix)) store.delete(key)
  }
}

/** Test/maintenance helper. */
export function adminCacheClear() {
  store.clear()
}
