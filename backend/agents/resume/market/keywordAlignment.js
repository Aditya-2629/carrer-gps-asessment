/**
 * Deterministic Keyword & JD Alignment Engine
 *
 * Compares candidate resume against target Job Description (if provided) OR
 * target role market intelligence across 3 actionable buckets:
 * 1. matchedInExperience (Green — verified in experience & project bullets)
 * 2. skillsOnlyUnverified (Amber — listed in Skills section only, not in bullets)
 * 3. missingFromResume (Red/Blue — high-frequency target keywords completely absent)
 */

import { extractSkillsFromJd } from './jdNormalizer.js'
import { getMarketDemandedSkills, buildDomainSkillsFromJobs } from './marketSkillDemandRegistry.js'
import { isConcreteTechSkill } from './dynamicSkillExtractor.js'
import { inferRoleFromKeywordFrequency } from '../resumeAgent.normalizer.js'
import { skillProvenByVerbForm } from '../bulletEngine/bulletParser.js'
import { evaluateCandidateClusters } from './competencyClusters.js'
import JobMarketVersion from '../../../models/JobMarketVersion.js'
import { ensurePriorityMarketBucket } from './marketJdRetriever.js'
import { resolveMarketBucket, normalizeRoleTaxonomy, mapYearsToBucket, detectCandidateDomainSlug } from './marketBucketResolver.js'

const DOMAIN_COMPETENCY_SKILL_REGEX = /\b(?:brd|frd|uat|hipaa|edi(?:\s*837|\s*835)?|medicaid|medicare|icd-?10|as-is|to-be|root-cause|traceability|requirements?\s+gathering|process\s+mapping|gap\s+analysis|user\s+stor(?:y|ies)|acceptance\s+criteria)\b/i

export const isGenuineTechnicalSkill = (skill) => {
  if (!skill || typeof skill !== 'string') return false
  if (isConcreteTechSkill(skill)) return true
  return DOMAIN_COMPETENCY_SKILL_REGEX.test(skill)
}

export const JUNIOR_OR_INTERN_SKILLS = new Set([
  'word', 'ms word', 'microsoft word',
  'powerpoint', 'ms powerpoint', 'microsoft powerpoint',
  'data entry', 'typing', 'filing', 'basic computer skills',
  'internet research', 'copy paste', 'general office',
  'excel basics', 'basic excel', 'spreadsheets basics',
  'internship', 'student', 'trainee', 'apprentice'
])

// Curated high-frequency market intelligence keywords per controlled role category
export const MARKET_ROLE_KEYWORD_PACKS = {
  'software-engineer': [
    'React',
    'TypeScript',
    'Node.js',
    'Spring Boot',
    'Java',
    'PostgreSQL',
    'Microservices',
    'Docker',
    'Kubernetes',
    'AWS',
    'CI/CD',
    'JWT / OAuth 2.0',
    'REST APIs',
    'GraphQL',
    'Kafka',
    'Redis',
    'System Design',
    'Terraform',
    'Git',
  ],
  'ai-ml-engineer': [
    'Python',
    'PyTorch',
    'TensorFlow',
    'LLM',
    'RAG',
    'LangChain',
    'Vector DB',
    'FastAPI',
    'Docker',
    'Kubernetes',
    'AWS',
    'MLOps',
    'CI/CD',
    'System Design',
    'Git',
  ],
  'data-analyst': [
    'SQL',
    'Python',
    'Power BI',
    'Tableau',
    'Excel',
    'Data Modeling',
    'ETL',
    'Snowflake',
    'BigQuery',
    'Looker',
    'KPI Reporting',
    'Statistical Analysis',
    'Requirements Gathering (BRD/FRD)',
    'Git',
    'PostgreSQL',
  ],
  'devops-engineer': [
    'AWS',
    'Kubernetes',
    'Docker',
    'Terraform',
    'CI/CD',
    'Linux',
    'Ansible',
    'Prometheus',
    'Grafana',
    'Python',
    'Bash',
    'Git',
    'Helm',
  ],
  'data-engineer': [
    'Python',
    'SQL',
    'Apache Spark',
    'Kafka',
    'PostgreSQL',
    'Snowflake',
    'AWS',
    'Airflow',
    'dbt',
    'BigQuery',
    'Docker',
    'ETL Pipelines',
  ],
  'qa-engineer': [
    'Selenium',
    'Cypress',
    'Playwright',
    'JavaScript',
    'TypeScript',
    'Python',
    'API Testing',
    'Postman',
    'CI/CD',
    'JIRA',
    'Git',
    'Test Automation',
  ],
  'security-engineer': [
    'Application Security',
    'OWASP Top 10',
    'Penetration Testing',
    'SOC 2',
    'OAuth 2.0',
    'JWT',
    'AWS Security',
    'Vulnerability Assessment',
    'Cryptography',
    'SIEM',
  ],
  'product-manager': [
    'Product Strategy',
    'Roadmapping',
    'User Research',
    'Agile / Scrum',
    'A/B Testing',
    'Data Analytics',
    'Stakeholder Management',
    'JIRA',
    'SQL',
    'PRD Authoring',
    'Feature Prioritization',
    'KPI Tracking',
  ],
  'project-manager': [
    'Project Planning',
    'Risk Management',
    'Agile / Scrum',
    'Process Optimization',
    'Stakeholder Communication',
    'Budgeting & Forecasting',
    'Resource Allocation',
    'JIRA',
    'Cross-Functional Leadership',
    'SLA Management',
  ],
  'sales': [
    'Pipeline Management',
    'B2B Sales',
    'Salesforce',
    'HubSpot',
    'Contract Negotiation',
    'Lead Qualification',
    'Account Management',
    'Revenue Forecasting',
    'Discovery Calls',
    'CRM',
  ],
  'marketing': [
    'Digital Marketing',
    'SEO / SEM',
    'Content Strategy',
    'Google Analytics',
    'Campaign Management',
    'Social Media Marketing',
    'Email Marketing',
    'Brand Strategy',
    'A/B Testing',
    'Marketing Automation',
  ],
  'finance': [
    'Financial Modeling',
    'DCF Valuation',
    'Excel',
    'Budgeting & Forecasting',
    'Financial Reporting',
    'Variance Analysis',
    'GAAP',
    'P&L Analysis',
    'Capital Budgeting',
    'ERP Systems',
  ],
  'clinical-healthcare': [
    'Patient Care',
    'Electronic Health Records (EHR)',
    'Clinical Assessment',
    'Medication Administration',
    'Patient Advocacy',
    'HIPAA Compliance',
    'Triage & Vital Signs',
    'Infection Control',
    'Care Planning',
    'BLS / ACLS Certification',
  ],
  'general-professional': [
    'Process Improvement',
    'Cross-Functional Collaboration',
    'Project Coordination',
    'Data Analysis',
    'Performance Metrics / KPIs',
    'Stakeholder Management',
    'Reporting & Documentation',
    'Operational Excellence',
  ],
}

// Bi-Directional Semantic Tool Hierarchy
// Child tools automatically satisfy parent competency requirements.
export const PARENT_CHILD_EQUIVALENCE = {
  // Relational Databases -> SQL
  'postgresql': ['SQL', 'Relational Databases'],
  'postgres': ['SQL', 'Relational Databases'],
  'mysql': ['SQL', 'Relational Databases'],
  'sql server': ['SQL', 'Relational Databases'],
  't-sql': ['SQL'],
  'pl/sql': ['SQL'],
  'oracle sql': ['SQL'],
  'sqlite': ['SQL'],

  // Python Data Science -> Python
  'pandas': ['Python'],
  'numpy': ['Python'],
  'scikit-learn': ['Python', 'Machine Learning'],
  'pyspark': ['Python', 'Apache Spark'],

  // Spreadsheets -> Excel
  'power query': ['Excel'],
  'power pivot': ['Excel'],
  'vba': ['Excel'],
  'google sheets': ['Excel', 'Spreadsheets'],

  // Frontend -> JavaScript
  'typescript': ['JavaScript'],
  'next.js': ['React', 'JavaScript'],

  // DevOps & Cloud
  'docker': ['Containerization', 'DevOps'],
  'kubernetes': ['Docker', 'Containerization'],
  'terraform': ['Infrastructure as Code', 'DevOps'],
  // AWS primitives prove AWS; the reverse (AWS/S3 held => EC2 held) is
  // false and deliberately absent.
  'ec2': ['AWS'],
  's3': ['AWS'],
  'lambda': ['AWS'],
  'aws lambda': ['AWS'],

  // NoSQL databases: a concrete NoSQL store proves the generic NoSQL
  // requirement. Redis/Firebase omitted (cache/BaaS-first positioning).
  'mongodb': ['NoSQL', 'NoSQL databases'],
  'cassandra': ['NoSQL', 'NoSQL databases'],
  'apache cassandra': ['NoSQL', 'NoSQL databases'],
  'dynamodb': ['NoSQL', 'NoSQL databases'],
  'amazon dynamodb': ['NoSQL', 'NoSQL databases'],
  'couchdb': ['NoSQL', 'NoSQL databases'],
  'couchbase': ['NoSQL', 'NoSQL databases'],

  // Spring modules prove Spring Framework; holding the generic
  // framework does NOT prove Spring Boot/MVC/Security (no reverse).
  'spring boot': ['Spring Framework'],
  'spring mvc': ['Spring Framework'],
  'spring security': ['Spring Framework'],
  'spring data': ['Spring Framework'],
  'spring data jpa': ['Spring Framework', 'JPA'],

  // Hibernate is the JPA provider: holding it proves JPA usage.
  // JPA alone does not prove Hibernate (no reverse entry).
  'hibernate': ['JPA'],

  'html5': ['HTML'],

  // Copilot is an AI-assisted development tool; generic AI/prompt
  // skills alone do not prove this bucket.
  'microsoft copilot': ['AI-assisted development tools', 'AI-assisted tools'],
  'github copilot': ['AI-assisted development tools', 'AI-assisted tools'],
}

export const SKILL_PARENT_CHILD_MAP = PARENT_CHILD_EQUIVALENCE

/**
 * Checks if target keyword is satisfied either directly or via child equivalence.
 */
export function isSatisfiedBySemanticEquivalence(targetKeyword, candidateVerifiedSkills = []) {
  if (!targetKeyword || !Array.isArray(candidateVerifiedSkills)) return false
  // Canonicalize both sides so alias spellings meet (HTML5=>HTML,
  // Agile methods=>Agile / Scrum, NoSQL databases=>NoSQL), and expand
  // parenthetical sub-skills ("AWS (EC2, S3, Lambda)" also holds EC2).
  const targetLower = canonicalizeSkillName(targetKeyword).toLowerCase()
  const candidateLowerSet = new Set()
  for (const s of candidateVerifiedSkills) {
    const raw = typeof s === 'string' ? s : String(s?.name || s?.skill || '')
    if (!raw.trim()) continue
    candidateLowerSet.add(raw.trim().toLowerCase())
    candidateLowerSet.add(canonicalizeSkillName(raw).toLowerCase())
    const parenMatch = raw.match(/^(.*?)\((.*?)\)\s*$/)
    if (parenMatch) {
      for (const sub of [parenMatch[1], ...parenMatch[2].split(/[,/]/)]) {
        const clean = sub.trim()
        if (clean) {
          candidateLowerSet.add(clean.toLowerCase())
          candidateLowerSet.add(canonicalizeSkillName(clean).toLowerCase())
        }
      }
    }
  }

  // 1. Direct Match
  if (candidateLowerSet.has(targetLower)) return true

  // 2. Child to Parent Equivalence
  for (const skill of candidateLowerSet) {
    const parents = PARENT_CHILD_EQUIVALENCE[skill] || []
    if (parents.some((p) => p.toLowerCase() === targetLower)) {
      return true
    }
  }

  return false
}

export const isSkillSatisfiedByEquivalence = isSatisfiedBySemanticEquivalence

