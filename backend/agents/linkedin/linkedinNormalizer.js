/**
 * LinkedIn Profile Normalizer
 *
 * Ingests raw scraped LinkedIn data (Apify scraper, JSON uploads, manual payloads)
 * and normalizes it into a standardized, sanitized Canonical LinkedIn Profile.
 *
 * 100% deterministic, zero LLM calls.
 */

import { isInferredProfile, inferredMarkers, profileEvidence } from './linkedinGuards.js'

const NOT_SPECIFIED = /^(?:not\s*specified|n\/?a|none|null|undefined|unknown|\s*)$/i

export function extractImageUrl(val) {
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
 * Strips HTML tags, decodes common entities, and trims whitespace.
 * Never outputs "[object Object]".
 *
 * @param {any} val
 * @returns {string} Sanitized string or empty string
 */
export function sanitizeText(val) {
  if (val === null || val === undefined) return ''
  // Round65: ['Asha Rao']/['Data Analyst'] array-join se asal naam/headline
  // fake, object field array par crash — string/number hi asal hai.
  let str = ''
  if (typeof val === 'object' && !Array.isArray(val)) {
    const cand = val.url || val.parsed?.text || val.linkedinText || val.text || val.summary || val.description || val.name || ''
    str = typeof cand === 'string' ? cand : (typeof cand === 'number' ? String(cand) : '')
  } else if (typeof val === 'string' || typeof val === 'number') {
    str = String(val)
  }
  // Strip basic HTML tags
  str = str.replace(/<[^>]*>/g, ' ')
  // Replace HTML entities
  str = str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
  // Collapse whitespace
  str = str.replace(/[ \t]+/g, ' ').trim()
  return NOT_SPECIFIED.test(str) ? '' : str
}

/**
 * Extracts a numeric count from number or string (e.g. "500+", "150 connections", 3).
 *
 * @param {any} val
 * @returns {number|null}
 */
export function parseCount(val) {
  if (typeof val === 'number' && !Number.isNaN(val)) return Math.max(0, Math.round(val))
  // Round65: ['500'] length se connections=1 fake — array count nahi hai.
  if (typeof val === 'string') {
    const clean = val.replace(/,/g, '').trim()
    const match = clean.match(/(\d+)/)
    if (match) return parseInt(match[1], 10)
  }
  return null
}

/**
 * Normalizes a single experience record.
 *
 * @param {Object} exp
 * @returns {Object|null}
 */
function normalizeExperience(exp) {
  if (!exp || typeof exp !== 'object') return null

  const title = sanitizeText(exp.position || exp.title || exp.role)
  const company = sanitizeText(exp.companyName || exp.company || exp.organization)
  if (!title && !company) return null

  const formattedDateRange = [
    exp.startDate?.text || (exp.startDate?.year ? `${exp.startDate.month ? exp.startDate.month + '/' : ''}${exp.startDate.year}` : exp.startDate),
    exp.endDate?.text || (exp.endDate?.year ? `${exp.endDate.month ? exp.endDate.month + '/' : ''}${exp.endDate.year}` : ((exp.isCurrent || exp.current === true) ? 'Present' : exp.endDate)),
  ]
    .filter(Boolean)
    .join(' – ')

  const dates = sanitizeText(
    exp.duration ||
    exp.dateRange ||
    exp.dates ||
    exp.timePeriod ||
    formattedDateRange
  )

  const rawDesc = exp.description || exp.summary || exp.details
  const description = typeof rawDesc === 'string'
    ? sanitizeText(rawDesc)
    : (typeof rawDesc?.text === 'string'
      ? sanitizeText(rawDesc.text)
      : (Array.isArray(rawDesc) ? rawDesc.map(b => (typeof b === 'string' ? b : b?.text || '')).join(' ') : ''))
  const location = sanitizeText(exp.location?.parsed?.text || exp.location?.linkedinText || exp.location || exp.geo)
  const companyLogo = exp.companyLogo === null ? null : (extractImageUrl(exp.companyLogo) || null)

  const media = exp.media || exp.attachments || exp.documents || exp.files ||
    exp.images || exp.videos || exp.links || null
  return {
    title: title || 'Role Not Specified',
    company: company || 'Company Not Specified',
    companyLogo,
    companyId: exp.companyId || exp.companyLinkedinUrl || null,
    dates,
    description,
    location,
    ...(media ? { media } : {}),
    isCurrent: exp.isCurrent === true || exp.current === true || /present|current/i.test(dates), // Round80
  }
}

/**
 * Normalizes a single education record.
 *
 * @param {Object} edu
 * @returns {Object|null}
 */
function normalizeEducation(edu) {
  if (!edu) return null
  if (typeof edu === 'string') {
    const cleanStr = sanitizeText(edu)
    if (!cleanStr) return null
    return {
      school: cleanStr,
      degree: '',
      fieldOfStudy: null,
      dates: '',
    }
  }
  if (typeof edu !== 'object') return null

  const school = sanitizeText(
    edu.schoolName ||
    edu.school ||
    edu.institution ||
    edu.university ||
    edu.organization ||
    edu.name ||
    edu.title
  )
  const degree = sanitizeText(
    edu.degree ||
    edu.degreeName ||
    edu.qualification ||
    edu.program
  )
  const fieldOfStudy = sanitizeText(edu.fieldOfStudy || edu.major || edu.field) || null
  if (!school && !degree) return null

  const startSrc = edu.startDate || edu.timePeriod?.startDate
  const endSrc = edu.endDate || edu.timePeriod?.endDate
  const dates = sanitizeText(
    edu.dates ||
    edu.period ||
    edu.dateRange ||
    [
      startSrc?.text || (startSrc?.year ? String(startSrc.year) : startSrc),
      endSrc?.text || (endSrc?.year ? String(endSrc.year) : endSrc),
    ]
      .filter(Boolean)
      .join(' – ')
  )

  return {
    school: school || 'Institution Not Specified',
    degree,
    fieldOfStudy,
    dates,
  }
}

/**
 * Normalizes a single certification record.
 *
 * @param {Object} cert
 * @returns {Object|null}
 */
function normalizeCertification(cert) {
  if (!cert || typeof cert !== 'object') return null
  const name = sanitizeText(cert.title || cert.name)
  if (!name) return null
  const issuer = sanitizeText(cert.issuedBy || cert.issuer || cert.organization || cert.authority) || 'N/A'
  const issueDate = sanitizeText(cert.issuedAt || cert.issueDate || cert.date || cert.year)
  const url = sanitizeText(cert.url || cert.licenseUrl)
  return { name, issuer, issueDate, url }
}

/**
 * Normalizes a single project record.
 *
 * @param {Object} proj
 * @returns {Object|null}
 */
function normalizeProject(proj) {
  if (!proj || typeof proj !== 'object') return null
  const title = sanitizeText(proj.title || proj.name)
  if (!title) return null
  const description = sanitizeText(proj.description || proj.summary)
  const url = sanitizeText(proj.url || proj.link)
  const dates = sanitizeText(
    proj.dates ||
    proj.dateRange ||
    [proj.startDate?.text || proj.startDate, proj.endDate?.text || proj.endDate].filter(Boolean).join(' – ')
  )
  return { title, description, url, dates }
}

/**
 * Normalizes skills input (supports string array, object array, comma-separated string).
 *
 * @param {any} skillsInput
 * @returns {string[]} Deduplicated, sanitized skills list
 */
export function normalizeSkills(skillsInput) {
  const list = []
  if (Array.isArray(skillsInput)) {
    for (const item of skillsInput) {
      if (typeof item === 'string') {
        const split = item.split(/[,;\n]/)
        for (const s of split) {
          const cleaned = sanitizeText(s)
          if (cleaned) list.push(cleaned)
        }
      } else if (item && typeof item === 'object') {
        const cleaned = sanitizeText(item.name || item.skill || item.title)
        if (cleaned) {
          const split = cleaned.split(/[,;\n]/)
          for (const s of split) {
            const sc = sanitizeText(s)
            if (sc) list.push(sc)
          }
        }
      }
    }
  } else if (typeof skillsInput === 'string') {
    const split = skillsInput.split(/[,;\n]/)
    for (const s of split) {
      const cleaned = sanitizeText(s)
      if (cleaned) list.push(cleaned)
    }
  }

  // Deduplicate case-insensitively while preserving original capitalization
  const seen = new Set()
  const result = []
  for (const s of list) {
    const lower = s.toLowerCase()
    if (!seen.has(lower)) {
      seen.add(lower)
      result.push(s)
    }
  }
  return result
}

/**
 * Canonical LinkedIn Profile Normalizer
 *
 * @param {Object} rawProfile - Scraped LinkedIn profile data from Apify, API, or manual JSON
 * @returns {Object} Canonical, sanitized LinkedIn profile
 */
export function normalizeLinkedInProfile(rawProfile = {}) {
  if (!rawProfile || typeof rawProfile !== 'object') {
    return {
      fullName: '',
      headline: '',
      about: '',
      location: 'Not Specified',
      pictureUrl: '',
      bannerUrl: '',
      hasPicture: false,
      hasBanner: false,
      experiences: [],
      education: [],
      certifications: [],
      projects: [],
      skills: [],
      topSkills: [],
      sectionTotals: null,
      featured: [],
      connectionsCount: null,
      recommendationsCount: null,
      recommendations: [], languages: null, volunteer: null,
      industry: '', currentTitle: '', currentCompany: '',
      contactEmail: '', openToWork: null, skillsCount: 0, experienceCount: 0,
      featuredCount: 0, url: '',
      hasCustomUrl: false,
      isValid: false,
      inferredFromResume: isInferredProfile(rawProfile),
      ...inferredMarkers(rawProfile),
    }
  }

  const fullName = sanitizeText(
    rawProfile.fullName ||
    rawProfile.name ||
    [rawProfile.firstName, rawProfile.lastName].filter(Boolean).join(' ')
  )
  const headline = sanitizeText(rawProfile.headline || rawProfile.title)
  const about = sanitizeText(rawProfile.about || rawProfile.summary || rawProfile.bio)
  const location =
    sanitizeText(
      rawProfile.location?.parsed?.text ||
      rawProfile.location?.linkedinText ||
      rawProfile.location?.text ||
      rawProfile.location?.name ||
      rawProfile.location
    ) || 'Not Specified'

  // Experiences
  const rawExperiences = Array.isArray(rawProfile.experiences)
    ? rawProfile.experiences
    : Array.isArray(rawProfile.experience)
    ? rawProfile.experience
    : Array.isArray(rawProfile.positions)
    ? rawProfile.positions
    : []
  const experiences = rawExperiences.map(normalizeExperience).filter(Boolean)

  // Education
  const rawEducation =
    [
      rawProfile.education,
      rawProfile.educations,
      rawProfile.educationHistory,
      rawProfile.schools,
      rawProfile.academicHistory,
    ].find((arr) => Array.isArray(arr) && arr.length > 0) || []
  const education = rawEducation.map(normalizeEducation).filter(Boolean)

  // Certifications
  const rawCertifications = Array.isArray(rawProfile.certifications)
    ? rawProfile.certifications
    : Array.isArray(rawProfile.licensesAndCertifications)
    ? rawProfile.licensesAndCertifications
    : Array.isArray(rawProfile.licenses)
    ? rawProfile.licenses
    : []
  const certifications = rawCertifications.map(normalizeCertification).filter(Boolean)

  // Projects
  const rawProjects = Array.isArray(rawProfile.projects)
    ? rawProfile.projects
    : Array.isArray(rawProfile.featuredProjects)
    ? rawProfile.featuredProjects
    : Array.isArray(rawProfile.portfolio)
    ? rawProfile.portfolio
    : []
  const projects = rawProjects.map(normalizeProject).filter(Boolean)

  // Skills (preserve all up to 100)
  const skills = normalizeSkills(rawProfile.skills || rawProfile.skillsList).slice(0, 100)

  // Top Skills
  const topSkills = Array.isArray(rawProfile.topSkills)
    ? rawProfile.topSkills.map((s) => typeof s === 'string' ? s : s?.name).filter(Boolean)
    : typeof rawProfile.topSkills === 'string'
    ? rawProfile.topSkills.split(/\s*[•·|,]\s*/).filter(Boolean)
    : []

  const sectionTotals = rawProfile.sectionTotals || null
  const featured = Array.isArray(rawProfile.featured?.slides)
    ? rawProfile.featured.slides
    : Array.isArray(rawProfile.featured)
    ? rawProfile.featured
    : []

  // Visual Branding
  const pictureUrl = extractImageUrl(
    rawProfile.pictureUrl ||
      rawProfile.profilePic ||
      rawProfile.profilePicHighQuality ||
      rawProfile.profilePicture ||
      rawProfile.avatar ||
      rawProfile.photoUrl ||
      rawProfile.displayPictureUrl ||
      rawProfile.img ||
      ''
  )
  const isGhostPicture = !pictureUrl || /ghost_person|ghost-person|default-avatar|no-photo|camera\.png/i.test(pictureUrl)
  const hasPicture = !isGhostPicture && Boolean(pictureUrl) // a stale boolean without a URL will not do

  const bannerUrl = extractImageUrl(
    rawProfile.bannerUrl || rawProfile.coverUrl || rawProfile.backgroundUrl || rawProfile.coverPicture || rawProfile.backgroundPicture || rawProfile.banner || ''
  )
  const isDefaultBanner = !bannerUrl || /default-banner|banner-default|default_banner/i.test(bannerUrl)
  const hasBanner = !isDefaultBanner && Boolean(bannerUrl) // stale hasBanner:true without a URL = false

  // Visibility / Social Proof
  const connectionsCount = parseCount(
    rawProfile.connectionsCount ?? rawProfile.connections ?? rawProfile.connectionCount
  )
  const recArrRaw = Array.isArray(rawProfile.recommendations) ? rawProfile.recommendations : []
  const recCountParsed = parseCount(
    rawProfile.recommendationsCount ?? (typeof rawProfile.recommendations === 'number' ? rawProfile.recommendations : null) ?? rawProfile.recommendationCount ?? rawProfile.receivedRecommendations
  )
  const recommendationsCount = recArrRaw.length
    ? (recArrRaw.length >= 10 && typeof recCountParsed === 'number' && recCountParsed > recArrRaw.length ? recCountParsed : recArrRaw.length)
    : recCountParsed

  const rawUrl = sanitizeText(rawProfile.url || rawProfile.profileUrl || rawProfile.publicIdentifier)
  const url = rawUrl.startsWith('http')
    ? rawUrl
    : rawUrl
    ? `https://www.linkedin.com/in/${rawUrl.replace(/^\/+/, '')}`
    : ''
  const hasCustomUrl =
    /linkedin\.com\/in\/[^/]+/i.test(url) && !/pub-|ACoAA/i.test(url)

  // Languages/volunteer: field absent in the source = null (not_assessed),
  // empty array = section empty (missing). Do not treat the two as one.
  const rawLanguages = rawProfile.languages ?? rawProfile.languageProficiencies
  const languages = rawLanguages === null || rawLanguages === undefined ? null
    : (Array.isArray(rawLanguages) ? rawLanguages : [rawLanguages])
        .map((l) => typeof l === 'string' ? { name: sanitizeText(l) }
          : { name: sanitizeText(l?.name || l?.language), proficiency: sanitizeText(l?.proficiency || l?.level) })
        .filter((l) => l.name)
  const rawVolunteer = rawProfile.volunteer ?? rawProfile.volunteerExperience ??
    rawProfile.volunteering ?? rawProfile.volunteerExperiences
  const volunteer = rawVolunteer === null || rawVolunteer === undefined ? null
    : (Array.isArray(rawVolunteer) ? rawVolunteer : [rawVolunteer])
        .map((v) => typeof v === 'string' ? { role: sanitizeText(v), organization: '' }
          : { role: sanitizeText(v?.role || v?.title), organization: sanitizeText(v?.organization || v?.company) })
        .filter((v) => v.role || v.organization)

  const isValid = Boolean(fullName || headline || experiences.length > 0)

  return {
    fullName,
    headline,
    about,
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
    connectionsCount,
    recommendationsCount,
    recommendations: Array.isArray(rawProfile.recommendations) ? rawProfile.recommendations.slice(0, 10) : [],
    languages,
    volunteer,
    industry: sanitizeText(rawProfile.industry || rawProfile.industryName),
    currentTitle: sanitizeText(rawProfile.currentTitle || rawProfile.jobTitle || experiences[0]?.title),
    currentCompany: sanitizeText(rawProfile.currentCompany || rawProfile.companyName || experiences[0]?.company),
    contactEmail: sanitizeText(rawProfile.contactEmail || rawProfile.email || rawProfile.contactInfo?.email),
    openToWork: rawProfile.openToWork ?? rawProfile.isOpenToWork ?? null,
    skillsCount: typeof rawProfile.skillsCount === 'number' ? rawProfile.skillsCount : skills.length,
    experienceCount: typeof rawProfile.experienceCount === 'number' ? rawProfile.experienceCount : experiences.length,
    featuredCount: Math.max(featured.length, typeof rawProfile.featuredCount === 'number' ? rawProfile.featuredCount : 0),
    educationCount: Math.max(education.length, rawProfile.educationCount || 0),
    projectsCount: Math.max(projects.length, rawProfile.projectsCount || 0),
    certificationsCount: Math.max(certifications.length, rawProfile.certificationsCount || 0),
    // RERATE2: field absent in scrape = UNKNOWN, explicit empty = known
    // zero. Unknown must not be scored as known-empty (excellent avg 61).
    featuredKnown: Array.isArray(rawProfile.featured) || typeof rawProfile.featuredCount === 'number',
    projectsKnown: Array.isArray(rawProfile.projects) || typeof rawProfile.projectsCount === 'number',
    certificationsKnown: Array.isArray(rawProfile.certifications) ||
      Array.isArray(rawProfile.licensesAndCertifications) || typeof rawProfile.certificationsCount === 'number',
    bannerKnown: Boolean(bannerUrl) || 'bannerUrl' in rawProfile || 'coverUrl' in rawProfile ||
      'backgroundUrl' in rawProfile || 'banner' in rawProfile,
    contactKnown: Boolean(rawProfile.contactEmail || rawProfile.email || rawProfile.contactInfo?.email) ||
      'contactEmail' in rawProfile || 'contactInfo' in rawProfile,
    url,
    hasCustomUrl,
    isValid,
    ...inferredMarkers(rawProfile),
    inferredFromResume: isInferredProfile(rawProfile),
    apifyQuotaFallback: rawProfile.apifyQuotaFallback === true, // Round79 array fallback fake nahi
    profileSource: rawProfile.profileSource || rawProfile.source || (isInferredProfile(rawProfile) ? 'resume_inferred' : 'scraped'),
    evidence: profileEvidence({ about, experiences, skills, topSkills, education, projects, featured, certifications, connectionsCount, recommendationsCount }),
  }
}

export default {
  normalizeLinkedInProfile,
  sanitizeText,
  parseCount,
  normalizeSkills,
}
