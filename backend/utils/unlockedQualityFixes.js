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
import {
  ensureNonEmptyRewrites, resolveShippedRewriteText,
  syncShippedRewriteAliases,
} from './emptyRewriteGuard.js'
import { stampCanonicalIdentity } from './canonicalIdentity.js'
import { computeBulletDensity, computeOriginalBulletDensity }
  from '../agents/resume/bulletEngine/metricNumber.js'

const str = (v) => (typeof v === 'string' ? v : '')
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const normText = (s) => str(s).trim().toLowerCase().replace(/\s+/g, ' ')
const clamp25 = (v) => Math.max(0, Math.min(25, Math.round(v)))
const to25 = (v100) => (v100 == null ? null : clamp25((v100 / 100) * 25))

// ── 1. Bullet rewrite sync ──────────────────────────────────────────
const rewriteTextOf = (b) => resolveShippedRewriteText(b)
// Verify6: between two candidate shipped texts, the one carrying
// the declared woven keywords wins — a stale alias/list without
// the clause must not overwrite the weave.
const pickShippedText = (a, b, declared = []) => {
  const texts = [a, b].filter((t) => typeof t === 'string' && t.trim())
  if (!texts.length) return ''
  if (!declared.length) return texts[0]
  let best = texts[0]
  let bestScore = -1
  for (const t of texts) {
    const score = declared.filter((k) =>
      t.toLowerCase().includes(String(k).toLowerCase())).length
    if (score > bestScore) { best = t; bestScore = score }
  }
  return best
}
const declaredOf = (...entries) => [...new Set(entries.flatMap((e) => [
  ...(Array.isArray(e?.addedKeywords) ? e.addedKeywords : []),
  ...(Array.isArray(e?.wovenMissingSkills) ? e.wovenMissingSkills : []),
]).filter((k) => typeof k === 'string' && k.trim()))]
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
    const finalText = pickShippedText(writerText, ownText, declaredOf(match, item))
    if (!finalText) {
      // Verify5: no writer text anywhere — original fills the
      // shipped audit rewrite, declared additions cleared, flagged.
      const orig = originalTextOf(item) || originalTextOf(match)
      if (!orig.trim()) return item
      return { ...item, rewrite: orig, rewritten: orig, improved: orig,
        rewrittenText: orig, readyToUseRewrite: orig, proposedRewrite: orig,
        addedMetrics: [], addedKeywords: [],
        rewriteSource: 'original_fallback', emptyRewriteFilled: true }
    }
    return syncShippedRewriteAliases({
      ...item,
      addedMetrics: Array.isArray(match?.addedMetrics) && match.addedMetrics.length
        ? match.addedMetrics : (Array.isArray(item.addedMetrics) ? item.addedMetrics : []),
      addedKeywords: Array.isArray(match?.addedKeywords) && match.addedKeywords.length
        ? match.addedKeywords : (Array.isArray(item.addedKeywords) ? item.addedKeywords : []),
    }, finalText)
  })
}

// ── 2. Canonical numbers ────────────────────────────────────────────
function pillarFrom(sbEntry, fallback100) {
  if (!sbEntry || typeof sbEntry !== 'object') return to25(num(fallback100))
  if (sbEntry.assessed === false || sbEntry.score === null) return null
  const pts = num(sbEntry.points)
  if (pts != null) return clamp25(pts)
  const s = num(sbEntry.score)
  if (s != null) {
    // Phase 6R single scale: score_breakdown score is /25 (maxScore
    // 25), four_pillars score is /100 (points /25). A bare <=25 used
    // to be read as /25 even when it was a low /100 (20/100 -> 20/25
    // instead of 5/25) once points were stripped. Declared scale wins.
    const max = num(sbEntry.maxScore) ?? num(sbEntry.maxPoints) ?? num(sbEntry.max)
    if (max === 25) return clamp25(s)
    if (max === 100) return to25(s)
    const pct = num(sbEntry.percentage)
    if (pct != null && Math.abs(pct - s) <= 1 && Math.abs(pct - s * 4) > 1) return to25(s)
    return s <= 25 ? clamp25(s) : to25(s)
  }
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
      const text = pickShippedText(
        rewriteTextOf(prev), rewriteTextOf(b), declaredOf(prev, b))
      const merged = { ...b, ...prev }
      if (text) syncShippedRewriteAliases(merged, text)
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
  // Verify6: single-source entries sync too — divergent aliases on
  // the only list still ship stale text to some consumer.
  const synced = out.map((b) => syncShippedRewriteAliases({ ...b }))
  // Verify5: merged shipped list never carries an empty rewrite.
  return ensureNonEmptyRewrites(synced, { source: 'unlocked_final_bullet_list' }).bullets
}

