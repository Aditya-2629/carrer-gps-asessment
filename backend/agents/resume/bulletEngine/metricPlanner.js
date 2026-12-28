/**
 * Deterministic suggested-metric planner (23 Dec 2026).
 *
 * Why this exists: both writer lanes were *asked* to create metrics and
 * both could return addedMetrics=[] everywhere (OpenRouter Haswanth
 * fixture: 18/18 empty). A response-driven resume cannot depend on the
 * model remembering an optional field. Code now selects the strongest
 * metric-weak bullets and, when the writer omitted a metric, appends a
 * modest scope/frequency/time clause sized to the work mechanism.
 *
 * Every planner metric is suggested_unverified, declared in
 * addedMetrics, and carries basis/verify/question/defend for the prep
 * document. It never creates dollar impact, a baseline, an employer
 * fact, or a candidate-only scale claim. Percentage results are used
 * only for a clear optimisation mechanism and only inside the existing
 * resume-wide result cap; scope/time/frequency is preferred.
 */
import { resultClaimTokensIn, RESULT_PERCENT_CAP } from './metricLadder.js'
import { hasMetricNumber } from './metricNumber.js'

const s66 = (v) => (typeof v === 'string' ? v : (typeof v === 'number' && Number.isFinite(v) ? String(v) : '')) // Round66: array bullet text se suggested metric fake nahi
const clean = (s) => s66(s).replace(/[\u00a0\u2000-\u200b\u202f]/g, ' ').replace(/[\u2010\u2011]/g, '-').replace(/\s+/g, ' ').trim()
// Verify11: one density predicate from metricNumber.js (leaf, no cycle).
const hasNumber = (s) => hasMetricNumber(clean(s))
const hasResult = (s) => resultClaimTokensIn(clean(s)).some((c) => !c.scope)
const hasOutcome = (s) => /\b(?:reduc\w*|improv\w*|increas\w*|cut\w*|sav\w*|free\w*|faster|quicker|lower\w*|rais\w*|deliver\w*|enabl\w*|prevent\w*|flag\w*|trac\w*|identif\w*|recommend\w*|optimi[sz]\w*|tune|tuning)\b/i.test(clean(s))

// Cross-candidate variety: deterministic pick from the bullet's own
// text+company, so the same mechanism does not hand every candidate
// the identical suggested size (Claude/critic catch: '6-10 views' in
// three resumes read templated). Floor form (6+) over 'roughly 6-10':
// a range with 'roughly' reads like a guess; a floor is a claim the
// candidate can correct upward to the real count in prep verify.
function pickVariant(bullet, variants) {
  const seed = `${clean(bullet.company)}|${clean(bullet.rewritten || bullet.rewrittenText || bullet.text || bullet.original || '')}`
  let h = 0
  for (let i = 0; i < seed.length; i++) h = ((h * 31) + seed.charCodeAt(i)) >>> 0
  return variants[h % variants.length]
}

