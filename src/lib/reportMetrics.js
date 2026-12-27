import { dedupeActions } from './actionDedupe.js'

/**
 * Single source of truth for report scores, phase and radar (web + PDF).
 * Honesty rules (download-report critic, 24 Dec 2026):
 * - No invented defaults: unmeasured pillar/axis = null ("not assessed").
 * - Overall = sum of the four pillars, only when all four are measured;
 *   otherwise partial sum with its own max, never scaled up silently.
 * - Radar axes are the same measured values shown elsewhere; no targets.
 * - Phase comes from the dynamic diagnosis stage first; benchmarks never
 *   override the diagnosis.
 */
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const clamp25 = (v) => Math.max(0, Math.min(25, Math.round(v)))
const to25 = (v100) => (v100 == null ? null : clamp25((v100 / 100) * 25))

function pillarFrom(sbEntry, fallback100) {
  if (!sbEntry || typeof sbEntry !== 'object') return to25(num(fallback100))
  if (sbEntry.assessed === false || sbEntry.score === null) return null
  const pts = num(sbEntry.points)
  if (pts != null) return clamp25(pts)
  const s = num(sbEntry.score)
  if (s != null) return s <= 25 ? clamp25(s) : to25(s)
  return to25(num(fallback100))
}

export function resolveFourPillars(reportData) {
  const sb = reportData?.score_breakdown || reportData?.gps_scores?.four_pillars || reportData?.four_pillars || {}
  const liAssessed = reportData?.linkedin_agent?.dataAvailable === true && num(reportData?.linkedin_agent?.score) != null
  const resume25 = pillarFrom(sb.resume, reportData?.resume_agent?.dashboard?.score)
  // LinkedIn pillar derives from the ONE LinkedIn score; not assessed = null, never 0 or a default.
  let linkedin25 = pillarFrom(sb.linkedin, liAssessed ? reportData.linkedin_agent.score : null)
  if (liAssessed) linkedin25 = to25(reportData.linkedin_agent.score)
  else if (reportData?.linkedin_agent && reportData.linkedin_agent.dataAvailable === false) linkedin25 = null
  const outbound25 = pillarFrom(sb.outbound || sb.outreach, reportData?.scores?.outreach?.score)
  const interview25 = pillarFrom(sb.interview || sb.interviews, reportData?.scores?.interview?.score)
  const parts = [resume25, linkedin25, outbound25, interview25]
  const measured = parts.filter((v) => v != null)
  const partialScore = measured.reduce((a, b) => a + b, 0)
  const partialMax = measured.length * 25
  const overallScore = measured.length === 4 ? partialScore : null
  return { resume25, linkedin25, outbound25, interview25, overallScore, partialScore, partialMax, measuredCount: measured.length }
}

export function resolveOverallScore(reportData) {
  return resolveFourPillars(reportData).overallScore
}

export const PHASES = [
  { id: 1, short: 'Resume -> Screen', label: 'Getting recruiter calls' },
  { id: 2, short: 'Screen -> Tech', label: 'Calls turning into technical rounds' },
  { id: 3, short: 'Tech -> Final', label: 'Technical rounds turning into finals' },
  { id: 4, short: 'Final -> Offer', label: 'Finals turning into offers' },
]
const STAGE_TO_PHASE = { application: 1, screening: 2, technical: 3, final: 4, offer: 4 }

export function resolveReportPhase(reportData) {
  const stage = String(
    reportData?.primary_bottleneck?.stage ||
    reportData?.diagnosis?.bottleneck?.stage ||
    reportData?.dynamic_diagnosis?.bottleneck?.stage || ''
  ).toLowerCase()
  let id = STAGE_TO_PHASE[stage] || null
  let source = id ? 'diagnosis' : null
  if (!id) {
    const explicit = Number(reportData?.phase?.id ?? reportData?.bottleneckStageId ?? reportData?.funnel_stages?.bottleneckStageId)
    if (explicit >= 1 && explicit <= 4) { id = explicit; source = 'phase' }
  }
  if (!id) {
    // Funnel shape only (no benchmark thresholds): latest stage reached
    // with zero conversion past it.
    const f = reportData?.funnel_stages || {}
    const a = reportData?.user_answers || reportData?.answers || {}
    const screens = Number(f.recruiterScreens ?? a.recruiterScreens ?? 0)
    const techs = Number(f.technicalRounds ?? a.technicalRounds ?? 0)
    const finals = Number(f.finalRounds ?? a.finalRounds ?? 0)
    id = finals > 0 ? 4 : techs > 0 ? 3 : screens > 0 ? 2 : 1
    source = 'funnel'
  }
  const phase = PHASES[id - 1]
  return { id, short: phase.short, label: phase.label, name: `Phase ${id}: ${phase.short}`, stage: stage || null, source }
}

