/**
 * Final-round adjacent findings (28 Dec): three fixes, no paid calls.
 * 1. weaveToolIntoSentence called undefined buildFivePartPlaybookRewrite
 *    when kw absent -> ReferenceError. Dead call removed: code does not
 *    write bullets in this lane, text returns unchanged (honest not-woven).
 * 2. skillEvidence length<2 skip ran before the C/R special case, so
 *    standalone C/R was never evidenced.
 * 3. dossierSpecificTokens length>=4 dropped c++/c# before diagnosisJudge.
 * Run: node tests/verify_final_adjacent_28dec.js
 */
import assert from 'node:assert/strict'
import { weaveToolIntoSentence, deterministicWeave } from '../agents/resume/market/smartKeywordWeaver.js'
import { isSkillMentionedInText, analyzeSkillEvidence } from '../agents/resume/signals/skillEvidence.js'
import { dossierSpecificTokens } from '../services/dynamicDiagnosis/causeDossier.js'
import { judgeDiagnosis } from '../services/dynamicDiagnosis/diagnosisJudge.js'

let passed = 0
const ok = (name, fn) => { fn(); passed += 1; console.log(`ok - ${name}`) }

// --- 1. weaver: absent kw no crash, no fake weave -------------------------
ok('weaveToolIntoSentence absent kw returns text unchanged, never throws', () => {
  assert.equal(weaveToolIntoSentence('Built dashboards for ops teams', 'Tableau', 'data_warehouse'),
    'Built dashboards for ops teams')
  assert.equal(weaveToolIntoSentence('Built dashboards.', 'C++'), 'Built dashboards.')
  assert.equal(weaveToolIntoSentence('Built SQL dashboards', 'SQL'), 'Built SQL dashboards')
  assert.equal(weaveToolIntoSentence(['Built dashboards'], ['SQL']), '')
  assert.equal(weaveToolIntoSentence('Built dashboards', ''), 'Built dashboards')
  assert.equal(weaveToolIntoSentence('Built dashboards', '.*'), 'Built dashboards')
  assert.doesNotThrow(() => weaveToolIntoSentence('Built dashboards', '(?<x>a){2,}'))
})

ok('deterministicWeave stays disabled/degraded, bullets untouched', () => {
  const out = deterministicWeave(
    [{ company: 'Acme', bullets: ['Built dashboards for ops teams'] }], ['Tableau'], 'Data Analyst')
  assert.equal(out.totalKeywordsWoven, 0)
  assert.equal(out.source, 'unwoven_degraded')
  assert.deepEqual(out.tailoredExperiences[0].bullets, ['Built dashboards for ops teams'])
})

// --- 2. skillEvidence: standalone C/R --------------------------------------
ok('standalone C and R are evidenced', () => {
  assert.equal(isSkillMentionedInText('Built firmware in C for sensors', 'C', 'c'), true)
  assert.equal(isSkillMentionedInText('Built models in R for stats', 'R', 'r'), true)
  assert.equal(isSkillMentionedInText('Languages: C, Python, SQL', 'C', 'c'), true)
  assert.equal(isSkillMentionedInText('C-based firmware for sensors', 'C', 'c'), true)
})

ok('C/R not evidenced from C++/C#/Objective-C/R&D/lowercase', () => {
  assert.equal(isSkillMentionedInText('Built C++ services', 'C', 'c'), false)
  assert.equal(isSkillMentionedInText('Built C# services', 'C', 'c'), false)
  assert.equal(isSkillMentionedInText('Built Objective-C apps', 'C', 'c'), false)
  assert.equal(isSkillMentionedInText('Led R&D programs', 'R', 'r'), false)
  assert.equal(isSkillMentionedInText('built firmware in c for sensors', 'C', 'c'), false)
  assert.equal(isSkillMentionedInText('Built C++ services', 'C++', 'c++'), true)
  assert.equal(isSkillMentionedInText('Built services', undefined, undefined), false)
  assert.equal(isSkillMentionedInText('Built services', ['C'], null), false)
})

ok('analyzeSkillEvidence keeps listed C/R end to end', () => {
  const ev = analyzeSkillEvidence({
    skills: ['C', 'R', 'C++', 'X'],
    experience: [{ bullets: [{ text: 'Built firmware in C and models in R with C++ services' }] }],
  })
  const bySkill = Object.fromEntries(ev.skills.map((s) => [s.skill, s.evidenceFound]))
  assert.deepEqual(bySkill, { C: true, R: true, 'C++': true }) // lone 'X' still noise-dropped
  const gap = analyzeSkillEvidence({
    skills: ['C'],
    experience: [{ bullets: [{ text: 'Built C++ services only' }] }],
  })
  assert.equal(gap.skills[0].evidenceFound, false)
})

// --- 3. dossier tokens + judge swap test ------------------------------------
ok('dossierSpecificTokens passes c++/c#/.net, strips sentence dots', () => {
  const tokens = dossierSpecificTokens({
    targetRole: 'Software Engineer',
    answers: { visa: 'H-1B' },
    resume: { keywordAlignment: { missingFromResume: ['C++', 'C#', '.NET', 'Kubernetes'] } },
  })
  for (const t of ['c++', 'c#', '.net', 'kubernetes', 'h-1b']) assert.ok(tokens.has(t), `${t} in ${[...tokens]}`)
  const dotted = dossierSpecificTokens({
    targetRole: 'Software Engineer',
    answers: { biggestChallenge: 'No proof in C++. Roles ask for .NET.' },
    resume: { keywordAlignment: {} },
  })
  assert.ok(dotted.has('c++') && dotted.has('.net'), [...dotted].join(','))
  // Role words still excluded even when they are short tech tokens.
  const roleOnly = dossierSpecificTokens({
    targetRole: 'C++ Developer',
    resume: { keywordAlignment: { missingFromResume: ['C++'] } },
  })
  assert.ok(!roleOnly.has('c++'))
})

ok('diagnosisJudge counts C++/C#/.NET as candidate-specific touches', () => {
  const diagnosis = {
    bottleneck: { title: 'C++ and C# gaps on .NET stack', summary: 'Missing C++ and C# proof for .NET roles.', stage: 'screening' },
    primaryCause: { statement: 'C++ and C# are absent from bullets.', mechanism: 'Recruiters screening for .NET skip the profile.', evidenceRefs: ['E1', 'E2'] },
    alternativeCause: { statement: 'Channel choice may also matter.', evidenceRefs: ['E1'] },
    unknowns: ['Application volume is unknown.'],
    commentResponse: 'Noted.',
    playbookFit: { usedSituationIds: [], rejectedSituationIds: [], note: 'No situation fits.' },
    firstTest: { action: 'Add a C++ proof bullet.', timeframeDays: 7, successSignal: 'More replies.', failureSignal: 'No change.' },
  }
  const dossier = {
    targetRole: 'Software Engineer',
    resume: { keywordAlignment: { missingFromResume: ['C++', 'C#', '.NET'] } },
    evidence: [{ id: 'E1', source: 'resume' }, { id: 'E2', source: 'answers' }],
  }
  const out = judgeDiagnosis({ diagnosis, dossier })
  for (const t of ['c++', 'c#', '.net']) assert.ok(out.touchedSpecificTokens.includes(t), `${t} in ${out.touchedSpecificTokens}`)
  assert.ok(!out.flags.some((f) => f.includes('Diagnosis is generic')), JSON.stringify(out.flags))
})

console.log(`\n${passed} checks passed`)
