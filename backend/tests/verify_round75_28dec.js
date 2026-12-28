// Round75: bulletGuards/wallCritic/summaryCritic/guardHardening/taskPolicy/modelRegistry/serializer/gateRepair/telemetry/funnel array fake/crash nahi
import assert from 'node:assert'
let n=0; const ok=(c,m)=>{assert(c,m);n++;console.log('ok',n,m)}
const bg=await import('../agents/resume/bulletEngine/bulletGuards.js')
ok(bg.checkBulletEngine({bullets:[{bulletId:'b1',original:'Built SQL reports',rewritten:['Built SQL reports']}]}) .issues.some(i=>i.type==='empty_bullet')
 && !bg.checkBulletEngine({bullets:[{bulletId:'b1',original:'Built SQL reports',rewritten:'Built SQL reports for finance teams'}]}).issues.some(i=>i.type==='empty_bullet'),
 'bulletGuards array rewritten asal bullet fake nahi, asal bullet salamat (writing lane)')
const wall=await import('../agents/resume/synthesis/skillsWallCritic27Dec.js')
ok(wall.measureSkillsWall({categorizedSkills:{Databases:['SQL']},bullets:[{rewritten:['Used SQL daily']}]}).provenCount===0
 && wall.measureSkillsWall({categorizedSkills:{Databases:['SQL']},bullets:[{rewritten:'Used SQL daily'}]}).provenCount===1,
 'skillsWallCritic array bullet proven-skill fake nahi, asal proven salamat (skills wall lane)')
const sum=await import('../agents/resume/synthesis/summaryCritic27Dec.js')
const good='Data analyst with SQL and Python experience improving reporting speed by 30% for finance teams through automated dashboards and careful stakeholder work every week'
ok(sum.measureSummaryCoverage({summary:[good],bullets:['Built SQL Python reports 30%'],skills:['SQL','Python']}).words===0
 && sum.measureSummaryCoverage({summary:good,bullets:['Built SQL Python reports 30%'],skills:['SQL','Python']}).words>20,
 'summaryCritic array summary coverage fake nahi, asal summary salamat (writing lane)')
const gh=await import('../agents/resume/validation/guardHardening.js')
ok(JSON.stringify(gh.dedupeSkillsWall({Databases:[['SQL'],'Python','python']}).categorizedSkills)==='{"Databases":["Python"]}'
 && gh.repairGuardErrors([{bulletId:'b1',original:'Built SQL',rewritten:['Built SQL 30%']}],[]).bullets[0].rewritten==='Built SQL',
 'guardHardening array skill/rewritten passthrough+suggested-metric fake nahi, asal wall/bullet salamat (USP lane)')
const tp=await import('../agents/resume/orchestration/taskPolicy.js')
ok(typeof tp.resolveTaskPolicy(['final_synthesis'],{model:['x'],provider:['y']}).model==='string'
 && tp.resolveTaskPolicy('final_synthesis',{model:'openai/gpt-oss-120b'}).model==='openai/gpt-oss-120b',
 'taskPolicy array task/model paid policy fake nahi, asal policy salamat (paid lane)')
const mr=await import('../ai/config/modelRegistry.js')
ok(mr.getModel(['openai/gpt-oss-120b'])===null && mr.isModelAllowedForData(['openai/gpt-oss-120b'],false).allowed===false
 && mr.getModel('openai/gpt-oss-120b') && mr.listModelsForPurpose(['resume_analysis']).length===0,
 'modelRegistry array model allowed fake nahi, asal model salamat (paid lane)')
const ser=await import('../agents/resume/resumeAgent.inputSerializer.js')
ok(!ser.serializeResumeForLLM({candidate:{name:['John']},experience:[{id:'e1',role:['Analyst'],company:['Acme'],bullets:[{id:'b1',text:['Built SQL']}]}]}).includes('Built SQL')
 && ser.serializeResumeForLLM({candidate:{name:'John'},experience:[{id:'e1',role:'Analyst',company:'Acme',bullets:[{id:'b1',text:'Built SQL'}]}]}).includes('Built SQL'),
 'inputSerializer array role/name crash/fake nahi, asal resume salamat (e2e lane)')
const gate=await import('../agents/resume/validation/gateRepairLoop.js')
const gr=gate.deterministicRepairs({summary:['SQL analyst'],roles:[{company:'Acme',dates:'2024',bullets:[['Built SQL'],'Built Python reports']}]},[])
ok(gr.resume.summary==='' && JSON.stringify(gr.resume.roles[0].bullets)==='["Built Python reports"]',
 'gateRepair array summary/bullet passthrough nahi, asal bullet salamat (resume lane)')
const tel=await import('../telemetry/telemetryStore.js')
const entry=tel.telemetryStore.recordCall({model:['gpt-oss'],latencyMs:['100'],costUsd:['0.01'],inputTokens:['10']})
ok(entry.model!=='gpt-oss' && entry.latencyMs===0 && entry.costUsd===0 && entry.costInr===0
 && tel.telemetryStore.recordCall({model:'openai/gpt-oss-120b',latencyMs:100,costUsd:0.01}).costInr>0,
 'telemetryStore array model/cost fake nahi, asal telemetry salamat (admin lane)')
const fun=await import('../utils/funnelPhaseEngine.js')
ok(fun.normalizeRoleToBenchmark(['Data Analyst'])==='' && fun.normalizeRoleToBenchmark('Data Analyst').includes('Data Analyst'),
 'funnel array role default benchmark fake nahi, asal role salamat (report lane)')
console.log(`ROUND75 ${n}/${n} PASS`)
