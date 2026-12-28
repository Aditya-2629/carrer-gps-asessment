/**
 * Lane C audit faults (28 Dec 2026) — stub only, NO paid API.
 * 3. Admin score != candidate score on old reports (75 vs 69):
 *    canonical stamping on every read incl. admin + old saved
 *    reports; admin and candidate read the same canonical number.
 * 5. Woven floor exactly 6, strip one -> 5 but report still said 6;
 *    >15 prove skills silently dropped (skillsToProve.slice(0,15)).
 * Run: node backend/tests/verify_laneC_score_woven_prove_28dec.js
 */
import assert from 'node:assert/strict'
import {
  stampCanonicalNumbers, canonicalOverallScore, computeCanonicalNumbers,
} from '../utils/unlockedQualityFixes.js'
import { redactReportAsync } from '../utils/redactReportAsync.js'
import { calculateLeadMetrics } from '../controllers/adminLeadController.js'
import { buildBulletEnginePlan } from '../agents/resume/bulletEngine/index.js'
import {
  applyJdWeaveFallback, stripNoSenseWeaves, recomputeWeaveGate,
} from '../agents/resume/bulletEngine/jdWeaveFallback.js'
import {
  buildFullResumeRewritePrompt, runFullResumeRewritePass,
} from '../agents/resume/synthesis/fullResumeRewrite.js'

let pass = 0, fail = 0
async function check(name, fn) {
  try { await fn(); pass += 1; console.log(`PASS ${name}`) } catch (e) {
    fail += 1; console.log(`FAIL ${name}: ${e.message}`)
  }
}

// ── 3. Old report: every legacy alias says 75, canonical math = 69 ──
const oldReport = () => ({
  score: 75, careerScore: 75, gps_score: 75, overallScore: 75,
  career_health_score: { overall: 75, grade: 'B' },
  heroScore: { overall: 75 },
  gps_scores: { gps_score: 75 },
  score_breakdown: {
    resume: { points: 17 }, linkedin: { points: 24 },
    outbound: { points: 17 }, interview: { points: 17 },
  },
  resume_agent: { dashboard: { score: 68, bulletAudit: [
    { original: 'Cut latency 40% for 100k users', verdict: 'helping' }] } },
  linkedin_agent: { dataAvailable: true, score: 72 },
  scores: { outreach: { score: 68 }, interview: { score: 68 } },
})

await check('3a stamp restamps old report: canonical 69 mirrored into every legacy alias', () => {
  const old = oldReport()
  const stamped = stampCanonicalNumbers(old)
  assert.equal(stamped.canonicalNumbers.overallScore, 69)
  for (const k of ['score', 'careerScore', 'gps_score', 'overallScore']) {
    assert.equal(stamped[k], 69, `${k} still raw`)
  }
  assert.equal(stamped.career_health_score.overall, 69)
  assert.equal(stamped.career_health_score.grade, 'B', 'sibling fields kept')
  assert.equal(stamped.heroScore.overall, 69)
  assert.equal(stamped.gps_scores.gps_score, 69)
  assert.equal(canonicalOverallScore(old), 69)
  // Stored doc untouched (read-copy only).
  assert.equal(old.score, 75)
  assert.equal(old.career_health_score.overall, 75)
  assert.equal(old.canonicalNumbers, undefined)
})

await check('3b admin lead metrics read canonical 69, not raw 75', () => {
  const lead = calculateLeadMetrics({
    _id: 'u1', email: 'a@b.com', aiReport: oldReport(), answers: {},
  })
  assert.equal(lead.overallScore, 69)
  assert.equal(lead.atsScore, 69)
})

await check('3c candidate reads (unlocked + locked teaser) read canonical 69', async () => {
  const unlocked = await redactReportAsync(oldReport(),
    { teaserModeEnabled: true, reportUnlocked: true })
  assert.equal(unlocked.canonicalNumbers.overallScore, 69)
  assert.equal(unlocked.score, 69)
  assert.equal(unlocked.career_health_score.overall, 69)
  const locked = await redactReportAsync(oldReport(),
    { teaserModeEnabled: true, reportUnlocked: false })
  assert.equal(locked.canonicalNumbers.overallScore, 69,
    'locked teaser canonical == unlocked canonical')
  if (typeof locked.score === 'number') assert.equal(locked.score, 69)
  if (locked.career_health_score && typeof locked.career_health_score === 'object'
      && typeof locked.career_health_score.overall === 'number') {
    assert.equal(locked.career_health_score.overall, 69)
  }
})

await check('3d partial admin projection (canonical inputs selected) restamps to 69', () => {
  // Shape after CANONICAL_SCORE_SELECT projection on an old report.
  const projected = {
    career_health_score: { overall: 75 }, gps_score: 75, score: 75,
    score_breakdown: oldReport().score_breakdown,
    resume_agent: { dashboard: { score: 68 } },
    linkedin_agent: { score: 72, dataAvailable: true },
    scores: { outreach: { score: 68 }, interview: { score: 68 } },
  }
  assert.equal(canonicalOverallScore(projected), 69)
})

