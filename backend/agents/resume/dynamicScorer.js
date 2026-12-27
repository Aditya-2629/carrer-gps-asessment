// Dynamic scorer + pipeline improvement loop (23 Dec 2026 IST).
//
// Aditya ka order: "pipeline ko improve kar scoring ke liye." Scorer
// sirf report number nahi hai — ye loop hai:
//   raw score -> pipeline fault khud fix -> re-score -> jab tak
//   pipeline fault zero, ya fix coverage giraye (USP guard, tab
//   fix reject aur loop band), ya fix se koi pragati na ho.
// Candidate fact (current role number, % baseline, gap wajah) fix
// nahi hota — prep verify mein jaata hai, cap wajah ke saath.
//
// Do score, alag label ke saath:
//   checklistScore      — maujoodgi ginata hai (Claude checklist
//                         weight: bullets 30, coverage 20,
//                         titles/dates 14, headline+summary 12,
//                         skills 8, layout 7, education 4,
//                         projects 2, bolding 1, length 2 = 100)
//   trustAdjustedScore  — checklist minus trust penalty (bina
//                         baseline %, summary daava bina bullet
//                         saboot, years claim date se na mile,
//                         core tool sirf wall mein, unexplained
//                         timeline). Sirf maujoodgi ginne se score
//                         phoolta hai — Sahil checklist 80-84 lekin
//                         blind recruiter read 6.5-7 tha, yahi saboot
//                         hai. Trust score blind read ke paas
//                         calibrate hai; ladder trust score se banta
//                         hai, checklist ladder alag label mein.
//
// Cap code mein: current role 0 number = ladder max 7; core tool
// sirf wall mein = max 7.5; timeline samajh na aaye (10+ mahine
// unexplained gap) = max 7.5; years claim date-maths fail = max 7.5.
//
// Production critic design note: production mein zyada se zyada EK
// chhota critic call — faultDetector ka buildFaultCriticBrief ek
// round, output validateFaultCriticOutput se, findings is fault
// list ke oopar judti hain. Paanch-seat panel production mein kabhi
// nahi (dev-only harness, NODE_ENV guard barkarar). Ye scorer khud
// koi LLM call nahi karta.
import { buildCandidateProfile } from './candidateProfile.js'
import { detectResumeFaults, normalizeResumeForFaults } from './faultDetector.js'
import { polishResume } from '../../services/resumeClaudePolish.js'
import { runCriticLoop } from '../../services/resumeCriticSeat.js'

export const CHECKLIST_WEIGHTS = {
  bullets: 30, coverage: 20, titlesDates: 14, headlineSummary: 12,
  skills: 8, layout: 7, education: 4, projects: 2, bolding: 1, length: 2,
}
const txt = (b) => (typeof b === 'string' ? b : (b?.text || ''))
const round1 = (n) => Math.round(n * 10) / 10
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n))
const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const termIn = (text, term) =>
  new RegExp(`(?<![A-Za-z])${escapeRe(term)}(?![A-Za-z])`, 'i').test(text)

const BASIC_FILLER = ['xlookup', 'pivot tables', 'matplotlib', 'seaborn', 'lookups']
// Named tool summary mein bina saboot = pipeline fix (hatao, wall
// barkarar). Abstract/domain label (Demand Planning, Utilization
// Management, BRD) summary mein search shabd hai — saboot candidate
// prep example hai, pipeline use delete nahi karega.
const TOOL_LIKE = new Set(['snowflake','databricks','aws','azure','gcp','langchain','langgraph','kubernetes','docker','kafka','spark','pyspark','airflow','dbt','bigquery','redshift','tableau','power bi','looker','salesforce','sap','oracle','workday','epic','cerner','graphql','mongodb','postgresql','redis','flask','django','fastapi','react','angular','vue','node.js','spring boot','tensorflow','pytorch'])
const isToolLike = (name) => TOOL_LIKE.has(String(name).toLowerCase())
const DELTA_PCT_RE = /\d+(?:\.\d+)?\s*%/g
const LEVEL_PCT_RE = /\d+(?:\.\d+)?\s*%\+?\s*(?:\w+\s+)?(accuracy|score|scores|uptime|coverage|pass rate|lighthouse)/i
const ANCHOR_RE = /\bfrom\s+[\d$][\d,.]*\s*[kmb%]?\s+(?:down\s+|up\s+)?to\s+[\d$]|\bbaseline\b|\bvs\.?\b|\bcompared\b|\bover\s+(?:\d+|two|three|four|six)\s+(?:weeks?|months?|quarters?)\b|\bbefore\b[^.]{0,40}\bafter\b/i

