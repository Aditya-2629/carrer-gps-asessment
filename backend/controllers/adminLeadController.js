/**
 * Admin Lead Controller — Enterprise Talent Monetization Pipeline
 *
 * Implements:
 * - Real-time Intent Scoring (0–100) from ATS gaps, scores, and recency
 * - Automated Lead Categorization (COACHING_HOT vs RECRUITER_READY)
 * - Personalized Outreach Script generation (Email & WhatsApp hooks)
 * - Pipeline Stage tracking (new -> contacted -> scheduled -> converted -> placed)
 * - CSV Streaming Export
 * - Candidate Dossier "God Mode" deep payload & bullet override
 */

import { csvCell } from '../utils/csvEscape.js'
import nodemailer from 'nodemailer'
import User from '../models/User.js'
import AgentRun from '../models/AgentRun.js'
import ReportJob from '../models/ReportJob.js'
import LlmCallLog from '../models/LlmCallLog.js'
import AppSettings, { getGlobalSettings, invalidateGlobalSettingsCache, DEFAULT_MESSAGE_TEMPLATES, normalizeSocialLinksConfig } from '../models/AppSettings.js'
import { buildCandidateResumeDocx } from '../services/docxResumeService.js'
import { isR2Configured, uploadToR2 } from '../services/r2StorageService.js'
import { sendResendEmail, sendCandidateUnlockedEmail, resolvePublicFrontendUrl } from '../utils/adminEmails.js'
import { generateInterviewPrepDoc } from '../services/prepDocGenerator.js'
import { renderPrepDocPdfBuffer } from '../utils/renderPrepDocPdf.js'
import { DEFAULT_PRICING, getEffectiveUsdToInrRate } from '../utils/costTracker.js'
import {
  buildV2Dossier, evaluateShipGateForDeliver, stampShipGateOverride,
  extractShipGate, leadV2Flags, resolvePrepSource, renderPrepDesignPdfBuffer,
  buildAttempts, displayTextOf, bottleneckTextOf, atsMatchPctOf, numberOrNullOf, clampScore100Of,
} from '../services/adminV2View.js'
import { recordError } from '../services/errorTracking.js'
import { buildAdminUpdatedResume } from '../utils/adminUpdatedResume.js'
import { adminCacheGet, adminCacheSet, adminCacheInvalidate, adminCacheGetStale } from '../utils/adminCache.js'
import { cascadeDeleteCandidateData } from '../utils/candidateDeletion.js' // Round20 poora PII cascade
import { canonicalOverallScore, CANONICAL_SCORE_SELECT } from '../utils/unlockedQualityFixes.js'
import { resolveCanonicalIdentity, isFunnelUnknown } from '../utils/canonicalIdentity.js'

/** Attempts (exact timestamps) for a set of raw user docs, keyed by id.
 *  One ReportJob query for the page; AgentRun fallback only for users
 *  with no surviving job (24h TTL). See buildAttempts for honesty rules. */
async function attemptsByUserId(rawUsers = [], prefetched = null) {
  const ids = rawUsers.map((u) => u._id).filter(Boolean)
  const jobsByUser = new Map()
  const runsByUser = new Map()
  if (ids.length) {
    const jobs = prefetched?.jobs ?? await ReportJob.find({ userId: { $in: ids } })
      .select('_id userId status createdAt updatedAt')
      .sort({ createdAt: 1 })
      .lean()
      .catch(() => [])
    for (const j of jobs) {
      const k = String(j.userId)
      if (!jobsByUser.has(k)) jobsByUser.set(k, [])
      jobsByUser.get(k).push(j)
    }
    const noJobIds = ids.filter((id) => !jobsByUser.has(String(id)))
    if (noJobIds.length) {
      const runs = prefetched?.runs
        ? prefetched.runs.filter((r) => noJobIds.some((id) => String(id) === String(r.userId)))
        : await AgentRun.find({ userId: { $in: noJobIds } })
          .select('_id userId agent status latencyMs createdAt updatedAt')
          .sort({ createdAt: 1 })
          .limit(1000)
          .lean()
          .catch(() => [])
      for (const r of runs) {
        const k = String(r.userId)
        if (!runsByUser.has(k)) runsByUser.set(k, [])
        runsByUser.get(k).push(r)
      }
    }
  }
  const out = new Map()
  for (const u of rawUsers) {
    out.set(String(u._id), buildAttempts({
      user: u,
      reportJobs: jobsByUser.get(String(u._id)) || [],
      agentRuns: runsByUser.get(String(u._id)) || [],
    }))
  }
  return out
}

const INR_PER_USD = 94

function computeRunUsd(run) {
  if (typeof run?.cost?.estimatedUsd === 'number' && run.cost.estimatedUsd > 0) {
    return run.cost.estimatedUsd
  }
  const inTok = Number(run?.cost?.inputTokens || 0)
  const outTok = Number(run?.cost?.outputTokens || 0)
  if (inTok <= 0 && outTok <= 0) return 0
  const rates = DEFAULT_PRICING.models[String(run?.model || '').toLowerCase().trim()] || DEFAULT_PRICING.models.default
  return (inTok * rates.input + outTok * rates.output) / 1_000_000
}

export const STAGE_CATEGORY_MAP = {
  FULL_RESUME_REWRITE: 'resume',
  RESUME_QA_CRITIC: 'resume',
  RESUME_AUDIT: 'resume',
  RESUME: 'resume',
  // Parser is its own ledger stage (27 Dec 2026): AI parser calls were
  // stored as RESUME-PARSING (hyphen) and missed this map, so the stage
  // breakdown total never matched the run total.
  RESUME_PARSING: 'parser',
  'RESUME-PARSING': 'parser',
  LINKEDIN_SYNTHESIS: 'linkedin',
  LINKEDIN_AUDIT: 'linkedin',
  LINKEDIN: 'linkedin',
  THOUGHT_LEADERSHIP: 'linkedin',
  UNIFIED_SYNTHESIS: 'synthesis',
  MARKET_JD_DYNAMIC_ANALYSIS: 'synthesis',
  BATCH_1SHOT_JD_EXTRACTION: 'synthesis',
  REPORT_SYNTHESIS: 'synthesis',
  REPORT_GENERATION: 'synthesis',
  ASSESSMENT_REPORT: 'synthesis',
  DYNAMIC_DIAGNOSIS: 'synthesis',
  FINAL_SYNTHESIS: 'synthesis',
  SYNTHESIS: 'synthesis',
  ACTION_PLAN_GENERATION: 'actionPlan',
  DYNAMIC_ACTION_PLAN: 'actionPlan',
  ACTION_PLAN: 'actionPlan',
  ACTIONPLAN: 'actionPlan',
  REPORT_CHATBOT: 'chatbot',
  CAREER_CHATBOT: 'chatbot',
  INTERVIEW_PREP_DOC: 'prep',
}

// Every stage must land in a named category — an unmapped stage kept its
// raw key and the visible stage total stopped matching the run total.
export function categorizeStage(rawStage) {
  const key = String(rawStage || 'UNIFIED_SYNTHESIS').trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_')
  if (STAGE_CATEGORY_MAP[key]) return STAGE_CATEGORY_MAP[key]
  if (/PARSING|PARSER/.test(key)) return 'parser'
  if (/ACTION_PLAN/.test(key)) return 'actionPlan'
  if (/LINKEDIN|THOUGHT_LEADERSHIP/.test(key)) return 'linkedin'
  if (/CHATBOT|CHAT_/.test(key)) return 'chatbot'
  if (/PREP/.test(key)) return 'prep'
  if (/DECISION|JEV|TRIAGE/.test(key)) return 'decision'
  if (/RESUME|BULLET|WRITER|REWRITE|CRITIC|QUALITY/.test(key)) return 'resume'
  if (/SYNTHESIS|REPORT|DIAGNOSIS|MARKET_JD|JD_/.test(key)) return 'synthesis'
  return 'other'
}

export const emptyStageBreakdown = () => ({
  resume: 0, parser: 0, linkedin: 0, synthesis: 0, actionPlan: 0,
  chatbot: 0, prep: 0, decision: 0, other: 0,
})

function normalizeStageBreakdown(rawBd = {}) {
  const out = emptyStageBreakdown()
  if (!rawBd || typeof rawBd !== 'object') return out
  for (const [k, v] of Object.entries(rawBd)) {
    const usd = Number(v || 0)
    if (!Number.isFinite(usd) || usd <= 0) continue
    const cat = categorizeStage(k)
    out[cat] = Number((out[cat] + usd).toFixed(5))
  }
  return out
}

// Token/call detail (27 Dec admin audit): the old numeric costBreakdown
// stays as it is (rollback-safe); the detail goes in separate fields.
// Rollback flag: ADMIN_COST_DETAIL=off -> detail null, the old shape.
export const adminCostDetailEnabled = () =>
  !['0', 'false', 'no', 'off'].includes(String(process.env.ADMIN_COST_DETAIL || 'on').trim().toLowerCase())

async function aggregateCostByUserIds(userIds = [], prefetched = null) {
  const totalMap = new Map()
  const openrouterMap = new Map()
  const breakdownMap = new Map()
  const detailMap = new Map()
  const tokenMap = new Map()
  const callMap = new Map()
  if (!userIds.length) return { totalMap, openrouterMap, breakdownMap, detailMap, tokenMap, callMap }

  // If cost detail fails, the leads list should not fall.
  const [logs, runs] = prefetched
    ? [prefetched.logs || [], prefetched.runs || []]
    : await Promise.all([
      LlmCallLog.find({ userId: { $in: userIds } })
        .select('userId stage provider costUsd promptTokens completionTokens totalTokens')
        .lean()
        .catch(() => []),
      AgentRun.find({ userId: { $in: userIds } })
        .select('userId cost model')
        .lean()
        .catch(() => []),
    ])

  for (const log of logs) {
    const key = String(log.userId)
    const usd = Number(log.costUsd || 0)
    totalMap.set(key, (totalMap.get(key) || 0) + usd)
    if (log.provider === 'openrouter') {
      openrouterMap.set(key, (openrouterMap.get(key) || 0) + usd)
    }
    const stageCat = categorizeStage(log.stage)
    const bd = breakdownMap.get(key) || emptyStageBreakdown()
    bd[stageCat] = Number(((bd[stageCat] || 0) + usd).toFixed(5))
    breakdownMap.set(key, bd)
    const prompt = Number(log.promptTokens || 0) || 0
    const completion = Number(log.completionTokens || 0) || 0
    const tokens = Number(log.totalTokens || 0) || (prompt + completion)
    const detail = detailMap.get(key) || {}
    const d = detail[stageCat] || { costUsd: 0, tokens: 0, promptTokens: 0, completionTokens: 0, callCount: 0 }
    d.costUsd = Number((d.costUsd + usd).toFixed(5)); d.tokens += tokens
    d.promptTokens += prompt; d.completionTokens += completion; d.callCount += 1
    detail[stageCat] = d; detailMap.set(key, detail)
    const tu = tokenMap.get(key) || { promptTokens: 0, completionTokens: 0, totalTokens: 0 }
    tu.promptTokens += prompt; tu.completionTokens += completion; tu.totalTokens += tokens
    tokenMap.set(key, tu)
    const cc = callMap.get(key) || { total: 0 }
    cc[stageCat] = (cc[stageCat] || 0) + 1; cc.total += 1
    callMap.set(key, cc)
  }

  for (const run of runs) {
    const key = String(run.userId)
    if (!totalMap.has(key)) {
      totalMap.set(key, (totalMap.get(key) || 0) + computeRunUsd(run))
    }
  }
  return { totalMap, openrouterMap, breakdownMap, detailMap, tokenMap, callMap }
}

/** Detail fields for one candidate; nulls (honest) when no LlmCallLog
 *  rows survive or ADMIN_COST_DETAIL=off (rollback to old shape). */
function costDetailFields(agg, id) {
  if (!adminCostDetailEnabled()) return { costBreakdownDetail: null, tokenUsage: null, callCounts: null }
  const key = String(id)
  return {
    costBreakdownDetail: agg.detailMap?.get(key) || null,
    tokenUsage: agg.tokenMap?.get(key) || null,
    callCounts: agg.callMap?.get(key) || null,
  }
}

