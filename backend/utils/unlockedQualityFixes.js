/**
 * Unlocked-report quality fixes (28 Dec 2026 live, Alekya).
 *
 * 1. Bullet rewrites gayab: FE resume section dashboard.bulletAudit
 *    pehle padhta hai; scorecard wahan rewrite null kar deta tha
 *    (strong/near-identical bullets) jabki writer text
 *    allBulletRewrites.proposedRewrite mein maujood tha. Yahan audit
 *    ko full list se sync karte hain — har pointer ka rewrite dikhega.
 * 2. Numbers contradiction: header/body/resume/STAR/quantified alag
 *    sources se aate the. Ek canonicalNumbers stamp — overall/pillars
 *    ek hi math se, bullet counts ek hi final list ke originals se.
 *    Locked (teaser) aur unlocked dono wahi stamp padhenge.
 * 5. Skills duplicate: wall/chips case-insensitive dedupe.
 * 6. Contractor framing: evidence bina candidate ko contractor/vendor
 *    frame nahi karenge.
 * 7. Garbled fragment: 90-day pathway mein toota fragment
 *    ("safely: If the line is still...") sanitizer se saaf.
 *
 * USP protected: suggested metrics, skills wall ke unique terms aur
 * JD coverage yahan kahin kam nahi hote — sirf sync/dedupe/guard.
 */
import { computeStarMethodAudit } from '../agents/resume/signals/precomputedSignals.js'
import { dedupeSkillList, dedupeCategorizedSkills } from '../services/skillCasing.js'

const str = (v) => (typeof v === 'string' ? v : '')
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const normText = (s) => str(s).trim().toLowerCase().replace(/\s+/g, ' ')
const clamp25 = (v) => Math.max(0, Math.min(25, Math.round(v)))
const to25 = (v100) => (v100 == null ? null : clamp25((v100 / 100) * 25))

// ── 1. Bullet rewrite sync ──────────────────────────────────────────
const rewriteTextOf = (b) => {
  const v = b?.proposedRewrite || b?.rewrittenText || b?.readyToUseRewrite ||
    b?.rewritten || b?.rewrite || b?.improved || b?.suggestedRewrite || ''
  return typeof v === 'string' ? v.trim() : ''
}
const originalTextOf = (b) => str(b?.original) || str(b?.originalText) || str(b?.text)

/**
 * Audit list mein full-list ke writer rewrites bharo (id, phir original
 * text match; duplicate original par FIFO queue). Audit ke apne
 * verdict/flags nahi badalte — sirf rewrite fields sync hote hain.
 */
export function mergeRewritesIntoAudit(auditIn, fullIn) {
  const audit = Array.isArray(auditIn) ? auditIn : []
  const full = Array.isArray(fullIn) ? fullIn : []
  if (!audit.length || !full.length) return audit
  const byId = new Map()
  const byOriginal = new Map()
  const pushQ = (map, k, v) => { if (!map.has(k)) map.set(k, []); map.get(k).push(v) }
  for (const b of full) {
    if (b?.bulletId) pushQ(byId, String(b.bulletId), b)
    const o = normText(originalTextOf(b))
    if (o) pushQ(byOriginal, o, b)
  }
  const consumed = new Set()
  const take = (map, k) => {
    const q = k ? map.get(k) : null
    while (q && q.length && consumed.has(q[0])) q.shift()
    return q && q.length ? q.shift() : null
  }
  return audit.map((item) => {
    if (!item || typeof item !== 'object' || item.locked) return item
    const match = take(byId, item.bulletId ? String(item.bulletId) : null) ||
      take(byOriginal, normText(originalTextOf(item)))
    if (match) consumed.add(match)
    const writerText = rewriteTextOf(match)
    const ownText = rewriteTextOf(item)
    const finalText = writerText || ownText
    if (!finalText) return item
    return {
      ...item,
      rewrite: finalText,
      rewritten: finalText,
      improved: finalText,
      rewrittenText: finalText,
      readyToUseRewrite: finalText,
      proposedRewrite: finalText,
      addedMetrics: Array.isArray(match?.addedMetrics) && match.addedMetrics.length
        ? match.addedMetrics : (Array.isArray(item.addedMetrics) ? item.addedMetrics : []),
      addedKeywords: Array.isArray(match?.addedKeywords) && match.addedKeywords.length
        ? match.addedKeywords : (Array.isArray(item.addedKeywords) ? item.addedKeywords : []),
    }
  })
}

