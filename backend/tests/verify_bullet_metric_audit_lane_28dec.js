/**
 * Bullet/metric/baseline/density/grammar/tense/bolding audit lane
 * (28 Dec 2026). NO paid, NO push. Run:
 *   node backend/tests/verify_bullet_metric_audit_lane_28dec.js
 *
 * Dynamic rules fixed here (any candidate, no patches):
 *  1. One placeholder definition: numeric-slot X shapes (X+ users,
 *     in X weeks, X percent, __%, N%, [insert %]) strip grammar-
 *     safely, error in checkRewrite, fail checklist check 32.
 *     Gen X / Model X / Project X / 3X / X-ray / 5 x 3 survive.
 *  2. Baseline pair extraction covers bare shapes the writer rule
 *     teaches ("about 20 per cycle to about 13", "10 days to
 *     7 days", "about 60% to about 81%", "about 8 in every 100
 *     bookings from about 10") — math/cap/prep/vague all see them.
 *     Fraction/multiplier claims beside a pair are math-gated.
 *  3. Number tokens: "$1.2 million" == "$1.2M", "1.2 million
 *     users" == "1,200,000 users" (format change is not invention).
 *  4. Checklist facts-unchanged sees spelled numbers, versions and
 *     swapped years; traceability matches short metrics ("40%")
 *     and counts undeclared invented numbers.
 *  5. Checklist markdown sees _italic_/__bold__/~~strike~~/<b>;
 *     exact duplicate bullets (same role too) and empty shipped
 *     bullets fail; neighbour-grammar tense remainder fails.
 *  6. Bolding spans exclude trailing punctuation.
 */
import assert from 'node:assert/strict'
import { placeholderHits, stripPlaceholders } from '../utils/placeholderGuard.js'
import { stripCleanPlaceholders } from '../agents/resume/bulletEngine/claimCalibration.js'
import { checkRewrite, extractNumberTokens } from '../agents/resume/validation/rewriteGuards.js'
import { extractBaselinePair, checkBaselineMath, detectVaguePercent }
  from '../agents/resume/validation/baselineMetric27Dec.js'
import { auditChecklist, gateChecklist, auditExportedPdfText }
  from '../agents/resume/validation/checklistAudit.js'
import { whyRuleBoldSpans } from '../utils/renderCandidateResumePdf.js'

let pass = 0, fail = 0
function check(name, fn) {
  try { fn(); pass += 1; console.log(`PASS ${name}`) } catch (e) {
    fail += 1; console.log(`FAIL ${name}: ${e.message}`)
  }
}

// 1. Placeholders
for (const t of ['Served X+ users daily.', 'Reduced time by x hours.',
  'Managed team of X engineers.', 'Delivered in X weeks.',
  'Accuracy reached X percent.', 'Cut costs by [insert %].',
  'Cut time by __%.', 'Improved by N%.', 'Handled [X] reports.',
  'Improved by XX%.', 'Saved $X monthly.', 'Cut errors to X in 100.',
  'Grew revenue Xx.', 'Team of X.']) {
  check(`placeholder hit+strip clean: ${t}`, () => {
    assert.ok(placeholderHits(t).length >= 1)
    const out = stripPlaceholders(t).text
    assert.equal(placeholderHits(out).length, 0, out)
    assert.ok(!/\b(?:by|of|in|for)\s*[.;]$/.test(out), out)
    assert.ok(!/\b(?:hours|weeks|percent|engineers)\s*[.;]$/.test(out)
      || t.includes('users'), out)
  })
}
check('placeholder strip keeps story noun, drops fake number', () => {
  assert.equal(stripCleanPlaceholders('Served X+ users daily.').text,
    'Served users daily.')
  assert.equal(stripCleanPlaceholders('Managed team of X engineers.').text,
    'Managed team.')
  assert.equal(stripCleanPlaceholders('Delivered in X weeks.').text,
    'Delivered.')
})
for (const t of ['Built Gen X reporting for Model X.',
  'Posted on X (Twitter) daily.', 'Grew revenue 3X in a year.',
  'Used X-ray imaging and x-axis labels.',
  'Improved 5 x 3 matrix sizing.',
  'Built Project X dashboards for 200 users.']) {
  check(`legit X survives: ${t}`, () => {
    assert.equal(placeholderHits(t).length, 0)
    assert.equal(stripPlaceholders(t).text, t)
  })
}
check('checkRewrite placeholder error on numeric-slot X', () => {
  const r = checkRewrite({ bullets: [{ bulletId: 'b1',
    original: 'Built SQL reports.', rewritten: 'Served X+ users daily.',
    addedMetrics: [], addedKeywords: [] }] })
  assert.ok(r.issues.some((i) => i.type === 'placeholder' && i.severity === 'error'))
})

