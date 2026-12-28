import { llmGateway } from '../ai/gateway/llmGateway.js'
import { classifyRoleArchetype } from '../agents/core/roleArchetypeClassifier.js'
import { derive90dFunnelFromAnswers, getRoleTechBenchmark90d } from '../utils/funnelPhaseEngine.js'
import {
  matchCandidateSituations,
  buildDynamicPlaybookPlan,
} from '../utils/situationalPlaybookEngine.js'
import { getDiagnosticLensForProfile } from '../utils/craftureKnowledgeBase.js'
import { PRECISION } from '../ai/promptPrecision.js'
import { finalizeOverviewPlan } from './overviewRepeatGate27Dec.js'
import { runFallbackChain } from './fallbackChain27Dec.js'
import { answerText } from '../utils/assessmentFormatting.js'
import { sanitizeActionText } from '../utils/unlockedQualityFixes.js'

function safeParseJson(rawContent) {
  if (!rawContent || typeof rawContent !== 'string') return null
  try {
    return JSON.parse(rawContent)
  } catch (_e) {
    let clean = rawContent
      .replace(/^[\s\S]*?```json\s*/i, '')
      .replace(/```[\s\S]*$/, '')
      .trim()
    try {
      return JSON.parse(clean)
    } catch (_e2) {
      const match = rawContent.match(/\{[\s\S]*\}/)
      if (match) {
        try {
          return JSON.parse(match[0])
        } catch (_e3) {}
      }
    }
  }
  return null
}

const ARCHETYPE_HIRING_TITLES = {
  DATA_ANALYTICS: ['Head of Data', 'Director of Analytics', 'Analytics Engineering Manager', 'VP of Analytics'],
  SOFTWARE_ENG: ['Engineering Manager', 'Director of Engineering', 'VP of Engineering', 'Head of Software'],
  AI_ML: ['Head of AI', 'Director of Machine Learning', 'VP of AI/ML', 'Lead AI Scientist'],
  PRODUCT_MGMT: ['VP of Product', 'Head of Product', 'Director of Product Management', 'Chief Product Officer'],
  DEVOPS_SRE: ['Director of Platform Engineering', 'Head of Infrastructure', 'VP of Cloud & DevOps', 'SRE Manager'],
  SALES_GTM: ['VP of Sales', 'Head of Revenue', 'Director of Business Development', 'Chief Commercial Officer'],
  FINANCE_BIZ: ['VP of Finance', 'Head of FP&A', 'Director of Strategic Finance', 'Chief Financial Officer'],
  HEALTHCARE_GEN: ['Clinical Director', 'VP of Clinical Operations', 'Director of Healthcare Services', 'Chief Nursing Officer'],
  GENERAL_PRO: ['VP of Operations', 'Director of Strategy & Operations', 'Head of Operations', 'Chief Operating Officer'],
}

const ARCHETYPE_TEAM_LABELS = {
  DATA_ANALYTICS: 'data & analytics',
  SOFTWARE_ENG: 'engineering',
  AI_ML: 'AI/ML initiatives',
  PRODUCT_MGMT: 'product',
  DEVOPS_SRE: 'platform & infrastructure',
  SALES_GTM: 'revenue & sales',
  FINANCE_BIZ: 'finance & strategy',
  HEALTHCARE_GEN: 'clinical operations',
  GENERAL_PRO: 'operations & strategy',
}

/**
 * Builds deterministic fallback 7-day quick plan, 30/60/90 day milestone pathway,
 * and recruiter diagnostics. Tailored dynamically to the candidate's targetRole,
 * skills, resume proof density, and funnel friction.
 */
function normalizeThreeStepPriorityActions(actions = [], fallbackActions = [], stepsPerCard = 3) {
  const result = []
  for (let i = 0; i < 3; i++) {
    const act = actions[i] || fallbackActions[i] || {}
    const fb = fallbackActions[i] || {}

    let rawSteps = Array.isArray(act.steps) ? act.steps.map((s) => sanitizeActionText(s, null)).filter(Boolean) : [] // 28 Dec fragment guard
    if (rawSteps.length < stepsPerCard && typeof act.whatToDo === 'string' && act.whatToDo.length > 30) {
      const splitSentences = act.whatToDo.split(/(?<=[.!?])\s+/).filter(Boolean)
      rawSteps = [...rawSteps, ...splitSentences]
    }

    const fbSteps = Array.isArray(fb.steps) && fb.steps.length >= 1 ? fb.steps : [
      fb.whatToDo || 'Pick the one change that unblocks your next application batch.',
      fb.successMetric ? `Done when: ${fb.successMetric}` : 'Write down what changed before you apply again.',
    ]

    const finalSteps = []
    for (let sIdx = 0; sIdx < stepsPerCard; sIdx++) {
      finalSteps.push(rawSteps[sIdx] || fbSteps[sIdx] || fbSteps[0])
    }

    result.push({
      ...fb,
      ...act,
      title: act.title || fb.title || `Priority Action ${i + 1}`,
      category: act.category || fb.category || 'Strategic Optimization',
      whyItMatters: act.whyItMatters || fb.whyItMatters || 'Essential for advancing through your current hiring stage.',
      whatToDo: act.whatToDo || fb.whatToDo || finalSteps.join(' '),
      steps: finalSteps,
      resourceTool: act.resourceTool || fb.resourceTool || 'Career GPS Toolkit',
      duration: act.duration || fb.duration || '1–2 hours',
      successMetric: act.successMetric || fb.successMetric || '100% completion of action steps',
      roiScore: act.roiScore || fb.roiScore || (95 - i * 5),
    })
  }
  return result
}

