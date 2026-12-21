/**
 * Cause Dossier — structured, PII-redacted evidence bundle for the dynamic
 * (shadow) diagnosis.
 *
 * Pure module: no imports from the rest of the backend, no I/O. Everything
 * the diagnosis LLM is allowed to cite lives here, with stable evidence ids
 * (E1, E2, ...) so the judge can verify every claim against the dossier.
 *
 * Rules:
 *  - Name / email / phone / profile URLs are stripped before anything
 *    leaves this module. Free text is scrubbed for emails, phone numbers
 *    and URLs, and the candidate's own name is replaced when known.
 *  - Missing data is explicit ({ dataAvailable: false, reason }) — the LLM
 *    is told what does NOT exist so it cannot invent findings for it
 *    (most importantly: no LinkedIn URL => no LinkedIn findings, ever).
 *  - The deterministic phase detection is included as a SIGNAL, labelled
 *    as such. It is not the verdict.
 */

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s)]+/gi
const LINKEDIN_RE = /\blinkedin\.com\/[^\s)]+/gi
const DOMAIN_PATH_RE = /\b[a-z0-9-]+\.(?:com|io|dev|me|in|co|net|org|ai)\/[^\s)]+/gi
// Phone-like sequences: 7+ digits with separators / country code.
const PHONE_RE = /(?:\+?\d[\s().-]?){7,}\d/g

export function redactPiiText(text, knownName = '') {
  if (text == null) return ''
  let out = String(text)
  out = out.replace(EMAIL_RE, '[email redacted]')
  out = out.replace(LINKEDIN_RE, '[profile url redacted]')
  out = out.replace(URL_RE, '[url redacted]')
  out = out.replace(DOMAIN_PATH_RE, '[url redacted]')
  out = out.replace(PHONE_RE, (m) => (m.replace(/\D/g, '').length >= 7 ? '[phone redacted]' : m))
  const name = String(knownName || '').trim()
  if (name.length >= 3) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    out = out.replace(new RegExp(escaped, 'gi'), '[candidate]')
    // Also redact individual name parts (first/last) when distinctive.
    for (const part of name.split(/\s+/)) {
      if (part.length >= 3) {
        const p = part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        out = out.replace(new RegExp(`\\b${p}\\b`, 'gi'), '[candidate]')
      } else if (part.length === 2) {
        // Short name parts (Jo, Al, Ed): case-sensitive so common
        // lowercase words survive.
        const p = part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        out = out.replace(new RegExp(`\\b${p}\\b`, 'g'), '[candidate]')
      }
    }
  }
  return out.replace(/\s{2,}/g, ' ').trim()
}

function clip(text, max = 400) {
  const s = String(text || '').trim()
  return s.length <= max ? s : `${s.slice(0, max - 1).trim()}…`
}

function toNumberOrNull(v) {
  if (v == null || v === '') return null
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v === 'object') {
    const raw = v.raw ?? v.value ?? v.rawAnswer
    return toNumberOrNull(raw)
  }
  const range = String(v).match(/(\d+)\s*[–—-]\s*(\d+)/)
  if (range) return Math.round((Number(range[1]) + Number(range[2])) / 2)
  const m = String(v).match(/\d+(?:\.\d+)?/)
  return m ? Number(m[0]) : null
}

function stringList(v, max = 20, redactFn = null) {
  if (!Array.isArray(v)) return []
  return v
    .map((x) => (typeof x === 'string' ? x : x?.name || x?.skill || x?.keyword || ''))
    .map((x) => String(x).trim())
    .filter(Boolean)
    .map((x) => (redactFn ? redactFn(x, 80) : x.slice(0, 80)))
    .filter(Boolean)
    .slice(0, max)
}

function stringListOrNull(v, max = 20, redactFn = null) {
  // Preserve null-vs-empty: "analysis did not run" is not "zero found".
  if (!Array.isArray(v)) return null
  return stringList(v, max, redactFn)
}

