// Round63: reader score, metric cap, YOE/role/skill array fake nahi
import assert from 'node:assert'
let n=0; const ok=(c,m)=>{assert(c,m);n++;console.log('ok',n,m)}
const q=await import('../agents/resume/validation/qualityLanes.js')
const resume={roles:[{company:'Acme',dates:'2022-2024',bullets:['Built dashboards for sales team']}],projects:[],skillsLines:[]}
const rBad=q.validateReaderCritic({score:['8'],weakBullets:[{key:['0_0'],problem:['Built dashboards'],fix:['Replace "Built dashboards" with "Built SQL dashboards"']}],deductions:[['weak']],summaryPickReason:['good']},resume)
const rGood=q.validateReaderCritic({score:8,weakBullets:[{key:'0_0',problem:'Built dashboards',fix:'Replace "Built dashboards" with "Built SQL dashboards"'}],deductions:['weak']},resume)
ok(rBad.ok===false&&rGood.ok===true&&rGood.score===8&&rGood.weakBullets.length===1
 &&q.estimateLaneCostPaise([{content:['x'.repeat(400)]}],['650']).inputTokens===0
 &&q.estimateLaneCostPaise([{content:'x'.repeat(400)}],650).inputTokens===100,
 'reader array score/key/problem/fix/cost fake nahi, asal 8 salamat')
const ml=await import('../agents/resume/bulletEngine/metricLadder.js')
const cBad=ml.allocateResultPercentCap({preservedCount:['5'],candidates:[{key:'a',value:['20'],metricBasis:['x'.repeat(50)],order:['0']}]})
const cGood=ml.allocateResultPercentCap({preservedCount:5,candidates:[{key:'a',value:20,metricBasis:'x'.repeat(50)}]})
ok(cBad.preservedCount===0&&cBad.suggestedSlots===6&&cBad.kept[0].score<100&&cGood.preservedCount===5&&cGood.suggestedSlots===1&&cGood.kept[0].score===115,
 'metric cap array preserved/value/basis fake nahi, asal salamat')
const mc=await import('../agents/resume/orchestration/modeC_hybrid.js')
const mBad=mc.sanitizeModeCOutput({candidateSnapshot:{name:'Jane'}},{canonicalResume:{totalExperienceYears:['10'],years_of_experience:['10+ years']}})
const mGood=mc.sanitizeModeCOutput({candidateSnapshot:{name:'Jane'}},{canonicalResume:{totalExperienceYears:10}})
ok(!mBad.candidateSnapshot.yearsOfExperience&&mGood.candidateSnapshot.yearsOfExperience==='10+ years',
 'modeC array YOE senior fake nahi, asal 10 salamat')
const tl=await import('../agents/linkedin/linkedinThoughtLeadershipEvaluator.js')
const tBad=JSON.stringify(tl.buildDeterministicThoughtLeadership(['Data Analyst'],[['SQL']],[]))
const tGood=JSON.stringify(tl.buildDeterministicThoughtLeadership('Data Analyst',['SQL'],[]))
ok(!tBad.includes('"SQL"')&&tGood.includes('SQL'),
 'thought-leadership array role/skill fake nahi, asal SQL salamat')
const sy=await import('../agents/resume/synthesis/resumeSynthesis.js')
const sBad=await sy.buildSynthesisMessages({canonicalResume:{totalExperienceYears:['10'],candidate:{name:['Jane']},experiences:[{role:'Analyst',company:'Acme',bullets:[{id:'e1',text:'Built dashboards'}]}]},keywordAlignment:{missingFromResume:[['SQL']],skillsOnlyUnverified:[]}})
const sGood=await sy.buildSynthesisMessages({canonicalResume:{totalExperienceYears:10,candidate:{name:'Jane'},experiences:[{role:'Analyst',company:'Acme',bullets:[{id:'e1',text:'Built dashboards'}]}]},keywordAlignment:{missingFromResume:['SQL'],skillsOnlyUnverified:[]}})
ok(!JSON.stringify(sBad).includes('10+ years')&&JSON.stringify(sGood).includes('10+ years'),
 'synthesis array YOE/name/keyword prompt fake nahi, asal salamat')
const fr=await import('../agents/resume/synthesis/fullResumeRewrite.js')
ok(fr.buildDynamicHeadlineBridge(['Data Analyst'],['Analyst'],[['SQL']])===''
 &&fr.buildDynamicHeadlineBridge('Data Analyst','Analyst',['SQL']).includes('SQL'),
 'headline array role/title/competency fake nahi, asal salamat')
const mr=await import('../agents/resume/market/marketJdRetriever.js')
const bBad=await mr.ensurePriorityMarketBucket({roleTitle:['Data Analyst'],canonicalResume:{candidate:{targetRole:['Data Analyst']},totalExperienceYears:['10']}})
ok(bBad.ready===false&&bBad.bucketKey===null&&bBad.totalJds===0,
 'market bucket array role/YOE se JD bucket/scrape fake nahi (DB/scrape chhua hi nahi)')
console.log(`ROUND63 ${n}/${n} PASS`)
