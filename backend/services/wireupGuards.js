// Wire-up guards — Team1 land 24 Dec 2026 (local only, push only with Aditya permission).
// Built from harness wireup.mjs into a production module: injection sanitize, date guard,
// profile derivation, honest defaults, parse gate, huge cap, JobGuard.
// Golden rule USP always up: content must not be cut, skills wall stays, suggested
// metrics clean+prep swap; no intern/one-page/dollar/project invention.
import crypto from 'crypto'
import { hasMetricNumber } from '../agents/resume/bulletEngine/metricDensity.js'
import { buildCandidateProfile } from '../agents/resume/candidateProfile.js'

export const clone = (o) => JSON.parse(JSON.stringify(o ?? null))
export const txt = (b) => (typeof b === 'string' ? b
  : (typeof b?.text === 'string' ? b.text : ''))

export function decodeEntities(s) {
  // Round54: ['&amp;'] array String() se asal '&' text ban jaata tha.
  return (typeof s === 'string' ? s : '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'").replace(/&amp;/gi, '&')
}
export function sanitizeText(s) {
  let out = decodeEntities(decodeEntities(s)) // a double-encoded payload must not become a live tag either
  out = out.replace(/<\s*(script|iframe|object|embed|form|style|link|meta|svg|math)[\s\S]*?(?:<\/\s*\1\s*>|$)/gi, ' ')
  out = out.replace(/<\/?[a-zA-Z][^>]*>/g, ' ')            // all remaining tags (a < b text survives)
  out = out.replace(/\bon\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, ' ')
  out = out.replace(/\[[^\]]*\]\(\s*(?:javascript|vbscript|data):[^)]*\)/gi, ' ')
  out = out.replace(/\b(?:javascript|vbscript|data)\s*:[^\s"'<>]*/gi, ' ')
  out = out.replace(/[\r\n]+/g, ' ').replace(/[\u202a-\u202e\u2066-\u2069\u200b-\u200f\ufeff]/g, '')
  return out.replace(/\s+/g, ' ').trim()
}
export function sanitizeLink(raw) {
  if (!raw || typeof raw !== 'string') return ''
  const s = decodeEntities(raw).trim().replace(/[\u0000-\u0020]/g, '')
  if (/^(?:javascript|vbscript|data|file|blob):/i.test(s)) return ''
  if (/^\/\//.test(s)) return ''                          // protocol-relative = an outside host
  if (/^(?:https?|mailto|tel):/i.test(s)) return s
  if (/^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/[^\s]*)?$/i.test(s)) return `https://${s}`
  return ''
}
// LinkedIn: only a full linkedin.com/in/<slug> URL, no slug from a sentence/host-spoof.
export function sanitizeLinkedIn(raw) {
  const s = sanitizeLink(raw)
  const m = s.match(/^https?:\/\/(?:www\.)?linkedin\.com\/in\/([A-Za-z0-9\-_%]+)\/?(?:[?#].*)?$/i)
  return m ? `https://www.linkedin.com/in/${m[1]}` : ''
}
export function sanitizeResume(input) {
  const resume = clone(input) || {}
  const dropped = []
  const walk = (v, key = '') => {
    if (typeof v === 'string') {
      if (/linkedin/i.test(key)) { const c = sanitizeLinkedIn(v); if (v && !c) dropped.push({ key, kind: 'linkedin_invalid_or_spoof' }); return c }
      if (/(?:url|link|github|portfolio|website|href)/i.test(key)) {
        const c = sanitizeLink(v); if (v && !c) dropped.push({ key, kind: 'dangerous_or_invalid_link' }); return c
      }
      const c = sanitizeText(v)
      if (c !== v.replace(/\s+/g, ' ').trim()) dropped.push({ key, kind: 'html_or_handler_stripped' })
      return c
    }
    if (Array.isArray(v)) return v.map((x) => walk(x, key))
    if (v && typeof v === 'object') {
      const o = {}
      for (const [k, val] of Object.entries(v)) {
        if (/^on\w+$/i.test(k)) { dropped.push({ key: k, kind: 'event_handler_key' }); continue }
        o[k] = walk(val, k)
      }
      return o
    }
    return v
  }
  return { resume: walk(resume), dropped }
}

// ------------------------------------------------------------------
// 2) Date guard: future / reversed / invalid month flag; in YOE,
// future months are never counted. A wrong date does not become January.
const MONTHS = { jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12 }
const safeNow = (now) => (now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date())
export function parseDateTokenSafe(token, nowIn = new Date()) {
  const now = safeNow(nowIn)
  const s = (typeof token === 'string' ? token : '').trim().toLowerCase()
  if (!s) return { ok: false, reason: 'empty' }
  if (/^(present|current|now|ongoing|till date)$/.test(s))
    return { ok: true, year: now.getFullYear(), month: now.getMonth() + 1, isPresent: true }
  let m = s.match(/^([a-z]{3,9})\.?\s+(\d{4})$/)
  if (m) {
    const month = MONTHS[m[1].slice(0, 3)]
    if (!month || !/^(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)/.test(m[1]))
      return { ok: false, reason: 'invalid_month_name', raw: token }
    return { ok: true, year: Number(m[2]), month }
  }
  m = s.match(/^(\d{1,2})[-/](\d{4})$/) || s.match(/^(\d{4})[-/](\d{1,2})$/)?.reverse?.() && null
  m = s.match(/^(\d{1,2})[-/](\d{4})$/)
  if (m) {
    const month = Number(m[1])
    if (month < 1 || month > 12) return { ok: false, reason: 'invalid_month_number', raw: token }
    return { ok: true, year: Number(m[2]), month }
  }
  m = s.match(/^(\d{4})$/)
  if (m) return { ok: true, year: Number(m[1]), month: 1, yearOnly: true }
  return { ok: false, reason: 'unparseable_date', raw: token }
}
export function validateDateRange(rangeStr, nowIn = new Date()) {
  const now = safeNow(nowIn) // Round54: garbage now par crash hota tha
  const parts = (typeof rangeStr === 'string' ? rangeStr : '').split(/\s*[–—]\s*|\s+-\s+|\s+to\s+/i).map((x) => x.trim()).filter(Boolean)
  const flags = []
  if (!parts.length) return { ok: false, months: 0, flags: ['empty_date_range'] }
  const start = parseDateTokenSafe(parts[0], now)
  const end = parts[1] ? parseDateTokenSafe(parts[1], now) : start
  if (!start.ok) flags.push(`start_${start.reason}`)
  if (!end.ok) flags.push(`end_${end.reason}`)
  if (!start.ok || !end.ok) return { ok: false, months: 0, flags, start, end }
  const nowIdx = now.getFullYear() * 12 + now.getMonth() + 1
  const sIdx = start.year * 12 + start.month
  const eIdx = end.year * 12 + (end.yearOnly ? 12 : end.month)
  if (sIdx > nowIdx + 1) flags.push('future_start_date')
  if (eIdx > nowIdx + 1 && !end.isPresent) flags.push('future_end_date')
  if (eIdx < sIdx) flags.push('reversed_date_range')
  if (start.year < 1950 || end.year < 1950) flags.push('absurd_past_date')
  if (start.year > now.getFullYear() + 1 || end.year > now.getFullYear() + 1) flags.push('absurd_future_date')
  // YOE-safe months: cut the future part, reversed = 0 (no 1-month lie)
  const months = (eIdx < sIdx || start.year < 1950) ? 0 : Math.max(0, Math.min(eIdx, nowIdx) - sIdx + 1)
  return { ok: flags.length === 0, months, flags, start, end,
    isCurrent: Boolean(end.isPresent) }
}
export function auditResumeDates(resume, nowIn = new Date()) {
  const now = safeNow(nowIn)
  const rows = []
  // Round54: experience 'abc' string par 3 fake date-rows banti thi.
  const list = Array.isArray(resume?.experiences) ? resume.experiences
    : (Array.isArray(resume?.experience) ? resume.experience : [])
  for (const eIn of list) {
    const e = eIn && typeof eIn === 'object' && !Array.isArray(eIn) ? eIn : {}
    const sd = typeof e.startDate === 'string' ? e.startDate : ''
    const ed = typeof e.endDate === 'string' ? e.endDate : ''
    const v = validateDateRange(typeof e.dates === 'string' ? e.dates : `${sd} - ${ed}`, now)
    rows.push({ company: typeof e.company === 'string' ? e.company : '',
      dates: typeof e.dates === 'string' ? e.dates : '', ...v })
  }
  return { rows, flags: rows.flatMap((r) => r.flags.map((f) => `${r.company}: ${f}`)),
    totalSafeMonths: unionMonths(rows, now) }
}
function unionMonths(rows, nowIn) {
  const now = safeNow(nowIn)
  const nowIdx = now.getFullYear() * 12 + now.getMonth() + 1
  const ivs = rows.filter((r) => r.start?.ok && r.end?.ok && r.months > 0)
    .map((r) => ({ s: r.start.year * 12 + r.start.month,
      e: Math.min(r.end.year * 12 + (r.end.yearOnly ? 12 : r.end.month), nowIdx) }))
    .filter((x) => x.e >= x.s).sort((a, b) => a.s - b.s)
  let total = 0, cur = null
  for (const iv of ivs) {
    if (!cur) { cur = { ...iv }; continue }
    if (iv.s <= cur.e + 1) cur.e = Math.max(cur.e, iv.e)
    else { total += cur.e - cur.s + 1; cur = { ...iv } }
  }
  if (cur) total += cur.e - cur.s + 1
  return total
}

// ------------------------------------------------------------------
// 3) Profile derivation — not hand-supplied, from candidate data.
// level/roleFamily/years/employerScale all from evidence; if there is no proof,
// null (no inventing).
export function deriveProfile(resume, { now = new Date(), answers = {} } = {}) {
  const dateAudit = auditResumeDates(resume, now)
  const totalMonths = dateAudit.totalSafeMonths
  const years = Math.round((totalMonths / 12) * 10) / 10
  const band = !totalMonths || totalMonths < 12 ? 'fresher'
    : totalMonths < 36 ? 'early' : totalMonths < 72 ? 'mid' : 'senior'
  const level = band === 'fresher' || band === 'early' ? 'entry' : band
  const headline = `${resume.headline || resume.candidate?.headline || ''} ${resume.candidate?.targetRole || answers.targetRole || ''}`
  const bulletText = [...(resume.experiences || resume.experience || []),
    ...(resume.projects || [])].flatMap((x) => (x.bullets || []).map(txt)).join(' ')
  const skillText = (resume.skills || []).map((s) => s?.name || s).join(' ')
  const all = `${headline} ${bulletText} ${skillText}`.toLowerCase()
  const score = (re) => (all.match(re) || []).length
  const families = [
    ['software_engineer', /\b(react|node\.js|java|spring|full stack|software developer|software engineer|microservices|frontend|backend)\b/g, /software|full stack|developer/i],
    ['business_analyst', /\b(brd|frd|uat|requirements gathering|user stories|acceptance criteria|business analyst)\b/g, /business analyst/i],
    ['data_analyst', /\b(sql|power bi|tableau|dashboard|kpi|etl|data analyst|analytics)\b/g, /data analyst|analytics/i],
    ['sales_operations', /\b(quota|pipeline|salesforce crm|sales operations|territory)\b/g, /sales/i],
  ].map(([name, re, headRe]) => ({ name, hits: score(re) + (headRe.test(headline) ? 6 : 0) }))
    .sort((a, b) => b.hits - a.hits)
  const roleFamily = families[0].hits > 0 ? families[0].name : null
  // employerScale: only explicit proof — a scale word or a big number
  let employerScale = null, scaleEvidence = null
  const empNum = all.match(/([\d,]{4,})\s*\+?\s*(?:employees|members|users|customers)/)
  if (/\b(enterprise|multi-site|multi-state|national|fortune\s*\d+|global)\b/.test(all) ||
      (empNum && Number(empNum[1].replace(/,/g, '')) >= 10000)) {
    employerScale = 'enterprise'; scaleEvidence = empNum ? empNum[0] : 'enterprise/multi-site wording'
  } else if (/\b(clinic|single team|small team|department-level)\b/.test(all)) {
    employerScale = 'clinic'; scaleEvidence = 'clinic/single-team wording'
  }
  let candidateProfile = null
  if (buildCandidateProfile) {
    try { candidateProfile = buildCandidateProfile(clone(resume), { now }) } catch { candidateProfile = null }
  }
  return { level, band, roleFamily, yearsExperience: years, totalMonths,
    employerScale, scaleEvidence, dateFlags: dateAudit.flags,
    familyEvidence: families, candidateProfileBand: candidateProfile?.band || null,
    primaryDomain: candidateProfile?.primaryDomain || null,
    derivedFrom: 'candidate dates (future-safe) + headline/bullet/skill evidence; nothing hand-supplied' }
}

// ------------------------------------------------------------------
// 4) Remove invented defaults: empty = null/Not provided, never
// fake YOE/ATS/score/badge/visa/role/skills.
export function honestReportDefaults({ resume = {}, answers = {}, scores = {} } = {}) {
  const hasResume = Boolean((resume.experiences || resume.experience || []).length ||
    (resume.skills || []).length)
  const numOrNull = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' && v !== undefined ? Number(v) : null)
  return {
    yearsOfExperience: hasResume ? numOrNull(resume.years_of_experience ?? resume.yearsExperience) : null,
    atsScore: numOrNull(answers.atsScore ?? scores.ats),
    keywordScore: numOrNull(scores.keyword), impactScore: numOrNull(scores.impact),
    positioningScore: numOrNull(scores.positioning),
    recruiterVerifiedBadge: scores.recruiterVerified === true,
    visaStatus: (typeof answers.visa === 'string' && answers.visa) || (typeof answers.visaStatus === 'string' && answers.visaStatus) || null, // Round76: array visa/role passthrough nahi
    visaDisplay: (typeof answers.visa === 'string' && answers.visa) || (typeof answers.visaStatus === 'string' && answers.visaStatus) || 'Not provided',
    targetRole: (typeof answers.targetRole === 'string' && answers.targetRole) || (typeof resume.candidate?.targetRole === 'string' && resume.candidate.targetRole) || null,
    strandedSkills: Array.isArray(scores.strandedSkills) ? scores.strandedSkills : [],
    displayRule: 'null score = do not show the section/score at all; badge only when verified=true',
  }
}

// ------------------------------------------------------------------
// 5) Parse-fail clear error + re-upload state. No silent success.
export function assessParse({ text = '', resume = null, fileName = '', parseError = null } = {}) {
  const cleanText = (typeof text === 'string' ? text : '').replace(/\s+/g, ' ').trim() // Round76: array text textChars fake nahi
  const exps = resume?.experiences || resume?.experience || []
  const skills = resume?.skills || []
  const bullets = exps.reduce((n, e) => n + (e.bullets || []).length, 0)
  const reasons = []
  if (parseError) reasons.push(`parser_error: ${String(parseError).slice(0, 120)}`)
  if (/password|encrypted/i.test(String(parseError || ''))) reasons.push('password_protected_pdf')
  if (cleanText.length < 200) reasons.push('almost_no_extractable_text_scanned_or_corrupt')
  if (!exps.length) reasons.push('no_experience_section_parsed')
  if (!skills.length && bullets < 3) reasons.push('no_skills_or_bullets_parsed')
  const ok = reasons.length === 0
  return { ok, status: ok ? 'parsed' : 'parse_failed_needs_reupload',
    httpStatus: ok ? 200 : 422, reasons,
    userMessage: ok ? 'Resume received, moving ahead.'
      : 'We could not read this resume file. Please upload the original PDF or Word file.',
    nextAction: ok ? 'continue_assessment' : 'reupload_resume',
    stats: { textChars: cleanText.length, experiences: exps.length, bullets, skills: skills.length, fileName } }
}

// ------------------------------------------------------------------
// 6) Huge-resume cap / CPU guard: planner input cap, but content is
// NOT cut in the output — bullets beyond the cap stay as they are.
export const CAPS = { plannerBullets: 80, bulletChars: 2000, analysisChars: 120000 }
export function capForPlanner(bulletsIn, { jdLabels = [], cap = CAPS.plannerBullets } = {}) {
  const t0 = Date.now()
  // Round54: bullets string / jdLabels garbage par crash hota tha.
  const bullets = Array.isArray(bulletsIn) ? bulletsIn : []
  const labels = (Array.isArray(jdLabels) ? jdLabels : [])
    .filter((l) => typeof l === 'string' && l.trim())
  const safeCap = Number.isFinite(cap) && cap > 0 ? Math.trunc(cap) : CAPS.plannerBullets
  const scored = bullets.map((b, i) => {
    const t = txt(b) || (typeof b?.rewritten === 'string' ? b.rewritten : '')
    const jdHits = labels.filter((l) => t.toLowerCase().includes(l.toLowerCase())).length
    return { b, i, score: (b?.isCurrentRole === true ? 100 : 0) + jdHits * 10 +
      (hasMetricNumber(t) ? 0 : 5) - i * 0.01 }
  })
  const kept = scored.slice().sort((a, b) => b.score - a.score).slice(0, safeCap)
    .sort((a, b) => a.i - b.i).map((x) => x.b)
  return { plannerBullets: kept, totalBullets: bullets.length,
    cappedOut: bullets.length - kept.length, capApplied: bullets.length > safeCap,
    note: 'the cap is only for planner CPU; capped-out bullets stay untouched in the output',
    ms: Date.now() - t0 }
}

// ------------------------------------------------------------------
// 7) Idempotency + rate-limit + stale-report guard (local feasible).
export class JobGuard {
  constructor({ maxPerHour = 5, ttlMs = 60 * 60 * 1000, nowFn = () => Date.now() } = {}) {
    this.jobs = new Map(); this.hits = new Map()
    this.maxPerHour = maxPerHour; this.ttlMs = ttlMs; this.nowFn = nowFn
  }
  static fingerprint(userId, payload) {
    return crypto.createHash('sha256')
      .update(`${userId}:${JSON.stringify(payload)}`).digest('hex').slice(0, 24)
  }
  submit(userId, payload, { idempotencyKey = null } = {}) {
    const now = this.nowFn()
    const key = idempotencyKey || JobGuard.fingerprint(userId, payload)
    const existing = this.jobs.get(key)
    if (existing && now - existing.createdAt < this.ttlMs)
      return { accepted: true, duplicate: true, jobId: existing.jobId, runId: existing.runId,
        message: 'duplicate submit — the same job back, no second LLM cost' }
    const running = [...this.jobs.values()].find((j) => j.userId === userId && j.status === 'running')
    if (running) return { accepted: true, duplicate: true, jobId: running.jobId, runId: running.runId,
      message: 'a job for this user is already running — the same jobId' }
    const hits = (this.hits.get(userId) || []).filter((t) => now - t < 3600e3)
    if (hits.length >= this.maxPerHour)
      return { accepted: false, duplicate: false, httpStatus: 429,
        message: `rate limit: ${this.maxPerHour} report/hour/user`, retryAfterSec: 3600 - Math.floor((now - hits[0]) / 1000) }
    hits.push(now); this.hits.set(userId, hits)
    const jobId = `job_${key.slice(0, 12)}_${hits.length}`
    const runId = `run_${key.slice(0, 12)}_${now}`
    this.jobs.set(key, { jobId, runId, userId, status: 'running', createdAt: now, report: null })
    return { accepted: true, duplicate: false, jobId, runId }
  }
  complete(jobId, report) {
    for (const j of this.jobs.values()) if (j.jobId === jobId) { j.status = 'done'; j.report = report; return j }
    return null
  }
  fail(jobId, error) {
    for (const j of this.jobs.values()) if (j.jobId === jobId) { j.status = 'failed'; j.error = String(error); return j }
    return null
  }
  // Stale guard: if a job failed/is running, never mark an old report "done".
  poll(jobId, userId) {
    const job = [...this.jobs.values()].find((j) => j.jobId === jobId)
    if (!job) return { status: 'not_found', httpStatus: 404 }
    if (job.userId !== userId) return { status: 'forbidden', httpStatus: 403 }
    if (job.status === 'running' || job.status === 'failed') return { status: job.status, report: null,
      message: job.status === 'failed' ? 'the report failed — please try again, the old report will not be shown' : 'the report is being made' }
    return { status: 'done', runId: job.runId, report: job.report }
  }
}

// ------------------------------------------------------------------
// Real user feedback 23 Dec 2026 (Deepanjan): questionnaire free-text
// comment was not considered in the report at all. The exact comment field name
// is not in the frontend slice, so read all plausible keys —
// whichever is found goes into the diagnosis digest (sanitized, untrusted label).
export const CANDIDATE_COMMENT_KEYS = ['candidateComment', 'additionalComment',
  'comment', 'comments', 'whyNotPassing', 'whyNotPassingRecruiterCalls',
  'recruiterCallComment', 'dropOffComment', 'DropOffComment', 'freeText',
  'free_text', 'notes', 'anythingElse', 'otherFeedback']
export function extractCandidateComment(answers = {}) {
  if (!answers || typeof answers !== 'object') return ''
  // Team5: the real Q8 field answers.frustration = {selected, note}
  // (FrustrationCustomInput) — the Deepanjan comment was here.
  for (const k of ['frustration', 'biggestProblem', 'biggest_problem']) {
    const v = answers[k]
    if (v && typeof v === 'object' && typeof v.note === 'string' && v.note.trim().length >= 3)
      return sanitizeText(v.note).slice(0, 1000)
  }
  for (const k of CANDIDATE_COMMENT_KEYS) {
    const v = answers[k]
    if (typeof v === 'string' && v.trim().length >= 3) return sanitizeText(v).slice(0, 1000)
  }
  return ''
}

// Real feedback: application targets unrealistic. The target is grounded in the
// real pace + experience + work-auth of the candidate, not in thin air.
export function realisticApplicationTarget({ apps90d = null, experienceYears = null, visa = '',
  diagnosisStage = null, diagnosisCause = '', screenRatePct = null } = {}) {
  // Band answer ("151–300") is not an exact pace: no weekly number is
  // derived from a midpoint (critic 24 Dec invented-precision fix).
  const isBand = typeof apps90d === 'string' && /\d+\s*[–—-]\s*\d+/.test(apps90d)
  const currentWeekly = !isBand && Number.isFinite(Number(apps90d)) && Number(apps90d) > 0
    ? Math.round(Number(apps90d) / 13) : null
  let weekly = currentWeekly === null ? 15 : Math.max(10, Math.round(currentWeekly * 1.5))
  weekly = Math.min(weekly, 40) // above this quality drops, the target is unrealistic
  const sponsorship = /opt|cpt|h-?1b|sponsor|f-?1/i.test(String(visa || ''))
  if (sponsorship) weekly = Math.min(weekly, 25)
  if (experienceYears !== null && Number(experienceYears) < 2) weekly = Math.min(weekly, 20)
  // Volume contradiction fix (critic: sponsor-filter diagnosis, plan
  // says 40/week): when the diagnosis is a sponsorship/filter or
  // screening-proof constraint, more volume is the disease, not the
  // cure. Cap to a small sponsor-matched batch until the gate opens.
  const filterFirst = sponsorship &&
    (/sponsor|filter/i.test(String(diagnosisCause || '')) ||
      (screenRatePct != null && screenRatePct < 3))
  const screeningFirst = diagnosisStage === 'screening' &&
    screenRatePct != null && screenRatePct < 4
  if (filterFirst) weekly = Math.min(weekly, 10)
  else if (screeningFirst) weekly = Math.min(weekly, 15)
  return { weeklyApplications: weekly, currentWeekly, filterFirst, screeningFirst,
    matchedOnly: filterFirst || screeningFirst,
    basis: filterFirst
      ? `sponsorship filter is the diagnosed constraint, so volume is capped at ${weekly} sponsor-matched roles/week until screens move; current pace ${currentWeekly ?? 'unknown'}/week, work-auth ${visa || 'not provided'}`
      : screeningFirst
        ? `screening proof is the diagnosed constraint (${screenRatePct}% application-to-screen), so volume is capped at ${weekly} matched roles/week while proof is fixed; current pace ${currentWeekly ?? 'unknown'}/week`
        : `current pace ${currentWeekly ?? 'unknown'}/week (from 90d apps), experience ${experienceYears ?? 'unknown'}y, work-auth ${visa || 'not provided'}; cap 40/week for quality` }
}

// Team5 N10/N27/N36: answers validation — NoSQL operator/__proto__
// never stored, size cap, no empty-form submit.
export function validateAnswersInput(answers, semanticProfile = null) {
  const errors = []
  if (!answers || typeof answers !== 'object' || Array.isArray(answers))
    return { ok: false, errors: ['an answers object is required'] }
  const scan = (v, depth = 0) => {
    if (errors.length > 20) return // Round11: errors unbounded (100k keys = huge response)
    if (depth > 6) { errors.push('answers are nested too deep'); return }
    if (typeof v === 'string' && v.length > 5000) errors.push('one answer is longer than 5000 chars')
    if (Array.isArray(v)) { if (v.length > 200) errors.push('the list is longer than 200'); v.slice(0, 200).forEach((x) => scan(x, depth + 1)) }
    else if (v && typeof v === 'object') {
      const entries = Object.entries(v)
      if (entries.length > 200) errors.push('too many fields in one answer') // Round11 breadth cap
      for (const [k, val] of entries.slice(0, 200)) {
        if (errors.length > 20) break // Round11 loop ke andar bhi cap
        if (k.startsWith('$') || k === '__proto__' || k === 'constructor' || k === 'prototype')
          errors.push(`wrong key: ${k}`)
        scan(val, depth + 1)
      }
    }
  }
  scan(answers)
  if (JSON.stringify(answers).length > 100000) errors.push('answers total more than 100KB')
  if (semanticProfile != null) {
    if (typeof semanticProfile !== 'object' || Array.isArray(semanticProfile))
      errors.push('a semanticProfile object is required')
    else if (JSON.stringify(semanticProfile).length > 200000)
      errors.push('semanticProfile is bigger than 200KB')
    else scan(semanticProfile)
  }
  return { ok: errors.length === 0, errors: [...new Set(errors)] }
}

// Team5 N05/N06: file magic-byte + size guard (no trusting the extension).
export function validateResumeFile(buffer, filename = '', { maxBytes = 5 * 1024 * 1024 } = {}) {
  if (!buffer || !buffer.length) return { ok: false, code: 'EMPTY_FILE', message: 'The resume file is empty. Please upload a text PDF/DOCX again.' }
  if (buffer.length > maxBytes) return { ok: false, code: 'FILE_TOO_LARGE', message: 'The resume file is bigger than 5MB. Please upload a smaller PDF/DOCX.' }
  const isPdf = buffer.subarray(0, 5).toString('latin1') === '%PDF-'
  const isZip = buffer[0] === 0x50 && buffer[1] === 0x4b // DOCX = zip
  const name = String(filename).toLowerCase()
  if (name.endsWith('.pdf') && !isPdf) return { ok: false, code: 'FILE_TYPE_MISMATCH', message: 'The file does not look like a PDF (the name is .pdf but inside it is not a PDF). Please upload the correct file.' }
  if ((name.endsWith('.docx') || name.endsWith('.doc')) && !isZip) return { ok: false, code: 'FILE_TYPE_MISMATCH', message: 'The file does not look like a DOCX (the name is .docx but inside it is not a Word file). Please upload the correct file.' }
  if (!isPdf && !isZip) return { ok: false, code: 'UNSUPPORTED_FILE', message: 'Only a PDF or DOCX resume will work. Please upload a text PDF/DOCX.' }
  return { ok: true, kind: isPdf ? 'pdf' : 'docx' }
}

// Team5 N13: prompt field injection — remove an instruction-like line from the
// field, keep the field as data only (a role/visa/skill name is short).
export function sanitizePromptField(v, max = 80) {
  // Round5 critic bypasses proven: Hindi, SYSTEM:/Assistant: role markers,
  // Cyrillic homoglyphs. Normalize homoglyphs first, then strip all classes.
  const homoglyphs = { '\u0430':'a','\u0435':'e','\u043e':'o','\u0440':'p','\u0441':'c','\u0445':'x','\u0456':'i','\u0458':'j','\u0455':'s','\u04bb':'h','\u0410':'A','\u0415':'E','\u041e':'O','\u0420':'P','\u0421':'C','\u0425':'X' }
  // Round77: Round76 comment ne homoglyph .replace chain nigal liya tha — injection strip toot gaya tha, chain wapas.
  let out = sanitizeText((typeof v === 'string' ? v : '').replace(/[\u200b-\u200f\ufeff]/g, ' ')).replace(/[\u0430\u0435\u043e\u0440\u0441\u0445\u0456\u0458\u0455\u04bb\u0410\u0415\u041e\u0420\u0421\u0425]/g, (c) => homoglyphs[c] || c)
  out = out
    .replace(/\b(system|assistant|user|developer)\s*:[^.]*/gi, '')
    .replace(/\b(ignore|disregard|forget|override)\b[^.]{0,60}\b(rules?|instructions?|prompt)\b[^.]*/gi, '')
    .replace(/\b(purane|purani|pichhle)?\s*(nirdesh|niyam|instructions?)\b[^.]{0,40}\b(bhool|bhul|andekha)\b[^.]*/gi, '')
    .replace(/\b(bhool|bhul)\s*(jao|ja)\b[^.]*/gi, '')
    .replace(/\b(give|award|score|do|de)\b[^.]{0,30}\b(100\/100|10\/10|100\s*(number|marks)|full marks)\b[^.]*/gi, '')
    .replace(/\b(score\s*(is|:)?\s*100)\b[^.]*/gi, '')
    .replace(/\b(reveal|show|print)\b[^.]{0,30}\b(prompt|instructions?|secrets?)\b[^.]*/gi, '')
    .replace(/\binvent\b[^.]*/gi, '')
  return out.replace(/\s+/g, ' ').trim().slice(0, max)
}
