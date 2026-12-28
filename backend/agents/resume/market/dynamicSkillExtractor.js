import { llmGateway } from '../../../ai/gateway/llmGateway.js'
import { PRECISION } from '../../../ai/promptPrecision.js'
import { jsonrepair } from 'jsonrepair'
import crypto from 'crypto'
import natural from 'natural'
import { recordLearningSignal } from './marketLearning.js'
import { JD_PIPELINE_CONFIG, assertFreeModel } from '../../../jobs/marketJd/jdBucketPipeline.js'
import { isSoftSkillName, hasHardToolToken } from '../../../services/skillCasing.js'

// In-memory LRU cache to prevent repeated LLM calls on identical JD texts
export const JD_SKILL_CACHE = new Map()
export const MAX_CACHE_SIZE = 500

export function clearJdSkillCache() {
  JD_SKILL_CACHE.clear()
}

export const COMMON_STOP_WORDS = new Set([
  'and', 'the', 'with', 'for', 'you', 'will', 'are', 'have', 'our', 'team',
  'experience', 'years', 'work', 'working', 'ability', 'skills', 'role',
  'candidate', 'business', 'company', 'strong', 'equal', 'opportunity',
  'requirements', 'preferred', 'qualifications', 'including', 'across',
  'demonstrated', 'proficient', 'knowledge', 'responsibilities', 'duties',
  'bachelor', 'master', 'degree', 'computer', 'science', 'engineering',
  'written', 'verbal', 'communication', 'problem', 'solving', 'environment',
  'engineer', 'analyst', 'developer', 'specialist', 'manager', 'lead',
  'looking', 'join', 'help', 'build', 'create', 'support', 'high', 'quality',
  'collaborate', 'partners', 'stakeholders', 'teams', 'solutions', 'systems'
])

export const STATE_AND_COUNTRY_CODES = new Set([
  'UK', 'CA', 'US', 'USA', 'EU', 'NA', 'APAC', 'EMEA',
  'AL', 'AK', 'AZ', 'AR', 'CO', 'CT', 'DE', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY',
  'LA', 'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ', 'NM', 'NY', 'NC',
  'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC', 'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY', 'DC'
])

export const ALLOWED_2_LETTER_TECH_ACRONYMS = new Set([
  'BI', 'ML', 'CI', 'CD', 'DB', 'OS', 'UI', 'UX', 'IP', 'QA', 'AR', 'VR', 'MR', 'XR', 'DL'
])

export const BANNED_GENERIC_WORDS = new Set([
  'ai-generated', 'ai generated', 'generated', 'disclaimer', 'overviewwe', 'opportunitywe',
  'uk', 'ca', 'us', 'usa', 'remote', 'hybrid', 'onsite', 'on-site',
  // Prepositions & Pronouns
  'into', 'your', 'our', 'their', 'his', 'her', 'its', 'us', 'we', 'you', 'them',
  'with', 'from', 'about', 'above', 'below', 'under', 'over', 'across', 'through',
  // Common sentence openers & generic business nouns
  'overview', 'position', 'role', 'insights', 'insight', 'server', 'servers',
  'senior', 'junior', 'lead', 'staff', 'principal', 'intern', 'entry', 'level',
  'candidate', 'applicant', 'requirements', 'qualifications', 'responsibilities',
  'opportunity', 'company', 'organization', 'client', 'stakeholders', 'teams',
  'experience', 'years', 'working', 'ability', 'skills', 'knowledge', 'understanding',
  'solutions', 'environment', 'business', 'process', 'management', 'delivery',
  'data', 'it', 'ai', 'bi', 'information', 'technology', 'system', 'systems',
  'desktop', 'mobile', 'web', 'application', 'applications', 'platform', 'platforms',
  'pipeline', 'pipelines', 'dashboard', 'dashboards', 'report', 'reports', 'reporting',
  'development', 'developer', 'engineer', 'analyst', 'specialist', 'manager',
  'high', 'scale', 'fast', 'deep', 'strong', 'solid', 'proven', 'excellent',
  'good', 'great', 'best', 'well', 'such', 'other', 'various', 'relevant',
  'description', 'analytics', 'employer', 'competitive', 'salary', 'benefits',
  'health', 'dental', 'vision', 'hands', 'performing',
  // Additional stop words & action verbs
  'and', 'the', 'for', 'will', 'are', 'have', 'work', 'join', 'help', 'build', 'create', 'support',
  'bachelor', 'master', 'degree', 'computer', 'science', 'engineering', 'written', 'verbal',
  'communication', 'problem', 'solving', 'equal', 'preferred', 'demonstrated', 'proficient',
  'proficiency', 'must', 'should', 'can', 'may', 'collaborate', 'collaborating', 'collaboration',
  'require', 'required', 'requiring', 'plus', 'including', 'include', 'includes', 'familiar',
  'familiarity', 'expertise', 'deliver', 'delivering', 'ensure', 'ensuring', 'maintain', 'maintaining',
  // Non-skill generic traits & company-name fragments
  'usd', 'job-related', 'writing', 'reading comprehension', 'english comprehension',
  'judgment', 'consistency', 'attention to detail', 'reasoning', 'written reasoning',
  'sourcing', 'completeness', 'research', 'planning', 'program', 'power', 'operating',
  'control', 'microsoft', 'google', 'legal', 'privacy', 'bias'
])

