// Lane C (28 Dec 2026): verify9 summary prose — deterministic
// rebuild was thin (Docker/Kubernetes/Angular/MERN/WCAG/metrics
// missing), summary pushed resume-wide "across" past cap 6, tense
// fallback burned paid calls on clear non-verbs. Zero paid: stub
// replay of the verify9 writer summary + bullet shapes only.
// Run: node backend/tests/verify_laneC_summary_verify9_28dec.js
import { repairSummaryCoverage, measureSummaryCoverage,
  measureSummaryTense, normalizeSummaryTense,
  expandCompositeEmployerClaim, capSummaryAcross }
  from '../agents/resume/synthesis/summaryCritic27Dec.js'
import { stripKhaaliPhrases, khaaliHits }
  from '../agents/resume/synthesis/summaryVoice27Dec.js'
import { collectCriticTenseTasks, bulletGrammarIssues,
  isDeterministicNonVerb }
  from '../agents/resume/validation/criticTenseFallback.js'

let pass = 0, total = 0
const ck = (name, cond, extra = '') => { total++
  if (cond) { pass++; console.log('PASS', name) }
  else console.log('FAIL', name, extra) }

const originalSummary = 'Senior full stack developer with 6+ years of experience in banking and healthcare, building web applications with React, TypeScript, Next.js, Node.js, Express.js, MongoDB, and Java Spring Boot. Strong in accessibility (WCAG 2.1 AA, Section 508), REST API design, secure authentication with JWT and OAuth 2.0, and microservices delivered with Docker, Kubernetes, and CI/CD on AWS and Azure. Currently learning Generative AI, including RAG, LangChain, LangGraph, and multi-agent orchestration, through personal projects.'
const writerSummary = 'Senior Full Stack Software Developer with 6+ years delivering accessible, high-performance web solutions for banking and healthcare. Build APIs with JWT authentication and Docker-containerized microservices using Java Spring Boot, React, TypeScript, Next.js, Node.js, Express.js and MongoDB, modernizing enterprise HR platforms, cutting page-load times, and sustaining 95%+ Lighthouse accessibility scores for 100,000+ users. Experienced with Angular, FastAPI, and SQL databases. Currently driving micro-service migration and AI-enhanced testing at Bank of America.'
const bullets = [
  { rewritten: 'Remediating WCAG 2.1 AA and Section 508 gaps across 50+ legacy JSP pages in HR Connect and Flagscape with semantic HTML5 and ARIA, sustaining 95%+ Lighthouse accessibility scores for 100,000+ bank employees.', itemName: 'Collabera / Bank of America' },
  { rewritten: 'Designing React/TypeScript proof-of-concepts on Spring Boot and PostgreSQL microservices to retire the third-party OpenText CMS.', itemName: 'Collabera / Bank of America' },
  { rewritten: 'Securing the new CMS microservices with Spring Security, JWT-based authentication, and method-level authorization.', itemName: 'Collabera / Bank of America' },
  { rewritten: 'Leading Bootstrap 4.x to 5.x migration of shared UI components across enterprise HR modules, removing jQuery-dependent plugins.', itemName: 'Collabera / Bank of America' },
  { rewritten: 'Optimizing React applications with lazy loading and reusable components, improving responsiveness across enterprise HR applications.', itemName: 'Collabera / Bank of America' },
  { rewritten: 'Managing DEV, SIT, and UAT releases with Git and Jira in a 3-person team, contributing to a 30% reduction in monthly release turnaround.', itemName: 'Collabera / Bank of America' },
  { rewritten: 'Developed a large-scale Healthcare Management System on the MERN stack (MongoDB, Express.js, React, Node.js) with Next.js, giving staff HIPAA-compliant workflows.', itemName: 'It America / Abbott Laboratories' },
  { rewritten: 'Connected React to Node.js/Express.js REST APIs and added real-time messaging with WebSockets (Socket.IO), cutting data retrieval latency by 40%.', itemName: 'It America / Abbott Laboratories' },
  { rewritten: 'Contributed to decomposing the monolith into Docker-based microservices on Azure Kubernetes Service (AKS), shortening query response times by 25%.', itemName: 'It America / Abbott Laboratories' },
  { rewritten: 'Secured patient workflows by implementing JWT authentication, OAuth 2.0, and RBAC through Express.js middleware, enforcing access control across the platform.', itemName: 'It America / Abbott Laboratories' },
  { rewritten: 'Shipped Node.js services through Jenkins CI/CD pipelines with Redis caching and Swagger/OpenAPI documentation.', itemName: 'It America / Abbott Laboratories' },
  { rewritten: 'Automated data validation jobs across the MongoDB data stores with Python scripts and FastAPI services.', itemName: 'It America / Abbott Laboratories' },
  { rewritten: 'Redesigned the Corporate Customer Onboarding System UI using Angular 10/12, TypeScript, HTML5, and CSS3.', itemName: 'Capgemini Technology Services' },
  { rewritten: 'Built D3.js data visualizations and integrated the Angular frontend with Java/SQL backend APIs, enabling synchronization across product features.', itemName: 'Capgemini Technology Services' },
  { rewritten: 'Implemented lazy loading and reusable Angular components, reducing initial page-load times by 2.5 seconds.', itemName: 'Capgemini Technology Services' },
  { rewritten: 'Implemented an end-to-end RAG chatbot with LangGraph workflow and FastAPI endpoint.', itemName: 'RAG Document Chatbot (Personal Project)' },
]
const skills = ['React Hooks', 'React.js 19', 'Angular (7/10/12)', 'TypeScript',
  'Next.js', 'Java', 'Spring Boot', 'Spring Security', 'REST APIs', 'Node.js',
  'Express.js', 'MongoDB', 'Docker', 'Kubernetes (AKS)', 'Jenkins', 'CI/CD',
  'JWT', 'OAuth 2.0', 'WCAG 2.1 AA', 'Section 508', 'LangGraph', 'RAG',
  'FastAPI', 'SQL', 'Swagger/OpenAPI']
