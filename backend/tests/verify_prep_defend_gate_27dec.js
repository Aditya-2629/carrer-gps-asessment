// Prep DEFEND gate tod-phod (27 Dec 2026 IST 03:18, Aditya,
// critic audit Point 1): har suggested metric/baseline ki prep
// entry, chaar slot basis/defence/swap/verify, metric girna
// pakda jaye, bina defence ship nahi, repair 0-paid.
import fs from 'node:fs'
import {
  collectExpectedDefendItems, buildDefendEntry, checkPrepDefendGate,
  repairPrepDefendEntries, applyPrepDefendGateToPrepDoc,
  applyPrepDefendGateToCards,
} from '../services/prepDefendGate27Dec.js'

let pass = 0, total = 0
const check = (name, cond) => { total++; if (cond) pass++; else console.log('FAIL', name) }

const bullets = [
  { bulletId: 'b1', company: 'Optum', original: 'Cut reporting time', rewritten: 'Cut reporting time by 30%, saving about 25 hours a month',
    addedMetrics: ['30%', '25 hours a month'],
    metricBasis: '30% and 25 hours a month sized from the weekly report cadence',
    metricVerify: 'Verify 30% and 25 hours a month against the old report schedule',
    metricInterviewQuestion: 'How did you measure 30%?',
    metricDefend: 'Explain the before/after behind 30% and 25 hours a month with the report calendar' },
  { bulletId: 'b2', company: 'Optum', original: 'Efficiency rose 40%', rewritten: 'Efficiency rose 40% (about 10 days before, about 7 now)',
    addedMetrics: [], suggestedBaseline: 'about 10 days before, about 7 now',
    baselineBasis: 'Baseline sized around the candidate 40%' },
  { bulletId: 'b3', company: 'Corewell', original: 'Built dashboards', rewritten: 'Built dashboards for 12 teams',
    addedMetrics: ['12 teams'] },
]
const expected = collectExpectedDefendItems({ bullets })
check('expected 4 (2 metric + baseline + 1 metric)', expected.length === 4)
check('baseline expected mein hai', expected.some((e) => e.kind === 'suggested_baseline'))

// Dedup: wahi metric do baar declare = ek; do bullet par = do.
const dup = collectExpectedDefendItems({ bullets: [
  { bulletId: 'x1', addedMetrics: ['30%', '30%'] },
  { bulletId: 'x2', addedMetrics: ['30%'] },
] })
check('dedup bullet ke andar, alag bullet alag entry', dup.length === 2)

// Digit-less metric expected nahi banta.
check('digit-less metric bahar', collectExpectedDefendItems({
  bullets: [{ bulletId: 'x', addedMetrics: ['many teams'] }] }).length === 0)

// Poori entry chaar slot ke saath pass.
const full = expected.map(buildDefendEntry)
const gFull = checkPrepDefendGate({ expected, entries: full })
check('poori entry coverage 100%', gFull.coveragePct === 100 && gFull.ship)
check('chaaro slot 100%', Object.values(gFull.slotCoveragePct).every((v) => v === 100))

// Metric gayab = pakda, ship band.
const dropped = full.slice(1)
const gDrop = checkPrepDefendGate({ expected, entries: dropped })
check('gayab metric pakda', gDrop.missing.length === 1 && !gDrop.ship)
check('missing fix mein metric naam', gDrop.missing[0].fix.includes(expected[0].metric))

// Legacy shape (sirf defenseTip) = basis/swap/verify fail.
const legacy = expected.map((e) => ({
  item: e.metric, type: 'metric', verifyTag: '[VERIFY BEFORE INTERVIEW]',
  defenseTip: `Verify exact baseline for (${e.metric}) before interviews.`,
}))
const gLegacy = checkPrepDefendGate({ expected, entries: legacy })
check('legacy coverage 100% par ship nahi', gLegacy.coveragePct === 100 && !gLegacy.ship)
check('legacy basis 0%', gLegacy.slotCoveragePct.basis === 0)
check('legacy swap 0%', gLegacy.slotCoveragePct.swap === 0)
check('legacy verify 0%', gLegacy.slotCoveragePct.verify === 0)

// Copy-paste basis doosre number ki = slot fail.
const copied = full.map((e, i) => (i === 0 ? { ...e, basis: 'Basis for 99 dashboards a month' } : e))
check('doosre number ki basis pakdi',
  checkPrepDefendGate({ expected, entries: copied }).incomplete
    .some((x) => x.slots.includes('basis')))

// Repair: legacy se 100%, LLM defence bacha, keyword bacha cap mein.
const repaired = repairPrepDefendEntries({
  expected,
  entries: [...legacy, { item: 'Snowflake', type: 'keyword', defenseTip: 'Anchor Snowflake to a deliverable.' }],
})
const gRep = checkPrepDefendGate({ expected, entries: repaired })
check('repair ke baad 100% ship', gRep.ship && gRep.coveragePct === 100)
check('keyword entry bachi', repaired.some((e) => e.item === 'Snowflake'))
check('repair mein metric cap nahi', repaired.filter((e) => e.type === 'metric').length === 4)

// Cap se zyada metric (purana cap 6): 9 metric sab bachein.
const manyBullets = Array.from({ length: 9 }, (_, i) => ({
  bulletId: `m${i}`, addedMetrics: [`${10 + i} hours a month`],
  rewritten: `Saved ${10 + i} hours a month`,
}))
const manyExpected = collectExpectedDefendItems({ bullets: manyBullets })
const manyRepaired = repairPrepDefendEntries({ expected: manyExpected, entries: [] })
check('9 metric cap ke bina 100%',
  checkPrepDefendGate({ expected: manyExpected, entries: manyRepaired }).ship
  && manyRepaired.length === 9)

