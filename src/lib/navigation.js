// Utility for client-side navigation without external router dependency
export function navigateTo(path) {
  if (typeof window === 'undefined') return
  if (window.location.pathname !== path) {
    window.history.pushState(null, '', path)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }
}

// Replace (not push) the current history entry. Used for /loading -> /report
// so browser Back from the report can never land on /loading and restart
// generation (duplicate-cost risk, Alekya live test 28 Dec).
export function navigateReplace(path) {
  if (typeof window === 'undefined') return
  if (window.location.pathname !== path) {
    window.history.replaceState(null, '', path)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }
}