function normalizeThreeActionMilestones(milestones = [], fallbackMilestones = [], stepsPerCard = 3) {
  const result = []
  for (let i = 0; i < 3; i++) {
    const m = milestones[i] || fallbackMilestones[i] || {}
    const fb = fallbackMilestones[i] || {}

    let rawActions = Array.isArray(m.actions) ? m.actions.map((a) => sanitizeActionText(a, null)).filter(Boolean) : [] // 28 Dec fragment guard (90-day pathway)
    if (rawActions.length < stepsPerCard && typeof m.plan === 'string' && m.plan.length > 20) {
      const splitSentences = m.plan.split(/(?<=[.!?])\s+/).filter(Boolean)
      rawActions = [...rawActions, ...splitSentences]
    }

    const fbActions = Array.isArray(fb.actions) && fb.actions.length >= 1 ? fb.actions : [
      fb.goal || 'Finish the main goal for this period.',
      fb.successSignal ? `Done when: ${fb.successSignal}` : 'Check the result before the next period starts.',
    ]

    const finalActions = []
    for (let aIdx = 0; aIdx < stepsPerCard; aIdx++) {
      finalActions.push(rawActions[aIdx] || fbActions[aIdx] || fbActions[0])
    }

    result.push({
      ...fb,
      ...m,
      period: m.period || fb.period || (i === 0 ? '30 Days' : i === 1 ? '60 Days' : '90 Days'),
      stage: m.stage || fb.stage || `Stage ${i + 1}`,
      goal: m.goal || fb.goal || 'Achieve benchmark conversion targets.',
      actions: finalActions,
      deliverable: m.deliverable || fb.deliverable || 'Execution scorecard',
      successSignal: m.successSignal || fb.successSignal || 'Stage KPI met',
      active: m.active ?? fb.active ?? (i === 0),
      isGoal: m.isGoal ?? fb.isGoal ?? (i === 2),
    })
  }
  return result
}

function normalizeSevenDayQuickPlan(days = [], fallbackDays = [], stepsPerCard = 3) {
  const result = []
  for (let i = 0; i < 7; i++) {
    const d = days[i] || fallbackDays[i] || {}
    const fb = fallbackDays[i] || {}

    let rawSteps = Array.isArray(d.steps) ? d.steps.map((s) => sanitizeActionText(s, null)).filter(Boolean) : [] // 28 Dec fragment guard
    if (rawSteps.length < stepsPerCard && typeof d.action === 'string' && d.action.length > 20) {
      const splitSentences = d.action.split(/(?<=[.!?])\s+/).filter(Boolean)
      rawSteps = [...rawSteps, ...splitSentences]
    }

    const fbSteps = Array.isArray(fb.steps) && fb.steps.length >= 1 ? fb.steps : [
      fb.action || 'Do the main task for today first.',
      fb.deliverable ? `Done when: ${fb.deliverable}` : 'Write down what changed today.',
    ]

    const finalSteps = []
    for (let sIdx = 0; sIdx < stepsPerCard; sIdx++) {
      finalSteps.push(rawSteps[sIdx] || fbSteps[sIdx] || fbSteps[0])
    }

    result.push({
      ...fb,
      ...d,
      day: d.day || i + 1,
      title: d.title || fb.title || `Day ${i + 1} Execution`,
      action: d.action || fb.action || finalSteps.join(' '),
      steps: finalSteps,
      deliverable: d.deliverable || fb.deliverable || 'Day deliverable',
      metricTarget: d.metricTarget || fb.metricTarget || '100% completed',
    })
  }
  return result
}

