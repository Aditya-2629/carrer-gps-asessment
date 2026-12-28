// Lane-2 summary + grammar repair tod-phod (28 Dec 2026, Alekya
// GPT-OSS verify run 2 exact shapes). Zero paid: stub fixtures only.
// Run: node backend/tests/verify_summary_grammar_lane2_28dec.js
import { repairFinalTenseBullet, neighbourGrammarIssues }
  from '../agents/resume/validation/dictionaryRepair.js'
import { stripFirstPersonSummary }
  from '../agents/resume/synthesis/summaryVoice27Dec.js'
import { measureSummaryCoverage, repairSummaryCoverage,
  rebuildSummaryFromOriginal, cleanSummaryGarble, isGrammaticalMetricClause }
  from '../agents/resume/synthesis/summaryCritic27Dec.js'
import { ensureSummaryResultMetric }
  from '../agents/resume/validation/writingQuality28Dec.js'

let pass = 0, total = 0
const ck = (name, cond) => { total++; if (cond) { pass++; console.log('PASS', name) } else console.log('FAIL', name) }

// ---- A. Summary: Alekya verify-run-2 exact shape ----
const originalSummary = 'Senior Full Stack Software Developer with 6+ years architecting secure, scalable enterprise applications across Banking and Healthcare using React.js 19, TypeScript, Next.js, Java, Spring Boot, Spring Security, and Microservices. Hands-on experience hardening applications with Spring Security (JWT, OAuth 2.0, RBAC), decomposing monoliths into Docker/Kubernetes-based microservices. Early adopter of Spring AI for embedding LLM-assisted capabilities into Java services. Delivered measurable outcomes: 40% API latency reduction, WCAG 2.1 AA compliance across enterprise platforms, and reliable CI/CD-driven microservices delivery on AWS and Azure.'
const writerSummary = 'Senior Full Stack Software Developer - Java / Spring / React 6 years Cut data-retrieval latency by 40% while modernizing healthcare platforms at It America, delivering Spring Boot REST APIs and React Hooks interfaces. I also implemented JWT-based Spring Security, migrated UI components to Bootstrap 5, and authored accessible CMS updates for 100,000+ users. Scope: 25%.'
const factBullets = [
  'Action: Remediated the platform using semantic HTML5, ARIA, JavaScript, jQuery, JSP, and Bootstrap. Result: Achieved WCAG 2.1 AA compliance across enterprise HR experiences serving 100,000+ bank employees.',
  'Action: Integrated Spring Boot RESTful APIs with React and built real-time messaging with WebSockets. Result: Cut data retrieval latency by 40% and improved provider communication efficiency.',
  'Action: Built scheduling modules using React Hooks, Redux, and Next.js SSR. Result: Reduced appointment booking errors by 20% and improved application usability.',
  'Action: Contributed to decomposing a monolith into Docker-based microservices deployed on Azure Kubernetes Service (AKS), alongside 30+ optimized SQL queries. Result: Improved scalability and maintainability while cutting query response times by 25%.',
  'Action: Built and maintained MERN stack (MongoDB, Express.js, React, Node.js) services for the Healthcare Management System. Result: Streamlined end-to-end data flow between the React UI and MongoDB.',
  'Action: Optimized MongoDB aggregation pipelines within the MERN stack, and refactored Node.js middleware. Result: Reduced average API response times and improved reliability.',
  'Action: Redesigned the Corporate Customer Onboarding System UI using Angular 10/12, TypeScript, HTML5, and CSS3. Result: Delivered responsive cross-platform experiences.',
  'Action: Built D3.js data visualizations and integrated the Angular frontend with Java/SQL backend APIs. Result: Enabled real-time data synchronization.',
  'Action: Implemented lazy loading, code splitting, and reusable Angular components. Result: Reduced initial page-load times by 2.5 seconds.',
]
const skills = ['React Hooks', 'Angular (7/10/12)', 'Java', 'JavaScript', 'TypeScript',
  'HTML5', 'Spring Boot', 'Spring Security', 'MongoDB', 'Next.js', 'JWT', 'OAuth 2.0',
  'RBAC', 'WCAG 2.1 AA', 'Docker', 'Kubernetes (AKS)', 'REST APIs', 'SQL', 'JavaScript']
const args = { bullets: factBullets, factBullets, skills,
  targetRole: 'Senior Full Stack Software Developer',
  domainWords: ['healthcare'], voice: 'no-i', originalSummary }

const stripped = stripFirstPersonSummary(writerSummary)
ck('A1 past-tense I-strip safe: I also implemented -> Implemented',
  stripped.remainingFirstPerson === 0
  && stripped.text.includes('Implemented JWT-based Spring Security'))
ck('A2 garble clean drops Scope: 25% and splits glued years/Cut',
  !cleanSummaryGarble(writerSummary).text.includes('Scope:')
  && cleanSummaryGarble(writerSummary).text.includes('6 years. Cut'))
