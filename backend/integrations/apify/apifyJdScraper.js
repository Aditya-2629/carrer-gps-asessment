/**
 * Apify Job Description Scraper Adapter — Career GPS Resume Agent V3
 *
 * Reuses the official `apify-client` library.
 * Executes an Apify job-scraping actor (configurable via APIFY_JOB_ACTOR_ID),
 * retrieves candidate job postings from the dataset, and handles
 * exponential backoff, retry logic, and timeouts.
 */

import { ApifyClient } from 'apify-client'
import { apifyKeyPool } from '../../utils/smartKeyPool.js'
import { costTracker } from '../../utils/costTracker.js'
import { settleApifyRunCost } from '../../utils/apifyRunCost.js'
import {
  CHEAP_APIFY_JOB_ACTOR,
  cheapChargeCapUsd,
  buildCheapActorInput,
  normalizeScrapedJd,
} from './cheapActorInput.js'
import { deduplicateJds } from '../../agents/resume/market/llmJdSkillAnalyzer.js'

export { cheapChargeCapUsd, buildCheapActorInput, normalizeScrapedJd }

/**
 * Normalizes company name from string or object ({ name, title, label })
 * so "[object Object]" can never leak into stored JDs.
 */
export function normalizeCompanyString(rawCompany, fallback = 'Enterprise Employer') {
  if (!rawCompany) return fallback
  if (typeof rawCompany === 'string') {
    const t = rawCompany.trim()
    return (t && t !== '[object Object]') ? t : fallback
  }
  if (typeof rawCompany === 'object') {
    const val = rawCompany.name || rawCompany.title || rawCompany.label || rawCompany.companyName || ''
    const t = String(val || fallback).trim()
    return (t && t !== '[object Object]') ? t : fallback
  }
  const s = String(rawCompany).trim()
  return (s && s !== '[object Object]') ? s : fallback
}

/**
 * Explicit maxTotalChargeUsd for non-cheap actors (including Indeed fallback).
 */
export function indeedChargeCapUsd(maxItems = 35) {
  const n = Math.min(200, Math.max(1, Math.floor(Number(maxItems) || 35)))
  return Math.max(0.05, Math.ceil((0.05 + n * 0.005) * 10000) / 10000)
}

export function actorChargeCapUsd(actorId = '', maxItems = 35) {
  const id = String(actorId || '').toLowerCase()
  if (id.includes('cheap')) return cheapChargeCapUsd(maxItems)
  if (id.includes('indeed')) return indeedChargeCapUsd(maxItems)
  const n = Math.min(200, Math.max(1, Math.floor(Number(maxItems) || 35)))
  return Math.max(0.05, Math.ceil((0.05 + n * 0.005) * 10000) / 10000)
}

// Per-day Apify spend hard-stop ledger (reset automatically on UTC day rollover)
let _dailySpendDay = new Date().toISOString().slice(0, 10)
let _dailySpendUsd = 0

function _rollDailySpendIfNeeded() {
  const today = new Date().toISOString().slice(0, 10)
  if (today !== _dailySpendDay) {
    _dailySpendDay = today
    _dailySpendUsd = 0
  }
}

export function getDailyApifySpendUsd() {
  _rollDailySpendIfNeeded()
  return _dailySpendUsd
}

export function recordDailyApifySpendUsd(amountUsd) {
  _rollDailySpendIfNeeded()
  const n = Number(amountUsd)
  if (Number.isFinite(n) && n > 0) _dailySpendUsd += n
  return _dailySpendUsd
}

export function resetDailyApifySpendForTest() {
  _dailySpendDay = new Date().toISOString().slice(0, 10)
  _dailySpendUsd = 0
}

export function isDailyApifyBudgetExceeded() {
  _rollDailySpendIfNeeded()
  const raw = process.env.APIFY_DAILY_BUDGET_USD
  if (raw === undefined || raw === null || String(raw).trim() === '') return false
  const limit = Number(raw)
  if (!Number.isFinite(limit) || limit <= 0) return false
  return _dailySpendUsd >= limit
}

/**
 * Paid fallback policy (Bug 3):
 * - Primary 0 results => NEVER auto-fire paid Indeed fallback (hard error/alarm).
 * - Primary > 0 && < target => fallback allowed if daily budget permits.
 */
export function shouldAllowPaidFallback({ primaryCount = 0, targetCount = 8 } = {}) {
  const primary = Number(primaryCount) || 0
  const target = Number(targetCount) || 8
  if (primary <= 0) return false
  if (isDailyApifyBudgetExceeded()) return false
  return primary < target
}

export const DEFAULT_APIFY_JOB_ACTOR = CHEAP_APIFY_JOB_ACTOR
export const FALLBACK_APIFY_JOB_ACTOR = 'misceres/indeed-scraper'
export const DEFAULT_MAX_CANDIDATES = 100 // Scaled to 100 JDs
export const DEFAULT_TIMEOUT_MS = 300000  // 5 minutes for 100 items
export const DEFAULT_MAX_RETRIES = 3

/**
 * Round 4 (28 Dec): prod APIFY_JOB_ACTOR_ID env se aata hai, code se
 * confirm nahi hota kaunsa actor set hai. Schema actor ke hisaab se
 * alag hai, isliye har call site ek hi classifier use karega:
 *  - harvestapi/*            -> jobTitles/locations/maxItems(per title)
 *  - bebity / cheap_scraper / *linkedin-jobs* -> titles/locations/rows
 *    (per title x location) + saveOnlyUniqueItems
 *  - *indeed*                -> position/country/maxItems
 *  - unknown                 -> linkedin-jobs schema assume (maujooda
 *    behaviour, prod todna nahi) par loud warn, taaki logs se actor
 *    mismatch turant dikhe. Default (env na ho) harvestapi hai.
 */
export function classifyApifyJobActor(actorId = '') {
  const id = String(actorId || '').toLowerCase()
  if (id.includes('harvestapi')) return { schema: 'harvest', known: true }
  if (id.includes('indeed')) return { schema: 'indeed', known: true }
  if (id.includes('bebity') || id.includes('cheap') || id.includes('linkedin-jobs') || id.includes('linkedin_job')) {
    return { schema: 'linkedin-jobs', known: true }
  }
  return { schema: 'linkedin-jobs', known: false }
}

