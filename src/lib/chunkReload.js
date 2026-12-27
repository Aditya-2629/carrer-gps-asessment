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
  const text = `${error.name || ''} ${error.message || error || ''}`
  return CHUNK_ERROR_RE.test(text)
}

export function reloadForStaleChunk() {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0)
    if (Date.now() - last < RELOAD_COOLDOWN_MS) return false
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()))
  } catch (_e) {
    // sessionStorage unavailable: still reload once via location.
  }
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
