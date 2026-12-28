// Round60: weave JD evidence, assessment phase/quant, LinkedIn activity, market profile array fake nahi
import assert from 'node:assert'
let n=0; const ok=(c,m)=>{assert(c,m);n++;console.log('ok',n,m)}
const wp=await import('../agents/resume/bulletEngine/weavePlanner.js')
const bad=wp.normalizeJdEvidence({skill:['SQL'],count:['80'],totalJds:['100'],requiredCount:['70'],percentage:['80'],tier:['Core']})
const good=wp.normalizeJdEvidence({skill:'SQL',count:80,totalJds:100,requiredCount:70})
ok(bad===null&&good.jdCount===80&&good.totalJds===100&&good.tier==='Core'&&good.percentage===80
 &&wp.tierForEvidence({jdCount:['80'],totalJds:['100']})==='Bonus'
 &&wp.isProjectSection(['Projects'])===false&&wp.isProjectSection('Projects')===true
 &&wp.domainOfSkill(['hipaa'])===null,
 'weave array skill/JD-count/tier Core fake nahi, asal 80/100 Core salamat')
const aa=await import('../agents/assessment/assessmentAgent.js')
const phaseBad=aa.detectHiringPhase({answers:{applications90d:['900'],funnel90d:{recruiterScreens:['10'],technicalRounds:['5'],finalRounds:['2'],offers:['1'],joiningStatus:['delayed']}}})
const phaseGood=aa.detectHiringPhase({answers:{applications90d:900,funnel90d:{recruiterScreens:10,technicalRounds:5,finalRounds:2,offers:1,joiningStatus:'delayed'}}})
const qBad=aa.extractQuantMetric({raw:'100',per_week:['999'],per_month:['888']})
const qGood=aa.extractQuantMetric({raw:'100',per_week:25,per_month:100})
ok(phaseBad.id!==5&&phaseBad.funnelSummary.applications90d===0&&phaseBad.funnelSummary.offers===0
 &&phaseGood.id===5&&phaseGood.funnelSummary.applications90d===900
 &&qBad.perWeek!==999&&qBad.perMonth!==888&&qGood.perWeek===25&&qGood.perMonth===100,
 'assessment array funnel Phase5/per-week fake nahi, asal Phase5 salamat')
const la=await import('../agents/linkedin/linkedinActivityEngine.js')
const long='Built SQL dashboards for finance team with dbt models and validation checks across sources and documented every metric definition for stakeholders across every finance review cycle this quarter'
const sigBad=la.extractLinkedInActivitySignals({posts:[{text:[long],likesCount:['500'],commentsCount:['50'],repostsCount:['20'],postedAt:Date.now()}],comments:[{text:['Great work on SQL dashboards and dbt validation across finance sources today']}]},['Data Analyst'],[['SQL']])
const sigGood=la.extractLinkedInActivitySignals({posts:[{text:long,likesCount:500,commentsCount:50,repostsCount:20,postedAt:Date.now()}],comments:[{text:'Great work on SQL dashboards and dbt validation across finance sources today'}]},'Data Analyst',['SQL'])
ok(sigBad.engagement.totalEngagements===0&&sigBad.substance.substantivePostsCount===0
 &&sigGood.engagement.totalEngagements===570&&sigGood.substance.substantivePostsCount===1,
 'linkedin activity array likes/text engagement fake nahi, asal 570 salamat')
const mp=await import('../agents/resume/market/marketProfileBuilder.js')
const mBad=mp.rebalanceMarketProfileSkills([{name:['SQL'],count:['80']},{name:'SQL',count:['80'],percentage:['80']}],['100'])
const mGood=mp.rebalanceMarketProfileSkills([{name:'SQL',count:80}],100)
ok(mBad.length===1&&mBad[0].count===0&&mBad[0].percentage===0
 &&mGood[0].count===80&&mGood[0].percentage===80&&mGood[0].category==='Core',
 'market profile array name/count/total fake nahi, asal 80% Core salamat')
console.log(`ROUND60 ${n}/${n} PASS`)
