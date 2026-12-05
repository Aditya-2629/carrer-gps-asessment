/**
 * Market Bucket Resolver — Career GPS Resume Agent V3
 *
 * Resolves a candidate's resume + target job description into a canonical
 * Role × Experience bucket identity (e.g. "software-engineer::6-8").
 *
 * Rules:
 * - Controlled role taxonomy mapping with specialization preservation
 * - Multi-source experience reconciliation (resume years + JD requirement)
 * - Returns confidence and method
 * - Rejects blind guessing when ambiguous; falls back safely and logs low confidence
 */

import crypto from 'crypto'

export const CONTROLLED_ROLES = [
  {
    roleKey: 'software-engineer',
    roleName: 'Software Engineer',
    synonyms: [
      'software developer', 'software engineer', 'full stack developer', 'full stack engineer',
      'fullstack developer', 'fullstack engineer', 'backend engineer', 'backend developer',
      'frontend engineer', 'frontend developer', 'application engineer', 'systems engineer',
      'mobile developer', 'android developer', 'ios developer', 'web developer'
    ],
    specializations: {
      backend: ['backend', 'server-side', 'microservices', 'api', 'distributed'],
      frontend: ['frontend', 'front-end', 'ui', 'ux/ui', 'react', 'client-side'],
      fullstack: ['full stack', 'fullstack', 'end-to-end'],
      mobile: ['mobile', 'android', 'ios', 'flutter', 'react native'],
      systems: ['systems', 'low-level', 'kernel', 'embedded'],
    },
  },
  {
    roleKey: 'ai-ml-engineer',
    roleName: 'AI & Machine Learning Engineer',
    synonyms: [
      'machine learning engineer', 'ml engineer', 'ai engineer', 'artificial intelligence engineer',
      'nlp engineer', 'deep learning engineer', 'computer vision engineer', 'llm engineer'
    ],
    specializations: {
      llm_rag: ['llm', 'rag', 'generative ai', 'prompt', 'langchain'],
      mlops: ['mlops', 'pipeline', 'deployment', 'inference'],
      computer_vision: ['vision', 'image', 'opencv'],
      nlp: ['nlp', 'natural language', 'text'],
    },
  },
  {
    roleKey: 'devops-engineer',
    roleName: 'DevOps & Cloud Engineer',
    synonyms: [
      'devops engineer', 'site reliability engineer', 'sre', 'cloud engineer',
      'infrastructure engineer', 'platform engineer', 'cloud architect'
    ],
    specializations: {
      sre: ['sre', 'reliability', 'incident', 'uptime'],
      cloud: ['aws', 'gcp', 'azure', 'cloud'],
      kubernetes: ['kubernetes', 'k8s', 'container'],
    },
  },
  {
    roleKey: 'data-engineer',
    roleName: 'Data Engineer',
    synonyms: [
      'data engineer', 'big data engineer', 'data platform engineer', 'etl developer', 'data pipeline engineer'
    ],
    specializations: {
      streaming: ['kafka', 'spark streaming', 'real-time', 'flink'],
      data_warehouse: ['snowflake', 'bigquery', 'redshift', 'dbt'],
    },
  },
  {
    roleKey: 'data-analyst',
    roleName: 'Data Analyst & BI Specialist',
    synonyms: [
      'data analyst', 'business intelligence analyst', 'bi analyst', 'analytics engineer', 'reporting analyst',
      'data & business analyst', 'business & data analyst', 'business analyst', 'data and business analyst',
      'data analyst / business analyst', 'insights analyst'
    ],
    specializations: {
      bi: ['tableau', 'power bi', 'looker', 'dashboard'],
      product_analytics: ['amplitude', 'mixpanel', 'retention', 'funnel'],
    },
  },
  {
    roleKey: 'product-manager',
    roleName: 'Product Manager',
    synonyms: [
      'product manager', 'technical product manager', 'product owner', 'group product manager', 'associate product manager'
    ],
    specializations: {
      technical: ['technical product manager', 'tpm', 'platform product'],
      growth: ['growth product', 'acquisition', 'monetization'],
    },
  },
  {
    roleKey: 'qa-engineer',
    roleName: 'QA & Test Automation Engineer',
    synonyms: [
      'qa engineer', 'quality assurance engineer', 'sdet', 'test automation engineer', 'software test engineer'
    ],
    specializations: {
      automation: ['cypress', 'playwright', 'selenium', 'automation'],
      performance: ['jmeter', 'load testing', 'locust', 'performance'],
    },
  },
  {
    roleKey: 'security-engineer',
    roleName: 'Security Engineer',
    synonyms: [
      'security engineer', 'cybersecurity engineer', 'information security engineer',
      'devsecops engineer', 'appsec engineer', 'cloud security engineer'
    ],
    specializations: {
      appsec: ['appsec', 'penetration', 'owasp', 'vulnerability'],
      compliance: ['soc2', 'hipaa', 'iso27001', 'governance'],
    },
  },
  {
    roleKey: 'sales-manager',
    roleName: 'Sales & Account Executive',
    synonyms: [
      'sales manager', 'account executive', 'regional sales manager', 'business development manager', 'enterprise sales director'
    ],
    specializations: {
      enterprise: ['enterprise', 'strategic accounts', 'b2b'],
      smb: ['smb', 'inside sales', 'velocity'],
    },
  },
  {
    roleKey: 'ui-ux-designer',
    roleName: 'UI/UX & Product Designer',
    synonyms: [
      'ui/ux designer', 'ui designer', 'ux designer', 'product designer', 'ux researcher',
      'user experience designer', 'interaction designer', 'visual designer', 'web designer'
    ],
    specializations: {
      product_design: ['product design', 'design system', 'figma', 'design systems'],
      research: ['user research', 'usability', 'interviews', 'user testing'],
    },
  },
  {
    roleKey: 'financial-analyst',
    roleName: 'Financial Analyst',
    synonyms: [
      'financial analyst', 'finance analyst', 'fp&a analyst', 'corporate finance analyst',
      'investment analyst', 'financial modeling', 'finance specialist'
    ],
    specializations: {
      fpa: ['fp&a', 'forecasting', 'budgeting', 'variance'],
      investment: ['valuation', 'dcf', 'portfolio', 'equity', 'm&a'],
    },
  },
  {
    roleKey: 'digital-marketing',
    roleName: 'Digital Marketing Specialist',
    synonyms: [
      'digital marketing', 'digital marketer', 'digital marketing specialist', 'seo specialist',
      'growth marketer', 'performance marketer', 'content marketer', 'marketing manager'
    ],
    specializations: {
      growth: ['paid ads', 'sem', 'ppc', 'performance marketing', 'paid social'],
      seo_content: ['seo', 'organic search', 'content strategy', 'copywriting'],
    },
  },
  {
    roleKey: 'hr-people-ops',
    roleName: 'HR & People Operations Specialist',
    synonyms: [
      'hr specialist', 'human resources', 'people operations', 'talent acquisition',
      'recruiter', 'technical recruiter', 'hr manager', 'hr generalist', 'people partner'
    ],
    specializations: {
      recruiting: ['recruiting', 'talent acquisition', 'sourcing', 'ats'],
      people_ops: ['employee relations', 'onboarding', 'hris', 'culture', 'retention'],
    },
  },
  {
    roleKey: 'project-manager',
    roleName: 'Project Manager & Scrum Master',
    synonyms: [
      'project manager', 'scrum master', 'agile coach', 'program manager', 'delivery manager',
      'project coordinator', 'project lead'
    ],
    specializations: {
      agile_scrum: ['scrum', 'sprint', 'kanban', 'jira', 'agile'],
      program_management: ['program manager', 'pmo', 'governance', 'stakeholder', 'cross-functional'],
    },
  },
  {
    roleKey: 'supply-chain-ops',
    roleName: 'Supply Chain & Operations Manager',
    synonyms: [
      'supply chain', 'operations manager', 'logistics manager', 'procurement specialist',
      'inventory analyst', 'supply chain manager', 'logistics coordinator'
    ],
    specializations: {
      logistics: ['logistics', 'freight', 'warehouse', 'distribution', 'inventory'],
      procurement: ['procurement', 'vendor management', 'sourcing', 'purchasing'],
    },
  },
  {
    roleKey: 'clinical-nurse',
    roleName: 'Registered Nurse & Clinical Specialist',
    synonyms: [
      'registered nurse', 'staff nurse', 'rn', 'nurse practitioner', 'clinical nurse', 'charge nurse'
    ],
    specializations: {
      icu: ['icu', 'intensive care', 'critical care'],
      er: ['emergency', 'ed', 'triage'],
      med_surg: ['med-surg', 'medical surgical'],
    },
  },
]

