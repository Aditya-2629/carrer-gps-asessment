// Proposed new module: src/lib/formValidation.js (Team3 patch 01/02/04/05)
// Pure functions, no React. Rule: jo candidate ne bhara nahi, wo null/'not_answered'
// rehta hai — kabhi Citizen/1000/6-15 jaisa fake default nahi banta.

export const VISA_OPTIONS = [
  'US Citizen / Green Card / GC-EAD',
  'F1 OPT / STEM OPT / CPT',
  'H-1B (Transfer / Cap)',
  'H4 EAD / L2 EAD',
  'Other / Outside US',
  'Prefer not to say',
]

// Applications: exact number ki jagah range band + 'Not sure'.
// Band chuna to numeric midpoint sirf estimate flag ke saath jata hai.
export const APPLICATION_BANDS = [
  { id: '0', label: '0 — abhi apply shuru nahi kiya', midpoint: 0 },
  { id: '1-50', label: '1–50', midpoint: 25 },
  { id: '51-150', label: '51–150', midpoint: 100 },
  { id: '151-300', label: '151–300', midpoint: 225 },
  { id: '301-600', label: '301–600', midpoint: 450 },
  { id: '600+', label: '600 se zyada', midpoint: 750 },
  { id: 'not_sure', label: 'Exact yaad nahi / Not sure', midpoint: null },
]

export function validateVisaStep(value) {
  const visa = value?.visa || ''
  if (!visa) {
    return {
      ok: false,
      error:
        'Apna work authorization chuno — ya "Prefer not to say" dabao. Hum khud se Citizen assume nahi karenge, isliye khaali chhodne par aage nahi badh sakte.',
    }
  }
  if (!VISA_OPTIONS.includes(visa)) {
    return { ok: false, error: 'Ye visa option pehchana nahi gaya. List se ek option chuno, ya "Prefer not to say" dabao.' }
  }
  // Location optional hai: na chuna to null (Nationwide assume nahi hoga)
  return { ok: true, visa, location: value?.location || null }
}

const FUNNEL_STAGES = ['recruiterScreens', 'assessments', 'aiInterviews', 'technicalRounds', 'finalRounds', 'offers']

export function validateFunnelStep(value) {
  const v = value || {}
  const band = APPLICATION_BANDS.find((b) => b.id === v.applications90dBand)
  const exact = v.applications90dExact
  if (!band && (exact === undefined || exact === null || exact === '')) {
    return {
      ok: false,
      error:
        'Pichhle 90 din mein kitni jobs apply ki — ek range chuno, exact number yaad na ho to "Exact yaad nahi" dabao. Hum khud se 1000 assume nahi karenge.',
    }
  }
  const out = { warnings: [] }
  if (band) {
    out.applications90dBand = band.id
    out.applications90d = band.midpoint // null jab not_sure
    out.applications90dIsEstimate = band.id !== '0' && band.id !== 'not_sure'
  } else {
    const n = Number(exact)
    if (!Number.isFinite(n) || n < 0 || n > 99999) {
      return { ok: false, error: 'Applications ka number 0 se 99,999 ke beech hona chahiye. Range chunnna aasan rahega.' }
    }
    out.applications90d = Math.round(n)
    out.applications90dIsEstimate = false
  }
  for (const stage of FUNNEL_STAGES) {
    const raw = v[stage]
    if (raw === undefined || raw === null || raw === 'not_sure') {
      out[stage] = null // not answered — 0 assume nahi
      continue
    }
    const n = Number(raw)
    if (!Number.isFinite(n) || n < 0 || n > 9999) {
      return { ok: false, error: `"${stage}" ka number sahi nahi lag raha (0–9,999). Theek karo ya "Not sure" dabao.` }
    }
    out[stage] = Math.round(n)
  }
  out.joiningStatus = v.joiningStatus || null // 'No Offer Yet' assume nahi
  // Naram warning, rok nahi: screens applications se zyada
  if (out.applications90d !== null && out.recruiterScreens !== null && out.recruiterScreens > out.applications90d && out.applications90d > 0) {
    out.warnings.push('Recruiter screens applications se zyada dikh rahe hain — ek baar numbers check kar lo, phir bhi aage badh sakte ho.')
  }
  return { ok: true, value: out }
}

export function validateOutreachStep(value) {
  const outreach = value?.outreach || ''
  const referralsMonth = value?.referralsMonth || ''
  if (!outreach && !referralsMonth) {
    return {
      ok: false,
      error: 'Ek range chuno — andaaz chalega, exact yaad na ho to "Not sure" dabao. Hum khud se 6–15 assume nahi karenge.',
    }
  }
  return { ok: true, outreach: outreach || null, referralsMonth: referralsMonth || null }
}

