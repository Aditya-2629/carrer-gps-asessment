/**
 * Critic: v13/I — intern/part-time placeholder kahin nahi.
 * Run: node backend/tests/verify_no_role_x_i.js
 */
import assert from 'node:assert/strict'
import { injectCandidatePlaceholders } from '../services/resumePlaceholders.js'
let passed = 0, failed = 0
const check = (n, fn) => { try { fn(); passed++; console.log(`  PASS ${n}`) } catch (e) { failed++; console.log(`  FAIL ${n}: ${e.message}`) } }
const ROLE_PH = /\[Intern\/Part-time[^\]]*\]/

check('degree-overlap past roles: resume/prep mein role X nahi, internal mein hai', () => {
  const r = injectCandidatePlaceholders({
    education: [{ degree: 'MS', dates: 'Aug 2023 – May 2025' }],
    experiences: [
      { company: 'Shure', role: 'Data Analyst', duration: 'Jul 2024 – May 2025', bullets: ['Combined ERP exports.'] },
      { company: 'KPIT', role: 'Data Analyst', duration: 'Aug 2023 – Jul 2024', bullets: ['Cut excess inventory by 18%.'] },
    ],
  })
  assert.ok(!ROLE_PH.test(JSON.stringify(r.resume)))
  assert.ok(!ROLE_PH.test(JSON.stringify(r.prepVerify)), 'prep doc bracket nahi')
  assert.ok(!r.placeholders.some((x) => x.id.startsWith('role_type')))
  assert.equal(r.internalFaults.length, 2)
  assert.ok(r.internalFaults.every((x) => x.visibility === 'internal_admin_only'))
  assert.equal(r.placeholders.length, 2) // ERP + dollar bache
})

check('purana role placeholder input mein kahin bhi ho, strip ho jata hai', () => {
  const r = injectCandidatePlaceholders({
    summary: 'Analyst [Intern/Part-time if applicable] summary.',
    experiences: [{ company: 'A', role: 'Data Analyst [Intern/Part-time if applicable]',
      duration: 'Jan 2024 – Dec 2024',
      bullets: ['Built reports [Intern/Part-time if applicable] weekly.'] }],
  })
  assert.ok(!ROLE_PH.test(JSON.stringify(r.resume)), JSON.stringify(r.resume))
  assert.equal(r.resume.experiences[0].role, 'Data Analyst')
})

check('labelled intern title asli ho to rehta hai, placeholder nahi banta', () => {
  const r = injectCandidatePlaceholders({
    education: [{ degree: 'MS', dates: 'Aug 2023 – May 2025' }],
    experiences: [{ company: 'A', role: 'Data Analyst Intern', duration: 'Jun 2024 – Aug 2024', bullets: ['Built reports.'] }],
  })
  assert.equal(r.resume.experiences[0].role, 'Data Analyst Intern')
  assert.equal(r.internalFaults.length, 0)
  assert.equal(r.placeholders.length, 0)
})

check('idempotent: doosri baar bhi role X nahi', () => {
  const once = injectCandidatePlaceholders({
    education: [{ degree: 'MS', dates: 'Aug 2023 – May 2025' }],
    experiences: [{ company: 'A', role: 'Data Analyst', duration: 'Jan 2024 – Dec 2024', bullets: ['ERP data.'] }],
  })
  const twice = injectCandidatePlaceholders(once.resume)
  assert.ok(!ROLE_PH.test(JSON.stringify(twice.resume)))
  assert.equal(twice.placeholders.length, 0)
})
console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
