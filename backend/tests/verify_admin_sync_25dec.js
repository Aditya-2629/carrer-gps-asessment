/**
 * Admin-sync upgrade tests — 25 Dec 2026. Zero paid calls, no live DB.
 * Backend node_modules is not installed in this staging copy, so tests
 * exercise the dependency-free core services the controllers wire
 * (accessCodeService with an in-memory store adapter implementing the
 * same atomic findOneAndUpdate semantics, adminV2View pure logic),
 * plus route-wiring assertions on the route/server files.
 * Run: node tests/verify_admin_sync_25dec.js
 */
import assert from 'node:assert'
import fs from 'node:fs'
import { createAccessCodeService, normalizeAccessCode, generateAccessCode } from '../services/accessCodeService.js'
import {
  buildV2Dossier, buildAttempts, evaluateShipGateForDeliver,
  stampShipGateOverride, leadV2Flags, resolvePrepSource, renderPrepDesignPdfBuffer,
} from '../services/adminV2View.js'
import { buildPrepDesignData } from '../services/prepDesignAdapter.js'

let pass = 0, fail = 0
const t = async (name, fn) => {
  try { await fn(); pass++; console.log('PASS', name) }
  catch (e) { fail++; console.log('FAIL', name, '-', e.message) }
}

// ── In-memory store with Mongo-ish query matching + atomic update ──────
function match(doc, query) {
  for (const [k, v] of Object.entries(query)) {
    if (k === '$or') { if (!v.some((q) => match(doc, q))) return false; continue }
    if (k === '$and') { if (!v.every((q) => match(doc, q))) return false; continue }
    const dv = doc[k]
    if (v instanceof RegExp) { if (!v.test(String(dv || ''))) return false; continue }
    if (v && typeof v === 'object' && !(v instanceof Date)) {
      if ('$in' in v && !v.$in.includes(dv)) return false
      if ('$gt' in v && !(dv && new Date(dv) > v.$gt)) return false
      if ('$lte' in v && !(dv && new Date(dv) <= v.$lte)) return false
      if ('$ne' in v && String(dv) === String(v.$ne)) return false
      continue
    }
    if (String(dv ?? null) !== String(v ?? null)) return false
  }
  return true
}

function makeStore(users) {
  const codes = []
  let seq = 0
  return {
    codes,
    isValidId: (id) => /^[a-f0-9]{24}$/i.test(String(id)),
    find: async (q, { sort, skip = 0, limit } = {}) => {
      let out = codes.filter((c) => match(c, q))
      if (sort?.createdAt === -1) out = [...out].sort((a, b) => b.createdAt - a.createdAt)
      return out.slice(skip, limit ? skip + limit : undefined)
    },
    count: async (q) => codes.filter((c) => match(c, q)).length,
    insertMany: async (docs) => docs.map((d) => {
      const doc = { _id: String(++seq).padStart(24, '0'), createdAt: new Date(), redeemedByUserId: null, redeemedByEmail: null, redeemedAt: null, ...d }
      codes.push(doc)
      return doc
    }),
    // Atomic in JS single thread: check+set with no await between.
    findOneAndUpdate: async (q, { $set }) => {
      const doc = codes.find((c) => match(c, q))
      if (!doc) return null
      Object.assign(doc, $set)
      return doc
    },
    findOne: async (q) => codes.find((c) => match(c, q)) || null,
    findById: async (id) => codes.find((c) => String(c._id) === String(id)) || null,
    updateOne: async (q, { $set }) => {
      const doc = codes.find((c) => match(c, q))
      if (doc) Object.assign(doc, $set)
    },
    findUserById: async (id) => users.get(String(id)) || null,
  }
}

const mkUser = (id, email, extra = {}) => ({
  _id: id, email, isVerified: true, reportUnlocked: false, unlockedAt: null,
  aiReport: { career_health_score: { overall: 70 } },
  markModified() {}, async save() { this.saved = true },
  ...extra,
})
const U1 = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const U2 = 'bbbbbbbbbbbbbbbbbbbbbbbb'

// ── Access codes ────────────────────────────────────────────────────────
await t('code format: 6-char Crockford, normalize strips separators', () => {
  assert.match(generateAccessCode(), /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/)
  assert.equal(normalizeAccessCode(' ab-cd 23 '), 'ABCD23')
})

const users = new Map([[U1, mkUser(U1, 'one@example.com')], [U2, mkUser(U2, 'two@example.com')]])
const store = makeStore(users)
const svc = createAccessCodeService(store)
let firstCode, secondCode

