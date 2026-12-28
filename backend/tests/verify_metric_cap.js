/**
 * Metric-cap suite (STUB llmGenerate — no live call, no DOCX).
 * Run: node backend/tests/verify_metric_cap.js
 *
 * v7 (23 Dec 2026): resume-wide cap of 6 percentage/result numbers in
 * the final bullets, enforced in code (weaver assemble + DOCX gate),
 * not just the writer brief. Original candidate percentages consume
 * slots first and are preserved; suggested percentages fill only the
 * remaining slots, strongest first; excess is reverted/stripped with
 * reason metric_cap_exceeded visible in blocked list + prep entries.
 * Declared suggested result >50% blocked (scope share excepted),
 * basis-empty declared metric kept with reconstructed flagged basis
 * (Lane A audit 28 Dec), undeclared still
 * blocked, scope/time/count numbers uncapped.
 */
import assert from 'node:assert/strict'
import {
  batchWeaveBulletsWithLLM,
  BULLET_REWRITE_CACHE,
  BATCH_WEAVER_SYSTEM_PROMPT,
} from '../agents/resume/market/smartKeywordWeaver.js'
import { gateBulletsForDocx } from '../services/confirmationRecord.js'
import { checkRewrite } from '../agents/resume/validation/rewriteGuards.js'
import {
  RESULT_PERCENT_CAP, resultClaimTokensIn, declaredResultClaim,
  suggestedMetricPolicyViolations,
} from '../agents/resume/bulletEngine/metricLadder.js'
import { stripSuggestedMetrics } from '../services/docxGate.js'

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
const resultPercentCount = (text) =>
  resultClaimTokensIn(text).filter((c) => !c.scope).length
const LONG_BASIS = 'Baseline was measured over a full quarter of weekly cycles, the change removed the main manual step, and this size is the modest end of what that step accounted for.'
const gateBullet = (i, pct, basis = LONG_BASIS) => ({
  bulletId: `exp_001_b${String(i).padStart(2, '0')}`,
  original: `Maintained reporting workflow number ${i} for operations teams and tracked exceptions`,
  rewrittenText: `Streamlined reporting workflow number ${i} for operations teams, cutting exception handling effort by about ${pct}%`,
  addedKeywords: [], addedMetrics: [`${pct}%`], metricStatus: 'suggested_unverified',
  metricBasis: basis, metricVerify: 'Check before/after counts.',
  metricInterviewQuestion: `${pct}% of what?`, metricDefend: 'Baseline and window.',
})

console.log('== metric cap (STUB) ==')
assert.equal(RESULT_PERCENT_CAP, 6)

check('brief tells writer the cap, slots, scope/time preference', () => {
  assert.match(BATCH_WEAVER_SYSTEM_PROMPT, /RESUME-WIDE CAP/)
  assert.match(BATCH_WEAVER_SYSTEM_PROMPT, /at most 6 percentage\/result numbers/)
  assert.match(BATCH_WEAVER_SYSTEM_PROMPT, /Prefer scope/)
  assert.match(BATCH_WEAVER_SYSTEM_PROMPT, /over 50% is blocked/)
})

check('gate: declared 95% blocked/stripped with reason, not default-allowed', () => {
  const gate = gateBulletsForDocx([gateBullet(1, 95)], { jdKeywords: [] })
  assert.ok(!gate.gatedBullets.some((b) => /95%/.test(b.rewrittenText)), '95% stripped from gated bullet')
  assert.ok(gate.blockedSenseless.some((d) =>
    d.kind === 'metric' && d.reason === 'suggested_metric_too_large'))
  assert.ok(gate.prepDocEntries.some((e) =>
    e.kind === 'suggested_metric' && e.status === 'blocked' &&
    e.reason === 'suggested_metric_too_large'))
  assert.ok(!gate.defaultAllowed.some((d) => d.kind === 'metric'))
})

