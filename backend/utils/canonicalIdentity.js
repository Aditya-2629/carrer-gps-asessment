/**
 * Phase 6R item 2 — ONE canonical identity for every surface
 * (candidate web pre/post unlock, PDF, admin list/dossier).
 *
 * Rules (Aditya, 29 Dec): what the candidate typed in the
 * questionnaire beats what the resume parser inferred —
 * years of experience and location especially. currentRole is the
 * job they hold today; targetGoal is the job they want; the two
 * never fall back into each other. phoneSkipped means no phone
 * anywhere, even if the resume carries one.
 */
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {})
const text = (v) => {
  if (typeof v === 'string') return v.trim()
  if (v && typeof v === 'object') return text(v.title || v.name || v.value || '')
  return ''
}
const firstText = (...vals) => {
  for (const v of vals) { const t = text(v); if (t) return t }
  return ''
}
/** "3.5", "3.5 yrs", "5 years", 4 -> number; garbage -> null. */
export function parseYears(v) {
  if (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 60) return v
  if (typeof v === 'string') {
    const m = v.trim().match(/^(\d+(?:\.\d+)?)\s*(?:\+?\s*(?:yrs?|years?))?$/i)
    if (m) { const n = Number(m[1]); if (n >= 0 && n <= 60) return n }
  }
  return null
}
const firstYears = (...vals) => {
  for (const v of vals) { const n = parseYears(v); if (n != null) return n }
  return null
}

/**
 * Single canonical unknown-funnel predicate used by deriveFunnelFromAnswers,
 * performLocalPreTriage, dynamic_diagnosis, and sanitizeFinalCandidateReport.
 */
export function isFunnelUnknown(answers = {}) {
  const ans = obj(answers)
  const f90 = obj(ans.funnel90d)
  const isUnknownVal = (v) => v === null || v === undefined || v === '' || v === 'not_sure' || /^i\s+do\s+not\s+know$/i.test(String(v).trim())
  if (f90.applications90dBand === 'not_sure' || ans.applications90dBand === 'not_sure' ||
      f90.applications90d === 'not_sure' || ans.applications90d === 'not_sure') {
    return true
  }
  const fields = [
    f90.applications90d ?? ans.applications90d ?? ans.totalApps90d,
    f90.recruiterScreens ?? ans.recruiterScreens ?? f90.screens ?? ans.screens,
    f90.assessments ?? ans.assessments,
    f90.aiInterviews ?? ans.aiInterviews,
    f90.technicalRounds ?? ans.technicalRounds,
    f90.finalRounds ?? ans.finalRounds,
    f90.offers ?? ans.offers,
  ]
  return fields.every(isUnknownVal)
}

export function resolveCanonicalIdentity({ answers = {}, user = null, resumeJson = {}, report = {} } = {}) {
  const ans = obj(answers)
  const rAns = obj(report.user_answers || report.answers)
  // Live questionnaire answers first, report-stamped copy second —
  // both are user-entered; resume inference only after both.
  const userAns = { ...rAns, ...ans }
  const rj = obj(resumeJson && Object.keys(obj(resumeJson)).length ? resumeJson : report.resume_json)
  const candidate = obj(rj.candidate)
  const contact = obj(rj.contact || candidate.contact)
  const cs = obj(obj(report.resume_agent).candidateSnapshot)
  const exp0 = obj((Array.isArray(rj.experiences) ? rj.experiences : rj.experience || [])[0])

  const phoneSkipped = userAns.phoneSkipped === true ||
    (Object.prototype.hasOwnProperty.call(userAns, 'phone') && !text(userAns.phone))
  const phone = phoneSkipped ? '' : firstText(userAns.phone, candidate.phone, contact.phone)

  const yearsOfExperience = firstYears(
    userAns.yoe, userAns.experienceYears, userAns.yearsOfExperience, userAns.experience,
    cs.yearsOfExperience, cs.yearsExperience,
    rj.totalExperienceYears, candidate.totalExperienceYears, rj.years_of_experience,
    report.experience_years,
  )
  const currentRole = firstText(
    userAns.currentRole, userAns.currentTitle,
    candidate.currentRole, candidate.role, exp0.role, exp0.title, cs.currentRole,
  ) || null
  const targetGoal = firstText(
    userAns.targetRole, userAns.targetGoal, user?.targetRole,
    report.target_role, report.targetRole, cs.targetRole,
    candidate.targetRole, rj.target_role, rj.targetRole,
  ) || null
  const location = firstText(
    userAns.location, userAns.currentLocation,
    cs.location, candidate.location, contact.location, rj.location,
  ) || null
  const name = firstText(userAns.name, userAns.fullName, user?.name, candidate.name, cs.name, rj.name) || null

  return {
    name,
    currentRole,
    targetGoal,
    targetRole: targetGoal,
    location,
    yearsOfExperience,
    yoe: yearsOfExperience,
    phone,
    phoneSkipped,
  }
}

/**
 * Stamp the canonical identity into every alias a surface reads.
 * Clone-safe: nested holders are shallow-cloned, stored doc untouched.
 * Returns the (possibly new) report object.
 */
export function stampCanonicalIdentity(report, opts = {}) {
  if (!report || typeof report !== 'object' || Array.isArray(report)) return report
  const identity = resolveCanonicalIdentity({ ...opts, report })
  const out = { ...report, canonicalIdentity: identity }
  if (identity.targetGoal) { out.target_role = identity.targetGoal; out.targetRole = identity.targetGoal }
  if (identity.yearsOfExperience != null) out.experience_years = identity.yearsOfExperience

  const ra = obj(report.resume_agent)
  if (Object.keys(ra).length || identity.name) {
    out.resume_agent = {
      ...ra,
      candidateSnapshot: {
        ...obj(ra.candidateSnapshot),
        ...(identity.name ? { name: identity.name } : {}),
        currentRole: identity.currentRole,
        targetRole: identity.targetGoal,
        location: identity.location,
        yearsOfExperience: identity.yearsOfExperience,
        yearsExperience: identity.yearsOfExperience,
      },
    }
  }
  // user_answers is what FE identity resolvers read first — normalize
  // it to the same truth so pre/post unlock cannot diverge.
  const ua = obj(report.user_answers || report.answers)
  out.user_answers = {
    ...ua,
    ...(identity.currentRole ? { currentRole: identity.currentRole } : {}),
    ...(identity.targetGoal ? { targetRole: identity.targetGoal } : {}),
    ...(identity.location ? { location: identity.location } : {}),
    ...(identity.yearsOfExperience != null
      ? { yoe: identity.yearsOfExperience, experienceYears: identity.yearsOfExperience } : {}),
    phone: identity.phone,
    phoneSkipped: identity.phoneSkipped,
  }
  return out
}
