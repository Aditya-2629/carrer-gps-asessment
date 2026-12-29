/**
 * Anchor sense check — the ONE definition of "does this skill make
 * sense in this bullet or not" (22 Dec 2026, default-allow policy).
 *
 * Extracted verbatim from weavePlanner.js into a leaf module so the
 * weave planner, metricLadder's DOCX-gate mirror, proofReport and
 * services/confirmationRecord.js all share the exact same sense check
 * without import cycles (weavePlanner -> bulletParser -> metricLadder;
 * confirmationRecord must not pull the whole planner). weavePlanner
 * re-exports anchorScore for existing callers.
 *
 * Sense = anchorScore(skill, ORIGINAL bullet text).score >= 2 and not
 * blocked:
 *   3  skill already named in the bullet (non-use/negated excluded)
 *   +1 per distinct content token of the skill named in the bullet
 *      (one shared word alone never anchors: "power" in Power BI
 *      is not Power Apps evidence — 28 Dec 2026 Lane A)
 *   +2 strong anchor-group evidence, +1 weak group adjacency
 *      (scoreAnchorEvidence in rewriteGuards.js, shared with the
 *      brief anchorScore so the two can never diverge again)
 *   0/blocked  licence/invoice/migration-away/negated mention, or a
 *      competing cloud (AWS bullet is not Azure evidence)
 * Below 2 = senseless weave: blocked from DOCX, disclosed, prep-doc.
 *
 * Strict tool anchor (23 Dec 2026, Aditya decision): family groups
 * anchor GENERIC labels only. A named-tool skill (Tableau, dbt,
 * Snowflake, Selenium, AWS, Kubernetes, ...) anchors only when the
 * bullet names that tool or a mechanism specific to it (LookML,
 * PySpark, DAX, kubectl, ...); adjacent-tool/family work (Excel ->
 * Tableau, Airflow -> dbt, SQL -> Snowflake, UAT -> Selenium,
 * Docker/CI-CD -> Kubernetes/AWS) is blocked as invented usage.
 * The ONE shared definition is strictToolAnchor in
 * validation/rewriteGuards.js, imported here so this gate and the
 * brief's internal anchorScore can never disagree.
 */

import { wordBoundaryIncludes, foldUnicode, isNonUseForSkill, competingToolInBullet, strictToolAnchor, scoreAnchorEvidence } from '../validation/rewriteGuards.js'

export const ANCHOR_SENSE_THRESHOLD = 2

