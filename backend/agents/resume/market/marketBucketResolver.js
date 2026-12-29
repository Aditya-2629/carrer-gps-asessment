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
// Round62: ['10']/true Number()/isNaN se asal senior YOE/bucket fake
const n62=(v)=>typeof v==='number'&&Number.isFinite(v)?v:(typeof v==='string'&&/^\d+(?:\.\d+)?$/.test(v.trim())?Number(v.trim()):null)
// Round69: array/object String() coercion se asal fake/crash nahi
const s69=(v)=>typeof v==='string'?v:(typeof v==='number'&&Number.isFinite(v)?String(v):'')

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
 * Experience years — Aditya fix 27 Dec 2026 IST:
 * 1. Real years from resume job DATES (overlap merged, intern excluded).
 * 2. Only if dates are not found, a parser-total / regex / block estimate,
 *    and that estimate stays LABELLED (source + isEstimate).
 */
const MONTH_INDEX = { jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,sept:8,oct:9,nov:10,dec:11,
  january:0,february:1,march:2,april:3,june:5,july:6,august:7,september:8,october:9,november:10,december:11 }

/** "July 2024" | "Jul 2024" | "07/2024" | "2024-07" | "2024" | "Present" -> month index (year*12+month) */
export function parseResumeMonth(value, { isEnd = false, now = new Date() } = {}) {
  const raw = s69(value).trim()
  if (!raw) return null
  if (/^(present|current|now|till date|to date|ongoing)$/i.test(raw)) {
    return now.getFullYear() * 12 + now.getMonth()
  }
  let m = raw.match(/^([a-z]+)\.?\s+(\d{4})$/i)
  if (m && MONTH_INDEX[m[1].toLowerCase()] != null) return Number(m[2]) * 12 + MONTH_INDEX[m[1].toLowerCase()]
  m = raw.match(/^(\d{1,2})\s*[\/-]\s*(\d{4})$/)
  if (m && Number(m[1]) >= 1 && Number(m[1]) <= 12) return Number(m[2]) * 12 + (Number(m[1]) - 1)
  m = raw.match(/^(\d{4})\s*-\s*(\d{1,2})$/)
  if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12) return Number(m[1]) * 12 + (Number(m[2]) - 1)
  m = raw.match(/^(\d{4})$/)
  if (m) return Number(m[1]) * 12 + (isEnd ? 11 : 0)
  return null
}

function experienceIntervals(canonicalResume, now) {
  const list = canonicalResume?.experiences || canonicalResume?.experience || []
  if (!Array.isArray(list)) return []
  const nowMonth = now.getFullYear() * 12 + now.getMonth()
  const intervals = []
  for (const e of list) {
    const title = s69(e?.role || e?.title)
    if (/\b(intern|internship|trainee|apprentice)\b/i.test(title)) continue
    let startRaw = e?.startDate || e?.start_date || e?.from || ''
    let endRaw = e?.endDate || e?.end_date || e?.to || (e?.isCurrent ? 'Present' : '')
    if (!startRaw && (e?.dates || e?.duration)) {
      const parts = s69(e.dates || e.duration).split(/\s+(?:to|–|—|-)\s+/i).map((x) => x.trim()).filter(Boolean)
      if (parts.length >= 2) { startRaw = parts[0]; endRaw = parts[parts.length - 1] }
    }
    const start = parseResumeMonth(startRaw, { now })
    let end = parseResumeMonth(endRaw, { isEnd: true, now })
    if (start == null || end == null) continue
    if (end > nowMonth) end = nowMonth
    if (start > nowMonth || end < start) continue
    intervals.push([start, end])
  }
  return intervals
}