export function canonicalizeExtractedSkill(token = '') {
  if (!token || typeof token !== 'string') return ''
  const trimmed = token.trim()
  const low = trimmed.toLowerCase().replace(/\s+/g, ' ')
  if (/^(?:llms?|large\s+language\s+models?(?:\s*\(llms?\))?)$/i.test(low)) return 'LLMs'
  if (/^(?:prompt\s+design|prompt\s+engineering|prompting\s+frameworks?)$/i.test(low)) return 'Prompt Engineering'
  if (/^(?:apis?|rest\s*apis?|restful\s*apis?|rest)$/i.test(low)) return 'REST APIs'
  if (/^(?:etl|etl\s*\/\s*elt|extract\s+transform\s+load(?:\s*\(etl\))?)$/i.test(low)) return 'ETL / ELT'
  if (/^(?:javascript|java\s*script)$/i.test(low)) return 'JavaScript'
  if (/^(?:(?:ms|microsoft)\s+)?sql\s*server$|^microsoft\s+sql$/i.test(low)) return 'SQL Server'
  if (/^agile(?:\s+(?:methodolog(?:y|ies)|methods|environment|delivery(?:\s+models?)?))?$/i.test(low)) return 'Agile'
  return trimmed
}

export const ALLOWED_LOWERCASE_TOOLS = new Set([
  'sql', 'aws', 'gcp', 'dbt', 'git', 'r', 'sas', 'etl', 'elt', 'dax',
  'python', 'java', 'react', 'vue', 'node', 'scala', 'rust', 'redis', 'kafka', 'spark', 'linux', 'c', 'c++', 'c#', 'excel',
  'salesforce', 'hubspot', 'quickbooks', 'workday', 'figma', 'autocad', 'tableau', 'sap'
])

// Banned cross-domain contaminated terms
export const BANNED_CROSS_DOMAIN_JUNK = new Set([
  'nuix', 'relativityone', 'concordance', 'ipro ecapture', 'equivio', 'clearwell', 'summation', 'encase', 'ftk',
  'image annotation', 'video annotation', 'data labeling', 'data annotation', 'frame-level segmentation',
  'timestamping', 'ai training', 'ai content review', 'text annotation', 'rubric evaluation', 'content rating',
  'cgmp', 'cgmp guidelines', 'hplc', 'usp testing', 'standard operating procedures (sop)', 'sop', 'icd coding', 'healthcare credentialing',
  'autocad', 'cmms', 'transit planning', 'operations planning', 'transit dataset analysis',
  'mitre att&ck framework', 'symantec data loss prevention', 'threatmetrix', 'microsoft purview', 'microsoft sentinel', 'data loss prevention',
  'decision-making', 'qualitative data analysis', 'qualitative research', 'persona development',
  'similar relational database', 'similar data transformation', 'similar dashboard softwareability',
  'comparable business intelligence', 'visualization platformability', 'visualization platform.ability',
  'statistical computing language', 'online research', 'search engine evaluation', 'quality audits', 'quality review',
  'document review', 'named entity recognition (ner)', 'taxonomy tagging', 'dataset curation', 'content review',
  'object recognition', 'dataset quality validation', 'methodology documentation', 'accuracy.lead',
  'annotation tools', 'data manipulation tools', 'intelligence analysis applications', 'database review',
  'database management', 'data evaluation', 'quality assessment', 'data quality assurance', 'anomaly identification',
  'audit', 'rdemonstrated communication', 'interpersonal', 'query functions', 'health-related', 'problem-solving',
  'business requirements documentation', 'user acceptance testing', 'inventory analytics', 'configuration', 'integrations',
  'workflow automation', 'datasets', 'finance systems', 'budget-versus-actuals', 'crm data', 'genai tools'
])

