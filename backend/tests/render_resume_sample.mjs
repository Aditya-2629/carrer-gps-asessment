import { buildAtsTailoredDocx } from '../services/docxResumeService.js'
import fs from 'node:fs'
const out = process.argv[2] || 'resume-sample.docx'
const bullet=(t)=>t
const resume={
 candidate:{name:'Alekya Maddu',headline:'Senior Full Stack Software Developer | React / Node.js / Java / Spring',location:'Chicago, IL',email:'alekyamaddus9@gmail.com',phone:'(913) 257-7715',linkedin:'linkedin.com/in/alekyamadddu'},
 target_role:'Senior Full Stack Software Developer',
 summary:'Senior full stack developer with 6+ years of experience in banking and healthcare, building web applications with React, TypeScript, Next.js, Node.js, Express.js, MongoDB, and Java Spring Boot. Strong in accessibility (WCAG 2.1 AA, Section 508), REST API design, secure authentication with JWT and OAuth 2.0, and microservices delivered with Docker, Kubernetes, and CI/CD on AWS and Azure.',
 skills:['React','TypeScript','Node.js','Express.js','MongoDB','Java','Spring Boot','WCAG 2.1 AA','Section 508','REST APIs','JWT','OAuth 2.0','Docker','Kubernetes','AWS','Azure','SQL','PostgreSQL','Jenkins','Git'],
 experiences:[
  {role:'Senior Full Stack Software Developer',company:'Collabera / Bank of America',location:'Chicago, IL (Hybrid)',duration:'April 2025 - Present',bullets:[
   'Remediated WCAG 2.1 AA and Section 508 gaps across 50+ legacy JSP pages in HR Connect and Flagscape with semantic HTML5 and ARIA, sustaining 95%+ Lighthouse accessibility scores for 100,000+ bank employees.',
   'Designed React/TypeScript proof-of-concepts on Spring Boot and PostgreSQL microservices to retire the third-party OpenText CMS, validating a bank-owned architecture for enterprise HR modernization.',
   'Secured the new CMS microservices with Spring Security, JWT-based authentication, and method-level authorization, replacing the legacy session-based model.',
   'Led Bootstrap 4.x to 5.x migration of shared UI components across enterprise HR modules, removing jQuery-dependent plugins and adopting utility-first classes.',
   'Optimized React applications with lazy loading, code splitting, responsive design, and reusable components, cutting page load times and improving responsiveness across enterprise HR applications.',
   'Built and tested Highcharts visualizations for pay and retirement dashboards, giving employees a clearer breakdown of compensation and benefits.',
   'Partnered with QA and offshore teams to validate screen-reader compatibility in JAWS, NVDA, and VoiceOver, publishing 200+ WCAG-compliant OpenText CMS updates.',
   'Managed DEV, SIT, and UAT releases with Git, Bitbucket, Jira, and WinSCP in a 3-person team, contributing to a 30% reduction in monthly release turnaround.']},
  {role:'Software Developer',company:'It America / Abbott Laboratories',location:'Illinois',duration:'February 2023 - February 2025',bullets:[
   'Connected React to Node.js/Express.js REST APIs and added real-time messaging with WebSockets (Socket.IO), cutting data retrieval latency by 40% and lifting provider communication efficiency by 40%.',
   'Decomposed the monolith into Docker-based microservices on Azure Kubernetes Service (AKS) and optimized 30+ MongoDB queries with indexing, aggregation pipelines, and Mongoose, shortening query response times by 25%.',
   'Created scheduling, calendar, and patient dashboard modules with React Hooks, Redux, and Next.js SSR, reducing appointment booking errors by 20%.',
   'Secured patient, provider, and administrative workflows by implementing JWT authentication, OAuth 2.0, and RBAC through Express.js middleware, enforcing strict access control to patient data across the platform.',
   'Integrated Jest, React Testing Library, Supertest, and Winston for testing, error tracking, and logging, using Microsoft Copilot to accelerate development and surface performance bottlenecks.',
   'Shipped Node.js services through Jenkins CI/CD pipelines with Redis caching, Swagger/OpenAPI documentation, and Postman API testing, keeping releases repeatable and production-ready.']}],
 projects:[{title:'Generative AI Assistant',techStack:'LangChain, LangGraph, RAG',bullets:['Built a multi-agent orchestration prototype with retrieval-augmented generation over internal documents, evaluated against a fixed question set before stakeholder demos.']}],
 education:[{school:'Example University',degree:'M.S. Computer Science',dates:'2019'}],
 certifications:[{name:'AWS Certified Developer - Associate'},{name:'Microsoft Certified: Azure Developer Associate'}],
}
const r=await buildAtsTailoredDocx(resume,[],[])
fs.writeFileSync(out,r.buffer)
console.log('pages',r.pages,'mode',r.mode,'bullets',r.totalRenderedBullets,'boldSpans',r.boldSpansRendered,'sections',r.renderedSections.join(','))
