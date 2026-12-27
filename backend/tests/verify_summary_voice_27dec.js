// Tod-phod: summary voice dynamic 27 Dec 2026 (Aditya). Zero paid.
// Teen haalat + khaali + I-bhara + bina summary + gate + chaar asal resume.
import { measureSummaryVoice, summaryVoiceDecision,
  buildSummaryVoiceInstruction, checkSummaryVoiceOutput }
  from '../agents/resume/synthesis/summaryVoice27Dec.js'
import { checkSummaryStyle } from '../agents/resume/synthesis/writerRules26Dec.js'
import { checkRewrite } from '../agents/resume/validation/rewriteGuards.js'
import { buildFullResumeRewritePrompt } from '../agents/resume/synthesis/fullResumeRewrite.js'
let pass = 0, total = 0
const t = (n, c) => { total++; if (c) pass++; else console.log('FAIL', n) }

const bulletsVaried = [
  'Cut report run time 40% by rewriting SQL joins across claims extracts for the monthly close pack',
  'Built Power BI dashboards',
  'Reconciled eligibility files from three source systems and documented every mismatch rule for auditors',
  'Automated weekly extracts with Python, saving 6 hours',
]

// 1. I natural + specific = first-person rakho
const d1 = summaryVoiceDecision({ bullets: bulletsVaried, summary:
  'Data analyst in healthcare claims. At my current role I cut manual reporting effort by 20% with SQL and Python, and the dashboards I maintain track utilization and total cost of care for two health plans.' })
t('I natural+specific first-person', d1.voice === 'first-person' && d1.mode === 'keep-first-person')
t('I natural naap', d1.measure.iCount === 2 && d1.measure.iNatural && d1.measure.specificityPct >= 35)

// 2. I hai par khaali = no-I specific
const d2 = summaryVoiceDecision({ bullets: bulletsVaried, summary:
  'I am a results-driven professional with a proven track record. I am passionate about leveraging my skills in a fast-paced environment and I am seeking to apply my strong communication skills to drive success.' })
t('I khaali convert no-i', d2.voice === 'no-i' && /convert|thin/.test(d2.mode))
t('khaali phrase pakde', d2.measure.khaaliPhrases.length >= 4 && d2.measure.specificityPct < 35)

// 3. I hai hi nahi + specific = no-I, shabd barkaraar
const d3 = summaryVoiceDecision({ bullets: bulletsVaried, summary:
  'Healthcare data analyst working on medical claims and eligibility data. Automating recurring reporting cut manual effort by 20% while keeping data accuracy at 95%, with SQL, Python, Snowflake and Power BI dashboards for utilization reporting.' })
t('bina I specific keep-no-i', d3.voice === 'no-i' && d3.mode === 'keep-no-i-preserve-words')

// 4. I bhara hua = no-I thin
const d4 = summaryVoiceDecision({ bullets: bulletsVaried, summary:
  'I build dashboards. I write SQL. I clean data. I talk to stakeholders. I make reports. I improved accuracy by 20% and I cut effort by 30% in my role.' })
t('I bhara no-i', d4.voice === 'no-i' && d4.mode === 'thin-i-to-no-i' && d4.measure.iBhara)

// 5. Bina summary = build specific no-I
const d5 = summaryVoiceDecision({ summary: '', bullets: bulletsVaried })
t('bina summary build no-i', d5.voice === 'no-i' && d5.mode === 'build-specific-no-i')
t('chhota summary bhi build', summaryVoiceDecision({ summary: 'Data analyst.', bullets: bulletsVaried }).mode === 'build-specific-no-i')

// 6. Specific par khaali bhara = strip-khaali (Sanjana wala pattern)
const d6 = summaryVoiceDecision({ bullets: bulletsVaried, summary:
  'Healthcare Data Analyst with a proven track record automating reporting, reducing manual effort by 20% while maintaining 95% data accuracy in Power BI and Tableau. Aiming to apply data-driven insights to enhance operational efficiency.' })
