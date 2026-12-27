// Wire-up guards — Team1 land 24 Dec 2026 (local only, push Aditya permission par).
// Harness wireup.mjs se production module bana: injection sanitize, date guard,
// profile derivation, honest defaults, parse gate, huge cap, JobGuard.
// Golden rule USP always up: content na kate, skills wall rahe, suggested
// metrics clean+prep swap; intern/one-page/dollar/project invention nahi.
import crypto from 'crypto'
import { hasMetricNumber } from '../agents/resume/bulletEngine/metricDensity.js'
import { buildCandidateProfile } from '../agents/resume/candidateProfile.js'

export const clone = (o) => JSON.parse(JSON.stringify(o ?? null))
export const txt = (b) => (typeof b === 'string' ? b : b?.text || '')

export function decodeEntities(s) {
  return String(s ?? '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'").replace(/&amp;/gi, '&')
}
export function sanitizeText(s) {
  let out = decodeEntities(decodeEntities(s)) // double-encoded payload bhi live tag na bane
  out = out.replace(/<\s*(script|iframe|object|embed|form|style|link|meta|svg|math)[\s\S]*?(?:<\/\s*\1\s*>|$)/gi, ' ')
  out = out.replace(/<\/?[a-zA-Z][^>]*>/g, ' ')            // baaki saare tags (a < b wala text bacha)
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
  if (/^\/\//.test(s)) return ''                          // protocol-relative = bahar ka host
  if (/^(?:https?|mailto|tel):/i.test(s)) return s
  if (/^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/[^\s]*)?$/i.test(s)) return `https://${s}`
  return ''
}
// LinkedIn: sirf poora linkedin.com/in/<slug> URL, sentence/host-spoof se slug nahi.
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
// 2) Date guard: future / reversed / invalid month flag, YOE mein
// future months kabhi count nahi. Galat date January nahi banti.
const MONTHS = { jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12 }
export function parseDateTokenSafe(token, now = new Date()) {
  const s = String(token || '').trim().toLowerCase()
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
export function validateDateRange(rangeStr, now = new Date()) {
  const parts = String(rangeStr || '').split(/\s*[–—]\s*|\s+-\s+|\s+to\s+/i).map((x) => x.trim()).filter(Boolean)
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
  // YOE-safe months: future hissa kaat ke, reversed = 0 (1 month jhooth nahi)
  const months = (eIdx < sIdx || start.year < 1950) ? 0 : Math.max(0, Math.min(eIdx, nowIdx) - sIdx + 1)
  return { ok: flags.length === 0, months, flags, start, end,
    isCurrent: Boolean(end.isPresent) }
}
export function auditResumeDates(resume, now = new Date()) {
  const rows = []
  for (const e of resume.experiences || resume.experience || []) {
    const v = validateDateRange(e.dates || `${e.startDate || ''} - ${e.endDate || ''}`, now)
    rows.push({ company: e.company || '', dates: e.dates || '', ...v })
  }
  return { rows, flags: rows.flatMap((r) => r.flags.map((f) => `${r.company}: ${f}`)),
    totalSafeMonths: unionMonths(rows, now) }
}
function unionMonths(rows, now) {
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
// 3) Profile derivation — hand-supplied nahi, candidate data se.
// level/roleFamily/years/employerScale sab evidence se; saboot na
// ho to null (invent nahi).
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
  // employerScale: sirf explicit saboot — scale shabd ya badi sankhya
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
    derivedFrom: 'candidate dates (future-safe) + headline/bullet/skill evidence; hand-supplied kuch nahi' }
}

// ------------------------------------------------------------------
// 4) Invented defaults hatana: khaali = null/Not provided, kabhi
// fake YOE/ATS/score/badge/visa/role/skills nahi.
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
    visaStatus: answers.visa || answers.visaStatus || null,
    visaDisplay: answers.visa || answers.visaStatus || 'Not provided',
    targetRole: answers.targetRole || resume.candidate?.targetRole || null,
    strandedSkills: Array.isArray(scores.strandedSkills) ? scores.strandedSkills : [],
    displayRule: 'null score = section/score dikhao hi mat; badge sirf verified=true par',
  }
}

