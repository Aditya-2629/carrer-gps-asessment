/**
 * Alekya-benchmark emphasis suite (Aditya, 23 Dec 2026).
 * Run: node backend/tests/verify_emphasis_bolding.js
 *
 * Bolding ON: every bullet/summary bolds connection words answering
 * a recruiter scan question (which standard, what scale, which
 * tool, what result, for whom) — tools/skills from the candidate's
 * own list, scale numbers, % results, named systems. Verbs/filler
 * never bold; explicit model spans are type-validated at render.
 * Alekya counts (~4.3 spans/bullet, ~19% words) are measurement
 * only, never a quota to force. Anti-overbold caps (blind re-test
 * 'over-bold'; Sahil 'heavy bolding competes with itself') are the
 * locked renderer contract, reconciled overnight round 2: max
 * 2 spans/bullet, <=18% of bullet chars (% result phrase may
 * exceed alone, then blocks further spans), max 60/doc — Python
 * fallback AND JS primary renderer. Expectations below assert the
 * capped sparse output, not the pre-cap 4-span output. Dense categorized skills wall
 * retained. Python renderer end-to-end; JS static contract;
 * weaver STUB llm. SAMPLE fictional data.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import {
  batchWeaveBulletsWithLLM,
  validateEmphasisSpans,
  BATCH_WEAVER_SYSTEM_PROMPT,
  BULLET_REWRITE_CACHE,
} from '../agents/resume/market/smartKeywordWeaver.js'

let passed = 0
let failed = 0
const failures = []
function check(name, fn) {
  try { fn(); passed += 1; console.log(`  PASS ${name}`) } catch (err) {
    failed += 1; failures.push(`${name}: ${err.message}`); console.log(`  FAIL ${name}: ${err.message}`)
  }
}
async function checkAsync(name, fn) {
  BULLET_REWRITE_CACHE.clear()
  try { await fn(); passed += 1; console.log(`  PASS ${name}`) } catch (err) {
    failed += 1; failures.push(`${name}: ${err.message}`); console.log(`  FAIL ${name}: ${err.message}`)
  }
}

function renderViaPython(resume) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'emphasis-'))
  const inPath = path.join(tmp, 'in.json')
  const outPath = path.join(tmp, 'out.docx')
  fs.writeFileSync(inPath, JSON.stringify(resume))
  const stdout = execFileSync('python3',
    [new URL('../services/pythonDocxGenerator.py', import.meta.url).pathname, inPath, outPath],
    { encoding: 'utf8' })
  const report = JSON.parse(stdout.split('RENDER_REPORT ')[1])
  const paras = JSON.parse(execFileSync('python3', ['-c',
    'import docx,sys,json; print(json.dumps([{"text":p.text,"runs":[{"text":r.text,"bold":bool(r.bold)} for r in p.runs]} for p in docx.Document(sys.argv[1]).paragraphs]))',
    outPath], { encoding: 'utf8' }))
  return { report, paras }
}
const boldRunsOf = (paras, needle) => {
  const para = paras.find((p) => p.text.includes(needle))
  assert.ok(para, `paragraph containing "${needle}" not found`)
  return para.runs.filter((r) => r.bold).map((r) => r.text)
}

const FIXTURE = {
  candidate_name: 'Sample Candidate',
  target_role: 'Data Analyst',
  contact: { email: 'sample@example.com', location: 'Chicago, IL' },
  summary: 'Data Analyst with **SQL** and Power BI experience improving reporting accuracy by 45% for operations stakeholders.',
  skills: [
    { name: 'SQL', category: 'Languages' },
    { name: 'Python', category: 'Languages' },
    { name: 'SQL (CTEs, Window Functions)', category: 'Data & Analytics' },
    { name: 'Excel', category: 'Tools' },
    { name: 'Advanced Excel', category: 'Data & Analytics' },
    { name: 'Agile', category: 'Ways of Working' },
    { name: 'Agile/Scrum', category: 'Ways of Working' },
    { name: 'Power BI', category: 'BI & Reporting' },
    { name: 'Power BI', category: 'Data & Analytics' },
    { name: 'Tableau', category: 'BI & Reporting' },
    { name: 'Forecasting', category: 'Analytics' },
    { name: 'Snowflake', category: 'Data Engineering & Cloud' },
    { name: 'Git', category: 'Tools & Practices' },
    { name: 'RAG', category: 'AI (Project)' },
    'Process Improvement', 'Statistics', 'Data Modeling',
    'Data Visualization', 'Machine Learning', 'Generative AI',
  ],
  experiences: [{
    role: 'Data Analyst', company: 'SampleCorp', location: 'Chicago, IL',
    duration: 'Jan 2022 - Present',
    bullets: [
      // Tools only, no % result hogging the ratio budget -> tools bold.
      'Built SQL and Power BI reports for operations stakeholders across regional warehouses.',
      // Regex bait (tools + metrics + money), NO spans -> result wins caps.
      'Built SQL and Power BI reports cutting manual effort by 45% and saving 10 hours weekly across $2M inventory operations for stakeholders.',
      // 3 valid spans -> max 2 bold.
      {
        text: 'Automated weekly reporting for regional operations teams, reducing manual reconciliation effort by 38% across 4 warehouses and eliminating month-end reporting delays for finance stakeholders.',
        emphasisSpans: ['effort by 38%', 'across 4 warehouses', 'month-end reporting delays'],
      },
      // Repeat of an already-bolded span text -> plain (first wins).
      {
        text: 'Standardized dashboard definitions for operations leaders, reducing manual reconciliation effort by 38% across regional distribution centers during quarterly planning cycles.',
        emphasisSpans: ['effort by 38%'],
      },
      // Overlong span (>60 chars) -> dropped, bullet plain.
      {
        text: 'Rebuilt reconciliation checks for finance operations, eliminating recurring month-end reconciliation discrepancies across regional ledgers and shortening close cycles for accounting teams.',
        emphasisSpans: ['eliminating recurring month-end reconciliation discrepancies across'],
      },
      // **markers** only, 3 marked -> first 2 bold within caps, markers stripped.
      'Led **weekly forecast reviews** for supply planners across four regional distribution centers, improving forecast accuracy and **fewer stockouts** during **peak demand periods** each quarter.',
      // Explicit spans win over **markers**; markers strip plain.
      {
        text: 'Partnered with **warehouse managers** on replenishment rules, reducing emergency transfers between regional distribution centers during seasonal demand surges.',
        emphasisSpans: ['reducing emergency transfers'],
      },
      // Non-substring span -> dropped, bullet still renders plain.
      {
        text: 'Documented metric definitions and data quality checks for analytics consumers across finance, operations, and supply chain teams.',
        emphasisSpans: ['saving 99% of manual effort'],
      },
    ],
  }],
  education: [{ school: 'Sample University', degree: 'BS Analytics', dates: '2018 - 2022' }],
}

console.log('== emphasis bolding: python renderer (fixture DOCX) ==')
const { report, paras } = renderViaPython(structuredClone(FIXTURE))
const allText = paras.map((p) => p.text).join('\n')

check('anti-overbold caps: % result phrase wins, tools/scale dropped by 2-span/18% caps', () => {
  // WHY chain: result phrase poora bold, sirf % nahi. Result span
  // (27 chars) exceeds the 18% ratio budget alone (allowed), so
  // SQL/Power BI/10 hours must NOT also bold — sparse, not quota.
  const runs = boldRunsOf(paras, 'cutting manual effort by 45%')
  assert.deepEqual(runs, ['cutting manual effort by 45%'])
  assert.ok(runs.length <= 2)
})

check('connection tools bold when no % result hogs the ratio budget', () => {
  assert.deepEqual(boldRunsOf(paras, 'across regional warehouses'),
    ['SQL', 'Power BI'])
})

check('model emphasisSpans union, still under anti-overbold caps', () => {
  // Auto result phrase (43 chars) absorbs the model span and
  // exceeds the 18% budget alone; 'across 4 warehouses' model span
  // is dropped by the cap, not by type validation.
  const runs = boldRunsOf(paras, 'Automated weekly reporting')
  assert.deepEqual(runs, ['reducing manual reconciliation effort by 38%'])
  assert.ok(runs.length <= 2)
  assert.equal(report.bulletEmphasisEnabled, true)
})

check('same result span bolds again in a later bullet (benchmark repeats)', () => {
  assert.ok(boldRunsOf(paras, 'Standardized dashboard definitions')
    .some((r) => r.includes('effort by 38%')))
})

check('overlong span (>60 chars) dropped, bullet still renders', () => {
  assert.ok(!boldRunsOf(paras, 'Rebuilt reconciliation checks')
    .some((r) => r.length > 60))
  assert.ok(allText.replace(/\u2011/g, '-').includes('eliminating recurring month-end reconciliation discrepancies across'))
})

check('summary key phrases bold, ** stripped', () => {
  // Summary same caps: % result phrase wins, SQL dropped by ratio.
  assert.deepEqual(boldRunsOf(paras, 'Data Analyst with SQL and Power BI experience'),
    ['improving reporting accuracy by 45%'])
  assert.ok(!allText.includes('**'), 'no ** markers anywhere in rendered text')
})

check('**markers** union only when type-valid (tool/scale/result/name)', () => {
  const runs = boldRunsOf(paras, 'Led weekly forecast reviews')
  assert.ok(!runs.includes('weekly forecast reviews'), JSON.stringify(runs))
})

check('verb/filler explicit span dropped by type validation', () => {
  const runs = boldRunsOf(paras, 'Partnered with warehouse managers')
  assert.ok(!runs.includes('reducing emergency transfers'), JSON.stringify(runs))
  assert.ok(!runs.includes('warehouse managers'), JSON.stringify(runs))
})

check('non-substring span dropped, bullet still renders', () => {
  assert.ok(allText.includes('Documented metric definitions'))
})

check('render_report proves bolding ON with span list', () => {
  assert.ok(report.boldSpansRendered > 0, JSON.stringify(report))
  assert.equal(report.boldSpans.length, report.boldSpansRendered)
  assert.equal(report.bulletEmphasisEnabled, true)
})

check('categorized skills: dense wall, labels placed, no catch-all', () => {
  const lines = paras.map((p) => p.text.trim()).filter(Boolean)
  const skillsText = lines.slice(lines.indexOf('TECHNICAL SKILLS'), lines.indexOf('EDUCATION')).join('\n')
  assert.ok(skillsText.includes('SQL (CTEs, Window Functions)'), skillsText)
  assert.ok(skillsText.includes('Advanced Excel'), skillsText)
  assert.ok(skillsText.includes('Agile/Scrum'), skillsText)
  assert.equal((skillsText.match(/Power BI/g) || []).length, 1, `Power BI once:\n${skillsText}`)
  assert.ok(!lines.some((l) => l.startsWith('Additional Skills:')), skillsText)
  for (const label of ['Process Improvement', 'Statistics', 'Machine Learning',
    'Data Modeling', 'Generative AI', 'Data Visualization']) {
    assert.ok(skillsText.includes(label), `${label} in wall:\n${skillsText}`)
  }
  assert.ok(allText.indexOf('TECHNICAL SKILLS') > allText.indexOf('WORK EXPERIENCE'), 'proof first')
})

check('bolding at scale: spans render, count is sanity not quota', () => {
  const bullets = Array.from({ length: 20 }, (_, i) => ({
    text: `Delivered reporting improvement ${i} for regional operations teams, cutting manual effort in cycle ${i} and reducing errors in batch ${i} for finance stakeholders during quarterly close.`,
    emphasisSpans: [`effort in cycle ${i}`, `errors in batch ${i}`],
  }))
  const capped = renderViaPython({
    candidate_name: 'Sample Candidate', target_role: 'Data Analyst',
    experiences: [{ role: 'Data Analyst', company: 'SampleCorp', duration: '2022 - Present', bullets }],
  })
  assert.ok(capped.report.boldSpansRendered > 0)
  assert.ok(capped.report.boldSpansRendered <= 40,
    `2/bullet cap over 20 bullets: ${capped.report.boldSpansRendered}`)
  assert.ok(capped.report.boldSpansRendered <= 60, '60/doc cap')
  assert.equal(capped.report.bulletEmphasisEnabled, true)
})

console.log('== emphasis bolding: weaver (STUB llm) ==')

check('weaver prompt: bolding ON, renderer connection-word rule', () => {
  assert.ok(BATCH_WEAVER_SYSTEM_PROMPT.includes('BOLDING: ON'))
  assert.ok(BATCH_WEAVER_SYSTEM_PROMPT.includes('connection words'))
})

check('validateEmphasisSpans: substring/60-char/ratio/max-8/overlap rules', () => {
  const text = 'Automated weekly reporting for regional operations teams, cutting manual reconciliation effort by 38% across 4 warehouses and eliminating month-end delays for finance stakeholders.'
  assert.deepEqual(validateEmphasisSpans(text, ['not present', 'effort by 38%']), ['effort by 38%'])
  assert.deepEqual(validateEmphasisSpans(text, ['x'.repeat(61)]), [])
  assert.deepEqual(validateEmphasisSpans(text, null), [])
  assert.deepEqual(validateEmphasisSpans(text, 'effort by 38%'), [])
  const many = validateEmphasisSpans(text,
    ['effort by 38%', 'across 4 warehouses', 'finance stakeholders'])
  assert.ok(many.length >= 2 && many.length <= 8, JSON.stringify(many))
})

await checkAsync('weaver keeps returned spans for renderer type-validation', async () => {
  const llmGenerate = async () => ({
    text: JSON.stringify({
      rewrittenBullets: [{
        bulletId: 'exp_001_b01',
        wovenSkills: ['Statistics'],
        rewrittenText: 'Compared supplier lead times before and after policy changes using t-tests across regions to guide sourcing decisions for regional warehouse operations teams',
        emphasisSpans: ['not in the bullet at all', 'guide sourcing decisions', 'across regions', 'regional warehouse'],
        interviewDefense: {},
      }],
    }),
    provider: 'stub', actualModel: 'stub',
  })
  const out = await batchWeaveBulletsWithLLM({
    experiences: [{
      company: 'SampleCorp', role: 'Data Analyst', dates: 'Jan 2021 - Dec 2022',
      bullets: ['Designed A/B tests and ran t-tests to compare supplier lead times across regions'],
    }],
    targetSkills: ['Statistics'],
    targetRole: 'Data Analyst',
    llmGenerate,
  })
  const bullet = out.tailoredExperiences[0].bullets[0]
  assert.equal(typeof bullet, 'object', 'tailored bullet carries spans as object')
  assert.ok(!bullet.emphasisSpans.includes('not in the bullet at all'))
  assert.ok(out.interviewLedger.length > 0)
})

await checkAsync('weaver strips **markers** from text, span stored for validation', async () => {
  const llmGenerate = async () => ({
    text: JSON.stringify({
      rewrittenBullets: [{
        bulletId: 'exp_001_b01',
        wovenSkills: ['Statistics'],
        rewrittenText: 'Compared supplier lead times before and after policy changes using t-tests **across regions** to guide sourcing decisions for regional warehouse operations teams',
        interviewDefense: {},
      }],
    }),
    provider: 'stub', actualModel: 'stub',
  })
  const out = await batchWeaveBulletsWithLLM({
    experiences: [{
      company: 'SampleCorp', role: 'Data Analyst', dates: 'Jan 2021 - Dec 2022',
      bullets: ['Designed A/B tests and ran t-tests to compare supplier lead times across regions'],
    }],
    targetSkills: ['Statistics'],
    targetRole: 'Data Analyst',
    llmGenerate,
  })
  const bullet = out.tailoredExperiences[0].bullets[0]
  assert.ok(!bullet.text.includes('**'), bullet.text)
  assert.deepEqual(bullet.emphasisSpans, ['across regions'])
})

console.log('== emphasis bolding: JS renderer (STATIC source contract) ==')
const jsSrc = fs.readFileSync(new URL('../services/docxResumeService.js', import.meta.url), 'utf8')
const pySrc = fs.readFileSync(new URL('../services/pythonDocxGenerator.py', import.meta.url), 'utf8')

check('JS renderer bolding ON by default, WHY-rule type validation', () => {
  assert.ok(jsSrc.includes('bullet?.emphasisSpans'), 'reads bullet.emphasisSpans')
  assert.ok(jsSrc.includes('autoEmphasisSpans'), 'renderer-derived connection spans')
  assert.ok(jsSrc.includes('EMPHASIS_MAX_SPANS_PER_DOC = 60'), 'JS doc cap mirrors python anti-overbold')
  assert.ok(jsSrc.includes('EMPHASIS_MAX_SPANS_PER_BULLET = 2'), 'JS per-bullet cap')
  assert.ok(jsSrc.includes('EMPHASIS_MAX_BULLET_CHAR_RATIO = 0.18'), 'JS ratio cap')
  assert.ok(jsSrc.includes('knownSkillCategory'), 'known woven labels categorized, no catch-all')
  assert.ok(!jsSrc.includes('BULLET_EMPHASIS_ENABLED ? validateEmphasisSpans'), 'no default-off gate')
})

check('python renderer connection-word bolding, placeholder-safe', () => {
  assert.ok(pySrc.includes('def select_emphasis_spans'))
  assert.ok(pySrc.includes('def _auto_emphasis_ranges'))
  assert.ok(pySrc.includes('EMPHASIS_MAX_SPANS_PER_DOC = 60'))
  assert.ok(pySrc.includes('EMPHASIS_MAX_SPANS_PER_BULLET = 2'))
  assert.ok(pySrc.includes('EMPHASIS_MAX_BULLET_CHAR_RATIO = 0.18'))
  assert.ok(pySrc.includes("'boldSpansRendered'"))
  assert.ok(pySrc.includes('_known_skill_category'))
})

check('JS groupByCategory groups [{name,category}] + rich dedupe mirror', () => {
  assert.ok(jsSrc.includes('i.category || i.cat || i.group'), 'categorized array path')
  assert.ok(jsSrc.includes('richDedupeEntries'), 'richer-entry-wins dedupe')
  assert.ok(pySrc.includes('def rich_dedupe_skill_entries'))
  assert.ok(pySrc.includes('def group_categorized_skills'))
})

console.log(`\n${passed} passed, ${failed} failed`)
if (failed > 0) {
  console.log(failures.join('\n'))
  process.exit(1)
}
