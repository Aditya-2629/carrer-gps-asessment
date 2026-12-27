/**
 * Candidate-review placeholder suite (v12 / H, 23 Dec 2026 IST).
 * Run: node backend/tests/verify_placeholders.js
 *
 * Naya niyam (Aditya: G ke 12 X aankhon mein khatak rahe the):
 * inline X sirf candidate-only fact par (ERP naam, role label,
 * dollar disclosure), hard cap 4. Baseline/count/period/runtime/
 * impact prep-doc verify entry bante hain (suggested framing +
 * basis + defence), resume bullet bina X mazboot rehta hai.
 * Derived metrics candidate frequency se bante hain (weekly ->
 * monthly hours). Placeholders carry no digits. English only.
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { injectCandidatePlaceholders } from '../services/resumePlaceholders.js'

let passed = 0
let failed = 0
function check(name, fn) {
  try { fn(); passed += 1; console.log(`  PASS ${name}`) } catch (err) {
    failed += 1; console.log(`  FAIL ${name}: ${err.message}`)
  }
}

const sample = () => ({
  headline: 'Data Analyst | Supply Chain',
  summary: 'Accuracy improved by 22% and helped cut excess inventory by 18%.',
  experiences: [
    {
      company: 'PwC', role: 'Data Analyst', duration: 'Aug 2025 – Present',
      bullets: [
        { text: 'Forecast demand with regression; accuracy improved by 22%, helping cut excess inventory by 18%.' },
        { text: 'Own data modeling from 6+ source systems, including ERP and inventory extracts; tests cut discrepancies by 40%.' },
        { text: 'Test policies; after one policy change, on-time delivery improved by 8%.' },
      ],
    },
    {
      company: 'Shure', role: 'Data Analyst', duration: 'Jul 2024 – May 2025',
      bullets: [{ text: 'Combined ERP exports; checks reduced reporting errors by 35%.' }],
    },
  ],
  projects: [],
})

console.log('== candidate X placeholders (v12/H, cap 4) ==')

check('only candidate-only facts get inline X; baselines go to prep verify', () => {
  const { resume, placeholders, prepVerify } = injectCandidatePlaceholders(sample())
  const text = JSON.stringify(resume)
  for (const ph of ['ERP [name: X]', '[about $X]']) {
    assert.ok(text.includes(ph), ph)
  }
  for (const gone of ['X% to Y%', 'X to Y (unit)', 'across N orders']) {
    assert.ok(!text.includes(gone), `baseline X must not be inline: ${gone}`)
  }
  assert.ok(!/naam/.test(text), 'no Hindi in placeholders')
  assert.equal(placeholders.length, 2) // ERP once + dollar; role X kabhi nahi (v13/I)
  assert.ok(!text.includes('Intern/Part-time'), 'role placeholder kahin nahi')
  assert.ok(placeholders.length <= 4, 'hard cap 4')
  assert.ok(!resume.summary.includes('['), 'summary must not carry X')
  assert.ok(!resume.experiences[0].role.includes('[Intern/Part-time'),
    'current role not marked')
  assert.ok(resume.experiences[1].bullets[0].text.includes('ERP exports'),
    'same ERP fact marked once only; past mention stays plain')
  assert.ok(!resume.experiences[1].bullets[0].text.includes('[name: X]'),
    'no duplicate ERP X')
  const prepIds = prepVerify.map((x) => x.id)
  for (const id of ['accuracy_baseline', 'inventory_baseline',
    'discrepancy_count_period', 'delivery_before_after',
    'error_count_period', 'erp_name_prep_only']) {
    assert.ok(prepIds.includes(id), `prep verify missing ${id}`)
  }
  for (const x of prepVerify) {
    assert.ok(x.suggestedMetric && x.basis && x.defence, x.id)
  }
})

check('placeholders carry no digits (% inventory untouched)', () => {
  const { placeholders } = injectCandidatePlaceholders(sample())
  for (const p of placeholders) assert.ok(!/\d/.test(p.placeholder), p.placeholder)
})

check('idempotent: second injection adds nothing', () => {
  const once = injectCandidatePlaceholders(sample())
  const twice = injectCandidatePlaceholders(once.resume)
  assert.equal(twice.placeholders.length, 0)
})

check('renderer: real yellow highlight on every X run', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'placeholder-hl-'))
  const { resume } = injectCandidatePlaceholders(sample())
  resume.candidate_name = 'Sample'
  const inPath = path.join(dir, 'in.json')
  const outPath = path.join(dir, 'out.docx')
  fs.writeFileSync(inPath, JSON.stringify(resume))
  const stdout = execFileSync('python3', [
    new URL('../services/pythonDocxGenerator.py', import.meta.url).pathname,
    inPath, outPath,
  ], { encoding: 'utf8' })
  const report = JSON.parse(stdout.split('RENDER_REPORT ')[1])
  assert.equal(report.placeholdersHighlighted.length, 2,
    JSON.stringify(report.placeholdersHighlighted))
  const xml = execFileSync('python3', ['-c',
    `import zipfile,sys; print(zipfile.ZipFile(sys.argv[1]).read('word/document.xml').decode())`,
    outPath], { encoding: 'utf8' })
  assert.equal((xml.match(/w:highlight w:val="yellow"/g) || []).length, 2)
  assert.ok(!/<w:b w:val="false"/.test(xml), 'no false-bold runs')
})


// ---- critic v9/E generalisation probes ----
check('already-labelled role gets no role-X; accuracy both word orders', () => {
  for (const role of ['Analyst Intern', 'Graduate Research Assistant',
    'Data Analyst (Contract)']) {
    const { resume, placeholders } = injectCandidatePlaceholders({
      experiences: [{ company: 'X', role, duration: 'Jan 2024 - May 2024',
        bullets: ['Improved accuracy by 10% with a new model.'] }],
    })
    assert.ok(!resume.experiences[0].role.includes('[Intern/Part-time'), role)
    assert.ok(!placeholders.some((x) => x.id === 'accuracy_baseline'), role)
    assert.ok(!resume.experiences[0].bullets[0].includes('['), role)
  }
  const { placeholders, prepVerify } = injectCandidatePlaceholders({
    experiences: [{ company: 'X', role: 'Analyst',
      duration: 'Jan 2025 - Present',
      bullets: ['Improved forecast accuracy by 10% in Python.'] }],
  })
  assert.equal(placeholders.length, 0)
  assert.ok(prepVerify.some((x) => x.id === 'accuracy_baseline'))
})

check('baseline already stated / named ERP: no duplicate X', () => {
  const { placeholders } = injectCandidatePlaceholders({
    experiences: [{ company: 'X', role: 'Analyst',
      duration: 'Jan 2025 - Present',
      bullets: [
        'Accuracy improved by 22% (61%→74%) after the model change.',
        'Consolidated SAP ERP extracts into Snowflake.',
      ] }],
  })
  assert.equal(placeholders.length, 0, JSON.stringify(placeholders))
})

check('past role: degree overlap ho ya na ho, role-X kabhi nahi (v13/I)', () => {
  const { resume, placeholders, prepVerify, internalFaults } = injectCandidatePlaceholders({
    education: [{ degree: 'BS', school: 'U', dates: 'Aug 2016 - May 2020' }],
    experiences: [
      { company: 'OldCo', role: 'Data Analyst',
        duration: 'Jun 2020 - Dec 2022', bullets: ['Built reports.'] },
      { company: 'UniCo', role: 'Data Analyst',
        duration: 'Jan 2019 - Dec 2019', bullets: ['Built reports.'] },
    ],
  })
  assert.ok(!JSON.stringify(resume).includes('Intern/Part-time'))
  assert.equal(placeholders.length, 0)
  assert.ok(!JSON.stringify(prepVerify).includes('Intern/Part-time'),
    'prep doc mein bhi bracket placeholder nahi')
  assert.equal(internalFaults.length, 1, 'degree-overlap sirf internal/admin')
  assert.equal(internalFaults[0].visibility, 'internal_admin_only')
})

check('v12: runtime + recommendations + project go to prep verify, no inline X', () => {
  const { resume, placeholders, prepVerify } = injectCandidatePlaceholders({
    experiences: [{ company: 'PwC', role: 'Data Analyst',
      duration: 'Aug 2025 - Present', bullets: [
        'Query 10M+ row tables in Athena and Redshift over data stored in S3. Tune slow SQL (CTEs, window functions). Process large tables with PySpark.',
        'Explored performance data and turned findings into 10+ business recommendations.',
      ] }],
    projects: [{ title: 'Demand Prediction', bullets: [
      'Trained machine learning models on cleaned demand data to rank scenarios.'] }],
  })
  const text = JSON.stringify(resume)
  for (const gone of ['[runtime:', '[adopted:', '[dataset size:']) {
    assert.ok(!text.includes(gone), gone)
  }
  assert.equal(placeholders.length, 0)
  const prepIds = prepVerify.map((x) => x.id)
  for (const id of ['sql_runtime', 'recommendations_impact',
    'project_dataset_result']) {
    assert.ok(prepIds.includes(id), id)
  }
})

check('v14: monthly-hours bracket padding nahi banta, purana strip', () => {
  const { resume, derivedMetrics } = injectCandidatePlaceholders({
    experiences: [{ company: 'PwC', role: 'Data Analyst',
      duration: 'Aug 2025 - Present', bullets: [
        'Automate weekly reporting, freeing about 15 analyst hours a week (about 60 hours a month).',
        'Built dashboards, saving roughly 2-3 hours of weekly review preparation (about 8-12 hours a month).',
      ] }],
  })
  const text = JSON.stringify(resume)
  assert.ok(!/hours a month/.test(text), text)
  assert.equal(derivedMetrics.length, 0)
})

console.log(`\n${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)