check('gate: basis-empty declared metric kept, basis reconstructed+flagged', () => {
  const b = { ...gateBullet(1, 25), metricBasis: '', metricVerify: '', metricDefend: '' }
  const gate = gateBulletsForDocx([b], { jdKeywords: [] })
  assert.ok(gate.gatedBullets.some((x) => /25%/.test(x.rewrittenText)), 'clean rewrite kept')
  assert.ok(!gate.blockedSenseless.some((d) => d.reason === 'metric_basis_missing'))
  assert.ok(gate.prepDocEntries.some((e) => e.kind === 'suggested_metric'
    && e.status === 'default_allowed_disclosed' && e.basisMissing === true
    && /not stored/.test(e.metricBasis || '')))
  assert.ok(gate.defaultAllowed.some((d) => d.kind === 'metric' && d.basisMissing === true))
})

check('checkRewrite: huge declared % is error, basis-empty is review only', () => {
  const huge = checkRewrite({ bullets: [{
    bulletId: 'b1', section: 'experience', company: 'SampleCorp', isCurrentRole: false,
    original: 'Maintained reporting workflow for operations teams and tracked exceptions',
    rewritten: 'Streamlined reporting workflow for operations teams, cutting exception effort by 95%',
    addedMetrics: ['95%'], addedKeywords: [], metricStatus: 'suggested_unverified',
    metricBasis: LONG_BASIS,
  }] })
  assert.ok(huge.issues.some((i) => i.type === 'suggested_metric_too_large' && i.severity === 'error'),
    JSON.stringify(huge.issues))
  const noBasis = checkRewrite({ bullets: [{
    bulletId: 'b1', section: 'experience', company: 'SampleCorp', isCurrentRole: false,
    original: 'Maintained reporting workflow for operations teams and tracked exceptions',
    rewritten: 'Streamlined reporting workflow for operations teams, cutting exception effort by 25%',
    addedMetrics: ['25%'], addedKeywords: [], metricStatus: 'suggested_unverified',
    metricBasis: '',
  }] })
  assert.ok(noBasis.issues.some((i) => i.type === 'metric_basis_missing' && i.severity === 'review'))
  assert.ok(!noBasis.issues.some((i) => i.type === 'metric_basis_missing' && i.severity === 'error'))
})

check('gate cap: originals preserved first, strongest suggested fill, excess dropped-by-cap disclosed', () => {
  const originals = [11, 22].map((pct, i) => ({
    bulletId: `exp_001_b0${i + 1}`,
    original: `Forecast demand for regional warehouses, improving forecast accuracy by ${pct}%`,
    rewrittenText: `Built demand forecasts for regional warehouses, improving forecast accuracy by ${pct}%`,
    addedKeywords: [], addedMetrics: [],
  }))
  // 8 suggested: four believable with long basis, four weaker/thin.
  const strong = [15, 20, 25, 30].map((pct, i) => gateBullet(i + 3, pct, LONG_BASIS))
  const weak = [40, 45, 10, 12].map((pct, i) => gateBullet(i + 7, pct, 'Rough guess from memory.'))
  const gate = gateBulletsForDocx([...originals, ...strong, ...weak], { jdKeywords: [] })
  const finalText = gate.gatedBullets.map((b) => b.rewrittenText).join('\n')
  assert.equal(resultPercentCount(finalText), 6, `final result % count: ${finalText}`)
  assert.ok(finalText.includes('11%') && finalText.includes('22%'), 'originals preserved')
  for (const pct of [15, 20, 25, 30]) assert.ok(finalText.includes(`${pct}%`), `strong ${pct}% kept`)
  for (const pct of [40, 45, 10, 12]) assert.ok(!finalText.includes(`${pct}%`), `weak ${pct}% dropped`)
  assert.equal(gate.metricCap.limit, 6)
  assert.equal(gate.metricCap.preservedResultPercentCount, 2)
  assert.equal(gate.metricCap.suggestedKeptCount, 4)
  assert.equal(gate.metricCap.droppedByCap.length, 4)
  assert.ok(gate.blockedSenseless.filter((d) => d.reason === 'metric_cap_exceeded').length >= 4)
  const prepCap = gate.prepDocEntries.filter((e) => e.reason === 'metric_cap_exceeded')
  assert.equal(prepCap.length, 4)
  assert.ok(prepCap.every((e) => /dropped by the resume-wide metric cap/.test(e.question)))
  // Stripped bullets stay coherent: no dangling "by about".
  assert.ok(!/by about[.,\s]*$/m.test(finalText), finalText)
})

