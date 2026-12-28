// Lane D (28 Dec): critic->repair precise-brief audit, summary+bullets.
// Every LLM repair brief must carry exact span + location/bulletId +
// rule + expected fix; generic/unlocated faults are vetoed or
// code/admin-blocked, never sent as a generic brief. Stub only, NO paid.
// Run: node tests/verify_laneD_critic_repair_brief_28dec.js
import assert from 'node:assert/strict'
import { buildCriticMessages, parseCriticVerdict, locateCriticIssues,
  buildFixRetryMessages, runDeterministicResumeCritic, preciseFixIssue }
  from '../agents/resume/validation/rewriteCritic.js'
import { checkBulletTense, checkRewrite }
  from '../agents/resume/validation/rewriteGuards.js'
import { buildSpecificInstructions }
  from '../agents/resume/validation/dictionaryRepair.js'
import { buildRetryInstructions, hasActionableRetryInstruction }
  from '../agents/resume/validation/writerRetry.js'
import { buildSummaryCriticFixMessages, validateReaderCritic }
  from '../agents/resume/validation/qualityLanes.js'
import { buildCriticTenseInstruction }
  from '../agents/resume/validation/criticTenseFallback.js'
import { runBulletCriticLoop }
  from '../agents/resume/bulletEngine/criticLoop.js'
import { detectBulletRepetitions }
  from '../agents/resume/orchestration/modeC_hybrid.js'
import { buildWriterRetryPrompt, runWriterRetryPass,
  runFullResumeRewritePass }
  from '../agents/resume/synthesis/fullResumeRewrite.js'

let n = 0
const ok = (cond, msg) => { assert(cond, msg); n++; console.log('ok', n, msg) }
const bullets = [
  { bulletId: 'exp_001_b01', section: 'experience', company: 'HealthCo',
    isCurrentRole: true, original: 'Cleaned claims extracts for reporting.',
    rewritten: 'Cleans claims extracts in SQL, lifting report accuracy for finance teams.',
    addedMetrics: [], addedKeywords: [] },
  { bulletId: 'exp_001_b02', section: 'experience', company: 'HealthCo',
    isCurrentRole: true, original: 'Built dashboards for managers.',
    rewritten: 'Builds Tableau dashboards tracking claim volumes for operations managers.',
    addedMetrics: [], addedKeywords: [] },
]
const summary = 'Data Analyst with 4 years in healthcare analytics using SQL and Tableau for finance reporting teams every month.'

// 1. LLM critic prompt + parse: exact span required, no generic default fix
{
  const [sys] = buildCriticMessages({ summary, bullets })
  ok(/quote the exact offending words/.test(sys.content)
    && /discarded/.test(sys.content), 'critic prompt demands exact span or discard')
  const v = parseCriticVerdict(JSON.stringify({ verdict: 'issues', issues: [
    { bulletId: 'exp_001_b01', type: 'tense', detail: '"lifting" mixes tense' }] }))
  ok(v.issues[0].fix === '', 'missing critic fix stays empty, no canned generic fix')
}

// 2. locateCriticIssues: span-unique reassign, generic veto, summary kept
{
  const { kept, vetoed } = locateCriticIssues([
    { bulletId: null, type: 'tense', detail: '"lifting" is wrong tense', fix: '' },
    { bulletId: null, type: 'generic_bullet', detail: 'bullets feel generic', fix: 'improve them' },
    { bulletId: 'exp_999_b99', type: 'tense', detail: '"Builds" wrong', fix: '' },
    { bulletId: null, type: 'summary_coverage', detail: 'missing SQL', fix: 'add "SQL"' },
  ], { bullets, summary })
  ok(kept[0].bulletId === 'exp_001_b01', 'unlocated bullet fault reassigned by unique quoted span')
  ok(kept.some((i) => i.bulletId === 'exp_001_b02'), 'unknown bulletId reassigned by unique span')
  ok(kept.some((i) => i.type === 'summary_coverage'), 'summary fault kept at summary location')
  ok(vetoed.length === 1 && /unlocated/.test(vetoed[0].vetoReason),
    'generic unlocated critic complaint vetoed, never a generic brief')
}

