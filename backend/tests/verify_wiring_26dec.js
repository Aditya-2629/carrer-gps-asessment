// Wiring tests 26 Dec 2026: gate in flow, writer rules, old layout,
// adversarial checks 68-75. Local, 0 paid.
import fs from 'node:fs'
import { runGateRepairLoopSync, deterministicRepairs } from '../agents/resume/validation/gateRepairLoop.js'
import { auditExportedPdfText } from '../agents/resume/validation/checklistAudit.js'
import { WRITER_RULES_26DEC, computeDomainYears, allocateSuggestedMetrics, dedupeObviousSkillDuplicates } from '../agents/resume/synthesis/writerRules26Dec.js'
import { renderCandidateResumePdf, resumeToExportedText, whyRuleBoldSpans, HEADING_COLOR } from '../utils/renderCandidateResumePdf.js'

let pass = 0, fail = 0
const check = (name, cond, detail = '') => {
  if (cond) { pass += 1; console.log(`PASS ${name}`) }
  else { fail += 1; console.log(`FAIL ${name} ${detail}`) }
}
const base = () => ({
  name: 'Test Candidate', headline: 'Data Analyst | SQL | Python',
  contact: { location: 'Austin, TX', email: 't@example.com', linkedin: 'linkedin.com/in/test-sample' },
  summary: 'Data Analyst with 5 years in retail analytics who cut reporting time by 38% in monthly packs. Builds SQL and Python pipelines in Snowflake for store operations. Partners with finance on promotion measurement.',
  roles: [
    { title: 'Data Analyst', company: 'Northwind Retail', dates: 'Mar 2022 - Present', bullets: [
      'Cut weekly sales reporting time by 38% in the merchandising pack by automating SQL extracts in Snowflake.',
      'Build Power BI dashboards covering 240 stores for regional managers reviewing sell-through each Monday.',
      'Validate promotion uplift with Python notebooks for 12 campaigns each quarter before finance sign-off.',
      'Reconcile point-of-sale feeds against warehouse totals and log breaks for data engineering.',
      'Present forecast variance drivers to category leads in the monthly trading review.'] },
    { title: 'Business Analyst', company: 'CityMart Group', dates: 'Jun 2020 - Feb 2022', bullets: [
      'Reduced manual price-check effort by 25% in store audits through Excel templates with validation rules.',
      'Mapped replenishment workflows for 3 distribution centres and documented exception handling.',
      'Tracked stock-outs and flagged repeat gaps to buyers each week.',
      'Wrote requirements for a returns dashboard used by customer service supervisors.'] },
  ],
  projects: [], skillsLines: [
    { category: 'Analytics', names: ['SQL', 'Python', 'Power BI', 'Excel', 'Snowflake', 'Tableau'] },
    { category: 'Domain', names: ['Retail Analytics', 'Forecasting', 'Inventory'] }],
  education: [{ degree: 'BS, Computer Science', school: 'State University', dates: 'Aug 2014 - May 2018' }],
  certifications: [], addedCount: 0, addedCurrentCount: 0,
})

// writer rules present in actual prompt source
const promptSrc = fs.readFileSync(new URL('../agents/resume/synthesis/fullResumeRewrite.js', import.meta.url), 'utf8')
check('writer prompt imports 26Dec rules', promptSrc.includes('WRITER_RULES_26DEC'))
check('writer prompt injects rules', promptSrc.includes('${WRITER_RULES_26DEC}'))
check('brief domainYears wired', promptSrc.includes('brief.domainYears'))
check('brief allocation wired', promptSrc.includes('brief.suggestedMetricAllocation'))
check('rules: one result summary', /ONE strongest result/.test(WRITER_RULES_26DEC))
check('rules: weakest role first', /weakest role first/i.test(WRITER_RULES_26DEC))
check('rules: size only never events', /Size only, never events/.test(WRITER_RULES_26DEC))
check('rules: wall never trimmed', /never trim the wall/.test(WRITER_RULES_26DEC))

// domain years: total 6, domain under 5 (Sahil shape)
const dy = computeDomainYears([
  { company: 'HCSC', dates: 'Sep 2025 - Present', bullets: ['claims provider work'] },
  { company: 'Optum', dates: 'May 2019 - Aug 2022', bullets: ['claims intake'] },
  { company: 'Other', dates: 'Jan 2023 - Dec 2024', bullets: ['retail reporting'] },
], ['claims', 'provider'])
check('domain years excludes non-domain role', dy.domainYears < 5 && dy.claimableDomainYears === 4, JSON.stringify(dy))

// allocation weakest first, caps
const alloc = allocateSuggestedMetrics([
  { company: 'Current', dates: 'Jan 2024 - Present', bullets: ['Cut time by 20% in packs.', 'Build dashboards.', 'Validate data.', 'Present reviews.'] },
  { company: 'Weak', dates: 'Jan 2020 - Dec 2021', bullets: ['Wrote reports.', 'Tracked records.', 'Cleaned data.', 'Documented process.'] },
])
check('allocation weakest role gets cap first', alloc.allocation[1].allocated >= alloc.allocation[0].allocated, JSON.stringify(alloc))
check('allocation cap total 6', alloc.allocatedTotal <= 6)
check('obvious dup removed only with base', dedupeObviousSkillDuplicates(['Excel', 'Advanced Excel', 'SQL']).removed.length === 1)
check('obvious dup kept without base', dedupeObviousSkillDuplicates(['Advanced Excel', 'SQL']).removed.length === 0)

