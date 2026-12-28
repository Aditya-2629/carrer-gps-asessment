/**
 * Verify5 follow-ups (28 Dec 2026) — stub only, no paid call.
 * (1) fullResumeRewrite evidence slice(0,12) cut the 13th missing
 *     skill (Schema design) before brief + weave planner. Now the
 *     full missing list reaches both (no cap, no silent shortfall).
 * (2) Summary cap is 40-75 (writer aim 55-65) but validation lanes
 *     (codeEnforcement.summaryNeedsRebuild, qualityLanes, summary
 *     voice gate) still treated >60 as too-long, rebuilding a valid
 *     61-75w writer summary before coverage repair. Synced to 75.
 * Run: OPENROUTER_API_KEY= APIFY_TOKEN= node backend/tests/verify_evidence13_summary75_28dec.js
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { buildFullResumeRewritePrompt }
  from '../agents/resume/synthesis/fullResumeRewrite.js'
import { summaryNeedsRebuild, enforceAll }
  from '../agents/resume/validation/codeEnforcement.js'
import { scoreSummaryVersion, repairSummaryVersion,
  buildSummaryCriticFixMessages, buildSummaryBestOf2Messages }
  from '../agents/resume/validation/qualityLanes.js'
import { checkSummaryVoiceOutput }
  from '../agents/resume/synthesis/summaryVoice27Dec.js'

let pass = 0, fail = 0
const check = (name, fn) => {
  try { fn(); pass++; console.log(`PASS ${name}`) }
  catch (e) { fail++; console.log(`FAIL ${name}: ${e.message}`) }
}
const wordsOf = (s) => s.split(/\s+/).filter(Boolean).length

// ---------- (1) all missing evidence reaches brief + planner ----------
const missing13 = ['Selenium', 'Gradle', 'GitLab', 'Kafka', 'Terraform',
  'Mockito', 'GCP', 'Cypress', 'MySQL', 'AWS', 'EC2', 'React Router 7.x',
  'Schema design']
const evidence13 = missing13.map((skill, i) => ({
  skill, count: 40 - i, totalJds: 92, percentage: 43 - i, tier: 'Core',
}))
const canon = {
  name: 'Test Candidate', headline: 'Full Stack Developer',
  summary: 'Full Stack Developer with 4 years building web applications.',
  experiences: [{
    company: 'HealthCo', title: 'Full Stack Developer',
    dates: 'Jan 2022 - Present',
    bullets: [
      'Built React dashboards for patient workflows with Redux and TypeScript.',
      'Optimized MongoDB queries with Mongoose, indexing, and aggregation pipelines, cutting response time 30%.',
      'Secured workflows by implementing JWT authentication and RBAC through Express.js middleware.',
      'Built Java Spring Boot REST APIs serving production traffic for enterprise modules.',
    ],
  }],
  projects: [], education: [], certifications: [],
  skills: ['React', 'MongoDB', 'Node.js', 'Java'],
}
const built = buildFullResumeRewritePrompt({
  canonicalResume: canon, targetRole: 'Full Stack Developer',
  detectedDomain: 'healthcare', verifiedYoe: '4 years',
  missingSkillsEvidence: evidence13, jdSampleSize: 92,
})
check('brief.missingSkills carries all 13 incl. 13th Schema design', () => {
  assert.equal(built.brief.missingSkills.length, 13,
    JSON.stringify(built.brief.missingSkills.map((m) => m.skill)))
  assert.ok(built.brief.missingSkills.some((m) => m.skill === 'Schema design'))
})
check('planner receives all 13: jdEvidence + a plan disposition per skill', () => {
  const plan = built.bulletEnginePlan
  assert.equal(plan.jdEvidence.length, 13)
  const planned = plan.weavePlan.plans.map((p) => p.skill)
  for (const sk of missing13) assert.ok(planned.includes(sk), `${sk} not planned: ${planned}`)
  const schema = plan.weavePlan.plans.find((p) => p.skill === 'Schema design')
  assert.ok(schema.lane, JSON.stringify(schema))
  console.log('  Schema design disposition:', schema.lane, schema.anchorBulletId || '')
})
check('writer prompt text contains Schema design (not sliced away)', () => {
  const all = built.messages.map((m) => m.content).join('\n')
  assert.ok(all.includes('Schema design'))
})
check('no hidden cap: 20 missing skills all reach brief + planner', () => {
  const ev20 = [...evidence13,
    ...['Redis', 'GraphQL', 'Docker', 'Kubernetes', 'Jenkins', 'SonarQube', 'Postman']
      .map((skill) => ({ skill, count: 10, totalJds: 92, percentage: 11 }))]
  const b = buildFullResumeRewritePrompt({
    canonicalResume: canon, targetRole: 'Full Stack Developer',
    missingSkillsEvidence: ev20, jdSampleSize: 92,
  })
  assert.equal(b.brief.missingSkills.length, 20)
  assert.equal(b.bulletEnginePlan.jdEvidence.length, 20)
  assert.ok(b.bulletEnginePlan.weavePlan.plans.some((p) => p.skill === 'Postman'))
})
check('source: no evidenceList.slice cap left in fullResumeRewrite', () => {
  const src = fs.readFileSync(new URL(
    '../agents/resume/synthesis/fullResumeRewrite.js', import.meta.url), 'utf8')
  assert.ok(!src.includes('evidenceList.slice'))
})

// ---------- (2) summary validation cap synced to 75 ----------
const PAD = ['with', 'steady', 'careful', 'documented', 'review', 'habits',
  'across', 'regional', 'clinics', 'partner', 'teams', 'daily', 'weekly',
  'monthly', 'reporting', 'cycles', 'stakeholder', 'meetings', 'quality',
  'checks', 'clear', 'definitions', 'trusted', 'numbers', 'finance',
  'operations', 'managers', 'healthcare', 'analytics', 'workflows',
  'patient', 'claims', 'extracts', 'validation', 'dashboards', 'reviews',
  'definitions', 'documented', 'careful', 'steady', 'trusted', 'weekly']
function summaryOfWords(n) {
  const base = 'Data Analyst with 4 years of experience who cut duplicate '
    + 'records 24% in monthly claims extracts using SQL validation checks. '
    + 'Builds Tableau dashboards for weekly operations reviews and documents '
    + 'metric definitions so finance teams trust the numbers.'
  const need = n - wordsOf(base)
  assert.ok(need >= 0 && need <= PAD.length, `pad ${need}`)
  return need === 0 ? base
    : `${base} Currently focused ${PAD.slice(0, need - 3).join(' ')} work.`
}
for (const n of [61, 65, 75]) {
  check(`summaryNeedsRebuild: ${n}w writer summary NOT rebuilt (cap 75)`, () => {
    const s = summaryOfWords(n)
    assert.equal(wordsOf(s), n)
    assert.equal(summaryNeedsRebuild(s, { claimableYears: 4 }), null)
  })
}
check('summaryNeedsRebuild: 76w still too-long, 39w still too-short', () => {
  assert.equal(summaryNeedsRebuild(summaryOfWords(76), { claimableYears: 4 }),
    'too-long-76w')
  assert.match(summaryNeedsRebuild(summaryOfWords(61).split(' ').slice(0, 39).join(' '),
    { claimableYears: 4 }) || '', /too-short-39w/)
})

const structured = {
  headline: 'Data Analyst', domainKeywords: ['healthcare'],
  roles: [{ title: 'Data Analyst', company: 'HealthCo', dates: 'Jan 2022 - Present',
    bullets: ['Cut duplicate records 24% in monthly claims extracts using SQL validation checks.',
      'Built Tableau dashboards tracking 18 KPIs for weekly operations reviews with managers.'] }],
  projects: [], skillsLines: [{ category: 'Tools', names: ['SQL', 'Tableau', 'Python'] }],
  originalBullets: [], addedMetricMeta: [],
}
check('qualityLanes score+repair: 65w version valid, not sentence-trimmed', () => {
  const s = summaryOfWords(65)
  const scored = scoreSummaryVersion(s, structured, { claimableYears: 4 })
  assert.ok(!scored.issues.some((i) => i.startsWith('too-long')),
    JSON.stringify(scored.issues))
  const repaired = repairSummaryVersion(s, structured, { claimableYears: 4 })
  assert.equal(repaired.words, 65)
  assert.ok(!repaired.repairs.includes('trailing-sentence-trimmed'),
    JSON.stringify(repaired.repairs))
})
check('qualityLanes repair: >75w still trimmed back inside cap', () => {
  const s = `${summaryOfWords(65)} Extra closing sentence with several more `
    + 'plain words about reporting work for managers and teams daily.'
  assert.ok(wordsOf(s) > 75, `${wordsOf(s)}w`)
  const repaired = repairSummaryVersion(s, structured, { claimableYears: 4 })
  assert.ok(repaired.words <= 75, `${repaired.words}w`)
  assert.ok(repaired.repairs.includes('trailing-sentence-trimmed'))
})
check('enforceAll: 65w writer summary ships as-is, no code rebuild', () => {
  const s = summaryOfWords(65)
  const out = enforceAll({
    name: 'Test Person', headline: 'Data Analyst', summary: s,
    roles: structured.roles, projects: [],
    skillsLines: structured.skillsLines, addedMetricMeta: [],
  }, { claimableYears: 4, domainLabel: 'healthcare' })
  assert.ok(!out.applied.some((a) => a.startsWith('summary-code-rebuild')),
    JSON.stringify(out.applied))
  assert.equal(out.resume.summary, s)
})
check('critic-fix prompt budget uses 75 cap (maxFix = 75 - rest)', () => {
  const version = { summary: summaryOfWords(65), issues: ['no-result-lead'] }
  const { messages } = buildSummaryCriticFixMessages(structured, version, { years: 4 })
  const sys = messages[0].content
  assert.ok(sys.includes('total must stay 40-75'), sys.slice(0, 400))
  assert.ok(!sys.includes('40-60'))
})
check('best-of-2 prompt: aim 55-65, hard range 40-75 (no 40-60)', () => {
  const { messages } = buildSummaryBestOf2Messages(structured, { domainLabel: 'healthcare' })
  const sys = messages[0].content
  assert.ok(sys.includes('55-65 words (hard range 40-75'), sys.slice(0, 300))
  assert.ok(!sys.includes('40-60'))
})
check('summary voice gate: 65w no summary_words issue, 76w flagged', () => {
  const ok65 = checkSummaryVoiceOutput(summaryOfWords(65), { voice: 'no-i' })
  assert.ok(!ok65.issues.some((i) => i.type === 'summary_words'),
    JSON.stringify(ok65.issues))
  assert.equal(ok65.wordsOk, true)
  const bad76 = checkSummaryVoiceOutput(summaryOfWords(76), { voice: 'no-i' })
  assert.ok(bad76.issues.some((i) => i.type === 'summary_words'))
})
check('source: no summary >60 / 40-60 cap left in validation lanes', () => {
  for (const f of ['../agents/resume/validation/codeEnforcement.js',
    '../agents/resume/validation/qualityLanes.js']) {
    const src = fs.readFileSync(new URL(f, import.meta.url), 'utf8')
    assert.ok(!/words > 60|wordCount\(sentences\.join\(' '\)\) > 60|60 - restWords|stay 40-60|hard range (?:30|40)-60/.test(src), f)
  }
})

console.log(`\nTOTAL pass=${pass} fail=${fail}`)
if (fail > 0) process.exitCode = 1