// PERF (27 Dec 2026): selecting all of 'answers' brought, with every lead,
// answers.linkedinData (scraped LinkedIn blob, ~324KB/65 leads) and
// aiReport.user_answers, its duplicate copy — a leads payload of
// 1.27MB. Only the small subfields that list/metrics actually read.
// The dossier endpoint loads the full doc separately; that is untouched.
const LEAD_USER_SELECT = [
  'email', 'isVerified', 'createdAt', 'updatedAt', 'resumeName', 'linkedinUrl',
  'answers.name', 'answers.phone', 'answers.phoneSkipped', 'answers.targetRole', 'answers.currentRole',
  'answers.location', 'answers.yoe', 'answers.experienceYears', 'answers.yearsOfExperience',
  'answers.experience', 'answers.leadPipeline', 'answers.callBooked',
  'aiReport.canonicalIdentity', 'aiReport.target_role', 'aiReport.user_answers.phoneSkipped',
  'reportUnlocked', 'unlockedAt', 'deliveredAt', 'callBooked', 'callBookedAt', 'accessGrant',
  'pipelineStage', 'adminNotes', 'followUpDate',
  'totalCostUsd', 'totalCostInr', 'costBreakdown',
  'aiReport.career_health_score', 'aiReport.score', 'aiReport.heroScore', 'aiReport.gps_score', 'aiReport.primary_bottleneck',
  ...CANONICAL_SCORE_SELECT, // Lane C: purana report bhi canonical restamp ho
  'aiReport.phase', 'aiReport.funnel_phase_90d', 'aiReport.detectedPhase', 'aiReport.funnel_stages.bottleneckStageId', 'aiReport.effectiveSpecialization', 'aiReport.experience_years',
  'aiReport.resume_agent.dashboard.score', 'aiReport.resume_agent.candidateSnapshot',
  'aiReport.resume_agent.keywordAlignment.missingKeywords', 'aiReport.resume_agent.keywordAlignment.missingFromResume', 'aiReport.resume_agent.keywordAlignment.missingHardSkills',
  'aiReport.resume_agent.keywordAlignment.matchedKeywords', 'aiReport.resume_agent.keywordAlignment.matchedSkills',
  'aiReport.resume_agent.keywordAlignment.matchedInExperience', 'aiReport.resume_agent.keywordAlignment.skillsOnlyUnverified',
  'aiReport.resume_agent.keywordAlignment.marketMatchPct', 'aiReport.resume_agent.keywordAlignment.matchPercent',
  'aiReport.resume_agent.keywordAlignment.atsMatchPct', 'aiReport.resume_agent.keywordAlignment.skillsWallCount',
  'aiReport.keyword_alignment', 'aiReport.keywordAlignment', 'aiReport.primaryBottleneck', 'aiReport.bottleneck_phase',
  'aiReport.resume_json.target_role', 'aiReport.resume_json.candidate',
  'aiReport.linkedin_agent.score', 'aiReport.linkedin_agent.crossAudit.discrepancies', 'aiReport.linkedin_agent.discrepancyReport.discrepancies',
  // V2 flags only (small subpaths, never the whole aiReport doc)
  'aiReport.shipGate', 'aiReport.needsAdminReview', 'aiReport.adminTriage',
  'aiReport.rewriteQualityGate.shipGate', 'aiReport.rewriteQualityGate.needsAdminReview',
  // Every ship-gate/triage mirror extractShipGate merges — list must
  // not read clear while dossier (full doc) reads held.
  'aiReport.prep.shipGate', 'aiReport.qualityGate.shipGate',
  'aiReport.resume_agent.rewriteQualityGate.shipGate',
  'aiReport.resume_agent.rewriteQualityGate.needsAdminReview',
  'aiReport.qualityGate.needsAdminReview',
  'aiReport.rewriteQualityGate.adminTriage',
  'aiReport.resume_agent.rewriteQualityGate.adminTriage',
  'aiReport.qualityGate.adminTriage', 'reportStaleAt',
  'aiReport.prep.status',
  // Point 10 visibility: template/diagnosis flags up to the queue (small subpaths)
  'aiReport.usedTemplate', 'aiReport.degraded', 'aiReport.adminFlags',
  'aiReport.telemetry.usedTemplate', 'aiReport.telemetry.degraded', 'aiReport.telemetry.synthesisSummaryGate',
  'aiReport.synthesisSummaryGate', 'aiReport.action_plan.usedTemplate', 'aiReport.action_plan.adminFlags',
  // NOTE: the aiReport.primary_bottleneck parent is already selected above;
  // selecting its sub-paths (isFallback/diagnosis_status) again made
  // MongoDB throw "Path collision" -> the leads list always 500.
  'aiReport.dynamic_diagnosis.status', 'aiReport.linkedin_agent.truthIssues',
  'resumeJson.target_role', 'resumeJson.name', 'resumeJson.candidate', 'resumeJson.location', 'resumeJson.contact',
  'resumeJson.experiences', 'resumeJson.experience', 'resumeJson.totalExperienceYears', 'resumeJson.years_of_experience',
].join(' ')

// ─── Helper: Calculate Intent Score & Lead Metadata ─────────────────────────

const asObj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {})
const asStr = (v) => (typeof v === 'string' && v.trim() ? v : null)

export const UNKNOWN_FUNNEL_BOTTLENECK_MSG = "Application funnel metrics not provided — we'll map this together during your strategy call."

export function resolveAdminBottleneckText(mergedAns = {}, ...sources) {
  if (isFunnelUnknown(mergedAns)) return UNKNOWN_FUNNEL_BOTTLENECK_MSG
  return bottleneckTextOf(...sources) || null
}

function calculateLeadMetrics(user) {
  user = asObj(user)
  const r = asObj(user.aiReport)
  const ra = asObj(r.resume_agent)
  const dash = asObj(ra.dashboard)
  const la = asObj(r.linkedin_agent)
  const rj = asObj(user.resumeJson || r.resume_json)
  const candidate = asObj(rj.candidate)
  const answers = asObj(user.answers)
  const email = asStr(user.email) || ''

  const candidateName =
    asStr(candidate.name) ||
    asStr(asObj(ra.candidateSnapshot).name) ||
    asStr(answers.name) ||
    asStr(user.resumeName)?.replace(/\.[^.]+$/, '').replace(/[_-]/g, ' ') ||
    email.split('@')[0] ||
    'Unknown'

  const firstName = candidateName.trim().split(/\s+/)[0] || 'there'

  // Explicit user-entered targetRole ALWAYS beats parsed resume fallback
  const targetRole =
    asStr(answers.targetRole) ||
    asStr(user.targetRole) ||
    asStr(rj.target_role) ||
    asStr(asObj(ra.candidateSnapshot).targetRole) ||
    'Software Professional'

  // Lane C (admin 75 vs candidate 69): lead list/dossier/pitch/CSV
  // candidate wala hi canonical number padhe. Canonical na bane
  // (partial report) tabhi legacy fallback, dash score kabhi overall
  // ka substitute nahi.
  const overallScore = canonicalOverallScore(r)
  const resumeScore = numberOrNullOf(dash.score)
  const linkedinScore = clampScore100Of(la.score)

  // Discrepancies between Resume & LinkedIn
  const discrepancies = la.crossAudit?.discrepancies || la.discrepancyReport?.discrepancies || []
  const discrepancyCount = Array.isArray(discrepancies) ? discrepancies.length : 0

  // Missing Skills
  const rawMissing = [
    ...(Array.isArray(ra.keywordAlignment?.missingKeywords) ? ra.keywordAlignment.missingKeywords : []),
    ...(Array.isArray(ra.keywordAlignment?.missingFromResume) ? ra.keywordAlignment.missingFromResume : []),
    ...(Array.isArray(ra.keywordAlignment?.missingHardSkills) ? ra.keywordAlignment.missingHardSkills : []),
  ]
  const topMissingSkills = Array.from(
    new Set(
      rawMissing
        .map((s) => (typeof s === 'string' ? s : s?.keyword || s?.name || '').trim())
        .filter((s) => s.length >= 2)
    )
  ).slice(0, 5)

  // Matched Skills
  const rawMatched = [
    ...(Array.isArray(ra.keywordAlignment?.matchedKeywords) ? ra.keywordAlignment.matchedKeywords : []),
    ...(Array.isArray(ra.keywordAlignment?.matchedSkills) ? ra.keywordAlignment.matchedSkills : []),
  ]
  const topMatchedSkills = Array.from(
    new Set(
      rawMatched
        .map((s) => (typeof s === 'string' ? s : s?.keyword || s?.name || '').trim())
        .filter((s) => s.length >= 2)
    )
  ).slice(0, 5)

  // Recency Calculation
  const createdAt = user.createdAt ? new Date(user.createdAt) : new Date()
  const hoursSinceCreation = Math.max(0, (Date.now() - createdAt.getTime()) / (1000 * 60 * 60))

  // Intent Score (0–100): Weighted pain + engagement + recency
  let intentScore = 35 // Base

  // 1. Pain multiplier: Lower ATS score = Higher urgency for paid resume rewrite
  if (overallScore !== null) {
    if (overallScore < 60) intentScore += 30
    else if (overallScore < 75) intentScore += 22
    else if (overallScore < 85) intentScore += 12
    else intentScore += 5
  } else {
    intentScore += 15
  }

  // 2. Market gaps: missing high-demand keywords indicates candidate is stuck
  intentScore += Math.min(20, topMissingSkills.length * 4)

  // 3. Recency: hot leads contacted within 48h convert 3x higher
  if (hoursSinceCreation <= 24) intentScore += 25
  else if (hoursSinceCreation <= 72) intentScore += 18
  else if (hoursSinceCreation <= 168) intentScore += 10
  else intentScore += 4

  // 4. Verification & Asset complete
  if (user.isVerified) intentScore += 5
  if (user.resumeName || user.resumeData) intentScore += 5

  intentScore = Math.min(99, Math.max(15, Math.round(intentScore)))

  // Lead Tier:
  // RECRUITER_READY: Strong score (>=78) -> Ready for agency placement / employer submit
  // COACHING_HOT: Gaps detected (<78) -> Prime candidate for paid Career GPS coaching / rewrite
  const leadTier =
    (overallScore !== null && overallScore >= 78) || (resumeScore !== null && resumeScore >= 80)
      ? 'RECRUITER_READY'
      : 'COACHING_HOT'

  // CRM Pipeline Stage
  const pipeline = user.answers?.leadPipeline || {}
  const leadStage = user.pipelineStage || pipeline.stage || 'new'
  const leadNotes = user.adminNotes !== undefined && user.adminNotes !== '' ? user.adminNotes : (pipeline.notes || '')
  const lastContactedAt = pipeline.lastContactedAt || null

  // Outreach Scripts
  let personalizedPitch = ''
  let whatsappPitch = ''

  if (leadTier === 'RECRUITER_READY') {
    const verifiedStack = topMatchedSkills.slice(0, 3).join(', ') || 'modern engineering systems'
    // Honest score (28 Dec lane B): RECRUITER_READY can trigger on
    // resumeScore alone with no canonical overall — never invent 82.
    // Score phrase only with the real canonical number; no invented
    // hiring-partner match claim either.
    const scorePhrase = overallScore !== null
      ? `scored ${overallScore}/100 for ${targetRole} on Career GPS`
      : `came out strong for ${targetRole} on Career GPS`
    personalizedPitch = `Hi ${firstName}, your verified profile ${scorePhrase}! With your background in ${verifiedStack}, you look ready for recruiter screens. Are you open to exploring roles this week?`
    whatsappPitch = `Hi ${firstName}, your ${targetRole} profile ${scorePhrase}. Open to a quick intro call?`
  } else {
    const missingStr = topMissingSkills.slice(0, 3).join(', ') || 'high-frequency market tools'
    personalizedPitch = `Hi ${firstName}, I reviewed your Career GPS assessment for ${targetRole}. You have solid foundational experience, but your resume is currently missing key high-demand keywords (${missingStr}) required by ATS filters. Our team can help bridge these gaps and improve recruiter visibility. Would you be open to a quick 10-minute strategy review?`
    whatsappPitch = `Hi ${firstName}, saw your Career GPS assessment for ${targetRole}. Noticed a quick keyword fix (${topMissingSkills[0] || 'market alignment'}) that will boost recruiter screens. Open to a 5-min chat?`
  }

  return {
    id: String(user._id),
    userId: String(user._id),
    name: candidateName,
    candidateName,
    firstName,
    email: user.email,
    // Phase 6R item 2: same canonical identity as candidate/PDF —
    // user yoe/location win, current != target, phoneSkipped = no phone.
    ...(() => {
      const id = resolveCanonicalIdentity({ answers, user, resumeJson: rj, report: r })
      const phoneSkipped = Boolean(id.phoneSkipped)
      const phone = phoneSkipped ? null : (id.phone || null)
      const phoneStatus = phoneSkipped ? 'skipped' : (phone ? 'provided' : 'missing')
      return {
        phone,
        phoneSkipped,
        phoneStatus,
        ...(phoneSkipped ? { whatsappUrl: null } : {}),
        currentRole: id.currentRole,
        targetGoal: id.targetGoal,
        location: id.location,
        jobTitle: id.currentRole || '',
        yoe: id.yearsOfExperience != null ? `${id.yearsOfExperience} yrs` : null,
        yearsOfExperience: id.yearsOfExperience,
        canonicalIdentity: { ...id, phone, phoneSkipped, phoneStatus },
      }
    })(),
    targetRole,
    atsScore: overallScore,
    overallScore,
    resumeScore,
    linkedinScore,
    /* String only: r.phase may be {id,shortName,name,stage,source} — an
     * object here crashed dossier tabs (React #31) and blanked Candidates. */
    bottleneckPhase: resolveAdminBottleneckText(
      { ...(r.user_answers || {}), ...answers },
      r.primary_bottleneck?.phase, r.primaryBottleneck?.phase, r.primary_bottleneck, r.primaryBottleneck, r.bottleneck_phase, r.detectedPhase, r.phase, r.funnel_phase_90d
    ),
    atsMatchPct: atsMatchPctOf(ra.keywordAlignment || r.keyword_alignment || r.keywordAlignment || {}),
    detectedPhase: resolveAdminBottleneckText(
      { ...(r.user_answers || {}), ...answers },
      r.detectedPhase, r.phase, r.funnel_phase_90d, r.primary_bottleneck?.phase, r.primary_bottleneck
    ),
    effectiveSpecialization: displayTextOf(r.effectiveSpecialization || r.inferredSpecialization) || null,
    // PERF: never the scraped LinkedIn blob in a list response
    // (strip it even for full-doc callers like updateLeadStage).
    answers: (() => { const a = { ...(user.answers || {}) }; delete a.linkedinData; return a })(),
    funnelStages: r.funnel_stages
      ? { bottleneckStageId: r.funnel_stages.bottleneckStageId ?? null }
      : null,
    reportUnlocked: Boolean(user.reportUnlocked),
    accessGrant: user.accessGrant || null,
    unlockedAt: user.unlockedAt || null,
    deliveredAt: user.deliveredAt || null,
    callBooked: Boolean(user.callBooked || leadStage === 'call_booked' || leadStage === 'scheduled' || user.answers?.callBooked),
    callBookedAt: user.callBookedAt || null,
    followUpDate: user.followUpDate || null,
    discrepancyCount,
    missingSkills: topMissingSkills,
    topMissingSkills,
    matchedSkills: topMatchedSkills,
    topMatchedSkills,
    intentScore,
    tier: leadTier,
    leadTier,
    pipelineStage: leadStage,
    leadStage,
    adminNotes: leadNotes,
    leadNotes,
    lastContactedAt,
    hasResume: Boolean(user.resumeName || user.resumeData),
    hasReport: Boolean(user.aiReport && (user.aiReport.career_health_score || user.aiReport.score || user.aiReport.resume_agent)),
    linkedinUrl: user.linkedinUrl || candidate.linkedin || null,
    pitches: {
      email: personalizedPitch,
      whatsapp: whatsappPitch,
    },
    personalizedPitch,
    whatsappPitch,
    createdAt: user.createdAt,
    // Phase 6C: expose canonical run telemetry cleanly (no stage double-counting)
    latencyMs: (() => {
      const t = r.telemetry || {}
      // Prefer full generation total latency over partial sub-step (singlePassLatencyMs)
      const total = Number(
        t.totalLatencyMs ?? r.totalLatencyMs ??
        t.wallClockMs ?? r.wallClockMs ??
        t.totalDurationMs ?? r.totalDurationMs ??
        ra.telemetry?.totalLatencyMs ??
        t.durationMs ?? t.elapsedMs ?? r.latencyMs ??
        ra.telemetry?.latencyMs ?? t.latencyMs ??
        t.singlePassLatencyMs
      )
      return Number.isFinite(total) && total > 0 ? total : null
    })(),
    shipGateAudit: r.rewriteQualityGate?.shipGate?.shipGateAudit || ra.rewriteQualityGate?.shipGate?.shipGateAudit || null,
    weaveWiring: r.rewriteQualityGate?.weaveWiring || ra.rewriteQualityGate?.weaveWiring || r.weaveWiring || null,
    synthesisFallbackReason: r.telemetry?.synthesisFallbackReason ?? r.synthesisFallbackReason ?? null,
    synthesisPrimaryFailReason: r.telemetry?.synthesisPrimaryFailReason ?? r.synthesisPrimaryFailReason ?? null,
    budgetLedger: Array.isArray(r.rewriteQualityGate?.budgetLedger) ? r.rewriteQualityGate.budgetLedger : (Array.isArray(r.budgetLedger) ? r.budgetLedger : null),
    geminiCalls: Number.isFinite(Number(r.telemetry?.geminiCalls)) ? Number(r.telemetry.geminiCalls) : 0,
    ...leadV2Flags(user),
  }
}


