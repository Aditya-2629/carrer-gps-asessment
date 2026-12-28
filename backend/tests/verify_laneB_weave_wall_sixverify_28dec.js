// Lane B six-verify fix (28 Dec 2026): planner/anchor/weave/wall.
// Replay of the saved six-resume GPT-OSS verify reports, no LLM:
// woven weak 1,1,3,1 outside Alekya/Sahil, wall loss
// Haswanth/Sahil/Deepanjan, machine clause everywhere.
// Run: node tests/verify_laneB_weave_wall_sixverify_28dec.js
import fs from 'node:fs'
import assert from 'node:assert'
import { planWeaves, domainOfSkill } from '../agents/resume/bulletEngine/weavePlanner.js'
import { skillSense } from '../agents/resume/bulletEngine/anchorScore.js'
import {
  applyJdWeaveFallback, naturalizeTackedWeaveClauses,
  stripSkillMention, weaveClauseForSkill,
} from '../agents/resume/bulletEngine/jdWeaveFallback.js'
import {
  ensureClaimedSkillsInWall, skillStandaloneInWall,
} from '../agents/resume/synthesis/skillManifest.js'

let pass = 0
const check = (name, fn) => { fn(); pass += 1; console.log('ok -', name) }

// ── Anchor honesty: new families anchor work, never generic words ──
check('honest labels anchor, false weaves stay blocked', () => {
  assert.equal(skillSense('ETL/ELT',
    'Write SQL and Python to extract, transform, validate datasets').sense, true)
  assert.equal(skillSense('ETL/ELT',
    'Coordinate with data engineers to resolve reporting gaps').sense, false)
  assert.equal(skillSense('Data Warehouse',
    'Coordinate with data engineers to resolve reporting gaps').sense, false)
  assert.equal(skillSense('Data Warehouse',
    'Designed dimensional data models (Star Schema) in BigQuery').sense, true)
  assert.equal(skillSense('Requirements Gathering',
    'Partnered with stakeholders on reporting').sense, false)
  assert.equal(skillSense('Requirements Gathering',
    'Ran requirements workshops with stakeholders').sense, true)
  assert.equal(skillSense('Statistical models',
    'Prepared compliance reports in Excel').sense, false)
  assert.equal(skillSense('Snowflake',
    'Built Power BI dashboards with SQL').sense, false)
  assert.equal(skillSense('AWS',
    'Built HIPAA MERN dashboards for payer claims').sense, false)
  assert.equal(domainOfSkill('Data Warehouse'), null)
  assert.equal(domainOfSkill('Warehouse Management'), 'supply_chain')
})

// ── Clause wording: varied, contextual, never the machine line ──
check('clauses vary by template and name the bullet context', () => {
  const avoid = new Set()
  const clauses = []
  for (const [skill, bulletId] of [
    ['Data Governance', 'b1'], ['JPA', 'b2'], ['Schema design', 'b3'],
    ['Observability', 'b4'], ['ETL/ELT', 'b5'], ['KPI Definition', 'b6'],
  ]) {
    const { clause, templateId } = weaveClauseForSkill(skill, {
      bulletText: 'Built Power BI dashboards and reporting for KPIs',
      bulletId, avoidTemplates: avoid })
    avoid.add(templateId)
    clauses.push(clause)
    assert.ok(!clause.includes('as part of this work'), clause)
    assert.ok(clause.toLowerCase().includes(skill.toLowerCase()), clause)
  }
  assert.equal(new Set(clauses.map((c) => c.split(' ').slice(0, 2).join(' '))).size >= 4, true, clauses.join(' | '))
  assert.ok(clauses.some((c) => c.includes('ETL/ELT')), clauses.join(' | '))
})

