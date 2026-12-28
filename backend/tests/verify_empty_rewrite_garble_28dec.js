// Verify5 lane (28 Dec 2026): empty rewrites + word-form grammar garble.
// Stub only — no paid API calls. Alekya verify5 shipped 11/28 empty
// rewrites and garble like "codes splitting" / "peer coded reviews".
import assert from 'node:assert/strict'
import { ensureNonEmptyRewrites, shippedRewriteTextOf }
  from '../utils/emptyRewriteGuard.js'
import { buildFullBulletList } from '../utils/pointerRetention.js'
import { ensureCompleteReport } from '../utils/completeReport.js'
import { mergeRewritesIntoAudit, finalBulletList }
  from '../utils/unlockedQualityFixes.js'
import { mergePartialRollback, runFullResumeRewritePass }
  from '../agents/resume/synthesis/fullResumeRewrite.js'
import {
  repairWordFormGarble, wordFormGarbleFaults, neighbourGrammarIssues,
  repairFinalTenseBullet, repairTenseBullet,
} from '../agents/resume/validation/dictionaryRepair.js'
import { repairWritingGrammar }
  from '../agents/resume/validation/writingQuality28Dec.js'
import { repairBulletTense }
  from '../agents/resume/validation/rewriteGuards.js'
import { repairFinalShipGate }
  from '../agents/resume/validation/gateRepairLoop.js'

let pass = 0
const check = (name, fn) => { fn(); pass += 1; console.log(`ok - ${name}`) }
const ALIASES = ['rewritten', 'rewrittenText', 'readyToUseRewrite',
  'proposedRewrite', 'rewrite']
const allAliasesNonEmpty = (b) => ALIASES.every(
  (k) => typeof b[k] === 'string' && b[k].trim())

// ── 1. Stub replay: 28 bullets, exactly 11 empty rewrites ───────────
check('stub replay 28 bullets / 11 empty -> 28/28 non-empty, count flagged', () => {
  const bullets = Array.from({ length: 28 }, (_, i) => ({
    bulletId: `b${i + 1}`,
    original: `Built reporting workflow ${i + 1} for claims teams.`,
    rewritten: i < 11 ? '' : `Delivered reporting workflow ${i + 1} for claims teams.`,
    rewrittenText: i < 11 ? null : `Delivered reporting workflow ${i + 1} for claims teams.`,
    addedMetrics: i < 11 ? ['30%'] : [],
    addedKeywords: i < 11 ? ['Tableau'] : [],
  }))
  const emptyBefore = bullets.filter((b) => !shippedRewriteTextOf(b)).length
  assert.equal(emptyBefore, 11)
  const out = ensureNonEmptyRewrites(bullets, { source: 'stub_replay' })
  assert.equal(out.bullets.length, 28)
  assert.equal(out.bullets.filter(allAliasesNonEmpty).length, 28)
  assert.equal(out.filledCount, 11)
  assert.equal(out.removedCount, 0)
  assert.equal(out.flag.count, 11)
  assert.equal(out.flag.kind, 'empty_rewrites_filled_from_original')
  for (const b of out.bullets.slice(0, 11)) {
    assert.equal(b.rewritten, b.original)
    assert.equal(b.emptyRewriteFilled, true)
    assert.deepEqual(b.addedMetrics, [])
    assert.deepEqual(b.addedKeywords, [])
  }
  // Input not mutated.
  assert.equal(bullets[0].rewritten, '')
})

check('empty rewrite + empty original removed and counted', () => {
  const out = ensureNonEmptyRewrites([
    { bulletId: 'x1', original: '', rewritten: '' },
    { bulletId: 'x2', original: 'Built dashboards.', rewritten: '' },
    { bulletId: 'x3', original: ['array'], rewritten: 42 },
    '',
    'Kept string bullet.',
  ], { source: 'stub' })
  assert.equal(out.bullets.length, 2)
  assert.equal(out.filledCount, 1)
  assert.equal(out.removedCount, 3)
  assert.equal(out.flag.count, 4)
})

check('one non-empty alias fills empty aliases, distinct alias kept', () => {
  const out = ensureNonEmptyRewrites([{
    bulletId: 'a1', original: 'Built dashboards.',
    proposedRewrite: 'Delivered dashboards for claims teams.',
    rewrite: null, rewrittenText: '',
  }])
  const [b] = out.bullets
  assert.equal(b.proposedRewrite, 'Delivered dashboards for claims teams.')
  assert.equal(b.rewrite, 'Delivered dashboards for claims teams.')
  assert.equal(b.rewrittenText, 'Delivered dashboards for claims teams.')
  assert.equal(out.filledCount, 0)
})