export function percentWithoutBaseline(bullets) {
  const hits = []
  for (const b of bullets) {
    const pcts = [...String(b).matchAll(DELTA_PCT_RE)]
    if (!pcts.length || LEVEL_PCT_RE.test(b) || ANCHOR_RE.test(b)) continue
    // Delta % hai (cut/improved/by X%) aur anchor nahi.
    if (/\b(?:by|cut|reduced|improved|increased|lowered|raised|dropped|grew|fell|down|up)\b[^.]{0,30}\d+(?:\.\d+)?\s*%|\d+(?:\.\d+)?\s*%\s*(?:improvement|reduction|increase|decrease)/i.test(b)) {
      hits.push(b)
    }
  }
  return hits
}

function ladderFromScore(score) {
  if (score >= 95) return 10
  if (score >= 90) return 9
  if (score >= 85) return 8.5
  if (score >= 80) return 8
  if (score >= 75) return 7.5
  if (score >= 70) return 7
  if (score >= 65) return 6.5
  return 6
}

export function scoreResume(resume = {}, options = {}) {
  const profile = options.profile || buildCandidateProfile(resume, options)
  const r = normalizeResumeForFaults(resume)
  const jdLabels = options.jdLabels || []
  const allBullets = r.roles.flatMap((x) => x.bullets)
  const projectBullets = r.projects.flatMap((p) => p.bullets)
  const bulletText = [...allBullets, ...projectBullets].join('\n')
  const fullText = [r.headline, r.summary, bulletText, r.skills.join('\n')].join('\n')
  const words = fullText.split(/\s+/).filter(Boolean).length
  // Team5 M03: khaali/sirf-naam resume par invented score nahi.
  if (words < 20 || allBullets.length + projectBullets.length === 0) {
    return { checklistScore: 0, trustAdjustedScore: 0, words, areas: {},
      pipelineFaults: [{ type: 'empty_resume', severity: 'critical',
        why: 'Resume mein score karne layak content nahi hai — dobara upload karein.' }],
      candidateFaults: [], caps: [], coverage: null, emptyResume: true }
  }
  const areas = {}
  const area = (key, score, evidence) => {
    areas[key] = { score: round1(clamp(score, 0, CHECKLIST_WEIGHTS[key])),
      max: CHECKLIST_WEIGHTS[key], evidence }
  }

  // --- bullets 30 ---
  const cur = profile.currentRole
  const projQuant = projectBullets.filter((b) => /\d/.test(b)).length
  const currentComponent = cur
    ? Math.min(10, cur.quantifiedBullets * 2.5)
    : Math.min(10, projQuant * 3 + (projectBullets.length ? 2 : 0))
  const density = profile.numberDensity.ratio
  const outcomeCount = profile.roles.reduce((a, x) => a + x.outcomeBullets, 0)
  const pctBullets = allBullets.filter((b) => /\d+(?:\.\d+)?%/.test(b)).length
  const pctDensityPenalty = profile.numberDensity.quantifiedBullets > 0 &&
    pctBullets / profile.numberDensity.quantifiedBullets > 0.6 ? 2 : 0
  area('bullets',
    Math.min(27, 6 + currentComponent + density * 6 +
      Math.min(6, outcomeCount * 1.2) +
      (allBullets.length >= 12 ? 3 : allBullets.length / 4) - pctDensityPenalty),
    cur
      ? `current role ${cur.quantifiedBullets}/${cur.bulletCount} quantified, kul density ${density}, outcome bullet ${outcomeCount}${pctDensityPenalty ? ', % har bullet mein (density penalty)' : ''}`
      : `current role nahi (band ${profile.band}), project quantified ${projQuant}/${projectBullets.length}, density ${density}`)

  // --- coverage 20 ---
  let coverageInfo = null
  if (jdLabels.length) {
    const present = jdLabels.filter((l) => termIn(fullText, l))
    const provedLabels = jdLabels.filter((l) => termIn(bulletText, l))
    const wallOnly = present.filter((l) => !termIn(bulletText, l))
    coverageInfo = { total: jdLabels.length, present: present.length,
      proved: provedLabels.length, wallOnly,
      presentRatio: present.length / jdLabels.length,
      provedRatio: provedLabels.length / jdLabels.length }
    area('coverage', coverageInfo.presentRatio * 12 + coverageInfo.provedRatio * 8,
      `JD label ${present.length}/${jdLabels.length} maujood, ${provedLabels.length} bullet-proved, wall-only: ${wallOnly.join(', ') || 'koi nahi'}`)
  } else {
    const claimed = profile.skills.claimed.length
    const ratio = claimed ? profile.skills.proved.length / claimed : 0
    area('coverage', Math.min(16, ratio * 20),
      `JD label nahi diye gaye — claimed skill proof ratio ${profile.skills.proved.length}/${claimed} se andaaz (cap 16, asli coverage JD pool se aayegi)`)
  }

  // --- titles/dates 14 ---
  let td = 14
  const tdWhy = []
  for (const g of profile.unexplainedGaps) {
    const cut = g.months >= 10 ? 4 : 2.5
    td -= cut; tdWhy.push(`${g.months}-mahine unexplained gap (-${cut})`)
  }
  // Reality rule (Aditya, 23 Dec 2026): college/degree ke saath
  // overlap wala role poora experience hai (last-year job asli
  // hoti hai) — total mein gina jaata hai, score se minus nahi.
  // Overlap sirf confirm-question banta hai (faultDetector
  // degree_overlap_unlabelled), yahan koi cut nahi.
  const roleOverlaps = profile.overlaps.filter((o) =>
    o.kind === 'role-role' && o.months >= 4)
  if (roleOverlaps.length) {
    td -= 2; tdWhy.push(`${roleOverlaps.length} role-role overlap timeline sawaal (-2)`)
  }
  if (profile.yearsClaimMismatch) { td -= 4; tdWhy.push('years claim date-maths fail (-4)') }
  // Claim kul role-time (degree-overlap samet) se mile to sahi hai;
  // degree ke bahar ke mahino se zyada hona galti nahi (reality rule).
  if (!profile.hasCurrentRole && profile.band !== 'fresher') { td -= 1.5; tdWhy.push('current role nahi (-1.5)') }
  area('titlesDates', td, tdWhy.join('; ') || 'timeline saaf, dates claim se milte hain')

  // --- headline+summary 12 ---
  const headline = r.headline || ''
  const segs = headline.split('|').map((s) => s.trim()).filter(Boolean)
  const toolSegs = segs.slice(1)
  const provedToolSegs = toolSegs.filter((s) => termIn(bulletText, s))
  const unprovenToolSegs = toolSegs.filter((s) =>
    profile.skills.claimed.some((c) => c.toLowerCase() === s.toLowerCase()) &&
    !termIn(bulletText, s))
  const headlineWrap = headline.length > profile.shape.headlineMaxChars
  const summaryWords = r.summary.split(/\s+/).filter(Boolean).length
  const [swMin, swMax] = profile.shape.summaryWords
  const summaryUnproven = profile.skills.claimed.filter((s) =>
    termIn(r.summary, s) && !termIn(bulletText, s) && s.length > 2)
  area('headlineSummary',
    (headline ? 2 : 0) + Math.min(2, provedToolSegs.length * 0.7) +
      (headline && !headlineWrap ? 1.5 : headline ? 0.5 : 0) +
      (r.summary ? 1.5 : 0) + (/\d/.test(r.summary) ? 1.5 : 0) +
      (profile.domains.some((d) => d.terms.some((t) => termIn(r.summary, t))) || profile.yearsClaim ? 1 : 0) +
      (summaryWords >= swMin && summaryWords <= swMax + 25 ? 1 : 0) -
      Math.min(2, summaryUnproven.length + unprovenToolSegs.length),
    `headline ${headline.length} chars${headlineWrap ? ` (cap ${profile.shape.headlineMaxChars} se lambi, wrap hogi)` : ''}, proved tool segment ${provedToolSegs.length}/${toolSegs.length}, summary ${summaryWords} words (band shape ${swMin}-${swMax})${summaryUnproven.length ? `, summary bina-saboot daava: ${summaryUnproven.slice(0, 4).join(', ')}` : ''}`)

  // --- skills 8 ---
  const claimedCount = profile.skills.claimed.length
  const provedRatio = claimedCount ? profile.skills.proved.length / claimedCount : 0
  const categories = new Set((resume.skills || [])
    .map((s) => (typeof s === 'object' ? s.category : null)).filter(Boolean))
  const basicPresent = profile.skills.claimed.filter((s) =>
    BASIC_FILLER.includes(s.toLowerCase()))
  area('skills',
    (claimedCount >= 20 ? 3 : claimedCount >= 10 ? 2 : claimedCount >= 5 ? 1 : 0) +
      provedRatio * 3 + (categories.size >= 3 ? 2 : categories.size ? 1 : 0) -
      Math.min(1.5, basicPresent.length * 0.5),
    `${claimedCount} claimed, ${profile.skills.proved.length} bullet-proved, ${categories.size} category${basicPresent.length ? `, basic filler: ${basicPresent.join(', ')}` : ''} (claimed wall mein rahega — USP)`)

  // --- layout 7 ---
  const sections = [r.summary, r.roles.length, r.projects.length,
    r.skills.length, r.education.length].filter(Boolean).length
  const pages = options.pages || null
  area('layout',
    sections * 0.8 + (pages === 2 ? 2 : pages === 1 ? (profile.band === 'fresher' ? 2 : 1.5)
      : pages ? 0.5 : 1.2) + (headlineWrap ? 0 : 1),
    `${sections}/5 section, pages ${pages ?? 'nahi diye'}${headlineWrap ? ', headline wrap' : ''}`)

  // --- education 4 / projects 2 / bolding 1 / length 2 ---
  const edu = r.education[0]
  area('education', edu ? 2 + (edu.degree && edu.school ? 1 : 0) + (edu.dates ? 1 : 0) : 0,
    edu ? `${edu.degree}, ${edu.school} (${edu.dates})` : 'education section nahi')
  const projLink = r.projects.some((p) => /https?:|github|linkedin/i.test(
    `${p.title} ${p.techStack} ${p.bullets.join(' ')}`))
  area('projects',
    (r.projects.length ? 0.8 : 0) + (projQuant ? 0.7 : 0) + (projLink ? 0.5 : 0),
    `${r.projects.length} project, quantified bullet ${projQuant}, link ${projLink ? 'hai' : 'nahi'} (band ${profile.band}, project weight ${profile.shape.projectWeight})`)
  const boldSpans = options.boldSpans || null
  area('bolding', boldSpans === null ? 0.5
    : boldSpans.length / Math.max(1, allBullets.length) >= 2 ? 1
    : boldSpans.length ? 0.7 : 0.3,
    boldSpans === null ? 'bold span data nahi diya — neutral 0.5'
      : `${boldSpans.length} bold span, ${allBullets.length} bullet (WHY chain niyam)`)
  const wt = profile.shape.wordTarget
  area('length', words >= wt && words <= wt + 450 ? 2
    : words < wt ? clamp(words / wt * 2, 0, 2)
    : words <= 1150 ? 1.5 : words <= 1300 ? 1 : 0.5,
    `${words} words, band target ${wt}-${wt + 450}`)

  const checklistScore = round1(Object.values(areas)
    .reduce((a, x) => a + x.score, 0))

  // --- trust penalty ---
  const noBaseline = percentWithoutBaseline(allBullets)
  const penalties = []
  if (noBaseline.length) penalties.push({
    type: 'percent_without_baseline', points: round1(Math.min(10, noBaseline.length * 1.4)),
    evidence: `${noBaseline.length} bullet mein % bina baseline/period: "${noBaseline[0].slice(0, 110)}"`,
    owner: 'candidate' })
  if (summaryUnproven.length) penalties.push({
    type: 'summary_claim_unproven', points: Math.min(4, summaryUnproven.length),
    evidence: `summary daava bina bullet saboot: ${summaryUnproven.slice(0, 5).join(', ')}`,
    owner: summaryUnproven.some(isToolLike) ? 'pipeline' : 'candidate' })
  if (profile.yearsClaimMismatch) penalties.push({
    type: 'years_claim_mismatch', points: 6,
    evidence: `"${profile.yearsClaim.raw}" lekin dates se kul ${profile.totalMonths} mahine`,
    owner: 'pipeline' })
  // Degree-overlap par trust penalty nahi: college ke saath wali
  // job asli experience hai, sirf confirm-question (reality rule).
  const coreWallOnly = coverageInfo && coverageInfo.provedRatio < 0.65 &&
    coverageInfo.wallOnly.length >= 3
  if (coreWallOnly) penalties.push({
    type: 'core_tool_wall_only', points: 3,
    evidence: `core label sirf wall mein: ${coverageInfo.wallOnly.slice(0, 6).join(', ')} (wall mein rahenge, saboot prep verify)`,
    owner: 'candidate' })
  else if (claimedCount > 30 && provedRatio < 0.4) penalties.push({
    type: 'claimed_wall_unproven', points: 2,
    evidence: `${claimedCount} claimed mein sirf ${profile.skills.proved.length} bullet-proved (wall USP hai, bharosa prep se aayega)`,
    owner: 'candidate' })
  const bigGap = profile.unexplainedGaps.find((g) => g.months >= 10)
  if (bigGap) penalties.push({
    type: 'timeline_unexplained', points: 2,
    evidence: `${bigGap.months}-mahine gap bina wajah (${bigGap.after} -> ${bigGap.before})`,
    owner: 'candidate' })
  // Ajeeb/novelty title (Ninja/Wizard/Guru...) pehle chup-chaap pass
  // ho jaata tha, ladder bhi nahi girta tha (tod-phod 23 Dec 2026).
  // Title candidate ka daava hai — pipeline asli title invent nahi
  // karega, prep verify mein jayega; trust penalty lagega.
  const noveltyTitle = [headline, cur?.role || '']
    .find((t) => /\b(ninja|wizard|guru|rockstar|superstar|synergy|unicorn|evangelist|thought leader)\b/i.test(t))
  if (noveltyTitle) penalties.push({
    type: 'senior_title_inflation', points: 3,
    evidence: `ajeeb title: "${noveltyTitle}" — recruiter search shabd nahi, bharosa girta hai`,
    owner: 'candidate' })
  if (roleOverlaps.length) penalties.push({
    type: 'timeline_role_overlap', points: 2,
    evidence: `do role ek saath: ${roleOverlaps.map((o) => `${o.role} (${o.months} mahine)`).join('; ')}`,
    owner: 'candidate' })
  const trustPenalty = round1(Math.min(18,
    penalties.reduce((a, p) => a + p.points, 0)))
  const trustAdjustedScore = round1(clamp(checklistScore - trustPenalty, 0, 100))

  // --- caps + ladder ---
  const caps = []
  if (cur && cur.bulletCount >= 3 && cur.quantifiedBullets === 0) caps.push({
    cap: 7, type: 'current_role_no_number',
    reason: `current role ${cur.bulletCount} bullet, 0 number — ladder max 7 (candidate fact)` })
  if (coreWallOnly) caps.push({ cap: 7.5, type: 'core_tool_wall_only',
    reason: 'core tool sirf skills wall mein, bullet saboot nahi — ladder max 7.5' })
  if (bigGap) caps.push({ cap: 7.5, type: 'timeline_unexplained',
    reason: `${bigGap.months}-mahine timeline gap samajh nahi aata — ladder max 7.5` })
  if (profile.yearsClaimMismatch) caps.push({ cap: 7.5, type: 'years_claim_mismatch',
    reason: 'years claim date-maths se nahi milta — ladder max 7.5' })
  const capValue = caps.length ? Math.min(...caps.map((c) => c.cap)) : 10
  const ladder = Math.min(ladderFromScore(trustAdjustedScore), capValue)
  const checklistLadder = Math.min(ladderFromScore(checklistScore), capValue)

  // --- fault list (dynamic-fault-list/v1 shape) ---
  const faults = buildFaults(resume, profile, r, {
    headlineWrap, unprovenToolSegs, summaryUnproven, noBaseline,
    coreWallOnly, coverageInfo, basicPresent, options, noveltyTitle,
    roleOverlaps,
  })

  return {
    schema: 'dynamic-score/v1',
    profile: { band: profile.band, totalMonths: profile.totalMonths,
      domains: profile.domains.map((d) => d.name),
      hasCurrentRole: profile.hasCurrentRole },
    areas, checklistScore, trustPenalties: penalties, trustPenalty,
    trustAdjustedScore, ladder, checklistLadder, caps,
    coverage: coverageInfo, words,
    faultList: faults,
    pipelineFaults: faults.faults.filter((f) => f.owner === 'pipeline'),
    candidateFaults: faults.faults.filter((f) => f.owner === 'candidate'),
  }
}

