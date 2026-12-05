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
}

export const SKILL_PARENT_CHILD_MAP = PARENT_CHILD_EQUIVALENCE

/**
 * Checks if target keyword is satisfied either directly or via child equivalence.
 */
export function isSatisfiedBySemanticEquivalence(targetKeyword, candidateVerifiedSkills = []) {
  if (!targetKeyword || !Array.isArray(candidateVerifiedSkills)) return false
  const targetLower = targetKeyword.trim().toLowerCase()
  const candidateLowerSet = new Set(
    candidateVerifiedSkills.map((s) => (typeof s === 'string' ? s.toLowerCase() : String(s?.name || s?.skill || '').toLowerCase()))
  )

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
export function keywordMatchesText(keyword, text) {
  if (!keyword || !text) return false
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
  if (!str || typeof str !== 'string') return str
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
  if (/^(rest\s*apis?|restful\s*apis?|apis?|api\s*design|rest|api)$/i.test(lower)) return 'REST APIs'
  if (/^(javascript|java\s*script)$/i.test(lower)) return 'JavaScript'
  if (/^(?:ms\s+|microsoft\s+)?sql\s*server$/i.test(lower)) return 'SQL Server'
  if (/^(agile(?:\s+(?:development\s+methodologies|environment|delivery(?:\s+models?)?|methodolog(?:y|ies)))?|scrum|agile\s*[\/-]\s*scrum)$/i.test(lower)) return 'Agile / Scrum'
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
  if (/^python(\s*\([^)]+\))?$/i.test(lower)) return 'Python'
  if (/^power\s*bi(\s*\([^)]+\))?$/i.test(lower)) return 'Power BI'
  if (/^brds?\s*\/\s*frds?$/i.test(lower)) return 'BRD/FRD'
  if (/^as-?is\s*\/\s*to-?be(\s+(?:process\s+)?mapping|\s+maps?)?$/i.test(lower)) return 'As-Is/To-Be Process Mapping'
  if (/^(?:requirements?\s+)?traceability(?:\s+matri(?:x|ces))?$/i.test(lower)) return 'Requirements Traceability'
  if (/^(?:gap\s*(?:&|and)\s*)?root-?cause\s+(?:analysis|reviews?)$/i.test(lower)) return 'Gap & Root-Cause Analysis'

  return trimmed
}

