// Sahil summary-stretch retest (still 7.5/10, 23 Dec 2026 IST):
// "6 years of experience, covering Medicaid and Medicare..."
// 6 saal Medicaid/Medicare padha gaya. Exact case + tod-phod.
// Bolding par haath nahi (Aditya: WHY chain barkarar, deduction
// accepted) — ye test bolding nahi chhoota.
import { polishResume, fixSummaryOpening } from '../services/resumeClaudePolish.js'
import { buildTwoVersions } from '../services/resumePlaceholders.js'

let pass = 0, fail = 0
const check = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`PASS ${name}`) }
  else { fail++; console.log(`FAIL ${name} ${extra}`) }
}
const bullet = (t) => ({ id: 'b', text: t })
const resume = () => ({
  headline: 'Healthcare Business Analyst | Medicaid & Medicare | SQL | Power BI',
  candidate: { name: 'SAHIL KAUSHIK' },
  summary: 'Healthcare Business Analyst with 6 years of experience across payer, health insurance and technology environments, covering Medicaid and Medicare claims processing and adjudication, prior authorization, provider/network data and utilization management. Translates business needs into BRD/FRD documentation, user stories and acceptance criteria, and coordinates UAT through sign-off in Agile delivery. Identified $1.5M+ in estimated annual cost-containment opportunities and contributed to approximately $120K in cost avoidance, using SQL, Python, Power BI and Tableau with EDI X12 (837/835) and HL7/FHIR interface knowledge.',
  experiences: [{
    role: 'Analytics and Reporting Consultant',
    company: 'Health Care Service Corporation (HCSC)', dates: 'Sep 2025 - Present',
    bullets: [
      bullet('Examine claims utilization, member behavior and state-level cost drivers in SQL, identifying more than $1.5M in estimated annual cost-containment opportunities.'),
      bullet('Investigate 150+ Medicaid and Medicare network and system discrepancies and validate corrective actions that improved average resolution time by approximately 35%.'),
      bullet('Translate Medicaid and Medicare business needs into functional specifications, user stories and acceptance criteria for 12+ provider-network and claims system changes, maintaining traceability from requirement through UAT sign-off.'),
      bullet('Streamline issue investigation and reporting by reviewing lengthy issue histories and policy documents with Microsoft Copilot, reducing turnaround time by approximately 40%.'),
    ],
  }, {
    role: 'Business Analyst', company: 'MetLife', dates: 'Oct 2024 - Sep 2025',
    bullets: [
      bullet('Build Power BI dashboards with DAX and data models to track claims ratios and renewal trends, improving executive reporting and decision-making efficiency by 22%.'),
      bullet('Examine policyholder churn in SQL and Tableau and identify at-risk customer segments, informing targeted retention efforts that lowered policy cancellations by 14%.'),
    ],
  }, {
    role: 'Business Analyst', company: 'Optum India', dates: 'May 2019 - Aug 2022',
    bullets: [
      bullet('Map prior authorization from intake and benefit verification through clinical review and decision notification, identify manual handoffs and support workflow changes that shortened cycle time by 41%.'),
      bullet('Standardize more than 20 claims and provider-operations process guides and SOPs in Confluence, reducing knowledge-transfer and handover time by 33%.'),
    ],
  }],
  projects: [], education: [], certifications: [],
  skills: [
    { name: 'SQL', category: 'Data' }, { name: 'Python', category: 'Data' },
    { name: 'Power BI', category: 'Data' }, { name: 'Tableau', category: 'Data' },
    { name: 'Claims Adjudication', category: 'Healthcare Payer & Insurance' },
    { name: 'HEDIS', category: 'Healthcare Payer & Insurance' },
    { name: 'Star Ratings', category: 'Healthcare Payer & Insurance' },
    { name: 'Risk Adjustment', category: 'Healthcare Payer & Insurance' },
  ],
})

const { resume: out, changes } = polishResume(resume())
// 1. Opening shape: years function se, program employer clause mein.
check('opening: 6 years of BA experience',
  out.summary.startsWith('Healthcare Business Analyst with 6 years of BA experience, including work at HCSC and Optum across Medicaid and Medicare claims processing, prior authorization, provider/network data and utilization management.'),
  out.summary)
check('opening: years-covering-domain shape gaya',
  !/years of experience, covering/.test(out.summary), out.summary)
