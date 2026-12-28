// Dynamic resume fault detector (23 Dec 2026).
//
// Blind review (Claude, Haswanth resume D, 7/10) caught faults the
// Career GPS report never surfaces: % claims with no baseline /
// measure / period, summary-vs-bullet attribution shifts, degree
// overlaps with no intern/part-time label, a "3+ years" claim that
// only holds if degree-overlap months count, generic "ERP" with no
// system named, missing domain vocabulary depth, no dollar impact,
// no consulting client context, a weak on-domain project and an
// off-target one, dense bullets, awkward keyword phrasing. Every
// resume's faults differ, so this is two seats:
//
//   1. Generic rules (detectResumeFaults) — deterministic, no LLM,
//      no invented candidate facts. Every fault carries a
//      confirmQuestion: the fact only the candidate can supply
//      (baseline, role label, system name, client industry...).
//   2. LLM critic seat (buildFaultCriticBrief +
//      FAULT_CRITIC_SCHEMA + validateFaultCriticOutput) — brief and
//      validator only, NO live call from this module. The critic is
//      told the rule faults and must not repeat them; it hunts what
//      rules cannot judge (tone, credibility, domain-depth
//      judgement, attribution nuance). Its output is validated:
//      evidence must quote the resume, duplicates of rule faults
//      are dropped, severities/owner are enum-checked.
//
// Output is report/prep-ready:
//   { faults: [{ id, type, severity, evidence, explanation,
//                confirmQuestion, owner: 'candidate'|'pipeline',
//                section }],
//     summary: { high, medium, low, total },
//     confirmQuestions: [...],
//     meta: { computed months / claim parse, for the report } }
//
// Caller supplies the domain grounding (from the JD bucket):
//   options.domain          e.g. 'supply chain'
//   options.domainVocab     depth vocabulary the domain expects in
//                           bullets, e.g. ['safety stock', 'MAPE', …]
//   options.domainKeywords  words that mark a role/project as
//                           on-domain, e.g. ['supply chain',
//                           'inventory', 'demand', 'forecast', …]
//   options.now             Date | 'YYYY-MM-DD' for "Present"
//                           (injectable so tests are deterministic)
//   options.labels          extra woven labels for paddingGuard
//
// NOT wired into the pipeline yet — export wiring is a separate,
// deliberate step (report/prep surface first, shadow compare).

import { paddingIssuesFor } from './bulletEngine/paddingGuard.js'
import { metricAttachmentIssues, bulletStrengthScore, roleWeightSanity,
  unprovenSkillEntries } from '../../services/alekyaPatterns.js'

// ------------------------------------------------------------------
// Normalisation: accept the shapes the pipeline actually produces
// (summary string | {text}; experience|experiences; bullets as
// strings | {text}; dates | duration | startDate/endDate).
// `experiences` wins when present: it is the current (woven) resume,
// `experience` the parsed original. Canonical files carry both
// identical, so this only matters post-weave.
// ------------------------------------------------------------------

// Candidate-review placeholders ("[Intern/Part-time if applicable]",
// "[forecast accuracy: X% to Y% over period]", "[ERP name]", …) are
// questions to the candidate, not resume facts. Strip them before
// any check so their words can never clear a fault — a role
// placeholder must not make an unlabelled degree overlap look
// labelled (critic v9/E break).
const PLACEHOLDER_BRACKET_RE =
  /\[[^\]]*(?:\bX\b|Intern\/Part-time|ERP name|disclosable|dataset size|adopted:|runtime:)[^\]]*\]/gi
const s66 = (v) => (typeof v === 'string' ? v : (typeof v === 'number' && Number.isFinite(v) ? String(v) : '')) // Round66: array role/date/text asal candidate fact fake nahi
export const stripCandidatePlaceholders = (s) =>
  s66(s).replace(PLACEHOLDER_BRACKET_RE, ' ')
    .replace(/\s+/g, ' ').trim()

const textOf = (v) => {
  if (!v) return ''
  if (typeof v === 'string') return stripCandidatePlaceholders(v)
  if (typeof v === 'object') {
    return stripCandidatePlaceholders(Array.isArray(v) ? '' : (v.text || v.name || ''))
  }
  return stripCandidatePlaceholders(v)
}

export function normalizeResumeForFaults(resume = {}) {
  const r = resume.resume && typeof resume.resume === 'object'
    ? resume.resume : resume
  const rolesRaw = (Array.isArray(r.experiences) && r.experiences.length)
    ? r.experiences
    : (Array.isArray(r.experience) ? r.experience : [])
  const roles = rolesRaw.map((e) => ({
    role: stripCandidatePlaceholders(e.role || e.title || ''),
    // Explicit employment-type fields are part of the role line;
    // bullets and the company name are NOT (see overlap label rule).
    employmentType: stripCandidatePlaceholders(
      e.employmentType || e.roleType || e.jobType || e.type || ''),
    company: stripCandidatePlaceholders(e.company || ''),
    location: stripCandidatePlaceholders(e.location || ''),
    dates: s66(e.dates) || s66(e.duration) || [s66(e.startDate), s66(e.endDate)].filter(Boolean).join(' - '),
    bullets: (Array.isArray(e.bullets) ? e.bullets : [])
      .map(textOf).filter(Boolean),
  }))
  const education = (Array.isArray(r.education) ? r.education : [])
    .map((e) => ({
      degree: stripCandidatePlaceholders(e.degree || e.title || ''),
      school: stripCandidatePlaceholders(e.school || e.institution || ''),
      dates: s66(e.dates) || s66(e.duration) || [s66(e.startDate), s66(e.endDate)].filter(Boolean).join(' - ') || s66(e.year),
    }))
  const projects = (Array.isArray(r.projects) ? r.projects : [])
    .map((p) => ({
      title: stripCandidatePlaceholders(p.title || p.name || ''),
      techStack: stripCandidatePlaceholders(p.techStack || p.tech || ''),
      bullets: [
        ...(p.description ? [textOf(p.description)] : []),
        ...(Array.isArray(p.bullets) ? p.bullets.map(textOf) : []),
      ].filter(Boolean),
    }))
  const skills = (Array.isArray(r.skills) ? r.skills : [])
    .map(textOf).filter(Boolean)
  return {
    summary: textOf(r.summary),
    headline: stripCandidatePlaceholders(r.headline || ''),
    roles, education, projects, skills,
  }
}

// ------------------------------------------------------------------
// Dates: month granularity, inclusive months. "Aug 2025 - Present",
// "June 2019 – May 2023", "2019 - 2022" all parse.
// ------------------------------------------------------------------

const MONTHS = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7,
  sep: 8, sept: 8, oct: 9, nov: 10, dec: 11,
  january: 0, february: 1, march: 2, april: 3, june: 5, july: 6,
  august: 7, september: 8, october: 9, november: 10, december: 11,
}

function parseMonthYear(s, nowIdx) {
  const t = s66(s).trim().toLowerCase()
  if (!t) return null
  if (/^(present|current|now|till date|to date|ongoing)$/.test(t)) {
    return nowIdx
  }
  let m = t.match(/([a-z]+)\.?\s+(\d{4})/)
  if (m && MONTHS[m[1]] !== undefined) {
    return Number(m[2]) * 12 + MONTHS[m[1]]
  }
  m = t.match(/(\d{4})[-/](\d{1,2})/)
  if (m) return Number(m[1]) * 12 + (Number(m[2]) - 1)
  m = t.match(/^(\d{4})$/)
  if (m) return Number(m[1]) * 12
  return null
}

export function parseDateRange(dates, nowIdx) {
  const parts = s66(dates)
    .split(/\s*(?:-|–|—|\bto\b)\s*/i).filter(Boolean)
  if (!parts.length) return null
  const start = parseMonthYear(parts[0], nowIdx)
  let end = parts.length > 1
    ? parseMonthYear(parts[parts.length - 1], nowIdx) : start
  // A bare end year ("2019 - 2022") means through Dec of that year.
  if (parts.length > 1 && /^\d{4}$/.test(parts[parts.length - 1].trim())) {
    end += 11
  }
  if (start === null || end === null || end < start) return null
  return { start, end, months: end - start + 1 }
}

const overlapMonths = (a, b) =>
  Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start) + 1)

// Union length of month intervals (concurrent jobs don't double-count).
function unionMonths(intervals) {
  const sorted = intervals.filter(Boolean)
    .sort((a, b) => a.start - b.start)
  let total = 0
  let cur = null
  for (const iv of sorted) {
    if (!cur) { cur = { ...iv }; continue }
    if (iv.start <= cur.end + 1) cur.end = Math.max(cur.end, iv.end)
    else { total += cur.end - cur.start + 1; cur = { ...iv } }
  }
  if (cur) total += cur.end - cur.start + 1
  return total
}

// Job months that fall outside every degree interval.
function monthsOutside(jobs, degrees) {
  let total = 0
  const seen = new Set()
  for (const job of jobs) {
    for (let m = job.start; m <= job.end; m += 1) {
      if (seen.has(m)) continue
      seen.add(m)
      if (!degrees.some((d) => m >= d.start && m <= d.end)) total += 1
    }
  }
  return total
}

const fmtMonths = (mo) => {
  const y = Math.floor(mo / 12)
  const m = mo % 12
  if (!y) return `${m} month${m === 1 ? '' : 's'}`
  return m ? `${y} yr ${m} mo` : `${y} yr`
}

// ------------------------------------------------------------------
// Shared text helpers
// ------------------------------------------------------------------

const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// Lookarounds, not \b: caller-supplied domain/vocab terms can start/end
// non-word (C++, .NET, 40%); +#_ keeps 'C' out of 'C++', 'Java' out of 'java_script'.
const termRe = (term) => new RegExp(
  `(?<![A-Za-z0-9+#_])${escapeRe(String(term).trim()).replace(/\s+/g, '[\\s-]')}(?![A-Za-z0-9+#_])`, 'i')
