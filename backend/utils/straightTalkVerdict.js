/**
 * 10-Signal "Straight-Talk Recruiter Verdict" Engine
 *
 * Evaluates 10 deterministic signals from real candidate numbers, resume,
 * LinkedIn, and questionnaire data, returning the top 3 highest-priority
 * reasons in 5th-grade plain US English (never exposing internal phase cutoffs).
 */

const SEVERITY_RANK = { critical: 4, high: 3, medium: 2, low: 1 }

function toNum(v, fallback = 0) {
  if (typeof v === 'number' && Number.isFinite(v)) return v
  if (typeof v === 'string') {
    const m = v.replace(/,/g, '').match(/-?\d+(?:\.\d+)?/)
    if (m) return Number(m[0])
  }
  return fallback
}

// Round48: object/array/bool String() se "[object Object]"/"10"/"true"
// ban ke candidate report mein fake role/visa/years banta tha — sirf asal string.
const str48 = (v) => (typeof v === 'string' ? v.trim() : '')
function parseExperienceYears(exp) {
  if (typeof exp === 'number' && Number.isFinite(exp)) return exp
  if (typeof exp !== 'string' || !exp.trim()) return null
  const s = exp.trim().toLowerCase()
  if (/fresher|new grad|0\s*-\s*1|less than 1|<1/i.test(s)) return 0.5
  const range = s.match(/(\d+(?:\.\d+)?)\s*[-–to]+\s*(\d+(?:\.\d+)?)/)
  if (range) return (Number(range[1]) + Number(range[2])) / 2
  const single = s.match(/(\d+(?:\.\d+)?)\s*\+?/)
  return single ? Number(single[1]) : null
}

function titlesDifferFromTarget(resumeTitles = [], targetRole = '') {
  if (!targetRole) return false
  const stop = new Set(['and', 'the', 'for', 'with', 'senior', 'junior', 'lead', 'staff', 'principal', 'associate', 'intern', 'i', 'ii', 'iii', 'iv'])
  const targetTokens = targetRole
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !stop.has(w))
  if (targetTokens.length === 0) return false
  if (!resumeTitles || resumeTitles.length === 0) return true
  const joined = resumeTitles.join(' ').toLowerCase()
  const overlap = targetTokens.filter((t) => joined.includes(t))
  return overlap.length === 0
}

