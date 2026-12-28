// Verify7 Lane A replay (28 Dec 2026, Alekya GPT-OSS) — zero paid.
// Exact shipped bullets from
// ~/workspace/your_files/alekya-gptoss-verify7-28dec/report.json
// (allBulletRewrites) + run.log faults:
//  - baseline numbers unflagged invented: exp_001_b08 "about 7 days"
//    and exp_002_b02 "about 1.5" metric_unflagged / prep blocked
//  - truncated tail: exp_001_b08 "...from about 10), with about 10."
//  - declared metrics 8 vs in-text 5: exp_002_b04 "40 booking" /
//    "about 50", proj_001_b02 "70 validation checks" phantom
//  - duplicate 35K users: exp_002_b06 "35K+ users served" +
//    exp_002_b09 "35K", both ", serving 35K+ users."
// Contract after reconcileShippedMetrics (final shipped pass):
// baseline suggested = prep-disclosed/flagged + math gate, never
// truncated; declared == shipped text; duplicate claim deduped.
import assert from 'node:assert/strict'
import { reconcileShippedMetrics, detectVaguePercent,
  checkBaselineMath, buildBaselinePrepEntry, extractBaselinePair }
  from '../agents/resume/validation/baselineMetric27Dec.js'
import { checkRewrite, buildAdminFlags }
  from '../agents/resume/validation/rewriteGuards.js'
import { classifyMetric }
  from '../agents/resume/bulletEngine/metricLadder.js'
import { sanitizeMetricDeclarations, sameMetricClaim }
  from '../agents/resume/validation/rewriteCritic.js'
import { buildFullBulletList, declaredMetricGate }
  from '../utils/pointerRetention.js'
import { collectExpectedDefendItems }
  from '../services/prepDefendGate27Dec.js'

let pass = 0, fail = 0
const ck = (name, fn) => {
  try { fn(); pass++; console.log(`PASS ${name}`) }
  catch (e) { fail++; console.log(`FAIL ${name}: ${e.message}`) }
}

// Exact verify7 shipped bullets (declared total 8, in-text 5).
const verify7 = [
  { bulletId: 'exp_001_b06', section: 'experience',
    original: 'Building and testing Highcharts visualizations for pay and retirement dashboards, giving employees a clearer breakdown of compensation and benefits.',
    rewritten: 'Build and test Highcharts visualizations for pay and retirement dashboards, giving employees clearer compensation breakdowns, with 10 manual-reporting hours saved per month.',
    addedMetrics: ['10 manual-reporting hours saved per month'],
    metricStatus: 'suggested_unverified' },
  { bulletId: 'exp_001_b08', section: 'experience', isCurrentRole: true,
    original: 'Managing DEV, SIT, and UAT releases with Git, Bitbucket, Jira, and WinSCP in a 3-person team, contributing to a 30% reduction in monthly release turnaround.',
    rewritten: 'Manage DEV, SIT, and UAT releases with Git, Bitbucket, Jira, and WinSCP in a 3-person team, contributing to a 30% reduction in monthly release turnaround (down to about 7 days from about 10), with about 10.',
    addedMetrics: ['about 10'], metricStatus: 'suggested_unverified' },
  { bulletId: 'exp_002_b02', section: 'experience',
    original: 'Connected React to Node.js/Express.js REST APIs and added real-time messaging with WebSockets (Socket.IO), cutting data retrieval latency by 40% and lifting provider communication efficiency by 40%.',
    rewritten: 'Cut data retrieval latency by 40% (down to about 1.5 seconds from about 2.5) and lifting provider communication efficiency by 40%; connected React to Node.js/Express.js REST APIs and added real-time messaging with WebSockets (Socket.IO).',
    addedMetrics: ['about 2.5'], metricStatus: 'suggested_unverified' },
  { bulletId: 'exp_002_b04', section: 'experience',
    original: 'Created scheduling, calendar, and patient dashboard modules with React Hooks, Redux, and Next.js SSR, reducing appointment booking errors by 20%.',
    rewritten: 'Created scheduling, calendar, and patient dashboard modules with React Hooks, Redux, and Next.js SSR, reducing appointment booking errors by 20%.',
    addedMetrics: ['40 booking', 'about 50'],
    metricStatus: 'suggested_unverified' },
  { bulletId: 'exp_002_b06', section: 'experience',
    original: 'Secured patient, provider, and administrative workflows by implementing JWT authentication, OAuth 2.0, and RBAC through Express.js middleware, enforcing strict access control to patient data across the platform.',
    rewritten: 'Secured patient, provider and administrative workflows by implementing JWT authentication, OAuth 2.0 and RBAC through Express.js middleware, enforcing strict access control across the platform, serving 35K+ users.',
    addedMetrics: ['35K+ users served'],
    metricStatus: 'suggested_unverified' },
  { bulletId: 'exp_002_b09', section: 'experience',
    original: 'Shipped Node.js services through Jenkins CI/CD pipelines with Redis caching, Swagger/OpenAPI documentation, and Postman API testing, keeping releases repeatable and production-ready.',
    rewritten: 'Shipped Node.js services through Jenkins CI/CD pipelines with Redis caching, Swagger/OpenAPI documentation and Postman API testing, keeping releases repeatable and production-ready, serving 35K+ users.',
    addedMetrics: ['35K'], metricStatus: 'suggested_unverified' },
  { bulletId: 'proj_001_b02', section: 'projects',
    original: 'Orchestrated the query flow as a LangGraph workflow (retrieve, check relevance, generate, fall back when context is missing) with conversation memory and source citations, served through a FastAPI endpoint.',
    rewritten: 'Orchestrated the query flow as a LangGraph workflow (retrieve, check relevance, generate, fall back when context is missing) with conversation memory and source citations, served through a FastAPI endpoint.',
    addedMetrics: ['70 validation checks'],
    metricStatus: 'suggested_unverified' },
]

