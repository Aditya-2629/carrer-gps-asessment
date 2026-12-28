// Lane-3 grammar repair tod-phod (28 Dec 2026, Alekya GPT-OSS
// verify3 exact shapes). Zero paid: stub fixtures only.
// Run: node backend/tests/verify_grammar_lane3_28dec.js
import { repairFinalTenseBullet, neighbourGrammarIssues, repairTenseBullet }
  from '../agents/resume/validation/dictionaryRepair.js'

let pass = 0, total = 0
const ck = (name, cond) => { total++; if (cond) { pass++; console.log('PASS', name) } else console.log('FAIL', name) }
const numbers = (s) => (s.match(/\d[\d,.]*%?\+?/g) || []).join(',')

// ---- 1. Noun list + and + past verb + noun object -> gerund ----
const p1 = 'Automated data validation, migration and reported jobs across MongoDB stores with Python scripts and FastAPI services, easing manual effort and sharpening accuracy of downstream operational reports.'
const r1 = repairFinalTenseBullet(p1, { current: false })
ck('1 migration and reported jobs -> reporting jobs',
  r1.text.includes('migration and reporting jobs across MongoDB stores')
  && r1.issues.length === 0)
ck('1 neighbour flags reported before repair',
  neighbourGrammarIssues(p1, { current: false }).length === 1)
ck('1 deterministic lane repairs the same shape',
  repairTenseBullet(p1, { current: false }).text
    .includes('migration and reporting jobs'))
ck('1 variant: validation, migration and monitored pipelines -> monitoring',
  repairFinalTenseBullet(
    'Automated data validation, migration and monitored pipelines across 12 stores.',
    { current: false }).text.includes('migration and monitoring pipelines across 12 stores'))

// ---- 2. Present3 opener -> base in imperative (base) style ----
// Opt-in: a consistent present3 bullet is grammatical and stays
// present3 by default (ship-gate/lane-2 locks); the caller that
// knows sibling bullets are base-style passes imperative/style.
const p2 = 'Uses prompt engineering with Microsoft Copilot to draft unit tests and surfaces edge cases such as null payloads, expired JWT tokens and role-based access boundaries; reviews each suggestion before commit.'
const r2 = repairFinalTenseBullet(p2, { current: true, imperative: true })
ck('2 imperative Uses/surfaces/reviews -> Use/surface/review',
  r2.text.startsWith('Use prompt engineering')
  && r2.text.includes('and surface edge cases')
  && r2.text.includes('; review each suggestion')
  && r2.issues.length === 0)
ck('2 neighbour flags opener+coordinated in imperative style',
  neighbourGrammarIssues(p2, { current: true, imperative: true }).length === 3)
ck('2 style:base alias, Cuts...improve -> Cut...improve',
  repairFinalTenseBullet(
    'Cuts page load times and improve responsiveness across HR applications.',
    { current: true, style: 'base' }).text
    === 'Cut page load times and improve responsiveness across HR applications.')
ck('2 default keeps consistent present3 (Uses/surfaces/reviews)',
  repairFinalTenseBullet(p2, { current: true }).text === p2
  && neighbourGrammarIssues(p2, { current: true }).length === 0)
ck('2 ended role ignores imperative: Uses -> Used',
  repairFinalTenseBullet('Uses Copilot daily for test drafting.',
    { current: false, imperative: true }).text
    === 'Used Copilot daily for test drafting.')
ck('2 unknown opener untouched in imperative style',
  repairFinalTenseBullet('Zorps dashboards daily for HR teams.',
    { current: true, imperative: true }).text
    === 'Zorps dashboards daily for HR teams.')

// ---- 3. Comma step list mixing base / past / noun -> base ----
const p3 = 'Orchestrated query flow as a LangGraph workflow (retrieve, check relevance, generated, fallback) with conversation memory and source citations, served through a FastAPI endpoint, backed by 70 validation checks.'
const r3 = repairFinalTenseBullet(p3, { current: false })
ck('3 (retrieve, check relevance, generated, fallback) -> generate, fall back',
  r3.text.includes('(retrieve, check relevance, generate, fall back)')
  && r3.text.includes('backed by 70 validation checks')
  && r3.issues.length === 0)
ck('3 neighbour flags generated+fallback before repair',
  neighbourGrammarIssues(p3, { current: false }).length === 2)
ck('3 deterministic lane repairs the same list, paren interior safe',
  repairTenseBullet(p3, { current: false }).text
    .includes('(retrieve, check relevance, generate, fall back)'))