// Canonical synonym and concept mapping for accurate recruiter-grade verification
export const KEYWORD_SYNONYMS = {
  'css': ['css', 'css3'],
  'css3': ['css3', 'css'],
  'html': ['html', 'html5'],
  'html5': ['html5', 'html'],
  // One-directional child=>parent proofs only. No reverse entries:
  // JPA does not prove Hibernate, Spring Framework does not prove
  // Spring Boot, AWS/S3 do not prove EC2, GitHub does not prove GitLab.
  'nosql': ['nosql', 'nosql databases', 'nosql database', 'mongodb', 'cassandra', 'dynamodb', 'couchdb', 'couchbase'],
  'nosql databases': ['nosql databases', 'nosql database', 'nosql', 'mongodb', 'cassandra', 'dynamodb', 'couchdb', 'couchbase'],
  'spring framework': ['spring framework', 'spring boot', 'spring mvc', 'spring security', 'spring data'],
  'jpa': ['jpa', 'java persistence api', 'jakarta persistence', 'hibernate', 'spring data jpa'],
  'ec2': ['ec2', 'amazon ec2', 'aws ec2'],
  'agile methods': ['agile methods', 'agile methodology', 'agile methodologies', 'agile', 'scrum'],
  'agile / scrum': ['agile / scrum', 'agile methods', 'agile methodology', 'agile methodologies', 'agile', 'scrum'],
  'restful api design': ['restful api design', 'rest api design', 'restful apis', 'restful api', 'rest apis', 'rest api', 'api design'],
  'ai-assisted development tools': [
    'ai-assisted development tools',
    'ai-assisted tools',
    'ai assisted development tools',
    'ai-assisted coding',
    'microsoft copilot',
    'github copilot',
    'ai coding assistant',
    'ai coding assistants',
  ],
  'ai-assisted tools': [
    'ai-assisted tools',
    'ai-assisted development tools',
    'ai assisted development tools',
    'ai-assisted coding',
    'microsoft copilot',
    'github copilot',
    'ai coding assistant',
    'ai coding assistants',
  ],
  'forecasting': ['forecasting', 'forecast', 'forecasts', 'forecast accuracy'],
  'data modeling': [
    'data modeling',
    'data model',
    'data models',
    'star schema',
    'star schemas',
    'snowflake schema',
    'dimensional model',
    'dimensional modeling',
    'entity relationship',
    'er diagram',
    'schema design',
  ],
  'excel': [
    'excel',
    'ms excel',
    'microsoft excel',
    'advanced excel',
    'vlookup',
    'xlookup',
    'pivot table',
    'pivot tables',
    'power query',
  ],
  'postgresql': ['postgresql', 'postgres', 'psql', 'rds postgres'],
  'ms sql server': [
    'ms sql server',
    'sql server',
    'ms sql',
    'mssql',
    't-sql',
    'tsql',
    'ssms',
    'ssis',
    'ssrs',
  ],
  'sql server': [
    'sql server',
    'ms sql server',
    'ms sql',
    'mssql',
    't-sql',
    'tsql',
    'ssms',
    'ssis',
    'ssrs',
  ],
  'google cloud': [
    'google cloud',
    'gcp',
    'bigquery',
    'cloud sql',
    'dataproc',
    'dataflow',
    'vertex ai',
    'looker',
  ],
  'gcp': [
    'gcp',
    'google cloud',
    'bigquery',
    'cloud sql',
    'dataproc',
    'dataflow',
    'vertex ai',
    'looker',
  ],
  'aws': [
    'aws',
    'amazon web services',
    'ec2',
    's3',
    'lambda',
    'rds',
    'redshift',
    'ecs',
    'eks',
    'sagemaker',
    'glue',
    'athena',
  ],
  'azure': [
    'azure',
    'microsoft azure',
    'aks',
    'azure kubernetes',
    'synapse',
    'azure data factory',
    'adf',
    'azure devops',
  ],
  'kubernetes': ['kubernetes', 'k8s', 'aks', 'eks', 'gke', 'helm'],
  'microservices': [
    'microservices',
    'microservice',
    'service-oriented',
    'distributed services',
    'spring boot services',
    'microservices architecture',
  ],
  'ci/cd': [
    'ci/cd',
    'ci / cd',
    'jenkins',
    'github actions',
    'gitlab ci',
    'bitbucket pipelines',
    'azure pipelines',
    'automated deployment',
    'continuous integration',
    'continuous delivery',
  ],
  'rest apis': [
    'rest apis',
    'rest api',
    'restful',
    'restful apis',
    'restful api design',
    'rest api design',
    'fastapi',
    'express.js',
    'spring boot',
    'swagger',
    'openapi',
    'graphql',
  ],
  'git': ['git', 'github', 'gitlab', 'bitbucket', 'version control', 'pull request', 'pr'],
  'git / github': ['git', 'github', 'gitlab', 'bitbucket', 'version control', 'pull request', 'pr'],
  'machine learning': ['machine learning', 'ml', 'deep learning', 'scikit-learn', 'tensorflow', 'pytorch'],
  'system design': ['system design', 'system architecture', 'distributed systems', 'high-level design', 'low-level design', 'software architecture', 'microservices architecture'],
  'unit / integration testing': ['unit test', 'unit testing', 'integration test', 'integration testing', 'jest', 'pytest', 'mocha', 'junit', 'automated tests', 'test coverage', 'tdd', 'test automation'],
  'unit testing': ['unit test', 'unit testing', 'integration test', 'integration testing', 'jest', 'pytest', 'mocha', 'junit', 'automated tests', 'test coverage', 'tdd'],
  'code review': ['code review', 'code reviews', 'pr review', 'pr reviews', 'peer review'],
  'devops': ['devops', 'ci/cd', 'ci / cd', 'docker', 'kubernetes', 'terraform', 'jenkins'],
  'jwt / oauth 2.0': [
    'jwt / oauth 2.0',
    'jwt',
    'oauth',
    'oauth2',
    'oauth 2.0',
    'rbac',
    'spring security',
    'authentication',
  ],
  'jwt': ['jwt', 'oauth', 'oauth2', 'oauth 2.0', 'rbac', 'spring security', 'authentication'],
  'oauth 2.0': ['oauth 2.0', 'oauth', 'oauth2', 'jwt', 'rbac', 'spring security', 'authentication'],
  'etl': [
    'etl',
    'elt',
    'data pipeline',
    'data pipelines',
    'cloud data pipelines',
    'airflow',
    'dbt',
    'spark',
    'pyspark',
    'data ingestion',
  ],
  'data pipelines': [
    'data pipelines',
    'data pipeline',
    'etl',
    'elt',
    'cloud data pipelines',
    'airflow',
    'dbt',
    'spark',
    'pyspark',
    'data ingestion',
  ],
  'etl pipelines': [
    'etl pipelines',
    'etl',
    'elt',
    'data pipeline',
    'data pipelines',
    'cloud data pipelines',
    'airflow',
    'dbt',
    'spark',
    'pyspark',
    'data ingestion',
  ],
  'requirements gathering (brd/frd)': [
    'requirements gathering (brd/frd)',
    'requirements gathering',
    'brd',
    'frd',
    'business requirements',
    'functional requirements',
    'user stories',
    'business requirements document',
    'functional requirements document',
  ],
  'kpi reporting': [
    'kpi reporting',
    'kpi',
    'kpis',
    'dashboards',
    'dashboard',
    'reporting metrics',
    'business metrics',
    'executive dashboards',
    'reporting',
  ],
  'statistical analysis': [
    'statistical analysis',
    'statistics',
    'hypothesis testing',
    'a/b testing',
    'regression',
    'statistical modeling',
  ],
  'rag': [
    'rag',
    'retrieval-augmented generation',
    'retrieval augmented generation',
    'retrieval-augmented generation (rag)',
    'faiss',
    'vector search',
  ],
  'retrieval-augmented generation': [
    'retrieval-augmented generation',
    'retrieval augmented generation',
    'retrieval-augmented generation (rag)',
    'rag',
    'faiss',
    'vector search',
  ],
  'llm': [
    'llm',
    'llms',
    'large language model',
    'large language models',
    'large language models (llm)',
    'med-palm',
    'genai',
    'generative ai',
  ],
  'llms': [
    'llms',
    'llm',
    'large language model',
    'large language models',
    'large language models (llm)',
    'med-palm',
    'genai',
    'generative ai',
  ],
  'large language models': [
    'large language models',
    'large language model',
    'large language models (llm)',
    'llm',
    'llms',
    'med-palm',
    'genai',
    'generative ai',
  ],
  'nlp': ['nlp', 'natural language processing'],
  'natural language processing': ['natural language processing', 'nlp'],
  'ner': ['ner', 'named entity recognition', 'named entity recognition (ner)'],
  'named entity recognition': ['named entity recognition', 'named entity recognition (ner)', 'ner'],
  'exploratory analysis': ['exploratory analysis', 'exploratory data analysis', 'eda'],
  'exploratory data analysis': ['exploratory data analysis', 'exploratory analysis', 'eda'],
  'eda': ['eda', 'exploratory data analysis', 'exploratory analysis'],
  'predictive models': ['predictive models', 'predictive model', 'predictive modeling', 'predictive analytics'],
  'predictive modeling': ['predictive modeling', 'predictive models', 'predictive model', 'predictive analytics'],
  'predictive analytics': ['predictive analytics', 'predictive modeling', 'predictive models', 'predictive model'],
  'data pipeline': [
    'data pipeline',
    'data pipelines',
    'etl',
    'elt',
    'cloud data pipelines',
    'airflow',
    'dbt',
    'spark',
    'pyspark',
    'data ingestion',
  ],
  'prompt design': ['prompt design', 'prompt engineering'],
  'prompt engineering': ['prompt design', 'prompt engineering'],
  'large language models (llms)': [
    'large language models (llms)',
    'large language models (llm)',
    'large language models',
    'large language model',
    'llm',
    'llms',
    'med-palm',
    'genai',
    'generative ai',
  ],
  'predictive analysis': ['predictive analysis', 'predictive modeling', 'predictive models', 'predictive analytics'],
  'stakeholder communication': [
    'stakeholder communication',
    'business stakeholders',
    'technical and business stakeholders',
    'executive stakeholders',
    'partnered with',
    'collaborated with',
  ],
  'cross-functional collaboration': [
    'cross-functional collaboration',
    'cross-functional',
    'collaborated with',
    'partnered with',
    'business teams',
    'technical and business stakeholders',
  ],
  'business intelligence (bi)': ['business intelligence (bi)', 'business intelligence', 'bi', 'power bi', 'tableau', 'looker', 'qlik'],
  'business intelligence': ['business intelligence', 'business intelligence (bi)', 'bi', 'power bi', 'tableau', 'looker', 'qlik'],
  'bi': ['bi', 'business intelligence', 'business intelligence (bi)', 'power bi', 'tableau', 'looker', 'qlik'],
  'agile delivery': ['agile delivery', 'agile delivery models', 'agile methodology', 'agile', 'scrum'],
  'agile delivery models': ['agile delivery models', 'agile delivery', 'agile methodology', 'agile', 'scrum'],
  'agile methodology': ['agile methodology', 'agile delivery', 'agile delivery models', 'agile', 'scrum'],
  'agentic ai': ['agentic ai', 'ai agents', 'ai agent', 'agentic', 'claude', 'autogen', 'langgraph', 'crewai'],
  'automation': ['automation', 'power automate', 'automated', 'workflow automation', 'rpa'],
  'aws data services': ['aws data services', 'aws', 'amazon web services', 'glue', 'athena', 'redshift', 's3', 'emr'],
  'acceptance criteria': ['acceptance criteria', 'uat', 'user acceptance testing', 'user stories', 'test scenarios'],
}

export const CANONICAL_SYNONYMS = KEYWORD_SYNONYMS

function testTermInText(term, text) {
  if (!term || !text) return false
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const regex = new RegExp(`(?:^|[^a-zA-Z0-9_#+.-])${escaped}(?:$|[^a-zA-Z0-9_#+.-])`, 'i')
  return regex.test(text)
}

function normalizeTokenForSkill(t) {
  let s = t.toLowerCase().trim()
  if (s.length > 3 && s.endsWith('ies')) s = s.slice(0, -3) + 'y'
  else if (s.length > 3 && s.endsWith('s') && !s.endsWith('ss')) s = s.slice(0, -1)
  return s
}

const BA_EQUIVALENCE_RULES = [
  { kw: /\bbrds?\b/i, text: /\bbrds?(?:\s*\/\s*frds?)?\b|\bbusiness\s+requirements?\s+doc/i },
  { kw: /\bfrds?\b/i, text: /\bfrds?\b|\bbrds?\s*\/\s*frds?\b|\bfunctional\s+requirements?\s+doc/i },
  { kw: /\bas-?is\s*\/?\s*to-?be/i, text: /\bas-?is\s*(?:\/|and|to)?\s*to-?be\b/i },
  { kw: /\broot-?cause/i, text: /\broot-?cause\b|\bgap\s+(?:and|&)\s+root-?cause\b/i },
  { kw: /\btraceability\b/i, text: /\btraceability\s+matri(?:x|ces)\b|\brequirements?\s+traceability\b/i },
  { kw: /\bdefect\s+triage\b/i, text: /\b(?:triaged|triaging|triage)\s+(?:\w+\s+)?defects?\b|\bdefect\s+(?:logging\s+and\s+)?triage\b/i },
  { kw: /\breconciliation\b/i, text: /\breconcil(?:e|ed|ing|iation)\b/i },
  { kw: /\brequirements?\s+gathering\b/i, text: /\b(?:captured|clarif(?:y|ied)|elicited|gathered|documented)\s+(?:business\s+|functional\s+|system\s+)?requirements?\b/i },
  { kw: /^(?:nlp|natural\s+language\s+processing)$/i, text: /\b(?:nlp|natural\s+language\s+processing)\b/i },
  { kw: /^(?:llms?|large\s+language\s+models?)$/i, text: /\b(?:llms?|large\s+language\s+models?)\b/i },
  { kw: /^(?:predictive\s+modeling|predictive\s+analytics)$/i, text: /\b(?:predictive\s+modeling|predictive\s+analytics)\b/i },
  { kw: /^(?:stakeholder\s+communication|cross-functional\s+collaboration)$/i, text: /\b(?:partnered|collaborated|worked)\s+with\b|\bbusiness\s+stakeholders?\b|\bcross-?functional\b/i },
]

const SKILL_STOP_TOKENS = new Set(['and', 'or', 'of', 'the', 'for', 'in', 'on', 'to', 'with', 'process', 'mapping', 'analysis', 'management', 'tools'])

/**
 * Checks if a keyword or any of its canonical synonyms is mentioned in a text block.
 */
// Round49: garbage-type guard — object/true/array keyword crash ya
// "[object Object]" match, [90]/[100] Core tier, khaali keyword par
// Kafka prep cheatsheet fake banta tha.
const str49 = (v) => (typeof v === 'string' ? v : '')
const count49 = (v) => {
  if (typeof v === 'number' && Number.isFinite(v)) return v
  if (typeof v === 'string' && /^\d+(\.\d+)?$/.test(v.trim())) return Number(v.trim())
  return null
}

export function keywordMatchesText(keyword, text) {
  if (typeof keyword !== 'string' || typeof text !== 'string' || !keyword.trim() || !text) return false
  const lowerKw = keyword.toLowerCase().trim()

  // 0. BA / Domain equivalence rules (BRDs/FRDs, As-Is/To-Be maps, root-cause reviews, traceability matrix, captured requirements)
  for (const rule of BA_EQUIVALENCE_RULES) {
    if (rule.kw.test(lowerKw) && rule.text.test(text)) {
      return true
    }
  }

  // 1. Direct synonym matching
  const synonyms = KEYWORD_SYNONYMS[lowerKw] || []
  if (synonyms.some((syn) => testTermInText(syn, text))) {
    return true
  }

  // 2. Handle slash combinations e.g. "JWT / OAuth 2.0" or "BRD/FRD"
  if (lowerKw.includes('/')) {
    const parts = lowerKw.split('/').map((p) => p.trim()).filter(Boolean)
    if (parts.some((p) => keywordMatchesText(p, text))) return true
  }

  // 3. Common tech variations
  if (lowerKw === 'node.js') {
    return /\bnode(?:\.js)?\b/i.test(text) || /\bnodejs\b/i.test(text)
  }
  if (lowerKw === 'next.js') {
    return /\bnext(?:\.js)?\b/i.test(text) || /\bnextjs\b/i.test(text)
  }
  if (lowerKw === 'react') {
    return /\breact(?:\.js)?\b/i.test(text) || /\breactjs\b/i.test(text)
  }
  if (lowerKw === 'spring boot') {
    return /\bspring\s*boot\b/i.test(text) || (/\bspring\b/i.test(text) && /\bboot\b/i.test(text))
  }
  if (lowerKw === 'system design') {
    return /\bsystem\s+design\b/i.test(text) || /\barchitecture\b/i.test(text)
  }

  // 4. Word-boundary regex match
  if (testTermInText(lowerKw, text)) return true

  // 5. Normalized plural/hyphen/slash token-overlap match
  const normalizedTextTokens = new Set(
    text.toLowerCase().replace(/[/\-_,().]+/g, ' ').split(/\s+/).filter(Boolean).map(normalizeTokenForSkill)
  )
  const kwTokens = lowerKw
    .replace(/[/\-_,().]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !SKILL_STOP_TOKENS.has(t))
    .map(normalizeTokenForSkill)

  if (kwTokens.length >= 1 && kwTokens.every((t) => normalizedTextTokens.has(t))) {
    return true
  }

  return false
}