const args = { bullets, factBullets: bullets, skills,
  targetRole: 'Senior Full Stack Software Developer',
  domainWords: ['Senior Full Stack Software Developer'],
  voice: 'no-i', originalSummary }

// 1. Must-cover surfaces breadth facts (MERN once-with-expansion,
// Angular frequent, Kubernetes/CI-CD/OAuth declared breadth).
const before = measureSummaryCoverage({ summary: writerSummary, ...args })
ck('must-cover includes MERN/Angular/Kubernetes/CI-CD/OAuth/WCAG',
  ['MERN', 'Angular', 'Kubernetes', 'CI/CD', 'OAuth 2.0', 'WCAG 2.1 AA']
    .every((s) => before.mustCoverSkills.includes(s)),
  before.mustCoverSkills.join(','))
ck('generic acronyms API/DEV do not fill must-cover slots',
  !before.mustCoverSkills.includes('API')
  && !before.mustCoverSkills.includes('DEV'))

// 2. Tense: hyphenated adjectives are not main verbs; fragments
// normalize to present-tense shapes.
ck('Docker-containerized/AI-enhanced not a tense mix',
  measureSummaryTense('Build APIs with Docker-containerized microservices and AI-enhanced testing.').ok)
const frag = normalizeSummaryTense(
  'Experienced with Angular and FastAPI. Currently driving migration at Collabera / Bank of America.')
ck('Experienced/Currently fragments -> present shapes',
  frag.text.startsWith('Experience spans Angular')
  && frag.text.includes('Current focus is driving')
  && measureSummaryTense(frag.text).ok, frag.text)

// 3. Stub replay verify9: shipped summary is a 40-75 word
// whole-resume overview, no-I, tense consistent, breadth+metric.
const out = repairSummaryCoverage({ summary: writerSummary, ...args })
console.log('  shipped:', out.summary)
ck('replay summary 40-75 words', out.after.words >= 40 && out.after.words <= 75,
  `${out.after.words} words`)
ck('replay covers Docker/Kubernetes/Angular/MERN/WCAG/Spring Boot/CI-CD/OAuth',
  ['Docker', 'Kubernetes', 'Angular', 'MERN', 'WCAG', 'Spring Boot',
    'CI/CD', 'OAuth 2.0'].every((s) => out.summary.includes(s)), out.summary)
