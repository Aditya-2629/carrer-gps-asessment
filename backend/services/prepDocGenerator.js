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
  applyPrepDefendGateToPrepDoc, checkPrepDefendGate,
} from './prepDefendGate27Dec.js'
import { cleanSectionText } from './sectionGarbleGuard28Dec.js'
import { toExactFault } from '../agents/resume/validation/exactFaultContract.js'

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
  // Decision #3: read canonical shippedResume directly when available.
  const shippedWall = fullRewrite?.skillsWall || fullRewrite?.categorizedSkills
  if (shippedWall && typeof shippedWall === 'object') {
    for (const list of Object.values(shippedWall)) {
      if (Array.isArray(list)) parts.push(...list.filter((x) => typeof x === 'string'))
    }
  }
  const shippedSummary = fullRewrite?.summary || fullRewrite?.shippedSummary || fullRewrite?.rewrittenSummary
  if (typeof shippedSummary === 'string') parts.push(shippedSummary)
  const sourceBullets = (Array.isArray(fullRewrite?.bullets) && fullRewrite.bullets.length)
    ? fullRewrite.bullets
    : (Array.isArray(bulletRewrites) ? bulletRewrites : [])
  for (const b of sourceBullets) {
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
    rewrittenSummary: fullRewrite?.shippedSummary || fullRewrite?.rewrittenSummary || '',
    targetRole,
  })
  return crypto.createHash('sha256').update(payload).digest('hex').slice(0, 24)
}

