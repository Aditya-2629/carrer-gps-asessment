/**
 * 25 Dec 2026 prod-ready backend tod-phod: indexing, Mongo pooling,
 * error tracking, admin login brute-force protection.
 * Zero paid calls, zero asal candidate data, koi DB connection nahi
 * (in-memory store + fake clock). Run:
 *   node tests/verify_error_tracking_backend_25dec.js
 */
import assert from 'node:assert'
import mongoose from 'mongoose'
import User from '../models/User.js'
import KBDocument from '../models/KBDocument.js'
import ErrorEvent, { ERROR_STEPS } from '../models/ErrorEvent.js'
import { mongoConnectOptions } from '../utils/mongoPool.js'
import {
  createErrorTracker, sanitizeMeta, sanitizeText, plainSummary,
  recordError, pendingErrorCount, nextAffectedState, AFFECTED_USER_IDS_CAP,
} from '../services/errorTracking.js'
import {
  buildHealthReport, createHealthTransitionRecorder,
  createDbReconnectManager, connectWithRetry, recoverStuckJobs,
} from '../services/healthCheck.js'
import { ReportJobQueue } from '../utils/reportJobQueue.js'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createAdminLoginGuard, ADMIN_LOGIN_LIMITS } from '../utils/adminLoginGuard.js'

let pass = 0
const ok = (name, cond) => { assert(cond, name); pass++; console.log('PASS', name) }
const oid = () => new mongoose.Types.ObjectId()

// ── 1) Indexes ───────────────────────────────────────────────────────────────
{
  const keys = User.schema.indexes().map(([k]) => JSON.stringify(k))
  ok('User {createdAt:-1} index hai', keys.includes('{"createdAt":-1}'))
  ok('User {pipelineStage,createdAt} index hai', keys.includes('{"pipelineStage":1,"createdAt":-1}'))
  ok('User legacy stage query index hai', keys.includes('{"answers.leadPipeline.stage":1,"createdAt":-1}'))
  ok('User email unique barkarar', User.schema.path('email').options.unique === true)
  const kb = KBDocument.schema.indexes().map(([k]) => JSON.stringify(k))
  ok('KBDocument createdAt + isActive index', kb.includes('{"createdAt":-1}') && kb.includes('{"isActive":1}'))
  const ee = ErrorEvent.schema.indexes()
  ok('ErrorEvent step+code unique', ee.some(([k, o]) => k.step === 1 && k.code === 1 && o.unique))
  ok('ErrorEvent status+lastSeen index', ee.some(([k]) => k.status === 1 && k.lastSeenAt === -1))
  ok('security step maujood (UI label jodna hai)', ERROR_STEPS.includes('security'))
}

// ── 2) Pooling ───────────────────────────────────────────────────────────────
{
  const d = mongoConnectOptions({})
  ok('default maxPoolSize 15 (100 nahi)', d.maxPoolSize === 15)
  ok('default minPoolSize 2', d.minPoolSize === 2)
  ok('serverSelectionTimeout 10s', d.serverSelectionTimeoutMS === 10000)
  ok('socketTimeout 45s', d.socketTimeoutMS === 45000)
  const env = mongoConnectOptions({ MONGO_MAX_POOL_SIZE: '25', MONGO_MIN_POOL_SIZE: '5' })
  ok('env override chalta hai', env.maxPoolSize === 25 && env.minPoolSize === 5)
  const bad = mongoConnectOptions({ MONGO_MAX_POOL_SIZE: 'abc', MONGO_MIN_POOL_SIZE: '999' })
  ok('galat env par default/clamp, crash nahi', bad.maxPoolSize === 15 && bad.minPoolSize <= bad.maxPoolSize)
  const huge = mongoConnectOptions({ MONGO_MAX_POOL_SIZE: '10000' })
  ok('absurd pool clamp 100', huge.maxPoolSize === 100)
}