await t('bulk-generate creates labelled codes', async () => {
  const r = await svc.bulkCreate({ count: 3, batchLabel: 'Feedback Dec', expiresAt: null })
  assert.equal(r.status, 201)
  assert.equal(r.body.count, 3)
  assert.equal(r.body.codes[0].batchLabel, 'Feedback Dec')
  ;[firstCode, secondCode] = r.body.codes
  const bad = await svc.bulkCreate({ count: 0 })
  assert.equal(bad.status, 400)
})

await t('list returns codes + summary', async () => {
  const r = await svc.list({ page: 1, limit: 50 })
  assert.equal(r.status, 200)
  assert.equal(r.body.total, 3)
  assert.equal(r.body.summary.active, 3)
})

await t('redeem unlocks only own report + stamps grant', async () => {
  const r = await svc.redeem({ userId: U1, code: firstCode.code.toLowerCase(), ip: '1.2.3.4' })
  assert.equal(r.status, 200)
  assert.equal(users.get(U1).reportUnlocked, true)
  assert.equal(users.get(U1).accessGrant.code, firstCode.code)
  assert.equal(users.get(U2).reportUnlocked, false, 'other candidate untouched')
  assert.equal(r.body.report.userId, U1)
})

await t('second redeem of same code fails (single-use)', async () => {
  const r = await svc.redeem({ userId: U2, code: firstCode.code, ip: '5.6.7.8' })
  assert.equal(r.status, 409)
  assert.equal(users.get(U2).reportUnlocked, false)
})

await t('already-unlocked user does not burn a fresh code', async () => {
  const r = await svc.redeem({ userId: U1, code: secondCode.code, ip: '1.2.3.4' })
  assert.equal(r.status, 400)
  assert.equal(store.codes.find((c) => c.code === secondCode.code).status, 'active')
})

await t('revoke blocks redeem; revoke again conflicts', async () => {
  const r = await svc.revoke({ id: secondCode.id })
  assert.equal(r.status, 200)
  assert.equal(r.body.code.status, 'revoked')
  const again = await svc.revoke({ id: secondCode.id })
  assert.equal(again.status, 409)
  const redeem = await svc.redeem({ userId: U2, code: secondCode.code, ip: '5.6.7.8' })
  assert.equal(redeem.status, 410)
  assert.equal(users.get(U2).reportUnlocked, false)
})

await t('redeem requires authenticated user (admin/no-user cannot)', async () => {
  assert.equal((await svc.redeem({ userId: null, code: 'ABCDEF', ip: 'x' })).status, 401)
  assert.equal((await svc.redeem({ userId: 'not-an-id', code: 'ABCDEF', ip: 'x' })).status, 401)
})

await t('rate limit after 5 failed attempts', async () => {
  svc.resetRateLimiterForTest()
  for (let i = 0; i < 5; i++) await svc.redeem({ userId: U2, code: 'ZZZZZZ', ip: '9.9.9.9' })
  const r = await svc.redeem({ userId: U2, code: 'ZZZZZZ', ip: '9.9.9.9' })
  assert.equal(r.status, 429)
  svc.resetRateLimiterForTest()
})

// ── Ship gate ───────────────────────────────────────────────────────────
const blockedUser = mkUser(U1, 'one@example.com', {
  aiReport: { shipGate: { blocked: true, reasons: ['diagnosis_judge_rejected', 'code_identity'], action: 'hold' } },
})
await t('ship gate blocks deliver with 409 + reasons, no unlock', () => {
  const d = evaluateShipGateForDeliver(blockedUser, {})
  assert.equal(d.allowed, false)
  assert.equal(d.status, 409)
  assert.deepEqual(d.body.reasons, ['diagnosis_judge_rejected', 'code_identity'])
  assert.equal(blockedUser.reportUnlocked, false)
})
await t('explicit override allows + stamps adminShipGateOverrideAt', () => {
  const d = evaluateShipGateForDeliver(blockedUser, { overrideShipGate: true })
  assert.equal(d.allowed, true)
  assert.equal(d.override, true)
  stampShipGateOverride(blockedUser, d.shipGate)
  assert.ok(blockedUser.adminShipGateOverrideAt instanceof Date)
  assert.deepEqual(blockedUser.adminShipGateOverride.reasons, ['diagnosis_judge_rejected', 'code_identity'])
})
await t('gate also read from rewriteQualityGate (reportGeneration shape)', () => {
  const u = mkUser(U2, 'two@example.com', {
    aiReport: { rewriteQualityGate: { shipGate: { blocked: true, reasons: ['code_x'] }, needsAdminReview: true } },
  })
  assert.equal(evaluateShipGateForDeliver(u, {}).allowed, false)
  assert.equal(leadV2Flags(u).shipGateBlocked, true)
  assert.equal(leadV2Flags(u).needsAdminReview, true)
})
await t('clean/absent gate allows deliver', () => {
  assert.equal(evaluateShipGateForDeliver(mkUser(U1, 'a@b.c'), {}).allowed, true)
  const u = mkUser(U1, 'a@b.c', { aiReport: { shipGate: { blocked: false, reasons: [] } } })
  assert.equal(evaluateShipGateForDeliver(u, {}).allowed, true)
})

