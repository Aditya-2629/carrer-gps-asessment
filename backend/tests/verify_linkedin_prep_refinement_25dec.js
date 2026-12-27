/**
 * LinkedIn clean-English + prep repetition refinement (25 Dec 2026).
 * SAMPLE/synthetic data only, deterministic, no paid calls.
 * Run: node backend/tests/verify_linkedin_prep_refinement_25dec.js
 */
import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { buildTruthIssues, genericQualityGaps, buildSectionsChecklist, checkDateConsistency } from '../agents/linkedin/linkedinSections.js'
import { buildKeywordMap, recruiterFilterChecklist, pasteGuide, alreadyGoodGate, jdTitlesWithSource, otwVisibilityTrick } from '../agents/linkedin/linkedinGuards.js'
import { analyzeLinkedInProfile, calculateRecruiterSeoScore } from '../agents/linkedin/linkedinAgent.js'
import { computeLinkedInScorecard } from '../agents/linkedin/linkedinScorecard.js'
import { buildPrepDesignData } from '../services/prepDesignAdapter.js'

const require = createRequire(import.meta.url)
const { validatePrep } = require('../services/prepDesignValidate.cjs')
// Candidate-facing Hinglish only: comments, internal keys, admin
// flags and proof-detection regexes are out of scope by design.
const HINGLISH = /\b(mein|nahi|hai|hain|karo|rakho|jodo|hatao|khaali|bohat|asal|sirf|pehle|seekho|likho|banao|mat|chahiye|sakte|sakta|gaya|gayi|kiya|aaya|wala|wali|wale|kaam|mahine|farak|purana|purani|alag|jagah|theek|achhi|lagao|maango|zabardasti|chhupana|bina|saath|khud|tumhare|isliye|dikhaye|bola gaya)\b/i
let pass = 0, fail = 0
const check = (name, fn) => {
  try { fn(); pass++; console.log(`PASS ${name}`) }
  catch (e) { fail++; console.log(`FAIL ${name}: ${e.message}`) }
}
const assertClean = (label, value) => {
  const text = typeof value === 'string' ? value : JSON.stringify(value)
  assert.ok(!HINGLISH.test(text), `${label} has Hinglish: ${text.slice(0, 240)}`)
}

// ── Truth issues: fixtures hitting the push sites ──────────────────
const ctx = {
  targetRole: 'Supply Chain Data Analyst',
  jdTitles: ['Supply Chain Data Analyst', 'Inventory Analyst'],
  canonicalResume: {
    candidate: { targetRole: 'Supply Chain Data Analyst' },
    skills: ['SQL', 'Python', 'Power BI'],
    experience: [{ role: 'Data Analyst', company: 'Sample Logistics', dates: 'Jan 2022 – Present',
      bullets: ['Improved demand forecast accuracy by 22% using SQL and Python for planning teams.'] }],
    education: [{ degree: 'BCA', institution: 'Sample University', dates: '2018 – 2021' }],
  },
}
const liarProfile = {
  headline: 'Demand Planner at Global Retail Group | Senior Data Analyst | Supply Chain Data Analyst at Sample Logistics',
  about: 'I am a Demand Planner. I am currently a Supply Chain Data Analyst driving results.',
  experiences: [
    { title: 'Demand Planner', company: 'Global Retail Group', dates: 'Jan 2023 – Present', isCurrent: true },
    { title: 'Senior Data Analyst', company: 'Sample Logistics', dates: 'Jan 2022 – Present' },
  ],
  certifications: [{ name: 'AWS Certified Solutions Architect – Professional', issuer: 'Amazon Web Services' }],
  skills: ['SQL', 'Python', 'Snowflake', 'dbt', 'Spark', 'Airflow', 'Kafka', 'Tableau',
    'Kubernetes', 'Terraform', 'Salesforce', 'SAP', 'Oracle', 'Databricks', 'Alteryx'],
}
check('truthIssues candidate-facing strings are clean English', () => {
  const issues = buildTruthIssues(liarProfile, ctx, {
    datesCheck: { entries: [{ status: 'mismatch', kind: 'job', label: 'Sample Logistics',
      title: 'Data Analyst', linkedinDates: 'Jan 2020 – Present', resumeDates: 'Jan 2022 – Present',
      startDiffMonths: 24, endDiffMonths: 0,
      detail: 'Dates mismatch: start differs by 24 months. A background check may flag this difference — use the same correct dates in both places.' }] },
    crossAnalysis: { discrepancies: [{ type: 'title_drift', company: 'Sample Logistics',
      linkedinClaim: 'Operations Manager', resumeClaim: 'Data Analyst',
      recommendation: 'Dono jagah ek hi asal title rakho, theek karo.' }] },
  })
  assert.ok(issues.some((i) => i.type === 'title_mismatch'), 'title_mismatch push site exercised')
  assert.ok(issues.length >= 4, `expected several truth issues, got ${issues.length}: ${JSON.stringify(issues.map((i) => i.type))}`)
  for (const issue of issues) {
    assertClean(`truthIssue ${issue.type} title`, issue.title)
    assertClean(`truthIssue ${issue.type} claim`, issue.linkedinClaim)
    assertClean(`truthIssue ${issue.type} fact`, issue.resumeFact)
    assertClean(`truthIssue ${issue.type} fix`, issue.fix)
    assert.ok(issue.type && issue.severity, 'type/severity keys untouched')
  }
  console.log(`  truth issue types: ${issues.map((i) => i.type).join(', ')}`)
})
check('genericQualityGaps strings are clean English', () => {
  const gaps = genericQualityGaps({
    about: 'Results-driven passionate professional with a proven track record of excellence and strong communication skills in a dynamic environment. Improved efficiency by 30%. Improved efficiency by 30%.',
    experiences: [
      { title: 'Data Analyst', company: 'A', description: 'Improved efficiency by 30% through automation for the team and stakeholders across departments.' },
      { title: 'Data Analyst', company: 'B', description: 'Improved efficiency by 25% through automation for the team and stakeholders across departments.' },
    ],
    skills: liarProfile.skills,
    certifications: [{ name: 'Certified Professional in Management' }],
    projects: [{ title: 'Data Project', description: 'Developed a comprehensive project to analyze data and provide valuable insights for business decision making.' }],
    recommendations: [{ text: 'Great person to work with.' }],
    featured: [{ title: 'Profile', url: 'https://www.linkedin.com/in/sample' }],
  }, ctx)
  assert.ok(gaps.length >= 3, `expected quality gaps, got ${JSON.stringify(gaps)}`)
  gaps.forEach((g) => assertClean('qualityGap', g))
})

