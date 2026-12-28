// Round50 verify: action dedupe object-collapse/crash + headline/repair
// [object] mirrors + skills wall char-split + coupon array redeem +
// PDF filename/phase-stage/top-priority garbage
import assert from 'node:assert'
import fs from 'node:fs'
let n = 0; const ok = (c, m) => { assert(c, m); n++; console.log('ok', n, m) }
const ad = await import('../../src/lib/actionDedupe.js')
ok(ad.normActionTitle({ x: 1 }) === '' && ad.normActionTitle(true) === ''
  && ad.normActionTitle(['Add SQL']) === '', 'action object/true/array title fake norm nahi')
ok(!ad.isDuplicateAction({ a: 1 }, [{ b: 2 }])
  && ad.dedupeActions([{ title: { a: 1 } }, { title: { b: 2 } }, { title: true }, { title: ['Add SQL'] }]).length === 4,
  'distinct garbage-title actions duplicate kha nahi jaate')
ok(ad.isDuplicateAction('Add SQL to resume', ['Add SQL to resume'])
  && ad.dedupeActions([{ title: 'Add SQL' }, { title: 'Add SQL' }, { title: 'Add Python' }]).length === 2,
  'asal duplicate action ab bhi dedupe, distinct salamat')
ok(ad.dedupeActions('abc').length === 0 && !ad.isDuplicateAction('Add SQL', 'Add SQL')
  && ad.dedupeActions([{ title: 'Add SQL' }], 'Add SQL').length === 1, 'items/exclude string char-char/crash nahi')
const rm = await import('../../src/lib/reportMetrics.js')
ok(rm.repairJoinedWords({ x: 1 }) === '' && rm.repairJoinedWords(true) === ''
  && rm.repairJoinedWords(['Data Analyst']) === '', 'FE repair object/true/array [object] nahi')
ok(rm.repairJoinedWords('supplychain dashboards') === 'supply chain dashboards', 'asal FE repair salamat')
ok(rm.ensureOpenToWork({ x: 1 }) === 'Open to Work' && rm.ensureOpenToWork(true) === 'Open to Work'
  && rm.ensureOpenToWork(['Data Analyst']) === 'Open to Work', 'FE OTW garbage headline fake nahi')
ok(rm.ensureOpenToWork('Data Analyst | SQL') === 'Data Analyst | SQL | Open to Work', 'asal FE OTW salamat')
const ct = await import('../utils/candidateText.js')
ok(ct.repairJoinedWords({ x: 1 }) === '' && ct.repairJoinedWords('dataquality checks') === 'data quality checks',
  'backend repair object fake nahi, asal salamat')
ok(ct.honestFocusNote({ focusNote: { x: 1 }, original: { y: 2 }, rewritten: ['Built 40% faster'] }) === ''
  && ct.honestFocusNote(null) === '', 'honestFocus garbage/null [object]/crash nahi')
const ls = await import('../agents/linkedin/linkedinSynthesis.js')
ok(ls.ensureOpenToWork({ x: 1 }) === 'Open to Work' && ls.ensureOpenToWork(true) === 'Open to Work'
  && ls.ensureOpenToWork(['Data Analyst']) === 'Open to Work', 'backend OTW garbage fake nahi')
ok(ls.ensureOpenToWork('Data Analyst | SQL').includes('Data Analyst'), 'asal backend OTW salamat')
const hl = ls.ensureOpenToWorkInHeadlines([{ headline: { x: 1 } }, true, ['Data Analyst'], null, 'Data Analyst | SQL'])
ok(!JSON.stringify(hl).includes('[object') && String(hl[4]).includes('Data Analyst')
  && hl.every((h) => String(h.headline || h).includes('Open to Work')), 'headline list garbage item saaf, asal salamat')
const wr = await import('../agents/resume/synthesis/writerRules26Dec.js')
ok(wr.ensureOpenToWorkHeadline({ x: 1 }) === 'Open to Work' && wr.ensureOpenToWorkHeadline(true) === 'Open to Work'
  && wr.ensureOpenToWorkHeadline('Data Analyst') === 'Data Analyst | Open to Work', 'writer OTW garbage fake nahi, asal salamat')
const wall = wr.dedupeExactWallSkills({ A: [{ x: 1 }, true, ['SQL'], 'SQL', 'Python'], B: 'SQL', C: ['sql', 'Excel'] })
ok(JSON.stringify(wall.categorized) === JSON.stringify({ A: ['SQL', 'Python'], B: [], C: ['Excel'] })
  && wall.removed.length === 1, 'wall string-category char-split nahi, garbage skill nahi, asal SQL/Excel salamat')
const ac = await import('../services/accessCodeService.js')
ok(ac.normalizeAccessCode(['ABC123']) === '' && ac.normalizeAccessCode(true) === ''
  && ac.normalizeAccessCode(123456) === '', 'coupon array/true/number redeem fake nahi')
ok(ac.normalizeAccessCode(' abc-123 ') === 'ABC123', 'asal coupon normalize salamat')
ok(ac.generateAccessCode([10]).length === 6 && ac.generateAccessCode(true).length === 6
  && ac.generateAccessCode('abc').length === 6 && ac.generateAccessCode(8).length === 8,
  'coupon gen garbage length band, asal 8 salamat')
const phaseBad = rm.resolveReportPhase({ primary_bottleneck: { stage: ['screening'] } })
ok(phaseBad.id === 1 && phaseBad.source === 'funnel', 'phase stage array fake Phase 2 nahi')
ok(rm.resolveReportPhase({ primary_bottleneck: { stage: 'screening' } }).id === 2, 'asal stage screening Phase 2 salamat')
const tp = rm.resolveTopPriorities({ top_priorities: [{ title: { x: 1 }, action: true, reason: ['r'] }, { title: 'Add SQL', action: 'Do it', reason: 'Why' }] })
ok(tp[0].title === 'Strategic Priority' && tp[0].action === '' && tp[1].title === 'Add SQL',
  'top-priority object title/action fake nahi, asal salamat')
const dlSrc = fs.readFileSync(new URL('../../src/lib/downloadFullReport.js', import.meta.url), 'utf8')
ok(dlSrc.includes('export function safeReportFileName') && dlSrc.includes("typeof candidateName === 'string'")
  && dlSrc.includes('safeReportFileName(candidateName)'), 'PDF filename helper guard + asal use (source)')
const pdfSrc = fs.readFileSync(new URL('../../src/components/pdf/CareerReportPdf.jsx', import.meta.url), 'utf8')
ok(pdfSrc.includes("typeof v === 'string'") && !pdfSrc.includes('repairJoinedWords(String(k))'),
  'PDF verified keyword garbage guard (source)')
const feSrc = fs.readFileSync(new URL('../../src/components/report/LinkedInDeepDiagnosis.jsx', import.meta.url), 'utf8')
ok(feSrc.includes("typeof headline === 'string' ? headline : ''"), 'FE LinkedIn OTW mirror guard (source)')
console.log(`ROUND50 ${n}/${n} PASS`)
