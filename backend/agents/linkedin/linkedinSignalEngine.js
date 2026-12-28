/**
 * LinkedIn Signal Engine — Deterministic Pre-Audit Signals
 *
 * Computes deterministic SEO and profile health signals:
 * 1. Headline strength (word count, role presence, separator formatting)
 * 2. About section depth (char count, paragraph count, presence of hard metrics /\d/)
 * 3. Social proof brackets (connections: <200, 200-500, 500+; recommendations count)
 * 4. Custom vanity URL check
 *
 * 100% deterministic, 0 LLM calls, runs in < 2ms.
 */

import { normalizeLinkedInProfile } from './linkedinNormalizer.js'

/**
 * Computes deterministic SEO and profile health signals from a LinkedIn profile.
 *
 * @param {Object} rawOrNormalizedProfile - raw scraped data or pre-normalized profile
 * @param {Object} [resumeContext] - optional resume facts/targetRole
 * @returns {Object} Deterministic profile signals
 */
export function extractLinkedInSignals(rawOrNormalizedProfile = {}, resumeContext = {}) {
  const profile = rawOrNormalizedProfile?.isValid !== undefined
    ? rawOrNormalizedProfile
    : normalizeLinkedInProfile(rawOrNormalizedProfile)

  // Round65: pre-normalized profile mein array headline/about/connections
  // asal signal fake — string/array/number type hi asal hai.
  const s65 = (v) => (typeof v === 'string' ? v : '')
  const headline = s65(profile.headline)
  const about = s65(profile.about)
  const experiences = Array.isArray(profile.experiences) ? profile.experiences : []
  const education = Array.isArray(profile.education) ? profile.education : []
  const skills = Array.isArray(profile.skills) ? profile.skills : []

  const connections = profile.connectionsCount
  const recommendations = profile.recommendationsCount
  const hasCustomUrl = profile.hasCustomUrl
  const featured = Array.isArray(profile.featured)
    ? profile.featured
    : Array.isArray(profile.featuredProjects)
    ? profile.featuredProjects
    : []

  // ── 1. Headline Strength Signals ──────────────────────────────────────────
  const headlineWords = headline ? headline.split(/\s+/).filter(Boolean) : []
  const headlineLength = headline.length
  const headlineWordCount = headlineWords.length
  const isHeadlineMissing = headlineWordCount === 0
  const isHeadlineTooShort = !isHeadlineMissing && headlineWordCount < 5
  const isHeadlineTooLong = headlineLength > 220

  // Separator formatting: '|', '•', '/', '—', '-'
  const hasStructuredSeparators = /[|•/—–]/.test(headline)
  const separatorCount = (headline.match(/[|•/—–]/g) || []).length

  // Target role / role presence check
  const rawTargetRole =
    resumeContext?.targetRole ||
    resumeContext?.canonicalResume?.candidate?.targetRole ||
    ''
  const targetRole = (
    typeof rawTargetRole === 'string'
      ? rawTargetRole
      : s65(rawTargetRole?.title || rawTargetRole?.value || rawTargetRole?.label || rawTargetRole?.name || rawTargetRole?.targetRole)
  ).trim()

  let targetRoleKeywordsMatched = 0
  let targetRoleMatches = false
  if (targetRole && !isHeadlineMissing) {
    const roleTokens = targetRole.toLowerCase().split(/\s+/).filter((w) => w.length > 2)
    const hlLower = headline.toLowerCase()
    targetRoleKeywordsMatched = roleTokens.filter((token) => hlLower.includes(token)).length
    targetRoleMatches = roleTokens.length > 0 && targetRoleKeywordsMatched > 0
  }

  // General professional role keyword presence
  const COMMON_ROLES = [
    'engineer', 'developer', 'architect', 'lead', 'manager', 'director',
    'specialist', 'consultant', 'analyst', 'scientist', 'designer', 'head', 'vp',
  ]
  const hasProfessionalRoleTitle = COMMON_ROLES.some((r) => headline.toLowerCase().includes(r))

  // ── 2. About Section Depth Signals ────────────────────────────────────────
  const aboutLength = about.length
  const isAboutMissing = aboutLength === 0
  const isAboutThin = !isAboutMissing && aboutLength < 600
  const isAboutOptimal = aboutLength >= 1400 && aboutLength <= 1800
  const hasAboutMetrics = /\d/.test(about)
  const aboutParagraphs = about ? about.split(/\n\s*\n/).filter((p) => p.trim().length > 0).length : 0

  // ── 3. Social Proof Brackets ──────────────────────────────────────────────
  let connectionBracket = 'unknown'
  const rawConnStr = (typeof connections === 'number' || typeof connections === 'string' ? String(connections) : '').replace(/[^0-9]/g, '')
  const parsedConnections = rawConnStr ? parseInt(rawConnStr, 10) : null

  if (parsedConnections !== null && !isNaN(parsedConnections)) {
    if (parsedConnections >= 500 || (typeof connections === 'string' && connections.includes('500+'))) {
      connectionBracket = '500+'
    } else if (parsedConnections >= 200) {
      connectionBracket = '200-500'
    } else {
      connectionBracket = '<200'
    }
  }

  // ── 4. Completeness & Experience Signals ──────────────────────────────────
  const expWithDescription = experiences.filter(
    (e) => typeof e?.description === 'string' && e.description.length > 60
  ).length

  return {
    headline: {
      text: headline,
      length: headlineLength,
      wordCount: headlineWordCount,
      isMissing: isHeadlineMissing,
      isTooShort: isHeadlineTooShort,
      isTooLong: isHeadlineTooLong,
      hasStructuredSeparators,
      separatorCount,
      targetRoleMatches,
      targetRoleKeywordsMatched,
      hasProfessionalRoleTitle,
    },
    about: {
      text: about,
      charCount: aboutLength,
      length: aboutLength,
      isMissing: isAboutMissing,
      isThin: isAboutThin,
      isOptimal: isAboutOptimal,
      hasMetrics: hasAboutMetrics,
      paragraphCount: aboutParagraphs,
    },
    visibility: {
      connectionsCount: connections,
      connectionBracket,
      recommendationsCount: recommendations,
      hasRecommendations: recommendations !== null && recommendations > 0,
      recommendationsKnown: recommendations !== null && recommendations !== undefined,
      profileUrl: profile.url,
      hasCustomUrl,
    },
    featured: {
      count: featured.length,
      hasFeatured: featured.length > 0,
      items: featured,
      profileUrl: profile.url || '',
    },
    completeness: {
      experienceCount: typeof profile.experienceCount === 'number' ? profile.experienceCount : experiences.length,
      expWithDescription,
      hasExperiences: experiences.length > 0,
      educationCount: education.length,
      hasEducation: education.length > 0,
      // Duplicate claimed skills are counted only once
      skillsCount: (typeof profile.skillsCount === 'number' && profile.skillsCount > skills.length)
        ? profile.skillsCount
        : new Set(skills.map((x) => String(typeof x === 'string' ? x : x?.name || '').toLowerCase().trim()).filter(Boolean)).size,
      skills,
      featuredCount: typeof profile.featuredCount === 'number' ? profile.featuredCount : featured.length,
      projectsCount: typeof profile.projectsCount === 'number' ? profile.projectsCount
        : (Array.isArray(profile.projects) ? profile.projects.length : 0),
      certificationsCount: typeof profile.certificationsCount === 'number' ? profile.certificationsCount
        : (Array.isArray(profile.certifications) ? profile.certifications.length : 0),
      hasContactEmail: profile.contactKnown === false ? null : (typeof profile.contactEmail === 'string' && profile.contactEmail.trim() !== ''), // Round79 array email fake nahi
      hasBanner: profile.bannerKnown === false ? null
        : profile.hasBanner === true && typeof profile.bannerUrl === 'string' && profile.bannerUrl.trim() !== '', // Round79
      featuredKnown: profile.featuredKnown !== false,
      projectsKnown: profile.projectsKnown !== false,
      certificationsKnown: profile.certificationsKnown !== false,
      hasPicture: profile.hasPicture === true && typeof profile.pictureUrl === 'string' && profile.pictureUrl.trim() !== '', // Round79 array photo fake nahi
    },
    raw: {
      experiences,
      education,
    },
  }
}

export default { extractLinkedInSignals }