export function sanitizeSkillToken(token = '') {
  if (!token || typeof token !== 'string') return ''
  let clean = token.trim()

  // 1. Strip leading prepositions/adjectives
  clean = clean.replace(/^(?:including|such\s+as|preferably|similar|comparable|demonstrated|advanced|basic|strong|solid|proficient\s+in|experience\s+with|knowledge\s+of|ability\s+to|proficiency\s+in)\s+/i, '').trim()

  // 2. Strip trailing filler
  clean = clean.replace(/\s+(?:and|or|with|in|the|platforms?|tools?|systems?|software|suite)$/i, '').trim()

  // 3. Dot sentence boundary guard (e.g. "Salesforce.Experience" -> "Salesforce")
  if (/\.[A-Z]/.test(clean)) {
    const parts = clean.split('.')
    if (parts.length === 2 && parts[0].length >= 3 && /^[A-Za-z]+$/.test(parts[0]) && !/^(?:accuracy|platform|lead|decision|visualization)$/i.test(parts[0])) {
      clean = parts[0]
    } else {
      return ''
    }
  }

  // 4. Strip glued CamelCase suffix bleed (e.g. "BigQueryExperience" -> "BigQuery")
  if (clean.toLowerCase() !== 'netsuite') {
    clean = clean.replace(/(?:Experience|Knowledge|Skills|Ability|Platform|Platforms|Tools|Suite|Systems)$/, '').trim()
  }

  return clean
}

/**
 * Strict Multi-Domain & IT Entity Validation Guard
 * Validates whether a token represents a real concrete domain skill, tool, software,
 * standard, or methodology rather than an English stop word, pronoun, location, or disclaimer.
 */
export function isConcreteTechSkill(token) {
  if (!token || typeof token !== 'string') return false
  let clean = sanitizeSkillToken(token)
  if (!clean) return false

  // Strip leading/trailing conjunctions or prepositions if phrase was captured
  clean = clean.replace(/^(?:and|or|with|as\s+well\s+as|in|the|a|an|of|for|to)\s+/i, '').trim()
  clean = clean.replace(/\s+(?:and|or|with|in|the|platforms?|tools?|systems?)$/i, '').trim()

  const low = clean.toLowerCase()
  const upper = clean.toUpperCase()

  // 28 Dec hard/soft fix: soft skills hard nahi ("Communication" tool
  // nahi hai); asal tool token wala phrase hard hai chahe 3+ shabd ho.
  if (isSoftSkillName(clean)) return false
  // Asal tool token ("Power BI", "Microsoft Power BI") generic-word
  // barrier se pehle hard hai — warna Power BI hi gir jaata tha.
  if (hasHardToolToken(clean) && clean.length >= 2 && clean.length <= 35) return true

  // Banned cross-domain contaminated terms guard
  if (BANNED_CROSS_DOMAIN_JUNK.has(low)) return false

  // Length limits
  if (clean.length < 2 || clean.length > 35) return false

  // Pure digits or punctuation
  if (/^\d+$/.test(clean) || /^[^a-zA-Z0-9]+$/.test(clean)) return false

  // 1. Geo code barrier (UK, CA, US, NY, TX, etc.)
  if (STATE_AND_COUNTRY_CODES.has(upper) && !ALLOWED_2_LETTER_TECH_ACRONYMS.has(upper)) return false

  // 2. 2-letter uppercase validation: ONLY allow recognized technical abbreviations
  if (clean.length === 2 && clean === upper && !ALLOWED_2_LETTER_TECH_ACRONYMS.has(clean)) {
    return false
  }

  // 3. CamelCase pronoun concatenation barrier (e.g. OverviewWe, OpportunityWe, PositionWe)
  if (/(?:We|You|Our|The|This|They|Are|Have|With|And|Who|Will|Can|Must|Should|Could|May|Job|Role|Team)$/.test(clean)) {
    return false
  }

  // 4. Section header prefix barrier
  if (/^(?:Overview|Opportunity|Summary|Description|Position|About|Responsibilities|Qualifications|Benefits|Requirements|Welcome|Join|Looking|Seeking|Compensation|Salary)[A-Z]/.test(clean)) {
    return false
  }

  // 5. Hyphenated disclaimer barrier (e.g. AI-generated, self-motivated, fast-paced)
  if (clean.includes('-')) {
    if (/^(?:ai-(?:generated|assisted|written|created)|full-time|part-time|day-to-day|hands-on|end-to-end|self-motivated|fast-paced|results-driven|detail-oriented|cross-functional|high-performing|well-established|equal-opportunity|on-site|remote-friendly)$/i.test(clean)) {
      return false
    }
  }

  // 6. Specifically block common non-skill two-letter words
  if (/^(?:us|it|at|or|in|to|do|as|by|on|if|is|be|an|am|so|no|my|he|we|uk|ca)$/i.test(clean)) {
    return false
  }

  // 7. Banned generic words & prepositions
  if (BANNED_GENERIC_WORDS.has(low) && !ALLOWED_2_LETTER_TECH_ACRONYMS.has(clean)) return false

  // 8. Multi-word phrase validation: disallow phrases that are conversational fragments or all stop words
  const words = clean.split(/\s+/)
  if (words.length > 1) {
    const conversationalPronouns = new Set(['into', 'your', 'our', 'their', 'his', 'her', 'its', 'us', 'we', 'you', 'them', 'who'])
    if (words.every((w) => BANNED_GENERIC_WORDS.has(w.toLowerCase()))) {
      return false
    }
    if (words.some((w) => conversationalPronouns.has(w.toLowerCase()))) {
      return false
    }
  }

  return true
}