check('gate: scope/time/count numbers are not capped, scope-share % over 50 allowed', () => {
  const scopeBullets = [
    ['1,500+ SKUs', 'Forecast demand across 1,500+ SKUs for weekly replenishment planning'],
    ['12 dashboards', 'Built 12 dashboards covering operational KPIs for weekly reviews'],
    ['6 hours', 'Automated weekly reporting packs, saving 6 hours of manual effort'],
    ['80% of SKUs', 'Built exception reports covering 80% of SKUs in the regional catalogue'],
    ['25+ teams', 'Supported 25+ teams with validated extracts for monthly close'],
    ['40 reports', 'Maintained 40 reports for finance and operations stakeholders'],
    ['3 regions', 'Standardised metric definitions across 3 regions for planning'],
    ['9 workflows', 'Documented 9 workflows for data quality checks and sign-off'],
  ].map(([metric, rewrittenText], i) => ({
    bulletId: `exp_001_b${String(i + 1).padStart(2, '0')}`,
    original: `Handled operational reporting work item ${i + 1} for business teams`,
    rewrittenText, addedKeywords: [], addedMetrics: [metric],
    metricStatus: 'suggested_unverified', metricBasis: LONG_BASIS,
  }))
  const gate = gateBulletsForDocx(scopeBullets, { jdKeywords: [] })
  assert.equal(gate.gatedBullets.length, 8)
  assert.ok(!gate.blockedSenseless.some((d) => d.reason === 'metric_cap_exceeded'))
  assert.ok(!gate.blockedSenseless.some((d) => d.reason === 'suggested_metric_too_large'),
    '80% of SKUs is scope share, not a result claim')
  assert.equal(gate.defaultAllowed.filter((d) => d.kind === 'metric').length, 8)
})

check('gate: undeclared % still blocked even under the cap', () => {
  const gate = gateBulletsForDocx([{
    bulletId: 'exp_001_b01',
    original: 'Kept a data dictionary, so rework dropped',
    rewrittenText: 'Kept a data dictionary, cutting rework by about 25%',
    addedKeywords: [], addedMetrics: [],
  }], { jdKeywords: [] })
  assert.ok(gate.blockedSenseless.some((d) => d.reason === 'undeclared_metric_blocked'))
  assert.ok(!gate.gatedBullets.some((b) => /25%/.test(b.rewrittenText)))
})

