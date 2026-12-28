// Candidate profile — the foundation of the dynamic pipeline (23 Dec 2026 IST).
//
// The audit (AUDIT-hardcoded-dynamic.md) showed: the pipeline rules
// were built on the shape of four real candidates — a supply-chain summary
// template, a data-analyst tool lexicon, a fixed 600-word/45-word trigger,
// a fixed bullet cap, one domain label. This module extracts the
// candidate's own profile from the resume JSON so the rules run from the profile,
// not from the candidate's name/shape:
//   - experience band (fresher/early/mid/senior) from date maths,
//     Present = system date (never hardcoded)
//   - domain(s) by counting bullet evidence — there can be more than one
//     (a banking + healthcare candidate is not locked into one label)
//   - whether there is a current role, number density, gap/overlap list
//   - claimed vs proved skill set, years-claim vs date-maths mismatch
//   - summary shape, headline tool cap and bullet budget from the band
//
// Production critic design note: in production at most ONE
// small critic call (the faultDetector buildFaultCriticBrief brief,
// one round, with findings validated). The five-seat panel is never
// in production — it is a dev-only harness, and the guard stays.
import { normalizeResumeForFaults, parseDateRange } from './faultDetector.js'
import { hasMetricNumber } from './bulletEngine/metricNumber.js'

const s66 = (v) => (typeof v === 'string' ? v : '') // Round66: array title/company/years fake nahi
const txt = (b) => (typeof b === 'string' ? b : s66(b?.text))
const hasNumber = (s) => hasMetricNumber(s) // verify11 one predicate
const OUTCOME_RE = /\d+(?:\.\d+)?\s*%|\$[\d,.]+[kmb]?|\b(?:saving|saved|freeing|cut|reduced|improved|increased|lowered|raised)\b[^.]{0,40}\b(?:hours?|days?|weeks?|%)/i

// Domain evidence words — these do not force a label, they are only
// counted in bullets. Only a domain with proof comes into the profile;
// if two domains have proof, both do. Adding a new domain = one
// entry, no rule changes.
export const DOMAIN_EVIDENCE = {
  healthcare: ['healthcare', 'medical claims', 'claims', 'eligibility', 'ehr', 'emr', 'hipaa', 'hedis', 'medicaid', 'medicare', 'icd-10', 'cpt', 'pmpm', 'prior authorization', 'patient', 'clinical', 'payer', 'utilization'],
  'supply-chain': ['supply chain', 'supply-chain', 'inventory', 'demand planning', 'forecast', 'sku', 'skus', 'procurement', 'logistics', 'warehouse', 'replenishment', 'safety stock', 'reorder', 'manufacturing'],
  banking: ['banking', 'bank', 'payments', 'lending', 'credit risk', 'treasury', 'aml', 'kyc', 'mortgage'],
  insurance: ['insurance', 'underwriting', 'policyholder', 'actuarial', 'premium', 'loss ratio', 'churn'],
  'software-engineering': ['microservices', 'rest api', 'rest apis', 'frontend', 'backend', 'full stack', 'full-stack', 'ci/cd', 'kubernetes', 'docker', 'react', 'spring boot', 'node.js', 'wcag', 'accessibility'],
  'data-analytics': ['dashboard', 'dashboards', 'kpi', 'kpis', 'reporting', 'sql', 'power bi', 'tableau', 'etl', 'data modeling', 'data quality'],
  retail: ['retail', 'e-commerce', 'ecommerce', 'merchandising', 'store operations', 'point of sale'],
  finance: ['financial modeling', 'accounting', 'audit', 'gaap', 'revenue', 'forecasting revenue', 'budget'],
  marketing: ['campaign', 'seo', 'conversion rate', 'brand', 'social media', 'content marketing'],
  operations: ['operations', 'process improvement', 'workflow', 'sla', 'vendor', 'stakeholder'],
}

