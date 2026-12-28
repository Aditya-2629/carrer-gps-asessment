/**
 * funnelPhaseEngine.js
 *
 * Deterministic 90-Day Funnel Phase Diagnosis & Market Benchmarking Engine.
 * Implements exact 36 / 16 / 6 rules, Easy Apply vs Long/Direct ratio analysis,
 * and Role x Experience market benchmarks derived from the 90-day training dataset.
 */

// Valid US work authorizations only — strictly excludes L2 EAD
export const VALID_US_WORK_AUTHORIZATIONS = Object.freeze([
  'US Citizen',
  'Green Card',
  'H1B',
  'F1 OPT',
  'STEM OPT',
  'H4 EAD',
  'J2 EAD',
  'TN',
])

export function isValidUsWorkAuth(status) {
  if (!status || typeof status !== 'string') return false
  const s = status.toLowerCase()
  if (s.includes('l2') || s.includes('l-2')) return false
  return VALID_US_WORK_AUTHORIZATIONS.some((auth) => s.includes(auth.toLowerCase()))
}

/**
 * 16 Core Target Roles mapped to standardized keys
 */
export const ROLE_KEYS = Object.freeze([
  'Software Engineer',
  'Full Stack Developer',
  'Frontend Developer',
  'Backend Engineer',
  'AI / ML Engineer',
  'Generative AI / LLM Engineer',
  'Data Engineer',
  'Data Analyst / BI Specialist',
  'Data Scientist',
  'DevOps & Cloud Engineer',
  'Cloud Security Engineer',
  'QA / SDET Automation Engineer',
  'Product Manager',
  'Project / Program Manager',
  'Business Analyst',
  'ERP / Supply Chain Consultant',
])

// Round48: Number([500])=500 / Number(true)=1 se garbage funnel counts
// asal phase (Phase 4 tak) aur ATS 0/null par fake 70 banta tha — sirf
// asal number ya saaf numeric string ("500"/"1,200"), baaki missing.
const scalar48 = (v) => {
  if (typeof v === 'number' && Number.isFinite(v)) return v
  if (typeof v === 'string') {
    const s = v.trim().replace(/,/g, '')
    if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s)
  }
  return null
}
const count48 = (v) => Math.max(0, scalar48(v) ?? 0)
// Questionnaire range strings ("5–10") entered funnel ka hissa hain:
// midpoint, deriveFunnelFromAnswers ke parseRangeOrNumber jaisa hi —
// pehle yahan range = 0/missing ban jaata tha, report mein midpoint.
const rangeOrScalar48 = (v) => {
  const n = scalar48(v)
  if (n !== null) return n
  if (typeof v !== 'string') return null
  const m = v.trim().replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*[–—-]\s*(\d+(?:\.\d+)?)/)
  if (m) return Math.round(((Number(m[1]) + Number(m[2])) / 2) * 10) / 10
  const single = v.trim().replace(/,/g, '').match(/^(\d+(?:\.\d+)?)\+?$/)
  return single ? Number(single[1]) : null
}
const firstCount48 = (...vals) => {
  for (const v of vals) { const n = rangeOrScalar48(v); if (n !== null) return Math.max(0, n) }
  return 0
}

export function mapExperienceYearsToTier(years) {
  const num = count48(years)
  if (num <= 2.5) return '0-2'
  if (num <= 5.5) return '3-5'
  if (num <= 8.5) return '6-8'
  return '8+'
}

