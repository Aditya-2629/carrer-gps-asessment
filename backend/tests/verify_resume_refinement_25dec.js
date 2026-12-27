/**
 * Resume refinement guards — 25 Dec 2026. Zero paid calls
 * (deterministic units + one STUB writer integration).
 * Run: node backend/tests/verify_resume_refinement_25dec.js
 *
 * Covers: tense repair/checker symmetry (comma/semicolon
 * secondary, gerund opener, reconciled, manages->past, domain
 * verbs), bolding cap (2 spans, <=18%, % > scale > tool),
 * refinementGuards audit/dedupe/metric-size/duty-opener,
 * result-first clause swap (safe cases move, unsafe stay,
 * numbers/keywords retained, idempotent), summary specificity
 * (specific summary never full-rebuilt for tool count), prompt
 * strengthening, and USP invariants (wall count unchanged,
 * metrics retained, pointer never deleted, verified number
 * untouched, >50% untouched, JD keyword proof retained).
 * SAMPLE fictional data only.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { checkBulletTense, repairBulletTense } from '../agents/resume/validation/rewriteGuards.js'
import { calibrateBolding, boldingCapStats } from '../agents/resume/bulletEngine/claimCalibration.js'
import {
  auditRefinement, dedupeRepeatedTails, calibrateSuggestedPercentSize,
  repairDutyOpenerText, repairResultFirstText, repairResultFirstOrder,
  applyRefinementGuards,
} from '../agents/resume/validation/refinementGuards.js'
import { repairSummarySpecificity, relabelSkillsWall } from '../agents/resume/synthesis/presentationGuards.js'
import { runFullResumeRewritePass } from '../agents/resume/synthesis/fullResumeRewrite.js'

let pass = 0
let fail = 0
const t = (name, fn) => {
  try { fn(); pass += 1; console.log('PASS', name) } catch (e) {
    fail += 1; console.log('FAIL', name, e.message)
  }
}
const tAsync = async (name, fn) => {
  try { await fn(); pass += 1; console.log('PASS', name) } catch (e) {
    fail += 1; console.log('FAIL', name, e.message)
  }
}
const tenseIssues = (text, expected) =>
  checkBulletTense(text, expected).filter((i) => i.type === 'tense')
const plain = (s) => String(s).replace(/\*\*/g, '')

// ---------------------------------------------------------- tense repair --
t('tense comma secondary manages -> managed, checker passes', () => {
  const out = repairBulletTense('Built dashboards, manages weekly reporting for stakeholders.', 'past')
  assert.equal(out, 'Built dashboards, managed weekly reporting for stakeholders.')
  assert.equal(tenseIssues(out, 'past').length, 0)
})
t('tense semicolon secondary manages -> managed, checker passes', () => {
  const out = repairBulletTense('Built dashboards; manages weekly reporting for stakeholders.', 'past')
  assert.equal(out, 'Built dashboards; managed weekly reporting for stakeholders.')
  assert.equal(tenseIssues(out, 'past').length, 0)
})
t('tense comma secondary base manage -> managed', () => {
  const out = repairBulletTense('Built dashboards, manage weekly reporting for stakeholders.', 'past')
  assert.equal(out, 'Built dashboards, managed weekly reporting for stakeholders.')
  assert.equal(tenseIssues(out, 'past').length, 0)
})
t('tense gerund opener present Building -> Build', () => {
  const out = repairBulletTense('Building dashboards for stakeholders in SQL.', 'present')
  assert.equal(out, 'Build dashboards for stakeholders in SQL.')
  assert.equal(tenseIssues(out, 'present').length, 0)
})
t('tense gerund opener past Building -> Built', () => {
  const out = repairBulletTense('Building dashboards for stakeholders in SQL.', 'past')
  assert.equal(out, 'Built dashboards for stakeholders in SQL.')
  assert.equal(tenseIssues(out, 'past').length, 0)
})
t('tense gerund opener Reconciling -> Reconcile (present)', () => {
  const out = repairBulletTense('Reconciling claims data for monthly close.', 'present')
  assert.equal(out, 'Reconcile claims data for monthly close.')
  assert.equal(tenseIssues(out, 'present').length, 0)
})
t('tense reconciled: Reconcile opener -> Reconciled (past)', () => {
  const out = repairBulletTense('Reconcile claims data across payer systems.', 'past')
  assert.equal(out, 'Reconciled claims data across payer systems.')
  assert.equal(tenseIssues(out, 'past').length, 0)
})
t('tense reconciles secondary -> reconciled', () => {
  const out = repairBulletTense('Built reports and reconciles claims data monthly.', 'past')
  assert.equal(out, 'Built reports and reconciled claims data monthly.')
  assert.equal(tenseIssues(out, 'past').length, 0)
})
t('tense manages opener -> Managed (third-person -s to past)', () => {
  const out = repairBulletTense('Manages weekly reporting for stakeholders.', 'past')
  assert.equal(out, 'Managed weekly reporting for stakeholders.')
  assert.equal(tenseIssues(out, 'past').length, 0)
})
t('tense third-person chain reconciles/validates/audits -> past', () => {
  const out = repairBulletTense('Reconciles claims, validates extracts, and audits payer files.', 'past')
  assert.equal(out, 'Reconciled claims, validated extracts, and audited payer files.')
  assert.equal(tenseIssues(out, 'past').length, 0)
})
t('tense domain verbs adjudicates/enrolls -> past', () => {
  const out = repairBulletTense('Adjudicates claims and enrolls providers in the payer network.', 'past')
  assert.equal(out, 'Adjudicated claims and enrolled providers in the payer network.')
  assert.equal(tenseIssues(out, 'past').length, 0)
})
t('tense flagged secondary gerund present: and reducing -> and reduce', () => {
  const out = repairBulletTense('Automate reports and reducing manual effort for teams.', 'present')
  assert.equal(out, 'Automate reports and reduce manual effort for teams.')
  assert.equal(tenseIssues(out, 'present').length, 0)
})
t('tense participle clause comma reducing untouched both tenses', () => {
  const past = 'Automated reports, reducing manual effort by 20%.'
  assert.equal(repairBulletTense(past, 'past'), past)
  const present = 'Build dashboards, validating data quality and bringing errors down.'
  assert.equal(repairBulletTense(present, 'present'), present)
  assert.equal(tenseIssues(present, 'present').length, 0)
})
t('tense infinitive chains untouched', () => {
  const a = repairBulletTense('Build dashboards to improve accuracy and support recommendations.', 'past')
  assert.equal(a, 'Built dashboards to improve accuracy and support recommendations.')
  const b = 'Built dashboards to capture requirements, prepare BRDs, and define mappings.'
  assert.equal(repairBulletTense(b, 'past'), b)
})
t('tense skip guards: acronyms, hyphenated adjectives, noun use, parenthetical steps', () => {
  const cases = [
    'Managed DEV, SIT and UAT releases with Git in a 3-person team, contributing to a 30% reduction.',
    'Built JWT-based auth and role-based access controls.',
    'Prepare analyses and reports in Tableau for leaders.',
    'Built LangGraph workflow (retrieve, check relevance, generate, fall back) for support tickets.',
  ]
  for (const c of cases) {
    const expected = c.startsWith('Prepare') ? 'past' : 'past'
    const out = repairBulletTense(c, expected)
    assert.equal(tenseIssues(out, expected).length, 0, `${c} -> ${out}`)
  }
  assert.ok(repairBulletTense(cases[2], 'past').includes('reports in Tableau'))
  assert.ok(repairBulletTense(cases[3], 'past').includes('(retrieve, check relevance'))
})
t('tense unknown verb never guessed; checker still flags (ship gate backstop)', () => {
  const out = repairBulletTense('Zorps dashboards weekly for stakeholder teams.', 'past')
  assert.equal(out, 'Zorps dashboards weekly for stakeholder teams.')
  assert.ok(tenseIssues(out, 'past').length > 0)
})
t('tense repair idempotent', () => {
  const once = repairBulletTense('Manages reporting, validates extracts and building dashboards.', 'past')
  assert.equal(repairBulletTense(once, 'past'), once)
  assert.equal(tenseIssues(once, 'past').length, 0)
})