ck('3 unknown list item untouched, fallback still normalised',
  repairFinalTenseBullet(
    'Built workflow tooling (retrieve, check relevance, zorped, fallback) for claims teams.',
    { current: false }).text
    .includes('(retrieve, check relevance, zorped, fall back)'))

// ---- 4. Past verb phrase + and + gerund -> past ----
const p4 = 'Drove automated testing, integration testing and TDD using Jasmine, Karma and Protractor, applied root-cause analysis to defects and strengthening QA coverage throughout the SDLC.'
const r4 = repairFinalTenseBullet(p4, { current: false })
ck('4 applied ... and strengthening -> strengthened',
  r4.text.includes('applied root-cause analysis to defects and strengthened QA coverage')
  && r4.issues.length === 0)
ck('4 neighbour flags strengthening before repair',
  neighbourGrammarIssues(p4, { current: false }).length === 1)
ck('4 past opener + and gerund -> past (Built ... and strengthening)',
  repairFinalTenseBullet(
    'Built dashboards for HR teams and strengthening reporting accuracy by 20%.',
    { current: false }).text
    .includes('and strengthened reporting accuracy by 20%'))

// ---- Numbers untouched on every repaired exact bullet ----
for (const [name, before, after] of [
  ['1', p1, r1.text], ['2', p2, r2.text], ['3', p3, r3.text], ['4', p4, r4.text]])
  ck(`numbers untouched pattern ${name}`, numbers(before) === numbers(after))

// ---- Negatives: correct sentences unchanged, no neighbour issue ----
const negatives = [
  ['1 past verb phrase, no noun list: migration and reported results',
    'Led data migration and reported results to leadership every week.', false],
  ['1 Oxford comma verb chain: migration, and reported jobs',
    'Automated validation and migration, and reported jobs across MongoDB stores.', false],
  ['1 gerund list correct: migration and reporting jobs',
    'Automated data validation, migration and reporting jobs across MongoDB stores.', false],
  ['1 noun compounds: release notes / focus areas / design reviews',
    'Published release notes and focus areas for design reviews across HR modules.', false],
  ['1 noun neighbour: analyses and reports in Tableau',
    'Built analyses and reports in Tableau for claims teams.', false],
  ['2 consistent present3 default: Delivers/underpins/serves/builds',
    'Delivers a validated CMS architecture that now underpins HR modernization and serves 35K+ users; builds React proof-of-concepts.', true],
  ['2 base style current: Cut...and improve',
    'Cut page load times and improve responsiveness across HR applications.', true],
  ['3 correct step list: retrieve, check relevance, generate, fall back',
    'Orchestrated the query flow (retrieve, check relevance, generate, fall back when context is missing) with memory.', false],
  ['3 noun list in parens: validation, migration, reporting',
    'Built workflow tooling (validation, migration, reporting) for claims teams.', false],
  ['3 participle list in parens: generated reports, validated data',
    'Shipped services (generated reports, validated data, archived logs) for claims teams.', false],
  ['3 noun-modifier list: design, build, testing',
    'Led platform work (design, build, testing) across HR modules.', false],
  ['4 gerund chain: applying ... and strengthening',
    'Contributed to automation, integration and TDD testing using Jasmine, applying root-cause analysis to defects and strengthening QA coverage.', false],
  ['4 preposition noun list: Focus on testing and strengthening',
    'Focus on testing and strengthening QA coverage throughout the SDLC.', true],
  ['4 noun list: Lead migration and reporting jobs',
    'Lead migration and reporting jobs across MongoDB stores.', true],
  ['4 comma participles: reducing errors and improving speed',
    'Built dashboards, reducing errors and improving speed for HR teams.', false],
  ['unknown verb untouched: and zorped',
    'Built dashboards and zorped reports for HR teams.', false],
]
for (const [name, text, current] of negatives) {
  const r = repairFinalTenseBullet(text, { current })
  ck(`negative unchanged: ${name}`, r.text === text)
  ck(`negative no neighbour issue: ${name}`,
    neighbourGrammarIssues(text, { current }).length === 0)
}
ck('negative deterministic lane: relevance check noun stays',
  repairTenseBullet('Built relevance check reports for claims teams.',
    { current: false }).text === 'Built relevance check reports for claims teams.')
ck('negative deterministic lane: correct paren step list stays',
  repairTenseBullet(
    'Orchestrated the query flow (retrieve, check relevance, generate, fall back when context is missing) with memory.',
    { current: false }).text.includes('(retrieve, check relevance, generate, fall back when'))

console.log(`\ngrammar lane3 28dec: ${pass}/${total} = ${Math.round(100 * pass / total)}% PASS (referent ${total} checks)`)
process.exit(pass === total ? 0 : 1)
