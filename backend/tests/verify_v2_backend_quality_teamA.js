/**
 * V2 backend quality tod-phod (Team A, 24 Dec 2026, local, 0 paid).
 * Critic rerate ke 5 bache items:
 *  1. prep count == suggested metrics (single source)
 *  2. executiveSummary passthrough -> conflict synthesis
 *  3. diagnosis title/comment inconsistency gate
 *  4. JD weave addedKeywords kamzor (union + final reconciliation)
 *  5. LinkedIn template score exactly-34 / excellent calibration
 * SAMPLE data only. Run: node backend/tests/verify_v2_backend_quality_teamA.js
 */
import assert from 'node:assert'
import { collectSuggestedMetrics, buildPrepCardsFromSuggested,
  buildPrepDocFromSuggested, buildUnifiedSynthesis, buildActionPlan }
  from '../services/joinedBackend.js'
import { judgeDiagnosis } from '../services/dynamicDiagnosis/diagnosisJudge.js'
import { buildDiagnosisMessages } from '../services/dynamicDiagnosis/diagnosisPrompt.js'
import { runFullResumeRewritePass, extractAddedKeywords }
  from '../agents/resume/synthesis/fullResumeRewrite.js'
import { analyzeLinkedInProfile, evaluateLinkedIn }
  from '../agents/linkedin/linkedinAgent.js'

let pass = 0, fail = 0
const check = (name, fn) => { try { fn(); pass++; console.log(`PASS ${name}`) }
  catch (e) { fail++; console.log(`FAIL ${name}: ${e.message}`) } }
const checkAsync = async (name, fn) => { try { await fn(); pass++; console.log(`PASS ${name}`) }
  catch (e) { fail++; console.log(`FAIL ${name}: ${e.message}`) } }

// ── 1. Prep single source ──────────────────────────────────────────
const resume = { bullets: [
  { bulletId: 'e1', rewritten: 'Cut errors by 30% across 12 reports', original: 'Cut errors',
    addedMetrics: ['30%', '12 reports'], metricBasis: 'weekly scope', addedKeywords: ['Snowflake'] },
  { bulletId: 'e2', rewritten: 'Saved 10 hours weekly', original: 'Saved time',
    addedMetrics: ['10 hours'], addedKeywords: [] }, // basis missing — girna nahi chahiye
  { bulletId: 'e2', rewritten: 'dup', original: '', addedMetrics: ['10 hours'] }],
  redistributedMetrics: [{ fromBulletId: 'e1', metric: '45 stakeholders', metricBasis: 'team size' }],
  categorizedSkills: { Tools: ['SQL', 'Snowflake'] } }
check('U1 prep count == suggested count (basis-less + redistributed samet)', () => {
  const s = collectSuggestedMetrics(resume)
  assert.equal(s.length, 4, JSON.stringify(s.map((x) => x.metric)))
  assert.equal(buildPrepCardsFromSuggested(s).length, s.length)
  assert.ok(s.some((x) => x.metric === '10 hours' && x.basisMissing), 'basis-less metric prep se gira')
  const doc = buildPrepDocFromSuggested({ name: 'Sample', cards: buildPrepCardsFromSuggested(s) })
  assert.ok(doc.includes('Suggested metrics: 4 (prep cards: 4'), doc.slice(0, 200))
})
check('U1 action plan metric count bhi wahi source (bullet count nahi)', () => {
  const plan = buildActionPlan({ diagnosis: null, resume, linkedin: null, answers: {}, keywordAlignment: {} })
  const all = [...plan.priorityActions, ...plan.laterActions]
  assert.ok(all.some((a) => a.title.includes('Verify 4 suggested metric')), JSON.stringify(all.map((a) => a.title)))
})

// ── 2. Synthesis conflict handling ─────────────────────────────────
const diag = { diagnosis: {
  bottleneck: { title: 'Sponsor filter before resume read', stage: 'application',
    summary: 'Applications filtered before human read.' },
  primaryCause: { statement: 'Sponsorship question filters before proof is read.' },
  firstTest: { action: 'Apply only to sponsor-stated roles', timeframeDays: 7,
    successSignal: 'screens', failureSignal: 'no change' },
  commentResponse: 'You said final rounds; numbers show few screens; primary is application.',
  unknowns: [] },
  candidateComment: 'I reach final rounds and they pick someone else' }