/** Real years from dates; overlap is not counted twice. */
export function computeExperienceYearsFromDates(canonicalResume = null, { now = new Date() } = {}) {
  const intervals = experienceIntervals(canonicalResume, now).sort((a, b) => a[0] - b[0])
  if (!intervals.length) return null
  let months = 0
  let [curStart, curEnd] = intervals[0]
  for (const [start, end] of intervals.slice(1)) {
    if (start <= curEnd + 1) { curEnd = Math.max(curEnd, end) } else { months += curEnd - curStart + 1; curStart = start; curEnd = end }
  }
  months += curEnd - curStart + 1
  if (months <= 0) return null
  return { years: Math.round((months / 12) * 10) / 10, months, intervalsUsed: intervals.length,
    source: 'resume_dates', isEstimate: false, label: 'counted from resume job dates' }
}

/**
 * @returns {{years:number, source:string, isEstimate:boolean, label:string}|null}
 * Dates first; an estimate only when dates are not found, labelled.
 */
export function extractResumeYearsDetailed(canonicalResume = null, resumeText = '', { now = new Date() } = {}) {
  const fromDates = computeExperienceYearsFromDates(canonicalResume, { now })
  if (fromDates) return fromDates

  const directYears =
    canonicalResume?.totalExperienceYears ??
    canonicalResume?.candidate?.totalExperienceYears ??
    canonicalResume?.years_of_experience ??
    canonicalResume?.candidate?.experienceYears ??
    canonicalResume?.candidate?.experienceSummary?.totalYears
  if (n62(directYears) != null && n62(directYears) > 0) {
    return { years: n62(directYears), source: 'parser_total', isEstimate: true,
      label: 'estimate: parser totalExperienceYears (dates not found)' }
  }

  const text = ((typeof canonicalResume?.summary === 'string' ? canonicalResume.summary : (typeof canonicalResume?.summary?.text==='string'?canonicalResume.summary.text:'')) + ' ' + (typeof resumeText==='string'?resumeText:'')).toLowerCase()
  const expMatches = [
    /(\d+)\+?\s*(?:years|yrs)(?:\s*of)?\s*(?:experience|exp)/i,
    /experience\s*(?:of)?\s*(\d+)\+?\s*(?:years|yrs)/i,
  ]
  for (const regex of expMatches) {
    const match = text.match(regex)
    if (match && match[1]) {
      const y = parseInt(match[1], 10)
      if (y > 0 && y < 45) return { years: y, source: 'regex_claim', isEstimate: true,
        label: 'estimate: "X years experience" written in the resume (dates not found)' }
    }
  }

  const list = canonicalResume?.experiences || canonicalResume?.experience
  if (Array.isArray(list) && list.length) {
    const blockCount = list.length
    const years = blockCount >= 4 ? 7 : blockCount >= 2 ? 4 : 2
    return { years, source: 'block_count_estimate', isEstimate: true,
      label: `estimate: counted ${blockCount} job blocks (dates not found)` }
  }
  return null
}

/** Back-compat: years only. For the source, use extractResumeYearsDetailed. */
export function extractResumeYears(canonicalResume = null, resumeText = '') {
  return extractResumeYearsDetailed(canonicalResume, resumeText)?.years ?? null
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
  if (typeof years !== 'number' || !Number.isFinite(years)) return '3-5'
  if (years < 3) return '0-2'
  if (years < 6) return '3-5'
  if (years < 9) return '6-8'
  return '8+'
}

/**
 * Word-boundary matcher that handles symbols like c++, c#, node.js safely
 * without false-matching substrings (e.g. 'ui' inside 'build'/'suite', 'api' inside 'capital').
 */
export function hasWordToken(query = '', term = '') {
  const q = s69(query).toLowerCase()
  const t = s69(term).toLowerCase().trim()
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
  const cleanRole = s69(rawRole)
    .replace(/\s*\([^)]*\)/g, ' ')
    .replace(/\s*\[[^\]]*\]/g, ' ')
    .replace(/\b(senior|sr\.?|junior|jr\.?|lead|principal|staff|associate|intern|director|head\s+of)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  const query = `${cleanRole} ${s69(contextText)}`.toLowerCase().trim()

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
  const formattedName = cleanRole.trim() || s69(rawRole).trim() || 'General Professional'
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
  const key = s69(slug || 'general').toLowerCase().trim()
  return DOMAIN_SLUG_LABELS[key] || (key && key !== 'general' ? key.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : 'general')
}