// One bad/old lead record should not make the whole list 500: show that lead
// in a minimal shape, and the other leads normally.
export function safeCalculateLeadMetrics(user) {
  try {
    return calculateLeadMetrics(user)
  } catch (err) {
    console.error('[AdminLeadController] lead metrics failed for one record:', err?.message)
    const u = asObj(user)
    return {
      id: String(u._id || ''), userId: String(u._id || ''),
      name: asStr(u.email) || 'Unknown', candidateName: asStr(u.email) || 'Unknown',
      firstName: 'there', email: asStr(u.email) || '', phone: '', jobTitle: '', yoe: null,
      targetRole: 'Software Professional', atsScore: null, overallScore: null,
      resumeScore: null, linkedinScore: null, bottleneckPhase: null, detectedPhase: null,
      effectiveSpecialization: null, answers: {}, funnelStages: null,
      reportUnlocked: Boolean(u.reportUnlocked), accessGrant: u.accessGrant || null,
      unlockedAt: u.unlockedAt || null, deliveredAt: u.deliveredAt || null,
      callBooked: Boolean(u.callBooked), callBookedAt: u.callBookedAt || null,
      followUpDate: u.followUpDate || null, discrepancyCount: 0,
      missingSkills: [], topMissingSkills: [], matchedSkills: [], topMatchedSkills: [],
      intentScore: 15, tier: 'COACHING_HOT', leadTier: 'COACHING_HOT',
      pipelineStage: 'new', leadStage: 'new', adminNotes: '', leadNotes: '',
      lastContactedAt: null, hasResume: Boolean(u.resumeName), hasReport: false,
      linkedinUrl: asStr(u.linkedinUrl), pitches: { email: '', whatsapp: '' },
      personalizedPitch: '', whatsappPitch: '', createdAt: u.createdAt || null,
      metricsError: true,
    }
  }
}

// ─── GET /api/admin/leads ───────────────────────────────────────────────────

export async function listLeads(req, res) {
  let leadsCacheKey = null
  try {
    const page = Math.min(1000, Math.max(1, parseInt(req.query.page, 10) || 1)) // Round10 huge skip DoS cap
    const limit = Math.min(100, Math.max(5, parseInt(req.query.limit, 10) || 20))
    const { tier, stage, role, q, sort = 'newest' } = req.query

    // PERF (27 Dec CRM-slow): Overview polls leads?limit=100 every 15s and
    // CRM fetches the same list; uncached, each call paid 2-3 sequential
    // Mongo round-trips (~330ms each, DB is far from the server). 15s
    // cache keyed by the exact query; lead mutations invalidate below.
    // Round45: component mein ':' ghus ke dusre filter ki key se takraata tha
    // (tier='a:b',stage='c' === tier='a',stage='b:c') — admin ko galat leads
    // list cached milti thi. Har component encode, takraav band.
    leadsCacheKey = `leads:${page}:${limit}:${[tier, stage, role, q, sort].map((v, i) => encodeURIComponent(String(v || '').slice(0, [40, 60, 100, 100, 40][i]))).join(':')}` // Round29 caps
    const cachedLeads = adminCacheGet(leadsCacheKey, 30 * 1000)
    if (cachedLeads) return res.status(200).json(cachedLeads)

    // Round15 filter bug: q/role/stage teeno ek hi query.$or share karte
    // the — role q ke saath OR ho jaata tha (AND hona chahiye tha) aur
    // stage='new' q/role ko poora overwrite kar deta tha, CRM galat leads
    // dikhata tha. Ab har filter apna $and clause. q/role length cap bhi
    // (uncapped regex Mongo CPU), stage sirf string (object query band).
    const andClauses = []
    const qStr = typeof q === 'string' ? q.trim().slice(0, 100) : ''
    if (qStr) {
      const escaped = qStr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      andClauses.push({ $or: [{ email: new RegExp(escaped, 'i') }, { resumeName: new RegExp(escaped, 'i') }] })
    }
    const roleStr = typeof role === 'string' ? role.trim().slice(0, 100) : ''
    if (roleStr && roleStr !== 'ALL') {
      const roleEscaped = roleStr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      andClauses.push({ $or: [
        { 'aiReport.resume_json.target_role': new RegExp(roleEscaped, 'i') },
        { 'resumeJson.target_role': new RegExp(roleEscaped, 'i') },
        { 'answers.targetRole': new RegExp(roleEscaped, 'i') },
      ] })
    }
    const stageStr = typeof stage === 'string' ? stage.slice(0, 60) : ''
    if (stageStr && stageStr !== 'ALL') {
      // Round81: canonical pipelineStage bhi dekho — re-submit par
      // answers overwrite se leadPipeline ud jaata tha aur stage
      // filter updated lead ko dhoondh hi nahi paata tha.
      if (stageStr === 'new') {
        andClauses.push({ $or: [
          { pipelineStage: 'new' },
          { pipelineStage: { $exists: false } },
          { 'answers.leadPipeline.stage': 'new' },
        ] })
      } else if (stageStr === 'scheduled' || stageStr === 'call_booked') {
        andClauses.push({ $or: [
          { pipelineStage: { $in: ['scheduled', 'call_booked'] } },
          { 'answers.leadPipeline.stage': { $in: ['scheduled', 'call_booked'] } },
        ] })
      } else {
        andClauses.push({ $or: [
          { pipelineStage: stageStr },
          { 'answers.leadPipeline.stage': stageStr },
        ] })
      }
    }
    const query = andClauses.length ? { $and: andClauses } : {}

    const canPaginateInDb = (!tier || tier === 'ALL') && (sort === 'newest' || sort === 'oldest')
    let total = 0
    let paginatedLeads = []
    let userCostMap = new Map()
    let userBreakdownMap = new Map()
    let rawUserById = new Map()

    if (canPaginateInDb) {
      const sortSpec = { createdAt: sort === 'oldest' ? 1 : -1 }
      const [countRes, pageUsers] = await Promise.all([
        User.countDocuments(query),
        User.find(query)
          .select(LEAD_USER_SELECT)
          .sort(sortSpec)
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
      ])
      total = countRes
      userCostMap = new Map(pageUsers.map((u) => [String(u._id), Number(u.totalCostUsd || 0)]))
      userBreakdownMap = new Map(pageUsers.map((u) => [String(u._id), u.costBreakdown || {}]))
      rawUserById = new Map(pageUsers.map((u) => [String(u._id), u]))
      paginatedLeads = pageUsers.map(safeCalculateLeadMetrics)
    } else {
      // Round15: tier/score-sort path poori User collection (heavy
      // LEAD_USER_SELECT) ek array mein load karta tha — admin poll par
      // 512MB instance OOM class jaise-jaise candidates badhen. Ab cursor
      // stream: ek doc ek baar, sirf chhota computed lead + cost rakho;
      // page ke raw docs neeche ek query se (attempts ke liye).
      let computedLeads = []
      for await (const u of User.find(query).select(LEAD_USER_SELECT).lean().cursor()) {
        userCostMap.set(String(u._id), Number(u.totalCostUsd || 0))
        userBreakdownMap.set(String(u._id), u.costBreakdown || {})
        computedLeads.push(safeCalculateLeadMetrics(u))
      }
      if (tier && tier !== 'ALL') {
        computedLeads = computedLeads.filter((lead) => lead.leadTier === tier)
      }
      computedLeads.sort((a, b) => {
        if (sort === 'intent_desc') return (b.intentScore || 0) - (a.intentScore || 0)
        if (sort === 'score_asc') return (a.overallScore || 0) - (b.overallScore || 0)
        if (sort === 'score_desc') return (b.overallScore || 0) - (a.overallScore || 0)
        if (sort === 'oldest') return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      })
      total = computedLeads.length
      paginatedLeads = computedLeads.slice((page - 1) * limit, page * limit)
      const pageIds = paginatedLeads.map((l) => l.id).filter(Boolean)
      if (pageIds.length) {
        const pageRaw = await User.find({ _id: { $in: pageIds } }).select(LEAD_USER_SELECT).lean().catch(() => [])
        rawUserById = new Map(pageRaw.map((u) => [String(u._id), u]))
      }
    }
    // One parallel enrichment batch: cost logs, agent runs (shared by the
    // cost aggregate AND the attempts fallback — AgentRun was queried
    // twice), report jobs and FX. Previously attempts ran ReportJob then
    // AgentRun sequentially after the cost batch: an extra round-trip.
    const leadIds = paginatedLeads.map((l) => l.id)
    const [logs, runs, jobs, fx] = await Promise.all([
      leadIds.length
        ? LlmCallLog.find({ userId: { $in: leadIds } })
          .select('userId stage provider costUsd promptTokens completionTokens totalTokens')
          .lean().catch(() => [])
        : [],
      leadIds.length
        ? AgentRun.find({ userId: { $in: leadIds } })
          .select('_id userId agent status latencyMs cost model createdAt updatedAt')
          .sort({ createdAt: 1 }).lean().catch(() => [])
        : [],
      leadIds.length
        ? ReportJob.find({ userId: { $in: leadIds } })
          .select('_id userId status createdAt updatedAt')
          .sort({ createdAt: 1 }).lean().catch(() => [])
        : [],
      getEffectiveUsdToInrRate(),
    ])
    const [costAgg, attemptsMap] = await Promise.all([
      aggregateCostByUserIds(leadIds, { logs, runs }),
      attemptsByUserId(
        paginatedLeads.map((l) => rawUserById.get(l.id)).filter(Boolean),
        { jobs, runs },
      ),
    ])
    const { totalMap: costMap, openrouterMap, breakdownMap } = costAgg
    const inrPerUsd = fx.rate
    const leadsWithCost = paginatedLeads.map((l) => {
      const aggCost = costMap.get(l.id) || 0
      const savedCost = userCostMap.get(l.id) || 0
      const costUsd = Number(Math.max(aggCost, savedCost).toFixed(5))
      const costInr = Number((costUsd * inrPerUsd).toFixed(2))
      const openrouterCostUsd = Number((openrouterMap.get(l.id) || 0).toFixed(5))
      const openrouterCostInr = Number((openrouterCostUsd * inrPerUsd).toFixed(2))
      const savedBd = userBreakdownMap.get(l.id) || {}
      const aggBd = breakdownMap.get(l.id) || {}
      const costBreakdown = Object.keys(aggBd).length > 0 ? aggBd : normalizeStageBreakdown(savedBd)
      return {
        ...l,
        costUsd,
        aiCostUsd: costUsd,
        openrouterCostUsd,
        costInr,
        aiCostInr: costInr,
        openrouterCostInr,
        costBreakdown,
        ...costDetailFields(costAgg, l.id),
        attempts: attemptsMap.get(l.id)?.attempts || [],
        attemptsMeta: attemptsMap.get(l.id)?.attemptsMeta || null,
      }
    })

    return res.status(200).json(adminCacheSet(leadsCacheKey, {
      success: true,
      total,
      page,
      pages: Math.ceil(total / limit) || 1,
      leads: leadsWithCost,
    }))
  } catch (err) {
    console.error('[AdminLeadController] listLeads error:', err)
    const staleLeads = leadsCacheKey ? adminCacheGetStale(leadsCacheKey) : null
    if (staleLeads) return res.status(200).json({ ...staleLeads, stale: true })
    return res.status(500).json({ success: false, message: 'Failed to retrieve leads.' })
  }
}