check('locked teaser entry preserved empty, not counted', () => {
  const locked = { bulletId: 'l1', original: 'Built dashboards.',
    rewritten: '', locked: true }
  const out = ensureNonEmptyRewrites([locked])
  assert.equal(out.bullets[0], locked)
  assert.equal(out.filledCount, 0)
  assert.equal(out.flag, null)
})

check('buildFullBulletList fills audit/writer empties from original', () => {
  const full = buildFullBulletList({
    auditBullets: [
      { bulletId: 'b1', original: 'Built dashboards.', rewrite: null },
      { bulletId: 'b2', original: 'Automated reports.', rewrite: null },
    ],
    writerBullets: [
      { bulletId: 'b1', original: 'Built dashboards.', rewritten: '' },
      { bulletId: 'b2', original: 'Automated reports.',
        rewritten: 'Automated weekly reports for operations.' },
    ],
  })
  assert.equal(full.length, 2)
  assert.ok(full.every(allAliasesNonEmpty))
  assert.equal(full[0].rewrittenText, 'Built dashboards.')
  assert.equal(full[0].emptyRewriteFilled, true)
})

check('ensureCompleteReport cleans every shipped list + mirrors', () => {
  const empty = (id) => ({ bulletId: id, original: `Built workflow ${id}.`,
    rewritten: '', rewrittenText: null, rewrite: null, proposedRewrite: null })
  const report = {
    allBulletRewrites: [empty('b1')],
    showcaseBulletRewrites: [empty('b1')],
    bulletRewrites: [empty('b1')],
    bulletUpgrades: [empty('b1')],
    dashboard: { bulletAudit: [empty('b1')] },
    resume_agent: {
      bulletRewrites: [empty('b1')],
      showcaseBulletRewrites: [empty('b1')],
      dashboard: { bulletAudit: [empty('b1')] },
    },
  }
  ensureCompleteReport(report, {})
  const lists = [report.allBulletRewrites, report.showcaseBulletRewrites,
    report.bulletRewrites, report.bulletUpgrades,
    report.dashboard.bulletAudit, report.resume_agent.bulletRewrites,
    report.resume_agent.showcaseBulletRewrites,
    report.resume_agent.dashboard.bulletAudit]
  for (const list of lists) {
    assert.equal(list.length, 1)
    assert.ok(allAliasesNonEmpty(list[0]), JSON.stringify(list[0]))
  }
  const flags = report.completenessAdminFlags || []
  assert.ok(flags.some((f) => f.kind === 'empty_rewrites_filled_from_original'
    && f.count >= 1))
})

check('critic rollback output never empty', () => {
  const merged = mergePartialRollback({
    savedBullets: [{ bulletId: 'b1', original: 'Built dashboards.', rewritten: '' }],
    currentBullets: [{ bulletId: 'b1', original: 'Built dashboards.', rewritten: '' }],
    savedSummary: 'Summary.', currentSummary: 'Summary.',
    errorsBefore: [], errorsAfter: [],
  })
  assert.equal(merged.bullets.length, 1)
  assert.equal(merged.bullets[0].rewritten, 'Built dashboards.')
  assert.equal(merged.emptyRewritesFilled, 1)
  assert.equal(merged.emptyRewriteFlag.count, 1)
})

check('unlocked audit sync + final list fill from original', () => {
  const audit = [{ bulletId: 'b1', original: 'Built dashboards.',
    rewrite: null, addedMetrics: ['30%'] }]
  const merged = mergeRewritesIntoAudit(audit,
    [{ bulletId: 'b1', original: 'Built dashboards.', proposedRewrite: '' }])
  assert.equal(merged[0].rewrite, 'Built dashboards.')
  assert.deepEqual(merged[0].addedMetrics, [])
  const final = finalBulletList({
    allBulletRewrites: [{ bulletId: 'b1', original: 'Built dashboards.',
      proposedRewrite: null, rewrittenText: null, rewrite: null }],
  })
  assert.equal(final.length, 1)
  assert.ok(allAliasesNonEmpty(final[0]))
})

check('structured ship gate fills empty bullet from original slot', () => {
  const out = repairFinalShipGate({
    summary: 'Data analyst with reporting experience.',
    roles: [{ company: 'Acme', dates: '2020 - 2022', bullets: ['', 'Built dashboards for claims teams.'] }],
    projects: [], skillsLines: [],
  }, { originalByKey: { '0_0': 'Automated weekly reports for operations.' } })
  const bullets = out.resume?.roles?.[0]?.bullets || out.roles?.[0]?.bullets || []
  assert.ok(bullets.length >= 1)
  assert.ok(bullets.every((b) => typeof b === 'string' && b.trim()))
  assert.ok(bullets.includes('Automated weekly reports for operations.'))
})