const hasTerm = (text, term) => termRe(term).test(text)
// Abbreviation periods are not sentence ends: "Cut errors by 35%
// vs. 120 cases" is ONE sentence and the vs-count anchors the %
// (critic v9/E break). Protect vs./e.g./i.e./approx./titles and
// initials before splitting, restore after.
const sentencesOf = (text) => {
  const protectedText = String(text || '')
    .replace(/\b(vs|approx|fig|dr|mr|mrs|ms|st|jr|sr)\./gi, '$1\u0001')
    .replace(/\b(e\.g|i\.e)\./gi, (m) => m.replace(/\./g, '\u0001'))
    .replace(/\b([A-Z])\.(?=\s*[A-Z]\.)/g, '$1\u0001')
  return protectedText.split(/(?<=[.!?])\s+/).filter(Boolean)
    .map((s) => s.replace(/\u0001/g, '.'))
}
const clip = (s, n = 180) => {
  const t = String(s || '').replace(/\s+/g, ' ').trim()
  return t.length > n ? `${t.slice(0, n - 1)}…` : t
}

// ------------------------------------------------------------------
// Rule data
// ------------------------------------------------------------------

// Role-type labels. Checked ONLY against the role title / role
// line (title + explicit employment-type field) — never bullets
// or the company name, where "contract terms", "mentored intern
// analysts", "part-time team" or "Contract Manufacturing Inc"
// would clear a genuinely unlabelled overlap (critic P0).
// Graduate/Research/Teaching Assistant and cooperative education
// are labelled roles too; bare "Assistant" is not (Executive
// Assistant is a full-time job).
const ROLE_LABEL_RE =
  /\b(intern|internship|co-?op|cooperative education|part[-\s]?time|full[-\s]?time|contract(?:or)?|trainee|apprentice|working student|werkstudent|work[-\s]?study|graduate (?:research )?assistant|research assistant|teaching assistant|student assistant|freelance|temporary|seasonal)\b/i
const roleLabelText = (role) =>
  `${role.role || ''} ${role.employmentType || ''}`

// Generic system category -> named systems that satisfy it. A resume
// that says only "ERP data" tells a hiring manager nothing about
// which system the candidate can actually walk into.
export const GENERIC_SYSTEMS = {
  ERP: ['SAP', 'Oracle', 'NetSuite', 'Microsoft Dynamics', 'Dynamics 365',
    'Workday', 'Infor', 'Epicor', 'JD Edwards', 'PeopleSoft', 'Kinaxis',
    'Blue Yonder', 'o9', 'SAP IBP', 'SAP APO', 'SAP S/4HANA', 'S/4HANA'],
  CRM: ['Salesforce', 'HubSpot', 'Dynamics 365', 'Zoho', 'Pipedrive',
    'ServiceNow', 'Zendesk'],
  EHR: ['Epic', 'Cerner', 'Oracle Health', 'Meditech', 'athenahealth',
    'eClinicalWorks', 'Allscripts'],
  EMR: ['Epic', 'Cerner', 'Oracle Health', 'Meditech', 'athenahealth',
    'eClinicalWorks', 'Allscripts'],
  HRIS: ['Workday', 'BambooHR', 'ADP', 'UKG', 'SuccessFactors',
    'PeopleSoft', 'SAP HCM'],
  HCM: ['Workday', 'BambooHR', 'ADP', 'UKG', 'SuccessFactors',
    'PeopleSoft', 'SAP HCM'],
  WMS: ['Manhattan Associates', 'Blue Yonder', 'Körber', 'HighJump',
    'SAP EWM', 'Oracle WMS'],
  TMS: ['Oracle OTM', 'Blue Yonder', 'Manhattan Associates', 'SAP TM'],
  MES: ['SAP ME', 'Rockwell', 'Siemens Opcenter', 'Plex', 'Critical Manufacturing'],
  PLM: ['Windchill', 'Teamcenter', 'Arena PLM', 'SAP PLM'],
}

const CONSULTING_COMPANIES = [
  'PwC', 'PricewaterhouseCoopers', 'Deloitte', 'EY', 'Ernst & Young',
  'KPMG', 'Accenture', 'Capgemini', 'Cognizant', 'Infosys', 'TCS',
  'Tata Consultancy', 'Wipro', 'HCLTech', 'HCL', 'Tech Mahindra',
  'LTIMindtree', 'Mindtree', 'Mphasis', 'Genpact', 'DXC', 'NTT Data',
  'Slalom', 'Avanade', 'Publicis Sapient', 'Thoughtworks',
]
// Client/industry nouns that give a consulting role its context.
// Deliberately NOT domain words like "supply chain": "forecasting
// for SKUs" still never says whose SKUs or what industry.
const CLIENT_CONTEXT_RE =
  /\b(client|retailer|manufacturer|bank|insurer|insurance company|hospital|health system|pharma(?:ceutical)?|automotive|telecom|airline|logistics provider|energy|utility|government|federal|state agency|e-?commerce|consumer goods|CPG|FMCG|hospitality|media company|fintech|healthcare|health care|banking|financial services|life sciences|public sector)\b/i

// Strong other-domain signals for off-target projects. Two or more
// hits + zero on-domain hits = the project argues for a different
// job than the one being applied to.
const OTHER_DOMAIN_SIGNALS = {
  'clinical / healthcare': ['clinical', 'patient', 'patients', 'MIMIC',
    'diagnosis', 'medical notes', 'EHR', 'hospital', 'disease'],
  'finance / trading': ['trading', 'portfolio', 'stock price',
    'equities', 'cryptocurrency', 'options pricing'],
  gaming: ['game engine', 'Unity', 'Unreal', 'gameplay', 'sprites'],
  legal: ['legal documents', 'case law', 'contracts review', 'litigation'],
  'social media': ['social media', 'followers', 'influencer', 'viral'],
}

// ------------------------------------------------------------------
// The detector
// ------------------------------------------------------------------