export function warnIfUnknownActor(actorId, where) {
  const c = classifyApifyJobActor(actorId)
  if (!c.known) {
    console.warn(`[Apify JdScraper] UNKNOWN actor "${actorId}" (${where}) — linkedin-jobs schema (titles/locations/rows) assume kiya. Prod env APIFY_JOB_ACTOR_ID verify karo, galat schema = khaali/charge-risk scrape.`)
  }
  return c
}

/**
 * Dataset read limit: input ke maxItems/rows PER-TITLE (harvest) ya
 * PER-TITLE-x-LOCATION (linkedin-jobs) hain. Pehle listItems limit
 * wahi per-search number tha — 110 target par sirf ~28 items padhe
 * jaate the, baaki scrape charge hoke bhi truncate. Total yahan banta
 * hai, cap 250 (charge pehle hi ho chuka, padhna free hai).
 */
export function datasetLimitForInput(input = {}, totalLimit = null) {
  const titles = Array.isArray(input.jobTitles) ? input.jobTitles.length
    : Array.isArray(input.titles) ? input.titles.length : 1
  const locations = Array.isArray(input.locations) ? input.locations.length : 1
  const per = input.maxItems || input.rows || input.maxJobs || 40
  const computed = input.jobTitles ? per * titles : per * titles * locations
  return Math.min(250, Math.max(totalLimit || 0, computed, per))
}

/**
 * Calibrated Boolean Search Query Generator
 * Builds high-precision queries for Apify actors with negative keyword exclusion.
 */
export function buildCalibratedSearchQuery(role = 'Data Analyst') {
  const cleanRole = String(role || '').trim()

  if (/data\s*analyst/i.test(cleanRole)) {
    return {
      jobTitles: [
        'Data Analyst',
        'Business Intelligence Analyst',
        'Analytics Engineer',
        'BI Analyst',
      ],
      // Negative boolean query for actors supporting search text
      queryFilter: '"Data Analyst" -litigation -ediscovery -hplc -annotation -chemist -cad -paralegal',
    }
  }

  if (/software\s*engineer/i.test(cleanRole)) {
    return {
      jobTitles: [
        'Software Engineer',
        'Backend Engineer',
        'Full Stack Engineer',
      ],
      queryFilter: '"Software Engineer" -civil -mechanical -plumbing -hvac',
    }
  }

  return {
    jobTitles: [cleanRole],
    queryFilter: cleanRole.includes(' ') && cleanRole.split(' ').length > 2
      ? cleanRole
      : `"${cleanRole}"`,
  }
}

/**
 * Builds input payload for harvestapi/linkedin-job-search actor (fast API-based scraper).
 * Injects calibrated boolean search queries, specialization context, and seniority prefixes dynamically.
 */
export function buildHarvestActorInput({ role, specialization = 'general', location = 'United States', maxItems = 40, experienceBucket = '3-5' } = {}) {
  const { jobTitles, queryFilter: baseQueryFilter } = buildCalibratedSearchQuery(role)
  const cleanSpec = String(specialization || '').trim()
  const hasSpec = Boolean(cleanSpec && cleanSpec.toLowerCase() !== 'general')

  const baseRole = jobTitles[0] || role || 'Data Analyst'
  const applySeniority = (title) => {
    if ((experienceBucket === '6-8' || experienceBucket === '8+') && !/\b(?:senior|lead|principal|staff|director)\b/i.test(title)) {
      return `Senior ${title}`
    }
    if (experienceBucket === '0-2' && !/\b(?:junior|entry|associate|graduate)\b/i.test(title)) {
      return `Junior ${title}`
    }
    return title
  }

  let finalTitles
  if (hasSpec) {
    const qualifySpec = (t) => (t.toLowerCase().includes(cleanSpec.toLowerCase()) ? t : `${cleanSpec} ${t}`)
    const specFront = qualifySpec(baseRole)
    const specBack = baseRole.toLowerCase().includes(cleanSpec.toLowerCase()) ? baseRole : `${baseRole} ${cleanSpec}`
    finalTitles = Array.from(new Set([
      applySeniority(specFront),
      applySeniority(specBack),
      ...jobTitles.slice(1, 3).map((t) => applySeniority(qualifySpec(t))),
    ]))
  } else {
    finalTitles = Array.from(new Set([applySeniority(baseRole), ...jobTitles.slice(1, 3).map(applySeniority)]))
  }

  let queryFilter = baseQueryFilter || ''
  if (experienceBucket === '3-5' || experienceBucket === '6-8' || experienceBucket === '8+') {
    queryFilter = `${queryFilter ? `${queryFilter} ` : ''}-junior -"entry level" -entry-level -"new grad" -intern -internship -trainee`.trim()
  }
  if (hasSpec) {
    const specLow = cleanSpec.toLowerCase()
    const negBySpec = specLow.includes('health')
      ? ' -chemical -chemicals -workday -hris -manufacturing -automotive -retail'
      : specLow.includes('fintech')
        ? ' -healthcare -medicaid -clinical -pharma -nursing'
        : specLow.includes('supply')
          ? ' -healthcare -medicaid -clinical -nursing -ediscovery'
          : specLow.includes('ai') || specLow.includes('genai')
            ? ' -hplc -wet-lab -ediscovery -litigation'
            : ''
    queryFilter = `${queryFilter ? `${queryFilter} ` : ''}${cleanSpec}${negBySpec}`.trim()
  }

  // TeamF 28 Dec duplicate/overspend fix: harvestapi maxItems PER
  // title x location hai (22 Dec proof: 50 x 3 titles = ~150 aaye the).
  // Total target ko titles mein baanto, warna 110 x 4 titles = 440 tak
  // charge ho sakta tha. ceil taaki 35 wala matching minimum na toote
  // (36 cap), 110 par cap 112 — 2 extra, duplicate charge se sasta.
  const totalTarget = Math.max(12, Math.min(maxItems, 110))
  const perTitle = Math.max(1, Math.ceil(totalTarget / Math.max(1, finalTitles.length)))
  return {
    jobTitles: finalTitles,
    locations: [location],
    maxItems: perTitle,
    postedLimit: 'month',
    sortBy: 'relevance',
    ...(queryFilter ? { queryFilter } : {}),
  }
}