// ── 3) Sanitizer — private data kabhi store nahi ─────────────────────────────
{
  const meta = sanitizeMeta({
    ip: '1.2.3.4', status: 409,
    email: 'candidate@example.com', resumeText: 'poora resume…',
    linkedinUrl: 'https://linkedin.com/in/kisi-ka-naam',
    couponCode: 'ABC123', password: 'hunter2', apiKey: 'sk-xyz',
    reasons: ['gate_reason_a', 'mail me at x@y.com'],
    nested: { token: 'abc', purpose: 'resume_analysis' },
  })
  const s = JSON.stringify(meta)
  ok('meta se email/resume/url/coupon/password/key gayab',
    !/candidate@example|poora resume|linkedin\.com|ABC123|hunter2|sk-xyz|x@y\.com/.test(s))
  ok('meta mein safe fields bache (ip/status/reasons/purpose)',
    meta.ip === '1.2.3.4' && meta.status === 409 && meta.nested.purpose === 'resume_analysis')
  ok('message se email+URL hat-te hain',
    sanitizeText('fail for a@b.com see https://x.com/in/foo') === 'fail for [email] see [url]')
  ok('plain summary simple English, not technical',
    /The LinkedIn profile did not open/.test(plainSummary('linkedin', 'LINKEDIN_SCRAPE_FAILED')))
  ok('security summary plain', /wrong password/.test(plainSummary('security', 'ADMIN_LOGIN_LOCKED')))
}

// ── 4) Error tracking core (in-memory store, asal logic) ─────────────────────
function memoryStore() {
  const docs = new Map()
  return {
    docs,
    async upsertGrouped(n, now) {
      const key = `${n.step}:${n.code}`
      let d = docs.get(key)
      if (!d) {
        d = {
          _id: oid(), step: n.step, code: n.code, count: 0,
          firstSeenAt: now, status: 'open', resolvedAt: null,
          reopenedCount: 0, affectedUserIds: [], affectedCandidateCount: 0,
        }
        docs.set(key, d)
      }
      if (d.status === 'resolved') d.reopenedCount += 1
      d.count += 1
      d.summary = n.summary; d.message = n.message; d.meta = n.meta
      d.lastSeenAt = now; d.status = 'open'; d.resolvedAt = null
      const aff = nextAffectedState(d.affectedUserIds, d.affectedCandidateCount, n.userId)
      d.affectedUserIds = aff.affectedUserIds
      d.affectedCandidateCount = aff.affectedCandidateCount
      if (n.userId) d.lastUserId = n.userId
      if (n.reportRef) d.lastReportRef = n.reportRef
      return d
    },
    async list({ status, step, skip, limit }) {
      let all = [...docs.values()]
        .filter((d) => (status === 'all' || d.status === status) && (!step || d.step === step))
        .sort((a, b) => b.lastSeenAt - a.lastSeenAt)
      return { docs: all.slice(skip, skip + limit), total: all.length }
    },
    async getById(id) { return [...docs.values()].find((d) => String(d._id) === id) || null },
    async resolve(id, now) {
      const d = await this.getById(id)
      if (d) { d.status = 'resolved'; d.resolvedAt = now }
      return d
    },
    async resolveByStepCode(step, code, now) {
      const d = docs.get(`${step}:${code}`)
      if (!d || d.status !== 'open') return null
      d.status = 'resolved'; d.resolvedAt = now
      return d
    },
  }
}