// ─── GET /api/admin/leads/stats ─────────────────────────────────────────────

export async function getLeadStats(_req, res) {
  try {
    const cached = adminCacheGet('leads-stats')
    if (cached) return res.status(200).json(cached)
    // Round14: unbounded User.find({}) + computed array dono poori
    // collection memory mein laate the (admin overview poll par bhi).
    // Cursor se ek-ek lead ginna hai — stats poore, memory bounded.
    let totalLeadsCount = 0
    let coachingHotLeads = 0
    let recruiterReadyLeads = 0
    let totalIntent = 0

    // Round81: follow_up/unlocked/call_booked/lost yahan the hi nahi —
    // woh leads 'new' mein gin jaate the, stage badalne par bhi
    // Overview pipeline numbers nahi hilte the.
    const stages = {
      new: 0,
      contacted: 0,
      scheduled: 0,
      call_booked: 0,
      follow_up: 0,
      unlocked: 0,
      converted: 0,
      placed: 0,
      lost: 0,
    }

    const phaseCounts = { 1: 0, 2: 0, 3: 0, 4: 0 }
    for await (const userDoc of User.find({}).select(LEAD_USER_SELECT).lean().cursor()) {
      const lead = safeCalculateLeadMetrics(userDoc)
      totalLeadsCount++
      if (lead.leadTier === 'COACHING_HOT') coachingHotLeads++
      if (lead.leadTier === 'RECRUITER_READY') recruiterReadyLeads++
      totalIntent += lead.intentScore || 0

      const st = lead.leadStage || 'new'
      if (stages[st] !== undefined) {
        stages[st]++
      } else {
        stages.new++
      }

      const pStr = String(lead.detectedPhase || lead.bottleneckPhase || '')
      if (/phase\s*1|resume\s*->\s*screen|ats/i.test(pStr)) phaseCounts[1]++
      else if (/phase\s*2|screen\s*->\s*tech/i.test(pStr)) phaseCounts[2]++
      else if (/phase\s*3|tech\s*->\s*final/i.test(pStr)) phaseCounts[3]++
      else if (/phase\s*4|final\s*->\s*offer/i.test(pStr)) phaseCounts[4]++
    }

    const phaseBottlenecks = [
      { phaseId: 1, label: 'Phase 1: Resume -> Screen', count: phaseCounts[1] },
      { phaseId: 2, label: 'Phase 2: Screen -> Tech', count: phaseCounts[2] },
      { phaseId: 3, label: 'Phase 3: Tech -> Final', count: phaseCounts[3] },
      { phaseId: 4, label: 'Phase 4: Final -> Offer', count: phaseCounts[4] },
    ]

    const totalLeads = totalLeadsCount
    const avgIntentScore = totalLeads > 0 ? Math.round(totalIntent / totalLeads) : 0
    const convertedOrPlaced = stages.converted + stages.placed + stages.scheduled
    const conversionRate = totalLeads > 0 ? `${((convertedOrPlaced / totalLeads) * 100).toFixed(1)}%` : '0.0%'

    return res.status(200).json(adminCacheSet('leads-stats', {
      success: true,
      totalLeads,
      coachingHotLeads,
      recruiterReadyLeads,
      stages,
      phaseBottlenecks,
      avgIntentScore,
      conversionRate,
    }))
  } catch (err) {
    console.error('[AdminLeadController] getLeadStats error:', err)
    return res.status(500).json({ success: false, message: 'Failed to load lead stats.' })
  }
}

// ─── PATCH /api/admin/leads/:id ─────────────────────────────────────────────

export async function updateLeadStage(req, res) {
  try {
    const { id } = req.params
    const { pipelineStage, stage, adminNotes, notes, followUpDate, callBooked, name, email, phone, targetRole } = req.body || {}
    const nextStage = pipelineStage ?? stage

    const validStages = ['new', 'call_booked', 'follow_up', 'unlocked', 'converted', 'lost', 'contacted', 'scheduled', 'placed']
    if (nextStage && !validStages.includes(nextStage)) {
      return res.status(400).json({ success: false, message: `Invalid stage. Must be one of: ${validStages.join(', ')}` })
    }

    const user = await User.findById(id)
    if (!user) {
      return res.status(404).json({ success: false, message: 'Candidate user not found.' })
    }

    user.answers = user.answers || {}

    // Round16 caps + email shape: uncapped CRM fields + invalid/duplicate
    // email seedha save par 500 (duplicate key) deta tha, honest 400 nahi.
    if (typeof name === 'string' && name.trim()) {
      user.name = name.trim().slice(0, 120)
      user.answers.name = user.name
    }
    if (typeof email === 'string' && email.trim()) {
      const cleanEmail = email.trim().toLowerCase().slice(0, 254)
      if (!/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(cleanEmail)) {
        return res.status(400).json({ success: false, message: 'A valid email address is required.' })
      }
      if (cleanEmail !== user.email) {
        const clash = await User.findOne({ email: cleanEmail }).select('_id').lean()
        if (clash && String(clash._id) !== String(user._id)) {
          return res.status(409).json({ success: false, message: 'Another candidate already uses this email.' })
        }
      }
      user.email = cleanEmail
    }
    if (typeof phone === 'string') {
      user.answers.phone = phone.trim().slice(0, 32)
    }
    if (typeof targetRole === 'string' && targetRole.trim()) {
      user.targetRole = targetRole.trim().slice(0, 120)
      user.answers.targetRole = user.targetRole
    }

    if (nextStage) user.pipelineStage = nextStage
    const nextNotes = adminNotes !== undefined ? adminNotes : notes
    if (nextNotes !== undefined) user.adminNotes = String(nextNotes).slice(0, 5000)
    if (followUpDate !== undefined) {
      const parsedFollowUp = followUpDate ? new Date(followUpDate) : null
      if (parsedFollowUp && Number.isNaN(parsedFollowUp.getTime())) {
        return res.status(400).json({ success: false, message: 'Follow-up date is not a valid date.' })
      }
      user.followUpDate = parsedFollowUp
    }
    if (typeof callBooked === 'boolean') {
      user.callBooked = callBooked
      if (callBooked && !user.callBookedAt) user.callBookedAt = new Date()
    } else if (nextStage === 'call_booked' || nextStage === 'scheduled') {
      user.callBooked = true
      if (!user.callBookedAt) user.callBookedAt = new Date()
    }

    const existingPipeline = user.answers.leadPipeline || {}

    user.answers.leadPipeline = {
      ...existingPipeline,
      stage: nextStage || user.pipelineStage || existingPipeline.stage || 'new',
      notes: nextNotes !== undefined ? String(nextNotes).slice(0, 5000) : (existingPipeline.notes || ''),
      lastContactedAt:
        nextStage === 'contacted' || nextStage === 'scheduled' || nextStage === 'call_booked' || nextStage === 'follow_up'
          ? new Date()
          : existingPipeline.lastContactedAt,
      updatedAt: new Date(),
    }

    user.markModified('answers')
    await user.save()

    adminCacheInvalidate('leads:'); adminCacheInvalidate('leads-stats')
    return res.status(200).json({
      success: true,
      message: 'Lead pipeline metadata updated successfully.',
      lead: calculateLeadMetrics(user),
      leadPipeline: user.answers.leadPipeline,
    })
  } catch (err) {
    console.error('[AdminLeadController] updateLeadStage error:', err)
    return res.status(500).json({ success: false, message: 'Failed to update lead pipeline.' })
  }
}

export async function deleteLead(req, res) {
  try {
    const { id } = req.params
    const user = await User.findByIdAndDelete(id)
    if (!user) {
      return res.status(404).json({ success: false, message: 'Candidate not found.' })
    }
    // Round20: sirf AgentRun nahi — ReportJob/VisitorSession/coupon/
    // cost-identity/R2 resume sab cascade (candidateDeletion.js).
    await cascadeDeleteCandidateData([id], [user.resumeR2Key, ...(user.deliveryR2Keys || [])], [user.email]) // Round23 delivery docx bhi // Round21 email-draft sessions bhi
    adminCacheInvalidate('leads:'); adminCacheInvalidate('leads-stats')
    return res.status(200).json({ success: true, deletedId: id })
  } catch (err) {
    console.error('[AdminLeadController] deleteLead error:', err)
    return res.status(500).json({ success: false, message: 'Failed to delete candidate.' })
  }
}

// ─── GET /api/admin/leads/export.csv ────────────────────────────────────────

export async function exportLeadsCsv(req, res) {
  try {
    const users = await User.find({})
      .sort({ createdAt: -1 })
      .limit(5000) // Round13: unbounded find memory; users export jaisa hi cap
      .select(LEAD_USER_SELECT)
      .lean()

    const leads = users.map(safeCalculateLeadMetrics)

    // Build CSV
    const headers = [
      'Candidate Name',
      'Email',
      'Target Role',
      'Overall ATS Score',
      'Resume Score',
      'LinkedIn Score',
      'Lead Tier',
      'Pipeline Stage',
      'Intent Score',
      'Top Missing Skills',
      'Top Matched Skills',
      'LinkedIn URL',
      'Created At',
      'Lead Notes',
    ]

    const csvEscape = (val) => csvCell(String(val ?? '').replace(/[\r\n]+/g, ' ')) // Round9 formula-safe

    const rows = leads.map((l) => [
      csvEscape(l.candidateName),
      csvEscape(l.email),
      csvEscape(l.targetRole),
      csvEscape(l.overallScore ?? '—'),
      csvEscape(l.resumeScore ?? '—'),
      csvEscape(l.linkedinScore ?? '—'),
      csvEscape(l.leadTier),
      csvEscape(l.leadStage),
      csvEscape(l.intentScore),
      csvEscape(l.topMissingSkills.join(', ')),
      csvEscape(l.topMatchedSkills.join(', ')),
      csvEscape(l.linkedinUrl ?? ''),
      csvEscape(l.createdAt ? new Date(l.createdAt).toISOString() : ''),
      csvEscape(l.leadNotes),
    ])

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n')

    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', `attachment; filename="career_gps_leads_${new Date().toISOString().slice(0, 10)}.csv"`)
    return res.status(200).send(csvContent)
  } catch (err) {
    console.error('[AdminLeadController] exportLeadsCsv error:', err)
    return res.status(500).json({ success: false, message: 'Failed to export leads CSV.' })
  }
}

// ─── GET /api/admin/leads/:id/dossier ───────────────────────────────────────

