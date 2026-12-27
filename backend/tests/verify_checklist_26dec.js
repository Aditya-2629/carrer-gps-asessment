/**
 * Resume test checklist audit — 26 Dec 2026. Zero paid calls.
 * Run: node backend/tests/verify_checklist_26dec.js
 * Source: Claude Sahil reviews 26 Dec 2026 (density, tense, shape,
 * percent scope/repeat, plus-form, unsure/hedged, summary mismatch,
 * joined words, wall-only). SAMPLE fictional data only.
 */
import assert from 'node:assert/strict'
import { auditChecklist, auditExportedPdfText } from '../agents/resume/validation/checklistAudit.js'

let pass = 0
const ok = (name, cond) => { assert.ok(cond, name); pass += 1 }

const bullets = [
  { text: 'Build SQL reports for 9 stakeholders each week', isCurrentRole: true },
  { text: 'Delivered dashboards; translate requirements into specs', isCurrentRole: true },
  { text: 'Cut resolution time 35% across 4 teams', isCurrentRole: false },
  { text: 'Improved turnaround 35% for claims', isCurrentRole: false },
  { text: 'Supported 12+ users and more than 20 reports', isCurrentRole: false },
  { text: 'Wrote requirements for costcontainment review', isCurrentRole: false },
  { text: 'Documented workflows for healthcare payer teams', isCurrentRole: false },
  { text: 'Ran UAT cycles with business users', isCurrentRole: false },
]
const a = auditChecklist(bullets, {
  summary: 'Analyst with $1.5M+ impact using SQL. Six years in payer data.',
  wallSkills: ['SQL', 'HEDIS', 'Star Ratings'],
})
ok('density counted', a.density.withNumber === 4 && a.density.total === 8)
ok('tense mix flagged', a.tenseFlagged.length >= 1)
ok('semicolon shape counted', a.shapes['result-semicolon-duties'] === 1)
ok('percent total', a.percentTotal === 2)
ok('percent scoped one of two', a.percentScoped === 1)
ok('repeated 35%', a.repeatedPercents.length === 1 && a.repeatedPercents[0].value === '35%')
ok('plus-form both forms', a.plusForm === 2)
ok('joined word flagged, healthcare not',
  a.joinedWords.includes('costcontainment') && !a.joinedWords.includes('healthcare'))
ok('summary number mismatch', a.summaryNumbersNotInBullets.length >= 1)
ok('wall-only counted', a.wallOnlyCount === 2)
const empty = auditChecklist([])
ok('empty safe, percent not exercised', empty.percentScopeExercised === false)
ok('no tags => input checks not exercised, not fake pass',
  a.nothingLost.exercised === false && a.traceable.exercised === false
  && a.inventedEvents.exercised === false)

// v2: Claude checks 23-36 + fix list, SAMPLE fictional data.
const v2 = auditChecklist([
  { bulletId: 'b1', section: 'experience', company: 'Acme', dates: 'Jan 2024 - Present',
    isCurrentRole: true, original: 'Built SQL reports for 9 stakeholders',
    rewritten: 'Build SQL reports for 9 stakeholders, saving 6 hours per month',
    addedMetrics: ['6 hours saved per month'] },
  { bulletId: 'b2', section: 'experience', company: 'Acme', dates: 'Jan 2024 - Present',
    isCurrentRole: true, original: 'Handled EDI 837 claims and ICD-10 codes 24/7',
    rewritten: 'Handle EDI 837 claims and ICD-10 codes 24/7', addedMetrics: [] },
  { bulletId: 'b3', section: 'experience', company: 'OldCo', dates: 'Jan 2015 - Dec 2016',
    isCurrentRole: false, original: 'Wrote queries in Javascript',
    rewritten: 'Wrote LangChain queries in Javascript, cutting time by X%',
    addedMetrics: ['35%'] },
], {
  summary: 'Analyst with 9 years of experience. ' + 'word '.repeat(55),
  wallSkills: ['SQL', 'UAT'],
  source: {
    bullets: ['Built SQL reports for 9 stakeholders', 'Trained 3 new analysts'],
    roles: ['Acme'], skills: ['SQL', 'Python'], projects: [], certifications: [],
  },
  prepEntries: [{ bulletId: 'b1', metric: '6 hours saved per month',
    metricBasis: 'from 10 hours to 4 hours baseline' }],
  roles: [
    { title: 'Analyst', company: 'Acme', dates: 'Jan 2024 - Present' },
    { title: 'Analyst', company: 'OldCo', dates: 'Jan 2015 - Dec 2016' },
  ],
})
ok('coded names not numbers', v2.density.withNumber === 1)
ok('23 nothing lost catches missing bullet/skill',
  v2.nothingLost.exercised && v2.nothingLost.matchedBullets === 1
  && v2.nothingLost.missingSkills === 1 && v2.nothingLost.pass === false)