/**
 * Extracts estimated total years of experience from a canonical resume or raw text.
 * @param {Object} canonicalResume
 * @param {string} resumeText
 * @returns {number|null}
 */
export function extractResumeYears(canonicalResume = null, resumeText = '') {
  // 1. Check candidateSnapshot, candidate, or root totalExperienceYears in canonicalResume
  const directYears =
    canonicalResume?.totalExperienceYears ??
    canonicalResume?.candidate?.totalExperienceYears ??
    canonicalResume?.years_of_experience ??
    canonicalResume?.candidate?.experienceYears ??
    canonicalResume?.candidate?.experienceSummary?.totalYears
  if (directYears != null && !isNaN(directYears) && Number(directYears) > 0) {
    return Number(directYears)
  }

  // 2. Scan text for explicit statements: "6 years of experience", "5+ years", etc.
  const text = (
    (canonicalResume?.summary?.text || '') + ' ' + (resumeText || '')
  ).toLowerCase()

  const expMatches = [
    /(\d+)\+?\s*(?:years|yrs)(?:\s*of)?\s*(?:experience|exp)/i,
    /experience\s*(?:of)?\s*(\d+)\+?\s*(?:years|yrs)/i,
  ]

  for (const regex of expMatches) {
    const match = text.match(regex)
    if (match && match[1]) {
      const y = parseInt(match[1], 10)
      if (y > 0 && y < 45) return y
    }
  }

  // 3. Count experience blocks or estimate from date ranges
  if (canonicalResume?.experience && Array.isArray(canonicalResume.experience)) {
    const blockCount = canonicalResume.experience.length
    if (blockCount >= 4) return 7
    if (blockCount >= 2) return 4
    if (blockCount === 1) return 2
  }

  return null
}

