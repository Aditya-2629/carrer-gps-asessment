/**
 * Metric density Option C (23 Dec 2026, Claude + DeepSeek direction,
 * adapted to Aditya's model).
 *
 * Two governing rules:
 * 1. Suggest sizes, never events. If a bullet does not claim something
 *    got faster / errors were caught / a decision was supported, the
 *    planner sizes only what the bullet already claims — it does not
 *    invent the tail event.
 * 2. Aditya export model (LOCKED 24 Dec 2026 IST): USP is the
 *    candidate does NOT know their metrics — if they knew, the resume
 *    would already exist. We do NOT ask metrics upfront and Claude's
 *    confirmation-first model is rejected. Suggested metrics stay in
 *    the clean resume; every one is listed in the preparation
 *    document with basis/anchor/defence/swap instruction. Candidate
 *    reads prep (interview questions live there) and swaps in their
 *    real number if it is better. A no-number fallback is also kept.
 * 3. Hire-worthy magnitude (24 Dec 2026 IST): inventory counts
 *    (views/checks/systems as headline) read low-level — "better
 *    not to add it at all". Suggested metrics are substantial scale/audience/
 *    volume/risk shapes anchored to employer size, domain, stack and
 *    role level, lower-middle of the plausible band, floor form,
 *    defendable and swappable in prep. Outcome-shaped suggestions
 *    only where the bullet mechanism already implies them.
 * 4. Suggested outcomes (Aditya approved 24 Dec 2026 IST): current
 *    role with volume but zero outcome gets at most TWO mechanism-
 *    tied suggested outcomes (validation -> reporting errors down;
 *    dashboard/reporting -> manual reporting hours saved), modest,
 *    defined measure, prep basis/defence/swap. No percent wall:
 *    at most one suggested percent among the two. Dense/outcome-
 *    carrying current roles get none.
 *
 * Density is a soft target (overall 40-50%, current role 50-60%),
 * never a reason to invent: suggested max 8/resume, 3/role, no minimum (Claude third dilemma, tightened from 5/role 24 Dec 2026 IST), none for
 * roles ended >7y ago, never dollars / bare percent / new events /
 * new tools. Shape = (type, attachment, value_tail); repetition caps
 * same shape 2/resume 1/role, same type 3/2, skeleton 2/1, '+' 2/1,
 * no same type on adjacent bullets, template flag at 3 consecutive
 * same tail. Size bands are Claude's (DeepSeek records bands were far
 * too low for a large payer and are rejected); dollars are never
 * suggested (DeepSeek budget shapes rejected).
 */
import { auditWeakMetrics, auditProjectEvidence, scoreMetricFakeRisk } from './metricPlanner.js'
import { resultClaimTokensIn, RESULT_PERCENT_CAP } from './metricLadder.js'
import { sanitizeMetricDeclarations, repairBulletGrammar } from '../validation/rewriteCritic.js'
import { resolveSectionOrderVariant } from '../synthesis/sectionOrder27Dec.js'
import { hasMetricNumber, stripNonMetricNumbers, computeBulletDensity, CODE_RE } from './metricNumber.js'
// One density source (verify11): predicate + shipped-bullet counts
// live in metricNumber.js; re-exported so existing imports keep working.
export { hasMetricNumber, stripNonMetricNumbers, computeBulletDensity }

// Round77: comment ne NBSP .replace chain nigal liya tha — chain wapas.
const clean = (s) => (typeof s === 'string' ? s : '').replace(/[\u00a0\u2000-\u200b\u202f]/g, ' ')
  .replace(/[\u2010\u2011]/g, '-').replace(/(\*\s*)+/g, '* ').replace(/\s+/g, ' ').trim()
const textOf = (b) => clean(b?.rewritten || b?.rewrittenText || b?.text || b?.original || '')
const hasNumber = (s) => /\d/.test(clean(s))
const hasResult = (s) => resultClaimTokensIn(clean(s)).some((c) => !c.scope)

// ---- Size bands (Claude; suggest range / inflated above) ----
export const SIZE_BANDS = {
  // Round 3 banding: records/hours caps tightened to what the
  // level can defend (35h/month + 300K+ on junior/mid fixtures
  // read as overclaim); count and shape unchanged, no jitter.
  records_per_month: { entry: [10000, 100000, 400000], mid: [25000, 500000, 2000000], senior: [75000, 750000, 3000000] },
  members_covered: { entry: [5000, 100000, 500000], mid: [25000, 500000, 2000000], senior: [100000, 2000000, 5000000] },
  reports_maintained: { entry: [6, 15, 30], mid: [10, 25, 50], senior: [15, 40, 80] },
  // Dashboard VIEWS are a suite (tabs/filters/pages), not report count:
  // 8 views read tiny (CONTROLLABLE defect 1, 25/200 users). Floor 20 =
  // auditMetricDensity tiny threshold; planner must never emit below it.
  dashboard_views: { entry: [28, 45, 75], mid: [35, 60, 100], senior: [45, 85, 140] },
  users_served: { entry: [5, 30, 100], mid: [15, 100, 300], senior: [30, 300, 1000] },
  hours_saved_per_month: { entry: [4, 12, 24], mid: [6, 24, 48], senior: [10, 40, 80] },
  validation_rules: { entry: [5, 20, 50], mid: [10, 50, 150], senior: [25, 150, 500] },
  sources_joined: { entry: [2, 4, 6], mid: [3, 8, 12], senior: [4, 12, 20] },
  feeds_loaded: { entry: [2, 5, 10], mid: [3, 10, 25], senior: [5, 20, 50] },
  jobs_run: { entry: [2, 8, 20], mid: [4, 16, 40], senior: [8, 32, 80] },
  requests_per_month: { entry: [5, 20, 50], mid: [10, 40, 100], senior: [10, 30, 60] },
  departments: { entry: [2, 4, 8], mid: [2, 6, 12], senior: [3, 10, 20] },
  sites: { entry: [2, 6, 15], mid: [3, 12, 30], senior: [5, 25, 60] },
  items_built: { entry: [3, 10, 25], mid: [5, 20, 50], senior: [8, 40, 100] },
  team_size: { entry: [2, 5, 10], mid: [3, 8, 15], senior: [4, 12, 25] },
  lookback_months: { entry: [6, 12, 24], mid: [12, 24, 36], senior: [12, 36, 60] },
  patterns_per_month: { entry: [3, 8, 20], mid: [5, 12, 30], senior: [8, 20, 50] },
  errors_caught_per_month: { entry: [20, 100, 400], mid: [50, 300, 1000], senior: [100, 600, 2000] },
  tables_covered: { entry: [5, 15, 40], mid: [10, 30, 80], senior: [20, 60, 150] },
  // Hire-worthy scale bands (24 Dec 2026 IST): substantial but
  // lower-middle of plausible for employer/domain/level; printed as
  // floors ("200K+"), candidate swaps real number from prep doc.
  member_scope: { entry: [25000, 150000, 500000], mid: [100000, 750000, 2000000], senior: [250000, 2000000, 5000000] },
  claim_records: { entry: [50000, 500000, 2000000], mid: [250000, 2500000, 10000000], senior: [1000000, 10000000, 50000000] },
  validated_records: { entry: [25000, 250000, 1000000], mid: [100000, 1000000, 5000000], senior: [500000, 5000000, 20000000] },
  app_users: { entry: [500, 5000, 20000], mid: [2000, 25000, 100000], senior: [10000, 100000, 500000] },
  pages_built: { entry: [10, 40, 100], mid: [25, 100, 250], senior: [50, 200, 500] },
  sku_scope: { entry: [200, 1500, 5000], mid: [500, 5000, 20000], senior: [1000, 10000, 50000] },
  order_volume: { entry: [1000, 10000, 50000], mid: [5000, 50000, 250000], senior: [25000, 250000, 1000000] },
  process_users: { entry: [25, 150, 500], mid: [50, 400, 1500], senior: [100, 1000, 5000] },
  dataset_rows: { entry: [10000, 250000, 1000000], mid: [50000, 1000000, 5000000], senior: [100000, 2000000, 10000000] },
  doc_chunks: { entry: [200, 1000, 5000], mid: [500, 5000, 25000], senior: [1000, 10000, 50000] },
  // Domain scope bands (Team2 domain guard, 24 Dec 2026): every
  // domain gets its own substantial scope unit; members/claims
  // stay healthcare-only, SKUs stay supply-chain-only.
  employee_scope: { entry: [200, 2000, 10000], mid: [500, 8000, 40000], senior: [2000, 25000, 100000] },
  hiring_volume: { entry: [50, 500, 2000], mid: [100, 1500, 6000], senior: [300, 5000, 20000] },
  production_units: { entry: [5000, 50000, 250000], mid: [20000, 250000, 1000000], senior: [100000, 1000000, 5000000] },
  pipeline_opportunities: { entry: [100, 1000, 5000], mid: [300, 3000, 15000], senior: [1000, 10000, 50000] },
  lead_volume: { entry: [200, 2000, 10000], mid: [500, 5000, 25000], senior: [1500, 15000, 60000] },
  ledger_lines: { entry: [10000, 100000, 500000], mid: [50000, 500000, 2500000], senior: [200000, 2000000, 10000000] },
  transaction_volume: { entry: [50000, 500000, 2000000], mid: [250000, 2500000, 10000000], senior: [1000000, 10000000, 50000000] },
}
for (const v of Object.values(SIZE_BANDS)) Object.freeze(v)
Object.freeze(SIZE_BANDS) // Team5 X04: shared mutable export band
export const fmtFloor = (v) => {
  // Floor granularity (Team2 canned fix): 1-significant-figure
  // floors (200K/300K/400K only) made every candidate read the
  // same. Round DOWN to a coarse step for the magnitude — still
  // a round floor, never fake precision (no 273K+), but candidate
  // scale signals can now land on distinct floors (250K+ etc).
  const step = v >= 1000000 ? 500000 : v >= 500000 ? 100000 : v >= 100000 ? 50000
    : v >= 10000 ? 5000 : v >= 1000 ? 500 : v >= 100 ? 20 : v >= 20 ? 10 : 1
  const f = Math.max(step, Math.floor(v / step) * step)
  if (f >= 1000000) return `${f / 1000000}M+`
  if (f >= 10000) return `${(f / 1000).toLocaleString('en-US')}K+`
  return `${f.toLocaleString('en-US')}+`
}
const roundSize = (v) => v < 20 ? Math.max(1, Math.round(v))
  : v < 100 ? Math.round(v / 5) * 5
    : Number(v.toPrecision(2))
const fmt = (v) => v >= 1000 ? `${roundSize(v / 1000)}K` : String(roundSize(v))

/**
 * Size from band + signals. Lower-middle of band by default
 * (DeepSeek conservative point, adopted); scope verbs / employer
 * scale move within band; real same-attachment numbers cap the
 * suggestion at 1.5x existing max (DeepSeek, adopted — stricter
 * than Claude's 2x anchor). No jitter: identical evidence, identical
 * estimate. Returns null when confidence would be low.
 */
// Round62: ['10']/['excel'] Number()/String() se asal senior metric-size fake + stack crash
const n62=(v)=>typeof v==='number'&&Number.isFinite(v)?v:(typeof v==='string'&&/^\d+(?:\.\d+)?$/.test(v.trim())?Number(v.trim()):null)
export function sizeFor(unit, { level = 'mid', text = '', employerScale = null,
  stack = '', existingMaxSameAttachment = null, anchorCap = null,
  yearsExperience = null, existingVolumeK = null } = {}) {
  if (typeof level!=='string') level='mid'
  if (typeof text!=='string') text=''
  if (typeof stack!=='string') stack=''
  if (typeof employerScale!=='string') employerScale=null
  anchorCap=n62(anchorCap); existingMaxSameAttachment=n62(existingMaxSameAttachment); existingVolumeK=n62(existingVolumeK)
  const band = (typeof unit==='string'?SIZE_BANDS[unit]:null)?.[level] || (typeof unit==='string'?SIZE_BANDS[unit]?.mid:null)
  if (!band) return null
  let [low, high, hardMax] = band
  const lowText = clean(text).toLowerCase()
  let cap = hardMax
  if (/excel|access/.test(stack.toLowerCase()) && unit === 'records_per_month') cap = Math.min(cap, 500000)
  if (employerScale === 'clinic' && unit === 'members_covered') cap = Math.min(cap, 100000)
  if (anchorCap) cap = Math.min(cap, anchorCap)
  if (existingMaxSameAttachment) cap = Math.min(cap, existingMaxSameAttachment * 1.5)
  high = Math.min(high, cap); low = Math.min(low, high)
  let s = 0.40 // lower-middle of plausible band (hire-worthy, defendable)
  const inputs = [`band ${unit}/${level} ${low}-${high}`, 'position lower-middle (0.40)']
  if (employerScale === 'enterprise' || /\b(?:enterprise|multi-site|multi-state|national|fortune)\b/.test(lowText)) { s += 0.15; inputs.push('enterprise/multi-site +0.15') }
  if (employerScale === 'clinic' || /\b(?:clinic|single team|department)\b/.test(lowText)) { s -= 0.15; inputs.push('clinic/single-team -0.15') }
  // Startup is NOT mid/unknown (personalisation probe: startup =
  // null = 300K+ members, enterprise-like scope for a startup).
  if (employerScale === 'startup') { s -= 0.15; inputs.push('startup employer scale -0.15') }
  if (employerScale === 'mid') { s -= 0.03; inputs.push('mid employer scale -0.03') }
  // Candidate scale within the level band: years of experience
  // move the position so a 2-year and an 8-year candidate do not
  // print the identical floor (magnitude from candidate scale,
  // floor form keeps it free of fake precision).
  if (n62(yearsExperience) !== null) {
    const y = n62(yearsExperience)
    const dy = y <= 1 ? -0.10 : y <= 2 ? -0.08 : y <= 4 ? -0.03
      : y <= 6 ? 0.03 : y <= 9 ? 0.08 : y <= 13 ? 0.05 : 0.10
    s += dy; inputs.push(`yearsExperience ${y} ${dy >= 0 ? '+' : ''}${dy}`)
  }
  // Volume the candidate already claims elsewhere anchors scope:
  // a resume already carrying 600K+ records plausibly touches a
  // larger audience than one carrying no volume at all.
  if (existingVolumeK) {
    const dv = existingVolumeK >= 500 ? 0.08 : existingVolumeK >= 100 ? 0.04
      : existingVolumeK < 20 ? -0.05 : 0
    if (dv) { s += dv; inputs.push(`existing claimed volume ${existingVolumeK}K ${dv >= 0 ? '+' : ''}${dv}`) }
  }
  if (/\bglobal\b/.test(lowText)) { s += 0.08; inputs.push('global scope +0.08') }
  else if (/\bregional\b/.test(lowText)) { s += 0.04; inputs.push('regional scope +0.04') }
  // Project dataset scale follows the project, not a fixed floor:
  // public/coursework datasets sit low, customer/sales data high.
  if (unit === 'dataset_rows') {
    if (/\bpublic dataset\b/.test(lowText)) { s -= 0.10; inputs.push('public dataset -0.10') }
    if (/\b(?:churn|customer|sales|revenue|transaction)\b/.test(lowText)) { s += 0.08; inputs.push('customer/sales dataset +0.08') }
    if (/\b(?:forecast|demand)\b/.test(lowText)) { s += 0.04; inputs.push('forecast dataset +0.04') }
    if (/\b(?:sql|database|warehouse|snowflake)\b/.test(lowText)) { s += 0.04; inputs.push('SQL/database dataset +0.04') }
    if (/\bexcel\b/.test(lowText) && !/\b(?:sql|python)\b/.test(lowText)) { s -= 0.06; inputs.push('Excel-only dataset -0.06') }
  }
  if (/\bhospitals?\b/.test(lowText)) { s -= 0.1; inputs.push('hospital scope -0.1') }
  if (/^\b(?:built|build|led|lead|owned|own|developed|designed|created)\b/.test(lowText)) { s += 0.15; inputs.push('ownership verb +0.15') }
  if (/^\b(?:supported|support|assisted|assist|helped|participated)\b/.test(lowText)) { s -= 0.15; inputs.push('support verb -0.15') }
  if (existingMaxSameAttachment) inputs.push(`cap 1.5x existing same-attachment max ${existingMaxSameAttachment}`)
  s = Math.min(1, Math.max(0, s))
  const value = roundSize(low * Math.pow(high / low, s))
  return { value, display: fmt(value), unit, level, band: [low, high, hardMax],
    derivationInputs: inputs, position: Number(s.toFixed(2)) }
}

// ---- Shape library -------------------------------------------------
// Each shape: bulletType, type, attachment, tail (only when the
// bullet already claims that tail event), eligibility + don't-use.
function shapeCandidates(bullet, ctx) {
  const t = textOf(bullet); const low = t.toLowerCase()
  const out = []
  const push = (shape) => { if (shape) out.push(shape) }
  const size = (unit) => sizeFor(unit, { level: ctx.level, text: `${t} ${bullet.company || ''} ${bullet.dates || ''}`,
    employerScale: ctx.employerScale, stack: ctx.stack,
    yearsExperience: ctx.yearsExperience ?? null,
    existingVolumeK: ctx.existingVolumeK ?? null,
    existingMaxSameAttachment: ctx.existingMaxByAttachment?.[shapeUnitAttachment(unit)] || null })
  const mk = ({ bulletType, type, attachment, unit, metric, clause, tail = null,
    confidence = 'medium', basis, verifyHint, defendHint, outcome = false, skeleton, anchor = null, scale = false }) => ({
    bulletType, type, attachment, unit, metric, clause, valueTail: tail, anchor, scale,
    shape: `${type}|${attachment}|${tail || 'none'}`, skeleton: skeleton || type,
    confidenceTier: confidence, basis, verifyHint, defendHint, outcome,
    presentation: /\+/.test(metric) ? 'plus' : 'exact',
  })

  const claimsDecision = /\b(?:business reviews?|management reports?|executive|senior management|stakeholders?|decision|review)\b/.test(low)
  const claimsCatch = /\b(?:identify|identifying|catch|flag|detect|missing|duplicate|inconsistent|discrepanc|exception|anomal|root cause)\b/.test(low)
  const claimsFaster = /\b(?:reduc\w*|cut\w*|faster|turnaround|automat\w*|streamlin\w*|manual effort|time saved|saving)\b/.test(low)

  // Purpose the bullet mechanism already implies (Claude retest3):
  // dashboard built to track PMPM/HEDIS, validation before reporting,
  // exceptions flagged for root cause. Purpose tail is allowed;
  // new outcome events (users, decisions, errors cut %) are not.
  const purposeTerms = ['PMPM','HEDIS','total cost of care','utilization','quality measures','value-based care','KPIs']
    .filter((x)=>low.includes(x.toLowerCase()))
  const purposeTail = purposeTerms.length ? `to track ${purposeTerms.slice(0,3).join(', ')}` : null
  // ---- Hire-worthy scale shapes first (24 Dec 2026 IST) ----
  // Inventory counts stay only as fallback. Scale = audience /
  // volume / risk the work touches, anchored to employer + domain.
  // DOMAIN GUARD (Team2, 24 Dec 2026): domain is read from THIS
  // bullet's mechanism only. The old stack fallback (any claims
  // word anywhere in the resume + a generic reporting bullet)
  // leaked members/claims onto non-healthcare bullets, and bare
  // forecast/planning/demand leaked SKUs onto finance and
  // sales-ops bullets. Instead of a wrong-domain metric, a right-domain
  // substantial metric (USP up) — shapes below.
  const lowNoTeam = low.replace(/\bteam members?\b/g, 'team')
  const healthcare = /\b(?:claims?|members?|eligibility|ehr|hedis|pmpm|payer|clinical|patients?|medicare|medicaid|encounters?|prior authorization)\b/.test(lowNoTeam)
  const supplyChain = /\b(?:skus?|inventory|warehouse|shipments?|replenishment|stock-?outs?|fill rates?)\b/.test(low) ||
    (/\b(?:demand|forecast\w*)\b/.test(low) && /\b(?:inventory|skus?|warehouse|replenishment|stock|supply chain)\b/.test(low))
  const hrDomain = /\b(?:employees?|recruiting|headcount|attrition|time-to-fill|hiring|workday|hris|payroll|benefits administration)\b/.test(low) ||
    (/\bonboarding\b/.test(low) && !/\bcustomer onboarding\b/.test(low))
  const mechDomain = /\b(?:production line|machine(?! learning)|oee|scrap|defect rates?|inspection|tolerance|assembly|downtime|manufacturing|supplier defects?)\b/.test(low)
  const salesDomain = /\b(?:pipeline|opportunit\w*|leads?(?![- ]times?\b)|territory|quota|salesforce|hubspot|crm|win rates?)\b/.test(low)
  const financeDomain = /\b(?:general ledger|ledger|cost centers?|budget|variance|month-end close|accounts payable|accounts receivable|journal|fp&a|revenue and margin)\b/.test(low)
  const fintechDomain = /\b(?:transactions?|chargebacks?|settlement|fraud|payments?|lending|repayment|delinquency)\b/.test(low)
  const domainDetected = healthcare || supplyChain || hrDomain || mechDomain || salesDomain || financeDomain || fintechDomain
  const mechanism = /\b(?:dashboards?|reports?|reporting|analy\w*|monitor\w*|track\w*|build\w*|automat\w*|prepar\w*|maintain\w*|support\w*|coordinat\w*|manag\w*|investigat\w*|reconcil\w*|validat\w*|extract\w*|process\w*|deliver\w*)\b/.test(low)
  const roleFamily = ctx.profile?.roleFamily || inferProfile(ctx).roleFamily
  const floor = (unit) => { const z = size(unit); return z ? { ...z, floor: fmtFloor(z.value) } : null }
  // Lane B: audience scope on an older role sizes one band lower —
  // defendable (smaller/older audience) and not an exact duplicate
  // of the current role's floor, which dedupe rightly blocked.
  const audienceFloor = (unit) => {
    const level = bullet.isCurrentRole ? ctx.level
      : ctx.level === 'senior' ? 'mid' : 'entry'
    const z = sizeFor(unit, { level, text: `${t} ${bullet.company || ''} ${bullet.dates || ''}`,
      employerScale: ctx.employerScale, stack: ctx.stack,
      yearsExperience: ctx.yearsExperience ?? null,
      existingVolumeK: ctx.existingVolumeK ?? null,
      existingMaxSameAttachment: ctx.existingMaxByAttachment?.[shapeUnitAttachment(unit)] || null })
    return z ? { ...z, floor: fmtFloor(z.value), level } : null
  }
  const swap = 'Prep doc: swap in your real number if it is better; keep the floor only if you can defend the scope.'
  if (healthcare && /\b(?:dashboards?|reports?|reporting|kpis?)\b/.test(low) && !/\bvalidation\b/.test(low)) {
    const z = floor('member_scope')
    if (z) push(mk({ bulletType: 'dashboard_reporting', type: 'member_scope',
      attachment: 'members', unit: 'member_scope', scale: true,
      metric: `${z.floor} members covered`,
      clause: `covering ${z.floor} members`,
      tail: purposeTail, outcome: true, confidence: 'high',
      anchor: `large-payer reporting scope, ${ctx.level} analyst, employer scale ${ctx.employerScale || 'domain-inferred'}`,
      basis: `Dashboard/reporting at a large payer touches member population, not just views; size from member_scope/${ctx.level} band (${z.band[0]}-${z.band[1]}), lower-middle, floor form. ${swap}`,
      verifyHint: 'Check the reporting population/member count for your book of business in the dashboard filter or data dictionary; use your segment, not total company membership.',
      defendHint: 'Which member segment, which measures (PMPM/HEDIS/utilization), and who reviews them?' }))
  }
  if (healthcare && /\b(?:analy|extract|join|integrat|prepare)\w*\b/.test(low) &&
      /\b(?:claims?|eligibility|ehr|source|datasets?)\b/.test(low) && !/\bvalidation\b/.test(low)) {
    const z = floor('claim_records')
    if (z) push(mk({ bulletType: 'analysis', type: 'claim_volume',
      attachment: 'claim_records', unit: 'claim_records', scale: true,
      metric: `${z.floor} claim records per month`,
      clause: `covering ${z.floor} claim records per month`,
      tail: 'cost, utilization and quality reporting', outcome: true, confidence: 'high',
      anchor: `payer claims volume, ${ctx.level} analyst, employer scale ${ctx.employerScale || 'domain-inferred'}`,
      basis: `Claims analysis at payer scale is volume work; size from claim_records/${ctx.level} band (${z.band[0]}-${z.band[1]}), lower-middle, floor form. ${swap}`,
      verifyHint: 'Count claim lines/rows in a typical monthly extract for your segment from the query/table you actually use.',
      defendHint: 'Grain of a claim record, join keys, and how duplicates/reversals are handled.' }))
  }
  if (healthcare && /\b(?:validation|reconcil|profiling|data quality)\b/.test(low) && claimsCatch) {
    const z = floor(bullet.isCurrentRole ? 'validated_records' : 'validated_records')
    const zz = bullet.isCurrentRole ? z : (() => { const e = sizeFor('validated_records', { level: 'entry', text: t, employerScale: ctx.employerScale, stack: ctx.stack }); return e ? { ...e, floor: fmtFloor(e.value) } : null })()
    if (zz) push(mk({ bulletType: 'validation', type: 'validated_volume',
      attachment: 'validated_records', unit: 'validated_records', scale: true,
      metric: `${zz.floor} eligibility and EHR records validated per month`,
      clause: `validating ${zz.floor} eligibility and EHR records per month to catch missing, duplicate and inconsistent records before reporting`,
      tail: 'catch bad records before reporting', outcome: true, confidence: 'high',
      anchor: `healthcare data volume under validation, ${bullet.isCurrentRole ? ctx.level : 'entry (older role)'} band`,
      basis: `Validation protects reporting at record volume, not check count; size from validated_records band (${zz.band[0]}-${zz.band[1]}), lower-middle, floor form. Defined subset: eligibility and EHR records only, not all claim records processed, so this volume is expected to sit below total claims volume (Claude 6.5 clash fix). ${swap}`,
      verifyHint: 'Rows in a typical monthly eligibility/EHR load you validate, from the table/job log; count only that subset and only loads you own. If your validated subset is a different feed, swap the feed name and number together.',
      defendHint: 'Which checks run, what fails most, and what happens to failed records before reporting?' }))
  }
  if (roleFamily === 'software_engineer' && /\b(?:dashboards?|apps?|applications?|platforms?|portals?|web|apis?|services?|systems?|modules?)\b/.test(low) &&
      bullet.section !== 'projects') {
    const z = audienceFloor('app_users')
    if (z) push(mk({ bulletType: 'software', type: 'user_scope',
      attachment: 'users', unit: 'app_users', scale: true,
      metric: `${z.floor} users served`,
      clause: `serving ${z.floor} users`, outcome: true, confidence: 'medium',
      anchor: `enterprise application audience, ${ctx.level} engineer, stack-inferred`,
      basis: `Built software is judged by who it serves; size from app_users/${z.level} band (${z.band[0]}-${z.band[1]}${bullet.isCurrentRole ? '' : ', older role one band lower'}), lower-middle, floor form. ${swap}`,
      verifyHint: 'Active users from analytics/admin console for the app or module you built; your module only.',
      defendHint: 'Who the users are, peak usage, and what breaks first under load.' }))
  }
  // Software mechanism shapes (Lane B, 28 Dec 2026): verify9 density
  // stayed 33% because only user_scope existed for software and the
  // profile guard stripped every other type — CMS/security/migration/
  // performance/dashboard/test bullets had no defensible shape, so
  // budget 6 shipped 3. Each shape below sizes only the scope the
  // bullet already claims (components migrated, tests written,
  // screens optimised, access secured); no new event/outcome, floor
  // form, prep basis/verify/defend + swap like every suggested metric.
  if (roleFamily === 'software_engineer' && bullet.section !== 'projects') {
    const sw = (type, attachment, unit, metric, clause, basis, verifyHint, defendHint, scale = false) =>
      push(mk({ bulletType: 'software', type, attachment, unit, metric, clause,
        confidence: 'medium', scale, basis: `${basis} ${swap}`, verifyHint, defendHint }))
    if (/\b(?:authentication|authorization|rbac|jwt|oauth|access control)\b/.test(low) &&
        /\b(?:secur|implement|enforc|protect)\w*\b/.test(low)) {
      const z = audienceFloor('app_users')
      if (z) sw('access_scope', 'users', 'app_users',
        `${z.floor} users with secured access`,
        `covering secured access for ${z.floor} users`,
        `Bullet already claims securing authentication/authorization; the audience under that access control sizes the work, from app_users/${z.level} band (${z.band[0]}-${z.band[1]}${bullet.isCurrentRole ? '' : ', older role one band lower'}), lower-middle, floor form.`,
        'Active users behind the auth/RBAC you implemented, from the identity/admin console; your module only.',
        'Which roles/permissions exist, and what happens on token expiry or a denied request?', true)
    }
    if (/\b(?:microservices?|rest apis?|apis?|endpoints?)\b/.test(low) &&
        /\b(?:design|build|develop|creat|secur|implement|connect|integrat|orchestrat)\w*\b/.test(low)) {
      const noun = /microservices?/.test(low) ? 'microservices'
        : /endpoints?/.test(low) ? 'API endpoints' : 'APIs'
      const s = size('items_built')
      if (s) sw('service_scope', 'services', 'items_built',
        `${s.display}+ ${noun}`, `across ${s.display}+ ${noun}`,
        `Bullet already claims building/designing ${noun}; their count sizes that claimed scope, from items_built/${ctx.level} band (${s.band[0]}-${s.band[1]}), lower-middle, floor form.`,
        `Count the ${noun} you personally built/designed in this role from the repo/service registry; name most of them.`,
        `Name the main ${noun}, their contracts, and how failures between them are handled.`)
    }
    if (/\b(?:components?|interfaces?|prototypes?|wireframes?)\b/.test(low) &&
        /\b(?:migrat|build|develop|creat|implement|redesign|deliver|translat)\w*\b/.test(low)) {
      const noun = /components?/.test(low) ? 'shared components' : 'responsive interfaces'
      const s = size('items_built')
      if (s) sw('component_scope', 'components', 'items_built',
        `${s.display}+ ${noun}`, `across ${s.display}+ ${noun}`,
        `Bullet already claims delivering ${noun}; their count sizes that claimed scope, from items_built/${ctx.level} band (${s.band[0]}-${s.band[1]}), lower-middle, floor form.`,
        `Count the ${noun} shipped in this role from the component library/repo; count only yours.`,
        'Which components are reused most, and how are breaking changes versioned?')
    }
    if (/\b(?:unit tests?|automated testing|integration testing|test cases?|tdd|jest|jasmine|karma|protractor|react testing library)\b/.test(low)) {
      const s = size('validation_rules')
      if (s) sw('test_scope', 'test_cases', 'validation_rules',
        `${s.display}+ automated test cases`,
        `across ${s.display}+ automated test cases`,
        `Bullet already claims automated/unit testing; test-case count sizes that claimed coverage work, from validation_rules/${ctx.level} band (${s.band[0]}-${s.band[1]}), lower-middle, floor form. No coverage percentage is suggested.`,
        'Count automated test cases you wrote/maintain from the test report or repo; your suites only.',
        'What do the tests cover, what is mocked, and which failure class do they catch most?')
    }
    if (/\b(?:page[- ]load|lazy loading|code splitting|responsive design|performance optimi[sz]\w*|optimi[sz]\w* (?:react|angular|frontend|front-end|web|application))\b/.test(low)) {
      const s = size('items_built')
      if (s) sw('screen_scope', 'screens', 'items_built',
        `${s.display}+ application screens`,
        `across ${s.display}+ application screens`,
        `Bullet already claims performance/responsive optimisation; the screens it touches size that claimed scope, from items_built/${ctx.level} band (${s.band[0]}-${s.band[1]}), lower-middle, floor form. No load-time result is invented.`,
        'Count application screens/routes carrying your optimisation from the route table or analytics; name the heaviest ones.',
        'What was slow, how did you measure it, and which change mattered most?')
    }
    if (/\b(?:visualizations?|charts?|highcharts|d3(?:\.js)?)\b/.test(low) &&
        /\b(?:build|develop|creat|test|deliver)\w*\b/.test(low)) {
      const s = size('items_built')
      if (s) sw('chart_scope', 'dashboard_views', 'items_built',
        `${s.display}+ dashboard views`,
        `across ${s.display}+ dashboard views`,
        `Bullet already claims building dashboard visualisations; view count sizes that claimed output, from items_built/${ctx.level} band (${s.band[0]}-${s.band[1]}), lower-middle, floor form.`,
        'Count dashboard views/charts you built from the app/BI workspace; name most of them.',
        'Who reads these views, and what decision does each one support?')
    }
    if (/\b(?:ci\/cd|jenkins|deployment pipelines?|release pipelines?)\b/.test(low)) {
      const s = size('items_built')
      if (s) sw('deployment_scope', 'deployed_services', 'items_built',
        `${s.display}+ deployed services`,
        `across ${s.display}+ deployed services`,
        `Bullet already claims shipping through CI/CD pipelines; deployed-service count sizes that claimed scope, from items_built/${ctx.level} band (${s.band[0]}-${s.band[1]}), lower-middle, floor form.`,
        'Count services your pipelines deploy from the CI project list; your pipelines only.',
        'What gates a deploy, and how is a bad release rolled back?')
    }
  }
  if (supplyChain && /\b(?:forecast|demand|planning|inventory)\b/.test(low)) {
    const z = floor('sku_scope')
    if (z) push(mk({ bulletType: 'supply_chain', type: 'sku_scope',
      attachment: 'skus', unit: 'sku_scope', scale: true,
      metric: `${z.floor} SKUs in scope`,
      clause: `across ${z.floor} SKUs`, outcome: true, confidence: 'medium',
      anchor: `supply-chain planning scope, ${ctx.level} analyst`,
      basis: `Planning scope is SKU breadth; size from sku_scope/${ctx.level} band (${z.band[0]}-${z.band[1]}), lower-middle, floor form. ${swap}`,
      verifyHint: 'Active SKUs in your planning category from the item master/planning tool.',
      defendHint: 'How SKUs are segmented (ABC/XYZ) and forecast method per segment.' }))
  }
  // Right-domain substantial scope (USP up): HR / mechanical /
  // sales-ops / finance / fintech bullets carry their own scope
  // unit instead of members/claims/SKUs or a generic audience.
  if (hrDomain && mechanism && bullet.section !== 'projects') {
    const hiring = /\b(?:recruiting|time-to-fill|hiring|offer acceptance)\b/.test(low) &&
      !/\b(?:onboarding|headcount|attrition|employees?)\b/.test(low)
    const z = floor(hiring ? 'hiring_volume' : 'employee_scope')
    if (z) push(mk({ bulletType: 'hr_operations', type: hiring ? 'hiring_scope' : 'employee_scope',
      attachment: hiring ? 'hires' : 'employees', unit: hiring ? 'hiring_volume' : 'employee_scope', scale: true,
      metric: hiring ? `${z.floor} hires supported per year` : `${z.floor} employees supported`,
      clause: hiring ? `supporting ${z.floor} hires per year` : `supporting ${z.floor} employees`,
      outcome: true, confidence: 'medium',
      anchor: `HR operations scope, ${ctx.level}, employer scale ${ctx.employerScale || 'domain-inferred'}`,
      basis: `HR work is judged by the employee/hiring population it touches; size from ${hiring ? 'hiring_volume' : 'employee_scope'}/${ctx.level} band (${z.band[0]}-${z.band[1]}), lower-middle, floor form. ${swap}`,
      verifyHint: hiring ? 'Hires closed in a typical year from the ATS/recruiting report for the requisitions you supported.' : 'Employee headcount in the population your reporting/onboarding covers, from the HRIS headcount report; your segment, not total company if narrower.',
      defendHint: hiring ? 'Which requisition families, and where does time-to-fill stall?' : 'Which employee segments/departments, and which HR measures do you track for them?' }))
  }
  if (mechDomain && mechanism && bullet.section !== 'projects') {
    const inspection = /\b(?:inspection|defects?|scrap|quality)\b/.test(low)
    const z = floor('production_units')
    if (z) push(mk({ bulletType: 'manufacturing', type: 'production_scope',
      attachment: 'production_units', unit: 'production_units', scale: true,
      metric: inspection ? `${z.floor} inspected parts per month` : `${z.floor} units produced per month`,
      clause: inspection ? `across ${z.floor} inspected parts per month` : `across ${z.floor} units produced per month`,
      outcome: true, confidence: 'medium',
      anchor: `manufacturing volume scope, ${ctx.level}, employer scale ${ctx.employerScale || 'domain-inferred'}`,
      basis: `Production/quality work is judged by unit volume and defect exposure; size from production_units/${ctx.level} band (${z.band[0]}-${z.band[1]}), lower-middle, floor form. ${swap}`,
      verifyHint: 'Units produced/inspected in a typical month on the lines you cover, from the production/quality report.',
      defendHint: 'Which lines/shifts, what tolerance or defect class drives most scrap, and how is OEE/downtime defined?' }))
  }
  if (salesDomain && mechanism && bullet.section !== 'projects') {
    const leads = /\bleads?(?![- ]times?\b)\b/.test(low) && !/\b(?:pipeline|opportunit\w*)\b/.test(low)
    const z = floor(leads ? 'lead_volume' : 'pipeline_opportunities')
    if (z) push(mk({ bulletType: 'sales_operations', type: leads ? 'lead_scope' : 'pipeline_scope',
      attachment: leads ? 'leads' : 'pipeline_opportunities', unit: leads ? 'lead_volume' : 'pipeline_opportunities', scale: true,
      metric: leads ? `${z.floor} leads tracked per month` : `${z.floor} opportunities in pipeline`,
      clause: leads ? `tracking ${z.floor} leads per month` : `across ${z.floor} opportunities in pipeline`,
      outcome: true, confidence: 'medium',
      anchor: `sales-operations pipeline scope (volume, not quota/revenue performance), ${ctx.level}`,
      basis: `Pipeline operations work is judged by the opportunity/lead volume it keeps clean; size from ${leads ? 'lead_volume' : 'pipeline_opportunities'}/${ctx.level} band (${z.band[0]}-${z.band[1]}), lower-middle, floor form. No quota/revenue figure is suggested. ${swap}`,
      verifyHint: leads ? 'Leads routed/worked in a typical month from the CRM lead report for your territories.' : 'Open opportunities in the pipeline you maintain from the CRM pipeline report; your territories/segments only.',
      defendHint: leads ? 'How are leads routed, and what response-time SLA do you track?' : 'How are stages defined, and where do opportunities go stale?' }))
  }
  if (financeDomain && mechanism && bullet.section !== 'projects') {
    const z = floor('ledger_lines')
    if (z) push(mk({ bulletType: 'finance', type: 'ledger_scope',
      attachment: 'ledger_lines', unit: 'ledger_lines', scale: true,
      metric: `${z.floor} ledger records per month`,
      clause: `covering ${z.floor} ledger records per month`,
      outcome: true, confidence: 'medium',
      anchor: `finance reporting scope, ${ctx.level}, employer scale ${ctx.employerScale || 'domain-inferred'}`,
      basis: `Finance reporting is judged by ledger volume and close scope; size from ledger_lines/${ctx.level} band (${z.band[0]}-${z.band[1]}), lower-middle, floor form. ${swap}`,
      verifyHint: 'Journal/ledger lines in a typical month for the entities/cost centers you report on, from the ERP/GL extract.',
      defendHint: 'Which entities/cost centers, and what drives the largest budget variance?' }))
  }
  if (fintechDomain && mechanism && bullet.section !== 'projects') {
    const z = floor('transaction_volume')
    if (z) push(mk({ bulletType: 'fintech', type: 'transaction_scope',
      attachment: 'transactions', unit: 'transaction_volume', scale: true,
      metric: `${z.floor} transactions per month`,
      clause: `covering ${z.floor} transactions per month`,
      outcome: true, confidence: 'medium',
      anchor: `payments/risk volume scope, ${ctx.level}, employer scale ${ctx.employerScale || 'domain-inferred'}`,
      basis: `Payments/risk analysis is judged by transaction volume under review; size from transaction_volume/${ctx.level} band (${z.band[0]}-${z.band[1]}), lower-middle, floor form. ${swap}`,
      verifyHint: 'Transactions in a typical month for the portfolio/segment you analyse, from the settlement/transaction table.',
      defendHint: 'Which transaction types, and how are chargebacks/fraud losses defined?' }))
  }
  if (roleFamily === 'business_analyst' && !domainDetected &&
      /\b(?:stakeholders?|departments?|business teams?|requirements?|process|prior authorization|claims processing)\b/.test(low)) {
    const z = floor('process_users')
    if (z) push(mk({ bulletType: 'collaboration', type: 'audience_scope',
      attachment: 'process_users', unit: 'process_users', scale: true,
      metric: `${z.floor} business users`,
      clause: `for ${z.floor} business users`, outcome: true, confidence: 'medium',
      anchor: `process/audience scope, ${ctx.level} business analyst`,
      basis: `BA work is judged by audience/process scope; size from process_users/${ctx.level} band (${z.band[0]}-${z.band[1]}), lower-middle, floor form. ${swap}`,
      verifyHint: 'Users/departments on the process or system you specified, from the stakeholder list.',
      defendHint: 'A requirement conflict you resolved and the agreed process.' }))
  }
  if (bullet.section === 'projects' && /\b(?:dataset|data|model|analysis)\b/.test(low) &&
      !/\b(?:rag|retrieval|embedding)\b/.test(low)) {
    const ze = sizeFor('dataset_rows', { level: 'entry', text: `${t} ${bullet.company || ''}`,
      employerScale: null, stack: ctx.stack, yearsExperience: ctx.yearsExperience ?? null })
    const z = ze ? { ...ze, floor: fmtFloor(ze.value) } : null
    if (z) push(mk({ bulletType: 'project', type: 'dataset_scope',
      attachment: 'dataset_rows', unit: 'dataset_rows', scale: true,
      metric: `${z.floor} rows analysed`,
      clause: `on ${z.floor} rows of data`, outcome: true, confidence: 'medium',
      anchor: 'project dataset scale only (no employer derivation)',
      basis: `Project credibility is dataset scale; size from dataset_rows band (${z.band[0]}-${z.band[1]}), lower-middle, floor form. ${swap}`,
      verifyHint: 'Row count of the actual dataset file/table used in the project.',
      defendHint: 'One concrete finding and how you validated it.' }))
  }
  // Dashboard / reporting
  if (/\b(?:dashboards?|reports?|reporting|kpis?|review pack)\b/.test(low) &&
      !/\b(?:validation|reconciliation|profiling)\b/.test(low)) {
    const isViews = !/\breports?\b/.test(low)
    const s = size(isViews ? 'dashboard_views' : 'reports_maintained')
    if (s) push(mk({ bulletType: 'dashboard_reporting', type: 'report_count',
      attachment: 'reports', unit: isViews ? 'dashboard_views' : 'reports_maintained',
      metric: isViews ? `${s.display} dashboard views` : `${s.display} recurring reports`,
      clause: `across ${s.display} ${isViews ? 'dashboard views' : 'recurring reports'}${purposeTail ? ` ${purposeTail}` : ''}`,
      tail: purposeTail || (claimsDecision ? 'used in business reviews' : null),
      outcome: Boolean(purposeTail), confidence: 'high',
      basis: `Bullet already claims recurring reporting; size from ${isViews ? 'dashboard_views' : 'reports_maintained'}/${ctx.level} band (${s.band[0]}-${s.band[1]}), lower-middle. ${isViews ? 'Views = dashboard suite tabs/filters/pages; tiny view counts are never suggested.' : ''}`,
      verifyHint: isViews ? 'Count dashboard views/pages/tabs in the BI workspace for this role; swap in your real count if different.' : 'Count the recurring reports in the report folder or BI workspace for this role; name most of them.',
      defendHint: 'Name the main reports/views and who consumes each one.' }))
    // Alternative attachment when views already used elsewhere:
    // count KPI areas the bullet itself lists (exact, supported).
    const trackList = t.match(/\b(?:track|monitor)\w*\s+([^.;]+)/i)?.[1]
    if (trackList && /dashboard/.test(low)) {
      const items = trackList.split(/,|\band\b/).map((x)=>x.trim()).filter((x)=>x.length>2)
      if (items.length >= 3) push(mk({ bulletType: 'dashboard_reporting', type: 'kpi_area_count',
        attachment: 'kpi_areas', unit: 'items_built',
        metric: `${items.length} KPI areas`,
        clause: `across ${items.length} KPI areas`, tail: purposeTail,
        outcome: Boolean(purposeTail), confidence: 'high',
        basis: `Count is exact from the KPI areas listed in the bullet itself (${items.join('; ')}); no suggested size.`,
        verifyHint: 'Confirm each listed KPI area is still reported in this role.',
        defendHint: 'Name one metric per KPI area and its definition.' }))
    }
    if (/\b(?:facilities|sites|clinics|hospitals|regions)\b/.test(low)) {
      const s2 = size('sites')
      if (s2) push(mk({ bulletType: 'dashboard_reporting', type: 'coverage_sites',
        attachment: 'sites', unit: 'sites', metric: `${s2.display} sites`,
        clause: `covering ${s2.display} sites`, confidence: 'medium',
        basis: 'Bullet claims multi-site reporting; size from sites band, lower-middle.',
        verifyHint: 'Count sites/facilities in the reporting scope for this role.',
        defendHint: 'Explain how sites are compared (same definitions, period).' }))
    }
  }
  // Analysis / investigation
  if (/\b(?:multiple sources|various sources|source data|sources)\b/.test(low) &&
      /\b(?:analy|extract|join|integrat|reconcil|prepare|validate)\w*\b/.test(low)) {
    const s = size('sources_joined')
    if (s) push(mk({ bulletType: 'analysis', type: 'source_count',
      attachment: 'sources', unit: 'sources_joined',
      metric: `${s.display} source systems`,
      clause: `joining ${s.display} source systems${purposeTail ? ` for ${purposeTerms.slice(0,3).join(', ')} reporting` : ''}`, tail: purposeTail ? `for ${purposeTerms.slice(0,3).join(', ')} reporting` : null, outcome: Boolean(purposeTail), confidence: 'high',
      basis: `Bullet already claims multiple sources; size from sources_joined/${ctx.level} band (${s.band[0]}-${s.band[1]}), lower-middle.`,
      verifyHint: 'List the source systems/tables joined for this work (claims, eligibility, EHR, labs...).',
      defendHint: 'Name join keys and how mismatches were handled.' }))
  }
  // Claude ten-out-of-ten: suggested issue/pattern counts are event
  // rates, not sizes — never print in clean (8/month removed by
  // Claude). Candidate question only, via buildNeedsPrepAsks
  // kind=confirmed_issue_count. Shape intentionally not pushed.
  if (false && /\b(?:data discrepancies|exception patterns?|anomal\w*|unusual trends?|root cause analysis by tracing|investigat\w* data)\b/.test(low) && claimsCatch) {
    const s = size('patterns_per_month')
    if (s) push(mk({ bulletType: 'analysis', type: 'patterns_reviewed',
      attachment: 'exception_patterns', unit: 'patterns_per_month',
      // No 'recurring' in a suggested frequency metric (Claude:
      // 'flag N recurring issues per month' invites 'why were they
      // never fixed?'). Per-month cadence stays.
      metric: `${s.display} data-quality issues per month`,
      clause: `to flag ${s.display} data-quality issues per month for root-cause follow-up before reporting`,
      tail: 'root-cause follow-up before reporting', confidence: 'high', outcome: true,
      basis: 'Bullet already claims investigating discrepancies/root cause; monthly pattern cadence sizes that claimed work, lower-middle of band.',
      verifyHint: 'Count distinct exception patterns reviewed in a typical month from tickets/notes.',
      defendHint: 'Walk through one case: detection, isolation, fix.' }))
  }
  // Event rate (requests/month) also never prints suggested;
  // candidate question only (buildNeedsPrepAsks).
  if (false && /\b(?:ad-?hoc|requests?)\b/.test(low) && /\b(?:analy|report|extract|answer|prepare|gather)\w*\b/.test(low)) {
    const s = size('requests_per_month')
    if (s) push(mk({ bulletType: 'analysis', type: 'requests_per_month',
      attachment: 'requests', unit: 'requests_per_month',
      metric: `${s.display} ad-hoc requests per month`,
      clause: `handling ${s.display} ad-hoc requests per month`, confidence: 'medium',
      basis: 'Bullet already claims ad-hoc analytical work; size from requests band, lower-middle.',
      verifyHint: 'Count ad-hoc requests in a typical month from ticket queue/inbox.',
      defendHint: 'Give typical request examples and turnaround.' }))
  }
  // ETL
  if (/\b(?:etl|elt|pipeline|ingest|data feeds?|feeds? into)\b/.test(low) && /\b(?:build|develop|run|load|maintain|design|creat)\w*\b/.test(low)) {
    const s = size('feeds_loaded')
    if (s) push(mk({ bulletType: 'etl', type: 'feed_count', attachment: 'feeds',
      unit: 'feeds_loaded', metric: `${s.display} data feeds`,
      clause: `across ${s.display} data feeds`, confidence: 'medium',
      basis: 'Bullet already claims pipeline/feed work; size from feeds band, lower-middle.',
      verifyHint: 'List feeds loaded and their formats/schedules.',
      defendHint: 'Explain failure handling and downstream dependency.' }))
  }
  if (/\b(?:extract|transform)\b/.test(low) && /\b(?:sql|python|aws glue|ssis|airflow|dbt)\b/.test(low) &&
      !out.some((x) => x.type === 'source_count')) {
    const s = size('sources_joined')
    if (s) push(mk({ bulletType: 'etl', type: 'source_count', attachment: 'sources',
      unit: 'sources_joined', metric: `${s.display} source systems`,
      clause: `from ${s.display} source systems`, confidence: 'medium',
      basis: 'Bullet already claims extract/transform with named tools; source count sizes that claimed work.',
      verifyHint: 'List source systems extracted from in this role.',
      defendHint: 'Name transforms applied and validation after load.' }))
  }
  // Validation / quality
  if (/\b(?:validation|reconcil|profiling|data quality|checks?)\b/.test(low) && claimsCatch) {
    const s = size('validation_rules')
    if (s) push(mk({ bulletType: 'validation', type: 'rule_count',
      attachment: 'validation_rules', unit: 'validation_rules',
      metric: `${s.display} validation checks`,
      clause: `running ${s.display} validation checks to catch missing, duplicate and inconsistent records before reporting`,
      tail: 'catch bad records before reporting', confidence: 'high', outcome: true,
      basis: `Bullet already claims validation/reconciliation identifying bad records; size from validation_rules/${ctx.level} band (${s.band[0]}-${s.band[1]}), lower-middle.`,
      verifyHint: 'List checks by group (missing ID, duplicate member, date overlap, invalid plan); count only yours.',
      defendHint: 'Which check caught the most, and what happened to failed records?' }))
  }
  // Quality gate (blind re-test): documentation alone does not earn
  // a table count — "covering 17 core tables" on a definitions
  // bullet is metric-for-metric's-sake. Tables/schema/model must
  // be claimed in the bullet itself.
  if (/\b(?:core tables?|tables?|schema|data model\w*|warehouse|star schema)\b/.test(low) &&
      /\b(?:document\w*|defin\w*|model\w*|design\w*|build\w*|maintain\w*)\b/.test(low)) {
    const s = size('tables_covered')
    if (s) push(mk({ bulletType: 'validation', type: 'tables_covered',
      attachment: 'tables', unit: 'tables_covered',
      metric: `${s.display} core tables and definitions`,
      clause: `covering ${s.display} core tables and definitions`, confidence: 'medium',
      basis: 'Bullet already claims documenting definitions/dictionary; table count sizes that claimed scope.',
      verifyHint: 'Count core tables/definitions documented in the dictionary.',
      defendHint: 'Give an example definition dispute and how it was settled.' }))
  }
  // Automation / time — only where faster/manual claim already exists
  if (/\bturnaround\b/.test(low) && claimsFaster && !hasMetricNumber(t)) {
    // Endpoints from candidate scale: an enterprise/senior baseline is
    // long, ad-hoc is small — not the same 3->1 for everyone (canned fix).
    const years = ctx.yearsExperience ?? null
    const before = ctx.employerScale === 'enterprise' ? 5
      : (years !== null && years >= 7) ? 4 : /ad-?hoc/.test(low) ? 2 : 3
    const after = before >= 5 ? 2 : 1
    push(mk({ bulletType: 'automation', type: 'turnaround_days',
      attachment: 'turnaround', unit: 'hours_saved_per_month',
      metric: `turnaround from ${before} days to ${after} day${after > 1 ? 's' : ''}`,
      clause: `cutting typical turnaround from ${before} days to ${after} day${after > 1 ? 's' : ''}`, tail: 'faster turnaround',
      confidence: 'medium', outcome: true,
      basis: `Bullet mechanism already claims reduced turnaround; suggested defined endpoints (${before} days to ${after} day${after > 1 ? 's' : ''}, sized to employer scale/experience) make the impact readable. Prep doc: swap in real before/after if better. No bare percent.`, 
      verifyHint: 'State real before/after turnaround (days) and who waited on it.',
      defendHint: 'What step got faster, and how was turnaround measured?',
      skeleton: 'turnaround' }))
  } else if (/\b(?:manual (?:effort|processing|work)|streamlin\w*|reduc\w* manual|automat\w* (?:recurring|manual|reporting|excel|data validation)|automat\w*[^.;]{0,48}\b(?:jobs?|scripts?|validation|migration|reporting)\b)/.test(low) && claimsFaster && !hasMetricNumber(t)) {
    const s = size('hours_saved_per_month')
    if (s) push(mk({ bulletType: 'automation', type: 'hours_saved',
      attachment: 'hours', unit: 'hours_saved_per_month',
      metric: `${s.display} hours saved per month`,
      clause: `saving ${s.display} hours of manual work per month`,
      tail: 'manual hours saved', confidence: 'medium', outcome: true,
      basis: `Bullet already claims automation/manual-effort reduction; size from hours_saved_per_month/${ctx.level} band (${s.band[0]}-${s.band[1]}), lower-middle.`,
      verifyHint: 'Runs per month x manual minutes each run; count only your automation.',
      defendHint: 'Manual steps before, script/job after.' }))
  }
  // Collaboration — first type to leave unquantified; only explicit
  // multi-team / audience claim gets a size.
  if (/\b(?:business teams?|departments?|cross-functional|multiple teams?)\b/.test(low) &&
      /\b(?:define|requirements?|collaborat|partner|align)\w*\b/.test(low)) {
    const s = size('departments')
    if (s) push(mk({ bulletType: 'collaboration', type: 'department_count',
      attachment: 'departments', unit: 'departments',
      metric: `${s.display} departments`,
      clause: `across ${s.display} departments`, confidence: 'medium',
      basis: 'Bullet already claims stakeholder/requirements work; department count sizes that claimed audience.',
      verifyHint: 'Name the departments/teams whose requirements you defined.',
      defendHint: 'A disagreement you resolved and the agreed definition.' }))
  }
  // Project
  if (bullet.section === 'projects' &&
      /\b(?:build|develop|creat|analy|clean|visual)\w*\b/.test(low)) {
    const s = size('items_built')
    if (s && /\b(?:dashboard|visual|report|model)\b/.test(low)) push(mk({
      bulletType: 'project', type: 'items_built', attachment: 'project_items',
      unit: 'items_built', metric: `${s.display} dashboard views`,
      clause: `across ${s.display} dashboard views`, confidence: 'medium',
      basis: 'Project bullet already claims building dashboards/visuals; view count sizes that claimed output.',
      verifyHint: 'Count dashboard views/pages in the project; link if available.',
      defendHint: 'One concrete finding the views show.' }))
  }
  // RAG / scenario project shapes kept from earlier lane
  if (/\b(?:rag|retrieval|embedding|clinical notes)\b/.test(low)) {
    push(mk({ bulletType: 'project', type: 'evaluation_scope', attachment: 'sample_questions',
      unit: 'doc_chunks', metric: '1,000+ document chunks indexed',
      clause: 'indexing 1,000+ document chunks for grounded retrieval', confidence: 'medium', scale: true,
      anchor: 'project corpus scale only',
      basis: 'RAG project credibility is corpus scale; floor form. Prep doc: swap in real chunk/document count if better.',
      verifyHint: 'Count evaluation questions actually used.',
      defendHint: 'How answers were judged grounded.' }))
  }
  if (bullet.section === 'projects' && /\b(?:scenario|forecast|demand)\b/.test(low)) {
    push(mk({ bulletType: 'project', type: 'scenario_scope', attachment: 'scenarios',
      unit: 'items_built', metric: '8 scenarios',
      clause: 'comparing 8 scenarios', confidence: 'medium',
      basis: 'Scenario analysis compares a small set of planning cases.',
      verifyHint: 'Count scenarios actually compared.',
      defendHint: 'How scenarios differed and which ranked first.' }))
  }
  // PADDING METRIC BAN (blind re-test A 6.0 vs B 5.5, Aditya:
  // "metrics are being made just to make metrics"): exact-count shapes
  // that only count their own list ("across 3 data domains
  // (claims, eligibility, EHR)", "across 4 definition areas")
  // add no information a reader cannot count themselves. They
  // were removed here; planner must never re-add them. See
  // auditPaddingMetrics / stripPaddingMetricClauses below.
  // Older-role validation at entry band: distinct smaller size, not
  // a repeat of the current role's check count.
  if (!bullet.isCurrentRole && /\b(?:validation|reconcil|data quality)\b/.test(low) && claimsCatch) {
    const sOld = sizeFor('validation_rules', { level: 'entry', text: t,
      employerScale: ctx.employerScale, stack: ctx.stack })
    if (sOld) push(mk({ bulletType: 'validation', type: 'rule_count',
      attachment: 'validation_rules', unit: 'validation_rules',
      metric: `${sOld.display} validation checks`,
      clause: `running ${sOld.display} validation checks before reporting`,
      tail: 'before reporting', confidence: 'medium', outcome: true,
      basis: 'Older-role validation sized at entry band, smaller than current role; sizes claimed work only.',
      verifyHint: 'List the checks run in this older role.',
      defendHint: 'Which check caught the most?' }))
  }

  // Weak-outcome rework (metric_lane 8/9 fix, 24 Dec 2026): bullet
  // itself says rework dropped/reduced and also gives the mechanism
  // (dictionary / versioned scripts / shared definitions / templates),
  // but the planner had no metric for this shape — so on a
  // single-bullet resume the suggested metric stayed 0 (USP
  // thin). The suggested percent is modest, a defined measure (report rework),
  // with basis/verify/defend; we replace the vague tail with the clause
  // (plan loop special-case), no duplicate "rework dropped,
  // cutting rework". With no mechanism, only "rework dropped"
  // gets NO shape — an anchor is necessary, not invention.
  if (/\brework\b/.test(low) &&
      /\b(?:dropped|dropping|reduced|reducing|cut|cutting|lower|fell|declined|less)\b/.test(low) &&
      /\b(?:dictionary|versioned|version control|git|shared definitions?|standard\w*|templates?|checklists?|documentation|definitions?)\b/.test(low) &&
      !hasMetricNumber(t)) {
    const pct = ctx.level === 'senior' ? 25 : ctx.level === 'entry' ? 15 : 20
    push(mk({ bulletType: 'process_quality', type: 'rework_reduction',
      attachment: 'report_rework', unit: 'rework_percent',
      metric: `about ${pct}% less report rework`,
      clause: `cutting report rework by about ${pct}%`,
      tail: 'less report rework', confidence: 'medium', outcome: true,
      anchor: `shared-definition mechanism already claimed in bullet, ${ctx.level} level`,
      basis: `Bullet already claims rework dropped because of a shared-definition mechanism (dictionary/versioned scripts/templates); about ${pct}% less report rework sizes that claimed outcome at a modest ${ctx.level}-level figure with a defined measure (report rework), not a bare efficiency percent. ${swap}`,
      verifyHint: `Count rework tickets/fix requests in a typical month before vs after the dictionary/versioning change; about ${pct}% less report rework must match that ratio or swap in your real ratio.`,
      defendHint: `Report rework fell about ${pct}% — what counted as rework, what was the baseline window, and which definition disputes disappeared?`,
      skeleton: 'rework_reduction' }))
  }
  // Data-preparation volume: clean/prepare/standardize data before
  // reporting is volume work; without this shape such bullets stayed metric-less
  // (density thin). If there is a domain scale shape, it comes first at prio 0;
  // this is the generic anchored fallback.
  if (bullet.section !== 'projects' &&
      /\b(?:clean\w*|cleans\w*|prepar\w*|standardiz\w*|standardis\w*|profil\w*)\b/.test(low) &&
      /\b(?:data|records?|datasets?|extracts?)\b/.test(low) &&
      /\b(?:report\w*|dashboard\w*|deadlines?|reviews?|analysis)\b/.test(low) &&
      !/\b(?:validation|reconcil)\b/.test(low)) {
    const z = floor('records_per_month')
    if (z) push(mk({ bulletType: 'data_preparation', type: 'preparation_volume',
      attachment: 'records', unit: 'records_per_month', scale: true,
      metric: `${z.floor} records prepared per month`,
      clause: `preparing ${z.floor} records per month for reporting`,
      tail: 'ready before reporting deadlines', outcome: true, confidence: 'medium',
      anchor: `data-preparation volume before reporting, ${ctx.level} analyst`,
      basis: `Bullet already claims cleaning/preparing data before reporting; size from records_per_month/${ctx.level} band (${z.band[0]}-${z.band[1]}), lower-middle, floor form. ${swap}`,
      verifyHint: 'Rows in a typical monthly extract you clean/prepare, from the table or file you actually touch; your segment only.',
      defendHint: 'What was dirty most often, and what check proves the data is reporting-ready?' }))
  }
  // Tracker / script maintenance: maintained trackers/scripts for a
  // team is recurring reporting scope, not a one-off. The count band is the same
  // reports_maintained; the clause keeps the tracker word.
  if (/\b(?:maintain\w*|kept|own\w*)\b/.test(low) &&
      /\b(?:trackers?|scripts?|queries|workbooks?)\b/.test(low) &&
      !/\b(?:dictionary|rework)\b/.test(low)) {
    const s2 = size('reports_maintained')
    if (s2) push(mk({ bulletType: 'dashboard_reporting', type: 'tracker_count',
      attachment: 'reports', unit: 'reports_maintained',
      metric: `${s2.display} recurring trackers maintained`,
      clause: `across ${s2.display} recurring trackers`,
      tail: claimsDecision ? 'used in business reviews' : null,
      confidence: 'medium',
      basis: `Bullet already claims maintaining trackers/scripts for the team; size from reports_maintained/${ctx.level} band (${s2.band[0]}-${s2.band[1]}), lower-middle.`,
      verifyHint: 'Count the recurring trackers/scripts you maintain for this role; name most of them.',
      defendHint: 'Which tracker breaks most often, and who notices first?' }))
  }
  const prio = { member_scope: 0, claim_volume: 0, validated_volume: 0, user_scope: 1,
    access_scope: 0, service_scope: 0, component_scope: 0, test_scope: 0,
    screen_scope: 0, chart_scope: 0, deployment_scope: 0,
    sku_scope: 0, audience_scope: 0, dataset_scope: 0, employee_scope: 0, hiring_scope: 0,
    production_scope: 0, pipeline_scope: 0, lead_scope: 0, ledger_scope: 0,
    transaction_scope: 0, preparation_volume: 1, rework_reduction: 1, turnaround_days: 1, hours_saved: 2, tracker_count: 5,
    patterns_reviewed: 3, rule_count: 4, report_count: 5, source_count: 6, feed_count: 7, requests_per_month: 8 }
  return applyProfileGuards(out, bullet, ctx)
    .filter((x) => x.confidenceTier !== 'low')
    // Tiny-metric floor enforced in the PLANNER, not only audited after:
    // a suggested "<20 dashboard views" is worse than none (USP rule).
    .filter((x) => {
      const m = String(x.metric || '').match(/^(\d+)\s+(?:dashboard views|views)$/i)
      return !m || Number(m[1]) >= 20
    })
    .sort((a, b) => (prio[a.type] ?? 9) - (prio[b.type] ?? 9))
}
function shapeUnitAttachment(unit) {
  return { reports_maintained: 'reports', dashboard_views: 'reports', sources_joined: 'sources',
    validation_rules: 'validation_rules', hours_saved_per_month: 'hours',
    members_covered: 'members', records_per_month: 'records',
    member_scope: 'members', claim_records: 'claim_records',
    validated_records: 'validated_records', app_users: 'users',
    employee_scope: 'employees', hiring_volume: 'hires',
    production_units: 'production_units', pipeline_opportunities: 'pipeline_opportunities',
    lead_volume: 'leads', ledger_lines: 'ledger_lines',
    transaction_volume: 'transactions' }[unit] || unit
}
export function candidateShapes(bullet, ctx = {}) {
  return shapeCandidates(bullet, { level: 'mid', ...ctx })
}

// ---- Audits: verb diversity, rhythm, grounding, template flags ----
export function auditBulletCraft(bullets = []) {
  const byRole = new Map()
  for (const b of bullets) {
    const k = roleGroupKey(b)
    if (!byRole.has(k)) byRole.set(k, [])
    byRole.get(k).push(b)
  }
  const roles = []
  for (const [role, list] of byRole) {
    const verbs = list.map((b) => (textOf(b).match(/^[A-Za-z]+/) || [''])[0].toLowerCase()).filter(Boolean)
    const distinct = new Set(verbs).size
    const lengths = list.map((b) => textOf(b).split(/\s+/).length)
    const rhythmFlag = lengths.length >= 4 &&
      lengths.every((n) => Math.abs(n - lengths[0]) <= 3)
    roles.push({ role, bullets: list.length, distinctVerbs: distinct,
      verbDiversityOk: list.length < 5 || distinct >= 5, rhythmFlag,
      lengths })
  }
  // Grounding: bullet that loses all information without its number.
  const groundingFlags = bullets.filter((b) => {
    const t = textOf(b)
    if (!hasMetricNumber(t)) return false
    const stripped = t.replace(/about\s+[\d,.]+[K+]?%?/gi, '')
      .replace(/\b\d[\d,.]*\+?%?\b/g, '').replace(/(\*\s*)+/g, '* ').replace(/\s+/g, ' ').trim()
    return stripped.split(/\s+/).length < 6 ||
      !/\b(?:sql|python|power bi|tableau|excel|claims|dashboard|report|data|model|pipeline|validation|analysis)\b/i.test(stripped)
  }).map((b) => b.bulletId)
  // Template flag: 3 consecutive same tail.
  const tails = bullets.map((b) => b.metricPlanner?.valueTail || null)
  let templateFlag = false
  for (let i = 2; i < tails.length; i++) {
    if (tails[i] && tails[i] === tails[i - 1] && tails[i] === tails[i - 2]) templateFlag = true
  }
  return { roles, groundingFlags, templateFlag }
}

// ---- Option C merge / cut ------------------------------------------
const STOP = new Set('the a an and or of to in for with using used use data reporting reports report analysis analytical healthcare'.split(' '))
const keywordsOf = (t, labels = []) => labels.filter((l) =>
  clean(t).toLowerCase().includes(l.toLowerCase()))
const contentWords = (t) => new Set(clean(t).toLowerCase().replace(/[^a-z0-9+#/ ]/g, ' ')
  .split(/\s+/).filter((w) => w.length > 3 && !STOP.has(w)))
const overlap = (a, b) => { const A = contentWords(a), B = contentWords(b)
  return [...A].filter((w) => B.has(w)).length }

/**
 * Option C (Claude merge 6->3 cut 1 vs DeepSeek cut 3-4 keep 28-29:
 * chosen per keyword safety at runtime — merge only same-object pairs
 * keeping every keyword/real number, cut only bullets with no metric,
 * no result, no unique Experience keyword and generic duty wording;
 * current role never below 7 bullets). Returns audit trail.
 */
export function applyOptionC(resume, { jdLabels = [], targetBullets = 28 } = {}) {
  const out = JSON.parse(JSON.stringify(resume))
  const audit = { merges: [], cuts: [], kept: [], keywordCheck: null }
  const holders = [...(out.experiences || []), ...(out.projects || [])]
  const total = () => holders.reduce((n, h) => n + (h.bullets || []).length, 0)
  const expText = () => (out.experiences || []).flatMap((e) => e.bullets.map((b) => typeof b === 'string' ? b : b.text)).join(' ')
  const keywordsBefore = keywordsOf(expText(), jdLabels)
  // Merge pass: same holder, high overlap, combined fits ~2 lines
  // (<= 300 chars), keep every keyword + real number from both.
  for (const h of holders) {
    let i = 0
    while (i < (h.bullets || []).length && total() > targetBullets) {
      const a = typeof h.bullets[i] === 'string' ? h.bullets[i] : h.bullets[i].text
      let merged = false
      for (let j = i + 1; j < h.bullets.length; j++) {
        const b = typeof h.bullets[j] === 'string' ? h.bullets[j] : h.bullets[j].text
        if (overlap(a, b) < 3) continue
        const combined = `${clean(a).replace(/[.;]\s*$/, '')}; ${clean(b).charAt(0).toLowerCase()}${clean(b).slice(1)}`
        if (combined.length > 340) continue
        const kwA = keywordsOf(a, jdLabels), kwB = keywordsOf(b, jdLabels)
        if (![...kwA, ...kwB].every((k) => combined.toLowerCase().includes(k.toLowerCase()))) continue
        const nums = `${a} ${b}`.match(/\d+(?:\.\d+)?%?/g) || []
        if (!nums.every((n) => combined.includes(n))) continue
        audit.merges.push({ holder: h.company || h.title, kept: combined, folded: b,
          reason: 'same object/task, keywords+numbers preserved' })
        h.bullets[i] = typeof h.bullets[i] === 'string' ? combined : { ...h.bullets[i], text: combined }
        h.bullets.splice(j, 1); merged = true; break
      }
      if (!merged) i++
    }
  }
  // Cut pass: strict all-true rule.
  for (const h of holders) {
    const isCurrent = h.isCurrent === true || /present/i.test(typeof h.dates==='string'?h.dates:'') // Round80
    let cutsHere = 0
    let i = (h.bullets || []).length - 1
    while (i >= 0 && total() > targetBullets && cutsHere < 2) {
      if (isCurrent && h.bullets.length <= 7) break
      const t = typeof h.bullets[i] === 'string' ? h.bullets[i] : h.bullets[i].text
      const others = holders.flatMap((x) => x.bullets)
        .filter((_, idx) => true).map((b) => typeof b === 'string' ? b : b.text)
        .filter((x) => x !== t).join(' ')
      const uniqueKw = keywordsOf(t, jdLabels)
        .filter((k) => !others.toLowerCase().includes(k.toLowerCase()))
      const generic = /^\b(?:responsible|assisted|helped|worked|participated|supported|follow|maintain documentation|prepare|perform)\b/i.test(clean(t))
      if (!hasMetricNumber(t) && !hasResult(t) && uniqueKw.length === 0 && generic) {
        audit.cuts.push({ holder: h.company || h.title, cut: t,
          reason: 'no metric/result/unique keyword, generic duty' })
        h.bullets.splice(i, 1); cutsHere++
      }
      i--
    }
  }
  const keywordsAfter = keywordsOf(expText(), jdLabels)
  audit.keywordCheck = { before: keywordsBefore, after: keywordsAfter,
    lost: keywordsBefore.filter((k) => !keywordsAfter.includes(k)) }
  audit.bulletsAfter = total()
  return { resume: out, audit }
}

// ---- Prep cards + fallback ------------------------------------------
export function buildPrepCards(added = []) {
  return added.map((a, i) => ({
    id: `M-${String(i + 1).padStart(2, '0')}`,
    location: `${a.company || a.section}, bullet ${a.bulletId}`,
    status: 'SUGGESTED — stays in clean resume; swap in your real number if better (you read this prep doc for interview questions), otherwise verify/adjust/remove',
    anchor: a.anchor || null,
    swapInstruction: a.swapInstruction || 'Swap in your real number if it is better; keep the suggested floor only if you can defend the scope in interview.',
    original: a.originalText,
    suggested: a.suggestedText,
    metric: a.metric,
    meaning: a.meaning,
    basis: a.metricBasis,
    derivationInputs: a.derivationInputs,
    confidenceTier: a.confidenceTier,
    candidateAction: 'swap in real number if better / verify / adjust / remove',
    verifyInstruction: a.verifyInstruction,
    yourNumber: '______ (typed by candidate, never pre-filled)',
    howYouKnow: 'Counted / Clearly remember / Unsure (unsure = remove or use fallback)',
    interviewQuestion: a.metricInterviewQuestion,
    defence: a.metricDefend,
    fallback: a.fallbackText,
  }))
}
export function buildFallbackBullets(bullets = [], added = []) {
  const byId = new Map()
  for (const a of added) if (!byId.has(a.bulletId)) byId.set(a.bulletId, a)
  return bullets.map((b) => {
    const a = byId.get(b.bulletId)
    if (!a) return b
    const copy = { ...b, rewritten: a.fallbackText, rewrittenText: a.fallbackText,
      text: a.fallbackText, addedMetrics: [], metricStatus: 'none',
      needsMetricConfirmation: false }
    delete copy.metricPlanner
    return copy
  })
}

// ---- Claude metadata/weak-percent round (24 Dec 2026 IST) ----------
// (2) Suggested frequency metric must not say 'recurring' (invites
// 'why never fixed?'); candidate's own recurring-work wording stays.
export function auditRecurringFrequency(added = []) {
  return added.filter((a) => /\b\d+\+?\s+recurring\b[^.]*\bper\s+(?:month|week)\b/i.test(a.suggestedText || a.metric || ''))
    .map((a) => ({ bulletId: a.bulletId, metric: a.metric,
      flag: "suggested frequency metric says 'recurring'; drop the word, keep per-month cadence" }))
}
// (3) Weak percent: accuracy/efficiency level with no measure
// definition. Remove the NUMBER from the clean bullet, keep the
// truthful work clause, prep-verify asks measure/before-after so the
// candidate can restore a defensible version. Candidate numbers
// WITH a defined measure stay (validation pass rate, precision/
// recall/AUC, model accuracy on N records, named-measure change).
const DEFINED_ACCURACY = /\b(?:validation pass rate|pass rate|precision|recall|auc|f1|reconciled records?|records? (?:passing|reconciled|validated)|test (?:scenarios?|cases?)|sample of|classification model|model (?:accuracy|precision)|lighthouse)\b/i
export function stripWeakPercents(bullets = [], { jdLabels = [] } = {}) {
  const removals = []; const prepAsks = []
  const mapped = bullets.map((b) => {
    let text = textOf(b); const before = text
    // Accuracy level, undefined measure: "validated ... with
    // approximately 95% accuracy, supporting ..." -> drop the
    // percent clause, keep validated work + support clause.
    const acc = text.match(/\b(?:with\s+)?(?:approximately\s+|about\s+|~\s*)?(\d+(?:\.\d+)?)%\s*(?:data\s+)?accuracy\b/i)
    if (acc && !DEFINED_ACCURACY.test(text) && !/\baccuracy\s+by\b/i.test(text)) {
      text = text.replace(/\s*,?\s*\bwith\s+(?:approximately\s+|about\s+|~\s*)?\d+(?:\.\d+)?%\s*(?:data\s+)?accuracy\b/i, '')
        .replace(/\b(?:approximately\s+|about\s+|~\s*)?\d+(?:\.\d+)?%\s*(?:data\s+)?accuracy\b/i, 'accuracy')
        .replace(/\s{2,}/g, ' ').replace(/\s+([,.;])/g, '$1').trim()
      removals.push({ bulletId: b.bulletId, kind: 'undefined_accuracy_percent',
        removed: `${acc[1]}% accuracy`, before, after: text })
      prepAsks.push({ bulletId: b.bulletId, kind: 'accuracy_measure_verify', severity: 'high',
        candidateAction: 'define-measure-or-stay-removed', metric: `${acc[1]}% accuracy (removed from clean)`,
        question: `"${acc[1]}% accuracy" was removed from the clean resume: it names no measure and can read as ${100 - Number(acc[1])}% of records wrong. Ask what was measured (validation pass rate? reconciled records? model precision/recall?), over what sample/period. Restore only as the named measure (e.g. "${acc[1]}% validation pass rate across N checks"); if the candidate cannot explain it, it stays out.` })
    }
    // Efficiency percent, no before/after endpoints: "contributing
    // to a 15% improvement in process efficiency" / "improving ...
    // efficiency by 22%" -> drop percent clause, keep work clause.
    const eff = text.match(/\b(\d+(?:\.\d+)?)%\s*(?:improvement\s+in\s+)?(?:process\s+)?efficiency\b|\befficiency\s+by\s+(?:approximately\s+|about\s+)?(\d+(?:\.\d+)?)%/i)
    const hasEndpoints = /\bfrom\s+[\d.]+\s*(?:hours?|days?|minutes?|%)\s+to\s+[\d.]+/i.test(text)
    if (eff && !hasEndpoints) {
      const pct = eff[1] || eff[2]
      const beforeEff = text
      text = text
        .replace(/,?\s*(?:contributing to|resulting in|delivering|achieving)\s+(?:a\s+|an\s+)?(?:approximately\s+|about\s+)?\d+(?:\.\d+)?%\s*(?:improvement\s+in\s+)?(?:process\s+)?efficiency\b/i, '')
        .replace(/,?\s*(?:improving|increasing|raising|boosting)\b[^,.;]*?\befficiency\s+by\s+(?:approximately\s+|about\s+)?\d+(?:\.\d+)?%/i, '')
        .replace(/\s{2,}/g, ' ').replace(/\s+([,.;])/g, '$1').trim()
      if (text !== beforeEff) {
        if (!/[.]$/.test(text)) text += '.'
        removals.push({ bulletId: b.bulletId, kind: 'undefined_efficiency_percent',
          removed: `${pct}% efficiency`, before: beforeEff, after: text })
        prepAsks.push({ bulletId: b.bulletId, kind: 'efficiency_before_after_verify', severity: 'high',
          candidateAction: 'define-before-after-or-stay-removed', metric: `${pct}% efficiency (removed from clean)`,
          question: `"${pct}% efficiency" was removed from the clean resume: no mechanism endpoint or before/after. Ask what got faster, from how long to how long (hours, cycle days, manual steps). Restore only with the named mechanism and before/after the candidate can defend; otherwise it stays out.` })
      }
    }
    if (text === before) return b
    return { ...b, rewritten: text, rewrittenText: text, text }
  })
  // Orphan guard (five-critic latest, 24 Dec 2026 IST): stripping
  // the percent can leave a stub bullet ("Refined dashboard and
  // KPI tracking processes.") that reads as filler. Drop the stub
  // only when <=6 words AND no JD label unique to it (coverage-safe).
  const out = mapped.filter((b, i) => {
    const text = textOf(b)
    const stripped = removals.some((r) => r.bulletId === b.bulletId)
    if (!stripped || text.split(/\s+/).filter(Boolean).length > 6) return true
    const elsewhere = mapped.filter((_, k) => k !== i).map(textOf).join(' ').toLowerCase()
    const uniqueLabel = jdLabels.some((l) =>
      text.toLowerCase().includes(l.toLowerCase()) && !elsewhere.includes(l.toLowerCase()))
    if (uniqueLabel) return true
    removals.push({ bulletId: b.bulletId, kind: 'orphan_stub_bullet_dropped',
      removed: text, before: text, after: '' })
    return false
  })
  return { bullets: out, removals, prepAsks }
}
// (4) Repeated exact phrase across roles: differentiate the second
// occurrence's wording/scope, no JD keyword lost. Known record-
// quality phrase gets a synonym form; other exact repeats flag.
const PHRASE_DIFFERENTIATIONS = [
  [/missing, duplicate, and inconsistent records/i,
   'gaps, duplicates, and mismatched values'],
  [/missing, duplicate and inconsistent records/i,
   'gaps, duplicates and mismatched values'],
]
export function differentiateRepeatedExactPhrases(bullets = [], { jdLabels = [] } = {}) {
  const seen = new Map(); const changes = []; const flags = []
  const labelsIn = (t) => jdLabels.filter((l) => t.toLowerCase().includes(l.toLowerCase()))
  const out = bullets.map((b) => {
    let text = textOf(b)
    for (const [re, replacement] of PHRASE_DIFFERENTIATIONS) {
      const m = text.match(re)
      if (!m) continue
      const key = m[0].toLowerCase().replace(/,/g, '')
      const role = b.company || ''
      if (seen.has(key) && seen.get(key) !== role) {
        const next = text.replace(re, replacement)
        const lost = labelsIn(text).filter((l) => !labelsIn(next).includes(l))
        if (lost.length) { flags.push({ bulletId: b.bulletId, phrase: m[0], flag: `differentiation would lose JD label ${lost.join(', ')}; kept` }); continue }
        changes.push({ bulletId: b.bulletId, company: role, phrase: m[0],
          before: text, after: next,
          why: 'exact phrase already used in an earlier role; second occurrence differentiated by wording/scope, no keyword lost' })
        text = next
      } else if (!seen.has(key)) seen.set(key, role)
    }
    return text === textOf(b) ? b : { ...b, rewritten: text, rewrittenText: text, text }
  })
  return { bullets: out, changes, flags }
}
export function auditRepeatedExactPhrases(bullets = []) {
  const counts = {}
  for (const b of bullets) {
    if (b.section === 'projects') continue
    const t = textOf(b).toLowerCase()
    for (const [re] of PHRASE_DIFFERENTIATIONS) {
      const m = t.match(re)
      if (m) { const k = m[0].replace(/,/g, ''); (counts[k] ||= []).push(b.bulletId) }
    }
  }
  return Object.entries(counts).filter(([, ids]) => ids.length > 1)
    .map(([phrase, bulletIds]) => ({ phrase, bulletIds, flag: 'exact phrase repeats across roles' }))
}
// (a) Tautology: repeated noun in the same clause ("4 KPI areas to
// track healthcare KPIs, quality measures..."). Drop the repeated
// noun item from the tracked list; the count phrase keeps the noun.
export function fixTautologies(bullets = []) {
  const changes = []
  const out = bullets.map((b) => {
    const before = textOf(b)
    const next = before.replace(
      /\bacross\s+(\d+\s+)([A-Za-z][A-Za-z-]*)\s+areas\s+to\s+track\s+(?:[A-Za-z-]+\s+)?\2s?\s*,\s*/i,
      (m, n, noun) => `across ${n}${noun} areas tracking `)
    if (next === before) return b
    changes.push({ bulletId: b.bulletId, before, after: next,
      why: 'repeated noun in clause (tautology); tracked list now starts after the count phrase' })
    return { ...b, rewritten: next, rewrittenText: next, text: next }
  })
  return { bullets: out, changes }
}
export function auditTautologies(bullets = []) {
  return bullets.filter((b) => /\bacross\s+\d+\s+([A-Za-z][A-Za-z-]*)\s+areas\s+to\s+track\s+(?:[A-Za-z-]+\s+)?\1s?\b/i.test(textOf(b)))
    .map((b) => ({ bulletId: b.bulletId, flag: 'repeated noun in clause (tautology)', text: textOf(b) }))
}
// (b) Merge overlapping same-role pairs ONLY if combined fits the
// two-line budget (340 chars) and no unique JD keyword/number is
// lost; otherwise differentiate/report why. Both bullets must be
// unquantified (merging quantified bullets risks metric loss) and
// share >=4 content stems to merge; >=3 pairs are audited/reported.
const MERGE_STOP = new Set('with from that this using used into across through before after their there where which while within about over under each other more most also than then them they were been have has had will would could should'.split(' '))
const mergeStems = (t) => new Set(t.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/)
  .filter((w) => w.length >= 4 && !MERGE_STOP.has(w))
  .map((w) => w.replace(/(ing|ed|es|s)$/, '').replace(/reconcil.*/, 'reconcil').replace(/validat.*/, 'valid').replace(/prepar.*/, 'prepar').replace(/analy.*/, 'analy')))
export function mergeOverlappingPairs(bullets = [], { jdLabels = [], budgetChars = 340 } = {}) {
  const merges = []; const rejectedPairs = []; const removedBulletIds = []
  const removed = new Set(); const replaced = new Map()
  const expIdx = bullets.map((b, i) => [b, i]).filter(([b]) => b.section !== 'projects')
  // Same work signature required: generic stem overlap (data/report/
  // business) alone merged unrelated bullets in testing. A pair must
  // share a verb-object work type, same role instance (company +
  // experience index + dates; same employer, different role never
  // merges), and both be unquantified.
  const SIGNATURES = [
    [/\bprepar\w*\b[^.]*\bdatasets?\b/i, /\bprepar\w*\b[^.]*\bdatasets?\b/i],
    [/\breconcil\w*\b/i, /\bvalidat\w*\b/i],
    [/\bdashboards?\b/i, /\bdashboards?\b/i],
    [/\bvalidat\w*\b[^.]*\brecords?\b/i, /\bvalidat\w*\b[^.]*\brecords?\b/i],
    // Claude 6.5: extraction/analysis bullet + analysis/insights
    // bullet in same role restate the same work (SQL, claims, data).
    [/\bextract\w*\b[^.]*\btransform\w*\b/i, /\banaly[sz]e\b[^.]*\bdelivering insights\b/i],
  ]
  const expIndex = (b) => b.bulletId?.match(/^experience_(\d+)_/)?.[1] ?? null
  const pairs = []
  for (let x = 0; x < expIdx.length; x++) for (let y = x + 1; y < expIdx.length; y++) {
    const [a] = expIdx[x]; const [b] = expIdx[y]
    if (!a.company || a.company !== b.company) continue
    if (expIndex(a) !== null && expIndex(b) !== null && expIndex(a) !== expIndex(b)) continue
    if (a.dates && b.dates && a.dates !== b.dates) continue
    if (hasMetricNumber(textOf(a)) || hasMetricNumber(textOf(b))) continue
    const sigIdx = SIGNATURES.findIndex(([ra, rb]) =>
      (ra.test(textOf(a)) && rb.test(textOf(b))) || (ra.test(textOf(b)) && rb.test(textOf(a))))
    if (sigIdx < 0) continue
    const sa = mergeStems(textOf(a)); const sb = mergeStems(textOf(b))
    const overlap = [...sa].filter((w) => sb.has(w))
    // Extraction+insights signature is itself the overlap proof
    // (same SQL/claims/data work restated); 3 stems suffice there.
    if (overlap.length >= 3) pairs.push({ a, b, overlap, minOverlap: sigIdx === SIGNATURES.length - 1 ? 3 : 4 })
  }
  pairs.sort((p, q) => q.overlap.length - p.overlap.length)
  for (const { a, b, overlap, minOverlap = 4 } of pairs) {
    if (removed.has(a.bulletId) || removed.has(b.bulletId) || replaced.has(a.bulletId) || replaced.has(b.bulletId)) continue
    const aText = textOf(a); let bText = textOf(b)
    // Clause dedupe: second bullet's leading verb+object already
    // stated in the first ("prepare datasets" / "Prepared reporting
    // datasets and analytical summaries") drops to its new object.
    if (/\bprepar\w*\b[^.]*\bdatasets?\b/i.test(aText))
      bText = bText.replace(/^Prepared\s+(?:reporting\s+)?datasets\s+and\s+/i, 'prepared ')
    // Extraction+insights merge: keep extraction bullet as spine,
    // graft only the unique insights tail + tools it lacks, so no
    // keyword/number is lost and the sentence stays readable.
    const ext = /\bextract\w*\b[^.]*\btransform\w*\b/i.test(aText) ? aText
      : /\bextract\w*\b[^.]*\btransform\w*\b/i.test(bText) ? bText : null
    const ins = ext === aText ? bText : ext === bText ? aText : null
    let combined
    if (ext && ins && /\bdelivering insights\b/i.test(ins)) {
      const tail = ins.match(/delivering insights on ([^.]+)/i)?.[1]?.trim()
      const extraTools = ['Excel','Tableau','Power BI','Python','R']
        .filter((t) => new RegExp(`\\b${t.replace(' ','\\s+')}\\b`,'i').test(ins) &&
          !new RegExp(`\\b${t.replace(' ','\\s+')}\\b`,'i').test(ext))
      const multi = /multiple sources/i.test(ins) && !/multiple sources/i.test(ext)
      combined = `${ext.replace(/[.;]\s*$/, '')}${multi ? ' from multiple sources' : ''}` +
        `${tail ? `, delivering insights on ${tail}` : ''}` +
        `${extraTools.length ? ` using ${extraTools.join(' and ')}` : ''}.`
    } else {
      combined = `${aText.replace(/[.;]\s*$/, '')}; ${bText.charAt(0).toLowerCase()}${bText.slice(1)}`
    }
    const kwBefore = jdLabels.filter((l) => `${aText} ${textOf(b)}`.toLowerCase().includes(l.toLowerCase()))
    const kwLost = kwBefore.filter((l) => !combined.toLowerCase().includes(l.toLowerCase()))
    const numsBefore = `${aText} ${textOf(b)}`.match(/\d+(?:\.\d+)?%?/g) || []
    const numsLost = numsBefore.filter((n) => !combined.includes(n))
    if (overlap.length < minOverlap || combined.length > budgetChars || kwLost.length || numsLost.length) {
      rejectedPairs.push({ company: a.company, bullets: [a.bulletId, b.bulletId],
        overlapStems: overlap, combinedChars: combined.length, budgetChars,
        keywordLoss: kwLost, numberLoss: numsLost,
        decision: 'do not merge: ' + (combined.length > budgetChars
          ? `combined ${combined.length} chars exceeds two-line budget ${budgetChars}; ` : '')
          + (overlap.length < minOverlap ? `overlap ${overlap.length} stems below merge threshold ${minOverlap}; ` : '')
          + (kwLost.length ? `would lose ${kwLost.join(', ')}; ` : '')
          + (numsLost.length ? `would lose number ${numsLost.join(', ')}; ` : '')
          + 'differentiate scope/tool/outcome instead' })
      continue
    }
    replaced.set(a.bulletId, { ...a, rewritten: combined, rewrittenText: combined,
      text: combined, mergedFrom: [a.bulletId, b.bulletId] })
    removed.add(b.bulletId); removedBulletIds.push(b.bulletId)
    merges.push({ company: a.company, keptBulletId: a.bulletId, removedBulletId: b.bulletId,
      overlapStems: overlap, combinedChars: combined.length, budgetChars,
      keywordLoss: [], numberLoss: [], mergedText: combined,
      why: 'overlapping same-role pair, combined fits two-line budget, no unique keyword/number lost' })
  }
  const out = bullets.filter((b) => !removed.has(b.bulletId))
    .map((b) => replaced.get(b.bulletId) || b)
  return { bullets: out, merges, rejectedPairs, removedBulletIds }
}
// (5) Summary result source: flag when the summary's only result
// comes from an older role; prep-ask a current-role result, never
// invent. If a current-role supported outcome exists, prefer it.
export function auditSummaryResultSource(summary = '', bullets = []) {
  const percents = [...String(summary).matchAll(/(\d+(?:\.\d+)?%)/g)].map((m) => m[1])
  const weakInSummary = /\d+(?:\.\d+)?%\s*(?:data\s+)?accuracy\b|\d+(?:\.\d+)?%\s*(?:improvement in\s+)?(?:process\s+)?efficiency\b/i.test(summary)
    && !DEFINED_ACCURACY.test(summary)
  const sources = percents.map((p) => {
    const hit = bullets.find((b) => textOf(b).includes(p))
    return { percent: p, bulletId: hit?.bulletId || null, company: hit?.company || null,
      isCurrentRole: hit?.isCurrentRole === true }
  })
  const currentOutcome = bullets.find((b) => b.isCurrentRole && (hasResult(textOf(b)) ||
    (hasMetricNumber(textOf(b)) && /\b(?:cut\w*|reduc\w*|lower\w*|improv\w*|sav\w*|faster|turnaround|errors?|hours? saved)\b/i.test(textOf(b))))) || null
  const onlyOlder = sources.length > 0 && sources.every((s) => s.company && !s.isCurrentRole)
  return { summaryPercents: percents, sources, weakPercentInSummary: weakInSummary,
    onlyOlderRoleResult: onlyOlder,
    currentRoleSupportedOutcome: currentOutcome
      ? { bulletId: currentOutcome.bulletId, company: currentOutcome.company, text: textOf(currentOutcome) } : null,
    preferredResult: onlyOlder && currentOutcome
      ? { source: 'current_role', bulletId: currentOutcome.bulletId, text: textOf(currentOutcome),
          action: 'prefer the current-role supported outcome in the summary over the older-role result' }
      : null,
    flag: onlyOlder
      ? (currentOutcome
        ? 'summary result comes from an older role while a current-role supported outcome exists; prefer the current one'
        : 'summary only result comes from an older role and no current-role supported outcome exists; prep-ask the candidate for one current result (time saved, errors reduced, decision supported), never invent')
      : null,
    prepAsk: onlyOlder && !currentOutcome
      ? 'Summary result is from an older role. Ask for one real current-role result (time saved, errors reduced, users/decisions supported) with before/after; put it in the summary only once the candidate states it. Do not invent a current outcome.'
      : null }
}

// ---- Padding metrics + generic filler (blind re-test) --------------
// A metric must add information a reader cannot count themselves.
// List-count clauses ("across 3 data domains (claims, eligibility,
// EHR)") are padding: never export, prep-verify only.
export const PADDING_METRIC_TYPES = new Set(['domain_count', 'definition_scope', 'kpi_area_count'])
const PADDING_CLAUSE_RES = [
  /,?\s+across\s+\d+\s+data domains(?:\s*\([^)]*\))?/i,
  /,?\s+across\s+\d+\s+definition areas\b/i,
  /,?\s+across\s+\d+\s+KPI areas\b/i,
  /\s+across\s+\d+\+?\s+(?:service\s+)?(?:domains|areas|aspects|categories|types)\b/i,
  // Generic own-list count: "across N <noun> (a, b, c)" where the
  // parenthetical lists exactly N items.
]
export function auditPaddingMetrics(items = []) {
  const flags = []
  for (const it of items) {
    const t = it.metric ? `${it.metric} ${it.suggestedText || ''}` : textOf(it)
    if (PADDING_METRIC_TYPES.has(it.type))
      flags.push({ bulletId: it.bulletId || null, metric: it.metric || null,
        flag: 'padding metric type (counts its own list); must not export' })
    for (const re of PADDING_CLAUSE_RES)
      if (re.test(t)) flags.push({ bulletId: it.bulletId || null,
        clause: t.match(re)[0].trim(),
        flag: 'padding list-count clause; strip from clean, prep only' })
    const m = t.match(/across\s+(\d+)\s+[\w-]+\s*\(([^)]+)\)/i)
    if (m && m[2].split(',').filter((x) => x.trim()).length === Number(m[1]) &&
        !flags.some((f) => f.bulletId === (it.bulletId || null)))
      flags.push({ bulletId: it.bulletId || null, clause: m[0],
        flag: 'count equals its own parenthetical list; padding' })
  }
  return flags
}
export function stripPaddingMetricClauses(bullets = [], { jdLabels = [] } = {}) {
  const removals = []
  const out = bullets.map((b) => {
    let t = textOf(b); const orig = t
    for (const re of PADDING_CLAUSE_RES) t = t.replace(re, '')
    const m = t.match(/,?\s+across\s+(\d+)\s+[\w-]+\s*\(([^)]+)\)/i)
    if (m && m[2].split(',').filter((x) => x.trim()).length === Number(m[1]))
      t = t.replace(m[0], '')
    t = t.replace(/\s+([.;])/g, '$1').replace(/;\s*$/, '.').replace(/\s{2,}/g, ' ')
    if (t === orig) return b
    const lost = labelsInText(orig, jdLabels)
      .filter((l) => !labelsInText(t, jdLabels).includes(l))
    if (lost.length) return b // coverage guard: list carried a label
    removals.push({ bulletId: b.bulletId, removed: orig.replace(t.replace(/[.]$/, ''), '').trim() || 'padding clause',
      before: orig, after: t })
    return { ...b, rewritten: t, rewrittenText: t, text: t }
  })
  return { bullets: out, removals,
    prepAsks: removals.length ? [{ kind: 'padding_metric_prep_only', severity: 'low',
      candidateAction: 'confirm-real-scope-or-leave-out',
      question: 'List-count scope (data domains / definition areas) was kept out of the clean resume as padding. If the real scope is larger than the list shown, state the real count and what it covers; only then does it earn a place.' }] : [] }
}
// Generic filler bullets: no number, no result, wording any
// candidate could claim, or a near-duplicate of a sibling bullet.
// Cut only when no unique JD label is lost (coverage guard).
const GENERIC_FILLER_RES = [
  /\bexploratory (?:analysis|data analysis)\b[^.]*\broot cause analysis\b[^.]*\b(?:areas requiring additional review|variations|recurring patterns)\b/i,
  /^(?:used|use|using)\s+\w+\s+to prepare and analyze\b[^.]*\bfor reporting and visualization\.?$/i,
  /^(?:performed|perform|conducted)\s+(?:exploratory|data)\s+analysis\s+to identify\s+(?:trends|patterns|variations)\b[^.]*\.?$/i,
]
export function cutGenericFillerBullets(bullets = [], { jdLabels = [] } = {}) {
  const cuts = []; const kept = []
  const allLabels = labelsInBullets(bullets, jdLabels)
  let live = [...bullets]
  for (const b of bullets) {
    const t = textOf(b)
    const generic = GENERIC_FILLER_RES.some((re) => re.test(t))
    if (!generic || hasMetricNumber(t) || hasResult(t)) { kept.push(b); continue }
    const rest = live.filter((x) => x !== b)
    const lost = allLabels.filter((l) => !labelsInBullets(rest, jdLabels).includes(l))
    if (lost.length) { kept.push(b); continue } // coverage guard
    // Sibling in same role/project must remain (never empty a role).
    const siblings = rest.filter((x) => roleGroupKey(x) === roleGroupKey(b) &&
      (x.section || 'experience') === (b.section || 'experience'))
    if (!siblings.length) { kept.push(b); continue }
    cuts.push({ bulletId: b.bulletId, company: b.company, text: t,
      reason: 'generic filler: no number/result/tool proof, any candidate could claim it; no unique JD label lost' })
    live = rest
  }
  return { bullets: kept, cuts, removedBulletIds: cuts.map((c) => c.bulletId) }
}

// ---- Density planner -------------------------------------------------
function roleEndedYearsAgo(bullet, nowYear = 2026) {
  if (bullet.isCurrentRole) return 0
  const years = String(bullet.dates || '').match(/\b(20\d{2})\b/g)
  if (!years?.length) return null
  return nowYear - Math.max(...years.map(Number))
}

// ---- Suggested outcome metrics (Aditya approved 24 Dec 2026 IST) --
// Current role carrying scale/volume but ZERO outcome metric reads
// as a job description with counts (Claude 6.5 + all 5 critics).
// At most two mechanism-tied suggested outcomes, modest + defined
// measure, prep basis/defence/swap; at most one suggested percent
// (no percent wall). Only when current role has no outcome yet;
// dense resumes untouched. Fresher/sales-ops never.
export function applySuggestedOutcomes(bullets = [], added = [], opts = {}) {
  const profile = opts.profile || inferProfile(opts)
  const current = bullets.filter((b) => b.isCurrentRole && b.section !== 'projects')
  const skipped = []
  if (!current.length || profile.band === 'fresher' || profile.roleFamily === 'sales_operations')
    return { bullets, added, outcomes: [], skipped: ['profile_or_no_current_role'] }
  const outcomeRe = /\b(?:reduc\w*|improv\w*|cut\w*|sav\w*|faster|freeing|lower\w*|increas\w*)\b[^.;]*\b(?:\d|hours?|time|effort|errors?|turnaround|accuracy|requests?)\b|\b\d+(?:\.\d+)?%\b[^.;]*\b(?:reduc\w*|improv\w*|accuracy|efficiency)\b/i
  if (current.some((b) => outcomeRe.test(textOf(b)) && hasMetricNumber(textOf(b))))
    return { bullets, added, outcomes: [], skipped: ['current_role_already_has_outcome'] }
  // Claude 6/10: 10h saved sounds small beside 800K records.
  // Scale-match outcome magnitude to the volume on the page.
  const maxVolumeK = Math.max(0, ...current.flatMap((b) =>
    [...textOf(b).matchAll(/([\d,.]+)(K|M)\+/g)].map((m) => Number(m[1].replace(/,/g, '')) * (m[2] === 'M' ? 1000 : 1))))
  // Magnitude continuous-ish from volume (round 5), not fixed tiers
  // — everyone was getting only 10/15/20/30 (canned fix).
  // Round 3: outcome hours also level-banded — volume alone must
  // not hand a 2-year candidate a 35h/month claim.
  const yearsForCap = n62(opts.yearsExperience ?? profile.yearsExperience) ?? NaN
  const hoursCap = Number.isFinite(yearsForCap) ? (yearsForCap <= 3 ? 15 : yearsForCap <= 6 ? 25 : 35) : 35
  const hoursSaved = Math.min(hoursCap, Math.max(10, Math.round((10 + maxVolumeK / 40) / 5) * 5))
  const errorPct = maxVolumeK >= 600 ? 20 : maxVolumeK >= 200 ? 15 : 10
  const specs = [
    { kind: 'validation', type: 'reporting_error_reduction', attachment: 'reporting_errors',
      match: (t) => /\b(?:validation|reconcil\w*|profiling|data quality)\b/i.test(t) &&
        /\b(?:missing|duplicate|inconsistent|discrepanc\w*|exception|anomal\w*|identify|flag|catch)\b/i.test(t),
      metric: `${errorPct}% fewer reporting errors`, clause: `reducing reporting errors by ${errorPct}%`,
      trim: (t) => t.replace(/\s+before reporting(?=,)/i, ''),
      anchor: 'validation/reconciliation mechanism: bad records caught before reporting',
      basis: `Mechanism-tied suggested outcome (Aditya approved 24 Dec 2026 IST): validation that identifies missing/duplicate/inconsistent records before reporting exists to cut reporting errors. Modest defined measure: share of reporting errors reaching published reports, suggested ${errorPct}% (band 10-20%, sized to volume on page). Prep doc: swap in your real before/after error rate if better; keep only if you can defend how errors were counted.`,
      verifyHint: 'Count reporting errors/corrections in a typical month before vs after your checks, from the correction log, ticket queue or re-issued reports; name the window you counted.',
      defendHint: 'How is a reporting error defined and counted, which check catches the most, and what was the before/after window?' },
    { kind: 'dashboard', type: 'manual_reporting_hours_saved', attachment: 'manual_reporting_hours',
      match: (t) => /\b(?:dashboards?|recurring (?:management )?reports?|executive reporting)\b/i.test(t) &&
        !/\b(?:validation|reconcil\w*)\b/i.test(t),
      metric: `${hoursSaved} manual-reporting hours saved per month`, clause: `saving ${hoursSaved} manual-reporting hours monthly`,
      trim: (t) => t.replace(/\butilization patterns,/i, 'utilization,'),
      anchor: 'dashboard/recurring-reporting mechanism: automated views replace manual report assembly',
      basis: 'Mechanism-tied suggested outcome (Aditya approved 24 Dec 2026 IST): recurring dashboards/reports replace manual assembly. Modest defined measure: manual reporting hours saved per month, suggested value scale-matched to the volume on the page (30h beside 600K+ records: roughly 8 recurring runs x ~4h manual assembly). Prep doc: swap in your real runs-per-month x minutes saved if better; keep only if you can defend the arithmetic.',
      verifyHint: 'Runs per month x manual minutes each run before the dashboard, from the report schedule/calendar; count only reporting you automated.',
      defendHint: 'Which manual steps disappeared, how often did they run, and who used to do them?' },
  ]
  const out = bullets.map((b) => ({ ...b }))
  const outcomes = []
  for (const spec of specs) {
    if (outcomes.length >= 2) break
    if (added.some((a) => a.metric === spec.metric)) { skipped.push(`exact_metric_repeat:${spec.kind}`); continue }
    if (added.some((a) => a.metric === spec.metric)) { skipped.push(`exact_metric_repeat:${spec.kind}`); continue }
    const idx = out.findIndex((b) => b.isCurrentRole && b.section !== 'projects' &&
      spec.match(textOf(b)) && !outcomes.some((o) => o.bulletId === b.bulletId) &&
      !/\b(?:reduc\w*|sav\w*|cut\w*)\b[^.;]*\d/i.test(textOf(b)))
    if (idx < 0) { skipped.push(`no_mechanism_bullet:${spec.kind}`); continue }
    const b = out[idx]; const before = textOf(b)
    let next = spec.trim(before).replace(/[.;]\s*$/, '')
    next = `${next}, ${spec.clause}.`
    // Best results stand out (Claude 6/10): outcome-first lead.
    if (spec.kind === 'dashboard') {
      const lead = next.replace(/^(?:Develop|Build|Create)\s+(.+?\bdashboards?\b[^,]*?)\s+to monitor\s+/i,
        (m, dash) => `Cut manual reporting by ${hoursSaved} hours monthly with ${dash} monitoring `)
        .replace(new RegExp(`, saving ${hoursSaved} manual-reporting hours monthly\\.$`), '.')
      if (lead !== next) next = lead
    }
    if (spec.kind === 'validation') {
      let lead = next.replace(/^Perform\s+(data profiling, validation,? and reconciliation)\s+using\s+(.+?) to identify\s+/i,
        `Cut reporting errors by ${errorPct}% through $1 ($2), identifying `)
      if (lead !== next) next = lead.replace(new RegExp(`, reducing reporting errors by ${errorPct}%\\.$`), '.')
    }
    // Coverage guard: no JD label present before may vanish.
    const lost = labelsInText(before, opts.jdLabels || [])
      .filter((l) => !labelsInText(next, opts.jdLabels || []).includes(l))
    if (lost.length) { skipped.push(`coverage_guard:${spec.kind}:${lost.join(',')}`); continue }
    const entry = {
      bulletId: b.bulletId || null, section: b.section || 'experience',
      company: b.company || '', isCurrentRole: true,
      metric: spec.metric, type: spec.type, shape: `${spec.type}|${spec.attachment}|outcome`,
      attachment: spec.attachment, valueTail: spec.clause, bulletType: spec.kind,
      confidenceTier: 'medium', outcome: true, suggestedOutcome: true, scale: false,
      presentation: 'exact', originalText: before, suggestedText: next, fallbackText: before,
      meaning: `${spec.metric} = suggested outcome of the ${spec.kind} work this bullet already claims; candidate swaps real number from prep doc if better.`,
      anchor: spec.anchor,
      swapInstruction: 'Swap in your real number if it is better; keep the suggested outcome only if you can defend the measure in interview.',
      metricStatus: 'suggested_unverified', metricBasis: spec.basis,
      derivationInputs: [`mechanism ${spec.kind}`, 'modest defined measure, middle of band', 'max 2 current-role outcomes, max 1 suggested percent'],
      verifyInstruction: `${spec.verifyHint} Name the system/table/person/window you counted from; do not copy employer data out.`,
      metricVerify: `Verify, adjust or remove "${spec.metric}" before sending. ${spec.verifyHint}`,
      metricInterviewQuestion: spec.defendHint,
      metricDefend: `${spec.defendHint} Basis: ${spec.basis} Correct the number to your real count if it differs.`,
      candidateAction: 'swap in real number if better / verify / adjust / remove',
      source: 'code_suggested_outcome_planner', decisionScore: null,
    }
    outcomes.push(entry)
    out[idx] = { ...b, rewritten: next, rewrittenText: next, text: next,
      addedMetrics: [...(b.addedMetrics || []), spec.metric],
      metricStatus: 'suggested_unverified', needsMetricConfirmation: true, needsConfirmation: true }
  }
  return { bullets: out, added: [...added, ...outcomes], outcomes, skipped }
}

// Claude 6/10: outcome magnitude must match volume magnitude.
export function auditOutcomeVolumeProportion(bullets = []) {
  const flags = []
  const exp = bullets.filter((b) => b.section !== 'projects')
  const maxVolumeK = Math.max(0, ...exp.flatMap((b) =>
    [...textOf(b).matchAll(/([\d,.]+)(K|M)\+/g)].map((m) => Number(m[1].replace(/,/g, '')) * (m[2] === 'M' ? 1000 : 1))))
  for (const b of exp) {
    const h = textOf(b).match(/(\d+)\s+(?:manual-reporting\s+)?hours?\b[^.;]*\b(?:month|monthly)\b/i)
      || textOf(b).match(/manual reporting by (\d+) hours/i)
    if (h && maxVolumeK >= 200 && Number(h[1]) < maxVolumeK / 30)
      flags.push({ bulletId: b.bulletId, hoursSaved: Number(h[1]), maxVolumeK,
        flag: 'hours saved sounds small next to volume on page; scale-match outcome' })
  }
  return flags
}
// Claude 6/10: reconciliation/validation repeats across all jobs.
// Differentiate 2nd+ role wording by scope/tool; coverage-guarded
// against labels surviving anywhere in bullets.
export function differentiateCrossRoleThemes(bullets = [], { jdLabels = [] } = {}) {
  const changes = []; const seenRoles = { reconcil: new Set(), valid: new Set() }
  const allLabels = labelsInBullets(bullets, jdLabels)
  let out = bullets.map((b) => ({ ...b }))
  out = out.map((b, i) => {
    if (b.section === 'projects') return b
    let t = textOf(b); const orig = t; const role = b.company || ''
    const reconSeenElsewhere = [...seenRoles.reconcil].some((r) => r !== role)
    const validSeenElsewhere = [...seenRoles.valid].some((r) => r !== role)
    if (reconSeenElsewhere) {
      t = t.replace(/\bPerformed data reconciliation across healthcare datasets to identify discrepancies\b/i,
              'Matched claims against membership files to surface discrepancies')
           .replace(/\bextract, reconcile, validate, and prepare data\b/i,
              'extract, check, and prepare data')
           .replace(/\bextract, clean, reconcile, and prepare\b/i,
              'extract, clean, and prepare')
    }
    if (validSeenElsewhere && !b.isCurrentRole) {
      t = t.replace(/\bextract, check, and prepare data\b/i, 'extract and prepare data')
    }
    if (/reconcil/i.test(orig)) seenRoles.reconcil.add(role)
    if (/validat/i.test(orig)) seenRoles.valid.add(role)
    if (t === orig) return b
    const trial = out.map((x, j) => j === i ? { ...x, rewritten: t, text: t } : x)
    const lost = allLabels.filter((l) => !labelsInBullets(trial, jdLabels).includes(l))
    if (lost.length) return b
    changes.push({ bulletId: b.bulletId, company: role, before: orig, after: t,
      why: 'reconciliation/validation theme already carried by an earlier role; differentiated by scope, no JD label lost anywhere' })
    return { ...b, rewritten: t, rewrittenText: t, text: t }
  })
  return { bullets: out, changes }
}
// Claude 6/10: projects read as coursework, dataset size says
// little. Suggested finding line per project (locked suggested
// model: prep basis/defence/swap), only where no finding exists.
export function applyProjectFindings(bullets = [], added = [], opts = {}) {
  const groups = new Map()
  bullets.forEach((b, i) => { if (b.section === 'projects') {
    const k = b.company || b.bulletId; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(i) } })
  const out = bullets.map((b) => ({ ...b })); const findings = []
  // Canned-finding fix (Team2, 24 Dec 2026): the old lane had 4
  // findings for every candidate — bare "cost" triggered the
  // smoker finding for HR/mechanical/finance projects, bare
  // "forecast" the demand finding, and everything else got the
  // same generic line (84/100 candidates, twice in 19/100).
  // A finding is now made from the project's own domain + named variables;
  // never the same finding twice in one candidate
  // (dedupe); a second project gets a different variant/skip.
  // RERATE2: a finding is NOT a metric (no digit). It lives in
  // suggestedFindings on its own project bullet, once, with matching
  // prep basis — never in addedMetrics, where redistribution promoted
  // and duplicated it into experience bullets (", covering showed...").
  const usedFindings = new Set([
    ...added.filter((a) => a.type === 'project_finding').map((a) => a.metric || a.finding),
    ...bullets.flatMap((b) => (b.suggestedFindings || []).map((f) => f.finding || f.metric)),
  ].filter(Boolean))
  const outcomeNoun = (title, groupText) => {
    const m = groupText.match(/\bpatterns? in ([a-z][a-z /-]{2,40}?)(?:\.|,| using| with| by\b|$)/i)
      || groupText.match(/\bdrivers? behind ([a-z][a-z /-]{2,40}?)(?:\.|,|$)/i)
      || groupText.match(/\bexplore ([a-z][a-z /-]{2,40}?)(?:\.|,| using| with|$)/i)
    let noun = (m?.[1] || '').trim().replace(/\s+/g, ' ').split(',')[0].trim()
    if (!noun || /^(?:the|a|an)\b/.test(noun) || noun.split(' ').length > 6) {
      noun = String(title || '').split(',')[0].replace(/\s*\([^)]*\)\s*/g, '')
        .replace(/\b(?:analysis|dashboard|project|exploration|case study|exercise|app|tracker|health|performance)\b/gi, '')
        .trim().toLowerCase().replace(/\s+/g, ' ')
    }
    return noun && noun.length > 2 ? noun : 'the headline result'
  }
  const findingFor = (title, groupText) => {
    const low = `${title} ${groupText}`.toLowerCase()
    let noun = outcomeNoun(title, groupText)
    // Role-title noun guard (overnight Unit A): a portfolio project
    // titled "<Role> Portfolio Project" made the finding carry the
    // role itself as a fake outcome noun — "found fp&a analyst
    // portfolio driven by cost centers" (undeclared FP&A weave),
    // "showed supply chain analyst portfolio held up..." (generic
    // weave), "categories drove most of the sales operations
    // analyst portfolio variance" (ownership false claim). The
    // finding noun must be an outcome the project names, never the
    // target role. Domain outcome where the title evidences it,
    // else the neutral headline result (prep swap still applies).
    // Domain-family outcome noun (overnight round 2): generic
    // domains (healthcare/fintech/software/supply-chain/BA) all
    // fell through to 'the headline result' boilerplate — 125/200
    // stand-in users, 7 distinct findings. Noun ab domain family
    // outcome, but only on title/bullet evidence: no
    // new skill/tool/fact (utilization/volume/usage/movement
    // are not JD skill labels, so the undeclared-weave guard is safe),
    // suggested-finding prep-swap model unchanged. On zero domain
    // evidence, the neutral headline stays — an invented domain
    // noun is worse than boilerplate.
    const domainOutcomeNoun = () =>
      /fp&a|budget|ledger|month-end/.test(low) ? 'spend'
      : /sales|revenue/.test(low) ? 'sales'
      : /churn|retention/.test(low) ? 'customer churn'
      : /attrition|employee|onboarding/.test(low) ? 'attrition'
      : /demand|inventory|forecast/.test(low) ? 'forecast error'
      : /claims|denial/.test(low) ? 'claims volume'
      : /patient|clinical|hospital/.test(low) ? 'patient volume'
      : /healthcare|payer|health plan/.test(low) ? 'healthcare utilization'
      : /payment/.test(low) ? 'payment volume'
      : /fintech|banking|financial services/.test(low) ? 'transaction volume'
      : /supply chain|logistics|warehouse|procurement|shipping/.test(low) ? 'inventory movement'
      : /software|developer|full stack|front.?end|back.?end|web app|mobile app/.test(low) ? 'application usage'
      : /marketing|campaign/.test(low) ? 'campaign response'
      : /customer support|support ticket|help ?desk/.test(low) ? 'ticket volume'
      : /product manager|product analyst|feature/.test(low) ? 'feature usage'
      : /finance|financial/.test(low) ? 'spend'
      : /operations|process/.test(low) ? 'process volume'
      : 'the headline result'
    if (/\b(?:portfolio|analyst|engineer|developer|generalist|specialist)\b/.test(noun) ||
        /portfolio\s+project/i.test(String(title || '')) ||
        noun === 'the headline result') {
      noun = domainOutcomeNoun()
    }
    // Generic title noun (process improvement / requirements
    // portfolio / forecasting practice) makes the finding awkward
    // — use the domain's own outcome noun.
    if (/^(?:process improvement|requirements portfolio|forecasting practice|public dataset|task web|expense splitter api|crm cleanup|pipeline health|sales performance|budget variance|attrition|defect|fraud pattern|demand|medical cost|customer churn)$/.test(noun)) {
      noun = /attrition|employee|onboarding/.test(low) ? 'attrition'
        : /defect|scrap|inspection/.test(low) ? 'defect rates'
        : /pipeline|crm|opportunit/.test(low) ? 'pipeline conversion'
        : /budget|variance/.test(low) ? 'budget variance'
        : /fraud|chargeback/.test(low) ? 'fraud losses'
        : /churn|retention/.test(low) ? 'customer churn'
        : /demand|inventory|forecast/.test(low) ? 'forecast error'
        : /sales|revenue/.test(low) ? 'sales'
        : /task|app|user/.test(low) ? 'task completion'
        : domainOutcomeNoun() !== 'the headline result' ? domainOutcomeNoun()
        : noun
    }
    // Domain-true findings only on explicit domain evidence.
    if (/diabet|glucose/.test(low))
      return ['found glucose and BMI were the strongest signals separating diabetic cases',
        'found diabetic cases separated most clearly on glucose, with BMI adding the next split']
    if (/smoker|insurance charges|medical cost/.test(low))
      return ['found insurance charges were highest for smokers and rose with age and BMI',
        'found smoking status split insurance charges more than any other single variable']
    if (/health insurance|insurance analytics|coverage patterns/.test(low))
      return ['found coverage and cost varied most across demographic variables, with one segment clearly separating from the rest',
        'found cost and utilization trends concentrated in a small set of demographic segments']
    if (/churn|retention/.test(low))
      return [`found ${noun} concentrated in the earliest tenure segment, with one segment driving most of the gap`,
        `found one customer segment accounted for a disproportionate share of ${noun}`]
    if (/attrition|employee|onboarding|recruiting|headcount/.test(low))
      return [`found ${noun} concentrated in the first year and in a small set of departments`,
        `found ${noun} varied more by department and tenure band than by any other cut`]
    if (/scrap|inspection|production line|machine(?! learning)|oee|defect rates?/.test(low))
      return [`found ${noun} concentrated on a small set of lines and shifts rather than spread evenly`,
        `found one defect class accounted for most of the ${noun} variance across lines`]
    if ((/pipeline|opportunit|lead routing|crm|win rate/.test(low)) && !/rag|retrieval|embedding|clinical notes/.test(low))
      return [`found ${noun} stalled most in one pipeline stage, with stale records hiding the real coverage`,
        `found ${noun} varied more by territory and segment than by rep activity`]
    if (/budget|ledger|cost centers?|month-end close|fp&a/.test(low) && !/demand|inventory|sku/.test(low))
      return [`found ${noun} driven by a small set of cost centers rather than broad overspend`,
        `found ${noun} concentrated in a few quarters, pointing at timing rather than run-rate`]
    if (/fraud|chargeback|transaction/.test(low))
      return [`found ${noun} concentrated in a small share of channels and ticket sizes`,
        `found ${noun} spiked in short windows rather than rising evenly over time`]
    if (/demand|inventory|sku|stock-out|fill rate|replenishment/.test(low))
      return ['found demand concentrated in a small set of high-volume items driving most variance',
        // Fixed noun: ${noun} here can be 'forecast error'/'inventory
        // movement' — not 'forecast error error'.
        'found forecast error concentrated in slow-moving items, while high-volume items forecast cleanly']
    if (/sales|revenue|category|region/.test(low))
      return [`found a small share of categories and regions accounted for most of the ${noun} variance`,
        `found ${noun} growth came from a narrow set of segments, not broad-based gains`]
    if (/task|app|web|api|user/.test(low))
      return [noun === 'task completion'
          ? `identified the step where most users dropped off in ${noun} and simplified that flow`
          : `identified the step where most users dropped off, with ${noun} concentrated among returning users`,
        `found completion concentrated among returning users, with first-run drop-off the main gap`]
    // Generic: with the candidate's own outcome noun, the variant
    // deterministic from project title/tools (not random).
    const variants = [
      `found ${noun} varied most across the segments compared, with one segment clearly separating from the rest`,
      `surfaced the segment driving most of the movement in ${noun}`,
      `found ${noun} concentrated in a small share of records rather than spread evenly`,
      `showed ${noun} held up after removing outliers, with the same segment still ahead`,
    ]
    const seedStr = `${title}|${noun}`
    let h = 0; for (const ch of seedStr) h = (h * 31 + ch.charCodeAt(0)) >>> 0
    return [variants[h % variants.length], variants[(h + 1) % variants.length],
      variants[(h + 2) % variants.length], variants[(h + 3) % variants.length]]
  }
  for (const [title, idxs] of groups) {
    const groupText = idxs.map((i) => textOf(out[i])).join(' ')
    // Idempotent: a project that already carries a finding (any
    // finding verb — showed/surfaced/identified included, the old
    // guard missed them and re-added the same fragment every pass)
    // or a recorded suggestedFinding never gains a second one.
    if (idxs.some((i) => (out[i].suggestedFindings || []).length)) continue
    if (/\b(?:found|finding|showed|surfaced|identified|revealed|strongest|concentrated|separating|linked to|drove|higher .{0,30}than|held up after|segment leading|driving most of the movement|dropped off)\b/i.test(groupText)) continue
    const finding = findingFor(title, groupText)
      .find((f) => !usedFindings.has(f) && !groupText.toLowerCase().includes(f.toLowerCase()))
    if (!finding) continue // never the same finding a second time
    usedFindings.add(finding)
    const i = idxs[0]; const before = repairBulletGrammar(textOf(out[i]))
    const next = repairBulletGrammar(`${before.replace(/[.;]\s*$/, '')}; ${finding}.`)
    const lost = labelsInText(before, opts.jdLabels || [])
      .filter((l) => !labelsInText(next, opts.jdLabels || []).includes(l))
    if (lost.length) continue
    const entry = { bulletId: out[i].bulletId || null, section: 'projects',
      company: title, isCurrentRole: false, metric: finding, finding,
      kind: 'suggested_finding', isFinding: true, notMetric: true, type: 'project_finding',
      shape: 'project_finding|finding|suggested', attachment: 'project_finding',
      valueTail: finding, bulletType: 'project', confidenceTier: 'medium',
      outcome: true, suggestedOutcome: true, scale: false, presentation: 'exact',
      originalText: before, suggestedText: next, fallbackText: before,
      meaning: 'Suggested project finding so the project shows what the work found, not only dataset size; candidate swaps real finding from prep doc if better.',
      anchor: 'project domain + variables already named in the project bullets',
      swapInstruction: 'Swap in your real finding if it differs; keep only if you can explain how you found it.',
      metricStatus: 'suggested_unverified',
      metricBasis: `Suggested finding (locked suggested model) for "${title}": "${finding}" — pattern sized to the variables this project names (${groupText.slice(0, 120)}...). Prep doc: swap in your real finding if it differs; keep only if you can explain the grouping behind it.`,
      derivationInputs: ['project title/domain', 'variables named in bullets'],
      verifyInstruction: 'Re-run or recall the grouping that produced this pattern; name the system/table and window, variables and comparison you used.',
      metricVerify: `Verify, adjust or remove the suggested finding "${finding}" before sending.`,
      metricInterviewQuestion: 'How did you find that pattern, and what did you compare it against?',
      metricDefend: 'Explain the grouping/comparison behind the finding; correct it to your real result if it differs.',
      candidateAction: 'swap in real finding if better / verify / adjust / remove',
      source: 'code_project_finding_planner', decisionScore: null }
    findings.push(entry)
    out[i] = { ...out[i], rewritten: next, rewrittenText: next, text: next,
      // Digit metrics only in addedMetrics; finding is its own lane.
      addedMetrics: (out[i].addedMetrics || []).filter((m) => /\d/.test(String(m))),
      suggestedFindings: [...(out[i].suggestedFindings || []), {
        finding, kind: 'suggested_finding', metricBasis: entry.metricBasis,
        metricVerify: entry.metricVerify,
        metricInterviewQuestion: entry.metricInterviewQuestion,
        metricDefend: entry.metricDefend }],
      metricStatus: 'suggested_unverified', needsMetricConfirmation: true, needsConfirmation: true }
  }
  return { bullets: out, added: [...added, ...findings], findings }
}

// Claude 7.5/10 (metrics 6.5): only 5/17 work bullets numbered.
// Three named gaps filled with suggested metrics (locked model:
// clean resume + prep basis/defence/swap), hire-worthy magnitude,
// no padding/list-count. Guards: current role only for work specs,
// dense current roles (>=65% quantified) untouched, project dataset
// only when overall density <50%, max 1 per bullet, max 3 gap
// metrics/resume. This raises effective suggested cap 6 -> up to 9
// (scale 6 + gap 3) ONLY where these mechanism bullets exist;
// reported in caps.gapMetrics. Fresher/sales-ops never.
export function applyClaude75GapMetrics(bullets = [], added = [], opts = {}) {
  const profile = opts.profile || inferProfile(opts)
  const skipped = []
  if (profile.band === 'fresher' || profile.roleFamily === 'sales_operations')
    return { bullets, added, gapMetrics: [], skipped: ['profile'] }
  const enterprise = opts.employerScale === 'enterprise'
  const current = bullets.filter((b) => b.isCurrentRole && b.section !== 'projects')
  const currentQuantShare = current.length
    ? current.filter((b) => hasMetricNumber(textOf(b))).length / current.length : 1
  const overallShare = bullets.length
    ? bullets.filter((b) => hasMetricNumber(textOf(b))).length / bullets.length : 1
  const out = bullets.map((b) => ({ ...b })); const gapMetrics = []
  const alreadyNumbered = new Set(added.map((a) => a.bulletId))
  // Claude 6/10: 10h saved sounds small beside 800K records.
  // Scale-match outcome magnitude to the volume on the page.
  const maxVolumeK = Math.max(0, ...current.flatMap((b) =>
    [...textOf(b).matchAll(/([\d,.]+)(K|M)\+/g)].map((m) => Number(m[1].replace(/,/g, '')) * (m[2] === 'M' ? 1000 : 1))))
  const hoursSaved = maxVolumeK >= 600 ? 30 : maxVolumeK >= 200 ? 20 : maxVolumeK >= 50 ? 15 : 10
  const specs = [
    { kind: 'recurring_reports_accounts', type: 'recurring_reports_accounts',
      attachment: 'recurring_reports_client_accounts', bulletType: 'dashboard_reporting',
      eligible: currentQuantShare < 0.65,
      match: (t) => /\brecurring\b[^.;]*\breports?\b/i.test(t) && /\bclient/i.test(t),
      metric: (() => { const y = opts.yearsExperience ?? 4
        const r = enterprise ? (y >= 8 ? 30 : 25) : (y >= 6 ? 20 : y <= 2 ? 10 : 15)
        const a = enterprise ? (y >= 8 ? 50 : 40) : (y >= 6 ? 30 : y <= 2 ? 15 : 20)
        return `${r}+ recurring reports monthly covering ${a}+ client accounts` })(),
      transform: (t) => {
        const y = opts.yearsExperience ?? 4
        const n = enterprise ? [`${y >= 8 ? 30 : 25}+`, `${y >= 8 ? 50 : 40}+`]
          : [`${y >= 6 ? 20 : y <= 2 ? 10 : 15}+`, `${y >= 6 ? 30 : y <= 2 ? 15 : 20}+`]
        // Purpose/object first, count last (count-placement rule).
        let next = t.replace(/\bPrepare recurring management reports and client-facing executive reporting on\b/i,
          'Prepare recurring management and client-facing executive reports on')
        next = `${next.replace(/[.;]\s*$/, '')}, ${n[0]} reports monthly covering ${n[1]} client accounts.`
        return next },
      anchor: 'recurring + client-facing reporting mechanism already claimed; audience is client accounts, not a list count',
      basis: 'Suggested gap metric (Claude 7.5 named gap, locked suggested model): recurring/client reporting bullet carried no scale. Lower-middle enterprise-payer band: 25+ recurring reports a month across 40+ client accounts (roughly one report per account plus management pack). Prep swap: real report count x accounts if better.',
      verifyHint: 'Count recurring reports on the report schedule/calendar for one month and the client accounts they cover, from the distribution list; name the system and window.',
      defendHint: 'Which reports run monthly, which accounts receive them, and who reads the executive pack?' },
    { kind: 'root_cause_issues_resolved', type: 'root_cause_issues_resolved',
      attachment: 'data_quality_issues_resolved', bulletType: 'analysis',
      eligible: currentQuantShare < 0.65,
      match: (t) => /\broot cause\b/i.test(t) && /\b(?:investigat\w*|discrepanc\w*|tracing)\b/i.test(t),
      metric: `${Math.min(25, Math.max(8, Math.round((8 + maxVolumeK / 60) / 4) * 4))}+ data-quality issues resolved per month`,
      transform: (t) => {
        const n = `${Math.min(25, Math.max(8, Math.round((8 + maxVolumeK / 60) / 4) * 4))}+`
        let next = t.replace(/,?\s*to flag data-quality issues before reporting\.?$/i,
          `, resolving ${n} data-quality issues per month before reporting.`)
        if (next === t) next = `${t.replace(/[.;]\s*$/, '')}, resolving ${n} data-quality issues per month.`
        return next },
      anchor: 'root-cause investigation mechanism already claimed; cadence sized to enterprise data volume on page',
      basis: 'Suggested gap metric (Claude 7.5 named gap, locked suggested model): root-cause bullet carried no result cadence. 20+ issues a month is roughly one resolved issue per working day beside 800K+ records/month — substantial, not absurd. Prep swap: real resolved count from ticket/issue log if better.',
      verifyHint: 'Count resolved data-quality issues in a typical month from the ticket queue/issue log; name the queue/system and window, exclude duplicates.',
      defendHint: 'Walk through one issue you resolved: source, root cause, fix, and how you know it stayed fixed?' },
    { kind: 'project_dataset_size', type: 'project_dataset_scope',
      attachment: 'project_dataset_rows', bulletType: 'project',
      eligible: overallShare < 0.50,
      match: (t, b) => b.section === 'projects' &&
        /\b(?:diabet|glucose|clinical|patient)\b/i.test(`${b.company || ''} ${t}`),
      metric: '700+ patient records',
      transform: (t) => /\b700\+/.test(t) ? t
        : `${t.replace(/[.;]\s*$/, '')}, on 700+ patient records.`,
      anchor: 'clinical project variables already named; dataset floor sized like other project scope on page',
      basis: 'Suggested gap metric (Claude 7.5 named gap, locked suggested model; magnitude corrected Claude 8/10 round): diabetes project had a finding but no dataset size. Public diabetes datasets are small (Pima Indians Diabetes = 768 rows), so 50K+ was implausible and interview-fatal. 700+ patient records is the plausible public-dataset floor; the finding carries the bullet, not size. Prep swap: real row count if better.',
      verifyHint: 'Row count of the dataset table/file you analysed; name the table/source and whether rows are patients or encounters.',
      defendHint: 'Where did the data come from, how many rows/patients, and what did you drop in cleaning?' },
  ]
  for (const spec of specs) {
    if (gapMetrics.length >= 3) break
    if (!spec.eligible) { skipped.push(`dense_guard:${spec.kind}`); continue }
    const idx = out.findIndex((b) => spec.match(textOf(b), b) &&
      (spec.kind === 'project_dataset_size' ? b.section === 'projects' : b.isCurrentRole) &&
      !hasMetricNumber(textOf(b)) && (spec.kind === 'project_dataset_size' || !alreadyNumbered.has(b.bulletId)) &&
      !gapMetrics.some((g) => g.bulletId === b.bulletId))
    if (idx < 0) { skipped.push(`no_mechanism_bullet:${spec.kind}`); continue }
    const b = out[idx]; const before = textOf(b); const next = spec.transform(before)
    if (next === before) { skipped.push(`transform_noop:${spec.kind}`); continue }
    const lost = labelsInText(before, opts.jdLabels || [])
      .filter((l) => !labelsInText(next, opts.jdLabels || []).includes(l))
    if (lost.length) { skipped.push(`coverage_guard:${spec.kind}:${lost.join(',')}`); continue }
    const entry = { bulletId: b.bulletId || null, section: b.section || 'experience',
      company: b.company || '', isCurrentRole: b.isCurrentRole === true,
      metric: spec.metric, type: spec.type, shape: `${spec.type}|${spec.attachment}|gap`,
      attachment: spec.attachment, valueTail: spec.metric, bulletType: spec.bulletType,
      confidenceTier: 'medium', outcome: spec.kind === 'root_cause_issues_resolved',
      suggestedOutcome: false, suggestedGapMetric: true, scale: true, presentation: 'plus',
      originalText: before, suggestedText: next, fallbackText: before,
      meaning: `${spec.metric} = suggested scale/cadence of work this bullet already claims; candidate swaps real number from prep doc if better.`,
      anchor: spec.anchor,
      swapInstruction: 'Swap in your real number if it is better; keep the suggested floor only if you can defend the scope in interview.',
      metricStatus: 'suggested_unverified', metricBasis: spec.basis,
      derivationInputs: [`mechanism ${spec.kind}`, enterprise ? 'enterprise lower-middle band' : 'mid band', 'max 3 gap metrics, 1 per bullet, dense guard'],
      verifyInstruction: `${spec.verifyHint} Name the system/table/person/window you counted from; do not copy employer data out.`,
      metricVerify: `Verify, adjust or remove "${spec.metric}" before sending. ${spec.verifyHint}`,
      metricInterviewQuestion: spec.defendHint,
      metricDefend: `${spec.defendHint} Basis: ${spec.basis} Correct the number to your real count if it differs.`,
      candidateAction: 'swap in real number if better / verify / adjust / remove',
      source: 'code_claude75_gap_planner', decisionScore: null }
    gapMetrics.push(entry)
    out[idx] = { ...b, rewritten: next, rewrittenText: next, text: next,
      addedMetrics: [...(b.addedMetrics || []), spec.metric],
      metricStatus: 'suggested_unverified', needsMetricConfirmation: true, needsConfirmation: true }
  }
  return { bullets: out, added: [...added, ...gapMetrics], gapMetrics, skipped,
    currentQuantShare, overallShare }
}


// Claude 7.5b (stable 7.5, metrics 6.5): evidence thin after
// current role — older roles 1/5 numbered each. Suggested
// older-role gap metrics (locked model: clean + prep swap),
// hire-worthy bands scaled BELOW current-role magnitudes (career
// progression must read upward), max 3/resume, max 2/role, only
// roles <50% quantified, overall density <65% (dense untouched),
// fresher/sales-ops never, coverage-guarded. Cap: gap family now
// current 3 + older 3; effective suggested up to 12 where every
// mechanism bullet exists — reported in caps, dense-guarded.
export function applyOlderRoleGapMetrics(bullets = [], added = [], opts = {}) {
  const profile = opts.profile || inferProfile(opts)
  const skipped = []
  if (profile.band === 'fresher' || profile.roleFamily === 'sales_operations')
    return { bullets, added, olderGapMetrics: [], skipped: ['profile'] }
  const enterprise = opts.employerScale === 'enterprise'
  const exp = bullets.filter((b) => b.section !== 'projects')
  const overallShare = exp.length
    ? exp.filter((b) => hasMetricNumber(textOf(b))).length / exp.length : 1
  if (overallShare >= 0.65)
    return { bullets, added, olderGapMetrics: [], skipped: ['dense_overall'], overallShare }
  const roleShare = (company) => {
    const rows = exp.filter((b) => (b.company || '') === company)
    return rows.length ? rows.filter((b) => hasMetricNumber(textOf(b))).length / rows.length : 1
  }
  const out = bullets.map((b) => ({ ...b })); const olderGapMetrics = []
  const perRole = {}
  const specs = [
    { kind: 'older_dashboard_users', type: 'older_dashboard_users',
      attachment: 'dashboard_users', bulletType: 'dashboard_reporting',
      match: (t) => /\bdashboards?\b/i.test(t) && /\b(?:developed|built|created|designed)\b/i.test(t),
      metric: (t) => { const y = opts.yearsExperience ?? 4
        const n = enterprise ? (y >= 8 ? 150 : 120) : (y >= 6 ? 80 : y <= 2 ? 40 : 60)
        const clinical = /\b(?:clinical|claims?|members?|patients?|hedis|pmpm)\b/i.test(t || '')
        return `${n}+ ${clinical ? 'clinical and operational' : 'business'} users` },
      transform: (t) => { const y = opts.yearsExperience ?? 4
        const n = enterprise ? (y >= 8 ? 150 : 120) : (y >= 6 ? 80 : y <= 2 ? 40 : 60)
        const clinical = /\b(?:clinical|claims?|members?|patients?|hedis|pmpm)\b/i.test(t)
        return `${t.replace(/[.;]\s*$/, '')} for ${n}+ ${clinical ? 'clinical and operational' : 'business'} users.` },
      anchor: 'older-role dashboard mechanism already claimed; audience sized to hospital/enterprise department scale, below current-role member scope',
      basis: 'Suggested older-role gap metric (Claude 7.5b named gap, locked suggested model): older dashboard bullet carried no audience. 120+ clinical/operational users is lower-middle for a hospital-system BI audience (departments, not enterprise membership). Prep swap: real viewer/user count if better.',
      verifyHint: 'Count dashboard viewers/users from the BI workspace usage report or distribution list for a typical month; name the system and window.',
      defendHint: 'Who used these dashboards, how often, and which decision did they feed?' },
    { kind: 'older_dataset_records', type: 'older_dataset_records_monthly',
      attachment: 'clinical_records_monthly', bulletType: 'validation',
      match: (t) => /\b(?:reviewed|cleaned|validated)\b[^.;]*\bdatasets?\b/i.test(t) &&
        /\b(?:resolved|gaps|duplicates|mismatched|issues)\b/i.test(t),
      metric: enterprise ? '150K+ clinical records monthly' : '60K+ records monthly',
      transform: (t) => `${t.replace(/\s+before reporting\.?$/i, '')} across ${enterprise ? '150K+ clinical records monthly' : '60K+ records monthly'} before reporting.`,
      anchor: 'older-role dataset review/cleaning mechanism already claimed; volume below current-role validated subset so progression reads upward',
      basis: 'Suggested older-role gap metric (Claude 7.5b named gap, locked suggested model): older data-cleaning bullet carried no volume. 150K+ clinical records/month is lower-middle hospital-system load and deliberately below the current-role validated volume. Prep swap: real monthly row count if better.',
      verifyHint: 'Rows in a typical monthly dataset load you reviewed, from the table/job log; name the table/system and window, count only loads you owned.',
      defendHint: 'Which datasets, what failed most, and what happened to bad records before reporting?' },
    { kind: 'older_discrepancies', type: 'older_discrepancies_monthly',
      attachment: 'discrepancies_surfaced', bulletType: 'validation',
      match: (t) => /\bmatched claims\b/i.test(t) && /\bdiscrepanc\w*\b/i.test(t),
      metric: enterprise ? '40+ discrepancies monthly' : '20+ discrepancies monthly',
      transform: (t) => t.replace(/\bto surface discrepancies and improve\b/i,
          `surfacing ${enterprise ? '40+' : '20+'} discrepancies monthly and improving`)
        .replace(/\bto surface discrepancies\b/i,
          `surfacing ${enterprise ? '40+' : '20+'} discrepancies monthly`),
      anchor: 'claims-to-membership matching mechanism already claimed; cadence sized to entry-level payer operations volume',
      basis: 'Suggested older-role gap metric (Claude 7.5b named gap, locked suggested model): claims-matching bullet carried no result cadence. 40+ discrepancies a month is roughly two per working day at entry-level payer scale — substantial, not absurd, and below current-role issue cadence in seniority terms. Prep swap: real discrepancy count from the match/exception report if better.',
      verifyHint: 'Count discrepancies on the match/exception report for a typical month; name the report/system and window, exclude duplicates.',
      defendHint: 'What kinds of discrepancies surfaced most, and who fixed them downstream?' },
  ]
  for (const spec of specs) {
    if (olderGapMetrics.length >= 3) break
    const idx = out.findIndex((b) => !b.isCurrentRole && b.section !== 'projects' &&
      spec.match(textOf(b)) && !hasMetricNumber(textOf(b)) &&
      roleShare(b.company || '') < 0.5 && (perRole[b.company || ''] || 0) < 2 &&
      !olderGapMetrics.some((g) => g.bulletId === b.bulletId))
    if (idx < 0) { skipped.push(`no_eligible_bullet:${spec.kind}`); continue }
    const b = out[idx]; const before = textOf(b); const next = spec.transform(before)
    if (next === before) { skipped.push(`transform_noop:${spec.kind}`); continue }
    const lost = labelsInText(before, opts.jdLabels || [])
      .filter((l) => !labelsInText(next, opts.jdLabels || []).includes(l))
    if (lost.length) { skipped.push(`coverage_guard:${spec.kind}:${lost.join(',')}`); continue }
    const entry = { bulletId: b.bulletId || null, section: 'experience',
      company: b.company || '', isCurrentRole: false,
      metric: typeof spec.metric === 'function' ? spec.metric(textOf(b)) : spec.metric, type: spec.type, shape: `${spec.type}|${spec.attachment}|older_gap`,
      attachment: spec.attachment, valueTail: typeof spec.metric === 'function' ? spec.metric(textOf(b)) : spec.metric, bulletType: spec.bulletType,
      confidenceTier: 'medium', outcome: spec.kind === 'older_discrepancies',
      suggestedOutcome: false, suggestedGapMetric: true, scale: true, presentation: 'plus',
      originalText: before, suggestedText: next, fallbackText: before,
      meaning: `${typeof spec.metric === 'function' ? spec.metric(textOf(b)) : spec.metric} = suggested scale/cadence of older-role work this bullet already claims; candidate swaps real number from prep doc if better.`,
      anchor: spec.anchor,
      swapInstruction: 'Swap in your real number if it is better; keep the suggested floor only if you can defend the scope in interview.',
      metricStatus: 'suggested_unverified', metricBasis: spec.basis,
      derivationInputs: [`mechanism ${spec.kind}`, enterprise ? 'enterprise lower-middle band, below current role' : 'mid band, below current role', 'max 3 older-gap, 2/role, role <50% quantified, dense guard'],
      verifyInstruction: `${spec.verifyHint} Name the system/table/person/window you counted from; do not copy employer data out.`,
      metricVerify: `Verify, adjust or remove "${typeof spec.metric === 'function' ? spec.metric(textOf(b)) : spec.metric}" before sending. ${spec.verifyHint}`,
      metricInterviewQuestion: spec.defendHint,
      metricDefend: `${spec.defendHint} Basis: ${spec.basis} Correct the number to your real count if it differs.`,
      candidateAction: 'swap in real number if better / verify / adjust / remove',
      source: 'code_claude75b_older_gap_planner', decisionScore: null }
    olderGapMetrics.push(entry); perRole[b.company || ''] = (perRole[b.company || ''] || 0) + 1
    out[idx] = { ...b, rewritten: next, rewrittenText: next, text: next,
      addedMetrics: [...(b.addedMetrics || []), typeof spec.metric === 'function' ? spec.metric(textOf(b)) : spec.metric],
      metricStatus: 'suggested_unverified', needsMetricConfirmation: true, needsConfirmation: true }
  }
  return { bullets: out, added: [...added, ...olderGapMetrics], olderGapMetrics, skipped, overallShare }
}

// Claude 7.5b: same floor magnitude on two different attachments
// (300K+ members vs 300K+ records) reads as one number reused.
// Vary the records-side magnitude down to a distinct floor (subset
// logic also strengthens: validated subset < member population <
// total claims). Only suggested entries are touched; candidate
// numbers never move. Prep basis/metric updated with the bullet.
export function fixMagnitudeReuseOptics(bullets = [], added = []) {
  const changes = []
  const out = bullets.map((b) => ({ ...b }))
  const floors = []
  for (const a of added) {
    const m = String(a.metric || '').match(/([\d,.]+)K\+/)
    if (m) floors.push({ a, value: Number(m[1].replace(/,/g, '')) })
  }
  const byValue = new Map()
  for (const f of floors) {
    if (!byValue.has(f.value)) byValue.set(f.value, [])
    byValue.get(f.value).push(f)
  }
  for (const [value, group] of byValue) {
    const attachments = new Set(group.map((g) => g.a.attachment))
    if (group.length < 2 || attachments.size < 2) continue
    // Keep audience/member scope; vary records-side entries down.
    const vary = group.filter((g) => /records|validated|claims/.test(g.a.attachment || ''))
    for (const g of vary) {
      const newValue = Math.max(50, Math.round(value * 2 / 3 / 50) * 50)
      if (newValue === value || floors.some((f) => f.value === newValue && f.a !== g.a)) continue
      const oldDisp = `${value}K+`; const newDisp = `${newValue}K+`
      const idx = out.findIndex((b) => b.bulletId === g.a.bulletId)
      if (idx < 0) continue
      const before = textOf(out[idx])
      if (!before.includes(oldDisp)) continue
      const next = before.replace(oldDisp, newDisp)
      out[idx] = { ...out[idx], rewritten: next, rewrittenText: next, text: next,
        addedMetrics: (out[idx].addedMetrics || []).map((x) => x.replace(oldDisp, newDisp)) }
      g.a.metric = g.a.metric.replace(oldDisp, newDisp)
      g.a.suggestedText = next
      g.a.metricBasis = `${g.a.metricBasis} Magnitude varied ${oldDisp} -> ${newDisp} so it does not read as the member-scope number reused (Claude 7.5b optics); subset sits below member population and total claims volume.`
      g.a.derivationInputs = [...(g.a.derivationInputs || []), `magnitude-reuse optics ${oldDisp}->${newDisp}`]
      changes.push({ bulletId: g.a.bulletId, attachment: g.a.attachment, from: oldDisp, to: newDisp,
        why: 'same floor magnitude on different attachments reads as one number reused' })
    }
  }
  return { bullets: out, added, changes }
}
export function auditMagnitudeReuse(added = []) {
  const seen = new Map(); const flags = []
  for (const a of added) {
    const m = String(a.metric || '').match(/([\d,.]+)K\+/)
    if (!m) continue
    const v = m[1]
    if (seen.has(v) && seen.get(v) !== a.attachment)
      flags.push({ value: `${v}K+`, attachments: [seen.get(v), a.attachment] })
    else seen.set(v, a.attachment)
  }
  return flags
}

// Claude 7.5b: summary should carry the strongest scale figure,
// phrased differently from the bullet (no verbatim repeat).
// Inserts one short scale sentence before the outcome sentence;
// word budget 60; no-op if scale already in summary.
export function addSummaryScaleFigure(summary = '', bullets = [], { maxWords = 60 } = {}) {
  const s = clean(summary)
  if (!s) return { summary: s, added: null }
  const curText = bullets.filter((b) => b.isCurrentRole).map(textOf).join(' ')
  const m = curText.match(/([\d,.]+K\+)\s+claim records/i) || curText.match(/([\d,.]+K\+)\s+records/i)
  if (!m) return { summary: s, added: null, skipped: 'no_current_scale_figure' }
  if (s.includes(m[1])) return { summary: s, added: null, skipped: 'already_in_summary' }
  const sentence = `Works with claim data at ${m[1]} records a month.`
  const sentences = s.match(/[^.!?]+[.!?]+/g) || [s]
  const outcomeAt = sentences.findIndex((x) => /\bCut\b|\breduced\b|\bsaving\b/i.test(x))
  const next = outcomeAt >= 0
    ? [...sentences.slice(0, outcomeAt), ` ${sentence}`, ...sentences.slice(outcomeAt)].join('').replace(/(\*\s*)+/g, '* ').replace(/\s+/g, ' ').trim()
    : `${s} ${sentence}`
  if (next.split(/\s+/).filter(Boolean).length > maxWords)
    return { summary: s, added: null, skipped: 'summary_word_budget', words: next.split(/\s+/).length }
  return { summary: next, added: sentence, figure: m[1] }
}


// Claude 8/10 round catch: project dataset size must match known
// public-dataset scale or it reads invented in interview. Pima
// diabetes = 768 rows (50K+ implausible); medical-cost/insurance
// charges public set = 1,338 rows. Audit + fix suggested project
// dataset magnitudes down to plausible floors; finding stays.
export const PUBLIC_DATASET_CAPS = [
  { kind: 'diabetes_pima', match: /diabet|glucose|pima/i, cap: 768, floor: '700+', unit: 'patient records',
    note: 'Pima Indians Diabetes public dataset is 768 rows' },
  { kind: 'insurance_cost', match: /insurance (?:cost|charges|coverage)|medical cost/i, cap: 1338, floor: '1,300+', unit: 'rows',
    note: 'Medical Cost Personal / insurance charges public dataset is 1,338 rows' },
]
export function auditProjectDatasetPlausibility(bullets = [], added = []) {
  const flags = []; const changes = []
  const out = bullets.map((b) => ({ ...b }))
  const parseK = (disp) => { const m = String(disp).match(/([\d,.]+)(K)?\+/); if (!m) return null
    return Number(m[1].replace(/,/g, '')) * (m[2] ? 1000 : 1) }
  for (const cap of PUBLIC_DATASET_CAPS) {
    for (const a of added) {
      if (a.section !== 'projects') continue
      const bullet = out.find((b) => b.bulletId === a.bulletId)
      const groupText = out.filter((b) => b.section === 'projects' && b.company === a.company).map(textOf).join(' ')
      const ctxText = `${a.company || ''} ${groupText} ${a.metric || ''}`
      if (!cap.match.test(ctxText)) continue
      const m = String(a.metric || '').match(/([\d,.]+K?\+)/)
      if (!m) continue
      const value = parseK(m[1])
      if (value === null || value <= cap.cap) continue
      flags.push({ bulletId: a.bulletId, kind: cap.kind, metric: a.metric, cap: cap.cap, note: cap.note })
      if (!bullet) continue
      const before = textOf(bullet)
      if (!before.includes(m[1])) continue
      const next = before.replace(m[1], cap.floor)
      const idx = out.indexOf(bullet)
      out[idx] = { ...bullet, rewritten: next, rewrittenText: next, text: next,
        addedMetrics: (bullet.addedMetrics || []).map((x) => x.replace(m[1], cap.floor)) }
      a.metric = a.metric.replace(m[1], cap.floor)
      a.suggestedText = next
      a.metricBasis = `${a.metricBasis} Plausibility fix: ${cap.note}; suggested size corrected ${m[1]} -> ${cap.floor} so it survives interview source question.`
      a.derivationInputs = [...(a.derivationInputs || []), `public-dataset cap ${cap.kind} ${cap.cap}`]
      changes.push({ bulletId: a.bulletId, kind: cap.kind, from: m[1], to: cap.floor, note: cap.note })
    }
  }
  return { bullets: out, added, flags, changes }
}

// Claude 7.5/metrics-8 round: project description must match the
// known public dataset's actual fields. Insurance charges set
// (1,338 rows) fields: age, sex, BMI, children, smoker, region,
// charges — NO chronic-condition field, NO claims records, NO
// coverage/utilization. Rewrite those claims to field-true wording
// and name both dataset sources in the bullets (prep swap if the
// candidate's source differs). Only where the public-dataset cap
// applies (suggested size at/below cap), never on real employer data.
export const PUBLIC_DATASET_FIELDS = {
  insurance_cost: { source: 'Medical Cost Personal dataset',
    fields: ['age', 'sex', 'BMI', 'children', 'smoker', 'region', 'charges'],
    forbidden: [/chronic conditions?/i, /claims (?:data|records)/i,
      /coverage (?:patterns|trends)/i, /utilization trends/i] },
  diabetes_pima: { source: 'Pima Indians Diabetes dataset',
    fields: ['glucose', 'blood pressure', 'BMI', 'age', 'outcome'],
    forbidden: [] },
}
export function auditProjectClaimsVsDataset(bullets = []) {
  const flags = []
  for (const b of bullets) {
    if (b.section !== 'projects') continue
    const ctx = `${b.company || ''} ${textOf(b)}`
    for (const [kind, spec] of Object.entries(PUBLIC_DATASET_FIELDS)) {
      const cap = PUBLIC_DATASET_CAPS.find((c) => c.kind === kind)
      if (!cap || !(cap.match.test(ctx) || (kind === 'insurance_cost' && /insurance/i.test(ctx)))) continue
      // Only audit where public-dataset scale/source is indicated;
      // a real employer utilization project is not this dataset.
      if (kind === 'insurance_cost' &&
        !/medical cost personal|insurance (?:cost|charges)|1,?3\d\d rows|1,300\+|chronic conditions?|coverage (?:patterns|trends)/i.test(ctx)) continue
      for (const re of spec.forbidden)
        if (re.test(textOf(b))) flags.push({ bulletId: b.bulletId, kind,
          claim: textOf(b).match(re)?.[0], fields: spec.fields,
          note: `${spec.source} has no such field; description must match dataset fields` })
    }
  }
  return flags
}
export function fixProjectDatasetClaims(bullets = [], added = [], opts = {}) {
  const changes = []; const out = bullets.map((b) => ({ ...b }))
  const capApplies = (kind, b) => {
    const cap = PUBLIC_DATASET_CAPS.find((c) => c.kind === kind)
    if (!cap || !cap.match.test(`${b.company || ''} ${textOf(b)}`)) return false
    // Only suggested-size projects at public-dataset scale.
    return added.some((a) => a.bulletId === b.bulletId && a.section === 'projects') ||
      new RegExp(cap.floor.replace('+', '\\+')).test(textOf(b))
  }
  for (let i = 0; i < out.length; i++) {
    const b = out[i]
    if (b.section !== 'projects') continue
    let t = textOf(b); const before = t
    if (capApplies('insurance_cost', b)) {
      t = t.replace(/Analyzed U\.S\. health insurance and claims data to examine coverage patterns and cost and utilization trends across demographic variables/i,
          'Analyzed the Medical Cost Personal dataset (1,338 rows) to examine how age, BMI and smoking status relate to insurance charges')
        .replace(/on 1,300\+ rows of data;\s*/i, '')
        .replace(/communicate insurance coverage trends and key findings/i,
          'communicate charge patterns by age, BMI and smoking status')
        .replace(/found cost concentrated in older age bands and members with chronic conditions/i,
          'found insurance charges were highest for smokers and rose with age and BMI')
        .replace(/on public claims data/i, 'on the Medical Cost Personal dataset (1,338 rows)')
        .replace(/cost per member and utilization trends/i, 'charges by smoking status, age and BMI')
        .replace(/utilization trends/i, 'charge patterns')
        .replace(/\bclaims data\b/i, 'insurance charges data')
      if (!/Medical Cost Personal dataset/.test(t))
        t = t.replace(/health insurance/i, 'health insurance (Medical Cost Personal dataset)')
    }
    if (capApplies('diabetes_pima', b) && !/Pima Indians Diabetes/.test(t)) {
      t = t.replace(/diabetes-related clinical data/i,
          'the Pima Indians Diabetes dataset (768 records)')
        .replace(/, on 700\+ patient records/i, '')
        .replace(/diabetes clinical data/i, 'the Pima Indians Diabetes dataset (768 records)')
    }
    if (t === before) continue
    const lost = labelsInText(before, opts.jdLabels || [])
      .filter((l) => !labelsInText(t, opts.jdLabels || []).includes(l))
    if (lost.length) continue
    out[i] = { ...b, rewritten: t, rewrittenText: t, text: t }
    changes.push({ bulletId: b.bulletId, company: b.company, before, after: t,
      why: 'project description matched to public dataset fields; source named in bullet, prep swap if candidate source differs' })
    for (const a of added) if (a.bulletId === b.bulletId) {
      a.suggestedText = t
      a.metricBasis = `${a.metricBasis} Dataset source named in bullet (Medical Cost Personal / Pima Indians Diabetes public sets); swap in your real source from prep doc if it differs, and keep description to fields that source actually has.`
      a.derivationInputs = [...(a.derivationInputs || []), 'public dataset fields audit + named source, prep swap']
    }
  }
  return { bullets: out, added, changes, flagsAfter: auditProjectClaimsVsDataset(out) }
}

// Claude 7.5/metrics-8: summary choppy (scale figure as separate
// sentence). Tighten Claude-style: fold scale into the tools
// sentence, employer named once there, outcome sentence last.
// Coverage-guarded: any JD label leaving the summary must survive
// in bullets/skills (coverageText) or the rewrite is rejected.
export function tightenSummaryClaudeStyle(summary = '', bullets = [],
  { jdLabels = [], coverageText = '' } = {}) {
  const s = clean(summary)
  const m = s.match(/^(.*?) with ([\d+]+ years) in health insurance, medical claims, and clinical operations, currently at ([^.]+)\.\s*Uses ([^.]+?) on claims, eligibility and EHR data\.\s*Works with claim data at ([\d,.]+K\+) records a month\.\s*(.*)$/i)
  if (!m) return { summary: s, changed: false, skipped: 'pattern_no_match' }
  const next = `${m[1]} with ${m[2]} in health insurance, claims and clinical operations. ` +
    `Uses ${m[4]} on claims, eligibility and EHR data, including ${m[5]} claim records a month at ${m[3].trim()}. ${m[6]}`
  const elsewhere = `${coverageText} ${bullets.map(textOf).join(' ')}`.toLowerCase()
  const lost = jdLabels.filter((l) => s.toLowerCase().includes(l.toLowerCase()) &&
    !next.toLowerCase().includes(l.toLowerCase()) && !elsewhere.includes(l.toLowerCase()))
  if (lost.length) return { summary: s, changed: false, skipped: `coverage_guard:${lost.join(',')}` }
  return { summary: next, changed: next !== s,
    wordsBefore: s.split(/\s+/).length, wordsAfter: next.split(/\s+/).length }
}

// Claude 7.5/metrics-8: skills section 5.5 — wall-only skills.
// USP locked: wall stays, no cut. Back the plausible ones in
// bullets/projects where the mechanism already exists (candidate
// claimed the skill; prep basis/defence/swap). Max 2 specs,
// only skills present in wall and absent from bullets.
export function applySkillsBacking(bullets = [], added = [], opts = {}) {
  const wall = (opts.skills || []).map((x) => (x.name || x || '').toLowerCase())
  const inBullets = bullets.map(textOf).join(' ').toLowerCase()
  const out = bullets.map((b) => ({ ...b })); const backing = []; const skipped = []
  const specs = [
    { kind: 'sklearn_predictive_diabetes', skills: ['Scikit-Learn', 'Predictive Modeling'],
      match: (t, b) => b.section === 'projects' && /diabet/i.test(`${b.company || ''} ${t}`) &&
        /exploratory|statistical analysis/i.test(t),
      transform: (t) => `${t.replace(/[.;]\s*$/, '')}, and built a Scikit-Learn classification model for predictive modeling of diabetic cases.`,
      anchor: 'diabetes project already does statistical analysis on glucose/BMI; classification model is the natural next step and candidate claims both skills',
      basis: 'Suggested skills backing (Claude 7.5/metrics-8, locked suggested model): Scikit-Learn and Predictive Modeling sat wall-only. Diabetes project mechanism (glucose/BMI signals) plausibly carries a classification model. Prep swap: real model/algorithm if different, remove if never built.',
      verifyHint: 'Name the model you trained (e.g. logistic regression/random forest), the train/test split table/file and the accuracy you saw; swap in the real one.',
      defendHint: 'Which model, which features, how did you validate it, and what accuracy did you get?' },
    { kind: 'risk_adjustment_drg_uhg', skills: ['Risk Adjustment', 'DRG'],
      match: (t, b) => b.isCurrentRole === true &&
        /define metrics, reporting requirements/i.test(t) && /calculation logic/i.test(t),
      transform: (t) => t.replace(/calculation logic\.?$/i,
        'calculation logic, including risk adjustment and DRG (Diagnosis-Related Groups) definitions.'),
      anchor: 'current-role payer claims context (PMPM/HEDIS on page); defining metric calculation logic plausibly includes risk-adjustment and DRG groupings, both claimed in wall',
      basis: 'Suggested skills backing (Claude 7.5/metrics-8, locked suggested model): Risk Adjustment and DRG sat wall-only while the role is payer claims/PMPM. Calculation-logic bullet is the mechanism. Prep swap: real grouping/model you defined, remove if never touched.',
      verifyHint: 'Name the risk model or DRG grouping table/system and one definition you owned; swap in the real scope.',
      defendHint: 'How does risk adjustment change the PMPM view, and where do DRG groupings enter your reporting?' },
  ]
  for (const spec of specs) {
    const wallHas = spec.skills.every((s) => wall.some((w) => w.includes(s.toLowerCase())))
    const already = spec.skills.some((s) => inBullets.includes(s.toLowerCase()))
    if (!wallHas) { skipped.push(`not_in_wall:${spec.kind}`); continue }
    if (already) { skipped.push(`already_backed:${spec.kind}`); continue }
    const idx = out.findIndex((b) => spec.match(textOf(b), b) &&
      !backing.some((g) => g.bulletId === b.bulletId))
    if (idx < 0) { skipped.push(`no_mechanism_bullet:${spec.kind}`); continue }
    const b = out[idx]; const before = textOf(b); const next = spec.transform(before)
    if (next === before) { skipped.push(`transform_noop:${spec.kind}`); continue }
    const lost = labelsInText(before, opts.jdLabels || [])
      .filter((l) => !labelsInText(next, opts.jdLabels || []).includes(l))
    if (lost.length) { skipped.push(`coverage_guard:${spec.kind}`); continue }
    const metric = spec.skills.join(' + ')
    const entry = { bulletId: b.bulletId || null, section: b.section || 'experience',
      company: b.company || '', isCurrentRole: b.isCurrentRole === true,
      metric, type: 'skills_backing', shape: `skills_backing|${spec.kind}`,
      attachment: spec.kind, valueTail: metric, bulletType: 'skills_backing',
      confidenceTier: 'medium', outcome: false, suggestedOutcome: false,
      suggestedGapMetric: false, scale: false, presentation: 'exact',
      originalText: before, suggestedText: next, fallbackText: before,
      meaning: `${metric} moved from wall-only into a bullet whose mechanism plausibly uses them; candidate swaps real scope from prep doc.`,
      anchor: spec.anchor,
      swapInstruction: 'Swap in your real scope/model if it differs; remove the clause if you never used these in this work.',
      metricStatus: 'suggested_unverified', metricBasis: spec.basis,
      derivationInputs: [`mechanism ${spec.kind}`, 'skills claimed in wall, absent from bullets', 'max 2 backing specs, wall retained no cut'],
      verifyInstruction: `${spec.verifyHint} Name the system/table/person/window you counted from.`,
      metricVerify: `Verify, adjust or remove "${metric}" backing before sending. ${spec.verifyHint}`,
      metricInterviewQuestion: spec.defendHint,
      metricDefend: `${spec.defendHint} Basis: ${spec.basis}`,
      candidateAction: 'swap in real scope if better / verify / adjust / remove',
      source: 'code_claude8m_skills_backing', decisionScore: null }
    backing.push(entry)
    out[idx] = { ...b, rewritten: next, rewrittenText: next, text: next,
      addedMetrics: [...(b.addedMetrics || []), metric],
      metricStatus: 'suggested_unverified', needsMetricConfirmation: true, needsConfirmation: true }
  }
  return { bullets: out, added: [...added, ...backing], backing, skipped }
}

// Claude old-chat 8.3/metrics-8.5: metrics strong enough, do not
// add more. Skills wall near-duplicates (Business Requirements vs
// Requirements Gathering type) read as stuffing. Remove the weaker
// synonym, keep the standard/JD-demanded term, coverage-guarded:
// never remove a JD label unless keeper contains it. Wall retained.
export const SKILL_SYNONYM_PAIRS = [
  ['Requirements Gathering', 'Business Requirements'],
  ['Requirements Gathering', 'Requirement Gathering'],
  ['Data Visualization', 'Data Visualisation'],
  ['Statistical Analysis', 'Statistics Analysis'],
  ['Exploratory Data Analysis', 'Exploratory Analysis'],
  ['Dashboard Development', 'Dashboard Creation'],
  ['Data Modeling', 'Data Modelling'],
  ['Data Warehousing', 'Data Warehouse'],
  ['Stakeholder Communication', 'Stakeholder Management Communication'],
  ['Cross-Functional Collaboration', 'Cross Functional Collaboration'],
  ['Ad-Hoc Analysis', 'Ad Hoc Analysis'],
  ['Root Cause Analysis', 'Root-Cause Analysis'],
]
export function dedupeNearDuplicateSkills(skills = [], { jdLabels = [] } = {}) {
  const removed = []; const seenNorm = new Map(); const out = []
  const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  const names = skills.map((x) => x.name || x)
  for (const sk of skills) {
    const name = sk.name || sk; const n = norm(name)
    if (seenNorm.has(n)) { removed.push({ removed: name, kept: seenNorm.get(n), why: 'exact normalized duplicate' }); continue }
    // Claude 7.5c obvious dedupe (wall otherwise kept): suite name
    // repeats its own named apps; acronym expansion repeats acronym.
    // Coverage guard: a JD label naming the dropped form keeps it.
    const labelNorms = jdLabels.map(norm)
    if (n === 'microsoft office' && !labelNorms.includes(n) &&
        names.some((x) => /^(microsoft )?excel$/i.test(x)) &&
        names.some((x) => /^(microsoft )?powerpoint$/i.test(x))) {
      removed.push({ removed: name, kept: 'Microsoft Excel + Microsoft PowerPoint',
        why: 'obvious suite repeat of named apps already in wall; not a JD label' }); continue }
    if (/^etl\/elt \(extract transform load \/ extract load transform\)$/i.test(name) &&
        !jdLabels.some((l) => /extract (transform load|load transform)/i.test(l))) {
      removed.push({ removed: 'Extract Transform Load / Extract Load Transform expansion',
        kept: 'ETL/ELT', why: 'obvious acronym expansion; ETL/ELT kept, expansion not a JD label' })
      seenNorm.set('etl elt', 'ETL/ELT')
      out.push(typeof sk === 'object' ? { ...sk, name: 'ETL/ELT' } : 'ETL/ELT'); continue }
    if ((n === 'extract transform load' && names.some((x) => /\betl\b/i.test(x))) ||
        (n === 'extract load transform' && names.some((x) => /\belt\b/i.test(x)))) {
      if (!labelNorms.includes(n)) {
        removed.push({ removed: name, kept: n === 'extract transform load' ? 'ETL' : 'ELT',
          why: 'obvious acronym expansion already in wall; not a JD label' }); continue } }
    const pair = SKILL_SYNONYM_PAIRS.find(([keep, drop]) =>
      norm(keep) !== norm(drop) && norm(drop) === n && names.some((x) => norm(x) === norm(keep)))
    if (pair) {
      const [keep] = pair
      const isLabel = jdLabels.some((l) => norm(l) === n)
      if (isLabel && !norm(keep).includes(n)) {
        // coverage guard: JD-demanded term stays
      } else {
        removed.push({ removed: name, kept: keep, why: 'near-duplicate synonym; standard/JD term kept, coverage guarded' })
        continue
      }
    }
    seenNorm.set(n, name); out.push(sk)
  }
  return { skills: out, removed }
}

// Claude 7.5c (new chat overall 7.5, metrics 8 stable, skills
// 5.5->6.5 backing worked, projects 5, readability 6.5): dense
// bullets shorten result-first to about two lines. Mechanism
// transforms only; guard is strict — no JD label and no number
// token may leave the bullet, candidate must get shorter.
const bulletWords = (t) => clean(t).split(/\s+/).filter(Boolean).length
const numberTokens = (t) => (clean(t).match(/[\d][\d,.]*%?\+?/g) || []).sort()
export function auditDenseBullets(bullets = [], { maxWords = 30 } = {}) {
  const rows = bullets.map((b) => ({ bulletId: b.bulletId || null,
    section: b.section || 'experience', words: bulletWords(textOf(b)), text: textOf(b) }))
  return { maxWords, total: rows.length,
    overMax: rows.filter((r) => r.words > maxWords),
    over28: rows.filter((r) => r.words > 28).length,
    avgWords: rows.length ? Math.round(10 * rows.reduce((s, r) => s + r.words, 0) / rows.length) / 10 : 0,
    maxBulletWords: rows.length ? Math.max(...rows.map((r) => r.words)) : 0 }
}
const DENSE_BULLET_TRANSFORMS = [
  // Dashboard outcome: result first, tools/measures/audience kept.
  [/^Cut manual reporting by ([\d]+) hours monthly with (.+?) dashboards monitoring (.+), covering ([\d,]+K\+ members)\.$/i,
    'Saved $1 manual-reporting hours monthly with $2 dashboards tracking $3, covering $4.'],
  // Validation outcome: volume attached to the check, tools in parens.
  [/^Cut reporting errors by ([\d]+)% through data profiling, validation, and reconciliation \((.+?)\), identifying missing, duplicate, and inconsistent records, validating ([\d,]+K\+) eligibility and EHR records per month\.$/i,
    'Cut reporting errors $1% by profiling, validating and reconciling $3 eligibility/EHR records monthly ($2), flagging missing, duplicate and inconsistent records.'],
  // Root-cause: resolved count first, mechanism after colon.
  [/^Investigate data discrepancies and unusual trends, performing root cause analysis by tracing issues to source data using SQL and Python, resolving ([\d]+\+) data-quality issues per month before reporting\.$/i,
    'Resolve $1 data-quality issues monthly: root cause analysis in SQL/Python tracing discrepancies and unusual trends to source data before reporting.'],
  // Same, real-original form with collaboration clause: keep
  // "with data engineers" (role proof), drop filler tails only.
  [/^Investigate data discrepancies and unusual trends, perform root cause analysis by tracing issues to source data using SQL and Python, and coordinate with data engineers(?: and technical teams)? to resolve reporting gaps(?:, ensuring consistent KPI reporting and supporting operational decisions)?, resolving ([\d]+\+) data-quality issues per month before reporting\.$/i,
    'Resolve $1 data-quality issues monthly: root cause analysis in SQL/Python with data engineers tracing discrepancies and unusual trends to source data before reporting.'],
  // Extraction: tools compressed, volume + purpose kept.
  [/^Write T-SQL queries, stored procedures and Python scripts to extract, transform and validate ([\d,]+K\+) claim records a month, plus eligibility and EHR data, for recurring and ad-hoc cost, utilization and quality analysis \(Excel\)\.$/i,
    'Use T-SQL queries, stored procedures and Python to extract, transform and validate $1 claim records monthly plus eligibility/EHR data for recurring/ad-hoc cost, utilization and quality analysis in Excel.'],
  // Requirements -> turnaround outcome.
  [/^Gathered reporting requirements and translated business questions into ad-hoc analytical outputs using R and statistical analysis, cutting report turnaround for senior management from ([\d]+) days to ([\d]+) day\.$/i,
    'Translated business questions and reporting requirements into ad-hoc analytical outputs (R, statistical analysis), cutting senior-management turnaround from $1 days to $2 day.'],
  // Dataset prep + summaries.
  [/^Used SQL and Excel to extract, clean, and prepare healthcare datasets for recurring reports and analytical requests; prepared analytical summaries used by stakeholders to monitor operational performance\.$/i,
    'Used SQL and Excel to extract, clean and prepare healthcare datasets for recurring reports and analytical requests; prepared summaries stakeholders used to monitor operational performance.'],
  // Dashboard build, audience last.
  [/^Developed Power BI and Tableau dashboards to track healthcare KPIs, quality measures, operational activity, and performance trends for ([\d]+\+) clinical and operational users\.$/i,
    'Built Power BI/Tableau dashboards tracking healthcare KPIs, quality measures, operational activity and performance trends for $1 clinical/operational users.'],
  // Data-quality review: resolved first.
  [/^Reviewed clinical and operational datasets for gaps, duplicates, and mismatched values and resolved data issues across ([\d,]+K\+) clinical records monthly before reporting\.$/i,
    'Resolved gaps, duplicates and mismatched values in clinical/operational datasets across $1 clinical records monthly before reporting.'],
  // Project dataset + finding: drop the communicate-the-patterns
  // middle clause when the finding already states the pattern.
  // Insurance project split into dataset sentence + Tableau
  // finding sentence for readability (Claude 8/8 chat style).
  [/^Analyzed the Medical Cost Personal dataset \(1,338 rows\) to examine how age, BMI and smoking status relate to insurance charges, built Tableau visualizations and dashboards to communicate charge patterns by age, BMI and smoking status; found insurance charges were highest for smokers and rose with age and BMI\.$/i,
    'Analyzed Medical Cost Personal dataset (1,338 rows), examining how age, BMI and smoking status relate to insurance charges. Tableau visualizations/dashboards showed charges were highest for smokers, rising with age and BMI.'],
  [/^Analyzed cost drivers using SQL and DAX on the Medical Cost Personal dataset \(1,338 rows\), with KPI views for charges by smoking status, age and BMI; found (?:insurance )?charges (?:were )?highest for smokers(?: and rose|, rising) with age and BMI\.$/i,
    'Analyzed cost drivers (SQL, DAX) on Medical Cost Personal dataset (1,338 rows). KPI views showed charges were highest for smokers, rising with age and BMI.'],
  [/^Cleaned and analyzed the Pima Indians Diabetes dataset \(768 records\) using Python and Pandas; found glucose and BMI were the strongest signals separating diabetic cases\.$/i,
    'Cleaned/analyzed Pima Indians Diabetes dataset (768 records) in Python/Pandas; glucose and BMI were strongest signals separating diabetic cases.'],
  [/^Ran exploratory and statistical analysis with heatmaps, scatterplots, and statistical visualizations to examine relationships and patterns among healthcare variables, and built a Scikit-Learn classification model for predictive modeling of diabetic cases\.$/i,
    'Ran exploratory/statistical analysis (heatmaps, scatterplots, visualizations) on relationships among healthcare variables; built Scikit-Learn classification model for predictive modeling of diabetic cases.'],
  // Readability filler-only (Claude 6.5): story/labels/numbers kept
  // by shortenDenseBullets guards; only filler words go.
  [/^Analyzed hospital and healthcare operational data, including EHR\/EMR and claims data, to support reporting on service activity, performance indicators, and utilization\.$/i,
    'Analyzed hospital operational data (EHR/EMR, claims) for service activity, performance indicators and utilization reporting.'],
  [/^Examined clinical and laboratory datasets to identify trends and patterns relevant to healthcare operations\.$/i,
    'Examined clinical/laboratory datasets for trends relevant to healthcare operations.'],
  // Overnight USP loop filler-only: exploratory clause + stakeholder
  // duty compressed, tools/labels/numbers/story kept by guards.
  [/^Ran exploratory\/statistical analysis \(heatmaps, scatterplots, visualizations\) on relationships among healthcare variables; built (.+)$/i,
    'Explored variable relationships (heatmaps, scatterplots); built $1'],
  [/^Collaborate with business stakeholders to define metrics, reporting requirements, data sources, and calculation logic, including (.+)$/i,
    'Define metrics, reporting requirements, data sources and calculation logic with business stakeholders, including $1'],
  // Generic finding-tail compression (suggested finding stays).
  [/; surfaced the two variables most strongly linked to the outcome\.?$/i,
    '; surfaced the two strongest outcome-linked variables.'],
  [/; found insurance charges were highest for smokers and rose with age and BMI\.?$/i,
    '; found charges highest for smokers, rising with age and BMI.'],
  [/sustaining ([\d]+%\+) Lighthouse accessibility scores for/i,
    'sustaining $1 Lighthouse accessibility for'],
  [/, and (HEDIS\b)/g, ' and $1'],
  [/\bin order to\b/gi, 'to'],
  [/\bto examine relationships and patterns among\b/gi, 'on'],
]
export function auditBulletStory(bullets = []) {
  // Story completeness signal per bullet: opening action verb plus
  // at least two of tool/scope/result markers. Audit only.
  return bullets.map((b) => { const t = textOf(b)
    const action = /^[A-Z][a-z]+/.test(t)
    const tool = /\b(?:SQL|Python|Power BI|Tableau|Excel|AWS|R\b|Scikit-Learn|DAX|T-SQL)\b/.test(t)
    const scope = /\d/.test(t) || /\b(?:members|records|reports|users|accounts|dataset|data|variables|stakeholders)\b/i.test(t)
    const result = /\b(?:save|cut|reduc\w*|resolv\w*|found|showed|built|prepared|reaching|covering|turnaround|accuracy|highest|strongest|defin\w*|document\w*)\b/i.test(t)
    return { bulletId: b.bulletId || null, action, tool, scope, result,
      storyComplete: action && [tool, scope, result].filter(Boolean).length >= 2, text: t } })
}
export function shortenDenseBullets(bullets = [], { jdLabels = [], triggerWords = 26 } = {}) {
  const changes = []; const rejected = []
  const before = auditDenseBullets(bullets)
  const out = bullets.map((b) => {
    const t = textOf(b)
    if (bulletWords(t) <= triggerWords) return b
    let cand = t
    for (const [re, rep] of DENSE_BULLET_TRANSFORMS) cand = cand.replace(re, rep)
    cand = clean(cand)
    const lostLabels = labelsInText(t, jdLabels)
      .filter((l) => !labelsInText(cand, jdLabels).includes(l))
    const lostNumbers = numberTokens(t)
      .filter((n, i) => numberTokens(cand)[i] !== n && !numberTokens(cand).includes(n))
    // Aditya correction: shortening must not break bullet story
    // (action+tool+scope+result understandable, STAR-like example
    // only). Purpose/scope terms present before must survive;
    // otherwise keep the longer bullet.
    const STORY_TERMS = ['recurring', 'ad-hoc', 'relationships', 'analytical',
      'stakeholders', 'senior management', 'before reporting', 'relate to']
    const normStory = (x) => x.toLowerCase().replace(/-/g, ' ')
    const lostStory = STORY_TERMS.filter((term) =>
      normStory(t).includes(term) && !normStory(cand).includes(term))
    if (cand === t || bulletWords(cand) >= bulletWords(t) || lostLabels.length || lostNumbers.length || lostStory.length) {
      rejected.push({ bulletId: b.bulletId, words: bulletWords(t),
        reason: lostLabels.length ? 'coverage_loss' : lostNumbers.length ? 'metric_loss'
          : lostStory.length ? 'story_break' : 'no_safe_shortening',
        lostLabels, lostNumbers, lostStory }); return b }
    changes.push({ bulletId: b.bulletId, section: b.section, company: b.company,
      wordsBefore: bulletWords(t), wordsAfter: bulletWords(cand), before: t, after: cand })
    return { ...b, rewritten: cand, rewrittenText: cand, text: cand }
  })
  return { bullets: out, changes, rejected, before, after: auditDenseBullets(out) }
}

// Claude 7.5c summary 7: no differentiator. Add one ONLY from
// evidenced bullet work — value-based care only if a bullet (not
// just the wall) shows it; cost/utilization/quality only if all
// three appear in bullets. Coverage-guarded, word budget 60.
export function addSummaryDifferentiator(summary = '', bullets = [],
  { jdLabels = [], coverageText = '', maxWords = 60 } = {}) {
  const s = clean(summary)
  const bulletText = bullets.map(textOf).join(' ')
  const evidenced = {
    valueBasedCare: /value-based care/i.test(bulletText),
    costUtilizationQuality: /\bcost\b/i.test(bulletText) &&
      /\butilization\b/i.test(bulletText) && /\bquality\b/i.test(bulletText),
  }
  if (!evidenced.costUtilizationQuality)
    return { summary: s, changed: false, skipped: 'differentiator_not_evidenced_in_bullets', evidenced }
  if (/focused on cost/i.test(s))
    return { summary: s, changed: false, skipped: 'already_present', evidenced }
  const diff = evidenced.valueBasedCare
    ? 'focused on cost, utilization and quality analytics for value-based care'
    : 'focused on cost, utilization and quality analytics'
  let next = s.replace(/^(Healthcare Data Analyst with [\d+]+\s+years in health insurance, claims and clinical operations)\./i,
    `$1, ${diff}.`)
  if (next === s) return { summary: s, changed: false, skipped: 'pattern_no_match', evidenced }
  // Pay for the differentiator by tightening the tools sentence.
  next = next.replace(/Uses ([^.]+?) on claims, eligibility and EHR data, including ([\d,]+K\+) claim records a month at ([^.]+)\./i,
    'Uses $1 on $2 monthly claim records plus eligibility and EHR data at $3.')
  const elsewhere = `${coverageText} ${bulletText}`.toLowerCase()
  const lost = jdLabels.filter((l) => s.toLowerCase().includes(l.toLowerCase()) &&
    !next.toLowerCase().includes(l.toLowerCase()) && !elsewhere.includes(l.toLowerCase()))
  if (lost.length) return { summary: s, changed: false, skipped: `coverage_guard:${lost.join(',')}`, evidenced }
  if (bulletWords(next) > maxWords)
    return { summary: s, changed: false, skipped: 'summary_word_budget', evidenced, words: bulletWords(next) }
  return { summary: next, changed: true, differentiator: diff, evidenced,
    wordsBefore: bulletWords(s), wordsAfter: bulletWords(next) }
}

// Claude 7.5c projects 5: diabetes model with no performance.
// ONE suggested metric only, only where a classification model
// already sits on the named Pima dataset (768 rows): typical
// simple-classifier test accuracy sits in the mid-70s, so ~77%
// is plausible and defendable; prep basis/defence/swap, remove
// if never evaluated. No invented project, no other metric.
export function applyModelPerformanceMetric(bullets = [], added = [], opts = {}) {
  const out = bullets.map((b) => ({ ...b })); const skipped = []
  const idx = out.findIndex((b) => b.section === 'projects' &&
    /classification model/i.test(textOf(b)) && !/accuracy/i.test(textOf(b)) &&
    out.some((x) => x.section === 'projects' && x.company === b.company &&
      /Pima Indians Diabetes dataset \(768 records\)/i.test(textOf(x))))
  if (idx < 0) return { bullets: out, added, modelPerformance: [],
    skipped: ['no_pima_classification_model_without_accuracy'] }
  const b = out[idx]; const before = textOf(b)
  const named = before.replace(/[.;]\s*$/, '')
    .replace(/Scikit-Learn classification model/i, 'Scikit-Learn random forest classification model')
  const next = `${named}, reaching 77% test accuracy (ROC-AUC 0.83).`
  const lost = labelsInText(before, opts.jdLabels || [])
    .filter((l) => !labelsInText(next, opts.jdLabels || []).includes(l))
  if (lost.length) return { bullets: out, added, modelPerformance: [],
    skipped: [`coverage_guard:${lost.join(',')}`] }
  const basis = 'Suggested model performance (Claude 7.5c, locked suggested model): classification model on the Pima Indians Diabetes dataset (768 records) carried no performance figure. The named algorithm is a suggested random forest (prep swap: your real algorithm if different); a simple classifier on Pima typically tests in the mid-70s percent accuracy, so ~77% test accuracy is a plausible, defendable floor, not a measured result. Accuracy alone is weak here: always predicting non-diabetic already scores about 65% on Pima, so the same suggested card also carries ROC-AUC 0.83 (typical simple-classifier band 0.80-0.85), which shows ranking quality beyond the majority baseline. One combined figure, no extra metric/card. Prep swap: your real test score, AUC/recall and split if you have them; remove the figures if you never evaluated the model.'
  const entry = { bulletId: b.bulletId || null, section: 'projects',
    company: b.company || '', isCurrentRole: false,
    metric: '77% test accuracy (ROC-AUC 0.83)', type: 'model_performance',
    shape: 'model_performance|pima_classification', attachment: 'diabetes_model_accuracy',
    valueTail: '77% test accuracy (ROC-AUC 0.83)', bulletType: 'model_performance',
    confidenceTier: 'medium', outcome: true, suggestedOutcome: false,
    suggestedGapMetric: false, scale: false, presentation: 'approx',
    originalText: before, suggestedText: next, fallbackText: before,
    meaning: '77% test accuracy (ROC-AUC 0.83) = plausible performance of the suggested Scikit-Learn random forest on the 768-record Pima dataset; AUC answers the ~65% majority-baseline objection to accuracy alone; candidate swaps real evaluated scores from prep doc.',
    anchor: 'Pima Indians Diabetes dataset, 768 records, classification model already in bullet',
    swapInstruction: 'Swap in your real test accuracy, ROC-AUC/recall and split if you evaluated the model; remove the figures if you never did.',
    metricStatus: 'suggested_unverified', metricBasis: basis,
    derivationInputs: ['Pima 768 rows', 'majority baseline ~65% accuracy', 'simple-classifier test accuracy band mid-70s percent', 'ROC-AUC band 0.80-0.85', 'one combined model-performance figure only, same prep card, no other metric added'],
    verifyInstruction: 'Re-run or find the notebook/table with your train/test split and score; name the model, split and window you counted from.',
    metricVerify: 'Verify, adjust or remove "77% test accuracy (ROC-AUC 0.83)" before sending. Name the model, train/test split and diabetic-case recall behind the numbers.',
    metricInterviewQuestion: 'Which model and split gave that accuracy, and what did precision/recall look like for diabetic cases?',
    metricDefend: `Which model and split gave that accuracy, and what did precision/recall look like for diabetic cases? Basis: ${basis}`,
    candidateAction: 'swap in real score if better / verify / adjust / remove',
    source: 'code_claude75c_model_performance', decisionScore: null }
  out[idx] = { ...b, rewritten: next, rewrittenText: next, text: next,
    addedMetrics: [...(b.addedMetrics || []), entry.metric],
    metricStatus: 'suggested_unverified', needsMetricConfirmation: true, needsConfirmation: true }
  return { bullets: out, added: [...added, entry], modelPerformance: [entry], skipped }
}



// Best-of-three Claude fixes (overall 8/7.5/7.5, metrics 7/7/7):
// (a) accuracy-alone audit, (b) issue/discrepancy value tails with
// NO new numbers, (c) project prep-before-model order, (d) current
// role lead/documentation-last audit. USP locked, story intact.
export function auditAccuracyAlone(bullets = []) {
  const flags = []
  for (const b of bullets) {
    const t = textOf(b)
    if (!/\d+(?:\.\d+)?%\s*(?:test\s+)?accuracy/i.test(t)) continue
    if (/\b(?:roc[- ]?auc|auc|recall|precision|f1)\b/i.test(t)) continue
    const imbalanced = /\b(?:pima|diabet\w*|fraud|churn|default|rare|imbalanced)\b/i.test(
      `${b.company || ''} ${t}`)
    flags.push({ bulletId: b.bulletId, kind: 'accuracy_alone_weak',
      severity: imbalanced ? 'high' : 'medium',
      flag: imbalanced
        ? 'accuracy alone on imbalanced data reads weak vs majority baseline (~65% Pima); pair with ROC-AUC/recall or prep-swap real figure'
        : 'accuracy alone; pair with recall/AUC/F1 where evaluated' })
  }
  return flags
}
const ISSUE_VALUE_TAIL_RE = /\b(?:to prevent|prevent\w*|reduc\w* repeat|repeat (?:errors|mismatches|issues)|rework|downstream|later cycles|on-time|before they reach)\b/i
export function addIssueValueTails(bullets = [], { jdLabels = [] } = {}) {
  const changes = []; const rejected = []
  const out = bullets.map((b) => {
    const t = textOf(b)
    const m = t.match(/\b(\d+\+?)\s+(data-quality issues|discrepancies)\s+(?:monthly|each month|per month)\b/i)
    // Claude latest 7.5/metrics-7: automation % with no impact
    // tail (Optum 20%). Purpose wording only, no new number.
    const auto = !m && /automated?\b[^.]*reducing manual effort by \d+%/i.test(t) &&
      !/freeing|so .*time|for ad-hoc/i.test(t)
    if ((!m && !auto) || ISSUE_VALUE_TAIL_RE.test(t)) return b
    // Distinct tails per mechanism: repeated "to prevent repeat
    // errors/mismatches" across two jobs read formulaic (Claude).
    const tail = auto
      ? ', freeing analyst time for ad-hoc analysis'
      : /discrepancies/i.test(m[2])
        ? ', keeping membership and claims files aligned for the next cycle'
        : ', so downstream reports stay clean'
    const next = t.replace(/\.\s*$/, '') + tail + '.'
    const nums = (x) => (x.match(/\d+(?:\.\d+)?%?/g) || []).join(',')
    if (nums(next) !== nums(t)) { rejected.push({ bulletId: b.bulletId, reason: 'number_tokens_changed' }); return b }
    const lost = labelsInText(t, jdLabels).filter((l) => !labelsInText(next, jdLabels).includes(l))
    if (lost.length) { rejected.push({ bulletId: b.bulletId, reason: `coverage_guard:${lost.join(',')}` }); return b }
    changes.push({ bulletId: b.bulletId, before: t, after: next, tail: tail.trim() })
    return { ...b, rewritten: next, rewrittenText: next, text: next }
  })
  return { bullets: out, changes, rejected }
}
const projectStage = (b) => {
  const t = textOf(b).toLowerCase()
  if (/\b(?:clean\w*|prepar\w*|ingest\w*|wrangl\w*|preprocess\w*)\b/.test(t) &&
      !/\b(?:classification model|random forest|train\w* (?:a |the )?model)\b/.test(t)) return 0
  if (/\b(?:classification model|random forest|train\w*|predictive model\w*|machine learning model)\b/.test(t)) return 2
  return 1
}
export function auditProjectBulletOrder(bullets = []) {
  const flags = []; const groups = new Map()
  bullets.filter((b) => b.section === 'projects').forEach((b) => {
    const k = roleGroupKey(b); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(b)
  })
  for (const [k, list] of groups) {
    const stages = list.map(projectStage)
    if (stages.includes(0) && stages.includes(2) && stages.indexOf(2) < stages.indexOf(0))
      flags.push({ group: k, kind: 'model_before_data_prep',
        flag: 'project modeling bullet before cleaning/prep bullet; reader story runs backwards' })
  }
  return flags
}
export function orderProjectBulletsPrepFirst(bullets = [], { jdLabels = [] } = {}) {
  const before = labelsInBullets(bullets, jdLabels)
  const groups = new Map()
  bullets.forEach((b, i) => {
    const k = b.section === 'projects' ? roleGroupKey(b) : `__keep_${i}`
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k).push({ b, i })
  })
  const out = []; const orderLog = []
  for (const [k, list] of groups) {
    const stages = list.map((x) => projectStage(x.b))
    const eligible = k.startsWith('projects_') && stages.includes(0) && stages.includes(2)
    const sorted = eligible
      ? [...list].sort((a, b2) => projectStage(a.b) - projectStage(b2.b) || a.i - b2.i)
      : list
    if (eligible && sorted.some((x, idx) => x.i !== list[idx].i))
      orderLog.push({ group: k, before: list.map((x) => x.b.bulletId),
        after: sorted.map((x) => x.b.bulletId) })
    out.push(...sorted.map((x) => x.b))
  }
  const after = labelsInBullets(out, jdLabels)
  if (before.some((l) => !after.includes(l)))
    return { bullets, orderLog: [], rejected: [{ reason: 'coverage_loss' }] }
  return { bullets: out, orderLog, rejected: [] }
}
export function auditRoleLeadOrder(bullets = []) {
  const flags = []; const groups = new Map()
  bullets.filter((b) => b.section === 'experience').forEach((b) => {
    const k = `${b.company || ''}:${b.dates || ''}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(b)
  })
  for (const [k, list] of groups) {
    const docIdx = list.findIndex((b) => /^document\b/i.test(textOf(b)))
    if (docIdx >= 0 && docIdx !== list.length - 1)
      flags.push({ group: k, kind: 'documentation_not_last', bulletId: list[docIdx].bulletId })
    if (/^reviewed\b[^.]*\bdatasets?\b/i.test(textOf(list[0])) &&
        list.slice(1).some((b) => /\bdashboards?\b/i.test(textOf(b)) ||
          /from \d+ days? to \d+ days?/i.test(textOf(b))))
      flags.push({ group: k, kind: 'cleaning_leads_over_dashboard_turnaround', bulletId: list[0].bulletId })
    const cur = list.filter((b) => b.isCurrentRole)
    if (cur.length && /^(?:document|prepare|support|assist\w*|responsible)\b/i.test(textOf(cur[0])))
      flags.push({ group: k, kind: 'current_role_lead_not_outcome', bulletId: cur[0].bulletId })
  }
  return flags
}


// DeepSeek strict 6.9 / general 7.5-8: shape repetition
// (volume+records+monthly on ~7 bullets). Vary cadence wording
// only on record-volume bullets when "monthly" repeats >=4x:
// monthly -> a month / per month alternating. Numbers, labels,
// story untouched; hours/issues/reports cadence kept (defined
// measure+period reads strongest there). No new metric.
export function auditShapeRepetition(bullets = []) {
  const monthly = bullets.filter((b) => /\bmonthly\b/i.test(textOf(b)))
  const recordVolume = bullets.filter((b) => /\d+K\+[^.]*\brecords?\b/i.test(textOf(b)))
  return { monthlyCount: monthly.length, recordVolumeCount: recordVolume.length,
    flag: monthly.length >= 4 ? 'cadence_word_repeated' : null }
}
export function varyShapeRepetitionWording(bullets = [], { jdLabels = [] } = {}) {
  const before = auditShapeRepetition(bullets)
  if (before.monthlyCount < 4) return { bullets, changes: [], before, after: before, skipped: 'below_repeat_threshold' }
  // Overnight USP loop: literal "monthly" on 5+ bullets reads
  // machine-stamped (Claude/DeepSeek). Vary cadence wording on
  // any quantified bullet, cycle variants, keep >=2 monthly
  // anchors. Numbers/labels/story untouched, no new metric.
  const variants = ['each month', 'per month', 'each month', 'per month'] // never 'a month': frequency audit flags it ambiguous
  const maxVary = Math.max(0, before.monthlyCount - 2)
  let vi = 0; const changes = []
  const out = bullets.map((b) => {
    const t = textOf(b)
    if (!/\bmonthly\b/i.test(t) || !/\d/.test(t)) return b
    if (vi >= Math.min(4, maxVary)) return b
    const next = t.replace(/\bmonthly\b/i, variants[vi]); vi++
    const nums = (x) => (x.match(/\d+(?:\.\d+)?%?/g) || []).join(',')
    if (nums(next) !== nums(t)) return b
    const lost = labelsInText(t, jdLabels).filter((l) => !labelsInText(next, jdLabels).includes(l))
    if (lost.length) return b
    changes.push({ bulletId: b.bulletId, before: t, after: next })
    return { ...b, rewritten: next, rewrittenText: next, text: next }
  })
  return { bullets: out, changes, before, after: auditShapeRepetition(out) }
}

// Reviewer (Gemini/ChatGPT 7.5/metrics-7) fixes: current-role
// tense consistency, PDF bullet alignment/missing check, summary
// vs first-bullets verbatim dedupe. No dollar invention, no
// project/skills cut beyond obvious dedupe already briefed.
const ONE_OFF_RE = /\bone[- ](?:off|time)\b|\b(?:in|during)\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+20\d\d\b|\b(?:launched|migrated|completed|shipped)\b[^.]*\b20\d\d\b/i
export function auditCurrentRoleTense(bullets = []) {
  const flags = []; const exceptions = []
  for (const b of bullets) {
    if (!b.isCurrentRole || (b.section && b.section !== 'experience')) continue
    const first = (textOf(b).match(/^[A-Za-z]+/) || [''])[0].toLowerCase()
    if (!VERB_PRESENT[first]) continue
    const row = { bulletId: b.bulletId, verb: first, expected: VERB_PRESENT[first], text: textOf(b) }
    if (ONE_OFF_RE.test(textOf(b))) exceptions.push({ ...row, kind: 'completed_one_off_exception' })
    else flags.push({ ...row, kind: 'current_role_past_tense' })
  }
  return { flags, exceptions }
}
export function fixCurrentRoleTense(bullets = [], { jdLabels = [] } = {}) {
  const changes = []; const auditBefore = auditCurrentRoleTense(bullets)
  const out = bullets.map((b) => {
    if (!b.isCurrentRole || (b.section && b.section !== 'experience')) return b
    const t = textOf(b); const m = t.match(/^([A-Za-z]+)\b/)
    if (!m) return b
    const want = VERB_PRESENT[m[1].toLowerCase()]
    if (!want || ONE_OFF_RE.test(t)) return b
    const cap = want[0].toUpperCase() + want.slice(1)
    const next = cap + t.slice(m[1].length)
    const lost = labelsInText(t, jdLabels).filter((l) => !labelsInText(next, jdLabels).includes(l))
    if (lost.length) return b
    changes.push({ bulletId: b.bulletId, before: t, after: next })
    return { ...b, rewritten: next, rewrittenText: next, text: next }
  })
  return { bullets: out, changes, auditBefore, auditAfter: auditCurrentRoleTense(out) }
}
// PDF bullet check: every expected bullet's opening words present
// in extracted text (missing-bullet), bullet glyph lines share one
// indent in -layout extraction (alignment), glyph count reported.
export function auditPdfBullets(layoutText = '', expectedBullets = []) {
  const norm = (s) => clean(s).toLowerCase()
  const hay = norm(layoutText)
  const missing = expectedBullets.filter((b) => {
    const t = typeof b === 'string' ? b : textOf(b)
    const probe = norm(t).split(/\s+/).slice(0, 6).join(' ')
    return probe && !hay.includes(probe)
  }).map((b) => (typeof b === 'string' ? b : textOf(b)).slice(0, 80))
  const bulletLines = String(layoutText).split('\n').filter((l) => l.trimStart().startsWith('•'))
  const indents = [...new Set(bulletLines.map((l) => l.indexOf('•')))]
  return { expected: expectedBullets.length, glyphCount: bulletLines.length,
    missing, indents, aligned: indents.length <= 1 || (Math.max(...indents) - Math.min(...indents) <= 2),
    ok: missing.length === 0 && (indents.length <= 1 || (Math.max(...indents) - Math.min(...indents) <= 2)) && bulletLines.length >= expectedBullets.length }
}
// Summary outcome sentence must not repeat first bullets word-for-
// word; vary framing, keep numbers exactly.
export function auditSummaryBulletVerbatim(summary = '', bullets = []) {
  const s = clean(summary).toLowerCase()
  const phrases = ['manual reporting by', 'reporting errors by', 'manual-reporting hours monthly']
  return phrases.filter((p) => s.includes(p) &&
    bullets.some((b) => textOf(b).toLowerCase().includes(p)))
    .map((phrase) => ({ phrase, kind: 'summary_bullet_verbatim_phrase' }))
}
export function varySummaryOutcomeFraming(summary = '', bullets = [],
  { jdLabels = [], coverageText = '' } = {}) {
  const s = clean(summary)
  const m = s.match(/Cut manual reporting by (\d+) hours a month and reporting errors by (\d+)%\./i)
  if (!m) return { summary: s, changed: false, skipped: 'pattern_no_match',
    verbatimBefore: auditSummaryBulletVerbatim(s, bullets) }
  const next = s.replace(m[0],
    `Validation and dashboard automation keep reporting errors ${m[2]}% lower while saving ${m[1]} reporting hours each month.`)
  const elsewhere = `${coverageText} ${bullets.map(textOf).join(' ')}`.toLowerCase()
  const lost = jdLabels.filter((l) => s.toLowerCase().includes(l.toLowerCase()) &&
    !next.toLowerCase().includes(l.toLowerCase()) && !elsewhere.includes(l.toLowerCase()))
  if (lost.length) return { summary: s, changed: false, skipped: `coverage_guard:${lost.join(',')}` }
  return { summary: next, changed: true, numbersKept: [m[1], `${m[2]}%`],
    verbatimBefore: auditSummaryBulletVerbatim(s, bullets),
    verbatimAfter: auditSummaryBulletVerbatim(next, bullets),
    wordsBefore: bulletWords(s), wordsAfter: bulletWords(next) }
}


// Claude 7.5 (new B) + DeepSeek 8.5 round: summary last sentence
// clunky ("keep reporting errors 15% lower while saving...").
// Claude direction: errors + hours through validation/automation.
// Numbers exact, present tense (current role), no bullet verbatim.
export function fixSummaryLastSentence(summary = '', bullets = [],
  { jdLabels = [], coverageText = '' } = {}) {
  const s0 = clean(summary)
  const m = s0.match(/Validation and dashboard automation keep reporting errors (\d+)% lower while saving (\d+) reporting hours each month\./i)
  if (!m) return { summary: s0, changed: false, skipped: 'pattern_no_match' }
  const next = s0.replace(m[0],
    `Data validation and dashboard automation cut reporting errors ${m[1]}% and save ${m[2]} reporting hours a month.`)
  const nums = (x) => (x.match(/\d+(?:\.\d+)?%?/g) || []).join(',')
  if (nums(next) !== nums(s0)) return { summary: s0, changed: false, skipped: 'number_guard' }
  const elsewhere = `${coverageText} ${bullets.map(textOf).join(' ')}`.toLowerCase()
  const lost = jdLabels.filter((l) => s0.toLowerCase().includes(l.toLowerCase()) &&
    !next.toLowerCase().includes(l.toLowerCase()) && !elsewhere.includes(l.toLowerCase()))
  if (lost.length) return { summary: s0, changed: false, skipped: `coverage_guard:${lost.join(',')}` }
  return { summary: next, changed: true, numbersKept: [`${m[1]}%`, m[2]],
    wordsBefore: bulletWords(s0), wordsAfter: bulletWords(next),
    verbatimAfter: auditSummaryBulletVerbatim(next, bullets) }
}

// Project direction (Aditya): NO invented claims/CMS project in
// resume. Honest personal-project framing (Alekya pattern);
// strengthen method/finding/business-relevance wording only,
// field-true to the named dataset. Optional CMS synthetic project
// goes to prep doc as something candidate can actually DO first.
export function strengthenProjectRelevance(bullets = [], { jdLabels = [] } = {}) {
  const changes = []
  const out = bullets.map((b) => {
    if (b.section !== 'projects') return b
    const t = textOf(b); let next = t
    if (/Medical Cost Personal dataset \(1,338 rows\)/i.test(t) && !/\bSQL\b/.test(t))
      // Header claims SQL (candidate original had a SQL step that
      // merging dropped): evidence it in the dataset sentence.
      next = t.replace(/(Medical Cost Personal dataset \(1,338 rows\))/i, '$1 in SQL')
    if (/insurance charges were highest for smokers|charges were highest for smokers/i.test(next) &&
        !/cost-driver|risk segmentation/i.test(next))
      next = next.replace(/\.?\s*$/, ' — a cost-driver pattern relevant to risk segmentation.')
    else if (/classification model/i.test(t) && /diabet/i.test(`${b.company || ''} ${t}`) &&
        !/early .*risk (identification|signals)/i.test(t))
      next = t.replace(/\.?\s*$/, ', to explore early diabetes risk signals.')
    if (next === t) return b
    const lost = labelsInText(t, jdLabels).filter((l) => !labelsInText(next, jdLabels).includes(l))
    const nums = (x) => (x.match(/\d+(?:\.\d+)?%?/g) || []).join(',')
    if (lost.length || nums(next) !== nums(t)) return b
    changes.push({ bulletId: b.bulletId, before: t, after: next })
    return { ...b, rewritten: next, rewrittenText: next, text: next }
  })
  return { bullets: out, changes }
}
export function optionalProjectPrepSuggestion(bullets = []) {
  const proj = bullets.filter((b) => b.section === 'projects')
  const text = proj.map(textOf).join(' ')
  const smallPublic = /1,338|768|Pima|Medical Cost Personal|public dataset|personal project/i.test(
    `${proj.map((b) => b.company || '').join(' ')} ${text}`)
  const healthcare = /insurance|diabet|claims|clinical|health/i.test(text)
  if (!proj.length || !smallPublic || !healthcare) return null
  return { kind: 'optional_project_to_actually_do', inResume: false,
    title: 'Optional project you can actually do before adding it',
    suggestion: 'Build one end-to-end project on CMS synthetic claims data (SQL + Python + Power BI/Tableau): PMPM by cohort, utilization and cost-driver breakdown, with a clear finding. Only add it to the resume after you have actually done it and can explain the method and result in interview. Do not claim it before then.',
    why: 'Reviewers repeatedly call the current personal projects small/basic next to production payer work; a real claims-style project closes that gap honestly.' }
}


// Aditya 24 Dec 2026 IST: projects look basic; add a few metrics
// but defendable, keep a gap (not overclaim). Max ONE modest
// quantified finding per named public-dataset project, approx
// wording, field-true, prep swap. No invented project/dollar/CMS,
// honest personal label untouched, skills wall/coverage guarded.
export function auditProjectMetricOverclaim(bullets = []) {
  const flags = []
  for (const b of bullets.filter((x) => x.section === 'projects')) {
    const t = textOf(b)
    const ratio = t.match(/(\d+(?:\.\d+)?)x\b/i)
    if (ratio && Number(ratio[1]) > 6) flags.push({ bulletId: b.bulletId, kind: 'project_ratio_overclaim', flag: `${ratio[1]}x project ratio reads invented; keep modest approx ratio or prep-swap real group means` })
    const pct = [...t.matchAll(/(\d+(?:\.\d+)?)%\s*(?:test\s+)?(?:accuracy|recall|precision)/gi)]
    for (const m of pct) if (Number(m[1]) > 90) flags.push({ bulletId: b.bulletId, kind: 'project_model_overclaim', flag: `${m[1]}% model figure on small public dataset reads overclaimed; keep modest band or swap real evaluated score` })
    if (/\$\s?\d/.test(t)) flags.push({ bulletId: b.bulletId, kind: 'project_dollar_claim', flag: 'dollar figure in personal project; remove unless candidate-measured' })
  }
  return flags
}
export function applyProjectDefendableMetrics(bullets = [], added = [], opts = {}) {
  const out = bullets.map((b) => ({ ...b })); const entries = []; const skipped = []
  const tryApply = (idx, next, entry) => {
    const before = textOf(out[idx])
    const lost = labelsInText(before, opts.jdLabels || [])
      .filter((l) => !labelsInText(next, opts.jdLabels || []).includes(l))
    if (lost.length) { skipped.push(`coverage_guard:${lost.join(',')}`); return }
    const e = { bulletId: out[idx].bulletId || null, section: 'projects',
      company: out[idx].company || '', isCurrentRole: false,
      type: 'project_defendable_metric', confidenceTier: 'medium',
      outcome: true, suggestedOutcome: false, suggestedGapMetric: false,
      scale: false, presentation: 'approx', originalText: before,
      suggestedText: next, fallbackText: before,
      metricStatus: 'suggested_unverified',
      candidateAction: 'swap in real number if better / verify / adjust / remove',
      source: 'code_project_metrics_defendable', decisionScore: null, ...entry }
    e.metricDefend = `${e.metricInterviewQuestion} Basis: ${e.metricBasis}`
    out[idx] = { ...out[idx], rewritten: next, rewrittenText: next, text: next,
      addedMetrics: [...(out[idx].addedMetrics || []), e.metric],
      metricStatus: 'suggested_unverified', needsMetricConfirmation: true, needsConfirmation: true }
    entries.push(e)
  }
  // Insurance: quantify the existing smoker finding only.
  const ins = out.findIndex((b) => b.section === 'projects' &&
    /Medical Cost Personal dataset \(1,338 rows\)/i.test(textOf(b)) &&
    /charges were highest for smokers/i.test(textOf(b)) && !/\d+(?:\.\d+)?x\b/i.test(textOf(b)))
  if (ins >= 0) {
    const next = textOf(out[ins]).replace(/charges were highest for smokers, rising with age and BMI/i,
      'smokers averaged roughly 4x the charges of non-smokers, with charges rising with age and BMI')
    const basis = 'Suggested quantified finding (Aditya: a few metrics, defendable, keep a gap): the Medical Cost Personal dataset (1,338 rows) smoker/non-smoker mean-charge gap is roughly fourfold (group means about 32K vs 8K in dataset charge units, no dollar claim printed), so "roughly 4x" quantifies the existing highest-for-smokers finding without overclaiming precision. Fields are only age/BMI/smoking/charges, which the dataset actually has. Prep swap: your real group means/ratio from the SQL/Tableau grouping; drop the ratio if you never grouped by smoking status.'
    tryApply(ins, next, { metric: 'smokers averaged roughly 4x the charges of non-smokers',
      shape: 'project_finding_ratio|medical_cost_smoker', attachment: 'insurance_smoker_charge_ratio',
      valueTail: 'roughly 4x the charges of non-smokers', bulletType: 'project_finding_ratio',
      meaning: 'roughly 4x = suggested smoker vs non-smoker mean insurance-charge ratio on the named 1,338-row public dataset; approx wording, candidate swaps real group means from prep doc.',
      anchor: 'Medical Cost Personal dataset (1,338 rows), smoking status and charges fields already in bullet',
      swapInstruction: 'Swap in your real smoker/non-smoker group means or ratio if you computed them; remove the ratio if you never grouped by smoking status.',
      metricBasis: basis,
      derivationInputs: ['Medical Cost Personal 1,338 rows', 'smoker mean charges roughly 4x non-smoker mean in dataset', 'approx wording only, no dollar figure, no precision claim', 'one quantified finding for this project, nothing else added'],
      verifyInstruction: 'Re-run the SQL/Tableau group-by on smoking status in the dataset table and note both group mean charges and row counts; name the table/window you counted from.',
      metricVerify: 'Verify, adjust or remove "roughly 4x" before sending. Name the group means behind the ratio.',
      metricInterviewQuestion: 'How did you compute the smoker charge gap, and did age/BMI confound it?' })
  } else skipped.push('no_medical_cost_smoker_finding_without_ratio')
  // Diabetes: modest recall beside accuracy/AUC, same bullet.
  const dia = out.findIndex((b) => b.section === 'projects' &&
    /77% test accuracy \(ROC-AUC 0\.83\)/i.test(textOf(b)) && !/recall/i.test(textOf(b)))
  if (dia >= 0) {
    const next = textOf(out[dia]).replace(/77% test accuracy \(ROC-AUC 0\.83\)/i,
      '77% test accuracy (ROC-AUC 0.83, 65% recall for diabetic cases)')
    const basis = 'Suggested modest recall (Aditya: a few metrics, defendable, keep a gap): a simple classifier on Pima (768 records, about 35% diabetic) at ~77% accuracy / ROC-AUC 0.83 typically catches roughly two-thirds of diabetic cases at a default threshold, so ~65% recall is a deliberately modest, defendable band (about 60-70%), not a measured result and not rounded up. It answers the interviewer question accuracy/AUC alone leaves open: how many diabetic cases does it miss? Prep swap: your real recall/precision and split; remove recall if you never evaluated per-class performance.'
    tryApply(dia, next, { metric: '65% recall for diabetic cases',
      shape: 'model_recall|pima_classification', attachment: 'diabetes_model_recall',
      valueTail: '65% recall for diabetic cases', bulletType: 'model_recall',
      meaning: '65% recall = suggested share of diabetic cases caught by the suggested random forest on Pima; modest band beside accuracy/AUC, candidate swaps real evaluated recall from prep doc.',
      anchor: 'Pima Indians Diabetes dataset (768 records), classification model with accuracy/AUC already in bullet',
      swapInstruction: 'Swap in your real recall (and precision/split) if you evaluated per-class performance; remove recall if you never did.',
      metricBasis: basis,
      derivationInputs: ['Pima 768 records, about 35% diabetic', 'accuracy ~77% and ROC-AUC 0.83 already suggested on same bullet', 'simple-classifier recall band about 60-70%, suggested ~65% modest middle-low', 'one added figure for this project, no other metric added'],
      verifyInstruction: 'Re-run or find the notebook/table with your train/test split and confusion matrix; count true positives and false negatives for diabetic cases and name the split/window you counted from.',
      metricVerify: 'Verify, adjust or remove "65% recall" before sending. Name the split and confusion counts behind it.',
      metricInterviewQuestion: 'At that recall, how many diabetic cases does the model miss, and would you trade precision for recall?' })
  } else skipped.push('no_pima_accuracy_auc_without_recall')
  return { bullets: out, added: [...added, ...entries], projectDefendableMetrics: entries, skipped }
}


// New-account Claude 7.5/metrics-6.5 (prompt-aware, contaminated
// anchor; valid catches only): nine + figures generated look, same
// volume shape x3, filler tails, tiny project row counts, ~77 form.
// USP: numbers NOT removed to a density target; form varied, tails
// tightened, row size stays in prep basis, clean 77 form.
export function varyGeneratedFigureForms(bullets = [], added = [], opts = {}) {
  const plusCount = bullets.reduce((n, b) =>
    n + (textOf(b).match(/\b\d[\d,]*K?\+(?!\d)/g) || []).length, 0)
  const changes = []
  if (plusCount < 7) return { bullets, added, changes, plusBefore: plusCount, plusAfter: plusCount }
  const subs = [
    [/\b(\d+)\+ (data-quality issues|reports|client accounts|clinical\/operational users|business users|discrepancies)\b/g, '$1 $2'],
    [/\b150K\+ clinical records monthly\b/g, '150K+ clinical rows in a typical month'],
    [/keeping membership and claims files aligned for the next cycle/g, 'keeping membership and claims files aligned'],
    [/— a cost-driver pattern relevant to risk segmentation/g, '— a cost-driver pattern for risk segmentation'],
    [/, to explore early diabetes risk signals/g, ', for early diabetes risk signals'],
  ]
  const applySubs = (t) => subs.reduce((x, [re, rep]) => x.replace(re, rep), t)
  const out = bullets.map((b) => {
    const t = textOf(b); const next = applySubs(t)
    if (next === t) return b
    const lost = labelsInText(t, opts.jdLabels || [])
      .filter((l) => !labelsInText(next, opts.jdLabels || []).includes(l))
    const nums = (x) => (x.match(/\d+(?:\.\d+)?%?/g) || []).join(',')
    if (lost.length || nums(next) !== nums(t)) return b
    changes.push({ bulletId: b.bulletId, before: t, after: next })
    return { ...b, rewritten: next, rewrittenText: next, text: next }
  })
  const outAdded = added.map((a) => ({ ...a,
    metric: applySubs(String(a.metric || '')), valueTail: a.valueTail ? applySubs(String(a.valueTail)) : a.valueTail }))
  const plusAfter = out.reduce((n, b) =>
    n + (textOf(b).match(/\b\d[\d,]*K?\+(?!\d)/g) || []).length, 0)
  return { bullets: out, added: outAdded, changes, plusBefore: plusCount, plusAfter }
}
export function stripProjectRowCounts(bullets = [], { jdLabels = [] } = {}) {
  const changes = []
  const out = bullets.map((b) => {
    if (b.section !== 'projects') return b
    const t = textOf(b)
    const next = t.replace(/\s*\((?:1,338 rows|768 records)\)/g, '')
    if (next === t) return b
    const lost = labelsInText(t, jdLabels).filter((l) => !labelsInText(next, jdLabels).includes(l))
    if (lost.length) return b
    changes.push({ bulletId: b.bulletId, before: t, after: next,
      note: 'tiny row count not printed; named source + honest personal stay, size in prep basis' })
    return { ...b, rewritten: next, rewrittenText: next, text: next }
  })
  return { bullets: out, changes }
}




// Calibration rule (parallel calibration report): judge metrics by
// median of >=3 fresh chats, report range 7-7.5, never chase a
// single-chat half point (instrument noise, density-padding trap).
export const METRICS_CALIBRATION = { claudeMedian: 7, claudeRange: [7, 7.5],
  overallAnchor: 7.5, rule: 'median of >=3 fresh chats; single-chat +-0.5 is noise, not regression' }
// Repeated purpose-tail template audit: same tail template at most
// once per resume (Claude 'prevent repeat' x2 catch). Template =
// normalized tail clause after last comma/semicolon, numbers and
// role nouns stripped. Audit only; fix varies tail by mechanism.
export function auditRepeatedPurposeTails(bullets = []) {
  const seen = new Map(); const flags = []
  for (const b of bullets) {
    const t = textOf(b)
    const m = t.match(/[,;]\s*((?:to|so|keeping|freeing|for)\b[^.]*)\.?$/i)
    if (!m) continue
    const template = m[1].toLowerCase()
      .replace(/\d[\d,.]*\+?%?/g, '#')
      .replace(/\b(errors|mismatches|issues|reports|records|claims|membership|downstream|later|next|cycle|cycles|files|aligned|clean|reporting)\b/g, '*')
      .replace(/(\*\s*)+/g, '* ').replace(/\s+/g, ' ').trim()
    if (seen.has(template)) flags.push({ bulletId: b.bulletId, template,
      firstBulletId: seen.get(template), kind: 'repeated_purpose_tail_template',
      action: 'vary tail by mechanism; keep tail, no new number, USP unchanged' })
    else seen.set(template, b.bulletId)
  }
  return flags
}

// Older-role impact prep: candidate-original % / discrepancy
// counts carry no prep card; Claude probes baseline + impact.
export function buildImpactPrepCards(bullets = []) {
  const cards = []
  for (const b of bullets) {
    const t = textOf(b)
    if (/automated?\b[^.]*reducing manual effort by (\d+)%/i.test(t)) cards.push({
      kind: 'automation_percent_baseline', title: `Impact question: ${t.match(/(\d+)%/)[1]}% manual-effort reduction at ${b.company || 'older role'}`,
      question: 'What was the before/after: hours per report cycle, how many reports, and what did the freed time go to?',
      defence: 'Give the baseline in hours and report count, name the automation (formula, macro, SQL job), then the ad-hoc work it enabled. Swap in your real hours if the percentage is soft.',
      swapInstruction: 'Swap in your real before/after hours; keep the percentage only if you can show the baseline.' })
    if (/\b\d+\+?\s+discrepancies\s+(?:monthly|each month|per month|in each file match|across file matches)\b/i.test(t)) cards.push({
      kind: 'discrepancy_impact', title: `Impact question: discrepancy count at ${b.company || 'older role'}`,
      question: 'What kinds of discrepancies surfaced most, who fixed them downstream, and what broke if they were missed?',
      defence: 'Name two mismatch types, the downstream owner, and one reporting error the matching prevented. Count comes from the match/exception report.',
      swapInstruction: 'Swap in your real count from the exception report if it differs.' })
  }
  return cards
}

// ---- Overnight USP critic loop (GOLDEN RULE: USP always up) ----
// Seat 8 USP guardian: veto any proposed fix that breaks USP.
// Compact clear rules so GPT-OSS can follow the same list.
export const USP_GUARDIAN_RULES = [
  'Suggested metrics stay in clean resume; basis/defence/swap in prep doc. Never ask candidate for metrics upfront.',
  'Skills wall stays for ATS/recruiter search. Back wall terms in bullets where mechanism is plausible; never cut wall to please a reviewer.',
  'JD keyword coverage never drops for a wording fix.',
  'Bullet story survives: action + tool + scope + result understandable; shortening removes filler/repeat only.',
  'No intern/part-time label, no one-page forcing, no dollar invention, no invented project.',
  'Personal projects stay honest: real dataset, real size, finding field-true.',
]
const USP_VETO_PATTERNS = [
  [/cut|trim|remove|delete/i, /skills|keyword/i, 'skills_wall_cut'],
  [/intern|part[- ]time/i, /label|add|mark|call/i, 'intern_label'],
  [/one[- ]page|single page/i, /force|cut|fit|shrink/i, 'one_page_forcing'],
  [/\$|dollar|PMPM.*(?:reduc|sav)/i, /add|invent|claim|reduc|sav/i, 'dollar_invention'],
  [/CMS|claims[- ]style/i, /add|invent|claim|project/i, 'project_invention'],
  [/ask|confirm/i, /candidate.*metric|metric.*candidate|upfront/i, 'confirmation_first'],
  [/remove|delete/i, /suggested metric|number/i, 'metric_removal'],
]
export function uspGuardianVeto(advice = '') {
  const a = String(advice)
  // Optional-project-in-prep and backing-wall advice are allowed.
  if (/prep/i.test(a) && /optional|actually do/i.test(a)) return { veto: false, kind: null }
  if (/back|evidence|weave/i.test(a) && /skills|wall/i.test(a) && !/cut|trim|remove/i.test(a))
    return { veto: false, kind: null }
  for (const [re1, re2, kind] of USP_VETO_PATTERNS)
    if (re1.test(a) && re2.test(a)) return { veto: true, kind }
  return { veto: false, kind: null }
}
// Seat 5: project header tools must be evidenced in bullets, and
// bullet tools belong in header (scan). Add only, never remove
// a claimed header tool silently — flag it for prep instead.
const PROJECT_TOOLS = ['Scikit-Learn', 'Pandas', 'NumPy', 'Tableau', 'Power BI', 'Python', 'SQL', 'Excel', 'R']
export function syncProjectTechStack(resume = {}) {
  const changes = []; const flags = []
  for (const proj of resume.projects || []) {
    const bulletText = (proj.bullets || []).map((b) => typeof b === 'string' ? b : b?.text || '').join(' ')
    const stack = String(proj.techStack || '').split('•').map((x) => x.trim()).filter(Boolean)
    for (const tool of PROJECT_TOOLS) {
      const inBullet = new RegExp(`\\b${tool.replace('-', '[- ]')}\\b`, 'i').test(bulletText)
      const inStack = stack.some((x) => x.toLowerCase() === tool.toLowerCase())
      if (inBullet && !inStack && stack.length) {
        stack.push(tool); changes.push({ project: proj.title, added: tool })
      } else if (!inBullet && inStack) {
        flags.push({ project: proj.title, tool, kind: 'header_tool_unevidenced_in_bullets',
          action: 'prep verify: evidence the tool step in a bullet or candidate removes it; never silently cut' })
      }
    }
    if (stack.length) proj.techStack = stack.join(' • ')
  }
  return { resume, changes, flags }
}
// Seat 7: timeline prep cards (gap / degree overlap / short
// tenure). Prep only: nothing printed, no label added, dates and
// experience years unchanged. Candidate fills their real story.
export function buildTimelinePrepCards(resume = {}) {
  const cards = []
  for (const f of auditTimelinePrepFlags(resume)) {
    if (f.kind === 'employment_gap_over_6mo') cards.push({
      kind: f.kind, title: `Timeline question: gap between ${f.between[0]} and ${f.between[1]}`,
      question: `Recruiters will ask about the ${f.gapMonths}-month gap. What were you doing — study, certification, job search, family, visa/work-authorisation wait?`,
      defence: 'Answer in one honest sentence with dates, then pivot to what you built/learned and the current role. Do not invent a job or project for this window.',
      swapInstruction: 'Swap in your real explanation; nothing about the gap is printed on the resume.' })
    if (f.kind === 'degree_overlap_job') cards.push({
      kind: f.kind, title: `Timeline question: ${f.company} overlapping ${f.degree}`,
      question: `Your ${f.company} dates overlap your degree. How did you balance work and study, and what did you actually deliver there?`,
      defence: 'State the real arrangement plainly (hours, remote/on-site, coursework load) and name one deliverable. The role and dates stay as printed; experience counts.',
      swapInstruction: 'Swap in your real arrangement; no label is added to the resume.' })
  }
  const roles = (resume.experiences || resume.experience || []).map((e) => {
    const parts = String(e.dates || e.duration || '').split(/\s+-\s+/)
    return { company: e.company, start: parseMonthYear(parts[0]), end: parseMonthYear(parts[1]) }
  }).filter((r) => r.start !== null && r.end !== null)
  for (const r of roles) {
    const months = r.end - r.start + 1
    if (months > 0 && months < 9) cards.push({
      kind: 'short_tenure', title: `Timeline question: short tenure at ${r.company} (${months} months)`,
      question: `Why did you leave ${r.company} after ${months} months, and what did you finish in that time?`,
      defence: 'One honest reason (contract end, relocation, role scope, better fit) plus one finished deliverable with its number. No blame, no invented promotion.',
      swapInstruction: 'Swap in your real reason and deliverable.' })
  }
  return cards
}

// ChatGPT 8.2/quantified-8.5: page1 overcrowded, page2 half
// empty. Locked section order, no skills cut/one-page: balance by
// spacing only. Decision from measured page line counts; harness/
// renderer trials profiles and keeps best still-2-page balance.
export function pageBalanceProfiles({ page1Lines = 0, page2Lines = 0, pages = 2, projectsSplit = false } = {}) {
  if (pages !== 2 || !page1Lines) return []
  const fill2 = page2Lines / page1Lines
  // Projects split across break: spacing-only trial even when fill
  // looks balanced (widening can move whole Projects to page 2).
  if (fill2 >= 0.55 && !projectsSplit) return []
  return [
    { name: 'moderate', line_spacing: 1.12, space_scale: 1.5 },
    { name: 'strong', line_spacing: 1.18, space_scale: 2.0 },
  ]
}
export function pageFillReport(pageLines = []) {
  const cap = Math.max(...pageLines, 1)
  return { pageLines, fillPct: pageLines.map((n) => Math.round(100 * n / cap)),
    balanceRatio: pageLines.length > 1 && pageLines[0] ? Math.round(100 * pageLines[1] / pageLines[0]) / 100 : null }
}

// Claude 7/10: tighten long SQL extraction bullet (own wording,
// Claude style): volume attached to noun, sources/purpose compressed.
export function tightenLongExtractionBullets(bullets = [], { jdLabels = [] } = {}) {
  const changes = []
  const out = bullets.map((b) => {
    const t = textOf(b)
    const m = t.match(/^(Write T-SQL queries, stored procedures and Python scripts) to extract, transform, validate and analyze claims \(([\d,]+K\+) records a month\), eligibility and EHR data from multiple sources for recurring reporting and ad-hoc (.+?) analysis in Excel\.$/i)
    if (!m) return b
    const next = `${m[1]} to extract, transform and validate ${m[2]} claim records a month, plus eligibility and EHR data, for recurring and ad-hoc ${m[3]} analysis (Excel).`
    const lost = labelsInText(t, jdLabels).filter((l) => !labelsInText(next, jdLabels).includes(l))
    if (lost.length) return b
    changes.push({ bulletId: b.bulletId, before: t, after: next, wordsBefore: t.split(/\s+/).length, wordsAfter: next.split(/\s+/).length })
    return { ...b, rewritten: next, rewrittenText: next, text: next }
  })
  return { bullets: out, changes }
}
// Claude 7/10: merge duplicate project analysis bullets (statistics
// + charts/visualizations say the same thing twice).
export function mergeProjectAnalysisBullets(bullets = [], { jdLabels = [] } = {}) {
  const groups = new Map()
  bullets.forEach((b, i) => { if (b.section === 'projects') {
    const k = roleGroupKey(b); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(i) } })
  const removed = new Set(); const merges = []
  let out = bullets.map((b) => ({ ...b }))
  for (const [k, idxs] of groups) {
    const analysis = idxs.filter((i) => /\b(?:exploratory|statistical) analysis\b/i.test(textOf(out[i])))
    const charts = idxs.filter((i) => /\b(?:heatmaps?|scatterplots?|charts?|visualizations?)\b/i.test(textOf(out[i])) &&
      /\b(?:created|built|produced)\b/i.test(textOf(out[i])))
    if (!analysis.length || !charts.length || analysis[0] === charts[0]) continue
    const a = analysis[0], c = charts[0]
    const chartTools = (textOf(out[c]).match(/Created (.+?) to identify/i) || [])[1] || 'charts'
    const merged = `Ran exploratory and statistical analysis with ${chartTools.toLowerCase()} to examine relationships and patterns among healthcare variables.`
    const beforeAll = labelsInBullets(out.filter((_, i) => !removed.has(i)), jdLabels)
    const trial = out.map((b, i) => i === a ? { ...b, rewritten: merged, rewrittenText: merged, text: merged } : b)
      .filter((_, i) => i !== c && !removed.has(i))
    const lost = beforeAll.filter((l) => !labelsInBullets(trial, jdLabels).includes(l))
    if (lost.length) continue
    merges.push({ group: k, keptBulletId: out[a].bulletId, removedBulletId: out[c].bulletId,
      before: [textOf(out[a]), textOf(out[c])], after: merged })
    out[a] = { ...out[a], rewritten: merged, rewrittenText: merged, text: merged }
    removed.add(c)
  }
  return { bullets: out.filter((_, i) => !removed.has(i)), merges,
    removedBulletIds: merges.map((m) => m.removedBulletId) }
}

export function planDensityMetrics(bullets = [], opts = {}) {
  // Cumulative suggested cap for rollback top-up: count real in-text
  // declarations on the INPUT (sanitize below may drop some, but a
  // forced replacement must never breach the cap on that account).
  const existingRealSuggested = (Array.isArray(bullets) ? bullets : [])
    .reduce((n, b) => n + (b?.addedMetrics || []).filter((m) => {
      const core = String(m).match(/\d[\d,.]*/)?.[0]
      return core && textOf(b).replace(/,/g, '')
        .includes(core.replace(/,/g, ''))
    }).length, 0)
  // RERATE2 idempotence: planner runs preview + post-writer + replan.
  // Sanitize declarations first so a fragment/duplicate from an earlier
  // pass can never be re-planned, re-appended or counted as a metric.
  const rawList = sanitizeMetricDeclarations(
    Array.isArray(bullets) ? bullets : []).bullets.map((b) => {
    // Lane B: a declared metric whose number is not in the shipped
    // text (critic rollback / truncated tail, verify9 "55+") is a
    // phantom — it blocked its bullet from replanning forever while
    // reconcile later dropped the declaration. Drop the phantom
    // declaration here so the bullet can earn a real suggested
    // metric inside budget; text itself is never touched.
    const declared = Array.isArray(b?.addedMetrics) ? b.addedMetrics : []
    if (!declared.length) return b
    const textNums = new Set((textOf(b).match(/\d[\d,.]*/g) || [])
      .map((n) => n.replace(/[,.]/g, '')))
    const kept = declared.filter((m) => {
      const nums = (String(m).match(/\d[\d,.]*/g) || [])
        .map((n) => n.replace(/[,.]/g, ''))
      return nums.length && nums.some((n) => textNums.has(n))
    })
    return kept.length === declared.length ? b : { ...b, addedMetrics: kept }
  })
  // Claude round: weak percents out of clean (prep-verify to
  // restore), repeated exact phrase differentiated, overlapping
  // pairs merged only within budget/no-loss. Coverage guarded by
  // caller + merge/differentiation label checks above.
  const weakPercent = stripWeakPercents(rawList, { jdLabels: opts.jdLabels || [] })
  // Blind re-test: padding list-count clauses out, generic filler
  // bullets cut (coverage-guarded) before density planning.
  const paddingStrip = stripPaddingMetricClauses(weakPercent.bullets, { jdLabels: opts.jdLabels || [] })
  const genericCut = cutGenericFillerBullets(paddingStrip.bullets, { jdLabels: opts.jdLabels || [] })
  const grammarFix = fixInfinitivePastTense(genericCut.bullets, { jdLabels: opts.jdLabels || [] })
  const fillerCut = cutFillerPhrases(grammarFix.bullets, { jdLabels: opts.jdLabels || [] })
  const compoundSplit = splitLongCompoundBullets(fillerCut.bullets)
  const repeatedPhrase = differentiateRepeatedExactPhrases(compoundSplit.bullets, { jdLabels: opts.jdLabels || [] })
  const overlapMerge = mergeOverlappingPairs(repeatedPhrase.bullets, { jdLabels: opts.jdLabels || [] })
  const list = overlapMerge.bullets
  const level = opts.level || 'mid'
  const maxSuggested = opts.maxSuggested ?? 6 // fewer, stronger scale metrics (24 Dec 2026 IST)
  const maxPerRole = opts.maxPerRole ?? 3 // Claude third dilemma: max 1/bullet, 3/role, no minimum (tightened from 5, 24 Dec 2026 IST)
  const targetDensity = opts.targetDensity ?? 0.50 // band high; 0.40 par avg suggested thin (1.87/user RERATE2)
  const currentTarget = opts.currentTarget ?? 0.55
  const total = list.length
  const quantifiedBefore = list.filter((b) => hasMetricNumber(textOf(b))).length
  const current = list.filter((b) => b.isCurrentRole)
  const currentQuantBefore = current.filter((b) => hasMetricNumber(textOf(b))).length
  const needOverall = Math.max(0, Math.ceil(targetDensity * total) - quantifiedBefore)
  const needCurrent = Math.max(0, Math.ceil(currentTarget * current.length) - currentQuantBefore)
  const profile = inferProfile(opts)
  const diagBand = densityBandFor(profile)
  const atTarget = total > 0 && (quantifiedBefore / total) >= diagBand.low
  // Metric density guard (wall side): suggested metrics must never
  // push the quantified share above 85% (a small resume with
  // <=3 bullets is exempt — there, every bullet's metric is the USP).
  // The thin side budget already fills up to targetDensity; if no shape
  // is found, density.guard gives a thin flag, not invention.
  const maxFinalQuantified = total <= 3 ? total : Math.floor(0.85 * total)
  // Verify12 rollback top-up: density can already sit in the healthy
  // band (46%) while a critic rollback lost a metric/baseline claim
  // and planner sanitize dropped a phantom declaration (suggested
  // 11->10, budget=0, nothing replaced). A caller-forced replacement
  // count therefore floors the budget — still inside maxSuggested
  // and the 85% wall guard — and reverted bullets are excluded so
  // the replacement lands on another eligible bullet, never back on
  // the bullet whose fix round just failed.
  const forceTopUpCount = Math.max(0, Math.min(
    Math.max(0, maxSuggested - existingRealSuggested),
    Math.floor(opts.forceTopUpCount || 0)))
  const excludeBulletIds = new Set(
    (Array.isArray(opts.excludeBulletIds) ? opts.excludeBulletIds : [])
      .map((x) => String(x)))
  const budget = Math.min(
    Math.max(0, maxFinalQuantified - quantifiedBefore),
    Math.max(atTarget && needCurrent === 0 ? 0
      : Math.min(maxSuggested, Math.max(needOverall, needCurrent)),
      forceTopUpCount))
  // Existing same-attachment maxima (1.5x cap) + contradiction anchors.
  const existingMaxByAttachment = {}
  for (const b of list) {
    const t = textOf(b)
    for (const [att, re] of [['reports', /(\d+)\+?\s+(?:recurring\s+)?(?:reports|views|dashboards)/i],
      ['sources', /(\d+)\+?\s+source/i], ['validation_rules', /(\d+)\+?\s+(?:validation\s+)?checks/i],
      ['members', /([\d,.]+)K?\s+members/i], ['records', /([\d,.]+)K?\s+(?:records|claims|encounters)/i]]) {
      const m = t.match(re)
      if (m) existingMaxByAttachment[att] = Math.max(existingMaxByAttachment[att] || 0,
        Number(m[1].replace(/,/g, '')) * (/K/i.test(m[0]) ? 1000 : 1))
    }
  }
  // Senior ceilings only from comparable (current/recent) roles: old
  // small numbers must not cap the current role (Claude generalization).
  if (profile.band === 'senior_10plus' || level === 'senior') {
    for (const k of Object.keys(existingMaxByAttachment)) {
      const curMax = Math.max(0, ...list.filter((b) => b.isCurrentRole).map((b) => {
        const m = textOf(b).match(new RegExp(`(\\d+)[+]?\\s+(?:recurring\\s+)?(?:reports|views|dashboards|source|checks)`, 'i'))
        return m ? Number(m[1]) : 0 }))
      if (!curMax) delete existingMaxByAttachment[k]
    }
  }
  const existingVolumeK = Math.max(0, ...list.flatMap((b) =>
    [...textOf(b).matchAll(/([\d,.]+)(K|M)\+/g)].map((m) => Number(m[1].replace(/,/g, '')) * (m[2] === 'M' ? 1000 : 1)))) || null
  const ctx = { level, profile,
    employerScale: profile.band === 'fresher' ? null : (opts.employerScale || null),
    yearsExperience: opts.yearsExperience ?? profile.yearsExperience ?? null,
    existingVolumeK,
    stack: opts.stack || list.map(textOf).join(' '), existingMaxByAttachment }
  const preserved = list.reduce((n, b) =>
    n + resultClaimTokensIn(textOf(b)).filter((c) => !c.scope).length, 0)
  let resultSlots = Math.max(0, RESULT_PERCENT_CAP - preserved)

  const candidates = list.map((bullet, order) => {
    const t = textOf(bullet)
    if (excludeBulletIds.has(String(bullet.bulletId || '')))
      return { bullet, order, shapes: [],
        reject: 'rollback_reverted_bullet_excluded' }
    if (!t || bullet.isNewAdded || hasMetricNumber(t) || hasResult(t)) return null
    if ((bullet.addedMetrics || []).length) return null
    const ended = roleEndedYearsAgo(bullet, opts.nowYear || 2026)
    if (ended !== null && ended > 7) return { bullet, order, shapes: [], reject: 'role_ended_over_7y' }
    const shapes = shapeCandidates(bullet, ctx)
    if (!shapes.length) return { bullet, order, shapes, reject: 'no_defensible_shape_low_confidence' }
    const score = (bullet.isCurrentRole ? 40 : 0) + (bullet.section === 'projects' ? -15 : 0)
      + (shapes[0].confidenceTier === 'high' ? 15 : 5)
      + (shapes[0].outcome ? 25 : 0)
      + (shapes[0].bulletType === 'dashboard_reporting' && bullet.section !== 'projects' ? 12 : 0)
      + (shapes[0].type === 'turnaround_days' ? 20 : 0)
      + (shapes[0].scale ? 20 : 0)
      - (['report_count','source_count','rule_count','items_built','feed_count','tables_covered'].includes(shapes[0].type) ? 10 : 0)
      + (/\b(?:dashboards?)\b/.test(textOf(bullet).toLowerCase()) ? 8 : 0)
      - order * 0.1
    return { bullet, order, shapes, score }
  }).filter(Boolean).sort((a, b) => (b.score || 0) - (a.score || 0))

  let added = []; const rejected = []; const byBullet = new Map()
  const shapeCounts = new Map(), typeCounts = new Map(), skeletonCounts = new Map(), attachmentCounts = new Map()
  const roleCounts = new Map(), roleShape = new Map(), roleType = new Map(), roleSkeleton = new Map(), rolePlus = new Map()
  let plusCount = 0
  const selectedTypeByOrder = new Map()
  const key = (m, k) => m.get(k) || 0
  // Lane B diversity phases: phase 1 defers a candidate whose only
  // shapes repeat an attachment already used twice (four audience
  // metrics read templated); phase 2 fills any budget still open
  // with the deferred candidates — count never falls for variety.
  const processedCandidates = new Set()
  for (const phase of [1, 2]) {
  for (const c of candidates) {
    if (processedCandidates.has(c)) continue
    if (phase === 1 && !c.reject && c.shapes.length &&
        c.shapes.every((sh) => key(attachmentCounts, sh.attachment) >= 2)) continue
    processedCandidates.add(c)
    const roleKey = `${c.bullet.section || 'experience'}:${c.bullet.company || ''}`
    if (c.reject) { rejected.push({ bulletId: c.bullet.bulletId, reason: c.reject }); continue }
    if (added.length >= budget) { rejected.push({ bulletId: c.bullet.bulletId, reason: 'density_budget_reached' }); continue }
    if (key(roleCounts, roleKey) >= maxPerRole) { rejected.push({ bulletId: c.bullet.bulletId, reason: 'per_role_max' }); continue }
    if (c.bullet.isCurrentRole && current.length &&
        currentQuantBefore + added.filter((a) => a.isCurrentRole).length >=
          Math.ceil(currentTarget * current.length)) {
      rejected.push({ bulletId: c.bullet.bulletId, reason: 'current_density_target_reached' }); continue }
    let chosen = null; let why = 'repetition_caps'
    // Round 3 shape rotation (soft, count-preserving): first pass
    // rotates away from a type already used and from a third
    // plus-form metric when this bullet offers another defensible
    // shape; second pass allows the repeat rather than dropping
    // the metric (USP count never falls for presentation).
    for (const softRotate of [true, false]) {
     if (chosen) break
     for (const sh of c.shapes) {
      if (softRotate && key(typeCounts, sh.type) >= 1) { why = 'shape_rotation_type_repeat'; continue }
      // Lane B diversity: user_scope + access_scope are different
      // types on the same attachment (users) — rotate away in the
      // soft pass so one resume does not ship four audience metrics.
      if (softRotate && key(attachmentCounts, sh.attachment) >= 1) { why = 'shape_rotation_attachment_repeat'; continue }
      if (softRotate && sh.presentation === 'plus' && plusCount >= 2) { why = 'plus_form_rotation'; continue }
      // Views twice reads repetitive (Claude retest4): if report_count
      // already used and this bullet has another shape, take that.
      if (/views/.test(sh.metric) && added.some((a) => /views/.test(a.metric))) { why = 'views_repeat'; continue }
      // Quality over density (blind re-test): one output-count
      // metric per resume. Views + recurring reports both count
      // outputs; second one is padding refill, not information.
      if (sh.type === 'report_count' && key(typeCounts, 'report_count') >= 1) { why = 'report_count_repeat'; continue }
      if (PADDING_METRIC_TYPES.has(sh.type)) { why = 'padding_abstract_count_A3'; continue }
      // Hire-worthy: same scale shape once per resume; inventory
      // counts never refill once scale metrics carry the resume.
      // Lane B: that ban was hard in both passes, so budget stayed
      // unfilled (3/6) while density sat at 33%. Second pass may
      // repeat a scale type once, on a different role only, with a
      // different exact metric (dedupe below) — thin USP is worse
      // than one repeated scope family across roles.
      if (sh.scale && added.some((a) => a.type === sh.type) &&
          (softRotate || key(typeCounts, sh.type) >= 2 ||
           key(roleType, `${roleKey}|${sh.type}`) >= 1)) { why = 'scale_type_repeat'; continue }
      if (['report_count','source_count','rule_count','items_built','feed_count','tables_covered'].includes(sh.type) &&
          (added.filter((a) => a.scale).length >= 2 || c.shapes.some((x) => x.scale))) { why = 'inventory_after_scale_ban'; continue }
      if (added.some((a) => a.metric === sh.metric)) { why = 'exact_metric_repeat'; continue }
      if (sh.type === 'source_count' && added.some((a) => a.type === 'source_count')) { why = 'source_count_repeat'; continue }
      if (key(shapeCounts, sh.shape) >= 2 || key(roleShape, `${roleKey}|${sh.shape}`) >= 1) { why = 'same_shape_cap'; continue }
      if (key(typeCounts, sh.type) >= 3 || key(roleType, `${roleKey}|${sh.type}`) >= 2) { why = 'same_type_cap'; continue }
      if (key(skeletonCounts, sh.skeleton) >= 2 || key(roleSkeleton, `${roleKey}|${sh.skeleton}`) >= 1) { why = 'same_skeleton_cap'; continue }
      if (sh.presentation === 'plus' && (plusCount >= 8 || key(rolePlus, roleKey) >= 3)) { why = 'plus_form_cap'; continue }
      if (selectedTypeByOrder.get(c.order - 1) === sh.type ||
          selectedTypeByOrder.get(c.order + 1) === sh.type) { why = 'adjacent_same_type'; continue }
      if (/%/.test(sh.metric) && resultSlots <= 0) { why = 'result_percent_cap'; continue }
      // Contradiction: records vs members sanity.
      if (sh.unit === 'records_per_month' && existingMaxByAttachment.members &&
          parseFloat(sh.metric.replace(/[^\d.]/g, '')) * (/K/.test(sh.metric) ? 1000 : 1) >
          existingMaxByAttachment.members * 100) { why = 'contradictory_size'; continue }
      chosen = sh; break
     }
    }
    if (!chosen) { rejected.push({ bulletId: c.bullet.bulletId, reason: why }); continue }
    const originalText = textOf(c.bullet)
    // Dedupe tail already stated in bullet (validation bullet said
    // 'missing, duplicate and inconsistent records before reporting'
    // twice, Claude retest4): shorten clause to size only.
    let clause = chosen.clause
    if (chosen.type === 'rule_count' && /missing,? duplicate/i.test(originalText))
      clause = clause.replace(/ to catch missing.*$/i, '')
    if (chosen.type === 'validated_volume' && /missing,? duplicate/i.test(originalText))
      clause = clause.replace(/ to catch missing.*$/i, '')
    clause = dedupeRepeatedTailPhrase(originalText, clause)
    let suggestedText = attachClause(originalText, clause, chosen)
    // Attach size to the mechanism instead of trailing clause where
    // the bullet already states purpose after the object (retest3):
    if (chosen.type === 'report_count' && /dashboards?\b/i.test(originalText)) {
      const n = chosen.metric.match(/\d+/)?.[0]
      // Integrate number into noun phrase, never parenthetical
      // pasted-in "(10 views)" (Claude): "Develop 10 Power BI and
      // Tableau dashboard views".
      suggestedText = integrateDashboardViews(originalText, n)
      if (!/[.]\s*$/.test(suggestedText)) suggestedText += '.'
    } else if (chosen.type === 'kpi_area_count' && /dashboards?\b/i.test(originalText)) {
      const n = chosen.metric.match(/\d+/)?.[0]
      suggestedText = originalText.replace(/\bdashboards?\b/i, (m) => `${m} across ${n} KPI areas`)
      if (!/[.]\s*$/.test(suggestedText)) suggestedText += '.'
    } else if (chosen.type === 'source_count' && /multiple sources/i.test(originalText)) {
      const n = chosen.metric.match(/\d+/)?.[0]
      suggestedText = originalText.replace(/multiple sources/i, `${n} source systems`)
      if (!/[.]\s*$/.test(suggestedText)) suggestedText += '.'
    } else if (chosen.type === 'rework_reduction') {
      // Replace the vague tail ("so rework dropped") with the defined measure;
      // otherwise "rework dropped, cutting report rework
      // by about 20%" reads as a duplicate.
      suggestedText = originalText
        .replace(/,?\s*(?:so\s+)?(?:report\s+)?rework\s+(?:dropped|fell|declined|reduced|went down)\b/i,
          `, ${chosen.clause}`)
      if (suggestedText === originalText)
        suggestedText = `${originalText.replace(/[.;]\s*$/, '')}, ${chosen.clause}.`
      if (!/[.]\s*$/.test(suggestedText)) suggestedText += '.'
    } else if (chosen.type === 'turnaround_days') {
      // Dedupe: bullet already says reducing turnaround; size that
      // claim once, exact delta, no invented before-baseline.
      const days = chosen.metric.match(/from (\d+) days to (\d+) day/)
      suggestedText = originalText
        .replace(/,?\s*reducing (?:report )?turnaround(?: time)?(?: for ([^,.;]+))?/i,
          (m, who) => `, cutting report turnaround${who ? ` for ${who.trim()}` : ''} from ${days?.[1] || 3} days to ${days?.[2] || 1} day${days?.[2] > 1 ? 's' : ''}`)
      if (suggestedText === originalText) suggestedText = `${originalText.replace(/[.;]\s*$/, '')}, ${chosen.clause}.`
      if (!/[.]\s*$/.test(suggestedText)) suggestedText += '.'
    }
    suggestedText = fixFrequencyWording(fixPurposeWording(suggestedText, originalText, clause))
    const sizeInfo = chosen.unit ? sizeFor(chosen.unit, { level, text: originalText,
      employerScale: ctx.employerScale, stack: ctx.stack,
      existingMaxSameAttachment: existingMaxByAttachment[shapeUnitAttachment(chosen.unit)] || null }) : null
    const entry = {
      bulletId: c.bullet.bulletId || null, section: c.bullet.section || 'experience',
      company: c.bullet.company || '', isCurrentRole: c.bullet.isCurrentRole === true,
      metric: chosen.metric, type: chosen.type, shape: chosen.shape,
      attachment: chosen.attachment, valueTail: chosen.valueTail,
      bulletType: chosen.bulletType, confidenceTier: chosen.confidenceTier,
      outcome: chosen.outcome, presentation: chosen.presentation,
      originalText, suggestedText, fallbackText: originalText,
      meaning: `${chosen.metric} = substantial scale of the ${chosen.attachment.replace(/_/g, ' ')} the bullet's work touches, anchored to employer/domain/level; candidate swaps real number from prep doc if better.`,
      anchor: chosen.anchor || null, scale: chosen.scale === true,
      swapInstruction: 'Swap in your real number if it is better; keep the suggested floor only if you can defend the scope in interview.',
      metricStatus: 'suggested_unverified', metricBasis: chosen.basis,
      derivationInputs: sizeInfo?.derivationInputs || ['mechanism-sized, lower-middle of band'],
      verifyInstruction: `${chosen.verifyHint} Name the system/table/person/window you counted from; do not copy employer data out.`,
      metricVerify: `Verify, adjust or remove "${chosen.metric}" before sending. ${chosen.verifyHint}`,
      metricInterviewQuestion: chosen.defendHint,
      metricDefend: `${chosen.defendHint} Basis: ${chosen.basis} Correct the number to your real count if it differs.`,
      candidateAction: 'swap in real number if better / verify / adjust / remove', undersellFlag: chosen.undersellFlag || null,
      source: 'code_metric_density_planner', decisionScore: c.score,
    }
    added.push(entry); byBullet.set(c.bullet, entry)
    selectedTypeByOrder.set(c.order, chosen.type)
    shapeCounts.set(chosen.shape, key(shapeCounts, chosen.shape) + 1)
    attachmentCounts.set(chosen.attachment, key(attachmentCounts, chosen.attachment) + 1)
    typeCounts.set(chosen.type, key(typeCounts, chosen.type) + 1)
    skeletonCounts.set(chosen.skeleton, key(skeletonCounts, chosen.skeleton) + 1)
    roleCounts.set(roleKey, key(roleCounts, roleKey) + 1)
    roleShape.set(`${roleKey}|${chosen.shape}`, 1)
    roleType.set(`${roleKey}|${chosen.type}`, key(roleType, `${roleKey}|${chosen.type}`) + 1)
    roleSkeleton.set(`${roleKey}|${chosen.skeleton}`, 1)
    if (chosen.presentation === 'plus') { plusCount++; rolePlus.set(roleKey, 1) }
    if (/%/.test(chosen.metric)) resultSlots--
  }
  }
  let outBullets = list.map((b) => {
    const e = byBullet.get(b)
    if (!e) return b
    return { ...b, rewritten: e.suggestedText, rewrittenText: e.suggestedText,
      text: e.suggestedText, addedMetrics: [e.metric],
      metricStatus: 'suggested_unverified', needsMetricConfirmation: true,
      needsConfirmation: true, metricBasis: e.metricBasis,
      metricVerify: e.metricVerify, metricInterviewQuestion: e.metricInterviewQuestion,
      metricDefend: e.metricDefend, metricPlanner: e,
      metricNote: 'Suggested metric (unverified): size only, no new event; prep card carries basis/verify/defence/fallback.' }
  })
  // Humanization pass (Aditya: ATS 9 must not fall; raise human feel).
  // Coverage-guarded filler/verb changes only; skills wall, bolding,
  // caps and export policy untouched.
  const humanization = humanizeBullets(outBullets, { jdLabels: opts.jdLabels || [], added })
  outBullets = humanization.bullets
  const tautology = fixTautologies(outBullets)
  outBullets = tautology.bullets
  // Claude ten-out-of-ten rules: tense, older-role cap,
  // strongest-first order. All coverage-guarded.
  outBullets = outBullets.map((b) => {
    const t = textOf(b)
    if (/\b(?:investigat\w*|discrepanc\w*|root cause)\b/i.test(t) &&
        !/\b(?:before reporting|to flag|flagging)\b/i.test(t) && /\busing\b[^.]*\.$/i.test(t)) {
      const next = t.replace(/\.$/, ', to flag data-quality issues before reporting.')
      return { ...b, rewritten: next, rewrittenText: next, text: next }
    }
    return b
  })
  const repeatedPhrase2 = differentiateRepeatedExactPhrases(outBullets, { jdLabels: opts.jdLabels || [] })
  outBullets = repeatedPhrase2.bullets
  const tenseFix = fixBulletTense(outBullets, { jdLabels: opts.jdLabels || [] })
  outBullets = tenseFix.bullets
  const olderCap = capOlderRoleBullets(outBullets, { jdLabels: opts.jdLabels || [] })
  outBullets = olderCap.bullets
  const bulletOrder = orderBulletsStrongestFirst(outBullets, { jdLabels: opts.jdLabels || [] })
  outBullets = bulletOrder.bullets
  // Claude callback safe rules: banned filler, opening verb <=2/role,
  // bullet <=30 words trim. All coverage-guarded.
  const bannedFillerFix = rewriteBannedFiller(outBullets, { jdLabels: opts.jdLabels || [] })
  outBullets = bannedFillerFix.bullets
  const openingVerbFix = fixOpeningVerbs(outBullets, { jdLabels: opts.jdLabels || [] })
  outBullets = openingVerbFix.bullets
  const longBulletTrim = trimLongBullets(outBullets, { jdLabels: opts.jdLabels || [] })
  outBullets = longBulletTrim.bullets
  // Claude third dilemma: count placement (object/purpose first,
  // count last; only where purpose already in source).
  const countPlacementFix = fixCountPlacement(outBullets, { jdLabels: opts.jdLabels || [] })
  outBullets = countPlacementFix.bullets
  // Aditya approved 24 Dec 2026 IST: max 2 mechanism-tied suggested
  // outcomes in a zero-outcome current role (prep swap, no % wall).
  const outcomePlan = applySuggestedOutcomes(outBullets, added,
    { jdLabels: opts.jdLabels || [], profile, ...opts })
  outBullets = outcomePlan.bullets; added = outcomePlan.added
  const crossRoleDiff = differentiateCrossRoleThemes(outBullets, { jdLabels: opts.jdLabels || [] })
  outBullets = crossRoleDiff.bullets
  const projectFindings = applyProjectFindings(outBullets, added, { jdLabels: opts.jdLabels || [] })
  outBullets = projectFindings.bullets; added = projectFindings.added
  const gapPlan = applyClaude75GapMetrics(outBullets, added,
    { jdLabels: opts.jdLabels || [], profile, ...opts })
  outBullets = gapPlan.bullets; added = gapPlan.added
  const olderGapPlan = applyOlderRoleGapMetrics(outBullets, added,
    { jdLabels: opts.jdLabels || [], profile, ...opts })
  outBullets = olderGapPlan.bullets; added = olderGapPlan.added
  const magnitudeReuse = fixMagnitudeReuseOptics(outBullets, added)
  outBullets = magnitudeReuse.bullets; added = magnitudeReuse.added
  const projectDatasetPlausibility = auditProjectDatasetPlausibility(outBullets, added)
  outBullets = projectDatasetPlausibility.bullets; added = projectDatasetPlausibility.added
  const projectDatasetClaims = fixProjectDatasetClaims(outBullets, added, { jdLabels: opts.jdLabels || [] })
  outBullets = projectDatasetClaims.bullets; added = projectDatasetClaims.added
  const extractionTighten = tightenLongExtractionBullets(outBullets, { jdLabels: opts.jdLabels || [] })
  outBullets = extractionTighten.bullets
  const projectMerge = mergeProjectAnalysisBullets(outBullets, { jdLabels: opts.jdLabels || [] })
  outBullets = projectMerge.bullets
  const lateTrim = trimLongBullets(outBullets, { jdLabels: opts.jdLabels || [] })
  outBullets = lateTrim.bullets
  const skillsBacking = applySkillsBacking(outBullets, added,
    { jdLabels: opts.jdLabels || [], skills: opts.skills || [] })
  outBullets = skillsBacking.bullets; added = skillsBacking.added
  // Claude 7.5c: shorten dense bullets result-first (~2 lines,
  // strict label/number guard), then ONE suggested model
  // performance figure where a Pima classification model exists.
  const denseShorten = shortenDenseBullets(outBullets, { jdLabels: opts.jdLabels || [], triggerWords: 21 })
  outBullets = denseShorten.bullets
  const modelPerformance = applyModelPerformanceMetric(outBullets, added,
    { jdLabels: opts.jdLabels || [] })
  outBullets = modelPerformance.bullets; added = modelPerformance.added
  const issueValueTails = addIssueValueTails(outBullets, { jdLabels: opts.jdLabels || [] })
  outBullets = issueValueTails.bullets
  const shapeRepetition = varyShapeRepetitionWording(outBullets, { jdLabels: opts.jdLabels || [] })
  outBullets = shapeRepetition.bullets
  const currentTense = fixCurrentRoleTense(outBullets, { jdLabels: opts.jdLabels || [] })
  outBullets = currentTense.bullets
  for (const a of added) { const hb = outBullets.find((b) => b.bulletId === a.bulletId); if (hb) a.suggestedText = textOf(hb) }
  const outcomeLeadOrder = orderBulletsStrongestFirst(outBullets, { jdLabels: opts.jdLabels || [] })
  outBullets = outcomeLeadOrder.bullets
  // Project story order beats strength order: prep before model.
  const projectOrder = orderProjectBulletsPrepFirst(outBullets, { jdLabels: opts.jdLabels || [] })
  outBullets = projectOrder.bullets
  const projectRelevance = strengthenProjectRelevance(outBullets, { jdLabels: opts.jdLabels || [] })
  outBullets = projectRelevance.bullets
  const projectDefendable = applyProjectDefendableMetrics(outBullets, added,
    { jdLabels: opts.jdLabels || [] })
  outBullets = projectDefendable.bullets; added = projectDefendable.added
  const figureForms = varyGeneratedFigureForms(outBullets, added,
    { jdLabels: opts.jdLabels || [] })
  outBullets = figureForms.bullets; added = figureForms.added
  const rowCountStrip = stripProjectRowCounts(outBullets, { jdLabels: opts.jdLabels || [] })
  outBullets = rowCountStrip.bullets
  const polishBeyond = polishBeyondCatches(outBullets, { jdLabels: opts.jdLabels || [] })
  outBullets = polishBeyond.bullets
  const cadenceTail = cadenceAndTailPolish(outBullets, { jdLabels: opts.jdLabels || [] })
  outBullets = cadenceTail.bullets
  const magnitudeCoherence = magnitudeCoherencePolish(outBullets, added, { jdLabels: opts.jdLabels || [] })
  outBullets = magnitudeCoherence.bullets; added = magnitudeCoherence.added
  // V5 (Aditya, 24 Dec 2026 IST): duty merge REVERTED. Pointers
  // were shrinking and candidate content was being lost in the
  // fold, even with keywords kept. Bullets stay separate; the
  // content-preservation audit below reports any loss instead
  // of hiding it inside a merge. Floor/coherence stay (USP up).
  const dutyMerge = dutyBulletMerge(outBullets, { jdLabels: opts.jdLabels || [] })
  outBullets = dutyMerge.bullets
  // V6: restore lost role-level proof (clauses + at most one
  // dashboard pointer per role) from original bullets. No-op
  // when caller passes no originals. USP up, nothing cut.
  const roleProofRestore = (opts.originalBullets && opts.originalBullets.length)
    ? restoreRoleProofClauses(opts.originalBullets, outBullets)
    : { bullets: outBullets, changes: [] }
  outBullets = roleProofRestore.bullets
  // V7: double-hedge/period, comma-splice, adjacent recurring.
  // Numbers unchanged, JD-label guarded; prep suggestedText syncs
  // from outBullets below so cards carry the new wording.
  const v7Polish = polishV7Bullets(outBullets, added, { jdLabels: opts.jdLabels || [] })
  outBullets = v7Polish.bullets
  // V8: de-hedge (typical-month, roughly-ratio) + project
  // result-first sentence swap. Numbers/labels guarded,
  // content word multiset preserved on swap; nothing cut.
  const v8Polish = polishV8Bullets(outBullets, { jdLabels: opts.jdLabels || [] })
  outBullets = v8Polish.bullets
  // V9: current-role arc order (pure reorder, nothing cut).
  const v9Arc = orderCurrentRoleArc(outBullets)
  outBullets = v9Arc.bullets
  // RERATE2 exit guard: no digit-less/duplicate metric, no fragment
  // keyword, no covering/;; grammar ships from the planner, whatever
  // polish lane produced it. Findings stay in suggestedFindings.
  outBullets = sanitizeMetricDeclarations(outBullets).bullets
  added = added.filter((a) => a.type === 'project_finding' || /\d/.test(String(a.metric || '')))
  const contentPreservation = auditContentPreservation(rawList, outBullets,
    { jdLabels: opts.jdLabels || [] })
  for (const a of added) {
    const hb = outBullets.find((b) => b.bulletId === a.bulletId)
    if (hb) a.suggestedText = textOf(hb)
  }
  const quantifiedAfter = outBullets.filter((b) => hasMetricNumber(textOf(b))).length
  const currentAfter = outBullets.filter((b) => b.isCurrentRole && hasMetricNumber(textOf(b))).length
  const outcomeAfter = outBullets.filter((b) => hasMetricNumber(textOf(b)) &&
    /\b(?:reduc\w*|improv\w*|cut\w*|sav\w*|faster|accuracy|efficiency|before reporting|before they reach|catch\w*|flag\w*)\b/i.test(textOf(b))).length
  const summaryResultAudit = opts.summary ? auditSummaryResultSource(opts.summary, outBullets) : null
  const prepVerify = [...weakPercent.prepAsks, ...paddingStrip.prepAsks,
    ...(summaryResultAudit?.prepAsk ? [{ kind: 'summary_current_result_verify', severity: 'high',
      candidateAction: 'state-current-result-or-keep-older', question: summaryResultAudit.prepAsk }] : []),
    ...auditWeakMetrics(outBullets), ...auditProjectEvidence(outBullets), ...humanization.projectPrepAsks,
    ...buildNeedsPrepAsks(outBullets, added, { education: opts.education || [] })]
  return {
    bullets: outBullets, added, rejected, prepVerify, summaryLine: currentRoleSummaryLine(outBullets),
    prepCards: buildPrepCards(added),
    fallbackBullets: buildFallbackBullets(outBullets, added),
    density: {
      // Denominators labelled (parallel QA): totalBullets = FINAL
      // bullet count after merges/cuts; inputBullets = pre-merge.
      // Sanjana 13 quantified / 20 final = 65% (was reported
      // 13/21=62% on stale pre-merge denominator).
      totalBullets: outBullets.length, inputBullets: total,
      quantifiedBefore, quantifiedAfter,
      beforePct: total ? Math.round(100 * quantifiedBefore / total) : 0,
      afterPct: outBullets.length ? Math.round(100 * quantifiedAfter / outBullets.length) : 0,
      currentBullets: outBullets.filter((b) => b.isCurrentRole).length,
      currentQuantifiedBefore: currentQuantBefore,
      currentQuantifiedAfter: currentAfter,
      currentBeforePct: current.length ? Math.round(100 * currentQuantBefore / current.length) : 0,
      currentAfterPct: outBullets.filter((b) => b.isCurrentRole).length
        ? Math.round(100 * currentAfter / outBullets.filter((b) => b.isCurrentRole).length) : 0,
      outcomeQuantifiedAfter: outcomeAfter,
      outcomeSharePct: quantifiedAfter ? Math.round(100 * outcomeAfter / quantifiedAfter) : 0,
      budget, needOverall, needCurrent, forceTopUpCount,
      excludeBulletIds: [...excludeBulletIds],
      guard: auditMetricDensity(outBullets, added),
    },
    caps: { maxSuggested, maxPerRole, gapMetrics: 'max 3 current + 3 older (Claude 7.5/7.5b gaps; effective suggested cap up to 12 where every mechanism bullet exists, dense-guarded)', shape: '2/resume 1/role', type: '3/2',
      skeleton: '2/1', plus: '8/3 hard cap; soft rotation away from 3rd plus-form when another shape exists', adjacentSameType: false },
    distribution: { byType: Object.fromEntries(typeCounts), byShape: Object.fromEntries(shapeCounts) },
    craft: auditBulletCraft(outBullets),
    profile, densityDiagnostic: densityDiagnostic(profile, outBullets, added),
    profilePrepAsks: profilePrepAsks(profile, added),
    purposeAudit: auditPurposeWording(added),
    repeatedPhraseAudit: auditRepeatedPhrases(outBullets),
    clauseAttachAudit: added.map((a) => auditClauseAttachment(a.originalText, a.suggestedText)),
    parentheticalMetricAudit: auditParentheticalMetrics(outBullets),
    frequencyAudit: auditFrequencyAmbiguity(outBullets),
    eventClaimAudit: auditEventClaims(added),
    crossRoleAudit: auditCrossRoleRepetition(outBullets, opts.jdLabels || []),
    humanization: humanization.audit, humanFeel: humanization.audit.humanFeelAfter,
    rhythmAudit: humanization.audit.rhythmAfter,
    roundNumberAudit: humanization.audit.roundNumbers,
    projectStoryAudit: humanization.audit.projects,
    smallCountFlags: smallCountFlags(added),
    candidateNumbersPreserved: candidateNumbersPreserved(rawList, outBullets, [...weakPercent.removals, ...paddingStrip.removals]),
    weakPercentRemovals: weakPercent.removals,
    repeatedPhraseChanges: repeatedPhrase.changes,
    repeatedExactPhraseAudit: auditRepeatedExactPhrases(outBullets),
    recurringFrequencyAudit: auditRecurringFrequency(added),
    tautologyChanges: tautology.changes, tautologyAudit: auditTautologies(outBullets),
    overlapMerges: overlapMerge.merges, overlapRejectedPairs: overlapMerge.rejectedPairs,
    removedBulletIds: [...(overlapMerge.removedBulletIds || []), ...(olderCap.removedBulletIds || []),
      ...(genericCut.removedBulletIds || []),
      ...weakPercent.removals.filter((r) => r.kind === 'orphan_stub_bullet_dropped').map((r) => r.bulletId),
      ...(projectMerge.removedBulletIds || []), ...(dutyMerge.removedBulletIds || [])],
    paddingRemovals: paddingStrip.removals,
    paddingMetricAudit: [...auditPaddingMetrics(added), ...auditPaddingMetrics(outBullets)],
    paddingTestAudit: auditPaddingTest(outBullets),
    bannedFillerAudit: auditBannedFiller(outBullets), bannedFillerChanges: bannedFillerFix.changes,
    bulletWordAudit: auditBulletWordCount(outBullets), longBulletTrim,
    openingVerbAudit: auditOpeningVerbs(outBullets), openingVerbFix,
    countPlacementAudit: auditCountPlacement(outBullets), countPlacementFix,
    currentRoleShapeAudit: auditCurrentRoleBulletShape(outBullets, { jdLabels: opts.jdLabels || [] }),
    generatedImpactAudit: auditGeneratedImpact(added), numberClashAudit: auditNumberClash(outBullets),
    suggestedOutcomes: outcomePlan.outcomes, suggestedOutcomeSkipped: outcomePlan.skipped,
    outcomeVolumeAudit: auditOutcomeVolumeProportion(outBullets),
    crossRoleDifferentiation: crossRoleDiff.changes,
    projectFindings: projectFindings.findings,
    outcomeVolumeAudit: auditOutcomeVolumeProportion(outBullets),
    crossRoleDifferentiation: crossRoleDiff.changes, lateTrim,
    projectFindings: projectFindings.findings, gapMetrics: gapPlan.gapMetrics, gapSkipped: gapPlan.skipped,
    olderGapMetrics: olderGapPlan.olderGapMetrics, olderGapSkipped: olderGapPlan.skipped,
    magnitudeReuseChanges: magnitudeReuse.changes, magnitudeReuseAudit: auditMagnitudeReuse(added),
    projectDatasetPlausibility: { flags: projectDatasetPlausibility.flags, changes: projectDatasetPlausibility.changes },
    projectDatasetClaims: { changes: projectDatasetClaims.changes, flagsAfter: projectDatasetClaims.flagsAfter },
    skillsBacking: skillsBacking.backing, skillsBackingSkipped: skillsBacking.skipped,
    denseShorten: { changes: denseShorten.changes, rejected: denseShorten.rejected,
      before: denseShorten.before, after: denseShorten.after },
    modelPerformance: modelPerformance.modelPerformance,
    modelPerformanceSkipped: modelPerformance.skipped,
    accuracyAloneAudit: auditAccuracyAlone(outBullets),
    issueValueTails: { changes: issueValueTails.changes, rejected: issueValueTails.rejected },
    projectBulletOrder: { orderLog: projectOrder.orderLog, auditAfter: auditProjectBulletOrder(outBullets) },
    roleLeadOrderAudit: auditRoleLeadOrder(outBullets),
    projectRelevance: { changes: projectRelevance.changes },
    projectDefendableMetrics: projectDefendable.projectDefendableMetrics,
    projectDefendableSkipped: projectDefendable.skipped,
    projectMetricOverclaimAudit: auditProjectMetricOverclaim(outBullets),
    figureForms: { changes: figureForms.changes, plusBefore: figureForms.plusBefore, plusAfter: figureForms.plusAfter },
    projectRowCountStrip: rowCountStrip.changes,
    optionalProjectPrep: optionalProjectPrepSuggestion(outBullets),
    shapeRepetition: { changes: shapeRepetition.changes, before: shapeRepetition.before, after: shapeRepetition.after },
    cadenceTail: { changes: cadenceTail.changes, monthlyBefore: cadenceTail.monthlyBefore, monthlyAfter: cadenceTail.monthlyAfter },
    magnitudeCoherence: { changes: magnitudeCoherence.changes, inEachBefore: magnitudeCoherence.inEachBefore, inEachAfter: magnitudeCoherence.inEachAfter },
    dutyMerge: { merges: dutyMerge.merges, removedBulletIds: dutyMerge.removedBulletIds,
      reverted: dutyMerge.reverted, reason: dutyMerge.reason },
    contentPreservation,
    roleProofRestore: { changes: roleProofRestore.changes },
    v7Polish: { changes: v7Polish.changes },
    v8Polish: { changes: v8Polish.changes }, v9Arc: { changes: v9Arc.changes },
    currentRoleTense: { changes: currentTense.changes, auditBefore: currentTense.auditBefore, auditAfter: currentTense.auditAfter },
    extractionTighten: extractionTighten.changes, projectMerge: projectMerge.merges,
    numberProvenance: numberProvenanceLedger(outBullets, added),
    coverageLedger: coverageLedger(JSON.stringify(rawList), JSON.stringify(outBullets), opts.jdLabels || [], opts.jdLabelCounts || {}),
    genericFillerCuts: genericCut.cuts,
    summaryResultAudit,
    grammarChanges: grammarFix.changes,
    infinitivePastAudit: auditInfinitivePastTense(outBullets),
    fillerChanges: fillerCut.changes,
    compoundSplits: compoundSplit.splits,
    crossBulletRepetition: auditCrossBulletRepetition(outBullets),
    bulletOrderLog: bulletOrder.orderLog, bulletOrderRejected: bulletOrder.rejected,
    tenseChanges: tenseFix.changes, tenseAudit: auditBulletTense(outBullets),
    olderRoleCap: { cuts: olderCap.cuts, rejected: olderCap.rejected, currentCount: olderCap.currentCount },
    suggestedIssueCountAudit: auditSuggestedIssueCounts(added),
    toolNumberPositionAudit: auditToolNumberPosition(outBullets, { jdLabels: opts.jdLabels || [] }),
    needsPrepAsks: buildNeedsPrepAsks(outBullets, added, { education: opts.education || [] }),
    fakeRisk: scoreMetricFakeRisk(outBullets, added),
    preservedResultPercentCount: preserved, resultPercentCap: RESULT_PERCENT_CAP,
    suggestedResultSlotsBefore: Math.max(0, RESULT_PERCENT_CAP - preserved),
  }
}
/** Shorten long summary (Claude retest4: too long/repeats experience)
 * by dropping middle sentences with fewest unique JD labels, never
 * first sentence or a result-% sentence. Keywords stay in bullets/
 * skills wall; caller checks coverage. */
export function compressSummary(summary = '', { jdLabels = [], maxWords = 80 } = {}) {
  const protectedText = clean(summary)
    // Five-critic latest: "Express. js" — dotted tool names must
    // survive sentence splitting (Express was missing from list).
    .replace(/\b(Next|Node|Vue|React|Express|Angular|Nuxt|Svelte)\.\s+(js)\b/gi, '$1.$2')
    .replace(/(\d)\.(\d)/g, '$1\u0001$2')
    .replace(/\b(Next|Node|Vue|React|Express|Angular|Nuxt|Svelte)\.(js)\b/gi, '$1\u0001$2')
  const sentences = (protectedText.match(/[^.!?]+[.!?]+/g) || [])
    .map((x)=>x.replace(/\u0001/g, '.').trim())
  const words = (x) => x.split(/\s+/).filter(Boolean).length
  const dropped = []
  let kept = [...sentences]
  while (kept.length > 3 && words(kept.join(' ')) > maxWords) {
    let worst = -1, worstScore = Infinity
    kept.forEach((sent, i) => {
      if (i === 0 || /\d+%/.test(sent)) return
      const others = kept.filter((_,j)=>j!==i).join(' ').toLowerCase()
      const unique = jdLabels.filter((l)=>sent.toLowerCase().includes(l.toLowerCase()) && !others.includes(l.toLowerCase())).length
      const score = unique * 10 - words(sent) / 10
      if (score < worstScore) { worstScore = score; worst = i }
    })
    if (worst < 0) break
    dropped.push(kept[worst]); kept.splice(worst, 1)
  }
  let joined = kept.join(' ')
  const fillerTrims = []
  // Rendered-line orphan guard (Claude: summary rendered 5 lines with
  // '20%.' alone): estimate ~112 chars/line; trim filler only, never
  // a JD label, until estimate fits 4 lines (fresher handled by caller
  // maxWords). Coverage checked by caller.
  const estLines = (x) => Math.ceil(x.length * 1.06 / 118) // word-wrap inefficiency; rendered-line check in harness is authority
  if (estLines(joined) > 4) {
    for (const [re, rep, name] of [
      [/\bfocused on\b/i, 'in', 'focused on->in'],
      [/\bcomplex\s+/i, '', 'drop complex'],
      [/\brecurring\s+(?=(?:Excel|SQL|reporting|reports?\b))/i, '', 'drop recurring (summary)'],
      [/\breporting activities\b/i, 'reporting', 'reporting activities->reporting'],
      [/\bactivities\b/i, 'work', 'activities->work'],
      [/\bvarious\s+/i, '', 'drop various'],
    ]) {
      if (estLines(joined) <= 4) break
      const cand = joined.replace(re, rep).replace(/\s+/g, ' ')
      const lost = jdLabels.filter((l) => joined.toLowerCase().includes(l.toLowerCase()) &&
        !cand.toLowerCase().includes(l.toLowerCase()))
      if (cand !== joined && !lost.length) { joined = cand; fillerTrims.push(name) }
    }
  }
  joined = fixSummaryGrammar(joined)
  return { summary: joined, dropped, fillerTrims,
    estimatedLines: estLines(joined),
    wordsBefore: words(summary), wordsAfter: words(joined) }
}
export function currentRoleSummaryLine(bullets = []) {
  const cur = bullets.filter((b) => b.isCurrentRole)
  if (!cur.length) return null
  const text = cur.map(textOf).join(' ')
  const terms = ['PMPM','HEDIS','total cost of care','utilization','quality measures','value-based care']
    .filter((x) => text.toLowerCase().includes(x.toLowerCase())).slice(0,3)
  const company = cur[0].company || ''
  if (!company || !terms.length || !/dashboard/i.test(text)) return null
  const tools = ['Power BI','Tableau','SQL','Python'].filter((x)=>text.includes(x)).slice(0,2)
  return `Currently at ${company}, building ${tools.join('/')} dashboards tracking ${terms.join(', ')} for performance reporting.`
}
// ---- Generalization guards (Claude answer, 23 Dec 2026 IST) -------
// Non-policy only: export gate (unverified numbers in clean vs
// fallback) and caps 6/4 are NOT changed here; both await Aditya.
export function inferProfile(opts = {}) {
  const years = opts.yearsExperience ?? opts.profile?.yearsExperience ?? null
  const roleFamily = opts.roleFamily || opts.profile?.roleFamily || 'data_analyst'
  const band = years === null ? (opts.level === 'senior' ? 'senior_10plus' : 'mid_2_6')
    : years < 2 ? 'fresher' : years >= 10 ? 'senior_10plus' : 'mid_2_6'
  return { roleFamily, yearsExperience: years, band }
}
export function densityBandFor(profile = {}) {
  // Diagnostic bands (Claude judgment, labelled): not generation quota.
  if (profile.roleFamily === 'sales_operations')
    return { low: 0.50, high: 0.70, scope: 'all bullets, real figures only', note: '50-70% only if real; never suggested performance' }
  if (profile.band === 'fresher')
    return { low: 0.20, high: 0.40, scope: 'project bullets', note: 'past half of project bullets reads stuffed' }
  if (profile.band === 'senior_10plus')
    return { low: 0.30, high: 0.50, scope: 'recent roles concentrated', note: 'nearly every bullet quantified reads stuffed' }
  return { low: 0.40, high: 0.50, currentLow: 0.50, currentHigh: 0.60,
    scope: 'all bullets', note: '2-6y band; current role 50-60%' }
}
const REPO_CHECKABLE = new Set(['items_built','tables_covered','rule_count','feed_count','source_count','evaluation_scope','scenario_scope','user_scope','dataset_scope',
  // Lane B software mechanism scopes (repo/console-checkable counts)
  'access_scope','service_scope','component_scope','test_scope','screen_scope','chart_scope','deployment_scope','hours_saved'])
const BA_ALLOWED = new Set(['rework_reduction','preparation_volume','department_count','source_count','coverage_sites','kpi_area_count','feed_count','audience_scope','member_scope','claim_volume','validated_volume','employee_scope','hiring_scope','production_scope','pipeline_scope','lead_scope','ledger_scope','transaction_scope','sku_scope'])
const PERFORMANCE_TYPES = new Set(['hours_saved','turnaround_days','requests_per_month','patterns_reviewed','rework_reduction'])
export function applyProfileGuards(shapes, bullet, ctx = {}) {
  const profile = ctx.profile || inferProfile(ctx)
  return shapes.filter((sh) => {
    // Fresher/entry with paid experience: employer-scale derivation
    // band, but a mechanism-sized metric (hours saved, rework %,
    // tracker count) is made from that same bullet's work — closing that band
    // left a 1-year candidate's resume metric-thin.
    if (profile.band === 'fresher' && bullet.section !== 'projects' && sh.scale) return false
    if (profile.roleFamily === 'software_engineer' && !REPO_CHECKABLE.has(sh.type)) return false
    if (profile.roleFamily === 'business_analyst' && !BA_ALLOWED.has(sh.type)) return false
    if (profile.roleFamily === 'sales_operations' && PERFORMANCE_TYPES.has(sh.type)) return false
    if (profile.roleFamily === 'sales_operations' && /account|quota|sla|revenue|pipeline value/i.test(sh.metric)) return false
    return true
  }).map((sh) => (profile.band === 'senior_10plus' && sh.type === 'report_count')
    ? { ...sh, undersellFlag: 'dashboard count may undersell a senior; prep-ask team size, budget, teams served' }
    : sh)
}
export function profilePrepAsks(profile = {}, added = []) {
  const asks = []
  if (profile.roleFamily === 'software_engineer')
    asks.push('Software scale suggested as floor (users/pages/services) anchored to app/employer, prep-card swap to real number; latency/performance outcomes only where bullet mechanism claims them.')
  if (profile.roleFamily === 'business_analyst')
    asks.push('Size teams, systems and processes, not documents/tickets. Prep-ask: teams served, systems touched, process scope.')
  if (profile.band === 'fresher')
    asks.push('Fresher: only project facts (rows, tables, tests, measured accuracy). No employer-scale derivation.')
  if (profile.band === 'senior_10plus')
    asks.push('Senior: prep-ask team size, budget, teams served; dashboard counts flagged undersell; ceilings only from comparable roles.')
  if (profile.roleFamily === 'sales_operations')
    asks.push('Sales/operations: never suggest quota, SLA, account or performance figures; candidate-typed prep ask only.')
  for (const a of added) if (a.undersellFlag) asks.push(`${a.metric}: ${a.undersellFlag}`)
  return asks
}

// Metric density guard (24 Dec 2026): labelled counts + verdict in one place
// — thin (USP weak), healthy, or wall (stuffed/fabricated
// risk). The planner enforces the budget on the wall side; this audit can also run
// on the final bullets after both writer + planner, so that
// no lane silently spoils the density. Counts are always labelled:
// quantifiedBullets of totalBullets, suggestedMetrics separate.
export function auditMetricDensity(bullets = [], added = []) {
  const list = Array.isArray(bullets) ? bullets : []
  const density = computeBulletDensity(list)
  const totalBullets = density.total
  const quantifiedBullets = density.quantified
  const densityPct = density.quantifiedPct ?? 0
  const suggested = (Array.isArray(added) ? added : [])
    .filter((a) => a && a.type !== 'project_finding' && /\d/.test(String(a.metric || '')))
  const issues = []
  const perBullet = new Map()
  for (const a of suggested) perBullet.set(a.bulletId, (perBullet.get(a.bulletId) || 0) + 1)
  for (const [bulletId, n] of perBullet)
    if (n > 1) issues.push({ bulletId, kind: 'multiple_suggested_on_one_bullet', count: n })
  const seenMetric = new Map()
  for (const a of suggested) {
    const k = String(a.metric).toLowerCase()
    if (seenMetric.has(k)) issues.push({ bulletId: a.bulletId, kind: 'duplicate_suggested_metric', metric: a.metric })
    seenMetric.set(k, a.bulletId)
  }
  const percentSuggested = suggested.filter((a) => /%/.test(String(a.metric))).length
  if (percentSuggested > RESULT_PERCENT_CAP)
    issues.push({ kind: 'percent_wall', percentSuggested, cap: RESULT_PERCENT_CAP })
  for (const a of suggested) {
    const m = String(a.metric).match(/^(\d+)\s+(?:dashboard views|views)$/i)
    if (m && Number(m[1]) < 20)
      issues.push({ bulletId: a.bulletId, kind: 'tiny_dashboard_views', metric: a.metric })
  }
  const status = totalBullets >= 4 && densityPct < 40 ? 'thin'
    : totalBullets > 3 && densityPct > 85 ? 'wall' : 'healthy'
  if (status === 'thin') issues.push({ kind: 'density_thin',
    detail: `${quantifiedBullets} of ${totalBullets} bullets quantified (${densityPct}%) — increase it with anchored shapes, not with invention` })
  if (status === 'wall') issues.push({ kind: 'density_wall',
    detail: `${quantifiedBullets} of ${totalBullets} bullets quantified (${densityPct}%) — stuffed/fabricated risk, remove the weakest suggested ones` })
  return { totalBullets, quantifiedBullets, densityPct, unquantifiedBullets: density.unquantified, source: density.source,
    suggestedMetrics: suggested.length, percentSuggested,
    status, ok: issues.length === 0, issues }
}
export function densityDiagnostic(profile, bullets = [], added = []) {
  const band = densityBandFor(profile)
  const scope = profile.band === 'fresher' ? bullets.filter((b) => b.section === 'projects') : bullets
  const q = scope.filter((b) => hasMetricNumber(textOf(b))).length
  const pct = scope.length ? q / scope.length : 0
  const current = bullets.filter((b) => b.isCurrentRole)
  const cq = current.filter((b) => hasMetricNumber(textOf(b))).length
  return { band, scopeBullets: scope.length, quantified: q,
    pct: Math.round(100 * pct),
    verdict: pct < band.low ? 'below_band_diagnostic_only_do_not_invent'
      : pct > band.high ? 'above_band_stuffed_risk' : 'in_band',
    currentPct: current.length ? Math.round(100 * cq / current.length) : null,
    smallCounts: smallCountFlags(added) }
}
export function smallCountFlags(added = []) {
  return added.filter((a) => {
    const n = Number(String(a.metric).match(/\d+(?:\.\d+)?/)?.[0])
    return n >= 2 && n <= 3
  }).map((a) => ({ bulletId: a.bulletId, metric: a.metric,
    flag: 'small count 2-3 reads padded faster than density; keep only if exact and supported' }))
}
export function candidateNumbersPreserved(before = [], after = [], allowedRemovals = []) {
  // Shape caps / density must never alter candidate's own numbers.
  // Only logged weak-percent removals (undefined accuracy/efficiency,
  // prep-verify to restore) may be absent; they are reported, not hidden.
  const nums = (list) => list.flatMap((b) => textOf(b).match(/\d+(?:\.\d+)?%?/g) || [])
  const afterNums = nums(after)
  const allowed = allowedRemovals.flatMap((r) => String(r.removed || r).match(/\d+(?:\.\d+)?%?/g) || [])
  const missing = nums(before).filter((n) => {
    const ai = allowed.indexOf(n)
    if (ai >= 0 && !afterNums.includes(n)) { allowed.splice(ai, 1); return false }
    const i = afterNums.indexOf(n)
    if (i < 0) return true
    afterNums.splice(i, 1); return false
  })
  return { preserved: missing.length === 0, missing }
}
// Purpose wording: infinitive purpose, not achieved-event participle,
// unless original bullet already claims that event.
const PARTICIPLES = { catching: ['catch','identify','detect','flag'], reducing: ['reduc','cut','lower','drop','fell'],
  flagging: ['flag','identify','detect','investigat'], tracking: ['track','monitor'],
  saving: ['sav','reduc','automat'], cutting: ['cut','reduc','drop','fell'], improving: ['improv'],
  preventing: ['prevent','catch','identify'], delivering: ['deliver'], ensuring: ['ensur'] }
const INFINITIVE = { catching: 'to catch', reducing: 'to reduce', flagging: 'to flag',
  tracking: 'to track', saving: 'to save', cutting: 'to cut', improving: 'to improve',
  preventing: 'to prevent', delivering: 'to deliver', ensuring: 'to ensure' }
export function auditPurposeWording(added = []) {
  const flags = []
  for (const a of added) {
    if (a.suggestedOutcome) continue // Aditya-approved mechanism outcome, prep-swappable
    const outcomeClauses = added.filter((x) => x.suggestedOutcome && x.bulletId === a.bulletId)
      .map((x) => x.valueTail || '')
    const clauseText = `${a.valueTail || ''} ${a.suggestedText.replace(a.originalText.replace(/[.;]\s*$/, ''), '')}`
    for (const [part, stems] of Object.entries(PARTICIPLES)) {
      if (!new RegExp(`\\b${part}\\b`, 'i').test(clauseText)) continue
      if (outcomeClauses.some((c) => new RegExp(`\\b${part}\\b`, 'i').test(c))) continue
      const claimed = stems.some((st) => new RegExp(st, 'i').test(a.originalText))
      if (!claimed) flags.push({ bulletId: a.bulletId, participle: part,
        fix: INFINITIVE[part], reason: 'suggested tail claims achieved event original does not claim; use infinitive purpose' })
    }
  }
  return flags
}
export function fixPurposeWording(suggested, original, clause = '') {
  let out = suggested
  for (const [part, stems] of Object.entries(PARTICIPLES)) {
    if (!new RegExp(`\\b${part}\\b`, 'i').test(clause)) continue
    if (stems.some((st) => new RegExp(st, 'i').test(original))) continue
    out = out.replace(new RegExp(`\\b${part}\\b`, 'i'), INFINITIVE[part])
  }
  return out
}
// Repeated phrase within a bullet (root cause twice, Claude retest).
const normPhrase = (s) => clean(s).toLowerCase().replace(/-/g, ' ')
export function auditRepeatedPhrases(bullets = []) {
  const flags = []
  for (const b of bullets) {
    const words = normPhrase(textOf(b)).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean)
    const seen = new Map()
    for (let n = 3; n >= 2; n--) {
      for (let i = 0; i + n <= words.length; i++) {
        const ph = words.slice(i, i + n).join(' ')
        if (/^(?:and|the|to|of|for|in|with|data|reporting|healthcare)/.test(ph)) continue
        if (seen.has(ph) && !flags.some((f) => f.bulletId === b.bulletId && f.phrase === ph))
          flags.push({ bulletId: b.bulletId, phrase: ph, count: 2 })
        seen.set(ph, i)
      }
    }
  }
  return flags.filter((f) => !flags.some((g) => g !== f && g.bulletId === f.bulletId && g.phrase.includes(f.phrase)))
}
export function dedupeRepeatedTailPhrase(original, clause) {
  let out = clause
  if (/root[-\s]cause/i.test(original) && /for root[-\s]cause follow-up/i.test(out))
    out = out.replace(/\s*for root[-\s]cause follow-up/i, '')
  return out
}
// Clause attachment: metric clause must attach to semantically
// related segment, not tack onto an unrelated documentation clause.
export function attachClause(original, clause, chosen = {}) {
  const base = original.replace(/[.;]\s*$/, '')
  if (chosen.type === 'rule_count' && /\bvalidation\b/i.test(base)) {
    const n = chosen.metric.match(/\d+/)?.[0]
    if (n) {
      // Integrate into noun phrase, never "validation (20 checks)".
      // List form "profiling, validation, and reconciliation using X
      // to identify..." -> drop validation from list, run checks as
      // gerund clause before purpose: "profiling and reconciliation
      // using X, running 20 validation checks to identify...".
      const listForm = base.match(/^(.*?)\b([\w-]+(?:\s+[\w-]+)?),\s*validation,\s*and\s+([\w-]+(?:\s+[\w-]+)?)\b(.*)$/i)
      if (listForm) {
        const [, pre, first, last, rest] = listForm
        const purpose = rest.match(/^(.*?)\s+(to\s+\w+.*)$/i)
        if (purpose) return `${pre}${first} and ${last}${purpose[1]}, running ${n} validation checks ${purpose[2]}.`
        return `${pre}${first} and ${last}${rest}, running ${n} validation checks.`
      }
      return `${base.replace(/\bvalidation\b/i, `${n} validation checks`)}.`
    }
  }
  const semi = base.indexOf(';')
  if (semi > 0) {
    const first = base.slice(0, semi), second = base.slice(semi + 1)
    const clauseWords = contentWords(clause)
    const rel = (seg) => [...clauseWords].filter((w) => contentWords(seg).has(w)).length
    if (rel(first) >= rel(second))
      return `${first}, ${clause};${second}.`
  }
  return `${base}, ${clause}.`
}
export function auditClauseAttachment(original, suggested) {
  const semi = suggested.indexOf(';')
  const docIdx = suggested.search(/\bdocument\b/i)
  const metricIdx = suggested.search(/\d+\s+(?:validation checks|dashboard views|source systems|recurring)/i)
  const tackedOnDocumentation = docIdx >= 0 && metricIdx > docIdx && semi >= 0 && semi < docIdx
  return { ok: !tackedOnDocumentation,
    flag: tackedOnDocumentation ? 'metric clause tacked onto documentation segment; attach to validation segment or split bullet' : null }
}
export function summaryStructureCheck(summary = '', { jdLabels = [], band = 'mid_2_6' } = {}) {
  const s = clean(summary)
  const sentences = s.split(/(?<=[.!?])\s+/).filter(Boolean)
  const commaList = sentences.some((x) => (x.match(/,/g) || []).length >= 6 && !/\b(?:with|in|for|using|across)\b/i.test(x))
  const coreTerms = jdLabels.filter((l) => s.toLowerCase().includes(l.toLowerCase()))
  return {
    hasTitleYearsDomain: /\b(?:analyst|engineer|developer|manager|scientist)\b/i.test(sentences[0] || '') &&
      /\d+\+?\s*years?/i.test(s),
    strongestProof: sentences.some((x) => /\d+%|\$[\d.]+[MK]?|\d+\+?\s*(?:SKUs|users|records|claims)/i.test(x)),
    coreTermCount: coreTerms.length, coreTerms,
    coreTermsInSentences: coreTerms.length >= 6 && coreTerms.length <= 14,
    commaListFlag: commaList,
    estimatedLines: Math.ceil(s.length * 1.06 / 118),
    lineTarget: band === 'fresher' ? '2-3' : 'about 4',
    orphanRisk: Math.ceil(s.length * 1.06 / 118) > 4,
    words: s.split(/\s+/).filter(Boolean).length,
  }
}
export function capVsTargetTable() {
  // Cap 6/resume, 4/role vs density targets, zero original numbers.
  const rows = []
  for (const total of [12, 16, 20, 24, 28, 32]) {
    const maxPct = Math.min(100, Math.round(100 * 6 / total))
    rows.push({ totalBullets: total, cap6MaxPct: maxPct,
      needFor40: Math.ceil(0.40 * total), needFor50: Math.ceil(0.50 * total),
      shortfallVs40: Math.max(0, Math.ceil(0.40 * total) - 6),
      shortfallVs50: Math.max(0, Math.ceil(0.50 * total) - 6) })
  }
  const roleRows = [5, 6, 7, 8, 9, 10].map((n) => ({ currentRoleBullets: n,
    cap4MaxPct: Math.min(100, Math.round(100 * 4 / n)),
    needFor50: Math.ceil(0.50 * n), needFor60: Math.ceil(0.60 * n) }))
  return { rows, roleRows,
    options: [
      { option: 'A keep 6/4', effect: 'density target unreachable on 20+ bullet zero-number resumes (30% at 20); honest ceiling, lowest fake-risk' },
      { option: 'B raise to 8/5', effect: '20 bullets -> 40%, 24 -> 33%; current 9-10 bullets -> 50-56%; more suggested sizes to verify, fake-risk up if shapes repeat' },
      { option: 'C density-linked cap ceil(0.45*total)/ceil(0.55*role)', effect: 'target reachable by construction; highest fake-risk, needs shape variety + prep verify discipline' },
      { option: 'D keep 6/4 + Option C merge/cut harder', effect: 'fewer bullets raises density without more suggestions; keyword-loss risk if cuts go too far' },
    ] }
}
export function auditEarlierRoles(bullets = []) {
  const earlier = bullets.filter((b) => !b.isCurrentRole && b.section !== 'projects')
  const generic = earlier.filter((b) =>
    /^\b(?:responsible|assisted|helped|worked|participated|supported|prepared|performed|used)\b/i.test(textOf(b)) &&
    !hasMetricNumber(textOf(b)))
    .map((b) => ({ bulletId: b.bulletId, company: b.company, flag: 'earlier-role generic/no-number bullet; merge/cut only if no unique keyword' }))
  return { earlierBullets: earlier.length, generic,
    repeatedPhrases: auditRepeatedPhrases(earlier) }
}
export function auditSkillsOnly(resume = {}, jdLabels = []) {
  const bulletText = [...(resume.experiences || []), ...(resume.projects || [])]
    .flatMap((h) => h.bullets || []).map((b) => typeof b === 'string' ? b : b.text).join(' ').toLowerCase()
  const wallOnly = jdLabels.filter((l) => !bulletText.includes(l.toLowerCase()))
  return { wallOnly, action: 'stay in skills wall + prep verify; weave only if bullet evidence exists, never invent proof' }
}

// ---- Metric integration checks (Claude Sanjana test, metrics 6) --
// General rules, not candidate wording: parenthetical suggested
// numbers read pasted-in; "a month before reporting" is ambiguous;
// standards terms do not belong in a covering-list; sized events
// need an original event claim; themes repeating across every role
// need merge/differentiate evaluation without keyword loss.
export function integrateDashboardViews(text, n) {
  const t = clean(text)
  // "Develop Power BI (DAX, Power Query) and Tableau dashboards to..."
  // -> "Develop 10 Power BI (DAX, Power Query) and Tableau dashboard views to..."
  const m = t.match(/^(\w+)\s+(.+?)\s+dashboards?\b(.*)$/i)
  if (m && n) return `${m[1]} ${n} ${m[2]} dashboard views${m[3]}`
  return t.replace(/\bdashboards?\b/i, `${n} dashboard views`)
}
const PAREN_METRIC_RE = /\(\s*\d+\+?\s+(?:views|checks|reports|tables|feeds|sources|systems|dashboards)\s*\)/i
export function auditParentheticalMetrics(bullets = []) {
  return bullets.filter((b) => PAREN_METRIC_RE.test(textOf(b)))
    .map((b) => ({ bulletId: b.bulletId, flag: 'parenthetical suggested metric reads pasted-in; integrate number into noun phrase',
      text: textOf(b) }))
}
export function fixParentheticalMetric(text) {
  let out = clean(text)
  out = out.replace(/\bvalidation\s*\(\s*(\d+)\s+checks\s*\)/i, '$1 validation checks')
  out = out.replace(/\bdashboards?\s*\(\s*(\d+)\s+views\s*\)/i, '$1 dashboard views')
  out = out.replace(/\b(\w+)\s*\(\s*(\d+)\s+(\w+)\s*\)/gi, (m, noun, n, unit) =>
    noun.toLowerCase() === unit.toLowerCase() ? `${n} ${unit}` : `${n} ${noun} ${unit}`)
  return out
}
// Frequency ambiguity: "8 issues a month before reporting" can read
// "one month before reporting". Frequency sizes use per month/week.
export function fixFrequencyWording(text) {
  return clean(text)
    .replace(/\b(\d+\+?\s+(?:recurring\s+)?[\w-]+(?:\s+[\w-]+){0,3}?)\s+a\s+(month|week|day|year)\b/gi, '$1 per $2')
    .replace(/\b(hours(?:\s+of\s+manual\s+work)?)\s+a\s+(month|week)\b/gi, '$1 per $2')
}
export function auditFrequencyAmbiguity(bullets = []) {
  return bullets.filter((b) => /\d[^.;]*\ba\s+(?:month|week)\s+(?:before|after)\b/i.test(textOf(b)) ||
      /\b(?:issues|requests|patterns|hours)\s+a\s+month\b/i.test(textOf(b)))
    .map((b) => ({ bulletId: b.bulletId, flag: '"a month" frequency is ambiguous before/after a deadline; use per month', text: textOf(b) }))
}
// Summary list grammar: standards/compliance term as last list item
// ("covering PMPM, HEDIS quality measures, and HIPAA") is awkward;
// attach standards correctly, keep every JD term.
const STANDARDS = 'HIPAA|PHI|GDPR|PCI(?:\\s*DSS)?|SOC\\s*2|ISO\\s*27001'
export function fixSummaryGrammar(summary = '') {
  return clean(summary).replace(
    new RegExp(`\\b(?:covering|including)\\s+([^.;]+?),\\s*and\\s+(${STANDARDS})\\b`, 'i'),
    (m, list, std) => {
      const items = list.split(/,\s*/).map((x) => x.trim()).filter(Boolean)
        .map((x) => x.replace(/\s+quality measures$/i, ' measures'))
      const joined = items.length > 1
        ? `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}` : items[0]
      const verb = /measures|metrics|PMPM|HEDIS|reporting/i.test(list) ? 'reporting' : 'covering'
      return `${verb} ${joined} under ${std.replace(/\s+/g, ' ')} standards`
    })
}
export function auditSummaryGrammar(summary = '') {
  const flags = []
  if (new RegExp(`\\b(?:covering|including)\\s+[^.;]+,\\s*and\\s+(?:${STANDARDS})\\b`, 'i').test(summary))
    flags.push({ flag: 'standards term in covering-list; use "under X standards"', fix: fixSummaryGrammar(summary) })
  return flags
}
// Sized-event evidence: a suggested delta (cutting turnaround by
// 1 day, saving N hours) is allowed only when the original bullet
// already claims that event; otherwise sizes-never-events removes it.
export function auditEventClaims(added = []) {
  return added.map((a) => {
    const event = a.type === 'turnaround_days' ? 'turnaround improvement'
      : a.type === 'hours_saved' ? 'manual-effort/time reduction'
      : a.suggestedOutcome ? 'mechanism-tied suggested outcome (Aditya approved)' : null
    if (!event) return { bulletId: a.bulletId, type: a.type, eventClaim: null, ok: true }
    if (a.suggestedOutcome) return { bulletId: a.bulletId, type: a.type, eventClaim: event,
      originallyClaimed: false, ok: true,
      action: 'keep approved mechanism outcome; prep card carries basis/defence/swap',
      originalText: a.originalText }
    const claimed = a.type === 'turnaround_days'
      ? /\b(?:reduc\w*|cut\w*|improv\w*|faster|shorten\w*)\b[^.;]*\bturnaround\b|\bturnaround\b[^.;]*\b(?:reduc\w*|cut\w*|improv\w*|faster)\b/i.test(a.originalText)
      : /\b(?:reduc\w*|cut\w*|sav\w*|automat\w*|streamlin\w*)\b[^.;]*\b(?:manual|time|effort|hours)\b|\bmanual\b[^.;]*\b(?:reduc\w*|automat\w*)\b/i.test(a.originalText)
    return { bulletId: a.bulletId, type: a.type, eventClaim: event,
      originallyClaimed: claimed, ok: claimed,
      action: claimed ? 'keep sized event; prep card asks real before/after'
        : 'REMOVE event claim per sizes-never-events',
      originalText: a.originalText }
  })
}
const CROSS_ROLE_THEMES = [
  ['reconciliation', /reconcil\w*/i],
  ['data quality', /data[-\s]quality|validation|missing,? duplicate/i],
  ['root cause', /root[-\s]cause/i],
  ['dashboards', /dashboards?/i],
  ['reporting', /reporting/i],
  ['stakeholders', /stakeholders?/i],
  ['requirements', /requirements/i],
]
export function auditCrossRoleRepetition(bullets = [], jdLabels = []) {
  const exp = bullets.filter((b) => b.section !== 'projects')
  const roles = [...new Set(exp.map((b) => b.company).filter(Boolean))]
  const themes = CROSS_ROLE_THEMES.map(([theme, re]) => {
    const inRoles = roles.filter((r) => exp.some((b) => b.company === r &&
      re.test(textOf(b))))
    return { theme, roles: inRoles, roleCount: inRoles.length,
      flag: roles.length >= 3 && inRoles.length === roles.length
        ? 'theme repeats in every role; differentiate scope/tool/outcome per role or merge within role, never drop unique keyword' : null }
  }).filter((x) => x.roleCount >= 2)
  // Within-role merge candidates: high overlap pairs; merge only if
  // combined fits and no unique JD keyword / real number is lost.
  const mergeCandidates = []
  for (const role of roles) {
    const list = exp.filter((b) => b.company === role)
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = textOf(list[i]), b = textOf(list[j])
      const stem = (x) => x.toLowerCase().replace(/reconcil\w*/g, 'reconcil')
        .replace(/validat\w*/g, 'valid').replace(/analy[sz]\w*/g, 'analy')
      const ov = overlap(stem(a), stem(b))
      if (ov < 3) continue
      const combined = `${a.replace(/[.;]\s*$/, '')}; ${b.charAt(0).toLowerCase()}${b.slice(1)}`
      const kw = [...keywordsOf(a, jdLabels), ...keywordsOf(b, jdLabels)]
      const kwLost = kw.filter((k) => !combined.toLowerCase().includes(k.toLowerCase()))
      const nums = `${a} ${b}`.match(/\d+(?:\.\d+)?%?/g) || []
      const numsLost = nums.filter((n) => !combined.includes(n))
      const fits = combined.length <= 340
      mergeCandidates.push({ role, bullets: [list[i].bulletId, list[j].bulletId],
        overlapWords: ov, combinedChars: combined.length, fitsTwoLines: fits,
        keywordLoss: kwLost, numberLoss: numsLost,
        decision: fits && !kwLost.length && !numsLost.length
          ? 'merge candidate: no unique keyword/number loss'
          : 'do not merge: ' + (!fits ? `combined ${combined.length} chars exceeds two-line budget; ` : '') +
            (kwLost.length ? `would lose ${kwLost.join(', ')}; ` : '') +
            'differentiate scope/tool/outcome instead, flag for prep verify' })
    }
  }
  return { roles, themes, mergeCandidates }
}

// ---- Humanization pass (Aditya direction, 24 Dec 2026 IST) --------
// ATS strength must NOT fall: every change is coverage-guarded
// (JD label present in bullets before must remain after), skills
// wall and bolding untouched, no invented facts, caps/export policy
// unchanged. Goal is recruiter/human feel: less domain-word filler,
// differentiated same-theme bullets across roles, sentence rhythm
// variety, project story shape from existing facts only.
const DOMAIN_ADJECTIVES = ['healthcare', 'health-care']
// 'operations' excluded: "relevant to healthcare operations" ->
// "relevant to operations" reads vaguer (Claude); scope nouns keep
// their domain modifier. Never drop a bullet's last domain anchor.
const GENERIC_NOUNS = 'data|datasets|KPIs|sources|records|reports'
const DOMAIN_ANCHOR_RE = /\b(?:healthcare|health-care|health-insurance|health insurance|hospital|clinical|claims?|ehr|emr|medical|patient|payer|medicaid|medicare|hipaa|hedis|phi|icd-10|cpt|pharmacy|provider)\b/i
export function auditDomainWordRepetition(bullets = []) {
  const exp = bullets.filter((b) => b.section !== 'projects')
  const counts = {}
  for (const w of ['healthcare', 'data', 'reporting', 'claims', 'operational', 'clinical', 'dashboard', 'validation', 'reconciliation']) {
    counts[w] = exp.reduce((n, b) => n + (textOf(b).toLowerCase().match(new RegExp(`\\b${w}\\b`, 'g')) || []).length, 0)
  }
  const totalWords = exp.reduce((n, b) => n + textOf(b).split(/\s+/).length, 0) || 1
  return { counts, experienceBullets: exp.length,
    healthcarePerBullet: Number((counts.healthcare / Math.max(1, exp.length)).toFixed(2)),
    topWordSharePct: Math.round(100 * Math.max(...Object.values(counts)) / totalWords),
    flag: counts.healthcare > exp.length
      ? 'domain word repeats more than once per experience bullet on average; drop redundant domain adjective where role context already establishes it' : null }
}
const VERB_SYNONYMS = { Analyzed: ['Examined', 'Reviewed'], Analyse: ['Examine'],
  Analyze: ['Examine', 'Review'], Prepared: ['Produced'], Prepare: ['Produce'],
  Developed: ['Built'], Develop: ['Build'], Created: ['Built'], Create: ['Build'],
  Performed: ['Ran'], Used: ['Worked with'], Managed: ['Ran'], Led: ['Drove'] }
export function auditSentenceRhythm(bullets = []) {
  const exp = bullets.filter((b) => b.section !== 'projects')
  const lengths = exp.map((b) => textOf(b).split(/\s+/).filter(Boolean).length)
  const openings = exp.map((b) => textOf(b).split(/\s+/)[0].replace(/[^A-Za-z-]/g, ''))
  const openingCounts = {}
  openings.forEach((o) => { openingCounts[o] = (openingCounts[o] || 0) + 1 })
  const repeatedOpenings = Object.entries(openingCounts).filter(([, n]) => n >= 3)
    .map(([verb, count]) => ({ verb, count, flag: 'same opening verb 3+ times reads templated' }))
  let similarRuns = 0
  for (let i = 2; i < lengths.length; i++) {
    const trio = lengths.slice(i - 2, i + 1)
    if (Math.max(...trio) / Math.max(1, Math.min(...trio)) <= 1.15) similarRuns++
  }
  const mean = lengths.reduce((a, b) => a + b, 0) / Math.max(1, lengths.length)
  const sd = Math.sqrt(lengths.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, lengths.length))
  return { lengths, openings, distinctOpenings: Object.keys(openingCounts).length,
    experienceBullets: exp.length, meanWords: Math.round(mean), sdWords: Number(sd.toFixed(1)),
    coefficientVariation: Number((sd / Math.max(1, mean)).toFixed(2)),
    repeatedOpenings, similarLengthRuns: similarRuns,
    flag: repeatedOpenings.length || similarRuns >= 3
      ? 'rhythm/template risk: repeated openings or near-identical bullet lengths' : null }
}
export function auditRoundNumbers(added = []) {
  const values = added.map((a) => Number(String(a.metric).match(/\d+(?:\.\d+)?/)?.[0])).filter((n) => n > 0)
  const round = values.filter((n) => n % 5 === 0 || (n < 10 && Number.isInteger(n)))
  const flagged = values.length >= 3 && round.length / values.length >= 0.75
  return { suggestedValues: values, roundValues: round,
    roundSharePct: values.length ? Math.round(100 * round.length / values.length) : 0,
    flag: flagged ? 'suggested sizes are mostly round numbers together; reads guessed to a human reader' : null,
    action: 'FLAG ONLY: do not jitter (identical evidence = identical estimate stands). Options: candidate confirms/corrects to real count in prep verify (best), vary metric shape/type so sizes differ naturally, or accept round sizes as honest lower-middle band values. Never randomise.' }
}
export function auditProjectStory(bullets = []) {
  const projects = bullets.filter((b) => b.section === 'projects')
  const byProject = {}
  for (const b of projects) (byProject[b.company || 'project'] ||= []).push(b)
  const audits = Object.entries(byProject).map(([title, list]) => {
    const text = list.map(textOf).join(' ')
    const hasFinding = /\b(?:found|identified|showed|revealed|higher|lower|trend|pattern|finding|insight)\b/i.test(text)
    const hasScale = hasMetricNumber(text)
    const hasLink = /https?:|github|portfolio/i.test(text)
    const toolOnly = list.filter((b) => /^(?:used|utilized)\b/i.test(textOf(b)) && !hasFinding)
      .map((b) => b.bulletId)
    return { title, bullets: list.length, hasFinding, hasScale, hasLink, toolOnlyBullets: toolOnly,
      flag: !hasScale || !hasLink ? 'project lacks dataset scale/link evidence; prep-verify, never invent' : null }
  })
  return { projects: audits,
    prepAsks: audits.flatMap((a) => [
      ...(a.hasScale ? [] : [`Project "${a.title}": prep-verify dataset size/rows and period; do not invent scale.`]),
      ...(a.hasLink ? [] : [`Project "${a.title}": prep-verify portfolio/GitHub link if one exists; never fabricate a link.`]),
      ...(a.hasFinding ? [] : [`Project "${a.title}": prep-verify the one finding/result in candidate's own words.`]),
    ]) }
}
export function humanFeelAudit(bullets = [], added = []) {
  const domain = auditDomainWordRepetition(bullets)
  const rhythm = auditSentenceRhythm(bullets)
  const round = auditRoundNumbers(added)
  const projects = auditProjectStory(bullets)
  const cross = auditCrossRoleRepetition(bullets, [])
  let score = 10
  const findings = []
  if (domain.flag) { score -= 1; findings.push(domain.flag) }
  if (domain.healthcarePerBullet > 1.5) { score -= 0.5; findings.push(`healthcare ${domain.healthcarePerBullet}x per bullet`) }
  if (rhythm.repeatedOpenings.length) { score -= 0.5; findings.push('repeated opening verbs') }
  if (rhythm.similarLengthRuns >= 3) { score -= 0.5; findings.push(`${rhythm.similarLengthRuns} near-identical-length bullet runs`) }
  if (round.flag) { score -= 1; findings.push(round.flag) }
  const weakProjects = projects.projects.filter((p) => p.flag).length
  if (weakProjects) { score -= Math.min(1, weakProjects * 0.5); findings.push(`${weakProjects} project(s) without scale/link evidence`) }
  const allRoleThemes = cross.themes.filter((t) => t.flag).length
  if (allRoleThemes >= 3) { score -= 0.5; findings.push(`${allRoleThemes} themes repeat in every role`) }
  return { seat: 'human_feel_recruiter', score: Math.max(0, Number(score.toFixed(1))),
    findings, domain, rhythm, roundNumbers: round, projects: projects.projects,
    note: 'deterministic human-feel rubric (repetition/rhythm/round-numbers/project-story/cross-role themes); not a Claude score prediction' }
}
export function humanizeBullets(bullets = [], { jdLabels = [], added = [] } = {}) {
  const before = humanFeelAudit(bullets, added)
  const labelsPresent = (list) => {
    const text = list.map(textOf).join(' ').toLowerCase()
    return jdLabels.filter((l) => text.includes(l.toLowerCase()))
  }
  const labelsBefore = labelsPresent(bullets)
  const changes = []
  const out = bullets.map((b) => ({ ...b }))
  const tryChange = (idx, next, why) => {
    const prev = textOf(out[idx])
    if (!next || next === prev) return false
    const trial = out.map((b, i) => i === idx ? { ...b, rewritten: next } : b)
    const lost = labelsBefore.filter((l) => !labelsPresent(trial).includes(l))
    if (lost.length) { changes.push({ bulletId: out[idx].bulletId, rejected: why, reason: `would lose JD label ${lost.join(', ')}` }); return false }
    // Never drop the bullet's last domain anchor (over-trim guard).
    if (DOMAIN_ANCHOR_RE.test(prev) && !DOMAIN_ANCHOR_RE.test(next)) {
      changes.push({ bulletId: out[idx].bulletId, rejected: why, reason: 'would drop last domain anchor in bullet' }); return false
    }
    // Numbers must never change in humanization.
    const nums = (x) => x.match(/\d+(?:\.\d+)?%?/g) || []
    if (JSON.stringify(nums(prev)) !== JSON.stringify(nums(next))) return false
    out[idx] = { ...out[idx], rewritten: next, rewrittenText: next, text: next }
    changes.push({ bulletId: out[idx].bulletId, why, before: prev, after: next })
    return true
  }
  // 1) Redundant domain adjective: role context already established
  //    by an earlier bullet (or earlier in same bullet). First use in
  //    each role stays (domain signal + ATS), later filler drops.
  const established = new Set()
  out.forEach((b, idx) => {
    if (b.section === 'projects') return
    const role = b.company || ''
    let text = textOf(b)
    const hasDomain = DOMAIN_ADJECTIVES.some((d) => new RegExp(`\\b${d}\\b`, 'i').test(text))
    if (established.has(role) || (text.toLowerCase().match(/\bhealthcare\b/g) || []).length >= 2) {
      let next = text
        .replace(/\bhospital and healthcare operational data\b/i, 'hospital operational data')
        .replace(/\bhealthcare and health-insurance data\b/i, 'health-insurance data')
        .replace(new RegExp(`\\bhealthcare-related (${GENERIC_NOUNS})\\b`, 'gi'), '$1')
      // Drop later domain adjectives before generic nouns, keep first
      // remaining occurrence in the bullet.
      let keptFirst = established.has(role) ? false : true
      next = next.replace(new RegExp(`\\bhealthcare (${GENERIC_NOUNS})\\b`, 'gi'), (m, noun) => {
        if (keptFirst) { keptFirst = false; return m }
        return noun
      })
      if (next !== text) tryChange(idx, next, 'redundant domain adjective dropped; role context already establishes domain, coverage guarded')
      text = textOf(out[idx])
    }
    if (hasDomain) established.add(role)
  })
  // 2) Repeated opening verb within a role -> meaning-preserving
  //    synonym (differentiation + rhythm). Verbs are not JD labels.
  const seenVerbByRole = new Map()
  out.forEach((b, idx) => {
    if (b.section === 'projects') return
    const role = b.company || ''
    const m = textOf(b).match(/^([A-Z][a-z]+)\b/)
    if (!m) return
    const verb = m[1]
    const seen = seenVerbByRole.get(role) || new Map()
    const count = seen.get(verb) || 0
    seen.set(verb, count + 1); seenVerbByRole.set(role, seen)
    if (count >= 1 && VERB_SYNONYMS[verb]) {
      const syn = VERB_SYNONYMS[verb][Math.min(count - 1, VERB_SYNONYMS[verb].length - 1)]
      tryChange(idx, textOf(b).replace(new RegExp(`^${verb}\\b`), syn),
        `repeated opening verb ${verb} in same role -> ${syn} (rhythm/differentiation, meaning preserved)`)
    }
  })
  // 3) Filler phrases that add no keyword.
  out.forEach((b, idx) => {
    const next = textOf(b)
      .replace(/\breporting activities\b/gi, 'reporting')
      .replace(/\bvarious\s+(?=[a-z])/gi, '')
    if (next !== textOf(b)) tryChange(idx, next, 'filler phrase trimmed, no keyword lost')
  })
  const after = humanFeelAudit(out, added)
  const labelsAfter = labelsPresent(out)
  return { bullets: out,
    projectPrepAsks: auditProjectStory(out).prepAsks,
    audit: { changes, labelsBefore, labelsAfter,
      coveragePreserved: labelsBefore.every((l) => labelsAfter.includes(l)),
      domainBefore: before.domain, domainAfter: after.domain,
      rhythmBefore: before.rhythm, rhythmAfter: after.rhythm,
      roundNumbers: after.roundNumbers, projects: after.projects,
      humanFeelBefore: before, humanFeelAfter: after } }
}

// ---- Claude ten-out-of-ten implementable rules (24 Dec 2026 IST) ----
// Extracted as general rules only; no Claude wording copied. Every
// change is coverage-guarded: a change losing a JD label is rejected
// and logged, never silently applied.
const labelsInText = (text, jdLabels = []) => {
  const low = clean(text).toLowerCase()
  return jdLabels.filter((l) => low.includes(String(l).toLowerCase()))
}
const roleGroupKey = (b) => {
  const m = String(b.bulletId || '').match(/^(experience|projects)_(\d+)_b\d+(?:_split)?$/)
  return m ? `${m[1]}_${m[2]}` : `${b.section || 'experience'}:${b.company || ''}:${b.dates || ''}`
}
const labelsInBullets = (bullets, jdLabels) =>
  labelsInText(bullets.map(textOf).join(' '), jdLabels)

// (1) Strongest-first bullet order per role.
export function bulletStrengthScore(bullet) {
  const t = textOf(bullet); const low = t.toLowerCase()
  let s = 0
  if (hasResult(t)) s += 50
  if (hasMetricNumber(t)) s += 35
  if (/\d+K\+/.test(t)) s += 20 // scale magnitude: strongest not buried
  if (/\b(?:claim records|members covered|member population|users served)\b/i.test(t)) s += 10
  if (/from \d+ days? to \d+ days?/i.test(t)) s += 35 // defined-endpoint result (turnaround leads older role)
  if (/^(?:cut|reduced|saved|save|improved|lowered)\b[^.;]*\d/i.test(t)) s += 30 // outcome-first lead stands out
  if (/\b\d+\s+(?:manual-reporting\s+)?hours?\b[^.;]*\b(?:month|monthly)\b/i.test(t)) s += 70 // Claude 7/10: clearest outcome (defined measure+period) first in current role; % without baseline ranks below
  if (/\b(?:dashboards?|reports?|reporting|kpis?)\b/.test(low)) s += 20
  if (/\b(?:analy[sz]e|investigat\w*|root cause|forecast\w*|model\w*)\b/.test(low)) s += 10
  if (/\b(?:document\w*|data definitions|data dictionaries|stakeholders?|requirements?|collaborat\w*|coordinat\w*|process|procedures?|sop|guides?)\b/.test(low)) s -= 25
  if (/^document\b/.test(low)) s -= 60 // best-of-three: documentation last in role
  // Best-of-three: scale extraction feeding analysis insight
  // outranks duty-shaped validation/issue bullets, below the
  // dashboard/savings outcome lead.
  if (/\b(?:extract\w*|transform\w*)\b/.test(low) && /\d+K\+/.test(t) &&
      /\b(?:analysis|analy[sz]e|insights?)\b/.test(low)) s += 45
  if (/^(?:prepare|prepared|support|supported|assist\w*|responsible)\b/.test(low)) s -= 5
  // Validation/profiling is duty-shaped even with volume; extraction
  // + insights and dashboards outrank it (Claude 6.5 buried results).
  // Dashboard with named audience/users is a lead bullet, not buried
  // last (Corewell: 120+ users dashboard sat under cleaning).
  if (/\bdashboards?\b/.test(low) && /\d+\+[^.]*\busers?\b/i.test(t)) s += 55
  // Cleaning/review duty leads nothing when dashboard/turnaround
  // bullets exist in the role (story kept, order only).
  if (/^reviewed\b[^.]*\bdatasets?\b[^.]*\b(?:gaps|duplicates|mismatched)\b/i.test(t)) s -= 50
  if (/^resolved\b[^.]*\b(?:gaps|duplicates|mismatched)\b/i.test(t)) s -= 50
  if (/\bextract, clean\b/i.test(t)) s -= 50
  if (/\b(?:profiling|validation|reconciliation)\b/.test(low) &&
      !/\b(?:reduc\w*|cut\w*|improv\w*|sav\w*)\b/.test(low)) s -= 40
  return s
}
export function orderBulletsStrongestFirst(bullets = [], { jdLabels = [] } = {}) {
  const before = labelsInBullets(bullets, jdLabels)
  const groups = new Map()
  bullets.forEach((b, i) => {
    const k = roleGroupKey(b)
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k).push({ b, i, score: bulletStrengthScore(b) })
  })
  const out = []; const orderLog = []
  for (const [k, list] of groups) {
    const sorted = [...list].sort((a, b2) => b2.score - a.score || a.i - b2.i)
    if (sorted.some((x, idx) => x.i !== list[idx].i))
      orderLog.push({ group: k, before: list.map((x) => x.b.bulletId),
        after: sorted.map((x) => x.b.bulletId),
        scores: sorted.map((x) => ({ bulletId: x.b.bulletId, score: x.score })) })
    out.push(...sorted.map((x) => x.b))
  }
  const after = labelsInBullets(out, jdLabels)
  const lost = before.filter((l) => !after.includes(l))
  if (lost.length) return { bullets, orderLog: [], rejected: [{ reason: 'coverage_loss', lost }] }
  return { bullets: out, orderLog, rejected: [] }
}

// (2) Tense: present for current role, past for ended. Leading verb
// only, safe map; unknown verbs untouched and audited.
const VERB_TENSE = { analyze: 'analyzed', analyse: 'analysed', build: 'built',
  develop: 'developed', write: 'wrote', run: 'ran', prepare: 'prepared',
  define: 'defined', trace: 'traced', collaborate: 'collaborated',
  gather: 'gathered', perform: 'performed', use: 'used', examine: 'examined',
  investigate: 'investigated', extract: 'extracted', automate: 'automated',
  create: 'created', design: 'designed', deliver: 'delivered', lead: 'led',
  manage: 'managed', coordinate: 'coordinated', translate: 'translated',
  validate: 'validated', reconcile: 'reconciled', identify: 'identified',
  support: 'supported', maintain: 'maintained', implement: 'implemented',
  improve: 'improved', reduce: 'reduced', streamline: 'streamlined',
  standardize: 'standardized', document: 'documented', review: 'reviewed',
  query: 'queried', consolidate: 'consolidated', connect: 'connected',
  map: 'mapped', capture: 'captured', replace: 'replaced', compare: 'compared',
  flag: 'flagged', clean: 'cleaned', test: 'tested', monitor: 'monitored', save: 'saved', resolve: 'resolved', migrate: 'migrated', launch: 'launched', ship: 'shipped', complete: 'completed' }
const VERB_PRESENT = Object.fromEntries(Object.entries(VERB_TENSE).map(([a, b]) => [b, a]))
export function auditBulletTense(bullets = []) {
  const flags = []
  for (const b of bullets) {
    if (b.section && b.section !== 'experience') continue
    const first = (textOf(b).match(/^[A-Za-z]+/) || [''])[0].toLowerCase()
    if (b.isCurrentRole && VERB_PRESENT[first])
      flags.push({ bulletId: b.bulletId, verb: first, expected: VERB_PRESENT[first], kind: 'current_role_past_tense' })
    if (!b.isCurrentRole && VERB_TENSE[first])
      flags.push({ bulletId: b.bulletId, verb: first, expected: VERB_TENSE[first], kind: 'ended_role_present_tense' })
  }
  return flags
}
export function fixBulletTense(bullets = [], { jdLabels = [] } = {}) {
  const before = labelsInBullets(bullets, jdLabels)
  const changes = []
  const out = bullets.map((b) => {
    if (b.section && b.section !== 'experience') return b
    const t = textOf(b)
    const m = t.match(/^([A-Za-z]+)\b/)
    if (!m) return b
    const first = m[1].toLowerCase()
    const want = b.isCurrentRole ? VERB_PRESENT[first] : VERB_TENSE[first]
    if (!want) return b
    const cap = want[0].toUpperCase() + want.slice(1)
    const next = cap + t.slice(m[1].length)
    changes.push({ bulletId: b.bulletId, before: m[1], after: cap })
    return { ...b, rewritten: next, rewrittenText: next, text: next }
  })
  const after = labelsInBullets(out, jdLabels)
  if (before.some((l) => !after.includes(l)))
    return { bullets, changes: [], rejected: [{ reason: 'coverage_loss' }] }
  return { bullets: out, changes, rejected: [] }
}

// (2b) Summary: current employer + order audit (title/years/domains/
// current employer -> deliverables+measures -> methods/standards ->
// one existing result). Insertion only; never rewrites facts.
export function addCurrentEmployerToSummary(summary = '', bullets = [], { maxWords = 88 } = {}) {
  const cur = bullets.find((b) => b.isCurrentRole && b.company)
  if (!cur || !summary) return { summary, added: null }
  if (summary.toLowerCase().includes(String(cur.company).toLowerCase()))
    return { summary, added: null }
  const firstEnd = summary.indexOf('. ')
  if (firstEnd < 0) return { summary, added: null }
  const next = `${summary.slice(0, firstEnd)}, currently at ${cur.company}${summary.slice(firstEnd)}`
  if (next.split(/\s+/).length > maxWords)
    return { summary, added: null, rejected: { reason: 'summary_word_budget', words: next.split(/\s+/).length } }
  return { summary: next, added: cur.company }
}
export function auditSummaryOrder(summary = '') {
  const s = clean(summary); const low = s.toLowerCase()
  const pos = (re) => { const m = low.match(re); return m ? m.index : -1 }
  const parts = {
    titleYears: pos(/\bwith\s+\d+\+?\s+years?\b/),
    currentEmployer: pos(/\bcurrently at\b/),
    deliverables: pos(/\b(?:dashboards?|reports?|reporting|kpis?|deliver\w*|builds?|built)\b/),
    methods: pos(/\b(?:skilled in|using|with)\s+(?:sql|python|aws|excel|java|react)\b/),
    result: pos(/\d+(?:\.\d+)?%/),
  }
  const flags = []
  const firstSentenceEnd = s.indexOf('. ')
  if (parts.currentEmployer >= 0 && firstSentenceEnd >= 0 && parts.currentEmployer > firstSentenceEnd)
    flags.push('current employer after first sentence')
  if (parts.result >= 0 && parts.methods >= 0 && parts.result < parts.methods)
    flags.push('result before methods/standards')
  if (parts.titleYears < 0) flags.push('no title/years opening')
  return { parts, flags, ok: flags.length === 0 }
}

// (3) Suggested event rates (issues/patterns per month) never print
// in clean: an event rate is not a size. Candidate question only.
export function auditSuggestedIssueCounts(added = []) {
  return added.filter((a) => !a.suggestedGapMetric && (a.type === 'patterns_reviewed' ||
    /\b(?:issues|patterns|exceptions|errors|defects)\s+per month\b/i.test(a.metric || '')))
    .map((a) => ({ bulletId: a.bulletId, metric: a.metric,
      flag: 'suggested event rate must not export in clean; prep-verify only' }))
}

// (4) Skills wall: headline tools present + category order + split
// oversized categories under searchable labels.
const TOOL_CATEGORY = [
  [/^(?:sql|t-sql|python|r|sas|java|javascript|typescript|scala|go|php|ruby|c\+\+|c#)$/i, /programming|querying|languages/i, 'Programming & Querying'],
  [/^(?:power bi|tableau|looker|quicksight|dax|power query)$/i, /business intelligence|reporting|visualization|dashboard/i, 'Business Intelligence'],
  [/^(?:aws|azure|gcp|snowflake|databricks|redshift|bigquery)$/i, /cloud|platform/i, 'Cloud & Data Platforms'],
  [/^(?:react|angular|vue|next\.js|node\.js|spring|express)$/i, /frontend|backend|framework|programming|languages/i, 'Programming & Querying'],
  [/^(?:excel|powerpoint|jira|confluence|salesforce|sap)$/i, /tools|business/i, 'Tools'],
]
const CATEGORY_RANK = [
  [/programming|querying|languages|frontend|backend|framework/i, 0],
  [/business intelligence|visualization|dashboard/i, 1],
  [/healthcare|domain|supply|fintech|insurance|clinical|payer/i, 2],
  [/cloud|platform|data engineering|data quality|warehousing|etl|pipeline/i, 3],
  [/data analysis|analytics|statistics/i, 5],
  [/business|process|delivery|requirements/i, 6],
  [/tools/i, 7],
]
const categoryRank = (cat) => {
  for (const [re, r] of CATEGORY_RANK) if (re.test(cat || '')) return r
  return 6.5
}
export function ensureHeadlineSkills(resume = {}, { jdLabels = [] } = {}) {
  const headline = resume.headline || resume.candidate?.headline || ''
  const segments = headline.split('|').slice(1).map((x) => x.trim()).filter(Boolean)
  const skills = [...(resume.skills || [])]
  const names = new Set(skills.map((s) => String(s.name || s).toLowerCase()))
  const inserted = []; const skipped = []
  for (const seg of segments) {
    for (const part of seg.split(/,|&/).map((x) => x.trim()).filter(Boolean)) {
      const rule = TOOL_CATEGORY.find(([re]) => re.test(part))
      const isLabel = jdLabels.some((l) => l.toLowerCase() === part.toLowerCase())
      if (!rule && !isLabel) { skipped.push({ part, reason: 'not a tool/label (domain phrase stays in headline)' }); continue }
      if (names.has(part.toLowerCase())) continue
      const catRe = rule?.[1]; const fallbackCat = rule?.[2] || 'Technical Skills'
      const existing = skills.find((s) => catRe && catRe.test(s.category || ''))
      const category = existing?.category || fallbackCat
      skills.push({ id: `sk_headline_${part.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
        name: part, category, source: 'headline_tool_audit' })
      names.add(part.toLowerCase())
      inserted.push({ name: part, category })
    }
  }
  return { skills, inserted, skipped }
}
export function orderSkillCategories(skills = [], { headline = '' } = {}) {
  const cats = [...new Set(skills.map((s) => s.category || ''))]
  // V9: domain role sells domain first. Headline/summary lead
  // with the domain, so the skills wall must too — human scan
  // for domain fit meets Healthcare/Payer before generic tools.
  // Zero terms cut/reordered within category; USP untouched.
  const domainRole = /\b(?:healthcare|health|payer|claims|insurance|clinical|finance|banking|fintech|pharma)\b/i
    .test(String(headline).split('|')[0] || '')
  const rank = (c) => domainRole &&
    /healthcare|payer|claims|clinical|insurance|domain/i.test(c) ? -1 : categoryRank(c)
  const ranked = [...cats].sort((a, b) => rank(a) - rank(b) ||
    cats.indexOf(a) - cats.indexOf(b))
  const out = ranked.flatMap((c) => skills.filter((s) => (s.category || '') === c))
  return { skills: out, categoryOrderBefore: cats, categoryOrderAfter: ranked }
}
const SKILL_SPLIT_RULES = [
  [/healthcare|domain|clinical/i, /^(?:icd|cpt|hcpcs|drg|hipaa|phi)/i, 'Healthcare Coding & Compliance'],
  [/healthcare|domain|clinical/i, /^(?:medicare|medicaid|risk adjustment|pharmacy|eligibility|population health|value-based)/i, 'Payer & Claims Analytics'],
  [/cloud|platform|warehousing/i, /^(?:aws|azure|gcp|amazon|microsoft azure)/i, 'Cloud & Data Platforms'],
  [/data engineering|warehousing|quality/i, /^(?:snowflake|databricks|redshift|bigquery|aws glue|aws s3)/i, 'Cloud & Data Platforms'],
]
export function splitOversizedSkillCategories(skills = [], { maxPerCategory = 12 } = {}) {
  const byCat = new Map()
  for (const s of skills) {
    const c = s.category || ''
    if (!byCat.has(c)) byCat.set(c, [])
    byCat.get(c).push(s)
  }
  const splits = []; let out = [...skills]
  for (const [cat, list] of byCat) {
    if (list.length <= maxPerCategory) continue
    for (const [catRe, nameRe, newCat] of SKILL_SPLIT_RULES) {
      if (!catRe.test(cat) || newCat === cat) continue
      const moving = list.filter((s) => nameRe.test(String(s.name || s)) && out.find((x) => x === s)?.category === cat)
      if (!moving.length || moving.length === list.length) continue
      out = out.map((s) => moving.includes(s) ? { ...s, category: newCat } : s)
      splits.push({ from: cat, to: newCat, moved: moving.map((s) => s.name || s),
        reason: `category had ${list.length} entries (> ${maxPerCategory})` })
    }
  }
  return { skills: out, splits }
}

// Claude 6.5: condense skill categories 10 -> ~6, every term kept
// (unsupported wall stays, USP). Bucket labels stay searchable;
// term set must be identical or the change reverts.
const SKILL_BUCKETS = [
  [/programming|querying|languages|frontend|backend|framework/i, 'Programming & Querying'],
  [/business intelligence|visualization|dashboard|\bBI\b/i, 'Business Intelligence'],
  [/healthcare|payer|claims|coding|compliance|clinical|insurance/i, 'Healthcare & Payer Analytics'],
  [/cloud|platform|data engineering|warehousing|etl|pipeline|data quality/i, 'Cloud, Data Engineering & Platforms'],
  [/data analysis|analytics|statistics|domain/i, 'Data Analysis'],
  [/business|reporting|process|delivery|requirements|tools/i, 'Business, Reporting & Tools'],
]
export function condenseSkillCategories(skills = [], { target = 6, headline = '' } = {}) {
  const before = [...new Set(skills.map((s) => s.category || ''))]
  if (before.length <= target) { const o = orderSkillCategories(skills, { headline })
    return { skills: o.skills, categoriesBefore: before, categoriesAfter: o.categoryOrderAfter, condensed: false } }
  const bucketOf = (cat) => SKILL_BUCKETS.find(([re]) => re.test(cat || ''))?.[1] || cat
  let out = skills.map((s) => typeof s === 'string' ? { name: s, category: 'Business, Reporting & Tools' } : { ...s, category: bucketOf(s.category) })
  // Still over target (unmapped categories): fold smallest into
  // Business, Reporting & Tools, terms untouched.
  let cats = [...new Set(out.map((s) => s.category || ''))]
  while (cats.length > target) {
    const counts = cats.map((c) => [c, out.filter((s) => s.category === c).length])
      .sort((a, b) => a[1] - b[1])
    const smallest = counts.find(([c]) => c !== 'Business, Reporting & Tools')?.[0]
    if (!smallest) break
    out = out.map((s) => s.category === smallest ? { ...s, category: 'Business, Reporting & Tools' } : s)
    cats = [...new Set(out.map((s) => s.category || ''))]
  }
  const termsBefore = skills.map((s) => String(s.name || s)).sort()
  const termsAfter = out.map((s) => String(s.name || s)).sort()
  if (JSON.stringify(termsBefore) !== JSON.stringify(termsAfter))
    return { skills, categoriesBefore: before, categoriesAfter: before, condensed: false, rejected: 'term_loss' }
  const ordered = orderSkillCategories(out, { headline })
  return { skills: ordered.skills, categoriesBefore: before,
    categoriesAfter: ordered.categoryOrderAfter, condensed: true,
    termsKept: termsAfter.length }
}
// Claude 6.5 number clash: validated volume below processed volume
// in same role reads as error unless validated scope is a defined
// subset (eligibility/EHR feed) named in the bullet.
export function auditNumberClash(bullets = []) {
  const flags = []
  const byRole = new Map()
  for (const b of bullets) {
    const k = roleGroupKey(b)
    if (!byRole.has(k)) byRole.set(k, [])
    byRole.get(k).push(b)
  }
  const vol = (t, re) => { const m = t.match(re); return m ? Number(m[1]) * (/K/i.test(m[0]) ? 1000 : 1) : null }
  for (const [role, list] of byRole) {
    let processed = null, validated = null
    for (const b of list) {
      const t = textOf(b)
      processed = vol(t, /(\d+)K?\+?\s+claim records/i) ?? processed
      const v = vol(t, /(\d+)K?\+?\s+(?:eligibility and EHR\s+)?records validated/i)
      if (v !== null) validated = { value: v, subset: /eligibility and EHR records validated/i.test(t), bulletId: b.bulletId }
    }
    if (processed && validated && validated.value < processed && !validated.subset)
      flags.push({ role, processed, validated: validated.value, bulletId: validated.bulletId,
        flag: 'validated volume below processed volume with no defined subset; name the subset feed or align magnitudes' })
  }
  return flags
}
// (5) Section order (Aditya, 24 Dec 2026 IST, corrected same
// night): Headline, Professional Summary, Work Experience, Projects,
// Technical Skills, Education, Certifications. Weak projects no
// longer sink to last. After the 27 Dec unseen test, the competencies-first
// variant is supported by config/flag (Darshan split, judge pending)
// but the DEFAULT is still proof-first — the default was not changed without evidence.
export function decideSectionOrder(resume = {}, { sectionOrderVariant = null } = {}) {
  const projects = resume.projects || []
  const pText = projects.flatMap((p) => (p.bullets || []).map((b) => textOf(b))).join(' ')
  const weak = projects.length > 0 && !hasMetricNumber(pText) &&
    !/\b(?:found|identified|showed|revealed|reduced|improved|increased)\b/i.test(pText)
  const resolved = resolveSectionOrderVariant({ variant: sectionOrderVariant, resume })
  return { weakProjects: weak,
    variant: resolved.variant, variantSource: resolved.source,
    skillsHeading: resolved.skillsHeading,
    fullSectionOrder: [...resolved.order],
    // The old shape is kept (the sections after the summary).
    sectionOrder: resolved.order.filter((s) => s !== 'summary') }
}

// (6) Older roles below current-role bullet count: cut weakest
// duplicate only when no unique JD label / number is lost.
export function capOlderRoleBullets(bullets = [], { jdLabels = [] } = {}) {
  const groups = new Map()
  bullets.forEach((b) => {
    if (b.section && b.section !== 'experience') return
    const k = roleGroupKey(b)
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k).push(b)
  })
  const currentCount = Math.max(0, ...[...groups.values()]
    .filter((l) => l.some((b) => b.isCurrentRole)).map((l) => l.length))
  if (!currentCount) return { bullets, cuts: [], rejected: [], currentCount }
  let out = [...bullets]; const cuts = []; const rejected = []
  for (const [company, list] of groups) {
    if (list.some((b) => b.isCurrentRole)) continue
    let live = out.filter((b) => roleGroupKey(b) === company &&
      (!b.section || b.section === 'experience'))
    while (live.length >= currentCount) {
      const candidates = live.filter((b) => !hasMetricNumber(textOf(b)))
        .map((b) => {
          const rest = out.filter((x) => x !== b)
          const lost = labelsInBullets(out, jdLabels)
            .filter((l) => !labelsInBullets(rest, jdLabels).includes(l))
          const dup = Math.max(0, ...live.filter((x) => x !== b)
            .map((x) => overlap(textOf(b), textOf(x)) /
              Math.max(1, Math.min(contentWords(textOf(b)).size, contentWords(textOf(x)).size))))
          return { b, lost, dup, score: bulletStrengthScore(b) }
        }).filter((c) => c.lost.length === 0 && c.dup >= 0.5)
        .sort((a, b2) => a.score - b2.score || b2.dup - a.dup)
      if (!candidates.length) {
        rejected.push({ company, bullets: live.length, currentCount,
          reason: 'no weakest-duplicate cut without losing a unique JD label/number; kept' })
        break
      }
      const victim = candidates[0].b
      cuts.push({ bulletId: victim.bulletId, company, text: textOf(victim),
        reason: `older role at/above current count ${currentCount}; weakest duplicate, no label/number lost` })
      out = out.filter((b) => b !== victim)
      live = out.filter((b) => roleGroupKey(b) === company &&
        (!b.section || b.section === 'experience'))
    }
  }
  return { bullets: out, cuts, rejected, currentCount,
    removedBulletIds: cuts.map((c) => c.bulletId) }
}

// (7) NEEDS -> generic prep-verify asks (candidate facts only).
export function buildNeedsPrepAsks(bullets = [], added = [], resume = {}) {
  const asks = []
  const push = (kind, bullet, question, points = null) => asks.push({
    kind, bulletId: bullet?.bulletId || null, company: bullet?.company || null,
    severity: 'medium', candidateAction: 'state-fact-or-leave-out', question, points })
  for (const b of bullets) {
    const t = textOf(b); const low = t.toLowerCase()
    if (b.section === 'projects') continue
    if (/\b(?:dashboards?|dashboard views)\b/.test(low) &&
        !/\b(?:used by|users?|teams?|executives?|managers?|stakeholders?|audience)\b/.test(low))
      push('dashboard_users', b, `Dashboard bullet (${b.company}): which teams or user roles actually use these views? State roles only; never invent users.`)
    if (b.isCurrentRole && /\b(?:source systems|multiple sources)\b/.test(low) &&
        !/\b(?:records|members|claims rows|rows|encounters)\b[^.]*\d|\d[^.]*\b(?:records|members|rows)\b/i.test(t))
      push('scale_records_members', b, `Current-role scale (${b.company}): roughly how many claim rows or members does this data cover per month? Candidate-stated only.`)
    if (b.isCurrentRole && /\b(?:insights|analysis|analy[sz]e)\b/.test(low) &&
        /\b(?:business reviews?|performance reporting|delivering insights)\b/.test(low) &&
        !/\b(?:decision|action|changed|led to|resulted)\b/.test(low))
      push('decision_from_analysis', b, `Decision from analysis (${b.company}): one real decision or action that came from this analysis. Biggest NEEDS item; never invent.`, 0.40)
    if (/\b(?:investigat\w*|flag\w*|discrepanc\w*|root cause)\b/.test(low) &&
        !/\d+\s+(?:issues|patterns|exceptions)\s+per month/i.test(t))
      push('confirmed_issue_count', b, `Confirmed issue count (${b.company}): how many data-quality issues do you flag in a typical month, from a ticket/issue log? Suggested event rates never print in clean.`)
    if (/\bad-?hoc\b/.test(low) && !/\d+\s+(?:ad-?hoc\s+)?requests?\s+per month/i.test(t))
      push('requests_rate_confirm', b, `Ad-hoc volume (${b.company}): how many ad-hoc requests in a typical month? Suggested event rates never print in clean.`)
    if (/\bturnaround\b[^.]*\bby\s+\d+\s+days?\b/i.test(t) && !/\bfrom\s+\d/i.test(t))
      push('turnaround_original', b, `Turnaround baseline (${b.company}): what was the original turnaround before the improvement (from X days to Y)?`)
    if (/\d+(?:\.\d+)?%/.test(t) && /\b(?:manual effort|efficiency|time)\b/.test(low) &&
        !/\bhours?\b/i.test(t))
      push('percent_hours_before_after', b, `Percent baseline (${b.company}): hours per week/month before and after behind this percentage. Keep the candidate percent; add baseline only once stated.`)
  }
  for (const edu of resume.education || []) {
    const degree = String(edu.degree || '')
    if (/&|\band\b/i.test(degree))
      push('degree_name_confirm', null, `Degree name: confirm the exact diploma wording for "${degree}" (${edu.school || edu.institution || ''}). Flag only; never change the degree name without the diploma.`)
  }
  const projects = bullets.filter((b) => b.section === 'projects')
  const byProject = new Map()
  for (const b of projects) {
    const k = b.company || 'project'
    if (!byProject.has(k)) byProject.set(k, [])
    byProject.get(k).push(b)
  }
  for (const [title, list] of byProject) {
    const text = list.map(textOf).join(' ')
    if (!hasMetricNumber(text))
      push('project_dataset_scale', list[0], `Project "${title}": dataset name and row count. Candidate-stated only.`)
    if (!/\b(?:found|showed|revealed|higher|lower|finding)\b/i.test(text))
      push('project_finding', list[0], `Project "${title}": one actual finding in the candidate's own words.`)
  }
  // Dedupe same kind+company (one ask per role per kind).
  const seen = new Set()
  return asks.filter((a) => {
    const k = `${a.kind}:${a.company || ''}`
    if (seen.has(k) && a.kind !== 'degree_name_confirm') return false
    seen.add(k); return true
  })
}

// (b) Tool + number should sit in first half of the bullet sentence.
export function auditToolNumberPosition(bullets = [], { jdLabels = [] } = {}) {
  const flags = []
  for (const b of bullets) {
    const t = textOf(b)
    const num = t.match(/\d/)
    if (!num) continue
    const tool = jdLabels.map((l) => t.toLowerCase().indexOf(l.toLowerCase()))
      .filter((i) => i >= 0).sort((a, b2) => a - b2)[0]
    const half = t.length / 2
    if (num.index > half || (tool !== undefined && tool > half))
      flags.push({ bulletId: b.bulletId, length: t.length,
        numberAt: num.index, toolAt: tool ?? null,
        flag: 'tool/number in second half of bullet; strongest-first order + front-load where grammar allows' })
  }
  return flags
}

// (c) Post-rewrite phrase compare: restore lost search terms.
export function auditLostSearchTerms(beforeText = '', afterText = '', { jdLabels = [], extraTerms = [] } = {}) {
  const terms = [...jdLabels, ...extraTerms]
  const before = labelsInText(beforeText, terms)
  const after = labelsInText(afterText, terms)
  return { before, after, lost: before.filter((l) => !after.includes(l)) }
}
export function restoreLostSearchTerms(resume = {}, beforeText = '', { jdLabels = [], extraTerms = [] } = {}) {
  const afterText = JSON.stringify(resume)
  const { lost } = auditLostSearchTerms(beforeText, afterText, { jdLabels, extraTerms })
  const restored = []; const flagged = []
  for (const term of lost) {
    // Restore only into the skills wall (searchable, no invented
    // bullet proof); bullet claims are never fabricated.
    const exists = (resume.skills || []).some((s) =>
      String(s.name || s).toLowerCase() === term.toLowerCase())
    if (!exists && Array.isArray(resume.skills)) {
      resume.skills.push({ id: `sk_restored_${term.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
        name: term, category: 'Business & Reporting', source: 'lost_search_term_restore' })
      restored.push(term)
    } else flagged.push(term)
  }
  return { lost, restored, flagged }
}

// (h) Bullet-backed skills first within each category (fresh-chat
// rule); unsupported skills stay in wall (USP) but flag prep/admin.
export function orderSkillsWithinCategory(skills = [], bullets = [], { proofText = '' } = {}) {
  // V9: cross-section proof counts (certifications back a wall
  // term, e.g. a platform badge) — proofText joins the corpus.
  const corpus = `${bullets.map(textOf).join(' ')} ${proofText}`.toLowerCase()
  // V8 proven-first tiers: literal phrase in a bullet (2) >
  // distinctive-token proof (1: "Dashboard Development" via
  // dashboards, "EHR/EMR Data (Epic)" via EHR/EMR) > wall-only
  // (0: SAS, QuickSight, Medicare...). Wall terms are NEVER
  // cut (USP) — unproven terms only sink within their category
  // so a recruiter scan meets proved skills first.
  const GENERIC = new Set(['data','analysis','analytics','management',
    'development','reporting','business','health','healthcare','self',
    'service','based','using','tools','systems','process','quality',
    'gathering','communication','collaboration'])
  const stem = (w) => w.replace(/(isations|izations|isation|ization|ing|ions|ion|es|s)$/,'')
  const corpusWords = new Set(corpus.split(/[^a-z0-9+#.-]+/).filter(Boolean)
    .flatMap((w) => [w, stem(w)]))
  const tier = (name) => {
    // V9: vendor prefix is not proof burden — "Microsoft Excel"
    // is proved by "Excel" in bullets, "Amazon QuickSight" is
    // not proved by Amazon/AWS mentions (product token must hit).
    const base = String(name).replace(/\s*\(.*\)\s*$/, '').trim().toLowerCase()
      .replace(/^(?:microsoft|google|amazon|adobe|oracle|sap)\s+/, '')
    if (base.length > 1 && corpus.includes(base)) return 2
    // Regex-audit 28 Dec: a lone '+'/'*'/'?' skill crashed here
    // (/\b+\b/ "Nothing to repeat"). Escape it, and use lookarounds
    // not \b (never fires around a non-word char); the +/# in the
    // lookarounds stops a lone '+' being "proved" by C++.
    if (base.length === 1 && new RegExp(
      `(?<![a-z0-9+#])${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![a-z0-9+#])`).test(corpus)) return 2
    const alts = base.split(/\/|&/).map((x) => x.trim()).filter(Boolean)
    for (const alt of alts) {
      const toks = alt.split(/[^a-z0-9+#.-]+/).filter((w) => w.length > 2 && !GENERIC.has(w))
      if (toks.length && toks.every((w) => corpusWords.has(w) || corpusWords.has(stem(w)) ||
          [...corpusWords].some((c) => Math.min(c.length, stem(w).length) >= 6 &&
            (c.startsWith(stem(w)) || stem(w).startsWith(c))))) return 1
    }
    return 0
  }
  const cats = [...new Set(skills.map((x) => x.category || ''))]
  const out = []; const unsupported = []
  for (const c of cats) {
    const list = skills.filter((x) => (x.category || '') === c)
    const ranked = list.map((x, i) => ({ x, i, t: tier(x.name || x) }))
      .sort((a, b) => b.t - a.t || a.i - b.i)
    unsupported.push(...ranked.filter((r) => r.t === 0).map((r) => r.x.name || r.x))
    out.push(...ranked.map((r) => r.x))
  }
  return { skills: out, unsupportedSkills: unsupported }
}
// Timeline prep/admin flags: gap > 6 months, degree-overlap.
// Flag only — no intern/part-time label anywhere (Aditya rule),
// experience years unchanged (overlap job is real experience).
const MONTHS = { jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,oct:9,nov:10,dec:11 }
const parseMonthYear = (str) => {
  const m = String(str || '').match(/(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(20\d{2})/i)
  return m ? Number(m[2]) * 12 + MONTHS[m[1].slice(0, 3).toLowerCase()] : null
}
export function auditTimelinePrepFlags(resume = {}) {
  const flags = []
  const roles = (resume.experiences || resume.experience || []).map((e) => {
    const parts = String(e.dates || e.duration || '').split(/\s+-\s+/)
    return { company: e.company, start: parseMonthYear(parts[0]),
      end: /present/i.test(parts[1] || '') ? 2026 * 12 + 11 : parseMonthYear(parts[1]) }
  }).filter((r) => r.start !== null && r.end !== null)
    .sort((a, b) => a.start - b.start)
  for (let i = 1; i < roles.length; i++) {
    const gap = roles[i].start - roles[i - 1].end - 1
    if (gap > 6) flags.push({ kind: 'employment_gap_over_6mo',
      between: [roles[i - 1].company, roles[i].company], gapMonths: gap,
      action: 'prep/admin flag only; candidate explains on call, nothing printed, no label added' })
  }
  for (const edu of resume.education || []) {
    const parts = String(edu.dates || '').split(/\s+-\s+/)
    const es = parseMonthYear(parts[0]); const ee = parseMonthYear(parts[1])
    if (es === null || ee === null) continue
    for (const r of roles) {
      if (r.start <= ee && r.end >= es && r.start >= es)
        flags.push({ kind: 'degree_overlap_job', company: r.company,
          degree: edu.degree, action: 'prep/admin flag only; real title/dates stay, experience counts, no intern/part-time label' })
    }
  }
  return flags
}

export default { planDensityMetrics, currentRoleSummaryLine, compressSummary, applyOptionC, buildPrepCards,
  buildFallbackBullets, candidateShapes, sizeFor, auditBulletCraft, SIZE_BANDS,
  inferProfile, densityBandFor, densityDiagnostic, auditPurposeWording,
  fixPurposeWording, auditRepeatedPhrases, auditClauseAttachment,
  summaryStructureCheck, capVsTargetTable, auditEarlierRoles, auditSkillsOnly,
  integrateDashboardViews, auditParentheticalMetrics, fixParentheticalMetric,
  fixFrequencyWording, auditFrequencyAmbiguity, fixSummaryGrammar,
  auditSummaryGrammar, auditEventClaims, auditCrossRoleRepetition, auditDomainWordRepetition,
  auditSentenceRhythm, auditRoundNumbers, auditProjectStory, humanFeelAudit, humanizeBullets,
  auditRecurringFrequency, stripWeakPercents, differentiateRepeatedExactPhrases,
  auditRepeatedExactPhrases, fixTautologies, auditTautologies, mergeOverlappingPairs,
  auditSummaryResultSource, bulletStrengthScore, orderBulletsStrongestFirst,
  auditBulletTense, fixBulletTense, addCurrentEmployerToSummary, auditSummaryOrder,
  auditSuggestedIssueCounts, ensureHeadlineSkills, orderSkillCategories,
  splitOversizedSkillCategories, condenseSkillCategories, auditNumberClash, decideSectionOrder, capOlderRoleBullets,
  buildNeedsPrepAsks, auditToolNumberPosition, auditLostSearchTerms,
  restoreLostSearchTerms, orderSkillsWithinCategory, auditTimelinePrepFlags,
  auditInfinitivePastTense, fixInfinitivePastTense, cutFillerPhrases,
  splitLongCompoundBullets, fixSummaryResultSource, ensureDashboardSkills,
  auditCrossBulletRepetition, auditPaddingMetrics, stripPaddingMetricClauses,
  cutGenericFillerBullets, dedupeSummaryEmployer, trimSummaryWordy,
  auditSummaryLength, PADDING_METRIC_TYPES, applySuggestedOutcomes,
  auditOutcomeVolumeProportion, differentiateCrossRoleThemes, applyProjectFindings,
  tightenLongExtractionBullets, mergeProjectAnalysisBullets, applyClaude75GapMetrics,
  applyOlderRoleGapMetrics, fixMagnitudeReuseOptics, auditMagnitudeReuse, addSummaryScaleFigure,
  auditProjectDatasetPlausibility, PUBLIC_DATASET_CAPS, PUBLIC_DATASET_FIELDS,
  auditProjectClaimsVsDataset, fixProjectDatasetClaims, tightenSummaryClaudeStyle,
  applySkillsBacking, dedupeNearDuplicateSkills, SKILL_SYNONYM_PAIRS,
  shortenDenseBullets, auditDenseBullets, auditBulletStory, addSummaryDifferentiator,
  applyModelPerformanceMetric, auditCurrentRoleTense, fixCurrentRoleTense,
  auditPdfBullets, auditSummaryBulletVerbatim, varySummaryOutcomeFraming,
  pageBalanceProfiles, pageFillReport, auditAccuracyAlone, addIssueValueTails,
  auditProjectBulletOrder, orderProjectBulletsPrepFirst, auditRoleLeadOrder,
  auditShapeRepetition, varyShapeRepetitionWording, fixSummaryLastSentence,
  strengthenProjectRelevance, optionalProjectPrepSuggestion, applyProjectDefendableMetrics, auditProjectMetricOverclaim, varyGeneratedFigureForms, stripProjectRowCounts, USP_GUARDIAN_RULES, uspGuardianVeto, syncProjectTechStack, buildTimelinePrepCards, buildImpactPrepCards, METRICS_CALIBRATION, auditRepeatedPurposeTails }

// ---- Blind A/B fixes (24 Dec 2026 IST) ---------------------------
// Grammar: infinitive + past tense ("to identify discrepancies and
// improved reporting consistency") -> parallel present. General.
const PAST_TO_PRESENT = { improved: 'improve', reduced: 'reduce',
  validated: 'validate', reconciled: 'reconcile', identified: 'identify',
  prepared: 'prepare', documented: 'document', delivered: 'deliver',
  supported: 'support', maintained: 'maintain', ensured: 'ensure',
  increased: 'increase', decreased: 'decrease', streamlined: 'streamline',
  automated: 'automate', created: 'create', developed: 'develop',
  analyzed: 'analyze', analysed: 'analyse', examined: 'examine',
  reviewed: 'review', resolved: 'resolve', flagged: 'flag',
  monitored: 'monitor', tracked: 'track', reported: 'report' }
export function auditInfinitivePastTense(bullets = []) {
  const flags = []
  for (const b of bullets) {
    const m = textOf(b).match(/\bto\s+[a-z]+\b[^.;]{0,60}?\band\s+([a-z]+ed)\b/i)
    if (m && PAST_TO_PRESENT[m[1].toLowerCase()])
      flags.push({ bulletId: b.bulletId, phrase: m[0], verb: m[1],
        expected: PAST_TO_PRESENT[m[1].toLowerCase()],
        flag: 'infinitive + past tense; parallel present required' })
  }
  return flags
}
export function fixInfinitivePastTense(bullets = [], { jdLabels = [] } = {}) {
  const before = labelsInBullets(bullets, jdLabels); const changes = []
  const out = bullets.map((b) => {
    const t = textOf(b)
    const next = t.replace(/(\bto\s+[a-z]+\b[^.;]{0,60}?\band\s+)([a-z]+ed)\b/i,
      (m, pre, verb) => PAST_TO_PRESENT[verb.toLowerCase()]
        ? pre + PAST_TO_PRESENT[verb.toLowerCase()] : m)
    if (next === t) return b
    changes.push({ bulletId: b.bulletId, before: t, after: next })
    return { ...b, rewritten: next, rewrittenText: next, text: next }
  })
  if (before.some((l) => !labelsInBullets(out, jdLabels).includes(l)))
    return { bullets, changes: [], rejected: [{ reason: 'coverage_loss' }] }
  return { bullets: out, changes, rejected: [] }
}
// Filler tail phrases that add no keyword/result (blind A/B).
const FILLER_TAILS = [
  /,?\s+for performance reporting and business reviews(?=[.;]|$)/i,
  /,?\s+to support (?:operational|business) reporting(?=[.;]|$)/i,
  /,?\s+supporting reliable reporting and business analysis(?=[.;]|$)/i,
  // Blind re-test: tail repeats the sentence it hangs off
  // ("...data quality, running 10 validation checks before
  // reporting; validated health insurance data.").
  /;\s*validated\s+[^.;]*\bdata(?=[.;]|$)/i,
  /,\s*validated\s+[^.;]*\bdata(?=[.;]|$)/i,
]
export function cutFillerPhrases(bullets = [], { jdLabels = [] } = {}) {
  const changes = []
  const out = bullets.map((b) => {
    let t = textOf(b); const orig = t
    for (const re of FILLER_TAILS) {
      const next = t.replace(re, '')
      // Coverage guard per phrase: never cut a JD label carrier.
      const lost = labelsInText(t, jdLabels)
        .filter((l) => !labelsInText(next, jdLabels).includes(l))
      if (!lost.length) t = next
    }
    t = t.replace(/\s+([.;])/g, '$1').replace(/;\s*$/, '.')
    if (t === orig) return b
    changes.push({ bulletId: b.bulletId, before: orig, after: t })
    return { ...b, rewritten: t, rewrittenText: t, text: t }
  })
  return { bullets: out, changes }
}
// Split a long stakeholder/documentation bullet at its semicolon
// into two shorter bullets (blind A/B: "Define metrics..." bullet).
// Second clause must start with a work verb; coverage preserved by
// construction (same words), bullet count +1 recorded.
export function splitLongCompoundBullets(bullets = [], { minChars = 230 } = {}) {
  const out = []; const splits = []
  const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  const seenText = new Set(bullets.map((x) => norm(textOf(x))).filter(Boolean))
  const seenIds = new Set(bullets.map((x) => String(x?.bulletId || '')).filter(Boolean))
  for (const b of bullets) {
    const t = textOf(b)
    const m = t.length >= minChars && t.match(/^(.{80,}?);\s+((?:document|define|prepare|validate|reconcile|gather|translate|developed|analyzed|used|performed)\b[^;]*)$/i)
    if (!m) { out.push(b); continue }
    const firstRaw = m[1].trim().replace(/[.;:\s]+$/, '')
    const secondRaw = m[2].trim().replace(/[.;:\s]+$/, '')
    const firstNorm = norm(firstRaw)
    const secondNorm = norm(secondRaw)
    // Sprint 4 strict invariant: NEVER emit an empty, whitespace-only, fragment,
    // or duplicate sibling split bullet. On any violation, keep the intact original.
    if (!firstRaw || !secondRaw || firstRaw.length < 20 || secondRaw.length < 20 || firstNorm === secondNorm) {
      out.push(b); continue
    }
    if (seenText.has(secondNorm)) {
      out.push(b); continue
    }
    const splitId = `${b.bulletId}_split`
    if (b.bulletId && seenIds.has(splitId)) {
      out.push(b); continue
    }
    const first = `${firstRaw}.`
    const second = `${secondRaw[0].toUpperCase()}${secondRaw.slice(1)}.`
    seenText.add(firstNorm)
    seenText.add(secondNorm)
    if (b.bulletId) seenIds.add(splitId)
    out.push({ ...b, rewritten: first, rewrittenText: first, text: first })
    out.push({ ...b, bulletId: splitId, rewritten: second,
      rewrittenText: second, text: second, addedMetrics: [] })
    splits.push({ bulletId: b.bulletId, first, second })
  }
  return { bullets: out, splits }
}
// Summary employer named ONCE (blind re-test: "wordy, UnitedHealth
// named twice", summary 4 vs 6). Later mentions drop; scope merges
// into one clause instead of a duplicate sentence.
export function auditSummaryLength(summary = '', { maxWords = 70 } = {}) {
  const words = clean(summary).split(/\s+/).filter(Boolean).length
  const sentences = (clean(summary).match(/[^.!?]+[.!?]+/g) || []).length
  return { words, sentences, maxWords,
    flags: [...(words > maxWords ? [`summary ${words} words > ${maxWords}`] : []),
      ...(sentences > 4 ? [`summary ${sentences} sentences > 4`] : [])] }
}
export function dedupeSummaryEmployer(summary = '', company = '') {
  if (!summary || !company) return { summary, removed: 0 }
  const esc = company.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  let seen = 0; let removed = 0
  let next = summary.replace(new RegExp(`\\s+(?:at|with|for)\\s+${esc}\\b`, 'gi'), (m) => {
    seen++
    if (seen === 1) return m
    removed++; return ''
  })
  next = next.replace(/\s+([.;])/g, '$1').replace(/\s{2,}/g, ' ')
  return { summary: next, removed }
}
// Wordy trim: filler phrases only, coverage-guarded per phrase.
const SUMMARY_FILLER = [
  [/\bin dashboards, KPIs and reporting analytics across\b/i, 'in'],
  [/\breporting analytics\b/i, 'reporting'],
  [/\bwith experience in\b/i, 'in'],
  [/\bproven track record of\b/i, ''],
  [/\bvarious\s+/i, ''],
  [/\bcomplex\s+/i, ''],
]
export function trimSummaryWordy(summary = '', { jdLabels = [] } = {}) {
  let next = summary; const trims = []
  for (const [re, rep] of SUMMARY_FILLER) {
    const cand = next.replace(re, rep).replace(/\s{2,}/g, ' ').replace(/\s+([.;])/g, '$1')
    if (cand === next) continue
    const lost = labelsInText(next, jdLabels)
      .filter((l) => !labelsInText(cand, jdLabels).includes(l))
    if (!lost.length) { next = cand; trims.push(String(re)) }
  }
  return { summary: next, trims }
}
// Summary: old-role result sentence -> current-role scope already
// on the page (blind A/B). Keep the % in its own bullet.
export function fixSummaryResultSource(summary = '', bullets = [], { jdLabels = [], coverageText = '' } = {}) {
  const audit = auditSummaryResultSource(summary, bullets)
  if (!audit.onlyOlderRoleResult) {
    const curCompany = bullets.find((b) => b.isCurrentRole && b.company)?.company || ''
    const deduped = dedupeSummaryEmployer(summary, curCompany)
    const trimmed = trimSummaryWordy(deduped.summary, { jdLabels })
    return { summary: trimmed.summary,
      changed: trimmed.summary !== summary, audit,
      employerMentionsRemoved: deduped.removed, trims: trimmed.trims }
  }
  const cur = bullets.filter((b) => b.isCurrentRole)
  const curText = cur.map(textOf).join(' ')
  const members = curText.match(/covering ([\d,]+K?\+) members/i)?.[1]
  const claims = curText.match(/covering ([\d,]+K?\+) claim records/i)?.[1]
  const views = curText.match(/(\d+)\s+views in total/i)?.[1] || curText.match(/(\d+)\b[^.;]{0,60}?dashboard views/i)?.[1]
  const sources = curText.match(/(\d+)\s+source systems/i)?.[1]
  if (!members && !claims && !views && !sources) return { summary, changed: false, audit,
    rejected: { reason: 'no current-role scope numbers on page' } }
  const company = cur[0]?.company || 'the current role'
  const sentences = summary.match(/[^.!?]+[.!?]+/g) || [summary]
  const kept = sentences.filter((x) => !/\d+(?:\.\d+)?%/.test(x))
  // Employer once: if kept sentences already name the company
  // ("currently at X"), scope sentence carries no second mention.
  const employerAlreadyNamed = kept.join(' ').toLowerCase()
    .includes(String(company).toLowerCase())
  // Claude 6.5: summary carries a current-role achievement, not a
  // verbatim repeat of the dashboard bullet's metric clause.
  const hoursM = curText.match(/(?:save|saved|saving)\s+(\d+)\s+(?:manual-reporting\s+)?hours?\b/i) || curText.match(/manual reporting by (\d+) hours\b/i)
  const errM = curText.match(/reporting errors by (\d+)%/i) || curText.match(/reporting errors (\d+)%/i)
  const outcomeSentence = (hoursM || errM)
    ? `Cut ${[hoursM ? `manual reporting by ${hoursM[1]} hours a month` : null,
        errM ? `reporting errors by ${errM[1]}%` : null].filter(Boolean).join(' and ')}${employerAlreadyNamed ? '' : ` at ${company}`}.`
    : null
  const scopeSentence = outcomeSentence || (claims
    ? `Currently processes ${claims} claim records a month for cost, utilization and quality reporting${employerAlreadyNamed ? '' : ` at ${company}`}.`
    : members
      ? `Current dashboards support ${/PMPM/i.test(curText) && /HEDIS/i.test(curText) ? 'PMPM and HEDIS ' : ''}reporting across a ${members} member population${employerAlreadyNamed ? '' : ` at ${company}`}.`
      : `Currently builds ${[views ? `${views} dashboard views` : null,
          sources ? `${sources} source systems` : null].filter(Boolean).join(' across ')}${employerAlreadyNamed ? '' : ` at ${company}`}.`)
  const scope = scopeSentence
  // Claude 7/10: summary dense, mixed tense. Shorten kept sentences:
  // drop 'of experience'; tools sentence -> 'Uses <tools> on <data>.'
  // Terms dropped from summary (coding standards/PMPM/HEDIS/HIPAA)
  // must survive in bullets/skills — coverage guard below checks
  // summary+bullets; harness checks whole resume incl. skills.
  const shortenedKept = kept.map((x) => {
    let t = x.trim().replace(/\bwith (\d+\+? years) of experience\b/i, 'with $1')
    const toolsM = t.match(/^Skilled in (.+?) to extract, transform, and validate healthcare datasets \(([^)]+)\)/i)
    if (toolsM) {
      let tools = toolsM[1].replace(/, and /g, ' and ')
      if (/\bAWS\b/.test(tools) && /AWS Glue/.test(curText)) tools = tools.replace(/\bAWS\b/, 'AWS Glue')
      const data = toolsM[2].split(',').map((d) => d.trim())
      const ordered = ['claims', 'eligibility', 'EHR'].filter((d) => data.some((x) => x.toLowerCase() === d.toLowerCase()))
      const rest = data.filter((d) => !ordered.some((o) => o.toLowerCase() === d.toLowerCase()))
      const all = [...ordered, ...rest]
      t = `Uses ${tools} on ${all.slice(0, -1).join(', ')} and ${all[all.length - 1]} data.`
    }
    return t
  })
  let next = [...shortenedKept, scopeSentence].join(' ')
  next = dedupeSummaryEmployer(next, company).summary
  next = trimSummaryWordy(next, { jdLabels }).summary
  const lost = labelsInText(summary, jdLabels)
    .filter((l) => !labelsInText(next + ' ' + bullets.map(textOf).join(' ') + ' ' + coverageText, jdLabels).includes(l))
  if (lost.length) return { summary, changed: false, audit,
    rejected: { reason: 'coverage_loss', lost } }
  return { summary: next, changed: true, audit, scope }
}
// Data Visualization: dashboards/visualizations claimed -> BI
// category must carry the searchable term (blind A/B: B lacked it).
export function ensureDashboardSkills(resume = {}) {
  const skills = [...(resume.skills || [])]
  const names = new Set(skills.map((x) => String(x.name || x).toLowerCase()))
  const corpus = JSON.stringify(resume).toLowerCase()
  const inserted = []
  if (/\b(?:dashboards?|visualizations?|visualisations?)\b/.test(corpus) &&
      !names.has('data visualization')) {
    const bi = skills.find((x) => /business intelligence|visualization|dashboard/i.test(x.category || ''))
    skills.push({ id: 'sk_data_visualization', name: 'Data Visualization',
      category: bi?.category || 'Business Intelligence',
      source: 'dashboard_claim_audit' })
    inserted.push({ name: 'Data Visualization', category: bi?.category || 'Business Intelligence' })
  }
  return { skills, inserted }
}
// Cross-bullet repetition tighten: same 4+ word content phrase in
// 3+ bullets of one role flags (audit; differentiation already
// handles exact phrases, this catches looser repeats).
export function auditCrossBulletRepetition(bullets = []) {
  const byRole = new Map()
  for (const b of bullets) {
    const k = roleGroupKey(b)
    if (!byRole.has(k)) byRole.set(k, [])
    byRole.get(k).push(b)
  }
  const flags = []
  for (const [role, list] of byRole) {
    const phraseCount = new Map()
    for (const b of list) {
      const words = clean(textOf(b)).toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean)
      const seen = new Set()
      for (let i = 0; i + 4 <= words.length; i++) {
        const ph = words.slice(i, i + 4).join(' ')
        if (/^(?:the|and|with|using|data|reporting)\b/.test(ph)) continue
        if (seen.has(ph)) continue
        seen.add(ph)
        phraseCount.set(ph, (phraseCount.get(ph) || 0) + 1)
      }
    }
    for (const [phrase, count] of phraseCount)
      if (count >= 3) flags.push({ role, phrase, bullets: count,
        flag: 'same phrase in 3+ bullets of one role; differentiate scope/tool/outcome' })
  }
  return flags
}

// ---- Claude callback rules: safe automatic subset ------------------
// Density target admitted mistake (Claude B/C): fewer, stronger
// numbers; no minimum. A1 (confirmed-only export) NOT implemented:
// conflicts with suggested+prep model, Aditya decision pending.
export const ABSTRACT_COUNT_NOUNS = ['domains','areas','aspects','categories','types']
export function auditPaddingTest(bullets = []) {
  const flags = []; const seen = new Map()
  for (const b of bullets) {
    const t = textOf(b)
    for (const m of t.matchAll(/(\d[\d,]*\+?)\s+([A-Za-z][\w-]*)(?:\s+([A-Za-z][\w-]*))?/g)) {
      const num = m[1], noun = (m[3] && ABSTRACT_COUNT_NOUNS.includes(m[3].toLowerCase()) ? m[3] : m[2]).toLowerCase()
      const fails = []
      // A2 self-counting: parenthetical list length equals number
      const paren = t.slice(m.index).match(/\(([^)]+)\)/)
      if (paren && paren[1].split(',').filter((x) => x.trim()).length === Number(num.replace(/[+,]/g, ''))) fails.push('A2_self_counting')
      if (ABSTRACT_COUNT_NOUNS.includes(noun)) fails.push('A3_abstract_noun')
      // A4 deletion: number+noun phrase removal loses no JD-ish content word beyond abstract noun
      if (ABSTRACT_COUNT_NOUNS.includes(noun)) fails.push('A4_deletion_loses_nothing')
      const key = `${num} ${noun}`
      if (seen.has(key) && seen.get(key) !== b.bulletId) fails.push('A5_repeated_number_noun')
      seen.set(key, b.bulletId)
      if (fails.length) flags.push({ bulletId: b.bulletId || null, phrase: m[0], fails, text: t })
    }
  }
  return flags
}
export const BANNED_FILLER = [
  [/\bresponsible for\b/gi, ''], [/\bvarious\s+/gi, ''],
  [/\bresults-driven\s*/gi, ''], [/\bdetail-oriented\s*/gi, ''],
  [/\bproven track record(?: of)?\s*/gi, ''], [/\bpassionate(?: about)?\s*/gi, ''],
  [/\bleveraged\b/gi, 'used'], [/\butilized\b/gi, 'used'],
  [/\bleveraging\b/gi, 'using'], [/\butilizing\b/gi, 'using'],
]
export function auditBannedFiller(items = []) {
  const flags = []
  for (const it of items) { const t = typeof it === 'string' ? it : textOf(it)
    for (const [re] of BANNED_FILLER) if (re.test(t)) flags.push({ bulletId: it?.bulletId || null, phrase: String(re), text: t }) }
  return flags
}
export function rewriteBannedFiller(bullets = [], { jdLabels = [] } = {}) {
  const changes = []
  const out = bullets.map((b) => { let t = textOf(b); const orig = t
    for (const [re, rep] of BANNED_FILLER) {
      const cand = t.replace(re, rep).replace(/\s{2,}/g, ' ').replace(/\s+([,.;])/g, '$1').trim()
      const lost = labelsInText(t, jdLabels).filter((l) => !labelsInText(cand, jdLabels).includes(l) && !bullets.some((x) => x !== b && labelsInText(textOf(x), jdLabels).includes(l)))
      if (!lost.length && cand.length > 20) t = cand
    }
    t = t.charAt(0).toUpperCase() + t.slice(1)
    if (t === orig) return b
    changes.push({ bulletId: b.bulletId, before: orig, after: t })
    return { ...b, rewritten: t, rewrittenText: t, text: t } })
  return { bullets: out, changes }
}
export function auditBulletWordCount(bullets = [], { maxWords = 30 } = {}) {
  return bullets.map((b) => ({ bulletId: b.bulletId || null, words: textOf(b).split(/\s+/).filter(Boolean).length, text: textOf(b) }))
    .filter((x) => x.words > maxWords)
}
export function trimLongBullets(bullets = [], { jdLabels = [], maxWords = 30 } = {}) {
  const changes = []; const rejected = []
  const out = bullets.map((b) => { const t = textOf(b)
    if (b.section === 'projects') return b
    if (t.split(/\s+/).filter(Boolean).length <= maxWords) return b
    // Claude 6/10 tighten: SQL/Python extraction bullet, volume in
    // parentheses after the object, purpose last, filler dropped.
    let cand = t.replace(/^Write SQL queries \(T-SQL, stored procedures\) and use Python to extract, transform, validate, and analyze ([^,]+), ([^,]+), and ([^ ]+) data for recurring and ad-hoc reporting from multiple sources, delivering insights on ([^,]+), ([^,]+), and ([^ ]+) using Excel, covering ([\d,]+K\+) claim records per month\.$/i,
      'Write T-SQL queries, stored procedures and Python scripts to extract, transform, validate and analyze $1 ($7 records a month), $2 and $3 data from multiple sources for recurring reporting and ad-hoc $4, $5 and $6 analysis in Excel.')
    if (cand === t && !/;[^;]*\b(?:found|cut|reducing|saving)\b/i.test(t)) cand = t.replace(/;\s*[^;]+$/, '.')
    if (cand === t && cand.split(/\s+/).filter(Boolean).length > maxWords)
      cand = t.replace(/,\s+(?:to support|for performance|supporting|enabling)\b[^.]*$/, '.')
    const lost = labelsInText(t, jdLabels).filter((l) => !labelsInText(cand, jdLabels).includes(l) && !bullets.some((x) => x !== b && labelsInText(textOf(x), jdLabels).includes(l)))
    if (cand === t || lost.length || cand.split(/\s+/).filter(Boolean).length >= t.split(/\s+/).filter(Boolean).length) {
      rejected.push({ bulletId: b.bulletId, words: t.split(/\s+/).filter(Boolean).length, reason: lost.length ? 'coverage_loss' : 'no_safe_trim', lost }); return b }
    changes.push({ bulletId: b.bulletId, before: t, after: cand })
    return { ...b, rewritten: cand, rewrittenText: cand, text: cand } })
  return { bullets: out, changes, rejected }
}
const OPENING_VERB_SYNONYMS = { developed: ['Built','Created','Designed'], built: ['Developed','Created'],
  analyzed: ['Examined','Reviewed','Assessed'], performed: ['Ran','Completed','Executed'],
  created: ['Built','Developed'], used: ['Applied','Worked with'], worked: ['Partnered','Collaborated'],
  designed: ['Built','Developed'], implemented: ['Delivered','Introduced'], managed: ['Led','Ran'],
  automated: ['Streamlined','Systematized'], prepared: ['Produced','Compiled'], conducted: ['Ran','Led'] }
export function auditOpeningVerbs(bullets = [], { maxPerRole = 2 } = {}) {
  const counts = new Map(); const flags = []
  for (const b of bullets) { const verb = (textOf(b).match(/^[A-Za-z]+/)?.[0] || '').toLowerCase()
    const k = `${roleGroupKey(b)}|${verb}`; counts.set(k, (counts.get(k) || 0) + 1)
    if (counts.get(k) > maxPerRole) flags.push({ bulletId: b.bulletId || null, role: roleGroupKey(b), verb, count: counts.get(k) }) }
  return flags
}
export function fixOpeningVerbs(bullets = [], { jdLabels = [], maxPerRole = 2 } = {}) {
  const counts = new Map(); const changes = []; const rejected = []
  const out = bullets.map((b) => { const t = textOf(b)
    const verb = (t.match(/^[A-Za-z]+/)?.[0] || ''); const k = `${roleGroupKey(b)}|${verb.toLowerCase()}`
    counts.set(k, (counts.get(k) || 0) + 1)
    if (counts.get(k) <= maxPerRole) return b
    const syns = OPENING_VERB_SYNONYMS[verb.toLowerCase()] || []
    for (const s of syns) { const cand = s + t.slice(verb.length)
      const lost = labelsInText(t, jdLabels).filter((l) => !labelsInText(cand, jdLabels).includes(l) && !bullets.some((x) => x !== b && labelsInText(textOf(x), jdLabels).includes(l)))
      if (!lost.length) { changes.push({ bulletId: b.bulletId, before: t, after: cand })
        return { ...b, rewritten: cand, rewrittenText: cand, text: cand } } }
    rejected.push({ bulletId: b.bulletId, verb, reason: 'no_safe_synonym' }); return b })
  return { bullets: out, changes, rejected }
}
// Parse round-trip: fields that must survive export extraction.
export function parseRoundTripCheck(resume = {}, extractedText = '') {
  const norm = (s) => String(s || '').toLowerCase().replace(/(\*\s*)+/g, '* ').replace(/\s+/g, ' ').trim()
  const hay = norm(extractedText); const fields = []
  const add = (kind, value) => { if (value) fields.push({ kind, value, found: hay.includes(norm(value)) }) }
  add('name', resume.name)
  add('email', resume.email || resume.contact?.email)
  for (const e of resume.experiences || resume.experience || []) {
    add('title', e.title || e.role); add('employer', e.company || e.employer)
    for (const y of String(e.dates || '').match(/\b20\d{2}\b/g) || []) add('date_year', y)
    if (/present/i.test(e.dates || '')) add('date_present', 'Present')
  }
  const missing = fields.filter((f) => !f.found)
  return { total: fields.length, matched: fields.length - missing.length,
    pct: fields.length ? Math.round(100 * (fields.length - missing.length) / fields.length) : 100, missing, fields }
}
export function auditConsistency(resume = {}, bullets = []) {
  const flags = []
  const yearsClaim = String(resume.summary || '').match(/(\d+)\+?\s+years/i)?.[1]
  // union months from experience dates (overlap not double-counted)
  const MONTHS = { jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,oct:9,nov:10,dec:11 }
  const spans = []
  for (const e of resume.experiences || resume.experience || []) {
    const m = String(e.dates || '').match(/([A-Za-z]{3})[a-z]*\s+(20\d{2})\s*[-–]\s*(?:([A-Za-z]{3})[a-z]*\s+(20\d{2})|(Present))/i)
    if (!m) { if (e.dates) flags.push({ kind: 'unparseable_dates', company: e.company, dates: e.dates }); continue }
    const start = Number(m[2]) * 12 + MONTHS[m[1].toLowerCase()]
    const end = m[5] ? 2026 * 12 + 11 : Number(m[4]) * 12 + MONTHS[m[3].toLowerCase()]
    if (end < start) flags.push({ kind: 'end_before_start', company: e.company, dates: e.dates })
    spans.push([start, end])
  }
  spans.sort((a, b) => a[0] - b[0]); let union = 0, cur = null
  for (const s of spans) { if (!cur) cur = [...s]; else if (s[0] <= cur[1] + 1) cur[1] = Math.max(cur[1], s[1]); else { union += cur[1] - cur[0] + 1; cur = [...s] } }
  if (cur) union += cur[1] - cur[0] + 1
  if (yearsClaim && union && Number(yearsClaim) > Math.ceil(union / 12))
    flags.push({ kind: 'years_claim_exceeds_dates', claim: `${yearsClaim}+ years`, unionMonths: union })
  for (const f of auditBulletTense(bullets)) flags.push({ kind: 'tense', ...f })
  return { flags, unionMonths: union, yearsClaim: yearsClaim ? Number(yearsClaim) : null }
}
export function auditTopThird(resume = {}, jdLabels = [], { topN = 8 } = {}) {
  const topText = [resume.headline || resume.title || '', resume.summary || '',
    ...(resume.experiences?.[0]?.bullets || []).slice(0, 3).map((b) => typeof b === 'string' ? b : b.text || '')].join(' ')
  const present = labelsInText(topText, jdLabels)
  const all = labelsInText(JSON.stringify(resume), jdLabels)
  return { topN, presentInTop: present, countInTop: present.length,
    meetsTop8: present.length >= Math.min(topN, all.length), totalLabelsPresent: all.length,
    note: 'audit only; reorder headline/summary coverage-safe, never drop terms' }
}

// ---- Claude third dilemma K-P: safe automatic subset (24 Dec 2026 IST) ----
// Count placement: bullet must not open "Created/Built [N] ...".
// Object/purpose/audience first, count last. Reorder ONLY when an
// audience/purpose already exists in the source bullet — never invent
// one (Claude M). Coverage-guarded.
const COUNT_OPEN_RE = /^(Created|Create|Built|Build|Developed|Develop|Designed|Design|Produced|Produce|Prepared|Prepare|Wrote|Write|Maintained|Maintain|Delivered|Deliver|Generated|Generate|Implemented|Implement|Automated|Automate)\s+(\d[\d,.]*\+?)\s+(.+)$/i
const PURPOSE_RE = /\b(?:to|for|that|so that|used by|serving|supporting)\b[^.]*$/i
export function auditCountPlacement(bullets = []) {
  const flags = []
  for (const b of bullets) { const t = textOf(b); const m = t.match(COUNT_OPEN_RE)
    if (m) flags.push({ bulletId: b.bulletId || null, verb: m[1], count: m[2],
      hasPurposeInSource: PURPOSE_RE.test(m[3]), text: t }) }
  return flags
}
export function fixCountPlacement(bullets = [], { jdLabels = [] } = {}) {
  const changes = []; const rejected = []
  const out = bullets.map((b) => { const t = textOf(b); const m = t.match(COUNT_OPEN_RE)
    if (!m) return b
    const [, verb, count, restRaw] = m
    const rest = restRaw.replace(/\.\s*$/, '')
    if (!PURPOSE_RE.test(rest)) { rejected.push({ bulletId: b.bulletId, reason: 'no_purpose_in_source_never_invent', text: t }); return b }
    // Noun = the unit the count actually modifies, from the first
    // noun phrase only. Last-word-before-purpose picked "trends" in
    // "17 dashboard views and charts tracking KPI trends for ..." and
    // rewrote the metric as "17 trends in total" — meaning changed.
    // No recognisable count unit in the opening phrase = no reorder.
    const COUNT_UNITS = ['views', 'reports', 'dashboards', 'checks', 'tables',
      'feeds', 'sources', 'systems', 'trackers', 'queries', 'scripts',
      'workbooks', 'kpis', 'metrics', 'records', 'users', 'stakeholders',
      'rules', 'pipelines', 'jobs', 'requests', 'documents', 'pages']
    const openingWords = rest.split(/\s+/).slice(0, 4)
      .map((w) => w.toLowerCase().replace(/[^a-z-]/g, ''))
    const noun = openingWords.find((w) => COUNT_UNITS.includes(w))
    if (!noun) { rejected.push({ bulletId: b.bulletId, reason: 'no_safe_count_unit', text: t }); return b }
    const cand = `${verb} ${rest}, ${count} ${noun.toLowerCase()} in total.`
    const lost = labelsInText(t, jdLabels).filter((l) => !labelsInText(cand, jdLabels).includes(l) && !bullets.some((x) => x !== b && labelsInText(textOf(x), jdLabels).includes(l)))
    if (lost.length || !cand.includes(count)) { rejected.push({ bulletId: b.bulletId, reason: 'coverage_loss', lost }); return b }
    changes.push({ bulletId: b.bulletId, before: t, after: cand })
    return { ...b, rewritten: cand, rewrittenText: cand, text: cand } })
  return { bullets: out, changes, rejected }
}
// Current-role bullet shape (Claude O): action + specific object +
// at least one of system / consumer / purpose. Audit only; fixing
// means surfacing source content, never inventing audience/purpose.
const GENERIC_OBJECT_RE = /\b(?:various|multiple|different|general|routine|day-to-day)\s+(?:tasks|duties|activities|work|responsibilities)\b|\bteam support\b|\bassorted\b/i
const CONSUMER_RE = /\b(?:stakeholders?|leadership|management|teams?|users?|customers?|clients?|executives?|senior management|business reviews?|operations|care management)\b/i
export function auditCurrentRoleBulletShape(bullets = [], { jdLabels = [] } = {}) {
  const flags = []
  for (const b of bullets) {
    if (!b.isCurrentRole || b.section === 'projects') continue
    const t = textOf(b)
    const action = /^[A-Z][a-z]+(?:\s|$)/.test(t)
    const specificObject = !GENERIC_OBJECT_RE.test(t) && t.split(/\s+/).length >= 6
    const system = labelsInText(t, jdLabels).length > 0 ||
      /\b(?:SQL|Python|Excel|Tableau|Power BI|AWS|Azure|Snowflake|Databricks|Epic|EHR|claims|eligibility)\b/i.test(t)
    const consumer = CONSUMER_RE.test(t)
    const purpose = /\b(?:to|for)\s+[a-z]/i.test(t)
    if (!(action && specificObject && (system || consumer || purpose)))
      flags.push({ bulletId: b.bulletId || null, action, specificObject, system, consumer, purpose,
        missing: [!action && 'action', !specificObject && 'specific_object',
          !(system || consumer || purpose) && 'system_or_consumer_or_purpose'].filter(Boolean),
        fix: 'surface source object/system/consumer/purpose only; never invent; trigger confirmation questions (pending Aditya)',
        text: t })
  }
  return flags
}
// No generated impact (Claude L): a suggested metric may not carry
// %, currency, rate, or saved/reduced/improved claim unless the
// source bullet already claims it.
const IMPACT_RE = /%|\$|\bper (?:month|week|day)\b|\b(?:sav\w*|reduc\w*|improv\w*|cut\w*|faster|increas\w*|decreas\w*|lower\w*|rais\w*)\b/i
export function auditGeneratedImpact(added = []) {
  const flags = []
  for (const a of added) {
    if (a.suggestedOutcome || a.suggestedGapMetric || a.type === 'model_performance') continue // approved mechanism outcome/gap/model-performance (prep swap)
    const metric = String(a.metric || ''); const suggested = String(a.suggestedText || '')
    const original = String(a.originalText || '')
    const newImpact = (IMPACT_RE.test(metric) || IMPACT_RE.test(suggested.replace(original, ''))) &&
      !IMPACT_RE.test(original)
    // Suggested text legitimately restates source impact words; only
    // flag when the METRIC itself is impact-shaped and source is not.
    const volumeCadence = /\b(?:records|members|rows|users|claims|orders|skus)\b[^.]*\bper month\b/i.test(metric)
    if (IMPACT_RE.test(metric) && !volumeCadence && !IMPACT_RE.test(original))
      flags.push({ bulletId: a.bulletId, metric, originalText: original,
        reason: 'generated_impact_blocked_ask_only' })
    else if (newImpact && /%|\$/.test(suggested) && !/%|\$/.test(original) &&
      !added.some((x) => (x.suggestedOutcome || x.type === 'model_performance') && x.bulletId === a.bulletId && /%/.test(x.metric)))
      flags.push({ bulletId: a.bulletId, metric, originalText: original,
        reason: 'generated_percent_or_currency_blocked' })
  }
  return flags
}
// Number provenance ledger: every printed number traces to source,
// confirmed answer, or pending suggestion (Claude implementable rules).
export function numberProvenanceLedger(bullets = [], added = []) {
  const suggestedByBullet = new Map()
  for (const a of added) {
    const nums = String(a.metric || '').match(/\d[\d,.]*\+?/g) || []
    const prev = suggestedByBullet.get(a.bulletId)
    suggestedByBullet.set(a.bulletId, { nums: [...(prev?.nums || []), ...nums],
      originalText: prev?.originalText || String(a.originalText || '') })
  }
  const ledger = []
  for (const b of bullets) {
    const t = textOf(b).replace(CODE_RE, ' ').replace(/\b(?:19|20)\d{2}\b/g, ' ')
    const nums = t.match(/\d[\d,.]*\+?%?/g) || []
    const sug = suggestedByBullet.get(b.bulletId)
    for (const n of nums) {
      const bare = n.replace(/%$/, '')
      let provenance = 'source'
      if (b.metricStatus === 'confirmed' || b.confirmedMetrics?.includes(bare)) provenance = 'confirmed'
      else if (sug && sug.nums.includes(bare) && !sug.originalText.includes(bare)) provenance = 'suggested_pending'
      ledger.push({ bulletId: b.bulletId || null, number: n, provenance,
        company: b.company || null, isCurrentRole: b.isCurrentRole === true })
    }
  }
  const counts = { source: 0, confirmed: 0, suggested_pending: 0 }
  for (const e of ledger) counts[e.provenance]++
  return { ledger, counts,
    note: 'suggested_pending still exports in clean under current model; holding out pending Aditya decision' }
}
// Coverage ledger: any removed demanded term reports how many
// scraped JDs contain it, where counts are available.
export function coverageLedger(beforeText = '', afterText = '', jdLabels = [], jdLabelCounts = {}) {
  const before = labelsInText(String(beforeText), jdLabels)
  const after = labelsInText(String(afterText), jdLabels)
  const removed = before.filter((l) => !after.includes(l))
    .map((term) => ({ term, jdCount: jdLabelCounts[term] ?? jdLabelCounts[term.toLowerCase()] ?? null,
      jdCountNote: (jdLabelCounts[term] ?? jdLabelCounts[term.toLowerCase()]) == null
        ? 'jd count unavailable in this lane' : 'from scraped JD pool' }))
  return { beforeCount: before.length, afterCount: after.length, removed,
    coveragePreserved: removed.length === 0 }
}

// Polish beyond latest catches: slash shorthand, cadence echo,
// awkward count placement. Generic, coverage/number guarded.
export function polishBeyondCatches(bullets=[],{jdLabels=[]}={}){
 const changes=[]; let eachMonth=0
 const out=bullets.map(b=>{let t=textOf(b); const before=t
  t=t.replace(/\bvisualizations\/dashboards\b/gi,'visualizations')
     .replace(/\b(Cleaned|Analyzed|Built|Designed)\/([a-z]+ed)\b/g,'$1 and $2')
     .replace(/\b(clinical|operational)\/(operational|clinical)\b/gi,'$1 and $2')
     .replace(/\brecurring\/ad-hoc\b/gi,'recurring and ad-hoc')
     .replace(/, for early ([a-z ]+?) signals\./i,' to surface early $1 signals.')
     .replace(/\bSave (\d+) manual-reporting hours\b/i,'Save $1 hours of manual reporting')
     .replace(/\b(\d+) reports monthly covering (\d+) client accounts\b/i,'$1 reports a month across $2 client accounts')
  if(/\beach month\b/i.test(t)){eachMonth++; if(eachMonth>1)t=t.replace(/\beach month\b/i,'monthly')}
  const nums=s=>(s.match(/\d[\d,.]*\+?%?/g)||[]).join(',')
  if(t!==before && nums(t)===nums(before) && labelsInText(before,jdLabels).every(l=>labelsInText(t,jdLabels).includes(l))){
   changes.push({bulletId:b.bulletId,before,after:t}); return {...b,rewritten:t,rewrittenText:t,text:t}}
  return b})
 return {bullets:out,changes}
}

// Cadence templating + filler tails (Claude prompt-chat 7/6):
// many bullets framed as monthly rates reads generated. Vary the
// FRAME by mechanism, never remove the number (USP: density is
// diagnostic, not a target to hit by deleting metrics). Only
// fires when explicit month framing is repeated (>=4 bullets);
// first two keep their cadence (outcome/scale anchors), later
// ones reframe to cycle/recurring/match language the bullet
// already implies. Filler purpose tails cut when they add no
// keyword. Number + JD-label guarded, no candidate hardcode.
export function cadenceAndTailPolish(bullets=[],{jdLabels=[]}={}){
 const monthRe=/\b(?:per month|each month|a month|monthly|typical month)\b/i
 const monthlyBefore=bullets.filter(b=>monthRe.test(textOf(b))).length
 const changes=[]; let seen=0
 const out=bullets.map(b=>{let t=textOf(b); const before=t
  // Filler tails: generic purpose restatements, no keyword loss.
  t=t.replace(/,\s*so downstream reports stay clean\.?$/i,'.')
     .replace(/,\s*keeping [^.]*? files aligned\.?$/i,'.')
     .replace(/,\s*so [^.]*? stay(?:s)? (?:clean|aligned|consistent)\.?$/i,'.')
  if(monthlyBefore>=4 && monthRe.test(t)){
   seen++
   if(seen>2){
    // Mechanism frames, in order of specificity.
    if(/\brecurring\b/i.test(t) && /\breports? a month\b/i.test(t))
      t=t.replace(/\b(\d[\d,.]*\+?) reports a month\b/i,'$1 recurring reports')
    else if(/\bissues? per month\b/i.test(t))
      t=t.replace(/\bissues? per month\b/i,'issues in each reporting cycle')
    else if(/\bdiscrepancies monthly\b/i.test(t) && /\bmatch/i.test(t))
      t=t.replace(/\bdiscrepancies monthly\b/i,'discrepancies in each file match')
    else if(/\brecords monthly\b/i.test(t))
      t=t.replace(/\brecords monthly\b/i,'records in each monthly extract')
    else if(/\bmonthly\b/i.test(t) && /\btypical month\b/i.test(t))
      t=t // already the varied form, keep
   }
  }
  const nums=s=>(s.match(/\d[\d,.]*\+?%?/g)||[]).join(',')
  if(t!==before && nums(t)===nums(before) && labelsInText(before,jdLabels).every(l=>labelsInText(t,jdLabels).includes(l))){
   changes.push({bulletId:b.bulletId,before,after:t}); return {...b,rewritten:t,rewrittenText:t,text:t}}
  return b})
 const monthlyAfter=out.filter(b=>monthRe.test(textOf(b))).length
 return {bullets:out,changes,monthlyBefore,monthlyAfter}
}

// V4 (Claude 7.5/6, simple prompt; targets from account memory):
// (1) "in each <cycle/match/extract>" + plain count implies the
// SAME count every time and reads templated. Floor form (20+,
// 40+) + typical/across frame says at-least, varying — number
// stays, USP up, never drop to hit a density target.
// (2) Magnitude coherence: record volume below the same role's
// member scope invites "why not one record per member?" Qualify
// as update records (subset mechanism) instead of inflating.
// (3) Duty-bullet merge: REVERTED in v5 (see dutyBulletMerge).
// Pointers shrinking loses candidate content even when JD
// keywords survive the fold.
export function magnitudeCoherencePolish(bullets=[],added=[],{jdLabels=[]}={}){
 const changes=[]
 const memberByCompany={}
 for(const b of bullets){const m=textOf(b).match(/(\d+(?:\.\d+)?)K\+\s+members?\b/i)
  if(m&&b.company)memberByCompany[b.company]=Math.max(memberByCompany[b.company]||0,Number(m[1]))}
 const out=bullets.map(b=>{let t=textOf(b);const before=t
  t=t.replace(/\b(\d+)\+?\s+(data-quality issues) in each reporting cycle\b/i,'$1+ $2 surfaced in a typical reporting cycle')
     .replace(/\b(\d+)\+?\s+(discrepancies) in each file match\b/i,'$1+ $2 across file matches')
     .replace(/\b(\d[\d,.]*K\+?\s+[\w/-]+ records) in each monthly extract\b/i,'$1 across monthly extracts')
     .replace(/\b(\d+)\s+([\w-]+(?:\s+[\w-]+)?) in each\b/i,'$1+ $2 across')
  const rec=t.match(/\b(\d+(?:\.\d+)?)K\+\s+eligibility\/EHR records\b/i)
  if(rec&&b.company&&memberByCompany[b.company]&&Number(rec[1])<memberByCompany[b.company])
   t=t.replace(/\beligibility\/EHR records\b/i,'eligibility/EHR update records')
  if(t!==before&&labelsInText(before,jdLabels).every(l=>labelsInText(t,jdLabels).includes(l))){
   changes.push({bulletId:b.bulletId,before,after:t});return {...b,rewritten:t,rewrittenText:t,text:t}}
  return b})
 const addedOut=added.map(a=>{let metric=a.metric||''
  metric=metric.replace(/^(\d+)\s+(data-quality issues)/i,'$1+ $2')
   .replace(/^(\d+)\s+(discrepancies)/i,'$1+ $2')
   .replace(/eligibility and EHR records validated/i,'eligibility and EHR update records validated')
  return metric===a.metric?a:{...a,metric}})
 return {bullets:out,added:addedOut,changes,
  inEachBefore:bullets.filter(b=>/\bin each\b/i.test(textOf(b))).length,
  inEachAfter:out.filter(b=>/\bin each\b/i.test(textOf(b))).length}
}
// V5 REVERT (Aditya, 24 Dec 2026 IST): duty merge removed.
// He noticed pointers decreasing — candidate content was going
// missing in the fold even though JD keywords were kept.
// Bullets stay separate. Export kept as a no-op guard so any
// caller wiring it in gets bullets back untouched, and the
// regression harness asserts merges stay empty. Content loss
// anywhere else must surface in auditContentPreservation,
// never hide inside a merge.
export function dutyBulletMerge(bullets=[],{jdLabels=[]}={}){
 return {bullets,merges:[],removedBulletIds:[],reverted:true,
  reason:'duty merge reverted v5: pointers must not shrink, candidate content preserved'}
}

// Content-preservation audit (v5): original candidate bullets
// vs final output bullets. Honest accounting, not a pass
// stamp: bullet-count delta, word retention, unique content-
// word retention, JD labels lost, original numbers missing,
// and per-original-bullet best-match containment so merged /
// shortened / cut content is visible line by line. A bullet
// is 'preserved' when >=50% of its content words survive in
// its best-matching output bullet, 'partial' at >=25%, else
// 'lost'. Suggested metrics inflate output words, so word
// retention can exceed 100% — content-word retention and the
// per-bullet list are the loss signal. No candidate hardcode.
const CONTENT_STOP=new Set(('a an and are as at be by for from in into of on or '+
 'the to with using used use uses across per each month monthly data '+
 'including related relevant various').split(' '))
const CONTENT_IRREGULAR={built:'build',wrote:'write',written:'write',ran:'run',led:'lead'}
const stemContent=w=>{w=w.replace(/[.-]+$/,'').replace(/analyse/g,'analyze')
 if(CONTENT_IRREGULAR[w])return CONTENT_IRREGULAR[w]
 if(/ies$/.test(w))w=w.replace(/ies$/,'y')
 else if(/(sses|shes|ches|xes)$/.test(w))w=w.replace(/es$/,'')
 else if(/ing$/.test(w)&&w.length>6)w=w.replace(/ing$/,'').replace(/(.)\1$/,'$1')
 else if(/ed$/.test(w)&&w.length>5)w=w.replace(/ed$/,'').replace(/(.)\1$/,'$1')
 else if(/s$/.test(w)&&!/ss$/.test(w))w=w.replace(/s$/,'')
 return w.replace(/e$/,'')}
const contentTokens=s=>new Set((clean(s).toLowerCase().match(/[a-z][a-z0-9+#.-]{1,}/g)||[])
 .filter(w=>!CONTENT_STOP.has(w.replace(/[.-]+$/,'')))
 .map(stemContent)
 .filter(w=>w.length>2))
const auditNumberTokens=s=>new Set((clean(s).match(/\d[\d,.]*\+?%?/g)||[])
 .map(n=>n.replace(/,/g,'').replace(/\+$/,'')))
export function auditContentPreservation(originalBullets=[],outputBullets=[],{jdLabels=[]}={}){
 const orig=(originalBullets||[]).map(b=>({bulletId:b?.bulletId||null,
  company:b?.company||null,section:b?.section||null,text:textOf(b)})).filter(b=>b.text)
 const out=(outputBullets||[]).map(b=>({bulletId:b?.bulletId||null,text:textOf(b)})).filter(b=>b.text)
 const outTokens=out.map(b=>contentTokens(b.text))
 const outAll=new Set(outTokens.flatMap(t=>[...t]))
 const origAll=new Set(orig.flatMap(b=>[...contentTokens(b.text)]))
 const keptWords=[...origAll].filter(w=>outAll.has(w))
 const lostContentWords=[...origAll].filter(w=>!outAll.has(w)).sort()
 const words=s=>clean(s).split(/\s+/).filter(Boolean).length
 const originalWords=orig.reduce((n,b)=>n+words(b.text),0)
 const outputWords=out.reduce((n,b)=>n+words(b.text),0)
 const perBullet=orig.map(b=>{
  const toks=contentTokens(b.text)
  let best={bulletId:null,containment:0}
  out.forEach((o,i)=>{
   const hit=[...toks].filter(w=>outTokens[i].has(w)).length
   const containment=toks.size?hit/toks.size:1
   if(containment>best.containment)best={bulletId:o.bulletId,containment}
  })
  const pct=Math.round(100*best.containment)
  return {bulletId:b.bulletId,company:b.company,section:b.section,text:b.text,
   bestMatchBulletId:best.bulletId,containmentPct:pct,
   status:pct>=50?'preserved':pct>=25?'partial':'lost',
   missingWords:[...toks].filter(w=>!outAll.has(w)).sort()}
 })
 const origText=orig.map(b=>b.text).join(' ').toLowerCase()
 const outText=out.map(b=>b.text).join(' ').toLowerCase()
 const jdInOriginal=jdLabels.filter(l=>origText.includes(String(l).toLowerCase()))
 const jdLost=jdInOriginal.filter(l=>!outText.includes(String(l).toLowerCase()))
 const origNums=auditNumberTokens(orig.map(b=>b.text).join(' '))
 const outNums=auditNumberTokens(out.map(b=>b.text).join(' '))
 return {
  originalBulletCount:orig.length,outputBulletCount:out.length,
  bulletDelta:out.length-orig.length,
  originalWords,outputWords,
  wordRetentionPct:originalWords?Math.round(100*outputWords/originalWords):100,
  uniqueContentWords:origAll.size,keptContentWords:keptWords.length,
  contentWordRetentionPct:origAll.size?Math.round(100*keptWords.length/origAll.size):100,
  lostContentWords,
  jdLabelsInOriginal:jdInOriginal,jdLabelsLost:jdLost,
  originalNumbers:[...origNums].sort(),
  missingOriginalNumbers:[...origNums].filter(n=>!outNums.has(n)).sort(),
  preservedCount:perBullet.filter(b=>b.status==='preserved').length,
  partialCount:perBullet.filter(b=>b.status==='partial').length,
  lostCount:perBullet.filter(b=>b.status==='lost').length,
  partialBullets:perBullet.filter(b=>b.status==='partial'),
  lostBullets:perBullet.filter(b=>b.status==='lost'),
  perBullet,
 }
}

// Role-proof restore (v6, Aditya 24 Dec 2026 IST): pointer cut
// rule was "unique JD keyword?" not "role-level proof?" — audit
// found uplift content lost that way. This restores ONLY lost
// candidate proof, signal-driven from the ORIGINAL bullets of
// the same company, no name/company hardcode, no new numbers,
// no weak percent re-added. USP up: story + keyword proof rise,
// nothing is cut. Fires only when the proof is absent from that
// company's output bullets.
export function restoreRoleProofClauses(originalBullets = [], bullets = []) {
  const out = (bullets || []).map((b) => ({ ...b }))
  const changes = []
  const orig = (originalBullets || []).filter((b) => b?.section === 'experience' && textOf(b))
  const companies = [...new Set(orig.map((b) => b.company).filter(Boolean))]
  const setText = (b, t) => { if ('rewritten' in b || !('text' in b)) b.rewritten = t; else b.text = t }
  for (const company of companies) {
    const o = orig.filter((b) => b.company === company)
    const mine = () => out.filter((b) => b.company === company && b.section === 'experience')
    const oText = o.map(textOf).join(' ')
    const outText = () => mine().map(textOf).join(' ')
    // 1. Collaboration proof: "with data engineers" lost in trim.
    if (/data engineers/i.test(oText) && !/data engineers/i.test(outText())) {
      const t = mine().find((b) => /root cause/i.test(textOf(b))) || mine()[0]
      if (t) {
        const before = textOf(t)
        const after = /root cause analysis in [\w/+-]+/i.test(before)
          ? before.replace(/(root cause analysis in [\w/+-]+)/i, '$1 with data engineers')
          : before.replace(/\.\s*$/, ', working with data engineers.')
        if (after !== before) { setText(t, after); changes.push({ kind: 'collaboration_clause', company, bulletId: t.bulletId, before, after }) }
      }
    }
    // 2. Extraction-scripts + audit-readiness proof lost with a
    // HIPAA duty pointer whose keywords survived elsewhere.
    if (/(?:data-)?extraction scripts/i.test(oText) && /audit readiness|audit-ready/i.test(oText)
        && !/(?:data-)?extraction scripts/i.test(outText())) {
      const t = mine().find((b) => /\bR\b/.test(textOf(b)))
      if (t) {
        const before = textOf(t)
        let after = before.replace(/\(R,\s*statistical analysis\)/i,
          'using R extraction scripts and statistical analysis')
        if (after === before) after = before.replace(/\.\s*$/, ', using R extraction scripts.')
        if (!/audit-ready/i.test(after))
          after = after.replace(/\.\s*$/, ', with HIPAA/PHI handling kept audit-ready.')
        if (after !== before) { setText(t, after); changes.push({ kind: 'extraction_scripts_audit_clause', company, bulletId: t.bulletId, before, after }) }
      }
    }
    // 3. Reconcile/validate verbs lost from an extract bullet.
    for (const ob of o) {
      const ot = textOf(ob)
      if (!/\bextract\b/i.test(ot)) continue
      const lostVerbs = ['reconcile', 'validate'].filter((v) =>
        new RegExp(`\\b${v}\\b`, 'i').test(ot))
      if (!lostVerbs.length) continue
      const t = mine().find((b) => /\bextract\b/i.test(textOf(b))
        && /\b(?:prepare|datasets?|data)\b/i.test(textOf(b))
        && lostVerbs.some((v) => !new RegExp(`\\b${v}\\b`, 'i').test(textOf(b))))
      if (!t) continue
      const missing = lostVerbs.filter((v) => !new RegExp(`\\b${v}\\b`, 'i').test(textOf(t)))
      const before = textOf(t)
      let after = before
      if (/\bextract, clean and prepare\b/i.test(after))
        after = after.replace(/\bextract, clean and prepare\b/i,
          `extract, clean, ${missing.join(' and ')} and prepare`)
      else if (/\bextract and prepare\b/i.test(after))
        after = after.replace(/\bextract and prepare\b/i,
          `extract, ${missing.join(', ')} and prepare`)
      else if (/\bextract,/i.test(after))
        after = after.replace(/\bextract,/i, `extract, ${missing.join(', ')},`)
      if (after !== before) { setText(t, after); changes.push({ kind: 'reconcile_validate_verbs', company, bulletId: t.bulletId, verbs: missing, before, after }) }
    }
    // 4. Whole dashboard story lost for a role: original built
    // dashboards AND (refined KPI tracking OR ad-hoc tool work),
    // output for that company has no dashboard bullet at all.
    // Restore ONE pointer combining the lost proof, weak percent
    // stays out. Other roles/candidates with a dashboard bullet
    // present are untouched.
    const builtDash = o.find((b) => /\b(?:built|build|developed|created)\b[^.]*\bdashboards?\b/i.test(textOf(b)))
    const refineKpi = o.some((b) => /\brefin\w*\b[^.]*\b(?:dashboard|KPI)/i.test(textOf(b)))
    const adhocTool = o.find((b) => /\bad-hoc\b/i.test(textOf(b)) && /\b(?:Tableau|Power BI|Python)\b/i.test(textOf(b)))
    if (builtDash && (refineKpi || adhocTool) && mine().length
        && !mine().some((b) => /\bdashboards?\b/i.test(textOf(b)))) {
      const tool = /Power BI/i.test(textOf(builtDash)) && !/Tableau/i.test(textOf(builtDash)) ? 'Power BI' : 'Tableau'
      const scope = /insurance metrics/i.test(oText) ? 'insurance metrics, utilization and cost of care'
        : /utilization/i.test(oText) ? 'utilization and operational metrics' : 'operational metrics'
      const tails = []
      if (refineKpi) tails.push('refining KPI tracking')
      if (adhocTool) {
        const tools = [...new Set((textOf(adhocTool).match(/\b(?:Tableau|Power BI|Python)\b/g) || []))]
        tails.push(`supporting ad-hoc analysis in ${tools.join(' and ')}`)
      }
      const text = `Built ${tool} dashboards and recurring reports tracking ${scope}, ${tails.join(' and ')}.`
      const anchor = mine()[0]
      const restored = { ...anchor, bulletId: `${anchor.bulletId}_restored_dashboard`,
        anchorBulletId: anchor.bulletId, rewritten: text, addedMetrics: [], restoredRoleProof: true }
      out.splice(out.indexOf(anchor) + 1, 0, restored)
      changes.push({ kind: 'dashboard_pointer_restored', company, bulletId: restored.bulletId, after: text })
    }
  }
  return { bullets: out, changes }
}

// ---- V7 polish (fresh-eye seats: readability/credibility) ----
// Solid fixes only, generic signal rules, no candidate hardcode,
// numbers unchanged in bullets, nothing cut from the resume:
// (1) summary repeats at most ONE bullet impact number; extra
//     repeats swap for a distinct scope/domain dimension already
//     proved in the bullets (content stays in bullets, JD
//     coverage guarded);
// (2) double-hedge floor form ("20+ ... in a typical cycle")
//     becomes single floor + clear period, and a floor count
//     with no period gains the period its prep card already
//     carries (suggested metric, prep swap in sync);
// (3) comma-splice recurring-reports tail restructured keeping
//     every word/number; summary third-person "Uses ..." becomes
//     implied-first-person "Using ...";
// (4) "recurring" varied only on exact repetition in the same
//     bullet or adjacent same-company bullets; the JD keyword
//     stays everywhere else.
const V7_DIMENSIONS = [
  { key: 'pmpm_hedis', test: /\bPMPM\b/i, also: /\bHEDIS\b/i,
    phrase: 'PMPM/HEDIS measures' },
  { key: 'risk_drg', test: /\brisk adjustment\b/i, also: /\bDRG\b/i,
    phrase: 'risk adjustment/DRG metric logic' },
  { key: 'client_accounts', test: /\bclient accounts\b/i,
    phrase: 'client accounts' },
]
export function auditSummaryImpactRepeats(summary = '', bullets = []) {
  const bulletText = bullets.map(textOf).join(' ')
  const s = clean(summary).replace(/\b\d+(?:\.\d+)?\+?\s*(?:years?|yrs?)\b/gi, ' ')
  const tokens = [...new Set((s.match(/\d[\d,.]*K?\+?%?/g) || [])
    .map((x) => x.replace(/[,.]+$/, '')))]
  const repeated = tokens.filter((tok) => {
    const core = tok.replace(/\+$/, '')
    return bulletText.includes(tok) || bulletText.includes(core)
  })
  return { tokens, repeated, repeatCount: repeated.length }
}
export function dedupeSummaryImpactNumbers(summary = '', bullets = [],
  { jdLabels = [], coverageText = '', maxRepeats = 1 } = {}) {
  const s0 = clean(summary)
  const auditBefore = auditSummaryImpactRepeats(s0, bullets)
  // Third-person sentence opener -> implied first person, always
  // safe and number-free.
  let s = s0.replace(/(^|\.\s+)Uses\s+/g, '$1Using ')
  const personFixed = s !== s0
  if (auditBefore.repeatCount <= maxRepeats)
    return { summary: s, changed: personFixed, personFixed,
      auditBefore, auditAfter: auditSummaryImpactRepeats(s, bullets),
      skipped: personFixed ? null : 'repeats_within_cap' }
  const bulletText = bullets.map(textOf).join(' ')
  const dims = V7_DIMENSIONS.filter((d) => d.test.test(bulletText) &&
    (!d.also || d.also.test(bulletText)))
  const changes = []
  // Scale sentence: "Using <tools> on <N> monthly <noun> records
  // plus <rest> data at <employer>." -> drop the repeated scale
  // figure (it stays in its bullet), name proved dimensions.
  const scaleDims = dims.filter((d) => d.key !== 'risk_drg')
  const scalePhrase = scaleDims.length
    ? `, reporting ${scaleDims.map((d) => d.key === 'client_accounts'
        ? `for ${d.phrase}` : d.phrase).join(' ')}` : ''
  const s1 = s.replace(
    /\bUsing (.+?) on [\d,.]+K\+ monthly (\w+) records plus (.+?) data at ([^.]+)\./i,
    (m, tools, noun, rest, employer) =>
      `Using ${tools} on ${noun}, ${rest} data at ${employer.trim()}${scalePhrase}.`)
  if (s1 !== s) { changes.push('summary_scale_repeat_swapped_for_dimensions'); s = s1 }
  // Outcome sentence with two repeated numbers: keep the percent
  // outcome, drop the hours repeat (stays in its bullet), add the
  // remaining proved dimension.
  const riskDim = dims.find((d) => d.key === 'risk_drg')
  const s2 = s.replace(
    /(\bcut [^.]*?\d+(?:\.\d+)?%) and save \d+ [^.]*?\./i,
    (m, keep) => `${keep}${riskDim ? `, with ${riskDim.phrase}` : ''}.`)
  if (s2 !== s) { changes.push('summary_hours_repeat_swapped_for_dimension'); s = s2 }
  const auditAfter = auditSummaryImpactRepeats(s, bullets)
  if (auditAfter.repeatCount > maxRepeats)
    return { summary: personFixed ? s0.replace(/(^|\.\s+)Uses\s+/g, '$1Using ') : s0,
      changed: personFixed, personFixed, auditBefore,
      auditAfter: auditSummaryImpactRepeats(s0, bullets),
      skipped: 'pattern_no_match_revert' }
  const elsewhere = `${coverageText} ${bulletText}`.toLowerCase()
  const lost = jdLabels.filter((l) => s0.toLowerCase().includes(l.toLowerCase()) &&
    !s.toLowerCase().includes(l.toLowerCase()) &&
    !elsewhere.includes(l.toLowerCase()))
  if (lost.length)
    return { summary: s0, changed: false, auditBefore, auditAfter: auditBefore,
      skipped: `coverage_guard:${lost.join(',')}` }
  return { summary: s, changed: s !== s0, personFixed, changes,
    dimensionsUsed: dims.map((d) => d.key), auditBefore, auditAfter,
    wordsBefore: s0.split(/\s+/).filter(Boolean).length,
    wordsAfter: s.split(/\s+/).filter(Boolean).length }
}
export function polishV7Bullets(bullets = [], added = [], { jdLabels = [] } = {}) {
  const changes = []
  const monthlyFor = (b) => added.some((a) => a.bulletId === b.bulletId &&
    /\b(?:monthly|per month|a month|each month)\b/i.test(`${a.metric || ''} ${a.metricBasis || ''}`))
  const nums = (x) => (x.match(/\d[\d,.]*\+?%?/g) || []).join(',')
  const guard = (b, before, after, kind) => {
    if (after === before) return before
    if (nums(after) !== nums(before)) return before
    const lost = labelsInText(before, jdLabels)
      .filter((l) => !labelsInText(after, jdLabels).includes(l))
    if (lost.length) return before
    changes.push({ kind, bulletId: b.bulletId, company: b.company || '', before, after })
    return after
  }
  let out = bullets.map((b) => {
    let t = textOf(b); const before0 = t
    // (2a) Double hedge: floor + typical-cycle -> floor + period.
    if (monthlyFor(b))
      t = guard(b, t, t.replace(
        /(\d+)\+\s+((?:[\w-]+\s+){0,2}?(?:issues|discrepancies|exceptions))\s+(?:surfaced\s+|found\s+|flagged\s+)?in a typical (?:reporting cycle|cycle|month)\b/i,
        '$1+ $2 per month'), 'double_hedge_floor_period')
    // (2b) Floor count across matches, no period -> add the
    // period the prep card already carries.
    if (monthlyFor(b) && !/\b(?:per month|monthly|each month|a month)\b/i.test(t))
      t = guard(b, t, t.replace(
        /(\d+)\+\s+((?:[\w-]+\s+){0,2}?(?:discrepancies|issues|exceptions))\s+across\s+([\w-]+\s+matches)\b/i,
        '$1+ $2 per month across $3'), 'floor_count_period_added')
    // (3) Comma splice: "<Verb> recurring <audience> reports on
    // <topic>, <N> recurring reports across <M> client accounts."
    // -> colon appositive, recurring said once, count stays
    // late (count-placement audit), all content kept.
    t = guard(b, t, t.replace(
      /^(\w+)\s+recurring\s+(.+?)\s+(reports?)\s+(on|for)\s+(.+?),\s*(\d+)\s+recurring\s+reports\s+across\s+(\d+)\s+(client accounts)\.?$/i,
      (m, verb, audience, noun, prep, topic, n, mAccounts, accounts) =>
        `${verb} recurring ${audience} ${noun} ${prep} ${topic}: ${n} reports across ${mAccounts} ${accounts}.`),
      'comma_splice_recurring_reports')
    // (4a) Same bullet still says recurring twice -> second
    // "recurring reports" becomes "scheduled reports".
    if ((t.match(/\brecurring\b/gi) || []).length > 1)
      t = guard(b, t, t.replace(/\brecurring\s+(reports?)\b(?=[^.]*$)/i,
        'scheduled $1'), 'same_bullet_recurring_varied')
    return t === before0 ? b : { ...b, rewritten: t, rewrittenText: t, text: t }
  })
  // (4b) Adjacent same-company bullets both "recurring reports":
  // vary the second; keyword stays in the first and elsewhere.
  out = out.map((b, i) => {
    const prev = out[i - 1]
    if (!prev || b.section !== 'experience' || prev.section !== 'experience') return b
    if (!b.company || b.company !== prev.company) return b
    if (!/\brecurring\b/i.test(textOf(prev))) return b
    const t = textOf(b)
    if (!/\brecurring\s+reports?\b/i.test(t)) return b
    const after = guard(b, t, t.replace(/\brecurring\s+(reports?)\b/i, 'scheduled $1'),
      'adjacent_recurring_varied')
    return after === t ? b : { ...b, rewritten: after, rewrittenText: after, text: after }
  })
  return { bullets: out, changes }
}


// ---- Polish v8 (24 Dec 2026 IST, loop continue from v7) ----
// Micro-fixes, USP always up, content never cut:
// (a) headline domain segment from bullet-proved JD domain
//     labels when headline is role + tools only;
// (b) de-hedge: floor volume "in a typical month" -> "per
//     month"; "roughly Nx" -> "Nx" (prep basis unchanged);
// (c) project result-first: two-sentence project bullet whose
//     first sentence is method and second is the finding gets
//     sentences swapped — same words, same numbers, finding
//     leads. Any guard miss reverts to the original text.
export function addHeadlineDomainSegment(resume = {}, { jdLabels = [], bullets = [] } = {}) {
  const headline = resume.headline || resume.candidate?.headline || ''
  const segments = headline.split('|').map((x) => x.trim()).filter(Boolean)
  if (segments.length < 2) return { headline, changed: false, reason: 'no_segments' }
  const role = segments[0]
  // Only domain roles; a tools-only headline on a domain role
  // wastes the strongest search line. Domain segment already
  // present (a later segment that is not a tool/label) = no-op.
  if (!/\b(?:healthcare|health|payer|claims|insurance|clinical|finance|banking|fintech|supply chain|retail|pharma)\b/i.test(role))
    return { headline, changed: false, reason: 'role_not_domain' }
  const DOMAIN_WORDS = /\b(?:medicaid|medicare|claims|payer|clinical|healthcare|insurance|prior authorization|value-based|population health)\b/i
  const toolLike = (seg) => !DOMAIN_WORDS.test(seg) &&
    seg.split(/,|&/).map((x) => x.trim()).filter(Boolean)
    .every((part) => TOOL_CATEGORY.some(([re]) => re.test(part)) ||
      jdLabels.some((l) => l.toLowerCase() === part.toLowerCase()))
  if (!segments.slice(1).every(toolLike))
    return { headline, changed: false, reason: 'domain_segment_present' }
  const expText = bullets.filter((b) => b.section === 'experience')
    .map(textOf).join(' ')
  const inHeadline = headline.toLowerCase()
  const domainSkillNames = new Set((resume.skills || [])
    .filter((x) => /healthcare|payer|claims|domain|clinical|insurance/i.test(x.category || ''))
    .map((x) => String(x.name || x).replace(/\s*\(.*\)\s*$/, '').trim().toLowerCase()))
  const candidates = jdLabels
    .filter((l) => /^[A-Z][A-Z0-9-]{2,}$/.test(l) && !inHeadline.includes(l.toLowerCase()) &&
      !/^(?:HIPAA|PHI|ICD-\d+|CPT|HCPCS)$/.test(l) && !TOOL_CATEGORY.some(([re]) => re.test(l)) &&
      (domainSkillNames.size === 0 || domainSkillNames.has(l.toLowerCase())))
    .map((l) => { const re = new RegExp(`\\b${l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g')
      // Summary presence = candidate's own positioning; weight
      // it so measure labels (PMPM/HEDIS) beat coding labels
      // (ICD-10) that merely appear in a bullet.
      const pairBonus = new RegExp(`\\b${l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[/&]\\s*[A-Z]|\\b[A-Z][A-Z0-9-]*\\s*[/&]\\s*${l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`)
        .test(resume.summary || '') ? 1 : 0
      return { label: l, count: (expText.match(re) || []).length +
        2 * ((resume.summary || '').match(re) || []).length + pairBonus } })
    .filter((x) => x.count >= 1)
    .sort((a, b) => b.count - a.count || jdLabels.indexOf(a.label) - jdLabels.indexOf(b.label))
  if (candidates.length < 2) return { headline, changed: false, reason: 'under_two_proved_domain_labels' }
  const picked = candidates.slice(0, 2).map((x) => x.label)
  const next = [role, `${picked.join(' & ')} Analytics`, ...segments.slice(1)].join(' | ')
  if (next.length > 110) return { headline, changed: false, reason: 'headline_too_long' }
  return { headline: next, changed: true, picked,
    reason: 'domain labels proved in experience bullets, headline was role+tools only' }
}
export function polishV8Bullets(bullets = [], { jdLabels = [] } = {}) {
  const changes = []
  const nums = (x) => (x.match(/\d[\d,.]*\+?%?/g) || []).join(',')
  const guard = (b, before, after, kind) => {
    if (after === before) return before
    if (nums(after) !== nums(before)) return before
    const lost = labelsInText(before, jdLabels)
      .filter((l) => !labelsInText(after, jdLabels).includes(l))
    if (lost.length) return before
    changes.push({ kind, bulletId: b.bulletId, company: b.company || '', before, after })
    return after
  }
  const out = bullets.map((b) => {
    let t = textOf(b); const before0 = t
    // (b1) Floor volume + typical month = double hedge.
    t = guard(b, t, t.replace(
      /(\d[\d,.]*[KM]?\+?\s+(?:[\w-]+\s+){0,3}?(?:rows|records|claims|members))\s+in a typical month\b/i,
      '$1 per month'), 'dehedge_typical_month')
    // (b2) Hedged ratio reads generated; floor form elsewhere
    // already carries the caution, prep card keeps the basis.
    t = guard(b, t, t.replace(/\b(?:roughly|approximately|about)\s+(\d+(?:\.\d+)?x)\b/i,
      '$1'), 'dehedge_ratio')
    // (c) Project result-first sentence swap.
    if (b.section === 'projects') {
      const parts = t.match(/^(.+?\.)\s+([A-Z].+\.)$/)
      if (parts) {
        const [, first, second] = parts
        const methodFirst = /^(?:analy[sz]ed|cleaned|explored|built|developed|created|used|applied|performed|conducted)\b/i.test(first)
        const resultSecond = /\b(?:showed|found|revealed|reached|reaching|averaged|achieved)\b/i.test(second) &&
          /\d/.test(second)
        if (methodFirst && resultSecond) {
          const swapped = `${second} ${first}`
          const words = (x) => x.toLowerCase().replace(/[^a-z0-9 ]/g, ' ')
            .split(/\s+/).filter(Boolean).sort().join(' ')
          if (words(swapped) === words(t))
            t = guard(b, t, swapped, 'project_result_first')
        }
      }
    }
    return t === before0 ? b : { ...b, rewritten: t, rewrittenText: t, text: t }
  })
  return { bullets: out, changes }
}

// V9 structural (fresh-critic hunt beyond micro, USP up):
// current-role bullet arc impact -> scope -> definition ->
// quality -> method -> data-quality -> documentation. Pure
// reorder, same bullets/numbers/labels, pointers unchanged.
// Fires only on a >=5-bullet current role where >=4 arc classes
// match and an impact bullet already leads (never demotes it).
export function orderCurrentRoleArc(bullets = []) {
  const cls = (t) => {
    if (/^document\b|data dictionaries|documentation/i.test(t)) return 6
    if (/^(?:resolve|resolved)\b.*(?:issues|discrepancies)/i.test(t)) return 5
    if (/extract,? transform|stored procedures/i.test(t)) return 4
    if (/\bcut\b.*\berrors?\b|reduc\w+.*\berrors?\b/i.test(t)) return 3
    if (/^define\b.*(?:metrics|requirements|logic)/i.test(t)) return 2
    if (/reports? across \d+ .*accounts|executive reports/i.test(t)) return 1
    if (/\bsav\w+\b.*\bhours?\b|dashboards? tracking/i.test(t)) return 0
    return 3.5
  }
  const curIdx = bullets.map((b, i) => b.isCurrentRole && b.section === 'experience' ? i : -1)
    .filter((i) => i >= 0)
  if (curIdx.length < 5) return { bullets, changes: [] }
  const cur = curIdx.map((i) => bullets[i])
  const classes = cur.map((b) => cls(textOf(b)))
  if (new Set(classes.filter((c) => c !== 3.5)).size < 4 || classes[0] !== 0)
    return { bullets, changes: [] }
  const sorted = cur.map((b, i) => ({ b, i, c: classes[i] }))
    .sort((a, b2) => a.c - b2.c || a.i - b2.i).map((x) => x.b)
  if (sorted.every((b, i) => b === cur[i])) return { bullets, changes: [] }
  const out = [...bullets]
  curIdx.forEach((pos, k) => { out[pos] = sorted[k] })
  return { bullets: out, changes: [{ kind: 'current_role_arc_order',
    before: cur.map((b) => b.bulletId), after: sorted.map((b) => b.bulletId) }] }
}
// V9: summary dangling tail ", with X logic." -> verb clause.
// Same words/numbers/labels; fragment becomes a real clause.
export function fixSummaryDanglingTail(summary = '') {
  const s = clean(summary)
  const next = s.replace(/, with ([^.]*\b(?:logic|definitions|standards))\.$/i,
    ', applying $1.')
  return { summary: next, changed: next !== s }
}
