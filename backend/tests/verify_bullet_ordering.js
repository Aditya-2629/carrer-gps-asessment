// Bullet ordering by strength (Sahil with-prompt Claude 7.5,
// 23 Dec 2026 IST): dollar/scale outcome pehle, quantified
// result phir, duty neeche, AI-assistant bina deliverable ke
// sabse neeche (kaata nahi, coverage barkarar).
import { polishResume, bulletStrength } from '../services/resumeClaudePolish.js'

let pass = 0, fail = 0
const check = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`PASS ${name}`) }
  else { fail++; console.log(`FAIL ${name} ${extra}`) }
}
const bullet = (t) => ({ id: 'b', text: t })
const base = (bullets) => ({
  headline: 'Healthcare Business Analyst | SQL | Power BI',
  candidate: { name: 'SAHIL KAUSHIK', headline: 'Healthcare Business Analyst | SQL | Power BI' },
  summary: 'Healthcare Business Analyst with 6 years of experience in Medicaid and Medicare claims, prior authorization and utilization management, using SQL and Power BI.',
  experiences: [{
    role: 'Analytics and Reporting Consultant', company: 'HCSC',
    dates: 'Sep 2025 - Present', bullets: bullets.map(bullet),
  }],
  projects: [], education: [],
  skills: [{ name: 'SQL', category: 'Data' }, { name: 'Power BI', category: 'Data' },
    { name: 'UAT', category: 'Testing' }, { name: 'Microsoft Copilot', category: 'Tools' }],
  certifications: [],
})

// Sahil HCSC exact case (Claude 7.5: $1.5M pehle, UAT doosra,
// Copilot sabse neeche).
const hcsc = [
  'Translate Medicaid and Medicare business needs into functional specifications, user stories and acceptance criteria for 12+ provider-network and claims system changes, maintaining traceability from requirement through UAT sign-off.',
  'Coordinate UAT for 8 provider-network and claims releases: build 150+ test scenarios, triage defects with IT in Azure DevOps, validate regression results and secure business-user sign-off before deployment.',
  'Investigate 150+ Medicaid and Medicare network and system discrepancies and reduce average resolution time by approximately 35%.',
  'Examine claims utilization, member behavior and state-level cost drivers in SQL, identifying more than $1.5M in estimated annual cost-containment opportunities.',
  'Replace manual state and regional reporting with Power BI dashboards for cost ratios, operational trends and SLA performance, saving more than 20 hours each month.',
  'Compare year-over-year and month-over-month utilization and cost trends, improving forecast accuracy by approximately 15% and surfacing performance variances 2-3 weeks earlier.',
  'Streamline issue investigation and reporting by reviewing lengthy issue histories and policy documents with Microsoft Copilot, reducing turnaround time by approximately 40%.',
]
const out = polishResume(base(hcsc)).resume
const texts = out.experiences[0].bullets.map((b) => b.text)
check('pehla bullet $1.5M finding', texts[0].includes('$1.5M'), texts[0])
check('doosra bullet UAT ownership', texts[1].startsWith('Coordinate UAT'), texts[1])
check('Copilot bullet sabse neeche', texts[texts.length - 1].includes('Copilot'), texts[texts.length - 1])
check('Copilot kaata nahi (keyword barkarar)', texts.some((t) => t.includes('Microsoft Copilot')))
check('bullet count wahi', texts.length === hcsc.length)
// Order se text nahi badalta; Copilot bullet role-saaf roop mein
// badalta hai lekin keyword/metric sab barkarar (coverage guard).
check('keyword/metric sab barkarar (coverage nahi gira)',
  ['$1.5M', 'UAT', '150+', '35%', 'Power BI', '20 hours', '15%',
   'Microsoft Copilot', '40%', 'Medicaid', 'Medicare']
    .every((k) => texts.join(' ').includes(k)))
check('quantified duty se oopar',
  texts.findIndex((t) => t.includes('35%')) < texts.findIndex((t) => t.startsWith('Translate')))

// Idempotent: dobara polish par order wahi.
const out2 = polishResume(out).resume
check('idempotent', JSON.stringify(out2.experiences[0].bullets.map((b) => b.text)) === JSON.stringify(texts))

// Tier unit checks.
check('dollar tier 4', bulletStrength('Identified $120K in cost avoidance.').tier === 4)
check('scale tier 3', bulletStrength('Caught more than 60 critical defects before release.').tier === 3)
check('percent tier 2', bulletStrength('Reduced escalations by 25%.').tier === 2)
check('scope duty tier 1', bulletStrength('Prepared specs for 12+ system changes.').tier === 1)
check('duty tier 0', bulletStrength('Documented requirements with stakeholders.').tier === 0)
check('copilot bina deliverable tier -1',
  bulletStrength('Reviewed policy documents with Microsoft Copilot, reducing turnaround by 40%.').tier === -1)
check('copilot deliverable ke saath demote nahi',
  bulletStrength('Built a Copilot agent dashboard for issue triage, reducing turnaround by 40%.').tier === 2)
check('bada dollar chhote dollar se oopar',
  bulletStrength('Found $1.5M in savings.').score > bulletStrength('Found $75K in savings.').score)

// Purana role bhi strength order (general, sirf current nahi).
const two = base(hcsc)
two.experiences.push({
  role: 'Business Analyst', company: 'Optum India', dates: 'May 2019 - Aug 2022',
  bullets: [
    bullet('Capture requirements with stakeholders and prepare BRDs and traceability.'),
    bullet('Mapped prior authorization and shortened cycle time by 41%.'),
    bullet('Standardized 20+ process guides in Confluence, reducing handover time by 33%.'),
  ],
})
const outTwo = polishResume(two).resume
const oldTexts = outTwo.experiences[1].bullets.map((b) => b.text)
check('purana role: quantified pehle, duty neeche',
  oldTexts[oldTexts.length - 1].startsWith('Captured') &&
  oldTexts[0].includes('%'), oldTexts.join(' // '))

check('EDI 837 claims code scale nahi',
  bulletStrength('Documented requirements for EDI X12 837 claims and 835 remittance transactions.').tier < 3)
check('claim records scale hai',
  bulletStrength('Trained a model on 100K+ claim records.').tier === 3)

console.log(`\n${pass} pass / ${fail} fail`)
process.exit(fail ? 1 : 0)