const PIPELINE_TYPES = new Set([
  'headline_wrap', 'headline_tool_unproven', 'summary_claim_unproven',
  'summary_claim_check', 'years_claim_mismatch', 'bullet_balance',
  'role_weight_inverted', 'basic_skill_filler', 'tense_mismatch_past_role',
  'bullet_order_weak_first', 'senior_title_inflation', 'dense_bullets',
  'awkward_keyword_phrasing', 'metric_without_named_object',
  'project_label_mismatch', 'too_many_bullets', 'hindi_word_in_output',
  'summary_learning_claimed_as_experience', 'attribution_mismatch',
])
const SEV_SCORE = { high: 90, medium: 60, low: 30 }
const TYPE_BOOST = { current_role_no_results: 25, yoe_claim_mismatch: 20,
  years_claim_mismatch: 20, timeline_gap: 18, percent_without_baseline: 15,
  headline_wrap: 8, summary_claim_unproven: 12, degree_overlap_unlabelled: 12 }

function buildFaults(resume, profile, r, ctx) {
  const raw = []
  const cur = profile.currentRole
  if (cur && cur.bulletCount >= 3 && cur.quantifiedBullets === 0) raw.push({
    type: 'current_role_no_results', severity: 'high', section: 'experience',
    owner: 'candidate',
    evidence: `${cur.role} at ${cur.company} (${cur.dates}) — ${cur.bulletCount} bullets, ek mein bhi number nahi. Pehla bullet: "${(r.roles.find((x) => x.company === cur.company)?.bullets[0] || '').slice(0, 150)}"`,
    why: 'Recruiter sabse pehle current role dekhta hai; number nahi to duties ki list lagti hai, ladder cap 7.',
    fixOrQuestion: 'Current role mein kitne dashboard/report bane, kitne log use karte hain, kitna time bacha? 3+ asli number, kam se kam 1 outcome — ye candidate fact hai, pipeline invent nahi karega.' })
  if (ctx.headlineWrap) raw.push({
    type: 'headline_wrap', severity: 'medium', section: 'headline',
    owner: 'pipeline', evidence: `"${r.headline}" (${r.headline.length} chars, band cap ${profile.shape.headlineMaxChars})`,
    why: 'Headline do line mein wrap hoti hai, six-second scan tootta hai.',
    fixOrQuestion: 'Pipeline fix: sabse lamba positioning segment hatao (shabd bullet/wall mein barkarar, coverage nahi girta) ya tool count band cap tak rakho.' })
  for (const o of ctx.roleOverlaps || []) raw.push({
    type: 'timeline_role_overlap', severity: 'medium', section: 'experience',
    owner: 'candidate', evidence: `do role ek saath: ${o.role} (${o.months} mahine overlap)`,
    why: 'Ek saath do full-time role timeline par sawaal uthata hai; dates galat hon to baaki claim bhi discount hote hain.',
    fixOrQuestion: 'Dono role ki asli dates kya hain, kya ek contract/part-time tha? Prep mein confirm karo; resume par koi label pipeline nahi lagayega.' })
  if (ctx.noveltyTitle) raw.push({
    type: 'senior_title_inflation', severity: 'medium', section: 'headline',
    owner: 'candidate', evidence: `ajeeb title: "${ctx.noveltyTitle}"`,
    why: 'Novelty title recruiter search mein nahi aata aur seniority ka daava bina saboot lagta hai.',
    fixOrQuestion: 'Asli official title kya tha? Prep mein confirm karke headline/role mein wahi search-wala title rakho — pipeline title invent nahi karega.' })
  for (const seg of ctx.unprovenToolSegs) raw.push({
    type: 'headline_tool_unproven', severity: 'medium', section: 'headline',
    owner: 'pipeline', evidence: `headline segment "${seg}" ka bullet saboot nahi`,
    why: 'Headline search shabd hai; bina saboot tool pehle sawaal mein girta hai.',
    fixOrQuestion: 'Pipeline fix: segment headline se hatao, skills wall mein claimed barkarar (USP).' })
  if (ctx.summaryUnproven.length) raw.push({
    type: 'summary_claim_unproven', severity: 'medium', section: 'summary',
    owner: ctx.summaryUnproven.some(isToolLike) ? 'pipeline' : 'candidate',
    evidence: `summary: "${r.summary.slice(0, 170)}" — bina bullet saboot: ${ctx.summaryUnproven.slice(0, 5).join(', ')}`,
    why: 'Summary ka daava bullet mein na mile to pehle 6 second mein bharosa girta hai.',
    fixOrQuestion: ctx.summaryUnproven.some(isToolLike)
      ? 'Pipeline fix: bina-saboot tool summary se hatao, wall mein barkarar.'
      : 'Ye domain/search shabd summary mein rahenge; har ek ka ek asli kaam ka example prep document ke liye taiyaar rakho.' })
  if (profile.yearsClaimMismatch) raw.push({
    type: 'years_claim_mismatch', severity: 'high', section: 'summary',
    owner: 'pipeline',
    evidence: `"${profile.yearsClaim.raw}" lekin role dates se kul ${profile.totalMonths} mahine (${profile.totalYears} saal)`,
    why: 'Reviewer dates jodta hai; claim na mile to baaki number bhi discount hote hain.',
    fixOrQuestion: `Pipeline fix: claim date-proved "${profile.yearsClaim.verifiedYears}+ years" tak lao ya hatao; candidate se prep mein confirm karo.` })
  const recent = profile.bulletBudgets.find((b) => b.isRecent)
  for (const b of profile.bulletBudgets) {
    if (!b.isRecent && recent && b.actual > recent.actual) raw.push({
      type: 'bullet_balance', severity: 'medium', section: 'experience',
      owner: 'pipeline',
      evidence: `${b.company}: ${b.actual} bullet, current/recent ${recent.company}: ${recent.actual} bullet (budget ${b.budget})`,
      why: 'Purana role current se bada dikhta hai, recency ka proof halka padta hai.',
      fixOrQuestion: 'Pipeline fix: kamzor/dohra bullet merge-shrink, metric aur unique-skill bullet barkarar, keyword wall mein.' })
  }
  if (ctx.basicPresent.length) raw.push({
    type: 'basic_skill_filler', severity: 'low', section: 'skills',
    owner: 'pipeline', evidence: `basic filler wall mein: ${ctx.basicPresent.join(', ')}`,
    why: 'Basic cheez wall mein seniority chhoti dikhati hai.',
    fixOrQuestion: 'Pipeline fix: hatao, JD-demanded ho to rakho.' })
  if (ctx.coreWallOnly) raw.push({
    type: 'core_tool_wall_only', severity: 'medium', section: 'skills',
    owner: 'candidate',
    evidence: `core JD label sirf wall mein: ${ctx.coverageInfo.wallOnly.slice(0, 8).join(', ')}`,
    why: 'Search gate pass hoga (USP), lekin bullet saboot bina interview mein girenge; ladder cap 7.5.',
    fixOrQuestion: 'Inmein se kaunsi asal kaam mein use hui? Ek-ek example prep document ke liye; wall se kuch nahi hatega.' })

  // Detector faults merge (owner pipeline/candidate alag rakho).
  try {
    const det = detectResumeFaults(resume, { now: ctx.options.now })
    for (const f of det.faults) {
      if (f.type === 'too_many_bullets') {
        const count = Number((String(f.evidence).match(/carries (\d+) bullets/) || [])[1])
        const budget = profile.bulletBudgets.find((b) =>
          String(f.evidence).includes(b.company))?.budget ?? 7
        if (count && count <= Math.max(budget, 7)) continue
      }
      if (f.type === 'metric_without_named_object' &&
          /%\+?\s*(accuracy|score|uptime|coverage)/i.test(f.evidence)) continue
      if (f.type === 'tense_mismatch_past_role' &&
          /"\w+ed\b[^"]*\bto\s+\w+/i.test(f.evidence)) continue
      raw.push({
        type: f.type, severity: f.severity, section: f.section,
        owner: PIPELINE_TYPES.has(f.type) ? 'pipeline' : (f.owner || 'candidate'),
        evidence: f.evidence, why: f.explanation,
        // Intern/part-time label kabhi suggest nahi (Aditya niyam) —
        // detector ki labelling wali line hata kar candidate sawaal rakho.
        fixOrQuestion: String(f.confirmQuestion || '')
          .replace(/If overlap roles were internships\/part-time, labelling them resolves most of this\.?/i,
            'Overlap ka sach prep mein confirm karo; resume par koi label nahi lagega.'),
      })
    }
  } catch { /* detector fail ho to scorer ke apne fault kaafi hain */ }

  const seen = new Set()
  const ranked = raw.filter((f) => {
    const k = f.type + '|' + String(f.evidence).slice(0, 70)
    if (seen.has(k)) return false
    seen.add(k); return true
  }).map((f, i) => ({
    rank: 0, type: f.type, severity: f.severity, section: f.section,
    owner: f.owner,
    impactScore: (SEV_SCORE[f.severity] || 30) + (TYPE_BOOST[f.type] || 0),
    evidence: f.evidence, whyItMatters: f.why, explanation: f.why,
    fixOrQuestion: f.fixOrQuestion, _i: i,
  })).sort((a, b) => b.impactScore - a.impactScore || a._i - b._i)
  ranked.forEach((f, i) => { f.rank = i + 1; delete f._i })
  return {
    schema: 'dynamic-fault-list/v1',
    generatedFrom: 'dynamicScorer + faultDetector (profile-driven)',
    summary: {
      total: ranked.length,
      high: ranked.filter((f) => f.severity === 'high').length,
      medium: ranked.filter((f) => f.severity === 'medium').length,
      low: ranked.filter((f) => f.severity === 'low').length,
      candidateOwned: ranked.filter((f) => f.owner === 'candidate').length,
      pipelineOwned: ranked.filter((f) => f.owner === 'pipeline').length,
    },
    faults: ranked,
  }
}

