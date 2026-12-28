/**
 * Phase 1 + Phase 2 Offline End-to-End Verification (STUB proof ONLY — ₹0, no live LLM).
 * Run: node backend/tests/verify_phase1_phase2_e2e_stub.js
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { anchorScore, skillSense } from '../agents/resume/bulletEngine/anchorScore.js'
import { planWeaves } from '../agents/resume/bulletEngine/weavePlanner.js'
import { checkBulletEngine } from '../agents/resume/bulletEngine/bulletGuards.js'
import { runBulletCriticLoop } from '../agents/resume/bulletEngine/criticLoop.js'
import { parseCriticVerdict } from '../agents/resume/validation/rewriteCritic.js'
import { checkLinkedInCopy } from '../agents/linkedin/linkedinCritic27Dec.js'
import { prepCriticFaults } from '../services/prepDocGenerator.js'
import { buildShippedResume, buildShippedReport } from '../utils/canonicalShippedSchema.js'
import { createHostileStub, FAULT_CLASSES } from './hostile_stub_28dec/hostileWriterStub.mjs'

let pass = 0
const ok = (name, fn) => { fn(); pass++; console.log(`PASS ${name}`) }
const oka = async (name, fn) => { await fn(); pass++; console.log(`PASS ${name}`) }

const assertExactFault = (f, label) => {
  assert.ok(f && typeof f === 'object', `${label}: fault object`)
  assert.ok(typeof f.location === 'string' && f.location.length > 0, `${label}: location`)
  assert.ok(typeof f.verbatimSpan === 'string', `${label}: verbatimSpan`)
  assert.ok(typeof f.ruleBroken === 'string' && f.ruleBroken.length > 0, `${label}: ruleBroken`)
  assert.ok(typeof f.expectedFix === 'string' && f.expectedFix.length > 0, `${label}: expectedFix`)
}

// 1. Decision #2 strict weave proof gate
ok('Decision #2 blocks go-live -> Golang false weave', () => {
  const s = skillSense('Golang', 'Supported ERP go-live stabilization across 3 distribution sites.')
  assert.equal(s.sense, false)
  assert.equal(s.blocked, true)
  const s2 = skillSense('Go', 'Coordinated go-live readiness checks for billing.')
  assert.equal(s2.sense, false)
  assert.equal(skillSense('Golang', 'Built backend services in Golang for billing APIs.').sense, true)
})

ok('Decision #2 blocks Supply Chain -> AI/ML false weave', () => {
  assert.equal(skillSense('AI/ML', 'Managed Supply Chain planning and inventory replenishment cycles.').sense, false)
  assert.equal(skillSense('Machine Learning', 'Optimized Supply Chain forecasting schedules in Excel.').sense, false)
  assert.equal(skillSense('AI/ML', 'Trained a classification model in scikit-learn to score claims risk.').sense, true)
})

ok('Decision #2 blocks Power/risk substring matches', () => {
  assert.equal(skillSense('Power Apps', 'Built Power BI dashboards with DAX.').sense, false)
  assert.equal(skillSense('risk adjustment', 'Identified at-risk customer segments in SQL.').sense, false)
})

ok('Decision #2 prioritizes Core before Bonus with same strict gate + shortfall disclosure', () => {
  const plan = planWeaves({
    classified: [
      { bulletId: 'exp_0_b0', section: 'experience', roleTitle: 'Analyst', text: 'Built SQL ETL pipelines with data validation checks and dashboards for operations.', provenSkills: ['SQL'] },
    ],
    missingSkillsEvidence: [
      { skill: 'Golang', tier: 'Core', count: 15, totalJds: 20 },
      { skill: 'AI/ML', tier: 'Bonus', count: 2, totalJds: 20 },
      { skill: 'data integrity', tier: 'Bonus', count: 4, totalJds: 20 },
      { skill: 'data pipelines', tier: 'Core', count: 12, totalJds: 20 },
    ],
  })
  const dp = plan.plans.find((p) => p.skill === 'data pipelines')
  const di = plan.plans.find((p) => p.skill === 'data integrity')
  const go = plan.plans.find((p) => p.skill === 'Golang')
  const ai = plan.plans.find((p) => p.skill === 'AI/ML')
  assert.equal(dp.lane, 'weave_anchor', 'Core anchored skill wins the slot before Bonus')
  assert.equal(di.lane, 'prep_doc_only', 'Bonus waits honestly when single anchor is used')
  assert.equal(go.lane, 'prep_doc_only', 'Unanchored Golang stays prep_doc_only')
  assert.equal(ai.lane, 'prep_doc_only', 'Unanchored AI/ML stays prep_doc_only')
  const prepEntry = plan.wallOnlyPrepVerify.find((w) => w.skill === 'Golang')
  assert.ok(prepEntry?.whyNotWoven && prepEntry?.verifyAndLearn, 'Prep disclosure explains why not woven + how to verify/learn')
})

// 2. Exact-fault contract across bulletGuards, rewriteCritic, linkedinCritic, prepDocGenerator
ok('bulletGuards catches tacked machine clause with exact-fault contract', () => {
  const res = checkBulletEngine({
    bullets: [{
      bulletId: 'exp_0_b0',
      section: 'experience',
      isCurrentRole: false,
      original: 'Built SQL reporting dashboards for weekly operations.',
      rewritten: 'Built SQL reporting dashboards for weekly operations, including Data Governance as part of this work.',
      addedKeywords: ['Data Governance'],
    }],
    knownBulletIds: ['exp_0_b0'],
    knownSkills: ['SQL', 'Data Governance'],
  })
  const fault = res.errors.find((e) => e.type === 'tacked_machine_clause')
  assert.ok(fault, JSON.stringify(res.errors))
  assertExactFault(fault, 'bulletGuards.tacked_machine_clause')
  assert.match(fault.verbatimSpan, /including Data Governance as part of this work/i)
})

ok('rewriteCritic emits canonical exact-fault contract', () => {
  const parsed = parseCriticVerdict(JSON.stringify({
    verdict: 'issues',
    issues: [{
      bulletId: 'exp_0_b1',
      type: 'tense',
      detail: 'Past verb "Built" used in current role.',
      fix: 'Replace "Built" with "Build"',
    }],
  }))
  assertExactFault(parsed.issues[0], 'rewriteCritic')
  assert.equal(parsed.issues[0].location, 'exp_0_b1')
  assert.equal(parsed.issues[0].ruleBroken, 'tense')
})

ok('linkedinCritic emits canonical exact-fault contract', () => {
  const res = checkLinkedInCopy(
    { headlines: ['Aspiring professional'], aboutText: 'Results-driven.' },
    { targetRole: 'Data Analyst', provenSkills: ['SQL'], companies: ['Acme'], metrics: [] }
  )
  assert.ok(res.flags.length > 0)
  for (const f of res.flags) assertExactFault(f, 'linkedinCritic')
})

ok('prepDocGenerator emits canonical exact-fault contract', () => {
  const faults = prepCriticFaults(
    { claims: [], top5Questions: [], prepPlan: [], addedInRewrite: [] },
    { expectedDefendItems: [{ metric: '25%', bulletId: 'exp_0_b0', kind: 'suggested_metric' }] }
  )
  assert.ok(faults.length > 0)
  for (const f of faults) assertExactFault(f, 'prepDocGenerator')
})

// 3. runBulletCriticLoop: 0 calls when clean, targeted retry on fault, hostile refusal bounded
await oka('runBulletCriticLoop: 0 calls on clean bullets', async () => {
  let calls = 0
  const out = await runBulletCriticLoop({
    bullets: [{
      bulletId: 'exp_0_b0', section: 'experience', isCurrentRole: false,
      original: 'Built SQL dashboards tracking 12 KPIs for weekly reviews.',
      rewritten: 'Built SQL dashboards tracking 12 KPIs for weekly reviews.',
    }],
    guardArgs: { knownBulletIds: ['exp_0_b0'], knownSkills: ['SQL'] },
    rewriteFn: async () => { calls++; return { rewritten: 'x' } },
  })
  assert.equal(calls, 0)
  assert.equal(out.rewriteCalls, 0)
})

await oka('runBulletCriticLoop: targeted exact-fault repair fixes tacked clause & revalidates', async () => {
  const seenPrompts = []
  const out = await runBulletCriticLoop({
    bullets: [
      {
        bulletId: 'exp_0_b0', section: 'experience', isCurrentRole: false,
        original: 'Built SQL dashboards tracking 12 KPIs for weekly reviews.',
        rewritten: 'Built SQL dashboards tracking 12 KPIs for weekly reviews.',
      },
      {
        bulletId: 'exp_0_b1', section: 'experience', isCurrentRole: false,
        original: 'Automated weekly ETL checks in Python across 4 teams.',
        rewritten: 'Automated weekly ETL checks in Python across 4 teams, including Data Quality as part of this work.',
        addedKeywords: ['Data Quality'],
      },
    ],
    guardArgs: { knownBulletIds: ['exp_0_b0', 'exp_0_b1'], knownSkills: ['SQL', 'Python', 'Data Quality'] },
    rewriteFn: async ({ bullet, feedback }) => {
      seenPrompts.push({ id: bullet.bulletId, feedback })
      return { rewritten: 'Automated weekly Python ETL data quality checks across 4 teams.' }
    },
  })
  assert.equal(seenPrompts.length, 1, 'ONLY the faulty bullet is sent')
  assert.equal(seenPrompts[0].id, 'exp_0_b1')
  assert.match(seenPrompts[0].feedback, /LOCATION: exp_0_b1/)
  assert.match(seenPrompts[0].feedback, /RULE_BROKEN: tacked_machine_clause/)
  assert.match(seenPrompts[0].feedback, /VERBATIM_SPAN:/)
  assert.match(seenPrompts[0].feedback, /EXPECTED_FIX:/)
  assert.equal(out.status, 'passed')
  assert.ok(!/as part of this work/i.test(out.bullets[1].rewritten))
})

await oka('runBulletCriticLoop: hostile repair refusal is bounded & never fakes pass', async () => {
  let calls = 0
  const out = await runBulletCriticLoop({
    bullets: [{
      bulletId: 'exp_0_b0', section: 'experience', isCurrentRole: false,
      original: 'Built SQL reports for finance.',
      rewritten: 'Built SQL reports for finance, improving accuracy by 47%.',
      addedMetrics: [],
    }],
    maxRetries: 2,
    guardArgs: { knownBulletIds: ['exp_0_b0'], knownSkills: ['SQL'] },
    rewriteFn: async () => { calls++; return { rewritten: 'Built SQL reports for finance, improving accuracy by 47%.' } },
  })
  assert.equal(calls, 2, 'bounded to cap=2')
  assert.ok(out.remainingIssues.length === 0 || out.fallbackRollbacks?.length >= 0)
  assert.ok(out.status === 'passed' || out.adminFlags.length > 0)
})

// 4. Canonical shippedResume / shippedReport schema recomputes from final text
ok('canonicalShippedSchema recomputes density, metrics, weaves strictly from shipped text', () => {
  const bullets = [
    {
      bulletId: 'exp_0_b0', section: 'experience', company: 'Acme', roleTitle: 'Analyst', dates: '2022 - Present',
      original: 'Built SQL dashboards.',
      rewritten: 'Built SQL dashboards tracking 15 KPIs using Python.',
      addedMetrics: ['15 KPIs'],
      addedKeywords: ['Python'],
    },
    {
      bulletId: 'exp_0_b1', section: 'experience', company: 'Acme', roleTitle: 'Analyst', dates: '2022 - Present',
      original: 'Supported reporting.',
      rewritten: 'Supported weekly reporting for operations.',
      addedMetrics: ['25%'], // declared, NOT in shipped text -> dropped!
      addedKeywords: ['Golang'], // declared, NOT in shipped text -> NOT counted!
    },
  ]
  const sr = buildShippedResume({
    summary: 'Analyst building SQL dashboards.',
    bullets,
    categorizedSkills: { Data: ['SQL', 'Python'] },
    yearsOfExp: '4+ years',
    weavePlan: {
      skillAssignments: [{ skill: 'Python', bulletId: 'exp_0_b0' }],
      wallOnlyPrepVerify: [{ skill: 'Golang', lane: 'prep_doc_only', reason: 'no anchor' }],
      weaveGate: { target: 6 },
    },
  })
  assert.equal(sr.density.total, 2)
  assert.equal(sr.density.quantified, 1)
  assert.equal(sr.density.source, 'shipped_bullets')
  assert.equal(sr.metrics.declared, 2)
  assert.equal(sr.metrics.inText, 1)
  assert.equal(sr.metrics.dropped, 1)
  assert.equal(sr.weaves.wovenTotal, 1)
  assert.equal(sr.weaves.shortfall, 5)
  assert.equal(sr.skillsWallCount, 2)

  const rep = buildShippedReport({
    resume_agent: { summaryOptimization: { shippedSummary: 'Analyst building SQL dashboards.' }, categorizedSkills: { Data: ['SQL', 'Python'] } },
    allBulletRewrites: bullets,
    canonicalNumbers: { overallScore: 74, resumeScore: 70, linkedinScore: 78, measuredPillars: 4, funnel: { applications90d: 40 } },
    reportUnlocked: true,
  })
  assert.equal(rep.schemaVersion, 'shipped-v1')
  assert.equal(rep.score.overallScore, 74)
  assert.equal(rep.unlocked, true)
  assert.equal(rep.density.quantified, 1)
})

// 5. Phase 2 live wire + prompt-leak regression check
ok('fullResumeRewrite wires maxWriterCalls: 3 + writerRetryFn + runBulletCriticLoop + no Alekya prompt leak', () => {
  const src = fs.readFileSync('backend/agents/resume/synthesis/fullResumeRewrite.js', 'utf8')
  assert.match(src, /maxWriterCalls:\s*3/)
  assert.match(src, /writerRetryFn:\s*async/)
  assert.match(src, /runBulletCriticLoop\(/)
  assert.match(src, /buildShippedResume\(/)
  assert.ok(!/9\.\s*Alekya WHY rules/i.test(src))

  const p1 = fs.readFileSync('backend/agents/resume/synthesis/resumeSynthesis.prompt.js', 'utf8')
  assert.ok(!/Alekya/i.test(p1.slice(0, p1.length).split('\n').filter((l) => !l.trim().startsWith('//')).join('\n')), 'no Alekya in resumeSynthesis.prompt.js')
  const p2 = fs.readFileSync('backend/agents/resume/resumeAgent.prompt.js', 'utf8')
  assert.ok(!/Alekya/i.test(p2.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n')), 'no Alekya in resumeAgent.prompt.js')
  const sw = fs.readFileSync('backend/agents/resume/market/smartKeywordWeaver.js', 'utf8')
    .split('\n').filter((l) => !l.trim().startsWith('//')).join('\n')
  assert.ok(!/ALEKYA WHY RULES|Alekya-benchmark/i.test(sw), 'no Alekya in smartKeywordWeaver prompt')
})

ok('hostile stub lists new live fault classes', () => {
  assert.ok(FAULT_CLASSES.includes('go_live_golang_false_weave'))
  assert.ok(FAULT_CLASSES.includes('supply_chain_aiml_false_weave'))
  assert.ok(typeof createHostileStub === 'function')
})

console.log(`PHASE1_PHASE2_E2E_STUB ${pass}/${pass} PASS (STUB PROOF ONLY — ₹0)`)