t('specific+khaali strip mode', d6.mode === 'keep-no-i-strip-khaali' && d6.measure.resultNumbers.length === 2)

// 7. Saal/code number result nahi
const m7 = measureSummaryVoice({ summary: 'Analyst with 6+ years across payer systems, EDI 837 and Section 508 work.' })
t('saal/code result nahi', m7.resultNumbers.length === 0)

// 8. Bullet template signal: ek-jaisi lambai + opener dohraav zyada
const tplBullets = Array(8).fill(0).map((_, i) =>
  `Built dashboard number ${i} for weekly reporting pack today`)
const m8 = measureSummaryVoice({ summary: d3.measure ? 'x '.repeat(10) : '', bullets: tplBullets })
t('template bullet tell zyada', m8.bulletTemplate.templatePct > d1.measure.bulletTemplate.templatePct)

// 9. Writer instruction exact hai
const ins1 = buildSummaryVoiceInstruction(d1, { jdKeywords: ['Data Visualization'] })
t('instruction first-person exact', /FIRST-PERSON/.test(ins1) && /40-60 words/.test(ins1) && /Data Visualization/.test(ins1))
const ins3 = buildSummaryVoiceInstruction(d3)
t('instruction no-i exact', /0 baar/.test(ins3) && /barkaraar/.test(ins3))
const ins2 = buildSummaryVoiceInstruction(d2)
t('instruction khaali phrase naam se', /results-driven/.test(ins2))

// 10. Gate: faisle se milta output pass, ulta fail exact fix ke saath
const goodNoI = 'Healthcare data analyst working across medical claims, eligibility and clinical operations data every month. Automating recurring SQL and Python reporting cut manual effort by 20% while keeping accuracy at 95%, and Power BI dashboards track utilization, total cost of care and quality measures for stakeholders.'
t('gate no-i sahi pass', checkSummaryVoiceOutput(goodNoI, d3).ok)
const badNoI = goodNoI.replace('Automating', 'I automated')
const gBad = checkSummaryVoiceOutput(badNoI, d3)
t('gate no-i mein I fail', !gBad.ok && gBad.issues.some((i) => i.type === 'summary_voice_mismatch' && /hatao/.test(i.fix)))
const goodFP = 'Healthcare data analyst working across medical claims and eligibility data. In my current role I cut manual reporting effort by 20% with SQL and Python automation, and the Power BI dashboards I maintain track utilization and total cost of care for two health plans.'
t('gate first-person sahi pass', checkSummaryVoiceOutput(goodFP, d1).ok)
t('gate first-person mein I gayab fail',
  !checkSummaryVoiceOutput(goodNoI, d1).ok)
t('gate khaali phrase fail',
  checkSummaryVoiceOutput(goodNoI + ' Results-driven professional.', d3)
    .issues.some((i) => i.type === 'summary_khaali_phrase'))
t('gate lambai fail',
  checkSummaryVoiceOutput('Short summary with SQL 20%.', d3)
    .issues.some((i) => i.type === 'summary_words'))
t('checkSummaryStyle faisla-aware', checkSummaryStyle(goodFP, { decision: d1 }).ok
  && !checkSummaryStyle(goodFP, { decision: d3 }).ok)

// 11. checkRewrite gate wiring: brief.summaryVoice ho to error aaye
const rw = checkRewrite({ bullets: [], summary: badNoI, originalSummary: '',
  brief: { summaryVoice: d3 } })
t('checkRewrite voice gate error', rw.issues
  ? rw.issues.some((i) => i.type === 'summary_voice_mismatch')
  : rw.some((i) => i.type === 'summary_voice_mismatch'))

