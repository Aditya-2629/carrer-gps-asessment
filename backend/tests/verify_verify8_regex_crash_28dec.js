// Verify8 writer crash (28 Dec 2026) — zero paid, stub bullets.
// Duplicate-metric guard built its clause regex by string surgery:
// core "1000+" -> /\b1000\s*+\+?/ "Nothing to repeat", killing the
// writer in BOTH sanitizeMetricDeclarations (rewriteCritic.js) and
// reconcileShippedMetrics (baselineMetric27Dec.js). Contract now:
//  - suffix escaped per kind (+ -> \s*\+, % -> \s*%, k/m/b -> \s*k\+?),
//    dot escaped, thousands commas optional ("1,000+" == "1000+");
//  - duplicate claim: first kept, later declaration + appended
//    clause stripped, flagged — for every metric shape;
//  - guard exception (per-bullet or whole-guard) never kills the
//    writer: bullet/bullets survive as shipped + degraded flag/log.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { sanitizeMetricDeclarations, sameMetricClaim,
  metricCorePattern as patternCritic }
  from '../agents/resume/validation/rewriteCritic.js'
import { reconcileShippedMetrics,
  metricCorePattern as patternBaseline }
  from '../agents/resume/validation/baselineMetric27Dec.js'

let pass = 0, fail = 0
const ck = (name, fn) => {
  try { fn(); pass++; console.log(`PASS ${name}`) }
  catch (e) { fail++; console.log(`FAIL ${name}: ${e.message}`) }
}
const mk = (bulletId, original, rewritten, metric, extra = {}) => ({
  bulletId, section: 'experience', original, rewritten,
  addedMetrics: [metric], metricStatus: 'suggested_unverified', ...extra })

// Duplicate pairs: [name, bullets, needle that must leave bullet 2]
const dupCases = [
  ['duplicate 1,000+ users (verify8 crash shape)', [
    mk('b1', 'Built dashboards for internal teams.',
      'Built dashboards for internal teams, serving 1,000+ users.',
      '1,000+ users'),
    mk('b2', 'Shipped weekly reports for managers.',
      'Shipped weekly reports for managers, serving 1000+ users.',
      '1000+ users')], '1000'],
  ['duplicate 1000+ bare-plus both sides', [
    mk('b1', 'Built dashboards for internal teams.',
      'Built dashboards for internal teams, serving 1000+ users.',
      '1000+ users'),
    mk('b2', 'Shipped weekly reports for managers.',
      'Shipped weekly reports for managers, serving 1,000+ users.',
      '1,000+ users')], '1,000'],
  ['duplicate 35K+ / 35K', [
    mk('b1', 'Built patient portal workflows.',
      'Built patient portal workflows, serving 35K+ users.',
      '35K+ users served'),
    mk('b2', 'Secured admin workflows with JWT.',
      'Secured admin workflows with JWT, serving 35K users.',
      '35K')], '35K'],
  ['duplicate 40% percent', [
    mk('b1', 'Optimized API queries for dashboards.',
      'Optimized API queries for dashboards, cutting latency by 40%.',
      '40% latency reduction'),
    mk('b2', 'Tuned database indexes for reporting.',
      'Tuned database indexes for reporting, cutting latency by 40%.',
      '40% latency cut')], '40%'],
  ['duplicate 2.5M+ decimal-mega', [
    mk('b1', 'Built ingestion pipeline for events.',
      'Built ingestion pipeline for events, processing 2.5M+ records daily.',
      '2.5M+ records'),
    mk('b2', 'Automated validation jobs for feeds.',
      'Automated validation jobs for feeds, processing 2.5M records daily.',
      '2.5M records')], '2.5M'],
  ['duplicate $50K dollar', [
    mk('b1', 'Automated invoice checks for finance.',
      'Automated invoice checks for finance, delivering $50K annual savings.',
      '$50K annual savings'),
    mk('b2', 'Consolidated vendor tooling for ops.',
      'Consolidated vendor tooling for ops, delivering $50K savings.',
      '$50K savings')], '$50K'],
  ['duplicate $1.2M dollar-decimal', [
    mk('b1', 'Built checkout funnel analytics.',
      'Built checkout funnel analytics, supporting $1.2M revenue tracking.',
      '$1.2M revenue'),
    mk('b2', 'Shipped pricing experiments platform.',
      'Shipped pricing experiments platform, supporting $1.2M revenue.',
      '$1.2M revenue')], '$1.2M'],
  ['duplicate 2B+ billion', [
    mk('b1', 'Built event streaming platform.',
      'Built event streaming platform, handling 2B+ events monthly.',
      '2B+ events'),
    mk('b2', 'Scaled log pipeline for services.',
      'Scaled log pipeline for services, handling 2B events monthly.',
      '2B events')], '2B'],
]
for (const [name, bullets, needle] of dupCases) {
  ck(`sanitize: ${name} — no crash, dup stripped+flagged`, () => {
    const r = sanitizeMetricDeclarations(structuredClone(bullets))
    assert.equal(r.bullets.length, 2)
    assert.deepEqual(r.bullets[0].addedMetrics, bullets[0].addedMetrics)
    assert.deepEqual(r.bullets[1].addedMetrics, [])
    assert.ok(!r.bullets[1].rewritten.includes(needle),
      r.bullets[1].rewritten)
    assert.ok(r.removed.some((x) => x.bulletId === 'b2'
      && x.reason === 'duplicate_metric_across_bullets'))
    assert.ok(!r.removed.some(
      (x) => x.reason === 'sanitize_guard_degraded'))
  })
  ck(`reconcile: ${name} — no crash, dup stripped+flagged`, () => {
    const r = reconcileShippedMetrics(structuredClone(bullets))
    assert.equal(r.bullets.length, 2)
    assert.deepEqual(r.bullets[0].addedMetrics, bullets[0].addedMetrics)
    assert.deepEqual(r.bullets[1].addedMetrics, [])
    assert.ok(!r.bullets[1].rewritten.includes(needle),
      r.bullets[1].rewritten)
    assert.ok(r.flags.some((f) => f.bulletId === 'b2'
      && f.kind === 'duplicate_metric_claim_removed'))
    assert.equal(r.declared, 1)
    assert.equal(r.inText, 1)
  })
}