// ── scoreReason branches ───────────────────────────────────────────
const baseSignals = (over = {}) => ({
  headline: { score: 80 }, about: { score: 80 },
  visibility: { score: 80, recommendationsCount: 2, connectionsCount: 500 },
  completeness: { score: 80, hasEducation: true, educationCount: 1, projectsCount: 1,
    projectsKnown: true, hasExperiences: true, certificationsCount: 1,
    certificationsKnown: true, hasContactEmail: true, hasBanner: true,
    featuredKnown: true },
  branding: { score: 80 }, consistency: { score: 80 }, activity: { score: 80 },
  recruiterSeo: { seoScore: 88 },
  featuredMedia: { count: 1, withMedia: 1, titleOnly: 0 },
  skillsCount: 20, truthIssues: [], qualityGaps: [],
  ...over,
})
check('scoreReason branches are clean English, polish is not a fault', () => {
  const reasons = [
    computeLinkedInScorecard(baseSignals({
      truthIssues: [{ type: 'invented_title', severity: 'high' }],
    })).scoreReason,
    computeLinkedInScorecard(baseSignals()).scoreReason,
    computeLinkedInScorecard(baseSignals({
      recruiterSeo: { seoScore: 30 }, skillsCount: 2,
      completeness: { ...baseSignals().completeness, hasBanner: false },
    })).scoreReason,
    computeLinkedInScorecard(baseSignals({
      recruiterSeo: { seoScore: 75 },
      qualityGaps: ['the About section reads as generic filler', 'a', 'b', 'c'],
    })).scoreReason,
    computeLinkedInScorecard(baseSignals({
      recruiterSeo: { seoScore: 70 },
      completeness: { ...baseSignals().completeness, hasBanner: false },
    })).scoreReason,
  ]
  reasons.forEach((r, i) => { assertClean(`scoreReason[${i}]`, r); console.log(`  [${i}] ${r}`) })
  assert.match(reasons[0], /polished profile is good/i)
  assert.match(reasons[0], /keep the polish/i)
})

