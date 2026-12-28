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
import { fileURLToPath } from 'node:url'
import { Worker } from 'node:worker_threads'
import { pdfRenderLimiter } from '../utils/renderCareerReportPdf.js'
import { shipGateDisposition } from '../agents/resume/validation/guardHardening.js'

const PREP_DESIGN_WORKER_PATH = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'prepDesignPdfWorker.js',
)
// buildPrepPdf tries up to 11 layout combos; healthy renders take seconds
// to tens of seconds on a small instance. Past this cap it is a spin, not
// a render — terminate the worker, never the API.
const PREP_DESIGN_TIMEOUT_MS = (() => {
  const raw = Number.parseInt(String(process.env.PREP_PDF_TIMEOUT_MS ?? ''), 10)
  return Number.isFinite(raw) ? Math.min(180000, Math.max(10000, raw)) : 90000
})()

const arr = (v) => (Array.isArray(v) ? v : [])
const numOrNull = (v) => {
  if (v === null || v === undefined || v === '') return null
  if (typeof v === 'object') {
    if (Array.isArray(v)) return null
    for (const k of ['value','score','pct','percent','percentage','points','count','total','marketMatchPct','matchPercent','atsMatchPct']) {
      const n = numOrNull(v[k]); if (n !== null) return n
    }
    return null
  }
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v !== 'string') return null
  // Round54: '0x10'/'1e3' Number() se 16/1000 asal score ban jaata tha.
  const t = v.replace(/%$/, '').trim()
  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(t)) return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}
/* Any shape -> display string. Phase/bottleneck objects
 * {id,shortName,name,stage,source} / {phase:{...}} must never reach the
 * admin UI as an object child (React error #31 dossier crash). */
export function numberOrNullOf(v) { return numOrNull(v) }
export function displayTextOf(v) {
  if (v === null || v === undefined) return ''
  if (typeof v === 'string') return v.trim()
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  // Round54: ['98765...'] phone / ['SQL','Python'] title array-join se
  // asal display ban jaata tha — array display value nahi hai.
  if (Array.isArray(v)) return ''
  if (typeof v === 'object') {
    for (const k of ['name','shortName','label','title','phase','bottleneckPhase','bottleneck','primaryBottleneck','headline','stage','text','message','summary','description','detail','value']) {
      const t = displayTextOf(v[k]); if (t) return t
    }
  }
  return ''
}
export function bottleneckTextOf(...sources) {
  for (const src of sources) { const t = displayTextOf(src); if (t) return t }
  return ''
}
/* Clamp a 0-100 score (chief-critic fix 28 Dec: LinkedIn 150 rendered
 * "150/100", ATS 150/-5 rendered as-is). Null stays null. */
export function clampScore100Of(v) {
  const n = numOrNull(v)
  return n === null ? null : Math.min(100, Math.max(0, n))
}
/* Pct value -> 0-100 integer. Strictly between 0 and 1 is a ratio
 * (0.72 -> 72, never 1%); exactly 1 stays 1 in a pct-shaped field and
 * becomes 100 only in the rate-shaped matchRate field. Clamps 0-100. */