// Exported for dev density simulation only (cap-decision evidence);
// production selection stays planSuggestedMetrics with its caps.
export function metricTemplateFor(bullet) { return templateFor(bullet) }
function templateFor(bullet) {
  const t = clean(bullet.rewritten || bullet.rewrittenText || bullet.text || bullet.original || '')
  const low = t.toLowerCase()
  const weekly = /\bweekly|each week|every week\b/.test(low)
  const monthly = /\bmonthly|each month|every month\b/.test(low)
  // Value tail (23 Dec Claude metric review): volume alone ('6-10
  // views') scored weak. Every volume/scope clause must say what the
  // work changed — decision supported, errors/rework caught, time
  // saved, movement flagged — but only where the bullet mechanism
  // supports it. Tail is part of the suggested metric: same prep
  // basis/verify/defence, never presented as candidate fact.
  const decisionTail = /\b(?:hedis|pmpm|total cost of care|quality measures?|value-based)\b/.test(low)
    ? 'used to flag cost and quality-measure movement for business review'
    : /\b(?:business reviews?|management reports?|executive|senior management|stakeholders?)\b/.test(low)
      ? 'used in recurring business reviews to track performance movement'
      : 'supporting recurring operational decisions'

  if (/\b(?:rag|retrieval|embedding|faiss|clinical notes|question answering|q&a)\b/.test(low)) {
    const n = pickVariant(bullet, [25, 30, 40])
    return {
      type: 'evaluation_scope', metric: `${n}+ sample questions`,
      clause: `evaluated against ${n}+ sample questions so answers stay grounded in the source notes`,
      valueTail: 'answers stay grounded in the source notes',
      basis: 'A personal RAG project can be checked on a small labelled question set; a floor of a few dozen questions is a modest evaluation scope, not an enterprise dataset claim.',
    }
  }
  if (/\b(?:scenario|forecast|demand prediction|prediction model|machine learning model)\b/.test(low) && bullet.section === 'projects') {
    const n = pickVariant(bullet, [6, 8, 10])
    return {
      type: 'scenario_scope', metric: `${n}+ scenarios`,
      clause: `comparing ${n}+ demand scenarios before ranking the planning options`,
      valueTail: 'planning options ranked on compared scenarios, not one forecast',
      basis: 'Scenario analysis normally compares a small set of planning cases; a single-digit floor is a defendable personal-project scope.',
    }
  }
  // Turnaround claim with no number (Claude: missed chance) — replace
  // the vague tail with a suggested time metric instead of appending
  // a duplicate clause.
  if (/\bturnaround\b/.test(low) && !hasNumber(t)) {
    const n = pickVariant(bullet, [1, 2])
    return {
      type: 'time_saved', metric: `${n}+ day${n>1?'s':''} faster turnaround`,
      clause: `cutting typical report turnaround by ${n}+ day${n>1?'s':''} for senior management`,
      valueTail: 'faster turnaround for the decision-makers waiting on the report',
      replacePattern: /,?\s*(?:reduc\w*|cut\w*|improv\w*|shorten\w*|lower\w*)[^.,;]*turnaround[^.,;]*/i,
      basis: 'The bullet already claims faster turnaround with no size; a 1-2 day floor is a modest suggested size for a recurring reporting cycle, to be corrected to the real before/after in prep verify.',
    }
  }
  if (/\b(?:automat|manual|streamlin|process improvement)\b/.test(low)) {
    const v = pickVariant(bullet, ['2+ hours a week', '3+ hours a week', '90+ minutes a week'])
    return {
      type: 'time_saved', metric: v,
      clause: `saving ${v} of manual work for exception review`,
      valueTail: 'manual hours freed for exception review',
      basis: 'Automating a recurring manual task commonly saves a few hours weekly; a floor form is modest compared with a heroic percentage claim.',
    }
  }
  if (/\b(?:data dictionary|data definitions|reporting logic|document(?:ing)? (?:data|reporting|definitions)|transformation tests?)\b/.test(low)) {
    const n = pickVariant(bullet, [15, 20, 25])
    return {
      type: 'coverage_scope', metric: `${n}+ core tables and definitions`,
      clause: `covering ${n}+ core tables and definitions so reporting logic stays consistent across teams`,
      valueTail: 'reporting definitions stay consistent across teams',
      basis: 'A maintained data dictionary for one reporting area commonly covers a few dozen core tables/definitions; the floor stays modest and verifiable.',
    }
  }
  if (/\b(?:root cause|exceptions?|anomal|trend|variance|investigat|analy[sz]ed .*trends?)\b/.test(low)) {
    const n = pickVariant(bullet, [6, 8, 10])
    const tail = /\b(?:cost|utilization|hedis|pmpm)\b/.test(low)
      ? 'flagging cost and utilization movement before it reaches month-end reporting'
      : 'catching repeat data issues before they reach reporting'
    return {
      type: 'frequency_scope', metric: `${n}+ recurring patterns a month`,
      clause: `reviewing ${n}+ recurring exception patterns a month, ${tail}`,
      valueTail: tail,
      basis: 'Recurring operational exception review is naturally monthly and pattern-based; a single-digit floor is a small, checkable cadence, and the value tail names what the review prevents.',
    }
  }
  if ((/\b(?:script|pipeline|etl|elt|downstream workflows?)\b/.test(low) && !(/\b(?:dashboards?|reports?|reporting)\b/.test(low) && !/downstream/.test(low))) ||
      (/\bextract\b/.test(low) && /\btransform\b/.test(low))) {
    const n = pickVariant(bullet, [3, 4, 5])
    return {
      type: 'workflow_scope', metric: `${n}+ downstream workflows`,
      clause: `supporting ${n}+ downstream reporting workflows on their recurring refresh cycle`,
      valueTail: 'downstream reporting stays on its refresh cycle',
      basis: 'Extract/transform scripts for one reporting area usually feed a handful of downstream workflows; a small floor avoids an inflated platform claim. Prep verify must name the workflows or drop the number.',
    }
  }
  // A 'reporting' word in a validation/stakeholder bullet does not make
  // artifact_scope apply — they have their own templates below
  // (this was the cause of the type-repeat in the density sim).
  if (/\b(?:dashboards?|reports?|reporting|review pack|kpis?)\b/.test(low) &&
      !/\b(?:validation|reconciliation|profiling|stakeholders?|collaborat\w*|requirements?)\b/.test(low)) {
    const n = weekly ? pickVariant(bullet, [3, 4, 5]) : pickVariant(bullet, [5, 6, 8])
    const metric = weekly ? `${n}+ recurring reports` : `${n}+ recurring views`
    return {
      type: 'artifact_scope', metric,
      clause: weekly
        ? `across a weekly pack of ${n}+ recurring reports, ${decisionTail}`
        : `across ${n}+ recurring reporting views, ${decisionTail}`,
      valueTail: decisionTail,
      basis: 'A recurring operational review pack is normally a small set of reports/views; the floor sizes the artifact scope and the tail names the decision it feeds, without inventing users or money impact.',
    }
  }
  if (/\b(?:quer\w*|optimi[sz]\w*|latency|runtime)\b/.test(low) && /\b(?:optimi[sz]|tune|tuning|performance|latency|runtime|slow)\b/.test(low)) {
    const n = pickVariant(bullet, [15, 20])
    return {
      type: 'time_scope', metric: `${n}%+ faster turnaround`, result: true, value: n,
      clause: `cutting typical query turnaround by ${n}%+ so recurring reports land earlier in the cycle`,
      valueTail: 'reports land earlier in the cycle',
      basis: 'Query optimisation has a direct turnaround mechanism; a floor percentage is a modest suggested result inside the suggested-percent limit, baseline to be confirmed in prep verify.',
    }
  }
  if (/\b(?:test|uat|qa|quality|validation|reconcil)\b/.test(low)) {
    const n = pickVariant(bullet, [15, 20, 25])
    return {
      type: 'check_scope', metric: `${n}+ validation checks`,
      clause: `across ${n}+ validation checks before each reporting cycle, catching data issues before they reach reporting`,
      valueTail: 'data issues caught before reporting',
      basis: 'A reporting QA/UAT pass normally runs a few dozen checks; the floor is a checkable scope, not a defect-rate claim.',
    }
  }
  if (/\b(?:source systems?|data integration|ingest|etl|elt)\b/.test(low) || (/\bintegrat/.test(low) && /\b(?:data|system|api|pipeline)\b/.test(low))) {
    const n = pickVariant(bullet, [3, 4, 5])
    return {
      type: 'system_scope', metric: `${n}+ source systems`,
      clause: `across ${n}+ source systems, keeping reporting data consistent between them`,
      valueTail: 'reporting data consistent across sources',
      basis: 'One integration/reporting area commonly touches a handful of source systems; a small floor is a modest suggested scope.',
    }
  }
  if (/\b(?:stakeholder|partner|collaborat|requirement|workshop|training|mentor)\b/.test(low)) {
    const n = pickVariant(bullet, [6, 8, 10])
    return {
      type: 'audience_scope', metric: `${n}+ stakeholders`,
      clause: `with ${n}+ stakeholders across the affected teams, aligning metric definitions before reporting`,
      valueTail: 'metric definitions aligned before reporting',
      basis: 'Cross-team requirement/stakeholder work usually involves a small named group; a single-digit floor is a defendable audience scope.',
    }
  }
  if (/\b(?:ticket|incident|defect|support request)s?\b/.test(low) && /\b(?:handl|resolv|triag|clos|process)\w*\b/.test(low)) {
    const v = monthly ? pickVariant(bullet, ['30+ cases a month', '40+ cases a month']) : pickVariant(bullet, ['8+ cases a week', '10+ cases a week'])
    return {
      type: 'volume_scope', metric: v,
      clause: `handling ${v}, clearing repeat issues inside the same cycle`,
      valueTail: 'repeat issues cleared inside the same cycle',
      basis: 'Case/ticket work has a natural weekly or monthly volume; the suggested floor is deliberately small and candidate-verifiable.',
    }
  }
  return null
}

