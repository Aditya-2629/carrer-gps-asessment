/**
 * Domain-hijack weave strip (28 Dec 2026, hostile-stub Deepanjan hold).
 * NO paid, NO push. Run:
 *   node backend/tests/verify_domain_hijack_strip_28dec.js
 *
 * SIMPLE DYNAMIC RULE (any candidate / skill / domain, no patches):
 *   The weave plan's lane decides where a skill may live.
 *   - lane `secondary_note` = the skill's domain is not the main-role
 *     domain: wall-only + prep-verify, NEVER a bullet weave — even
 *     when a generic anchor word (etl / audit / compliance) makes the
 *     sense check pass. Sense is not domain proof.
 *   - If such a skill nevertheless appears in a shipped bullet
 *     (declared or undeclared, any shipped alias) and was NOT in the
 *     candidate's original bullet, code strips the clause/mention
 *     cleanly before ship; no clean cut -> revert that bullet to the
 *     original. Declarations are removed, the strip is admin-flagged,
 *     and the skill's disposition stays `wall_only_prep_verify`.
 *     A removable weave never holds resume/prep.
 *   - A true anchored weave (lane `weave_anchor` on its anchor
 *     bullet) and a candidate-own skill already in the original
 *     bullet are untouched.
 */
import assert from 'node:assert/strict'
import {
  stripDomainHijackWeaves, stripSkillMention, applyJdWeaveFallback,
  recomputeWeaveGate,
} from '../agents/resume/bulletEngine/jdWeaveFallback.js'
import { checkBulletEngine } from '../agents/resume/bulletEngine/bulletGuards.js'
import { classifyShipGateReason } from '../agents/resume/validation/guardHardening.js'

let pass = 0, fail = 0
function check(name, fn) {
  try { fn(); pass += 1; console.log(`PASS ${name}`) } catch (e) {
    fail += 1; console.log(`FAIL ${name}: ${e.message}`)
  }
}
const sync = (b) => ({
  ...b,
  proposedRewrite: b.rewritten, rewrittenText: b.rewritten,
  readyToUseRewrite: b.rewritten, rewrite: b.rewritten,
  improved: b.rewritten,
})

// Deepanjan-shaped: sense passes (etl), plan lane secondary_note
// (supply_chain tag vs healthcare primary), tacked clause sits
// mid-sentence before a suggested metric clause that must survive.
const deepOriginal = 'Designed dimensional data models (Star Schema) and maintained ETL/ELT cloud pipelines in Google BigQuery, Cloud SQL, Snowflake, and dbt for audit-ready reporting.'
const deepPlan = {
  primaryDomain: 'healthcare',
  plans: [
    { skill: 'Data Warehouse', lane: 'secondary_note', skillDomain: 'supply_chain', anchorBulletId: null },
    { skill: 'KPI Definition', lane: 'weave_anchor', anchorBulletId: 'exp_002_b02', anchorScore: 3 },
  ],
}
check('secondary_note weave stripped, metric clause kept, declarations gone', () => {
  const b = sync({
    bulletId: 'exp_001_b05', section: 'experience', original: deepOriginal,
    rewritten: 'Design dimensional data models (Star Schema) and maintain ETL/ELT cloud pipelines in Google BigQuery, Cloud SQL, Snowflake, and dbt for audit-ready reporting, including Data Warehouse as part of this work, across 15 data feeds.',
    addedKeywords: ['Data Warehouse'], wovenMissingSkills: ['Data Warehouse'],
    addedMetrics: ['15 data feeds'],
  })
  const { bullets, stripped } = stripDomainHijackWeaves([b], deepPlan)
  assert.equal(stripped.length, 1)
  assert.equal(stripped[0].skill, 'Data Warehouse')
  assert.equal(stripped[0].disposition, 'wall_only_prep_verify')
  assert.equal(stripped[0].kind, 'domain_hijack_weave_stripped')
  assert.ok(!/data warehouse/i.test(bullets[0].rewritten), bullets[0].rewritten)
  assert.ok(!/data warehouse/i.test(bullets[0].proposedRewrite))
  assert.ok(/across 15 data feeds/.test(bullets[0].rewritten),
    `metric clause eaten: ${bullets[0].rewritten}`)
  assert.deepEqual(bullets[0].addedKeywords, [])
  assert.deepEqual(bullets[0].wovenMissingSkills, [])
  // Guard no longer errors: no safety hold for a removed weave.
  const guard = checkBulletEngine({ bullets, weavePlan: deepPlan })
  assert.ok(!guard.errors.some((e) => e.type === 'domain_hijack_weave'),
    JSON.stringify(guard.errors))
})

