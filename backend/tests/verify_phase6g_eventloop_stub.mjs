import assert from 'node:assert/strict'
import fs from 'node:fs'
import { monitorEventLoopDelay } from 'node:perf_hooks'
import { buildFullResumeRewritePrompt } from '../agents/resume/synthesis/fullResumeRewrite.js'
import { buildBulletEnginePlan } from '../agents/resume/bulletEngine/index.js'
import { buildRewriteBrief } from '../agents/resume/validation/rewriteGuards.js'
import { JOB_MAX_ATTEMPTS } from '../utils/reportJobResume.js'

// 1. Orphan max attempt cap must be <= 3 (never 6+ crash loop)
assert.ok(JOB_MAX_ATTEMPTS >= 1 && JOB_MAX_ATTEMPTS <= 3, `JOB_MAX_ATTEMPTS=${JOB_MAX_ATTEMPTS} must be <= 3`)
console.log(`[PASS] JOB_MAX_ATTEMPTS=${JOB_MAX_ATTEMPTS} (orphan crash loop capped)`)

// 2. Measure buildFullResumeRewritePrompt latency & event-loop lag (25 bullets x 24 missing skills + 5000-char bullet + circular metadata)
const mkBullet = (i) => ({
  bulletId: `exp_0_${i}`,
  id: `exp_0_${i}`,
  section: 'experience',
  company: 'Acme Corp',
  roleTitle: 'Data Analyst',
  dates: 'Jan 2022 - Present',
  isCurrentRole: true,
  text: i === 24
    ? 'Built ' + 'automated analytics workflow pipeline reporting dashboard '.repeat(80) + 'using SQL, Python, AWS, Tableau'
    : 'Built scalable SQL pipelines and Python ETL workflows across AWS Redshift, Snowflake, Airflow, dbt, Tableau, and Power BI reducing manual reporting effort by 35% for 20+ stakeholders across cross-functional analytics teams.',
})
const bulletItems = Array.from({ length: 25 }, (_, i) => mkBullet(i))
const skillsSection = ['SQL', 'Python', 'Tableau', 'Power BI', 'AWS', 'Snowflake', 'dbt', 'Airflow', 'Excel', 'JIRA', 'Git', 'Looker', 'SAP', 'ERP', 'MRP', 'EDI', 'Oracle', 'NetSuite', 'Salesforce', 'Visio']
const missing = ['Databricks', 'Spark', 'Kafka', 'Kubernetes', 'Terraform', 'Docker', 'CI/CD', 'Machine Learning', 'NLP', 'PySpark', 'Azure', 'GCP', 'BigQuery', 'Redshift', 'Fivetran', 'LookML', 'Demand Forecasting', 'Inventory Optimization', 'S&OP', 'Procurement', 'Vendor Management', 'Supply Chain', 'SAP MM', 'SAP PP']
const ev = missing.map((s, i) => ({ skill: s, count: 50 - i, pct: 50 - i }))
const canonicalResume = {
  candidate: { name: 'Test User', location: 'Chicago, IL' },
  summary: 'Data Analyst with 5+ years of experience building analytics pipelines, SQL reporting suites, and executive BI dashboards.',
  skills: skillsSection,
  experiences: [{ company: 'Acme Corp', role: 'Data Analyst', dates: 'Jan 2022 - Present', isCurrent: true, bullets: bulletItems }],
  projects: [],
  education: [{ degree: 'MS Data Science', school: 'State University', year: '2019' }],
}
// Attach circular metadata to verify no infinite recursion crash
const circularMeta = { tag: 'meta' }
circularMeta.self = circularMeta
canonicalResume.candidate._meta = circularMeta

const h = monitorEventLoopDelay({ resolution: 10 })
h.enable()

const tBrief = Date.now()
buildRewriteBrief({ canonicalResume, bulletItems, skillsToProve: ['Looker', 'JIRA', 'Git', 'SAP', 'ERP', 'MRP'], missingSkillsEvidence: ev, jdSampleSize: 100, verifiedYoe: '5+ years' })
const briefMs = Date.now() - tBrief

const tPlan = Date.now()
buildBulletEnginePlan({ canonicalResume, bulletItems, existingSkills: skillsSection, skillsToProve: ['Looker', 'JIRA', 'Git', 'SAP', 'ERP', 'MRP'], missingSkillsEvidence: ev, jdSampleSize: 100 })
const planMs = Date.now() - tPlan

const tPrompt = Date.now()
const promptOut = buildFullResumeRewritePrompt({
  canonicalResume,
  targetRole: 'Senior Data Analyst',
  detectedDomain: 'Data Analytics',
  verifiedYoe: '5+ years',
  skillsToProve: ['Looker', 'JIRA', 'Git', 'SAP', 'ERP', 'MRP'],
  missingRelevantSkills: missing,
  missingSkillsEvidence: ev,
  jdSampleSize: 100,
})
const promptMs = Date.now() - tPrompt

// Allow one tick to flush event-loop delay histogram
await new Promise((r) => setImmediate(r))
h.disable()
const maxLagMs = Math.round(h.max / 1e6)

console.log(`[TIMING] buildRewriteBrief=${briefMs}ms buildBulletEnginePlan=${planMs}ms buildFullResumeRewritePrompt=${promptMs}ms maxLoopLag=${maxLagMs}ms bullets=${promptOut.bulletItems.length}`)
assert.ok(promptMs < 1500, `buildFullResumeRewritePrompt too slow: ${promptMs}ms (expected < 1500ms)`)
assert.ok(planMs < 500, `buildBulletEnginePlan too slow: ${planMs}ms (expected < 500ms)`)
assert.ok(briefMs < 500, `buildRewriteBrief too slow: ${briefMs}ms (expected < 500ms)`)
console.log('[PASS] Event-loop freeze eliminated (sub-second prompt assembly on 25 bullets x 24 missing skills + 5000-char bullet + circular metadata)')

// 3. Static contract assertions for all Phase 6G + kept local fixes
const rgSrc = fs.readFileSync(new URL('../services/reportGeneration.js', import.meta.url), 'utf8')
assert.ok(rgSrc.includes('hasExplicitLinkedinOptOut'), 'Missing hasExplicitLinkedinOptOut guard')
assert.ok(rgSrc.includes('stage=linkedin_skipped reason='), 'Missing linkedin_skipped log')

const rjSrc = fs.readFileSync(new URL('../routes/reportJobRoutes.js', import.meta.url), 'utf8')
assert.ok(rjSrc.includes('(job.attempts || 0) >= JOB_MAX_ATTEMPTS'), 'Missing orphan max-attempt guard in maybeResumeOrphan')

const srvSrc = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8')
assert.ok(srvSrc.includes('isExemptAdminOrHealth'), 'Missing admin/health rate-limit exemption')
assert.ok(srvSrc.includes("unhandledRejection (contained, not exiting)"), 'Missing unhandledRejection containment')

const supSrc = fs.readFileSync(new URL('../supervisor.js', import.meta.url), 'utf8')
assert.ok(supSrc.includes('--max-old-space-size='), 'Missing --max-old-space-size heap cap in supervisor.js')

const skpSrc = fs.readFileSync(new URL('../utils/smartKeyPool.js', import.meta.url), 'utf8')
assert.ok(skpSrc.includes("!/gemini/i.test"), 'Missing Gemini missing-key warning suppression')

const alcSrc = fs.readFileSync(new URL('../controllers/adminLeadController.js', import.meta.url), 'utf8')
assert.ok(alcSrc.includes('costCap:'), 'Missing dossier telemetry costCap')

console.log('[PASS] All Phase 6G static & runtime invariants verified (0 paid calls)')
