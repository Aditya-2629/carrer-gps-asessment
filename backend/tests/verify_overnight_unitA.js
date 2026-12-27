/**
 * Overnight Unit A tod-phod (25 Dec 2026, local, 0 paid).
 * Run: node backend/tests/verify_overnight_unitA.js
 *
 * Critic questions this suite tries to break:
 *  - declared skill weave still allowed (not stripped)?
 *  - undeclared skill: bullet claim gone, skill wall-only/prep-verify,
 *    never disappears, metric/proven keyword/link intact?
 *  - ownership downgrade ONLY where original proof is weak; original
 *    led/owned keeps its verb; data-subject drove is not ownership?
 *  - bolding perfect-or-off; clean X zero; project-finding noun is
 *    an outcome, never the target role?
 */
import assert from 'node:assert/strict'
import { calibrateBulletClaims } from '../agents/resume/bulletEngine/claimCalibration.js'
import { checkBulletEngine } from '../agents/resume/bulletEngine/bulletGuards.js'
import { applyProjectFindings } from '../agents/resume/bulletEngine/metricDensity.js'
import { detectOwnership } from '../agents/resume/bulletEngine/bulletParser.js'

let pass = 0, fail = 0
const check = (name, fn) => {
  try { fn(); pass++; console.log(' PASS', name) }
  catch (e) { fail++; console.log(' FAIL', name, '-', e.message) }
}
const guardTypes = (bullets, opts = {}) =>
  checkBulletEngine({ bullets, ...opts }).issues.map((i) => `${i.type}:${i.severity}`)

check('undeclared hard skill removed from bullet, wall-only+prep, metric+proven+link intact', () => {
  const bullets = [{ bulletId: 'e1', section: 'experience', isCurrentRole: true,
    original: 'Manage Power BI dashboards for leadership covering 40+ users',
    rewritten: 'Manage Power BI dashboards with DAX measures ensuring HIPAA compliance, covering 40+ users. Portfolio: https://example.com/c1.',
    addedKeywords: [], addedMetrics: ['40+ users'] }]
  const r = calibrateBulletClaims(bullets, {
    knownSkills: ['Power BI', 'DAX'], claimedSkills: ['Power BI', 'DAX'],
    targetSkills: ['HIPAA'] })
  const b = r.bullets[0]
  assert.ok(!/DAX|HIPAA/.test(b.rewritten), b.rewritten)
  assert.ok(b.rewritten.includes('Power BI') && b.rewritten.includes('40+ users') &&
    b.rewritten.includes('https://example.com/c1'), b.rewritten)
  assert.deepEqual(r.wallOnlySkills.map((w) => w.skill).sort(), ['DAX', 'HIPAA'])
  assert.equal(r.prepVerifySkills.length, 2)
  assert.ok(b.wallOnlySkills.includes('DAX') && b.prepVerifySkills.includes('HIPAA'))
  assert.ok(!guardTypes(r.bullets, { knownSkills: ['Power BI', 'DAX'] })
    .some((t) => t.startsWith('undeclared_skill_weave')), guardTypes(r.bullets).join(','))
})

check('declared weave still allowed: addedKeywords/wovenMissingSkills untouched', () => {
  const bullets = [{ bulletId: 'e1', section: 'experience', isCurrentRole: false,
    original: 'Built SQL reports for finance stakeholders',
    rewritten: 'Built SQL reports for finance stakeholders, including variance analysis in the budget tracking.',
    addedKeywords: ['Variance Analysis'], wovenMissingSkills: ['Variance Analysis'] }]
  const r = calibrateBulletClaims(bullets, {
    knownSkills: ['SQL', 'Variance Analysis'], claimedSkills: ['SQL'],
    targetSkills: ['Variance Analysis'] })
  assert.equal(r.bullets[0].rewritten, bullets[0].rewritten)
  assert.equal(r.changes.length, 0)
  assert.ok(!guardTypes(r.bullets, { knownSkills: ['SQL', 'Variance Analysis'] })
    .some((t) => t.startsWith('undeclared_skill_weave')))
})

