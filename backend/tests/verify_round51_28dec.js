// Round51 verify: writer-rules crash/fake-tag + classifier array-corpus
// fake niche + Jev crash/garbage skill + semantic payload garbage +
// FE coupon/role mirrors
import assert from 'node:assert'
import fs from 'node:fs'
let n = 0; const ok = (c, m) => { assert(c, m); n++; console.log('ok', n, m) }
const wr = await import('../agents/resume/synthesis/writerRules26Dec.js')
const roles = [
  { company: 'Acme', dates: 'Jan 2020 - Dec 2022', bullets: ['Built SQL dashboards', 'Wrote reports'] },
  { company: 'Beta', dates: 'Jan 2023 - Present', bullets: ['Led migration'] },
]
ok(wr.computeDomainYears(roles, ['sql']).claimableDomainYears === 2
  && wr.computeDomainYears([null, 'abc', { company: { x: 1 }, dates: ['Jan 2020 - Dec 2022'], bullets: 'SQL' }], 'sql').domainYears === 0,
  'domainYears null/string crash nahi, asal 2 saal salamat')
ok(wr.allocateSuggestedMetrics(roles).allocatedTotal === 2
  && wr.allocateSuggestedMetrics(roles, { capTotal: [6], capPerRole: true }).capTotal === 6
  && wr.allocateSuggestedMetrics(roles, { capTotal: '6', capPerRole: -1 }).allocatedTotal >= 0
  && wr.allocateSuggestedMetrics('abc').allocatedTotal === 0
  && wr.allocateSuggestedMetrics([{ bullets: 'Built 40% faster' }, null]).allocation.length === 2,
  'allocate cap garbage fake/negative nahi, asal allocation salamat')
const dup = wr.dedupeObviousSkillDuplicates([{ x: 1 }, true, ['SQL'], 'Excel', 'Advanced Excel', 'SQL'])
ok(JSON.stringify(dup.kept) === JSON.stringify(['Excel', 'SQL']) && dup.removed.length === 1
  && wr.dedupeObviousSkillDuplicates('SQL').kept.length === 0,
  'obvious-dup garbage skill wall mein nahi, asal Excel dup removed')
ok(wr.organizeSkillsWall({ A: ['SQL', 'Python'] }, { proven: 'SQL' }).total === 2
  && wr.organizeSkillsWall({ A: ['SQL'] }, null).total === 1
  && wr.organizeSkillsWall({ A: ['SQL'] }, { role: ['DevOps Engineer'] }).cap === 35
  && wr.organizeSkillsWall({ A: ['Python', 'SQL'] }, { proven: new Set(['sql']) }).categorized.A[0] === 'SQL',
  'organizeWall proven/opts/role garbage crash/fake cap nahi, asal proven-first salamat')
const dens = wr.checkMetricDensity([{ bullets: [null, { text: { x: 1 } }, 'Built 40% faster', 'Wrote reports'] }, null], { role: ['Sales Manager'] })
ok(dens.densityPct === 25 && dens.capPct === 50
  && wr.checkMetricDensity('abc').densityPct === 0
  && wr.checkMetricDensity([{ bullets: ['a 1', 'b 2', 'c 3', 'd'] }], { role: 'Sales Manager' }).capPct === 70,
  'density null/string crash nahi, sales cap array fake nahi, asal 70 salamat')
ok(wr.checkSummaryStyle({ x: 1 }).words === 0
  && wr.checkSummaryStyle(['Data Analyst with SQL dashboards for payer teams']).words === 0
  && wr.checkSummaryStyle('too short summary').words === 3,
  'summary object/array fake words nahi, asal summary salamat')
ok(JSON.stringify(wr.orderBulletsByRelevance([{ x: 1 }, true, ['SQL bullet'], 'Cooking', 'SQL dashboards'], ['sql', { x: 1 }]))
  === JSON.stringify(['SQL dashboards', { x: 1 }, 'Cooking'])
  && wr.orderBulletsByRelevance('SQL bullet', ['sql']).length === 0,
  'orderBullets garbage bullet/keyword passthrough nahi, asal JD-first salamat')
