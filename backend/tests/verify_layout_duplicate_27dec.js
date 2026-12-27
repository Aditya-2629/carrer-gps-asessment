// 27 Dec 2026 layout + duplicate-phrase tod-phod (Claude six-resume test).
// Alekya/Sanjana/Haswanth page 1 summary+skills right-half squeezed
// (contact lineBreak:false cursor bug) + merged bullets repeated clauses.
import { checkRewrite } from '../agents/resume/validation/rewriteGuards.js'
import { renderCandidateResumePdf } from '../utils/renderCandidateResumePdf.js'

let pass = 0, total = 0
const t = (name, cond) => { total++; if (cond) pass++; else console.log('FAIL', name) }
const dupIssues = (text) => checkRewrite({ bullets: [{ bulletId: 'b1', original: 'x', rewritten: text, isCurrentRole: true }] })
  .issues.filter((i) => i.type === 'duplicate_phrase')

// Garbled examples Claude pakde the — gate par rukne chahiye
t('alekya react dup', dupIssues('React proof-of-concepts on Spring Boot and PostgreSQL microservices test the CMS move, validating a bank-owned architecture. Designing on Spring Boot and PostgreSQL microservices to retire the CMS, validating a bank-owned architecture again.').length === 1)
t('alekya bootstrap dup', dupIssues('The migration of shared UI components across enterprise HR modules is mine to lead: removing of shared UI components across enterprise HR modules, removing jQuery plugins.').length === 1)
t('alekya mern dup', dupIssues('A healthcare system on the MERN stack MongoDB Express React Node with Next.js was the main build, giving on the MERN stack MongoDB Express React Node with Next.js, giving clinical staff workflows.').length === 1)
t('haswanth pwc dup', dupIssues('Demand forecasting runs on regression ARIMA and exponential smoothing in Python, improving forecast accuracy by 22%. Develop using regression ARIMA and exponential smoothing in Python, improving forecast accuracy by 22%.').length === 1)
// Clean bullets — false positive nahi
t('clean bullet', dupIssues('Built Power BI dashboards tracking utilization and PMPM, cutting manual reporting by 25 hours a month.').length === 0)
t('tool repeat short', dupIssues('SQL queries in SQL Server feed SQL reports for claims teams.').length === 0)
t('clean metric bullet', dupIssues('Forecasting for 1,500+ SKUs improved accuracy by 22% and brought excess inventory down by 18%.').length === 0)

// PDF header: lamba contact ek line, cursor reset — summary left se shuru
const { buffer, audit } = await renderCandidateResumePdf({
  name: 'Test Candidate', headline: 'Data Analyst | Open to Work',
  contact: { portfolio: 'example.com/me', github: 'github.com/test', linkedin: 'linkedin.com/in/test', email: 'test@example.com', phone: '+1 555-010-1234', location: 'Chicago, IL' },
  summary: 'Healthcare data analyst working with claims data in SQL and Python every day.',
  roles: [{ title: 'Data Analyst', company: 'Acme', dates: 'Jan 2024 – Present', bullets: ['Analyze claims data in SQL, cutting manual reporting time.'] }],
  skillsLines: [{ category: 'Tools', names: ['SQL', 'Python'] }],
  education: [{ degree: 'B.S.', school: 'State University' }],
  certifications: ['Snowflake Badge'],
})
t('pdf buffer', buffer.length > 1000)
t('pdf pages sane', audit.pages >= 1 && audit.pages <= 2)
t('links clickable', audit.links >= 3)

console.log(`layout-duplicate tod-phod: ${pass}/${total} = ${Math.round((pass / total) * 100)}%`)
if (pass !== total) process.exit(1)