// Existing weak metrics (Claude metric review): candidate-original
// numbers stay candidate facts — never silently rewritten into a
// different claim — but each weak shape gets a prep-verify entry with
// the exact question and a reframe/drop rule for the candidate call.
export function auditWeakMetrics(bullets = []) {
  const out = []
  for (const b of bullets || []) {
    const text = clean(b.rewritten || b.rewrittenText || b.text || '')
    if (!text) continue
    const acc = text.match(/(\d+(?:\.\d+)?)%\s*(?:data\s+)?accuracy/i)
    if (acc && !/\b(?:validation checks?|records?|sample|precision|recall|auc|test scenarios?|reconciled)\b/i.test(text)) {
      out.push({
        bulletId: b.bulletId || null, kind: 'accuracy_measure_verify', severity: 'high', candidateAction: 'reframe-or-drop', metric: `${acc[1]}% accuracy`,
        question: `"${acc[1]}% accuracy" names no measure and can read as ${100 - Number(acc[1])}% of records wrong. Ask what was measured (validation pass rate? reconciled records? model precision/recall?), over what sample/period. Reframe to the named measure (e.g. "${acc[1]}% validation pass rate across N checks") or drop the number if the candidate cannot explain it.`,
      })
    }
    const eff = text.match(/(\d+(?:\.\d+)?)%\s*(?:improvement in\s+)?(?:process\s+)?efficiency/i)
    if (eff && !/\b(?:manual|automat|hours?|turnaround|reporting cycle|dashboard|kpi)\b/i.test(text.replace(eff[0], ''))) {
      out.push({
        bulletId: b.bulletId || null, kind: 'vague_efficiency_verify', severity: 'high', candidateAction: 'reframe-or-drop', metric: `${eff[1]}% efficiency`,
        question: `"${eff[1]}% efficiency" does not say what got faster or from what to what. Ask for the mechanism and before/after (hours, cycle days, manual steps). Name the mechanism in the bullet or replace with the time saved; do not keep a bare efficiency percentage.`,
      })
    } else if (eff) {
      out.push({
        bulletId: b.bulletId || null, kind: 'vague_efficiency_verify', severity: 'high', candidateAction: 'reframe-or-drop', metric: `${eff[1]}% efficiency`,
        question: `"${eff[1]}% process efficiency" needs its mechanism named and a before/after the candidate can defend (what cycle, from how long to how long). Confirm on the call; if no before/after exists, convert to the time/effort saved or drop.`,
      })
    }
    const manual = text.match(/manual effort by (\d+(?:\.\d+)?)%/i)
    if (manual) {
      out.push({
        bulletId: b.bulletId || null, kind: 'manual_effort_hours_verify', severity: 'medium',
        candidateAction: 'verify-hours-or-keep-percent', metric: `${manual[1]}% manual effort`,
        question: `Add hours only from candidate-stated baseline: if manual work was H hours/week before, saved = ${manual[1]}% x H x 4.33 hours/month (e.g. H=10 -> about 9 hours/month). Ask H, runs/month and minutes/run; if candidate cannot state H, keep the ${manual[1]}% alone — do not invent hours in the resume.`,
      })
    }
    if (/\bturnaround\b/i.test(text) && !hasNumber(text)) {
      out.push({
        bulletId: b.bulletId || null, kind: 'turnaround_no_number_verify', metric: 'turnaround (no number)',
        question: 'Turnaround improvement claimed with no size. Ask the real before/after (days/hours) and who waited on it; the suggested floor in the resume must be corrected to that or removed.',
      })
    }
  }
  return out
}

