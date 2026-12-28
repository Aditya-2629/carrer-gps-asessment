// Verify14 Lane A replay (28 Dec 2026) — zero paid, stub only, no push.
// Fault: shipped exp_002_b04 carried BOTH the code-inserted complete
// baseline and the writer's truncated fragment beside it:
//   "...reducing appointment-booking errors by 20% (down to about 40
//    booking errors from about 50) (down to about 40 booking errors
//    from ), including frameworks as part of this work."
// Log: metricReconcile baseline-inserted:exp_002_b04; gate:
// duplicate_phrase error. Original percent claim only:
// "...reducing appointment booking errors by 20%."
// Contract: truncated fragment stripped/replaced, never beside a
// complete/code-inserted baseline; already-merged text dedupes to
// exactly one complete baseline, weave clause + percent kept,
// declared suggestedBaseline == shipped clause, admin flag/action
// recorded. Negative controls: legit single baseline, two different
// baselines/metrics, candidate-own pair — all untouched. Hostile
// text must not crash; guard isolation preserved.
// Run: node backend/tests/verify_verify14_duplicate_baseline_28dec.js
import assert from 'node:assert/strict'
import {
  reconcileShippedMetrics, applyDeterministicBaselines,
  planDeterministicBaseline, stripTruncatedBaselineFragments,
  extractBaselinePair, checkBaselineMath, detectVaguePercent,
} from '../agents/resume/validation/baselineMetric27Dec.js'
import { checkRewrite }
  from '../agents/resume/validation/rewriteGuards.js'

let pass = 0, fail = 0
const ck = (name, fn) => {
  try { fn(); pass++; console.log(`PASS ${name}`) }
  catch (e) { fail++; console.log(`FAIL ${name}: ${e.message}`) }
}
const count = (text, sub) => text.split(sub).length - 1

const ORIGINAL = 'Created scheduling, calendar and patient-dashboard modules with React Hooks, Redux and Next.js SSR, reducing appointment booking errors by 20%.'
const SHIPPED = 'Created scheduling, calendar and patient-dashboard modules with React Hooks, Redux and Next.js SSR, reducing appointment-booking errors by 20% (down to about 40 booking errors from about 50) (down to about 40 booking errors from ), including frameworks as part of this work.'
const WRITER = 'Created scheduling, calendar and patient-dashboard modules with React Hooks, Redux and Next.js SSR, reducing appointment-booking errors by 20% (down to about 40 booking errors from ), including frameworks as part of this work.'
const CLAUSE = 'down to about 40 booking errors from about 50'
const FRAGMENT = '(down to about 40 booking errors from )'
const WEAVE = ', including frameworks as part of this work.'
const bullet = (over = {}) => ({
  bulletId: 'exp_002_b04', section: 'experience',
  original: ORIGINAL, rewritten: SHIPPED, addedMetrics: [],
  suggestedBaseline: CLAUSE,
  baselineBasis: `Baseline "${CLAUSE}" was added by us; please check, swap in the real before-after, and defend it.`,
  metricStatus: 'suggested_unverified', ...over,
})

// ---- Exact Verify14 shipped replay through reconcile ----
ck('exact shipped: dedupe to one complete baseline, weave kept', () => {
  const input = [bullet({ addedMetrics: ['40 booking', 'about 50'],
    rewrittenText: SHIPPED, text: SHIPPED })]
  const r = reconcileShippedMetrics(input)
  const b = r.bullets[0]
  console.log('  shipped ->', b.rewritten)
  console.log('  actions:', r.actions.join('; '))
  assert.equal(count(b.rewritten, `(${CLAUSE})`), 1, b.rewritten)
  assert.ok(!b.rewritten.includes(FRAGMENT), b.rewritten)
  assert.ok(!/from\s*\)/.test(b.rewritten), b.rewritten)
  assert.ok(b.rewritten.includes('by 20%'), b.rewritten)
  assert.ok(b.rewritten.endsWith(`(${CLAUSE})${WEAVE}`), b.rewritten)
  assert.equal(b.rewrittenText, b.rewritten)
  assert.equal(b.text, b.rewritten)
  // Declared == shipped clause, prep-disclosed, math exact.
  assert.equal(b.suggestedBaseline, CLAUSE)
  assert.ok(b.rewritten.includes(`(${b.suggestedBaseline})`))
  assert.ok(b.baselineBasis.includes('please check'))
  assert.deepEqual(b.addedMetrics, [])
  assert.equal(b.metricStatus, 'suggested_unverified')
  const pair = extractBaselinePair(b.rewritten)
  assert.equal(pair.before, 50); assert.equal(pair.after, 40)
  assert.ok(checkBaselineMath(b.rewritten).ok)
  assert.equal(detectVaguePercent(b.rewritten).vague, false)
  // Admin flag + action recorded, never silent.
  assert.ok(r.actions.some((a) => a.startsWith(
    'duplicate-truncated-baseline-stripped:exp_002_b04:')), r.actions.join(';'))
  assert.ok(r.flags.some((f) => f.bulletId === 'exp_002_b04'
    && f.kind === 'duplicate_truncated_baseline_stripped'
    && f.action.includes(FRAGMENT)), JSON.stringify(r.flags))
  // Input not mutated; idempotent second pass.
  assert.equal(input[0].rewritten, SHIPPED)
  const again = reconcileShippedMetrics(r.bullets)
  assert.deepEqual(again.actions, [], again.actions.join(';'))
  assert.equal(again.bullets[0].rewritten, b.rewritten)
})

