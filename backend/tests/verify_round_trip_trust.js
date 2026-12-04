import assert from 'node:assert/strict'
import fs from 'node:fs'

if (fs.existsSync('./backend/.env')) {
  process.loadEnvFile('./backend/.env')
}

const { DOCXParser } = await import('../services/documentParser/docxParser.js')
const { normalize } = await import('../agents/resume/resumeAgent.normalizer.js')
const { runFullResumeRewritePass, hasSkillOrSynonym } = await import('../agents/resume/synthesis/fullResumeRewrite.js')
const { runResumeQaCritic } = await import('../agents/resume/validation/resumeQaCritic.js')
const { computeKeywordAlignment } = await import('../utils/keywordAlignment.js')
const { computePrecomputedSignals } = await import('../agents/resume/signals/precomputedSignals.js')
const { computeScorecard } = await import('../agents/resume/scoring/resumeScorecard.js')

const DOCX_PATH = 'C:\\Users\\hp\\Downloads\\Haswanth-AI Data Analyst-Resume.docx'
assert.ok(fs.existsSync(DOCX_PATH), `Missing Haswanth DOCX at ${DOCX_PATH}`)

const buf = fs.readFileSync(DOCX_PATH)
const doc = await DOCXParser.parse(buf)
const canonicalResume = normalize(doc.text)

// Baseline alignment & scorecard
const baseKa = computeKeywordAlignment({
  canonicalResume,
  targetRole: 'AI Data Analyst',
})
const baseSignals = computePrecomputedSignals(canonicalResume)
const baseScorecard = computeScorecard({
  canonicalResume,
  precomputedSignals: baseSignals,
  targetRole: 'AI Data Analyst',
  analysis: { issues: [], strengths: [] },
})

const priorityMissingSkills = (baseKa.missingMarketSkillsRanked || [])
  .filter((m) => Number(m?.percentage ?? m?.jdFrequencyPct ?? 0) >= 5)
  .map((m) => m.keyword)
const effectivePriorityMissing = priorityMissingSkills.length > 0
  ? priorityMissingSkills
  : (baseKa.missingFromResume || []).slice(0, 12)
const unprovenSkillsInResume = baseKa.skillsOnlyUnverified || []

const hurtingBulletIds = []
;(canonicalResume.experiences || []).forEach((exp, eIdx) => {
  ;(exp.bullets || []).forEach((b, bIdx) => {
    const t = typeof b === 'string' ? b : (b?.text || '')
    const id = (typeof b === 'object' && b?.id) ? b.id : `experience_${eIdx}_b${bIdx}`
    if (t.trim() && !/\d/.test(t)) hurtingBulletIds.push(id)
  })
})
;(canonicalResume.projects || []).forEach((proj, pIdx) => {
  ;(proj.bullets || []).forEach((b, bIdx) => {
    const t = typeof b === 'string' ? b : (b?.text || '')
    const id = (typeof b === 'object' && b?.id) ? b.id : `projects_${pIdx}_b${bIdx}`
    if (t.trim() && !/\d/.test(t)) hurtingBulletIds.push(id)
  })
})

const verifiedYoe = canonicalResume.totalExperienceYears
  ? `${Math.floor(Number(canonicalResume.totalExperienceYears))}+ years`
  : '3+ years'

const rw = await runFullResumeRewritePass({
  canonicalResume,
  targetRole: 'AI Data Analyst',
  detectedDomain: 'AI & Data Analytics',
  verifiedYoe,
  priorityMissingSkills: effectivePriorityMissing,
  unprovenSkillsInResume,
  missingRelevantSkills: effectivePriorityMissing,
  hurtingBulletIds,
})
assert.ok(rw && Array.isArray(rw.bullets), 'Expected valid rewrite pass output')

const qa = await runResumeQaCritic({
  summary: rw.rewrittenSummary,
  bullets: rw.bullets,
  categorizedSkills: rw.categorizedSkills,
  verifiedYoe,
  targetRole: 'AI Data Analyst',
})

// Assertion 1: Zero addedKeywords that already existed (or had a synonym) in original
let preExistingAddedKeywords = 0
for (const b of qa.bullets) {
  if (b.isNewAdded) continue
  for (const k of (b.addedKeywords || [])) {
    if (hasSkillOrSynonym(b.original, k)) {
      preExistingAddedKeywords += 1
      console.error(`Pre-existing keyword "${k}" tagged on ${b.bulletId} (orig: "${b.original}")`)
    }
  }
}
assert.equal(preExistingAddedKeywords, 0, `Expected 0 pre-existing addedKeywords, got ${preExistingAddedKeywords}`)

