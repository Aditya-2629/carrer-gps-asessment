// Round57 verify: synthesis array-summary/string-crash, atlas phase-array,
// evidence string-proven/array-points/crash, cause band/redact array,
// adminV2 reasons/latency array, classifier role-array
import assert from 'node:assert'
let n = 0; const ok = (c, m) => { assert(c, m); n++; console.log('ok', n, m) }
const syn = await import('../services/synthesisSummaryGate27Dec.js')
const realSummary = 'SQL Python dashboards at Acme cut reporting effort for five teams every single week consistently'
ok(syn.checkSynthesisSummary({ executiveSummary: [realSummary] }, { verifiedSkills: ['SQL', 'Python'], companies: ['Acme'] }).pass === false
  && syn.checkSynthesisSummary({ executiveSummary: realSummary }, { verifiedSkills: 'SQL', companies: 'Acme', missingSkills: 'dbt' }).summaryTouches === 0
  && syn.checkSynthesisSummary({ executiveSummary: realSummary }, { verifiedSkills: ['SQL', 'Python'], companies: ['Acme'] }).pass === true
  && syn.applySynthesisSummaryGate({ executiveSummary: [realSummary] }, { verifiedSkills: ['SQL'] }).executiveSummary === '',
  'synthesis array summary pass nahi, string ctx crash nahi, asal pass salamat')
ok(!syn.buildCandidateSpecificSummary({ targetRole: ['Data Analyst'], verifiedSkills: 'SQL', companies: [['Acme']], totalApps90d: ['100'], calls90d: ['5'] }).includes('100')
  && !syn.buildCandidateSpecificSummary({ verifiedSkills: [['SQL'], true], metricRatio: ['25'] }).includes('25%')
  && syn.buildCandidateSpecificSummary({ targetRole: 'Data Analyst', verifiedSkills: ['SQL'], companies: ['Acme'], totalApps90d: 100, calls90d: 5 }).includes('100 applications'),
  'synthesis build array role/skill/funnel fake nahi, asal salamat')
const at = await import('../services/atlasDeterministicBuilders.js')
ok(at.build7DayRapidTriageSprint({ id: ['2'] }, 'Data Analyst', ['SQL'])[0].title !== '60-Second Verbal Elevator Pitch'
  && at.build7DayRapidTriageSprint(2, 'Data Analyst', ['SQL'])[0].title === '60-Second Verbal Elevator Pitch'
  && at.build7DayRapidTriageSprint('2', 'Data Analyst', ['SQL'])[0].title === '60-Second Verbal Elevator Pitch'
  && !at.build30_60_90MilestonePathway(['2'], 'Data Analyst', ['SQL'])[0].goal.includes('75%')
  && at.build30_60_90MilestonePathway(2, 'Data Analyst', ['SQL'])[0].goal.includes('75%'),
  'atlas phase array fake nahi, asal phase-2 salamat')
const ev = await import('../services/dynamicDiagnosis/evidenceScore.js')
const garbage = ev.computeEvidenceScore({ resume: { keywordAlignment: { provenInExperience: 'SQLPythonXX', missingFromResume: '', skillsOnlyUnverified: 'abc' }, bullets: { total: ['10'], quantified: ['5'] } }, funnel: { targetedMatchPct: ['80% highly'], searchMethods: 'direct referral', referralsPerMonth: ['10+'], applications90d: 100, recruiterScreens90d: 10, rates: { appToScreenPct: ['10'] } }, linkedin: { dataAvailable: true, score: 90, discrepancies: [null] } })
const real = ev.computeEvidenceScore({ resume: { keywordAlignment: { provenInExperience: ['SQL'], missingFromResume: [], skillsOnlyUnverified: [] }, bullets: { total: 10, quantified: 5 } }, funnel: { targetedMatchPct: '80% highly', searchMethods: ['direct', 'referral'], referralsPerMonth: '10+' }, linkedin: { dataAvailable: true, score: 90, discrepancies: [] } })
ok(garbage.pillars.resume.checks[0].status === 'unavailable' && garbage.pillars.pipeline.checks.every((c) => c.status === 'unavailable')
  && garbage.pillars.funnel.checks[0].points === 1 && real.score > 0 && real.pillars.resume.checks[0].points === 10,
  'evidence string/array fake points/crash nahi, asal score salamat')
const cd = await import('../services/dynamicDiagnosis/causeDossier.js')
ok(cd.parseBand({ raw: ['151-300'] }) === null && cd.parseBand('151-300').min === 151
  && cd.redactPiiText(['John Smith john@example.com'], { names: ['John Smith'] }) === ''
  && cd.redactPiiText('John Smith john@example.com at Acme', { names: 'John Smith', companies: 'Acme' }).includes('[email redacted]')
  && cd.redactPiiText('John Smith john@example.com at Acme', { names: ['John Smith'], companies: ['Acme'] }) === '[candidate] [email redacted] at [company]',
  'cause band/redact array fake nahi, asal redaction salamat')
const av = await import('../services/adminV2View.js')
const u = {}; av.stampShipGateOverride(u, { reasons: [['a', 'b'], true, { x: 1 }, 'real reason'] })
const att = av.buildAttempts({ agentRuns: [{ agent: 'overall', createdAt: '2026-12-28T00:00:00Z', status: 'SUCCESS', latencyMs: ['3600000'] }] })
const attReal = av.buildAttempts({ agentRuns: [{ agent: 'overall', createdAt: '2026-12-28T00:00:00Z', status: 'SUCCESS', latencyMs: 3600000 }] })
ok(u.adminShipGateOverride.reasons.join() === 'real reason'
  && att.attempts[0].reportGeneratedAt === null && attReal.attempts[0].reportGeneratedAt === '2026-12-28T01:00:00.000Z',
  'adminV2 reasons/latency array fake nahi, asal salamat')
const cls = await import('../agents/core/roleArchetypeClassifier.js')
ok(cls.classifyRoleArchetype(['Data Analyst'], [['SQL']]).key !== 'DATA_ANALYTICS'
  && cls.classifyRoleArchetype('Data Analyst', ['SQL']).key === 'DATA_ANALYTICS'
  && cls.getTacticalLevers(['DATA_ANALYTICS']).key !== 'DATA_ANALYTICS'
  && cls.getTacticalLevers('DATA_ANALYTICS').key === 'DATA_ANALYTICS'
  && cls.getTacticalLevers('constructor').key !== undefined,
  'classifier role/key array fake nahi, asal archetype salamat')
console.log(`ROUND57 ${n}/${n} PASS`)
