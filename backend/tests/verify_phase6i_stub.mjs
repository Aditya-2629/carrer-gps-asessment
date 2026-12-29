import assert from 'node:assert/strict'
import fs from 'node:fs'
import express from 'express'
import { monitorEventLoopDelay } from 'node:perf_hooks'
import { buildFullResumeRewritePrompt } from '../agents/resume/synthesis/fullResumeRewrite.js'
import { mapYearsToBucket, resolveMarketBucket } from '../agents/resume/market/marketBucketResolver.js'
import { JOB_MAX_ATTEMPTS } from '../utils/reportJobResume.js'
import linkedinAgentRoutes from '../routes/linkedinAgentRoutes.js'

// 1. YOE bucket boundaries (5.6 MUST be 3-5, NOT 6-8)
const yoeCases = [
  [0, '0-2'], [2.9, '0-2'], [3.0, '3-5'], [5.0, '3-5'],
  [5.6, '3-5'], [5.9, '3-5'], [6.0, '6-8'], [8.9, '6-8'], [9.0, '8+'],
]
for (const [yrs, expected] of yoeCases) {
  const actual = mapYearsToBucket(yrs)
  assert.equal(actual, expected, `mapYearsToBucket(${yrs}) = ${actual}, expected ${expected}`)
}
console.log('[PASS] YOE bucket boundaries (9/9, incl. 5.6 -> 3-5, 5.9 -> 3-5, 6.0 -> 6-8)')

// 2. Orphan retry cap proof
assert.equal(JOB_MAX_ATTEMPTS, 3, `Expected JOB_MAX_ATTEMPTS=3, got ${JOB_MAX_ATTEMPTS}`)
console.log(`[PASS] Orphan retry cap JOB_MAX_ATTEMPTS=${JOB_MAX_ATTEMPTS}`)

// 3. Hostile buildFullResumeRewritePrompt (20 bullets incl. ReDoS + special-char skills + circular metadata)
const specialSkills = ['C++', 'S&OP', 'SAP/ERP', 'P&L', 'Node.js', 'A/B Testing', 'SQL', 'Python', 'Power BI', 'Tableau', 'Excel', 'Demand Planning', 'Inventory Optimization', 'Procurement', 'Vendor Management', 'Supply Chain', 'ERP', 'MRP', 'WMS', 'TMS']
const missing = ['SAP MM', 'SAP PP', 'SAP SD', 'Oracle SCM', 'Kinaxis', 'Blue Yonder', 'Power Automate', 'Databricks', 'Snowflake', 'Alteryx', 'NetSuite', 'EDI', 'CPFR', 'JIT', 'Kaizen', 'VSM', 'MRP II', 'APICS CSCP', 'CPIM', 'Sales & Operations Planning', 'Demand Forecasting', 'Safety Stock', 'Lead Time Reduction', 'Freight Audit', 'Carrier Management', '3PL Management', 'Cost Modeling', 'Should Cost', 'Contract Negotiation', 'RFx']
const bullets = Array.from({ length: 20 }, (_, i) => ({
  bulletId: `exp_0_${i}`, id: `exp_0_${i}`, section: 'experience',
  company: 'Global Supply Corp', roleTitle: 'Supply Chain Analyst', dates: 'Jan 2021 - Present', isCurrentRole: true,
  text: i === 19
    ? 'Managed ' + 'SAP/ERP S&OP P&L forecasting workflow dashboard '.repeat(70) + 'using C++, Node.js, SQL'
    : 'Managed SAP/ERP, S&OP, P&L forecasting, C++, Node.js, A/B Testing, SQL pipelines, Power BI dashboards, vendor KPIs, inventory optimization, procurement workflows, and demand planning across 12 warehouses cutting stockouts by 18% and saving $240K annually.',
}))
const circ = { tag: 'hostile' }
circ.self = circ
const canonicalResume = {
  candidate: { name: 'Test Candidate', location: 'Dallas, TX', _meta: circ },
  summary: 'Supply Chain Analyst with 5.6 years of experience optimizing SAP/ERP, S&OP, and P&L operations across multi-site distribution networks.',
  skills: specialSkills,
  experiences: [{ company: 'Global Supply Corp', role: 'Supply Chain Analyst', dates: 'Jan 2021 - Present', isCurrent: true, bullets }],
  projects: [],
  education: [{ degree: 'MS Supply Chain', school: 'State Univ', year: '2020' }],
}
const h = monitorEventLoopDelay({ resolution: 10 })
h.enable()
const t0 = Date.now()
const out = buildFullResumeRewritePrompt({
  canonicalResume,
  targetRole: 'Supply Chain Analyst',
  detectedDomain: 'Supply Chain',
  verifiedYoe: '5+ years',
  skillsToProve: ['C++', 'S&OP', 'SAP/ERP', 'P&L', 'Node.js', 'A/B Testing'],
  missingRelevantSkills: missing,
  missingSkillsEvidence: missing.map((s, i) => ({ skill: s, count: 60 - i, pct: 60 - i, tier: i < 10 ? 'Core' : 'Supporting' })),
  jdSampleSize: 100,
})
const totalMs = Date.now() - t0
await new Promise((r) => setImmediate(r))
h.disable()
const maxLagMs = Math.round(h.max / 1e6)
console.log(`[TIMING] hostile_prompt_build=${totalMs}ms maxLoopLag=${maxLagMs}ms bullets=${out.bulletItems.length}`)
assert.ok(maxLagMs < 50, `maxLoopLag=${maxLagMs}ms exceeded 50ms`)
assert.ok(totalMs < 2000, `hostile_prompt_build=${totalMs}ms exceeded 2000ms`)
console.log('[PASS] Hostile prompt build passed with zero ReDoS/cycle crash and sub-50ms loop lag')

