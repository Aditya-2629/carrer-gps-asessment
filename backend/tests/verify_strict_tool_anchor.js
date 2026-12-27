/**
 * Strict tool-specific anchor — critic probe (23 Dec 2026, Aditya
 * decision). Family resemblance is NOT evidence for a named tool:
 *   Airflow bullet        -/-> dbt / Spark / SSIS
 *   Excel chart           -/-> Tableau / Looker
 *   SQL/Postgres          -/-> Snowflake / BigQuery
 *   UAT                   -/-> Selenium / Cypress
 *   CI/CD or Docker       -/-> AWS / GCP / Azure / Kubernetes
 * unless the bullet names the tool or a mechanism specific to it
 * (LookML -> Looker, PySpark -> Spark, dbt mart/model wording only
 * with dbt named, DAX -> Power BI, kubectl -> Kubernetes, ...).
 * Generic labels still anchor by family: Data Visualization from
 * Excel/dashboard work, ETL/Data Pipelines from Airflow, and the
 * Statistics / Data Modeling / Generative AI / Process Improvement
 * label families are unchanged. The six Haswanth labels (Process
 * Improvement, Statistics, Data Modeling, Data Visualization,
 * Generative AI, Root Cause Analysis) must still anchor on their
 * evidence bullets (synthetic bullets, same shapes, no PII).
 *
 * ONE shared definition: strictToolAnchor exported from
 * validation/rewriteGuards.js, imported by
 * bulletEngine/anchorScore.js. Every case below is checked against
 * BOTH anchorScore implementations (DOCX gate + rewrite brief) so
 * they can never disagree on tool evidence.
 *
 * SAMPLE fictional data only. No live LLM/OpenRouter/DB.
 * Run: node backend/tests/verify_strict_tool_anchor.js
 */
import assert from 'node:assert/strict'
import { anchorScore, skillSense } from '../agents/resume/bulletEngine/anchorScore.js'
import {
  anchorScore as briefAnchorScore,
  strictToolAnchor,
  buildRewriteBrief,
} from '../agents/resume/validation/rewriteGuards.js'
import { gateBulletsForDocx } from '../services/confirmationRecord.js'
import { planWeaves } from '../agents/resume/bulletEngine/weavePlanner.js'
import { classifyResumeBullets } from '../agents/resume/bulletEngine/bulletParser.js'

let pass = 0, fail = 0
const fails = []
function probe(area, name, fn) {
  try { fn(); pass += 1; console.log(`PASS [${area}] ${name}`) }
  catch (e) { fail += 1; fails.push(`[${area}] ${name}: ${e.message}`); console.log(`FAIL [${area}] ${name}: ${e.message}`) }
}

// Both anchorScore definitions must agree: blocked tool claims score
// 0/blocked in gate AND brief; proven/generic claims clear >= 2 in both.
function assertBlocked(skill, bullet) {
  const gate = anchorScore(skill, bullet)
  const brief = briefAnchorScore(skill, bullet)
  assert.equal(gate.blocked, true, `gate anchorScore(${skill}) not blocked: ${JSON.stringify(gate)}`)
  assert.equal(gate.score, 0, `gate anchorScore(${skill}) score=${gate.score}`)
  assert.equal(brief.blocked, true, `brief anchorScore(${skill}) not blocked: ${JSON.stringify(brief)}`)
  assert.equal(brief.score, 0, `brief anchorScore(${skill}) score=${brief.score}`)
  assert.equal(skillSense(skill, bullet).sense, false, `skillSense(${skill}) sense=true`)
  const strict = strictToolAnchor(skill, bullet)
  assert.ok(strict && strict.proven === false, `strictToolAnchor(${skill})=${JSON.stringify(strict)}`)
}
function assertAnchors(skill, bullet) {
  const gate = anchorScore(skill, bullet)
  const brief = briefAnchorScore(skill, bullet)
  assert.ok(!gate.blocked && gate.score >= 2, `gate anchorScore(${skill})=${JSON.stringify(gate)}`)
  assert.ok(!brief.blocked && brief.score >= 2, `brief anchorScore(${skill})=${JSON.stringify(brief)}`)
  assert.equal(skillSense(skill, bullet).sense, true, `skillSense(${skill}) sense=false`)
}