const out = reconcileShippedMetrics(verify7)
const byId = Object.fromEntries(out.bullets.map((b) => [b.bulletId, b]))
console.log('actions:', out.actions.join('; '))
console.log('declared/inText:', out.declared, out.inText)

ck('truncated tail ", with about 10." stripped, bullet whole', () => {
  assert.ok(!/, with about 10\.$/.test(byId.exp_001_b08.rewritten),
    byId.exp_001_b08.rewritten)
  assert.ok(byId.exp_001_b08.rewritten.endsWith(
    '(down to about 7 days from about 10).'))
  assert.ok(out.flags.some((f) => f.bulletId === 'exp_001_b08'
    && f.kind === 'truncated_metric_tail_stripped'))
})
ck('baseline pair declared suggestedBaseline + basis, fragment out', () => {
  assert.equal(byId.exp_001_b08.suggestedBaseline,
    'down to about 7 days from about 10')
  assert.ok(byId.exp_001_b08.baselineBasis.includes('please check'))
  assert.deepEqual(byId.exp_001_b08.addedMetrics, [])
  assert.equal(byId.exp_001_b08.metricStatus, 'suggested_unverified')
  assert.equal(byId.exp_002_b02.suggestedBaseline,
    'down to about 1.5 seconds from about 2.5')
  assert.deepEqual(byId.exp_002_b02.addedMetrics, [])
})
ck('baseline math gate exact on shipped pairs', () => {
  for (const id of ['exp_001_b08', 'exp_002_b02', 'exp_002_b04']) {
    const math = checkBaselineMath(byId[id].rewritten)
    assert.ok(math.ok, `${id}: ${JSON.stringify(math.issues)}`)
    assert.ok(extractBaselinePair(byId[id].rewritten), id)
    assert.equal(detectVaguePercent(byId[id].rewritten).vague, false, id)
  }
})
ck('exp_002_b04 phantom fragments out, real baseline in (cap 3rd)', () => {
  assert.deepEqual(byId.exp_002_b04.addedMetrics, [])
  assert.ok(byId.exp_002_b04.suggestedBaseline.includes('booking errors'),
    byId.exp_002_b04.suggestedBaseline)
  assert.ok(byId.exp_002_b04.rewritten.includes('booking errors'),
    byId.exp_002_b04.rewritten)
  assert.ok(!byId.exp_002_b04.rewritten.includes('40 booking from'),
    byId.exp_002_b04.rewritten)
  assert.ok(out.flags.filter((f) => f.bulletId === 'exp_002_b04'
    && f.kind === 'declared_metric_not_in_text_removed').length === 2)
})
ck('proj phantom declaration removed + flagged', () => {
  assert.deepEqual(byId.proj_001_b02.addedMetrics, [])
  assert.equal(byId.proj_001_b02.metricStatus, 'none')
  assert.ok(out.flags.some((f) => f.bulletId === 'proj_001_b02'
    && f.kind === 'declared_metric_not_in_text_removed'))
})
ck('duplicate 35K claim deduped: first kept, later clause stripped', () => {
  assert.deepEqual(byId.exp_002_b06.addedMetrics, ['35K+ users served'])
  assert.ok(byId.exp_002_b06.rewritten.includes('serving 35K+ users'))
  assert.deepEqual(byId.exp_002_b09.addedMetrics, [])
  assert.ok(!byId.exp_002_b09.rewritten.includes('35K'),
    byId.exp_002_b09.rewritten)
  assert.ok(byId.exp_002_b09.rewritten.endsWith('production-ready.'))
  assert.ok(out.flags.some((f) => f.bulletId === 'exp_002_b09'
    && f.kind === 'duplicate_metric_claim_removed'))
  const claims = out.bullets.filter((b) => /35K/.test(b.rewritten))
  assert.equal(claims.length, 1)
})
ck('declared == shipped text count (8/5 -> 2/2)', () => {
  assert.equal(out.declared, 2)
  assert.equal(out.inText, 2)
})
ck('no metric_unflagged gate error on reconciled bullets', () => {
  const r = checkRewrite({ bullets: out.bullets })
  const unflagged = (r.issues || r.errors || [])
    .filter((i) => i.type === 'metric_unflagged')
  assert.deepEqual(unflagged, [], JSON.stringify(unflagged))
})
ck('classifyMetric: baseline flagged, prep not blocked', () => {
  for (const id of ['exp_001_b08', 'exp_002_b02', 'exp_002_b04']) {
    const m = classifyMetric(byId[id])
    assert.equal(m.unflagged, false, `${id} ${JSON.stringify(m)}`)
    assert.deepEqual(m.undeclaredNewTokens, [], id)
    assert.equal(m.prepDocEntry.kind, 'suggested_baseline', id)
    assert.equal(m.prepDocEntry.status, 'default_allowed_disclosed', id)
    assert.ok(m.prepDocEntry.metricBasis.includes('suggested'), id)
    assert.equal(m.docxEligible, true, id)
  }
})
ck('prep DEFEND collects one suggested_baseline per pair bullet', () => {
  const items = collectExpectedDefendItems({ bullets: out.bullets })
  const baselines = items.filter((i) => i.kind === 'suggested_baseline')
  assert.deepEqual(baselines.map((i) => i.bulletId).sort(),
    ['exp_001_b08', 'exp_002_b02', 'exp_002_b04'])
  const entry = buildBaselinePrepEntry({
    bulletId: 'exp_001_b08', originalBullet: byId.exp_001_b08.original,
    rewrittenBullet: byId.exp_001_b08.rewritten,
    baseline: byId.exp_001_b08.suggestedBaseline,
    basis: byId.exp_001_b08.baselineBasis })
  assert.equal(entry.kind, 'suggested_baseline')
  assert.ok(entry.metricVerify.includes('swap'))
  assert.ok(entry.metricDefend.includes('before value'))
})
ck('admin flags carry suggested_baseline disclosure', () => {
  const flags = buildAdminFlags(out.bullets, {})
  assert.equal(flags.filter((f) => f.kind === 'suggested_baseline').length, 3)
})
ck('idempotent: second reconcile changes nothing', () => {
  const again = reconcileShippedMetrics(out.bullets)
  assert.deepEqual(again.actions, [], again.actions.join(';'))
  assert.equal(again.declared, again.inText)
})
ck('input not mutated', () => {
  assert.deepEqual(verify7[1].addedMetrics, ['about 10'])
  assert.ok(verify7[1].rewritten.endsWith(', with about 10.'))
})

