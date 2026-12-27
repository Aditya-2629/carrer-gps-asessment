/**
 * Admin V2 view helpers — 25 Dec 2026 admin-sync upgrade.
 *
 * Dependency-free pure logic shared by adminLeadController and tests:
 * ship-gate extraction/enforcement decision, dossier `v2` object,
 * lead-list flags, prep source resolution + design-PDF buffer rendering.
 * Honest nulls everywhere: a field the report never produced stays null,
 * never invented. One LinkedIn score only.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { renderPrepDesignPdf } from './prepDesignAdapter.js'

const arr = (v) => (Array.isArray(v) ? v : [])
const numOrNull = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/** Ship gate may live top-level (joinedBackend) or inside the rewrite
 *  quality gate (reportGeneration/fullResumeRewrite). Check both. */
export function extractShipGate(aiReport = {}) {
  const r = aiReport || {}
  const gate =
    r.shipGate ||
    r.prep?.shipGate ||
    r.rewriteQualityGate?.shipGate ||
    r.resume_agent?.rewriteQualityGate?.shipGate ||
    r.qualityGate?.shipGate ||
    null
  if (!gate || typeof gate !== 'object') return null
  return {
    blocked: Boolean(gate.blocked),
    reasons: arr(gate.reasons).map(String),
    action: gate.action || null,
  }
}

export function extractAdminTriage(aiReport = {}) {
  const r = aiReport || {}
  return (
    r.adminTriage ||
    r.rewriteQualityGate?.adminTriage ||
    r.resume_agent?.rewriteQualityGate?.adminTriage ||
    null
  )
}

export function extractNeedsAdminReview(aiReport = {}) {
  const r = aiReport || {}
  if (typeof r.needsAdminReview === 'boolean') return r.needsAdminReview
  if (typeof r.rewriteQualityGate?.needsAdminReview === 'boolean') return r.rewriteQualityGate.needsAdminReview
  if (typeof r.resume_agent?.rewriteQualityGate?.needsAdminReview === 'boolean') {
    return r.resume_agent.rewriteQualityGate.needsAdminReview
  }
  const triage = extractAdminTriage(r)
  if (typeof triage?.needsAdminReview === 'boolean') return triage.needsAdminReview
  const gate = extractShipGate(r)
  if (gate) return gate.blocked
  return null
}

/**
 * Deliver/unlock decision. Blocked gate + anything heading to the
 * candidate = 409 unless the admin explicitly overrides, which the
 * caller must stamp via stampShipGateOverride before delivering.
 */
export function evaluateShipGateForDeliver(user, body = {}) {
  const gate = extractShipGate(user?.aiReport || {})
  if (!gate?.blocked) return { allowed: true, override: false, shipGate: gate }
  if (body?.overrideShipGate === true) return { allowed: true, override: true, shipGate: gate }
  return {
    allowed: false, override: false, shipGate: gate, status: 409,
    body: {
      success: false,
      message: 'Ship gate blocked: do not send resume/prep/report to this candidate until each reason is fixed or explicitly overridden (overrideShipGate: true).',
      shipGate: gate,
      reasons: gate.reasons,
    },
  }
}

export function stampShipGateOverride(user, gate, now = new Date()) {
  user.adminShipGateOverrideAt = now
  user.adminShipGateOverride = { at: now, reasons: arr(gate?.reasons).map(String) }
  user.markModified?.('adminShipGateOverride')
  return user
}

export function prepDesignDataOf(user) {
  const r = user?.aiReport || {}
  return r.prep?.prepDesignData || r.prepDesignData || null
}

/** Design prep wins; legacy generator only as a labelled fallback. */
export function resolvePrepSource(user) {
  const designData = prepDesignDataOf(user)
  if (designData && typeof designData === 'object') {
    return { kind: 'design', source: 'prep-v2-design', designData }
  }
  return { kind: 'legacy_fallback', source: 'legacy-prep-doc-generator-fallback', designData: null }
}

/** renderPrepDesignPdf writes to a path; render to a private temp file,
 *  read the buffer, always clean up. Admin-only callers. */
