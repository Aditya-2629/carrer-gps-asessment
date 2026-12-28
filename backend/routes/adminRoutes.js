/**
 * Admin Panel routes — /api/admin
 * Login is public; everything else sits behind the adminGuard.
 */

import { Router } from 'express'
import {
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
} from '../controllers/adminController.js'
import {
  listMarketBuckets,
  getMarketBucketDetail,
  refreshAllMarketBuckets,
  refreshSingleMarketBucket,
  getMarketRefreshJobStatus,
  activateBucketVersion,
  getBucketSkillsTaxonomy,
  upsertBucketSkill,
  deleteBucketSkill,
  deleteBucketCascade,
  bulkDeleteBuckets,
  scrapeAllActiveBuckets,
  createSpecializedBucket,
  reSanitizeBucketTaxonomy,
  rebalanceBucketTiers,
  createMarketBucket,
  updateBucketSkillsBulk,
  deleteBucketJd,
} from '../controllers/adminMarketController.js'
import {
  listLeads,
  getLeadStats,
  updateLeadStage,
  deleteLead,
  exportLeadsCsv,
  getCandidateDossier,
  overrideBulletRewrite,
  getAppSettings,
  updateAppSettings,
  testResendEmail,
  toggleLeadUnlock,
  deliverFullReport,
  generateLeadPrepDoc,
  downloadLeadPrepDocPdf,
} from '../controllers/adminLeadController.js'
import {
  getEngineConfig,
  createDynamicRole,
  updateScrapeSlider,
  injectDynamicKey,
  deleteDynamicKey,
  testDynamicKey,
  getEngineKeys,
  toggleEngineKey,
  triggerLiveBucketScrape,
  updateEngineConfig,
  getAdminHealth,
} from '../controllers/adminDynamicController.js'
import {
  getFallbackAndErrorAnalytics,
  getLlmCallsAndQuotas,
  purgeKeyCooldowns,
  resetCooldowns,
  pingJevDecisions,
  getSelfLearningInsights,
  getOpenRouterBalance,
  getOpenRouterModels,
  getAnalyticsOverview,
  getPostHogAnalytics,
  deleteGhostLead,
  bulkDeleteGhostLeads,
  exportGhostLeadsCsv,
  getSystemStorage,
  cleanupStaleSessions,
  getAttributionAnalytics,
  getSkillGapHeatmap,
} from '../controllers/adminTelemetryController.js'
import {
  bulkCreateAccessCodes,
  listAccessCodes,
  revokeAccessCode,
} from '../controllers/adminAccessCodeController.js'
import {
  listAdminErrors,
  getAdminError,
  resolveAdminError,
} from '../controllers/adminErrorController.js'
import { adminGuard, generatePreviewToken } from '../utils/adminAuth.js'
import mongoose from 'mongoose'
import { wrapRouter } from '../utils/asyncHandler.js' // Round17 async-crash class: har handler surakshit

const router = Router()
wrapRouter(router) // Round17: async throw = honest 500, poora process crash nahi

// Public admin login
router.post('/login', adminLoginController)

// Protected behind admin token guard
router.use(adminGuard)

// ── Lead Intelligence & CRM Pipeline ─────────────────────────────────────────
router.get('/leads/stats', getLeadStats)
router.get('/leads/export.csv', exportLeadsCsv)
router.get('/leads', listLeads)
router.get('/leads/:id/dossier', getCandidateDossier)
// 28 Dec: signed 15-min preview token — bare userId link candidate
// domain par stale token/store se locked dikhta tha.
router.post('/leads/:id/preview-link', (req, res) => {
  const id = String(req.params.id || '')
  if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ success: false, message: 'Invalid candidate id.' })
  const minted = generatePreviewToken(id)
  return res.status(200).json({ success: true, userId: id, previewToken: minted.token, expiresAt: minted.expiresAt })
})
router.patch('/leads/:id', updateLeadStage)
router.delete('/leads/:id', deleteLead)
router.patch('/leads/:id/unlock', toggleLeadUnlock)
router.post('/leads/:id/unlock', toggleLeadUnlock)
router.post('/leads/:id/deliver', deliverFullReport)
router.post('/leads/:id/deliver-full', deliverFullReport)
router.post('/leads/:id/override-bullet', overrideBulletRewrite)
router.post('/leads/:id/prep-doc/generate', generateLeadPrepDoc)
router.get('/leads/:id/prep-doc/pdf', downloadLeadPrepDocPdf)

// ── Access Codes / Coupons (single-use, admin-generated) ────────────────────
router.get('/access-codes', listAccessCodes)
router.post('/access-codes/bulk-generate', bulkCreateAccessCodes)
router.post('/access-codes/bulk', bulkCreateAccessCodes) // old-backend alias
router.post('/access-codes/:id/revoke', revokeAccessCode)
router.patch('/access-codes/:id/revoke', revokeAccessCode) // old-backend alias

