/** Synthesis summary gate tod-phod (Point 4, 27 Dec 2026). Zero-paid. */
import assert from 'assert'
import { checkSynthesisSummary, applySynthesisSummaryGate, buildCandidateSpecificSummary } from '../services/synthesisSummaryGate27Dec.js'
import { executeSinglePassSynthesis, performLocalPreTriage } from '../services/reportGeneration.js'

let pass = 0, total = 0
const t = async (name, fn) => { total++; try { await fn(); pass++; console.log('PASS', name) } catch (e) { console.log('FAIL', name, e.message) } }

const ctx = { targetRole: 'Data Analyst', verifiedSkills: ['SQL', 'Python', 'Tableau'], companies: ['Optum'], metricRatio: 35, coveragePercentage: 62, totalApps90d: 180, calls90d: 4, assessments90d: 2, phaseName: 'Resume to Recruiter Calls' }
const good = { executiveSummary: 'For Data Analyst roles your SQL and Python work at Optum is the strongest proof. You sent 180 applications for 4 recruiter calls, so screens are the first fix.', bottleneck: { title: 'Few recruiter screens', diagnosis: '180 applications brought only 4 calls, so the resume is not passing the first screen.', recommendedPivot: 'Add numbers to SQL bullets and target 10 calls in the next 30 days.' } }
const templateDefault = 'Candidate demonstrates strong foundational technical capabilities in Data Analyst with 62% market competency coverage and high upside in quantified metrics.'

await t('achhi candidate-specific summary pass, flag 0', () => {
  const r = checkSynthesisSummary(good, ctx); assert.strictEqual(r.pass, true, JSON.stringify(r.flags)); assert.strictEqual(r.genericScore, 0)
})
await t('template default pakda: phrase + swap', () => {
  const r = checkSynthesisSummary({ executiveSummary: templateDefault, bottleneck: good.bottleneck }, ctx)
  assert.ok(r.flags.some((f) => f.type === 'template_phrase')); assert.ok(r.genericScore >= 50, r.genericScore)
})
await t('generic hollow summary swap-test fail', () => {
  const r = checkSynthesisSummary({ executiveSummary: 'A results-driven professional with a proven track record, passionate about delivering excellence in a fast-paced environment every single day.', bottleneck: good.bottleneck }, ctx)
  assert.ok(r.flags.some((f) => f.type === 'summary_generic_swap')); assert.ok(r.flags.some((f) => f.type === 'template_phrase'))
})
await t('role naam akela specific nahi', () => {
  const r = checkSynthesisSummary({ executiveSummary: 'This Data Analyst candidate is ready for the next step and should focus on improving the resume and applying to more roles this month.', bottleneck: good.bottleneck }, ctx)
  assert.ok(r.flags.some((f) => f.type === 'summary_generic_swap'))
})
await t('khaali summary flag + fallback lagta hai, score behtar', () => {
  const r = applySynthesisSummaryGate({ executiveSummary: '', bottleneck: good.bottleneck }, ctx)
  assert.strictEqual(r.gate.fallbackUsed, true); assert.ok(r.executiveSummary.includes('SQL'))
  assert.ok(r.gate.genericScore < r.gate.genericScoreBefore)
})
await t('template default par candidate-specific fallback', () => {
  const r = applySynthesisSummaryGate({ executiveSummary: templateDefault, bottleneck: good.bottleneck, isTemplateDefault: true }, ctx)
  assert.strictEqual(r.gate.fallbackUsed, true); assert.ok(!r.executiveSummary.includes('foundational'))
})
await t('LLM summary kabhi badli nahi, sirf flag (flag-only)', () => {
  const weak = 'A dynamic professional with a diverse skill set seeking new opportunities to grow and contribute to a great team in a meaningful way.'
  const r = applySynthesisSummaryGate({ executiveSummary: weak, bottleneck: good.bottleneck }, ctx)
  assert.strictEqual(r.executiveSummary, weak); assert.ok(r.adminFlags.length > 0)
  assert.ok(r.adminFlags.every((f) => f.severity === 'review'))
})
await t('achhi summary reject nahi, admin flag 0', () => {
  const r = applySynthesisSummaryGate(good, ctx)
  assert.strictEqual(r.executiveSummary, good.executiveSummary); assert.strictEqual(r.adminFlags.length, 0)
})
await t('fallback behtar na ho to rollback purani summary + flag', () => {
  // Context khaali: fallback bhi generic, score behtar nahi hoga agar
  // purani summary pehle se specific-ish hai par template-flagged hai.
  const r = applySynthesisSummaryGate({ executiveSummary: 'SQL Python Tableau Optum 180 applications 4 calls strong foundational work shown clearly here today.', bottleneck: good.bottleneck, isTemplateDefault: true }, {})
  assert.strictEqual(r.gate.rolledBack, true); assert.ok(r.executiveSummary.startsWith('SQL Python'))
  assert.ok(r.adminFlags.some((f) => f.reason === 'fallback_rolled_back'))
})
await t('bottleneck duplicate + generic pivot pakda', () => {
  const r = checkSynthesisSummary({ executiveSummary: good.executiveSummary, bottleneck: { diagnosis: 'Resume bullets describe duties rather than measurable business outcomes.', recommendedPivot: 'Resume bullets describe duties rather than measurable business outcomes.' } }, ctx)
  assert.ok(r.flags.some((f) => f.type === 'bottleneck_duplicate')); assert.ok(r.flags.some((f) => f.type === 'template_phrase'))
})
await t('internal ID leak pakda', () => {
  const r = checkSynthesisSummary({ executiveSummary: 'Your exp_001_b01 bullet with SQL and Python at Optum needs a number added to it right away please.', bottleneck: good.bottleneck }, ctx)
  assert.ok(r.flags.some((f) => f.type === 'internal_id_leak'))
})
await t('fallback summary khud gate pass karti hai', () => {
  const s = buildCandidateSpecificSummary(ctx)
  const r = checkSynthesisSummary({ executiveSummary: s, bottleneck: good.bottleneck }, ctx)
  assert.strictEqual(r.pass, true, JSON.stringify(r.flags))
})