check('U2 executiveSummary passthrough nahi: resume+LinkedIn+conflict+first move', () => {
  const syn = buildUnifiedSynthesis({ diagnosis: diag, resume,
    linkedin: { dataAvailable: true, score: 88, truthIssues: [{ type: 'invented_title' }],
      optimizedHeadlines: ['Data Analyst | Open to Work'] },
    actionPlan: { priorityActions: [], laterActions: [] },
    answers: { frustration: { note: 'I reach final rounds and they pick someone else' } } })
  assert.ok(!syn.executiveSummary.startsWith('Applications filtered'), 'purana passthrough bacha')
  assert.ok(syn.executiveSummary.includes('4 suggested metric'), syn.executiveSummary)
  assert.ok(syn.executiveSummary.includes('The one final LinkedIn score is 88'), syn.executiveSummary)
  assert.ok(syn.executiveSummary.includes('First move:'), syn.executiveSummary)
  const kinds = syn.conflicts.map((c) => c.kind)
  assert.ok(kinds.includes('linkedin_truth_vs_screening_cause'), kinds.join(','))
  assert.ok(kinds.includes('strong_linkedin_vs_screening_leak'), kinds.join(','))
  assert.ok(kinds.includes('comment_stage_vs_diagnosis_stage'), kinds.join(','))
  assert.equal(syn.resume.suggestedMetrics, 4)
})
check('U2 no-diagnosis fallback bhi synthesis hai, khaali label nahi', () => {
  const syn = buildUnifiedSynthesis({ diagnosis: { judge: { flags: ['generic'] } }, resume,
    linkedin: { dataAvailable: false, reason: 'not_provided' },
    actionPlan: { priorityActions: [], laterActions: [] },
    answers: { frustration: { note: 'Recruiters ghost after first call' } } })
  assert.ok(syn.executiveSummary.includes('labelled fallback'), syn.executiveSummary)
  assert.ok(syn.executiveSummary.includes('4 suggested metric'), syn.executiveSummary)
  assert.ok(syn.commentResponse.includes('not ignored'), syn.commentResponse)
  assert.equal(syn.linkedin.score, null)
})

// ── 3. Diagnosis title/comment consistency ─────────────────────────
const dossier = { candidateComment: 'Recruiters ghost after the first call, why?',
  linkedin: { dataAvailable: true }, resume: { dataAvailable: true },
  funnel: { applications90d: 400, recruiterScreens90d: 4, technicalRounds90d: 1,
    finalRounds90d: 0, offers90d: 0, rates: { appToScreenPct: 1 } },
  answers: { visa: 'H-1B' },
  evidence: [{ id: 'E1', source: 'funnel', label: 'Applications', value: '400' },
    { id: 'E2', source: 'answers', label: 'Work authorization', value: 'H-1B' },
    { id: 'E3', source: 'resume', label: 'Missing', value: 'Snowflake dbt' }] }
const baseDiag = { bottleneck: { title: 'H-1B sponsor filter before resume read: 400 applications, 4 screens',
    stage: 'application', summary: '400 applications produced 4 recruiter screens under H-1B with Snowflake missing.' },
  primaryCause: { statement: 'Sponsorship filter removes H-1B applicants before Snowflake proof is read.',
    mechanism: 'Application question filters first.', evidenceRefs: ['E1', 'E2'],
    confidence: 'medium', confidenceReason: '400 sample' },
  alternativeCause: { statement: 'Snowflake gap could cut screening.', evidenceRefs: ['E3'],
    whyLessLikely: 'Filter is earlier.', whatWouldConfirm: 'Sponsor-stated batch screens.' },
  unknowns: ['LinkedIn quality'], playbookFit: { usedSituationIds: [], rejectedSituationIds: [], note: 'none' },
  commentResponse: '', firstTest: { action: 'Apply sponsor-stated only', timeframeDays: 7,
    successSignal: 'screens up', failureSignal: 'no change' } }
const judgeWith = (mut) => { const d = JSON.parse(JSON.stringify(baseDiag)); mut(d)
  return judgeDiagnosis({ diagnosis: d, dossier }).flags.filter((f) => /inconsistency/i.test(f)) }
