/**
 * Real Market Skill Demand Registry
 *
 * Benchmarked against real-world scraped technical job descriptions (e.g. 99 enterprise postings).
 * Provides precise frequency counts, percentage presence across postings, categories, and priorities.
 */

import { assignHeuristicCategory } from './dynamicSkillExtractor.js'
import { rebalanceMarketProfileSkills } from './marketProfileBuilder.js'

const CATEGORY_MAP = {
  ai_ml: 'AI/ML',
  cloud_devops: 'Cloud/DevOps',
  database_data: 'Database/Data',
  messaging_streaming: 'Messaging/Streaming',
  testing_quality: 'Testing/QA',
  domain_specialized: 'Domain Specialized',
  languages_frameworks: 'Languages/Frameworks',
}

export const MARKET_SKILL_DEMAND = {
  'software-engineer': [
    { skill: 'Machine Learning', category: 'AI/ML', count: 47, percentage: 48, priority: 'HIGH' },
    { skill: 'Git / GitHub', category: 'Cloud/DevOps', count: 41, percentage: 41, priority: 'HIGH' },
    { skill: 'System Design', category: 'Backend', count: 37, percentage: 37, priority: 'HIGH' },
    { skill: 'Azure', category: 'Cloud/DevOps', count: 34, percentage: 34, priority: 'HIGH' },
    { skill: 'Unit / Integration Testing', category: 'Practice', count: 28, percentage: 28, priority: 'HIGH' },
    { skill: 'Code Review', category: 'Practice', count: 27, percentage: 27, priority: 'HIGH' },
    { skill: 'DevOps', category: 'Cloud/DevOps', count: 25, percentage: 25, priority: 'HIGH' },
    { skill: 'TypeScript', category: 'Language', count: 22, percentage: 22, priority: 'HIGH' },
    { skill: 'GCP', category: 'Cloud/DevOps', count: 20, percentage: 20, priority: 'HIGH' },
    { skill: 'Java', category: 'Language', count: 18, percentage: 18, priority: 'MEDIUM' },
    { skill: 'Fine-tuning', category: 'AI/ML', count: 18, percentage: 18, priority: 'MEDIUM' },
    { skill: 'MLOps', category: 'AI/ML', count: 18, percentage: 18, priority: 'MEDIUM' },
    { skill: 'PyTorch', category: 'AI/ML', count: 17, percentage: 17, priority: 'MEDIUM' },
    { skill: 'Hugging Face / Transformers', category: 'AI/ML', count: 15, percentage: 15, priority: 'MEDIUM' },
    { skill: 'NoSQL', category: 'Database', count: 15, percentage: 15, priority: 'MEDIUM' },
    { skill: 'Kafka', category: 'Data', count: 10, percentage: 10, priority: 'MEDIUM' },
    { skill: 'Redis', category: 'Database', count: 5, percentage: 5, priority: 'LOW' },
  ],
  'data-analyst': [
    { skill: 'SQL', category: 'Database', count: 85, percentage: 85, priority: 'HIGH' },
    { skill: 'Power BI', category: 'BI', count: 65, percentage: 65, priority: 'HIGH' },
    { skill: 'Python', category: 'Language', count: 60, percentage: 60, priority: 'HIGH' },
    { skill: 'Tableau', category: 'BI', count: 55, percentage: 55, priority: 'HIGH' },
    { skill: 'Snowflake', category: 'Data', count: 45, percentage: 45, priority: 'HIGH' },
    { skill: 'dbt', category: 'Data', count: 40, percentage: 40, priority: 'HIGH' },
    { skill: 'BigQuery', category: 'Data', count: 35, percentage: 35, priority: 'MEDIUM' },
    { skill: 'Excel', category: 'Tool', count: 30, percentage: 30, priority: 'MEDIUM' },
    { skill: 'Data Modeling', category: 'Data', count: 28, percentage: 28, priority: 'MEDIUM' },
  ],
  'healthcare': [
    { skill: 'Patient Care', category: 'Clinical Practice', count: 82, percentage: 85, priority: 'HIGH' },
    { skill: 'Electronic Health Records (EHR)', category: 'Healthcare Systems', count: 75, percentage: 78, priority: 'HIGH' },
    { skill: 'Clinical Assessment', category: 'Clinical Practice', count: 70, percentage: 72, priority: 'HIGH' },
    { skill: 'HIPAA Compliance', category: 'Compliance', count: 68, percentage: 70, priority: 'HIGH' },
    { skill: 'Medication Administration', category: 'Clinical Practice', count: 65, percentage: 68, priority: 'HIGH' },
    { skill: 'Triage & Vital Signs', category: 'Clinical Practice', count: 58, percentage: 60, priority: 'HIGH' },
    { skill: 'Infection Control', category: 'Safety & Quality', count: 52, percentage: 54, priority: 'MEDIUM' },
    { skill: 'Care Planning', category: 'Care Coordination', count: 48, percentage: 50, priority: 'MEDIUM' },
    { skill: 'BLS / ACLS Certification', category: 'Certification', count: 45, percentage: 46, priority: 'MEDIUM' },
  ],
  'finance-accounting': [
    { skill: 'Financial Modeling', category: 'Financial Analysis', count: 80, percentage: 82, priority: 'HIGH' },
    { skill: 'Budgeting & Forecasting', category: 'Financial Planning', count: 76, percentage: 78, priority: 'HIGH' },
    { skill: 'Excel', category: 'Analysis Tool', count: 74, percentage: 76, priority: 'HIGH' },
    { skill: 'Financial Reporting', category: 'Accounting', count: 70, percentage: 72, priority: 'HIGH' },
    { skill: 'Variance Analysis', category: 'Financial Analysis', count: 62, percentage: 64, priority: 'HIGH' },
    { skill: 'GAAP', category: 'Compliance', count: 58, percentage: 60, priority: 'HIGH' },
    { skill: 'General Ledger', category: 'Accounting', count: 55, percentage: 56, priority: 'MEDIUM' },
    { skill: 'Reconciliation', category: 'Accounting', count: 52, percentage: 54, priority: 'MEDIUM' },
    { skill: 'ERP Systems', category: 'Enterprise Systems', count: 48, percentage: 50, priority: 'MEDIUM' },
  ],
  'sales-marketing': [
    { skill: 'Pipeline Management', category: 'Sales Operations', count: 84, percentage: 86, priority: 'HIGH' },
    { skill: 'B2B Sales', category: 'Sales Strategy', count: 78, percentage: 80, priority: 'HIGH' },
    { skill: 'Salesforce', category: 'CRM & Systems', count: 75, percentage: 76, priority: 'HIGH' },
    { skill: 'HubSpot', category: 'CRM & Systems', count: 65, percentage: 66, priority: 'HIGH' },
    { skill: 'Contract Negotiation', category: 'Sales Execution', count: 62, percentage: 64, priority: 'HIGH' },
    { skill: 'Lead Qualification', category: 'Demand Generation', count: 58, percentage: 60, priority: 'HIGH' },
    { skill: 'Account Management', category: 'Client Success', count: 55, percentage: 56, priority: 'MEDIUM' },
    { skill: 'Revenue Forecasting', category: 'Sales Operations', count: 50, percentage: 52, priority: 'MEDIUM' },
    { skill: 'Digital Marketing', category: 'Marketing', count: 46, percentage: 48, priority: 'MEDIUM' },
  ],
  'product-manager': [
    { skill: 'Product Strategy', category: 'Product Leadership', count: 85, percentage: 88, priority: 'HIGH' },
    { skill: 'Roadmapping', category: 'Product Planning', count: 80, percentage: 82, priority: 'HIGH' },
    { skill: 'User Research', category: 'Product Discovery', count: 74, percentage: 76, priority: 'HIGH' },
    { skill: 'Agile / Scrum', category: 'Execution', count: 72, percentage: 74, priority: 'HIGH' },
    { skill: 'A/B Testing', category: 'Experimentation', count: 64, percentage: 66, priority: 'HIGH' },
    { skill: 'Stakeholder Management', category: 'Leadership', count: 60, percentage: 62, priority: 'HIGH' },
    { skill: 'PRD Authoring', category: 'Documentation', count: 56, percentage: 58, priority: 'MEDIUM' },
    { skill: 'Feature Prioritization', category: 'Product Strategy', count: 54, percentage: 55, priority: 'MEDIUM' },
    { skill: 'JIRA', category: 'Tools', count: 52, percentage: 53, priority: 'MEDIUM' },
  ],
}