check('invented never-claimed tool: bullet claim gone, NOT wall (no invented claim), prep-verify only', () => {
  const bullets = [{ bulletId: 'e1', section: 'experience', isCurrentRole: false,
    original: 'Built Python pipelines for reporting',
    rewritten: 'Built Python pipelines on Kubernetes for reporting, covering 25+ tables.',
    addedKeywords: [], addedMetrics: ['25+ tables'] }]
  const r = calibrateBulletClaims(bullets, {
    knownSkills: ['Python'], claimedSkills: ['Python'], targetSkills: [] })
  assert.ok(!/Kubernetes/.test(r.bullets[0].rewritten), r.bullets[0].rewritten)
  assert.ok(r.bullets[0].rewritten.includes('25+ tables'))
  assert.equal(r.wallOnlySkills.length, 0)
  assert.equal(r.prepVerifySkills[0].lane, 'invented_prep_verify_only')
})

check('generic undeclared word removed (supply chain finding shape)', () => {
  const bullets = [{ bulletId: 'p1', section: 'projects', isCurrentRole: false,
    original: 'Built a Power BI project analysing public data end to end',
    rewritten: 'Built a Power BI project analysing public data end to end, covering 45K+ rows analysed; showed supply chain analyst portfolio held up after removing outliers.',
    addedKeywords: [], addedMetrics: ['45K+ rows analysed'] }]
  const r = calibrateBulletClaims(bullets, { knownSkills: ['Power BI'], claimedSkills: ['Power BI'] })
  assert.ok(!/supply chain/i.test(r.bullets[0].rewritten), r.bullets[0].rewritten)
  assert.ok(r.bullets[0].rewritten.includes('45K+ rows'))
})

check('ownership: supported->led downgrades to Supported, contributed/unknown->led to Contributed to', () => {
  const mk = (original, rewritten) => calibrateBulletClaims(
    [{ bulletId: 'e1', section: 'experience', isCurrentRole: false, original, rewritten }],
    { knownSkills: [] }).bullets[0].rewritten
  assert.match(mk('Supported the dashboard migration with the BI team',
    'Led the dashboard migration for the BI team, covering 30+ dashboards.'),
    /^Supported the dashboard migration/)
  assert.match(mk('Contributed to the dashboard migration with the BI team',
    'Led the dashboard migration for the BI team.'),
    /^Contributed to the dashboard migration/)
  assert.match(mk('Built dashboards for the operations team',
    'Owned the dashboard programme for the operations team.'),
    /^Contributed to the dashboard programme/)
  assert.match(mk('Supported the migration', 'Co-led the migration with the BI team.'),
    /^Supported the migration/)
  assert.match(mk('Contributed to the migration', 'Sole owner of the migration programme.'),
    /^Contributor to the migration/)
})

check('ownership: original led/owned proof keeps verb (downgrade only weak proof)', () => {
  const bullets = [{ bulletId: 'e1', section: 'experience', isCurrentRole: false,
    original: 'Led the dashboard migration for the BI team',
    rewritten: 'Led the dashboard migration for the BI team, covering 30+ dashboards.' }]
  const r = calibrateBulletClaims(bullets, { knownSkills: [] })
  assert.equal(r.bullets[0].rewritten, bullets[0].rewritten)
  assert.equal(r.changes.length, 0)
})

check('ownership: data-subject drove/leading is a finding, not ownership', () => {
  assert.equal(detectOwnership(
    'Found a small share of categories and regions drove most of the sales variance').ownership, 'unknown')
  assert.equal(detectOwnership('Drove the migration programme for the BI team').ownership, 'led')
  assert.equal(detectOwnership(
    'Built reports; found one defect class drove most of the variance, and led the review').ownership, 'led')
  const types = guardTypes([{ bulletId: 'p1', section: 'projects', isCurrentRole: false,
    original: 'Built a SQL project analysing public data',
    rewritten: 'Built a SQL project analysing public data; found categories drove most of the sales variance.' }])
  assert.ok(!types.some((t) => t.startsWith('ownership_inflation')), types.join(','))
})

