// RERATE2 corruption tod-phod (24 Dec 2026, local, 0 paid calls).
// Stand-in/mock only — NOT live GPT-OSS proof. Admin untouched.
import assert from 'node:assert'
import { redistributeMetricStacking, runDeterministicResumeCritic }
  from '../agents/resume/validation/rewriteCritic.js'
import { applyProjectFindings, planDensityMetrics }
  from '../agents/resume/bulletEngine/metricDensity.js'
import { buildProofReport } from '../agents/resume/bulletEngine/proofReport.js'
import { formatSkillTitleCase } from '../services/skillCasing.js'
import { buildCauseDossier } from '../services/dynamicDiagnosis/causeDossier.js'
import { applyDynamicDiagnosisToReport } from '../services/dynamicDiagnosis/dynamicDiagnosisDirect.js'
import { analyzeLinkedInProfile } from '../agents/linkedin/linkedinAgent.js'
import { buildActionPlan, collectSuggestedMetrics, buildUnifiedSynthesis }
  from '../services/joinedBackend.js'

let pass = 0, fail = 0
const check = async (name, fn) => {
  try { await fn(); pass++; console.log('PASS', name) }
  catch (e) { fail++; console.log('FAIL', name, '-', e.message) }
}
const FRAG = 'showed healthcare data analyst portfolio held up after removing outliers, with the same segment leading'

// ── 1. Metric guard ──────────────────────────────────────────────
await check('redistribute: digit-less fragment never promoted to other bullets', () => {
  const bullets = [
    { bulletId: 'p1', section: 'projects', company: 'Proj', rewritten: `Built a Python project on 40K+ rows of data; ${FRAG}.`,
      addedMetrics: ['40K+ rows analysed', FRAG], metricBasis: 'dataset basis', metricVerify: 'Verify "40K+ rows analysed"' },
    { bulletId: 'e1', section: 'experience', rewritten: 'Build SQL reports for stakeholders.', addedMetrics: [] },
    { bulletId: 'e2', section: 'experience', rewritten: 'Deliver dashboards for leadership.', addedMetrics: [] },
  ]
  const r = redistributeMetricStacking(bullets)
  const all = r.bullets.flatMap((b) => b.addedMetrics)
  assert.ok(all.every((m) => /\d/.test(m)), `digit-less metric survived: ${all}`)
  assert.ok(!r.bullets.some((b) => /, covering showed/.test(b.rewritten)), 'covering+fragment grammar')
  assert.ok(!r.bullets.some((b) => /;;|covering ,/.test(b.rewritten)), 'double-semicolon corruption')
  // Finding stays once, on its own project bullet, as finding not metric.
  const proj = r.bullets.find((b) => b.bulletId === 'p1')
  assert.equal((proj.rewritten.match(/showed healthcare/g) || []).length, 1)
})

await check('redistribute: same digit metric never duplicated across bullets', () => {
  const bullets = [
    { bulletId: 'e1', section: 'experience', rewritten: 'Build reports covering 200K+ members.', addedMetrics: ['200K+ members covered', '200K+ members covered'] },
    { bulletId: 'e2', section: 'experience', rewritten: 'Deliver dashboards.', addedMetrics: [] },
  ]
  const r = redistributeMetricStacking(bullets)
  const all = r.bullets.flatMap((b) => b.addedMetrics)
  assert.equal(all.length, 1, `duplicate metric: ${all}`)
})

await check('project findings: idempotent, not a metric, basis matches finding', () => {
  const bullets = [{ bulletId: 'p1', section: 'projects', company: 'Healthcare Data Analyst Portfolio Project',
    rewritten: 'Built a Python project analysing public data end to end, on 40K+ rows of data.',
    addedMetrics: ['40K+ rows analysed'] }]
  const once = applyProjectFindings(bullets, [], {})
  const twice = applyProjectFindings(once.bullets, once.added, {})
  const b = twice.bullets[0]
  assert.ok(b.addedMetrics.every((m) => /\d/.test(m)), `finding in addedMetrics: ${b.addedMetrics}`)
  const findingText = b.suggestedFindings?.[0]?.finding || ''
  assert.ok(findingText && !/\d/.test(findingText), 'suggestedFinding recorded')
  assert.equal(b.rewritten.split(findingText).length - 1, 1, 'finding duplicated in text')
  assert.ok(!/;;|covering ,|, covering (showed|found|surfaced|identified)/.test(b.rewritten), b.rewritten)
  assert.ok(b.suggestedFindings[0].metricVerify.includes(findingText.slice(0, 30)), 'prep verify must mention finding')
})

