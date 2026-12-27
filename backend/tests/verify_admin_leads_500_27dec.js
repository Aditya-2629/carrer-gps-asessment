// Tod-phod: admin leads 500 fix (27 Dec 2026)
// 1) LEAD_USER_SELECT mein parent+subpath collision nahi hona chahiye
// 2) Kharaab/purane lead records calculateLeadMetrics crash na karein
import fs from 'fs'
import assert from 'assert'
import { calculateLeadMetrics, safeCalculateLeadMetrics } from '../controllers/adminLeadController.js'

const src = fs.readFileSync(new URL('../controllers/adminLeadController.js', import.meta.url), 'utf8')
const selectBlock = src.slice(src.indexOf('const LEAD_USER_SELECT'), src.indexOf("].join(' ')"))
const paths = [...selectBlock.matchAll(/'([a-zA-Z0-9_.]+)'/g)].map(m => m[1]).filter(p => p.includes('.') || p === 'email')
for (const p of paths) for (const q of paths) {
  if (p !== q) assert.ok(!q.startsWith(p + '.'), `path collision: ${p} vs ${q}`)
}
console.log('select collision check: OK,', paths.length, 'paths')

const kharaab = [
  {},
  { _id: 'x1' },
  { _id: 'x2', email: null, aiReport: 'purana-string', answers: 'string', resumeName: 42 },
  { _id: 'x3', email: 123, aiReport: { resume_json: { candidate: 'string' }, primary_bottleneck: 'str', career_health_score: { overall: 'high' } }, answers: [] },
  { _id: 'x4', email: 'a@b.com', aiReport: { resume_agent: { candidateSnapshot: { name: { nested: 1 } }, keywordAlignment: { missingKeywords: [null, 5, {}, { keyword: 'SQL' }] } } }, createdAt: 'not-a-date' },
  { _id: 'x5', email: 'c@d.com', resumeName: null, answers: { leadPipeline: 'str', name: 99 } },
  null, undefined, 'garbage', 42,
]
for (const u of kharaab) {
  const lead = safeCalculateLeadMetrics(u)
  assert.ok(lead && typeof lead === 'object' && 'intentScore' in lead, 'minimal lead shape')
}
console.log('kharaab records:', kharaab.length, 'sab safe')

const normal = calculateLeadMetrics({ _id: 'n1', email: 'n@x.com', resumeName: 'Test_User.pdf', aiReport: { career_health_score: 55, primary_bottleneck: { phase: 'Phase 1', isFallback: true, diagnosis_status: 'x' } }, answers: {} })
assert.equal(normal.name, 'Test User')
assert.equal(normal.overallScore, 55)
console.log('normal lead: OK')
console.log('ALL PASS')