export async function renderPrepDesignPdfBuffer(designData) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crafture-prep-'))
  const outPath = path.join(dir, 'prep.pdf')
  try {
    const result = await renderPrepDesignPdf(designData, outPath)
    const buffer = fs.readFileSync(outPath)
    return { buffer, pages: result?.pages ?? null, validation: result?.validation ?? null }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

/**
 * Report visibility (Point 10, 27 Dec 2026 IST): admin queue mein dikhe
 * kaunsi report asal LLM se bani, kaunsi template se, kaunsi diagnosis
 * fail/fallback. Flag pehle se bante the (usedTemplate, adminFlags,
 * synthesisSummaryGate, diagnosis isFallback/status) par admin tak
 * jaate nahi the. Purani report mein field nahi = honest null
 * ('pata nahi'), kabhi invented false nahi. Template flag severity
 * 'review' hai, 'urgent' nahi (alarm-fatigue guard).
 * Rollback flag: ADMIN_VISIBILITY_FLAGS=off -> purana behaviour.
 */
export const adminVisibilityEnabled = () =>
  !['0', 'false', 'no', 'off'].includes(String(process.env.ADMIN_VISIBILITY_FLAGS || 'on').trim().toLowerCase())

export function extractReportVisibility(aiReport = {}) {
  const r = aiReport || {}
  const lanes = {
    synthesis: r.telemetry || r,
    actionPlan: r.action_plan || r.dynamic_action_plan || null,
    atlas: r._telemetry || null,
  }
  const flagKinds = new Set()
  const collect = (flags) => arr(flags).forEach((f) => { if (f?.kind) flagKinds.add(String(f.kind)) })
  collect(r.adminFlags); collect(r.rewriteAdminFlags)
  collect(lanes.actionPlan?.adminFlags); collect(lanes.atlas?.adminFlags)
  const templateSignals = [
    r.usedTemplate, lanes.synthesis?.usedTemplate,
    lanes.actionPlan?.usedTemplate, lanes.atlas?.usedTemplate,
    flagKinds.has('llm_fallback_template') ? true : undefined,
  ].filter((v) => typeof v === 'boolean')
  const templateUsed = templateSignals.length ? templateSignals.some(Boolean) : null
  const degradedSignals = [r.degraded, lanes.synthesis?.degraded, lanes.actionPlan?.degraded, lanes.atlas?.degraded]
    .filter((v) => typeof v === 'boolean')
  const dyn = r.dynamic_diagnosis || {}
  const bottleneck = r.primary_bottleneck || r.primaryBottleneck || {}
  const diagnosisStatus = dyn.status || bottleneck.diagnosis_status || null
  const diagnosisFallback = typeof bottleneck.isFallback === 'boolean' ? bottleneck.isFallback
    : (dyn.diagnosis?.isFallback ?? null)
  const diagnosisFlag = Boolean(
    (diagnosisStatus && diagnosisStatus !== 'SUCCESS') || diagnosisFallback === true)
  const synthesisGate = r.synthesisSummaryGate || lanes.synthesis?.synthesisSummaryGate || null
  const linkedinTruthIssueCount = arr(r.linkedin_agent?.truthIssues).length
  const reasons = []
  if (templateUsed) reasons.push({ kind: 'template_used', severity: 'review',
    label: 'Template se bani report (LLM fail) — bhejne se pehle padho' })
  if (diagnosisFlag) reasons.push({ kind: 'diagnosis_fallback_or_failed', severity: 'review',
    label: `Diagnosis ${diagnosisStatus || 'fallback'} — bottleneck asal cause hai ya nahi, check karo` })
  if (synthesisGate && (synthesisGate.flags?.length || synthesisGate.rolledBack)) {
    reasons.push({ kind: 'synthesis_summary_flag', severity: 'review',
      label: 'Overview summary gate flag — pehla page padh ke bhejo' })
  }
  if (linkedinTruthIssueCount > 0) reasons.push({ kind: 'linkedin_truth_issues', severity: 'review',
    label: `LinkedIn truth issue ${linkedinTruthIssueCount} — jhooth wala hissa check karo` })
  if (flagKinds.has('jd_free_analysis_failed')) reasons.push({ kind: 'jd_free_analysis_failed', severity: 'review',
    label: 'JD free analysis fail (paid band hai) — bucket purana/thin ho sakta hai' })
  return {
    templateUsed, // true | false | null (purani report: pata nahi)
    degraded: degradedSignals.length ? degradedSignals.some(Boolean) : null,
    diagnosisStatus, diagnosisFallback, diagnosisFlag,
    synthesisGateFlag: Boolean(synthesisGate && (synthesisGate.flags?.length || synthesisGate.rolledBack)),
    linkedinTruthIssueCount,
    adminFlagKinds: [...flagKinds],
    visibilityPriority: reasons.length ? 'review' : 'routine',
    reasons,
  }
}

export function leadV2Flags(user) {
  const r = user?.aiReport || {}
  const gate = extractShipGate(r)
  const base = {
    shipGateBlocked: Boolean(gate?.blocked),
    shipGateReasons: gate?.reasons || [],
    needsAdminReview: extractNeedsAdminReview(r) === true,
    prepStatus: r.prep?.status || (prepDesignDataOf(user) ? 'design_ready_pending_admin_send' : null),
  }
  if (!adminVisibilityEnabled()) return base // rollback: purana shape
  const vis = extractReportVisibility(r)
  return {
    ...base,
    // Template/diagnosis flag admin queue mein (Point 10). needsAdminReview
    // bhi review par uthta hai taaki purana filter inhe pakde; urgent nahi.
    needsAdminReview: base.needsAdminReview || vis.visibilityPriority === 'review',
    templateUsed: vis.templateUsed,
    diagnosisFlag: vis.diagnosisFlag,
    diagnosisStatus: vis.diagnosisStatus,
    visibilityPriority: vis.visibilityPriority,
    visibilityReasons: vis.reasons,
  }
}

/** Additive dossier `v2` object. Existing dossier fields untouched. */
export function buildV2Dossier(user) {
  const r = user?.aiReport || {}
  const ra = r.resume_agent || {}
  const la = r.linkedin_agent || user?.linkedin_agent || user?.linkedinAgent || {}
  const ka = r.keyword_alignment || r.keywordAlignment || ra.keywordAlignment || {}
  const prep = r.prep || {}
  const designData = prepDesignDataOf(user)
  const bottleneck = r.primary_bottleneck || r.primaryBottleneck || null
  const dyn = r.dynamic_diagnosis || {}

  const proven = arr(ka.matchedInExperience || ka.provenInExperience || ka.evidencedInWork || ka.proven)
  const skillsOnly = arr(ka.skillsOnlyUnverified || ka.skillsOnly)
  const missing = arr(ka.missingFromResume || ka.missingKeywords || ka.missing)
  const wallFromSkills = ra.categorizedSkills
    ? Object.values(ra.categorizedSkills).flat().filter(Boolean).length
    : null
  const marketMatchPct =
    numOrNull(ka.marketMatchPct) ??
    numOrNull(ka.matchPercent) ??
    (proven.length + missing.length > 0
      ? Math.round((proven.length / (proven.length + missing.length)) * 100)
      : null)

  const truthIssues = arr(la.truthIssues)
  const linkedinDataAvailable =
    typeof la.dataAvailable === 'boolean'
      ? la.dataAvailable
      : numOrNull(la.score) !== null || truthIssues.length > 0
  const recommendedHeadline =
    arr(r.optimizedHeadlines)[0] ||
    arr(la.optimizedHeadlines)[0] ||
    la.optimizations?.headline?.recommended ||
    la.recommendedHeadline ||
    null

  return {
    shipGate: extractShipGate(r),
    visibility: adminVisibilityEnabled() ? extractReportVisibility(r) : null,
    adminTriage: extractAdminTriage(r),
    needsAdminReview: extractNeedsAdminReview(r),
    adminShipGateOverrideAt: user?.adminShipGateOverrideAt || null,
    commentResponse:
      r.commentResponse || bottleneck?.commentResponse || dyn.diagnosis?.commentResponse || null,
    candidateComment: r.candidateComment || dyn.candidateComment || null,
    diagnosis: {
      summary: bottleneck?.summary || bottleneck?.diagnosis || dyn.diagnosis?.bottleneck?.summary || null,
      bottleneck,
      source: bottleneck?.diagnosis_source || null,
      isFallback: Boolean(bottleneck?.isFallback),
    },
    score_breakdown: r.score_breakdown || null,
    keyword_alignment: {
      proven,
      skillsOnly,
      missing,
      skillsWallCount: numOrNull(ka.skillsWallCount) ?? wallFromSkills,
      marketMatchPct,
    },
    linkedin: {
      score: linkedinDataAvailable ? numOrNull(la.score) : null,
      dataAvailable: linkedinDataAvailable,
      truthIssues,
      falsehoods: truthIssues,
      recommendedHeadline,
      headlineHasOpenToWork: recommendedHeadline ? /open to work/i.test(recommendedHeadline) : null,
    },
    prep: {
      status:
        prep.status ||
        (designData ? 'design_ready_pending_admin_send' : user?.interviewPrepDoc ? 'legacy_prep_doc_cached' : null),
      suggestedMetricCount: numOrNull(prep.suggestedMetricCount),
      prepCardCount: numOrNull(prep.prepCardCount) ?? (Array.isArray(prep.prepCards) ? prep.prepCards.length : null),
      prepDesign: {
        hasDesignData: Boolean(designData),
        generator: prep.prepDesign?.generator || (designData ? 'prep-v2-design' : null),
        metrics: designData ? arr(designData.metrics).length : numOrNull(prep.prepDesign?.metrics),
        claims: designData ? arr(designData.claims).length : numOrNull(prep.prepDesign?.claims),
      },
      candidateDownloadAllowed: false,
    },
    priorityActions: arr(r.priorityActions || r.top_actions).slice(0, 3),
  }
}

const iso = (v) => {
  if (!v) return null
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

/**
 * Candidate attempts with exact timestamps, from what actually exists:
 * - ReportJob docs = one report attempt each (createdAt = tried at,
 *   updatedAt = finished at when status done/failed). BUT ReportJob has
 *   a 24h TTL, so older attempts are purged — count is a lower bound.
 * - AgentRun rows (30d TTL) as labelled fallback when no jobs survive.
 * - User record alone (one doc per email, overwritten each run):
 *   createdAt = first seen, updatedAt = last save (approx report time).
 * Nothing is invented; every entry carries its source. UI renders IST.
 */
export function buildAttempts({ user, reportJobs = [], agentRuns = [] } = {}) {
  const userId = user?._id ? String(user._id) : null
  const hasReport = Boolean(user?.aiReport && Object.keys(user.aiReport).length)
  let attempts = []
  let source = 'user_record_only'

  const jobs = arr(reportJobs).filter((j) => j?.createdAt)
  if (jobs.length) {
    source = 'report_job'
    attempts = jobs.map((j) => ({
      attemptedAt: iso(j.createdAt),
      reportGeneratedAt: j.status === 'done' ? iso(j.updatedAt) : null,
      finishedAt: ['done', 'failed'].includes(j.status) ? iso(j.updatedAt) : null,
      status: j.status || null,
      jobId: j._id ? String(j._id) : null,
      reportId: j.status === 'done' ? userId : null,
      source: 'report_job',
    }))
  } else {
    const runs = arr(agentRuns).filter((r) => r?.createdAt)
    const overall = runs.filter((r) => r.agent === 'overall')
    const picked = overall.length ? overall : runs
    if (picked.length) {
      source = 'agent_run'
      attempts = picked.map((r) => ({
        attemptedAt: iso(r.createdAt),
        reportGeneratedAt:
          r.status === 'SUCCESS' && Number(r.latencyMs) > 0
            ? iso(new Date(r.createdAt).getTime() + Number(r.latencyMs))
            : null,
        finishedAt: iso(r.updatedAt),
        status: r.status || null,
        jobId: null,
        reportId: r.status === 'SUCCESS' ? userId : null,
        agent: r.agent || null,
        source: 'agent_run',
      }))
    } else if (user?.createdAt) {
      attempts = [{
        attemptedAt: iso(user.createdAt),
        // updatedAt is the last save of the (single, overwritten) user
        // doc — labelled approx, not a per-attempt report timestamp.
        reportGeneratedAt: hasReport ? iso(user.updatedAt) : null,
        reportGeneratedAtIsApprox: hasReport,
        finishedAt: null,
        status: hasReport ? 'report_available' : 'no_report',
        jobId: null,
        reportId: hasReport ? userId : null,
        source: 'user_record_only',
      }]
    }
  }

  attempts.sort((a, b) => String(a.attemptedAt).localeCompare(String(b.attemptedAt)))
  return {
    attempts,
    attemptsMeta: {
      source,
      attemptCount: attempts.length,
      // ReportJob TTL 24h / AgentRun TTL 30d / one User doc per email:
      // surviving records are a lower bound, never claim exact total.
      countIsLowerBound: true,
      firstAttemptedAt: attempts[0]?.attemptedAt || null,
      lastAttemptedAt: attempts[attempts.length - 1]?.attemptedAt || null,
      lastReportGeneratedAt:
        [...attempts].reverse().find((a) => a.reportGeneratedAt)?.reportGeneratedAt || null,
      retentionNote:
        'Per-attempt history is not retained permanently: ReportJob expires after 24h, AgentRun after 30d, and User holds one overwritten record per email. Older attempts may be missing.',
    },
  }
}

export default {
  extractShipGate, extractAdminTriage, extractNeedsAdminReview, extractReportVisibility,
  evaluateShipGateForDeliver, stampShipGateOverride,
  prepDesignDataOf, resolvePrepSource, renderPrepDesignPdfBuffer,
  leadV2Flags, buildV2Dossier, buildAttempts,
}
