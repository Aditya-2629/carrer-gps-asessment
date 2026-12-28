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
import { PRECISION } from '../ai/promptPrecision.js'
import { computeDateFacts, formatDateFactsBlock } from '../utils/todayDate.js'
import ResumeAgentValidator from '../agents/resume/resumeAgent.validator.js'
import {
  collectExpectedDefendItems, buildDefendEntry,
  applyPrepDefendGateToPrepDoc,
} from './prepDefendGate27Dec.js'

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
  {
    key: 'dbt',
    patterns: [/\bdbt\b/i],
    tool: 'dbt',
    title: 'dbt Developer Documentation',
    url: 'https://docs.getdbt.com/docs/introduction',
    description: 'SQL models, incremental materializations, schema tests, and lineage.',
  },
  {
    key: 'airflow',
    patterns: [/\b(?:apache\s+)?airflow\b/i],
    tool: 'Apache Airflow',
    title: 'Apache Airflow Documentation',
    url: 'https://airflow.apache.org/docs/',
    description: 'DAG authoring, operators, task dependencies, retries, and scheduling.',
  },
  {
    key: 'pyspark',
    patterns: [/\bpyspark\b/i, /\bapache\s+spark\b/i, /\bspark\b/i],
    tool: 'PySpark / Apache Spark',
    title: 'Apache Spark & PySpark Documentation',
    url: 'https://spark.apache.org/docs/latest/',
    description: 'Distributed DataFrames, partitioning, shuffle tuning, and Spark SQL.',
  },
  {
    key: 'redshift',
    patterns: [/\b(?:amazon\s+)?redshift\b/i],
    tool: 'Amazon Redshift',
    title: 'Amazon Redshift Documentation',
    url: 'https://docs.aws.amazon.com/redshift/',
    description: 'Columnar storage, distribution/sort keys, WLM, and query tuning.',
  },
  {
    key: 'athena',
    patterns: [/\b(?:amazon\s+)?athena\b/i],
    tool: 'Amazon Athena',
    title: 'Amazon Athena User Guide',
    url: 'https://docs.aws.amazon.com/athena/',
    description: 'Serverless S3 querying, partitioning, Parquet optimization, and Trino SQL.',
  },
  {
    key: 'bigquery',
    patterns: [/\bbigquery\b/i],
    tool: 'Google BigQuery',
    title: 'Google Cloud BigQuery Documentation',
    url: 'https://cloud.google.com/bigquery/docs',
    description: 'Partitioned/clustered tables, slot optimization, and Standard SQL.',
  },
  {
    key: 'databricks',
    patterns: [/\bdatabricks\b/i],
    tool: 'Databricks',
    title: 'Databricks Lakehouse Documentation',
    url: 'https://docs.databricks.com/',
    description: 'Delta Lake, Unity Catalog, notebooks, and Spark job optimization.',
  },
  {
    key: 'selenium',
    patterns: [/\bselenium\b/i],
    tool: 'Selenium',
    title: 'Selenium WebDriver Documentation',
    url: 'https://www.selenium.dev/documentation/',
    description: 'WebDriver locators, explicit waits, Page Object Model, and Grid.',
  },
  {
    key: 'postman',
    patterns: [/\bpostman\b/i],
    tool: 'Postman',
    title: 'Postman Learning Center',
    url: 'https://learning.postman.com/docs/getting-started/overview/',
    description: 'API collections, environment variables, pre-request scripts, and Newman CI.',
  },
  {
    key: 'nodejs',
    patterns: [/\bnode\.?js\b/i, /\bexpress(?:\.js)?\b/i],
    tool: 'Node.js',
    title: 'Node.js Official Documentation',
    url: 'https://nodejs.org/docs/latest/api/',
    description: 'Event loop, streams, async I/O, and REST service architecture.',
  },
  {
    key: 'azure',
    patterns: [/\bazure\b/i],
    tool: 'Microsoft Azure',
    title: 'Microsoft Azure Documentation',
    url: 'https://learn.microsoft.com/en-us/azure/',
    description: 'Azure Data Factory, Synapse, App Service, and cloud IAM.',
  },
  {
    key: 'gcp',
    patterns: [/\bgcp\b/i, /\bgoogle\s+cloud\b/i],
    tool: 'Google Cloud (GCP)',
    title: 'Google Cloud Documentation',
    url: 'https://cloud.google.com/docs',
    description: 'GCP compute, Cloud Storage, Pub/Sub, IAM, and data services.',
  },
]