export function detectResumeFaults(resume, options = {}) {
  const r = normalizeResumeForFaults(resume)
  const domain = String(options.domain || '').trim()
  const domainVocab = (options.domainVocab || []).map(String).filter(Boolean)
  const domainKeywords = (options.domainKeywords || []).map(String)
    .filter(Boolean)
  const now = options.now ? new Date(options.now) : new Date()
  const nowIdx = now.getFullYear() * 12 + now.getMonth()

  const faults = []
  const add = (f) => faults.push({ owner: 'candidate', ...f })
  // Team5 M04/M14: an empty resume is not silent; future date is a fault.
  if (!r.roles.length && !r.projects.length && !r.skills.length && !String(r.summary||'').trim())
    add({ type: 'empty_resume', severity: 'critical', why: 'The resume is empty — no content was found, please upload again.' })
  for (const role of r.roles) {
    const m = String(role.dates||'').match(/(\d{4})/)
    if (m && Number(m[1]) * 12 > nowIdx + 12)
      add({ type: 'future_date', severity: 'major', why: `Future date (${role.dates}) — the start date is ahead of today, please fix it.` })
  }

  const roleText = (role) =>
    [role.role, role.company, ...role.bullets].join('\n')
  const bulletText = r.roles.flatMap((role) => role.bullets).join('\n')
  const projectText = r.projects
    .map((p) => [p.title, p.techStack, ...p.bullets].join('\n')).join('\n')
  const skillsText = r.skills.join('\n')
  const bodyText = [r.summary, bulletText, projectText].join('\n')
  const allText = [r.headline, bodyText, skillsText].join('\n')

  // ---- dates: intervals, overlaps, month accounting -------------
  const jobIntervals = r.roles.map((role) => parseDateRange(role.dates, nowIdx))
  const degreeIntervals = r.education
    .map((e) => parseDateRange(e.dates, nowIdx))
  const overlaps = []
  r.roles.forEach((role, i) => {
    const job = jobIntervals[i]
    if (!job) return
    r.education.forEach((edu, j) => {
      const deg = degreeIntervals[j]
      if (!deg) return
      const mo = overlapMonths(job, deg)
      if (mo >= 2) { // 1 month = graduation transition, not a fault
        overlaps.push({
          role, edu, months: mo,
          labelled: ROLE_LABEL_RE.test(roleLabelText(role)),
        })
      }
    })
  })

  for (const o of overlaps) {
    if (o.labelled) continue
    add({
      type: 'degree_overlap_unlabelled',
      severity: o.months >= 10 ? 'high' : o.months >= 4 ? 'medium' : 'low',
      section: 'experience',
      evidence: `${o.role.role} at ${o.role.company} (${o.role.dates}) ` +
        `overlaps ${o.edu.degree}, ${o.edu.school} (${o.edu.dates}) ` +
        `by ${o.months} months, with no intern / co-op / part-time / ` +
        `full-time label in the role title.`,
      explanation: 'A reviewer cannot tell whether this was an ' +
        'internship, part-time work alongside the degree, or a ' +
        'full-time role held during full-time study — and will ' +
        'assume the least credible reading. Unlabelled overlaps ' +
        'also inflate the years-of-experience claim (see YOE check).',
      confirmQuestion: `Was the ${o.role.company} role an internship, ` +
        `co-op, part-time, contract or full-time while you were ` +
        `studying for ${o.edu.degree}? We will label it exactly that way.`,
    })
  }

  const totalJobMonths = unionMonths(jobIntervals)
  const outsideDegreeMonths = monthsOutside(
    jobIntervals.filter(Boolean), degreeIntervals.filter(Boolean))
  const domainRoleIdx = domainKeywords.length
    ? r.roles.map((role, i) => i).filter((i) =>
      domainKeywords.some((k) => hasTerm(roleText(r.roles[i]), k)))
    : []
  const domainMonths = domainKeywords.length
    ? unionMonths(domainRoleIdx.map((i) => jobIntervals[i])) : null

  // ---- YOE claim vs computed months ------------------------------
  // Digit AND word numbers ("five years of experience", "ten
  // years", "a decade of experience"), headline claims ("10+
  // Years Experience" with an empty summary) and parenthetical
  // "(10 yrs)" all parse — an inflated claim must not hide behind
  // spelling or placement (critic P1). Headline+summary only:
  // a bullet's "5 years" is usually tool/role tenure, not a
  // total-experience claim. Largest claim wins.
  const WORD_NUMS = {
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
    eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
    thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
    seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
    thirty: 30, forty: 40,
  }
  const numValue = (s) => {
    const t = String(s || '').toLowerCase().trim()
    if (/^\d/.test(t)) return Number(t)
    return t.split(/[-\s]+/).reduce((a, w) => a + (WORD_NUMS[w] || 0), 0)
  }
  const NUM = '(\\d+(?:\\.\\d+)?|one|two|three|four|five|six|seven|' +
    'eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|' +
    'seventeen|eighteen|nineteen|twenty(?:[-\\s](?:one|two|three|four|' +
    'five|six|seven|eight|nine))?|thirty|forty)'
  const yoeCandidates = []
  const collectYoe = (text, section) => {
    if (!text) return
    const patterns = [
      new RegExp(`\\b${NUM}\\s*\\+?\\s*(?:years?|yrs?)\\b[^.]{0,60}?\\b(?:experience|exp)\\b`, 'gi'),
      new RegExp(`\\b(?:experience|exp)\\b[^.]{0,30}?\\b${NUM}\\s*\\+?\\s*(?:years?|yrs?)\\b`, 'gi'),
      // "(10 yrs)" / "10 yrs in supply chain" in summary/headline
      // is a total-experience claim even without the word.
      new RegExp(`\\(\\s*${NUM}\\s*\\+?\\s*(?:years?|yrs?)\\s*\\)`, 'gi'),
      new RegExp(`\\b${NUM}\\s*\\+?\\s*(?:years?|yrs?)\\s+(?:in|of)\\s+(?!(?:a\\s+row|college|school|university)\\b)[a-z]`, 'gi'),
    ]
    if (section === 'headline') {
      patterns.push(new RegExp(
        `\\b${NUM}\\s*\\+?\\s*(?:years?|yrs?)\\b`, 'gi'))
    }
    if (section === 'summary') {
      // "3+ yrs" alone in a summary is a total-experience claim.
      patterns.push(new RegExp(
        `\\b${NUM}\\s*\\+\\s*(?:years?|yrs?)\\b`, 'gi'))
    }
    // "36 months of experience" = 3 years; months must not hide it.
    for (const m of text.matchAll(new RegExp(
      `\\b${NUM}\\s*\\+?\\s*months?\\b[^.]{0,40}?\\b(?:experience|exp)\\b`, 'gi'))) {
      const months = numValue(m[1])
      if (months > 0 && months <= 720) {
        yoeCandidates.push({ years: months / 12, section, text, match: m[0] })
      }
    }
    // Vague quantifiers still claim experience: several ~3, many ~5,
    // a few ~2 (conservative floors; mismatch maths decides severity).
    for (const m of text.matchAll(
      /\b(several|many|a few|few)\s+(?:years?|yrs?)\b[^.]{0,40}?\b(?:experience|exp)\b/gi)) {
      const years = { several: 3, many: 5, 'a few': 2, few: 2 }[m[1].toLowerCase()]
      yoeCandidates.push({ years, section, text, match: m[0] })
    }
    for (const re of patterns) {
      for (const m of text.matchAll(re)) {
        const years = numValue(m[1])
        if (years > 0 && years <= 60) {
          yoeCandidates.push({ years, section, text, match: m[0] })
        }
      }
    }
    // "a decade of experience" = 10, "half a decade" = 5.
    for (const m of text.matchAll(
      /\b(half\s+a\s+decade|a\s+decade|one\s+decade|decade)\b[^.]{0,40}?\b(?:experience|exp)\b|\b(?:experience|exp)\b[^.]{0,30}?\b(half\s+a\s+decade|a\s+decade|one\s+decade)\b/gi)) {
      const phrase = (m[1] || m[2] || '').toLowerCase()
      yoeCandidates.push({
        years: phrase.startsWith('half') ? 5 : 10,
        section, text, match: m[0],
      })
    }
  }
  collectYoe(r.headline, 'headline')
  collectYoe(r.summary, 'summary')
  yoeCandidates.sort((a, b) => b.years - a.years)
  let yoeClaim = null
  const claimMatch = yoeCandidates[0] || null
  if (claimMatch) {
    const years = claimMatch.years
    const claimSentence = sentencesOf(claimMatch.text)
      .find((s) => s.includes(claimMatch.match.slice(0, 12))) ||
      claimMatch.text
    // A domain claim counts only when the years are tied to one domain:
    // "6 years in healthcare" yes, but "6+ years of experience in
    // banking and healthcare" is total experience, not a claim about
    // one domain — Alekya case, a false flag was raised (23 Dec 2026).
    const scopeMatch = claimSentence.match(
      /years?\b[^.,;]*?\b(?:in|of|within)\s+([^.,;]+)/i)
    const scopePhrase = scopeMatch ? scopeMatch[1] : ''
    const multiIndustry = /\band\b/i.test(scopePhrase)
    const domainClaim = !multiIndustry && domainKeywords.length > 0 &&
      domainKeywords.some((k) => hasTerm(scopePhrase || claimSentence, k))
    yoeClaim = {
      years, claimMonths: Math.round(years * 12), domainClaim,
      source: claimMatch.section, claimText: claimMatch.match,
    }
    const TOL = 6 // rounding slack: "3 years" at 2 yr 7 mo is fine
    const unlabelledOverlap = overlaps
      .filter((o) => !o.labelled)
      .reduce((a, o) => Math.max(a, o.months), 0)
    const problems = []
    let severity = null
    if (yoeClaim.claimMonths > totalJobMonths + TOL) {
      severity = 'high'
      problems.push(`the claim (${fmtMonths(yoeClaim.claimMonths)}) ` +
        `exceeds ALL dated job time combined (${fmtMonths(totalJobMonths)})`)
    }
    // Reality rule (Aditya, 23 Dec 2026): a role overlapping a
    // degree/college counts as full experience (a last-year
    // job is real). If the claim matches total role time, no mismatch;
    // overlap is only a degree_overlap_unlabelled confirm-question,
    // never minus from experience.
    if (domainClaim && domainMonths !== null &&
      yoeClaim.claimMonths > domainMonths + TOL) {
      severity = severity || 'medium'
      problems.push(`on-domain (${domain || 'target domain'}) roles ` +
        `add up to ${fmtMonths(domainMonths)}, not ` +
        `${fmtMonths(yoeClaim.claimMonths)}`)
    }
    if (problems.length) {
      add({
        type: 'yoe_claim_mismatch',
        severity,
        section: claimMatch.section,
        evidence: `"${clip(claimSentence, 140)}" — computed from dates: ` +
          `${fmtMonths(totalJobMonths)} total job time, ` +
          `${fmtMonths(outsideDegreeMonths)} outside degrees` +
          (domainMonths !== null
            ? `, ${fmtMonths(domainMonths)} in on-domain roles` : '') + '.',
        explanation: `The years claim does not survive date maths: ` +
          `${problems.join('; ')}. A reviewer who adds up the dates ` +
          `discounts every other number on the page.`,
        confirmQuestion: 'How should we state your experience so it ' +
          'matches the dates — total years, years outside your ' +
          'degrees, and years in this domain? If overlap roles were ' +
          'internships/part-time, labelling them resolves most of this.',
      })
    }
  }

  // ---- % claims without baseline / measure / period / count -----
  // A % with no "from X to Y", no baseline, no period and no count
  // anchor is unverifiable. Level %s ("95% accuracy", "sustaining
  // 95%+ Lighthouse scores") are not deltas and never flag.
  const LEVEL_AFTER_RE =
    /^\s*\+?\s*(?:\w+\s+)?(accuracy|score|scores|uptime|coverage|pass rate|compliance rate|precision|recall)\b/i
  const LEVEL_BEFORE_RE =
    /\b(sustaining|maintaining|maintained|holding|held|kept|achieved|achieving|reached|reaching|scored|scoring|at|above|over)\b[^.]{0,28}$/i
  const ANCHOR_RES = [
    /\bfrom\s+[\d$][\d,.]*\s*[KMB%]?\s+(?:down\s+|up\s+)?to\s+[\d$]/i,
    // Before→after in any spelling, incl. the prep doc's own
    // suggested format "accuracy improved by 22% (61%→74%)" and
    // "(61% to 74%)" / "61%→74%" / "up 22% from 61%" — the
    // candidate who fills the baseline X must not be re-flagged
    // for it (critic P0).
    /\d+(?:\.\d+)?\s*%\s*(?:→|->|➔|➜)\s*\d+(?:\.\d+)?\s*%/,
    /\d+(?:\.\d+)?\s*%\s+(?:down\s+|up\s+)?to\s+\d+(?:\.\d+)?\s*%/i,
    /\bfrom\s+\d+(?:\.\d+)?\s*%/i,
    /\bbaseline\b/i,
    // "pp" anchors ONLY as a unit on a number ("8pp", "8 pp",
    // "8 percentage points") — "35% in the pp pipeline" does not.
    /\bpercentage points?\b|\d+(?:\.\d+)?\s*pp\b/i,
    /\$\s?\d/, // dollar anchor in the same sentence
    /\bn\s*=\s*\d/i,
    /\b(year[-\s]over[-\s]year|month[-\s]over[-\s]month|YoY|MoM|QoQ|quarter[-\s]over[-\s]quarter)\b/i,
    /\bover\s+(?:the\s+)?(?:\d+|one|two|three|four|five|six)\s+(weeks?|months?|quarters?|years?)\b/i,
    /\bwithin\s+\d+\s+(weeks?|months?)\b/i,
    /\bvs\.?\s+(?:a\s+)?[\d$]/i,
    /\bcompared\s+(?:to|with)\s+[\d$]/i,
  ]
  const percentClaims = [] // {value, sentence, section, where}
  const scanPercents = (text, section, where) => {
    for (const sentence of sentencesOf(text)) {
      for (const m of sentence.matchAll(/(\d+(?:\.\d+)?)\s*%/g)) {
        const before = sentence.slice(0, m.index)
        const after = sentence.slice(m.index + m[0].length)
        if (LEVEL_AFTER_RE.test(after)) continue
        if (LEVEL_BEFORE_RE.test(before) &&
          !/\b(by|improv\w*|reduc\w*|cut|lower\w*|increas\w*|fell|rose|drop\w*)\b[^.]{0,12}$/i.test(before)) continue
        percentClaims.push({
          value: Number(m[1]), sentence: sentence.trim(), section, where,
          anchored: ANCHOR_RES.some((re) => re.test(sentence)),
        })
      }
    }
  }
  scanPercents(r.summary, 'summary', 'summary')
  r.roles.forEach((role) => role.bullets.forEach((b) =>
    scanPercents(b, 'experience', `${role.company}`)))
  r.projects.forEach((p) => p.bullets.forEach((b) =>
    scanPercents(b, 'projects', p.title)))

  // Cluster same-value claims only when they are the same claim
  // restated (summary + bullet, or near-identical wording). Two
  // unrelated 35% results are two faults, not one.
  const clusters = [] // {value, claims: []}
  for (const c of percentClaims) {
    if (c.anchored) continue
    const home = clusters.find((cl) => cl.value === c.value &&
      cl.claims.some((o) =>
        // Summary restatement merges with ONE bullet claim, not
        // every later same-value claim on the page.
        (c.section === 'summary' && o.section !== 'summary') ||
        (o.section === 'summary' && c.section !== 'summary' &&
          !cl.claims.some((x) => x.section !== 'summary')) ||
        o.sentence === c.sentence ||
        tokenOverlap(o.sentence, c.sentence) >= 0.35))
    if (home) home.claims.push(c)
    else clusters.push({ value: c.value, claims: [c] })
  }
  clusters.sort((a, b) => b.value - a.value)
  for (const { value, claims: rawClaims } of clusters) {
    const seenSentences = new Set()
    const claims = rawClaims.filter((c) => {
      if (seenSentences.has(c.sentence)) return false
      seenSentences.add(c.sentence)
      return true
    })
    const inSummary = claims.some((c) => c.section === 'summary')
    add({
      type: 'percent_without_baseline',
      severity: inSummary ? 'high' : 'medium',
      section: claims[0].section,
      evidence: claims.map((c) =>
        `[${c.where}] "${clip(c.sentence, 150)}"`).join(' '),
      explanation: `The ${value}% has no baseline, no before/after ` +
        `values, no measurement period and no count behind it, so a ` +
        `reviewer cannot tell whether it is large, real, or ` +
        `relative-vs-percentage-points. Unanchored percentages read ` +
        `as invented even when they are true.`,
      confirmQuestion: `For the ${value}% claim: what was the ` +
        `starting value, the ending value, over what period, and ` +
        `roughly how many records/cases was it measured on?`,
    })
  }

  // ---- summary vs bullet attribution mismatch --------------------
  // Soft = shared ownership in ANY tense/form: helped/helping/help,
  // contributed/contributing, supported/supporting, assisted/
  // assisting, part of, involved, worked/partnered/collaborated
  // with. Missing "helping" false-flagged resume E's consistent
  // "helped cut … 18%" (summary) vs "helping cut … 18%" (bullet)
  // and missed the reverse shift (critic P0). Soft wins over the
  // direct verb it modifies ("helping cut" is soft, not direct);
  // the window is clause-local (cut at ";") so an unrelated soft
  // verb in a neighbouring clause does not soften a direct claim.
  const SOFT_RE =
    /\b(help(?:ed|ing|s)?|contribut(?:e|ed|es|ing|ion)|support(?:ed|ing|s)?|assist(?:ed|ing|s)?|part of|involved(?: in)?|worked with|partner(?:ed|ing)?(?: with)?|collaborat(?:ed|ing|ion)|played a (?:key )?role|member of (?:the|a) team)\b/i
  const DIRECT_RE =
    /\b(cut|cutting|reduc(?:e|ed|es|ing)|improv(?:e|ed|es|ing)|drove|driving|deliver(?:ed|ing|s)?|achiev(?:e|ed|es|ing)|fell|falling|drop(?:ped|ping|s)?|rose|rising|increas(?:e|ed|es|ing)|lower(?:ed|ing|s)?|shorten(?:ed|ing|s)?|halved|eliminat(?:e|ed|es|ing)|led|leading|owned|owning)\b/i
  const attributionOf = (sentence, value) => {
    const idx = sentence.indexOf(`${value}%`)
    if (idx < 0) return null
    // Trailing soft gerund with no second % belongs to this claim
    // ("cut inventory by 18%, helping the team"); with a second %
    // it belongs to THAT claim (E bullet: "accuracy improved by
    // 22%, helping cut excess inventory by 18%" — helping is the
    // 18% attribution, the 22% stays direct).
    const after = sentence.slice(idx).split(';')[0]
    if (/^\d+(?:\.\d+)?%\s*,\s*(?:helping|contributing|supporting|assisting)\b/i
      .test(after) && (after.match(/%/g) || []).length === 1) {
      return 'soft'
    }
    let window = sentence.slice(Math.max(0, idx - 90), idx)
    const semi = window.lastIndexOf(';')
    if (semi >= 0) window = window.slice(semi + 1)
    // Soft counts only with no clause boundary between the soft
    // verb and the % ("helping cut … by 18%" soft; "helping the
    // team weekly, cut … by 18%" direct).
    const softGlobal = new RegExp(SOFT_RE.source, 'gi')
    for (const m of window.matchAll(softGlobal)) {
      const between = window.slice(m.index + m[0].length)
      if (!/[,;]/.test(between)) return 'soft'
    }
    if (DIRECT_RE.test(window)) return 'direct'
    return null
  }
  const summaryValues = new Map()
  for (const c of percentClaims.filter((c) => c.section === 'summary')) {
    summaryValues.set(c.value, c)
  }
  for (const [value, sClaim] of summaryValues) {
    const sAttr = attributionOf(sClaim.sentence, value)
    if (!sAttr) continue
    const bClaim = percentClaims.find((c) =>
      c.section !== 'summary' && c.value === value &&
      attributionOf(c.sentence, value) &&
      attributionOf(c.sentence, value) !== sAttr)
    if (!bClaim) continue
    add({
      type: 'attribution_mismatch',
      severity: 'medium',
      section: 'summary',
      evidence: `Summary (${sAttr}): "${clip(sClaim.sentence, 140)}" ` +
        `vs bullet at ${bClaim.where} (${attributionOf(bClaim.sentence, value)}): ` +
        `"${clip(bClaim.sentence, 140)}"`,
      explanation: `The same ${value}% is claimed with two different ` +
        `levels of ownership. Whichever is true, the other reads as ` +
        `inflation — reviewers trust the weaker version and discount ` +
        `the stronger one.`,
      confirmQuestion: `For the ${value}% result, was it your work ` +
        `directly, or did you contribute to a team result? We will ` +
        `use one consistent wording in both places.`,
    })
  }

  // ---- causality wording / relative-vs-points ambiguity ----------
  const WEAK_CAUSALITY = [
    { re: /\bwas followed by\b/i, label: '"was followed by"' },
    { re: /\bfollowed by an?\s+\d/i, label: '"followed by"' },
    { re: /\bled to\b/i, label: '"led to"' },
    { re: /\bresulted in\b/i, label: '"resulted in"' },
  ]
  const MECHANISM_RE = /\b(by|through|via|because)\s+\w+ing\b/i
  const RATE_METRIC_RE =
    /\b(on[-\s]time delivery|delivery rate|conversion|retention|error rate|defect rate|churn|utilization rate|fill rate|service level)\b/i
  const causalitySeen = new Set()
  const scanCausality = (text, section, where) => {
    for (const sentence of sentencesOf(text)) {
      const weak = WEAK_CAUSALITY.find((w) => w.re.test(sentence))
      if (!weak) continue
      if (weak.label === '"led to"' && MECHANISM_RE.test(sentence)) continue
      const key = sentence.slice(0, 80)
      if (causalitySeen.has(key)) continue
      causalitySeen.add(key)
      const ambiguous = /%/.test(sentence) && RATE_METRIC_RE.test(sentence) &&
        !/percentage points?|\bpoints?\b/i.test(sentence)
      add({
        type: 'causality_unclear',
        severity: 'medium',
        section,
        evidence: `[${where}] "${clip(sentence, 170)}"`,
        explanation: `${weak.label} states sequence, not cause — the ` +
          `reader cannot tell whether your work produced the result ` +
          `or merely preceded it.` +
          (ambiguous
            ? ' The % is also ambiguous: relative improvement or ' +
              'percentage points on a rate metric are very different claims.'
            : ''),
        confirmQuestion: 'Did your change cause this result, and how ' +
          'was it measured (before/after values, period' +
          (ambiguous ? ', and is the % relative or percentage points' : '') +
          ')? If causality is not provable, we keep the honest wording.',
      })
    }
  }
  scanCausality(r.summary, 'summary', 'summary')
  r.roles.forEach((role) => role.bullets.forEach((b) =>
    scanCausality(b, 'experience', role.company)))

  // ---- generic system, unnamed / claimed-not-proven --------------
  // A named system only in the skills list does not prove the
  // generic bullet claim ("ERP extracts" + skills-only "SAP"):
  // that is claimed, not proven — same distinction as domain
  // vocab. Bare "Oracle" in a database sentence is not an ERP
  // either ("Used ERP data; worked with Oracle databases").
  const namedPresent = (text, n) => {
    if (n === 'Epic') return /\bEpic\b/.test(text)
    if (n === 'Oracle') {
      return sentencesOf(text).some((s) => hasTerm(s, 'Oracle') &&
        !/\b(database|databases|db|sql)\b/i.test(s))
    }
    return hasTerm(text, n)
  }
  for (const [generic, named] of Object.entries(GENERIC_SYSTEMS)) {
    if (!hasTerm(allText, generic)) continue
    const inBody = hasTerm(bodyText, generic)
    const namedInBody = named.filter((n) =>
      namedPresent(`${r.headline}\n${bodyText}`, n))
    if (namedInBody.length) continue
    const namedInSkills = named.filter((n) => namedPresent(skillsText, n))
    if (inBody && namedInSkills.length) {
      add({
        type: 'generic_system_claimed_not_proven',
        severity: 'low',
        section: 'skills',
        evidence: `"${generic}" is used in summary/bullets, but the ` +
          `named system (${namedInSkills.join(', ')}) appears only ` +
          'in the skills list, never in a bullet.',
        explanation: 'Skills-list-only naming is claimed, not ' +
          'proven: the bullet still forces the reviewer to guess ' +
          `whether the ${generic} work was in ${namedInSkills[0]} ` +
          'or another system entirely.',
        confirmQuestion: `Was the ${generic} work in your bullets ` +
          `done in ${namedInSkills.join(' / ')}? If yes we name it ` +
          'in the bullet; if not, which system was it?',
      })
      continue
    }
    if (namedInSkills.length) continue // generic+named paired in skills
    add({
      type: 'generic_system_unnamed',
      severity: inBody ? 'medium' : 'low',
      section: inBody ? 'experience' : 'skills',
      evidence: `"${generic}" is named as a category but no actual ` +
        `${generic} system (${named.slice(0, 5).join(', ')}, …) ` +
        `appears anywhere on the resume.`,
      explanation: `Hiring managers screen for the system they run. ` +
        `Generic "${generic}" forces them to guess whether you have ` +
        `touched theirs, and keyword filters for the named system ` +
        `miss you entirely.`,
      confirmQuestion: `Which ${generic} system(s) did you actually ` +
        `work in (e.g. ${named.slice(0, 4).join(', ')})? We will name ` +
        `only the ones you confirm.`,
    })
  }

  // ---- domain vocabulary depth -----------------------------------
  let vocabStats = null
  if (domainVocab.length) {
    const proven = domainVocab.filter((t) => hasTerm(bodyText, t))
    const claimedOnly = domainVocab.filter((t) =>
      !hasTerm(bodyText, t) && hasTerm(skillsText, t))
    const missing = domainVocab.filter((t) =>
      !hasTerm(bodyText, t) && !hasTerm(skillsText, t))
    vocabStats = {
      total: domainVocab.length, proven, claimedOnly, missing,
    }
    if (proven.length / domainVocab.length < 0.34) {
      add({
        type: 'domain_vocab_depth_missing',
        severity: proven.length === 0 ? 'high' : 'medium',
        section: 'experience',
        evidence: `Only ${proven.length}/${domainVocab.length} ` +
          `${domain || 'domain'} depth terms appear in summary/bullets` +
          (proven.length ? ` (${proven.join(', ')})` : '') +
          `. Missing from bullets: ${[...claimedOnly, ...missing].join(', ')}.`,
        explanation: 'The resume claims the domain but does not speak ' +
          'its working language in the bullets. Practitioners read ' +
          'that as adjacent experience, not domain depth — the ' +
          'skills list cannot carry it alone.',
        confirmQuestion: 'Which of these did you genuinely work ' +
          `with — ${[...claimedOnly, ...missing].join(', ')}? For each ` +
          'one you confirm, tell us where (which role/project) so it ' +
          'lands in a bullet, not just the skills list.',
      })
    }
    if (claimedOnly.length >= 2) {
      add({
        type: 'domain_vocab_claimed_not_proven',
        severity: 'low',
        section: 'skills',
        evidence: `In skills list only, never in a bullet: ` +
          `${claimedOnly.join(', ')}.`,
        explanation: 'Skills-list-only terms are claimed, not proven. ' +
          'Reviewers and ATS screeners both weight bullet evidence ' +
          'over list membership.',
        confirmQuestion: `Where did you use ${claimedOnly.join(', ')} ` +
          'in real work? One concrete example each is enough.',
      })
    }
  }

  // ---- projects: off-target / weak --------------------------------
  const RESULT_RE =
    /(\d+(?:\.\d+)?\s*%|\$\s?\d|\b\d[\d,]*\+?\s*(records|rows|users|customers|SKUs|documents|images|requests|transactions|categories|datasets?|samples|patients|claims|suppliers|vendors|stores|locations|sites|accounts|orders|products|warehouses|facilities|employees|members)\b|\baccuracy\b|\bprecision\b|\brecall\b|\bF1\b|\bAUC\b|\breduced\b|\bimproved\b|\bincreased\b|\bsaved\b)/i
  for (const p of r.projects) {
    const pText = [p.title, p.techStack, ...p.bullets].join('\n')
    const onDomain = domainKeywords.length
      ? domainKeywords.some((k) => hasTerm(pText, k)) : true
    let offTarget = null
    if (domainKeywords.length && !onDomain) {
      for (const [label, signals] of Object.entries(OTHER_DOMAIN_SIGNALS)) {
        const hits = signals.filter((s) => hasTerm(pText, s))
        if (hits.length >= 2) { offTarget = { label, hits }; break }
      }
    }
    if (offTarget) {
      add({
        type: 'off_target_project',
        severity: 'medium',
        section: 'projects',
        evidence: `"${p.title}" — ${offTarget.label} signals ` +
          `(${offTarget.hits.join(', ')}), zero ${domain || 'target-domain'} ` +
          `keywords. ${clip(p.bullets[0] || '', 130)}`,
        explanation: 'This project argues for a different job than ' +
          'the target role. It dilutes the domain story and invites ' +
          'the reviewer to reclassify the candidate.',
        confirmQuestion: `Keep "${p.title}", reposition it toward ` +
          `${domain || 'the target domain'}, or replace it with an ` +
          'on-domain project? If it stays, what result did it produce?',
      })
      continue // off-target is the bigger call; don't also call it weak
    }
    if (!RESULT_RE.test(pText)) {
      add({
        type: 'weak_project_no_result',
        severity: 'medium',
        section: 'projects',
        evidence: `"${p.title}" — no data size, no model/result ` +
          `metric, no outcome number in ${p.bullets.length} bullet(s). ` +
          clip(p.bullets[0] || '', 130),
        explanation: 'A project with no size, no result and no ' +
          'decision it informed reads as a tutorial exercise, ' +
          'however real the work was.',
        confirmQuestion: `For "${p.title}": how much data, which ` +
          'model/approach won, and what was the result (metric, ' +
          'finding, or decision it changed)?',
      })
    }
  }

  // ---- density: long bullets / too many bullets -------------------
  for (const role of r.roles) {
    const dense = role.bullets.filter((b) => {
      const words = b.split(/\s+/).filter(Boolean).length
      const clauses = b.split(/[,;]/).length
      return words > 28 || (words > 24 && clauses > 3)
    })
    if (dense.length) {
      add({
        type: 'dense_bullets',
        severity: dense.length >= 3 ? 'medium' : 'low',
        section: 'experience',
        evidence: `${role.company}: ${dense.length}/${role.bullets.length} ` +
          `bullets run long (>28 words or clause-stacked). Longest: ` +
          `"${clip(dense.sort((a, b) => b.length - a.length)[0], 150)}"`,
        explanation: 'Dense bullets bury the result mid-sentence; ' +
          'recruiters skim first lines and miss the impact entirely.',
        owner: 'pipeline',
        confirmQuestion: 'No fact needed — pipeline can split/trim ' +
          'these. Confirm only if a clause carries a fact that must ' +
          'not be cut.',
      })
    }
    if (role.bullets.length > 6) {
      add({
        type: 'too_many_bullets',
        severity: 'low',
        section: 'experience',
        evidence: `${role.company} (${role.role}) carries ` +
          `${role.bullets.length} bullets; 4-6 strong ones read ` +
          `better than ${role.bullets.length} mixed ones.`,
        explanation: 'Past six bullets, each additional one dilutes ' +
          'the strongest results and signals inability to prioritise.',
        owner: 'pipeline',
        confirmQuestion: 'Which 5-6 results at ' +
          `${role.company} matter most for the target role? The rest ` +
          'can merge or drop.',
      })
    }
  }

  // ---- consulting role, no client/industry context ----------------
  for (const role of r.roles) {
    const firm = CONSULTING_COMPANIES.find((c) =>
      hasTerm(role.company, c))
    if (!firm) continue
    if (CLIENT_CONTEXT_RE.test(roleText(role))) continue
    // "Collabera / Bank of America" style: client in the company line.
    if (role.company.includes('/')) continue
    add({
      type: 'consulting_context_missing',
      severity: 'low',
      section: 'experience',
      evidence: `${role.role} at ${role.company} (${role.dates}) — ` +
        'no client type or industry named in title or bullets.',
      explanation: 'For consulting/agency roles the client context ' +
        'is half the credibility: same work at a retailer, a bank ' +
        'and a manufacturer reads as three different candidates.',
      confirmQuestion: `At ${role.company}, what type of client / ` +
        'industry was this for (no confidential name needed — ' +
        'e.g. "a national retailer", "a healthcare payer")?',
    })
  }

  // ---- dollar impact absent despite % claims ----------------------
  const distinctPercents = new Set(percentClaims.map((c) => c.value))
  if (distinctPercents.size >= 3 && !/\$\s?\d/.test(allText)) {
    add({
      type: 'dollar_impact_missing',
      severity: 'low',
      section: 'experience',
      evidence: `${distinctPercents.size} distinct % claims ` +
        `(${[...distinctPercents].sort((a, b) => b - a).join('%, ')}%) ` +
        'and not one dollar figure anywhere on the resume.',
      explanation: 'Percentages without money leave the business ' +
        'size of the work unjudgeable. One honest dollar anchor ' +
        '(inventory value, cost avoided, revenue touched) outweighs ' +
        'several more percentages.',
      confirmQuestion: 'Can any result be sized in dollars — ' +
        'inventory value reduced, cost avoided, spend/revenue your ' +
        'work touched? Ranges are fine; we will not invent a figure.',
    })
  }

  // ---- awkward keyword phrasing (paddingGuard reuse) --------------
  const labelOpts = options.labels || []
  const scanPadding = (text, section, where) => {
    // "was followed by" is owned by the causality rule above;
    // paddingGuard flags it too, but one fault per problem.
    const issues = paddingIssuesFor(text, labelOpts)
      .filter((i) => !/followed by/i.test(i.phrase))
    if (!issues.length) return
    add({
      type: 'awkward_keyword_phrasing',
      severity: 'low',
      section,
      evidence: `[${where}] ${issues.map((i) =>
        `"${i.phrase}" (${i.pattern})`).join('; ')} in: ` +
        `"${clip(text, 140)}"`,
      explanation: 'Keyword labels stapled onto the sentence read as ' +
        'padding written for a filter, not work a practitioner did.',
      owner: 'pipeline',
      confirmQuestion: 'No fact needed — pipeline rewrites these ' +
        'naturally or drops the label.',
    })
  }
  scanPadding(r.summary, 'summary', 'summary')
  r.roles.forEach((role) => role.bullets.forEach((b) =>
    scanPadding(b, 'experience', role.company)))
  r.projects.forEach((p) => p.bullets.forEach((b) =>
    scanPadding(b, 'projects', p.title)))

  // ---- v10/F rules, critic-hardened (E/F testing review) --------
  // A/B wording without controlled-method evidence: a before/after
  // comparison is not an A/B test. Variants AB/A-B/A / B/split +
  // tests/testing/experiments/tested/analysis/methodology all count,
  // in summary, role bullets, project bullets and skills. Evidence
  // must sit in the SAME text unit (a skills-row "Randomized
  // trials" never suppresses a bullet claim) and must not be
  // negated ("assignment was not randomized" is not evidence).
  const AB_CLAIM =
    /\b(?:a\s*\/\s*b|a-b|ab|split)[\s-]*(?:tests?|testing|experiments?|tested|analysis|methodology)\b/i
  const AB_SKILL =
    /(?:\b(?:a\s*\/\s*b|a-b|ab|split)\b[^,;]{0,30}?\b(?:tests?|testing|experiments?)\b)|(?:\(\s*a\s*\/\s*b\s*\))/i
  const controlledIn = (text) => {
    const t = String(text || '')
    for (const m of t.matchAll(
      /randomi[sz]ed|controlled (?:experiment|trial|test)|random assignment/gi)) {
      const before = t.slice(Math.max(0, m.index - 48), m.index)
      if (/\b(?:not|no|never|without|non)[-\s]+(?:\w+[-\s]+){0,3}$/i.test(before)) continue
      if (/\bwas not\s*$/i.test(before)) continue
      return true
    }
    return false
  }
  const abHits = []
  const scanAb = (text, where) => {
    if (text && AB_CLAIM.test(text) && !controlledIn(text)) {
      abHits.push(`[${where}] "${clip(text, 120)}"`)
    }
  }
  scanAb(r.summary, 'summary')
  r.roles.forEach((role) => role.bullets.forEach((b) => scanAb(b, role.company)))
  r.projects.forEach((proj) => proj.bullets.forEach((b) => scanAb(b, proj.title)))
  const bulletControlled = [...r.roles.flatMap((x) => x.bullets),
    ...r.projects.flatMap((x) => x.bullets), r.summary || '']
    .some((t) => controlledIn(t))
  r.skills.forEach((sk) => {
    if (AB_SKILL.test(sk) && !bulletControlled) {
      abHits.push(`[skills] "${sk}"`)
    }
  })
  if (abHits.length) {
    add({
      type: 'ab_test_without_controlled_method',
      severity: 'medium', section: 'experience',
      evidence: abHits.join('; '),
      explanation: 'A/B test wording with no randomized/controlled ' +
        'assignment in the same bullet reads as an inflated method ' +
        'claim; a before/after comparison with t-tests is hypothesis ' +
        'testing, not an A/B test.',
      owner: 'pipeline',
      confirmQuestion: 'Was there randomized assignment (true A/B ' +
        'test), or a before/after comparison? We will word the ' +
        'method exactly as it was run.',
    })
  }
  // Summary claims: present-perfect results, plain past result
  // claims ("Forecasting models improved accuracy." — no %, no
  // have/has), and % repeats of bullets (YOE owned above).
  if (r.summary) {
    const pp = r.summary.match(
      /\b(?:have|has)\s+(?:improved|increased|reduced|cut|delivered|driven|grown|lowered|raised)\b[^.]*/i)
    const plainResult = r.summary.match(
      /\b(?:models?|forecasting|dashboards?|pipelines?|automation|reporting|analytics)\b[^.]{0,48}?\b(?:improved|increased|reduced|cut|lowered|raised|delivered|drove)\b[^.]*/i) ||
      r.summary.match(
        /\b(?:improved|increased|reduced|cut|lowered|raised)\s+(?:\w+\s+){0,2}?(?:accuracy|efficiency|errors?|inventory|costs?|time|effort)\b[^.]*/i)
    const bulletPcts = new Set(bulletText.match(/\d+(?:\.\d+)?%/g) || [])
    const summaryPcts = r.summary.match(/\d+(?:\.\d+)?%/g) || []
    const repeats = summaryPcts.filter((x) => bulletPcts.has(x))
    if (pp || plainResult || repeats.length) {
      add({
        type: 'summary_claim_check',
        severity: 'low', section: 'summary',
        evidence: `"${clip(r.summary, 180)}"` +
          (repeats.length ? ` — repeats bullet %: ${[...new Set(repeats)].join(', ')}` : ''),
        explanation: 'Summary repeats finished bullet results ' +
          'instead of positioning; numbers belong once, in the ' +
          'bullet, with their baseline.',
        owner: 'pipeline',
        confirmQuestion: 'No fact needed — pipeline tightens the ' +
          'summary to positioning and drops the repeated results.',
      })
    }
  }
  // Tense: past-role bullets past tense throughout — opener AND
  // second clause ("Created dashboards and build reports"). Broad
  // present-verb forms: base, -s/-es, opener -ing ("Building…",
  // "Owns…", "Delivers…"). Gerund participle clauses after a comma
  // ("Flagged…, tracing…") are not tense errors and never flag.
  const PRESENT_VERBS = ('automate build design run test own query tune ' +
    'develop create lead manage analyze analyse write combine flag ' +
    'compare forecast document gather maintain version explore replace ' +
    'train use apply deliver support partner work drive present ' +
    'prepare produce provide coordinate collaborate monitor track ' +
    'review update implement improve reduce increase handle own ' +
    'segment script consolidate migrate validate reconcile schedule ' +
    'generate extract transform load publish deploy configure').split(' ')
  const presentForms = new Set()
  const ingForms = new Set()
  for (const v of PRESENT_VERBS) {
    presentForms.add(v)
    presentForms.add(v + 's')
    if (/(?:s|x|ch|sh)$/.test(v)) presentForms.add(v + 'es')
    if (/[^aeiou]y$/.test(v)) presentForms.add(v.slice(0, -1) + 'ies')
    ingForms.add((v.endsWith('e') && !v.endsWith('ee') ? v.slice(0, -1) : v) + 'ing')
  }
  const openerOf = (seg) => (String(seg || '').trim()
    .replace(/^(?:and|then|also)\s+/i, '').match(/^[A-Za-z]+/) || [''])[0]
    .toLowerCase()
  r.roles.forEach((role) => {
    if (/present/i.test(role.dates)) return
    role.bullets.forEach((b) => {
      const segments = String(b).split(/;|\band\s+(?=[A-Za-z]+\b)/)
      const bad = segments.some((seg, idx) => {
        const opener = openerOf(seg)
        if (!opener) return false
        if (idx === 0) return presentForms.has(opener) || ingForms.has(opener)
        // Infinitive coordination ("to extract and validate") is
        // not a present-tense clause.
        if (/\bto\s+[A-Za-z]+\s*$/.test(segments[idx - 1])) return false
        return presentForms.has(opener)
      })
      if (bad) {
        add({
          type: 'tense_mismatch_past_role',
          severity: 'low', section: 'experience',
          evidence: `[${role.company} ${role.dates}] "${clip(b, 120)}"`,
          explanation: 'Past-role bullet uses present tense (opener ' +
            'or second clause); finished roles read past throughout.',
          owner: 'pipeline',
          confirmQuestion: 'No fact needed — pipeline fixes tense.',
        })
      }
    })
  })
  // Hindi words leaking into output ("[ERP naam]" in E) plus the
  // placeholder English-only allowlist: bracket contents may only
  // carry known English placeholder vocabulary, acronyms and X/Y/N
  // — any other lowercase token (jankari, bharen, daalo, kaun…)
  // flags, so new Hinglish cannot slip past a wordlist. Raw resume
  // is scanned because placeholders strip from normalised text.
  const rawText = (() => {
    const parts = []
    const walk = (v) => {
      if (typeof v === 'string') parts.push(v)
      else if (Array.isArray(v)) v.forEach(walk)
      else if (v && typeof v === 'object') Object.values(v).forEach(walk)
    }
    walk(resume || {})
    return parts.join('\n')
  })()
  const hindi = rawText.match(
    /\b(naam|bharna|bharo|bharen|likho|likhna|kitna|kitne|kahan|kaunsa|kaun|jankari|daalo|daalna|karo|karna|kya|hai|hain|nahi|mat|kab|kaise|yeh|woh|aur|bhi|mein|apna|apni|tumhara|sirf|wahi|batao|chahiye|wala|wali)\b/i)
  const PLACEHOLDER_ALLOW = new Set(('forecast accuracy mape wape x y n over period excess ' +
    'inventory about what it measures only if disclosable erp name ' +
    'discrepancies unit per runtime intern part time applicable on ' +
    'delivery across orders reporting errors adopted result changed ' +
    'dataset size rows metric confirm data use terms to from before ' +
    'after baseline count value cost savings revenue users hours ' +
    'minutes seconds days weeks months quarter year system tool ' +
    'client industry location role title company project link url ' +
    'email phone number date dates degree school certification ' +
    'skill skills experience summary headline add insert enter fill ' +
    'replace remove delete keep write state name names type types ' +
    'if true false yes no not applicable na tbd pending verify ' +
    'check update your the a an of in for with and or').split(' '))
  let bracketLeak = null
  for (const m of rawText.matchAll(/\[([^\]]{1,120})\]/g)) {
    for (const tok of m[1].split(/[^A-Za-z]+/).filter(Boolean)) {
      if (/^[A-Z][A-Z0-9]*$/.test(tok)) continue // acronym / X / Y / N
      if (PLACEHOLDER_ALLOW.has(tok.toLowerCase())) continue
      bracketLeak = tok
      break
    }
    if (bracketLeak) break
  }
  if (hindi || bracketLeak) {
    add({
      type: 'hindi_word_in_output',
      severity: 'medium', section: 'summary',
      evidence: hindi
        ? `Hindi word "${hindi[0]}" in resume output/placeholder text.`
        : `Non-English placeholder token "${bracketLeak}" (English-only allowlist).`,
      explanation: 'Candidate-review placeholders and resume text ' +
        'are English only; a Hindi/internal word reads as an ' +
        'internal note leaked to the candidate/employer.',
      owner: 'pipeline',
      confirmQuestion: 'No fact needed — pipeline rewrites in English.',
    })
  }


  // ---- v11/G Alekya universal WHY rules (no quotas) -------------
  // Headline search words: a tool segment must be bullet-proven;
  // Senior/Lead with no role title carrying it is inflation.
  if (r.headline) {
    const segs = r.headline.split('|').map((x) => x.trim()).filter(Boolean)
    const senior = segs[0]?.match(/^(senior|lead|principal|staff)\b/i)
    if (senior && !r.roles.some((role) =>
      new RegExp(`\\b${senior[1]}\\b`, 'i').test(role.role))) {
      add({ type: 'senior_title_inflation', severity: 'medium',
        section: 'summary', evidence: `"${clip(r.headline, 120)}"`,
        explanation: 'Headline claims a seniority no role title carries; copied senior confidence reads inflated in screening.',
        owner: 'pipeline',
        confirmQuestion: 'No fact needed — pipeline strips the seniority word unless a role title proves it.' })
    }
    const skillSet = new Set(r.skills.map((x) =>
      x.replace(/\s*\([^)]*\)\s*$/, '').trim().toLowerCase()))
    const unprovenTools = segs.slice(1).filter((seg) =>
      skillSet.has(seg.toLowerCase()) &&
      !bulletText.toLowerCase().includes(seg.toLowerCase()) &&
      !r.projects.some((pr) => `${pr.title} ${pr.techStack}`.toLowerCase()
        .includes(seg.toLowerCase())))
    if (unprovenTools.length) {
      add({ type: 'headline_tool_unproven', severity: 'medium',
        section: 'summary',
        evidence: `Headline tool(s) with no bullet/project proof: ${unprovenTools.join(', ')}`,
        explanation: 'Headline tools are search words; an unproven one promises proof the bullets never deliver.',
        owner: 'pipeline',
        confirmQuestion: 'No fact needed — pipeline drops the unproven headline tool or the candidate confirms hands-on proof.' })
    }
  }
  // Metric attachment: % must name its object.
  const unattached = [...r.roles.flatMap((x) => x.bullets),
    ...r.projects.flatMap((x) => x.bullets)]
    .flatMap((b) => metricAttachmentIssues(b))
  if (unattached.length) {
    add({ type: 'metric_without_named_object', severity: 'low',
      section: 'experience', evidence: unattached.slice(0, 3).join('; '),
      explanation: 'A percentage with no named object cannot be judged or defended; attach it to what moved, or use a true scale number.',
      owner: 'pipeline',
      confirmQuestion: 'What exactly did that percentage move, from what to what?' })
  }
  // Project honesty label mismatch: personal label on client/work/
  // capstone signal, or project-only work dressed as experience.
  for (const pr of r.projects) {
    const hay = `${pr.title} ${pr.bullets.join(' ')}`
    if (/\(personal project\)/i.test(pr.title) &&
        /\b(?:capstone|course project|client project|freelance|built for (?:a|the) client)\b/i.test(hay)) {
      add({ type: 'project_label_mismatch', severity: 'medium',
        section: 'projects', evidence: `"${clip(pr.title, 120)}"`,
        explanation: 'Project is labelled Personal but its own text shows client/capstone/course work; the honesty label must match the truth.',
        owner: 'candidate',
        confirmQuestion: 'Was this a personal, client, capstone or work project? We will label it exactly.' })
    }
  }
  // Summary learning tail honesty: project-only area claimed as
  // work experience in the summary.
  if (r.summary) {
    const workText = r.roles.flatMap((x) => x.bullets).join(' ').toLowerCase()
    for (const area of ['Generative AI', 'Machine Learning', 'RAG']) {
      const areaEvidence = area === 'Generative AI'
        ? /generative ai|\brag\b|\bllm\b/i : new RegExp(area, 'i')
      const inProject = r.projects.some((pr) =>
        areaEvidence.test(`${pr.title} ${pr.techStack} ${pr.bullets.join(' ')}`))
      if (!inProject || workText.includes(area.toLowerCase())) continue
      if (!r.summary.toLowerCase().includes(area.toLowerCase())) continue
      const honest = new RegExp(`${area}[^.]{0,60}(?:personal project|currently learning|learning)`, 'i')
      const claimed = new RegExp(`(?:experience|expertise|proficient|skilled|delivered|built)[^.]{0,48}${area}`, 'i')
      if (claimed.test(r.summary) && !honest.test(r.summary)) {
        add({ type: 'summary_learning_claimed_as_experience',
          severity: 'medium', section: 'summary',
          evidence: `"${clip(r.summary, 180)}"`,
          explanation: `"${area}" appears only in projects but the summary claims it as work experience; an honest learning/personal tail keeps trust and still carries the search word.`,
          owner: 'pipeline',
          confirmQuestion: 'No fact needed — pipeline labels it personal/learning unless work proof exists.' })
      }
    }
  }
  // Bullet order + role weight: sanity only, never a quota. Flag
  // only a clear inversion (weak opener bullet, much stronger
  // proof buried below; older role heavier AND weaker).
  for (const role of r.roles) {
    if (role.bullets.length < 3) continue
    const scores = role.bullets.map(bulletStrengthScore)
    if (Math.max(...scores.slice(1)) - scores[0] >= 5) {
      add({ type: 'bullet_order_weak_first', severity: 'low',
        section: 'experience',
        evidence: `[${role.company}] first bullet scores ${scores[0]}, strongest below scores ${Math.max(...scores)}: "${clip(role.bullets[0], 100)}"`,
        explanation: 'Recruiters read top-down; the strongest proof should open the role.',
        owner: 'pipeline',
        confirmQuestion: 'No fact needed — pipeline orders bullets strongest-first.' })
    }
  }
  const weight = roleWeightSanity(r.roles)
  if (weight?.inverted) {
    const avg = (role) => role.bullets.length
      ? role.bullets.reduce((a, b) => a + bulletStrengthScore(b), 0) / role.bullets.length : 0
    const olderWeaker = r.roles.slice(1).some((role) =>
      role.bullets.length > r.roles[0].bullets.length && avg(role) < avg(r.roles[0]))
    if (olderWeaker) {
      add({ type: 'role_weight_inverted', severity: 'low',
        section: 'experience',
        evidence: `Bullet counts by role: ${weight.counts.join(' / ')}`,
        explanation: weight.note, owner: 'pipeline',
        confirmQuestion: 'No fact needed — shape follows relevance; nothing is padded or trimmed to a count.' })
    }
  }
  // Skills wall proof: entries with no bullet/project evidence.
  const unprovenSkills = unprovenSkillEntries(r.skills,
    `${bulletText} ${r.projects.map((pr) => `${pr.title} ${pr.techStack}`).join(' ')}`)
  if (unprovenSkills.length) {
    add({ type: 'skills_wall_unproven_entries', severity: 'low',
      section: 'skills',
      evidence: `No bullet/project evidence: ${unprovenSkills.slice(0, 8).join(', ')}`,
      explanation: 'A dense categorized wall works only when entries are bullet-proven; unproven entries are interview traps. Density is earned, not a count target.',
      owner: 'candidate',
      confirmQuestion: 'Which of these have you used hands-on, and where? Unproven ones come off the wall.' })
  }

  // ---- assemble ----------------------------------------------------
  const sevRank = { high: 0, medium: 1, low: 2 }
  faults.sort((a, b) => sevRank[a.severity] - sevRank[b.severity])
  faults.forEach((f, i) => { f.id = `F${i + 1}` })
  const summary = {
    high: faults.filter((f) => f.severity === 'high').length,
    medium: faults.filter((f) => f.severity === 'medium').length,
    low: faults.filter((f) => f.severity === 'low').length,
    total: faults.length,
  }
  return {
    faults,
    summary,
    confirmQuestions: [...new Set(faults.map((f) => f.confirmQuestion))],
    meta: {
      domain: domain || null,
      totalJobMonths,
      outsideDegreeMonths,
      domainMonths,
      yoeClaim,
      overlaps: overlaps.map((o) => ({
        company: o.role.company, degree: o.edu.degree,
        months: o.months, labelled: o.labelled,
      })),
      vocab: vocabStats,
      percentClaimCount: percentClaims.length,
    },
  }
}

