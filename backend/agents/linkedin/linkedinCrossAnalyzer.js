import { normalizeLinkedInProfile } from './linkedinNormalizer.js'
import { classifyTitleDriftWithJev, classifyTitleDriftSync } from './jevDiscrepancyClassifier.js'
import { checkDateConsistency, isTitleVariant } from './linkedinSections.js'
import { isSoftSkillName, hasHardToolToken } from '../../services/skillCasing.js'
import { hasContractorEvidence } from '../../utils/unlockedQualityFixes.js'

// Round64: array company/degree asal match fake na kare
const s64 = (v) => (typeof v === 'string' ? v : '')
function normalizeName(str) {
  const val = typeof str === 'string' ? str : s64(str?.name || str?.text)
  return val
    .toLowerCase()
    .replace(/[^\w\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function normalizeSkill(str) {
  const val = typeof str === 'string' ? str : str?.name || str?.skill || ''
  return String(val)
    .toLowerCase()
    .replace(/\.js$/i, '')
    .replace(/js$/i, '')
    .replace(/[^\w]/g, '')
    .trim()
}

function formatSkillCase(s) {
  if (!s) return ''
  const trimmed = String(s).trim()
  const ACRONYMS = new Set(['sql', 'etl', 'elt', 'aws', 'gcp', 'api', 'apis', 'rest', 'ci/cd', 'bi', 'r', 'ml', 'ai', 'nlp', 'llm', 'llms', 'c2c', 'w2', 'ats', 'roi', 'c++', 'c#'])
  return trimmed.split(/\s+/).map((word) => {
    const wLow = word.toLowerCase()
    if (ACRONYMS.has(wLow)) return word.toUpperCase()
    if (wLow === 'powerbi' || wLow === 'power bi') return 'Power BI'
    if (wLow === 'bigquery') return 'BigQuery'
    if (wLow === 'postgresql') return 'PostgreSQL'
    if (wLow === 'mongodb') return 'MongoDB'
    return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
  }).join(' ')
}

function extractYears(dateStr) {
  if (!dateStr) return []
  const matches = String(dateStr).match(/\b(19\d\d|20\d\d)\b/g)
  return matches ? matches.map((y) => parseInt(y, 10)) : []
}

function levenshtein(a, b) {
  if (a === b) return 0
  if (!a.length) return b.length
  if (!b.length) return a.length
  const matrix = []
  for (let i = 0; i <= b.length; i++) matrix[i] = [i]
  for (let j = 0; j <= a.length; j++) matrix[0][j] = j
  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1]
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        )
      }
    }
  }
  return matrix[b.length][a.length]
}

export function cleanCompanyEntityName(name = '') {
  return s64(name)
    .toLowerCase()
    .replace(/\b(private\s+limited|pvt\.?\s*ltd\.?|ltd\.?|llc|inc\.?|incorporated|corp\.?|corporation|technologies|services|solutions|group|holdings)\b/gi, '')
    .replace(/[^a-z0-9]/g, '')
    .trim()
}

export function normalizeDegreeTitle(deg = '') {
  let clean = s64(deg).toLowerCase()
  clean = clean.replace(/\bb\.?\s*tech\b|\bbachelor\s+of\s+technology\b/gi, 'bachelor of technology')
  clean = clean.replace(/\bb\.?\s*e\b|\bbachelor\s+of\s+engineering\b/gi, 'bachelor of engineering')
  clean = clean.replace(/\bm\.?\s*s\b|\bmaster\s+of\s+science\b/gi, 'master of science')
  clean = clean.replace(/\bm\.?\s*tech\b|\bmaster\s+of\s+technology\b/gi, 'master of technology')
  clean = clean.replace(/\bb\.?\s*s\b|\bbachelor\s+of\s+science\b/gi, 'bachelor of science')
  clean = clean.replace(/\bm\.?\s*b\.?\s*a\b|\bmaster\s+of\s+business\s+administration\b/gi, 'mba')
  return clean.replace(/[^a-z0-9]/g, '')
}

export function getCompanySegments(comp) {
  if (!comp) return []
  const norm = normalizeName(comp)
  const parts = s64(comp)
    .split(/[/|\\—–-]/)
    .map(normalizeName)
    .filter(Boolean)
  return Array.from(new Set([norm, ...parts]))
}

