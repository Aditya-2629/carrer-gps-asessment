// Lane A ship-gate trace, verify9 (28 Dec 2026), zero paid, stub only.
// Flags traced: deterministic_invented_number (baseline pair + React.js 19
// version), bullet_engine_undeclared_skill_weave (alias js in React.js),
// bullet_engine_invented_outcome_claim ("implemented end-" hyphen split),
// quality_lanes_check_56 (across repair scope), quality_lanes_
// critic_tense_fallback ("contributed to decomposing"), critic rollback
// protecting baseline halves + truncated-tail "55+".
// Density checks 1/2 and summary check 53 are other lanes, not here.
import fs from 'node:fs'
import { runDeterministicResumeCritic } from '../agents/resume/validation/rewriteCritic.js'
import { checkBulletEngine, detectInventedOutcomes } from '../agents/resume/bulletEngine/bulletGuards.js'
import { classifyMetric } from '../agents/resume/bulletEngine/metricLadder.js'
import { collectCriticTenseTasks } from '../agents/resume/validation/criticTenseFallback.js'
import { deterministicRepairs } from '../agents/resume/validation/gateRepairLoop.js'
import { mergePartialRollback, countMetricClaims } from '../agents/resume/synthesis/fullResumeRewrite.js'

let pass = 0, total = 0
const ck = (n, c) => { total++; if (c) { pass++; console.log('PASS', n) } else console.log('FAIL', n) }
const B = (id, original, rewritten, extra = {}) => ({
  bulletId: id, original, rewritten, section: 'experience',
  addedMetrics: [], addedKeywords: [], ...extra })

// --- verify9 replay (exact final bullets from the paid run) ---
const reportPath = '/home/hatch/workspace/your_files/alekya-gptoss-verify9-28dec/report.json'
if (fs.existsSync(reportPath)) {
  const d = JSON.parse(fs.readFileSync(reportPath, 'utf8'))
  const bullets = d.allBulletRewrites.map((b) => ({
    bulletId: b.bulletId, section: b.section, original: b.original,
    rewritten: b.rewritten, addedMetrics: b.addedMetrics || [],
    addedKeywords: b.addedKeywords || [],
    suggestedBaseline: b.suggestedBaseline || '',
    baselineBasis: b.baselineBasis || '', metricStatus: b.metricStatus,
    needsMetricConfirmation: b.needsMetricConfirmation,
    isCurrentRole: b.bulletId.startsWith('exp_001'),
  }))
  const det = runDeterministicResumeCritic({ bullets })
  ck('verify9 deterministic critic: no invented_number',
    !det.issues.some((i) => i.type === 'invented_number'))
  const be = d.rewriteQualityGate.bulletEngine
  const guards = checkBulletEngine({
    bullets, claimedOnlySkills: be.claimedOnlySkills,
    knownSkills: Object.values(d.categorizedSkills).flat(),
    knownBulletIds: bullets.map((b) => b.bulletId), weavePlan: be.weavePlan,
  })
  ck('verify9 bullet guards: no undeclared weave / invented metric / outcome',
    !guards.errors.some((e) => ['undeclared_skill_weave', 'invented_metric',
      'invented_outcome_claim'].includes(e.type)))
  const b03 = bullets.find((b) => b.bulletId === 'exp_002_b03')
  ck('verify9 exp_002_b03 React.js 19 docx eligible',
    classifyMetric(b03).docxEligible === true)
  const roles = [
    { company: 'A', dates: 'April 2025 - Present', bullets: bullets.filter((b) => b.bulletId.startsWith('exp_001')).map((b) => b.rewritten) },
    { company: 'B', dates: '2022 - 2025', bullets: bullets.filter((b) => b.bulletId.startsWith('exp_002')).map((b) => b.rewritten) },
    { company: 'C', dates: '2019 - 2022', bullets: bullets.filter((b) => b.bulletId.startsWith('exp_003')).map((b) => b.rewritten) },
  ]
  const projects = [{ title: 'P', bullets: bullets.filter((b) => b.bulletId.startsWith('proj_')).map((b) => b.rewritten) }]
  const tasks = collectCriticTenseTasks({ roles, projects })
  ck('verify9 tense tasks: no decomposing',
    !tasks.some((t) => t.word === 'decomposing'))
  const rep = deterministicRepairs(
    { summary: d.report.summaryOptimization.shippedSummary, roles, projects, skillsLines: [] }, [])
  const across = (`${rep.resume.summary} ${[...rep.resume.roles, ...rep.resume.projects]
    .flatMap((r) => r.bullets).join(' ')}`.match(/\bacross\b/gi) || []).length
  ck('verify9 across total <= 6 after repair', across <= 6)
} else {
  console.log('SKIP verify9 replay: report.json not present')
}

