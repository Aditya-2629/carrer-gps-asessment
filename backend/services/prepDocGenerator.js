/**
 * Interview Defense & Prep Doc Generator Service
 *
 * Generates a structured, high-signal Interview Defense & Prep Brief JSON
 * from the candidate's canonicalResume + rewrittenResume + targetRole,
 * cached permanently on User.interviewPrepDoc keyed by resumeHash.
 *
 * Official documentation links are matched deterministically from TECH_DOCS_MAP
 * (zero LLM-invented URLs).
 */

import crypto from 'node:crypto'
import { llmGateway } from '../ai/gateway/llmGateway.js'
import ResumeAgentValidator from '../agents/resume/resumeAgent.validator.js'

export const TECH_DOCS_MAP = [
  {
    key: 'oracle sql',
    patterns: [/\boracle\b/i, /\bpl\/?sql\b/i],
    tool: 'Oracle SQL',
    title: 'Oracle Database SQL Language Reference',
    url: 'https://docs.oracle.com/en/database/oracle/oracle-database/',
    description: 'Official Oracle SQL syntax, analytic functions, CTEs, and query tuning docs.',
  },
  {
    key: 'postgresql',
    patterns: [/\bpostgres(?:ql)?\b/i],
    tool: 'PostgreSQL',
    title: 'PostgreSQL Official Documentation',
    url: 'https://www.postgresql.org/docs/current/',
    description: 'PostgreSQL SQL commands, indexing, window functions, and EXPLAIN plans.',
  },
  {
    key: 'mysql',
    patterns: [/\bmysql\b/i],
    tool: 'MySQL',
    title: 'MySQL 8.0 Reference Manual',
    url: 'https://dev.mysql.com/doc/refman/8.0/en/',
    description: 'MySQL query optimization, joins, stored routines, and InnoDB internals.',
  },
  {
    key: 'sql server',
    patterns: [/\bsql\s*server\b/i, /\bt-?sql\b/i],
    tool: 'SQL Server (T-SQL)',
    title: 'Microsoft SQL Server & T-SQL Docs',
    url: 'https://learn.microsoft.com/en-us/sql/t-sql/language-reference',
    description: 'Official T-SQL reference, windowing, and execution plan troubleshooting.',
  },
  {
    key: 'sql',
    patterns: [/\bsql\b/i],
    tool: 'SQL',
    title: 'ANSI SQL & Query Optimization Reference',
    url: 'https://www.postgresql.org/docs/current/sql.html',
    description: 'Core relational querying: joins, CTEs, window functions, and aggregations.',
  },
  {
    key: 'power bi',
    patterns: [/\bpower\s*bi\b/i, /\bdax\b/i, /\bpower\s*query\b/i],
    tool: 'Power BI / DAX',
    title: 'Microsoft Power BI & DAX Documentation',
    url: 'https://learn.microsoft.com/en-us/power-bi/',
    description: 'Official Power BI data modeling, DAX measures, and Power Query M reference.',
  },
  {
    key: 'tableau',
    patterns: [/\btableau\b/i],
    tool: 'Tableau',
    title: 'Tableau Help & Calculations Reference',
    url: 'https://help.tableau.com/current/pro/desktop/en-us/',
    description: 'LOD expressions, table calculations, dashboard actions, and data extracts.',
  },
  {
    key: 'python',
    patterns: [/\bpython\b/i, /\bpandas\b/i, /\bnumpy\b/i, /\bscikit-?learn\b/i],
    tool: 'Python & Data Stack',
    title: 'Python 3 Official Documentation',
    url: 'https://docs.python.org/3/',
    description: 'Python standard library, data structures, and scripting reference.',
  },
  {
    key: 'edi x12',
    patterns: [/\bedi\b/i, /\bx12\b/i, /\b837\b/, /\b835\b/, /\b270\/271\b/],
    tool: 'EDI X12 (837/835)',
    title: 'CMS HIPAA X12 EDI Standards',
    url: 'https://www.cms.gov/medicare/coding-billing/electronic-billing-edi',
    description: 'CMS electronic billing, 837 claims, 835 remittance, and HIPAA transaction guides.',
  },
  {
    key: 'hl7 fhir',
    patterns: [/\bhl7\b/i, /\bfhir\b/i],
    tool: 'HL7 / FHIR',
    title: 'HL7 FHIR R4 Official Specification',
    url: 'https://hl7.org/fhir/R4/',
    description: 'FHIR resources, clinical data exchange standards, and RESTful healthcare APIs.',
  },
  {
    key: 'hipaa',
    patterns: [/\bhipaa\b/i],
    tool: 'HIPAA Compliance',
    title: 'HHS HIPAA for Professionals',
    url: 'https://www.hhs.gov/hipaa/for-professionals/index.html',
    description: 'Official HHS Privacy, Security, and Breach Notification rules.',
  },
  {
    key: 'rest api',
    patterns: [/\brest\s*api\b/i, /\brestful\b/i, /\bopenapi\b/i, /\bswagger\b/i],
    tool: 'REST APIs',
    title: 'MDN HTTP & REST API Reference',
    url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP',
    description: 'HTTP methods, status codes, authentication, caching, and API semantics.',
  },
  {
    key: 'react',
    patterns: [/\breact\b/i, /\bnext\.?js\b/i],
    tool: 'React',
    title: 'React Official Documentation',
    url: 'https://react.dev/reference/react',
    description: 'Hooks, rendering lifecycle, state management, and concurrent features.',
  },
  {
    key: 'playwright',
    patterns: [/\bplaywright\b/i],
    tool: 'Playwright',
    title: 'Playwright Official Docs',
    url: 'https://playwright.dev/docs/intro',
    description: 'End-to-end browser testing, locators, fixtures, and trace debugging.',
  },
  {
    key: 'cypress',
    patterns: [/\bcypress\b/i],
    tool: 'Cypress',
    title: 'Cypress Official Documentation',
    url: 'https://docs.cypress.io/',
    description: 'Automated E2E and component testing patterns and network stubbing.',
  },
  {
    key: 'aws',
    patterns: [/\baws\b/i, /\bamazon\s+web\s+services\b/i, /\bs3\b/i, /\blambda\b/i, /\bec2\b/i],
    tool: 'AWS',
    title: 'AWS Official Documentation',
    url: 'https://docs.aws.amazon.com/',
    description: 'Core AWS compute, storage, IAM, and serverless architecture guides.',
  },
  {
    key: 'kubernetes',
    patterns: [/\bkubernetes\b/i, /\bk8s\b/i],
    tool: 'Kubernetes',
    title: 'Kubernetes Official Documentation',
    url: 'https://kubernetes.io/docs/home/',
    description: 'Pods, deployments, services, ingress, and cluster troubleshooting.',
  },
  {
    key: 'docker',
    patterns: [/\bdocker\b/i],
    tool: 'Docker',
    title: 'Docker Official Documentation',
    url: 'https://docs.docker.com/',
    description: 'Container images, multi-stage builds, networking, and Docker Compose.',
  },
  {
    key: 'servicenow',
    patterns: [/\bservicenow\b/i],
    tool: 'ServiceNow',
    title: 'ServiceNow Product Documentation',
    url: 'https://docs.servicenow.com/',
    description: 'ITSM incident/change workflows, CMDB, and SLA configuration.',
  },
  {
    key: 'jira',
    patterns: [/\bjira\b/i, /\bconfluence\b/i],
    tool: 'Jira & Confluence',
    title: 'Atlassian Jira & Confluence Docs',
    url: 'https://support.atlassian.com/jira-software-cloud/',
    description: 'Agile boards, JQL, sprint workflows, and requirements documentation.',
  },
  {
    key: 'snowflake',
    patterns: [/\bsnowflake\b/i],
    tool: 'Snowflake',
    title: 'Snowflake Official Documentation',
    url: 'https://docs.snowflake.com/',
    description: 'Cloud data warehousing, virtual warehouses, SQL, and Snowpipe.',
  },
  {
    key: 'git',
    patterns: [/\bgit\b/i, /\bgithub\b/i],
    tool: 'Git',
    title: 'Git Reference Manual',
    url: 'https://git-scm.com/docs',
    description: 'Branching, rebasing, merging, and version control workflows.',
  },
  {
    key: 'excel',
    patterns: [/\bexcel\b/i, /\bpivot\s*tables?\b/i, /\bvba\b/i],
    tool: 'Microsoft Excel',
    title: 'Microsoft Excel Functions & Formulas',
    url: 'https://support.microsoft.com/en-us/excel',
    description: 'XLOOKUP, PivotTables, Power Query, and analytical formulas.',
  },
]