{
  const store = memoryStore()
  const tracker = createErrorTracker(store)
  const u1 = oid(), u2 = oid()

  const a = await tracker.recordError({
    step: 'linkedin', code: 'LINKEDIN_SCRAPE_FAILED', userId: u1,
    message: 'Apify quota hit for someone@example.com',
    meta: { reason: 'empty_or_quota', linkedinUrl: 'https://linkedin.com/in/secret' },
  })
  ok('pehla event count 1', a.count === 1 && a.status === 'open')
  ok('message sanitized store hua', !a.message.includes('@example.com'))
  ok('meta mein URL nahi', !JSON.stringify(a.meta).includes('linkedin.com'))

  const b = await tracker.recordError({ step: 'linkedin', code: 'LINKEDIN_SCRAPE_FAILED', userId: u2, message: 'again' })
  ok('wahi step+code = count badha, naya doc nahi', b.count === 2 && store.docs.size === 1)
  ok('firstSeen purana, lastSeen naya', b.firstSeenAt <= b.lastSeenAt)

  await tracker.recordError({ step: 'linkedin', code: 'LINKEDIN_SCRAPE_FAILED', userId: u1, message: 'third' })
  const list = await tracker.listErrors({})
  ok('list: 1 grouped error, count 3', list.total === 1 && list.errors[0].count === 3)
  ok('affectedCandidateCount distinct = 2', list.errors[0].affectedCandidateCount === 2)
  ok('list mein summary plain + IST time', /LinkedIn/.test(list.errors[0].summary) && /IST$/.test(list.errors[0].lastSeenIst))
  ok('list mein message/meta nahi (sirf detail mein)', !('message' in list.errors[0]))

  const detail = await tracker.getError(list.errors[0].id)
  ok('detail mein asal message + affected ids', detail.message === 'third' && detail.affectedUserIds.length === 2)

  const resolved = await tracker.resolveError(list.errors[0].id)
  ok('resolve kaam karta hai', resolved.status === 'resolved' && resolved.resolvedAt)
  ok('resolved default list se gayab', (await tracker.listErrors({})).total === 0)
  ok('status=all mein dikhta hai', (await tracker.listErrors({ status: 'all' })).total === 1)

  const reopened = await tracker.recordError({ step: 'linkedin', code: 'LINKEDIN_SCRAPE_FAILED', message: 'wapas aaya' })
  ok('resolve ke baad dobara = reopen + reopenedCount', reopened.status === 'open' && reopened.reopenedCount === 1)

  ok('galat step -> other, crash nahi',
    (await tracker.recordError({ step: 'bogus', code: 'X' })).step === 'other')
  ok('galat id detail null', (await tracker.getError('not-an-id')) === null)
  ok('step filter chalta hai', (await tracker.listErrors({ step: 'llm' })).total === 0)

  // Store phate to bhi recordError throw nahi karta
  const broken = createErrorTracker({ upsertGrouped: async () => { throw new Error('db down') } })
  ok('store fail par bhi recordError null, throw nahi',
    (await broken.recordError({ step: 'llm', code: 'X' })) === null)

  // DB connected nahi (test mein) -> default recordError buffer, throw nahi
  const before = pendingErrorCount()
  const r = await recordError({ step: 'database', code: 'DB_CONNECT_FAILED', message: 'down' })
  ok('DB down par buffer + null, throw nahi', r === null && pendingErrorCount() === before + 1)
}

