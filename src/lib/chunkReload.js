// Stale-chunk auto-reload (27 Dec 2026).
// After a deploy, an already-open tab still points at old hashed chunks.
// The next lazy route (e.g. ReportDashboard after OTP) then fails with
// "Failed to fetch dynamically imported module" and the candidate saw a
// raw error screen. Catch that exact failure and reload once so the tab
// picks up the new bundle; a sessionStorage timestamp stops reload loops
// if the chunk genuinely cannot load (offline etc.), in which case the
// normal error boundary takes over.

const RELOAD_KEY = 'cgps_chunk_reload_at'
const RELOAD_COOLDOWN_MS = 30000

const CHUNK_ERROR_RE =
  /failed to fetch dynamically imported module|importing a module script failed|chunkloaderror|loading chunk [\w-]+ failed|error loading dynamically imported module/i

export function isChunkLoadError(error) {
  if (!error) return false
  // Round74: ['Loading chunk failed'] array coercion se reload trigger
  // fake — sirf asal string message ya Error object hi.
  const name = typeof error?.name === 'string' ? error.name : ''
  const msg = typeof error === 'string' ? error : typeof error?.message === 'string' ? error.message : ''
  const text = `${name} ${msg}`
  return CHUNK_ERROR_RE.test(text)
}

// Round43: (a) future timestamp (clock skew/tamper) par
// Date.now()-last hamesha cooldown se chhota rehta tha — stale chunk
// kabhi reload hi nahi hota tha, candidate raw error par atka.
// (b) sessionStorage unavailable par har reload ke baad guard reset —
// infinite reload loop. window.name reload ke paar zinda rehta hai
// (same tab), URL badle bina wahi fallback marker hai.
const WINDOW_MARKER = 'cgps_chunk_reload_at:'
function lastReloadAt() {
  try {
    const v = Number(sessionStorage.getItem(RELOAD_KEY) || 0)
    if (Number.isFinite(v) && v > 0) return v
  } catch (_e) { /* fall through to window.name */ }
  try {
    const m = String(window.name || '').match(/cgps_chunk_reload_at:(\d+)/)
    if (m) return Number(m[1])
  } catch (_e) { /* no marker available */ }
  return 0
}
function markReload(now) {
  try { sessionStorage.setItem(RELOAD_KEY, String(now)) } catch (_e) { /* window.name below */ }
  try {
    window.name = `${String(window.name || '').replace(/cgps_chunk_reload_at:\d+/, '')}${WINDOW_MARKER}${now}`
  } catch (_e) { /* best effort */ }
}

export function reloadForStaleChunk() {
  const now = Date.now()
  const last = lastReloadAt()
  // Sirf asal recent reload roko; future/garbage timestamp stale hai.
  if (last > 0 && last <= now && now - last < RELOAD_COOLDOWN_MS) return false
  markReload(now)
  window.location.reload()
  return true
}

export function installChunkReloadHandler() {
  if (typeof window === 'undefined') return

  // Vite fires this when a preloaded/dynamic chunk 404s after a deploy.
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault()
    reloadForStaleChunk()
  })

  window.addEventListener('error', (event) => {
    if (isChunkLoadError(event.error || event.message)) {
      reloadForStaleChunk()
    }
  })

  window.addEventListener('unhandledrejection', (event) => {
    if (isChunkLoadError(event.reason)) {
      event.preventDefault()
      reloadForStaleChunk()
    }
  })
}
