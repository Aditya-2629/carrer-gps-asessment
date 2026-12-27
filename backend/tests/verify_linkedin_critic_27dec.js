/**
 * LinkedIn headline/about critic tod-phod (27 Dec 2026, Point 5).
 * SAMPLE data only, mock generateFn — paid call 0%.
 * Run: node backend/tests/verify_linkedin_critic_27dec.js
 */
import assert from 'node:assert'
import { checkLinkedInCopy, buildLinkedInCriticMessages, applyLinkedInCritic } from '../agents/linkedin/linkedinCritic27Dec.js'
import { runLinkedInSynthesis, ensureOpenToWork } from '../agents/linkedin/linkedinSynthesis.js'
import { validateGeneratedCopy } from '../agents/linkedin/linkedinGuards.js'
import { candidateStripSubScores } from '../agents/linkedin/linkedinAgent.js'

let pass = 0, fail = 0
const check = (name, fn) => { try { fn(); pass++; console.log(`PASS ${name}`) } catch (e) { fail++; console.log(`FAIL ${name}: ${e.message}`) } }
const checkAsync = async (name, fn) => { try { await fn(); pass++; console.log(`PASS ${name}`) } catch (e) { fail++; console.log(`FAIL ${name}: ${e.message}`) } }

const CTX = { targetRole: 'Data Analyst', provenSkills: ['SQL', 'Python', 'Tableau', 'Excel', 'Power BI'], companies: ['SampleCo'] }
const STRONG_H = [{ headline: 'Data Analyst | SQL, Python, Tableau | Cut reporting time 30% at SampleCo | Open to Work' },
  { headline: 'Data Analyst | Power BI, Excel, SQL | Automated ETL for 12 regions | Open to Work' }]
const STRONG_ABOUT = ('At SampleCo I build SQL and Python pipelines that cut finance reporting time by 30% across 12 regions, '
  + 'with Tableau dashboards leadership reviews weekly. ').repeat(6)
const GENERIC_H = [{ headline: 'Results-driven professional | passionate about data' },
  { headline: 'Data Analyst | team player | Open to Work' }]
const GENERIC_ABOUT = 'I am a results-driven professional passionate about data and a team player with a proven track record.'
const GOOD_FIX = JSON.stringify({
  headlineFixes: [
    { index: 0, headline: 'Data Analyst | SQL, Python, Tableau | Cut reporting time 30% at SampleCo | Open to Work' },
    { index: 1, headline: 'Data Analyst | Power BI, Excel, SQL | Automated ETL for 12 regions | Open to Work' },
  ],
  aboutFix: STRONG_ABOUT,
})
const deps = (generateFn) => ({ generateFn, validateFn: validateGeneratedCopy, ensureOtw: ensureOpenToWork, profile: {}, resumeContext: { canonicalResume: { skills: CTX.provenSkills, experience: [{ company: 'SampleCo', role: 'Data Analyst', bullets: ['Cut reporting time 30% with SQL Python Tableau at SampleCo across 12 regions.'] }] }, targetRole: 'Data Analyst' } })

