/**
 * Term-boundary stub test (28 Dec): escaped-but-\b-bounded user-term sites
 * missed literal C++ / C# / .NET / $50K / 40% because \b needs a word/non-word
 * transition and those terms start or end non-word.
 *
 * Changed sites now use (?<![A-Za-z0-9+#_])TERM(?![A-Za-z0-9+#_])
 * (causeDossier adds the À-ÿ accent class its sibling branch already uses).
 * The +# in the class stops 'C' matching inside 'C++'/'C#'; the _ preserves
 * \b's underscore-as-word-char semantics ('Java' must not match 'java_script').
 * Deliberate literal-token limits of that idiom: 'C++17', '.NET8', 'ASP.NET'
 * (for term '.NET'), '$50K+' and '+40%' (for term '40%') do NOT match.
 *
 * Left on \b deliberately (fixed word-char term lists; see in-code notes):
 * resumeAgent.normalizer short domain keywords, precomputedSignals buzzwords,
 * technologyDensity KNOWN_TECHNOLOGIES, resumeValidator EVIDENCE_ALIASES and
 * its fixed genericHit keyword set.
 *
 * No paid calls, no network. Run: node tests/verify_term_boundary_28dec.js
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

import { extractSkillsFromJd } from '../agents/resume/market/jdNormalizer.js'
import { projectIsDetailed, isGenericAboutText } from '../agents/linkedin/linkedinSections.js'
import { detectResumeFaults } from '../agents/resume/faultDetector.js'
import { evaluateMarketEvidence } from '../agents/resume/market/marketEvidence.js'
import { buildDeterministicDossier } from '../agents/resume/orchestration/modeC_hybrid.js'
import { weaveToolIntoSentence } from '../agents/resume/market/smartKeywordWeaver.js'
import { weaveKeywordsIntoBullets } from '../agents/resume/market/keywordAlignment.js'
import { isSkillMentionedInText } from '../agents/resume/signals/skillEvidence.js'
import { auditChecklist } from '../agents/resume/validation/checklistAudit.js'
import { deterministicRepairs } from '../agents/resume/validation/gateRepairLoop.js'
import { scoreSummaryVersion } from '../agents/resume/validation/qualityLanes.js'
import { redactPiiText } from '../services/dynamicDiagnosis/causeDossier.js'
import { judgeDiagnosis } from '../services/dynamicDiagnosis/diagnosisJudge.js'
import { sanitizeAndValidateResume } from '../services/resumeValidator.js'
import { extractTechnologiesFromText } from '../agents/resume/signals/technologyDensity.js'
import { inferRoleFromKeywordFrequency } from '../agents/resume/resumeAgent.normalizer.js'
import { computeWritingQualityAudit } from '../agents/resume/signals/precomputedSignals.js'

let passed = 0
const ok = (name, fn) => { fn(); passed += 1; console.log(`ok - ${name}`) }
const has = (arr, v) => arr.some((x) => String(x).toLowerCase() === v.toLowerCase())

// --- jdNormalizer: dictionary itself holds c++/c#/.net -------------------
ok('jdNormalizer extracts C++/C#/.NET, Java distinct from JavaScript', () => {
  const skills = extractSkillsFromJd('Need C++ and C# and .NET and Java. JavaScript a plus.')
  for (const s of ['C++', 'C#', '.NET', 'Java', 'JavaScript']) assert.ok(has(skills, s), `${s} in ${skills}`)
  const jsOnly = extractSkillsFromJd('JavaScript only here')
  assert.ok(!has(jsOnly, 'Java'), `Java must not come from JavaScript: ${jsOnly}`)
})

// --- linkedinSections: user toolNames ------------------------------------
ok('linkedin projectIsDetailed sees C++/.NET tool names', () => {
  const desc = (t) => `Built internal tooling with ${t} for the platform team over two years`
  assert.equal(projectIsDetailed({ description: desc('C++') }, ['C++']), true)
  assert.equal(projectIsDetailed({ description: desc('.NET') }, ['.NET']), true)
  assert.equal(projectIsDetailed({ description: desc('C#') }, ['C#']), true)
  // 'C' must not match inside 'C++' (+ in the boundary class)
  assert.equal(projectIsDetailed({ description: desc('C++') }, ['C']), false)
  assert.doesNotThrow(() => isGenericAboutText('Passionate team player. '.repeat(8), ['C++', '.NET', '$50K']))
})

// --- faultDetector termRe: caller-supplied vocab -------------------------
ok('faultDetector vocab proves C++/.NET/$50K/40%, not Java-from-JavaScript or C-from-C++', () => {
  const resume = {
    summary: 'Engineer',
    experiences: [{
      role: 'Engineer', company: 'Acme', dates: 'Jan 2020 - Dec 2022',
      bullets: ['Built C++ and .NET services, saved $50K and cut errors 40% using JavaScript'],
    }],
    skills: [],
  }
  const vocab = detectResumeFaults(resume, { domainVocab: ['C++', '.NET', '$50K', '40%', 'Java', 'C'] }).meta.vocab
  assert.deepEqual(vocab.proven, ['C++', '.NET', '$50K', '40%'])
  assert.deepEqual(vocab.missing, ['Java', 'C'])
  // underscore stays a word char: java_script is not Java evidence
  const under = detectResumeFaults(
    { ...resume, experiences: [{ ...resume.experiences[0], bullets: ['Edited java_script config files daily'] }] },
    { domainVocab: ['Java'] }).meta.vocab
  assert.deepEqual(under.missing, ['Java'])
})

// --- marketEvidence + modeC: JD skill evidence ---------------------------
ok('marketEvidence evidences C++/.NET, Java unverified on JavaScript-only bullet', () => {
  const out = evaluateMarketEvidence({
    canonicalResume: { skills: [], experience: [{ bullets: [{ text: 'Built C++ and .NET services with JavaScript' }] }] },
    targetJobDescription: 'Need C++ .NET Java',
  })
  const bySkill = Object.fromEntries(out.targetAlignment.map((t) => [t.skill.toLowerCase(), t.status]))
  assert.equal(bySkill['c++'], 'evidenced')
  assert.equal(bySkill['.net'], 'evidenced')
  assert.equal(bySkill.java, 'unverified_in_resume')
})

ok('modeC dossier evidences C++/.NET, not Java', () => {
  const d = buildDeterministicDossier({
    canonicalResume: { experience: [{ bullets: [{ text: 'Built C++ and .NET with JavaScript' }] }] },
    resumeFacts: { skills: [] },
    targetJobDescription: 'Need C++ .NET Java',
  })
  assert.ok(has(d.targetJdOverlap.evidencedSkills, 'C++'))
  assert.ok(has(d.targetJdOverlap.evidencedSkills, '.NET'))
  assert.ok(has(d.targetJdOverlap.unverifiedSkills, 'Java'))
})

// --- weavers: already-present keyword must not be re-woven ---------------
ok('smartKeywordWeaver sees present C++/.NET and returns text unchanged', () => {
  assert.equal(weaveToolIntoSentence('Built services in C++', 'C++'), 'Built services in C++')
  assert.equal(weaveToolIntoSentence('Built APIs on .NET', '.NET'), 'Built APIs on .NET')
  assert.equal(weaveToolIntoSentence('Built APIs in C#', 'C#'), 'Built APIs in C#')
})

ok('keywordAlignment does not weave C++ into a bullet already proving it', () => {
  const exp = [{ company: 'Acme', role: 'Engineer', bullets: ['Built backend services and APIs for payment platforms using C++ daily'] }]
  assert.equal(weaveKeywordsIntoBullets(exp, ['C++']).length, 0)
})

// --- skillEvidence --------------------------------------------------------
ok('skillEvidence mentions C++/.NET, Java not from JavaScript', () => {
  assert.equal(isSkillMentionedInText('Built C++ services', 'C++', 'c++'), true)
  assert.equal(isSkillMentionedInText('Built .NET services', '.NET', '.net'), true)
  assert.equal(isSkillMentionedInText('Built C# services', 'C#', 'c#'), true)
  assert.equal(isSkillMentionedInText('JavaScript apps', 'Java', 'java'), false)
})

// --- company-name sites: non-word-ending employer ------------------------
ok('checklistAudit summary alignment sees Yahoo! + Medicaid', () => {
  const a = auditChecklist(
    [{ text: 'Built reporting pipelines for claims teams', company: 'Yahoo!' }],
    { summary: 'Cut claim reporting time by 40% for Medicaid teams at Yahoo!', roles: [{ company: 'Yahoo!', dates: 'Jan 2020 - Dec 2022' }] })
  assert.ok(a.summaryAlignment.detail.some((f) => f.employer === 'Yahoo!' && f.domain === 'Medicaid'),
    JSON.stringify(a.summaryAlignment))
})

ok('gateRepairLoop counts repeated Yahoo! in summary', () => {
  const out = deterministicRepairs({
    summary: 'Engineer at Yahoo! building search. Yahoo! teams shipped ranking gains for users.',
    roles: [{ company: 'Yahoo!', bullets: ['Built ranking systems'] }], skillsLines: [],
  })
  assert.ok(out.applied.includes('summary-employer-repeat:Yahoo!'), JSON.stringify(out.applied))
})

ok('qualityLanes flags employer-repeat for Yahoo!', () => {
  const out = scoreSummaryVersion(
    'Engineer at Yahoo! building search platforms for users. Yahoo! teams shipped ranking gains across markets and products worldwide today.',
    { roles: [{ company: 'Yahoo!', bullets: ['Built ranking systems for 40% more users'] }] },
    { claimableYears: 5 })
  assert.ok(out.issues.includes('employer-repeat:Yahoo!'), JSON.stringify(out.issues))
})

// --- causeDossier: 2-char name part ending non-word ----------------------
ok('causeDossier redacts 2-char accented name part, keeps common words', () => {
  assert.equal(redactPiiText('Jó Silva led it; Jó shipped it.', 'Jó Silva'), '[candidate] led it; [candidate] shipped it.')
  assert.equal(redactPiiText('Al led it; always ready', 'Al Smith'), '[candidate] led it; always ready')
})

// --- diagnosisJudge swap test: c++/.net/h-1b touches ---------------------
// Note: dossierSpecificTokens now passes c++/c#/.net through (final-round
// fix, covered in verify_final_adjacent_28dec.js); .net is exercised here.
ok('diagnosisJudge counts .NET/H-1B/Kubernetes as candidate-specific touches', () => {
  const diagnosis = {
    bottleneck: { title: '.NET and Kubernetes gaps on H-1B timeline', summary: 'Missing .NET and Kubernetes proof while H-1B clock runs.', stage: 'screening' },
    primaryCause: { statement: '.NET and Kubernetes are absent from bullets.', mechanism: 'Recruiters screening for .NET skip the profile.', evidenceRefs: ['E1', 'E2'] },
    alternativeCause: { statement: 'Channel choice may also matter.', evidenceRefs: ['E1'] },
    unknowns: ['Application volume is unknown.'],
    commentResponse: 'Noted.',
    playbookFit: { usedSituationIds: [], rejectedSituationIds: [], note: 'No situation fits.' },
    firstTest: { action: 'Add .NET proof bullet.', timeframeDays: 7, successSignal: 'More replies.', failureSignal: 'No change.' },
  }
  const dossier = {
    targetRole: 'Software Engineer',
    answers: { visa: 'H-1B' },
    resume: { keywordAlignment: { missingFromResume: ['.NET', 'Kubernetes'] } },
    evidence: [{ id: 'E1', source: 'resume' }, { id: 'E2', source: 'answers' }],
  }
  const out = judgeDiagnosis({ diagnosis, dossier })
  for (const t of ['.net', 'h-1b', 'kubernetes']) assert.ok(out.touchedSpecificTokens.includes(t), `${t} in ${out.touchedSpecificTokens}`)
  assert.ok(!out.flags.some((f) => f.includes('Diagnosis is generic')), JSON.stringify(out.flags))
})

// --- resumeValidator: JD keyword proof + cross-company leak --------------
ok('resumeValidator applies C++/.NET from bullet proof, Java pending, Yahoo! leak caught', () => {
  const canon = {
    candidate_name: 'Test Person', summary: 'Engineer building platforms.', skills: [],
    experiences: [
      { company: 'Acme', role: 'Engineer', bullets: [{ id: 'experience_0_b0', text: 'Built C++ services and .NET APIs with JavaScript for payments' }] },
      { company: 'Yahoo!', role: 'Engineer', bullets: [{ id: 'experience_1_b0', text: 'Built search ranking systems for users' }] },
    ],
  }
  const out = sanitizeAndValidateResume(canon,
    [{ bulletId: 'experience_0_b0', original: 'Built C++ services and .NET APIs with JavaScript for payments', rewrittenText: 'Built C++ services at Yahoo! with JavaScript for payments' }],
    ['C++', '.NET', 'Java'])
  assert.ok(has(out.appliedKeywords.map((k) => k.keyword), 'C++'))
  assert.ok(has(out.appliedKeywords.map((k) => k.keyword), '.NET'))
  assert.ok(has(out.pendingKeywords.map((k) => k.keyword), 'Java'))
  assert.ok(out.warnings.some((w) => w.type === 'cross_company_leak' && w.company === 'Yahoo!'))
})

// --- left-on-\b sites still behave ---------------------------------------
ok('left sites: technologyDensity / normalizer / buzzwords unchanged', () => {
  const tech = extractTechnologiesFromText('Ran AWS S3+ storage and JavaScript apps')
  assert.ok(tech.includes('AWS S3') && tech.includes('JavaScript') && !tech.includes('Java'), JSON.stringify(tech))
  assert.equal(inferRoleFromKeywordFrequency('sql dbt kpi dashboards tableau snowflake analytics reporting'), 'Data Analyst')
  const audit = computeWritingQualityAudit({ summary: 'Spearheaded robust cutting-edge work.', experiences: [] }, [])
  assert.ok(JSON.stringify(audit).toLowerCase().includes('spearhead'), JSON.stringify(audit).slice(0, 300))
})

// --- hostile terms: regex metachars are literal, no crash -----------------
ok('hostile terms are literal and never crash', () => {
  const hostile = ['C++ (rev2) [x]', '.*', 'a{2,}', '$50K', '40%', '\\d+', '(?<x>a)', 'C#|F#', 'x'.repeat(500), 'José++', '']
  for (const term of hostile) {
    assert.doesNotThrow(() => projectIsDetailed(
      { description: `Built internal tooling with ${term || 'nothing'} for the platform team over two years` }, [term]))
    assert.doesNotThrow(() => detectResumeFaults(
      { summary: 'Engineer', experiences: [{ role: 'E', company: 'Acme', dates: 'Jan 2020 - Dec 2022', bullets: [`Used ${term} daily`] }], skills: [] },
      { domainVocab: [term].filter(Boolean) }))
  }
  // '.*' as a tool name must not match arbitrary text
  assert.equal(projectIsDetailed({ description: 'Built internal tooling for the platform team over two years' }, ['.*']), false)
  assert.equal(weaveToolIntoSentence('Used C++ (rev2) [x] daily', 'C++ (rev2) [x]'), 'Used C++ (rev2) [x] daily')
})

// --- source guard: every listed site carries the decided idiom ------------
ok('source guard: changed sites use lookarounds, left sites keep \\b', () => {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
  const read = (p) => readFileSync(path.join(root, p), 'utf8')
  const changed = {
    'agents/linkedin/linkedinSections.js': 2,
    'agents/resume/faultDetector.js': 1,
    'agents/resume/market/jdNormalizer.js': 1,
    'agents/resume/market/keywordAlignment.js': 2,
    'agents/resume/market/marketEvidence.js': 1,
    'agents/resume/market/smartKeywordWeaver.js': 1, // in currently-unreachable deterministicWeave body; weaveToolIntoSentence's dead call removed final round
    'agents/resume/orchestration/modeC_hybrid.js': 1,
    'agents/resume/signals/skillEvidence.js': 1,
    'agents/resume/validation/checklistAudit.js': 1,
    'agents/resume/validation/gateRepairLoop.js': 1,
    'agents/resume/validation/qualityLanes.js': 1,
    'services/dynamicDiagnosis/diagnosisJudge.js': 1,
    'services/resumeValidator.js': 3,
  }
  for (const [file, count] of Object.entries(changed)) {
    const hits = read(file).split('(?<![A-Za-z0-9+#_])').length - 1
    assert.equal(hits, count, `${file}: expected ${count} lookaround sites, found ${hits}`)
  }
  assert.ok(read('services/dynamicDiagnosis/causeDossier.js').includes('(?<![A-Za-zÀ-ÿ0-9+#_])'))
  // left sites keep their \b template and their rationale comment
  for (const file of ['agents/resume/resumeAgent.normalizer.js', 'agents/resume/signals/precomputedSignals.js',
    'agents/resume/signals/technologyDensity.js']) {
    assert.ok(read(file).includes('kept deliberately'), `${file} rationale comment`)
  }
})

console.log(`\n${passed} checks passed`)
