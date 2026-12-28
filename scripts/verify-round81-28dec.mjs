// Round81 proof — 28 Dec bache checks (no paid, no push).
// Run: node scripts/verify-round81-28dec.mjs
import { readFileSync } from 'node:fs'
import { buildAdminUpdatedResume } from '../backend/utils/adminUpdatedResume.js'
import { syncRewritesForCandidateRead } from '../backend/utils/unlockedQualityFixes.js'

let pass = 0, fail = 0
const check = (name, cond, detail = '') => {
  if (cond) { pass += 1; console.log(`PASS ${name}`) }
  else { fail += 1; console.log(`FAIL ${name} ${detail}`) }
}
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')

// (3) Candidate rewrites: purana report audit rewrite-null, full list mein text
{
  const old = {
    allBulletRewrites: [{ bulletId: 'b1', original: 'Built dashboards.', proposedRewrite: 'Built SQL dashboards for 12 stakeholders.', addedMetrics: [] }],
    resume_agent: { dashboard: { bulletAudit: [{ bulletId: 'b1', original: 'Built dashboards.', rewrite: null }] } },
  }
  const synced = syncRewritesForCandidateRead(old)
  check('(3) candidate audit rewrite full list se sync',
    synced.resume_agent.dashboard.bulletAudit[0].rewrite === 'Built SQL dashboards for 12 stakeholders.')
  check('(3) stored report mutate nahi hua', old.resume_agent.dashboard.bulletAudit[0].rewrite === null)
  const ctrl = read('backend/controllers/assessmentController.js')
  check('(3) getReport+public unlocked-only sync wired',
    (ctrl.match(/syncRewritesForCandidateRead/g) || []).length >= 3 &&
    ctrl.includes('(!teaserModeEnabled || reportUnlocked)'))
  const fe = read('src/components/report/ResumeDeepDiagnosis.jsx')
  check('(3) FE memo deps mein allBulletRewrites', fe.includes('resumeAgent?.allBulletRewrites,\n    resumeAgent?.fullBulletRewrites,'))
}

// (4) Invented metrics preview guard
{
  const r = buildAdminUpdatedResume({
    canonical: { experiences: [{ company: 'X', bullets: [
      { id: 'b1', text: 'Built dashboards for the team.' },
      { id: 'b2', text: 'Automated weekly reports.' },
      { id: 'b3', text: 'Cleaned data pipelines.' },
    ] }] },
    rewrites: [
      { bulletId: 'b1', original: 'Built dashboards for the team.', proposedRewrite: 'Built dashboards, cutting reporting time by 87%.', addedMetrics: [] },
      { bulletId: 'b2', original: 'Automated weekly reports.', proposedRewrite: 'Automated weekly reports, saving 3 hours a week.', addedMetrics: ['3 hours a week'], metricStatus: 'suggested_unverified', metricBasis: 'Manual weekly report took half a day to compile' },
      { bulletId: 'b3', original: 'Cleaned data pipelines.', proposedRewrite: 'Cleaned data pipelines for the team.', addedMetrics: ['95% reduction'], metricStatus: 'suggested_unverified' },
    ],
  })
  const [b1, b2, b3] = r.experience[0].bullets
  check('(4) undeclared invented 87% preview se bahar, original wapas',
    !b1.text.includes('87%') && b1.inventedMetricBlocked === true)
  check('(4) declared suggested+basis metric preview mein hai',
    b2.text.includes('3 hours') && b2.metricStatus === 'suggested_unverified')
  check('(4) basis-less 95% weave se bhi nahi ghusa', !b3.text.includes('95%') && b3.addedMetrics.length === 0)
  check('(4) verdict invented list deta hai', r.sendReadyVerdict.inventedMetricsBlocked.length === 1)
}

// (1)(2) backend mapping/stage
{
  const ctrl = read('backend/controllers/adminLeadController.js')
  check('(1) dossier flat visa/funnel aliases', ctrl.includes("visaStatus: ans.visa") && ctrl.includes('recruiterScreens: f90.recruiterScreens'))
  check('(2) stats follow_up/unlocked gin-te hain', ctrl.includes('follow_up: 0') && ctrl.includes('unlocked: 0'))
  check('(2) stage filter canonical pipelineStage', ctrl.includes("{ pipelineStage: stageStr }"))
  const ac = read('backend/controllers/assessmentController.js')
  check('(2) re-submit leadPipeline preserve', ac.includes('sanitizedAnswers.leadPipeline = user.answers.leadPipeline'))
}

// (5) Phone floating stack sizes/positions
{
  const dash = read('src/components/report/ReportDashboard.jsx')
  const fb = read('src/components/common/FeedbackWidget.jsx')
  const mascot = read('src/components/report/CraftureLivingCopilot.jsx')
  check('(5) coupon phone chhota pill feedback ke upar',
    dash.includes('bottom-[calc(3.75rem+env(safe-area-inset-bottom))]') && dash.includes('min-h-[36px] sm:min-h-[44px]'))
  check('(5) feedback phone icon-only 36px', fb.includes('min-h-[36px]') && fb.includes('hidden sm:inline">Feedback'))
  check('(5) mascot phone 52px', mascot.includes('w-[52px] h-[52px] sm:w-[148px]'))
  check('(5) main bottom padding floating stack se zyada', dash.includes('pb-[calc(9rem+env(safe-area-inset-bottom))]'))
}

// (6) Duplicate PDF: report PDF button sirf ek (StickyReportNav)
{
  const files = ['src/components/report/ReportDashboard.jsx', 'src/components/report/StickyReportNav.jsx',
    'src/components/report/FinalNextAction.jsx', 'src/components/report/ReportBottomNav.jsx']
  const hits = files.map((f) => (read(f).match(/downloadFullVisualReport/g) || []).length)
  check('(6) downloadFullVisualReport sirf StickyReportNav mein ek baar',
    hits[1] === 2 && hits[0] === 0 && hits[2] === 0 && hits[3] === 0, JSON.stringify(hits))
  const nav = read('src/components/report/StickyReportNav.jsx')
  check('(6) ek hi PDF button (Preview/Full label switch)', (nav.match(/handleDownloadPdf/g) || []).length === 2)
}

// (7) Share button wapas
{
  const nav = read('src/components/report/StickyReportNav.jsx')
  const dash = read('src/components/report/ReportDashboard.jsx')
  check('(7) share button + native share/clipboard fallback',
    nav.includes('Share report') && nav.includes('navigator.share') && nav.includes('navigator.clipboard.writeText'))
  check('(7) share link /report/:id + id dashboard se',
    nav.includes('/report/${encodeURIComponent(id)}') && dash.includes('shareReportId={sharedReportId || userId'))
}

console.log(`\nROUND81 ${pass}/${pass + fail} PASS`)
process.exit(fail ? 1 : 0)