// ------------------------------------------------------------------
// LLM critic seat: brief + schema + validator. No live call here —
// the caller runs the model (OpenRouter lane, capped, shadow first)
// and passes raw output to validateFaultCriticOutput.
// ------------------------------------------------------------------

export const FAULT_CRITIC_SCHEMA = {
  type: 'object',
  required: ['faults'],
  properties: {
    faults: {
      type: 'array',
      maxItems: 12,
      items: {
        type: 'object',
        required: ['type', 'severity', 'evidence', 'whyItHurts',
          'confirmQuestion', 'resolution'],
        properties: {
          type: { type: 'string', minLength: 3 },
          severity: { enum: ['high', 'medium', 'low'] },
          evidence: {
            type: 'string',
            description: 'Verbatim quote from the resume. ' +
              'Paraphrased or invented evidence is rejected.',
          },
          whyItHurts: { type: 'string' },
          confirmQuestion: {
            type: 'string',
            description: 'Question that gets the missing fact from ' +
              'the candidate. Never state the fact yourself.',
          },
          resolution: {
            enum: ['fixableByPipeline', 'candidateFact'],
            description: 'fixableByPipeline = wording/structure fix ' +
              'needing no new fact. candidateFact = only the ' +
              'candidate can supply the missing fact.',
          },
        },
      },
    },
  },
}

