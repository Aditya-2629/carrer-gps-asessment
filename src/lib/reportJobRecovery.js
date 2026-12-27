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
    if (!parsed?.jobId || Date.now() - (parsed.at || 0) > MAX_AGE_MS) return null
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
    const str = JSON.stringify(clean, Object.keys(clean).sort())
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
    if (Date.now() - (parsed.at || 0) > MAX_AGE_MS) return false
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
  queued: { percent: 5, text: 'Your report is in line. It will start soon.' },
  job_started: { percent: 10, text: 'Starting your report…' },
  resumed: { percent: 10, text: 'Your report is continuing from where it stopped.' },
  preparing: { percent: 15, text: 'Getting your report ready…' },
  market_benchmarking: { percent: 20, text: 'Comparing your resume with 100 real job posts…' },
  agents_running: { percent: 25, text: 'Reading your resume and checking real job posts…' },
  resume_parsing: { percent: 30, text: 'Reading your resume…' },
  linkedin_auditing: { percent: 35, text: 'Checking your LinkedIn profile…' },
  atlas_synthesizing: { percent: 40, text: 'Making your plan…' },
  synthesis_done: { percent: 55, text: 'Resume reading done. Checking job posts…' },
  action_plan_done: { percent: 65, text: 'Your action plan is ready…' },
  full_rewrite_done: { percent: 75, text: 'Your resume pointers are rewritten…' },
  dynamic_diagnosis: { percent: 80, text: 'Finding the main reason behind your result…' },
  dynamic_diagnosis_done: { percent: 82, text: 'Main reason found. Putting your report together…' },
  linkedin_lane_done: { percent: 85, text: 'LinkedIn check done…' },
  composing: { percent: 90, text: 'Putting your report together…' },
  report_ready: { percent: 100, text: 'Your report is ready.' },
}

export function progressForStage(stage, currentPercent = 0) {
  const entry = STAGE_PROGRESS[String(stage || '').toLowerCase()]
  if (!entry) return { percent: currentPercent, text: null }
  // Percent kabhi peeche nahi jayega, aur 100 sirf report_ready par.
  const percent = entry.percent >= 100 && String(stage).toLowerCase() !== 'report_ready'
    ? Math.max(currentPercent, 90)
    : Math.max(currentPercent, entry.percent)
  return { percent: Math.min(100, percent), text: entry.text }
}

/** Transient gateway failure? Retry layak hai, error screen nahi. */
export function isTransientStatus(status) {
  return !status || [408, 429, 500, 502, 503, 504].includes(Number(status))
}