function getAcronym(str) {
  if (!str) return []
  const clean = s64(str).toLowerCase().replace(/['’]/g, '')
  const words = clean.split(/[^a-z0-9]+/).filter(Boolean)
  if (words.length === 0) return []

  const acronyms = new Set()
  // 1. First letter of all words (e.g. "KIT's College of Engineering Kolhapur" -> "kcoek")
  acronyms.add(words.map((w) => w[0]).join(''))

  // 2. Significant words only (no of, and, the, in, at, for, to, a, an) -> "kcek"
  const stopWords = new Set(['of', 'and', 'the', 'in', 'at', 'for', 'to', 'a', 'an'])
  const sigWords = words.filter((w) => !stopWords.has(w))
  if (sigWords.length > 0) {
    acronyms.add(sigWords.map((w) => w[0]).join(''))
  }

  // 3. First word preserved (e.g., 'kits' -> 'kit') + remaining initials -> "kitcoek" or "kitcek"
  const firstWord = words[0].replace(/s$/, '')
  if (words.length > 1) {
    const restInitials = words.slice(1).map((w) => w[0]).join('')
    acronyms.add(firstWord + restInitials)
    const restSigInitials = sigWords.filter((_, idx) => idx > 0).map((w) => w[0]).join('')
    acronyms.add(firstWord + restSigInitials)
  }

  return Array.from(acronyms).filter((a) => a.length >= 2)
}

function checkAcronymMatch(a, b) {
  if (!a || !b) return false
  const normA = normalizeName(a).replace(/\s+/g, '')
  const normB = normalizeName(b).replace(/\s+/g, '')
  if (!normA || !normB) return false
  if (normA === normB) return true

  const acrsA = getAcronym(a)
  const acrsB = getAcronym(b)

  // Check if either normalized name matches any generated acronyms
  if (acrsB.includes(normA) || acrsA.includes(normB)) return true
  if (acrsA.some((acr) => acrsB.includes(acr))) return true

  // Substring check between normalized strings if long enough (>= 4 chars)
  if (normA.length >= 4 && normB.includes(normA)) return true
  if (normB.length >= 4 && normA.includes(normB)) return true

  return false
}

export function matchCompany(rComp, lComp) {
  if (!rComp || !lComp) return null
  const rNorm = normalizeName(rComp)
  const lNorm = normalizeName(lComp)
  if (!rNorm || !lNorm) return null

  const hasVendorClientSeparator = /[/|\\—–]/.test(s64(rComp)) || /[/|\\—–]/.test(s64(lComp)) || s64(rComp).includes(' - ') || s64(lComp).includes(' - ')
  const rSegs = getCompanySegments(rComp)
  const lSegs = getCompanySegments(lComp)
  const isMultiSegment = hasVendorClientSeparator || rSegs.length > 1 || lSegs.length > 1

  // 1. Exact match
  if (rNorm === lNorm) {
    return { matched: true, exact: true, diff: 0, isVendorClientMatch: false }
  }

  // 1.5. Clean legal entity match (e.g. "Google LLC" vs "Google", "Accenture" vs "Accenture Services Pvt Ltd")
  const entityR = cleanCompanyEntityName(rComp)
  const entityL = cleanCompanyEntityName(lComp)
  if (entityR && entityL && (entityR === entityL || (entityR.length >= 4 && entityL.includes(entityR)) || (entityL.length >= 4 && entityR.includes(entityL)))) {
    return { matched: true, exact: entityR === entityL, diff: 0, isVendorClientMatch: isMultiSegment }
  }

  // 2. Substring match with vendor/client check
  if (rNorm.includes(lNorm) || lNorm.includes(rNorm)) {
    return { matched: true, exact: false, diff: 0, isVendorClientMatch: isMultiSegment }
  }

  // 3. Acronym match (e.g. "Kitcoek" vs "KIT's College of Engineering Kolhapur")
  if (checkAcronymMatch(rComp, lComp)) {
    return { matched: true, exact: false, diff: 0, isVendorClientMatch: false }
  }

  // 4. Segment match (e.g. "Collabera / Bank of America" vs "Bank of America" or "It America / Abbott Laboratories" vs "Abbot Laboratories")

  for (const rs of rSegs) {
    for (const ls of lSegs) {
      if (rs === ls || rs.includes(ls) || ls.includes(rs)) {
        return { matched: true, exact: rs === ls, diff: 0, isVendorClientMatch: isMultiSegment }
      }
      // Overall segment Levenshtein (e.g. "abbott laboratories" vs "abbot laboratories")
      const segDist = levenshtein(rs, ls)
      if (segDist > 0 && segDist <= 2 && Math.max(rs.length, ls.length) >= 8) {
        return { matched: true, exact: false, diff: segDist, isVendorClientMatch: isMultiSegment }
      }

      // Check word level Levenshtein
      const rWords = rs.split(' ').filter((w) => w.length >= 4)
      const lWords = ls.split(' ').filter((w) => w.length >= 4)
      for (const rw of rWords) {
        for (const lw of lWords) {
          const dist = levenshtein(rw, lw)
          if (dist > 0 && dist <= 2 && Math.max(rw.length, lw.length) >= 5) {
            return { matched: true, exact: false, diff: dist, rWord: rw, lWord: lw, isVendorClientMatch: isMultiSegment }
          }
        }
      }
    }
  }

  return null
}

export const PRIORITY_TECH = [
  // Programming & Cloud Tech
  'Python', 'Java', 'Go', 'TypeScript', 'GraphQL', 'Redis', 'Cloud Infrastructure', 'AWS', 'Azure', 'Docker', 'PostgreSQL', 'MongoDB', 'Microservices', 'REST APIs',
  'LangGraph', 'LangChain', 'FastAPI', 'Next.js',
  // Data & BI
  'SQL', 'Power BI', 'Tableau', 'Data Warehouse', 'BigQuery', 'Looker Studio', 'dbt', 'Databricks', 'Excel',
  // Healthcare & Clinical
  'EHR', 'Epic Systems', 'HIPAA', 'Patient Care', 'Triage', 'Care Coordination', 'Clinical Documentation',
  // Finance & Accounting
  'GAAP', 'IFRS', 'Financial Modeling', 'Variance Analysis', 'General Ledger', 'QuickBooks', 'SAP FICO', 'SOX Compliance',
  // Sales & Product
  'Salesforce', 'CRM', 'B2B Sales', 'Product Roadmap', 'User Stories', 'Agile / Scrum',
]

/**
 * Checks if a skill is a concise tool, platform, framework, or language rather than a prose methodology phrase.
 */
export function isConcreteTechSkill(skill) {
  if (!skill || typeof skill !== 'string') return false
  const trimmed = skill.trim()
  if (trimmed.length === 0 || trimmed.length > 26) return false
  if (/\s+and\s+/i.test(trimmed)) return false

  const words = trimmed.split(/\s+/)
  if (words.length > 3 && !hasHardToolToken(trimmed)) return false
  if (words.length > 5) return false

  const KNOWN_TOOLS = new Set([
    'sql', 'python', 'r', 'power bi', 'tableau', 'bigquery', 'looker', 'looker studio',
    'dbt', 'databricks', 'excel', 'postgresql', 'postgres', 'mysql', 'oracle', 'aws', 'azure', 'gcp',
    'docker', 'cloud infrastructure', 'data warehouse', 'git', 'java', 'c++', 'c#', 'go', 'golang', 'typescript', 'javascript',
    'react', 'node.js', 'nodejs', 'kafka', 'spark', 'pyspark', 'hadoop', 'airflow', 'pandas', 'numpy',
    'scikit-learn', 'tensorflow', 'pytorch', 'redshift', 'mongodb', 'redis', 'graphql', 'rest apis',
    'fastapi', 'spring boot', 'langchain', 'langgraph', 'rag', 'chromadb', 'jira', 'confluence', 'linux',
    'salesforce', 'alteryx', 'ssis', 'ssrs', 'ssas', 'sap', 'teradata', 'spark sql', 'etl', 'elt'
  ])

  const lower = trimmed.toLowerCase()
  if (KNOWN_TOOLS.has(lower)) return true
  // 28 Dec hard/soft fix: soft skill hard bank mein nahi; 3-shabd wale
  // asal tools ("Microsoft Power BI", "Google Cloud Platform") hard hain.
  if (isSoftSkillName(trimmed)) return false
  if (hasHardToolToken(trimmed)) return true

  // Check known tool patterns
  if (/^(sql|python|power\s+bi|tableau|bigquery|looker|dbt|databricks|aws|azure|gcp|react|node|docker|kafka|spark|airflow|excel)/i.test(trimmed)) {
    return true
  }

  // Reject generic methodology / prose phrases
  if (/analysis|investigation|reporting|management|strategy|methodology|definition|modelling|modeling|gathering/i.test(lower)) {
    return false
  }

  return words.length <= 2
}

/**
 * Formats any skill in proper Title Case while preserving standard acronyms (SQL, KPI, BI, AWS, etc.)
 * and canonical tech casing (LangGraph, LangChain, FastAPI, Next.js, ChromaDB, etc.).
 */
export function formatSkillName(skill) {
  if (!skill || typeof skill !== 'string') return ''
  const trimmed = skill.trim()

  const prioMatch = PRIORITY_TECH.find((pt) => pt.toLowerCase() === trimmed.toLowerCase())
  if (prioMatch) return prioMatch

  const CANONICAL_CASING = {
    langgraph: 'LangGraph',
    langchain: 'LangChain',
    fastapi: 'FastAPI',
    chromadb: 'ChromaDB',
    'spring ai': 'Spring AI',
    'spring boot': 'Spring Boot',
    'next.js': 'Next.js',
    'power bi': 'Power BI',
    bigquery: 'BigQuery',
    'looker studio': 'Looker Studio',
    postgresql: 'PostgreSQL',
    mongodb: 'MongoDB',
    graphql: 'GraphQL',
    'rest apis': 'REST APIs',
    typescript: 'TypeScript',
    javascript: 'JavaScript',
    sql: 'SQL',
    kpi: 'KPI',
    kpis: 'KPIs',
    bi: 'BI',
    aws: 'AWS',
    gcp: 'GCP',
    etl: 'ETL',
    elt: 'ELT',
    ai: 'AI',
    ml: 'ML',
    api: 'API',
    apis: 'APIs',
    rag: 'RAG',
    llm: 'LLM',
    llms: 'LLMs',
    db: 'DB',
    r: 'R',
    ui: 'UI',
    ux: 'UX',
    dbt: 'dbt',
  }

  const exactCanon = CANONICAL_CASING[trimmed.toLowerCase()]
  if (exactCanon) return exactCanon

  if (/[a-z][A-Z]/.test(trimmed)) {
    return trimmed
  }

  const ACRONYMS = {
    sql: 'SQL',
    kpi: 'KPI',
    kpis: 'KPIs',
    bi: 'BI',
    aws: 'AWS',
    gcp: 'GCP',
    etl: 'ETL',
    elt: 'ELT',
    ai: 'AI',
    ml: 'ML',
    api: 'API',
    apis: 'APIs',
    rag: 'RAG',
    llm: 'LLM',
    llms: 'LLMs',
    db: 'DB',
    r: 'R',
    ui: 'UI',
    ux: 'UX',
    dbt: 'dbt',
  }

  return trimmed
    .split(/\s+/)
    .map((word) => {
      const lower = word.toLowerCase()
      if (ACRONYMS[lower]) return ACRONYMS[lower]
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
    })
    .join(' ')
}

/**
 * Filters out 4+ word prose phrases containing " and ".
 */
export function isValidSkill(skill) {
  if (!skill || typeof skill !== 'string') return false
  const trimmed = skill.trim()
  if (trimmed.length === 0 || trimmed.length > 35) return false
  const words = trimmed.split(/\s+/)
  if (words.length >= 4 && /\s+and\s+/i.test(trimmed)) return false
  return true
}

/**
 * Cross-analyzes a LinkedIn profile with the candidate's canonical resume.
 *
 * @param {Object} rawOrNormalizedProfile - raw scraped or normalized LinkedIn profile
 * @param {Object} resumeContext - { canonicalResume, extractedFacts, targetRole }
 * @param {Object} [linkedInSignals] - deterministic signals from linkedinSignalEngine
 * @returns {Object} Structured cross-agent discrepancy report
 */
export function analyzeCrossAgentDiscrepancies(rawOrNormalizedProfile = {}, resumeContext = {}, linkedInSignals = null) {
  const profile = rawOrNormalizedProfile?.isValid !== undefined
    ? rawOrNormalizedProfile
    : normalizeLinkedInProfile(rawOrNormalizedProfile)

  const canonicalResume = resumeContext?.canonicalResume || resumeContext || null
  const extractedFacts = resumeContext?.extractedFacts?.facts || []
  const rawTargetRole =
    resumeContext?.targetRole ||
    canonicalResume?.candidate?.targetRole ||
    ''
  const targetRole = (
    typeof rawTargetRole === 'string'
      ? rawTargetRole
      : (rawTargetRole?.title || rawTargetRole?.value || rawTargetRole?.label || rawTargetRole?.name || rawTargetRole?.targetRole || String(rawTargetRole || ''))
  ).trim()

  const timelineMismatches = []
  const titleDrift = []
  const skillGaps = []
  const droppedImpact = []
  const discrepancies = []
  const missingSkills = []
  const missingSections = []
  const rawLinkedInEdu =
    [
      profile.education,
      profile.educations,
      profile.educationHistory,
      profile.schools,
      profile.academicHistory,
    ].find((arr) => Array.isArray(arr) && arr.length > 0) || []

  const linkedInEdu = rawLinkedInEdu
    .map((edu) => {
      if (typeof edu === 'string') {
        const cleanEdu = edu.trim()
        return cleanEdu ? { school: cleanEdu, degree: '', fieldOfStudy: null, dates: '' } : null
      }
      if (!edu || typeof edu !== 'object') return null
      const school = edu.schoolName || edu.school || edu.institution || edu.university || edu.organization || edu.name || edu.title || ''
      const degree = edu.degree || edu.degreeName || edu.qualification || edu.program || ''
      const fieldOfStudy = edu.fieldOfStudy || edu.major || edu.field || null
      const dates = edu.dates || edu.period || edu.dateRange || ''
      if (!school && !degree) return null
      return { school, degree, fieldOfStudy, dates }
    })
    .filter(Boolean)

  // ── 0. Visual & Trust Presence Audit ─────────────────────────────────────
  const hasPhoto = profile.hasPicture === true && typeof profile.pictureUrl === 'string' && Boolean(profile.pictureUrl) // Round80
  const hasBanner = profile.hasBanner === true && typeof profile.bannerUrl === 'string' && Boolean(profile.bannerUrl)
  const hasCustomUrl = profile.hasCustomUrl === true ||
    (typeof profile.url === 'string' && /linkedin\.com\/in\/[a-zA-Z0-9_-]{3,35}\/?$/i.test(profile.url) && !/-\d{6,}/.test(profile.url)) // Round80 array hasCustomUrl fake nahi
  const visualIssues = []



  if (profile.url && !hasCustomUrl) {
    const urlObs = {
      id: 'visual_custom_url_missing',
      type: 'default_numeric_url',
      severity: 'low',
      title: 'Default Non-Custom Vanity URL (Trailing Numbers)',
      resumeClaim: 'Clean Professional Branding',
      linkedinClaim: profile.url || 'Default auto-generated URL with random numbers',
      diagnosis: 'Your public profile URL appears to be an uncustomized default with trailing alphanumeric numbers. Custom vanity URLs (linkedin.com/in/yourname) look cleaner on resumes, email signatures, and rank higher in search results.',
      recommendation: 'Edit your public profile URL in LinkedIn settings to claim a clean vanity slug (e.g., linkedin.com/in/firstnamelastname).',
    }
    visualIssues.push(urlObs)
    discrepancies.push(urlObs)
  }

  const connCount = profile.connectionsCount ?? linkedInSignals?.visibility?.connectionsCount ?? null
  if (connCount !== null && connCount !== undefined && typeof connCount === 'number' && connCount < 500) {
    const connObs = {
      id: 'trust_connections_under_500',
      type: 'low_connection_count',
      severity: 'medium',
      title: 'Under 500 Connections (<500 Badge)',
      resumeClaim: 'Established Professional Network',
      linkedinClaim: `${connCount} connections`,
      diagnosis: 'Profiles with fewer than 500 connections lack the "500+ connections" trust badge, signaling an inactive or newly created profile. Recruiter search algorithms give distribution preference to profiles in wider 2nd and 3rd degree networks.',
      recommendation: 'Expand your professional network past 500 by connecting with former colleagues, alumni, and peers in your target industry.',
    }
    visualIssues.push(connObs)
    discrepancies.push(connObs)
  }

  // Red Flag 7B: 0 Recommendations Despite Strong Network / Experience
  const recCount = profile.recommendationsCount ?? linkedInSignals?.visibility?.recommendationsCount ?? 0
  const rawResumeExperiences = Array.isArray(canonicalResume?.experience)
    ? canonicalResume.experience
    : Array.isArray(canonicalResume?.experiences)
    ? canonicalResume.experiences
    : []
  if (
    recCount === 0 &&
    (connCount >= 500 || (profile.experiences && profile.experiences.length >= 2) || rawResumeExperiences.length >= 2)
  ) {
    const zeroRecObs = {
      id: 'trust_zero_recommendations',
      type: 'zero_recommendations',
      severity: 'medium',
      title: '0 Recommendations Despite Established Enterprise Career',
      resumeClaim: `${rawResumeExperiences.length} verified enterprise roles`,
      linkedinClaim: `${connCount ? `${connCount}+` : '500+'} connections, 0 recommendations`,
      diagnosis: 'Your profile has strong connections and multiple positions but zero recommendations. Public social proof from former managers, team leads, or senior stakeholders acts as a decisive trust signal for recruiters.',
      recommendation: 'Request 2-3 brief recommendations from former managers, team leads, or senior stakeholders highlighting your core delivery and team collaboration.',
    }
    visualIssues.push(zeroRecObs)
    discrepancies.push(zeroRecObs)
  }

  // ── 0B. Above-The-Fold About Hook Audit (<210 Characters) ─────────────────
  const rawAbout = typeof profile?.about === 'string'
    ? profile.about.trim()
    : (typeof profile?.summary === 'string'
      ? profile.summary.trim()
      : (typeof profile?.about?.text === 'string' ? profile.about.text.trim() : ''))
  if (!rawAbout || rawAbout.length < 50) {
    const aboutMissingObs = {
      id: 'about_section_missing',
      type: 'missing_about_summary',
      severity: 'high',
      title: 'Missing or Minimal LinkedIn About Section',
      resumeClaim: targetRole || 'Target Career Narrative',
      linkedinClaim: 'About section is empty or under 50 characters',
      diagnosis: 'Your LinkedIn About summary is empty or minimal. The About section is the #1 narrative space recruiters read to understand your career trajectory, technical depth, and communication ability.',
      recommendation: 'Add a 3-paragraph conversational About narrative with a strong first-line hook, bulleted quantified wins, and an SEO Core Skills block.',
    }
    discrepancies.push(aboutMissingObs)
  } else {
    const foldText = rawAbout.slice(0, 210)
    const roleTokens = targetRole.toLowerCase().split(/\s+/).filter((w) => w.length > 2)
    const hasRoleInFold = roleTokens.length === 0 || roleTokens.some((tok) => foldText.toLowerCase().includes(tok))
    const hasMetricInFold = /\d+[%xXkKMbB]?|\b\d+\b/.test(foldText)

    if (!hasRoleInFold || !hasMetricInFold) {
      const foldObs = {
        id: 'about_above_the_fold_weak',
        type: 'weak_above_the_fold_hook',
        severity: 'medium',
        title: 'Weak Above-The-Fold About Hook (<210 Characters)',
        resumeClaim: targetRole ? `${targetRole} with proven impact` : 'Direct Career Hook',
        linkedinClaim: `"${foldText.slice(0, 90)}..."`,
        diagnosis: 'On desktop LinkedIn, your About section is truncated behind a "...see more" fold after ~210 characters. Your first 210 characters currently lack either your target role or a concrete proof metric to compel recruiters to click and read further.',
        recommendation: 'Rewrite the opening 1-2 sentences of your About section to immediately state your target role and top scale metric before the fold.',
      }
      discrepancies.push(foldObs)
    }
  }

  const visualAudit = {
    hasPicture: hasPhoto,
    hasBanner,
    hasCustomUrl,
    connectionsCount: connCount,
    pictureUrl: profile.pictureUrl || null,
    bannerUrl: profile.bannerUrl || null,
    issues: visualIssues,
  }

  // If no resume is available, return empty cross-agent analysis with visual audit
  if (!canonicalResume) {
    return {
      hasResumeContext: false,
      timelineMismatches,
      timelineWarnings: [],
      titleDrift,
      skillGaps,
      droppedImpact,
      missingSections,
      visualAudit,
      discrepancies,
      missingSkills,
      summary: {
        total: discrepancies.length,
        high: discrepancies.filter((d) => d.severity === 'high').length,
        medium: discrepancies.filter((d) => d.severity === 'medium').length,
        low: discrepancies.filter((d) => d.severity === 'low').length,
        timelineMismatchesCount: 0,
        titleDriftCount: 0,
        skillGapsCount: 0,
        droppedImpactCount: 0,
        missingSkillsCount: 0,
        missingSectionsCount: 0,
      },
    }
  }

  const resumeExperiences = rawResumeExperiences
  const linkedInExperiences = Array.isArray(profile.experiences) ? profile.experiences : []
  const linkedInSkills = Array.isArray(profile.skills) ? profile.skills : []
  const normalizedLinkedInSkills = new Set(linkedInSkills.map(normalizeSkill).filter(Boolean))

  // ── 1. Headline vs Target Role Title Drift & Wasted Opener (Red Flag 7A) ───
  if (profile.headline) {
    const headlineStr = typeof profile?.headline === 'string' ? profile.headline.trim() : ''
    // "Open to Work" is NOT a wasted opener — hiring managers use this
    // exact phrase in Boolean search (Aditya locked rule).
    const isSeekingHeadline =
      /^(actively\s+seeking|seeking|looking\s+for|searching\s+for|aspiring)\b/i.test(headlineStr) ||
      /\|\s*UCM\s*\|/i.test(headlineStr)

    const isWastedOpener = isSeekingHeadline

    if (isWastedOpener) {
      const wastedHlObs = {
        id: 'headline_wasted_prefix',
        type: 'headline_wasted_opener',
        severity: 'medium',
        title: 'Passive Job-Seeker Opener Wasting Prime Headline SEO (First 50 Chars)',
        resumeClaim: targetRole || 'Target Role Positioning',
        linkedinClaim: profile.headline,
        diagnosis:
          'Recruiters only see the first ~50–60 characters in search cards and mobile feeds. Leading with "Actively seeking..." or school acronyms instead of your target engineering role wastes prime SEO real estate and lowers click-through rate.',
        recommendation:
          'Lead immediately with your target title and core technical stack (e.g., "Senior Full Stack Software Developer | Java · Spring Boot · React · Microservices").',
      }
      titleDrift.push(wastedHlObs)
      discrepancies.push(wastedHlObs)
    }

    if (targetRole) {
      const roleTokens = targetRole.toLowerCase().split(/\s+/).filter((w) => w.length > 2)
      const hlLower = profile.headline.toLowerCase()
      const matches = roleTokens.filter((token) => hlLower.includes(token)).length
      if (roleTokens.length > 0 && matches === 0 && !isWastedOpener) {
        const headlineObservation = {
          id: `drift_headline_001`,
          type: 'headline_target_drift',
          severity: 'medium',
          title: `Headline Diverges from Target Role ("${targetRole}")`,
          resumeClaim: targetRole,
          linkedinClaim: profile.headline,
          diagnosis: `Your resume is positioned toward "${targetRole}", but your LinkedIn headline reads "${profile.headline}". Recruiter boolean searches for "${targetRole}" will fail to index your profile.`,
          recommendation: `Align your headline with "${targetRole}" to maintain a single unified career narrative across all channels.`,
        }
        titleDrift.push(headlineObservation)
        discrepancies.push(headlineObservation)
      }
    }
  }

  // ── 2. Experience Role, Company & Timeline Analysis ────────────────────────
  for (const rExp of resumeExperiences) {
    let matchedExp = null
    let matchMeta = null
    // Among multiple LinkedIn entries for the same company (promotion history),
    // choose not the first entry but the one closest to the resume role —
    // if the resume is latest-role-only (Senior) and LinkedIn has both Analyst +
    // Senior, comparing against Analyst would wrongly raise title-drift.
    // (So pick the best-matching entry.)
    let bestMatchScore = -Infinity
    for (const le of linkedInExperiences) {
      const match = matchCompany(rExp.company, le.company)
      if (!match?.matched) continue
      const rTitle = normalizeName(rExp.role || rExp.title)
      const lTitle = normalizeName(le.title || le.role)
      let score = 0
      if (rTitle && lTitle && rTitle === lTitle) score += 10
      else if (rTitle && lTitle) {
        const rT = new Set(rTitle.split(' '))
        score += lTitle.split(' ').filter((w) => rT.has(w)).length
      }
      const rYears = extractYears(rExp.dates || `${rExp.startDate || ''} - ${rExp.endDate || ''}`)
      const lYears = extractYears(le.dates || `${le.startDate || ''} - ${le.endDate || ''}`)
      if (rYears.length && lYears.length) score -= Math.abs(rYears[0] - lYears[0])
      // Month-level start proximity: if the same company has both Intern (Feb 2024)
      // and Full-time (Oct 2024), compare the resume Intern entry only with the
      // Feb LinkedIn entry, not the Oct one.
      const monthIdx = (txt) => {
        const m = String(txt || '').match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+((?:19|20)\d{2})\b/i)
        if (!m) return null
        const mon = { jan:0, feb:1, mar:2, apr:3, may:4, jun:5, jul:6, aug:7, sep:8, sept:8, oct:9, nov:10, dec:11 }[m[1].toLowerCase()]
        return (+m[2]) * 12 + mon
      }
      const rStart = monthIdx(rExp.dates || rExp.startDate)
      const lStart = monthIdx(le.dates || le.startDate || le.duration)
      if (rStart !== null && lStart !== null) score -= Math.abs(rStart - lStart) / 6
      if (score > bestMatchScore) {
        bestMatchScore = score
        matchedExp = le
        matchMeta = match
      }
    }

    if (!matchedExp) {
      // Check if resume company matches LinkedIn education institutions (campus, student, research roles)
      const isEduMatch =
        linkedInEdu.length > 0 &&
        linkedInEdu.some((edu) => {
          if (!edu?.school) return false
          return (
            matchCompany(rExp.company, edu.school)?.matched ||
            checkAcronymMatch(rExp.company, edu.school)
          )
        })
      if (isEduMatch) {
        continue
      }

      // Role present on resume but omitted on LinkedIn (suppressed for private or inferred profiles)
      if (!profile.inferredFromResume && !profile.isPrivateProfile && (rExp.isCurrent || (rExp.bullets && rExp.bullets.length >= 2))) {
        const omission = {
          id: `timeline_omission_${timelineMismatches.length + 1}`,
          type: 'role_omission',
          severity: 'medium',
          title: `Role at "${rExp.company}" missing from LinkedIn`,
          company: rExp.company,
          resumeClaim: `${rExp.role} (${rExp.dates || `${rExp.startDate || ''} - ${rExp.endDate || ''}` || 'Dates not specified'})`,
          linkedinClaim: 'Not listed in LinkedIn experience section',
          diagnosis: `Your resume highlights experience at ${rExp.company} as ${rExp.role}, but this position is completely absent from your LinkedIn profile. Cross-channel verification flags missing employment records as inconsistencies.`,
          recommendation: `Add the ${rExp.role} role at ${rExp.company} to your LinkedIn profile with matching dates.`,
        }
        timelineMismatches.push(omission)
        discrepancies.push(omission)
      }
      continue
    }

    const lExp = matchedExp

    // Red Flag 1: Company Name Typo & Missing Logo
    const normL = normalizeName(lExp.company)
    const normR = normalizeName(rExp.company)
    const isSameOrSubstring = normL === normR || (normL.length >= 4 && normR.includes(normL)) || (normR.length >= 4 && normL.includes(normR))
    const entityLCheck = cleanCompanyEntityName(lExp.company)
    const entityRCheck = cleanCompanyEntityName(rExp.company)
    const isSubEntityMatch = (entityLCheck.length >= 3 && entityRCheck.includes(entityLCheck)) || (entityRCheck.length >= 3 && entityLCheck.includes(entityRCheck))
    const hasSpellingMismatch = Boolean(matchMeta?.diff > 0 && !isSameOrSubstring && !isSubEntityMatch)

    const rCompClean = typeof rExp?.company === 'string' ? rExp.company.trim().toLowerCase() : (rExp?.company?.name || '').trim().toLowerCase()
    const lCompClean = typeof lExp?.company === 'string' ? lExp.company.trim().toLowerCase() : (lExp?.company?.name || '').trim().toLowerCase()
    const rCompDisplay = typeof rExp?.company === 'string' ? rExp.company : (rExp?.company?.name || 'Company')
    const lCompDisplay = typeof lExp?.company === 'string' ? lExp.company : (lExp?.company?.name || 'Company')
    if (hasSpellingMismatch && !isSubEntityMatch && rCompClean !== lCompClean && normL !== normR) {
      const typoObs = {
        id: `company_typo_${timelineMismatches.length + 1}`,
        type: 'company_typo_unlinked_logo',
        severity: 'high',
        title: 'Company Name Typo & Missing Official Logo on LinkedIn',
        company: rCompDisplay,
        resumeClaim: rCompDisplay,
        linkedinClaim: `${lCompDisplay}${lExp.companyLogo === null ? ' (Unlinked Company Page — Grey Placeholder Logo)' : ''}`,
        diagnosis: `Your LinkedIn profile spells the employer as '${lCompDisplay}'${matchMeta?.diff > 0 ? ' (minor typo)' : ''}, which breaks official LinkedIn company logo binding, whereas your resume lists '${rCompDisplay}' (${matchMeta?.isVendorClientMatch && hasContractorEvidence(String(rExp.company || ''), String(lExp.company || ''), String(rExp.role || ''), String(lExp.title || '')) ? 'Staffing Vendor / End Client' : 'Verified Employer Name'}).`,
        recommendation: `Fix the spelling on LinkedIn to match the official LinkedIn Company Page ("${String(rCompDisplay).split(/[/|\\—–-]/)[1]?.trim() || rCompDisplay}") and select the verified organization from the dropdown so the official logo renders.`,
      }
      timelineMismatches.push(typoObs)
      discrepancies.push(typoObs)
    } else if (matchMeta?.isVendorClientMatch) {
      // 28 Dec: slash wala company naam akela contractor evidence nahi
      // hai. Evidence (contract/freelance/C2C/staffing shabd) ho tabhi
      // vendor/client framing; warna sirf employer-name alignment.
      const contractorEvidence = hasContractorEvidence(
        String(rExp.company || ''), String(lExp.company || ''),
        String(rExp.role || ''), String(lExp.title || ''),
        String(rExp.description || ''), String(lExp.description || ''))
      const vendorObs = contractorEvidence ? {
        id: `vendor_client_${timelineMismatches.length + 1}`,
        type: 'vendor_client_alignment',
        severity: 'low',
        title: `Vendor / Client Framing Alignment ("${rExp.company}")`,
        company: rExp.company,
        resumeClaim: rExp.company,
        linkedinClaim: lExp.company,
        diagnosis: `Your resume lists this position as "${rExp.company}" while LinkedIn displays "${lExp.company}". During automated employer background checks, staffing vendor vs. end-client representations must be synchronized to prevent verification delays.`,
        recommendation: `Ensure consistent Vendor/Client framing ("${String(rExp.company).replace(/\s*\/\s*/, ' — Client: ')}") during background checks, and upgrade your bullet descriptions with the quantified metrics below.`,
      } : {
        id: `employer_name_${timelineMismatches.length + 1}`,
        type: 'employer_name_alignment',
        severity: 'low',
        title: `Employer Name Alignment ("${rExp.company}")`,
        company: rExp.company,
        resumeClaim: rExp.company,
        linkedinClaim: lExp.company,
        diagnosis: `Your resume lists this employer as "${rExp.company}" while LinkedIn displays "${lExp.company}". Keep the employer name written the same way in both places so background checks match without delay.`,
        recommendation: `Use one consistent employer name ("${rExp.company}") on your resume and LinkedIn, and upgrade your bullet descriptions with the quantified metrics below.`,
      }
      discrepancies.push(vendorObs)
    }

    // Red Flag 2: Check Title Drift at this company
    const rRoleNorm = normalizeName(rExp.role)
    const lRoleNorm = normalizeName(lExp.title)
    // A title variant is not a falsehood: Software Engineer = Software
    // Developer, Healthcare Data Analyst = Data Analyst, BI Analyst =
    // Data Analyst, and on same-company exact dates the word Intern
    // difference (Business Analyst vs Business Analyst Intern) is not either.
    // Raising seniority (Analyst -> Senior/Manager) is not a variant.
    const titleVariant = isTitleVariant(lExp.title, [rExp.role], { ignoreIntern: true })
    if (rRoleNorm && lRoleNorm && rRoleNorm !== lRoleNorm && !titleVariant) {
      const rTokens = rRoleNorm.split(' ').filter((w) => w.length > 1)
      const lTokens = lRoleNorm.split(' ').filter((w) => w.length > 1)
      const common = rTokens.filter((t) => lTokens.includes(t))
      const matchRatio = common.length / Math.max(rTokens.length, lTokens.length, 1)

      const SENIORITY = ['senior', 'sr', 'lead', 'staff', 'principal', 'head', 'director', 'manager', 'architect', 'vp', 'junior', 'jr', 'intern']
      const rHasSeniority = rTokens.some((t) => SENIORITY.includes(t))
      const lHasSeniority = lTokens.some((t) => SENIORITY.includes(t))
      const seniorityMismatch = rHasSeniority !== lHasSeniority

      if (matchRatio < 0.75 || seniorityMismatch) {
        const titleObs = {
          id: `title_drift_${titleDrift.length + 1}`,
          type: 'title_drift',
          severity: 'high',
          title: `Job Title Mismatch at "${rExp.company}"`,
          company: rExp.company,
          resumeClaim: rExp.role,
          linkedinClaim: lExp.title,
          diagnosis: `Your resume lists your title as "${rExp.role}", while LinkedIn displays "${lExp.title}". Discrepant job titles across channels trigger background check scrutiny and make recruiters question seniority or role accuracy.`,
          recommendation: `Synchronize the job title at ${rExp.company} across both documents. Use "${rExp.role}" on both to maintain consistency.`,
        }
        titleDrift.push(titleObs)
        discrepancies.push(titleObs)
      }
    }

    // Check Timeline Drift
    const rRawDates = rExp.dates || `${rExp.startDate || ''} - ${rExp.endDate || ''}`
    const rYears = extractYears(rRawDates)
    const lYears = extractYears(lExp.dates)
    if (rYears.length > 0 && lYears.length > 0) {
      const rStart = rYears[0]
      const lStart = lYears[0]
      // Only flag if difference is strictly greater than 1 full year (avoids Dec/Jan boundary collisions)
      if (Math.abs(rStart - lStart) > 1) {
        const timelineObs = {
          id: `timeline_drift_${timelineMismatches.length + 1}`,
          type: 'timeline_drift',
          severity: 'high',
          title: `Employment Timeline Drift at "${rExp.company}"`,
          company: rExp.company,
          resumeClaim: rExp.dates || `${rStart}`,
          linkedinClaim: lExp.dates || `${lStart}`,
          diagnosis: `Start year at ${rExp.company} differs between Resume (${rStart}) and LinkedIn (${lStart}) by more than a year. Automated background check systems flag multi-year employment differences as inconsistencies.`,
          recommendation: `Align the start and end dates for ${rExp.company} identically across your resume and LinkedIn profile.`,
        }
        timelineMismatches.push(timelineObs)
        discrepancies.push(timelineObs)
      }
    }

    // ── 3. Dropped Impact Check ─────────────────────────────────────────────
    const rBullets = Array.isArray(rExp.bullets) ? rExp.bullets : []
    const quantifiedBullets = rBullets.filter((b) => /\d+[%xXkKMbB]?|\b\d+\b/.test(b.text || ''))
    const rawLDesc = typeof lExp?.description === 'string'
      ? lExp.description
      : (typeof lExp?.summary === 'string'
        ? lExp.summary
        : (typeof lExp?.description?.text === 'string'
          ? lExp.description.text
          : (Array.isArray(lExp?.description)
            ? lExp.description.map((x) => (typeof x === 'string' ? x : x?.text || '')).join(' ')
            : '')))
    const lDesc = (rawLDesc || '').trim()
    const lHasMetrics = /\d+[%xXkKMbB]?|\b\d+\b/.test(lDesc)

    if (quantifiedBullets.length > 0 && (!lDesc || lDesc.length < 60 || !lHasMetrics)) {
      const topBullet = quantifiedBullets[0].text
      const impactObs = {
        id: `drop_${droppedImpact.length + 1}`,
        type: 'dropped_impact',
        severity: 'medium',
        title: `Unquantified / Missing Role Description at "${rExp.company}"`,
        company: rExp.company,
        role: rExp.role,
        sampleResumeProof: topBullet,
        diagnosis: `Your resume features strong quantified impact at ${rExp.company} ("${topBullet.slice(0, 100)}..."), but your LinkedIn description for this role is ${!lDesc ? 'completely empty' : 'missing hard metrics'}. Recruiters scanning LinkedIn see claims without evidence.`,
        recommendation: `Transfer 2-3 of your best outcome-driven bullets from your resume directly into the LinkedIn description for ${rExp.company}.`,
      }
      droppedImpact.push(impactObs)
      discrepancies.push(impactObs)
    }
  }

  // ── 4. Skill Coverage Gap Check & Prioritized Tech (Red Flag 6) ────────────
  const resumeSkills = []
  const addResumeSkill = (raw) => {
    if (!raw || typeof raw !== 'string') return
    if (!isValidSkill(raw)) return
    const formatted = formatSkillName(raw)
    if (formatted && !resumeSkills.includes(formatted)) {
      resumeSkills.push(formatted)
    }
  }

  if (Array.isArray(canonicalResume.skills)) {
    for (const s of canonicalResume.skills) {
      const name = typeof s === 'string' ? s : s?.name
      addResumeSkill(name)
    }
  }
  for (const fact of extractedFacts) {
    if (fact.factType === 'TECHNOLOGY' && fact.value) {
      addResumeSkill(fact.value)
    }
  }

  // Also scan projects and experiences for priority technologies
  for (const p of canonicalResume.projects || []) {
    for (const t of p.technologies || p.skills || []) {
      addResumeSkill(t)
    }
    for (const b of p.bullets || []) {
      const text = typeof b === 'string' ? b : b.text || ''
      for (const pt of PRIORITY_TECH) {
        const regex = new RegExp(`\\b${pt.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i')
        if (regex.test(text) && !resumeSkills.includes(pt)) {
          resumeSkills.push(pt)
        }
      }
    }
  }
  for (const e of canonicalResume.experience || canonicalResume.experiences || []) {
    for (const b of e.bullets || []) {
      const text = typeof b === 'string' ? b : b.text || ''
      for (const pt of PRIORITY_TECH) {
        const regex = new RegExp(`\\b${pt.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i')
        if (regex.test(text) && !resumeSkills.includes(pt)) {
          resumeSkills.push(pt)
        }
      }
    }
  }

  for (const skill of resumeSkills) {
    const norm = normalizeSkill(skill)
    if (!norm) continue
    if (!normalizedLinkedInSkills.has(norm)) {
      if (!missingSkills.includes(skill)) {
        missingSkills.push(skill)
      }
    }
  }

  // Sort missing skills so concrete tools and modern in-demand technologies are at the top
  missingSkills.sort((a, b) => {
    const aConcrete = isConcreteTechSkill(a) ? 1 : 0
    const bConcrete = isConcreteTechSkill(b) ? 1 : 0
    if (aConcrete !== bConcrete) return bConcrete - aConcrete

    const aPri = PRIORITY_TECH.some((pt) => pt.toLowerCase() === a.toLowerCase()) ? 1 : 0
    const bPri = PRIORITY_TECH.some((pt) => pt.toLowerCase() === b.toLowerCase()) ? 1 : 0
    return bPri - aPri
  })

  if (missingSkills.length >= 3) {
    const topMissing = missingSkills.slice(0, 10).map(formatSkillCase)
    const topMissing5 = topMissing.slice(0, 5).join(', ')
    const topMissing6 = topMissing.slice(0, 6).join(', ')
    const isAtCap = linkedInSkills.length >= 45
    const title = isAtCap
      ? `Optimize Your ${linkedInSkills.length}/50 LinkedIn Skill Slots (Swap Legacy Tags for High-Value Keywords)`
      : `High-Impact Resume Skills Missing from LinkedIn (${topMissing5})`
    const diagnosis = `Your LinkedIn profile lists ${linkedInSkills.length}/50 skills, but omits high-value recruiter filter keywords proven on your resume (${topMissing6}). Swap out generic legacy tags on LinkedIn to make room for these core stack keywords.`
    const recommendation = `Remove 5 generic or legacy skills from LinkedIn and replace them with these high-converting recruiter search terms (${topMissing5}). Pin the top 3 relevant to ${targetRole || 'your target role'}.`

    const skillGapObs = {
      id: `skill_gap_${skillGaps.length + 1}`,
      type: 'skill_gap',
      severity: missingSkills.length >= 6 ? 'high' : 'medium',
      title,
      company: 'Skills Bank',
      resumeClaim: `${resumeSkills.length} verified technical skills`,
      linkedinClaim: `${linkedInSkills.length} listed LinkedIn skills (Cap: 50)`,
      diagnosis,
      recommendation,
    }
    skillGaps.push(skillGapObs)
    discrepancies.push(skillGapObs)
  }

  // ── 5. Missing Sections Check (Projects, Education, Certifications) ───────
  // Red Flag 3: Projects Check
  const resumeProjects = Array.isArray(canonicalResume.projects) ? canonicalResume.projects : []
  const linkedInProjects = Array.isArray(profile.projects) ? profile.projects : []

  if (resumeProjects.length > 0) {
    const isProjectMatch = (rp, lp) => {
      const rTitle = normalizeName(rp.title || rp.name)
      const lTitle = normalizeName(lp.title || lp.name)
      if (!rTitle || !lTitle) return false
      if (rTitle === lTitle || rTitle.includes(lTitle) || lTitle.includes(rTitle)) return true
      const rWords = rTitle.split(' ').filter((w) => w.length >= 4)
      const lWords = lTitle.split(' ').filter((w) => w.length >= 4)
      const common = rWords.filter((w) => lWords.includes(w))
      return common.length >= 2
    }

    const missingModernProjects = resumeProjects.filter((rp) => !linkedInProjects.some((lp) => isProjectMatch(rp, lp)))

    if (missingModernProjects.length > 0) {
      const projectNames = missingModernProjects.map((p) => p.title || p.name).filter(Boolean).slice(0, 3).join(', ')
      const projectOmission = {
        id: `section_missing_projects_${missingSections.length + 1}`,
        type: 'missing_modern_projects',
        severity: 'high',
        title: `Top Resume Projects Missing from LinkedIn (${projectNames})`,
        company: 'Featured Projects',
        resumeClaim: `Key verified technical projects: ${projectNames}`,
        linkedinClaim: linkedInProjects.length > 0
          ? `Only older / legacy projects listed (${linkedInProjects.map((p) => p.title || p.name).slice(0, 3).join(', ')})`
          : 'No matching projects found on LinkedIn profile',
        diagnosis:
          'Recruiters checking LinkedIn only see outdated academic/legacy projects while your key portfolio projects from the resume are completely absent from your LinkedIn Projects and Featured sections.',
        recommendation: `Add your key portfolio projects (${projectNames}) to your LinkedIn Projects and Featured sections with live demos or code links and architecture overviews.`,
      }
      const omissionType = linkedInProjects.length === 0 ? 'missing_projects' : 'missing_modern_projects'
      const finalProjectObs = { ...projectOmission, type: omissionType }
      missingSections.push(finalProjectObs)
      discrepancies.push(finalProjectObs)
    }
  }

  // Red Flag 4 & 5: Education Discrepancies
  const resumeEdu = (
    Array.isArray(canonicalResume.education)
      ? canonicalResume.education
      : Array.isArray(canonicalResume.educations)
      ? canonicalResume.educations
      : Array.isArray(canonicalResume.academicHistory)
      ? canonicalResume.academicHistory
      : []
  )
  const fullResumeText = JSON.stringify(canonicalResume || {}).toLowerCase()

  if (linkedInEdu.length > 0 && resumeEdu.length > 0) {
    for (const lEdu of linkedInEdu) {
      const lSchoolNorm = normalizeName(lEdu.school)
      if (!lSchoolNorm) continue

      let matchedResumeEdu = resumeEdu.find((re) => {
        const reInst = typeof re === 'string' ? re : (re.institution || re.school || re.university || re.schoolName || re.organization || re.name || '')
        const reDeg = typeof re === 'string' ? '' : (re.degree || re.degreeName || re.qualification || re.program || '')
        const rSchoolNorm = normalizeName(reInst || reDeg)
        const rInstNorm = normalizeName(reInst)
        const rDegNorm = normalizeName(reDeg)
        const normDegR = normalizeDegreeTitle(reDeg)
        const normDegL = normalizeDegreeTitle(lEdu.degree)
        const degreesMatch = Boolean(normDegR && normDegL && (normDegR === normDegL || normDegR.includes(normDegL) || normDegL.includes(normDegR)))
        return (
          degreesMatch ||
          (rSchoolNorm &&
            (rSchoolNorm.includes(lSchoolNorm) ||
              lSchoolNorm.includes(rSchoolNorm) ||
              rSchoolNorm.split(' ')[0] === lSchoolNorm.split(' ')[0])) ||
          (rInstNorm && (rInstNorm.includes(lSchoolNorm) || lSchoolNorm.includes(rInstNorm))) ||
          (rDegNorm && (rDegNorm.includes(lSchoolNorm) || lSchoolNorm.includes(rDegNorm))) ||
          checkAcronymMatch(reInst, lEdu.school) ||
          checkAcronymMatch(reDeg, lEdu.school)
        )
      })

      // Substring & distinctive word check against full serialized resume
      if (!matchedResumeEdu) {
        const genericEduWords = new Set([
          'university', 'institute', 'college', 'school', 'technology',
          'polytechnic', 'academy', 'state', 'national', 'engineering',
          'sciences', 'science', 'of', 'and', 'the', 'in', 'at'
        ])
        const distinctiveWords = lSchoolNorm
          .split(/\s+/)
          .filter((w) => w.length >= 3 && !genericEduWords.has(w))

        const appearsInResume =
          (lSchoolNorm.length >= 4 && fullResumeText.includes(lSchoolNorm)) ||
          distinctiveWords.some((w) => fullResumeText.includes(w))

        if (appearsInResume) {
          // Found in resume text (e.g. "stevens", "kolhapur", etc.)
          matchedResumeEdu = resumeEdu[0] || { institution: lEdu.school, degree: lEdu.degree || 'Degree' }
        }
      }

      if (!matchedResumeEdu) {
        // Red Flag 4: Unlisted LinkedIn Degree Missing from Resume
        const rSummary =
          resumeEdu.map((e) => {
            if (typeof e === 'string') return e
            return e.institution || e.school || e.university || e.schoolName || e.degree || ''
          }).filter(Boolean).join(', ') || 'Listed resume education'
        const unlistedEduObs = {
          id: `edu_unlisted_${missingSections.length + 1}`,
          type: 'education_mismatch',
          severity: 'high',
          title: `Unlisted LinkedIn Degree / Institution ("${lEdu.school}") Missing from Resume`,
          company: 'Education',
          resumeClaim: rSummary,
          linkedinClaim: `${lEdu.degree || 'Degree'}${lEdu.fieldOfStudy ? ` (${lEdu.fieldOfStudy})` : ''} at ${lEdu.school} (${lEdu.dates || 'Dates unlisted'})`,
          diagnosis: `Having an active or doctoral program (${lEdu.degree || 'Degree'} at ${lEdu.school}) on LinkedIn that is omitted from the resume triggers immediate recruiter confusion regarding student status, work authorization (CPT/OPT), and full-time availability.`,
          recommendation: `Align your academic timeline across both documents. If this is an active degree program, state it consistently or provide context on your full-time availability.`,
        }
        missingSections.push(unlistedEduObs)
        discrepancies.push(unlistedEduObs)
      } else {
        // Red Flag 5: Incomplete Education Metadata on LinkedIn — Missing fieldOfStudy
        const hasFieldOfStudy = Boolean(typeof lEdu?.fieldOfStudy === 'string' && lEdu.fieldOfStudy.trim())
        const degreeHasField = /\b(computer science|engineering|software|electrical|data|information|business|mathematics|technology|b\.?\s*tech|bachelor)\b/i.test(lEdu.degree || '')
        if (!hasFieldOfStudy && !degreeHasField) {
          const missingFieldObs = {
            id: `edu_missing_field_${missingSections.length + 1}`,
            type: 'incomplete_education_major',
            severity: 'medium',
            title: `Missing Field of Study for ${lEdu.degree || 'Degree'} at ${lEdu.school}`,
            company: 'Education',
            resumeClaim: (typeof matchedResumeEdu === 'string' ? matchedResumeEdu : matchedResumeEdu.degree) || 'Bachelor\'s with specified major',
            linkedinClaim: `Degree: "${lEdu.degree}", Field of Study: Not Specified (null)`,
            diagnosis: `Leaving the Field of Study blank prevents LinkedIn Recruiter filters for technical degrees (e.g. Computer Science, Electrical Engineering) from qualifying your profile.`,
            recommendation: `Edit the education entry for ${lEdu.school} on LinkedIn to explicitly set the Field of Study.`,
          }
          missingSections.push(missingFieldObs)
          discrepancies.push(missingFieldObs)
        }
      }
    }
  } else if (resumeEdu.length > 0 && linkedInEdu.length === 0) {
    const hasScrapedProfileData = Boolean(
      (profile.headline && String(profile.headline).trim().length > 3) ||
      (profile.about && String(profile.about).trim().length > 10) ||
      (Array.isArray(profile.experiences) && profile.experiences.length > 0)
    )
    const isPartialOrFallbackScrape = Boolean(
      !hasScrapedProfileData ||
      profile.inferredFromResume ||
      profile.apifyQuotaFallback ||
      profile.isFallback ||
      profile.isFallbackScrape ||
      profile.isGhostProfile ||
      (!profile.experiences?.length && !profile.skills?.length)
    )

    const normalizedResumeEdu = resumeEdu
      .map((e) => {
        if (typeof e === 'string') return { institution: e.trim(), degree: '' }
        if (!e || typeof e !== 'object') return null
        const institution = String(
          e.institution || e.school || e.schoolName || e.university || e.college || e.organization || e.name || ''
        ).trim()
        const degree = String(
          e.degree || e.degreeName || e.qualification || e.title || e.major || e.program || ''
        ).trim()
        return { institution, degree }
      })
      .filter((e) => e && (e.institution || e.degree))

    const institutions = normalizedResumeEdu
      .map((e) => e.institution)
      .filter((s) => s && !/^(university|college|school|institution|degree|n\/?a)$/i.test(s))
      .join(', ')

    const rawDegree = normalizedResumeEdu[0]?.degree || ''
    const degree = rawDegree && !/^(degree|qualification|program|n\/?a)$/i.test(rawDegree) ? rawDegree : ''

    // NEVER emit a generic "Degree from University" fallback!
    // Only emit missing_education when profile was actually scraped AND at least one real institution name exists.
    if (!isPartialOrFallbackScrape && institutions) {
      const resumeClaimText = degree ? `${degree} — ${institutions}` : institutions

      const eduOmission = {
        id: `section_missing_education_${missingSections.length + 1}`,
        type: 'missing_education',
        severity: 'medium',
        title: 'Education Section Missing or Incomplete on LinkedIn',
        company: 'Education',
        resumeClaim: resumeClaimText,
        linkedinClaim: 'No education entries listed on LinkedIn profile',
        diagnosis: `Your resume lists ${institutions}, but no Education entries showed up on your LinkedIn profile. Recruiters often filter candidates by school and degree.`,
        recommendation: `Add your ${institutions} education details to your LinkedIn Education section.`,
      }
      missingSections.push(eduOmission)
      discrepancies.push(eduOmission)
    }
  }

  // Certifications
  const resumeCerts = Array.isArray(canonicalResume.certifications) ? canonicalResume.certifications : []
  const linkedInCerts = Array.isArray(profile.certifications) ? profile.certifications : []

  if (resumeCerts.length > 0) {
    const missingCerts = resumeCerts.filter((rc) => {
      const rName = normalizeName(rc.name || rc.title)
      if (!rName) return false
      return !linkedInCerts.some((lc) => {
        const lName = normalizeName(lc.name || lc.title)
        return lName && (lName.includes(rName) || rName.includes(lName))
      })
    })

    if (missingCerts.length > 0) {
      const certNames = missingCerts.map((c) => c.name || c.title).slice(0, 3).join(', ')
      const certOmission = {
        id: `section_missing_cert_${missingSections.length + 1}`,
        type: 'missing_certifications',
        severity: 'medium',
        title: `${missingCerts.length} Verified Resume Certification${missingCerts.length > 1 ? 's' : ''} Missing from LinkedIn`,
        company: 'Licenses & Certifications',
        resumeClaim: `${resumeCerts.length} verified certification(s) (${certNames})`,
        linkedinClaim: linkedInCerts.length === 0 ? 'Licenses & Certifications section is empty' : `${linkedInCerts.length} listed certification(s)`,
        diagnosis: `Your resume demonstrates verified credentials (${certNames}) that are missing from your LinkedIn Licenses & Certifications section. Certifications are actively indexed by recruiter search filters.`,
        recommendation: `Add ${certNames} to your LinkedIn Licenses & Certifications section with issuing authorities and credential URLs.`,
      }
      missingSections.push(certOmission)
      discrepancies.push(certOmission)
    }
  }

  // ── Dates match check (job + education, start + end) ──
  const datesCheck = checkDateConsistency(profile, { canonicalResume })
  for (const entry of datesCheck.entries) {
    if (entry.status !== 'mismatch') continue
    // If an old timeline_drift already exists for the same company, no duplicate
    const already = timelineMismatches.some((m) => m.type === 'timeline_drift' &&
      String(m.company || '').toLowerCase() === String(entry.label || '').toLowerCase())
    if (already) continue
    const obs = {
      id: `date_mismatch_${entry.kind}_${timelineMismatches.length + 1}`,
      type: 'date_mismatch',
      severity: 'high',
      title: entry.kind === 'education'
        ? `Education Dates Mismatch at "${entry.label}"`
        : `Employment Dates Mismatch at "${entry.label}"`,
      company: entry.label,
      resumeClaim: entry.resumeDates || 'Dates not specified',
      linkedinClaim: entry.linkedinDates || 'Dates not specified',
      diagnosis: entry.detail,
      recommendation: `Keep the same correct ${entry.kind === 'education' ? 'education' : 'employment'} dates on both the resume and LinkedIn (${entry.label}).`,
    }
    timelineMismatches.push(obs)
    discrepancies.push(obs)
  }

  // Deduplicate discrepancies by ID/title so items never duplicate
  const seenDiscKeys = new Set()
  const cleanDiscrepancies = []
  for (const d of discrepancies) {
    const key = d.id || d.title
    if (!seenDiscKeys.has(key)) {
      seenDiscKeys.add(key)
      cleanDiscrepancies.push(d)
    }
  }

  const timelineWarnings = [...timelineMismatches]

  const summary = {
    total: cleanDiscrepancies.length + droppedImpact.length + missingSections.length,
    high: [...cleanDiscrepancies, ...missingSections].filter((d) => d.severity === 'high').length,
    medium: [...cleanDiscrepancies, ...missingSections].filter((d) => d.severity === 'medium').length,
    low: [...cleanDiscrepancies, ...missingSections].filter((d) => d.severity === 'low').length,
    timelineMismatchesCount: timelineMismatches.length,
    timelineWarningsCount: timelineWarnings.length,
    titleDriftCount: titleDrift.length,
    skillGapsCount: skillGaps.length,
    droppedImpactCount: droppedImpact.length,
    missingSkillsCount: Math.min(missingSkills.length, 10),
    missingSectionsCount: missingSections.length,
  }

  const consistencyTier = classifyConsistencyTier({
    summary,
    discrepancies: cleanDiscrepancies,
    timelineMismatches,
    titleDrift,
  })

  return {
    hasResumeContext: true,
    timelineMismatches,
    timelineWarnings,
    titleDrift,
    skillGaps,
    droppedImpact,
    missingSections,
    visualAudit,
    datesCheck,
    discrepancies: cleanDiscrepancies,
    missingSkills: missingSkills.slice(0, 10),
    summary,
    consistencyTier,
  }
}

export function classifyConsistencyTier({ summary = {}, discrepancies = [], timelineMismatches = [], titleDrift = [], hasEvidence = true } = {}) {
  if (!hasEvidence) return { tier: 'Not Assessed', points: null, maxPoints: 2, badge: 'Not Assessed',
    description: 'Consistency was not assessed — no Strong Match by default.' }
  const highSev = summary.high ?? discrepancies.filter((d) => d.severity === 'high').length
  const medSev = summary.medium ?? discrepancies.filter((d) => d.severity === 'medium').length
  const timelineCount = summary.timelineMismatchesCount ?? timelineMismatches.length

  const hasMaterialEmployerMismatch = discrepancies.some((d) =>
    d.category === 'employer_mismatch' || (d.severity === 'high' && /employer|company/i.test(d.title || d.diagnosis))
  )
  const hasSignificantTimelineGap = timelineMismatches.some((m) => (m.gapMonths || m.monthsDiff || 0) > 3)

  if (hasMaterialEmployerMismatch || hasSignificantTimelineGap || highSev >= 2) {
    return {
      tier: 'Major Inconsistency',
      points: 0,
      maxPoints: 2,
      badge: 'Major Inconsistency',
      description: 'Material differences in employers, timelines (>3 months), or identity detected that could create recruiter concern.',
    }
  }

  if (highSev === 1 || medSev >= 2 || timelineCount >= 1) {
    return {
      tier: 'Potential Inconsistency',
      points: 1,
      maxPoints: 2,
      badge: 'Potential Inconsistency',
      description: 'Moderate differences in role details or minor timeline variance between resume and LinkedIn.',
    }
  }

  if (medSev === 1 || (summary.low ?? 0) > 0 || (titleDrift && titleDrift.length > 0)) {
    return {
      tier: 'Minor Differences',
      points: 1.5,
      maxPoints: 2,
      badge: 'Minor Differences',
      description: 'Minor title variations or equivalent domain wording between resume and LinkedIn.',
    }
  }

  return {
    tier: 'Strong Match',
    points: 2,
    maxPoints: 2,
    badge: 'Strong Match',
    description: 'High alignment across career history, job titles, and timeline between resume and LinkedIn profile.',
  }
}

export { classifyTitleDriftWithJev, classifyTitleDriftSync }
export default { analyzeCrossAgentDiscrepancies, classifyConsistencyTier, classifyTitleDriftWithJev, classifyTitleDriftSync }

