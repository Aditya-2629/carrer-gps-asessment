import { ApifyClient } from 'apify-client'
import { apifyKeyPool } from './smartKeyPool.js'
import { costTracker } from './costTracker.js'
import { settleApifyRunCost } from './apifyRunCost.js'
import { normalizeLinkedInUrl } from './linkedinUrlUtils.js'

export const activeScrapes = new Map() // url -> Promise<profile>
const scrapeStartTimes = [] // Round13 global hourly fresh-scrape cap (bounded by cap)
// Completed-scrape cache (22:40 latency fix): background scrape 22:35
// par hua, save-answers ne 22:37 par phir fresh scrape chalaya.
// Same slug ka successful scrape 30 min reuse — duplicate Apify run
// aur uska wait dono bachte hain. Sirf successful profile cache hota hai.
export const completedScrapeCache = new Map() // slug -> { at, profile }
export const SCRAPE_CACHE_TTL_MS = 30 * 60 * 1000

// Round59: array publicIdentifier/school/name String() se asal identity/profile fake tha — string-only.
const s59=(v)=>typeof v==='string'?v:''
export function normalizeLinkedinSlug(url) {
  if (!url || typeof url !== 'string') return ''
  const match = url.trim().match(/linkedin\.com\/in\/([^/?#]+)/i)
  if (!match || !match[1]) return ''
  try {
    return decodeURIComponent(match[1]).toLowerCase().replace(/\/+$/, '').trim()
  } catch {
    return match[1].toLowerCase().replace(/\/+$/, '').trim()
  }
}

export function isLinkedinProfileMatchingUrl(profile, submittedUrl) {
  if (!profile || typeof profile !== 'object') return false
  const expectedSlug = normalizeLinkedinSlug(submittedUrl)
  if (!expectedSlug) return false
  const profileUrl = profile.url || profile.profileUrl || profile.linkedinUrl || ''
  const profileSlug =
    normalizeLinkedinSlug(profileUrl) ||
    s59(profile.publicIdentifier).toLowerCase().trim()
  if (!profileSlug) return false
  return profileSlug === expectedSlug
}

export function makeUnavailableLinkedinAgent(reason = 'not_provided', url = null) {
  // Teen alag sach, ek mein merge nahi: URL diya hi nahi /
  // URL ka format galat / URL diya par profile access nahi hua.
  // Pehle invalid_format bhi not_provided ban jaata tha aur UI
  // "blank / could not access" dikhaata tha jabki URL diya gaya tha.
  const safeReason = ['scrape_failed', 'invalid_format', 'not_provided'].includes(reason)
    ? reason : 'not_provided'
  const scoreReason = safeReason === 'scrape_failed'
    ? 'You gave a LinkedIn URL, but we could not access that profile in this run — no LinkedIn score was assessed. This does not mean your profile is blank.'
    : safeReason === 'invalid_format'
      ? 'The LinkedIn link given was not a valid profile URL (linkedin.com/in/…), so no LinkedIn score was assessed.'
      : 'No LinkedIn URL was provided, so no LinkedIn score was assessed.'
  const na = (label) => ({ status: 'not_assessed', label, hurtingReason: scoreReason })
  return {
    agent: 'linkedin',
    dataAvailable: false,
    status: 'not_assessed',
    reason: safeReason,
    score: null,
    grade: null,
    gradeLabel: 'Not Assessed',
    scoreReason,
    url: url || null,
    inferredFromResume: false,
    optimizedHeadlines: null,
    sectionAudit: {
      headline: na('Headline'), about: na('About Section'), featured: na('Featured Section'),
      skills: na('Skills Bank'), activityAndNetworking: na('Activity & Networking'),
    },
    checks: [],
    issues: [],
    discrepancies: [],
    missingSkills: [],
    missingSections: [],
    optimizations: null,
    summary: { fix: 0, warn: 0, pass: 0 },
  }
}

/**
 * Scrapes a complete LinkedIn profile using Apify's cookieless actor:
 * Default: "BHzefUZlZRKWxkTck" (configurable via APIFY_LINKEDIN_ACTOR_ID)
 * 
 * Behavior:
 * - If APIFY_API_TOKEN is not set in backend/.env, logs a warning and skips LinkedIn scraping safely.
 * - If APIFY_API_TOKEN is set, strictly validates the URL and executes live Apify scraping.
 * - Throws an error if the user's provided LinkedIn URL is invalid or scraping fails.
 * 
 * @param {string} linkedinUrl - Candidate's public LinkedIn profile URL
 * @returns {Promise<Object|null>} Structured LinkedIn profile JSON object or null if token not configured
 */
export const extractImageUrl = (val) => {
  if (!val) return ''
  if (typeof val === 'string') return val.trim()
  if (typeof val === 'object') {
    if (typeof val.url === 'string') return val.url.trim()
    if (Array.isArray(val.sizes) && val.sizes.length > 0) {
      const largest = val.sizes[val.sizes.length - 1]
      if (typeof largest?.url === 'string') return largest.url.trim()
    }
  }
  return ''
}

/**
 * Pure mapper converting raw Apify profile (including harvestapi/linkedin-profile-scraper schema)
 * into a standardized Canonical LinkedIn Profile object.
 */
export function mapApifyProfileToCanonical(profile = {}, formattedUrl = '', actorId = 'harvestapi/linkedin-profile-scraper') {
  const fullName =
    s59(profile.fullName) ||
    s59(profile.name) ||
    [s59(profile.firstName), s59(profile.lastName)].filter(Boolean).join(' ').trim() ||
    'Not Specified'

  const rawPicture =
    profile.pictureUrl ||
    profile.profilePicture ||
    profile.avatar ||
    profile.photoUrl ||
    profile.displayPictureUrl ||
    ''
  const pictureUrl = extractImageUrl(rawPicture)
  const hasPicture = Boolean(pictureUrl && !/ghost|default|placeholder|camera\.png/i.test(pictureUrl))

  const rawBanner =
    profile.bannerUrl ||
    profile.coverUrl ||
    profile.backgroundUrl ||
    profile.coverPicture ||
    profile.backgroundPicture ||
    profile.banner ||
    ''
  const bannerUrl = extractImageUrl(rawBanner)
  const isDefaultBanner = !bannerUrl || /default-banner|banner-default|default_banner/i.test(bannerUrl)
  const hasBanner = !isDefaultBanner && bannerUrl.length > 0

  const location =
    typeof profile.location === 'string'
      ? profile.location
      : profile.location?.parsed?.text ||
        profile.location?.linkedinText ||
        profile.location?.text ||
        profile.location?.name ||
        'Not Specified'

  const rawExperiences =
    profile.experience ||
    profile.experiences ||
    profile.positions ||
    []

  const experiences = rawExperiences.map((exp) => {
    const formattedDateRange = [
      exp.startDate?.text || (exp.startDate?.year ? `${exp.startDate.month ? exp.startDate.month + '/' : ''}${exp.startDate.year}` : exp.startDate),
      exp.endDate?.text || (exp.endDate?.year ? `${exp.endDate.month ? exp.endDate.month + '/' : ''}${exp.endDate.year}` : (exp.isCurrent ? 'Present' : exp.endDate)),
    ]
      .filter(Boolean)
      .join(' – ')

    return {
      title: s59(exp?.position) || s59(exp?.title) || s59(exp?.role) || 'N/A',
      company: s59(exp?.companyName) || s59(exp?.company) || 'N/A',
      companyLogo: exp.companyLogo === null ? null : (extractImageUrl(exp.companyLogo) || null),
      companyId: exp.companyId || exp.companyLinkedinUrl || null,
      duration: exp.duration || exp.dateRange || formattedDateRange || 'N/A',
      startDate: exp.startDate?.text || (exp.startDate?.year ? `${exp.startDate.month ? exp.startDate.month + '/' : ''}${exp.startDate.year}` : (typeof exp.startDate === 'string' ? exp.startDate : null)),
      endDate: exp.endDate?.text || (exp.endDate?.year ? `${exp.endDate.month ? exp.endDate.month + '/' : ''}${exp.endDate.year}` : (typeof exp.endDate === 'string' ? exp.endDate : null)),
      location: typeof exp.location === 'string' ? exp.location : (exp.location?.parsed?.text || exp.location?.linkedinText || ''),
      description: s59(exp?.description),
    }
  })

  const rawEducation =
    [
      profile.education,
      profile.educations,
      profile.educationHistory,
      profile.schools,
      profile.academicBackground,
      profile.academicHistory,
    ].find((arr) => Array.isArray(arr) && arr.length > 0) || []

  const education = rawEducation
    .map((edu) => {
      if (typeof edu === 'string') {
        const cleanEdu = edu.trim()
        if (!cleanEdu) return null
        return {
          school: cleanEdu,
          degree: '',
          fieldOfStudy: null,
          dates: '',
        }
      }
      if (!edu || typeof edu !== 'object') {
        return null
      }
      const dates =
        edu.dates ||
        edu.period ||
        edu.dateRange ||
        [
          edu.startDate?.text || (edu.startDate?.year ? String(edu.startDate.year) : edu.startDate),
          edu.endDate?.text || (edu.endDate?.year ? String(edu.endDate.year) : edu.endDate),
        ]
          .filter(Boolean)
          .join(' – ')

      const school = (s59(edu.schoolName) || s59(edu.school) || s59(edu.institution) || s59(edu.university) || s59(edu.college) || s59(edu.organization) || s59(edu.name) || s59(edu.title)).trim()
      const degree = (s59(edu.degree) || s59(edu.degreeName) || s59(edu.qualification) || s59(edu.title) || s59(edu.program)).trim()

      if (!school && !degree) return null

      return {
        school,
        degree,
        fieldOfStudy: edu.fieldOfStudy || edu.major || edu.field || null,
        dates: typeof dates === 'string' ? dates : '',
      }
    })
    .filter((e) => e && (e.school || e.degree))

  const rawCerts = Array.isArray(profile.certifications)
    ? profile.certifications
    : Array.isArray(profile.licensesAndCertifications)
    ? profile.licensesAndCertifications
    : Array.isArray(profile.licenses)
    ? profile.licenses
    : []

  const certifications = rawCerts.map((c) => ({
    name: s59(c?.title) || s59(c?.name) || 'Certification',
    issuer: s59(c?.issuedBy) || s59(c?.issuer) || s59(c?.organization) || s59(c?.authority) || 'N/A',
    issueDate: c.issuedAt || c.issueDate || c.date || c.year || '',
    url: c.url || c.licenseUrl || '',
  }))

  const rawProjects = Array.isArray(profile.projects)
    ? profile.projects
    : Array.isArray(profile.featuredProjects)
    ? profile.featuredProjects
    : Array.isArray(profile.portfolio)
    ? profile.portfolio
    : []

  const projects = rawProjects.map((p) => {
    const dates =
      p.dates ||
      p.dateRange ||
      [p.startDate?.text || p.startDate, p.endDate?.text || p.endDate].filter(Boolean).join(' – ')

    return {
      title: s59(p?.title) || s59(p?.name) || 'Project',
      description: s59(p?.description) || s59(p?.summary),
      url: p.url || p.link || '',
      dates,
    }
  })

  const topSkills = Array.isArray(profile.topSkills)
    ? profile.topSkills.map((s) => (typeof s === 'string' ? s : s59(s?.name))).filter(Boolean)
    : typeof profile.topSkills === 'string'
    ? profile.topSkills.split(/\s*[•·|,]\s*/).filter(Boolean)
    : []

  const skills = (profile.skills || [])
    .map((s) => (typeof s === 'string' ? s : s?.name))
    .filter(Boolean)
    .slice(0, 100)

  const sectionTotals = profile.sectionTotals || null
  const featured = Array.isArray(profile.featured?.slides)
    ? profile.featured.slides
    : Array.isArray(profile.featured)
    ? profile.featured
    : []

  const recommendationsCount =
    profile.receivedRecommendations ??
    profile.recommendationsCount ??
    (Array.isArray(profile.recommendations) ? profile.recommendations.length : 0)

  return {
    scraped_via: actorId,
    url: s59(formattedUrl) || s59(profile.url),
    fullName,
    headline: s59(profile.headline) || 'Not Specified',
    about: s59(profile.about) || s59(profile.summary) || 'Not Specified',
    location,
    pictureUrl,
    bannerUrl,
    hasPicture,
    hasBanner,
    experiences,
    education,
    certifications,
    projects,
    skills,
    topSkills,
    sectionTotals,
    featured,
    connectionsCount: profile.connectionsCount || profile.connections || 'N/A',
    recommendationsCount,
  }
}

/**
 * Helper to collect and deduplicate all configured Apify tokens
 * from comma-separated list or numbered env variables.
 */
export function getApifyTokens() {
  return apifyKeyPool.getAllKeys()
}

/**
 * Scrapes a complete LinkedIn profile using Apify's cookieless actor:
 * Default: "harvestapi/linkedin-profile-scraper" (configurable via APIFY_LINKEDIN_ACTOR_ID)
 *
 * Automatically rotates across available Apify tokens on failure or 50-run limits via SmartKeyPool.
 * If all tokens fail or quota is reached, gracefully returns null so linkedinAgent
 * falls back to Resume-Bridged LLM synthesis instead of crashing.
 */
export const scrapeLinkedInProfile = (linkedinUrl, options = {}) => {
  if (!linkedinUrl || typeof linkedinUrl !== 'string' || !linkedinUrl.trim()) {
    return Promise.resolve(null)
  }

  // TeamF 28 Dec: wahi strict normalizer jo classifyLinkedInInput use
  // karta hai — in.linkedin.com subdomain aur ?query wala asal URL pehle
  // yahan throw karke scrape_failed ban raha tha, jabki input valid tha.
  // Normalized URL hi actor ko jaata hai, cache key bhi wahi — variant
  // URL se duplicate scrape zero.
  const formattedUrl = normalizeLinkedInUrl(linkedinUrl)
  if (!formattedUrl) {
    throw new Error('Invalid LinkedIn URL format. Must be a valid profile link (e.g. https://www.linkedin.com/in/username).')
  }

  const cleanUrl = normalizeLinkedinSlug(formattedUrl) || formattedUrl.trim().toLowerCase()
  const cached = completedScrapeCache.get(cleanUrl)
  if (cached && Date.now() - cached.at >= SCRAPE_CACHE_TTL_MS) completedScrapeCache.delete(cleanUrl)
  if (cached && Date.now() - cached.at < SCRAPE_CACHE_TTL_MS) {
    console.log(`[ApifyScraper] Reusing cached LinkedIn scrape (age ${Math.round((Date.now() - cached.at) / 1000)}s, 0 new Apify runs)`)
    return Promise.resolve(structuredClone(cached.profile))
  }
  if (activeScrapes.has(cleanUrl)) {
    console.log('[ApifyScraper] Deduplicating concurrent scrape') // Round22 URL log mein nahi
    return activeScrapes.get(cleanUrl)
  }
  // Round9 spend guard: /scrape pre-OTP unauth hai (questionnaire flow),
  // per-IP limiter distributed IPs ko nahi rokta. Global concurrent cap:
  // cap full ho to naya scrape shuru hi nahi hota (Apify burn zero),
  // profile null = honest could-not-access, candidate flow rukta nahi.
  // Round13: concurrent cap tha, hourly nahi — rotating slugs se unauth
  // sustained Apify burn hota rehta tha. Global hourly cap (env override),
  // cap par honest could-not-access, candidate flow rukta nahi.
  const maxPerHour = Math.max(1, Number(process.env.LINKEDIN_SCRAPE_MAX_PER_HOUR) || 180)
  const hourAgo = Date.now() - 3600_000
  while (scrapeStartTimes.length && scrapeStartTimes[0] < hourAgo) scrapeStartTimes.shift()
  if (scrapeStartTimes.length >= maxPerHour) {
    console.warn(`[ApifyScraper] ADMIN_FLAG linkedin_scrape_hourly_cap: ${scrapeStartTimes.length} fresh scrapes is ghante mein, deferring scrape`)
    return Promise.resolve(null)
  }
  const maxConcurrent = Math.max(1, Number(process.env.LINKEDIN_SCRAPE_MAX_CONCURRENT) || 4)
  if (activeScrapes.size >= maxConcurrent) {
    console.warn(`[ApifyScraper] ADMIN_FLAG linkedin_scrape_cap: ${activeScrapes.size} scrapes already running, deferring scrape`)
    return Promise.resolve(null)
  }
  scrapeStartTimes.push(Date.now()) // sirf asal start ginna hai

  const scrapePromise = (async () => {
    try {
      if (apifyKeyPool.getKeyCount() === 0) {
        console.warn('[Apify Warning] No APIFY_API_TOKEN or APIFY_API_TOKENS configured in backend/.env. Skipping live LinkedIn profile scraping.')
        return null
      }

      const actorId = process.env.APIFY_LINKEDIN_ACTOR_ID || 'harvestapi/linkedin-profile-scraper'
      // TeamF 28 Dec: ek profile scrape par maxItems 100 charge-risk tha.
      // Ek URL = ek profile; env override bhi 5 par capped.
      const maxItemsLimit = Math.min(5, Math.max(1, Number(process.env.APIFY_LINKEDIN_MAX_ITEMS) || 1))

      try {
        return await apifyKeyPool.executeWithRetry(
          async (activeToken) => {
            const tokenMask = activeToken.length > 8 ? `${activeToken.slice(0, 4)}...${activeToken.slice(-4)}` : 'token'
            const client = new ApifyClient({ token: activeToken })

            // Execute Apify actor with token, item, row, and memory limits
            const run = await client.actor(actorId).call(
              {
                urls: [formattedUrl],
                profileUrls: [formattedUrl],
                rows: maxItemsLimit,
                maxRowsPerUrl: maxItemsLimit,
                maxRows: maxItemsLimit,
                maxItems: maxItemsLimit,
                limit: maxItemsLimit,
                maxSkills: 100,
                maxProfiles: 1,
                companyProfile: false, // Disables company sub-crawls!
                enrichCompany: false,
                scrapeCompanyDetails: false,
              },
              {
                maxItems: maxItemsLimit,
                waitSecs: 90,
              }
            )

            // Retrieve items from dataset
            const { items } = await client.dataset(run.defaultDatasetId).listItems({
              limit: maxItemsLimit,
            })

            if (!items || items.length === 0) {
              throw new Error('Empty dataset returned from Apify actor run.')
            }

            try {
              // call() returns usageTotalUsd=0; the real charge settles on
              // the run endpoint seconds after SUCCEEDED — re-read it.
              const settled = await settleApifyRunCost(client, run)
              costTracker.trackApify({
                stage: 'LINKEDIN_PROFILE_SCRAPE',
                itemsScraped: items.length || 1,
                costUsd: settled.costUsd,
              })
            } catch (_costErr) {
              /* non-fatal */
            }

            const firstItem = items[0]
            const itemStr = typeof firstItem === 'string' ? firstItem : JSON.stringify(firstItem || {})

            // Quota / rate limit / run limit detection
            const isQuotaHit =
              typeof firstItem === 'string' ||
              /limited to \d+ runs|upgrade to a paid plan|rate limit|quota exceeded|free users are limited/i.test(itemStr)

            const hasBasicFields = Boolean(
              firstItem &&
              typeof firstItem === 'object' &&
              (firstItem.fullName ||
                firstItem.firstName ||
                firstItem.name ||
                firstItem.headline ||
                (Array.isArray(firstItem.experience) && firstItem.experience.length > 0) ||
                (Array.isArray(firstItem.experiences) && firstItem.experiences.length > 0) ||
                (Array.isArray(firstItem.positions) && firstItem.positions.length > 0))
            )

            if (isQuotaHit || !hasBasicFields) {
              console.warn(`[Apify Quota/Limit Reached]: Free 50-run limit hit on current token (${tokenMask}): ${itemStr.slice(0, 160)}`)
              throw new Error(`Apify quota or invalid dataset returned on token ${tokenMask}: ${itemStr.slice(0, 80)}`)
            }

            // Valid profile extracted successfully — verify slug matches requested URL
            const mapped = mapApifyProfileToCanonical(firstItem, formattedUrl, actorId)
            if (!isLinkedinProfileMatchingUrl(mapped, formattedUrl)) {
              console.warn('[ApifyScraper] Discarding mismatched profile returned (URL mismatch)')
              return null
            }
            return mapped
          },
          { maxAttempts: options.maxRetries || apifyKeyPool.getKeyCount() }
        )
      } catch (err) {
        console.warn(`[Apify Exhausted]: All Apify tokens failed or hit quota limits (${err.message}). Falling back to Resume-Bridged profile.`)
        return null
      }
    } finally {
      // Retain in cache for 60 seconds to prevent rapid double-runs
      const timer = setTimeout(() => activeScrapes.delete(cleanUrl), 60000)
      if (timer?.unref) timer.unref()
    }
  })()

  activeScrapes.set(cleanUrl, scrapePromise)
  scrapePromise.then((profile) => {
    if (!profile) return
    // Round12: completedScrapeCache unbounded tha — har distinct slug ka
    // poora profile hamesha memory mein (TTL sirf same-slug re-hit par
    // check hota tha), unauth scrape se Render free memory bhar sakti
    // thi. Cap 200, expired pehle, phir oldest.
    const now = Date.now()
    for (const [k, v] of completedScrapeCache) {
      if (now - v.at >= SCRAPE_CACHE_TTL_MS) completedScrapeCache.delete(k)
    }
    while (completedScrapeCache.size >= 200 && !completedScrapeCache.has(cleanUrl)) {
      completedScrapeCache.delete(completedScrapeCache.keys().next().value)
    }
    completedScrapeCache.set(cleanUrl, { at: now, profile: structuredClone(profile) })
  }).catch(() => {})
  return scrapePromise
}