// --- invented_number: baseline + version credit, true fault still flags ---
const baselineBullet = B('x1',
  'Created modules, reducing booking errors by 20%.',
  'Created modules, reducing booking errors by 20% (down to about 40 booking errors from about 50).',
  { suggestedBaseline: 'down to about 40 booking errors from about 50',
    addedMetrics: ['about 40 booking errors', 'about 50'] })
ck('baseline pair not invented_number, halves not stacking',
  runDeterministicResumeCritic({ bullets: [baselineBullet] }).issues.length === 0)
ck('baseline halves count as one claim',
  countMetricClaims([baselineBullet]) === 1)
const versionBullet = B('x2',
  'Implemented Figma prototypes as responsive React components.',
  'Implemented Figma prototypes as responsive React components, including React.js 19 as part of this work.',
  { addedKeywords: ['React.js 19'] })
ck('React.js 19 version not invented_number',
  !runDeterministicResumeCritic({ bullets: [versionBullet] })
    .issues.some((i) => i.type === 'invented_number'))
ck('React.js 19 classifyMetric not unflagged',
  classifyMetric(versionBullet).unflagged === false)
const versionPlusMetric = B('x3',
  'Implemented Figma prototypes as responsive React components.',
  'Implemented React.js 19 components serving 19 users.',
  { addedKeywords: ['React.js 19'] })
ck('extra bare 19 users still invented_number',
  runDeterministicResumeCritic({ bullets: [versionPlusMetric] })
    .issues.some((i) => i.type === 'invented_number'))
ck('extra bare 19 users still unflagged metric',
  classifyMetric(versionPlusMetric).unflagged === true)
const invented = B('x4', 'Built dashboards for finance.',
  'Built dashboards for finance covering 900 reports.')
ck('bare invented number still flags',
  runDeterministicResumeCritic({ bullets: [invented] })
    .issues.some((i) => i.type === 'invented_number'))

// --- undeclared weave: dotted alias vs standalone skill ---
const guardsOf = (b) => checkBulletEngine({
  bullets: [b], claimedOnlySkills: ['JavaScript'],
  knownSkills: ['JavaScript', 'React'], knownBulletIds: [b.bulletId],
})
ck('React.js weave is not undeclared JavaScript',
  !guardsOf(versionBullet).errors.some((e) => e.type === 'undeclared_skill_weave'))
const jsWeave = B('x5', 'Built React components for patients.',
  'Built React components with JavaScript for patients.')
ck('standalone undeclared JavaScript still flags',
  guardsOf(jsWeave).errors.some((e) => e.type === 'undeclared_skill_weave'))
const jsDeclared = B('x6', 'Built React components for patients.',
  'Built React components with JavaScript for patients.',
  { addedKeywords: ['JavaScript'] })
ck('declared JavaScript weave passes',
  !guardsOf(jsDeclared).errors.some((e) => e.type === 'undeclared_skill_weave'))

// --- invented outcome: hyphenated object vs real invention ---
ck('end-to-end original is not invented outcome',
  detectInventedOutcomes(B('x7',
    'Implemented an end-to-end RAG chatbot to explore LLM applications.',
    'Implemented an end-to-end RAG chatbot to explore LLM applications.')).length === 0)