ok('24 original number kept', v2.factsUnchanged.originalNumbersChanged === 0)
ok('25 traceable catches prep gap', v2.traceable.addedWithoutPrep === 1)
ok('27 old-role added flagged', v2.metricRules.oldRoleAdded === 1
  && v2.metricRules.pass === false)
ok('29 claimed years exceed computed', v2.experienceYears.status === 'fail')
ok('30 tool timeline LangChain 2016', v2.toolTimeline.flags === 1)
ok('32 leftover X%', v2.leftovers === 1)
ok('34 acronym UAT unpaired', v2.acronymFlags.includes('UAT'))
ok('36 casing Javascript', v2.casingFlags.includes('Javascript'))
ok('summary years exempt from mismatch',
  !v2.summaryNumbersNotInBullets.some((n) => n.includes('9')))

// gatefix 39-50: Claude fresh-chat defects, SAMPLE fictional data.
const g = auditChecklist([
  { text: 'Followed HIPAA practices and employ extraction scripts in R', isCurrentRole: false, company: 'OldCo', dates: 'Jan 2020 - Dec 2021' },
  { text: 'Refine dashboard tracking, contributing to a 15% improvement', isCurrentRole: false, company: 'OldCo', dates: 'Jan 2020 - Dec 2021' },
  { text: 'Develop dashboards to monitor KPIs, PMPM and HEDIS, giving a weekly view of 18 KPIs across PMPM and HEDIS measures', isCurrentRole: true, company: 'NowCo', dates: 'Jan 2024 - Present' },
  { text: 'Streamline review by reading lengthy issue histories, reducing turnaround on lengthy issue histories', isCurrentRole: true, company: 'NowCo', dates: 'Jan 2024 - Present' },
  { text: 'Cut manual effort by about half and roughly halve run times', isCurrentRole: false, company: 'OldCo', dates: 'Jan 2020 - Dec 2021' },
  { text: 'Built a RAG pipeline with FAISS embeddings, so rework dropped', isCurrentRole: false, company: 'OldCo', dates: 'Jan 2020 - Dec 2021' },
  { text: 'Remediate WCAG 2.1 AA and Section 508 gaps across 50+ pages', isCurrentRole: true, company: 'NowCo', dates: 'Jan 2024 - Present' },
], {
  summary: 'Analyst with 6 years of experience building dashboards for payer teams across claims, eligibility and quality reporting. Followed HIPAA practices and employ extraction scripts in R. Currently.',
  headline: 'Analyst | SQL | Java',
  wallSkills: ['SQL', 'Java'],
  skillsLines: [
    { category: 'BI & Reporting', names: ['Power BI (DAX, Power Query)', 'Tableau', 'Power Query'] },
    { category: 'Skills', names: ['SQL', 'Power BI'] },
    { category: 'Tools & Technologies', names: ['DAX'] },
  ],
  education: [{ degree: 'B.Tech', dates: 'Jun 2019 - May 2023' }],
  roles: [{ title: 'Analyst', company: 'OldCo', dates: 'May 2022 - Jul 2023' }],
})
ok('39 mid-bullet tense employ/refine', g.midBulletTense.flags === 2)
ok('40 repeated term KPI/PMPM/HEDIS + lengthy phrase', g.repeatedTermInBullet.flags === 2)
ok('41 summary stray Currently', g.summaryStray.flags === 1)
ok('42 summary repeats first bullet', g.summaryRepeatFirstBullet.flags >= 1)
ok('44 skills dup + orphan lines', g.skillsDuplicates.flags >= 3)
ok('45 word unsure forms counted', g.unsureForm === 2)
ok('46 education-job overlap warn', g.educationJobOverlap.flags === 1
  && g.educationJobOverlap.status === 'warn')