export function decodeHtmlEntities(str) {
  // Round74: array passthrough — caller .trim() par crash/fake skill.
  if (!str || typeof str !== 'string') return ''
  return str
    .replace(/&(?:amp|Amp);?/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
}

/**
 * Canonicalizes common tech skill variations and near-duplicates to a single standard name.
 */
export function canonicalizeSkillName(rawSkill) {
  if (!rawSkill || typeof rawSkill !== 'string') return ''
  const trimmed = decodeHtmlEntities(rawSkill).trim()
  if (!trimmed) return ''

  const lower = trimmed.toLowerCase()

  if (/^ci[\s\/-]?cd(\s*(pipelines?|principles?|workflows?|practices?))?$/i.test(lower)) return 'CI/CD'
  if (/^(rest\s*apis?|restful\s*apis?|restful\s+api\s+design|rest\s+api\s+design|apis?|api\s*design|rest|restful|api)$/i.test(lower)) return 'REST APIs'
  if (/^(javascript|java\s*script)$/i.test(lower)) return 'JavaScript'
  if (/^css3?$/i.test(lower)) return 'CSS' // CSS/CSS3 one skill: CSS3 held => CSS never missing
  if (/^html5?$/i.test(lower)) return 'HTML' // HTML/HTML5 one skill, same rule as CSS
  if (/^nosql(\s+databases?)?$/i.test(lower)) return 'NoSQL' // duplicate-variant merge, not two gaps
  if (/^(jpa|java\s+persistence\s+api|jakarta\s+persistence(\s+api)?)$/i.test(lower)) return 'JPA'
  if (/^(?:amazon\s+|aws\s+)?ec2$/i.test(lower)) return 'EC2'
  if (/^ai[-\s]assisted\s+(?:development\s+)?tools?$/i.test(lower)) return 'AI-assisted development tools'
  if (/^ai\s+coding\s+assistants?$/i.test(lower)) return 'AI-assisted development tools'
  if (/^(?:ms\s+|microsoft\s+)?sql\s*server$/i.test(lower)) return 'SQL Server'
  if (/^(agile(?:\s+(?:methods?|development\s+methodologies|environment|delivery(?:\s+models?)?|methodolog(?:y|ies)))?|scrum|agile\s*[\/-]\s*scrum)$/i.test(lower)) return 'Agile / Scrum'
  if (/^microservices?(\s*architecture)?$/i.test(lower)) return 'Microservices'
  if (/^docker(\s*containers?)?$/i.test(lower)) return 'Docker'
  if (/^(kubernetes|k8s)$/i.test(lower)) return 'Kubernetes'
  if (/^unit\s*(testing|tests?)$/i.test(lower)) return 'Unit Testing'
  if (/^(test\s*automation|automated\s*testing|automation\s*testing)$/i.test(lower)) return 'Test Automation'
  if (/^git(\s*(version\s*control|vcs))?$/i.test(lower)) return 'Git'
  if (/^(aws|amazon\s*web\s*services)$/i.test(lower)) return 'AWS'
  if (/^(gcp|google\s*cloud(\s*platform)?)$/i.test(lower)) return 'GCP'
  if (/^(azure|microsoft\s*azure)$/i.test(lower)) return 'Azure'
  if (/^(postgresql|postgres)$/i.test(lower)) return 'PostgreSQL'
  if (/^(system\s*design|system\s*architecture)$/i.test(lower)) return 'System Design'
  if (/^(data\s*modeling|data\s*model)$/i.test(lower)) return 'Data Modeling'
  if (/^(power\s*bi|powerbi)$/i.test(lower)) return 'Power BI'
  if (/^(react|react\.?js|reactjs)$/i.test(lower)) return 'React'
  if (/^(node\.?js|nodejs|node)$/i.test(lower)) return 'Node.js'
  if (/^(next\.?js|nextjs)$/i.test(lower)) return 'Next.js'
  if (/^(vue|vue\.?js|vuejs)$/i.test(lower)) return 'Vue.js'
  if (/^(angular|angular\.?js|angularjs)$/i.test(lower)) return 'Angular'
  if (/^(sql\s*queries|sql\s*database)$/i.test(lower)) return 'SQL'
  if (/^(graphql\s*apis?)$/i.test(lower)) return 'GraphQL'
  if (/^(nlp|natural\s+language\s+processing)$/i.test(lower)) return 'NLP'
  if (/^(llms?|large\s+language\s+models?)$/i.test(lower)) return 'LLMs'
  if (/^(predictive\s+modeling|predictive\s+analytics)$/i.test(lower)) return 'Predictive Modeling'
  if (/^etl\s*[/&+]?\s*elt$|^elt\s*[/&+]?\s*etl$|^etl$|^elt$/i.test(lower)) return 'ETL/ELT'
  if (/^python(\s*\([^)]+\))?$/i.test(lower)) return 'Python'
  if (/^power\s*bi(\s*\([^)]+\))?$/i.test(lower)) return 'Power BI'
  if (/^brds?\s*\/\s*frds?$/i.test(lower)) return 'BRD/FRD'
  if (/^as-?is\s*\/\s*to-?be(\s+(?:process\s+)?mapping|\s+maps?)?$/i.test(lower)) return 'As-Is/To-Be Process Mapping'
  if (/^(?:requirements?\s+)?traceability(?:\s+matri(?:x|ces))?$/i.test(lower)) return 'Requirements Traceability'
  if (/^(?:gap\s*(?:&|and)\s*)?root-?cause\s+(?:analysis|reviews?)$/i.test(lower)) return 'Gap & Root-Cause Analysis'
  // Duplicate-variant merge (live-bucket critic): the same skill under two
  // names double-counted the benchmark denominator.
  if (/^data\s*warehous(?:e|es|ing)$/i.test(lower)) return 'Data Warehouse'
  if (/^(?:bi|business\s+intelligence(?:\s*\(bi\))?)$/i.test(lower)) return 'Business Intelligence (BI)'
  if (/^data\s*visualiz(?:ation|ing)$|^data\s*visualisation$/i.test(lower)) return 'Data Visualization'
  if (/^(?:ms\s+|microsoft\s+)?excel$/i.test(lower)) return 'Excel'
  if (/^power\s*query$/i.test(lower)) return 'Power Query'

  return trimmed
}

export function computeMarketSkillTier(jdIn = 0, totalIn = 0, existingCategory = null, forceRebalance = false) {
  const jdCount = count49(jdIn) ?? 0
  const totalJds = count49(totalIn) ?? 0
  const pct = totalJds > 0 ? Math.round((jdCount / totalJds) * 100) : 0
  // A 1-2 JD skill is never Core/Supporting, whatever tag the bucket
  // shipped with (live-bucket critic: 1/49 and 4/49-domain-lifted skills
  // became missingCore).
  if (totalJds >= 8 && jdCount < 3) return 'Bonus'
  // A shipped "Core" tag below the 12% core threshold does not survive:
  // 4/49 (8%) is Supporting, not missingCore material.
  if (totalJds >= 8 && existingCategory === 'Core' && pct < 12) {
    return pct >= 5 && jdCount >= 3 ? 'Supporting' : 'Bonus'
  }
  if (totalJds >= 8 && existingCategory === 'Supporting' && pct < 5) return 'Bonus'
  if (!forceRebalance && (existingCategory === 'Core' || existingCategory === 'Supporting' || existingCategory === 'Bonus')) {
    return existingCategory
  }
  if (pct >= 12 && jdCount >= 3) return 'Core'
  if (pct >= 5 && pct < 12 && jdCount >= 3) return 'Supporting'
  return 'Bonus'
}

const MARKET_NOISE_SKILLS_RE = /^(?:usd|job-related|operating|power|word|powerpoint|control)$/i

function isConcreteTechSkillChip(skill) {
  if (!skill || typeof skill !== 'string') return false
  const s = decodeHtmlEntities(skill).trim()
  if (s.length < 2 || s.length > 35) return false
  if (/&(?:amp|Amp);?/i.test(s)) return false
  const wordCount = s.split(/\s+/).length
  if (wordCount > 3) return false
  if (/^(?:stakeholder collaboration|cross-functional collaboration|communication|team player|leadership|problem solving|process automation)$/i.test(s)) return false
  return true
}

/**
 * Computes deterministic Keyword & JD Alignment
 *
 * @param {Object} params
 * @param {Object} params.canonicalResume - Parsed resume structure
 * @param {string} [params.targetJobDescription] - Raw active JD text if provided
 * @param {string} [params.targetRole] - Target role title
 * @param {Object} [params.marketProfile] - Active market profile from retriever
 * @returns {Object} Structured keywordAlignment payload
 */