/**
 * Extracts experience requirement from target JD text or title.
 * @param {string} jdText
 * @returns {{ minYears: number|null, rawRequirement: string }}
 */
export function extractJdExperienceRequirement(jdText = '') {
  if (!jdText || typeof jdText !== 'string') {
    return { minYears: null, rawRequirement: 'Not specified' }
  }

  const text = jdText.toLowerCase()

  // Match e.g. "5+ years", "3-5 years", "minimum 4 years"
  const patterns = [
    /(?:minimum|at least)?\s*(\d+)\+?\s*(?:to\s*(\d+))?\s*(?:years|yrs)(?:\s*of)?\s*(?:experience|exp)?/i,
    /(\d+)\s*-\s*(\d+)\s*(?:years|yrs)/i,
    /(\d+)\+?\s*years/i,
  ]

  for (const pat of patterns) {
    const m = text.match(pat)
    if (m) {
      const minYears = parseInt(m[1], 10)
      if (minYears >= 0 && minYears < 40) {
        return {
          minYears,
          rawRequirement: m[0].trim(),
        }
      }
    }
  }

  // Seniority cues
  if (/(?:senior|lead|principal|staff|architect)/i.test(text)) {
    return { minYears: 5, rawRequirement: 'Senior (5+ years inferred)' }
  }
  if (/(?:junior|entry|associate|intern|graduate)/i.test(text)) {
    return { minYears: 1, rawRequirement: 'Entry/Junior (0-2 years inferred)' }
  }

  return { minYears: null, rawRequirement: 'Not specified' }
}

export const BUCKET_EXPERIENCE_RANGES = ['0-2', '3-5', '6-8', '8+']

/**
 * Maps experience years to canonical bucket ('0-2', '3-5', '6-8', '8+').
 * @param {number} years
 * @returns {'0-2'|'3-5'|'6-8'|'8+'}
 */
export function mapYearsToBucket(years) {
  if (years == null) return '3-5' // safe mid-level default
  if (typeof years === 'string') {
    const s = years.trim()
    if (/0[\s–—-]2/i.test(s) || s === '0-2') return '0-2'
    if (/3[\s–—-]5/i.test(s) || s === '3-5') return '3-5'
    if (/(?:5|6)[\s–—-]8/i.test(s) || s === '6-8' || s === '5-8') return '6-8'
    if (/8\+/i.test(s) || /8\s*plus/i.test(s) || s === '8+') return '8+'
    const m = s.match(/\d+/)
    if (m) years = parseInt(m[0], 10)
    else return '3-5'
  }
  if (isNaN(years)) return '3-5'
  if (years <= 2) return '0-2'
  if (years <= 5) return '3-5'
  if (years <= 8) return '6-8'
  return '8+'
}