// ── Prep adapter: synthetic same company/tool claims ───────────────
const dupCount = (data) => {
  const strings = []
  ;(function walk(v) {
    if (typeof v === 'string') strings.push(v)
    else if (Array.isArray(v)) v.forEach(walk)
    else if (v && typeof v === 'object') Object.values(v).forEach(walk)
  })(data)
  const sentences = strings.flatMap((t) => t.toLowerCase().split(/[.!?]\s+/))
    .map((s) => s.replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim())
    .filter((s) => s.split(' ').length >= 8)
  const seen = new Set(); let dups = 0
  for (const s of sentences) { if (seen.has(s)) dups++; seen.add(s) }
  return dups
}
const synthetic = () => {
  const topics = ['forecast accuracy', 'stockout rate', 'reconciliation time',
    'inventory turns', 'supplier lead time', 'demand variance',
    'report freshness', 'planning cycle time']
  const bullets = topics.map((topic, i) => ({
    bulletId: `b${i}`, company: 'Sample Logistics',
    original: `Improved ${topic} by ${10 + i}% using SQL dashboards for the planning team across regional warehouses.`,
    rewritten: `Improved ${topic} by ${10 + i}% using SQL dashboards for the planning team across regional warehouses, cutting manual checks every week.`,
    addedMetrics: [`${10 + i}%`], addedKeywords: ['SQL'],
  }))
  const claims = topics.slice(0, 6).map((topic, i) => ({
    kind: 'suggested_metric', risk: 'high', bulletId: `b${i}`,
    claim: `${10 + i}% ${topic} improvement across the planning team and regional warehouses over one quarter`,
    evidence: bullets[i].rewritten,
    // basis/defence/swap/verify deliberately absent or repeated:
    basis: '', defence: 'Explain the scope, period and source behind this number.',
    swap: '', verify: '',
  })).concat(topics.slice(0, 3).map((topic, i) => ({
    kind: 'original_claim', bulletId: `b${i}`, yourNumber: `${10 + i}%`,
    claim: `${10 + i}%`, evidence: bullets[i].original,
    defence: 'Use your real scope and source. Keep the number exactly as written; do not scale it up in the interview.',
    swap: 'No swap needed. Correct it only if your real number differs.',
    verify: 'Confirm this still matches your real work before sending.',
  })))
  return buildPrepDesignData({
    name: 'Sample Candidate', targetRole: 'Supply Chain Data Analyst',
    prepBrief: { claims,
      signals: bullets.slice(0, 3).map((b) => ({ signal: b.rewritten, company: b.company, bulletId: b.bulletId })),
      gaps: [] },
    resume: { bullets }, missingSkills: ['SQL', 'Python'],
  })
}
check('prep adapter: zero duplicate sentences, evidence exactly once', () => {
  const data = synthetic()
  assert.equal(dupCount(data), 0, `duplicate sentences: ${dupCount(data)}`)
  const all = JSON.stringify(data)
  for (const c of data.claims) {
    assert.equal(all.split(c.evidence).length - 1, 1, `evidence repeated: ${c.evidence.slice(0, 60)}`)
    assert.ok(!c.exampleAnswer.includes(c.evidence.slice(0, 60)), 'exampleAnswer embeds evidence')
  }
  assert.equal(data.strongest.length, 3)
  assert.equal(data.topRisks.length, 3)
  for (const s of data.strongest) {
    assert.ok(s.length <= 72, `strongest not a short label: ${s}`)
    assert.ok(!data.claims.some((c) => c.evidence === s), 'strongest is an evidence text')
  }
  for (const m of data.metrics) {
    assert.ok(m.value.length <= 52, `value not metric alone: ${m.value}`)
    assert.ok(m.where.length <= 60 && !m.where.includes('cutting manual'), `where not locator only: ${m.where}`)
    for (const f of ['where', 'source', 'basis', 'math', 'defence', 'swap', 'verify'])
      assert.ok(String(m[f]).trim().length >= 8, `metric ${m.value} short ${f}`)
    if (/Suggested/.test(m.source)) assert.ok(m.relatedClaims.length >= 1, 'suggested relatedClaims')
  }
  const v = validatePrep(data)
  console.log(`  synthetic validator: ok=${v.ok} dup=${v.stats.duplicateSentences} errors=${JSON.stringify(v.errors)}`)
  assert.equal(v.stats.duplicateSentences, 0)
  assert.ok(v.ok, `validator errors: ${JSON.stringify(v.errors)}`)
})