await check('planner idempotent: second plan adds no fragment metric', () => {
  const bullets = [
    { bulletId: 'e1', section: 'experience', isCurrentRole: true, company: 'Co', rewritten: 'Built SQL reports for 9 stakeholders covering claims reporting.', original: 'Built SQL reports for 9 stakeholders covering claims reporting', addedMetrics: [] },
    { bulletId: 'p1', section: 'projects', company: 'Healthcare Data Analyst Portfolio Project', rewritten: 'Built a Python project analysing public data end to end.', original: 'Built a Python project analysing public data end to end', addedMetrics: [] },
  ]
  const a = planDensityMetrics(bullets, { jdLabels: ['HEDIS'] })
  const b = planDensityMetrics(a.bullets, { jdLabels: ['HEDIS'] })
  for (const x of b.bullets) {
    assert.ok((x.addedMetrics || []).every((m) => /\d/.test(m)), `${x.bulletId} digit-less ${x.addedMetrics}`)
    assert.ok(!/;;|covering ,|, covering (showed|found|surfaced|identified)/.test(x.rewritten), x.rewritten)
  }
  const metrics = b.bullets.flatMap((x) => x.addedMetrics || [])
  assert.equal(new Set(metrics.map((m) => m.toLowerCase())).size, metrics.length, `dup metrics ${metrics}`)
})

await check('collectSuggestedMetrics: dedupe + prep verify/basis mention own metric', () => {
  const resume = { bullets: [
    { bulletId: 'e1', rewritten: 'Build reports, covering 200K+ members.', addedMetrics: ['200K+ members covered'],
      metricBasis: 'Project dataset basis for "40K+ rows analysed"', metricVerify: 'Verify "40K+ rows analysed"',
      metricInterviewQuestion: 'How?', metricDefend: 'Explain "40K+ rows analysed"' },
    { bulletId: 'e2', rewritten: 'Deliver dashboards, covering 200K+ members.', addedMetrics: ['200K+ members covered', FRAG],
      metricBasis: '', metricVerify: '' },
  ], redistributedMetrics: [] }
  const out = collectSuggestedMetrics(resume)
  assert.equal(out.length, 1, JSON.stringify(out.map((o) => o.metric)))
  assert.ok(out[0].metricVerify.includes('200K+ members covered'), out[0].metricVerify)
  assert.ok(!out[0].metricBasis.includes('40K+ rows'), out[0].metricBasis)
})

await check('deterministic critic fails digit-less metric + covering corruption', () => {
  const r = runDeterministicResumeCritic({ bullets: [
    { bulletId: 'e1', original: 'Built reports', rewritten: `Build reports, covering ${FRAG}.`, addedMetrics: [FRAG], addedKeywords: [] },
  ] })
  assert.equal(r.verdict, 'issues')
  assert.ok(r.issues.some((i) => /metric|grammar|fragment/.test(i.type)), JSON.stringify(r.issues))
})

// ── 2. JD coverage / headline / skills case ─────────────────────
await check('proofReport: woven + wall coverage measured separately from proven', () => {
  const r = buildProofReport({
    classifiedOriginals: [{ bulletId: 'e1', text: 'Built SQL reports', provenSkills: ['SQL'] }],
    rewrittenBullets: [{ bulletId: 'e1', original: 'Built SQL reports',
      rewritten: 'Build SQL reports with dbt models for stakeholders.', addedKeywords: ['dbt'], addedMetrics: [] }],
    jdEvidence: [{ skill: 'dbt', label: 'in 30 of 42 JDs', tier: 'Core' },
      { skill: 'Snowflake', label: 'in 26 of 42 JDs', tier: 'Core' }],
    jdSampleSize: 42,
    skillsWall: ['SQL', 'Snowflake'],
    alignmentCoverage: { matchPercent: 55, afterPercent: 70 },
  })
  const jd = r.jdCoverage
  assert.equal(jd.after.coveragePct, 0, 'proven coverage stays honest 0')
  assert.ok(jd.wovenAfter?.coveragePct > 0, `woven coverage ${JSON.stringify(jd.wovenAfter)}`)
  assert.ok(jd.inResumeAfter?.coveragePct >= 100, `in-resume (bullet+wall) ${JSON.stringify(jd.inResumeAfter)}`)
  assert.equal(jd.alignmentCoverageAfterPercent, 70)
})

await check('skills casing: ATS/HRIS/SHRM acronyms never mangled', () => {
  assert.equal(formatSkillTitleCase('ATS'), 'ATS')
  assert.equal(formatSkillTitleCase('HRIS'), 'HRIS')
  assert.equal(formatSkillTitleCase('Ats'), 'ATS')
  assert.equal(formatSkillTitleCase('Hris'), 'HRIS')
  assert.equal(formatSkillTitleCase('DATA & REPORTING'), 'Data & Reporting')
})

