/**
 * Role-specific LinkedIn search titles targeting Hiring Managers (3 clean, clickable searches)
 * and YOE-aware Open to Work title generator.
 */
// Round40: word-boundary role matching. Substring checks sent HTML
// Developer -> Head of AI (ht**ml**), Latest -> QA (la**test**),
// Mobile -> BI (mo**bi**le), Retail/Email/Domain -> AI, Squad -> QA.
const hasWord = (lower, phrase) =>
  new RegExp(`(?<![a-z0-9])${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![a-z0-9])`).test(lower)
const hasAny = (lower, phrases) => phrases.some((p) => hasWord(lower, p))

export function getHiringManagerSearches(targetRole = '') {
  // Round47: object/true role "object Object Manager"/"true Manager" candidate ko jaata tha.
  const role = typeof targetRole === 'string' ? targetRole.trim() : ''
  const lower = role.toLowerCase()

  if (hasAny(lower, ['supply chain', 'logistics', 'procurement', 'inventory'])) {
    return ['Supply Chain Manager', 'Head of Supply Chain', 'Director of Operations']
  }
  if (hasAny(lower, ['security', 'cyber', 'cybersecurity', 'infosec'])) {
    return ['Director of Security', 'Security Manager', 'Head of Information Security']
  }
  if (
    hasAny(lower, ['ai analyst', 'data analyst', 'bi analyst', 'bi developer', 'business intelligence']) ||
    (hasWord(lower, 'analytics') && !hasWord(lower, 'business systems')) ||
    (hasWord(lower, 'analyst') && !hasAny(lower, ['business', 'qa', 'test', 'testing', 'security']))
  ) {
    return ['Analytics Manager', 'Head of Data', 'Director of Analytics']
  }
  if (hasAny(lower, ['genai', 'generative ai', 'machine learning', 'ml', 'ai', 'deep learning', 'llm', 'nlp', 'computer vision'])) {
    return ['Head of AI', 'Machine Learning Manager', 'Director of AI']
  }
  if (hasAny(lower, ['data engineer', 'data platform', 'big data', 'etl developer'])) {
    return ['Data Engineering Manager', 'Head of Data Platform', 'Director of Data Engineering']
  }
  if (hasAny(lower, ['devops', 'cloud', 'sre', 'site reliability', 'infrastructure', 'platform engineer'])) {
    return ['DevOps Manager', 'Head of Cloud Infrastructure', 'Director of Engineering']
  }
  if (hasAny(lower, ['qa', 'sdet', 'quality assurance', 'test', 'testing', 'automation engineer'])) {
    return ['QA Manager', 'Director of Quality Engineering', 'Engineering Manager']
  }
  if (hasAny(lower, ['product manager', 'project manager', 'program manager', 'scrum', 'product owner', 'pmo'])) {
    return ['Director of Product', 'VP of Product', 'Head of Product']
  }
  if (hasAny(lower, ['business analyst', 'erp', 'business systems', 'sap', 'salesforce'])) {
    return ['Business Systems Manager', 'ERP Manager', 'IT Director']
  }
  if (hasAny(lower, ['software', 'full stack', 'fullstack', 'backend', 'back-end', 'frontend', 'front-end', 'web', 'developer', 'engineer', 'architect', 'mobile', 'ios', 'android', 'programmer', 'coder'])) {
    return ['Engineering Manager', 'Director of Engineering', 'VP of Engineering']
  }
  const cleanRoleName = role.replace(/[^a-zA-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim() || 'Role'
  // Round40: "Retail Manager Manager" nahi — manager ke upar head/director.
  if (/\bmanager$/i.test(cleanRoleName)) {
    const base = cleanRoleName.replace(/\s+manager$/i, '')
    return [`Senior ${cleanRoleName}`, `Head of ${base}`, `Director of ${base}`]
  }
  return [`${cleanRoleName} Manager`, `Head of ${cleanRoleName}`, `Director of ${cleanRoleName}`]
}

export function getHiringManagerSearchQuery(targetRole = '') {
  return getHiringManagerSearches(targetRole)[0]
}

/**
 * Full LinkedIn Boolean people-search string for finding hiring managers.
 * Title variants (dynamic from the target role, or backend-supplied titles)
 * are OR-ed together and combined with hiring-manager / recruiter terms:
 *   ("Analytics Manager" OR "Head of Data" OR "Director of Analytics")
 *   AND ("hiring manager" OR recruiter OR "talent acquisition")
 * This exact string is what the candidate sees, copies, and searches with.
 */
export function buildHiringManagerBooleanQuery(targetRole = '', titleVariants = null) {
  const rawTitles =
    Array.isArray(titleVariants) && titleVariants.length > 0
      ? titleVariants
      : getHiringManagerSearches(targetRole)
  const seen = new Set()
  const titles = []
  for (const raw of rawTitles) {
    const rawTitle = typeof raw === 'string' ? raw : typeof raw?.title === 'string' ? raw.title : typeof raw?.text === 'string' ? raw.text : '' // Round47: {x:1}/true variant "[object Object]"/"true" Boolean mein
    const title = rawTitle.trim().replace(/\s+/g, ' ')
    if (!title) continue
    const key = title.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    titles.push(title)
    if (titles.length >= 3) break
  }
  if (titles.length === 0) titles.push(...getHiringManagerSearches(targetRole))
  // Round40: variant hamesha plain title hai. Pehle OR/AND/NOT wala
  // variant as-is Boolean ban jaata tha — ek title poori query ka
  // matlab badal sakta tha (NOT recruiter). Operator/quote/paren
  // hata ke exact phrase quote karo.
  const titlePart = titles
    .map((title) => `"${title.replace(/["()]/g, ' ').replace(/\b(?:OR|AND|NOT)\b/gi, ' ').replace(/\s+/g, ' ').trim()}"`)
    .filter((t) => t.length > 2)
    .join(' OR ')
  return `(${titlePart}) AND ("hiring manager" OR recruiter OR "talent acquisition")`
}

export function linkedInPeopleSearchUrl(booleanQuery = '') {
  return `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(typeof booleanQuery === 'string' ? booleanQuery.trim() : '')}` // Round47: object query %5Bobject%20Object%5D link
}

/**
 * Generates 5 YOE-aware Open to Work job titles.
 * Never outputs Senior/Lead/Staff/Principal for 0-2 yrs,
 * and never outputs Lead/Staff/Principal for 3-5 yrs.
 */
export function deriveOpenToWorkTitlesByYoe(targetRole = '', yoeInput = 3) {
  const roleStr = (typeof targetRole === 'string' && targetRole.trim() ? targetRole : 'Software Engineer').trim() // Round47: [object Object] titles
  // Round40: "Senior Senior X" par Junior Senior X banta tha (ek hi
  // strip), "Data Specialist" -> "Data", "Squad Lead" -> "Squad".
  // Seniority baar-baar hatao; suffix sirf 3+ shabd wale title se.
  let cleanBase = roleStr
  for (let i = 0; i < 4; i += 1) {
    const next = cleanBase.replace(/^(?:Senior|Sr\.?|Lead|Staff|Principal|Junior|Jr\.?|Associate|Mid-Level|Executive|Head of|VP of)\s+/i, '')
    if (next === cleanBase) break
    cleanBase = next
  }
  if (cleanBase.split(/\s+/).length >= 3) {
    cleanBase = cleanBase.replace(/\s+(?:I|II|III|IV|Lead|Specialist)$/i, '')
  }
  cleanBase = cleanBase.trim() || 'Software Engineer'

  // Round40: "3-5" / "5+" string Number() se NaN -> 0 -> Junior titles
  // 5 saal wale ko. Pehla number lo, 0-50 band.
  const yoeMatch = (typeof yoeInput === 'number' || typeof yoeInput === 'string' ? String(yoeInput) : '').match(/\d+(?:\.\d+)?/) // Round47: [10] Lead titles jhooth
  const yoe = Math.min(50, Math.max(0, yoeMatch ? Number(yoeMatch[0]) : 0))
  const lower = cleanBase.toLowerCase()

  // Pick a close role variant & domain name
  let closeVariant = `${cleanBase} Engineer`
  let domain = cleanBase

  if (lower.includes('ai analyst')) {
    closeVariant = 'Data & AI Analyst'
    domain = 'Analytics'
  } else if (hasWord(lower, 'data analyst') || hasWord(lower, 'bi') || hasWord(lower, 'business intelligence')) {
    closeVariant = 'Business Intelligence Analyst'
    domain = 'Data & Analytics'
  } else if (lower.includes('data engineer')) {
    closeVariant = 'Analytics Data Engineer'
    domain = 'Data Engineering'
  } else if (lower.includes('data scientist')) {
    closeVariant = 'Applied Data Scientist'
    domain = 'Data Science'
  } else if (hasAny(lower, ['ai', 'ml', 'machine learning', 'genai'])) {
    closeVariant = 'Applied AI Engineer'
    domain = 'AI & Machine Learning'
  } else if (lower.includes('full stack') || lower.includes('fullstack')) {
    closeVariant = 'Software Engineer'
    domain = 'Engineering'
  } else if (lower.includes('frontend') || lower.includes('front-end')) {
    closeVariant = 'UI Software Engineer'
    domain = 'Frontend Engineering'
  } else if (lower.includes('backend') || lower.includes('back-end')) {
    closeVariant = 'API & Systems Engineer'
    domain = 'Backend Engineering'
  } else if (lower.includes('software')) {
    closeVariant = 'Full Stack Developer'
    domain = 'Engineering'
  } else if (lower.includes('devops') || lower.includes('cloud') || lower.includes('sre')) {
    closeVariant = 'Site Reliability Engineer'
    domain = 'Cloud Infrastructure'
  } else if (hasAny(lower, ['qa', 'sdet'])) {
    closeVariant = 'Quality Automation Engineer'
    domain = 'Quality Engineering'
  } else if (lower.includes('product manager')) {
    closeVariant = 'Technical Product Manager'
    domain = 'Product'
  } else if (lower.includes('business analyst')) {
    closeVariant = 'Business Systems Analyst'
    domain = 'Business Systems'
  } else if (/\bspecialist$/i.test(cleanBase)) {
    closeVariant = cleanBase.replace(/specialist$/i, 'Analyst')
    domain = cleanBase.replace(/\s+specialist$/i, '')
  } else if (/\bmanager$/i.test(cleanBase)) {
    closeVariant = `Assistant ${cleanBase}`
    domain = cleanBase.replace(/\s+manager$/i, '')
  } else {
    closeVariant = `${cleanBase} Specialist`
    domain = cleanBase
  }

  if (yoe <= 2) {
    return Array.from(new Set([
      cleanBase,
      `Junior ${cleanBase}`,
      `Associate ${cleanBase}`,
      `${cleanBase} I`,
      closeVariant,
    ])).slice(0, 5)
  }

  if (yoe <= 5) {
    const specialistTitle = /\b(manager|specialist)$/i.test(cleanBase) ? closeVariant : `${cleanBase} Specialist`
    const appliedTitle = /\bmanager$/i.test(cleanBase) ? `Deputy ${cleanBase}` : `Applied ${cleanBase}`
    return Array.from(new Set([
      cleanBase,
      `${cleanBase} II`,
      specialistTitle,
      closeVariant,
      appliedTitle,
    ])).slice(0, 5)
  }

  if (yoe <= 8) {
    return Array.from(new Set([
      `Senior ${cleanBase}`,
      `${cleanBase} III`,
      `Lead ${cleanBase}`,
      `Senior ${closeVariant.replace(/^Senior\s+/i, '')}`,
      `${cleanBase} Lead`,
    ])).slice(0, 5)
  }

  return Array.from(new Set([
    `Lead ${cleanBase}`,
    `Principal ${cleanBase}`,
    `Staff ${cleanBase}`,
    `Head of ${domain}`,
    `Director of ${domain}`,
  ])).slice(0, 5)
}