export function normalizeRoleToBenchmark(targetRole = '') {
  if (!targetRole || typeof targetRole !== 'string') return '' // Round75: array role par default benchmark fake tha
  const r = targetRole.toLowerCase().trim()
  // Lane C: word boundaries only. Bare substrings sent "Supply
  // Chain Analyst" to the AI/ML benchmark (ch**ai**n), "Mobile
  // Developer" to BI (mo**bi**le), "Latest ..." to QA (la**test**).
  // Domain roles resolve before generic analyst/engineer words.
  if (/\bgen(?:erative)?\s*ai\b|\bllm\b|foundation model|\bprompt\s+engineer/.test(r)) return 'Generative AI / LLM Engineer'
  if (/\bai\s*\/\s*ml\b|\bmachine\s+learning\b|\bdeep\s+learning\b|\bai\s+engineer\b|\bml\s+engineer\b/.test(r)) return 'AI / ML Engineer'
  if (/\bdata\s+scientist\b/.test(r)) return 'Data Scientist'
  if (/\bdata\s+engineer\b|\betl\b|\bbig\s+data\b/.test(r)) return 'Data Engineer'
  if (/\bsupply\s+chain\b|\berp\b|\bsap\b|\boracle\s+scm\b|\blogistics\b|\bprocurement\b|\binventory\b/.test(r)) return 'ERP / Supply Chain Consultant'
  if (/\bbusiness\s+analyst\b|\bfunctional\s+analyst\b|\bsystems?\s+analyst\b/.test(r)) return 'Business Analyst'
  if (/\bdata\s+analyst\b|\bbi\b|\bbusiness\s+intelligence\b|\btableau\b|\bpower\s*bi\b|\breporting\s+analyst\b/.test(r)) return 'Data Analyst / BI Specialist'
  if (/\bdevops\b|\bsre\b|\bsite\s+reliability\b|\bcloud\s+engineer\b|\binfrastructure\b/.test(r) && !/\bsecurity\b/.test(r)) return 'DevOps & Cloud Engineer'
  if (/\bsecurity\b|\binfosec\b|\bcyber\b|\bsoc\b/.test(r)) return 'Cloud Security Engineer'
  if (/\bqa\b|\bsdet\b|\btest(?:ing)?\s+engineer\b|\bquality\s+assurance\b|\bautomation\s+engineer\b/.test(r)) return 'QA / SDET Automation Engineer'
  if (/\bfrontend\b|\bfront-end\b|\bui\s+engineer\b|\breact\s+developer\b/.test(r)) return 'Frontend Developer'
  if (/\bbackend\b|\bback-end\b|\bapi\s+engineer\b|\bserver\s+engineer\b/.test(r)) return 'Backend Engineer'
  if (/\bfull\s*stack\b|\bfull-stack\b|\bfullstack\b/.test(r)) return 'Full Stack Developer'
  if (/\bproduct\s+manager\b|\btechnical\s+product\b/.test(r)) return 'Product Manager'
  if (/\bproject\s+manager\b|\bprogram\s+manager\b|\bscrum\s+master\b|\bagile\s+coach\b/.test(r)) return 'Project / Program Manager'
  if (/\bsoftware\b|\bdeveloper\b|\bengineer\b|\bcoder\b/.test(r)) return 'Software Engineer'

  // Unknown role: no invented Software Engineer benchmark identity.
  return ''
}

/**
 * 90-Day Role x Experience Benchmarks across all 16 roles and 4 YOE tiers
 */
function createRoleBenchmarks({
  baseAts = [75, 80, 82, 85],
  baseApps = [5000, 4500, 4200, 4050],
  easyPcts = ['20–30%', '25–35%', '30–40%', '30–40%'],
  longPcts = ['70–80%', '65–75%', '60–70%', '60–70%'],
  calls = [36, 42, 48, 54],
  techs = [16, 18, 20, 24],
  finals = [6, 7, 8, 10],
}) {
  return {
    '0-2': {
      minAtsTarget: baseAts[0],
      targetApps90d: baseApps[0],
      recommendedEasyPct: easyPcts[0],
      recommendedLongPct: longPcts[0],
      expectedCalls90d: calls[0],
      expectedTech90d: techs[0],
      expectedFinal90d: finals[0],
    },
    '3-5': {
      minAtsTarget: baseAts[1],
      targetApps90d: baseApps[1],
      recommendedEasyPct: easyPcts[1],
      recommendedLongPct: longPcts[1],
      expectedCalls90d: calls[1],
      expectedTech90d: techs[1],
      expectedFinal90d: finals[1],
    },
    '6-8': {
      minAtsTarget: baseAts[2],
      targetApps90d: baseApps[2],
      recommendedEasyPct: easyPcts[2],
      recommendedLongPct: longPcts[2],
      expectedCalls90d: calls[2],
      expectedTech90d: techs[2],
      expectedFinal90d: finals[2],
    },
    '8+': {
      minAtsTarget: baseAts[3],
      targetApps90d: baseApps[3],
      recommendedEasyPct: easyPcts[3],
      recommendedLongPct: longPcts[3],
      expectedCalls90d: calls[3],
      expectedTech90d: techs[3],
      expectedFinal90d: finals[3],
    },
  }
}

