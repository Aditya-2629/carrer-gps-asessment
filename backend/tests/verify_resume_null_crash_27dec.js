/**
 * Resume section null crash tod-phod (27 Dec 2026 raat, live job
 * 6b314e30db450b84d33dfdc3): /report#resume par "Cannot read properties
 * of null (reading 'summaryOptimization')". Zero paid calls.
 * Run: node backend/tests/verify_resume_null_crash_27dec.js
 */
import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ensureCompleteReport } from '../utils/completeReport.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8')
let pass = 0
const ok = (name, cond) => { assert(cond, name); pass += 1; console.log('PASS', name) }

// Alekya-shaped canonical: 28 pointers, summary, skills wall
const canonical = {
  summary: 'Full-stack engineer with 6+ years building React and Node products.',
  skills: ['React', 'TypeScript', 'Node.js', 'AWS'],
  experiences: [{ company: 'Acme', role: 'Engineer', bullets: Array.from({ length: 20 }, (_, i) => `Experience pointer ${i + 1} delivered outcome`) }],
  projects: [{ name: 'Proj', bullets: Array.from({ length: 8 }, (_, i) => `Project pointer ${i + 1} shipped feature`) }],
  education: [{ school: 'Uni' }],
}

// 1) resume_agent null + summaryOptimization null shaped report
{
  const report = { resume_agent: null, summaryOptimization: null, allBulletRewrites: [] }
  ensureCompleteReport(report, canonical)
  ok('resume_agent null -> object banta hai', report.resume_agent && typeof report.resume_agent === 'object')
  ok('summaryOptimization null -> object, summary original se bhari', typeof report.resume_agent.summaryOptimization === 'object' && report.resume_agent.summaryOptimization.rewrittenSummary === canonical.summary)
  ok('top-level summaryOptimization mirror maujood', report.summaryOptimization?.rewrittenSummary === canonical.summary)
  ok('pointers 28/28 = 100% retention (referent original 28)', report.allBulletRewrites.length === 28 && report.completeness.pointerRetentionPercent === 100)
  ok('skills wall canonical se, count 4', report.completeness.skillsWallCount === 4 && report.categorizedSkills)
  ok('completeness complete=true', report.completeness.complete === true)
}
// 2) summaryOptimization string/garbage degraded
{
  const report = { resume_agent: { summaryOptimization: 'garbage' }, allBulletRewrites: [] }
  ensureCompleteReport(report, canonical)
  ok('summaryOptimization garbage -> object + summary bhari', typeof report.resume_agent.summaryOptimization === 'object' && Boolean(report.resume_agent.summaryOptimization.rewrittenSummary))
}
// 3) Frontend guards: crash line gayab, synthesis maujood
{
  const src = read('src/components/report/ResumeDeepDiagnosis.jsx')
  ok('crash line resumeAgent.summaryOptimization (bina ?.) gayab', !/[^?]\bresumeAgent\.summaryOptimization/.test(src))
  ok('resumeAgent null synthesis top-level fields se', src.includes('propResumeAgent || reportData?.resume_agent') && src.includes('allBulletRewrites'))
  ok('summaryOptimization canonical summary se synthesize', src.includes("summarySource: 'original_fallback'"))
  ok('full pointer list resolvedBullets mein pehle', src.includes('resumeAgent?.allBulletRewrites || resumeAgent?.fullBulletRewrites'))
  ok('early-return pointers/summary hon to render', src.includes('!resolvedBullets.length && !summaryOptimization'))
  ok('overallReview null guard', src.includes('resumeAgent?.overallReview'))
  const api = read('src/lib/api.js')
  ok('api normalize resume_agent kabhi null nahi', api.includes('resume_agent: data.resume_agent ?? data.resumeAgent ?? {'))
  ok('api bulletRewrites full list pehle', api.includes('Array.isArray(data.allBulletRewrites)'))
  const tp = read('src/components/report/TopPriorities.jsx')
  const ww = read('src/components/report/WhatIsWorking.jsx')
  ok('TopPriorities/WhatIsWorking null guards', tp.includes('resumeAgent?.issues || []') && ww.includes('resumeAgent?.dashboard?.checks || []'))
}
// 4) Refresh #resume: hash section mapping maujood (ReportDashboard)
{
  const dash = read('src/components/report/ReportDashboard.jsx')
  ok('#resume section ResumeDeepDiagnosis ko resume_agent deta hai', dash.includes('resumeAgent={reportData.resume_agent}'))
}
console.log(`\n${pass}/${pass} PASS = 100% (referent ${pass} checks), zero paid calls`)