export function computeKeywordAlignment({
  canonicalResume,
  targetJobDescription = '',
  targetRole = '',
  marketProfile = null,
  detectedDomain = '',
  industryVertical = null,
}) {
  // 1. Gather Candidate Text Corpi including project tech headers & summaries
  // Canonical carries BOTH experience and experiences (same array at parse
  // time); rewrite passes update experiences, so prefer it or after-match
  // silently reads pre-rewrite bullet text.
  const expItems = canonicalResume?.experiences || canonicalResume?.experience || canonicalResume?.work_experience || []
  const expAndProjBullets = [
    ...expItems.flatMap((e) => [
      e.role || e.title || '',
      e.company || e.employer || '',
      ...(e.bullets || []).map((b) => (typeof b === 'string' ? b : b.text || '')),
    ]),
    ...(canonicalResume?.projects || []).flatMap((p) => [
      p.title || '',
      p.techStack || '',
      ...(p.bullets || []).map((b) => (typeof b === 'string' ? b : b.text || '')),
    ]),
  ].filter(Boolean)
  const expAndProjText = expAndProjBullets.join('\n')
  // Paid experience ONLY (no projects/summary/skills): domain detection
  // must not fire off a side project's "clinical" mention and lift a
  // whole healthcare skill set into Core (live-bucket critic).
  const paidExperienceText = expItems.flatMap((e) => [
    e.role || e.title || '',
    e.company || e.employer || '',
    ...(e.bullets || []).map((b) => (typeof b === 'string' ? b : b.text || '')),
  ]).filter(Boolean).join('\n')

  const roleName = targetRole || canonicalResume?.candidate?.targetRole || inferRoleFromKeywordFrequency(expAndProjText) || 'Professional'
  const isJdProvided = Boolean(targetJobDescription && targetJobDescription.trim().length > 40)

  const declaredSkills = []
  const rawSkillsValue = canonicalResume?.skills || []
  const rawSkillsArray = Array.isArray(rawSkillsValue)
    ? rawSkillsValue
    : (typeof rawSkillsValue === 'object' && rawSkillsValue !== null
        ? Object.values(rawSkillsValue).flat()
        : [rawSkillsValue])
  for (const s of rawSkillsArray) {
    const rawName = typeof s === 'string' ? s : s.name || s.text || ''
    if (!rawName) continue
    const decodedName = decodeHtmlEntities(rawName)
    // Handle category prefixes like "Backend & Cloud: ..."
    const content = decodedName.includes(':') ? decodedName.split(':').slice(1).join(':') : decodedName
    // Split on commas, semicolons, or pipe OUTSIDE parentheses only.
    // A naive split turned "AWS (EC2, S3, Lambda)" into "AWS (EC2" /
    // "S3" / "Lambda)", dropping AWS, EC2 and Lambda as unbalanced
    // fragments — EC2 then read as missing while literally listed.
    const tokens = []
    let depth = 0
    let current = ''
    for (const ch of content) {
      if (ch === '(') depth += 1
      else if (ch === ')') depth = Math.max(0, depth - 1)
      if (depth === 0 && (ch === ',' || ch === ';' || ch === '|')) {
        tokens.push(current)
        current = ''
      } else {
        current += ch
      }
    }
    tokens.push(current)
    for (let token of tokens) {
      token = decodeHtmlEntities(token.trim().replace(/^[-•*▪]\s*/, '').replace(/[.]+$/, ''))
      if (!token || token.length < 2) continue

      // Ignore noise tokens or fragments
      if (/^\d+\.?\w*(\s*\(.*\))?$/.test(token)) continue
      if (/^(and|or|etc|tools|languages|frameworks|emerging)$/i.test(token)) continue
      if (token.includes('(') && !token.includes(')')) continue
      if (!token.includes('(') && token.includes(')')) continue

      // Extract from parenthetical if well formed: e.g. "AWS (EC2, Lambda)" -> "AWS", "EC2", "Lambda"
      const parenMatch = token.match(/^(.*?)\((.*?)\)$/)
      if (parenMatch) {
        const lead = parenMatch[1].trim()
        if (lead && lead.length >= 2 && !/^\d/.test(lead)) declaredSkills.push(lead)
        parenMatch[2].split(/[,/]/).forEach((sub) => {
          const subClean = sub.trim()
          if (subClean && subClean.length >= 2 && !/^\d/.test(subClean)) declaredSkills.push(subClean)
        })
      } else if (!/^\d/.test(token) && token.length >= 2 && token.length <= 40) {
        declaredSkills.push(token)
      }
    }
  }
  const skillsText = declaredSkills.filter(isGenuineTechnicalSkill).join(', ')
  const summaryText = typeof canonicalResume?.summary === 'string' ? canonicalResume.summary : (canonicalResume?.summary?.text || '')
  const fullResumeText = `${expAndProjText}\n${skillsText}\n${summaryText}`

  // 1. Gather all candidate text across experience, projects, skills, and summary
  // Raw + canonical spellings, so a declared "HTML5"/"Agile" meets a
  // canonical target "HTML"/"Agile / Scrum" on the direct check too.
  const candidateSkillsSet = new Set(
    declaredSkills.flatMap((s) => [s.toLowerCase().trim(), canonicalizeSkillName(s).toLowerCase()])
  )

  const roleLower = roleName.toLowerCase()
  let packKey = 'general-professional'
  if (/\b(?:ai|ml|machine\s*learning|deep\s*learning|nlp|llm|computer\s*vision)\b/i.test(roleLower)) packKey = 'ai-ml-engineer'
  else if (/data\s*(&|\+|and|\/)?\s*(business\s*)?analyst|business\s*analyst|analytics|bi\b/i.test(roleLower)) packKey = 'data-analyst'
  else if (/devops|sre|cloud|platform|infrastructure/i.test(roleLower)) packKey = 'devops-engineer'
  else if (/data\s*engineer|big\s*data|data\s*platform/i.test(roleLower)) packKey = 'data-engineer'
  else if (/qa|sdet|test/i.test(roleLower)) packKey = 'qa-engineer'
  else if (/security|cyber/i.test(roleLower)) packKey = 'security-engineer'
  else if (/software|developer|full\s*stack|backend|frontend|web\s*developer|programmer|engineer/i.test(roleLower)) packKey = 'software-engineer'
  else if (/product\s*(manager|owner|lead)/i.test(roleLower)) packKey = 'product-manager'
  else if (/project\s*(manager|lead)|operations|scrum\s*master/i.test(roleLower)) packKey = 'project-manager'
  else if (/sales|account\s*exec|business\s*development|bdr|sdr/i.test(roleLower)) packKey = 'sales'
  else if (/marketing|growth|seo|brand/i.test(roleLower)) packKey = 'marketing'
  else if (/finance|financial|accounting|accountant|auditor/i.test(roleLower)) packKey = 'finance'
  else if (/nurse|nursing|clinical|healthcare|patient|medical/i.test(roleLower)) packKey = 'clinical-healthcare'
  else packKey = 'general-professional'

  // 2. Determine Target Keywords (Core Market Benchmark)
  let targetKeywords = []
  if (isJdProvided) {
    const extractedJdSkills = extractSkillsFromJd(targetJobDescription)
    targetKeywords = Array.from(new Set(
      extractedJdSkills
        .map(canonicalizeSkillName)
        .filter(isGenuineTechnicalSkill)
    ))
  }

  // jobs[] is the ground truth denominator. Declared sampleSize drifted
  // from it (49 declared vs 48 jobs; 50 vs 49) and every percentage was
  // computed against the wrong N (live-bucket critic).
  // Round61: sampleSize ['100'] Number() se asal JD denominator/market_profile fake
  const declaredSampleSize = count49(marketProfile?.sampleSize) ?? count49(marketProfile?.totalAnalyzed) ?? 0
  const actualJobsCount = Array.isArray(marketProfile?.jobs) ? marketProfile.jobs.length : null
  const sampleSizeMismatch = (actualJobsCount != null && actualJobsCount > 0 &&
    declaredSampleSize > 0 && declaredSampleSize !== actualJobsCount)
    ? { declaredSampleSize, actualJobsCount, resolvedSampleSize: actualJobsCount }
    : null
  const sampleSize = actualJobsCount != null && actualJobsCount > 0
    ? actualJobsCount
    : declaredSampleSize
  if (sampleSizeMismatch) {
    console.warn(`[DATA-INTEGRITY] sampleSize mismatch for "${roleName}": declared ${declaredSampleSize} vs jobs.length ${actualJobsCount}; using jobs.length and recalculating percentages.`)
  }
  if (!isJdProvided && sampleSize < 8) {
    console.warn(`[DATA-INTEGRITY] Market bucket for "${roleName}" has ${sampleSize} JDs (< 8 threshold). Suppressing synthetic market percentages to prevent cross-role distortion.`)
  }

  const hasRealMarketProfile = Boolean(
    marketProfile &&
    Array.isArray(marketProfile.skills) &&
    marketProfile.skills.length > 0 &&
    sampleSize >= 8
  )

  const totalRealJds = sampleSize
  const marketDataPending = !isJdProvided && !hasRealMarketProfile

  // Build deduplicated market skills map with canonical naming & auto-tiering
  const marketSkillsMap = new Map()
  let benchmarkComposition = null
  if (hasRealMarketProfile) {
    const coreTaggedCount = marketProfile.skills.filter(
      (s) => typeof s === 'object' && String(s?.category || '').toLowerCase() === 'core'
    ).length
    const forceRebalance = marketProfile.skills.length > 0 && (coreTaggedCount / marketProfile.skills.length) > 0.7

    for (const item of marketProfile.skills) {
      const rawName = typeof item === 'string' ? item : (typeof item?.name === 'string' ? item.name : typeof item?.skill === 'string' ? item.skill : '')
      const name = canonicalizeSkillName(rawName)
      if (!name || !isGenuineTechnicalSkill(name) || MARKET_NOISE_SKILLS_RE.test(name.trim())) continue

      const key = name.toLowerCase()
      const realCount = typeof item === 'object' && item ? (count49(item.count) ?? count49(item.frequency) ?? 0) : 1
      // Stored percentage was computed against the declared N; on mismatch
      // recalculate from count / jobs.length instead of trusting it.
      const realPercentage = (!sampleSizeMismatch && typeof item === 'object' && item && count49(item.percentage) != null)
        ? count49(item.percentage)
        : (totalRealJds > 0 ? Math.min(100, Math.round((realCount / totalRealJds) * 100)) : null)
      const tier = computeMarketSkillTier(
        realCount,
        totalRealJds,
        typeof item === 'object' ? item.category : null,
        forceRebalance
      )

      if (marketSkillsMap.has(key)) {
        const existing = marketSkillsMap.get(key)
        existing.count = Math.max(existing.count, realCount)
        existing.frequency = Math.max(existing.frequency, realCount)
        existing.percentage = Math.max(existing.percentage ?? 0, realPercentage ?? 0)
        existing.category = computeMarketSkillTier(existing.count, totalRealJds, existing.category, true)
      } else {
        marketSkillsMap.set(key, {
          name,
          count: realCount,
          frequency: realCount,
          percentage: realPercentage,
          totalJds: totalRealJds,
          category: tier,
        })
      }
    }

    // Keep all real marketProfile.skills untouched; only merge niche domainSkills when industryVertical is non-null & matches
    const vertLow = String(industryVertical || '').toLowerCase().trim()
    const hasIndustryVertical = Boolean(vertLow) && vertLow !== 'general' && vertLow !== 'null'
    if (!isJdProvided && hasIndustryVertical && marketProfile.domainSkills && typeof marketProfile.domainSkills === 'object') {
      const vertTokens = vertLow.split(/[^a-z0-9]+/).filter((t) => t.length >= 3)
      for (const [dom, list] of Object.entries(marketProfile.domainSkills)) {
        if (!Array.isArray(list)) continue
        const domLow = String(dom || '').toLowerCase()
        const matchesVertical = domLow === vertLow || vertTokens.some((t) => domLow.includes(t) || vertLow.includes(domLow))
        if (!matchesVertical) continue

        for (const entry of list) {
          const skName = canonicalizeSkillName(typeof entry?.name === 'string' ? entry.name : '')
          const skLow = skName.toLowerCase()
          if (!skName || !isGenuineTechnicalSkill(skName) || MARKET_NOISE_SKILLS_RE.test(skName)) continue
          const cnt = count49(entry?.jdCount) ?? count49(entry?.count) ?? 0
          const pct = sampleSizeMismatch && totalRealJds > 0
            ? Math.min(100, Math.round((cnt / totalRealJds) * 100))
            : (count49(entry?.pct) ?? count49(entry?.percentage) ?? 0)
          // 1-2 JD domain skill is never Core, whatever the tag says.
          const cat = cnt < 3 ? 'Bonus' : (pct >= 12 ? 'Core' : (pct >= 5 ? 'Supporting' : 'Bonus'))
          const existing = marketSkillsMap.get(skLow)
          if (existing) {
            existing.percentage = Math.max(existing.percentage ?? 0, pct)
            existing.count = Math.max(existing.count ?? 0, cnt)
            if (cat === 'Core' && existing.count >= 3) existing.category = 'Core'
          } else {
            marketSkillsMap.set(skLow, {
              name: skName,
              count: cnt,
              frequency: cnt,
              percentage: pct,
              totalJds: totalRealJds,
              category: cat,
            })
          }
        }
      }
    }

    const totalInDomainMatched = []
    // Domain-Filtered JD Lift: when scraped jobs[] are available, boost skills with >= 25% in-domain frequency into Core
    if (!isJdProvided && Array.isArray(marketProfile.jobs) && marketProfile.jobs.length > 0) {
      const DOMAIN_JD_MATCHERS = {
        healthcare: /\b(medicaid|medicare|healthcare|payer|claims|hipaa|icd-?10|cpt|edi\s*837|edi\s*835|x12|hl7|fhir|ehr|emr|provider\s+billing|clinical)\b/i,
        fintech: /\b(fintech|payment\s+rails|ach|swift|kyc|aml|pci-?dss|stripe|plaid|gaap|ifrs|financial\s+modeling|fp&a|reconciliation|derivatives)\b/i,
        supplyChain: /\b(supply\s+chain|logistics|procurement|inventory|warehouse|erp|sap\s*mm|sku|3pl|wms|tms)\b/i,
      }
      // Candidate domain from PAID experience only. detectedDomain /
      // summary / skills / side projects do not count: a supply-chain
      // analyst with a clinical side project is not a healthcare
      // candidate, and HIPAA must not lift into missingCore for them.
      const candHealth = DOMAIN_JD_MATCHERS.healthcare.test(paidExperienceText)
      const candFintech = !candHealth && DOMAIN_JD_MATCHERS.fintech.test(paidExperienceText)
      const candSupply = !candHealth && !candFintech && DOMAIN_JD_MATCHERS.supplyChain.test(paidExperienceText)
      const domainRe = candHealth ? DOMAIN_JD_MATCHERS.healthcare : (candFintech ? DOMAIN_JD_MATCHERS.fintech : (candSupply ? DOMAIN_JD_MATCHERS.supplyChain : null))

      if (domainRe) {
        const inDomainJobs = marketProfile.jobs.filter((j) => {
          const jText = `${j?.title || ''} ${j?.normalizedDescription || j?.description || ''} ${Array.isArray(j?.skills) ? j.skills.join(' ') : ''}`
          return domainRe.test(jText)
        })
        if (inDomainJobs.length >= 5) {
          totalInDomainMatched.push(...inDomainJobs)
          const jobTexts = inDomainJobs.map((j) =>
            `${j?.title || ''} ${j?.normalizedDescription || j?.description || ''} ${Array.isArray(j?.skills) ? j.skills.join(' ') : ''}`
          )
          // Collect candidate skills to test: existing marketSkillsMap entries + skills listed on in-domain JDs
          const candidateSkillNames = new Set(Array.from(marketSkillsMap.values()).map((v) => v.name))
          for (const j of inDomainJobs) {
            for (const rawS of (j?.skills || [])) {
              const canon = canonicalizeSkillName(rawS)
              if (canon && isGenuineTechnicalSkill(canon) && !MARKET_NOISE_SKILLS_RE.test(canon.trim())) {
                candidateSkillNames.add(canon)
              }
            }
          }
          for (const sName of candidateSkillNames) {
            let inDomainCount = 0
            for (const jt of jobTexts) {
              if (keywordMatchesText(sName, jt)) inDomainCount++
            }
            const inDomainPct = Math.round((inDomainCount / inDomainJobs.length) * 100)
            const key = sName.toLowerCase()
            const existingForLift = marketSkillsMap.get(key)
            // Overall JD count >= 3 is mandatory for a Core lift: 25% of a
            // small in-domain subset can be a single JD (1/49 became Core).
            const overallCount = Math.max(existingForLift?.count || 0, inDomainCount)
            if (inDomainPct >= 25 && overallCount >= 3) {
              const existing = existingForLift
              if (existing) {
                existing.category = 'Core'
                existing.inDomainPct = inDomainPct
                existing.inDomainBoosted = true
              } else {
                marketSkillsMap.set(key, {
                  name: sName,
                  count: inDomainCount,
                  frequency: inDomainCount,
                  // percentage = overall share; in-domain share stays separate
                  percentage: totalRealJds > 0 ? Math.min(100, Math.round((inDomainCount / totalRealJds) * 100)) : inDomainPct,
                  totalJds: totalRealJds,
                  category: 'Core',
                  inDomainPct,
                  inDomainBoosted: true,
                })
              }
            }
          }
        }
      }
    }

    // Benchmark selection: Core market benchmark (20–30 clean core skills)
    // 1. Sort all deduplicated skills by market percentage descending
    const allMarketList = Array.from(marketSkillsMap.values()).sort(
      (a, b) => (b.inDomainBoosted ? 1 : 0) - (a.inDomainBoosted ? 1 : 0) || (b.percentage ?? 0) - (a.percentage ?? 0) || (b.count ?? 0) - (a.count ?? 0)
    )

    // Helper: determine if candidate already has this skill anywhere in their resume
    const candidateHasSkill = (skillName) => {
      const sLower = skillName.toLowerCase()
      if (candidateSkillsSet.has(sLower)) return true
      if (keywordMatchesText(skillName, expAndProjText)) return true
      if (keywordMatchesText(skillName, skillsText)) return true
      if (keywordMatchesText(skillName, summaryText)) return true
      if (keywordMatchesText(skillName, fullResumeText)) return true
      for (const [childSkill, parents] of Object.entries(SKILL_PARENT_CHILD_MAP)) {
        if (parents.some((p) => p.toLowerCase() === sLower)) {
          if (candidateSkillsSet.has(childSkill.toLowerCase()) || keywordMatchesText(childSkill, fullResumeText)) {
            return true
          }
        }
      }
      return false
    }

    const candidateHeldMarket = []
    const candidateMissingMarket = []

    for (const item of allMarketList) {
      if (candidateHasSkill(item.name)) {
        candidateHeldMarket.push(item)
      } else {
        candidateMissingMarket.push(item)
      }
    }

    // Exclude Bonus (< 5% or jdCount <= 2) skills from missing benchmark & matchRate penalties (unless boosted by in-domain JD lift)
    const actionableMissing = candidateMissingMarket.filter(
      (s) => s.inDomainBoosted || (s.category !== 'Bonus' && (s.percentage == null || s.percentage >= 5) && (s.count == null || s.count >= 3))
    )
    let selectedMissing = actionableMissing.filter((s) => s.inDomainBoosted || s.category === 'Core' || (s.percentage != null && s.percentage >= 12))
    if (selectedMissing.length < 15) {
      const needed = Math.min(20, actionableMissing.length)
      selectedMissing = actionableMissing.slice(0, needed)
    } else if (selectedMissing.length > 25) {
      selectedMissing = selectedMissing.slice(0, 25)
    }

    // Candidate-held skills are kept, EXCEPT count-1 junk: a skill 1 JD
    // asked for is not benchmark material, and keeping it padded the
    // denominator (live-bucket critic). Composition is reported so the
    // denominator can always be audited.
    const heldInBenchmark = candidateHeldMarket.filter((s) => (s.count ?? 0) >= 2 || s.inDomainBoosted)
    const excludedLowCountHeld = candidateHeldMarket
      .filter((s) => !heldInBenchmark.includes(s))
      .map((s) => ({ name: s.name, count: s.count ?? 0, percentage: s.percentage ?? null }))
    const coreBenchmark = [...heldInBenchmark, ...selectedMissing]
    benchmarkComposition = {
      heldCount: heldInBenchmark.length,
      missingCount: selectedMissing.length,
      total: coreBenchmark.length,
      excludedLowCountHeld,
      note: 'Benchmark = candidate-held market skills (JD count >= 2) + selected actionable missing skills. Count-1 held skills are excluded from the denominator and listed here.',
    }
    targetKeywords = coreBenchmark.map((s) => s.name)
  }

  // Deduplicate targetKeywords preserving order
  targetKeywords = Array.from(new Set(targetKeywords.filter(isGenuineTechnicalSkill)))

  const allMarketSkills = targetKeywords.map((name, _idx) => {
    const existing = marketSkillsMap.get(name.toLowerCase())
    if (existing && typeof existing === 'object') {
      const realCount = existing.count || existing.frequency || 1
      const realPercentage = existing.percentage != null
        ? existing.percentage
        : (totalRealJds > 0 ? Math.min(100, Math.round((realCount / totalRealJds) * 100)) : null)
      return {
        ...existing,
        name,
        frequency: realCount,
        count: realCount,
        totalJds: totalRealJds,
        percentage: realPercentage,
      }
    }
    if (isJdProvided) {
      return {
        name,
        frequency: totalRealJds || 1,
        totalJds: totalRealJds || 1,
        percentage: 100,
      }
    }

    return {
      name,
      frequency: 0,
      totalJds: 0,
      percentage: null,
    }
  })

  // 3. Separate candidate's verified skills vs GENUINELY missing skills (NO CAPPING)
  const matchedInExperience = []
  const skillsOnlyUnverified = []
  // Summary-only mentions are CLAIMED, never proven (live-bucket critic:
  // summary Snowflake/Databricks/Fabric/HIPAA/AWS/Azure raised match%).
  // Only an experience/project bullet proves a skill.
  const summaryOnlyClaimed = []
  const missingMarketSkillsRanked = []

  const bucketKey = marketProfile?.bucketKey || ''
  const isSeniorBucket = /6-8|8\+/.test(bucketKey)
  const experienceRolesCount = (canonicalResume?.experience || []).length
  const isSeniorCandidate = isSeniorBucket || experienceRolesCount >= 3

  // Exclude niche domainSkills from marketProfile.domainSkills whose tagged industry conflicts with industryVertical (or when industryVertical is null)
  const conflictingDomainSkillSet = new Set()
  const activeVertLow = String(industryVertical || '').toLowerCase().trim()
  const activeHasVert = Boolean(activeVertLow) && activeVertLow !== 'general' && activeVertLow !== 'null'
  const activeVertTokens = activeHasVert ? activeVertLow.split(/[^a-z0-9]+/).filter((t) => t.length >= 3) : []
  if (marketProfile?.domainSkills && typeof marketProfile.domainSkills === 'object') {
    const matchingDomainSkills = new Set()
    for (const [dom, list] of Object.entries(marketProfile.domainSkills)) {
      if (!Array.isArray(list)) continue
      const domLow = String(dom || '').toLowerCase()
      const matchesVert = activeHasVert && (domLow === activeVertLow || activeVertTokens.some((t) => domLow.includes(t) || activeVertLow.includes(domLow)))
      for (const entry of list) {
        const skLow = canonicalizeSkillName(entry?.name || '').toLowerCase()
        if (!skLow) continue
        if (matchesVert) matchingDomainSkills.add(skLow)
        else conflictingDomainSkillSet.add(skLow)
      }
    }
    for (const skLow of matchingDomainSkills) {
      conflictingDomainSkillSet.delete(skLow)
    }
  }
  const domainCoreBoostSet = new Set()

  const SOFT_OR_GENERIC_UNFLAGGED_RE = /^(?:cross-functional collaboration|stakeholder communication|agile(?:\s*\/\s*scrum)?|scrum|project management|testing|manual testing|text processing|unstructured data extraction|ai projects|data testing|hypothesis testing|model evaluation|exploratory data analysis|exploratory analysis|root[- ]cause analysis|statistical analysis|predictive analytics|predictive modeling|predictive analysis|data quality|data validation|data reconciliation|regression|classification|clustering|vector search|embeddings|semantic search|prompt engineering|prompt design|communication|leadership|problem solving|nlp|natural language processing|llm|llms|large language models?(?:\s*\(llms?\))?|rag|retrieval-augmented generation(?:\s*\(rag\))?)$/i
  const PYTHON_SUBLIBRARIES = new Set(['pandas', 'numpy', 'scipy', 'matplotlib', 'seaborn', 'scikit-learn', 'sklearn', 'statsmodels', 'nltk', 'spacy'])
  const CORE_HARD_TOOL_RE = /^(?:aws|azure|gcp|google cloud|apache spark|spark|pyspark|postgresql|mysql|snowflake|databricks|bigquery|tableau|power bi|docker|kubernetes|airflow|servicenow|brd\/frd|sql server|ms sql server|mongodb|redis|kafka|dbt|looker|fastapi|tensorflow|pytorch|langchain|faiss|jira|git|terraform|ci\/cd)$/i
  const pythonProvenInWork = keywordMatchesText('Python', expAndProjText)

  const shouldFlagUnverifiedHardTool = (skillName) => {
    const s = String(skillName || '').trim()
    if (!s) return false
    if (SOFT_OR_GENERIC_UNFLAGGED_RE.test(s)) return false
    if (PYTHON_SUBLIBRARIES.has(s.toLowerCase()) && pythonProvenInWork) return false
    return true
  }

  for (const item of allMarketSkills) {
    const skillName = typeof item === 'string' ? item : item?.name || ''
    if (!isGenuineTechnicalSkill(skillName)) continue

    const skillLower = skillName.toLowerCase()
    if (isSeniorCandidate && JUNIOR_OR_INTERN_SKILLS.has(skillLower)) {
      continue
    }
    if (!isJdProvided && conflictingDomainSkillSet.has(skillLower)) {
      continue
    }

    // Verb-form proof counts: "Gather requirements..." proves
    // Requirements Gathering even though the noun phrase never appears
    // (critic, 22 Dec 2026).
    let inExperience = keywordMatchesText(skillName, expAndProjText) ||
      skillProvenByVerbForm(skillName, expAndProjText)
    if (!inExperience) {
      // Child-to-Parent Equivalence: check if child tool is verified in experience
      for (const [childSkill, parents] of Object.entries(SKILL_PARENT_CHILD_MAP)) {
        if (parents.some((p) => p.toLowerCase() === skillLower)) {
          if (keywordMatchesText(childSkill, expAndProjText)) {
            inExperience = true
            break
          }
        }
      }
    }

    let inSkills = keywordMatchesText(skillName, skillsText) || candidateSkillsSet.has(skillLower)
    if (!inSkills) {
      // Child-to-Parent Equivalence: check if child tool is in candidate declared skills
      for (const [childSkill, parents] of Object.entries(SKILL_PARENT_CHILD_MAP)) {
        if (parents.some((p) => p.toLowerCase() === skillLower)) {
          if (candidateSkillsSet.has(childSkill.toLowerCase()) || keywordMatchesText(childSkill, skillsText)) {
            inSkills = true
            break
          }
        }
      }
    }

    let inSummary = keywordMatchesText(skillName, summaryText)
    if (!inSummary) {
      for (const [childSkill, parents] of Object.entries(SKILL_PARENT_CHILD_MAP)) {
        if (parents.some((p) => p.toLowerCase() === skillLower)) {
          if (keywordMatchesText(childSkill, summaryText)) {
            inSummary = true
            break
          }
        }
      }
    }

    if (inExperience) {
      matchedInExperience.push(skillName)
    } else if (inSkills || inSummary) {
      if (inSummary && !inSkills) summaryOnlyClaimed.push(skillName)
      if (shouldFlagUnverifiedHardTool(skillName)) {
        const freqScore = typeof item === 'object' && item ? (count49(item.percentage) ?? count49(item.frequency) ?? count49(item.count) ?? 0) : 0
        const impactScore = freqScore + (CORE_HARD_TOOL_RE.test(skillName.trim()) ? 10 : 0)
        skillsOnlyUnverified.push({ name: skillName, impactScore })
      }
    } else {
      // Genuinely missing from candidate's entire resume!
      const count = typeof item === 'object' && item ? (count49(item.frequency) ?? count49(item.count) ?? 0) : 0
      const percentage = typeof item === 'object' && item && count49(item.percentage) != null
        ? count49(item.percentage)
        : (totalRealJds > 0 ? Math.min(100, Math.round((count / totalRealJds) * 100)) : null)

      // Assign priority/tier cleanly using real JD percentage (>=12% HIGH/Core, 5-11% MEDIUM/Supporting)
      // Overall count >= 3 or it is Bonus, never Core/HIGH (1-JD skill
      // must never be missingCore).
      const countOkForCore = isJdProvided || totalRealJds <= 2 || count >= 3
      const isDomainCoreBoost = !isJdProvided && countOkForCore && (domainCoreBoostSet.has(skillLower) || Boolean(item?.isDomainCore) || Boolean(item?.inDomainBoosted))
      let priority = 'LOW'
      let priorityColor = 'grey'
      if (isDomainCoreBoost || (percentage != null && percentage >= 12 && countOkForCore)) {
        priority = 'HIGH'
        priorityColor = 'red'
      } else if (percentage != null && percentage >= 5 && countOkForCore) {
        priority = 'MEDIUM'
        priorityColor = 'yellow'
      }

      const realPct = (typeof percentage === 'number' && percentage > 0) ? percentage : null
      const tier = !countOkForCore
        ? 'Bonus'
        : ((isDomainCoreBoost || priority === 'HIGH' || String(item?.category || '').toLowerCase() === 'core')
          ? 'Core'
          : ((priority === 'MEDIUM' || String(item?.category || '').toLowerCase() === 'supporting') ? 'Supporting' : 'Bonus'))
      missingMarketSkillsRanked.push({
        keyword: skillName,
        count,
        totalJds: totalRealJds,
        percentage: realPct,
        priority,
        priorityColor,
        tier,
        category: tier === 'Bonus' ? 'Bonus' : (isDomainCoreBoost ? 'Core' : (item.category || 'tools')),
        badge: isDomainCoreBoost ? 'Domain Core' : (realPct != null ? `${realPct}% of JDs` : null),
        talkingScript: `Discuss how you can leverage ${skillName} in production workflows for ${roleName}.`,
      })
    }
  }

  // Also process candidate's declared skills that were not in market skills
  for (const rawSkill of declaredSkills) {
    const skill = canonicalizeSkillName(rawSkill)
    if (!isGenuineTechnicalSkill(skill)) continue
    const norm = skill.toLowerCase()
    const alreadyHandled =
      matchedInExperience.some((k) => k.toLowerCase() === norm) ||
      skillsOnlyUnverified.some((k) => String(typeof k === 'string' ? k : k?.name || '').toLowerCase() === norm)

    if (!alreadyHandled) {
      const inWork = keywordMatchesText(skill, expAndProjText) || skillProvenByVerbForm(skill, expAndProjText)
      if (inWork) {
        matchedInExperience.push(skill)
      } else if (shouldFlagUnverifiedHardTool(skill)) {
        const marketItem = marketSkillsMap.get(norm)
        const freqScore = marketItem ? (count49(marketItem.percentage) ?? count49(marketItem.frequency) ?? count49(marketItem.count) ?? 0) : 0
        const impactScore = freqScore + (CORE_HARD_TOOL_RE.test(skill.trim()) ? 10 : 0)
        skillsOnlyUnverified.push({ name: skill, impactScore })
      }
    }
  }

  // Sort genuinely missing skills strictly by market percentage descending
  missingMarketSkillsRanked.sort((a, b) => (b.percentage ?? 0) - (a.percentage ?? 0) || (b.count ?? 0) - (a.count ?? 0))

  // Sort unproven hard tools by market impact descending and cap at top 10
  skillsOnlyUnverified.sort((a, b) => ((count49(b?.impactScore) ?? 0)) - ((count49(a?.impactScore) ?? 0)))

  const dedupByLower = (arr) => {
    const seen = new Set()
    const out = []
    for (const raw of arr) {
      const str = typeof raw === 'string' ? raw : raw?.name
      const canon = canonicalizeSkillName(str)
      const key = canon.toLowerCase()
      if (canon && !seen.has(key)) {
        seen.add(key)
        out.push(canon)
      }
    }
    return out
  }

  const uniqueMatched = dedupByLower(matchedInExperience)
  const uniqueSkillsOnly = dedupByLower(skillsOnlyUnverified)
    .filter((s) => !uniqueMatched.some((m) => m.toLowerCase() === s.toLowerCase()))
    .slice(0, 10)
  const COMPETING_TOOL_FAMILIES = [
    ['power bi', 'tableau', 'domo', 'domo workflows', 'looker', 'qlik'],
    ['postgresql', 'mysql', 'sql server', 'snowflake', 'bigquery', 'oracle'],
    ['claude', 'chatgpt', 'microsoft copilot', 'copilot studio', 'gemini'],
  ]
  const suppressedCompetingTools = new Set()
  if (!isJdProvided) {
    const provenWorkText = expAndProjText
    for (const family of COMPETING_TOOL_FAMILIES) {
      const evidencedCount = family.filter(
        (tool) => uniqueMatched.some((m) => m.toLowerCase() === tool) || keywordMatchesText(tool, provenWorkText)
      ).length
      if (evidencedCount >= 2) {
        for (const tool of family) {
          suppressedCompetingTools.add(tool)
        }
      }
    }
  }

  const seenMissing = new Set()
  const dedupedMissingRanked = []
  for (const m of missingMarketSkillsRanked) {
    const canon = canonicalizeSkillName(m.keyword)
    const key = canon.toLowerCase()
    if (!canon || seenMissing.has(key)) continue
    if (suppressedCompetingTools.has(key)) continue
    if (uniqueMatched.some((x) => x.toLowerCase() === key)) continue
    if (uniqueSkillsOnly.some((x) => x.toLowerCase() === key)) continue
    seenMissing.add(key)
    dedupedMissingRanked.push({ ...m, keyword: canon })
  }
  // Bonus skills stay OUT of the missing list (and denominator): they are
  // reported separately, never as actionable gaps (live-bucket critic).
  const bonusMissingSkills = dedupedMissingRanked.filter((m) => m.tier === 'Bonus')
  const actionableMissingRanked = hasRealMarketProfile || isJdProvided
    ? dedupedMissingRanked.filter((m) => m.tier !== 'Bonus')
    : dedupedMissingRanked
  const uniqueMissing = actionableMissingRanked.map((m) => m.keyword)
  const missingCoreSkills = actionableMissingRanked
    .filter((m) => (isJdProvided || totalRealJds <= 2 || (m.count ?? 0) >= 3) &&
      ((m.percentage != null && m.percentage >= 12) || m.priority === 'HIGH' || String(m.category || '').toLowerCase() === 'core' || m.tier === 'Core'))
    .map((m) => m.keyword)
  const missingCoreSet = new Set(missingCoreSkills.map((k) => k.toLowerCase()))
  const missingSupportingSkills = actionableMissingRanked
    .filter((m) => !missingCoreSet.has(m.keyword.toLowerCase()) && ((m.percentage != null && m.percentage >= 5 && m.percentage < 12) || m.priority === 'MEDIUM' || String(m.category || '').toLowerCase() === 'supporting' || m.tier === 'Supporting'))
    .map((m) => m.keyword)
  const uniqueSummaryOnlyClaimed = dedupByLower(summaryOnlyClaimed)
    .filter((s) => !uniqueMatched.some((m) => m.toLowerCase() === s.toLowerCase()))
  // Claimed lane (skills-section + summary-only), uncapped for denominator
  const uniqueClaimedOnly = dedupByLower([...skillsOnlyUnverified, ...summaryOnlyClaimed])
    .filter((s) => !uniqueMatched.some((m) => m.toLowerCase() === s.toLowerCase()))

  // Denominator honesty: candidate's own declared skills outside the JD
  // benchmark must not inflate matched/total (a 50-skill benchmark was
  // reporting 59/76 because own skills padded both sides).
  const benchmarkSet = new Set((targetKeywords || []).map((k) => String(k).toLowerCase()))
  const hasBenchmark = hasRealMarketProfile || isJdProvided
  const benchmarkMatched = hasBenchmark
    ? uniqueMatched.filter((k) => benchmarkSet.has(String(k).toLowerCase()))
    : uniqueMatched
  const benchmarkSkillsOnly = hasBenchmark
    ? uniqueClaimedOnly.filter((k) => benchmarkSet.has(String(k).toLowerCase()))
    : uniqueClaimedOnly
  const matchedCount = benchmarkMatched.length
  const totalTargetKeywords = benchmarkMatched.length + benchmarkSkillsOnly.length + actionableMissingRanked.length
  // Honest empty-bucket state: with no JD and no real market profile
  // (0 JDs) there is NO benchmark, so there is no match percent. The old
  // code divided by the candidate's own skill inventory and reported
  // e.g. 93% "match" + complete coverage against nothing (reality-test
  // critic, 22 Dec 2026). Filling the bucket is live-data work; code
  // must say so instead of synthesizing a percent.
  const matchPercent = marketDataPending
    ? null
    : (totalTargetKeywords > 0 ? Math.round((matchedCount / totalTargetKeywords) * 100) : null)

  // Evaluate hierarchical competency clusters ("OR" Grouping)
  const competencyClusters = evaluateCandidateClusters(packKey, uniqueMatched, allMarketSkills)

  // Critical missing skills (prominent cards in UI and PDF report)
  const filteredCritical = actionableMissingRanked.filter((i) => (i.percentage && i.percentage >= 10) || i.priority === 'HIGH')
  const criticalMissing = filteredCritical.length >= 6 ? filteredCritical : actionableMissingRanked.slice(0, 15)

  // Composition must audit the actual denominator: competing-tool
  // suppression (e.g. Looker when Power BI + Tableau are proven) and
  // synonym-held skills shift held/missing after selection, so report
  // the classified counts, not the pre-classification selection.
  if (benchmarkComposition) {
    benchmarkComposition = {
      ...benchmarkComposition,
      heldCount: benchmarkMatched.length + benchmarkSkillsOnly.length,
      missingCount: actionableMissingRanked.length,
      total: totalTargetKeywords,
      suppressedCompetingTools: [...suppressedCompetingTools].filter((t) =>
        benchmarkSet.has(t) &&
        !benchmarkMatched.some((k) => String(k).toLowerCase() === t) &&
        !benchmarkSkillsOnly.some((k) => String(k).toLowerCase() === t)),
      note: 'Benchmark = proven + claimed benchmark skills + actionable missing skills (the matchPercent denominator). Count-1 held skills and suppressed competing tools are excluded and listed here.',
    }
  }

  return {
    source: isJdProvided ? 'active_jd' : (hasRealMarketProfile ? 'market_intelligence' : 'resume_analysis'),
    sourceLabel: isJdProvided
      ? 'Active Job Description'
      : (hasRealMarketProfile
          ? 'Market Intelligence (Top Target Keywords)'
          : 'No JD data yet (empty market bucket) — resume skills inventory only, no market match computed'),
    marketDataState: isJdProvided ? 'active_jd' : (hasRealMarketProfile ? 'market_profile' : 'empty_bucket'),
    marketDataNote: marketDataPending
      ? 'Market bucket has 0 JDs for this role. Match percent and missing-skill lists are unavailable until real JD data is loaded; nothing here is a market comparison.'
      : null,
    targetRole: roleName,
    targetKeywords,
    totalJds: totalRealJds,
    // Actual JD sample behind these numbers (0 when no market profile);
    // UI must show this real N, never an invented one.
    sampleSize: totalRealJds,
    jdSampleSize: totalRealJds,
    sampleSizeMismatch,
    benchmarkComposition,
    marketDataPending,
    matchedCount,
    totalTargetKeywords,
    // Denominator parts, so before/after gained-skill math only counts
    // skills that were actually in the before denominator (Sahil v2:
    // 4 gained counted, denominator held only 1 of them -> 75% vs 65%).
    benchmarkMatched,
    benchmarkSkillsOnly,
    matchPercent,
    matchedInExperience: uniqueMatched,
    skillsOnlyUnverified: uniqueSkillsOnly,
    // Claimed = in Skills section and/or summary, not proven in a bullet.
    claimedOnlySkills: uniqueClaimedOnly,
    summaryOnlyClaimed: uniqueSummaryOnlyClaimed,
    missingFromResume: uniqueMissing, // actionable missing only (Bonus excluded)
    bonusMissingSkills,
    missingCoreSkills,
    missingSupportingSkills,
    missingMarketSkillsRanked: actionableMissingRanked,
    criticalMissing,
    competencyClusters,              // Competency Clusters ("OR" Grouping)
    // Empty missing list against an empty bucket is NOT complete coverage.
    isCompleteCoverage: !marketDataPending && uniqueMissing.length === 0,
    skillsOnlyGuidance: 'Listed in your Skills section or summary, but not shown in your work bullets — mention in 1 bullet to prove hands-on usage. Summary-only mentions count as claimed, not proven.',
    missingKeywordsNote: 'Only add these if you have actually used them in your work.',
  }
}

