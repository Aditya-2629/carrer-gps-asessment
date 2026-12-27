// Groq live tod-phod (23 Dec 2026 IST): writer patla output de to
// bhi pipeline code wall/headline/tense/grammar bachaye — har
// candidate ke liye, mutated writer output par. Local only.
import fs from 'fs'
import { polishResume, mergeClaimedSkills } from '../services/resumeClaudePolish.js'

let pass = 0, fail = 0
const check = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`PASS ${name}`) }
  else { fail++; console.log(`FAIL ${name} ${extra}`) }
}
const RUN = '/home/hatch/workspace/your_files/other-candidates-run'
const files = ['alekya-maddu', 'sanjana-nalluru', 'haswanth-valluru', 'sahil-healthcare-ba']

for (const f of files) {
  const base = JSON.parse(fs.readFileSync(`${RUN}/${f}-clean.json`, 'utf8'))
  const claimed = structuredClone(base.skills)
  const nm=(s)=>(typeof s==='string'?s:s.name||'').toLowerCase().replace(/\s*\(.*\)$/,'')
  const claimedNames = new Set(claimed.map(nm).filter(Boolean))
  // Mutated writer output: thin skills (5), comma headline pile-up,
  // current role past tense, dangling and-comma, unproved expertise.
  const mut = structuredClone(base)
  mut.skills = mut.skills.slice(0, 5)
  const tools = claimed.slice(0, 7).map((s) => typeof s==='string'?s:s.name)
  mut.headline = `${(base.headline || 'Professional').split('|')[0].trim()} | ${tools.join(', ')}`
  if (mut.candidate) mut.candidate.headline = mut.headline
  const cur = (mut.experiences || []).find((e) => /present/i.test(e.dates || '')) || mut.experiences[0]
  if (cur?.bullets?.length) {
    const b0 = typeof cur.bullets[0] === 'string' ? cur.bullets[0] : cur.bullets[0].text
    const past = 'Executed the work with Pandas, Matplotlib, and Seaborn, delivering results for 40+ users'
    cur.bullets[0] = typeof cur.bullets[0] === 'string' ? past : { ...cur.bullets[0], text: past }
    void b0
  }
  mut.summary = `${mut.summary || ''} Proven expertise in Inventory Management, Process Improvement, and statistical analysis.`.trim()
  const { resume: r } = polishResume(mut, { claimedSkills: claimed, jdDemandedSkills: ['Inventory Management', 'Process Improvement'] })
  const wall = new Set(r.skills.map(nm))
  const missing = [...claimedNames].filter((n) =>
    !wall.has(n) && ![...wall].some((w) => w.startsWith(n)))
  check(`${f}: claimed wall restored (${r.skills.length} vs claimed ${claimed.length})`,
    missing.length <= 2, `missing=${missing.slice(0, 5)}`)
  check(`${f}: headline keeps proved tools, one line`,
    r.headline.includes('|') && r.headline.split('|').length >= 3 &&
    !/,.*,/.test(r.headline.split('|').slice(1).join('|')), r.headline)
  const allText = [r.summary, ...(r.experiences || []).flatMap((e) => e.bullets.map((b) => b.text || b))].join(' ')
  check(`${f}: no dangling and-comma`, !/,\s*and,/.test(allText))
  check(`${f}: current-role Executed -> Execute`, !/\bExecuted the work\b/.test(allText))
  check(`${f}: unproved proven-expertise stripped`,
    !/Proven expertise in[^.]*Inventory Management/.test(r.summary), r.summary.slice(-160))
  // Idempotent second polish
  const again = polishResume(structuredClone(r), { claimedSkills: claimed }).resume
  check(`${f}: idempotent skills/headline`,
    again.skills.length === r.skills.length && again.headline === r.headline,
    `${again.skills.length} vs ${r.skills.length}; ${again.headline}`)
}

// Exact Groq Haswanth breaking case
const w = JSON.parse(fs.readFileSync(
  '/home/hatch/workspace/resume-team-round3/groq-live-test/02-writer-resume.json', 'utf8'))
check('groq writer returned thin skills (17)', w.skills.length === 17)
const resume = { skills: [] }
const added = mergeClaimedSkills(resume,
  [{ name: 'SQL', category: 'Programming' }, { name: 'XLOOKUP', category: 'BI' },
   { name: 'SQL', category: 'Programming' }], [], [])
check('merge: dedupe + basic filler drop', added === 1 && resume.skills.length === 1)
const added2 = mergeClaimedSkills(resume,
  [{ name: 'XLOOKUP', category: 'BI' }], [], ['XLOOKUP'])
check('merge: JD-demanded basic kept', added2 === 1)

console.log(`\n${pass} pass / ${fail} fail`)
process.exit(fail ? 1 : 0)
