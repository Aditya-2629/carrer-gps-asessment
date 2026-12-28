// Grammar completeness guards tod-phod (28 Dec 2026, verify4 exact
// shapes). Zero paid: stub fixtures only, no writer/LLM calls.
// Run: node backend/tests/verify_grammar_completeness_28dec.js
import { repairFinalTenseBullet, neighbourGrammarIssues,
  bulletCompletenessIssues, truncatedBulletIssue, incompleteBulletIssue }
  from '../agents/resume/validation/dictionaryRepair.js'
import { repairFinalShipGate, runGateRepairLoopSync }
  from '../agents/resume/validation/gateRepairLoop.js'
import { runBulletCriticLoop }
  from '../agents/resume/bulletEngine/criticLoop.js'
import { readFileSync } from 'node:fs'

let pass = 0, total = 0
const ck = (name, cond) => { total++; if (cond) { pass++; console.log('PASS', name) } else console.log('FAIL', name) }

// ---- 1. Exact verify4 bullet: dangling -ing opener + participle tail ----
const exact = "Securing the new CMS microservices with Spring Security, JWT-based authentication, and method-level authorization, replacing OpenText's legacy session-based model."
const rExact = repairFinalTenseBullet(exact, { current: true })
ck('exact current: Securing -> Secure, replacing tail kept, clean issues',
  rExact.text === "Secure the new CMS microservices with Spring Security, JWT-based authentication, and method-level authorization, replacing OpenText's legacy session-based model."
  && rExact.issues.length === 0 && !rExact.rolledBack)
ck('exact ended: Securing -> Secured, replacing tail kept',
  repairFinalTenseBullet(exact, { current: false }).text
    .startsWith('Secured the new CMS microservices')
  && repairFinalTenseBullet(exact, { current: false }).text
    .includes(', replacing OpenText'))
ck('exact neighbour flags incomplete_bullet before repair (Secure named)',
  neighbourGrammarIssues(exact, { current: true })
    .some((i) => i.subtype === 'incomplete_bullet'
      && i.word === 'Securing' && i.replacement === 'Secure'
      && i.repairable === true))
ck('exact idempotent: repaired bullet repairs to itself',
  repairFinalTenseBullet(rExact.text, { current: true }).text === rExact.text)

// ---- 2. Truncated bullets: rollback to original + flag, never ship ----
const truncExact = 'Design proof-of-concepts on Spring Boot microservices for HR modernization, including spring Framewo...'
const truncOriginal = 'Design proof-of-concepts on Spring Boot microservices for HR modernization.'
const rTrunc = repairFinalTenseBullet(truncExact,
  { current: true, original: truncOriginal })
ck('truncated Framewo... rolls back to original + flag',
  rTrunc.text === truncOriginal && rTrunc.rolledBack
  && rTrunc.flags.some((f) => f.kind === 'truncated_bullet_rolled_back')
  && rTrunc.issues.length === 0)
const rTruncNoOrig = repairFinalTenseBullet(truncExact, { current: true })
ck('truncated without original: untouched, issue + unresolved flag remain',
  rTruncNoOrig.text === truncExact && !rTruncNoOrig.rolledBack
  && rTruncNoOrig.issues.some((i) => i.subtype === 'truncated_bullet')
  && rTruncNoOrig.flags.some((f) => f.kind === 'truncated_bullet_unresolved'))
const truncatedShapes = [
  ['ellipsis mid-word', 'Built dashboards including Spring Framewo...'],
  ['dangling preposition, no period', 'Built dashboards for HR teams with'],
  ['dangling conjunction', 'Built dashboards and reports and'],
  ['dangling including', 'Built Spring Boot microservices including'],
  ['unclosed parenthesis', 'Built dashboards (React, TypeScript for HR teams.'],
  ['trailing comma cut clause', 'Built dashboards for HR teams,'],
  ['cut participle clause', 'Built dashboards for HR teams, reducing'],
  ['trailing colon', 'Built dashboards using:'],
]
for (const [name, text] of truncatedShapes) {
  const r = repairFinalTenseBullet(text,
    { current: false, original: 'Built dashboards for HR teams.' })
  ck(`truncated shape rolls back: ${name}`,
    Boolean(truncatedBulletIssue(text)) && r.rolledBack
    && r.text === 'Built dashboards for HR teams.')
}

// ---- 3. Unrepairable incomplete: unknown verb / noun head -> rollback ----
const rUnknown = repairFinalTenseBullet(
  'Zorping dashboards for HR teams, replacing legacy reports.',
  { current: true, original: 'Build dashboards for HR teams.' })
ck('unknown -ing opener untouched by dictionary, rolls back + flag',
  rUnknown.text === 'Build dashboards for HR teams.' && rUnknown.rolledBack
  && rUnknown.flags.some((f) => f.kind === 'incomplete_bullet_rolled_back'))
const rUnknownNoOrig = repairFinalTenseBullet(
  'Zorping dashboards for HR teams, replacing legacy reports.',
  { current: true })
ck('unknown -ing opener without original: word untouched, issue remains',
  rUnknownNoOrig.text.startsWith('Zorping')
  && rUnknownNoOrig.unknown.includes('Zorping')
  && rUnknownNoOrig.issues.some((i) => i.subtype === 'incomplete_bullet'
    && i.repairable === false && i.replacement === null))
const rNounHead = repairFinalTenseBullet(
  'CMS microservices with Spring Security, replacing the legacy model.',
  { current: true, original: 'Secure CMS microservices with Spring Security.' })
ck('noun head + replacing tail, no main verb: rolls back + flag',
  rNounHead.text === 'Secure CMS microservices with Spring Security.'
  && rNounHead.rolledBack)
