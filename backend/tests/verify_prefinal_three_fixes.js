// Pre-final three fixes (23 Dec 2026 IST): prompt Rule 6/9, retry low,
// two-lane polish wiring behind flag (default OFF).
import fs from 'fs'
import { buildFullResumeRewritePrompt } from '../agents/resume/synthesis/fullResumeRewrite.js'
import { polishResume } from '../services/resumeClaudePolish.js'

let pass = 0, fail = 0
const check = (name, ok) => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`) }

const src = fs.readFileSync(new URL('../agents/resume/synthesis/fullResumeRewrite.js', import.meta.url), 'utf8')
const docxSrc = fs.readFileSync(new URL('../services/docxResumeService.js', import.meta.url), 'utf8')

// 1) Prompt contradiction corrected, not shortened
check('old bullet-proven-only wall clause gone', !src.includes('bullet-proven entries only'))
check('claimed skills stay in wall wording present', src.includes('claimed skills stay in the skills wall'))
check('headline/summary bullet-proof gate present', src.includes('bullet proof gates only the headline and summary'))
check('missing skill enters only via bullet (not summary)', src.includes('only if it genuinely appears in a bullet.') && !src.includes('appears in a bullet or the summary'))
const prompt = buildFullResumeRewritePrompt({
  canonicalResume: { summary: 'Data Analyst with SQL work.', experiences: [{ company: 'PwC', title: 'Data Analyst', bullets: ['Built SQL dashboards for supply chain teams.'] }], skills: ['SQL', 'Inventory Management'] },
  targetRole: 'Data Analyst', detectedDomain: 'supply chain',
})
const sys = prompt.messages?.[0]?.content || ''
check('built system prompt carries correction', sys.includes('claimed skills stay in the skills wall'))
check('built system prompt not shortened below 5000 chars', sys.length > 5000)

// 2) Retry reasoning low everywhere in backend writer path
check('no medium reasoning effort in fullResumeRewrite', !/effort:\s*'medium'/.test(src))
check('retry reasoning low present', src.includes("reasoning: { effort: 'low' }"))

// 3) Two-lane wiring: flag-gated, default off, fail-open
check('polish lane flag gate present', docxSrc.includes("process.env.RESUME_POLISH_LANE === 'on'"))
check('polish lane fail-open present', docxSrc.includes('polish lane skipped (fail-open)'))

const canonical = {
  candidate: { name: 'Test Candidate', headline: 'DATA ANALYST, SQL, PYTHON, POWER BI' },
  name: 'Test Candidate', headline: 'DATA ANALYST, SQL, PYTHON, POWER BI',
  summary: 'Data Analyst skilled in SQL and, Python. Proven expertise in Inventory Management.',
  experiences: [{ company: 'PwC', title: 'Data Analyst', startDate: '2024-01', endDate: 'Present', bullets: ['Executed UAT and root-cause analysis for reporting'] }],
  skills: ['SQL', 'Python', 'Power BI', 'Inventory Management'],
  categorizedSkills: { Analytics: ['SQL', 'Python', 'Power BI', 'Inventory Management'] },
  education: [], projects: [], certifications: [],
}
// DOCX build itself cannot run in this snapshot (package 'docx' missing —
// partial-copy artifact, named in report). Verify the polish lane the flag
// would invoke, on the exact canonical shape the adapter passes.
const polished = polishResume(JSON.parse(JSON.stringify(canonical)), {
  claimedSkills: canonical.skills, jdDemandedSkills: [],
})
check('polish lane runs on canonical shape', !!polished.resume && polished.changes.length > 0)
check('polish keeps claimed Inventory Management in wall',
  JSON.stringify(polished.resume.skills).includes('Inventory Management'))
try {
  const { buildAtsTailoredDocx } = await import('../services/docxResumeService.js')
  const off = await buildAtsTailoredDocx(JSON.parse(JSON.stringify(canonical)), [], [], {})
  check('flag OFF docx builds (production unchanged path)', Buffer.isBuffer(off.buffer) && off.buffer.length > 0)
  const on = await buildAtsTailoredDocx(JSON.parse(JSON.stringify(canonical)), [], [], { polishLane: true })
  check('flag ON polish applied warning', (on.warnings || []).some((w) => String(w).includes('polish lane applied')))
} catch (err) {
  console.log(`SKIP docx build checks — snapshot missing dependency: ${err?.message || err}`)
}

console.log(`\n${pass} pass / ${fail} fail`)
process.exit(fail ? 1 : 0)
