// Check 53 (28 Dec 2026, hostile-stub Sahil hold): shipped summary
// "…REST APIs, and JSON validation to support…" held resume/prep as
// safety quality_lanes_check_53. Trace: candidate's ORIGINAL bullet
// said "including JSON field checks"; the rewrite dropped JSON from
// that shipped bullet, and check-53 backing counted shipped bullets
// only, so a true claim read as unbacked. The strip also had no
// shape for "and <ACR> <noun> to …", so repair left it unresolved.
//
// SIMPLE DYNAMIC RULE (any candidate, no name patches):
//   Backing = candidate work evidence: shipped bullets OR the
//   candidate's original bullets OR role title/company. The original
//   summary cannot back itself and the (JD-grown) skills wall cannot
//   back a summary claim. Rewrite detail-loss is not a false claim:
//   an acronym proven by an original bullet is KEPT, never stripped
//   or held. An acronym proven nowhere in candidate evidence is
//   truly unbacked and is stripped clause-cleanly at the final
//   shipped re-audit, including acronym+noun list/coordination
//   shapes; unrepairable shapes (sentence subject) still hold
//   honestly via the existing code-summary/unresolved ladder.
// NO paid, NO push.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {
  unbackedSummaryAcronyms, repairUnbackedSummaryAcronyms,
  resolveShippedSummaryCheck53, enforceAll,
} from '../agents/resume/validation/codeEnforcement.js'
import { auditChecklist }
  from '../agents/resume/validation/checklistAudit.js'

let pass = 0, fail = 0
const ck = (name, fn) => {
  try { fn(); pass++; console.log(`PASS ${name}`) } catch (e) {
    fail++; console.log(`FAIL ${name}: ${e.message}`) }
}
const GARBLE = /\b(?:on|in|with|and|or)\s+(?:and|or)\b|,\s*,|\s,|,\s*\./

// Sahil-shaped fixture (dynamic: same shapes, any candidate).
const shippedSummary = 'Healthcare Business Analyst with 6 years of '
  + 'experience across payer and technology environments. Uses SQL, '
  + 'Python, Power BI, Tableau, REST APIs, and JSON validation to '
  + 'support operational analysis and system changes. Identified '
  + '$1.5M+ in estimated annual cost-containment opportunities and '
  + 'contributed to approximately $120K in cost avoidance.'
const shippedCorpus = 'Built SQL and Python reports in Power BI and '
  + 'Tableau. Documented requirements for REST API payload reviews, '
  + 'including data integration as part of this work.'
const originalBullet = 'Documented payer data-exchange requirements; '
  + 'worked with technical and QA teams on REST API payload reviews, '
  + 'including JSON field checks.'

