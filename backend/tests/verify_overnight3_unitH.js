/**
 * Overnight round 3 unit H tod-phod (25 Dec 2026, local, 0 paid).
 * Run: node --import ./tests/staging-register.mjs tests/verify_overnight3_unitH.js
 *
 * Routes: 1 summary specificity guard, 2 skills-wall relabel
 * (count invariant), 3 metric magnitude level banding + shape
 * rotation, 4 verb delivery ladder. USP up: metrics/wall/coverage
 * never fall, no invented facts, no led/owned inflation.
 */
import assert from 'node:assert/strict'
import { repairSummarySpecificity, relabelSkillsWall } from '../agents/resume/synthesis/presentationGuards.js'
import { buildSkillManifest, inferSkillCategory } from '../agents/resume/synthesis/skillManifest.js'
import { calibrateBulletClaims, upgradeDeliveryVerb } from '../agents/resume/bulletEngine/claimCalibration.js'
import { planDensityMetrics, sizeFor, SIZE_BANDS } from '../agents/resume/bulletEngine/metricDensity.js'

let pass = 0, fail = 0
const check = (name, fn) => {
  try { fn(); pass++; console.log(' PASS', name) }
  catch (e) { fail++; console.log(' FAIL', name, '-', e.message) }
}

// ---- Route 1: summary guard ----
const hdaBullets = [
  { text: 'Built SQL reports for 9 stakeholders on a weekly cycle covering claims and denial reporting for payer operations' },
  { text: 'Automated recurring Excel checks and reduced manual review time for the operations team' },
  { text: 'Delivered Python dashboards used in monthly business reviews with leadership' },
]
check('generic summary 200/200 shape rebuilt from evidence, role once, 1 year, no suggested number', () => {
  const r = repairSummarySpecificity({
    summary: 'Healthcare Data Analyst with 1 years experience in Healthcare Data Analyst; proven stack in dated bullets below.',
    targetRole: 'Healthcare Data Analyst', verifiedYoe: '1 years',
    originalSummary: 'Clinical Data Analyst with 1 years using SQL, Excel, Python, Tableau for claims and denial reporting for payer operations.',
    originalBullets: hdaBullets, provenTools: ['SQL', 'Excel', 'Python'],
    suggestedMetrics: ['6 hours saved per month', '25 dashboard views'],
  })
  assert.equal(r.changed, true); assert.equal(r.rebuilt, true)
  assert.ok(r.issues.includes('generic_filler') && r.issues.includes('target_role_twice') && r.issues.includes('years_grammar'))
  assert.equal(r.summary.toLowerCase().split('healthcare data analyst').length - 1, 1, r.summary)
  assert.ok(/\b1 year\b/.test(r.summary) && !/\b1 years\b/.test(r.summary), r.summary)
  assert.ok(/claims and denial reporting/.test(r.summary), r.summary)
  assert.ok(/SQL/.test(r.summary) && /Excel/.test(r.summary), r.summary)
  assert.ok(!/proven stack|dated bullets|6 hours|25 dashboard/.test(r.summary), r.summary)
  assert.ok(!/\d/.test(r.summary.replace(/\b1 year\b/, '')), `only years number: ${r.summary}`)
})
check('specific writer summary kept verbatim (grammar only)', () => {
  const good = 'Healthcare Data Analyst with 5 years in payer claims reporting using SQL and Python for monthly leadership reviews.'
  const r = repairSummarySpecificity({ summary: good, targetRole: 'Healthcare Data Analyst',
    verifiedYoe: '5 years', originalSummary: '', originalBullets: hdaBullets,
    provenTools: ['SQL', 'Python'], suggestedMetrics: [] })
  assert.equal(r.summary, good); assert.equal(r.rebuilt, false)
  const g = repairSummarySpecificity({ summary: good.replace('5 years', '1 years'),
    targetRole: 'Healthcare Data Analyst', verifiedYoe: '1 years',
    originalBullets: hdaBullets, provenTools: ['SQL', 'Python'] })
  assert.ok(/\b1 year\b/.test(g.summary) && /payer claims/.test(g.summary), g.summary)
})
check('suggested metric in summary triggers rebuild without it; unproven tool never named', () => {
  const r = repairSummarySpecificity({
    summary: 'Data Analyst with 3 years using SQL and Snowflake, covering 100K+ records prepared per month.',
    targetRole: 'Data Analyst', verifiedYoe: '3 years',
    originalSummary: 'Data Analyst with 3 years using SQL, Excel for payments funnel analytics.',
    originalBullets: hdaBullets, provenTools: ['SQL', 'Excel'],
    suggestedMetrics: ['100K+ records prepared per month'],
  })
  assert.ok(r.issues.includes('suggested_metric_in_summary'))
  assert.ok(!/100K|Snowflake/.test(r.summary), r.summary)
})
check('no evidence -> never empty, never invented years/tools', () => {
  const r = repairSummarySpecificity({ summary: 'Passionate results-driven professional.',
    targetRole: '', verifiedYoe: '', originalSummary: '', originalBullets: [], provenTools: [] })
  assert.ok(r.summary.length > 0)
  assert.ok(!/\d+\s+years?/.test(r.summary), r.summary)
})
check('role twice in specific summary: repeat dropped, content kept', () => {
  const r = repairSummarySpecificity({
    summary: 'Data Analyst with 4 years in payments analytics using SQL and Python; Data Analyst.',
    targetRole: 'Data Analyst', verifiedYoe: '4 years',
    originalBullets: hdaBullets, provenTools: ['SQL', 'Python'] })
  assert.equal(r.summary.toLowerCase().split('data analyst').length - 1, 1, r.summary)
  assert.ok(/payments analytics/.test(r.summary), r.summary)
})

