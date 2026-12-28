// Dynamic scorer + pipeline improvement loop (23 Dec 2026 IST).
//
// Aditya order: "improve the pipeline for scoring." The scorer
// is not only a report number — it is a loop:
//   raw score -> fix pipeline faults itself -> re-score -> until
//   pipeline faults are zero, or a fix drops coverage (USP guard, then
//   the fix is rejected and the loop stops), or a fix makes no progress.
// A candidate fact (current role number, % baseline, gap reason) is not
// fixed — it goes into prep verify, with the cap reason.
//
// Two scores, with separate labels:
//   checklistScore      — counts presence (Claude checklist
//                         weight: bullets 30, coverage 20,
//                         titles/dates 14, headline+summary 12,
//                         skills 8, layout 7, education 4,
//                         projects 2, bolding 1, length 2 = 100)
//   trustAdjustedScore  — checklist minus trust penalty (a % without
//                         baseline, a summary claim without bullet
//                         proof, a years claim not matching dates,
//                         a core tool only in the wall, an unexplained
//                         timeline). Counting presence alone inflates the score
//                         — Sahil checklist 80-84 but the
//                         blind recruiter read was 6.5-7; that is the proof.
//                         The trust score is calibrated near the blind read;
//                         the ladder is built from the trust score,
//                         the checklist ladder is in a separate label.
//
// Caps in code: current role 0 numbers = ladder max 7; core tool
// only in the wall = max 7.5; timeline not understandable (10+ month
// unexplained gap) = max 7.5; years claim date-maths fail = max 7.5.
//
// Production critic design note: in production at most ONE
// small critic call — one round of faultDetector buildFaultCriticBrief,
// output through validateFaultCriticOutput, findings join on top of this fault
// list. A five-seat panel never in production
// (dev-only harness, NODE_ENV guard kept). This scorer itself
// makes no LLM call.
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
// A named tool in the summary without proof = pipeline fix (remove it, wall
// kept). An abstract/domain label (Demand Planning, Utilization
// Management, BRD) in the summary is a search word — the proof is a candidate
// prep example; the pipeline will not delete it.
const TOOL_LIKE = new Set(['snowflake','databricks','aws','azure','gcp','langchain','langgraph','kubernetes','docker','kafka','spark','pyspark','airflow','dbt','bigquery','redshift','tableau','power bi','looker','salesforce','sap','oracle','workday','epic','cerner','graphql','mongodb','postgresql','redis','flask','django','fastapi','react','angular','vue','node.js','spring boot','tensorflow','pytorch'])
// Round70: array bullet String() coercion se asal percent-without-baseline
// hit + array tool naam se tool-like fake banta tha. Sirf asal string.
const s70 = (v) => (typeof v === 'string' ? v : '')
const isToolLike = (name) => TOOL_LIKE.has(s70(name).toLowerCase())
const DELTA_PCT_RE = /\d+(?:\.\d+)?\s*%/g
const LEVEL_PCT_RE = /\d+(?:\.\d+)?\s*%\+?\s*(?:\w+\s+)?(accuracy|score|scores|uptime|coverage|pass rate|lighthouse)/i
const ANCHOR_RE = /\bfrom\s+[\d$][\d,.]*\s*[kmb%]?\s+(?:down\s+|up\s+)?to\s+[\d$]|\bbaseline\b|\bvs\.?\b|\bcompared\b|\bover\s+(?:\d+|two|three|four|six)\s+(?:weeks?|months?|quarters?)\b|\bbefore\b[^.]{0,40}\bafter\b/i

