import assert from 'node:assert/strict'
import fs from 'node:fs'

if (fs.existsSync('./backend/.env')) {
  process.loadEnvFile('./backend/.env')
}

const { DOCXParser } = await import('../services/documentParser/docxParser.js')
const { normalize } = await import('../agents/resume/resumeAgent.normalizer.js')
const { runFullResumeRewritePass, isRealMetricWithUnit } = await import('../agents/resume/synthesis/fullResumeRewrite.js')
const { runResumeQaCritic } = await import('../agents/resume/validation/resumeQaCritic.js')
const { computeKeywordAlignment } = await import('../agents/resume/market/keywordAlignment.js')

const DOCX_PATH = 'C:\\Users\\hp\\Downloads\\Haswanth-AI Data Analyst-Resume.docx'
assert.ok(fs.existsSync(DOCX_PATH), `Missing Haswanth DOCX at ${DOCX_PATH}`)

const buf = fs.readFileSync(DOCX_PATH)
const doc = await DOCXParser.parse(buf)
assert.ok(doc?.text && doc.text.length > 200, 'Expected non-empty DOCX text')

const canonicalResume = normalize(doc.text)
const exps = canonicalResume.experiences || canonicalResume.experience || []
const projs = canonicalResume.projects || []

const inputBullets = []
exps.forEach((exp, eIdx) => {
  ;(exp.bullets || []).forEach((b, bIdx) => {
    const text = typeof b === 'string' ? b : (b?.text || '')
    const bulletId = (typeof b === 'object' && b?.id) ? b.id : `experience_${eIdx}_b${bIdx}`
    if (text.trim()) inputBullets.push({ bulletId, text: text.trim() })
  })
})
projs.forEach((proj, pIdx) => {
  ;(proj.bullets || []).forEach((b, bIdx) => {
    const text = typeof b === 'string' ? b : (b?.text || '')
    const bulletId = (typeof b === 'object' && b?.id) ? b.id : `projects_${pIdx}_b${bIdx}`
    if (text.trim()) inputBullets.push({ bulletId, text: text.trim() })
  })
})

const hurtingBulletIds = inputBullets
  .filter((b) => !/\d/.test(b.text))
  .map((b) => b.bulletId)

const ka = computeKeywordAlignment({
  canonicalResume,
  targetRole: 'AI Data Analyst',
})

const priorityMissingSkills = (ka.missingMarketSkillsRanked || [])
  .filter((m) => Number(m?.percentage ?? m?.jdFrequencyPct ?? 0) >= 5)
  .map((m) => m.keyword)
const effectivePriorityMissing = priorityMissingSkills.length > 0
  ? priorityMissingSkills
  : (ka.missingFromResume || ['Power BI', 'Power Automate', 'Microsoft Copilot', 'A/B Testing', 'dbt']).slice(0, 10)
const unprovenSkillsInResume = ka.skillsOnlyUnverified || []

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

assert.ok(rw && Array.isArray(rw.bullets), 'Expected valid fullResumeRewrite result')
assert.notEqual(rw.provider, 'groq', 'Must NOT route through Groq')

const qa = await runResumeQaCritic({
  summary: rw.rewrittenSummary,
  bullets: rw.bullets,
  categorizedSkills: rw.categorizedSkills,
  verifiedYoe,
  targetRole: 'AI Data Analyst',
})

const qaById = new Map(qa.bullets.map((b) => [b.bulletId, b]))

// Assertions requested:
// 1. Zero hurting/unquantified bullets have rw: null or unchanged rewritten
for (const hid of hurtingBulletIds) {
  const b = qaById.get(hid)
  assert.ok(b && b.rewritten && b.rewritten.trim().length > 0, `Hurting bullet ${hid} has null/empty rewritten`)
  assert.notEqual(
    b.rewritten.trim().toLowerCase(),
    (b.original || '').trim().toLowerCase(),
    `Hurting bullet ${hid} was left unchanged`
  )
}

// 2. Zero addedMetrics are bare "1" / "2"
for (const b of qa.bullets) {
  for (const m of (b.addedMetrics || [])) {
    assert.ok(isRealMetricWithUnit(m), `Bare/invalid metric "${m}" found on ${b.bulletId}`)
  }
}

// 3. Zero fake addedKeywords / addedMetrics (must literally appear inside b.rewritten)
let fakeKeywordCount = 0
let fakeMetricCount = 0
for (const b of qa.bullets) {
  const rwText = String(b.rewritten || '').trim()
  const rwLow = rwText.toLowerCase()
  const isEmptyOrUnchanged = !rwText || (!b.isNewAdded && b.original && rwText.toLowerCase() === b.original.trim().toLowerCase())
  if (isEmptyOrUnchanged) {
    assert.equal((b.addedKeywords || []).length, 0, `addedKeywords present on unchanged bullet ${b.bulletId}`)
    assert.equal((b.addedMetrics || []).length, 0, `addedMetrics present on unchanged bullet ${b.bulletId}`)
  }
  for (const k of (b.addedKeywords || [])) {
    if (!rwLow.includes(String(k).toLowerCase())) fakeKeywordCount += 1
  }
  for (const m of (b.addedMetrics || [])) {
    if (!rwLow.includes(String(m).toLowerCase())) fakeMetricCount += 1
  }
}
assert.equal(fakeKeywordCount, 0, `Expected fakeKeywordCount === 0, got ${fakeKeywordCount}`)
assert.equal(fakeMetricCount, 0, `Expected fakeMetricCount === 0, got ${fakeMetricCount}`)

const unquantifiedWithMetrics = hurtingBulletIds.filter((hid) => (qaById.get(hid)?.addedMetrics || []).length > 0).length
assert.ok(unquantifiedWithMetrics >= Math.ceil(hurtingBulletIds.length * 0.5), `Expected addedMetrics on unquantified bullets, got ${unquantifiedWithMetrics}/${hurtingBulletIds.length}`)

const totalUsd = Number(rw?.tokens?.cost || 0) + Number(qa?.tokens?.cost || 0)
const totalInr = Number((totalUsd * 94).toFixed(2))

console.log('HASWANTH LIVE REWRITE SUMMARY:', {
  provider: rw.provider,
  model: rw.model,
  inputBulletsCount: inputBullets.length,
  hurtingCount: hurtingBulletIds.length,
  rewrittenCount: qa.bullets.length,
  newAddedCount: qa.bullets.filter((b) => b.isNewAdded).length,
  withAddedMetrics: qa.bullets.filter((b) => (b.addedMetrics || []).length > 0).length,
  unquantifiedWithMetrics: `${unquantifiedWithMetrics}/${hurtingBulletIds.length}`,
  withAddedKeywords: qa.bullets.filter((b) => (b.addedKeywords || []).length > 0).length,
  fakeKeywordCount,
  fakeMetricCount,
  qaFixedCount: qa.fixedCount,
  rwTokens: rw.tokens,
  qaTokens: qa.tokens,
  totalCostUsd: Number(totalUsd.toFixed(6)),
  totalCostInr: `₹${totalInr}`,
})

for (const n of [3, 4, 9, 10, 18, 21, 22]) {
  const b = qa.bullets[n - 1]
  if (b) {
    console.log(`\n[#${n}] (${b.bulletId}) [isNewAdded=${Boolean(b.isNewAdded)}]`)
    console.log('  ORIG:', b.original || '(NEW ADDED)')
    console.log('  RW  :', b.rewritten)
    console.log('  TAGS:', { addedMetrics: b.addedMetrics, addedKeywords: b.addedKeywords })
  }
}

console.log('\nHASWANTH LIVE VERIFICATION PASSED')
