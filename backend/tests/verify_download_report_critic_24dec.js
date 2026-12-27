// Controllable defects + download-report critic tod-phod (24 Dec 2026).
// Local stand-in/unit proof only, 0 paid calls, not live GPT-OSS proof.
// Run: node --import ./tests/staging-register.mjs tests/verify_download_report_critic_24dec.js
import assert from 'node:assert/strict'
import { planDensityMetrics, candidateShapes, SIZE_BANDS } from '../agents/resume/bulletEngine/metricDensity.js'
import { checkRewrite } from '../agents/resume/validation/rewriteGuards.js'
import { planWeaves } from '../agents/resume/bulletEngine/weavePlanner.js'
import { computeAdminTriage } from '../agents/resume/validation/adminTriage.js'
import { buildActionPlan } from '../services/joinedBackend.js'
import { applyDynamicDiagnosisToReport } from '../services/dynamicDiagnosis/dynamicDiagnosisDirect.js'
import { repairJoinedWords, honestFocusNote } from '../utils/candidateText.js'
import { ensureOpenToWork } from '../agents/linkedin/linkedinSynthesis.js'

let pass = 0, fail = 0
const check = async (name, fn) => {
  try { await fn(); pass++; console.log('PASS', name) }
  catch (e) { fail++; console.log('FAIL', name, '-', e.message) }
}
const tinyViews = (t) => {
  const m = String(t).match(/(\d+)\s+(?:dashboard\s+)?views/i)
  return m && Number(m[1]) < 20
}

await check('defect1: dashboard_views band floor 20 at every level', () => {
  for (const lvl of ['entry', 'mid', 'senior']) {
    assert.ok(SIZE_BANDS.dashboard_views[lvl][0] >= 20, lvl)
  }
})

await check('defect1: dashboard bullet never plans tiny views (entry/mid/senior)', () => {
  for (const level of ['entry', 'mid', 'senior']) {
    const bullets = [
      { bulletId: 'b1', section: 'experience', company: 'PayerCo', isCurrentRole: true, addedMetrics: [],
        original: 'Delivered Python dashboards used in monthly business reviews with leadership',
        rewritten: 'Delivered Python dashboards used in monthly business reviews with leadership' },
      { bulletId: 'b2', section: 'experience', company: 'PayerCo', isCurrentRole: true, addedMetrics: [],
        original: 'Partnered with operations on reporting work', rewritten: 'Partnered with operations on reporting work' },
      { bulletId: 'b3', section: 'experience', company: 'PayerCo', isCurrentRole: true, addedMetrics: [],
        original: 'Supported analysts with ad hoc analysis', rewritten: 'Supported analysts with ad hoc analysis' },
    ]
    const planned = planDensityMetrics(bullets, { level, jdLabels: [] })
    for (const b of planned.bullets) assert.ok(!tinyViews(b.rewritten), `${level}: ${b.rewritten}`)
    for (const a of planned.added || []) assert.ok(!tinyViews(a.metric), `${level}: ${a.metric}`)
  }
})

await check('defect1: project dashboard shape has no tiny views candidate', () => {
  const shapes = candidateShapes(
    { bulletId: 'p1', section: 'projects', rewritten: 'Built a dashboard for tracking prompt experiments' }, {})
  for (const s of shapes) assert.ok(!tinyViews(JSON.stringify(s)), JSON.stringify(s))
})

const weaveCases = [
  ['HEDIS', 'Built payer reporting for claims and denial trends across Medicare plans'],
  ['A/B Testing', 'Analyzed payments funnel conversion for checkout experiments'],
  ['System Design', 'Built APIs and web applications with scalable architecture'],
  ['UAT', 'Wrote payer workflow requirements and process mapping for acceptance criteria'],
  ['Benefits Administration', 'Built onboarding dashboards for benefits and open enrollment'],
  ['HRIS', 'Built hiring and onboarding reporting for headcount tracking'],
  ['Demand Planning', 'Built inventory and replenishment reporting for SKU stock levels'],
]
await check('defect3: generic JD labels woven on anchored bullet pass skill-sense', () => {
  for (const [skill, original] of weaveCases) {
    const issues = checkRewrite({
      bullets: [{ bulletId: 'b1', company: 'Co', original,
        rewritten: `${original}, applying ${skill} in the work`, addedKeywords: [skill], addedMetrics: [] }],
      targetSkills: [skill],
      brief: { missingSkills: [{ skill }], skillsToProve: [] },
    }).issues
    const bad = issues.filter((i) => i.type === 'skill_no_sense')
    assert.equal(bad.length, 0, `${skill}: ${JSON.stringify(bad)}`)
  }
})

await check('defect3: named tool on generic bullet still blocked', () => {
  const issues = checkRewrite({
    bullets: [{ bulletId: 'b1', company: 'Co',
      original: 'Wrote SQL queries and Excel reports for operations',
      rewritten: 'Wrote SQL queries and Excel reports for operations using Snowflake',
      addedKeywords: ['Snowflake'], addedMetrics: [] }],
    targetSkills: ['Snowflake'],
    brief: { missingSkills: [{ skill: 'Snowflake' }], skillsToProve: [] },
  }).issues
  assert.ok(issues.some((i) => i.type === 'skill_no_sense'), JSON.stringify(issues))
})

