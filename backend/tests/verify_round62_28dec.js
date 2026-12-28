// Round62: registry sample, bucket YOE, metric size, triage array fake nahi
import assert from 'node:assert'
let n=0; const ok=(c,m)=>{assert(c,m);n++;console.log('ok',n,m)}
const reg=await import('../agents/resume/market/marketSkillDemandRegistry.js')
const rBad=reg.getMarketDemandedSkills('unknown-role-xyz',{sampleSize:['100'],skills:[{name:'SQL',count:80,percentage:80,category:'Core'}]})
const rGood=reg.getMarketDemandedSkills('unknown-role-xyz',{sampleSize:100,skills:[{name:'SQL',count:80,percentage:80,category:'Core'}]})
ok(rBad.length===0&&rGood.length===1&&rGood[0].skill==='SQL'&&rGood[0].count===80&&reg.isValidMarketSkillToken(['SQL'])===false&&reg.isValidMarketSkillToken('SQL')===true,
 'registry array sampleSize/skill JD demand fake nahi, asal 100/SQL salamat')
const mb=await import('../agents/resume/market/marketBucketResolver.js')
ok(mb.extractResumeYearsDetailed({totalExperienceYears:['10']},'')===null
 &&mb.extractResumeYearsDetailed({totalExperienceYears:true},'')===null
 &&mb.extractResumeYearsDetailed({totalExperienceYears:10},'').years===10
 &&mb.mapYearsToBucket(['10'])==='3-5'&&mb.mapYearsToBucket(10)==='8+',
 'bucket array/true YOE senior fake nahi, asal 10 salamat')
const md=await import('../agents/resume/bulletEngine/metricDensity.js')
const sBad=md.sizeFor('records_per_month',{yearsExperience:['10'],stack:['excel'],level:['senior']})
const sGood=md.sizeFor('records_per_month',{yearsExperience:10})
const sNull=md.sizeFor('records_per_month',{})
ok(sBad.value===sNull.value&&sBad.position===sNull.position&&sGood.value>sNull.value,
 `metric size array years/stack/level senior fake/crash nahi (bad ${sBad.display} = null ${sNull.display} < good ${sGood.display}), asal salamat`)
const tri=await import('../agents/resume/validation/adminTriage.js')
const tBad=tri.computeAdminTriage({linkedinTruthIssueCount:['5'],codeErrors:'xxxxx',deterministicIssues:'x',identityIssues:null,degraded:['x'],diagnosisStatus:['FAILED']})
const tGood=tri.computeAdminTriage({linkedinTruthIssueCount:5,codeErrors:[1]})
ok(tBad.priority==='routine'&&tBad.score===0&&tGood.priority==='urgent'&&tGood.score===70,
 'triage array count/string errors/null list fake urgent/review/crash nahi, asal salamat')
console.log(`ROUND62 ${n}/${n} PASS`)