function extractSkillsCorpus(canonicalResume = {}, fullRewrite = null, bulletRewrites = []) {
  const parts = []
  const rawSkills = Array.isArray(canonicalResume?.skills) ? canonicalResume.skills : []
  for (const s of rawSkills) {
    if (typeof s === 'string') parts.push(s)
    else if (Array.isArray(s?.items)) parts.push(...s.items)
    else if (s?.name) parts.push(s.name)
  }
  if (fullRewrite?.categorizedSkills && typeof fullRewrite.categorizedSkills === 'object') {
    for (const list of Object.values(fullRewrite.categorizedSkills)) {
      if (Array.isArray(list)) parts.push(...list)
    }
  }
  if (fullRewrite?.rewrittenSummary) parts.push(fullRewrite.rewrittenSummary)
  for (const b of Array.isArray(bulletRewrites) ? bulletRewrites : []) {
    if (b?.rewritten) parts.push(b.rewritten)
    if (b?.rewrittenText) parts.push(b.rewrittenText)
    if (Array.isArray(b?.addedKeywords)) parts.push(...b.addedKeywords)
  }
  return parts.join(' \n ')
}

export function matchVerifiedTechResources(canonicalResume = {}, fullRewrite = null, bulletRewrites = []) {
  const corpus = extractSkillsCorpus(canonicalResume, fullRewrite, bulletRewrites)
  if (!corpus.trim()) return []
  const matched = []
  const seenUrls = new Set()
  for (const entry of TECH_DOCS_MAP) {
    if (entry.patterns.some((re) => re.test(corpus))) {
      if (seenUrls.has(entry.url)) continue
      seenUrls.add(entry.url)
      matched.push({
        tool: entry.tool,
        title: entry.title,
        url: entry.url,
        description: entry.description,
      })
    }
  }
  return matched.slice(0, 10)
}