export async function getCandidateDossier(req, res) {
  try {
    const { id } = req.params
    const user = await User.findById(id).select('-resumeData').lean()
    if (!user) {
      return res.status(404).json({ success: false, message: 'Candidate not found.' })
    }

    const leadInfo = calculateLeadMetrics(user)
    const aiReport = user.aiReport || {}
    const ra = aiReport.resume_agent || {}
    const la = aiReport.linkedin_agent || {}
    const dash = ra.dashboard || {}

    // Side-by-side: Resume vs LinkedIn comparison data
    const resumeProfile = {
      name: leadInfo.candidateName,
      targetRole: leadInfo.targetRole,
      summary: user.resumeJson?.summary || ra.candidateSnapshot?.summary || '',
      experiences: user.resumeJson?.experiences || user.resumeJson?.experience || [],
      skills: user.resumeJson?.skills || [],
      education: user.resumeJson?.education || [],
    }

    const linkedinProfile = {
      url: user.linkedinUrl || null,
      headline: la.profile?.headline || user.linkedinData?.headline || '',
      summary: la.profile?.summary || user.linkedinData?.about || '',
      experiences: la.profile?.experiences || user.linkedinData?.positions || [],
      skills: la.profile?.skills || user.linkedinData?.skills || [],
      activitySignals: la.activitySignals || user.linkedinActivitySignals || null,
    }

    // Bullet audit list with Jev triage statuses
    const rawAudit = dash.bulletAudit || ra.bulletAudit || []
    // Pointer retention: admin FULL list se padhega, showcase teaser
    // list se nahi (Alekya: showcase 9, full 28 — admin ko 25% dikhta tha).
    const fullRewrites = ra.allBulletRewrites || ra.fullBulletRewrites
      || aiReport.allBulletRewrites || aiReport.fullBulletRewrites || []
    const rawRewrites = fullRewrites.length ? fullRewrites
      : (ra.bulletRewrites || ra.tailoredBullets || [])
    const auditSource = rawAudit.length ? rawAudit : rawRewrites

    const bullets = auditSource.map((b, idx) => {
      const matchedRewrite = rawRewrites.find(
        (rw) => (b.bulletId && rw.bulletId === b.bulletId)
          || rw.originalText === (b.text || b.originalText)
          || rw.original === (b.text || b.originalText || b.original)
      )
      return {
        bulletId: b.bulletId || `bullet_${idx + 1}`,
        section: b.section || 'experience',
        roleOrProject: b.role || b.company || b.title || 'Work Experience',
        originalText: b.text || b.originalText || '',
        status: b.status || (b.issues?.length > 0 ? 'Fix' : 'Pass'), // Pass, Warn, Fix
        issue: b.issue || b.diagnosis || (b.issues && b.issues[0]?.message) || null,
        proposedRewrite: matchedRewrite?.proposedRewrite || matchedRewrite?.rewrittenText
          || matchedRewrite?.rewrite || matchedRewrite?.suggestedRewrite
          || b.proposedRewrite || b.rewrite || b.rewritten || null,
        whyItMatters: b.whyItMatters || matchedRewrite?.whyItMatters || null,
        anatomy: b.anatomy || b.tags || b.signals || null,
        isOverriddenByAdmin: Boolean(matchedRewrite?.isOverriddenByAdmin),
        addedMetrics: matchedRewrite?.addedMetrics || b.addedMetrics || [],
        addedKeywords: matchedRewrite?.addedKeywords || b.addedKeywords || [],
      }
    })

    // Target alignment: Matched vs Missing
    const keywordAlignment = {
      targetRole: leadInfo.targetRole,
      matchRate: ra.keywordAlignment?.matchPercent || 70,
      matchedSkills: leadInfo.topMatchedSkills,
      missingSkills: leadInfo.topMissingSkills,
      allMatched: ra.keywordAlignment?.matchedKeywords || [],
      allMissing: ra.keywordAlignment?.missingKeywords || [],
    }

    // Discrepancies
    const discrepancies = la.crossAudit?.discrepancies || la.discrepancyReport?.discrepancies || []

    // LinkedIn Studio Audit
    const laOpt = la.optimizations || {}
    const linkedinAudit = {
      score: leadInfo.linkedinScore,
      url: linkedinProfile.url,
      currentHeadline: linkedinProfile.headline,
      recommendedHeadline:
        laOpt.headline?.recommended ||
        laOpt.headlineRewrite ||
        la.recommendedHeadline ||
        linkedinProfile.headline ||
        '',
      aboutAudit:
        laOpt.about?.recommended ||
        laOpt.aboutRewrite ||
        laOpt.summary?.recommended ||
        la.aboutAudit ||
        linkedinProfile.summary ||
        '',
      experienceFeedback: laOpt.experience || la.experienceFeedback || [],
      skillsFeedback: laOpt.skills || la.skillsFeedback || [],
      bannerFeedback: laOpt.banner || laOpt.visuals || null,
      activitySignals: linkedinProfile.activitySignals,
      discrepancies,
    }

    // Original vs Updated ATS Resume JSON for Diff Viewer
    const originalResumeJson = user.resumeJson || resumeProfile
    // Preview = canonical par full rewrites applied (pehle canonical
    // original hi preview tha: 0/28 applied). Metrics/highlight/sections saath.
    const shipped = aiReport.shippedReport || ra.shippedResume || null
    const updatedResumeJson = buildAdminUpdatedResume({
      canonical: ra.canonicalResume || ra.tailoredResume || {},
      original: originalResumeJson || {},
      rewrites: (Array.isArray(shipped?.bullets) && shipped.bullets.length)
        ? shipped.bullets
        : (rawRewrites.length ? rawRewrites : bullets),
      summaryRewrite: shipped?.summary
        || ra.summaryOptimization?.shippedSummary || aiReport.summaryOptimization?.shippedSummary
        || ra.summaryOptimization?.rewrittenSummary || aiReport.summaryOptimization?.rewrittenSummary
        || ra.summaryRewrite || ra.rewrittenSummary || '',
      categorizedSkills: (shipped?.skillsWall && Object.keys(shipped.skillsWall).length ? shipped.skillsWall : null)
        || ra.categorizedSkills || ra.skillsWall || aiReport.categorizedSkills || null,
      candidate: {
        name: leadInfo.candidateName, targetRole: leadInfo.targetRole,
        email: user.email, phone: leadInfo.phone,
        linkedin: user.linkedinUrl || '',
      },
    })

    // 4-Phase / Agent Scorecards (honest null when unassessed — never coerce to 0)
    const phases = [
      { name: 'Career Health', score: leadInfo.overallScore ?? null, summary: displayTextOf(aiReport.primary_bottleneck?.headline || aiReport.primary_bottleneck) },
      { name: 'Resume Lab', score: leadInfo.resumeScore ?? null, summary: dash.gradeLabel || '' },
      { name: 'LinkedIn Studio', score: leadInfo.linkedinScore ?? null, summary: linkedinProfile.activitySignals?.recencyTier || '' },
      { name: 'Intent Score', score: leadInfo.intentScore ?? null, summary: leadInfo.leadTier || '' },
    ]

    const [costAgg, fx] = await Promise.all([
      aggregateCostByUserIds([user._id]),
      getEffectiveUsdToInrRate(),
    ])
    const { totalMap: costMap, openrouterMap, breakdownMap } = costAgg
    const costUsd = Number(Math.max(costMap.get(String(user._id)) || 0, Number(user.totalCostUsd || 0)).toFixed(5))
    const costInr = Number((costUsd * fx.rate).toFixed(2))
    const openrouterCostUsd = Number((openrouterMap.get(String(user._id)) || 0).toFixed(5))
    const openrouterCostInr = Number((openrouterCostUsd * fx.rate).toFixed(2))
    const savedBd = user.costBreakdown || {}
    const aggBd = breakdownMap.get(String(user._id)) || {}
    const costBreakdown = Object.keys(aggBd).length > 0 ? aggBd : normalizeStageBreakdown(savedBd)
    const apifyCostUsd = Math.max(0, Number((costUsd - openrouterCostUsd).toFixed(5)))
    const apifyCostInr = Math.max(0, Number((apifyCostUsd * fx.rate).toFixed(2)))
    const costDetail = costDetailFields(costAgg, user._id)
    const llmInvocations = Number(
      Object.entries(costBreakdown || {})
        .filter(([k]) => k !== 'apify')
        .reduce((sum, [, v]) => sum + (Number(v?.calls) || 0), 0)
    )
    // Single source of truth for LLM cost (OpenRouter only — Apify ALWAYS separate)
    const costLedger = {
      costUsd: openrouterCostUsd,
      costInr: openrouterCostInr,
      invocations: llmInvocations,
      geminiCalls: Number(leadInfo.geminiCalls ?? 0),
      model: aiReport?.telemetry?.actualModel || 'openai/gpt-oss-120b',
      rateInrPerUsd: fx.rate,
      apifyCostUsd,
      apifyCostInr,
      combinedTotalUsd: costUsd,
      combinedTotalInr: costInr,
      source: 'openrouter_llm_ledger',
    }
    const leadWithCost = {
      ...leadInfo,
      costUsd: openrouterCostUsd,
      aiCostUsd: openrouterCostUsd,
      openrouterCostUsd,
      costInr: openrouterCostInr,
      aiCostInr: openrouterCostInr,
      openrouterCostInr,
      apifyCostUsd,
      apifyCostInr,
      combinedTotalUsd: costUsd,
      combinedTotalInr: costInr,
      costLedger,
      costBreakdown,
      ...costDetail,
    }

    // Repeat-candidate score history matching same normalized email or last-10-digit phone
    const historyFilters = []
    if (user.email) {
      historyFilters.push({ email: String(user.email).trim().toLowerCase() })
    }
    const rawPhone = String(leadInfo.phone || '').replace(/\D/g, '')
    if (rawPhone.length >= 10) {
      const last10 = rawPhone.slice(-10)
      historyFilters.push({ 'answers.phone': new RegExp(`${last10}$`) })
      historyFilters.push({ 'resumeJson.candidate.phone': new RegExp(`${last10}$`) })
    }
    const priorDocs = historyFilters.length
      ? await User.find({ $or: historyFilters })
          .select(['_id answers.targetRole resumeJson.target_role aiReport.career_health_score aiReport.gps_score aiReport.score aiReport.resume_agent.dashboard.score aiReport.linkedin_agent.score createdAt', ...CANONICAL_SCORE_SELECT].join(' '))
          .sort({ createdAt: -1 })
          .limit(100) // Round18 repeat-history unbounded find band (latest 100)
          .lean()
      : []

    const scoreHistory = priorDocs.slice().reverse().map((doc) => { // Round18 latest-100 ko chronological
      const overallScore = canonicalOverallScore(doc.aiReport || {})
      return {
        _id: String(doc._id),
        targetRole: doc.answers?.targetRole || doc.resumeJson?.target_role || 'General',
        overallScore: Number.isFinite(overallScore) ? overallScore : null,
        createdAt: doc.createdAt,
      }
    })

    const ans = user.answers || {}
    const rAns = aiReport.user_answers || {}
    const fs = aiReport.shippedReport?.funnel || aiReport.canonicalNumbers?.funnel || aiReport.funnel_stages || {}
    const f90 = (ans.funnel90d && typeof ans.funnel90d === 'object') ? ans.funnel90d : {}
    const mergedAns = { ...rAns, ...ans }
    const mergedF90 = { ...f90, ...fs }
    const dossierFunnelUnknown = isFunnelUnknown(mergedAns)
    const nullIfUnknown = (v) => (dossierFunnelUnknown ? null : (v ?? null))

    const questionnaireInputs = {
      name: mergedAns.name || leadInfo.candidateName || null,
      email: user.email || mergedAns.email || null,
      phone: leadInfo.phoneSkipped ? null : (mergedAns.phone || leadInfo.phone || null),
      phoneSkipped: Boolean(leadInfo.phoneSkipped),
      phoneStatus: leadInfo.phoneStatus,
      targetRole: mergedAns.targetRole || leadInfo.targetRole || null,
      experience: leadInfo.yearsOfExperience ?? mergedAns.experience ?? mergedAns.yearsOfExperience ?? null,
      location: leadInfo.location || mergedAns.location || null,
      visaStatus: mergedAns.visa || mergedAns.visaStatus || mergedAns.workAuthorization || null,
      linkedinUrl: user.linkedinUrl || mergedAns.linkedin || mergedAns.linkedinUrl || mergedAns['linkedin-url'] || null,
      jdMatchPct: mergedAns.targetedMatchPct ?? mergedAns.jdMatchPct ?? null,
      searchMethods: Array.isArray(mergedAns.searchMethods) ? mergedAns.searchMethods : (mergedAns.searchMethods ? [mergedAns.searchMethods] : []),
      externalHelp: mergedAns.externalHelp ?? null,
      weeklyOutreach: mergedAns.outreach ?? mergedAns.outreachPerWeek ?? mergedAns.weeklyOutreach ?? null,
      monthlyReferrals: mergedAns.referralsMonth ?? mergedAns.referralsPerMonth ?? mergedAns.monthlyReferrals ?? null,
      applications90d: nullIfUnknown(mergedF90.applications90d ?? mergedAns.applications90d ?? mergedAns.apps30d),
      screens90d: nullIfUnknown(mergedF90.recruiterScreens ?? mergedF90.screens ?? mergedF90.screens90d ?? mergedAns.recruiterScreens ?? mergedAns.screens90d),
      assessments90d: nullIfUnknown(mergedF90.assessments ?? mergedF90.assessments90d ?? mergedAns.assessments ?? mergedAns.assessments90d),
      aiScreens90d: nullIfUnknown(mergedF90.aiInterviews ?? mergedF90.aiScreens90d ?? mergedAns.aiInterviews ?? mergedAns.aiScreens90d),
      liveTechnicals90d: nullIfUnknown(mergedF90.technicalRounds ?? mergedF90.technicals ?? mergedF90.liveTechnicals90d ?? mergedAns.technicalRounds),
      finalRounds90d: nullIfUnknown(mergedF90.finalRounds ?? mergedF90.finals ?? mergedF90.finalRounds90d ?? mergedAns.finalRounds),
      offers90d: nullIfUnknown(mergedF90.offers ?? mergedF90.offers90d ?? mergedAns.offers),
      offerStatus: mergedF90.joiningStatus ?? mergedAns.offerStatus ?? null,
      biggestChallenge: mergedAns.biggestChallenge ?? null,
      alreadyTried: Array.isArray(mergedAns.alreadyTried) ? mergedAns.alreadyTried : (mergedAns.alreadyTried ? [mergedAns.alreadyTried] : []),
      mainFrustration: mergedAns.frustration ?? mergedAns.mainFrustration ?? null,
      dropOffStage: mergedAns.DropOffStage ?? mergedAns.dropOffStage ?? null,
    }

    const rj = user.resumeJson || aiReport.resume_json || {}
    const sem = user.semanticProfile || aiReport.semanticProfile || {}
    const expList = Array.isArray(rj.experiences) ? rj.experiences : (Array.isArray(rj.experience) ? rj.experience : [])
    const extractedProfile = {
      location: leadInfo.location || mergedAns.location || rj.contact?.location || rj.candidate?.contact?.location || rj.location || null,
      totalExperienceYears: leadInfo.yearsOfExperience ?? rj.totalExperienceYears ?? sem.totalExperienceYears ?? null,
      inferredSpecialization: aiReport.effectiveSpecialization || aiReport.inferredSpecialization || rj.inferredSpecialization || null,
      currentTitle: leadInfo.currentRole || expList[0]?.role || expList[0]?.title || null, // never the target role
      companies: expList.map((e) => e?.company || e?.employer).filter(Boolean),
      education: Array.isArray(rj.education) ? rj.education : [],
      topSkills: Array.isArray(rj.top_skills) && rj.top_skills.length > 0
        ? rj.top_skills
        : (Array.isArray(rj.flatSkills) ? rj.flatSkills.slice(0, 15) : []),
      detectedPhase: resolveAdminBottleneckText(mergedAns, aiReport.detectedPhase, aiReport.phase, aiReport.funnel_phase_90d, aiReport.primary_bottleneck?.phase, aiReport.primary_bottleneck),
      primaryBottleneck: resolveAdminBottleneckText(mergedAns, aiReport.primary_bottleneck, aiReport.primaryBottleneck),
      targetFitVerdict: aiReport.targetFitVerdict || null,
    }
    const questionnaireAnswers = {
      setupAndProfile: {
        fullName: ans.name || leadInfo.candidateName || null,
        email: user.email || null,
        phone: leadInfo.phoneSkipped ? null : (ans.phone || leadInfo.phone || null),
      phoneSkipped: Boolean(leadInfo.phoneSkipped),
      phoneStatus: leadInfo.phoneStatus,
        targetRole: ans.targetRole || null,
        experience: ans.experience || null,
        location: ans.location || null,
        linkedinUrl: user.linkedinUrl || ans.linkedin || null,
        visaStatus: ans.visa || ans.visaStatus || null,
      },
      searchAndOutreach: {
        targetedMatchPct: ans.targetedMatchPct || null,
        searchMethods: ans.searchMethods || [],
        externalHelp: ans.externalHelp || null,
        outreachPerWeek: ans.outreach || null,
        referralsPerMonth: ans.referralsMonth || null,
      },
      funnel90d: {
        applications90d: nullIfUnknown(f90.applications90d ?? ans.applications90d ?? ans.apps30d),
        recruiterScreens: nullIfUnknown(f90.recruiterScreens ?? f90.screens ?? ans.recruiterScreens),
        assessments: nullIfUnknown(f90.assessments ?? ans.assessments),
        aiInterviews: nullIfUnknown(f90.aiInterviews ?? ans.aiInterviews),
        technicalRounds: nullIfUnknown(f90.technicalRounds ?? f90.technicals ?? ans.technicalRounds),
        finalRounds: nullIfUnknown(f90.finalRounds ?? f90.finals ?? ans.finalRounds),
        offers: nullIfUnknown(f90.offers ?? ans.offers),
        joiningStatus: f90.joiningStatus || null,
      },
      challengesAndHistory: {
        biggestChallenge: ans.biggestChallenge || null,
        alreadyTried: ans.alreadyTried || [],
        frustration: ans.frustration || null,
        dropOffStage: ans.DropOffStage || null,
      },
      rawAnswers: {
        ...ans,
        ...(leadInfo.phoneSkipped ? { phone: '' } : {}),
        leadPipeline: undefined,
        callBooked: undefined,
        linkedinData: undefined,
        linkedinActivityData: undefined,
      },
      // Round81 flat aliases: purana admin flat qa[key] padhta tha aur
      // nested shape par visa/funnel khali dikhta tha. Nested groups
      // waise ke waise, flat keys saath mein (koi data invent nahi).
      fullName: ans.name || leadInfo.candidateName || null,
      email: user.email || null,
      phone: leadInfo.phoneSkipped ? null : (ans.phone || leadInfo.phone || null),
      phoneSkipped: Boolean(leadInfo.phoneSkipped),
      phoneStatus: leadInfo.phoneStatus,
      targetRole: ans.targetRole || null,
      experience: ans.experience || null,
      location: ans.location || null,
      linkedinUrl: user.linkedinUrl || ans.linkedin || null,
      visaStatus: ans.visa || ans.visaStatus || null,
      visa: ans.visa || ans.visaStatus || null,
      sponsor: ans.sponsor || null,
      jobType: ans.jobType || null,
      jdMatchPct: ans.targetedMatchPct ?? null,
      targetedMatchPct: ans.targetedMatchPct ?? null,
      searchMethods: ans.searchMethods || [],
      externalHelp: ans.externalHelp ?? null,
      weeklyOutreach: ans.outreach ?? null,
      monthlyReferrals: ans.referralsMonth ?? null,
      applications90d: nullIfUnknown(f90.applications90d ?? ans.applications90d ?? ans.apps30d),
      recruiterScreens: nullIfUnknown(f90.recruiterScreens ?? f90.screens ?? ans.recruiterScreens),
      assessments: nullIfUnknown(f90.assessments ?? ans.assessments),
      aiInterviews: nullIfUnknown(f90.aiInterviews ?? ans.aiInterviews),
      technicalRounds: nullIfUnknown(f90.technicalRounds ?? f90.technicals ?? ans.technicalRounds),
      finalRounds: nullIfUnknown(f90.finalRounds ?? f90.finals ?? ans.finalRounds),
      offers: nullIfUnknown(f90.offers ?? ans.offers),
      offerStatus: f90.joiningStatus ?? ans.offerStatus ?? null,
      biggestChallenge: ans.biggestChallenge ?? null,
      alreadyTried: ans.alreadyTried || [],
      mainFrustration: ans.frustration ?? null,
      frustration: ans.frustration ?? null,
      dropOffStage: ans.DropOffStage ?? ans.dropOffStage ?? null,
    }

    const dossierAttempts = (await attemptsByUserId([user])).get(String(user._id)) ||
      { attempts: [], attemptsMeta: null }
    const triagePayload =
      user.aiReport?.adminTriage ||
      user.aiReport?.rewriteQualityGate?.adminTriage ||
      user.aiReport?.resume_agent?.rewriteQualityGate?.adminTriage ||
      user.aiReport?.qualityGate?.adminTriage ||
      null
    const v2 = { ...buildV2Dossier(user), attempts: dossierAttempts.attempts, attemptsMeta: dossierAttempts.attemptsMeta }

    const hasUpdatedResumePdf = Boolean(
      updatedResumeJson ||
      user.aiReport?.shippedResume ||
      user.aiReport?.resume_agent?.canonicalResume
    )
    const resolvedPdfUrl =
      user.aiReport?.updatedResumePdfUrl ||
      user.aiReport?.pdfUrl ||
      (hasUpdatedResumePdf ? `/api/admin/users/${user._id}/report` : null)

    return res.status(200).json({
      success: true,
      lead: leadWithCost,
      candidate: leadWithCost,
      phone: leadInfo.phoneSkipped ? null : (leadInfo.phone || null),
      phoneSkipped: Boolean(leadInfo.phoneSkipped),
      phoneStatus: leadInfo.phoneStatus,
      ...(leadInfo.phoneSkipped ? { whatsappUrl: null } : {}),
      updatedResumePdfUrl: resolvedPdfUrl,
      pdfUrl: resolvedPdfUrl,
      triage: triagePayload,
      questionnaireAnswers,
      questionnaireInputs,
      extractedProfile,
      costUsd: openrouterCostUsd,
      aiCostUsd: openrouterCostUsd,
      openrouterCostUsd,
      costInr: openrouterCostInr,
      aiCostInr: openrouterCostInr,
      openrouterCostInr,
      apifyCostUsd,
      apifyCostInr,
      combinedTotalUsd: costUsd,
      combinedTotalInr: costInr,
      costLedger,
      costBreakdown,
      ...costDetail,
      scoreHistory,
      phases,
      resumeProfile,
      linkedinProfile,
      linkedinAudit,
      originalResumeJson,
      updatedResumeJson,
      discrepancies,
      autopsy: {
        headline: linkedinProfile.headline,
        isConsistent: discrepancies.length === 0,
        findings: discrepancies.map((d) => (typeof d === 'string' ? d : `${d.field || 'Field'}: ${d.issue || d.description || JSON.stringify(d)}`)),
        discrepancies,
        resumeProfile,
        linkedinProfile,
      },
      bullets,
      bulletTriage: bullets,
      keywordAlignment,
      skillAlignment: {
        matched: (keywordAlignment.allMatched?.length > 0 ? keywordAlignment.allMatched : leadInfo.topMatchedSkills) || [],
        missing: (keywordAlignment.allMissing?.length > 0 ? keywordAlignment.allMissing : leadInfo.topMissingSkills) || [],
      },
      pitches: leadInfo.pitches,
      attempts: dossierAttempts.attempts,
      attemptsMeta: dossierAttempts.attemptsMeta,
      telemetry: {
        hasAiReport: Boolean(user.aiReport),
        latencyMs: (() => {
          const base = Number(leadWithCost.latencyMs)
          const attempts = Array.isArray(dossierAttempts.attempts) ? dossierAttempts.attempts : []
          const starts = attempts.map((a) => new Date(a?.createdAt).getTime()).filter(Number.isFinite)
          const ends = attempts.map((a) => {
            const s = new Date(a?.createdAt).getTime()
            const l = Number(a?.latencyMs) || 0
            return Number.isFinite(s) ? s + l : NaN
          }).filter(Number.isFinite)
          const spanMs = (starts.length && ends.length) ? Math.max(...ends) - Math.min(...starts) : 0
          const best = Math.max(Number.isFinite(base) && base > 0 ? base : 0, spanMs > 0 ? spanMs : 0)
          return best > 0 ? best : null
        })(),
        shipGateAudit: leadWithCost.shipGateAudit ?? null,
        weaveWiring: leadWithCost.weaveWiring ?? null,
        synthesisFallbackReason: leadWithCost.synthesisFallbackReason ?? null,
        synthesisPrimaryFailReason: leadWithCost.synthesisPrimaryFailReason ?? null,
        budgetLedger: leadWithCost.budgetLedger ?? null,
        geminiCalls: leadWithCost.geminiCalls ?? 0,
        triage: triagePayload,
        costCap: {
          configuredInr: Number(process.env.PHASE5_COST_CAP_INR) > 0 ? Number(process.env.PHASE5_COST_CAP_INR) : null,
          spentInr: Number.isFinite(Number(costInr)) ? Number(costInr) : null,
          certified: Boolean(Number(process.env.PHASE5_COST_CAP_INR) > 0 && Number.isFinite(Number(costInr)) && Number(costInr) <= Number(process.env.PHASE5_COST_CAP_INR)),
        },
      },
      v2,
      hasOriginalResume: Boolean(user.resumeName),
      resumeFileName: user.resumeName || 'resume.pdf',
    })
  } catch (err) {
    console.error('[AdminLeadController] getCandidateDossier error:', err)
    return res.status(500).json({ success: false, message: 'Failed to retrieve candidate dossier.' })
  }
}