// Assemble Updated Canonical Resume (rewritten bullets + NEW ADDED bullets + Summary + Categorized Technical Skills)
const rwById = new Map(qa.bullets.map((b) => [b.bulletId, b]))
const newAddedBullets = qa.bullets.filter((b) => b.isNewAdded)

const updatedExperiences = (canonicalResume.experiences || []).map((exp, eIdx) => {
  const newBullets = (exp.bullets || []).map((b, bIdx) => {
    const id = (typeof b === 'object' && b?.id) ? b.id : `experience_${eIdx}_b${bIdx}`
    const match = rwById.get(id)
    return match?.rewritten ? { ...(typeof b === 'object' ? b : {}), id, text: match.rewritten } : b
  })
  for (const nb of newAddedBullets) {
    const matchesExp = (nb.company && exp.company && nb.company.toLowerCase() === exp.company.toLowerCase()) ||
      String(nb.bulletId || '').startsWith(`exp_00${eIdx + 1}`) ||
      String(nb.bulletId || '').startsWith(`experience_${eIdx}`)
    if (matchesExp) {
      newBullets.push({ id: nb.bulletId, text: nb.rewritten })
    }
  }
  return { ...exp, bullets: newBullets }
})

const updatedProjects = (canonicalResume.projects || []).map((proj, pIdx) => {
  const newBullets = (proj.bullets || []).map((b, bIdx) => {
    const id = (typeof b === 'object' && b?.id) ? b.id : `projects_${pIdx}_b${bIdx}`
    const match = rwById.get(id)
    return match?.rewritten ? { ...(typeof b === 'object' ? b : {}), id, text: match.rewritten } : b
  })
  return { ...proj, bullets: newBullets }
})

const categorizedSkillList = qa.categorizedSkills
  ? Object.values(qa.categorizedSkills).flat().filter(Boolean)
  : []
const updatedSkills = [...new Set([...(canonicalResume.skills || []), ...categorizedSkillList])]

const updatedResume = {
  ...canonicalResume,
  summary: qa.summary || rw.rewrittenSummary || canonicalResume.summary,
  experiences: updatedExperiences,
  projects: updatedProjects,
  skills: updatedSkills,
}

// Round-trip through keywordAlignment + computeScorecard
const updatedKa = computeKeywordAlignment({
  canonicalResume: updatedResume,
  targetRole: 'AI Data Analyst',
})
const updatedSignals = computePrecomputedSignals(updatedResume)
const updatedScorecard = computeScorecard({
  canonicalResume: updatedResume,
  precomputedSignals: updatedSignals,
  targetRole: 'AI Data Analyst',
  analysis: { issues: [], strengths: [] },
})

const remainingPriorityMissing = (updatedKa.missingMarketSkillsRanked || [])
  .filter((m) => Number(m?.percentage ?? m?.jdFrequencyPct ?? 0) >= 5)
  .map((m) => m.keyword)

const totalUsd = Number(rw?.tokens?.cost || 0) + Number(qa?.tokens?.cost || 0)
const totalInr = Number((totalUsd * 94).toFixed(2))

console.log('ROUND-TRIP TRUST TEST SUMMARY:', {
  model: rw.model,
  preExistingAddedKeywords,
  baseMissingCount: baseKa.missingFromResume.length,
  updatedMissingCount: updatedKa.missingFromResume.length,
  remainingPriorityMissingCount: remainingPriorityMissing.length,
  remainingPriorityMissing,
  baseSkillsOnlyCount: baseKa.skillsOnlyUnverified.length,
  updatedSkillsOnlyCount: updatedKa.skillsOnlyUnverified.length,
  baseOverallScore: baseScorecard.overallScore,
  updatedOverallScore: updatedScorecard.overallScore,
  totalCostInr: `₹${totalInr}`,
})

// Assertion 2: Priority missing skills (>= 5%) drop to 0-2 max
assert.ok(
  remainingPriorityMissing.length <= 2,
  `Expected <= 2 priority missing skills, got ${remainingPriorityMissing.length}: ${JSON.stringify(remainingPriorityMissing)}`
)

// Assertion 3: Re-scored Updated Resume achieves >= 88/100
assert.ok(
  updatedScorecard.overallScore >= 88,
  `Expected updated overallScore >= 88, got ${updatedScorecard.overallScore}`
)

console.log('ROUND-TRIP TRUST TEST PASSED')
