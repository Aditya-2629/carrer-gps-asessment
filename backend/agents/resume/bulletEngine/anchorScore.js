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
 *   +2 bullet names a content token of the skill ("test" in
 *      "Wrote unit tests" anchors Test Automation)
 *   +2 bullet work touches the skill's anchor group (Excel/reporting
 *      work anchors Data Visualization; shipment cleaning does NOT
 *      anchor HIPAA)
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

import { wordBoundaryIncludes, foldUnicode, isNonUseForSkill, competingToolInBullet, strictToolAnchor } from '../validation/rewriteGuards.js'

export const ANCHOR_SENSE_THRESHOLD = 2

// Anchor groups: skill makes sense where the bullet's own work touches the
// same group. Deliberately NOT merged with rewriteGuards' internal
// anchorScore groups: e.g. HIPAA is absent from the governance group here,
// so a generic audit/compliance bullet does not anchor HIPAA.
const ANCHOR_GROUPS = [
  ['dashboard', 'report', 'reporting', 'visualization', 'visualisation', 'business intelligence', 'bi', 'tableau', 'power bi', 'looker', 'kpi', 'chart', 'excel', 'dax'],
  ['sql', 'database', 'query', 'queries', 'postgres', 'mysql', 'oracle', 'snowflake', 'bigquery', 'data model', 'schema'],
  ['etl', 'elt', 'data pipeline', 'data pipelines', 'data engineering', 'data warehousing', 'ingest', 'airflow', 'dbt', 'spark', 'data warehouse', 'ssis'],
  ['automation', 'automate', 'workflow', 'script', 'scripting', 'manual', 'power automate'],
  ['test', 'testing', 'qa', 'uat', 'defect', 'regression', 'validation', 'selenium', 'cypress'],
  ['governance', 'data quality', 'audit', 'compliance', 'data lineage', 'security'],
  ['aws', 'azure', 'gcp', 'cloud', 'docker', 'kubernetes', 'devops', 'ci/cd', 'deployment'],
  ['python', 'pandas', 'numpy', 'notebook'],
  ['machine learning', 'predictive', 'scikit-learn', 'model training', 'classification'],
  ['stakeholder', 'requirement', 'brd', 'frd', 'user story', 'acceptance criteria', 'business'],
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
  ['data modeling', 'data modelling', 'data model', 'data models', 'star schema', 'dimensional model', 'dimensional modeling', 'schema design', 'entity relationship', 'erd', 'normalization'],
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
]

// An anchor term only counts when the bullet actually did that work:
// a negated mention ("no dashboard or reporting work") or a
// licence/invoice-admin mention ("processed Tableau licence invoices"
// anchoring Power BI) is the opposite of evidence (critic, 22 Dec 2026).
const NON_USE_NEAR_RE = /\b(licen[cs]es?|invoices?|renewals?|vendor\s+contracts?|purchase\s+orders?)\b/i
function usableAnchorHit(text, term) {
  // Plural anchor work counts: "built dashboards/charts" anchors a BI
  // skill exactly like "built dashboard/chart" (word-boundary match
  // alone missed every plural and blocked honest weaves).
  const variants = /s$/i.test(term) ? [term] : [term, `${term}s`]
  return variants.some((v) => usableAnchorHitExact(text, v))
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
const REGULATED_SKILL_RE = /\b(hipaa|gdpr|sox|pci[-\s]?dss|ferpa)\b/i
const REGULATED_ANCHORS = ['patient', 'clinical', 'healthcare', 'health care', 'claims', 'payer', 'ehr', 'emr', 'medicaid', 'medicare', 'privacy', 'data protection', 'personal data', 'phi', 'financial reporting', 'internal controls']

export function anchorScore(skill, bulletText) {
  // Round64: array skill/bullet asal anchor score fake na kare
  if (typeof skill !== 'string' || typeof bulletText !== 'string' || !skill.trim()) return { score: 0, blocked: true, reasons: ['skill/bullet text missing'] }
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
  if (wordBoundaryIncludes(text, skill)) return { score: 3, reasons: ['skill already named in bullet'] }
  // Competing specific tool named in the bullet (Tableau vs Power BI,
  // MySQL vs PostgreSQL, React vs Angular): generic family wording
  // (dashboards/queries/frontend) must not anchor the rival tool.
  const rival = competingToolInBullet(skill, text)
  if (rival) {
    return { score: 0, blocked: true, reasons: [`bullet uses ${rival}, a competing tool; weaving ${skill} would invent usage`] }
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
  let score = 0
  const reasons = []
  // Partial-token evidence: "KPI Development" anchors best where KPIs are
  // actually named, not in any generic reporting bullet (critic: KPI
  // weave landed on a reporting bullet while KPI bullets existed).
  // Generic tokens prove nothing alone: "data" in shipment records is
  // not Data Governance, "machine" logs are not Machine Learning.
  const skillTokens = low.split(/[^a-z0-9+#/]+/).filter((t) => t.length >= 3 &&
    !['development', 'management', 'analysis', 'gathering', 'testing', 'reporting',
      'data', 'machine', 'learning', 'compliance', 'business', 'quality',
      'assurance', 'process', 'operations', 'support', 'service', 'services',
      // "models" (ML) is not "modeling" (data modeling): morphology
      // variant model/models anchored Data Modeling onto ML project
      // bullets, then rewriteGuards reverted it as skill_no_sense and
      // burned a coverage-retry call. Data Modeling anchors via its
      // schema/dimensional group below, never the bare token.
      'modeling', 'modelling',
      'system', 'systems', 'general', 'advanced', 'professional'].includes(t))
  for (const tok of skillTokens) {
    // Morphology variants: "budgeting" skill, bullet says "budget
    // tracking" — same work, word-boundary alone scored 0.
    const variants = [tok, `${tok}s`,
      tok.replace(/ing$/, ''), tok.replace(/ing$/, 'e'),
      tok.replace(/tion$/, 'te'), tok.replace(/ment$/, '')]
      .filter((v, i, a) => v.length >= 3 && a.indexOf(v) === i)
    if (variants.some((v) => usableAnchorHit(text, v))) {
      score += 2
      reasons.push(`bullet names "${tok}" from the skill`)
    }
  }
  for (const group of ANCHOR_GROUPS) {
    if (!group.some((g) => low === g || wordBoundaryIncludes(low, g) || wordBoundaryIncludes(g, low))) continue
    const hit = group.find((g) => g !== low && usableAnchorHit(text, g))
    if (hit) { score += 2; reasons.push(`bullet work touches "${hit}"`) }
  }
  return { score, reasons: [...new Set(reasons)].slice(0, 3) }
}

/** Sense verdict for one woven skill against its original bullet. */
export function skillSense(skill, originalBulletText) {
  const a = anchorScore(skill, originalBulletText || '')
  return { ...a, sense: !a.blocked && a.score >= ANCHOR_SENSE_THRESHOLD }
}

export default { anchorScore, skillSense, ANCHOR_SENSE_THRESHOLD }