const normalizePctOf = (n, ratioField = false) => {
  if (n === null) return null
  const pct = (n > 0 && n < 1) || (ratioField && n === 1) ? n * 100 : n
  return Math.round(Math.min(100, Math.max(0, pct)))
}
export function atsMatchPctOf(kaIn = {}) {
  const ka = kaIn && typeof kaIn === 'object' && !Array.isArray(kaIn) ? kaIn : {}
  const direct = numOrNull(ka.marketMatchPct ?? ka.matchPercent ?? ka.atsMatchPct ?? ka.coveragePct ?? ka.pct ?? null)
  if (direct !== null) return normalizePctOf(direct)
  const rate = numOrNull(ka.matchRate ?? ka.matchRatio ?? null)
  if (rate !== null) return normalizePctOf(rate, true)
  // Round54: matched ['5'] + missing true par 100% fake ATS banta tha —
  // sirf asal string skill (ya {keyword/name/skill:string}) gino.
  const skillRows = (v) => arr(v).filter((x) => (typeof x === 'string' && x.trim())
    || (x && typeof x === 'object' && !Array.isArray(x)
      && [x.keyword, x.name, x.skill].some((s) => typeof s === 'string' && s.trim())))
  const pick = (...keys) => {
    for (const k of keys) if (ka[k] !== undefined && ka[k] !== null) return ka[k]
    return undefined
  }
  const provenRaw = pick('matchedInExperience','provenInExperience','evidencedInWork','proven','matchedKeywords','matchedSkills','matched')
  const missingRaw = pick('missingFromResume','missingKeywords','missingHardSkills','missing')
  // Garbage-type field = denominator unknown, 100% fake nahi — honest null.
  if ((provenRaw !== undefined && !Array.isArray(provenRaw))
    || (missingRaw !== undefined && !Array.isArray(missingRaw))) return null
  const proven = skillRows(provenRaw)
  const missing = skillRows(missingRaw)
  return proven.length + missing.length > 0 ? Math.round((proven.length / (proven.length + missing.length)) * 100) : null
}

/** Ship gate may live top-level (joinedBackend) or inside the rewrite
 *  quality gate (reportGeneration/fullResumeRewrite). Merge every
 *  copy: first-wins let an unblocked top/prep copy shadow a blocked
 *  nested gate (verify7 audit), understating reasons in admin. */
export function extractShipGate(aiReport = {}) {
  const r = aiReport || {}
  const gates = [
    r.shipGate,
    r.prep?.shipGate,
    r.rewriteQualityGate?.shipGate,
    r.resume_agent?.rewriteQualityGate?.shipGate,
    r.qualityGate?.shipGate,
  ].filter((g) => g && typeof g === 'object')
  if (!gates.length) return null
  const reasons = [...new Set(gates.flatMap((g) =>
    arr(g.reasons).map((x) => displayTextOf(x)).filter(Boolean)))]
  // Legacy gate blocked with no reasons = unclassified hold for
  // resume/prep; the report still ships. Known small reasons are
  // reclassified here so an old blocked=true copy can never hold
  // delivery for a small fault (repair-weightage, 28 Dec Lane C).
  if (!reasons.length && gates.some((g) => Boolean(g.blocked)))
    reasons.push('unclassified_legacy_block')
  const disposition = shipGateDisposition(reasons, {
    repairAttempted: gates.some((g) => g.repairAttempted === true) ? true
      : gates.some((g) => g.repairAttempted === false) ? false : null,
    fallbackAttempted: gates.some((g) => g.fallbackAttempted === true) ? true
      : gates.some((g) => g.fallbackAttempted === false) ? false : null,
  })
  return {
    ...disposition,
    label: disposition.resumeHeld
      ? 'Safety flag — report ships, resume/prep held'
      : disposition.flagged ? 'Needs review — delivery allowed' : null,
    action: disposition.action,
  }
}

export function extractAdminTriage(aiReport = {}) {
  const r = aiReport || {}
  // Highest-priority copy wins; a routine top-level copy must not
  // shadow an urgent nested triage (same mirror fault as ship gate).
  const copies = [
    r.adminTriage,
    r.rewriteQualityGate?.adminTriage,
    r.resume_agent?.rewriteQualityGate?.adminTriage,
    r.qualityGate?.adminTriage,
  ].filter((t) => t && typeof t === 'object')
  if (!copies.length) return null
  const rank = { urgent: 3, review: 2, routine: 1 }
  return copies.sort((a, b) =>
    ((rank[b.priority] || 0) - (rank[a.priority] || 0))
    || ((Number(b.score) || 0) - (Number(a.score) || 0)))[0]
}