await check('3e stale stored stamp loses to full inputs; good stamp survives redacted copy', () => {
  const stale = { ...oldReport(), canonicalNumbers: { overallScore: 75 } }
  assert.equal(computeCanonicalNumbers(stale).overallScore, 69,
    'full inputs restamp over stale stamp')
  const redactedCopy = {
    score: 69, canonicalNumbers: { overallScore: 69, measuredPillars: 4 },
    resume_agent: { dashboard: { score: 68 } },
  }
  assert.equal(computeCanonicalNumbers(redactedCopy).overallScore, 69,
    'degraded copy keeps stored stamp instead of partial overwrite')
  assert.equal(canonicalOverallScore(redactedCopy), 69)
})

await check('3f partial report: no invented overall, legacy fallback only', () => {
  const partial = {
    career_health_score: { overall: 55 },
    resume_agent: { dashboard: { score: 68 } },
    linkedin_agent: { dataAvailable: false, score: null },
  }
  const stamped = stampCanonicalNumbers(partial)
  assert.equal(stamped.canonicalNumbers.overallScore, null)
  assert.equal(stamped.career_health_score.overall, 55,
    'partial sum never labelled /100 overall')
  assert.equal(canonicalOverallScore(partial), 55)
})

// ── 5a. Woven floor exactly 6, strip one -> report says 5 ──
const item = (bulletId, text) => ({
  bulletId, section: 'experience', company: 'SampleCo',
  roleTitle: 'Software Engineer', isCurrentRole: false, text,
})
const ev = (skill, count) => ({ skill, count, totalJds: 50 })
const sixBullets = [
  item('b1', 'Fixed defects and bugs in payment APIs, tracing root causes with the QA team'),
  item('b2', 'Resolved production issues and incidents for the support team during releases'),
  item('b3', 'Ran regression testing and UAT checks with business users before each release'),
  item('b4', 'Automated deployment pipelines for Spring Boot services across environments'),
  item('b5', 'Built REST APIs with Spring Boot and MongoDB for patient records'),
  item('b6', 'Ran data quality checks on reporting tables before weekly stakeholder reporting'),
  item('b7', 'Gathered requirements with stakeholders and wrote acceptance criteria for workflow changes'),
  item('b8', 'Traced reporting anomalies back to their root causes in source systems'),
]
const plan6 = buildBulletEnginePlan({
  bulletItems: sixBullets,
  missingSkillsEvidence: [
    ev('troubleshooting', 5), ev('debugging', 5), ev('Test Automation', 8),
    ev('CI/CD', 9), ev('JSON', 7), ev('Stakeholder Management', 6),
  ],
  jdSampleSize: 50,
})

await check('5a woven floor 6, final strip one -> recomputed wovenTotal 5, honest status/note', () => {
  const writer = sixBullets.map((b) => ({
    bulletId: b.bulletId, section: 'experience', original: b.text,
    rewritten: `${b.text}.`, addedKeywords: [], addedMetrics: [],
  }))
  const r = applyJdWeaveFallback(writer, plan6.weavePlan)
  assert.equal(r.weaveGate.wovenTotal, 6, JSON.stringify(r.weaveGate))
  assert.equal(r.weaveGate.status, 'anchored_weave_target_met')
  // Final pass strips one woven skill from the shipped text +
  // declarations (the exact 6 -> 5 fault).
  const victim = r.weaveGate.anchoredWoven[0]
  const finalBullets = r.bullets.map((b) => {
    if (b.bulletId !== victim.bulletId) return b
    return {
      ...b, rewritten: `${b.original}.`,
      addedKeywords: (b.addedKeywords || [])
        .filter((k) => k.toLowerCase() !== victim.skill.toLowerCase()),
      wovenMissingSkills: (b.wovenMissingSkills || [])
        .filter((k) => k.toLowerCase() !== victim.skill.toLowerCase()),
    }
  })
  const gate = recomputeWeaveGate(finalBullets, plan6.weavePlan, r.weaveGate)
  assert.equal(gate.wovenTotal, 5, JSON.stringify(gate))
  assert.equal(gate.shortfall, 1)
  assert.equal(gate.status, 'shortfall_anchored_unwoven')
  assert.equal(gate.honestShortfall, false)
  assert.equal(gate.wovenTotalBeforeFinalPass, 6)
  assert.match(gate.note, /wovenTotal 5/)
  assert.ok(!gate.anchoredWoven.some((w) => w.skill === victim.skill))
  assert.ok(gate.remainingAnchoredUnwoven
    .some((x) => x.skill === victim.skill), 'stripped skill reported unwoven')
})

await check('5b duplicate declared skill in two bullets counts once', () => {
  const writer = sixBullets.map((b) => ({
    bulletId: b.bulletId, section: 'experience', original: b.text,
    rewritten: `${b.text}.`, addedKeywords: [], addedMetrics: [],
  }))
  const r = applyJdWeaveFallback(writer, plan6.weavePlan)
  const first = r.weaveGate.anchoredWoven[0]
  const dup = r.bullets.map((b) => (b.bulletId === 'b8'
    ? { ...b, rewritten: `${b.rewritten} ${first.skill}`,
        addedKeywords: [...(b.addedKeywords || []), first.skill] }
    : b))
  const gate = recomputeWeaveGate(dup, plan6.weavePlan, r.weaveGate)
  assert.equal(gate.wovenTotal, 6, 'duplicate must not inflate past floor')
})

