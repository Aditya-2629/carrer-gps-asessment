// Round49 verify: headline [object]/crash + pointer fake metric/string
// list + keyword tier [90]/prep Kafka-fake/ledger crash + role title mirrors
import assert from 'node:assert'
let n = 0; const ok = (c, m) => { assert(c, m); n++; console.log('ok', n, m) }
const h = await import('../../src/lib/roleAwareHeadlines.js')
const bad = h.buildFallbackHeadlines({ targetRole: { x: 1 }, skills: [{ x: 1 }, true, ['SQL'], 'Python'] })
ok(!JSON.stringify(bad).includes('[object') && bad[0].headline.includes('Professional') && bad[0].headline.includes('Python'), 'headline object role/skills fake nahi, asal Python salamat')
ok(h.buildFallbackHeadlines({ targetRole: true })[0].headline.startsWith('Professional'), 'headline true role fake nahi')
ok(h.buildFallbackHeadlines({ targetRole: 'Data Analyst', skills: 'SQL' })[0].headline.includes('Data Analyst')
  && h.buildFallbackHeadlines(null)[0].headline.includes('Professional'), 'headline skills-string/null crash nahi')
const real = h.buildFallbackHeadlines({ targetRole: 'Healthcare Data Analyst', skills: ['SQL', 'sql', 'Python'] })
ok(real[0].headline.includes('Healthcare') && real[0].headline.includes('SQL, Python'), 'asal headline domain+skills salamat')
const pr = await import('../utils/pointerRetention.js')
ok(!pr.metricPresentInText({ x: 1 }, '[object Object]') && !pr.metricPresentInText(true, 'true')
  && !pr.metricPresentInText(['40%'], 'grew 40%'), 'pointer object/true/array metric fake-present nahi')
ok(pr.metricPresentInText('40%', 'grew 40%') && pr.metricPresentInText(40, 'grew 40 users'), 'asal metric 40%/40 salamat')
const g1 = pr.declaredMetricGate([{ bulletId: 'b1', proposedRewrite: 'Grew revenue', addedMetrics: '40%' }])
ok(g1.declared === 0 && g1.flags.length === 0, 'gate string addedMetrics char-char declared nahi')
const g2 = pr.declaredMetricGate([{ bulletId: 'b1', proposedRewrite: '[object Object] true', addedMetrics: [{ x: 1 }, true, ['40%']] }])
ok(g2.declared === 0 && g2.inText === 0, 'gate garbage metrics declared/inText fake nahi')
const g3 = pr.declaredMetricGate([{ bulletId: 'b1', proposedRewrite: 'Grew revenue 40%', addedMetrics: ['40%', '99%'] }])
ok(g3.declared === 2 && g3.inText === 1 && g3.flags.length === 1, 'asal gate declared/inText/flag salamat')
const full = pr.buildFullBulletList({ auditBullets: 'abc', writerBullets: [{ bulletId: 'w1', original: { x: 1 }, proposedRewrite: 'Real rewrite', addedMetrics: '40%' }] })
ok(full.length === 1 && full[0].original === '' && full[0].proposedRewrite === 'Real rewrite' && full[0].addedMetrics.length === 0, 'full list string-audit char pointer nahi, asal writer salamat')
ok(pr.showcaseFilterFlag('10', '2')?.fullPointers === 10 && pr.showcaseFilterFlag([10], [2]) === null
  && pr.showcaseFilterFlag(10, 2)?.showcasePointers === 2, 'showcase "10"/"2" flag salamat, array fake nahi')
const kw = await import('../agents/resume/market/keywordAlignment.js')
ok(kw.computeMarketSkillTier([90], [100]) === 'Bonus' && kw.computeMarketSkillTier(true, true) === 'Bonus', 'tier [90]/[100]/true Core fake nahi')
ok(kw.computeMarketSkillTier(90, 100) === 'Core' && kw.computeMarketSkillTier('90', '100') === 'Core', 'asal tier 90/"90" Core salamat')
ok(!kw.keywordMatchesText({ x: 1 }, '[object Object]') && !kw.keywordMatchesText(true, 'true')
  && kw.keywordMatchesText('SQL', 'built SQL dashboards'), 'keywordMatch garbage crash/fake nahi, asal SQL salamat')
ok(kw.cleanTargetRoleTitle({ x: 1 }, 'Data Analyst') === 'Data Analyst'
  && kw.cleanTargetRoleTitle('Senior', { x: 1 }) === 'Senior'
  && kw.cleanTargetRoleTitle(true, true) === 'Professional', 'cleanRole object/true fake nahi')
ok(kw.cleanTargetRoleTitle('', 'Senior Senior Data Analyst') === 'Senior Data Analyst'
  && kw.cleanTargetRoleTitle('Senior', 'Data Analyst') === 'Senior Data Analyst', 'asal cleanRole salamat')
const talkBad = kw.getTalkingPointsForKeyword({ x: 1 })
ok(!JSON.stringify(talkBad).includes('[object') && !JSON.stringify(kw.getTalkingPointsForKeyword('')).includes('Kafka'), 'prep object/khaali keyword Kafka/[object] fake nahi')
ok(JSON.stringify(kw.getTalkingPointsForKeyword('kafka')).includes('Kafka'), 'asal kafka prep salamat')
const led = kw.buildInterviewTalkingPointsLedger([null, { wovenKeyword: { x: 1 }, company: { x: 1 } }, { wovenKeyword: 'SQL', company: 'Acme' }])
ok(led.length === 2 && !JSON.stringify(led).includes('[object') && led[1].keyword === 'SQL' && led[1].company === 'Acme', 'ledger null crash nahi, object kw/company fake nahi, asal salamat')
const aa = await import('../agents/assessment/assessmentAgent.js')
const rv = await import('../services/resumeValidator.js')
ok(aa.cleanTargetRoleTitle(true, { x: 1 }) === 'Professional' && rv.cleanTargetRoleTitle(['Senior'], true) === 'Professional'
  && aa.cleanTargetRoleTitle('Senior', 'Data Analyst') === 'Senior Data Analyst'
  && rv.cleanTargetRoleTitle('', 'Data Analyst') === 'Data Analyst', 'role title dono mirrors garbage fake nahi, asal salamat')
console.log(`ROUND49 ${n}/${n} PASS`)