// ── 3. Diagnosis ─────────────────────────────────────────────────
await check('dossier: searchMethodsOther is other-free-text, not candidate comment', () => {
  const d = buildCauseDossier({
    answers: { targetRole: 'Data Analyst', applications90d: 100, recruiterScreens: 2,
      searchMethodsOther: 'WhatsApp groups and community referrals' },
    targetRole: 'Data Analyst', resumeJson: { experiences: [] },
  })
  assert.ok(!d.candidateComment, `fabricated comment: ${d.candidateComment}`)
  assert.ok(JSON.stringify(d.otherFreeText || []).includes('WhatsApp'), 'other free-text preserved separately')
})

await check('dossier: real frustration comment still candidateComment', () => {
  const d = buildCauseDossier({
    answers: { frustration: { selected: 'stuck', note: 'Recruiters ghost after first call' },
      searchMethodsOther: 'WhatsApp groups' },
    targetRole: 'Data Analyst', resumeJson: { experiences: [] },
  })
  assert.ok(d.candidateComment.includes('ghost'))
  assert.ok(!d.candidateComment.includes('searchMethodsOther'))
})

await check('JUDGE_REJECTED fallback: bottleneck + seven-day focus present, labelled', () => {
  const report = { priorityActions: [{ title: 'A' }, { title: 'B' }, { title: 'C' }],
    laterActions: [{ title: 'D' }, { title: 'E' }] }
  const result = { status: 'JUDGE_REJECTED', diagnosis: null, judge: { flags: ['x'] },
    candidateComment: null, evidenceScore: { score: null, scoreStatus: 'insufficient_data', coverage: 0.32 },
    _dossier: { funnel: { applications90d: 300, recruiterScreens90d: 3, technicalRounds90d: 0, finalRounds90d: 0, offers90d: 0,
        rates: { appToScreenPct: 1 } },
      targetRole: 'Data Analyst',
      resume: { keywordAlignment: { missingFromResume: ['dbt', 'Airflow'], provenInExperience: ['SQL'] } },
      answers: { visa: 'F-1 OPT' } } }
  applyDynamicDiagnosisToReport(report, result)
  const b = report.primary_bottleneck || report.primaryBottleneck
  assert.ok(b?.title && b?.stage, `no fallback bottleneck: ${JSON.stringify(b)}`)
  assert.equal(b.diagnosis_source, 'phase_signal_fallback')
  assert.ok(report.dynamic_diagnosis?.sectionGuidance?.sevenDayFocus?.action ||
    b.firstTest?.action, 'no seven-day focus')
  assert.ok(!report.commentResponse, 'no comment => no You wrote response')
  assert.equal(report.laterActions.length, 2, 'laterActions overwritten')
})

// ── 4. LinkedIn calibration ──────────────────────────────────────
const liResume = { candidate: { targetRole: 'Healthcare Data Analyst' },
  skills: ['SQL', 'Excel', 'Python', 'Tableau', 'Snowflake'],
  experiences: [
    { title: 'Clinical Data Analyst', company: 'Example Co', dates: '2022-01 - Present',
      bullets: ['Built SQL reports for 9 stakeholders covering claims reporting'] },
    { title: 'Junior Clinical Data Analyst', company: 'Earlier Co', dates: '2020-01 - 2021-12',
      bullets: ['Maintained SQL trackers'] }] }
const liCtx = { canonicalResume: liResume, targetRole: 'Healthcare Data Analyst', answers: {}, jdLabels: [] }
const excellent = { fullName: 'Cand', url: 'https://www.linkedin.com/in/cand',
  headline: 'Clinical Data Analyst | SQL | Excel | Python | claims and denial reporting',
  about: 'Clinical Data Analyst with 3 years in claims and denial reporting for payer operations. I build SQL and Excel work that stakeholders actually use in weekly reviews, document methods clearly, and partner with operations on measurable outcomes. Currently deepening HEDIS and targeting Healthcare Data Analyst roles where Python depth matters.',
  location: 'Austin, Texas, United States',
  skills: ['SQL', 'Excel', 'Python', 'Tableau', 'Communication', 'Stakeholder Management'],
  experiences: [
    { title: 'Clinical Data Analyst', company: 'Example Co', startDate: '2022-01', endDate: 'Present',
      description: 'Built SQL reports for 9 stakeholders on a weekly cycle covering claims and denial reporting. Automated recurring Excel checks and reduced manual review time.' },
    { title: 'Junior Clinical Data Analyst', company: 'Earlier Co', startDate: '2020-01', endDate: '2021-12',
      description: 'Maintained SQL trackers and supported Excel reporting for managers on ad hoc requests.' }],
  education: [{ school: 'Example University', degree: 'B.Tech', dates: '2015 - 2019' }],
  connectionsCount: 900 }
