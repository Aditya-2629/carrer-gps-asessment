// Round67: precomputed/summaryVoice/weaver/checklist/recValidator/refinement/qaCritic/rewriteCritic array fake nahi
import assert from 'node:assert'
let n=0; const ok=(c,m)=>{assert(c,m);n++;console.log('ok',n,m)}
const ps=await import('../agents/resume/signals/precomputedSignals.js')
ok(ps.computeBulletSignals('b1',['Built SQL dashboards improving reporting by 30%'],['SQL']).wordCount===0
 &&ps.computeBulletSignals('b1','Built SQL dashboards improving reporting by 30%',['SQL']).hasQuantifier===true
 &&ps.computeContactMergeSignal(['Reach me at a@b.com or 9999999999']).emailDetected===false
 &&ps.computeContactMergeSignal('Reach me at a@b.com for details on my SQL work and reporting experience today').emailDetected===true,
 'precomputedSignals array bullet/summary crash/fake nahi, asal signal salamat')
const sv=await import('../agents/resume/synthesis/summaryVoice27Dec.js')
ok(sv.specificSignals(['Data Analyst with 5 years SQL experience serving 200 users']).numbers.length===0
 &&sv.specificSignals('Data Analyst with SQL experience serving 200 users').toolLike.includes('SQL')
 &&sv.khaaliHits(['results-driven team player']).length===0
 &&sv.khaaliHits('results-driven team player').length===2
 &&sv.measureSummaryVoice({summary:['Data Analyst with SQL'],bullets:[['Built SQL']],role:['Data Analyst']}).words===0,
 'summaryVoice array summary specificity/khaali/words fake nahi, asal voice salamat; spacing/density writing suite')
const sk=await import('../agents/resume/market/smartKeywordWeaver.js')
ok(sk.classifyToolCategory(['SQL'],['Data Analyst'])!=='data_warehouse'
 &&sk.classifyToolCategory('SQL','Data Analyst')==='data_warehouse'
 &&!sk.buildHumanizedTalkingPoint(['SQL'],['Acme'],['Data Analyst']).targetInterviewQuestion.includes('SQL in production at Acme')
 &&sk.buildHumanizedTalkingPoint('SQL','Acme','Data Analyst').targetInterviewQuestion.includes('SQL in production at Acme')
 &&sk.isRoleCurrent({dates:['Jan 2022 - Present']})===false
 &&sk.isRoleCurrent({dates:'Jan 2022 - Present'})===true
 &&typeof sk.getRewriteHash(['b1'],['Built SQL'],[['SQL']])==='string'
 &&sk.validateEmphasisSpans(['Built SQL dashboards'],[{text:'Built'}]).length===0
 &&sk.validateEmphasisSpans('Built SQL dashboards',[{text:'Built'}]).length===1,
 'smartKeywordWeaver array skill/company/dates category/prep/current/hash-crash/emphasis fake nahi, asal salamat (USP prep)')
const ca=await import('../agents/resume/validation/checklistAudit.js')
ok(ca.stripCodedNames(['Built SQL dashboards'])===''&&ca.stripCodedNames('Built SQL dashboards')==='Built SQL dashboards'
 &&ca.parseDateRange(['Jan 2022 - Dec 2024']).start===null
 &&ca.parseDateRange('Jan 2022 - Dec 2024').start!==null,
 'checklistAudit array text/dates asal checklist/date fake nahi, asal salamat')
const rv=await import('../agents/resume/validation/recommendationValidator.js')
ok(rv.computeOverlapScore(['Built SQL dashboards'],['Built SQL dashboards'])===0
 &&rv.computeOverlapScore('Built SQL dashboards','Built SQL dashboards')===1,
 'recommendationValidator array diagnosis crash/overlap fake nahi, asal overlap salamat')
const rg=await import('../agents/resume/validation/refinementGuards.js')
ok(rg.repairDutyOpenerText(['Responsible for building SQL dashboards']).changed===false
 &&rg.repairDutyOpenerText('Responsible for building SQL dashboards').changed===true,
 'refinementGuards array bullet asal rewrite fake nahi, asal duty-repair salamat; Alekya bold/cert writing suite')
const qa=await import('../agents/resume/validation/resumeQaCritic.js')
ok(qa.findDroppedNumbers(['Improved reporting by 30% for 200 users'],['Improved reporting']).length===0
 &&qa.findDroppedNumbers('Improved reporting by 30% for 200 users','Improved reporting').length===2,
 'resumeQaCritic array original dropped-metric fake nahi, asal dropped salamat')
const rc=await import('../agents/resume/validation/rewriteCritic.js')
ok(rc.findXPlaceholders(['Improved by X%']).length===0&&rc.findXPlaceholders('Improved by X%').length===1
 &&rc.isDigitMetric(['30%'])===false&&rc.isDigitMetric('30%')===true
 &&rc.repairBulletGrammar(['Built SQL dashboards'])===''&&rc.repairBulletGrammar('Built SQL dashboards')==='Built SQL dashboards',
 'rewriteCritic array X/metric/grammar asal critic-proof fake nahi, asal salamat')
console.log(`ROUND67 ${n}/${n} PASS`)