// ── 2. Canonical numbers ────────────────────────────────────────────
function pillarFrom(sbEntry, fallback100) {
  if (!sbEntry || typeof sbEntry !== 'object') return to25(num(fallback100))
  if (sbEntry.assessed === false || sbEntry.score === null) return null
  const pts = num(sbEntry.points)
  if (pts != null) return clamp25(pts)
  const s = num(sbEntry.score)
  if (s != null) return s <= 25 ? clamp25(s) : to25(s)
  return to25(num(fallback100))
}

/** Final bullet list: full list pehle, warna audit, warna showcase. */
export function finalBulletList(report) {
  // 28 Dec PDF-vs-web: PDF chhah lists jodta tha, backend/web sirf
  // allBulletRewrites — kuch rewrites web par gayab the. Ab SAARI
  // lists ek merged list: audit verdict bache, writer text jahan ho
  // wahan se, audit se bahar ka pointer bhi na khoye.
  const ra = report?.resume_agent || {}
  const lists = [
    report?.allBulletRewrites, report?.fullBulletRewrites,
    ra.allBulletRewrites, ra.fullBulletRewrites,
    ra.bulletUpgrades, ra.bulletRewrites, ra.bulletSuggestions,
    report?.bulletRewrites, report?.bullet_rewrites, report?.resume_rewrites,
    ra.dashboard?.bulletAudit, ra.bulletAudit, report?.dashboard?.bulletAudit, report?.bulletAudit,
  ].filter((a) => Array.isArray(a) && a.length)
  const byKey = new Map()
  for (const list of lists) {
    for (const b of list) {
      if (!b || typeof b !== 'object' || b.locked || !originalTextOf(b)) continue
      const key = b.bulletId ? `id:${b.bulletId}` : `orig:${normText(originalTextOf(b))}`
      const prev = byKey.get(key) || byKey.get(`orig:${normText(originalTextOf(b))}`)
      if (!prev) { byKey.set(key, { ...b }); continue }
      const text = rewriteTextOf(prev) || rewriteTextOf(b)
      const merged = { ...b, ...prev }
      if (text) Object.assign(merged, { rewrite: text, rewritten: text, rewrittenText: text,
        proposedRewrite: text, readyToUseRewrite: text, improved: text })
      if (!Array.isArray(merged.addedMetrics) || !merged.addedMetrics.length) merged.addedMetrics = b.addedMetrics || []
      if (!Array.isArray(merged.addedKeywords) || !merged.addedKeywords.length) merged.addedKeywords = b.addedKeywords || []
      byKey.set(key, merged)
    }
  }
  // id-key aur orig-key duplicate ek hi pointer ho sakte hain — orig se dedupe.
  const seen = new Set(); const out = []
  for (const b of byKey.values()) {
    const o = normText(originalTextOf(b))
    if (seen.has(o)) continue
    seen.add(o); out.push(b)
  }
  return out
}

/** ONE funnel stamp: web/PDF/admin candidate ke diye numbers hi
 * padhein; band estimate "About" ke saath, exact kabhi nahi. */
