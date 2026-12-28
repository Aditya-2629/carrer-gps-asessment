/**
 * Admin Panel Controller — complete user records, filters, stats, CSV export.
 *
 * All list endpoints share one filter builder so the UI table and the CSV
 * export always agree on what "current filters" mean.
 */

import { csvCell } from '../utils/csvEscape.js'
import User from '../models/User.js'
import AgentRun from '../models/AgentRun.js'
import LlmCallLog from '../models/LlmCallLog.js'
import FindingFeedback from '../models/FindingFeedback.js'
import ReportJob from '../models/ReportJob.js'
import { adminLogin } from '../utils/adminAuth.js'
import { adminLoginGuard } from '../utils/adminLoginGuard.js'
import { buildCandidateResumeDocx } from '../services/docxResumeService.js'
import { DEFAULT_PRICING, getEffectiveUsdToInrRate } from '../utils/costTracker.js'
import { adminCacheGet, adminCacheSet } from '../utils/adminCache.js'
import { APIFY_ESTIMATED_COST_PER_SCRAPE_USD } from '../utils/apifyRunCost.js'
import { dailyCostPipeline, foldDailyCostRows, phaseGroupPipeline, foldPhaseRows } from '../utils/adminAggregates.js' // Round18 unbounded find -> DB group
import { cascadeDeleteCandidateData } from '../utils/candidateDeletion.js' // Round20 poora PII cascade
import { canonicalOverallScore, stampCanonicalNumbers, CANONICAL_SCORE_SELECT } from '../utils/unlockedQualityFixes.js'
import { extractShipGate } from '../services/adminV2View.js'

// ─── Auth ────────────────────────────────────────────────────────────────────

export const adminLoginController = async (req, res) => {
  // Round16: Express4 async throw = process crash; DB hiccup login par
  // poora server restart karta tha. Honest 500, crash nahi.
  try {
  const { email, password } = req.body || {}
  // Brute-force protection (25 Dec, no 2FA): per-IP + per-account
  // limits, exponential lockout, generic error — utils/adminLoginGuard.js.
  // req.ip is the real client IP behind trust-proxy (server.js).
  const result = await adminLoginGuard.attempt({
    ip: req.ip || req.socket?.remoteAddress,
    email,
    password,
    verify: adminLogin,
  })
  if (!result.ok) {
    if (result.retryAfterSeconds) res.setHeader('Retry-After', String(result.retryAfterSeconds))
    return res.status(result.status).json({ success: false, message: result.message })
  }
  return res.status(200).json({ success: true, token: result.token, expiresInHours: 24 })
  } catch (err) {
    console.error('Admin login error:', err?.message || err)
    return res.status(500).json({ success: false, message: 'Login failed. Please try again.' })
  }
}

// ─── Shared filter builder ───────────────────────────────────────────────────

function buildUserFilters(query) {
  const filters = {}

  if (typeof query.q === 'string' && query.q.trim()) {
    const q = query.q.trim().slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') // Round15 regex length cap
    filters.$or = [{ email: new RegExp(q, 'i') }, { resumeName: new RegExp(q, 'i') }]
  }
  if (query.verified === 'true') filters.isVerified = true
  if (query.verified === 'false') filters.isVerified = false
  if (query.hasResume === 'true') filters.resumeData = { $type: 'binData' }
  if (query.hasReport === 'true') filters['aiReport.career_health_score'] = { $exists: true }
  if (query.hasLinkedIn === 'true') filters.linkedinUrl = { $nin: [null, ''] }

  if (query.from) {
    const from = new Date(query.from)
    if (!isNaN(from.getTime())) {
      filters.createdAt = { ...(filters.createdAt || {}), $gte: from }
    }
  }
  if (query.to) {
    const to = new Date(query.to)
    if (!isNaN(to.getTime())) {
      to.setHours(23, 59, 59, 999)
      filters.createdAt = { ...(filters.createdAt || {}), $lte: to }
    }
  }

  return filters
}

const SORTS = {
  newest: { createdAt: -1 },
  oldest: { createdAt: 1 },
  score_desc: { 'aiReport.career_health_score': -1 },
  email: { email: 1 },
}