/**
 * Filters scraped JDs against normalized candidate seniority level.
 * Rejects intern/junior roles for senior candidates and vice versa.
 */
export function filterJdsBySeniority(jds = [], experienceBucket = '3-5') {
  if (!Array.isArray(jds) || jds.length === 0) return []

  const seniorRejectRegex = /\b(intern|internship|co-op|coop|student|trainee|apprentice|entry[\s-]level|junior|jr\.?|new\s+grad|university\s+graduate)\b/i
  // Round3: 3-5 bucket kept Principal/Director/VP/Staff titles — their
  // skill demands pollute a mid-level bucket (purity leak). Senior/Lead
  // stay (legit at 3-5); clear exec/principal titles go. 0-2 also
  // rejects Manager titles.
  const midRejectRegex = /\b(intern|internship|co-op|coop|student|trainee|apprentice|entry[\s-]level|junior|jr\.?|new\s+grad|university\s+graduate|principal|staff|director|vp|vice\s+president|head\s+of|chief|c[teof]o)\b/i
  const juniorRejectRegex = /\b(senior|sr\.?|lead|principal|staff|director|vp|vice\s+president|head\s+of|chief|manager)\b/i

  return jds.filter((jd) => {
    const title = String(jd.title || jd.jobTitle || '').trim()
    if (!title) return true

    if (experienceBucket === '6-8' || experienceBucket === '8+') {
      if (seniorRejectRegex.test(title)) {
        return false
      }
    } else if (experienceBucket === '3-5') {
      if (midRejectRegex.test(title)) {
        return false
      }
    } else if (experienceBucket === '0-2') {
      if (juniorRejectRegex.test(title)) {
        return false
      }
    }
    return true
  })
}

/**
 * Strict Domain Relevance & False-Positive Disqualification Filter
 * Prevents non-domain jobs from contaminating a role's market intelligence bucket.
 */
export function filterJdsByDomainRelevance(jds = [], roleKey = 'data-analyst', specialization = 'general') {
  if (!Array.isArray(jds)) return []
  const cleanRole = String(roleKey || '').toLowerCase()
  const specLow = String(specialization || 'general').toLowerCase().trim()

  return jds.filter((j) => {
    const title = String(j.title || j.positionName || j.jobTitle || '').toLowerCase()
    const desc = String(j.description || j.jobDescription || j.text || j.body || '').toLowerCase()
    const combined = `${title} ${desc}`

    // 0. Explicit Specialization Guard (prevent cross-industry contamination)
    if (specLow && specLow !== 'general') {
      if (specLow.includes('health')) {
        const isOffDomainHealth = /\b(?:workday\s+hris|human\s+resources\s+information\s+system|chemical\s+plant|petrochemical|oil\s*&\s*gas|semiconductor\s+fab|automotive\s+assembly)\b/i.test(combined)
        const hasHealthAnchor = /\b(?:healthcare|medicaid|medicare|hipaa|payer|claims|clinical|fhir|hl7|ehr|hospital)\b/i.test(combined)
        if (isOffDomainHealth && !hasHealthAnchor) return false
      } else if (specLow.includes('fintech')) {
        const isOffDomainFin = /\b(?:hipaa|medicaid|medicare|clinical\s+trial|nursing|hospital\s+bed|wet\s+lab)\b/i.test(combined)
        const hasFinAnchor = /\b(?:fintech|banking|payment|kyc|aml|credit|trading|financial)\b/i.test(combined)
        if (isOffDomainFin && !hasFinAnchor) return false
      } else if (specLow.includes('supply')) {
        const isOffDomainSc = /\b(?:medicaid|nursing|clinical\s+trial|ediscovery|litigation)\b/i.test(combined)
        const hasScAnchor = /\b(?:supply\s+chain|logistics|inventory|warehouse|procurement|erp|sku)\b/i.test(combined)
        if (isOffDomainSc && !hasScAnchor) return false
      }
    }

    // 1. Data Analyst / BI Analyst / AI Analyst Domain Guard
    if (cleanRole.includes('data-analyst') || cleanRole.includes('data analyst') || cleanRole.includes('ai-analyst') || cleanRole.includes('ai analyst') || cleanRole.includes('business-intelligence') || cleanRole.includes('bi-analyst')) {
      const disqualifiedTitle = /\b(ediscovery|litigation\s+review|paralegal|hplc|wet\s+lab|chemist|chemistry|pipette|clinical\s+lab|specimen|phlebotomist|image\s+annotat\w*|video\s+annotat\w*|data\s+labeling|data\s+annotat\w*|annotation\s+specialist|content\s+review\w*|search\s+engine\s+evaluat\w*|rater|autocad|cmms|hvac|transit\s+plann\w*|bus\s+schedule\w*|soc\s+analyst|cyber\s+threat|security\s+operations|offensive\s+security|penetration\s+test\w*|pentest\w*|siem|threat\s+hunting|red\s+team|data\s+entry|data\s+reviewer\w*|dataset\s+quality\s+reviewer|ai\s+data\s+review\w*|data\s+collector|data\s+leakage|generalist|staff\s+analyst\s+trainee)\b/i.test(title)
      if (disqualifiedTitle) return false

      const isSecurityMisfit = /\b(offensive\s+security|penetration\s+test(?:ing|er)?|pentest(?:er|ing)?|burp\s+suite|metasploit|siem|soc\s+analyst|red\s+team)\b/i.test(desc) && !/\b(power\s+bi|tableau|sql|analytics|kpi|forecast)\b/i.test(title)
      if (isSecurityMisfit) return false

      const isLegalEdiscovery = /\b(relativityone|concordance|ipro\s+ecapture|equivio|clearwell|summation|ftk|encase|ediscovery)\b/i.test(desc)
      if (isLegalEdiscovery) return false

      const isPharmaWetLab = /\b(hplc|cgmp\s+guidelines|usp\s+testing|chromatography|titration|wet\s+lab)\b/i.test(desc)
      if (isPharmaWetLab) return false

      const isAnnotatorRlhf = /\b(image\s+annotation|video\s+annotation|data\s+annotation|data\s+labeling|frame-level\s+segmentation|rlhf|ai\s+content\s+review|search\s+engine\s+evaluation)\b/i.test(desc) && !/\b(sql|python|tableau|power\s+bi|excel|snowflake|dbt)\b/i.test(desc)
      if (isAnnotatorRlhf) return false

      const hasAnalyticContext = /\b(data|sql|excel|analytics|analysis|metrics|insights|bi|dashboard|reporting|kpi|visualization|python|database|query)\b/i.test(title + ' ' + desc)
      if (!hasAnalyticContext) return false
    }

    // 2. Software Engineer / Developer Domain Guard
    if (cleanRole.includes('software-engineer') || cleanRole.includes('developer')) {
      const isNonSoftware = /\b(civil|mechanical|structural|plumbing|hvac|chemical|sales\s+engineer|sound\s+engineer|biology|biologist|wet\s+lab|5g\s+phy|rf\s+engineer)\b/i.test(title)
      if (isNonSoftware) return false
    }

    // 3. Product Manager Domain Guard
    if (cleanRole.includes('product-manager')) {
      const isNonProduct = /\b(project\s+manager|scrum\s+master|program\s+manager|construction|real\s+estate|property\s+manager)\b/i.test(title)
      if (isNonProduct) return false
    }

    return true
  })
}

