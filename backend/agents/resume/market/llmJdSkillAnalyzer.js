/**
 * LLM-Powered JD Analyzer & Canonical Skill Normalizer — Career GPS Market Intelligence
 *
 * Implements two-stage market intelligence pipeline:
 * Step 1: Skill Extraction (Per-JD Analysis) -> Extracts raw resume-worthy technical skills (required vs preferred).
 * Step 2: Taxonomy Normalization -> Maps raw terms to standardized canonical industry names or rejects noise ("").
 */

import { aiGateway, llmGateway } from '../../../ai/gateway/llmGateway.js'
import { PRECISION } from '../../../ai/promptPrecision.js'
import { isConcreteTechSkill, BANNED_CROSS_DOMAIN_JUNK, sanitizeSkillToken } from './dynamicSkillExtractor.js'
import { classifySkillsWithJev } from './jevDecisionClassifier.js'
import {
  extractSkillsFromJd,
  extractResponsibilitiesFromJd,
  extractSenioritySignalsFromJd,
} from './jdNormalizer.js'
import { groundSkillsForJd } from './jdGroundingGate27Dec.js'
import { JD_PIPELINE_CONFIG, assertFreeModel } from '../../../jobs/marketJd/jdBucketPipeline.js'

// JD analysis is free-models-only (paid JD fallback stays OFF). Every helper
// in this file runs the free chain with the gateway's inner fallback OFF, so
// a free failure can never cascade into a paid model. Timeouts are sized
// from measured free batch-10 latency (30-40s reasoning-off): a single JD or
// a taxonomy batch gets 60s, a multi-JD 1-shot batch gets 120s.
export async function generateJdFree({ messages, maxTokens = 2000, timeoutMs = 60000, stage = 'MARKET_JD_DYNAMIC_ANALYSIS', generateFn = null } = {}) {
  const generate = typeof generateFn === 'function' ? generateFn : (req) => llmGateway.generate(req)
  let lastError = null
  for (const model of JD_PIPELINE_CONFIG.backgroundFreeChain.map(assertFreeModel)) {
    try {
      return await generate({
        purpose: 'market_jd_analysis',
        stage,
        model,
        preferredProvider: 'openrouter',
        allowFallback: false,
        reasoning: JD_PIPELINE_CONFIG.backgroundReasoning,
        messages,
        responseFormat: 'json_object',
        temperature: 0.1,
        maxTokens,
        timeoutMs,
      })
    } catch (err) {
      lastError = err
      console.warn(`[LlmJdAnalyzer] free model ${model} failed (${err?.message || err}); trying next free model. Paid fallback stays OFF.`)
    }
  }
  throw lastError || new Error('All free JD analysis models failed; paid fallback is off.')
}

// Safe dynamic jsonrepair fallback
let jsonrepair = (s) => s
try {
  const mod = await import('jsonrepair')
  jsonrepair = mod.jsonrepair || mod.default || ((s) => s)
} catch {
  // jsonrepair optional fallback
}

export function parseLlmJson(rawOutput) {
  if (!rawOutput) return null
  if (typeof rawOutput === 'object') return rawOutput

  const cleaned = String(rawOutput || '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```$/i, '')
    .trim()

  try {
    return JSON.parse(cleaned)
  } catch (_e1) {
    try {
      return JSON.parse(jsonrepair(cleaned || '{}'))
    } catch (_e2) {
      const relaxed = cleaned.replace(/,\s*([}\]])/g, '$1')
      try {
        return JSON.parse(relaxed)
      } catch (_e3) {
        return null
      }
    }
  }
}

export const BATCH_SIZE = 10
export const MICRO_BATCH_SIZE = 5

/** URL canonical form: scheme/www/fragment hatao, tracking params hatao,
 * par known job-id query params (jk, currentJobId, gh_jid, jobId, id)
 * preserve karo taaki 83 Indeed viewjob?jk=... 1 mein collapse na hon. */
const PRESERVED_JOB_ID_PARAMS = ['jk', 'currentjobid', 'gh_jid', 'jobid', 'id']

export function normalizeJdUrl(rawUrl) {
  let u = String(rawUrl || '').trim()
  if (!u) return ''
  try {
    const withScheme = /^https?:\/\//i.test(u) ? u : `https://${u}`
    const parsed = new URL(withScheme)
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '')
    const path = parsed.pathname.toLowerCase().replace(/\/+$/, '')
    const kept = []
    for (const [k, v] of parsed.searchParams.entries()) {
      const kl = String(k || '').toLowerCase()
      if (PRESERVED_JOB_ID_PARAMS.includes(kl) && String(v || '').trim()) {
        kept.push([kl, String(v).trim().toLowerCase()])
      }
    }
    kept.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]))
    const qs = kept.length > 0
      ? `?${kept.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')}`
      : ''
    return `${host}${path}${qs}`
  } catch {
    let fallback = u.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '')
    const hashIdx = fallback.indexOf('#')
    if (hashIdx !== -1) fallback = fallback.slice(0, hashIdx)
    const qIdx = fallback.indexOf('?')
    if (qIdx === -1) return fallback.replace(/\/+$/, '')
    const base = fallback.slice(0, qIdx).replace(/\/+$/, '')
    const rawParams = fallback.slice(qIdx + 1).split('&').filter(Boolean)
    const kept = []
    for (const pair of rawParams) {
      const eq = pair.indexOf('=')
      if (eq === -1) continue
      const k = pair.slice(0, eq).trim().toLowerCase()
      const v = pair.slice(eq + 1).trim().toLowerCase()
      if (PRESERVED_JOB_ID_PARAMS.includes(k) && v) kept.push(`${k}=${v}`)
    }
    kept.sort()
    return kept.length > 0 ? `${base}?${kept.join('&')}` : base
  }
}

/**
 * Deduplicates scraped Jds by normalized URL, LinkedIn job id, sourceJobId,
 * or title::company::location fallback (multi-key, TeamF 28 Dec).
 * Prevents pagination overlaps and combined scrapers from counting identical jobs twice.
 */
