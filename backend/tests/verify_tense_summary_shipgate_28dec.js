// Fixes 2+4+7 tod-phod (28 Dec 2026, Alekya GPT-OSS local run shapes).
// Zero paid: stub fixtures only. Run: node backend/tests/verify_tense_summary_shipgate_28dec.js
import { repairFinalTenseBullet, neighbourGrammarIssues }
  from '../agents/resume/validation/dictionaryRepair.js'
import { bulletGrammarIssues, collectCriticTenseTasks }
  from '../agents/resume/validation/criticTenseFallback.js'
import { repairFinalShipGate } from '../agents/resume/validation/gateRepairLoop.js'
import { runBulletCriticLoop } from '../agents/resume/bulletEngine/criticLoop.js'
import { stripFirstPersonSummary, checkSummaryVoiceOutput }
  from '../agents/resume/synthesis/summaryVoice27Dec.js'
import { measureSummaryCoverage, repairSummaryCoverage }
  from '../agents/resume/synthesis/summaryCritic27Dec.js'
import { checkBulletTense } from '../agents/resume/validation/rewriteGuards.js'
import { computeShipGate } from '../agents/resume/validation/guardHardening.js'
import { readFileSync } from 'node:fs'

let pass = 0, total = 0
const ck = (name, cond) => { total++; if (cond) { pass++; console.log('PASS', name) } else console.log('FAIL', name) }

// ---- Fix 2: current-role opener dictionary repair on final output ----
const b5 = 'Showcased Spring AI fit for enterprise content workflows by prototyping within Spring Boot microservices on AWS, delivering a working proof-of-concept for HR CMS tagging and search recommendations.'
const b6 = 'Collaborated with QA to validate screen-reader compatibility using JAWS, NVDA and VoiceOver, publishing 200+ WCAG-compliant updates in OpenText CMS with offshore development teams.'
ck('gate errors on Showcased/Collaborated before repair',
  checkBulletTense(b5, 'present', 'experience_0_b5').length > 0
  && checkBulletTense(b6, 'present', 'experience_0_b6').length > 0)
const r5 = repairFinalTenseBullet(b5, { current: true })
const r6 = repairFinalTenseBullet(b6, { current: true })
ck('Showcased -> Showcase (present opener)', r5.text.startsWith('Showcase Spring AI'))
ck('Collaborated -> Collaborate (present opener)', r6.text.startsWith('Collaborate with QA'))
ck('gate clean after final repair',
  checkBulletTense(r5.text, 'present', 'experience_0_b5').length === 0
  && checkBulletTense(r6.text, 'present', 'experience_0_b6').length === 0)
ck('USP facts untouched (AWS, 200+, tools stay)',
  r5.text.includes('AWS') && r6.text.includes('200+') && r6.text.includes('JAWS'))
ck('irregular opener Led -> Lead current, Build -> Built ended',
  repairFinalTenseBullet('Led migration and built tooling.', { current: true }).text
    === 'Lead migration and build tooling.'
  && repairFinalTenseBullet('Build dashboards and run queries.', { current: false }).text
    === 'Built dashboards and ran queries.')
ck('unknown verb never blind-fixed, reported unknown',
  (() => { const r = repairFinalTenseBullet('Zorped dashboards for HR teams.', { current: true })
    return r.text.startsWith('Zorped') && r.unknown.includes('Zorped') })())
ck('consistent present3 bullet not mixed',
  repairFinalTenseBullet('Builds dashboards and runs queries.', { current: true }).text
    === 'Builds dashboards and runs queries.')

// Neighbour-word grammar: infinitive+past, conjunction mismatch.
ck('neighbour check catches and-triggered + to-triggered',
  neighbourGrammarIssues('Build dashboards and triggered alerts.', { current: true }).length === 1
  && neighbourGrammarIssues('Built pipelines to triggered alerts.', { current: false }).length === 1
  && bulletGrammarIssues('Build reports and triggered alerts to decompose data.', { current: true }).length >= 1)
ck('neighbour repair: and triggered -> and trigger, to decompose stays',
  repairFinalTenseBullet('Build dashboards and triggered alerts to decompose services.', { current: true }).text
    === 'Build dashboards and trigger alerts to decompose services.')
