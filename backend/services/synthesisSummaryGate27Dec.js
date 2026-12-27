/**
 * Synthesis summary gate (27 Dec 2026, critic audit Point 4, Aditya
 * approve 03:25 IST). Diagnosis lane majboot thi par bagal wali
 * synthesis summary (executiveSummary + primaryBottleneck) par critic
 * 0%, gate 0% — sirf JSON parse, template default chup-chaap bhar
 * jata tha bina flag.
 *
 * FLAG-ONLY pehle (audit cons): gate kabhi achhi summary reject/block
 * nahi karta, report rukti nahi. Flag adminFlags mein review severity
 * se jata hai taaki generic summary dikhe, chhupe nahi.
 *
 * Standing rule 03:23 (quality girne par fallback): summary khaali ho
 * ya exact template default ho, tabhi deterministic candidate-specific
 * fallback banta hai (triage ke asal fact se). Fallback tabhi lagta
 * hai jab uska generic score asal summary se behtar ho; warna purani
 * summary hi rehti hai (rollback) aur flag lagta hai. LLM summary ko
 * gate kabhi badalta nahi — sirf flag.
 */
const norm = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9% ]+/g, ' ').replace(/\s+/g, ' ').trim()

// Template/default aur hollow-praise phrase — prompt mein banned the,
// gate ab pakadta hai.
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
  ;(ctx.verifiedSkills || []).slice(0, 15).forEach((s) => push(s, 'skill'))
  ;(ctx.companies || []).forEach((s) => push(s, 'company'))
  ;(ctx.missingSkills || []).forEach((s) => push(s, 'missing_skill'))
  if (ctx.phaseName) push(ctx.phaseName, 'phase')
  // Asal funnel/metric number candidate-specific hai; akela % nahi.
  for (const n of [ctx.calls90d, ctx.totalApps90d, ctx.assessments90d, ctx.metricRatio, ctx.coveragePercentage]) {
    if (Number.isFinite(Number(n)) && Number(n) > 0) toks.push({ s: String(Math.round(Number(n))), kind: 'number', num: true })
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

export function checkSynthesisSummary({ executiveSummary = '', bottleneck = {} } = {}, ctx = {}) {
  const flags = []
  const summary = String(executiveSummary || '').trim()
  const diagnosis = String(bottleneck?.diagnosis || '').trim()
  const pivot = String(bottleneck?.recommendedPivot || bottleneck?.recommended_pivot || '').trim()
  const toks = specificTokens(ctx)
  const summaryTouches = touches(summary, toks)
  const bottleneckTouches = touches(`${bottleneck?.title || ''} ${diagnosis} ${pivot}`, toks)

  if (!summary) flags.push({ type: 'summary_empty', severity: 'review', fix: 'Executive summary khaali hai; deterministic candidate-specific fallback lagao.' })
  else if (summary.split(/\s+/).length < 12) flags.push({ type: 'summary_too_short', severity: 'review', fix: 'Summary 12 shabd se chhoti hai; candidate ke asal cause/skill se 2-3 line banao.' })

  for (const [field, text] of [['executiveSummary', summary], ['bottleneck.diagnosis', diagnosis], ['bottleneck.recommendedPivot', pivot]]) {
    const n = norm(text)
    for (const p of SYNTHESIS_TEMPLATE_PHRASES) {
      if (n.includes(p)) flags.push({ type: 'template_phrase', field, phrase: p, severity: 'review', fix: `"${p}" hatao; candidate ke asal skill/company/funnel number se wahi baat kaho.` })
    }
    if (INTERNAL_ID.test(text)) flags.push({ type: 'internal_id_leak', field, severity: 'review', fix: 'Internal ID hatao, company/project naam se kaho.' })
  }

  // Swap test: role naam akela specific nahi (template default mein bhi
  // hota hai). Kam se kam 2 candidate-specific touch chahiye.
  if (summary && summaryTouches.length < 2) {
    flags.push({ type: 'summary_generic_swap', severity: 'review', touches: summaryTouches.length, fix: 'Summary kisi bhi candidate par lag sakti hai; kam se kam 2 asal detail (skill/company/funnel number) jodo.' })
  }
  if ((diagnosis || pivot) && bottleneckTouches.length < 1) {
    flags.push({ type: 'bottleneck_generic_swap', severity: 'review', touches: 0, fix: 'Bottleneck candidate ke cause se juda nahi; asal funnel/skill number se jodo.' })
  }
  if (diagnosis && pivot && norm(diagnosis) === norm(pivot)) {
    flags.push({ type: 'bottleneck_duplicate', severity: 'review', fix: 'Diagnosis aur pivot ek hi text hai; pivot mein concrete fix + measurable target do.' })
  }

  // Generic score %: har flag wazan, cap 100. Naap ke liye hai, block nahi.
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

export function buildCandidateSpecificSummary(ctx = {}) {
  const role = ctx.targetRole || 'your target role'
  const skills = (ctx.verifiedSkills || []).slice(0, 3)
  const company = (ctx.companies || [])[0]
  const parts = []
  parts.push(skills.length
    ? `For ${role}, your strongest proven skills are ${skills.join(', ')}${company ? `, shown in your work at ${company}` : ''}.`
    : `For ${role}, your resume needs clearer proof of the skills recruiters search for.`)
  if (Number(ctx.totalApps90d) > 0) {
    parts.push(`In the last 90 days you sent ${Math.round(ctx.totalApps90d)} applications and got ${Math.round(ctx.calls90d || 0)} recruiter calls, so the first fix is getting more screens, not more applications.`)
  } else if (Number.isFinite(Number(ctx.metricRatio))) {
    parts.push(`Only ${Math.round(ctx.metricRatio)}% of your bullets carry a number, so adding results to the strongest bullets is the fastest lift.`)
  }
  return parts.join(' ')
}

/**
 * Flag-only apply + quality fallback (03:23 rule).
 * - LLM summary: kabhi badli nahi, sirf flag.
 * - Khaali/exact-template summary: deterministic fallback tabhi jab
 *   generic score behtar ho; warna purani summary (rollback) + flag.
 */
export function applySynthesisSummaryGate({ executiveSummary = '', bottleneck = {}, isTemplateDefault = false } = {}, ctx = {}) {
  const before = checkSynthesisSummary({ executiveSummary, bottleneck }, ctx)
  let summary = executiveSummary
  let fallbackUsed = false
  let rolledBack = false
  const needsFallback = !String(executiveSummary || '').trim() || isTemplateDefault
  if (needsFallback) {
    const candidate = buildCandidateSpecificSummary(ctx)
    const after = checkSynthesisSummary({ executiveSummary: candidate, bottleneck }, ctx)
    // Fallback khud candidate-specific ho (kam se kam 2 touch) aur
    // generic score behtar ho, tabhi lagega; warna rollback.
    if (candidate && after.summaryTouches >= 2 && after.genericScore < before.genericScore) {
      summary = candidate
      fallbackUsed = true
    } else {
      rolledBack = true // fallback behtar nahi, purani achhi haalat rakho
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
  if (rolledBack) adminFlags.push({ kind: 'synthesis_summary_review', severity: 'review', reason: 'fallback_rolled_back', field: 'executiveSummary', action: 'Deterministic fallback generic score mein behtar nahi tha, purani summary rakhi gayi; admin dekhe.' })
  return {
    executiveSummary: summary,
    gate: { ...finalCheck, genericScoreBefore: before.genericScore, fallbackUsed, rolledBack },
    adminFlags,
  }
}