/**
 * Before/after JD-match proof: runs computeKeywordAlignment on the original
 * resume and on the rewritten resume (same market profile / JD), and stores
 * both coverages plus the skills gained. Coverage "after" is also computed
 * against the BEFORE benchmark denominator so the two numbers are comparable
 * (the benchmark itself can shift when the candidate gains skills).
 * jdSampleSize is the actual number of JDs behind the market profile
 * (or 1 when a single user-supplied JD was the benchmark) — never invented.
 */
export function computeBeforeAfterKeywordAlignment({
  beforeResume,
  afterResume,
  targetJobDescription = '',
  targetRole = '',
  marketProfile = null,
  detectedDomain = '',
  industryVertical = null,
  beforeAlignment = null,
  // Woven-but-unconfirmed missing skills (suggested_unverified admin
  // flags): they appear in the after text but are NOT proof of coverage
  // until the candidate confirms hands-on experience on the call.
  unverifiedSkills = [],
} = {}) {
  const before = beforeAlignment || computeKeywordAlignment({
    canonicalResume: beforeResume,
    targetJobDescription,
    targetRole,
    marketProfile,
    detectedDomain,
    industryVertical,
  })
  const after = computeKeywordAlignment({
    canonicalResume: afterResume,
    targetJobDescription,
    targetRole,
    marketProfile,
    detectedDomain,
    industryVertical,
  })

  const beforeMatched = new Set((before.matchedInExperience || []).map((k) => String(k).toLowerCase()))
  // Only skills counted in the BEFORE denominator can raise coverage:
  // benchmarkSkillsOnly (not every skills-section claim) + actionable
  // missing. Legacy stored alignments without benchmarkSkillsOnly fall
  // back to skillsOnlyUnverified and the result is capped below.
  const hasDenominatorParts = Array.isArray(before.benchmarkSkillsOnly)
  const beforeBenchmarkMissing = new Set([
    ...(before.missingFromResume || []),
    ...(hasDenominatorParts ? before.benchmarkSkillsOnly : (before.skillsOnlyUnverified || [])),
  ].map((k) => String(typeof k === 'string' ? k : k?.name || '').toLowerCase()).filter(Boolean))
  const gainedSkills = (after.matchedInExperience || [])
    .filter((k) => !beforeMatched.has(String(k).toLowerCase()))
  const unverifiedSet = new Set((unverifiedSkills || []).map((k) => String(k).toLowerCase()))
  const gainedUnverifiedSkills = gainedSkills
    .filter((k) => unverifiedSet.has(String(k).toLowerCase()))
  // A gained skill counts toward coverage ONLY if it was inside the
  // before denominator (targetKeywords). skillsOnlyUnverified also lists
  // count-1 held skills excluded from the benchmark; gaining one of those
  // (Sanjana re-run: Advanced SQL Queries) must not lift coverageAfter
  // above the recomputed after matchPercent (41% vs honest 37%).
  const beforeBenchmarkSet = new Set((before.targetKeywords || []).map((k) => String(k).toLowerCase()))
  const gainedFromBenchmark = gainedSkills
    .filter((k) => beforeBenchmarkMissing.has(String(k).toLowerCase()) &&
      (beforeBenchmarkSet.size === 0 || beforeBenchmarkSet.has(String(k).toLowerCase())) &&
      !unverifiedSet.has(String(k).toLowerCase()))
  const beforeTotal = before.totalTargetKeywords || 0
  const benchmarkCoverageRaw = (before.matchPercent == null || after.matchPercent == null)
    ? null
    : (beforeTotal > 0
        ? Math.round(((before.matchedCount + gainedFromBenchmark.length) / beforeTotal) * 100)
        : after.matchPercent)
  // Legacy fallback guard: never claim coverage above the recomputed
  // after alignment when denominator parts were unavailable.
  const benchmarkCoverageAfter = (!hasDenominatorParts && benchmarkCoverageRaw != null &&
      after.matchPercent != null)
    ? Math.min(benchmarkCoverageRaw, after.matchPercent)
    : benchmarkCoverageRaw

  const jdSampleSize = (Array.isArray(marketProfile?.jobs) && marketProfile.jobs.length > 0
      ? marketProfile.jobs.length
      : (count49(marketProfile?.sampleSize) ?? count49(marketProfile?.totalAnalyzed) ?? count49(before.totalJds) ?? count49(after.totalJds) ?? 0))
    || (typeof targetJobDescription === 'string' && targetJobDescription.trim().length > 40 ? 1 : 0)

  const pick = (a) => ({
    matchedCount: a.matchedCount,
    totalTargetKeywords: a.totalTargetKeywords,
    matchPercent: a.matchPercent,
    matchedInExperience: a.matchedInExperience,
    skillsOnlyUnverified: a.skillsOnlyUnverified,
    missingFromResume: a.missingFromResume,
    missingCoreSkills: a.missingCoreSkills,
  })

  return {
    jdSampleSize,
    sampleSize: jdSampleSize,
    totalJds: jdSampleSize,
    source: before.source,
    before: pick(before),
    after: { ...pick(after), benchmarkCoveragePercent: benchmarkCoverageAfter },
    coverageBeforePercent: before.matchPercent,
    coverageAfterPercent: benchmarkCoverageAfter,
    // Only benchmark gains are proof; benchmark recomposition can surface
    // unrelated bonus skills (Power Automate) that were never woven in.
    gainedSkills: gainedFromBenchmark,
    gainedUnverifiedSkills,
    gainedSkillsRaw: gainedSkills,
    stillMissingCoreSkills: after.missingCoreSkills || [],
  }
}