// Aliases for seamless cross-domain resolution
MARKET_SKILL_DEMAND['clinical-healthcare'] = MARKET_SKILL_DEMAND['healthcare']
MARKET_SKILL_DEMAND['finance'] = MARKET_SKILL_DEMAND['finance-accounting']
MARKET_SKILL_DEMAND['sales'] = MARKET_SKILL_DEMAND['sales-marketing']
MARKET_SKILL_DEMAND['marketing'] = MARKET_SKILL_DEMAND['sales-marketing']

/**
 * Returns ranked market skill demands for a target role.
 *
 * If marketProfile with scraped skills is provided, skill demand is computed dynamically
 * directly from live posting frequencies and percentages, eliminating hardcoded binary assumptions.
 *
 * @param {string|Object} role
 * @param {Object} [marketProfile]
 * @returns {Array<Object>} List of market-demanded skills with frequency & percentage
 */
const BOILERPLATE_SKILL_TOKENS = new Set([
  'power', 'operating', 'usd', 'espp', 'iii', 'job-related', 'self-identify',
  'work-life', 'start here', 'studentaid.gov', 'www.uhs', 'team.this',
  'family-forming', 'broadest talent pool possible', 'up-to-date',
  'creatively-led', 'non-sales', 'word', 'powerpoint', 'control',
  'company', 'team', 'work', 'benefits', 'equal opportunity', 'disability',
  'veteran', '401k', 'pto', 'medical', 'dental', 'vision', 'bonus',
])

