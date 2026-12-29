// Proposed new module: src/lib/formValidation.js (Team3 patch 01/02/04/05)
// Pure functions, no React. Rule: what the candidate did not fill in stays
// null/'not_answered' — never a fake default like Citizen/1000/6-15.

export const VISA_OPTIONS = [
  'US Citizen / Green Card / GC-EAD',
  'F1 OPT / STEM OPT / CPT',
  'H-1B (Transfer / Cap)',
  'H4 EAD / L2 EAD',
  'Other / Outside US',
  'Prefer not to say',
]

// Applications: a range band + 'Not sure' instead of an exact number.
// If a band is picked, the numeric midpoint goes only with the estimate flag.
// Numbers from the old pipeline (rollback commit 6c5c334, FunnelGridInput
// presets [500, 1000, 2000, 4000, 6000], step 100) — restored 27 Dec 2026
// then lowered a bit on Aditya's say-so (300/600/1200/2500/4000)
// so numbers stay sensible while phase/funnel maths keeps its scale.
// 0 and Not sure kept (no fake default of 1000 like the old form).
// Picked value is an estimate for funnel maths/phase, flagged as such.
export const APPLICATION_BANDS = [
  { id: '0', label: '0 — I have not started applying yet', midpoint: 0 },
  { id: '300', label: 'About 300', midpoint: 300 },
  { id: '600', label: 'About 600', midpoint: 600 },
  { id: '1200', label: 'About 1,200', midpoint: 1200 },
  { id: '2500', label: 'About 2,500', midpoint: 2500 },
  { id: '4000', label: 'About 4,000', midpoint: 4000 },
  { id: 'not_sure', label: 'I do not remember exactly / Not sure', midpoint: null },
]

export function validateVisaStep(value) {
  const visa = value?.visa || ''
  if (!visa) {
    return {
      ok: false,
      error:
        'Please pick your work authorization — or tap "I do not want to say". We will not assume you are a Citizen, so you cannot move ahead if you leave this empty.',
    }
  }
  if (!VISA_OPTIONS.includes(visa)) {
    return { ok: false, error: 'We did not recognize this visa option. Please pick one option from the list, or tap "I do not want to say".' }
  }
  // Location is optional: if not picked, null (Nationwide will not be assumed)
  return { ok: true, visa, location: value?.location || null }
}

const FUNNEL_STAGES = ['recruiterScreens', 'assessments', 'aiInterviews', 'technicalRounds', 'finalRounds', 'offers']

export function validateFunnelStep(value) {
  const v = value || {}
  const band = APPLICATION_BANDS.find((b) => b.id === v.applications90dBand)
  // Phase 6R item 4: a typed number (e.g. 280) alone is a complete
  // answer — never force a quick-select chip after direct input.
  // Typed exact wins over any stale band; a persisted direct
  // applications90d with no band is the same typed answer.
  const exact = (v.applications90dExact !== undefined && v.applications90dExact !== null && v.applications90dExact !== '')
    ? v.applications90dExact
    : (!band ? v.applications90d : undefined)
  if (!band && (exact === undefined || exact === null || exact === '')) {
    return {
      ok: false,
      error:
        'How many jobs did you apply to in the last 90 days? Please pick a range. If you do not remember the exact number, tap "I do not know". We will not assume 1000 for you.',
    }
  }
  const out = { warnings: [] }
  if (band && (exact === undefined || exact === null || exact === '')) {
    out.applications90dBand = band.id
    out.applications90d = band.midpoint // null when not_sure
    out.applications90dIsEstimate = band.id !== '0' && band.id !== 'not_sure'
  } else {
    // Round45: exact true->[1], [500]->500 fake funnel number tha.
    if (typeof exact === 'boolean' || (typeof exact !== 'number' && typeof exact !== 'string') || (typeof exact === 'string' && !/^\d+(\.\d+)?$/.test(exact.trim().replace(/,/g, '')))) {
      return { ok: false, error: 'The applications number must be between 0 and 99,999. Picking a range will be easier.' }
    }
    const n = Number(typeof exact === 'string' ? exact.trim().replace(/,/g, '') : exact)
    if (!Number.isFinite(n) || n < 0 || n > 99999) {
      return { ok: false, error: 'The applications number must be between 0 and 99,999. Picking a range will be easier.' }
    }
    out.applications90d = Math.round(n)
    out.applications90dExact = Math.round(n)
    out.applications90dBand = null
    out.applications90dIsEstimate = false
  }
  for (const stage of FUNNEL_STAGES) {
    const raw = v[stage]
    // Round38: '' coerced to 0 and true to 1 - a fake funnel number the
    // candidate never gave. Empty = not answered (null), boolean = invalid.
    if (raw === undefined || raw === null || raw === 'not_sure' || (typeof raw === 'string' && raw.trim() === '')) {
      out[stage] = null // not answered — do not assume 0
      continue
    }
    if (typeof raw === 'boolean' || (typeof raw !== 'number' && typeof raw !== 'string') || (typeof raw === 'string' && !/^\d+(\.\d+)?$/.test(raw.trim()))) { // Round45 array [7]->7 fake tha
      return { ok: false, error: `The "${stage}" number does not look right (0–9,999). Please fix it or tap "I do not know".` }
    }
    const n = Number(raw)
    if (!Number.isFinite(n) || n < 0 || n > 9999) {
      return { ok: false, error: `The "${stage}" number does not look right (0–9,999). Please fix it or tap "I do not know".` }
    }
    out[stage] = Math.round(n)
  }
  out.joiningStatus = v.joiningStatus || null // do not assume 'No Offer Yet'
  // Soft warning, not a block: screens are more than applications
  if (out.applications90d !== null && out.recruiterScreens !== null && out.recruiterScreens > out.applications90d && out.applications90d > 0) {
    out.warnings.push('Your recruiter screens look higher than your applications — please check the numbers once. You can still move ahead.')
  }
  return { ok: true, value: out }
}

