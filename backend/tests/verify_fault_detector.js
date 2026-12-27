/**
 * Fault-detector suite (no LLM call — critic seat is brief/schema/
 * validator only).
 * Run: node backend/tests/verify_fault_detector.js
 *
 * Dynamic resume fault detector (23 Dec 2026): the faults blind
 * review catches but the report never surfaced — unanchored %,
 * attribution shifts, unlabelled degree overlaps, YOE claims that
 * fail date maths, generic unnamed systems, missing domain
 * vocabulary depth, off-target/weak projects, dense bullets,
 * consulting context, dollar impact, awkward keyword phrasing —
 * plus the LLM critic seat for what rules cannot judge.
 *
 * Real-resume checks run only when the local test files exist
 * (Haswanth D sanitized + Sahil/Sanjana/Alekya canonicals); they
 * assert the Claude-D fault list is caught and the known-good
 * facts (Sahil's labelled intern overlap, Alekya/Sanjana YOE)
 * do NOT flag.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {
  detectResumeFaults, buildFaultCriticBrief,
  validateFaultCriticOutput, FAULT_CRITIC_SCHEMA,
} from '../agents/resume/faultDetector.js'

let passed = 0
let failed = 0
function check(name, fn) {
  try { fn(); passed += 1; console.log(`  PASS ${name}`) } catch (err) {
    failed += 1; console.log(`  FAIL ${name}: ${err.message}`)
  }
}
const NOW = '2026-12-22'
const types = (out) => out.faults.map((f) => f.type)
const has = (out, t) => types(out).includes(t)

console.log('== fault detector: synthetic rules ==')

const base = {
  summary: 'Data Analyst with 5 years of experience in supply chain analytics.',
  skills: ['SQL', 'Python'],
  experiences: [{
    role: 'Data Analyst', company: 'Acme Manufacturing',
    dates: 'Jan 2021 - Present',
    bullets: [
      'Cut forecast error from 18% to 12% over two quarters across 400 SKUs.',
      'Built SAP inventory reports for planners.',
    ],
  }],
  education: [{ degree: 'BS, Statistics', school: 'State U', dates: 'Aug 2016 - May 2020' }],
  projects: [{
    title: 'Demand Forecast Model', techStack: 'Python',
    bullets: ['Trained a model on 50,000 demand records, reaching 88% accuracy.'],
  }],
}
const SC = {
  domain: 'supply chain', now: NOW,
  domainVocab: ['safety stock', 'MAPE'],
  domainKeywords: ['supply chain', 'inventory', 'demand', 'forecast'],
}

check('clean resume: anchored %, named ERP, correct YOE -> no high/medium', () => {
  const out = detectResumeFaults(base,
    { ...SC, domainVocab: ['inventory', 'forecast'] })
  assert.equal(out.summary.high, 0, JSON.stringify(out.faults, null, 1))
  assert.ok(!has(out, 'percent_without_baseline'))
  assert.ok(!has(out, 'generic_system_unnamed'))
  assert.ok(!has(out, 'yoe_claim_mismatch'))
  assert.ok(!has(out, 'degree_overlap_unlabelled'))
})

check('unanchored % flags; level % (95% accuracy) does not', () => {
  const r = structuredClone(base)
  r.experiences[0].bullets = [
    'Improved forecast accuracy by 22% and maintained 95% data accuracy.',
  ]
  const out = detectResumeFaults(r, SC)
  const pct = out.faults.filter((f) => f.type === 'percent_without_baseline')
  assert.equal(pct.length, 1)
  assert.match(pct[0].evidence, /22%/)
  assert.ok(pct[0].confirmQuestion.length > 10)
})

check('two unrelated same-value % are two faults, summary restatement merges', () => {
  const r = structuredClone(base)
  r.summary = 'Analyst who cut errors by 35%.'
  r.experiences[0].bullets = [
    'Cut reporting errors by 35% through validation checks.',
    'Shortened release turnaround by 35% with automation.',
  ]
  const out = detectResumeFaults(r, SC)
  const pct = out.faults.filter((f) => f.type === 'percent_without_baseline')
  assert.equal(pct.length, 2, JSON.stringify(pct.map((f) => f.evidence)))
})

check('unlabelled degree overlap flags; intern label clears it', () => {
  const r = structuredClone(base)
  r.experiences[0].dates = 'Jan 2019 - Present'
  let out = detectResumeFaults(r, SC)
  assert.ok(has(out, 'degree_overlap_unlabelled'))
  r.experiences[0].role = 'Data Analyst Intern'
  out = detectResumeFaults(r, SC)
  assert.ok(!has(out, 'degree_overlap_unlabelled'))
})

check('YOE claim beyond all job time flags high', () => {
  const r = structuredClone(base)
  r.summary = 'Data Analyst with 10+ years of experience in supply chain.'
  const out = detectResumeFaults(r, SC)
  const yoe = out.faults.find((f) => f.type === 'yoe_claim_mismatch')
  assert.ok(yoe && yoe.severity === 'high')
})

check('attribution mismatch: summary helped vs bullet fell', () => {
  const r = structuredClone(base)
  r.summary = 'Analyst; helped cut excess inventory by 18%.'
  r.experiences[0].bullets = ['Excess inventory fell 18% after the new policy.']
  const out = detectResumeFaults(r, SC)
  assert.ok(has(out, 'attribution_mismatch'))
})

check('causality: "was followed by" + rate metric ambiguity', () => {
  const r = structuredClone(base)
  r.experiences[0].bullets = [
    'One policy change was followed by an 8% improvement in on-time delivery.',
  ]
  const out = detectResumeFaults(r, SC)
  const c = out.faults.find((f) => f.type === 'causality_unclear')
  assert.ok(c && /percentage points/.test(c.explanation))
})

check('generic ERP unnamed flags; SAP named clears it', () => {
  const r = structuredClone(base)
  r.experiences[0].bullets = ['Consolidated ERP extracts into Snowflake.']
  assert.ok(has(detectResumeFaults(r, SC), 'generic_system_unnamed'))
  r.experiences[0].bullets = ['Consolidated SAP ERP extracts into Snowflake.']
  assert.ok(!has(detectResumeFaults(r, SC), 'generic_system_unnamed'))
})

check('domain vocab: missing depth flags, skills-only claimed-not-proven', () => {
  const r = structuredClone(base)
  r.skills = ['SQL', 'safety stock', 'MAPE']
  const out = detectResumeFaults(r, SC)
  assert.ok(has(out, 'domain_vocab_depth_missing'))
  assert.ok(has(out, 'domain_vocab_claimed_not_proven'))
  r.experiences[0].bullets.push('Set safety stock by SKU class and tracked MAPE weekly.')
  const out2 = detectResumeFaults(r, SC)
  assert.ok(!has(out2, 'domain_vocab_depth_missing'))
})

check('off-target project flags and is not also weak; weak on-domain flags', () => {
  const r = structuredClone(base)
  r.projects = [
    { title: 'Clinical Notes Q&A', techStack: 'RAG',
      bullets: ['Answered questions over MIMIC-III clinical notes for patients.'] },
    { title: 'Demand Scenario Tool', techStack: 'Python',
      bullets: ['Ranked demand scenarios by predicted impact.'] },
  ]
  const out = detectResumeFaults(r, SC)
  assert.ok(has(out, 'off_target_project'))
  const weak = out.faults.filter((f) => f.type === 'weak_project_no_result')
  assert.equal(weak.length, 1)
  assert.match(weak[0].evidence, /Demand Scenario/)
})

check('dense bullets, >6 bullets, consulting context, dollar impact', () => {
  const r = structuredClone(base)
  r.experiences[0].company = 'PwC'
  r.experiences[0].bullets = Array.from({ length: 7 }, (_, i) =>
    `Bullet ${i} improved reporting speed by ${10 + i}% while coordinating ` +
    'with planning stakeholders, warehouse teams, finance partners, ' +
    'regional operations managers, external auditors and senior ' +
    'leadership across multiple distribution centres every single week.')
  const out = detectResumeFaults(r, SC)
  assert.ok(has(out, 'dense_bullets'))
  assert.ok(has(out, 'too_many_bullets'))
  assert.ok(has(out, 'consulting_context_missing'))
  assert.ok(has(out, 'dollar_impact_missing'))
})

check('output shape: ids, summary counts, confirmQuestions, owners', () => {
  const out = detectResumeFaults(base, SC)
  assert.equal(out.summary.total, out.faults.length)
  assert.equal(out.summary.high + out.summary.medium + out.summary.low,
    out.summary.total)
  for (const f of out.faults) {
    assert.ok(f.id && f.type && f.evidence && f.explanation)
    assert.ok(f.confirmQuestion, 'every fault needs a confirm question')
    assert.ok(['candidate', 'pipeline'].includes(f.owner))
    assert.ok(['high', 'medium', 'low'].includes(f.severity))
  }
  assert.ok(Array.isArray(out.confirmQuestions))
})

console.log('== fault detector: LLM critic seat (no live call) ==')

check('brief carries rule faults + do-not-repeat + schema', () => {
  const out = detectResumeFaults(base, SC)
  const brief = buildFaultCriticBrief(base, out.faults, 'supply chain')
  assert.match(brief.system, /Do NOT repeat/)
  assert.match(brief.user, /ALREADY FOUND BY RULES/)
  assert.match(brief.user, /TARGET DOMAIN: supply chain/)
  assert.equal(brief.schema, FAULT_CRITIC_SCHEMA)
  assert.deepEqual(FAULT_CRITIC_SCHEMA.properties.faults.items
    .properties.resolution.enum, ['fixableByPipeline', 'candidateFact'])
})

check('validator accepts grounded new fault, normalises owner', () => {
  const raw = JSON.stringify({ faults: [{
    type: 'tone_overclaim', severity: 'medium',
    evidence: 'Cut forecast error from 18% to 12% over two quarters across 400 SKUs.',
    whyItHurts: 'Reads fine actually; example only.',
    confirmQuestion: 'Who owned the model?',
    resolution: 'candidateFact',
  }] })
  const v = validateFaultCriticOutput(raw, { resume: base, ruleFaults: [] })
  assert.equal(v.faults.length, 1)
  assert.equal(v.faults[0].owner, 'candidate')
  assert.equal(v.faults[0].source, 'llm_critic')
})

check('validator drops ungrounded evidence and rule duplicates', () => {
  const out = detectResumeFaults({
    ...base,
    experiences: [{ ...base.experiences[0],
      bullets: ['Improved forecast accuracy by 22%.'] }],
  }, SC)
  const raw = { faults: [
    { type: 'invented', severity: 'high',
      evidence: 'Led a team of 40 engineers in Berlin.',
      whyItHurts: 'x', confirmQuestion: 'y',
      resolution: 'candidateFact' },
    { type: 'percent_without_baseline', severity: 'medium',
      evidence: 'Improved forecast accuracy by 22%.',
      whyItHurts: 'x', confirmQuestion: 'y',
      resolution: 'candidateFact' },
    { type: 'bad', severity: 'critical', evidence: 'x',
      whyItHurts: 'x', confirmQuestion: 'y',
      resolution: 'candidateFact' },
  ] }
  const v = validateFaultCriticOutput(raw,
    { resume: base, ruleFaults: out.faults })
  assert.equal(v.faults.length, 0)
  assert.equal(v.dropped.length, 3)
})

check('validator rejects non-JSON and missing faults array', () => {
  assert.equal(validateFaultCriticOutput('not json').ok, false)
  assert.equal(validateFaultCriticOutput({}).ok, false)
  assert.deepEqual(validateFaultCriticOutput({ faults: [] }).faults, [])
})


console.log('== fault detector: critic v9/E tod-phod probes ==')

check('P0 attribution: helped vs helping consistent, reverse shift flags', () => {
  const mk = (summary, bullet) => {
    const r = structuredClone(base)
    r.summary = summary
    r.experiences[0].bullets = [bullet]
    return detectResumeFaults(r, SC)
  }
  // E's exact consistent wording must NOT flag.
  assert.ok(!has(mk(
    'Analyst; helped cut excess inventory by 18%.',
    'Forecast demand, helping cut excess inventory by 18%.'),
    'attribution_mismatch'))
  // Reverse shift (direct summary, soft bullet) MUST flag.
  assert.ok(has(mk(
    'Analyst; cut excess inventory by 18%.',
    'Helping cut excess inventory by 18% through forecast work.'),
    'attribution_mismatch'))
  assert.ok(has(mk(
    'Analyst; contributed to cutting excess inventory by 18%.',
    'Cut excess inventory by 18% through forecast work.'),
    'attribution_mismatch'))
  assert.ok(!has(mk(
    'Analyst; supported a cut in excess inventory by 18%.',
    'Supporting a cut in excess inventory by 18% with forecasts.'),
    'attribution_mismatch'))
})

check('P0 overlap label: title only, incidental words/company do not clear', () => {
  const mk = (role, company, bullet) => {
    const r = structuredClone(base)
    r.experiences[0] = { role, company, dates: 'Jan 2019 - Dec 2019',
      bullets: [bullet] }
    return detectResumeFaults(r, SC)
  }
  for (const [role, company, bullet] of [
    ['Data Analyst', 'Acme', 'Reviewed contract terms with suppliers.'],
    ['Data Analyst', 'Acme', 'Mentored intern analysts.'],
    ['Data Analyst', 'Acme', 'Led a part-time team.'],
    ['Data Analyst', 'Contract Manufacturing Inc',
      'Built reports for full-time employees.'],
    // Role-X placeholder words are a question, not a label.
    ['Data Analyst [role type: intern/part-time/full-time]', 'Acme',
      'Built reports.'],
  ]) {
    assert.ok(has(mk(role, company, bullet),
      'degree_overlap_unlabelled'), `${role} / ${bullet}`)
  }
  for (const role of ['Graduate Assistant', 'Research Assistant',
    'Teaching Assistant', 'Data Analyst (Cooperative Education)',
    'Werkstudent', 'Business Analyst Intern']) {
    assert.ok(!has(mk(role, 'Acme', 'Built reports.'),
      'degree_overlap_unlabelled'), role)
  }
})

check('P0 baseline formats do not flag (prep-doc format incl.)', () => {
  for (const b of [
    'Accuracy improved by 22% (61%→74%).',
    'Accuracy improved by 22% (61% to 74%).',
    'Forecast accuracy rose to 74%, up 22% from 61%.',
    'Accuracy went 61%→74% after the model change.',
    'Cut forecast error from 18% to 12% over two quarters.',
  ]) {
    const r = structuredClone(base)
    r.experiences[0].bullets = [b]
    assert.ok(!has(detectResumeFaults(r, SC),
      'percent_without_baseline'), b)
  }
})

check('P1 pp anchor only as unit; vs. sentence split fixed', () => {
  const pctCount = (b) => {
    const r = structuredClone(base)
    r.experiences[0].bullets = [b]
    return detectResumeFaults(r, SC).faults
      .filter((f) => f.type === 'percent_without_baseline').length
  }
  assert.equal(pctCount('Cut errors by 35% in the pp pipeline.'), 1)
  assert.equal(pctCount('Cut errors by 35% vs. 120 cases last quarter.'), 0)
  assert.equal(pctCount('Cut error rate by 8pp.'), 0)
  assert.equal(pctCount('Cut error rate by 8 pp.'), 0)
  assert.equal(pctCount('Cut errors by 8% points.'), 1)
})

check('P1 YOE word numbers + headline claim parse', () => {
  const mk = (headline, summary) => {
    const r = structuredClone(base)
    r.headline = headline
    r.summary = summary
    return detectResumeFaults(r, SC)
  }
  assert.equal(mk('', 'Analyst with five years of experience.')
    .meta.yoeClaim.years, 5)
  assert.ok(has(mk('', 'Analyst with ten years of experience in supply chain.'),
    'yoe_claim_mismatch'))
  assert.ok(has(mk('Data Analyst | 10+ Years Experience', 'Analyst.'),
    'yoe_claim_mismatch'))
  assert.ok(has(mk('', 'Analyst (10 yrs) in supply chain.'),
    'yoe_claim_mismatch'))
  assert.ok(has(mk('', 'Analyst with a decade of experience.'),
    'yoe_claim_mismatch'))
  assert.equal(mk('Data Analyst | 10+ yrs', '').meta.yoeClaim.source,
    'headline')
  // Correct word-number claim does not flag.
  assert.ok(!has(mk('', 'Analyst with five years of experience.'),
    'yoe_claim_mismatch'))
})

check('P1 validator: null crash, synonym dedupe, short evidence, identical cap', () => {
  const r = structuredClone(base)
  r.experiences[0].bullets = [
    'Improved forecast accuracy by 22%.',
    'Built SAP inventory reports for planners weekly.',
  ]
  const vNull = validateFaultCriticOutput({ faults: [null] },
    { resume: r, ruleFaults: [] })
  assert.equal(vNull.ok, false)
  assert.equal(vNull.faults.length, 0)
  assert.equal(vNull.dropped.length, 1)
  const rule = [{ id: 'F1', type: 'percent_without_baseline',
    evidence: '[PwC] "Improved forecast accuracy by 22%."' }]
  for (const type of ['unanchored_percent', 'missing_baseline']) {
    const v = validateFaultCriticOutput({ faults: [{
      type, severity: 'medium',
      evidence: 'Improved forecast accuracy by 22%.',
      whyItHurts: 'No baseline shown.', confirmQuestion: 'Baseline?',
      resolution: 'candidateFact',
    }] }, { resume: r, ruleFaults: rule })
    assert.equal(v.faults.length, 0, type)
    assert.match(v.dropped[0].reason, /duplicates rule fault/)
  }
  for (const evidence of ['inventory', 'SAP inventory reports']) {
    const v = validateFaultCriticOutput({ faults: [{
      type: 'tone_overclaim', severity: 'low', evidence,
      whyItHurts: 'Invented concern here.',
      confirmQuestion: 'What happened?', resolution: 'candidateFact',
    }] }, { resume: r, ruleFaults: [] })
    assert.equal(v.faults.length, 0, evidence)
    assert.match(v.dropped[0].reason, /too short/)
  }
  const ident = {
    type: 'tone_overclaim', severity: 'low',
    evidence: 'Built SAP inventory reports for planners weekly.',
    whyItHurts: 'Reads generic.', confirmQuestion: 'Who used them?',
    resolution: 'candidateFact',
  }
  const vIdent = validateFaultCriticOutput(
    { faults: Array.from({ length: 15 }, () => ({ ...ident })) },
    { resume: r, ruleFaults: [] })
  assert.equal(vIdent.faults.length, 1)
  assert.equal(vIdent.dropped.length, 14)
  // 15 DISTINCT faults cap at 12 kept (dedupe must not eat them).
  const bullets = Array.from({ length: 15 }, (_, i) =>
    `Built report number ${i} for planning team weekly.`)
  const rCap = structuredClone(base)
  rCap.experiences[0].bullets = bullets
  const vCap = validateFaultCriticOutput({ faults: bullets.map((b, i) => ({
    type: `tone_${i}`, severity: 'low', evidence: b,
    whyItHurts: 'Reads generic.', confirmQuestion: 'Who used it?',
    resolution: 'candidateFact',
  })) }, { resume: rCap, ruleFaults: [] })
  assert.equal(vCap.faults.length, 12)
  assert.equal(vCap.dropped.length, 3)
  assert.equal(vCap.ok, false)
})

check('P1 skills-only named system claimed-not-proven; Oracle DB not ERP', () => {
  const r = structuredClone(base)
  r.skills = ['SAP']
  r.experiences[0].bullets = ['Consolidated ERP extracts into Snowflake.']
  const out = detectResumeFaults(r, SC)
  assert.ok(has(out, 'generic_system_claimed_not_proven'))
  assert.ok(!has(out, 'generic_system_unnamed'))
  r.skills = ['SQL']
  r.experiences[0].bullets = ['Used ERP data; worked with Oracle databases.']
  assert.ok(has(detectResumeFaults(r, SC), 'generic_system_unnamed'))
  // Named in the bullet itself still clears fully.
  r.experiences[0].bullets = ['Consolidated SAP ERP extracts into Snowflake.']
  const out2 = detectResumeFaults(r, SC)
  assert.ok(!has(out2, 'generic_system_unnamed'))
  assert.ok(!has(out2, 'generic_system_claimed_not_proven'))
})

check('weak project: 200 suppliers is a size, not weak', () => {
  const r = structuredClone(base)
  r.projects = [{ title: 'Supplier Risk Dashboard', techStack: 'Python',
    bullets: ['Tracked risk across 200 suppliers.'] }]
  assert.ok(!has(detectResumeFaults(r, SC), 'weak_project_no_result'))
})

console.log('== fault detector: real resumes (local files, if present) ==')

const HOME = process.env.HOME || ''
const realCases = [
  {
    name: 'haswanth-D',
    path: `${HOME}/workspace/your_files/haswanth-pipeline-run-v8/03-sanitized-resume-only.json`,
    opts: {
      domain: 'supply chain',
      domainVocab: ['safety stock', 'reorder points', 'inventory turns',
        'fill rate', 'MAPE', 'WAPE', 'forecast bias', 'S&OP'],
      domainKeywords: ['supply chain', 'inventory', 'demand', 'forecast',
        'manufacturing', 'planning', 'SKU', 'supplier', 'lead-time'],
    },
    expectTypes: [
      'degree_overlap_unlabelled', 'yoe_claim_mismatch',
      'percent_without_baseline', 'attribution_mismatch',
      'causality_unclear', 'generic_system_unnamed',
      'domain_vocab_depth_missing', 'off_target_project',
      'weak_project_no_result', 'dense_bullets', 'too_many_bullets',
      'consulting_context_missing', 'dollar_impact_missing',
      'awkward_keyword_phrasing',
    ],
    assertMeta: (out) => {
      assert.equal(out.meta.outsideDegreeMonths, 19)
      assert.equal(out.meta.domainMonths, 28)
      assert.equal(out.meta.overlaps.filter((o) => !o.labelled).length, 2)
    },
  },
  {
    name: 'haswanth-E-review-copy',
    path: `${HOME}/workspace/your_files/haswanth-pipeline-run-v9/03-sanitized-resume-only.json`,
    opts: {
      domain: 'supply chain',
      domainVocab: ['safety stock', 'reorder points', 'inventory turns',
        'fill rate', 'MAPE', 'WAPE', 'forecast bias', 'S&OP'],
      domainKeywords: ['supply chain', 'inventory', 'demand', 'forecast',
        'manufacturing', 'planning', 'SKU', 'supplier', 'lead-time'],
    },
    // Attribution consistent in E (helped/helping) — no FP.
    // Role-X placeholders stripped — overlaps + YOE still surface.
    expectTypes: ['degree_overlap_unlabelled', 'yoe_claim_mismatch'],
    forbidTypes: ['attribution_mismatch'],
    assertMeta: (out) => {
      assert.equal(out.meta.overlaps.filter((o) => !o.labelled).length, 2)
      const yoe = out.faults.find((f) => f.type === 'yoe_claim_mismatch')
      // Reality rule (23 Dec 2026): degree-overlap role poora
      // experience gina jaata hai, isliye YOE ab sirf domain-claim
      // par medium hai, overlap par high nahi. Overlap confirm
      // degree_overlap_unlabelled mein alag se hai.
      assert.equal(yoe.severity, 'medium')
    },
  },
  {
    name: 'sahil',
    path: `${HOME}/workspace/resume-testing-team/sahil/01-canonical.json`,
    opts: {
      domain: 'healthcare business analysis',
      domainVocab: ['claims adjudication', 'prior authorization',
        'utilization management', 'EDI X12', 'HL7', 'FHIR', 'Medicaid',
        'Medicare', 'provider network', 'cost containment'],
      domainKeywords: ['healthcare', 'claims', 'Medicaid', 'Medicare',
        'provider', 'payer', 'insurance'],
    },
    forbidTypes: ['degree_overlap_unlabelled', 'yoe_claim_mismatch',
      'generic_system_unnamed', 'domain_vocab_depth_missing',
      'dollar_impact_missing', 'off_target_project'],
  },
  {
    name: 'sanjana',
    path: `${HOME}/workspace/resume-testing-team/sanjana/01-canonical.json`,
    opts: {
      domain: 'healthcare data analysis',
      domainVocab: ['ICD-10', 'CPT', 'DRG', 'claims', 'EHR',
        'utilization', 'total cost of care', 'value-based care',
        'eligibility', 'HEDIS'],
      domainKeywords: ['healthcare', 'claims', 'clinical', 'hospital',
        'insurance', 'patient'],
    },
    forbidTypes: ['yoe_claim_mismatch', 'generic_system_unnamed',
      'domain_vocab_depth_missing', 'off_target_project'],
  },
  {
    name: 'alekya',
    path: `${HOME}/workspace/resume-testing-team/alekya/01-canonical.json`,
    opts: {
      domain: 'full stack development',
      domainVocab: ['WCAG', 'Section 508', 'REST API', 'microservices',
        'CI/CD', 'accessibility', 'JWT', 'OAuth', 'Kubernetes', 'Docker'],
      domainKeywords: ['React', 'web', 'API', 'frontend', 'backend',
        'full stack', 'JavaScript', 'TypeScript', 'Node'],
    },
    forbidTypes: ['yoe_claim_mismatch', 'generic_system_unnamed',
      'domain_vocab_depth_missing', 'off_target_project'],
  },
]

for (const c of realCases) {
  if (!fs.existsSync(c.path)) {
    console.log(`  SKIP ${c.name} (file not present: ${c.path})`)
    continue
  }
  check(`real resume: ${c.name}`, () => {
    const resume = JSON.parse(fs.readFileSync(c.path, 'utf8'))
    const out = detectResumeFaults(resume, { ...c.opts, now: NOW })
    for (const t of c.expectTypes || []) {
      assert.ok(has(out, t), `expected ${t}; got ${types(out).join(', ')}`)
    }
    for (const t of c.forbidTypes || []) {
      assert.ok(!has(out, t),
        `false positive ${t}: ${JSON.stringify(
          out.faults.filter((f) => f.type === t).map((f) => f.evidence))}`)
    }
    if (c.assertMeta) c.assertMeta(out)
  })
}

// ---- v10/F rules: A/B honesty, summary claims, tense, Hindi ----
check('v10: A/B wording without controlled method flags; honest before/after passes', () => {
  const bad = detectResumeFaults({
    ...base, skills: ['SQL', 'A/B & Hypothesis Testing'],
    experiences: [{ role: 'Data Analyst', company: 'Acme', dates: 'Jan 2021 - Present',
      bullets: ['Test supplier lead-time policies with A/B tests and t-tests in Python; delivery improved by 8%.'] }],
  }, SC)
  assert.ok(has(bad, 'ab_test_without_controlled_method'), types(bad).join(','))
  const good = detectResumeFaults({
    ...base, skills: ['SQL', 'Hypothesis Testing'],
    experiences: [{ role: 'Data Analyst', company: 'Acme', dates: 'Jan 2021 - Present',
      bullets: ['Compared on-time delivery before and after a policy change using t-tests in Python; delivery improved by 8%.'] }],
  }, SC)
  assert.ok(!has(good, 'ab_test_without_controlled_method'))
  const controlled = detectResumeFaults({
    ...base, skills: ['A/B Testing'],
    experiences: [{ role: 'Data Analyst', company: 'Acme', dates: 'Jan 2021 - Present',
      bullets: ['Ran randomized A/B tests with random assignment across regions.'] }],
  }, SC)
  assert.ok(!has(controlled, 'ab_test_without_controlled_method'))
})

check('v10: summary present-perfect + bullet % repeat flags; tight summary passes', () => {
  const bad = detectResumeFaults({
    ...base,
    summary: 'Data Analyst focused on supply chain. At PwC, forecasting models have improved accuracy by 22%.',
    experiences: [{ role: 'Data Analyst', company: 'PwC', dates: 'Aug 2025 - Present',
      bullets: ['Forecast demand; accuracy improved by 22%.'] }],
  }, SC)
  assert.ok(has(bad, 'summary_claim_check'), types(bad).join(','))
  const good = detectResumeFaults({
    ...base,
    summary: 'Data Analyst focused on supply chain analytics and inventory reporting.',
  }, SC)
  assert.ok(!has(good, 'summary_claim_check'))
})

check('v10: past-role present opener flags; Hindi placeholder word flags', () => {
  const bad = detectResumeFaults({
    ...base,
    experiences: [{ role: 'Data Analyst', company: 'OldCo', dates: 'Jan 2020 - Dec 2021',
      bullets: ['Automate weekly reporting in Python and SQL for planners.'] }],
  }, SC)
  assert.ok(has(bad, 'tense_mismatch_past_role'), types(bad).join(','))
  const hindi = detectResumeFaults({
    ...base,
    experiences: [{ role: 'Data Analyst', company: 'PwC', dates: 'Aug 2025 - Present',
      bullets: ['Own data modeling from 6+ systems, including [ERP naam] extracts.'] }],
  }, SC)
  assert.ok(has(hindi, 'hindi_word_in_output'), types(hindi).join(','))
  const clean = detectResumeFaults({
    ...base,
    experiences: [{ role: 'Data Analyst', company: 'PwC', dates: 'Aug 2025 - Present',
      bullets: ['Own data modeling from 6+ systems, including [ERP name] extracts.'] }],
  }, SC)
  assert.ok(!has(clean, 'hindi_word_in_output'))
})

console.log(`\n${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)
