import re

with open('backend/services/dynamicActionPlanAgent.js', 'r', encoding='utf-8') as f:
    code = f.read()

# 1. Add import
if 'situationalPlaybookEngine.js' not in code:
    code = code.replace(
        "import { derive90dFunnelFromAnswers, getRoleTechBenchmark90d } from '../utils/funnelPhaseEngine.js'",
        "import { derive90dFunnelFromAnswers, getRoleTechBenchmark90d } from '../utils/funnelPhaseEngine.js'\nimport {\n  matchCandidateSituations,\n  buildDynamicPlaybookPlan,\n} from '../utils/situationalPlaybookEngine.js'"
    )

# 2. Replace buildDeterministicActionPlan
new_build_deterministic = '''export function buildDeterministicActionPlan({
  targetRole = 'Software Engineer',
  verifiedSkills = [],
  missingSkills = [],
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
  const archetype = classifyRoleArchetype(targetRole, verifiedSkills)

  // Candidate-Specific Verified Skills
  const verifiedSkillsList = (Array.isArray(verifiedSkills) ? verifiedSkills : [])
    .map((s) => (typeof s === 'string' ? s : s?.name || s?.skill || s?.keyword || ''))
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
    .map((s) => (typeof s === 'string' ? s : s?.skill || s?.name || s?.keyword || ''))
    .map((s) => s.trim())
    .filter(Boolean)
  const fallbackMissing = archetype.mandatoryTools.filter((t) => !verifiedSkillsList.some((v) => t.toLowerCase().includes(v.toLowerCase()))).slice(0, 3)
  const finalMissingList = missingSkillsList.length > 0 ? missingSkillsList : (fallbackMissing.length > 0 ? fallbackMissing : ['System Architecture', 'CI/CD Automation', 'Scalability Metrics'])

  // Extract Experience and Company Context
  const expList = Array.isArray(resumeJson?.experience)
    ? resumeJson.experience
    : (Array.isArray(resumeJson?.experiences) ? resumeJson.experiences : [])
  const latestRole = expList[0] || {}
  const rawCompany = presentCompany || latestRole.company || latestRole.employer || latestRole.companyName || 'your most recent role'
  const cleanCompany = String(rawCompany).split('|')[0].trim() || 'your latest company'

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
  })

  return {
    ...playbookPlan,
    unquantifiedBulletsCount: playbookPlan.unquantifiedBulletsCount,
    totalBulletsCount: playbookPlan.totalBulletsCount,
    missingSkillsPriority: finalMissingList.slice(0, 5),
  }
}'''

# Replace from 'export function buildDeterministicActionPlan({' to 'export async function generateDynamicActionPlan({'
pattern = r'export function buildDeterministicActionPlan\(\{[\s\S]*?(?=export async function generateDynamicActionPlan\(\{)'
code = re.sub(pattern, new_build_deterministic + '\n\n', code)

# 3. Update generateDynamicActionPlan options pass
code = code.replace(
    '''  const fallback = buildDeterministicActionPlan({
    targetRole,
    verifiedSkills,
    missingSkills: missingSkillsList,
    bulletAudit,
    signals,
    bottleneck,
    funnelStages,
    answers,
    apps30d,
    screens,
    resumeJson,
    presentCompany,
  })''',
    '''  const funnelDiagnosis = options.funnelDiagnosis || funnelStages?.funnelDiagnosis || derive90dFunnelFromAnswers(answers, options.atsScore || 70)
  const roleBenchmark = options.roleBenchmark || funnelStages?.roleBenchmark || getRoleTechBenchmark90d(targetRole, answers.experienceYears || 3)

  const fallback = buildDeterministicActionPlan({
    targetRole,
    verifiedSkills,
    missingSkills: missingSkillsList,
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
      skillsOnlyUnverified: skillsOnlyList,
      funnelDiagnosis,
      roleBenchmark,
    },
  })'''
)

# 4. Remove duplicate funnelDiagnosis and roleBenchmark declaration if present
code = code.replace(
    '''  const funnelDiagnosis = options.funnelDiagnosis || funnelStages?.funnelDiagnosis || derive90dFunnelFromAnswers(answers, options.atsScore || fallback.atsScore || 70)
  const roleBenchmark = options.roleBenchmark || funnelStages?.roleBenchmark || getRoleTechBenchmark90d(targetRole, answers.experienceYears || 3)

  const systemPrompt = ''',
    '''  const systemPrompt = '''
)

# 5. Inject GROUNDING IN SITUATIONAL PLAYBOOK in systemPrompt
grounding_instructions = '''
GROUNDING IN SITUATIONAL PLAYBOOK (MANDATORY):
Review the candidate's MATCHED SITUATIONAL DIAGNOSES (PLAYBOOK). Ground your 7-day plan, 30/60/90 day milestones, and recruiter verdict directly in these specific root causes, concrete fixes, and interview scripts. Zero corporate fluff, zero generic career advice. Strictly ban AI buzzwords: no leverage, utilize, spearhead, holistic, synergy, paradigm, trajectory, delve, foster, robust, elevate, optimize, ecosystem.
'''

if 'GROUNDING IN SITUATIONAL PLAYBOOK' not in code:
    code = code.replace(
        'PLAIN-ENGLISH STYLE RULE (MANDATORY):',
        grounding_instructions.strip() + '\n\nPLAIN-ENGLISH STYLE RULE (MANDATORY):'
    )

# 6. Inject MATCHED SITUATIONAL DIAGNOSES in userPrompt
matched_injection = '''
MATCHED SITUATIONAL PLAYBOOK DIAGNOSES:
${(fallback.matchedSituations || []).map((s) => `• [${s.id}] ${s.area} | Trigger: ${s.trigger}\\n  Diagnosis: ${s.diagnosis}\\n  Root Cause: ${s.rootCause}\\n  Actionable Fix: ${s.actionableFix}\\n  Script/Example: ${s.exampleScript}\\n  Exit KPI: ${s.exitKpi}`).join('\\n\\n')}
'''

if 'MATCHED SITUATIONAL PLAYBOOK DIAGNOSES' not in code:
    code = code.replace(
        'Market Benchmark (${roleBenchmark.targetRole || targetRole}',
        matched_injection.strip() + '\n\nMarket Benchmark (${roleBenchmark.targetRole || targetRole}'
    )

# 7. Include matchedSituations in returns
code = code.replace(
    '''        sevenDayQuickPlan: parsed.sevenDayQuickPlan.slice(0, 7),
        milestonePathway: parsed.milestonePathway.slice(0, 3),
        isDynamic: true,
      }''',
    '''        sevenDayQuickPlan: parsed.sevenDayQuickPlan.slice(0, 7),
        milestonePathway: parsed.milestonePathway.slice(0, 3),
        matchedSituations: fallback.matchedSituations || [],
        isDynamic: true,
      }'''
)

code = code.replace(
    '''  return {
    ...fallback,
    isDynamic: false,
  }''',
    '''  return {
    ...fallback,
    matchedSituations: fallback.matchedSituations || [],
    isDynamic: false,
  }'''
)

with open('backend/services/dynamicActionPlanAgent.js', 'w', encoding='utf-8') as f:
    f.write(code)

print("Updated backend/services/dynamicActionPlanAgent.js successfully")
