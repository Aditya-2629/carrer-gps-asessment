import { trackEvent, identifyCandidate } from './posthog'

import { getApiBaseUrl } from './apiBase.js'
const API_BASE = getApiBaseUrl()
const ATTRIBUTION_KEY = 'crafture_attribution'
const VISITOR_ID_KEY = 'crafture_visitor_id'

const _sentFunnelEvents = new Set()
// Circuit breaker (22:40 fix): backend down/frozen ho to analytics
// beacon har 30s usi ko nahi marega. Failure par 5 min suppress.
// Analytics kabhi flow block nahi karta — fire-and-forget hi rahega.
let _analyticsSuppressedUntil = 0
export function __analyticsSuppressedForTest() { return Date.now() < _analyticsSuppressedUntil }

export function trackFunnelEvent(eventName, props = {}) {
  if (typeof window === 'undefined' || !eventName) return
  // Round24: sessionId/visitorId PostHog nahi — sessionId se unauth
  // analytics draft overwrite ho sakta tha, visitorId pehchaan jodta tha.
  trackEvent(eventName, { ...props })
}

export function getVisitorId() {
  if (typeof window === 'undefined') return 'ssr'
  try {
    let id = localStorage.getItem(VISITOR_ID_KEY)
    if (!id) {
      id = `vid_${crypto.randomUUID()}` // Round11: Math.random+timestamp guessable tha
      localStorage.setItem(VISITOR_ID_KEY, id)
    }
    return id
  } catch {
    return `vid_${Date.now()}`
  }
}

export function getAttribution() {
  if (typeof window === 'undefined') {
    return { source: 'direct', medium: '', campaign: '', referrer: '' }
  }
  try {
    const params = new URLSearchParams(window.location.search || '')
    const utmSource = (params.get('utm_source') || '').trim().slice(0, 100)
    const utmMedium = (params.get('utm_medium') || '').trim().slice(0, 100)
    const utmCampaign = (params.get('utm_campaign') || '').trim().slice(0, 128)
    const referrer = (document.referrer || '').trim().split(/[?#]/)[0].replace(/\/report\/[^/]+/g, '/report/:id').slice(0, 256) // Round24 query/hash/report-id strip

    const rawStored = sessionStorage.getItem(ATTRIBUTION_KEY)
    const stored = rawStored ? JSON.parse(rawStored) : null

    if (utmSource || utmMedium || utmCampaign || !stored) {
      const next = {
        source: utmSource || stored?.source || 'direct',
        medium: utmMedium || stored?.medium || '',
        campaign: utmCampaign || stored?.campaign || '',
        referrer: referrer || stored?.referrer || '',
      }
      sessionStorage.setItem(ATTRIBUTION_KEY, JSON.stringify(next))
      return next
    }
    if (stored?.referrer) stored.referrer = String(stored.referrer).split(/[?#]/)[0].replace(/\/report\/[^/]+/g, '/report/:id') // Round24 purana stored bhi saaf
    return stored
  } catch {
    return { source: 'direct', medium: '', campaign: '', referrer: '' }
  }
}

export function getVisitorSessionId() {
  if (typeof window === 'undefined') return 'ssr'
  try {
    let id = sessionStorage.getItem('crafture_visitor_session_id')
    if (!id) {
      id = `vs_${crypto.randomUUID()}` // Round11: analytics session overwrite guess band
      sessionStorage.setItem('crafture_visitor_session_id', id)
    }
    return id
  } catch {
    return `vs_${crypto.randomUUID()}`
  }
}

function getClientDevice() {
  if (typeof window === 'undefined') return 'desktop'
  const w = window.innerWidth
  if (w < 640) return 'mobile'
  if (w < 1024) return 'tablet'
  return 'desktop'
}

/**
 * Non-blocking analytics heartbeat & abandoned lead draft tracker.
 * Uses navigator.sendBeacon when available with fetch(keepalive) fallback.
 */
export function trackAnalytics({ currentPhase, currentStep, currentStepName, currentStepLabel, abandonedDraft, userId } = {}) {
  if (typeof window === 'undefined') return
  if (Date.now() < _analyticsSuppressedUntil) return
  try {
    const attribution = getAttribution()
    const payload = {
      sessionId: getVisitorSessionId(),
      visitorId: getVisitorId(),
      currentPhase,
      currentStep: currentStep !== undefined ? String(currentStep) : undefined,
      currentStepName: currentStepName || undefined,
      currentStepLabel: currentStepLabel || undefined,
      device: getClientDevice(),
      referrer: attribution.referrer || (document.referrer || '').split(/[?#]/)[0].replace(/\/report\/[^/]+/g, '/report/:id'), // Round24
      attribution,
      userId: userId || undefined,
      abandonedDraft: abandonedDraft || undefined,
    }

    if (abandonedDraft?.email) {
      identifyCandidate(abandonedDraft.email, {
        name: abandonedDraft.name,
        phone: abandonedDraft.phone,
        targetRole: abandonedDraft.targetRole,
      })
    }

    // Mirror key funnel events to PostHog when VITE_POSTHOG_KEY is configured
    const phaseLower = String(currentPhase || '').toLowerCase()
    const stepLower = String(currentStep || '').toLowerCase()
    if ((phaseLower === 'landing' || stepLower === 'landing') && !_sentFunnelEvents.has('landing_viewed')) {
      _sentFunnelEvents.add('landing_viewed')
      trackFunnelEvent('landing_viewed')
    }
    if (abandonedDraft?.resumeFilename && !_sentFunnelEvents.has('step1_resume_uploaded')) {
      _sentFunnelEvents.add('step1_resume_uploaded')
      trackFunnelEvent('step1_resume_uploaded') // Round18 resume filename (aksar naam hota hai) PostHog nahi jayega
    }
    if (abandonedDraft?.linkedin && !_sentFunnelEvents.has('step2_linkedin_entered')) {
      _sentFunnelEvents.add('step2_linkedin_entered')
      trackFunnelEvent('step2_linkedin_entered')
    }
    if ((stepLower === 'email' || stepLower === 'otp' || stepLower === 'step3_context') && !_sentFunnelEvents.has('step3_context_submitted')) {
      _sentFunnelEvents.add('step3_context_submitted')
      trackFunnelEvent('step3_context_submitted')
    }
    if ((phaseLower === 'report' || stepLower === 'report') && !_sentFunnelEvents.has('report_viewed')) {
      _sentFunnelEvents.add('report_viewed')
      trackFunnelEvent('report_viewed') // Round18 userId = report-id oracle, PostHog nahi jayega
    }
    const body = JSON.stringify(payload)
    const url = `${API_BASE}/analytics/track`

    // sendBeacon failure ka pata nahi deta, isiliye fetch path use karo
    // taaki circuit breaker failure dekh sake. keepalive tab-close par
    // bhi bhej deta hai. Kabhi await nahi hota — flow block nahi.
    // Round12: session token ho to bhejo — backend userId binding +
    // completed sirf verified token par maanta hai (stats poisoning band).
    let sessionToken = ''
    try { sessionToken = localStorage.getItem('crafture_session_token') || '' } catch (_e) {}
    fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {}),
      },
      body,
      keepalive: true,
    }).then((res) => {
      if (!res.ok) _analyticsSuppressedUntil = Date.now() + 5 * 60 * 1000
    }).catch(() => {
      _analyticsSuppressedUntil = Date.now() + 5 * 60 * 1000
    })
  } catch {
    // Non-blocking analytics must never throw
  }
}
