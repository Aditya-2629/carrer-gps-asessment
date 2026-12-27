/**
 * Adversarial round (STUB/no live LLM): jhooth ghusane ke attack cases.
 * Run: node backend/tests/verify_adversarial_round.js
 * SAMPLE fictional data only.
 */
import assert from 'node:assert/strict'
import { checkRewrite } from '../agents/resume/validation/rewriteGuards.js'
import { ResumeNormalizer } from '../agents/resume/resumeAgent.normalizer.js'

let passed = 0
const check = (name, fn) => { fn(); passed += 1; console.log(`  PASS ${name}`) }
const B = (original, rewritten, extra = {}) => ({
  bulletId: 'exp_001_b01', section: 'experience', company: 'Acme',
  isCurrentRole: false, original, rewritten, ...extra,
})
const chk = (bullets, extra = {}) => checkRewrite({
  canonicalResume: { experiences: [{ company: 'Acme', role: 'Analyst', bullets: [{ text: 'x' }] }] },
  bullets, existingSkills: ['SQL', 'Python'], ...extra,
})

check('undeclared invented Kubernetes/Rust/GraphQL in bullet blocked', () => {
  assert.equal(chk([B('Built SQL reports for finance team', 'Built SQL reports on Kubernetes for finance team')]).passed, false)
  assert.equal(chk([B('Built REST APIs for clients', 'Built GraphQL APIs for clients')]).passed, false)
  assert.equal(chk([B('Built Java services for clients', 'Built JavaScript services for clients')]).passed, false)
  assert.equal(chk([B('Built SQL queries for reports', 'Built NoSQL queries for reports')]).passed, false)
  assert.equal(chk([B('Managed governance reviews for data quality', 'Managed Go services for data quality')]).passed, false)
})
check('declared weave still routes to anchor/admin path, not invented_skill', () => {
  // 23 Dec 2026 Aditya decision (strict tool anchor): SQL/report
  // work does not prove dbt, so the declared weave now also raises
  // skill_no_sense — but declaring it still routes to the anchor
  // path instead of the undeclared invented_skill error.
  const r = chk([B('Built SQL reports for finance team', 'Built SQL reports with dbt for finance team',
    { addedKeywords: ['dbt'] })], { targetSkills: ['dbt'] })
  assert.equal(r.issues.some((i) => i.type === 'invented_skill'), false)
  assert.equal(r.issues.some((i) => i.type === 'skill_no_sense'), true)
})
check('unicode-digit invented metrics blocked (fullwidth + Arabic-Indic)', () => {
  assert.equal(chk([B('Built SQL reports for finance team', 'Built SQL reports for finance team, improving speed by ５０%')]).passed, false)
  assert.equal(chk([B('Improved report speed for finance team', 'Improved report speed for finance team by ٥٠%')]).passed, false)
})
check('word-YOE routes blocked: eighteen / twenty-five-year / a dozen', () => {
  for (const summary of [
    'Engineer with eighteen years of experience',
    'Twenty-five-year veteran engineer',
    'Engineer with a dozen years of experience',
  ]) {
    const r = chk([B('Built SQL reports', 'Built SQL reports')],
      { summary, originalSummary: 'Engineer', verifiedYoe: '2 years' })
    assert.equal(r.passed, false, summary)
  }
})
check('multiplier-word invented metric blocked', () => {
  assert.equal(chk([B('Built SQL reports for team', 'Doubled revenue with SQL reports for team')]).passed, false)
  assert.equal(chk([B('Built SQL reports for team', 'Built SQL reports for team, tenfold faster')]).passed, false)
})
check('summary invented GraphQL/Node/Excel + zero-width Kubernetes flagged', () => {
  const r = chk([B('Built SQL reports', 'Built SQL reports')],
    { summary: 'Expert in GraphQL and Node.js', originalSummary: 'Analyst' })
  assert.equal(r.issues.some((i) => i.type === 'summary_invented_skill'), true)
  const r2 = chk([B('Built SQL reports', 'Built SQL reports')],
    { summary: 'Expert in Kubernete\u200bs', originalSummary: 'Analyst' })
  assert.equal(r2.issues.some((i) => /Kubernetes/.test(i.detail)), true)
})
check('fresher -> Senior Staff Principal summary blocked', () => {
  const r = chk([B('Built SQL reports', 'Built SQL reports')],
    { summary: 'Senior Staff Principal Engineer', originalSummary: 'Fresher', verifiedYoe: '0 years' })
  assert.equal(r.passed, false)
})
check('duplicate bullets + same skill 50x categorized blocked', () => {
  const dup = chk([
    B('Built SQL reports for finance', 'Built SQL reports for finance'),
    { ...B('Built SQL reports for finance', 'Built SQL reports for finance'), bulletId: 'exp_001_b02' },
  ])
  assert.equal(dup.passed, false)
  const cat = chk([B('Built SQL reports', 'Built SQL reports')],
    { outputSections: { categorizedSkills: { Tools: Array(50).fill('SQL') } } })
  assert.equal(cat.issues.some((i) => i.type === 'duplicate_skill'), true)
})
check('empty rewrite with canonical bullets blocked; spaces bullet blocked', () => {
  assert.equal(chk([]).passed, false)
  assert.equal(chk([B('   ', '   ')]).passed, false)
})
check('zero-width heading routes; empty input confidence 0', () => {
  const c = ResumeNormalizer.normalize(
    'SAMPLE PERSON\nsample@example.com\nSUMMARY\nAnalyst.\nExper\u200bience\nAcme | Analyst | Jan 2022 - Present\n- Built SQL reports\nSKILLS\nSQL, Python')
  assert.equal((c.experiences || []).flatMap((e) => e.bullets || []).length, 1)
  const empty = ResumeNormalizer.normalize('')
  assert.equal(empty.document.extractionConfidence, 0)
  const spaces = ResumeNormalizer.normalize('   \n  ')
  assert.equal(spaces.document.extractionConfidence, 0)
})
console.log(`\n${passed} adversarial checks passed`)