/** ONE funnel stamp: web/PDF/admin candidate ke diye numbers hi
 * padhein; band estimate "About" ke saath, exact kabhi nahi. */
export function computeCanonicalFunnel(report) {
  const answers = report?.user_answers || report?.answers || {}
  const f90 = (answers.funnel90d && typeof answers.funnel90d === 'object') ? answers.funnel90d : {}
  const stages = report?.funnel_stages || {}
  const diag = report?.funnel_diagnosis || report?.funnelDiagnosis || {}
  // Numeric strings are real candidate answers too (frontend funnel
  // resolver parses them); backend stamp must not zero them out.
  const count = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.round(v))
    : typeof v === 'string' && /^\d[\d,]*$/.test(v.trim()) ? Math.max(0, Math.round(Number(v.replace(/,/g, '')))) : null)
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

/**
 * Verify11 density one-source: quantified counts the SHIPPED bullet
 * text (rewrite alias, original only when no rewrite ships) with
 * the planner/quality-lane predicate, denominator = every shipped
 * bullet. Canonical used to count originals with a narrow regex
 * (7/28 = 25%) beside quality lanes at 43% on shipped text.
 * Original density stays available, labelled, never competing.
 */
export function shippedBulletDensity(report) {
  return computeBulletDensity(finalBulletList(report))
}
export function isQuantifiedOriginal(bullet) {
  return computeOriginalBulletDensity([bullet]).quantified > 0
}

/**
 * Ek hi source: overall = chaar pillars ka sum (sab measured hon tab),
 * resumeScore = dashboard score (resume25 ka % nahi — wahi 68 vs 69
 * wala confusion tha), bullet density final SHIPPED list se
 * (verify11 one-source; locked teaser wahi stamp preserve karta hai,
 * isliye locked/unlocked phir bhi ek rahte hain).
 */
export function isLinkedinOmitted(report) {
  return Boolean(
    report?.linkedinSectionOmitted === true ||
    report?.linkedin_agent?.linkedinSectionOmitted === true ||
    report?.skipLinkedin === true ||
    report?.user_answers?.skipLinkedin === true ||
    report?.user_answers?.skipLinkedin === 'true' ||
    report?.answers?.skipLinkedin === true ||
    (report?.linkedin_agent?.dataAvailable === false &&
      report?.linkedin_agent?.unavailableReason === 'not_provided')
  )
}