ck('relative clause is not a main verb: Building X that reduce errors',
  incompleteBulletIssue('Building dashboards that reduce errors for HR teams.',
    { current: true })?.repairable === true
  && repairFinalTenseBullet(
    'Building dashboards that reduce errors for HR teams.', { current: true })
    .text.startsWith('Build dashboards that reduce'))

// ---- 4. Negatives: valid participle after main verb stays, no issue ----
const negatives = [
  ['valid participle tail current: Secure ..., replacing ...',
    'Secure the new CMS microservices with Spring Security, replacing the legacy session-based model.', true],
  ['valid participle tail ended: Built ..., reducing ...',
    'Built dashboards, reducing errors by 20% for HR teams.', false],
  ['participle opener with main clause current: Using React, build ...',
    'Using React, build dashboards for HR teams.', true],
  ['gerund noun list: Lead migration and reporting jobs',
    'Lead migration and reporting jobs across MongoDB stores.', true],
  ['no final period alone is not truncated',
    'Built dashboards for HR teams', false],
  ['responsible-for bullet, no participle tail',
    'Responsible for maintaining weekly inventory reports in Excel.', true],
  ['noun subject + verb + participle tail',
    'The system reduces latency by 40%, replacing the legacy cache.', true],
  ['hyphenated ending is not dangling',
    'Built end-to-end dashboards for HR teams.', false],
  ['balanced parenthesis',
    'Built dashboards (React, TypeScript) for HR teams.', false],
  ['consistent present3 with participle tail',
    'Builds dashboards and runs queries, reducing manual effort.', true],
]
for (const [name, text, current] of negatives) {
  ck(`negative no completeness issue: ${name}`,
    bulletCompletenessIssues(text, { current }).length === 0)
  ck(`negative unchanged: ${name}`,
    repairFinalTenseBullet(text, { current }).text === text)
}

// ---- 5. Wiring: critic loop stub (0 paid retries) ----
const loop = await runBulletCriticLoop({
  bullets: [
    { bulletId: 'b1', section: 'experience', isCurrentRole: true,
      original: 'Secure CMS microservices with Spring Security.',
      rewritten: exact },
    { bulletId: 'b2', section: 'experience', isCurrentRole: true,
      original: truncOriginal, rewritten: truncExact,
      addedMetrics: ['35K+ users'], addedKeywords: ['Spring Framework'] },
  ],
  rewriteFn: async () => { throw new Error('paid retry must not run') },
})
ck('critic loop: exact bullet repaired, truncated rolled back, 0 retries',
  loop.rewriteCalls === 0
  && loop.bullets[0].rewritten.startsWith('Secure the new CMS')
  && loop.bullets[1].rewritten === truncOriginal)
ck('critic loop: rollback clears phantom added metric/keyword, flag raised',
  loop.bullets[1].addedMetrics.length === 0
  && loop.bullets[1].addedKeywords.length === 0
  && loop.adminFlags.some((f) => f.kind === 'truncated_bullet_rolled_back'
    && f.bulletId === 'b2'))

// ---- 6. Wiring: structured ship gate + gate loop block ----
const structured = repairFinalShipGate({
  summary: '', roles: [{ company: 'Collabera', dates: '2024 - Present',
    bullets: [exact, truncExact] }],
  originalByKey: { '0_1': truncOriginal },
  skillsLines: [{ category: 'Core', names: ['React'] }],
}, {})
ck('ship gate: Secure repair + truncated rollback via originalByKey',
  structured.resume.roles[0].bullets[0].startsWith('Secure the new CMS')
  && structured.resume.roles[0].bullets[1] === truncOriginal
  && structured.grammarFlags.some(
    (f) => f.kind === 'truncated_bullet_rolled_back' && f.key === '0_1')
  && structured.remainingGrammarIssues.length === 0)
const structuredNoOrig = repairFinalShipGate({
  summary: '', roles: [{ company: 'Collabera', dates: '2024 - Present',
    bullets: [truncExact] }],
  skillsLines: [{ category: 'Core', names: ['React'] }],
}, {})
ck('ship gate without original: truncated remains an issue, flag unresolved',
  structuredNoOrig.remainingGrammarIssues
    .some((i) => i.subtype === 'truncated_bullet')
  && structuredNoOrig.grammarFlags.some(
    (f) => f.kind === 'truncated_bullet_unresolved'))
const gateLoop = runGateRepairLoopSync({
  summary: 'Full stack developer building React and Spring Boot services for HR teams.',
  headline: 'Full Stack Developer | React, Spring Boot | Open to Work',
  roles: [{ title: 'Developer', company: 'Collabera', dates: '2024 - Present',
    bullets: [truncExact] }],
  skillsLines: [{ category: 'Core', names: ['React', 'Spring Boot'] }],
}, { maxWriterCalls: 0 })
ck('gate loop blocks unresolved truncated bullet (never ships as pass)',
  gateLoop.pass === false && gateLoop.blocked === true
  && gateLoop.blockReasons.some((r) => r.check === 'truncated_bullet'))

// ---- 7. Wiring: fullResumeRewrite ship gate passes original + flags ----
const src = readFileSync(new URL(
  '../agents/resume/synthesis/fullResumeRewrite.js', import.meta.url), 'utf8')
ck('fullResumeRewrite: original passed, grammar flags reach adminFlags',
  src.includes("original: typeof b.original === 'string' ? b.original : null")
  && src.includes('grammarAdminFlags')
  && src.indexOf('grammarAdminFlags')
    < src.indexOf('Only what remains AFTER ship-gate repair is flagged'))

console.log(`\ngrammar completeness 28dec: ${pass}/${total} = ${Math.round(100 * pass / total)}% PASS (referent ${total} checks)`)
process.exit(pass === total ? 0 : 1)