export function normalizePrepDocPayload(parsed = {}, context = {}) {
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
  // Lane D 28 Dec: seed is authoritative for item identity. The LLM
  // list used to REPLACE the seed, so an invented defend item
  // (skill/metric in no bullet) shipped and seed keywords vanished.
  // Now: seed items in seed order, LLM text overlaid only on a
  // matching item/metric; unmatched LLM items dropped.
  const seedList = Array.isArray(addedInRewriteSeed) ? addedInRewriteSeed : []
  const normItem = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim()
  const mergedAdded = seedList.length ? seedList.map((seed) => {
    const match = llmAdded.find((i) =>
      normItem(i?.item || i?.metric) === normItem(seed?.item || seed?.metric)
      || (seed?.metric && normItem(i?.metric || i?.item) === normItem(seed.metric)))
    return match ? { ...seed, ...match, item: seed.item || match.item,
      metric: seed.metric || match.metric, type: seed.type || match.type,
      kind: seed.kind || match.kind || null, bulletId: seed.bulletId || match.bulletId || null } : seed
  }) : llmAdded
  const addedInRewrite = mergedAdded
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

/**
 * Grounding repair (audit lane 28 Dec, 0 paid): the prompt forbids
 * invented quotes/numbers, but nothing checked. Deterministic repair
 * from supplied facts only — invented resumeQuote cleared, markdown
 * stripped, invented metric numbers dropped with their tip/bullet,
 * wrong-domain tag reset, empty claims/top5/prepPlan seeded from the
 * candidate's own bullets/defend items. Returns applied[] for meta.
 */
const normText = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9%$.]+/g, ' ').replace(/\s+/g, ' ').trim()
export function repairPrepDocGrounding(prepDoc = {}, { corpusText = '', seedBullets = [] } = {}) {
  const applied = []
  const doc = JSON.parse(JSON.stringify(prepDoc || {}))
  const corpus = normText(corpusText)
  const corpusNumbers = new Set([...String(corpusText).matchAll(/\d+(?:\.\d+)?/g)].map((m) => m[0]))
  const stripMd = (v) => {
    if (typeof v === 'string') {
      const out = v.replace(/```[a-z]*\n?/gi, '').replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/^#{1,3}\s+/gm, '').trim()
      if (out !== v) applied.push('stripped markdown from prep text')
      return out
    }
    if (Array.isArray(v)) return v.map(stripMd)
    if (v && typeof v === 'object') for (const k of Object.keys(v)) v[k] = stripMd(v[k])
    return v
  }
  stripMd(doc)
  // Invented metric number: %/$/x/k/m-suffixed or >=100 plain, absent
  // from corpus (structural small numbers like 20 seconds stay).
  const inventedMetric = (text) => {
    // Before/after pair ("12 min -> 6 min") or scale count ("200
    // clinician questions") absent from corpus = invented, even when
    // each number alone is small (the prompt's own banned examples).
    const pair = /\b(\d+(?:\.\d+)?)\s*(?:min|mins|minutes|hours?|seconds?|days?)?\s*(?:->|→|to)\s*(\d+(?:\.\d+)?)\b/i
      .exec(String(text || ''))
    if (pair && !corpusNumbers.has(pair[1]) && !corpusNumbers.has(pair[2])) return pair[0]
    const scale = /\b(\d+(?:\.\d+)?)\s+(?:\w+\s+)?(rows|records|users|questions|tickets|queries|datasets|clinicians|patients|customers)\b/i
      .exec(String(text || ''))
    if (scale && !corpusNumbers.has(scale[1])) return scale[0]
    for (const m of String(text || '').matchAll(/(\$?\d+(?:\.\d+)?)\s*(%|x\b|k\b|m\b)?/gi)) {
      const num = m[1].replace('$', '')
      const suffixed = Boolean(m[2]) || m[1].startsWith('$')
      if ((suffixed || Number(num) >= 100) && !corpusNumbers.has(num)
        && !(Number(num) >= 1900 && Number(num) <= 2100)) return m[0]
    }
    return null
  }
  for (const claim of doc.claims || []) {
    if (claim.resumeQuote) {
      const q = normText(claim.resumeQuote.replace(/…|\.\.\./g, ' '))
      const probe = q.split(' ').filter(Boolean).slice(0, 8).join(' ')
      if (probe && corpus && !corpus.includes(probe)) {
        claim.resumeQuote = ''
        applied.push(`cleared invented resumeQuote on claim "${claim.title}"`)
      }
    }
    if (claim.domainTag && corpus
      && /\b(healthcare|payer|clinical|finance|banking|sales|devops)\b/i.test(claim.domainTag)
      && !corpus.includes(normText(claim.domainTag).split(' ')[0])) {
      claim.domainTag = 'Core Experience'
      applied.push(`reset wrong-domain tag on claim "${claim.title}"`)
    }
    for (const q of claim.questions || []) {
      const before = (q.goodAnswerCovers || []).length
      q.goodAnswerCovers = (q.goodAnswerCovers || []).filter((pt) => !inventedMetric(pt))
      if (q.goodAnswerCovers.length !== before) applied.push('dropped goodAnswerCovers bullet with invented metric number')
    }
  }
  // Lane D 28 Dec: invented-metric scan covered only
  // goodAnswerCovers/quickTip/exec summary — claims title/question/
  // whyAsked/probe, top5 question, prepPlan, strongestSignals and
  // defend text shipped invented numbers verbatim (probe: applied
  // []). Every field now: drop the invented sentence, or replace
  // with an honest generic line when nothing clean remains.
  const cleanField = (text, fallback) => {
    if (typeof text !== 'string' || !text.trim()) return text
    let out = cleanSectionText(text).text
    // Invented tool-shape skill (CamelCase / ALL-CAPS) absent from
    // corpus: strip the token, keep the sentence.
    out = out.replace(/\b[A-Za-z][A-Za-z0-9+#.]*\b/g, (tok) => {
      const toolShape = /[a-z][A-Z]/.test(tok) || /^[A-Z]{3,}$/.test(tok)
      if (!toolShape || !corpus) return tok
      if (corpus.includes(normText(tok))) return tok
      applied.push(`stripped invented tool name "${tok}" from prep text`)
      return ''
    }).replace(/\s{2,}/g, ' ').replace(/\s+([,.;:!?])/g, '$1').trim()
    if (inventedMetric(out)) {
      out = out.split(/(?<=[.!?])\s+/).filter((x) => !inventedMetric(x)).join(' ').trim()
      applied.push('dropped sentence with invented metric number from prep text')
    }
    return out || fallback
  }
  if (doc.executiveBrief) {
    const before = (doc.executiveBrief.strongestSignals || []).length
    doc.executiveBrief.strongestSignals = (doc.executiveBrief.strongestSignals || [])
      .map((x) => cleanField(x, '')).filter(Boolean)
    if (doc.executiveBrief.strongestSignals.length !== before) {
      applied.push('dropped strongestSignal with invented metric number')
    }
  }
  for (const claim of doc.claims || []) {
    claim.title = cleanField(claim.title, 'Resume claim to defend')
    for (const g of claim.whereInterviewersProbe || []) {
      g.gapTitle = cleanField(g.gapTitle, 'Implementation detail')
      g.explanation = cleanField(g.explanation,
        'An interviewer will ask what part was yours, over what period, and where any number came from.')
    }
    for (const q of claim.questions || []) {
      q.question = cleanField(q.question,
        'Walk me through this work: what was yours, what tool did you use, and what changed?')
      q.whyAsked = cleanField(q.whyAsked, 'Checks the claim is real, owned work.')
    }
  }
  for (const t of doc.top5Questions || []) {
    t.claimTitle = cleanField(t.claimTitle, 'Core claim')
    t.question = cleanField(t.question,
      'Walk me through your strongest work: what was yours and what changed?')
    t.whyAsked = cleanField(t.whyAsked, 'Checks the claim is real, owned work.')
    if (t.quickTip && inventedMetric(t.quickTip)) {
      t.quickTip = 'Quote your actual scope, period and source; do not scale the number up.'
      applied.push('replaced quickTip carrying an invented metric number')
    } else if (t.quickTip) t.quickTip = cleanField(t.quickTip, t.quickTip)
  }
  for (const planItem of doc.prepPlan || []) {
    planItem.area = cleanField(planItem.area, 'Core competency')
    planItem.summary = cleanField(planItem.summary,
      'Rehearse the basis, your exact part, and the result source out loud once.')
  }
  for (const item of doc.addedInRewrite || []) {
    for (const k of ['basis', 'defence', 'defenseTip', 'swapInstruction', 'verifyInstruction', 'interviewQuestion']) {
      if (item[k]) item[k] = cleanField(item[k],
        'Confirm exact scope and figures against your project records before discussing.')
    }
  }
  if (doc.executiveBrief?.summary && inventedMetric(doc.executiveBrief.summary)) {
    doc.executiveBrief.summary = doc.executiveBrief.summary
      .split(/(?<=[.!?])\s+/).filter((s) => !inventedMetric(s)).join(' ')
    applied.push('dropped executive-brief sentence with invented metric number')
  }
  // Empty sections seeded from the candidate's own bullets — an
  // empty prep doc must never ship as if it were the real thing.
  const bullets = (Array.isArray(seedBullets) ? seedBullets : [])
    .map((b) => (typeof b === 'string' ? b : b?.rewritten || b?.rewrittenText || b?.original || ''))
    .filter((t) => typeof t === 'string' && t.trim().length >= 30)
  if (!(doc.claims || []).length && bullets.length) {
    doc.claims = bullets.slice(0, 6).map((text, i) => ({
      id: `claim_${i + 1}`, title: `Your own claim ${i + 1}`, domainTag: 'Core Experience',
      riskLevel: 'MEDIUM', resumeQuote: text.trim(),
      whereInterviewersProbe: [{ gapTitle: 'Scope and source', risk: 'MEDIUM',
        explanation: 'An interviewer will ask what part was yours, over what period, and where any number came from.' }],
      questions: [{ difficulty: 3,
        question: 'Walk me through this work: what was yours, what tool did you use, and what changed?',
        whyAsked: 'Checks the claim is real, owned work, not team work retold.',
        goodAnswerCovers: ['Context in one line', 'Your exact part', 'Result and how you know'] }],
    }))
    applied.push('seeded empty claims from candidate bullets (deterministic)')
    if (doc.executiveBrief?.riskCounts) {
      doc.executiveBrief.riskCounts = { high: 0, medium: doc.claims.length, low: 0 }
    }
  }
  if (!(doc.top5Questions || []).length && (doc.claims || []).length) {
    doc.top5Questions = doc.claims.slice(0, 5).map((c, i) => ({
      rank: i + 1, claimTitle: c.title,
      question: c.questions?.[0]?.question || 'Walk me through this work.',
      whyAsked: c.questions?.[0]?.whyAsked || 'Checks the claim is real, owned work.',
      quickTip: 'Lead with your exact part, then the result and its source.',
    }))
    applied.push('seeded empty top5Questions from claims (deterministic)')
  }
  if (!(doc.prepPlan || []).length && (doc.addedInRewrite || []).length) {
    doc.prepPlan = doc.addedInRewrite.slice(0, 6).map((i) => ({
      area: `Defend: ${i.item}`, priority: 'HIGH', estMinutes: 30,
      summary: 'Say the basis, defence, swap and verify lines out loud once.',
    }))
    applied.push('seeded empty prepPlan from defend items (deterministic)')
    if (doc.executiveBrief) {
      doc.executiveBrief.totalPrepHours = Math.round((doc.prepPlan.length * 30 / 60) * 2) / 2
    }
  }
  return { prepDoc: doc, applied: [...new Set(applied)] }
}

// DEFEND gate expected list: writer bullets + prepDocEntries +
// redistributed — one entry for every suggested metric/baseline.
function expectedDefendItemsOf(userDoc) {
  // Decision #3: prefer canonical shippedReport/shippedResume directly.
  const shipped = userDoc?.aiReport?.shippedReport || userDoc?.aiReport?.resume_agent?.shippedResume || null
  const fullRewrite = userDoc?.aiReport?.fullResumeRewrite || null
  const bullets = (Array.isArray(shipped?.bullets) && shipped.bullets.length > 0)
    ? shipped.bullets
    : (Array.isArray(fullRewrite?.bullets) && fullRewrite.bullets.length > 0
      ? fullRewrite.bullets
      : (Array.isArray(userDoc?.aiReport?.bulletRewrites) ? userDoc.aiReport.bulletRewrites : []))
  return collectExpectedDefendItems({
    bullets,
    prepDocEntries: fullRewrite?.prepDocEntries || userDoc?.aiReport?.prepDocEntries || [],
    redistributedMetrics: fullRewrite?.redistributedMetrics || [],
  })
}


// ---- Prep critic -> specific reprompt loop (Lane E, 28 Dec night) --
// Before: ONE LLM call, then deterministic grounding/DEFEND repair
// silently fixed whatever the model dropped/invented, and a gate
// remainder threw. A flag was treated as done. Now the code critic
// below measures the model's OWN output (raw addedInRewrite vs the
// expected DEFEND items, grounding faults, section shape) and each
// fault goes back as an exact repair brief (fault/location/expected)
// for a bounded reprompt; the rewrite is re-criticised before it can
// ship. Deterministic grounding/DEFEND repair runs ONLY after the
// loop fails to clear the faults, and the remainder is flagged in
// meta.criticLoop — never silent.
export const PREP_CRITIC_MAX_ROUNDS = 2
export function prepCriticFaults(parsed, {
  expectedDefendItems = [], normalized = null, groundingApplied = [],
} = {}) {
  const faults = []
  const raw = parsed && typeof parsed === 'object' ? parsed : {}
  const gate = checkPrepDefendGate({
    expected: expectedDefendItems,
    entries: Array.isArray(raw.addedInRewrite) ? raw.addedInRewrite : [],
  })
  for (const m of gate.missing) faults.push({
    fault: `addedInRewrite has no entry for suggested ${m.kind === 'suggested_baseline' ? 'baseline' : 'metric'} "${m.metric}"${m.bulletId ? ` (bullet ${m.bulletId})` : ''}`,
    location: 'addedInRewrite',
    expected: `Add exactly one addedInRewrite entry with item "${m.metric}" copied verbatim and basis, defenseTip, swapInstruction, verifyInstruction EACH naming "${m.metric}". Do not cut the metric.`,
  })
  for (const inc of gate.incomplete) faults.push({
    fault: `addedInRewrite entry "${inc.metric}"${inc.bulletId ? ` (bullet ${inc.bulletId})` : ''} has empty/other-number slot(s): ${inc.slots.join(', ')}`,
    location: `addedInRewrite["${inc.metric}"]`,
    expected: `Rewrite only the ${inc.slots.join(', ')} slot(s) of the "${inc.metric}" entry so each names "${inc.metric}" itself; keep the other slots and every other entry unchanged.`,
  })
  for (const g of groundingApplied) faults.push({
    fault: `grounding critic: ${g}`,
    location: 'prepDoc text',
    expected: 'Rewrite that exact field using only facts/numbers/quotes present in the supplied context; invent no number, tool, quote or domain. Keep every other field unchanged.',
  })
  const claims = Array.isArray(raw.claims) ? raw.claims : []
  if (claims.length < 6 || claims.length > 8) faults.push({
    fault: `claims has ${claims.length} entr${claims.length === 1 ? 'y' : 'ies'}, schema needs 6-8`,
    location: 'claims',
    expected: 'claims: 6-8 highest-risk claims from the supplied bullets only, each with verbatim resumeQuote, 1-2 whereInterviewersProbe, 2-3 questions with 3 goodAnswerCovers.',
  })
  const top5 = Array.isArray(raw.top5Questions) ? raw.top5Questions : []
  if (top5.length !== 5) faults.push({
    fault: `top5Questions has ${top5.length} entr${top5.length === 1 ? 'y' : 'ies'}, schema needs exactly 5`,
    location: 'top5Questions',
    expected: 'top5Questions: exactly 5 probing questions, each rank/claimTitle/question/whyAsked/quickTip, grounded only in supplied claims.',
  })
  const plan = Array.isArray(raw.prepPlan) ? raw.prepPlan : []
  if (plan.length < 6 || plan.length > 8) faults.push({
    fault: `prepPlan has ${plan.length} entr${plan.length === 1 ? 'y' : 'ies'}, schema needs 6-8`,
    location: 'prepPlan',
    expected: 'prepPlan: 6-8 grouped areas, each area/priority/estMinutes (30-120)/summary, from the supplied defend items and claims only.',
  })
  if (normalized && !(normalized.executiveBrief?.summary || '').trim()) faults.push({
    fault: 'executiveBrief.summary is empty',
    location: 'executiveBrief.summary',
    expected: 'One crisp 35-55 word paragraph: interview readiness, key strengths, primary defense risks — supplied facts only.',
  })
  return faults.map((f) => toExactFault({
    ...f,
    location: f.location || 'prepDoc',
    verbatimSpan: f.verbatimSpan || f.fault || '',
    ruleBroken: f.ruleBroken || 'prep_critic_fault',
    expectedFix: f.expected || '',
  }))
}

export function buildPrepRepairMessages({ systemPrompt, compactContext, previous, faults, round, maxRounds }) {
  return [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: JSON.stringify(compactContext) },
    { role: 'user', content: [
      `REPAIR BRIEF (prep critic round ${round} of ${maxRounds}): your previous prep doc was rejected by the code quality check for the exact fault(s) below. Fix ONLY these, at the exact location each names, exactly as its Expected fix says. Keep every other field, entry and sentence EXACTLY as in your previous output. Return the COMPLETE corrected JSON object only — raw JSON, no markdown, no explanation. Invent no number, tool, quote, URL or domain that is not in the supplied context.`,
      ...faults.map((f, i) => `${i + 1}. FAULT: ${f.fault} | LOCATION: ${f.location} | EXPECTED FIX: ${f.expected}`),
      `YOUR PREVIOUS OUTPUT (repair this exact object; do not start over): ${JSON.stringify(previous).slice(0, 12000)}`,
    ].join('\n') },
  ]
}

export async function generateInterviewPrepDoc(userDoc, { force = false, generateFn = null } = {}) {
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
    'Candidate'

  const targetRole =
    userDoc.answers?.targetRole ||
    userDoc.aiReport?.targetRole ||
    canonicalResume?.candidate?.targetRole ||
    'target role'

  const yoeBucket =
    userDoc.answers?.experience ||
    userDoc.answers?.yoe ||
    userDoc.aiReport?.verifiedYoe ||
    canonicalResume?.totalExperienceYears ? `${canonicalResume.totalExperienceYears} years` : 'Not specified'

  const funnelBottleneck =
    userDoc.aiReport?.funnelDiagnostic?.primaryBottleneck ||
    userDoc.aiReport?.diagnosticSummary?.primaryBottleneck ||
    userDoc.answers?.biggestChallenge ||
    'Not specified'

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
    summary: fullRewrite?.shippedSummary || fullRewrite?.rewrittenSummary || canonicalResume?.summary || '',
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
  // GPT-OSS retry fallback (visible in fallbackTrace; Gemini blocked). No second
  // manual call — that would re-bill a fallback the gateway already tried.
  // Timeout/empty/unparseable LLM output must not waste the prep
  // doc (admin 500 / prep silently missing from the unlock email):
  // deterministic seed doc, labelled degraded in meta + prepDoc,
  // DEFEND gate still enforced below. generateFn is a 0-paid test seam.
  let res = null
  let parsed = null
  let degradedReason = null
  try {
    const generate = typeof generateFn === 'function'
      ? generateFn : (req) => llmGateway.generate(req)
    res = await generate({
      purpose: 'interview_prep_doc',
      stage: 'interview_prep_doc',
      model: 'openai/gpt-oss-120b',
      fallbackModels: ['openai/gpt-oss-120b', 'openai/gpt-oss-120b'],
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
    const rawText = String(res?.text || res?.content || '').replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/i, '').trim()
    if (!rawText) degradedReason = 'empty_llm_output'
    else {
      try { parsed = JSON.parse(rawText) } catch {
        parsed = ResumeAgentValidator.cleanAndParse(rawText)
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        parsed = null
        degradedReason = 'unparseable_llm_output'
      }
    }
  } catch (err) {
    degradedReason = `llm_failed: ${String(err?.message || err).slice(0, 160)}`
  }
  if (!parsed) parsed = {}

  // Critic->specific-reprompt loop on the model's own output.
  // Transport/empty/unparseable already burned the gateway chain, so
  // no extra paid call there (deterministic seed, labelled degraded);
  // a parseable output with content faults earns bounded reprompts.
  const assessPrep = (candidate) => {
    const normRaw = normalizePrepDocPayload(candidate, {
      candidateName, targetRole, verifiedResources, addedInRewriteSeed,
    })
    const grounded = repairPrepDocGrounding(normRaw, {
      corpusText: JSON.stringify(compactContext),
      seedBullets: bulletRewrites,
    })
    return { normalizedRaw: normRaw, normalized: grounded.prepDoc,
      groundingApplied: grounded.applied,
      faults: prepCriticFaults(candidate, {
        expectedDefendItems, normalized: normRaw,
        groundingApplied: grounded.applied }) }
  }
  let assessed = assessPrep(parsed)
  const criticLoop = { rounds: [], initialFaults: assessed.faults,
    remainingFaults: assessed.faults, deterministicFallbackAfterLoop: false }
  if (!degradedReason && assessed.faults.length) {
    const generate = typeof generateFn === 'function'
      ? generateFn : (req) => llmGateway.generate(req)
    for (let round = 1; round <= PREP_CRITIC_MAX_ROUNDS; round++) {
      let candidate = null
      try {
        const repairRes = await generate({
          purpose: 'interview_prep_doc_repair',
          stage: 'interview_prep_doc_repair',
          model: 'openai/gpt-oss-120b',
          fallbackModels: ['openai/gpt-oss-120b'],
          preferredProvider: 'openrouter',
          excludeProvider: 'groq',
          responseFormat: 'json_object',
          temperature: 0.2,
          maxTokens: 7000,
          timeoutMs: 90000,
          messages: buildPrepRepairMessages({
            systemPrompt: systemPromptPrecise, compactContext,
            previous: parsed, faults: assessed.faults,
            round, maxRounds: PREP_CRITIC_MAX_ROUNDS }),
        })
        const repairRaw = String(repairRes?.text || repairRes?.content || '')
          .replace(/^```json\s*/i, '').replace(/^```\s*/i, '')
          .replace(/\s*```$/i, '').trim()
        try { candidate = JSON.parse(repairRaw) } catch {
          candidate = ResumeAgentValidator.cleanAndParse(repairRaw)
        }
        if (!candidate || typeof candidate !== 'object'
            || Array.isArray(candidate)) candidate = null
      } catch { candidate = null }
      if (!candidate) {
        criticLoop.rounds.push({ round,
          faultsBefore: assessed.faults.length, accepted: false,
          reason: 'repair_call_failed_or_unparseable' })
        break
      }
      const candAssessed = assessPrep(candidate)
      const sameFaults = JSON.stringify(candAssessed.faults.map((f) => f.fault))
        === JSON.stringify(assessed.faults.map((f) => f.fault))
      const accepted = candAssessed.faults.length < assessed.faults.length
        || (candAssessed.faults.length === assessed.faults.length && !sameFaults
          && round < PREP_CRITIC_MAX_ROUNDS)
      criticLoop.rounds.push({ round,
        faultsBefore: assessed.faults.length,
        faultsAfter: candAssessed.faults.length, accepted,
        reason: accepted ? 'revalidated_fewer_or_rotated_faults'
          : 'repair_not_better_revalidated' })
      if (!accepted) break
      parsed = candidate
      assessed = candAssessed
      if (!assessed.faults.length) break
    }
  }
  criticLoop.remainingFaults = assessed.faults
  criticLoop.deterministicFallbackAfterLoop = assessed.faults.length > 0
  const normalized = assessed.normalized
  const groundingApplied = assessed.groundingApplied
  if (degradedReason) {
    normalized.generationNote = 'Basic prep doc (deterministic fallback) — the detailed prep generation did not complete in this run, so this copy is built only from your own resume bullets and defend items. Admin can re-run for the full version.'
  }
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
  // Shipped doc revalidated on the exact entries that ship.
  const shippedValidation = checkPrepDefendGate({
    expected: expectedDefendItems, entries: prepDoc.addedInRewrite })
  const meta = {
    generatedAt: new Date(),
    resumeHash,
    criticLoop,
    shippedValidation,
    model: degradedReason ? 'deterministic_fallback'
      : (res?.actualModel || res?.model || 'openai/gpt-oss-120b'),
    degraded: Boolean(degradedReason),
    degradedReason,
    groundingApplied,
    needsAdminReview: Boolean(degradedReason || groundingApplied.length || criticLoop.remainingFaults.length),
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
  normalizePrepDocPayload,
  repairPrepDocGrounding,
  prepCriticFaults,
  buildPrepRepairMessages,
  PREP_CRITIC_MAX_ROUNDS,
  matchVerifiedTechResources,
  computePrepDocResumeHash,
  generateInterviewPrepDoc,
}