check('natural clause strips cleanly, tacked clause naturalizes', () => {
  const stripped = stripSkillMention(
    'Built dashboards for KPIs, applying data governance in the compliance work.',
    'Data Governance')
  assert.equal(stripped, 'Built dashboards for KPIs.')
  const { bullets, naturalized } = naturalizeTackedWeaveClauses([{
    bulletId: 'b1', original: 'Built Power BI dashboards for KPIs',
    rewritten: 'Built Power BI dashboards for KPIs, including data visualization as part of this work.',
    addedKeywords: ['Data Visualization'],
  }])
  assert.equal(naturalized.length, 1)
  assert.ok(!bullets[0].rewritten.includes('as part of this work'))
  assert.ok(/data visualization/i.test(bullets[0].rewritten))
})

// ── Wall: claimed sub-skill gets a standalone entry, never drops ──
check('wall loss trio restored standalone', () => {
  const cases = [
    [{ 'BI & Reporting': ['Power BI (DAX, Power Query)'] }, 'Power Query'],
    [{ Tools: ['Salesforce (UAT)'] }, 'UAT'],
    [{ Cloud: ['Google Cloud Platform (BigQuery, Cloud SQL)'] }, 'BigQuery'],
    [{ Practices: ['Agile/Scrum'] }, 'Agile'],
  ]
  for (const [wall, claimed] of cases) {
    const out = ensureClaimedSkillsInWall(wall, [claimed])
    assert.ok(out.added.includes(claimed), `${claimed} not restored`)
    assert.ok(skillStandaloneInWall(claimed,
      Object.values(out.categorizedSkills).flat()))
    // richer compound stays too — nothing removed
    assert.ok(Object.values(out.categorizedSkills).flat().length >= 2)
  }
  // already standalone: no duplicate added
  const out = ensureClaimedSkillsInWall({ BI: ['Power Query'] }, ['Power Query'])
  assert.deepEqual(out.added, [])
})

// ── Replay saved six-verify reports (no LLM) ──
const base = '/home/hatch/workspace/your_files/six-resume-verify-28dec'
const expectedMinWoven = {
  alekya: 6, sanjana: 3, haswanth: 2, sahil: 6, darshan: 6, deepanjan: 6,
}
for (const name of Object.keys(expectedMinWoven)) {
  check(`replay ${name}: woven up, tacked clause zero`, () => {
    const r = JSON.parse(fs.readFileSync(`${base}/${name}/report.json`, 'utf8'))
    const bs = r.fullBulletRewrites || []
    const classified = bs.filter((b) => b.original).map((b) => ({
      bulletId: b.bulletId, section: b.section || 'experience',
      roleTitle: b.roleTitle || '', text: b.original, provenSkills: [],
    }))
    const ka = r.keywordAlignment || {}
    const plan = planWeaves({
      classified,
      missingSkillsEvidence: ka.missingFromResume || [],
      skillsToProve: ka.skillsOnlyUnverified || [],
    })
    const fb = applyJdWeaveFallback(bs.map((b) => ({ ...b })), plan)
    console.log(`  ${name}: wovenTotal=${fb.weaveGate.wovenTotal} ` +
      `forced=[${fb.woven.map((w) => w.skill).join(', ')}] ` +
      `naturalized=${fb.naturalizedClauses.length}`)
    assert.ok(fb.weaveGate.wovenTotal >= expectedMinWoven[name],
      `${name} woven ${fb.weaveGate.wovenTotal} < ${expectedMinWoven[name]}`)
    const tacked = fb.bullets.filter((b) =>
      (b.rewritten || '').includes('as part of this work'))
    assert.equal(tacked.length, 0, `${name} still ships machine clause`)
    // every forced weave is anchored + suggested-unverified
    for (const w of fb.woven) {
      const b = fb.bullets.find((x) => x.bulletId === w.bulletId)
      assert.equal(skillSense(w.skill, b.original).sense, true, w.skill)
      assert.equal(b.keywordStatus, 'suggested_unverified')
      assert.equal(b.needsConfirmation, true)
    }
  })
}

console.log(`\nPASS ${pass} checks`)
