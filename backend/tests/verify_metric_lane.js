/**
 * Metric-lane suite (STUB llmGenerate — Muse stand-in, no live call).
 * Run: node backend/tests/verify_metric_lane.js
 *
 * Aditya, 23 Dec 2026: metric-less / metric-weak bullets get ONE
 * sense-based suggested metric, declared in addedMetrics +
 * metricStatus suggested_unverified with basis/verify/defend, disclosed
 * in the prep entries; undeclared numbers still revert/strip.
 * Regression for Haswanth v5: keywords woven, zero new metrics, because
 * the brief banned new numbers, the schema had no addedMetrics, and
 * validateWovenBullet hardcoded addedMetrics: [] / metricStatus 'none'.
 */
import assert from 'node:assert/strict'
import {
  batchWeaveBulletsWithLLM,
  BULLET_REWRITE_CACHE,
  metricOpportunityOf,
  normalizeSuggestedMetrics,
} from '../agents/resume/market/smartKeywordWeaver.js'
import { gateBulletsForDocx } from '../services/confirmationRecord.js'

let passed = 0
let failed = 0
async function checkAsync(name, fn) {
  BULLET_REWRITE_CACHE.clear()
  try { await fn(); passed += 1; console.log(`  PASS ${name}`) } catch (err) {
    failed += 1; console.log(`  FAIL ${name}: ${err.message}`)
  }
}
function check(name, fn) {
  try { fn(); passed += 1; console.log(`  PASS ${name}`) } catch (err) {
    failed += 1; console.log(`  FAIL ${name}: ${err.message}`)
  }
}
const stubResponse = (rewrittenBullets) => ({
  text: JSON.stringify({ rewrittenBullets }), provider: 'stub', actualModel: 'stub',
})
const promptInputOf = (params) => {
  const user = params.messages.find((m) => m.role === 'user').content
  return JSON.parse(user.slice(user.indexOf('{')))
}
const tailoredText = (out) => [...(out.tailoredExperiences || []), ...(out.tailoredProjects || [])]
  .flatMap((o) => (o.bullets || []).map((b) => (typeof b === 'string' ? b : b.text || '')))
  .join('\n')

console.log('== metric lane (STUB) ==')

check('metricOpportunityOf: metric-less, weak outcome, scope-only vs quantified', () => {
  assert.equal(metricOpportunityOf('Analyzed trends and variances to find root causes of exceptions').kind, 'metric_less')
  assert.equal(metricOpportunityOf('Kept a data dictionary so rework dropped across the team').kind, 'weak_outcome')
  assert.equal(metricOpportunityOf('Built dashboards covering 12+ operational KPIs for weekly reviews').kind, 'scope_only')
  assert.equal(metricOpportunityOf('Forecast demand for 1,500+ SKUs, improving accuracy by 22%').opportunity, false)
  assert.equal(metricOpportunityOf('Cut manual effort by about half with scripted reports').opportunity, false)
})

check('normalizeSuggestedMetrics: absent declaration dropped, status forced', () => {
  const r = normalizeSuggestedMetrics({
    rewrittenText: 'Cut report rework by about 25% with a shared data dictionary',
    addedMetrics: ['25%', '90%'], metricStatus: 'confirmed', metricBasis: 'b',
  })
  assert.deepEqual(r.addedMetrics, ['25%'])
  assert.equal(r.metricStatus, 'suggested_unverified')
  const empty = normalizeSuggestedMetrics({ rewrittenText: 'Built dashboards for weekly reviews', addedMetrics: ['40%'] })
  assert.deepEqual(empty.addedMetrics, [])
  assert.equal(empty.metricStatus, 'none')
})

