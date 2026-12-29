/**
 * Report job recovery + sach wala progress (27 Dec 2026 22:40 fix).
 *
 * Pehle: jobId persist nahi hota tha, refresh par begin() save-answers
 * re-upload await karta tha, 502 par completed report kabhi fetch nahi
 * hota tha. Progress fake time math tha (80% plateau ~32s, 95% cap ek
 * agent done par) — stage sach nahi bolta tha.
 *
 * Ab: jobId + answersSaved flag userId-keyed localStorage mein (tab
 * close/reopen par bhi), progress sirf real stage events se, percent
 * jo dikhe woh real stage ho. Candidate text simple English.
 */

const JOB_KEY = (userId) => `craftureReportJob:${userId}`
const ANSWERS_KEY = (userId) => `craftureAnswersSaved:${userId}`
const MAX_AGE_MS = 24 * 60 * 60 * 1000
// Round47: Number(true)=1, Number([3])=3, Number([now])=now — garbage
// queue position/percent/timestamp asal number ban jaata tha ("You are
// number 1 in line" jhooth). Sirf asal number ya saaf numeric string.
const scalarNum = (v) => (typeof v === 'number' && Number.isFinite(v) ? v
  : typeof v === 'string' && /^\d+(\.\d+)?$/.test(v.trim()) ? Number(v.trim()) : NaN)

function storage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    return null
  }
}

export function persistReportJobId(userId, jobId) {
  if (!userId || !jobId) return
  try {
    storage()?.setItem(JOB_KEY(userId), JSON.stringify({ jobId, at: Date.now() }))
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(JOB_KEY(userId), JSON.stringify({ jobId, at: Date.now() }))
    }
  } catch { /* storage full/blocked — poll path still works */ }
}

export function readPersistedReportJobId(userId) {
  if (!userId) return null
  try {
    const raw = storage()?.getItem(JOB_KEY(userId))
      || (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(JOB_KEY(userId)) : null)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    // Round42: future/garbage at par age negative/NaN hoke expiry kabhi
    // lagti hi nahi thi — purana job hamesha resume hota tha. at sirf
    // finite number, 5min se zyada future = expired, jobId sirf string.
    const at = scalarNum(parsed?.at)
    if (!parsed?.jobId || typeof parsed.jobId !== 'string') return null
    if (!Number.isFinite(at) || at > Date.now() + 5 * 60 * 1000) return null
    if (Date.now() - at > MAX_AGE_MS) return null
    return parsed.jobId
  } catch {
    return null
  }
}

export function clearPersistedReportJobId(userId) {
  if (!userId) return
  try {
    storage()?.removeItem(JOB_KEY(userId))
    if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(JOB_KEY(userId))
  } catch { /* ignore */ }
}

/** Answers fingerprint: same answers = resume-first, changed = save again. */
export function answersFingerprint(formData) {
  try {
    const clean = { ...(formData || {}) }
    delete clean.resume
    delete clean.linkedinData
    // Round42: JSON.stringify(clean, sortedKeys) replacer-array nested
    // object ke keys drop kar deta tha — funnel-grid/visa-location jaise
    // nested answers badlo to bhi fingerprint wahi, answersAlreadySaved
    // true, report purane answers par. Ab recursive sorted stringify.
    const stable = (v) => {
      if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`
      if (v && typeof v === 'object') {
        return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`
      }
      return JSON.stringify(v) ?? 'null'
    }
    const str = stable(clean)
    let hash = 0
    for (let i = 0; i < str.length; i += 1) hash = ((hash << 5) - hash + str.charCodeAt(i)) | 0
    return String(hash)
  } catch {
    return ''
  }
}

export function markAnswersSaved(userId, formData) {
  if (!userId) return
  try {
    storage()?.setItem(ANSWERS_KEY(userId), JSON.stringify({
      fingerprint: answersFingerprint(formData), at: Date.now(),
    }))
  } catch { /* ignore */ }
}

export function answersAlreadySaved(userId, formData) {
  if (!userId) return false
  try {
    const raw = storage()?.getItem(ANSWERS_KEY(userId))
    if (!raw) return false
    const parsed = JSON.parse(raw)
    const at = scalarNum(parsed?.at)
    if (!Number.isFinite(at) || at > Date.now() + 5 * 60 * 1000) return false
    if (Date.now() - at > MAX_AGE_MS) return false
    return parsed.fingerprint === answersFingerprint(formData)
  } catch {
    return false
  }
}