// ── 5) Admin login brute-force tod-phod ──────────────────────────────────────
{
  let clock = 1_700_000_000_000
  const sleeps = []
  const events = []
  const guard = createAdminLoginGuard({
    now: () => clock,
    sleep: async (ms) => { sleeps.push(ms) },
    recordErrorFn: async (e) => { events.push(e); return null },
  })
  const verify = (email, password) =>
    email === 'admin@crafture.example' && password === 'sahi-password' ? 'TOKEN' : null
  const tryLogin = (ip, email, password) => guard.attempt({ ip, email, password, verify })
  const ATTACKER = '9.9.9.9', ADMIN_IP = '1.1.1.1', ADMIN = 'admin@crafture.example'

  // Generic error: galat email vs galat password — ek jaisa jawab
  const wrongEmail = await tryLogin(ATTACKER, 'koi-aur@example.com', 'sahi-password')
  const wrongPass = await tryLogin(ATTACKER, ADMIN, 'galat')
  ok('generic error dono case mein ek jaisa',
    wrongEmail.status === 401 && wrongPass.status === 401 && wrongEmail.message === wrongPass.message)

  // Lagatar galat: 5th pair-fail par lockout (upar 1 fail ho chuka is pair par)
  let last
  for (let i = 0; i < 3; i++) last = await tryLogin(ATTACKER, ADMIN, 'galat')
  ok('lockout se pehle 401 generic', last.status === 401)
  last = await tryLogin(ATTACKER, ADMIN, 'galat')
  ok('5 galat try par lockout 429 + Retry-After', last.status === 429 && last.retryAfterSeconds >= 55)
  ok('badhta delay laga (0.5s+)', sleeps.some((ms) => ms >= 500))

  // Lockout mein sahi password bhi usi (attacker) IP se nahi
  const lockedCorrect = await tryLogin(ATTACKER, ADMIN, 'sahi-password')
  ok('lockout mein attacker IP se sahi password bhi ruka', lockedCorrect.status === 429)

  // Asal admin dusre IP se lock NAHI — login ho gaya
  const legit = await tryLogin(ADMIN_IP, ADMIN, 'sahi-password')
  ok('sahi user dusre IP se lock nahi hua', legit.ok === true && legit.token === 'TOKEN')

  // Lockout time-bound: 61s baad attacker IP par bhi try phir mumkin
  clock += 61 * 1000
  const afterLock = await tryLogin(ATTACKER, ADMIN, 'galat')
  ok('lockout permanent nahi (61s baad 401, 429 nahi)', afterLock.status === 401)

  // Exponential: bina success ke dobara 5 fail -> dusra lockout 2 min
  for (let i = 0; i < 4; i++) last = await tryLogin(ATTACKER, ADMIN, 'galat')
  ok('dusra lockout dugna (Retry-After > 100s)', last.status === 429 && last.retryAfterSeconds > 100)
  clock += 61 * 1000
  ok('dugne lockout mein 61s par bhi band', (await tryLogin(ATTACKER, ADMIN, 'sahi-password')).status === 429)
  clock += 61 * 1000
  ok('2 min baad khula, sahi password chala', (await tryLogin(ATTACKER, ADMIN, 'sahi-password')).ok === true)

  // Success par counter reset: ab 4 galat try par lock nahi lagna chahiye
  for (let i = 0; i < 4; i++) last = await tryLogin(ATTACKER, ADMIN, 'galat')
  ok('success ke baad counter reset (4 fail, lock nahi)', last.status === 401)

  // Per-IP limit: ek IP se kai accounts par try -> IP lock
  const IP2 = '8.8.8.8'
  for (let i = 0; i < ADMIN_LOGIN_LIMITS.ipMaxFails; i++) {
    last = await tryLogin(IP2, `user${i}@example.com`, 'galat')
  }
  ok('per-IP 20 fail par IP lockout', last.status === 429)
  ok('IP lock ke baad bhi dusra IP theek', (await tryLogin(ADMIN_IP, ADMIN, 'sahi-password')).ok === true)

  // Per-account: kai IP se ek account par hamla -> hard lock NAHI,
  // asal admin naye IP se login kar sakta hai (sirf slow mode)
  sleeps.length = 0
  for (let i = 0; i < ADMIN_LOGIN_LIMITS.accountSlowFails; i++) {
    await tryLogin(`7.7.7.${i}`, ADMIN, 'galat')
  }
  ok('account slow mode delay laga', sleeps.some((ms) => ms >= ADMIN_LOGIN_LIMITS.accountSlowDelayMs))
  const legitAfterAttack = await tryLogin('2.2.2.2', ADMIN, 'sahi-password')
  ok('account par hamle ke baad bhi asal admin login kar paya', legitAfterAttack.ok === true)

  // Error events: security step, IP meta mein, password/email kahin nahi
  ok('failed attempts error tracking mein gaye',
    events.length > 0 && events.every((e) => e.step === 'security'))
  ok('lockout event alag code se', events.some((e) => e.code === 'ADMIN_LOGIN_LOCKED'))
  const evStr = JSON.stringify(events)
  ok('events mein password/email kabhi nahi',
    !evStr.includes('sahi-password') && !evStr.includes('admin@crafture.example'))
  ok('events mein IP meta hai', events.some((e) => e.meta?.ip === ATTACKER))
}


// ── 6) Fix round: sanitizer phone + mongo URI + bearer ──────────────────────
{
  const cases = [
    'candidate phone +91 98765 43210 par call karo',
    'mobile 9876543210 hai',
    'call 0 98765-43210',
    'US number (415) 555-0132',
    'connect fail mongodb+srv://user:pass@cluster0.example.net/db?retryWrites=true',
    'connect fail mongodb://admin:hunter2@localhost:27017/db',
    'auth Bearer abc.def-123_xyz fail',
    'api_key=sk-live-secret123 galat hai',
    'postgres://user:pass@db.example.com:5432/app down',
  ]
  for (const c of cases) {
    const out = sanitizeText(c)
    ok(`sanitizer redact: ${c.slice(0, 42)}…`,
      !/98765|43210|555-0132|cluster0|hunter2|abc\.def|sk-live|db\.example/.test(out))
  }
  const meta = sanitizeMeta({ note: 'phone 98765 43210, uri mongodb+srv://u:p@host.example/db', contact: 9876543210, count: 42, ts: 1735000000000 })
  ok('meta value se phone + mongo URI gayab',
    !/98765|host\.example/.test(JSON.stringify(meta)) && meta.contact === '[phone]')
  ok('meta ke aam number bache (count/timestamp)', meta.count === 42 && meta.ts === 1735000000000)
  ok('aam numbers nahi kat-te (429, 35-50 JDs, 2026, 500)',
    sanitizeText('429 rate limit, 35-50 JDs, saal 2026, status 500, 90+ checks')
      === '429 rate limit, 35-50 JDs, saal 2026, status 500, 90+ checks')
  ok('ObjectId nahi katta',
    sanitizeText('user 507f1f77bcf86cd799439011 fail') === 'user 507f1f77bcf86cd799439011 fail')
}