// Semantic Slot definitions for Keyword Weaver
export const SEMANTIC_SLOTS = {
  api_slot: {
    matchKw: /\b(graphql|rest|restful|swagger|websockets?|grpc|fastapi|openapi|apis?|jwt|oauth)\b/i,
    matchBullet: /\b(apis?|endpoints?|retrieval|backend|services?|server|http|restful|rest)\b/i,
  },
  cloud_slot: {
    matchKw: /\b(aws|azure|gcp|docker|kubernetes|k8s|ecs|eks|terraform|ci\/cd|clouds?|ansible|helm|cloudformation|linux|git|github|gitlab)\b/i,
    // Bare "pipelines" hata diya: ETL/data pipeline bullet cloud
    // slot match karke Docker weave kar deta tha (invented job).
    matchBullet: /\b(deploy|deployment|deploying|microservices?|infrastructure|clouds?|containers?|containerized|ci\/cd\s+pipelines?|deployment\s+pipelines?|clusters?|ci\/cd|version\s+control)\b/i,
  },
  messaging_slot: {
    matchKw: /\b(kafka|rabbitmq|sqs|sns|redis|pub\/sub|celery|eventbridge|messages?|message\s+queues?|activemq)\b/i,
    matchBullet: /\b(messaging|queues?|streams?|streaming|caching|cache|async|asynchronous|events?|pub\/sub|telemetry|ingestion|event-driven)\b/i,
  },
  frontend_slot: {
    matchKw: /\b(react|next\.?js|redux|tailwind|vue|angular|typescript|javascript|frontends?|ui|css|html)\b/i,
    matchBullet: /\b(frontends?|front-end|ui|ux|components?|interfaces?|web|client|pages?|views?|dashboard)\b/i,
  },
  testing_slot: {
    matchKw: /\b(unit\s+testing|testing|test\s+automation|jest|cypress|mocha|pytest|tdd|integration\s+testing|qa)\b/i,
    matchBullet: /\b(tests?|testing|test\s+coverage|coverage|quality|validation|validating|ci|releases?|defect|regression|suites?)\b/i,
  },
}

export function determineSemanticSlot(kw, dynamicCategory = null) {
  if (dynamicCategory) {
    if (dynamicCategory === 'messaging_streaming') return 'messaging_slot'
    if (dynamicCategory === 'cloud_devops') return 'cloud_slot'
    if (dynamicCategory === 'testing_quality') return 'testing_slot'
    if (dynamicCategory === 'ai_ml') return 'api_slot'
    if (dynamicCategory === 'database_data') {
      if (/redis|cache|caching/i.test(str49(kw))) return 'messaging_slot'
      return 'api_slot'
    }
    if (dynamicCategory === 'languages_frameworks') {
      if (/react|ui|vue|front|tailwind|css/i.test(str49(kw))) return 'frontend_slot'
      return 'api_slot'
    }
  }

  // Fallback to pattern matcher
  const low = str49(kw).toLowerCase()
  if (/\b(unit\s+testing|testing|test\s+automation|jest|cypress|mocha|pytest|tdd|integration\s+testing|qa)\b/i.test(low)) {
    return 'testing_slot'
  }
  if (/\b(kafka|rabbitmq|sqs|sns|redis|pub\/sub|celery|eventbridge|streaming|event-driven)\b/i.test(low)) {
    return 'messaging_slot'
  }
  if (/\b(typescript|react|next\.?js|redux|tailwind|vue|angular|frontend|ui)\b/i.test(low)) {
    return 'frontend_slot'
  }
  if (/\b(graphql|rest|restful|swagger|websockets?|grpc|fastapi|openapi|apis?|jwt|oauth)\b/i.test(low)) {
    return 'api_slot'
  }
  for (const [slotName, slotDef] of Object.entries(SEMANTIC_SLOTS)) {
    if (slotDef.matchKw.test(str49(kw))) return slotName
  }
  return 'cloud_slot'
}

export function cleanTargetRoleTitle(prefixIn, baseIn) {
  const prefix = str49(prefixIn)
  const baseRole = str49(baseIn)
  if (!baseRole.trim() && !prefix.trim()) return 'Professional'
  if (!baseRole.trim()) return prefix.trim()
  if (!prefix.trim()) {
    return baseRole
      .replace(/^((?:senior|lead|principal|staff|junior|mid-level)\s+)(?:\1)+/i, '$1')
      .trim()
  }
  const clean = baseRole.replace(/^((?:senior|lead|principal|staff|junior|mid-level)\s+)+/i, '').trim()
  return `${prefix.trim()} ${clean}`.trim()
}

/**
 * Comprehensive Knowledge Base for Companion Interview Talking Points & Keyword Transparency Ledger
 */