// Anchor groups: skill makes sense where the bullet's own work touches the
// same group. Deliberately NOT merged with rewriteGuards' internal
// anchorScore groups: e.g. HIPAA is absent from the governance group here,
// so a generic audit/compliance bullet does not anchor HIPAA.
const ANCHOR_GROUPS = [
  ['dashboard', 'report', 'reporting', 'visualization', 'visualisation', 'business intelligence', 'bi', 'tableau', 'power bi', 'looker', 'kpi', 'chart', 'excel', 'dax'],
  // 'schema' deliberately absent (28 Dec 2026): it made "Schema
  // design" anchor on any query bullet; schema labels anchor via
  // the data-modeling group (mongoose/indexing/ERD/...), not queries.
  ['sql', 'database', 'query', 'queries', 'postgres', 'mysql', 'oracle', 'snowflake', 'bigquery', 'data model'],
  // NoSQL is its own paradigm (28 Dec 2026 Lane B audit): MongoDB /
  // document-store work anchors the generic NoSQL label, and
  // competingToolInBullet (rewriteGuards) stops that same bullet
  // anchoring SQL (and a SQL/PostgreSQL bullet anchoring NoSQL).
  // Mirror of rewriteGuards ANCHOR_GROUPS.
  ['nosql', 'mongodb', 'cassandra', 'dynamodb', 'couchdb', 'document database', 'document databases'],
  // Synced with rewriteGuards (Lane B six-verify 28 Dec): the guard
  // group already carried etl/elt + extract/transform/data
  // integration, this planner copy did not — ETL/ELT and Data
  // Transformation read prep_doc_only on extract-transform-validate
  // bullets while the guard would have allowed the weave.
  ['etl', 'elt', 'etl/elt', 'data pipeline', 'data pipelines', 'data warehousing', 'ingest', 'ingestion', 'airflow', 'dbt', 'spark', 'ssis', 'aws glue', 'data integration', 'extract', 'transform', 'data extraction', 'data transformation'],
  ['automation', 'automate', 'workflow', 'script', 'scripting', 'manual', 'power automate'],
  ['test', 'testing', 'qa', 'uat', 'defect', 'regression', 'validation', 'selenium', 'cypress'],
  // Bare 'security' removed (28 Dec 2026 Lane A): 'audit-ready
  // reporting' anchored a data-security weave. Mirror of
  // rewriteGuards ('security controls').
  ['governance', 'data quality', 'audit', 'compliance', 'data lineage', 'security controls'],
  ['aws', 'azure', 'gcp', 'cloud', 'docker', 'kubernetes', 'devops', 'ci/cd', 'deployment'],
  ['python', 'pandas', 'numpy', 'notebook'],
  // Bare 'classification'/'predictive' removed (28 Dec 2026 Lane A):
  // correcting incorrect risk classifications is not ML work. Mirror
  // of rewriteGuards: only model-shaped evidence anchors the label.
  ['machine learning', 'ml model', 'predictive modeling', 'scikit-learn', 'model training', 'classification model', 'regression model'],
  ['stakeholder', 'requirement', 'requirements', 'brd', 'frd', 'srs', 'user story', 'user stories', 'acceptance criteria', 'business'],
  ['api', 'rest', 'json', 'integration', 'microservice', 'backend', 'frontend', 'react', 'node'],
  ['agile', 'scrum', 'kanban', 'sprint', 'backlog', 'jira', 'servicenow', 'ticket'],
  ['forecast', 'forecasting', 'budget', 'budgeting', 'finance', 'revenue', 'cost', 'variance', 'demand planning', 'inventory', 'replenishment', 'pipeline', 'territory'],
  ['patient', 'clinical', 'healthcare', 'claims', 'payer', 'ehr', 'emr', 'medicaid', 'medicare', 'hipaa'],
  ['inventory', 'warehouse', 'procurement', 'logistics', 'supply chain', 'sku', 'shipment', 'wms', 'tms'],
  // Label families (22 Dec 2026, confirmed-keyword wiring): the work is
  // in the bullet, only the JD's label word is missing — regression /
  // ARIMA / t-test work IS statistics, a star-schema model IS data
  // modeling, a RAG/LLM project IS generative AI, automation that cuts
  // manual effort IS process improvement, leading a migration / team
  // IS leadership, stakeholder work IS communication/collaboration.
  // Without these groups the gate blocked honest labels even after
  // candidate/admin confirmation, so JD match could never rise.
  // Terms stay narrow: "regression testing" alone is QA, not
  // statistics (only regression analysis/model counts); a generic
  // "model" is not data modeling (schema/dimensional wording counts).
  ['statistics', 'statistical', 'statistical analysis', 'regression analysis', 'regression model', 'regression models', 'arima', 'a/b test', 'a/b testing', 't-test', 'hypothesis test', 'hypothesis testing', 'significance testing', 'correlation analysis', 'statsmodels', 'funnel', 'variance'],
  ['data modeling', 'data modelling', 'data model', 'data models', 'star schema', 'dimensional model', 'dimensional modeling', 'schema design', 'database schema', 'entity relationship', 'erd', 'normalization', 'mongoose', 'indexing', 'aggregation pipeline', 'aggregation pipelines'],
  ['generative ai', 'genai', 'gen ai', 'rag', 'llm', 'llm api', 'llm apis', 'langchain', 'langgraph', 'faiss', 'embeddings', 'prompt engineering', 'vector search', 'chromadb'],
  ['process improvement', 'process improvements', 'streamlined', 'streamlining', 'streamline', 'automated reporting', 'automate reporting', 'automating reporting', 'automated recurring', 'automate weekly', 'automated weekly', 'automated manual', 'workflow automation', 'improved workflow', 'redesigned workflow', 'manual effort', 'manual reporting', 'manual work', 'reduced manual', 'cutting manual', 'cut manual', 'process efficiency', 'cycle time', 'turnaround time', 'freeing up'],
  ['leadership', 'led', 'leading', 'supervised', 'supervising', 'team lead', 'managed a team', 'managing a team', 'direct reports'],
  // Mentoring is a separate group: leading a migration is not proof of mentoring.
  ['mentoring', 'mentored', 'coached', 'coaching'],
  ['communication', 'collaboration', 'stakeholder', 'stakeholders', 'partnered', 'partnering', 'cross-functional', 'collaborated', 'coordinated with', 'clients', 'business users', 'presented to', 'communicated with'],
  ['root cause analysis', 'root cause', 'root causes'],
  // Generic JD labels whose work is already in the bullet (24 Dec
  // 2026 JD-weave fallback): named tools stay strict-blocked above;
  // these are label families only, woven suggested-unverified with
  // prep disclosure, never as proven usage. Credential labels
  // (SHRM) and weak-adjacency labels (Employee Relations) are deliberately
  // absent — that is the prep-doc lane, not a bullet claim.
  ['hedis', 'quality measures', 'payer', 'utilization', 'medicare', 'medicaid'],
  ['icd-10', 'icd', 'claims coding', 'clinical coding', 'diagnosis codes', 'denial', 'denials'],
  ['a/b testing', 'a/b test', 'experimentation', 'experiment', 'funnel', 'conversion'],
  ['system design', 'architecture', 'apis', 'api', 'microservices', 'scalability'],
  ['uat', 'user acceptance testing', 'acceptance criteria', 'requirements', 'process mapping'],
  ['crm', 'pipeline', 'territory', 'pipedrive', 'leads', 'opportunities'],
  ['hris', 'ats', 'applicant tracking', 'onboarding', 'hiring', 'headcount'],
  ['benefits administration', 'benefits', 'open enrollment', 'onboarding'],
  ['financial modeling', 'financial modelling', 'variance', 'budget', 'forecast', 'scenario'],
  ['budgeting', 'budget', 'variance', 'month-end'],
  ['demand planning', 'inventory', 'replenishment', 'forecast', 'sku', 'stock'],
  // Activity labels (28 Dec 2026, Alekya run): troubleshooting /
  // debugging are generic activity words, not named tools — the work
  // is in the bullet (fixed defects, resolved production issues,
  // traced root causes), only the JD label is missing. Without these
  // groups they scored 0 on every bullet and were never assigned,
  // while named tools (C++/Windows/Bash/Redis/AWS) correctly stayed
  // wall-only. Debugging stays narrower than troubleshooting:
  // incident/production-support work is troubleshooting, not proof
  // of debugging code.
  ['troubleshooting', 'troubleshoot', 'troubleshot', 'production issues', 'production issue',
    'production support', 'issue resolution', 'resolved issues', 'resolved production',
    'incident', 'incidents', 'support tickets', 'root cause', 'root causes',
    'defect', 'defects', 'bug', 'bugs', 'bug fixes', 'fixed defects', 'fixed bugs'],
  ['debugging', 'debug', 'debugged', 'bug', 'bugs', 'bug fixes', 'defect', 'defects',
    'fixed defects', 'fixed bugs', 'stack trace', 'error handling', 'exception handling',
    'root cause', 'root causes'],
  ['test automation', 'automated tests', 'automated testing', 'regression testing',
    'regression tests', 'unit tests', 'unit testing', 'test cases', 'qa', 'uat', 'defect', 'defects'],
  // Held/prove + missing-label families (28 Dec 2026, Alekya verify5:
  // wovenTotal=0, anchoredCandidates=0 — JPA, AJAX, Monitoring,
  // Observability, Secure development and Frameworks all read
  // prep_doc_only although the bullets carry the work; only the JD
  // label word was missing). Mirror of rewriteGuards ANCHOR_GROUPS —
  // keep both identical or brief/planner/guard disagree again.
  // JPA: Hibernate/Spring Data is the mechanism; a Spring Boot
  // service bullet is where JPA sits (claimed-only weave is
  // claim-to-confirm + prep-verify, never proven). Bare Java /
  // PostgreSQL wording alone does NOT anchor JPA.
  ['jpa', 'hibernate', 'spring data jpa', 'spring data', 'orm',
    'persistence layer', 'entitymanager', 'jpql', 'spring boot'],
  // AJAX: asynchronous client-side API consumption. A backend-only
  // "built REST APIs" bullet does not anchor it; real-time /
  // WebSocket / data-sync frontend work does.
  ['ajax', 'xmlhttprequest', 'fetch api', 'axios', 'api calls',
    'asynchronous', 'data synchronization', 'real-time messaging',
    'real-time data', 'websockets', 'websocket'],
  // Monitoring / Observability: logging + error-tracking work is the
  // mechanism (Winston/logging bullet). Named observability tools
  // (Datadog/Sentry/...) are deliberately absent — a logging bullet
  // does not prove a named tool.
  ['monitoring', 'observability', 'logging', 'error tracking',
    'alerting', 'log aggregation', 'distributed tracing', 'telemetry',
    'health checks', 'application monitoring', 'production monitoring'],
  // Secure development: JWT/OAuth/RBAC/Spring Security work in the
  // bullet IS secure-development work; only the generic JD label is
  // missing. JWT/OAuth themselves stay strict named tools (see
  // rewriteGuards TOOL_SPECIFIC_ANCHORS) — generic authentication
  // wording does not prove JWT.
  ['secure development', 'secure coding', 'application security',
    'appsec', 'jwt', 'oauth', 'rbac', 'spring security',
    'access control', 'owasp', 'security hardening'],
  // Frameworks: generic JD label; named-framework work (Spring
  // Boot/React/Angular/...) in the bullet is the evidence. The named
  // frameworks themselves stay strict (React/Angular/Next.js/
  // Express.js/Flask/Django/FastAPI/Laravel in the strict table), so
  // a React bullet never anchors Angular through this group.
  // Generic activity-label families (28 Dec 2026 Lane A): the work
  // artifact/mechanism is in the bullet, only the JD label is
  // missing — specifications/guides ARE technical documentation,
  // index tuning/caching IS performance optimization, acceptance
  // criteria with stakeholders IS stakeholder management work.
  // Without these, token evidence alone (+1) left honest labels
  // wall-only while single-token false weaves used to pass at +2.
  ['technical documentation', 'technical specifications', 'migration guides',
    'user guides', 'api documentation', 'runbooks', 'technical writing',
    'specification documents'],
  ['performance optimization', 'performance tuning', 'index tuning',
    'query tuning', 'caching', 'latency reduction', 'response time optimization'],
  ['stakeholder management', 'stakeholder engagement',
    'stakeholder communication', 'acceptance criteria'],
  ['frameworks', 'framework', 'spring boot', 'spring framework',
    'react', 'angular', 'vue', 'next.js', 'express.js', 'django',
    'flask', 'fastapi', 'laravel', 'ruby on rails'],
  // Six-verify label families (Lane B 28 Dec 2026): woven stayed
  // 1,1,3,1 outside Alekya/Sahil because honest generic labels had
  // no family — the work artifact is in the bullet, only the JD
  // label word is missing. Terms are work artifacts/mechanisms,
  // never a bare generic word; named tools stay strict-blocked.
  // Mirror of rewriteGuards ANCHOR_GROUPS — keep identical.
  // Data cleansing/integrity: duplicate/missing/inconsistent-record
  // and reconciliation/validation work IS the mechanism.
  ['data cleansing', 'data cleaning', 'cleaned data', 'cleaning data',
    'duplicate records', 'missing records', 'inconsistent records',
    'data profiling', 'data reconciliation', 'reconciled data'],
  ['data integrity', 'data validation', 'validation checks',
    'duplicate keys', 'required fields', 'data quality checks',
    'reconciliation checks', 'audit-ready reporting'],
  // Dimensional/Kimball modeling: star-schema/dimensional-model
  // work anchors the methodology label; a dashboard bullet does not.
  // Data Warehouse label: dimensional/star-schema/data-mart work
  // anchors it; coordinating with data engineers does not.
  ['data warehouse', 'data warehousing', 'dimensional data models',
    'star schema', 'data mart', 'warehouse schema'],
  ['kimball modeling', 'kimball', 'dimensional modeling',
    'dimensional data models', 'star schema', 'data mart'],
  // BA artifact labels: requirements workshops/sessions, BRD/FRD,
  // user stories and acceptance criteria ARE requirements work;
  // translating requirements into system/functional design IS
  // functional-specification work. A generic stakeholder mention
  // alone anchors neither (no bare 'stakeholder' term here).
  ['requirements gathering', 'requirements workshops',
    'requirements sessions', 'gathered requirements',
    'capture requirements', 'clarify requirements',
    'reporting requirements', 'business requirements', 'brd', 'frd'],
  ['functional specifications', 'functional specification',
    'functional requirements', 'system design decisions',
    'translated business requirements', 'translating business requirements',
    'business rules', 'acceptance criteria'],
  ['srs', 'software requirements specification', 'brd', 'frd',
    'functional specifications', 'user stories', 'use cases',
    'traceability matrix'],
  ['use cases', 'user stories', 'acceptance criteria',
    'functional specifications', 'business rules'],
  // Supply-chain operations labels: warehouse bottleneck/KPI/
  // picking work, ERP module configuration + go-live/migration,
  // procurement/purchase-order work. Bare 'operations'/'process'
  // deliberately absent — too generic to anchor anything.
  ['warehouse operations', 'warehouse bottlenecks', 'warehouse kpis',
    'warehouse picking', 'distribution centers', 'inventory planning'],
  ['erp implementation', 'configured sap', 'sap modules',
    'oracle scm', 'go-live', 'system migration', 'module configuration',
    'configuration validation'],
  ['purchasing', 'procurement analytics', 'procurement workflows',
    'purchase orders', 'purchase order processing', 'supplier performance'],
  ['process analysis', 'process gaps', 'workflow changes',
    'standardized workflows', 'standardised workflows',
    'root-cause analysis', 'root cause analysis', 'bottlenecks'],
  // Statistical-model label: regression/time-series/hypothesis
  // work anchors it; a plain reporting bullet does not. (Sahil-type
  // BA bullets carry none of these and stay prep_doc_only.)
  ['statistical models', 'statistical modeling', 'statistical modelling',
    'regression models', 'time-series forecasting', 'hypothesis testing',
    'statistical analysis'],
  // Query optimization: query tuning/indexing/window-function work.
  ['query optimization', 'query optimisation', 'optimized queries',
    'optimised queries', 'index tuning', 'query tuning',
    'window functions', 'cte'],
]