ck('pattern: valid regex + exact suffix semantics, both mirrors agree', () => {
  const table = [
    // [core, matches, nonMatches]
    ['1000+', ['1,000+ users', '1000+ users', '1000 + users'],
      ['10000+ users', '10,000+ users', '1000 users']],
    ['35k', ['35K+ users', '35k users', '35 K users'],
      ['350K users', '35M users']],
    ['40%', ['40% cut', '40 % cut'], ['400% cut', '40 percent cut']],
    ['2.5m', ['2.5M+ records', '2.5m records'],
      ['2x5M records', '25M records', '2.55M records']],
    ['70', ['70 checks'], ['700 checks']],
    ['2b', ['2B+ events', '2b events'], ['2M events', '20B events']],
    ['0.5%', ['0.5% error rate'], ['0x5% error rate', '10.5% error']],
  ]
  for (const [core, yes, no] of table) {
    const p = patternCritic(core)
    assert.equal(p, patternBaseline(core), `mirror drift on ${core}`)
    const re = new RegExp(p, 'i') // must not throw (verify8)
    for (const t of yes) assert.ok(re.test(t), `${core} should match ${t}`)
    for (const t of no) assert.ok(!re.test(t), `${core} must not match ${t}`)
  }
  for (const junk of ['', 'abc', '1.2.3', '%', '+', null, undefined])
    assert.equal(patternCritic(junk), null, `junk core ${junk}`)
})

ck('distinct claims are not duplicates (USP stays)', () => {
  assert.ok(!sameMetricClaim('25+ stakeholders', '25+ reports'))
  assert.ok(!sameMetricClaim('1000+ users', '10000+ users'))
  assert.ok(!sameMetricClaim('35K users', '35M users'))
  assert.ok(sameMetricClaim('1,000+ users', '1000+ users'))
  const r = sanitizeMetricDeclarations([
    mk('b1', 'Ran stakeholder reviews.', 'Ran stakeholder reviews, coordinating 25+ stakeholders.', '25+ stakeholders'),
    mk('b2', 'Built reporting pack.', 'Built reporting pack, shipping 25+ reports monthly.', '25+ reports')])
  assert.deepEqual(r.bullets.map((b) => b.addedMetrics),
    [['25+ stakeholders'], ['25+ reports']])
})

ck('idempotent: second pass changes nothing, no degraded flag', () => {
  const bullets = dupCases[0][1]
  const s1 = sanitizeMetricDeclarations(structuredClone(bullets))
  const s2 = sanitizeMetricDeclarations(structuredClone(s1.bullets))
  assert.deepEqual(s2.bullets.map((b) => [b.rewritten, b.addedMetrics]),
    s1.bullets.map((b) => [b.rewritten, b.addedMetrics]))
  assert.deepEqual(s2.removed, [])
  const r1 = reconcileShippedMetrics(structuredClone(bullets))
  const r2 = reconcileShippedMetrics(structuredClone(r1.bullets))
  assert.deepEqual(r2.bullets.map((b) => [b.rewritten, b.addedMetrics]),
    r1.bullets.map((b) => [b.rewritten, b.addedMetrics]))
  assert.ok(!r2.flags.some((f) => f.kind.includes('degraded')))
})

ck('unstrippable duplicate clause: reconcile keeps declaration flagged, never unflagged', () => {
  const r = reconcileShippedMetrics([
    mk('b1', 'Built patient portal workflows.',
      'Built patient portal workflows, serving 35K+ users.',
      '35K+ users served'),
    mk('b2', 'Secured admin workflows with JWT.',
      'Secured workflows serving 35K+ users daily, with JWT auth.',
      '35K')])
  assert.deepEqual(r.bullets[1].addedMetrics, ['35K'])
  assert.ok(r.flags.some((f) => f.bulletId === 'b2'
    && f.kind === 'duplicate_metric_claim_kept_flagged'))
})

