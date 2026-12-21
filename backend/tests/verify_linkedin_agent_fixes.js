/**
 * LinkedIn Agent Fixes — regression tests.
 * SAMPLE data only (labelled). LLM stub: runLlm=false / deterministic path.
 * Run: node backend/tests/verify_linkedin_agent_fixes.js
 */
import assert from 'node:assert'
import { compactLinkedinData, validateGeneratedCopy, buildKeywordMap, renormalizeOverall, verifiedYoe, alreadyGoodGate, isInferredProfile } from '../agents/linkedin/linkedinGuards.js'
import { evaluateLinkedIn, analyzeLinkedInProfile, inferProfileFromResume } from '../agents/linkedin/linkedinAgent.js'
import { buildDeterministicOptimizations, buildCategorizedSkillsBank, deriveOpenToWorkTitles, runLinkedInSynthesis } from '../agents/linkedin/linkedinSynthesis.js'
import { computeCareerGpsScore } from '../agents/assessment/assessmentAgent.js'
import { resolveFourPillars } from '../../src/lib/reportMetrics.js'
import { buildCompactCandidateContext } from '../agents/linkedin/linkedinSynthesis.prompt.js'

let pass = 0, fail = 0
const check = (name, fn) => { try { fn(); pass++; console.log(`PASS ${name}`) } catch (e) { fail++; console.log(`FAIL ${name}: ${e.message}`) } }
const checkAsync = async (name, fn) => { try { await fn(); pass++; console.log(`PASS ${name}`) } catch (e) { fail++; console.log(`FAIL ${name}: ${e.message}`) } }

// SAMPLE profile (fake, labelled)
const SAMPLE = {
  fullName: 'Sample Candidate', headline: 'Data Analyst | SQL, Python, Tableau',
  about: 'Sample about with 30% improvement proof. '.repeat(40),
  pictureUrl: 'https://example.com/p.jpg', bannerUrl: 'https://example.com/b.jpg',
  connectionsCount: 600, recommendationsCount: 3, recommendations: [{}, {}, {}],
  experiences: [{ title: 'Data Analyst', company: 'SampleCo', dates: '2021 – Present', description: 'Built SQL dashboards cutting reporting time by 30% for finance team.' }],
  education: [{ school: 'Sample University', degree: 'BCA' }],
  featured: [{ title: 'Dashboard case study' }], projects: [{ title: 'Sales Dashboard' }],
  certifications: [{ name: 'Sample Cert' }],
  skills: Array.from({ length: 45 }, (_, i) => ['SQL','Python','Tableau','Excel','Power BI'][i] || `ProvenSkill${i}`),
  url: 'https://www.linkedin.com/in/sample-candidate', location: 'Austin, TX', industry: 'Technology',
  contactEmail: 'sample@example.com',
}
const RESUME = { targetRole: 'Data Analyst', canonicalResume: {
  candidate: { name: 'Sample Candidate', targetRole: 'Data Analyst' },
  skills: ['SQL', 'Python', 'Tableau', 'Excel', 'Power BI'],
  experience: [{ role: 'Data Analyst', company: 'SampleCo', dates: '2021 – Present',
    bullets: ['Built SQL dashboards cutting reporting time by 30% for the finance team across 12 regions.',
      'Automated Python ETL jobs processing 2M rows daily with Tableau reporting for leadership.',
      'Partnered with finance to define KPI definitions used in weekly executive reviews.',
      'Reduced manual Excel reconciliation from 6 hours to 45 minutes with Python scripts.',
      'Designed Power BI semantic model adopted by 4 departments for self-service analytics.',
      'Ran A/B test readouts that informed pricing decisions for two product lines.'] }],
  projects: [{ title: 'Sales Dashboard', bullets: ['Tableau dashboard tracking pipeline conversion by region and segment for sales leadership reviews.'] }],
  education: [{ degree: 'BCA', institution: 'Sample University' }],
}, marketTopMissingSkills: ['dbt', 'Snowflake', 'SQL'], jdTitles: ['Data Analyst', 'Business Intelligence Analyst'] }

