// Verify14 Lane B replay (28 Dec 2026) — zero paid, stub only.
// Fault: the shipped deterministic-rebuild summary carried
// "cut data-retrieval latency by 40% (down to about 1.5 seconds from
// about 2.5)". The 1.5/2.5 pair is the declared suggestedBaseline on
// shipped bullet exp_002_b02 (baselineBasis prep-disclosed, clause in
// the shipped bullet text), but checkRewrite's summary_invented_metric
// gate only credited original summary/original bullets, so it flagged
// "about 1.5" invented and blocked the ship gate.
// Contract: a summary number is NOT invented when it traces to a
// bullet's declared suggestedBaseline / addedMetrics AND that number
// is present in that bullet's shipped rewritten text (prep-disclosed
// suggested, same status as the bullet). Declaration alone without
// shipped text (phantom) must NOT credit; truly invented summary
// numbers must still flag; original numbers still pass.
import assert from 'node:assert/strict'
import { checkRewrite } from '../agents/resume/validation/rewriteGuards.js'

let pass = 0, fail = 0
const ck = (name, fn) => {
  try { fn(); pass++; console.log(`PASS ${name}`) }
  catch (e) { fail++; console.log(`FAIL ${name}: ${e.message}`) }
}

const ORIGINAL_BULLET =
  'Cut data retrieval latency by 40% and lifted provider communication ' +
  'efficiency by 40%; connected React to Node.js/Express.js REST APIs ' +
  'and added real-time messaging with WebSockets (Socket.IO).'
const SHIPPED_BULLET =
  'Cut data retrieval latency by 40% (down to about 1.5 seconds from ' +
  'about 2.5) and lifted provider communication efficiency by 40%; ' +
  'connected React to Node.js/Express.js REST APIs and added real-time ' +
  'messaging with WebSockets (Socket.IO).'
const BASELINE = 'down to about 1.5 seconds from about 2.5'
const SUMMARY_WITH_BASELINE =
  'Full Stack Developer who cut data-retrieval latency by 40% (down to ' +
  'about 1.5 seconds from about 2.5) building React and Spring Boot ' +
  'platforms for healthcare teams.'
const ORIGINAL_SUMMARY =
  'Full Stack Developer building React and Spring Boot platforms for ' +
  'healthcare teams.'

const bullet = (over = {}) => ({
  bulletId: 'exp_002_b02',
  original: ORIGINAL_BULLET,
  rewritten: SHIPPED_BULLET,
  addedMetrics: [],
  addedKeywords: [],
  suggestedBaseline: BASELINE,
  baselineBasis: 'Suggested baseline for the candidate 40% latency cut; prep-disclosed, please check / swap / defend.',
  metricStatus: 'suggested_unverified',
  isCurrentRole: false,
  ...over,
})

const invented = ({ summary, bullets, originalSummary = ORIGINAL_SUMMARY, verifiedYoe = '' }) =>
  checkRewrite({
    canonicalResume: { experiences: [{ company: 'Acme', bullets: [] }] },
    bullets, summary, originalSummary, verifiedYoe,
    existingSkills: ['React', 'Spring Boot'],
  }).issues.filter((i) => i.type === 'summary_invented_metric')

ck('Verify14 replay: declared+shipped baseline in summary passes', () => {
  assert.deepEqual(
    invented({ summary: SUMMARY_WITH_BASELINE, bullets: [bullet()] }), [])
})

ck('invented 9.9 in summary still flags (credit is not blanket)', () => {
  const hits = invented({
    summary: SUMMARY_WITH_BASELINE.replace(
      'building React', 'with errors down to about 9.9, building React'),
    bullets: [bullet()],
  })
  assert.equal(hits.length, 1, JSON.stringify(hits))
  assert.ok(hits[0].detail.includes('9.9'), hits[0].detail)
  assert.equal(hits[0].severity, 'error')
})

ck('phantom: declared baseline NOT in shipped bullet text still flags', () => {
  const hits = invented({
    summary: SUMMARY_WITH_BASELINE,
    bullets: [bullet({ rewritten: ORIGINAL_BULLET })],
  })
  assert.ok(hits.some((h) => h.detail.includes('1.5')), JSON.stringify(hits))
})

ck('phantom: shipped numbers without any declaration still flag', () => {
  const hits = invented({
    summary: SUMMARY_WITH_BASELINE,
    bullets: [bullet({ suggestedBaseline: '', baselineBasis: '' })],
  })
  assert.ok(hits.some((h) => h.detail.includes('1.5')), JSON.stringify(hits))
})

ck('original number still passes (original bullet + original summary)', () => {
  assert.deepEqual(invented({
    summary: 'Full Stack Developer who cut data-retrieval latency by 40% ' +
      'serving 12000 users on React and Spring Boot platforms.',
    originalSummary: 'Full Stack Developer serving 12000 users on React ' +
      'and Spring Boot platforms for healthcare teams.',
    bullets: [bullet({ rewritten: ORIGINAL_BULLET, suggestedBaseline: '', baselineBasis: '' })],
  }), [])
})

ck('declared+shipped addedMetrics number in summary passes', () => {
  assert.deepEqual(invented({
    summary: 'Full Stack Developer who cut data-retrieval latency by 40%, ' +
      'clearing about 50 booking errors a week on React platforms.',
    bullets: [bullet({
      rewritten: ORIGINAL_BULLET.replace(
        'efficiency by 40%', 'efficiency by 40%, clearing about 50 booking errors a week'),
      suggestedBaseline: '', baselineBasis: '',
      addedMetrics: ['about 50 booking errors a week'],
    })],
  }), [])
})

ck('unit mismatch does not credit: declared 1.5% vs shipped 1.5 seconds', () => {
  const hits = invented({
    summary: 'Full Stack Developer who cut data-retrieval latency by 40% ' +
      'and errors by 1.5% building React platforms.',
    bullets: [bullet({ suggestedBaseline: 'errors down by 1.5%' })],
  })
  assert.ok(hits.some((h) => h.detail.includes('1.5')), JSON.stringify(hits))
})

ck('YOE handling kept: verified years in summary not invented metric', () => {
  assert.deepEqual(invented({
    summary: 'Full Stack Developer with 6 years cutting data-retrieval ' +
      'latency by 40% on React and Spring Boot platforms.',
    bullets: [bullet({ rewritten: ORIGINAL_BULLET, suggestedBaseline: '', baselineBasis: '' })],
    verifiedYoe: '6 years',
  }), [])
})

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