// Helper: pull the agent scores out of the stored report shape
function extractScores(user) {
  const r = user.aiReport || {}
  return {
    // Lane C: admin list/detail/CSV candidate wala hi canonical number
    // padhe — raw career_health_score (75) nahi. Selects canonical
    // inputs laate hain taaki purana report bhi restamp ho sake.
    careerScore: canonicalOverallScore(r),
    resumeScore: r.resume_agent?.dashboard?.score ?? null,
    linkedinScore: r.linkedin_agent?.score ?? null,
    linkedinActivityTier: r.linkedin_agent?.activitySignals?.recencyTier || (r.linkedin_agent?.activitySignals?.isGhostProfile ? 'Dormant' : null),
    isGhostProfile: r.linkedin_agent?.activitySignals?.isGhostProfile === true, // Round80
    targetRole: r.resume_json?.target_role || r.target_role || null,
    primaryProfile: r.resume_agent?.candidateSnapshot?.primaryProfile || null,
  }
}

// ─── Users list (filtered + paginated) ───────────────────────────────────────

export const listUsers = async (req, res) => {
  try {
    const page = Math.min(1000, Math.max(1, parseInt(req.query.page, 10) || 1)) // Round10 huge skip DoS cap
    const limit = Math.min(100, Math.max(5, parseInt(req.query.limit, 10) || 20))
    const sort = SORTS[req.query.sort] || SORTS.newest

    const filters = buildUserFilters(req.query)
    const [total, users] = await Promise.all([
      User.countDocuments(filters),
      User.find(filters)
        .sort(sort)
        .skip((page - 1) * limit)
        .limit(limit)
        .select(['email isVerified createdAt resumeName linkedinUrl aiReport.career_health_score aiReport.gps_score aiReport.score aiReport.resume_agent.dashboard.score aiReport.linkedin_agent.score aiReport.linkedin_agent.activitySignals aiReport.resume_json.target_role aiReport.resume_agent.candidateSnapshot.primaryProfile', ...CANONICAL_SCORE_SELECT].join(' '))
        .lean(),
    ])

    return res.status(200).json({
      success: true,
      total,
      page,
      pages: Math.ceil(total / limit) || 1,
      users: users.map((u) => ({
        id: u._id,
        email: u.email,
        isVerified: u.isVerified,
        createdAt: u.createdAt,
        resumeName: u.resumeName,
        hasResume: Boolean(u.resumeName),
        linkedinUrl: u.linkedinUrl,
        ...extractScores(u),
      })),
    })
  } catch (err) {
    console.error('Admin listUsers error:', err)
    return res.status(500).json({ success: false, message: 'Failed to load users.' })
  }
}

// ─── Full user detail ────────────────────────────────────────────────────────

export const getUserDetail = async (req, res) => {
  try {
    const user = await User.findById(req.params.id).lean()
    if (!user) return res.status(404).json({ success: false, message: 'User not found.' })

    const { resumeData, ...rest } = user
    return res.status(200).json({
      success: true,
      user: {
        ...rest,
        ...(rest.aiReport ? { aiReport: stampCanonicalNumbers(rest.aiReport) } : {}),
        hasResume: Boolean(resumeData || user.resumeJson || user.resumeName),
        ...extractScores(user),
      },
    })
  } catch (err) {
    console.error('Admin getUserDetail error:', err)
    return res.status(500).json({ success: false, message: 'Failed to load user.' })
  }
}

// ─── Resume file download ────────────────────────────────────────────────────

