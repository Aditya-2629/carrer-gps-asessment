/**
 * Lane E (28 Dec 2026) critic->repair brief audit — stub verify,
 * NO paid calls. Every critic->repair loop in scope (diagnosis,
 * LinkedIn headline/about, plan/action, resume headline) must send
 * the repair model the exact fault + location + expected fix.
 * A generic brief is a fault; each assertion below pins precision.
 * Run: node tests/verify_laneE_critic_repair_brief_28dec.js
 */
import assert from 'node:assert'
import { judgeDiagnosis } from '../services/dynamicDiagnosis/diagnosisJudge.js'
import { buildDiagnosisMessages } from '../services/dynamicDiagnosis/diagnosisPrompt.js'
import { runDynamicDiagnosisDirect } from '../services/dynamicDiagnosis/dynamicDiagnosisDirect.js'
import { buildCauseDossier } from '../services/dynamicDiagnosis/causeDossier.js'
import { checkLinkedInCopy, buildLinkedInCriticMessages, applyLinkedInCritic } from '../agents/linkedin/linkedinCritic27Dec.js'
import { runFallbackChain, buildRepairBrief } from '../services/fallbackChain27Dec.js'
import { validateActionPlanOutput, generateDynamicActionPlan } from '../services/dynamicActionPlanAgent.js'
import { buildSpecificInstructions } from '../agents/resume/validation/dictionaryRepair.js'

let pass = 0, fail = 0
const t = (name, fn) => { try { fn(); pass++; console.log('PASS', name) } catch (e) { fail++; console.log('FAIL', name, '-', e.message) } }
const ta = async (name, fn) => { try { await fn(); pass++; console.log('PASS', name) } catch (e) { fail++; console.log('FAIL', name, '-', e.message) } }

// ---------- 1. Diagnosis judge flags: fault + location + expected ----------
const dossier = {
  evidence: [
    { id: 'E1', source: 'answers', text: 'OPT visa, 300 applications' },
    { id: 'E2', source: 'resume', text: 'Kafka missing' },
    { id: 'E3', source: 'funnel', text: '15 screens' },
  ],
  linkedin: { dataAvailable: false },
  resume: { dataAvailable: true, agentScoreAvailable: true },
  funnel: {},
  candidateComment: null,
}
const badDiagnosis = {
  bottleneck: { title: 'Screening leak', stage: 'screening',
    summary: 'A results-driven candidate will definitely get an offer. Your LinkedIn headline is weak. You sent 999 applications and should network more.' },
  primaryCause: { statement: 'Generic cause.', mechanism: 'It just happens.',
    evidenceRefs: ['E1', 'E987'], confidence: 'certain', confidenceReason: 'gut' },
  alternativeCause: { statement: 'Other cause.', evidenceRefs: ['SIT-9'], whyLessLikely: 'x', whatWouldConfirm: 'y' },
  unknowns: ['LinkedIn data not provided; profile quality is unknown.'],
  playbookFit: { usedSituationIds: ['SIT-99'], rejectedSituationIds: [], note: 'fits' },
  commentResponse: 'Invented concern answer.',
  firstTest: { action: 'Try', timeframeDays: 99, successSignal: '', failureSignal: 'none' },
}
const judge = judgeDiagnosis({ diagnosis: badDiagnosis, dossier, playbookReference: [{ id: 'SIT-01' }] })
const flagWith = (re) => judge.flags.find((f) => re.test(f)) || ''