// An anchor term only counts when the bullet actually did that work:
// a negated mention ("no dashboard or reporting work") or a
// licence/invoice-admin mention ("processed Tableau licence invoices"
// anchoring Power BI) is the opposite of evidence (critic, 22 Dec 2026).
const NON_USE_NEAR_RE = /\b(licen[cs]es?|invoices?|renewals?|vendor\s+contracts?|purchase\s+orders?)\b/i
const _anchorScoreCache = new Map()
const _anchorHitByTextCache = new Map()
const _ANCHOR_SCORE_CACHE_MAX = 2500
const _ANCHOR_TEXT_CACHE_MAX = 250

function _getTermHitCacheForText(text) {
  let m = _anchorHitByTextCache.get(text)
  if (!m) {
    if (_anchorHitByTextCache.size >= _ANCHOR_TEXT_CACHE_MAX) {
      _anchorHitByTextCache.delete(_anchorHitByTextCache.keys().next().value)
    }
    m = new Map()
    _anchorHitByTextCache.set(text, m)
  }
  return m
}

function usableAnchorHit(text, term) {
  const cache = _getTermHitCacheForText(text)
  if (cache.has(term)) return cache.get(term)
  // Plural anchor work counts: "built dashboards/charts" anchors a BI
  // skill exactly like "built dashboard/chart" (word-boundary match
  // alone missed every plural and blocked honest weaves).
  const variants = /s$/i.test(term) ? [term] : [term, `${term}s`]
  const res = variants.some((v) => usableAnchorHitExact(text, v))
  cache.set(term, res)
  return res
}
function usableAnchorHitExact(text, term) {
  if (!wordBoundaryIncludes(text, term)) return false
  const lowText = text.toLowerCase()
  const needle = String(term).toLowerCase()
  // Occurrence search must tolerate space/hyphen/underscore variants
  // ("star-schema" in the bullet vs "star schema" anchor term):
  // wordBoundaryIncludes normalizes hyphens, a raw indexOf does not,
  // so hyphenated evidence silently scored 0 (22 Dec 2026).
  const needleRe = new RegExp(
    needle.split(/[\s\-_/]+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[\\s\\-_/]+'),
    'gi')
  const occurrences = [...lowText.matchAll(needleRe)]
    .map((m) => ({ idx: m.index, len: m[0].length }))
  for (const { idx, len: needleLen } of occurrences) {
    // Clause-scoped: "No dashboard work, but built Excel reports" —
    // the negation dies at "but"; "built dashboards; renewed licence"
    // — the licence lives in another clause (critic false-blocks).
    const clauseStart = Math.max(
      text.lastIndexOf(';', idx), text.lastIndexOf('.', idx),
      lowText.lastIndexOf(' but ', idx), lowText.lastIndexOf(' however ', idx))
    const before = text.slice(Math.max(clauseStart + 1, idx - 60), idx)
    const positiveUse = /\b(?:not\s+(?:only|just)|no\s+(?:fewer|more|less)\s+than)\b/i.test(before)
    const negated = !positiveUse && (/\bzero\s*$/i.test(before) ||
      /\b(no|not|never|without|lack(?:s|ing)?|unfamiliar(?:\s+with)?|zero\s+(?:experience|exposure|hands-on|knowledge|prior)|haven't|hasn't|hadn't|didn't|don't|doesn't|not\s+yet|yet\s+to\s+(?:use|learn))\b[^.;]{0,45}$/i.test(before))
    const clauseEndRaw = [text.indexOf(';', idx), text.indexOf('.', idx)]
      .filter((n) => n >= 0)
    const clauseEnd = clauseEndRaw.length ? Math.min(...clauseEndRaw) : text.length
    const window = text.slice(
      Math.max(clauseStart + 1, idx - 45),
      Math.min(clauseEnd, idx + needleLen + 45))
    // False leadership anchors (critic D, 22 Dec 2026): "analysis led
    // to an improvement" and "leading indicators" are not leadership.
    const after = lowText.slice(idx + needleLen, idx + needleLen + 24)
    const falseFollow = (needle === 'led' && /^\s+to\b/.test(after)) ||
      (needle === 'leading' && /^\s+(?:indicators?|causes?|edge)\b/.test(after))
    if (!negated && !falseFollow && !NON_USE_NEAR_RE.test(window)) return true
  }
  return false
}

const CLOUD_ALIASES = [
  { key: 'aws', names: ['aws', 'amazon web services'] },
  { key: 'azure', names: ['azure', 'microsoft azure'] },
  { key: 'gcp', names: ['gcp', 'google cloud platform', 'google cloud'] },
]
// Regulated-framework skills need domain work, not generic audit /
// compliance wording: "HIPAA Compliance" on a warehouse audit bullet
// is senseless even though "compliance" matches (critic, 22 Dec 2026).
// Skill -> mechanism terms unique enough to count as naming it.
const NAMED_ONLY_SKILLS = {
  'c++': ['stl'],
  'c#': ['.net', 'asp.net'],
  'windows': ['win32'],
  'bash': [],
  'powershell': [],
  'macos': ['mac os'],
  'mac os': ['macos'],
}
const REGULATED_SKILL_RE = /\b(hipaa|gdpr|sox|pci[-\s]?dss|ferpa)\b/i
const REGULATED_ANCHORS = ['patient', 'clinical', 'healthcare', 'health care', 'claims', 'payer', 'ehr', 'emr', 'medicaid', 'medicare', 'privacy', 'data protection', 'personal data', 'phi', 'financial reporting', 'internal controls']

export function anchorScore(skill, bulletText) {
  // Round64: array skill/bullet asal anchor score fake na kare
  if (typeof skill !== 'string' || typeof bulletText !== 'string' || !skill.trim()) return { score: 0, blocked: true, reasons: ['skill/bullet text missing'] }
  const cacheKey = `${skill}\0${bulletText}`
  const cached = _anchorScoreCache.get(cacheKey)
  if (cached) return cached
  const result = _computeAnchorScoreUncached(skill, bulletText)
  if (_anchorScoreCache.size >= _ANCHOR_SCORE_CACHE_MAX) {
    _anchorScoreCache.delete(_anchorScoreCache.keys().next().value)
  }
  _anchorScoreCache.set(cacheKey, result)
  return result
}

function _computeAnchorScoreUncached(skill, bulletText) {
  const text = foldUnicode(bulletText)
  if (isNonUseForSkill(skill, text)) {
    return { score: 0, blocked: true, reasons: ['skill named only in licence/invoice or migration-away context'] }
  }
  // Strict tool anchor (23 Dec 2026, shared definition from
  // rewriteGuards): a named-tool skill needs the tool or its own
  // mechanism named in the bullet. Family/token scoring below is
  // for generic labels only and must never let an invented tool
  // claim through (Excel chart -/-> Tableau, Airflow -/-> dbt).
  const strict = strictToolAnchor(skill, text)
  if (strict) {
    return strict.proven
      ? { score: 3, reasons: strict.reasons }
      : { score: 0, blocked: true, reasons: strict.reasons }
  }
  // Named language/OS/shell skills strictToolAnchor does not cover
  // (28 Dec 2026): Java work is not C++, shell scripts are not Bash,
  // generic deployment/OS work is not Windows. These anchor only when
  // the bullet names the skill itself (or a mechanism unique to it);
  // otherwise wall-only + prep-verify, never a woven claim.
  const namedOnly = NAMED_ONLY_SKILLS[String(skill).toLowerCase().trim()]
  if (namedOnly) {
    const named = [skill, ...namedOnly].find((t) => usableAnchorHit(text, t))
    return named
      ? { score: 3, reasons: [`bullet names "${named}"`] }
      : { score: 0, blocked: true, reasons: [`named skill "${skill}": bullet does not name it or a mechanism specific to it; adjacent work does not prove ${skill} usage`] }
  }
  // Competing specific tool / paradigm named in the bullet (Tableau
  // vs Power BI, MySQL vs PostgreSQL, React vs Angular, MongoDB vs
  // SQL, GraphQL vs REST — 28 Dec 2026 Lane B audit): generic
  // family wording (dashboards/queries/apis/frontend) must not
  // anchor the rival. Checked before the named-in-bullet return
  // and the family groups below, mirror of rewriteGuards
  // anchorScore; competingToolInBullet itself returns null when
  // the bullet also names the skill's own tool/paradigm, so
  // both-present bullets still anchor. Version mismatch (Java 21
  // on a Java 8 bullet) is blocked inside strictToolAnchor above.
  const rival = competingToolInBullet(skill, text)
  if (rival) {
    return { score: 0, blocked: true, reasons: [`bullet uses ${rival}, a competing tool; weaving ${skill} would invent usage`] }
  }
  // Decision #2 strict evidence gate: reject ambiguous substring /
  // non-tech-context matches BEFORE raw word-boundary matching so
  // "go-live" never proves Go/Golang, "rest of the team" never
  // proves REST, "excel at" never proves Excel, and "supply chain"
  // never proves AI/ML.
  const skillNorm = String(skill).toLowerCase().trim()
  if (/^(go|golang)$/.test(skillNorm)) {
    const goEvidence = /\bGo\b(?![-\s]+(?:to|live|ahead|for|on|back)\b)|\bGolang\b/i.test(text)
      && !/\bgo[-\s]+live\b/i.test(text.replace(/\bGolang\b/gi, ''))
      ? /\bGolang\b|\bGo\b(?![-\s]+(?:to|live|ahead|for|on|back)\b)/i.test(text)
      : false
    return goEvidence
      ? { score: 3, reasons: ['bullet explicitly names Go/Golang language usage'] }
      : { score: 0, blocked: true, reasons: ['"go-live" / casual "go" is not proof of Go/Golang usage'] }
  }
  if (/^(ai\/ml|ai\s*&\s*ml|artificial intelligence|machine learning)$/i.test(skillNorm)) {
    const mlMatch = text.match(/\b(machine learning|ml model|ml pipeline|predictive model\w*|scikit-learn|tensorflow|pytorch|model training|classification model|regression model|neural network|nlp|llm|rag)\b/i)
    return mlMatch
      ? { score: 2, reasons: [`bullet shows explicit AI/ML evidence "${mlMatch[0]}"`] }
      : { score: 0, blocked: true, reasons: [`"${skill}" requires explicit ML/AI model or framework work; domain terms alone (e.g. supply chain, analytics, classification) are not proof`] }
  }
  if (/^rest$/i.test(skillNorm) && !/\bREST(?:ful)?\s*(?:API|APIs|endpoint|service)/i.test(text)) {
    return { score: 0, blocked: true, reasons: ['casual "rest" wording is not proof of REST API work'] }
  }
  if (/^excel$/i.test(skillNorm) && !/\b(?:MS\s+)?Excel\b(?!\s+(?:at|in)\b)/i.test(text)) {
    return { score: 0, blocked: true, reasons: ['"excel at/in" is not proof of Microsoft Excel usage'] }
  }
  if (wordBoundaryIncludes(text, skill)) return { score: 3, reasons: ['skill already named in bullet'] }
  // CSS family alias: a CSS3 bullet already carries CSS (and vice
  // versa) — word-boundary alone scored it 0 and CSS went missing /
  // wall-only while CSS3 sat in the resume (Alekya, 28 Dec 2026).
  if (/^css3?$/i.test(skill.trim()) && /(?<![A-Za-z0-9])css3?(?![A-Za-z0-9])/i.test(text)) {
    return { score: 3, reasons: ['bullet names CSS/CSS3 (same skill family)'] }
  }
  const low = String(skill).toLowerCase()
  // Competing cloud, compound names included: an AWS bullet is not
  // evidence for "Azure DevOps" / "Google Cloud Platform" either.
  const ownCloud = CLOUD_ALIASES.find((c) => c.names.some((n) => low === n || wordBoundaryIncludes(low, n)))
  if (ownCloud) {
    const ownInBullet = ownCloud.names.some((n) => wordBoundaryIncludes(text, n))
    const other = CLOUD_ALIASES.find((c) => c.key !== ownCloud.key &&
      c.names.some((n) => wordBoundaryIncludes(text, n)))
    if (other && !ownInBullet) {
      return { score: 0, blocked: true, reasons: [`bullet uses ${other.key.toUpperCase()}, competing cloud`] }
    }
  }
  if (REGULATED_SKILL_RE.test(low)) {
    const hit = REGULATED_ANCHORS.find((a) => usableAnchorHit(text, a))
    return hit
      ? { score: 2, reasons: [`bullet work touches "${hit}"`] }
      : { score: 0, blocked: true, reasons: ['regulated skill with no domain (healthcare/privacy/financial-controls) work in bullet'] }
  }
  // One shared evidence model with rewriteGuards.anchorScore
  // (scoreAnchorEvidence, 28 Dec 2026 Lane A): a single shared
  // token ("power" in Power BI, "risk" in at-risk segments) or a
  // single generic group word ("inventory" dashboards) is weak
  // evidence (+1), never sense on its own — that divergence is how
  // false weaves passed this gate and shipped flagged-only.
  // Generic tokens prove nothing alone ("data" in shipment records
  // is not Data Governance, "machine" logs are not Machine
  // Learning); design/modeling labels anchor via their groups,
  // never the bare token (responsive design is not Schema design).
  return scoreAnchorEvidence({
    skill, groups: ANCHOR_GROUPS,
    hit: (term) => usableAnchorHit(text, term),
  })
}

/** Sense verdict for one woven skill against its original bullet. */
export function skillSense(skill, originalBulletText) {
  const a = anchorScore(skill, originalBulletText || '')
  return { ...a, sense: !a.blocked && a.score >= ANCHOR_SENSE_THRESHOLD }
}

export default { anchorScore, skillSense, ANCHOR_SENSE_THRESHOLD }