// 3. buildFixRetryMessages precise entries; section fault not summary
{
  const msgs = buildFixRetryMessages({ bullets, summary, issues: [
    { bulletId: 'exp_001_b01', type: 'tense', detail: '"lifting" mixes tense', fix: '' },
    { bulletId: null, type: 'section_loss', detail: 'certifications item dropped: "PMP 2022"', fix: 'copy verbatim' },
  ] })
  const user = JSON.parse(msgs[1].content)
  const [tense, section] = user.issues
  ok(tense.location === 'bullet exp_001_b01' && tense.span === 'lifting'
    && tense.rule === 'tense' && /Change only "lifting"/.test(tense.expectedFix),
    'fix brief carries location+span+rule+expectedFix')
  ok(section.actionable === false && !('currentSummary' in user),
    'section_loss is code/admin, does not flag summary for rewrite')
  ok(user.bullets.length === 1 && user.bullets[0].bulletId === 'exp_001_b01',
    'only flagged bullet sent to fix writer')
}

// 4. Deterministic critic: stacking/echo/duplicate/dollar exact ids+spans
{
  const det = runDeterministicResumeCritic({ summary: 'Summary with X users.',
    bullets: [
      { bulletId: 'b1', original: 'Cleaned data.', rewritten: 'Cleaned data.',
        addedMetrics: ['10K records', '20 reports'] },
      { bulletId: 'b2', original: 'Built reports.', rewritten: 'Built reports saving $2M yearly.',
        addedMetrics: ['10K records'] },
      { bulletId: 'b3', original: 'Wrote queries.', rewritten: 'Wrote queries.',
        addedMetrics: ['30 queries'] },
    ] })
  const by = (t) => det.issues.filter((i) => i.type === t)
  ok(by('metric_stacking').some((i) => (i.bulletIds || []).includes('b1')
    && /10K records/.test(i.detail)), 'global stacking names stacked bulletIds+metrics')
  ok(by('duplicate_metric')[0].detail.includes('b1')
    && by('duplicate_metric')[0].detail.includes('b2'), 'duplicate metric names both bullets')
  ok(by('invented_experience')[0].detail.includes('"$2M"'), 'dollar fault quotes exact span')
  ok(by('echo_rewrite')[0].bulletIds.join() === 'b1,b3', 'echo fault names exact bulletIds')
  ok(by('x_placeholder')[0].detail.includes('"X"'), 'summary X fault quotes exact token')
}

