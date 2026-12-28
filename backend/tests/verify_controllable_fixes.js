// Controllable-fix tod-phod (24 Dec 2026 night, local, 0 paid).
// Covers: metric_lane rework shape, missing-dep lazy imports,
// JD weave code fallback (anchored only), metric density guard,
// LinkedIn excellent calibration on realistic fixtures + already-good.
// Run: node --import ./tests/staging-register.mjs tests/verify_controllable_fixes.js
import assert from 'node:assert/strict'
import { planDensityMetrics, auditMetricDensity, candidateShapes, fixCountPlacement }
  from '../agents/resume/bulletEngine/metricDensity.js'
import { applyJdWeaveFallback } from '../agents/resume/bulletEngine/jdWeaveFallback.js'
import { skillSense } from '../agents/resume/bulletEngine/anchorScore.js'
import { analyzeLinkedInProfile } from '../agents/linkedin/linkedinAgent.js'

let pass = 0, fail = 0
const check = async (name, fn) => {
  try { await fn(); pass++; console.log('PASS', name) }
  catch (e) { fail++; console.log('FAIL', name, '-', e.message) }
}

await check('metric planner: rework-dropped + dictionary mechanism -> declared suggested %', () => {
  const bullet = { bulletId: 'b1', section: 'experience', company: 'SampleCorp',
    isCurrentRole: false,
    original: 'Maintained Git-versioned SQL scripts and kept a data dictionary, so rework dropped',
    rewritten: 'Maintained Git-versioned SQL scripts and kept a data dictionary, so rework dropped',
    addedMetrics: [] }
  const shapes = candidateShapes(bullet, {})
  assert.ok(shapes.some((s) => s.type === 'rework_reduction'), JSON.stringify(shapes))
  const planned = planDensityMetrics([bullet], { jdLabels: [] })
  assert.equal(planned.added.filter((a) => /\d/.test(a.metric)).length, 1)
  assert.ok(planned.bullets[0].rewritten.includes('about 20%'), planned.bullets[0].rewritten)
  assert.ok(!/rework dropped, cutting/.test(planned.bullets[0].rewritten), 'duplicate tail nahi')
  assert.ok(planned.bullets[0].metricBasis.includes('20%'), 'basis names metric')
})

await check('metric planner: rework bina mechanism ke shape nahi (anchor zaroori)', () => {
  const shapes = candidateShapes({ bulletId: 'b1', section: 'experience',
    rewritten: 'Did general team work, so rework dropped eventually' }, {})
  assert.ok(!shapes.some((s) => s.type === 'rework_reduction'))
})

await check('density guard: thin / healthy / wall + duplicate + tiny views', () => {
  const mk = (n, q) => Array.from({ length: n }, (_, i) => ({ bulletId: 'b' + i,
    rewritten: i < q ? `Built reports covering ${i + 2} stakeholders weekly`
      : 'Partnered with operations on reporting work' }))
  assert.equal(auditMetricDensity(mk(10, 1), []).status, 'thin')
  assert.equal(auditMetricDensity(mk(10, 5), [{ bulletId: 'b0', metric: '20%' }]).status, 'healthy')
  const wall = auditMetricDensity(mk(10, 10),
    [{ bulletId: 'b0', metric: '20%' }, { bulletId: 'b0', metric: '20%' },
     { bulletId: 'b1', metric: '8 dashboard views' }])
  assert.equal(wall.status, 'wall')
  assert.ok(wall.issues.some((i) => i.kind === 'duplicate_suggested_metric'))
  assert.ok(wall.issues.some((i) => i.kind === 'tiny_dashboard_views'))
  assert.ok(wall.issues.some((i) => i.kind === 'multiple_suggested_on_one_bullet'))
})