// 2. Baseline bare pairs + fraction math
for (const [t, ok] of [
  ['Cut errors 35% (about 20 per cycle to about 13).', true],
  ['Cut errors 50% (about 20 per cycle to about 13).', false],
  ['Cut time 30% (10 days to 7 days).', true],
  ['Cut time 40% (10 days to 7 days).', false],
  ['Raised fill rate 35% (about 60% to about 81%).', true],
  ['Raised fill rate 21 percentage points (about 60% to about 81%).', true],
  ['Cut errors 20% (about 8 in every 100 bookings from about 10).', true],
  ['Cut errors 50% (about 8 in every 100 bookings from about 10).', false],
  ['Cut errors by half (about 20 per cycle to about 13).', false],
  ['Cut errors by a third (about 20 per cycle to about 13).', true],
]) {
  check(`baseline math ${ok ? 'ok' : 'caught'}: ${t}`, () => {
    assert.ok(extractBaselinePair(t), 'pair extracted')
    assert.equal(checkBaselineMath(t).ok, ok)
  })
}
for (const t of ['Worked 9 to 5 supporting users.',
  'Employed 2020 to 2023 at Acme.', 'Built 2 to 3 dashboards weekly.']) {
  check(`non-baseline range not a pair: ${t}`, () => {
    assert.equal(extractBaselinePair(t), null)
  })
}
check('bare-pair baseline is not vague', () => {
  assert.equal(detectVaguePercent(
    'Cut errors 35% (about 20 per cycle to about 13).').vague, false)
})

// 3. Number token scale equivalence
check('scale-word number equivalence', () => {
  const key = (t) => extractNumberTokens(t)[0]?.key
  assert.equal(key('Managed $1.2 million budget.'), key('Managed $1.2M budget.'))
  assert.equal(key('Served 1.2 million users.'), key('Served 1,200,000 users.'))
  assert.equal(key('Saved 50 thousand dollars.'), key('Saved $50k.'))
})

// 4. Checklist facts + traceability
const audit1 = (o, r, extra = {}) => auditChecklist(
  [{ bulletId: 'b1', company: 'A', original: o, rewritten: r,
    addedMetrics: [], ...extra }],
  { prepEntries: extra.prepEntries || [],
    wallSkills: ['SQL'],
    skillsLines: [{ category: 'Tools', names: ['SQL', 'Python'] }] })
for (const [o, r, changed] of [
  ['Cut costs by thirty percent.', 'Cut costs by 40%.', true],
  ['Cut costs by thirty percent.', 'Cut costs by 30%.', false],
  ['Team of five engineers.', 'Team of six engineers.', true],
  ['Used Python 3.11 daily.', 'Used Python 3.12 daily.', true],
  ['In 2023, cut costs 20%.', 'In 2024, cut costs 20%.', true],
  ['Served 1k users.', 'Served 1,000 users.', false],
  ['Managed $1.2M budget.', 'Managed $1.2 million budget.', false],
]) {
  check(`facts ${changed ? 'changed caught' : 'format kept'}: ${o} => ${r}`, () => {
    assert.equal(audit1(o, r).factsUnchanged.pass, !changed)
  })
}
check('undeclared invented numbers fail traceability', () => {
  const a = audit1('Built reports for finance.',
    'Cut reporting time by 40% for 200 users.')
  assert.equal(a.traceable.undeclaredNumbers, 2)
  assert.equal(a.traceable.pass, false)
})
check('declared+prep short metric traces, undeclared remainder counts', () => {
  const a = audit1('Built reports for finance.',
    'Cut reporting time by 40% for 200 users.',
    { addedMetrics: ['40%'], prepEntries: [{ bulletId: 'b1', metric: '40%' }] })
  assert.equal(a.traceable.addedWithoutPrep, 0)
  assert.equal(a.traceable.prepWithoutAdded, 0)
  assert.equal(a.traceable.undeclaredNumbers, 1) // 200 users only
})