// ─── POST /api/admin/leads/:id/override-bullet ──────────────────────────────

export async function overrideBulletRewrite(req, res) {
  try {
    const { id } = req.params
    const { bulletId, newText, overrideText } = req.body || {}
    const textToSave = newText || overrideText

    if (!bulletId || !textToSave || !String(textToSave).trim()) {
      return res.status(400).json({ success: false, message: 'bulletId and newText/overrideText are required.' })
    }

    const user = await User.findById(id)
    if (!user) {
      return res.status(404).json({ success: false, message: 'Candidate not found.' })
    }

    user.aiReport = user.aiReport || {}
    user.aiReport.resume_agent = user.aiReport.resume_agent || {}
    const ra = user.aiReport.resume_agent

    // Update or push into bulletRewrites
    ra.bulletRewrites = Array.isArray(ra.bulletRewrites) ? ra.bulletRewrites : []
    const existingRwIdx = ra.bulletRewrites.findIndex((rw) => rw.bulletId === bulletId)
    if (existingRwIdx >= 0) {
      ra.bulletRewrites[existingRwIdx].rewrite = String(textToSave).trim()
      ra.bulletRewrites[existingRwIdx].isOverriddenByAdmin = true
    } else {
      ra.bulletRewrites.push({
        bulletId,
        rewrite: String(textToSave).trim(),
        isOverriddenByAdmin: true,
        updatedAt: new Date(),
      })
    }

    // Also update bulletAudit if present
    if (ra.dashboard?.bulletAudit && Array.isArray(ra.dashboard.bulletAudit)) {
      const bAudit = ra.dashboard.bulletAudit.find((b) => b.bulletId === bulletId)
      if (bAudit) {
        bAudit.proposedRewrite = String(textToSave).trim()
        bAudit.status = 'Pass'
      }
    }

    user.markModified('aiReport')
    await user.save()

    return res.status(200).json({
      success: true,
      message: 'Bullet rewrite successfully overridden and saved.',
      bulletId,
      newText: String(textToSave).trim(),
    })
  } catch (err) {
    console.error('[AdminLeadController] overrideBulletRewrite error:', err)
    return res.status(500).json({ success: false, message: 'Failed to override bullet rewrite.' })
  }
}