await check('density guard: planner budget wall cap (90% quantified par aur suggested nahi)', () => {
  const bullets = [
    ...Array.from({ length: 8 }, (_, i) => ({ bulletId: 'q' + i, section: 'experience',
      company: 'C', isCurrentRole: true, addedMetrics: [],
      rewritten: `Built reports covering ${i + 3} stakeholders weekly` })),
    { bulletId: 'x1', section: 'experience', company: 'C', isCurrentRole: true, addedMetrics: [],
      rewritten: 'Delivered Python dashboards used in monthly business reviews with leadership' },
    { bulletId: 'x2', section: 'experience', company: 'C', isCurrentRole: true, addedMetrics: [],
      rewritten: 'Automated recurring Excel checks and reduced manual review time for the operations team' },
  ]
  const planned = planDensityMetrics(bullets, { jdLabels: [] })
  assert.ok(planned.density.afterPct <= 85, `afterPct ${planned.density.afterPct}`)
  assert.notEqual(planned.density.guard.status, 'wall')
})

await check('JD weave fallback: anchored generic weave, named tool blocked, dedupe, project skip', () => {
  const bullets = [
    { bulletId: 'b1', section: 'experience',
      original: 'Built SQL reports for 9 stakeholders covering claims and denial reporting for payer operations',
      rewritten: 'Built SQL reports for 9 stakeholders covering claims and denial reporting for payer operations.',
      addedKeywords: [] },
    { bulletId: 'b2', section: 'experience',
      original: 'Partnered with operations to clean Tableau data before reporting deadlines',
      rewritten: 'Partnered with operations to clean Tableau data before reporting deadlines.',
      addedKeywords: [] },
    { bulletId: 'p1', section: 'projects',
      original: 'Built a Python project analysing payer claims data end to end',
      rewritten: 'Built a Python project analysing payer claims data end to end.',
      addedKeywords: [] },
  ]
  const plan = { plans: [
    { skill: 'HEDIS', lane: 'weave_anchor', anchorBulletId: 'b1' },
    { skill: 'HEDIS', lane: 'weave_anchor', anchorBulletId: 'b2' },
    { skill: 'Snowflake', lane: 'weave_anchor', anchorBulletId: 'b2' },
    { skill: 'ICD-10', lane: 'weave_anchor', anchorBulletId: 'p1' },
    { skill: 'HIPAA', lane: 'prep_doc_only', anchorBulletId: null },
    { skill: 'Statistics', lane: 'weave_anchor', anchorBulletId: 'b2' },
  ] }
  const r = applyJdWeaveFallback(bullets, plan)
  assert.equal(r.woven.length, 1)
  assert.equal(r.woven[0].skill, 'HEDIS')
  assert.equal(r.woven[0].status, 'suggested_unverified')
  assert.ok(r.bullets[0].rewritten.includes('HEDIS quality measures'))
  assert.ok(r.bullets[0].needsConfirmation)
  assert.ok(!r.bullets.some((b) => /Snowflake/.test(b.rewritten)), 'named tool invent nahi')
  assert.ok(r.skipped.some((s) => s.skill === 'Snowflake'))
  assert.ok(r.skipped.some((s) => s.reason === 'project_anchor_code_fallback_skips'))
  assert.ok(!r.skipped.some((s) => s.reason === 'skills_row_label_wall_satisfies'), 'anchored label not wall-skipped')
  // Idempotent-ish: dusri baar chalane par duplicate weave nahi
  const r2 = applyJdWeaveFallback(r.bullets, plan)
  assert.equal(r2.woven.length, 0)
})

await check('anchor: generic labels sense, named tools strict blocked, credential no anchor', () => {
  assert.ok(skillSense('HEDIS', 'claims and denial reporting for payer operations').sense)
  assert.ok(skillSense('Budgeting', 'monthly variance and budget tracking').sense)
  assert.ok(skillSense('CRM', 'pipeline hygiene and territory reporting').sense)
  assert.ok(!skillSense('Snowflake', 'Built SQL reports for stakeholders').sense)
  assert.ok(!skillSense('Tableau', 'Delivered Excel dashboards for reviews').sense)
  assert.ok(!skillSense('SHRM', 'hiring coordination and onboarding operations').sense)
})

await check('anchor: ML models != Data Modeling, schema = Data Modeling', () => {
  assert.ok(!skillSense('Data Modeling',
    'Trained regression and classification models in Scikit-learn to rank demand').sense)
  assert.ok(skillSense('Data Modeling',
    'Designed a star schema with dimensional model tables for sales marts').sense)
  assert.ok(skillSense('Machine Learning',
    'Trained regression and classification models in Scikit-learn').sense)
})