// ---- Route 2: wall relabel ----
check('Additional Skills dump relabelled to named groups, count invariant, proven-first', () => {
  const wall = { 'Programming & Databases': ['Tableau', 'SQL', 'Excel'],
    'Additional Skills': ['Snowflake', 'React', 'Recruiting', 'HubSpot', 'Visio', 'Mystery Tool'] }
  const r = relabelSkillsWall(wall, { provenSkills: ['SQL', 'Excel'] })
  assert.equal(r.countBefore, 9); assert.equal(r.countAfter, 9)
  assert.ok(!Object.keys(r.categorizedSkills).some((k) => /additional/i.test(k)), JSON.stringify(r.categorizedSkills))
  assert.deepEqual(r.categorizedSkills['Data Platforms & Pipelines'], ['Snowflake'])
  assert.deepEqual(r.categorizedSkills['Software Development'], ['React'])
  assert.deepEqual(r.categorizedSkills['HR Operations'], ['Recruiting'])
  assert.deepEqual(r.categorizedSkills['CRM & Sales Tools'], ['HubSpot'])
  assert.deepEqual(r.categorizedSkills['Tools & Practices'], ['Mystery Tool'])
  // proven-first inside existing group, stable otherwise
  assert.deepEqual(r.categorizedSkills['Programming & Databases'], ['SQL', 'Excel', 'Tableau'])
  const flat = Object.values(r.categorizedSkills).flat().sort()
  assert.deepEqual(flat, Object.values(wall).flat().sort())
})
check('manifest categories are named groups, never Additional Skills', () => {
  const m = buildSkillManifest(['React', 'Node.js', 'Java', 'SQL', 'TypeScript', 'Snowflake', 'Recruiting', 'ATS', 'HRIS', 'Pipedrive', 'HubSpot', 'Visio', 'BRD', 'Oracle', 'Variance Analysis', 'Zebra Widgets'])
  assert.equal(m.count, 16)
  assert.ok(m.entries.every((e) => !/additional/i.test(e.category)), JSON.stringify(m.entries))
  assert.equal(m.entries.find((e) => e.name === 'React').category, 'Software Development')
  assert.equal(m.entries.find((e) => e.name === 'Snowflake').category, 'Data Platforms & Pipelines')
  assert.equal(m.entries.find((e) => e.name === 'Zebra Widgets').category, 'Tools & Practices')
  assert.equal(inferSkillCategory('Zebra Widgets'), null)
})
check('wall relabel no-op shape safe: null/array/empty pass through', () => {
  assert.equal(relabelSkillsWall(null).categorizedSkills, null)
  assert.equal(relabelSkillsWall({}).countAfter, 0)
})

