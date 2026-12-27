/**
 * Role-specific LinkedIn search titles targeting Hiring Managers (3 clean, clickable searches)
 * and YOE-aware Open to Work title generator.
 */
export function getHiringManagerSearches(targetRole = '') {
  const role = String(targetRole || '').trim()
  const lower = role.toLowerCase()

  // 0. Supply Chain / Logistics / Procurement (before the generic analyst branch)
  if (
    lower.includes('supply chain') ||
    lower.includes('logistics') ||
    lower.includes('procurement') ||
    lower.includes('inventory')
  ) {
    return ['Supply Chain Manager', 'Head of Supply Chain', 'Director of Operations']
  }

  // 1. AI / Data Analyst / BI
  if (
    lower.includes('ai analyst') ||
    lower.includes('data analyst') ||
    lower.includes('bi analyst') ||
    lower.includes('bi developer') ||
    lower.includes('business intelligence') ||
    (lower.includes('analytics') && !lower.includes('business systems')) ||
    (lower.includes('analyst') && !lower.includes('business') && !lower.includes('qa') && !lower.includes('test') && !lower.includes('security'))
  ) {
    return ['Analytics Manager', 'Head of Data', 'Director of Analytics']
  }

  // 2. AI / ML / GenAI Engineer (check before general software/engineer)
  if (
    lower.includes('genai') ||
    lower.includes('generative ai') ||
    lower.includes('machine learning') ||
    lower.includes('ml ') ||
    lower.endsWith('ml') ||
    lower.includes('ai ') ||
    lower.includes('ai engineer') ||
    lower.includes('deep learning') ||
    lower.includes('llm') ||
    lower.includes('nlp') ||
    lower.includes('computer vision')
  ) {
    return ['Head of AI', 'Machine Learning Manager', 'Director of AI']
  }

  // 3. Data Engineer
  if (lower.includes('data engineer') || lower.includes('data platform') || lower.includes('big data') || lower.includes('etl developer')) {
    return ['Data Engineering Manager', 'Head of Data Platform', 'Director of Data Engineering']
  }

  // 4. DevOps / Cloud / Security
  if (
    lower.includes('devops') ||
    lower.includes('cloud') ||
    lower.includes('sre') ||
    lower.includes('site reliability') ||
    lower.includes('infrastructure') ||
    lower.includes('platform engineer') ||
    lower.includes('security') ||
    lower.includes('cyber') ||
    lower.includes('infosec')
  ) {
    return ['DevOps Manager', 'Head of Cloud Infrastructure', 'Director of Security']
  }

  // 5. QA / SDET
  if (
    lower.includes('qa') ||
    lower.includes('sdet') ||
    lower.includes('quality') ||
    lower.includes('test') ||
    lower.includes('testing') ||
    lower.includes('automation engineer')
  ) {
    return ['QA Manager', 'Director of Quality Engineering', 'Engineering Manager']
  }

  // 6. Product / Project Manager
  if (
    lower.includes('product manager') ||
    lower.includes('project manager') ||
    lower.includes('program manager') ||
    lower.includes('scrum') ||
    lower.includes('product owner') ||
    lower.includes('pmo')
  ) {
    return ['Director of Product', 'VP of Product', 'Head of Product']
  }

  // 7. Business Analyst / ERP
  if (
    lower.includes('business analyst') ||
    lower.includes('erp') ||
    lower.includes('business systems') ||
    lower.includes('sap') ||
    lower.includes('salesforce')
  ) {
    return ['Business Systems Manager', 'ERP Manager', 'IT Director']
  }

  // 8. Software / Full Stack / Backend / Frontend Engineer
  if (
    lower.includes('software') ||
    lower.includes('full stack') ||
    lower.includes('fullstack') ||
    lower.includes('backend') ||
    lower.includes('back-end') ||
    lower.includes('frontend') ||
    lower.includes('front-end') ||
    lower.includes('web') ||
    lower.includes('developer') ||
    lower.includes('engineer') ||
    lower.includes('architect') ||
    lower.includes('mobile') ||
    lower.includes('ios') ||
    lower.includes('android') ||
    lower.includes('programmer') ||
    lower.includes('coder')
  ) {
    return ['Engineering Manager', 'Director of Engineering', 'VP of Engineering']
  }

  // 9. Dynamic fallback for any other role
  const cleanRoleName = role.replace(/[^a-zA-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim() || 'Role'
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
    const title = String(raw?.title || raw?.text || raw || '').trim().replace(/\s+/g, ' ')
    if (!title) continue
    const key = title.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    titles.push(title)
    if (titles.length >= 3) break
  }
  if (titles.length === 0) titles.push(...getHiringManagerSearches(targetRole))
  // A variant that is already a Boolean fragment is used as-is (parenthesised);
  // a plain title is quoted so LinkedIn matches the exact phrase.
  const titlePart = titles
    .map((title) => (/\b(?:OR|AND|NOT)\b/.test(title) ? `(${title})` : `"${title.replace(/"/g, '')}"`))
    .join(' OR ')
  return `(${titlePart}) AND ("hiring manager" OR recruiter OR "talent acquisition")`
}

export function linkedInPeopleSearchUrl(booleanQuery = '') {
  return `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(String(booleanQuery || '').trim())}`
}

/**
 * Generates 5 YOE-aware Open to Work job titles.
 * Never outputs Senior/Lead/Staff/Principal for 0-2 yrs,
 * and never outputs Lead/Staff/Principal for 3-5 yrs.
 */
export function deriveOpenToWorkTitlesByYoe(targetRole = '', yoeInput = 3) {
  const roleStr = String(targetRole || 'Software Engineer').trim()
  const cleanBase = roleStr
    .replace(/^(?:Senior|Sr\.?|Lead|Staff|Principal|Junior|Jr\.?|Associate|Mid-Level|Executive|Head of|VP of)\s+/i, '')
    .replace(/\s+(?:I|II|III|IV|Lead|Specialist)$/i, '')
    .trim() || 'Software Engineer'

  const yoe = Math.max(0, Number(yoeInput) || 0)
  const lower = cleanBase.toLowerCase()

  // Pick a close role variant & domain name
  let closeVariant = `${cleanBase} Engineer`
  let domain = cleanBase

  if (lower.includes('ai analyst')) {
    closeVariant = 'Data & AI Analyst'
    domain = 'Analytics'
  } else if (lower.includes('data analyst') || lower.includes('bi')) {
    closeVariant = 'Business Intelligence Analyst'
    domain = 'Data & Analytics'
  } else if (lower.includes('data engineer')) {
    closeVariant = 'Analytics Data Engineer'
    domain = 'Data Engineering'
  } else if (lower.includes('data scientist')) {
    closeVariant = 'Applied Data Scientist'
    domain = 'Data Science'
  } else if (lower.includes('ai') || lower.includes('ml') || lower.includes('machine learning')) {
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
  } else if (lower.includes('qa') || lower.includes('sdet')) {
    closeVariant = 'Quality Automation Engineer'
    domain = 'Quality Engineering'
  } else if (lower.includes('product manager')) {
    closeVariant = 'Technical Product Manager'
    domain = 'Product'
  } else if (lower.includes('business analyst')) {
    closeVariant = 'Business Systems Analyst'
    domain = 'Business Systems'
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
    return Array.from(new Set([
      cleanBase,
      `${cleanBase} II`,
      `${cleanBase} Specialist`,
      closeVariant,
      `Applied ${cleanBase}`,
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
