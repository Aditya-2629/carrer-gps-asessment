/**
 * Padding-guard suite (STUB llmGenerate — no live call).
 * Run: node backend/tests/verify_padding_guard.js
 *
 * v8 / D (23 Dec 2026): blind review of C caught woven labels as
 * visible keyword padding ("applying statistics to ...", "using data
 * modeling plus ...", "Power BI data visualization dashboards"), an
 * absolute claim ("bad data stopped reaching reports"), awkward
 * absorber phrasing, and the Pivot Tables self-contradiction. Code
 * now rejects padding in the weaver (revert + coverage retry) and
 * holds it back at the DOCX gate; trim softens absolutes as a safety
 * net; non-round suggested fractions ("by about a third", "1 in 4")
 * count against the metric cap instead of bypassing it.
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  detectPaddingPhrases, detectClaimQualityIssues, paddingIssuesFor,
} from '../agents/resume/bulletEngine/paddingGuard.js'
import {
  resultClaimTokensIn, declaredResultClaim, suggestedMetricPolicyViolations,
} from '../agents/resume/bulletEngine/metricLadder.js'
import {
  batchWeaveBulletsWithLLM, BULLET_REWRITE_CACHE, BATCH_WEAVER_SYSTEM_PROMPT,
} from '../agents/resume/market/smartKeywordWeaver.js'
import { gateBulletsForDocx } from '../services/confirmationRecord.js'
import { trimResumeForDensity } from '../services/resumeTrim.js'
import { auditBullet } from '../services/bulletStrength.js'

let passed = 0
let failed = 0
function check(name, fn) {
  try { fn(); passed += 1; console.log(`  PASS ${name}`) } catch (err) {
    failed += 1; console.log(`  FAIL ${name}: ${err.message}`)
  }
}
async function checkAsync(name, fn) {
  BULLET_REWRITE_CACHE.clear()
  try { await fn(); passed += 1; console.log(`  PASS ${name}`) } catch (err) {
    failed += 1; console.log(`  FAIL ${name}: ${err.message}`)
  }
}
const stub = (rewrittenBullets) => ({
  text: JSON.stringify({ rewrittenBullets }), provider: 'stub', actualModel: 'stub',
})

console.log('== padding guard (v8) ==')

check('three C padding phrases detected', () => {
  assert.ok(detectPaddingPhrases(
    'Forecast demand in Python, applying statistics to improve accuracy by 22%.',
    ['Statistics']).length > 0)
  assert.ok(detectPaddingPhrases(
    'Consolidate sources into Snowflake, using data modeling plus reconciliation tests.',
    ['Data Modeling']).length > 0)
  assert.ok(detectPaddingPhrases(
    'Build Power BI data visualization dashboards for 40+ users.',
    ['Data Visualization']).length > 0)
})

check('natural label use passes', () => {
  for (const t of [
    'Own data modeling for a Snowflake star schema built with dbt from 6+ source systems.',
    'Automated weekly reporting (Python, SQL, Airflow), freeing about 15 analyst hours a week.',
    'Forecast demand in Python with regression, ARIMA and exponential smoothing; accuracy improved by 22%.',
    'Trained machine learning models in Scikit-learn to rank demand scenarios.',
    'Built a generative AI pipeline over clinical notes using RAG and FAISS.',
    'Built Power BI dashboards around planning-stakeholder requirements: 15+ KPIs for 40+ users.',
  ]) assert.equal(detectPaddingPhrases(t).length, 0, t)
})

check('absolute + awkward phrasing detected, softened forms pass', () => {
  assert.ok(detectClaimQualityIssues(
    'Added checks so bad data stopped reaching reports.').length > 0)
  assert.ok(detectClaimQualityIssues(
    'Dashboards for 40+ users, absorbing routine ad hoc report requests.').length > 0)
  assert.equal(detectClaimQualityIssues(
    'Flagging roughly 6-8 bad extracts a month before they reached reports.').length, 0)
})

check('brief bans padding constructions by example', () => {
  assert.match(BATCH_WEAVER_SYSTEM_PROMPT, /applying\/harnessing\/drawing on/)
  assert.match(BATCH_WEAVER_SYSTEM_PROMPT, /Power BI data visualization dashboards/)
  assert.match(BATCH_WEAVER_SYSTEM_PROMPT, /NO KEYWORD PADDING/)
})

check('a-third is a counted 33% result claim; half counted once', () => {
  const third = resultClaimTokensIn('cutting routine ad hoc requests by about a third')
  assert.equal(third.length, 1)
  assert.equal(third[0].value, 33)
  assert.equal(declaredResultClaim('about a third',
    'cutting requests by about a third')?.value, 33)
  assert.equal(resultClaimTokensIn('cutting manual effort by about half').length, 1)
})

check('ratio 1 in 4 down-to is 75% and size-blocked as suggested', () => {
  const ratio = resultClaimTokensIn('requests down to roughly 1 in 4 of earlier volume')
  assert.equal(ratio[0]?.value, 75)
  const violations = suggestedMetricPolicyViolations({
    declaredMetrics: ['1 in 4'],
    rewrittenText: 'requests down to roughly 1 in 4 of earlier volume',
    bullet: { metricBasis: 'Dashboards answered the routine questions stakeholders used to ask directly.' },
  })
  assert.equal(violations[0]?.reason, 'suggested_metric_too_large')
})

await checkAsync('weaver: padded rewrite reverts to original (skills-row label, no literal retry)', async () => {
  const experiences = [{
    company: 'SampleCorp', role: 'Data Analyst', duration: 'Jan 2021 - Present',
    bullets: ['Develop demand forecasting models using regression and ARIMA in Python, improving accuracy by 22%.'],
  }]
  let calls = 0
  const llmGenerate = async () => {
    calls += 1
    return stub([{
      bulletId: 'exp_001_b01', wovenSkills: ['Statistics'], addedMetrics: [],
      rewrittenText: 'Forecast demand in Python with regression and ARIMA, applying statistics to improve accuracy by 22%.',
    }])
  }
  const out = await batchWeaveBulletsWithLLM({
    experiences, projects: [], targetSkills: ['Statistics'],
    targetRole: 'Data Analyst', llmGenerate,
  })
  const text = out.tailoredExperiences[0].bullets[0].text || out.tailoredExperiences[0].bullets[0]
  assert.equal(calls, 1, 'skills-row label needs no literal coverage retry')
  assert.doesNotMatch(text, /applying statistics to/)
  assert.match(text, /Develop demand forecasting models/)
  assert.deepEqual(out.weaveQualityGate.skillsRowLabels, ['Statistics'])
  assert.ok(out.weaveQualityGate.revertedBullets.length > 0)
})

check('gate: padded rewrite held back with disclosure', () => {
  const gate = gateBulletsForDocx([{
    bulletId: 'exp_001_b01',
    original: 'Develop demand forecasting models using regression and ARIMA in Python, improving accuracy by 22%.',
    rewrittenText: 'Forecast demand in Python, applying statistics to improve accuracy by 22%.',
    addedKeywords: ['Statistics'], addedMetrics: [],
  }], { jdKeywords: [{ keyword: 'Statistics', count: 9 }] })
  assert.ok((gate.blockedSenseless || []).some(
    (b) => b.reason === 'keyword_padding_blocked'), JSON.stringify(gate.blockedSenseless))
})

check('trim: absolute, Pivot contradiction, absorbing softened; filler semantic drop', () => {
  const { resume, dropped } = trimResumeForDensity({
    headline: 'Data Analyst | Supply Chain',
    experiences: [{
      company: 'KPIT',
      bullets: [
        'Added validation checks at the source so bad data stopped reaching reports, and traced issues to root cause.',
        'Moved teams off static spreadsheets onto automated Power BI reports and Excel Pivot Tables, giving 25+ users self-service access.',
        'Automated recurring enterprise reporting with Python and SQL workflows, streamlining recurring enterprise reporting for teams.',
      ],
    }],
    projects: [{
      title: 'Demand',
      bullets: ['Shared demand drivers through Matplotlib charts, presenting drivers and recommendations in Excel.'],
    }],
  }, { targetDomain: 'supply chain' })
  const texts = resume.experiences[0].bullets.map((b) => b.text || b).join('\n')
  assert.doesNotMatch(texts, /stopped reaching/)
  assert.match(texts, /flagged before they reached reports/)
  assert.doesNotMatch(texts, /off static spreadsheets onto/)
  assert.match(texts, /[Rr]eplaced static spreadsheet packs with/)
  assert.ok(dropped.length >= 2, JSON.stringify(dropped))
})

check('bullet audit: padded bullet harmful even with metric', () => {
  const row = auditBullet(
    'Forecast demand for 1,500+ SKUs in Python, applying statistics to improve accuracy by 22%.')
  assert.equal(row.verdict, 'harmful')
})

check('renderer: claimed skills wall mein sab rahen (guard change), small list untouched', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'padding-skills-'))
  const wall = {
    candidate_name: 'Sample', headline: 'Data Analyst',
    summary: 'Data Analyst.',
    experiences: [{
      company: 'PwC', role: 'Data Analyst', duration: '2025 - Present',
      bullets: ['Own data modeling for a Snowflake star schema with dbt and SQL in Python.'],
    }],
    skills: [
      ...Array.from({ length: 20 }, (_, i) => ({
        name: `Unsupported Tool ${i}`, category: 'Tools',
      })),
      { name: 'Data Modeling', category: 'Data Engineering & Cloud' },
      { name: 'Snowflake', category: 'Data Engineering & Cloud' },
      { name: 'dbt', category: 'Data Engineering & Cloud' },
      { name: 'SQL', category: 'Programming & Databases' },
      { name: 'Python', category: 'Programming & Databases' },
      { name: 'Matplotlib', category: 'BI & Reporting' },
      { name: 'Streamlit', category: 'AI (Project)' },
    ],
  }
  const inPath = path.join(dir, 'in.json')
  const outPath = path.join(dir, 'out.docx')
  fs.writeFileSync(inPath, JSON.stringify(wall))
  const stdout = execFileSync('python3', [
    new URL('../services/pythonDocxGenerator.py', import.meta.url).pathname,
    inPath, outPath,
  ], { encoding: 'utf8' })
  const report = JSON.parse(stdout.split('RENDER_REPORT ')[1])
  assert.ok(report.skillsEntriesRendered === report.skillsEntriesBefore,
    `rendered ${report.skillsEntriesRendered} of ${report.skillsEntriesBefore}`)
  assert.ok(report.skillsCharsRendered > 0)
})


// ---- critic v8/D tod-phod probes: generalized padding + claim quality ----
check('critic leak variants all detected (gerund/prep/stack/buzzword)', () => {
  for (const t of [
    'Forecast demand, harnessing statistics to improve accuracy.',
    'Forecast demand, drawing on statistics to improve accuracy.',
    'Forecast demand, leaning on statistics for accuracy.',
    'Forecast demand, tapping into statistics to improve accuracy.',
    'Forecast demand, applying statistics in regression models.',
    'Forecast demand, incorporating statistics into the forecast.',
    'Forecast demand, applying the statistics to improve accuracy.',
    'Consolidate sources, using a data modeling approach plus reconciliation tests.',
    'Automate reporting through process improvement for weekly packs.',
    'Automate reporting via process improvement across teams.',
    'Built dashboards with data visualization for planning users.',
    'Consolidate sources with data modeling and reconciliation tests.',
    'Built dashboards delivering data visualization for 40+ users.',
    'Build data visualization dashboards in Power BI for 40+ users.',
    'Lead reporting, leveraging process improvement initiatives to cut effort.',
    'Own data modeling work for a Snowflake star schema.',
    'Lead process improvement efforts for weekly reporting.',
    'Built machine learning solutions for demand scenarios.',
    'Built generative AI solutions over clinical notes.',
    'Built statistics-driven models for demand forecasting.',
    'Built statistics-based models for demand forecasting.',
  ]) assert.ok(paddingIssuesFor(t).length > 0, t)
})

check('natural bullets pass generalized guard (false-positive set)', () => {
  for (const t of [
    'Forecast demand in Python with regression, ARIMA and exponential smoothing.',
    'Automated weekly reporting (Python, SQL, Airflow), freeing about 15 analyst hours a week.',
    'Own data modeling for a Snowflake star schema built with dbt from 6+ source systems.',
    'Trained machine learning models in Scikit-learn to rank demand scenarios.',
    'Built a generative AI pipeline over clinical notes using RAG and FAISS.',
    'Built Power BI dashboards around planning-stakeholder requirements: 15+ KPIs for 40+ users.',
    'Built a generative AI Q&A pipeline over clinical notes (RAG, FAISS), grounding answers in retrieved text.',
    'Build Power BI dashboards from planning-stakeholder requirements for 40+ users.',
    'Built forecasting models in Python for 1,500+ SKUs.',
    'Added data quality checks at the source for weekly extracts.',
    'Ran requirements gathering sessions with planning stakeholders.',
  ]) assert.equal(paddingIssuesFor(t).length, 0, t)
})

check('claim-quality variants detected (eliminated entirely/error-free/absorbed)', () => {
  for (const t of [
    'Automated checks eliminated reporting errors entirely.',
    'Ensured error-free reports for weekly planning reviews.',
    'Dashboards absorbed the routine ad hoc requests from planners.',
  ]) assert.ok(detectClaimQualityIssues(t).length > 0, t)
  assert.equal(detectClaimQualityIssues(
    'Flagging roughly 6-8 bad extracts a month before they reached reports.').length, 0)
  assert.equal(detectClaimQualityIssues(
    'Eliminated duplicate rows from the weekly planning feed.').length, 0)
})

await checkAsync('weaver: harnessing variant reverts to original', async () => {
  const experiences = [{
    company: 'SampleCorp', role: 'Data Analyst', duration: 'Jan 2021 - Present',
    bullets: ['Develop demand forecasting models using regression and ARIMA in Python, improving accuracy by 22%.'],
  }]
  let calls = 0
  const llmGenerate = async () => {
    calls += 1
    return stub([{
      bulletId: 'exp_001_b01', wovenSkills: ['Statistics'], addedMetrics: [],
      rewrittenText: 'Forecast demand in Python with regression and ARIMA, harnessing statistics to improve accuracy by 22%.',
    }])
  }
  const out = await batchWeaveBulletsWithLLM({
    experiences, projects: [], targetSkills: ['Statistics'],
    targetRole: 'Data Analyst', llmGenerate,
  })
  const text = out.tailoredExperiences[0].bullets[0].text || out.tailoredExperiences[0].bullets[0]
  assert.equal(calls, 1)
  assert.doesNotMatch(text, /harnessing statistics/)
  assert.match(text, /Develop demand forecasting models/)
})

check('gate: harnessing/through variants held back with disclosure', () => {
  for (const rewrittenText of [
    'Forecast demand in Python, harnessing statistics to improve accuracy by 22%.',
    'Automate weekly reporting through process improvement for planning teams.',
  ]) {
    const gate = gateBulletsForDocx([{
      bulletId: 'exp_001_b01',
      original: 'Develop demand forecasting models using regression and ARIMA in Python, improving accuracy by 22%.',
      rewrittenText, addedKeywords: ['Statistics'], addedMetrics: [],
    }], { jdKeywords: [{ keyword: 'Statistics', count: 9 }] })
    assert.ok((gate.blockedSenseless || []).some(
      (b) => b.reason === 'keyword_padding_blocked'), rewrittenText)
    assert.ok(!gate.gatedBullets.some((b) => b.rewrittenText === rewrittenText))
  }
})


// ---- v9 / E: D blind-review awkward trio + causality + density merge ----
check('v9 awkward trio detected in any tense (grounding/lead-for/build-from)', () => {
  for (const t of [
    'Forecast demand in Python, grounding the statistics in regression, ARIMA and exponential smoothing.',
    'Grounded the statistics in regression and ARIMA models.',
    'Lead process improvement for weekly supply-chain reporting, automating it with Python.',
    'Led process improvement for weekly reporting.',
    'Build data visualization from planning-stakeholder requirements in Power BI.',
    'Built data visualization from stakeholder requirements in Power BI.',
  ]) assert.ok(paddingIssuesFor(t).length > 0, t)
})

check('v9 vague passive causality detected, plain sequence passes', () => {
  assert.ok(detectClaimQualityIssues(
    'One policy change was followed by an 8% improvement in on-time delivery.').length > 0)
  assert.equal(detectClaimQualityIssues(
    'After one policy change, on-time delivery improved by 8%.').length, 0)
})

check('brief: natural work-first examples, awkward trio banned by example', () => {
  assert.match(BATCH_WEAVER_SYSTEM_PROMPT, /Forecast demand for 1,500\+ SKUs with regression, ARIMA/)
  assert.match(BATCH_WEAVER_SYSTEM_PROMPT, /SKILLS-ROW LABELS/)
  assert.match(BATCH_WEAVER_SYSTEM_PROMPT, /Built Power BI dashboards around/)
  assert.match(BATCH_WEAVER_SYSTEM_PROMPT, /TEST-CLAIM HONESTY/)
  assert.match(BATCH_WEAVER_SYSTEM_PROMPT, /MECHANISM CLARITY/)
  assert.match(BATCH_WEAVER_SYSTEM_PROMPT, /TENSE:/)
  assert.match(BATCH_WEAVER_SYSTEM_PROMPT, /grounding\/anchoring\/rooting the statistics in/)
  assert.match(BATCH_WEAVER_SYSTEM_PROMPT, /ATTRIBUTION CONSISTENCY/)
  assert.match(BATCH_WEAVER_SYSTEM_PROMPT, /CAUSALITY CLARITY/)
})

check('trim: unlike mechanisms never merge (reporting automation vs SQL tuning/AWS)', () => {
  const { resume, merged } = trimResumeForDensity({
    headline: 'Data Analyst | Supply Chain',
    experiences: [{
      company: 'PwC',
      bullets: [
        'Forecast demand for 1,500+ SKUs in Python with regression and ARIMA; accuracy improved by 22%, helping cut excess inventory by 18%.',
        'Automate weekly reporting (Python, SQL, Airflow), freeing about 15 analyst hours a week with consistent numbers.',
        'Own data modeling for a Snowflake star schema (dbt) from 6+ source systems; reconciliation tests cut discrepancies by 40%.',
        'Tune slow SQL over 10M+ row AWS tables (S3, Athena, Redshift) with PySpark.',
        'Built Power BI dashboards around planning-stakeholder requirements: 15+ KPIs for 40+ users.',
        'Compared on-time delivery before and after a supplier lead-time policy change using t-tests in Python (SciPy); delivery improved by 8%.',
        'Run UAT and root-cause analysis, tracing 30+ anomalies to source errors; document definitions in JIRA.',
      ],
    }],
    projects: [],
  }, { targetDomain: 'supply chain' })
  const texts = resume.experiences[0].bullets.map((b) => b.text || b)
  // v10/F: SQL-tuning/AWS bullet must NOT fold into reporting
  // automation on a shared "sql" token — unlike mechanisms.
  assert.equal(texts.length, 7, JSON.stringify(texts))
  assert.equal(merged.length, 0)
  const joined = texts.join('\n')
  for (const n of ['22%', '18%', '15', '40%', '10M+', '15+', '40+', '8%', '30+']) {
    assert.ok(joined.includes(n), n)
  }
})

check('trim: like-mechanism density merge still folds, numbers preserved', () => {
  const { resume, merged } = trimResumeForDensity({
    headline: 'Data Analyst | Supply Chain',
    experiences: [{
      company: 'PwC',
      bullets: [
        'Automate weekly supply-chain reporting (Python, SQL, Airflow) for planning teams, freeing about 15 analyst hours a week.',
        'Automate daily inventory reporting extracts in Python and SQL for warehouse teams.',
        'Forecast demand for 1,500+ SKUs in Python; accuracy improved by 22%.',
        'Own data modeling for a Snowflake star schema from 6+ source systems.',
        'Built Power BI dashboards for 15+ KPIs used by 40+ users.',
        'Compared delivery before and after a policy change using t-tests; improved by 8%.',
        'Run UAT and root-cause analysis, tracing 30+ anomalies to source errors.',
      ],
    }],
    projects: [],
  }, { targetDomain: 'supply chain' })
  const texts = resume.experiences[0].bullets.map((b) => b.text || b)
  assert.equal(texts.length, 6, JSON.stringify(texts))
  assert.equal(merged.length, 1)
  assert.ok(texts.join('\n').includes('15 analyst hours'))
})

check('trim: no merge when pair would exceed 32 words or role already <=6', () => {
  const long = trimResumeForDensity({
    headline: 'Data Analyst | Supply Chain',
    experiences: [{
      company: 'PwC',
      bullets: [
        'Automate weekly supply-chain reporting with Python, SQL and Airflow across planning, inventory and delivery teams, freeing about 15 analyst hours a week with consistent numbers for every review cycle.',
        'Tune slow SQL over 10M+ row AWS tables (S3, Athena, Redshift) with PySpark.',
        'Own data modeling for a Snowflake star schema with dbt from 6+ source systems.',
        'Built Power BI dashboards around stakeholder requirements for 40+ users.',
        'Compared delivery before and after a policy change using t-tests in Python (SciPy).',
        'Run UAT and root-cause analysis on reporting issues in JIRA.',
        'Forecast demand for 1,500+ SKUs in Python with regression and ARIMA.',
      ],
    }],
    projects: [],
  }, { targetDomain: 'supply chain' })
  assert.equal(long.resume.experiences[0].bullets.length, 7)
  assert.equal(long.merged.length, 0)
})


// ---- critic v9/E synonym leaks: anchoring/own-for/design-from ----
check('critic synonym leaks detected (anchoring/rooting/basing, own/head/spearhead/oversee-for, design/produce-from)', () => {
  for (const t of [
    'Anchoring the statistics in regression models for demand.',
    'Rooting process improvement in weekly reporting data.',
    'Basing data visualization on stakeholder requirements.',
    'Own process improvement for weekly supply-chain reporting.',
    'Head process improvement for weekly reporting.',
    'Spearhead process improvement for weekly reporting.',
    'Oversee data visualization for planning users.',
    'Design data visualization from stakeholder requirements.',
    'Produce data visualization from stakeholder requirements.',
  ]) assert.ok(paddingIssuesFor(t).length > 0, t)
})

check('natural controls pass synonym guard (own activity label legal)', () => {
  for (const t of [
    'Own data modeling for a Snowflake star schema built with dbt from 6+ source systems.',
    'Own forecasting for 1,500+ SKUs across three warehouses.',
    'Built Power BI dashboards around planning-stakeholder requirements: 15+ KPIs for 40+ users.',
    'Built a generative AI Q&A pipeline over clinical notes (RAG, FAISS), grounding answers in retrieved text.',
    'Basing forecasts on historical demand and seasonality.',
    'Build Power BI dashboards from planning-stakeholder requirements for 40+ users.',
    'Forecast demand in Python with regression and ARIMA; accuracy improved by 22%.',
    'Automated weekly reporting (Python, SQL, Airflow), freeing about 15 analyst hours a week.',
  ]) assert.equal(paddingIssuesFor(t).length, 0, t)
})

check('brief bans synonym variants, own-activity carve-out stated', () => {
  assert.match(BATCH_WEAVER_SYSTEM_PROMPT, /anchoring\/rooting/)
  assert.match(BATCH_WEAVER_SYSTEM_PROMPT, /Own\/Head\/Spearhead\/Oversee/)
  assert.match(BATCH_WEAVER_SYSTEM_PROMPT, /Build\/Design\/Produce data visualization from/)
})

// ---- v10 / F: E testing trio banned, natural work-first passes ----
check('v10 forced trio detected (apply-label/appositive/tool+label)', () => {
  for (const t of [
    'Apply statistics (regression, ARIMA) to forecast demand in Python.',
    'Applied statistics to supplier lead-time decisions using t-tests.',
    'Automate weekly reporting, a process improvement freeing 15 hours a week.',
    'Design Power BI data visualization around stakeholder requirements.',
    'Built Tableau data visualization for planning users.',
  ]) assert.ok(paddingIssuesFor(t).length > 0, t)
  for (const t of [
    'Forecast demand for 1,500+ SKUs with regression, ARIMA and exponential smoothing in Python.',
    'Automated weekly reporting (Python, SQL, Airflow), freeing about 15 analyst hours a week.',
    'Built Power BI dashboards around planning-stakeholder requirements: 15+ KPIs for 40+ users.',
    'Applied machine learning models in Scikit-learn to rank demand scenarios.',
    'Trained a machine learning model, a regression baseline for demand.',
  ]) assert.equal(paddingIssuesFor(t).length, 0, t)
})

check('trim: summary repair drops unconfirmed years + bullet-repeat sentence; A/B skill renamed', () => {
  const { resume, summaryChanges } = trimResumeForDensity({
    headline: 'Data Analyst | Supply Chain',
    summary: { text: 'Data Analyst with 3+ years of experience in supply chain and enterprise reporting. Work mainly with inventory and ERP data. At PwC, forecasting models have improved accuracy by 22% and helped cut excess inventory by 18%. MS in Business Analytics (UIC).' },
    skills: [{ name: 'A/B & Hypothesis Testing', category: 'Analytics' }],
    experiences: [
      { company: 'PwC', role: 'Data Analyst', duration: 'Aug 2025 - Present',
        bullets: ['Forecast demand; accuracy improved by 22%, helping cut excess inventory by 18%.'] },
      { company: 'Shure', role: 'Data Analyst', duration: 'Jul 2024 - May 2025',
        bullets: ['Compared delivery before and after a change using t-tests in Python.'] },
    ],
    education: [{ school: 'UIC', degree: 'MS', dates: 'Aug 2023 – May 2025' }],
    projects: [],
  }, { targetDomain: 'supply chain' })
  assert.match(resume.summary.text, /^Data Analyst focused on supply chain/)
  assert.doesNotMatch(resume.summary.text, /3\+ years|have improved|22%/)
  assert.equal(resume.skills[0].name, 'Hypothesis Testing')
  assert.ok(summaryChanges.length >= 3)
})

console.log(`\n${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)