export const downloadResume = async (req, res) => {
  try {
    const version = String(req.query?.version || 'updated').toLowerCase()
    const user = await User.findById(req.params.id)
      .select('email answers resumeData resumeName resumeJson reportStaleAt aiReport.resume_agent aiReport.shipGate aiReport.prep.shipGate aiReport.rewriteQualityGate.shipGate aiReport.qualityGate.shipGate resume_agent')
      .lean()
    if (!user) {
      return res.status(404).json({ success: false, message: 'Candidate not found.' })
    }

    // On-demand .docx generation directly from canonicalResume JSON (supports ?version=original|updated)
    if (user.resumeJson || user.aiReport?.resume_agent?.canonicalResume || user.resume_agent?.canonicalResume) {
      const { buffer, filename } = await buildCandidateResumeDocx(user, version)
      // Admin may inspect a held/stale resume, but never blind:
      // ship-gate + stale state ride in headers (prep PDF pattern).
      const gate = extractShipGate(user.aiReport || {})
      res.setHeader('X-Ship-Gate-Blocked', gate?.blocked ? 'true' : 'false')
      res.setHeader('X-Resume-Held', gate?.resumeHeld ? 'true' : 'false')
      if (gate?.blocked) res.setHeader('X-Ship-Gate-Reasons', gate.reasons.join(','))
      res.setHeader('X-Report-Stale', user.reportStaleAt ? 'true' : 'false')
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
      return res.send(buffer)
    }

    if (!user.resumeData) {
      return res.status(404).json({ success: false, message: 'No resume on file.' })
    }
    const name = user.resumeName || 'resume.pdf'
    res.setHeader('Content-Type', name.endsWith('.docx') ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' : name.endsWith('.txt') ? 'text/plain' : 'application/pdf')
    res.setHeader('Content-Disposition', `attachment; filename="${name.replace(/[^\w.\- ]/g, '_')}"`)
    return res.send(Buffer.from(user.resumeData))
  } catch (err) {
    console.error('Admin downloadResume error:', err)
    return res.status(500).json({ success: false, message: 'Failed to download resume.' })
  }
}

// ─── Report JSON download ────────────────────────────────────────────────────

export const downloadReport = async (req, res) => {
  try {
    const user = await User.findById(req.params.id).select('email aiReport').lean()
    if (!user?.aiReport) return res.status(404).json({ success: false, message: 'No report generated yet.' })
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Content-Disposition', `attachment; filename="report_${user.email.replace(/[^\w.\-]/g, '_')}.json"`)
    return res.send(JSON.stringify(stampCanonicalNumbers(user.aiReport), null, 2)) // canonical restamp, candidate wala number
  } catch (err) {
    console.error('Admin downloadReport error:', err)
    return res.status(500).json({ success: false, message: 'Failed to download report.' })
  }
}

// ─── Delete user (permanent) ─────────────────────────────────────────────────

export const deleteUser = async (req, res) => {
  try {
    const { id } = req.params
    const deleted = await User.findByIdAndDelete(id)
    if (!deleted) return res.status(404).json({ success: false, message: 'User not found.' })

    // Round20: poora cascade — VisitorSession/AccessCode/LlmCallLog
    // identity/R2 resume bhi (candidateDeletion.js).
    await cascadeDeleteCandidateData([id], [deleted.resumeR2Key, ...(deleted.deliveryR2Keys || [])], [deleted.email]) // Round23 delivery docx bhi // Round21 email-draft sessions bhi

    return res.status(200).json({ success: true, message: `User ${deleted.email} and cascading records permanently deleted.` })
  } catch (err) {
    console.error('Admin deleteUser error:', err)
    return res.status(500).json({ success: false, message: 'Failed to delete user.' })
  }
}

export const bulkDeleteUsers = async (req, res) => {
  try {
    const { userIds } = req.body || {}
    if (!Array.isArray(userIds) || userIds.length === 0 || userIds.length > 500) { // Round10 bulk cap
      return res.status(400).json({ success: false, message: 'userIds array is required.' })
    }

    // Round16: garbage/object ids CastError 500 dete the; sirf asal ids.
    const cleanUserIds = userIds.filter((v) => typeof v === 'string' && /^[a-f0-9]{24}$/i.test(v))
    if (cleanUserIds.length === 0) {
      return res.status(400).json({ success: false, message: 'No valid user ids provided.' })
    }
    // Round20: R2 keys delete se pehle uthao, warna raw resume reh jayega.
    const doomed = await User.find({ _id: { $in: cleanUserIds } }).select('resumeR2Key deliveryR2Keys email').lean().catch(() => [])
    const r2Keys = doomed.flatMap((d) => [d.resumeR2Key, ...(d.deliveryR2Keys || [])]) // Round23
    const doomedEmails = doomed.map((d) => d.email) // Round21 draft-session match
    const deleteResult = await User.deleteMany({ _id: { $in: cleanUserIds } })
    await cascadeDeleteCandidateData(cleanUserIds, r2Keys, doomedEmails)

    return res.status(200).json({
      success: true,
      message: `Successfully deleted ${deleteResult.deletedCount} user(s) and cascading records.`,
      deletedCount: deleteResult.deletedCount,
    })
  } catch (err) {
    console.error('Admin bulkDeleteUsers error:', err)
    return res.status(500).json({ success: false, message: 'Failed to bulk delete users.' })
  }
}

// ─── Stats ───────────────────────────────────────────────────────────────────

export const getStats = async (_req, res) => {
  try {
    const cached = adminCacheGet('admin-stats')
    if (cached) return res.status(200).json(cached)
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
    const startOfToday = new Date()
    startOfToday.setHours(0, 0, 0, 0)

    const safeToDouble = (expr) => ({
      $convert: {
        input: expr,
        to: 'double',
        onError: null,
        onNull: null,
      },
    })

    const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000
    const istNow = new Date(Date.now() + IST_OFFSET_MS)
    istNow.setUTCHours(0, 0, 0, 0)
    const startOfTodayIst = new Date(istNow.getTime() - IST_OFFSET_MS)

    const [totalUsers, verifiedUsers, withResume, withReport, newThisWeek, reportAgg, newToday, todayLogAgg, bucketAllAgg, candidateUserAgg, byModelAgg, dailyTrendAgg, reportPhaseUsers] = await Promise.all([
      User.countDocuments({}),
      User.countDocuments({ isVerified: true }),
      User.countDocuments({ $or: [{ resumeData: { $type: 'binData' } }, { resumeJson: { $ne: null } }, { resumeName: { $ne: null } }] }),
      User.countDocuments({ 'aiReport.career_health_score': { $exists: true } }),
      User.countDocuments({ createdAt: { $gte: startOfTodayIst } }).catch(() => 0),
      User.aggregate([
        { $match: { 'aiReport.career_health_score': { $exists: true } } },
        {
          $group: {
            _id: null,
            avgCareer: {
              $avg: safeToDouble({
                $cond: [
                  { $eq: [{ $type: '$aiReport.career_health_score' }, 'object'] },
                  '$aiReport.career_health_score.overall',
                  '$aiReport.career_health_score',
                ],
              }),
            },
            avgResume: {
              $avg: safeToDouble('$aiReport.resume_agent.dashboard.score'),
            },
            avgLinkedin: {
              $avg: safeToDouble('$aiReport.linkedin_agent.score'),
            },
          },
        },
      ]),
      User.countDocuments({ createdAt: { $gte: startOfTodayIst } }),
      LlmCallLog.aggregate([
        { $match: { createdAt: { $gte: startOfTodayIst } } },
        {
          $group: {
            _id: null,
            sum: { $sum: { $ifNull: ['$costUsd', 0] } },
            openrouterSum: {
              $sum: {
                $cond: [{ $eq: ['$provider', 'openrouter'] }, { $ifNull: ['$costUsd', 0] }, 0],
              },
            },
            apifySum: {
              $sum: {
                $cond: [{ $eq: ['$provider', 'apify'] }, { $ifNull: ['$costUsd', 0] }, 0],
              },
            },
            apifyUnknownCalls: {
              $sum: {
                $cond: [
                  { $and: [{ $eq: ['$provider', 'apify'] }, { $or: [{ $eq: ['$costUsd', null] }, { $eq: ['$costUsd', 0] }] }] },
                  1,
                  0,
                ],
              },
            },
            candidateSum: {
              $sum: {
                $cond: [
                  { $and: [{ $ne: ['$provider', 'apify'] }, { $ne: ['$stage', 'MARKET_JD_DYNAMIC_ANALYSIS'] }] },
                  { $ifNull: ['$costUsd', 0] },
                  0,
                ],
              },
            },
            marketSum: {
              $sum: {
                $cond: [{ $eq: ['$stage', 'MARKET_JD_DYNAMIC_ANALYSIS'] }, { $ifNull: ['$costUsd', 0] }, 0],
              },
            },
            paidSum: {
              $sum: {
                $cond: [{ $gt: ['$costUsd', 0] }, '$costUsd', 0],
              },
            },
            avgIn: { $avg: '$promptTokens' },
            avgOut: { $avg: '$completionTokens' },
            avgReasoning: { $avg: '$reasoningTokens' },
            unknownCostCalls: {
              $sum: { $cond: [{ $and: [{ $eq: ['$costUsd', null] }, { $ne: ['$status', 'failed'] }] }, 1, 0] },
            },
            usageMissingCalls: {
              $sum: { $cond: [{ $eq: ['$usageStatus', 'missing'] }, 1, 0] },
            },
          },
        },
      ]),
      LlmCallLog.aggregate([
        {
          $group: {
            _id: null,
            candidateUsd: {
              $sum: {
                $cond: [
                  { $and: [{ $ne: ['$provider', 'apify'] }, { $ne: ['$stage', 'MARKET_JD_DYNAMIC_ANALYSIS'] }] },
                  { $ifNull: ['$costUsd', 0] },
                  0,
                ],
              },
            },
            marketUsd: {
              $sum: {
                $cond: [{ $eq: ['$stage', 'MARKET_JD_DYNAMIC_ANALYSIS'] }, { $ifNull: ['$costUsd', 0] }, 0],
              },
            },
          },
        },
      ]),
      LlmCallLog.aggregate([
        {
          $match: {
            userId: { $ne: null },
            stage: { $ne: 'MARKET_JD_DYNAMIC_ANALYSIS' },
          },
        },
        {
          $group: {
            _id: '$userId',
            // OpenRouter-only share (the admin default view).
            openrouterCost: {
              $sum: { $cond: [{ $eq: ['$provider', 'openrouter'] }, { $ifNull: ['$costUsd', 0] }, 0] },
            },
            // Apify share: only charges actually returned by Apify.
            // Null/0 rows are the old call()-return reads — unknown, and
            // counted separately so the UI can label the estimate.
            apifyCost: {
              $sum: { $cond: [{ $eq: ['$provider', 'apify'] }, { $ifNull: ['$costUsd', 0] }, 0] },
            },
            apifyCalls: { $sum: { $cond: [{ $eq: ['$provider', 'apify'] }, 1, 0] } },
            apifyUnknownCalls: {
              $sum: {
                $cond: [
                  { $and: [{ $eq: ['$provider', 'apify'] }, { $or: [{ $eq: ['$costUsd', null] }, { $eq: ['$costUsd', 0] }] }] },
                  1,
                  0,
                ],
              },
            },
            sumCost: { $sum: { $ifNull: ['$costUsd', 0] } },
          },
        },
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            sumCost: { $sum: '$sumCost' },
            openrouterCost: { $sum: '$openrouterCost' },
            apifyCost: { $sum: '$apifyCost' },
            apifyCalls: { $sum: '$apifyCalls' },
            apifyUnknownCalls: { $sum: '$apifyUnknownCalls' },
          },
        },
      ]),
      LlmCallLog.aggregate([
        {
          $group: {
            _id: { model: '$model', provider: '$provider' },
            costUsd: { $sum: { $ifNull: ['$costUsd', 0] } },
            calls: { $sum: 1 },
            tokens: { $sum: { $ifNull: ['$totalTokens', 0] } },
            promptTokens: { $sum: { $ifNull: ['$promptTokens', 0] } },
            completionTokens: { $sum: { $ifNull: ['$completionTokens', 0] } },
            reasoningTokens: { $sum: { $ifNull: ['$reasoningTokens', 0] } },
            unknownCostCalls: {
              $sum: { $cond: [{ $and: [{ $eq: ['$costUsd', null] }, { $ne: ['$status', 'failed'] }] }, 1, 0] },
            },
          },
        },
        { $sort: { costUsd: -1 } },
      ]),
      // Round18: 30 din ke saare log + saare report users RAM mein aate the.
      LlmCallLog.aggregate(dailyCostPipeline(new Date(startOfTodayIst.getTime() - 29 * 24 * 60 * 60 * 1000))),
      User.aggregate(phaseGroupPipeline()),
    ])
    const fx = await getEffectiveUsdToInrRate()

    const todayLlmSpendUsd = Number(todayLogAgg?.[0]?.sum || 0)
    const todayOpenrouterSpendUsd = Number(Number(todayLogAgg?.[0]?.openrouterSum || 0).toFixed(5))
    const todayApifySpendUsd = Number(Number(todayLogAgg?.[0]?.apifySum || 0).toFixed(5))
    const todayApifyUnknownCostCalls = Number(todayLogAgg?.[0]?.apifyUnknownCalls || 0)
    const todayPaidSpendUsd = Number(todayLogAgg?.[0]?.paidSum || 0)
    const todayTotalSpendUsd = Number(todayLlmSpendUsd.toFixed(5))

    const candidateReportCostUsd = Number((bucketAllAgg?.[0]?.candidateUsd || 0).toFixed(5))
    const marketScrapeCostUsd = Number((bucketAllAgg?.[0]?.marketUsd || 0).toFixed(5))
    const completedCount = Number(candidateUserAgg?.[0]?.count || 0)
    const completedCostSum = Number(candidateUserAgg?.[0]?.sumCost || 0)
    const openrouterCostSum = Number(candidateUserAgg?.[0]?.openrouterCost || 0)
    const apifyActualCostSum = Number(candidateUserAgg?.[0]?.apifyCost || 0)
    const apifyCalls = Number(candidateUserAgg?.[0]?.apifyCalls || 0)
    const apifyUnknownCostCalls = Number(candidateUserAgg?.[0]?.apifyUnknownCalls || 0)
    const perLead = (sum) => (completedCount > 0 ? Number((sum / completedCount).toFixed(5)) : 0)
    // Cost-toggle contract (27 Dec 2026): "OpenRouter only" is the default
    // per-candidate number; "All cost" adds the Apify share. These were
    // previously the SAME value, so the toggle changed nothing on screen.
    const avgOpenrouterCostPerLeadUsd = perLead(openrouterCostSum)
    const avgApifyActualCostPerLeadUsd = perLead(apifyActualCostSum)
    // All-cost with actuals only (unknown Apify rows contribute 0 here).
    const avgTotalCostPerLeadUsd = perLead(openrouterCostSum + apifyActualCostSum)
    // All-cost where unknown Apify rows carry the flat estimate — the UI
    // must label this figure as an estimate, never as the actual bill.
    const avgTotalWithApifyEstimateUsd = perLead(
      openrouterCostSum +
        apifyActualCostSum +
        apifyUnknownCostCalls * APIFY_ESTIMATED_COST_PER_SCRAPE_USD
    )
    const avgCandidateCostUsd = avgTotalCostPerLeadUsd
    const avgCostPerLeadUsd = avgTotalCostPerLeadUsd
    const avgInputTokens = Math.round(todayLogAgg?.[0]?.avgIn || 0)
    const avgOutputTokens = Math.round(todayLogAgg?.[0]?.avgOut || 0)

    const byModel = (byModelAgg || []).map((m) => ({
      model: m._id?.model || 'unknown',
      provider: m._id?.provider || 'unknown',
      costUsd: Number((m.costUsd || 0).toFixed(5)),
      costInr: Number(((m.costUsd || 0) * fx.rate).toFixed(2)),
      calls: m.calls || 0,
      tokens: m.tokens || 0,
      promptTokens: m.promptTokens || 0,
      completionTokens: m.completionTokens || 0,
      reasoningTokens: m.reasoningTokens || 0,
      unknownCostCalls: m.unknownCostCalls || 0,
    }))

    const dailyTrend = Array.from(foldDailyCostRows(dailyTrendAgg).values()) // Round18 DB-grouped rows
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((d) => ({
        date: d.date,
        costUsd: Number(d.costUsd.toFixed(5)),
        costInr: Number((d.costUsd * fx.rate).toFixed(2)),
        candidateReportCostUsd: Number(d.candidateReportCostUsd.toFixed(5)),
        marketScrapeCostUsd: Number(d.marketScrapeCostUsd.toFixed(5)),
        calls: d.calls,
      }))

    const phaseCounts = foldPhaseRows(reportPhaseUsers) // Round18 DB-grouped phase rows
    const phaseBottlenecks = [
      { phaseId: 1, label: 'Phase 1: Resume -> Screen', count: phaseCounts[1] },
      { phaseId: 2, label: 'Phase 2: Screen -> Tech', count: phaseCounts[2] },
      { phaseId: 3, label: 'Phase 3: Tech -> Final', count: phaseCounts[3] },
      { phaseId: 4, label: 'Phase 4: Final -> Offer', count: phaseCounts[4] },
    ]

    const agg = reportAgg[0] || {}
    const round1 = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 10) / 10 : null)

    return res.status(200).json(adminCacheSet('admin-stats', {
      success: true,
      usdToInrRate: fx.rate,
      usdRateSource: fx.source,
      stats: {
        totalUsers: totalUsers ?? 0,
        verifiedUsers: verifiedUsers ?? 0,
        withResume: withResume ?? 0,
        withReport: withReport ?? 0,
        newThisWeek: newThisWeek ?? 0,
        newToday: newToday ?? 0,
        todayLlmSpendUsd: todayTotalSpendUsd,
        todayTotalSpendUsd,
        todayTotalSpendInr: Number((todayTotalSpendUsd * fx.rate).toFixed(2)),
        todayOpenrouterSpendUsd,
        todayOpenrouterSpendInr: Number((todayOpenrouterSpendUsd * fx.rate).toFixed(2)),
        todayApifySpendUsd,
        todayApifySpendInr: Number((todayApifySpendUsd * fx.rate).toFixed(2)),
        todayApifyUnknownCostCalls,
        todayPaidSpendUsd: Number(todayPaidSpendUsd.toFixed(5)),
        todayFreeTierValueUsd: 0,
        todayLlmSpendInr: Number((todayLlmSpendUsd * fx.rate).toFixed(2)),
        avgCostPerLeadUsd,
        avgCandidateCostUsd,
        avgCandidateCostInr: Number((avgCandidateCostUsd * fx.rate).toFixed(2)),
        candidateReportCostUsd,
        candidateReportCostInr: Number((candidateReportCostUsd * fx.rate).toFixed(2)),
        marketScrapeCostUsd,
        marketScrapeCostInr: Number((marketScrapeCostUsd * fx.rate).toFixed(2)),
        avgTotalCostPerLeadUsd,
        avgTotalCostPerLeadInr: Number((avgTotalCostPerLeadUsd * fx.rate).toFixed(2)),
        avgOpenrouterCostPerLeadUsd,
        avgOpenrouterCostPerLeadInr: Number((avgOpenrouterCostPerLeadUsd * fx.rate).toFixed(2)),
        avgApifyActualCostPerLeadUsd,
        avgApifyActualCostPerLeadInr: Number((avgApifyActualCostPerLeadUsd * fx.rate).toFixed(2)),
        avgTotalWithApifyEstimateUsd,
        avgTotalWithApifyEstimateInr: Number((avgTotalWithApifyEstimateUsd * fx.rate).toFixed(2)),
        apifyCalls,
        apifyUnknownCostCalls,
        apifyEstimatedCostPerScrapeUsd: APIFY_ESTIMATED_COST_PER_SCRAPE_USD,
        avgCostPerLeadInr: Number((avgCostPerLeadUsd * fx.rate).toFixed(2)),
        avgInputTokens,
        avgOutputTokens,
        avgReasoningTokens: Math.round(todayLogAgg?.[0]?.avgReasoning || 0),
        todayUnknownCostCalls: todayLogAgg?.[0]?.unknownCostCalls || 0,
        todayUsageMissingCalls: todayLogAgg?.[0]?.usageMissingCalls || 0,
        usdToInrRate: fx.rate,
        usdRateSource: fx.source,
        avgCareerScore: round1(agg.avgCareer),
        avgResumeScore: round1(agg.avgResume),
        avgLinkedinScore: round1(agg.avgLinkedin),
        byModel,
        dailyTrend,
        phaseBottlenecks,
      },
    }))
  } catch (err) {
    console.error('[admin/stats]', err)
    return res.status(500).json({ success: false, message: 'Failed to load stats.' })
  }
}