export const DOMAIN_SLUGS = ['healthcare', 'fintech', 'supply-chain', 'ai-genai', 'e-commerce']

/**
 * Bucket key: role::band | role::domain::band | role::specialization::band
 * (the special backend key is backend-engineer::band.)
 * For back-compat, domainSlug stays the middle segment so old
 * consumers can build a label for the scrape query; the real domain is in
 * domainOnlySlug, and the specialization in specializationSlug.
 */
export function parseBucketKey(bucketKey = '') {
  const parts = s69(bucketKey).split('::').filter(Boolean)
  if (parts.length >= 3) {
    const middleSlug = parts[1]
    const isDomain = DOMAIN_SLUGS.includes(middleSlug)
    return {
      roleKey: parts[0],
      middleSlug,
      domainSlug: middleSlug,
      domainOnlySlug: isDomain ? middleSlug : 'general',
      specializationSlug: isDomain ? null : middleSlug,
      experienceBucket: parts[2],
    }
  }
  return { roleKey: parts[0] || '', middleSlug: 'general', domainSlug: 'general',
    domainOnlySlug: 'general', specializationSlug: null, experienceBucket: parts[1] || '3-5' }
}

/** Controlled specialization list — only these can go into a bucket key. */
export function slugifySpecialization(value = '') {
  const slug = s69(value).toLowerCase().trim()
    .replace(/full[\s_-]?stack/g, 'full-stack')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return slug
}

export const CONTROLLED_SPECIALIZATIONS = Object.fromEntries(
  CONTROLLED_ROLES.map((r) => [r.roleKey,
    Object.entries(r.specializations || {}).map(([key, keywords]) => ({
      slug: slugifySpecialization(key), keywords,
    }))])
)

const SPEC_TITLE_ALIASES = {
  backend: ['backend', 'back-end', 'back end'],
  frontend: ['frontend', 'front-end', 'front end'],
  'full-stack': ['full stack', 'fullstack', 'full-stack'],
  mobile: ['mobile', 'android', 'ios'],
  systems: ['systems engineer', 'embedded'],
}

function paidExperienceCorpus(canonicalResume) {
  const list = canonicalResume?.experiences || canonicalResume?.experience || []
  if (!Array.isArray(list)) return { titles: '', corpus: '' }
  const titles = list.map((e) => s69(e?.role || e?.title)).join(' ')
  const corpus = list.map((e) => [s69(e?.role || e?.title),
    ...(Array.isArray(e?.bullets) ? e.bullets.map((b) => (typeof b === 'string' ? b : b?.text || '')) : [])].join(' ')).join(' ')
  return { titles, corpus }
}

/**
 * Specialization only on proof (Aditya fix 27 Dec 2026 IST):
 * - the user said it themselves, or
 * - LLM inferred + an evidence phrase that is really in paid experience, or
 * - the specialization name in the target/experience title, or
 * - at least 2 distinct keywords in paid experience and no tie.
 * No proof = null. A skills list/project alone is not proof.
 */
