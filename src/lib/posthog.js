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

// Round19 defense-in-depth: koi bhi caller galti se PII prop bhej de to
// PostHog tak nahi pahunchega (Round18 ke baad bhi 3 direct callers email/
// userId/naam bhej rahe the). Email identity sirf identify() se jaati hai.
const PII_PROP_KEYS = new Set(['email','userId','candidateName','name','phone','resumeFilename','filename','linkedin','linkedinUrl','sessionId','visitorId']) // Round24: sessionId unauth analytics-write key hai, visitorId pehchaan — PostHog nahi
const URL_PROP_KEYS = ['$current_url','$pathname','$referrer','$session_entry_url','$initial_referrer','$initial_current_url']
export function sanitizePosthogEvent(event) {
  try {
    for (const bag of [event?.properties, event?.properties?.$set, event?.properties?.$set_once]) {
      if (!bag || typeof bag !== 'object') continue
      for (const k of Object.keys(bag)) {
        if (PII_PROP_KEYS.has(k)) { delete bag[k]; continue }
        if (!URL_PROP_KEYS.includes(k) && typeof bag[k] === 'string' && /[^\s@]+@[^\s@]+\.[^\s@]+/.test(bag[k])) delete bag[k] // URL keys strip hoti hain, delete nahi
        // Round25: generic string prop mein /report/<id> ya LinkedIn slug
        // aaye to bhi PostHog nahi — sirf URL keys hi strip hote the.
        else if (!URL_PROP_KEYS.includes(k) && typeof bag[k] === 'string') {
          bag[k] = bag[k].replace(/\/report\/[^/?#\s]+/g, '/report/:id')
            .replace(/(linkedin\.com\/in\/)[^/?#\s]+/gi, '$1:redacted')
        }
      }
      for (const k of URL_PROP_KEYS) {
        if (typeof bag[k] === 'string') bag[k] = bag[k].replace(/\/report\/[^/?#]+/g, '/report/:id').split(/[?#]/)[0] // Round25 hash bhi strip (token-class hash leak)
      }
    }
  } catch (_e) { /* analytics kabhi flow na tode */ }
  return event
}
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
          // Round18 gambheer PII: maskAllInputs:false tha — session replay
          // mein candidate ke email/phone/answers/report text third-party
          // (PostHog) ja raha tha. Ab inputs + saara text masked, autocapture
          // band (element text capture), pageview URL se report-id/query strip.
          autocapture: false,
          session_recording: { maskAllInputs: true, maskTextSelector: '*', blockSelector: 'input, textarea, select' },
          before_send: (event) => sanitizePosthogEvent(event),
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
  enqueue((ph) => ph.capture(eventName, sanitizePosthogEvent({ properties: { ...props } }).properties))
}

export function identifyCandidate(email, traits = {}) {
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : ''
  if (!cleanEmail || !cleanEmail.includes('@')) return
  // Round18: naam/phone PostHog traits mein nahi jayenge (PII minimization);
  // sirf email identity + targetRole (funnel analysis ke liye kaafi).
  const cleanTraits = { email: cleanEmail }
  if (traits.targetRole) cleanTraits.targetRole = String(traits.targetRole).trim().slice(0, 80)
  enqueue((ph) => ph.identify(cleanEmail, cleanTraits))
}