/**
 * Builds standard input payload for bebity/linkedin-jobs-scraper avoiding guest throttle.
 */
export function buildApifyJdScraperInput(targetRole = 'Software Engineer', options = {}) {
  const rows = options.rows || options.targetCount || options.maxCandidates || 40
  const calibrated = buildCalibratedSearchQuery(targetRole)
  const spec = String(options.specialization || '').trim()
  const hasSpec = Boolean(spec && spec.toLowerCase() !== 'general')
  const baseTitles = calibrated.jobTitles && calibrated.jobTitles.length > 0 ? calibrated.jobTitles : [targetRole]
  const defaultTitles = hasSpec
    ? Array.from(new Set([
        baseTitles[0].toLowerCase().includes(spec.toLowerCase()) ? baseTitles[0] : `${spec} ${baseTitles[0]}`,
        ...baseTitles,
      ]))
    : baseTitles
  const finalTitles = Array.isArray(options.titles) && options.titles.length > 0
    ? options.titles
    : defaultTitles
  const finalLocations = Array.isArray(options.locations) && options.locations.length > 0
    ? options.locations
    : ['United States', 'Remote', 'New York, NY', 'San Francisco, CA']
  // TeamF 28 Dec: rows bhi per title x location jaata hai — total target
  // baanto, warna 110 rows x 4 titles x 4 locations charge-risk hai.
  // cheap_scraper par saveOnlyUniqueItems ON (Aditya 22 Dec: duplicate
  // JD na aaye, na charge ho) — field actorInput se override nahi hoga.
  const perSearchRows = Math.max(1, Math.ceil(rows / Math.max(1, finalTitles.length * finalLocations.length)))
  return {
    titles: finalTitles,
    // At the whole-country "United States" level, LinkedIn throttles quickly.
    // Passing major US tech locations bypasses the actor pagination block.
    locations: finalLocations,
    rows: perSearchRows,
    maxJobs: perSearchRows,
    saveOnlyUniqueItems: true,
    publishedAt: options.publishedAt || 'r2592000', // Past 1 month
    proxy: {
      useApifyProxy: true,
      apifyProxyGroups: ['RESIDENTIAL'],
    },
    enrichCompany: false,
    companyProfile: false,
    scrapeCompanyDetails: false,
    easyApply: false,
    under10Applicants: false,
    ...(options.actorInput || {}),
    // Duplicate-removal kabhi override se band nahi hoga (TeamF 28 Dec).
    saveOnlyUniqueItems: true,
  }
}

/**
 * Retry budget helpers — ALWAYS reserve BEFORE invoking the actor call so
 * a timeout/throw/empty dataset read cannot hide a billed run and re-spend.
 */
export function createRetryBudget(maxItems = 35) {
  const cap = Number.isFinite(Number(maxItems)) && Number(maxItems) > 0 ? Math.floor(Number(maxItems)) : 35
  return { maxItems: cap, reserved: 0, spent: 0 }
}

export function reserveRetryBudget(budget, amount) {
  if (!budget || typeof budget !== 'object') return false
  const n = Number(amount)
  if (!Number.isFinite(n) || n <= 0) return false
  const remaining = budget.maxItems - budget.reserved
  if (n > remaining) return false
  budget.reserved += n
  return true
}

/**
 * Attempt to salvage partial dataset items after an actor error.
 * Returns null (NOT []) when dataset is missing or listItems fails so
 * callers treat the full reserved budget as spent and never re-spend.
 */
export async function collectPartialAndAbort(client, run, limit = 100) {
  if (!client || !run || !run.defaultDatasetId) return null
  try {
    const res = await client.dataset(run.defaultDatasetId).listItems({ limit, clean: true })
    return Array.isArray(res?.items) ? res.items : null
  } catch {
    return null
  }
}

/**
 * Actor-correct input builder for every scrape path.
 */
export function buildActorInputFor(actorId = DEFAULT_APIFY_JOB_ACTOR, params = {}) {
  const id = String(actorId || DEFAULT_APIFY_JOB_ACTOR).toLowerCase()
  const resolvedRole = params.role || params.title || params.query || 'Software Engineer'
  const resolvedLocation = params.location || (Array.isArray(params.locations) && params.locations[0]) || 'United States'
  const totalItems = Number.isFinite(Number(params.maxItems ?? params.rows)) && Number(params.maxItems ?? params.rows) > 0
    ? Math.floor(Number(params.maxItems ?? params.rows))
    : 35

  if (id.includes('cheap')) {
    return buildCheapActorInput({
      role: resolvedRole,
      specialization: params.specialization || 'general',
      locations: Array.isArray(params.locations) && params.locations.length > 0 ? params.locations : [resolvedLocation],
      maxItems: totalItems,
      experienceBucket: params.experienceBucket || '3-5',
      publishedAt: params.publishedAt || 'r2592000',
    })
  }
  const { schema } = warnIfUnknownActor(actorId, 'buildActorInputFor')
  if (schema === 'harvest') {
    return buildHarvestActorInput({
      role: resolvedRole,
      specialization: params.specialization || 'general',
      location: resolvedLocation,
      maxItems: totalItems,
      experienceBucket: params.experienceBucket || '3-5',
    })
  }
  if (schema === 'indeed') {
    return {
      position: resolvedRole,
      country: 'US',
      location: resolvedLocation,
      maxItems: totalItems,
      maxTotalChargeUsd: indeedChargeCapUsd(totalItems),
    }
  }
  return buildApifyJdScraperInput(resolvedRole, {
    specialization: params.specialization || 'general',
    titles: params.titles,
    locations: Array.isArray(params.locations) && params.locations.length > 0 ? params.locations : [resolvedLocation],
    rows: totalItems,
    actorInput: params.actorInput,
  })
}