// 5. checkRewrite/checkBulletTense exact-word fixes
{
  const tense = checkBulletTense('Showcased dashboards and lifted accuracy.', 'present', 'b1')
  ok(tense.length && tense.every((i) => /Change only "/.test(i.fix)),
    'tense fix names exact verb, not rewrite-throughout')
  const chk = checkRewrite({ bullets: [
    { bulletId: 'b1', original: 'Built dashboards.', rewritten: 'Built dashboards [ADD metric] for teams.' },
    ...[2, 3, 4].map((i) => ({ bulletId: `b${i}`, original: `Work ${i} on reports.`,
      rewritten: `Delivered report pack ${i} for finance teams monthly.` })),
  ] })
  ok(chk.errors.some((i) => i.type === 'placeholder' && i.detail.includes('[ADD metric]')),
    'placeholder fault quotes exact span')
  const opener = chk.reviews.find((i) => /Opener "delivered"/i.test(i.detail))
  ok(opener && /b2, b3, b4/.test(opener.detail) && /on b4/.test(opener.fix),
    'opener-repeat review names exact bulletIds to change')
}

// 6. Gate specific instructions: percent/repeated/non-English/near-copy/detail/project
{
  const resume = {
    headline: 'Data Analyst | SQL | Open to Work', summary,
    roles: [
      { title: 'Data Analyst', company: 'HealthCo', dates: 'Jan 2022 - Present', bullets: [
        'Improved forecast accuracy by 20% for monthly planning cycles.',
        'Built SQL SQL SQL reporting packs for finance teams.',
        'Mera kaam hai claims data saaf karna har mahine.',
        'Cut reporting time by 30% for finance packs.',
      ] },
      { title: 'Analyst', company: 'InsureCo', dates: 'Jan 2020 - Dec 2021', bullets: [
        'Reduced reporting turnaround for finance packs monthly.',
      ] },
    ],
    projects: [{ title: 'Claims App', dates: '2023', bullets: [
      'Showcased a dashboard for claim volumes by payer.'] }],
    skillsLines: [{ category: 'Tools', names: ['SQL', 'Tableau'] }],
    originalBullets: [
      'Improved forecast accuracy by 20% for monthly planning cycles with payer mix detail.',
      'Built SQL reporting packs for finance teams.',
      'Cleaned claims data every month.',
      'Cut reporting time by 30% for finance packs.',
      'Reduced reporting turnaround for finance packs monthly.',
      'Showcased a dashboard for claim volumes by payer.'],
  }
  const spec = (fails) => buildSpecificInstructions(fails, resume)
  const pct = spec([{ check: '47 percent measure named', detail: '1 flag []' }])
  ok(pct.instructions.length === 1 && pct.instructions[0].includes('[0_0]')
    && pct.instructions[0].includes('"20%"'),
    'percent brief targets only exact unmeasured percent bullet+span')
  const rep = spec([{ check: '40 repeated term in bullet',
    detail: '1 flag [{"bullet":1,"repeated":["sql"]}]' }])
  ok(rep.instructions[0].includes('[0_1]') && rep.instructions[0].includes('"sql"')
    && !rep.instructions[0].includes('"flag"'),
    'repeated-term brief parses exact bullet+term, not detail first word')
  const hing = spec([{ check: '71 non-English/Hinglish bullets',
    detail: '1 flag ["mera","kaam","hai"]' }])
  ok(hing.instructions.length === 1 && hing.instructions[0].includes('[0_2]')
    && hing.instructions[0].includes('"mera"'),
    'non-English brief only exact bullet+words, not every bullet')
  const near = spec([{ check: '51 near-copy bullets across roles',
    detail: '1 flag [{"roles":["HealthCo","InsureCo"],"coeff":0.6,"shared":["report","finance"],"sharedBigrams":["reporting turnaround","finance packs"]}]' }])
  ok(near.instructions.length === 1 && near.instructions[0].includes('[1_0]'),
    'near-copy brief maps to exact later bullet key')
  const ptr = spec([{ check: 'detail-pointer',
    detail: 'pointer retention 70% (<85%) — restore; dropped: ["payer mix detail"]' }])
  ok(ptr.instructions.length === 1 && ptr.instructions[0].includes('[0_0]')
    && ptr.instructions[0].includes('"payer mix detail"'),
    'detail-pointer brief restores exact dropped phrase at exact slot')
  const projTense = spec([{ check: '3 tense', detail: '1 bullet flag' }])
  ok(projTense.instructions.every((l) => /\[(p?\d+_\d+)\]/.test(l)),
    'tense brief keys are exact bullet/project keys')
  const blockedOnly = buildRetryInstructions(
    [{ check: '41 summary stray sentence', detail: '1 flag ["Short."]' }], resume)
  ok(!hasActionableRetryInstruction(blockedOnly),
    'code/admin-only gate brief buys no writer call')
  ok(hasActionableRetryInstruction(buildRetryInstructions(
    [{ check: '47 percent measure named', detail: '1 flag []' }], resume)),
    'actionable percent brief does buy writer call')
}

// 7. Summary critic-fix: sentence-2 employer repeat, no lead-rule contamination
{
  const resume = { headline: 'Data Analyst | SQL', roles: [
    { title: 'Data Analyst', company: 'HealthCo', dates: 'Jan 2022 - Present',
      bullets: ['Cut reporting time by 30% for finance packs using SQL.'] }] }
  const version = { key: 'versionA', issues: ['employer-repeat:HealthCo'],
    summary: 'Data Analyst with 4 years in healthcare analytics who cut reporting time by 30% using SQL for finance teams. At HealthCo, builds Tableau dashboards and documents metric definitions for operations managers. HealthCo reporting stays consistent across regional teams every single month.' }
  const { messages, faults } = buildSummaryCriticFixMessages(resume, version, { years: 4 })
  ok(faults[0].includes('FAULT employer-repeat') && faults[0].includes('"HealthCo"')
    && faults[0].includes('EXPECTED FIX'), 'summary fault line: rule+span+expected fix')
  ok(/Do NOT add title, years or a result number/.test(messages[0].content),
    'sentence-3 fix not told to add title/years/result')
  ok(!/if the issue is/.test(messages[0].content),
    'no conditional generic fault menu in summary brief')
}

// 8. Critic-tense + reader critic precise contracts (existing loops)
{
  const ins = buildCriticTenseInstruction({ key: '0_1', company: 'HealthCo',
    dates: 'Jan 2022 - Present', current: true, requiredTense: 'present', word: 'galvanizes',
    bullet: 'Lead reporting and galvanizes finance teams monthly.' })
  ok(ins.includes('[0_1]') && ins.includes('"galvanizes"')
    && /Neighbouring words/.test(ins), 'critic-tense brief: key+exact word+neighbours')
  const reader = validateReaderCritic({ score: 6, summaryPick: null,
    weakBullets: [{ key: '0_0', problem: 'weak stuff', fix: 'make it better' }] },
    { roles: [{ bullets: ['Cleans claims extracts in SQL monthly.'] }] })
  ok(reader.weakBullets.length === 0 && reader.genericRejected === 1,
    'reader critic generic finding rejected by code')
}

// 9. Bullet critic loop: exact fault reaches per-bullet writer brief
// (neighbour-grammar merge is defence-in-depth: dictionary repair
// pre-fixes known neighbour faults before the loop checks).
{
  const seen = []
  const out = await runBulletCriticLoop({
    bullets: [{ bulletId: 'b1', section: 'experience', isCurrentRole: false,
      original: 'Built SQL dashboards that triggered alerts for managers.',
      rewritten: 'Built dashboards that triggered alerts for operations managers.' }],
    guardArgs: { knownSkills: ['SQL'] },
    rewriteFn: async ({ feedback, issues }) => {
      seen.push({ feedback, types: issues.map((i) => i.type) })
      return 'Built SQL dashboards that triggered alerts for operations managers.'
    },
  })
  ok(seen.length >= 1 && /\[b1\] rule=keyword_dropped/.test(seen[0].feedback)
    && seen[0].feedback.includes('span="Built dashboards that triggered')
    && /EXPECTED FIX: Restore SQL/.test(seen[0].feedback),
    'per-bullet retry brief: location+rule+span+expected fix')
  ok(out.passed, 'critic loop passes after precise-fix stub rewrite')
}

// 10. ModeC repetition: only colliding metric forbidden
{
  const rep = detectBulletRepetitions([
    { bulletId: 'b1', originalText: 'Cut time by 20% for 500 users.',
      rewrittenText: 'Delivered packs cutting time by 20% for 500 users.' },
    { bulletId: 'b2', originalText: 'Built dashboards for managers.',
      rewrittenText: 'Delivered dashboards cutting effort by 20% for managers.' },
    { bulletId: 'b3', originalText: 'Wrote queries.',
      rewrittenText: 'Delivered queries for finance teams monthly.' },
  ])
  const t = rep.repairTargets.find((x) => x.bulletId === 'b2')
  ok(t && t.forbiddenMetrics.join() === '20%'
    && !t.forbiddenMetrics.includes('500'),
    'repetition brief forbids only exact colliding metric, not verified numbers')
  ok(t.reasons.some((r) => r.includes("'20%'")), 'repetition reason names exact metric')
}

// 11. Writer-retry adapter: named-only bullets, project + tense-word apply
{
  const resume = { summary, headline: 'Data Analyst | SQL | Open to Work',
    roles: [{ company: 'HealthCo', dates: 'Jan 2022 - Present',
      bullets: ['Cleans claims extracts monthly.', 'Builds dashboards monthly.'] }],
    projects: [{ title: 'Claims App', bullets: ['Showcased claim dashboard.'] }],
    addedMetricMeta: [] }
  const instructions = '- [p0_0] "Showcased claim dashboard."\n  CRITIC TENSE FALLBACK: verb "Showcased"'
  const [, user] = buildWriterRetryPrompt({ resume, instructions })
  ok(user.content.includes('[p0_0]') && !user.content.includes('[0_0]')
    && !user.content.includes('CURRENT SUMMARY'),
    'writer-retry sends only named project bullet, no summary')
  const next = await runWriterRetryPass({ resume, instructions,
    llmGenerate: async () => ({ text: JSON.stringify({ bullets: {
      p0_0: { word: 'Showcased', replacement: 'Showcase' } } }) }) })
  ok(next.projects[0].bullets[0].startsWith('Showcase claim'),
    'critic-tense exact-word answer applied to project bullet')
}

// 12. Targeted bullet retry: omitted vs unchanged-hurting fault annotation
{
  const canonical = {
    candidate: { name: 'Test Candidate', targetRole: 'Data Analyst' },
    summary, skills: ['SQL', 'Tableau', 'Python'],
    experiences: [{ company: 'HealthCo', role: 'Data Analyst',
      dates: 'Jan 2022 - Present', bullets: [
        'Cleaned claims extracts and removed duplicate records for reporting.',
        'Built Tableau dashboards for operations managers to track volumes.',
        'Wrote SQL queries to answer finance questions about denials.',
      ] }],
  }
  let retryUser = null
  const llmGenerate = async ({ purpose, messages }) => {
    const system = messages?.[0]?.content || ''
    if (purpose === 'resume_qa_critic')
      return { text: JSON.stringify({ verdict: 'pass', issues: [] }) }
    if (purpose === 'summary_best_of_2')
      return { text: JSON.stringify({ versionA: summary, versionB: summary }) }
    if (purpose === 'reader_critic')
      return { text: JSON.stringify({ score: 7.5, summaryPick: 'versionA',
        summaryPickReason: 'clear', deductions: [], weakBullets: [] }) }
    if (system.includes('fault {rule')) {
      retryUser = JSON.parse(messages[1].content)
      return { text: JSON.stringify({ bullets: retryUser.bullets.map((b) => ({
        bulletId: b.bulletId, isNewAdded: false, addedMetrics: [],
        addedKeywords: [], focusNote: 'fixed',
        rewritten: `Rewrites ${b.text.replace(/^[A-Z][a-z]+ /, '').replace(/\.$/, '')} with clear scope for finance teams.` })) }) }
    }
    if (system.includes('fixing specific problems'))
      return { text: JSON.stringify({ bullets: [] }) }
    // Writer: omit bullet 3, return bullet 1 unchanged (hurting), rewrite 2.
    return { text: JSON.stringify({ rewrittenSummary: summary,
      categorizedSkills: { Tools: ['SQL', 'Tableau', 'Python'] },
      humanRecruiterDiagnosis: [], bullets: [
        { bulletId: 'experience_0_b0', rewritten: canonical.experiences[0].bullets[0],
          isNewAdded: false, addedMetrics: [], addedKeywords: [] },
        { bulletId: 'experience_0_b1',
          rewritten: 'Builds Tableau dashboards tracking claim volumes for weekly operations reviews.',
          isNewAdded: false, addedMetrics: [], addedKeywords: [] },
      ] }) }
  }
  await runFullResumeRewritePass({ canonicalResume: canonical,
    targetRole: 'Data Analyst', detectedDomain: 'healthcare',
    verifiedYoe: '4 years', missingRelevantSkills: [],
    hurtingBulletIds: ['experience_0_b0'], skillsToProve: ['Python'],
    llmGenerate })
  ok(retryUser && retryUser.bullets.length >= 2,
    'targeted retry fired for omitted/unchanged bullets (stub)')
  const rules = (retryUser?.bullets || []).map((b) => b.fault?.rule)
  ok(rules.includes('bullet_omitted_by_writer')
    && rules.includes('hurting_bullet_returned_unchanged'),
    `retry bullets carry exact fault rule per bullet (${rules.join(',')})`)
  ok((retryUser?.bullets || []).every((b) => b.fault?.span && b.fault?.expectedFix),
    'every retry bullet carries span + expectedFix')
  ok(Array.isArray(retryUser?.prepOnlySkillsDoNotWeave),
    'unanchored skills separated as prep-only do-not-weave')
}

console.log(`\nLANE D PRECISE-BRIEF: ${n}/${n} PASS (stub, no paid)`)
