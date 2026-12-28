// Round56 verify: critic/wired/polish crash, prep array-metric fake,
// validator array passthrough, report role/flattery array
import assert from 'node:assert'
let n = 0; const ok = (c, m) => { assert(c, m); n++; console.log('ok', n, m) }
const rc = await import('../services/resumeCriticSeat.js')
ok(rc.buildCriticPayload({ summary: ['x'], experiences: 'abc', projects: [null] }).roles.length === 0
  && rc.criticResume({ summary: ['Built SQL'], experiences: [null, { bullets: 'x' }], skills: [['SQL']] }).length >= 1
  && rc.recruiterPanel({ experiences: 'abc' }).seats.length === 5
  && rc.buildCriticPayload({ headline: 'Data Analyst | SQL', summary: 'Built SQL dashboards', experiences: [{ role: 'Analyst', company: 'Acme', bullets: ['Built SQL dashboards cutting effort 25%'] }] }).roles[0].bullets[0].includes('25%'),
  'critic section-string/null crash nahi, asal bullet salamat')
const wp = await import('../services/wiredResumePipeline.js')
ok(wp.bulletsOf({ experiences: 'abc', projects: [null, { bullets: 'x' }] }).length === 0
  && wp.coverageOf({ summary: 'SQL Python' }, [['SQL'], true, 'SQL', 'Python']) === 2
  && wp.bulletsOf({ experiences: [{ company: 'Acme', bullets: ['Built SQL'] }] })[0].rewritten === 'Built SQL',
  'wired bullets/coverage garbage crash/fake nahi, asal salamat')
const cp = await import('../services/resumeClaudePolish.js')
ok(cp.summaryBulletProof({ experiences: 'abc', projects: [null] }) === ''
  && cp.resumeWordCount({ summary: ['one two'], experiences: 'abc' }) === 0
  && cp.validateContactLinks({ email: ['a@b.com'], linkedin: ['https://linkedin.com/in/x'] }).issues.length === 0
  && cp.bulletStrength(['Built SQL cutting effort 25%']).score === 0
  && cp.formatPhone(['9876543210']) === '' && cp.normalizeDateRange(['Jan 2020 - Present']) === ''
  && cp.resumeWordCount({ summary: 'Data analyst', experiences: [{ bullets: ['Built SQL dashboards'] }] }) > 3
  && cp.bulletStrength('Built SQL dashboards cutting effort by 25% for 5 teams').score > 0,
  'polish crash/array-fake nahi, asal wordcount/strength salamat')
const jb = await import('../services/joinedBackend.js')
ok(jb.collectSuggestedMetrics({ bullets: [{ rewritten: 'Built SQL', addedMetrics: [['25%'], true, '30%'] }] }).length === 1
  && jb.collectSuggestedMetrics({ bullets: [{ rewritten: 'Built SQL', addedMetrics: ['25%'] }] })[0].metric === '25%'
  && jb.collectSuggestedFindings({ bullets: [{ suggestedFindings: [{ finding: ['x'] }, { finding: 'real finding' }] }] }).length === 1,
  'joined array metric/finding fake nahi, asal 25% salamat')
const pd = await import('../services/prepDefendGate27Dec.js')
ok(pd.buildDefendEntry({ metric: ['25%'], metricBasis: ['weekly'] }).metric === ''
  && pd.collectExpectedDefendItems({ bullets: [{ addedMetrics: [['25%'], '30%'] }] }).length === 1
  && pd.buildDefendEntry({ metric: '25%' }).metric === '25%',
  'prepDefend array metric fake nahi, asal salamat')
const rv = await import('../services/resumeValidator.js')
ok(rv.decodeHtmlEntities(['SQL &amp; Python']) === ''
  && rv.decodeHtmlEntities('SQL &amp; Python') === 'SQL & Python'
  && rv.normalizeLinkKey(['https://linkedin.com/in/x']) === ''
  && rv.normalizeLinkKey('https://www.linkedin.com/in/x/') === 'linkedin.com/in/x'
  && rv.determineSkillBucket(['SQL']) !== rv.determineSkillBucket('SQL'),
  'validator array passthrough/bucket/link fake nahi, asal salamat')
const rg = await import('../services/reportGeneration.js')
ok(rg.isConcreteRole(['Data Analyst']) === false && rg.isConcreteRole('Data Analyst') === true
  && rg.scrubFlattery(['You are amazing']) === '' && typeof rg.scrubFlattery('Built SQL dashboards') === 'string',
  'report array role/flattery fake nahi, asal role salamat')
console.log(`ROUND56 ${n}/${n} PASS`)