check('compaction retains education/featured/projects/certs/recs/banner', () => {
  const c = compactLinkedinData(SAMPLE)
  assert.equal(c.education.length, 1); assert.equal(c.featured.length, 1)
  assert.equal(c.projects.length, 1); assert.equal(c.certifications.length, 1)
  assert.equal(c.recommendationsCount, 3); assert.equal(c.hasBanner, true)
  assert.equal(c.skills.length, 45); assert.equal(c.skillsCount, 45) // cap 30 hata, score reachable
  assert.equal(c.contactEmail, 'sample@example.com'); assert.equal(c.industry, 'Technology')
})
await checkAsync('missing URL/profile honest not-assessed (score null, no infer)', async () => {
  const r = await evaluateLinkedIn({ linkedinData: null, resumeContext: RESUME, runLlm: false })
  assert.equal(r.dataAvailable, false); assert.equal(r.score, null); assert.equal(r.status, 'not_assessed')
  assert.equal(r.optimizations, null)
})
await checkAsync('inferred profile rejected inside agent', async () => {
  const r = await evaluateLinkedIn({ linkedinData: { ...SAMPLE, inferredFromResume: true }, resumeContext: RESUME, runLlm: false })
  assert.equal(r.score, null); assert.equal(r.reason, 'inferred_profile_rejected')
})
check('invented skill blocked + flagged, YOE invented removed', () => {
  const v = validateGeneratedCopy(
    { headlines: [{ headline: 'Data Analyst | SQL, Kubernetes, Rust | 8+ years' }],
      aboutText: 'I have 8+ years with Kubernetes and SQL.', skills: ['SQL', 'Kubernetes'], top3: ['SQL', 'Rust'] },
    SAMPLE, RESUME)
  assert.ok(!JSON.stringify(v).includes('Kubernetes') || v.flags.length > 0)
  assert.ok(!v.skills.includes('Kubernetes')); assert.ok(!v.top3.includes('Rust'))
  assert.ok(v.flags.some((f) => f.type === 'invented_skill_removed'))
  assert.ok(!/8\+ years/.test(v.aboutText))
})
check('score renormalize missing LinkedIn (no 0/25, no free)', () => {
  const r = renormalizeOverall([{ score: 20, max: 25 }, { score: null, max: 25 }, { score: 15, max: 25 }, { score: 10, max: 25 }])
  assert.equal(r.overall, 60) // 45/75
  const gps = computeCareerGpsScore({ answers: {}, resumeAgent: { score: 80 }, linkedinAgent: null })
  assert.equal(gps.four_pillars.linkedin.score, null); assert.equal(gps.four_pillars.linkedin.status, 'not_assessed')
  const fe = resolveFourPillars({ score_breakdown: { resume: { score: 20 }, linkedin: { score: null, status: 'not_assessed' }, outbound: { score: 15 }, interview: { score: 10 } }, linkedin_agent: { dataAvailable: false, score: null } })
  assert.equal(fe.linkedin25, null); assert.equal(fe.overallScore, 60)
  const zero = resolveFourPillars({ score_breakdown: { resume: { score: 20 }, linkedin: { score: 0 }, outbound: { score: 15 }, interview: { score: 10 } }, linkedin_agent: { dataAvailable: true, score: 0 } })
  assert.equal(zero.linkedin25, 0) // real 0, 17 free nahi
})
check('headline count = 2 (1 recommended + 1 alternative)', () => {
  const o = buildDeterministicOptimizations(SAMPLE, RESUME, [])
  assert.equal(o.headlines.length, 2)
  assert.ok(o.headlines.every((h) => h.headline.length <= 220))
})
check('skills bank proven only, no domain pack, <=25', () => {
  const bank = buildCategorizedSkillsBank(['SQL', 'Python'], 'Data Analyst', RESUME.canonicalResume)
  assert.ok(bank.totalCount <= 25); assert.ok(!JSON.stringify(bank).includes('dbt'))
  assert.ok(!JSON.stringify(bank).includes('Kafka'))
})
check('OTW titles real JD titles, no Specialist/II/III', () => {
  const titles = deriveOpenToWorkTitles('Data Analyst', RESUME)
  assert.ok(titles.includes('Business Intelligence Analyst'))
  assert.ok(!titles.some((t) => /\b(Specialist|II|III)$/.test(t)))
})
check('keyword map: market/proven/missing seekho-ya-mat-likho', () => {
  const km = buildKeywordMap(SAMPLE, RESUME)
  assert.ok(km.missingMarketKeywords.includes('dbt'))
  assert.ok(km.provenMarketKeywords.includes('SQL'))
  assert.ok(km.learnDoNotWrite.every((x) => x.action === 'learn_first'))
  const ctx = buildCompactCandidateContext({ profile: SAMPLE, resumeContext: RESUME })
  assert.ok(ctx.includes('JD MARKET KEYWORDS') && ctx.includes('seekho ya mat likho'))
})
check('deterministic about proof-first, cap 2600, no invented YOE', () => {
  const o = buildDeterministicOptimizations({ ...SAMPLE, about: '' }, RESUME, [])
  assert.ok(o.aboutRewrite.fullText.length <= 2600)
  assert.ok(!/8\+ years/.test(o.aboutRewrite.fullText)) // 2021-Present date-derived YOE verified hai, invented 8+ nahi
  assert.ok(o.recruiterFilterChecklist.length === 5)
  assert.ok(o.pasteGuide.headline.where && o.keywordMap)
})
check('activity ghost claim bina posts data ke nahi', () => {
  const r = analyzeLinkedInProfile(SAMPLE, RESUME, null)
  assert.equal(r.sectionAudit.activityAndNetworking.status, 'not_assessed')
  assert.equal(r.sectionAudit.activityAndNetworking.score10, null)
  assert.ok(!r.issues.some((i) => /ghost|dormant/i.test(i.title)))
})
// ── Round-2 adversarial (Critic FAIL + Tester 20) ──
check('inferred markers sab shapes reject + compaction preserve + stale banner/recs', () => {
  for (const m of [{ profileSource: 'resume_inferred' }, { apifyQuotaFallback: true }, { source: 'inferred' }, { isFallbackScrape: true }, { generatedFromResume: true }]) {
    assert.equal(isInferredProfile({ ...SAMPLE, ...m }), true, JSON.stringify(m))
    const c = compactLinkedinData({ ...SAMPLE, ...m })
    assert.equal(c.inferredFromResume, true, 'compaction marker preserve')
  }
  assert.equal(inferProfileFromResume(SAMPLE, RESUME), null)
  const stale = compactLinkedinData({ ...SAMPLE, bannerUrl: '', hasBanner: true, recommendations: [{}], recommendationsCount: 99,
    education: [{}, {}], projects: [{}, {}, {}], certifications: [{}] })
  assert.equal(stale.hasBanner, false); assert.equal(stale.recommendationsCount, 1)
  assert.equal(stale.educationCount, 2); assert.equal(stale.projectsCount, 3); assert.equal(stale.certificationsCount, 1)
  assert.equal(stale.sectionTotals.projects, 3)
})
await checkAsync('profileSource resume_inferred agent mein reject', async () => {
  const r = await evaluateLinkedIn({ linkedinData: { ...SAMPLE, profileSource: 'resume_inferred' }, resumeContext: RESUME, runLlm: false })
  assert.equal(r.score, null); assert.equal(r.reason, 'inferred_profile_rejected')
  const r2 = await evaluateLinkedIn({ linkedinData: { ...SAMPLE, apifyQuotaFallback: true }, resumeContext: RESUME, runLlm: false })
  assert.equal(r2.reason, 'inferred_profile_rejected')
})
check('headline-only shell not_assessed', () => {
  const r = analyzeLinkedInProfile({ fullName: 'Sample', headline: 'Data Analyst | SQL, Python, Tableau, Excel, Power BI' }, RESUME)
  assert.equal(r.score, null); assert.equal(r.reason, 'insufficient_profile_evidence'); assert.equal(r.dataAvailable, false)
})
check('Looker/Fivetran/non-lexicon caps + Java!=JavaScript, Go!=going', () => {
  const v = validateGeneratedCopy(
    { headlines: [{ headline: 'Data Analyst | SQL, Looker, Fivetran, Zorblax' }],
      aboutText: 'I built Zorblax and Airbyte pipelines with SQL. Java services and Go tooling, going strong.' },
    { ...SAMPLE, skills: ['SQL'] }, { canonicalResume: { skills: ['SQL', 'JavaScript'], experience: [] } })
  const paste = JSON.stringify([v.headlines, v.aboutText])
  for (const bad of ['Looker', 'Fivetran', 'Zorblax', 'Airbyte']) assert.ok(!paste.includes(bad), bad)
  assert.ok(!/\bJava\b/.test(v.aboutText), 'Java JavaScript se proven nahi')
  assert.ok(!/\bGo\b/.test(v.aboutText), 'Go going se proven nahi')
  assert.ok(v.headlines[0].headline.includes('SQL'))
})
check('YOE word forms + overlapping jobs double-count nahi', () => {
  const v = validateGeneratedCopy(
    { headlines: [{ headline: 'Data Analyst | eight years' }],
      aboutText: 'Over a decade here. 10-year track record, 10+ yr total, eight years of experience.' },
    SAMPLE, { canonicalResume: { skills: ['SQL'], experience: [{ role: 'A', dates: '2023 - Present' }] } })
  assert.ok(!/eight|decade|10-year|10\+ yr/i.test(JSON.stringify([v.headlines, v.aboutText])))
  const yoe = verifiedYoe({}, { canonicalResume: { experience: [
    { role: 'A', dates: 'Jan 2020 - Dec 2022' }, { role: 'B', dates: 'Jan 2021 - Dec 2023' }] } })
  assert.equal(yoe.years, 3) // overlap merge: 2020-2023, 6 nahi
})
check('metric forms $2M/500 users/team of 12 hatao, [verify metric] paste mein nahi', () => {
  const v = validateGeneratedCopy(
    { headlines: [{ headline: 'Data Analyst | SQL' }],
      aboutText: 'Saved $2M for 500 users with a team of 12, up 40%.' },
    { ...SAMPLE, skills: ['SQL'], about: '' }, { canonicalResume: { skills: ['SQL'], experience: [] } })
  assert.ok(!/\$2M|500 users|team of 12|40%|\[verify metric\]/.test(v.aboutText), v.aboutText)
  assert.ok(v.flags.filter((f) => f.type === 'unverified_metric_removed').length >= 4)
})
check('validate SAARE fields: experience bullets/about sub/featured/projects/certs/tricks/banner', () => {
  const v = validateGeneratedCopy({
    headlines: [{ headline: 'Data Analyst | SQL' }], aboutText: 'SQL work.',
    about: { professionalJourney: 'Looker expert with eight years.', specializationAndProof: 'Fivetran pipelines for 500 users.', directionAndNetworking: 'Saved $2M.', fullText: 'SQL work.', keywordsUsed: ['SQL', 'Looker'] },
    experienceUpgrades: [{ company: 'SampleCo', role: 'Data Analyst', linkedinGap: 'Missing Looker', bullets: ['Built Looker dashboards saving $2M over eight years.', 'Built SQL dashboards.'] }],
    featuredSectionRecommendations: [{ title: 'Looker Case Study', reason: 'Fivetran proof for 500 users', callToAction: 'Pin it' }],
    sectionsToAddFromResume: { projects: [{ title: 'Dash', description: 'Airbyte pipeline', technologies: ['SQL', 'Airbyte'], replaceNote: 'x' }],
      certifications: [{ name: 'Invented Cert XYZ' }], featured: [{ title: 'Fivetran', reason: 'y' }] },
    visibilityTricks: [{ category: 'Open to Work Titles', trick: 't', advice: 'Use Looker titles', items: ['Data Analyst'] }],
    bannerStrategy: { bannerTagline: 'Looker | eight years', bannerSecondaryText: 'Fivetran', designAdvice: 'Clean' },
  }, { ...SAMPLE, skills: ['SQL'], about: '' }, { canonicalResume: { skills: ['SQL'], experience: [] } })
  const paste = JSON.stringify([v.about, v.experienceUpgrades, v.featuredSectionRecommendations, v.sectionsToAddFromResume, v.visibilityTricks, v.bannerStrategy])
  for (const bad of ['Looker', 'Fivetran', 'Airbyte', '$2M', '500 users', 'eight years', 'Invented Cert']) assert.ok(!paste.includes(bad), bad)
  assert.deepEqual(v.sectionsToAddFromResume.projects[0].technologies, ['SQL'])
  assert.equal(v.sectionsToAddFromResume.certifications.length, 0)
  assert.ok(v.flags.length >= 8)
})
check('GPS real-0 free points nahi, consistency default Strong nahi, NaN guard', () => {
  const zero = computeCareerGpsScore({ answers: {}, resumeAgent: { score: 80 }, linkedinAgent: { dataAvailable: true, score: 0 } })
  assert.equal(zero.four_pillars.linkedin.points, 0)
  assert.equal(zero.four_pillars.linkedin.consistencyTier, 'Not Assessed')
  const nan = computeCareerGpsScore({ answers: {}, resumeAgent: { score: NaN }, linkedinAgent: { dataAvailable: true, score: NaN } })
  assert.ok(Number.isFinite(nan.gps_score)); assert.equal(nan.four_pillars.linkedin.score, null)
  const fe0 = resolveFourPillars({ score_breakdown: { resume: { score: 0 }, outbound: { score: 0 }, interview: { score: 0 } } })
  assert.equal(fe0.resume25, 0); assert.equal(fe0.outbound25, 0); assert.equal(fe0.interview25, 0); assert.equal(fe0.overallScore, 0)
  const legacy = resolveFourPillars({ score_breakdown: { resume: { score: 20 }, linkedin: { score: 17 }, outbound: { score: 15 }, interview: { score: 10 } } })
  assert.equal(legacy.linkedin25, null) // legacy score bina status/dataAvailable = not assessed
})
check('already-good quality: dedupe skills, role full match, gibberish reject', () => {
  const dup = { headline: 'Data Analyst | SQL, Python, Tableau, Excel, Power BI, dashboards for finance teams',
    about: 'Real proof 30% improvement. '.repeat(30), skills: Array(25).fill('SQL'),
    experiences: [{ title: 'Data Analyst', description: 'Built SQL dashboards for finance leadership reviews weekly.' }] }
  assert.equal(alreadyGoodGate(dup, RESUME, 'Data Analyst').checks.skills, false)
  assert.equal(alreadyGoodGate({ ...dup, skills: SAMPLE.skills }, RESUME, 'Data Scientist').checks.headline, false)
  const gib = { ...dup, skills: SAMPLE.skills, about: 'asdf qwerty xxxx '.repeat(60) }
  assert.equal(alreadyGoodGate(gib, RESUME, 'Data Analyst').checks.about, false)
})
check('already-good about >2600 trim mode + headline re-pad to 2 + fallback label', () => {
  const good = { ...SAMPLE, headline: 'Data Analyst | SQL, Python, Tableau, Excel, Power BI dashboards for finance teams',
    about: ('Built SQL dashboards cutting reporting time by 30% for finance leadership. '.repeat(45)).slice(0, 3000) }
  const o = buildDeterministicOptimizations(good, RESUME, [])
  assert.equal(o.aboutRewrite.mode, 'keep_current_trim_to_cap')
  assert.ok(o.aboutRewrite.fullText.length <= 2600)
  assert.equal(o.headlines.length, 2)
  assert.equal(o.isFallback, true); assert.equal(o.degraded, true); assert.ok(o.fallbackNote.includes('Basic suggestions'))
})
await checkAsync('already-good LLM path delta only (LLM generate nahi)', async () => {
  const good = { ...SAMPLE, headline: 'Data Analyst | SQL, Python, Tableau, Excel, Power BI dashboards for finance teams' }
  const o = await runLinkedInSynthesis(good, RESUME, [], [], null, {})
  assert.equal(o.generationMode, 'delta_only_no_llm')
  assert.equal(o.headlines[0].headline, good.headline)
  assert.deepEqual(o.llmMeta, [])
})

console.log(`\n${pass} pass, ${fail} fail (SAMPLE data, LLM stub/deterministic)`)
process.exit(fail ? 1 : 0)