await check('defect3: duplicate missing+claimed skill plans once, weave anchor kept', () => {
  const classified = [{
    bulletId: 'experience_0_b0', section: 'experience', roleTitle: 'HR Analyst',
    text: 'Built hiring and onboarding reporting for headcount tracking in Excel',
    provenSkills: ['Excel'],
  }, {
    bulletId: 'experience_0_b1', section: 'experience', roleTitle: 'HR Analyst',
    text: 'Partnered with recruiters on weekly pipeline updates', provenSkills: [],
  }]
  const out = planWeaves({
    classified,
    missingSkillsEvidence: [{ skill: 'HRIS', jdCount: 30, totalJds: 40, requiredCount: 25, tier: 'Core' }],
    skillsToProve: [{ skill: 'HRIS' }],
    jdSampleSize: 40,
  })
  const hris = (out.plans || out).filter((p) => p.skill === 'HRIS')
  assert.equal(hris.length, 1, JSON.stringify(hris))
  assert.equal(hris[0].lane, 'weave_anchor', JSON.stringify(hris[0]))
  assert.ok(hris[0].anchorBulletId, 'anchor kept')
})

await check('defect4: action title dedupes invented_title with count', () => {
  const plan = buildActionPlan({
    diagnosis: null, resume: {}, answers: {}, keywordAlignment: {},
    linkedin: { dataAvailable: true, scoreReason: 'false claims',
      truthIssues: [{ type: 'invented_title' }, { type: 'invented_title' }, { type: 'date_mismatch' }] },
  })
  const all = [...plan.priorityActions, ...plan.laterActions].map((a) => a.title).join(' | ')
  assert.ok(all.includes('invented_title x2'), all)
  assert.ok(!/invented_title, invented_title/.test(all), all)
  assert.ok(plan.priorityActions.length <= 3, 'action cap 3')
})

await check('triage: routine suggested metrics alone need no admin review, checklist yes', () => {
  const t = computeAdminTriage({ adminFlags: [{ kind: 'suggested_metric' }, { kind: 'jd_weave_code_fallback' }] })
  assert.equal(t.priority, 'routine')
  assert.equal(t.needsAdminReview, false)
  assert.equal(t.adminSendChecklistRequired, true)
})

await check('triage: echo/critic unresolved = review, guard error/degraded = urgent, score orders', () => {
  const review = computeAdminTriage({ deterministicIssues: [{ type: 'echo_rewrite' }], criticUnresolved: true })
  const urgent = computeAdminTriage({ guardErrors: [{ type: 'x' }] })
  const degraded = computeAdminTriage({ degraded: true })
  assert.equal(review.priority, 'review'); assert.equal(review.needsAdminReview, true)
  assert.equal(urgent.priority, 'urgent'); assert.equal(degraded.priority, 'urgent')
  assert.ok(degraded.score > urgent.score && urgent.score > review.score,
    `${degraded.score} ${urgent.score} ${review.score}`)
})

await check('critic veto1: phase derives from diagnosis stage, old phase cannot contradict', () => {
  const report = { phase: { id: 1, name: 'Phase 1: Resume -> Screen' }, primary_bottleneck: { title: 'old' } }
  applyDynamicDiagnosisToReport(report, {
    status: 'SUCCESS',
    diagnosis: {
      bottleneck: { title: 'Calls not turning into technical rounds', stage: 'screening', summary: 's' },
      primaryCause: { statement: 'cause', mechanism: 'mech' },
      alternativeCause: { whatWouldConfirm: 'x' },
      commentResponse: '', firstTest: { action: 'a', timeframeDays: 7, successSignal: 's', failureSignal: 'f' },
      unknowns: [],
    },
  })
  assert.equal(report.phase.id, 2, JSON.stringify(report.phase))
  assert.equal(report.phase.shortName, 'Screen -> Tech')
  assert.equal(report.primary_bottleneck.stage, 'screening')
})

await check('critic: joined words repaired, internal field names never render', () => {
  const out = repairJoinedWords('handson supplychain demandforecast analysthours PythonSQLAirflow dataquality selfservice starschema PySparkSQL 10Mrow Power/BI fastmoving datadriven missingCoreMarketKeywords')
  for (const bad of ['supplychain', 'demandforecast', 'analysthours', 'PythonSQLAirflow', 'dataquality', 'starschema', 'missingCoreMarketKeywords']) {
    assert.ok(!out.includes(bad), `${bad} in: ${out}`)
  }
  assert.ok(out.includes('supply chain') && out.includes('Power BI'), out)
})

await check('critic: focus line cannot claim a metric that was not added', () => {
  const note = honestFocusNote({
    focusNote: 'Added defectrate metric and woven target keywords.',
    original: 'Kept post-release defects low after releases',
    rewritten: 'Kept post-release defects low after releases through careful checks',
    addedMetrics: [], addedKeywords: [],
  })
  assert.ok(!/added .*metric/i.test(note), note)
  const honest = honestFocusNote({
    focusNote: 'Added effort-saving metric.',
    original: 'Automated weekly reporting for operations',
    rewritten: 'Automated weekly reporting for operations, saving about 6 analyst hours a week',
    addedMetrics: ['about 6 analyst hours a week'], addedKeywords: [],
  })
  assert.ok(/metric/i.test(honest), honest)
})

await check('critic veto4: every headline gets Open to Work within 220 chars', () => {
  const h = ensureOpenToWork('Data Analyst | Python, SQL, Airflow | supplychain dashboards and demandforecast reporting for operations teams')
  assert.ok(h.includes('Open to Work'), h)
  assert.ok(h.length <= 220, String(h.length))
  assert.ok(!h.includes('supplychain'), h)
})

console.log(`\n${pass} pass / ${fail} fail`)
process.exit(fail ? 1 : 0)
