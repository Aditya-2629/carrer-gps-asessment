/** Round12 critic attack on 91% + localhost CORS prod flag + whole code/security/load/e2e/failure, LOCAL ONLY zero paid, NO push. */
import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import { acquirePaidLane, _resetPaidLanesForTest } from '../utils/paidLaneGuard.js'
import { safeHref } from '../../src/lib/safeHref.js'
let pass = 0, fail = 0
const t = async (n, f) => { try { await f(); pass++; console.log('PASS', n) } catch (e) { fail++; console.log('FAIL', n, e.message) } }
const root = path.resolve(import.meta.dirname, '../..')
const src = (p) => fs.readFileSync(path.join(root, p), 'utf8')

await t('Localhost CORS prod flag: default band, flag/dev par khula (functional replica + source)', () => {
  const s = src('backend/server.js')
  assert.ok(s.includes("process.env.ALLOW_LOCALHOST_CORS === '1'"))
  assert.ok(s.includes("['development', 'test'].includes(process.env.NODE_ENV) || process.env.ALLOW_LOCALHOST_CORS === '1'")) // Round22 fail-closed unset bhi band
  assert.ok(s.includes('localhostCorsAllowed() && /^http:'))
  assert.ok(!s.includes("  'http://localhost:5173',\n  'http://localhost:5174',\n  'http://localhost:4173',\n  ...frontendOrigins,"),
    'hardcoded localhost ab bhi unconditional hai')
  const allowed = (env, flag) => ['development', 'test'].includes(env) || flag === '1' // Round22
  assert.equal(allowed('production', undefined), false)
  assert.equal(allowed('production', '1'), true)
  assert.equal(allowed('development', undefined), true)
  assert.equal(allowed(undefined, undefined), false) // Round22: unset = band
})

await t('Cold-start 503 gate CORS ke baad (headers har response par)', () => {
  const s = src('backend/server.js')
  assert.ok(s.indexOf('app.use(cors({') < s.indexOf('// DB readiness gate'),
    'db gate ab bhi CORS se pehle hai')
  assert.ok(s.indexOf('// DB readiness gate') < s.indexOf("app.use(express.json"),
    'db gate parser ke baad chala gaya (503 slow hoga)')
})

await t('paidLaneGuard functional: concurrent + hourly + release + per-user alag', () => {
  _resetPaidLanesForTest()
  const a = acquirePaidLane('generation', 'u1', { maxPerHour: 5, maxConcurrent: 1 })
  assert.ok(a.allowed)
  const b = acquirePaidLane('generation', 'u1', { maxPerHour: 5, maxConcurrent: 1 })
  assert.ok(!b.allowed && b.reason === 'concurrent' && b.retryAfterSeconds > 0)
  assert.ok(acquirePaidLane('generation', 'u2', { maxPerHour: 5, maxConcurrent: 1 }).allowed, 'doosra user block hua')
  a.release(); a.release() // double release safe
  for (let i = 0; i < 4; i++) {
    const g = acquirePaidLane('generation', 'u1', { maxPerHour: 5, maxConcurrent: 1 })
    assert.ok(g.allowed, `hit ${i + 2} block hua`); g.release()
  }
  const over = acquirePaidLane('generation', 'u1', { maxPerHour: 5, maxConcurrent: 1 })
  assert.ok(!over.allowed && over.reason === 'hourly' && over.retryAfterSeconds > 0)
  _resetPaidLanesForTest()
})

