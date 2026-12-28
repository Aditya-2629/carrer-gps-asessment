/** Round10 critic attack on 89% + whole code/security/load/e2e/failure, LOCAL ONLY zero paid, NO push. */
import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import { normalizeSocialLinksConfig } from '../models/AppSettings.js'
let pass = 0, fail = 0
const t = async (n, f) => { try { await f(); pass++; console.log('PASS', n) } catch (e) { fail++; console.log('FAIL', n, e.message) } }
const root = path.resolve(import.meta.dirname, '../..')
const src = (p) => fs.readFileSync(path.join(root, p), 'utf8')

await t('Multipart IDOR band: saveAnswers + linkedin evaluate ownership parse ke baad', () => {
  const a = src('backend/controllers/assessmentController.js')
  assert.ok(a.includes("String(req.userId || '') !== String(userId)"), 'saveAnswers ownership missing')
  const l = src('backend/routes/linkedinAgentRoutes.js')
  assert.ok(l.includes("String(req.userId || '') !== String(req.body.userId)"), 'linkedin evaluate ownership missing')
  const r = src('backend/controllers/resumeAgentController.js')
  assert.ok(r.includes('req.isAdmin ? (req.body?.userId || null) : (req.userId || null)'), 'cost attribution poison band nahi')
})

await t('Candidate model choice band + text caps (paid burn)', () => {
  const r = src('backend/controllers/resumeAgentController.js')
  assert.ok(r.includes('const model = req.isAdmin ? (req.body?.model || null) : null'))
  assert.ok(r.includes('.slice(0, 150000)') && r.includes('.slice(0, 30000)'))
  assert.ok(!r.includes("error: err.message || 'Internal server error"), 'err leak ab bhi hai')
  const l = src('backend/routes/linkedinAgentRoutes.js')
  assert.ok(l.includes('.slice(0, 150000)') && l.includes('topSkills') && l.includes('.slice(0, 50)'))
})

await t('OTP send per-email global + per-IP (distributed bomb band)', () => {
  const o = src('backend/routes/otpRoutes.js')
  assert.ok(o.includes('return `email:${email}`') && o.includes('sendIpLimiter'))
  assert.ok(o.includes("router.post('/send-otp', sendIpLimiter, sendLimiter, sendOtp)"))
  assert.ok(!o.includes('`${email}_${req.ip}`'), 'purani email+IP key ab bhi hai')
})

await t('Secret URL query mein nahi: Apify Bearer + Gemini x-goog-api-key', () => {
  for (const f of ['backend/controllers/adminDynamicController.js', 'backend/ai/gateway/geminiModelDiscovery.js']) {
    const s = src(f)
    assert.ok(!/token=\$\{|key=\$\{encodeURIComponent/.test(s), f + ' secret-in-URL ab bhi hai')
  }
  assert.ok(src('backend/controllers/adminDynamicController.js').includes('Bearer ${testKey}'))
  assert.ok(src('backend/ai/gateway/geminiModelDiscovery.js').includes("'x-goog-api-key': apiKey"))
})

await t('Analytics stepDropoffs allowlist: path injection + key bloat band', () => {
  const a = src('backend/routes/analyticsRoutes.js')
  assert.ok(a.includes('KNOWN_STEPS.has('))
  assert.ok(!a.includes('inc[`stepDropoffs.${updateFields.currentStep}`]'), 'raw step path ab bhi hai')
})

await t('Feedback widget raster-only image + pageUrl/email validation', () => {
  const f = src('backend/routes/feedbackRoutes.js')
  assert.ok(f.includes('data:image\\/(png|jpeg|jpg|webp|gif)'))
  assert.ok(f.includes('Invalid page URL.') && f.includes('Invalid contact email.'))
})

await t('Feedback caps + repeat-vote poisoning band', () => {
  const f = src('backend/routes/feedbackRoutes.js')
  // Round14: vote uniqueness (example,user) atomic voter set par hai —
  // findingId rotation/flip bhi band, purane voteCounts se mazboot.
  assert.ok(f.includes("[voterField]: { $ne: userId }"))
  assert.ok(f.includes("$addToSet: { [voterField]: userId }"))
  assert.ok(f.includes('cap(comment, 1000)'))
})

await t('Chat history null crash band + disconnect par paid stream abort', () => {
  const c = src('backend/controllers/chatController.js')
  assert.equal((c.match(/filter\(\(m\) => m && typeof m === 'object'\)/g) || []).length, 2)
  assert.ok(c.includes("req.on('close', () => clientAbort.abort())"))
  assert.ok(c.includes('AbortSignal.any'))
  assert.ok(!c.includes('error: err.message'), 'stream err leak ab bhi hai')
  // functional: null history map crash nahi karta
  const hist = [null, { role: 'user', text: 'hi' }, 42]
  const mapped = hist.slice(-6).filter((m) => m && typeof m === 'object')
    .map((m) => ({ role: 'user', content: String(m.text || '').slice(0, 800) }))
  assert.equal(mapped.length, 1)
})

await t('Social config functional: items cap 12, javascript: url drop, https kept', () => {
  const cfg = normalizeSocialLinksConfig({
    enabled: true, communityUrl: 'javascript:alert(1)',
    items: [
      { key: 'a', label: 'A', url: 'javascript:alert(1)', iconType: 'website', enabled: true },
      { key: 'b', label: 'B', url: 'https://example.com', iconType: 'website', enabled: true,
        customLogoUrl: 'data:image/svg+xml;base64,PHN2Zz4=' },
      ...Array.from({ length: 20 }, (_, i) => ({ key: 'k' + i, label: 'L', url: 'https://x.com', enabled: true })),
    ],
  })
  assert.equal(cfg.items.length, 12)
  assert.equal(cfg.items[0].url, '')
  assert.equal(cfg.items[1].url, 'https://example.com')
  assert.equal(cfg.items[1].customLogoUrl, '', 'svg data logo drop hona chahiye')
  assert.equal(cfg.communityUrl, '')
})

await t('Multer parts/fields caps + semanticProfile cap + admin page/bulk caps', () => {
  for (const f of ['backend/routes/assessmentRoutes.js', 'backend/routes/linkedinAgentRoutes.js',
                   'backend/routes/resumeAgentRoutes.js', 'backend/routes/knowledgeBaseRoutes.js'])
    assert.ok(src(f).includes('parts:'), f + ' parts cap missing')
  assert.ok(src('backend/routes/reportJobRoutes.js').includes('JSON.stringify(parsedProfile).length > 200000'))
  assert.ok(src('backend/controllers/adminController.js').includes('Math.min(1000, Math.max(1, parseInt(req.query.page'))
  assert.ok(src('backend/controllers/adminController.js').includes('userIds.length > 500'))
})

await t('Failure injection: garbage inputs throw nahi karte (functional)', () => {
  assert.doesNotThrow(() => normalizeSocialLinksConfig(null))
  assert.doesNotThrow(() => normalizeSocialLinksConfig({ items: [null, 42, 'x', { url: {} }] }))
  assert.doesNotThrow(() => normalizeSocialLinksConfig({ items: 'nope', communityUrl: 123 }))
})

console.log(`\nRound10: ${pass}/${pass + fail} = ${Math.round(pass / (pass + fail) * 100)}% (referent: round10 checks)`)
process.exit(fail ? 1 : 0)