export function extractNeedsAdminReview(aiReport = {}) {
  const r = aiReport || {}
  // OR across every mirror, never first-boolean-wins: verify7 shipped
  // top-level false over nested true + triage urgent + blocked gate,
  // and the admin queue filter read false. Null only when no copy
  // carries any signal (old report: honestly not known).
  const triage = extractAdminTriage(r)
  const gate = extractShipGate(r)
  const signals = [
    r.needsAdminReview,
    r.rewriteQualityGate?.needsAdminReview,
    r.resume_agent?.rewriteQualityGate?.needsAdminReview,
    r.qualityGate?.needsAdminReview,
    triage?.needsAdminReview,
    gate ? gate.flagged : undefined,
  ].filter((v) => typeof v === 'boolean')
  if (!signals.length) return null
  return signals.some(Boolean)
}

/**
 * Deliver/unlock decision — report poori bane, yahi priority hai.
 * Quality/ship gate candidate report KABHI nahi rokega. Small fault
 * = admin flag only, resume/prep bhi jayegi. Sirf true safety fault
 * resume/prep hold karega (explicit override se release); caller
 * warning ko admin flag ke roop mein record karta hai.
 */
export function evaluateShipGateForDeliver(user, body = {}) {
  const gate = extractShipGate(user?.aiReport || {})
  // Report/unlock: ALWAYS allowed, safety included — candidate and
  // report are never wasted. Resume/prep: held only on a safety
  // remainder, released by explicit admin override. Small faults
  // and needsAdminReview hold nothing (admin flag only).
  const override = Boolean(gate?.resumeHeld && body?.overrideShipGate === true)
  const resumeAllowed = !gate?.resumeHeld || override
  return {
    allowed: true,
    reportAllowed: true,
    resumeAllowed,
    prepAllowed: resumeAllowed,
    resumeHeld: Boolean(gate?.resumeHeld) && !override,
    prepHeld: Boolean(gate?.prepHeld) && !override,
    override,
    shipGate: gate,
    warning: gate?.flagged ? {
      kind: 'ship_gate_warning',
      reasons: gate.reasons,
      safetyReasons: gate.safetyReasons,
      smallFaultReasons: gate.smallFaultReasons,
      action: gate.resumeHeld && !override
        ? 'Report candidate ko jayegi; safety reason par resume/prep held hai — admin fix kare ya explicit override de.'
        : 'Quality/ship gate ne issue flag kiya hai, par report/resume/prep candidate ko jayegi — gate sirf admin flag hai, block nahi.',
    } : null,
  }
}

export function stampShipGateOverride(user, gate, now = new Date()) {
  user.adminShipGateOverrideAt = now
  // Round57: reasons [['a','b']]/true/object map(String) se 'a,b'/'true'/'[object Object]' admin record mein jaata tha.
  user.adminShipGateOverride = { at: now, reasons: arr(gate?.reasons).filter((r) => typeof r === 'string') }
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
 *  read the buffer, always clean up. Admin-only callers.
 *  Worker thread + hard timeout (27 Dec 2026 second freeze): the pdfkit
 *  design render used to run synchronously on the main thread, so one
 *  pathological prep document froze the whole backend — /health/live
 *  dead, admin skeleton, zero error logs. In a worker the parent
 *  hard-terminates on timeout and the API stays up; callers already treat
 *  a prep-PDF failure as non-fatal (deliver) or a 500 (admin preview). */
function runPrepDesignWorker(designData, outPath) {
  return new Promise((resolve, reject) => {
    const startedAt = Date.now()
    console.log('[PrepDesignPdfRender] start (worker thread)')
    let worker
    try {
      worker = new Worker(PREP_DESIGN_WORKER_PATH, {
        workerData: { designData, outPath },
        resourceLimits: { maxOldGenerationSizeMb: 256 },
      })
    } catch (err) {
      reject(err)
      return
    }
    let settled = false
    const finish = (fn, value) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      void worker.terminate().catch(() => {})
      fn(value)
    }
    const timer = setTimeout(() => {
      console.error(
        `[PrepDesignPdfRender] TIMEOUT after ${PREP_DESIGN_TIMEOUT_MS}ms — worker terminated, API unaffected`,
      )
      finish(reject, new Error(`Prep design PDF render timed out after ${PREP_DESIGN_TIMEOUT_MS}ms`))
    }, PREP_DESIGN_TIMEOUT_MS)
    if (typeof timer.unref === 'function') timer.unref()
    worker.once('message', (msg) => {
      if (msg?.ok) {
        console.log(`[PrepDesignPdfRender] done in ${Date.now() - startedAt}ms`)
        finish(resolve, msg)
      } else {
        finish(reject, new Error(msg?.error || 'Prep design PDF render failed in worker'))
      }
    })
    worker.once('error', (err) => finish(reject, err))
    worker.once('exit', (code) => {
      if (!settled && code !== 0) {
        finish(reject, new Error(`Prep design PDF worker exited with code ${code}`))
      }
    })
  })
}

