/**
 * One-time idempotent DB Phase-1 cleanup script (0 LLM / 0 Apify calls).
 * - Purges poisoned VALID_SKILL entries in SkillDecisionCache
 * - Prunes bloated archived JobMarketVersion history (keeps active + max 1 recent backup per bucketKey)
 * - Syncs AppSettings socialLinks & socialLinksConfig and clears DB apiKeys.apify when .env token is set
 *
 * Usage: node backend/scripts/cleanupDbPhase1.mjs
 */
import 'dotenv/config'
import mongoose from 'mongoose'
import SkillDecisionCache from '../models/SkillDecisionCache.js'
import JobMarketVersion from '../models/JobMarketVersion.js'
import AppSettings, { normalizeSocialLinksConfig } from '../models/AppSettings.js'
import { isValidMarketSkillToken } from '../agents/resume/market/marketSkillDemandRegistry.js'

const GENERIC_SOFT_PHRASES = new Set([
  'best practices',
  'team collaboration',
  'concept communication',
  'experience transformation',
  'supplier utilization',
  'programming languages',
  'soft skills',
  'problem solving',
  'critical thinking',
  'attention to detail',
])

function isPoisonedCachedSkill(term = '') {
  const clean = String(term || '').trim()
  const low = clean.toLowerCase()
  if (!clean) return true
  if (GENERIC_SOFT_PHRASES.has(low)) return true
  if (/(?:www\.|\.com\b|\.gov\b|\.org\b|\.net\b)/i.test(low)) return true
  return !isValidMarketSkillToken(clean)
}