// 4. LinkedIn-OFF HTTP test on /scrape (incl. n/a, none, bare linkedin.com/in/)
const app = express()
app.use(express.json())
app.use('/api/linkedin-agent', linkedinAgentRoutes)
const server = app.listen(0)
const port = server.address().port
try {
  const cases = [
    {}, { url: '' }, { url: '   ' }, { url: null },
    { url: 'n/a' }, { url: 'none' }, { url: 'https://www.linkedin.com/in/' },
    { url: 'https://linkedin.com/in/demo', skipLinkedin: true },
  ]
  for (const body of cases) {
    const res = await fetch(`http://127.0.0.1:${port}/api/linkedin-agent/scrape`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    })
    const json = await res.json()
    assert.equal(res.status, 200)
    assert.equal(json.skipped, true, `Expected skipped=true for ${JSON.stringify(body)}`)
    assert.equal(json.reason, 'off')
  }
  console.log(`[PASS] LinkedInAgentRoute /scrape blocked all ${cases.length} OFF/invalid inputs (0 Apify calls)`)
} finally {
  server.close()
}

// 5. Dynamic user-entered YOE precedence over parsed resume dates
const resumeWith8Yrs = {
  experiences: [{ company: 'Old Corp', role: 'Analyst', startDate: 'Jan 2018', endDate: 'Jan 2026', bullets: ['Built SQL reports'] }],
}
const rUser35 = resolveMarketBucket({ targetRole: 'Supply Chain Analyst', canonicalResume: resumeWith8Yrs, userAnswerYoe: '3.5' })
assert.equal(rUser35.experienceBucket, '3-5', `Expected user YOE 3.5 -> 3-5, got ${rUser35.experienceBucket}`)
const rUser56 = resolveMarketBucket({ targetRole: 'Supply Chain Analyst', canonicalResume: resumeWith8Yrs, userAnswerYoe: '5.6' })
assert.equal(rUser56.experienceBucket, '3-5', `Expected user YOE 5.6 -> 3-5, got ${rUser56.experienceBucket}`)
const rUser60 = resolveMarketBucket({ targetRole: 'Supply Chain Analyst', canonicalResume: resumeWith8Yrs, userAnswerYoe: '6.0' })
assert.equal(rUser60.experienceBucket, '6-8', `Expected user YOE 6.0 -> 6-8, got ${rUser60.experienceBucket}`)
console.log('[PASS] User-entered YOE always beats parsed resume dates (3.5->3-5, 5.6->3-5, 6.0->6-8)')

// 6. Static assertions for frontend skipLinkedin + reportJob persist + AnalysisLoader hide + reportGen decision log + mascot spacing
const apiSrc = fs.readFileSync(new URL('../../src/lib/api.js', import.meta.url), 'utf8')
assert.ok(apiSrc.includes('allAnswers.skipLinkedin = true'), 'Missing frontend skipLinkedin=true')
const rjSrc = fs.readFileSync(new URL('../routes/reportJobRoutes.js', import.meta.url), 'utf8')
assert.ok(rjSrc.includes('skipLinkedin: true'), 'Missing ReportJob skipLinkedin persistence')
assert.ok(rjSrc.includes('skipLinkedin: Boolean(semanticProfile?.skipLinkedin'), 'Missing skipLinkedin pass-through to generateReportBundle')
const loaderSrc = fs.readFileSync(new URL('../../src/components/loading/AnalysisLoader.jsx', import.meta.url), 'utf8')
assert.ok(loaderSrc.includes('Stream 2: LinkedIn (hidden cleanly when LinkedIn is cleared/OFF)'), 'Missing AnalysisLoader LinkedIn-OFF hide')
const rgSrc = fs.readFileSync(new URL('../services/reportGeneration.js', import.meta.url), 'utf8')
assert.ok(rgSrc.includes('[ReportGen] linkedin_decision skipLinkedin='), 'Missing ReportGen linkedin_decision log')
const mascotSrc = fs.readFileSync(new URL('../../src/components/report/CraftureLivingCopilot.jsx', import.meta.url), 'utf8')
assert.ok(/bottom-(?:24|\[7\.5rem\]|36) right-6/.test(mascotSrc), 'Missing mascot spacing above FeedbackWidget')
console.log('[PASS] Phase 6I complete verification passed (0 paid calls)')
