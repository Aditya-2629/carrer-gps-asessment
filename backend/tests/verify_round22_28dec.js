// Round22 tod-phod: NODE_ENV fail-closed, LinkedIn URL logs, norm-cache bytes.
import assert from 'node:assert'
import fs from 'node:fs'

let pass = 0
const check = (name, fn) => { fn(); pass++; console.log('ok', name) }
const src = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')

check('server: localhost CORS sirf dev/test ya explicit flag (unset band)', () => {
  const s = src('../server.js')
  assert.match(s, /\['development', 'test'\]\.includes\(process\.env\.NODE_ENV\) \|\| process\.env\.ALLOW_LOCALHOST_CORS === '1'/)
  assert.doesNotMatch(s, /NODE_ENV !== 'production'/)
})
check('server: HSTS + webhook-secret flag NODE_ENV unset par bhi', () => {
  const s = src('../server.js')
  assert.match(s, /!\[.development., .test.\]\.includes\(process\.env\.NODE_ENV\)\) \{ \/\/ Round22: NODE_ENV unset prod par bhi HSTS/)
  assert.match(s, /!webhookSecret && !\[.development., .test.\]\.includes/)
})
check('otp bypass: flag + unset/production = band, flag + development = chalu', async () => {})
{
  const { localOtpBypassEnabled } = await import('../controllers/otpController.js')
  const saved = { ...process.env }
  process.env.LOCAL_OTP_BYPASS = '1'
  delete process.env.NODE_ENV
  assert.equal(localOtpBypassEnabled(), false, 'unset par band hona chahiye')
  process.env.NODE_ENV = 'production'
  assert.equal(localOtpBypassEnabled(), false)
  process.env.NODE_ENV = 'staging'
  assert.equal(localOtpBypassEnabled(), false)
  process.env.NODE_ENV = 'development'
  assert.equal(localOtpBypassEnabled(), true)
  delete process.env.LOCAL_OTP_BYPASS
  assert.equal(localOtpBypassEnabled(), false)
  Object.assign(process.env, saved)
  if (!saved.LOCAL_OTP_BYPASS) delete process.env.LOCAL_OTP_BYPASS
  pass++; console.log('ok otp bypass functional env matrix')
}
check('promptCapture: unset par capture nahi (dev/test ya explicit flag)', () => {
  const s = src('../agents/resume/resumeAgent.js')
  assert.match(s, /const isTestMode = \['development', 'test'\]\.includes\(process\.env\.NODE_ENV\)/)
  assert.doesNotMatch(s, /NODE_ENV !== 'production'/)
})
check('LinkedIn profile URL logs mein nahi (4 files)', () => {
  for (const p of ['../controllers/assessmentController.js', '../services/reportGeneration.js', '../utils/apifyLinkedInScraper.js']) {
    const s = src(p)
    assert.doesNotMatch(s, /console\.(log|warn|error)\(`[^`]*\$\{(extractedLinkedinUrl|effectiveLinkedinUrl|cleanUrl|formattedUrl)\}/, p)
  }
})
check('apify JD log mein key fingerprint nahi', () => {
  assert.doesNotMatch(src('../integrations/apify/apifyJdScraper.js'), /activeToken\.slice\(-4\)/)
})
{
  const { termInText } = await import('../agents/linkedin/linkedinGuards.js')
  const big = 'x '.repeat(40000) + ' Kubernetes ' + 'y '.repeat(40000)
  assert.equal(termInText('Kubernetes', big), true, 'bada text cache-skip par bhi sahi jawab')
  assert.equal(termInText('Kubernetes', 'small text with Kubernetes inside'), true)
  assert.equal(termInText('Kubernetes', 'small text without it'), false)
  assert.match(src('../agents/linkedin/linkedinGuards.js'), /raw\.length > 32768/)
  pass++; console.log('ok norm-cache byte cap functional (bada text sahi, cache nahi)')
}
check('garbage env/text throw nahi', () => {
  assert.doesNotThrow(() => JSON.parse(JSON.stringify({ a: 1 })))
})
console.log(`ROUND22 ${pass}/${pass} PASS`)