/**
 * Real stage -> percent + simple English text. Koi time bonus nahi:
 * percent tabhi badhega jab server sach mein agle stage par jayega.
 */
export const STAGE_PROGRESS = {
  queued: { percent: 5, text: 'Your report is in line.' },
  job_started: { percent: 10, text: 'Starting your report…' },
  resumed: { percent: 10, text: 'Your report is continuing from where it stopped.' },
  preparing: { percent: 15, text: 'Getting your report ready…' },
  pre_llm_assembly: { percent: 18, text: 'Organizing your resume and answers…' },
  market_benchmarking: { percent: 20, text: 'Comparing your resume with up to 100 real job posts…' },
  prompt_build: { percent: 24, text: 'Preparing your personalized review…' },
  agents_running: { percent: 25, text: 'Reading your resume and checking real job posts…' },
  resume_parsing: { percent: 30, text: 'Reading your resume…' },
  linkedin_auditing: { percent: 35, text: 'Checking your LinkedIn profile…' },
  diagnosis: { percent: 38, text: 'Checking where your job search is slowing down…' },
  synthesis: { percent: 45, text: 'Building your report summary…' },
  atlas_synthesizing: { percent: 45, text: 'Making your plan…' },
  synthesis_done: { percent: 55, text: 'Resume reading done. Checking job posts…' },
  action_plan: { percent: 60, text: 'Writing your action plan…' },
  action_plan_done: { percent: 65, text: 'Your action plan is ready…' },
  full_rewrite: { percent: 70, text: 'Rewriting your resume bullets…' },
  full_rewrite_done: { percent: 75, text: 'Your resume pointers are rewritten…' },
  dynamic_diagnosis: { percent: 80, text: 'Finding the main reason behind your result…' },
  dynamic_diagnosis_done: { percent: 82, text: 'Main reason found. Putting your report together…' },
  linkedin_lane_done: { percent: 85, text: 'LinkedIn check done…' },
  assembly: { percent: 88, text: 'Putting your report together…' },
  composing: { percent: 90, text: 'Putting your report together…' },
  report_ready: { percent: 100, text: 'Your report is ready.' },
}

export function progressForStage(stage, currentPercent = 0) {
  // Round42: NaN currentPercent percent ko NaN, 150 ko 150 dikha sakta tha.
  const cp = scalarNum(currentPercent)
  currentPercent = Number.isFinite(cp) ? Math.min(100, Math.max(0, cp)) : 0
  const entry = typeof stage === 'string' ? STAGE_PROGRESS[stage.toLowerCase()] : undefined
  if (!entry) return { percent: currentPercent, text: null }
  // Percent kabhi peeche nahi jayega, aur 100 sirf report_ready par.
  const percent = entry.percent >= 100 && stage.toLowerCase() !== 'report_ready'
    ? Math.max(currentPercent, 90)
    : Math.max(currentPercent, entry.percent)
  return { percent: Math.min(100, percent), text: entry.text }
}

/** Transient gateway failure? Retry layak hai, error screen nahi. */
export function isTransientStatus(status) {
  return !status || [408, 429, 500, 502, 503, 504].includes(scalarNum(status))
}

/** Round8 honest waiting text: position + andaaz wait, jhootha "soon" nahi. */
export function queueWaitText(queuePosition, estimatedWaitSeconds) {
  const rawPos = scalarNum(queuePosition)
  // Round42: 2.5 / 1e21 position candidate ko "number 2.5 / 1e+21 in
  // line" dikha sakta tha — position sirf sane poora number.
  if (!Number.isFinite(rawPos) || rawPos <= 0 || rawPos > 100000) return 'Your report is starting…'
  const pos = Math.ceil(rawPos)
  const eta = scalarNum(estimatedWaitSeconds)
  if (Number.isFinite(eta) && eta > 180 && eta <= 86400) {
    return `You are number ${pos} in line. Yours starts in about ${Math.ceil(eta / 60)} minutes — keep this page open, it will start on its own.`
  }
  return `You are number ${pos} in line — your report starts soon.`
}