function extractSkillsCorpus(canonicalResume = {}, fullRewrite = null, bulletRewrites = []) {
  const parts = []
  const rawSkills = Array.isArray(canonicalResume?.skills) ? canonicalResume.skills : []
  // Round55: {name:['Python']}/items garbage join se fake tech-doc
  // match — corpus mein sirf asal string jaayegi.
  for (const s of rawSkills) {
    if (typeof s === 'string') parts.push(s)
    else if (s && typeof s === 'object' && !Array.isArray(s)) {
      if (Array.isArray(s.items)) parts.push(...s.items.filter((x) => typeof x === 'string'))
      else if (typeof s.name === 'string') parts.push(s.name)
    }
  }
  const exps = canonicalResume?.experiences || canonicalResume?.experience || []
  for (const e of Array.isArray(exps) ? exps : []) {
    for (const b of Array.isArray(e?.bullets) ? e.bullets : []) {
      parts.push(typeof b === 'string' ? b : (b && typeof b === 'object' && typeof b.text === 'string' ? b.text : ''))
    }
  }
  if (fullRewrite?.categorizedSkills && typeof fullRewrite.categorizedSkills === 'object') {
    for (const list of Object.values(fullRewrite.categorizedSkills)) {
      if (Array.isArray(list)) parts.push(...list.filter((x) => typeof x === 'string'))
    }
  }
  if (typeof fullRewrite?.rewrittenSummary === 'string') parts.push(fullRewrite.rewrittenSummary)
  for (const b of Array.isArray(bulletRewrites) ? bulletRewrites : []) {
    if (!b || typeof b !== 'object' || Array.isArray(b)) continue
    if (typeof b.rewritten === 'string') parts.push(b.rewritten)
    if (typeof b.rewrittenText === 'string') parts.push(b.rewrittenText)
    if (Array.isArray(b.addedKeywords)) parts.push(...b.addedKeywords.filter((x) => typeof x === 'string'))
  }
  return parts.join(' \n ')
}