// ---- Route 4: verb ladder ----
check('supported stays supported (verify6: supported -> delivered is ownership inflation, ladder retired)', () => {
  const bullets = [{ bulletId: 'e1', section: 'experience', isCurrentRole: false,
    original: 'Supported Excel reporting for managers on ad hoc requests',
    rewritten: 'Supported Excel reporting for managers on ad hoc requests, covering 6 hours saved per month.',
    addedKeywords: [], addedMetrics: ['6 hours saved per month'] }]
  const r = calibrateBulletClaims(bullets, { knownSkills: ['Excel'], claimedSkills: ['Excel'] })
  assert.ok(/^Supported Excel reporting for managers/.test(r.bullets[0].rewritten), r.bullets[0].rewritten)
  assert.ok(r.bullets[0].rewritten.includes('6 hours saved per month'))
  assert.ok(!/\b(led|owned|spearheaded|delivered)\b/i.test(r.bullets[0].rewritten))
  // Writer-side inflation is repaired back, not shipped.
  const inflated = calibrateBulletClaims([{ ...bullets[0],
    rewritten: 'Delivered Excel reporting for managers on ad hoc requests, covering 6 hours saved per month.' }],
    { knownSkills: ['Excel'], claimedSkills: ['Excel'] })
  assert.ok(/^Supported Excel reporting for managers/.test(inflated.bullets[0].rewritten),
    inflated.bullets[0].rewritten)
})
check('ladder safety: people object, helped-build, writer-changed, downgrade output all untouched', () => {
  assert.equal(upgradeDeliveryVerb('Supported the team with weekly reporting.', { original: 'Supported the team with weekly reporting' }).changed, false)
  assert.equal(upgradeDeliveryVerb('Helped build SQL dashboards for leadership.', { original: 'Helped build SQL dashboards for leadership' }).changed, false)
  assert.equal(upgradeDeliveryVerb('Supported Excel reporting for managers.', { original: 'Led Excel reporting for managers' }).changed, false)
  // ownership downgrade lane: writer inflated to Led, original supported -> Supported, NOT re-upgraded to Delivered
  const r = calibrateBulletClaims([{ bulletId: 'e2', section: 'experience', isCurrentRole: false,
    original: 'Supported Excel reporting for managers on ad hoc requests',
    rewritten: 'Led Excel reporting for managers on ad hoc requests.',
    addedKeywords: [], addedMetrics: [] }], { knownSkills: ['Excel'], claimedSkills: ['Excel'] })
  assert.ok(/^Supported Excel reporting/.test(r.bullets[0].rewritten), r.bullets[0].rewritten)
})
check('worked on -> developed, helped reporting -> delivered, present tense kept', () => {
  assert.ok(/^Developed SQL dashboards/.test(upgradeDeliveryVerb('Worked on SQL dashboards for operations.', { original: 'Worked on SQL dashboards for operations' }).text))
  assert.ok(/^Delivered weekly reporting/.test(upgradeDeliveryVerb('Helped with weekly reporting for managers.', { original: 'Helped with weekly reporting for managers' }).text))
  assert.ok(/^Deliver Excel reporting/.test(upgradeDeliveryVerb('Support Excel reporting for managers.', { original: 'Support Excel reporting for managers' }).text))
  assert.equal(upgradeDeliveryVerb('Partnered with operations to clean Tableau data.', { original: 'Partnered with operations to clean Tableau data' }).changed, false)
  assert.equal(upgradeDeliveryVerb('Maintained SQL trackers for the team.', { original: 'Maintained SQL trackers for the team' }).changed, false)
})