const repaired = repairSummaryCoverage({ summary: writerSummary, ...args })
ck('A repair: no first person, no Scope garble, 40-75 words (cap reworked verify5)',
  !/\bI\b|\bmy\b|\bme\b/i.test(repaired.summary)
  && !/Scope:/.test(repaired.summary)
  && repaired.after.words >= 40 && repaired.after.words <= 75)
ck('A3 top facts covered or honestly reported missing (Docker/Kubernetes/Angular/MERN/WCAG/25%)',
  ['Docker', 'Kubernetes', 'Angular', 'MERN', 'WCAG 2.1 AA'].every((s) =>
    repaired.summary.includes(s) || repaired.missingTopFacts.skills.includes(s))
  && (repaired.summary.includes('25%')
    || repaired.missingTopFacts.metrics.includes('25%'))
  && repaired.remainingIssues.some((i) => i.type === 'summary_top_fact_missing'
    && i.severity === 'review'))
const cov = measureSummaryCoverage({ summary: writerSummary, ...args })
ck('A3 measure topSkills surfaces Docker/Kubernetes/Angular/MERN/WCAG',
  ['Docker', 'Kubernetes', 'Angular', 'MERN', 'WCAG 2.1 AA']
    .every((s) => cov.topSkills.includes(s)))

// Unsafe I-strip -> rebuild from original summary facts.
const unsafe = repairSummaryCoverage({
  summary: 'Teams rely on me for reporting and my work spans dashboards for claims teams across regions every single month of the year.',
  bullets: ['Built SQL and Python dashboards cutting reporting time by 30% for claims teams',
    'Power BI views track PMPM for 200K+ patient records across regional payer programs'],
  factBullets: ['Built SQL and Python dashboards cutting reporting time by 30% for claims teams',
    'Power BI views track PMPM for 200K+ patient records across regional payer programs'],
  skills: ['SQL', 'Python', 'Power BI'],
  targetRole: 'Healthcare Data Analyst', domainWords: ['healthcare'], voice: 'no-i',
  originalSummary: 'Healthcare data analyst building SQL and Python reporting for claims and clinical operations across a national payer. Power BI dashboards replaced manual reporting and cut reporting time by 30% for regional teams. Utilization views now guide monthly business reviews across service lines and regions.' })
ck('A1 unsafe strip rebuilds from original facts, no first person',
  !/\bI\b|\bmy\b|\bme\b/i.test(unsafe.summary)
  && unsafe.summary.includes('SQL')
  && unsafe.actions.some((a) => a.includes('rebuilt-from-original')))
ck('A1 rebuildSummaryFromOriginal deterministic, fact-only',
  rebuildSummaryFromOriginal({ originalSummary, ...args }).includes('40%')
  && rebuildSummaryFromOriginal({ originalSummary, ...args }).includes('WCAG')
  && !/\bI\b/.test(rebuildSummaryFromOriginal({ originalSummary, ...args })))

// Suggested metric never in summary.
const suggested = repairSummaryCoverage({
  summary: 'Senior Full Stack Software Developer delivering Spring Boot and React platforms for healthcare teams, serving 35K+ active users across enterprise applications and modernizing legacy systems with secure microservices architecture daily.',
  ...args })
ck('A3 suggested metric 35K+ removed from summary',
  !suggested.summary.includes('35K')
  && !suggested.remainingIssues.some((i) => i.type === 'summary_suggested_metric'))

// Grammatical-clause gate.
ck('A2 clause gate: Scope/gerund/label rejected, full sentence accepted',
  !isGrammaticalMetricClause('Scope: 25%', '25%')
  && !isGrammaticalMetricClause('cutting query response times by 25%', '25%')
  && !isGrammaticalMetricClause('Result: Cut latency by 40%', '40%')
  && isGrammaticalMetricClause('Cut query response times by 25%', '25%'))
const gerundClause = ensureSummaryResultMetric(
  'Data analyst with SQL depth across finance reporting teams.',
  [{ text: 'Led the migration of the legacy reporting platform to Snowflake during the 2025 rollout, cutting query time by 40% across finance teams' }],
  'old summary')
// Verify6: metric integrates as a gerund clause inside the last
// sentence, never a standalone tacked-on sentence.
ck('A2 gerund subclause integrated as clause, not standalone sentence',
  gerundClause.changed && gerundClause.summary.includes('cutting query time by 40%')
  && !gerundClause.summary.includes('. Cut query time'))
const fragmentOnly = ensureSummaryResultMetric(
  'Data analyst with SQL depth across finance reporting teams.',
  [{ text: 'Result: 40% improvement across finance teams during the rollout period' }],
  'old summary')
ck('A2 fragment-only metric: nothing appended, issue reported',
  !fragmentOnly.changed && fragmentOnly.issue === 'no_grammatical_metric_clause'
  && !fragmentOnly.summary.includes('40%'))