export function buildDeterministicActionPlan({
  targetRole = 'Software Engineer',
  verifiedSkills = [],
  missingSkills = [],
  missingCoreSkills = null,
  missingSupportingSkills = [],
  bulletAudit = [],
  signals = {},
  bottleneck = {},
  funnelStages = {},
  answers = {},
  apps30d = 0,
  screens = 0,
  resumeJson = {},
  presentCompany = '',
  options = {},
} = {}) {
  // Round58: array role/company crash/fake, null answers/options crash,
  // nested-array skill name .trim crash tha — entry par string/object-only.
  if (typeof targetRole !== 'string' || !targetRole.trim()) targetRole = 'Software Engineer'
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) answers = {}
  if (!options || typeof options !== 'object' || Array.isArray(options)) options = {}
  if (!resumeJson || typeof resumeJson !== 'object' || Array.isArray(resumeJson)) resumeJson = {}
  if (!signals || typeof signals !== 'object' || Array.isArray(signals)) signals = {}
  if (!bottleneck || typeof bottleneck !== 'object' || Array.isArray(bottleneck)) bottleneck = {}
  if (!funnelStages || typeof funnelStages !== 'object' || Array.isArray(funnelStages)) funnelStages = {}
  const archetype = classifyRoleArchetype(targetRole, verifiedSkills)

  // Candidate-Specific Verified Skills
  const verifiedSkillsList = (Array.isArray(verifiedSkills) ? verifiedSkills : [])
    .map((s) => (typeof s === 'string' ? s : [s?.name, s?.skill, s?.keyword].find((v) => typeof v === 'string') || ''))
    .map((s) => s.trim())
    .filter(Boolean)

  // Candidate-Specific Missing Skills
  const missingCandidates = [
    ...(Array.isArray(missingSkills) ? missingSkills : []),
    ...(Array.isArray(options?.missingSkills) ? options.missingSkills : []),
    ...(Array.isArray(resumeJson?.missing_skills) ? resumeJson.missing_skills : []),
    ...(Array.isArray(resumeJson?.missingSkills) ? resumeJson.missingSkills : []),
    ...(Array.isArray(resumeJson?.keywordAlignment?.missingMarketSkillsRanked) ? resumeJson.keywordAlignment.missingMarketSkillsRanked : []),
    ...(Array.isArray(resumeJson?.missingKeywords) ? resumeJson.missingKeywords : []),
  ]
  const missingSkillsList = missingCandidates
    .map((s) => (typeof s === 'string' ? s : [s?.skill, s?.name, s?.keyword].find((v) => typeof v === 'string') || ''))
    .map((s) => s.trim())
    .filter(Boolean)
  const hasExplicitZeroCore = Array.isArray(missingCoreSkills) && missingCoreSkills.length === 0
  const supportingList = Array.isArray(missingSupportingSkills)
    ? missingSupportingSkills.map((s) => (typeof s === 'string' ? s : [s?.skill, s?.name].find((v) => typeof v === 'string') || '')).map((s) => s.trim()).filter(Boolean)
    : []
  const fallbackMissing = hasExplicitZeroCore
    ? supportingList.slice(0, 3)
    : archetype.mandatoryTools.filter((t) => !verifiedSkillsList.some((v) => t.toLowerCase().includes(v.toLowerCase()))).slice(0, 3)
  const finalMissingList = missingSkillsList.length > 0 ? missingSkillsList : fallbackMissing

  // Extract Experience and Company Context
  const expList = Array.isArray(resumeJson?.experience)
    ? resumeJson.experience
    : (Array.isArray(resumeJson?.experiences) ? resumeJson.experiences : [])
  const latestRole = expList[0] || {}
  const rawCompany = [presentCompany, latestRole?.company, latestRole?.employer, latestRole?.companyName].find((v) => typeof v === 'string' && v.trim()) || 'your most recent role'
  const cleanCompany = rawCompany.split('|')[0].trim() || 'your latest company'

  const funnelDiagnosis = options.funnelDiagnosis || funnelStages?.funnelDiagnosis || derive90dFunnelFromAnswers(answers, options.atsScore || 70)
  const roleBenchmark = options.roleBenchmark || funnelStages?.roleBenchmark || getRoleTechBenchmark90d(targetRole, answers.experienceYears || resumeJson?.totalExperienceYears || 3)

  const playbookPlan = buildDynamicPlaybookPlan({
    targetRole,
    experienceYears: answers.experienceYears ?? resumeJson?.totalExperienceYears ?? 3,
    answers,
    funnelDiagnosis,
    roleBenchmark,
    keywordAlignment: resumeJson?.keywordAlignment || options.keywordAlignment || {},
    missingSkills: finalMissingList,
    skillsOnlyUnverified: options.skillsOnlyUnverified || [],
    verifiedSkills: verifiedSkillsList,
    linkedinSignals: options.linkedinSignals || {},
    signals,
    resumeJson,
    presentCompany: cleanCompany,
    bulletAudit,
    variationSeed: options.variationSeed || Date.now(),
  })

  const normalizedPriority = normalizeThreeStepPriorityActions(playbookPlan.priorityActions || [], [], 2)
  const normalizedMilestones = normalizeThreeActionMilestones(playbookPlan.milestonePathway || [], [], 2)
  const normalizedSevenDay = normalizeSevenDayQuickPlan(playbookPlan.sevenDayQuickPlan || [], [], 2)

  // Template body cause-driven (27 Dec 2026, Aditya fallback decision):
  // before, the deterministic plan was 76-94% the same across six candidates,
  // 39 steps, shared steps 67%. Now both steps of every card are made from the candidate's
  // real cause — matched situation, missing skill,
  // verified proof, latest company, stated problem — the playbook body
  // is only grounding; that same text does not go to the candidate. Steps
  // 39 to 26 (2 per card), and the generic line is removed.
  const situations = Array.isArray(playbookPlan.matchedSituations) ? playbookPlan.matchedSituations : []
  const statedProblem = answerText(answers.frustration)
    || (answers.biggestChallenge && answers.biggestChallenge !== 'Other' ? answerText(answers.biggestChallenge) : '')
  const pick = (arr, i) => (arr.length ? arr[Math.abs(i) % arr.length] : null)
  // Every step has its own number: the variant and the parts rotate separately
  // so a step does not repeat even inside one plan.
  let stepCounter = 0
  const causeStep = () => {
    const n = stepCounter++
    const sit = pick(situations, n)
    const missing = pick(finalMissingList, Math.floor(n / 2))
    const verified = pick(verifiedSkillsList, Math.floor(n / 3))
    const variants = [
      sit?.actionableFix ? `Your main blocker first: ${sit.actionableFix}` : null,
      missing ? `Close your ${missing} gap for ${targetRole} roles: learn the basics, then add one honest proof line only after you have used it.` : null,
      verified ? `Prove ${verified} from your ${cleanCompany} work: pick one bullet, name the task, the tool, and the result in plain words.` : null,
      sit?.diagnosis ? `Fix this first: ${sit.diagnosis}` : null,
      statedProblem ? `Work on the problem you wrote yourself: "${statedProblem.slice(0, 160)}" — note the last three times it happened and what they had in common.` : null,
      verified ? `Say your ${verified} story from ${cleanCompany} out loud in one minute: problem, your part, result. Record it once and listen.` : null,
      missing ? `Find two live ${targetRole} job posts asking for ${missing}; copy the exact words they use into your notes, not into your resume yet.` : null,
      sit?.rootCause ? `Why this keeps happening: ${sit.rootCause} Write one line on how you will answer it on the next call.` : null,
      verified ? `Open your ${cleanCompany} bullet that uses ${verified} and underline the number in it; if there is no number, write what changed because of that work.` : null,
      missing ? `Spend forty minutes on ${missing} basics today, then write three lines on where it would fit in your ${cleanCompany} work.` : null,
      sit?.exampleScript ? `Practice this line out loud twice: ${sit.exampleScript}` : null,
      verified ? `Message one person from ${cleanCompany} who saw your ${verified} work and ask if they will back it up if a recruiter calls.` : null,
      missing ? `Check whether ${missing} is truly needed for the ${targetRole} posts you want, or only nice to have; note the answer with two post links.` : null,
      sit?.exitKpi ? `Your finish line for this blocker: ${sit.exitKpi} Write today's number next to it.` : null,
    ].filter(Boolean)
    return variants.length ? variants[n % variants.length] : null
  }
  const applyCauseBody = (cards, key, withWhy) => cards.forEach((card, i) => {
    const pair = [causeStep(), causeStep()].filter(Boolean)
    if (pair.length) card[key] = pair.slice(0, 2)
    if (withWhy) {
      const sit = pick(situations, i)
      if (sit?.diagnosis && card.whyItMatters) card.whyItMatters = sit.diagnosis
    }
  })
  applyCauseBody(normalizedPriority, 'steps', true)
  applyCauseBody(normalizedSevenDay, 'steps', false)
  applyCauseBody(normalizedMilestones, 'actions', false)
  if (statedProblem && normalizedSevenDay[0] && Array.isArray(normalizedSevenDay[0].steps)) {
    normalizedSevenDay[0].steps = [
      `Start with the problem you wrote yourself: "${statedProblem.slice(0, 220)}" — today, write down the last three times it happened and what each one had in common.`,
      ...normalizedSevenDay[0].steps.slice(1),
    ]
  }

  return finalizeOverviewPlan({
    ...playbookPlan,
    candidateStatedProblem: statedProblem || null,
    priorityActions: normalizedPriority,
    top_actions: normalizedPriority,
    milestonePathway: normalizedMilestones,
    strategicRoadmap: normalizedMilestones,
    roadmap: normalizedMilestones,
    sevenDayQuickPlan: normalizedSevenDay,
    unquantifiedBulletsCount: playbookPlan.unquantifiedBulletsCount,
    totalBulletsCount: playbookPlan.totalBulletsCount,
    missingSkillsPriority: finalMissingList.slice(0, 5),
  }, { missingSkills: finalMissingList, targetRole, presentCompany: cleanCompany, alreadyTried: answers.alreadyTried || [] })
}

