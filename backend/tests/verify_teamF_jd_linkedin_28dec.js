/**
 * TeamF tod-phod 28 Dec 2026 — JD bucket / LinkedIn / specialization /
 * Consulting Projects parser. Zero paid: sab mock/deterministic.
 * Run: node tests/verify_teamF_jd_linkedin_28dec.js
 */
import { ResumeNormalizer } from '../agents/resume/resumeAgent.normalizer.js'
import { classifySpecialization } from '../utils/specializationClassifier.js'
import { deduplicateJds, normalizeJdUrl } from '../agents/resume/market/llmJdSkillAnalyzer.js'
import { buildHarvestActorInput, buildApifyJdScraperInput } from '../integrations/apify/apifyJdScraper.js'
import { runBucketFill, ensureBucketOnUpload, JD_PIPELINE_CONFIG, inFlightBucketFill } from '../jobs/marketJd/jdBucketPipeline.js'
import { normalizeLinkedInUrl, classifyLinkedInInput } from '../utils/linkedinUrlUtils.js'
import { scrapeLinkedInProfile, completedScrapeCache } from '../utils/apifyLinkedInScraper.js'
import { RESUME_PARSER_SYSTEM_PROMPT } from '../agents/resume/parser/aiResumeParserAgent.js'

let pass = 0, fail = 0
const check = (name, cond) => { if (cond) { pass++; console.log(`PASS ${name}`) } else { fail++; console.log(`FAIL ${name}`) } }

// --- Parser: Consulting Projects heading routing ---
for (const h of ['CONSULTING PROJECTS', 'Consulting Projects', 'CLIENT PROJECTS', 'Client Engagements', 'Professional Projects', 'CONSULTING ENGAGEMENTS']) {
  check(`heading "${h}" -> projects`, ResumeNormalizer.matchSectionHeading(h) === 'projects')
}
check('heading "PROJECTS" -> projects (purana)', ResumeNormalizer.matchSectionHeading('PROJECTS') === 'projects')
check('heading "WORK EXPERIENCE" -> experience (projects nahi)', ResumeNormalizer.matchSectionHeading('WORK EXPERIENCE') === 'experience')
const darshanShape = [
  'Darshan Patel', 'Supply Chain Analyst',
  'WORK EXPERIENCE',
  'Accenture | ERP Consultant | Jan 2022 - Present',
  '• Improved fill rate from 60% to 81% across plants',
  'CONSULTING PROJECTS',
  'SAP S/4HANA Global Inventory Visibility Initiative',
  '• Built inventory visibility dashboards for 12 plants',
  'Oracle SCM Supplier Performance & OTIF Tracking',
  '• Tracked OTIF for 200 suppliers',
  'EDUCATION', 'B.Tech, Some University, 2018',
]
const seg = ResumeNormalizer.segmentSections(darshanShape)
check('Darshan shape: projects section mein 2 project title', seg.projects.some((l) => /Inventory Visibility/.test(l)) && seg.projects.some((l) => /OTIF Tracking/.test(l)))
check('Darshan shape: project content experience mein leak 0%', !seg.experience.some((l) => /Inventory Visibility|OTIF Tracking/.test(l)))
check('Darshan shape: education mein project leak 0%', !seg.education.some((l) => /Inventory|OTIF/.test(l)))
check('AI parser prompt: CONSULTING PROJECTS = projects[] rule', /CONSULTING PROJECTS.*projects\[\]/s.test(RESUME_PARSER_SYSTEM_PROMPT))

