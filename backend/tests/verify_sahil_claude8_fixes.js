// Sahil Claude without-prompt 8/10 (23 Dec 2026) — teen pipeline
// fault ke exact case + tod-phod variant. Local, no LLM.
import { polishResume, fixMissingAndList, splitOverpackedSummary }
  from '../services/resumeClaudePolish.js'
import { buildTwoVersions } from '../services/resumePlaceholders.js'

let pass = 0, fail = 0
const check = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`PASS ${name}`) }
  else { fail++; console.log(`FAIL ${name} ${extra}`) }
}
const bullet = (t) => ({ id: 'b', text: t })
const sahilLike = () => ({
  headline: 'Healthcare Business Analyst | SQL | Power BI',
  candidate: { name: 'SAHIL KAUSHIK', headline: 'Healthcare Business Analyst | SQL | Power BI' },
  summary: 'Healthcare Business Analyst with 6 years of experience across payer, health insurance and technology environments, covering Medicaid and Medicare claims processing and adjudication, prior authorization, provider/network data and utilization management. Translates business needs into BRD/FRD documentation, user stories and acceptance criteria, and coordinates UAT through sign-off in Agile delivery. Identified $1.5M+ in estimated annual cost-containment opportunities and contributed to approximately $120K in cost avoidance, using SQL, Python, Power BI and Tableau with EDI X12 (837/835) and HL7/FHIR interface knowledge.',
  experiences: [{
    role: 'Analytics and Reporting Consultant', company: 'HCSC',
    dates: 'Sep 2025 - Present',
    bullets: [
      bullet('Investigate 150+ Medicaid and Medicare network and system discrepancies and validate corrective actions that improved average resolution time by approximately 35%.'),
      bullet('Translate Medicaid and Medicare business needs into functional specifications for 12+ provider-network and claims system changes, maintaining traceability through UAT sign-off.'),
      bullet('Examine claims utilization in SQL, identifying more than $1.5M in estimated annual cost-containment opportunities.'),
      bullet('Automate compliance reports with Python and build Power BI and Tableau dashboards for utilization management reviews.'),
    ],
  }, {
    role: 'Business Analyst', company: 'Optum India', dates: 'May 2019 - Aug 2022',
    bullets: [bullet('Map prior authorization, identify manual handoffs and support workflow changes that shortened cycle time by 41%.')],
  }],
  projects: [
    { title: 'Healthcare Claims Cost Dashboard Portfolio (Personal Project)', techStack: 'SQL • Power BI • DAX', bullets: [bullet('Analyze cost drivers across 5+ service categories using SQL and DAX on public claims data.')] },
    { title: 'Insurance Claims Fraud Analysis (Academic Project)', techStack: 'Python • SQL', bullets: [bullet('Flag suspicious claims with ~85% accuracy by training a classification model on 100K+ claim records.')] },
  ],
  skills: ['SQL', 'Power BI', 'HEDIS', 'Star Ratings', 'Risk Adjustment',
    'Provider/Network Data', 'Utilization Management', 'Prior Authorization']
    .map((name, i) => ({ id: `sk${i}`, name, category: 'Healthcare' })),
  certifications: ['The Complete SQL Bootcamp: Go from Zero to Hero',
    'Creating Interactive Tableau Dashboards'],
  education: [{ degree: "Master's in Business Analytics", school: 'Trine University', dates: 'Dec 2022 - Aug 2024' }],
})

const { resume, changes } = polishResume(sahilLike(), {})
console.log('SUMMARY:', resume.summary)
console.log('BULLET1:', resume.experiences[0].bullets[0].text)
console.log('BULLET-OLD:', resume.experiences[1].bullets[0].text)
console.log('CHANGES:', changes.join(' | '))

// 1. Missing and — exact case: list ka aakhri item 'and' ke saath.
check('summary list and present',
  /prior authorization, (?:provider\/network data and )?utilization management\./i.test(resume.summary) &&
  !/authorization, utilization/i.test(resume.summary), resume.summary)
// 2. Overpacked second sentence split, keyword saare barkarar.
check('overpacked split',
  /acceptance criteria\. Coordinates UAT through sign-off in Agile delivery\./.test(resume.summary),
  resume.summary)
for (const kw of ['BRD/FRD', 'user stories', 'acceptance criteria', 'UAT', 'Agile',
  'Medicaid', 'Medicare', 'prior authorization', 'utilization management',
  'SQL', 'Python', 'Power BI', 'Tableau', 'EDI X12', 'HL7/FHIR', '$1.5M+']) {
  check(`summary keyword barkarar: ${kw}`, resume.summary.includes(kw))
}
// $120K summary se gaya (number stacking guard, with-prompt 7/10)
// lekin intern bullet mein barkarar hai.
check('summary mein $120K stack nahi', !resume.summary.includes('$120K'), resume.summary)
// 3. Ghumavdar bullet seedha.
// Bullet order ab strength se hai ($1.5M pehla), isliye bullet
// content se dhoondho, index se nahi.
check('direct result bullet',
  resume.experiences[0].bullets.some((b) =>
    /and reduce average resolution time by approximately 35%\./.test(b.text)),
  resume.experiences[0].bullets.map((b) => b.text).join(' // '))
check('past role direct + past tense',
  /and shortened cycle time by 41%\./.test(resume.experiences[1].bullets[0].text),
  resume.experiences[1].bullets[0].text)
// Reject: skills trim nahi, HEDIS/Star/Risk wall mein.
for (const sk of ['HEDIS', 'Star Ratings', 'Risk Adjustment']) {
  // Five-critic alias expansion: HEDIS ab full form ke saath
  // wall mein hai, exact naam ki jagah expanded naam bhi barkarar.
  check(`wall barkarar: ${sk}`, resume.skills.some((s) => s.name === sk || s.name.startsWith(`${sk} (`)))
}
// Idempotent: dobara polish par summary/bullet na badle.
const again = polishResume(structuredClone(resume), {}).resume
check('idempotent summary', again.summary === resume.summary, again.summary)
check('idempotent bullet',
  again.experiences[0].bullets[0].text === resume.experiences[0].bullets[0].text)

// Tod-phod variant.
check('noun list variant',
  fixMissingAndList('Work covering claims intake, eligibility checks, provider onboarding.')
    .includes('eligibility checks, and provider onboarding'))
check('location list untouched',
  fixMissingAndList('Based in Chicago, IL, USA.') === 'Based in Chicago, IL, USA.')
check('already-and untouched',
  fixMissingAndList('Covering claims intake, eligibility checks, and provider onboarding.')
    .includes('checks, and provider'))
check('short sentence no split',
  splitOverpackedSummary('Builds dashboards, and coordinates UAT.') ===
    'Builds dashboards, and coordinates UAT.')
check('verb list missing-and purana case',
  polishResume({ ...sahilLike(), summary: 'Analyst; models demand planning, builds forecasts for supply teams.' }, {})
    .resume.summary.includes('and builds'))

// Prep verify candidate facts.
const two = buildTwoVersions(resume)
const ids = (two.prepVerify || []).map((x) => x.id)
console.log('PREP IDS:', ids.join(', '))
for (const id of ['model_accuracy_metric', 'dashboard_project_evidence',
  'certification_issuers', 'claimed_skill_proof']) {
  check(`prep verify: ${id}`, ids.includes(id))
}
check('prep percent baseline',
  ids.some((i) => i.startsWith('percent_baseline_')))
check('clean X zero',
  !/\[[^\]]*\bX\b[^\]]*\]/.test(JSON.stringify(two.cleanResume)))

console.log(`\n${pass} pass / ${fail} fail`)
process.exit(fail ? 1 : 0)
