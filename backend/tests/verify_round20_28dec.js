// Round20 tod-phod: delete cascade + device-PII expiry + log PII. Zero paid.
import fs from 'node:fs'
const root = new URL('../../', import.meta.url).pathname
const read = (p) => fs.readFileSync(root + p, 'utf8')
let pass = 0, fail = 0
const check = (name, cond) => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name}`) }

// functional: device-PII expiry
const store = read('src/store/useAppStore.js')
const fnText = store.slice(store.indexOf('export const DEVICE_PII_TTL_MS'), store.indexOf('function touchSavedAt'))
const isExpired = new Function(fnText.replace(/export const/g, 'const').replace('export function', 'function') + '; return isDevicePiiExpired')()
const now = Date.now(), DAY = 24 * 60 * 60 * 1000
check('fresh device-PII not expired', isExpired(now - DAY, now) === false)
check('8-day device-PII expired', isExpired(now - 8 * DAY, now) === true)
check('garbage savedAt no expire/no throw', isExpired('x', now) === false && isExpired(null, now) === false && isExpired(undefined, now) === false)
check('expiry clears report+form+token keys', store.includes('clearDevicePii()') && store.includes("'crafture_session_token'") && store.includes('STORAGE_KEYS.FORM_DATA'))
check('legacy grace stamp (flow na toote)', store.includes('legacy grace stamp'))

// delete cascade wiring teeno raaston par
const lead = read('backend/controllers/adminLeadController.js')
const admin = read('backend/controllers/adminController.js')
const cascade = read('backend/utils/candidateDeletion.js')
check('deleteLead poora cascade', lead.includes('cascadeDeleteCandidateData([id], [user.resumeR2Key, ...(user.deliveryR2Keys || [])], [user.email])') && !lead.includes('await AgentRun.deleteMany({ userId: id })'))
check('deleteUser+bulk cascade', admin.includes('cascadeDeleteCandidateData([id], [deleted.resumeR2Key, ...(deleted.deliveryR2Keys || [])], [deleted.email])') && admin.includes('cascadeDeleteCandidateData(cleanUserIds, r2Keys, doomedEmails)'))
check('cascade PII docs delete', ['ReportJob.deleteMany', 'FindingFeedback.deleteMany', 'VisitorSession.deleteMany'].every((x) => cascade.includes(x)))
check('cascade coupon scrub + cost anonymize', cascade.includes('redeemedByEmail: null') && cascade.includes('LlmCallLog.updateMany'))
check('R2 delete function + wire', read('backend/services/r2StorageService.js').includes('export async function deleteFromR2') && cascade.includes('deleteFromR2(k)'))

// functional: R2 unconfigured garbage no-throw (zero paid, no network)
const { deleteFromR2 } = await import('../services/r2StorageService.js')
const r1 = await deleteFromR2(null), r2 = await deleteFromR2(123), r3 = await deleteFromR2('../../etc/passwd')
check('deleteFromR2 garbage/unconfigured safe', r1.deleted === false && r2.deleted === false && typeof r3.deleted === 'boolean')

// log PII
check('linkedin URL log gone', !read('backend/routes/linkedinAgentRoutes.js').includes('scrape for: ${cleanUrl}'))
check('resume filename log gone', !read('backend/controllers/assessmentController.js').includes('for ${req.file.originalname}'))
check('ghost bulk $in capped', read('backend/controllers/adminTelemetryController.js').includes('.slice(0, 1000)'))
console.log(`Round20: ${pass}/${pass + fail} = ${Math.round(pass / (pass + fail) * 100)}%`)
process.exit(fail ? 1 : 0)