/**
 * Generic runner for any Apify job scraping actor with proxy fallback and dataset retrieval.
 */
export async function runApifyActorScrape(actorId, inputPayload, timeoutMs = 60000, options = {}) {
  warnIfUnknownActor(actorId, 'runApifyActorScrape')
  if (apifyKeyPool.getKeyCount() === 0) {
    console.warn(`[Apify JdScraper] No Apify tokens configured in environment for "${actorId}".`)
    return []
  }

  if (isDailyApifyBudgetExceeded()) {
    throw new Error(`[Apify JdScraper] Daily Apify spend hard-stop reached (spent=$${getDailyApifySpendUsd().toFixed(4)}, limit=$${process.env.APIFY_DAILY_BUDGET_USD}). Blocking actor "${actorId}".`)
  }

  const startTime = Date.now()
  const timeoutSecs = Math.max(30, Math.round(timeoutMs / 1000))
  const isCheap = String(actorId || '').toLowerCase().includes('cheap')
  const requestedItems = Number(inputPayload?.maxItems || inputPayload?.rows || 35) || 35
  const budget = options?.retryBudget || null

  // Reserve budget BEFORE the call (throw/timeout/empty dataset must NOT release reservation)
  if (budget && !reserveRetryBudget(budget, requestedItems)) {
    throw new Error(`[Apify JdScraper] Retry budget exhausted before call to "${actorId}" (requested=${requestedItems}, remaining=${budget.maxItems - budget.reserved}).`)
  }

  return await apifyKeyPool.executeWithRetry(async (activeToken) => {
    const client = new ApifyClient({
      token: activeToken,
      timeoutSecs,
      maxRetries: 2,
    })

    let currentInput = { ...inputPayload }
    if (!(Number(currentInput.maxTotalChargeUsd) > 0)) {
      currentInput.maxTotalChargeUsd = actorChargeCapUsd(actorId, requestedItems)
    }
    const callOptions = {
      waitSecs: timeoutSecs,
      maxItems: isCheap ? requestedItems : datasetLimitForInput(currentInput),
      maxTotalChargeUsd: currentInput.maxTotalChargeUsd,
    }

    let run
    try {
      run = await client.actor(actorId).call(currentInput, callOptions)
    } catch (callErr) {
      if (/residential|proxy/i.test(callErr.message) && currentInput?.proxy?.apifyProxyGroups) {
        console.warn(`[Apify JdScraper] Residential proxy rejected on "${actorId}" (${callErr.message}). Retrying with default Apify proxy...`)
        currentInput = {
          ...currentInput,
          proxy: { useApifyProxy: true },
        }
        run = await client.actor(actorId).call(currentInput, callOptions)
      } else {
        throw callErr
      }
    }

    const limit = datasetLimitForInput(currentInput)
    if (!run || !run.defaultDatasetId) {
      const partial = await collectPartialAndAbort(client, run, limit)
      if (partial === null) {
        throw new Error(`[Apify JdScraper] Run for "${actorId}" returned no readable dataset — treating reserved budget as spent.`)
      }
      return partial
    }

    const items = await collectPartialAndAbort(client, run, limit)
    if (items === null) {
      throw new Error(`[Apify JdScraper] Dataset read failed for "${actorId}" — treating reserved budget as spent.`)
    }

    const durationMs = Date.now() - startTime
    console.log(`[Apify JdScraper] Actor "${actorId}" finished in ${durationMs}ms. Retrieved ${items.length} candidate items.`)

    try {
      // call() returns usageTotalUsd=0; re-read the run endpoint until
      // the real charge settles (null = unknown, never a fake $0).
      const settled = await settleApifyRunCost(client, run)
      if (Number(settled?.costUsd) > 0) recordDailyApifySpendUsd(settled.costUsd)
      console.log('[Apify CostLedger]', JSON.stringify({
        actor: actorId,
        itemsRetrieved: items.length,
        itemsDeduped: null,
        itemsSaved: null,
        costUsd: settled?.costUsd ?? null,
        bucket: options?.bucket || null,
      }))
      costTracker.trackApify({
        stage: actorId.includes('indeed') ? 'INDEED_FALLBACK_SCRAPE' : 'APIFY_ACTOR_SCRAPE',
        itemsScraped: items.length,
        durationMs,
        costUsd: settled.costUsd,
      })
    } catch (_) {}

    return items
  }, { maxAttempts: isCheap ? 1 : 2 })
}

/**
 * Streaming scrape (Aditya architecture 26 Dec 2026): ONE Apify call,
 * all 100 JDs. The dataset keeps being polled; onItems(cumulative) is given on every poll
 * so paid analysis starts as soon as the first 35 JDs arrive — no waiting for Apify to
 * complete. Resolve on the final items.
 */