ck('fault reproduced: shipped-only backing flags JSON unbacked', () => {
  assert.deepEqual(
    unbackedSummaryAcronyms(shippedSummary, shippedCorpus), ['JSON'])
})
ck('true backed kept: original-bullet evidence backs JSON', () => {
  const corpus = `${shippedCorpus} ${originalBullet}`
  assert.deepEqual(unbackedSummaryAcronyms(shippedSummary, corpus), [])
  const r = resolveShippedSummaryCheck53({
    summary: shippedSummary, codeSummary: '', backingCorpus: corpus })
  assert.equal(r.source, 'writer')
  assert.equal(r.summary, shippedSummary)
  assert.deepEqual(r.remaining, [])
  assert.equal(r.flag, null)
})
ck('audit check53: original bullet backs, no fail', () => {
  const audit = auditChecklist([
    { rewritten: 'Built SQL and Python reports in Power BI and Tableau '
        + 'for REST API payload reviews.',
      original: originalBullet, section: 'experience' },
  ], { summary: shippedSummary })
  assert.deepEqual(audit.summarySentenceRepeat.unbackedSummaryTerms, [])
  assert.equal(audit.summarySentenceRepeat.status, 'pass',
    JSON.stringify(audit.summarySentenceRepeat))
})
ck('original summary/wall alone do NOT back (Alekya AWS/AI guard)', () => {
  // Corpus = shipped + original bullets, neither containing AWS/AI;
  // the fact they sat in the candidate summary/wall is not passed in.
  const s = 'Senior developer with 6 years remediating WCAG gaps '
    + 'across 50+ pages with React. Experience spans Docker, CI/CD '
    + 'on AWS and Azure, and Generative AI (RAG, LangChain), '
    + 'sustaining 95%+ scores for banking teams in production.'
  const corpus = 'Remediated WCAG gaps with React. Deployed Docker '
    + 'services with CI/CD on Azure. Built RAG chatbot with LangChain.'
  const r = resolveShippedSummaryCheck53({
    summary: s, codeSummary: '', backingCorpus: corpus })
  assert.equal(r.source, 'writer_repaired')
  assert.deepEqual([...r.removed].sort(), ['AI', 'AWS'])
  assert.ok(!/\bAWS\b|\bAI\b/.test(r.summary), r.summary)
  assert.ok(!GARBLE.test(r.summary), r.summary)
})
ck('truly unbacked acronym+noun coordination stripped at final audit', () => {
  // Same Sahil shape, but JSON proven nowhere: strip, do not hold.
  const r = resolveShippedSummaryCheck53({
    summary: shippedSummary, codeSummary: '',
    backingCorpus: shippedCorpus })
  assert.equal(r.source, 'writer_repaired', JSON.stringify(r))
  assert.deepEqual(r.removed, ['JSON'])
  assert.deepEqual(r.remaining, [])
  assert.ok(r.summary.includes('REST APIs to support'), r.summary)
  assert.ok(!/\bJSON\b/.test(r.summary), r.summary)
  assert.ok(r.summary.includes('$1.5M+') && r.summary.includes('$120K'),
    r.summary)
  assert.ok(!GARBLE.test(r.summary), r.summary)
})
ck('truly unbacked acronym+noun list shapes stripped clean', () => {
  const cases = [
    ['Uses SQL, JSON validation, Python and Tableau to support '
      + 'operational analysis for payer teams in production today.',
      'Uses SQL, Python and Tableau to support'],
    ['Uses JSON validation and SQL to support operational analysis '
      + 'for payer teams in production environments today.',
      'Uses SQL to support'],
    ['Uses SQL and Python, with JSON validation, to support '
      + 'operational analysis for payer teams in production today.',
      null], // shape may stay unresolved; must never garble
  ]
  for (const [tail, expect] of cases) {
    const s = 'Healthcare Business Analyst with 6 years of experience '
      + 'across payer environments, identified $1.5M+ in savings. '
      + tail
    const r = resolveShippedSummaryCheck53({
      summary: s, codeSummary: '', backingCorpus: shippedCorpus })
    if (expect) {
      assert.equal(r.source, 'writer_repaired', `${tail} -> ${JSON.stringify(r)}`)
      assert.ok(r.summary.includes(expect), r.summary)
      assert.ok(!GARBLE.test(r.summary), r.summary)
    } else {
      assert.ok(r.source === 'writer_repaired'
        ? !GARBLE.test(r.summary) && !/\bJSON\b/.test(r.summary)
        : r.summary === s, JSON.stringify(r))
    }
  }
})
ck('generic repair (earlier lanes) unchanged without final-audit opt-in', () => {
  const r = repairUnbackedSummaryAcronyms(shippedSummary, shippedCorpus)
  assert.equal(r.changed, false)
  assert.deepEqual(r.remaining, ['JSON'])
})
ck('unrepairable subject acronym still holds honestly', () => {
  const s = 'JSON is the core strength behind six years of SQL '
    + 'delivery for payer teams, identified $1.5M+ in estimated '
    + 'annual cost-containment opportunities across operational '
    + 'analysis and system changes in production environments.'
  const r = resolveShippedSummaryCheck53({
    summary: s, codeSummary: '', backingCorpus: shippedCorpus })
  assert.equal(r.source, 'writer_unresolved')
  assert.equal(r.summary, s)
  assert.deepEqual(r.remaining, ['JSON'])
})
ck('enforceAll: original-bullet-backed JSON kept, no rebuild/strip', () => {
  const enf = enforceAll({
    summary: 'Healthcare Business Analyst with 6 years of experience '
      + 'who identified $1.5M+ in estimated annual cost-containment '
      + 'opportunities across payer environments. Uses SQL, Python, '
      + 'Power BI, Tableau, REST APIs, and JSON validation to support '
      + 'operational analysis and system changes for payer teams.',
    headline: 'Healthcare Business Analyst',
    roles: [{ title: 'Healthcare Business Analyst', company: 'Payer Co',
      dates: '2020 - Present',
      bullets: ['Built SQL and Python reports in Power BI and Tableau.',
        'Documented requirements for REST API payload reviews, '
        + 'including data integration as part of this work.'] }],
    projects: [],
    skillsLines: [{ category: 'Data', names: ['SQL', 'Python'] }],
    originalBullets: [originalBullet],
  }, { claimableYears: 6 })
  assert.ok(enf.resume.summary.includes('JSON validation'),
    enf.resume.summary)
  assert.ok(!enf.applied.some((a) =>
    a.includes('unbacked-acronym-removed:JSON')
    || a.startsWith('summary-code-rebuild')), JSON.stringify(enf.applied))
})
ck('FRR wiring: shipped check53 corpus includes original bullets', () => {
  const src = fs.readFileSync(new URL(
    '../agents/resume/synthesis/fullResumeRewrite.js', import.meta.url),
    'utf8')
  const at = src.indexOf('const backingCorpus =')
  assert.ok(at > 0)
  const block = src.slice(at, at + 600)
  assert.ok(/b\.original/.test(block),
    `backingCorpus must include original-bullet evidence: ${block}`)
})
console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