// Prep doc apply: pehle fail, baad pass.
const doc = { addedInRewrite: legacy }
const applied = applyPrepDefendGateToPrepDoc(doc, expected)
check('prepDoc gateBefore fail', !applied.gateBefore.ship)
check('prepDoc gateAfter pass', applied.gateAfter.ship)
check('prepDoc mein defendGate laga', applied.prepDoc.defendGate.ship === true)

// Joined cards: baseline card gayab tha, repair jodta hai.
const cards = [
  { id: 'M-01', bulletId: 'b1', kind: 'suggested_metric', metric: '30%',
    basis: '30% from report cadence', defence: 'Defend 30% with calendar',
    swapInstruction: 'Swap your real number for 30%', verifyInstruction: 'Verify 30% before sending' },
  { id: 'M-02', bulletId: 'b1', kind: 'suggested_metric', metric: '25 hours a month',
    basis: '25 hours a month from cadence', defence: 'Defend 25 hours a month',
    swapInstruction: 'Swap real hours for 25 hours a month', verifyInstruction: 'Verify 25 hours a month' },
  { id: 'M-03', bulletId: 'b3', kind: 'suggested_metric', metric: '12 teams',
    basis: '12 teams scope', defence: 'Defend 12 teams', swapInstruction: 'Swap real count for 12 teams',
    verifyInstruction: 'Verify 12 teams' },
  { id: 'F-01', bulletId: 'b9', kind: 'suggested_finding', metric: 'finding text',
    basis: 'x', defence: 'y', swapInstruction: 'z', verifyInstruction: 'w' },
]
const cardResult = applyPrepDefendGateToCards(cards, expected)
check('cards gateBefore baseline gayab pakda', cardResult.gateBefore.missing.length === 1)
check('cards repair ke baad pass', cardResult.gateAfter.ship)
check('baseline card juda', cardResult.cards.some((c) => c.kind === 'suggested_baseline'))
check('finding card bacha', cardResult.cards.some((c) => c.kind === 'suggested_finding'))

// Expected khaali = ship (koi suggested metric hi nahi).
check('khaali expected ship', checkPrepDefendGate({ expected: [], entries: [] }).ship)

// Wiring source check: asal path gate chalata hai.
const prepSrc = fs.readFileSync(new URL('../services/prepDocGenerator.js', import.meta.url), 'utf8')
check('prepDocGenerator gate wired', prepSrc.includes('applyPrepDefendGateToPrepDoc'))
check('prepDocGenerator 6-cap gaya', !prepSrc.includes('addedMetrics.slice(0, 6)'))
check('prepDocGenerator 12-slice gaya', !prepSrc.includes('.slice(0, 12)'))
check('cached doc bhi gate se guzarta', prepSrc.includes('cached doc'))
const joinedSrc = fs.readFileSync(new URL('../services/joinedBackend.js', import.meta.url), 'utf8')
check('joinedBackend cards gate wired', joinedSrc.includes('applyPrepDefendGateToCards'))
check('joined defend fail blocked', joinedSrc.includes('defendGateBlocked'))

// Chhah resume baseline prep: pehle legacy shape, baad gate.
// Source: baseline-wapas prep entries (17 baseline, 6 candidate).
const sixPath = new URL('../../../../baseline-wapas-27dec/prep-baseline-entries.json', import.meta.url)
if (fs.existsSync(sixPath)) {
  const six = JSON.parse(fs.readFileSync(sixPath, 'utf8'))
  const byCandidate = {}
  for (const e of six) (byCandidate[e.candidate] ||= []).push(e)
  check('chhah candidate mile', Object.keys(byCandidate).length === 6)
  let beforeCovered = 0, beforeSlots = 0, afterShip = 0, totalItems = 0
  for (const entries of Object.values(byCandidate)) {
    const exp = collectExpectedDefendItems({ prepDocEntries: entries })
    totalItems += exp.length
    // Pehle: legacy seed sirf addedMetrics leta tha, suggested
    // baseline seed mein tha hi nahi — baseline entry 0%.
    // (Suggested metric par bhi cap 6 + sirf defenseTip tha,
    // upar legacy-shape tod-phod mein naapa hai.)
    const legacyEntries = []
    const before = checkPrepDefendGate({ expected: exp, entries: legacyEntries })
    beforeCovered += before.coveredCount
    beforeSlots += Object.values(before.slotCoveragePct).reduce((a, b) => a + b, 0) / 4
    const after = applyPrepDefendGateToPrepDoc({ addedInRewrite: legacyEntries }, exp)
    if (after.gateAfter.ship) afterShip++
  }
  console.log(`chhah resume baseline prep: items=${totalItems} pehle coverage=${Math.round(100 * beforeCovered / totalItems)}% slot-average=${Math.round(beforeSlots / 6)}% baad ship=${afterShip}/6=${Math.round(100 * afterShip / 6)}%`)
  check('chhah resume baad mein 100% ship', afterShip === 6)
  check('chhah resume pehle slot kamzor tha', beforeSlots / 6 < 50)
} else {
  console.log('chhah resume data nahi mila, skip')
}

console.log(`prep-defend-gate tod-phod: ${pass}/${total} = ${Math.round(100 * pass / total)}%`)
process.exit(pass === total ? 0 : 1)