check('stripSkillMention exact tacked clause does not eat following clause', () => {
  const out = stripSkillMention(
    'Built pipelines for reporting, including Data Warehouse as part of this work, across 15 data feeds.',
    'Data Warehouse')
  assert.equal(out, 'Built pipelines for reporting, across 15 data feeds.')
})

check('undeclared secondary-domain mention stripped (HIPAA in supply chain)', () => {
  const plan = { primaryDomain: 'supply_chain', plans: [
    { skill: 'HIPAA', lane: 'secondary_note', skillDomain: 'healthcare', anchorBulletId: null }] }
  const b = sync({
    bulletId: 'b1', section: 'experience',
    original: 'Manage inventory dashboards in Power BI with DAX measures for warehouse operations.',
    rewritten: 'Manage inventory dashboards in Power BI with DAX measures ensuring HIPAA compliance for warehouse operations.',
    addedKeywords: [],
  })
  const { bullets, stripped } = stripDomainHijackWeaves([b], plan)
  assert.equal(stripped.length, 1)
  assert.ok(!/hipaa/i.test(bullets[0].rewritten), bullets[0].rewritten)
  assert.ok(/inventory dashboards/.test(bullets[0].rewritten))
})

check('no clean cut reverts bullet to original', () => {
  const plan = { primaryDomain: 'supply_chain', plans: [
    { skill: 'HIPAA', lane: 'secondary_note', skillDomain: 'healthcare', anchorBulletId: null }] }
  const original = 'Manage inventory dashboards in Power BI for warehouse operations.'
  const b = sync({
    bulletId: 'b1', section: 'experience', original,
    rewritten: 'HIPAA compliance governs the warehouse reporting dashboards in Power BI.',
    addedKeywords: ['HIPAA'], wovenMissingSkills: ['HIPAA'],
  })
  const { bullets, stripped } = stripDomainHijackWeaves([b], plan)
  assert.equal(stripped.length, 1)
  assert.equal(stripped[0].method, 'reverted_to_original')
  assert.equal(bullets[0].rewritten, original)
  assert.deepEqual(bullets[0].addedKeywords, [])
})

check('true anchored weave kept untouched', () => {
  const b = sync({
    bulletId: 'exp_002_b02', section: 'experience',
    original: 'Built and maintained Power BI and Tableau dashboards showing revenue and operational KPIs from dimensional datasets.',
    rewritten: 'Built and maintained Power BI and Tableau dashboards showing revenue and operational KPIs from dimensional datasets, including KPI Definition as part of this work.',
    addedKeywords: ['KPI Definition'], wovenMissingSkills: ['KPI Definition'],
  })
  const { bullets, stripped } = stripDomainHijackWeaves([b], deepPlan)
  assert.equal(stripped.length, 0)
  assert.ok(/KPI Definition/.test(bullets[0].rewritten))
  assert.deepEqual(bullets[0].addedKeywords, ['KPI Definition'])
})

check('candidate-own skill in original kept even if secondary_note', () => {
  const plan = { primaryDomain: 'healthcare', plans: [
    { skill: 'Data Warehouse', lane: 'secondary_note', skillDomain: 'supply_chain', anchorBulletId: null }] }
  const text = 'Maintained the data warehouse feeding clinical reporting in Snowflake.'
  const b = sync({ bulletId: 'b1', section: 'experience', original: text,
    rewritten: text, addedKeywords: [] })
  const { bullets, stripped } = stripDomainHijackWeaves([b], plan)
  assert.equal(stripped.length, 0)
  assert.equal(bullets[0].rewritten, text)
})

