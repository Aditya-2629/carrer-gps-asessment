/**
 * One-time idempotent DB cleanup script for JobMarketVersion & JobMarketBucket.
 * Zero Apify cost, zero LLM calls.
 *
 * Usage: node backend/scripts/cleanJobMarketVersions.js
 */
import 'dotenv/config'
import mongoose from 'mongoose'
import JobMarketBucket from '../models/JobMarketBucket.js'
import JobMarketVersion from '../models/JobMarketVersion.js'
import { isValidMarketSkillToken, buildDomainSkillsFromJobs } from '../agents/resume/market/marketSkillDemandRegistry.js'
import { computeMarketSkillTier, canonicalizeSkillName } from '../agents/resume/market/keywordAlignment.js'

const JUNIOR_REJECT_RE = /\b(?:junior|entry[\s-]level|new\s+grad|university\s+graduate|intern|internship|trainee|co-op|apprentice)\b/i

function normalizeJobKey(job = {}) {
  const title = String(job.title || '').toLowerCase().replace(/\s+/g, ' ').trim()
  const company = String(job.company || '').toLowerCase().replace(/\s+/g, ' ').trim()
  return `${title}::${company}`
}

function dedupeJobsKeepBest(jobs = []) {
  const byKey = new Map()
  let dupsRemoved = 0
  for (const job of jobs) {
    const key = normalizeJobKey(job)
    const existing = byKey.get(key)
    if (!existing) {
      byKey.set(key, job)
    } else {
      dupsRemoved += 1
      const curSkills = Array.isArray(job?.skills) ? job.skills.length : 0
      const prevSkills = Array.isArray(existing?.skills) ? existing.skills.length : 0
      const curLen = String(job?.description || job?.normalizedDescription || '').length
      const prevLen = String(existing?.description || existing?.normalizedDescription || '').length
      if (curSkills > prevSkills || (curSkills === prevSkills && curLen > prevLen)) {
        byKey.set(key, job)
      }
    }
  }
  return { jobs: Array.from(byKey.values()), dupsRemoved }
}

function rebuildMarketProfileSkills(jobs = []) {
  const totalJds = jobs.length
  const counts = new Map()
  for (const job of jobs) {
    const seenInJd = new Set()
    for (const raw of (Array.isArray(job?.skills) ? job.skills : [])) {
      const canon = canonicalizeSkillName(String(raw || '').trim())
      if (!canon || !isValidMarketSkillToken(canon)) continue
      const low = canon.toLowerCase()
      if (seenInJd.has(low)) continue
      seenInJd.add(low)
      const prev = counts.get(low)
      if (prev) prev.count += 1
      else counts.set(low, { name: canon, count: 1 })
    }
  }
  return Array.from(counts.values())
    .map(({ name, count }) => {
      const percentage = totalJds > 0 ? Math.min(100, Math.round((count / totalJds) * 100)) : 0
      const category = computeMarketSkillTier(count, totalJds, null, true)
      const priority = category === 'Core' ? 'HIGH' : (category === 'Supporting' ? 'MEDIUM' : 'LOW')
      return {
        name,
        category,
        count,
        frequency: count,
        percentage,
        frequencyRatio: totalJds > 0 ? Number((count / totalJds).toFixed(3)) : 0,
        priority,
        isCore: category === 'Core',
      }
    })
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}