const escapeRe = (s) => s66(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const termCount = (text, term) =>
  (s66(text).match(new RegExp(`(?<![A-Za-z])${escapeRe(term)}(?![A-Za-z])`, 'gi')) || []).length

function unionMonths(intervals) {
  const sorted = intervals.filter(Boolean).sort((a, b) => a.start - b.start)
  let total = 0, cur = null
  for (const iv of sorted) {
    if (!cur) { cur = { ...iv }; continue }
    if (iv.start <= cur.end + 1) cur.end = Math.max(cur.end, iv.end)
    else { total += cur.end - cur.start + 1; cur = { ...iv } }
  }
  if (cur) total += cur.end - cur.start + 1
  return total
}
const overlap = (a, b) => Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start) + 1)

export const BANDS = ['fresher', 'early', 'mid', 'senior']
export function bandForMonths(totalMonths, roleCount) {
  if (typeof totalMonths !== 'number' || !Number.isFinite(totalMonths) || typeof roleCount !== 'number' || !roleCount || totalMonths < 12) return 'fresher' // Round66: ['36'] months se mid band fake nahi
  if (totalMonths < 36) return 'early'
  if (totalMonths < 72) return 'mid'
  return 'senior'
}

// Shape from the band — instead of a fixed 600-word / 45-word trigger.
export const BAND_SHAPE = {
  fresher: { summaryWords: [35, 60], wordTarget: 450, headlineToolCap: 3, headlineMaxChars: 95, projectWeight: 'high', leadWith: 'projects+skills' },
  early: { summaryWords: [45, 70], wordTarget: 550, headlineToolCap: 4, headlineMaxChars: 95, projectWeight: 'medium', leadWith: 'current-role proof' },
  mid: { summaryWords: [50, 80], wordTarget: 650, headlineToolCap: 4, headlineMaxChars: 100, projectWeight: 'low', leadWith: 'results+domain' },
  senior: { summaryWords: [55, 90], wordTarget: 700, headlineToolCap: 5, headlineMaxChars: 100, projectWeight: 'low', leadWith: 'results+domain+scope' },
}

// Bullet budget from role length + recency. An older role never gets more
// than the current one; for a fresher the project budget is larger (that is the proof).
export function bulletBudgetForRole({ months = null, isRecent = false, recentBulletCount = null, band = 'mid' } = {}) {
  let byDuration
  if (months === null) byDuration = 7
  else if (months <= 4) byDuration = 4
  else if (months <= 7) byDuration = 6
  else if (months <= 18) byDuration = 7
  else if (months <= 36) byDuration = 8
  else byDuration = 9
  if (isRecent) return byDuration
  if (recentBulletCount === null) return byDuration
  // Older role: target one less than current, but not more than the duration
  // budget, and never more than current at all. Floor 3 (even if the current
  // role is very small, the older proof should not vanish completely) — but
  // the floor also will not go above the current count when current >= 3.
  const floor = Math.min(4, Math.max(3, recentBulletCount))
  return Math.max(Math.min(floor, recentBulletCount || floor),
    Math.min(byDuration, Math.max(floor, recentBulletCount - 1)))
}
export function projectBulletBudget(band) {
  return band === 'fresher' ? 4 : band === 'early' ? 3 : 2
}

function yearsClaimIn(text) {
  const s = s66(text)
  const m = s.match(/\b(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)\b[^.]{0,40}?\b(?:experience|exp)\b/i) ||
    s.match(/\b(\d+(?:\.\d+)?)\s*\+\s*(?:years?|yrs?)\b/i)
  if (!m) return null
  const scope = s.match(/years?\b[^.,;]*?\b(?:in|of|within)\s+([^.,;]+)/i)
  return {
    years: Number(m[1]), raw: m[0],
    // "banking and healthcare" is total experience, not a claim about
    // one domain (the Alekya false-flag lesson).
    multiIndustry: scope ? /\band\b/i.test(scope[1]) : false,
    scopePhrase: scope ? scope[1].trim() : '',
  }
}

