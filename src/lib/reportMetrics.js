import { dedupeActions } from './actionDedupe.js'
import { resolveLinkedInIdentity } from './linkedinIdentity.js'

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
  if (s != null) {
    // Phase 6R single scale (backend pillarFrom mirror): declared
    // maxScore wins; a low /100 score is never read as /25 points.
    const max = num(sbEntry.maxScore) ?? num(sbEntry.maxPoints) ?? num(sbEntry.max)
    if (max === 25) return clamp25(s)
    if (max === 100) return to25(s)
    const pct = num(sbEntry.percentage)
    if (pct != null && Math.abs(pct - s) <= 1 && Math.abs(pct - s * 4) > 1) return to25(s)
    return s <= 25 ? clamp25(s) : to25(s)
  }
  return to25(num(fallback100))
}


/** Phase 6R item 1: LinkedIn OFF/omitted — pillar excluded from the
 * denominator (partial /75, never /100 with a stale LinkedIn score). */
export function isLinkedinOmitted(reportData) {
  return Boolean(
    reportData?.linkedinSectionOmitted === true ||
    reportData?.linkedin_agent?.linkedinSectionOmitted === true ||
    reportData?.skipLinkedin === true ||
    reportData?.user_answers?.skipLinkedin === true ||
    reportData?.user_answers?.skipLinkedin === 'true' ||
    reportData?.answers?.skipLinkedin === true ||
    (reportData?.linkedin_agent?.dataAvailable === false &&
      reportData?.linkedin_agent?.unavailableReason === 'not_provided')
  )
}