/** Full vs teaser: explicit redaction wins; absence of one flag never
 *  turns a full report into a "preview" (critic veto 5). */
export function resolveReportUnlocked(reportData) {
  if (reportData?.__teaserRedacted) return false
  if (reportData?.reportUnlocked === true || reportData?.unlocked === true) return true
  if (reportData?.reportUnlocked === false || reportData?.isTeaser === true) return false
  const locked = JSON.stringify(reportData?.dynamic_action_plan || reportData?.action_plan || {}).includes('"locked":true')
  return !locked
}

const JOINED = [
  [/\bhands-?on\b/gi, 'hands-on'], [/supplychain/gi, 'supply chain'], [/demandforecast/gi, 'demand forecast'],
  [/analysthours/gi, 'analyst hours'], [/dataquality/gi, 'data quality'], [/selfservice/gi, 'self-service'],
  [/starschema/gi, 'star schema'], [/datagovernance/gi, 'data governance'], [/effortsaving/gi, 'effort-saving'],
  [/defectrate/gi, 'defect-rate'], [/reworkreduction/gi, 'rework-reduction'], [/outcomefirst/gi, 'outcome-first'],
  [/fastmoving/gi, 'fast-moving'], [/datadriven/gi, 'data-driven'], [/PythonSQLAirflow/g, 'Python, SQL, Airflow'],
  [/PySparkSQL/g, 'PySpark, SQL'], [/Power\/BI/g, 'Power BI'], [/Power\/Query/g, 'Power Query'],
  [/\b(\d+)Mrow\b/g, '$1M-row'], [/missingCoreMarketKeywords/g, 'missing market keywords'],
  [/missingCoreSkills/g, 'missing core skills'], [/skillsOnlyUnverified/g, 'skills listed only'],
  [/apptoscreen/gi, 'application to screen'], [/app-to-screen/gi, 'application to screen'], [/dataengineering/gi, 'data engineering'], [/data-engineering/gi, 'data engineering'],
  [/not_provided/gi, 'not provided'], [/not_assessed/gi, 'not assessed'],
]
export function repairJoinedWords(text) {
  let out = String(text ?? '').replace(/[\u2010-\u2015]/g, '-').replace(/\*\s*([^*]+?)\s*\*/g, '$1').replace(/\*/g, '')
  for (const [re, rep] of JOINED) out = out.replace(re, rep)
  // camelCase internal tokens never render to the candidate
  out = out.replace(/\b[a-z]+(?:[A-Z][a-z]+){2,}\b/g, (m) => m.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase())
  return out
}

export function ensureOpenToWork(headline) {
  let h = repairJoinedWords(String(headline ?? '')).replace(/\s+/g, ' ').trim()
  if (!h) return h
  if (!/open to work/i.test(h)) h = `${h} | Open to Work`
  if (h.length > 220) {
    h = h.slice(0, 220).replace(/\s+\S*$/, '').trim()
    if (!/open to work/i.test(h)) h = `${h.slice(0, 204).replace(/\s+\S*$/, '')} | Open to Work`
  }
  return h
}