function weakness(bullet) {
  const text = clean(bullet.rewritten || bullet.rewrittenText || bullet.text || '')
  if (!text || bullet.isNewAdded) return null
  if (Array.isArray(bullet.addedMetrics) && bullet.addedMetrics.length) return null
  if (hasResult(text)) return null
  if (!hasNumber(text)) return { kind: 'metric_less', score: 100 }
  if (!hasOutcome(text)) return { kind: 'scope_only', score: 70 }
  return null
}

export function scoreMetricFakeRisk(bullets = [], added = []) {
  const list = Array.isArray(bullets) ? bullets : []
  const texts = list.map((b) => clean(b.rewritten || b.rewrittenText || b.text || ''))
  const quantified = texts.filter(hasNumber).length
  const resultClaims = texts.reduce((n, t) => n + resultClaimTokensIn(t).filter((c) => !c.scope).length, 0)
  const typeCounts = {}
  const metricCounts = {}
  for (const a of added) {
    typeCounts[a.type] = (typeCounts[a.type] || 0) + 1
    metricCounts[a.metric] = (metricCounts[a.metric] || 0) + 1
  }
  const repeatedType = Math.max(0, ...Object.values(typeCounts), 0)
  const repeatedMetric = Math.max(0, ...Object.values(metricCounts), 0)
  const roundRanges = added.filter((a) => /\b\d+0\s*-\s*\d+0\b/.test(a.metric)).length
  const guessRanges = added.filter((a) => /\d+\s*-\s*\d+/.test(a.metric)).length
  const volumeNoValue = added.filter((a) => !a.valueTail && !/%|hours|minutes|days/.test(a.metric)).length
  const unsupportedPrecision = added.filter((a) => /\d+%/.test(a.metric) && !/baseline|period|window/i.test(`${a.metricBasis} ${a.metricDefend}`)).length
  const dutyOnly = added.filter((a) => a.weakness === 'metric_less' && a.type === 'audience_scope').length
  const shapeCounts = {}
  for (const a of added) if (a.shape) shapeCounts[a.shape] = (shapeCounts[a.shape] || 0) + 1
  const repeatedShape = Math.max(0, ...Object.values(shapeCounts), 0)
  const plusCount = added.filter((a) => /\d\+/.test(a.metric)).length
  let score = 10
  const reasons = []
  const density = list.length ? quantified / list.length : 0
  if (density > 0.85) { score -= 2; reasons.push(`quantified density ${quantified}/${list.length} bullets is high`) }
  if (resultClaims > RESULT_PERCENT_CAP) { score -= 3; reasons.push(`${resultClaims} result claims exceed cap ${RESULT_PERCENT_CAP}`) }
  if (repeatedType > 3) { score -= repeatedType - 3; reasons.push(`same metric type repeated ${repeatedType} times (cap 3/resume)`) }
  if (repeatedMetric > 1) { score -= 2; reasons.push('exact suggested metric repeated') }
  if (roundRanges > 2) { score -= 1; reasons.push('round-number range pattern repeated') }
  if (unsupportedPrecision) { score -= unsupportedPrecision; reasons.push('percentage without baseline/period defence') }
  if (dutyOnly) { score -= dutyOnly; reasons.push('metric added to duty-only collaboration bullet') }
  if (guessRanges) { score -= guessRanges; reasons.push('range-form metric reads like a guess; floor form preferred') }
  if (volumeNoValue) { score -= volumeNoValue; reasons.push('volume metric without value tail (what changed)') }
  if (repeatedShape > 2) { score -= repeatedShape - 2; reasons.push(`same shape (type|attachment|tail) repeated ${repeatedShape} times (cap 2/resume)`) }
  if (plusCount > 2) { score -= plusCount - 2; reasons.push(`'+' form used ${plusCount} times (cap 2/resume)`) }
  return {
    score: Math.max(0, score), quantifiedBullets: quantified, totalBullets: list.length,
    density: Number(density.toFixed(2)), resultClaims, typeCounts, repeatedType,
    repeatedMetric, repeatedShape, plusCount, roundRanges, guessRanges, volumeNoValue, unsupportedPrecision, dutyOnly, reasons,
    verdict: score >= 8 ? 'low_fake_look_risk' : score >= 6 ? 'watch' : 'fake_look_risk',
  }
}

