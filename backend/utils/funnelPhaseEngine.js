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

export function mapExperienceYearsToTier(years) {
  const num = Number(years) || 0
  if (num <= 2.5) return '0-2'
  if (num <= 5.5) return '3-5'
  if (num <= 8.5) return '6-8'
  return '8+'
}

export function normalizeRoleToBenchmark(targetRole = '') {
  if (!targetRole || typeof targetRole !== 'string') return 'Software Engineer'
  const r = targetRole.toLowerCase().trim()

  if (/gen(?:erative)?\s*ai|llm|foundation model|prompt/i.test(r)) return 'Generative AI / LLM Engineer'
  if (/(?:ai|ml|machine\s*learning|deep\s*learning)/i.test(r) && !/product|manager/i.test(r)) return 'AI / ML Engineer'
  if (/data\s*scientist/i.test(r)) return 'Data Scientist'
  if (/data\s*engineer|etl|pipeline|big\s*data/i.test(r)) return 'Data Engineer'
  if (/data\s*analyst|bi|business\s*intelligence|tableau|power\s*bi/i.test(r)) return 'Data Analyst / BI Specialist'
  if (/devops|sre|site\s*reliability|cloud\s*engineer|infrastructure/i.test(r) && !/security/i.test(r)) return 'DevOps & Cloud Engineer'
  if (/security|infosec|cyber|soc/i.test(r)) return 'Cloud Security Engineer'
  if (/qa|sdet|test|quality|automation\s*engineer/i.test(r)) return 'QA / SDET Automation Engineer'
  if (/frontend|front-end|ui\s*engineer|react\s*developer/i.test(r)) return 'Frontend Developer'
  if (/backend|back-end|api\s*engineer|server\s*engineer/i.test(r)) return 'Backend Engineer'
  if (/full\s*stack|full-stack|fullstack/i.test(r)) return 'Full Stack Developer'
  if (/product\s*manager|technical\s*product/i.test(r)) return 'Product Manager'
  if (/project\s*manager|program\s*manager|scrum\s*master|agile\s*coach/i.test(r)) return 'Project / Program Manager'
  if (/business\s*analyst|functional\s*analyst|systems\s*analyst/i.test(r)) return 'Business Analyst'
  if (/erp|sap|salesforce|supply\s*chain|oracle/i.test(r)) return 'ERP / Supply Chain Consultant'
  if (/software|developer|engineer|coder/i.test(r)) return 'Software Engineer'

  return 'Software Engineer'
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
  const roleGroup = ROLE_TECH_BENCHMARKS_90D[normRole] || ROLE_TECH_BENCHMARKS_90D['Software Engineer']
  const benchmark = roleGroup[tier] || roleGroup['3-5']

  return {
    targetRole: normRole,
    canonicalRole: normRole,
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
  const totalApps = Math.max(0, Number(totalApps90d) || 0)
  const easyApps = Math.min(totalApps, Math.max(0, Number(easyApplyCount90d) || 0))
  const longDirectApps90d = Math.max(0, totalApps - easyApps)

  const easyApplyPct = totalApps > 0 ? Math.round((easyApps / totalApps) * 100) : 0
  const longApplyPct = totalApps > 0 ? Math.round((longDirectApps90d / totalApps) * 100) : 0

  const calls = Math.max(0, Number(calls90d) || 0)
  const assessments = Math.max(0, Number(assessments90d) || 0)
  const aiInterviews = Math.max(0, Number(aiInterviews90d) || 0)
  const screensAndAssessments = calls + assessments + aiInterviews
  const tech = Math.max(0, Number(techRounds90d) || 0)
  const finals = Math.max(0, Number(finalRounds90d) || 0)
  const offers = Math.max(0, Number(offers90d) || 0)
  const ats = Math.max(0, Math.min(100, Number(atsScore) || 70))

  const callRatePct = totalApps > 0 ? Number(((calls / totalApps) * 100).toFixed(1)) : 0
  const screenToTechPct = calls > 0 ? Number(((tech / calls) * 100).toFixed(1)) : 0
  const techToFinalPct = tech > 0 ? Number(((finals / tech) * 100).toFixed(1)) : 0
  const finalToOfferPct = finals > 0 ? Number(((offers / finals) * 100).toFixed(1)) : 0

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
    screenToTechPct,
    techToFinalPct,
    finalToOfferPct,
    rates: {
      appToScreenRate: callRatePct,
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
  const f90 = (answers.funnel90d && typeof answers.funnel90d === 'object') ? answers.funnel90d : {}

  const explicitApps90d = Number(f90.applications90d || answers.applications90d || answers.totalApps90d || 0)
  const legacyApps30d = Number(answers.apps30d || 0)
  const totalApps90d = explicitApps90d > 0 ? explicitApps90d : (legacyApps30d > 0 ? legacyApps30d * 3 : Number(answers.applications_count || 0))

  // Derive Easy Apply count
  let easyApplyCount90d = Number(answers.easyApplyCount90d || f90.easyApplyCount90d || 0)
  if (!easyApplyCount90d && totalApps90d > 0) {
    if (answers.easyApplyPct != null) {
      easyApplyCount90d = Math.round((totalApps90d * Number(answers.easyApplyPct)) / 100)
    } else {
      const methods = Array.isArray(answers.searchMethods) ? answers.searchMethods : [String(answers.searchMethods || '')]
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

  const calls90d = Number(
    answers.recruiterScreens ??
    f90.recruiterScreens ??
    answers.humanScreen ??
    answers.recruiterCalls ??
    answers.screeningCalls ??
    answers.calls90d ??
    f90.screens ??
    answers.screens ??
    0
  )
  const assessments90d = Number(
    f90.assessments ?? answers.assessments ?? answers.oas ?? f90.oas ?? 0
  )
  const aiInterviews90d = Number(
    f90.aiInterviews ?? answers.aiInterviews ?? 0
  )
  const techRounds90d = Number(
    f90.technicalRounds ?? f90.technicals ?? answers.technicalRounds ?? answers.interviewsHeld ?? answers.interviews ?? answers.techInterviews ?? answers.techRounds90d ?? answers.technical ?? 0
  )
  const finalRounds90d = Number(
    f90.finalRounds ?? f90.finals ?? answers.finalRounds ?? answers.finalRoundInterviews ?? answers.finalRounds90d ?? answers.finals ?? 0
  )
  const offers90d = Number(
    f90.offers ?? answers.offers ?? answers.offersCount ?? answers.offers90d ?? 0
  )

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