await t('Direct generation/chat/evaluate guard + aiPaused wiring (source)', () => {
  const a = src('backend/controllers/assessmentController.js')
  assert.equal((a.match(/acquirePaidLane\('generation'/g) || []).length, 2, 'generate+stream dono par guard chahiye')
  assert.ok(a.includes('genGuard.release()'))
  const c = src('backend/controllers/chatController.js')
  assert.equal((c.match(/acquirePaidLane\('chat'/g) || []).length, 2, 'chat stream+message dono')
  assert.equal((c.match(/AI_PAUSED/g) || []).length, 2)
  assert.ok(src('backend/controllers/resumeAgentController.js').includes("acquirePaidLane('evaluate'"))
  assert.ok(src('backend/controllers/resumeAgentController.js').includes('AI_PAUSED'))
  assert.ok(src('backend/routes/linkedinAgentRoutes.js').includes("acquirePaidLane('evaluate'"))
  assert.ok(src('backend/routes/linkedinAgentRoutes.js').includes('AI_PAUSED'))
})

await t('ReportJob error egress generic candidate, admin asal (source)', () => {
  const r = src('backend/routes/reportJobRoutes.js')
  assert.ok(r.includes("job.error = 'Generation failed. Please try again.'"))
  assert.ok(r.includes("event.stage === 'job_failed' && !req.isAdmin"))
  assert.ok(!r.includes("message: job.error || 'Generation failed.' })"), 'purana leak ab bhi hai')
})

await t('Unbounded caches capped: scrape 200 + JEV 2000 (source + replica)', () => {
  assert.ok(src('backend/utils/apifyLinkedInScraper.js').includes('completedScrapeCache.size >= 200'))
  for (const f of ['backend/agents/linkedin/jevDiscrepancyClassifier.js',
                   'backend/agents/resume/market/jevDecisionClassifier.js']) {
    const s = src(f)
    assert.ok(s.includes('_setCapped'), f)
    assert.ok(s.includes('size >= 2000'), f)
    const direct = (s.match(/_CACHE\.set\(/g) || []).length
    assert.equal(direct, 1, `${f} mein capped helper ke bahar direct set: ${direct}`)
  }
  const m = new Map()
  const setCapped = (k, v) => { if (!m.has(k) && m.size >= 2000) m.delete(m.keys().next().value); m.set(k, v) }
  for (let i = 0; i < 5000; i++) setCapped('k' + i, i)
  assert.equal(m.size, 2000)
})

await t('Analytics verified binding + draft regex cap + frontend token (source)', () => {
  const a = src('backend/routes/analyticsRoutes.js')
  assert.ok(a.includes('verifiedSelf'))
  assert.ok(a.includes('if (verifiedSelf) updateFields.completed = true'))
  assert.ok(a.includes("slice(0, 254)"))
  assert.ok(!a.includes('updateFields.userId = payload.userId\n    }') || a.includes('verifiedSelf && mongoose'))
  assert.ok(src('src/lib/analytics.js').includes('crafture_session_token'))
})

await t('Teaser-config oracle band + frontend auth header (source)', () => {
  const a = src('backend/controllers/assessmentController.js')
  assert.ok(a.includes('const isSelf = vt.valid'))
  assert.ok(a.includes('(isSelf || isAdminReq)'))
  assert.ok(src('src/components/report/ReportDashboard.jsx').includes('teaser-config'))
  assert.ok(src('src/components/report/ReportDashboard.jsx').includes('crafture_session_token'))
})

await t('safeHref functional: javascript/data band, https/bare domain khula', () => {
  assert.equal(safeHref('javascript:alert(1)'), '#')
  assert.equal(safeHref('JaVaScRiPt:alert(1)'), '#')
  assert.equal(safeHref('data:text/html,<script>1</script>'), '#')
  assert.equal(safeHref('vbscript:x'), '#')
  assert.equal(safeHref('//evil.com/x'), '#')
  assert.equal(safeHref('https://www.linkedin.com/in/x'), 'https://www.linkedin.com/in/x')
  assert.equal(safeHref('www.linkedin.com/in/x'), 'https://www.linkedin.com/in/x')
  assert.equal(safeHref('linkedin.com/in/x'), 'https://linkedin.com/in/x')
  assert.equal(safeHref('mailto:a@b.com'), 'mailto:a@b.com')
  for (const f of ['ToolStack', 'DetailedDiagnosis', 'FinalNextAction', 'LinkedInDeepDiagnosis', 'ResumeDeepDiagnosis']) {
    assert.ok(src(`src/components/report/${f}.jsx`).includes('safeHref('), f)
  }
})

await t('Scrape attribution poison + object caps + scrapeWarning leak band (source)', () => {
  const l = src('backend/routes/linkedinAgentRoutes.js')
  assert.ok(l.includes('const userId = null'))
  assert.ok(!l.includes('const userId = req.body?.userId || null'))
  assert.ok(l.includes('JSON.stringify(o).length <= 500000'))
  assert.ok(!l.includes('scrapeWarning = `Apify LinkedIn profile scraping failed: ${scrapeErr.message}'))
  const a = src('backend/controllers/assessmentController.js')
  assert.ok(a.includes('JSON.stringify(prefetchResume).length > 200000'))
})

await t('Failure injection garbage: guard/safeHref throw 0%', () => {
  _resetPaidLanesForTest()
  for (const g of [null, undefined, 42, {}, [], 'x'.repeat(5000)]) {
    assert.doesNotThrow(() => acquirePaidLane(g, g, g && typeof g === 'object' ? g : {}).release())
    assert.doesNotThrow(() => safeHref(g))
    assert.equal(typeof safeHref(g), 'string')
  }
  _resetPaidLanesForTest()
})

console.log(`\nRound12: ${pass}/${pass + fail} = ${Math.round(pass / (pass + fail) * 100)}% (referent: round12 checks)`)
process.exit(fail ? 1 : 0)
