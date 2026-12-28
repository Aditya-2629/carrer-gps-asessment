// QualityLanes live wire tod-phod — 27 Dec 2026 IST, zero-paid mock.
// Run: node tests/verify_qualitylanes_wire_27dec.js
import { runQualityLanes, scoreSummaryVersion, validateReaderCritic,
  structuredResumeFromFinalBullets, applyStructuredTextToBullets, decideLaneRollback }
  from '../agents/resume/validation/qualityLanes.js'
import { buildCodeSummary, summaryNeedsRebuild }
  from '../agents/resume/validation/codeEnforcement.js'
import { readFileSync } from 'node:fs'

let pass = 0, fail = 0
const check = (name, cond) => { if (cond) { pass++; console.log('PASS', name) }
  else { fail++; console.log('FAIL', name) } }

const bullets = [
  { bulletId: 'exp_0_b0', section: 'experience', roleTitle: 'Data Analyst',
    company: 'HealthCo', dates: 'Jan 2022 - Present',
    original: 'Cut duplicate records in claims extracts using SQL.',
    rewritten: 'Cut duplicate records 24% in monthly claims extracts using SQL validation checks.',
    addedMetrics: [], addedKeywords: ['SQL'] },
  { bulletId: 'exp_0_b1', section: 'experience', roleTitle: 'Data Analyst',
    company: 'HealthCo', dates: 'Jan 2022 - Present',
    original: 'Built Tableau dashboards for managers.',
    rewritten: 'Built Tableau dashboards tracking 18 KPIs for weekly operations reviews with managers.',
    addedMetrics: ['18 KPIs'], addedKeywords: ['Tableau'] },
  { bulletId: 'new_1', section: 'experience', roleTitle: 'Data Analyst',
    company: 'HealthCo', dates: 'Jan 2022 - Present', isNewAdded: true,
    original: '', rewritten: 'Documented metric definitions so finance and operations teams read the same numbers.',
    addedMetrics: [], addedKeywords: [] },
  { bulletId: 'proj_0_b0', section: 'projects', roleTitle: 'Claims Quality Project',
    company: '', dates: '', original: 'Profiled claims data with Python.',
    rewritten: 'Profiled 2 million claims records with Python to find duplicate submission patterns.',
    addedMetrics: [], addedKeywords: ['Python'] },
]
const structured = structuredResumeFromFinalBullets({
  canonical: { candidate: { name: 'Test Candidate' }, education: [], certifications: [] },
  bullets, categorizedSkills: { Tools: ['SQL', 'Tableau', 'Python'] },
  summary: '', headline: 'Data Analyst', domainKeywords: ['healthcare'] })
check('adapter new-added bullet preserved',
  structured.roles[0].bullets.some((b) => b.includes('Documented metric')))
check('adapter project bullet preserved', structured.projects[0].bullets.length === 1)
check('adapter bulletId map complete',
  Object.keys(structured.bulletIdByKey).length === 4)
const changedStructured = JSON.parse(JSON.stringify(structured))
changedStructured.roles[0].bullets[0] =
  'Reduced duplicate records 24% in monthly claims extracts using SQL validation checks.'
const mapped = applyStructuredTextToBullets(bullets, changedStructured)
check('map-back exact bullet only', mapped.changed === 1
  && mapped.bullets[0].rewritten.startsWith('Reduced')
  && mapped.bullets[1].rewritten === bullets[1].rewritten)

// Summary cap 40-75 (28 Dec verify5, aim 55-65): 65w inside cap
// (not too-long), 76w too-long, code summary inside range.
check('summary 65w inside 75 cap (not too-long)', summaryNeedsRebuild(
  Array(65).fill('word').join(' '), { claimableYears: 4 }) !== 'too-long-65w')
check('summary 76w too-long', summaryNeedsRebuild(
  Array(76).fill('word').join(' '), { claimableYears: 4 }) === 'too-long-76w')
const codeSummary = buildCodeSummary(structured, { claimableYears: 4, domainLabel: 'healthcare' })
const codeWords = codeSummary.split(/\s+/).filter(Boolean).length
check(`code summary 40-75w (${codeWords})`, codeWords >= 40 && codeWords <= 75)

const goodSummary = 'Data Analyst with 4 years in healthcare analytics who cut duplicate records 24% in monthly claims extracts using SQL. Builds Tableau dashboards for weekly operations reviews and documents metric definitions so finance teams trust the numbers. Currently focused on claims quality, validation checks, and clear reporting for managers.'
const gw = goodSummary.split(/\s+/).length
const scored = scoreSummaryVersion(goodSummary, structured, { claimableYears: 4 })
check(`good summary valid (${gw}w, coverage ${scored.coveragePct}%)`,
  scored.valid && scored.coveragePct === 100)
