// Recruiter panel harness verify (23 Dec 2026): dev-only guard,
// paanch seat verdict, truth override, response veto, recorded
// seat answers, text parser. Koi API call nahi.
import assert from 'assert'
import { runRecruiterPanel, formatPanelSummary, parseResumeText, assertDevOnly, PANEL_SEATS }
  from '../dev/recruiterPanelHarness.js'

assert.equal(PANEL_SEATS.length, 5, 'paanch seat')

// HARD GUARD: production mein block.
assert.throws(() => assertDevOnly({ NODE_ENV: 'production' }), /BLOCKED/)
assert.throws(() => assertDevOnly({ RECRUITER_PANEL_PRODUCTION: '1' }), /BLOCKED/)
assert.equal(assertDevOnly({ NODE_ENV: 'development' }), true)

const resume = {
  candidate: { name: 'Test Candidate' },
  headline: 'Data Analyst | SQL | Python',
  summary: 'Data Analyst focused on claims analytics. Skilled in SQL and Python.',
  experiences: [
    { role: 'Data Analyst', company: 'Acme', dates: 'Jun 2025 - Present', bullets: [
      'Write SQL queries and use Python to analyze claims data, reducing manual effort by 20%.',
      'Build Power BI dashboards for utilization KPIs.'] },
    { role: 'Data Analyst', company: 'Beta', dates: 'May 2021 - Jun 2022', bullets: [
      'Validated data with approximately 95% accuracy.'] }],
  projects: [], skills: [{ name: 'SQL' }, { name: 'Python' }, { name: 'Snowflake' }],
  education: [],
}
const r = runRecruiterPanel(resume, { jdLabels: ['SQL', 'Python', 'Snowflake'], env: {} })
assert.equal(r.seats.length, 5)
assert.equal(r.apiCalls, 0, 'koi API call nahi')
assert.equal(r.coverage.labelsPresent, 3, 'coverage gin kar')
for (const s of r.seats) assert.ok(['forward', 'forward-with-questions', 'not-yet'].includes(s.verdict))
assert.ok(formatPanelSummary(r).includes('DEV ONLY'))

// Recorded seat answers + truth override + response veto.
const r2 = runRecruiterPanel(resume, {
  jdLabels: ['SQL', 'Python', 'Snowflake'], env: {},
  seatAnswers: [
    { seat: 4, source: 'recorded-stand-in', findings: [
      { type: 'falsehood', falsehood: true, quote: 'reducing manual effort by 20%',
        fixed: 'reducing manual effort by 20%', why: 'invented claim, saboot nahi', fixable: false }] },
    { seat: 5, source: 'recorded-stand-in', findings: [
      { type: 'layout', quote: 'Data Analyst | SQL | Python',
        fixed: 'trim the skills wall and make it one page',
        why: 'trim skills to fit one page', fixable: true }] },
  ],
})
assert.equal(r2.overall, 'not-yet', 'truth seat override: jhooth = overall not-yet')
assert.equal(r2.recordedSeatFindings, 2, 'recorded jawab gin kar')
const vetoed = r2.seats.flatMap((s) => s.findings).filter((f) => f.vetoed)
assert.equal(vetoed.length, 1, 'seat 3 veto: skills trim/one-page reject')
assert.ok(!r2.seats[4].findings.some((f) => !f.vetoed && f.fixable !== false),
  'vetoed fix seat 5 verdict nahi girayega')

// Bina exact line ke recorded finding reject.
assert.throws(() => runRecruiterPanel(resume, {
  env: {}, seatAnswers: [{ seat: 1, findings: [{ why: 'bina quote' }] }],
}), /exact line/)

// Text parser (PDF text input).
const parsed = parseResumeText(
  'JANE DOE\nData Analyst | SQL\nPROFESSIONAL SUMMARY\nData Analyst focused on claims.\nWORK EXPERIENCE\n• Write SQL queries for claims reporting.')
assert.equal(parsed.headline, 'Data Analyst | SQL')
assert.ok(parsed.summary.includes('claims'))
assert.equal(parsed.experiences[0].bullets.length, 1)

console.log('verify_recruiter_panel_harness: PASS')
