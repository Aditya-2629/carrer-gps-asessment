// Verify10 leftover (28 Dec 2026): shipped writer summary unbacked
// AWS/AI (check 53) was never re-audited as shipped — the quality
// lane audited its code summary, FRR discarded that summary and
// adopted the writer summary + the lane gate verdict.
// Fix: resolveShippedSummaryCheck53 re-audits the adopted summary
// against the final shipped bullets in FRR (repair clause-cleanly,
// else adopt the retained lane code summary, else honest 53 block
// + admin flag); same repair in enforceAll + gate-loop deterministic
// repairs; codeSmallSummaryRepair no longer naive-strips into
// garble ("CI/CD on and Azure, and Generative (RAG...)" shipped
// valid); lane summary scoring counts project bullets as backing.
// Zero paid, stub/replay only.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {
  unbackedSummaryAcronyms, repairUnbackedSummaryAcronyms,
  resolveShippedSummaryCheck53, enforceAll, buildCodeSummary,
} from '../agents/resume/validation/codeEnforcement.js'
import { deterministicRepairs }
  from '../agents/resume/validation/gateRepairLoop.js'
import { codeSmallSummaryRepair, scoreSummaryVersion }
  from '../agents/resume/validation/qualityLanes.js'
import { auditChecklist }
  from '../agents/resume/validation/checklistAudit.js'