// ---------- A. Exact blocked cases: family work is not tool evidence ----------
const AIRFLOW_BULLET = 'Automate weekly supply chain reporting with Python, SQL and Airflow, freeing up about 15 analyst hours a week'
for (const skill of ['dbt', 'Spark', 'SSIS']) {
  probe('A', `Airflow bullet -/-> ${skill} blocked`, () => assertBlocked(skill, AIRFLOW_BULLET))
}
const EXCEL_CHART_BULLET = 'Built Excel charts and dashboards for weekly sales and KPI reviews'
for (const skill of ['Tableau', 'Looker', 'Power BI']) {
  probe('A', `Excel chart -/-> ${skill} blocked`, () => assertBlocked(skill, EXCEL_CHART_BULLET))
}
const SQL_POSTGRES_BULLET = 'Wrote and tuned SQL queries on Postgres for finance reporting and audits'
for (const skill of ['Snowflake', 'BigQuery', 'Redshift', 'Databricks']) {
  probe('A', `SQL/Postgres -/-> ${skill} blocked`, () => assertBlocked(skill, SQL_POSTGRES_BULLET))
}
const UAT_BULLET = 'Ran UAT and regression testing with business users and tracked defects to closure'
for (const skill of ['Selenium', 'Cypress', 'Playwright']) {
  probe('A', `UAT -/-> ${skill} blocked`, () => assertBlocked(skill, UAT_BULLET))
}
for (const [label, bullet] of [
  ['CI/CD', 'Built CI/CD pipelines for automated deployment of internal services'],
  ['Docker', 'Deployed Docker containers for internal reporting services'],
]) {
  for (const skill of ['AWS', 'GCP', 'Azure', 'Kubernetes']) {
    probe('A', `${label} -/-> ${skill} blocked`, () => assertBlocked(skill, bullet))
  }
}
// Generic mechanism wording without the tool named is not evidence.
probe('A', 'mart/model wording without dbt named -/-> dbt blocked', () =>
  assertBlocked('dbt', 'Built data marts and dimensional models for finance reporting'))
probe('A', 'DAG wording without Airflow named -/-> Airflow blocked', () =>
  assertBlocked('Airflow', 'Scheduled DAG-based ETL jobs for nightly warehouse loads'))
probe('A', 'containers without Docker named -/-> Docker blocked', () =>
  assertBlocked('Docker', 'Deployed containers to cloud servers through CI/CD pipelines'))
probe('A', 'generic dashboard -/-> Tableau and Excel blocked', () => {
  assertBlocked('Tableau', 'Built weekly sales dashboards and KPI reports for leadership')
  assertBlocked('Excel', 'Built weekly sales dashboards and KPI reports for leadership')
})
probe('A', 'generic SQL -/-> PostgreSQL blocked', () =>
  assertBlocked('PostgreSQL', 'Wrote SQL queries for finance audits and reporting'))
probe('A', 'negated mechanism is not evidence: no LookML -/-> Looker blocked', () =>
  assertBlocked('Looker', 'No LookML experience; built Excel charts for sales reviews'))
probe('A', 'negated mechanism is not evidence: no PySpark -/-> Spark blocked', () =>
  assertBlocked('Spark', 'No PySpark experience; scheduled Airflow pipelines for reporting'))
probe('A', 'sub-product remainder must be named: Tableau dashboards -/-> Tableau Prep blocked', () =>
  assertBlocked('Tableau Prep', 'Built Tableau dashboards for sales reviews'))
probe('A', 'sub-product remainder must be named: Azure deployment -/-> Azure DevOps blocked', () =>
  assertBlocked('Azure DevOps', 'Deployed services on Azure and managed cloud deployment pipelines'))
probe('A', 'spelling variants still strict: Excel chart -/-> PowerBI blocked', () =>
  assertBlocked('PowerBI', EXCEL_CHART_BULLET))