check('bolding perfect-or-off: tool/metric spans stay, verb/filler/unbalanced markers go, text kept', () => {
  const bullets = [
    { bulletId: 'e1', isCurrentRole: false, original: 'Built SQL reports',
      rewritten: 'Built **SQL** reports improving accuracy by **22%** for **stakeholders**.' },
    { bulletId: 'e2', isCurrentRole: false, original: 'Built reports',
      rewritten: '**Led** the **reporting work for the whole operations team** weekly.' },
    { bulletId: 'e3', isCurrentRole: false, original: 'Built SQL reports',
      rewritten: 'Built **SQL reports for leadership.' },
  ]
  const r = calibrateBulletClaims(bullets, { knownSkills: ['SQL'] })
  assert.ok(r.bullets[0].rewritten.includes('**SQL**') && r.bullets[0].rewritten.includes('**22%**'))
  assert.ok(!r.bullets[0].rewritten.includes('**stakeholders**'))
  assert.ok(!r.bullets[1].rewritten.includes('**') && r.bullets[1].rewritten.includes('reporting work'))
  assert.ok(!r.bullets[2].rewritten.includes('**') && r.bullets[2].rewritten.includes('SQL reports'))
})

check('clean X zero: bracket/$X/X% fragments removed, story+metric intact', () => {
  const bullets = [{ bulletId: 'e1', isCurrentRole: false,
    original: 'Automated ERP reporting for the operations team',
    rewritten: 'Automated ERP [name: X] reporting covering 25+ tables, improving accuracy by X% and saving $X monthly.' }]
  const r = calibrateBulletClaims(bullets, { knownSkills: ['ERP'] })
  assert.ok(!/\bX\b|\$X/.test(r.bullets[0].rewritten), r.bullets[0].rewritten)
  assert.ok(r.bullets[0].rewritten.includes('25+ tables'), r.bullets[0].rewritten)
})

check('project finding noun is outcome, never target role (FP&A/Sales/Supply shapes)', () => {
  const shapes = [
    ['FP&A Analyst Portfolio Project', 'Built a Power BI project analysing public data end to end, covering 65K+ rows analysed.'],
    ['Sales Operations Analyst Portfolio Project', 'Built a SQL project analysing public data end to end, covering 100K+ rows analysed.'],
    ['Supply Chain Analyst Portfolio Project', 'Built a Power BI project analysing public data end to end, covering 45K+ rows analysed.'],
    ['Healthcare Data Analyst Portfolio Project', 'Built a Python project analysing public data end to end, covering 40K+ rows analysed.'],
  ]
  for (const [title, text] of shapes) {
    const r = applyProjectFindings(
      [{ bulletId: 'p1', section: 'projects', company: title, rewritten: text, addedMetrics: [] }], [], {})
    const finding = r.bullets[0].suggestedFindings?.[0]?.finding || ''
    assert.ok(finding, `${title}: no finding`)
    assert.ok(!/analyst portfolio|fp&a|supply chain/i.test(finding), `${title}: ${finding}`)
    assert.ok(!/\bdrove\b/i.test(finding), `${title}: ${finding}`)
    const types = guardTypes([{ bulletId: 'p1', section: 'projects', isCurrentRole: false,
      original: text.replace(/, covering.*$/, ''), rewritten: r.bullets[0].rewritten,
      addedMetrics: r.bullets[0].addedMetrics }], { knownSkills: ['Power BI', 'SQL', 'Python'] })
    assert.ok(!types.some((t) => t.startsWith('undeclared_skill_weave') ||
      t.startsWith('ownership_inflation')), `${title}: ${types.join(',')} :: ${r.bullets[0].rewritten}`)
  }
})

check('calibration idempotent: second pass changes nothing', () => {
  const bullets = [{ bulletId: 'e1', section: 'experience', isCurrentRole: false,
    original: 'Supported Power BI reporting for leadership',
    rewritten: 'Led Power BI reporting with DAX measures for leadership, covering 40+ users.',
    addedMetrics: ['40+ users'] }]
  const opts = { knownSkills: ['Power BI', 'DAX'], claimedSkills: ['Power BI', 'DAX'] }
  const once = calibrateBulletClaims(bullets, opts)
  const twice = calibrateBulletClaims(once.bullets, opts)
  assert.equal(twice.bullets[0].rewritten, once.bullets[0].rewritten)
  assert.equal(twice.changes.length, 0)
})

console.log(`\nverify_overnight_unitA: ${pass} pass, ${fail} fail`)
process.exit(fail ? 1 : 0)