export function deduplicateJds(jds = []) {
  if (!Array.isArray(jds)) return []
  const seen = new Set()
  const companyCounts = new Map()
  const GENERIC_COMPANIES = new Set(['', 'enterprise employer', 'not disclosed', 'unknown'])
  const maxPerCompany = 2
  const unique = []

  for (const job of jds) {
    if (!job || typeof job !== 'object') continue

    // TeamF 28 Dec duplicate-zero: ek hi JD tracking-param / www / http
    // variant URL ke saath dobara aa sakta hai, aur same title+company+
    // location wala repost alag URL se bhi. Saari keys check + add hoti
    // hain — koi ek match = duplicate. Location fallback mein hai taaki
    // alag sheher ki asal alag opening galti se na kate.
    const rawUrl = job.jobUrl || job.url || job.sourceUrl || ''
    const cleanUrl = rawUrl ? normalizeJdUrl(rawUrl) : ''
    const linkedinJobId = cleanUrl.match(/linkedin\.com\/jobs\/view\/(?:[^/?#]*-)?(\d{6,})/)?.[1] || ''

    const sourceJobId = job.sourceJobId || job.id || job.jobId || job.jk || ''
    const cleanId = sourceJobId ? String(sourceJobId).trim().toLowerCase() : ''

    const title = String(job.title || job.jobTitle || '').toLowerCase().replace(/\s+/g, ' ').trim()
    const rawCompany = job.company && typeof job.company === 'object'
      ? (job.company.name || job.company.title || job.company.label || job.company.companyName || '')
      : (job.company || job.companyName || '')
    const companyStr = String(rawCompany || '').toLowerCase().replace(/\s+/g, ' ').trim()
    const company = companyStr === '[object object]' ? '' : companyStr
    const location = String(typeof job.location === 'object' ? (job.location?.name || job.location?.city || '') : (job.location || ''))
      .toLowerCase().replace(/\s+/g, ' ').trim()
    const companyKey = company.replace(/\b(inc|llc|corp|corporation|ltd|co)\b\.?/gi, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()
    const fallbackKey = (title && companyKey) ? `${title}::${companyKey}::${location}` : ''

    const keys = [
      cleanUrl ? `url:${cleanUrl}` : '',
      linkedinJobId ? `li:${linkedinJobId}` : '',
      cleanId ? `id:${cleanId}` : '',
      fallbackKey ? `tc:${fallbackKey}` : '',
    ].filter(Boolean)

    if (keys.some((k) => seen.has(k))) continue
    keys.forEach((k) => seen.add(k))

    const normCompany = company
      .replace(/\b(inc|llc|corp|corporation|ltd|co)\b\.?/gi, '')
      .replace(/\s+/g, ' ')
      .trim()
    if (!GENERIC_COMPANIES.has(normCompany)) {
      const count = companyCounts.get(normCompany) || 0
      if (count >= maxPerCompany) continue
      companyCounts.set(normCompany, count + 1)
    }

    unique.push(job)
  }

  return unique
}

/**
 * Clean and prune JD text to remove boilerplate noise (EEO, benefits, culture)
 * and preserve technical requirements, stack, and responsibilities up to 2200 characters.
 */
export function pruneJdText(text = '') {
  if (!text || typeof text !== 'string') return ''
  const trimmed = text.trim()
  if (trimmed.length < 50) return trimmed

  // 1. Strip legal, EEO, accommodations, and benefits boilerplate
  const withoutEeo = trimmed
    .replace(/(?:equal employment opportunity|equal opportunity employer|we are an equal opportunity|eeo statement|benefits and perks|compensation & benefits|accommodations|reasonable accommodation)[\s\S]*$/i, '')
    .trim() || trimmed

  if (withoutEeo.length <= 2200) {
    return withoutEeo
  }

  // 2. If text is long (> 2200 chars), prioritize tech stack, qualifications, and responsibilities
  const match = withoutEeo.match(/(?:requirements|qualifications|skills|technical skills|tech stack|what you(?:'ll)? need|what we(?:'re)? looking for|to be considered|good fit|must have|who you are|what you will do|as a .*? you will|responsibilities)[\s\S]{300,2200}/i)
  if (match) {
    return match[0].trim()
  }

  return withoutEeo.slice(0, 2200).trim()
}

// --- 1. SKILL EXTRACTION PROMPT (PER-JD ANALYSIS) ---

export const SKILL_EXTRACTION_SYSTEM_PROMPT = `You are an elite Talent Taxonomy Engine specializing in skill extraction across IT, Engineering, Healthcare, Finance, Marketing, Operations, and Business roles.
Analyze the provided Job Description and extract ONLY concrete, resume-worthy domain skills, tools, software, regulatory standards, and professional methodologies.

DOMAIN SPECIFICATION:
- IT / Software / Data: Programming languages, frameworks, cloud platforms, databases, dev tools, and technical methodologies.
- Healthcare / Clinical: Clinical competencies, EHR/EMR systems (Epic, Cerner), medical procedures, patient assessment, compliance (HIPAA, BLS, ACLS).
- Finance / Accounting: Financial modeling, ERP systems (SAP, Oracle, NetSuite), valuation (DCF, LBO), accounting standards (GAAP, IFRS), financial tools (Bloomberg, Excel).
- Marketing / Sales / Ops: Core platforms (Salesforce, HubSpot, Google Ads), marketing tech, analytics tools, CRM, and domain methodologies.
- ANY Domain: Professional software, domain tools, regulatory frameworks, licenses, and concrete operational methodologies.

STRICT EXCLUSIONS (NEVER EXTRACT):
- Soft skills (e.g., communication, problem-solving, leadership, collaboration)
- Locations, state/country codes (e.g., UK, CA, US, NY, Texas, Remote, Hybrid)
- Metadata labels, disclaimers, and job board notices (e.g., AI-generated, Job description, Equal Opportunity, Benefits)
- Concatenated section titles or sentence fragments (e.g., OverviewWe, OpportunityWe, PositionWe)
- Job titles & seniority levels (e.g., Senior, Lead, Manager, Intern)
- Generic non-domain filler or vague nouns (e.g., insights, solutions, environment, server, data)
- Company names, benefits, education, and compensation details

OUTPUT FORMAT (STRICT JSON ONLY):
{
  "required": ["Domain Skill 1", "Core Tool 2"],
  "preferred": ["Bonus Competency 1", "Certification 2"]
}`

// Backward-compatible alias
export const JD_ANALYSIS_SYSTEM_PROMPT = SKILL_EXTRACTION_SYSTEM_PROMPT + PRECISION.jd

export function buildSkillExtractionUserMessage(jobTitle = '', jobDescription = '') {
  return `Job Title: ${jobTitle || 'Professional'}\n\nJob Description:\n${jobDescription || ''}`
}

// --- 1.5. LEAN 1-SHOT BATCH JD EXTRACTION PROMPT ---

export const buildBatchJdExtractionPrompt = (role, jdsTextList = []) => {
  return `You are an expert Technical Recruiter.
Target Role: "${role}"

TASK:
Analyze the following ${jdsTextList.length} Job Descriptions and extract every concrete tech skill named, exact JD spelling,, tools, and methodologies. 

RULES:
- Extract ONLY concrete hard skills (Languages, Frameworks, Cloud, Databases, Core Concepts).
- Do NOT extract generic soft skills (e.g., "team player", "communication").
- frequency = exact count of JDs (1 to totalJdsAnalyzed) whose text literally names the skill; count each JD at most 1 per skill.
- Return ONLY a valid JSON object matching the schema below. No markdown wrapping, no fluff.

SCHEMA:
{
  "totalJdsAnalyzed": ${jdsTextList.length},
  "skills": [
    {
      "name": "Canonical Skill Name (e.g. TypeScript, AWS, Docker)",
      "frequency": <number of JDs mentioning this skill>,
      "category": "language" | "framework" | "cloud" | "database" | "tool" | "concept"
    }
  ]
}

JOB DESCRIPTIONS:
${jdsTextList.map((jd, idx) => `--- JD #${idx + 1} ---\n${pruneJdText(jd)}`).join('\n\n')}` + PRECISION.jd;
};

/**
 * Executes a 1-shot batch LLM extraction across multiple JDs in a single request.
 * Drastically reduces latency and token cost by replacing per-JD iterations.
 */
export async function extractSkillsFromBatch1Shot({ role = 'Professional', jdsTextList = [], timeoutMs = 120000 } = {}) {
  if (!Array.isArray(jdsTextList) || jdsTextList.length === 0) {
    return { totalJdsAnalyzed: 0, skills: [] }
  }

  const prompt = buildBatchJdExtractionPrompt(role, jdsTextList)
  const response = await generateJdFree({
    stage: 'BATCH_1SHOT_JD_EXTRACTION',
    messages: [
      { role: 'user', content: prompt },
    ],
    maxTokens: 2500,
    timeoutMs,
  })

  let parsed = null
  try {
    parsed = JSON.parse(jsonrepair(response.text || '{}'))
  } catch (err) {
    console.warn(`[LlmJdAnalyzer] Failed to parse 1-shot batch JSON: ${err.message}`)
    return { totalJdsAnalyzed: jdsTextList.length, skills: [] }
  }

  const skills = Array.isArray(parsed?.skills) ? parsed.skills : []
  return {
    totalJdsAnalyzed: parsed?.totalJdsAnalyzed || jdsTextList.length,
    skills,
  }
}

// --- 2. CANONICAL MAPPING PROMPT (STEP 2 - TAXONOMY NORMALIZER) ---

export const TAXONOMY_NORMALIZER_SYSTEM_PROMPT = `You are a technical taxonomy normalizer.
You will receive an array of raw technical terms extracted from various job descriptions.

TASK:
1. Map each raw input term to its official, canonical industry name (e.g., "postgres" -> "PostgreSQL", "k8s" -> "Kubernetes", "power bi" -> "Power BI", "node js" -> "Node.js", "gcp" -> "Google Cloud Platform").
2. If an input term is generic noise, a soft skill, or not a concrete technical skill/tool/methodology (e.g., "communication", "insights", "analytics", "server"), map its canonical value to an empty string "".
3. Return the mapping for EVERY single input term in the array.

OUTPUT FORMAT (STRICT JSON OBJECT ONLY):
{
  "mappings": [
    { "term": "<exact input term>", "canonical": "<Standardized Name or ''>" }
  ]
}`

export function buildTaxonomyNormalizerUserMessage(terms = []) {
  return JSON.stringify(terms, null, 2)
}

// Preserved high-frequency synonym dictionary for instant 0ms lookups
export const CANONICAL_SYNONYMS = {
  // SQL and Relational Database Family
  'sql': 'SQL',
  'structured query language': 'SQL',
  'including sql': 'SQL',
  'oracle sql editor': 'SQL',
  'oracle sql': 'SQL',
  'sql server': 'SQL Server',
  'ms sql': 'SQL Server',
  't-sql': 'T-SQL',
  'pl/sql': 'PL/SQL',
  'postgres': 'PostgreSQL',
  'postgresql': 'PostgreSQL',
  'postgre sql': 'PostgreSQL',
  'mysql': 'MySQL',

  // Python and Data Science
  'python': 'Python',
  'python3': 'Python',
  'preferably python': 'Python',
  'pandas': 'Python (Pandas)',
  'numpy': 'NumPy',
  'scikit-learn': 'Scikit-Learn',
  'sklearn': 'Scikit-Learn',
  'statsmodels': 'Statistical Analysis',
  'statistical analysis': 'Statistical Analysis',
  'r': 'R',

  // Spreadsheets & Financial Modeling
  'excel': 'Excel',
  'ms excel': 'Excel',
  'microsoft excel': 'Excel',
  'spreadsheets': 'Excel',
  'spreadsheet modeling': 'Excel',
  'spreadsheet tools': 'Excel',
  'power query': 'Excel (Power Query)',
  'power pivot': 'Excel (Power Pivot)',
  'vba': 'Excel (VBA)',
  'google sheets': 'Google Sheets',

  // BI & Data Visualization
  'powerbi': 'Power BI',
  'power bi': 'Power BI',
  'ms power bi': 'Power BI',
  'microsoft power bi': 'Power BI',
  'power-bi': 'Power BI',
  'tableau': 'Tableau',
  'tableau software': 'Tableau',
  'tableau desktop': 'Tableau',
  'looker': 'Looker',
  'looker studio': 'Looker',
  'google looker': 'Looker',
  'bi': 'Business Intelligence (BI)',
  'business intelligence': 'Business Intelligence (BI)',
  'business intelligence platforms': 'Business Intelligence (BI)',
  'bi platforms': 'Business Intelligence (BI)',
  'microstrategy': 'MicroStrategy',
  'grafana': 'Grafana',

  // Cloud Data Warehousing & Big Data
  'snowflake': 'Snowflake',
  'databricks': 'Databricks',
  'bigquery': 'BigQuery',
  'bigqueryexperience': 'BigQuery',
  'google bigquery': 'BigQuery',
  'redshift': 'Amazon Redshift',
  'amazon redshift': 'Amazon Redshift',
  'dbt': 'dbt',
  'dbt core': 'dbt',
  'spark': 'Apache Spark',
  'pyspark': 'PySpark',
  'apache spark': 'Apache Spark',
  'airflow': 'Apache Airflow',
  'apache airflow': 'Apache Airflow',
  'kafka': 'Apache Kafka',
  'apache kafka': 'Apache Kafka',

  // Cloud Platforms
  'aws': 'AWS',
  'amazon web services': 'AWS',
  'gcp': 'Google Cloud',
  'google cloud platform': 'Google Cloud',
  'google cloud': 'Google Cloud',
  'azure': 'Microsoft Azure',
  'microsoft azure': 'Microsoft Azure',

  // Containers & Orchestration
  'k8s': 'Kubernetes',
  'kube': 'Kubernetes',
  'kubernetes': 'Kubernetes',
  'docker': 'Docker',

  // Web & Backend Frameworks
  'node': 'Node.js',
  'node.js': 'Node.js',
  'nodejs': 'Node.js',
  'node js': 'Node.js',
  'react': 'React',
  'react.js': 'React',
  'reactjs': 'React',
  'react js': 'React',
  'vue': 'Vue.js',
  'vue.js': 'Vue.js',
  'vuejs': 'Vue.js',
  'vue js': 'Vue.js',
  'next': 'Next.js',
  'next.js': 'Next.js',
  'nextjs': 'Next.js',
  'next js': 'Next.js',

  // ETL / ELT & Modeling
  'etl': 'ETL / ELT',
  'elt': 'ETL / ELT',
  'data modeling': 'Data Modeling',
  'data modelling': 'Data Modeling',
  'dimensional modeling': 'Data Modeling',
  'data mining': 'Data Mining',
  'data validation': 'Data Validation',
  'alteryx': 'Alteryx',
}

export const CORE_ROLE_ANCHORS = {
  'data-analyst': ['sql', 'excel', 'python', 'power bi', 'tableau'],
  'software-engineer': ['git', 'system design', 'unit / integration testing', 'docker', 'ci/cd'],
  'product-manager': ['product strategy', 'roadmapping', 'user research', 'agile / scrum'],
  'healthcare': ['patient care', 'electronic health records (ehr)', 'clinical assessment'],
  'finance-accounting': ['financial modeling', 'budgeting & forecasting', 'excel', 'financial reporting'],
}

// In-memory cache for normalized taxonomy terms
export const TAXONOMY_CANONICAL_CACHE = new Map()
export const MAX_CACHE_SIZE = 500

export function setTaxonomyCanonicalCache(term, canonical) {
  const low = String(term || '').toLowerCase().trim()
  if (!low) return
  if (!TAXONOMY_CANONICAL_CACHE.has(low) && TAXONOMY_CANONICAL_CACHE.size >= MAX_CACHE_SIZE) {
    const oldestKey = TAXONOMY_CANONICAL_CACHE.keys().next().value
    if (oldestKey) TAXONOMY_CANONICAL_CACHE.delete(oldestKey)
  }
  TAXONOMY_CANONICAL_CACHE.set(low, canonical)
}

// Pre-seed known synonyms and noise terms into cache
Object.entries(CANONICAL_SYNONYMS).forEach(([term, canon]) => {
  TAXONOMY_CANONICAL_CACHE.set(term.toLowerCase(), canon)
})
;['communication', 'insights', 'analytics', 'server', 'data', 'cloud', 'backend', 'into', 'your', 'our', 'us', 'position', 'overview', 'senior'].forEach((noise) => {
  TAXONOMY_CANONICAL_CACHE.set(noise, '')
})

/**
 * Normalizes a raw skill string to its canonical industry name
 */
export function normalizeCanonicalSkill(rawName = '') {
  if (!rawName || typeof rawName !== 'string') return null
  const sanitized = sanitizeSkillToken(rawName)
  if (!sanitized) return null
  const trimmed = sanitized.trim()
  if (trimmed.length < 2) return null

  const lower = trimmed.toLowerCase()
  if (BANNED_CROSS_DOMAIN_JUNK.has(lower)) return null

  if (TAXONOMY_CANONICAL_CACHE.has(lower)) {
    const cached = TAXONOMY_CANONICAL_CACHE.get(lower)
    return cached && cached.length > 0 ? cached : null
  }

  if (CANONICAL_SYNONYMS[lower]) {
    return CANONICAL_SYNONYMS[lower]
  }

  if (/^(into|your|our|us|position|overview|senior|insights?|server|data|it)$/i.test(trimmed)) {
    return null
  }

  if (!isConcreteTechSkill(trimmed)) {
    return null
  }

  return trimmed
}

/**
 * Step 1: Extracts raw required and preferred technical skills from a single JD
 */
export async function extractSkillsFromSingleJd({ jobTitle = '', jobDescription = '', timeoutMs = 60000 }) {
  if (!jobDescription || typeof jobDescription !== 'string' || jobDescription.trim().length < 20) {
    return { required: [], preferred: [] }
  }

  try {
    const response = await generateJdFree({
      messages: [
        { role: 'system', content: SKILL_EXTRACTION_SYSTEM_PROMPT + PRECISION.jd },
        { role: 'user', content: buildSkillExtractionUserMessage(jobTitle, jobDescription.slice(0, 3000)) },
      ],
      maxTokens: 1000,
      timeoutMs,
    })

    const raw = response?.text || '{}'
    let parsed
    try {
      parsed = JSON.parse(raw)
    } catch {
      parsed = JSON.parse(jsonrepair(raw))
    }

    const required = Array.isArray(parsed?.required) ? parsed.required : []
    const preferred = Array.isArray(parsed?.preferred) ? parsed.preferred : []

    return {
      required: required.map((s) => (typeof s === 'string' ? s.trim() : (s?.name || '')).trim()).filter(Boolean),
      preferred: preferred.map((s) => (typeof s === 'string' ? s.trim() : (s?.name || '')).trim()).filter(Boolean),
    }
  } catch (err) {
    console.warn(`[LlmJdAnalyzer] Step 1 extraction failed for "${jobTitle}":`, err.message)
    // Heuristic fallback for offline/test environments
    const heuristicSkills = extractSkillsFromJd(jobDescription)
    return {
      required: heuristicSkills,
      preferred: [],
    }
  }
}

/**
 * Step 2: Normalizes an array of raw technical terms into canonical industry names
 */
export async function normalizeTaxonomyWithLLM(rawTerms = [], timeoutMs = 60000) {
  if (!Array.isArray(rawTerms) || rawTerms.length === 0) {
    return new Map()
  }

  const resultMap = new Map()
  const uncachedTerms = []

  for (const term of rawTerms) {
    if (!term || typeof term !== 'string') continue
    const clean = term.trim()
    const low = clean.toLowerCase()

    if (CANONICAL_SYNONYMS[low]) {
      resultMap.set(clean, CANONICAL_SYNONYMS[low])
    } else if (TAXONOMY_CANONICAL_CACHE.has(low)) {
      resultMap.set(clean, TAXONOMY_CANONICAL_CACHE.get(low))
    } else {
      uncachedTerms.push(clean)
    }
  }

  if (uncachedTerms.length === 0) {
    return resultMap
  }

  const uniqueUncached = Array.from(new Set(uncachedTerms))

  try {
    const response = await generateJdFree({
      messages: [
        { role: 'system', content: TAXONOMY_NORMALIZER_SYSTEM_PROMPT + PRECISION.jd },
        { role: 'user', content: buildTaxonomyNormalizerUserMessage(uniqueUncached) },
      ],
      maxTokens: 2000,
      timeoutMs,
    })

    const raw = response?.text || '{}'
    let parsed
    try {
      parsed = JSON.parse(raw)
    } catch {
      parsed = JSON.parse(jsonrepair(raw))
    }

    const items = Array.isArray(parsed?.mappings)
      ? parsed.mappings
      : Array.isArray(parsed)
      ? parsed
      : (typeof parsed === 'object' && parsed !== null
          ? Object.entries(parsed).map(([k, v]) => ({ term: k, canonical: typeof v === 'string' ? v : v?.canonical || '' }))
          : [])
    for (const item of items) {
      if (item?.term) {
        const canonical = typeof item.canonical === 'string' ? item.canonical.trim() : ''
        setTaxonomyCanonicalCache(item.term, canonical)
        resultMap.set(item.term, canonical)
      }
    }
  } catch (err) {
    console.warn('[LlmJdAnalyzer] Step 2 taxonomy normalization failed, falling back to deterministic dictionary:', err.message)
    for (const term of uniqueUncached) {
      const fallback = normalizeCanonicalSkill(term) || ''
      setTaxonomyCanonicalCache(term, fallback)
      resultMap.set(term, fallback)
    }
  }

  // Ensure all requested terms have an entry
  for (const term of rawTerms) {
    if (!resultMap.has(term)) {
      const low = term.toLowerCase()
      resultMap.set(term, TAXONOMY_CANONICAL_CACHE.get(low) || normalizeCanonicalSkill(term) || '')
    }
  }

  return resultMap
}

/**
 * Analyzes a batch of JDs via Fast LLM Gateway (Groq / OpenRouter)
 * Combines Step 1 (parallel extraction) and Step 2 (taxonomy normalization)
 */
export async function analyzeJdBatch(jobsBatch = [], startIndex = 0) {
  if (!Array.isArray(jobsBatch) || jobsBatch.length === 0) return []

  // Step 1: Throttled extraction across batch with concurrency limit of 3
  const CONCURRENCY_LIMIT = 3
  const extractedResults = []
  for (let i = 0; i < jobsBatch.length; i += CONCURRENCY_LIMIT) {
    const chunk = jobsBatch.slice(i, i + CONCURRENCY_LIMIT)
    const chunkResults = await Promise.all(
      chunk.map((job) =>
        extractSkillsFromSingleJd({
          jobTitle: job.title || 'Untitled',
          jobDescription: job.description || job.text || job.normalizedDescription || '',
        })
      )
    )
    extractedResults.push(...chunkResults)
  }

  // Collect all unique raw terms across the batch
  const allRawTerms = new Set()
  const extractedPerJob = extractedResults.map((extracted, idx) => {
    const combined = [
      ...extracted.required.map((s) => ({ term: s, isRequired: true })),
      ...extracted.preferred.map((s) => ({ term: s, isRequired: false })),
    ]
    combined.forEach((c) => allRawTerms.add(c.term))
    return {
      jobIndex: startIndex + idx,
      rawSkills: combined,
    }
  })

  // Step 2: Single batch taxonomy normalization
  const taxonomyMap = await normalizeTaxonomyWithLLM(Array.from(allRawTerms))

  // Map canonical skills back to each job
  return extractedPerJob.map((job) => {
    const seenCanon = new Set()
    const skills = []

    for (const item of job.rawSkills) {
      const canonical = taxonomyMap.get(item.term) || normalizeCanonicalSkill(item.term)
      if (canonical && canonical.length >= 2) {
        const low = canonical.toLowerCase()
        if (!seenCanon.has(low)) {
          seenCanon.add(low)
          skills.push({
            canonicalName: canonical,
            category: 'tools',
            isRequired: item.isRequired,
          })
        }
      }
    }

    return {
      jobIndex: job.jobIndex,
      skills,
    }
  })
}

/**
 * Analyzes an entire pool of scraped JDs (e.g. 90-100 JDs),
 * computes exact frequency counts and percentages, and produces a normalized skill matrix.
 */
/**
 * Deterministic fallback corpus extraction for offline tests or when LLM gateway is unavailable.
 */
export async function fallbackCorpusExtraction(jds = [], role = 'Professional') {
  const dedupedJds = deduplicateJds(jds)
  const totalJds = dedupedJds.length
  const totalWeight = dedupedJds.reduce(
    (sum, j) => sum + (Number.isFinite(j?.purityWeight) ? j.purityWeight : 1), 0) || totalJds
  const analyzedJobs = []
  const skillOccurrences = new Map()
  const respOccurrences = new Map()
  const seniorityOccurrences = new Map()

  console.log(`[LlmJdAnalyzer] Running deterministic corpus extraction for ${totalJds} JDs (${role})...`)

  for (const job of dedupedJds) {
    const rawText = job.description || job.jobDescription || job.text || job.body || ''
    const cleanText = pruneJdText(rawText)
    const skills = groundSkillsForJd(extractSkillsFromJd(cleanText), `${job.title || ''}\n${rawText}`).kept
    const resps = extractResponsibilitiesFromJd(cleanText)
    const seniority = extractSenioritySignalsFromJd(cleanText)

    analyzedJobs.push({
      ...job,
      title: job.title || job.jobTitle || role,
      company: job.company || 'Enterprise Employer',
      location: job.location || 'United States',
      description: rawText,
      normalizedDescription: cleanText,
      skills,
      responsibilities: resps,
      senioritySignals: seniority,
    })

    new Set(skills).forEach((skill) => {
      const canonical = normalizeCanonicalSkill(skill) || skill
      if (/^(into|your|our|us|position|overview|senior|insights?|server|data|it)$/i.test(canonical)) return
      const lower = canonical.toLowerCase()
      if (!skillOccurrences.has(lower)) {
        skillOccurrences.set(lower, {
          canonicalName: canonical,
          category: 'tool',
          count: 0,
        })
      }
      skillOccurrences.get(lower).count += (Number.isFinite(job?.purityWeight) ? job.purityWeight : 1)
    })

    new Set(resps).forEach((resp) => {
      const lower = resp.toLowerCase()
      if (!respOccurrences.has(lower)) {
        respOccurrences.set(lower, { name: resp, count: 0 })
      }
      respOccurrences.get(lower).count += 1
    })

    new Set(seniority).forEach((sig) => {
      const lower = sig.toLowerCase()
      if (!seniorityOccurrences.has(lower)) {
        seniorityOccurrences.set(lower, { name: sig, count: 0 })
      }
      // Weighted count / weighted denominator (Point 9): before, the count was
      // unweighted and the denominator weighted, so the % got suppressed.
      seniorityOccurrences.get(lower).count += (Number.isFinite(job?.purityWeight) ? job.purityWeight : 1)
    })
  }

  const roleClean = String(role || '').toLowerCase().replace(/[^a-z0-9]+/g, '-')
  const roleAnchorList = CORE_ROLE_ANCHORS[roleClean] || (roleClean.includes('analyst') ? CORE_ROLE_ANCHORS['data-analyst'] : (roleClean.includes('engineer') || roleClean.includes('developer') ? CORE_ROLE_ANCHORS['software-engineer'] : []))

  const sortedSkills = Array.from(skillOccurrences.values()).sort((a, b) => b.count - a.count)

  const skills = sortedSkills.map((s, idx) => {
    const percentage = Math.round((s.count / totalWeight) * 100)
    const isAnchor = roleAnchorList.includes(s.canonicalName.toLowerCase())
    const isTopThree = idx < 3 && percentage >= 25 && s.count >= 2

    let priority = 'LOW'
    if (percentage >= 30 || isTopThree || (isAnchor && percentage >= 20)) {
      priority = 'HIGH'
    } else if (percentage >= 15 || idx < 8 || (isAnchor && percentage >= 10)) {
      priority = 'MEDIUM'
    }

    return {
      name: s.canonicalName,
      category: s.category || 'tool',
      count: s.count,
      frequency: s.count,
      percentage,
      frequencyRatio: Math.round((s.count / totalWeight) * 100) / 100,
      priority,
      requiredCount: s.count,
      preferredCount: 0,
      isCore: priority === 'HIGH',
    }
  })

  const responsibilities = Array.from(respOccurrences.values())
    .map((r) => ({
      name: r.name,
      frequency: r.count,
      frequencyRatio: Math.round((r.count / totalJds) * 100) / 100,
    }))
    .sort((a, b) => b.frequency - a.frequency)
    .slice(0, 15)

  const senioritySignals = Array.from(seniorityOccurrences.values())
    .map((s) => ({
      name: s.name,
      frequency: s.count,
      frequencyRatio: Math.round((s.count / totalWeight) * 100) / 100,
    }))
    .sort((a, b) => b.frequency - a.frequency)
    .slice(0, 10)

  return {
    discoveredSkills: skills,
    marketSkills: skills,
    responsibilities,
    senioritySignals,
    analyzedJobs,
    sampleSize: totalJds,
    totalAnalyzed: totalJds,
    analyzedAt: new Date().toISOString(),
    method: 'deterministic_fallback',
  }
}

export const INTERN_OR_ENTRY_LEVEL_SKILLS = new Set([
  'word', 'ms word', 'microsoft word',
  'powerpoint', 'ms powerpoint', 'microsoft powerpoint',
  'data entry', 'typing', 'filing', 'basic computer skills',
  'internet research', 'copy paste', 'general office',
  'excel basics', 'basic excel', 'spreadsheets basics',
  'internship', 'student', 'trainee', 'apprentice'
])

/**
 * Scalable micro-batch JD analysis: free chain primary, paid GPT-OSS fallback only (Gemini blocked 28 Dec 2026; function name legacy hai).
 * Chunks JDs into small groups of 5 JDs to prevent token truncation, timeouts, and hallucinated frequencies.
 */
export async function analyzeJdBatchWithGemini(role = 'Professional', jds = [], options = {}) {
  const dedupedJds = deduplicateJds(jds)
  if (!Array.isArray(dedupedJds) || dedupedJds.length === 0) {
    return {
      discoveredSkills: [],
      marketSkills: [],
      responsibilities: [],
      senioritySignals: [],
      analyzedJobs: [],
      sampleSize: 0,
      totalAnalyzed: 0,
    }
  }

  const expBucket = options.experienceBucket || '3-5'
  const isSenior = expBucket === '6-8' || expBucket === '8+'
  // Aditya decision 27 Dec 2026 IST 00:45: JD analysis completely free
  // primary (72-73 JD/minute measured), paid GPT-OSS only as fallback —
  // only when all free-chain models fail, visible/logged.
  // Never paid primary, whether the caller sends the old preferFreeModels or not.
  const { JD_PIPELINE_CONFIG, assertFreeModel, withPurityWeights } = await import('../../../jobs/marketJd/jdBucketPipeline.js')
  const requestedPaidModel = options?.paidFallbackModel
    || (options?.model && !String(options.model).endsWith(':free') ? options.model : null)
    || JD_PIPELINE_CONFIG.paidFallbackModel
  // Paid fallback sirf GPT-OSS: caller/env Gemini de to block + flag.
  if (requestedPaidModel && requestedPaidModel !== 'openai/gpt-oss-120b') {
    console.warn(`[ADMIN_FLAG] gemini_lane_blocked context=jd_paid_fallback model=${requestedPaidModel} action=replaced_with_gpt_oss`)
  }
  const paidFallbackModel = 'openai/gpt-oss-120b'
  // Free-only rule (Point 9, 27 Dec 2026 IST): paid fallback default
  // OFF. Only when explicit allowPaidFallback===true AND config/env opt-in
  // both hold will a paid model come into the cascade. paidFallbackOnly also
  // will not run paid without explicit approval — stop + flag.
  const allowPaidFallback = options?.allowPaidFallback === true
    && JD_PIPELINE_CONFIG.paidFallbackEnabled === true
  if (options?.paidFallbackOnly && !allowPaidFallback) {
    const err = new Error('JD free chain failed; paid fallback is off (free-only rule) — paid will not run without Aditya\'s explicit approval.')
    err.code = 'JD_FREE_FAILED_PAID_DISABLED'
    err.adminFlag = { kind: 'jd_free_analysis_failed', severity: 'review', reason: err.message,
      action: 'Refresh the bucket when the free model returns, or take fresh approval from Aditya for paid.' }
    throw err
  }
  // paidFallbackOnly: the pipeline called after seeing the free chain fail,
  // then paid only. Otherwise free chain first, paid as fallback at the end.
  const modelCascade = (options?.paidFallbackOnly
    ? [paidFallbackModel]
    : [
        ...JD_PIPELINE_CONFIG.backgroundFreeChain.map(assertFreeModel),
        ...(allowPaidFallback && paidFallbackModel ? [paidFallbackModel] : []),
      ]).filter((m, i, arr) => m && arr.indexOf(m) === i)
  // Batch 10 verified best in both lanes (99.5% skills correct).
  const batchSize = options?.batchSize || JD_PIPELINE_CONFIG.analysisBatchSize
  const totalJds = dedupedJds.length
  console.log(`[LlmJdAnalyzer] Starting scalable micro-batch analysis for ${totalJds} JDs (Role: "${role}")...`)

  // Step 1: Pre-process each JD with smart pruning
  const preparedJds = dedupedJds.map((jd, idx) => ({
    rawJob: jd,
    title: jd.title || jd.jobTitle || role,
    company: jd.company || 'Enterprise Employer',
    location: jd.location || 'United States',
    description: jd.description || jd.jobDescription || jd.text || jd.body || '',
    cleanText: pruneJdText(jd.description || jd.jobDescription || jd.text || jd.body || ''),
    index: idx,
  }))

  // Concurrency (Aditya 27 Dec 2026 IST 00:19-00:29): batch 10 ki calls
  // not sequential; 5 batches TOGETHER (5 batches = 5 requests, within the RPM cap of 20;
  // at 10 together the provider blocks with 429). Order preserved:
  // every batch's result in its own slot. If one batch fails, the other batches running alongside
  // do not stop; on 429, the free chain's next model
  // (cascade below); paid only as fallback on free chain fail.
  const totalBatches = Math.ceil(preparedJds.length / batchSize)
  const processBatch = async (batchIndex) => {
    const i = batchIndex * batchSize
    const batch = preparedJds.slice(i, i + batchSize)
    const batchNum = batchIndex + 1
    const batchJobs = []

    const formattedJobs = batch.map((item, bIdx) => {
      return `### Job #${bIdx + 1}: ${item.title} (${item.company})\n${item.cleanText}`
    }).join('\n\n---\n\n')

    const prompt = `You are an elite Talent Intelligence Engine specializing in recruitment and skills analysis across IT, Engineering, Healthcare, Finance, Marketing, and Operations.
Target Role: "${role}"
Batch: ${batch.length} live Job Descriptions.

TASK:
For EACH job description in this batch, extract:
1. "skills": High-leverage, concrete domain skills required for "${role}".
   - If IT / Software / Data: Extract programming languages, frameworks, cloud platforms, databases, dev tools, and technical methodologies.
   - If Healthcare / Clinical: Extract clinical competencies, EHR systems (Epic, Cerner), medical procedures, patient assessment, and compliance (HIPAA, BLS, ACLS).
   - If Finance / Accounting: Extract financial modeling, ERP systems (SAP, Oracle, NetSuite), valuation methods (DCF, LBO), accounting standards (GAAP, IFRS), and tools (Bloomberg, Excel).
   - If Marketing / Sales / Operations: Extract core platforms (Salesforce, HubSpot, Google Ads), marketing tech, analytics tools, CRM, and domain methodologies.
   - For ANY profession: Extract real tools, software, regulatory standards, and concrete operational methodologies.

STRICT NEGATIVE CONSTRAINTS (NEVER EXTRACT AS SKILLS):
- NEVER extract locations, state/country codes (e.g., "UK", "CA", "US", "NY", "Remote", "Hybrid").
- NEVER extract job board metadata, disclaimers, or labels (e.g., "AI-generated", "Job description", "Equal Opportunity", "Benefits").
- NEVER extract concatenated sentence fragments or section headers (e.g., "OverviewWe", "OpportunityWe", "PositionWe").
- DO NOT extract generic non-domain filler or vague nouns (e.g., "insights", "solutions", "environment", "server", "data").
- DO NOT extract generic soft skills (e.g. communication, teamwork, leadership).

2. "responsibilities": 2 to 4 concise, action-oriented core responsibilities for "${role}".
3. "senioritySignals": 1 to 3 seniority signals or experience requirements.

OUTPUT SCHEMA (STRICT JSON ONLY):
{
  "jobs": [
    {
      "jobIndex": 1,
      "skills": ["Domain Skill 1", "Domain Skill 2", "Software / Framework 3"],
      "responsibilities": ["Action-oriented core responsibility 1", "Core responsibility 2"],
      "senioritySignals": ["Experience requirement 1", "Seniority signal 2"]
    }
  ]
}

JOB DESCRIPTIONS IN BATCH:
${formattedJobs}`

    try {
      console.log(`[LlmJdAnalyzer] Processing micro-batch ${batchNum}/${totalBatches} (${batch.length} JDs)...`)
      let extractedJobsList = []
      let succeededModel = null
      let usedFreeModel = false
      const failedFreeModels = []
      let lastFreeFailureReason = null

      for (const candidateModel of modelCascade) {
        const isFreeModel = candidateModel.endsWith(':free')
        if (!isFreeModel) {
          // PAID FALLBACK visible/logged certain — all free candidates failed.
          console.warn(`[LlmJdAnalyzer] PAID FALLBACK micro-batch ${batchNum}/${totalBatches}: ${JSON.stringify({
            lane: 'paid_fallback',
            reason: lastFreeFailureReason || 'all_free_candidates_failed',
            failedFreeModels,
            selectedPaidModel: candidateModel,
            provider: 'openrouter',
          })}`)
        }
        // Reasoning-on can sometimes stall: one retry, then the chain's next free model.
        for (let attempt = 0; attempt < (isFreeModel ? 2 : 1) && !succeededModel; attempt++) {
        try {
          const response = await aiGateway.execute({
            provider: 'openrouter',
            preferredProvider: 'openrouter',
            model: candidateModel,
            systemPrompt: 'You are an expert talent taxonomy engine. Extract skills, responsibilities, and seniority signals strictly adhering to the JSON schema. No fluff, no markdown fences.',
            prompt,
            temperature: 0.1,
            responseFormat: 'json',
            stage: 'MARKET_JD_DYNAMIC_ANALYSIS',
            // Background: reasoning OFF fixed (Aditya 23:24) — batch 10 at 99.5% skills correct; reasoning-on only slower.
            ...(isFreeModel ? {
              reasoning: JD_PIPELINE_CONFIG.backgroundReasoning,
              maxTokens: JD_PIPELINE_CONFIG.backgroundMaxTokens,
              timeoutMs: JD_PIPELINE_CONFIG.backgroundTimeoutMs,
            } : { timeoutMs: 90000 }),
            allowFallback: false,
          })

          const rawOutput = response?.content || response?.text || response
          const parsedJson = parseLlmJson(rawOutput)
          const parsedList = Array.isArray(parsedJson?.jobs)
            ? parsedJson.jobs
            : (Array.isArray(parsedJson) ? parsedJson : [])

          if (parsedList.length > 0) {
            extractedJobsList = parsedList
            succeededModel = response?.model || candidateModel
            usedFreeModel = isFreeModel
            if (!isFreeModel) {
              console.warn(`[LlmJdAnalyzer] PAID FALLBACK COMPLETE ${JSON.stringify({
                batchNum,
                totalBatches,
                reason: lastFreeFailureReason || 'all_free_candidates_failed',
                failedFreeModels,
                selectedPaidModel: succeededModel,
                provider: response?.provider || 'openrouter',
                inputTokens: response?.tokens?.prompt ?? response?.usage?.prompt_tokens ?? null,
                outputTokens: response?.tokens?.completion ?? response?.usage?.completion_tokens ?? null,
                costUsd: response?.tokens?.cost ?? response?.usage?.cost ?? null,
              })}`)
            } else {
              console.log(`[LlmJdAnalyzer] Micro-batch ${batchNum}/${totalBatches} succeeded via ${succeededModel}`)
            }
            break
          }
          if (isFreeModel) {
            lastFreeFailureReason = 'empty_or_invalid_json'
            if (!failedFreeModels.includes(candidateModel)) failedFreeModels.push(candidateModel)
          }
          console.warn(`[LlmJdAnalyzer] Micro-batch ${batchNum}/${totalBatches} model ${candidateModel} returned empty/invalid JSON; trying next model in cascade.`)
        } catch (modelErr) {
          if (isFreeModel) {
            lastFreeFailureReason = String(modelErr?.message || modelErr)
            if (!failedFreeModels.includes(candidateModel)) failedFreeModels.push(candidateModel)
          }
          console.warn(`[LlmJdAnalyzer] Micro-batch ${batchNum}/${totalBatches} model ${candidateModel} failed (${modelErr?.message || modelErr}); trying next model in cascade.`)
        }
        }
      }

      if (!succeededModel || extractedJobsList.length === 0) {
        throw new Error(`All models in cascade failed for micro-batch ${batchNum}`)
      }

      batch.forEach((item, bIdx) => {
        const found = extractedJobsList.find((ej) => ej.jobIndex === bIdx + 1) || extractedJobsList[bIdx] || {}
        const rawSkills = Array.isArray(found.skills) ? found.skills : []
        const rawResps = Array.isArray(found.responsibilities) ? found.responsibilities : []
        const rawSeniority = Array.isArray(found.senioritySignals) ? found.senioritySignals : []

        // Fallback per-job if LLM missed it
        const candidateSkills = rawSkills.length > 0
          ? rawSkills.map(normalizeCanonicalSkill).filter((s) => s && isConcreteTechSkill(s))
          : extractSkillsFromJd(item.cleanText).filter(isConcreteTechSkill)
        // Grounding gate (Point 9): an extracted skill must be in the actual JD.
        // An invented skill will not enter the bucket; the dropped list will stay on the job
        // as a flag (not silent). Rollback:
        // JD_GROUNDING_GATE=off / options.groundingGate=false.
        const grounding = groundSkillsForJd(candidateSkills,
          `${item.title}\n${item.description || item.cleanText}`, options)
        const effectiveSkills = grounding.kept.length > 0
          ? grounding.kept
          : extractSkillsFromJd(item.cleanText).filter(isConcreteTechSkill)

        const effectiveResps = rawResps.length > 0
          ? rawResps.map((r) => String(r).trim()).filter(Boolean)
          : extractResponsibilitiesFromJd(item.cleanText)

        const effectiveSeniority = rawSeniority.length > 0
          ? rawSeniority.map((s) => String(s).trim()).filter(Boolean)
          : extractSenioritySignalsFromJd(item.cleanText)

        batchJobs.push({
          ...item.rawJob,
          title: item.title,
          company: item.company,
          location: item.location,
          description: item.description,
          normalizedDescription: item.cleanText,
          skills: Array.from(new Set(effectiveSkills)),
          groundingDropped: grounding.dropped,
          groundingUnverifiable: grounding.unverifiable,
          responsibilities: Array.from(new Set(effectiveResps)),
          senioritySignals: Array.from(new Set(effectiveSeniority)),
          analysisModel: succeededModel, // provenance: which model analysed it
          analysisLane: usedFreeModel ? 'free_primary' : 'paid_fallback',
        })
      })

    } catch (err) {
      // Free chain + paid fallback both fail = batch fail; the caller
      // will keep analysed-so-far. Not silently onward with deterministic.
      err.code = 'JD_ANALYSIS_FREE_AND_PAID_FALLBACK_FAILED'
      throw err
    }
    return batchJobs
  }

  const concurrency = Math.max(1, options?.concurrency || JD_PIPELINE_CONFIG.analysisConcurrency || 5)
  const batchSlots = new Array(totalBatches).fill(null)
  let nextBatch = 0
  let firstFreeError = null
  const worker = async () => {
    for (;;) {
      const batchIndex = nextBatch++
      if (batchIndex >= totalBatches) return
      // If one batch fails, the other batches do not stop (Aditya 27 Dec);
      // every batch itself tries the free chain, then paid fallback.
      try {
        batchSlots[batchIndex] = await processBatch(batchIndex)
      } catch (err) {
        firstFreeError = firstFreeError || err
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, totalBatches) }, worker))
  const analyzedJobs = batchSlots.flatMap((jobs) => jobs || [])
  if (firstFreeError) {
    firstFreeError.analysedSoFar = analyzedJobs.length
    throw firstFreeError
  }

  // Step 1.5: Jev System One Decision Filter
  const allExtractedCandidates = Array.from(new Set(
    analyzedJobs.flatMap((j) => j.skills || [])
  ))
  const { validSkills: jevApprovedSkills } = await classifySkillsWithJev(allExtractedCandidates, role)
  const jevApprovedSet = new Set(jevApprovedSkills.map((s) => s.toLowerCase()))

  // Step 2: Deterministic Mathematical Aggregation (100% Accurate Counting)
  const skillOccurrences = new Map()
  const respOccurrences = new Map()
  const seniorityOccurrences = new Map()

  // Purity weight: a specialization JD's contribution is more, an off-spec one's less.
  const totalWeight = analyzedJobs.reduce(
    (sum, j) => sum + (Number.isFinite(j?.purityWeight) ? j.purityWeight : 1), 0) || totalJds
  for (const job of analyzedJobs) {
    const jobWeight = Number.isFinite(job?.purityWeight) ? job.purityWeight : 1
    const jobSkills = new Set((job.skills || [])
      .map((s) => normalizeCanonicalSkill(s) || s)
      .filter((s) => s && isConcreteTechSkill(s) && jevApprovedSet.has(s.toLowerCase()))
    )
    for (const skill of jobSkills) {
      if (!isConcreteTechSkill(skill)) continue
      if (/^(into|your|our|us|position|overview|senior|insights?|server|data|it)$/i.test(skill)) continue
      const lower = skill.toLowerCase()
      if (isSenior && INTERN_OR_ENTRY_LEVEL_SKILLS.has(lower)) continue
      if (!skillOccurrences.has(lower)) {
        skillOccurrences.set(lower, {
          canonicalName: skill,
          category: 'tool',
          count: 0,
          rawCount: 0,
        })
      }
      skillOccurrences.get(lower).count += jobWeight
      skillOccurrences.get(lower).rawCount += 1
    }

    const jobResps = new Set((job.responsibilities || []).map((r) => String(r).trim()).filter(Boolean))
    for (const resp of jobResps) {
      const lower = resp.toLowerCase()
      if (!respOccurrences.has(lower)) {
        respOccurrences.set(lower, { name: resp, count: 0 })
      }
      respOccurrences.get(lower).count += 1
    }

    const jobSeniority = new Set((job.senioritySignals || []).map((s) => String(s).trim()).filter(Boolean))
    for (const sig of jobSeniority) {
      const lower = sig.toLowerCase()
      if (!seniorityOccurrences.has(lower)) {
        seniorityOccurrences.set(lower, { name: sig, count: 0 })
      }
      seniorityOccurrences.get(lower).count += jobWeight
    }
  }

  const roleClean = String(role || '').toLowerCase().replace(/[^a-z0-9]+/g, '-')
  const roleAnchorList = CORE_ROLE_ANCHORS[roleClean] || (roleClean.includes('analyst') ? CORE_ROLE_ANCHORS['data-analyst'] : (roleClean.includes('engineer') || roleClean.includes('developer') ? CORE_ROLE_ANCHORS['software-engineer'] : []))

  const sortedSkills = Array.from(skillOccurrences.values()).sort((a, b) => b.count - a.count)

  const marketSkills = sortedSkills.map((s, idx) => {
    const percentage = Math.round((s.count / totalWeight) * 100)
    const isAnchor = roleAnchorList.includes(s.canonicalName.toLowerCase())
    const isTopThree = idx < 3 && percentage >= 25 && s.count >= 2

    let priority = 'LOW'
    if (percentage >= 30 || isTopThree || (isAnchor && percentage >= 20)) {
      priority = 'HIGH'
    } else if (percentage >= 15 || idx < 8 || (isAnchor && percentage >= 10)) {
      priority = 'MEDIUM'
    }

    return {
      name: s.canonicalName,
      category: s.category || 'tool',
      count: s.count,
      frequency: s.count,
      percentage,
      frequencyRatio: Math.round((s.count / totalWeight) * 100) / 100,
      priority,
      requiredCount: s.count,
      preferredCount: 0,
      isCore: priority === 'HIGH',
    }
  })

  const responsibilities = Array.from(respOccurrences.values())
    .map((r) => ({
      name: r.name,
      frequency: r.count,
      frequencyRatio: Math.round((r.count / totalJds) * 100) / 100,
    }))
    .sort((a, b) => b.frequency - a.frequency)
    .slice(0, 15)

  const senioritySignals = Array.from(seniorityOccurrences.values())
    .map((s) => ({
      name: s.name,
      frequency: s.count,
      frequencyRatio: Math.round((s.count / totalWeight) * 100) / 100,
    }))
    .sort((a, b) => b.frequency - a.frequency)
    .slice(0, 10)

  console.log(`[LlmJdAnalyzer] ✔ Analysis complete: Discovered ${marketSkills.length} market skills across ${totalJds} JDs.`)

  return {
    discoveredSkills: marketSkills,
    marketSkills,
    responsibilities,
    senioritySignals,
    analyzedJobs,
    sampleSize: totalJds,
    totalAnalyzed: totalJds,
    analyzedAt: new Date().toISOString(),
    method: 'scalable_micro_batch_free_gptoss',
    grounding: {
      droppedCount: analyzedJobs.reduce((n, j) => n + (j.groundingDropped?.length || 0), 0),
      droppedSkills: [...new Set(analyzedJobs.flatMap((j) => j.groundingDropped || []))].slice(0, 30),
      unverifiableJobs: analyzedJobs.filter((j) => j.groundingUnverifiable > 0).length,
    },
    paidFallbackUsed: analyzedJobs.some((j) => j.analysisLane === 'paid_fallback'),
  }
}

/**
 * Backward-compatible entrypoint: Analyzes an entire pool of JDs and produces a normalized skill matrix.
 */
export async function analyzeAndAggregateJdCorpus(rawJds = [], bucketKey = '') {
  const dedupedJds = deduplicateJds(rawJds)
  if (dedupedJds.length === 0) {
    return {
      totalAnalyzed: 0,
      marketSkills: [],
      discoveredSkills: [],
      responsibilities: [],
      senioritySignals: [],
      analyzedJobs: [],
      sampleSize: 0,
    }
  }

  const [roleKey, expPart] = (bucketKey || '').split('::')
  const roleClean = (dedupedJds[0]?.title || roleKey || 'Professional')
    .replace(/-/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())

  // TeamF 28 Dec: paid fallback sirf poori free chain fail hone par
  // (cascade andar free pehle hai), kill switch config mein hai.
  return await analyzeJdBatchWithGemini(roleClean, dedupedJds, {
    experienceBucket: expPart || '3-5',
    allowPaidFallback: JD_PIPELINE_CONFIG.paidFallbackEnabled === true,
  })
}

export default {
  deduplicateJds,
  SKILL_EXTRACTION_SYSTEM_PROMPT,
  buildSkillExtractionUserMessage,
  TAXONOMY_NORMALIZER_SYSTEM_PROMPT,
  buildTaxonomyNormalizerUserMessage,
  CANONICAL_SYNONYMS,
  CORE_ROLE_ANCHORS,
  TAXONOMY_CANONICAL_CACHE,
  normalizeCanonicalSkill,
  extractSkillsFromSingleJd,
  normalizeTaxonomyWithLLM,
  analyzeJdBatch,
  analyzeAndAggregateJdCorpus,
  buildBatchJdExtractionPrompt,
  extractSkillsFromBatch1Shot,
  pruneJdText,
  analyzeJdBatchWithGemini,
  fallbackCorpusExtraction,
}
