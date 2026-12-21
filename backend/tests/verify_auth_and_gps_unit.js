/**
 * Real unit tests for auth token separation (C1), share-token hashing
 * (H8) and computeCareerGpsScore renormalization (H2).
 *
 * Run: node backend/tests/verify_auth_and_gps_unit.js
 *
 * Unlike verify_critic_fixes.js this imports existing backend modules
 * (adminAuth / userAuth / assessmentAgent), so run it in the normal
 * backend environment where dependencies are installed.
 */

// Secrets must be set before importing the auth modules. Deliberately do
// NOT set USER_SESSION_SECRET: the candidate-token path must derive a
// separate key and must never produce an admin-valid token.
process.env.ADMIN_SESSION_SECRET = 'test-admin-secret-for-unit-tests'
process.env.ADMIN_EMAIL = 'admin@example.com'
process.env.ADMIN_PASSWORD = 'test-admin-password'
delete process.env.USER_SESSION_SECRET

import crypto from 'node:crypto'
import { adminLogin, verifyAdminToken } from '../utils/adminAuth.js'
import { generateUserToken, verifyUserToken } from '../utils/userAuth.js'
import {
  rotateReportShareToken,
  ensureReportShareToken,
  isValidReportShareToken,
  buildReportShareUrl,
} from '../utils/reportShareToken.js'
import { computeCareerGpsScore } from '../agents/assessment/assessmentAgent.js'

let passed = 0
let failed = 0
function check(name, condition, detail = '') {
  if (condition) { passed += 1; console.log(`  PASS ${name}`) }
  else { failed += 1; console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`) }
}

// ── C1: candidate token can never be an admin token ─────────────────────
const candidateToken = generateUserToken('507f1f77bcf86cd799439011')
check('C1 candidate token verifies as user', verifyUserToken(candidateToken).valid === true)
check('C1 candidate token does NOT verify as admin', verifyAdminToken(candidateToken).valid === false)

const adminToken = adminLogin('admin@example.com', 'test-admin-password')
check('C1 admin login still works', typeof adminToken === 'string' && verifyAdminToken(adminToken).valid === true)
check('C1 admin token does NOT verify as user', verifyUserToken(adminToken).valid === false)
check('C1 wrong admin password rejected', adminLogin('admin@example.com', 'wrong') === null)

// Forged: signed with the real admin secret but role=user / wrong email.
function forge(payload, secret) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url')
  return `${body}.${sig}`
}
const forgedUserRole = forge(
  { role: 'user', userId: '507f1f77bcf86cd799439011', exp: Date.now() + 60000 },
  process.env.ADMIN_SESSION_SECRET
)
check('C1 admin-secret-signed user-role token rejected as admin', verifyAdminToken(forgedUserRole).valid === false)
const forgedWrongEmail = forge(
  { role: 'admin', email: 'attacker@example.com', exp: Date.now() + 60000 },
  process.env.ADMIN_SESSION_SECRET
)
check('C1 admin-role token with wrong email rejected', verifyAdminToken(forgedWrongEmail).valid === false)

// ── H8: share token hashed at rest, expiry, rotation ────────────────────
{
  const user = { _id: '507f1f77bcf86cd799439011', save: async () => {} }
  const token = await ensureReportShareToken(user)
  check('H8 plaintext not stored on persisted fields', user.reportShareToken === null && !JSON.stringify({ h: user.reportShareTokenHash }).includes(token))
  check('H8 hash stored and validates', typeof user.reportShareTokenHash === 'string' && isValidReportShareToken(user, token))
  check('H8 wrong token rejected', !isValidReportShareToken(user, 'deadbeef'.repeat(6)))
  check('H8 link carries token', buildReportShareUrl('https://example.com/', user).includes(`?t=${token}`))

  const oldToken = token
  delete user._reportShareTokenPlaintext // simulate DB reload
  const rotated = await ensureReportShareToken(user)
  check('H8 rotation on reload issues new token', rotated !== oldToken && isValidReportShareToken(user, rotated))
  check('H8 old link stops working after rotation', !isValidReportShareToken(user, oldToken))

  user.reportShareTokenExpiresAt = new Date(Date.now() - 1000)
  check('H8 expired token rejected', !isValidReportShareToken(user, rotated))

  const failingUser = { _id: 'x', save: async () => { throw new Error('db down') } }
  let threw = false
  try { await ensureReportShareToken(failingUser) } catch (_e) { threw = true }
  check('H8 save failure throws instead of issuing dead link', threw)
  check('H8 rotate sets 90-day expiry', (() => {
    const u = {}
    rotateReportShareToken(u)
    const days = (new Date(u.reportShareTokenExpiresAt) - Date.now()) / 86400000
    return days > 89 && days <= 90
  })())
}

// ── H2: GPS renormalization ─────────────────────────────────────────────
{
  const strongAnswers = {
    targetedMatchPct: '80% Highly targeted',
    searchMethods: ['Career Pages / Direct ATS', 'Referrals', 'Recruiter Outreach'],
    outreach: '25/week',
    referralsMonth: '10+',
    apps30d: 100,
    recruiterScreens: 20,
    funnel90d: { technicalRounds: 15, finalRounds: 8, offers: 2 },
  }
  const noLinkedin = computeCareerGpsScore({
    answers: strongAnswers,
    resumeAgent: { dashboard: { score: 100 } },
    linkedinAgent: { dataAvailable: false, score: null },
  })
  check('H2 no-LinkedIn GPS renormalizes (not capped at 75)', noLinkedin.gps_score > 75, `gps=${noLinkedin.gps_score}`)
  check('H2 coverage/partial labelled', noLinkedin.scoreCoverage === 0.75 && noLinkedin.isPartialScore === true)
  check('H2 LinkedIn pillar score null', noLinkedin.four_pillars.linkedin.score === null)
  check('H2 unavailable pillars listed', noLinkedin.unavailablePillars.includes('linkedin'))

  const inferred = computeCareerGpsScore({
    answers: strongAnswers,
    resumeAgent: { dashboard: { score: 100 } },
    linkedinAgent: { dataAvailable: true, inferredFromResume: true, score: 90 },
  })
  check('M3 inferred LinkedIn treated unavailable in GPS', inferred.four_pillars.linkedin.score === null)
}

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