export function validateOutreachStep(value) {
  const outreach = value?.outreach || ''
  const referralsMonth = value?.referralsMonth || ''
  if (!outreach && !referralsMonth) {
    return {
      ok: false,
      error: 'Please pick a range — a rough guess is fine. If you do not remember exactly, tap "I do not know". We will not assume 6–15 for you.',
    }
  }
  return { ok: true, outreach: outreach || null, referralsMonth: referralsMonth || null }
}

// LinkedIn: optional step. Empty passes via Next; wrong format = clear error + example.
// Bare 'in/name' only when the whole string is just that (the old regex also caught 'working in/marketing').
export function checkLinkedIn(raw) {
  // Round74: ['linkedin.com/in/john'] array coercion se ok:true asal
  // profile fake — LinkedIn sirf asal string hi, garbage ok:false.
  if (raw != null && typeof raw !== 'string') return { ok: false, error: 'This does not look like a profile link. Please open your profile and paste the full link from the address bar, like linkedin.com/in/your-name.' }
  const trimmed = String(raw || '').trim()
  if (!trimmed) return { ok: true, skipped: true, normalized: '' }
  const direct = trimmed.match(/^(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/([a-zA-Z0-9_%-]+)\/?(?:[?#].*)?$/i)
  const bare = trimmed.match(/^\/?in\/([a-zA-Z0-9_%-]+)\/?$/i)
  const username = (direct?.[1] || bare?.[1] || '').replace(/[.,;)>\]"']+$/, '')
  if (username) return { ok: true, skipped: false, normalized: `https://www.linkedin.com/in/${username}` }
  let reason = 'This does not look like a profile link.'
  if (/linkedin\.com\/(feed|company|jobs|school|groups)/i.test(trimmed)) {
    reason = 'This is a LinkedIn feed/company page, not your profile.'
  } else if (!trimmed.includes('.') && !trimmed.includes('/')) {
    reason = 'This looks like just a name, not a profile link.'
  } else if (/linkedin\.com\/in\/?$/i.test(trimmed)) {
    reason = 'The link is incomplete — your username is missing after /in/.'
  }
  return {
    ok: false,
    error: `${reason} Please open your profile and paste the full link from the address bar, like linkedin.com/in/your-name.`,
  }
}

// Error = reason + next step. The backend technical string is never shown raw to the user.
const ERROR_MAP = [
  [/invalid user id/i, 'We could not recognize your session. Please refresh the page and verify again with your email — your filled form is saved, you will not have to fill it again.'],
  [/unauthorized|email not verified/i, 'Your email is not verified, so the report cannot be made. Please enter the code sent to your email, then tap Submit.'],
  [/session token invalid|session.*expired|token.*expired/i, 'Your session has ended (for safety). A new code will be sent to your email — as soon as you enter the code, you will continue from where you stopped.'],
  [/failed to process/i, 'Something got stuck on our side. It is not your fault. Please wait one minute and tap Submit again. If it still does not work, refresh the page — your form will stay saved.'],
  [/network error|failed to fetch|unable to connect/i, 'Your internet connection looks stuck. Please check your network and try again — your filled form is saved.'],
  [/timeout|timed out/i, 'The answer took too long to come. Please try again. If your report is being made, you will come back to the loading screen.'],
  [/file too large|payload too large|413/i, 'Your resume file is too big (up to 5MB will work). Please upload a smaller PDF or DOCX.'],
  [/unsupported|invalid file|only pdf/i, 'This file format will not work. Please upload your resume as a PDF or DOCX.'],
]

export function friendlyError(raw, fallback = 'Something got stuck. Please try once again — your filled form is saved, you will not have to fill it again.') {
  // Round74: array message/fallback passthrough candidate ko dikhta tha.
  const msgRaw = typeof raw === 'string' ? raw : raw?.response?.data?.message || raw?.message || ''
  const msg = typeof msgRaw === 'string' ? msgRaw : ''
  const safeFallback = typeof fallback === 'string' && fallback ? fallback : 'Something got stuck. Please try once again — your filled form is saved, you will not have to fill it again.'
  for (const [pattern, text] of ERROR_MAP) {
    if (pattern.test(msg)) return text
  }
  // Never show an unknown technical string raw
  if (/error|exception|undefined|null|stack|sql|mongo|axios/i.test(msg)) return safeFallback
  return msg.trim() || safeFallback
}

// Local copy so frontend never imports backend code for a parse helper.
export function parseRangeOrNumber(val, fallback = 0) {
  if (val === null || val === undefined || val === '') return fallback
  if (typeof val === 'number') return Number.isFinite(val) && val >= 0 ? val : fallback
  if (typeof val !== 'string') return fallback // Round45 [5]/true fake number nahi
  const s = val.trim().toLowerCase()
  if (/^-/.test(s)) return fallback // Round45 "-5" -> 5 fake tha
  if (s.includes('not sure') || s.includes('do not know')) return fallback
  if (/^\d+(?:\.\d+)?e\d+$/.test(s)) return Math.round(Number(s)) // Round45 "1e3" -> 2 tha
  const nums = s.replace(/,/g, '').match(/\d+(\.\d+)?/g)
  if (!nums) return fallback
  const n = nums.map(Number)
  return n.length >= 2 ? Math.round((n[0] + n[1]) / 2) : Math.round(n[0])
}
