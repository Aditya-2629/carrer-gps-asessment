/**
 * One-time zero-cost backfill script: populates marketProfile.domainSkills
 * from existing JobMarketVersion.jobs[] in MongoDB without re-scraping Apify.
 *
 * Usage: node backend/scripts/backfillDomainSkills.js
 */
import 'dotenv/config'
import mongoose from 'mongoose'
import JobMarketVersion from '../models/JobMarketVersion.js'
import { backfillDomainSkillsOnMarketVersions } from '../agents/resume/market/marketSkillDemandRegistry.js'

const uri = process.env.MONGODB_URI || process.env.MONGO_URI
if (!uri) {
  console.error('MONGODB_URI / MONGO_URI not set.')
  process.exit(1)
}

await mongoose.connect(uri)
const res = await backfillDomainSkillsOnMarketVersions(JobMarketVersion)
console.log('[BackfillDomainSkills] Completed:', res)
await mongoose.disconnect()
