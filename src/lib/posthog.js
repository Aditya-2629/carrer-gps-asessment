// Bundle (25 Dec, round 2): posthog-js is ~356 KB minified — over half the
// old landing index chunk — yet it only does anything when a valid
// VITE_POSTHOG_KEY is configured. It is now dynamically imported: with no
// key the chunk is never downloaded at all; with a key it loads on idle
// (or immediately on the first track/identify call) and queued calls flush
// in order after init, so funnel events are not lost. Public API unchanged.
const RAW_POSTHOG_KEY = (import.meta.env.VITE_POSTHOG_KEY || '').trim()
const REVOKED_FALLBACK_KEY = 'phc_wEZQrypusR9vwyFCPHUE3FGkkA3kCm74NZqZEjfgjxp5'
const POSTHOG_KEY =
  RAW_POSTHOG_KEY &&
  RAW_POSTHOG_KEY !== REVOKED_FALLBACK_KEY &&
  !RAW_POSTHOG_KEY.startsWith('your_')
    ? RAW_POSTHOG_KEY
    : ''
const POSTHOG_HOST = import.meta.env.VITE_POSTHOG_HOST || 'https://us.i.posthog.com'

let posthog = null
let loadPromise = null
const queue = []
const QUEUE_CAP = 100

function loadPosthog() {
  if (!POSTHOG_KEY || typeof window === 'undefined') return Promise.resolve(null)
  if (posthog) return Promise.resolve(posthog)
  if (!loadPromise) {
    loadPromise = import('posthog-js')
      .then((mod) => {
        posthog = mod.default
        posthog.init(POSTHOG_KEY, {
          api_host: POSTHOG_HOST,
          person_profiles: 'identified_only',
          capture_pageview: true,
          capture_pageleave: true,
          session_recording: { maskAllInputs: false },
        })
        const pending = queue.splice(0, queue.length)
        for (const run of pending) {
          try {
            run(posthog)
          } catch {
            // Non-blocking analytics
          }
        }
        return posthog
      })
      .catch(() => {
        loadPromise = null
        queue.length = 0
        return null
      })
  }
  return loadPromise
}

function enqueue(run) {
  if (!POSTHOG_KEY || typeof window === 'undefined') return
  if (posthog) {
    try {
      run(posthog)
    } catch {
      // Non-blocking analytics
    }
    return
  }
  if (queue.length < QUEUE_CAP) queue.push(run)
  loadPosthog()
}

// With a key configured, still initialize (pageview/session recording) but
// off the critical path: first idle slot, 2s ceiling.
if (typeof window !== 'undefined' && POSTHOG_KEY) {
  if ('requestIdleCallback' in window) {
    window.requestIdleCallback(() => loadPosthog(), { timeout: 2000 })
  } else {
    window.setTimeout(() => loadPosthog(), 0)
  }
}

export function trackEvent(eventName, props = {}) {
  if (!eventName) return
  enqueue((ph) => ph.capture(eventName, props))
}

export function identifyCandidate(email, traits = {}) {
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : ''
  if (!cleanEmail || !cleanEmail.includes('@')) return
  const cleanTraits = { email: cleanEmail }
  if (traits.name) cleanTraits.name = String(traits.name).trim()
  if (traits.phone) cleanTraits.phone = String(traits.phone).trim()
  if (traits.targetRole) cleanTraits.targetRole = String(traits.targetRole).trim()
  enqueue((ph) => ph.identify(cleanEmail, cleanTraits))
}
