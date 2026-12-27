// Critic seat loop verify (23 Dec 2026): exact quote -> fix ->
// dobara critic, max two round, USP guard coverage nahi girayega.
import assert from 'assert'
import { runCriticLoop, buildCriticPrompt, buildCriticPayload, CRITIC_COST_ESTIMATE }
  from '../services/resumeCriticSeat.js'

const old = {
  headline: 'Healthcare Data Analyst | SQL | Snowflake',
  summary: 'Healthcare Data Analyst with mid-level experience. Proven track record automating recurring reporting, reducing manual effort by 20% while maintaining 95% data accuracy, and building dashboards.',
  experiences: [
    { role: 'Healthcare Data Analyst', company: 'Corewell', dates: 'Nov 2023 - Apr 2024', bullets: [
      { text: 'Used SQL and Excel to extract, clean, reconcile, and prepared healthcare datasets.' },
      { text: 'Reviewed clinical datasets and resolve data issues before reporting.' }] },
    { role: 'Healthcare Data Analyst', company: 'Optum', dates: 'May 2021 - Jun 2022', bullets: [
      { text: 'Validated health insurance data with approximately 95% accuracy.' },
      { text: 'Automated recurring reports, reducing manual effort by 20%.' }] }],
  projects: [{ title: 'Health Insurance Analytics', bullets: [
    { text: 'Used SQL to prepare and analyzed healthcare data.' }] }],
  skills: [{ name: 'SQL' }, { name: 'Snowflake' }],
}
const r = runCriticLoop(old, { jdLabels: ['SQL', 'Snowflake'] })
assert.equal(r.clean, true, 'loop saaf hona chahiye')
assert.ok(r.rounds.length <= 2, 'max two round')
assert.ok(!/mid-level/.test(r.resume.summary), 'self-label gaya')
assert.ok(!/20%|95%/.test(r.resume.summary), 'joined metric summary se gaya')
assert.ok(!/Snowflake/.test(r.resume.headline), 'headline unsupported tool gaya')
assert.ok(r.resume.skills.some((s) => s.name === 'Snowflake'),
  'USP guard: Snowflake skills wall mein barkarar')
const all = JSON.stringify(r.resume)
assert.ok(all.includes('and prepare healthcare'), 'infinitive base form')
assert.ok(all.includes('and resolved data'), 'parallel past')
assert.ok(all.includes('prepare and analyze'), 'project infinitive base')
const payload = buildCriticPayload({ ...old, skills: [{ name: 'Snowflake' }],
  education: [{ degree: 'MS' }], contact: { email: 'a@b.com' } })
assert.deepEqual(Object.keys(payload), ['headline', 'summary', 'roles', 'projects'],
  'critic JSON mein sirf headline/summary/roles/projects')
assert.ok(payload.roles[0].dates && payload.roles[0].bullets.length,
  'role dates + bullets JSON mein')
const prompt = buildCriticPrompt(old)
assert.ok(prompt.includes('"quote":"exact line"'), 'output JSON exact line + fix')
assert.ok(!prompt.includes('Snowflake\"}]') && !prompt.includes('education'),
  'skills wall/education/contact critic ko nahi jata')
assert.equal(CRITIC_COST_ESTIMATE.label, 'estimate')
console.log('verify_critic_seat: PASS', r.rounds.map((x) => x.findings.length).join('/'))
