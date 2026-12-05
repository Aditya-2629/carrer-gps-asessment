import assert from 'node:assert/strict'
import fs from 'node:fs'
import { DOCXParser } from '../services/documentParser/docxParser.js'
import { normalize } from '../agents/resume/resumeAgent.normalizer.js'
import { computeKeywordAlignment } from '../utils/keywordAlignment.js'

const DOCX_PATH = 'C:\\Users\\hp\\Downloads\\Haswanth-AI Data Analyst-Resume.docx'
assert.ok(fs.existsSync(DOCX_PATH), `Missing Haswanth DOCX at ${DOCX_PATH}`)

const buf = fs.readFileSync(DOCX_PATH)
const doc = await DOCXParser.parse(buf)
const canonicalResume = normalize(doc.text)

const ka = computeKeywordAlignment({
  canonicalResume,
  targetRole: 'AI Data Analyst',
})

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

assert.ok(ka.skillsOnlyUnverified.length <= 10, `Expected <= 10 skillsOnlyUnverified, got ${ka.skillsOnlyUnverified.length}`)

const EXPECTED_STANDALONE_TOOLS = ['aws', 'apache spark', 'postgresql', 'mysql']
const flaggedTools = EXPECTED_STANDALONE_TOOLS.filter((t) => skillsOnlyLower.some((s) => s.includes(t) || t.includes(s)))
assert.ok(
  flaggedTools.length >= 2,
  `Expected genuine standalone unverified tools (AWS, Apache Spark, PostgreSQL, MySQL) in skillsOnlyUnverified, got: ${JSON.stringify(ka.skillsOnlyUnverified)}`
)

console.log('HASWANTH 0-TOKEN ATS SKILLS-ONLY VERIFICATION:', {
  matchedInExperienceCount: ka.matchedInExperience.length,
  skillsOnlyCount: ka.skillsOnlyUnverified.length,
  skillsOnlyUnverified: ka.skillsOnlyUnverified,
  flaggedStandaloneTools: flaggedTools,
})
console.log('0-TOKEN ATS SKILLS-ONLY TEST PASSED')