export function computeCanonicalFunnel(report) {
  const answers = report?.user_answers || report?.answers || {}
  const f90 = (answers.funnel90d && typeof answers.funnel90d === 'object') ? answers.funnel90d : {}
  const stages = report?.funnel_stages || {}
  const diag = report?.funnel_diagnosis || report?.funnelDiagnosis || {}
  const count = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.round(v)) : null)
  const first = (...vals) => { for (const v of vals) { const n = count(v); if (n != null) return n } return 0 }
  const apps30d = count(answers.apps30d); const appsWeek = count(answers.appsWeek)
  return {
    applications90d: first(diag.totalApps90d, stages.applications90d, f90.applications90d,
      answers.applications90d, answers.totalApps90d,
      apps30d != null ? apps30d * 3 : null, appsWeek != null ? Math.round(appsWeek * 13) : null,
      stages.applications_count),
    recruiterScreens: first(diag.calls90d, stages.recruiterScreens, stages.recruiter_calls_count,
      f90.recruiterScreens, f90.screens, answers.recruiterScreens, answers.calls90d, answers.interviews, answers.humanScreen),
    assessments: first(stages.assessments, f90.assessments, answers.assessments, answers.oas, answers.oa),
    aiInterviews: first(stages.aiInterviews, f90.aiInterviews, answers.aiInterviews),
    technicalRounds: first(diag.techRounds90d, stages.technicalRounds, f90.technicalRounds, f90.technicals, f90.techs, answers.technicalRounds, answers.technical),
    finalRounds: first(diag.finalRounds90d, stages.finalRounds, f90.finalRounds, f90.finals, answers.finalRounds, answers.finals),
    offers: first(diag.offers90d, stages.offers, f90.offers, answers.offers),
    applicationsIsEstimate: f90.applications90dIsEstimate === true ||
      answers.applications90dIsEstimate === true || stages.applications90dIsEstimate === true,
  }
}

const QUANTIFIED_RE = /(?:\d+(?:\.\d+)?\s?%|\$\s?\d|\b\d+(?:\.\d+)?\s?(?:x|times|ms|seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|users?|clients?|customers?|requests?|rows?|records?|reports?|dashboards?|tickets?|gb|tb|mb|k|m|b)\b|\b\d{1,3}(?:,\d{3})+\b|\b\d+\+\b)/i
export function isQuantifiedOriginal(bullet) {
  if (bullet?.hasQuantifier === true || bullet?.isQuantified === true) return true
  return QUANTIFIED_RE.test(originalTextOf(bullet))
}

/**
 * Ek hi source: overall = chaar pillars ka sum (sab measured hon tab),
 * resumeScore = dashboard score (resume25 ka % nahi — wahi 68 vs 69
 * wala confusion tha), bullet counts final list ke ORIGINALS se
 * (rewrite text se nahi, warna locked/unlocked badal jaate hain).
 */
export function computeCanonicalNumbers(report) {
  const sb = report?.score_breakdown || report?.gps_scores?.four_pillars || report?.four_pillars || {}
  const resumeScore = num(report?.resume_agent?.dashboard?.score)
  const linkedinScore = report?.linkedin_agent?.dataAvailable === false
    ? null : num(report?.linkedin_agent?.score)
  const resume25 = pillarFrom(sb.resume, resumeScore)
  let linkedin25 = pillarFrom(sb.linkedin, linkedinScore)
  if (linkedinScore != null) linkedin25 = to25(linkedinScore)
  else if (report?.linkedin_agent?.dataAvailable === false) linkedin25 = null
  const outbound25 = pillarFrom(sb.outbound || sb.outreach, report?.scores?.outreach?.score)
  const interview25 = pillarFrom(sb.interview || sb.interviews, report?.scores?.interview?.score)
  const pillars = { resume25, linkedin25, outbound25, interview25 }
  const measured = Object.values(pillars).filter((v) => v != null)
  const partialScore = measured.reduce((a, b) => a + b, 0)
  const overallScore = measured.length === 4 ? partialScore : null

  const bullets = finalBulletList(report)
  const star = computeStarMethodAudit(
    bullets.map((b) => ({ text: originalTextOf(b), section: b.section, id: b.bulletId })))
  const quantified = bullets.filter(isQuantifiedOriginal).length
  const helping = bullets.filter((b) => b.verdict === 'helping').length
  const hurting = bullets.filter((b) => b.verdict === 'hurting').length

  return {
    overallScore,
    partialScore: measured.length ? partialScore : null,
    partialMax: measured.length ? measured.length * 25 : null,
    measuredPillars: measured.length,
    pillars,
    resumeScore,
    linkedinScore,
    funnel: computeCanonicalFunnel(report),
    bullets: {
      total: bullets.length,
      quantified,
      unquantified: Math.max(0, bullets.length - quantified),
      quantifiedPct: bullets.length ? Math.round((quantified / bullets.length) * 100) : null,
      starCompliant: star.compliantCount,
      starNeedsWork: star.nonStarCount,
      starTotal: star.totalBullets,
      helping,
      hurting,
    },
  }
}