const leakSummary = goodSummary.replace('24%', '18 KPIs and 24%')
const leak = scoreSummaryVersion(leakSummary, structured, { claimableYears: 4 })
check('suggested metric in summary caught',
  leak.issues.some((i) => i.startsWith('suggested-metric-in-summary')))
const toolList = scoreSummaryVersion(
  'Skilled in SQL, Tableau, Python with 4 years as a Data Analyst who cut duplicate records 24% in claims extracts for healthcare teams every month. Builds dashboards and documents definitions for finance managers during weekly operations reviews across departments.',
  structured, { claimableYears: 4 })
check('tool-list opener caught',
  toolList.issues.some((i) => i.includes('not_tool_list')))

// Reader USP veto + generic rejection.
const reader = validateReaderCritic({ score: 6.5, summaryPick: 'versionA',
  weakBullets: [
    { key: '0_0', problem: 'Cut duplicate records',
      fix: 'Replace "Cut duplicate records" with "Reduced duplicate records"' },
    { key: '0_1', problem: 'Built Tableau dashboards',
      fix: 'Remove the skills wall and cut metrics to fit one page' },
    { key: '0_2', problem: 'make it better', fix: 'improve wording' },
  ], deductions: [] }, structured,
  { summaryVersions: [{ key: 'versionA', valid: true }] })
check('reader exact fix kept', reader.weakBullets.length === 1)
check('reader USP veto', reader.uspVeto && reader.vetoReasons.length === 1)
check('reader generic rejected', reader.genericRejected === 1)
check('reader flag not block', reader.flag === 'admin-flag')

// Full lane mock: summary 1 + reader 1, prep skipped, fix applied.
const purposes = []
const mock = async ({ purpose }) => {
  purposes.push(purpose)
  if (purpose === 'summary_best_of_2')
    return { text: JSON.stringify({ versionA: goodSummary, versionB: goodSummary }) }
  if (purpose === 'reader_critic')
    return { text: JSON.stringify({ score: 7.5, summaryPick: 'versionA',
      summaryPickReason: 'clearer', deductions: [],
      weakBullets: [{ key: '0_0', problem: 'Cut duplicate records',
        fix: 'Replace "Cut duplicate records" with "Reduced duplicate records"' }] }) }
  return { text: JSON.stringify({ unsure: true }) }
}
const lane = await runQualityLanes(structured, {
  llmGenerate: mock, domainLabel: 'healthcare', includePrepProse: false,
  maxWriterCalls: 0 })
check('lane calls summary+reader only',
  lane.totalCalls === 2 && lane.callCounts.summary_best_of_2 === 1
  && lane.callCounts.reader_critic === 1 && !lane.callCounts.prep_prose)
check('prep prose skipped (Point1 owns prep)', lane.prep.skipped === true)
check('lane summary chosen valid', lane.summary.chosen === 'versionA'
  && lane.resume.summary === goodSummary)
check('reader fix applied or gate-reverted labelled',
  lane.readerFix.applied.length === 1 || lane.readerFix.reverted === true)
check('lane cost estimate labelled number', lane.estLaneCostPaise > 0)
check('gate stages recorded', Boolean(lane.stages.preGate && lane.stages.final))

// Fallback standing rule: quality giri to rollback/flag.
check('rollback gate worsen', decideLaneRollback(
  { preFails: 1, finalFails: 3 }).rollbackAll === true)
check('keep original summary coverage drop', decideLaneRollback(
  { preFails: 0, finalFails: 0, originalCoveragePct: 100, newCoveragePct: 67 })
  .keepOriginalSummary === true)
check('no rollback quality same/better', decideLaneRollback(
  { preFails: 2, finalFails: 0, originalCoveragePct: 83, newCoveragePct: 100 })
  .rollbackAll === false)

// Wiring presence in live path (exact shipped text, after transforms).
const src = readFileSync(new URL(
  '../agents/resume/synthesis/fullResumeRewrite.js', import.meta.url), 'utf8')
check('live wire in fullResumeRewrite', src.includes('runQualityLanes(structured')
  && src.includes('includePrepProse: false')
  && src.includes('quality_lanes_degraded')
  && src.includes('quality_gate_blocked')
  && src.includes('quality_lanes_rolled_back'))
check('wire before adminFlags build',
  src.indexOf('runQualityLanes(structured') < src.indexOf('const adminFlags = buildAdminFlags'))

console.log(`\n${pass}/${pass + fail} = ${Math.round(100 * pass / (pass + fail))}%`)
process.exit(fail ? 1 : 0)