await check('count placement: metric unit nahi badalta (17 views, 17 trends nahi)', () => {
  const r = fixCountPlacement([{ bulletId: 'b1',
    rewritten: 'Built 17 dashboard views and charts tracking KPI trends for business users each week.' }])
  assert.ok(r.bullets[0].rewritten.includes('17 views in total'), r.bullets[0].rewritten)
  assert.ok(!r.bullets[0].rewritten.includes('17 trends'))
})

await check('missing-dep lazy imports: docx/gemini module import crash nahi', async () => {
  const docx = await import('../services/documentParser/docxParser.js')
  const r = await docx.DOCXParser.parse(Buffer.from('not-a-docx'))
  assert.ok(r.confidence <= 0.1 && Array.isArray(r.warnings), JSON.stringify(r))
  const gem = await import('../utils/geminiClient.js')
  assert.equal(typeof gem.generateContentWithFallback, 'function')
})

// ---- LinkedIn realistic fixtures (synthetic labelled) ----
const resumeContext = {
  targetRole: 'Healthcare Data Analyst',
  canonicalResume: {
    candidate: { name: 'Sample Analyst', targetRole: 'Healthcare Data Analyst' },
    skills: ['SQL', 'Excel', 'Python', 'Tableau'],
    experiences: [
      { title: 'Clinical Data Analyst', company: 'Sample Payer', dates: '2022-01 - Present',
        bullets: ['Built SQL reports for 9 stakeholders covering claims and denial reporting for payer operations'] },
      { title: 'Junior Clinical Data Analyst', company: 'Earlier Co', dates: '2020-01 - 2021-12',
        bullets: ['Maintained SQL trackers for the team'] },
    ],
    education: ['B.Tech, Example University, 2019'],
  },
}
const excellent = {
  fullName: 'Sample Analyst', url: 'https://www.linkedin.com/in/sample-analyst',
  headline: 'Healthcare Data Analyst | SQL | Excel | Python | claims and denial reporting | Open to Work',
  about: [
    'Clinical Data Analyst with 3 years in claims and denial reporting for payer operations, targeting Healthcare Data Analyst roles. I build SQL and Excel work that stakeholders actually use in weekly reviews, and I document methods clearly so the next analyst can pick the work up without a handover call.',
    'Recent work: built SQL reports for 9 stakeholders on a weekly cycle covering claims and denial reporting. Automated recurring Excel checks and reduced manual review time for the operations team. Delivered Python dashboards used in monthly business reviews with leadership.',
    'Before this role I maintained SQL trackers and supported Excel reporting for managers on ad hoc requests, which taught me how small definition differences create big arguments in review meetings. I now keep a shared definitions note with every recurring report.',
    'Currently deepening HEDIS and targeting Healthcare Data Analyst roles where Python depth matters. Open to connect with hiring teams and practitioners working on claims and denial reporting.',
  ].join('\n\n'),
  location: 'Austin, Texas, United States',
  skills: ['SQL', 'Excel', 'Python', 'Tableau', 'Data Analysis', 'Reporting',
    'Stakeholder Communication', 'Cross-functional Collaboration', 'Data Quality',
    'Documentation', 'Process Improvement', 'Analytical Skills', 'Problem Solving',
    'Dashboard Development', 'Business Analysis', 'Requirements Analysis',
    'Microsoft Excel', 'Data Visualization', 'Root Cause Analysis', 'Communication',
    'Team Collaboration', 'Attention to Detail'],
  experiences: [
    { title: 'Clinical Data Analyst', company: 'Sample Payer', startDate: '2022-01', endDate: 'Present',
      description: 'Built SQL reports for 9 stakeholders on a weekly cycle covering claims and denial reporting for payer operations. Automated recurring Excel checks and reduced manual review time. Delivered Python dashboards used in monthly business reviews.' },
    { title: 'Junior Clinical Data Analyst', company: 'Earlier Co', startDate: '2020-01', endDate: '2021-12',
      description: 'Maintained SQL trackers for the team and supported Excel reporting for managers on ad hoc requests, keeping definitions consistent across weekly packs.' },
  ],
  education: [{ school: 'Example University', degree: 'B.Tech', dates: '2015 - 2019' }],
  featured: [
    { title: 'Claims reporting case study', url: 'https://example.com/case', type: 'link' },
    { title: 'Python dashboard walkthrough', url: 'https://example.com/demo', type: 'link' },
  ],
  recommendations: [
    { recommender: 'Sample Manager', text: 'Owns the weekly reporting pack and explains definition changes clearly.' },
    { recommender: 'Sample Stakeholder', text: 'Reliable analysis and fast follow-up on ad hoc requests.' },
    { recommender: 'Sample Peer', text: 'Strong documentation habits; handover notes are genuinely usable.' },
  ],
  projects: [{ title: 'Healthcare Data Analyst Portfolio Project',
    description: 'Built a Python project analysing public data end to end.', url: 'https://example.com/p' }],
  bannerUrl: 'https://example.com/banner.png',
  contactEmail: 'sample@example.com',
  connectionsCount: 1200,
}
const slight = {
  fullName: 'Sample Analyst', url: 'https://www.linkedin.com/in/sample-analyst',
  headline: 'Analyst | Open to work', about: 'Hard working and quick learner looking for opportunities.',
  location: 'United States', skills: ['SQL'],
  experiences: [{ title: 'Clinical Data Analyst', company: 'Sample Payer',
    startDate: '2022-01', endDate: 'Present', description: '' }],
  education: [{ school: 'Example University', degree: 'B.Tech' }],
  connectionsCount: 90,
}
const heavy = {
  fullName: 'Sample Analyst', url: 'https://www.linkedin.com/in/sample-analyst',
  headline: 'Senior Healthcare Data Analyst | HEDIS | Snowflake | dbt Expert',
  about: 'Senior Healthcare Data Analyst with 9 years leading enterprise HEDIS transformations at scale. Recognised expert in HEDIS, Snowflake, dbt, ICD-10, Power BI delivering million-dollar impact for Fortune 500 clients.',
  location: 'United States',
  skills: ['HEDIS', 'Snowflake', 'dbt', 'ICD-10', 'Power BI', 'SQL', 'Excel', 'Python', 'Tableau', 'Leadership'],
  experiences: [{ title: 'Senior Healthcare Data Analyst', company: 'Different Corp',
    startDate: '2018-01', endDate: 'Present',
    description: 'Led HEDIS strategy and enterprise delivery for global clients.' }],
  education: [{ school: 'Example University', degree: 'Master degree', dates: '2014 - 2016' }],
  connectionsCount: 2000,
}