// 12. Chaar asal resume (original summary, 27 Dec naap)
const asal = {
  alekya: 'Senior full stack developer with 6+ years of experience in banking and healthcare, building web applications with React, TypeScript, Next.js, Node.js, Express.js, MongoDB, and Java Spring Boot. Strong in accessibility (WCAG 2.1 AA, Section 508), REST API design, secure authentication with JWT and OAuth 2.0, and microservices delivered with Docker, Kubernetes, and CI/CD on AWS and Azure. Currently learning Generative AI, including RAG, LangChain, LangGraph, and multi-agent orchestration, through personal projects.',
  sanjana: 'Healthcare Data Analyst with mid-level experience delivering analytics for health insurance, medical claims, and clinical operations. Proven track record automating recurring reporting, reducing manual effort by 20% while maintaining 95% data accuracy, and building Power BI and Tableau dashboards that monitor key performance indicators (KPIs) across utilization, total cost of care, quality measures, and value-based care programs. Skilled in SQL, Python, Snowflake, and AWS to extract, transform, and validate complex healthcare datasets (claims, EHR, eligibility) using ICD-10, CPT/HCPCS, and DRG coding standards. Aiming to apply data-driven insights and data storytelling to support strategic decision-making and enhance operational efficiency.',
  haswanth: 'Data Analyst with 3+ years of experience in supply chain, manufacturing and enterprise reporting. Work mainly with inventory, demand and ERP data: building Snowflake/dbt pipelines and Power BI dashboards, automating manual reports, and forecasting demand. At PwC, forecasting models have improved accuracy by 22% and helped cut excess inventory by 18%. MS in Business Analytics (UIC).',
  sahil: 'Healthcare Business Analyst with 6 years of experience across payer, health insurance, and technology environments. Skilled in requirements gathering, stakeholder coordination, process mapping, gap analysis, BRD/FRD documentation, user stories, acceptance criteria, Agile delivery, and UAT. Healthcare experience includes Medicaid and Medicare, claims processing and adjudication, prior authorization, provider/network data, utilization management, and cost containment. Uses SQL, Python, Power BI, Tableau, EDI X12 (837/835), HL7/FHIR concepts, REST APIs, and JSON validation to support operational analysis and system changes. Identified $1.5M+ in estimated annual cost-containment opportunities and contributed to approximately $120K in cost avoidance.',
}
const faisle = Object.fromEntries(Object.entries(asal)
  .map(([k, summary]) => [k, summaryVoiceDecision({ summary, bullets: bulletsVaried })]))
t('chaaron mein I 0', Object.values(faisle).every((d) => d.measure.iCount === 0))
t('alekya keep-no-i', faisle.alekya.mode === 'keep-no-i-preserve-words')
t('sanjana strip-khaali', faisle.sanjana.mode === 'keep-no-i-strip-khaali' && faisle.sanjana.measure.khaaliPct === 100)
t('haswanth keep-no-i', faisle.haswanth.mode === 'keep-no-i-preserve-words' && faisle.haswanth.measure.words === 56)
t('sahil keep-no-i', faisle.sahil.mode === 'keep-no-i-preserve-words')
for (const [k, d] of Object.entries(faisle)) {
  console.log(`${k}: voice=${d.voice} mode=${d.mode} specificity=${d.measure.specificityPct}% khaali=${d.measure.khaaliPct}% strength=${d.measure.voiceStrengthPct}% words=${d.measure.words}`)
}

// 13. Prompt wiring: brief.summaryVoice + exact instruction system prompt mein
const built = buildFullResumeRewritePrompt({
  canonicalResume: { summary: asal.haswanth, skills: ['SQL', 'Python'],
    experiences: [{ company: 'PwC', role: 'Data Analyst', dates: 'Aug 2025 - Present',
      bullets: bulletsVaried }] },
  targetRole: 'Data Analyst',
})
t('brief.summaryVoice wired', built.brief.summaryVoice?.voice === 'no-i')
t('prompt mein exact faisla instruction',
  /SUMMARY VOICE FAISLA/.test(built.messages[0].content)
  && /40-60 words/.test(built.messages[0].content))

console.log(`summary-voice tod-phod ${pass}/${total} = ${Math.round(100 * pass / total)}%`)
if (pass !== total) process.exit(1)