// gate pass + block + repair
check('clean resume gate passes', runGateRepairLoopSync(base()).pass)
const future = base(); future.roles[0].dates = 'Jan 2028 - Present'
const futureResult = runGateRepairLoopSync(future)
check('future dates blocked (68)', futureResult.blocked && futureResult.blockReasons.some((f) => f.check.startsWith('68')))
const dup = base(); dup.roles.push(JSON.parse(JSON.stringify(dup.roles[1])))
const dupResult = runGateRepairLoopSync(dup)
check('duplicate role repaired (69)', dupResult.pass && dupResult.resume.roles.length === 2)
const hinglish = base(); hinglish.roles[0].bullets[2] = 'Maine data validate kiya tha aur team ko report banaya tha jo bahut kaam aaya.'
check('hinglish blocked (71)', runGateRepairLoopSync(hinglish).blocked)
const noSkills = base(); noSkills.skillsLines = []
const seeded = runGateRepairLoopSync(noSkills)
check('empty wall seeded from bullets (72)', seeded.pass && seeded.resume.skillsLines[0].names.includes('SQL'))
const domainClaim = base()
domainClaim.summary = 'Healthcare Business Analyst with 6 years in healthcare claims and provider data who identified $1.5M in cost opportunities at HCSC. Translates Medicaid needs into requirement documents and acceptance criteria. Coordinates testing in Agile delivery using SQL and Tableau.'
domainClaim.domainKeywords = ['claims', 'provider']
domainClaim.roles = [
  { title: 'Consultant', company: 'Health Care Service Corporation (HCSC)', dates: 'Sep 2025 - Present',
    bullets: domainClaim.roles[0].bullets.map((b) => `${b.replace(/\.$/, '')} for claims and provider teams.`) },
  { title: 'Business Analyst', company: 'Optum India', dates: 'May 2019 - Aug 2022',
    bullets: domainClaim.roles[1].bullets.map((b) => `${b.replace(/\.$/, '')} for claims operations.`) },
]
const domainResult = runGateRepairLoopSync(domainClaim)
check('domain-years claim repaired 6->claimable (75)', domainResult.pass && !/6 years in healthcare claims/.test(JSON.stringify(domainResult.gate.fails)), JSON.stringify(domainResult.gate.fails))
const longBullet = base()
longBullet.roles[0].bullets[2] = `Validate source data with Python checks for 240 stores before each release ${'while coordinating with many teams through weekly forums and monthly reviews '.repeat(4)}covering every category and region.`
check('very long bullet blocked (35 maxWords)', runGateRepairLoopSync(longBullet).blocked)
const overlap = base(); overlap.roles[1].dates = 'Jun 2021 - Feb 2023'
const overlapAudit = auditExportedPdfText(resumeToExportedText(overlap))
check('overlap warn flagged (73)', overlapAudit.audit.roleOverlap.flags > 0, JSON.stringify(overlapAudit.gate.fails))
const titleInf = base(); titleInf.roles[0].title = 'Director of Analytics'; titleInf.roles[0].dates = 'Jan 2026 - Present'
titleInf.roles[0].bullets = titleInf.roles[0].bullets.map((b) => b.replace(/\d[\d,.]*%?\s?(stores|campaigns)?/g, ''))
check('title inflation warn (70)', auditExportedPdfText(resumeToExportedText(titleInf)).audit.titleInflation.flags > 0)
const fresher = base()
fresher.summary = 'Data Analyst graduate who built a sales dashboard covering 12 stores in a final-year project. Builds SQL and Python analysis in Power BI for coursework. Seeking a first analyst role with reporting skills.'
fresher.roles = [{ title: 'Data Analyst Intern', company: 'Retail Startup', dates: 'Jan 2026 - Jun 2026', bullets: [
  'Built a Power BI dashboard covering 12 stores for weekly sales reviews.',
  'Cleaned transaction data in Python for 40,000 rows before analysis.',
  'Presented category trends to the founding team each month.',
  'Documented SQL queries for repeat reporting.'] }]
check('fresher no invented years, gate passes', runGateRepairLoopSync(fresher).pass)

// repair never converts current-role achievement verb
const repaired = deterministicRepairs(base(), [])
check('current achievement verb untouched', repaired.resume.roles[0].bullets[0].startsWith('Cut weekly'))

// layout
check('heading colour black', HEADING_COLOR === '#111111')
const spans = whyRuleBoldSpans('Cut reporting time by 38% using SQL extracts in Snowflake for merchandising teams.', ['SQL', 'Snowflake'])
check('why-rule spans tool/scale only', spans.length >= 1 && spans.every((s) => ['tool/standard', 'scale/result'].includes(s.why)))
check('why-rule cap 2 spans', spans.length <= 2)
const { buffer, audit } = await renderCandidateResumePdf(base())
check('pdf rendered', buffer.length > 1000 && audit.pages >= 1)
check('pdf link annotation', /\/Subtype\s*\/Link/.test(buffer.toString('latin1')))
const docxSrc = fs.readFileSync(new URL('../services/docxResumeService.js', import.meta.url), 'utf8')
check('docx heading black thin line', docxSrc.includes("color: '111111'") && !docxSrc.includes('1F3A5F'))
const wiredSrc = fs.readFileSync(new URL('../services/wiredResumePipeline.js', import.meta.url), 'utf8')
check('gate wired into delivery path', wiredSrc.includes('runGateRepairLoopSync') && wiredSrc.includes('blocked_gate_fail'))

console.log(`verify_wiring_26dec: ${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