export function computePrepDocResumeHash(userDoc = {}) {
  const canonicalResume = userDoc?.resumeJson || userDoc?.aiReport?.resume_json || {}
  const fullRewrite = userDoc?.aiReport?.fullResumeRewrite || null
  const targetRole =
    userDoc?.answers?.targetRole ||
    userDoc?.aiReport?.targetRole ||
    canonicalResume?.candidate?.targetRole ||
    ''
  const payload = JSON.stringify({
    summary: canonicalResume?.summary || '',
    experiences: canonicalResume?.experiences || canonicalResume?.experience || [],
    projects: canonicalResume?.projects || [],
    skills: canonicalResume?.skills || [],
    fullRewriteBullets: fullRewrite?.bullets || userDoc?.aiReport?.bulletRewrites || [],
    rewrittenSummary: fullRewrite?.rewrittenSummary || '',
    targetRole,
  })
  return crypto.createHash('sha256').update(payload).digest('hex').slice(0, 24)
}

function normalizePrepDocPayload(parsed = {}, context = {}) {
  const { candidateName, targetRole, verifiedResources, addedInRewriteSeed } = context
  const rawExec = parsed?.executiveBrief || {}
  const rawClaims = Array.isArray(parsed?.claims) ? parsed.claims : []
  const claims = rawClaims.slice(0, 8).map((c, idx) => ({
    id: `claim_${idx + 1}`,
    title: String(c?.title || `Resume Claim ${idx + 1}`).trim(),
    domainTag: String(c?.domainTag || 'Core Experience').trim(),
    riskLevel: String(c?.riskLevel || 'MEDIUM').toUpperCase() === 'HIGH' ? 'HIGH' : 'MEDIUM',
    resumeQuote: String(c?.resumeQuote || '').trim(),
    whereInterviewersProbe: (Array.isArray(c?.whereInterviewersProbe) ? c.whereInterviewersProbe : [])
      .slice(0, 2)
      .map((g) => ({
        gapTitle: String(g?.gapTitle || 'Implementation Detail').trim(),
        risk: String(g?.risk || 'MEDIUM').toUpperCase() === 'HIGH' ? 'HIGH' : 'MEDIUM',
        explanation: String(g?.explanation || '').trim(),
      }))
      .filter((g) => g.explanation),
    questions: (Array.isArray(c?.questions) ? c.questions : [])
      .slice(0, 3)
      .map((q) => ({
        difficulty: Math.min(5, Math.max(1, Number(q?.difficulty) || 3)),
        question: String(q?.question || '').trim(),
        whyAsked: String(q?.whyAsked || '').trim(),
        goodAnswerCovers: (Array.isArray(q?.goodAnswerCovers) ? q.goodAnswerCovers : [])
          .slice(0, 3)
          .map((pt) => String(pt || '').trim())
          .filter(Boolean),
      }))
      .filter((q) => q.question),
  })).filter((c) => c.title && c.questions.length > 0)

  const highCount = claims.filter((c) => c.riskLevel === 'HIGH').length
  const medCount = claims.filter((c) => c.riskLevel === 'MEDIUM').length
  const rawCounts = rawExec?.riskCounts || {}

  const llmAdded = Array.isArray(parsed?.addedInRewrite) ? parsed.addedInRewrite : []
  const addedInRewrite = (llmAdded.length > 0 ? llmAdded : addedInRewriteSeed)
    .slice(0, 12)
    .map((item) => ({
      item: String(item?.item || '').trim(),
      type: String(item?.type || 'keyword').toLowerCase() === 'metric' ? 'metric' : 'keyword',
      verifyTag: '[VERIFY BEFORE INTERVIEW]',
      defenseTip: String(
        item?.defenseTip || 'Confirm exact scope and figures against your project records before discussing.'
      ).trim(),
    }))
    .filter((i) => i.item)

  const top5Questions = (Array.isArray(parsed?.top5Questions) ? parsed.top5Questions : [])
    .slice(0, 5)
    .map((q, idx) => ({
      rank: Number(q?.rank) || idx + 1,
      claimTitle: String(q?.claimTitle || claims[idx]?.title || 'Core Claim').trim(),
      question: String(q?.question || '').trim(),
      whyAsked: String(q?.whyAsked || '').trim(),
      quickTip: String(q?.quickTip || '').trim(),
    }))
    .filter((q) => q.question)

  const prepPlan = (Array.isArray(parsed?.prepPlan) ? parsed.prepPlan : [])
    .slice(0, 8)
    .map((p) => ({
      area: String(p?.area || 'Core Competency').trim(),
      priority: ['HIGH', 'MEDIUM', 'LOW'].includes(String(p?.priority || '').toUpperCase())
        ? String(p.priority).toUpperCase()
        : 'MEDIUM',
      estMinutes: Math.max(15, Math.min(240, Number(p?.estMinutes) || 45)),
      summary: String(p?.summary || '').trim(),
    }))
    .filter((p) => p.area)

  return {
    candidateName,
    targetRole,
    generatedAt: new Date().toISOString(),
    executiveBrief: {
      summary: String(
        rawExec?.summary ||
          `Targeted interview defense brief for ${candidateName} (${targetRole}), focusing on highest-risk resume claims, newly calibrated metrics, and technical depth.`
      ).trim(),
      strongestSignals: (Array.isArray(rawExec?.strongestSignals) ? rawExec.strongestSignals : [])
        .slice(0, 3)
        .map((s) => String(s || '').trim())
        .filter(Boolean),
      totalPrepHours: Number(rawExec?.totalPrepHours) > 0
        ? Number(rawExec.totalPrepHours)
        : Math.max(2, Math.round((prepPlan.reduce((acc, p) => acc + p.estMinutes, 0) / 60) * 10) / 10 || 4),
      riskCounts: {
        high: Number.isFinite(Number(rawCounts.high)) ? Number(rawCounts.high) : highCount,
        medium: Number.isFinite(Number(rawCounts.medium)) ? Number(rawCounts.medium) : medCount,
        low: Number.isFinite(Number(rawCounts.low)) ? Number(rawCounts.low) : Math.max(1, addedInRewrite.length),
      },
    },
    addedInRewrite,
    top5Questions,
    claims,
    prepPlan,
    resources: verifiedResources,
  }
}

