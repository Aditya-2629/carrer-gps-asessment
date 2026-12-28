// Diagnosis decoupled from synthesis (28 Dec): synthesis stub 1500ms,
// LinkedIn 100ms; diagnosis must start before synthesis ends but
// after LinkedIn lane. Derived from verify_parallel_timing_28dec.
// Run: node --import ./tests/staging-register.mjs tests/verify_diagnosis_decoupled_28dec.js
// Production generateReportBundle composition test with stand-ins.
// Shape/code proof ONLY: every LLM lane is a deterministic local stand-in
// injected through params seams; production llmGateway must never be
// reached. This is NOT live GPT-OSS proof and says nothing about live
// model quality. 0 paid calls.
// Run: node --import ./tests/staging-register.mjs tests/verify_report_bundle_standin.js
import assert from 'node:assert/strict'
import { generateReportBundle } from '../services/reportGeneration.js'
import { standinGenerate as diagStandin } from '/home/hatch/workspace/v2-staging-24dec/teamC-rerun/standin-diagnosis.mjs'

const calls = []
const rec = (lane) => calls.push(lane)

const resumeJson = {
  candidate: { name: 'Bundle Candidate', email: 'bundle@example.com' },
  targetRole: 'Healthcare Data Analyst',
  totalExperienceYears: 4,
  summary: 'Healthcare data analyst working with SQL and Python reporting for payer operations.',
  skills: ['SQL', 'Python', 'Excel', 'Tableau'],
  experiences: [{
    title: 'Healthcare Data Analyst', company: 'PayerCo', dates: '2022-01 - Present',
    bullets: [
      'Delivered Python dashboards used in monthly business reviews with leadership',
      'Built payer reporting for claims and denial trends across Medicare plans',
      'Wrote SQL queries to reconcile claims data for operations reviews',
      'Partnered with operations on reporting definitions and data quality checks',
    ],
  }, {
    title: 'Junior Data Analyst', company: 'ClinicCo', dates: '2020-01 - 2021-12',
    bullets: ['Maintained Excel trackers for the team', 'Supported SQL reporting for managers on ad hoc requests'],
  }],
  projects: [{ title: 'Claims Portfolio Project', dates: '2023', bullets: ['Built a Python project analysing public claims data end to end'] }],
  education: ['B.Tech, Example University, 2019'],
  certifications: [], achievements: [], languages: ['English'],
  links: [{ label: 'Portfolio', url: 'https://example.com/bundle' }],
}
const answers = {
  targetRole: 'Healthcare Data Analyst', experienceYears: 4, visa: 'OPT',
  applications90d: 600, recruiterScreens: 60, technicalRounds: 3, finalRounds: 0, offers: 0,
  funnel90d: { applications90d: 600, recruiterScreens: 60, technicalRounds: 3, finalRounds: 0, offers: 0 },
  linkedin: 'https://www.linkedin.com/in/bundle-candidate',
  frustration: { note: 'Calls aate hain par technical round nahi banta' },
}
const linkedinData = {
  fullName: 'Bundle Candidate', url: 'https://www.linkedin.com/in/bundle-candidate',
  headline: 'Healthcare Data Analyst | SQL, Python | Open to Work',
  about: 'Healthcare data analyst with 4 years in payer reporting. I build SQL and Python reporting that stakeholders use in weekly reviews, with definitions documented clearly.',
  location: 'Austin, Texas, United States',
  skills: ['SQL', 'Python', 'Excel', 'Tableau', 'Data Analysis', 'Reporting'],
  experiences: [{ title: 'Healthcare Data Analyst', company: 'PayerCo', startDate: '2022-01', endDate: 'Present', description: 'Payer reporting for claims and denial trends.' }],
  education: [{ school: 'Example University', degree: 'B.Tech', dates: '2015 - 2019' }],
  connectionsCount: 900,
}
const marketData = {
  status: 'available', sampleSize: 42,
  marketProfile: {
    sampleSize: 42,
    skills: [
      { skill: 'SQL', jdCount: 38, tier: 'Core' }, { skill: 'Python', jdCount: 34, tier: 'Core' },
      { skill: 'HEDIS', jdCount: 28, tier: 'Core' }, { skill: 'Tableau', jdCount: 26, tier: 'Supporting' },
      { skill: 'Excel', jdCount: 24, tier: 'Supporting' }, { skill: 'dbt', jdCount: 18, tier: 'Supporting' },
    ],
    jobs: [],
  },
}