export async function renderPrepDesignPdfBuffer(designData) {
  return pdfRenderLimiter.run(async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crafture-prep-'))
    const outPath = path.join(dir, 'prep.pdf')
    try {
      const result = await runPrepDesignWorker(designData, outPath)
      const buffer = fs.readFileSync(outPath)
      return { buffer, pages: result?.pages ?? null, validation: result?.validation ?? null }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
}

/**
 * Report visibility (Point 10, 27 Dec 2026 IST): the admin queue shows
 * which report was made by the real LLM, which by template, which diagnosis
 * failed/fell back. Flags were already being made (usedTemplate, adminFlags,
 * synthesisSummaryGate, diagnosis isFallback/status) but were not reaching
 * admin. No field in an old report = honest null
 * ('not known'), never an invented false. Template flag severity
 * is 'review', not 'urgent' (alarm-fatigue guard).
 * Rollback flag: ADMIN_VISIBILITY_FLAGS=off -> old behaviour.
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
  const collect = (flags) => arr(flags).forEach((f) => { if (typeof f?.kind === 'string' && f.kind) flagKinds.add(f.kind) })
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
    label: 'Report made from template (LLM failed) — read before sending' })
  if (diagnosisFlag) reasons.push({ kind: 'diagnosis_fallback_or_failed', severity: 'review',
    label: `Diagnosis ${diagnosisStatus || 'fallback'} — check whether the bottleneck is the real cause` })
  if (synthesisGate && (synthesisGate.flags?.length || synthesisGate.rolledBack)) {
    reasons.push({ kind: 'synthesis_summary_flag', severity: 'review',
      label: 'Overview summary gate flag — read the first page before sending' })
  }
  if (linkedinTruthIssueCount > 0) reasons.push({ kind: 'linkedin_truth_issues', severity: 'review',
    label: `LinkedIn truth issue ${linkedinTruthIssueCount} — check the false part` })
  if (flagKinds.has('jd_free_analysis_failed')) reasons.push({ kind: 'jd_free_analysis_failed', severity: 'review',
    label: 'JD free analysis failed (paid is off) — the bucket may be old/thin' })
  return {
    templateUsed, // true | false | null (old report: not known)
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
    // blocked = resume/prep safety hold only; flagged = any reason.
    shipGateBlocked: Boolean(gate?.blocked),
    shipGateFlagged: Boolean(gate?.flagged),
    resumeHeld: Boolean(gate?.resumeHeld),
    prepHeld: Boolean(gate?.prepHeld),
    reportShips: true,
    shipGateLabel: gate?.resumeHeld
      ? 'Safety flag — report ships, resume/prep held'
      : gate?.flagged ? 'Quality flag — delivery allowed' : null,
    deliveryAllowed: true,
    shipGateReasons: gate?.reasons || [],
    shipGateSafetyReasons: gate?.safetyReasons || [],
    shipGateSmallFaultReasons: gate?.smallFaultReasons || [],
    needsAdminReview: extractNeedsAdminReview(r) === true,
    reportStale: Boolean(user?.reportStaleAt),
    reportStaleAt: user?.reportStaleAt || null,
    prepStatus: r.prep?.status || (prepDesignDataOf(user) ? 'design_ready_pending_admin_send' : null),
  }
  if (!adminVisibilityEnabled()) return base // rollback: old shape
  const vis = extractReportVisibility(r)
  return {
    ...base,
    // Template/diagnosis flags in the admin queue (Point 10). needsAdminReview
    // also rises on review so the old filter catches these; not urgent.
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

  const proven = arr(ka.matchedInExperience || ka.provenInExperience || ka.evidencedInWork || ka.proven || ka.matchedKeywords || ka.matchedSkills || ka.matched)
  const skillsOnly = arr(ka.skillsOnlyUnverified || ka.skillsOnly)
  const missing = arr(ka.missingFromResume || ka.missingKeywords || ka.missingHardSkills || ka.missing)
  const wallFromSkills = ra.categorizedSkills
    ? Object.values(ra.categorizedSkills).flat().filter(Boolean).length
    : null
  const marketMatchPct = atsMatchPctOf(ka)

  const truthIssues = arr(la.truthIssues)
  const linkedinDataAvailable =
    typeof la.dataAvailable === 'boolean'
      ? la.dataAvailable
      : numOrNull(la.score) !== null || truthIssues.length > 0
  const recommendedHeadline = displayTextOf(
    arr(r.optimizedHeadlines)[0] ||
    arr(la.optimizedHeadlines)[0] ||
    la.optimizations?.headline?.recommended ||
    la.recommendedHeadline ||
    null
  ) || null
  const bottleneckPhase = bottleneckTextOf(
    bottleneck?.phase, bottleneck, r.bottleneck_phase, r.detectedPhase,
    r.phase, r.funnel_phase_90d, dyn.diagnosis?.bottleneck, dyn.diagnosis?.phase
  ) || null

  return {
    shipGate: extractShipGate(r),
    visibility: adminVisibilityEnabled() ? extractReportVisibility(r) : null,
    adminTriage: extractAdminTriage(r),
    needsAdminReview: extractNeedsAdminReview(r),
    adminShipGateOverrideAt: user?.adminShipGateOverrideAt || null,
    reportStale: Boolean(user?.reportStaleAt),
    reportStaleAt: user?.reportStaleAt || null,
    commentResponse: displayTextOf(r.commentResponse || bottleneck?.commentResponse || dyn.diagnosis?.commentResponse) || null,
    candidateComment: displayTextOf(r.candidateComment || dyn.candidateComment) || null,
    diagnosis: {
      summary: displayTextOf(bottleneck?.summary || bottleneck?.diagnosis || dyn.diagnosis?.bottleneck?.summary) || null,
      /* String, never the raw object — admin renders this as a child. */
      bottleneck: bottleneckPhase,
      bottleneckPhase,
      source: displayTextOf(bottleneck?.diagnosis_source || bottleneck?.source) || null,
      isFallback: Boolean(bottleneck?.isFallback),
    },
    bottleneckPhase,
    atsMatchPct: marketMatchPct,
    score_breakdown: r.score_breakdown || null,
    keyword_alignment: {
      proven,
      skillsOnly,
      missing,
      skillsWallCount: numOrNull(ka.skillsWallCount) ?? wallFromSkills,
      marketMatchPct,
      atsMatchPct: marketMatchPct,
    },
    linkedin: {
      score: linkedinDataAvailable ? clampScore100Of(la.score) : null,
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
          r.status === 'SUCCESS' && typeof r.latencyMs === 'number' && Number.isFinite(r.latencyMs) && r.latencyMs > 0
            ? iso(new Date(r.createdAt).getTime() + r.latencyMs)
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
