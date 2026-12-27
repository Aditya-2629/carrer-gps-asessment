// Same-origin API base (27 Dec CORS permanent fix): production calls go to
// /api on the site's own domain and Vercel rewrites them to the backend
// (see vercel.json). No cross-origin request = no CORS, even while the
// backend restarts during a deploy (that window used to show as a CORS
// block in the console and freeze the loading screen).
export function getApiBaseUrl() {
  if (typeof window !== 'undefined') {
    const host = window.location.hostname
    if (host === 'localhost' || host === '127.0.0.1') return 'http://localhost:5000/api'
    if (host.endsWith('.crafture.me') || host.endsWith('.vercel.app')) return '/api'
  }
  const envUrl = typeof import.meta !== 'undefined' ? import.meta.env?.VITE_API_URL : ''
  if (envUrl) return String(envUrl).replace(/\/+$/, '')
  return '/api'
}