// Weaver stub: N metric-weak bullets, writer suggests a % on each.
const WEAVER_WORK = [
  ['inventory exception reports', 'exception handling effort'],
  ['supplier lead time trackers', 'manual follow-up effort'],
  ['warehouse stock dashboards', 'stock checking effort'],
  ['finance close checklists', 'close preparation effort'],
  ['sales pipeline summaries', 'pipeline review effort'],
  ['customer ticket triage sheets', 'ticket sorting effort'],
  ['procurement order logs', 'order chasing effort'],
  ['quality inspection records', 'inspection logging effort'],
  ['delivery route planners', 'route planning effort'],
]
const weaverRun = async (pcts, { originalPcts = [] } = {}) => {
  const bullets = [
    ...originalPcts.map((pct, i) =>
      `Forecast demand for warehouse zone ${i + 1}, improving forecast accuracy by ${pct}%`),
    ...WEAVER_WORK.slice(0, pcts.length).map(([work]) =>
      `Maintained ${work} for operations teams and tracked recurring issues`),
  ]
  let seenPrompt = null
  const out = await batchWeaveBulletsWithLLM({
    experiences: [{
      company: 'SampleCorp', role: 'Data Analyst', dates: 'Jan 2021 - Dec 2022', bullets,
    }],
    targetSkills: [],
    targetRole: 'Data Analyst',
    llmGenerate: async (params) => {
      seenPrompt = promptInputOf(params)
      return stubResponse(pcts.map((pct, i) => {
        const [work, effort] = WEAVER_WORK[i]
        const bulletId = `exp_001_b${String(originalPcts.length + i + 1).padStart(2, '0')}`
        return {
          bulletId, wovenSkills: [],
          addedMetrics: [`${pct}%`], metricStatus: 'suggested_unverified',
          metricBasis: LONG_BASIS,
          metricVerify: 'Check before/after counts.',
          metricInterviewQuestion: `${pct}% of what?`,
          metricDefend: 'Baseline count and measurement window.',
          rewrittenText: `Streamlined ${work} for operations teams, cutting ${effort} by about ${pct}%`,
          interviewDefense: {},
        }
      }))
    },
  })
  return { out, seenPrompt }
}

await checkAsync('weaver cap: 9 suggested % -> 6 kept, 3 reverted dropped-by-cap with prep entries', async () => {
  const { out, seenPrompt } = await weaverRun([15, 18, 20, 22, 25, 28, 30, 33, 35])
  assert.equal(seenPrompt.metricCap.limit, 6)
  assert.equal(seenPrompt.metricCap.suggestedResultPercentSlots, 6)
  const text = tailoredText(out)
  assert.equal(resultPercentCount(text), 6, text)
  const lane = out.weaveQualityGate.metricLane
  assert.equal(lane.metricCap.droppedByCap.length, 3)
  assert.equal(lane.droppedByCap.length, 3)
  assert.equal(lane.prepDocEntries.length, 3)
  assert.ok(lane.prepDocEntries.every((e) =>
    e.reason === 'metric_cap_exceeded' && /dropped by the resume-wide metric cap/.test(e.question)))
  assert.ok(out.weaveQualityGate.revertedBullets.some((r) =>
    r.issues.some((i) => i.type === 'metric_cap_exceeded')))
  assert.ok(out.weaveQualityGate.adminFlags.some((f) => f.kind === 'metric_cap_exceeded'))
  assert.equal(lane.suggestedMetricCount, 6)
})

await checkAsync('weaver cap: original % preserved preferentially, suggested fill remaining slots only', async () => {
  const { out, seenPrompt } = await weaverRun([15, 20, 25, 30, 35], { originalPcts: [11, 22, 33, 44] })
  assert.equal(seenPrompt.metricCap.preservedOriginalResultPercentCount, 4)
  assert.equal(seenPrompt.metricCap.suggestedResultPercentSlots, 2)
  const text = tailoredText(out)
  assert.equal(resultPercentCount(text), 6, text)
  for (const pct of [11, 22, 33, 44]) assert.ok(text.includes(`${pct}%`), `original ${pct}% kept`)
  assert.equal(out.weaveQualityGate.metricLane.droppedByCap.length, 3)
})

