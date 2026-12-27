// Ghost / drop-off lead logic (27 Dec 2026).
//
// Real-data finding: 23 ghost sessions; 22 had a visitorId matching a completed session
// and 17 had an email/LinkedIn/phone matching a User with a report.
// Reason: when the site is opened again after the report, a new sessionId is created,
// the old formData (name/email/phone) from localStorage goes into the draft
// and the step 1 ping creates a "ghost" — the person has already completed
// the form. So a ghost is NOT only an incomplete session; an identity that has
// already reached complete/report will not appear in drop-off.

export const STEP_TITLES = {
  1: 'Upload your resume',
  2: 'LinkedIn link',
  3: 'WhatsApp number',
  4: 'Can you work in the US?',
  5: 'Jobs that fit you well',
  6: 'How you look for jobs',
  7: 'Anyone helping you find a job?',
  8: 'People you write to',
  9: 'Your last 90 days, in numbers',
  10: 'What you have already tried',
  11: 'Your biggest problem right now',
  12: 'Follow-up question',
}

const NAMED_STEPS = {
  landing: { order: 0, label: 'Landing page' },
  step1_resume: { order: 1, label: 'Step 1/11 — Upload your resume' },
  step2_linkedin: { order: 2, label: 'Step 2/11 — LinkedIn link' },
  step3_context: { order: 11, label: 'Step 11/11 — Your biggest problem right now' },
  email: { order: 12, label: 'Email gate (after Step 11/11)' },
  otp: { order: 13, label: 'OTP verification (after Step 11/11)' },
  loading: { order: 14, label: 'Report generating (after OTP)' },
  report: { order: 15, label: 'Report viewed' },
}

/** Monotonic funnel order: landing 0, steps 1-12, email 12, otp 13, loading 14, report 15. */
export function stepOrder(currentStep, currentPhase) {
  const step = String(currentStep ?? '').trim().toLowerCase()
  const phase = String(currentPhase ?? '').trim().toLowerCase()
  if (phase === 'report' || step === 'report') return 15
  if (phase === 'loading' || step === 'loading') return 14
  if (NAMED_STEPS[step]) return NAMED_STEPS[step].order
  const num = parseInt(step, 10)
  if (!Number.isNaN(num) && num >= 1 && num <= 12) return num
  if (phase === 'gate') return 12
  if (phase === 'assessment') return 1
  return 0
}

/** Exact point where the person stopped — this is what shows in admin, not raw "1". */
export function dropOffStepLabel(session = {}) {
  if (session.currentStepLabel) {
    const step = String(session.currentStep ?? '').trim()
    const num = parseInt(step, 10)
    if (!Number.isNaN(num) && num >= 1 && num <= 11) return `Step ${num}/11 — ${session.currentStepLabel}`
    return String(session.currentStepLabel)
  }
  const step = String(session.currentStep ?? '').trim().toLowerCase()
  if (NAMED_STEPS[step]) return NAMED_STEPS[step].label
  const num = parseInt(step, 10)
  if (!Number.isNaN(num) && STEP_TITLES[num]) {
    return num <= 11 ? `Step ${num}/11 — ${STEP_TITLES[num]}` : `Step ${num} — ${STEP_TITLES[num]}`
  }
  const phase = String(session.currentPhase ?? '').trim().toLowerCase()
  if (phase === 'gate') return 'Email / OTP gate (after Step 11/11)'
  if (phase === 'loading') return 'Report generating (after OTP)'
  if (phase === 'report') return 'Report viewed'
  if (phase === 'assessment') return 'Assessment (step not recorded)'
  return 'Unknown step'
}

