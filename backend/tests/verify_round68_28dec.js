// Round68: baseline/detail/dictionary/quality/writing/jdGrounding/fillSlots/factNormalizer array fake nahi
import assert from 'node:assert'
let n=0; const ok=(c,m)=>{assert(c,m);n++;console.log('ok',n,m)}
const bm=await import('../agents/resume/validation/baselineMetric27Dec.js')
ok(bm.detectVaguePercent(['Improved efficiency by 40%']).vague===false
 &&bm.detectVaguePercent('Improved efficiency by 40%').vague===true
 &&!bm.checkBaselineMath(['Cut cycle from about 10 days to about 7 days, a 30% cut']).pair
 &&bm.checkBaselineMath('Cut cycle from about 10 days to about 7 days, a 30% cut').ok===true
 &&bm.buildBaselinePrepEntry({bulletId:'b1',baseline:['about 10 days before']})===null
 &&bm.buildBaselinePrepEntry({bulletId:'b1',baseline:'about 10 days before'}).kind==='suggested_baseline',
 'baselineMetric array bullet/baseline vague/math/prep fake nahi, asal salamat (USP baseline)')
const dd=await import('../agents/resume/validation/detailDepth.js')
ok(dd.contentWords(['Built SQL dashboards']).length===0
 &&dd.contentWords('Built SQL dashboards').includes('sql')
 &&dd.keywordCoverage(['SQL'],['Built SQL dashboards']).coveragePct===0
 &&dd.keywordCoverage([['SQL']],'Built SQL dashboards').coveragePct===null
 &&dd.keywordCoverage(['SQL'],'Built SQL dashboards').coveragePct===100
 &&dd.pointerRetention([['Built SQL dashboards for finance']],['Built SQL dashboards for finance']).retentionPct===null
 &&dd.pointerRetention(['Built SQL dashboards for finance'],'Built SQL dashboards for finance').retentionPct===100,
 'detailDepth array text/keyword coverage/retention fake nahi, asal density salamat')
const dr=await import('../agents/resume/validation/dictionaryRepair.js')
ok(dr.repairTenseBullet(['Builded SQL dashboards']).text===''
 &&dr.repairTenseBullet('Builded SQL dashboards').text==='Built SQL dashboards'
 &&dr.verbForm(['build'],'past')===null&&dr.verbForm('build','past')==='built',
 'dictionaryRepair array bullet/verb asal rewrite fake nahi, asal tense salamat')
const qr=await import('../agents/resume/validation/qualityRules27Dec.js')
ok(qr.explicitLabelsIn(['Personal Project: SQL dashboard']).length===0
 &&qr.explicitLabelsIn('Personal Project: SQL dashboard').includes('personal_project')
 &&qr.checkLabelRule({original:['Built SQL'],rewritten:['Personal Project: Built SQL']}).length===0
 &&qr.checkLabelRule({original:'Built SQL',rewritten:'Personal Project: Built SQL'}).length===1
 &&qr.checkFraudMetricRule({original:['Built fraud model'],rewritten:['Improved precision and recall for fraud']}).length===0
 &&qr.checkFraudMetricRule({original:'Built fraud model',rewritten:'Improved precision and recall for fraud'}).length===1,
 'qualityRules array label/fraud asal explicit-proof fake nahi, asal rule salamat')
const wq=await import('../agents/resume/validation/writingQuality28Dec.js')
ok(wq.repairWritingGrammar(['Improved reporting and reducing errors'])===''
 &&wq.repairWritingGrammar('Improved reporting and reducing errors')==='Improved reporting and reduced errors'
 &&wq.isMechanicalRewrite(['Built SQL dashboards'],['Built SQL dashboards'])===false
 &&wq.ensureSummaryResultMetric(['Data Analyst'],['Improved reporting by 30%'],'').summary===''
 &&wq.ensureSummaryResultMetric('Data Analyst',['Improved reporting by 30%'],'').changed===true
 &&wq.stripCertificationBold([{name:['**AWS**'],title:['**SQL**']}])[0].name===''
 &&wq.stripCertificationBold([{name:'**AWS**',title:'SQL'}])[0].name==='AWS',
 'writingQuality array grammar/mechanical/summary/cert asal fake nahi, asal writing + cert bold 0 salamat')
const jg=await import('../agents/resume/market/jdGroundingGate27Dec.js')
const jd='We need a Data Analyst with strong SQL and Python skills for reporting, dashboards, stakeholder work and data quality checks across finance teams every week.'
ok(jg.isSkillGroundedInJd(['SQL'],jd).grounded===false
 &&jg.isSkillGroundedInJd('SQL',jd).grounded===true
 &&jg.isSkillGroundedInJd('SQL',[jd]).grounded===true
 &&jg.groundSkillsForJd([['SQL'],'Python','Cobol'],jd).kept.join()=== 'Python'
 &&jg.groundSkillsForJd(['SQL','Python'],jd).kept.length===2,
 'jdGrounding array skill/JD grounded fake nahi, asal JD coverage salamat (USP)')
const fs=await import('../agents/resume/validation/fillInSlots.js')
ok(fs.stripFillInSlots(['Built SQL [ADD: metric] dashboards'])===''
 &&!fs.stripFillInSlots('Built SQL [ADD: metric] dashboards').includes('[ADD')
 &&fs.countFillInSlots(['Built [ADD: x]'])===0&&fs.countFillInSlots('Built [ADD: x]')===1,
 'fillInSlots array slot candidate-leak/count fake nahi, asal strip salamat')
const fn=await import('../agents/resume/facts/resumeFactNormalizer.js')
const bad=fn.normalizeFacts([{id:['f1'],bulletId:['b1'],text:['Built SQL'],value:['30%'],section:['experience']}])
const good=fn.normalizeFacts([{id:'f1',bulletId:'b1',text:'Built SQL',value:'30%',section:'experience'}])
ok(bad[0].text===''&&bad[0].value===''&&good[0].text==='Built SQL'&&good[0].value==='30%'
 &&fn.getFactsForBullet(good,['b1']).length===0&&fn.getFactsForBullet(good,'b1').length===1,
 'factNormalizer array fact fields asal fact fake nahi, asal fact salamat')
console.log(`ROUND68 ${n}/${n} PASS`)