export function detectControlledSpecialization({
  roleKey = '', targetRole = '', canonicalResume = null,
  explicitSpec = '', inferredSpec = '', specializationEvidence = null,
} = {}) {
  const candidates = CONTROLLED_SPECIALIZATIONS[roleKey] || []
  if (!candidates.length) return null
  const bySlug = new Map(candidates.map((c) => [c.slug, c]))
  const { titles, corpus } = paidExperienceCorpus(canonicalResume)
  const corpusLower = corpus.toLowerCase()

  const explicitSlug = slugifySpecialization(explicitSpec)
  if (explicitSlug && explicitSlug !== 'general' && bySlug.has(explicitSlug)) {
    return { slug: explicitSlug, source: 'user_input', evidenceHits: 0 }
  }

  const inferredSlug = slugifySpecialization(inferredSpec || canonicalResume?.inferredSpecialization || '')
  const evidence = (specializationEvidence || canonicalResume?.specializationEvidence || [])
    .filter((e) => typeof e === 'string' && e.trim().length >= 4)
  if (inferredSlug && bySlug.has(inferredSlug) && evidence.length
      && evidence.some((e) => corpusLower.includes(e.trim().toLowerCase()))) {
    return { slug: inferredSlug, source: 'llm_inferred_grounded', evidenceHits: evidence.length }
  }

  // 28 Dec fix 3: the explicit target title is checked FIRST and alone.
  // Before this, target+experience titles were pooled and candidate order
  // decided, so a past "Backend" job title could beat an explicit
  // "Senior Full Stack" target. Experience titles are only the tiebreak
  // when the target title names no specialization.
  const targetTitleText = s69(targetRole).toLowerCase()
  for (const c of candidates) {
    const aliases = SPEC_TITLE_ALIASES[c.slug] || [c.slug.replace(/-/g, ' ')]
    if (aliases.some((a) => hasWordToken(targetTitleText, a))) {
      return { slug: c.slug, source: 'target_title_evidence', evidenceHits: 1 }
    }
  }
  const titleText = titles.toLowerCase()
  for (const c of candidates) {
    const aliases = SPEC_TITLE_ALIASES[c.slug] || [c.slug.replace(/-/g, ' ')]
    if (aliases.some((a) => hasWordToken(titleText, a))) {
      return { slug: c.slug, source: 'title_evidence', evidenceHits: 1 }
    }
  }

  const scored = candidates
    .map((c) => ({ slug: c.slug, hits: c.keywords.filter((k) => hasWordToken(corpus, k)).length }))
    .filter((c) => c.hits >= 2)
    .sort((a, b) => b.hits - a.hits)
  if (scored.length && (scored.length === 1 || scored[0].hits > scored[1].hits)) {
    return { slug: scored[0].slug, source: 'paid_experience_keywords', evidenceHits: scored[0].hits }
  }
  return null
}

/**
 * Detects a clean domain specialization slug from the candidate's canonical resume & role.
 * Returns 'healthcare', 'fintech', 'supply-chain', 'ai-genai', or 'general'.
 */
