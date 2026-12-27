/**
 * Bucket resolver tod-phod — 27 Dec 2026 IST. MOCK ONLY, zero paid:
 * koi Apify/OpenRouter/Mongo call nahi.
 * Teen fix: (1) specialization bucket key mein, saboot bina null,
 * (2) experience saal dates se, andaza labelled, (3) scrape cap 110.
 */
import { resolveMarketBucket, parseBucketKey, extractResumeYearsDetailed, computeExperienceYearsFromDates } from '../agents/resume/market/marketBucketResolver.js'
import { JD_PIPELINE_CONFIG, runBucketFill, planBucketFill } from '../jobs/marketJd/jdBucketPipeline.js'
import { buildHarvestActorInput, buildApifyJdScraperInput } from '../integrations/apify/apifyJdScraper.js'

let pass = 0, fail = 0
const check = (name, cond) => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name}`) }
const NOW = new Date('2026-12-27T00:00:00+05:30')
const exp = (role, startDate, endDate, bullets = []) => ({ role, company: 'Co', startDate, endDate, bullets })

// 1. Backend resume -> backend-engineer bucket (title saboot)
{
  const r = resolveMarketBucket({
    targetRole: 'Backend Engineer', now: NOW,
    canonicalResume: { experiences: [exp('Backend Engineer', 'Jan 2022', 'Dec 2025', ['Built microservices APIs'])] },
  })
  check('backend resume -> backend-engineer::3-5', r.bucketKey === 'backend-engineer::3-5')
  check('backend fallback base software-engineer::3-5', r.fallbackBucketKey === 'software-engineer::3-5')
  check('backend specialization slug', r.specializationSlug === 'backend')
}
// 1b. Generic title, paid experience keyword saboot (>=2, tie nahi)
{
  const r = resolveMarketBucket({
    targetRole: 'Software Engineer', now: NOW,
    canonicalResume: { experiences: [exp('Software Engineer', 'Jan 2020', 'Dec 2025',
      ['Designed microservices with distributed tracing', 'Owned server-side API platform'])] },
  })
  check('keyword saboot -> backend-engineer::6-8', r.bucketKey === 'backend-engineer::6-8')
}
// 2. Full-stack resume -> software-engineer::full-stack bucket
{
  const r = resolveMarketBucket({
    targetRole: 'Full Stack Developer', now: NOW,
    canonicalResume: { experiences: [exp('Full Stack Developer', 'Jun 2019', 'Dec 2025',
      ['React frontend and Spring Boot backend end-to-end'])] },
  })
  check('full-stack resume -> software-engineer::full-stack::6-8', r.bucketKey === 'software-engineer::full-stack::6-8')
  check('full-stack fallback base', r.fallbackBucketKey === 'software-engineer::6-8')
  const parsed = parseBucketKey(r.bucketKey)
  check('parse full-stack key: spec slug, domain general', parsed.specializationSlug === 'full-stack' && parsed.domainOnlySlug === 'general' && parsed.experienceBucket === '6-8')
}
// 3. Saboot bina specialization null, base bucket
{
  const r = resolveMarketBucket({
    targetRole: 'Software Engineer', now: NOW,
    canonicalResume: { experiences: [exp('Software Engineer', 'Jan 2022', 'Dec 2025', ['Wrote code and fixed bugs'])] },
  })
  check('saboot bina specialization null', r.specialization === null && r.specializationSlug === null && r.specializationSource === 'none')
  check('saboot bina base bucket', r.bucketKey === 'software-engineer::3-5')
}
// 3b. LLM inferred bina grounded evidence = null; evidence ke saath chalega
{
  const base = { targetRole: 'Software Engineer', now: NOW, inferredSpecialization: 'Backend',
    canonicalResume: { experiences: [exp('Software Engineer', 'Jan 2022', 'Dec 2025', ['Built payment APIs at scale'])] } }
  const noEv = resolveMarketBucket(base)
  check('LLM spec bina evidence -> null/base', noEv.specializationSlug === null && noEv.bucketKey === 'software-engineer::3-5')
  const fakeEv = resolveMarketBucket({ ...base, specializationEvidence: ['kubernetes clusters everywhere'] })
  check('LLM spec jhoota evidence -> null', fakeEv.specializationSlug === null)
  const grounded = resolveMarketBucket({ ...base, specializationEvidence: ['Built payment APIs at scale'] })
  check('LLM spec grounded evidence -> backend bucket', grounded.bucketKey === 'backend-engineer::3-5' && grounded.specializationSource === 'llm_inferred_grounded')
}
// 3c. Skills-list akela saboot nahi
{
  const r = resolveMarketBucket({
    targetRole: 'Software Engineer', now: NOW,
    canonicalResume: { skills: ['microservices', 'distributed', 'api'],
      experiences: [exp('Software Engineer', 'Jan 2022', 'Dec 2025', ['Wrote code'])] },
  })
  check('skills-list akela saboot nahi -> null', r.specializationSlug === null)
}
// 4. Domain jeetega specialization par (healthcare bucket safe), fallback chain mein spec
{
  const r = resolveMarketBucket({
    targetRole: 'Data Analyst', now: NOW,
    canonicalResume: { experiences: [exp('Data Analyst', 'Jan 2017', 'Dec 2025',
      ['HIPAA Medicaid claims dashboards in Tableau', 'Power BI reporting for payer clinical teams'])] },
  })
  check('healthcare domain bucket bana raha', r.bucketKey === 'data-analyst::healthcare::8+')
  check('domain fallback base', r.fallbackBucketKey === 'data-analyst::8+')
}
// 5. Dates se band sahi — regex claim galat ho tab bhi dates jeetein
{
  const canonicalResume = { summary: '10 years of experience', totalExperienceYears: 10,
    experiences: [exp('Data Analyst', 'Jan 2023', 'Dec 2025', ['SQL dashboards'])] }
  const d = extractResumeYearsDetailed(canonicalResume, '', { now: NOW })
  check('dates se 3 saal (claim 10 ignore)', d.years === 3 && d.source === 'resume_dates' && d.isEstimate === false)
  const r = resolveMarketBucket({ targetRole: 'Data Analyst', canonicalResume, totalExperienceYears: 10, now: NOW })
  check('dates se band 3-5, source labelled', r.experienceBucket === '3-5' && r.experienceYearsSource === 'resume_dates' && r.experienceYearsIsEstimate === false)
}
// 5b. Overlap do baar nahi, intern nahi gina, Present = aaj
{
  const c = computeExperienceYearsFromDates({ experiences: [
    exp('Software Engineer', 'Jan 2022', 'Dec 2023'),
    exp('Software Engineer', 'Jun 2023', 'Present'),
    exp('Software Intern', 'Jan 2019', 'Dec 2021'),
  ] }, { now: NOW })
  // Jan2022..Dec2026 = 60 mahine = 5 saal
  check('overlap merge + intern exclude + Present: 5 saal', c.years === 5 && c.months === 60)
}
// 5c. Dates na milein to andaza LABELLED
{
  const regex = extractResumeYearsDetailed({ summary: '6 years of experience in data' }, '', { now: NOW })
  check('regex estimate labelled', regex.years === 6 && regex.source === 'regex_claim' && regex.isEstimate === true && /estimate/.test(regex.label))
  const blocks = extractResumeYearsDetailed({ experiences: [exp('Analyst', '', ''), exp('Analyst', '', '')] }, '', { now: NOW })
  check('block estimate labelled', blocks.source === 'block_count_estimate' && blocks.isEstimate === true)
  const r = resolveMarketBucket({ targetRole: 'Data Analyst', now: NOW,
    canonicalResume: { summary: '6 years of experience in data' } })
  check('resolver mein andaza label gaya', r.experienceYearsIsEstimate === true && r.experienceYearsSource === 'regex_claim')
}
// 6. Cap 110: config, harvest input, bebity input, pipeline ingest
check('config target 100 + extra 10 = request 110',
  JD_PIPELINE_CONFIG.scrapeTarget === 100 && JD_PIPELINE_CONFIG.scrapeExtra === 10 && JD_PIPELINE_CONFIG.scrapeRequestCount === 110)
check('harvest input maxItems 110 (75 cap gaya)',
  buildHarvestActorInput({ role: 'Backend Engineer', maxItems: 110 }).maxItems === 110)
// TeamF 28 Dec: rows per title x location hai, total cap ~110 rakha jata
// hai (110 x titles x locations charge-risk band), saveOnlyUniqueItems ON.
check('bebity input total cap ~110 + saveOnlyUniqueItems ON',
  (() => { const i = buildApifyJdScraperInput('Backend Engineer', { rows: 110, maxJobs: 110, locations: ['United States'] })
    return i.titles.length * i.locations.length * i.rows <= 112 && i.rows === i.maxJobs && i.saveOnlyUniqueItems === true })())
check('plan scrapeRequestCount 110', planBucketFill({ mode: 'user_facing' }).scrapeRequestCount === 110)
{
  const jd = (i) => ({ title: `Backend Engineer ${i}`, company: `Co${i}`, url: `https://x/${i}`, description: 'x'.repeat(200) })
  const fill = await runBucketFill({
    bucketKey: 'backend-engineer::3-5',
    scrapeStream: async (onItems) => { const all = Array.from({ length: 115 }, (_, i) => jd(i)); onItems(all); return all },
    analyzeFreeBatch: async (batch) => ({ analysedJobs: batch }),
    analyzePaidFallbackBatch: async (batch) => ({ analysedJobs: batch }),
  })
  check('pipeline ingest cap 110 (115 aaye, 110 analysed)', fill.scrapedCount === 110 && fill.analysedCount === 110 && fill.paidFallbackCount === 0)
}

console.log(`\n${pass}/${pass + fail} pass = ${Math.round(pass / (pass + fail) * 100)}%`)
process.exit(fail ? 1 : 0)