const slight = { fullName: 'Cand', url: 'https://www.linkedin.com/in/cand',
  headline: 'Analyst | Open to work', about: 'Hard working and quick learner looking for opportunities.',
  location: 'United States', skills: ['SQL'],
  experiences: [{ title: 'Clinical Data Analyst', company: 'Example Co', startDate: '2022-01', endDate: 'Present', description: '' }],
  education: [], connectionsCount: 80 }
const heavy = { fullName: 'Cand', url: 'https://www.linkedin.com/in/cand',
  headline: 'Senior Healthcare Data Analyst | HEDIS | Snowflake | dbt Expert',
  about: 'Senior Healthcare Data Analyst with 9 years leading enterprise HEDIS transformations at scale. Recognised expert in HEDIS, Snowflake, dbt delivering million-dollar impact for Fortune 500 clients.',
  location: 'United States', skills: ['HEDIS', 'Snowflake', 'dbt', 'ICD-10', 'Power BI', 'SQL', 'Excel', 'Python', 'Tableau', 'Leadership'],
  experiences: [{ title: 'Senior Healthcare Data Analyst', company: 'Different Corp', startDate: '2018-01', endDate: 'Present',
    description: 'Led HEDIS strategy and enterprise delivery for global clients.' }],
  education: [{ school: 'Example University', degree: 'Master degree', dates: '2014 - 2016' }],
  connectionsCount: 2000 }

await check('LinkedIn calibration: excellent >> slight >> heavy, no false jhooth', () => {
  const e = analyzeLinkedInProfile(excellent, liCtx)
  const s = analyzeLinkedInProfile(slight, liCtx)
  const h = analyzeLinkedInProfile(heavy, liCtx)
  console.log(`  scores excellent=${e.score} slight=${s.score} heavy=${h.score}`)
  assert.ok(e.score >= 72, `excellent ${e.score} too low`)
  assert.ok(s.score < e.score - 15, `slight ${s.score} vs excellent ${e.score}`)
  assert.ok(h.score <= s.score - 5, `heavy ${h.score} vs slight ${s.score} (lying must cost)`)
  assert.equal(s.truthIssues.length, 0)
  assert.ok(!/jhooth/.test(s.scoreReason || ''), `slight told jhooth: ${s.scoreReason}`)
  assert.ok(!/jhooth/.test(e.scoreReason || ''), `excellent told jhooth: ${e.scoreReason}`)
  assert.ok(h.truthIssues.length >= 2)
  const reasons = new Set([e.scoreReason, s.scoreReason, h.scoreReason])
  assert.equal(reasons.size, 3, 'scoreReason not distinct')
})

// ── 5. Action plan ───────────────────────────────────────────────
await check('action plan: verify-metrics not in priority 3, laterActions consistent', () => {
  const diagnosis = { diagnosis: { bottleneck: { stage: 'screening', title: 'Screened out', summary: 'x' },
      primaryCause: { statement: 'Missing dbt proof' },
      firstTest: { action: 'Record 10 targeted applications', timeframeDays: 7, successSignal: 's', failureSignal: 'f' },
      commentResponse: '' },
    _dossier: { funnel: { rates: { appToScreenPct: 1 } } } }
  const resume = { bullets: [{ bulletId: 'e1', rewritten: 'Build reports covering 200K+ members.',
    addedMetrics: ['200K+ members covered'], metricBasis: 'basis 200K+ members covered', metricVerify: 'Verify 200K+ members covered' }] }
  const plan = buildActionPlan({ diagnosis, resume,
    linkedin: { dataAvailable: true, truthIssues: [], score: 60 },
    answers: { applications90d: 100, experienceYears: 3, visa: 'F-1 OPT', externalHelp: 'Solo',
      location: 'Remote', joiningStatus: 'Immediate', aiInterviews: 2, alreadyTried: [] },
    keywordAlignment: { missingFromResume: ['dbt', 'Airflow'] } })
  assert.equal(plan.priorityActions.length, 3)
  assert.ok(!plan.priorityActions.some((a) => /verify .*suggested metric/i.test(a.title)),
    `verify slot in priority: ${plan.priorityActions.map((a) => a.title)}`)
  assert.ok(plan.laterActions.length >= 1)
  const syn = buildUnifiedSynthesis({ diagnosis, resume,
    linkedin: { dataAvailable: true, score: 60, truthIssues: [], optimizedHeadlines: [] },
    actionPlan: plan, answers: {} })
  assert.deepEqual(syn.laterActions.map((a) => a.title), plan.laterActions.map((a) => a.title))
  assert.ok(!syn.executiveSummary.includes(FRAG))
})

console.log(`\n${pass} pass, ${fail} fail (stand-in/mock, 0 paid calls)`)
process.exit(fail ? 1 : 0)