// ------------------------------------------------------------------
// 5) Parse-fail saaf error + re-upload state. Silent success band.
export function assessParse({ text = '', resume = null, fileName = '', parseError = null } = {}) {
  const cleanText = String(text || '').replace(/\s+/g, ' ').trim()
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
    userMessage: ok ? 'Resume mil gaya, aage badh rahe hain.'
      : 'Aapka resume padha nahi ja saka (scanned/password/corrupt ho sakta hai). Kripya text wala PDF/DOCX dobara upload karein — report khaali resume par nahi banegi.',
    nextAction: ok ? 'continue_assessment' : 'reupload_resume',
    stats: { textChars: cleanText.length, experiences: exps.length, bullets, skills: skills.length, fileName } }
}

// ------------------------------------------------------------------
// 6) Huge-resume cap / CPU guard: planner input cap, par output
// mein content NAHI katta — cap se bahar bullets waise ke waise.
export const CAPS = { plannerBullets: 80, bulletChars: 2000, analysisChars: 120000 }
export function capForPlanner(bullets, { jdLabels = [], cap = CAPS.plannerBullets } = {}) {
  const t0 = Date.now()
  const scored = bullets.map((b, i) => {
    const t = txt(b) || b.rewritten || ''
    const jdHits = jdLabels.filter((l) => t.toLowerCase().includes(l.toLowerCase())).length
    return { b, i, score: (b.isCurrentRole ? 100 : 0) + jdHits * 10 +
      (hasMetricNumber(t) ? 0 : 5) - i * 0.01 }
  })
  const kept = scored.slice().sort((a, b) => b.score - a.score).slice(0, cap)
    .sort((a, b) => a.i - b.i).map((x) => x.b)
  return { plannerBullets: kept, totalBullets: bullets.length,
    cappedOut: bullets.length - kept.length, capApplied: bullets.length > cap,
    note: 'cap sirf planner CPU ke liye; capped-out bullets output mein untouched rahenge',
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
        message: 'duplicate submit — wahi job wapas, doosri LLM cost nahi' }
    const running = [...this.jobs.values()].find((j) => j.userId === userId && j.status === 'running')
    if (running) return { accepted: true, duplicate: true, jobId: running.jobId, runId: running.runId,
      message: 'is user ka job pehle se running — wahi jobId' }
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
  // Stale guard: job fail/running ho to purana report "done" kabhi nahi.
  poll(jobId, userId) {
    const job = [...this.jobs.values()].find((j) => j.jobId === jobId)
    if (!job) return { status: 'not_found', httpStatus: 404 }
    if (job.userId !== userId) return { status: 'forbidden', httpStatus: 403 }
    if (job.status === 'running' || job.status === 'failed') return { status: job.status, report: null,
      message: job.status === 'failed' ? 'report fail hua — dobara try karein, purana report nahi dikhaya jayega' : 'report ban raha hai' }
    return { status: 'done', runId: job.runId, report: job.report }
  }
}

// ------------------------------------------------------------------
// Real user feedback 23 Dec 2026 (Deepanjan): questionnaire free-text
// comment report mein consider hi nahi hua. Comment field ka exact naam
// frontend slice mein nahi hai, isliye saare plausible keys padho —
// jo mile wahi diagnosis digest mein jayega (sanitized, untrusted label).
export const CANDIDATE_COMMENT_KEYS = ['candidateComment', 'additionalComment',
  'comment', 'comments', 'whyNotPassing', 'whyNotPassingRecruiterCalls',
  'recruiterCallComment', 'dropOffComment', 'DropOffComment', 'freeText',
  'free_text', 'notes', 'anythingElse', 'otherFeedback']
export function extractCandidateComment(answers = {}) {
  if (!answers || typeof answers !== 'object') return ''
  // Team5: asal Q8 field answers.frustration = {selected, note}
  // (FrustrationCustomInput) — Deepanjan ka comment yahin tha.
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

// Real feedback: application targets unrealistic. Target candidate ke
// asal pace + experience + work-auth se grounded, hawa mein nahi.
export function realisticApplicationTarget({ apps90d = null, experienceYears = null, visa = '',
  diagnosisStage = null, diagnosisCause = '', screenRatePct = null } = {}) {
  // Band answer ("151–300") is not an exact pace: no weekly number is
  // derived from a midpoint (critic 24 Dec invented-precision fix).
  const isBand = typeof apps90d === 'string' && /\d+\s*[–—-]\s*\d+/.test(apps90d)
  const currentWeekly = !isBand && Number.isFinite(Number(apps90d)) && Number(apps90d) > 0
    ? Math.round(Number(apps90d) / 13) : null
  let weekly = currentWeekly === null ? 15 : Math.max(10, Math.round(currentWeekly * 1.5))
  weekly = Math.min(weekly, 40) // isse upar quality girti hai, target unrealistic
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
        : `current pace ${currentWeekly ?? 'unknown'}/week (90d apps se), experience ${experienceYears ?? 'unknown'}y, work-auth ${visa || 'not provided'}; cap 40/week quality ke liye` }
}