export async function generateDynamicActionPlan({
  targetRole = 'Software Engineer',
  answers = {},
  resumeJson = {},
  verifiedSkills = [],
  missingSkills = [],
  missingCoreSkills = null,
  missingSupportingSkills = [],
  skillsOnlyUnverified = [],
  bulletAudit = [],
  resumeSectionAudit = {},
  linkedinAudit = {},
  linkedinSignals = {},
  signals = {},
  bottleneck = {},
  funnelStages = {},
  options = {},
} = {}) {
  const startTime = Date.now()
  const variationSeed = options.variationSeed || Date.now()
  const presentCompany = options.presentCompany || resumeJson?.experience?.[0]?.company || resumeJson?.experiences?.[0]?.company || 'Recent Role'
  const apps30d = Number(answers.applicationsLast30Days || Math.round((funnelStages.applications90d || 0) / 3) || 0)
  const apps90d = Number(funnelStages.applications90d || apps30d * 3 || 0)
  const screens = Number(funnelStages.recruiterScreens || funnelStages.screens || answers.recruiterScreens || 0)
  const techs = Number(funnelStages.technicalRounds || 0)
  const offers = Number(funnelStages.offers || 0)
  const callbackRate = apps90d > 0 ? ((screens / apps90d) * 100).toFixed(1) : '0.0'
  const bottleneckPhase = bottleneck.phaseId || (screens === 0 || Number(callbackRate) < 5 ? 2 : 3)
  const missingSkillsList = (Array.isArray(missingSkills) && missingSkills.length > 0 ? missingSkills : (Array.isArray(options.missingSkills) ? options.missingSkills : []))
    .map((s) => (typeof s === 'string' ? s : s?.skill || s?.name || ''))
    .filter(Boolean)
  const skillsOnlyList = (Array.isArray(skillsOnlyUnverified) ? skillsOnlyUnverified : [])
    .map((s) => (typeof s === 'string' ? s : s?.skill || s?.name || ''))
    .filter(Boolean)

  const weakResumeAreas = Object.entries(resumeSectionAudit || {})
    .filter(([, v]) => v && (v.score10 < 8 || v.hurtingReason))
    .map(([k, v]) => `${v.name || k} (${v.score10 ?? '?'}/10: ${v.hurtingReason || v.requiredImprovement || 'needs polish'})`)
    .slice(0, 5)

  const linkedinGapParts = Object.entries(linkedinAudit || {})
    .filter(([, v]) => v && (v.score10 < 8 || v.hurtingReason))
    .map(([k, v]) => `${v.name || k} (${v.score10 ?? '?'}/10: ${v.hurtingReason || 'needs optimization'})`)
  if (linkedinSignals?.postsLast30Days === 0) linkedinGapParts.push('0 posts in 30d')
  if (typeof linkedinSignals?.connectionsCount === 'number' && linkedinSignals.connectionsCount < 500) {
    linkedinGapParts.push(`connections ${linkedinSignals.connectionsCount} (<500)`)
  }

  const funnelDiagnosis = options.funnelDiagnosis || funnelStages?.funnelDiagnosis || derive90dFunnelFromAnswers(answers, options.atsScore || 70)
  const roleBenchmark = options.roleBenchmark || funnelStages?.roleBenchmark || getRoleTechBenchmark90d(targetRole, answers.experienceYears || 3)

  const fallback = buildDeterministicActionPlan({
    targetRole,
    verifiedSkills,
    missingSkills: missingSkillsList,
    missingCoreSkills,
    missingSupportingSkills,
    bulletAudit,
    signals,
    bottleneck,
    funnelStages,
    answers,
    apps30d,
    screens,
    resumeJson,
    presentCompany,
    options: {
      ...options,
      variationSeed,
      skillsOnlyUnverified: skillsOnlyList,
      funnelDiagnosis,
      roleBenchmark,
    },
  })

  const hiringManagerSearches = Array.isArray(fallback.hiringManagerSearches) && fallback.hiringManagerSearches.length > 0
    ? fallback.hiringManagerSearches
    : [`${targetRole} Manager`, `Head of ${targetRole}`, `Director of ${targetRole}`]
  const hiringManagerSearchQuery = fallback.hiringManagerSearchQuery || fallback.booleanSearchString || hiringManagerSearches[0]

  const systemPrompt = `You are the Lead Career Strategist and Technical Recruiter at Career GPS.
Your task is to generate a highly actionable, candidate-specific 7-Day Rapid Triage Plan, a 30/60/90 Day Milestone Pathway, and an executive 6-Second Recruiter Verdict.
Zero generic advice, zero corporate fluff.

GROUNDING IN SITUATIONAL PLAYBOOK (MANDATORY):
Review the candidate's MATCHED SITUATIONAL DIAGNOSES (PLAYBOOK). Ground your 7-day plan, 30/60/90 day milestones, and recruiter verdict directly in these specific root causes, concrete fixes, and interview scripts. Zero corporate fluff, zero generic career advice. Strictly ban AI buzzwords: no leverage, utilize, spearhead, holistic, synergy, paradigm, trajectory, delve, foster, robust, elevate, optimize, ecosystem. NEVER suggest Pramp or peer mock interview platforms; suggest solo self-recorded 15-minute call practice instead.

PLAIN-ENGLISH STYLE RULE (MANDATORY):
Write like you are explaining to a 12-year-old friend. Use short, direct sentences (max 12–15 words) and simple everyday words. NEVER use corporate, HR, or AI jargon. Strictly ban words like: velocity, bottleneck, pipeline, diagnostic, calibration, alignment, leverage, utilize, spearhead, holistic, synergy, paradigm, trajectory, quantification, framing, architecture, stakeholder, executive, conversion, remediation, ecosystem, deliverables, actionable insights, or dossier.
- Instead of "Conversion Velocity" write "How Fast You Get Calls"
- Instead of "Primary Bottleneck / Friction" write "Where You Are Getting Stuck"
- Instead of "Quantified Impact" write "Numbers & Results"
- Instead of "Demonstrated in Work Experience" write "Proven in Your Jobs"
- Instead of "Listed in Skills Only" write "Listed, Not Shown in Work"
- Instead of "Recruiter Screen Elevator Pitch" write "Your 1-Minute Intro on Calls"
- Instead of "Target Keyword Alignment" write "Job Keywords Match"

90-DAY FUNNEL PHASE TAILORING & CRAFTURE PLAYBOOK MANDATES:
Tailor the 7-day quick plan and 30/60/90 milestones directly to candidate's diagnosed funnel phase using these core playbooks:
- Phase 1 (Resume -> Screening Call): Primary bottleneck is top-of-funnel conversion — getting more recruiter calls and assessments from applications.
  * JDC Method & Acronym Pairing: match exact keywords from target JDs, always pairing acronyms (e.g. 'Search Engine Optimization (SEO)', 'Continuous Integration and Continuous Delivery (CI/CD)').
  * Single-Column Plain-Text Layout: enforce clean 1-column linear formatting (Arial/Calibri, no tables, icons, headers, or footers; maintain 1 consistent master resume).
  * Rapid Assessment Clearance: never skip or delay email assessments (complete within 24-48 hours + follow up with recruiter).
  * Application Hygiene: audit autofill applications to fix blank fields and automatic 'N/A' errors; diversify across multi-portal pipelines (Company Career Portals, LinkedIn, Dice, Monster, CareerBuilder).
- Phase 2 (Screening -> Technical Round): Candidate gets calls/assessments but fails to turn them into live technical interviews.
  * Call Discipline: answer or return recruiter calls within 15-30 minutes, reply to emails in 1-2 hours, use a quiet room and headset (never take calls driving), and never sound desperate.
  * Resume-to-Voice Verification Sheet: keep an on-screen cheatsheet with exact dates, titles, 3 key metrics per role, and work-auth status so verbal answers match the resume 100%.
  * 5-Part Project Structure: explain projects in 5 steps (Overview -> Business Problem -> Tech Stack -> Your Contribution -> Results).
  * PREP Behavioral Method: answer behavioral questions with Point -> Reason -> Example -> Point under 60 seconds.
  * Follow-Up Discipline: send thank-you email within 2-4 hours; send polite status check after 5 business days.
- Phase 3 (Technical -> Final Round): Candidate passes screens but drops before or at final rounds.
  * Zero-Proxy Fluency: 100% independent live coding with think-aloud structure (Clarify -> Brute -> Optimize -> Test); zero AI bots or live proxies.
  * 10-Area Company Research Checklist: research Company, Product, Customers, Business Model, Tech Stack, JD duties, Team, Role expectations, News, Insights + formulate a 60-second company pitch.
  * Contribution Matrix: cleanly separate personal code and architectural decisions from team-level work (strict 'I designed / I implemented').
  * Feynman Technique & Rig Check: explain complex architectures simply in plain 5th-grade English, cut filler words ('umm', 'actually', 'basically'), and certify hardware rig (eye-level webcam, directional mic, backup 5G hotspot).
- Phase 4 (Final Round -> Offer): Candidate reaches final rounds without offers. Address these 4 areas dynamically:
  * Behavioral & Human Connection: Prepare warm STAR stories, answer "Why this job/company/leaving?" clearly, send a 24-hour thank-you note, and ask the 5 Closing Questions: (1) "What would success look like for someone in this position during the first 90 days?" (2) "What are the most important challenges the person joining this role will need to solve?" (3) "How does this team collaborate with other departments?" (4) "What qualities have made people successful in this position?" (5) "Is there anything about my experience or qualifications that you would like me to clarify before we conclude?"
  * Salary & Expectations: Set target, acceptable, and minimum pay numbers; focus on total compensation; share non-negotiables calmly.
  * Decision & Document Readiness: Set offer decision rules upfront, brief 2-3 references in advance, and keep ID/visa/degree papers ready.
  * Career Gap / Job-Hopping: Frame transitions around growth and 2-3 year direction without criticizing past employers.
- Offer-to-Joining Guidance (when candidate has an offer or joining delay):
  * If delayed/blocked: cross-check job dates/titles/degrees using genuine history only (never fabricate documents), brief past HR/references, monitor BGC portals, confirm written visa/location terms before resigning, and keep one fast HR email thread.
  * If evaluating/onboarding: review full written offer terms (never rely on verbal promises), score with a 4-part decision matrix, set a transition budget, and complete Day-1 equipment/login checks early.
- ROOT CAUSE PRIORITY ORDER: Always order issues by (1) Critical Blocker (visa/BGC/missing required credential), (2) High-Priority Root Cause (current phase bottleneck), (3) Supporting Root Cause (networking/follow-up/setup), (4) External Constraint (kept separate from candidate-controlled steps).
- PERSONALIZATION & ANTI-REPETITION RULE: Keep Crafture's playbook strategy and exact candidate numbers intact, but rewrite every pointer naturally in the candidate's own context (naming their latest company "${presentCompany}", top missing skills, YOE level, and stated frustration/challenge). Never repeat identical boilerplate phrases across cards. Keep 100% 5th-grade plain English, zero corporate/AI buzzwords, and zero internal Phase thresholds.
${funnelDiagnosis.easyApplyTrap ? '- EASY APPLY TRAP WARNING: Candidate relies heavily on Easy Apply with low conversion. Explicitly mandate shifting to tailored direct company ATS applications and targeted networking in Day 1-7.' : ''}
- STRICT PRIVACY RULE: NEVER quote internal threshold numbers or rules (such as 35/36, 13/16, 4/5, 4,000 apps, or the 60% Easy Apply rule) to the candidate in any output field. Only give practical, plain-English steps.

CANDIDATE-SPECIFIC REQUIREMENTS:
1. recruiterVerdict: Synthesize an executive 2-3 sentence recruiter diagnostic explaining why the candidate is getting screened out or stalled, directly addressing their funnel numbers, 90-day phase (${funnelDiagnosis.phase}: ${funnelDiagnosis.phaseName}), and unquantified bullets.
2. hiringManagerSearchQuery (and booleanSearchString): Short, clean LinkedIn hiring manager title for ${targetRole} (use this ground truth: ${hiringManagerSearchQuery}). Never output long Boolean AND ("Hiring") queries.
3. coldOutreachScript: A ready-to-send 3-line outreach DM (under 45 words) tailored to candidate's targetRole, recent company, and top win.
4. priorityActions: Exactly 3 high-ROI prioritized actions. Each action MUST have a "title", "category", "whyItMatters", "whatToDo", and a "steps" array containing EXACTLY 3 distinct, non-generic bullet points (20-35 words each) naming exact tools, metrics, or execution steps.
5. sevenDayQuickPlan: 7 days of deep, problem-specific tasks. Each day MUST have a "title", an "action" summary, a "steps" array containing EXACTLY 3 distinct, non-generic bullet points (20-35 words each) naming exact skills, resume bullets, or LinkedIn sections to fix, a concrete "deliverable", and a measurable "metricTarget".
6. milestonePathway: 30, 60, and 90-day connected milestones. Each milestone MUST have a "goal" + an "actions" array of at least 3 specific problem-calibrated bullet points (20-35 words each) tied directly to the candidate's bottleneck phase and funnel math, plus a clear "successSignal" KPI.
Respond in STRICT JSON format matching the schema provided.`

  const userPrompt = `CANDIDATE DIAGNOSTIC CONTEXT:
Target Role: ${targetRole}
Recent Company Context: ${presentCompany}
90-Day Funnel Phase: ${funnelDiagnosis.phase} (${funnelDiagnosis.phaseName})
Phase Trigger: ${funnelDiagnosis.triggerReason} | Target: ${funnelDiagnosis.targetGoal}
90-Day Funnel Rates: Call Rate: ${funnelDiagnosis.callRatePct}% | Screen->Tech: ${funnelDiagnosis.screenToTechPct}% | Tech->Final: ${funnelDiagnosis.techToFinalPct}%
Application Volume & Mix (90 Days):
- Total Applications (90d): ${funnelDiagnosis.totalApps90d} (30-day volume: ${apps30d})
- Easy Apply: ${funnelDiagnosis.easyApplyCount90d} (${funnelDiagnosis.easyApplyPct}%)
- Long / Direct ATS Apply: ${funnelDiagnosis.longDirectApps90d} (${funnelDiagnosis.longApplyPct}%)
- Easy Apply Trap Status: ${funnelDiagnosis.easyApplyTrap ? 'ACTIVE (mostly Easy Apply - shift to direct company portals)' : 'Healthy application mix'}
Funnel Stage Counts:
- Recruiter Screens: ${funnelDiagnosis.calls90d}
- Assessments / AI Interviews: ${(funnelDiagnosis.assessments90d || 0) + (funnelDiagnosis.aiInterviews90d || 0)}
- Technical Rounds: ${funnelDiagnosis.techRounds90d}
- Final Rounds: ${funnelDiagnosis.finalRounds90d}
- Written Offers: ${funnelDiagnosis.offers90d}
- Offer & Joining Status: ${answers?.funnel90d?.joiningStatus || answers?.joiningStatus || 'No Offer Yet'}
- Diagnostic Experience Lens (${getDiagnosticLensForProfile(funnelDiagnosis.phaseNumber, answers.experienceYears ?? resumeJson?.totalExperienceYears ?? 3).experienceLens.label}): ${getDiagnosticLensForProfile(funnelDiagnosis.phaseNumber, answers.experienceYears ?? resumeJson?.totalExperienceYears ?? 3).experienceLens.focus}
Candidate Search Habits & Pain Points:
- Targeted JD Match %: ${Array.isArray(answers.targetedMatchPct) ? answers.targetedMatchPct.join(', ') : (answers.targetedMatchPct || 'Not specified')}
- Search Channels Used: ${Array.isArray(answers.searchMethods) ? answers.searchMethods.join(', ') : (answers.searchMethods || 'Not specified')}
- External Help / Agency: ${answers.externalHelp || 'Solo'}
- Weekly Outreach / Monthly Referrals: ${answers.outreach || '0'} DMs/wk | ${answers.referralsMonth || '0'} referrals/mo
- Already Tried: ${Array.isArray(answers.alreadyTried) ? answers.alreadyTried.join(', ') : (answers.alreadyTried || 'None')}
- ALREADY-TRIED RULE (27 Dec 2026): never suggest again anything in Already Tried, in any card title, step or milestone. For each tried item give only the next level: measure why it did not work, compare results, change only one variable. Code checks every step against Already Tried and replaces repeats.
- Biggest Frustration / Challenge: ${answerText(answers.frustration) || (answers.biggestChallenge !== 'Other' ? answerText(answers.biggestChallenge) : '') || 'Not specified'}
MATCHED SITUATIONAL PLAYBOOK DIAGNOSES:
${(fallback.matchedSituations || []).map((s) => `• [${s.id}] ${s.area} | Trigger: ${s.trigger}\n  Diagnosis: ${s.diagnosis}\n  Root Cause: ${s.rootCause}\n  Actionable Fix: ${s.actionableFix}\n  Script/Example: ${s.exampleScript}\n  Exit KPI: ${s.exitKpi}`).join('\n\n')}

Market Benchmark (${roleBenchmark.targetRole || targetRole}, ${roleBenchmark.experienceTier || 'Mid'}): Target Apps (90d): ${roleBenchmark.targetApps90d} | Min ATS: ${roleBenchmark.minAtsTarget} | Calls: ${roleBenchmark.expectedCalls90d} | Tech: ${roleBenchmark.expectedTech90d} | Final: ${roleBenchmark.expectedFinal90d}
Weak/Hurting Resume Areas & Summary Gaps:
- Unquantified Resume Bullets: ${fallback.unquantifiedBulletsCount} of ${fallback.totalBulletsCount}
- Section Audit Gaps: ${weakResumeAreas.join('; ') || 'Executive summary & quantified experience bullets need calibration'}
- Contact Merge Anomaly: ${Boolean(signals?.contactMerge?.isContactMerged)}
Verified Technical Skills: ${verifiedSkills.slice(0, 12).join(', ') || 'Core technical stack'}
Missing Core Market Skills (${Array.isArray(missingCoreSkills) ? missingCoreSkills.length : fallback.missingSkillsPriority.length}): ${(Array.isArray(missingCoreSkills) ? missingCoreSkills : fallback.missingSkillsPriority).slice(0, 5).join(', ') || 'NONE (0 core skills missing — DO NOT invent missing tools like Snowflake, BigQuery, or dbt; focus Priority #1 on proving listed-only skills in work bullets with real numbers)'}
Missing Supporting Skills: ${(Array.isArray(missingSupportingSkills) ? missingSupportingSkills : []).slice(0, 5).join(', ') || 'None'}
Listed in Skills Only (Unverified in Bullets): ${skillsOnlyList.slice(0, 10).join(', ') || 'None flagged'}
LinkedIn Audit Gaps: ${linkedinGapParts.join('; ') || 'Featured section empty, headline SEO, and outbound velocity'}

OUTPUT JSON SCHEMA:
{
  "recruiterVerdict": "2-3 crisp sentences diagnosing the candidate's exact screening bottleneck based on funnel numbers and unquantified bullets",
  "hiringManagerSearchQuery": ${JSON.stringify(hiringManagerSearchQuery)},
  "booleanSearchString": ${JSON.stringify(hiringManagerSearchQuery)},
  "coldOutreachScript": "Under 45-word 3-line DM referencing recent company and top achievement",
  "priorityActions": [
    {
      "title": "Action title (e.g. Quantify Top 5 Resume Bullets with Domain Metric Proof)",
      "category": "Resume Achievement Calibration",
      "whyItMatters": "Recruiters scan applications in under 10 seconds...",
      "whatToDo": "Rewrite top 5 achievement bullets using STAR Method (Situation, Task, Action, Result)...",
      "steps": [
        "Concrete step 1 naming exact tools, metrics, or execution steps (20-35 words)",
        "Concrete step 2 (20-35 words)",
        "Concrete step 3 (20-35 words)"
      ],
      "resourceTool": "Crafture STAR Achievement Formatter",
      "duration": "2–3 hours",
      "successMetric": "100% of top role bullets contain verified hard numbers"
    }
  ],
  "sevenDayQuickPlan": [
    {
      "day": 1,
      "title": "Short punchy day title (e.g. Target Keyword & Competency Audit)",
      "action": "Summary of today's execution",
      "steps": [
        "Concrete step 1 (20-35 words)",
        "Concrete step 2 (20-35 words)",
        "Concrete step 3 (20-35 words)"
      ],
      "deliverable": "Tangible artifact produced today",
      "metricTarget": "Measurable benchmark or quantifiable goal"
    }
  ],
  "milestonePathway": [
    {
      "period": "30 Days",
      "stage": "Stage Name",
      "goal": "Core 30-day objective calibrated to bottleneck phase (20-30 words)",
      "actions": [
        "Specific problem-calibrated tactic 1 naming exact skills/assets",
        "Specific problem-calibrated tactic 2 with measurable volume",
        "Specific problem-calibrated tactic 3"
      ],
      "deliverable": "Tangible 30-day deliverable",
      "successSignal": "Measurable threshold signal",
      "active": true
    },
    {
      "period": "60 Days",
      "stage": "Stage Name",
      "goal": "Core 60-day objective",
      "actions": [
        "Concrete tactical action 1",
        "Concrete tactical action 2",
        "Concrete tactical action 3"
      ],
      "deliverable": "Tangible 60-day deliverable",
      "successSignal": "Measurable threshold signal",
      "active": false
    },
    {
      "period": "90 Days",
      "stage": "Stage Name",
      "goal": "Core 90-day objective",
      "actions": [
        "Concrete tactical action 1",
        "Concrete tactical action 2",
        "Concrete tactical action 3"
      ],
      "deliverable": "Tangible 90-day deliverable",
      "successSignal": "Measurable threshold signal",
      "isGoal": true,
      "active": false
    }
  ]
}`

  // Fallback chain (Aditya, 27 Dec 2026 IST 02:46): GPT-OSS primary,
  // on fail, GPT-OSS tries again, then Gemini Flash-Lite through OpenRouter,
  // and the template last of all. Test stand-in seam (0 paid):
  // options.generateFn runs all three attempts; production
  // undefined = llmGateway. If the stand-in fails, no paid call goes.
  const generate = typeof options.generateFn === 'function'
    ? options.generateFn
    : (req) => llmGateway.generate(req)
  const chainResult = await runFallbackChain({
    lane: 'action_plan',
    generate,
    primaryModel: options.model || undefined,
    request: (attempt) => ({
      purpose: 'dynamic_action_plan',
      task: 'action_plan_generation',
      messages: [
        { role: 'system', content: systemPrompt + PRECISION.diagnosis },
        { role: 'user', content: userPrompt },
      ],
      responseFormat: { type: 'json_object' },
      temperature: attempt.role === 'primary' ? 0.5 : 0.2,
      maxTokens: 3000,
      // GPT-OSS writing a 3000-token plan: 60s per attempt (production
      // timed out at 6395ms x3 under the old 15s budget). Flash-Lite 45s.
      timeoutMs: attempt.role === 'gemini_fallback' ? 45000 : (options.timeoutMs || 60000),
    }),
    validate: (res) => {
      const parsed = safeParseJson(res?.text || res?.content || '')
      return Boolean(parsed
        && Array.isArray(parsed.sevenDayQuickPlan) && parsed.sevenDayQuickPlan.length >= 5
        && Array.isArray(parsed.milestonePathway) && parsed.milestonePathway.length >= 3)
    },
  })
  const response = chainResult.response
  const chainMeta = {
    fallbackTrace: chainResult.trace,
    degraded: chainResult.degraded,
    degradedReason: chainResult.degradedReason,
    adminFlags: chainResult.adminFlags,
    needsAdminReview: chainResult.usedTemplate,
    actualModel: chainResult.actualModel,
    fallbackAttemptRole: chainResult.attemptRole,
  }

  if (response) {
    const rawText = response?.text || response?.content || '{}'
    const parsed = safeParseJson(rawText)

    if (
      parsed &&
      Array.isArray(parsed.sevenDayQuickPlan) &&
      parsed.sevenDayQuickPlan.length >= 5 &&
      Array.isArray(parsed.milestonePathway) &&
      parsed.milestonePathway.length >= 3
    ) {
      console.log(`[DynamicActionPlanAgent] ✔ Generated dynamic AI action plan in ${Date.now() - startTime}ms`)
      const normalizedPriorityActions = normalizeThreeStepPriorityActions(
        parsed.priorityActions,
        fallback.priorityActions || fallback.top_actions || []
      )
      const normalizedMilestones = normalizeThreeActionMilestones(
        parsed.milestonePathway,
        fallback.milestonePathway || fallback.strategicRoadmap || []
      )
      const normalizedSevenDayPlan = normalizeSevenDayQuickPlan(
        parsed.sevenDayQuickPlan,
        fallback.sevenDayQuickPlan || []
      )

      const resolvedQuery = parsed.hiringManagerSearchQuery || parsed.booleanSearchString || fallback.hiringManagerSearchQuery || fallback.booleanSearchString

      return finalizeOverviewPlan({
        recruiterVerdict: parsed.recruiterVerdict || parsed.sixSecondRecruiterVerdict || fallback.recruiterVerdict,
        sixSecondRecruiterVerdict: parsed.sixSecondRecruiterVerdict || parsed.recruiterVerdict || fallback.sixSecondRecruiterVerdict,
        hiringManagerSearches: fallback.hiringManagerSearches || hiringManagerSearches,
        hiringManagerSearchQuery: resolvedQuery,
        booleanSearchString: resolvedQuery,
        coldOutreachScript: parsed.coldOutreachScript || fallback.coldOutreachScript,
        priorityActions: normalizedPriorityActions,
        top_actions: normalizedPriorityActions,
        unquantifiedBulletsCount: fallback.unquantifiedBulletsCount,
        totalBulletsCount: fallback.totalBulletsCount,
        missingSkillsPriority: fallback.missingSkillsPriority,
        sevenDayQuickPlan: normalizedSevenDayPlan,
        milestonePathway: normalizedMilestones,
        strategicRoadmap: normalizedMilestones,
        roadmap: normalizedMilestones,
        matchedSituations: fallback.matchedSituations || [],
        isDynamic: true,
        ...chainMeta,
      }, { missingSkills: missingSkillsList, targetRole, presentCompany, alreadyTried: answers.alreadyTried || [] })
    }
  }

  const normalizedFallbackPriority = normalizeThreeStepPriorityActions(
    fallback.priorityActions || fallback.top_actions || [],
    [],
    2
  )
  const normalizedFallbackMilestones = normalizeThreeActionMilestones(
    fallback.milestonePathway || fallback.strategicRoadmap || [],
    [],
    2
  )
  const normalizedFallbackSevenDay = normalizeSevenDayQuickPlan(
    fallback.sevenDayQuickPlan || [],
    [],
    2
  )

  return finalizeOverviewPlan({
    ...fallback,
    priorityActions: normalizedFallbackPriority,
    top_actions: normalizedFallbackPriority,
    milestonePathway: normalizedFallbackMilestones,
    strategicRoadmap: normalizedFallbackMilestones,
    roadmap: normalizedFallbackMilestones,
    sevenDayQuickPlan: normalizedFallbackSevenDay,
    matchedSituations: fallback.matchedSituations || [],
    isDynamic: false,
    ...chainMeta,
  }, { missingSkills: missingSkillsList, targetRole, presentCompany, alreadyTried: answers.alreadyTried || [] })
}

export default {
  generateDynamicActionPlan,
  buildDeterministicActionPlan,
}