async function run() {
  const uri = process.env.MONGODB_URI || process.env.MONGO_URI
  if (!uri) {
    console.error('MONGODB_URI / MONGO_URI not set.')
    process.exit(1)
  }

  await mongoose.connect(uri)
  console.log('[CleanupDbPhase1] Connected to MongoDB.')

  // 1. SkillDecisionCache cleanup
  const skillCacheBefore = await SkillDecisionCache.countDocuments()
  const validDocs = await SkillDecisionCache.find({
    $or: [{ decision: 'VALID_SKILL' }, { isSkill: true }],
  }).select('_id termLower canonical').lean()

  const poisonedIds = validDocs
    .filter((d) => isPoisonedCachedSkill(d.termLower) || (d.canonical && isPoisonedCachedSkill(d.canonical)))
    .map((d) => d._id)

  let skillCacheDeleted = 0
  if (poisonedIds.length > 0) {
    const delRes = await SkillDecisionCache.deleteMany({ _id: { $in: poisonedIds } })
    skillCacheDeleted = delRes.deletedCount || 0
  }
  const skillCacheAfter = await SkillDecisionCache.countDocuments()

  // 2. JobMarketVersion history pruning (keep active non-archived + max 1 most-recent archived backup per bucketKey)
  const versionsBefore = await JobMarketVersion.countDocuments()
  const allVersions = await JobMarketVersion.find({})
    .select('_id bucketKey version isArchived')
    .sort({ bucketKey: 1, version: -1 })
    .lean()

  const byBucket = new Map()
  for (const v of allVersions) {
    if (!byBucket.has(v.bucketKey)) byBucket.set(v.bucketKey, [])
    byBucket.get(v.bucketKey).push(v)
  }

  const versionIdsToDelete = []
  for (const [, docs] of byBucket.entries()) {
    const activeDocs = docs.filter((d) => !d.isArchived)
    const archivedDocs = docs.filter((d) => d.isArchived)
    // Keep at most 1 active (highest version) + at most 1 most-recent archived backup
    if (activeDocs.length > 1) {
      for (const extraActive of activeDocs.slice(1)) {
        versionIdsToDelete.push(extraActive._id)
      }
    }
    if (archivedDocs.length > 1) {
      for (const oldArchived of archivedDocs.slice(1)) {
        versionIdsToDelete.push(oldArchived._id)
      }
    }
  }

  let versionsDeleted = 0
  if (versionIdsToDelete.length > 0) {
    const delVerRes = await JobMarketVersion.deleteMany({ _id: { $in: versionIdsToDelete } })
    versionsDeleted = delVerRes.deletedCount || 0
  }
  const versionsAfter = await JobMarketVersion.countDocuments()

  // 3. AppSettings (key: 'global') sync + clear DB apiKeys.apify if .env is set
  let appSettingsUpdated = false
  let apifyClearedFromDb = false
  const settingsDoc = await AppSettings.findOne({ key: 'global' })
  if (settingsDoc) {
    const cfg = normalizeSocialLinksConfig(settingsDoc.socialLinksConfig)
    const itemByKey = new Map(cfg.items.map((it) => [it.key, it]))

    const canonicalLinkedin = 'https://www.linkedin.com/company/crafture-me'
    const canonicalWebsite = 'https://crafture.me'

    const curLinkedin = itemByKey.get('linkedin')?.url || settingsDoc.socialLinks?.linkedin || ''
    const resolvedLinkedin = /crafture/i.test(curLinkedin) || !curLinkedin ? canonicalLinkedin : curLinkedin
    const curWebsite = itemByKey.get('website')?.url || settingsDoc.socialLinks?.website || ''
    const resolvedWebsite = /crafture/i.test(curWebsite) || !curWebsite ? canonicalWebsite : curWebsite

    if (itemByKey.has('linkedin')) itemByKey.get('linkedin').url = resolvedLinkedin
    if (itemByKey.has('website')) itemByKey.get('website').url = resolvedWebsite

    const resolvedInstagram = itemByKey.get('instagram')?.url || settingsDoc.socialLinks?.instagram || 'https://www.instagram.com/crafture.ai'
    const resolvedYoutube = itemByKey.get('youtube')?.url || settingsDoc.socialLinks?.youtube || 'https://www.youtube.com/@crafture'
    if (itemByKey.has('instagram')) itemByKey.get('instagram').url = resolvedInstagram
    if (itemByKey.has('youtube')) itemByKey.get('youtube').url = resolvedYoutube

    settingsDoc.socialLinks = {
      linkedin: resolvedLinkedin,
      instagram: resolvedInstagram,
      youtube: resolvedYoutube,
      website: resolvedWebsite,
    }
    settingsDoc.communityUrl = resolvedLinkedin
    settingsDoc.socialLinksConfig = {
      ...cfg,
      communityUrl: cfg.communityUrl && !/crafture\.in|\/company\/crafture$/i.test(cfg.communityUrl) ? cfg.communityUrl : resolvedLinkedin,
      items: Array.from(itemByKey.values()),
    }

    const hasEnvApify = Boolean((process.env.APIFY_API_TOKEN || process.env.APIFY_API_KEYS || process.env.APIFY_TOKEN || '').trim())
    if (hasEnvApify && settingsDoc.apiKeys && typeof settingsDoc.apiKeys === 'object' && settingsDoc.apiKeys.apify) {
      const nextApiKeys = { ...settingsDoc.apiKeys }
      delete nextApiKeys.apify
      settingsDoc.apiKeys = nextApiKeys
      settingsDoc.markModified('apiKeys')
      apifyClearedFromDb = true
    }

    settingsDoc.markModified('socialLinks')
    settingsDoc.markModified('socialLinksConfig')
    await settingsDoc.save()
    appSettingsUpdated = true
  }
  const appSettingsCount = await AppSettings.countDocuments()

  console.table([
    {
      collection: 'SkillDecisionCache',
      before: skillCacheBefore,
      deleted: skillCacheDeleted,
      after: skillCacheAfter,
    },
    {
      collection: 'JobMarketVersion',
      before: versionsBefore,
      deleted: versionsDeleted,
      after: versionsAfter,
    },
    {
      collection: 'AppSettings',
      before: appSettingsCount,
      deleted: 0,
      after: appSettingsCount,
      note: `synced=${appSettingsUpdated}, apifyClearedFromDb=${apifyClearedFromDb}`,
    },
  ])

  await mongoose.disconnect()
}

run().catch((err) => {
  console.error('[CleanupDbPhase1] Error:', err)
  process.exit(1)
})
