import { llmGateway } from '../ai/gateway/llmGateway.js'
import { derive90dFunnelFromAnswers, getRoleTechBenchmark90d } from '../utils/funnelPhaseEngine.js'
import {
  matchCandidateSituations,
  buildDynamicPlaybookPlan,
} from '../utils/situationalPlaybookEngine.js'
import { getDiagnosticLensForProfile } from '../utils/craftureKnowledgeBase.js'
import { PRECISION } from '../ai/promptPrecision.js'
import { finalizeOverviewPlan, checkOverviewRepetition, checkPlanAlreadyTried } from './overviewRepeatGate27Dec.js'
import { runFallbackChain } from './fallbackChain27Dec.js'
import { answerText } from '../utils/assessmentFormatting.js'
import { sanitizeActionText } from '../utils/unlockedQualityFixes.js'
import { garbleIn } from './sectionGarbleGuard28Dec.js'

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

// Phase 6R item 3 (29 Dec 2026): post-LLM unverified SaaS/CRM guard.
// Phase 6Q banned HubSpot/Salesforce in the prompt only; a prompt is not
// enforcement. Single-capital brands (Salesforce, Zoho, Jira) also slipped
// the camelCase tool-token critic below. This catalog is checked
// deterministically after the LLM: (1) validateActionPlanOutput raises a
// precise grounding fault so the bounded repair chain can rewrite the
// step, and (2) attachShippedPlanValidation strips any survivor from the
// shipped plan, so an unverified brand never reaches the candidate even
// when every repair attempt repeats it. A brand is allowed only when it
// is in verified / JD-missing / skills-only lists, or is the candidate's
// present company or named in the target role (e.g. Salesforce Admin).
// Ambiguous common words (Monday, Linear, Front, Drift, bare Outreach)
// are deliberately absent — only unambiguous brand forms are listed.
const SAAS_CRM_CATALOG = [
  ['HubSpot', 'HubSpot'], ['Salesforce', 'Salesforce'], ['Zoho', 'Zoho'],
  ['Pipedrive', 'Pipedrive'], ['Zendesk', 'Zendesk'],
  ['Freshsales', 'Freshsales'], ['Freshdesk', 'Freshdesk'],
  ['Freshworks', 'Freshworks'], ['Monday.com', 'Monday\\.com'],
  ['Asana', 'Asana'], ['ClickUp', 'ClickUp'], ['Jira', 'Jira'],
  ['Confluence', 'Confluence'], ['ServiceNow', 'ServiceNow'],
  ['Workday', 'Workday'], ['NetSuite', 'NetSuite'],
  ['Dynamics 365', '(?:Microsoft\\s+)?Dynamics(?:\\s+365)?'],
  ['Marketo', 'Marketo'], ['Pardot', 'Pardot'], ['Salesloft', 'Salesloft'],
  ['Outreach.io', 'Outreach\\.io'], ['Apollo.io', 'Apollo\\.io'],
  ['ActiveCampaign', 'ActiveCampaign'], ['Mailchimp', 'Mailchimp'],
  ['Klaviyo', 'Klaviyo'], ['Braze', 'Braze'], ['Iterable', 'Iterable'],
  ['Gainsight', 'Gainsight'], ['ChurnZero', 'ChurnZero'],
  ['Gong', 'Gong(?:\\.io)?'], ['Intercom', 'Intercom'],
  ['Help Scout', 'Help\\s+Scout'], ['Airtable', 'Airtable'],
  ['Smartsheet', 'Smartsheet'], ['Wrike', 'Wrike'], ['Trello', 'Trello'],
  ['Basecamp', 'Basecamp'], ['Copper CRM', 'Copper\\s+CRM'],
  ['Insightly', 'Insightly'], ['Keap', 'Keap'],
  ['Constant Contact', 'Constant\\s+Contact'], ['SugarCRM', 'SugarCRM'],
  ['SuiteCRM', 'SuiteCRM'], ['Odoo', 'Odoo'], ['Bitrix24', 'Bitrix24'],
].map(([name, pattern]) => ({
  name,
  key: name.toLowerCase().replace(/[^a-z0-9]/g, ''),
  re: new RegExp(`\\b(?:${pattern})(?:\\s+(?:CRM|platform|software|suite|tool|dashboard|workspace|account))?(?:'s|’s)?(?![A-Za-z0-9])`, 'gi'),
}))
const SAAS_CRM_NAMES_LOWER = new Set(SAAS_CRM_CATALOG.map((t) => t.name.toLowerCase()))

function saasCrmAllowedKeys(ctx = {}) {
  const lists = [ctx.verifiedSkills, ctx.missingSkills, ctx.missingCoreSkills,
    ctx.missingSupportingSkills, ctx.skillsOnlyUnverified]
  const keys = []
  for (const list of lists) {
    for (const item of (Array.isArray(list) ? list : [])) {
      const label = typeof item === 'string' ? item : (item?.name || item?.skill || item?.keyword || '')
      const key = String(label).toLowerCase().replace(/[^a-z0-9]/g, '')
      if (key) keys.push(key)
    }
  }
  for (const extra of [ctx.presentCompany, ctx.targetRole]) {
    const key = String(extra || '').toLowerCase().replace(/[^a-z0-9]/g, '')
    if (key) keys.push(key)
  }
  return keys
}

function unverifiedSaasCrmTools(ctx = {}) {
  const allowed = saasCrmAllowedKeys(ctx)
  return SAAS_CRM_CATALOG.filter((tool) => !allowed.some(
    (k) => k.includes(tool.key) || (k.length >= 5 && tool.key.includes(k))))
}

/** Names of catalog SaaS/CRM brands present in value but not verified/JD-missing. */
export function findUnverifiedSaasCrmTools(value, ctx = {}) {
  const texts = []
  const walk = (v) => {
    if (typeof v === 'string') texts.push(v)
    else if (Array.isArray(v)) v.forEach(walk)
    else if (v && typeof v === 'object') Object.values(v).forEach(walk)
  }
  walk(value)
  const joined = texts.join('\n')
  return unverifiedSaasCrmTools(ctx)
    .filter((tool) => { tool.re.lastIndex = 0; return tool.re.test(joined) })
    .map((tool) => tool.name)
}

const SAAS_CRM_SKIP_KEYS = new Set(['adminFlags', 'shippedValidation', 'telemetry', 'fallbackTrace'])

/**
 * Deterministic last line: replace every unverified SaaS/CRM brand in the
 * shipped plan with a neutral phrase. Audit/meta fields are untouched so
 * the admin flag can still name what was removed.
 */
