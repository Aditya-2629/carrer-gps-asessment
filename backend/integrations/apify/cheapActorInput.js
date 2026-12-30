/**
 * Pure input builder & normalizer for cheap_scraper/linkedin-job-scraper.
 * Zero network calls, zero side effects.
 */

export const CHEAP_APIFY_JOB_ACTOR = 'cheap_scraper/linkedin-job-scraper'
export const CHEAP_START_FEE_USD = 0.02
export const CHEAP_PER_ITEM_USD = 0.002

function safeMaxItems(val, fallback = 35) {
  const n = Number(val)
  if (!Number.isFinite(n) || n <= 0) return fallback
  return Math.min(200, Math.max(1, Math.floor(n)))
}

/**
 * Explicit maxTotalChargeUsd accounting for the $0.02 actor start fee
 * plus per-item cost + safety headroom so cap-35 runs never truncate at 6 items.
 */
export function cheapChargeCapUsd(maxItems = 35, { perItemUsd = CHEAP_PER_ITEM_USD, startFeeUsd = CHEAP_START_FEE_USD } = {}) {
  const count = safeMaxItems(maxItems, 35)
  const raw = startFeeUsd + count * perItemUsd + 0.02
  return Math.max(0.05, Math.ceil(raw * 10000) / 10000)
}

/**
 * Band-aware title exclude list:
 * - 0-2: senior-only exclude (do NOT exclude junior — no self-conflict)
 * - 3-5: exclude senior, sr, lead, staff, associate, assoc, stf
 * - 6-8: exclude principal
 */
export function cheapTitleExclude(experienceBucket = '') {
  const band = String(experienceBucket || '').trim()
  if (band === '0-2') {
    return ['senior', 'sr', 'staff', 'principal', 'director', 'vp', 'vice president', 'head of', 'lead']
  }
  if (band === '3-5') {
    return ['senior', 'sr', 'lead', 'staff', 'associate', 'assoc', 'stf', 'principal', 'director', 'vp']
  }
  if (band === '6-8') {
    return ['principal', 'director', 'vp', 'vice president']
  }
  return []
}

function experienceLevelForBand(experienceBucket = '') {
  const band = String(experienceBucket || '').trim()
  if (band === '0-2') return ['1', '2']
  if (band === '3-5') return ['2', '3', '4']
  if (band === '6-8') return ['4']
  return ['3', '4']
}

function roleIncludeTerms(role = '', specialization = 'general') {
  const cleanRole = String(role || '').trim()
  const terms = []
  if (cleanRole) terms.push(cleanRole)
  const spec = String(specialization || '').trim()
  if (spec && spec.toLowerCase() !== 'general' && !cleanRole.toLowerCase().includes(spec.toLowerCase())) {
    terms.push(`${spec} ${cleanRole}`.trim())
  }
  return [...new Set(terms.filter(Boolean))]
}

/**
 * Builds canonical input payload for cheap_scraper/linkedin-job-scraper.
 * Uses ONE keyword + total maxItems (NOT per-query floor-split).
 */
export function buildCheapActorInput({
  role = '',
  specialization = 'general',
  locations = ['United States'],
  location = null,
  maxItems = 35,
  experienceBucket = '3-5',
  publishedAt = 'r2592000',
} = {}) {
  const totalItems = safeMaxItems(maxItems, 35)
  const cleanRole = String(role || '').trim()
  const spec = String(specialization || '').trim()
  const keyword = cleanRole
    ? ((spec && spec.toLowerCase() !== 'general' && !cleanRole.toLowerCase().includes(spec.toLowerCase()))
        ? `${spec} ${cleanRole}`.trim()
        : cleanRole)
    : 'Software Engineer'
  const locList = Array.isArray(locations) && locations.length > 0
    ? locations.filter((l) => typeof l === 'string' && l.trim())
    : [String(location || 'United States').trim() || 'United States']

  return {
    keyword,
    locations: locList,
    maxItems: totalItems,
    experienceLevel: experienceLevelForBand(experienceBucket),
    publishedAt: publishedAt || 'r2592000',
    jobTitleInclude: roleIncludeTerms(cleanRole, spec),
    jobTitleExclude: cheapTitleExclude(experienceBucket),
    saveOnlyUniqueItems: true,
    maxTotalChargeUsd: cheapChargeCapUsd(totalItems),
  }
}

/**
 * Null-safe JD normalizer with yearsOfExperience extraction.
 */
export function normalizeScrapedJd(item, fallbackRole = '') {
  if (!item || typeof item !== 'object') {
    return {
      title: String(fallbackRole || '').trim(),
      company: 'Enterprise Employer',
      location: 'United States',
      description: '',
      url: '',
      yearsOfExperience: null,
    }
  }
  const title = String(item.title || item.jobTitle || item.positionName || fallbackRole || '').trim()
  const rawCompany = item.company && typeof item.company === 'object'
    ? (item.company.name || item.company.title || '')
    : (item.companyName || item.company || '')
  const company = String(rawCompany || 'Enterprise Employer').trim() || 'Enterprise Employer'
  const rawLoc = item.location && typeof item.location === 'object'
    ? (item.location.name || item.location.city || item.location.label || '')
    : (item.location || '')
  const location = String(rawLoc || 'United States').trim() || 'United States'
  const description = String(item.descriptionText || item.description || item.jobDescription || item.text || item.body || '').trim()
  const url = String(item.linkedinUrl || item.url || item.link || '').trim()

  const expMatch = description.match(/\b(\d{1,2})\s*\+?\s*(?:years?|yrs?)(?:\s+of)?\s+(?:relevant\s+|professional\s+|hands-on\s+)?experience\b/i)
    || description.match(/\b(\d{1,2})\s*-\s*\d{1,2}\s*(?:years?|yrs?)\b/i)
  const parsedYears = expMatch ? Number(expMatch[1]) : null
  const yearsOfExperience = Number.isFinite(parsedYears) && parsedYears >= 0 && parsedYears <= 30 ? parsedYears : null

  return { title, company, location, description, url, yearsOfExperience }
}

export default {
  CHEAP_APIFY_JOB_ACTOR,
  CHEAP_START_FEE_USD,
  CHEAP_PER_ITEM_USD,
  cheapChargeCapUsd,
  cheapTitleExclude,
  buildCheapActorInput,
  normalizeScrapedJd,
}