export const ROLE_TECH_BENCHMARKS_90D = Object.freeze({
  'Software Engineer': createRoleBenchmarks({
    baseAts: [75, 80, 82, 85],
    baseApps: [5000, 4500, 4200, 4050],
  }),
  'Full Stack Developer': createRoleBenchmarks({
    baseAts: [75, 80, 82, 85],
    baseApps: [5000, 4500, 4200, 4050],
  }),
  'Frontend Developer': createRoleBenchmarks({
    baseAts: [76, 80, 83, 85],
    baseApps: [5000, 4500, 4200, 4050],
  }),
  'Backend Engineer': createRoleBenchmarks({
    baseAts: [75, 80, 82, 85],
    baseApps: [4900, 4450, 4150, 4050],
  }),
  'AI / ML Engineer': createRoleBenchmarks({
    baseAts: [78, 82, 85, 88],
    baseApps: [4800, 4350, 4100, 4050],
  }),
  'Generative AI / LLM Engineer': createRoleBenchmarks({
    baseAts: [78, 82, 85, 88],
    baseApps: [4750, 4300, 4100, 4050],
  }),
  'Data Engineer': createRoleBenchmarks({
    baseAts: [76, 80, 83, 85],
    baseApps: [4900, 4400, 4150, 4050],
  }),
  'Data Analyst / BI Specialist': createRoleBenchmarks({
    baseAts: [75, 80, 82, 85],
    baseApps: [5000, 4500, 4200, 4050],
  }),
  'Data Scientist': createRoleBenchmarks({
    baseAts: [78, 82, 85, 88],
    baseApps: [4800, 4400, 4150, 4050],
  }),
  'DevOps & Cloud Engineer': createRoleBenchmarks({
    baseAts: [76, 81, 84, 86],
    baseApps: [4850, 4350, 4150, 4050],
  }),
  'Cloud Security Engineer': createRoleBenchmarks({
    baseAts: [77, 82, 85, 88],
    baseApps: [4800, 4300, 4100, 4050],
  }),
  'QA / SDET Automation Engineer': createRoleBenchmarks({
    baseAts: [75, 80, 82, 85],
    baseApps: [5000, 4500, 4200, 4050],
  }),
  'Product Manager': createRoleBenchmarks({
    baseAts: [78, 82, 85, 88],
    baseApps: [4800, 4350, 4100, 4050],
  }),
  'Project / Program Manager': createRoleBenchmarks({
    baseAts: [76, 80, 83, 86],
    baseApps: [4900, 4400, 4150, 4050],
  }),
  'Business Analyst': createRoleBenchmarks({
    baseAts: [75, 80, 82, 85],
    baseApps: [5000, 4500, 4200, 4050],
  }),
  'ERP / Supply Chain Consultant': createRoleBenchmarks({
    baseAts: [75, 80, 82, 85],
    baseApps: [4800, 4300, 4100, 4050],
  }),
})

export function getRoleTechBenchmark90d(targetRole = 'Software Engineer', experienceYears = 3) {
  const normRole = normalizeRoleToBenchmark(targetRole)
  const tier = mapExperienceYearsToTier(experienceYears)
  const roleGroup = ROLE_TECH_BENCHMARKS_90D[normRole]
  // Generic numbers only, labelled as such — never presented as a
  // role benchmark the candidate does not belong to.
  const benchmark = (roleGroup || ROLE_TECH_BENCHMARKS_90D['Software Engineer'])[tier]
    || (roleGroup || ROLE_TECH_BENCHMARKS_90D['Software Engineer'])['3-5']

  return {
    targetRole: normRole || (typeof targetRole === 'string' ? targetRole : ''),
    canonicalRole: normRole || 'General',
    benchmarkSource: roleGroup ? 'role' : 'generic-fallback',
    experienceTier: tier,
    ...benchmark,
  }
}