await checkAsync('declared suggested metric survives weaver -> ledger -> gate prep disclosure', async () => {
  const out = await batchWeaveBulletsWithLLM({
    experiences: [{
      company: 'SampleCorp', role: 'Data Analyst', dates: 'Jan 2021 - Dec 2022',
      bullets: ['Maintained Git-versioned SQL scripts and kept a data dictionary, so rework dropped'],
    }],
    targetSkills: [],
    targetRole: 'Data Analyst',
    llmGenerate: async (params) => {
      const input = promptInputOf(params)
      assert.equal(input.bulletsToReengineer[0].metricOpportunity.opportunity, true,
        'writer brief flags the metric opportunity')
      return stubResponse([{
        bulletId: 'exp_001_b01', wovenSkills: [],
        addedMetrics: ['25%'], metricStatus: 'suggested_unverified',
        metricBasis: 'Shared definitions remove repeat fixes; 25% is modest.',
        metricVerify: 'Check rework tickets before/after.',
        metricInterviewQuestion: 'Rework fell 25% — measured how?',
        metricDefend: 'Name baseline ticket count and window.',
        rewrittenText: 'Versioned SQL scripts in Git and kept a shared data dictionary, cutting report rework by about 25%',
        interviewDefense: {},
      }])
    },
  })
  assert.ok(tailoredText(out).includes('25%'), 'declared metric in tailored bullet')
  assert.equal(out.weaveQualityGate.metricLane.suggestedMetricCount, 1)
  const entry = out.interviewLedger.find((l) => l.bulletId === 'exp_001_b01')
  assert.ok(entry, 'metric-only bullet still gets a ledger entry')
  assert.equal(entry.keyword, null, 'no fake Core Tech keyword')
  assert.deepEqual(entry.addedMetrics, ['25%'])
  assert.equal(entry.metricStatus, 'suggested_unverified')

  // Controller-equivalent merge -> gate: declared metric default-allowed
  // and disclosed with basis/verify/defend in prep entries.
  const gate = gateBulletsForDocx([{
    bulletId: entry.bulletId, original: entry.original, rewrittenText: entry.exactBullet,
    addedKeywords: [], addedMetrics: entry.addedMetrics, metricStatus: entry.metricStatus,
    metricBasis: entry.metricBasis, metricVerify: entry.metricVerify,
    metricInterviewQuestion: entry.metricInterviewQuestion, metricDefend: entry.metricDefend,
  }], { jdKeywords: [] })
  const prep = gate.prepDocEntries.find((e) => e.kind === 'suggested_metric')
  assert.ok(prep, 'suggested_metric prep entry exists')
  assert.equal(prep.status, 'default_allowed_disclosed')
  assert.deepEqual(prep.metrics, ['25%'])
  assert.ok(prep.metricBasis && prep.metricVerify && prep.metricInterviewQuestion && prep.metricDefend,
    'prep entry carries basis/verify/question/defend')
  assert.ok(gate.defaultAllowed.some((d) => d.kind === 'metric'), 'metric default-allowed')
  assert.ok(!gate.blockedSenseless.some((d) => d.kind === 'metric'), 'declared metric not blocked')
})

await checkAsync('undeclared new number never lands; code planner adds only declared metric', async () => {
  const out = await batchWeaveBulletsWithLLM({
    experiences: [{
      company: 'SampleCorp', role: 'Data Analyst', dates: 'Jan 2021 - Dec 2022',
      bullets: ['Maintained Git-versioned SQL scripts and kept a data dictionary, so rework dropped'],
    }],
    targetSkills: [],
    targetRole: 'Data Analyst',
    llmGenerate: async () => stubResponse([{
      bulletId: 'exp_001_b01', wovenSkills: [], addedMetrics: [],
      rewrittenText: 'Versioned SQL scripts in Git and kept a shared data dictionary, cutting report rework by about 25%',
      interviewDefense: {},
    }]),
  })
  assert.ok(!tailoredText(out).includes('25%'), 'undeclared number never lands')
  assert.ok(out.weaveQualityGate.revertedBullets.some((r) => r.bulletId === 'exp_001_b01'))
  assert.equal(out.weaveQualityGate.metricLane.suggestedMetricCount, 1, 'planner declared metric replaces undeclared writer number')
})

await checkAsync('gate strips/blocks undeclared metric even if it reaches bulletAudit', async () => {
  const gate = gateBulletsForDocx([{
    bulletId: 'exp_001_b01',
    original: 'Kept a data dictionary, so rework dropped',
    rewrittenText: 'Kept a data dictionary, cutting rework by about 25%',
    addedKeywords: [], addedMetrics: [],
  }], { jdKeywords: [] })
  assert.ok(gate.blockedSenseless.some((d) => d.kind === 'metric' && d.reason === 'undeclared_metric_blocked'))
  assert.ok(gate.prepDocEntries.some((e) => e.kind === 'blocked_undeclared_metric'))
  assert.ok(!gate.defaultAllowed.some((d) => d.kind === 'metric'))
})

