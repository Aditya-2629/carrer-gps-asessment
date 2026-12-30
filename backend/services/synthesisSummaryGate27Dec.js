/**
 * Synthesis summary gate (27 Dec 2026, critic audit Point 4, Aditya
 * approved 03:25 IST). The diagnosis lane was strong but the neighbouring
 * synthesis summary (executiveSummary + primaryBottleneck) had critic
 * 0%, gate 0% — only JSON parse; the template default quietly filled
 * in with no flag.
 *
 * FLAG-ONLY first (audit cons): the gate never rejects/blocks a good summary,
 * the report does not stop. The flag goes into adminFlags at review severity
 * so a generic summary is seen, not hidden.
 *
 * Standing rule 03:23 (fallback if quality drops): only if the summary is empty
 * or the exact template default is a deterministic candidate-specific
 * fallback built (from triage's real facts). The fallback is used only
 * if its generic score is better than the real summary's; otherwise the old
 * summary stays (rollback) and a flag is raised. The gate never changes
 * an LLM summary — flag only.
 */
// Resume-summary ship decision (28 Dec lane B): re-exported here so
// reportGeneration, which already imports applySynthesisSummaryGate
// from this module, can resolve what summary ships (good rewrite
// untouched; rewrite failed / needs_rewrite / unrewritten =>
// deterministic rebuild from original facts; original only when a
// rebuild is impossible, with admin flag) without a new import path.
// This is the RESUME summary; the executive-summary gate below stays
// flag-only as approved 27 Dec.
export { resolveSummaryShip, buildDeterministicSummaryRebuild,
  stampShippedSummary, pickShippedSummary, shippedSummarySourceOf }
  from '../agents/resume/synthesis/summaryCritic27Dec.js'

// Round57: array summary String() se asal summary ban ke gate pass
// kar jaata tha, skills/companies string par crash — sirf asal string/list/number.
const strOnly = (v) => (typeof v === 'string' ? v : '')
const arrOnly = (v) => (Array.isArray(v) ? v : [])
const numOnly = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const norm = (t) => strOnly(t).toLowerCase().replace(/[^a-z0-9% ]+/g, ' ').replace(/\s+/g, ' ').trim()

// Template/default and hollow-praise phrases — banned in the prompt,
// now caught by the gate.
export const SYNTHESIS_TEMPLATE_PHRASES = [
  'demonstrates strong foundational technical capabilities',
  'market competency coverage and high upside',
  'high upside in quantified metrics',
  'strong foundational',
  'well positioned to leverage',
  'poised for success',
  'results-driven professional',
  'proven track record',
  'dynamic professional',
  'passionate about',
  'in today s competitive job market',
  'stand out from the crowd',
  'take your career to the next level',
  'unlock your potential',
  'game-changing',
  'cutting-edge',
  'powerhouse',
  'synergistic',
  'seamless',
  'holistic approach',
  'robust skill set',
  'diverse skill set',
  'wide range of skills',
  'various tools and technologies',
  'key interchangeable tools in primary market competency clusters are unverified',
  'resume bullets describe duties rather than measurable business outcomes',
  'restructure bullets using action verb',
]
const INTERNAL_ID = /\b(exp|proj|iss|summary|skills)_\d{3}(_b\d{2})?\b/i

function specificTokens(ctx = {}) {
  const toks = []
  const push = (v, kind) => { const s = norm(v); if (s.length >= 3) toks.push({ s, kind }) }
  arrOnly(ctx.verifiedSkills).slice(0, 15).forEach((s) => push(s, 'skill'))
  arrOnly(ctx.companies).forEach((s) => push(s, 'company'))
  arrOnly(ctx.missingSkills).forEach((s) => push(s, 'missing_skill'))
  if (ctx.phaseName) push(ctx.phaseName, 'phase')
  // A real funnel/metric number is candidate-specific; a lone % is not.
  for (const n of [ctx.calls90d, ctx.totalApps90d, ctx.assessments90d, ctx.metricRatio, ctx.coveragePercentage]) {
    if (numOnly(n) !== null && n > 0) toks.push({ s: String(Math.round(n)), kind: 'number', num: true })
  }
  return toks
}

