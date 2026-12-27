// Tod-phod: chief-critic faults 1/2/3/5 fix, 28 Dec 2026, zero paid,
// no generation. Exact probe shapes from overnight-chief-critic-28dec.md.
import { applyWritingQualityToBullets, weaveDeclaredMetrics, ensureSummaryResultMetric, repairWritingGrammar } from '../agents/resume/validation/writingQuality28Dec.js'
import { weaveMetrics } from '../utils/adminUpdatedResume.js'
import { readFileSync } from 'node:fs'
let pass = 0, total = 0
const ck = (n, c) => { total++; if (c) { pass++; console.log('PASS', n) } else console.log('FAIL', n) }
const B = (id, original, rewritten, extra = {}) => ({ bulletId: id, original, rewritten, section: 'experience', ...extra })
const one = (b) => applyWritingQualityToBullets([b]).bullets[0].rewritten

// Fault 2: ownership upgrade revert
ck('Worked on NOT upgraded to Delivered', one(B('o1', 'Worked on migration to Snowflake', 'Worked on migration to Snowflake for finance reporting')).startsWith('Worked on'))
ck('Responsible for NOT upgraded to Owned', one(B('o2', 'Responsible for weekly reporting', 'Responsible for weekly reporting to finance stakeholders')).startsWith('Responsible for'))
ck('Assisted same-ownership Supported kept', one(B('o3', 'Assisted consultants with UAT', 'Assisted consultants with UAT and defect triage')).startsWith('Supported'))

// Fault 3.1: metric weave number+context match
const falseMatch = weaveDeclaredMetrics({ rewritten: 'Cut report time by 40% for the finance team', addedMetrics: ['40% churn reduction'] })
ck('number-only false match woven for real', falseMatch.woven.length === 1 && falseMatch.text.includes('40% churn reduction'))
const trueMatch = weaveDeclaredMetrics({ rewritten: 'Reduced churn by 40% across returning cohorts', addedMetrics: ['40% churn reduction'] })
ck('number+context true match not duplicated', trueMatch.woven.length === 0)
const unitMiss = weaveDeclaredMetrics({ rewritten: 'Handled 40 tickets daily for support', addedMetrics: ['40% churn reduction'] })
ck('bare number without % unit not woven-match', unitMiss.woven.length === 1)
const exact = weaveDeclaredMetrics({ rewritten: 'Built RAG chatbot covering 1,000+ document chunks', addedMetrics: ['1,000+ document chunks'] })
ck('exact metric in text not duplicated', exact.woven.length === 0)

// Fault 3.2: senseless fallback attachment
const multi = weaveDeclaredMetrics({ rewritten: 'Built dashboard for finance reporting', addedMetrics: ['3x faster queries', '2 senior analysts'] })
ck('no reaching-chain senseless fallback', !multi.text.includes('reaching') && multi.text.includes('3x faster queries') && multi.text.includes('2 senior analysts'))
ck('multi metric one with-clause', (multi.text.match(/with /g) || []).length === 1 && multi.text.includes('and 2 senior analysts'))
const single = weaveDeclaredMetrics({ rewritten: 'Built dashboard for finance reporting', addedMetrics: ['3x faster queries'] })
ck('single unmatched metric neutral with', single.text.includes(', with 3x faster queries.'))
const clearFit = weaveDeclaredMetrics({ rewritten: 'Developed dashboard surfacing usage', addedMetrics: ['20 dashboard views'] })
ck('clear-fit verb attachment kept', clearFit.text.includes('surfacing 20 dashboard views'))

ck('admin preview weave no reaching-chain', !weaveMetrics('Built dashboard.', ['3x faster queries', '2 senior analysts']).includes('reaching'))
ck('admin preview weave users reaching kept', weaveMetrics('Cut page-load times.', ['35K+ users']).includes(', reaching 35K+ users.'))