export const KEYWORD_INTERVIEW_CHEATSHEET = {
  kafka: {
    whyRecruiterLookedForThis: 'High-throughput event streaming is a core requirement for modern distributed architectures. Recruiters screen for Kafka to verify you can decouple microservices asynchronously and handle data at scale.',
    howToSpeakToIt: 'Emphasize your understanding of topic partitions, consumer groups, offset commits, retention policies, and exactly how at-least-once delivery or backpressure handling prevented message loss.',
    sampleInterviewAnswer: 'In our architecture, we leveraged Kafka as the central event bus between our ingestion layer and downstream consumers. I configured consumer groups to scale horizontally across partitions, ensuring fault-tolerant delivery and sub-100ms processing latencies.',
    keyConceptsToMention: ['Partitions & Consumer Groups', 'At-Least-Once Delivery', 'Backpressure Handling', 'Schema Registry / Avro'],
  },
  typescript: {
    whyRecruiterLookedForThis: 'Type safety drastically reduces runtime errors in large-scale full-stack and frontend codebases. Recruiters and engineering managers view TypeScript as a standard indicator of production engineering maturity.',
    howToSpeakToIt: 'Discuss interface contracts, generics, strict null checks, discriminated unions, and how type inference streamlined team collaboration and eliminated regression bugs during refactors.',
    sampleInterviewAnswer: 'We transitioned our codebase to TypeScript with strict type checking. By defining shared domain interfaces and strict contract validation across API boundaries, we eliminated common runtime null-pointer exceptions and made large refactors painless across the team.',
    keyConceptsToMention: ['Strict Null Checking', 'Discriminated Unions', 'Generic Constraints', 'API Contract Types'],
  },
  'unit testing': {
    whyRecruiterLookedForThis: 'Hiring teams want engineers who ship reliable code that does not break in production. Automated unit testing proves you write modular, testable code and protect business logic against regressions.',
    howToSpeakToIt: 'Focus on test coverage metrics, mocking external dependencies/APIs, edge case validation, and incorporating unit tests into pre-commit hooks and CI/CD pull request gates.',
    sampleInterviewAnswer: 'I prioritize automated unit testing using frameworks like Jest and PyTest. I focus on testing business logic edge cases, mocking third-party integrations, and maintaining automated CI test suites that keep our regression rate near zero.',
    keyConceptsToMention: ['Mocking & Dependency Injection', 'Edge Case Coverage', 'Regression Prevention', 'TDD & CI Gates'],
  },
  git: {
    whyRecruiterLookedForThis: 'Git is the universal foundation for team collaboration, code reviews, and release management in modern engineering workflows.',
    howToSpeakToIt: 'Highlight trunk-based development or GitFlow, rebasing vs merging, interactive rebases for clean commit histories, and pull request review workflows with CI gate checks.',
    sampleInterviewAnswer: 'We used Git for our entire development lifecycle, utilizing feature branching and pull request reviews with automated CI checks. I kept history clean with rebasing and ensured that every PR required peer approval and passing test suites before merging.',
    keyConceptsToMention: ['Feature Branching & GitFlow', 'Interactive Rebase & Clean History', 'Merge Conflict Resolution', 'PR Review Gates'],
  },
  docker: {
    whyRecruiterLookedForThis: 'Containerization guarantees reproducible environments across dev, staging, and production. Recruiters look for Docker as fundamental evidence of cloud-ready engineering.',
    howToSpeakToIt: 'Talk about multi-stage builds for minimal image size, container isolation, layer caching, and docker-compose for local integration testing.',
    sampleInterviewAnswer: 'I containerized our microservices using multi-stage Dockerfiles to minimize attack surface and image size, reducing our deployment image sizes by 65% and eliminating "works on my machine" inconsistencies.',
    keyConceptsToMention: ['Multi-Stage Builds', 'Layer Caching', 'Container Isolation', 'Minimal Base Images (Alpine/Distroless)'],
  },
  kubernetes: {
    whyRecruiterLookedForThis: 'Container orchestration at scale requires Kubernetes knowledge. Recruiters view K8s experience as a high-signal indicator of senior cloud systems proficiency.',
    howToSpeakToIt: 'Discuss Pods, Deployments, Services, Ingress, Horizontal Pod Autoscaling (HPA), Helm charts, and health probes (readiness/liveness).',
    sampleInterviewAnswer: 'I managed container deployments on Kubernetes clusters using Helm charts, configuring Horizontal Pod Autoscalers and readiness/liveness probes to maintain 99.99% service availability during traffic spikes.',
    keyConceptsToMention: ['Deployments & Services', 'Horizontal Pod Autoscaling (HPA)', 'Readiness & Liveness Probes', 'Helm Charts & Ingress'],
  },
  aws: {
    whyRecruiterLookedForThis: 'AWS is the dominant cloud platform; hands-on experience with core primitives (ECS, S3, IAM, Lambda, RDS) proves cloud deployment autonomy.',
    howToSpeakToIt: 'Highlight least-privilege IAM roles, automated infrastructure provisioning, multi-AZ high availability, and CloudWatch metrics for real-time observability.',
    sampleInterviewAnswer: 'We deployed our microservices on AWS using containerized services with auto-scaling policies, least-privilege IAM security roles, and CloudWatch metrics for real-time observability.',
    keyConceptsToMention: ['Least-Privilege IAM', 'Multi-AZ High Availability', 'Auto-scaling & CloudWatch', 'Serverless & Container Primitives'],
  },
  graphql: {
    whyRecruiterLookedForThis: 'GraphQL solves over-fetching and under-fetching, allowing frontend teams to query flexible nested data in a single round-trip.',
    howToSpeakToIt: 'Explain schema design, resolver optimization, avoiding the N+1 problem with DataLoader, and caching strategies.',
    sampleInterviewAnswer: 'We implemented GraphQL to consolidate multiple REST endpoints into a unified schema, utilizing DataLoader for batching and caching to solve the N+1 database query problem.',
    keyConceptsToMention: ['Schema Design & Resolvers', 'DataLoader & N+1 Prevention', 'Type Safety & Introspection', 'Query Complexity Analysis'],
  },
  redis: {
    whyRecruiterLookedForThis: 'In-memory caching and data structures are essential for sub-millisecond data retrieval, session storage, and rate limiting.',
    howToSpeakToIt: 'Discuss read-aside caching, cache invalidation strategies (TTL vs write-through), cache penetration/stampede prevention, and Redis data structures (hashes, sorted sets).',
    sampleInterviewAnswer: 'I implemented a Redis read-aside caching layer for our high-frequency query endpoints with calibrated TTLs, offloading 75% of read queries from our primary database.',
    keyConceptsToMention: ['Read-Aside Caching', 'TTL & Eviction Policies', 'Cache Stampede Mitigation', 'Distributed Locks'],
  },
  'ci/cd': {
    whyRecruiterLookedForThis: 'Automated build, test, and release pipelines directly impact engineering velocity and production reliability.',
    howToSpeakToIt: 'Describe pipeline stages (lint, test, build, scan, deploy), blue/green or canary deployments, and automated rollbacks.',
    sampleInterviewAnswer: 'I architected our CI/CD pipeline using GitHub Actions, automating test suites and security scans on every PR and enabling zero-downtime canary deployments to production.',
    keyConceptsToMention: ['Automated Linting & Test Gates', 'Blue-Green / Canary Releases', 'Automated Rollback', 'Secret Management'],
  },
  postgresql: {
    whyRecruiterLookedForThis: 'PostgreSQL is the industry-standard relational database for ACID compliance, complex queries, and JSONB capabilities.',
    howToSpeakToIt: 'Talk about query indexing (B-Tree, GIN), EXPLAIN ANALYZE for query optimization, connection pooling, and transactional integrity.',
    sampleInterviewAnswer: 'I optimized our PostgreSQL database through index restructuring and query plan analysis with EXPLAIN ANALYZE, resolving slow queries and scaling our concurrent connection capacity.',
    keyConceptsToMention: ['B-Tree & GIN Indexing', 'EXPLAIN ANALYZE Tuning', 'Connection Pooling (PgBouncer)', 'ACID Transactions & Row Locking'],
  },
}

export function getTalkingPointsForKeyword(keywordIn, slot = 'cloud_slot', evidence = null) {
  const keyword = str49(keywordIn).trim() || 'this skill'
  const low = keyword.toLowerCase()
  // Evidence-gated script (28 Dec Docker case): resume bullet mein
  // skill ka proof na ho to script kabhi "Verified in experience"
  // ya invented job/metric nahi bolega. Unsupported = skills-wall
  // only + prep verify; concepts seekhne ke liye hain, claim nahi.
  const provenInBullet = evidence?.provenInBullet === true
  const base = KEYWORD_INTERVIEW_CHEATSHEET[low]
    || Object.entries(KEYWORD_INTERVIEW_CHEATSHEET)
      .find(([key]) => low !== 'this skill' && (low.includes(key) || key.includes(low)))?.[1]
    || null
  if (!provenInBullet) {
    return {
      evidenceStatus: 'suggested_unverified',
      verifiedInExperience: false,
      whyRecruiterLookedForThis: base?.whyRecruiterLookedForThis
        || `Recruiters screen for ${keyword} to verify hands-on execution.`,
      howToSpeakToIt: `Your resume does not yet prove ${keyword} in a work bullet. Keep it on the skills wall only until you can name a real task where you used it yourself; prepare the concepts below, but do not claim a job, project or metric you cannot show.`,
      sampleInterviewAnswer: `I have listed ${keyword} in my skills, but my resume bullets do not prove it yet. If asked, I will say plainly what I have and have not done with it, and explain the concepts I am preparing — I will not invent experience.`,
      keyConceptsToMention: base?.keyConceptsToMention
        || ['Core concepts', 'Production best practices', 'Error handling & resilience'],
      prepVerify: `Confirm honestly: have you used ${keyword} in real work? If yes, add that bullet with the real scope. If not, keep it wall-only or remove it before sending.`,
    }
  }
  if (base) return { ...base, evidenceStatus: 'proven_in_bullet', verifiedInExperience: true }
  return {
    evidenceStatus: 'proven_in_bullet',
    verifiedInExperience: true,
    whyRecruiterLookedForThis: `Recruiters screen for ${keyword} as an industry-standard skill to verify hands-on execution and modern stack proficiency.`,
    howToSpeakToIt: `Explain your architecture decisions with ${keyword}, how you integrated it with surrounding services, and the measurable reliability or performance gains achieved.`,
    sampleInterviewAnswer: `I leveraged ${keyword} to streamline our engineering workflow and enhance production stability, ensuring our team delivered dependable, scalable results.`,
    keyConceptsToMention: ['Architecture Integration', 'Production Best Practices', 'Error Handling & Resilience', 'Performance Tuning'],
  }
}

export function buildInterviewTalkingPointsLedger(wovenResults = []) {
  if (!Array.isArray(wovenResults)) return []
  return wovenResults.filter((i) => i && typeof i === 'object').map((item) => {
    const kw = str49(item.wovenKeyword) || (Array.isArray(item.wovenKeywords) ? str49(item.wovenKeywords[0]) : '')
    const points = (item.interviewTalkingPoints && typeof item.interviewTalkingPoints === 'object')
      ? item.interviewTalkingPoints
      : getTalkingPointsForKeyword(kw, item.slot, { provenInBullet: item.verifiedInExperience === true })
    return {
      keyword: kw,
      slot: str49(item.slot) || 'cloud_slot',
      bulletId: typeof item.bulletId === 'string' ? item.bulletId : null,
      company: str49(item.company),
      role: str49(item.role),
      originalBullet: str49(item.originalText),
      wovenBullet: str49(item.readyToUseRewrite) || str49(item.rewrittenText),
      recruiterCritique: str49(item.recruiterCritique),
      interviewTalkingPoints: points,
      evidenceStatus: item.evidenceStatus || points.evidenceStatus || 'suggested_unverified',
      verifiedInExperience: item.verifiedInExperience === true && points.verifiedInExperience === true,
      prepVerify: item.prepVerify || points.prepVerify || null,
      whyRecruiterLookedForThis: points.whyRecruiterLookedForThis,
      howToSpeakToIt: points.howToSpeakToIt,
      sampleInterviewAnswer: points.sampleInterviewAnswer,
      keyConceptsToMention: points.keyConceptsToMention,
    }
  })
}

/**
 * KEYWORD WEAVER ALGORITHM
 * Weaves high-value missing JD keywords and stranded skills directly into experience bullets.
 *
 * Rules:
 * 1. Collect candidates for injection:
 *    - Priority 1: High-value Missing JD Keywords (e.g. Kafka, TypeScript)
 *    - Priority 2: Stranded Skills-Only Keywords (e.g. GraphQL, AWS, Docker)
 * 2. Map keywords to semantic slots:
 *    - api_slot (GraphQL, REST, Swagger, WebSockets) -> Matches bullets containing API, endpoint, retrieval, backend
 *    - cloud_slot (AWS, Azure, Docker, Kubernetes, ECS) -> Matches bullets containing deployment, microservices, infrastructure
 *    - messaging_slot (Kafka, RabbitMQ, SQS, Redis) -> Matches bullets containing messaging, queue, stream, caching, async
 *    - frontend_slot (React 19, Next.js, Redux, Tailwind) -> Matches frontend/UI bullets
 * 3. Natural Weaving Rule:
 *    - Never inject more than 1 new keyword per bullet
 *    - Insert into the tooling or method clause (...using [Existing Stack] and [Woven Keyword]...)
 *    - Preserve all existing numbers, percentages, and metrics verbatim
 */