export const isGenuineTechnicalSkill = isConcreteTechSkill

export const DYNAMIC_EXTRACTOR_SYSTEM_PROMPT = `You are a Universal ATS Skill & Technology Extractor.
Your job is to read raw Job Description text from ANY industry domain (SWE, Data Analytics, Generative AI, Healthcare, Embedded, Salesforce, Finance, Biotech, etc.) and extract all specific technical skills, tools, frameworks, languages, and methodologies required.

RULES:
1. Extract ONLY concrete tools, languages, software, platforms, libraries, cloud services, and technical methodologies.
2. DO NOT extract generic soft skills or vague nouns (e.g. "team player", "leadership", "communication", "fast-paced", "passion").
3. Preserve canonical casing (e.g., "FastMCP", "dbt", "LangGraph", "Power BI", "PostgreSQL", "Nextflow", "Apex", "PyTorch").
4. Assign each tool to one of these semantic categories:
   - "languages_frameworks" (programming languages, web/app frameworks)
   - "cloud_devops" (AWS, Docker, CI/CD, K8s, infra)
   - "database_data" (SQL, Snowflake, BigQuery, dbt, Spark, ETL, warehouses)
   - "messaging_streaming" (Kafka, Redis, RabbitMQ, SQS, event buses)
   - "ai_ml" (RAG, LLMs, PyTorch, LangChain, computer vision, NLP)
   - "testing_quality" (Jest, PyTest, Cypress, Selenium, TDD)
   - "domain_specialized" (Tools unique to domain, e.g. Epic EHR, SAP S/4HANA, Simulink, AutoCAD)

OUTPUT FORMAT (JSON ONLY):
{
  "skills": [
    { "name": "FastMCP", "category": "ai_ml" },
    { "name": "Python", "category": "languages_frameworks" },
    { "name": "Kafka", "category": "messaging_streaming" }
  ],
  "seniority": "Senior",
  "minYears": 4
}`

/**
 * Assigns a semantic category based on known heuristics when LLM is bypassed
 */
