// Round46 verify: phase crash/fake + OTW negation (4 mirrors) + honest
// reversed claim + [object Object] formatting + aggregates NaN poison
import assert from 'node:assert'
import fs from 'node:fs'
let n = 0; const ok = (c, m) => { assert(c, m); n++; console.log('ok', n, m) }
const rm = await import('../../src/lib/reportMetrics.js')
ok(rm.resolveReportPhase({ phase: { id: 2.5 } }).id === 1, 'phase 2.5 crash nahi, funnel fallback phase 1')
ok(rm.resolveReportPhase({ phase: { id: true } }).id === 1 && rm.resolveReportPhase({ phase: { id: [3] } }).id === 1, 'phase true/[3] fake nahi')
ok(rm.resolveReportPhase({ phase: { id: 3 } }).id === 3 && rm.resolveReportPhase({ phase: { id: '2' } }).id === 2, 'asal phase 3 / "2" salamat')
ok(rm.resolveReportPhase({ funnel_stages: { recruiterScreens: [5] } }).id === 1 && rm.resolveReportPhase({ funnel_stages: { recruiterScreens: 5 } }).id === 2, 'funnel [5] fake nahi, asal 5 phase 2')
ok(rm.ensureOpenToWork('Data Analyst | Not Open to Work') === 'Data Analyst | Open to Work', 'reportMetrics Not-Open headline sahi OTW')
ok(rm.ensureOpenToWork('Data Analyst | Open to Workshops Facilitator').endsWith('| Open to Work'), 'Open to Workshops phrase nahi mana')
ok(rm.ensureOpenToWork('Data Analyst | SQL | Open to Work') === 'Data Analyst | SQL | Open to Work', 'asal OTW headline salamat, double nahi')
const li = await import('../agents/linkedin/linkedinSynthesis.js')
ok(li.ensureOpenToWork('Data Analyst | Not Open to Work') === 'Data Analyst | Open to Work', 'backend LinkedIn Not-Open sahi OTW')
ok(li.ensureOpenToWork('Data Analyst | SQL') === 'Data Analyst | SQL | Open to Work', 'backend LinkedIn asal headline salamat')
const wr = await import('../agents/resume/synthesis/writerRules26Dec.js')
ok(wr.ensureOpenToWorkHeadline('Data Analyst | Not Open to Work') === 'Data Analyst | Open to Work', 'resume writer Not-Open sahi OTW')
ok(wr.ensureOpenToWorkHeadline('Data Analyst | Open to Work') === 'Data Analyst | Open to Work', 'resume writer asal OTW salamat')
const feSrc = fs.readFileSync(new URL('../../src/components/report/LinkedInDeepDiagnosis.jsx', import.meta.url), 'utf8')
ok(feSrc.includes('not|never|no longer'), 'FE LinkedIn mirror mein negation strip hai (source assert, JSX node-import nahi)')
const c = await import('../utils/candidateText.js')
ok(c.honestFocusNote({ focusNote: 'Keywords were added for ATS matching.', original: 'Built dashboards', rewritten: 'Built dashboards in SQL', addedMetrics: [], addedKeywords: [] }) === 'Wording tightened from your original bullet.', 'ulta keyword jhooth hata (pehle candidate ko jaata tha)')
ok(c.honestFocusNote({ focusNote: 'A metric was inserted here.', original: 'Built dashboards', rewritten: 'Built dashboards', addedMetrics: [], addedKeywords: [] }).includes('no new metric'), 'ulta metric jhooth hata')
ok(c.honestFocusNote({ focusNote: 'Keywords were added for ATS matching.', original: 'Built dashboards', rewritten: 'Built dashboards in SQL', addedMetrics: [], addedKeywords: ['SQL'] }) === 'Keywords were added for ATS matching.', 'asli keyword claim salamat')
const a = await import('../utils/assessmentFormatting.js')
ok(a.formatAssessmentAnswer('appsWeek', { raw: { x: 1 }, period: 'week' }) === '' && a.formatAssessmentAnswer('appsWeek', { raw: true, period: 'week' }) === '', '[object Object]/true per week nahi')
ok(a.formatAssessmentAnswer('appsWeek', '5', { appsWeek: { displayValue: { x: 1 } } }) === '5' && a.formatAssessmentAnswer('appsWeek', '5', { appsWeek: { displayValue: true } }) === '5', 'semantic garbage par asal answer salamat')
ok(a.formatAssessmentAnswer('appsWeek', { raw: '5', period: 'week' }) === '5 per week' && a.formatAssessmentAnswer('appsWeek', { raw: 0, period: 'week' }) === '0 per week', 'asal raw/0 per week salamat')
const agg = await import('../utils/adminAggregates.js')
const bad = [...agg.foldDailyCostRows([{ _id: { date: '2026-12-28', kind: 'candidate' }, costUsd: 'garbage', calls: 'x', promptTokens: [5], completionTokens: true }]).values()][0]
ok(bad.costUsd === 0 && bad.calls === 0 && bad.promptTokens === 0 && bad.completionTokens === 0, 'garbage cost/calls/tokens NaN-fake nahi, 0')
const inf = [...agg.foldDailyCostRows([{ _id: { date: '2026-12-28', kind: 'candidate' }, costUsd: Infinity, calls: 2 }]).values()][0]
ok(inf.costUsd === 0 && inf.calls === 2, 'Infinity cost poison nahi, asal calls salamat')
const good = [...agg.foldDailyCostRows([{ _id: { date: '2026-12-28', kind: 'candidate' }, costUsd: 1.5, calls: 2, promptTokens: 100, completionTokens: 50 }]).values()][0]
ok(good.costUsd === 1.5 && good.candidateReportCostUsd === 1.5 && good.calls === 2, 'asal costing salamat')
const ph = agg.foldPhaseRows([{ count: -5, _id: { pid: 2 } }, { count: 3, _id: { pid: 2.5 } }, { count: [4], _id: { pid: true } }, { count: 4, _id: { pid: 2 } }])
ok(ph[2] === 4 && ph[1] === 0 && !('2.5' in ph), 'phase negative/2.5/array fake nahi, asal 4 salamat')
console.log(`ROUND46 ${n}/${n} PASS`)