t('diagnosis: slop flag quotes exact word + field + expected fix', () => {
  const f = flagWith(/Banned AI-slop/)
  assert.match(f, /"results-driven"/); assert.match(f, /bottleneck\.summary/); assert.match(f, /Expected fix:/)
})
t('diagnosis: prediction flag quotes exact wording + location', () => {
  const f = flagWith(/prediction \/ guarantee/)
  assert.match(f, /will definitely get an offer/i); assert.match(f, /bottleneck\.summary/); assert.match(f, /Expected fix:/)
})
t('diagnosis: generic phrase flag quotes phrase, not regex source', () => {
  const f = flagWith(/Generic phrase detected/)
  assert.match(f, /"network more"/); assert.ok(!f.includes('\\b'), f); assert.match(f, /Expected fix:/)
})
t('diagnosis: invented number flag names number + field', () => {
  const f = flagWith(/Numbers not present/)
  assert.match(f, /999 \(at bottleneck\.summary\)/); assert.match(f, /Expected fix:/)
})
t('diagnosis: bad evidence ref names ref + index + valid ids', () => {
  const f = flagWith(/Evidence ref E987/)
  assert.match(f, /primaryCause\.evidenceRefs\[1\]/); assert.match(f, /E1, E2, E3/); assert.match(f, /Expected fix:/)
})
t('diagnosis: primary-cause evidence flag names cited refs/sources + available ids', () => {
  const f = flagWith(/at least two unique/)
  assert.match(f, /primaryCause\.evidenceRefs/); assert.match(f, /available ids: E1, E2, E3/)
})
t('diagnosis: playbook flag names id + location + provided list', () => {
  const f = flagWith(/Playbook situation SIT-99/)
  assert.match(f, /playbookFit\.usedSituationIds\[0\]/); assert.match(f, /SIT-01/); assert.match(f, /Expected fix:/)
})
t('diagnosis: LinkedIn claim flag quotes exact clause + field', () => {
  const f = flagWith(/LinkedIn data does not exist/)
  assert.match(f, /LinkedIn headline is weak/); assert.match(f, /bottleneck\.summary/); assert.match(f, /Expected fix:/)
})
t('diagnosis: confidence/timeframe/commentResponse flags name got-value + location + expected', () => {
  assert.match(flagWith(/confidence must be/), /"certain" at primaryCause\.confidence/)
  assert.match(flagWith(/timeframeDays/), /got 99 at firstTest\.timeframeDays/)
  assert.match(flagWith(/commentResponse must be empty/), /at commentResponse/)
  assert.match(flagWith(/First test needs successSignal/), /firstTest\.successSignal/)
})
t('diagnosis: generic-swap flag names touched count + untouched dossier details', () => {
  const f = flagWith(/Diagnosis is generic/)
  assert.match(f, /touches \d+ candidate-specific/); assert.match(f, /Expected fix:/)
})
t('diagnosis: EVERY flag carries an expected fix (no generic brief line)', () => {
  const generic = judge.flags.filter((f) => !/Expected fix:|must|Expected|delete|remove|set |add |cite |name |acknowledge|reconcile|quote/i.test(f))
  assert.deepEqual(generic, [], JSON.stringify(judge.flags, null, 1))
})