// ─── CSV export (same filters as the table) ──────────────────────────────────

const csvEscape = csvCell // Round9: formula-injection-safe (utils/csvEscape.js)

export const exportUsersCsv = async (req, res) => {
  try {
    const filters = buildUserFilters(req.query)
    const sort = SORTS[req.query.sort] || SORTS.newest
    const users = await User.find(filters)
      .sort(sort)
      .limit(5000)
      .select(['email isVerified createdAt resumeName linkedinUrl aiReport.career_health_score aiReport.gps_score aiReport.score aiReport.resume_agent.dashboard.score aiReport.linkedin_agent.score aiReport.linkedin_agent.activitySignals aiReport.resume_json.target_role aiReport.resume_agent.candidateSnapshot.primaryProfile', ...CANONICAL_SCORE_SELECT].join(' '))
      .lean()

    const header = ['Email', 'Joined', 'Verified', 'Has Resume', 'Resume File', 'LinkedIn URL', 'Target Role', 'Career Score', 'Resume Score', 'LinkedIn Score', 'LinkedIn Activity', 'Profile']
    const rows = users.map((u) => {
      const s = extractScores(u)
      return [
        u.email,
        new Date(u.createdAt).toISOString().slice(0, 10),
        u.isVerified ? 'yes' : 'no',
        u.resumeName ? 'yes' : 'no',
        u.resumeName || '',
        u.linkedinUrl || '',
        s.targetRole || '',
        s.careerScore ?? '',
        s.resumeScore ?? '',
        s.linkedinScore ?? '',
        s.linkedinActivityTier || (s.isGhostProfile ? 'Ghost' : ''),
        s.primaryProfile || '',
      ]
    })

    const csv = [header, ...rows].map((r) => r.map(csvEscape).join(',')).join('\r\n')
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', `attachment; filename="crafture_users_${new Date().toISOString().slice(0, 10)}.csv"`)
    return res.send('\ufeff' + csv)
  } catch (err) {
    console.error('Admin exportUsersCsv error:', err)
    return res.status(500).json({ success: false, message: 'Failed to export CSV.' })
  }
}