check('duplicate plan: weave_anchor wins over secondary_note duplicate', () => {
  const plan = { plans: [
    { skill: 'Data Warehouse', lane: 'secondary_note', anchorBulletId: null },
    { skill: 'Data Warehouse', lane: 'weave_anchor', anchorBulletId: 'b1' }] }
  const b = sync({ bulletId: 'b1', section: 'experience', original: deepOriginal,
    rewritten: `${deepOriginal.replace(/\.$/, '')}, including Data Warehouse as part of this work.`,
    addedKeywords: ['Data Warehouse'] })
  const { stripped } = stripDomainHijackWeaves([b], plan)
  assert.equal(stripped.length, 0)
})

check('alias-only hijack stripped and aliases synced', () => {
  const clean = 'Design dimensional data models and maintain ETL pipelines in Snowflake for audit-ready reporting.'
  const b = {
    bulletId: 'b1', section: 'experience', original: deepOriginal,
    rewritten: clean, rewrittenText: clean,
    proposedRewrite: `${clean.replace(/\.$/, '')}, including Data Warehouse as part of this work.`,
    addedKeywords: ['Data Warehouse'],
  }
  const { bullets, stripped } = stripDomainHijackWeaves([b], deepPlan)
  assert.equal(stripped.length, 1)
  assert.ok(!/data warehouse/i.test(bullets[0].proposedRewrite))
  assert.ok(!/data warehouse/i.test(bullets[0].rewritten))
})

check('applyJdWeaveFallback strips hijack, anchored weave still lands, gate honest', () => {
  const bullets = [
    sync({ bulletId: 'exp_001_b05', section: 'experience', original: deepOriginal,
      rewritten: 'Design dimensional data models (Star Schema) and maintain ETL/ELT cloud pipelines in Google BigQuery, Cloud SQL, Snowflake, and dbt for audit-ready reporting, including Data Warehouse as part of this work, across 15 data feeds.',
      addedKeywords: ['Data Warehouse'], wovenMissingSkills: ['Data Warehouse'] }),
    sync({ bulletId: 'exp_002_b02', section: 'experience',
      original: 'Built and maintained Power BI and Tableau dashboards showing revenue and operational KPIs from dimensional datasets.',
      rewritten: 'Built and maintained Power BI and Tableau dashboards showing revenue and operational KPIs from dimensional datasets.',
      addedKeywords: [] }),
  ]
  const res = applyJdWeaveFallback(bullets, deepPlan)
  const b05 = res.bullets.find((b) => b.bulletId === 'exp_001_b05')
  assert.ok(!/data warehouse/i.test(b05.rewritten), b05.rewritten)
  assert.ok(/15 data feeds/.test(b05.rewritten))
  assert.ok(res.stripped.some((s) => s.skill === 'Data Warehouse'
    && s.disposition === 'wall_only_prep_verify'))
  assert.ok(res.weaveGate.wallOnlyPrepVerify
    .some((w) => w.skill === 'Data Warehouse'))
  assert.ok(!res.weaveGate.anchoredWoven
    .some((w) => w.skill === 'Data Warehouse'))
  const b02 = res.bullets.find((b) => b.bulletId === 'exp_002_b02')
  assert.ok(/KPI Definition/.test(b02.rewritten), b02.rewritten)
  assert.equal(res.weaveGate.wovenTotal, 1)
})

check('recomputeWeaveGate never counts secondary_note as anchored weave', () => {
  const b = sync({ bulletId: 'exp_001_b05', section: 'experience',
    original: deepOriginal,
    rewritten: `${deepOriginal.replace(/\.$/, '')}, including Data Warehouse as part of this work.`,
    addedKeywords: ['Data Warehouse'], wovenMissingSkills: ['Data Warehouse'] })
  const gate = recomputeWeaveGate([b], deepPlan, null)
  assert.equal(gate.wovenTotal, 0)
  assert.ok(!gate.anchoredWoven.some((w) => w.skill === 'Data Warehouse'))
})

check('repaired hijack strip is small, never a ship hold', () => {
  assert.equal(classifyShipGateReason('domain_hijack_weave_stripped'), 'small')
  assert.equal(classifyShipGateReason('bullet_engine_domain_hijack_weave'), 'safety')
})

console.log(`\n${pass} pass, ${fail} fail`)
process.exit(fail ? 1 : 0)