await check('LinkedIn realistic: excellent >> slight >> heavy, already-good sirf excellent', () => {
  const e = analyzeLinkedInProfile(excellent, resumeContext)
  const s = analyzeLinkedInProfile(slight, resumeContext)
  const h = analyzeLinkedInProfile(heavy, resumeContext)
  console.log(`  scores excellent=${e.score} slight=${s.score} heavy=${h.score}`)
  assert.ok(e.score >= 80, `excellent ${e.score} A/B band mein hona chahiye`)
  assert.ok(e.score - s.score >= 20, `excellent-slight gap ${e.score - s.score}`)
  assert.ok(s.score - h.score >= 5, `slight-heavy gap ${s.score - h.score}`)
  assert.equal(e.truthIssues.length, 0, JSON.stringify(e.truthIssues))
  assert.ok(h.truthIssues.length >= 2)
  assert.equal(e.alreadyGoodGate.alreadyGood, true)
  assert.equal(h.alreadyGoodGate.alreadyGood, false)
  assert.equal(s.alreadyGoodGate.alreadyGood, false)
})

await check('LinkedIn featured unknown = not_assessed, 0 fail nahi', () => {
  const noFeaturedField = { ...excellent }
  delete noFeaturedField.featured
  const r = analyzeLinkedInProfile(noFeaturedField, resumeContext)
  assert.equal(r.sectionAudit.featured.status, 'not_assessed')
  const knownEmpty = analyzeLinkedInProfile({ ...excellent, featured: [] }, resumeContext)
  assert.equal(knownEmpty.sectionAudit.featured.status, 'fail')
  assert.ok(r.score >= knownEmpty.score, 'unknown ko known-empty se neeche nahi')
})

console.log(`\n${pass} pass, ${fail} fail (stand-in/mock, 0 paid calls)`)
process.exit(fail ? 1 : 0)
