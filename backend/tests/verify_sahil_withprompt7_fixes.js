// Sahil with-prompt Claude 7/10 (23 Dec 2026 IST) — chaar
// pipeline fault ke exact case. Local, no LLM.
import { execFileSync } from 'child_process'
import { polishResume, fixSummaryVagueAndStacking }
  from '../services/resumeClaudePolish.js'

let pass = 0, fail = 0
const check = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`PASS ${name}`) }
  else { fail++; console.log(`FAIL ${name} ${extra}`) }
}
const bullet = (t) => ({ id: 'b', text: t })
const resume = () => ({
  headline: 'Healthcare Business Analyst | SQL | Power BI',
  candidate: { name: 'SAHIL KAUSHIK', headline: 'Healthcare Business Analyst | SQL | Power BI' },
  summary: 'Healthcare Business Analyst with 6 years of experience across payer, health insurance and technology environments, covering Medicaid and Medicare claims processing and adjudication, prior authorization, provider/network data and utilization management. Translates business needs into BRD/FRD documentation, user stories and acceptance criteria. Coordinates UAT through sign-off in Agile delivery. Identified $1.5M+ in estimated annual cost-containment opportunities and contributed to approximately $120K in cost avoidance, using SQL, Python, Power BI and Tableau with EDI X12 (837/835) and HL7/FHIR interface knowledge.',
  experiences: [{
    role: 'Analytics and Reporting Consultant', company: 'HCSC',
    dates: 'Sep 2025 - Present',
    bullets: [
      bullet('Examine claims utilization in SQL, identifying more than $1.5M in estimated annual cost-containment opportunities.'),
      bullet('Streamline issue investigation and reporting by reviewing lengthy issue histories and policy documents with Microsoft Copilot, reducing turnaround time by approximately 40%.'),
    ],
  }, {
    role: 'Business Analyst', company: 'MetLife', dates: 'Oct 2024 - Sep 2025',
    bullets: [bullet('Examine policyholder churn in SQL and Tableau and identify at-risk customer segments, informing targeted retention efforts that lowered policy cancellations by 14%.')],
  }, {
    role: 'Business Analyst Intern', company: 'MetLife', dates: 'Feb 2024 - Aug 2024',
    bullets: [bullet('Query disbursement data in Oracle SQL and identify incorrect risk classifications, supporting corrections that contributed to approximately $120K in cost avoidance.')],
  }, {
    role: 'Business Analyst', company: 'Optum India', dates: 'May 2019 - Aug 2022',
    bullets: [
      bullet('Document payer data-exchange requirements for EDI X12 837 claims and 835 remittance transactions; support HL7/FHIR interface and REST API payload reviews including JSON field checks.'),
      bullet('Standardize more than 20 claims and provider-operations process guides and SOPs in Confluence, reducing knowledge-transfer and handover time by 33%.'),
    ],
  }],
  projects: [{
    title: 'Healthcare Claims Cost Dashboard Portfolio (Personal Project)',
    techStack: 'SQL • Power BI • DAX',
    bullets: [bullet('Add data-validation checks to improve report accuracy and consistency and support cost-containment recommendations.')],
  }],
  education: [], certifications: [],
  skills: [{ name: 'SQL', category: 'Data' }, { name: 'HL7', category: 'Integration' },
    { name: 'FHIR', category: 'Integration' }, { name: 'Microsoft Copilot', category: 'Tools' }],
})

const { resume: out, changes } = polishResume(resume())
// 2. Vague phrase gaya, concrete domain barkarar.
check('summary: technology environments gaya', !/technology environments/i.test(out.summary), out.summary)
// Baseline-ignore retest ke baad: years function se chipke,
// domain employer clause mein ("years, covering domain" gaya).
check('summary: domain-years stretch gaya, total years barkarar',
  /with 6 years of BA experience, including work at/.test(out.summary) &&
  !/across payer/.test(out.summary) &&
  !/years of experience, covering/.test(out.summary), out.summary)
// 3. Number stacking band: $1.5M summary mein, $120K nahi;
//    $120K apne intern bullet mein barkarar.
check('summary: $1.5M barkarar', out.summary.includes('$1.5M'), out.summary)
check('summary: $120K stack gaya', !out.summary.includes('$120K'), out.summary)
check('intern bullet mein $120K barkarar',
  out.experiences.flatMap((e) => e.bullets).some((b) => b.text.includes('$120K')))
// Baseline-ignore 7.5/10 ke baad: tool pile-up result sentence
// se alag apni sentence mein.
check('summary: tool pile-up alag sentence',
  /opportunities\. Skilled in SQL/.test(out.summary), out.summary)
// 4a. Copilot: apna verb aage, tool parenthetical, metric wahi.
const copilot = out.experiences[0].bullets.find((b) => b.text.includes('Copilot')).text
check('copilot bullet routine shrink, purpose aage',
  /^Streamline issue investigation and reporting \(Microsoft Copilot\), reducing/.test(copilot), copilot)
check('copilot metric barkarar', copilot.includes('40%'))
// 4b. supported HL7/FHIR reviews -> reviewed, keyword barkarar.
const optum = out.experiences.flatMap((e) => e.bullets).map((b) => b.text).join(' ')
check('HL7/FHIR reviewed, support reviews gaya',
  /reviewed HL7\/FHIR interface and REST API payloads, including JSON field checks/.test(optum) &&
  !/support HL7/.test(optum), optum)
check('EDI 837/835 keyword barkarar', optum.includes('837') && optum.includes('835'))
// 4c. support recommendations -> for recommendations.
const proj = out.projects[0].bullets[0].text
check('project: for cost-containment recommendations',
  /for cost-containment recommendations/.test(proj) && !/support cost-containment/.test(proj), proj)
// 1. Hyphen: generator non-breaking hyphen lagata hai, email/URL
//    aur number range chhoota nahi.
const py = execFileSync('python3', ['-c', `
import sys; sys.path.insert(0, 'backend/services')
from pythonDocxGenerator import _nonbreaking_hyphens as f
print(repr(f('reducing knowledge-transfer time')))
print(repr(f('mail kaushik-sahil@gmail.com')))
print(repr(f('2-3 weeks, Sep 2025 - Present')))
`], { encoding: 'utf8' })
check('hyphen: knowledge-transfer non-breaking', py.includes('knowledge\u2011transfer'), py)
check('hyphen: email chhooa nahi', py.includes('kaushik-sahil@gmail.com'), py)
check('hyphen: number/date range chhooa nahi', py.includes("'2-3 weeks, Sep 2025 - Present'"), py)
// Idempotent summary guard.
const again = fixSummaryVagueAndStacking(out.summary, [])
check('summary guard idempotent', again === out.summary, again)
check('changes log mein wajah', changes.some((c) => c.includes('vague')) &&
  changes.some((c) => c.includes('stacking')))

console.log(`\n${pass} pass / ${fail} fail`)
process.exit(fail ? 1 : 0)