await checkAsync('weaver: declared 95% reverts, basis-empty declared kept+flagged', async () => {
  const huge = await weaverRun([95])
  assert.ok(!tailoredText(huge.out).includes('95%'))
  assert.ok(huge.out.weaveQualityGate.revertedBullets.some((r) =>
    r.issues.some((i) => i.type === 'suggested_metric_too_large')),
    JSON.stringify(huge.out.weaveQualityGate.revertedBullets))

  BULLET_REWRITE_CACHE.clear()
  const out = await batchWeaveBulletsWithLLM({
    experiences: [{
      company: 'SampleCorp', role: 'Data Analyst', dates: 'Jan 2021 - Dec 2022',
      bullets: ['Maintained inventory exception reports for operations teams and tracked recurring issues'],
    }],
    targetSkills: [], targetRole: 'Data Analyst',
    llmGenerate: async () => stubResponse([{
      bulletId: 'exp_001_b01', wovenSkills: [],
      addedMetrics: ['25%'], metricStatus: 'suggested_unverified',
      metricBasis: '', metricVerify: '', metricInterviewQuestion: '', metricDefend: '',
      rewrittenText: 'Streamlined inventory exception reports for operations teams, cutting exception handling effort by about 25%',
      interviewDefense: {},
    }]),
  })
  assert.ok(tailoredText(out).includes('25%'), 'basis-empty clean rewrite kept')
  assert.ok(!out.weaveQualityGate.revertedBullets.some((r) =>
    r.issues.some((i) => i.type === 'metric_basis_missing')),
    JSON.stringify(out.weaveQualityGate.revertedBullets))
})


// ---- critic v8/D tod-phod probes: fraction claims, basis, strip ----
const FRACTION_BASIS = 'Dashboards covering the KPIs planners asked about most answer the routine questions directly, so this size is a modest, checkable fall for self-service replacing team requests.'
const fractionBullet = (rewrittenText, addedMetrics = [], extra = {}) => ({
  bulletId: 'exp_001_b01',
  original: 'Maintained planning dashboards for operations teams and tracked recurring stakeholder requests',
  rewrittenText, addedKeywords: [], addedMetrics,
  ...(addedMetrics.length ? {
    metricStatus: 'suggested_unverified', metricBasis: FRACTION_BASIS,
    metricVerify: 'Check before/after request counts.',
    metricInterviewQuestion: 'A third of what baseline?',
    metricDefend: 'Baseline request volume and measurement window.',
  } : {}),
  ...extra,
})

check('fraction tokenizer: every spelling is a sized result claim, calendar/scope pass', () => {
  const valueOf = (t) => resultClaimTokensIn(t).filter((c) => !c.scope)[0]?.value
  assert.equal(valueOf('cutting ad hoc requests by one-third'), 33)
  assert.equal(valueOf('cutting ad hoc requests by one third'), 33)
  assert.equal(valueOf('cutting ad hoc requests by about a third'), 33)
  assert.equal(valueOf('a third fewer ad hoc requests'), 33)
  assert.equal(valueOf('cutting requests by a quarter'), 25)
  assert.equal(valueOf('cutting requests by one-quarter'), 25)
  assert.equal(valueOf('cutting requests by one-fifth'), 20)
  assert.equal(valueOf('cutting effort by two-thirds'), 67)
  assert.equal(valueOf('cutting requests by three-quarters'), 75)
  assert.equal(valueOf('cutting manual effort by about half'), 50)
  assert.equal(valueOf('halved turnaround for weekly reporting'), 50)
  assert.equal(resultClaimTokensIn('cutting manual effort by about half').length, 1)
  assert.equal(resultClaimTokensIn('led the first quarter review with stakeholders').length, 0)
  assert.equal(resultClaimTokensIn('ran a half-day workshop for planning teams').length, 0)
  assert.equal(resultClaimTokensIn('covering one-third of SKUs in the catalogue').length, 0)
  assert.equal(declaredResultClaim('two-thirds', 'cutting effort by two-thirds')?.value, 67)
  assert.equal(declaredResultClaim('about a third', 'cutting requests by about a third')?.value, 33)
})

check('gate: undeclared fraction variants blocked, gated text clean', () => {
  for (const phrase of ['by one-third', 'by a quarter', 'by three-quarters', 'by one-fifth']) {
    const gate = gateBulletsForDocx([fractionBullet(
      `Built planning dashboards for operations teams, cutting ad hoc requests ${phrase}`)],
      { jdKeywords: [] })
    assert.ok(gate.blockedSenseless.some((d) => d.reason === 'undeclared_metric_blocked'),
      phrase)
    const gated = gate.gatedBullets.map((b) => b.rewrittenText).join('\n')
    assert.ok(!/one-third|a quarter|three-quarters|one-fifth/.test(gated), gated)
    assert.ok(!/by about\.|for of|-\d/.test(gated), gated)
    assert.ok(!gate.defaultAllowed.some((d) => d.kind === 'metric'), phrase)
  }
})