// ---------- B. Positive controls: tool named or tool-specific mechanism ----------
const toolProvenCases = [
  ['Tableau', 'Built Tableau dashboards for sales reviews'],
  ['Looker', 'Built Looker explores for sales KPI reporting'],
  ['Looker', 'Built LookML explores and models for sales data'],
  ['Power BI', 'Built DAX measures for inventory KPI dashboards'],
  ['Spark', 'Ran PySpark jobs over 10M+ row transaction tables'],
  ['Spark', 'Built Apache Spark jobs for daily data ingestion'],
  ['dbt', 'Built dbt marts and models for finance reporting'],
  ['SSIS', 'Built SSIS packages for nightly warehouse loads'],
  ['SSIS', 'Built SQL Server Integration Services packages for warehouse loads'],
  ['Airflow', AIRFLOW_BULLET],
  ['Snowflake', 'Consolidate source data into a Snowflake star-schema model'],
  ['BigQuery', 'Ran BigQuery queries for warehouse reporting'],
  ['Selenium', 'Wrote WebDriver scripts for checkout flow testing'],
  ['Cypress', 'Wrote Cypress tests for checkout and payment flows'],
  ['Cypress', 'Automated checkout checks with cy.get and cy.visit commands'],
  ['AWS', 'Query transaction tables on AWS (S3, Athena, Redshift)'],
  ['AWS', 'Queried transaction tables in Athena over S3 data lakes'],
  ['GCP', 'Deployed services on Google Cloud Platform for internal tools'],
  ['GCP', 'Ran BigQuery queries for warehouse reporting'],
  ['Azure', 'Built data pipelines in Azure Data Factory for finance loads'],
  ['Kubernetes', 'Managed Kubernetes clusters for reporting services'],
  ['Kubernetes', 'Managed clusters with kubectl and Helm charts'],
  ['Kubernetes', 'Operated k8s clusters for internal services'],
  ['Docker', 'Wrote a Dockerfile and Docker Compose setup for reporting services'],
  ['PostgreSQL', 'Wrote Postgres queries for finance audits'],
  ['MS Excel', 'Built Excel reports for finance teams'],
  ['Google Cloud Platform (GCP)', 'Deployed services on Google Cloud Platform for internal tools'],
  ['PowerBI', 'Built PowerBI dashboards for sales reviews'],
]
for (const [skill, bullet] of toolProvenCases) {
  probe('B', `tool named/mechanism anchors: ${skill} <- "${bullet.slice(0, 48)}..."`, () => {
    assertAnchors(skill, bullet)
    assert.equal(strictToolAnchor(skill, bullet).proven, true)
  })
}

// ---------- C. Generic labels still anchor by family ----------
const genericLabelCases = [
  ['Data Visualization', EXCEL_CHART_BULLET],
  ['Data Visualization', 'Built weekly sales dashboards and KPI reports for leadership'],
  ['ETL', AIRFLOW_BULLET],
  ['Data Pipelines', AIRFLOW_BULLET],
  ['Data Engineering', AIRFLOW_BULLET],
  ['Business Intelligence', 'Built Tableau dashboards for sales reviews'],
  ['Test Automation', UAT_BULLET],
  ['DevOps', 'Built CI/CD pipelines and Docker images for deployments'],
  ['Cloud', 'Deployed Docker containers through CI/CD pipelines'],
  ['Statistics', 'Design A/B tests and run t-tests in Python to guide lead-time decisions'],
  ['Data Modeling', 'Consolidate data from 6+ source systems into a Snowflake star-schema model with dbt'],
  ['Generative AI', 'Set up a RAG pipeline (text chunking, embeddings, FAISS vector search) over clinical notes'],
  ['Process Improvement', AIRFLOW_BULLET],
]
for (const [skill, bullet] of genericLabelCases) {
  probe('C', `generic label anchors by family: ${skill}`, () => {
    assertAnchors(skill, bullet)
    assert.equal(strictToolAnchor(skill, bullet), null, `${skill} generic label hai, strict tool table mein nahi hona chahiye`)
  })
}

// ---------- D. Six Haswanth labels anchor on evidence bullets ----------
// Synthetic bullets in the same shapes as the real evidence (no PII).
// Machine Learning / Leadership / Communication / Collaboration are
// extra label controls beyond the six.
const haswanthLabels = [
  ['Process Improvement', 'Automate weekly supply chain reporting with Python, SQL and Airflow, freeing up about 15 analyst hours a week'],
  ['Statistics', 'Design A/B tests and run t-tests in Python (SciPy) to guide supplier lead-time decisions'],
  ['Data Modeling', 'Consolidate data from 6+ source systems, including ERP and inventory extracts, into a Snowflake star-schema model with dbt'],
  ['Data Visualization', 'Gather requirements from planning stakeholders and build Power BI dashboards (DAX, Power Query) for 15+ inventory, forecast and delivery KPIs'],
  ['Generative AI', 'Set up a RAG pipeline (text chunking, embeddings, FAISS vector search) to answer questions over de-identified clinical notes'],
  ['Root Cause Analysis', 'Run UAT on reporting issues, tracing data anomalies back to their root causes in source systems'],
  ['Machine Learning', 'Trained regression and classification models in Scikit-learn to rank demand scenarios'],
  ['Leadership', 'Leading the migration of shared UI components across enterprise modules'],
  ['Communication', 'Worked with operations and IT stakeholders to clarify requirements and agree corrective actions'],
  ['Collaboration', 'Partnered with cross-functional business users to document process gaps'],
]
for (const [skill, bullet] of haswanthLabels) {
  probe('D', `Haswanth label anchors: ${skill}`, () => assertAnchors(skill, bullet))
}

