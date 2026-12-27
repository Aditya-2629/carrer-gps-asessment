/**
 * Upload-parsing verification (deterministic fallback path, SAMPLE data).
 * Run: node backend/tests/verify_upload_parsing.js
 *
 * Shapes replicate the four real resumes checked 22 Dec 2026 (names/contact
 * replaced with SAMPLE data; no candidate PII in this file):
 *  1. institution+date line, degree+city line, no cert section, links footer
 *  2. master+bachelor, cert glued to links footer, role+location, skill wraps
 *  3. HTML entities (&amp;) everywhere, one-line degrees, bullet skills
 *  4. headline, project mentioning a degree, category-prefixed skills
 *  5. AI-parser structured shape (fragments, prefixes, glued fields)
 *  6. canonical -> resumeJson map (certs/headline/graduation year survive)
 *
 * The live AI parser (OpenRouter) is NOT exercised here: no token is spent.
 * Case 5 feeds an AI-shaped structured object through the same cleaning.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { ResumeNormalizer } from '../agents/resume/resumeAgent.normalizer.js'

// mapCanonicalResumeToResumeJson lives in the controller, whose imports
// (mongoose etc.) are not installed in this partial snapshot. Extract the
// real function source (+ its decodeHtmlEntities helper) and evaluate it
// with a stub timeline analyzer, so the shipped code itself is asserted.
const ctrl = fs.readFileSync(new URL('../controllers/assessmentController.js', import.meta.url), 'utf8')
const sliceFn = (startMarker, endMarker) => {
  const a = ctrl.indexOf(startMarker)
  const b = ctrl.indexOf(endMarker, a)
  assert.ok(a >= 0 && b > a, `controller slice ${startMarker}`)
  return ctrl.slice(a, b).replace(/^export /, '')
}
const mapSrc = sliceFn('export function decodeHtmlEntities', '\nexport function mapCanonicalResumeToResumeJson') +
  sliceFn('export function mapCanonicalResumeToResumeJson', '\nconst saveAnswersSeen')
const mapCanonicalResumeToResumeJson = new Function(
  'analyzeTimeline', `${mapSrc}\nreturn mapCanonicalResumeToResumeJson`,
)(() => null)

let passed = 0
let failed = 0
function check(name, fn) {
  try {
    fn()
    passed += 1
    console.log(`  PASS ${name}`)
  } catch (err) {
    failed += 1
    console.log(`  FAIL ${name}: ${err.message}`)
  }
}
const norm = (rawText, extra = {}) => ResumeNormalizer.normalize({ rawText, ...extra }, '')
const skillNames = (c) => (c.skills || []).map((s) => s.name)
const noPollution = (c) => {
  const blob = JSON.stringify({ e: c.education, cert: c.certifications, s: c.skills, p: c.projects })
  assert.ok(!blob.includes('Extracted Document Links'), 'extracted-links footer leaked')
  assert.ok(!blob.includes('&amp;'), '&amp; entity leaked')
}

console.log('== 1. institution/date + degree/city lines, no cert section ==')
const c1 = norm(`SAMPLE CANDIDATE ONE
SENIOR FULL STACK SOFTWARE DEVELOPER - REACT / NODE.JS
Chicago, IL | (555) 010-1234 | sample.one@example.com | linkedin.com/in/sample-one
PROFESSIONAL SUMMARY
Senior full stack developer with 6+ years of experience building web applications.
WORK EXPERIENCE
Senior Full Stack Software Developer April 2025 - Present
SampleCorp
• Built React applications used by banking customers across web channels.
TECHNICAL SKILLS
Frontend: React.js, Angular (7/10/12), TypeScript, Bootstrap 4.x/5.x (migration experience)
AI Tools: LangChain, Prompt Engineering, Microsoft Copilot
EDUCATION
University of Central Sample January 2022 - May 2023
M.S., Computer Science Sampletown, MO
Sample Institute of Technology September 2014 - April 2018
Bachelor's, Electrical Engineering Samplepur, India
[Extracted Document Links: https://linkedin.com/in/sample-one]`)
check('1a education count 2, no fake footer entry', () => assert.equal(c1.education.length, 2))
check('1b degree has no city, institution has no date', () => {
  assert.equal(c1.education[0].degree, 'M.S., Computer Science')
  assert.equal(c1.education[0].institution, 'University of Central Sample')
  assert.equal(c1.education[1].degree, "Bachelor's, Electrical Engineering")
  assert.ok(!/\d{4}|January|September/.test(c1.education[1].institution))
})
check('1c graduation year, not start year', () => {
  assert.equal(c1.education[0].year, '2023')
  assert.equal(c1.education[1].year, '2018')
  assert.match(c1.education[0].dates, /2022.*2023/)
})
check('1d no invented certifications', () => assert.equal(c1.certifications.length, 0))
check('1e parenthesis skill stays whole', () => {
  assert.ok(skillNames(c1).includes('Angular (7/10/12)'))
  assert.ok(!skillNames(c1).some((s) => ['Angular (7', '10', '12)'].includes(s)))
})
check('1f contact + headline survive, no pollution', () => {
  assert.ok(c1.candidate.contact.email && c1.candidate.contact.phone && c1.candidate.contact.linkedin)
  assert.match(c1.candidate.headline, /Senior Full Stack/)
  noPollution(c1)
})

console.log('== 2. master+bachelor, cert footer glue, role location, skill wraps ==')
const c2 = norm(`SAMPLE CANDIDATE TWO
HEALTHCARE DATA ANALYST | SQL | PYTHON | POWER BI
Dallas, TX | +1 5550101234 | sample.two@example.com | LinkedIn
Professional Summary
Healthcare Data Analyst with experience delivering analytics for health insurance.
Technical Skills
Programming & Querying: SQL, Python, Data Extraction, Data
Transformation, Data Mining
Business Intelligence: Power BI, Dashboard Development, Self-Service
Dashboards, KPI Reporting
PROFESSIONAL EXPERIENCE
SAMPLEHEALTH GROUP June 2025 - Present
HEALTHCARE DATA ANALYST United States
• Analyze healthcare and medical claims data using SQL and Excel for reporting.
• Develop Power BI dashboards that monitor KPIs and quality measures.
SAMPLE CLINIC January 2023 - May 2025
HEALTHCARE DATA ANALYST India
• Built recurring reports for clinical operations and stakeholder reviews.
EDUCATION
Grand Sample State University, Sampletown, MI August 2022 - April 2024
MASTER OF SCIENCE, HEALTH & BIOINFORMATICS Sampletown, MI
Sample Foundation for Science, Technology & Research, India June 2018 - June 2022
BACHELOR OF TECHNOLOGY, BIOINFORMATICS India
Certifications
• Snowflake Badges: Data Warehousing, Data Lake
• Snowflake Badge - Data Lake
[Extracted Document Links: https://www.linkedin.com/in/sample-two/]`)
check('2a both degrees kept, correctly paired', () => {
  assert.equal(c2.education.length, 2)
  assert.match(c2.education[0].degree, /MASTER OF SCIENCE, HEALTH & BIOINFORMATICS$/)
  assert.equal(c2.education[0].institution, 'Grand Sample State University')
  assert.equal(c2.education[0].year, '2024')
  assert.equal(c2.education[1].degree, 'BACHELOR OF TECHNOLOGY, BIOINFORMATICS')
  assert.match(c2.education[1].institution, /Sample Foundation for Science, Technology & Research/)
  assert.equal(c2.education[1].year, '2022')
})
check('2b cert names clean of links footer', () => {
  assert.equal(c2.certifications.length, 2)
  assert.equal(c2.certifications[1].name, 'Snowflake Badge - Data Lake')
})
check('2c role + target_role have no location', () => {
  for (const e of c2.experiences) assert.ok(!/United States|India/.test(e.role), e.role)
  assert.equal(c2.candidate.targetRole, 'Healthcare Data Analyst')
})
check('2d wrapped skills rejoined', () => {
  assert.ok(skillNames(c2).includes('Data Transformation'))
  assert.ok(skillNames(c2).includes('Self-Service Dashboards'))
  assert.ok(!skillNames(c2).includes('Data') || skillNames(c2).includes('Data Transformation'))
})
check('2e no pollution', () => noPollution(c2))

console.log('== 3. HTML entities, one-line degrees, bullet skills ==')
const c3 = norm(`SAMPLE CANDIDATE THREE
DATA ANALYST | SUPPLY CHAIN &amp; MANUFACTURING ANALYTICS | SQL | PYTHON
Oswego, IL, USA | +1 555-010-1234 | sample.three@example.com | linkedin.com/in/sample-three
## PROFESSIONAL SUMMARY
Data Analyst with 3+ years of experience in supply chain and enterprise reporting.
## TECHNICAL SKILLS
Domain &amp; Data Quality: Supply Chain Analytics • Demand Planning • Data Quality
Programming &amp; Databases: Python (Pandas, NumPy, SciPy, Statsmodels, Scikit-learn) • SQL (CTEs, Window Functions, Query Optimization) • PostgreSQL
BI &amp; Reporting: Power BI (DAX, Power Query) • Tableau • Advanced Excel (Pivot Tables, XLOOKUP, Power Query)
## PROFESSIONAL EXPERIENCE
SampleCo | Data Analyst Aug 2025 - Present | USA
• Develop demand forecasting models for 1,500+ SKUs using regression in Python.
## PROJECTS
RAG-Based Clinical Notes Q&amp;A | Python • LLM API • RAG
• Built a retrieval pipeline over clinical notes with FAISS embeddings.
## EDUCATION
MS, Business Analytics, University of Illinois Sample | Aug 2023 - May 2025
B.Tech, Computer Science, IIIT Sampletown | Jun 2019 - May 2023
## CERTIFICATIONS
Google Data Analytics Professional Certificate`)
check('3a two degrees, correct pairing + graduation years', () => {
  assert.equal(c3.education.length, 2)
  assert.deepEqual(c3.education.map((e) => [e.degree, e.institution, e.year]), [
    ['MS, Business Analytics', 'University of Illinois Sample', '2025'],
    ['B.Tech, Computer Science', 'IIIT Sampletown', '2023'],
  ])
})
check('3b entities decoded in headline/skills/project', () => {
  assert.ok(!c3.candidate.headline.includes('&amp;'))
  assert.match(c3.candidate.headline, /Supply Chain & Manufacturing/)
  assert.ok(skillNames(c3).includes('Supply Chain Analytics'))
  assert.ok(!skillNames(c3).some((s) => s.includes('&amp') || s.includes(':')))
  assert.match(c3.projects[0].title, /Q&A/)
})
check('3c category prefix stripped, paren skills whole', () => {
  assert.ok(!skillNames(c3).some((s) => /^(Domain|Programming|BI)\b.*:/.test(s)))
  assert.ok(skillNames(c3).includes('SQL (CTEs, Window Functions, Query Optimization)'))
})
check('3d cert kept clean', () => {
  assert.deepEqual(c3.certifications.map((x) => x.name), ['Google Data Analytics Professional Certificate'])
  noPollution(c3)
})

console.log('== 4. headline, degree-mentioning project, category skills ==')
const c4 = norm(`Sample Candidate Four
Healthcare Business Analyst | Healthcare Payer | Medicaid & Medicare | Claims & UAT
Chicago, IL (Open to relocate) | +1 (555) 010-1234 | sample.four@example.com | linkedin.com/in/sample-four
SUMMARY
Healthcare Business Analyst with 6 years of experience across payer environments.
EXPERIENCE
Analytics and Reporting Consultant | Sample Health Corporation, IL, USA Sep 2025 - Present
• Led requirements gathering for claims adjudication enhancements with stakeholders.
PROJECTS
Insurance Claims Fraud & Loss Ratio Analysis, M.S. Business Analytics | Python, SQL, Tableau
• Flagged suspicious claims by training a classification model on claim records.
• Developed pricing recommendations supported by Tableau analysis by segment.
SKILLS
• Business Analysis: Requirements gathering, stakeholder management, BRD, FRD
• Process & Delivery: As-Is/To-Be process mapping, workflow analysis, SDLC, Agile
• Data & Reporting: SQL (Oracle, MySQL, joins, CTEs, window functions), Python (Pandas, NumPy, scikit-learn), Tableau
EDUCATION
Master's in Business Analytics | Sample University, Detroit Education Center - Allen Park, MI, USA Dec 2022 - Aug 2024
Bachelor's in Mathematics | Samplekurukshetra University, Sampletown, Haryana, India Jul 2016 - May 2019
CERTIFICATIONS & TRAINING
• The Complete SQL Bootcamp: Go from Zero to Hero
• Data Visualization: Storytelling Techniques
[Extracted Document Links: https://www.linkedin.com/in/sample-four]`)
check('4a education exactly 2 (project bullets are not education)', () => {
  assert.equal(c4.education.length, 2)
  assert.equal(c4.education[0].year, '2024')
  assert.equal(c4.education[1].year, '2019')
  assert.ok(!JSON.stringify(c4.education).includes('University",') || c4.education.every((e) => e.institution !== 'University'))
})
check('4b degree-mentioning project stays a project', () => {
  assert.ok(c4.projects.some((p) => /Insurance Claims Fraud/.test(p.title) && p.bullets.length === 2))
})
check('4c category prefix stripped from skills', () => {
  assert.ok(skillNames(c4).includes('Requirements gathering'))
  assert.ok(!skillNames(c4).some((s) => /^(Business Analysis|Process & Delivery|Data & Reporting):/.test(s)))
})
check('4d cert clean + headline present', () => {
  assert.equal(c4.certifications.length, 2)
  assert.equal(c4.certifications[1].name, 'Data Visualization: Storytelling Techniques')
  assert.match(c4.candidate.headline, /Healthcare Business Analyst/)
  noPollution(c4)
})

console.log('== 5. AI-parser structured shape gets same cleaning ==')
const c5 = norm(`Sample Candidate Five
Data Analyst | SQL | Python
sample.five@example.com | Chicago, IL
SUMMARY
Data Analyst with four years of reporting experience.`, {
  candidate: { name: 'Sample Candidate Five', headline: 'Data Analyst | Supply Chain &amp; Analytics' },
  experiences: [{
    role: 'HEALTHCARE DATA ANALYST United States/India', company: 'SampleHealth',
    startDate: 'Jun 2025', endDate: 'Present',
    bullets: ['Built dashboards &amp; reports for claims operations teams.'],
  }],
  skills: ['Angular (7', '10', '12)', 'Domain &amp; Data Quality: Supply Chain Analytics',
    'Business Analysis: Requirements gathering', 'Python (Pandas, NumPy)'],
  education: [
    { degree: 'M.S., Computer Science Sampletown, MO', institution: 'University of Central Sample January 2022', dates: 'January 2022 - May 2023' },
    { degree: 'B.Tech, Computer Science', institution: 'IIIT Sampletown', dates: 'Jun 2019 - May 2023' },
  ],
  certifications: ['Snowflake Badge - Data Lake [Extracted Document Links: https://linkedin.com/in/sample-five]'],
  projects: [{ title: 'Clinical Notes Q&amp;A', bullets: ['Built retrieval pipeline.'] }],
})
check('5a structured skill fragments/prefix/entity cleaned', () => {
  assert.ok(skillNames(c5).some((s) => /^Angular \(7, 10, 12\)$/.test(s)), skillNames(c5).join('|'))
  assert.ok(skillNames(c5).includes('Supply Chain Analytics'))
  assert.ok(skillNames(c5).includes('Requirements gathering'))
  assert.ok(!skillNames(c5).some((s) => s.includes('&amp') || s.includes(':')))
})
check('5b structured education cleaned + graduation year', () => {
  assert.equal(c5.education.length, 2)
  assert.ok(!/Sampletown, MO|January/.test(`${c5.education[0].degree} ${c5.education[0].institution}`))
  assert.equal(c5.education[0].year, '2023')
  assert.equal(c5.education[1].year, '2023')
})
check('5c structured role/cert/project/headline cleaned', () => {
  assert.ok(!/United States|India/.test(c5.experiences[0].role))
  assert.equal(c5.certifications[0].name, 'Snowflake Badge - Data Lake')
  assert.match(c5.projects[0].title, /Q&A/)
  assert.ok(!c5.candidate.headline.includes('&amp;'))
})

console.log('== 6. canonical -> resumeJson map survival ==')
for (const [label, c] of [['c2', c2], ['c3', c3], ['c4', c4], ['c5', c5]]) {
  check(`6-${label} certs + headline + education survive map`, () => {
    const j = mapCanonicalResumeToResumeJson(c)
    assert.deepEqual(j.certifications, c.certifications.map((x) => x.name))
    assert.ok(j.headline && j.headline.length > 3, 'headline dropped in map')
    assert.equal(j.education.length, c.education.length)
    assert.ok(!JSON.stringify(j.education).includes('Extracted'))
    assert.ok(!/United States|India$/.test(j.target_role), j.target_role)
  })
}
check('6-map graduation year in education string', () => {
  const j = mapCanonicalResumeToResumeJson(c4)
  assert.match(j.education[0], /2024$/)
  assert.match(j.education[1], /2019$/)
})

console.log(`\nverify_upload_parsing: ${passed}/${passed + failed} PASS`)
if (failed) process.exit(1)