// ── 5c. >15 prove skills: all processed, counted, prep-visible ──
const prove20 = Array.from({ length: 20 }, (_, i) => `ProveSkill${i + 1}`)
const canonical20 = {
  summary: { text: 'Software engineer building APIs and reporting tools.' },
  experiences: [{
    company: 'SampleCo', role: 'Software Engineer',
    dates: 'Jan 2022 - Dec 2024', isCurrent: false,
    bullets: [
      { id: 'experience_0_b0', text: 'Built REST APIs with Spring Boot and MongoDB for patient records' },
      { id: 'experience_0_b1', text: 'Fixed defects and bugs in payment APIs, tracing root causes with the QA team' },
    ],
  }],
  projects: [], skills: ['SQL', ...prove20],
  certifications: [], achievements: [], languages: [], links: [], education: [],
}

await check('5c brief + planner process all 20 prove skills (no slice(0,15))', () => {
  const { brief, bulletEnginePlan } = buildFullResumeRewritePrompt({
    canonicalResume: canonical20, targetRole: 'Software Engineer',
    skillsToProve: prove20, jdSampleSize: 50,
  })
  assert.equal(brief.skillsToProve.length, 20)
  assert.deepEqual(brief.proveSkills,
    { total: 20, processed: 20, overflowCount: 0, overflow: [] })
  const planned = new Set(bulletEnginePlan.weavePlan.plans
    .map((p) => p.skill.toLowerCase()))
  for (const sk of prove20) {
    assert.ok(planned.has(sk.toLowerCase()), `${sk} has no plan disposition`)
  }
  const dispositioned = bulletEnginePlan.weavePlan.plans
    .filter((p) => prove20.some((sk) => sk.toLowerCase() === p.skill.toLowerCase()))
  assert.equal(dispositioned.length, 20)
  for (const p of dispositioned) {
    assert.ok(['weave_anchor', 'prep_doc_only', 'secondary_note', 'already_proven']
      .includes(p.lane), `${p.skill} lane ${p.lane}`)
  }
})

await check('5d rewrite pass (stub LLM): prove accounting + prep entries cover 16th-20th', async () => {
  const script = [
    {
      rewrittenSummary: 'Software engineer building Spring Boot APIs and fixing payment defects.',
      categorizedSkills: { 'Core Skills': ['SQL', ...prove20] },
      certifications: [], achievements: [], languages: [], links: [],
      education: [], projects: [],
      bullets: [
        { bulletId: 'experience_0_b0', rewritten: 'Built REST APIs with Spring Boot and MongoDB for patient records.', isNewAdded: false, addedMetrics: [], addedKeywords: [], focusNote: 's' },
        { bulletId: 'experience_0_b1', rewritten: 'Fixed defects and bugs in payment APIs, tracing root causes with the QA team.', isNewAdded: false, addedMetrics: [], addedKeywords: [], focusNote: 's' },
      ],
    },
    { verdict: 'pass', issues: [] },
  ]
  const rw = await runFullResumeRewritePass({
    canonicalResume: canonical20, targetRole: 'Software Engineer',
    skillsToProve: prove20, jdSampleSize: 50,
    llmGenerate: async () => ({
      text: JSON.stringify(script.shift() || { verdict: 'pass', issues: [] }),
      provider: 'openrouter', actualModel: 'openai/gpt-oss-120b',
    }),
  })
  const accounting = rw.qualityGate.bulletEngine.proveSkills
  assert.equal(accounting.total, 20, JSON.stringify(accounting))
  assert.equal(accounting.processed, 20)
  assert.equal(accounting.overflowCount, 0)
  assert.equal(
    accounting.woven.length + accounting.alreadyProven.length +
    accounting.prepVerify.length, 20, 'every prove skill dispositioned')
  const prepSkills = new Set((rw.prepDocEntries || [])
    .filter((e) => e.skill).map((e) => e.skill.toLowerCase()))
  for (const sk of accounting.prepVerify) {
    assert.ok(prepSkills.has(sk.toLowerCase()), `${sk} missing prep entry`)
  }
  for (const sk of prove20.slice(15)) {
    assert.ok(accounting.entries.some((e) => e.skill === sk),
      `${sk} (16th+) silently dropped`)
  }
  // Final woven gate agrees with shipped bullets.
  const gate = rw.qualityGate.bulletEngine.jdWeaveFallback.weaveGate
  assert.equal(gate.recomputedFromFinalBullets, true)
  assert.equal(gate.wovenTotal, gate.anchoredWoven.length)
  for (const w of gate.anchoredWoven) {
    const b = rw.bullets.find((x) => x.bulletId === w.bulletId)
    assert.ok(b && b.rewritten.toLowerCase().includes(w.skill.toLowerCase()),
      `${w.skill} counted but not in shipped bullet`)
  }
})

console.log(`\n${pass} passed, ${fail} failed`)
if (fail) process.exit(1)
