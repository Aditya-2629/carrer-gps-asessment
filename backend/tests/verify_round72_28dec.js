// Round72: duplicate/metric/technical/signal/section/consistency/evidence/linkedinScore/metricLadder/skillDemand array fake/crash nahi
import assert from 'node:assert'
let n=0; const ok=(c,m)=>{assert(c,m);n++;console.log('ok',n,m)}
const dup=await import('../agents/resume/signals/duplicateDetector.js')
ok(dup.detectDuplicateContent({experience:[{bullets:[{text:['Built SQL dashboards for reporting teams']},{text:['Built SQL dashboards for reporting teams']}]}]}).count===0
 &&dup.detectDuplicateContent({experience:[{id:'e1',bullets:[{id:'b1',text:'Built SQL dashboards for reporting teams daily'},{id:'b2',text:'Built SQL dashboards for reporting teams daily'}]}]}).count===1,
 'duplicateDetector array bullet crash/fake nahi, asal duplicate salamat (writing lane)')
const me=await import('../agents/resume/signals/metricExtractor.js')
ok(me.extractResumeMetrics({summary:['Improved by 30%'],experience:[{bullets:[{text:['Improved by 30%']}]}]}).summary.totalMetrics===0
 &&me.extractResumeMetrics({experience:[{id:'e1',bullets:[{id:'b1',text:'Improved reporting speed by 30%'}]}]}).summary.totalMetrics>=1,
 'metricExtractor array summary/bullet crash/fake nahi, asal metric salamat (USP metric lane)')
const ta=await import('../agents/resume/analyzers/technicalAnalyzer.js')
const tArr=ta.analyzeTechnical({},{},{experience:[{company:['Acme SQL'],bullets:[{text:['Built SQL APIs']}]}]})
const tReal=ta.analyzeTechnical({},{},{experience:[{id:'e1',company:'Acme',bullets:[{id:'b1',text:'Built SQL APIs with PostgreSQL'}]}]})
ok(Object.keys(tArr.domainMap).length===0&&Object.keys(tReal.domainMap).length>=1,
 'technicalAnalyzer array company/bullet crash/fake domain nahi, asal domain salamat')
const se=await import('../agents/resume/signals/signalEngine.js')
const sig=se.generateResumeSignals({experience:[{company:['Acme'],bullets:[{text:['Built SQL']}]}],skills:[['SQL']]})
const sigReal=se.generateResumeSignals({experience:[{id:'e1',company:'Acme',bullets:[{id:'b1',text:'Built SQL dashboards improving speed by 30%'}]}],skills:['SQL']})
ok(sig.metrics.summary.totalMetrics===0&&sigReal.metrics.summary.totalMetrics>=1
 &&se.formatCompactSignalSummary({skills:{skills:[{status:'skillEvidenceGap',skill:['SQL']}]},metrics:{metrics:[{value:['30%'],type:['percent']}]}}).includes('SQL')===false,
 'signalEngine array bullet/skill crash/fake nahi, asal signals salamat (e2e lane)')
const sa=await import('../agents/resume/signals/sectionAnalyzer.js')
const sec=sa.analyzeSections({candidate:{summary:['Data Analyst'],contact:{email:['@'],phone:['123'],location:['a','b','c']}},skills:[['SQL','Python'],'Tableau']})
const secReal=sa.analyzeSections({summary:'Data Analyst with SQL.',candidate:{contact:{email:'a@b.com',phone:'1234567890',location:'Austin'}},skills:['SQL','Python']})
ok(sec.summary.exists===false&&sec.contact.hasEmail===false&&sec.contact.hasPhone===false&&sec.skills.items===1
 &&secReal.summary.exists&&secReal.contact.hasEmail&&secReal.skills.items===2,
 'sectionAnalyzer array summary/contact/skill crash/fake nahi, asal sections salamat')
const cc=await import('../agents/resume/classification/consistencyChecker.js')
ok(cc.extractBulletIds([{bulletId:['b1']},{bulletId:'b2'},['b3']]).join(',')==='b2'
 &&cc.resolveEvidenceConsistency({strengths:[{evidence:[{bulletId:'b1'}]}],issues:[{evidence:[{bulletId:'b1'}]}]},{}).contradictions.length===1,
 'consistencyChecker array bulletId contradiction-miss nahi, asal contradiction salamat')
const ea=await import('../agents/resume/analyzers/evidenceAnalyzer.js')
ok(ea.analyzeEvidence({content:{observations:[null,{itemId:['e1']}]}},{experience:[{id:'e1',bullets:[{id:'b1',text:'Built SQL'}]}]}).ungroundedCount===2
 &&ea.filterGroundedObservations({content:{observations:[{id:'o1',evidenceLocated:['true']},{id:'o2',evidenceLocated:true}]}}).content.observations.length===1
 &&ea.filterGroundedObservations({content:{observations:'x'}}).content.observations.length===0,
 'evidenceAnalyzer null/array obs crash/fake-grounded nahi, asal grounded salamat')
const lsc=await import('../agents/linkedin/linkedinScorecard.js')
const liArr=lsc.computeLinkedInScorecard({headline:['x'],about:['x'],visibility:['x'],completeness:['x']},null,['Data Analyst'])
const liMiss=lsc.computeLinkedInScorecard({headline:{isMissing:true},about:{isMissing:true},visibility:{},completeness:{}},null,'Data Analyst')
ok(liArr.score<=liMiss.score&&liArr.score<70,'linkedinScorecard array sections/targetRole score fake nahi (LinkedIn lane)')
const ml=await import('../agents/resume/bulletEngine/metricLadder.js')
ok(ml.resultClaimTokensIn(['improved 30%']).length===0&&ml.resultClaimTokensIn('improved reporting speed by 30%').length===1,
 'metricLadder array metric token fake nahi, asal percent claim salamat (USP metric lane)')
const msdr=await import('../agents/resume/market/marketSkillDemandRegistry.js')
ok(msdr.getMarketDemandedSkills(['data-analyst']).length===0&&msdr.getMarketDemandedSkills('data-analyst').length>0,
 'skillDemand array role par default software skills fake nahi, asal JD demand salamat (USP JD lane)')
console.log(`ROUND72 ${n}/${n} PASS`)
