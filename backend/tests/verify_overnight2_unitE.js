/**
 * Overnight round 2 unit E tod-phod (25 Dec 2026, local, 0 paid).
 * Run: node --import ./tests/staging-register.mjs tests/verify_overnight2_unitE.js
 * Critic questions:
 *  - generic domains (healthcare/fintech/software/supply-chain/BA)
 *    ab 'the headline result' boilerplate nahi, domain outcome noun?
 *  - noun koi naya skill/fact invent nahi karta, guard issues zero?
 *  - zero domain evidence par headline fallback honest rehta hai?
 *  - candidate ka apna outcome noun override nahi hota?
 *  - same candidate do projects: finding duplicate nahi?
 */
import assert from 'node:assert/strict'
import { applyProjectFindings } from '../agents/resume/bulletEngine/metricDensity.js'
import { checkBulletEngine } from '../agents/resume/bulletEngine/bulletGuards.js'

let pass = 0, fail = 0
const check = (name, fn) => {
  try { fn(); pass++; console.log(' PASS', name) }
  catch (e) { fail++; console.log(' FAIL', name, '-', e.message) }
}
const findingOf = (title, text, extra = []) => {
  const r = applyProjectFindings(
    [{ bulletId: 'p1', section: 'projects', company: title, rewritten: text, addedMetrics: [] }, ...extra],
    [], {})
  return r
}
const SHAPES = [
  ['Healthcare Data Analyst Portfolio Project', 'Built a Python project analysing public data end to end, covering 40K+ rows analysed.', 'healthcare utilization'],
  ['Healthcare Business Analyst Portfolio Project', 'Built a Excel project analysing public data end to end, covering 40K+ rows analysed.', 'healthcare utilization'],
  ['Fintech Data Analyst Portfolio Project', 'Built a Tableau project analysing public data end to end, covering 40K+ rows analysed.', 'transaction volume'],
  ['Software Engineer Portfolio Project', 'Built a Node.js project analysing public data end to end, covering 40K+ rows analysed.', 'application usage'],
  ['Supply Chain Analyst Portfolio Project', 'Built a Power BI project analysing public data end to end, covering 45K+ rows analysed.', 'inventory movement'],
  ['FP&A Analyst Portfolio Project', 'Built a Power BI project analysing public data end to end, covering 65K+ rows analysed.', 'spend'],
  ['Sales Operations Analyst Portfolio Project', 'Built a SQL project analysing public data end to end, covering 100K+ rows analysed.', 'sales'],
]
for (const [title, text, noun] of SHAPES) {
  check(`domain noun: ${title} -> ${noun}, no boilerplate/role/skill weave`, () => {
    const r = findingOf(title, text)
    const f = r.bullets[0].suggestedFindings?.[0]?.finding || ''
    assert.ok(f.includes(noun), `${title}: ${f}`)
    assert.ok(!/headline result|portfolio|analyst|engineer/i.test(f), f)
    assert.ok(!/\bdrove\b|\bled\b|\bowned\b/i.test(f), f)
    const types = checkBulletEngine({ bullets: [{
      bulletId: 'p1', section: 'projects', isCurrentRole: false,
      original: text.replace(/, covering.*$/, ''), rewritten: r.bullets[0].rewritten,
      addedMetrics: r.bullets[0].addedMetrics }],
      knownSkills: ['Python', 'Excel', 'Tableau', 'Node.js', 'Power BI', 'SQL'] })
      .issues.map((i) => `${i.type}:${i.severity}`)
    assert.ok(!types.some((t) => t.startsWith('undeclared_skill_weave') ||
      t.startsWith('ownership_inflation')), `${title}: ${types.join(',')} :: ${r.bullets[0].rewritten}`)
    // Finding is suggested lane, never a digit metric (USP intact).
    assert.ok(!(r.bullets[0].addedMetrics || []).some((m) => /utilization|volume|usage|movement/.test(m)))
  })
}

check('evidence-tiered nouns: claims/payment/patient words beat family noun', () => {
  assert.ok(findingOf('Healthcare Data Analyst Portfolio Project', 'Built a SQL project analysing claims and denial records end to end.')
    .bullets[0].suggestedFindings[0].finding.includes('claims volume'))
  assert.ok(findingOf('Fintech Data Analyst Portfolio Project', 'Built a Python project analysing payment records end to end.')
    .bullets[0].suggestedFindings[0].finding.includes('payment volume'))
})

check('zero domain evidence: neutral headline fallback, no invented domain', () => {
  const f = findingOf('Portfolio Project', 'Built a Python project analysing public data end to end.')
    .bullets[0].suggestedFindings[0].finding
  assert.ok(f.includes('the headline result'), f)
})

check("candidate's own outcome noun preserved, not domain-overridden", () => {
  const f = findingOf('Healthcare Data Analyst Portfolio Project',
    'Built a Python project to explore denial rates by payer group using public data.')
    .bullets[0].suggestedFindings?.[0]?.finding || ''
  assert.ok(!f.includes('healthcare utilization'), f)
})

check('two projects same domain: findings differ, never duplicated', () => {
  const r = applyProjectFindings([
    { bulletId: 'p1', section: 'projects', company: 'Healthcare Data Analyst Portfolio Project',
      rewritten: 'Built a Python project analysing public data end to end, covering 40K+ rows analysed.', addedMetrics: [] },
    { bulletId: 'p2', section: 'projects', company: 'Healthcare Claims Portfolio Project',
      rewritten: 'Built a SQL project analysing public data end to end, covering 30K+ rows analysed.', addedMetrics: [] },
  ], [], {})
  const fs = r.bullets.map((b) => b.suggestedFindings?.[0]?.finding).filter(Boolean)
  assert.equal(new Set(fs).size, fs.length, fs.join(' | '))
})

check('demand/app variant grammar: no double-error, no dropped-off-in-usage', () => {
  const d = applyProjectFindings([
    { bulletId: 'p1', section: 'projects', company: 'Demand Planning Project',
      rewritten: 'Built a Python project analysing demand and inventory records end to end.', addedMetrics: [] },
    { bulletId: 'p2', section: 'projects', company: 'Inventory Forecast Project',
      rewritten: 'Built a SQL project analysing inventory and forecast records end to end.', addedMetrics: [] },
  ], [], {})
  for (const b of d.bullets) {
    const f = b.suggestedFindings?.[0]?.finding || ''
    assert.ok(!/error error|movement error/.test(f), f)
  }
  const a = findingOf('Software Engineer Portfolio Project',
    'Built a web app project analysing user records end to end.')
    .bullets[0].suggestedFindings[0].finding
  assert.ok(!/dropped off in application usage/.test(a), a)
})

check('idempotent: second pass adds no second finding', () => {
  const once = findingOf(SHAPES[0][0], SHAPES[0][1])
  const twice = applyProjectFindings(once.bullets, once.added, {})
  assert.equal(twice.bullets[0].rewritten, once.bullets[0].rewritten)
  assert.equal(twice.findings.length, 0)
})

console.log(`\nverify_overnight2_unitE: ${pass} pass, ${fail} fail`)
process.exit(fail ? 1 : 0)