// LinkedIn: khaali = skip OK (optional step). Galat format = saaf error + example + skip rasta.
// Bare 'in/name' sirf tab jab poori string wahi ho (purana regex 'working in/marketing' ko bhi pakad leta tha).
export function checkLinkedIn(raw) {
  const trimmed = String(raw || '').trim()
  if (!trimmed) return { ok: true, skipped: true, normalized: '' }
  const direct = trimmed.match(/^(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/([a-zA-Z0-9_%-]+)\/?(?:[?#].*)?$/i)
  const bare = trimmed.match(/^\/?in\/([a-zA-Z0-9_%-]+)\/?$/i)
  const username = (direct?.[1] || bare?.[1] || '').replace(/[.,;)>\]"']+$/, '')
  if (username) return { ok: true, skipped: false, normalized: `https://www.linkedin.com/in/${username}` }
  let wajah = 'Ye profile link nahi lag raha.'
  if (/linkedin\.com\/(feed|company|jobs|school|groups)/i.test(trimmed)) {
    wajah = 'Ye LinkedIn ka feed/company page hai, tumhari profile nahi.'
  } else if (!trimmed.includes('.') && !trimmed.includes('/')) {
    wajah = 'Ye sirf naam lag raha hai, profile link nahi.'
  } else if (/linkedin\.com\/in\/?$/i.test(trimmed)) {
    wajah = 'Link aadha hai — /in/ ke baad tumhara username missing hai.'
  }
  return {
    ok: false,
    error: `${wajah} Apni profile khol ke address bar se pura link paste karo, jaise linkedin.com/in/your-name. LinkedIn nahi hai ya abhi nahi dena? Field khaali chhod ke Next dabao — report phir bhi banegi, bas LinkedIn check nahi hoga.`,
  }
}

// Error = wajah + agla step. Backend ki technical string user ko kabhi raw nahi dikhegi.
const ERROR_MAP = [
  [/invalid user id/i, 'Tumhara session pehchana nahi gaya. Page refresh karke email se dobara verify karo — bhara hua form saved hai, dobara nahi bharna padega.'],
  [/unauthorized|email not verified/i, 'Email verify nahi hua hai, isliye report nahi ban sakti. Email par aaya code daalo, phir Submit dabao.'],
  [/session token invalid|session.*expired|token.*expired/i, 'Session khatm ho gaya hai (suraksha ke liye). Email par naya code bheja jayega — code daalte hi wahi se aage badhoge jahan ruke the.'],
  [/failed to process/i, 'Hamari taraf se kuch atak gaya, tumhari galti nahi hai. Ek minute ruk ke dobara Submit dabao; phir bhi na ho to page refresh karo — form saved rahega.'],
  [/network error|failed to fetch|unable to connect/i, 'Internet connection atak raha hai. Network check karke dobara try karo — bhara hua form saved hai.'],
  [/timeout|timed out/i, 'Jawab aane mein zyada time lag gaya. Dobara try karo; report ban rahi ho to loading screen par wapas aa jaoge.'],
  [/file too large|payload too large|413/i, 'Resume file bahut badi hai (5MB tak chalegi). Chhoti PDF ya DOCX upload karo.'],
  [/unsupported|invalid file|only pdf/i, 'Ye file format nahi chalega. Resume PDF ya DOCX mein upload karo.'],
]

export function friendlyError(raw, fallback = 'Kuch atak gaya. Ek baar dobara try karo — bhara hua form saved hai, dobara nahi bharna padega.') {
  const msg = typeof raw === 'string' ? raw : raw?.response?.data?.message || raw?.message || ''
  for (const [pattern, text] of ERROR_MAP) {
    if (pattern.test(msg)) return text
  }
  // Anjaan technical string raw mat dikhao
  if (/error|exception|undefined|null|stack|sql|mongo|axios/i.test(msg)) return fallback
  return msg.trim() || fallback
}

// Local copy so frontend never imports backend code for a parse helper.
export function parseRangeOrNumber(val, fallback = 0) {
  if (val === null || val === undefined || val === '') return fallback
  if (typeof val === 'number') return Number.isFinite(val) ? val : fallback
  const s = String(val).trim().toLowerCase()
  if (s.includes('not sure') || s.includes('do not know')) return fallback
  const nums = s.replace(/,/g, '').match(/\d+(\.\d+)?/g)
  if (!nums) return fallback
  const n = nums.map(Number)
  return n.length >= 2 ? Math.round((n[0] + n[1]) / 2) : Math.round(n[0])
}