check('gate: declared two-thirds size-blocked; declared about-a-third kept in cap slot', () => {
  const huge = gateBulletsForDocx([fractionBullet(
    'Built planning dashboards for operations teams, cutting ad hoc requests by two-thirds',
    ['two-thirds'])], { jdKeywords: [] })
  assert.ok(huge.blockedSenseless.some((d) => d.reason === 'suggested_metric_too_large'))
  assert.ok(!huge.gatedBullets.some((b) => /two-thirds/.test(b.rewrittenText)))
  assert.ok(huge.prepDocEntries.some((e) =>
    e.reason === 'suggested_metric_too_large' && e.status === 'blocked'))
  // D's declared metric barkarar: 33% < 50, basis quality, cap slot.
  const kept = gateBulletsForDocx([fractionBullet(
    'Built planning dashboards for 40+ users, cutting routine ad hoc requests by about a third',
    ['about a third'])], { jdKeywords: [] })
  assert.ok(kept.gatedBullets.some((b) => /about a third/.test(b.rewrittenText)))
  assert.equal(kept.metricCap.suggestedKeptCount, 1)
  assert.ok(kept.defaultAllowed.some((d) => d.kind === 'metric'))
  assert.ok(kept.prepDocEntries.some((e) =>
    e.kind === 'suggested_metric' && e.status === 'default_allowed_disclosed'))
})

check('gate cap: declared fraction consumes a slot (excess dropped-by-cap)', () => {
  const originals = [11, 22, 33, 44, 18, 27].map((pct, i) => ({
    bulletId: `exp_001_b0${i + 1}`,
    original: `Forecast demand for regional warehouses, improving forecast accuracy by ${pct}%`,
    rewrittenText: `Built demand forecasts for regional warehouses, improving forecast accuracy by ${pct}%`,
    addedKeywords: [], addedMetrics: [],
  }))
  const gate = gateBulletsForDocx([...originals, {
    ...fractionBullet(
      'Built planning dashboards for operations teams, cutting ad hoc requests by one-third',
      ['one-third']),
    bulletId: 'exp_001_b07',
  }], { jdKeywords: [] })
  assert.equal(gate.metricCap.preservedResultPercentCount, 6)
  assert.equal(gate.metricCap.suggestedSlots, 0)
  assert.equal(gate.metricCap.droppedByCap.length, 1)
  assert.ok(gate.blockedSenseless.some((d) => d.reason === 'metric_cap_exceeded'))
  const gated = gate.gatedBullets.map((b) => b.rewrittenText).join('\n')
  assert.ok(!/one-third/.test(gated), gated)
  assert.ok(!/by about\.|for of/.test(gated), gated)
})