export const GHOST_LEAD_FILTER = {
  completed: { $ne: true },
  convertedElsewhere: { $ne: true },
  maxStepReached: { $lt: 4 },
  currentPhase: { $ne: 'report' },
  $or: [
    { 'abandonedDraft.name': { $ne: '' } },
    { 'abandonedDraft.email': { $ne: '' } },
    { 'abandonedDraft.phone': { $ne: '' } },
    { 'abandonedDraft.linkedin': { $ne: '' } },
    { 'abandonedDraft.targetRole': { $ne: '' } },
    { 'abandonedDraft.resumeFilename': { $ne: '' } },
  ],
}

const normEmail = (v) => String(v || '').trim().toLowerCase()
const normLinkedin = (v) =>
  String(v || '').trim().toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/\/+$/, '')
const normPhone = (v) => {
  const digits = String(v || '').replace(/\D/g, '')
  return digits.length >= 10 ? digits.slice(-10) : ''
}

function addIdentity(index, { email, linkedin, phone } = {}) {
  const e = normEmail(email)
  const l = normLinkedin(linkedin)
  const p = normPhone(phone)
  if (e) index.emails.add(e)
  if (l) index.linkedins.add(l)
  if (p) index.phones.add(p)
}

/**
 * Converted identity index: completed sessions + users with a report.
 * completedSessions: VisitorSession docs (visitorId, abandonedDraft)
 * reportUsers: User docs that have an aiReport (email, linkedinUrl, phone paths)
 */
export function buildConvertedIndex(completedSessions = [], reportUsers = []) {
  const index = {
    visitorIds: new Set(),
    completedVisitorEmails: new Set(),
    emails: new Set(),
    linkedins: new Set(),
    phones: new Set(),
  }
  for (const s of completedSessions) {
    if (s?.visitorId) index.visitorIds.add(String(s.visitorId))
    const d = s?.abandonedDraft || {}
    addIdentity(index, d)
    const e = normEmail(d.email)
    if (s?.visitorId && e) index.completedVisitorEmails.add(`${s.visitorId}|${e}`)
  }
  for (const u of reportUsers) {
    addIdentity(index, {
      email: u?.email,
      linkedin: u?.linkedinUrl || u?.linkedin,
      phone: u?.phone || u?.whatsapp || u?.answers?.phone || u?.user_answers?.phone,
    })
  }
  return index
}

/** True means this person has already completed — not a ghost. */
export function isConvertedGhost(session = {}, index) {
  if (!index) return false
  if (session.completed === true || session.convertedElsewhere === true) return true
  const d = session.abandonedDraft || {}
  const email = normEmail(d.email)
  const linkedin = normLinkedin(d.linkedin)
  const phone = normPhone(d.phone)
  if (email && index.emails.has(email)) return true
  if (linkedin && index.linkedins.has(linkedin)) return true
  if (phone && index.phones.has(phone)) return true
  // Same browser (visitorId) + same email in a completed session = the same person came again.
  if (session.visitorId && email && index.completedVisitorEmails.has(`${session.visitorId}|${email}`)) return true
  return false
}

export function filterTrueGhosts(sessions = [], index) {
  return sessions.filter((s) => !isConvertedGhost(s, index))
}

/**
 * Bring true ghosts from the DB: candidates first, then remove converted identities.
 * Overview/export/bulk-delete all use this same logic so it stays in one place.
 */
export async function fetchTrueGhosts({ VisitorSession, User, limit = 50 } = {}) {
  const candidateLimit = Math.max(limit * 4, 200)
  const [candidates, completedSessions, reportUsers] = await Promise.all([
    VisitorSession.find(GHOST_LEAD_FILTER)
      .sort({ lastHeartbeatAt: -1 })
      .limit(candidateLimit)
      .lean(),
    VisitorSession.find({ completed: true })
      .select('visitorId abandonedDraft.email abandonedDraft.linkedin abandonedDraft.phone')
      .lean(),
    User.find({ aiReport: { $ne: null } })
      .select('email linkedinUrl answers.phone user_answers.phone')
      .lean(),
  ])
  const index = buildConvertedIndex(completedSessions, reportUsers)
  return filterTrueGhosts(candidates, index).slice(0, limit)
}
