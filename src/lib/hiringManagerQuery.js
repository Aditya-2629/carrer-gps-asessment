/**
 * Role-specific LinkedIn search query generator targeting Hiring Managers.
 */
export function getHiringManagerSearchQuery(targetRole = '') {
  const role = String(targetRole || '').trim()
  const lower = role.toLowerCase()

  // 1. AI Analyst / Data Analyst / BI
  if (
    lower.includes('ai analyst') ||
    lower.includes('data analyst') ||
    lower.includes('bi analyst') ||
    lower.includes('bi developer') ||
    lower.includes('business intelligence') ||
    (lower.includes('analytics') && !lower.includes('business systems')) ||
    (lower.includes('analyst') && !lower.includes('business') && !lower.includes('qa') && !lower.includes('test') && !lower.includes('security'))
  ) {
    return '("Analytics Manager" OR "Head of Data" OR "Director of Analytics" OR "Data Science Manager" OR "BI Manager") AND ("Hiring" OR "Data" OR "Analytics")'
  }

  // 2. AI / ML / GenAI Engineer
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
    return '("Head of AI" OR "ML Engineering Manager" OR "Director of AI" OR "VP of Engineering") AND ("Hiring" OR "AI" OR "Machine Learning" OR "LLM")'
  }

  // 3. Data Engineer
  if (lower.includes('data engineer') || lower.includes('data platform') || lower.includes('big data') || lower.includes('etl developer')) {
    return '("Data Engineering Manager" OR "Head of Data Platform" OR "Director of Data Engineering") AND ("Hiring" OR "Data")'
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
    return '("DevOps Manager" OR "Head of Infrastructure" OR "Director of Cloud" OR "CISO") AND ("Hiring" OR "Cloud" OR "SRE")'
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
    return '("QA Manager" OR "Director of Quality Engineering" OR "Engineering Manager") AND ("Hiring" OR "QA" OR "Automation")'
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
    return '("Director of Product" OR "VP of Product" OR "Head of Product" OR "PMO Director") AND ("Hiring" OR "Product")'
  }

  // 7. Business Analyst / ERP
  if (
    lower.includes('business analyst') ||
    lower.includes('erp') ||
    lower.includes('business systems') ||
    lower.includes('sap') ||
    lower.includes('salesforce')
  ) {
    return '("Director of Business Systems" OR "IT Director" OR "ERP Manager" OR "Analytics Manager") AND ("Hiring")'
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
    return '("Engineering Manager" OR "Director of Engineering" OR "VP of Engineering" OR "Head of Engineering") AND ("Hiring" OR "Software" OR "Engineering")'
  }

  // 9. Dynamic fallback for any other role
  const cleanRoleName = role.replace(/[^a-zA-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim() || 'Role'
  return `("${cleanRoleName} Manager" OR "Head of ${cleanRoleName}" OR "Director of ${cleanRoleName}") AND ("Hiring")`
}
