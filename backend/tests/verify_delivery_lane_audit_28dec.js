/**
 * Delivery-lane audit (28 Dec): preview full-read, stale report,
 * cross-lane duplicate generation, coupon stale refuse, funnel
 * string counts, DOCX one-source, admin held visibility.
 * Pure logic + wiring assertions. No paid calls, no DB.
 */
import fs from 'node:fs'
import assert from 'node:assert'
import { acquirePaidLane, holdGeneration, releaseGeneration, isGenerationRunning, _resetPaidLanesForTest } from '../utils/paidLaneGuard.js'
import { createAccessCodeService } from '../services/accessCodeService.js'
import { computeCanonicalFunnel, CANONICAL_SCORE_SELECT, finalBulletList } from '../utils/unlockedQualityFixes.js'
import { leadV2Flags, extractShipGate } from '../services/adminV2View.js'

let pass = 0
const ok = (name, cond) => { assert(cond, name); pass++; console.log('PASS', name) }
const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')

// Cross-lane duplicate generation: job hold blocks direct lane and vice versa.
_resetPaidLanesForTest()
ok('job hold acquired', holdGeneration('u1', 'job1') === true)
ok('second holder rejected', holdGeneration('u1', 'job2') === false)
ok('direct lane blocked by job hold', acquirePaidLane('generation', 'u1', { maxPerHour: 5, maxConcurrent: 1 }).allowed === false)
ok('isGenerationRunning sees hold', isGenerationRunning('u1') === true)
releaseGeneration('u1', 'job2')
ok('wrong holder cannot release', isGenerationRunning('u1') === true)
releaseGeneration('u1', 'job1')
const direct = acquirePaidLane('generation', 'u1', { maxPerHour: 5, maxConcurrent: 1 })
ok('direct lane acquires after release', direct.allowed === true)
ok('job lane sees direct running', isGenerationRunning('u1') === true)
direct.release()
ok('all clear after direct release', isGenerationRunning('u1') === false)

// Coupon on stale report: refused, code not consumed.
const codeDoc = { _id: 'c1', code: 'ABC234', status: 'active', expiresAt: null, batchLabel: 'T' }
const staleUser = {
  _id: '507f1f77bcf86cd799439011', email: 'a@b.c', isVerified: true,
  reportUnlocked: false, aiReport: { score: 50 }, reportStaleAt: new Date(),
  save: async () => {}, markModified: () => {},
}
let consumed = false
const svc = createAccessCodeService({
  isValidId: () => true,
  findUserById: async () => staleUser,
  findOneAndUpdate: async () => { consumed = true; return codeDoc },
  findOne: async () => codeDoc,
  updateOne: async () => {},
  find: async () => [], count: async () => 0, insertMany: async () => [], findById: async () => codeDoc,
})
const redeem = await svc.redeem({ userId: staleUser._id, code: 'ABC234', ip: '1.2.3.4' })
ok('coupon stale refused 409 REPORT_STALE', redeem.status === 409 && redeem.body.code === 'REPORT_STALE')
ok('coupon not consumed on stale', consumed === false && staleUser.reportUnlocked === false)

// Funnel: numeric-string answers stamp same as numbers.
const funnel = computeCanonicalFunnel({ user_answers: { funnel90d: { applications90d: '120', recruiterScreens: '6', technicalRounds: '2' } } })
ok('funnel string counts preserved', funnel.applications90d === 120 && funnel.recruiterScreens === 6 && funnel.technicalRounds === 2)
ok('funnel garbage still zero', computeCanonicalFunnel({ user_answers: { applications90d: 'abc' } }).applications90d === 0)

// Canonical select carries every recompute input.
for (const p of ['aiReport.resume_agent.dashboard.score', 'aiReport.linkedin_agent.score', 'aiReport.career_health_score', 'aiReport.heroScore'])
  ok(`canonical select has ${p}`, CANONICAL_SCORE_SELECT.includes(p))

// DOCX one-source: merged list carries rewrite only in allBulletRewrites.
const merged = finalBulletList({
  allBulletRewrites: [{ bulletId: 'b1', original: 'Built APIs', proposedRewrite: 'Built APIs for 40k users' }],
  resume_agent: { dashboard: { bulletAudit: [{ bulletId: 'b1', original: 'Built APIs', rewrite: null, verdict: 'hurting' }] } },
})
ok('merged bullet carries writer text + verdict', merged.length === 1 && /40k/.test(merged[0].rewrite || merged[0].proposedRewrite) && merged[0].verdict === 'hurting')
ok('docx service reads merged list', read('../services/docxResumeService.js').includes('finalBulletList(user?.aiReport'))

// Admin flags: stale + held visible from mirrors.
const flags = leadV2Flags({ reportStaleAt: new Date(), aiReport: { qualityGate: { shipGate: { reasons: ['invented_skill'] } } } })
ok('lead flags stale', flags.reportStale === true)
ok('lead flags held from qualityGate mirror', flags.resumeHeld === true && flags.needsAdminReview === true && flags.reportShips === true)
ok('small fault flagged not held', extractShipGate({ shipGate: { reasons: ['tense'] } }).resumeHeld === false)

// Wiring: preview full-read, stale reads, deliver/unlock stale block, admin UI badges.
const assessment = read('../controllers/assessmentController.js')
ok('preview/admin full read wired', assessment.includes('candidateReportUnlocked || isAdminRead'))
ok('candidate stale read withheld', assessment.includes('user.reportStaleAt && !isAdminRead'))
ok('saveAnswers marks stale', assessment.includes('if (user.aiReport) user.reportStaleAt = new Date()'))
const lead = read('../controllers/adminLeadController.js')
ok('deliver/unlock stale block wired', (lead.match(/REPORT_STALE/g) || []).length >= 2)
ok('lead select shipGate mirrors', lead.includes('aiReport.resume_agent.rewriteQualityGate.shipGate'))
const job = read('../routes/reportJobRoutes.js')
ok('job cross-lane 409 wired', job.includes('GENERATION_IN_PROGRESS'))
ok('job cross-lane reuse wired', job.includes('user.reportProfileHash'))
const adminUi = fs.readFileSync(new URL('../../../overnight-round80-admin-28dec/src/pages/CandidatesCRMPage.jsx', import.meta.url), 'utf8')
const dossierUi = fs.readFileSync(new URL('../../../overnight-round80-admin-28dec/src/components/crm/CandidateDossierDrawer.jsx', import.meta.url), 'utf8')
ok('admin CRM held badge', adminUi.includes('Resume/prep held'))
ok('admin dossier held+stale badges', dossierUi.includes('Resume/prep held') && dossierUi.includes('previous report'))
const api = read('../../src/lib/api.js')
ok('no invented 50/60 score defaults', !/ats_score \?\? 50|career_health_score\) \?\? 60/.test(api))

console.log(`\ndelivery-lane-audit: ${pass} pass, 0 fail`)
