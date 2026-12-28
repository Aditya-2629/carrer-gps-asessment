// Round19 tod-phod: PII/analytics + load. Zero paid.
import fs from 'node:fs'
const root = new URL('../../', import.meta.url).pathname
const read = (p) => fs.readFileSync(root + p, 'utf8')
let pass = 0, fail = 0
const check = (name, cond) => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name}`) }
// functional sanitize extract
const ph = read('src/lib/posthog.js')
const fnText = ph.slice(ph.indexOf('const PII_PROP_KEYS'), ph.indexOf('let posthog'))
const sanitize = new Function(fnText.replace('export function', 'function') + '; return sanitizePosthogEvent')()
const ev = sanitize({ properties: { email: 'a@b.com', userId: 'x', candidateName: 'N', source: 's', note: 'mail a@b.com', $current_url: 'https://x/report/abc123?e=a@b.com', $session_entry_url: 'https://x/report/abc123', $set: { phone: '123', targetRole: 'DA' } } })
check('sanitize strips PII keys+email values', !('email' in ev.properties) && !('userId' in ev.properties) && !('candidateName' in ev.properties) && !('note' in ev.properties) && ev.properties.source === 's')
check('sanitize strips report-id urls + $set phone', ev.properties.$current_url === 'https://x/report/:id' && ev.properties.$session_entry_url === 'https://x/report/:id' && !('phone' in ev.properties.$set) && ev.properties.$set.targetRole === 'DA')
check('garbage event no throw', (() => { try { sanitize(null); sanitize({}); sanitize({ properties: 'x' }); return true } catch { return false } })())
const dash = read('src/components/report/ReportDashboard.jsx'), otp = read('src/components/gate/OTPStep.jsx')
check('direct callers PII gone', !dash.includes("call_booking_clicked', { email") && !dash.includes('candidateName })') && !otp.includes('userId: data.userId, email'))
check('bucket select bounded', read('backend/controllers/adminDynamicController.js').includes("JobMarketBucket.find({}).select('status jobCount')"))
const tel = read('backend/controllers/adminTelemetryController.js')
check('telemetry aggregate+cursor', tel.includes('missingResume: { $sum:') && tel.includes('.lean().cursor()') && !tel.includes('totalUsersAudited: allUsers.length'))
check('KB limit+generic error', read('backend/controllers/knowledgeBaseController.js').includes('.limit(200).lean()') && !read('backend/controllers/knowledgeBaseController.js').includes('error.message ||'))
check('resume expiry 24h', read('src/lib/resumeStorage.js').includes('MAX_AGE_MS') && read('src/lib/resumeStorage.js').includes('savedAt: Date.now()'))
check('email log masked', !read('backend/utils/adminEmails.js').includes('for user ${userEmail}') && !read('backend/utils/adminEmails.js').includes('for ${userEmail}'))
check('csv formula-safe khada', read('backend/controllers/adminController.js').includes('csvCell'))
console.log(`Round19: ${pass}/${pass + fail} = ${Math.round(pass / (pass + fail) * 100)}%`)
process.exit(fail ? 1 : 0)