// ── Prep adapter over prep-v2 design JSONs ─────────────────────────
check('prep-v2 JSONs through adapter + validator: zero duplicates', () => {
  const here = path.dirname(fileURLToPath(import.meta.url))
  const dir = path.join(here, '..', '..', '..', 'prep-v2', 'data')
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()
  assert.ok(files.length >= 4, `prep-v2 data files: ${files.join(',')}`)
  for (const f of files) {
    const d = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))
    const bullets = d.claims.map((c, i) => ({
      bulletId: `b${i}`, company: 'SampleCo',
      original: c.evidence, rewritten: c.evidence, addedMetrics: [], addedKeywords: [],
    }))
    const claims = d.metrics.map((m, i) => {
      const ci = m.relatedClaims?.[0] ?? i % d.claims.length
      return {
        kind: /Suggested/.test(m.source) ? 'suggested_metric' : 'original_claim',
        claim: m.value, evidence: d.claims[ci].evidence,
        basis: m.basis, defence: m.defence, swap: m.swap, verify: m.verify,
        yourNumber: m.value, bulletId: `b${ci}`, risk: 'high',
      }
    })
    const out = buildPrepDesignData({
      name: d.name, targetRole: d.role,
      prepBrief: { claims,
        signals: bullets.slice(0, 3).map((b) => ({ signal: b.original, company: b.company, bulletId: b.bulletId })),
        gaps: [] },
      resume: { bullets }, missingSkills: (d.skills || []).map((s) => s.skill),
    })
    const v = validatePrep(out)
    console.log(`  ${f}: claims=${out.claims.length} metrics=${out.metrics.length} dup=${v.stats.duplicateSentences} ok=${v.ok} errors=${JSON.stringify(v.errors)}`)
    assert.equal(v.stats.duplicateSentences, 0, `${f} duplicate sentences`)
    assert.equal(dupCount(out), 0, `${f} duplicate sentences (recount)`)
    assert.ok(v.ok, `${f} validator: ${JSON.stringify(v.errors)}`)
  }
})