ck('replay carries top metric 95%+', out.summary.includes('95%+'))
ck('replay no-I, no khaali, tense ok',
  !/\b(I|my|me)\b/.test(out.summary)
  && khaaliHits(out.summary).length === 0 && out.after.tense.ok)
ck('replay no error-severity remainder, must-cover complete',
  out.remainingIssues.every((i) => i.severity !== 'error')
  && out.missingTopFacts.mustCoverSkills.length === 0,
  JSON.stringify(out.remainingIssues))
ck('replay across: bullets 6 + summary within cap 6',
  (out.summary.match(/\bacross\b/gi) || []).length === 0, out.summary)
ck('replay no narrowed employer claim',
  !/at Bank of America(?![\w/])/.test(out.summary.replace(
    'at Collabera / Bank of America', '')))

// 4. Across cap rotation is deterministic and summary-only.
const capped = capSummaryAcross(
  'Work spans gaps across 50+ pages across teams across regions.',
  ['a across b', 'c across d', 'e across f', 'g across h',
   'i across j', 'k across l'])
ck('across cap: budget 0 rotates all summary uses',
  !/\bacross\b/i.test(capped.text) && capped.bulletAcross === 6, capped.text)
const capped2 = capSummaryAcross('Gaps across 50+ pages across teams.',
  ['a across b'])
ck('across cap: budget keeps first uses',
  capped2.text === 'Gaps across 50+ pages across teams.', capped2.text)

// 5. Contractor framing guard: every employment preposition.
for (const prep of ['at', 'for', 'with', 'through']) {
  const r = expandCompositeEmployerClaim(
    `Currently driving HR modernization ${prep} Bank of America.`,
    ['Collabera / Bank of America'])
  ck(`composite guard: ${prep} Bank of America expanded`,
    r.text.includes(`${prep} Collabera / Bank of America`), r.text)
}
ck('composite guard: complete framing untouched',
  !expandCompositeEmployerClaim(
    'Driving migration through Collabera at Bank of America.',
    ['Collabera / Bank of America']).changed)

// 6. Khaali phrases incl. leveraging/utilizing/robust/seamless.
const kh = stripKhaaliPhrases(
  'Leveraging React and utilizing Docker for robust, seamless delivery.')
ck('khaali: leveraging/utilizing/robust/seamless repaired',
  khaaliHits(kh.text).length === 0 && kh.text.includes('React')
  && kh.text.includes('Docker'), kh.text)

// 7. Tense fallback deterministic non-verbs (verify9 paid calls).
const resume = { roles: [
  { company: 'It America / Abbott Laboratories',
    dates: 'February 2023 - February 2025', bullets: [
      'Implemented Figma prototypes as responsive React components, keeping UI faithful to approved designs and speeding delivery.',
      'Contributed to decomposing monolith into Docker microservices on Azure Kubernetes Service (AKS) and optimized 30+ MongoDB queries.'] },
  { company: 'Capgemini Technology Services',
    dates: 'March 2019 - December 2021', bullets: [
      'Drove automated testing and TDD using Jasmine, applying root-cause analysis to defects and strengthening QA coverage.',
      'Supported product features using Git and Jira, performing peer code reviews, cross-browser testing and deployments while collaborating with teams.'] },
] }
const tasks = collectCriticTenseTasks(resume)
ck('tense fallback: no tasks for approved/decomposing/defects/deployments',
  tasks.length === 0, JSON.stringify(tasks.map((t) => t.word)))
ck('grammar re-check clean on the same bullets',
  resume.roles.every((r) => r.bullets.every(
    (b) => bulletGrammarIssues(b, { current: false })
      .filter((i) => i.includes('unknown tense')).length === 0)))
ck('unknown opener still a critic task (never guessed)',
  collectCriticTenseTasks({ roles: [{ company: 'X',
    dates: '2024 - Present', bullets: ['Zorped dashboards for HR teams.'] }] })
    .map((t) => t.word).join(',') === 'Zorped')
ck('isDeterministicNonVerb ambiguous verb stays a task',
  !isDeterministicNonVerb('Built pipelines and triggered alerts.', 'triggered'))

console.log(`\nlaneC summary verify9 28dec: ${pass}/${total} = ${Math.round(100 * pass / total)}% PASS (referent ${total} checks)`)
process.exit(pass === total ? 0 : 1)
