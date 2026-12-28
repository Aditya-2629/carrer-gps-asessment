// Round53 verify: prepBrief fake cards/skills + crash, docxGate
// array-text/string-metrics/true-metric, prompt domain array,
// keyword inject passthrough, coupon bulk/list garbage
import assert from 'node:assert'
let n = 0; const ok = (c, m) => { assert(c, m); n++; console.log('ok', n, m) }
const pb = await import('../services/prepBrief.js')
const resume = { bullets: [{ bulletId: 'b1', company: 'Acme', isCurrentRole: true,
  original: 'Built SQL reports for 9 stakeholders covering claims reporting weekly',
  rewritten: 'Build SQL reports for 9 stakeholders covering claims reporting weekly.',
  addedKeywords: ['SQL'], wovenMissingSkills: ['HEDIS'] }] }
ok(pb.claimCards({ cards: 'abc' }).length === 0
  && pb.claimCards({ cards: null }).length === 0
  && pb.claimCards({ cards: [null, { metric: ['25%'] }, { metric: { x: 1 } }] }).length === 0
  && pb.claimCards({ cards: [{ id: 'M-01', kind: 'suggested_metric', metric: '25%',
    suggested: 'Cut effort by 25%', basis: 'b', defence: 'd',
    swapInstruction: 's', verifyInstruction: 'v' }], resume })
    .some((c) => c.claim === '25%' && c.basis === 'b'),
  'prep cards string/null/item-garbage fake card nahi, asal card salamat')
ok(pb.claimCards({ cards: [], resume: { bullets: [{ text: resume.bullets[0].rewritten,
    wovenMissingSkills: [['SQL', 'Python'], { x: 1 }, true, 'HEDIS'] }] } })
    .map((c) => c.claim).join() === 'HEDIS',
  'prep woven skill array/object/true fake claim nahi, asal HEDIS salamat')
ok(pb.strongestSignals({ resume, linkedin: { dataAvailable: 'false', score: 90, truthIssues: 'abc' } })
    .every((s) => !s.signal.includes('LinkedIn'))
  && pb.strongestSignals({ resume, linkedin: { dataAvailable: true, score: 999, truthIssues: [] } })
    .every((s) => !s.signal.includes('LinkedIn'))
  && pb.strongestSignals({ resume, linkedin: { dataAvailable: true, score: 88, truthIssues: [{}] } })
    .some((s) => s.signal.includes('scores 88 with 1 truth')),
  'prep LinkedIn false-string/score-999 fake signal nahi, asal 88 salamat')
const gaps = pb.aggregateGaps({ prepVerify: [{ skill: ['SQL', 'Python'] }, { skill: 'Snowflake' }],
  missingSkills: 'Tableau', unknowns: [{ x: 1 }, true, ['visa'], 'Notice period'] })
ok(JSON.stringify(gaps.flatMap((g) => g.items)) === '["Snowflake","Notice period"]',
  'prep gaps skill-array/missing-string/unknown-object fake item nahi, asal salamat')
ok(pb.prepQuestions({ signals: 'abc', claims: 'xy', gaps: 'z', targetRole: ['Data Analyst'] })
    .every((q) => !q.question.includes('Data Analyst') && !q.question.includes('[object'))
  && pb.timeBoxedPlan({ claims: 'abc' }).totalMinutes <= 120
  && pb.renderPrepBriefMarkdown({ questions: [{ difficulty: 'easy', question: 'Q?' }] }).includes('Q?'),
  'prep questions/plan/render garbage crash/fake-role nahi')
const brief = pb.buildPrepBrief({ name: { x: 1 }, targetRole: ['Data Analyst'], cards: 'abc', resume })
ok(brief.name === 'Candidate' && brief.targetRole === '' && brief.cardCount === 0
  && !brief.markdown.includes('[object') && brief.claims.some((c) => c.claim === 'HEDIS'),
  'prep build name-object/target-array/cards-string crash/fake nahi, asal claim salamat')
const dg = await import('../services/docxGate.js')
ok(dg.stripSuggestedMetrics('Built dashboards cutting effort by 25% weekly for teams', ['25%'])
    === 'Built dashboards cutting effort weekly for teams'
  && dg.stripSuggestedMetrics(['Built dashboards cutting effort by 25% weekly'], ['25%']) === null
  && dg.stripSuggestedMetrics('Built dashboards cutting effort by 25% weekly for teams', '25%') === null
  && dg.stripSuggestedMetrics('Built dashboards weekly for operations teams', { x: 1 }) === null,
  'docxGate array-text/string-metrics/object-metrics crash/fake-strip nahi, asal strip salamat')
ok(dg.stripSuggestedMetrics('Built true dashboards weekly for operations teams', [true]) === null
  && dg.stripSuggestedMetrics('Built dashboards cutting effort by 25% weekly for teams', [['25%']]) === null
  && dg.stripSuggestedMetrics('Built dashboards cutting effort by 25% and errors by 10% weekly', ['25%'])
    .includes('10%'),
  'docxGate true/array metric shabd-strip nahi (fail-closed), asal 10% salamat')
const pe = await import('../services/promptExampleService.js')
ok(pe.resolveDomainFromRole('Data Analyst') === 'data'
  && pe.resolveDomainFromRole(['Data Analyst']) === 'general'
  && pe.resolveDomainFromRole({ x: 1 }) === 'general'
  && pe.normalizeRoleKey(['data-analyst']) === 'general',
  'prompt domain array/object fake domain nahi, asal data salamat')
const ki = await import('../services/keywordInjector.js')
ok(ki.injectKeywordNaturally('Built dashboards', 'SQL').text === 'Built dashboards'
  && ki.injectKeywordNaturally(['Built dashboards'], 'SQL').text === ''
  && ki.findNumberViolations('cut 25%', 'cut 25%').length === 0,
  'keyword inject array passthrough nahi, asal bullet salamat')
const ac = await import('../services/accessCodeService.js')
let inserted = null
const store = { isValidId: (id) => typeof id === 'string',
  find: async () => [], count: async () => 0,
  insertMany: async (d) => { inserted = d; return d.map((x, i) => ({ _id: String(i), ...x })) },
  findOneAndUpdate: async () => null, findOne: async () => null,
  findById: async () => null, updateOne: async () => {}, findUserById: async () => null }
const svc = ac.createAccessCodeService(store)
ok((await svc.bulkCreate({ count: ['2'] })).status === 400
  && (await svc.bulkCreate({ count: true })).status === 400
  && (await svc.bulkCreate({ count: 2, batchLabel: { x: 1 },
    expiresAt: [new Date(Date.now() + 864e5).toISOString()] })).status === 400
  && (await svc.bulkCreate({ count: 2, batchLabel: 'Trial' })).status === 201
  && inserted.length === 2 && inserted[0].batchLabel === 'Trial',
  'coupon bulk count-array/true/label-object/expiry-array fake batch nahi, asal 2 salamat')
const listed = await svc.list({ page: ['2'], limit: true, status: ['active'], q: { x: 1 } })
ok(listed.status === 200 && listed.body.page === 1 && listed.body.codes.length === 0
  && (await svc.list({ page: '2', status: 'active' })).body.page === 2,
  'coupon list page/status/q garbage fake filter nahi, asal page salamat')
console.log(`ROUND53 ${n}/${n} PASS`)
