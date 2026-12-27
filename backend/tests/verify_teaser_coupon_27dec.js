/**
 * Teaser + coupon tod-phod (27 Dec 2026) — zero paid API, zero DB.
 * Run: node backend/tests/verify_teaser_coupon_27dec.js
 * Covers: 50% teaser redaction sentinel leak, teaser PDF text-extract leak,
 * coupon single-use / own-report-only / wrong / reuse / other-candidate /
 * brute-force rate limit / concurrent redeem / rollback, route wiring audit
 * (OTP, SSE stream, DOCX admin-only, frontend coupon UI auto-unlock).
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { redactReportForTeaser } from '../utils/teaserRedactor.js'
import { createAccessCodeService } from '../services/accessCodeService.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')
let pass = 0, fail = 0
const failures = []
function check(name, fn) {
  return Promise.resolve().then(fn).then(
    () => { pass++; console.log(`  PASS ${name}`) },
    (e) => { fail++; failures.push(`${name}: ${e.message}`); console.log(`  FAIL ${name} — ${e.message}`) },
  )
}
const assert = (cond, msg) => { if (!cond) throw new Error(msg) }
const flat = (v) => JSON.stringify(v ?? '')

// ── Sentinel report: VISIBLE = teaser half, LOCKED = paid half ──────────────
const L = (n) => `ZXQLOCKED${n}SECRET`
const V = (n) => `ZXQVISIBLE${n}TEASER`
function sentinelReport() {
  const bullets = [0, 1, 2, 3, 4, 5].map((i) => ({
    id: `exp_0_b${i + 1}`, bulletId: `exp_0_b${i + 1}`,
    original: `Original bullet ${i} did routine work at Acme`,
    originalText: `Original bullet ${i} did routine work at Acme`,
    rewritten: i < 3 ? `${V('BULLET' + i)} improved reporting speed by 30%` : `${L('BULLET' + i)} improved reporting speed by 30%`,
    rewrittenText: i < 3 ? `${V('BULLET' + i)} improved reporting speed by 30%` : `${L('BULLET' + i)} improved reporting speed by 30%`,
    status: 'fix', severity: 'high',
  }))
  const missing = ['AlphaSkill', 'BetaSkill', 'GammaSkill', 'DeltaSkill', 'EpsilonSkill', 'ZetaSkill']
  return {
    candidateName: 'Test Candidate', targetRole: 'Data Analyst', career_health_score: 62,
    resume_agent: {
      bulletAudit: bullets,
      summaryOptimization: { rewrittenSummary: `${L('SUMMARY')} data analyst with proven impact`, summaryRewriteLocked: false },
      keywordAlignment: {
        matchedInExperience: ['SQL', 'Excel'],
        missingFromResume: missing,
        missingKeywords: missing,
        skillsOnlyUnverified: ['ThetaSkill', 'IotaSkill', 'KappaSkill', 'LambdaSkill'],
      },
      missingTargetKeywords: missing,
      interviewLedger: [{ bulletId: 'exp_0_b3', exactBullet: L('LEDGER'), interviewerQuestion: L('PREPQ'), defense: L('DEFEND') }],
      prepGuide: { defendNotes: L('PREPGUIDE'), talkingPoints: [L('TALK')] },
    },
    linkedin_agent: {
      optimizedHeadlines: [`${V('HEAD1')} Data Analyst | Open to Work`, `${L('HEAD2')} Data Analyst`, `${L('HEAD3')} Data Analyst`],
      aboutRewrite: { fullText: `${'Visible about opening sentence. '.repeat(4)} ${L('ABOUTTAIL')} rest of about` },
      optimizations: { headline: L('LIOPT'), about: L('LIABOUT') },
    },
    top_actions: [
      { title: V('ACTION0'), description: 'first action' },
      { title: V('ACTION1'), description: 'second action' },
      { title: L('ACTION2'), description: 'third action' },
    ],
    milestonePathway: [
      { week: 'Phase 1', title: V('ROAD0'), tasks: ['week one task'] },
      { week: 'Phase 2', title: L('ROAD1'), tasks: [L('ROADTASK')] },
      { week: 'Phase 3', title: L('ROAD2'), tasks: ['later task'] },
    ],
    sevenDayQuickPlan: [{ day: 1, task: L('SEVENDAY') }],
    dynamic_action_plan: { priorityActions: [{ title: L('DYNPLAN') }], sevenDayQuickPlan: [{ task: L('DYNSEVEN') }] },
    wovenResume: { summary: L('WOVEN'), bullets: [L('WOVENBULLET')] },
    canonicalResume: { summary: 'Original summary', skills: ['SQL'] },
    resume_json: { candidate: { name: 'Test Candidate' }, skills: ['SQL', 'Excel'] },
  }
}
const LOCKED_TOKENS = ['BULLET3', 'BULLET4', 'BULLET5', 'SUMMARY', 'LEDGER', 'PREPQ', 'DEFEND',
  'PREPGUIDE', 'TALK', 'HEAD2', 'HEAD3', 'ABOUTTAIL', 'LIOPT', 'LIABOUT', 'ACTION2', 'ROAD1', 'ROAD2',
  'ROADTASK', 'SEVENDAY', 'DYNPLAN', 'DYNSEVEN', 'WOVEN', 'WOVENBULLET'].map(L)
const LOCKED_SKILLS = ['DeltaSkill', 'EpsilonSkill', 'ZetaSkill'] // tail half of 6 missing

// ── Coupon in-memory atomic store (Mongo findOneAndUpdate semantics) ────────
function makeStore() {
  const codes = new Map(), users = new Map()
  let seq = 0
  const match = (doc, q) => Object.entries(q).every(([k, v]) => {
    if (k === '$or') return v.some((sub) => match(doc, sub))
    if (v && typeof v === 'object' && !(v instanceof Date)) {
      if ('$gt' in v) return doc[k] && new Date(doc[k]) > v.$gt
      if ('$in' in v) return v.$in.includes(doc[k])
      return false
    }
    return String(doc[k] ?? '') === String(v ?? '')
  })
  return {
    codes, users,
    addCode(code, extra = {}) { const d = { _id: `c${++seq}`, code, status: 'active', batchLabel: 'Feedback', expiresAt: null, createdAt: new Date(), ...extra }; codes.set(code, d); return d },
    addUser(id, extra = {}) {
      const u = { _id: id, email: `${id}@example.com`, isVerified: true, reportUnlocked: false,
        aiReport: { candidateName: id, secret: `REPORT-OF-${id}` }, save: async () => {}, markModified: () => {}, ...extra }
      users.set(id, u); return u
    },
    find: async (q) => [...codes.values()].filter((d) => match(d, q)),
    count: async (q) => [...codes.values()].filter((d) => match(d, q)).length,
    insertMany: async (docs) => docs.map((d) => ({ _id: `c${++seq}`, createdAt: new Date(), ...d })),
    // Atomic: check+set with NO await in between (Mongo single-doc atomicity)
    findOneAndUpdate: async (q, { $set }) => {
      const doc = [...codes.values()].find((d) => match(d, q))
      if (!doc) return null
      Object.assign(doc, $set); return { ...doc }
    },
    findOne: async (q) => [...codes.values()].find((d) => match(d, q)) || null,
    findById: async (id) => [...codes.values()].find((d) => d._id === id) || null,
    updateOne: async (q, { $set }) => { const d = [...codes.values()].find((x) => match(x, q)); if (d) Object.assign(d, $set); return {} },
    findUserById: async (id) => users.get(id) || null,
    isValidId: (id) => typeof id === 'string' && id.length >= 12,
  }
}
const UID = (n) => `user${n}`.padEnd(24, '0')

async function main() {
  console.log('== Teaser redactor sentinel ==')
  const report = sentinelReport()
  const teaser = redactReportForTeaser(report, { teaserModeEnabled: true, reportUnlocked: false })
  const teaserFlat = flat(teaser)

  await check('teaser: locked sentinel leak 0%', () => {
    const leaked = LOCKED_TOKENS.filter((t) => teaserFlat.includes(t))
    assert(leaked.length === 0, `leaked: ${leaked.join(',')}`)
  })
  await check('teaser: missing-keyword tail half locked, first half visible (50%)', () => {
    for (const s of LOCKED_SKILLS) assert(!teaserFlat.includes(s), `tail skill leaked: ${s}`)
    assert(teaserFlat.includes('AlphaSkill'), 'visible half missing — teaser too aggressive')
  })
  await check('teaser: visible half retained (bullets 1-3 = 40% hurting, headline 1, actions 1-2, roadmap phase 1)', () => {
    for (const t of ['BULLET0', 'BULLET1', 'HEAD1', 'ACTION0', 'ACTION1', 'ROAD0'].map(V))
      assert(teaserFlat.includes(t), `visible token stripped: ${t}`)
  })
  await check('teaser: __teaserRedacted flag set + original object not mutated', () => {
    assert(teaser.__teaserRedacted === true, 'flag missing')
    assert(flat(report).includes(L('BULLET5')), 'input mutated!')
  })
  await check('unlocked: full report passes through 100%', () => {
    const full = redactReportForTeaser(sentinelReport(), { teaserModeEnabled: true, reportUnlocked: true })
    for (const t of LOCKED_TOKENS) assert(flat(full).includes(t), `unlocked missing ${t}`)
  })
  await check('teaser OFF: full report passes through', () => {
    const full = redactReportForTeaser(sentinelReport(), { teaserModeEnabled: false, reportUnlocked: false })
    assert(flat(full).includes(L('SUMMARY')), 'teaser-off stripped content')
  })
  await check('redactor default (no options) is fail-closed', () => {
    const d = redactReportForTeaser(sentinelReport())
    assert(!flat(d).includes(L('SUMMARY')), 'default leaked')
  })
  await check('tod-phod shapes: nested/renamed locked fields do not leak', () => {
    const evil = sentinelReport()
    evil.resume_agent.dashboard = { bulletAudit: evil.resume_agent.bulletAudit, keywordAlignment: evil.resume_agent.keywordAlignment }
    evil.extra = { deep: { deeper: { rewritten_bullets: [{ rewritten: L('NESTED') }], missing_keywords: ['AlphaSkill', 'BetaSkill', 'GammaSkill', 'DeltaSkill', 'EpsilonSkill', 'ZetaSkill'] } } }
    evil.prepDoc = { content: L('PREPDOC') }
    const out = flat(redactReportForTeaser(evil, { teaserModeEnabled: true, reportUnlocked: false }))
    assert(!out.includes(L('NESTED')), 'nested rewritten leaked')
    assert(!out.includes(L('PREPDOC')), 'prepDoc leaked')
    assert(!out.includes('ZetaSkill'), 'nested missing tail leaked')
  })

  console.log('== Coupon redeem tod-phod ==')
  await check('coupon: valid code unlocks OWN report + returns full own report only', async () => {
    const s = makeStore(); const svc = createAccessCodeService(s)
    s.addCode('ABC234'); s.addUser(UID(1)); s.addUser(UID(2))
    const r = await svc.redeem({ userId: UID(1), code: 'abc-234', ip: '1.1.1.1' })
    assert(r.status === 200 && r.body.reportUnlocked === true, `status ${r.status}`)
    assert(r.body.report.secret === `REPORT-OF-${UID(1)}`, 'wrong report returned')
    assert(s.users.get(UID(1)).reportUnlocked === true, 'own not unlocked')
    assert(s.users.get(UID(2)).reportUnlocked === false, 'OTHER candidate unlocked!')
  })
  await check('coupon: single-use — doosra candidate same code use nahi kar sakta (409)', async () => {
    const s = makeStore(); const svc = createAccessCodeService(s)
    s.addCode('ABC234'); s.addUser(UID(1)); s.addUser(UID(2))
    await svc.redeem({ userId: UID(1), code: 'ABC234', ip: '1.1.1.1' })
    const r2 = await svc.redeem({ userId: UID(2), code: 'ABC234', ip: '2.2.2.2' })
    assert(r2.status === 409, `expected 409 got ${r2.status}`)
    assert(s.users.get(UID(2)).reportUnlocked === false, 'second candidate unlocked by reuse')
  })
  await check('coupon: dobara use (same candidate, already unlocked) code burn nahi karta', async () => {
    const s = makeStore(); const svc = createAccessCodeService(s)
    s.addCode('ABC234'); s.addCode('XYZ789'); s.addUser(UID(1))
    await svc.redeem({ userId: UID(1), code: 'ABC234', ip: '1.1.1.1' })
    const r = await svc.redeem({ userId: UID(1), code: 'XYZ789', ip: '1.1.1.1' })
    assert(r.status === 400, `expected 400 got ${r.status}`)
    assert(s.codes.get('XYZ789').status === 'active', 'fresh code burned on already-unlocked')
  })
  await check('coupon: galat coupon 404, report locked rehta hai', async () => {
    const s = makeStore(); const svc = createAccessCodeService(s)
    s.addCode('ABC234'); s.addUser(UID(1))
    const r = await svc.redeem({ userId: UID(1), code: 'ZZZ999', ip: '1.1.1.1' })
    assert(r.status === 404 && s.users.get(UID(1)).reportUnlocked === false, `status ${r.status}`)
  })
  await check('coupon: expired + revoked code 410', async () => {
    const s = makeStore(); const svc = createAccessCodeService(s)
    s.addCode('EXP234', { expiresAt: new Date(Date.now() - 1000) })
    s.addCode('REV234', { status: 'revoked' }); s.addUser(UID(1)); s.addUser(UID(2))
    assert((await svc.redeem({ userId: UID(1), code: 'EXP234', ip: '1.1.1.1' })).status === 410, 'expired not 410')
    assert((await svc.redeem({ userId: UID(2), code: 'REV234', ip: '2.2.2.2' })).status === 410, 'revoked not 410')
  })
  await check('coupon: brute force — 5 galat ke baad sahi code bhi 429 (rate limit)', async () => {
    const s = makeStore(); const svc = createAccessCodeService(s)
    s.addCode('ABC234'); s.addUser(UID(1))
    for (let i = 0; i < 5; i++) await svc.redeem({ userId: UID(1), code: `BAD00${i}`, ip: '9.9.9.9' })
    const r = await svc.redeem({ userId: UID(1), code: 'ABC234', ip: '9.9.9.9' })
    assert(r.status === 429, `expected 429 got ${r.status}`)
    assert(s.codes.get('ABC234').status === 'active', 'code consumed during rate limit')
  })
  await check('coupon: concurrent redeem (2 candidate, same code, ek saath) — sirf ek jeete', async () => {
    const s = makeStore(); const svc = createAccessCodeService(s)
    s.addCode('ABC234'); s.addUser(UID(1)); s.addUser(UID(2))
    const [a, b] = await Promise.all([
      svc.redeem({ userId: UID(1), code: 'ABC234', ip: '1.1.1.1' }),
      svc.redeem({ userId: UID(2), code: 'ABC234', ip: '2.2.2.2' }),
    ])
    const wins = [a, b].filter((r) => r.status === 200).length
    assert(wins === 1, `${wins} winners — single-use toota`)
  })
  await check('coupon: unverified / bina auth redeem nahi', async () => {
    const s = makeStore(); const svc = createAccessCodeService(s)
    s.addCode('ABC234'); s.addUser(UID(1), { isVerified: false })
    assert((await svc.redeem({ userId: UID(1), code: 'ABC234', ip: '1.1.1.1' })).status === 401, 'unverified allowed')
    assert((await svc.redeem({ userId: null, code: 'ABC234', ip: '1.1.1.1' })).status === 401, 'no-auth allowed')
    assert(s.codes.get('ABC234').status === 'active', 'code burned')
  })
  await check('coupon: user save fail ho to code rollback (active wapas)', async () => {
    const s = makeStore(); const svc = createAccessCodeService(s)
    s.addCode('ABC234'); s.addUser(UID(1), { save: async () => { throw new Error('db down') } })
    let threw = false
    try { await svc.redeem({ userId: UID(1), code: 'ABC234', ip: '1.1.1.1' }) } catch { threw = true }
    assert(threw, 'save error swallowed')
    assert(s.codes.get('ABC234').status === 'active', 'code not rolled back')
  })

  console.log('== Route wiring audit (static) ==')
  const otp = read('backend/controllers/otpController.js')
  const assess = read('backend/controllers/assessmentController.js')
  const server = read('backend/server.js')
  const dash = read('src/components/report/ReportDashboard.jsx')
  const modal = read('src/components/UnlockModal.jsx')
  const apiJs = read('src/lib/api.js')

  await check('OTP verify: full aiReport unredacted return NAHI hota (resend bypass band)', () => {
    assert(!/report:\s*user\.aiReport/.test(otp), 'verifyOtp returns raw aiReport — teaser bypass')
    assert(/redactReport(ForTeaser|Async)/.test(otp), 'otpController redactor use nahi karta')
  })
  await check('SSE generate-report-stream: report redacted jaata hai', () => {
    const seg = assess.slice(assess.indexOf('generateReportStream'), assess.indexOf('chatResume'))
    assert(/redactReport(ForTeaser|Async)/.test(seg), 'stream unredacted report bhejta hai — teaser bypass')
  })
  await check('settings fail ho to fail-CLOSED (teaser on), fail-open nahi', () => {
    const bad = []
    if (/catch\(\(\) => \(\{ teaserModeEnabled: false/.test(assess)) bad.push('assessmentController')
    if (/catch\(\(\) => \(\{ teaserModeEnabled: false/.test(read('backend/routes/reportJobRoutes.js'))) bad.push('reportJobRoutes')
    assert(bad.length === 0, `fail-open in: ${bad.join(', ')}`)
  })
  await check('candidate rewritten-resume DOCX download: admin-only 403', () => {
    const seg = assess.slice(assess.indexOf('downloadAtsResumeDocx'), assess.indexOf('downloadAtsResumeDocx') + 900)
    assert(/isAdmin/.test(seg) && /403/.test(seg), 'docx candidate ko mil sakta hai')
  })
  await check('public report + PDF: redacted (teaser lock mirror)', () => {
    assert(/getPublicReportPdfById[\s\S]*?redactReport(ForTeaser|Async)/.test(assess), 'public PDF redaction missing')
    assert(/getPublicReportById[\s\S]*?redactReport(ForTeaser|Async)/.test(assess), 'public report redaction missing')
  })
  await check('coupon redeem route: session-guard ke peeche, body userId trust nahi', () => {
    assert(/redeem-code', userSessionGuard/.test(server), 'redeem route guard missing')
    const ctrl = read('backend/controllers/adminAccessCodeController.js')
    assert(/userId: req\.userId/.test(ctrl) && !/req\.body\?\.userId/.test(ctrl), 'body userId trusted — IDOR')
  })
  await check('web report coupon UI: input + redeem API + auto-unlock wiring', () => {
    assert(/redeemAccessCode|redeemCoupon|redeem-code/.test(apiJs), 'api.js mein coupon redeem nahi')
    assert(/coupon/i.test(modal) && /redeemAccessCode|redeemCoupon/.test(modal), 'UnlockModal mein coupon input/wiring nahi')
    assert(/onCouponUnlocked|onRedeemCoupon|redeemCoupon/.test(dash), 'ReportDashboard coupon handler nahi — auto-unlock nahi hoga')
    assert(/reportUnlocked:\s*true/.test(dash), 'dashboard unlock state update nahi karta')
  })

  console.log('== Teaser PDF text-extract leak proof ==')
  await check('teaser PDF: locked sentinel 0%, control full PDF mein sentinel dikhta hai', async () => {
    const { renderCareerReportPdfBuffer } = await import('../utils/renderCareerReportPdf.js')
    const { PDFParse } = await import('pdf-parse')
    const extractText = async (buf) => {
      const parser = new PDFParse({ data: new Uint8Array(buf) })
      try { return (await parser.getText()).text } finally { await parser.destroy?.().catch(() => {}) }
    }
    const teaserPdf = await renderCareerReportPdfBuffer({ ...teaser, candidateName: 'Test Candidate', targetRole: 'Data Analyst' })
    const teaserText = await extractText(teaserPdf)
    const leaked = LOCKED_TOKENS.filter((t) => teaserText.includes(t))
    assert(leaked.length === 0, `PDF leaked: ${leaked.join(',')}`)
    for (const s of LOCKED_SKILLS) assert(!teaserText.includes(s), `PDF tail skill leaked: ${s}`)
    const fullPdf = await renderCareerReportPdfBuffer({ ...sentinelReport(), reportUnlocked: true })
    const fullText = await extractText(fullPdf)
    const controlHits = LOCKED_TOKENS.filter((t) => fullText.includes(t)).length
    console.log(`    (control full PDF locked-token hits: ${controlHits}; teaser PDF bytes: ${teaserPdf.length})`)
    assert(controlHits >= 2, 'control PDF mein bhi sentinel nahi — PDF test kamzor hai')
  })

  const total = pass + fail
  console.log(`\nTEASER+COUPON TOD-PHOD: ${pass}/${total} = ${Math.round((pass / total) * 100)}% pass`)
  if (failures.length) { console.log('FAILURES:'); failures.forEach((f) => console.log(' -', f)) }
  process.exit(fail ? 1 : 0)
}
main()