// ── 7) Fix round: affected cap 100 + total count + detail contract ──────────
{
  const store = memoryStore()
  const tracker = createErrorTracker(store)
  const total = AFFECTED_USER_IDS_CAP + 25
  for (let i = 0; i < total; i++) {
    await tracker.recordError({
      step: 'linkedin', code: 'LINKEDIN_SCRAPE_FAILED',
      userId: oid(), reportRef: `job_${i}`, message: 'fail',
    })
  }
  const list = await tracker.listErrors({ status: 'all', limit: 200 })
  ok('cap: list affectedCandidateCount kul distinct (125)', list.errors[0].affectedCandidateCount === total)
  const detail = await tracker.getError(list.errors[0].id)
  ok('cap: affectedUserIds sirf aakhri 100', detail.affectedUserIds.length === AFFECTED_USER_IDS_CAP)
  ok('detail contract: reportRefs + lastReportRef + lastUserId',
    detail.reportRefs.length === 1 && detail.reportRefs[0] === `job_${total - 1}`
    && detail.lastReportRef === `job_${total - 1}` && Boolean(detail.lastUserId))
  ok('detail contract: reopenedCount + resolvedAt fields hain',
    detail.reopenedCount === 0 && 'resolvedAt' in detail)
  // Wahi candidate dobara: count nahi badhna chahiye
  const again = detail.affectedUserIds[detail.affectedUserIds.length - 1]
  await tracker.recordError({ step: 'linkedin', code: 'LINKEDIN_SCRAPE_FAILED', userId: again })
  const detail2 = await tracker.getError(list.errors[0].id)
  ok('cap: wahi candidate dobara = count same', detail2.affectedCandidateCount === total)
  // Legacy doc (count field nahi, array badi): base array length, trim cap par
  const legacy = nextAffectedState(Array.from({ length: 300 }, (_, i) => `u${i}`), 0, 'naya')
  ok('legacy doc trim + count base sahi',
    legacy.affectedUserIds.length === AFFECTED_USER_IDS_CAP && legacy.affectedCandidateCount === 301)
  // resolveByStepCode (health recovery)
  const resolved = await tracker.resolveErrorByStepCode('linkedin', 'LINKEDIN_SCRAPE_FAILED')
  ok('resolveByStepCode kaam karta hai', resolved?.status === 'resolved')
  ok('resolveByStepCode dobara = null, throw nahi',
    (await tracker.resolveErrorByStepCode('linkedin', 'LINKEDIN_SCRAPE_FAILED')) === null)
}