function normalizeTemplatesArray(rawList) {
  const byKey = new Map()
  for (const def of DEFAULT_MESSAGE_TEMPLATES) {
    byKey.set(def.key, { ...def })
  }
  if (Array.isArray(rawList)) {
    for (const t of rawList) {
      if (!t || typeof t.key !== 'string' || !t.key.trim()) continue
      const k = t.key.trim()
      byKey.set(k, {
        key: k,
        label: String(t.label || k).trim(),
        channel: t.channel === 'email' ? 'email' : 'whatsapp',
        subject: String(t.subject || ''),
        body: String(t.body || ''),
      })
    }
  } else if (rawList && typeof rawList === 'object') {
    for (const [k, t] of Object.entries(rawList)) {
      if (!k || !t) continue
      byKey.set(k.trim(), {
        key: k.trim(),
        label: String(t.label || k).trim(),
        channel: t.channel === 'email' ? 'email' : 'whatsapp',
        subject: String(t.subject || ''),
        body: String(t.body || ''),
      })
    }
  }
  return Array.from(byKey.values())
}

// ─── GET /api/admin/settings ────────────────────────────────────────────────

export async function getAppSettings(req, res) {
  try {
    const [settings, fx] = await Promise.all([getGlobalSettings(), getEffectiveUsdToInrRate()])
    return res.status(200).json({
      success: true,
      settings: {
        teaserModeEnabled: Boolean(settings.teaserModeEnabled),
        teaserVisiblePercent: Number(settings.teaserVisiblePercent ?? 50),
        teaserPercentage: Number(settings.teaserVisiblePercent ?? 50),
        callBookingUrl: settings.callBookingUrl || '',
        whatsappCtaNumber: settings.whatsappCtaNumber || '',
        ctaHeadline: settings.ctaHeadline || '',
        fomoHeadline: settings.ctaHeadline || '',
        ctaSubtext: settings.ctaSubtext || '',
        ctaButtonLabel: settings.ctaButtonLabel || '',
        fomoCtaLabel: settings.ctaButtonLabel || '',
        usdToInrRate: fx.rate,
        autoSyncUsdRate: fx.autoSyncUsdRate,
        usdRateSource: fx.source,
        usdRateLastSyncedAt: fx.lastSyncedAt,
        aiPaused: Boolean(settings.aiPaused),
        maintenanceMessage: settings.maintenanceMessage || '',
        messageTemplates: normalizeTemplatesArray(settings.messageTemplates),
        socialLinksConfig: normalizeSocialLinksConfig(settings.socialLinksConfig),
      },
    })
  } catch (err) {
    console.error('[AdminLeadController] getAppSettings error:', err)
    return res.status(500).json({ success: false, message: 'Failed to retrieve app settings.' })
  }
}

// ─── PATCH /api/admin/settings ──────────────────────────────────────────────