// Team5 N10/N27/N36: answers validation — NoSQL operator/__proto__
// kabhi store nahi, size cap, khaali form submit nahi.
export function validateAnswersInput(answers, semanticProfile = null) {
  const errors = []
  if (!answers || typeof answers !== 'object' || Array.isArray(answers))
    return { ok: false, errors: ['answers object chahiye'] }
  const scan = (v, depth = 0) => {
    if (depth > 6) { errors.push('answers bahut gehra nested hai'); return }
    if (typeof v === 'string' && v.length > 5000) errors.push('ek answer 5000 chars se lamba hai')
    if (Array.isArray(v)) { if (v.length > 200) errors.push('list 200 se lambi hai'); v.forEach((x) => scan(x, depth + 1)) }
    else if (v && typeof v === 'object') {
      for (const [k, val] of Object.entries(v)) {
        if (k.startsWith('$') || k === '__proto__' || k === 'constructor' || k === 'prototype')
          errors.push(`galat key: ${k}`)
        scan(val, depth + 1)
      }
    }
  }
  scan(answers)
  if (JSON.stringify(answers).length > 100000) errors.push('answers kul 100KB se bade hain')
  if (semanticProfile != null) {
    if (typeof semanticProfile !== 'object' || Array.isArray(semanticProfile))
      errors.push('semanticProfile object chahiye')
    else if (JSON.stringify(semanticProfile).length > 200000)
      errors.push('semanticProfile 200KB se bada hai')
    else scan(semanticProfile)
  }
  return { ok: errors.length === 0, errors: [...new Set(errors)] }
}

// Team5 N05/N06: file magic-byte + size guard (extension par bharosa nahi).
export function validateResumeFile(buffer, filename = '', { maxBytes = 5 * 1024 * 1024 } = {}) {
  if (!buffer || !buffer.length) return { ok: false, code: 'EMPTY_FILE', message: 'Resume file khaali hai. Text wala PDF/DOCX dobara upload karein.' }
  if (buffer.length > maxBytes) return { ok: false, code: 'FILE_TOO_LARGE', message: 'Resume file 5MB se badi hai. Chhoti PDF/DOCX upload karein.' }
  const isPdf = buffer.subarray(0, 5).toString('latin1') === '%PDF-'
  const isZip = buffer[0] === 0x50 && buffer[1] === 0x4b // DOCX = zip
  const name = String(filename).toLowerCase()
  if (name.endsWith('.pdf') && !isPdf) return { ok: false, code: 'FILE_TYPE_MISMATCH', message: 'File PDF nahi lagti (naam .pdf hai par andar PDF nahi). Sahi file upload karein.' }
  if ((name.endsWith('.docx') || name.endsWith('.doc')) && !isZip) return { ok: false, code: 'FILE_TYPE_MISMATCH', message: 'File DOCX nahi lagti (naam .docx hai par andar Word file nahi). Sahi file upload karein.' }
  if (!isPdf && !isZip) return { ok: false, code: 'UNSUPPORTED_FILE', message: 'Sirf PDF ya DOCX resume chalega. Text wala PDF/DOCX upload karein.' }
  return { ok: true, kind: isPdf ? 'pdf' : 'docx' }
}

// Team5 N13: prompt field injection — instruction-jaisi line field
// se hatao, field ko data hi rakho (role/visa/skill naam chhota hota hai).
export function sanitizePromptField(v, max = 80) {
  return sanitizeText(String(v ?? ''))
    .replace(/\b(ignore|disregard|forget)\b[^.]{0,60}\b(rules?|instructions?|prompt)\b[^.]*/gi, '')
    .replace(/\b(give|award|score)\b[^.]{0,30}\b(100\/100|10\/10|full marks)\b[^.]*/gi, '')
    .replace(/\binvent\b[^.]*/gi, '')
    .replace(/\s+/g, ' ').trim().slice(0, max)
}