// ------------------------------------------------------------- bolding --
t('bolding cap max 2 spans, priority % result > scale > tool', () => {
  const input = 'Cut manual reporting time by **27%** using **SQL** and **Power BI** dashboards for **12 teams** across regions.'
  const { text } = calibrateBolding(input)
  assert.ok(text.includes('**27%**'), text)
  assert.ok(text.includes('**12 teams**'), text)
  assert.ok(!text.includes('**SQL**') && !text.includes('**Power BI**'), text)
  assert.equal(boldingCapStats(text).spans, 2)
  assert.equal(plain(text), plain(input))
})
t('bolding cap total bold chars <=18% of bullet', () => {
  const input = 'Built **Power BI** dashboards and **Tableau** reports for claims operations teams weekly.'
  const { text } = calibrateBolding(input)
  const stats = boldingCapStats(text)
  assert.ok(stats.ok, JSON.stringify(stats))
  assert.ok(stats.ratio <= 0.18, JSON.stringify(stats))
  assert.equal(plain(text), plain(input))
})
t('bolding single % result may exceed 18% alone, then no more spans', () => {
  const input = 'Reduced claim denials by **27% across payer operations teams** using **SQL** checks.'
  const { text } = calibrateBolding(input)
  assert.ok(text.includes('**27% across payer operations teams**'), text)
  assert.ok(!text.includes('**SQL**'), text)
  assert.equal(boldingCapStats(text).spans, 1)
  assert.ok(boldingCapStats(text).ok)
  assert.equal(plain(text), plain(input))
})
t('bolding invalid filler span and unbalanced markers off, text kept', () => {
  assert.equal(calibrateBolding('Built **led** dashboards for teams.').text,
    'Built led dashboards for teams.')
  assert.equal(calibrateBolding('Built **SQL** dashboards **unbalanced here.').text,
    'Built SQL dashboards unbalanced here.')
  assert.equal(calibrateBolding('No bolding in this bullet at all.').changed, false)
})
t('bolding cap idempotent', () => {
  const once = calibrateBolding('Cut time by **27%** using **SQL** and **Power BI** for **12 teams** in regions.').text
  assert.equal(calibrateBolding(once).text, once)
})

// ---------------------------------------------------------------- audit --
const auditBullets = [
  { bulletId: 'a1', rewritten: 'Cut manual reporting time by 27% using SQL extracts for stakeholder teams.',
    addedMetrics: ['27% manual reporting time reduction'], metricStatus: 'suggested_unverified', addedKeywords: [] },
  { bulletId: 'a2', rewritten: 'Built dashboards for claims operations teams using Power BI reporting views.',
    addedMetrics: ['50% faster reporting', '1000 records processed'], metricStatus: 'suggested_unverified', addedKeywords: [] },
  { bulletId: 'a3', rewritten: 'Built dashboards for claims operations teams using Power BI reporting views.',
    addedMetrics: [], metricStatus: 'none', addedKeywords: [] },
]
const auditWall = { Data: ['SQL', 'Power BI', 'Tableau'], Domain: ['Snowflake', 'Claims'] }
t('audit counts: total/resultFirst/tool/metric size/round padding/bolding', () => {
  const audit = auditRefinement(auditBullets,
    'Data Analyst in healthcare claims using SQL. Cut manual reporting time for stakeholders.', auditWall)
  assert.equal(audit.totalBullets, 3)
  assert.equal(audit.resultFirst, 1)
  assert.ok(audit.toolInSecondHalfOrNamed >= 1, JSON.stringify(audit))
  assert.equal(audit.suggestedPercentTotal, 2)
  assert.equal(audit.metricSizeOk, 1) // 27% in 5-35 band
  assert.equal(audit.metricSizeFlagged, 1) // 50% > 35
  assert.equal(audit.roundPaddingCount, 2) // exactly 50 and exactly 1000
  assert.equal(audit.boldingOk, 3)
  assert.equal(audit.summary.toolInFirstSentence, true)
  assert.equal(audit.summary.strengthInFirstTwoSentences, true)
})
t('audit skillsProvenFirst per category', () => {
  const audit = auditRefinement(auditBullets, '', auditWall)
  assert.equal(audit.skillsProvenFirst.Data.provenFirst, true)
  assert.equal(audit.skillsProvenFirst.Data.provenCount, 2)
  // Snowflake unproven sits before proven Claims: not proven-first.
  assert.equal(audit.skillsProvenFirst.Domain.provenFirst, false)
  assert.equal(audit.skillsProvenFirstCategories, 1)
})
t('audit nearDuplicatePairs counts identical bullets', () => {
  const audit = auditRefinement(auditBullets, '', auditWall)
  assert.equal(audit.nearDuplicatePairs, 1)
  assert.equal(audit.nearDuplicatePairList[0].a, 'a2')
  assert.equal(audit.nearDuplicatePairList[0].b, 'a3')
})

// ------------------------------------------------------- dedupe tails --
const tailEarlier = { bulletId: 'd1', rewritten: 'Cut reporting time by 27% using SQL extracts, improving data quality for stakeholder reporting.',
  addedMetrics: ['27% reporting time reduction'], metricStatus: 'suggested_unverified', addedKeywords: ['SQL'] }