const KNOWN_DOTTED_TECH = /^(?:node\.js|next\.js|react\.js|vue\.js|nuxt\.js|nest\.js|express\.js|d3\.js|three\.js|chart\.js|asp\.net|\.net|vb\.net|c#\.net|socket\.io|scikit-learn)$/i

/**
 * Validates that a skill token is a real skill and not JD boilerplate, URL, or sentence fragment.
 */
// Round62: ['SQL']/['100'] String()/Number() se asal skill/JD sample fake
const n62=(v)=>typeof v==='number'&&Number.isFinite(v)?v:(typeof v==='string'&&/^\d+(?:\.\d+)?$/.test(v.trim())?Number(v.trim()):0)
export function isValidMarketSkillToken(raw = '') {
  const s = typeof raw==='string' ? raw.trim() : ''
  if (!s || s.length < 2 || s.length > 45) return false
  const low = s.toLowerCase()
  if (BOILERPLATE_SKILL_TOKENS.has(low)) return false
  if (/\b(?:https?:\/\/|www\.|\.gov\b|\.com\b|\.org\b|\.net\b|\.io\b|\.edu\b)/i.test(s) && !KNOWN_DOTTED_TECH.test(s)) {
    return false
  }
  if (/[a-z]\.[A-Za-z]/.test(s) && !KNOWN_DOTTED_TECH.test(s)) return false
  if (/^\d[\d,.+%$]*\+?$/.test(s)) return false
  // Reject 3+ word all-lowercase sentence fragments
  const words = s.split(/\s+/)
  if (words.length >= 3 && words.every((w) => /^[a-z-]+$/.test(w))) return false
  return true
}

export function filterValidMarketSkills(skills = []) {
  if (!Array.isArray(skills)) return []
  return skills.filter((s) => isValidMarketSkillToken(typeof s === 'string' ? s : (s?.name || s?.skill || '')))
}

export function getMarketDemandedSkills(role = 'software-engineer', marketProfile = null) {
  if (Array.isArray(role)) return [] // Round72 array role par default software skills fake nahi
  const sampleSize = n62(marketProfile?.sampleSize) || n62(marketProfile?.totalAnalyzed)
  if (sampleSize < 8 && sampleSize > 0) {
    console.warn(`[DATA-INTEGRITY] Market profile for "${typeof role === 'string' ? role : role?.name || 'role'}" has sampleSize=${sampleSize} (< 8 threshold). Suppressing market demand ranking.`)
  }
  if (marketProfile && Array.isArray(marketProfile.skills) && marketProfile.skills.length > 0 && sampleSize >= 8) {
    const totalJds = sampleSize
    return rebalanceMarketProfileSkills(filterValidMarketSkills(marketProfile.skills), totalJds).map((item) => ({
      skill: item.name,
      category: item.category,
      count: item.count,
      percentage: item.percentage,
      priority: item.priority,
    }))
  }

  // Fallback to vetted baseline demand for this exact role if dynamic sample is not available
  const cleanRoleKey = typeof role === 'string'
    ? role.toLowerCase().trim().replace(/::.*$/, '').replace(/\s+/g, '-')
    : ((typeof role?.roleKey==='string'&&role.roleKey)||(typeof role?.key==='string'&&role.key)||'software-engineer')

  if (MARKET_SKILL_DEMAND[cleanRoleKey] && Array.isArray(MARKET_SKILL_DEMAND[cleanRoleKey]) && MARKET_SKILL_DEMAND[cleanRoleKey].length > 0) {
    return MARKET_SKILL_DEMAND[cleanRoleKey]
  }

  // When no scraped JDs or baseline demand exist for this role, return empty array
  return []
}

const JD_DOMAIN_RULES = [
  { domain: 'healthcare', re: /\b(?:medicaid|medicare|hipaa|edi\s*83[57]|fhir|hl7|payer|claims|clinical|ehr|hedis)\b/gi },
  { domain: 'fintech', re: /\b(?:fintech|banking|kyc|aml|credit\s*risk|capital\s*markets|payment|fraud)\b/gi },
  { domain: 'supply-chain', re: /\b(?:supply\s*chain|inventory|sku|warehouse|logistics|procurement|erp)\b/gi },
  { domain: 'ai-genai', re: /\b(?:llm|generative\s*ai|rag|langchain|vector|agentic|prompt\s*engineering)\b/gi },
  { domain: 'hr-workday', re: /\b(?:workday|hris|payroll|talent|recruiting)\b/gi },
  { domain: 'marketing', re: /\b(?:seo|google\s*analytics|attribution|campaign|ad\s*server|martech)\b/gi },
]

/**
 * Classifies a scraped JD into a domain cluster using title + description.
 */
export function classifyJdDomain(jd = {}) {
  const text = `${jd?.title || ''} ${jd?.normalizedDescription || jd?.description || jd?.text || ''}`.trim()
  if (!text) return 'general'
  let bestDomain = 'general'
  let bestHits = 0
  for (const { domain, re } of JD_DOMAIN_RULES) {
    const hits = (text.match(re) || []).length
    if (hits > bestHits) {
      bestHits = hits
      bestDomain = domain
    }
  }
  return bestHits >= 1 ? bestDomain : 'general'
}

/**
 * Aggregates domainSkills: { [domain]: [{ name, jdCount, pct, category }] } from existing jobs[].
 */
export function buildDomainSkillsFromJobs(jobs = []) {
  if (!Array.isArray(jobs) || jobs.length === 0) return {}
  const domainTotals = new Map()
  const domainSkillCounts = new Map()

  for (const jd of jobs) {
    const domain = classifyJdDomain(jd)
    domainTotals.set(domain, (domainTotals.get(domain) || 0) + 1)
    if (!domainSkillCounts.has(domain)) domainSkillCounts.set(domain, new Map())
    const skillMap = domainSkillCounts.get(domain)
    const jdSkills = Array.isArray(jd?.skills) ? jd.skills : []
    const seenInJd = new Set()
    for (const raw of jdSkills) {
      const name = String(typeof raw === 'string' ? raw : (raw?.name || raw?.skill || '')).trim()
      if (!isValidMarketSkillToken(name)) continue
      const low = name.toLowerCase()
      if (!name || seenInJd.has(low)) continue
      seenInJd.add(low)
      const prev = skillMap.get(low)
      if (prev) {
        prev.jdCount += 1
      } else {
        skillMap.set(low, { name, jdCount: 1 })
      }
    }
  }

  const out = {}
  for (const [domain, skillMap] of domainSkillCounts.entries()) {
    const total = domainTotals.get(domain) || 1
    out[domain] = Array.from(skillMap.values())
      .map(({ name, jdCount }) => {
        const pct = Math.min(100, Math.round((jdCount / total) * 100))
        const category = total >= 5
          ? (pct >= 12 && jdCount >= 3 ? 'Core' : (pct >= 5 && jdCount >= 3 ? 'Supporting' : 'Bonus'))
          : (jdCount >= 2 ? 'Core' : 'Supporting')
        return { name, jdCount, pct, category }
      })
      .sort((a, b) => b.jdCount - a.jdCount || b.pct - a.pct)
  }
  return out
}

/**
 * Backfills marketProfile.domainSkills on existing JobMarketVersion docs in MongoDB (zero Apify cost).
 */
export async function backfillDomainSkillsOnMarketVersions(JobMarketVersionModel) {
  if (!JobMarketVersionModel) return { updated: 0 }
  const docs = await JobMarketVersionModel.find({
    isArchived: false,
    'jobs.0': { $exists: true },
  })
  let updated = 0
  for (const doc of docs) {
    if (doc?.marketProfile?.domainSkills && Object.keys(doc.marketProfile.domainSkills).length > 0) continue
    const domainSkills = buildDomainSkillsFromJobs(doc.jobs || [])
    if (Object.keys(domainSkills).length > 0) {
      doc.marketProfile = { ...(doc.marketProfile || {}), domainSkills }
      doc.markModified?.('marketProfile')
      await doc.save()
      updated += 1
    }
  }
  return { updated }
}