check('majboot copy pass, generic 0%', () => {
  const c = checkLinkedInCopy({ headlines: STRONG_H, aboutText: STRONG_ABOUT }, CTX)
  assert.equal(c.pass, true, JSON.stringify(c.flags)); assert.equal(c.genericScore, 0)
})
check('generic copy pakdi: phrase + swap + OTW + metric', () => {
  const c = checkLinkedInCopy({ headlines: GENERIC_H, aboutText: GENERIC_ABOUT }, CTX)
  const types = c.flags.map((f) => f.type)
  assert.ok(types.includes('generic_phrase')); assert.ok(types.includes('headline_generic_swap'))
  assert.ok(types.includes('headline_no_open_to_work')); assert.ok(types.includes('about_generic_swap'))
  assert.ok(c.genericScore > 50, `generic ${c.genericScore}`)
  assert.ok(c.flags.every((f) => f.fix && f.fix.length > 20), 'har flag exact fix')
})
check('prompt mein chamak rule + OTW + proven-only bandha', () => {
  const checkRes = checkLinkedInCopy({ headlines: GENERIC_H, aboutText: GENERIC_ABOUT }, CTX)
  const msgs = buildLinkedInCriticMessages({ headlines: GENERIC_H, aboutText: GENERIC_ABOUT, check: checkRes, ctx: CTX })
  const all = msgs.map((m) => m.content).join('\n')
  assert.match(all, /polished, keyword-rich.*NOT a fault/)
  assert.match(all, /ONLY fault is a false claim/)
  assert.match(all, /exact phrase "Open to Work"/)
  assert.match(all, /invent nothing/)
  assert.match(all, /Touch nothing else/)
})
await checkAsync('majboot copy par critic call 0%', async () => {
  let calls = 0
  const r = await applyLinkedInCritic({ headlines: STRONG_H, aboutRewrite: { fullText: STRONG_ABOUT } }, CTX,
    deps(async () => { calls++; return { text: GOOD_FIX } }))
  assert.equal(calls, 0); assert.equal(r.critic.callCount, 0); assert.equal(r.critic.ran, false)
})
await checkAsync('generic par 1 call, achha fix laga, generic gira, OTW bacha', async () => {
  let calls = 0
  const r = await applyLinkedInCritic({ headlines: GENERIC_H, aboutRewrite: { fullText: GENERIC_ABOUT } }, CTX,
    deps(async () => { calls++; return { text: GOOD_FIX, usage: { totalTokens: 900 } } }))
  assert.equal(calls, 1); assert.equal(r.critic.rolledBack, false, JSON.stringify(r.adminFlags))
  assert.ok(r.critic.genericScore.after < r.critic.genericScore.before)
  assert.ok(r.headlines.every((h) => /\bOpen to Work\b/.test(h.headline)))
  assert.ok(r.aboutRewrite.fullText.includes('SampleCo'))
})
await checkAsync('bura fix (aur generic) rollback + flag, purani copy', async () => {
  const bad = JSON.stringify({ headlineFixes: [{ index: 0, headline: 'Dynamic professional | synergistic team player | Open to Work' }, { index: 1, headline: 'Seasoned professional | Open to Work' }], aboutFix: 'Dynamic professional with holistic approach and robust skill set.' })
  const r = await applyLinkedInCritic({ headlines: GENERIC_H, aboutRewrite: { fullText: GENERIC_ABOUT } }, CTX,
    deps(async () => ({ text: bad })))
  assert.equal(r.critic.rolledBack, true)
  assert.equal(r.headlines[0].headline, GENERIC_H[0].headline)
  assert.ok(r.adminFlags.some((f) => f.reason === 'critic_fix_rolled_back'))
})
await checkAsync('critic throw -> rollback degraded flag, silent nahi', async () => {
  const r = await applyLinkedInCritic({ headlines: GENERIC_H, aboutRewrite: { fullText: GENERIC_ABOUT } }, CTX,
    deps(async () => { throw new Error('mock down') }))
  assert.equal(r.critic.degraded, true); assert.equal(r.critic.rolledBack, true)
  assert.equal(r.headlines[0].headline, GENERIC_H[0].headline)
  assert.ok(r.adminFlags.length >= 1)
})
await checkAsync('parse-fail -> rollback', async () => {
  const r = await applyLinkedInCritic({ headlines: GENERIC_H, aboutRewrite: { fullText: GENERIC_ABOUT } }, CTX,
    deps(async () => ({ text: 'not json' })))
  assert.equal(r.critic.rolledBack, true)
})
await checkAsync('fix mein OTW gayab -> code jod deta hai', async () => {
  const noOtw = JSON.stringify({ headlineFixes: [{ index: 0, headline: 'Data Analyst | SQL, Python, Tableau | Cut reporting time 30% at SampleCo' }, { index: 1, headline: 'Data Analyst | Power BI, Excel, SQL | Automated ETL for 12 regions' }], aboutFix: STRONG_ABOUT })
  const r = await applyLinkedInCritic({ headlines: GENERIC_H, aboutRewrite: { fullText: GENERIC_ABOUT } }, CTX,
    deps(async () => ({ text: noOtw })))
  assert.ok(r.headlines.every((h) => /\bOpen to Work\b/.test(h.headline)), JSON.stringify(r.headlines))
})
await checkAsync('jhooth guard fail (validate khaali) -> rollback', async () => {
  const r = await applyLinkedInCritic({ headlines: GENERIC_H, aboutRewrite: { fullText: GENERIC_ABOUT } }, CTX,
    { generateFn: async () => ({ text: GOOD_FIX }), validateFn: () => ({ headlines: [], aboutText: '' }), ensureOtw: ensureOpenToWork })
  assert.equal(r.critic.rolledBack, true)
})
check('candidate payload mein genericScore strip (ek hi final score)', () => {
  // Strip optimizations par lagta hai; ek final score payload boundary
  // par baad mein judta hai, isiliye top-level score bhi strip hota hai.
  const stripped = candidateStripSubScores({ linkedinCritic: { genericScore: { before: 80, after: 0 }, callCount: 1 } })
  assert.equal(stripped.linkedinCritic.genericScore, undefined)
  assert.equal(stripped.linkedinCritic.callCount, 1)
})

