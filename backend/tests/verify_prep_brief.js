// Prep brief tod-phod (24 Dec 2026, deterministic, 0 paid).
// Concept only: signals+risk+start-here, claim cards, grouped gaps,
// easiest-first questions with skeleton, short plan. No copied
// wording/layout from any external document.
import assert from 'node:assert/strict'
import { buildPrepBrief } from '../services/prepBrief.js'
import { buildPrepCardsFromSuggested, collectSuggestedMetrics }
  from '../services/joinedBackend.js'

let pass = 0, fail = 0
const check = (name, fn) => {
  try { fn(); pass++; console.log('PASS', name) }
  catch (e) { fail++; console.log('FAIL', name, '-', e.message) }
}

const resume = { bullets: [
  { bulletId: 'b1', section: 'experience', company: 'Sample Payer', isCurrentRole: true,
    original: 'Built SQL reports for 9 stakeholders covering claims and denial reporting',
    rewritten: 'Build SQL reports for 9 stakeholders covering claims and denial reporting, including HEDIS quality measures.',
    addedMetrics: [], addedKeywords: ['HEDIS'], wovenMissingSkills: ['HEDIS'] },
  { bulletId: 'b2', section: 'experience', company: 'Sample Payer', isCurrentRole: true,
    original: 'Automated recurring Excel checks for the operations team',
    rewritten: 'Automate recurring Excel checks, saving 15 hours of manual work per month.',
    addedMetrics: ['15 hours of manual work per month'],
    metricBasis: 'Suggested metric "15 hours of manual work per month" sized from recurring automation scope.',
    metricVerify: 'Verify "15 hours of manual work per month" against the weekly check list.',
    metricInterviewQuestion: 'How did you measure 15 hours of manual work per month?',
    metricDefend: 'Explain the checks behind "15 hours of manual work per month" and correct it if needed.' },
  { bulletId: 'b3', section: 'projects', company: 'Portfolio',
    original: 'Built a Python project analysing public data',
    rewritten: 'Built a Python project analysing public data end to end.',
    addedMetrics: [], suggestedFindings: [{ finding: 'Demand concentrated in high-volume items',
      metricBasis: 'Project finding basis', metricVerify: 'Verify finding',
      metricInterviewQuestion: 'How did you validate the finding?',
      metricDefend: 'Explain validation.' }] },
] }
const suggested = collectSuggestedMetrics(resume)
const cards = buildPrepCardsFromSuggested(suggested, [{
  bulletId: 'b3', kind: 'suggested_finding', finding: 'Demand concentrated in high-volume items',
  bulletText: resume.bullets[2].rewritten, original: resume.bullets[2].original,
  company: 'Portfolio', metricBasis: 'Project finding basis',
  metricVerify: 'Verify finding', metricInterviewQuestion: 'How did you validate?',
  metricDefend: 'Explain validation.' }])
const brief = buildPrepBrief({ name: 'Sample', targetRole: 'Healthcare Data Analyst',
  cards, resume, linkedin: { dataAvailable: true, score: 88, truthIssues: [] },
  prepVerify: [{ skill: 'Snowflake' }, { skill: 'dbt' }, { skill: 'HIPAA' }],
  missingSkills: ['Snowflake', 'Stakeholder Communication'],
  unknowns: ['Current notice period unknown'] })

check('front: signals + start-here, strongest = own-number bullet', () => {
  assert.ok(brief.signals.length >= 1)
  assert.ok(brief.signals[0].signal.includes('9 stakeholders'))
  assert.ok(brief.startHere.length >= 1 && brief.startHere.length <= 5)
  assert.ok(brief.markdown.indexOf('## Start here') < brief.markdown.indexOf('## Claim cards'))
  assert.ok(brief.markdown.indexOf('strongest signals') < brief.markdown.indexOf('## Claim cards'))
})

check('claim cards: evidence->implied->probe + basis/defence/swap/verify, risk order', () => {
  assert.ok(brief.claims.length >= 3)
  assert.equal(brief.claims[0].risk, 'high')
  for (const c of brief.claims) {
    assert.ok(c.evidence && c.implied && c.probe, c.id)
    assert.ok(c.basis && c.defence && c.swap && c.verify, c.id)
  }
  assert.ok(brief.claims.some((c) => c.claim === 'HEDIS' && c.kind === 'woven_missing_skill'))
  assert.ok(brief.markdown.includes('It implies:'))
  assert.ok(brief.markdown.includes('Likely probe:'))
})

check('counts single-source: metric cards == suggested metrics', () => {
  assert.equal(brief.metricCount, suggested.length)
  assert.equal(brief.findingCount, 1)
  assert.ok(brief.markdown.includes(`Suggested metrics: ${suggested.length}`))
})

check('gaps aggregated by theme, deduped', () => {
  const flat = brief.gaps.flatMap((g) => g.items)
  assert.equal(flat.filter((x) => x === 'Snowflake').length, 1)
  assert.ok(brief.gaps.some((g) => g.theme.startsWith('Named tools')))
  assert.ok(brief.gaps.some((g) => g.theme.startsWith('Domain')))
  assert.ok(brief.gaps.some((g) => g.theme.startsWith('Diagnosis unknowns')))
})

check('questions easiest-first, difficulty+why+skeleton har ek par', () => {
  const order = { easy: 0, medium: 1, hard: 2 }
  const diffs = brief.questions.map((q) => order[q.difficulty])
  assert.deepEqual(diffs, [...diffs].sort((a, b) => a - b))
  assert.equal(brief.questions[0].difficulty, 'easy')
  for (const q of brief.questions) {
    assert.ok(q.whyAsked && q.skeleton.includes('skeleton'), q.question)
  }
  assert.ok(brief.markdown.includes('Why asked:'))
})

check('plan short: <=120 min, no panic plan, no generic resources', () => {
  assert.ok(brief.plan.totalMinutes <= 120, String(brief.plan.totalMinutes))
  assert.ok(!/\b13\s*(?:hours|hour|ghante)\b/i.test(brief.markdown))
  assert.ok(!/https?:\/\//.test(brief.markdown), 'generic resource links nahi')
})

check('compact: word count cap, no repeated claim card', () => {
  assert.ok(brief.wordCount < 1600, `words ${brief.wordCount}`)
  const ids = brief.claims.map((c) => c.id)
  assert.equal(new Set(ids).size, ids.length)
})

check('empty state honest: no cards -> no invented claims', () => {
  const empty = buildPrepBrief({ name: 'Sample', cards: [], resume: { bullets: [] } })
  assert.equal(empty.claims.length, 0)
  assert.ok(empty.markdown.includes('No suggested metric'))
  assert.ok(empty.plan.totalMinutes <= 120)
})

console.log(`\n${pass} pass, ${fail} fail (deterministic, 0 paid calls)`)
process.exit(fail ? 1 : 0)