const ANSWER_KEYS = [
  'opportunityType', 'targetRole', 'apps30d', 'appsWeek', 'applications90d',
  'targetedMatchPct', 'searchMethods', 'searchStyle', 'externalHelp',
  'outreach', 'referralsMonth', 'recruiterScreens', 'assessments',
  'aiInterviews', 'technicalRounds', 'finalRounds', 'offers', 'joiningStatus',
  'interviews', 'humanScreen', 'DropOffStage', 'biggestChallenge',
  'biggestProblem', 'alreadyTried', 'frustration', 'helpNeed', 'visa',
  'location', 'experience', 'profileStage', 'searchDuration', 'prepLevel',
  'SwitchReason',
]

/**
 * @param {Object} input
 * @param {Object} input.answers        - questionnaire answers (raw)
 * @param {string} input.targetRole
 * @param {Object|null} input.resumeAgent
 * @param {Object|null} input.linkedinAgent
 * @param {Object|null} input.keywordAlignment
 * @param {Object|null} input.funnelStages  - deriveFunnelFromAnswers output / report.funnel_stages
 * @param {Object|null} input.phaseSignal   - deterministic phase detection (signal only)
 * @param {Object|null} input.resumeJson    - canonical resume (counts only, no raw text)
 * @param {string} [input.candidateName]    - used ONLY to redact, never emitted
 */
