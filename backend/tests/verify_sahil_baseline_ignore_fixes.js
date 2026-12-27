// Sahil baseline-ignore Claude 7.5/10 (23 Dec 2026 IST) —
// paanch pipeline fault ke exact case. Local, no LLM.
import { execFileSync } from 'child_process'
import { polishResume, splitSummaryToolPileup, fixSummaryDomainYears, fixAsIsToBe }
  from '../services/resumeClaudePolish.js'
import { formatSkillTitleCase } from '../services/skillCasing.js'
import { buildTwoVersions } from '../services/resumePlaceholders.js'

let pass = 0, fail = 0
const check = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`PASS ${name}`) }
  else { fail++; console.log(`FAIL ${name} ${extra}`) }
}
const bullet = (t) => ({ id: 'b', text: t })
const resume = () => ({
  headline: 'Healthcare Business Analyst | Medicaid & Medicare | SQL | Power BI',
  candidate: { name: 'SAHIL KAUSHIK', headline: 'Healthcare Business Analyst | Medicaid & Medicare | SQL | Power BI' },
  summary: 'Healthcare Business Analyst with 6 years of experience across payer, health insurance and technology environments, covering Medicaid and Medicare claims processing and adjudication, prior authorization, provider/network data and utilization management. Translates business needs into BRD/FRD documentation, user stories and acceptance criteria, and coordinates UAT through sign-off in Agile delivery. Identified $1.5M+ in estimated annual cost-containment opportunities and contributed to approximately $120K in cost avoidance, using SQL, Python, Power BI and Tableau with EDI X12 (837/835) and HL7/FHIR interface knowledge.',
  experiences: [{
    role: 'Analytics and Reporting Consultant', company: 'HCSC',
    dates: 'Sep 2025 - Present',
    bullets: [
      bullet('Examine Medicaid and Medicare claims utilization in SQL, identifying more than $1.5M in estimated annual cost-containment opportunities.'),
      bullet('Replace manual reporting with Power BI dashboards, saving more than 20 hours each month.'),
      bullet('Translate Medicaid and Medicare business needs into functional specifications, user stories and acceptance criteria for 12+ provider-network and claims system changes.'),
    ],
  }, {
    role: 'Business Analyst', company: 'MetLife', dates: 'Oct 2024 - Sep 2025',
    bullets: [
      bullet('Examine policyholder churn in SQL and Tableau and identify at-risk customer segments, informing targeted retention efforts that lowered policy cancellations by 14%.'),
      bullet('Automate recurring compliance reports with Python and Excel macros, cutting audit errors by 35%.'),
    ],
  }, {
    role: 'Business Analyst Intern', company: 'MetLife', dates: 'Feb 2024 - Aug 2024',
    bullets: [bullet('Query disbursement data in Oracle SQL and identify incorrect risk classifications, supporting corrections that contributed to approximately $120K in cost avoidance.')],
  }, {
    role: 'Business Analyst', company: 'Optum India', dates: 'May 2019 - Aug 2022',
    bullets: [
      bullet('Map prior authorization from intake and benefit verification through clinical review and decision notification, identify manual handoffs and support workflow changes that shortened cycle time by 41%.'),
      bullet('Document payer data-exchange requirements for EDI X12 837 claims and 835 remittance transactions; support HL7/FHIR interface and REST API payload reviews including JSON field checks.'),
      bullet('Capture requirements with claims, operations and technology stakeholders; prepare BRDs/FRDs and As-Is/To-Be maps and define data mappings.'),
    ],
  }],
  projects: [],
  education: [], certifications: [],
  skills: [
    { name: 'SQL', category: 'Data & Reporting' }, { name: 'Python', category: 'Data & Reporting' },
    { name: 'Power BI', category: 'Data & Reporting' }, { name: 'Tableau', category: 'Data & Reporting' },
    { name: 'HL7', category: 'Healthcare Data & Integration' }, { name: 'FHIR', category: 'Healthcare Data & Integration' },
    { name: 'HEDIS', category: 'Healthcare Payer & Insurance' },
    { name: 'As-Is/to-Be Process Mapping', category: 'Process & Delivery' },
    { name: 'Functional Specifications', category: 'Business Analysis' },
    { name: 'User Stories', category: 'Business Analysis' },
    { name: 'Acceptance Criteria', category: 'Business Analysis' },
  ],
})

const { resume: out, changes } = polishResume(resume())
// 1. Tool pile-up: result alag sentence, tool list alag.
check('summary: result sentence akeli',
  /Identified \$1\.5M\+ in estimated annual cost-containment opportunities\./.test(out.summary), out.summary)
check('summary: tool list apni sentence mein',
  /Skilled in SQL, Python, Power BI and Tableau with EDI X12 \(837\/835\) and HL7\/FHIR interface knowledge\./.test(out.summary), out.summary)
check('summary: using pile-up gaya', !/opportunities, using/.test(out.summary), out.summary)
check('summary: sentence space barkarar (delivery. Identified)',
  /delivery\. Identified/.test(out.summary) && !/\.[A-Z]/.test(out.summary), out.summary)
check('summary: $120K stack ab bhi gaya', !out.summary.includes('$120K'), out.summary)
// 4. Domain-years: total 6 years barkarar, stretch gaya.
check('summary: total 6 years barkarar, function se chipke (ghata nahi)',
  /with 6 years of BA experience, including work at HCSC and Optum across Medicaid and Medicare/.test(out.summary), out.summary)