ck('instituted test automation still invented outcome',
  detectInventedOutcomes(B('x8',
    'Wrote SQL queries for monthly finance reports.',
    'Instituted test automation across the billing platform.')).length > 0)
ck('implemented end-to-end pipeline absent from original still flags',
  detectInventedOutcomes(B('x9',
    'Wrote SQL queries for monthly reports.',
    'Implemented an end-to-end data pipeline for monthly reports.')).length > 0)

// --- tense fallback: prepositional to+gerund vs infinitive error ---
const tenseOf = (bullet) => collectCriticTenseTasks({
  roles: [{ company: 'B', dates: '2022 - 2025', bullets: [bullet] }], projects: [] })
ck('contributed to decomposing: no tense task',
  !tenseOf('Contributed to decomposing the monolith into microservices.')
    .some((t) => t.word === 'decomposing'))
ck('committed to improving: no tense task',
  !tenseOf('Committed to improving release quality across teams.')
    .some((t) => t.word === 'improving'))
ck('started to decomposing: tense task stays',
  tenseOf('Started to decomposing the monolith into microservices.')
    .some((t) => t.word === 'decomposing'))

// --- across repair scope/grammar ---
const acrossRep = deterministicRepairs({
  summary: 'Developer across banking and healthcare platforms.',
  roles: [{ company: 'A', dates: '2022 - 2025', bullets: [
    'Built tools across teams.', 'Shipped apps across regions.',
    'Cut latency across services.', 'Led migration across modules.',
    'Secured workflows across the platform.'] }],
  projects: [{ title: 'P', bullets: ['Created dashboard across 20 views.'] }],
  skillsLines: [],
}, [])
const acrossText = [...acrossRep.resume.roles, ...acrossRep.resume.projects]
  .flatMap((r) => r.bullets).join(' ')
ck('across repair lands audited total <= 6',
  ((`${acrossRep.resume.summary} ${acrossText}`.match(/\bacross\b/gi) || []).length) <= 6)
ck('across + digit becomes covering, not for/in',
  acrossText.includes('covering 20 views'))

// --- rollback: junk/baseline-fragment exempt, real loss restores ---
const saved = [
  B('exp_001_b01', 'orig', 'Remediate gaps across 50+ pages, sustaining 95%+ scores, achieving 55+.',
    { addedMetrics: ['55+'] }),
  B('exp_002_b04', 'orig', 'Created modules, reducing booking errors by 20% (down to about 40 booking errors from about 50).',
    { addedMetrics: ['about 40 booking errors', 'about 50'],
      suggestedBaseline: 'down to about 40 booking errors from about 50' }),
  B('exp_002_b06', 'orig', 'Secured workflows, serving 35K+ users.',
    { addedMetrics: ['35K+ users served'] }),
]
const current = [
  B('exp_001_b01', 'orig', 'Remediate gaps across 50+ pages, sustaining 95%+ scores.'),
  B('exp_002_b04', 'orig', 'Created modules, reducing booking errors by 20%.'),
  B('exp_002_b06', 'orig', 'Secured workflows.'),
]
const merged = mergePartialRollback({
  savedBullets: saved, currentBullets: current, errorsBefore: [], errorsAfter: [] })
ck('rollback keeps truncated-tail fix (55+ not restored)',
  merged.kept.includes('exp_001_b01')
  && !merged.bullets[0].rewritten.includes('55+'))
ck('rollback restores lost baseline',
  merged.bullets[1].rewritten.includes('about 40 booking errors'))
ck('rollback restores lost real metric',
  merged.bullets[2].rewritten.includes('35K+'))
ck('exempt drops recorded for honest flag',
  merged.droppedExemptMetrics.some((d) => d.metric === '55+'
    && d.reason === 'truncated_tail_metric'))

console.log(`\n${pass}/${total} passed`)
process.exit(pass === total ? 0 : 1)