export function resolveFourPillars(reportData) {
  const linkedinOmitted = isLinkedinOmitted(reportData)
  const cnPillars = reportData?.canonicalNumbers?.pillars
  if (cnPillars && typeof cnPillars === 'object') {
    const parts = [cnPillars.resume25, linkedinOmitted ? null : cnPillars.linkedin25, cnPillars.outbound25, cnPillars.interview25]
      .map((v) => (typeof v === 'number' && Number.isFinite(v) ? clamp25(v) : null))
    const measured = parts.filter((v) => v != null)
    const partialScore = measured.reduce((a, b) => a + b, 0)
    return {
      resume25: parts[0], linkedin25: parts[1], outbound25: parts[2], interview25: parts[3],
      overallScore: measured.length === 4 ? partialScore : null,
      partialScore, partialMax: measured.length * 25, measuredCount: measured.length,
    }
  }
  const sb = reportData?.score_breakdown || reportData?.gps_scores?.four_pillars || reportData?.four_pillars || {}
  // One LinkedIn score, any preserved shape (teaser may keep the score
  // while dataAvailable is stripped — section shows it, pillar must too).
  const liScore = resolveLinkedInIdentity(reportData, null).score
  const liAssessed = liScore != null
  const resume25 = pillarFrom(sb.resume, reportData?.resume_agent?.dashboard?.score)
  // LinkedIn pillar derives from the ONE LinkedIn score; not assessed = null, never 0 or a default.
  let linkedin25 = pillarFrom(sb.linkedin, liAssessed ? liScore : null)
  if (linkedinOmitted) linkedin25 = null
  else if (liAssessed) linkedin25 = to25(liScore)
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

/**
 * THE overall score shown anywhere (header pill, hero dial, chatbot,
 * WhatsApp text, PDF). 28 Dec live mismatch: header summed raw
 * gps_scores.four_pillars points (75) while the hero used
 * resolveFourPillars (69, LinkedIn pillar from the one LinkedIn score).
 * Every surface must read this — never gps_score / career_health_score /
 * a raw pillar sum / an invented default (72) again.
 * Returns { score, max, isPartial, measuredCount } or null when nothing
 * was measured (show "not assessed", never a guessed number).
 */
export function resolveOverallDisplay(reportData) {
  // 28 Dec canonical stamp pehle — header/body/resume ek hi number,
  // locked (teaser) aur unlocked dono mein wahi.
  const cn = reportData?.canonicalNumbers
  if (isLinkedinOmitted(reportData)) {
    const pillars = resolveFourPillars(reportData)
    if (pillars.measuredCount > 0 && pillars.partialMax > 0) {
      return { score: pillars.partialScore, max: pillars.partialMax, isPartial: true, measuredCount: pillars.measuredCount }
    }
    return null
  }
  if (cn && typeof cn === 'object') {
    // Phase 6R: displayed pillars must sum to the displayed overall.
    const fromPillars = resolveFourPillars(reportData)
    if (fromPillars.overallScore != null) {
      return { score: fromPillars.overallScore, max: 100, isPartial: false, measuredCount: 4 }
    }
    if (typeof cn.overallScore === 'number') {
      return { score: cn.overallScore, max: 100, isPartial: false, measuredCount: cn.measuredPillars ?? 4 }
    }
    if (typeof cn.partialScore === 'number' && typeof cn.partialMax === 'number' && cn.partialMax > 0) {
      return { score: cn.partialScore, max: cn.partialMax, isPartial: true, measuredCount: cn.measuredPillars ?? 0 }
    }
  }
  const pillars = resolveFourPillars(reportData)
  if (pillars.overallScore != null) {
    return { score: pillars.overallScore, max: 100, isPartial: false, measuredCount: pillars.measuredCount }
  }
  if (pillars.measuredCount > 0 && pillars.partialMax > 0) {
    return { score: pillars.partialScore, max: pillars.partialMax, isPartial: true, measuredCount: pillars.measuredCount }
  }
  return null
}

export const PHASES = [
  { id: 1, short: 'Resume -> Screen', label: 'Getting recruiter calls' },
  { id: 2, short: 'Screen -> Tech', label: 'Calls turning into technical rounds' },
  { id: 3, short: 'Tech -> Final', label: 'Technical rounds turning into finals' },
  { id: 4, short: 'Final -> Offer', label: 'Finals turning into offers' },
]
const STAGE_TO_PHASE = { application: 1, screening: 2, technical: 3, final: 4, offer: 4 }

export function resolveReportPhase(reportData) {
  // Round50: stage ['screening'] String() se asal stage ban ke fake
  // Phase 2 deta tha — sirf asal string stage.
  const stageRaw = reportData?.primary_bottleneck?.stage ||
    reportData?.diagnosis?.bottleneck?.stage ||
    reportData?.dynamic_diagnosis?.bottleneck?.stage || ''
  const stage = (typeof stageRaw === 'string' ? stageRaw : '').toLowerCase()
  let id = STAGE_TO_PHASE[stage] || null
  let source = id ? 'diagnosis' : null
  if (!id) {
    // Round46: phase.id 2.5 par PHASES[1.5] undefined -> report/PDF crash;
    // true->[1]/[3] fake phase. Sirf asal integer 1-4 (numeric string chalegi).
    const explicitRaw = reportData?.phase?.id ?? reportData?.bottleneckStageId ?? reportData?.funnel_stages?.bottleneckStageId
    const explicit = (typeof explicitRaw === 'number' || typeof explicitRaw === 'string')
      ? Number(explicitRaw) : NaN
    if (Number.isInteger(explicit) && explicit >= 1 && explicit <= 4) { id = explicit; source = 'phase' }
  }
  if (!id) {
    // Funnel shape only (no benchmark thresholds): latest stage reached
    // with zero conversion past it.
    const f = reportData?.funnel_stages || {}
    const a = reportData?.user_answers || reportData?.answers || {}
    // Round46: [5]/true funnel count fake phase bana raha tha.
    const count = (v) => {
      const n = typeof v === 'number' ? v
        : typeof v === 'string' ? Number(v.replace(/,/g, '')) : NaN
      return Number.isFinite(n) && n > 0 ? n : 0
    }
    const screens = count(f.recruiterScreens ?? a.recruiterScreens)
    const techs = count(f.technicalRounds ?? a.technicalRounds)
    const finals = count(f.finalRounds ?? a.finalRounds)
    id = finals > 0 ? 4 : techs > 0 ? 3 : screens > 0 ? 2 : 1
    source = 'funnel'
  }
  const phase = PHASES[id - 1]
  return { id, short: phase.short, label: phase.label, name: `Phase ${id}: ${phase.short}`, stage: stage || null, source }
}

/** Full vs teaser: explicit redaction wins; absence of one flag never
 *  turns a full report into a "preview" (critic veto 5). */
export function resolveReportUnlocked(reportData) {
  // Round74: unlocked:['true'] array flag absence-default se full
  // report unlock fake — garbage flag par fail-closed teaser honest.
  if (reportData && typeof reportData === 'object' &&
    ((reportData.reportUnlocked != null && typeof reportData.reportUnlocked !== 'boolean') ||
     (reportData.unlocked != null && typeof reportData.unlocked !== 'boolean'))) return false
  if (reportData?.__teaserRedacted) return false
  if (reportData?.reportUnlocked === true || reportData?.unlocked === true) return true
  if (reportData?.reportUnlocked === false || reportData?.isTeaser === true) return false
  const locked = JSON.stringify(reportData?.dynamic_action_plan || reportData?.action_plan || {}).includes('"locked":true')
  return !locked
}

const JOINED = [
  [/\bhandson\b/g, 'hands-on'], [/\bhands-on\b/gi, 'hands-on'], [/supplychain/gi, 'supply chain'], [/demandforecast/gi, 'demand forecast'],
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
  // Round50: object/true/array text "[object Object]"/"true" report/PDF mein.
  let out = typeof text === 'string' ? text : ''.replace(/[\u2010-\u2015]/g, '-').replace(/\*\s*([^*]+?)\s*\*/g, '$1').replace(/\*/g, '')
  // Round38 mirror of backend candidateText: camel split first so
  // dataDrivenDashboards does not become "data-drivenDashboards";
  // capitalized Handson (surname) is not repaired.
  out = out.replace(/\b[a-z]+(?:[A-Z][a-z]+){2,}\b/g, (m) => m.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase())
  for (const [re, rep] of JOINED) out = out.replace(re, rep)
  return out
}

export function ensureOpenToWork(headline) {
  // 28 Dec tooti headline guard (backend repairHeadlineText mirror):
  // complete segments, dangling "and/with/for" hatao, cap par
  // word-boundary cut, "Open to Work" exact hamesha.
  const OTW = 'Open to Work'
  const DANGLING = /\s+(?:and|or|with|for|to|the|a|an|in|on|of|by|using|via|through|across|including|&|\+)$/i
  const repairSeg = (seg) => {
    let x = String(seg || '').replace(/\s+/g, ' ').trim()
      .replace(/^[\s|•·,;:–—-]+/, '').replace(/[\s,;:–—-]+$/, '').trim()
    const open = (x.match(/\(/g) || []).length
    const close = (x.match(/\)/g) || []).length
    if (open > close) x = x.slice(0, x.lastIndexOf('(')).replace(/[\s,;:–—-]+$/, '').trim()
    let prev = ''
    while (x && x !== prev) { prev = x; x = x.replace(DANGLING, '').replace(/[\s,;:–—-]+$/, '').trim() }
    return x
  }
  let text = repairJoinedWords(typeof headline === 'string' ? headline : '')
    .replace(/\b(?:not|never|no longer)\s+#?open[\s-]*to[\s-]*work\b/gi, '')
    .replace(/\b(?:not|never|no longer)\s+open for work\b/gi, '')
    .replace(/#?\bopen[\s-]*to[\s-]*work\b/gi, OTW)
    .replace(/\bopen for work\b/gi, OTW)
    .replace(/\s+/g, ' ').trim()
  let segments = text.split(/\s*[|•·]\s*/).map(repairSeg).filter(Boolean)
  segments = segments.flatMap((seg) => {
    if (!/\bOpen to Work\b/.test(seg) || seg === OTW) return [seg]
    const rest = repairSeg(seg.replace(/\bOpen to Work\b/g, ''))
    return rest ? [rest, OTW] : [OTW]
  }).filter(Boolean)
  if (!segments.includes(OTW)) segments.push(OTW)
  while (segments.join(' | ').length > 220 && segments.length > 2) {
    let dropIdx = segments.length - 1
    if (segments[dropIdx] === OTW) dropIdx -= 1
    if (dropIdx <= 0) break
    segments.splice(dropIdx, 1)
  }
  let out = segments.join(' | ')
  if (out.length > 220) {
    const suffix = ` | ${OTW}`
    const head = segments.filter((seg) => seg !== OTW).join(' | ')
    const room = Math.max(0, 220 - suffix.length)
    const cut = repairSeg(head.slice(0, room).replace(/\s+\S*$/, '')) || repairSeg(head.slice(0, room))
    out = cut ? `${cut}${suffix}` : OTW
  }
  return out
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
  const honestRaw = raw.filter(Boolean).filter((i)=>{const t=typeof i==='string'?i:[i?.title,i?.action,i?.whatToDo].filter((v)=>typeof v==='string').join(' '); return !/quantify (top|your|experience)|exact percentages or dollar|saved \$|dollar figures|find or estimate/i.test(t)})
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
      // Round50: object title/action/reason React mein [object Object]/crash.
      const str50 = (v) => (typeof v === 'string' && v.trim() ? v : '')
      const title = str50(item.title) || str50(item.name) || str50(item.headline) || 'Strategic Priority'
      const action = str50(item.action) || str50(item.action?.description) || str50(item.action?.text)
        || str50(item.whatToDo) || str50(item.recommendation)
      const reason = str50(item.reason) || str50(item.why) || str50(item.whyItMatters) || str50(item.diagnosis)
        || 'High-impact priority from your career assessment.'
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
  const safeReport = reportData && typeof reportData === 'object' ? reportData : {}
  const pillars = resolveFourPillars(safeReport)
  const grades = safeReport?.resume_agent?.dashboard?.grades && typeof safeReport.resume_agent.dashboard.grades === 'object'
    ? safeReport.resume_agent.dashboard.grades
    : {}
  const raw = (typeof safeReport?.career_health_score === 'object' && safeReport.career_health_score)
    || (typeof safeReport?.heroScore === 'object' && safeReport.heroScore)
    || {}
  const ka = (safeReport?.keywordAlignment && typeof safeReport.keywordAlignment === 'object' ? safeReport.keywordAlignment : null)
    || (safeReport?.keyword_alignment && typeof safeReport.keyword_alignment === 'object' ? safeReport.keyword_alignment : null)
    || (safeReport?.resume_agent?.keywordAlignment && typeof safeReport.resume_agent.keywordAlignment === 'object' ? safeReport.resume_agent.keywordAlignment : null)
    || (safeReport?.resume_agent?.dashboard?.keywordAlignment && typeof safeReport.resume_agent.dashboard.keywordAlignment === 'object' ? safeReport.resume_agent.dashboard.keywordAlignment : null)
    || {}
  const quant = safeReport?.resume_agent?.dashboard?.quantification && typeof safeReport.resume_agent.dashboard.quantification === 'object'
    ? safeReport.resume_agent.dashboard.quantification
    : {}
  const matchedExp = Array.isArray(ka.matchedInExperience) ? ka.matchedInExperience : []
  const missingResume = Array.isArray(ka.missingFromResume) ? ka.missingFromResume : []
  const kaTotal = matchedExp.length + missingResume.length
  const pct = (v25) => (v25 == null ? null : Math.round((v25 / 25) * 100))
  const liScore = isLinkedinOmitted(safeReport) ? null : resolveLinkedInIdentity(safeReport, null)?.score ?? null
  const defs = [
    { key: 'impact', subject: 'Resume proof', label: 'Resume proof (numbers in bullets)', current: num(grades.impact?.score) ?? num(raw.impactAndMetrics) ?? (num(quant.totalBullets) > 0 ? Math.round((num(quant.quantifiedBullets) ?? 0) / quant.totalBullets * 100) : null), desc: 'How many bullets show a measurable result' },
    { key: 'ats', subject: 'Readability', label: 'Resume readability for software', current: num(grades.ats_readability?.score) ?? num(raw.atsCompatibility) ?? pct(pillars.resume25), desc: 'Layout and headings a parser can read' },
    { key: 'market', subject: 'Keyword match', label: 'Job keyword match', current: num(ka.pct) ?? num(ka.marketMatchPct) ?? num(ka.matchPercent) ?? num(raw.marketAlignment) ?? (matchedExp.length > 0 && kaTotal > 0 ? Math.round((matchedExp.length / kaTotal) * 100) : null), desc: 'Skills real job posts ask for, proven in your bullets' },
    { key: 'positioning', subject: 'LinkedIn', label: 'LinkedIn visibility', current: liScore, desc: 'The one LinkedIn score, same as the LinkedIn section' },
    { key: 'outbound', subject: 'Applications', label: 'Applications & referrals', current: pct(pillars.outbound25), desc: 'Same value as the Applications part of your overall score' },
    { key: 'interview', subject: 'Interviews', label: 'Interview conversion', current: pct(pillars.interview25), desc: 'Same value as the Interviews part of your overall score' },
  ]
  const axes = defs.map((d) => ({ ...d, current: d.current == null ? null : Math.max(0, Math.min(100, Math.round(d.current))), fullMark: 100 }))
  return { axes, measuredAxes: axes.filter((a) => a.current != null), overallScore: pillars.overallScore, partialScore: pillars.partialScore, partialMax: pillars.partialMax, pillars }
}

export default getCareerHealthAxes

/** Skill chips dedupe — case/punctuation-insensitive, pehli form bachi. */
export function dedupeSkillChips(list) {
  const seen = new Set()
  const out = []
  for (const item of Array.isArray(list) ? list : []) {
    const raw = typeof item === 'string' ? item : (item?.name || item?.skill || item?.keyword || '')
    const key = String(raw).toLowerCase().replace(/[^a-z0-9+#]/g, '')
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push(typeof item === 'string' ? item.trim() : item)
  }
  return out
}

/** ONE funnel source (web + PDF + admin preview): candidate ke diye
 * numbers hi sach hain. Band choice estimate hai — exact jhooth nahi,
 * applicationsIsEstimate saath chalega taaki har surface "About" bole. */
const funnelCount = (v) => {
  if (v === null || v === undefined || v === '') return null
  if (typeof v === 'string') {
    const t = v.trim().toLowerCase()
    if (!t || t === 'unknown' || t === "i don't know" || t === 'i do not know' || t === 'not sure' || t === 'n/a') {
      return null
    }
    if (/^\d[\d,]*$/.test(t)) return Math.max(0, Math.round(Number(t.replace(/,/g, ''))))
    return null
  }
  if (typeof v === 'number' && Number.isFinite(v)) return Math.max(0, Math.round(v))
  return null
}
// Phase 6S item 7: unknown / "I do not know" funnel stages MUST stay null, NEVER coerce to 0.
const firstCount = (...vals) => { for (const v of vals) { const n = funnelCount(v); if (n != null) return n } return null }
export function resolveReportFunnel(reportData, formData = null) {
  const answers = reportData?.user_answers || reportData?.answers || formData || {}
  const f90 = (answers.funnel90d && typeof answers.funnel90d === 'object') ? answers.funnel90d : {}
  const stages = reportData?.funnel_stages || {}
  const diag = reportData?.funnel_diagnosis || reportData?.funnelDiagnosis || {}
  const cn = reportData?.canonicalNumbers?.funnel
  if (cn && typeof cn === 'object') {
    return { applications90d: firstCount(cn.applications90d), recruiterScreens: firstCount(cn.recruiterScreens),
      assessments: firstCount(cn.assessments), aiInterviews: firstCount(cn.aiInterviews),
      technicalRounds: firstCount(cn.technicalRounds), finalRounds: firstCount(cn.finalRounds),
      offers: firstCount(cn.offers), applicationsIsEstimate: cn.applicationsIsEstimate === true }
  }
  const apps30d = funnelCount(answers.apps30d)
  const appsWeek = funnelCount(answers.appsWeek)
  const applications90d = firstCount(diag.totalApps90d, stages.applications90d, f90.applications90d,
    answers.applications90d, answers.totalApps90d,
    apps30d != null ? apps30d * 3 : null, appsWeek != null ? Math.round(appsWeek * 13) : null,
    stages.applications_count)
  return {
    applications90d,
    recruiterScreens: firstCount(diag.calls90d, stages.recruiterScreens, stages.recruiter_calls_count, f90.recruiterScreens, f90.screens, answers.recruiterScreens, answers.calls90d, answers.interviews, answers.humanScreen),
    assessments: firstCount(stages.assessments, f90.assessments, answers.assessments, answers.oas, answers.oa),
    aiInterviews: firstCount(stages.aiInterviews, f90.aiInterviews, answers.aiInterviews),
    technicalRounds: firstCount(diag.techRounds90d, stages.technicalRounds, f90.technicalRounds, f90.technicals, f90.techs, answers.technicalRounds, answers.technical),
    finalRounds: firstCount(diag.finalRounds90d, stages.finalRounds, f90.finalRounds, f90.finals, answers.finalRounds, answers.finals),
    offers: firstCount(diag.offers90d, stages.offers, f90.offers, answers.offers),
    applicationsIsEstimate: f90.applications90dIsEstimate === true || answers.applications90dIsEstimate === true || stages.applications90dIsEstimate === true,
  }
}

/** ONE bullet-rewrite source (web + PDF): PDF chhah lists jodta tha,
 * web sirf audit+allBulletRewrites — isiliye kuch rewrites web par
 * gayab, PDF mein maujood. Ab dono yahi merged list padhenge: audit
 * ke verdict/flags bachein, writer text jahan bhi ho wahan se aaye,
 * audit se bahar ke pointer bhi na khoyein. Locked item locked hi. */
const bulletOriginalOf = (b) => (typeof (b?.original || b?.originalText || b?.text || b?.bullet) === 'string'
  ? (b.original || b.originalText || b.text || b.bullet).trim() : '')
const bulletRewriteOf = (b) => {
  // Verify6 shipped-text truth (mirror of backend
  // resolveShippedRewriteText): when aliases diverge, the alias
  // carrying the declared woven keywords wins over a stale alias.
  const aliases = [b?.proposedRewrite, b?.rewrittenText, b?.readyToUseRewrite,
    b?.rewritten, b?.rewrite, b?.improved, b?.suggestedRewrite,
    b?.correctedText, b?.rewrittenBullet, b?.tailoredBullet, b?.upgrade]
    .filter((v) => typeof v === 'string' && v.trim()).map((v) => v.trim())
  if (!aliases.length) return ''
  const declared = [...(Array.isArray(b?.addedKeywords) ? b.addedKeywords : []),
    ...(Array.isArray(b?.wovenMissingSkills) ? b.wovenMissingSkills : [])]
    .filter((k) => typeof k === 'string' && k.trim())
  if (!declared.length) return aliases[0]
  let best = aliases[0]; let bestScore = -1
  for (const t of aliases) {
    const score = declared.filter((k) => t.toLowerCase().includes(k.toLowerCase())).length
    if (score > bestScore) { best = t; bestScore = score }
  }
  return best
}
export function bulletRewriteSources(reportData) {
  const shipped = reportData?.shippedReport?.bullets || reportData?.resume_agent?.shippedResume?.bullets
  if (Array.isArray(shipped) && shipped.length > 0) return [shipped]
  const ra = reportData?.resume_agent || {}
  const dash = ra.dashboard || reportData?.dashboard || {}
  return [
    ra.allBulletRewrites, ra.fullBulletRewrites, reportData?.allBulletRewrites, reportData?.fullBulletRewrites,
    ra.bulletUpgrades, ra.bulletRewrites, ra.bulletSuggestions,
    reportData?.bulletRewrites, reportData?.bullet_rewrites, reportData?.resume_rewrites,
    dash.bulletAudit, ra.bulletAudit, reportData?.bulletAudit,
  ].filter((a) => Array.isArray(a) && a.length)
}
export function resolveBulletRewrites(reportData) {
  // Decision #3 single source of truth: when canonical shippedResume/shippedReport
  // bullets exist, return them directly without merging legacy audit aliases.
  const canonicalBullets = reportData?.shippedReport?.bullets || reportData?.resume_agent?.shippedResume?.bullets
  if (Array.isArray(canonicalBullets) && canonicalBullets.length > 0) {
    return canonicalBullets.map((b) => {
      const rw = bulletRewriteOf(b)
      return {
        ...b,
        original: bulletOriginalOf(b),
        rewrite: rw,
        rewritten: rw,
        rewrittenText: rw,
        proposedRewrite: rw,
      }
    })
  }
  const ra = reportData?.resume_agent || {}
  const dash = ra.dashboard || reportData?.dashboard || {}
  const audit = (Array.isArray(dash.bulletAudit) && dash.bulletAudit.length) ? dash.bulletAudit
    : (Array.isArray(ra.bulletAudit) && ra.bulletAudit.length) ? ra.bulletAudit : []
  const norm = (s) => s.toLowerCase().replace(/\s+/g, ' ')
  const writerById = new Map(); const writerByOrig = new Map(); const extras = []
  for (const list of bulletRewriteSources(reportData)) {
    for (const b of list) {
      if (!b || typeof b !== 'object' || b.locked) continue
      const text = bulletRewriteOf(b); const orig = bulletOriginalOf(b)
      if (b.bulletId && text && !writerById.has(String(b.bulletId))) writerById.set(String(b.bulletId), b)
      if (orig && text && !writerByOrig.has(norm(orig))) writerByOrig.set(norm(orig), b)
      if (orig) extras.push(b)
    }
  }
  const seenOrig = new Set(); const seenId = new Set()
  const stamp = (item, match) => {
    const declared = [...(Array.isArray(match?.addedKeywords) ? match.addedKeywords : []),
      ...(Array.isArray(item?.addedKeywords) ? item.addedKeywords : [])]
    const candidates = [bulletRewriteOf(match), bulletRewriteOf(item)].filter(Boolean)
    let text = candidates[0] || ''
    if (declared.length && candidates.length > 1) {
      let bestScore = -1
      for (const t of candidates) {
        const score = declared.filter((k) => t.toLowerCase().includes(String(k).toLowerCase())).length
        if (score > bestScore) { text = t; bestScore = score }
      }
    }
    if (!text) return item
    return { ...item, rewrite: text, rewritten: text, rewrittenText: text, proposedRewrite: text,
      readyToUseRewrite: text, improved: text, suggestedRewrite: text, correctedText: text,
      addedMetrics: (Array.isArray(match?.addedMetrics) && match.addedMetrics.length) ? match.addedMetrics : (item.addedMetrics || []),
      addedKeywords: (Array.isArray(match?.addedKeywords) && match.addedKeywords.length) ? match.addedKeywords : (item.addedKeywords || []) }
  }
  const out = []
  for (const item of audit) {
    if (!item || typeof item !== 'object') continue
    if (item.locked) { out.push(item); continue }
    const match = writerById.get(String(item.bulletId || '')) || writerByOrig.get(norm(bulletOriginalOf(item)))
    out.push(stamp(item, match))
    if (item.bulletId) seenId.add(String(item.bulletId))
    if (bulletOriginalOf(item)) seenOrig.add(norm(bulletOriginalOf(item)))
  }
  for (const b of extras) {
    const orig = bulletOriginalOf(b)
    if ((b.bulletId && seenId.has(String(b.bulletId))) || seenOrig.has(norm(orig))) continue
    if (b.bulletId) seenId.add(String(b.bulletId))
    seenOrig.add(norm(orig))
    out.push(stamp({ ...b, original: orig }, b))
  }
  return out
}

/** Phase 6R item 2 — ONE identity on web/PDF: questionnaire-entered
 * yoe/location/current-vs-target beat resume inference; the two
 * roles never fall back into each other; phoneSkipped = no phone. */
export function resolveCanonicalIdentity(reportData) {
  const ua = reportData?.user_answers || reportData?.answers || reportData?.formData || {}
  const ci = reportData?.canonicalIdentity || {}
  const cs = reportData?.resume_agent?.candidateSnapshot || {}
  const rj = reportData?.resume_json || {}
  const cand = rj.candidate || {}
  const txt = (v) => (typeof v === 'string' && v.trim() ? v.trim() : '')
  const first = (...vals) => { for (const v of vals) { const t = txt(v); if (t) return t } return null }
  const years = (v) => {
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 60) return v
    if (typeof v === 'string') {
      const m = v.trim().match(/^(\d+(?:\.\d+)?)\s*(?:\+?\s*(?:yrs?|years?))?$/i)
      if (m) return Number(m[1])
    }
    return null
  }
  const firstYears = (...vals) => { for (const v of vals) { const n = years(v); if (n != null) return n } return null }
  const phoneSkipped = ua.phoneSkipped === true || ci.phoneSkipped === true ||
    (Object.prototype.hasOwnProperty.call(ua, 'phone') && !txt(ua.phone))
  return {
    name: first(ua.name, ua.fullName, ci.name, cand.name, cs.name),
    currentRole: first(ua.currentRole, ci.currentRole, cand.currentRole, cand.role,
      rj.experiences?.[0]?.role, rj.experience?.[0]?.role, cs.currentRole),
    targetGoal: first(ua.targetRole, ua.targetGoal, ci.targetGoal, reportData?.target_role,
      reportData?.targetRole, cs.targetRole, cand.targetRole, rj.target_role),
    location: first(ua.location, ci.location, cs.location, cand.location, rj.contact?.location, rj.location),
    yearsOfExperience: firstYears(ua.yoe, ua.experienceYears, ua.yearsOfExperience, ua.experience,
      ci.yearsOfExperience, cs.yearsOfExperience, cs.yearsExperience,
      rj.totalExperienceYears, reportData?.experience_years),
    phone: phoneSkipped ? '' : (first(ua.phone, ci.phone, cand.phone) || ''),
    phoneSkipped,
  }
}

/** Phase 6S item 4: ONE canonical bullet metrics computation derived from
 * the active bullet array so checklist, X-Ray, and Brevity average words
 * can never disagree. */
export function computeCanonicalBulletMetrics(bullets = []) {
  const list = Array.isArray(bullets) ? bullets : []
  let total = 0
  let helpingCount = 0
  let hurtingCount = 0
  let newAddedCount = 0
  let wordSum = 0
  let wordMeasured = 0

  for (const b of list) {
    if (!b || typeof b !== 'object') continue
    total += 1
    if (b.isNewAdded) newAddedCount += 1
    const v = String(b.verdict || b.status || '').toLowerCase().trim()
    const isHelping = v === 'helping' || v === 'pass' || v === 'strong'
    if (isHelping) helpingCount += 1
    else hurtingCount += 1

    const text =
      (typeof b.proposedRewrite === 'string' && b.proposedRewrite.trim()) ||
      (typeof b.rewrittenText === 'string' && b.rewrittenText.trim()) ||
      (typeof b.rewritten === 'string' && b.rewritten.trim()) ||
      (typeof b.rewrite === 'string' && b.rewrite.trim()) ||
      (typeof b.original === 'string' && b.original.trim()) ||
      (typeof b.originalText === 'string' && b.originalText.trim()) ||
      (typeof b.text === 'string' && b.text.trim()) ||
      ''
    if (text) {
      const wc = text.split(/\s+/).filter(Boolean).length
      if (wc > 0) {
        wordSum += wc
        wordMeasured += 1
      }
    }
  }

  return {
    total,
    helpingCount,
    hurtingCount,
    newAddedCount,
    avgWordCount: wordMeasured > 0 ? Math.round((wordSum / wordMeasured) * 10) / 10 : null,
  }
}