export function buildCauseDossier(input = {}) {
  const {
    answers = {},
    targetRole = '',
    resumeAgent = null,
    linkedinAgent = null,
    keywordAlignment = null,
    funnelStages = null,
    phaseSignal = null,
    resumeJson = null,
    candidateName = '',
  } = input

  const knownName =
    candidateName ||
    answers?.name ||
    resumeAgent?.candidateSnapshot?.name ||
    resumeJson?.candidate?.name ||
    resumeJson?.candidate_name ||
    resumeJson?.candidateName ||
    linkedinAgent?.fullName ||
    linkedinAgent?.name ||
    ''
  const redact = (t, max) => clip(redactPiiText(t, knownName), max)

  const evidence = []
  const addEvidence = (source, label, value) => {
    if (value == null || value === '' || (Array.isArray(value) && value.length === 0)) return null
    const id = `E${evidence.length + 1}`
    evidence.push({ id, source, label, value })
    return id
  }

  // ── Answers (whitelisted, PII keys never copied) ──────────────────────
  const safeAnswers = {}
  for (const key of ANSWER_KEYS) {
    const v = answers?.[key]
    if (v == null || v === '') continue
    safeAnswers[key] = Array.isArray(v)
      ? v.map((x) => redact(x, 120)).filter(Boolean)
      : typeof v === 'object'
        ? redact(v.raw ?? v.value ?? v.rawAnswer ?? '', 200) || undefined
        : redact(v, 300)
    if (safeAnswers[key] === undefined) delete safeAnswers[key]
  }
  const f90 = answers?.funnel90d && typeof answers.funnel90d === 'object' ? answers.funnel90d : {}

  // ── Funnel (numbers only; null = not reported, never defaulted) ───────
  const funnel = {
    applications90d: toNumberOrNull(funnelStages?.applications90d ?? f90.applications90d ?? answers?.applications90d),
    applications30d: toNumberOrNull(funnelStages?.applications30d ?? answers?.apps30d),
    recruiterScreens90d: toNumberOrNull(funnelStages?.recruiterScreens ?? answers?.recruiterScreens ?? f90.recruiterScreens),
    assessments90d: toNumberOrNull(funnelStages?.assessments ?? answers?.assessments ?? f90.assessments),
    aiInterviews90d: toNumberOrNull(funnelStages?.aiInterviews ?? answers?.aiInterviews ?? f90.aiInterviews),
    technicalRounds90d: toNumberOrNull(funnelStages?.technicalRounds ?? answers?.technicalRounds ?? f90.technicalRounds),
    finalRounds90d: toNumberOrNull(funnelStages?.finalRounds ?? answers?.finalRounds ?? f90.finalRounds),
    offers90d: toNumberOrNull(funnelStages?.offers ?? answers?.offers ?? f90.offers),
    easyApplyPct: toNumberOrNull(funnelStages?.easyApplyPct),
    outreachPerWeek: toNumberOrNull(answers?.outreach),
    referralsPerMonth: redact(answers?.referralsMonth || '', 60) || null,
    targetedMatchPct: redact(
      Array.isArray(answers?.targetedMatchPct) ? answers.targetedMatchPct.join(', ') : answers?.targetedMatchPct || '',
      80
    ) || null,
    searchMethods: stringList(
      Array.isArray(answers?.searchMethods) ? answers.searchMethods : answers?.searchMethods ? [answers.searchMethods] : [],
      10,
      redact
    ),
  }
  const rates = {}
  const pct = (num, den) => (num != null && den != null && den > 0 ? Math.round((num / den) * 1000) / 10 : null)
  rates.appToScreenPct = pct(funnel.recruiterScreens90d, funnel.applications90d)
  rates.screenToTechPct = pct(funnel.technicalRounds90d, funnel.recruiterScreens90d)
  rates.techToFinalPct = pct(funnel.finalRounds90d, funnel.technicalRounds90d)
  rates.finalToOfferPct = pct(funnel.offers90d, funnel.finalRounds90d)
  funnel.rates = rates

  addEvidence('funnel', 'Applications (90d)', funnel.applications90d)
  addEvidence('funnel', 'Recruiter screens (90d)', funnel.recruiterScreens90d)
  addEvidence('funnel', 'Assessments (90d)', funnel.assessments90d)
  addEvidence('funnel', 'Technical rounds (90d)', funnel.technicalRounds90d)
  addEvidence('funnel', 'Final rounds (90d)', funnel.finalRounds90d)
  addEvidence('funnel', 'Offers (90d)', funnel.offers90d)
  addEvidence('funnel', 'Application-to-screen rate %', rates.appToScreenPct)
  addEvidence('funnel', 'Screen-to-technical rate %', rates.screenToTechPct)
  addEvidence('funnel', 'Technical-to-final rate %', rates.techToFinalPct)
  addEvidence('funnel', 'Easy Apply share %', funnel.easyApplyPct)
  addEvidence('answers', 'Work authorization', safeAnswers.visa || null)
  addEvidence('answers', 'Target role', redact(targetRole || safeAnswers.targetRole || '', 120) || null)
  addEvidence('answers', 'Experience (self-reported)', safeAnswers.experience || null)
  addEvidence('answers', 'Biggest challenge (self-reported)', safeAnswers.biggestChallenge || safeAnswers.frustration || null)
  addEvidence('answers', 'Where they say they drop off', safeAnswers.DropOffStage || null)
  addEvidence('answers', 'Already tried', Array.isArray(safeAnswers.alreadyTried) ? safeAnswers.alreadyTried.join('; ') : safeAnswers.alreadyTried || null)
  addEvidence('answers', 'Search methods', funnel.searchMethods.length ? funnel.searchMethods.join(', ') : null)
  addEvidence('answers', 'Targeted application match', funnel.targetedMatchPct)
  addEvidence('answers', 'Outreach per week', funnel.outreachPerWeek)
  addEvidence('answers', 'Referrals per month', funnel.referralsPerMonth)

  // ── Resume agent findings (summaries only, no raw resume text) ────────
  const ka = keywordAlignment || resumeAgent?.keywordAlignment || resumeAgent?.dashboard?.keywordAlignment || null
  const resumeScore = resumeAgent?.dashboard?.score ?? resumeAgent?.score
  const resume = {
    dataAvailable: Boolean(resumeAgent && (typeof resumeScore === 'number' || (resumeAgent.issues || []).length > 0 || ka)),
    score: typeof resumeScore === 'number' ? resumeScore : null,
    targetRole: redact(resumeAgent?.candidateSnapshot?.targetRole || '', 120) || null,
    experienceLevel: redact(resumeAgent?.candidateSnapshot?.experienceLevel || '', 80) || null,
    coreSkills: stringList(resumeAgent?.candidateSnapshot?.coreSkills, 20, redact),
    issues: (Array.isArray(resumeAgent?.issues) ? resumeAgent.issues : [])
      .slice(0, 8)
      .map((i) => ({
        title: redact(i?.title || '', 160),
        severity: String(i?.severity || '').toLowerCase() || null,
        category: String(i?.category || '') || null,
        whyItMatters: redact(i?.whyItMatters || i?.diagnosis || '', 300),
      }))
      .filter((i) => i.title),
    keywordAlignment: ka
      ? {
          provenInExperience: stringListOrNull(ka.matchedInExperience || ka.evidencedInWork, 25, redact),
          missingFromResume: stringListOrNull(ka.missingFromResume || ka.missingMarketSkillsRanked, 25, redact),
          skillsOnlyUnverified: stringListOrNull(ka.skillsOnlyUnverified, 25, redact),
          marketMatchPct: typeof ka.marketMatchPct === 'number' ? ka.marketMatchPct : null,
        }
      : null,
  }
  if (!resume.dataAvailable) resume.reason = 'resume_agent_unavailable'
  addEvidence('resume', 'Resume agent score (0-100)', resume.score)
  addEvidence('resume', 'Skills proven in experience', resume.keywordAlignment?.provenInExperience?.join(', ') || null)
  addEvidence('resume', 'Market skills missing from resume', resume.keywordAlignment?.missingFromResume?.join(', ') || null)
  addEvidence('resume', 'Skills listed but not proven in bullets', resume.keywordAlignment?.skillsOnlyUnverified?.join(', ') || null)
  for (const issue of resume.issues.slice(0, 5)) {
    addEvidence('resume', `Resume issue: ${issue.title}`, issue.whyItMatters || issue.title)
  }

  // Bullet quantification counts from canonical resume (counts, not text).
  const experiences = Array.isArray(resumeJson?.experiences)
    ? resumeJson.experiences
    : Array.isArray(resumeJson?.experience)
      ? resumeJson.experience
      : []
  let totalBullets = 0
  let quantifiedBullets = 0
  const pastTitles = []
  for (const exp of experiences.slice(0, 8)) {
    const title = redact(exp?.title || exp?.role || exp?.position || '', 100)
    if (title) pastTitles.push(title)
    const bullets = exp?.bullets || exp?.bulletPoints || exp?.highlights || []
    if (Array.isArray(bullets)) {
      for (const b of bullets) {
        const txt = typeof b === 'string' ? b : b?.text || b?.bullet || ''
        if (!String(txt).trim()) continue
        totalBullets += 1
        if (/\d/.test(String(txt))) quantifiedBullets += 1
      }
    }
  }
  resume.bullets = totalBullets > 0 ? { total: totalBullets, quantified: quantifiedBullets } : null
  resume.pastTitles = pastTitles.slice(0, 6)
  addEvidence('resume', 'Past job titles', resume.pastTitles.join(' | ') || null)
  addEvidence(
    'resume',
    'Quantified bullets',
    resume.bullets ? `${resume.bullets.quantified} of ${resume.bullets.total}` : null
  )

  // ── LinkedIn (explicit unavailable state — never invented) ────────────
  const linkedinAvailable =
    linkedinAgent?.dataAvailable === true &&
    linkedinAgent?.inferredFromResume !== true &&
    typeof linkedinAgent?.score === 'number'
  const linkedin = linkedinAvailable
    ? {
        dataAvailable: true,
        score: linkedinAgent.score,
        headline: redact(linkedinAgent.headline || linkedinAgent.optimizations?.currentHeadline || '', 200) || null,
        issues: (Array.isArray(linkedinAgent.issues) ? linkedinAgent.issues : [])
          .slice(0, 6)
          .map((i) => ({
            title: redact(i?.title || '', 160),
            severity: String(i?.severity || '').toLowerCase() || null,
            detail: redact(i?.detail || i?.diagnosis || i?.whyItMatters || '', 300),
          }))
          .filter((i) => i.title),
        // null = cross-check did not run; [] = ran, none found. Distinct.
        discrepancies: Array.isArray(linkedinAgent.discrepancies)
          ? linkedinAgent.discrepancies
              .slice(0, 6)
              .map((d) => ({
                title: redact(d?.title || d?.type || '', 160),
                severity: String(d?.severity || '').toLowerCase() || null,
                detail: redact(d?.detail || '', 300),
              }))
              .filter((d) => d.title)
          : null,
        consistencyTier: redact(
          typeof linkedinAgent.consistencyTier === 'string' ? linkedinAgent.consistencyTier : '',
          80
        ) || null,
      }
    : {
        dataAvailable: false,
        reason: linkedinAgent?.inferredFromResume === true
          ? 'inferred_from_resume'
          : linkedinAgent?.reason === 'scrape_failed' ? 'scrape_failed' : 'not_provided',
        note: 'No LinkedIn data exists for this candidate. Do not make any LinkedIn finding, score or consistency claim.',
      }
  if (linkedinAvailable) {
    addEvidence('linkedin', 'LinkedIn agent score (0-100)', linkedin.score)
    addEvidence('linkedin', 'LinkedIn headline', linkedin.headline)
    for (const issue of linkedin.issues.slice(0, 4)) {
      addEvidence('linkedin', `LinkedIn issue: ${issue.title}`, issue.detail || issue.title)
    }
    for (const d of linkedin.discrepancies.slice(0, 4)) {
      addEvidence('linkedin', `Resume/LinkedIn discrepancy: ${d.title}`, d.detail || d.title)
    }
  }

  // ── Deterministic phase = signal, not verdict ─────────────────────────
  const phase = phaseSignal
    ? {
        signalOnly: true,
        id: phaseSignal.id ?? phaseSignal.phaseNumber ?? null,
        name: redact(phaseSignal.name || phaseSignal.phaseName || '', 120) || null,
        title: redact(phaseSignal.title || '', 160) || null,
        confidence: redact(phaseSignal.confidence || '', 40) || null,
        note: 'Deterministic funnel-threshold signal. It can be wrong when sample sizes are small or the real cause sits earlier/later. Treat as one input, not the answer.',
      }
    : null
  if (phase?.name) addEvidence('phaseSignal', 'Deterministic phase signal', `${phase.name}${phase.title ? ` — ${phase.title}` : ''}`)

  const dataGaps = []
  if (!linkedin.dataAvailable) dataGaps.push(`LinkedIn: ${linkedin.reason}`)
  if (!resume.dataAvailable) dataGaps.push('Resume agent output unavailable')
  if (funnel.applications90d == null) dataGaps.push('Application volume not reported')
  if (funnel.recruiterScreens90d == null) dataGaps.push('Recruiter screen count not reported')
  if (!safeAnswers.biggestChallenge && !safeAnswers.frustration) dataGaps.push('No self-reported challenge text')

  return {
    version: 'cause-dossier-v1',
    targetRole: redact(targetRole || safeAnswers.targetRole || '', 120) || null,
    answers: safeAnswers,
    funnel,
    resume,
    linkedin,
    phaseSignal: phase,
    dataGaps,
    evidence,
  }
}