export function percentWithoutBaseline(bullets) {
  const hits = []
  for (const b of Array.isArray(bullets) ? bullets : []) {
    if (typeof b !== 'string') continue
    const pcts = [...b.matchAll(DELTA_PCT_RE)]
    if (!pcts.length || LEVEL_PCT_RE.test(b) || ANCHOR_RE.test(b)) continue
    // It is a delta % (cut/improved/by X%) and there is no anchor.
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
  // Team5 M03: no invented score on an empty/name-only resume.
  if (words < 20 || allBullets.length + projectBullets.length === 0) {
    return { checklistScore: 0, trustAdjustedScore: 0, words, areas: {},
      pipelineFaults: [{ type: 'empty_resume', severity: 'critical',
        why: 'The resume has no content worth scoring — please upload again.' }],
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
      ? `current role ${cur.quantifiedBullets}/${cur.bulletCount} quantified, total density ${density}, outcome bullets ${outcomeCount}${pctDensityPenalty ? ', % in every bullet (density penalty)' : ''}`
      : `no current role (band ${profile.band}), project quantified ${projQuant}/${projectBullets.length}, density ${density}`)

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
      `JD labels ${present.length}/${jdLabels.length} present, ${provedLabels.length} bullet-proved, wall-only: ${wallOnly.join(', ') || 'none'}`)
  } else {
    const claimed = profile.skills.claimed.length
    const ratio = claimed ? profile.skills.proved.length / claimed : 0
    area('coverage', Math.min(16, ratio * 20),
      `JD labels were not given — estimated from the claimed skill proof ratio ${profile.skills.proved.length}/${claimed} (cap 16, real coverage will come from the JD pool)`)
  }

  // --- titles/dates 14 ---
  let td = 14
  const tdWhy = []
  for (const g of profile.unexplainedGaps) {
    const cut = g.months >= 10 ? 4 : 2.5
    td -= cut; tdWhy.push(`${g.months}-month unexplained gap (-${cut})`)
  }
  // Reality rule (Aditya, 23 Dec 2026): a role overlapping
  // college/degree is full experience (a last-year job is real)
  // — it is counted in the total, not minus from the score.
  // Overlap only becomes a confirm-question (faultDetector
  // degree_overlap_unlabelled); no cut here.
  const roleOverlaps = profile.overlaps.filter((o) =>
    o.kind === 'role-role' && o.months >= 4)
  if (roleOverlaps.length) {
    td -= 2; tdWhy.push(`${roleOverlaps.length} role-role overlap timeline question (-2)`)
  }
  if (profile.yearsClaimMismatch) { td -= 4; tdWhy.push('years claim date-maths fail (-4)') }
  // If the claim matches total role-time (including degree-overlap) it is right;
  // being more than the months outside the degree is not a fault (reality rule).
  if (!profile.hasCurrentRole && profile.band !== 'fresher') { td -= 1.5; tdWhy.push('no current role (-1.5)') }
  area('titlesDates', td, tdWhy.join('; ') || 'timeline clear, dates match the claim')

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
    `headline ${headline.length} chars${headlineWrap ? ` (longer than cap ${profile.shape.headlineMaxChars}, will wrap)` : ''}, proved tool segments ${provedToolSegs.length}/${toolSegs.length}, summary ${summaryWords} words (band shape ${swMin}-${swMax})${summaryUnproven.length ? `, summary claim without proof: ${summaryUnproven.slice(0, 4).join(', ')}` : ''}`)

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
    `${claimedCount} claimed, ${profile.skills.proved.length} bullet-proved, ${categories.size} categories${basicPresent.length ? `, basic filler: ${basicPresent.join(', ')}` : ''} (claimed will stay in the wall — USP)`)

  // --- layout 7 ---
  const sections = [r.summary, r.roles.length, r.projects.length,
    r.skills.length, r.education.length].filter(Boolean).length
  const pages = options.pages || null
  area('layout',
    sections * 0.8 + (pages === 2 ? 2 : pages === 1 ? (profile.band === 'fresher' ? 2 : 1.5)
      : pages ? 0.5 : 1.2) + (headlineWrap ? 0 : 1),
    `${sections}/5 sections, pages ${pages ?? 'not given'}${headlineWrap ? ', headline wrap' : ''}`)

  // --- education 4 / projects 2 / bolding 1 / length 2 ---
  const edu = r.education[0]
  area('education', edu ? 2 + (edu.degree && edu.school ? 1 : 0) + (edu.dates ? 1 : 0) : 0,
    edu ? `${edu.degree}, ${edu.school} (${edu.dates})` : 'no education section')
  const projLink = r.projects.some((p) => /https?:|github|linkedin/i.test(
    `${p.title} ${p.techStack} ${p.bullets.join(' ')}`))
  area('projects',
    (r.projects.length ? 0.8 : 0) + (projQuant ? 0.7 : 0) + (projLink ? 0.5 : 0),
    `${r.projects.length} projects, quantified bullets ${projQuant}, link ${projLink ? 'yes' : 'no'} (band ${profile.band}, project weight ${profile.shape.projectWeight})`)
  const boldSpans = options.boldSpans || null
  area('bolding', boldSpans === null ? 0.5
    : boldSpans.length / Math.max(1, allBullets.length) >= 2 ? 1
    : boldSpans.length ? 0.7 : 0.3,
    boldSpans === null ? 'bold span data not given — neutral 0.5'
      : `${boldSpans.length} bold spans, ${allBullets.length} bullets (WHY chain rule)`)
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
    evidence: `${noBaseline.length} bullet(s) with % without baseline/period: "${noBaseline[0].slice(0, 110)}"`,
    owner: 'candidate' })
  if (summaryUnproven.length) penalties.push({
    type: 'summary_claim_unproven', points: Math.min(4, summaryUnproven.length),
    evidence: `summary claim without bullet proof: ${summaryUnproven.slice(0, 5).join(', ')}`,
    owner: summaryUnproven.some(isToolLike) ? 'pipeline' : 'candidate' })
  if (profile.yearsClaimMismatch) penalties.push({
    type: 'years_claim_mismatch', points: 6,
    evidence: `"${profile.yearsClaim.raw}" but total ${profile.totalMonths} months from dates`,
    owner: 'pipeline' })
  // No trust penalty on degree-overlap: a job alongside college
  // is real experience, only a confirm-question (reality rule).
  const coreWallOnly = coverageInfo && coverageInfo.provedRatio < 0.65 &&
    coverageInfo.wallOnly.length >= 3
  if (coreWallOnly) penalties.push({
    type: 'core_tool_wall_only', points: 3,
    evidence: `core labels only in the wall: ${coverageInfo.wallOnly.slice(0, 6).join(', ')} (they will stay in the wall, proof in prep verify)`,
    owner: 'candidate' })
  else if (claimedCount > 30 && provedRatio < 0.4) penalties.push({
    type: 'claimed_wall_unproven', points: 2,
    evidence: `only ${profile.skills.proved.length} of ${claimedCount} claimed are bullet-proved (the wall is the USP, trust will come from prep)`,
    owner: 'candidate' })
  const bigGap = profile.unexplainedGaps.find((g) => g.months >= 10)
  if (bigGap) penalties.push({
    type: 'timeline_unexplained', points: 2,
    evidence: `${bigGap.months}-month gap without a reason (${bigGap.after} -> ${bigGap.before})`,
    owner: 'candidate' })
  // A strange/novelty title (Ninja/Wizard/Guru...) earlier quietly passed,
  // and the ladder did not drop either (fault-injection 23 Dec 2026).
  // The title is a candidate claim — the pipeline will not invent a real title;
  // it will go into prep verify; a trust penalty will apply.
  const noveltyTitle = [headline, cur?.role || '']
    .find((t) => /\b(ninja|wizard|guru|rockstar|superstar|synergy|unicorn|evangelist|thought leader)\b/i.test(t))
  if (noveltyTitle) penalties.push({
    type: 'senior_title_inflation', points: 3,
    evidence: `strange title: "${noveltyTitle}" — not a recruiter search word, trust drops`,
    owner: 'candidate' })
  if (roleOverlaps.length) penalties.push({
    type: 'timeline_role_overlap', points: 2,
    evidence: `two roles at the same time: ${roleOverlaps.map((o) => `${o.role} (${o.months} months)`).join('; ')}`,
    owner: 'candidate' })
  const trustPenalty = round1(Math.min(18,
    penalties.reduce((a, p) => a + p.points, 0)))
  const trustAdjustedScore = round1(clamp(checklistScore - trustPenalty, 0, 100))

  // --- caps + ladder ---
  const caps = []
  if (cur && cur.bulletCount >= 3 && cur.quantifiedBullets === 0) caps.push({
    cap: 7, type: 'current_role_no_number',
    reason: `current role ${cur.bulletCount} bullets, 0 numbers — ladder max 7 (candidate fact)` })
  if (coreWallOnly) caps.push({ cap: 7.5, type: 'core_tool_wall_only',
    reason: 'core tool only in the skills wall, no bullet proof — ladder max 7.5' })
  if (bigGap) caps.push({ cap: 7.5, type: 'timeline_unexplained',
    reason: `${bigGap.months}-month timeline gap is not understandable — ladder max 7.5` })
  if (profile.yearsClaimMismatch) caps.push({ cap: 7.5, type: 'years_claim_mismatch',
    reason: 'years claim does not match date-maths — ladder max 7.5' })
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
    evidence: `${cur.role} at ${cur.company} (${cur.dates}) — ${cur.bulletCount} bullets, no number in any of them. First bullet: "${(r.roles.find((x) => x.company === cur.company)?.bullets[0] || '').slice(0, 150)}"`,
    why: 'A recruiter looks at the current role first; without numbers it looks like a list of duties, ladder cap 7.',
    fixOrQuestion: 'In the current role, how many dashboards/reports were made, how many people use them, how much time was saved? 3+ real numbers, at least 1 outcome — this is a candidate fact, the pipeline will not invent it.' })
  if (ctx.headlineWrap) raw.push({
    type: 'headline_wrap', severity: 'medium', section: 'headline',
    owner: 'pipeline', evidence: `"${r.headline}" (${r.headline.length} chars, band cap ${profile.shape.headlineMaxChars})`,
    why: 'The headline wraps into two lines; the six-second scan breaks.',
    fixOrQuestion: 'Pipeline fix: remove the longest positioning segment (the word stays in bullet/wall, coverage does not drop) or keep the tool count within the band cap.' })
  for (const o of ctx.roleOverlaps || []) raw.push({
    type: 'timeline_role_overlap', severity: 'medium', section: 'experience',
    owner: 'candidate', evidence: `two roles at the same time: ${o.role} (${o.months} months overlap)`,
    why: 'Two full-time roles at the same time raise a question on the timeline; if the dates are wrong, the other claims also get discounted.',
    fixOrQuestion: 'What are the real dates of both roles, was one contract/part-time? Confirm in prep; the pipeline will not put any label on the resume.' })
  if (ctx.noveltyTitle) raw.push({
    type: 'senior_title_inflation', severity: 'medium', section: 'headline',
    owner: 'candidate', evidence: `strange title: "${ctx.noveltyTitle}"`,
    why: 'A novelty title does not come up in recruiter search and the seniority claim looks without proof.',
    fixOrQuestion: 'What was the real official title? Confirm in prep and keep that same search title in the headline/role — the pipeline will not invent a title.' })
  for (const seg of ctx.unprovenToolSegs) raw.push({
    type: 'headline_tool_unproven', severity: 'medium', section: 'headline',
    owner: 'pipeline', evidence: `headline segment "${seg}" has no bullet proof`,
    why: 'The headline is a search word; a tool without proof falls at the first question.',
    fixOrQuestion: 'Pipeline fix: remove the segment from the headline; claimed stays in the skills wall (USP).' })
  if (ctx.summaryUnproven.length) raw.push({
    type: 'summary_claim_unproven', severity: 'medium', section: 'summary',
    owner: ctx.summaryUnproven.some(isToolLike) ? 'pipeline' : 'candidate',
    evidence: `summary: "${r.summary.slice(0, 170)}" — without bullet proof: ${ctx.summaryUnproven.slice(0, 5).join(', ')}`,
    why: 'If a summary claim is not found in a bullet, trust drops in the first 6 seconds.',
    fixOrQuestion: ctx.summaryUnproven.some(isToolLike)
      ? 'Pipeline fix: remove the tool without proof from the summary; it stays in the wall.'
      : 'These domain/search words will stay in the summary; keep one real work example for each ready for the prep document.' })
  if (profile.yearsClaimMismatch) raw.push({
    type: 'years_claim_mismatch', severity: 'high', section: 'summary',
    owner: 'pipeline',
    evidence: `"${profile.yearsClaim.raw}" but total ${profile.totalMonths} months (${profile.totalYears} years) from role dates`,
    why: 'A reviewer adds up the dates; if the claim does not match, the other numbers also get discounted.',
    fixOrQuestion: `Pipeline fix: bring the claim down to the date-proved "${profile.yearsClaim.verifiedYears}+ years" or remove it; confirm with the candidate in prep.` })
  const recent = profile.bulletBudgets.find((b) => b.isRecent)
  for (const b of profile.bulletBudgets) {
    if (!b.isRecent && recent && b.actual > recent.actual) raw.push({
      type: 'bullet_balance', severity: 'medium', section: 'experience',
      owner: 'pipeline',
      evidence: `${b.company}: ${b.actual} bullets, current/recent ${recent.company}: ${recent.actual} bullets (budget ${b.budget})`,
      why: 'The old role looks bigger than the current one; the recency proof becomes light.',
      fixOrQuestion: 'Pipeline fix: merge-shrink weak/repeated bullets; metric and unique-skill bullets stay, keywords in the wall.' })
  }
  if (ctx.basicPresent.length) raw.push({
    type: 'basic_skill_filler', severity: 'low', section: 'skills',
    owner: 'pipeline', evidence: `basic filler in the wall: ${ctx.basicPresent.join(', ')}`,
    why: 'A basic thing in the wall makes seniority look smaller.',
    fixOrQuestion: 'Pipeline fix: remove it; if JD-demanded, keep it.' })
  if (ctx.coreWallOnly) raw.push({
    type: 'core_tool_wall_only', severity: 'medium', section: 'skills',
    owner: 'candidate',
    evidence: `core JD labels only in the wall: ${ctx.coverageInfo.wallOnly.slice(0, 8).join(', ')}`,
    why: 'The search gate will pass (USP), but without bullet proof they will fall in the interview; ladder cap 7.5.',
    fixOrQuestion: 'Which of these were used in real work? One example each for the prep document; nothing will be removed from the wall.' })

  // Merge detector faults (keep owner pipeline/candidate separate).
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
        // Never suggest an intern/part-time label (Aditya rule) —
        // remove the detector labelling line and keep a candidate question.
        fixOrQuestion: String(f.confirmQuestion || '')
          .replace(/If overlap roles were internships\/part-time, labelling them resolves most of this\.?/i,
            'Confirm the truth of the overlap in prep; no label will go on the resume.'),
      })
    }
  } catch { /* if the detector fails, the scorer own faults are enough */ }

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
      '| Area | Max | Before (raw) | After (pipeline) | Improvement |',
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

// Improvement loop: pipeline fault fix -> re-score, until pipeline
// faults are zero / coverage drops (USP guard, fix rejected) / progress stops.
export function runImprovementLoop(resume, options = {}) {
  const maxRounds = options.maxRounds ?? 3
  // Default fix: polish (profile-driven) + one critic seat loop
  // (deterministic stand-in; in production this same one small critic
  // call will happen, never a five panel).
  const fix = options.fixPipelineFaults || ((res) => {
    const polished = polishResume(res, {
      jdDemandedSkills: options.jdLabels || [],
      // The claimed list must reach polish, otherwise the merge-back guard
      // stays blind (prefinal-C wiring gap).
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
        note: 'the fix would drop coverage — rejected, loop stopped (USP guard)' }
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