check('opening: MetLife employer clause mein nahi (domain saboot nahi)',
  !/work at[^.]*MetLife/.test(out.summary), out.summary)
check('opening: proved keyword saare barkarar',
  ['Medicaid', 'Medicare', 'prior authorization', 'provider/network', 'utilization management']
    .every((k) => out.summary.toLowerCase().includes(k.toLowerCase())), out.summary)
// 2. Adjudication: summary se bahar, wall mein, prep verify mein.
check('adjudication summary mein nahi', !/adjudication/i.test(out.summary), out.summary)
check('Claims Adjudication wall mein barkarar (USP)',
  out.skills.some((s) => s.name === 'Claims Adjudication'))
{
  const two = buildTwoVersions(structuredClone(out))
  const proof = two.prepVerify.find((x) => x.id === 'claimed_skill_proof')
  check('adjudication prep verify (claimed_skill_proof)',
    !!proof && proof.skills.includes('Claims Adjudication'), JSON.stringify(proof?.skills))
  check('HEDIS/Star/Risk wall mein (cut reject)',
    ['HEDIS', 'Star Ratings', 'Risk Adjustment']
      .every((k) => two.cleanResume.skills.some((s) => s.name === k || s.name.startsWith(`${k} (`))))
  // Abstract 22%: prep verify, number barkarar, definition invent nahi.
  const ids = two.prepVerify.map((x) => x.id)
  check('abstract efficiency 22 prep verify', ids.includes('abstract_efficiency_22'), ids.join(','))
  check('percent baseline 22 bhi prep mein', ids.includes('percent_baseline_22'), ids.join(','))
  const allText = JSON.stringify(two.cleanResume)
  check('22% number resume mein barkarar', allText.includes('22%'))
}
// 3. Routine bullet shrink, Copilot cut nahi, sabse neeche.
{
  const hcsc = out.experiences[0].bullets.map((b) => b.text)
  const copilot = hcsc[hcsc.length - 1]
  check('routine bullet shrink: purpose aage',
    copilot.startsWith('Streamline issue investigation and reporting (Microsoft Copilot), reducing turnaround time by approximately 40%.'),
    copilot)
  check('routine input clause gaya', !/lengthy issue histories/.test(copilot), copilot)
  check('Copilot bullet cut nahi, sabse neeche', /Copilot/.test(copilot), hcsc.join(' | '))
}
// Idempotent.
{
  const again = polishResume(structuredClone(out))
  check('polish idempotent summary', again.resume.summary === out.summary,
    `${again.resume.summary}\n---\n${out.summary}`)
}
// Tod-phod: doosra candidate, data analyst, domain ek hi employer mein.
{
  const r = {
    experiences: [
      { company: 'Acme Health', dates: 'Jan 2024 - Present', bullets: [bullet('Analyze Medicaid claims and eligibility data in SQL.')] },
      { company: 'RetailCo', dates: 'Jan 2020 - Dec 2023', bullets: [bullet('Build sales dashboards for store managers.')] },
    ],
  }
  const s = fixSummaryOpening(
    'Data Analyst with 5 years of experience, covering Medicaid claims, eligibility and churn modeling. Builds dashboards.',
    r, [])
  check('tod-phod data analyst: years function se, employer proved wala',
    s.startsWith('Data Analyst with 5 years of data analysis experience, including work at Acme Health across Medicaid claims and eligibility.'),
    s)
  check('tod-phod unproved churn modeling summary se bahar', !/churn/.test(s), s)
}
// Tod-phod: koi employer prove na kare to covering clause girta hai.
{
  const r = { experiences: [{ company: 'X', dates: 'Jan 2024 - Present', bullets: [bullet('Build dashboards.')] }] }
  const s = fixSummaryOpening(
    'Business Analyst with 4 years of experience, covering quantum adjudication. Writes specs.', r, [])
  check('tod-phod bina saboot covering clause gaya',
    s === 'Business Analyst with 4 years of BA experience. Writes specs.', s)
}
// Tod-phod: covering shape na ho to haath nahi lagta.
{
  const s = 'Senior developer with 6+ years of experience in banking and healthcare, building web applications.'
  check('bina covering shape barkarar', fixSummaryOpening(s, { experiences: [] }, []) === s)
}
console.log(`\n${pass} pass, ${fail} fail`)
process.exit(fail ? 1 : 0)