ck('neighbour repair: to triggered -> to trigger (ended role)',
  repairFinalTenseBullet('Built pipelines to triggered alerts and decompose data.', { current: false }).text
    === 'Built pipelines to trigger alerts and decompose data.')
ck('noun neighbours not flagged (and reports in Tableau)',
  neighbourGrammarIssues('Built analyses and reports in Tableau for claims teams.', { current: false }).length === 0)
ck('critic tasks: unknown past opener current role, known showcase none',
  collectCriticTenseTasks({ roles: [{ company: 'Collabera', dates: '2024 - Present',
    bullets: ['Zorped Spring AI fit for workflows.', b5] }] })
    .map((t) => t.word).join(',') === 'Zorped')

// Bullet critic loop: dictionary fix without a paid retry.
const loop = await runBulletCriticLoop({
  bullets: [{ bulletId: 'experience_0_b5', section: 'experience', isCurrentRole: true,
    original: 'Showcase Spring AI fit', rewritten: b5, addedKeywords: ['AWS'] }],
  rewriteFn: async () => { throw new Error('paid retry must not run') },
})
ck('critic loop repairs opener, 0 rewrite calls',
  loop.rewriteCalls === 0 && loop.bullets[0].rewritten.startsWith('Showcase')
  && loop.deterministicFixes.length === 1)

// ---- Fix 4: summary no-I + coverage / thin fallback ----
const alekyaSummary = 'Senior Full Stack Software Developer – 6 years: Cut data-retrieval latency by 40% at Abbott Laboratories. I design and deliver React/TypeScript front-ends and Spring Boot microservices, implementing JWT authentication and Spring Security to harden enterprise CMS platforms for Bank of America. I also lead UI migration to Bootstrap 5, reducing technical debt and improving cross-browser consistency.'
const factBullets = [
  'Remediate HR Connect platform for 100,000+ bank employees using semantic HTML5, ARIA, JavaScript, jQuery and Bootstrap',
  'Cut data-retrieval latency by 40% at Abbott Laboratories using React and TypeScript',
  'Lead migration of shared UI components from Bootstrap 4 to Bootstrap 5 across HR modules',
  'Build React/TypeScript proof-of-concepts backed by Spring Boot microservices',
]
const stripped = stripFirstPersonSummary(alekyaSummary)
ck('no-I strip: I design/I also lead removed, facts kept',
  stripped.remainingFirstPerson === 0 && stripped.text.includes('Design and deliver')
  && stripped.text.includes('Lead UI migration') && stripped.text.includes('40%'))
ck('voice gate passes after strip',
  !checkSummaryVoiceOutput(stripped.text, { voice: 'no-i' }).issues
    .some((i) => i.type === 'summary_voice_mismatch'))
const covBefore = measureSummaryCoverage({ summary: alekyaSummary,
  bullets: factBullets, skills: ['React', 'TypeScript', 'Spring Boot', 'Bootstrap'],
  targetRole: 'Senior Full Stack Software Developer' })
ck('top metric measured (100,000+ missing from summary)',
  covBefore.topMetrics.includes('100,000+')
  && covBefore.missingTopMetrics.includes('100,000+'))
const summaryRepair = repairSummaryCoverage({
  summary: alekyaSummary, bullets: factBullets, factBullets,
  skills: ['React', 'TypeScript', 'Spring Boot', 'Bootstrap'],
  targetRole: 'Senior Full Stack Software Developer', voice: 'no-i' })
// 28 Dec lane-2: the old pass appended "Scope: 100,000+ bank
// employees" garble. The top metric (40%) is already covered, so
// no extra metric clause is appended and the second metric is
// honestly reported missing (review), no error-severity remainder.
ck('summary repair: no-I, 40-75 words, no Scope garble, top metric reported missing',
  !/\bI\b/.test(summaryRepair.summary)
  && !/Scope:/.test(summaryRepair.summary)
  && summaryRepair.after.words >= 40 && summaryRepair.after.words <= 75
  && summaryRepair.missingTopFacts.metrics.includes('100,000+')
  && summaryRepair.remainingIssues.every((i) => i.severity === 'review'))