check('U3 title sponsor + comment "leak after first call" bina reconcile = fail', () => {
  const flags = judgeWith((d) => { d.commentResponse =
    'The leak after first call is your primary problem; fix your call answers and recruiter ghosting stops.' })
  assert.equal(flags.length, 1, flags.join(' | '))
})
check('U3 reconciled comment pass (stage alag par wajah saaf)', () => {
  const flags = judgeWith((d) => { d.commentResponse =
    'You said recruiters ghost after the first call; the numbers show 400 applications and 4 screens, so that does not line up as the primary leak — the primary constraint is the application sponsor filter because most applications never reach a call.' })
  assert.equal(flags.length, 0, flags.join(' | '))
})
check('U3 title final-round par stage application = fail', () => {
  const flags = judgeWith((d) => { d.bottleneck.title = 'Final-round conversion leak: finals, no offer'
    d.commentResponse = 'You said ghosting; numbers show 4 screens; primary constraint is application.' })
  assert.ok(flags.some((f) => /Title\/stage/.test(f)), flags.join(' | '))
})
check('U3 prompt mein one-stage rule hai', () => {
  const msgs = buildDiagnosisMessages({ dossier, playbookReference: [] })
  assert.ok(msgs[0].content.includes('ONE STAGE EVERYWHERE'))
})

// ── 4. JD weave addedKeywords ──────────────────────────────────────
check('U4 extractAddedKeywords case-dedupe + present-only', () => {
  assert.deepEqual(
    extractAddedKeywords('Built reports', 'Built Snowflake and snowflake dbt models',
      ['Snowflake', 'snowflake', 'dbt', 'Airflow']),
    ['Snowflake', 'dbt'])
})
await checkAsync('U4 writer: declared ek, woven teen — addedKeywords union gin-ta hai', async () => {
  const canonical = { candidate: { name: 'Sample', targetRole: 'Data Analyst' },
    summary: 'Data Analyst with SQL reporting experience for operations teams across weekly reviews.',
    skills: ['SQL', 'Excel'],
    experiences: [{ role: 'Data Analyst', company: 'Example Co', dates: 'Jan 2022 - Present',
      isCurrent: true, bullets: [
        { id: 'exp_001_b01', text: 'Built SQL reports for weekly stakeholder reviews' },
        { id: 'exp_001_b02', text: 'Automated Excel checks for leadership reporting' }] }],
    projects: [], education: [{ degree: 'BCA', institution: 'Example University', dates: '2018 - 2021' }],
    certifications: [], achievements: [], languages: [], links: [] }
  const llm = async ({ purpose, messages }) => {
    if (purpose === 'resume_qa_critic')
      return { text: JSON.stringify({ verdict: 'pass', issues: [] }), provider: 'stub', actualModel: 'stub' }
    const user = JSON.parse(messages.find((m) => m.role === 'user').content)
    const cats = {}
    for (const e of user.brief?.skillManifest?.entries || []) (cats[e.category || 'Skills'] ||= []).push(e.name)
    return { text: JSON.stringify({
      rewrittenSummary: 'Data Analyst building SQL reporting and Snowflake data models for operations teams.',
      categorizedSkills: cats, categorizedSkillsCount: Object.values(cats).flat().length,
      skillsChecksum: user.brief?.skillManifest?.checksum || '',
      bullets: (user.bullets || []).map((b, i) => ({ bulletId: b.bulletId,
        rewritten: i === 0
          ? 'Built SQL reports on Snowflake star-schema models with dbt for weekly stakeholder reviews, cutting manual checks by 30%'
          : 'Automated Excel checks in Python for leadership reporting across 12 weekly dashboards',
        addedMetrics: i === 0 ? ['30%'] : ['12 weekly dashboards'],
        metricBasis: 'weekly cadence scope', metricVerify: 'confirm actual',
        metricInterviewQuestion: 'how?', metricDefend: 'scope',
        addedKeywords: i === 0 ? ['SQL'] : [], focusNote: 'stub' })) }),
      provider: 'stub', actualModel: 'stub' } }
  const r = await runFullResumeRewritePass({ canonicalResume: canonical,
    targetRole: 'Data Analyst', detectedDomain: 'Data', skillsToProve: ['SQL'],
    missingRelevantSkills: ['Snowflake', 'dbt', 'Python', 'Airflow'],
    missingSkillsEvidence: [{ skill: 'Snowflake', jdCount: 30 }, { skill: 'dbt', jdCount: 25 }],
    jdSampleSize: 40, llmGenerate: llm })
  const kw = r.bullets.flatMap((b) => b.addedKeywords || [])
  for (const k of ['Snowflake', 'dbt', 'Python'])
    assert.ok(kw.includes(k), `${k} addedKeywords mein nahi: ${kw.join(',')}`)
  assert.ok(!kw.includes('Airflow'), 'jo weave nahi hua wo gin liya')
  assert.ok(r.bullets.some((b) => (b.wovenMissingSkills || []).includes('Snowflake')),
    'woven missing skill flag nahi hua')
  const suggested = r.bullets.reduce((n, b) => n + (b.addedMetrics?.length || 0), 0)
    + (r.redistributedMetrics?.length || 0)
  assert.equal(r.prepDocEntries.length, suggested,
    `prep entries ${r.prepDocEntries.length} != suggested ${suggested}`)
})