export async function streamApifyActorScrape(actorId, inputPayload, { onItems = () => {}, pollMs = 3000, timeoutMs = 300000, totalLimit = null } = {}) {
  if (apifyKeyPool.getKeyCount() === 0) {
    console.warn(`[Apify JdScraper] No Apify tokens configured for streaming "${actorId}".`)
    return []
  }
  warnIfUnknownActor(actorId, 'streamApifyActorScrape')
  const limit = datasetLimitForInput(inputPayload, totalLimit)
  const streamStart = Date.now()
  return await apifyKeyPool.executeWithRetry(async (activeToken) => {
    const client = new ApifyClient({ token: activeToken, timeoutSecs: Math.round(timeoutMs / 1000), maxRetries: 2 })
    let run
    try {
      run = await client.actor(actorId).start(inputPayload)
    } catch (callErr) {
      if (/residential|proxy/i.test(callErr.message) && inputPayload?.proxy?.apifyProxyGroups) {
        run = await client.actor(actorId).start({ ...inputPayload, proxy: { useApifyProxy: true } })
      } else throw callErr
    }
    if (!run?.id || !run?.defaultDatasetId) return []
    const deadline = Date.now() + timeoutMs
    let items = []
    for (;;) {
      const res = await client.dataset(run.defaultDatasetId).listItems({ limit, clean: true })
      items = res.items || []
      try { onItems(items) } catch (_) {}
      const status = await client.run(run.id).get()
      if (['SUCCEEDED', 'FAILED', 'ABORTED', 'TIMED-OUT'].includes(status?.status)) break
      if (Date.now() > deadline) break
      await new Promise((r) => setTimeout(r, pollMs))
    }
    const finalRes = await client.dataset(run.defaultDatasetId).listItems({ limit, clean: true })
    items = finalRes.items || items
    // Round 4: streaming cost settle bhi (pehle duration 0 + cost
    // unknown hamesha — ledger mein scrape kharcha gayab tha).
    try {
      const settled = await settleApifyRunCost(client, run)
      costTracker.trackApify({ stage: 'APIFY_STREAMING_SCRAPE', itemsScraped: items.length, durationMs: Date.now() - streamStart, costUsd: settled.costUsd })
    } catch (_) {}
    return items
  }, { maxAttempts: 1 }) // one call only — a retry would waste a duplicate scrape/money
}

/**
 * Scrapes live job descriptions using SmartKeyPool rotation with sticky success.
 */
export async function scrapeLiveJobDescriptions(searchParams, options = {}) {
  return await apifyKeyPool.executeWithRetry(async (activeToken) => {
    const timeoutMs = options.timeoutMs || 45000
    const client = new ApifyClient({
      token: activeToken,
      timeoutSecs: Math.round(timeoutMs / 1000),
    })

    const actorId = process.env.APIFY_JOB_ACTOR_ID || DEFAULT_APIFY_JOB_ACTOR
    const resolvedRole = searchParams.role || searchParams.title || searchParams.query || 'Software Engineer'
    const resolvedLocation = searchParams.location || 'United States'
    const targetRows = Math.max(50, options.rows || searchParams.rows || 50)

    // Round 4: pehle yeh hamesha linkedin-jobs schema (titles/rows)
    // bhejta tha — prod actor harvestapi (default) ho to galat schema.
    // Ab classifier se sahi schema; caller ke explicit fields last.
    const { schema } = warnIfUnknownActor(actorId, 'scrapeLiveJobDescriptions')
    const schemaPayload = schema === 'harvest'
      ? buildHarvestActorInput({ role: resolvedRole, location: resolvedLocation, maxItems: targetRows })
      : schema === 'indeed'
        ? { position: resolvedRole, country: 'US', location: resolvedLocation, maxItems: targetRows }
        : buildApifyJdScraperInput(resolvedRole, {
            titles: Array.isArray(searchParams.titles) && searchParams.titles.length > 0 ? searchParams.titles : undefined,
            locations: Array.isArray(searchParams.locations) && searchParams.locations.length > 0 ? searchParams.locations : [resolvedLocation],
            rows: targetRows,
          })
    const { role: _r, title: _t, query: _q, location: _l, rows: _rows, ...callerExtras } =
      (typeof searchParams === 'object' && searchParams !== null) ? searchParams : {}
    const payload = { ...schemaPayload, ...callerExtras, ...(schema === 'linkedin-jobs' ? { saveOnlyUniqueItems: true } : {}) }

    let run
    try {
      run = await client.actor(actorId).call(payload)
    } catch (callErr) {
      if (/residential|proxy/i.test(callErr.message) && payload?.proxy?.apifyProxyGroups) {
        console.warn(`[Apify JdScraper] Residential proxy rejected (${callErr.message}). Retrying with default Apify proxy...`)
        payload.proxy = { useApifyProxy: true }
        run = await client.actor(actorId).call(payload)
      } else {
        throw callErr
      }
    }
    const { items } = await client.dataset(run.defaultDatasetId).listItems({ limit: datasetLimitForInput(payload, targetRows), clean: true })
    try {
      const settled = await settleApifyRunCost(client, run)
      costTracker.trackApify({ stage: 'APIFY_LIVE_SCRAPE', itemsScraped: items?.length || 0, durationMs: 0, costUsd: settled.costUsd })
    } catch (_) {}
    return items || []
  }, { maxAttempts: options.maxRetries || 3 })
}

/**
 * Builds a search query and keyword specification for Apify.
 *
 * @param {Object} params
 * @param {string} params.role
 * @param {string} params.specialization
 * @param {string} params.experienceBucket
 * @param {Array<string>} [params.keywords]
 * @returns {Object} Search specification
 */
export function buildSearchSpecification({
  role = 'Software Engineer',
  specialization = 'general',
  experienceBucket = '3-5',
  keywords = [],
}) {
  const queryTerms = [role]
  if (specialization && specialization !== 'general') {
    queryTerms.push(specialization)
  }

  // Add experience-aligned search query term
  if (experienceBucket === '6-8' || experienceBucket === '8+') {
    if (!/senior|lead|principal|staff/i.test(role)) {
      queryTerms.unshift('Senior')
    }
  } else if (experienceBucket === '0-2') {
    if (!/junior|entry|associate/i.test(role)) {
      queryTerms.push('Junior')
    }
  }

  const cleanKeywords = Array.isArray(keywords)
    ? keywords.filter(Boolean).slice(0, 5)
    : []

  return {
    query: queryTerms.join(' '),
    role,
    specialization,
    experienceBucket,
    keywords: cleanKeywords,
  }
}