function touches(text, toks) {
  const n = ` ${norm(text)} `
  const hit = new Set()
  for (const t of toks) {
    if (t.num) { if (new RegExp(`\\b${t.s}\\b`).test(n)) hit.add(t.kind + ':' + t.s) }
    else if (n.includes(` ${t.s} `) || n.includes(` ${t.s}%`) || n.includes(` ${t.s},`)) hit.add(t.kind + ':' + t.s)
  }
  return [...hit]
}

export function checkSynthesisSummary(input = {}, ctxIn = {}) {
  const { executiveSummary = '', bottleneck = {} } = (input && typeof input === 'object' && !Array.isArray(input) ? input : {})
  const ctx = (ctxIn && typeof ctxIn === 'object' && !Array.isArray(ctxIn) ? ctxIn : {})
  const flags = []
  const summary = strOnly(executiveSummary).trim()
  const bn = (bottleneck && typeof bottleneck === 'object' && !Array.isArray(bottleneck) ? bottleneck : {})
  const diagnosis = strOnly(bn.diagnosis).trim()
  const pivot = strOnly(bn.recommendedPivot || bn.recommended_pivot).trim()
  const toks = specificTokens(ctx)
  const summaryTouches = touches(summary, toks)
  const bottleneckTouches = touches(`${strOnly(bn.title)} ${diagnosis} ${pivot}`, toks)

  if (!summary) flags.push({ type: 'summary_empty', severity: 'review', fix: 'The executive summary is empty; use the deterministic candidate-specific fallback.' })
  else if (summary.split(/\s+/).length < 12) flags.push({ type: 'summary_too_short', severity: 'review', fix: 'The summary is shorter than 12 words; write 2-3 lines from the real cause/skill of the candidate.' })

  for (const [field, text] of [['executiveSummary', summary], ['bottleneck.diagnosis', diagnosis], ['bottleneck.recommendedPivot', pivot]]) {
    const n = norm(text)
    for (const p of SYNTHESIS_TEMPLATE_PHRASES) {
      if (n.includes(p)) flags.push({ type: 'template_phrase', field, phrase: p, severity: 'review', fix: `Remove "${p}"; say the same thing with the real skill/company/funnel number of the candidate.` })
    }
    if (INTERNAL_ID.test(text)) flags.push({ type: 'internal_id_leak', field, severity: 'review', fix: 'Remove the internal ID; say it with the company/project name.' })
  }

  // Swap test: a role name alone is not specific. If combined summary + bottleneck
  // touches >= 2, accept cleanly without failing attempt #1 solely on summary wording.
  const combinedTouches = summaryTouches.length + bottleneckTouches.length
  if (summary && summaryTouches.length < 2 && combinedTouches < 2) {
    flags.push({ type: 'summary_generic_swap', severity: 'review', touches: summaryTouches.length, fix: 'The summary could fit any candidate; add at least 2 real details (skill/company/funnel number).' })
  }
  // Combined specificity guard: if summary already carries >= 2 real candidate
  // details (e.g. summaryTouches=9), do NOT throw away the whole synthesis and
  // force a 3x retry + template fallback solely because bottleneck had 0 touches.
  if ((diagnosis || pivot) && bottleneckTouches.length < 1 && summaryTouches.length < 2) {
    flags.push({ type: 'bottleneck_generic_swap', severity: 'review', touches: 0, fix: 'The bottleneck is not tied to the cause of the candidate; tie it with a real funnel/skill number.' })
  }
  if (diagnosis && pivot && norm(diagnosis) === norm(pivot)) {
    flags.push({ type: 'bottleneck_duplicate', severity: 'review', fix: 'Diagnosis and pivot are the same text; give a concrete fix + measurable target in the pivot.' })
  }

  // Generic score %: every flag has weight, cap 100. For measuring, not blocking.
  const weights = { summary_empty: 100, summary_too_short: 40, template_phrase: 25, internal_id_leak: 20, summary_generic_swap: 35, bottleneck_generic_swap: 25, bottleneck_duplicate: 20 }
  const genericScore = Math.min(100, flags.reduce((a, f) => a + (weights[f.type] || 10), 0))
  return {
    pass: flags.length === 0,
    flagOnly: true,
    flags,
    genericScore,
    summaryTouches: summaryTouches.length,
    bottleneckTouches: bottleneckTouches.length,
  }
}