// Fault 3.3: summary clause never cut mid-sentence
const sum = ensureSummaryResultMetric(
  'Data analyst with SQL and Power BI depth across finance reporting.',
  [{ text: 'Led the migration of the legacy reporting platform to Snowflake during the 2025 rollout, cutting query time by 40% across finance teams' }],
  'old summary')
ck('summary clause complete, no dangling year', sum.changed && sum.summary.includes('40%') && !/during the 2025\.?$/.test(sum.summary.trim()))
const sumLong = ensureSummaryResultMetric(
  'Supply chain consultant with SAP depth.',
  [{ text: 'Cut manual reporting time by about 60% with Power BI dashboards for procurement' }],
  'old')
ck('summary metric clause intact', sumLong.changed && sumLong.summary.includes('60%'))

// Fault 3 plus: modeled verb kept, fragment false-positive
ck('Data modeled verb kept + capital', repairWritingGrammar('data modeled in Snowflake cut query time for finance') === 'Data modeled in Snowflake cut query time for finance')
ck('analytics modeled noun fixed', repairWritingGrammar('Developed a centralized analytics modeled linking SCM data').includes('analytics model linking'))
ck('short complete bullet not fragment', one(B('f1', 'Managed a small team', 'Led team of 5.', { addedMetrics: [] })) === 'Led team of 5.')
const shortMetric = one(B('f2', 'Managed a small team', 'Led team of 5.', { addedMetrics: ['3 regions'] }))
ck('short bullet keeps rewrite + metric woven', shortMetric.startsWith('Led team of 5') && shortMetric.includes('3 regions'))
ck('orphan noun tail still fragment->original', one(B('f3', 'Built supplier OTIF metrics in Tableau for the procurement team', 'supplier OTIF metrics in Tableau for the procurement team.')).startsWith('Built supplier OTIF'))
ck('lowercase complete bullet kept + capital', one(B('f4', 'Modeled data in Snowflake', 'data modeled in Snowflake for finance reporting')).startsWith('Data modeled'))

// Fault 1: D rebase preserves B writing lane (source wiring)
const writer = readFileSync(new URL('../agents/resume/synthesis/fullResumeRewrite.js', import.meta.url), 'utf8')
ck('B writing lane import present', writer.includes("from '../validation/writingQuality28Dec.js'"))
ck('B writing lane wired in guards', writer.includes('applyWritingQualityToBullets(refinedBullets)'))
ck('B prompt rule + cert bold + summary wired', writer.includes('WRITING_RULE_28DEC') && writer.includes('stripCertificationBold(canonSection') && writer.includes('ensureSummaryResultMetric'))
ck('D qualityGateLog wiring present', writer.includes("from '../../../utils/qualityGateLog.js'") && writer.includes('codeErrorReasons') && writer.includes('formatShipGateReasons'))
const qa = readFileSync(new URL('../agents/resume/validation/resumeQaCritic.js', import.meta.url), 'utf8')
ck('D QA critic exact reasons wired', qa.includes('qualityGateLog.js') && qa.includes('codeErrorReasons'))

// Fault 5 backend: clamp + ratio wiring (behaviour in admin test;
// backend module import chain needs repo utils, source-asserted here)
const v2 = readFileSync(new URL('../services/adminV2View.js', import.meta.url), 'utf8')
ck('backend ATS clamp+ratio', v2.includes('normalizePctOf') && v2.includes('matchRate') && v2.includes('Math.min(100, Math.max(0'))
ck('backend LinkedIn clamp', v2.includes('clampScore100Of(la.score)'))
const ctrl = readFileSync(new URL('../controllers/adminLeadController.js', import.meta.url), 'utf8')
ck('controller LinkedIn clamp', ctrl.includes('const linkedinScore = clampScore100Of(la.score)'))

console.log(`\n${pass}/${total} = ${Math.round(100 * pass / total)}% PASS (referent ${total} checks)`)
process.exit(pass === total ? 0 : 1)