// --- Specialization: Darshan Healthcare Payer bug ---
const darshanCorpus = 'accenture erp supply chain consultant procurement inventory planning sap mm oracle scm supplier otif fill rate warehouse logistics supported healthcare engagements reporting'
const d = classifySpecialization({ paidCorpus: darshanCorpus, targetRole: 'Supply Chain Analyst', claimedSpec: 'Healthcare Payer / Medicaid / Claims' })
check('Darshan: Healthcare Payer claim reject', d.claimedSpecAccepted === false)
check('Darshan: specialization Supply Chain (healthcare nahi)', d.specialization === 'Supply Chain & Operations')
const sahilCorpus = 'healthcare business analyst medicaid medicare claims adjudication hipaa edi 837 payer health plan prior authorization'
const s = classifySpecialization({ paidCorpus: sahilCorpus, targetRole: 'Healthcare Business Analyst', claimedSpec: 'Healthcare Payer' })
check('Sahil shape: Healthcare Payer accept (>=2 strong anchors)', s.claimedSpecAccepted === true && /Healthcare Payer/.test(s.specialization))
const weakOnly = classifySpecialization({ paidCorpus: 'data analyst sql dashboards healthcare client reporting', targetRole: 'Data Analyst', claimedSpec: 'Healthcare Payer' })
check('Akela weak "healthcare": niche domain nahi, claim reject', weakOnly.specialization === null && weakOnly.claimedSpecAccepted === false)
const generic = classifySpecialization({ paidCorpus: 'software engineer react node apis', targetRole: 'Full Stack Developer', claimedSpec: 'Full-Stack Development' })
check('Non-niche claimed spec classifier scope bahar (accept, evidence caller par)', generic.claimedSpecAccepted === true)

// --- JD dedupe duplicate-zero ---
check('normalizeJdUrl tracking/www/http hataata hai', normalizeJdUrl('http://www.linkedin.com/jobs/view/1234567/?trk=x#y') === 'linkedin.com/jobs/view/1234567')
const dupes = deduplicateJds([
  { title: 'Data Analyst', company: 'Acme Inc', location: 'Austin, TX', url: 'https://www.linkedin.com/jobs/view/data-analyst-1234567?trk=a', description: 'x'.repeat(120) },
  { title: 'Data Analyst', company: 'Acme', location: 'Austin, TX', url: 'http://linkedin.com/jobs/view/1234567/', description: 'x'.repeat(120) },
  { title: 'Data Analyst', company: 'Gamma Inc', location: 'Denver, CO', url: 'https://linkedin.com/jobs/view/7654321', description: 'x'.repeat(120) },
  { title: 'BI Analyst', company: 'Beta LLC', location: 'Remote', url: '', description: 'x'.repeat(120) },
  { title: 'BI Analyst', company: 'Beta', location: 'Remote', url: 'https://example.com/job/9?utm=1', description: 'x'.repeat(120) },
])
check('dedupe: URL variant + repost duplicate 0, alag sheher opening bachi (3 unique)', dupes.length === 3)
const capTest = deduplicateJds(Array.from({ length: 10 }, (_, i) => ({
  title: `Analyst ${i}`, company: 'Deloitte', location: `City ${i}`, url: `https://linkedin.com/jobs/view/${1000000 + i}`, description: 'x'.repeat(120),
})))
check('per-company cap 2 (Deloitte 73/110 wala bug band)', capTest.length === 2)

// --- Apify input caps (duplicate/overspend) ---
const harvest = buildHarvestActorInput({ role: 'Data Analyst', specialization: 'healthcare', maxItems: 110, experienceBucket: '6-8' })
check(`harvest maxItems per-title capped (titles=${harvest.jobTitles.length}, maxItems=${harvest.maxItems}, total cap=${harvest.jobTitles.length * harvest.maxItems} <= 112)`,
  harvest.jobTitles.length * harvest.maxItems <= 112 && harvest.maxItems < 110)
const harvest35 = buildHarvestActorInput({ role: 'Data Analyst', maxItems: 35, experienceBucket: '3-5' })
check('harvest 35 target: total cap >= 35 (matching minimum)', harvest35.jobTitles.length * harvest35.maxItems >= 35)
const bebity = buildApifyJdScraperInput('Data Analyst', { rows: 110, locations: ['United States'] })
check(`bebity rows per-search capped (titles=${bebity.titles.length}, rows=${bebity.rows}, total cap=${bebity.titles.length * bebity.rows} <= 112)`,
  bebity.titles.length * bebity.rows <= 112)
check('saveOnlyUniqueItems ON (duplicate charge band)', bebity.saveOnlyUniqueItems === true)
const bebityOverride = buildApifyJdScraperInput('Data Analyst', { rows: 110, actorInput: { saveOnlyUniqueItems: false } })
check('saveOnlyUniqueItems override se band nahi hota', bebityOverride.saveOnlyUniqueItems === true)