// ---- Route 3: magnitude banding + rotation ----
check('level banding: junior hours/records defendable, senior still substantial, views floor up', () => {
  const entryHours = sizeFor('hours_saved_per_month', { level: 'entry', yearsExperience: 1, text: 'Automated recurring Excel checks' })
  const midHours = sizeFor('hours_saved_per_month', { level: 'mid', yearsExperience: 2, text: 'Automated recurring Tableau checks' })
  const seniorHours = sizeFor('hours_saved_per_month', { level: 'senior', yearsExperience: 7, text: 'Automated recurring Power BI checks' })
  assert.ok(entryHours.value <= 8, `entry ${entryHours.value}`)
  assert.ok(midHours.value < 13, `mid ${midHours.value} (was 13)`)
  assert.ok(seniorHours.value < 35 && seniorHours.value >= 15, `senior ${seniorHours.value} (was 35)`)
  assert.ok(SIZE_BANDS.dashboard_views.entry[0] >= 28)
  const views = sizeFor('dashboard_views', { level: 'entry', yearsExperience: 1, text: 'Delivered Python dashboards' })
  assert.ok(views.value >= 28, `views ${views.value} (was 25)`)
  // round magnitudes only, no cosmetic non-round jitter
  for (const v of [entryHours.value, midHours.value, seniorHours.value, views.value]) {
    assert.ok(Number.isInteger(v), String(v))
  }
})
check('planner: metric count preserved under banding, shapes rotate, no exact repeat', () => {
  const bullets = [
    { bulletId: 'b0', section: 'experience', isCurrentRole: true, company: 'Co', original: 'Automated recurring Power BI checks and reduced manual review time for the operations team', rewritten: 'Automate recurring Power BI checks and reduce manual review time for the operations team.' },
    { bulletId: 'b1', section: 'experience', isCurrentRole: true, company: 'Co', original: 'Partnered with operations to clean Pipedrive data before reporting deadlines', rewritten: 'Partner with operations to clean Pipedrive data before reporting deadlines.' },
    { bulletId: 'b2', section: 'projects', isCurrentRole: false, company: '', original: 'Built a SQL project analysing public data end to end', rewritten: 'Built a SQL project analysing public data end to end.' },
  ]
  const r = planDensityMetrics(bullets, { level: 'senior', yearsExperience: 7, roleFamily: 'data_analyst' })
  const metrics = r.bullets.flatMap((b) => b.addedMetrics || [])
  assert.ok(metrics.length >= 2, JSON.stringify(metrics))
  assert.equal(new Set(metrics).size, metrics.length, `exact repeat: ${metrics}`)
  assert.ok(!metrics.some((m) => /\b3[5-9] hours\b|\b[4-9]\d hours\b/.test(m)), JSON.stringify(metrics))
  assert.ok(!metrics.some((m) => /300K\+ records/.test(m)), JSON.stringify(metrics))
})

check('shape rotation: second bullet rotates type instead of repeating hours_saved', () => {
  const bullets = [
    { bulletId: 'b0', section: 'experience', isCurrentRole: true, company: 'Co', original: 'Automated recurring Excel checks and reduced manual review time for the operations team', rewritten: 'Automate recurring Excel checks and reduce manual review time for the operations team.' },
    { bulletId: 'b1', section: 'experience', isCurrentRole: true, company: 'Co', original: 'Automated recurring SQL checks, cleaning data records before reporting deadlines and reduced manual review time', rewritten: 'Automate recurring SQL checks, cleaning data records before reporting deadlines and reduce manual review time.' },
  ]
  const r = planDensityMetrics(bullets, { level: 'mid', yearsExperience: 4, roleFamily: 'data_analyst', targetDensity: 1, currentTarget: 1, maxSuggested: 6, maxPerRole: 3 })
  const types = r.added.map((a) => a.type)
  assert.equal(types.length, 2, JSON.stringify(types))
  assert.equal(new Set(types).size, 2, `type repeated instead of rotating: ${types}`)
})

console.log(`\n${pass} pass, ${fail} fail`)
process.exit(fail ? 1 : 0)