// ── 5. LinkedIn calibration ────────────────────────────────────────
const liCtx = { targetRole: 'Healthcare Data Analyst',
  canonicalResume: { candidate: { targetRole: 'Healthcare Data Analyst' },
    skills: ['SQL', 'Excel', 'Python', 'Snowflake'],
    experience: [{ role: 'Clinical Data Analyst', company: 'Example Co',
        dates: 'Jan 2022 - Present', bullets: ['Built SQL reports'] },
      { role: 'Junior Analyst', company: 'Earlier Co', dates: 'Jan 2020 - Dec 2021',
        bullets: ['Prepared extracts'] }],
    education: [{ degree: 'Bachelor degree', institution: 'Example University', dates: '2016 - 2020' }] } }
const excellentThin = { fullName: 'Candidate X',
  headline: 'Healthcare Data Analyst | SQL | Excel | Python',
  about: 'Clinical Data Analyst with 3 years building SQL and Excel work for operations teams. I turn messy data into weekly decisions for managers, document methods clearly, and partner with stakeholders on measurable outcomes. Currently focused on Healthcare Data Analyst roles and deepening HEDIS.',
  location: 'United States', pictureUrl: 'https://example.invalid/pic.jpg',
  bannerUrl: 'https://example.invalid/banner.jpg',
  experiences: [{ title: 'Clinical Data Analyst', company: 'Example Co', dates: 'Jan 2022 - Present',
      description: 'Built SQL reports and Excel dashboards for weekly stakeholder reviews.' },
    { title: 'Junior Analyst', company: 'Earlier Co', dates: 'Jan 2020 - Dec 2021',
      description: 'Prepared SQL extracts for monthly business reviews.' }],
  education: [{ school: 'Example University', degree: 'Bachelor degree', dates: '2016 - 2020' }],
  skills: ['SQL', 'Excel', 'Python', 'Communication', 'Stakeholder Management'],
  connectionsCount: 800, url: 'https://www.linkedin.com/in/x' }