t('dedupe repeated tail trimmed, pointer stays, bullet count unchanged', () => {
  const later = { bulletId: 'd2', rewritten: 'Built Power BI dashboards for claims operations, improving data quality for stakeholder reporting.',
    addedMetrics: [], metricStatus: 'none', addedKeywords: [] }
  const { bullets, changes } = dedupeRepeatedTails([tailEarlier, later])
  assert.equal(bullets.length, 2)
  assert.equal(bullets[0].rewritten, tailEarlier.rewritten)
  assert.equal(bullets[1].rewritten, 'Built Power BI dashboards for claims operations.')
  assert.equal(changes.length, 1)
  assert.equal(changes[0].type, 'repeated_tail_trimmed')
  // Idempotent: second run trims nothing.
  assert.equal(dedupeRepeatedTails(bullets).changes.length, 0)
})
t('dedupe never trims unique number in tail', () => {
  const later = { bulletId: 'd2', rewritten: 'Built Power BI dashboards for claims, improving data quality for 40 stakeholder teams.',
    addedMetrics: [], metricStatus: 'none', addedKeywords: [] }
  const earlier = { bulletId: 'd1', rewritten: 'Cut reporting time using SQL extracts, improving data quality for 40 stakeholder teams.',
    addedMetrics: [], metricStatus: 'none', addedKeywords: [] }
  const { bullets, changes } = dedupeRepeatedTails([earlier, later])
  assert.equal(changes.length, 0)
  assert.equal(bullets[1].rewritten, later.rewritten)
})
t('dedupe never trims declared keyword or declared metric in tail', () => {
  const tail = 'improving data quality for stakeholder reporting'
  const kwLater = { bulletId: 'd2', rewritten: `Built dashboards for claims operations, ${tail} with Tableau.`,
    addedMetrics: [], metricStatus: 'none', addedKeywords: ['Tableau'] }
  const kwEarlier = { bulletId: 'd1', rewritten: `Cut reporting time using SQL extracts, ${tail} with Tableau.`,
    addedMetrics: [], metricStatus: 'none', addedKeywords: [] }
  assert.equal(dedupeRepeatedTails([kwEarlier, kwLater]).changes.length, 0)
  const metricLater = { bulletId: 'd2', rewritten: 'Built dashboards for claims operations, cutting errors by 27% for stakeholder teams.',
    addedMetrics: ['27% error reduction'], metricStatus: 'suggested_unverified', addedKeywords: [] }
  const metricEarlier = { bulletId: 'd1', rewritten: 'Automated SQL extracts for reporting, cutting errors by 27% for stakeholder teams.',
    addedMetrics: [], metricStatus: 'none', addedKeywords: [] }
  assert.equal(dedupeRepeatedTails([metricEarlier, metricLater]).changes.length, 0)
})
t('dedupe never deletes bullet: whole-duplicate and short head stay', () => {
  const dup = { bulletId: 'd2', rewritten: tailEarlier.rewritten, addedMetrics: [], metricStatus: 'none', addedKeywords: [] }
  const out1 = dedupeRepeatedTails([tailEarlier, dup])
  assert.equal(out1.bullets.length, 2)
  assert.equal(out1.bullets[1].rewritten, dup.rewritten)
  const short = { bulletId: 'd3', rewritten: 'Built dashboards, improving data quality for stakeholder reporting.',
    addedMetrics: [], metricStatus: 'none', addedKeywords: [] }
  const out2 = dedupeRepeatedTails([tailEarlier, short])
  assert.equal(out2.bullets[1].rewritten, short.rewritten)
})