/** All numbers that appear anywhere in the dossier (for judge grounding). */
export function dossierNumbers(dossier) {
  const nums = new Set()
  const walk = (v) => {
    if (typeof v === 'number' && Number.isFinite(v)) {
      nums.add(String(Math.round(v)))
      nums.add(String(v))
    } else if (typeof v === 'string') {
      for (const m of v.matchAll(/\d+(?:\.\d+)?/g)) nums.add(m[0])
    } else if (Array.isArray(v)) {
      v.forEach(walk)
    } else if (v && typeof v === 'object') {
      Object.values(v).forEach(walk)
    }
  }
  walk(dossier)
  return nums
}

/** Candidate-specific tokens a non-generic diagnosis should touch. */
export function dossierSpecificTokens(dossier) {
  const tokens = new Set()
  const addWords = (text) => {
    for (const w of String(text || '').toLowerCase().split(/[^a-z0-9+#.]+/)) {
      if (w.length >= 4) tokens.add(w)
    }
  }
  addWords(dossier?.targetRole)
  addWords(dossier?.answers?.visa)
  addWords(dossier?.answers?.biggestChallenge)
  addWords(dossier?.answers?.DropOffStage)
  for (const s of dossier?.resume?.keywordAlignment?.missingFromResume || []) addWords(s)
  for (const s of dossier?.resume?.keywordAlignment?.skillsOnlyUnverified || []) addWords(s)
  for (const t of dossier?.resume?.pastTitles || []) addWords(t)
  for (const m of dossier?.funnel?.searchMethods || []) addWords(m)
  return tokens
}

export default { buildCauseDossier, redactPiiText, dossierNumbers, dossierSpecificTokens }