/**
 * Fetches candidate JDs from Apify using official ApifyClient.
 *
 * @param {Object} searchSpec
 * @param {Object} [options]
 * @param {number} [options.maxCandidates]
 * @param {string} [options.actorId]
 * @param {number} [options.maxRetries]
 * @param {number} [options.timeoutMs]
 * @returns {Promise<{ candidates: Array<Object>, totalFetched: number, actorId: string, durationMs: number }>}
 */
export async function fetchMarketJdCandidates(searchSpec, options = {}) {
  const actorId =
    options.actorId ||
    process.env.APIFY_JOB_ACTOR_ID ||
    DEFAULT_APIFY_JOB_ACTOR

  const maxCandidates =
    (options.maxCandidates && options.maxCandidates > 0 ? options.maxCandidates : null) ||
    (parseInt(process.env.MARKET_JD_MAX_CANDIDATES, 10) > 0 ? parseInt(process.env.MARKET_JD_MAX_CANDIDATES, 10) : null) ||
    DEFAULT_MAX_CANDIDATES

  const maxRetries =
    options.maxRetries ||
    parseInt(process.env.MARKET_JD_APIFY_MAX_RETRIES || '3', 10) ||
    DEFAULT_MAX_RETRIES

  const timeoutMs =
    options.timeoutMs ||
    parseInt(process.env.MARKET_JD_REFRESH_TIMEOUT_MS || '180000', 10) ||
    DEFAULT_TIMEOUT_MS

  if (apifyKeyPool.getKeyCount() === 0) {
    console.warn('[Apify JdScraper] No Apify tokens configured in environment.')
    return {
      candidates: [],
      totalFetched: 0,
      actorId,
      durationMs: 0,
      warning: 'No Apify token configured.',
    }
  }

  const startTime = Date.now()

  const targetCandidates = Math.min(Math.max(12, maxCandidates), 110) // 50/75 cap hata (27 Dec 2026 IST)
  const resolvedRole = (Array.isArray(options.titles) && options.titles[0])
    || searchSpec.role
    || searchSpec.query
    || 'Software Engineer'
  const resolvedSpecialization = options.specialization || searchSpec.specialization || 'general'
  const resolvedExperienceBucket = options.experienceBucket || searchSpec.experienceBucket || '3-5'
  const resolvedLocations = Array.isArray(options.locations) && options.locations.length > 0
    ? options.locations
    : ['United States']
  const bucketLabel = options.bucketKey || searchSpec.bucketKey || `${resolvedRole}::${resolvedExperienceBucket}`
  const isHarvestApi = warnIfUnknownActor(actorId, 'fetchMarketJdCandidates').schema === 'harvest'

  if (isDailyApifyBudgetExceeded()) {
    throw new Error(`[Apify JdScraper] Daily Apify spend hard-stop reached (spent=$${getDailyApifySpendUsd().toFixed(4)}, limit=$${process.env.APIFY_DAILY_BUDGET_USD}). Blocking bucket "${bucketLabel}".`)
  }

  const actorInput = buildActorInputFor(actorId, {
    role: resolvedRole,
    specialization: resolvedSpecialization,
    titles: options.titles,
    locations: resolvedLocations,
    maxItems: targetCandidates,
    experienceBucket: resolvedExperienceBucket,
    actorInput: options.actorInput,
  })
  if (!(Number(actorInput.maxTotalChargeUsd) > 0)) {
    actorInput.maxTotalChargeUsd = actorChargeCapUsd(actorId, targetCandidates)
  }

  return await apifyKeyPool.executeWithRetry(async (activeToken) => {
    // Set 300s (5-minute) timeout so LinkedIn scraper has time to paginate and retrieve 100 items without dropping
    const timeoutSecs = Math.max(300, Math.round(timeoutMs / 1000))
    const client = new ApifyClient({
      token: activeToken,
      timeoutSecs,
      maxRetries: 3,
    })
    console.log(`[Apify JdScraper] Starting Actor run "${actorId}" for query: "${resolvedRole}" (Target: ${targetCandidates} JDs, Timeout: ${timeoutSecs}s, Cap: $${actorInput.maxTotalChargeUsd})...`)

    let currentInput = { ...actorInput }
    let run
    const waitSecs = isHarvestApi ? 45 : timeoutSecs
    const callOptions = {
      waitSecs,
      maxItems: targetCandidates,
      maxTotalChargeUsd: currentInput.maxTotalChargeUsd,
    }
    try {
      run = await client.actor(actorId).call(currentInput, callOptions)
    } catch (callErr) {
      if (/residential|proxy/i.test(callErr.message) && currentInput?.proxy?.apifyProxyGroups) {
        console.warn(`[Apify JdScraper] Residential proxy rejected (${callErr.message}). Retrying with default Apify proxy...`)
        currentInput = {
          ...currentInput,
          proxy: { useApifyProxy: true },
        }
        run = await client.actor(actorId).call(currentInput, {
          waitSecs: timeoutSecs,
          maxItems: targetCandidates,
          maxTotalChargeUsd: currentInput.maxTotalChargeUsd,
        })
      } else {
        throw callErr
      }
    }

    if (!run || !run.defaultDatasetId) {
      throw new Error(`Apify run failed or returned no datasetId. Status: ${run?.status}`)
    }

    let { items } = await client.dataset(run.defaultDatasetId).listItems({
      limit: datasetLimitForInput(actorInput, targetCandidates),
      clean: true,
    })

    const primaryRawCount = Array.isArray(items) ? items.length : 0

    // Normalize HarvestAPI, cheap_scraper, & legacy schema to canonical candidate JD schema
    let candidates = (items || []).map((item) => ({
      sourceJobId: String(item.id || item.jobId || item.jk || '').trim() || undefined,
      title: item.title || item.jobTitle || item.positionName || resolvedRole,
      company: normalizeCompanyString(item.company?.name || item.companyName || item.company),
      location: typeof item.location === 'object' ? (item.location?.name || item.location?.city || item.location?.label || 'United States') : (item.location || 'United States'),
      description: item.descriptionText || item.description || item.jobDescription || item.text || item.body || '',
      url: item.linkedinUrl || item.url || item.link || '',
    })).filter((j) => j.description && j.description.length >= 100)

    const primaryAfterDescCount = candidates.length
    candidates = deduplicateJds(candidates)
    const primaryAfterDedupeCount = candidates.length

    if (primaryRawCount >= 10 && primaryAfterDedupeCount <= Math.max(2, Math.floor(primaryRawCount * 0.25))) {
      console.error(`[Apify JdScraper] ALARM: Extreme dedupe drop on "${actorId}" (${bucketLabel}): retrieved=${primaryRawCount} -> descValid=${primaryAfterDescCount} -> afterDedupe=${primaryAfterDedupeCount}`)
    } else {
      console.log(`[Apify JdScraper] Funnel "${actorId}" (${bucketLabel}): retrieved=${primaryRawCount} -> afterDedupe=${primaryAfterDedupeCount}`)
    }

    // Strict Domain Relevance & False-Positive Disqualification Guard
    candidates = filterJdsByDomainRelevance(candidates, resolvedRole, resolvedSpecialization)

    // Settle & log PRIMARY actor cost immediately (even if it fails/errors later)
    let primaryCostUsd = null
    try {
      const settled = await settleApifyRunCost(client, run)
      primaryCostUsd = settled?.costUsd ?? null
      if (Number(primaryCostUsd) > 0) recordDailyApifySpendUsd(primaryCostUsd)
      console.log('[Apify CostLedger]', JSON.stringify({
        actor: actorId,
        itemsRetrieved: primaryRawCount,
        itemsDeduped: primaryAfterDedupeCount,
        itemsSaved: candidates.length,
        costUsd: primaryCostUsd,
        bucket: bucketLabel,
      }))
      costTracker.trackApify({
        stage: 'FULL_BUCKET_JD_SCRAPE',
        itemsScraped: candidates.length,
        durationMs: Date.now() - startTime,
        costUsd: primaryCostUsd,
      })
    } catch (_) {}

    // Bug 3: Primary 0 results => HARD ERROR/ALARM. NEVER auto-fire paid Indeed fallback!
    if (candidates.length === 0) {
      const msg = `[Apify JdScraper] Primary actor "${actorId}" returned 0 valid JDs (retrieved=${primaryRawCount}, afterDedupe=${primaryAfterDedupeCount}) for "${bucketLabel}" — refusing paid Indeed fallback.`
      console.error(msg)
      throw new Error(msg)
    }

    // Fallback ONLY allowed when primary returned valid-but-thin results (> 0 && < 8) AND daily budget allows
    if (shouldAllowPaidFallback({ primaryCount: candidates.length, targetCount: 8 })) {
      console.warn(`[Apify JdScraper] Primary scrape returned thin sample (${candidates.length} > 0, < 8). Trying capped secondary fallback (misceres/indeed-scraper)...`)
      try {
        const indeedPosition = resolvedSpecialization && resolvedSpecialization !== 'general' && !resolvedRole.toLowerCase().includes(resolvedSpecialization.toLowerCase())
          ? `${resolvedSpecialization} ${resolvedRole}`
          : resolvedRole
        const fallbackCap = indeedChargeCapUsd(targetCandidates)
        const fallbackItems = await runApifyActorScrape('misceres/indeed-scraper', {
          position: indeedPosition,
          country: 'US',
          location: 'United States',
          maxItems: targetCandidates,
          maxTotalChargeUsd: fallbackCap,
        }, Math.min(45000, timeoutMs), { bucket: bucketLabel })

        const fallbackRawCount = Array.isArray(fallbackItems) ? fallbackItems.length : 0
        const mappedFallback = (fallbackItems || []).map((item) => ({
          sourceJobId: String(item.id || item.jobId || item.jk || '').trim() || undefined,
          title: item.positionName || item.title || resolvedRole,
          company: normalizeCompanyString(item.company?.name || item.companyName || item.company),
          location: typeof item.location === 'object' ? (item.location?.name || item.location?.city || item.location?.label || 'United States') : (item.location || 'United States'),
          description: item.descriptionText || item.description || item.jobDescription || item.text || item.body || '',
          url: item.linkedinUrl || item.url || item.link || '',
        })).filter((j) => j.description && j.description.length >= 100)
        const fallbackDeduped = deduplicateJds(mappedFallback)
        if (fallbackRawCount >= 10 && fallbackDeduped.length <= Math.max(2, Math.floor(fallbackRawCount * 0.25))) {
          console.error(`[Apify JdScraper] ALARM: Extreme dedupe drop on Indeed fallback (${bucketLabel}): retrieved=${fallbackRawCount} -> afterDedupe=${fallbackDeduped.length}`)
        }
        console.log(`[Apify JdScraper] Fallback funnel (${bucketLabel}): retrieved=${fallbackRawCount} -> afterDedupe=${fallbackDeduped.length}`)

        if (fallbackDeduped.length >= 8) {
          console.log(`[Apify JdScraper] Secondary fallback succeeded with ${fallbackDeduped.length} candidate items.`)
          candidates = fallbackDeduped
        }
      } catch (fbErr) {
        console.warn(`[Apify JdScraper] Secondary fallback also failed: ${fbErr.message}`)
      }
    }

    const durationMs = Date.now() - startTime
    console.log(`[Apify JdScraper] Run finished in ${durationMs}ms. Funnel saved=${candidates.length} candidate items (bucket="${bucketLabel}").`)

    return {
      candidates,
      totalFetched: candidates.length,
      actorId,
      runId: run.id,
      durationMs,
      costUsd: primaryCostUsd,
      funnel: {
        retrieved: primaryRawCount,
        afterDedupe: primaryAfterDedupeCount,
        saved: candidates.length,
      },
    }
  }, { maxAttempts: maxRetries })
}

export default {
  classifyApifyJobActor,
  datasetLimitForInput,
  buildSearchSpecification,
  buildApifyJdScraperInput,
  buildHarvestActorInput,
  filterJdsBySeniority,
  filterJdsByDomainRelevance,
  runApifyActorScrape,
  fetchMarketJdCandidates,
  scrapeLiveJobDescriptions,
  DEFAULT_APIFY_JOB_ACTOR,
  FALLBACK_APIFY_JOB_ACTOR,
  DEFAULT_MAX_CANDIDATES,
  DEFAULT_TIMEOUT_MS,
  DEFAULT_MAX_RETRIES,
}