// 5. Checklist markdown / duplicate / empty / tense / leftovers
check('checklist leftovers + markdown variants fail gate', () => {
  const a = auditChecklist([
    { bulletId: '1', company: 'A', original: 'Built reports.',
      rewritten: 'Served X+ users in X weeks.', addedMetrics: [] },
    { bulletId: '2', company: 'A', original: 'Built reports.',
      rewritten: 'Built _SQL_ reports and ~~old~~ dashboards.',
      addedMetrics: [] },
  ], { wallSkills: ['SQL'],
    skillsLines: [{ category: 'Tools', names: ['SQL', 'Python'] }] })
  assert.ok(a.leftovers >= 2)
  assert.equal(a.markdownLeak.status, 'fail')
  const fails = gateChecklist(a).fails.map((f) => f.check)
  assert.ok(fails.some((c) => c.startsWith('32')))
  assert.ok(fails.some((c) => c.startsWith('76')))
})
check('exact duplicate same-role + empty bullet fail gate', () => {
  const txt = ['Jane Doe', 'Data Analyst', 'NYC | j@x.com', '',
    'PROFESSIONAL SUMMARY',
    'Data analyst with 4 years building SQL reports for finance teams and stakeholders, cutting reporting time by 40% across regions using Tableau and Python daily.',
    '', 'WORK EXPERIENCE', 'Analyst — Acme', 'Jan 2022 - Present',
    '• Built SQL reports for finance team.',
    '• Built SQL reports for finance team.',
    '', 'TECHNICAL SKILLS', 'Tools: SQL, Python, Tableau', '',
    'EDUCATION', 'BS — State University'].join('\n')
  const { audit, gate } = auditExportedPdfText(txt, {})
  assert.equal(audit.nearCopyBullets.status, 'fail')
  assert.ok(gate.fails.some((f) => f.check.startsWith('51')))
  const empty = auditChecklist([
    { bulletId: '1', company: 'A', rewritten: 'Built SQL reports.' },
    { bulletId: '2', company: 'A', rewritten: '' },
  ], { wallSkills: ['SQL'],
    skillsLines: [{ category: 'Tools', names: ['SQL', 'Python'] }] })
  assert.equal(empty.emptyBullets, 1)
  assert.ok(gateChecklist(empty).fails.some((f) => f.check.startsWith('35')))
})
check('neighbour-grammar tense remainder fails mid-bullet tense', () => {
  for (const [t, cur] of [
    ['Improved accuracy and reducing errors across reports.', false],
    ['Builds dashboards and delivered reports.', true],
  ]) {
    const a = auditChecklist([{ bulletId: 'b1', company: 'A',
      isCurrentRole: cur, original: t, rewritten: t, addedMetrics: [] }],
      { wallSkills: ['SQL'],
        skillsLines: [{ category: 'Tools', names: ['SQL', 'Python'] }] })
    assert.equal(a.midBulletTense.status, 'fail', t)
  }
  const clean = auditChecklist([{ bulletId: 'b1', company: 'A',
    isCurrentRole: false, original: 'Built dashboards, reducing errors by 30%.',
    rewritten: 'Built dashboards, reducing errors by 30%.', addedMetrics: [] }],
    { wallSkills: ['SQL'],
      skillsLines: [{ category: 'Tools', names: ['SQL', 'Python'] }] })
  assert.equal(clean.midBulletTense.status, 'pass')
})

// 6. Bolding punctuation
check('bold spans exclude trailing punctuation', () => {
  const spans = whyRuleBoldSpans(
    'Built SQL dashboards for finance teams, cutting time by 30%.', ['SQL'])
  assert.ok(spans.length >= 1)
  assert.ok(spans.every((s) => !/[.,;:)]$/.test(s.text)), JSON.stringify(spans))
  const paren = whyRuleBoldSpans(
    'Built (SQL) dashboards for finance teams across regions.', ['SQL'])
  assert.equal(paren[0]?.text, 'SQL')
})

console.log(`\nbullet-metric audit lane: ${pass} pass, ${fail} fail (referent: checks in this file)`)
process.exit(fail ? 1 : 0)