export function buildFaultCriticBrief(resume, ruleFaults = [], domain = '') {
  const r = normalizeResumeForFaults(resume)
  const resumeText = [
    r.headline && `HEADLINE: ${r.headline}`,
    r.summary && `SUMMARY:\n${r.summary}`,
    r.skills.length && `SKILLS: ${r.skills.join(' • ')}`,
    ...r.roles.map((role) =>
      `ROLE: ${role.role} | ${role.company} | ${role.dates}\n` +
      role.bullets.map((b) => `- ${b}`).join('\n')),
    ...r.projects.map((p) =>
      `PROJECT: ${p.title} | ${p.techStack}\n` +
      p.bullets.map((b) => `- ${b}`).join('\n')),
    ...r.education.map((e) =>
      `EDUCATION: ${e.degree}, ${e.school} | ${e.dates}`),
  ].filter(Boolean).join('\n\n')

  const alreadyFound = (ruleFaults || []).map((f) =>
    `- [${f.type}] ${clip(f.evidence, 160)}`).join('\n') || '- (none)'

  const system = [
    'You are a blind resume reviewer for a career product. You read',
    'the resume cold, the way a sceptical hiring manager would, and',
    'report only faults that would make that manager trust the',
    'candidate less or shortlist them less.',
    '',
    'A deterministic rule engine has ALREADY reported the faults',
    'listed under ALREADY FOUND. Do NOT repeat, rephrase or re-count',
    'them. Your job is only what rules cannot judge:',
    '- tone and credibility (overclaiming voice, buzzword fog,',
    '  inconsistent seniority signals)',
    '- domain-depth judgement (does this read like a practitioner',
    '  of the target domain, or an adjacent generalist?)',
    '- attribution and ownership nuance the rules missed',
    '- narrative gaps (career story that does not add up,',
    '  unexplained pivots, title/scope inflation)',
    '- awkward or unnatural phrasing a practitioner would not write',
    '',
    'Hard rules:',
    '- Evidence must be a VERBATIM quote from the resume.',
    '- Never invent a candidate fact. If a fault needs a fact only',
    '  the candidate knows, resolution is "candidateFact" and',
    '  confirmQuestion asks for it.',
    '- If the resume has no further faults, return {"faults": []}.',
    '  An empty list is a valid, respected answer; padding the list',
    '  with trivia is a failure.',
    '- At most 12 faults, most damaging first.',
    '',
    'Return ONLY JSON matching this schema:',
    JSON.stringify(FAULT_CRITIC_SCHEMA, null, 2),
  ].join('\n')

  const user = [
    `TARGET DOMAIN: ${domain || '(not specified)'}`,
    '',
    'ALREADY FOUND BY RULES (do not repeat):',
    alreadyFound,
    '',
    'RESUME:',
    resumeText,
  ].join('\n')

  return { system, user, schema: FAULT_CRITIC_SCHEMA }
}