check('basis: legacy shape and junk basis kept+flagged at gate + checkRewrite', () => {
  const legacy = {
    bulletId: 'exp_001_b01',
    original: 'Maintained reporting workflow for operations teams and tracked exceptions',
    rewrittenText: 'Streamlined reporting workflow for operations teams, cutting exception effort by 30%',
    addedKeywords: [], addedMetrics: ['30%'], metricStatus: 'suggested_unverified',
  }
  for (const bullet of [legacy, { ...legacy, metricBasis: 'a'.repeat(21) },
      { ...legacy, metricBasis: 'basis basis basis basis basis' }]) {
    const gate = gateBulletsForDocx([bullet], { jdKeywords: [] })
    assert.ok(!gate.blockedSenseless.some((d) => d.reason === 'metric_basis_missing'),
      JSON.stringify(bullet.metricBasis))
    assert.ok(gate.gatedBullets.some((b) => /30%/.test(b.rewrittenText)), 'clean rewrite kept')
    assert.ok(gate.defaultAllowed.some((d) => d.kind === 'metric' && d.basisMissing === true))
    assert.ok(gate.prepDocEntries.some((e) => e.basisMissing === true && /not stored/.test(e.metricBasis || '')))
  }
  const checked = checkRewrite({ bullets: [{
    bulletId: 'b1', section: 'experience', company: 'SampleCorp', isCurrentRole: false,
    original: legacy.original, rewritten: legacy.rewrittenText,
    addedMetrics: ['30%'], addedKeywords: [], metricStatus: 'suggested_unverified',
    metricBasis: 'a'.repeat(21),
  }] })
  assert.ok(checked.issues.some((i) =>
    i.type === 'metric_basis_missing' && i.severity === 'review'))
  assert.deepEqual(suggestedMetricPolicyViolations({
    declaredMetrics: ['30%'], rewrittenText: legacy.rewrittenText, bullet: {},
  }), [])
})

check('strip grammar: torn lines fail closed, clean strips stay clean', () => {
  assert.equal(stripSuggestedMetrics(
    'Automated weekly review packs, saving roughly 2-3 hours of weekly prep.',
    ['2-3 hours']), null)
  assert.equal(stripSuggestedMetrics(
    'Cutting effort for 95% of reports across planning teams.', ['95%']), null)
  assert.equal(stripSuggestedMetrics(
    'Automated weekly reporting, making prep twice as fast.', ['twice as fast']), null)
  assert.equal(stripSuggestedMetrics(
    'Built dashboards for 40+ users, cutting ad hoc requests by about a third.',
    ['one-third']),
    'Built dashboards for 40+ users, cutting ad hoc requests.')
  assert.equal(stripSuggestedMetrics(
    'Streamlined reporting workflow, cutting exception effort by about 25%',
    ['25%']),
    'Streamlined reporting workflow, cutting exception effort')
})

await checkAsync('weaver: undeclared one-third and declared two-thirds revert', async () => {
  const run = async (rewrite) => {
    BULLET_REWRITE_CACHE.clear()
    return batchWeaveBulletsWithLLM({
      experiences: [{
        company: 'SampleCorp', role: 'Data Analyst', dates: 'Jan 2021 - Dec 2022',
        bullets: ['Maintained planning dashboards for operations teams and tracked recurring stakeholder requests'],
      }],
      targetSkills: [], targetRole: 'Data Analyst',
      llmGenerate: async () => stubResponse([{
        bulletId: 'exp_001_b01', wovenSkills: [], interviewDefense: {}, ...rewrite,
      }]),
    })
  }
  const undeclared = await run({
    addedMetrics: [],
    rewrittenText: 'Built planning dashboards for operations teams, cutting ad hoc requests by one-third',
  })
  assert.ok(!tailoredText(undeclared).includes('one-third'))
  assert.ok(undeclared.weaveQualityGate.revertedBullets.some((r) =>
    r.issues.some((i) => i.type === 'metric_unflagged')),
    JSON.stringify(undeclared.weaveQualityGate.revertedBullets))
  const huge = await run({
    addedMetrics: ['two-thirds'], metricStatus: 'suggested_unverified',
    metricBasis: FRACTION_BASIS, metricVerify: 'Check counts.',
    metricInterviewQuestion: 'Two-thirds of what?', metricDefend: 'Baseline and window.',
    rewrittenText: 'Built planning dashboards for operations teams, cutting ad hoc requests by two-thirds',
  })
  assert.ok(!tailoredText(huge).includes('two-thirds'))
  assert.ok(huge.weaveQualityGate.revertedBullets.some((r) =>
    r.issues.some((i) => i.type === 'suggested_metric_too_large')),
    JSON.stringify(huge.weaveQualityGate.revertedBullets))
})

console.log(`\n${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)