check('U5 excellent-thin honest profile C-band (64) nahi, B-band hai', () => {
  const r = analyzeLinkedInProfile(excellentThin, liCtx)
  assert.ok(r.score >= 70, `excellent-thin score ${r.score} (pehle ~64-66)`)
  assert.equal((r.truthIssues || []).length, 0)
})
check('U5 bahut-gadbad variants ek template number par nahi rukte', () => {
  const liar = (conn, nSkills, extra = '') => ({ ...excellentThin,
    headline: 'Senior Healthcare Data Analyst | HEDIS | Snowflake | dbt Expert',
    about: 'Senior Healthcare Data Analyst with 9 years leading enterprise HEDIS transformations at scale. Recognised expert in HEDIS, Snowflake, dbt delivering impact for Fortune 500 clients.' + extra,
    experiences: [{ title: 'Senior Healthcare Data Analyst', company: 'Different Corp',
      dates: 'Jan 2018 - Present', description: 'Led HEDIS strategy and enterprise delivery for payer clients across regions.' }],
    education: [{ school: 'Example University', degree: 'Master degree', dates: '2014 - 2016' }],
    skills: ['HEDIS', 'Snowflake', 'dbt', 'ICD-10', 'Power BI', 'SQL', 'Excel', 'Python',
      'Leadership', 'Tableau', 'Airflow', 'Statistics', 'ETL', 'SAP', 'CRM'].slice(0, nSkills),
    connectionsCount: conn })
  const scores = [[900, 9], [3000, 12], [2200, 15], [450, 6], [5000, 15]]
    .map(([c, n]) => analyzeLinkedInProfile(liar(c, n), liCtx).score)
  assert.ok(new Set(scores).size >= 4, `scores template hain: ${scores.join(',')}`)
  assert.ok(Math.max(...scores) < 70, `liar B-band mein: ${scores.join(',')}`)
  const honest = analyzeLinkedInProfile(excellentThin, liCtx).score
  assert.ok(Math.max(...scores) < honest, 'liar honest se upar')
})
await checkAsync('U5 concise excellent A-band, top phula (97) nahi', async () => {
  const ctx2 = { targetRole: 'Supply Chain Data Analyst',
    jdTitles: ['Supply Chain Data Analyst', 'Inventory Analyst'],
    canonicalResume: { candidate: { targetRole: 'Supply Chain Data Analyst' },
      skills: ['SQL', 'Python', 'Power BI'],
      experience: [{ role: 'Data Analyst', company: 'Sample Logistics', dates: 'Jan 2022 – Present',
        bullets: ['Improved demand forecast accuracy by 22% using SQL and Python.'] }],
      education: [{ degree: 'BCA', institution: 'Sample University', dates: '2018 – 2021' }] } }
  const concise = await evaluateLinkedIn({ runLlm: false, resumeContext: ctx2, linkedinData: {
    fullName: 'Sample Concise', headline: 'Supply Chain Data Analyst | SQL, Python',
    about: 'Data Analyst targeting Supply Chain Data Analyst roles. Built SQL/Python planning dashboards saving planners 10 hours every week, used by 45 planners across 6 warehouses; cut stock-count errors from 120 to 20 a month.',
    pictureUrl: 'https://example.com/p.jpg', bannerUrl: 'https://example.com/b.jpg',
    connectionsCount: 650, recommendationsCount: 3,
    recommendations: [{ name: 'A', text: 'Built the forecast dashboard our 45 planners now run weekly across 6 warehouses.' },
      { name: 'B', text: 'Automated reconciliation in Python, saving the team 10 hours every week.' }],
    experiences: [{ title: 'Data Analyst', company: 'Sample Logistics', dates: 'Jan 2022 – Present',
        description: 'Built planning dashboards used by 45 planners across 6 warehouses, saving planners 10 hours every week. Cut stock-count errors from 120 to 20 a month with SQL checks.' },
      { title: 'Junior Analyst', company: 'OldCo', dates: 'Jun 2019 – Dec 2021',
        description: 'Automated weekly Excel reconciliation for 3 warehouses, saving 6 hours every week and reducing manual errors from 80 to 15 a month.' }],
    education: [{ school: 'Sample University', degree: 'BCA', dates: '2018 – 2021' }],
    featured: [{ title: 'Forecast case study', url: 'https://example.com/case' }],
    projects: [{ title: 'Forecast Dashboard', description: 'Power BI demand forecasting dashboard with SQL models used by 45 planners.' }],
    certifications: [{ name: 'Microsoft Certified: Power BI Data Analyst Associate', issuer: 'Microsoft' }],
    skills: ['SQL', 'Python', 'Power BI', 'Excel', 'Forecasting', 'Inventory', 'Demand Planning',
      'Tableau', 'Statistics', 'ETL', 'Data Modeling', 'KPI Design', 'Reporting', 'SAP'],
    url: 'https://www.linkedin.com/in/sample-concise', contactEmail: 'sample@example.com',
    languages: [{ name: 'English' }], volunteer: [{ role: 'Mentor', organization: 'Sample NGO' }],
    openToWork: { enabled: true, titles: ['Supply Chain Data Analyst'] } } })
  assert.ok(concise.score >= 85 && concise.grade === 'A', `concise ${concise.score} ${concise.grade}`)
  assert.ok(concise.score <= 94, `concise top phula hai: ${concise.score}`)
})

console.log(`\n${pass} pass, ${fail} fail (mock/stub, 0 paid calls)`)
process.exit(fail ? 1 : 0)