// ─── Per-agent analytics (Phase E) ───────────────────────────────────────────
// Reads AgentRun (runs, latency, tokens, judge) + FindingFeedback (acceptance)
// for the last 30 days. Answers: "which agent earns its cost?"

const percentile = (sorted, p) => {
  if (!sorted.length) return null
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))
  return sorted[idx]
}

export const getAgentAnalytics = async (_req, res) => {
  try {
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)

    const [runAgg, feedbackAgg] = await Promise.all([
      AgentRun.aggregate([
        { $match: { createdAt: { $gte: since } } },
        {
          $group: {
            _id: '$agent',
            runs: { $sum: 1 },
            successes: { $sum: { $cond: [{ $eq: ['$status', 'SUCCESS'] }, 1, 0] } },
            cached: { $sum: { $cond: [{ $eq: ['$cached', true] }, 1, 0] } },
            latencies: { $push: '$latencyMs' },
            inputTokens: { $sum: { $ifNull: ['$cost.inputTokens', 0] } },
            outputTokens: { $sum: { $ifNull: ['$cost.outputTokens', 0] } },
            avgJudge: { $avg: { $cond: [{ $ifNull: ['$judgeScore', false] }, '$judgeScore', null] } },
            models: { $addToSet: { $ifNull: ['$model', 'unknown'] } },
          },
        },
        { $sort: { runs: -1 } },
      ]),
      FindingFeedback.aggregate([
        { $match: { createdAt: { $gte: since } } },
        {
          $group: {
            _id: '$agent',
            up: { $sum: { $cond: [{ $eq: ['$rating', 'up'] }, 1, 0] } },
            down: { $sum: { $cond: [{ $eq: ['$rating', 'down'] }, 1, 0] } },
          },
        },
      ]),
    ])

    const fbByAgent = Object.fromEntries(feedbackAgg.map((f) => [f._id, f]))

    const agents = runAgg.map((a) => {
      const latencies = [...(a.latencies || [])].sort((x, y) => x - y)
      const fb = fbByAgent[a._id] || { up: 0, down: 0 }
      return {
        agent: a._id,
        runs: a.runs,
        successRate: a.runs ? Math.round((a.successes / a.runs) * 100) : null,
        cacheRate: a.runs ? Math.round((a.cached / a.runs) * 100) : null,
        avgLatencyMs: latencies.length ? Math.round(latencies.reduce((x, y) => x + y, 0) / latencies.length) : null,
        p50LatencyMs: percentile(latencies, 50),
        p95LatencyMs: percentile(latencies, 95),
        inputTokens: a.inputTokens,
        outputTokens: a.outputTokens,
        avgJudgeScore: a.avgJudge !== null && a.avgJudge !== undefined ? Math.round(a.avgJudge * 10) / 10 : null,
        models: (a.models || []).filter(Boolean).slice(0, 3),
        thumbsUp: fb.up,
        thumbsDown: fb.down,
        acceptanceRate: fb.up + fb.down > 0 ? Math.round((fb.up / (fb.up + fb.down)) * 100) : null,
      }
    })

    return res.status(200).json({
      success: true,
      windowDays: 30,
      feedbackTotal: feedbackAgg.reduce((a, f) => a + f.up + f.down, 0),
      agents,
    })
  } catch (err) {
    console.error('Admin getAgentAnalytics error:', err)
    return res.status(500).json({ success: false, message: 'Failed to load agent analytics.' })
  }
}

export default {
  adminLoginController,
  listUsers,
  getUserDetail,
  downloadResume,
  downloadReport,
  deleteUser,
  bulkDeleteUsers,
  getStats,
  exportUsersCsv,
  getAgentAnalytics,
}
