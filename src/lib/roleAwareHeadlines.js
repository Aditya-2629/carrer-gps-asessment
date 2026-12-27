// Role-aware fallback LinkedIn headlines (24 Dec 2026 fix).
// Bug fixed: fallback headlines were hardcoded software-flavoured
// ("Full Stack Development | Cloud & Distributed Systems") for EVERY role,
// so a healthcare/HR/finance candidate got a wrong-domain headline whenever
// the backend headline was null (joined output: optimizedHeadlines null).
// Rules: domain segment comes from the candidate's own target role only;
// skills segment uses only candidate skills passed in (never invented
// React/AWS/etc.); no skills -> segment omitted, not fabricated.
// Caller still runs ensureOpenToWork() (locked rule) on every headline.

const DOMAINS = [
  { key: 'healthcare', re: /health|clinical|medical|nurse|patient|hospital|payer|provider|pharma|hipaa|ehr|emr/i,
    focus: 'Healthcare Operations & Patient Outcomes', broad: 'Healthcare Delivery & Compliance' },
  { key: 'hr', re: /human resources|\bhr\b|recruit|talent|people operations/i,
    focus: 'Talent Acquisition & People Operations', broad: 'Hiring, Onboarding & Employee Experience' },
  { key: 'finance', re: /financ|account|fp&a|audit|tax|treasury|banking/i,
    focus: 'Financial Planning, Reporting & Controls', broad: 'Finance Operations & Analysis' },
  { key: 'sales', re: /sales|business development|account executive|revenue/i,
    focus: 'Pipeline Growth & Client Relationships', broad: 'Revenue Growth & Account Management' },
  { key: 'marketing', re: /marketing|brand|growth|seo|content|social media/i,
    focus: 'Campaign Strategy & Audience Growth', broad: 'Brand, Content & Demand Generation' },
  { key: 'data', re: /data|analytics|business intelligence|\bbi\b|machine learning|scientist/i,
    focus: 'Analytics, Reporting & Data Quality', broad: 'Data-Driven Decision Support' },
  { key: 'software', re: /software|developer|backend|frontend|full.?stack|\bsde\b|devops|cloud engineer|web developer/i,
    focus: 'Software Development & System Design', broad: 'Building Reliable, Scalable Products' },
  { key: 'operations', re: /operations|supply chain|logistics|procurement|program manager|project manager/i,
    focus: 'Process Improvement & Delivery', broad: 'Operations & Cross-Functional Delivery' },
]

export function domainForRole(targetRole) {
  const role = String(targetRole || '')
  return DOMAINS.find((d) => d.re.test(role)) || null
}

export function buildFallbackHeadlines({ targetRole, skills = [] } = {}) {
  const role = String(targetRole || '').trim() || 'Professional'
  const cleanSkills = [...new Set((skills || []).map((s) => String(s || '').trim()).filter(Boolean))]
  const top = cleanSkills.slice(0, 6).join(', ')
  const specialized = cleanSkills.slice(0, 4).join(', ')
  const domain = domainForRole(role)
  const seg = (...parts) => parts.filter(Boolean).join(' | ')
  const list = [
    {
      headline: seg(role, domain?.focus, top),
      formula: 'Best Overall • Recommended',
      whyItWorks: 'Target role first for Boolean search, then your domain focus and your own verified skills.',
    },
    {
      headline: seg(role, specialized ? `Specialized in ${specialized}` : domain?.focus),
      formula: 'Specialized Focus',
      whyItWorks: 'Highlights your niche skills for targeted hiring searches.',
    },
    {
      headline: seg(role, domain?.broad, top),
      formula: 'Broad Opportunities',
      whyItWorks: 'Broadens recruiter keyword indexing across adjacent roles in your domain.',
    },
  ]
  // Never show the same headline twice (no-skills / unknown-domain cases).
  return list.filter((h, i) => list.findIndex((x) => x.headline === h.headline) === i)
}
