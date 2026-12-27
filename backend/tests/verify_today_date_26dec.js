// verify_today_date_26dec.js — today function + dateFacts, 0 paid calls.
import assert from 'node:assert'
import { todayIST, todayPromptLine, computeDateFacts, formatDateFactsBlock, injectTodayIntoMessages }
  from '../utils/todayDate.js'

let pass = 0
const ok = (name, fn) => { fn(); pass += 1; console.log('PASS', name) }

// 26 Dec 2026 14:41 IST = 09:11 UTC
const NOW = new Date('2026-12-26T09:11:00Z')
ok('todayIST asal date', () => {
  const t = todayIST(NOW)
  assert.equal(t.iso, '2026-12-26'); assert.equal(t.long, '26 December 2026')
})
ok('IST midnight edge: UTC 19:00 = IST agla din', () => {
  assert.equal(todayIST(new Date('2026-12-26T19:00:00Z')).iso, '2026-12-27')
})
ok('prompt line mein date saaf', () => {
  assert.match(todayPromptLine(NOW), /Today's date is 26 December 2026/)
})
ok('gap + years overlap merge', () => {
  const f = computeDateFacts([
    { title: 'A', company: 'X', dates: 'Jan 2020 - Dec 2021' },
    { title: 'B', company: 'Y', dates: 'Jun 2021 - Jun 2022' }, // overlap
    { title: 'C', company: 'Z', dates: 'Jan 2023 - Present' },
  ], NOW)
  assert.equal(f.exercised, true)
  // Jan2020-Jun2022 = 30 mahine merged, Jan2023-Dec2026 = 48, kul 78
  assert.equal(f.totalMonths, 78)
  assert.equal(f.totalYears, 6.5)
  assert.equal(f.claimableYears, 6)
  assert.deepEqual(f.gaps, [{ from: 'Jul 2022', to: 'Dec 2022', months: 6 }])
  assert.equal(f.currentRole.tenureMonths, 48)
})
ok('koi current role nahi', () => {
  const f = computeDateFacts([{ dates: 'Jan 2020 - Dec 2020' }], NOW)
  assert.equal(f.currentRole, null)
  assert.equal(f.monthsSinceLastRole, 72)
})
ok('startDate/endDate fields', () => {
  const f = computeDateFacts([{ startDate: '2024-01', endDate: 'Present', isCurrent: true }], NOW)
  assert.equal(f.totalMonths, 36)
})
ok('block mein code-gina saaf likha', () => {
  const block = formatDateFactsBlock(computeDateFacts([{ dates: 'Jan 2023 - Present' }], NOW))
  assert.match(block, /computed by code/)
  assert.match(block, /do NOT recompute/)
  assert.match(block, /at most 4 years/)
})
ok('inject system mein, idempotent', () => {
  const msgs = [{ role: 'system', content: 'You are X.' }, { role: 'user', content: 'hi' }]
  const once = injectTodayIntoMessages(msgs, { now: NOW })
  assert.equal(once.injected, true)
  assert.match(once.messages[0].content, /^Today's date is 26 December 2026/)
  const twice = injectTodayIntoMessages(once.messages, { now: NOW })
  assert.equal(twice.injected, false)
})
ok('inject roles ke saath dateFacts block', () => {
  const r = injectTodayIntoMessages([{ role: 'user', content: 'hi' }],
    { roles: [{ dates: 'Jan 2023 - Present' }], now: NOW })
  assert.equal(r.dateFacts.totalYears, 4)
  assert.match(r.messages[0].content, /DATE FACTS/)
})
ok('roles khaali = sirf today line, jhootha facts nahi', () => {
  const r = injectTodayIntoMessages([{ role: 'user', content: 'hi' }], { roles: [], now: NOW })
  assert.equal(r.dateFacts, null)
  assert.doesNotMatch(r.messages[0].content, /DATE FACTS/)
})
console.log(`\n${pass}/10 pass`)
