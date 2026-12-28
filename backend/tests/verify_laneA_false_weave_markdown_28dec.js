/**
 * Lane A (28 Dec 2026 five-resume verify): false weave strip-not-flag
 * + markdown leak guard. Stub tod-phod only — no paid call, no push.
 *
 * Evidence replayed: the five GPT-OSS verify reports + Alekya
 * verify13/14 in ~/workspace/your_files/. False weaves that shipped
 * despite flags (single shared token / single generic group word
 * passing the anchor threshold) must now strip deterministically;
 * anchored weaves must survive; writer markdown ("* Power BI*")
 * must unwrap in every shipped alias. Small fault = repaired +
 * admin flag, never a report block.
 * Run: node backend/tests/verify_laneA_false_weave_markdown_28dec.js
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { skillSense } from '../agents/resume/bulletEngine/anchorScore.js'
import { anchorScore as guardScore } from '../agents/resume/validation/rewriteGuards.js'
import { stripNoSenseWeaves, stripSkillMention } from '../agents/resume/bulletEngine/jdWeaveFallback.js'
import { stripMarkdownLeak, hasMarkdownLeak, stripMarkdownFromBullets } from '../utils/markdownGuard.js'

let pass = 0, fail = 0
function check(name, fn) {
  try { fn(); pass += 1; console.log(`PASS ${name}`) } catch (e) {
    fail += 1; console.log(`FAIL ${name}: ${e.message}`)
  }
}

// ---------- evidence model: one weak signal never anchors ----------
const senseCases = [
  // [skill, original, expectedSense, why]
  ['Power Apps', 'Built Power BI (DAX, semantic models, Power Query) and Looker Studio reports around each team workflow.', false, 'shared brand token only'],
  ['risk adjustment', 'Examined policyholder churn in SQL and Tableau, identified at-risk customer segments, and informed retention efforts.', false, 'shared token only'],
  ['Machine Learning', 'Queried disbursement data in Oracle SQL, identified incorrect risk classifications, and supported corrections.', false, 'bare classification is not ML'],
  ['Machine Learning', 'Built a classification model with scikit-learn to predict churn.', true, 'model-shaped evidence anchors'],
  ['TMS', 'Client planning teams relied on Power BI and SQL dashboards to monitor OTIF, inventory turnover, and forecast accuracy.', false, 'one generic group word'],
  ['REST APIs', 'Configured SAP modules for clients, translating business requirements into system design decisions.', false, 'adjacent label is weak evidence'],
  ['Data Security', 'Designed dimensional data models and maintained ETL pipelines for audit-ready reporting.', false, 'audit-ready is not data security'],
  ['ERP implementation', 'Built a unified Snowflake data model connecting ERP and WMS sources for monthly S&OP reviews.', false, 'connecting sources is not implementing'],
  ['Inventory Management', 'Gathered stakeholder requirements and crafted Power BI dashboards for 15+ KPIs used by 40+ users.', false, 'no inventory work in bullet'],
  ['KPI Definition', 'Built Power BI and Tableau dashboards showing revenue and operational KPIs from dimensional datasets.', true, 'token + group evidence'],
  ['Query Optimization', 'Query 10M+ row tables on AWS and tune slow SQL CTEs to roughly halve run times.', true, 'token + weak group evidence'],
  ['Demand Forecasting', 'Queried supply chain data in SQL to support demand planning cycles.', true, 'shared-token group hit is strong'],
  ['CRM', 'Owned pipeline hygiene and territory reporting for the sales team.', true, 'two weak hits anchor a generic label'],
  ['JPA', 'Designing React proof-of-concepts on Spring Boot and PostgreSQL microservices.', true, 'named mechanism anchors'],
  ['Secure development', 'Securing CMS microservices with Spring Security and JWT authentication.', true, 'named mechanism anchors'],
  ['Advanced SQL Queries', 'Write SQL queries (T-SQL, stored procedures) and use Python for recurring reporting.', true, 'two distinct tokens'],
  ['Data Visualization', 'Automate weekly supply chain reporting with Python, SQL and Airflow, freeing analyst hours.', false, 'reporting alone is not visualization'],
  ['Data Visualization', 'Built dashboards and charts in Excel for weekly reporting to leadership.', true, 'two weak group hits anchor'],
]
for (const [skill, original, expected, why] of senseCases) {
  check(`sense ${skill}: ${why}`, () => {
    assert.equal(skillSense(skill, original).sense, expected,
      JSON.stringify(skillSense(skill, original)))
    // Brief guard and ship gate share the evidence model: a false
    // weave must not read sense in one and no-sense in the other
    // for these evidence shapes (group vocab may differ in score,
    // never in the strip/keep verdict here).
    assert.equal(guardScore(skill, original).score >= 2, expected,
      `guard ${JSON.stringify(guardScore(skill, original))}`)
  })
}

// ---------- strip: declared, undeclared, subject fragment ----------
check('declared false weave clause strips, declaration removed', () => {
  const { bullets, stripped } = stripNoSenseWeaves([{
    bulletId: 'b1', original: 'Built Power BI reports around each team workflow.',
    rewritten: 'Build Power BI reports aligned to each team workflow, including power apps as part of this work.',
    addedKeywords: ['Power Apps'], wovenMissingSkills: ['Power Apps'],
  }])
  assert.equal(stripped.length, 1)
  assert.ok(!/power apps/i.test(bullets[0].rewritten), bullets[0].rewritten)
  assert.deepEqual(bullets[0].addedKeywords, [])
})
check('undeclared tacked clause strips (using X at bullet end)', () => {
  const { bullets, stripped } = stripNoSenseWeaves([{
    bulletId: 'b2', original: 'Gathered stakeholder requirements and crafted Power BI dashboards for 15+ KPIs.',
    rewritten: 'Gather stakeholder requirements and craft Power BI dashboards for 15+ KPIs, now used by 40+ users, using Inventory Management.',
    addedKeywords: [],
  }])
  assert.equal(stripped.length, 1)
  assert.equal(stripped[0].undeclared, true)
  assert.ok(!/inventory management/i.test(bullets[0].rewritten), bullets[0].rewritten)
  assert.ok(/40\+ users\.$/.test(bullets[0].rewritten), bullets[0].rewritten)
})
check('anchored tacked clause is untouched', () => {
  const { bullets, stripped } = stripNoSenseWeaves([{
    bulletId: 'b3', original: 'Securing CMS microservices with Spring Security and JWT authentication.',
    rewritten: 'Secure CMS microservices with Spring Security and JWT authentication, including secure development as part of this work.',
    addedKeywords: ['Secure development'],
  }])
  assert.equal(stripped.length, 0)
  assert.ok(/secure development/i.test(bullets[0].rewritten))
})
check('candidate-own skill in tacked clause is untouched', () => {
  const { stripped } = stripNoSenseWeaves([{
    bulletId: 'b4', original: 'Automated reporting with Python and SQL for finance.',
    rewritten: 'Automate reporting for finance, using Python.',
    addedKeywords: [],
  }])
  assert.equal(stripped.length, 0)
})
check('sentence-subject false weave reverts to original, no fragment', () => {
  const original = 'Configured SAP modules for clients, translating business requirements into system design decisions.'
  const { bullets, stripped } = stripNoSenseWeaves([{
    bulletId: 'b5', original,
    rewritten: 'Configure SAP modules for clients, translating business requirements into system design decisions; REST APIs enable seamless integration across supply-chain functions.',
    addedKeywords: ['REST APIs'],
  }])
  assert.equal(stripped.length, 1)
  assert.equal(stripped[0].method, 'reverted_to_original')
  assert.equal(bullets[0].rewritten, original)
  assert.equal(stripSkillMention('Built APIs; GraphQL powers the gateway.', 'GraphQL'), null)
})
check('verb-object false weave reverts, no embed-for garble', () => {
  const original = 'Automate weekly supply chain reporting with Python, SQL and Airflow, freeing up about 15 analyst hours a week.'
  const { bullets, stripped } = stripNoSenseWeaves([{
    bulletId: 'b6', original,
    rewritten: 'Automate weekly reporting with Python, SQL and Airflow, freeing ~15 analyst hours weekly; embed Data Visualization for stakeholder insight.',
    addedKeywords: ['Data Visualization'],
  }])
  assert.equal(stripped.length, 1)
  assert.equal(bullets[0].rewritten, original)
})
check('list-form strip still cuts cleanly', () => {
  const out = stripSkillMention('Built services with React, GraphQL, and Node for clients.', 'GraphQL')
  assert.ok(out && !/graphql/i.test(out), String(out))
})

// ---------- markdown guard ----------
const mdCases = [
  ['Built * Power BI* (DAX) and * Tableau* dashboards.', 'Built Power BI (DAX) and Tableau dashboards.'],
  ['Write * T-SQL* stored procedures and run * Python* scripts.', 'Write T-SQL stored procedures and run Python scripts.'],
  ['**SQL** and __Python__ and `dbt` and ~~old~~ work', 'SQL and Python and dbt and old work'],
  ['5 * 3 = 15 and a*b and 10M+ rows, C#/.NET, added_keywords', '5 * 3 = 15 and a*b and 10M+ rows, C#/.NET, added_keywords'],
  ['## Experience', 'Experience'],
  ['[LinkedIn](https://linkedin.com/in/x) profile', 'LinkedIn (https://linkedin.com/in/x) profile'],
  ['Cut time by 40% *roughly* half', 'Cut time by 40% roughly half'],
  ['snake_case_name and _italic_ word', 'snake_case_name and italic word'],
  ['- Built dashboards for finance', 'Built dashboards for finance'],
]
for (const [input, expected] of mdCases) {
  check(`markdown: ${input.slice(0, 42)}`, () => {
    assert.equal(stripMarkdownLeak(input), expected)
    assert.equal(stripMarkdownLeak(expected), expected, 'idempotent')
    assert.equal(hasMarkdownLeak(input), input !== expected)
  })
}
check('markdown strip syncs every shipped alias', () => {
  const { bullets, stripped } = stripMarkdownFromBullets([{
    bulletId: 'm1', original: 'Built Power BI dashboards.',
    rewritten: 'Built * Power BI* dashboards.', proposedRewrite: 'Built * Power BI* dashboards.',
    rewrite: 'Built * Power BI* dashboards.', improved: 'Built * Power BI* dashboards.',
  }])
  assert.equal(stripped.length, 1)
  for (const f of ['rewritten', 'proposedRewrite', 'rewrite', 'improved',
    'rewrittenText', 'readyToUseRewrite']) {
    assert.ok(!bullets[0][f].includes('*'), `${f}: ${bullets[0][f]}`)
  }
  assert.equal(bullets[0].original, 'Built Power BI dashboards.')
})

// ---------- stub replay: six resumes, shipped reports ----------
const home = os.homedir()
const reportPaths = [
  ...['darshan', 'deepanjan', 'haswanth', 'sahil', 'sanjana']
    .map((n) => path.join(home, 'workspace/your_files/five-resume-verify-28dec', n, 'report.json')),
  path.join(home, 'workspace/your_files/alekya-gptoss-verify13-28dec/report.json'),
  path.join(home, 'workspace/your_files/alekya-gptoss-verify14-28dec/report.json'),
]
// Skills the verify comparison named false/tacked, per report dir.
const mustStrip = {
  darshan: ['ERP implementation', 'REST APIs', 'TMS', 'Requirements Gathering'],
  deepanjan: ['Data Security', 'Power Apps', 'Requirements Gathering'],
  haswanth: ['Data Visualization', 'Inventory Management'],
  sahil: ['risk adjustment', 'Machine Learning'],
  sanjana: [],
  'alekya-gptoss-verify13-28dec': [],
  'alekya-gptoss-verify14-28dec': [],
}
const mustKeep = {
  darshan: ['Demand Forecasting', 'Production Planning (PP)'],
  deepanjan: ['KPI Definition'],
  haswanth: ['Query Optimization'],
  sahil: ['Data Governance', 'Data Integration'],
  sanjana: ['Advanced SQL Queries'],
  'alekya-gptoss-verify13-28dec': ['Secure development', 'JPA', 'React.js 19', 'Frameworks', 'Schema design', 'Observability'],
  'alekya-gptoss-verify14-28dec': ['Secure development', 'Frameworks', 'JPA', 'React.js 19', 'Schema design', 'Observability'],
}
for (const reportPath of reportPaths) {
  const name = path.basename(path.dirname(reportPath))
  check(`replay ${name}: false weave + markdown stripped, anchored kept`, () => {
    assert.ok(fs.existsSync(reportPath), `fixture missing: ${reportPath}`)
    const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'))
    const input = (report.bulletRewrites || []).map((b) => ({ ...b }))
    assert.ok(input.length > 0, 'no bulletRewrites in report')
    const md = stripMarkdownFromBullets(input)
    const { bullets, stripped } = stripNoSenseWeaves(md.bullets)
    const shippedText = bullets.map((b) => b.rewritten || '').join('\n')
    for (const skill of mustStrip[name] || []) {
      assert.ok(stripped.some((x) => x.skill.toLowerCase() === skill.toLowerCase()),
        `${skill} not stripped; stripped=${stripped.map((x) => x.skill).join(', ')}`)
      assert.ok(!bullets.some((b) => (b.addedKeywords || [])
        .some((k) => k.toLowerCase() === skill.toLowerCase())),
        `${skill} still declared`)
    }
    for (const skill of mustKeep[name] || []) {
      assert.ok(bullets.some((b) => (b.addedKeywords || [])
        .some((k) => k.toLowerCase() === skill.toLowerCase())
        && (b.rewritten || '').toLowerCase().includes(skill.toLowerCase().split(' (')[0])),
        `${skill} anchored weave lost`)
    }
    assert.ok(!hasMarkdownLeak(shippedText), `markdown still shipped:\n${shippedText}`)
    assert.ok(bullets.every((b) => (b.rewritten || '').trim().length > 0),
      'empty rewrite after strip')
    console.log(`  ${name}: bullets=${bullets.length} stripped=[${stripped.map((x) => x.skill).join(', ')}] markdownBullets=${md.stripped.length}`)
  })
}

console.log(`\n${pass} pass, ${fail} fail`)
process.exit(fail ? 1 : 0)
