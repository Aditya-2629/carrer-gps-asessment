// Lane C (28 Dec 2026): skills wall loss, years source, plan leak.
// Stub replay only — no paid calls. Six-resume fixtures are read
// from the existing local test folders when present; unit cases
// always run.
import assert from 'node:assert'
import fs from 'node:fs'
import { buildSkillManifest, ensureClaimedSkillsInWall, expandClaimedSkills, skillPresentInWall }
  from '../agents/resume/synthesis/skillManifest.js'
import { applyExperienceYears, resolveExperienceYears }
  from '../agents/resume/signals/timelineAnalyzer.js'
import { normalizeRoleToBenchmark, getRoleTechBenchmark90d }
  from '../utils/funnelPhaseEngine.js'
import { buildDeterministicActionPlan, generateDynamicActionPlan, validateActionPlanOutput }
  from '../services/dynamicActionPlanAgent.js'
import { enforceAll } from '../agents/resume/validation/codeEnforcement.js'

let passed = 0
const check = (name, fn) => { fn(); passed++; console.log(`PASS ${name}`) }

// --- Wall: claimed skills never drop ---
check('manifest expands items/skills shapes (was count 0)', () => {
  const m = buildSkillManifest([{ category: 'Data', items: ['Power Query', 'UAT', 'BigQuery'] }])
  assert.equal(m.count, 3)
  assert.deepEqual(m.entries.map((e) => e.name), ['Power Query', 'UAT', 'BigQuery'])
})
check('paren sub-skills restored when richer form stripped to base', () => {
  const { categorizedSkills, added } = ensureClaimedSkillsInWall(
    { BI: ['Excel'], QA: ['Acceptance Criteria'], Data: ['GCP'] },
    [{ name: 'Excel (Power Query, Power Pivot)', category: 'BI' },
     { name: 'UAT', category: 'QA' }, { name: 'BigQuery', category: 'Data' }])
  const flat = Object.values(categorizedSkills).flat()
  for (const s of ['Power Query', 'Power Pivot', 'UAT', 'BigQuery']) assert.ok(flat.includes(s), s)
  assert.ok(added.length >= 4)
})
check('synonym is not presence (Excel/GCP/Acceptance Criteria)', () => {
  assert.equal(skillPresentInWall('Excel', ['Power Query']), false)
  assert.equal(skillPresentInWall('GCP', ['BigQuery']), false)
  assert.equal(skillPresentInWall('Acceptance Criteria', ['UAT']), false)
  assert.equal(skillPresentInWall('Power Query', ['Excel (Power Query, Power Pivot)']), true)
  assert.equal(skillPresentInWall('UAT', ['SIT/UAT Support']), true)
})
check('null writer wall rebuilt from claimed skills', () => {
  const { categorizedSkills } = ensureClaimedSkillsInWall(null, ['Power Query', 'UAT', 'BigQuery'])
  assert.equal(Object.values(categorizedSkills).flat().length, 3)
})
check('codeEnforcement union restores paren sub-skills', () => {
  const r = {
    roles: [], projects: [],
    skillsLines: [{ category: 'BI', names: ['Excel', 'SQL'] }],
    inputSkillsLines: [{ category: 'BI', names: ['Excel (Power Query, Power Pivot)'] }],
  }
  const flat = enforceAll(r, {}).resume.skillsLines.flatMap((l) => l.names)
  assert.ok(flat.includes('Power Query') && flat.includes('Power Pivot'), flat.join(','))
})

// --- Years: role dates are the source ---
check('parser 3 overridden by 6-8 years of role dates', () => {
  const c = {
    experience: [
      { role: 'A', company: 'X', dates: 'Jan 2019 - Dec 2021' },
      { role: 'B', company: 'Y', dates: 'Jan 2022 - Present' },
    ],
    totalExperienceYears: 3, years_of_experience: '3+ years', candidate: {},
  }
  applyExperienceYears(c)
  assert.ok(c.totalExperienceYears >= 6, String(c.totalExperienceYears))
  assert.equal(c.yearsSource, 'role-dates')
  assert.equal(c.candidate.totalExperienceYears, c.totalExperienceYears)
})
check('no parseable dates: parser estimate kept, never zeroed', () => {
  const c = { experience: [{ role: 'A', company: 'X', dates: '' }], totalExperienceYears: 5 }
  applyExperienceYears(c)
  assert.equal(c.totalExperienceYears, 5)
  assert.equal(c.yearsSource, 'parser-estimate')
})
check('unknown years stay unknown (no invented 3)', () => {
  const r = resolveExperienceYears({ experience: [] })
  assert.equal(r.years, null)
  assert.equal(r.source, 'unknown')
})