ck('exact shipped: no duplicate_phrase gate error after reconcile', () => {
  const r = reconcileShippedMetrics([bullet()])
  const issues = checkRewrite({ bullets: r.bullets }).issues
    .filter((i) => i.type === 'duplicate_phrase')
  assert.deepEqual(issues, [], JSON.stringify(issues))
})

ck('exact shipped via applyDeterministicBaselines: dedupe, no insert', () => {
  const r = applyDeterministicBaselines([bullet()])
  assert.equal(count(r.bullets[0].rewritten, `(${CLAUSE})`), 1)
  assert.ok(!r.bullets[0].rewritten.includes(FRAGMENT))
  assert.ok(r.bullets[0].rewritten.endsWith(WEAVE))
  assert.deepEqual(r.inserted, [])
  assert.equal(r.bullets[0].suggestedBaseline, CLAUSE)
  assert.ok(r.flags.some((f) =>
    f.kind === 'duplicate_truncated_baseline_stripped'))
  assert.ok(r.actions.some((a) => a.startsWith(
    'duplicate-truncated-baseline-stripped:exp_002_b04:')))
})

ck('merged without declaration: reconcile declares surviving clause', () => {
  const r = reconcileShippedMetrics([bullet({
    suggestedBaseline: '', baselineBasis: '' })])
  assert.equal(r.bullets[0].suggestedBaseline, CLAUSE)
  assert.ok(r.bullets[0].baselineBasis.includes('please check'))
  assert.ok(!r.bullets[0].rewritten.includes(FRAGMENT))
})

// ---- Writer fragment alone: stripped/replaced, never beside insert ----
ck('writer-only via apply: fragment replaced by one sized baseline', () => {
  const r = applyDeterministicBaselines([bullet({
    rewritten: WRITER, suggestedBaseline: '', baselineBasis: '' })])
  const b = r.bullets[0]
  console.log('  writer ->', b.rewritten)
  assert.ok(!b.rewritten.includes(FRAGMENT), b.rewritten)
  assert.ok(!/from\s*\)/.test(b.rewritten), b.rewritten)
  assert.equal(r.inserted.length, 1)
  assert.equal(b.suggestedBaseline, r.inserted[0].clause)
  assert.ok(b.rewritten.includes(`(${b.suggestedBaseline})`), b.rewritten)
  assert.ok(b.rewritten.includes('by 20%'))
  assert.ok(b.rewritten.endsWith(WEAVE), b.rewritten)
  assert.ok(checkBaselineMath(b.rewritten).ok)
  assert.ok(r.flags.some((f) =>
    f.kind === 'duplicate_truncated_baseline_stripped'))
  assert.ok(r.actions.some((a) => a.startsWith(
    'duplicate-truncated-baseline-stripped:exp_002_b04:')))
})

ck('writer-only via reconcile: strip action + baseline-inserted', () => {
  const r = reconcileShippedMetrics([bullet({
    rewritten: WRITER, suggestedBaseline: '', baselineBasis: '' })])
  const b = r.bullets[0]
  assert.ok(!b.rewritten.includes(FRAGMENT), b.rewritten)
  assert.ok(b.rewritten.includes(`(${b.suggestedBaseline})`), b.rewritten)
  assert.ok(b.rewritten.endsWith(WEAVE), b.rewritten)
  assert.ok(r.actions.some((a) => a.startsWith(
    'duplicate-truncated-baseline-stripped:exp_002_b04:')), r.actions.join(';'))
  assert.ok(r.actions.some((a) => a.startsWith(
    'baseline-inserted:exp_002_b04:')), r.actions.join(';'))
  assert.ok(r.flags.some((f) =>
    f.kind === 'duplicate_truncated_baseline_stripped'))
})