/**
 * Deterministically diagnoses the candidate's 90-day hiring phase.
 *
 * @param {Object} params
 * @param {number} params.totalApps90d - Total applications submitted in 90 days
 * @param {number} params.easyApplyCount90d - Easy apply count in 90 days
 * @param {number} params.calls90d - Initial recruiter screening calls in 90 days
 * @param {number} [params.assessments90d=0] - Online assessments / OAs in 90 days
 * @param {number} [params.aiInterviews90d=0] - AI / automated interviews in 90 days
 * @param {number} params.techRounds90d - Technical rounds / coding tests cleared in 90 days
 * @param {number} params.finalRounds90d - Final round panel interviews in 90 days
 * @param {number} [params.offers90d=0] - Formal offers received
 * @param {number} [params.atsScore=70] - ATS match / health score
 * @returns {Object} 90-day funnel diagnosis
 */
export function diagnoseFunnelPhase90d({
  totalApps90d = 0,
  easyApplyCount90d = 0,
  calls90d = 0,
  assessments90d = 0,
  aiInterviews90d = 0,
  techRounds90d = 0,
  finalRounds90d = 0,
  offers90d = 0,
  atsScore = 70,
} = {}) {
  const totalApps = count48(totalApps90d)
  const easyApps = Math.min(totalApps, count48(easyApplyCount90d))
  const longDirectApps90d = Math.max(0, totalApps - easyApps)

  const easyApplyPct = totalApps > 0 ? Math.round((easyApps / totalApps) * 100) : 0
  const longApplyPct = totalApps > 0 ? Math.round((longDirectApps90d / totalApps) * 100) : 0

  const calls = count48(calls90d)
  const assessments = count48(assessments90d)
  const aiInterviews = count48(aiInterviews90d)
  const screensAndAssessments = calls + assessments + aiInterviews
  const tech = count48(techRounds90d)
  const finals = count48(finalRounds90d)
  const offers = count48(offers90d)
  // Explicit null/garbage ATS = honest null (invented 70 nahi); asal 0 = 0.
  // Param omitted ho to default 70 caller-contract jaisa hi rehta hai.
  const atsRaw = scalar48(atsScore)
  const ats = atsRaw === null ? null : Math.max(0, Math.min(100, atsRaw))

  // Ek hi entered funnel, ek hi denominator chain:
  // applications -> screening stage (calls + assessments + AI
  // interviews, teeno entered counts) -> technical -> final -> offer.
  // Pehle appToScreen sirf calls/apps tha aur screenToTech sirf
  // tech/calls, jabki phase gate calls+assessments+AI ginta tha —
  // isiliye ek hi page par 38% aur 53% dono "pass rate" dikhte the.
  const pctOf = (num, den) => (den > 0 ? Number(Math.min(100, (num / den) * 100).toFixed(1)) : 0)
  const callRatePct = pctOf(calls, totalApps)
  const appToScreeningPct = pctOf(screensAndAssessments, totalApps)
  const screenToTechPct = pctOf(tech, screensAndAssessments)
  const techToFinalPct = pctOf(finals, tech)
  const finalToOfferPct = pctOf(offers, finals)
  const stageRates = [
    { id: 'applications_to_screening', label: 'Applications to screening (calls + assessments + AI interviews)',
      numerator: screensAndAssessments, denominator: totalApps, pct: appToScreeningPct },
    { id: 'screening_to_technical', label: 'Screening stage to technical rounds',
      numerator: tech, denominator: screensAndAssessments, pct: screenToTechPct },
    { id: 'technical_to_final', label: 'Technical rounds to final rounds',
      numerator: finals, denominator: tech, pct: techToFinalPct },
    { id: 'final_to_offer', label: 'Final rounds to offers',
      numerator: offers, denominator: finals, pct: finalToOfferPct },
  ]

  let phase = 'Phase 1'
  let phaseNumber = 1
  let phaseName = 'Resume to Recruiter Calls'
  let trigger = 'Resume and profile not generating enough screening calls and assessments'
  let target = 'Get more recruiter calls and assessments from your applications.'
  let bottleneckSummary = 'Your resume and profile are not generating enough screening calls and assessments yet.'
  let focusArea = 'Fixing resume layout, adding matching job keywords, and applying directly on company sites.'
  let biggest_leak_stage = 'resume_ats_screening'
  let title = 'Not Getting Enough Recruiter Calls & Assessments'
  let whyItMatters = 'Recruiters scan resumes in seconds. If job keywords or clear results are missing, you get skipped before a human calls.'

  // Gapless Phase 1-4 decision tree
  if (finals >= 5) {
    phase = 'Phase 4'
    phaseNumber = 4
    phaseName = 'Final Rounds to Offers'
    trigger = 'Reaching final rounds, not converting into job offers'
    target = 'Find why final interviews are not turning into job offers and close the deal.'
    bottleneckSummary = 'You are reaching final interview rounds, but they are not turning into job offers yet.'
    focusArea = 'Talking to team leaders, asking smart questions, and negotiating your salary.'
    biggest_leak_stage = 'final_round_offer'
    title = 'Final Rounds Not Turning Into Offers'
    whyItMatters = 'You reach the finish line, but other candidates get chosen. Connecting your work to business results and negotiating pay solves this.'
  } else if (tech > 16 || (tech >= 16 && finals >= 4)) {
    phase = 'Phase 3'
    phaseNumber = 3
    phaseName = 'Technical to Final Rounds'
    trigger = 'Getting technical rounds, stuck before or at final rounds'
    target = 'Turn your technical interviews into final rounds.'
    bottleneckSummary = 'You are reaching technical interviews, but getting stuck before or at final rounds.'
    focusArea = 'Solving problems out loud, explaining your system setup simply, and showing what you built.'
    biggest_leak_stage = 'technical_round'
    title = 'Getting Stuck in Technical Rounds'
    whyItMatters = 'You clear early screens, but struggle when explaining real project trade-offs or personal ownership to senior engineers.'
  } else if (screensAndAssessments >= 36 || tech >= 13) {
    phase = 'Phase 2'
    phaseNumber = 2
    phaseName = 'Screening to Technical Rounds'
    trigger = 'Getting calls and assessments, stuck converting into technical interviews'
    target = 'Turn your recruiter calls and assessments into live technical interviews.'
    bottleneckSummary = 'You are getting recruiter calls and assessments, but they are not turning into live technical interviews.'
    focusArea = 'Your 1-minute intro pitch, call discipline, and basic tech screening questions.'
    biggest_leak_stage = 'recruiter_screen'
    title = 'Calls & Assessments Not Turning Into Technical Rounds'
    whyItMatters = 'Recruiters call you, but you do not move to real interviews. A rambling 1-minute intro or mismatched dates cause this.'
  } else {
    // screensAndAssessments <= 35 && tech <= 12 (fallback)
    phase = 'Phase 1'
    phaseNumber = 1
    phaseName = 'Resume to Recruiter Calls'
    trigger = 'Resume and profile not generating enough screening calls and assessments'
    target = 'Get more recruiter calls and assessments from your applications.'
    bottleneckSummary = 'Your resume and profile are not generating enough screening calls and assessments yet.'
    focusArea = 'Fixing resume layout, adding matching job keywords, and applying directly on company sites.'
    biggest_leak_stage = 'resume_ats_screening'
    title = 'Not Getting Enough Recruiter Calls & Assessments'
    whyItMatters = 'Recruiters scan resumes in seconds. If job keywords or clear results are missing, you get skipped before a human calls.'
  }

  const easyApplyTrap = easyApplyPct >= 60
  const easyApplyRecommendation = easyApplyTrap
    ? 'Most of your applications are Easy Apply. Apply directly on company career sites with matching keywords to get more calls.'
    : 'Good mix of direct company applications.'

  return {
    id: phaseNumber,
    bottleneckStageId: phaseNumber,
    phase,
    phaseNumber,
    phaseName,
    title,
    whyItMatters,
    trigger,
    target,
    bottleneckSummary,
    focusArea,
    biggest_leak_stage,
    totalApps90d: totalApps,
    easyApplyCount90d: easyApps,
    longDirectApps90d,
    easyApplyPct,
    longApplyPct,
    calls90d: calls,
    assessments90d: assessments,
    aiInterviews90d: aiInterviews,
    screensAndAssessments90d: screensAndAssessments,
    techRounds90d: tech,
    finalRounds90d: finals,
    offers90d: offers,
    atsScore: ats,
    callRatePct,
    appToScreeningPct,
    screenToTechPct,
    techToFinalPct,
    finalToOfferPct,
    stageRates,
    rates: {
      // appToScreenRate = screening stage (calls+assessments+AI) /
      // applications — wahi denominator jo phase gate use karta hai.
      // Sirf-calls wala rate callRatePct naam se alag rakha hai.
      appToScreenRate: appToScreeningPct,
      callRate: callRatePct,
      screenToTechRate: screenToTechPct,
      techToFinalRate: techToFinalPct,
      finalToOfferRate: finalToOfferPct,
    },
    easyApplyTrap,
    easyApplyRecommendation,
  }
}