// ── 8) Fix round: office/shared IP trap + locked throttle ───────────────────
{
  let clock = 1_800_000_000_000
  const events = []
  const guard = createAdminLoginGuard({
    now: () => clock,
    sleep: async () => {},
    recordErrorFn: async (e) => { events.push(e); return null },
  })
  const verify = (email, password) =>
    email === 'admin@crafture.example' && password === 'sahi-password' ? 'TOKEN' : null
  const tryLogin = (ip, email, password) => guard.attempt({ ip, email, password, verify })
  const OFFICE = '5.5.5.5', ADMIN = 'admin@crafture.example'

  // Office IP se 19 galat (alag-alag accounts, pair lock na lage)
  let last
  for (let i = 0; i < 19; i++) last = await tryLogin(OFFICE, `user${i}@example.com`, 'galat')
  ok('office IP 19 fail par abhi lock nahi', last.status === 401)
  // Sahi admin login
  ok('19 fail ke baad sahi login OK', (await tryLogin(OFFICE, ADMIN, 'sahi-password')).ok === true)
  // Ek typo — pehle yahi 20th fail bankar IP lock kar deta tha
  last = await tryLogin(OFFICE, ADMIN, 'typo')
  ok('sahi login ke baad 1 typo par 429 NAHI (office trap band)', last.status === 401)
  ok('typo ke baad sahi password phir chala',
    (await tryLogin(OFFICE, ADMIN, 'sahi-password')).ok === true)

  // Brute-force kamzor nahi: bina success ke 20 fail = IP lock, aur
  // reset ke baad protection phir se arm hoti hai.
  for (let i = 0; i < 20; i++) last = await tryLogin(OFFICE, `atk${i}@example.com`, 'galat')
  ok('bina success 20 fail par IP lock phir bhi lagta hai', last.status === 429)
  ok('IP lock mein sahi password bhi usi IP se ruka',
    (await tryLogin(OFFICE, ADMIN, 'sahi-password')).status === 429)
  ok('dusre IP se asal admin phir bhi andar',
    (await tryLogin('6.6.6.6', ADMIN, 'sahi-password')).ok === true)

  // Locked hammering: DB write coalesce — 50 locked attempt, record ~0
  const eventsBefore = events.length
  for (let i = 0; i < 50; i++) await tryLogin(OFFICE, ADMIN, 'galat')
  ok('locked hammering par har attempt DB write nahi (coalesce)',
    events.length - eventsBefore <= 1)
  // Throttle window ke baad (lock abhi bhi hai? pehla lock 1 min ka tha,
  // clock 61s aage = lock khul gaya hoga; isliye naya lock banao)
  clock += 61 * 1000
  for (let i = 0; i < 5; i++) last = await tryLogin(OFFICE, ADMIN, 'galat')
  ok('lock khulne ke baad pair lock dobara lagta hai', last.status === 429)
  clock += 61 * 1000 // pehla pair lock (1 min) khula
  for (let i = 0; i < 5; i++) last = await tryLogin(OFFICE, ADMIN, 'galat')
  ok('dusra pair lock dugna (2 min)', last.status === 429 && last.retryAfterSeconds > 100)
  const before2 = events.length
  clock += 61 * 1000 // throttle window paar, lock abhi bhi hai
  last = await tryLogin(OFFICE, ADMIN, 'galat')
  ok('throttle window ke baad locked attempt ek baar record hota hai',
    last.status === 429 && events.length === before2 + 1
    && events[events.length - 1].code === 'ADMIN_LOGIN_LOCKED')
}

// ── 9) Health report: asal halat, paid call nahi, secret nahi ───────────────
{
  const now = new Date('2026-12-25T12:00:00.000Z')
  const allOk = buildHealthReport({
    dbReadyState: 1, dbPingOk: true,
    queueStats: { running: 2, waiting: 3, concurrency: 4, oldestRunningAgeMs: 30_000 },
    stuckJobCount: 0,
    llmKeys: [{ status: 'active', maskedKey: 'sk-...xyz' }],
    lastLlmCall: { ok: true, at: now.toISOString() },
    now, uptimeSeconds: 100,
  })
  ok('health sab ok = UP', allOk.status === 'UP' && allOk.ok === true)
  ok('health mein masked key/secret nahi', !JSON.stringify(allOk).includes('sk-'))
  ok('health queue counts sahi', allOk.checks.queue.running === 2 && allOk.checks.queue.waiting === 3)

  const dbDown = buildHealthReport({
    dbReadyState: 0, queueStats: {}, llmKeys: [{ status: 'active' }], now,
  })
  ok('health DB down = DIKKAT database', dbDown.status === 'DIKKAT' && dbDown.dikkat.includes('database'))

  const pingFail = buildHealthReport({
    dbReadyState: 1, dbPingOk: false, queueStats: {}, llmKeys: [{ status: 'active' }], now,
  })
  ok('health ping fail = database dikkat', pingFail.checks.database.status === 'dikkat')

  const stuck = buildHealthReport({
    dbReadyState: 1, dbPingOk: true,
    queueStats: { running: 1, waiting: 0, concurrency: 4, oldestRunningAgeMs: 20 * 60_000 },
    stuckJobCount: 1, llmKeys: [{ status: 'active' }], now,
  })
  ok('health atka job = queue dikkat', stuck.checks.queue.status === 'dikkat' && stuck.checks.queue.stuckJobs === 1)

  const noKey = buildHealthReport({ dbReadyState: 1, dbPingOk: true, queueStats: {}, llmKeys: [], now })
  ok('health key nahi = llm dikkat', noKey.checks.llm.status === 'dikkat' && noKey.checks.llm.configured === false)

  const llmFail = buildHealthReport({
    dbReadyState: 1, dbPingOk: true, queueStats: {},
    llmKeys: [{ status: 'active' }],
    lastLlmCall: { ok: false, at: new Date(now.getTime() - 60_000).toISOString(), code: 'HTTP_429' },
    now,
  })
  ok('health aakhri LLM call fail = llm dikkat', llmFail.checks.llm.status === 'dikkat')

  const llmOldFail = buildHealthReport({
    dbReadyState: 1, dbPingOk: true, queueStats: {},
    llmKeys: [{ status: 'active' }],
    lastLlmCall: { ok: false, at: new Date(now.getTime() - 60 * 60_000).toISOString(), code: 'HTTP_429' },
    now,
  })
  ok('health purani LLM fail par jhoothi dikkat nahi', llmOldFail.checks.llm.status === 'ok')
}