// ── Not-assessed (none) path + sibling candidate-facing strings ────
check('none path: null score, honest not-assessed, clean English', () => {
  for (const raw of [null, undefined, {}, { headline: 'Data Analyst' }]) {
    const r = analyzeLinkedInProfile(raw, { targetRole: 'Data Analyst' })
    assert.equal(r.dataAvailable, false)
    assert.equal(r.status, 'not_assessed')
    assert.equal(r.score, null, 'no invented score')
    assert.equal(r.grade, null)
    assert.equal(r.gradeLabel, 'Not Assessed')
    assert.equal(r.scoreReason,
      'LinkedIn data is not available — no score was assessed.')
    assert.equal(r.datesCheck.status, 'not_assessed')
    assert.equal(r.datesCheck.note,
      'LinkedIn data is not available — dates were not assessed.')
    assert.equal(r.openToWorkTitles, null, 'Open to Work rules untouched')
    assert.equal(r.openToWorkNote, null)
    const audits = Object.values(r.sectionAudit)
    assert.equal(audits.length, 5)
    for (const a of audits) {
      assert.equal(a.status, 'not_assessed')
      assert.equal(a.hurtingReason,
        'LinkedIn data is not available — this was not assessed.')
    }
    assertClean('none-path payload', r)
  }
})
check('seo guidance critiques are clean English (assessed + not-assessed branches)', () => {
  const notAssessed = calculateRecruiterSeoScore({
    headline: 'Data Analyst', about: 'Short about.',
    experiences: [{ title: 'Data Analyst', description: 'Reports.' }],
    targetRole: 'Healthcare Data Analyst',
    skills: null, featured: null, featuredKnown: false,
    recommendationsCount: null, connectionsCount: null,
  })
  const assessed = calculateRecruiterSeoScore({
    headline: 'Healthcare Data Analyst | SQL',
    about: 'Healthcare analyst reporting on claims and payer operations for leadership teams across regions and programs every month. '.repeat(6),
    experiences: [{ title: 'Data Analyst', description: 'Built dashboards for stakeholder teams.' }],
    targetRole: 'Healthcare Data Analyst',
    skills: ['SQL', 'Python', 'Excel', 'Tableau', 'Power BI', 'dbt'],
    featured: [{ title: 'Case study' }], featuredCount: 1,
    recommendationsCount: 0, connectionsCount: 120,
  })
  const critiques = [...notAssessed.penalties, ...assessed.penalties]
  assert.ok(critiques.length >= 8, `penalties exercised: ${critiques.length}`)
  assert.ok(critiques.some((p) => p.rule === 'SKILLS_NOT_ASSESSED'))
  assert.ok(critiques.some((p) => p.rule === 'FEATURED_NOT_ASSESSED'))
  critiques.forEach((p) => assertClean(`seo critique ${p.rule}`, p.critique))
})
check('keyword map, filter checklist, paste guide, already-good gate are clean English', () => {
  const km = buildKeywordMap(liarProfile, {
    ...ctx, marketTopMissingSkills: ['Snowflake', 'dbt'],
    canonicalResume: { ...ctx.canonicalResume, skills: ['SQL', 'Python'] },
  })
  assertClean('keywordMap note', km.note)
  km.learnDoNotWrite.forEach((x) => {
    assert.equal(x.action, 'learn_first', 'internal action key untouched')
    assertClean('learnDoNotWrite guidance', x.guidance)
  })
  const kmNone = buildKeywordMap({}, {})
  assert.equal(kmNone.note,
    'Job-description keyword data is not available — no market claim was made.')
  const checklist = recruiterFilterChecklist(
    { location: 'Austin, TX', industry: 'Healthcare', currentTitle: 'Data Analyst',
      currentCompany: 'Sample Logistics', contactEmail: 'not-an-email' },
    { answers: {}, canonicalResume: ctx.canonicalResume })
  assert.equal(checklist.length, 5)
  checklist.forEach((i) => assertClean(`filter checklist ${i.key}`, i.guidance))
  assertClean('pasteGuide', pasteGuide())
  const gate = alreadyGoodGate({
    headline: 'Supply Chain Data Analyst | SQL, Python | Forecast reporting',
    about: 'Supply chain analyst improving forecast accuracy for planning teams. '.repeat(8),
    skills: ['SQL', 'Python', 'Excel', 'Tableau', 'Power BI', 'dbt', 'Snowflake'],
    experiences: [{ title: 'Data Analyst', description: 'Improved forecast accuracy by 22% using SQL dashboards for planning teams across regional warehouses.' }],
  }, ctx, 'Supply Chain Data Analyst', [])
  assert.equal(gate.alreadyGood, true, JSON.stringify(gate))
  gate.deltaFixes.forEach((d) => assertClean('deltaFix', d))
})
check('jd titles + Open to Work trick labels are clean English, sources untouched', () => {
  const heldOnly = jdTitlesWithSource(
    { canonicalResume: ctx.canonicalResume }, 'Supply Chain Data Analyst')
  assert.equal(heldOnly.source, 'target_or_held_title_only')
  assertClean('held-only note', heldOnly.note)
  assert.match(heldOnly.note, /no job-description claim/)
  const jdData = jdTitlesWithSource({
    canonicalResume: { ...ctx.canonicalResume, totalExperienceYears: 4 },
    keywordAlignment: { jdTitles: ['Inventory Analyst'],
      jdTitleCounts: [{ title: 'Inventory Analyst', count: 3 }], jdTitlesSample: 9 },
  }, 'Supply Chain Data Analyst')
  assert.equal(jdData.source, 'jd_data')
  assertClean('jd-data note', jdData.note)
  for (const otw of [heldOnly, jdData]) {
    const trick = otwVisibilityTrick(otw)
    assertClean('otw trick', trick.trick)
    assertClean('otw advice', trick.advice)
    trick.itemGroups.forEach((g) => assertClean('otw group label', g.label))
    assert.match(trick.trick, /Open to Work/, 'Open to Work rule untouched')
  }
})
check('sections checklist + dates check strings are clean English', () => {
  const empty = buildSectionsChecklist({}, ctx)
  assert.ok(empty.length >= 12, `checklist items: ${empty.length}`)
  empty.forEach((i) => {
    assertClean(`section ${i.key} detail`, i.detail)
    assertClean(`section ${i.key} guidance`, i.guidance)
  })
  const filled = buildSectionsChecklist(liarProfile, ctx)
  filled.forEach((i) => {
    assertClean(`filled section ${i.key} detail`, i.detail)
    assertClean(`filled section ${i.key} guidance`, i.guidance)
  })
  const dates = checkDateConsistency(
    { experiences: [{ title: 'Data Analyst', company: 'Other Co', dates: 'Jan 2020 – Present' }],
      education: [{ degree: 'BCA', institution: 'Elsewhere University', dates: '2015 – 2018' }] },
    ctx)
  assertClean('dates note', dates.note)
  dates.entries.forEach((e) => assertClean(`dates entry ${e.label}`, e.detail))
  const noDates = checkDateConsistency({}, {})
  assert.equal(noDates.status, 'not_assessed')
  assertClean('no-dates note', noDates.note)
})

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