export function assignHeuristicCategory(skill = '') {
  const low = (typeof skill === 'string' ? skill : '').toLowerCase() // Round76: ['SQL'] category fake nahi
  if (/kafka|redis|rabbitmq|sqs|sns|pub\/sub|celery|event/i.test(low)) return 'messaging_streaming'
  if (/aws|azure|gcp|docker|kubernetes|k8s|ci\/cd|terraform|helm|ansible|devops/i.test(low)) return 'cloud_devops'
  if (/sql|snowflake|bigquery|dbt|spark|postgres|mongo|database|etl|warehouse/i.test(low)) return 'database_data'
  if (/test|jest|pytest|cypress|selenium|tdd|qa/i.test(low)) return 'testing_quality'
  if (/rag|llm|langchain|langgraph|fastmcp|vllm|pytorch|tensorflow|chromadb|ai|ml|nlp|vision/i.test(low)) return 'ai_ml'
  if (/epic|ehr|hl7|fhir|sap|s\/4hana|biopython|nextflow|gatk|blast|simulink|autocad|salesforce|apex/i.test(low)) return 'domain_specialized'
  return 'languages_frameworks'
}

/**
 * Extracts skills dynamically from JD text via the free JD model chain
 * (JD analysis is free-models-only; paid fallback stays OFF), with
 * in-memory caching, self-learning persistence, and heuristic fallback.
 */
export async function extractSkillsDynamically(jdText = '', options = {}) {
  if (!jdText || typeof jdText !== 'string' || jdText.trim().length < 30) {
    return { skills: [], categories: {}, seniority: 'Mid-Level', minYears: 0, source: 'empty_input' }
  }

  const cleanText = jdText.slice(0, 4000).trim()
  const hash = crypto.createHash('md5').update(cleanText).digest('hex')

  // Check cache first (0ms, 0 cost)
  if (JD_SKILL_CACHE.has(hash)) {
    return JD_SKILL_CACHE.get(hash)
  }

  // Tier 1: Fast LLM Structured Extraction
  if (!options.bypassLLM) {
    try {
      let response = null
      let lastFreeError = null
      for (const freeModel of JD_PIPELINE_CONFIG.backgroundFreeChain.map(assertFreeModel)) {
        try {
          response = await llmGateway.generate({
            purpose: 'market_jd_analysis',
            stage: 'MARKET_JD_DYNAMIC_ANALYSIS',
            model: freeModel,
            allowFallback: false,
            reasoning: JD_PIPELINE_CONFIG.backgroundReasoning,
            messages: [
              { role: 'system', content: DYNAMIC_EXTRACTOR_SYSTEM_PROMPT + PRECISION.jd },
              { role: 'user', content: `Extract technical skills and tools from this Job Description:\n\n${cleanText}` },
            ],
            temperature: 0.1,
            maxTokens: 1500,
            responseFormat: { type: 'json_object' },
            preferredProvider: 'openrouter',
            timeoutMs: 60000,
          })
          break
        } catch (freeErr) {
          lastFreeError = freeErr
          console.warn(`[DynamicSkillExtractor] free model ${freeModel} failed (${freeErr?.message || freeErr}); trying next free model. Paid fallback stays OFF.`)
        }
      }
      if (!response) throw lastFreeError || new Error('All free JD analysis models failed; paid fallback is off.')

      const rawJson = response?.text || '{}'
      let parsed = null
      try {
        parsed = JSON.parse(rawJson)
      } catch {
        parsed = JSON.parse(jsonrepair(rawJson))
      }

      if (parsed && Array.isArray(parsed.skills) && parsed.skills.length > 0) {
        const categories = {}
        const skillNames = []

        parsed.skills.forEach((s) => {
          const rawName = (typeof s === 'string' ? s : s?.name || '').trim()
          const name = canonicalizeExtractedSkill(rawName)
          const cat = s?.category || 'languages_frameworks'
          if (name && name.length >= 2 && name.length <= 35 && isConcreteTechSkill(name)) {
            skillNames.push(name)
            categories[name.toLowerCase()] = cat
          }
        })

        const result = {
          skills: Array.from(new Set(skillNames)),
          categories,
          seniority: parsed.seniority || 'Mid-Level',
          minYears: parsed.minYears || 0,
          source: 'dynamic_llm',
        }

        // Cache result (LRU eviction if at limit)
        if (JD_SKILL_CACHE.size >= MAX_CACHE_SIZE) {
          const firstKey = JD_SKILL_CACHE.keys().next().value
          JD_SKILL_CACHE.delete(firstKey)
        }
        JD_SKILL_CACHE.set(hash, result)

        // Tier 2: Self-Learning Persistence (Async background record to LearningSignal)
        if (options.roleKey) {
          Promise.all(
            result.skills.slice(0, 5).map((sk) =>
              recordLearningSignal({
                signalType: 'MARKET_SKILL_TREND',
                roleKey: options.roleKey,
                experienceBucket: options.experienceBucket || 'all',
                signal: sk,
                evidence: { jdSnippet: cleanText.slice(0, 200) },
                confidence: 0.9,
                source: 'dynamic_skill_extractor',
              }).catch(() => {})
            )
          ).catch(() => {})
        }

        return result
      }
    } catch (llmErr) {
      console.warn('[DynamicSkillExtractor] LLM extraction fallback to heuristic:', llmErr.message)
    }
  }

  // Tier 3: Deterministic Heuristic Fallback (Capitalized Tech N-Gram & Acronym Extractor)
  const heuristicResult = extractSkillsHeuristically(cleanText)
  
  // Cache heuristic fallback as well
  if (JD_SKILL_CACHE.size >= MAX_CACHE_SIZE) {
    const firstKey = JD_SKILL_CACHE.keys().next().value
    JD_SKILL_CACHE.delete(firstKey)
  }
  JD_SKILL_CACHE.set(hash, heuristicResult)

  return heuristicResult
}