// Before/after table — raw/input vs pipeline output, area-wise.
export function compareBeforeAfter(beforeResume, afterResume, options = {}) {
  const before = scoreResume(beforeResume, options)
  const after = scoreResume(afterResume, options)
  const rows = Object.keys(CHECKLIST_WEIGHTS).map((key) => ({
    area: key, max: CHECKLIST_WEIGHTS[key],
    before: before.areas[key].score, after: after.areas[key].score,
    delta: round1(after.areas[key].score - before.areas[key].score),
  }))
  return {
    before, after, rows,
    checklistDelta: round1(after.checklistScore - before.checklistScore),
    trustDelta: round1(after.trustAdjustedScore - before.trustAdjustedScore),
    ladderBefore: before.ladder, ladderAfter: after.ladder,
    table: [
      '| Area | Max | Pehle (raw) | Baad (pipeline) | Sudhaar |',
      '|---|---|---|---|---|',
      ...rows.map((x) => `| ${x.area} | ${x.max} | ${x.before} | ${x.after} | ${x.delta >= 0 ? '+' : ''}${x.delta} |`),
      `| **Checklist total** | 100 | **${before.checklistScore}** | **${after.checklistScore}** | **${round1(after.checklistScore - before.checklistScore) >= 0 ? '+' : ''}${round1(after.checklistScore - before.checklistScore)}** |`,
      `| Trust penalty | — | -${before.trustPenalty} | -${after.trustPenalty} | |`,
      `| **Trust-adjusted** | 100 | **${before.trustAdjustedScore}** | **${after.trustAdjustedScore}** | **${round1(after.trustAdjustedScore - before.trustAdjustedScore) >= 0 ? '+' : ''}${round1(after.trustAdjustedScore - before.trustAdjustedScore)}** |`,
      `| Ladder (trust) | 10 | ${before.ladder} | ${after.ladder} | |`,
    ].join('\n'),
  }
}