export function buildCandidateProfile(resume = {}, options = {}) {
  const now = options.now ? new Date(options.now) : new Date()
  const nowIdx = now.getFullYear() * 12 + now.getMonth()
  const r = normalizeResumeForFaults(resume)
  const rawExps = resume.experiences || resume.experience || []

  const roles = r.roles.map((role, i) => {
    const iv = parseDateRange(role.dates, nowIdx)
    const isCurrent = /present|current|till date|ongoing/i.test(role.dates) ||
      rawExps[i]?.isCurrent === true
    const quantified = role.bullets.filter(hasNumber).length
    const outcome = role.bullets.filter((b) => OUTCOME_RE.test(b)).length
    return {
      role: role.role, company: role.company, dates: role.dates,
      months: iv ? iv.months : null, interval: iv, isCurrent,
      bulletCount: role.bullets.length, quantifiedBullets: quantified,
      outcomeBullets: outcome,
      numberDensity: role.bullets.length ? quantified / role.bullets.length : 0,
    }
  })
  const totalMonths = unionMonths(roles.map((x) => x.interval))
  const degreeIvs = r.education.map((e) => parseDateRange(e.dates, nowIdx)).filter(Boolean)
  let outsideDegreeMonths = 0
  const seen = new Set()
  for (const role of roles) {
    if (!role.interval) continue
    for (let m = role.interval.start; m <= role.interval.end; m++) {
      if (seen.has(m)) continue
      seen.add(m)
      if (!degreeIvs.some((d) => m >= d.start && m <= d.end)) outsideDegreeMonths++
    }
  }
  const band = bandForMonths(totalMonths, roles.length)
  const currentRole = roles.find((x) => x.isCurrent) || null
  const recentRole = currentRole || roles[0] || null

  // Domain evidence: paid-role bullets first, project bullets counted
  // separately (a side project does not create a domain, it is only noted).
  const paidText = r.roles.flatMap((x) => [x.role, ...x.bullets]).join('\n')
  const projectText = r.projects.flatMap((p) => [p.title, ...p.bullets]).join('\n')
  // Fresher (no role): the project is the proof, the domain comes from there
  // — otherwise the profile domain stayed empty (break-test
  // 23 Dec 2026). If there is a role, a side project does not create a domain.
  const domainText = r.roles.length ? paidText : projectText
  const domains = Object.entries(DOMAIN_EVIDENCE).map(([name, terms]) => {
    const hits = terms.map((t) => ({ term: t, count: termCount(domainText, t) }))
      .filter((h) => h.count > 0).sort((a, b) => b.count - a.count)
    const evidence = hits.reduce((a, h) => a + h.count, 0)
    const projectEvidence = terms.reduce((a, t) => a + termCount(projectText, t), 0)
    return { name, evidence, terms: hits.map((h) => h.term), projectEvidence }
  }).filter((d) => d.evidence >= 2)
    .sort((a, b) => b.evidence - a.evidence)
  const domainTotal = domains.reduce((a, d) => a + d.evidence, 0) || 1
  domains.forEach((d) => { d.share = Math.round((d.evidence / domainTotal) * 100) / 100 })

  // Gap / overlap list
  const sorted = roles.filter((x) => x.interval)
    .sort((a, b) => a.interval.start - b.interval.start)
  const gaps = []
  // Count the gap from the longest coverage so far, not from the previous role
  // — an overlapping role fills the time in between, otherwise
  // a false gap + cap was applied (break-test 23 Dec 2026).
  let coverEnd = sorted[0]?.interval.end ?? null
  let coverRole = sorted[0] || null
  for (let i = 1; i < sorted.length; i++) {
    const gap = coverEnd === null ? 0 : sorted[i].interval.start - coverEnd - 1
    if (gap > 0) {
      const gs = coverEnd + 1, ge = sorted[i].interval.start - 1
      const covered = degreeIvs.reduce((a, d) =>
        a + overlap(d, { start: gs, end: ge }), 0)
      gaps.push({
        after: `${coverRole.company} (${coverRole.dates})`,
        before: `${sorted[i].company} (${sorted[i].dates})`,
        months: gap, educationCoveredMonths: covered,
        explainedByEducation: covered >= gap * 0.6,
      })
    }
    if (coverEnd === null || sorted[i].interval.end > coverEnd) {
      coverEnd = sorted[i].interval.end; coverRole = sorted[i]
    }
  }
  const overlaps = []
  roles.forEach((role) => {
    if (!role.interval) return
    r.education.forEach((edu, j) => {
      const d = parseDateRange(edu.dates, nowIdx)
      if (!d) return
      const mo = overlap(role.interval, d)
      if (mo >= 2) overlaps.push({
        kind: 'role-degree', role: `${role.role} at ${role.company}`,
        degree: edu.degree, months: mo,
        labelled: /\b(intern|co-?op|part[- ]?time|contract|trainee|assistant)\b/i.test(role.role),
      })
    })
  })
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      const mo = overlap(sorted[i].interval, sorted[j].interval)
      if (mo >= 2) overlaps.push({
        kind: 'role-role', role: `${sorted[i].company} / ${sorted[j].company}`,
        months: mo, labelled: false,
      })
    }
  }

  // Claimed vs proved skills
  const bulletText = [
    ...r.roles.flatMap((x) => x.bullets),
    ...r.projects.flatMap((p) => p.bullets),
  ].join('\n').toLowerCase()
  const claimed = [...new Set(r.skills.flatMap((s) =>
    String(s).split(/[:|,]/).map((x) => x.trim())
      .filter((x) => x.length > 1 && x.length < 45)))]
  const proved = claimed.filter((s) => bulletText.includes(s.toLowerCase()))
  const claimedOnly = claimed.filter((s) => !bulletText.includes(s.toLowerCase()))

  const allBullets = r.roles.flatMap((x) => x.bullets)
  const quantified = allBullets.filter(hasNumber).length

  const claim = yearsClaimIn(r.summary) || yearsClaimIn(r.headline)
  const TOL_MONTHS = 6
  const yearsClaim = claim ? {
    ...claim,
    claimMonths: Math.round(claim.years * 12),
    totalMonths, outsideDegreeMonths,
    mismatch: Math.round(claim.years * 12) > totalMonths + TOL_MONTHS,
    exceedsOutsideDegree: Math.round(claim.years * 12) > outsideDegreeMonths + TOL_MONTHS,
    verifiedYears: Math.floor(totalMonths / 12),
  } : null

  const shape = BAND_SHAPE[band]
  return {
    schema: 'candidate-profile/v1',
    asOf: now.toISOString().slice(0, 10),
    band, totalMonths, totalYears: Math.round((totalMonths / 12) * 10) / 10,
    outsideDegreeMonths,
    roleCount: roles.length, roles,
    hasCurrentRole: Boolean(currentRole),
    currentRole: currentRole ? {
      role: currentRole.role, company: currentRole.company,
      dates: currentRole.dates, months: currentRole.months,
      bulletCount: currentRole.bulletCount,
      quantifiedBullets: currentRole.quantifiedBullets,
      outcomeBullets: currentRole.outcomeBullets,
    } : null,
    recentRole: recentRole ? { role: recentRole.role, company: recentRole.company } : null,
    domains,
    primaryDomain: domains[0]?.name || null,
    numberDensity: {
      totalBullets: allBullets.length, quantifiedBullets: quantified,
      ratio: allBullets.length ? Math.round((quantified / allBullets.length) * 100) / 100 : 0,
      currentRatio: currentRole && currentRole.bulletCount
        ? Math.round((currentRole.quantifiedBullets / currentRole.bulletCount) * 100) / 100 : null,
    },
    gaps, overlaps,
    unexplainedGaps: gaps.filter((g) => g.months >= 4 && !g.explainedByEducation),
    skills: { claimed, proved, claimedOnly },
    yearsClaim,
    yearsClaimMismatch: Boolean(yearsClaim?.mismatch),
    shape,
    bulletBudgets: roles.map((role) => ({
      company: role.company, role: role.role, months: role.months,
      isRecent: role === recentRole,
      budget: bulletBudgetForRole({
        months: role.months, isRecent: role === recentRole,
        recentBulletCount: recentRole?.bulletCount ?? null, band,
      }),
      actual: role.bulletCount,
    })),
    projectBulletBudget: projectBulletBudget(band),
  }
}
export default buildCandidateProfile