export function computeMarketSkillTier(jdCount = 0, totalJds = 0, existingCategory = null, forceRebalance = false) {
  const pct = totalJds > 0 ? Math.round((jdCount / totalJds) * 100) : 0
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
  const expItems = canonicalResume?.experience || canonicalResume?.experiences || canonicalResume?.work_experience || []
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
    // Split on commas, semicolons, or pipe, but handle parenthetical blocks safely
    const tokens = content.split(/[,;|]/)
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
  const candidateSkillsSet = new Set(
    declaredSkills.map((s) => s.toLowerCase().trim())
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

  const sampleSize = Number(marketProfile?.sampleSize || marketProfile?.totalAnalyzed || 0)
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
  if (hasRealMarketProfile) {
    const coreTaggedCount = marketProfile.skills.filter(
      (s) => typeof s === 'object' && String(s?.category || '').toLowerCase() === 'core'
    ).length
    const forceRebalance = marketProfile.skills.length > 0 && (coreTaggedCount / marketProfile.skills.length) > 0.7

    for (const item of marketProfile.skills) {
      const rawName = typeof item === 'string' ? item : (item?.name || item?.skill || '')
      const name = canonicalizeSkillName(rawName)
      if (!name || !isGenuineTechnicalSkill(name) || MARKET_NOISE_SKILLS_RE.test(name.trim())) continue

      const key = name.toLowerCase()
      const realCount = typeof item === 'object' ? (item.count || item.frequency || 1) : 1
      const realPercentage = typeof item === 'object' && item.percentage != null
        ? item.percentage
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

    // Domain-Scoped Skill Prioritization & Cross-Domain Exclusion
    const normalizeDomainAlias = (d = '') => {
      const low = String(d || '').toLowerCase().trim()
      if (!low || low === 'general') return ''
      if (/health|medicaid|medicare|hipaa|clinical/i.test(low)) return 'healthcare'
      if (/fintech|bank|finance/i.test(low)) return 'fintech'
      if (/supply/i.test(low)) return 'supply-chain'
      if (/llm|rag|genai|ai-genai/i.test(low)) return 'ai-genai'
      if (/workday|hr/i.test(low)) return 'hr-workday'
      if (/market|ecommerce|growth/i.test(low)) return 'marketing'
      return low
    }
    const candidateDomain = normalizeDomainAlias(detectedDomain)

    if (!isJdProvided && candidateDomain && candidateDomain !== 'general') {
      const UNIVERSAL_ROLE_TOOLS = new Set([
        'sql', 'python', 'power bi', 'tableau', 'excel', 'etl', 'etl / elt', 'git',
        'aws', 'azure', 'gcp', 'google cloud', 'docker', 'kubernetes', 'jira', 'agile', 'scrum', 'confluence',
        'data visualization', 'data modeling', 'data warehousing', 'reporting', 'kpi',
        'pytorch', 'tensorflow', 'scikit-learn', 'sklearn', 'mlops', 'snowflake', 'dbt',
        'langchain', 'airflow', 'databricks', 'bigquery', 'spark', 'pyspark', 'apache spark',
        'fastapi', 'ci/cd', 'terraform', 'looker', 'postgresql', 'mysql', 'mongodb', 'redis', 'kafka',
        'rag', 'llm', 'llms', 'nlp', 'machine learning', 'deep learning', 'statistics', 'a/b testing',
        'pandas', 'numpy', 'scipy', 'rest api', 'apis',
      ])

      const domainSkillsMap = (marketProfile.domainSkills && Object.keys(marketProfile.domainSkills).length > 0)
        ? marketProfile.domainSkills
        : (Array.isArray(marketProfile.jobs) && marketProfile.jobs.length > 0
            ? buildDomainSkillsFromJobs(marketProfile.jobs)
            : null)

      if (domainSkillsMap) {
        const primaryDomainBySkill = new Map()
        for (const [dom, list] of Object.entries(domainSkillsMap)) {
          if (dom === 'general' || !Array.isArray(list)) continue
          for (const entry of list) {
            const skName = canonicalizeSkillName(entry?.name || '')
            const skLow = skName.toLowerCase()
            if (!skLow) continue
            const cnt = Number(entry?.jdCount || entry?.count || 1)
            const prev = primaryDomainBySkill.get(skLow)
            if (!prev || cnt > prev.jdCount) {
              primaryDomainBySkill.set(skLow, { domain: dom, jdCount: cnt })
            }
          }
        }

        let candDomainList = Array.isArray(domainSkillsMap[candidateDomain]) ? domainSkillsMap[candidateDomain] : []
        if (candDomainList.length === 0 && detectedDomain && Array.isArray(marketProfile.jobs) && marketProfile.jobs.length > 0) {
          const STOP_DOMAIN_WORDS = new Set(['general', 'analytics', 'engineering', 'systems', 'services', 'software', 'management', 'development', 'operations', 'solutions'])
          const openTokens = String(detectedDomain)
            .toLowerCase()
            .split(/[^a-z0-9]+/)
            .filter((t) => t.length >= 3 && !STOP_DOMAIN_WORDS.has(t))
          if (openTokens.length > 0) {
            const matchedJobs = marketProfile.jobs.filter((j) => {
              const jText = `${j?.title || ''} ${j?.normalizedDescription || j?.description || ''}`.toLowerCase()
              return openTokens.some((tok) => new RegExp(`\\b${tok}\\b`, 'i').test(jText))
            })
            if (matchedJobs.length >= 2) {
              const counts = new Map()
              for (const mj of matchedJobs) {
                const seen = new Set()
                for (const rawS of (mj?.skills || [])) {
                  const sk = canonicalizeSkillName(String(rawS || '').trim())
                  const low = sk.toLowerCase()
                  if (!sk || seen.has(low)) continue
                  seen.add(low)
                  const prev = counts.get(low)
                  if (prev) prev.jdCount += 1
                  else counts.set(low, { name: sk, jdCount: 1 })
                }
              }
              candDomainList = Array.from(counts.values()).map(({ name, jdCount }) => {
                const pct = Math.round((jdCount / matchedJobs.length) * 100)
                return { name, jdCount, pct, category: pct >= 20 ? 'Core' : 'Supporting' }
              })
            }
          }
        }
        const inCandDomainSet = new Set(
          candDomainList.map((e) => canonicalizeSkillName(e?.name || '').toLowerCase()).filter(Boolean)
        )

        // Prioritize / merge in-domain skills into marketSkillsMap
        for (const entry of candDomainList) {
          const skName = canonicalizeSkillName(entry?.name || '')
          const skLow = skName.toLowerCase()
          if (!skName || !isGenuineTechnicalSkill(skName) || MARKET_NOISE_SKILLS_RE.test(skName)) continue
          const pct = Number(entry?.pct ?? entry?.percentage ?? 0)
          const cnt = Number(entry?.jdCount ?? entry?.count ?? 1)
          const cat = entry?.category || (pct >= 12 ? 'Core' : 'Supporting')
          const existing = marketSkillsMap.get(skLow)
          if (existing) {
            existing.percentage = Math.max(existing.percentage ?? 0, pct)
            existing.count = Math.max(existing.count ?? 0, cnt)
            if (cat === 'Core') existing.category = 'Core'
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

        // Only exclude conflicting regulated/niche vertical skills (healthcare/fintech/hr-workday) — NEVER delete universal role skills
        const REGULATED_OR_NICHE_VERTICALS = new Set(['healthcare', 'fintech', 'hr-workday'])
        const NICHE_VERTICAL_SKILL_RE = /\b(?:medicaid|medicare|hipaa|edi(?:\s*x?12|\s*83[57])?|x12|hl7|fhir|prior\s+authorization|claims\s+adjudication|provider\s+billing|revenue\s+cycle|icd-?10|cpt|ehr|emr|epic|cerner|pci-?dss|kyc|aml|gaap|ifrs|financial\s+reconciliation|workday|hris)\b/i
        for (const [skLow] of Array.from(marketSkillsMap.entries())) {
          if (UNIVERSAL_ROLE_TOOLS.has(skLow) || inCandDomainSet.has(skLow)) continue
          const prim = primaryDomainBySkill.get(skLow)
          if (
            prim &&
            REGULATED_OR_NICHE_VERTICALS.has(prim.domain) &&
            prim.domain !== candidateDomain &&
            NICHE_VERTICAL_SKILL_RE.test(skLow)
          ) {
            marketSkillsMap.delete(skLow)
          }
        }
      }

      // Hard safety guard against obvious cross-domain niche tools
      if (candidateDomain === 'healthcare') {
        for (const [skLow] of Array.from(marketSkillsMap.entries())) {
          if (/^(?:workday|hris|seo|google\s+analytics|martech|ad\s+server|kyc|aml|sap\s+mm)$/i.test(skLow)) {
            marketSkillsMap.delete(skLow)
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
      const domLow = String(detectedDomain || '').toLowerCase()
      const candHealth = /health/i.test(domLow) || DOMAIN_JD_MATCHERS.healthcare.test(fullResumeText)
      const candFintech = !candHealth && (/fintech|bank/i.test(domLow) || DOMAIN_JD_MATCHERS.fintech.test(fullResumeText))
      const candSupply = !candHealth && !candFintech && (/supply/i.test(domLow) || DOMAIN_JD_MATCHERS.supplyChain.test(fullResumeText))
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
            if (inDomainPct >= 25) {
              const key = sName.toLowerCase()
              const existing = marketSkillsMap.get(key)
              if (existing) {
                existing.category = 'Core'
                existing.inDomainPct = inDomainPct
                existing.inDomainBoosted = true
              } else {
                marketSkillsMap.set(key, {
                  name: sName,
                  count: inDomainCount,
                  frequency: inDomainCount,
                  percentage: inDomainPct,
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

    // Combine candidate-held market skills (always kept!) + selected core missing market skills
    const coreBenchmark = [...candidateHeldMarket, ...selectedMissing]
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
  const missingMarketSkillsRanked = []

  const bucketKey = marketProfile?.bucketKey || ''
  const isSeniorBucket = /6-8|8\+/.test(bucketKey)
  const experienceRolesCount = (canonicalResume?.experience || []).length
  const isSeniorCandidate = isSeniorBucket || experienceRolesCount >= 3

  // Detect candidate domain & specialization strictly from paid experiences[] + summary (never side projects[] alone)
  const paidExpList = Array.isArray(canonicalResume?.experiences)
    ? canonicalResume.experiences
    : (Array.isArray(canonicalResume?.experience) ? canonicalResume.experience : [])
  const paidExpAndSummaryText = [
    summaryText,
    ...paidExpList.map((e) => `${e?.company || e?.employer || ''} ${e?.role || e?.title || ''} ${(Array.isArray(e?.bullets || e?.bulletPoints) ? (e.bullets || e.bulletPoints) : []).map((b) => (typeof b === 'string' ? b : b?.text || b?.bullet || '')).join(' ')}`),
  ].join(' ')
  const explicitDomainStr = String(detectedDomain || '').trim()
  const verticalStr = String(industryVertical || '').trim()
  const hasRegulatedVertical = Boolean(verticalStr) && verticalStr.toLowerCase() !== 'general' && verticalStr.toLowerCase() !== 'null'
  const verticalCheckStr = hasRegulatedVertical ? verticalStr : explicitDomainStr
  const hasExplicitSpecialization = Boolean(explicitDomainStr) && explicitDomainStr.toLowerCase() !== 'general'
  const explicitIsNonHealthcare = hasExplicitSpecialization && !/\b(medicaid|medicare|healthcare|payer|claims|hipaa|icd-?10|cpt|edi\s*837|edi\s*835|ehr|emr|provider\s+billing|clinical)\b/i.test(verticalCheckStr)
  const isHealthcareDomain = !explicitIsNonHealthcare && /\b(medicaid|medicare|healthcare|payer|claims|hipaa|icd-?10|cpt|edi\s*837|edi\s*835|ehr|emr|provider\s+billing|clinical)\b/i.test(`${verticalCheckStr} ${paidExpAndSummaryText}`)
  const isFinanceDomain = (hasRegulatedVertical || hasExplicitSpecialization) && !isHealthcareDomain && /\b(gaap|ifrs|financial\s+modeling|fp&a|audit|reconciliation|balance\s+sheet|derivatives|equity)\b/i.test(verticalCheckStr)
  const isFintechDomain = (hasRegulatedVertical || hasExplicitSpecialization) && !isHealthcareDomain && (isFinanceDomain || /\b(fintech|payment\s+rails|ach|swift|kyc|aml|pci-?dss|stripe|plaid)\b/i.test(verticalCheckStr))
  const isSupplyChainDomain = !isHealthcareDomain && /\b(supply\s+chain|logistics|procurement|inventory|warehouse|erp|sap\s+mm)\b/i.test(`${explicitDomainStr} ${paidExpAndSummaryText}`)
  const PAYER_ONLY_TOOLS_RE = /\b(?:medicaid|medicare|hipaa|edi(?:\s*x?12|\s*83[57])?|x12|hl7|fhir|prior\s+authorization|claims\s+adjudication|provider\s+billing|revenue\s+cycle|icd-?10|cpt|ehr|emr|epic|cerner)\b/i
  const FINTECH_ONLY_TOOLS_RE = /\b(?:pci-?dss|kyc|aml|payment\s+processing|gaap|ifrs|financial\s+reconciliation)\b/i

  // Only inject niche regulated domainSkills when industryVertical (or explicit regulated domain) is non-null and matches
  const allowRegulatedBoost = hasRegulatedVertical || (hasExplicitSpecialization && /\b(health|medicaid|medicare|payer|clinical|hipaa|fintech|finance|bank)\b/i.test(explicitDomainStr))
  const domainCoreBoostList = !allowRegulatedBoost
    ? []
    : (isHealthcareDomain
        ? ['Medicaid', 'Medicare', 'HIPAA', 'EDI X12 837/835', 'HL7/FHIR', 'Prior Authorization', 'Claims Adjudication']
        : (isFintechDomain ? ['PCI-DSS', 'KYC / AML', 'Payment Processing', 'GAAP', 'Financial Reconciliation'] : []))
  const domainCoreBoostSet = new Set(domainCoreBoostList.map((s) => s.toLowerCase()))

  // Ensure specialized domain-core skills are present in allMarketSkills even if generic mixed-industry JDs buried them
  if (!isJdProvided && domainCoreBoostList.length > 0) {
    const existingMarketLower = new Set(allMarketSkills.map((it) => String(typeof it === 'string' ? it : it?.name || '').toLowerCase()))
    for (const domSkill of domainCoreBoostList) {
      if (!existingMarketLower.has(domSkill.toLowerCase())) {
        allMarketSkills.push({ name: domSkill, category: 'Core', count: 0, percentage: null, isDomainCore: true })
        existingMarketLower.add(domSkill.toLowerCase())
      }
    }
  }
  const HEALTHCARE_IRRELEVANT_RE = /\b(?:workday(?:\s+reporting|\s+prism(?:\s+analytics)?)?|people\s+analytics|biostatistics|supply\s+chain|logistics|hris|sap\s+mm|alteryx|sas|erp|portfolio\s+management|salesforce|hubspot)\b/i
  const FINANCE_IRRELEVANT_TOOLS = new Set(['workday', 'hris', 'supply chain', 'hipaa', 'icd-10', 'medicaid', 'medicare'])
  const SUPPLY_CHAIN_IRRELEVANT_TOOLS = new Set(['hipaa', 'medicaid', 'medicare', 'icd-10', 'hris', 'workday'])

  const SOFT_OR_GENERIC_UNFLAGGED_RE = /^(?:cross-functional collaboration|stakeholder communication|agile(?:\s*\/\s*scrum)?|scrum|project management|testing|manual testing|text processing|unstructured data extraction|ai projects|data testing|hypothesis testing|model evaluation|exploratory data analysis|exploratory analysis|root[- ]cause analysis|statistical analysis|predictive analytics|predictive modeling|predictive analysis|data quality|data validation|data reconciliation|regression|classification|clustering|vector search|embeddings|semantic search|prompt engineering|prompt design|communication|leadership|problem solving|nlp|natural language processing|llm|llms|large language models?(?:\s*\(llms?\))?|rag|retrieval-augmented generation(?:\s*\(rag\))?)$/i
  const PYTHON_SUBLIBRARIES = new Set(['pandas', 'numpy', 'scipy', 'matplotlib', 'seaborn', 'scikit-learn', 'sklearn', 'statsmodels', 'nltk', 'spacy'])
  const CORE_HARD_TOOL_RE = /^(?:aws|azure|gcp|google cloud|apache spark|spark|pyspark|postgresql|mysql|snowflake|databricks|bigquery|tableau|power bi|docker|kubernetes|airflow|servicenow|brd\/frd|sql server|ms sql server|mongodb|redis|kafka|dbt|looker|fastapi|tensorflow|pytorch|langchain|faiss|jira|git|terraform|ci\/cd)$/i
  const pythonProvenInWork = keywordMatchesText('Python', expAndProjText) || keywordMatchesText('Python', summaryText)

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
    if (!isJdProvided) {
      if (!isHealthcareDomain && PAYER_ONLY_TOOLS_RE.test(skillLower)) continue
      if (!isFintechDomain && FINTECH_ONLY_TOOLS_RE.test(skillLower)) continue
      if (isHealthcareDomain && HEALTHCARE_IRRELEVANT_RE.test(skillLower)) continue
      if (isFinanceDomain && FINANCE_IRRELEVANT_TOOLS.has(skillLower)) continue
      if (isSupplyChainDomain && SUPPLY_CHAIN_IRRELEVANT_TOOLS.has(skillLower)) continue
    }

    let inExperience = keywordMatchesText(skillName, expAndProjText)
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

    if (inExperience || inSummary) {
      matchedInExperience.push(skillName)
    } else if (inSkills) {
      if (shouldFlagUnverifiedHardTool(skillName)) {
        const freqScore = typeof item === 'object' ? Number(item.percentage ?? item.frequency ?? item.count ?? 0) : 0
        const impactScore = freqScore + (CORE_HARD_TOOL_RE.test(skillName.trim()) ? 10 : 0)
        skillsOnlyUnverified.push({ name: skillName, impactScore })
      }
    } else {
      // Genuinely missing from candidate's entire resume!
      const count = typeof item === 'object' ? (item.frequency || item.count || 0) : 0
      const percentage = typeof item === 'object' && item.percentage != null
        ? item.percentage
        : (totalRealJds > 0 ? Math.min(100, Math.round((count / totalRealJds) * 100)) : null)

      // Only assign high/medium priority and JD badge if we have real JD percentage or Domain-Core boost
      const isDomainCoreBoost = !isJdProvided && (domainCoreBoostSet.has(skillLower) || Boolean(item?.isDomainCore))
      let priority = 'LOW'
      let priorityColor = 'grey'
      if (isDomainCoreBoost || (percentage != null && percentage >= 35 && (count >= 2 || totalRealJds <= 2))) {
        priority = 'HIGH'
        priorityColor = 'red'
      } else if (percentage != null && percentage >= 20 && (count >= 2 || totalRealJds <= 2)) {
        priority = 'MEDIUM'
        priorityColor = 'yellow'
      }

      const realPct = (typeof percentage === 'number' && percentage > 0) ? percentage : null
      missingMarketSkillsRanked.push({
        keyword: skillName,
        count,
        totalJds: totalRealJds,
        percentage: realPct,
        priority,
        priorityColor,
        category: isDomainCoreBoost ? 'Core' : (item.category || 'tools'),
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
      const inWorkOrSummary = keywordMatchesText(skill, expAndProjText) || keywordMatchesText(skill, summaryText)
      if (inWorkOrSummary) {
        matchedInExperience.push(skill)
      } else if (shouldFlagUnverifiedHardTool(skill)) {
        const marketItem = marketSkillsMap.get(norm)
        const freqScore = marketItem ? Number(marketItem.percentage ?? marketItem.frequency ?? marketItem.count ?? 0) : 0
        const impactScore = freqScore + (CORE_HARD_TOOL_RE.test(skill.trim()) ? 10 : 0)
        skillsOnlyUnverified.push({ name: skill, impactScore })
      }
    }
  }

  // Sort genuinely missing skills strictly by market percentage descending
  missingMarketSkillsRanked.sort((a, b) => (b.percentage ?? 0) - (a.percentage ?? 0) || (b.count ?? 0) - (a.count ?? 0))

  // Sort unproven hard tools by market impact descending and cap at top 10
  skillsOnlyUnverified.sort((a, b) => (Number(b?.impactScore || 0)) - (Number(a?.impactScore || 0)))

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
    const provenWorkText = `${expAndProjText}\n${summaryText}`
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
  const uniqueMissing = dedupedMissingRanked.map((m) => m.keyword)
  const missingCoreSkills = dedupedMissingRanked
    .filter((m) => String(m.category || '').toLowerCase() === 'core' || (!m.category && m.priority === 'HIGH'))
    .map((m) => m.keyword)
  const missingSupportingSkills = dedupedMissingRanked
    .filter((m) => String(m.category || '').toLowerCase() === 'supporting')
    .map((m) => m.keyword)

  const matchedCount = uniqueMatched.length
  const totalTargetKeywords = uniqueMatched.length + uniqueSkillsOnly.length + dedupedMissingRanked.length
  const matchPercent = totalTargetKeywords > 0 ? Math.round((matchedCount / totalTargetKeywords) * 100) : 100

  // Evaluate hierarchical competency clusters ("OR" Grouping)
  const competencyClusters = evaluateCandidateClusters(packKey, uniqueMatched, allMarketSkills)

  // Critical missing skills (prominent cards in UI and PDF report)
  const filteredCritical = dedupedMissingRanked.filter((i) => (i.percentage && i.percentage >= 10) || i.priority === 'HIGH')
  const criticalMissing = filteredCritical.length >= 6 ? filteredCritical : dedupedMissingRanked.slice(0, 15)

  return {
    source: isJdProvided ? 'active_jd' : (hasRealMarketProfile ? 'market_intelligence' : 'resume_analysis'),
    sourceLabel: isJdProvided
      ? 'Active Job Description'
      : (hasRealMarketProfile ? 'Market Intelligence (Top Target Keywords)' : 'Resume Skills Inventory'),
    targetRole: roleName,
    targetKeywords,
    totalJds: totalRealJds,
    marketDataPending,
    matchedCount,
    totalTargetKeywords,
    matchPercent,
    matchedInExperience: uniqueMatched,
    skillsOnlyUnverified: uniqueSkillsOnly,
    missingFromResume: uniqueMissing, // 100% genuinely missing skills only, clean core benchmark
    missingCoreSkills,
    missingSupportingSkills,
    missingMarketSkillsRanked: dedupedMissingRanked, // 100% genuinely missing skills only, clean core benchmark
    criticalMissing,
    competencyClusters,              // Competency Clusters ("OR" Grouping)
    isCompleteCoverage: uniqueMissing.length === 0,
    skillsOnlyGuidance: 'Listed in your Skills section, but not shown in your work bullets — mention in 1 bullet to prove hands-on usage.',
    missingKeywordsNote: 'Only add these if you have actually used them in your work.',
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
    matchBullet: /\b(deploy|deployment|deploying|microservices?|infrastructure|clouds?|containers?|containerized|pipelines?|clusters?|ci\/cd|version\s+control|releases?)\b/i,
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
      if (/redis|cache|caching/i.test(kw)) return 'messaging_slot'
      return 'api_slot'
    }
    if (dynamicCategory === 'languages_frameworks') {
      if (/react|ui|vue|front|tailwind|css/i.test(kw)) return 'frontend_slot'
      return 'api_slot'
    }
  }

  // Fallback to pattern matcher
  const low = String(kw || '').toLowerCase()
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
    if (slotDef.matchKw.test(kw)) return slotName
  }
  return 'cloud_slot'
}

export function cleanTargetRoleTitle(prefix, baseRole) {
  if (!baseRole && !prefix) return 'Professional'
  if (!baseRole) return String(prefix).trim()
  if (!prefix) {
    return String(baseRole)
      .replace(/^((?:senior|lead|principal|staff|junior|mid-level)\s+)(?:\1)+/i, '$1')
      .trim()
  }
  const clean = String(baseRole).replace(/^((?:senior|lead|principal|staff|junior|mid-level)\s+)+/i, '').trim()
  return `${String(prefix).trim()} ${clean}`.trim()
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

export function getTalkingPointsForKeyword(keyword, slot = 'cloud_slot') {
  const low = String(keyword || '').toLowerCase().trim()
  if (KEYWORD_INTERVIEW_CHEATSHEET[low]) {
    return { ...KEYWORD_INTERVIEW_CHEATSHEET[low] }
  }
  for (const [key, data] of Object.entries(KEYWORD_INTERVIEW_CHEATSHEET)) {
    if (low.includes(key) || key.includes(low)) {
      return { ...data }
    }
  }
  return {
    whyRecruiterLookedForThis: `Recruiters screen for ${keyword} as an industry-standard skill to verify hands-on execution and modern stack proficiency.`,
    howToSpeakToIt: `Explain your architecture decisions with ${keyword}, how you integrated it with surrounding services, and the measurable reliability or performance gains achieved.`,
    sampleInterviewAnswer: `I leveraged ${keyword} to streamline our engineering workflow and enhance production stability, ensuring our team delivered dependable, scalable results.`,
    keyConceptsToMention: ['Architecture Integration', 'Production Best Practices', 'Error Handling & Resilience', 'Performance Tuning'],
  }
}

export function buildInterviewTalkingPointsLedger(wovenResults = []) {
  if (!Array.isArray(wovenResults)) return []
  return wovenResults.map((item) => {
    const kw = item.wovenKeyword || (Array.isArray(item.wovenKeywords) ? item.wovenKeywords[0] : '') || ''
    const points = item.interviewTalkingPoints || getTalkingPointsForKeyword(kw, item.slot)
    return {
      keyword: kw,
      slot: item.slot || 'cloud_slot',
      bulletId: item.bulletId,
      company: item.company || '',
      role: item.role || '',
      originalBullet: item.originalText || '',
      wovenBullet: item.readyToUseRewrite || item.rewrittenText || '',
      recruiterCritique: item.recruiterCritique || '',
      interviewTalkingPoints: points,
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
    const kwRegex = new RegExp(`\\b${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i')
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
    const kwRegex = new RegExp(`\\b${cand.keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i')

    // Find best matching unused bullet for this slot
    let targetCandidate = flattenedBullets.find((fb) => {
      if (usedBulletIds.has(fb.bulletId)) return false
      if (kwRegex.test(fb.origText)) return false
      return slotDef.matchBullet.test(fb.origText)
    })

    // If no slot match, fallback to any unused bullet with length >= 25
    if (!targetCandidate) {
      targetCandidate = flattenedBullets.find((fb) => {
        if (usedBulletIds.has(fb.bulletId)) return false
        if (kwRegex.test(fb.origText)) return false
        return fb.origText.length >= 25
      })
    }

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
        recruiterCritique: `Line lacked verified hands-on evidence of ${cand.keyword} (${cand.source === 'missing_jd' ? 'high-demand JD keyword' : 'stranded technical skill'}). Woven into tooling clause.`,
        wovenKeyword: cand.keyword,
        wovenKeywords: [cand.keyword],
        slot,
        priority: cand.priority,
        readyToUseRewrite: rewritten,
        rewrittenText: rewritten,
        interviewTalkingPoints: getTalkingPointsForKeyword(cand.keyword, slot),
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
    const [roleSlug, yoeBucket] = exactKey.split('::')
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
      const aExp = a.siblingKey.split('::')[1] || ''
      const bExp = b.siblingKey.split('::')[1] || ''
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
    const totalExp = Number(canonicalResume?.totalExperienceYears ?? canonicalResume?.candidate?.totalExperienceYears ?? 0)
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

  // Exact bucket has < 8 JDs: trigger non-blocking priority warming
  const [role, yoe] = resolvedKey.split('::')
  ensurePriorityMarketBucket({
    roleTitle: role || targetRole,
    experienceLevel: yoe,
    canonicalResume,
  }).catch((err) => {
    console.warn(`[KeywordAlignment] Non-blocking market scrape enqueue notice for "${resolvedKey}":`, err.message)
  })

  // Sibling YOE fallback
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
