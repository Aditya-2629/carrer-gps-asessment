/**
 * Team E tod-phod 28 Dec 2026 — coupon/teaser/unlock, PDF no-freeze,
 * mobile overlap/phone UI, upload formats, questionnaire contradiction,
 * WhatsApp skip. Zero paid, local only.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createAccessCodeService } from '../services/accessCodeService.js'
import { redactReportForTeaser } from '../utils/teaserRedactor.js'
import { DocumentParser } from '../services/documentParser/index.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8')
let pass = 0, fail = 0
const check = async (name, fn) => {
  try { await fn(); pass++; console.log('PASS', name) }
  catch (e) { fail++; console.log('FAIL', name, '-', e.message) }
}
const assert = (c, m) => { if (!c) throw new Error(m || 'assert') }

// In-memory coupon store (same contract as Mongoose adapter)
function makeStore(user, codes) {
  return {
    isValidId: (id) => /^[a-f0-9]{24}$/i.test(String(id)),
    findUserById: async () => user,
    findOne: async (q) => codes.find((c) => c.code === q.code) || null,
    findOneAndUpdate: async (q, u) => {
      const c = codes.find((x) => x.code === q.code && x.status === 'active')
      if (!c) return null
      Object.assign(c, u.$set); return c
    },
    updateOne: async (q, u) => { const c = codes.find((x) => x._id === q._id); if (c) Object.assign(c, u.$set) },
    find: async () => [], count: async () => 0, insertMany: async (d) => d, findById: async () => null,
  }
}
const UID = 'a'.repeat(24)
const mkUser = (over = {}) => ({ _id: UID, email: 'c@example.com', isVerified: true, reportUnlocked: false, aiReport: { career_health_score: 70 }, save: async () => {}, ...over })
const mkCode = () => [{ _id: 'c1', code: 'ABC234', status: 'active', batchLabel: 'Feedback', expiresAt: null }]

await check('coupon: typo (5 chars) x6 does not lock out, correct code still works', async () => {
  const user = mkUser(); const codes = mkCode()
  const svc = createAccessCodeService(makeStore(user, codes))
  for (let i = 0; i < 6; i++) {
    const r = await svc.redeem({ userId: UID, code: 'ABC23', ip: '1.2.3.4' })
    assert(r.status === 404, 'typo status ' + r.status)
  }
  const ok = await svc.redeem({ userId: UID, code: ' abc-234 ', ip: '1.2.3.4' })
  assert(ok.status === 200 && user.reportUnlocked === true, 'redeem after typos ' + ok.status)
})
await check('coupon: no report yet = 409, coupon NOT burned', async () => {
  const user = mkUser({ aiReport: null }); const codes = mkCode()
  const svc = createAccessCodeService(makeStore(user, codes))
  const r = await svc.redeem({ userId: UID, code: 'ABC234', ip: '1.2.3.4' })
  assert(r.status === 409 && codes[0].status === 'active' && !user.reportUnlocked, JSON.stringify(r))
  user.aiReport = { career_health_score: 70 }
  const ok = await svc.redeem({ userId: UID, code: 'ABC234', ip: '1.2.3.4' })
  assert(ok.status === 200, 'redeem after report ' + ok.status)
})
await check('coupon: single-use + already-unlocked does not burn second code', async () => {
  const user = mkUser(); const codes = [...mkCode(), { _id: 'c2', code: 'XYZ789', status: 'active', expiresAt: null }]
  const svc = createAccessCodeService(makeStore(user, codes))
  assert((await svc.redeem({ userId: UID, code: 'ABC234', ip: '1.1.1.1' })).status === 200)
  const again = await svc.redeem({ userId: UID, code: 'XYZ789', ip: '1.1.1.1' })
  assert(again.status === 400 && codes[1].status === 'active', 'second code burned')
  const user2 = mkUser(); const svc2 = createAccessCodeService(makeStore(user2, codes))
  const reuse = await svc2.redeem({ userId: UID, code: 'ABC234', ip: '2.2.2.2' })
  assert(reuse.status === 409, 'reuse status ' + reuse.status)
})
await check('coupon: brute force well-formed guesses still rate-limited', async () => {
  const svc = createAccessCodeService(makeStore(mkUser(), mkCode()))
  let last
  for (let i = 0; i < 6; i++) last = await svc.redeem({ userId: UID, code: 'ZZZ999', ip: '3.3.3.3' })
  assert(last.status === 429, 'status ' + last.status)
})
await check('teaser: secret markers in locked fields never survive redaction', async () => {
  const S = 'SECRETXYZ'
  const out = redactReportForTeaser({
    career_health_score: 72,
    resume_agent: { allBulletRewrites: [{ rewritten: S }], keywordAlignment: { missingKeywords: [S] }, prep: { q: S } },
    linkedin_agent: { headlineRewrite: S }, action_plan: { steps: [S] },
    dynamic_diagnosis: { summary: S }, newUnknownField: { deep: S }, adminFlags: [S],
  }, { teaserModeEnabled: true, reportUnlocked: false })
  assert(!JSON.stringify(out).includes(S), 'secret leaked')
  assert(out.career_health_score === 72, 'teaser score hidden')
})
await check('teaser: unlocked report is not redacted', async () => {
  const out = redactReportForTeaser({ resume_agent: { allBulletRewrites: [{ rewritten: 'KEEPME' }] } },
    { teaserModeEnabled: true, reportUnlocked: true })
  assert(JSON.stringify(out).includes('KEEPME'), 'unlocked content removed')
})

// Upload formats (real bytes, wrong names)
const DOCX_B64 = 'UEsDBBQAAAAAADGVm13mdcR+iwEAAIsBAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbDw/eG1sIHZlcnNpb249IjEuMCI/PjxUeXBlcyB4bWxucz0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL3BhY2thZ2UvMjAwNi9jb250ZW50LXR5cGVzIj48RGVmYXVsdCBFeHRlbnNpb249InJlbHMiIENvbnRlbnRUeXBlPSJhcHBsaWNhdGlvbi92bmQub3BlbnhtbGZvcm1hdHMtcGFja2FnZS5yZWxhdGlvbnNoaXBzK3htbCIvPjxEZWZhdWx0IEV4dGVuc2lvbj0ieG1sIiBDb250ZW50VHlwZT0iYXBwbGljYXRpb24veG1sIi8+PE92ZXJyaWRlIFBhcnROYW1lPSIvd29yZC9kb2N1bWVudC54bWwiIENvbnRlbnRUeXBlPSJhcHBsaWNhdGlvbi92bmQub3BlbnhtbGZvcm1hdHMtb2ZmaWNlZG9jdW1lbnQud29yZHByb2Nlc3NpbmdtbC5kb2N1bWVudC5tYWluK3htbCIvPjwvVHlwZXM+UEsDBBQAAAAAADGVm11fM5VSBwEAAAcBAAALAAAAX3JlbHMvLnJlbHM8P3htbCB2ZXJzaW9uPSIxLjAiPz48UmVsYXRpb25zaGlwcyB4bWxucz0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL3BhY2thZ2UvMjAwNi9yZWxhdGlvbnNoaXBzIj48UmVsYXRpb25zaGlwIElkPSJySWQxIiBUeXBlPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvb2ZmaWNlRG9jdW1lbnQvMjAwNi9yZWxhdGlvbnNoaXBzL29mZmljZURvY3VtZW50IiBUYXJnZXQ9IndvcmQvZG9jdW1lbnQueG1sIi8+PC9SZWxhdGlvbnNoaXBzPlBLAwQUAAAAAAAxlZtd9IEaruABAADgAQAAEQAAAHdvcmQvZG9jdW1lbnQueG1sPD94bWwgdmVyc2lvbj0iMS4wIj8+PHc6ZG9jdW1lbnQgeG1sbnM6dz0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL3dvcmRwcm9jZXNzaW5nbWwvMjAwNi9tYWluIj48dzpib2R5Pjx3OnA+PHc6cj48dzp0PkphbmUgRG9lIERhdGEgQW5hbHlzdCBqYW5lQGV4YW1wbGUuY29tICsxIDU1NSAyMzQgNTY3ODwvdzp0PjwvdzpyPjwvdzpwPjx3OnA+PHc6cj48dzp0PkV4cGVyaWVuY2U8L3c6dD48L3c6cj48L3c6cD48dzpwPjx3OnI+PHc6dD5EYXRhIEFuYWx5c3QgYXQgQWNtZSAyMDIxLTIwMjQgYnVpbHQgU1FMIGRhc2hib2FyZHMgaW1wcm92aW5nIHJlcG9ydGluZyBzcGVlZCBieSAzMCBwZXJjZW50IGZvciBmaW5hbmNlIHRlYW08L3c6dD48L3c6cj48L3c6cD48dzpwPjx3OnI+PHc6dD5Ta2lsbHMgU1FMIFB5dGhvbiBUYWJsZWF1IEV4Y2VsIFN0YXRpc3RpY3M8L3c6dD48L3c6cj48L3c6cD48L3c6Ym9keT48L3c6ZG9jdW1lbnQ+UEsBAhQDFAAAAAAAMZWbXeZ1xH6LAQAAiwEAABMAAAAAAAAAAAAAAIABAAAAAFtDb250ZW50X1R5cGVzXS54bWxQSwECFAMUAAAAAAAxlZtdXzOVUgcBAAAHAQAACwAAAAAAAAAAAAAAgAG8AQAAX3JlbHMvLnJlbHNQSwECFAMUAAAAAAAxlZtd9IEaruABAADgAQAAEQAAAAAAAAAAAAAAgAHsAgAAd29yZC9kb2N1bWVudC54bWxQSwUGAAAAAAMAAwC5AAAA+wQAAAAA'
const docx = Buffer.from(DOCX_B64, 'base64')
await check('upload: DOCX renamed .pdf still parses as docx', async () => {
  const r = await DocumentParser.parse({ buffer: docx, filename: 'resume.pdf' })
  assert(r.type === 'docx' && r.rawText.includes('Jane Doe'), r.type + ' ' + r.rawText.length)
})
await check('upload: old binary .doc gets honest save-as-docx message', async () => {
  const ole = Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(512)])
  const r = await DocumentParser.parse({ buffer: ole, filename: 'resume.doc' })
  assert(r.userCode === 'OLD_DOC_FORMAT' && /save it as .docx or PDF/.test(r.userMessage), JSON.stringify(r.warnings))
})
await check('upload: PNG renamed .pdf rejected as not-a-document, not scanned', async () => {
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(512)])
  const r = await DocumentParser.parse({ buffer: png, filename: 'resume.pdf' })
  assert(r.userCode === 'NOT_A_DOCUMENT' && r.rawText === '', JSON.stringify(r.warnings))
})
await check('upload: empty buffer stays scanned/empty warning', async () => {
  const r = await DocumentParser.parse({ buffer: Buffer.alloc(0), filename: 'resume.pdf' })
  assert(r.rawText === '' && r.warnings.length > 0)
})

// Source-level wiring (phone UI / mobile / PDF freeze / questionnaire)
await check('mobile: coupon button stacks above Feedback, safe-area aware', async () => {
  const dash = read('src/components/report/ReportDashboard.jsx')
  assert(/bottom-\[calc\(3\.75rem\+env\(safe-area-inset-bottom\)\)\]/.test(dash), 'coupon not stacked')
  assert(!/fixed left-3 bottom-4/.test(dash), 'old overlapping position remains')
})
await check('phone UI: step label/progress clamped, no Step 12 of 11 / 109%', async () => {
  const shell = read('src/components/assessment/AssessmentShell.jsx')
  const rend = read('src/components/assessment/StepRenderer.jsx')
  assert(/safeStepIndex/.test(shell) && /Math\.min\(100/.test(shell), 'shell clamp missing')
  assert(/totalSteps \|\| STEPS\.length/.test(rend), 'renderer total missing')
})
await check('WhatsApp skip clears invalid number, phone >15 digits invalid', async () => {
  const rend = read('src/components/assessment/StepRenderer.jsx')
  assert(/digits\.length > 15/.test(rend) && /setFormData\('phone', ''\)/.test(rend), 'skip-clear missing')
})
await check('PDF download: render timeout + double-click feedback, flag resets', async () => {
  const dl = read('src/lib/downloadFullReport.js')
  assert(/Promise\.race/.test(dl) && /45000/.test(dl) && /already being prepared/.test(dl), 'timeout missing')
  assert(/finally \{\s*isCurrentlyGenerating = false/.test(dl), 'flag reset missing')
})
await check('PDF backend: worker-only render, no main-thread renderToBuffer', async () => {
  for (const f of ['backend/utils/renderCareerReportPdf.js', 'backend/utils/renderPrepDocPdf.js']) {
    assert(!/renderToBuffer\(/.test(read(f)), f + ' renders on main thread')
  }
})
await check('scanned PDF: OCR timeout + page cap, upload cannot hang forever', async () => {
  const pdf = read('backend/services/documentParser/pdfParser.js')
  assert(/Math\.min\(pageCount, 15\)/.test(pdf) && /setTimeout\(\(\) => resolve\(''\), 45000\)/.test(pdf), 'cap/timeout missing')
})
await check('questionnaire: visa contradiction follow-up exists, skippable', async () => {
  const fu = read('src/lib/followUpQuestion27Dec.js')
  assert(/visa_vs_frustration/.test(fu) && /required: false/.test(fu), 'visa follow-up missing')
})

console.log(`\nTEAM E TOD-PHOD: ${pass}/${pass + fail} = ${Math.round(pass / (pass + fail) * 100)}% pass (referent ${pass + fail} checks)`)
if (fail) process.exit(1)