// --- Plan: benchmark + grounding ---
check('benchmark word boundaries (Chain/Mobile/Latest)', () => {
  assert.equal(normalizeRoleToBenchmark('Supply Chain Analyst'), 'ERP / Supply Chain Consultant')
  assert.equal(normalizeRoleToBenchmark('ERP Supply Chain Consultant'), 'ERP / Supply Chain Consultant')
  assert.notEqual(normalizeRoleToBenchmark('Mobile Developer'), 'Data Analyst / BI Specialist')
  assert.equal(normalizeRoleToBenchmark('Retail Manager'), '')
  assert.equal(normalizeRoleToBenchmark('AI Engineer'), 'AI / ML Engineer')
  assert.equal(getRoleTechBenchmark90d('Nurse', 7).benchmarkSource, 'generic-fallback')
  assert.equal(getRoleTechBenchmark90d('Supply Chain Analyst', 7).experienceTier, '6-8')
})
check('deterministic plan: no invented outreach/missing/AI-ML', () => {
  const plan = buildDeterministicActionPlan({
    targetRole: 'ERP Supply Chain Consultant',
    verifiedSkills: ['SAP MM', 'Oracle SCM'], missingSkills: [],
    answers: { experienceYears: 3 },
    resumeJson: { totalExperienceYears: 7,
      experience: [{ company: 'Acme', bullets: ['Configured SAP MM for 40 plants'] }] },
  })
  const ids = plan.matchedSituations.map((s) => s.id)
  assert.ok(!ids.includes('SIT-16'), ids.join(','))
  assert.ok(!ids.includes('SIT-18'), ids.join(','))
  assert.deepEqual(plan.missingSkillsPriority, [])
  assert.equal(plan.domainStack.key, 'SUPPLY_CHAIN_OPS')
  assert.ok(plan.recruiterVerdict.includes('7 YOE'), plan.recruiterVerdict)
  const text = JSON.stringify(plan)
  for (const leak of ['Kafka', 'PyTorch', 'BigQuery', 'Snowflake', '95k', 'low outreach'])
    assert.ok(!text.includes(leak), leak)
})
check('answered low outreach still matches SIT-16', () => {
  const plan = buildDeterministicActionPlan({
    targetRole: 'Data Analyst', verifiedSkills: ['SQL'], missingSkills: ['dbt'],
    answers: { outreach: 1, referralsMonth: 0 },
    resumeJson: { totalExperienceYears: 4, experience: [{ company: 'Acme', bullets: ['Built SQL reports'] }] },
  })
  assert.ok(plan.matchedSituations.some((s) => s.id === 'SIT-16'))
})
check('grounding critic: precise faults first (repair weightage)', () => {
  const bad = { text: JSON.stringify({
    sevenDayQuickPlan: Array(7).fill({ steps: ['x'] }),
    milestonePathway: Array(3).fill({ actions: ['y'] }),
    recruiterVerdict: 'AI/ML benchmark: PyTorch inference latency. Low outreach: 0 outreach.',
  }) }
  const v = validateActionPlanOutput(bad, {
    targetRole: 'Supply Chain Analyst', answers: {},
    verifiedSkills: ['SAP MM'], missingSkills: [],
  })
  assert.equal(v.ok, false)
  assert.ok(v.faults[0].fault.includes('pytorch'))
  assert.ok(v.faults.some((f) => f.fault.includes('outreach')))
  assert.ok(v.faults.every((f) => f.location && f.expected))
})