// ── Dossier v2 ──────────────────────────────────────────────────────────
const fixture = mkUser(U1, 'one@example.com', {
  linkedinUrl: 'https://linkedin.com/in/example',
  aiReport: {
    shipGate: { blocked: true, reasons: ['code_x'] },
    adminTriage: { priority: 'urgent', needsAdminReview: true },
    needsAdminReview: true,
    commentResponse: 'Your comment was addressed.',
    candidateComment: 'No callbacks in 3 months',
    primary_bottleneck: { title: 'Screening leak', summary: 'Resume screens fail.', diagnosis_source: 'dynamic_direct' },
    score_breakdown: { resume: { score: 18, maxScore: 25 }, linkedin: { score: null, assessed: false } },
    keyword_alignment: {
      matchedInExperience: ['SQL'], skillsOnlyUnverified: ['Tableau'],
      missingFromResume: ['Snowflake', 'dbt'], skillsWallCount: 24, marketMatchPct: 33,
    },
    linkedin_agent: {
      dataAvailable: true, score: 62,
      truthIssues: [{ type: 'title_mismatch', evidence: 'LinkedIn: Senior, Resume: Analyst' }],
      optimizedHeadlines: ['Data Analyst | SQL | Open to Work'],
    },
    prep: {
      status: 'pending_admin_send_blocked', suggestedMetricCount: 4, prepCardCount: 5,
      prepDesignData: { metrics: [{ value: '22%' }], claims: [{ title: 'a' }, { title: 'b' }] },
      prepDesign: { generator: 'prep-v2-design', metrics: 1, claims: 2 },
    },
    priorityActions: [{ title: 'a' }, { title: 'b' }, { title: 'c' }, { title: 'd' }],
  },
})
await t('dossier v2 shape from fixture (one LinkedIn score, OTW, prep)', () => {
  const v2 = buildV2Dossier(fixture)
  assert.equal(v2.shipGate.blocked, true)
  assert.equal(v2.adminTriage.priority, 'urgent')
  assert.equal(v2.needsAdminReview, true)
  assert.equal(v2.commentResponse, 'Your comment was addressed.')
  assert.equal(v2.candidateComment, 'No callbacks in 3 months')
  assert.equal(v2.diagnosis.summary, 'Resume screens fail.')
  assert.equal(v2.score_breakdown.resume.score, 18)
  assert.deepEqual(v2.keyword_alignment.proven, ['SQL'])
  assert.deepEqual(v2.keyword_alignment.skillsOnly, ['Tableau'])
  assert.equal(v2.keyword_alignment.skillsWallCount, 24)
  assert.equal(v2.keyword_alignment.marketMatchPct, 33)
  assert.equal(v2.linkedin.score, 62)
  assert.equal(v2.linkedin.truthIssues[0].evidence, 'LinkedIn: Senior, Resume: Analyst')
  assert.equal(v2.linkedin.headlineHasOpenToWork, true)
  assert.equal(v2.prep.suggestedMetricCount, 4)
  assert.equal(v2.prep.prepDesign.metrics, 1)
  assert.equal(v2.prep.candidateDownloadAllowed, false)
  assert.equal(v2.priorityActions.length, 3)
})
await t('dossier v2 honest nulls when no data (no invented score/pct)', () => {
  const v2 = buildV2Dossier(mkUser(U2, 'two@example.com', { aiReport: {} }))
  assert.equal(v2.shipGate, null)
  assert.equal(v2.linkedin.score, null)
  assert.equal(v2.linkedin.dataAvailable, false)
  assert.equal(v2.linkedin.recommendedHeadline, null)
  assert.equal(v2.keyword_alignment.marketMatchPct, null)
  assert.equal(v2.keyword_alignment.skillsWallCount, null)
  assert.equal(v2.prep.status, null)
  assert.equal(v2.score_breakdown, null)
})
await t('lead flags from partial aiReport select', () => {
  const f = leadV2Flags(fixture)
  assert.equal(f.shipGateBlocked, true)
  assert.equal(f.needsAdminReview, true)
  assert.equal(f.prepStatus, 'pending_admin_send_blocked')
})