ok('48 vague tail', g.vagueTails.flags === 1)
ok('49 headline Java wall-only warn', g.headlineThin.flags === 2)
ok('50 FAISS embeddings wrong phrase', g.technicalPhrase.flags === 1)
ok('version numbers not density metrics',
  auditChecklist([{ text: 'Remediate WCAG 2.1 AA and Section 508 gaps with OAuth 2.0', isCurrentRole: true }])
    .density.withNumber === 0)
const dump = auditChecklist([], { summary: 'Analyst. Current scope includes PMPM, HEDIS and HIPAA.' })
ok('43 summary keyword dump', dump.summaryKeywordDump.flags === 1)
const pdfGate = auditExportedPdfText([
  'Sample Person', 'Analyst | SQL', 'a@b.com | linkedin.com/in/sample', '',
  'PROFESSIONAL SUMMARY', 'Analyst with 3 years of experience in payer reporting and dashboard work for claims teams. Currently.', '',
  'WORK EXPERIENCE', 'Analyst — OldCo', 'Jan 2020 - Dec 2021',
  '•   Followed HIPAA practices and employ extraction scripts in R.', '',
  'TECHNICAL SKILLS', 'Data: SQL, Python', '',
  'EDUCATION', 'B.Tech — Sample University', 'Jun 2015 - May 2019',
].join('\n'), { addedCount: 0 })
ok('final-PDF gate blocks stray + mid-tense',
  pdfGate.gate.pass === false
  && pdfGate.gate.fails.some((f) => f.check.includes('41'))
  && pdfGate.gate.fails.some((f) => f.check.includes('39')))


// gatefix2 51-63: round-2 Claude defects, SAMPLE fictional data.
const g2 = auditChecklist([
  { text: 'Design React proof-of-concepts for a proposed CMS', isCurrentRole: true, company: 'Bank', dates: 'Jan 2025 - Present' },
  { text: 'Optimize React applications with lazy loading, code splitting, and reusable components, cutting page load times by 1.8 seconds across enterprise applications', isCurrentRole: true, company: 'Bank', dates: 'Jan 2025 - Present' },
  { text: 'Implemented lazy loading, code splitting, and reusable Angular components, reducing initial page-load times by 2.5 seconds', isCurrentRole: false, company: 'OldCo', dates: 'Jan 2019 - Dec 2021' },
  { text: 'Automated reporting jobs with Python, covering 18 recurring jobs each month, removing jQuery-dependent plugins', isCurrentRole: false, company: 'OldCo', dates: 'Jan 2019 - Dec 2021' },
  { text: 'Develop dashboards across teams across regions across products across channels across markets across segments across units', isCurrentRole: true, company: 'Bank', dates: 'Jan 2025 - Present' },
  { text: 'Validated data with approximately 95% accuracy and cut reporting efficiency by 15% across dashboards', isCurrentRole: false, company: 'WeakCo', dates: 'Jan 2024 - Dec 2024' },
  { text: 'Prepared reports for hospital teams', isCurrentRole: false, company: 'WeakCo', dates: 'Jan 2024 - Dec 2024' },
  { text: 'Documented reporting logic for hospital teams', isCurrentRole: false, company: 'WeakCo', dates: 'Jan 2024 - Dec 2024' },
  { text: 'Followed privacy practices in extraction work', isCurrentRole: false, company: 'WeakCo', dates: 'Jan 2024 - Dec 2024' },
  { text: 'Gathered requirements from hospital stakeholders', isCurrentRole: false, company: 'WeakCo', dates: 'Jan 2024 - Dec 2024' },
  { text: 'Maintained data dictionaries for reporting teams', isCurrentRole: false, company: 'WeakCo', dates: 'Jan 2024 - Dec 2024' },
  { text: 'Built PySpark models, freeing analyst time each week', isCurrentRole: true, company: 'Bank', dates: 'Jan 2025 - Present' },
  { text: 'Led Salesforce UAT across three Agile sprints', isCurrentRole: false, company: 'OldCo', dates: 'Jan 2019 - Dec 2021' },
], {
  summary: 'Analyst building dashboards for claims teams with SQL and Python reporting. Known for dashboard reporting with SQL and Python for claims. Uses DRG coding.',
  wallSkills: ['SQL', 'Python'],
  skillsLines: [
    { category: 'AI (Project)', names: ['RAG', 'Agile', 'DAX'] },
    { category: 'Data', names: ['SQL', 'Python'] },
  ],
  roles: [{ title: 'Analyst', company: 'Bank', dates: 'Jan 2025 - Present' }],
})
ok('51 near-copy lazy loading across roles', g2.nearCopyBullets.flags >= 1)
ok('52 POC placement React metric', g2.suggestedPlacement.flags >= 1)
ok('53 summary repeat + DRG unbacked', g2.summarySentenceRepeat.flags >= 2)
ok('54 hyphen-loss jQuerydependent/jQuery- dependent',
  auditChecklist([{ text: 'Removing jQuerydependent plugins', isCurrentRole: true }]).hyphenLoss.flags === 1
  && auditChecklist([{ text: 'Removing jQuery- dependent plugins', isCurrentRole: true }]).hyphenLoss.flags === 1)