ck('writer-only via plan: planned text carries no fragment', () => {
  const plan = planDeterministicBaseline(bullet({
    rewritten: WRITER, suggestedBaseline: '', baselineBasis: '' }), 0)
  assert.ok(plan && !plan.unsafe, JSON.stringify(plan))
  assert.ok(!plan.text.includes(FRAGMENT), plan.text)
  assert.ok(plan.text.includes(`(${plan.clause})`), plan.text)
  assert.ok(plan.text.endsWith(WEAVE), plan.text)
})

ck('fragment before full / repeated fragment: still exactly one', () => {
  const before = SHIPPED.replace(`(${CLAUSE}) ${FRAGMENT}`,
    `${FRAGMENT} (${CLAUSE})`)
  const twice = SHIPPED.replace(FRAGMENT, `${FRAGMENT} ${FRAGMENT}`)
  for (const text of [before, twice]) {
    const r = reconcileShippedMetrics([bullet({ rewritten: text })])
    assert.equal(count(r.bullets[0].rewritten, `(${CLAUSE})`), 1,
      r.bullets[0].rewritten)
    assert.ok(!r.bullets[0].rewritten.includes(FRAGMENT))
    assert.ok(r.bullets[0].rewritten.endsWith(WEAVE))
    assert.equal(r.bullets[0].suggestedBaseline, CLAUSE)
  }
})

ck('adjacent identical complete baseline dedupes to one', () => {
  const text = SHIPPED.replace(FRAGMENT, `(${CLAUSE})`)
  const r = reconcileShippedMetrics([bullet({ rewritten: text })])
  assert.equal(count(r.bullets[0].rewritten, `(${CLAUSE})`), 1,
    r.bullets[0].rewritten)
  assert.ok(r.bullets[0].rewritten.endsWith(WEAVE))
  assert.ok(r.flags.some((f) =>
    f.kind === 'duplicate_truncated_baseline_stripped'))
})

ck('truncated shape variants stripped, weave tail kept', () => {
  const variants = [
    'Errors cut by 20% (from about 50 booking errors to ), including frameworks as part of this work.',
    'Errors cut by 20% (about 50 booking errors earlier, about ), including frameworks as part of this work.',
    'Errors cut by 20% (about 50 booking errors before, about ), including frameworks as part of this work.',
    'Adoption rose by 20% (up to about 60% from ), including frameworks as part of this work.',
    'Errors cut by 20% (about 40 booking errors now against about ), including frameworks as part of this work.',
    'Errors cut by 20% down to about 40 booking errors from , including frameworks as part of this work.',
    'Errors cut by 20% (down to about 40 booking errors from , including frameworks as part of this work.',
    'Errors cut by 20% (baseline: down to about 40 booking errors from ), including frameworks as part of this work.',
  ]
  for (const text of variants) {
    const r = stripTruncatedBaselineFragments(text, ORIGINAL)
    assert.equal(r.stripped.length, 1, text)
    assert.ok(r.text.endsWith(WEAVE), r.text)
    assert.ok(!/from\s*\)|to\s*\)|about\s*\)/.test(r.text), r.text)
  }
})

ck('cap reached: fragment stripped, cap flag explicit, no insert', () => {
  const capped = [1, 2, 3].map((n) => ({
    bulletId: `cap_${n}`, original: `Cut turnaround by 30% in area ${n}.`,
    rewritten: `Cut turnaround by 30% in area ${n} (down to about 7 days from about 10).`,
    addedMetrics: [], suggestedBaseline: 'down to about 7 days from about 10',
    baselineBasis: 'please check' }))
  const r = applyDeterministicBaselines([...capped, bullet({
    rewritten: WRITER,
    suggestedBaseline: 'down to about 40 booking errors from',
    baselineBasis: 'stale' })])
  const b = r.bullets[3]
  assert.ok(!b.rewritten.includes(FRAGMENT), b.rewritten)
  assert.ok(b.rewritten.includes('by 20%'))
  assert.ok(b.rewritten.endsWith(WEAVE), b.rewritten)
  assert.equal(b.suggestedBaseline, '')
  assert.equal(b.baselineFlag?.kind, 'vague_percent_baseline_cap')
  assert.ok(r.flags.some((f) => f.bulletId === 'exp_002_b04'
    && f.kind === 'duplicate_truncated_baseline_stripped'))
  assert.ok(r.flags.some((f) => f.bulletId === 'exp_002_b04'
    && f.kind === 'vague_percent_baseline_cap'))
})