function coveragePresentRatio(resume, jdLabels) {
  const r = normalizeResumeForFaults(resume)
  const text = [r.headline, r.summary,
    ...r.roles.flatMap((x) => x.bullets),
    ...r.projects.flatMap((p) => p.bullets), r.skills.join('\n')].join('\n')
  if (jdLabels?.length) {
    return jdLabels.filter((l) => termIn(text, l)).length / jdLabels.length
  }
  const claimed = buildCandidateProfile(resume).skills.claimed
  if (!claimed.length) return 1
  return claimed.filter((s) => termIn(text, s)).length / claimed.length
}

// Improvement loop: pipeline fault fix -> re-score, jab tak pipeline
// fault zero / coverage gire (USP guard, fix reject) / pragati ruke.
export function runImprovementLoop(resume, options = {}) {
  const maxRounds = options.maxRounds ?? 3
  // Default fix: polish (profile-driven) + ek critic seat loop
  // (deterministic stand-in; production mein yahi ek chhota critic
  // call hoga, paanch panel kabhi nahi).
  const fix = options.fixPipelineFaults || ((res) => {
    const polished = polishResume(res, {
      jdDemandedSkills: options.jdLabels || [],
      // Claimed list polish tak pahunchani hai warna merge-back guard
      // andha rehta hai (prefinal-C wiring gap).
      claimedSkills: buildCandidateProfile(res).skills.claimed,
      confirmedSkills: options.confirmedSkills || [],
    })
    const critic = runCriticLoop(polished.resume, { jdLabels: options.jdLabels || [] })
    return { resume: critic.resume,
      changes: [...polished.changes,
        ...critic.rounds.flatMap((r) => r.applied.map((f) =>
          `critic round ${r.round} ${f.type}: ${f.why}`))] }
  })
  let current = JSON.parse(JSON.stringify(resume))
  const rounds = []
  let stoppedReason = 'max-rounds'
  for (let round = 0; round <= maxRounds; round++) {
    const score = scoreResume(current, options)
    rounds.push({ round, checklistScore: score.checklistScore,
      trustAdjustedScore: score.trustAdjustedScore, ladder: score.ladder,
      pipelineFaults: score.pipelineFaults.length,
      candidateFaults: score.candidateFaults.length,
      caps: score.caps.map((c) => c.type) })
    if (score.pipelineFaults.length === 0) { stoppedReason = 'pipeline-faults-zero'; break }
    if (round === maxRounds) break
    const beforeCoverage = coveragePresentRatio(current, options.jdLabels)
    const fixed = fix(JSON.parse(JSON.stringify(current)), score.pipelineFaults)
    const nextResume = fixed.resume || fixed
    const afterCoverage = coveragePresentRatio(nextResume, options.jdLabels)
    if (afterCoverage < beforeCoverage - 1e-9) {
      stoppedReason = 'usp-guard-coverage-drop'
      rounds[rounds.length - 1].uspGuard = {
        beforeCoverage: round1(beforeCoverage * 100),
        afterCoverage: round1(afterCoverage * 100),
        note: 'fix coverage girayega — reject, loop band (USP guard)' }
      break
    }
    if (JSON.stringify(nextResume) === JSON.stringify(current)) {
      stoppedReason = 'no-progress-fix-made-no-change'
      break
    }
    current = nextResume
    rounds[rounds.length - 1].changes = fixed.changes || []
  }
  const comparison = compareBeforeAfter(resume, current, options)
  const finalScore = scoreResume(current, options)
  return {
    schema: 'scoring-improvement-loop/v1',
    rounds, stoppedReason,
    pipelineFaultsRemaining: finalScore.pipelineFaults.length,
    candidateFaultsRemaining: finalScore.candidateFaults.length,
    candidatePrepVerify: finalScore.candidateFaults.map((f) => ({
      type: f.type, evidence: f.evidence, question: f.fixOrQuestion })),
    caps: finalScore.caps,
    beforeAfter: comparison,
    finalResume: current,
  }
}
export default scoreResume