/**
 * Derives 90-day inputs from user assessment answers and runs diagnoseFunnelPhase90d.
 */
export function derive90dFunnelFromAnswers(answers = {}, atsScore = 70) {
  const ans = answers && typeof answers === 'object' ? answers : {}
  const f90 = (ans.funnel90d && typeof ans.funnel90d === 'object' && !Array.isArray(ans.funnel90d)) ? ans.funnel90d : {}

  // Entered top-level answers pehle, funnel90d mirror baad mein —
  // deriveFunnelFromAnswers ka order bhi yahi hai (ek entered funnel).
  const explicitApps90d = firstCount48(ans.applications90d, ans.totalApps90d, f90.applications90d)
  const legacyApps30d = count48(ans.apps30d)
  const totalApps90d = explicitApps90d > 0 ? explicitApps90d : (legacyApps30d > 0 ? legacyApps30d * 3 : count48(ans.applications_count))

  // Derive Easy Apply count
  let easyApplyCount90d = firstCount48(ans.easyApplyCount90d, f90.easyApplyCount90d)
  if (!easyApplyCount90d && totalApps90d > 0) {
    const easyPct48 = scalar48(ans.easyApplyPct)
    if (easyPct48 !== null) {
      easyApplyCount90d = Math.round((totalApps90d * Math.max(0, Math.min(100, easyPct48))) / 100)
    } else {
      const methods = (Array.isArray(ans.searchMethods) ? ans.searchMethods : [ans.searchMethods])
        .filter((m) => typeof m === 'string')
      const hasEasy = methods.some((m) => /easy\s*apply|one-click|quick\s*apply/i.test(m))
      const hasDirect = methods.some((m) => /company\s*career|direct|portal|referral/i.test(m))

      if (hasEasy && !hasDirect) {
        easyApplyCount90d = Math.round(totalApps90d * 0.75) // 75% Easy Apply Trap
      } else if (hasEasy && hasDirect) {
        easyApplyCount90d = Math.round(totalApps90d * 0.50)
      } else {
        easyApplyCount90d = Math.round(totalApps90d * 0.25)
      }
    }
  }

  const calls90d = firstCount48(
    ans.recruiterScreens, f90.recruiterScreens, ans.humanScreen,
    ans.recruiterCalls, ans.screeningCalls, ans.calls90d,
    f90.screens, ans.screens
  )
  const assessments90d = firstCount48(ans.assessments, ans.oas, f90.assessments, f90.oas)
  const aiInterviews90d = firstCount48(ans.aiInterviews, f90.aiInterviews)
  const techRounds90d = firstCount48(
    ans.technicalRounds, ans.interviewsHeld, ans.interviews, ans.techInterviews,
    ans.techRounds90d, ans.technical, f90.technicalRounds, f90.technicals
  )
  const finalRounds90d = firstCount48(
    ans.finalRounds, ans.finalRoundInterviews, ans.finalRounds90d, ans.finals,
    f90.finalRounds, f90.finals
  )
  const offers90d = firstCount48(ans.offers, ans.offersCount, ans.offers90d, f90.offers)

  return diagnoseFunnelPhase90d({
    totalApps90d,
    easyApplyCount90d,
    calls90d,
    assessments90d,
    aiInterviews90d,
    techRounds90d,
    finalRounds90d,
    offers90d,
    atsScore,
  })
}
