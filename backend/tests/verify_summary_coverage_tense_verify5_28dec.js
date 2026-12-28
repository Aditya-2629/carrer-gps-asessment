// Verify5 summary lane (28 Dec 2026): coverage thin (Docker/
// Kubernetes, Angular, MERN, WCAG missing) + summary tense gate not
// enforcing. Zero paid: stub fixtures only (Alekya-shape replay).
// Run: node backend/tests/verify_summary_coverage_tense_verify5_28dec.js
import { measureSummaryCoverage, repairSummaryCoverage,
  resolveSummaryShip, measureSummaryTense, normalizeSummaryTense,
  stampShippedSummary, SUMMARY_CRITIC_THRESHOLDS }
  from '../agents/resume/synthesis/summaryCritic27Dec.js'

let pass = 0, total = 0
const ck = (name, cond) => { total++; if (cond) { pass++; console.log('PASS', name) } else console.log('FAIL', name) }
const noI = (t) => !/\bI\b|\bmy\b|\bme\b/i.test(t)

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
  'RBAC', 'WCAG 2.1 AA', 'Docker', 'Kubernetes (AKS)', 'REST APIs', 'SQL']
const args = { bullets: factBullets, factBullets, skills,
  targetRole: 'Senior Full Stack Software Developer',
  domainWords: ['healthcare'], voice: 'no-i', originalSummary }

// ---- 1. Gate measures the thin writer summary as ERROR, not review ----
const before = measureSummaryCoverage({ summary: writerSummary, ...args })
ck('1 must-cover set surfaces Docker/Kubernetes/Angular/MERN/WCAG',
  ['Docker', 'Kubernetes', 'Angular', 'MERN', 'WCAG 2.1 AA']
    .every((s) => before.mustCoverSkills.includes(s)))
ck('1 thin writer summary fails top_facts slot at error severity',
  before.errorIssues.some((i) => i.slot === 'top_facts')
  && ['Docker', 'Angular', 'MERN'].every((s) =>
    before.missingMustCoverSkills.includes(s)))
ck('1 cap reworked honestly: 40-75 whole-resume overview',
  SUMMARY_CRITIC_THRESHOLDS.minWords === 40
  && SUMMARY_CRITIC_THRESHOLDS.maxWords === 75)

// ---- 2. Alekya replay: shipped summary covers top facts, tense clean ----
const ship = resolveSummaryShip({ summary: writerSummary, ...args })
ck('2 shipped summary covers Docker/Kubernetes/Angular/MERN/WCAG + 40%',
  ['Docker', 'Kubernetes', 'Angular', 'MERN', 'WCAG', '40%']
    .every((s) => ship.summary.includes(s))
  && ship.missingTopFacts.mustCoverSkills.length === 0)
ck('2 shipped summary tense clean, no-I, no Scope garble, 40-75 words',
  measureSummaryTense(ship.summary).ok && noI(ship.summary)
  && !/Scope:/.test(ship.summary)
  && ship.after.words >= 40 && ship.after.words <= 75)
ck('2 no error-severity remainder, no admin flag needed',
  ship.remainingIssues.every((i) => i.severity === 'review')
  && ship.adminFlags.length === 0)
ck('2 shipped source truthful (deterministic repair of writer text)',
  ship.source === 'deterministic-repair'
  && ship.actions.some((a) => a.startsWith('summary-breadth-append')))
const stamped = stampShippedSummary({}, { ship, originalSummary })
ck('2 stamp: shippedSummary = ship text, source writer_rewrite mirror',
  stamped.shippedSummary === ship.summary
  && stamped.shippedSummarySource === 'writer_rewrite'
  && stamped.rewrittenSummary === ship.summary)

// ---- 3. Tense gate: mix + no-present caught and dictionary-repaired ----
const mixed = measureSummaryTense(
  'Delivers Spring Boot APIs and migrated UI components to Bootstrap 5 for bank teams.')
ck('3 intra-sentence present+past mix is an error',
  !mixed.ok && mixed.issues.some((i) => i.type === 'summary_tense_mix'))
ck('3 mix repaired to present style, dictionary only',
  normalizeSummaryTense(
    'Delivers Spring Boot APIs and migrated UI components to Bootstrap 5 for bank teams.')
    .text.includes('and migrates UI components'))