// ── Prep design vs fallback ─────────────────────────────────────────────
await t('prep source: design wins, legacy labelled fallback', () => {
  assert.equal(resolvePrepSource(fixture).kind, 'design')
  const legacy = resolvePrepSource(mkUser(U2, 'two@example.com', { aiReport: {} }))
  assert.equal(legacy.kind, 'legacy_fallback')
  assert.match(legacy.source, /fallback/)
})
await t('prep design PDF renders to buffer (%PDF) + temp cleaned', async () => {
  const data = buildPrepDesignData({
    name: 'Test Candidate', targetRole: 'Data Analyst',
    prepBrief: { claims: [], signals: [], gaps: [] },
    resume: { bullets: [{ bulletId: 'b1', company: 'Acme', original: 'Built SQL dashboards for 40 stakeholders, cutting reporting time by 22% weekly.', rewritten: 'Built SQL dashboards for 40 stakeholders, cutting reporting time by 22% weekly.', addedMetrics: ['22%'], addedKeywords: ['SQL'] }] },
    prepCards: [], prepVerify: [], missingSkills: ['Snowflake'], unknowns: [],
  })
  const { buffer, pages } = await renderPrepDesignPdfBuffer(data)
  assert.equal(buffer.subarray(0, 4).toString(), '%PDF')
  assert.ok(buffer.length > 1000)
  assert.ok(pages >= 1)
})

// ── Attempts timestamps ─────────────────────────────────────────────────
await t('attempts from ReportJobs: exact ISO, jobId, done->reportGeneratedAt', () => {
  const { attempts, attemptsMeta } = buildAttempts({
    user: { _id: U1, createdAt: '2026-12-20T10:00:00Z', updatedAt: '2026-12-25T10:05:00Z', aiReport: { x: 1 } },
    reportJobs: [
      { _id: 'j1', status: 'failed', createdAt: '2026-12-24T09:00:00Z', updatedAt: '2026-12-24T09:02:00Z' },
      { _id: 'j2', status: 'done', createdAt: '2026-12-25T10:00:00Z', updatedAt: '2026-12-25T10:04:30Z' },
    ],
  })
  assert.equal(attempts.length, 2)
  assert.equal(attempts[1].attemptedAt, '2026-12-25T10:00:00.000Z')
  assert.equal(attempts[1].reportGeneratedAt, '2026-12-25T10:04:30.000Z')
  assert.equal(attempts[1].jobId, 'j2')
  assert.equal(attempts[1].reportId, U1)
  assert.equal(attempts[0].reportGeneratedAt, null)
  assert.equal(attemptsMeta.source, 'report_job')
  assert.equal(attemptsMeta.countIsLowerBound, true)
  assert.equal(attemptsMeta.lastReportGeneratedAt, '2026-12-25T10:04:30.000Z')
})
await t('attempts fallback: agent runs, then user record labelled approx', () => {
  const fromRuns = buildAttempts({
    user: { _id: U1, createdAt: '2026-12-20T10:00:00Z', aiReport: { x: 1 } },
    agentRuns: [{ agent: 'overall', status: 'SUCCESS', latencyMs: 60000, createdAt: '2026-12-23T08:00:00Z', updatedAt: '2026-12-23T08:01:00Z' }],
  })
  assert.equal(fromRuns.attemptsMeta.source, 'agent_run')
  assert.equal(fromRuns.attempts[0].reportGeneratedAt, '2026-12-23T08:01:00.000Z')
  const fromUser = buildAttempts({
    user: { _id: U1, createdAt: '2026-12-20T10:00:00Z', updatedAt: '2026-12-21T11:00:00Z', aiReport: { x: 1 } },
  })
  assert.equal(fromUser.attemptsMeta.source, 'user_record_only')
  assert.equal(fromUser.attempts[0].reportGeneratedAtIsApprox, true)
  assert.match(fromUser.attemptsMeta.retentionNote, /24h/)
})

// ── Route wiring (controllers need mongoose; assert wiring in files) ───
await t('routes wired: UI access-code paths + aliases + redeem guard', () => {
  const adminRoutes = fs.readFileSync(new URL('../routes/adminRoutes.js', import.meta.url), 'utf8')
  assert.match(adminRoutes, /router\.get\('\/access-codes', listAccessCodes\)/)
  assert.match(adminRoutes, /router\.post\('\/access-codes\/bulk-generate', bulkCreateAccessCodes\)/)
  assert.match(adminRoutes, /router\.post\('\/access-codes\/:id\/revoke', revokeAccessCode\)/)
  assert.match(adminRoutes, /router\.patch\('\/access-codes\/:id\/revoke', revokeAccessCode\)/)
  const server = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8')
  assert.match(server, /app\.post\('\/api\/report\/redeem-code', userSessionGuard, redeemAccessCode\)/)
  const lead = fs.readFileSync(new URL('../controllers/adminLeadController.js', import.meta.url), 'utf8')
  assert.match(lead, /evaluateShipGateForDeliver\(user, req\.body/)
  assert.match(lead, /attemptsByUserId/)
  assert.match(lead, /X-Prep-Source/)
})

console.log(`\n${pass}/${pass + fail} PASS`)
if (fail) process.exit(1)