ok('55 circular jobs wording', g2.circularWording.flags === 1)
ok('56 across frequency >6', g2.templateFrequency.flags === 1)
ok('57 per-role floor WeakCo', g2.perRoleFloor.flags >= 1)
ok('58 PySpark bullet not in wall', g2.reverseWall.detail.includes('PySpark'))
ok('59 Agile/DAX stray in AI line', g2.strayCategorySkill.flags === 2)
ok('60 vague ending freeing analyst time', g2.vagueResultEnding.flags >= 1)
ok('61 word number three sprints density',
  auditChecklist([{ text: 'Led UAT across three Agile sprints', isCurrentRole: false }]).density.withNumber === 1)
ok('62 weak accuracy approximately 95%', g2.weakAccuracy.flags === 1)
ok('63 efficiency percent measured thing', g2.percentScopeWording.flags >= 1)

// round3 64-67: old-layout Claude reviews, SAMPLE fictional data.
const g3 = auditChecklist([
  { text: 'Translate Medicaid and Medicare needs into specs for claims changes', isCurrentRole: true, company: 'Health Care Service Corporation (HCSC)', dates: 'Sep 2025 - Present' },
  { text: 'Mapped prior authorization handoffs and shortened cycle time by 41%', isCurrentRole: false, company: 'Optum India', dates: 'May 2019 - Aug 2022' },
  { text: 'Forecast demand for 1,500+ SKUs in Python, improving accuracy by 22%', isCurrentRole: true, company: 'PwC', dates: 'Aug 2025 - Present' },
], {
  summary: 'Healthcare Business Analyst with 6 years of BA experience, including work at HCSC and Optum across Medicaid and Medicare claims processing.',
  wallSkills: ['Advanced Excel', 'Excel', 'Oracle SQL', 'SQL'],
  roles: [
    { title: 'Consultant', company: 'Health Care Service Corporation (HCSC)', dates: 'Sep 2025 - Present' },
    { title: 'Business Analyst', company: 'Optum India', dates: 'May 2019 - Aug 2022' },
    { title: 'Business Analyst', company: 'MetLife', dates: 'Feb 2024 - Sep 2025' },
  ],
  certifications: ['The Complete SQL Bootcamp', 'Google Data Analytics Professional Certificate 2024'],
})
ok('64 Optum Medicaid/Medicare misalignment + lead result missing',
  g3.summaryAlignment.flags === 3 && g3.summaryAlignment.leadHasResult === false)
ok('65 Excel duplicate expansion, Oracle SQL kept',
  g3.duplicateSkillExpansion.flags === 1
  && g3.duplicateSkillExpansion.detail[0].duplicate === 'Excel')
ok('66 years present within claimable', g3.summaryYears.flags === 0
  && g3.summaryYears.claimedYears === 6)
ok('66 years missing flagged',
  auditChecklist([], { summary: 'Data Analyst in supply-chain analytics at PwC.',
    roles: [{ title: 'Data Analyst', company: 'PwC', dates: 'Aug 2025 - Present' }] })
    .summaryYears.flags === 1)
ok('67 certification issuer/year warn, complete cert pass',
  g3.certificationCompleteness.flags === 1
  && g3.certificationCompleteness.status === 'warn')
ok('64 lead result present passes alignment lead',
  auditChecklist([
    { text: 'Cut latency by 40% for patient record views', isCurrentRole: false, company: 'Abbott', dates: 'Feb 2023 - Feb 2025' },
  ], { summary: 'Senior developer with 6 years in banking and healthcare who cut patient-record retrieval latency by 40% and remediates accessibility across 50+ pages.',
    roles: [{ title: 'Developer', company: 'Abbott', dates: 'Feb 2023 - Feb 2025' }] })
    .summaryAlignment.leadHasResult === true)

console.log(`verify_checklist_26dec: ${pass} passed`)