export function weaveKeywordsIntoBullets(experiences = [], missingKeywords = [], skillsOnlyKeywords = []) {
  if (!Array.isArray(experiences) || experiences.length === 0) return []

  const normList = (arr) => {
    if (!Array.isArray(arr)) return []
    return arr
      .map((item) => (typeof item === 'string' ? item : item?.keyword || item?.name || item?.skill || ''))
      .map((s) => s.trim())
      .filter((s) => s.length >= 2)
  }

  const p1 = normList(missingKeywords)
  const p2 = normList(skillsOnlyKeywords)

  const candidateKeywords = []
  const seenKw = new Set()
  for (const kw of p1) {
    const low = kw.toLowerCase()
    if (!seenKw.has(low)) {
      seenKw.add(low)
      candidateKeywords.push({ keyword: kw, priority: 1, source: 'missing_jd' })
    }
  }
  for (const kw of p2) {
    const low = kw.toLowerCase()
    if (!seenKw.has(low)) {
      seenKw.add(low)
      candidateKeywords.push({ keyword: kw, priority: 2, source: 'stranded_skill' })
    }
  }

  if (candidateKeywords.length === 0) return []

  const getSlot = determineSemanticSlot

  // Flatten experience bullets with stable identifiers
  const flattenedBullets = []
  experiences.forEach((exp, expIdx) => {
    const expId = exp.id || `exp_${String(expIdx + 1).padStart(3, '0')}`
    const company = exp.company || exp.employer || `Company ${expIdx + 1}`
    const role = exp.role || exp.title || 'Professional'
    ;(exp.bullets || []).forEach((b, bIdx) => {
      const bId = (typeof b === 'object' && b?.id) ? b.id : `${expId}_b${String(bIdx + 1).padStart(2, '0')}`
      const origText = typeof b === 'string' ? b : b?.text || ''
      flattenedBullets.push({
        expId,
        company,
        role,
        bulletId: bId,
        origText,
        expIdx,
        bIdx,
      })
    })
  })

  const results = []
  const usedBulletIds = new Set()
  const injectedKeywords = []

  // Natural weaving function preserving existing metrics verbatim
  const naturalWeave = (text, kw, slot) => {
    if (!text || !kw) return text
    // Lookarounds, not \b: JD keywords can be C++/C#/.NET (\b never matches those).
    const kwRegex = new RegExp(`(?<![A-Za-z0-9+#_])${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9+#_])`, 'i')
    if (kwRegex.test(text)) return text

    let cleaned = text.trim()
    const trailingPunct = /[.!?]$/.test(cleaned) ? cleaned.slice(-1) : '.'
    if (/[.!?]$/.test(cleaned)) cleaned = cleaned.slice(0, -1).trim()

    // Context-anchored insertion rules for top high-frequency keywords:
    const kwLower = kw.toLowerCase()

    // 1. Kafka: event-driven, telemetry, ingestion, streaming pipelines
    if (kwLower === 'kafka') {
      if (/\b(event-driven|telemetry|ingestion|streaming|data\s+pipeline)\b/i.test(cleaned)) {
        if (/\bin\s+([A-Za-z]+)\b/i.test(cleaned) && !/\bin\s+[A-Za-z]+\s+and\b/i.test(cleaned)) {
          cleaned = cleaned.replace(/\bin\s+([A-Za-z]+)\b/i, 'in $1 and Kafka')
          return `${cleaned}${trailingPunct}`
        }
      }
    }

    // 2. TypeScript: React, Node, frontend, type-safe APIs
    if (kwLower === 'typescript') {
      if (/\bin\s+React\b/i.test(cleaned) && !/typescript/i.test(cleaned)) {
        cleaned = cleaned.replace(/\bin\s+React\b/i, 'in React, TypeScript,')
        cleaned = cleaned.replace(/\s*,\s*,/g, ',')
        return `${cleaned}${trailingPunct}`
      }
    }

    // 3. Unit Testing: test suites, code coverage, test automation
    if (kwLower === 'unit testing') {
      if (/\b(test\s+suites?|coverage)\b/i.test(cleaned) && !/unit testing/i.test(cleaned)) {
        cleaned = cleaned.replace(/\b(test\s+suites?)\b/i, '$1 with automated Unit Testing')
        return `${cleaned}${trailingPunct}`
      }
    }

    // 4. Git: CI/CD, version control, branching, infrastructure
    if (kwLower === 'git') {
      if (/\busing\s+([A-Za-z0-9\s,&/+-]+?)\s+and\s+([A-Za-z0-9\s,&/+-]+?)(?=\s*,|\s+cutting|\s+reducing|\s+improving|$)/i.test(cleaned) && !/\bgit\b/i.test(cleaned)) {
        cleaned = cleaned.replace(
          /\busing\s+([A-Za-z0-9\s,&/+-]+?)\s+and\s+([A-Za-z0-9\s,&/+-]+?)(?=\s*,|\s+cutting|\s+reducing|\s+improving|$)/i,
          'using $1, Git, and $2'
        )
        return `${cleaned}${trailingPunct}`
      }
    }

    // 1. Tooling clause starting with "using", "utilizing", "leveraging", "via", or "with"
    // Tooling clause must not capture numeric metrics (e.g. "with 99.99% uptime")
    const usingRegex = /\b(?:(using|utilizing|leveraging|via)\s+([A-Za-z0-9\s,&/+-]+?)|(with)\s+([A-Za-z\s,&/+-]+?))(?=\s+(?:with|to|for|at|in|delivering|achieving|cutting|reducing|improving|saving|by)|[,;.]|$)/i
    const usingMatch = cleaned.match(usingRegex)
    if (usingMatch) {
      const prep = usingMatch[1] || usingMatch[3]
      const stack = (usingMatch[2] || usingMatch[4]).trim()
      if (stack && !kwRegex.test(stack) && !/\d{2,}/.test(stack)) {
        let updatedStack
        if (/\band\b/i.test(stack)) {
          updatedStack = `${stack.replace(/\s+and\s+/i, ', ')}, and ${kw}`
        } else {
          updatedStack = `${stack} and ${kw}`
        }
        cleaned = cleaned.replace(usingMatch[0], `${prep} ${updatedStack}`)
        return `${cleaned}${trailingPunct}`
      }
    }

    // 2. Slot-specific natural insertion
    if (slot === 'api_slot' && /\b(REST\s+APIs?|APIs?|endpoints?)\b/i.test(cleaned)) {
      cleaned = cleaned.replace(/\b(REST\s+APIs?|APIs?|endpoints?)\b/i, `$1 and ${kw} endpoints`)
      return `${cleaned}${trailingPunct}`
    }

    // 3. Natural domain-safe insertion
    if (/\b((?:technology|tech)?\s*stack|tools?|technologies|frameworks?|libraries)\b/i.test(cleaned)) {
      cleaned = cleaned.replace(/\b((?:technology|tech)?\s*stack|tools?|technologies|frameworks?|libraries)\b/i, (m) => `${m} including ${kw}`)
    } else if (/\b(?:built|developed|engineered|implemented|designed)\b/i.test(cleaned) && !/\bwith\s+[A-Z]/i.test(cleaned)) {
      const m = cleaned.match(/\b(built|developed|engineered|implemented|designed)\s+([a-zA-Z\s-]+?)(?=\s+(?:handling|processing|serving|cutting|reducing|delivering|supporting|achieving|generating|scaling|to|for|at|by|\d)|(?:,\s*[a-zA-Z])|$)/i)
      if (m) {
        cleaned = cleaned.replace(m[0], `${m[0].trim()} using ${kw}`)
        return `${cleaned}${trailingPunct}`
      }
    }

    // No natural mid-sentence slot found — avoid tail-append stuffing
    return text
  }

  // Process candidates in priority order (Priority 1: Missing JD, Priority 2: Stranded Skills)
  for (const cand of candidateKeywords) {
    const slot = getSlot(cand.keyword)
    const slotDef = SEMANTIC_SLOTS[slot] || SEMANTIC_SLOTS.cloud_slot
    const kwRegex = new RegExp(`(?<![A-Za-z0-9+#_])${cand.keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9+#_])`, 'i')

    // Find best matching unused bullet for this slot
    let targetCandidate = flattenedBullets.find((fb) => {
      if (usedBulletIds.has(fb.bulletId)) return false
      if (kwRegex.test(fb.origText)) return false
      return slotDef.matchBullet.test(fb.origText)
    })

    // No slot match = no weave. Pehle koi bhi lambi bullet (e.g. ETL
    // job) utha kar Docker weave ho jaata tha aur script usi job ka
    // invented experience claim karta tha. Unsupported skill
    // wall-only + prep-verify rahegi, random bullet mein nahi ghusegi.
    if (!targetCandidate) continue

    if (targetCandidate) {
      const rewritten = naturalWeave(targetCandidate.origText, cand.keyword, slot)
      usedBulletIds.add(targetCandidate.bulletId)
      injectedKeywords.push(cand.keyword)

      results.push({
        bulletId: targetCandidate.bulletId,
        experienceId: targetCandidate.expId,
        company: targetCandidate.company,
        role: targetCandidate.role,
        originalText: targetCandidate.origText,
        recruiterCritique: `Line lacked verified hands-on evidence of ${cand.keyword} (${cand.source === 'missing_jd' ? 'high-demand JD keyword' : 'listed skill, not proven in bullets'}). Suggested label only — keep only if you truly used it; otherwise wall-only.`,
        wovenKeyword: cand.keyword,
        wovenKeywords: [cand.keyword],
        slot,
        priority: cand.priority,
        // Woven skill original bullet mein proven nahi hai:
        // suggested_unverified, kabhi verified-in-experience nahi.
        evidenceStatus: 'suggested_unverified',
        verifiedInExperience: false,
        prepVerify: `Confirm honestly: have you used ${cand.keyword} in real work? If not, remove the label and keep it off the resume (wall-only at most).`,
        readyToUseRewrite: rewritten,
        rewrittenText: rewritten,
        interviewTalkingPoints: getTalkingPointsForKeyword(cand.keyword, slot, { provenInBullet: false }),
      })
    }
  }

  // Build cloned experiences with woven bullets in place
  const wovenExperiences = experiences.map((exp, expIdx) => {
    const expId = exp.id || `exp_${String(expIdx + 1).padStart(3, '0')}`
    const newBullets = (exp.bullets || []).map((b, bIdx) => {
      const bId = (typeof b === 'object' && b?.id) ? b.id : `${expId}_b${String(bIdx + 1).padStart(2, '0')}`
      const matchRw = results.find((r) => r.bulletId === bId)
      if (matchRw) {
        return typeof b === 'object'
          ? { ...b, text: matchRw.readyToUseRewrite }
          : matchRw.readyToUseRewrite
      }
      return b
    })
    return {
      ...exp,
      bullets: newBullets,
    }
  })

  // Attach enriched properties for ergonomic caller consumption
  results.wovenExperiences = wovenExperiences
  results.wovenCount = results.length
  results.injectedKeywords = injectedKeywords

  // Build companion Interview Talking Points & Keyword Transparency Ledger
  const ledger = buildInterviewTalkingPointsLedger(results)
  results.keywordTransparencyLedger = ledger
  results.interviewTalkingPoints = ledger

  return results
}

/**
 * Queries JobMarketVersion for a same-role sibling bucket when the exact bucket has < 8 JDs.
 * Strictly same role (never cross-role). Picks the closest YOE bucket with totalJds >= 8 (highest totalJds as tie-breaker).
 *
 * @param {string} exactKey - e.g. "software-engineer::5-8" or "software-engineer::0-2"
 * @returns {Promise<{ siblingKey: string, totalJds: number, versionDoc: Object, marketProfile: Object }|null>}
 */
export async function findSameRoleSiblingMarketVersion(exactKey) {
  try {
    if (!exactKey || typeof exactKey !== 'string' || !exactKey.includes('::')) return null
    // 3-part key (role::specialization::band) sahi parse karo: pehle
    // split[1] ko YOE samjha jaata tha aur koi bhi same-role bucket
    // (healthcare/data-heavy) sibling ban jaata tha — Full Stack par
    // BigQuery/Looker/dbt chips yahi se aa sakte the. Sibling sirf
    // same specialization ya base role bucket hoga.
    const parts = exactKey.split('::').filter(Boolean)
    const roleSlug = parts[0]
    const middleSlug = parts.length >= 3 ? parts[1] : null
    const yoeBucket = parts[parts.length - 1]
    if (!roleSlug) return null

    // Strictly same role prefix query
    const escapedRole = roleSlug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const versions = await JobMarketVersion.find({
      bucketKey: { $regex: new RegExp(`^${escapedRole}::`, 'i') },
      isArchived: false,
    }).lean()

    if (!versions || versions.length === 0) return null

    // Group by bucketKey and keep latest/highest-JD version for each sibling bucket
    const candidateBuckets = new Map()
    for (const v of versions) {
      if (v.bucketKey === exactKey) continue
      const vParts = String(v.bucketKey || '').split('::').filter(Boolean)
      const vMiddle = vParts.length >= 3 ? vParts[1] : null
      // Dusri specialization/domain ka bucket kabhi sibling nahi;
      // base (2-part) ya same-middle hi chalega.
      if (vMiddle && vMiddle !== middleSlug) continue
      const jdsCount = v.jobs?.length || v.totalJds || v.marketProfile?.sampleSize || 0
      const skillsCount = Array.isArray(v.marketProfile?.skills) ? v.marketProfile.skills.length : 0
      if (jdsCount >= 8 && skillsCount >= 4) {
        const existing = candidateBuckets.get(v.bucketKey)
        if (!existing || jdsCount > existing.totalJds) {
          candidateBuckets.set(v.bucketKey, {
            siblingKey: v.bucketKey,
            totalJds: jdsCount,
            versionDoc: v,
            marketProfile: v.marketProfile,
          })
        }
      }
    }

    if (candidateBuckets.size === 0) return null

    // Closeness ordering relative to yoeBucket
    const YOE_INDEX = { '0-2': 0, '3-5': 1, '5-8': 1.5, '6-8': 2, '8+': 3 }
    const targetIdx = YOE_INDEX[yoeBucket] ?? 1.5

    const sortedCandidates = Array.from(candidateBuckets.values()).sort((a, b) => {
      const aParts = a.siblingKey.split('::').filter(Boolean)
      const bParts = b.siblingKey.split('::').filter(Boolean)
      const aExp = aParts[aParts.length - 1] || ''
      const bExp = bParts[bParts.length - 1] || ''
      const distA = Math.abs((YOE_INDEX[aExp] ?? 1.5) - targetIdx)
      const distB = Math.abs((YOE_INDEX[bExp] ?? 1.5) - targetIdx)
      if (distA !== distB) return distA - distB
      return b.totalJds - a.totalJds // tie-breaker: highest totalJds
    })

    const best = sortedCandidates[0]
    if (best) {
      console.log(`[KeywordAlignment] Using same-role sibling bucket "${best.siblingKey}" (${best.totalJds} JDs) for "${exactKey}".`)
      return best
    }
  } catch (err) {
    console.warn(`[KeywordAlignment] Sibling lookup error for "${exactKey}":`, err.message)
  }
  return null
}

/**
 * Resolves the market profile for keyword alignment.
 * 1. Computes the canonical bucket (prioritizing totalExperienceYears > 0 over userAnswerYoe).
 * 2. If exact bucket has < 8 JDs in JobMarketVersion:
 *    - Automatically enqueues ensurePriorityMarketBucket in background (non-blocking).
 *    - Falls back to the nearest same-role sibling bucket with >= 8 JDs (highest totalJds tie-breaker).
 *
 * @param {Object} params
 * @returns {Promise<Object|null>} marketProfile
 */
export async function resolveMarketProfileForKeywords({
  exactKey = '',
  roleSlug = '',
  yoeBucket = '',
  targetRole = '',
  canonicalResume = null,
  userAnswerYoe = '',
} = {}) {
  let resolvedKey = exactKey
  if (!resolvedKey && (roleSlug || targetRole)) {
    const role = roleSlug || normalizeRoleTaxonomy(targetRole).roleKey
    const totalExp = count49(canonicalResume?.totalExperienceYears) ?? count49(canonicalResume?.candidate?.totalExperienceYears) ?? 0
    let yoe = yoeBucket
    if (!yoe) {
      if (totalExp > 0) {
        yoe = mapYearsToBucket(totalExp)
        console.log(`[YOE_BUCKET] Resolved "${role}::${yoe}" from totalExperienceYears=${totalExp} (userAnswerYoe="${userAnswerYoe}").`)
      } else {
        yoe = mapYearsToBucket(userAnswerYoe || 4)
        console.log(`[YOE_BUCKET] Resolved "${role}::${yoe}" from totalExperienceYears=0 (userAnswerYoe="${userAnswerYoe}").`)
      }
    }
    resolvedKey = `${role}::${yoe}`
  }

  if (!resolvedKey) return null

  let exactDoc = null
  try {
    exactDoc = await JobMarketVersion.findOne({ bucketKey: resolvedKey, isArchived: false }).sort({ version: -1 }).lean()
  } catch (_e) {}

  const exactJds = exactDoc?.jobs?.length || exactDoc?.totalJds || exactDoc?.marketProfile?.sampleSize || 0
  const exactSkills = Array.isArray(exactDoc?.marketProfile?.skills) ? exactDoc.marketProfile.skills.length : 0

  if (exactDoc?.marketProfile && exactJds >= 8 && exactSkills >= 4) {
    return { ...exactDoc.marketProfile, jobs: Array.isArray(exactDoc.jobs) ? exactDoc.jobs : (exactDoc.marketProfile.jobs || []) }
  }

  // Exact bucket has < 8 JDs: wait for priority Fast-Catch before falling
  // back to sibling. Free batch-10 analysis alone measures 30-40s and the
  // scrape streams in parallel, so 32s cut the gate before 35 JDs could be
  // analysed; 90s is bounded and matches the report-job wait gate.
  const WAIT_GATE_MS = 90000
  const keyParts = resolvedKey.split('::')
  const expPart = keyParts[keyParts.length - 1]
  const rolePart = keyParts[0]

  try {
    const waitGatePromise = (async () => {
      const prefetchRes = await ensurePriorityMarketBucket({
        roleTitle: targetRole || rolePart,
        experienceLevel: expPart,
        canonicalResume,
      })
      if (prefetchRes?.promise) {
        await prefetchRes.promise
      }
      return prefetchRes
    })()

    await Promise.race([
      waitGatePromise,
      new Promise((resolve) => setTimeout(() => resolve({ timedOut: true }), WAIT_GATE_MS)),
    ])

    const refreshedDoc = await JobMarketVersion.findOne({ bucketKey: resolvedKey, isArchived: false })
      .sort({ version: -1 })
      .lean()
    const refreshedJds = refreshedDoc?.jobs?.length || refreshedDoc?.totalJds || refreshedDoc?.marketProfile?.sampleSize || 0
    const refreshedSkills = Array.isArray(refreshedDoc?.marketProfile?.skills) ? refreshedDoc.marketProfile.skills.length : 0
    if (refreshedDoc?.marketProfile && refreshedJds >= 8 && refreshedSkills >= 4) {
      return {
        ...refreshedDoc.marketProfile,
        jobs: Array.isArray(refreshedDoc.jobs) ? refreshedDoc.jobs : (refreshedDoc.marketProfile.jobs || []),
      }
    }
  } catch (err) {
    console.warn(`[KeywordAlignment] Wait-gate notice for "${resolvedKey}":`, err.message)
  }

  // Sibling YOE fallback (only when Fast-Catch timed out or yielded < 8 JDs)
  const sibling = await findSameRoleSiblingMarketVersion(resolvedKey)
  if (sibling?.marketProfile) {
    return { ...sibling.marketProfile, jobs: Array.isArray(sibling.jobs) ? sibling.jobs : (sibling.marketProfile.jobs || []) }
  }

  return exactDoc?.marketProfile
    ? { ...exactDoc.marketProfile, jobs: Array.isArray(exactDoc.jobs) ? exactDoc.jobs : (exactDoc.marketProfile.jobs || []) }
    : null
}

export default {
  computeKeywordAlignment,
  computeBeforeAfterKeywordAlignment,
  findSameRoleSiblingMarketVersion,
  resolveMarketProfileForKeywords,
  weaveKeywordsIntoBullets,
  determineSemanticSlot,
  cleanTargetRoleTitle,
  buildInterviewTalkingPointsLedger,
  getTalkingPointsForKeyword,
  KEYWORD_INTERVIEW_CHEATSHEET,
  SEMANTIC_SLOTS,
  MARKET_ROLE_KEYWORD_PACKS,
  KEYWORD_SYNONYMS,
  SKILL_PARENT_CHILD_MAP,
  PARENT_CHILD_EQUIVALENCE,
  isSkillSatisfiedByEquivalence,
  isSatisfiedBySemanticEquivalence,
  evaluateCandidateClusters,
}