const thin = repairSummaryCoverage({
  summary: 'Data analyst.',
  bullets: ['Built SQL and Python dashboards cutting reporting time by 30% for claims teams',
    'Power BI views track PMPM for 200K+ patient records across regional payer programs',
    'Automated weekly eligibility extracts with Python, saving 6 hours for operations teams'],
  skills: ['SQL', 'Python', 'Power BI'],
  targetRole: 'Healthcare Data Analyst', domainWords: ['healthcare'], voice: 'no-i' })
ck('thin summary fallback built from real facts only',
  thin.actions.some((a) => a.includes('fallback') || a.includes('top-metric'))
  && thin.summary.includes('30%') && thin.summary.includes('SQL')
  && thin.after.words >= 40 && thin.remainingIssues.length === 0)
ck('unsafe first person left + reported, not guessed',
  stripFirstPersonSummary('Teams rely on me for reporting.').remainingFirstPerson === 1)

// ---- Fix 7: blocked ship gate repairs, re-checks, flags only rest ----
const gateErrors = (bullets, summary) => [
  ...bullets.flatMap((b) => checkBulletTense(b.rewritten, 'present', b.bulletId)
    .map((i) => ({ type: 'tense', bulletId: b.bulletId, detail: i.detail || i }))),
  ...(/\bI\b/.test(summary) ? [{ type: 'summary_voice_mismatch' }] : []),
]
const shipBullets = [
  { bulletId: 'experience_0_b5', rewritten: b5 },
  { bulletId: 'experience_0_b6', rewritten: b6 },
]
const before = computeShipGate({ codeErrors: gateErrors(shipBullets, alekyaSummary) })
ck('ship gate blocked before repair (code_tense + summary voice)',
  before.blocked && before.reasons.includes('code_tense')
  && before.reasons.includes('code_summary_voice_mismatch'))
const repairedBullets = shipBullets.map((b) => ({
  ...b, rewritten: repairFinalTenseBullet(b.rewritten, { current: true }).text }))
const after = computeShipGate({
  codeErrors: gateErrors(repairedBullets, summaryRepair.summary) })
ck('ship gate passes after tense+summary repair', !after.blocked && after.reasons.length === 0)

// Structured-lane repairFinalShipGate: mixed current repaired, pure
// finished-past current untouched, summary strip, wall untouched.
const structured = repairFinalShipGate({
  summary: 'I design React apps and I also lead migration work for bank teams.',
  summaryVoice: { voice: 'no-i' },
  roles: [{ company: 'Collabera', dates: '2024 - Present', bullets: [
    'Showcased Spring AI fit and published updates for HR teams.',
    'Reduced manual work 30% for analysts.',
    'Build dashboards and triggered alerts.'] }],
  skillsLines: [{ category: 'Core', names: ['React', 'TypeScript'] }],
}, {})
ck('structured ship repair: mixed + neighbour fixed, finished past kept, wall intact',
  structured.resume.roles[0].bullets[0].startsWith('Showcase')
  && structured.resume.roles[0].bullets[1] === 'Reduced manual work 30% for analysts.'
  && structured.resume.roles[0].bullets[2].includes('and trigger alerts')
  && !/\bI\b/.test(structured.resume.summary)
  && structured.resume.skillsLines[0].names.length === 2)

// Wiring: final repair runs in fullResumeRewrite before flagging.
const src = readFileSync(new URL(
  '../agents/resume/synthesis/fullResumeRewrite.js', import.meta.url), 'utf8')
ck('fullResumeRewrite ship-gate repair wired before admin flags',
  src.includes('shipGateRepair') && src.includes('repairFinalTenseBullet')
  && src.includes('repairSummaryCoverage')
  && src.indexOf('Ship-gate repair before flagging')
    < src.indexOf('const adminFlags = buildAdminFlags')
  && src.includes('Only what remains AFTER ship-gate repair is flagged'))

console.log(`\ntense-summary-shipgate 28dec: ${pass}/${total} = ${Math.round(100 * pass / total)}% PASS (referent ${total} checks)`)
process.exit(pass === total ? 0 : 1)