export function planSuggestedMetrics(bullets = [], { maxNew = 4 } = {}) {
  const list = Array.isArray(bullets) ? bullets : []
  const preserved = list.reduce((n, b) =>
    n + resultClaimTokensIn(clean(b.rewritten || b.rewrittenText || b.text || '')).filter((c) => !c.scope).length, 0)
  let resultSlots = Math.max(0, RESULT_PERCENT_CAP - preserved)
  const signalsFor = (bullet) => {
    const text = clean(bullet.rewritten || bullet.rewrittenText || bullet.text || '')
    return {
      currentRole: bullet.isCurrentRole === true, // Round80
      section: bullet.section || 'experience',
      hasExistingNumber: hasNumber(text),
      hasResultClaim: hasResult(text),
      outcomeLanguage: hasOutcome(text),
      dutyLanguage: /^\b(?:responsible|assisted|helped|worked with|participated|supported)\b/i.test(text),
      namedObjectOrSystem: /\b(?:SQL|Python|Power BI|Snowflake|dbt|Airflow|Excel|Tableau|AWS|Azure|dashboard|pipeline|report|model|dictionary|workflow|system|claims|forecast)\b/i.test(text),
      jdRelevantKeywords: Array.isArray(bullet.addedKeywords) ? bullet.addedKeywords.length : 0,
      defensibleBasisAvailable: Boolean(templateFor(bullet)),
    }
  }
  const candidates = list.map((bullet, order) => {
    const weak = weakness(bullet)
    if (!weak) return null
    const tpl = templateFor(bullet)
    const signals = signalsFor(bullet)
    // Type priority (Claude ranking: scale/time/outcome > checks/
    // coverage/audience) — otherwise a validation-checks bullet took the
    // current role's slot from exception-patterns.
    const typePriority = { time_saved: 12, frequency_scope: 10, artifact_scope: 8,
      evaluation_scope: 8, scenario_scope: 8, workflow_scope: 6, volume_scope: 6,
      system_scope: 4, check_scope: 2, coverage_scope: 2, audience_scope: 0 }[tpl?.type] || 0
    const score = weak.score + typePriority + (signals.currentRole ? 25 : 0)
      + (bullet.section === 'projects' ? -10 : 0)
      + (signals.outcomeLanguage ? 15 : 0)
      + (signals.namedObjectOrSystem ? 10 : 0)
      + Math.min(10, signals.jdRelevantKeywords * 5)
      - (signals.dutyLanguage && tpl?.type === 'audience_scope' ? 20 : 0)
    return { bullet, order, weak, tpl, signals, score }
  }).filter(Boolean).sort((a, b) => b.score - a.score || a.order - b.order)

  const quantifiedRatio = list.length
    ? list.filter((b) => hasNumber(b.rewritten || b.rewrittenText || b.text || '')).length / list.length : 0
  const currentWeak = candidates.some((c) => c.bullet.isCurrentRole)
  const densityCap = quantifiedRatio >= 0.85 ? 1
    : quantifiedRatio >= 0.65 ? 2
    : quantifiedRatio >= 0.45 ? 3 : 4
  const effectiveMaxNew = Math.min(maxNew, densityCap)
  const enriched = []
  const rejected = []
  const prepVerify = []
  const byId = new Map()
  const roleCounts = new Map()
  const typeCounts = new Map()
  const metricCounts = new Map()
  for (const c of candidates) {
    const roleKey = `${c.bullet.section || 'experience'}:${c.bullet.company || c.bullet.bulletId || ''}`
    const roleCap = c.bullet.section === 'projects' ? 1 : c.bullet.isCurrentRole ? 2 : 1
    if (enriched.length >= effectiveMaxNew) {
      rejected.push({ bulletId: c.bullet.bulletId || null, reason: 'resume_density_cap', metric: c.tpl?.metric || null })
      continue
    }
    if ((roleCounts.get(roleKey) || 0) >= roleCap) {
      rejected.push({ bulletId: c.bullet.bulletId || null, reason: 'per_role_cap', metric: c.tpl?.metric || null })
      continue
    }
    if (c.tpl && (typeCounts.get(c.tpl.type) || 0) >= 1) {
      rejected.push({ bulletId: c.bullet.bulletId || null, reason: 'metric_type_repeat_cap', metric: c.tpl.metric, type: c.tpl.type })
      continue
    }
    if (c.tpl && (metricCounts.get(c.tpl.metric) || 0) >= 1) {
      rejected.push({ bulletId: c.bullet.bulletId || null, reason: 'exact_metric_repeat_cap', metric: c.tpl.metric })
      continue
    }
    if (!c.tpl) {
      rejected.push({ bulletId: c.bullet.bulletId || null, reason: 'weak_defence_no_template', metric: null })
      prepVerify.push({
        bulletId: c.bullet.bulletId || null, kind: 'metric_verify',
        question: 'This bullet has no defensible system-made metric from the work described. Ask the candidate for the real scope, frequency, time saved, or result; do not invent one.',
      })
      continue
    }
    if (c.tpl.result && resultSlots <= 0) { rejected.push({ bulletId: c.bullet.bulletId || null, reason: 'result_percent_cap', metric: c.tpl.metric }); continue }
    const originalText = clean(c.bullet.rewritten || c.bullet.rewrittenText || c.bullet.text || '')
    if (originalText.toLowerCase().includes(c.tpl.metric.toLowerCase())) continue
    const rewritten = c.tpl.replacePattern && c.tpl.replacePattern.test(originalText)
      ? `${originalText.replace(/[.;]\s*$/, '').replace(c.tpl.replacePattern, `, ${c.tpl.clause}`)}.`
      : `${originalText.replace(/[.;]\s*$/, '')}, ${c.tpl.clause}.`
    const metric = c.tpl.metric
    const entry = {
      bulletId: c.bullet.bulletId || null,
      section: c.bullet.section || 'experience',
      company: c.bullet.company || '',
      metric, type: c.tpl.type, weakness: c.weak.kind, valueTail: c.tpl.valueTail || null, presentation: 'floor',
      metricStatus: 'suggested_unverified',
      metricBasis: c.tpl.basis,
      metricVerify: `Verify or adjust "${metric}" against the real work before sending; replace it with the candidate's actual scope/frequency/time/result if different.`,
      metricInterviewQuestion: `How did you arrive at ${metric}, over what period, and what was your own contribution?`,
      metricDefend: `Explain the mechanism first, then the suggested size: ${c.tpl.basis} State clearly that the exact number should be corrected to the real count/period if it differs.`,
      source: 'code_metric_planner', decisionScore: c.score, signals: c.signals,
    }
    byId.set(c.bullet, { rewritten, entry })
    enriched.push(entry)
    roleCounts.set(roleKey, (roleCounts.get(roleKey) || 0) + 1)
    typeCounts.set(c.tpl.type, (typeCounts.get(c.tpl.type) || 0) + 1)
    metricCounts.set(c.tpl.metric, (metricCounts.get(c.tpl.metric) || 0) + 1)
    if (c.tpl.result) resultSlots -= 1
  }

  const outBullets = list.map((bullet) => {
    const hit = byId.get(bullet)
    if (!hit) return bullet
    return {
      ...bullet,
      rewritten: hit.rewritten,
      rewrittenText: hit.rewritten,
      text: hit.rewritten,
      addedMetrics: [...new Set([...(bullet.addedMetrics || []), hit.entry.metric])],
      metricStatus: 'suggested_unverified',
      needsMetricConfirmation: true,
      needsConfirmation: true,
      metricBasis: hit.entry.metricBasis,
      metricVerify: hit.entry.metricVerify,
      metricInterviewQuestion: hit.entry.metricInterviewQuestion,
      metricDefend: hit.entry.metricDefend,
      metricNote: 'Suggested metric (unverified): system-made from the work mechanism, disclosed in the preparation document; verify or adjust with the candidate.',
      metricPlanner: hit.entry,
    }
  })
  const addedById = new Map(enriched.map((a) => [a.bulletId, a]))
  const rejectedById = new Map(rejected.map((r) => [r.bulletId, r]))
  const decisions = list.map((bullet) => {
    const id = bullet.bulletId || null
    const text = clean(bullet.rewritten || bullet.rewrittenText || bullet.text || '')
    const hit = addedById.get(id)
    if (hit) return { bulletId: id, decision: 'yes', type: hit.type, metric: hit.metric, basis: hit.metricBasis, decisionScore: hit.decisionScore, signals: hit.signals, reason: 'metric-weak, defensible basis, inside caps' }
    const rej = rejectedById.get(id)
    if (rej) return { bulletId: id, decision: 'no', type: rej.type || null, metric: rej.metric || null, reason: rej.reason, signals: signalsFor(bullet) }
    const reason = bullet.isNewAdded ? 'new_added_bullet_excluded'
      : (bullet.addedMetrics?.length ? 'writer_metric_already_declared'
      : hasResult(text) ? 'already_result_quantified'
      : hasNumber(text) && hasOutcome(text) ? 'already_quantified_with_outcome' : 'not_metric_weak')
    return { bulletId: id, decision: 'no', type: null, metric: null, reason, signals: signalsFor(bullet) }
  })
  prepVerify.push(...auditWeakMetrics(outBullets))
  prepVerify.push(...auditProjectEvidence(outBullets))
  return {
    bullets: outBullets,
    decisions,
    added: enriched,
    rejected,
    prepVerify,
    caps: { perBullet: 1, currentRole: 2, olderRole: 1, projects: 1, wholeResume: effectiveMaxNew, quantifiedRatio: Number(quantifiedRatio.toFixed(2)) },
    distribution: {
      byType: Object.fromEntries(typeCounts),
      byRole: Object.fromEntries(roleCounts),
    },
    fakeRisk: scoreMetricFakeRisk(outBullets, enriched),
    preservedResultPercentCount: preserved,
    resultPercentCap: RESULT_PERCENT_CAP,
    suggestedResultSlotsBefore: Math.max(0, RESULT_PERCENT_CAP - preserved),
  }
}