ok(wr.tagClaim({ candidateConfirmed: 'yes' }) === 'suggested'
  && wr.tagClaim({ inOriginal: [1] }) === 'suggested'
  && wr.tagClaim(null) === 'suggested'
  && wr.tagClaim({ inOriginal: true }) === 'source'
  && wr.tagClaim({ candidateConfirmed: true, inOriginal: true }) === 'confirmed',
  'tagClaim truthy provenance jhooth nahi, asal boolean tag salamat')
const sc = await import('../utils/specializationClassifier.js')
ok(sc.classifySpecialization({ paidCorpus: ['medicaid', 'hipaa'], targetRole: 'Data Analyst' }).specialization === null
  && sc.classifySpecialization({ paidCorpus: 'medicaid medicare hipaa payer', targetRole: 'Healthcare BA' }).specialization?.includes('Healthcare'),
  'classifier corpus array fake niche nahi, asal payer corpus salamat')
ok(sc.classifySpecialization({ paidCorpus: 'inventory warehouse supplier', claimedSpec: ['Supply Chain'] }).claimedSpecAccepted === false
  && sc.classifySpecialization({ claimedSpec: true }).claimedSpecAccepted === false
  && sc.classifySpecialization(null).specialization === null
  && sc.classifySpecialization({ paidCorpus: 'inventory warehouse procurement logistics', claimedSpec: 'Supply Chain' }).claimedSpecAccepted === true,
  'classifier claimed garbage accepted jhooth nahi, asal claimed salamat')
const jf = await import('../utils/jevPostFilter.js')
const posts = await jf.filterTechnicalPostsWithJev([null, 'x'.repeat(50),
  { text: ['Built SQL dashboards for payer claims teams with measurable impact daily'] },
  { text: 'Built SQL dashboards for payer claims teams with measurable impact daily' }])
ok(posts.length === 1, 'Jev null post crash nahi, text array fake post nahi, asal post salamat')
const skills = jf.filterSkillsBySpecialization(
  [{ x: 1 }, true, ['SQL'], 'SQL', 'Workday', { keyword: ['Workday'] }, { keyword: 'Workday' }, { name: 'Python' }],
  { domain: 'healthcare_payer' })
ok(JSON.stringify(skills) === JSON.stringify(['SQL', { name: 'Python' }])
  && jf.filterSkillsBySpecialization('Workday', { domain: 'healthcare_payer' }).length === 0
  && jf.filterSkillsBySpecialization(['SQL'], null).length === 1,
  'Jev skills garbage/exclusion-bypass nahi, asal SQL/Python salamat')
const steps = await import('../../src/lib/assessmentSteps.js')
const sem = steps.buildSemanticAssessmentPayload({
  phone: { x: 1 }, linkedin: true, visa: { visa: 'H1B', location: 'Nationwide' },
  searchMethods: ['Referrals', { x: 1 }, true], frustration: ['tired'],
  funnel90d: { applications90d: 3000, offers: { x: 1 } },
})
ok(sem.phone.rawAnswer === null && sem.linkedin.rawAnswer === null
  && sem.visa.rawAnswer.visa === 'H1B'
  && JSON.stringify(sem.searchMethods.rawAnswer) === JSON.stringify(['Referrals'])
  && sem.frustration.rawAnswer === null
  && sem.funnel90d.rawAnswer.applications90d === 3000 && !('offers' in sem.funnel90d.rawAnswer)
  && steps.buildSemanticAssessmentPayload(null).visa.rawAnswer === null,
  'semantic payload garbage rawAnswer backend nahi, asal visa/funnel salamat')
const apiSrc = fs.readFileSync(new URL('../../src/lib/api.js', import.meta.url), 'utf8')
ok(apiSrc.includes("code: typeof code === 'string' ? code.trim() : ''")
  && !apiSrc.includes("code: String(code || '')"), 'FE coupon array mirror guard (source)')
const feSrc = fs.readFileSync(new URL('../../src/components/report/LinkedInDeepDiagnosis.jsx', import.meta.url), 'utf8')
ok(feSrc.includes("find((v) => typeof v === 'string')")
  && feSrc.includes("resolvedRaw.trim() || 'Professional'")
  && !feSrc.includes("String(resolvedTarget || 'Software Engineer')"),
  'FE role garbage crash/fake-role mirror guard (source)')
console.log(`ROUND51 ${n}/${n} PASS`)