// --- Six-resume stub replay ---
const fixtures = [
  ['alekya', '../../../resume-testing-team-v2/alekya/01-canonical.json'],
  ['haswanth', '../../../resume-testing-team-v2/haswanth/01-canonical.json'],
  ['sahil', '../../../resume-testing-team-v2/sahil/01-canonical.json'],
  ['sanjana', '../../../resume-testing-team-v2/sanjana/01-canonical.json'],
  ['darshan', '../../../unseen-resume-test-27dec/darshan-rewrite.json'],
  ['deepanjan', '../../../unseen-resume-test-27dec/deepanjan-rewrite.json'],
]
for (const [name, rel] of fixtures) {
  const url = new URL(rel, import.meta.url)
  if (!fs.existsSync(url)) { console.log(`SKIP ${name} fixture missing`); continue }
  check(`six-resume replay ${name}: wall + years + plan`, () => {
    const resume = JSON.parse(fs.readFileSync(url, 'utf8'))
    const claimed = expandClaimedSkills(resume.skills || [])
    assert.ok(claimed.length > 0, 'claimed skills')
    // Stub writer: drops every 3rd claimed skill, strips parens.
    const writerWall = { Skills: claimed
      .filter((_, i) => i % 3 !== 2)
      .map((c) => c.name.replace(/\s*\([^)]*\)\s*/g, '').trim()) }
    const { categorizedSkills } = ensureClaimedSkillsInWall(writerWall, resume.skills)
    const flat = Object.values(categorizedSkills).flat()
    for (const c of claimed)
      assert.ok(skillPresentInWall(c.name, flat), `${name} lost claimed: ${c.name}`)
    // Years: wrong parser 3 must not survive date maths.
    const c2 = JSON.parse(JSON.stringify(resume))
    c2.totalExperienceYears = 3
    delete c2.timeline
    applyExperienceYears(c2)
    if (c2.yearsSource === 'role-dates')
      assert.notEqual(c2.totalExperienceYears, 3, `${name} years stuck at parser 3`)
    // Plan: no answers -> no invented outreach diagnosis.
    const role = String(resume.candidate?.targetRole
      || resume.headline?.text || resume.headline || 'Professional')
      .split('|')[0].trim()
    const plan = buildDeterministicActionPlan({
      targetRole: role,
      verifiedSkills: claimed.slice(0, 5).map((c) => c.name),
      missingSkills: [], answers: {},
      resumeJson: { totalExperienceYears: c2.totalExperienceYears,
        experience: resume.experience || resume.experiences || [] },
    })
    assert.ok(!plan.matchedSituations.some((s) => s.id === 'SIT-16'), `${name} SIT-16 invented`)
    assert.deepEqual(plan.missingSkillsPriority, [])
    console.log(`  ${name}: claimed=${claimed.length} wall=${flat.length} years=${c2.totalExperienceYears} (${c2.yearsSource}) role="${role}" domain=${plan.domainStack.key}`)
  })
}

// Critic precise repair: dirty stub plan -> grounding faults in
// repair brief -> clean stub plan accepted (0 paid, generateFn).
{
  let calls = 0
  const clean = JSON.stringify({
    recruiterVerdict: 'Supply chain focus.', coldOutreachScript: 'Hi, SAP MM work.',
    priorityActions: [1, 2, 3].map((i) => ({ title: `A${i}`, steps: ['s1', 's2', 's3'] })),
    sevenDayQuickPlan: Array.from({ length: 7 }, (_, i) => ({ day: i + 1, title: `D${i}`, steps: ['a', 'b', 'c'] })),
    milestonePathway: ['30 Days', '60 Days', '90 Days'].map((period) => ({ period, actions: ['a', 'b', 'c'] })),
  })
  const dirty = clean.replace('Supply chain focus.',
    'AI/ML benchmark PyTorch inference latency, low outreach 0 outreach')
  const plan = await generateDynamicActionPlan({
    targetRole: 'Supply Chain Analyst', answers: {},
    verifiedSkills: ['SAP MM'], missingSkills: [],
    resumeJson: { totalExperienceYears: 7,
      experience: [{ company: 'Acme', bullets: ['SAP MM work'] }] },
    options: { generateFn: async () => ({ text: ++calls === 1 ? dirty : clean }) },
  })
  assert.equal(calls, 2)
  assert.equal(plan.recruiterVerdict, 'Supply chain focus.')
  passed++; console.log('PASS grounding critic repair round (stub, 0 paid)')
}

console.log(`\nLane C verify: ${passed} checks passed`)