// ----------------------------------------------------- metric size guard --
const metricBullet = (over = {}) => ({
  bulletId: 'm1',
  rewritten: 'Cut manual reporting time by 45% using SQL extracts for stakeholder teams.',
  original: 'Automated SQL extracts for stakeholder reporting.',
  addedMetrics: ['45% manual reporting time reduction'],
  metricStatus: 'suggested_unverified',
  metricBasis: 'Suggested metric "45% manual reporting time reduction" sized to weekly scope; swap in the real number if better.',
  metricVerify: 'Verify "45% manual reporting time reduction" before sending.',
  metricDefend: 'Explain the scope and period behind "45% manual reporting time reduction".',
  metricInterviewQuestion: 'How did you measure "45% manual reporting time reduction"?',
  addedKeywords: ['SQL'],
  ...over,
})
t('metric 45% rescaled to non-round 24-32, declaration+text+prep updated, metric retained', () => {
  const { bullets, changes } = calibrateSuggestedPercentSize([metricBullet()])
  const b = bullets[0]
  assert.equal(changes.length, 1)
  assert.ok(changes[0].to >= 24 && changes[0].to <= 32, JSON.stringify(changes))
  assert.ok(![25, 30].includes(changes[0].to), 'non-round')
  assert.ok(b.rewritten.includes(`${changes[0].to}%`), b.rewritten)
  assert.ok(!b.rewritten.includes('45%'), b.rewritten)
  assert.equal(b.addedMetrics.length, 1)
  assert.ok(b.addedMetrics[0].includes(`${changes[0].to}%`), b.addedMetrics[0])
  assert.ok(b.metricBasis.includes('Size calibrated from 45%'), b.metricBasis)
  assert.ok(b.metricBasis.includes('swap in the real number'), 'basis kept intact')
  assert.ok(b.metricVerify.includes(`${changes[0].to}%`), b.metricVerify)
  assert.ok(b.metricDefend.includes(`${changes[0].to}%`), b.metricDefend)
  assert.equal(b.metricStatus, 'suggested_unverified')
  // Deterministic: same bulletId, same calibrated value; idempotent.
  const again = calibrateSuggestedPercentSize([metricBullet()])
  assert.equal(again.changes[0].to, changes[0].to)
  assert.equal(calibrateSuggestedPercentSize(bullets).changes.length, 0)
})
t('metric band edges: 36% and 50% rescale, 35% untouched', () => {
  for (const [value, shouldRescale] of [[36, true], [50, true], [35, false]]) {
    const b = metricBullet({
      bulletId: `edge${value}`,
      rewritten: `Cut manual reporting time by ${value}% using SQL extracts for teams.`,
      addedMetrics: [`${value}% manual reporting time reduction`],
      metricBasis: `Basis ${value}% swap verify defend scope period source.`,
    })
    const { bullets, changes } = calibrateSuggestedPercentSize([b])
    assert.equal(changes.length, shouldRescale ? 1 : 0, `${value}%`)
    if (!shouldRescale) assert.ok(bullets[0].rewritten.includes('35%'))
  }
})
t('metric tiny 2% raised to non-round 6-9; 3% untouched', () => {
  const tiny = metricBullet({
    bulletId: 'tiny1',
    rewritten: 'Cut manual reporting time by 2% using SQL extracts for teams.',
    addedMetrics: ['2% manual reporting time reduction'],
    metricBasis: 'Basis 2% swap verify defend scope period source.',
  })
  const { bullets, changes } = calibrateSuggestedPercentSize([tiny])
  assert.equal(changes.length, 1)
  assert.ok(changes[0].to >= 6 && changes[0].to <= 9, JSON.stringify(changes))
  assert.ok(bullets[0].rewritten.includes(`${changes[0].to}%`))
  const three = metricBullet({
    bulletId: 'tiny2',
    rewritten: 'Cut manual reporting time by 3% using SQL extracts for teams.',
    addedMetrics: ['3% manual reporting time reduction'],
    metricBasis: 'Basis 3% swap verify defend scope period source.',
  })
  assert.equal(calibrateSuggestedPercentSize([three]).changes.length, 0)
})
t('metric >50% untouched (existing guard blocks, no silent rescale)', () => {
  const b = metricBullet({
    bulletId: 'big1',
    rewritten: 'Cut turnaround by 60% using Python automation for claims teams.',
    addedMetrics: ['60% turnaround reduction'],
    metricBasis: 'Basis 60% swap verify defend scope period source.',
  })
  const { bullets, changes } = calibrateSuggestedPercentSize([b])
  assert.equal(changes.length, 0)
  assert.equal(bullets[0].rewritten, b.rewritten)
  assert.deepEqual(bullets[0].addedMetrics, ['60% turnaround reduction'])
})
t('metric verified number untouched while suggested rescaled in same bullet', () => {
  const b = metricBullet({
    bulletId: 'ver1',
    rewritten: 'Verified accuracy improved by 22% and manual effort fell by 45% using SQL checks.',
    original: 'Accuracy improved by 22% with SQL checks.',
  })
  const { bullets } = calibrateSuggestedPercentSize([b])
  assert.ok(bullets[0].rewritten.includes('22%'), bullets[0].rewritten)
  assert.ok(!bullets[0].rewritten.includes('45%'), bullets[0].rewritten)
})
t('metric original same percent never touched; non-suggested status untouched', () => {
  const originalSame = metricBullet({
    bulletId: 'ver2',
    original: 'Cut manual reporting time by 45% using SQL extracts.',
  })
  assert.equal(calibrateSuggestedPercentSize([originalSame]).changes.length, 0)
  const notSuggested = metricBullet({ bulletId: 'ver3', metricStatus: 'none' })
  assert.equal(calibrateSuggestedPercentSize([notSuggested]).changes.length, 0)
  const noStatus = metricBullet({ bulletId: 'ver4', metricStatus: undefined })
  assert.equal(calibrateSuggestedPercentSize([noStatus]).changes.length, 0)
})
t('metric level percent 45% coverage untouched (not a result size)', () => {
  const b = metricBullet({
    bulletId: 'lvl1',
    rewritten: 'Built SQL checks reaching 45% coverage of payer claims extracts weekly.',
    addedMetrics: ['45% coverage of payer claims'],
    metricBasis: 'Basis 45% coverage swap verify defend scope period source.',
  })
  assert.equal(calibrateSuggestedPercentSize([b]).changes.length, 0)
})

// --------------------------------------------------------- duty openers --
t('duty Responsible for + gerund -> verb, tense-aware', () => {
  assert.equal(
    repairDutyOpenerText('Responsible for managing weekly claims reporting.', { isCurrentRole: true }).text,
    'Manage weekly claims reporting.')
  assert.equal(
    repairDutyOpenerText('Responsible for managing weekly claims reporting.', { isCurrentRole: false }).text,
    'Managed weekly claims reporting.')
})
t('duty Responsible for + noun -> Handle/Handled, never Own', () => {
  assert.equal(
    repairDutyOpenerText('Responsible for weekly claims reporting for payers.', { isCurrentRole: true }).text,
    'Handle weekly claims reporting for payers.')
  assert.equal(
    repairDutyOpenerText('Responsible for weekly claims reporting for payers.', { isCurrentRole: false }).text,
    'Handled weekly claims reporting for payers.')
})
t('duty Tasked with + gerund -> verb; + noun left (completion unsafe)', () => {
  assert.equal(
    repairDutyOpenerText('Tasked with validating payer extracts monthly.', { isCurrentRole: false }).text,
    'Validated payer extracts monthly.')
  assert.equal(
    repairDutyOpenerText('Tasked with migration planning for payer systems.', { isCurrentRole: false }).changed,
    false)
})
t('duty Worked on + deliverable -> Develop/Developed; non-deliverable left', () => {
  assert.equal(
    repairDutyOpenerText('Worked on SQL dashboards for claims teams.', { isCurrentRole: true }).text,
    'Develop SQL dashboards for claims teams.')
  assert.equal(
    repairDutyOpenerText('Worked on SQL dashboards for claims teams.', { isCurrentRole: false }).text,
    'Developed SQL dashboards for claims teams.')
  assert.equal(
    repairDutyOpenerText('Worked on stakeholder meetings for claims teams.', { isCurrentRole: false }).changed,
    false)
})
t('duty Helped with: deliverable left for ladder, other noun -> Supported, gerund left', () => {
  assert.equal(
    repairDutyOpenerText('Helped with SQL dashboards for claims teams.', { isCurrentRole: false }).changed,
    false)
  assert.equal(
    repairDutyOpenerText('Helped with stakeholder meetings for claims teams.', { isCurrentRole: false }).text,
    'Supported stakeholder meetings for claims teams.')
  assert.equal(
    repairDutyOpenerText('Helped with building SQL dashboards for claims.', { isCurrentRole: false }).changed,
    false)
})