ck('unsafe sizing: fragment stripped, unsafe flag, percent kept', () => {
  const r = applyDeterministicBaselines([{
    bulletId: 'u1', original: 'Efficiency rose 40% through automation.',
    rewritten: 'Efficiency rose 40% (down to about 6 from ), including frameworks as part of this work.',
    addedMetrics: [] }])
  const b = r.bullets[0]
  assert.ok(!/from\s*\)/.test(b.rewritten), b.rewritten)
  assert.ok(b.rewritten.includes('40%'))
  assert.ok(b.rewritten.endsWith(WEAVE), b.rewritten)
  assert.deepEqual(r.inserted, [])
  assert.equal(b.baselineFlag?.kind, 'vague_percent_baseline_unsafe')
  assert.ok(r.flags.some((f) =>
    f.kind === 'duplicate_truncated_baseline_stripped'))
})

// ---- Negative controls: nothing legit eaten ----
ck('legit single baseline untouched (reconcile + apply)', () => {
  const text = SHIPPED.replace(` ${FRAGMENT}`, '')
  const r = reconcileShippedMetrics([bullet({ rewritten: text })])
  assert.equal(r.bullets[0].rewritten, text)
  assert.deepEqual(r.actions, [], r.actions.join(';'))
  assert.deepEqual(r.flags, [], JSON.stringify(r.flags))
  const a = applyDeterministicBaselines([bullet({ rewritten: text })])
  assert.equal(a.bullets[0].rewritten, text)
  assert.deepEqual(a.inserted, []); assert.deepEqual(a.flags, [])
  assert.deepEqual(a.actions, [])
})

ck('two different complete baselines/metrics not eaten', () => {
  const text = 'Cut data retrieval latency by 40% (down to about 1.5 seconds from about 2.5) and reducing appointment-booking errors by 20% (down to about 40 booking errors from about 50), including frameworks as part of this work.'
  const a = applyDeterministicBaselines([bullet({
    rewritten: text, suggestedBaseline: '', baselineBasis: '' })])
  assert.equal(a.bullets[0].rewritten, text)
  assert.deepEqual(a.flags, []); assert.deepEqual(a.actions, [])
  const r = reconcileShippedMetrics([bullet({
    rewritten: text, suggestedBaseline: '', baselineBasis: '' })])
  assert.equal(r.bullets[0].rewritten, text)
  assert.ok(r.bullets[0].rewritten.includes('1.5 seconds'))
  assert.ok(r.bullets[0].rewritten.includes('40 booking errors'))
  // Adjacent but different complete clauses also stay.
  const adjacent = 'Errors cut by 20% and turnaround cut by 30% (down to about 40 booking errors from about 50) (down to about 7 days from about 10), including frameworks as part of this work.'
  const s = stripTruncatedBaselineFragments(adjacent, ORIGINAL)
  assert.deepEqual(s.stripped, []); assert.equal(s.text, adjacent)
})

ck('different metric truncated: complete + second percent kept', () => {
  const text = 'Cut data retrieval latency by 40% (down to about 1.5 seconds from about 2.5) and reducing appointment-booking errors by 20% (down to about 40 booking errors from ), including frameworks as part of this work.'
  const r = reconcileShippedMetrics([bullet({
    rewritten: text, suggestedBaseline: '', baselineBasis: '' })])
  const b = r.bullets[0]
  assert.ok(b.rewritten.includes(
    '(down to about 1.5 seconds from about 2.5)'), b.rewritten)
  assert.ok(b.rewritten.includes('by 20%'), b.rewritten)
  assert.ok(!b.rewritten.includes(FRAGMENT), b.rewritten)
  assert.ok(b.rewritten.endsWith(WEAVE), b.rewritten)
  assert.ok(r.flags.some((f) =>
    f.kind === 'duplicate_truncated_baseline_stripped'))
})

ck('candidate-own pair untouched, never declared suggested', () => {
  const own = `Created scheduling modules, reducing appointment booking errors by 20% (${CLAUSE}).`
  const r = reconcileShippedMetrics([bullet({
    original: own, rewritten: own,
    suggestedBaseline: '', baselineBasis: '' })])
  assert.equal(r.bullets[0].rewritten, own)
  assert.ok(!r.bullets[0].suggestedBaseline)
  assert.deepEqual(r.actions, [], r.actions.join(';'))
  assert.deepEqual(r.flags, [], JSON.stringify(r.flags))
  const a = applyDeterministicBaselines([bullet({
    original: own, rewritten: own,
    suggestedBaseline: '', baselineBasis: '' })])
  assert.equal(a.bullets[0].rewritten, own)
  assert.deepEqual(a.inserted, []); assert.deepEqual(a.flags, [])
})