export function resolveTopPriorities(reportData) {
  const candidates = [
    reportData?.top_priorities,
    reportData?.priorityActions,
    reportData?.priority_actions,
    reportData?.top_actions,
    reportData?.action_plan?.priorityActions,
    reportData?.dynamic_action_plan?.priorityActions,
    reportData?.resume_agent?.priorityActions,
  ]
  const raw = candidates.find((arr) => Array.isArray(arr) && arr.length > 0) || []
  // Dedupe BEFORE the top-3 slice: slicing first let a duplicate inside the
  // first 3 render as two identical cards and pushed a real 3rd action out.
  const honestRaw = raw.filter(Boolean).filter((i)=>{const t=typeof i==='string'?i:`${i?.title||''} ${i?.action||''} ${i?.whatToDo||''}`; return !/quantify (top|your|experience)|exact percentages or dollar|saved \$|dollar figures|find or estimate/i.test(t)})
  return dedupeActions(honestRaw, [], (i) => (typeof i === 'string' ? i : i?.title || i?.name || i?.headline))
    .slice(0, 3)
    .map((item, idx) => {
      if (typeof item === 'string') {
        return {
          priority: idx + 1,
          title: item,
          action: '',
          why: 'High-impact priority from your career assessment.',
          reason: 'High-impact priority from your career assessment.',
          expectedDirection: 'Improves recruiter conversion and interview velocity.',
          targetSection: 'resume-ai',
          impact: idx === 0 ? 'Highest Impact' : 'High Impact',
        }
      }
      const title = item.title || item.name || item.headline || 'Strategic Priority'
      const action = typeof item.action === 'string'
        ? item.action
        : (item.action?.description || item.action?.text || item.whatToDo || item.recommendation || '')
      const reason = item.reason || item.why || item.whyItMatters || item.diagnosis || 'High-impact priority from your career assessment.'
      return {
        ...item,
        priority: item.priority || idx + 1,
        title,
        action,
        why: item.why || reason,
        reason,
        whatToDo: item.whatToDo || action,
        whyItMatters: item.whyItMatters || reason,
        expectedDirection: item.expectedDirection || item.impact || 'Improves recruiter conversion and interview velocity.',
        targetSection: item.targetSection || 'resume-ai',
        impact: idx === 0 ? 'Highest Impact' : 'High Impact',
      }
    })
}


export function getCareerHealthAxes(reportData) {
  const pillars = resolveFourPillars(reportData)
  const grades = reportData?.resume_agent?.dashboard?.grades || {}
  const raw = (typeof reportData?.career_health_score === 'object' && reportData.career_health_score) || reportData?.heroScore || {}
  const ka = reportData?.keywordAlignment || reportData?.keyword_alignment || reportData?.resume_agent?.keywordAlignment || reportData?.resume_agent?.dashboard?.keywordAlignment || {}
  const pct = (v25) => (v25 == null ? null : Math.round((v25 / 25) * 100))
  const defs = [
    { key: 'impact', subject: 'Resume proof', label: 'Resume proof (numbers in bullets)', current: num(grades.impact?.score) ?? num(raw.impactAndMetrics) ?? (reportData?.resume_agent?.dashboard?.quantification?.totalBullets>0 ? Math.round(reportData.resume_agent.dashboard.quantification.quantifiedBullets/reportData.resume_agent.dashboard.quantification.totalBullets*100) : null), desc: 'How many bullets show a measurable result' },
    { key: 'ats', subject: 'Readability', label: 'Resume readability for software', current: num(grades.ats_readability?.score) ?? num(raw.atsCompatibility) ?? pct(pillars.resume25), desc: 'Layout and headings a parser can read' },
    { key: 'market', subject: 'Keyword match', label: 'Job keyword match', current: num(ka.marketMatchPct) ?? num(ka.matchPercent) ?? num(raw.marketAlignment) ?? ((ka.matchedInExperience?.length||0)+(ka.missingFromResume?.length||0)>0 ? Math.round(ka.matchedInExperience.length/((ka.matchedInExperience.length)+(ka.missingFromResume.length))*100) : null), desc: 'Skills real job posts ask for, proven in your bullets' },
    { key: 'positioning', subject: 'LinkedIn', label: 'LinkedIn visibility', current: reportData?.linkedin_agent?.dataAvailable && num(reportData?.linkedin_agent?.score) != null ? Math.round(reportData.linkedin_agent.score) : null, desc: 'The one LinkedIn score, same as the LinkedIn section' },
    { key: 'outbound', subject: 'Applications', label: 'Applications & referrals', current: pct(pillars.outbound25), desc: 'Same value as the Applications part of your overall score' },
    { key: 'interview', subject: 'Interviews', label: 'Interview conversion', current: pct(pillars.interview25), desc: 'Same value as the Interviews part of your overall score' },
  ]
  const axes = defs.map((d) => ({ ...d, current: d.current == null ? null : Math.max(0, Math.min(100, Math.round(d.current))), fullMark: 100 }))
  return { axes, measuredAxes: axes.filter((a) => a.current != null), overallScore: pillars.overallScore, partialScore: pillars.partialScore, partialMax: pillars.partialMax, pillars }
}

export default getCareerHealthAxes