// ------------------------------------------------------ USP invariants --
t('USP combined pass: wall/metrics/pointers/keywords retained, idempotent, input unmutated', () => {
  const bullets = [
    metricBullet({ bulletId: 'u1', isCurrentRole: false,
      rewritten: 'Cut manual reporting time by 45% using SQL extracts, improving data quality for stakeholder reporting.' }),
    { bulletId: 'u2', rewritten: 'Responsible for building Power BI dashboards for claims, improving data quality for stakeholder reporting.',
      original: 'Built Power BI dashboards for claims.', addedMetrics: [], metricStatus: 'none',
      addedKeywords: ['Power BI'], isCurrentRole: false },
    { bulletId: 'u3', rewritten: 'Verified accuracy improved by 22% with SQL validation checks for payer claims.',
      original: 'Accuracy improved by 22% with SQL checks.', addedMetrics: [], metricStatus: 'none',
      addedKeywords: [], isCurrentRole: false },
  ]
  const wall = { Data: ['SQL', 'Power BI', 'Tableau'] }
  const wallCountBefore = Object.values(wall).flat().length
  const snapshot = JSON.stringify({ bullets, wall })
  const { bullets: out, audit } = applyRefinementGuards(bullets, {
    summary: 'Data Analyst in healthcare claims using SQL. Cut manual reporting time.',
    categorizedSkills: wall,
  })
  assert.equal(JSON.stringify({ bullets, wall }), snapshot, 'input mutated')
  assert.equal(Object.values(wall).flat().length, wallCountBefore, 'wall count changed')
  assert.equal(out.length, bullets.length, 'pointer deleted')
  assert.deepEqual(out.map((b) => b.bulletId), ['u1', 'u2', 'u3'])
  const metricsBefore = bullets.flatMap((b) => b.addedMetrics || []).length
  const metricsAfter = out.flatMap((b) => b.addedMetrics || []).length
  assert.equal(metricsAfter, metricsBefore, 'suggested metric dropped')
  assert.ok(out[0].rewritten.includes('SQL'), 'JD keyword proof dropped')
  assert.ok(out[1].rewritten.includes('Power BI'), 'JD keyword proof dropped')
  assert.ok(!out[1].rewritten.startsWith('Responsible for'), out[1].rewritten)
  assert.ok(out[2].rewritten.includes('22%'), 'verified number touched')
  assert.equal(audit.totalBullets, 3)
  const second = applyRefinementGuards(out, { categorizedSkills: wall })
  assert.equal(second.changes.length, 0, JSON.stringify(second.changes))
  assert.deepEqual(second.bullets, out)
})

// ------------------------------------------------- result-first swap --
const numbersOf = (s) => (String(s).match(/\d[\d,.]*\+?%?/g) || []).sort()
t('swap past role: result front, duty clause whole after semicolon, audit counts it', () => {
  const input = 'Built SQL dashboards for claims teams, reducing manual reporting effort by 27%.'
  const r = repairResultFirstText(input, { isCurrentRole: false })
  assert.equal(r.changed, true)
  assert.equal(r.text, 'Reduced manual reporting effort by 27%; built SQL dashboards for claims teams.')
  assert.deepEqual(numbersOf(r.text), numbersOf(input), 'number dropped')
  assert.ok(r.text.includes('SQL') && r.text.includes('claims teams'), 'keyword dropped')
  assert.equal(auditRefinement([{ rewritten: r.text }]).resultFirst, 1)
  assert.equal(tenseIssues(r.text, 'past').length, 0, r.text)
  // Idempotent: already result-first, second pass unchanged.
  assert.equal(repairResultFirstText(r.text, { isCurrentRole: false }).changed, false)
})
t('swap current role: present base verb, head opener lowercased', () => {
  const r = repairResultFirstText(
    'Build SQL dashboards for claims teams, reducing manual reporting effort by 27%.',
    { isCurrentRole: true })
  assert.equal(r.text, 'Reduce manual reporting effort by 27%; build SQL dashboards for claims teams.')
  assert.equal(tenseIssues(r.text, 'present').length, 0, r.text)
  assert.equal(repairResultFirstText(r.text, { isCurrentRole: true }).changed, false)
})
t('swap gerund duty clause joins with by-gerund, no coordinated finite', () => {
  const r = repairResultFirstText(
    'Building SQL dashboards for claims teams, reducing manual reporting effort by 27%.',
    { isCurrentRole: false })
  assert.equal(r.text,
    'Reduced manual reporting effort by 27% by building SQL dashboards for claims teams.')
  assert.equal(repairResultFirstText(r.text, { isCurrentRole: false }).changed, false)
  const unsafe = 'Building SQL dashboards and trained claims teams, reducing errors by 20%.'
  assert.equal(repairResultFirstText(unsafe, { isCurrentRole: false }).text, unsafe)
})
t('swap outcome noun without number; resulting in / leading to keep connector', () => {
  assert.equal(
    repairResultFirstText('Built dashboards, improving data quality for stakeholder reporting.',
      { isCurrentRole: false }).text,
    'Improved data quality for stakeholder reporting; built dashboards.')
  assert.equal(
    repairResultFirstText('Built pipelines, resulting in a 27% reduction in claim errors.',
      { isCurrentRole: false }).text,
    'Resulted in a 27% reduction in claim errors; built pipelines.')
  assert.equal(
    repairResultFirstText('Build pipelines, leading to improved accuracy across payer claims.',
      { isCurrentRole: true }).text,
    'Lead to improved accuracy across payer claims; build pipelines.')
  const achieved = repairResultFirstText(
    'Built validation checks, achieving compliance across payer claims.',
    { isCurrentRole: false })
  assert.equal(achieved.text,
    'Achieved compliance across payer claims; built validation checks.')
  assert.equal(auditRefinement([{ rewritten: achieved.text }]).resultFirst, 1,
    'audit must count swapped achieved/outcome-noun bullet')
})
t('swap multi-segment head and result list move whole, bold spans verbatim', () => {
  const input = 'Optimize React applications with lazy loading, code splitting, and reusable components, cutting page load times across enterprise applications.'
  const r = repairResultFirstText(input, { isCurrentRole: true })
  assert.equal(r.text,
    'Cut page load times across enterprise applications; optimize React applications with lazy loading, code splitting, and reusable components.')
  const bold = repairResultFirstText(
    'Built **SQL** dashboards for claims teams, reducing errors by **27%**.',
    { isCurrentRole: false })
  assert.equal(bold.text, 'Reduced errors by **27%**; built **SQL** dashboards for claims teams.')
  assert.deepEqual(numbersOf(bold.text), ['27%'])
})
t('swap unsafe cases left exactly unchanged', () => {
  const unsafe = [
    // First clause already carries scope number / outcome.
    'Built dashboards for 12 claims teams, reducing errors by 20%.',
    'Built dashboards in 2023, reducing errors for claims teams.',
    'Cut reporting time by 20%, reducing errors for claims teams.',
    'Reduced errors by 20%; built dashboards for claims teams.',
    // Result clause is a deliverable, no number/outcome noun.
    'Built dashboards, delivering weekly reports for stakeholders.',
    'Built dashboards, enabling stakeholder reporting for claims teams.',
    // Trailing relative / independent clause would reattach wrongly.
    'Built dashboards, reducing errors, which stakeholders reviewed weekly.',
    'Built dashboards, reducing errors by 20%, and trained claims analysts.',
    // Unknown opener, unbalanced clause, second sentence.
    'SQL dashboards for claims teams, reducing errors by 20%.',
    'Built dashboards (claims, denials, reducing errors by 20%.',
    'Built dashboards for claims teams. Reducing errors by 20% for stakeholders.',
    // Purpose/simultaneous clause is not a result clause start;
    // bare "and <marker>" is a compound noun, not a clause.
    'Built dashboards while reducing errors by 20% for claims teams.',
    'Built budgeting and saving tools for claims teams.',
    'Built dashboards for reducing errors across claims teams.',
    // Result clause with no object.
    'Built dashboards, reducing by 20% across claims teams.',
  ]
  for (const input of unsafe) {
    const r = repairResultFirstText(input, { isCurrentRole: false })
    assert.equal(r.changed, false, `${input} -> ${r.text} (${r.reason})`)
    assert.equal(r.text, input)
  }
})
t('swap combined pass: metric retained, wall/pointers unchanged, idempotent', () => {
  const bullets = [
    { bulletId: 's1', isCurrentRole: false, section: 'experience',
      rewritten: 'Built SQL dashboards for claims teams, reducing manual reporting effort by 45%.',
      original: 'Built SQL dashboards for claims teams.',
      addedMetrics: ['45% manual reporting effort reduction'],
      metricStatus: 'suggested_unverified',
      metricBasis: 'Suggested metric 45% manual reporting effort reduction sized to scope; swap in real number.',
      addedKeywords: ['SQL'] },
    { bulletId: 's2', isCurrentRole: true, section: 'experience',
      rewritten: 'Build Power BI dashboards for claims teams, improving data quality for stakeholders.',
      original: 'Build Power BI dashboards for claims teams.',
      addedMetrics: [], metricStatus: 'none', addedKeywords: ['Power BI'] },
  ]
  const wall = { Data: ['SQL', 'Power BI', 'Tableau'] }
  const first = applyRefinementGuards(bullets, { categorizedSkills: wall })
  assert.equal(first.bullets.length, 2, 'pointer deleted')
  assert.ok(first.changes.some((c) => c.type === 'result_first_swapped'))
  assert.equal(first.audit.resultFirst, 2, JSON.stringify(first.audit))
  assert.equal(first.bullets[0].addedMetrics.length, 1, 'suggested metric dropped')
  assert.ok(!first.bullets[0].rewritten.includes('45%'), 'percent not calibrated')
  assert.ok(first.bullets[0].rewritten.startsWith('Reduced manual reporting effort by '),
    first.bullets[0].rewritten)
  assert.ok(first.bullets[0].rewritten.includes('built SQL dashboards'), 'duty clause dropped')
  assert.ok(first.bullets[1].rewritten.startsWith('Improve data quality'),
    first.bullets[1].rewritten)
  assert.equal(Object.values(wall).flat().length, 3, 'wall changed')
  const second = applyRefinementGuards(first.bullets, { categorizedSkills: wall })
  assert.equal(second.changes.length, 0, JSON.stringify(second.changes))
  assert.deepEqual(second.bullets, first.bullets)
  // Order helper alone is idempotent too.
  assert.equal(repairResultFirstOrder(first.bullets).changes.length, 0)
})