export async function updateAppSettings(req, res) {
  try {
    const {
      teaserModeEnabled,
      teaserVisiblePercent,
      teaserPercentage,
      callBookingUrl,
      whatsappCtaNumber,
      ctaHeadline,
      fomoHeadline,
      ctaSubtext,
      fomoSubtext,
      ctaButtonLabel,
      fomoCtaLabel,
      aiPaused,
      maintenanceMessage,
      messageTemplates,
      socialLinksConfig,
      usdToInrRate,
      autoSyncUsdRate,
    } = req.body || {}
    const update = {}
    if (typeof teaserModeEnabled === 'boolean') update.teaserModeEnabled = teaserModeEnabled
    const pct = teaserVisiblePercent ?? teaserPercentage
    if (typeof pct === 'number' && Number.isFinite(pct)) {
      update.teaserVisiblePercent = Math.min(95, Math.max(10, pct))
    }
    // Round11: stored javascript:/data: booking URL candidate report mein
    // href banta tha. Sirf https (ya khaali = default) chalega.
    if (typeof callBookingUrl === 'string') {
      const u = callBookingUrl.trim().slice(0, 500)
      if (!u || /^https:\/\/[^\s<>"']+$/i.test(u)) update.callBookingUrl = u
      else return res.status(400).json({ success: false, message: 'Booking URL must be an https link.' })
    }
    if (typeof whatsappCtaNumber === 'string') {
      update.whatsappCtaNumber = whatsappCtaNumber.replace(/[^\d+]/g, '').slice(0, 20)
    }
    // Round16 caps: uncapped settings strings har public settings/report
    // payload mein jaati theen (admin galti = sab candidate par bloat).
    const headline = ctaHeadline ?? fomoHeadline
    if (typeof headline === 'string') update.ctaHeadline = headline.trim().slice(0, 300)
    const subtext = ctaSubtext ?? fomoSubtext
    if (typeof subtext === 'string') update.ctaSubtext = subtext.trim().slice(0, 1000)
    const btnLabel = ctaButtonLabel ?? fomoCtaLabel
    if (typeof btnLabel === 'string') update.ctaButtonLabel = btnLabel.trim().slice(0, 120)
    if (typeof autoSyncUsdRate === 'boolean') update.autoSyncUsdRate = autoSyncUsdRate
    if (typeof usdToInrRate === 'number' && Number.isFinite(usdToInrRate) && usdToInrRate > 10) {
      update.usdToInrRate = Number(usdToInrRate.toFixed(2))
    }
    if (typeof aiPaused === 'boolean') update.aiPaused = aiPaused
    if (typeof maintenanceMessage === 'string') update.maintenanceMessage = maintenanceMessage.trim().slice(0, 500)
    if (messageTemplates !== undefined) {
      update.messageTemplates = normalizeTemplatesArray(messageTemplates)
    }
    if (socialLinksConfig !== undefined) {
      update.socialLinksConfig = normalizeSocialLinksConfig(socialLinksConfig)
    }

    let doc = await AppSettings.findOne({ key: 'global' })
    if (!doc) {
      doc = new AppSettings({ key: 'global' })
    }
    Object.assign(doc, update)
    if (socialLinksConfig !== undefined) {
      doc.markModified('socialLinksConfig')
    }
    if (messageTemplates !== undefined) {
      doc.markModified('messageTemplates')
    }
    const saved = await doc.save()
    invalidateGlobalSettingsCache()
    const updated = saved.toObject()
    const fx = await getEffectiveUsdToInrRate()

    return res.status(200).json({
      success: true,
      settings: {
        teaserModeEnabled: Boolean(updated.teaserModeEnabled),
        teaserVisiblePercent: Number(updated.teaserVisiblePercent ?? 50),
        teaserPercentage: Number(updated.teaserVisiblePercent ?? 50),
        callBookingUrl: updated.callBookingUrl || '',
        whatsappCtaNumber: updated.whatsappCtaNumber || '',
        ctaHeadline: updated.ctaHeadline || '',
        fomoHeadline: updated.ctaHeadline || '',
        ctaSubtext: updated.ctaSubtext || '',
        ctaButtonLabel: updated.ctaButtonLabel || '',
        fomoCtaLabel: updated.ctaButtonLabel || '',
        usdToInrRate: fx.rate,
        autoSyncUsdRate: fx.autoSyncUsdRate,
        usdRateSource: fx.source,
        usdRateLastSyncedAt: fx.lastSyncedAt,
        aiPaused: Boolean(updated.aiPaused),
        maintenanceMessage: updated.maintenanceMessage || '',
        messageTemplates: normalizeTemplatesArray(updated.messageTemplates),
        socialLinksConfig: normalizeSocialLinksConfig(updated.socialLinksConfig),
      },
    })
  } catch (err) {
    console.error('[AdminLeadController] updateAppSettings error:', err)
    return res.status(500).json({ success: false, message: 'Failed to update app settings.' })
  }
}

// ─── PATCH /api/admin/leads/:id/unlock ──────────────────────────────────────

export async function toggleLeadUnlock(req, res) {
  try {
    const { id } = req.params
    const user = await User.findById(id)
    if (!user) {
      return res.status(404).json({ success: false, message: 'Candidate not found.' })
    }

    const nextUnlocked = typeof req.body?.reportUnlocked === 'boolean'
      ? req.body.reportUnlocked
      : (req.method === 'POST' ? true : !Boolean(user.reportUnlocked))

    if (nextUnlocked && user.reportStaleAt && req.body?.allowStaleReport !== true) {
      return res.status(409).json({ success: false, code: 'REPORT_STALE', reportStale: true,
        message: 'A new report is still being made for this candidate. Unlock after it is ready, or send allowStaleReport to unlock the previous report.' })
    }
    // Unlocking exposes the full report to the candidate: same ship
    // gate as deliver. Locking again is always allowed.
    if (nextUnlocked && !user.reportUnlocked) {
      const decision = evaluateShipGateForDeliver(user, req.body || {})
      if (decision.warning) {
        // Gate sirf admin flag hai (Aditya 27 Dec raat): unlock rukega nahi.
        void recordError({
          step: 'deliver', code: 'SHIP_GATE_WARNING', userId: user._id,
          message: 'Ship gate warning on unlock (flag only, not blocked)',
          meta: { via: 'unlock', reasons: decision.shipGate?.reasons || [] },
        })
      }
      if (decision.override) stampShipGateOverride(user, decision.shipGate)
    }

    user.reportUnlocked = nextUnlocked
    user.unlockedAt = nextUnlocked ? (user.unlockedAt || new Date()) : null
    await user.save()

    adminCacheInvalidate('leads:'); adminCacheInvalidate('leads-stats')
    return res.status(200).json({
      success: true,
      userId: user._id,
      reportUnlocked: user.reportUnlocked,
      unlockedAt: user.unlockedAt,
    })
  } catch (err) {
    console.error('[AdminLeadController] toggleLeadUnlock error:', err)
    return res.status(500).json({ success: false, message: 'Failed to update report unlock status.' })
  }
}

// ─── POST /api/admin/leads/:id/deliver-full ─────────────────────────────────

const deliverInFlight = new Set() // Round16 double-click = double email + double PDF/docx CPU
export async function deliverFullReport(req, res) {
  const deliverKey = String(req.params?.id || '')
  if (deliverInFlight.has(deliverKey)) {
    return res.status(409).json({ success: false, message: 'Delivery for this candidate is already running — please wait for it to finish.' })
  }
  deliverInFlight.add(deliverKey)
  try {
    const { id } = req.params
    const user = await User.findById(id)
    if (!user) {
      return res.status(404).json({ success: false, message: 'Candidate not found.' })
    }

    if (user.reportStaleAt && req.body?.allowStaleReport !== true) {
      return res.status(409).json({ success: false, code: 'REPORT_STALE', reportStale: true,
        message: 'A new report is still being made for this candidate. Deliver after it is ready, or send allowStaleReport to deliver the previous report.' })
    }
    const prepDocOnly = Boolean(req.body?.prepDocOnly)
    const includeReport = !prepDocOnly && req.body?.includeReport !== false
    // Ship gate disposition: report/unlock NEVER held. Small fault /
    // needsAdminReview = admin flag only, resume+prep ship. True
    // safety remainder holds resume/prep attachments until admin
    // fixes or explicitly overrides (stamped before sending).
    const gateDecision = evaluateShipGateForDeliver(user, req.body || {})
    const attachDocx = !prepDocOnly && req.body?.attachDocx !== false
      && req.body?.includeResume !== false && gateDecision.resumeAllowed
    const includePrepDoc = (prepDocOnly || Boolean(req.body?.includePrepDoc))
      && gateDecision.prepAllowed
    if (gateDecision.warning) {
      void recordError({
        step: 'deliver', code: 'SHIP_GATE_WARNING', userId: user._id,
        message: gateDecision.resumeHeld
          ? 'Ship gate safety hold on deliver (report ships, resume/prep held)'
          : 'Ship gate warning on deliver (flag only, not blocked)',
        meta: { via: 'deliver', reasons: gateDecision.shipGate?.reasons || [],
          safetyReasons: gateDecision.shipGate?.safetyReasons || [] },
      })
    }
    if (gateDecision.override) stampShipGateOverride(user, gateDecision.shipGate)
    if (prepDocOnly && gateDecision.prepHeld) {
      // Prep-only request on a safety hold: prep does not go, but
      // the candidate report is untouched (still unlockable/shippable).
      return res.status(409).json({
        success: false,
        message: 'Prep is held by a safety ship-gate reason. Fix it or deliver with explicit overrideShipGate.',
        shipGate: gateDecision.shipGate,
        resumeHeld: gateDecision.resumeHeld,
        prepHeld: gateDecision.prepHeld,
        reportShips: true,
      })
    }

    // 1. Unlock report immediately & stamp timestamps (skip unlocking if prepDocOnly === true)
    const now = new Date()
    if (!prepDocOnly) {
      user.reportUnlocked = true
      user.unlockedAt = user.unlockedAt || now
    }
    user.deliveredAt = now
    await user.save()

    const frontendBase = resolvePublicFrontendUrl()
    const reportUrl = `${frontendBase}/report/${user._id}`
    const candidateName =
      user.resumeJson?.candidate?.name ||
      user.resumeJson?.candidate_name ||
      user.answers?.name ||
      user.email.split('@')[0]

    // 2. Build tailored .docx resume on-demand (supports ?version=updated|original) ONLY when attachDocx === true
    const version = String(req.body?.version || req.query?.version || 'updated').toLowerCase()
    let docxBuffer = null
    let docxFilename = `${String(candidateName).replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '_').slice(0, 60) || 'Candidate'}_Updated_ATS_Resume.docx` // Round14: naam 60-char cap, header-too-large crash band
    if (attachDocx) {
      try {
        const built = await buildCandidateResumeDocx(user, version)
        docxBuffer = built?.buffer || null
        if (built?.filename) docxFilename = built.filename
        if (docxBuffer && isR2Configured()) {
          // Round23: delivery docx key user par track, taaki candidate
          // delete cascade use bhi R2 se hata sake (orphan PII band).
          const deliveryKey = `deliveries/${user._id}/${docxFilename}`
          uploadToR2(deliveryKey, docxBuffer, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
            .then((r) => { if (r.uploaded) return User.updateOne({ _id: user._id }, { $addToSet: { deliveryR2Keys: deliveryKey } }) })
            .catch(() => {})
        }
      } catch (docxErr) {
        console.warn('[AdminLeadController] Non-fatal docx generation error:', docxErr.message)
      }
    }

    // 2b. Optionally generate/fetch cached Interview Defense & Prep Doc PDF
    let prepDocBuffer = null
    let prepSource = null
    const safePrepName = String(candidateName).replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '_').slice(0, 60) || 'Candidate' // Round14: 100k-char naam = header-too-large crash class
    const prepDocFilename = `Interview_Prep_Doc_${safePrepName}.pdf`
    if (includePrepDoc) {
      try {
        const prep = resolvePrepSource(user)
        prepSource = prep.source
        if (prep.kind === 'design') {
          prepDocBuffer = (await renderPrepDesignPdfBuffer(prep.designData)).buffer
        } else {
          const { prepDoc } = await generateInterviewPrepDoc(user, { force: Boolean(req.body?.forcePrepDoc) })
          prepDocBuffer = await renderPrepDocPdfBuffer(prepDoc)
        }
      } catch (prepErr) {
        console.warn('[AdminLeadController] Non-fatal prep doc generation error:', prepErr.message)
        void recordError({
          step: 'prep', code: 'PREP_PDF_FAILED', userId: user._id,
          message: prepErr?.message || String(prepErr), meta: { via: 'deliver' },
        })
      }
    }

    // 3. Send Forest-Green Unlocked Email with full unredacted PDF + updated .docx resume (+ optional Prep Doc)
    const settings = await getGlobalSettings().catch(() => ({}))
    const unlockMailRes = await sendCandidateUnlockedEmail({
      user,
      aiReport: user.aiReport,
      settings,
      docxBuffer,
      docxFilename,
      prepDocBuffer,
      prepDocFilename,
      includeReport,
      prepDocOnly,
    })
    const emailSent = Boolean(unlockMailRes.ok)
    const emailId = unlockMailRes.emailId || null
    const emailError = unlockMailRes.ok ? null : (unlockMailRes.error || 'Email delivery failed')
    const pdfAttached = Boolean(unlockMailRes.pdfAttached)

    // 4. Construct pre-filled WhatsApp delivery URL preserving international country codes
    const phoneSkipped = Boolean(
      user.answers?.phoneSkipped === true ||
      user.aiReport?.user_answers?.phoneSkipped === true ||
      user.aiReport?.canonicalIdentity?.phoneSkipped === true
    )
    const rawPhoneStr = phoneSkipped ? '' : String(user.answers?.phone || user.resumeJson?.candidate?.phone || '').trim()
    const locHint = String(user.answers?.location || user.resumeJson?.candidate?.location || '')
    let waDigits = rawPhoneStr.replace(/\D/g, '')
    if (rawPhoneStr.startsWith('00')) {
      waDigits = waDigits.slice(2)
    } else if (!rawPhoneStr.startsWith('+') && waDigits.length === 10) {
      const isUs =
        /^\(\d{3}\)/.test(rawPhoneStr) ||
        /\b(US|USA|United States|Canada)\b/i.test(locHint) ||
        /,\s*(AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)\b/.test(locHint)
      if (isUs) {
        waDigits = `1${waDigits}`
      } else if (/^[6-9]/.test(waDigits)) {
        waDigits = `91${waDigits}`
      }
    }
    const whatsappMessage = `Hi ${candidateName}, your full Crafture Career GPS Report is now unlocked! View it here: ${reportUrl}`
    const whatsappUrl = phoneSkipped
      ? null
      : waDigits
        ? `https://wa.me/${waDigits}?text=${encodeURIComponent(whatsappMessage)}`
        : `https://wa.me/?text=${encodeURIComponent(whatsappMessage)}`

    adminCacheInvalidate('leads:'); adminCacheInvalidate('leads-stats')
    return res.status(200).json({
      success: true,
      delivered: true,
      userId: user._id,
      reportUnlocked: Boolean(user.reportUnlocked),
      prepDocOnly,
      unlockedAt: user.unlockedAt,
      deliveredAt: user.deliveredAt,
      reportUrl,
      pdfAttached,
      docxAttached: Boolean(docxBuffer),
      prepDocAttached: Boolean(prepDocBuffer),
      prepSource,
      shipGate: gateDecision.shipGate,
      shipGateOverridden: gateDecision.override,
      resumeHeld: gateDecision.resumeHeld,
      prepHeld: gateDecision.prepHeld,
      reportShips: true,
      adminShipGateOverrideAt: user.adminShipGateOverrideAt || null,
      emailSent,
      emailId,
      emailError,
      phone: phoneSkipped ? null : (rawPhoneStr || null),
      phoneSkipped,
      phoneStatus: phoneSkipped ? 'skipped' : (rawPhoneStr ? 'provided' : 'missing'),
      whatsappUrl,
    })
  } catch (err) {
    console.error('[AdminLeadController] deliverFullReport error:', err)
    return res.status(500).json({ success: false, message: 'Failed to deliver full report.' })
  } finally {
    deliverInFlight.delete(deliverKey)
  }
}

/**
 * POST /api/admin/leads/:id/prep-doc/generate
 * Generates (or returns cached) Interview Defense & Prep Doc JSON stored permanently on User.
 */
export async function generateLeadPrepDoc(req, res) {
  try {
    const { id } = req.params
    const user = await User.findById(id)
    if (!user) {
      return res.status(404).json({ success: false, message: 'Candidate not found.' })
    }
    const force = Boolean(req.body?.force)
    const shipGate = extractShipGate(user.aiReport || {})
    const shipGateWarning = shipGate?.resumeHeld
      ? 'Safety flag — report ships, resume/prep held until fixed or explicitly overridden.'
      : shipGate?.flagged
        ? 'Needs review — delivery allowed. Quality flag only; review the reasons before sending.'
        : null
    const prep = resolvePrepSource(user)
    if (prep.kind === 'design') {
      return res.status(200).json({
        success: true,
        cached: true,
        source: prep.source,
        prepDoc: null,
        prepDesignData: prep.designData,
        meta: { generator: 'prep-v2-design', candidateDownloadAllowed: false },
        shipGate,
        shipGateWarning,
      })
    }
    const { prepDoc, meta, cached } = await generateInterviewPrepDoc(user, { force })
    return res.status(200).json({
      success: true,
      cached,
      source: prep.source,
      prepDoc,
      prepDesignData: prep.designData,
      meta,
      shipGate,
      shipGateWarning,
    })
  } catch (err) {
    console.error('[AdminLeadController] generateLeadPrepDoc error:', err)
    void recordError({
      step: 'prep', code: 'PREP_GENERATE_FAILED', userId: req.params?.id,
      message: err?.message || String(err), meta: { via: 'admin_generate' },
    })
    return res.status(500).json({ success: false, message: err?.message || 'Failed to generate Interview Prep Doc.' })
  }
}

/**
 * GET /api/admin/leads/:id/prep-doc/pdf
 * Streams Interview_Prep_Doc_<Name>.pdf for admin preview or download (?download=1).
 */
export async function downloadLeadPrepDocPdf(req, res) {
  try {
    const { id } = req.params
    const user = await User.findById(id)
    if (!user) {
      return res.status(404).json({ success: false, message: 'Candidate not found.' })
    }
    const force = String(req.query?.force || '').toLowerCase() === 'true'
    // Admin preview/download only (route is behind adminGuard); the
    // candidate never downloads prep. Ship-gate state rides in headers.
    const shipGate = extractShipGate(user.aiReport || {})
    const prep = resolvePrepSource(user)
    let pdfBuffer
    let prepDoc = null
    if (prep.kind === 'design') {
      pdfBuffer = (await renderPrepDesignPdfBuffer(prep.designData)).buffer
    } else {
      ;({ prepDoc } = await generateInterviewPrepDoc(user, { force }))
      pdfBuffer = await renderPrepDocPdfBuffer(prepDoc)
    }

    const candidateName =
      prepDoc?.candidateName ||
      prep.designData?.name ||
      user.resumeJson?.candidate?.name ||
      user.answers?.name ||
      user.email.split('@')[0]
    const safeName = String(candidateName).replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '_').slice(0, 60) || 'Candidate' // Round14: 100k-char naam = header-too-large crash class
    const filename = `Interview_Prep_Doc_${safeName}.pdf`
    const disposition = String(req.query?.download || '') === '1' ? 'attachment' : 'inline'

    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `${disposition}; filename="${filename}"`)
    res.setHeader('Content-Length', pdfBuffer.length)
    res.setHeader('X-Prep-Source', prep.source)
    res.setHeader('X-Ship-Gate-Blocked', shipGate?.blocked ? 'true' : 'false')
    if (shipGate?.blocked) res.setHeader('X-Ship-Gate-Reasons', shipGate.reasons.join(','))
    return res.send(pdfBuffer)
  } catch (err) {
    console.error('[AdminLeadController] downloadLeadPrepDocPdf error:', err)
    void recordError({
      step: 'pdf', code: 'PREP_PDF_FAILED', userId: req.params?.id,
      message: err?.message || String(err), meta: { via: 'admin_prep_pdf' },
    })
    return res.status(500).json({ success: false, message: err?.message || 'Failed to render Interview Prep Doc PDF.' })
  }
}

/**
 * POST /api/admin/settings/test-email
 * Sends a verification email via Resend so Admin can test mail.crafture.space DNS & delivery anytime.
 */
export async function testResendEmail(req, res) {
  try {
    const to = String(req.body?.to || process.env.RESEND_REPLY_TO || 'adityacrafture@gmail.com').trim()
    if (!to || !to.includes('@')) {
      return res.status(400).json({ success: false, emailSent: false, message: 'Valid recipient email "to" is required.' })
    }
    const fromEmail = (process.env.RESEND_FROM_EMAIL || 'Crafture Career GPS <reports@mail.crafture.space>').trim()
    const replyTo = (process.env.RESEND_REPLY_TO || 'adityacrafture@gmail.com').trim()
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; color: #0f172a;">
        <div style="background: #4f46e5; color: #ffffff; padding: 14px 18px; border-radius: 8px; font-weight: 700; font-size: 15px;">
          Crafture Career GPS • Resend Verification
        </div>
        <p style="margin: 16px 0 8px; font-size: 14px;">Your Resend transactional email configuration is working cleanly.</p>
        <p style="margin: 0; font-size: 12px; color: #64748b;">
          From: ${fromEmail}<br/>
          Reply-To: ${replyTo}<br/>
          Timestamp: ${new Date().toISOString()}
        </p>
      </div>
    `
    const text = `Crafture Career GPS — Resend Verification\n\nYour Resend transactional email configuration is working cleanly.\nFrom: ${fromEmail}\nReply-To: ${replyTo}\nTimestamp: ${new Date().toISOString()}`

    const result = await sendResendEmail({
      to,
      subject: 'Crafture Career GPS — Resend Domain Verification Test',
      html,
      text,
      from: fromEmail,
      replyTo,
    })

    if (!result.ok) {
      return res.status(400).json({
        success: false,
        emailSent: false,
        error: result.error,
        message: result.error,
      })
    }

    return res.status(200).json({
      success: true,
      emailSent: true,
      emailId: result.emailId,
      to,
      from: fromEmail,
    })
  } catch (err) {
    console.error('[AdminLeadController] testResendEmail error:', err)
    return res.status(500).json({ success: false, emailSent: false, message: err.message })
  }
}