// ---- guard-throws isolation ----
ck('sanitize per-bullet throw: bullet survives as shipped, others still sanitize, degraded flagged', () => {
  const evilFinding = {}
  Object.defineProperty(evilFinding, 'finding', { enumerable: true,
    get() { throw new Error('boom-finding') } })
  const bad = { bulletId: 'badproj', section: 'projects', company: 'X',
    original: 'Built churn model.',
    rewritten: 'Built churn model; showed churn concentrated in new users.',
    addedMetrics: ['showed churn concentrated in new users'],
    suggestedFindings: [evilFinding] }
  const r = sanitizeMetricDeclarations([bad,
    mk('g1', 'Built portal.', 'Built portal, serving 35K+ users.', '35K+ users'),
    mk('g2', 'Secured workflows.', 'Secured workflows, serving 35K users.', '35K')])
  assert.equal(r.bullets.length, 3)
  assert.equal(r.bullets[0].rewritten, bad.rewritten)
  assert.deepEqual(r.bullets[0].addedMetrics, bad.addedMetrics)
  assert.ok(r.removed.some((x) => x.bulletId === 'badproj'
    && x.reason === 'sanitize_guard_degraded'
    && /boom-finding/.test(x.error)))
  assert.deepEqual(r.bullets[2].addedMetrics, []) // dup still deduped
})

ck('reconcile per-bullet throw: bullet survives as shipped, others reconcile, degraded flagged', () => {
  const evilId = { toString() { throw new Error('boom-id') } }
  const r = reconcileShippedMetrics([
    mk('g1', 'Built portal.', 'Built portal, serving 35K+ users.', '35K+ users'),
    mk(evilId, 'Secured workflows.', 'Secured workflows, serving 35K users.', '35K'),
    mk('g3', 'Tuned queries.', 'Tuned queries, cutting latency by 40%.', '40% latency cut')])
  assert.equal(r.bullets.length, 3)
  assert.equal(r.bullets[1].rewritten,
    'Secured workflows, serving 35K users.')
  assert.deepEqual(r.bullets[1].addedMetrics, ['35K'])
  assert.ok(r.flags.some((f) => f.kind === 'metric_reconcile_guard_degraded'))
  assert.deepEqual(r.bullets[2].addedMetrics, ['40% latency cut'])
})

ck('whole-guard throw (throwing getter while cloning): writer bullets untouched + degraded flag', () => {
  const evil = () => {
    const b = mk('evil', 'Built thing.',
      'Built thing, serving 1000+ users.', '1000+ users')
    Object.defineProperty(b, 'rewritten', { enumerable: true,
      get() { throw new Error('boom-rewritten') } })
    return b
  }
  const good = () => mk('g1', 'Built portal.',
    'Built portal, serving 35K+ users.', '35K+ users')
  const s = sanitizeMetricDeclarations([evil(), good()])
  assert.equal(s.bullets.length, 2)
  assert.ok(s.removed.some((x) => x.reason === 'sanitize_guard_degraded'
    && /boom-rewritten/.test(x.error)))
  const r = reconcileShippedMetrics([evil(), good()])
  assert.equal(r.bullets.length, 2)
  assert.ok(r.flags.some((f) => f.kind === 'metric_reconcile_degraded'))
  assert.equal(r.declared, 2)
})

ck('garbage input never throws', () => {
  for (const input of [null, undefined, 'nope', 42, {}]) {
    assert.deepEqual(sanitizeMetricDeclarations(input).bullets, [])
    assert.deepEqual(reconcileShippedMetrics(input).bullets, [])
  }
  const s = sanitizeMetricDeclarations([null, 42,
    { bulletId: 'x', addedMetrics: 42, rewritten: 'Did work.' }])
  assert.equal(s.bullets.length, 3)
  assert.deepEqual(s.bullets[2].addedMetrics, [])
  const r = reconcileShippedMetrics([null, 42,
    { bulletId: 'x', addedMetrics: 42, rewritten: 'Did work.' }])
  assert.equal(r.bullets.length, 3)
})

ck('caller wrap present in fullResumeRewrite writer path', () => {
  const src = readFileSync(new URL(
    '../agents/resume/synthesis/fullResumeRewrite.js', import.meta.url),
    'utf8')
  assert.ok(src.includes("kind: 'metric_guard_degraded'"))
  assert.ok(src.includes("kind: 'sanitize_guard_degraded'"))
  assert.ok(!/applyDeterministicBaselines\(\s*sanitizeMetricDeclarations\(list\)/.test(src),
    'unguarded sanitize+baseline chain is back')
})

console.log(`\n${pass} passed, ${fail} failed`)
if (fail > 0) process.exit(1)