const normText = (s) => String(s || '').toLowerCase()
  .replace(/[^a-z0-9%]+/g, ' ').trim()
const tokenSet = (s) => new Set(normText(s).split(' ').filter(Boolean))
function tokenOverlap(a, b) {
  const A = tokenSet(a)
  const B = tokenSet(b)
  if (!A.size || !B.size) return 0
  let hit = 0
  for (const t of A) if (B.has(t)) hit += 1
  return hit / Math.min(A.size, B.size)
}

/**
 * Validate raw critic output (string JSON or object).
 * Drops — with reasons — faults that are malformed, duplicate a
 * rule fault (same type + overlapping evidence), or quote evidence
 * that is not in the resume (ungrounded / invented).
 * Returns { ok, faults, dropped: [{fault, reason}], errors: [] }
 * with faults normalised to the report shape
 * (owner: 'candidate'|'pipeline').
 */
// Critic type synonyms -> rule type. The critic writes types in
// its own words ("unanchored_percent", "missing_baseline"); a
// duplicate check that is type-exact lets the same fault through
// twice (critic P1).
const FAULT_TYPE_SYNONYMS = {
  unanchored_percent: 'percent_without_baseline',
  missing_baseline: 'percent_without_baseline',
  percent_no_baseline: 'percent_without_baseline',
  percentage_without_baseline: 'percent_without_baseline',
  no_baseline: 'percent_without_baseline',
  attribution_shift: 'attribution_mismatch',
  ownership_mismatch: 'attribution_mismatch',
  overlap_unlabelled: 'degree_overlap_unlabelled',
  degree_overlap: 'degree_overlap_unlabelled',
  unlabelled_overlap: 'degree_overlap_unlabelled',
  yoe_mismatch: 'yoe_claim_mismatch',
  years_claim_mismatch: 'yoe_claim_mismatch',
  experience_claim_mismatch: 'yoe_claim_mismatch',
  generic_system: 'generic_system_unnamed',
  unnamed_system: 'generic_system_unnamed',
  system_not_named: 'generic_system_unnamed',
  weak_project: 'weak_project_no_result',
  off_target: 'off_target_project',
  dense_bullet: 'dense_bullets',
  long_bullets: 'dense_bullets',
  awkward_phrasing: 'awkward_keyword_phrasing',
  keyword_padding: 'awkward_keyword_phrasing',
  causality: 'causality_unclear',
  unclear_causality: 'causality_unclear',
  no_dollar_impact: 'dollar_impact_missing',
  missing_dollar_impact: 'dollar_impact_missing',
  consulting_context: 'consulting_context_missing',
  vocab_depth: 'domain_vocab_depth_missing',
  domain_vocabulary_missing: 'domain_vocab_depth_missing',
}
const canonicalFaultType = (t) => {
  const key = String(t || '').toLowerCase().trim()
    .replace(/[\s-]+/g, '_')
  return FAULT_TYPE_SYNONYMS[key] || key
}