// ---------- 2. Diagnosis repair prompt: previous object + current/prior split ----------
t('diagnosis prompt: repair brief carries faults verbatim + previous diagnosis + prior do-not-reintroduce', () => {
  const msgs = buildDiagnosisMessages({
    dossier, playbookReference: [],
    judgeFeedback: ['FAULT-X at bottleneck.summary. Expected fix: do Y.'],
    priorJudgeFeedback: ['OLD-FAULT at primaryCause.statement.'],
    previousDiagnosis: badDiagnosis,
  })
  const user = msgs[1].content
  assert.match(user, /REPAIR BRIEF/)
  assert.match(user, /1\. FAULT: FAULT-X at bottleneck\.summary/)
  assert.match(user, /do NOT reintroduce/)
  assert.match(user, /OLD-FAULT/)
  assert.match(user, /YOUR PREVIOUS DIAGNOSIS \(repair this exact object/)
  assert.match(user, /Screening leak/)
  assert.match(user, /Keep every field and sentence not named in a fault EXACTLY/)
})

await ta('diagnosis direct stub: attempt-2 messages contain exact attempt-1 fault + previous diagnosis', async () => {
  const input = {
    userId: 'laneE-stub',
    answers: { name: 'Sample Candidate', visa: 'F1 OPT', targetRole: 'Data Analyst',
      applications90d: 300, recruiterScreens: 15, technicalRounds: 8, finalRounds: 3, offers: 0 },
    targetRole: 'Data Analyst',
    keywordAlignment: { matchedInExperience: ['SQL'], missingFromResume: ['Kafka'], marketMatchPct: 40 },
    funnelStages: { applications90d: 300, recruiterScreens: 15, technicalRounds: 8, finalRounds: 3, offers: 0 },
    resumeJson: { experiences: [{ title: 'Data Analyst', company: 'SampleCo', bullets: ['Built SQL reports'] }] },
    linkedinAgent: null,
  }
  void buildCauseDossier(input)
  const seen = []
  const generateFn = async ({ messages, attempt }) => {
    seen.push(messages)
    // Attempt 1: parseable but judge-failing (slop). Later: same, loop ends bounded.
    return { text: JSON.stringify(badDiagnosis), actualModel: 'stub' }
  }
  const r = await runDynamicDiagnosisDirect(input, { generateFn })
  assert.ok(seen.length >= 2, `attempts ${seen.length}`)
  const brief = seen[1][1].content
  assert.match(brief, /REPAIR BRIEF/)
  assert.match(brief, /results-driven/)
  assert.match(brief, /bottleneck\.summary/)
  assert.match(brief, /YOUR PREVIOUS DIAGNOSIS/)
  assert.equal(r.status, 'JUDGE_REJECTED')
})

// ---------- 3. LinkedIn critic brief ----------
const CTX = { targetRole: 'Data Analyst', provenSkills: ['SQL', 'Python', 'Tableau'],
  companies: ['SampleCo'], metrics: ['Cut reporting time by 30% across 12 regions'] }
const GENERIC_H = [{ headline: 'Aspiring results-driven professional' }, { headline: 'Data Analyst | team player | Open to Work' }]
const GENERIC_ABOUT = 'I am a results-driven professional and a team player.'
const liCheck = checkLinkedInCopy({ headlines: GENERIC_H, aboutText: GENERIC_ABOUT }, CTX)
const liMsgs = buildLinkedInCriticMessages({ headlines: GENERIC_H, aboutText: GENERIC_ABOUT, check: liCheck, ctx: CTX })
const liBrief = liMsgs.map((m) => m.content).join('\n')

t('linkedin: brief names location, quote, touches present, missing proven skills, expected fix', () => {
  assert.match(liBrief, /REPAIR BRIEF/)
  assert.match(liBrief, /LOCATION: headline\[0\]/)
  assert.match(liBrief, /CURRENT TEXT: "Aspiring results-driven professional"/)
  assert.match(liBrief, /TOUCHES PRESENT:/)
  assert.match(liBrief, /PROVEN SKILLS MISSING THERE: SQL, Python, Tableau/)
  assert.match(liBrief, /EXPECTED FIX:/)
})
t('linkedin: weak-opener flag names exact opener word', () => {
  const f = liCheck.flags.find((x) => x.type === 'headline_weak_opener')
  assert.equal(f.phrase, 'Aspiring'); assert.match(f.fix, /exact weak opener "Aspiring"/)
})
t('linkedin: generic-swap fix names present vs missing skills + supplied metric/company', () => {
  const f = liCheck.flags.find((x) => x.type === 'headline_generic_swap' && x.index === 1)
  assert.match(f.fix, /skills present: none/)
  assert.match(f.fix, /SQL, Python, Tableau/)
  assert.match(f.fix, /SampleCo/)
  assert.match(f.fix, /Cut reporting time by 30%/)
})
t('linkedin: about_no_metric supplies the real metric verbatim (no invent ask)', () => {
  const f = liCheck.flags.find((x) => x.type === 'about_no_metric')
  assert.match(f.fix, /Cut reporting time by 30% across 12 regions/)
  assert.match(liBrief, /Supplied metrics \(only these numbers may be added, verbatim/)
})
t('linkedin: about_no_metric with NO metric supplied bans inventing a number', () => {
  const c = checkLinkedInCopy({ headlines: GENERIC_H, aboutText: GENERIC_ABOUT }, { ...CTX, metrics: [] })
  const f = c.flags.find((x) => x.type === 'about_no_metric')
  assert.match(f.fix, /NO metric was supplied/); assert.match(f.fix, /do NOT invent a number/)
})
await ta('linkedin stub: critic call receives the precise brief', async () => {
  let seenReq = null
  const good = JSON.stringify({
    headlineFixes: [
      { index: 0, headline: 'Data Analyst | SQL, Python | Cut reporting time by 30% at SampleCo | Open to Work' },
      { index: 1, headline: 'Data Analyst | Tableau, SQL | 12 regions reporting at SampleCo | Open to Work' },
    ],
    aboutFix: ('At SampleCo I build SQL and Python pipelines that cut reporting time by 30% across 12 regions, '
      + 'with Tableau dashboards leadership reviews weekly. ').repeat(6),
  })
  const r = await applyLinkedInCritic(
    { headlines: GENERIC_H, aboutRewrite: { fullText: GENERIC_ABOUT } }, CTX,
    { generateFn: async (req) => { seenReq = req; return { text: good } },
      ensureOtw: (h) => (/Open to Work/.test(h) ? h : `${h} | Open to Work`) })
  assert.ok(seenReq, 'critic called')
  const brief = seenReq.messages.map((m) => m.content).join('\n')
  assert.match(brief, /LOCATION: headline\[0\]/)
  assert.match(brief, /EXPECTED FIX:/)
  assert.equal(r.critic.rolledBack, false, JSON.stringify(r.adminFlags))
})

// ---------- 4. Plan/action chain repair brief ----------
t('plan validator: faults name exact field, count, expected shape', () => {
  const v = validateActionPlanOutput({ text: JSON.stringify({
    sevenDayQuickPlan: [{ day: 1, steps: ['a'] }, { day: 2, steps: [] }],
    milestonePathway: [{ period: '30 Days', actions: ['a'] }],
  }) })
  assert.equal(v.ok, false)
  const dayFault = v.faults.find((f) => f.location === 'sevenDayQuickPlan')
  assert.match(dayFault.fault, /has 2 day\(s\)/)
  assert.match(dayFault.expected, /exactly 7 entries, day 1 to 7/)
  assert.ok(v.faults.some((f) => f.location === 'sevenDayQuickPlan[1].steps'))
  const mileFault = v.faults.find((f) => f.location === 'milestonePathway')
  assert.match(mileFault.expected, /"30 Days", "60 Days", "90 Days"/)
})
t('plan validator: parse fault quotes output start + expected schema fields', () => {
  const v = validateActionPlanOutput({ text: 'Here is your plan: not json' })
  assert.match(v.faults[0].fault, /Here is your plan/)
  assert.equal(v.faults[0].location, 'response.text')
  assert.match(v.faults[0].expected, /sevenDayQuickPlan \(exactly 7\)/)
})
await ta('fallback chain stub: validation fault reaches retry as repair brief + previous output', async () => {
  const calls = []
  const gen = async (req) => {
    calls.push(req)
    return calls.length === 1
      ? { text: '{"sevenDayQuickPlan":[]}', actualModel: req.model }
      : { text: '{"ok":true}', actualModel: req.model }
  }
  const r = await runFallbackChain({
    lane: 'action_plan', generate: gen,
    request: { messages: [{ role: 'user', content: 'original prompt' }] },
    validate: (res) => (res.text.includes('"ok"') ? true
      : { ok: false, faults: [{ fault: 'sevenDayQuickPlan has 0 day(s)', location: 'sevenDayQuickPlan', expected: 'exactly 7 entries, day 1 to 7' }] }),
  })
  assert.equal(calls.length, 2)
  assert.equal(calls[0].messages.length, 1, 'first attempt: no brief')
  const retry = calls[1].messages.map((m) => m.content).join('\n')
  assert.match(retry, /REPAIR BRIEF \(action_plan\)/)
  assert.match(retry, /FAULT: sevenDayQuickPlan has 0 day\(s\) \| LOCATION: sevenDayQuickPlan \| EXPECTED FIX: exactly 7/)
  assert.match(retry, /YOUR PREVIOUS OUTPUT/)
  assert.ok(r.trace[0].faults?.length === 1, 'faults in trace')
})
await ta('fallback chain stub: transport error retry gets NO brief (no wasted tokens)', async () => {
  const calls = []
  const gen = async (req) => {
    calls.push(req)
    if (calls.length === 1) { const e = new Error('mock 503'); e.statusCode = 503; throw e }
    return { text: '{"ok":true}', actualModel: req.model }
  }
  await runFallbackChain({ lane: 'action_plan', generate: gen, request: { messages: [{ role: 'user', content: 'p' }] } })
  assert.equal(calls[1].messages.length, 1)
  assert.ok(!JSON.stringify(calls[1].messages).includes('REPAIR BRIEF'))
})
await ta('plan stub end-to-end: bad shape then repair-brief retry produces dynamic plan', async () => {
  const validPlan = JSON.stringify({
    recruiterVerdict: 'Verdict', priorityActions: [{ title: 'A', steps: ['s1', 's2', 's3'] }],
    sevenDayQuickPlan: Array.from({ length: 7 }, (_, i) => ({ day: i + 1, title: `Day ${i + 1}`, steps: ['a', 'b', 'c'] })),
    milestonePathway: ['30 Days', '60 Days', '90 Days'].map((period) => ({ period, goal: 'g', actions: ['a', 'b', 'c'] })),
  })
  const calls = []
  const gen = async (req) => {
    calls.push(req)
    return { text: calls.length === 1 ? '{"sevenDayQuickPlan":[{"day":1,"steps":["a"]}],"milestonePathway":[]}' : validPlan,
      actualModel: req.model }
  }
  const plan = await generateDynamicActionPlan({
    targetRole: 'Data Analyst', verifiedSkills: ['SQL'], missingSkills: ['Kafka'],
    answers: { experienceYears: 3 }, resumeJson: { experience: [{ company: 'SampleCo' }] },
    options: { generateFn: gen, variationSeed: 7 },
  })
  assert.equal(plan.isDynamic, true)
  const brief = calls[1].messages.map((m) => m.content).join('\n')
  assert.match(brief, /REPAIR BRIEF \(action_plan\)/)
  assert.match(brief, /sevenDayQuickPlan has 1 day\(s\)/)
  assert.match(brief, /milestonePathway has 0 milestone\(s\)/)
})
t('repair brief builder: fault/location/expected lines exact', () => {
  const b = buildRepairBrief({ lane: 'x', faults: [{ fault: 'F', location: 'L', expected: 'E' }], previousOutput: 'PREV' })
  assert.match(b, /1\. FAULT: F \| LOCATION: L \| EXPECTED FIX: E/)
  assert.match(b, /YOUR PREVIOUS OUTPUT.*PREV/)
})

// ---------- 5. Resume headline repair brief ----------
const resume = {
  headline: 'Data Analyst | Java | Open to Work',
  targetRole: 'Data Analyst',
  skillsLines: [{ category: 'Tools', names: ['SQL', 'Python', 'Tableau', 'Java'] }],
  roles: [{ title: 'Data Analyst', company: 'SampleCo', dates: 'Jan 2022 - Present',
    bullets: [
      'Built SQL dashboards for finance, cutting reporting time by 30%.',
      'Automated Python ETL and SQL checks for 12 regions.',
      'Published Tableau views and Python reports for leadership.',
      'Wrote SQL models and Tableau extracts for weekly reviews.',
    ] }],
}
t('headline: brief names role, wall-only term, proven tools with mention counts', () => {
  const { instructions, blocked } = buildSpecificInstructions(
    [{ check: '49 headline skill thin/wall-only', detail: '[{"term":"Java","bulletMentions":0,"status":"wall-only-warn"}]' }], resume)
  assert.equal(blocked.length, 0, JSON.stringify(blocked))
  const line = instructions.find((l) => l.includes('[headline]')) || ''
  assert.match(line, /FAULT:/)
  assert.match(line, /wall-only term\(s\) with 0 bullet mentions: Java/)
  assert.match(line, /rewrite ONLY the headline as "Data Analyst \|/)
  assert.match(line, /SQL \(\d+ bullet mentions?\)/)
  assert.match(line, /Python \(\d+ bullet mentions?\)/)
  assert.match(line, /Remove\/replace the wall-only term\(s\) Java/)
  assert.ok(!line.includes('<Role>'), 'no generic placeholder')
  assert.ok(!line.includes('<2-3 tools proven in bullets>'), 'no generic placeholder')
})
t('headline: missing OTW + over-cap faults named with exact counts', () => {
  const long = { ...resume, headline: `Data Analyst | ${'SQL '.repeat(60)}` }
  const { instructions } = buildSpecificInstructions([{ check: '15 headline presence', detail: '' }], long)
  const line = instructions.find((l) => l.includes('[headline]')) || ''
  assert.match(line, /exact "Open to Work" is missing/)
  assert.match(line, /chars, \d+ over the 220 cap/)
})
t('headline: no bullet-proven tools -> BLOCK/ADMIN, no generic brief sent', () => {
  const bare = { headline: 'Analyst', roles: [{ title: 'Analyst', company: 'Co', dates: '2020 - 2022',
    bullets: ['Did general work for the team.'] }], skillsLines: [{ category: 'Tools', names: ['Java'] }] }
  const { instructions, blocked } = buildSpecificInstructions(
    [{ check: '49 headline skill thin/wall-only', detail: 'x' }], bare)
  assert.ok(!instructions.some((l) => l.includes('[headline]')), JSON.stringify(instructions))
  assert.ok(blocked.some((b) => /BLOCK\/ADMIN: headline repair brief cannot be made precise/.test(b)), JSON.stringify(blocked))
})

console.log(`\n${pass}/${pass + fail} pass (${Math.round((pass / (pass + fail)) * 100)}%)`)
process.exit(fail ? 1 : 0)
