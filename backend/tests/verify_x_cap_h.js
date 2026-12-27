/**
 * Critic tod-phod: X-overuse fix v12/H (23 Dec 2026 IST).
 * Run: node backend/tests/verify_x_cap_h.js
 * Aditya: G mein 12 X, metrics ban nahi rahe, har jagah user
 * likhega system. Todne ki koshish: 12-X wala resume, bahut saare
 * role, ERP har bullet mein, baseline har bullet mein, dollar
 * bina inventory, derived metric double-count, % cap todna.
 */
import assert from 'node:assert/strict'
import {
  injectCandidatePlaceholders, MAX_CANDIDATE_PLACEHOLDERS,
} from '../services/resumePlaceholders.js'

let passed = 0
let failed = 0
function check(name, fn) {
  try { fn(); passed += 1; console.log(`  PASS ${name}`) } catch (err) {
    failed += 1; console.log(`  FAIL ${name}: ${err.message}`)
  }
}
const xCount = (resume) =>
  (JSON.stringify(resume).match(/\[[^\]]*(?:\bX\b|ERP name|Intern\/Part-time|disclosable)[^\]]*\]/g) || []).length

console.log('== critic X-cap H ==')

check('G-style 12-X resume ab cap 4 ke andar, baselines prep mein', () => {
  const { resume, placeholders, prepVerify } = injectCandidatePlaceholders({
    education: [
      { degree: 'MS', dates: 'Aug 2023 – May 2025' },
      { degree: 'BTech', dates: 'Jun 2019 – May 2023' },
    ],
    experiences: [
      { company: 'PwC', role: 'Data Analyst', duration: 'Aug 2025 – Present', bullets: [
        'Forecast demand for 1,500+ SKUs; accuracy improved by 22%, helping cut excess inventory by 18%.',
        'Own modeling from 6+ source systems, including ERP extracts; tests cut discrepancies by 40%.',
        'Query 10M+ rows. Tune slow SQL (CTEs, window functions).',
        'Compare delivery; delivery improved by 8%.',
      ] },
      { company: 'Shure', role: 'Data Analyst', duration: 'Jul 2024 – May 2025', bullets: [
        'Combined ERP exports; checks reduced reporting errors by 35%.',
      ] },
      { company: 'KPIT', role: 'Data Analyst', duration: 'May 2022 – Jul 2023', bullets: [
        'Turned findings into 10+ business recommendations.',
      ] },
    ],
    projects: [{ title: 'Demand Prediction', bullets: [
      'Trained machine learning models on cleaned demand data.'] }],
  })
  assert.equal(MAX_CANDIDATE_PLACEHOLDERS, 4)
  assert.ok(placeholders.length <= 4, `placeholders ${placeholders.length}`)
  assert.equal(xCount(resume), placeholders.length)
  assert.equal(placeholders.length, 2) // ERP + dollar; role X kabhi nahi (v13/I)
  assert.ok(!JSON.stringify(resume).includes('Intern/Part-time'))
  const prepIds = prepVerify.map((x) => x.id)
  for (const id of ['accuracy_baseline', 'inventory_baseline',
    'discrepancy_count_period', 'sql_runtime', 'delivery_before_after',
    'error_count_period', 'recommendations_impact',
    'project_dataset_result']) {
    assert.ok(prepIds.includes(id), id)
  }
})

check('bahut saare past role: cap nahi tootta, overflow prep mein', () => {
  const experiences = Array.from({ length: 8 }, (_, i) => ({
    company: `Co${i}`, role: 'Data Analyst',
    duration: 'Jan 2024 – Dec 2024', bullets: ['Built reports from ERP data.'],
  }))
  const { resume, placeholders, prepVerify } = injectCandidatePlaceholders({
    education: [{ degree: 'MS', dates: 'Aug 2023 – May 2025' }],
    experiences,
  })
  assert.ok(placeholders.length <= 4, `${placeholders.length}`)
  assert.equal(xCount(resume), placeholders.length)
  assert.ok(prepVerify.some((x) => x.id.includes('_prep_only')),
    'overflow prep verify mein gaya')
  // ERP priority role se upar: ERP X zaroor laga
  assert.ok(placeholders.some((x) => x.id === 'erp_name'))
})

check('ERP har bullet mein: ek hi X, baaki plain', () => {
  const { resume, placeholders } = injectCandidatePlaceholders({
    experiences: [{ company: 'A', role: 'Analyst', duration: 'Jan 2025 – Present',
      bullets: ['ERP extracts daily.', 'ERP reconciliation weekly.', 'ERP dashboards monthly.'] }],
  })
  assert.equal(placeholders.filter((x) => x.id === 'erp_name').length, 1)
  assert.equal((JSON.stringify(resume).match(/ERP \[name: X\]/g) || []).length, 1)
})

check('named ERP / labelled role / baseline stated: koi X nahi', () => {
  const { placeholders, prepVerify } = injectCandidatePlaceholders({
    experiences: [
      { company: 'A', role: 'Analyst Intern', duration: 'Jan 2024 – May 2024',
        bullets: ['Consolidated SAP ERP extracts; accuracy improved by 22% (61%→74%).'] },
    ],
  })
  assert.equal(placeholders.length, 0, JSON.stringify(placeholders))
  assert.ok(!prepVerify.some((x) => x.id === 'accuracy_baseline'),
    'baseline stated hai to prep verify bhi nahi')
})

check('dollar X sirf excess-inventory disclosure par, aam % par nahi', () => {
  const { placeholders } = injectCandidatePlaceholders({
    experiences: [{ company: 'A', role: 'Analyst', duration: 'Jan 2025 – Present',
      bullets: ['Cut reporting errors by 35% and discrepancies by 40%.'] }],
  })
  assert.equal(placeholders.length, 0, JSON.stringify(placeholders))
})

check('v14: monthly bracket padding nahi, % cap par asar nahi', () => {
  const once = injectCandidatePlaceholders({
    experiences: [{ company: 'A', role: 'Analyst', duration: 'Jan 2025 - Present',
      bullets: ['Automate reporting, freeing about 15 analyst hours a week (about 60 hours a month). Accuracy improved by 22%.'] }],
  })
  const text = JSON.stringify(once.resume)
  assert.ok(!/hours a month/.test(text))
  assert.equal(once.derivedMetrics.length, 0)
})

check('prep verify har entry mein suggested + basis + defence', () => {
  const { prepVerify } = injectCandidatePlaceholders({
    experiences: [{ company: 'A', role: 'Analyst', duration: 'Jan 2025 – Present',
      bullets: ['Accuracy improved by 22%, cut excess inventory by 18%, discrepancies by 40%.'] }],
  })
  assert.ok(prepVerify.length >= 3)
  for (const x of prepVerify) {
    assert.ok(x.suggestedMetric.length > 20, x.id)
    assert.ok(x.basis.length > 10, x.id)
    assert.ok(x.defence.length > 10, x.id)
  }
})

check('bullet bina X mazboot: stated % aur scale resume mein bache', () => {
  const { resume } = injectCandidatePlaceholders({
    experiences: [{ company: 'A', role: 'Analyst', duration: 'Jan 2025 – Present',
      bullets: ['Forecast demand for 1,500+ SKUs; accuracy improved by 22%, helping cut excess inventory by 18%.'] }],
  })
  const t = resume.experiences[0].bullets[0]
  assert.ok(t.includes('1,500+ SKUs') && t.includes('22%') && t.includes('18%'))
  assert.ok(!t.includes('X% to Y%'))
})

console.log(`\n${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)