// ---------- E. Shared definition end-to-end: brief, weave plan, DOCX gate ----------
probe('E', 'brief: Tableau not suggested on dashboard bullet, Data Visualization suggested', () => {
  const brief = buildRewriteBrief({
    bulletItems: [{ bulletId: 'b1', section: 'experience', company: 'SampleCo', roleTitle: 'Analyst', isCurrentRole: false, text: EXCEL_CHART_BULLET }],
    missingSkillsEvidence: [
      { skill: 'Tableau', count: 18, totalJds: 40 },
      { skill: 'Data Visualization', count: 18, totalJds: 40 },
    ],
    jdSampleSize: 40,
  })
  const tableau = brief.missingSkills.find((s) => s.skill === 'Tableau')
  assert.equal(tableau.suggestedBullets.length, 0, JSON.stringify(tableau))
  assert.match(tableau.guidance, /Do not force/)
  const dv = brief.missingSkills.find((s) => s.skill === 'Data Visualization')
  assert.ok(dv.suggestedBullets.length > 0, JSON.stringify(dv))
})
probe('E', 'weave plan: Tableau prep-doc only, Data Visualization weave_anchor on same bullet', () => {
  const classified = classifyResumeBullets({
    bulletItems: [{ bulletId: 'b1', section: 'experience', isCurrentRole: false, text: EXCEL_CHART_BULLET }],
  }).classified
  const { plans } = planWeaves({
    classified,
    missingSkillsEvidence: [
      { skill: 'Tableau', count: 18, totalJds: 40, requiredCount: 14, preferredCount: 4 },
      { skill: 'Data Visualization', count: 18, totalJds: 40, requiredCount: 14, preferredCount: 4 },
    ],
    jdSampleSize: 40,
  })
  assert.equal(plans.find((p) => p.skill === 'Tableau').lane, 'prep_doc_only')
  assert.equal(plans.find((p) => p.skill === 'Data Visualization').lane, 'weave_anchor')
})
probe('E', 'DOCX gate: Tableau-from-Excel and dbt-from-Airflow blocked; generic labels pass', () => {
  const canon = {
    candidate_name: 'Sample', summary: 'Analyst with SQL experience.', skills: ['SQL'],
    experiences: [{ company: 'Sample Co', bullets: ['Built SQL reports for finance teams'] }],
  }
  const gate = (bullets, missing) => gateBulletsForDocx(bullets, {
    jdKeywords: missing.map((k) => ({ keyword: k })), canonicalResume: canon,
  })
  const inDocx = (g, re) => g.gatedBullets.some((b) => re.test(b.rewrittenText || b.rewritten || ''))
  const tableau = gate([{ bulletId: 'b1', original: EXCEL_CHART_BULLET, rewrittenText: 'Built Tableau dashboards for sales reviews', addedKeywords: ['Tableau'], addedMetrics: [] }], ['Tableau'])
  assert.ok(!inDocx(tableau, /Tableau/) && tableau.blockedSenseless.some((x) => x.skills?.includes('Tableau')))
  const dv = gate([{ bulletId: 'b1', original: EXCEL_CHART_BULLET, rewrittenText: 'Designed Excel dashboards around sales-review requirements', addedKeywords: ['Data Visualization'], addedMetrics: [] }], ['Data Visualization'])
  assert.ok(inDocx(dv, /Excel dashboards/i), JSON.stringify(dv.excluded))
  const dbt = gate([{ bulletId: 'b1', original: AIRFLOW_BULLET, rewrittenText: 'Automate weekly reporting with Python, SQL, Airflow and dbt', addedKeywords: ['dbt'], addedMetrics: [] }], ['dbt'])
  assert.ok(!inDocx(dbt, /dbt/) && dbt.blockedSenseless.some((x) => x.skills?.includes('dbt')))
  const etl = gate([{ bulletId: 'b1', original: AIRFLOW_BULLET, rewrittenText: 'Automate weekly ETL reporting with Python, SQL and Airflow', addedKeywords: ['ETL'], addedMetrics: [] }], ['ETL'])
  assert.ok(inDocx(etl, /ETL/), JSON.stringify(etl.excluded))
})

console.log(`\nTOTAL pass=${pass} fail=${fail}`)
for (const f of fails) console.log('HOLE:', f)
if (fail > 0) process.exitCode = 1