// Generic naap pehle/baad: 6 summary corpus (3 template/generic, 3 achhi)
await t('generic naap: pehle flag 0% dikhta tha, ab generic pakda 100%', () => {
  const corpus = [
    templateDefault,
    'A results-driven professional with a proven track record, passionate about delivering excellence in a fast-paced environment every single day.',
    'Candidate demonstrates strong foundational technical capabilities with high upside in quantified metrics and a robust skill set for the role.',
    good.executiveSummary,
    'Your Tableau dashboards at Optum and SQL reporting are proven; 180 applications gave 4 calls, so keyword proof on page one is the fix.',
    'Python and SQL at Optum carry your profile. With 35% of bullets numbered, adding results is the fastest way to more screens.',
  ]
  const beforeFlagged = 0 // gate hi nahi tha
  const results = corpus.map((s) => checkSynthesisSummary({ executiveSummary: s, bottleneck: good.bottleneck }, ctx))
  const genericCaught = results.slice(0, 3).filter((r) => !r.pass).length
  const goodPassed = results.slice(3).filter((r) => r.pass).length
  console.log(`  generic pakda ${genericCaught}/3, achhi pass ${goodPassed}/3, pehle flagged ${beforeFlagged}%`)
  assert.strictEqual(genericCaught, 3); assert.strictEqual(goodPassed, 3)
})

// Wired path: mock synthesis, template default aaye to fallback + flag
await t('wired: LLM fail -> template ki jagah candidate summary + gate output', async () => {
  const triage = performLocalPreTriage({ answers: {}, resumeJson: { experience: [{ company: 'Optum', bullets: ['Built SQL reports for 12 teams'] }], skills: ['SQL', 'Python'] } })
  const gen = async () => { const e = new Error('mock 503'); e.statusCode = 503; throw e }
  const out = await executeSinglePassSynthesis({ triage, user: { answers: {} }, resumeJson: { experience: [{ company: 'Optum', bullets: ['Built SQL reports'] }] }, options: { generateFn: gen } })
  assert.ok(out.synthesisSummaryGate, 'gate output gayab')
  assert.ok(!String(out.executiveSummary).includes('foundational'), out.executiveSummary)
  assert.ok(Array.isArray(out.adminFlags))
})
await t('wired: achhi LLM summary waisi ki waisi, flag 0 synthesis ka', async () => {
  const triage = performLocalPreTriage({ answers: {}, resumeJson: { experience: [{ company: 'Optum', bullets: ['Built SQL reports for 12 teams'] }], skills: ['SQL', 'Python', 'Tableau'] } })
  const payload = JSON.stringify({ executiveSummary: good.executiveSummary, primaryBottleneck: good.bottleneck, bulletRewrites: [], strategicRoadmap: [] })
  const gen = async () => ({ text: payload, actualModel: 'mock' })
  const out = await executeSinglePassSynthesis({ triage, user: { answers: {} }, resumeJson: { experience: [{ company: 'Optum', bullets: ['Built SQL reports'] }] }, options: { generateFn: gen } })
  assert.strictEqual(out.executiveSummary, good.executiveSummary)
  assert.strictEqual(out.adminFlags.filter((f) => f.kind === 'synthesis_summary_review').length, 0, JSON.stringify(out.adminFlags))
})

console.log(`\n${pass}/${total} = ${Math.round((pass / total) * 100)}%`)
if (pass !== total) process.exit(1)