export function buildStraightTalkVerdict({
  answers = {},
  funnelDiagnosis = {},
  resumeJson = {},
  keywordAlignment = {},
  linkedinAudit = {},
  discrepancies = [],
  scorecards = {},
} = {}) {
  const ans = answers && typeof answers === 'object' ? answers : {}
  const f90 = (ans.funnel90d && typeof ans.funnel90d === 'object') ? ans.funnel90d : {}
  const fd = funnelDiagnosis && typeof funnelDiagnosis === 'object' ? funnelDiagnosis : {}
  const ka = keywordAlignment && typeof keywordAlignment === 'object' ? keywordAlignment : {}
  const li = linkedinAudit && typeof linkedinAudit === 'object' ? linkedinAudit : {}
  const sc = scorecards && typeof scorecards === 'object' ? scorecards : {}

  const targetRole = str48(ans.targetRole) || str48(fd.targetRole) || 'your target role'
  const applications90d = toNum(f90.applications90d ?? ans.applications90d ?? fd.applications90d ?? fd.applications ?? fd.totalApplications, 0)
  const screens = toNum(
    f90.recruiterScreens ?? f90.recruiterScreens90d ?? f90.screens ?? f90.screens90d ?? f90.screeningCalls ??
    ans.recruiterScreens ?? ans.recruiterScreens90d ?? ans.screens ?? ans.screens90d ?? ans.screeningCalls ??
    fd.recruiterScreens ?? fd.screens ?? fd.screeningCalls ?? fd.totalScreens,
    0
  )
  const assessments = toNum(f90.assessments ?? f90.assessments90d ?? f90.onlineAssessments90d ?? ans.assessments ?? ans.assessments90d ?? fd.assessments, 0)
  const techRounds = toNum(f90.technicalRounds ?? f90.technicalRounds90d ?? f90.techRounds90d ?? ans.technicalRounds ?? ans.technicalRounds90d ?? fd.techRounds ?? fd.technicalRounds, 0)
  const finalRounds = toNum(f90.finalRounds ?? f90.finalRounds90d ?? ans.finalRounds ?? ans.finalRounds90d ?? fd.finalRounds, 0)
  const offers = toNum(f90.offers ?? f90.offers90d ?? ans.offers ?? ans.offers90d ?? fd.offers, 0)
  const easyApplyPct = toNum(ans.easyApplyPct ?? fd.easyApplyPct, 0)
  const outreachWk = toNum(ans.outreachPerWeek ?? ans.outreachWk ?? ans.coldOutreachPerWeek ?? f90.outreachPerWeek, 0)
  const referralsMonth = toNum(ans.referralsPerMonth ?? ans.referralsMonth ?? f90.referralsPerMonth, 0)

  const totalResponses = screens + assessments
  const callbackPct = applications90d > 0
    ? Number(((totalResponses / applications90d) * 100).toFixed(1))
    : 0

  const phase = str48(fd.phase) || str48(fd.phaseName) || (typeof fd.phaseId === 'number' ? `Phase ${fd.phaseId}` : '')
  const isPhase2 = /phase\s*2/i.test(phase) || fd.phaseId === 2
  const isPhase3 = /phase\s*3/i.test(phase) || fd.phaseId === 3
  const isPhase4 = /phase\s*4/i.test(phase) || fd.phaseId === 4

  const provenCount = Array.isArray(ka.evidencedInWork) ? ka.evidencedInWork.length : 0
  const missingList = Array.isArray(ka.missingMarketSkillsRanked)
    ? ka.missingMarketSkillsRanked
    : (Array.isArray(ka.missingFromResume) ? ka.missingFromResume : [])
  const missingTargetCount = Math.max(0, toNum(ka.missingTargetCount, missingList.length))
  const skillsOnlyUnverified = Array.isArray(ka.skillsOnlyUnverified) ? ka.skillsOnlyUnverified : []

  // Round48: [40]/true marketMatch <55 ban ke fake domain-mismatch signal
  // deta tha — sirf asal number ya saaf numeric string, baaki missing.
  const scalar48 = (v) => (typeof v === 'number' && Number.isFinite(v) ? v
    : typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim()) ? Number(v.trim()) : null)
  let marketMatchPct = scalar48(ka.marketMatchPct) ?? scalar48(ka.matchRate) ?? scalar48(sc.marketAlignment)
  if (marketMatchPct === null && (provenCount + missingTargetCount > 0)) {
    marketMatchPct = Math.round((provenCount / Math.max(1, provenCount + missingTargetCount)) * 100)
  }
  if (marketMatchPct === null) marketMatchPct = 100

  const exps = Array.isArray(resumeJson?.experiences)
    ? resumeJson.experiences
    : (Array.isArray(resumeJson?.experience) ? resumeJson.experience : [])
  const resumeTitles = exps.map((e) => str48(e?.role) || str48(e?.title)).filter(Boolean)
  const recentTitle = resumeTitles[0] || ''

  const totalExperienceYears = parseExperienceYears(
    resumeJson?.totalExperienceYears ?? ans.experience ?? ans.yearsOfExperience
  )

  const targetedRaw = (typeof ans.targetedMatchPct === 'string' || typeof ans.targetedMatchPct === 'number'
    ? String(ans.targetedMatchPct) : '').toLowerCase()
  const isLowTailoring =
    /low|none|rarely|never|0\s*-\s*25|under\s*25|<25|under\s*50|<50/.test(targetedRaw) ||
    (targetedRaw !== '' && !Number.isNaN(Number(targetedRaw)) && Number(targetedRaw) < 50)

  const visa = str48(ans.visa) || str48(ans.visaStatus)
  const liUnavailable = li.dataAvailable === false
    || /not[_\s-]?assessed|could[_\s-]?not[_\s-]?access|unavailable/i.test(String(li.status || li.accessStatus || ''))
  const rawLiScore = liUnavailable ? null : toNum(li.score ?? sc.linkedinScore ?? sc.linkedin, null)
  const linkedinScore = rawLiScore != null && Number.isFinite(rawLiScore)
    ? Math.max(0, Math.min(100, rawLiScore))
    : null
  const isFeaturedEmpty = Boolean(li.featuredEmpty || li.missingFeatured || (Array.isArray(li.featured) && li.featured.length === 0))
  const connectionsRaw = li.connectionsCount !== undefined && li.connectionsCount !== null
    ? toNum(li.connectionsCount, null)
    : null
  const connectionsCount = connectionsRaw !== null && connectionsRaw >= 0 ? connectionsRaw : null
  const discrepancyList = Array.isArray(discrepancies) ? discrepancies : []

  const signals = []

  // 1. domain_mismatch (Critical)
  if ((marketMatchPct < 55 || missingTargetCount >= 10) && titlesDifferFromTarget(resumeTitles, targetRole)) {
    const fromLabel = recentTitle ? `your recent "${recentTitle}" background` : 'your current resume history'
    signals.push({
      id: 'domain_mismatch',
      severity: 'critical',
      title: "Resume Doesn't Match Target Role",
      proofPill: `${missingTargetCount} missing core skills`,
      explanation: `Hiring teams scan for ${targetRole} proof in seconds, but ${fromLabel} reads like a different track and is missing ${missingTargetCount} core skills they expect.`,
      nextAction: `Rewrite your summary and top bullets around the real ${targetRole} skills and outcomes you already have.`,
    })
  }

  // 2. mass_apply_trap (High)
  if (applications90d >= 1800 && (easyApplyPct >= 50 || isLowTailoring)) {
    const appsPerDay = Math.max(1, Math.round(applications90d / 90))
    signals.push({
      id: 'mass_apply_trap',
      severity: 'high',
      title: 'High-Volume Applying Without Tailoring',
      proofPill: `~${appsPerDay} apps/day · ${callbackPct}% callback`,
      explanation: `You sent about ${appsPerDay} applications a day, mostly with quick-apply or one generic resume. That floods you into crowded piles and yields a ${callbackPct}% callback rate.`,
      nextAction: `Slow down your daily volume and tailor your resume to roles where you clearly match the main requirements.`,
    })
  }

  // 3. skills_only_mirage (High)
  if (skillsOnlyUnverified.length >= 6) {
    const sampleSkills = skillsOnlyUnverified.slice(0, 3).map((s) => (typeof s === 'string' ? s : str48(s?.name) || str48(s?.skill))).filter(Boolean)
    const sampleText = sampleSkills.length > 0 ? ` (like ${sampleSkills.join(', ')})` : ''
    signals.push({
      id: 'skills_only_mirage',
      severity: 'high',
      title: 'Skills Listed Without Proof in Your Work',
      proofPill: `${skillsOnlyUnverified.length} skills unproven`,
      explanation: `${skillsOnlyUnverified.length} of your listed skills${sampleText} sit at the bottom of your resume with zero proof in your job bullets, so recruiters treat them as buzzwords.`,
      nextAction: `Show how you actually used ${sampleSkills[0] || 'your top skills'} inside your work bullets with a real result.`,
    })
  }

  // 4. seniority_mismatch (High)
  const targetingSenior = /senior|lead|staff|principal|manager|director/i.test(targetRole)
  const targetingJunior = /junior|entry|intern|associate/i.test(targetRole)
  if (totalExperienceYears !== null && ((totalExperienceYears < 2 && targetingSenior) || (totalExperienceYears >= 6 && targetingJunior))) {
    const isUnder = totalExperienceYears < 2 && targetingSenior
    signals.push({
      id: 'seniority_mismatch',
      severity: 'high',
      title: 'Experience Level Mismatch',
      proofPill: `${totalExperienceYears} yrs exp vs ${targetRole}`,
      explanation: isUnder
        ? `With ${totalExperienceYears} years of experience, applying to ${targetRole} roles gets you filtered out against candidates with deeper ownership.`
        : `With ${totalExperienceYears} years of experience, applying to ${targetRole} roles makes hiring managers worry you are overqualified or will leave soon.`,
      nextAction: `Focus your applications on titles that line up directly with ${totalExperienceYears} years of experience.`,
    })
  }

  // 5. visa_knockout (High)
  if (/opt|cpt|h1b|h-1b|sponsorship/i.test(visa) && applications90d >= 600 && callbackPct < 2) {
    signals.push({
      id: 'visa_knockout',
      severity: 'high',
      title: 'Sponsorship Questions Filtering You Out',
      proofPill: `${visa} · Sponsorship Filter`,
      explanation: `Many cold job portals filter on sponsorship checkboxes before a human sees the resume, which can crush cold callback rates even when the resume itself is strong.`,
      nextAction: `Prioritize employers with a track record of sponsoring ${visa} and enter through warm referrals instead of cold portals.`,
    })
  }

  // 6. zero_direct_pull (Medium)
  if (outreachWk <= 2 && referralsMonth === 0 && applications90d >= 300) {
    signals.push({
      id: 'zero_direct_pull',
      severity: 'medium',
      title: '100% Stuck in Cold Job Portals',
      proofPill: `0 referrals · ~${outreachWk} DMs/wk`,
      explanation: `With ${referralsMonth} referrals and about ${outreachWk} outreach messages a week, every application you send competes cold against hundreds of other resumes.`,
      nextAction: `Reach out to 5–10 hiring managers or team peers every week to get your resume pulled out of the cold pile.`,
    })
  }

  // 7. linkedin_trust_gap (High when Resume vs LinkedIn contradictions exist, else Medium)
  if (discrepancyList.length > 0 || (linkedinScore != null && linkedinScore < 75) || isFeaturedEmpty || (connectionsCount !== null && connectionsCount < 300)) {
    const gapParts = []
    if (discrepancyList.length > 0) {
      const firstDisc = discrepancyList[0]
      const discDetail = typeof firstDisc === 'string'
        ? firstDisc
        : (str48(firstDisc?.title) || str48(firstDisc?.issue) || str48(firstDisc?.description) || str48(firstDisc?.detail))
      gapParts.push(discDetail ? `Resume vs LinkedIn mismatch (${discDetail.slice(0, 90)})` : 'title or positioning contradictions between your Resume and LinkedIn')
    }
    if (isFeaturedEmpty) gapParts.push('an empty Featured section')
    if (connectionsCount !== null && connectionsCount < 300) gapParts.push(`only ${connectionsCount} connections`)
    const gapText = gapParts.length > 0 ? gapParts.join(' and ') : 'weak profile positioning'
    signals.push({
      id: 'linkedin_trust_gap',
      severity: discrepancyList.length > 0 ? 'high' : 'medium',
      title: discrepancyList.length > 0 ? 'Resume vs LinkedIn Positioning Contradiction' : 'LinkedIn Profile Creates Recruiter Doubt',
      proofPill: discrepancyList.length > 0
        ? `${discrepancyList.length} mismatch${discrepancyList.length > 1 ? 'es' : ''}${linkedinScore != null ? ` · LinkedIn ${linkedinScore}/100` : ''}`
        : (linkedinScore != null ? `LinkedIn: ${linkedinScore}/100` : 'LinkedIn: Not Assessed'),
      explanation: `Recruiters check LinkedIn before calling you back, and ${gapText} lowers trust right when they are deciding whether to reach out.`,
      nextAction: `Match your LinkedIn headline, titles, and dates to your resume, add work samples to Featured, and grow your network.`,
    })
  }

  // 8. screening_call_drop (ONLY when screens > 0) vs application_to_screen_gap (when screens === 0)
  const screenRatioLow = screens >= 15 && (techRounds / screens) < 0.15
  if (screens > 0 && (isPhase2 || screenRatioLow)) {
    signals.push({
      id: 'screening_call_drop',
      severity: isPhase2 ? 'critical' : 'high',
      title: 'Losing Momentum on Recruiter Calls',
      proofPill: `${screens} screens → ${techRounds} tech`,
      explanation: `Your resume is getting attention, but most conversations stall during the 15-minute phone screen—usually from an unclear 60-second intro or fuzzy project explanation.`,
      nextAction: `Script a crisp 60-second intro and practice explaining your best project clearly in plain English.`,
    })
  } else if (screens === 0 && (isPhase2 || applications90d >= 10)) {
    signals.push({
      id: 'application_to_screen_gap',
      severity: isPhase2 ? 'critical' : 'high',
      title: 'Applications Not Converting to Recruiter Screens',
      proofPill: applications90d > 0 ? `${applications90d} apps → 0 screens` : '0 recruiter screens',
      explanation: `You have logged 0 recruiter screens so far, which means your resume and outreach are getting filtered out at the top of the funnel before a recruiter ever gets on the phone.`,
      nextAction: `Tighten your top-third resume positioning around ${targetRole} outcomes and pair each application with a direct referral or hiring-manager message.`,
    })
  }

  // 9. technical_round_drop (Critical when Phase 3, requires techRounds > 0)
  const techRatioLow = techRounds >= 8 && (finalRounds / techRounds) < 0.2
  if (techRounds > 0 && (isPhase3 || techRatioLow)) {
    signals.push({
      id: 'technical_round_drop',
      severity: isPhase3 ? 'critical' : 'high',
      title: 'Dropping Out in Technical Rounds',
      proofPill: `${techRounds} tech → ${finalRounds} final`,
      explanation: `You are passing recruiter screens, but getting stopped in live technical rounds where interviewers test your architecture choices, problem-solving, and ownership.`,
      nextAction: `Drill live problem-solving out loud and prepare clear explanations of the technical trade-offs you made.`,
    })
  }

  // 10. final_offer_leak (Critical when Phase 4, requires finalRounds > 0)
  if (finalRounds > 0 && (isPhase4 || (finalRounds >= 5 && offers === 0))) {
    signals.push({
      id: 'final_offer_leak',
      severity: isPhase4 ? 'critical' : 'high',
      title: 'Reaching Finals Without Closing the Offer',
      proofPill: `${finalRounds} finals → ${offers} offers`,
      explanation: `Your technical skills are already proven, so offers are slipping at the finish line—usually on behavioral STAR stories, team fit, pay alignment, or follow-up.`,
      nextAction: `Sharpen 4–5 ownership STAR stories for hiring managers and align early on role scope and compensation.`,
    })
  }

  return signals
    .sort((a, b) => (SEVERITY_RANK[b.severity] || 0) - (SEVERITY_RANK[a.severity] || 0))
    .slice(0, 3)
}

export default buildStraightTalkVerdict