const sleep=(ms)=>new Promise(r=>setTimeout(r,ms))
const tLane={};const mark=(n)=>{tLane[n]=Date.now()}
const synthesisGenerateFn = async () => { mark('synthesis_start'); await sleep(1500); mark('synthesis_end')
  rec('synthesis')
  return { text: JSON.stringify({
    executiveSummary: 'Calls are coming but technical rounds are not. The resume proof and keyword evidence need work first.',
    primary_bottleneck: { title: 'Calls not turning into technical rounds', stage: 'screening', summary: '60 screens became 3 technical rounds.' },
    bulletRewrites: [], strategicRoadmap: [], targetFit: {}, seniorityAudit: {}, whatToTrim: [],
    top_priorities: [{ title: 'Prove HEDIS-adjacent payer work in dated bullets', action: 'Use the suggested rewrites and check each number.', why: 'JD demand.' }],
    critical_issues: [{ title: 'Thin metric proof', diagnosis: 'Few bullets carry numbers.' }],
  }), provider: 'local-standin', actualModel: 'standin-labelled' }
}
const actionPlanGenerateFn = async () => { mark('action_start'); await sleep(200); mark('action_end')
  rec('action_plan')
  const day = (n) => ({ day: n, title: `Day ${n} focus`, action: 'Work on the first priority only.',
    steps: ['Open the suggested rewrites and check each suggested number against your real work.',
      'Swap in your actual number where it differs and note the basis.',
      'Practise explaining one bullet out loud in two minutes.'],
    deliverable: 'Checked bullet list', metricTarget: 'Numbers checked' })
  return { text: JSON.stringify({
    priorityActions: [{ title: 'Prove payer reporting proof', whatToDo: 'Check suggested numbers.', whyItMatters: 'Screens stall.' }],
    sevenDayQuickPlan: [1, 2, 3, 4, 5, 6, 7].map(day),
    milestonePathway: [
      { stage: '30 Days', goal: 'Apply with checked resume', deliverable: 'Checked resume', successSignal: 'More technical rounds' },
      { stage: '60 Days', goal: 'Technical practice', deliverable: 'Story bank', successSignal: 'Panel confidence' },
      { stage: '90 Days', goal: 'Final round prep', deliverable: 'Offer prep', successSignal: 'Final rounds' },
    ],
  }), provider: 'local-standin', actualModel: 'standin-labelled' }
}
let writerCalls=0
const writerGenerateFn = async (params) => { if(!writerCalls){mark('writer_start'); await sleep(800); mark('writer_end')} writerCalls++
  rec('writer')
  const msgs = params.messages || []
  const user = msgs.find((m) => m.role === 'user')?.content || ''
  let parsed = null; try { parsed = JSON.parse(user) } catch {}
  let out
  if (parsed?.bullets && parsed?.brief) {
    const sel = new Map((parsed.brief.metricPlan?.selected || []).map((s) => [s.bulletId, s]))
    const manifest = parsed.brief.skillManifest || { entries: [], count: 0, checksum: '' }
    const categorizedSkills = {}
    for (const e of manifest.entries) (categorizedSkills[e.category || 'Skills'] ||= []).push(e.name)
    out = {
      rewrittenSummary: 'Healthcare Data Analyst with proven SQL and Python payer reporting in dated bullets below.',
      inferredSpecialization: null, industryVertical: null, secondarySpecializations: [],
      specializationEvidence: [], categorizedSkills, categorizedSkillsCount: manifest.count,
      skillsChecksum: manifest.checksum || '', certifications: [], achievements: [], languages: ['English'],
      links: [], education: [], projects: [], humanRecruiterDiagnosis: [],
      bullets: parsed.bullets.map((b) => {
        const s = sel.get(b.bulletId)
        const metric = s ? (s.metric || s.suggestedMetric || s.size || (s.addedMetrics || [])[0] || '') : ''
        let rewritten = String(b.text || '').replace(/\.$/, '')
        const addedMetrics = []
        if (metric && !rewritten.includes(String(metric))) { rewritten += `, covering ${metric}`; addedMetrics.push(String(metric)) }
        rewritten += '.'
        return { bulletId: b.bulletId, rewritten, isNewAdded: false, addedMetrics,
          metricBasis: addedMetrics.length ? 'Suggested size from code metric plan; verify against actuals.' : '',
          metricVerify: addedMetrics.length ? 'Confirm the real number; swap in prep doc if different.' : '',
          metricInterviewQuestion: addedMetrics.length ? 'How did you measure this?' : '',
          metricDefend: addedMetrics.length ? 'Explain scope, period and source system.' : '',
          addedKeywords: [], focusNote: '' }
      }),
    }
  } else if (parsed?.missingSkills) {
    const categorizedSkills = JSON.parse(JSON.stringify(parsed.currentSkills || {}))
    for (const e of parsed.missingSkills) (categorizedSkills[e.category || 'Skills'] ||= []).push(e.name)
    out = { categorizedSkills, categorizedSkillsCount: parsed.requiredCount }
  } else {
    out = { issues: [], pass: true, verdict: 'pass', bullets: [] }
  }
  return { text: JSON.stringify(out), provider: 'local-standin', actualModel: 'standin-labelled' }
}
const dynamicDiagnosisGenerateFn = async ({ messages }) => { mark('diagnosis_start'); await sleep(600); mark('diagnosis_end')
  rec('diagnosis')
  const r = diagStandin({ messages })
  const text = typeof r === 'string' ? r : (r.text || JSON.stringify(r))
  return { text, provider: 'local-standin', actualModel: 'standin-labelled' }
}
const linkedinSynthesisGenerateFn = async () => { mark('linkedin_start'); await sleep(100); mark('linkedin_end')
  rec('linkedin_synthesis')
  return { text: JSON.stringify({
    headlines: [
      { headline: 'Healthcare Data Analyst | SQL, Python, Tableau', whyItWorks: 'Role plus proven stack (OTW added by code).' },
      { headline: 'Healthcare Data Analyst | Payer reporting and claims analysis | Open to Work', whyItWorks: 'Domain proof plus Open to Work.' },
    ],
    aboutRewrite: {
      professionalJourney: 'Healthcare data analyst with 4 years in payer reporting.',
      specializationAndProof: 'Proven in SQL, Python and Tableau through dated stakeholder work.',
      directionAndNetworking: 'Targeting Healthcare Data Analyst roles; open to connect with hiring teams.',
      keywordsUsed: ['SQL', 'Python', 'Tableau'],
    },
  }), provider: 'local-standin', actualModel: 'standin-labelled', fallbackTriggered: false }
}