export function validateFaultCriticOutput(raw, context = {}) {
  const errors = []
  const dropped = []
  let parsed = raw
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, ''))
    } catch {
      return {
        ok: false, faults: [], dropped,
        errors: ['critic output is not valid JSON'],
      }
    }
  }
  if (!parsed || typeof parsed !== 'object' ||
    !Array.isArray(parsed.faults)) {
    return {
      ok: false, faults: [], dropped,
      errors: ['critic output has no faults array'],
    }
  }
  const ruleFaults = (context.ruleFaults || [])
    .filter((rf) => rf && typeof rf === 'object')
  const resumeNorm = context.resume
    ? normText(JSON.stringify(normalizeResumeForFaults(context.resume)))
    : null

  const faults = []
  // Iterate ALL returned faults (not slice(0,12)): identical
  // repeats dedupe first, then the 12 cap applies to KEPT faults.
  for (const f of parsed.faults) {
    // Null / non-object entries must drop, never throw — one bad
    // LLM entry cannot crash the whole validation (critic P1).
    if (!f || typeof f !== 'object' || Array.isArray(f)) {
      dropped.push({ fault: f ?? null, reason: 'malformed: not an object' })
      errors.push('critic returned a malformed (non-object) fault')
      continue
    }
    const resolution = f.resolution ||
      (f.fixableByPipeline ? 'fixableByPipeline'
        : f.candidateFact ? 'candidateFact' : null)
    const bad = typeof f.type !== 'string' || !f.type.trim() ||
      !['high', 'medium', 'low'].includes(f.severity) ||
      typeof f.evidence !== 'string' || !f.evidence.trim() ||
      typeof f.whyItHurts !== 'string' || !f.whyItHurts.trim() ||
      typeof f.confirmQuestion !== 'string' ||
      !f.confirmQuestion.trim() ||
      !['fixableByPipeline', 'candidateFact'].includes(resolution)
    if (bad) {
      dropped.push({ fault: f, reason: 'malformed: missing/invalid field' })
      errors.push('critic returned a malformed fault (dropped)')
      continue
    }
    // One-word / fragment evidence ("inventory", "SAP inventory
    // reports") grounds nothing: require a real quote.
    const evidenceWords = normText(f.evidence).split(' ').filter(Boolean)
    if (evidenceWords.length < 4 || f.evidence.trim().length < 20) {
      dropped.push({
        fault: f,
        reason: 'evidence too short to ground a fault ' +
          '(min 4 words / 20 chars)',
      })
      errors.push('critic evidence too short (dropped)')
      continue
    }
    if (resumeNorm && !resumeNorm.includes(normText(f.evidence))) {
      dropped.push({
        fault: f,
        reason: 'evidence is not a verbatim resume quote (ungrounded)',
      })
      errors.push('critic evidence not in resume (dropped)')
      continue
    }
    // Duplicate of a rule fault: same canonical type (synonyms
    // mapped) + overlapping evidence, OR near-identical evidence
    // whatever the type label says.
    const dup = ruleFaults.find((rf) => {
      const overlap = tokenOverlap(rf.evidence, f.evidence)
      return (canonicalFaultType(rf.type) === canonicalFaultType(f.type) &&
        overlap >= 0.35) || overlap >= 0.95
    })
    if (dup) {
      dropped.push({
        fault: f, reason: `duplicates rule fault ${dup.id || dup.type}`,
      })
      continue
    }
    // Intra-critic dedupe: identical repeats (15 copies of one
    // fault) collapse to one kept fault.
    const selfDup = faults.find((kept) => {
      const overlap = tokenOverlap(kept.evidence, f.evidence)
      return normText(kept.evidence) === normText(f.evidence) ||
        (canonicalFaultType(kept.type) === canonicalFaultType(f.type) &&
          overlap >= 0.5)
    })
    if (selfDup) {
      dropped.push({ fault: f, reason: 'duplicate of an earlier critic fault' })
      continue
    }
    if (faults.length >= 12) {
      dropped.push({ fault: f, reason: 'over 12-fault cap' })
      continue
    }
    faults.push({
      type: String(f.type),
      severity: f.severity,
      evidence: String(f.evidence),
      explanation: String(f.whyItHurts),
      confirmQuestion: String(f.confirmQuestion),
      owner: resolution === 'fixableByPipeline' ? 'pipeline' : 'candidate',
      section: String(f.section || 'general'),
      source: 'llm_critic',
    })
  }
  if (parsed.faults.length > 12 &&
    dropped.some((d) => d.reason === 'over 12-fault cap')) {
    errors.push(`critic returned ${parsed.faults.length} faults; capped at 12`)
  }
  // ok=false when anything malformed/ungrounded was dropped (incl.
  // ALL faults malformed); pure duplicate drops stay ok — the
  // critic repeating a rule fault is expected, not an error.
  return { ok: errors.length === 0, faults, dropped, errors }
}

export default {
  detectResumeFaults,
  buildFaultCriticBrief,
  validateFaultCriticOutput,
  FAULT_CRITIC_SCHEMA,
  normalizeResumeForFaults,
  stripCandidatePlaceholders,
  parseDateRange,
  GENERIC_SYSTEMS,
}