export function stripUnverifiedSaasCrmTools(value, ctx = {}) {
  const tools = unverifiedSaasCrmTools(ctx)
  const removed = []
  const cleanStr = (str) => {
    let s = str
    for (const tool of tools) {
      tool.re.lastIndex = 0
      if (!tool.re.test(s)) continue
      if (!removed.includes(tool.name)) removed.push(tool.name)
      tool.re.lastIndex = 0
      s = s.replace(tool.re, (match, offset, whole) => {
        const before = whole.slice(0, offset)
        const sentenceStart = !before.trim() || /[.!?]\s*$/.test(before)
        const base = sentenceStart ? 'Your current tools' : 'your current tools'
        return /('s|’s)$/.test(match) ? `${base}'` : base
      })
    }
    return s.replace(/\s{2,}/g, ' ').trim()
  }
  const walk = (v, key = '') => {
    if (typeof v === 'string') return SAAS_CRM_SKIP_KEYS.has(key) ? v : cleanStr(v)
    if (Array.isArray(v)) return v.map((item) => walk(item, key))
    if (v && typeof v === 'object') {
      if (SAAS_CRM_SKIP_KEYS.has(key)) return v
      const out = {}
      for (const [k, val] of Object.entries(v)) out[k] = walk(val, k)
      return out
    }
    return v
  }
  return { value: walk(value), removed }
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
      period: ['30 Days', '60 Days', '90 Days'][i], // Lane D: index is truth, duplicate LLM periods never ship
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
      day: i + 1, // Lane D: index is truth, duplicate LLM day numbers never ship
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
  // Lane C grounding: missing skills come from JD evidence only.
  // Archetype mandatoryTools invented gaps (e.g. Snowflake/BigQuery
  // for a supply-chain candidate) when no JD list was passed.
  const fallbackMissing = supportingList.slice(0, 3)
  const finalMissingList = missingSkillsList.length > 0 ? missingSkillsList : fallbackMissing

  // Extract Experience and Company Context
  const expList = Array.isArray(resumeJson?.experience)
    ? resumeJson.experience
    : (Array.isArray(resumeJson?.experiences) ? resumeJson.experiences : [])
  const latestRole = expList[0] || {}
  const rawCompany = [presentCompany, latestRole?.company, latestRole?.employer, latestRole?.companyName].find((v) => typeof v === 'string' && v.trim()) || 'your most recent role'
  const cleanCompany = rawCompany.split('|')[0].trim() || 'your latest company'

  const funnelDiagnosis = options.funnelDiagnosis || funnelStages?.funnelDiagnosis || derive90dFunnelFromAnswers(answers, options.atsScore || 70)
  // Lane C years source: resume date-computed years first; a
  // questionnaire bucket never overrides them, and unknown is
  // never shown as 3.
  const resolvedYears = [resumeJson?.totalExperienceYears,
    resumeJson?.candidate?.totalExperienceYears, answers.experienceYears]
    .map((v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null))
    .find((v) => v !== null) ?? null
  const roleBenchmark = options.roleBenchmark || funnelStages?.roleBenchmark
    || getRoleTechBenchmark90d(targetRole, resolvedYears ?? undefined)

  const playbookPlan = buildDynamicPlaybookPlan({
    targetRole,
    experienceYears: resolvedYears ?? 0,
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
    quantifiedBulletsCount: playbookPlan.quantifiedBulletsCount,
    quantifiedPct: playbookPlan.quantifiedPct,
    densityPct: playbookPlan.densityPct,
    bulletDensity: playbookPlan.bulletDensity,
    missingSkillsPriority: finalMissingList.slice(0, 5),
  }, { missingSkills: finalMissingList, targetRole, presentCompany: cleanCompany, alreadyTried: answers.alreadyTried || [] })
}


// Plan critic (lane E, 28 Dec 2026): shape faults with exact
// location + expected fix, so the fallback-chain retry is a repair
// call with a precise brief — not the identical prompt re-rolled.
// Acceptance thresholds are unchanged (>=5 days, >=3 milestones);
// the EXPECTED text states the schema the prompt actually asked for.
export function validateActionPlanOutput(res, ctx = {}) {
  const text = typeof res?.text === 'string' ? res.text
    : typeof res?.content === 'string' ? res.content : ''
  const parsed = safeParseJson(text)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, faults: [{ fault: text.trim()
        ? `output is not a parseable JSON object; it starts: ${JSON.stringify(text.slice(0, 160))}`
        : 'output text is empty',
      location: 'response.text',
      expected: 'Return ONE raw JSON object only (no markdown, no prose) with recruiterVerdict, hiringManagerSearchQuery, booleanSearchString, coldOutreachScript, priorityActions (exactly 3), sevenDayQuickPlan (exactly 7), milestonePathway (exactly 3: 30/60/90 Days).' }] }
  }
  const faults = []
  const days = parsed.sevenDayQuickPlan
  if (!Array.isArray(days) || days.length < 5) {
    faults.push({ fault: `sevenDayQuickPlan has ${Array.isArray(days) ? days.length : 'no'} day(s), gate needs at least 5`,
      location: 'sevenDayQuickPlan',
      expected: 'sevenDayQuickPlan: exactly 7 entries, day 1 to 7, each with title, action, steps (exactly 3 strings), deliverable, metricTarget. Keep the valid days already written; add only the missing day(s).' })
  }
  if (Array.isArray(days)) {
    days.forEach((d, i) => {
      if (!d || typeof d !== 'object' || !Array.isArray(d.steps) || d.steps.filter(Boolean).length < 1) {
        faults.push({ fault: `day entry ${i + 1} has no usable steps array`,
          location: `sevenDayQuickPlan[${i}].steps`,
          expected: `sevenDayQuickPlan[${i}]: title, action, steps with exactly 3 concrete step strings, deliverable, metricTarget. Touch no other day.` })
      }
    })
  }
  const miles = parsed.milestonePathway
  if (!Array.isArray(miles) || miles.length < 3) {
    faults.push({ fault: `milestonePathway has ${Array.isArray(miles) ? miles.length : 'no'} milestone(s), gate needs 3`,
      location: 'milestonePathway',
      expected: 'milestonePathway: exactly 3 entries with period "30 Days", "60 Days", "90 Days", each with goal, actions (at least 3 strings), deliverable, successSignal. Keep valid milestones; add only the missing period(s).' })
  }
  if (Array.isArray(miles)) {
    miles.slice(0, 3).forEach((m, i) => {
      if (!m || typeof m !== 'object' || !Array.isArray(m.actions) || m.actions.filter(Boolean).length < 1) {
        faults.push({ fault: `milestone entry ${i + 1} (${m?.period || 'no period'}) has no usable actions array`,
          location: `milestonePathway[${i}].actions`,
          expected: `milestonePathway[${i}]: period "${['30 Days', '60 Days', '90 Days'][i]}", goal, actions with at least 3 concrete action strings, deliverable, successSignal. Touch no other milestone.` })
      }
    })
  }
  // Lane C grounding critic: precise fault + location + expected
  // repair (highest weightage in the repair brief — grounding
  // faults are listed before shape faults by unshift below).
  const groundingFaults = []
  const roleText = String(ctx.targetRole || '').toLowerCase()
  const knownSkills = [...(ctx.verifiedSkills || []), ...(ctx.missingSkills || [])]
    .map((x) => String(typeof x === 'string' ? x : (x?.name || x?.skill || '')).toLowerCase())
    .filter(Boolean)
  const planText = JSON.stringify(parsed)
  // Phase 6R item 3: named SaaS/CRM brands outside verified/JD-missing
  // skills are a grounding fault with a precise repair brief, not a
  // prompt-only hope. attachShippedPlanValidation strips survivors.
  const unverifiedSaas = findUnverifiedSaasCrmTools(parsed, ctx)
  if (unverifiedSaas.length) {
    groundingFaults.push({
      fault: `plan names unverified SaaS/CRM tool(s) in neither verified nor JD-missing skills: ${unverifiedSaas.join(', ')}`,
      location: 'plan text',
      expected: `Remove every ${unverifiedSaas.join(' / ')} reference; name only the verified or JD-missing skills given, or say "your current tools". Touch nothing else.`,
    })
  }
  const AI_ML_TERMS = ['pytorch', 'tensorflow', 'mlflow', 'inference latency',
    'model evaluation', 'feature engineering', 'rag pipeline', 'vector database',
    'ai/ml benchmark', 'machine learning benchmark']
  const roleIsAiMl = /\bai\b|\bml\b|machine learning|data scientist/.test(roleText)
  if (ctx.targetRole && !roleIsAiMl) {
    for (const term of AI_ML_TERMS) {
      if (planText.toLowerCase().includes(term)
        && !knownSkills.some((k) => k.includes(term) || term.includes(k))) {
        groundingFaults.push({
          fault: `plan mentions AI/ML term "${term}" but target role is "${ctx.targetRole}" and it is in neither verified nor JD-missing skills`,
          location: 'plan text',
          expected: `Remove every "${term}" reference; ground steps only in the target role, verified skills, and JD-missing skills given. Touch nothing else.`,
        })
        break
      }
    }
  }
  const outreachAnswered = [ctx.answers?.outreach, ctx.answers?.outreachWeekly,
    ctx.answers?.referralsMonth].some((v) => v !== undefined && v !== null && v !== '')
  if (ctx.answers && !outreachAnswered
    && /\b(?:0|zero|no)\s+(?:outreach|referrals?|dms?)\b|low (?:direct )?outreach/i.test(planText)) {
    groundingFaults.push({
      fault: 'plan claims low/zero outreach or referrals but the candidate never answered outreach/referral questions',
      location: 'plan text',
      expected: 'Remove the outreach/referral diagnosis and any invented outreach count; unanswered is unknown, not zero. Keep all other steps unchanged.',
    })
  }
  // Audit lane 28 Dec: same grounding discipline beyond AI/ML —
  // markdown leak, hiring guarantee/prediction, LinkedIn finding
  // with no LinkedIn data, other-domain leak, generic swap test.
  const planLower = planText.toLowerCase()
  if (/\*\*|```|(?:^|\\n)#{1,3}\s/.test(planText)) {
    groundingFaults.push({
      fault: 'plan text contains markdown (** / ## / ```) that would leak to the candidate',
      location: 'plan text',
      expected: 'Remove every markdown marker; plain sentences only. Keep the same steps and facts.',
    })
  }
  if (/\bguarantee[ds]?\b[^.!?]{0,40}\b(offer|interview|callback|job)\b|\bwill (get|receive|land|secure) (a |an |the )?(job|offer|interview|callback)\b|\b\d+(?:\.\d+)?\s*%\s*(more|increase|higher|boost)\b[^.!?]{0,40}\b(callbacks?|interviews?|offers?|responses?|screens?|calls?)\b/i.test(planText)) {
    groundingFaults.push({
      fault: 'plan promises/guarantees a hiring outcome or a percentage lift in callbacks',
      location: 'plan text',
      expected: 'Delete the guarantee/prediction wording; state the action and the observable signal instead, never a hiring outcome.',
    })
  }
  if (ctx.linkedinDataAvailable === false
    && /\blinkedin\b[^.!?]{0,80}\b(weak|poor|headline is|banner is|about section is|score|dormant|inactive|missing a|missing an|lacks|connections? (is|are) (low|only))\b/i.test(planText.replace(/linkedin\s+easy\s+apply/gi, 'Easy Apply channel'))) {
    groundingFaults.push({
      fault: 'plan makes a LinkedIn profile finding but no LinkedIn data was provided/assessed',
      location: 'plan text',
      expected: 'Remove the LinkedIn finding; LinkedIn was not assessed, so only a generic "add your LinkedIn URL for assessment" step may remain.',
    })
  }
  const DOMAIN_LEAKS = [
    ['healthcare', /\b(hipaa|hedis|icd-?10|epic ehr|payer claims|clinical workflow)\b/i,
      /health|clinical|payer|medical|nurse|pharma/i],
    ['finance', /\b(sox compliance|gaap|fp&a|general ledger|month-end close)\b/i,
      /financ|account|fp&a|treasury|audit/i],
    ['sales', /\b(quota attainment|pipeline coverage|cold-calling quota|territory plan)\b/i,
      /sales|account executive|business development|revenue/i],
    ['devops', /\b(kubernetes clusters?|terraform modules?|ci\/cd pipelines?)\b/i,
      /devops|sre|platform|infrastructure|cloud engineer/i],
  ]
  for (const [domain, re, roleRe] of DOMAIN_LEAKS) {
    const m = re.exec(planText)
    if (m && ctx.targetRole && !roleRe.test(roleText)
      && !knownSkills.some((k) => planLower.includes(k) && k.includes(m[0].toLowerCase().split(' ')[0]))) {
      groundingFaults.push({
        fault: `plan mentions ${domain} term "${m[0]}" but target role is "${ctx.targetRole}" and it is in neither verified nor JD-missing skills`,
        location: 'plan text',
        expected: `Remove every "${m[0]}" reference; ground steps only in the target role, verified skills, and JD-missing skills given. Touch nothing else.`,
      })
      break
    }
  }
  // Swap test: a plan touching neither the target role nor any known
  // skill/company fits every candidate unchanged — generic.
  const roleWords = roleText.split(/[^a-z0-9+#]+/)
    .filter((w) => w.length >= 4 && !['senior', 'junior', 'lead', 'staff'].includes(w))
  const touches = [roleText, ...roleWords, ...knownSkills,
    String(ctx.presentCompany || '').toLowerCase()].filter((x) => x && x.length >= 3)
  if (touches.length && !touches.some((x) => planLower.includes(x))) {
    groundingFaults.push({
      fault: 'plan never names the target role, a verified/JD-missing skill, or the latest company — it would fit any candidate unchanged',
      location: 'plan text',
      expected: `Name "${ctx.targetRole || 'the target role'}" and the given verified/missing skills inside the steps themselves, not only in titles.`,
    })
  }
  // Lane D 28 Dec audit: garble, invented tool-shape skill,
  // invented employer, outcome counts, search-query hijack.
  // (Empty priorityActions / duplicate day/period are small faults:
  // deterministic fill + index-forced normalize, no retry waste.)
  const valuesText = (() => { const out = []; const walk = (v) => {
    if (typeof v === 'string') out.push(v)
    else if (Array.isArray(v)) v.forEach(walk)
    else if (v && typeof v === 'object') Object.values(v).forEach(walk) }
    walk(parsed); return out.join('\n') })()
  const garble = valuesText.split('\n').flatMap((line) => garbleIn(line))
    .filter((g) => g.kind !== 'markdown_leak')
  if (garble.length) {
    groundingFaults.push({ fault: `plan text carries garble (${garble[0].kind}: "${garble[0].match}")`,
      location: 'plan text',
      expected: 'Rewrite that exact garbled wording in plain complete sentences; keep the same steps and facts.' })
  }
  {
    // Sprint 4 fix: legitimate public learning / job-board / visa-research
    // platforms are NOT invented candidate tools or employers. Keep real
    // candidate-claim checks strict on resume/summary/bullet claims!
    const EXTERNAL_CAREER_PLATFORMS = [
      'youtube', 'google', 'builtin', 'built in', 'myvisajobs', 'indeed',
      'glassdoor', 'levels.fyi', 'levelsfyi', 'dice', 'monster',
      'careerbuilder', 'wellfound', 'angellist', 'handshake', 'blind',
      'stratascratch', 'leetcode', 'hackerrank', 'coursera', 'udemy',
      'github', 'apollo', 'e-verify', 'everify', 'uscis', 'h1bdata',
      'h1bgrader', 'linkedin', 'notion', 'loom', 'excel', 'powerpoint',
      'zoom', 'slack', 'calendly', 'chatgpt', 'postman', 'kaggle',
      'inmail', 'inmails', 'easyapply', 'salesnavigator', 'opentowork', 'open to work',
      'hiringcafe', 'unitedstates', 'united states', 'textexpander',
    ]
    const STANDARD_DOMAIN_ACRONYMS = new Set([
      'sql', 'kpi', 'kpis', 'ats', 'mape', 'rmse', 'mae', 'sla', 'slas',
      'okr', 'okrs', 'roi', 'crm', 'erp', 'api', 'apis', 'sdk', 'etl', 'elt',
      'aws', 'gcp', 'gdpr', 'hipaa', 'sox', 'fifo', 'lifo', 'bom', 'mrp',
      'otif', 'nps', 'cac', 'ltv', 'arr', 'mrr', 'dax', 'vba', 'yaml', 'json',
      'html', 'css', 'rest', 'grpc', 'http', 'https', 'tls', 'rbac', 'soc',
      'sso', 'mfa', 'pdf', 'csv', 'xlsx', 'docx', 'star', 'prep', 'gaap',
      'ifrs', 'ebitda', 'jit', 'uat', 'sit', 'pii', 'llm', 'llms', 'nlp',
      'rag', 'mlops', 'devops', 'finops', 'sre', 'saas', 'b2b', 'b2c',
      'html', 'xml', 'jwt', 'oidc', 'crud', 'acid', 'olap', 'oltp', 'kpi',
      'stem', 'uscis', 'cpt', 'opt', 'ead', 'h1b', 'faq', 'cta', 'dm',
    ])
    const _DATE_OR_TEMPLATE_RE = /^(?:YYYY|YY|MMMM|MMM|MM|DD|HH|YYYYMMDD|MMDDYYYY|DDMMYYYY|MMDD|DDMM|HHMM|TBD|TBA|N\/A)$/i
    const _TRACKER_HEADER_PARTS_RE = /^(?:resume|version|follow|followup|up|sent|date|applied|apply|application|company|name|job|title|role|link|url|status|update|updated|contact|email|phone|notes|note|next|step|response|reply|stage|round|offer|salary|comp|referral|manager|hiring|recruiter|cover|letter|tracker|sheet|tab|row|col|column|log|id|num|count|type|source|portal|city|location|week|day|month|year|time|target|priority|owner|action|result|outcome|feedback|prep|study|draft|file|doc|folder|template|metric|rate|score|match|gap|skill|list|batch|goal|plan|sprint|phase|tier|level|mode|check|done|flag|open|closed|pending|heard|booked|passed|failed|first|last|full|subject|line|channel|method|outcome|review|test|screen|call|final|tech|interview|days|since|until|reply|replied|reach|outreach|warm|cold|direct|portal|board|save|saved|track|tracked|stage|edit|edited|copy|tailored|submitted|submit|verified|missing|core|proof|bullet|bullets|summary|header|keyword|keywords)+$/i
    const isGenericArtifactToken = (tok) => {
      if (/\.(csv|xlsx|pdf|docx|md|txt)$/i.test(tok)) return true
      if (_DATE_OR_TEMPLATE_RE.test(tok)) return true
      // Allow compound camelCase/PascalCase spreadsheet/tracker column headers (e.g. ResumeVersion, FollowUpSent, AppliedDate)
      if (/[a-z][A-Z]/.test(tok) && _TRACKER_HEADER_PARTS_RE.test(tok.toLowerCase())) return true
      return false
    }
    const knownText = [...knownSkills, roleText,
      String(ctx.presentCompany || '').toLowerCase(),
      'linkedin easy apply star ats jd boolean recruiter hiring manager',
      ...EXTERNAL_CAREER_PLATFORMS].join(' ')
    const toolTokens = [...new Set([...valuesText.matchAll(/\b[A-Za-z][A-Za-z0-9+#._-]*\b/g)]
      .map((m) => m[0])
      .filter((t) => (/[a-z][A-Z]/.test(t) || /^[A-Z]{4,}$/.test(t))
        // Catalog SaaS/CRM brands already fault precisely above (6R item 3).
        && !SAAS_CRM_NAMES_LOWER.has(t.toLowerCase())
        && !STANDARD_DOMAIN_ACRONYMS.has(t.toLowerCase())
        && !isGenericArtifactToken(t)
        && !knownText.includes(t.toLowerCase())))]
    if (toolTokens.length) {
      groundingFaults.push({ fault: `plan names tool(s) in neither verified nor JD-missing skills: ${toolTokens.slice(0, 4).join(', ')}`,
        location: 'plan text',
        expected: `Remove every ${toolTokens[0]} reference; name only verified/JD-missing skills given. Touch nothing else.` })
    }
    // Sprint 5D fix: strip multi-word vendor product/tool names BEFORE checking
    // candidate employment claims, so "Oracle SCM Cloud" / "Microsoft Fabric" /
    // "Google Sheets" never falsely trigger false_employment!
    const PRODUCT_TOOL_PHRASES_RE = /\b(?:oracle\s+(?:scm|erp|hcm|cloud|sql|database|bi|analytics|fusion|netsuite|apex|pl\/sql)|microsoft\s+(?:fabric|excel|power\s*bi|sql\s+server|azure|teams|office|word|outlook|sharepoint|dynamics|copilot|365)|google\s+(?:cloud|sheets|analytics|docs|drive|workspace|bigquery|looker|colab|ads|search)|amazon\s+(?:web\s+services|s3|rds|ec2|redshift|athena|glue|sagemaker)|ibm\s+(?:cognos|db2|watson|cloud|spss)|salesforce\s+(?:crm|marketing|service|data|cloud)|meta\s+(?:ads|business|pixel)|adobe\s+(?:analytics|experience|creative|photoshop|xd))\b/gi
    const employmentScanText = valuesText.replace(PRODUCT_TOOL_PHRASES_RE, ' [product_tool] ')
    const COMPANIES = ['google', 'microsoft', 'amazon', 'apple', 'meta', 'netflix', 'uber', 'adobe', 'oracle', 'ibm', 'intel', 'nvidia', 'deloitte', 'accenture', 'infosys', 'wipro', 'cognizant', 'capgemini', 'salesforce', 'servicenow', 'workday', 'paypal', 'mckinsey']
    const company = COMPANIES.find((c) => {
      const claimRe = new RegExp(`\\b(?:worked\\s+at|employed\\s+(?:at|by)|experience\\s+at|(?:previous|former|past)\\s+(?:role|job|position)\\s+at|role\\s+at|time\\s+at|tenure\\s+at)\\s+${c}\\b|\\b(?:former|previous)\\s+${c}\\s+(?:employee|engineer|analyst|manager|developer|lead|consultant)\\b|\\byour\\s+${c}\\s+(?:role|experience|team|tenure|work|job)\\b`, 'i')
      return claimRe.test(employmentScanText)
        && !String(ctx.presentCompany || '').toLowerCase().includes(c)
        && !roleText.includes(c)
    })
    if (company) {
      groundingFaults.push({ fault: `plan falsely claims candidate employment at "${company}"`,
        location: 'plan text',
        expected: `Remove the employment claim referencing "${company}"; the only company that may be named as past work is ${ctx.presentCompany || 'none (do not invent past employers)'}.` })
    }
  }
  if (/\b(expect|get|receive|land|secure|earn)\s+\d+\s+(interviews?|offers?|callbacks?|screens?|calls?)\b|\b\d{3,}\s+(applications?|jobs)\b/i.test(valuesText)) {
    groundingFaults.push({ fault: 'plan promises an invented outcome count or mass-application volume',
      location: 'plan text',
      expected: 'Delete the outcome count / mass volume; give a small targeted batch and the observable signal instead.' })
  }
  if (ctx.expectedSearchQuery
      && parsed.hiringManagerSearchQuery
      && String(parsed.hiringManagerSearchQuery).trim() !== String(ctx.expectedSearchQuery).trim()) {
    groundingFaults.push({ fault: `hiringManagerSearchQuery was rewritten to "${parsed.hiringManagerSearchQuery}" instead of the ground-truth query`,
      location: 'hiringManagerSearchQuery',
      expected: `hiringManagerSearchQuery and booleanSearchString must be exactly "${ctx.expectedSearchQuery}".` })
  }
  // Lane E loop closure (28 Dec night): repeat/alreadyTried faults
  // used to bypass the reprompt loop entirely — finalizeOverviewPlan
  // deterministic-deduped them after the chain, flag-only remainder.
  // Now they are critic faults in the repair brief (exact card/step),
  // so the LLM rewrites the repeated step itself; deterministic
  // dedupe in finalize is the fallback after the bounded chain, and
  // its remainder stays flagged. Only EXACT duplicate steps and
  // template phrases enter the reprompt brief: near-duplicate cards
  // at the overview gate's 50% similarity also match legit plans
  // whose cards share role/skill structure (63-69% in fixtures), so
  // rejecting on that would burn the whole chain on a good plan —
  // near-duplicates stay deterministic-dedupe + flagged remainder.
  const repeat = checkOverviewRepetition(parsed)
  // Flattened steps in the same order checkOverviewRepetition uses,
  // so a duplicate fault can quote the exact repeated step. Only a
  // real instruction (>=25 chars) earns a reprompt; a repeated
  // placeholder label is a shape/garble fault, not a repeat repair.
  const flatSteps = [...(parsed.priorityActions || []),
    ...(parsed.sevenDayQuickPlan || []), ...(parsed.milestonePathway || [])]
    .filter((c) => c && typeof c === 'object' && !Array.isArray(c))
    .flatMap((c) => [...(Array.isArray(c.steps) ? c.steps : []),
      ...(Array.isArray(c.actions) ? c.actions : [])])
    .filter((x) => typeof x === 'string' && x.trim())
  for (const f of repeat.flags
    .filter((x) => x.type === 'template_phrase'
      || (x.type === 'duplicate_step'
        && String(flatSteps[x.j] || '').trim().length >= 25))
    .slice(0, 6)) {
    groundingFaults.push({
      fault: f.type === 'duplicate_step'
        ? `plan step #${f.j + 1} is an exact duplicate of step #${f.i + 1}: "${String(flatSteps[f.j] || '').slice(0, 120)}"`
        : f.type === 'template_phrase'
          ? `plan card #${f.i + 1} carries template phrase "${f.phrase}"`
          : `plan cards #${f.i + 1} and #${f.j + 1} are near-duplicates (${f.similarity}% similar)`,
      location: f.type === 'duplicate_step' ? `plan steps[${f.j}]` : `plan cards[${f.i}]`,
      expected: 'Rewrite ONLY the later repeated card/step into a different concrete next action grounded in the target role, verified/JD-missing skills and latest company; keep every other card/step unchanged. No template wording.',
    })
  }
  if (ctx.alreadyTried) {
    for (const f of checkPlanAlreadyTried(parsed, ctx.alreadyTried).flags.slice(0, 6)) {
      groundingFaults.push({
        fault: `${f.list}[${f.card}]${f.step !== undefined ? `.${f.field}[${f.step}]` : `.${f.field}`} repeats what the candidate already tried (${f.concept})`,
        location: `${f.list}[${f.card}]${f.step !== undefined ? `.${f.field}[${f.step}]` : `.${f.field}`}`,
        expected: 'Replace ONLY that repeated suggestion with the next level: measure why it did not work, change one variable, add proof. Never suggest the same work again; keep everything else unchanged.',
      })
    }
  }
  return { ok: faults.length === 0 && groundingFaults.length === 0,
    faults: [...groundingFaults, ...faults] }
}

// Shipped-plan revalidation (Lane E): the chain validates the raw
// model output, but normalize/fill/finalize mutate it afterwards.
// Re-run the same critic on the exact shipped cards (meta/flags
// stripped so admin text cannot false-trigger grounding faults);
// a remainder is flagged, never silently shipped as clean.
export function shippedPlanValidation(plan = {}, ctx = {}) {
  const shipped = {
    recruiterVerdict: plan.recruiterVerdict || '',
    coldOutreachScript: plan.coldOutreachScript || '',
    priorityActions: plan.priorityActions || [],
    sevenDayQuickPlan: plan.sevenDayQuickPlan || [],
    milestonePathway: plan.milestonePathway || [],
  }
  // Search-query hijack already resolved to code ground truth in the
  // shipped plan; do not re-flag the resolved query against itself.
  const { expectedSearchQuery, ...restCtx } = ctx
  return validateActionPlanOutput(
    { text: JSON.stringify(shipped) }, restCtx)
}


/**
 * Sprint 5C: only allow InMail mentions when LinkedIn data/context is available;
 * otherwise cleanly rewrite to direct hiring manager email.
 */
export function sanitizePlanInMail(plan, { linkedinDataAvailable = false } = {}) {
  if (linkedinDataAvailable || !plan || typeof plan !== 'object') return plan
  const walk = (v) => {
    if (typeof v === 'string') {
      return v
        .replace(/\bLinkedIn\s+InMails?\b/gi, 'direct hiring manager email')
        .replace(/\bInMails?\b/gi, 'direct email')
    }
    if (Array.isArray(v)) return v.map(walk)
    if (v && typeof v === 'object') {
      return Object.fromEntries(Object.entries(v).map(([k, val]) => [k, walk(val)]))
    }
    return v
  }
  return walk(plan)
}

export function stripActionPlanPromptLeaks(value) {
  if (typeof value === 'string') {
    return value
      .replace(/\s*\((?:~?\s*\d+\s*[\u2013\u2014-]\s*\d+|[<>]=?\s*\d+|\d+)\s*words?(?:\s+each)?\)/gi, '')
      .replace(/\[object\s+Object\]/gi, '')
      .replace(/\bcoldOutreachScript\b/g, 'cold outreach message')
      .replace(/\b0\s*Step(?:\s+Tool\s*[\u2014\u2013-]?\s*)?/gi, '')
      .replace(/\b(\d+)(Step\b)/gi, '$1 $2')
      .replace(/\s*\[E\d{1,2}(?:\s*[,/]\s*E\d{1,2})*\]/gi, '')
      .replace(/\s*\(E\d{1,2}(?:\s*[,/]\s*E\d{1,2})*\)/gi, '')
      .replace(/\bE\d{1,2}\b\s*[:\-–—]?\s*/g, '')
      .replace(/\bPhase\s+1\s*[:\-–—]\s*/gi, '')
      .replace(/\s{2,}/g, ' ')
      .trim()
  }
  if (Array.isArray(value)) return value.map(stripActionPlanPromptLeaks)
  if (value && typeof value === 'object') {
    const out = {}
    for (const [k, v] of Object.entries(value)) out[k] = stripActionPlanPromptLeaks(v)
    return out
  }
  return value
}

const _VOWEL_SOUND_ACRONYM_RE = /\b(a)\s+((?:ERP|ETL|API|APIs|ATS|AI|AWS|LLM|ML|NLP|MBA|CRM|HTML|HTTP|SQL(?=\s)|SAP(?=\s))|[A-Z]{2,}(?=\b))/g
const _MASS_APPLY_RE = /\b(?:\d{2,3}\s*[\u2013\u2014-]\s*\d{2,3}\s*(?:apps?)?\s*\/\s*day|\d{2,4}\+\s*\/\s*(?:wk|week)|\d{3,}\+?\s*(?:weekly\s+apps?|apps?\s*\/\s*wk)|~?\s*4,?000\s+total(?:\s+apps|\s+applications)?)\b/gi
const _US_LOCATION_RE = /\b(united states|u\.s\.a?\.|usa|remote\s*\(?us\)?|new york|california|texas|chicago|seattle|austin|boston|dallas|atlanta|san francisco|san jose|denver|miami|arizona|ohio|illinois|florida|virginia|georgia|north carolina|new jersey|washington|massachusetts|pennsylvania|michigan|minnesota|colorado|maryland)\b/i
const _LINKEDIN_TASK_RE = /\b(linkedin|boolean(?:\s+(?:search|string|query|operator|filter|title))?|inmail|connection\s+request|linkedin\s+dm|dm\s+outreach|seo[\s-]+profile|profile\s+seo|sales\s+navigator)\b/i
const _PHONE_COPY_RE = /\byour\s+phone\s+rings\b/gi
const _INVENTED_DOLLAR_RE = /\$\s?\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?/g

/** Alias-aware key extraction (e.g. "Bills of Materials (BOMs)" -> ["bills of materials", "bom"]). */
export function skillAliasKeys(raw) {
  const s = String(raw || '').trim()
  if (!s) return []
  const keys = new Set()
  const norm = (x) => x.toLowerCase().replace(/[^a-z0-9+#/\s]/g, ' ').replace(/\s+/g, ' ').trim()
  const base = norm(s.replace(/\([^)]*\)/g, ' '))
  if (base) {
    keys.add(base)
    if (base.endsWith('s') && base.length > 3) keys.add(base.slice(0, -1))
  }
  for (const m of s.matchAll(/\(([^)]+)\)/g)) {
    const inside = norm(m[1])
    if (inside) {
      keys.add(inside)
      if (inside.endsWith('s') && inside.length > 2) keys.add(inside.slice(0, -1))
    }
  }
  return [...keys]
}

/** Removes any skill from missingSkills whose alias/acronym already appears in addedSkills. */
export function dedupeMissingAgainstAdded(missingSkills = [], addedSkills = []) {
  const addedKeys = new Set()
  for (const a of (Array.isArray(addedSkills) ? addedSkills : [])) {
    const label = typeof a === 'string' ? a : (a?.skill || a?.name || a?.keyword || '')
    for (const k of skillAliasKeys(label)) addedKeys.add(k)
  }
  return (Array.isArray(missingSkills) ? missingSkills : []).filter((m) => {
    const label = typeof m === 'string' ? m : (m?.skill || m?.name || m?.keyword || '')
    const keys = skillAliasKeys(label)
    return !keys.some((k) => addedKeys.has(k))
  })
}

/** Detects redundant "applying <Skill>" phrasing when a core stem already appears nearby. */
export function hasRedundantApplyingWeave(text = '') {
  const m = String(text || '').match(/\bapplying\s+([A-Z][A-Za-z0-9/+& -]{2,40})/g)
  if (!m) return false
  for (const hit of m) {
    const phrase = hit.replace(/^applying\s+/i, '').trim()
    const rest = String(text || '').replace(hit, ' ').toLowerCase()
    const stems = phrase.toLowerCase().split(/[\s/+&-]+/).filter((w) => w.length >= 5)
    if (stems.some((st) => rest.includes(st.slice(0, Math.min(st.length, 6))))) return true
  }
  return false
}

export function sanitizeActionPlanQuality(value, { linkedinOff = false, targetLocation = '', phoneSkipped = false, stripInventedDollars = false, allowedDollars = null } = {}) {
  const isNonUs = Boolean(String(targetLocation || '').trim()) && !_US_LOCATION_RE.test(String(targetLocation))
  const allowedDollarSet = allowedDollars instanceof Set ? allowedDollars : null
  const cleanStr = (str) => {
    let s = stripActionPlanPromptLeaks(str)
    s = s.replace(/\bE11\b\s*[:\-–—]?\s*/g, '')
    s = s.replace(/\bUse\s+\d+(?:\s*[\u2013\u2014-]\s*\d+)?\s+words?\b\.?/gi, '')
    s = s.replace(/\bPhase\s+NaN\b/gi, 'your current stage')
    s = s.replace(/\bworkauthorization\b/gi, 'work authorization')
    s = s.replace(/\bhighdemand\b/gi, 'high-demand')
    s = s.replace(/\s*\[Company\]\s*/gi, ' the target company ')
    s = s.replace(_MASS_APPLY_RE, '70–100 targeted apps/wk')
    if (stripInventedDollars) {
      s = s.replace(_INVENTED_DOLLAR_RE, (m) => {
        const norm = m.replace(/\s+/g, '')
        if (allowedDollarSet && allowedDollarSet.has(norm)) return m
        return 'verified dollar impact'
      })
    }
    if (isNonUs) {
      s = s.replace(/\bMyVisaJobs\b/gi, 'local employer sponsorship listings')
      s = s.replace(/\bH-?1B\b/gi, 'local work sponsorship')
      s = s.replace(/\bAuthorized to work in the U\.?S\.?\b/gi, 'Eligible to work locally')
    }
    if (phoneSkipped) {
      s = s.replace(_PHONE_COPY_RE, 'recruiter replies arrive')
    }
    // Fix indefinite article grammar for vowel-sound acronyms (e.g. "a ERP" -> "an ERP")
    s = s.replace(/\b(a)\s+(ERP|ETL|API|APIs|ATS|AI|AWS|LLM|ML|NLP|MBA|HTML|HTTP|HRIS|OKR|ROI|SLA|SSO|UI|UX|SQL)\b/gi, (_m, aWord, next) => {
      const upper = next.toUpperCase()
      const needsAn = /^(ERP|ETL|API|APIS|ATS|AI|AWS|LLM|ML|NLP|MBA|HTML|HTTP|HRIS|SQL|SLA|SSO)$/.test(upper)
      if (!needsAn) return `${aWord} ${next}`
      return `${aWord[0] === 'A' ? 'An' : 'an'} ${next}`
    })
    return s.replace(/\s{2,}/g, ' ').trim()
  }
  const walk = (v, key = '') => {
    if (typeof v === 'string') return cleanStr(v)
    if (Array.isArray(v)) {
      let mapped = v.map((item) => walk(item))
      if (linkedinOff) {
        mapped = mapped.filter((item) => {
          if (typeof item === 'string') return !_LINKEDIN_TASK_RE.test(item)
          if (item && typeof item === 'object') {
            const stepsTxt = Array.isArray(item.steps) ? item.steps.join(' ') : ''
            const actionsTxt = Array.isArray(item.actions) ? item.actions.join(' ') : ''
            const txt = `${item.title || ''} ${item.tag || ''} ${item.skillOrChannel || ''} ${item.focus || ''} ${item.tasks || ''} ${item.action || ''} ${item.whatToDo || ''} ${item.whyItMatters || ''} ${item.deliverable || ''} ${item.metricTarget || ''} ${item.successSignal || ''} ${item.goal || ''} ${item.plan || ''} ${item.executionPlan || ''} ${stepsTxt} ${actionsTxt}`
            return !_LINKEDIN_TASK_RE.test(txt)
          }
          return true
        })
      }
      // Guarantee sevenDayQuickPlan starts with Day 1 (never render Day 2 first)
      if (key === 'sevenDayQuickPlan' && mapped.length > 0 && mapped.every((d) => d && typeof d === 'object')) {
        const dayNum = (d) => {
          const m = String(d.day || d.title || '').match(/\d+/)
          return m ? Number(m[0]) : 99
        }
        mapped = [...mapped].sort((a, b) => dayNum(a) - dayNum(b))
        if (dayNum(mapped[0]) !== 1) {
          mapped.unshift({
            day: 'Day 1',
            title: 'Lock target roles and align your top bullets',
            action: 'Shortlist 10–15 role-aligned openings and verify your strongest proof bullets match each job description.',
            steps: ['Pick 10–15 role-aligned openings', 'Match top 3 bullets to required skills', 'Prepare one clean proof summary'],
            deliverable: 'Targeted shortlist with aligned resume draft',
            metricTarget: '10–15 tailored applications queued',
          })
        }
      }
      return mapped
    }
    if (v && typeof v === 'object') {
      const out = {}
      for (const [k, val] of Object.entries(v)) out[k] = walk(val, k)
      return out
    }
    return v
  }
  return walk(value)
}

export function attachShippedPlanValidation(plan = {}, ctx = {}) {
  const linkedinOff = ctx.skipLinkedin === true || ctx.linkedinOff === true || ctx.linkedinDataAvailable === false
  const targetLocation = String(ctx.targetLocation || ctx.answers?.location || '').trim()
  const phoneSkipped = ctx.phoneSkipped === true || ctx.answers?.phoneSkipped === true
  const sanitized = sanitizeActionPlanQuality(
    sanitizePlanInMail(plan, { linkedinDataAvailable: !linkedinOff && Boolean(ctx.linkedinDataAvailable) }),
    { linkedinOff, targetLocation, phoneSkipped, stripInventedDollars: true, allowedDollars: ctx.allowedDollars || null },
  )
  // Phase 6R item 3: deterministic strip of unverified SaaS/CRM brands
  // that survived the repair chain — shipped text is clean even when the
  // LLM repeats the brand on every attempt. Removal is admin-flagged,
  // never silent.
  const { value: safePlan, removed: strippedSaas } = stripUnverifiedSaasCrmTools(sanitized, ctx)
  if (strippedSaas.length) {
    safePlan.adminFlags = [...(safePlan.adminFlags || []), {
      kind: 'action_plan_unverified_saas_crm_stripped', severity: 'review',
      lane: 'action_plan', reason: 'unverified_saas_crm_brand_in_shipped_plan',
      action: `Stripped unverified SaaS/CRM brand(s) ${strippedSaas.join(', ')} from the shipped action plan (in neither verified nor JD-missing skills); replaced with "your current tools".` }]
  }
  const validation = shippedPlanValidation(safePlan, ctx)
  safePlan.shippedValidation = { ok: validation.ok, faults: validation.faults }
  if (!validation.ok) {
    safePlan.needsAdminReview = true
    safePlan.adminFlags = [...(safePlan.adminFlags || []), {
      kind: 'action_plan_shipped_revalidation_fault', severity: 'review',
      lane: 'action_plan', reason: 'shipped_plan_still_faulty_after_loop_and_fallback',
      action: `Shipped action plan revalidation still faults after the bounded repair loop + deterministic finalize: ${validation.faults.slice(0, 4).map((f) => `${f.location}: ${f.fault}`).join('; ')}. Admin to fix before sending; remainder only.` }]
  }
  return safePlan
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
  diagnosis = null,
  diagnosisResult = null,
  funnelStages = {},
  options = {},
} = {}) {
  const effectiveDiagnosis = diagnosis || diagnosisResult?.diagnosis || options.diagnosis || null
  const diagnosisCause = typeof effectiveDiagnosis?.primaryCause?.statement === 'string'
    ? effectiveDiagnosis.primaryCause.statement.trim() : ''
  const diagnosisBottleneckStage = typeof effectiveDiagnosis?.bottleneck?.stage === 'string'
    ? effectiveDiagnosis.bottleneck.stage.trim() : ''
  const diagnosisBottleneckTitle = typeof effectiveDiagnosis?.bottleneck?.title === 'string'
    ? effectiveDiagnosis.bottleneck.title.trim() : ''
  const diagnosisBottleneckSummary = typeof effectiveDiagnosis?.bottleneck?.summary === 'string'
    ? effectiveDiagnosis.bottleneck.summary.trim() : ''
  const diagnosisFirstTest = typeof effectiveDiagnosis?.firstTest?.action === 'string'
    ? effectiveDiagnosis.firstTest.action.trim() : ''
  const diagnosisUnknowns = Array.isArray(effectiveDiagnosis?.unknowns)
    ? effectiveDiagnosis.unknowns.filter((u) => typeof u === 'string' && u.trim()).slice(0, 5) : []
  const startTime = Date.now()
  const variationSeed = options.variationSeed || Date.now()
  const presentCompany = options.presentCompany || resumeJson?.experience?.[0]?.company || resumeJson?.experiences?.[0]?.company || ''
  const _toNullableNum = (v) => {
    if (v === null || v === undefined || v === '' || v === 'not_sure') return null
    const n = Number(v)
    return Number.isFinite(n) && n >= 0 ? n : null
  }
  const apps30d = _toNullableNum(answers.applicationsLast30Days) ?? (_toNullableNum(funnelStages.applications90d) != null ? Math.round(_toNullableNum(funnelStages.applications90d) / 3) : null)
  const apps90d = _toNullableNum(funnelStages.applications90d) ?? (apps30d != null ? apps30d * 3 : null)
  const screens = _toNullableNum(funnelStages.recruiterScreens ?? funnelStages.screens ?? answers.recruiterScreens)
  const techs = _toNullableNum(funnelStages.technicalRounds)
  const offers = _toNullableNum(funnelStages.offers)
  const callbackRate = (apps90d != null && apps90d > 0 && screens != null)
    ? ((screens / apps90d) * 100).toFixed(1)
    : 'unknown'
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
  const roleBenchmark = options.roleBenchmark || funnelStages?.roleBenchmark
    || getRoleTechBenchmark90d(targetRole,
      [resumeJson?.totalExperienceYears, resumeJson?.candidate?.totalExperienceYears,
        answers.experienceYears]
        .find((v) => typeof v === 'number' && Number.isFinite(v) && v > 0))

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
      diagnosis: effectiveDiagnosis,
      diagnosisCause,
      skillsOnlyUnverified: skillsOnlyList,
      funnelDiagnosis,
      roleBenchmark,
    },
  })

  const hiringManagerSearches = Array.isArray(fallback.hiringManagerSearches) && fallback.hiringManagerSearches.length > 0
    ? fallback.hiringManagerSearches
    : [`${targetRole} Manager`, `Head of ${targetRole}`, `Director of ${targetRole}`]
  const hiringManagerSearchQuery = fallback.hiringManagerSearchQuery || fallback.booleanSearchString || hiringManagerSearches[0]

  const activePhase = Number(funnelDiagnosis?.phase) || 1
  const phasePlaybooks = {
    1: `- Phase 1 (Resume -> Screening Call): Top-of-funnel conversion — more recruiter calls and assessments.
  * JDC Method & Acronym Pairing: match exact target JD keywords, pairing acronyms (e.g. 'SEO', 'CI/CD').
  * Single-Column Layout: clean 1-column linear formatting (Arial/Calibri, no tables/icons/headers/footers).
  * Rapid Assessment Clearance: complete email assessments within 24-48h + follow up.
  * Application Hygiene: fix autofill blank/'N/A' errors; apply via company portals, LinkedIn, Dice, Monster, CareerBuilder.`,
    2: `- Phase 2 (Screening -> Technical Round): Turning calls/assessments into live technical rounds.
  * Call Discipline: answer/return recruiter calls in 15-30m, reply emails in 1-2h, quiet room + headset.
  * Resume-to-Voice Sheet: keep dates, titles, 3 metrics/role, and work-auth status ready so answers match 100%.
  * 5-Part Project Structure: Overview -> Business Problem -> Tech Stack -> Your Contribution -> Results.
  * PREP Behavioral Method: Point -> Reason -> Example -> Point under 60s.
  * Follow-Up: thank-you email in 2-4h; status check after 5 business days.`,
    3: `- Phase 3 (Technical -> Final Round): Passing live technical screens to final rounds.
  * Zero-Proxy Fluency: independent think-aloud coding (Clarify -> Brute -> Optimize -> Test); zero AI proxies.
  * 10-Area Company Research: Company, Product, Customers, Model, Stack, Duties, Team, Role, News, Insights + 60s pitch.
  * Contribution Matrix: separate personal code/decisions from team work ('I designed / I implemented').
  * Feynman & Rig Check: explain architecture simply, cut filler words, eye-level camera + mic + backup hotspot.`,
    4: `- Phase 4 (Final Round -> Offer): Closing final rounds into offers.
  * Behavioral & Connection: warm STAR stories, clear "Why this role?", 24h thank-you note, and 5 smart closing questions (90-day success, key challenges, team collaboration, success qualities, remaining clarifications).
  * Salary & Readiness: set target/acceptable/min pay, brief 2-3 references, keep ID/visa/degree papers ready.
  * Transitions: frame career gaps or moves around growth without criticizing past employers.`,
  }
  const activePhasePlaybook = phasePlaybooks[activePhase] || phasePlaybooks[1]
  const offerPlaybook = /offer|joining|onboarding|bgc|background/i.test(String(answers?.currentStatus || answers?.stage || ''))
    ? `\n- Offer-to-Joining: verify written terms before resigning, cross-check dates/titles honestly, keep HR thread fast, complete Day-1 setup early.`
    : ''

  const systemPrompt = `You are the Lead Career Strategist and Technical Recruiter at Career GPS.
Create a concrete, candidate-specific 7-Day Rapid Triage Plan, 30/60/90 Day Milestone Pathway, and 6-Second Recruiter Verdict grounded in the MATCHED SITUATIONAL DIAGNOSES. Zero generic advice or corporate fluff.

PLAIN-ENGLISH STYLE RULE (MANDATORY):
Write in short, direct sentences (max 12–15 words) using simple everyday words. No corporate, HR, or AI jargon (never use: leverage, utilize, spearhead, holistic, synergy, paradigm, trajectory, delve, foster, robust, elevate, optimize, ecosystem, velocity, bottleneck, pipeline, diagnostic, calibration, alignment, quantification, framing, architecture, stakeholder, executive, conversion, remediation, deliverables, dossier). Never suggest Pramp or peer mock sites — suggest solo self-recorded 15-minute call practice instead.

ACTIVE FUNNEL PHASE PLAYBOOK (Phase ${activePhase}):
${activePhasePlaybook}${offerPlaybook}
- Priority order: (1) Critical Blocker (visa/BGC/required credential), (2) Current phase bottleneck, (3) Supporting tactic, (4) External constraint (kept separate).
- Personalize every pointer using the candidate's latest company ${presentCompany ? `"${presentCompany}"` : '(not provided — do not invent a company name)'}, top missing skills, YOE level, and stated challenge. You MAY cite public learning or job-search platforms (e.g. YouTube, BuiltIn, MyVisaJobs, Google, Levels.fyi, USCIS) as external resources, never as candidate employers or resume skills.
${funnelDiagnosis.easyApplyTrap ? '- EASY APPLY TRAP: shift to tailored direct company ATS applications and targeted networking in Day 1-7.' : ''}
- PRIVACY: NEVER quote internal threshold numbers (35/36, 13/16, 4/5, 4,000 apps, 60% Easy Apply rule).

OUTPUT REQUIREMENTS:
1. recruiterVerdict: 2-3 plain-English sentences referencing funnel numbers, phase (${funnelDiagnosis.phase}: ${funnelDiagnosis.phaseName}), and unquantified bullets.
2. hiringManagerSearchQuery / booleanSearchString: exact ground-truth title "${hiringManagerSearchQuery}".
3. coldOutreachScript: 3-line outreach DM (<45 words) tailored to targetRole, recent company, and top win.
4. priorityActions: 3 actions, each with title, category, whyItMatters, whatToDo, and 3 distinct steps (20-35 words each).
5. sevenDayQuickPlan: 7 days, each with title, action, 3 distinct steps (20-35 words each), deliverable, metricTarget.
6. milestonePathway: 30/60/90 days, each with goal, 3 specific actions (20-35 words each), deliverable, successSignal.
Respond in STRICT JSON format matching the schema provided.`

  const triedList = (Array.isArray(answers.alreadyTried) ? answers.alreadyTried : (answers.alreadyTried ? [answers.alreadyTried] : []))
    .map((x) => answerText(x)).filter(Boolean)
  const userPrompt = `HARD OUTPUT CONSTRAINTS (attempt #1 MUST pass these):\n- Do NOT invent callback percentages, interview rates, or outcome counts absent from the context below.\n- NEVER name tools, CRMs, or platforms outside the Verified Technical Skills or Missing JD Skills lists below (do NOT suggest HubSpot, Salesforce, or other unverified tools absent from the lists).\n- NEVER prescribe mass-application volume (e.g. 50-60 apps/day or 380+/wk).\n- Do NOT repeat any tactic listed in ALREADY_TRIED_DO_NOT_REPEAT — prescribe different, deeper next steps instead.\n${triedList.length ? `ALREADY_TRIED_DO_NOT_REPEAT (MANDATORY — attempt #1 fails if any step repeats these):
${triedList.map((t) => `- ${t}`).join('\n')}
Prescribe DIFFERENT concrete next steps that go one level deeper instead of repeating any item above.

` : ''}CANDIDATE DIAGNOSTIC CONTEXT:
Target Role: ${targetRole}
Recent Company Context: ${presentCompany || 'Not provided — do not invent a company name'}
90-Day Funnel Phase: ${funnelDiagnosis.phase} (${funnelDiagnosis.phaseName})
Phase Trigger: ${funnelDiagnosis.triggerReason} | Target: ${funnelDiagnosis.targetGoal}
90-Day Funnel Rates: Call Rate: ${apps90d != null && apps90d > 0 && screens != null ? `${funnelDiagnosis.callRatePct}%` : 'not provided (unknown)'} | Screen->Tech: ${screens != null && techs != null && screens > 0 ? `${funnelDiagnosis.screenToTechPct}%` : 'not provided (unknown)'} | Tech->Final: ${techs != null && techs > 0 && funnelDiagnosis.finalRounds90d != null ? `${funnelDiagnosis.techToFinalPct}%` : 'not provided (unknown)'}
Application Volume & Mix (90 Days):
- Total Applications (90d): ${apps90d != null ? `${funnelDiagnosis.totalApps90d} (30-day volume: ${apps30d})` : 'not provided (unknown — do NOT state "zero applications" or 0%)'}
- Easy Apply: ${apps90d != null ? `${funnelDiagnosis.easyApplyCount90d} (${funnelDiagnosis.easyApplyPct}%)` : 'not provided (unknown)'}
- Long / Direct ATS Apply: ${apps90d != null ? `${funnelDiagnosis.longDirectApps90d} (${funnelDiagnosis.longApplyPct}%)` : 'not provided (unknown)'}
- Easy Apply Trap Status: ${apps90d != null ? (funnelDiagnosis.easyApplyTrap ? 'ACTIVE (mostly Easy Apply - shift to direct company portals)' : 'Healthy application mix') : 'not provided (unknown)'}
Funnel Stage Counts:
- Recruiter Screens: ${screens != null ? funnelDiagnosis.calls90d : 'not provided (unknown)'}
- Assessments / AI Interviews: ${funnelDiagnosis.assessments90d != null || funnelDiagnosis.aiInterviews90d != null ? (funnelDiagnosis.assessments90d || 0) + (funnelDiagnosis.aiInterviews90d || 0) : 'not provided (unknown)'}
- Technical Rounds: ${techs != null ? funnelDiagnosis.techRounds90d : 'not provided (unknown)'}
- Final Rounds: ${funnelDiagnosis.finalRounds90d != null ? funnelDiagnosis.finalRounds90d : 'not provided (unknown)'}
- Written Offers: ${offers != null ? funnelDiagnosis.offers90d : 'not provided (unknown)'}
- Offer & Joining Status: ${answers?.funnel90d?.joiningStatus || answers?.joiningStatus || 'No Offer Yet'}
- Diagnostic Experience Lens (${getDiagnosticLensForProfile(funnelDiagnosis.phaseNumber, resumeJson?.totalExperienceYears ?? answers.experienceYears ?? 0).experienceLens.label}): ${getDiagnosticLensForProfile(funnelDiagnosis.phaseNumber, resumeJson?.totalExperienceYears ?? answers.experienceYears ?? 0).experienceLens.focus}
Candidate Search Habits & Pain Points:
- Targeted JD Match %: ${Array.isArray(answers.targetedMatchPct) ? answers.targetedMatchPct.join(', ') : (answers.targetedMatchPct || 'Not specified')}
- Search Channels Used: ${Array.isArray(answers.searchMethods) ? answers.searchMethods.join(', ') : (answers.searchMethods || 'Not specified')}
- External Help / Agency: ${answers.externalHelp || 'Not specified (unknown — do not assume solo or agency)'}
- Weekly Outreach / Monthly Referrals: ${answers.outreach ?? 'Not specified (unknown, not zero)'} DMs/wk | ${answers.referralsMonth ?? 'Not specified (unknown, not zero)'} referrals/mo
- Already Tried: ${Array.isArray(answers.alreadyTried) ? answers.alreadyTried.join(', ') : (answers.alreadyTried || 'None')}
- ALREADY-TRIED RULE (27 Dec 2026): never suggest again anything in Already Tried, in any card title, step or milestone. For each tried item give only the next level: measure why it did not work, compare results, change only one variable. Code checks every step against Already Tried and replaces repeats.
- Biggest Frustration / Challenge: ${answerText(answers.frustration) || (answers.biggestChallenge !== 'Other' ? answerText(answers.biggestChallenge) : '') || 'Not specified'}
MATCHED SITUATIONAL PLAYBOOK DIAGNOSES:
${(fallback.matchedSituations || []).map((s) => `• [${s.id}] ${s.area} | Trigger: ${s.trigger}\n  Diagnosis: ${s.diagnosis}\n  Root Cause: ${s.rootCause}\n  Actionable Fix: ${s.actionableFix}\n  Script/Example: ${s.exampleScript}\n  Exit KPI: ${s.exitKpi}`).join('\n\n')}

Market Benchmark (${roleBenchmark.targetRole || targetRole}, ${roleBenchmark.experienceTier || 'Mid'}): Target Apps (90d): ${roleBenchmark.targetApps90d} | Min ATS: ${roleBenchmark.minAtsTarget} | Calls: ${roleBenchmark.expectedCalls90d} | Tech: ${roleBenchmark.expectedTech90d} | Final: ${roleBenchmark.expectedFinal90d}
Weak/Hurting Resume Areas & Summary Gaps:
- Unquantified Resume Bullets: ${fallback.unquantifiedBulletsCount} of ${fallback.totalBulletsCount}
- Section Audit Gaps: ${weakResumeAreas.join('; ') || 'No section audit provided — do not claim section findings'}
- Contact Merge Anomaly: ${Boolean(signals?.contactMerge?.isContactMerged)}
Verified Technical Skills: ${verifiedSkills.slice(0, 12).join(', ') || 'None provided — do not invent a stack'}
Missing Core Market Skills (${Array.isArray(missingCoreSkills) ? missingCoreSkills.length : fallback.missingSkillsPriority.length}): ${(Array.isArray(missingCoreSkills) ? missingCoreSkills : fallback.missingSkillsPriority).slice(0, 5).join(', ') || 'NONE (0 core skills missing — DO NOT invent missing tools like Snowflake, BigQuery, or dbt; focus Priority #1 on proving listed-only skills in work bullets with real numbers)'}
Missing Supporting Skills: ${(Array.isArray(missingSupportingSkills) ? missingSupportingSkills : []).slice(0, 5).join(', ') || 'None'}
Listed in Skills Only (Unverified in Bullets): ${skillsOnlyList.slice(0, 10).join(', ') || 'None flagged'}
LinkedIn Audit Gaps: ${linkedinGapParts.join('; ') || 'No LinkedIn audit gaps provided — LinkedIn may be unassessed; do not claim headline/featured/activity findings'}
${diagnosisCause || diagnosisBottleneckTitle ? `VERIFIED ROOT-CAUSE DIAGNOSIS (MUST DRIVE THE PLAN):
- Primary Cause: ${diagnosisCause || 'Not established'}
- Diagnosed Bottleneck: ${diagnosisBottleneckTitle || 'Not established'}${diagnosisBottleneckStage ? ` (stage: ${diagnosisBottleneckStage})` : ''}
- Bottleneck Summary: ${diagnosisBottleneckSummary || 'N/A'}
- Recommended First Test: ${diagnosisFirstTest || 'N/A'}
- Sponsorship / Visa Signal: ${answerText(answers.sponsor ?? answers.sponsorship ?? answers.needsSponsorship ?? answers.visa ?? answers.workAuthorization) || 'Not specified'}
- Job Type Preference: ${answerText(answers.jobType ?? answers.jobTypes ?? answers.employmentType) || 'Not specified'}
- Open Unknowns: ${diagnosisUnknowns.length ? diagnosisUnknowns.join(' | ') : 'None'}` : ''}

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
  // on fail, GPT-OSS tries again, then one more GPT-OSS retry (Gemini blocked),
  // and the template last of all. Test stand-in seam (0 paid):
  // options.generateFn runs all three attempts; production
  // undefined = llmGateway. If the stand-in fails, no paid call goes.
  const rawGenerate = typeof options.generateFn === 'function'
    ? options.generateFn
    : (req) => llmGateway.generate(req)
  let lastRawResponse = null
  const generate = async (req) => {
    const res = await rawGenerate(req)
    if (res && (res.text || res.content)) lastRawResponse = res
    return res
  }
  const chainResult = await runFallbackChain({
    lane: 'action_plan',
    generate,
    primaryModel: options.model || undefined,
    pipelineRetryBudget: options.pipelineRetryBudget || null,
    request: (attempt) => ({
      purpose: 'dynamic_action_plan',
      task: 'action_plan_generation',
      messages: [
        { role: 'system', content: systemPrompt + PRECISION.diagnosis },
        { role: 'user', content: userPrompt },
      ],
      responseFormat: { type: 'json_object' },
      reasoning: { effort: 'low' },
      temperature: attempt.role === 'primary' ? 0.5 : 0.2,
      maxTokens: 2800,
      // Keep output concise so JSON never truncates and retries stay lean.
      // timed out at 6395ms x3 under the old 15s budget).
      timeoutMs: options.timeoutMs || 60000,
    }),
    validate: (res) => validateActionPlanOutput(res, {
      targetRole, answers, verifiedSkills, missingSkills: missingSkillsList,
      skillsOnlyUnverified: skillsOnlyList, presentCompany,
      expectedSearchQuery: hiringManagerSearchQuery,
      alreadyTried: answers.alreadyTried || [],
      linkedinDataAvailable: Object.keys(linkedinAudit || {}).length > 0
        || Object.keys(linkedinSignals || {}).length > 0,
    }),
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

  const effectiveResponse = response || lastRawResponse
  const finishReason = effectiveResponse?.finishReason || effectiveResponse?.rawResponse?.choices?.[0]?.finish_reason || null
  const costUsd = Number(effectiveResponse?.tokens?.cost ?? effectiveResponse?.usage?.cost ?? 0)
  const costInr = Number((Math.max(0, costUsd) * 94).toFixed(4))

  if (effectiveResponse) {
    const rawText = effectiveResponse?.text || effectiveResponse?.content || '{}'
    const salvageRes = salvageTruncatedJson(rawText)
    const parsed = salvageRes.parsed

    if (parsed && typeof parsed === 'object') {
      const itemCheck = validateAndSalvagePlanItems(parsed, {
        presentCompany,
        targetRole,
        linkedinDataAvailable: Object.keys(linkedinAudit || {}).length > 0
          || Object.keys(linkedinSignals || {}).length > 0,
      })
      const salvagedParsed = itemCheck.parsed
      const hasEnoughSurviving = itemCheck.keptItemCount >= 2

      if (hasEnoughSurviving) {
        console.log(`[DynamicActionPlanAgent] ✔ Generated dynamic AI action plan in ${Date.now() - startTime}ms (salvaged=${salvageRes.salvaged}, kept=${itemCheck.keptItemCount}/${itemCheck.rawItemCount})`)
        const normalizedPriorityActions = normalizeThreeStepPriorityActions(
          salvagedParsed.priorityActions,
          fallback.priorityActions || fallback.top_actions || []
        )
        const normalizedMilestones = normalizeThreeActionMilestones(
          salvagedParsed.milestonePathway,
          fallback.milestonePathway || fallback.strategicRoadmap || []
        )
        const normalizedSevenDayPlan = normalizeSevenDayQuickPlan(
          salvagedParsed.sevenDayQuickPlan,
          fallback.sevenDayQuickPlan || []
        )

        const statedProblem = answerText(answers.frustration)
          || (answers.biggestChallenge && answers.biggestChallenge !== 'Other'
            ? answerText(answers.biggestChallenge) : '')
        let statedProblemFilled = false
        if (statedProblem && normalizedSevenDayPlan[0]?.steps?.length) {
          const distinctive = [...new Set(statedProblem.toLowerCase()
            .split(/[^a-z0-9+#]+/).filter((w) => w.length >= 6))]
          const planLower = JSON.stringify(salvagedParsed).toLowerCase()
          const touched = distinctive.filter((w) => planLower.includes(w)).length
          if (distinctive.length >= 2 && touched < 2) {
            normalizedSevenDayPlan[0].steps = [
              normalizedSevenDayPlan[0].steps[0],
              `Start with the problem you wrote yourself: "${statedProblem.slice(0, 220)}" — today, write down the last three times it happened and what each one had in common.`,
              ...normalizedSevenDayPlan[0].steps.slice(2),
            ]
            statedProblemFilled = true
          }
        }

        const resolvedQuery = fallback.hiringManagerSearchQuery || fallback.booleanSearchString || hiringManagerSearchQuery
        const deterministicFilledFields = []
        if (!Array.isArray(salvagedParsed.priorityActions) || salvagedParsed.priorityActions.length < 3
            || salvagedParsed.priorityActions.slice(0, 3).some((a) => !Array.isArray(a?.steps) || a.steps.filter(Boolean).length < 1)) {
          deterministicFilledFields.push('priorityActions')
        }
        if (!salvagedParsed.recruiterVerdict && !salvagedParsed.sixSecondRecruiterVerdict) deterministicFilledFields.push('recruiterVerdict')
        if (!salvagedParsed.coldOutreachScript) deterministicFilledFields.push('coldOutreachScript')
        if (Array.isArray(salvagedParsed.sevenDayQuickPlan) && salvagedParsed.sevenDayQuickPlan.length < 7) deterministicFilledFields.push('sevenDayQuickPlan')
        if (Array.isArray(salvagedParsed.milestonePathway) && salvagedParsed.milestonePathway.length < 3) deterministicFilledFields.push('milestonePathway')
        if (statedProblemFilled) deterministicFilledFields.push('statedProblemDay1Step')
        const fillMeta = deterministicFilledFields.length
          ? { deterministicFilledFields,
              adminFlags: [...(chainMeta.adminFlags || []),
                { kind: 'action_plan_deterministic_fill', severity: 'review', lane: 'action_plan',
                  reason: 'small_fault_deterministic_fill',
                  action: `Action plan accepted via item-level salvage; field(s) ${deterministicFilledFields.join(', ')} deterministic-filled from candidate facts.` }] }
          : {}

        const telemetry = {
          attempt: Math.max(1, (chainResult.trace || []).length),
          finishReason,
          parseOk: salvageRes.parseOk,
          salvaged: salvageRes.salvaged,
          rawItemCount: itemCheck.rawItemCount,
          keptItemCount: itemCheck.keptItemCount,
          droppedReasons: itemCheck.droppedReasons,
          softRepaired: itemCheck.softRepaired,
          deterministicFills: deterministicFilledFields.length,
          repairCallUsed: (chainResult.trace || []).length > 1,
          templateFallbackUsed: false,
          fallbackReason: null,
          latencyMs: Date.now() - startTime,
          costInr,
        }

        return attachShippedPlanValidation(finalizeOverviewPlan({
          recruiterVerdict: salvagedParsed.recruiterVerdict || salvagedParsed.sixSecondRecruiterVerdict || fallback.recruiterVerdict,
          sixSecondRecruiterVerdict: salvagedParsed.sixSecondRecruiterVerdict || salvagedParsed.recruiterVerdict || fallback.sixSecondRecruiterVerdict,
          hiringManagerSearches: fallback.hiringManagerSearches || hiringManagerSearches,
          hiringManagerSearchQuery: resolvedQuery,
          booleanSearchString: resolvedQuery,
          coldOutreachScript: salvagedParsed.coldOutreachScript || fallback.coldOutreachScript,
          priorityActions: normalizedPriorityActions,
          top_actions: normalizedPriorityActions,
          unquantifiedBulletsCount: fallback.unquantifiedBulletsCount,
          totalBulletsCount: fallback.totalBulletsCount,
          quantifiedBulletsCount: fallback.quantifiedBulletsCount,
          quantifiedPct: fallback.quantifiedPct,
          densityPct: fallback.densityPct,
          bulletDensity: fallback.bulletDensity,
          missingSkillsPriority: fallback.missingSkillsPriority,
          sevenDayQuickPlan: normalizedSevenDayPlan,
          milestonePathway: normalizedMilestones,
          strategicRoadmap: normalizedMilestones,
          roadmap: normalizedMilestones,
          matchedSituations: fallback.matchedSituations || [],
          isDynamic: true,
          telemetry,
          ...chainMeta,
          ...fillMeta,
        }, { missingSkills: missingSkillsList, targetRole, presentCompany, alreadyTried: answers.alreadyTried || [] }), { targetRole, answers, verifiedSkills, missingSkills: missingSkillsList, skillsOnlyUnverified: skillsOnlyList, presentCompany, alreadyTried: answers.alreadyTried || [], linkedinDataAvailable: Object.keys(linkedinAudit || {}).length > 0 || Object.keys(linkedinSignals || {}).length > 0 })
      }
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

  const fallbackTelemetry = {
    attempt: Math.max(1, (chainResult.trace || []).length),
    finishReason,
    parseOk: false,
    salvaged: false,
    rawItemCount: 0,
    keptItemCount: 0,
    droppedReasons: [],
    softRepaired: 0,
    deterministicFills: 3,
    repairCallUsed: (chainResult.trace || []).length > 1,
    templateFallbackUsed: true,
    fallbackReason: chainResult.degradedReason || 'insufficient_valid_items',
    latencyMs: Date.now() - startTime,
    costInr,
  }

  return attachShippedPlanValidation(finalizeOverviewPlan({
    ...fallback,
    priorityActions: normalizedFallbackPriority,
    top_actions: normalizedFallbackPriority,
    milestonePathway: normalizedFallbackMilestones,
    strategicRoadmap: normalizedFallbackMilestones,
    roadmap: normalizedFallbackMilestones,
    sevenDayQuickPlan: normalizedFallbackSevenDay,
    matchedSituations: fallback.matchedSituations || [],
    isDynamic: false,
    telemetry: fallbackTelemetry,
    ...chainMeta,
  }, { missingSkills: missingSkillsList, targetRole, presentCompany, alreadyTried: answers.alreadyTried || [] }), { targetRole, answers, verifiedSkills, missingSkills: missingSkillsList, skillsOnlyUnverified: skillsOnlyList, presentCompany, alreadyTried: answers.alreadyTried || [], linkedinDataAvailable: Object.keys(linkedinAudit || {}).length > 0 || Object.keys(linkedinSignals || {}).length > 0 })
}

/**
 * Sprint 5J (P2) — Deterministic truncated JSON salvage.
 * Tries strict JSON.parse first; on truncation extracts complete top-level
 * string fields and complete balanced `{...}` object entries from plan arrays.
 * Never invents fields.
 */
export function salvageTruncatedJson(rawText = '') {
  const s = String(rawText || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim()
  if (!s) return { parsed: null, parseOk: false, salvaged: false }
  try {
    const obj = JSON.parse(s)
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
      return { parsed: obj, parseOk: true, salvaged: false }
    }
  } catch { /* fall through to salvage */ }

  const extractStringField = (key) => {
    const m = s.match(new RegExp(`"${key}"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)"`))
    if (!m) return null
    try { return JSON.parse(`"${m[1]}"`) } catch { return m[1] }
  }
  const extractCompleteObjectsFromArray = (key) => {
    const startMatch = s.match(new RegExp(`"${key}"\\s*:\\s*\\[`))
    if (!startMatch) return []
    const items = []
    let i = startMatch.index + startMatch[0].length
    while (i < s.length) {
      while (i < s.length && /[\s,]/.test(s[i])) i += 1
      if (i >= s.length || s[i] === ']') break
      if (s[i] !== '{') break
      let depth = 0
      let inStr = false
      let esc = false
      const objStart = i
      let closed = false
      for (; i < s.length; i++) {
        const ch = s[i]
        if (esc) { esc = false; continue }
        if (ch === '\\') { esc = true; continue }
        if (ch === '"') { inStr = !inStr; continue }
        if (inStr) continue
        if (ch === '{') depth += 1
        else if (ch === '}') {
          depth -= 1
          if (depth === 0) { closed = true; i += 1; break }
        }
      }
      if (!closed) break
      const slice = s.slice(objStart, i)
      try {
        const item = JSON.parse(slice)
        if (item && typeof item === 'object' && !Array.isArray(item)) items.push(item)
      } catch { /* skip broken item */ }
    }
    return items
  }

  const out = {}
  for (const k of ['recruiterVerdict', 'sixSecondRecruiterVerdict', 'hiringManagerSearchQuery', 'booleanSearchString', 'coldOutreachScript']) {
    const v = extractStringField(k)
    if (v) out[k] = v
  }
  for (const k of ['priorityActions', 'sevenDayQuickPlan', 'milestonePathway']) {
    const arr = extractCompleteObjectsFromArray(k)
    if (arr.length > 0) out[k] = arr
  }
  const hasAny = Object.keys(out).length > 0
  return { parsed: hasAny ? out : null, parseOk: false, salvaged: hasAny }
}

const SALVAGE_PRODUCT_TOOL_RE = /\b(?:oracle\s+(?:scm|erp|hcm|cloud|sql|database|bi|analytics|fusion|netsuite|apex|pl\/sql)|microsoft\s+(?:fabric|excel|power\s*bi|sql\s+server|azure|teams|office|word|outlook|sharepoint|dynamics|copilot|365)|google\s+(?:cloud|sheets|analytics|docs|drive|workspace|bigquery|looker|colab|ads|search)|amazon\s+(?:web\s+services|s3|rds|ec2|redshift|athena|glue|sagemaker)|ibm\s+(?:cognos|db2|watson|cloud|spss)|salesforce\s+(?:crm|marketing|service|data|cloud)|meta\s+(?:ads|business|pixel)|adobe\s+(?:analytics|experience|creative|photoshop|xd))\b/gi
const SALVAGE_COMPANIES = ['google', 'microsoft', 'amazon', 'apple', 'meta', 'netflix', 'uber', 'adobe', 'oracle', 'ibm', 'intel', 'nvidia', 'deloitte', 'accenture', 'infosys', 'wipro', 'cognizant', 'capgemini', 'salesforce', 'servicenow', 'workday', 'paypal', 'mckinsey']

function isFutureTargetText(txt = '') {
  return /\b(?:apply\s+to|send|reach\s+out|submit|target|aim\s+for|complete|log|practice|draft|schedule|message|connect\s+with)\b[^.]{0,40}\b\d+\s+(?:roles?|applications?|jobs?|messages?|dms?|outreach|companies?|referrals?|follow-?ups?|bullets?|mocks?|minutes?|hours?|days?)\b(?:\s*(?:per|a|\/)\s*(?:day|week|month))?/i.test(txt)
}

/**
 * Sprint 5J (P2) — Item-level partial validation.
 * Drops ONLY items with hard safety faults; repairs soft formatting issues locally.
 * Forward-looking future targets ("apply to 15 roles/week") are 100% legal.
 */
export function validateAndSalvagePlanItems(parsed = {}, ctx = {}) {
  const presentLow = String(ctx.presentCompany || '').toLowerCase()
  const roleLow = String(ctx.targetRole || '').toLowerCase()
  const linkedinOk = Boolean(ctx.linkedinDataAvailable)
  const droppedReasons = []
  let rawItemCount = 0
  let keptItemCount = 0
  let softRepaired = 0

  const checkItemHardFault = (item, section, idx) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return `${section}[${idx}]:broken_schema`
    const txt = JSON.stringify(item)
    const cleanScan = txt.replace(SALVAGE_PRODUCT_TOOL_RE, ' [product_tool] ')
    for (const c of SALVAGE_COMPANIES) {
      if (presentLow.includes(c) || roleLow.includes(c)) continue
      const re = new RegExp(`\\b(?:worked\\s+at|employed\\s+(?:at|by)|experience\\s+at|(?:previous|former|past)\\s+(?:role|job|position)\\s+at|role\\s+at|time\\s+at|tenure\\s+at)\\s+${c}\\b|\\byour\\s+${c}\\s+(?:role|experience|team|tenure|work|job)\\b`, 'i')
      if (re.test(cleanScan)) return `${section}[${idx}]:false_employment:${c}`
    }
    if (!linkedinOk && /\binmails?\b/i.test(txt)) return `${section}[${idx}]:unbacked_inmail`
    // Reject fabricated past-tense outcome metrics ONLY (never future targets like "apply to 15 roles/week")
    const pastFabRe = /\b(?:you\s+(?:already\s+)?(?:landed|received|got|earned|generated|increased)|guaranteed)\s+(?:\$\d|\d+\s*%|\d+\s+(?:interviews?|offers?|callbacks?))\b/i
    if (pastFabRe.test(txt) && !isFutureTargetText(txt)) return `${section}[${idx}]:fabricated_past_metric`
    return null
  }

  const softRepairItem = (item) => {
    const copy = { ...item }
    for (const key of ['title', 'action', 'goal', 'whyItMatters', 'whatToDo', 'deliverable', 'metricTarget', 'successSignal']) {
      if (typeof copy[key] === 'string') {
        const cleaned = copy[key].replace(/\s+/g, ' ').trim()
        if (cleaned !== copy[key]) { copy[key] = cleaned; softRepaired += 1 }
      }
    }
    return copy
  }

  const filterList = (list, section) => {
    if (!Array.isArray(list)) return []
    const kept = []
    list.forEach((item, idx) => {
      rawItemCount += 1
      const fault = checkItemHardFault(item, section, idx)
      if (fault) {
        droppedReasons.push(fault)
      } else {
        kept.push(softRepairItem(item))
        keptItemCount += 1
      }
    })
    return kept
  }

  const out = {
    ...parsed,
    priorityActions: filterList(parsed.priorityActions, 'priorityActions'),
    sevenDayQuickPlan: filterList(parsed.sevenDayQuickPlan, 'sevenDayQuickPlan'),
    milestonePathway: filterList(parsed.milestonePathway, 'milestonePathway'),
  }
  return { parsed: out, rawItemCount, keptItemCount, droppedReasons, softRepaired }
}

export default {
  generateDynamicActionPlan,
  buildDeterministicActionPlan,
  validateActionPlanOutput,
  salvageTruncatedJson,
  validateAndSalvagePlanItems,
  shippedPlanValidation,
  attachShippedPlanValidation,
  sanitizePlanInMail,
  findUnverifiedSaasCrmTools,
  stripUnverifiedSaasCrmTools,
}