// ---- Unit edges ----
ck('count-noun baseline recognised (detect + pair + math)', () => {
  const t = 'Created scheduling modules, reducing appointment booking errors by 20% (about 50 booking errors earlier, about 40 now).'
  assert.equal(detectVaguePercent(t).vague, false)
  const pair = extractBaselinePair(t)
  assert.equal(pair.before, 50); assert.equal(pair.after, 40)
  assert.ok(checkBaselineMath(t).ok)
})
ck('bad-math baseline stripped + flagged, percent unchanged', () => {
  const r = reconcileShippedMetrics([{
    bulletId: 'x1', section: 'experience',
    original: 'Cut release turnaround by 30% with weekly releases.',
    rewritten: 'Cut release turnaround by 30% (down to about 5 days from about 10) with weekly releases.',
    addedMetrics: [], metricStatus: 'none' }])
  assert.ok(!r.bullets[0].rewritten.includes('5 days'),
    r.bullets[0].rewritten)
  assert.ok(r.bullets[0].rewritten.includes('30%'))
  assert.ok(r.flags.some((f) => f.kind === 'baseline_math_mismatch_stripped'
    || f.kind === 'vague_percent_baseline_unsafe'
    || f.kind === 'vague_percent_baseline_cap'))
})
ck('migration from-to pair is not a baseline, cap not eaten', () => {
  const r = reconcileShippedMetrics([{
    bulletId: 'exp_001_b04', section: 'experience', isCurrentRole: true,
    original: 'Leading Bootstrap 4.x to 5.x migration of shared UI components across enterprise HR modules, removing jQuery-dependent plugins.',
    rewritten: 'Lead migration from Bootstrap 4.x to 5.x across shared UI components, removing jQuery-dependent plugins.',
    addedMetrics: [], metricStatus: 'none' },
  ...verify7])
  const mig = r.bullets.find((b) => b.bulletId === 'exp_001_b04')
  assert.ok(!mig.suggestedBaseline, mig.suggestedBaseline)
  const b04 = r.bullets.find((b) => b.bulletId === 'exp_002_b04')
  assert.ok(b04.suggestedBaseline.includes('booking errors'),
    b04.suggestedBaseline)
})
ck('sanitize canonical duplicate: 35K forms dedup + clause strip', () => {
  assert.ok(sameMetricClaim('35K+ users served', '35K'))
  assert.ok(!sameMetricClaim('25+ stakeholders', '25+ reports'))
  const r = sanitizeMetricDeclarations([
    { bulletId: 'a', original: 'Secured workflows across the platform.',
      rewritten: 'Secured workflows across the platform, serving 35K+ users.',
      addedMetrics: ['35K+ users served'], addedKeywords: [] },
    { bulletId: 'b', original: 'Shipped services through CI/CD pipelines.',
      rewritten: 'Shipped services through CI/CD pipelines, serving 35K+ users.',
      addedMetrics: ['35K'], addedKeywords: [] }])
  assert.deepEqual(r.bullets[1].addedMetrics, [])
  assert.ok(!r.bullets[1].rewritten.includes('35K'), r.bullets[1].rewritten)
  assert.ok(r.removed.some((x) => x.reason === 'duplicate_metric_across_bullets'))
})
ck('pointer gate: phantom dropped, declared == inText, baseline kept', () => {
  const full = buildFullBulletList({
    auditBullets: verify7.map((b) => ({ bulletId: b.bulletId,
      text: b.original, original: b.original, rewrite: b.rewritten,
      addedMetrics: b.addedMetrics })),
    writerBullets: out.bullets.map((b) => ({ ...b,
      rewrittenText: b.rewritten })) })
  const gate = declaredMetricGate(full)
  assert.equal(gate.declared, gate.inText, JSON.stringify(gate))
  assert.equal(gate.declared, 2)
  const b08 = full.find((b) => b.bulletId === 'exp_001_b08')
  assert.equal(b08.suggestedBaseline, 'down to about 7 days from about 10')
  assert.deepEqual(b08.addedMetrics, [])
})

console.log(`\n${pass} passed, ${fail} failed`)
if (fail > 0) process.exit(1)