// ── 6. Contractor framing guard ─────────────────────────────────────
const CONTRACTOR_EVIDENCE_RE = /\b(?:contractor|contract role|contract position|contract assignment|freelanc\w*|c2c|corp[\s-]?to[\s-]?corp|w2 contract|staffing (?:agency|vendor|firm|company)|placement agency|bench marketing|consultancy sends|agency sends)\b/i
export function hasContractorEvidence(...texts) {
  return texts.some((t) => typeof t === 'string' && CONTRACTOR_EVIDENCE_RE.test(t))
}
/**
 * Evidence na ho to contractor/vendor framing candidate copy se hatao.
 * Asal kaam/numbers nahi badalte — sirf employment-type ka jhootha label.
 */
export function sanitizeContractorFraming(text, evidence) {
  if (typeof text !== 'string' || !text || evidence) return text
  return text
    .replace(/\bVendor\s*\/\s*Client Framing Alignment\b/gi, 'Employer Name Alignment')
    .replace(/\bStaffing Vendor\s*\/\s*End Client\b/gi, 'Employer Name')
    .replace(/\bstaffing vendor vs\.?\s*end[-\s]client representations?\b/gi, 'employer name representations')
    .replace(/\bconsistent Vendor\s*\/\s*Client framing\b/gi, 'consistent employer-name framing')
    .replace(/\s*[—–-]\s*Client:\s*/g, ' / ')
    .replace(/\bas a contractor\b/gi, 'in this role')
    .replace(/\byour contractor (role|position|work|framing)\b/gi, 'your $1')
    .replace(/\bcontractor framing\b/gi, 'role framing')
    .replace(/\bthe contractor\b/gi, 'you')
    .replace(/\bcontractor\b/gi, 'professional')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

// ── 7. Garbled fragment guard ───────────────────────────────────────
const DANGLING_END_RE = /\b(?:and|or|but|with|for|to|the|a|an|in|on|of|by|if|when|while|because|so|then|still|is|are|was|were|be|been|being|that|which|who|into|from|at|as)\s*[.!?…]*$/i
export function isGarbledFragment(text) {
  const t = str(text).trim()
  if (!t) return true
  if (/^[a-z][a-z\s]{0,24}:\s+[A-Z]/.test(t)) return true // "safely: If the line..."
  if (/…$|\.\.\.$/.test(t)) return true
  if (DANGLING_END_RE.test(t)) return true
  if (/^if\b/i.test(t) && !/,/.test(t)) return true // aadha conditional, main clause gayab
  const open = (t.match(/\(/g) || []).length
  const close = (t.match(/\)/g) || []).length
  if (open !== close) return true
  if ((t.match(/"/g) || []).length % 2 === 1) return true
  return false
}
/**
 * Fragment repair: leading "safely:" jaisa splice prefix girao, tooti
 * tail last complete sentence par kaato. Repair na ho to fallback.
 */
export function sanitizeActionText(text, fallback = null) {
  let t = str(text).replace(/\s+/g, ' ').trim()
  if (!t) return fallback
  // Splice prefix: chhota lowercase tukda + colon + asal sentence
  t = t.replace(/^[a-z][a-z\s]{0,24}:\s+(?=[A-Z])/, '')
  if (!isGarbledFragment(t)) return t
  // Last complete sentence tak rakho
  const sentences = t.match(/[^.!?]+[.!?]+/g) || []
  const complete = sentences.map((s) => s.trim()).filter((s) => !isGarbledFragment(s))
  if (complete.length) return complete.join(' ')
  // Dangling tail shabd gira kar dekho
  let cut = t.replace(/…$|\.\.\.$/, '').trim()
  let prev = ''
  while (cut && cut !== prev && DANGLING_END_RE.test(cut)) {
    prev = cut
    cut = cut.replace(/\s+\S+\s*[.!?…]*$/, '').trim()
  }
  if (cut && cut.split(/\s+/).length >= 4 && !isGarbledFragment(cut)) {
    return /[.!?]$/.test(cut) ? cut : `${cut}.`
  }
  return fallback
}

// ── Report par sab apply ────────────────────────────────────────────
const SKILL_LIST_KEYS = [
  'missingKeywords', 'missingFromResume', 'missingCoreSkills',
  'missingSupportingSkills', 'missingMarketSkillsRanked', 'missingSkills',
  'missingTargetKeywords', 'verifiedSkills', 'matchedInExperience',
  'skillsOnlyUnverified', 'wovenKeywords', 'targetKeywords', 'coreSkills',
  'topSkills', 'recommendedSkills', 'skillsToAdd',
]
function dedupeSkillFields(obj) {
  if (!obj || typeof obj !== 'object') return
  for (const key of SKILL_LIST_KEYS) {
    if (Array.isArray(obj[key])) obj[key] = dedupeSkillList(obj[key])
  }
  if (obj.categorizedSkills && typeof obj.categorizedSkills === 'object') {
    obj.categorizedSkills = dedupeCategorizedSkills(obj.categorizedSkills)
  }
  if (obj.keywordAlignment && typeof obj.keywordAlignment === 'object') {
    dedupeSkillFields(obj.keywordAlignment)
  }
}

function sanitizePlanList(list, evidence) {
  if (!Array.isArray(list)) return list
  return list.map((card) => {
    if (!card || typeof card !== 'object' || card.locked) return card
    const out = { ...card }
    for (const key of ['actions', 'steps']) {
      if (Array.isArray(out[key])) {
        out[key] = out[key]
          .map((s) => sanitizeActionText(sanitizeContractorFraming(str(s), evidence), null))
          .filter(Boolean)
      }
    }
    for (const key of ['goal', 'title', 'deliverable', 'successSignal', 'whyItMatters', 'whatToDo']) {
      if (typeof out[key] === 'string') {
        out[key] = sanitizeActionText(sanitizeContractorFraming(out[key], evidence), out[key])
      }
    }
    return out
  })
}

function sanitizeFindingList(list, evidence) {
  if (!Array.isArray(list) || evidence) return list
  return list.map((item) => {
    if (!item || typeof item !== 'object') return item
    const out = { ...item }
    for (const key of ['title', 'diagnosis', 'recommendation', 'description', 'detail', 'fix']) {
      if (typeof out[key] === 'string') out[key] = sanitizeContractorFraming(out[key], evidence)
    }
    return out
  })
}

/**
 * Report assembly ke aakhir mein ek baar: rewrite sync, canonical
 * numbers stamp + purane score fields usi se mirror, skills dedupe,
 * contractor/fragment guards. Teaser iske baad lagega — canonical
 * numbers teaser mein bhi wahi rahenge (teaserRedactor restore karega).
 */
export function applyUnlockedQualityFixes(report, { canonicalResume = {}, answers = {} } = {}) {
  if (!report || typeof report !== 'object' || Array.isArray(report)) return report
  const ra = report.resume_agent && typeof report.resume_agent === 'object' ? report.resume_agent : null

  // 1. Audit <-> full list rewrite sync (dono directions ke aliases)
  const full = finalBulletList(report)
  if (ra?.dashboard && Array.isArray(ra.dashboard.bulletAudit)) {
    ra.dashboard.bulletAudit = mergeRewritesIntoAudit(ra.dashboard.bulletAudit, full)
  }
  if (ra && Array.isArray(ra.bulletAudit)) {
    ra.bulletAudit = mergeRewritesIntoAudit(ra.bulletAudit, full)
  }
  if (report.dashboard && Array.isArray(report.dashboard.bulletAudit)) {
    report.dashboard.bulletAudit = mergeRewritesIntoAudit(report.dashboard.bulletAudit, full)
  }

  // 5. Skills dedupe — wall, chips, keyword lists (unique kabhi drop nahi)
  dedupeSkillFields(report)
  if (ra) {
    dedupeSkillFields(ra)
    if (ra.dashboard) dedupeSkillFields(ra.dashboard)
  }
  const li = report.linkedin_agent
  if (li && typeof li === 'object') {
    dedupeSkillFields(li)
    if (li.optimizations) dedupeSkillFields(li.optimizations)
  }

  // 6+7. Contractor framing + garbled fragment (evidence resume/answers se)
  const evidenceCorpus = [
    JSON.stringify(canonicalResume?.experiences || canonicalResume?.experience || []),
    str(canonicalResume?.summary?.text || canonicalResume?.summary),
    str(answers?.opportunityType), str(answers?.helpType), str(answers?.workType),
    JSON.stringify(answers?.help || answers?.support || []),
  ]
  const evidence = hasContractorEvidence(...evidenceCorpus)
  for (const key of ['milestonePathway', 'strategicRoadmap', 'roadmap', 'priorityActions', 'top_actions', 'top_priorities', 'sevenDayQuickPlan']) {
    if (Array.isArray(report[key])) report[key] = sanitizePlanList(report[key], evidence)
  }
  if (report.dynamic_action_plan && typeof report.dynamic_action_plan === 'object') {
    for (const key of ['milestonePathway', 'priorityActions', 'sevenDayQuickPlan']) {
      if (Array.isArray(report.dynamic_action_plan[key])) {
        report.dynamic_action_plan[key] = sanitizePlanList(report.dynamic_action_plan[key], evidence)
      }
    }
  }
  report.discrepancies = sanitizeFindingList(report.discrepancies, evidence)
  if (li && typeof li === 'object') {
    li.discrepancies = sanitizeFindingList(li.discrepancies, evidence)
    if (li.crossAudit) li.crossAudit.discrepancies = sanitizeFindingList(li.crossAudit.discrepancies, evidence)
  }
  if (Array.isArray(report.straightTalkReasons)) {
    report.straightTalkReasons = report.straightTalkReasons.map((r) =>
      typeof r === 'string' ? sanitizeContractorFraming(r, evidence)
        : (r && typeof r === 'object'
          ? { ...r, ...(typeof r.text === 'string' ? { text: sanitizeContractorFraming(r.text, evidence) } : {}),
              ...(typeof r.title === 'string' ? { title: sanitizeContractorFraming(r.title, evidence) } : {}) }
          : r))
  }

  // 2. Canonical numbers — stamp + purane fields mirror (ek hi sach)
  const canonical = computeCanonicalNumbers(report)
  report.canonicalNumbers = canonical
  if (canonical.overallScore != null) {
    report.score = canonical.overallScore
    report.careerScore = canonical.overallScore
    report.gps_score = canonical.overallScore
    if (report.career_health_score && typeof report.career_health_score === 'object') {
      report.career_health_score.overall = canonical.overallScore
    }
    if (report.gps_scores && typeof report.gps_scores === 'object') {
      report.gps_scores.gps_score = canonical.overallScore
    }
  }
  // Dashboard ke count fields bhi canonical se — FE/PDF jahan se bhi
  // padhe, quantified/STAR/helping numbers ek hi rahenge.
  const dash = ra?.dashboard
  if (dash && canonical.bullets.total > 0) {
    dash.quantification = {
      ...(dash.quantification || {}),
      totalBullets: canonical.bullets.total,
      quantifiedBullets: canonical.bullets.quantified,
      unquantifiedBullets: canonical.bullets.unquantified,
      density: canonical.bullets.total
        ? Number((canonical.bullets.quantified / canonical.bullets.total).toFixed(3)) : 0,
    }
    dash.helpingSummary = {
      ...(dash.helpingSummary || {}),
      totalBullets: canonical.bullets.total,
      helpingCount: canonical.bullets.helping,
      hurtingCount: canonical.bullets.hurting,
    }
    if (dash.writingQualityAudit && typeof dash.writingQualityAudit === 'object') {
      dash.writingQualityAudit = {
        ...dash.writingQualityAudit,
        starMethodAudit: {
          ...(dash.writingQualityAudit.starMethodAudit || {}),
          totalBullets: canonical.bullets.starTotal,
          compliantCount: canonical.bullets.starCompliant,
          nonStarCount: canonical.bullets.starNeedsWork,
          complianceRate: canonical.bullets.starTotal
            ? Math.round((canonical.bullets.starCompliant / canonical.bullets.starTotal) * 100) : 100,
        },
      }
      report.writingQualityAudit = dash.writingQualityAudit
      if (ra) ra.writingQualityAudit = dash.writingQualityAudit
    }
  }
  return report
}

/**
 * Round81 candidate-read sync: merge sirf generation-time hota tha.
 * Purane stored reports mein dashboard.bulletAudit.rewrite null hai
 * jabki allBulletRewrites mein writer text hai — admin full list
 * padhta hai (rewrites dikhte hain), candidate audit padhta hai
 * (gayab). Unlocked read par wahi merge dobara chalao. Caller sirf
 * unlocked / teaser-off par bulaye; locked teaser par kabhi nahi
 * (redactor se pehle rewrite text audit mein bharna leak class hai).
 * Stored doc mutate nahi hota — shallow-cloned paths return hote hain.
 */
/**
 * 28 Dec coupon score-drop: canonical stamp sirf generation par tha.
 * Purane report mein locked teaser (redacted inputs) aur coupon-unlocked
 * (full inputs) FE par alag pillars jodte the — unlock par score gir
 * jaata tha. Har read par full stored report se ek hi stamp; teaser
 * redactor use preserve karta hai, coupon bhi wahi bhejta hai.
 */
export function stampCanonicalNumbers(report) {
  if (!report || typeof report !== 'object' || Array.isArray(report)) return report
  return { ...report, canonicalNumbers: computeCanonicalNumbers(report) }
}

export function syncRewritesForCandidateRead(report) {
  if (!report || typeof report !== 'object' || Array.isArray(report)) return report
  const full = finalBulletList(report)
  if (!full.length) return report
  const out = { ...report }
  const ra = report.resume_agent && typeof report.resume_agent === 'object' ? { ...report.resume_agent } : null
  if (ra) {
    if (ra.dashboard && Array.isArray(ra.dashboard.bulletAudit)) {
      ra.dashboard = { ...ra.dashboard, bulletAudit: mergeRewritesIntoAudit(ra.dashboard.bulletAudit, full) }
    }
    if (Array.isArray(ra.bulletAudit)) ra.bulletAudit = mergeRewritesIntoAudit(ra.bulletAudit, full)
    // Candidate FE full list bhi padh sake (admin wali hi list).
    if (!Array.isArray(ra.allBulletRewrites) || !ra.allBulletRewrites.length) ra.allBulletRewrites = full
    out.resume_agent = ra
  }
  if (report.dashboard && Array.isArray(report.dashboard.bulletAudit)) {
    out.dashboard = { ...report.dashboard, bulletAudit: mergeRewritesIntoAudit(report.dashboard.bulletAudit, full) }
  }
  if (!Array.isArray(out.allBulletRewrites) || !out.allBulletRewrites.length) out.allBulletRewrites = full
  return out
}