async function run() {
  const uri = process.env.MONGODB_URI || process.env.MONGO_URI
  if (!uri) {
    console.error('MONGODB_URI / MONGO_URI not set.')
    process.exit(1)
  }

  await mongoose.connect(uri)
  console.log('[CleanJobMarketVersions] Connected to MongoDB.')

  const activeVersions = await JobMarketVersion.find({ isArchived: false }).sort({ bucketKey: 1, version: -1 })
  const latestByBucket = new Map()
  for (const doc of activeVersions) {
    if (!latestByBucket.has(doc.bucketKey)) {
      latestByBucket.set(doc.bucketKey, doc)
    }
  }

  // Check software-engineer::6-8 vs software-engineer::3-5 clone status
  const swe35 = latestByBucket.get('software-engineer::3-5')
  const swe68 = latestByBucket.get('software-engineer::6-8')
  let swe68IsClone = false
  if (swe35 && swe68 && Array.isArray(swe35.jobs) && Array.isArray(swe68.jobs) && swe68.jobs.length > 0) {
    const keys35 = new Set(swe35.jobs.map(normalizeJobKey))
    const overlap = swe68.jobs.filter((j) => keys35.has(normalizeJobKey(j))).length
    if (overlap / swe68.jobs.length >= 0.8) {
      swe68IsClone = true
    }
  }

  const summary = []

  for (const [bucketKey, doc] of latestByBucket.entries()) {
    const rawJobs = Array.isArray(doc.jobs) ? doc.jobs : []
    const beforeJds = rawJobs.length
    const [, expPart] = bucketKey.split('::')

    // 1. Archive garbage / obsolete / cloned buckets
    if (/^professional::/i.test(bucketKey)) {
      doc.isArchived = true
      await doc.save()
      await JobMarketBucket.updateOne({ bucketKey }, { $set: { status: 'archived', activeVersion: 0, jobCount: 0 } })
      summary.push({ bucketKey, beforeJds, afterJds: 0, dupsRemoved: 0, juniorRemoved: 0, junkSkillsRemoved: 0, action: 'archived_garbage_bucket' })
      continue
    }

    if (bucketKey === 'software-engineer::6-8' && swe68IsClone) {
      doc.isArchived = true
      await doc.save()
      await JobMarketBucket.updateOne({ bucketKey }, { $set: { status: 'stale', activeVersion: 0, jobCount: 0, needsFullEnrichment: true } })
      summary.push({ bucketKey, beforeJds, afterJds: 0, dupsRemoved: 0, juniorRemoved: 0, junkSkillsRemoved: 0, action: 'archived_cloned_6_8_for_rescrape' })
      continue
    }

    const emptySkillsJobs = rawJobs.filter((j) => !Array.isArray(j.skills) || j.skills.length === 0).length
    if (bucketKey === 'us-it-placement-coach::6-8' && rawJobs.length > 0 && emptySkillsJobs === rawJobs.length) {
      doc.isArchived = true
      await doc.save()
      await JobMarketBucket.updateOne({ bucketKey }, { $set: { status: 'stale', activeVersion: 0, jobCount: 0, needsFullEnrichment: true } })
      summary.push({ bucketKey, beforeJds, afterJds: 0, dupsRemoved: 0, juniorRemoved: 0, junkSkillsRemoved: 0, action: 'archived_empty_skills_bucket' })
      continue
    }

    // 2. Deduplicate jobs[] by normalized (title, company)
    const { jobs: deduped, dupsRemoved } = dedupeJobsKeepBest(rawJobs)

    // 3. Remove Junior/Entry/Graduate/Intern/Trainee titles from 3-5 and 6-8 buckets
    let juniorRemoved = 0
    const isMidOrSeniorBucket = expPart === '3-5' || expPart === '6-8' || expPart === '8+' || bucketKey.includes('::3-5') || bucketKey.includes('::6-8')
    const seniorityFiltered = deduped.filter((j) => {
      if (isMidOrSeniorBucket && JUNIOR_REJECT_RE.test(String(j?.title || ''))) {
        juniorRemoved += 1
        return false
      }
      return true
    })

    // 4. Strip boilerplate/non-skill tokens from every job's skills
    let junkSkillsRemoved = 0
    const cleanedJobs = seniorityFiltered.map((j) => {
      const origSkills = Array.isArray(j.skills) ? j.skills : []
      const cleanSkills = []
      const seen = new Set()
      for (const s of origSkills) {
        const str = String(s || '').trim()
        if (!isValidMarketSkillToken(str)) {
          junkSkillsRemoved += 1
          continue
        }
        const canon = canonicalizeSkillName(str)
        const low = canon.toLowerCase()
        if (!seen.has(low)) {
          seen.add(low)
          cleanSkills.push(canon)
        }
      }
      const obj = typeof j.toObject === 'function' ? j.toObject() : { ...j }
      obj.skills = cleanSkills
      return obj
    })

    // 5. Recompute totalJds, marketProfile.skills, and marketProfile.domainSkills
    const rebuiltSkills = rebuildMarketProfileSkills(cleanedJobs)
    const domainSkills = buildDomainSkillsFromJobs(cleanedJobs)
    const totalJds = cleanedJobs.length

    doc.jobs = cleanedJobs
    doc.marketProfile = {
      ...(typeof doc.marketProfile?.toObject === 'function' ? doc.marketProfile.toObject() : (doc.marketProfile || {})),
      bucketKey,
      sampleSize: totalJds,
      totalAnalyzed: totalJds,
      skills: rebuiltSkills,
      domainSkills,
      topKeywords: rebuiltSkills.slice(0, 20).map((s) => s.name),
    }
    doc.validationSummary = {
      ...(doc.validationSummary || {}),
      isValid: totalJds >= 8,
      checkedAt: new Date(),
      jobCount: totalJds,
    }
    doc.markModified('jobs')
    doc.markModified('marketProfile')
    await doc.save()

    await JobMarketBucket.updateOne(
      { bucketKey },
      { $set: { jobCount: totalJds, ...(totalJds < 8 ? { status: 'stale' } : {}) } }
    )

    summary.push({
      bucketKey,
      beforeJds,
      afterJds: totalJds,
      dupsRemoved,
      juniorRemoved,
      junkSkillsRemoved,
      action: 'cleaned',
    })
  }

  console.table(summary)

  // Read-only verification pass
  const remaining = await JobMarketVersion.find({ isArchived: false }).lean()
  console.log(`[CleanJobMarketVersions] Read-only check: ${remaining.length} active JobMarketVersion docs remaining.`)
  for (const r of remaining) {
    const profSkills = r.marketProfile?.skills || []
    const badTokens = profSkills.filter((s) => !isValidMarketSkillToken(s.name)).map((s) => s.name)
    console.log(`  - ${r.bucketKey} (v${r.version}): jobs=${r.jobs?.length || 0}, sampleSize=${r.marketProfile?.sampleSize || 0}, skills=${profSkills.length}, badTokens=${badTokens.length}`)
  }

  await mongoose.disconnect()
}

run().catch((err) => {
  console.error('[CleanJobMarketVersions] Error:', err)
  process.exit(1)
})
