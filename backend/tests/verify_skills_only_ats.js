// Skills-only ATS tod-phod — staging-safe (24 Dec 2026).
// Pehle yeh suite ek hardcoded Windows DOCX path
// (C:\Users\hp\Downloads\...) + mammoth par mari hui thi staging mein.
// Ab default = labelled SYNTHETIC fixture (sample data, kisi asal
// candidate ka resume nahi) jo wahi shape prove karta hai: bullet-proven
// skills flag NAHI hoti, sirf wall-only standalone tools flag hote hain.
// Asal DOCX check karna ho to SKILLS_ONLY_DOCX=/path/to.docx set karo
// (mammoth ke liye backend/ mein npm install chahiye hoga).
// Run: node --import ./tests/staging-register.mjs tests/verify_skills_only_ats.js
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { normalize } from '../agents/resume/resumeAgent.normalizer.js'
import { computeKeywordAlignment } from '../utils/keywordAlignment.js'

const SYNTHETIC_RESUME_TEXT = `Sample Analyst
AI Data Analyst
Austin, TX | sample@example.com

SUMMARY
AI Data Analyst building retrieval systems and stakeholder reporting.

TECHNICAL SKILLS
Retrieval-Augmented Generation, Large Language Models (LLMs), Cross-Functional Collaboration, Stakeholder Communication, Pandas, NumPy, Text Processing, AWS, Apache Spark, PostgreSQL, MySQL, Python, SQL

EXPERIENCE
AI Data Analyst | Sample Co | Jan 2022 - Present
- Built Retrieval-Augmented Generation search over support documents with Large Language Models (LLMs) for answer drafting
- Used Pandas and NumPy for Text Processing of ticket exports before weekly reporting
- Led Cross-Functional Collaboration with product and support; Stakeholder Communication through weekly review notes
- Wrote Python and SQL reports for operations managers

EDUCATION
B.Tech, Example University, 2019
`

let resumeText = SYNTHETIC_RESUME_TEXT
let source = 'synthetic fixture (labelled sample, not a real candidate)'
const docxPath = process.env.SKILLS_ONLY_DOCX || ''
if (docxPath) {
  assert.ok(fs.existsSync(docxPath), `SKILLS_ONLY_DOCX set hai par file nahi mili: ${docxPath}`)
  const { DOCXParser } = await import('../services/documentParser/docxParser.js')
  const doc = await DOCXParser.parse(fs.readFileSync(docxPath))
  assert.ok(doc.text && doc.text.length > 200,
    `DOCX se text nahi nikla (mammoth installed hai? warnings: ${JSON.stringify(doc.warnings)})`)
  resumeText = doc.text
  source = `real DOCX via SKILLS_ONLY_DOCX`
}

const canonicalResume = normalize(resumeText)
const ka = computeKeywordAlignment({ canonicalResume, targetRole: 'AI Data Analyst' })
const skillsOnlyLower = ka.skillsOnlyUnverified.map((s) => s.toLowerCase())

const MUST_NOT_FLAG = [
  'Retrieval-Augmented Generation',
  'Large Language Models (LLMs)',
  'Large Language Models',
  'Cross-Functional Collaboration',
  'Stakeholder Communication',
  'Pandas',
  'NumPy',
  'Text Processing',
]
for (const term of MUST_NOT_FLAG) {
  assert.ok(
    !skillsOnlyLower.some((s) => s.includes(term.toLowerCase())),
    `Did NOT expect "${term}" in skillsOnlyUnverified, got: ${JSON.stringify(ka.skillsOnlyUnverified)}`
  )
}
assert.ok(ka.skillsOnlyUnverified.length <= 10,
  `Expected <= 10 skillsOnlyUnverified, got ${ka.skillsOnlyUnverified.length}`)

const EXPECTED_STANDALONE_TOOLS = ['aws', 'apache spark', 'postgresql', 'mysql']
const flaggedTools = EXPECTED_STANDALONE_TOOLS.filter((t) =>
  skillsOnlyLower.some((s) => s.includes(t) || t.includes(s)))
assert.ok(flaggedTools.length >= 2,
  `Expected genuine standalone unverified tools (AWS, Apache Spark, PostgreSQL, MySQL) in skillsOnlyUnverified, got: ${JSON.stringify(ka.skillsOnlyUnverified)}`)

console.log('SKILLS-ONLY ATS VERIFICATION:', {
  source,
  matchedInExperienceCount: ka.matchedInExperience.length,
  skillsOnlyCount: ka.skillsOnlyUnverified.length,
  skillsOnlyUnverified: ka.skillsOnlyUnverified,
  flaggedStandaloneTools: flaggedTools,
})
console.log('SKILLS-ONLY ATS TEST PASSED (1/1)')