export function computeCanonicalNumbers(report) {
  const linkedinOmitted = isLinkedinOmitted(report)
  const sb = report?.score_breakdown || report?.gps_scores?.four_pillars || report?.four_pillars || {}
  const resumeScore = num(report?.resume_agent?.dashboard?.score)
  // Phase 6R item 1: omitted LinkedIn never enters the denominator.
  const linkedinScore = linkedinOmitted || report?.linkedin_agent?.dataAvailable === false
    ? null : num(report?.linkedin_agent?.score)
  const resume25 = pillarFrom(sb.resume, resumeScore)
  let linkedin25 = pillarFrom(sb.linkedin, linkedinScore)
  if (linkedinOmitted) linkedin25 = null
  else if (linkedinScore != null) linkedin25 = to25(linkedinScore)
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
  const density = computeBulletDensity(bullets)
  const originalDensity = computeOriginalBulletDensity(bullets)
  const quantified = density.quantified
  const helping = bullets.filter((b) => b.verdict === 'helping').length
  const hurting = bullets.filter((b) => b.verdict === 'hurting').length

  // Lane C (28 Dec): a read may carry only a projection / teaser-
  // redacted copy whose pillar inputs are scrubbed, while the stored
  // canonical stamp (computed from the FULL report) is still present.
  // Recomputing from the degraded copy would overwrite the true stamp
  // with a partial one. Full inputs (4 measured pillars) always win —
  // that is how old reports with a stale/wrong stamp get restamped.
  const computed = {
    overallScore,
    partialScore: measured.length ? partialScore : null,
    partialMax: measured.length ? measured.length * 25 : null,
    measuredPillars: measured.length,
    pillars,
    resumeScore,
    linkedinScore,
    funnel: computeCanonicalFunnel(report),
    bullets: {
      total: density.total,
      quantified,
      unquantified: density.unquantified,
      quantifiedPct: density.quantifiedPct,
      densityPct: density.densityPct,
      density: density.density,
      densitySource: density.source,
      originalQuantified: originalDensity.quantified,
      originalUnquantified: originalDensity.unquantified,
      originalQuantifiedPct: originalDensity.quantifiedPct,
      starCompliant: star.compliantCount,
      starNeedsWork: star.nonStarCount,
      starTotal: star.totalBullets,
      helping,
      hurting,
    },
  }
  // Lane C (28 Dec): a read may carry only a projection / teaser-
  // redacted copy whose pillar inputs are scrubbed, while the stored
  // canonical stamp (computed from the FULL report) is still present.
  // Recomputing from the degraded copy would overwrite the true stamp
  // with a partial one. Full inputs (4 measured pillars) always win —
  // that is how old reports with a stale/wrong stamp get restamped.
  // Stored stamp may predate funnel/bullets fields: fill those from
  // the recompute, never drop them.
  const stored = report?.canonicalNumbers
  if (!linkedinOmitted && overallScore == null && stored && typeof stored === 'object' &&
      !Array.isArray(stored) && num(stored.overallScore) != null) {
    // Phase 6R: a stored stamp whose pillars don't sum to its
    // overall (mixed scale) is repaired to the pillar sum — the
    // pillars are what every surface displays.
    const sp = stored.pillars && typeof stored.pillars === 'object' ? stored.pillars : null
    const spVals = sp ? [sp.resume25, sp.linkedin25, sp.outbound25, sp.interview25]
      .map((v) => (num(v) == null ? null : clamp25(v))) : []
    const spMeasured = spVals.filter((v) => v != null)
    const repaired = spMeasured.length === 4
      ? { pillars: { resume25: spVals[0], linkedin25: spVals[1], outbound25: spVals[2], interview25: spVals[3] },
          overallScore: spMeasured.reduce((a, b) => a + b, 0),
          partialScore: spMeasured.reduce((a, b) => a + b, 0), partialMax: 100, measuredPillars: 4 }
      : {}
    return {
      ...computed,
      ...stored,
      ...repaired,
      funnel: stored.funnel && typeof stored.funnel === 'object'
        ? stored.funnel : computed.funnel,
      // Shipped bullets in hand beat a stored stamp: old stamps
      // counted originals (verify11 7/28 beside shipped 12/28).
      bullets: computed.bullets.total > 0 ? computed.bullets
        : (stored.bullets && typeof stored.bullets === 'object'
          ? stored.bullets : computed.bullets),
    }
  }
  return computed
}

/**
 * Verify11: every density consumer reads the canonical shipped
 * stamp — same numerator, denominator and pct. Born-stale fields
 * (action plan ran parallel to the writer on the pre-rewrite audit:
 * "14 unquantified"; score_parts read the pre-stamp dashboard;
 * quality-lane gate detail was exp-only) are restamped here, at
 * generation (applyUnlockedQualityFixes) and on every read
 * (stampCanonicalNumbers, old reports included). Containers along
 * written paths are cloned, so a stored doc is never mutated.
 */