/**
 * Deterministic Heuristic Extractor:
 * Finds capitalized technical terms, acronyms (2-5 uppercase letters: e.g. GCP, ETL, IAM, LLM, SDK),
 * camelCase/PascalCase tokens (e.g. LangGraph, TensorFlow, PostgreSQL),
 * hyphenated tools (e.g. ci-cd, scikit-learn), and noun phrases following indicator patterns
 * ("experience with", "proficiency in", "knowledge of", "hands-on with").
 */
export function extractSkillsHeuristically(text = '') {
  if (!text || typeof text !== 'string') {
    return {
      skills: [],
      categories: {},
      seniority: 'Mid-Level',
      minYears: 0,
      source: 'heuristic_fallback',
    }
  }

  const found = new Set()
  const categories = {}

  // 1. Capitalized technical acronyms & abbreviations (2-5 uppercase letters, e.g. GCP, ETL, IAM, LLM, SDK, AWS, SQL, API, RAG, dbt)
  const acronymMatches = text.match(/\b[A-Z]{2,5}\b|\b[a-z][A-Z0-9]+\b|\b[A-Z][a-z]+[A-Z][a-zA-Z]*\b|\b[A-Z]{1,5}\d{1,4}\b/g) || []
  for (const acr of acronymMatches) {
    if (['US', 'IT', 'AT', 'OR', 'IN', 'TO', 'DO'].includes(acr)) continue
    if (isConcreteTechSkill(acr)) {
      found.add(acr)
      categories[acr.toLowerCase()] = assignHeuristicCategory(acr)
    }
  }

  // 2. Technical pattern captures (e.g. Node.js, Next.js, .NET, C++, C#, CI/CD, Power BI, REST APIs)
  const patternMatches = text.match(/\b(?:[A-Za-z0-9]+(?:\.[a-z]{2,4})|\.NET|C\+\+|C#|CI\/CD|Power\s+BI|REST(?:ful)?\s+APIs?)\b/gi) || []
  for (const pat of patternMatches) {
    const trimmed = pat.trim()
    if (isConcreteTechSkill(trimmed)) {
      found.add(trimmed)
      categories[trimmed.toLowerCase()] = assignHeuristicCategory(trimmed)
    }
  }

  // 3. CamelCase/PascalCase technical compounds & specialized suffixes (e.g. LangGraph, TensorFlow, PostgreSQL, ChromaDB, Biopython, Nextflow)
  const compoundMatches = text.match(/\b[A-Z][a-z]+[A-Z][a-zA-Z]+\b|\b[A-Z][a-z]*(?:[Ff]low|[Pp]ython|[Dd]b|[Ss]ql|[Gg]raph|[Mm]cp|[Hh]ub|[Ll]ab|[Ss]cript|[Bb]ox|[Bb]ase|[Ss]tack)\b/g) || []
  for (const cmp of compoundMatches) {
    const trimmed = cmp.trim()
    if (isConcreteTechSkill(trimmed)) {
      found.add(trimmed)
      categories[trimmed.toLowerCase()] = assignHeuristicCategory(trimmed)
    }
  }

  // 4. Hyphenated technical tools (e.g. ci-cd, scikit-learn, spring-boot, react-native)
  const hyphenMatches = text.match(/\b[a-zA-Z0-9]+-[a-zA-Z0-9]+(?:-[a-zA-Z0-9]+)?\b/g) || []
  for (const hyp of hyphenMatches) {
    if (isConcreteTechSkill(hyp) && !/^(?:pre-requisite|full-time|part-time|day-to-day|hands-on|end-to-end)$/i.test(hyp)) {
      found.add(hyp)
      categories[hyp.toLowerCase()] = assignHeuristicCategory(hyp)
    }
  }

  // 5. Noun phrases following indicator clauses: "experience with", "proficiency in", "knowledge of", "hands-on with"
  const indicatorRegex = /(?:experience with|proficiency in|knowledge of|hands-on with|familiarity with|expertise in)\s+([A-Za-z0-9#+, \t/-]+(?:\.[A-Za-z0-9#+]+)*(?:[A-Za-z0-9#+, \t/-]+)*)/gi
  let indMatch
  while ((indMatch = indicatorRegex.exec(text)) !== null) {
    const chunk = indMatch[1] || ''
    const parts = chunk.split(/[,/]\s*|\s+(?:and|or|as\s+well\s+as)\s+/i).map((p) => p.trim())
    for (const p of parts) {
      let pClean = p.replace(/[.!?]+$/, '').trim()
      pClean = pClean.replace(/^(?:and|or|with|as\s+well\s+as|in|the|a|an|of|for|to)\s+/i, '').trim()
      pClean = pClean.replace(/\s+(?:in|on|at|for|to|with|from|by|across|within|into)\s+.*$/i, '').trim()
      pClean = pClean.replace(/\s+(?:and|or|with|in|the|platforms?|tools?|systems?|pipelines?)$/i, '').trim()
      if (isConcreteTechSkill(pClean)) {
        const canonical = canonicalizeExtractedSkill(pClean.toLowerCase() === 'dbt' ? 'dbt' : pClean)
        found.add(canonical)
        categories[canonical.toLowerCase()] = assignHeuristicCategory(canonical)
      }
    }
  }

  // 6. Two-word capitalized domain platforms (e.g. Epic Systems, Apache Spark, Google Cloud)
  const twoWordMatches = text.match(/\b[A-Z][a-z]+\s+[A-Z][a-z]+\b/g) || []
  for (const phrase of twoWordMatches) {
    const trimmed = phrase.trim()
    const low = trimmed.toLowerCase()
    const words = low.split(/\s+/)
    if (isConcreteTechSkill(trimmed) && /systems|platform|cloud|analytics|database|studio|bi|engine|services/i.test(words[1]) && !BANNED_GENERIC_WORDS.has(words[0])) {
      found.add(trimmed)
      categories[low] = assignHeuristicCategory(trimmed)
    }
  }

  // 7. Well-known base languages & core tech when present in text
  const coreTech = ['python', 'java', 'sql', 'docker', 'kubernetes', 'git', 'snowflake', 'tableau', 'excel', 'spark', 'kafka', 'redis', 'airflow', 'dbt']
  const lowerText = text.toLowerCase()
  for (const ct of coreTech) {
    const rx = new RegExp(`\\b${ct}\\b`, 'i')
    if (rx.test(lowerText)) {
      const canon = ct.charAt(0).toUpperCase() + ct.slice(1)
      const name = ct === 'sql' ? 'SQL' : ct === 'dbt' ? 'dbt' : canon
      found.add(name)
      categories[ct] = assignHeuristicCategory(ct)
    }
  }

  return {
    skills: Array.from(found).slice(0, 35),
    categories,
    seniority: 'Mid-Level',
    minYears: 0,
    source: 'heuristic_fallback',
  }
}

export default {
  extractSkillsDynamically,
  extractSkillsHeuristically,
  assignHeuristicCategory,
  isConcreteTechSkill,
  canonicalizeExtractedSkill,
  BANNED_CROSS_DOMAIN_JUNK,
  sanitizeSkillToken,
  BANNED_GENERIC_WORDS,
  DYNAMIC_EXTRACTOR_SYSTEM_PROMPT,
  JD_SKILL_CACHE,
  clearJdSkillCache,
}