// ------------------------------------------- audit skills definitions --
t('audit parenthetical skill proven via base; zero-proof category vacuous + reported', () => {
  const bullets = [
    { bulletId: 'p1', rewritten: 'Built SQL extracts and Power BI dashboards for claims teams.' },
  ]
  const wall = {
    Data: ['SQL (CTEs, Window Functions)', 'Power BI (DAX)', 'Tableau'],
    Tools: ['Visio', 'Miro'],
    Mixed: ['Snowflake', 'SQL (CTEs)'],
  }
  const audit = auditRefinement(bullets, '', wall)
  assert.equal(audit.skillsProvenFirst.Data.provenCount, 2)
  assert.equal(audit.skillsProvenFirst.Data.provenFirst, true)
  assert.equal(audit.skillsProvenFirst.Tools.provenCount, 0)
  assert.equal(audit.skillsProvenFirst.Tools.provenFirst, true, 'vacuous provenFirst')
  assert.equal(audit.skillsProvenFirst.Mixed.provenFirst, false,
    'unproven before proven still fails ordering')
  assert.equal(audit.categoriesWithNoProof, 1)
  assert.equal(audit.skillsProvenFirstCategories, 2)
})

t('relabel parenthetical proven via base sorts proven-first, audit agrees', () => {
  const wall = { Data: ['Tableau', 'SQL (CTEs, Window Functions)', 'Snowflake'] }
  const relabel = relabelSkillsWall(wall, { provenSkills: ['SQL'] })
  assert.deepEqual(relabel.categorizedSkills.Data,
    ['SQL (CTEs, Window Functions)', 'Tableau', 'Snowflake'])
  assert.equal(relabel.countBefore, relabel.countAfter)
  const audit = auditRefinement(
    [{ rewritten: 'Built SQL extracts for claims teams.' }], '',
    relabel.categorizedSkills)
  assert.equal(audit.skillsProvenFirst.Data.provenFirst, true)
  assert.equal(audit.categoriesWithNoProof, 0)
})