export function matchVerifiedTechResources(canonicalResume = {}, fullRewrite = null, bulletRewrites = []) {
  const corpus = extractSkillsCorpus(canonicalResume, fullRewrite, bulletRewrites)
  if (!corpus.trim()) return []
  const matched = []
  const seenUrls = new Set()
  const seenDomains = new Set()
  let matchedPostgres = false
  for (const entry of TECH_DOCS_MAP) {
    if (entry.key === 'sql' && matchedPostgres) continue
    if (entry.patterns.some((re) => re.test(corpus))) {
      let domainKey = entry.url
      try {
        const u = new URL(entry.url)
        domainKey = `${u.hostname.replace(/^www\./, '')}:${entry.key}`
        if (entry.key === 'sql' && seenDomains.has('postgresql.org:postgresql')) continue
      } catch {}
      if (seenUrls.has(entry.url) || seenDomains.has(domainKey)) continue
      if (entry.key === 'postgresql') matchedPostgres = true
      seenUrls.add(entry.url)
      seenDomains.add(domainKey)
      matched.push({
        tool: entry.tool,
        title: entry.title,
        url: entry.url,
        description: entry.description,
      })
    }
  }
  return matched.slice(0, 8)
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
    riskLevel: ['HIGH', 'MEDIUM', 'LOW'].includes(String(c?.riskLevel || '').toUpperCase())
      ? String(c.riskLevel).toUpperCase()
      : 'MEDIUM',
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
  const lowCount = claims.filter((c) => c.riskLevel === 'LOW').length

  const llmAdded = Array.isArray(parsed?.addedInRewrite) ? parsed.addedInRewrite : []
  // DEFEND gate (27 Dec 2026 IST): no 12 slice cap on metric/baseline entries
  // — the cap was dropping metrics from prep.
  // Whatever the LLM drops, gate repair adds back later;
  // here only the shape is cleaned, and the four slots stay.
  const addedInRewrite = (llmAdded.length > 0 ? llmAdded : addedInRewriteSeed)
    .map((item) => ({
      item: String(item?.item || item?.metric || '').trim(),
      metric: String(item?.metric || item?.item || '').trim(),
      type: String(item?.type || 'keyword').toLowerCase() === 'metric' ? 'metric' : 'keyword',
      kind: item?.kind || null,
      bulletId: item?.bulletId || null,
      verifyTag: '[VERIFY BEFORE INTERVIEW]',
      basis: String(item?.basis || item?.metricBasis || '').trim(),
      defence: String(item?.defence || item?.defenseTip || item?.metricDefend || '').trim(),
      defenseTip: String(
        item?.defenseTip || item?.defence || item?.metricDefend
        || 'Confirm exact scope and figures against your project records before discussing.'
      ).trim(),
      swapInstruction: String(item?.swapInstruction || '').trim(),
      verifyInstruction: String(item?.verifyInstruction || item?.metricVerify || '').trim(),
      interviewQuestion: String(item?.interviewQuestion || item?.metricInterviewQuestion || '').trim(),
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
      totalPrepHours: (() => {
        const totalPrepMinutes = prepPlan.reduce((acc, p) => acc + p.estMinutes, 0)
        return Math.round((totalPrepMinutes / 60) * 2) / 2 || 0.5
      })(),
      riskCounts: {
        high: highCount,
        medium: medCount,
        low: lowCount,
      },
    },
    addedInRewrite,
    top5Questions,
    claims,
    prepPlan,
    resources: verifiedResources,
  }
}

// DEFEND gate expected list: writer bullets + prepDocEntries +
// redistributed — one entry for every suggested metric/baseline.
function expectedDefendItemsOf(userDoc) {
  const fullRewrite = userDoc?.aiReport?.fullResumeRewrite || null
  const bullets = Array.isArray(fullRewrite?.bullets) && fullRewrite.bullets.length > 0
    ? fullRewrite.bullets
    : (Array.isArray(userDoc?.aiReport?.bulletRewrites) ? userDoc.aiReport.bulletRewrites : [])
  return collectExpectedDefendItems({
    bullets,
    prepDocEntries: fullRewrite?.prepDocEntries || userDoc?.aiReport?.prepDocEntries || [],
    redistributedMetrics: fullRewrite?.redistributedMetrics || [],
  })
}

export async function generateInterviewPrepDoc(userDoc, { force = false } = {}) {
  if (!userDoc) throw new Error('User document is required')

  const resumeHash = computePrepDocResumeHash(userDoc)
  if (!force && userDoc.interviewPrepDoc && userDoc.interviewPrepDocMeta?.resumeHash === resumeHash) {
    // An old cached doc can be from before the DEFEND gate:
    // deterministic repair without an LLM call, then the gate. On fail, the
    // cached doc will not ship (throw; the admin will see it).
    const { prepDoc, gateAfter } = applyPrepDefendGateToPrepDoc(
      userDoc.interviewPrepDoc, expectedDefendItemsOf(userDoc))
    if (!gateAfter.ship) {
      throw new Error(`Prep DEFEND gate failed on cached doc: coverage ${gateAfter.coveragePct}%`)
    }
    userDoc.interviewPrepDoc = prepDoc
    if (typeof userDoc.save === 'function') await userDoc.save()
    return {
      prepDoc,
      meta: { ...userDoc.interviewPrepDocMeta, defendGate: gateAfter },
      cached: true,
    }
  }

  const canonicalResume = userDoc.resumeJson || userDoc.aiReport?.resume_json || {}
  const fullRewrite = userDoc.aiReport?.fullResumeRewrite || null
  const bulletRewrites = Array.isArray(fullRewrite?.bullets) && fullRewrite.bullets.length > 0
    ? fullRewrite.bullets
    : (Array.isArray(userDoc.aiReport?.bulletRewrites) ? userDoc.aiReport.bulletRewrites : [])
  const expectedDefendItems = expectedDefendItemsOf(userDoc)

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

  // Seed: a keyword cap of 6 is fine, but no cap on metric/baseline
  // — the full DEFEND entry for every expected item in the seed.
  const addedInRewriteSeed = [
    ...expectedDefendItems.map((item) => buildDefendEntry(item)),
    ...addedKeywords.slice(0, 6).map((kw) => ({
      item: kw,
      type: 'keyword',
      defenseTip: `Anchor "${kw}" to a concrete deliverable or artifact you personally built or maintained.`,
    })),
  ]

  const verifiedResources = matchVerifiedTechResources(canonicalResume, fullRewrite, bulletRewrites)

  const compactContext = {
    dateFacts: formatDateFactsBlock(computeDateFacts(
      canonicalResume?.experiences || canonicalResume?.experience || [])),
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
    defendItems: expectedDefendItems.map((i) => ({
      kind: i.kind, bulletId: i.bulletId, metric: i.metric,
    })),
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
      "basis": "for metric/baseline items: why this size fits this bullet, naming the metric",
      "defenseTip": "how to explain/defend it honestly in an interview, naming the metric",
      "swapInstruction": "swap in your real number instruction, naming the metric",
      "verifyInstruction": "what to check before sending, naming the metric"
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
6. NEVER invent URLs or external links. Use clean ASCII punctuation.
7. ANTI-HALLUCINATION: NEVER invent specific unverified numbers, runtimes, dataset sizes, or model names inside "quickTip" or "goodAnswerCovers[]" (e.g., never invent "12-min -> 6-min", "200 clinician questions", or "BioClinicalBERT"). When exact numbers are missing from the resume, phrase them as reusable templates like "Quote your actual before/after runtime (X min -> Y min)".
8. DEFEND (code gate enforces): "addedInRewrite" MUST contain exactly one metric entry for EVERY item in defendItems, item copied verbatim, each with basis, defenseTip, swapInstruction and verifyInstruction all naming that metric. A suggested metric or baseline without all four never ships.`

  const systemPromptPrecise = systemPrompt + PRECISION.prep
  // GPT-OSS primary; the gateway chain adds the GPT-OSS retry and the
  // Gemini 3.5 Flash-Lite fallback (visible in fallbackTrace). No second
  // manual call — that would re-bill a fallback the gateway already tried.
  const res = await llmGateway.generate({
    purpose: 'interview_prep_doc',
    stage: 'interview_prep_doc',
    model: 'openai/gpt-oss-120b',
    fallbackModels: ['openai/gpt-oss-120b', 'google/gemini-3.5-flash-lite'],
    preferredProvider: 'openrouter',
    excludeProvider: 'groq',
    responseFormat: 'json_object',
    temperature: 0.25,
    maxTokens: 7000,
    timeoutMs: 90000,
    messages: [
      { role: 'system', content: systemPromptPrecise },
      { role: 'user', content: JSON.stringify(compactContext) },
    ],
  })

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

  const normalized = normalizePrepDocPayload(parsed, {
    candidateName,
    targetRole,
    verifiedResources,
    addedInRewriteSeed,
  })
  // DEFEND gate: if the LLM dropped a metric or left a slot empty,
  // deterministic repair (0-paid), then the gate again. Fail =
  // a metric without defence does not ship; throw, and the admin will see it.
  const { prepDoc, gateBefore, gateAfter } = applyPrepDefendGateToPrepDoc(
    normalized, expectedDefendItems)
  if (!gateAfter.ship) {
    throw new Error(
      `Prep DEFEND gate failed: coverage ${gateAfter.coveragePct}% `
      + `missing ${gateAfter.missing.length} incomplete ${gateAfter.incomplete.length}`)
  }
  const meta = {
    generatedAt: new Date(),
    resumeHash,
    model: res?.actualModel || res?.model || 'openai/gpt-oss-120b',
    defendGate: gateAfter,
    defendGateBeforeRepair: gateBefore,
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