// ── 10) Health transition: record ek baar, theek par resolve ────────────────
{
  const recorded = [], resolvedCalls = []
  const recorder = createHealthTransitionRecorder({
    recordErrorFn: async (e) => { recorded.push(e) },
    resolveFn: async (step, code) => { resolvedCalls.push(`${step}:${code}`) },
  })
  const now = new Date()
  const down = buildHealthReport({ dbReadyState: 0, queueStats: {}, llmKeys: [], now })
  const up = buildHealthReport({
    dbReadyState: 1, dbPingOk: true, queueStats: {},
    llmKeys: [{ status: 'active' }], now,
  })
  await recorder.observe(down)
  await recorder.observe(down)
  await recorder.observe(down)
  ok('health dikkat record sirf transition par (3 probe = 2 record)',
    recorded.length === 2
    && recorded.some((e) => e.code === 'HEALTH_DB_DOWN')
    && recorded.some((e) => e.code === 'HEALTH_LLM_NOT_CONFIGURED'))
  await recorder.observe(up)
  ok('health theek hone par dono resolve',
    resolvedCalls.includes('database:HEALTH_DB_DOWN')
    && resolvedCalls.includes('llm:HEALTH_LLM_NOT_CONFIGURED'))
  await recorder.observe(up)
  ok('health ok rehne par koi extra record/resolve nahi',
    recorded.length === 2 && resolvedCalls.length === 2)
}

// ── 11) DB reconnect simulate: disconnect -> backoff -> wapas judna ─────────
{
  let readyState = 1
  let connectCalls = 0
  const timers = []
  const recorded = [], resolvedCalls = []
  let flushed = 0
  const manager = createDbReconnectManager({
    connect: async () => {
      connectCalls++
      if (connectCalls < 3) throw new Error('abhi bhi down')
      readyState = 1
    },
    getReadyState: () => readyState,
    recordErrorFn: async (e) => { recorded.push(e) },
    resolveFn: async (step, code) => { resolvedCalls.push(`${step}:${code}`) },
    flushFn: async () => { flushed++ },
    setTimeoutFn: (fn, ms) => { timers.push({ fn, ms }); return { unref() {} } },
    clearTimeoutFn: () => {},
    baseDelayMs: 2000,
    log: { warn() {}, log() {} },
  })
  readyState = 0
  manager.onDisconnected()
  ok('disconnect par DB_DISCONNECTED record', recorded.some((e) => e.code === 'DB_DISCONNECTED'))
  ok('reconnect pehla try 2s backoff par schedule', timers.length === 1 && timers[0].ms === 2000)
  await timers.shift().fn() // try 1 fail
  ok('reconnect fail par backoff dugna (4s)', timers.length === 1 && timers[0].ms === 4000)
  await timers.shift().fn() // try 2 fail
  ok('reconnect backoff badhta raha (8s)', timers.length === 1 && timers[0].ms === 8000)
  await timers.shift().fn() // try 3 success
  ok('DB wapas jud gaya (simulate)', readyState === 1 && connectCalls === 3)
  ok('wapas judne par flush + error groups resolve',
    flushed >= 1 && resolvedCalls.includes('database:DB_DISCONNECTED')
    && resolvedCalls.includes('database:HEALTH_DB_DOWN'))
  manager.stop()

  // connectWithRetry: 2 fail phir success; aur hamesha fail par throw
  let n = 0
  const sleeps = []
  await connectWithRetry(async () => { if (++n < 3) throw new Error('down') }, {
    sleep: async (ms) => { sleeps.push(ms) }, log: { warn() {} },
  })
  ok('startup connect retry backoff ke saath success', n === 3 && sleeps.join(',') === '2000,4000')
  let threw = false
  try {
    await connectWithRetry(async () => { throw new Error('down') }, {
      maxAttempts: 2, sleep: async () => {}, log: { warn() {} },
    })
  } catch { threw = true }
  ok('startup connect hamesha fail = throw (host restart karega)', threw)
}