// ------------------------------------------------ summary specificity --
t('summary specific 4 sentences, tools beyond first-three: never rebuilt, strength kept', () => {
  const summary = 'Healthcare Data Analyst with 5 years in payer claims reporting using SQL and Python for monthly leadership reviews. Cut manual reporting effort for stakeholder teams. Partnered with operations on denial trends. Mentored junior analysts on data quality checks.'
  const r = repairSummarySpecificity({
    summary, targetRole: 'Healthcare Data Analyst', verifiedYoe: '5 years',
    originalSummary: summary, originalBullets: [],
    // SQL/Python sit beyond the first three proven tools.
    provenTools: ['Tableau', 'Excel', 'Snowflake', 'SQL', 'Python'],
    suggestedMetrics: [],
  })
  assert.equal(r.rebuilt, false)
  assert.equal(r.summary, summary)
  assert.ok(!r.issues.includes('fewer_than_two_proven_tools'), JSON.stringify(r.issues))
  const audit = auditRefinement([], r.summary, {})
  assert.equal(audit.summary.sentences, 4)
  assert.equal(audit.summary.strengthInFirstTwoSentences, true)
})
t('summary specific with one proven tool: second inserted, sentences kept', () => {
  const summary = 'Healthcare Data Analyst in payer claims reporting using SQL for monthly leadership reviews. Cut manual reporting effort for stakeholder teams. Partnered with operations on denial trends.'
  const r = repairSummarySpecificity({
    summary, targetRole: 'Healthcare Data Analyst',
    provenTools: ['SQL', 'Python'], suggestedMetrics: [],
  })
  assert.equal(r.rebuilt, false)
  assert.ok(r.issues.includes('fewer_than_two_proven_tools'))
  assert.ok(r.summary.includes('using SQL and Python for monthly'), r.summary)
  assert.equal(r.summary.split(/(?<=[.!?])\s+/).length, 3, r.summary)
  assert.ok(r.summary.includes('Cut manual reporting effort'), 'strength sentence dropped')
  // Idempotent: second pass finds two proven tools, changes nothing.
  const again = repairSummarySpecificity({
    summary: r.summary, targetRole: 'Healthcare Data Analyst',
    provenTools: ['SQL', 'Python'], suggestedMetrics: [],
  })
  assert.equal(again.summary, r.summary)
  assert.equal(again.changed, false)
})
t('summary specific with no proven tool: proven clause appended, original kept', () => {
  const summary = 'Healthcare Data Analyst in payer claims reporting for monthly leadership reviews. Cut manual reporting effort for stakeholder teams.'
  const r = repairSummarySpecificity({
    summary, targetRole: 'Healthcare Data Analyst',
    provenTools: ['SQL', 'Python'], suggestedMetrics: [],
  })
  assert.equal(r.rebuilt, false)
  assert.ok(r.summary.startsWith(summary), r.summary)
  assert.ok(r.summary.includes('Hands-on with SQL and Python'), r.summary)
})
t('summary generic / invented-metric / no-specificity still full-rebuilds', () => {
  const evidence = {
    targetRole: 'Data Analyst', verifiedYoe: '3 years',
    originalSummary: 'Data Analyst with 3 years using SQL, Excel for payments funnel analytics.',
    originalBullets: [{ text: 'Built SQL reports weekly covering payments funnel analytics' }],
    provenTools: ['SQL', 'Excel'],
  }
  const generic = repairSummarySpecificity({
    ...evidence, summary: 'Passionate results-driven professional with proven stack in dated bullets below.',
  })
  assert.equal(generic.rebuilt, true)
  assert.ok(!/passionate|proven stack/i.test(generic.summary), generic.summary)
  const invented = repairSummarySpecificity({
    ...evidence,
    summary: 'Data Analyst in payments funnel analytics using SQL, covering 100K+ records prepared per month. Cut reporting effort for stakeholders.',
    suggestedMetrics: ['100K+ records prepared per month'],
  })
  assert.equal(invented.rebuilt, true)
  assert.ok(!invented.summary.includes('100K'), invented.summary)
  const vague = repairSummarySpecificity({
    ...evidence, summary: 'Professional seeking new opportunities in a challenging environment.',
  })
  assert.equal(vague.rebuilt, true)
  assert.ok(vague.summary.includes('SQL') && vague.summary.includes('Excel'), vague.summary)
})

t('summary specific, strength in sentence 3: moved to sentence 2, all sentences kept', () => {
  const sentences = [
    'Supply Chain Data Analyst in inventory planning using SQL and Python for monthly leadership reviews.',
    'Partnered with operations on stockout trends across regional warehouses.',
    'Cut manual planning effort for stakeholder teams.',
    'Mentored junior analysts on data quality checks.',
  ]
  const summary = sentences.join(' ')
  const r = repairSummarySpecificity({
    summary, targetRole: 'Supply Chain Data Analyst',
    originalSummary: summary, originalBullets: [],
    provenTools: ['SQL', 'Python'], suggestedMetrics: [],
  })
  assert.equal(r.rebuilt, false)
  assert.equal(r.strengthRepair, 'moved_existing_sentence')
  assert.ok(r.issues.includes('strength_not_in_first_two_sentences'))
  const outSentences = r.summary.split(/(?<=[.!?])\s+/)
  assert.deepEqual([...outSentences].sort(), [...sentences].sort(),
    'reorder only: every original sentence preserved verbatim')
  assert.equal(outSentences[1], sentences[2], 'strength sentence is now second')
  assert.equal(auditRefinement([], r.summary, {}).summary.strengthInFirstTwoSentences, true)
  const again = repairSummarySpecificity({
    summary: r.summary, targetRole: 'Supply Chain Data Analyst',
    originalSummary: summary, originalBullets: [],
    provenTools: ['SQL', 'Python'], suggestedMetrics: [],
  })
  assert.equal(again.summary, r.summary, 'idempotent')
  assert.equal(again.changed, false)
})
t('summary specific, no strength sentence (Sanjana-type): proven bullet clause inserted as sentence 2', () => {
  const sentences = [
    'Healthcare Data Analyst focused on dashboards and reporting analytics across health insurance, medical claims, and clinical operations.',
    'Experience building Power BI and Tableau dashboards that monitor KPIs across utilization, total cost of care, and quality measures.',
    'Skilled in SQL, Python, and AWS to extract, transform, and validate complex healthcare datasets.',
    'Current scope includes PMPM, HEDIS quality measures, and HIPAA.',
  ]
  const summary = sentences.join(' ')
  const originalBullets = [
    'Gather reporting requirements and translate business questions into analytical outputs, reducing report turnaround time for senior management.',
    'Automate recurring Excel reports and SQL-based reporting activities, reducing manual effort by 20%.',
    'Validate health insurance data with approximately 95% accuracy, supporting reliable reporting.',
  ]
  const r = repairSummarySpecificity({
    summary, targetRole: 'Healthcare Data Analyst',
    originalSummary: summary, originalBullets,
    provenTools: ['Power BI', 'Tableau', 'SQL', 'Python'],
    suggestedMetrics: ['20%'],
  })
  assert.equal(r.rebuilt, false)
  assert.equal(r.strengthRepair, 'inserted_proven_clause')
  const outSentences = r.summary.split(/(?<=[.!?])\s+/)
  assert.equal(outSentences.length, sentences.length + 1, 'insert only')
  assert.equal(outSentences[1], 'Reduced report turnaround time for senior management.',
    'number-free proven clause preferred over the suggested-number clause')
  assert.deepEqual(
    outSentences.filter((s) => s !== outSentences[1]), sentences,
    'every original sentence preserved in order')
  assert.ok(!r.summary.includes('20%'), 'suggested metric never enters the summary')
  assert.equal(auditRefinement([], r.summary, {}).summary.strengthInFirstTwoSentences, true)
  const again = repairSummarySpecificity({
    summary: r.summary, targetRole: 'Healthcare Data Analyst',
    originalSummary: summary, originalBullets,
    provenTools: ['Power BI', 'Tableau', 'SQL', 'Python'],
    suggestedMetrics: ['20%'],
  })
  assert.equal(again.summary, r.summary, 'idempotent')
  assert.equal(again.changed, false)
})
t('summary strength repair: suggested-number clause alone is never inserted', () => {
  const summary = 'Data Analyst in payments reporting using SQL and Python for monthly leadership reviews. Partnered with operations on funnel trends across product teams.'
  const r = repairSummarySpecificity({
    summary, targetRole: 'Data Analyst', originalSummary: summary,
    originalBullets: ['Automate recurring reports, reducing manual effort by 20%.'],
    provenTools: ['SQL', 'Python'], suggestedMetrics: ['20%'],
  })
  assert.equal(r.summary, summary, 'no safe proven clause: summary untouched')
  assert.equal(r.strengthRepair, null)
  assert.ok(r.issues.includes('strength_not_in_first_two_sentences'))
})
t('summary strength repair: duty-only bullets invent nothing', () => {
  const summary = 'Data Analyst in retail reporting using SQL and Excel for weekly trading reviews. Partnered with merchandising on seasonal ranges across store teams.'
  const r = repairSummarySpecificity({
    summary, targetRole: 'Data Analyst', originalSummary: summary,
    originalBullets: [
      'Prepare weekly trading reports in SQL for merchandising teams.',
      'Maintain Excel trackers for seasonal range planning.',
    ],
    provenTools: ['SQL', 'Excel'], suggestedMetrics: [],
  })
  assert.equal(r.summary, summary)
  assert.equal(r.strengthRepair, null)
  assert.equal(r.rebuilt, false)
})