ck('candidate-own pair + truncated duplicate: own clause kept once', () => {
  const own = `Created scheduling modules, reducing appointment booking errors by 20% (${CLAUSE})`
  const r = reconcileShippedMetrics([bullet({
    original: `${own}.`, rewritten: `${own} ${FRAGMENT}${WEAVE}` })])
  assert.equal(r.bullets[0].rewritten, `${own}${WEAVE}`)
  assert.equal(count(r.bullets[0].rewritten, `(${CLAUSE})`), 1)
  assert.ok(!r.bullets[0].suggestedBaseline,
    r.bullets[0].suggestedBaseline)
  assert.ok(r.flags.some((f) =>
    f.kind === 'duplicate_truncated_baseline_stripped'))
})

ck('legit parentheticals / migration untouched', () => {
  const cases = [
    'Connected React to REST APIs with real-time messaging (Socket.IO), cutting latency by 40%.',
    'Errors cut by 20% (down to about 40 booking errors from the previous quarter).',
    'Adoption rose 20% after the migration (from Bootstrap 4.x to 5.x).',
    'Migrated Bootstrap from 4.x to 5.x across shared UI components.',
    'Errors cut by 20% (about 50 booking errors earlier, about 40 now).',
  ]
  for (const text of cases) {
    const s = stripTruncatedBaselineFragments(text, ORIGINAL)
    assert.deepEqual(s.stripped, [], text)
    assert.equal(s.text, text)
  }
})

// ---- Hostile text / guard isolation ----
ck('hostile text: nested, unbalanced, repeated, regex chars', () => {
  const nested = `Errors cut by 20% ((down to about 40 booking errors from ))${WEAVE}`
  const r1 = stripTruncatedBaselineFragments(nested, ORIGINAL)
  assert.ok(!r1.text.includes('()'), r1.text)
  assert.ok(!/from\s*\)/.test(r1.text), r1.text)
  assert.ok(r1.text.endsWith(WEAVE), r1.text)

  const unbalanced = 'Errors cut by 20% (((down to about 40 [errors] from '
  const r2 = reconcileShippedMetrics([bullet({ rewritten: unbalanced })])
  assert.equal(r2.bullets.length, 1)

  const repeated = `Errors cut by 20% ${`${FRAGMENT} `.repeat(200)}${WEAVE.slice(2)}`
  const r3 = reconcileShippedMetrics([bullet({
    rewritten: repeated, suggestedBaseline: '', baselineBasis: '' })])
  assert.ok(!r3.bullets[0].rewritten.includes(FRAGMENT),
    r3.bullets[0].rewritten.slice(0, 200))
  assert.equal(r3.flags.filter((f) =>
    f.kind === 'duplicate_truncated_baseline_stripped').length, 1)
  assert.ok(r3.actions.filter((a) => a.startsWith(
    'duplicate-truncated-baseline-stripped:')).length === 1)

  for (const junk of [null, undefined, 42, {}, [], '', '(((', '20% )))((('])
    assert.doesNotThrow(() => stripTruncatedBaselineFragments(junk, junk))
})

ck('garbage bullets mixed with exact bullet: good one reconciles', () => {
  const r = reconcileShippedMetrics(
    [null, 42, 'nope', [], { bulletId: 'x', addedMetrics: 42,
      rewritten: ['not', 'a', 'string'] }, bullet()])
  assert.equal(r.bullets.length, 6)
  const good = r.bullets[5]
  assert.equal(count(good.rewritten, `(${CLAUSE})`), 1, good.rewritten)
  assert.ok(!good.rewritten.includes(FRAGMENT))
  const a = applyDeterministicBaselines(
    [null, 42, [], { bulletId: 'y', rewritten: { bad: true } }, bullet()])
  assert.equal(a.bullets.length, 5)
  assert.ok(!a.bullets[4].rewritten.includes(FRAGMENT))
})

ck('throwing getter: no crash, degraded flag (guard isolation)', () => {
  const evil = { bulletId: 'evil', original: 'Built portal.',
    addedMetrics: ['35K+ users'] }
  Object.defineProperty(evil, 'rewritten', { enumerable: true,
    get() { throw new Error('boom-rewritten') } })
  const r = reconcileShippedMetrics([evil, bullet()])
  assert.equal(r.bullets.length, 2)
  assert.ok(r.flags.some((f) => /degraded/.test(f.kind)),
    JSON.stringify(r.flags))
})

console.log(`\n${pass} passed, ${fail} failed`)
if (fail > 0) process.exit(1)