// ── 2. Grammar garble: exact examples ───────────────────────────────
const GARBLE = [
  ['Implemented codes splitting and lazy loading to cut bundle size by 30%.',
    'Implemented code splitting and lazy loading to cut bundle size by 30%.',
    'Implement code splitting and lazy loading to cut bundle size by 30%.'],
  ['Led peer coded reviews for a team of five engineers.',
    'Led peer code reviews for a team of five engineers.',
    'Lead peer code reviews for a team of five engineers.'],
  ['Improved codes reviews and tests coverage across services.',
    'Improved code reviews and test coverage across services.',
    'Improve code reviews and test coverage across services.'],
  ['Codes splitting reduced bundle size by 30%.',
    'Code splitting reduced bundle size by 30%.',
    'Code splitting reduced bundle size by 30%.'],
  ['Tests coverage rose to 85% across services.',
    'Test coverage rose to 85% across services.',
    'Test coverage rose to 85% across services.'],
  ['Automated reports generation for operations teams.',
    'Automated report generation for operations teams.', null],
  ['Reduced errors through automated tests execution in CI.',
    'Reduced errors through automated test execution in CI.', null],
  ['Implemented codes splitting, peer coded reviews and tests coverage improvements.',
    'Implemented code splitting, peer code reviews and test coverage improvements.',
    null],
]

check('garble exact examples repaired (ended + current)', () => {
  for (const [input, ended, current] of GARBLE) {
    assert.equal(repairFinalTenseBullet(input, { current: false }).text, ended, input)
    if (current) {
      assert.equal(repairFinalTenseBullet(input, { current: true }).text, current, input)
    }
    // Numbers never touched.
    assert.deepEqual(input.match(/\d+%?/g),
      repairFinalTenseBullet(input, { current: false }).text.match(/\d+%?/g))
  }
})

check('garble repair through every grammar lane', () => {
  const input = 'Implemented codes splitting and led peer coded reviews.'
  assert.match(repairWordFormGarble(input).text, /code splitting/)
  assert.match(repairWordFormGarble(input).text, /peer code reviews/)
  assert.match(repairTenseBullet(input, { current: false }).text, /code splitting/)
  assert.match(repairWritingGrammar(input, 'past'), /code splitting/)
  assert.match(repairBulletTense(input, 'past'), /peer code reviews/)
  const issues = neighbourGrammarIssues(
    'Implemented codes splitting, peer coded reviews and tests coverage improvements.',
    { current: false })
  assert.equal(issues.filter((i) => i.subtype === 'word_form_garble').length, 3)
  assert.equal(wordFormGarbleFaults(
    'Implemented code splitting and peer code reviews.').length, 0)
})

const CLEAN = [
  'Implemented code splitting and lazy loading to cut bundle size by 30%.',
  'Conducted peer code reviews and mentored junior developers.',
  'She codes splitting logic for the frontend bundle.',
  'Code splitting reduced bundle size by 30%.',
  'Test coverage rose to 85% across services.',
  'Implemented built pipelines and automated tests for claims teams.',
  'Reviewed the coded reviews and designed systems for HR teams.',
  'Implemented dashboards and coded reviews for five engineers.',
  'Wrote release notes and focus areas for design reviews.',
  'Built analyses and reports in Tableau for finance teams.',
  // Unknown compound: dictionary-first means untouched, never guessed.
  'Implemented zorbles splitting for the frontend bundle.',
  // Same-base nominalization is ambiguous: untouched.
  'Implemented automates automation for claims teams.',
]

check('clean / ambiguous / unknown negatives untouched (ended role)', () => {
  for (const input of CLEAN) {
    assert.equal(repairFinalTenseBullet(input, { current: false }).text, input, input)
    assert.equal(repairWordFormGarble(input).text, input, input)
  }
})

// Degraded writer path: stub LLM throws, 28 originals ship non-empty.
{
  const canonical = {
    candidate: { name: 'Test Candidate', targetRole: 'Data Analyst' },
    summary: 'Data Analyst with 4 years in healthcare analytics using SQL and Tableau.',
    skills: ['SQL', 'Tableau', 'Python', 'Excel'],
    experiences: [{ company: 'HealthCo', role: 'Data Analyst',
      dates: 'Jan 2022 - Present',
      bullets: Array.from({ length: 28 }, (_, i) =>
        `Built reporting workflow ${i + 1} for claims operations teams.`) }],
  }
  const r = await runFullResumeRewritePass({
    canonicalResume: canonical, targetRole: 'Data Analyst',
    detectedDomain: 'healthcare', verifiedYoe: '4 years',
    missingRelevantSkills: [],
    llmGenerate: async () => { throw new Error('writer down (stub)') },
  })
  assert.equal(r.degraded, true)
  assert.equal(r.bullets.length, 28)
  assert.ok(r.bullets.every((b) => shippedRewriteTextOf(b)),
    'degraded bullets all non-empty')
  pass += 1
  console.log('ok - degraded writer stub: 28/28 non-empty')
}

console.log(`\n${pass} checks passed`)