const pastOnly = 'Implemented JWT security, migrated UI components, and authored CMS updates for users.'
ck('3 past-only summary has no present anchor = error',
  measureSummaryTense(pastOnly).issues
    .some((i) => i.type === 'summary_tense_no_present'))
ck('3 past-only chain normalized to present base, comma chain included',
  normalizeSummaryTense(pastOnly).text
    === 'Implement JWT security, migrate UI components, and author CMS updates for users.')
ck('3 relative clause past + gerund participle are not tense faults',
  measureSummaryTense('SQL and Python pipelines feed Power BI dashboards that replaced manual reporting, and utilization views now guide monthly reviews.').ok
  && measureSummaryTense('Cut latency by 40% while modernizing platforms, delivering APIs and interfaces.').ok)
ck('3 past achievement sentence + present anchor sentence is clean',
  measureSummaryTense('Broader work spans Angular and MERN. Implemented JWT security and migrated UI components.').ok)
ck('3 unknown -ed verb reported, never blind-converted',
  (() => { const n = normalizeSummaryTense(
      'Delivers APIs and zorped dashboards for bank teams.')
    return n.text.includes('zorped') && !n.after.ok })())

// ---- 4. Writer too full/thin: deterministic rebuild ships instead ----
const fullWriter = 'Senior Full Stack Software Developer with six years across banking and healthcare platforms. Cut data-retrieval latency by 40% while modernizing healthcare systems and delivering Spring Boot REST APIs with React Hooks interfaces for provider teams. Implemented JWT-based Spring Security, migrated shared UI components to Bootstrap 5, and authored accessible CMS updates for 100,000+ bank employees across enterprise HR modules, release trains, stakeholder reviews, production support rotations, and quarterly planning cycles with offshore teams.'
const rebuiltShip = resolveSummaryShip({ summary: fullWriter, ...args })
ck('4 coverage-failing writer summary does not ship; rebuild ships',
  rebuiltShip.source === 'deterministic-rebuild'
  && rebuiltShip.summary !== fullWriter)
ck('4 rebuild covers must-cover facts, tense clean, no garble fragment',
  rebuiltShip.missingTopFacts.mustCoverSkills.length === 0
  && ['Docker', 'Kubernetes', 'Angular', 'MERN', 'WCAG']
    .every((s) => rebuiltShip.summary.includes(s))
  && measureSummaryTense(rebuiltShip.summary).ok
  && !/compliance across\./.test(rebuiltShip.summary)
  && rebuiltShip.after.words <= 75 && noI(rebuiltShip.summary))
const stampedRebuild = stampShippedSummary({}, { ship: rebuiltShip, originalSummary })
ck('4 stamp source truthful: deterministic_rebuild',
  stampedRebuild.shippedSummarySource === 'deterministic_rebuild'
  && stampedRebuild.status === 'rebuilt')

// ---- 5. Suggested metric + first person never ship in summary ----
const suggested = repairSummaryCoverage({
  summary: 'Senior Full Stack Software Developer delivering Spring Boot and React platforms for healthcare teams, serving 35K+ active users across enterprise applications. I also implemented JWT security and migrated UI components for bank employees across HR modules every week.',
  ...args })
ck('5 suggested metric removed, no-I enforced, top facts covered',
  !suggested.summary.includes('35K') && noI(suggested.summary)
  && suggested.missingTopFacts.mustCoverSkills.length === 0
  && !suggested.remainingIssues.some((i) =>
    i.type === 'summary_suggested_metric' && i.severity === 'error'))

// ---- 6. Good present-anchored covering summary ships untouched ----
const good = 'Senior Full Stack Software Developer who cut data-retrieval latency by 40% across healthcare platforms. Delivers Java and Spring Boot REST APIs and React Hooks interfaces with TypeScript and Next.js, and broader work spans Docker/Kubernetes, Angular, MERN, and WCAG 2.1 AA delivery for banking and healthcare teams.'
const goodShip = resolveSummaryShip({ summary: good, ...args })
ck('6 good covering tense-clean rewrite untouched',
  goodShip.summary === good && goodShip.source === 'rewrite'
  && goodShip.changed === false)

console.log(`\nsummary-coverage-tense verify5 28dec: ${pass}/${total} = ${Math.round(100 * pass / total)}% PASS (referent ${total} checks)`)
process.exit(pass === total ? 0 : 1)
