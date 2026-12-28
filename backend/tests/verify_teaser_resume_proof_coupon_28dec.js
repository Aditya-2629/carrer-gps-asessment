/**
 * Teaser resume proof + coupon permanent unlock (28 Dec 2026 live).
 * Run: node backend/tests/verify_teaser_resume_proof_coupon_28dec.js
 * Locked resume khaali lagta tha (original bullets/role/summary/skill
 * naam sab lock); coupon unlock ke baad pipeline stage 'new' rehta
 * tha. Zero paid, zero DB.
 */
import assert from 'node:assert'
import { redactReportForTeaser } from '../utils/teaserRedactor.js'
import { createAccessCodeService } from '../services/accessCodeService.js'

let n = 0
const ok = (c, m) => { assert(c, m); n++; console.log('ok', n, m) }
const teaser = (r) => redactReportForTeaser(r, { teaserModeEnabled: true, reportUnlocked: false })

const report = {
  canonicalNumbers: { overall: 69, resume: 68, bullets: { total: 28, quantified: 13, helping: 11, hurting: 17 } },
  resume_agent: {
    score: 68,
    candidateSnapshot: { name: 'Test Candidate', currentRole: 'Senior Full Stack Software Developer', yearsExperience: 6 },
    dashboard: {
      sectionAudit: {
        headerAndContact: { score10: 9, label: 'Header' },
        experience: { score10: 4, label: 'Experience', whatsHurting: 'HURT_TEXT', requiredImprovement: 'FIX_LOCKED' },
      },
      bulletAudit: Array.from({ length: 28 }, (_, i) => ({
        bulletId: `b${i}`, original: `ORIGINAL_BULLET_${i} did work 30%`,
        rewrite: `REWRITE_${i}`, verdict: 'hurting', hasQuantifier: i < 13,
      })),
      keywordAlignment: {
        matchPercent: 78,
        missingMarketSkillsRanked: [
          { keyword: 'MissA', percentage: 40 }, { keyword: 'MissB' },
          { keyword: 'MissC' }, { keyword: 'MissD' },
        ],
      },
      summaryOptimization: { currentSummary: 'ORIGINAL_SUMMARY_TEXT', rewrittenSummary: 'SUMMARY_REWRITE_LOCKED' },
    },
    strengths: ['STRENGTH_ONE'],
  },
}
const t = teaser(report)
const ra = t.resume_agent
const flat = JSON.stringify(t)
ok(ra.candidateSnapshot.currentRole === 'Senior Full Stack Software Developer' &&
   ra.candidateSnapshot.name === 'Test Candidate', 'teaser current role + naam salamat')
ok(ra.dashboard.summaryOptimization.currentSummary === 'ORIGINAL_SUMMARY_TEXT' &&
   !flat.includes('SUMMARY_REWRITE_LOCKED'), 'apni summary visible, rewrite locked')
ok(ra.dashboard.sectionAudit.experience.whatsHurting === 'HURT_TEXT' &&
   !flat.includes('FIX_LOCKED'), 'diagnosis visible, required-fix locked')
const ba = ra.dashboard.bulletAudit
ok(ba.filter((b) => b.original).length >= 10 && ba.filter((b) => b.locked).length >= 10,
  'visible bullets ke original text salamat, baaki locked')
ok(ba[0].original.includes('ORIGINAL_BULLET_0'), 'pehla original bullet teaser mein padh sakte hain')
const ka = ra.dashboard.keywordAlignment
ok(ka.matchPercent === 78 && ka.missingMarketSkillsRanked[0].keyword === 'MissA' &&
   ka.lockedMissingCount === 2 && !flat.includes('MissC'),
  'keyword match + aadhe skill naam visible, tail locked')
ok(t.canonicalNumbers.bullets.total === 28, 'canonical numbers teaser mein wahi')
ok(!flat.includes('REWRITE_27'), 'locked bullet rewrite leak nahi')

// Coupon redeem: permanent unlock + pipeline stage unlocked
{
  const user = {
    _id: 'user1', email: 't@example.com', isVerified: true,
    reportUnlocked: false, pipelineStage: 'new',
    aiReport: { resume_agent: {} },
    save: async () => {},
    markModified: () => {},
  }
  const code = { _id: 'c1', code: 'ABC123', status: 'active', batchLabel: 'test' }
  const store = {
    find: async () => [], count: async () => 0, insertMany: async (d) => d,
    findOneAndUpdate: async () => ({ ...code, status: 'redeemed' }),
    findOne: async () => code, findById: async () => code,
    updateOne: async () => ({}), findUserById: async () => user,
    isValidId: () => true,
  }
  const svc = createAccessCodeService(store)
  const res = await svc.redeem({ userId: 'user1', code: 'ABC123', ip: '127.0.0.1' })
  ok(res.status === 200 && user.reportUnlocked === true && user.accessGrant?.source === 'coupon',
    'coupon redeem permanent unlock DB fields')
  ok(user.pipelineStage === 'unlocked', 'pipeline stage unlocked (new nahi rehta)')
  ok(res.body.report.reportUnlocked === true && res.body.report.__teaserRedacted === false,
    'redeem report unlocked flag ke saath')
}

console.log(`PASS ${n}/${n}`)