export async function generateInterviewPrepDoc(userDoc, { force = false } = {}) {
  if (!userDoc) throw new Error('User document is required')

  const resumeHash = computePrepDocResumeHash(userDoc)
  if (!force && userDoc.interviewPrepDoc && userDoc.interviewPrepDocMeta?.resumeHash === resumeHash) {
    return {
      prepDoc: userDoc.interviewPrepDoc,
      meta: userDoc.interviewPrepDocMeta,
      cached: true,
    }
  }

  const canonicalResume = userDoc.resumeJson || userDoc.aiReport?.resume_json || {}
  const fullRewrite = userDoc.aiReport?.fullResumeRewrite || null
  const bulletRewrites = Array.isArray(fullRewrite?.bullets) && fullRewrite.bullets.length > 0
    ? fullRewrite.bullets
    : (Array.isArray(userDoc.aiReport?.bulletRewrites) ? userDoc.aiReport.bulletRewrites : [])

  const candidateName =
    canonicalResume?.candidate?.name ||
    canonicalResume?.candidate_name ||
    userDoc.answers?.name ||
    (userDoc.email ? userDoc.email.split('@')[0] : 'Candidate')

  const targetRole =
    userDoc.answers?.targetRole ||
    userDoc.aiReport?.targetRole ||
    canonicalResume?.candidate?.targetRole ||
    'Professional'

  const yoeBucket =
    userDoc.answers?.experience ||
    userDoc.answers?.yoe ||
    userDoc.aiReport?.verifiedYoe ||
    `${canonicalResume?.totalExperienceYears || 'Mid-level'} years`

  const funnelBottleneck =
    userDoc.aiReport?.funnelDiagnostic?.primaryBottleneck ||
    userDoc.aiReport?.diagnosticSummary?.primaryBottleneck ||
    userDoc.answers?.biggestChallenge ||
    'Technical & Behavioral Interview Conversion'

  const addedKeywords = [...new Set(bulletRewrites.flatMap((b) => (Array.isArray(b?.addedKeywords) ? b.addedKeywords : [])))]
  const addedMetrics = bulletRewrites
    .filter((b) => Array.isArray(b?.addedMetrics) && b.addedMetrics.length > 0)
    .map((b) => ({
      metrics: b.addedMetrics,
      bullet: b.rewritten || b.rewrittenText || '',
    }))

  const addedInRewriteSeed = [
    ...addedKeywords.slice(0, 6).map((kw) => ({
      item: kw,
      type: 'keyword',
      defenseTip: `Anchor "${kw}" to a concrete deliverable or artifact you personally built or maintained.`,
    })),
    ...addedMetrics.slice(0, 6).map((m) => ({
      item: m.metrics.join(', '),
      type: 'metric',
      defenseTip: `Verify exact baseline and measurement window for (${m.metrics.join(', ')}) before interviews.`,
    })),
  ]

  const verifiedResources = matchVerifiedTechResources(canonicalResume, fullRewrite, bulletRewrites)

  const compactContext = {
    candidateName,
    targetRole,
    yoeBucket,
    funnelBottleneck,
    summary: fullRewrite?.rewrittenSummary || canonicalResume?.summary || '',
    experiences: (canonicalResume?.experiences || canonicalResume?.experience || []).slice(0, 5).map((e) => ({
      role: e.role || e.title || '',
      company: e.company || '',
      dates: e.dates || '',
      bullets: (Array.isArray(e.bullets) ? e.bullets : []).slice(0, 6).map((b) => (typeof b === 'string' ? b : b?.text || '')),
    })),
    projects: (canonicalResume?.projects || []).slice(0, 4).map((p) => ({
      title: p.title || p.name || '',
      bullets: (Array.isArray(p.bullets) ? p.bullets : []).slice(0, 4).map((b) => (typeof b === 'string' ? b : b?.text || '')),
    })),
    skills: canonicalResume?.skills || [],
    rewrittenBullets: bulletRewrites.slice(0, 20).map((b) => ({
      bulletId: b.bulletId || '',
      company: b.company || '',
      original: b.original || '',
      rewritten: b.rewritten || b.rewrittenText || '',
      addedKeywords: b.addedKeywords || [],
      addedMetrics: b.addedMetrics || [],
    })),
    addedKeywords,
    addedMetrics,
  }

  const systemPrompt = `You are a Principal Technical Interviewer and Career Defense Strategist preparing a candidate for tough live interviews.
Analyze the candidate's original resume, rewritten resume bullets, newly added keywords/metrics, target role, and funnel bottleneck.

RETURN ONLY VALID JSON matching this exact schema:
{
  "executiveBrief": {
    "summary": "1 crisp paragraph (35-55 words) summarizing interview readiness, key strengths, and primary defense risks.",
    "strongestSignals": ["string", "string", "string"],
    "totalPrepHours": number,
    "riskCounts": { "high": number, "medium": number, "low": number }
  },
  "addedInRewrite": [
    {
      "item": "exact keyword or metric added in rewrite",
      "type": "keyword" | "metric",
      "defenseTip": "1-line practical tip on how to explain/defend it honestly in an interview"
    }
  ],
  "top5Questions": [
    {
      "rank": 1,
      "claimTitle": "short claim title",
      "question": "sharp probing question an interviewer will ask",
      "whyAsked": "1 short sentence explaining what skepticism drives this question",
      "quickTip": "1 crisp sentence on what to hit in the first 20 seconds"
    }
  ],
  "claims": [
    {
      "title": "short descriptive claim title",
      "domainTag": "e.g. Data & SQL | Healthcare Payer | System Design | Analytics",
      "riskLevel": "HIGH" | "MEDIUM",
      "resumeQuote": "verbatim quote copied directly from the candidate's rewritten or original resume",
      "whereInterviewersProbe": [
        {
          "gapTitle": "short gap label",
          "risk": "HIGH" | "MEDIUM",
          "explanation": "1-2 sentences explaining the ambiguity, missing baseline, or scale question"
        }
      ],
      "questions": [
        {
          "difficulty": 1-5,
          "question": "specific technical or behavioral probing question",
          "whyAsked": "1 sentence on what signal the interviewer is testing",
          "goodAnswerCovers": ["bullet 1", "bullet 2", "bullet 3"]
        }
      ]
    }
  ],
  "prepPlan": [
    {
      "area": "knowledge or defense area",
      "priority": "HIGH" | "MEDIUM" | "LOW",
      "estMinutes": 30-120,
      "summary": "1 concise sentence on what to review or drill"
    }
  ]
}

STRICT RULES:
1. "claims" MUST contain 6 to 8 highest-risk claims (hard cap 8). Each claim gets 1-2 "whereInterviewersProbe" items and 2-3 "questions" (each with 3 crisp "goodAnswerCovers" bullets).
2. If the candidate is a fresher or has <3 quantified metrics, extract high-value defense claims from Projects, Internships, and Core Tech Stack instead.
3. "resumeQuote" MUST be an exact verbatim quote from the provided resume/rewrittenBullets.
4. "top5Questions" MUST contain exactly 5 highest-risk probing questions.
5. "prepPlan" MUST contain 6 to 8 grouped knowledge areas.
6. NEVER invent URLs or external links. Use clean ASCII punctuation.`

  let res
  try {
    res = await llmGateway.generate({
      purpose: 'interview_prep_doc',
      model: 'openai/gpt-oss-120b',
      preferredProvider: 'openrouter',
      excludeProvider: 'groq',
      responseFormat: 'json_object',
      temperature: 0.25,
      maxTokens: 7000,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: JSON.stringify(compactContext) },
      ],
    })
  } catch (primaryErr) {
    res = await llmGateway.generate({
      purpose: 'interview_prep_doc',
      model: 'google/gemini-2.5-flash',
      preferredProvider: 'openrouter',
      excludeProvider: 'groq',
      responseFormat: 'json_object',
      temperature: 0.25,
      maxTokens: 7000,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: JSON.stringify(compactContext) },
      ],
    })
  }

  const rawText = String(res?.text || '').replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/i, '').trim()
  let parsed = null
  try {
    parsed = JSON.parse(rawText)
  } catch {
    parsed = ResumeAgentValidator.cleanAndParse(rawText)
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Failed to parse Interview Prep Doc JSON from LLM')
  }

  const prepDoc = normalizePrepDocPayload(parsed, {
    candidateName,
    targetRole,
    verifiedResources,
    addedInRewriteSeed,
  })
  const meta = {
    generatedAt: new Date(),
    resumeHash,
    model: res?.model || 'openai/gpt-oss-120b',
  }

  userDoc.interviewPrepDoc = prepDoc
  userDoc.interviewPrepDocMeta = meta
  if (typeof userDoc.save === 'function') {
    await userDoc.save()
  }

  return { prepDoc, meta, cached: false }
}

export default {
  TECH_DOCS_MAP,
  matchVerifiedTechResources,
  computePrepDocResumeHash,
  generateInterviewPrepDoc,
}
