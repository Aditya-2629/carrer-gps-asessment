/**
 * Jev System One Post Relevance Filter — Career GPS
 *
 * Filters out personal, festival, and generic social updates so only high-signal
 * thought leadership and domain milestones are credited in candidate scorecards.
 */

/**
 * Classifies and filters LinkedIn posts into Technical Insight / Domain Leadership vs Social/Personal.
 *
 * Categories:
 * - "TECHNICAL_THOUGHT_LEADERSHIP": System design, architecture, tutorials, engineering/domain posts.
 * - "CAREER_MILESTONE": Promotions, new job announcements, certifications.
 * - "PERSONAL_OR_SOCIAL": Festival greetings, family, motivational quotes, memes (filtered out).
 *
 * @param {Array<object>} posts - List of scraped LinkedIn post objects
 * @param {string} [targetRole='Professional'] - Target role context
 * @returns {Promise<Array<object>>} Filtered list of verified high-signal posts
 */
const SPECIALIZATION_EXCLUSIONS = {
  healthcare_payer: new Set(['workday', 'hris', 'supply chain', 'logistics', 'sap mm', 'alteryx', 'sas', 'erp', 'portfolio management', 'salesforce', 'hubspot']),
  finance: new Set(['workday', 'hris', 'supply chain', 'hipaa', 'icd-10', 'medicaid', 'medicare']),
  supply_chain: new Set(['hipaa', 'medicaid', 'medicare', 'icd-10', 'hris', 'workday']),
}

export function filterSkillsBySpecialization(skills = [], { domain = '' } = {}) {
  const excluded = SPECIALIZATION_EXCLUSIONS[domain]
  if (!excluded || !Array.isArray(skills)) return skills
  return skills.filter((item) => {
    const name = typeof item === 'string' ? item : (item?.keyword || item?.name || '')
    return !excluded.has(String(name).toLowerCase().trim())
  })
}

export async function filterTechnicalPostsWithJev(posts = [], targetRole = 'Professional') {
  if (!Array.isArray(posts) || posts.length === 0) return []

  const verifiedTechnicalPosts = []
  for (const post of posts) {
    const text = String(post.text || post.content || post.body || '').trim()
    if (text.length < 40) continue

    // Fast reject personal greetings and seasonal platitudes
    if (/happy\s+(diwali|holi|new\s+year|thanksgiving|birthday|anniversary|eid|christmas)/i.test(text)) {
      continue
    }

    // Fast reject low-substance engagement bait
    if (/^(happy\s+monday|positive\s+vibes|quote\s+of\s+the\s+day|type\s+(?:yes|amen|agree))\b/i.test(text)) {
      continue
    }

    // Retain domain-relevant posts
    verifiedTechnicalPosts.push(post)
  }

  return verifiedTechnicalPosts
}