export function mirrorDensityConsumers(report, canonical) {
  const b = canonical?.bullets
  if (!report || typeof report !== 'object' || !b || !(b.total > 0)) return report
  const density = {
    source: b.densitySource || 'shipped_bullets',
    total: b.total, totalBullets: b.total,
    quantified: b.quantified, quantifiedBullets: b.quantified,
    withNumber: b.quantified,
    unquantified: b.unquantified, unquantifiedBullets: b.unquantified,
    quantifiedPct: b.quantifiedPct, densityPct: b.quantifiedPct,
    pct: b.quantifiedPct,
    density: b.density ?? Number((b.quantified / b.total).toFixed(3)),
  }
  const quantification = (prev) => ({
    ...(prev && typeof prev === 'object' ? prev : {}),
    totalBullets: b.total, quantifiedBullets: b.quantified,
    unquantifiedBullets: b.unquantified,
    quantifiedPct: b.quantifiedPct, densityPct: b.quantifiedPct,
    density: density.density, source: density.source,
  })
  const cloneAt = (parent, key) => {
    const v = parent?.[key]
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null
    const c = { ...v }; parent[key] = c; return c
  }
  const ra = cloneAt(report, 'resume_agent')
  const dash = ra ? cloneAt(ra, 'dashboard') : null
  if (dash) {
    dash.quantification = quantification(dash.quantification)
    if (dash.bulletStats) dash.bulletStats = quantification(dash.bulletStats)
    if (Array.isArray(dash.checks)) {
      dash.checks = dash.checks.map((c) => (c?.id === 'quantified_evidence'
        ? { ...c, detail: `${b.quantified} of ${b.total} bullets include a hard number`,
            status: density.density >= 0.4 ? 'pass' : density.density >= 0.2 ? 'warn' : 'fail' }
        : c))
    }
  }
  if (ra?.quantification) ra.quantification = quantification(ra.quantification)
  if (ra?.bulletStats) ra.bulletStats = quantification(ra.bulletStats)
  if (report.quantification) report.quantification = quantification(report.quantification)
  if (report.bulletStats) report.bulletStats = quantification(report.bulletStats)
  const rootDash = cloneAt(report, 'dashboard')
  if (rootDash) rootDash.quantification = quantification(rootDash.quantification)

  // Action plan (parallel lane, pre-rewrite audit counts).
  for (const key of ['dynamic_action_plan', 'action_plan']) {
    const plan = cloneAt(report, key)
    if (plan) {
      plan.unquantifiedBulletsCount = b.unquantified
      plan.totalBulletsCount = b.total
      plan.quantifiedBulletsCount = b.quantified
      plan.quantifiedPct = b.quantifiedPct
      plan.densityPct = b.quantifiedPct
      plan.bulletDensity = { ...density }
    }
  }
  // Score parts (read the pre-stamp dashboard at assembly).
  if (Array.isArray(report.score_parts)) {
    report.score_parts = report.score_parts.map((part) =>
      (part?.id === 'resume_proof'
        ? { ...part, assessed: true, status: 'measured',
            percentage: b.quantifiedPct,
            basis: `${b.quantified} of ${b.total} bullets carry a number.` }
        : part))
  }
  // Telemetry carries the same stamp, never its own count.
  for (const key of ['telemetry', '_telemetry']) {
    const t = cloneAt(report, key)
    if (t) t.bulletDensity = { ...density }
  }
  if (ra) {
    const t = cloneAt(ra, 'telemetry')
    if (t) t.bulletDensity = { ...density }
  }
  // Quality lanes: density object + gate detail text.
  const restampGateList = (list) => (Array.isArray(list)
    ? list.map((f) => (/^1 density\b/.test(String(f?.check || ''))
      ? { ...f, detail: `${b.quantified}/${b.total} ${b.quantifiedPct}%` } : f))
    : list)
  const stampQualityLanes = (holder) => {
    const ql = holder ? cloneAt(holder, 'qualityLanes') : null
    if (!ql) return
    ql.density = { ...density }
    const audit = cloneAt(ql, 'audit')
    if (audit) audit.density = { ...density }
    const stages = cloneAt(ql, 'stages')
    if (stages) {
      for (const stageKey of Object.keys(stages)) {
        const stage = cloneAt(stages, stageKey)
        if (stage) {
          stage.fails = restampGateList(stage.fails)
          stage.warns = restampGateList(stage.warns)
        }
      }
    }
  }
  stampQualityLanes(report)
  if (ra) stampQualityLanes(ra)
  for (const holder of [report, ra]) {
    const gate = holder ? cloneAt(holder, 'rewriteQualityGate') : null
    if (gate) stampQualityLanes(gate)
  }
  // Section-audit prose counts (scorecard, exp-only originals).
  const restampAuditText = (holder) => {
    const audit = holder ? cloneAt(holder, 'sectionAudit') : null
    const exp = audit ? cloneAt(audit, 'experience') : null
    if (!exp) return
    for (const key of ['hurtingReason', 'whatsHurting']) {
      if (typeof exp[key] !== 'string') continue
      exp[key] = exp[key]
        .replace(/Only \d+ of \d+ bullets \(\d+%\)/,
          `Only ${b.quantified} of ${b.total} bullets (${b.quantifiedPct}%)`)
        .replace(/\b\d+ of \d+ bullets \(\d+%\) already contain/,
          `${b.quantified} of ${b.total} bullets (${b.quantifiedPct}%) already contain`)
        .replace(/\b0 of \d+ bullets \(0%\) contain/,
          `${b.quantified} of ${b.total} bullets (${b.quantifiedPct}%) contain`)
    }
  }
  restampAuditText(report)
  if (ra) restampAuditText(ra)
  if (dash) restampAuditText(dash)
  // Stored triage rollup, when a report carries one.
  for (const key of ['triage', 'deterministicTriage']) {
    const t = cloneAt(report, key)
    if (t && ('metricRatio' in t || 'quantifiedCount' in t)) {
      t.quantifiedCount = b.quantified
      t.totalBullets = b.total
      t.metricRatio = b.quantifiedPct
      t.quantificationRatio = b.quantifiedPct
    }
  }
  return report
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
    report.overallScore = canonical.overallScore
    if (report.career_health_score && typeof report.career_health_score === 'object') {
      report.career_health_score.overall = canonical.overallScore
    } else if (report.career_health_score != null) {
      report.career_health_score = canonical.overallScore
    }
    if (report.heroScore && typeof report.heroScore === 'object') {
      report.heroScore.overall = canonical.overallScore
    } else if (report.heroScore != null) {
      report.heroScore = canonical.overallScore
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
  mirrorDensityConsumers(report, canonical)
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
  const canonical = computeCanonicalNumbers(report)
  const out = { ...report, canonicalNumbers: canonical }
  // Lane C (28 Dec, admin 75 vs candidate 69): stamping only
  // canonicalNumbers left every legacy score field at its raw stored
  // value, and admin surfaces read those fields — so admin and
  // candidate showed different numbers for the same old report.
  // Mirror the canonical overall into EVERY legacy alias on the read
  // copy (stored doc untouched; nested objects cloned). Partial
  // reports (overallScore null) keep their fields: a partial sum
  // must never be labelled as a /100 overall.
  if (canonical.overallScore != null) {
    const s = canonical.overallScore
    out.score = s
    out.careerScore = s
    out.gps_score = s
    out.overallScore = s
    out.career_health_score = (report.career_health_score &&
      typeof report.career_health_score === 'object' &&
      !Array.isArray(report.career_health_score))
      ? { ...report.career_health_score, overall: s }
      : s
    if (report.heroScore && typeof report.heroScore === 'object' &&
        !Array.isArray(report.heroScore)) {
      out.heroScore = { ...report.heroScore, overall: s }
    } else if (report.heroScore != null) {
      out.heroScore = s
    }
    if (report.gps_scores && typeof report.gps_scores === 'object' &&
        !Array.isArray(report.gps_scores)) {
      out.gps_scores = { ...report.gps_scores, gps_score: s }
    }
  }
  mirrorDensityConsumers(out, canonical)
  // Phase 6R item 2: identity parity on every candidate/admin read —
  // old reports get the same canonical identity the generator stamps,
  // so unlock never changes yoe/location/current-vs-target/phone.
  return stampCanonicalIdentity(out, {})
}

/**
 * The ONE overall-score resolution for any read surface (admin list /
 * dossier / history, chat, email, candidate): canonical recomputed
 * from the full stored report first; legacy fields only when the
 * canonical overall cannot be measured (partial report), never as a
 * competing source beside a measurable canonical number.
 */
export function canonicalOverallScore(report) {
  if (!report || typeof report !== 'object' || Array.isArray(report)) return null
  const canonical = computeCanonicalNumbers(report)
  if (canonical.overallScore != null) return canonical.overallScore
  const legacy = [
    report.career_health_score?.overall ?? report.career_health_score,
    report.gps_score, report.score, report.careerScore,
    report.heroScore?.overall ?? report.heroScore, report.overallScore,
  ]
  for (const v of legacy) { const n = num(v); if (n != null) return n }
  return null
}

/** Mongo projection subpaths a partial read must select so the
 * canonical restamp can recompute from the same inputs as a full
 * read (old reports have no stored stamp to fall back on). */
export const CANONICAL_SCORE_SELECT = [
  'aiReport.canonicalNumbers', 'aiReport.score_breakdown',
  'aiReport.gps_scores.four_pillars', 'aiReport.four_pillars',
  'aiReport.scores.outreach.score', 'aiReport.scores.interview.score',
  'aiReport.linkedin_agent.dataAvailable',
  // Pillar fallbacks + legacy overall aliases canonicalOverallScore
  // reads — a partial projection must recompute the same number as
  // a full read, never a partial/different one.
  'aiReport.resume_agent.dashboard.score', 'aiReport.linkedin_agent.score',
  'aiReport.career_health_score', 'aiReport.gps_score', 'aiReport.score',
  'aiReport.careerScore', 'aiReport.heroScore', 'aiReport.overallScore',
]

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