// Integration: asal synthesis path, mock generateFn (paid 0%)
const PROFILE = { fullName: 'Sample Candidate', headline: 'Analyst at SampleCo', about: 'Short.',
  experiences: [{ title: 'Data Analyst', company: 'SampleCo', dates: '2021 – Present', description: 'SQL dashboards.' }],
  skills: ['SQL', 'Python'], url: 'https://www.linkedin.com/in/sample', location: 'Austin, TX' }
const RESUME = { targetRole: 'Data Analyst', canonicalResume: {
  candidate: { name: 'Sample Candidate', targetRole: 'Data Analyst' },
  skills: CTX.provenSkills,
  experience: [{ role: 'Data Analyst', company: 'SampleCo', dates: '2021 – Present',
    bullets: ['Built SQL dashboards cutting reporting time by 30% for the finance team across 12 regions.',
      'Automated Python ETL jobs processing 2M rows daily with Tableau reporting for leadership.',
      'Reduced manual Excel reconciliation from 6 hours to 45 minutes with Python scripts.',
      'Designed Power BI semantic model adopted by 4 departments for self-service analytics.'] }],
  projects: [{ title: 'Sales Dashboard', bullets: ['Tableau dashboard tracking pipeline conversion by region.'] }],
  education: [{ degree: 'BCA', institution: 'Sample University' }],
}, jdTitles: ['Data Analyst'] }

await checkAsync('integration generic: 2 task + 1 critic call, generic gira', async () => {
  let calls = 0, criticCalls = 0
  const generateFn = async (req) => {
    calls++
    if (req.task === 'linkedin_headline_about_critic') { criticCalls++; return { text: GOOD_FIX, usage: { totalTokens: 900 } } }
    if (calls === 1) return { text: JSON.stringify({ headlines: GENERIC_H, aboutRewrite: { fullText: GENERIC_ABOUT, professionalJourney: GENERIC_ABOUT, specializationAndProof: '', directionAndNetworking: '' } }) }
    return { text: JSON.stringify({}) }
  }
  const r = await runLinkedInSynthesis(PROFILE, RESUME, [], [], null, { generateFn })
  assert.equal(r.generationMode, 'llm_synthesis')
  assert.equal(criticCalls, 1, `critic calls ${criticCalls}`)
  assert.ok(r.linkedinCritic.genericScore.after < r.linkedinCritic.genericScore.before,
    `${r.linkedinCritic.genericScore.before} -> ${r.linkedinCritic.genericScore.after}`)
  assert.ok(r.headlines.every((h) => /\bOpen to Work\b/.test(h.headline)))
  console.log(`  generic ${r.linkedinCritic.genericScore.before}% -> ${r.linkedinCritic.genericScore.after}%, kul call ${calls}`)
})
await checkAsync('integration majboot: critic call 0%', async () => {
  let calls = 0, criticCalls = 0
  const generateFn = async (req) => {
    calls++
    if (req.task === 'linkedin_headline_about_critic') { criticCalls++; return { text: GOOD_FIX } }
    if (calls === 1) return { text: JSON.stringify({ headlines: STRONG_H, aboutRewrite: { fullText: STRONG_ABOUT, professionalJourney: STRONG_ABOUT, specializationAndProof: '', directionAndNetworking: '' } }) }
    return { text: JSON.stringify({}) }
  }
  const r = await runLinkedInSynthesis(PROFILE, RESUME, [], [], null, { generateFn })
  assert.equal(criticCalls, 0, `critic calls ${criticCalls}, generic ${JSON.stringify(r.linkedinCritic)}`)
  console.log(`  generic ${r.linkedinCritic.genericScore.before}%, kul call ${calls}`)
})

console.log(`\n${pass}/${pass + fail} pass (${Math.round((pass / (pass + fail)) * 100)}%)`)
process.exit(fail ? 1 : 0)