// ------------------------------------------------- prompt + wiring proof --
t('prompt strengthening present, rule numbering sequential', () => {
  const src = fs.readFileSync(
    new URL('../agents/resume/synthesis/fullResumeRewrite.js', import.meta.url), 'utf8')
  for (const phrase of [
    'result/scope in the first clause, then the tool or named system, then scope/audience',
    '8-35% band',
    'never round padding',
    'no repeated tail phrasing across bullets',
    'Summary first sentence is target role + candidate domain + a bullet-proven tool',
    'strength lands in the first two lines',
    'proven skills first inside each group, wall count unchanged',
    'applyRefinementGuards(mapped)',
    'Refinement guards failed open',
    'refinementGuards,',
  ]) assert.ok(src.includes(phrase), `missing: ${phrase}`)
  const ruleNumbers = [...src.matchAll(/\n(\d+)\. (?:Traceable|Skills where|Metrics are|Tense per|Strong,|Preserve everything|Coverage:|Bullet engine|Alekya|Declare-or|humanRecruiter)/g)]
    .map((m) => Number(m[1]))
  assert.deepEqual(ruleNumbers, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
})

await tAsync('integration STUB writer: refinement wired into final guards, USP intact', async () => {
  const canonical = {
    summary: 'Data Analyst in healthcare claims using SQL and Power BI.',
    experiences: [{
      role: 'Data Analyst', company: 'SampleCorp', dates: 'Jan 2023 - Present', isCurrent: true,
      bullets: [
        { id: 'experience_0_b0', text: 'Managed weekly SQL reporting for stakeholder teams' },
        { id: 'experience_0_b1', text: 'Built Power BI dashboards for 12 claims teams' },
      ],
    }],
    projects: [], skills: ['SQL', 'Power BI'],
    certifications: [], achievements: [], languages: [], links: [], education: [],
  }
  const payload = {
    rewrittenSummary: 'Data Analyst in healthcare claims using SQL and Power BI. Cut manual reporting effort for stakeholder teams.',
    categorizedSkills: { Data: ['SQL', 'Power BI'] },
    certifications: [], achievements: [], languages: [], links: [], education: [], projects: [],
    humanRecruiterDiagnosis: [],
    bullets: [
      { bulletId: 'experience_0_b0',
        rewritten: 'Responsible for managing weekly SQL reporting and cutting manual effort by 45%, improving data quality for stakeholder reporting.',
        isNewAdded: false, addedMetrics: ['45% manual effort reduction'],
        metricBasis: 'Suggested metric 45% manual effort reduction sized to weekly reporting scope; swap in real number.',
        metricVerify: 'Verify 45% manual effort reduction before sending.',
        metricInterviewQuestion: 'How did you measure 45% manual effort reduction?',
        metricDefend: 'Explain scope behind 45% manual effort reduction.',
        addedKeywords: [] },
      { bulletId: 'experience_0_b1',
        rewritten: 'Build Power BI dashboards for 12 claims teams, improving data quality for stakeholder reporting.',
        isNewAdded: false, addedMetrics: [], addedKeywords: [] },
    ],
  }
  const llmGenerate = async (params) => {
    if (params.purpose === 'resume_qa_critic') {
      return { text: JSON.stringify({ verdict: 'pass', issues: [] }), actualModel: 'stub', provider: 'openrouter' }
    }
    return { text: JSON.stringify(payload), actualModel: 'stub', provider: 'openrouter' }
  }
  const out = await runFullResumeRewritePass({
    canonicalResume: canonical, targetRole: 'Data Analyst', llmGenerate,
  })
  assert.equal(out.bullets.length, 2, 'pointer deleted')
  const b0 = out.bullets.find((b) => b.bulletId === 'experience_0_b0')
  const b1 = out.bullets.find((b) => b.bulletId === 'experience_0_b1')
  assert.ok(!b0.rewritten.startsWith('Responsible for'), b0.rewritten)
  assert.ok(!b0.rewritten.includes('45%'), b0.rewritten)
  assert.equal(b0.addedMetrics.length, 1, 'suggested metric dropped')
  assert.ok(!b0.addedMetrics[0].includes('45%'), b0.addedMetrics[0])
  assert.ok(b0.metricBasis.includes('Size calibrated from 45%'), b0.metricBasis)
  assert.ok(!b1.rewritten.includes('improving data quality for stakeholder reporting'), b1.rewritten)
  assert.ok(b1.rewritten.includes('12 claims teams'), 'verified scope dropped')
  const wallCount = Object.values(out.categorizedSkills || {}).flat().length
  assert.ok(wallCount >= 2, `wall shrank: ${wallCount}`)
  assert.ok(out.qualityGate.refinementGuards, 'refinement audit missing from qualityGate')
  assert.equal(out.qualityGate.refinementGuards.audit.totalBullets, 2)
  assert.ok(out.qualityGate.refinementGuards.changes
    .some((c) => c.type === 'suggested_percent_rescaled'))
})

console.log(`\n${pass} pass / ${fail} fail`)
process.exit(fail ? 1 : 0)