// ---- B. Grammar repair patterns (exact report bullets) ----
const grammar = [
  ['cut...and improve (ended) -> improved',
    'Lead migration of shared UI components from Bootstrap 4.x to Bootstrap 5.x across HR modules, removing jQuery plugins, adopting utility-first classes and updating custom themes, which cut front-end technical debt and improve cross-browser consistency.',
    false, 'and improved cross-browser consistency'],
  ['Reduces...boost...apply (current) aligns to opener present3',
    'Reduces page load times and boost responsiveness across enterprise HR applications while conducting regular code reviews; apply React lazy loading, code splitting, and responsive design to reusable components.',
    true, 'Reduces page load times and boosts responsiveness'],
  ['Reduces...boost...apply (ended) -> past chain',
    'Reduces page load times and boost responsiveness across enterprise HR applications while conducting regular code reviews; apply React lazy loading, code splitting, and responsive design to reusable components.',
    false, 'Reduced page load times and boosted responsiveness'],
  ['for testing and monitored -> monitoring',
    'Integrated Jest, React Testing Library, JUnit and Log4j for testing and monitored, used Microsoft Copilot to accelerate development and cut time spent diagnosing production issues.',
    false, 'for testing and monitoring, used Microsoft Copilot'],
  ['migration and reported across -> reporting',
    'Cut manual processing effort and improved downstream reported accuracy; wrote Python scripts to automate data validation, migration and reported across MongoDB and SQL stores, included test automation for the regression checks in this work.',
    false, 'migration and reporting across MongoDB'],
  ['Contributed to automate, integration and TDD -> automation',
    'Contributed to automate, integration and TDD testing using Jasmine, Karma and Protractor, applying root-cause analysis to defects and strengthening QA coverage throughout the SDLC.',
    false, 'Contributed to automation, integration and TDD testing'],
  ['Cuts...and improve (present3 opener) -> improves',
    'Cuts page load times and improve responsiveness across enterprise HR applications.',
    true, 'Cuts page load times and improves responsiveness'],
]
for (const [name, text, current, expect] of grammar) {
  const r = repairFinalTenseBullet(text, { current })
  ck(`B ${name}`, r.text.includes(expect) && r.issues.length === 0)
  ck(`B neighbour flags: ${name}`,
    neighbourGrammarIssues(text, { current }).length >= 1)
}
ck('B semicolon apply -> applies (current present3)',
  repairFinalTenseBullet(grammar[1][1], { current: true }).text
    .includes('; applies React lazy loading'))
ck('B semicolon apply -> applied (ended)',
  repairFinalTenseBullet(grammar[2][1], { current: false }).text
    .includes('; applied React lazy loading'))

// Negative cases: correct sentences unchanged, no neighbour issues.
const negatives = [
  ['consistent present3 Delivers/underpins/serves/builds',
    'Delivers a validated CMS architecture that now underpins enterprise HR modernization and serves 35K+ active users; builds React/TypeScript proof-of-concepts backed by Spring Boot microservices.', true],
  ['noun neighbour: analyses and reports in Tableau',
    'Built analyses and reports in Tableau for claims teams.', false],
  ['noun compounds: release notes / focus areas / design reviews',
    'Published release notes and focus areas for design reviews across HR modules.', false],
  ['gerund list correct: migration and reporting',
    'Wrote Python scripts to automate data validation, migration and reporting across MongoDB and SQL stores.', false],
  ['gerund list correct: testing and monitoring',
    'Integrated Jest and Log4j for testing and monitoring across enterprise applications.', false],
  ['past verb with object: migration and reported results',
    'Led data migration and reported results to leadership every week.', false],
  ['past verb with object: testing and monitored production issues',
    'Integrated Jest for testing and monitored production issues daily.', false],
  ['infinitive verb list: to extract, clean and reconcile',
    'Built pipelines to extract, clean and reconcile claims data.', false],
  ['infinitive verb list: to design, develop and test',
    'Partnered with engineers to design, develop and test payment services.', false],
  ['noun list correct: automation, integration and TDD',
    'Contributed to automation, integration and TDD testing using Jasmine and Karma.', false],
  ['base style current: Cut...and improve',
    'Cut page load times and improve responsiveness across enterprise HR applications.', true],
  ['unknown verb untouched: and zorped',
    'Built dashboards and zorped reports for HR teams.', false],
]
for (const [name, text, current] of negatives) {
  const r = repairFinalTenseBullet(text, { current })
  ck(`B negative unchanged: ${name}`, r.text === text)
  ck(`B negative no neighbour issue: ${name}`,
    neighbourGrammarIssues(text, { current }).length === 0)
}

console.log(`\nsummary-grammar lane2 28dec: ${pass}/${total} = ${Math.round(100 * pass / total)}% PASS (referent ${total} checks)`)
process.exit(pass === total ? 0 : 1)