// ── Error Tracking (grouped step+code, plain-language summary) ──────────────
router.get('/errors', listAdminErrors)
router.get('/errors/:id', getAdminError)
router.post('/errors/:id/resolve', resolveAdminError)

// ── Global App Settings (50% Teaser Mode & CTAs) ─────────────────────────────
router.get('/settings', getAppSettings)
router.patch('/settings', updateAppSettings)
router.post('/settings/test-email', testResendEmail)

// ── Zero-Restart Dynamic Engine & SmartKeyPool ──────────────────────────────
router.get('/health', getAdminHealth)
router.get('/engine/config', getEngineConfig)
router.patch('/engine/config', updateEngineConfig)
router.post('/engine/roles', createDynamicRole)
router.post('/engine/scrape-slider', updateScrapeSlider)
router.get('/engine/keys', getEngineKeys)
router.post('/engine/keys', injectDynamicKey)
router.delete('/engine/keys', deleteDynamicKey)
router.post('/engine/keys/test', testDynamicKey)
router.post('/engine/keys/toggle', toggleEngineKey)
router.post('/engine/scrape/:bucketKey', triggerLiveBucketScrape)

// ── Observability Hub, LLM Telemetry & Fallback Analytics ────────────────────
router.get('/telemetry/fallbacks-and-errors', getFallbackAndErrorAnalytics)
router.get('/telemetry/llm-calls-and-quotas', getLlmCallsAndQuotas)
router.get('/telemetry/openrouter-balance', getOpenRouterBalance)
router.get('/telemetry/openrouter-models', getOpenRouterModels)
router.get('/analytics/overview', getAnalyticsOverview)
router.get('/analytics/posthog', getPostHogAnalytics)
router.delete('/analytics/ghosts/:sessionId', deleteGhostLead)
router.delete('/analytics/ghosts', bulkDeleteGhostLeads)
router.get('/analytics/ghosts/export.csv', exportGhostLeadsCsv)
router.get('/analytics/attribution', getAttributionAnalytics)
router.get('/analytics/skill-gaps', getSkillGapHeatmap)
router.get('/system/storage', getSystemStorage)
router.post('/system/cleanup-sessions', cleanupStaleSessions)
router.post('/telemetry/purge-cooldowns', purgeKeyCooldowns)
router.post('/telemetry/reset-cooldowns', resetCooldowns)
router.post('/telemetry/ping-jev', pingJevDecisions)
router.get('/telemetry/ping-jev', pingJevDecisions)
router.get('/learning/insights', getSelfLearningInsights)

// ── User Management & Cascade Cleanup ───────────────────────────────────────
router.get('/stats', getStats)
router.get('/agents', getAgentAnalytics)
router.get('/users', listUsers)
router.get('/users/export.csv', exportUsersCsv)
router.post('/users/bulk-delete', bulkDeleteUsers)
router.delete('/users/bulk', bulkDeleteUsers)
router.get('/users/:id', getUserDetail)
router.get('/users/:id/resume', downloadResume)
router.get('/users/:id/report', downloadReport)
router.delete('/users/:id', deleteUser)

// ── Market Library Operations & Taxonomy CRUD ─────────────────────────────────
router.get('/market-library', listMarketBuckets)
router.post('/market-library', createMarketBucket)
router.post('/market-library/bulk-delete', bulkDeleteBuckets)
router.post('/market-library/refresh', refreshAllMarketBuckets)
router.post('/market-library/scrape-all', scrapeAllActiveBuckets)
router.post('/market-library/create-specialized', createSpecializedBucket)
router.get('/market-library/refresh/:jobId', getMarketRefreshJobStatus)
router.get('/market-library/:bucketKey/skills', getBucketSkillsTaxonomy)
router.patch('/market-library/:bucketKey/skills', updateBucketSkillsBulk)
router.post('/market-library/:bucketKey/re-sanitize', reSanitizeBucketTaxonomy)
router.post('/market-library/:bucketKey/rebalance-tiers', rebalanceBucketTiers)
router.post('/market-buckets/:bucketKey/rebalance-tiers', rebalanceBucketTiers)
router.post('/market-library/:bucketKey/skills', upsertBucketSkill)
router.delete('/market-library/:bucketKey/skills/:skillName', deleteBucketSkill)
router.delete('/market-library/:bucketKey/jds/:jdId', deleteBucketJd)
router.delete('/market-library/:bucketKey', deleteBucketCascade)
router.get('/market-library/:bucketKey', getMarketBucketDetail)
router.post('/market-library/refresh/:bucketKey', refreshSingleMarketBucket)
router.post('/market-library/activate/:bucketKey/:version', activateBucketVersion)

export default router
