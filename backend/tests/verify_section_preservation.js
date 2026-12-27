/**
 * Section-preservation regression test (deterministic, no LLM).
 * Run: node backend/tests/verify_section_preservation.js
 * Covers audit 2026-12-22: certificates stolen by education, heading
 * variants, achievements/languages/links pollution, hyphen bullets.
 */
import assert from 'node:assert/strict'
import { ResumeNormalizer } from '../agents/resume/resumeAgent.normalizer.js'
import { analyzeSections } from '../agents/resume/signals/sectionAnalyzer.js'

const SAMPLE = `Priya Sharma
Data Analyst
priya.sharma@example.com | +1 312-555-0147 | Chicago, IL
linkedin.com/in/priyasharma-sample | github.com/priyasharma-sample

PROFESSIONAL SUMMARY
Data Analyst with 4 years of experience in SQL reporting and Excel dashboards.

TECHNICAL SKILLS
SQL, Excel, Python, Reporting, Data Cleaning

WORK EXPERIENCE
Data Analyst
RetailMetrics Inc, Chicago, IL
Jan 2022 - Present
- Built weekly SQL reports for store managers covering sales and inventory.
- Cleaned Excel trackers and reduced manual reporting effort.

PROJECTS
Sales Tracker Dashboard | github.com/priyasharma-sample/sales-tracker
- Built an Excel dashboard tracking weekly sales by region.

EDUCATION
M.S., Business Analytics
University of Illinois Chicago, Chicago, IL
2020

CERTIFICATIONS
Google Data Analytics Professional Certificate
Quantum Computing Fundamentals Certificate - Qubit Institute
Advanced Excel Certificate - LearnHub University

ACHIEVEMENTS
Won Best Analyst Award 2024 at RetailMetrics internal hackathon

LANGUAGES
English (Fluent), Hindi (Native), Gujarati (Native)

LINKS
Portfolio: priyasharma.example.com
Kaggle: kaggle.com/priyasharma-sample
`

const canonical = ResumeNormalizer.normalize({ rawText: SAMPLE })

// Hyphen bullets parse as experience bullets (was 0 before the fix)
assert.equal(canonical.experience[0].bullets.length, 2, 'hyphen experience bullets')
assert.match(canonical.experience[0].company, /RetailMetrics/)

// All 3 certificates survive, including obscure / University-issuer ones
const certNames = canonical.certifications.map((c) => c.name).join(' | ')
assert.match(certNames, /Google Data Analytics/)
assert.match(certNames, /Quantum Computing Fundamentals Certificate/)
assert.match(certNames, /Advanced Excel Certificate/)
assert.equal(canonical.education.length, 1, 'certificates must not pollute education')

// Achievements / languages / links preserved, not filed as certifications
assert.equal(canonical.achievements.length, 1)
assert.match(canonical.achievements[0].text, /Best Analyst Award/)
assert.equal(canonical.languages.length, 1)
assert.match(canonical.languages[0].text, /Gujarati/)
// 2 section links + header LinkedIn/GitHub carried into canonical links
assert.equal(canonical.links.length, 4)
assert.equal(canonical.links[0].label, 'Portfolio')
assert.match(canonical.links[1].url, /kaggle\.com/)
assert.match(canonical.links.map((l) => l.url).join(' '), /linkedin\.com/)
assert.match(canonical.links.map((l) => l.url).join(' '), /github\.com/)
assert.doesNotMatch(certNames, /Best Analyst|Gujarati|Kaggle/)

// Project link preserved
assert.match(canonical.projects[0].link || '', /github\.com/)

// Section analyzer sees the new sections
const analysis = analyzeSections(canonical)
assert.equal(analysis.achievements.items, 1)
assert.equal(analysis.languages.items, 1)
assert.equal(analysis.links.items, 4)
assert.equal(analysis.certifications.items, 3)

// Heading variants route the cert line into certifications
for (const heading of ['Professional Certificates', 'Certificates & Courses', 'Certifications & Achievements']) {
  const text = [
    'Priya Sharma', 'Data Analyst', 'priya@example.com | Chicago, IL', '',
    'WORK EXPERIENCE', 'Data Analyst', 'RetailMetrics Inc, Chicago, IL', 'Jan 2022 - Present',
    '- Built weekly SQL reports for store managers.', '',
    heading,
    'Quantum Computing Fundamentals Certificate - Qubit Institute',
  ].join('\n')
  const c = ResumeNormalizer.normalize({ rawText: text })
  assert.ok(
    c.certifications.some((cert) => /Quantum Computing/.test(cert.name)),
    `${heading}: obscure certificate must land in certifications, got ${JSON.stringify(c.certifications)}`
  )
}

// Preservation gate flags a lost section, silent when intact
assert.deepEqual(
  ResumeNormalizer.checkSectionPreservation(
    ResumeNormalizer.segmentSections(SAMPLE.split('\n').map((l) => l.trim()).filter(Boolean)),
    canonical
  ),
  []
)
const warnings = ResumeNormalizer.checkSectionPreservation(
  { achievements: ['Won an award'], certifications: [], experience: [], projects: [], education: [], skills: [], languages: [], links: [] },
  { achievements: [], certifications: [], experience: [], projects: [], education: [], skills: [], languages: [], links: [] }
)
assert.equal(warnings.length, 1)
assert.equal(warnings[0].section, 'achievements')

console.log('verify_section_preservation: ALL PASS')