// Project evidence audit (Claude Sanjana retest: projects 5/10,
// generic, no scale/findings/links). Scale/finding/link come into the resume
// only if the input supports them — never invent. If not in the input,
// prep-verify: ask the candidate for the dataset size, one concrete
// finding, and a link; if not found, keep the project small.
export function auditProjectEvidence(bullets = []) {
  const out = []
  const projects = new Map()
  for (const b of bullets || []) {
    if (b.section !== 'projects') continue
    const key = b.company || b.bulletId || 'project'
    if (!projects.has(key)) projects.set(key, [])
    projects.get(key).push(clean(b.rewritten || b.rewrittenText || b.text || ''))
  }
  for (const [title, texts] of projects) {
    const joined = texts.join(' ')
    const hasScale = /\d/.test(joined)
    const hasFinding = /\b(?:found|finding|identified|showed|revealed|higher|lower|increased|decreased|correlated|segment|rate of)\b/i.test(joined)
    const hasLink = /https?:\/\/|github\.com/i.test(joined)
    if (hasScale && hasFinding) continue
    const missing = [!hasScale && 'dataset scale (rows/records/period)',
      !hasFinding && 'one concrete finding with its number',
      !hasLink && 'a working link (repo/dashboard)'].filter(Boolean)
    out.push({
      bulletId: null, kind: 'project_evidence_verify', metric: title,
      question: `Project "${title}" reads generic: input supports no ${missing.join(', ')}. Ask the candidate for ${missing.join(' and ')}; add only what they supply — never invent scale, findings, or a link. If nothing comes, keep the project short rather than padding it.`,
    })
  }
  return out
}

export default { planSuggestedMetrics, scoreMetricFakeRisk, auditWeakMetrics, auditProjectEvidence }