let pass = 0, fail = 0
const ck = (name, fn) => {
  try { fn(); pass++; console.log(`PASS ${name}`) } catch (e) {
    fail++; console.log(`FAIL ${name}: ${e.message}`) }
}
const GARBLE = /\b(?:on|in|with|and|or)\s+(?:and|or)\b|Generative\s*\(|,\s*,|\s,/

// --- verify10 replay: exact shipped summary + shipped bullets ---
const reportPath = '/home/hatch/workspace/your_files/alekya-gptoss-verify10-28dec/report.json'
if (fs.existsSync(reportPath)) {
  const d = JSON.parse(fs.readFileSync(reportPath, 'utf8'))
  const bullets = d.allBulletRewrites.map((b) => ({
    rewritten: b.rewritten, section: b.section }))
  const shipped = d.resume_agent.summaryOptimization.shippedSummary
  const corpus = bullets.map((b) => b.rewritten).join(' ')
  ck('verify10 replay: shipped summary unbacked = AWS, AI', () => {
    assert.deepEqual(unbackedSummaryAcronyms(shipped, corpus),
      ['AWS', 'AI'])
  })
  const r = resolveShippedSummaryCheck53({
    summary: shipped, codeSummary: '', backingCorpus: corpus })
  ck('verify10 replay: writer summary repaired, not rebuilt away', () => {
    assert.equal(r.source, 'writer_repaired')
    assert.deepEqual(r.removed, ['AWS', 'AI'])
    assert.deepEqual(r.remaining, [])
    assert.ok(r.summary.includes('CI/CD on Azure'), r.summary)
    assert.ok(r.summary.includes('and RAG, LangChain, LangGraph'),
      r.summary)
    assert.ok(!/\bAWS\b|\bAI\b/.test(r.summary), r.summary)
    assert.ok(!GARBLE.test(r.summary), r.summary)
    // Facts/numbers/coverage preserved; wall claim untouched (flag).
    for (const keep of ['6+ years', '30%', '95%+', 'MERN', 'Azure',
      'Angular', 'FastAPI']) assert.ok(r.summary.includes(keep), keep)
    assert.ok(r.summary.split(/\s+/).length >= 40)
    assert.equal(r.flag.kind, 'summary_unbacked_acronym_repaired')
  })
  ck('verify10 replay: check53 audit passes on repaired shipped text', () => {
    const skillsLines = Object.entries(d.categorizedSkills)
      .map(([category, names]) => ({ category, names: [...names] }))
    const audit = auditChecklist(bullets,
      { summary: r.summary, skillsLines })
    assert.equal(audit.summarySentenceRepeat.status, 'pass',
      JSON.stringify(audit.summarySentenceRepeat))
  })
} else console.log('SKIP verify10 replay: report.json not present')

// --- clause shapes ---
const corpus = 'Built React dashboards with RAG and LangChain. '
  + 'Deployed Docker services with CI/CD on Azure, cutting turnaround 30%. '
  + 'Remediated WCAG gaps across 50+ pages sustaining 95%+ scores.'
const base = 'Senior developer with 6 years remediating WCAG gaps across 50+ pages with React. '
ck('coordination + modifier-paren repaired clean (old garble shape)', () => {
  const s = base + 'Experience spans Docker, CI/CD on AWS and Azure, '
    + 'and Generative AI (RAG, LangChain), sustaining 95%+ scores.'
  const r = repairUnbackedSummaryAcronyms(s, corpus)
  assert.ok(r.changed && !r.remaining.length, JSON.stringify(r))
  assert.ok(r.summary.includes('CI/CD on Azure'), r.summary)
  assert.ok(r.summary.includes('and RAG, LangChain'), r.summary)
  assert.ok(!GARBLE.test(r.summary), r.summary)
})
ck('slash / list / prep-end / adjective shapes', () => {
  const cases = [
    ['Experience spans AWS/Azure delivery and React dashboards for banking teams today.',
      'Experience spans Azure delivery'],
    ['Experience spans React, AI, and Docker delivery for banking teams in production today.',
      'Experience spans React and Docker'],
    ['Experience spans React and Docker delivery, with deep expertise in AWS.',
      'deep expertise.'],
    ['Experience spans AI tools and React dashboards for banking teams in production today.',
      'Experience spans tools and React'],
    ['Experience spans AI-powered tools and React dashboards for banking teams today.',
      'Experience spans tools and React'],
  ]
  for (const [tail, expect] of cases) {
    const r = repairUnbackedSummaryAcronyms(base + tail, corpus)
    assert.ok(r.changed && !r.remaining.length,
      `${tail} -> ${JSON.stringify(r)}`)
    assert.ok(r.summary.includes(expect), r.summary)
    assert.ok(!GARBLE.test(r.summary), r.summary)
  }
})
ck('backed acronym untouched; exempt degree acronym untouched', () => {
  const s = base + 'Experience spans RAG, LangChain and Docker delivery for banking teams. Holds an MBA.'
  const r = repairUnbackedSummaryAcronyms(s, corpus)
  assert.equal(r.changed, false); assert.equal(r.summary, s)
})
ck('unrepairable subject acronym: original kept, honestly remaining', () => {
  const s = 'AWS is the core strength behind six years of React delivery for banking teams, remediating WCAG gaps across 50+ pages and sustaining 95%+ Lighthouse scores in production.'
  const r = repairUnbackedSummaryAcronyms(s, corpus)
  assert.equal(r.changed, false)
  assert.equal(r.summary, s)
  assert.deepEqual(r.remaining, ['AWS'])
})

// --- resolve: code adoption / unresolved block ---
const codeSummary = 'Senior developer with 6 years of experience who remediated WCAG gaps across 50+ pages with React and Docker. Core tools include React, RAG, LangChain. Day-to-day work covers Azure delivery for banking and healthcare teams in production releases with documented validation and clear stakeholder reporting each cycle.'
ck('unrepairable writer + clean code summary -> code adopted + flag', () => {
  const s = 'AWS is the core strength behind six years of React delivery for banking teams, remediating WCAG gaps across 50+ pages and sustaining 95%+ Lighthouse scores in production.'
  const r = resolveShippedSummaryCheck53({
    summary: s, codeSummary, backingCorpus: corpus })
  assert.equal(r.source, 'code_summary_adopted')
  assert.equal(r.summary, codeSummary)
  assert.equal(r.flag.kind, 'summary_code_summary_adopted')
})
ck('unrepairable writer + no clean code -> unresolved, writer kept', () => {
  const s = 'AWS is the core strength behind six years of React delivery for banking teams, remediating WCAG gaps across 50+ pages and sustaining 95%+ Lighthouse scores in production.'
  const r = resolveShippedSummaryCheck53({
    summary: s, codeSummary: 'AWS is also unbacked here and far too short.',
    backingCorpus: corpus })
  assert.equal(r.source, 'writer_unresolved')
  assert.equal(r.summary, s)
  assert.deepEqual(r.remaining, ['AWS'])
  assert.equal(r.flag.kind, 'summary_unbacked_acronym_unresolved')
})
ck('clean writer summary ships unchanged, no flag', () => {
  const s = base + 'Experience spans RAG, LangChain, Docker and CI/CD on Azure, sustaining 95%+ scores for banking teams.'
  const r = resolveShippedSummaryCheck53({
    summary: s, codeSummary, backingCorpus: corpus })
  assert.equal(r.source, 'writer'); assert.equal(r.summary, s)
  assert.equal(r.flag, null)
})

// --- lane scoring: project bullet backs acronym/number ---
const resume = {
  headline: 'Senior Full Stack Software Developer',
  roles: [{ title: 'Senior Full Stack Software Developer',
    company: 'Collabera', dates: 'April 2025 - Present',
    bullets: [
      'Remediated WCAG gaps across 50+ pages with React and TypeScript, sustaining 95%+ Lighthouse scores.',
      'Deployed Docker/Kubernetes services with CI/CD on Azure, cutting release turnaround by 30%.'] }],
  projects: [{ title: 'Projects', bullets: [
    'Built RAG chatbot with LangChain and LangGraph over 1,000+ document chunks.'] }],
  skillsLines: [{ category: 'Frontend', names: ['React', 'TypeScript'] }],
}
ck('scoreSummaryVersion: project-backed RAG is not unbacked', () => {
  const s = 'Senior Full Stack Software Developer with 6 years delivering accessible web applications in banking and healthcare, remediating WCAG gaps across 50+ pages. Experience spans React, TypeScript, Docker/Kubernetes, CI/CD on Azure, and RAG with LangChain, sustaining 95%+ Lighthouse scores.'
  const scored = scoreSummaryVersion(s, resume, { claimableYears: 6 })
  assert.ok(!scored.issues.some((i) => i.startsWith('unbacked-acronym')),
    JSON.stringify(scored.issues))
})
ck('codeSmallSummaryRepair: no garble-valid strip', () => {
  const s = 'Senior Full Stack Software Developer with 6 years delivering accessible web applications in banking and healthcare, remediating WCAG gaps across 50+ pages. Experience spans React, TypeScript, Docker/Kubernetes, CI/CD on AWS and Azure, and Generative AI (RAG, LangChain, LangGraph), sustaining 95%+ Lighthouse scores for banking and healthcare teams in production.'
  const r = codeSmallSummaryRepair(
    { summary: s, issues: ['unbacked-acronym:AWS,AI'] },
    resume, { claimableYears: 6 })
  assert.ok(r, 'repair expected')
  assert.ok(r.summary.includes('CI/CD on Azure'), r.summary)
  assert.ok(!GARBLE.test(r.summary), r.summary)
  assert.ok(!/\bAWS\b|\bAI\b/.test(r.summary), r.summary)
})

// --- gate loop + enforceAll repair before rebuild ---
ck('deterministicRepairs: check53 unbacked repaired in-loop', () => {
  const det = deterministicRepairs({
    summary: base + 'Experience spans Docker, CI/CD on AWS and Azure, and Generative AI (RAG, LangChain), sustaining 95%+ scores.',
    roles: [{ title: 'Senior Developer', company: 'Collabera',
      dates: '2022 - Present',
      bullets: ['Remediated WCAG gaps across 50+ pages with React.',
        'Deployed Docker services with CI/CD on Azure.'] }],
    projects: [{ title: 'Projects',
      bullets: ['Built RAG chatbot with LangChain.'] }],
    skillsLines: [{ category: 'Backend', names: ['Java', 'Spring Boot'] }],
  }, [{ check: '53 summary sentence repeat/unbacked' }])
  assert.ok(!/\bAWS\b|\bAI\b/.test(det.resume.summary), det.resume.summary)
  assert.ok(det.applied.some((a) =>
    a.startsWith('unbacked-acronym-removed:AWS')), JSON.stringify(det.applied))
})
ck('enforceAll: repairable summary repaired, not code-rebuilt', () => {
  const enf = enforceAll({
    summary: 'Senior developer with 6 years of experience who remediated WCAG gaps across 50+ pages with React for banking clients. Experience spans Docker, CI/CD on AWS and Azure, and Generative AI (RAG, LangChain), sustaining 95%+ Lighthouse scores across production releases for healthcare and banking teams.',
    headline: 'Senior Developer',
    roles: [{ title: 'Senior Developer', company: 'Collabera',
      dates: 'April 2025 - Present',
      bullets: ['Remediated WCAG gaps across 50+ pages with React, sustaining 95%+ scores.',
        'Deployed Docker services with CI/CD on Azure, cutting turnaround by 30%.'] }],
    projects: [{ title: 'Projects',
      bullets: ['Built RAG chatbot with LangChain.'] }],
    skillsLines: [{ category: 'Frontend', names: ['React', 'TypeScript'] }],
  }, { claimableYears: 6 })
  assert.ok(!/\bAWS\b|\bAI\b/.test(enf.resume.summary), enf.resume.summary)
  assert.ok(enf.resume.summary.includes('Generative') === false,
    enf.resume.summary)
  assert.ok(!enf.applied.some((a) => a.startsWith('summary-code-rebuild')),
    JSON.stringify(enf.applied))
})

// --- FRR wiring: retained code summary + final re-audit + verdict ---
ck('FRR wiring: shipped re-audit after final mutations, verdict updated', () => {
  const src = fs.readFileSync(new URL(
    '../agents/resume/synthesis/fullResumeRewrite.js', import.meta.url),
    'utf8')
  assert.ok(src.includes('laneCodeSummary = lane.resume.summary'),
    'discarded lane code summary retained')
  const auditAt = src.indexOf('resolveShippedSummaryCheck53({')
  const adminAt = src.indexOf('const adminFlags = buildAdminFlags')
  const weaveAt = src.indexOf('jdWeaveFallback = (() => {')
  assert.ok(weaveAt > 0 && auditAt > weaveAt && auditAt < adminAt,
    're-audit on final bullets before admin flags/ship gate')
  assert.ok(src.includes("check: '53 summary sentence repeat/unbacked'"),
    'unresolved shipped 53 blocks honestly')
  assert.ok(src.includes('shippedCheck53'),
    'shipped audit recorded in qualityLanes.summary')
  assert.ok(src.includes("shipGateRepair.summarySource = 'deterministic_rebuild'"),
    'adopted code summary source labelled honestly')
})


ck('buildCodeSummary: 16-word trim never leaves dangling coordinated verb', () => {
  const s = buildCodeSummary({
    headline: 'Senior Full Stack Software Developer',
    roles: [{ title: 'Senior Full Stack Software Developer',
      company: 'Collabera', dates: 'April 2025 - Present',
      bullets: ['Cut data retrieval latency by 40% (down to about 1.5 seconds from about 2.5) and lifted provider communication efficiency by 40% using React and WebSockets.'] }],
    skillsLines: [{ category: 'Frontend', names: ['React', 'TypeScript'] }],
  }, { claimableYears: 6 })
  assert.ok(!/\band lifted\./.test(s), s)
  assert.ok(s.includes('40%'), s)
})
console.log(`\n${pass} passed, ${fail} failed (incl. dangling-verb)`)
process.exit(fail ? 1 : 0)