// ── 12) Atka orphan job recovery + queue stuck detection ─────────────────────
{
  const now = new Date()
  const old = new Date(now.getTime() - 20 * 60_000)
  const fresh = new Date(now.getTime() - 60_000)
  const jobs = [
    { _id: 'orphan1', userId: oid(), status: 'running', updatedAt: old },
    { _id: 'orphan2', userId: oid(), status: 'queued', updatedAt: old },
    { _id: 'chalRaha', userId: oid(), status: 'running', updatedAt: old },
    { _id: 'naya', userId: oid(), status: 'running', updatedAt: fresh },
  ]
  const updates = []
  const fakeModel = {
    find: (q) => ({
      select: () => ({
        lean: async () => jobs.filter((j) => j.updatedAt < q.updatedAt.$lt),
      }),
    }),
    updateOne: async (filter, update) => { updates.push({ filter, update }) },
  }
  const fakeQueue = { positionOf: (id) => (id === 'chalRaha' ? 0 : -1) }
  const recorded = []
  const recovered = await recoverStuckJobs({
    jobModel: fakeModel, queue: fakeQueue, now,
    recordErrorFn: async (e) => { recorded.push(e) },
  })
  ok('orphan atke job recover hue (2)', recovered.length === 2)
  ok('chal raha + naya job haath nahi laga',
    !updates.some((u) => ['chalRaha', 'naya'].includes(u.filter._id)))
  ok('recover par failed + activeKey free',
    updates.every((u) => u.update.$set.status === 'failed' && u.update.$unset.activeKey === 1))
  ok('recover recordError JOB_STUCK_RECOVERED',
    recorded.length === 2 && recorded.every((e) => e.code === 'JOB_STUCK_RECOVERED'))

  const q = new ReportJobQueue({ concurrency: 1, maxWaiting: 5 })
  let release
  q.enqueue('jobA', () => new Promise((r) => { release = r }))
  await new Promise((r) => setTimeout(r, 20))
  ok('queue stats oldestRunningAge deta hai', q.stats().oldestRunningAgeMs >= 0 && q.stats().running === 1)
  ok('queue stuck detection threshold par',
    q.stuckRunningIds(0).includes('jobA') && q.stuckRunningIds(60_000).length === 0)
  release()
  await new Promise((r) => setTimeout(r, 20))
  ok('job khatm = runningSince saaf', q.stats().running === 0 && q.stuckRunningIds(0).length === 0)
}

// ── 13) Process kill -> supervisor apne aap restart (local asal test) ───────
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cgps-supervise-'))
  const heartbeat = path.join(tmp, 'heartbeat.txt')
  const stub = path.join(tmp, 'stub-server.js')
  fs.writeFileSync(stub, `
    import fs from 'node:fs'
    fs.appendFileSync(${JSON.stringify(heartbeat)}, process.pid + '\\n')
    setInterval(() => {}, 1000)
  `)
  const supervisor = spawn(process.execPath,
    ['scripts/supervise.js', process.execPath, stub],
    { cwd: path.join(process.cwd()), stdio: 'ignore' })
  const waitFor = async (fn, timeoutMs = 8000) => {
    const start = Date.now()
    while (Date.now() - start < timeoutMs) {
      if (fn()) return true
      await new Promise((r) => setTimeout(r, 100))
    }
    return false
  }
  const pids = () => (fs.existsSync(heartbeat)
    ? fs.readFileSync(heartbeat, 'utf8').trim().split('\n').filter(Boolean)
    : [])
  try {
    ok('supervisor: pehla process utha', await waitFor(() => pids().length >= 1))
    process.kill(Number(pids()[0]), 'SIGKILL')
    ok('supervisor: kill ke baad apne aap restart hua',
      await waitFor(() => pids().length >= 2) && pids()[1] !== pids()[0])
  } finally {
    supervisor.kill('SIGTERM')
    for (const pid of pids()) { try { process.kill(Number(pid), 'SIGKILL') } catch {} }
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}

console.log(`\nALL ${pass} PASS — error tracking + pooling + indexing + admin login guard + health/auto-recovery`)
process.exit(0)