const t0=Date.now()
const bundle = await generateReportBundle({
  answers, resumeJson, targetRole: 'Healthcare Data Analyst',
  linkedinUrl: answers.linkedin, linkedinData, marketData,
  synthesisGenerateFn, actionPlanGenerateFn, writerGenerateFn,
  dynamicDiagnosisGenerateFn, linkedinSynthesisGenerateFn,
})
const report = bundle?.report || bundle
console.log('lanes called:', [...new Set(calls)].join(', '), '| total stand-in calls:', calls.length)
for (const lane of ['synthesis', 'action_plan', 'writer', 'diagnosis', 'linkedin_synthesis']) {
  assert.ok(calls.includes(lane), `lane not called through stand-in: ${lane}`)
}
assert.ok(report && typeof report === 'object', 'report object')
const li = report.linkedin_agent || {}
assert.equal(typeof li.score, 'number', `one LinkedIn score: ${li.score}`)
const headlines = (li.optimizedHeadlines || report.optimizedHeadlines || [])
  .map((h) => (typeof h === 'string' ? h : h?.headline || ''))
assert.ok(headlines.length > 0, 'headlines present')
for (const h of headlines) {
  assert.ok(h.includes('Open to Work'), `headline OTW: ${h}`)
  assert.ok(h.length <= 220, `headline <=220: ${h.length}`)
}
assert.ok(!('grades' in li) && !('adminDebug' in li), 'no grades/adminDebug in candidate payload')
const sb = report.score_breakdown || {}
const pillars = [sb.resume?.score, sb.linkedin?.score, sb.outbound?.score, sb.interview?.score]
const measured = pillars.filter((v) => typeof v === 'number')
const overall = report.career_health_score?.overall
if (measured.length === 4) {
  assert.equal(overall, measured.reduce((a, b) => a + b, 0), `overall ${overall} = pillar sum ${measured}`)
} else {
  assert.equal(overall, null, 'partial pillars => overall null, never invented')
}
if (typeof li.score === 'number' && typeof sb.linkedin?.score === 'number') {
  assert.equal(sb.linkedin.score, Math.round((li.score / 100) * 25), 'LinkedIn pillar derives from one score')
}
const priorities = report.priorityActions || report.top_priorities || []
assert.ok(priorities.length <= 3, `priority actions capped: ${priorities.length}`)
const text = JSON.stringify(report)
assert.ok(!/\b[1-9]\d?\s+dashboard views\b/.test(text.replace(/\b[2-9]\d\s+dashboard views/g, '')), 'no tiny dashboard views')
assert.ok(!/Crafture Network|PROFILE PHOTO AI|Industry Benchmark/.test(text), 'no upsell/benchmark in bundle report')
console.log('phase:', JSON.stringify(report.phase), '| bottleneck stage:', report.primary_bottleneck?.stage)
console.log('pillars:', pillars.join('+'), '| overall:', overall, '| linkedin score:', li.score)
console.log('TIMING total ms',Date.now()-t0, Object.fromEntries(Object.entries(tLane).map(([k,v])=>[k,v-t0])))
assert.ok(tLane.diagnosis_start < tLane.synthesis_end,
  `diagnosis decoupled: start=${tLane.diagnosis_start - t0} synthesis_end=${tLane.synthesis_end - t0}`)
assert.ok(tLane.diagnosis_start >= tLane.linkedin_end - 50,
  'diagnosis still waits for LinkedIn lane (verify7)')
console.log('PASS diagnosis decoupled from synthesis, LinkedIn wait kept (stub proof)')