export function detectCandidateDomainSlug(canonicalResume = null, targetRole = '', resumeText = '') {
  const expText = (canonicalResume?.experiences || canonicalResume?.experience || [])
    .map((e) => [s69(e?.company), s69(e?.role || e?.title), ...(Array.isArray(e?.bullets) ? e.bullets.map((b) => (typeof b === 'string' ? b : b?.text || '')) : [])].join(' '))
    .join(' ')
  const projText = (canonicalResume?.projects || [])
    .map((p) => [s69(p?.title || p?.name), s69(p?.techStack), ...(Array.isArray(p?.bullets) ? p.bullets.map((b) => (typeof b === 'string' ? b : b?.text || '')) : [])].join(' '))
    .join(' ')
  const skillsText = Array.isArray(canonicalResume?.skills)
    ? canonicalResume.skills.map((s) => (typeof s === 'string' ? s : s?.name || '')).join(' ')
    : (canonicalResume?.skills && typeof canonicalResume.skills === 'object' ? Object.values(canonicalResume.skills).flat().map(s69).join(' ') : '')
  const corpus = [
    s69(targetRole),
    canonicalResume?.summary?.text || (typeof canonicalResume?.summary === 'string' ? canonicalResume.summary : ''),
    expText,
    projText,
    skillsText,
    s69(resumeText),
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
  inferredSpecialization = '',
  llmInferredSpecialization = '',
  specializationEvidence = null,
  now = new Date(),
}) {
  // Years: resume DATES first; the caller's totalExperienceYears is also
  // below dates. An estimate stays labelled (source + isEstimate).
  const yearsDetail = extractResumeYearsDetailed(canonicalResume, resumeText, { now })
  let explicitResumeYears = null
  let yearsSource = null
  let yearsIsEstimate = false
  let yearsLabel = null
  if (yearsDetail?.source === 'resume_dates') {
    explicitResumeYears = yearsDetail.years
    yearsSource = yearsDetail.source; yearsIsEstimate = false; yearsLabel = yearsDetail.label
  } else if (n62(totalExperienceYears) != null && n62(totalExperienceYears) > 0) {
    explicitResumeYears = n62(totalExperienceYears)
    yearsSource = 'parser_total'; yearsIsEstimate = true
    yearsLabel = 'estimate: caller totalExperienceYears (dates not found)'
  } else if (yearsDetail) {
    explicitResumeYears = yearsDetail.years
    yearsSource = yearsDetail.source; yearsIsEstimate = yearsDetail.isEstimate; yearsLabel = yearsDetail.label
  }

  const rawUserAnswer = userAnswerYoe ?? experienceYears ?? experienceLevel ?? ''
  const rawUserStr = String(rawUserAnswer ?? '').trim()
  const hasExplicitUserYoe = rawUserStr !== '' && !/^(n\/?a|none|null|undefined|unknown|-)$/i.test(rawUserStr)
  const jdReq = extractJdExperienceRequirement(targetJobDescription)

  let resolvedYears
  // Precedence rule: explicit user-entered YOE ALWAYS beats parsed resume fallback.
  // Parsed resume dates are used ONLY when the user field is empty/unset.
  if (hasExplicitUserYoe) {
    const numMatch = rawUserStr.match(/^\d+(?:\.\d+)?$/)
    if (typeof rawUserAnswer === 'number' && Number.isFinite(rawUserAnswer)) {
      resolvedYears = rawUserAnswer
    } else if (numMatch) {
      resolvedYears = parseFloat(numMatch[0])
    } else {
      resolvedYears = mapYearsToBucket(rawUserStr)
    }
    yearsSource = 'user_answer'; yearsIsEstimate = false
    yearsLabel = 'explicit user-entered experience'
  } else if (explicitResumeYears != null && explicitResumeYears > 0) {
    resolvedYears = explicitResumeYears
  } else if (jdReq.minYears != null) {
    resolvedYears = jdReq.minYears
    yearsSource = 'jd_requirement'; yearsIsEstimate = true
    yearsLabel = 'estimate: JD requirement (user YOE & resume dates not found)'
  } else {
    resolvedYears = 4 // mid-level fallback
    yearsSource = 'mid_level_default'; yearsIsEstimate = true
    yearsLabel = 'estimate: mid-level default (no proof)'
  }

  let experienceBucket = typeof resolvedYears === 'string' && BUCKET_EXPERIENCE_RANGES.includes(resolvedYears)
    ? resolvedYears
    : mapYearsToBucket(resolvedYears)
  if (experienceBucket === '5-8') experienceBucket = '6-8'

  const primaryRoleSource =
    targetRole ||
    canonicalResume?.candidate?.targetRole ||
    canonicalResume?.targetRole ||
    (targetJobDescription ? targetJobDescription.slice(0, 120) : '')

  const roleMeta = normalizeRoleTaxonomy(primaryRoleSource, targetJobDescription)
  const roleSlug = roleMeta.roleKey
  const domainSlug = detectCandidateDomainSlug(canonicalResume, primaryRoleSource, resumeText)

  // Specialization in the bucket key (27 Dec 2026 IST) — controlled list,
  // null without proof. There is one middle segment. Priority (28 Dec
  // fix 3, Alekya): an EXPLICIT specialization in the target role itself
  // ("Senior Full Stack Software Developer") or given by the user wins
  // over the employer domain (her Abbott healthcare history pulled the
  // bucket to software-engineer::healthcare and missing skills came out
  // wrong-bucket flavoured); the domain is only the secondary/tiebreak
  // fallback then. When the target role is generic/absent (no
  // specialization named in it, e.g. plain "Data Analyst"), the domain
  // bucket stays primary as before (data-analyst::healthcare must not
  // regress) and an inferred/keyword specialization is the fallback.
  // The special backend key is backend-engineer::band (the bucket already
  // has that name), and full-stack's is
  // software-engineer::full-stack::band. The fallback is always the base bucket.
  const spec = detectControlledSpecialization({
    roleKey: roleSlug,
    targetRole: primaryRoleSource,
    canonicalResume,
    explicitSpec,
    inferredSpec: inferredSpecialization || llmInferredSpecialization,
    specializationEvidence,
  })
  const specializationSlug = spec?.slug || null
  const baseBucketKey = `${roleSlug}::${experienceBucket}`
  const specBucketKey = !specializationSlug ? null
    : (roleSlug === 'software-engineer' && specializationSlug === 'backend')
      ? `backend-engineer::${experienceBucket}`
      : `${roleSlug}::${specializationSlug}::${experienceBucket}`
  const domainBucketKey = domainSlug !== 'general' ? `${roleSlug}::${domainSlug}::${experienceBucket}` : null
  const explicitTargetSpec = Boolean(specBucketKey) &&
    (spec?.source === 'target_title_evidence' || spec?.source === 'user_input')
  const bucketKey = explicitTargetSpec
    ? specBucketKey
    : (domainBucketKey || specBucketKey || baseBucketKey)
  const bucketPriority = explicitTargetSpec && domainBucketKey
    ? 'explicit_target_specialization_over_domain'
    : explicitTargetSpec ? 'explicit_target_specialization'
    : domainBucketKey && specBucketKey ? 'domain_over_inferred_specialization'
    : domainBucketKey ? 'domain'
    : specBucketKey ? 'specialization' : 'base'
  // Secondary first, base last: domain is the tiebreak behind an explicit
  // target specialization; an inferred specialization is the tiebreak
  // behind a domain bucket.
  const fallbackBucketKeys = [...new Set(
    (explicitTargetSpec
      ? [domainBucketKey, baseBucketKey]
      : [specBucketKey, domainBucketKey, baseBucketKey]
    ).filter((k) => k && k !== bucketKey))]

  // Without proof, specialization is null — do not send it as 'general'.
  // The domain label is separate; it is not called a specialization when spec is null
  // and there is no domain either; if there is a domain, the label stays for old consumers.
  let resolvedSpecialization = null
  let specializationSource = 'none'
  if (specializationSlug) {
    resolvedSpecialization = formatSpecializationLabel(specializationSlug)
    specializationSource = spec.source
  } else if (domainSlug !== 'general') {
    resolvedSpecialization = formatSpecializationLabel(domainSlug)
    specializationSource = 'resume_signals'
  }

  console.log(`[YOE_BUCKET] Resolved "${bucketKey}" (domain=${domainSlug}, spec=${specializationSlug || 'null'}, priority=${bucketPriority}, years=${resolvedYears} source=${yearsSource}${yearsIsEstimate ? ' ESTIMATE' : ''}, userAnswerYoe="${rawUserAnswer}").`)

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
    fallbackBucketKeys,
    bucketPriority,
    domainBucketKey,
    specializationBucketKey: specBucketKey,
    domainSlug,
    specializationSlug,
    roleKey: roleSlug,
    roleName: roleMeta.roleName,
    specialization: resolvedSpecialization,
    specializationSource,
    experienceBucket,
    candidateExperienceYears: resolvedYears,
    experienceYearsSource: yearsSource,
    experienceYearsIsEstimate: yearsIsEstimate,
    experienceYearsLabel: yearsLabel,
    jdExperienceRequirement: jdReq.rawRequirement,
    confidence: Number(confidence.toFixed(2)),
    method: roleMeta.method,
  }
}

export default {
  resolveMarketBucket,
  normalizeRoleTaxonomy,
  detectCandidateDomainSlug,
  formatSpecializationLabel,
  parseBucketKey,
  extractResumeYears,
  extractResumeYearsDetailed,
  computeExperienceYearsFromDates,
  detectControlledSpecialization,
  slugifySpecialization,
  CONTROLLED_SPECIALIZATIONS,
  extractJdExperienceRequirement,
  mapYearsToBucket,
  CONTROLLED_ROLES,
}