export function buildCandidateSpecificSummary(ctxIn = {}) {
  const ctx = (ctxIn && typeof ctxIn === 'object' && !Array.isArray(ctxIn) ? ctxIn : {})
  const role = strOnly(ctx.targetRole).trim() || 'your target role'
  // Cap to max 2 naturally woven proven skills (never dump a raw 3+ comma keyword list)
  const skills = arrOnly(ctx.verifiedSkills).filter((s) => typeof s === 'string' && s.trim()).slice(0, 2)
  const company = arrOnly(ctx.companies).find((s) => typeof s === 'string' && s.trim())
  const parts = []
  if (skills.length >= 2) {
    parts.push(`${role} experience backed by ${skills[0]} and ${skills[1]}${company ? ` at ${company}` : ''}.`)
  } else if (skills.length === 1) {
    parts.push(`${role} experience backed by ${skills[0]}${company ? ` at ${company}` : ''}.`)
  } else {
    parts.push(`For ${role}, your resume needs clearer proof of the skills recruiters search for.`)
  }
  if (numOnly(ctx.totalApps90d) !== null && ctx.totalApps90d > 0) {
    parts.push(`In the last 90 days you sent ${Math.round(ctx.totalApps90d)} applications and got ${Math.round(numOnly(ctx.calls90d) || 0)} recruiter calls, so the first fix is getting more screens, not more applications.`)
  } else if (numOnly(ctx.metricRatio) !== null) {
    parts.push(`Only ${Math.round(ctx.metricRatio)}% of your bullets carry a number, so adding results to the strongest bullets is the fastest lift.`)
  }
  return parts.slice(0, 3).join(' ')
}

/**
 * Flag-only apply + quality fallback (03:23 rule).
 * - LLM summary: never changed, flag only.
 * - Empty/exact-template summary: deterministic fallback only if the
 *   generic score is better; otherwise the old summary (rollback) + flag.
 */
export function applySynthesisSummaryGate(input = {}, ctx = {}) {
  const { executiveSummary = '', bottleneck = {}, isTemplateDefault = false } =
    (input && typeof input === 'object' && !Array.isArray(input) ? input : {})
  const before = checkSynthesisSummary({ executiveSummary, bottleneck }, ctx)
  let summary = strOnly(executiveSummary)
  let fallbackUsed = false
  let rolledBack = false
  const needsFallback = !strOnly(executiveSummary).trim() || isTemplateDefault === true
  if (needsFallback) {
    const candidate = buildCandidateSpecificSummary(ctx)
    const after = checkSynthesisSummary({ executiveSummary: candidate, bottleneck }, ctx)
    // The fallback itself must be candidate-specific (at least 2 touches) and
    // its generic score better; only then is it used, otherwise rollback.
    if (candidate && after.summaryTouches >= 2 && after.genericScore < before.genericScore) {
      summary = candidate
      fallbackUsed = true
    } else {
      rolledBack = true // fallback not better; keep the old good state
    }
  }
  const finalCheck = checkSynthesisSummary({ executiveSummary: summary, bottleneck }, ctx)
  const adminFlags = finalCheck.flags.map((f) => ({
    kind: 'synthesis_summary_review',
    severity: 'review',
    reason: f.type,
    field: f.field || 'executiveSummary',
    action: f.fix,
  }))
  if (rolledBack) adminFlags.push({ kind: 'synthesis_summary_review', severity: 'review', reason: 'fallback_rolled_back', field: 'executiveSummary', action: 'The deterministic fallback was not better on generic score, so the old summary was kept; admin please look.' })
  return {
    executiveSummary: summary,
    gate: { ...finalCheck, genericScoreBefore: before.genericScore, fallbackUsed, rolledBack },
    adminFlags,
  }
}