/**
 * Word-boundary matcher that handles symbols like c++, c#, node.js safely
 * without false-matching substrings (e.g. 'ui' inside 'build'/'suite', 'api' inside 'capital').
 */
export function hasWordToken(query = '', term = '') {
  const q = String(query || '').toLowerCase()
  const t = String(term || '').toLowerCase().trim()
  if (!q || !t) return false
  const escaped = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:[^a-z0-9]|$)`, 'i').test(q)
}

const INDUSTRY_SIGNAL_CLUSTERS = [
  { slug: 'healthcare', terms: ['healthcare', 'medicaid', 'medicare', 'hipaa', 'clinical', 'ehr', 'fhir', 'hl7', 'payer'] },
  { slug: 'fintech', terms: ['fintech', 'banking', 'kyc', 'aml', 'payments', 'credit risk', 'capital markets'] },
  { slug: 'e-commerce', terms: ['e-commerce', 'ecommerce', 'retail', 'shopify', 'magento', 'merchandising'] },
  { slug: 'supply-chain', terms: ['supply chain', 'logistics', 'inventory', 'warehouse', 'procurement', 'erp', 'sku'] },
]

function detectIndustryFallback(query = '') {
  let bestSlug = 'general'
  let bestHits = 0
  for (const { slug, terms } of INDUSTRY_SIGNAL_CLUSTERS) {
    const hits = terms.filter((t) => hasWordToken(query, t)).length
    if (hits > bestHits) {
      bestHits = hits
      bestSlug = slug
    }
  }
  return bestHits > 0 ? bestSlug : 'general'
}

/**
 * Normalizes a raw role title / target text into a controlled role taxonomy.
 * @param {string} rawRole
 * @param {string} contextText
 * @returns {{ roleKey: string, roleName: string, specialization: string, confidence: number, method: string }}
 */
export function normalizeRoleTaxonomy(rawRole = '', contextText = '') {
  // Strip parenthetical/bracket noise and seniority terms from role title
  const cleanRole = (rawRole || '')
    .replace(/\s*\([^)]*\)/g, ' ')
    .replace(/\s*\[[^\]]*\]/g, ' ')
    .replace(/\b(senior|sr\.?|junior|jr\.?|lead|principal|staff|associate|intern|director|head\s+of)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  const query = `${cleanRole} ${contextText}`.toLowerCase().trim()

  for (const roleDef of CONTROLLED_ROLES) {
    // Check synonyms using word-boundary token matching
    const matchedSynonym = roleDef.synonyms.find((syn) => hasWordToken(query, syn))
    if (matchedSynonym) {
      // Score all matching specializations by keyword hit count
      let specialization = 'general'
      let bestHits = 0
      for (const [specKey, specKeywords] of Object.entries(roleDef.specializations || {})) {
        const hits = specKeywords.filter((k) => hasWordToken(query, k)).length
        if (hits > bestHits) {
          bestHits = hits
          specialization = specKey
        }
      }

      if (specialization === 'general') {
        specialization = detectIndustryFallback(query)
      }

      return {
        roleKey: roleDef.roleKey,
        roleName: roleDef.roleName,
        specialization,
        confidence: 0.92,
        method: 'controlled_taxonomy_match',
      }
    }
  }

  // Fallback: slugify clean title without forcing an unrelated role
  const clean = cleanRole.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'general-professional'
  const formattedName = cleanRole.trim() || rawRole.trim() || 'General Professional'
  const fallbackSpec = detectIndustryFallback(query)

  return {
    roleKey: clean,
    roleName: formattedName,
    specialization: fallbackSpec,
    confidence: 0.65,
    method: 'slugified_fallback',
  }
}

export const DOMAIN_SLUG_LABELS = {
  healthcare: 'Healthcare',
  fintech: 'FinTech',
  'supply-chain': 'Supply Chain',
  'ai-genai': 'GenAI',
  general: 'general',
}

export function formatSpecializationLabel(slug = 'general') {
  const key = String(slug || 'general').toLowerCase().trim()
  return DOMAIN_SLUG_LABELS[key] || (key && key !== 'general' ? key.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : 'general')
}

export function parseBucketKey(bucketKey = '') {
  const parts = String(bucketKey || '').split('::').filter(Boolean)
  if (parts.length >= 3) {
    return { roleKey: parts[0], domainSlug: parts[1], experienceBucket: parts[2] }
  }
  return { roleKey: parts[0] || '', domainSlug: 'general', experienceBucket: parts[1] || '3-5' }
}

const SPECIALIZATION_CLUSTERS = [
  { slug: 'healthcare', terms: ['hipaa', 'hl7', 'fhir', 'epic', 'ehr', 'claims', 'medicare', 'medicaid', 'icd-10', 'clinical', 'prior authorization', 'healthcare'] },
  { slug: 'fintech', terms: ['gaap', 'sox', 'kyc', 'aml', 'ach', 'underwriting', 'credit risk', 'ledger', 'payment gateway', 'fintech'] },
  { slug: 'ecommerce_growth', terms: ['shopify', 'roas', 'cac', 'ltv', 'checkout', 'funnel', 'amplitude', 'mixpanel', 'retention', 'e-commerce'] },
  { slug: 'supply_chain', terms: ['wms', 's&op', 'sap', 'erp', 'procurement', 'inventory', 'logistics', 'mrp', 'supply chain'] },
  { slug: 'llm_rag', terms: ['llm', 'llms', 'rag', 'faiss', 'langchain', 'langgraph', 'generative ai', 'genai', 'prompt engineering', 'vector database'] },
  { slug: 'mlops', terms: ['mlops', 'mlflow', 'kubeflow', 'sagemaker', 'feature store', 'model serving', 'model monitoring'] },
  { slug: 'bi', terms: ['power bi', 'tableau', 'looker', 'dax', 'power query', 'ssrs', 'business intelligence', 'data visualization'] },
  { slug: 'backend', terms: ['postgresql', 'postgres', 'kafka', 'microservices', 'grpc', 'fastapi', 'express', 'spring boot', 'redis', 'distributed systems', 'rest api', 'backend'] },
  { slug: 'frontend', terms: ['react', 'next.js', 'vue', 'angular', 'typescript', 'tailwind', 'css', 'webpack', 'frontend', 'ui/ux'] },
  { slug: 'cloud', terms: ['aws', 'azure', 'gcp', 'kubernetes', 'terraform', 'docker', 'ci/cd', 'cloudformation'] },
  { slug: 'automation', terms: ['selenium', 'cypress', 'playwright', 'power automate', 'rpa', 'uipath', 'test automation'] },
]

/**
 * Infers specialization deterministically from canonicalResume, resumeText, and targetJobDescription
 * using weighted word-boundary clusters (requires >= 2 hits, or 1 explicit hit + matching role/company context).
 */
export function inferSpecializationFromResume(canonicalResume = null, resumeText = '', targetJobDescription = '') {
  const exps = canonicalResume?.experiences || canonicalResume?.experience || []
  const roleCompanyText = [
    canonicalResume?.candidate?.targetRole || canonicalResume?.target_role || '',
    ...exps.map((e) => `${e?.title || e?.role || ''} ${e?.company || e?.employer || ''}`),
  ].filter(Boolean).join(' ')

  const expBulletsText = exps
    .flatMap((e) => (Array.isArray(e?.bullets) ? e.bullets.map((b) => (typeof b === 'string' ? b : b?.text || '')) : []))
    .join(' ')
  const projText = (canonicalResume?.projects || [])
    .map((p) => [p?.title || p?.name, p?.techStack, ...(Array.isArray(p?.bullets) ? p.bullets.map((b) => (typeof b === 'string' ? b : b?.text || '')) : [])].join(' '))
    .join(' ')
  const skillsText = Array.isArray(canonicalResume?.skills)
    ? canonicalResume.skills.map((s) => (typeof s === 'string' ? s : s?.name || '')).join(' ')
    : (canonicalResume?.skills && typeof canonicalResume.skills === 'object' ? Object.values(canonicalResume.skills).flat().join(' ') : '')
  const summaryText = canonicalResume?.summary?.text || (typeof canonicalResume?.summary === 'string' ? canonicalResume.summary : '')

  const corpus = [roleCompanyText, summaryText, skillsText, expBulletsText, projText, resumeText, targetJobDescription]
    .filter(Boolean)
    .join(' ')

  if (!corpus.trim()) return { specialization: 'general', hits: 0, matchedTerms: [] }

  let bestSlug = 'general'
  let bestScore = 0
  let bestMatches = []

  for (const { slug, terms } of SPECIALIZATION_CLUSTERS) {
    const matched = terms.filter((t) => hasWordToken(corpus, t))
    const contextMatched = terms.some((t) => hasWordToken(roleCompanyText, t))
    const qualifies = matched.length >= 2 || (matched.length === 1 && contextMatched)
    if (qualifies) {
      const score = matched.length + (contextMatched ? 0.5 : 0)
      if (score > bestScore) {
        bestScore = score
        bestSlug = slug
        bestMatches = matched
      }
    }
  }

  return { specialization: bestSlug, hits: bestMatches.length, matchedTerms: bestMatches }
}

/**
 * Detects a clean domain specialization slug from the candidate's canonical resume & role.
 * Returns 'healthcare', 'fintech', 'supply-chain', 'ai-genai', or 'general'.
 */
export function detectCandidateDomainSlug(canonicalResume = null, targetRole = '', resumeText = '') {
  const expText = (canonicalResume?.experiences || canonicalResume?.experience || [])
    .map((e) => [e?.company, e?.role || e?.title, ...(Array.isArray(e?.bullets) ? e.bullets.map((b) => (typeof b === 'string' ? b : b?.text || '')) : [])].join(' '))
    .join(' ')
  const projText = (canonicalResume?.projects || [])
    .map((p) => [p?.title || p?.name, p?.techStack, ...(Array.isArray(p?.bullets) ? p.bullets.map((b) => (typeof b === 'string' ? b : b?.text || '')) : [])].join(' '))
    .join(' ')
  const skillsText = Array.isArray(canonicalResume?.skills)
    ? canonicalResume.skills.map((s) => (typeof s === 'string' ? s : s?.name || '')).join(' ')
    : (canonicalResume?.skills && typeof canonicalResume.skills === 'object' ? Object.values(canonicalResume.skills).flat().join(' ') : '')
  const corpus = [
    targetRole,
    canonicalResume?.summary?.text || (typeof canonicalResume?.summary === 'string' ? canonicalResume.summary : ''),
    expText,
    projText,
    skillsText,
    resumeText,
  ].filter(Boolean).join(' ')

  if (!corpus.trim()) return 'general'

  const rules = [
    { slug: 'healthcare', re: /\b(?:medicaid|medicare|hipaa|edi\s*83[57]|fhir|hl7|icd-?10|payer|claims\s+adjudication|ehr|emr|healthcare)\b/gi },
    { slug: 'fintech', re: /\b(?:fintech|banking|kyc|aml|pci-?dss|payment\s+gateway|swift|ach|credit\s+risk|capital\s+markets)\b/gi },
    { slug: 'supply-chain', re: /\b(?:supply\s+chain|erp|sku|logistics|warehouse|wms|tms|inventory|procurement|freight|sap\s+mm)\b/gi },
    { slug: 'ai-genai', re: /\b(?:llm|llms|rag|faiss|genai|generative\s+ai|langchain|langgraph|vector\s+database|prompt\s+engineering|fine-?tuning)\b/gi },
  ]

  let bestSlug = 'general'
  let bestScore = 0
  for (const { slug, re } of rules) {
    const matches = corpus.match(re) || []
    if (matches.length >= 2 && matches.length > bestScore) {
      bestScore = matches.length
      bestSlug = slug
    }
  }
  return bestSlug
}

/**
 * Master Market Bucket Resolver
 *
 * @param {Object} params
 * @param {string} [params.targetRole]
 * @param {string} [params.targetJobDescription]
 * @param {Object} [params.canonicalResume]
 * @param {string} [params.resumeText]
 * @returns {Object} Canonical Bucket Definition
 */
export function resolveMarketBucket({
  targetRole = '',
  targetJobDescription = '',
  canonicalResume = null,
  resumeText = '',
  experienceYears = null,
  experienceLevel = null,
  userAnswerYoe = null,
  totalExperienceYears = null,
  specialization: explicitSpec = '',
  llmInferredSpecialization = '',
}) {
  const explicitResumeYears =
    (totalExperienceYears != null && !isNaN(totalExperienceYears) && Number(totalExperienceYears) > 0)
      ? Number(totalExperienceYears)
      : extractResumeYears(canonicalResume, resumeText)

  const rawUserAnswer = userAnswerYoe ?? experienceYears ?? experienceLevel ?? ''
  const jdReq = extractJdExperienceRequirement(targetJobDescription)

  // Prioritize Resume Experience (totalExperienceYears) over userAnswerYoe:
  // Compute bucket from totalExperienceYears FIRST whenever totalExperienceYears > 0 (e.g. 3.3 -> 3-5),
  // and only fall back to userAnswerYoe if resume YOE is missing/0.
  let resolvedYears
  if (explicitResumeYears != null && explicitResumeYears > 0) {
    resolvedYears = explicitResumeYears
  } else if (rawUserAnswer) {
    resolvedYears = typeof rawUserAnswer === 'number' ? rawUserAnswer : mapYearsToBucket(rawUserAnswer)
  } else if (jdReq.minYears != null) {
    resolvedYears = jdReq.minYears
  } else {
    resolvedYears = 4 // mid-level fallback
  }

  let experienceBucket = typeof resolvedYears === 'string' && BUCKET_EXPERIENCE_RANGES.includes(resolvedYears)
    ? resolvedYears
    : mapYearsToBucket(resolvedYears)
  if (experienceBucket === '5-8') experienceBucket = '6-8'

  // Determine effective role text
  const primaryRoleSource =
    targetRole ||
    canonicalResume?.candidate?.targetRole ||
    (targetJobDescription ? targetJobDescription.slice(0, 120) : '')

  const roleMeta = normalizeRoleTaxonomy(primaryRoleSource, targetJobDescription)
  const roleSlug = roleMeta.roleKey
  const domainSlug = detectCandidateDomainSlug(canonicalResume, primaryRoleSource, resumeText)
  const baseBucketKey = `${roleSlug}::${experienceBucket}`
  const bucketKey = domainSlug !== 'general'
    ? `${roleSlug}::${domainSlug}::${experienceBucket}`
    : baseBucketKey

  const cleanExplicitSpec = String(explicitSpec || '').trim()
  const inferredResumeSpec = inferSpecializationFromResume(canonicalResume, resumeText, targetJobDescription)
  let resolvedSpecialization = 'general'
  let specializationSource = 'general'
  if (cleanExplicitSpec && cleanExplicitSpec.toLowerCase() !== 'general') {
    resolvedSpecialization = cleanExplicitSpec
    specializationSource = 'user_input'
  } else if (inferredResumeSpec.specialization && inferredResumeSpec.specialization !== 'general') {
    resolvedSpecialization = formatSpecializationLabel(inferredResumeSpec.specialization)
    specializationSource = 'resume_signals'
  } else if (domainSlug !== 'general') {
    resolvedSpecialization = formatSpecializationLabel(domainSlug)
    specializationSource = 'resume_signals'
  } else if (roleMeta.specialization && roleMeta.specialization !== 'general') {
    resolvedSpecialization = roleMeta.specialization
    specializationSource = 'resume_signals'
  } else if (llmInferredSpecialization && String(llmInferredSpecialization).toLowerCase() !== 'general') {
    resolvedSpecialization = String(llmInferredSpecialization).trim()
    specializationSource = 'llm_inferred'
  }

  const totalExpForLog = (explicitResumeYears != null && explicitResumeYears > 0) ? explicitResumeYears : 0
  console.log(`[YOE_BUCKET] Resolved "${bucketKey}" (domain=${domainSlug}) from totalExperienceYears=${totalExpForLog} (userAnswerYoe="${rawUserAnswer}").`)

  let confidence = roleMeta.confidence
  if (resolvedYears != null && jdReq.minYears != null) {
    confidence = Math.min(0.98, confidence + 0.05)
  } else if (resolvedYears == null && jdReq.minYears == null) {
    confidence = Math.max(0.5, confidence - 0.15)
  }

  return {
    bucketKey,
    baseBucketKey,
    fallbackBucketKey: baseBucketKey,
    domainSlug,
    roleKey: roleSlug,
    roleName: roleMeta.roleName,
    specialization: resolvedSpecialization,
    specializationSource,
    experienceBucket,
    candidateExperienceYears: resolvedYears,
    jdExperienceRequirement: jdReq.rawRequirement,
    confidence: Number(confidence.toFixed(2)),
    method: roleMeta.method,
  }
}

export default {
  resolveMarketBucket,
  normalizeRoleTaxonomy,
  inferSpecializationFromResume,
  detectCandidateDomainSlug,
  formatSpecializationLabel,
  parseBucketKey,
  extractResumeYears,
  extractJdExperienceRequirement,
  mapYearsToBucket,
  CONTROLLED_ROLES,
}