check('summary: across payer stretch gaya', !/across payer/.test(out.summary), out.summary)
// 2. Grammar payloads, including.
const allBullets = out.experiences.flatMap((e) => e.bullets).map((b) => b.text).join(' ')
check('bullet grammar: payloads, including JSON field checks',
  /reviewed HL7\/FHIR interface and REST API payloads, including JSON field checks/.test(allBullets), allBullets)
// 3. As-Is/To-Be har jagah.
check('bullet: As-Is/To-Be', allBullets.includes('As-Is/To-Be'), allBullets)
check('skills wall naam: As-Is/To-Be Process Mapping',
  out.skills.some((s) => s.name === 'As-Is/To-Be Process Mapping'),
  JSON.stringify(out.skills.map((s) => s.name)))
check('casing JS: As-Is/To-Be', formatSkillTitleCase('As-Is/To-Be Process Mapping') === 'As-Is/To-Be Process Mapping',
  formatSkillTitleCase('As-Is/To-Be Process Mapping'))
check('casing JS: minor word space ke baad chhota',
  formatSkillTitleCase('Requirements Gathering and Analysis') === 'Requirements Gathering and Analysis',
  formatSkillTitleCase('Requirements Gathering and Analysis'))
check('fixAsIsToBe pair hi, akela as-is nahi chhoota',
  fixAsIsToBe('as-is/to-be maps, current as-is state') === 'As-Is/To-Be maps, current as-is state')
// Alekya multi-domain aggregate claim nahi chhoota.
{
  const alekyaLike = { experiences: [
    { company: 'Bank', dates: 'Apr 2025 - Present', bullets: [bullet('Build banking HR pages for 100,000+ bank employees.')] },
    { company: 'Abbott', dates: 'Feb 2023 - Feb 2025', bullets: [bullet('Develop healthcare system with HIPAA patient workflows.')] },
    { company: 'Capgemini', dates: 'Mar 2019 - Dec 2021', bullets: [bullet('Redesign onboarding UI with Angular.')] },
  ] }
  const s = 'Senior developer with 6+ years of experience in banking and healthcare, building web applications.'
  check('Alekya multi-domain claim barkarar',
    fixSummaryDomainYears(s, alekyaLike, []) === s)
}
// Pile-up guard: chhoti tool list / bina result nahi chhoota.
check('pile-up guard: 2 tool nahi toda',
  splitSummaryToolPileup('Saved $50K, using SQL and Python.', []) === 'Saved $50K, using SQL and Python.')
check('pile-up guard: bina result nahi toda',
  splitSummaryToolPileup('Builds dashboards, using SQL, Python, Power BI and Tableau.', []) ===
  'Builds dashboards, using SQL, Python, Power BI and Tableau.')
// Idempotent.
{
  const again = polishResume(structuredClone(out))
  check('polish idempotent summary', again.resume.summary === out.summary,
    `${again.resume.summary}\n---\n${out.summary}`)
}
// Prep verify candidate fact: LOB, platform, code sets, HEDIS proof.
{
  const two = buildTwoVersions(structuredClone(out))
  const ids = two.prepVerify.map((x) => x.id)
  check('prep: MetLife line-of-business confirm', ids.some((i) => i.startsWith('line_of_business')), ids.join(','))
  check('prep: claims platform confirm', ids.includes('claims_platform_confirm'), ids.join(','))
  check('prep: code sets confirm', ids.includes('code_sets_confirm'), ids.join(','))
  const proof = two.prepVerify.find((x) => x.id === 'claimed_skill_proof')
  check('prep: HEDIS claimed_skill_proof mein', !!proof && proof.skills.includes('HEDIS'),
    JSON.stringify(proof?.skills))
  check('HEDIS wall mein barkarar (cut reject)',
    two.cleanResume.skills.some((s) => (s.name || s) === 'HEDIS' || String(s.name || s).startsWith('HEDIS (')))
}
// 5. Bolding filler zero (Python generator lexicon), WHY chain barkarar.
{
  const py = execFileSync('python3', ['-c', `
import sys, json; sys.path.insert(0, 'backend/services')
from pythonDocxGenerator import _emphasis_lexicon, format_skill_title_case
resume = {'skills': [
  {'name': 'Functional Specifications'}, {'name': 'User Stories'},
  {'name': 'Acceptance Criteria'}, {'name': 'Test Scenarios'},
  {'name': 'Stored Procedures'}, {'name': 'Data Dictionaries'},
  {'name': 'Clinical Data'}, {'name': 'SQL'}, {'name': 'Power BI'},
  {'name': 'HEDIS'}, {'name': 'Medicaid'}, {'name': 'Azure DevOps'}],
  'projects': []}
print(json.dumps(_emphasis_lexicon(resume)))
print(format_skill_title_case('As-Is/To-Be Process Mapping'))
`], { encoding: 'utf8' })
  const lex = JSON.parse(py.split('\n')[0])
  const filler = ['Functional Specifications', 'User Stories', 'Acceptance Criteria',
    'Test Scenarios', 'Stored Procedures', 'Data Dictionaries', 'Clinical Data']
  check('bolding filler zero', filler.every((f) => !lex.includes(f)), lex.join(','))
  check('bolding WHY chain barkarar (tool/standard)',
    ['SQL', 'Power BI', 'HEDIS', 'Medicaid', 'Azure DevOps'].every((f) => lex.includes(f)), lex.join(','))
  check('casing Python: As-Is/To-Be', py.includes('As-Is/To-Be Process Mapping'), py)
}
check('changes log mein wajah', changes.some((c) => /pile-up/.test(c)) &&
  changes.some((c) => /domain-years/.test(c)), changes.join(' | '))

console.log(`\n${pass} pass / ${fail} fail`)
process.exit(fail ? 1 : 0)