// --- Bucket pipeline: free primary, paid sirf all-free-fail, duplicate ingest zero ---
check('paid fallback default ON, kill switch env', JD_PIPELINE_CONFIG.paidFallbackEnabled === true)
check('free chain saare :free model', JD_PIPELINE_CONFIG.backgroundFreeChain.every((m) => m.endsWith(':free')))
{
  let paidCalls = 0, freeCalls = 0
  const jds = Array.from({ length: 20 }, (_, i) => ({ title: `JD ${i}`, company: `Co ${i}`, location: 'US', url: `https://linkedin.com/jobs/view/${2000000 + i}?trk=z` }))
  const fill = await runBucketFill({
    bucketKey: 'test::3-5',
    scrapeStream: async (onItems) => { onItems(jds); onItems(jds.map((j) => ({ ...j, url: j.url.replace('https://', 'http://www.') }))); return jds },
    analyzeFreeBatch: async (batch) => { freeCalls++; return { analysedJobs: batch } },
    analyzePaidFallbackBatch: async (batch) => { paidCalls++; return { analysedJobs: batch } },
  })
  check('cumulative duplicate ingest: analysed 20 hi (duplicate 0%)', fill.analysedCount === 20)
  check('free success par paid call 0%', paidCalls === 0 && freeCalls === 2)
}
{
  let paidCalls = 0
  const jds = Array.from({ length: 10 }, (_, i) => ({ title: `JD ${i}`, company: `Co ${i}`, location: 'US', url: `https://x.com/${i}` }))
  const fill = await runBucketFill({
    bucketKey: 'test2::3-5',
    scrapeStream: async () => jds,
    analyzeFreeBatch: async () => { throw new Error('free chain fail') },
    analyzePaidFallbackBatch: async (batch) => { paidCalls++; return { analysedJobs: batch } },
  })
  check('saare free fail par paid fallback 1 batch, analysed 100%', paidCalls === 1 && fill.analysedCount === 10 && fill.paidFallbackCount === 1)
}
{
  // duplicate scrape trigger join — ek hi fill
  inFlightBucketFill.clear()
  let fills = 0
  const startFill = async () => { fills++; await new Promise((r) => setTimeout(r, 30)); return 'done' }
  const [a, b] = await Promise.all([
    ensureBucketOnUpload({ bucketKey: 'dup::3-5', getAnalysedCount: async () => 0, startFill }),
    ensureBucketOnUpload({ bucketKey: 'dup::3-5', getAnalysedCount: async () => 0, startFill }),
  ])
  await a.promise
  check('duplicate bucket trigger: scrape fill sirf 1 baar', fills === 1 && (a.joined || b.joined || a.started !== b.started))
  const ready = await ensureBucketOnUpload({ bucketKey: 'ready::3-5', getAnalysedCount: async () => 100, startFill })
  check('bucket ready (>=35): scrape trigger 0%', ready.ready === true && ready.started === false && fills === 1)
}

// --- LinkedIn optional / cache / URL ---
check('LinkedIn no URL = not_provided (optional, fake score nahi)', classifyLinkedInInput('').state === 'not_provided')
check('LinkedIn galat format = invalid_format (silent not_provided nahi)', classifyLinkedInInput('hello').state === 'invalid_format')
check('in.linkedin.com + query normalize hota hai', normalizeLinkedInUrl('https://in.linkedin.com/in/jane-doe/?trk=public') === 'https://www.linkedin.com/in/jane-doe')
check('evil host reject', normalizeLinkedInUrl('https://evil.example/linkedin.com/in/jane') === '')
{
  // cache hit: Apify call zero (key hi nahi chahiye)
  completedScrapeCache.set('jane-doe', { at: Date.now(), profile: { fullName: 'Jane Doe', url: 'https://www.linkedin.com/in/jane-doe' } })
  const cached = await scrapeLinkedInProfile('https://in.linkedin.com/in/jane-doe/?trk=x')
  check('LinkedIn cache hit variant URL par bhi (0 naya Apify run)', cached?.fullName === 'Jane Doe')
  completedScrapeCache.delete('jane-doe')
  const noUrl = await scrapeLinkedInProfile('')
  check('LinkedIn empty URL scrape null (optional path)', noUrl === null)
}

const total = pass + fail
console.log(`\nTeamF tod-phod: ${pass}/${total} = ${Math.round((pass / total) * 100)}% PASS (referent: ${total} checks), zero paid`)
process.exit(fail ? 1 : 0)