await checkAsync('metric-weak bullet beyond old capacity is sent to the writer', async () => {
  const quantified = Array.from({ length: 12 }, (_, i) =>
    `Improved reporting accuracy by ${10 + i}% for region ${i} operations dashboards`)
  let seen = null
  const out = await batchWeaveBulletsWithLLM({
    experiences: [{
      company: 'SampleCorp', role: 'Data Analyst', dates: 'Jan 2021 - Dec 2022',
      bullets: [...quantified, 'Analyzed trends and variances in inventory data to find root causes of recurring exceptions'],
    }],
    targetSkills: [],
    targetRole: 'Data Analyst',
    llmGenerate: async (params) => {
      seen = promptInputOf(params)
      return stubResponse([{
        bulletId: 'exp_001_b13', wovenSkills: [],
        addedMetrics: ['15%'], metricStatus: 'suggested_unverified',
        metricBasis: 'Corrective actions on recurring exceptions; modest size.',
        metricVerify: 'Check exception counts.', metricInterviewQuestion: '15% of what?',
        metricDefend: 'Baseline exception rate and window.',
        rewrittenText: 'Analyzed trends and variances in inventory data with Pandas and SQL, helping cut recurring exceptions by about 15%',
        interviewDefense: {},
      }])
    },
  })
  assert.ok(seen.bulletsToReengineer.some((b) => b.bulletId === 'exp_001_b13'),
    '13th metric-weak bullet sent despite capacity')
  assert.ok(tailoredText(out).includes('15%'))
})

await checkAsync('already-quantified bullet: writer adds no second metric, original kept', async () => {
  const out = await batchWeaveBulletsWithLLM({
    experiences: [{
      company: 'SampleCorp', role: 'Data Analyst', dates: 'Jan 2021 - Present',
      bullets: ['Develop demand forecasting models for 1,500+ SKUs, improving forecast accuracy by 22%'],
    }],
    targetSkills: ['Statistics'],
    targetRole: 'Data Analyst',
    llmGenerate: async (params) => {
      const input = promptInputOf(params)
      assert.equal(input.bulletsToReengineer[0].metricOpportunity.opportunity, false)
      return stubResponse([{
        bulletId: 'exp_001_b01', wovenSkills: ['Statistics'], addedMetrics: [],
        rewrittenText: 'Apply Statistics through regression and ARIMA models to forecast demand for 1,500+ SKUs, improving accuracy by 22%',
        interviewDefense: {},
      }])
    },
  })
  assert.ok(tailoredText(out).includes('1,500+') && tailoredText(out).includes('22%'))
  assert.equal(out.weaveQualityGate.metricLane.suggestedMetricCount, 0)
})

await checkAsync('partial declaration hiding a second number reverts (critic 23 Dec)', async () => {
  const out = await batchWeaveBulletsWithLLM({
    experiences: [{
      company: 'SampleCorp', role: 'Data Analyst', dates: 'Jan 2021 - Dec 2022',
      bullets: ['Maintained Git-versioned SQL scripts and kept a data dictionary, so rework dropped'],
    }],
    targetSkills: [],
    targetRole: 'Data Analyst',
    llmGenerate: async () => stubResponse([{
      bulletId: 'exp_001_b01', wovenSkills: [], addedMetrics: ['25%'],
      metricStatus: 'suggested_unverified', metricBasis: 'b',
      rewrittenText: 'Versioned SQL scripts in Git and kept a data dictionary, cutting report rework by about 25% and errors by 45%',
      interviewDefense: {},
    }]),
  })
  assert.ok(!tailoredText(out).includes('45%'), 'hidden second number never lands')
  assert.ok(out.weaveQualityGate.revertedBullets.some((r) => r.bulletId === 'exp_001_b01'))
})

check('spelled count with adjectives is an undeclared metric at the gate (critic 23 Dec)', () => {
  const gate = gateBulletsForDocx([{
    bulletId: 'exp_001_b01',
    original: 'Wrote SQL to extract and validate enterprise data, speeding up downstream analysis',
    rewrittenText: 'Wrote SQL to extract and validate enterprise data for five downstream reporting workflows',
    addedKeywords: [], addedMetrics: [],
  }], { jdKeywords: [] })
  assert.ok(gate.blockedSenseless.some((d) => d.kind === 'metric' && d.reason === 'undeclared_metric_blocked'))
})

console.log(`\n${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)
