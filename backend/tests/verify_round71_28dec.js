// Round71: paidLane/otpRate/alekyaLabel/rag/skillEvidence/contentAnalyzer/resumeTrim/agentContract/marketVersions/resumeState array fake/crash nahi
import assert from 'node:assert'
let n=0; const ok=(c,m)=>{assert(c,m);n++;console.log('ok',n,m)}
const pl=await import('../utils/paidLaneGuard.js'); pl._resetPaidLanesForTest()
const a1=pl.acquirePaidLane(['resume'],['user1']); const a2=pl.acquirePaidLane('resume','user1'); const a3=pl.acquirePaidLane('resume','user1')
ok(a1.allowed&&a2.allowed&&!a3.allowed&&a3.reason==='concurrent','paidLane array lane/user asal slot kabza nahi, asal rate-queue cap salamat (rate lane)')
const otp=await import('../utils/otpRateLimit.js'); otp._resetOtpRateLimitForTest()
ok(otp.reserveOtpSend({email:['a@b.com'],ip:['1.2.3.4'],now:1000000}).allowed
 &&otp.reserveOtpSend({email:'a@b.com',ip:'1.2.3.4',now:1001000}).allowed
 &&!otp.reserveOtpSend({email:'a@b.com',ip:'5.6.7.8',now:1002000}).allowed,
 'otpRate array email/ip asal cooldown kabza nahi, asal cooldown salamat (security/coupon lane)')
const al=await import('../services/alekyaPatterns.js')
ok(al.projectLabel({title:'SQL Dashboard',projectType:['client']})===null
 &&al.projectLabel({title:'SQL Dashboard',company:['Acme']})===null
 &&al.projectLabel({title:'SQL Dashboard',projectType:'client'})===null
 &&al.projectLabel({title:'SQL Dashboard',projectType:'personal'})==='Personal Project'
 &&al.applyProjectLabel({title:'SQL Dashboard',projectType:['client']})==='SQL Dashboard',
 'alekyaPatterns array client/company par Personal stamp fake nahi, asal label salamat (Alekya label lane)')
const rag=await import('../utils/ragEngine.js')
ok(rag.chunkText(['hello world. '.repeat(20)]).length===0&&rag.chunkText('hello world. '.repeat(20)).length===1
 &&rag.cosineSimilarity([['1'],2],[1,2])===0&&rag.cosineSimilarity([1,2],[1,2])>0.99,
 'ragEngine array text crash nahi + array-number cosine fake nahi, asal chunk/similarity salamat')
const se=await import('../agents/resume/signals/skillEvidence.js')
const blocks=se.collectSearchableEvidence({experience:[{id:'e1',company:['Acme SQL'],bullets:[{id:'b1',text:['Built SQL']}]}]})
const blocks2=se.collectSearchableEvidence({experience:[{id:'e1',company:'Acme',bullets:[{id:'b1',text:'Built SQL dashboards'}]}]})
ok(blocks.length===0&&blocks2.length===2,'skillEvidence array company/bullet evidence fake/crash nahi, asal evidence salamat (USP skills lane)')
const ca=await import('../agents/resume/analyzers/contentAnalyzer.js')
ok(ca.analyzeContent({},{},{experience:[{id:'e1',bullets:[{id:'b1',text:Array(12).fill('Built SQL')}]}]}).observations.length===0
 &&ca.analyzeContent({},{},{experience:[{id:'e1',bullets:[{id:'b1',text:'Worked on various SQL dashboards for reporting teams'}]}]}).observations.some(o=>o.type==='weak_verb'),
 'contentAnalyzer array bullet crash nahi, asal weak-verb salamat (writing lane)')
const rt=await import('../services/resumeTrim.js')
const trimmed=rt.trimResumeForDensity({summary:['Data Analyst'],headline:['Data Analyst'],experiences:[{company:['Acme'],bullets:[{text:['Built SQL']},{text:'Built SQL dashboards by 30%'}]}]})
const trimmed2=rt.trimResumeForDensity({summary:'Data Analyst with SQL.',experiences:[{company:'Acme',bullets:[{text:'Built SQL dashboards by 30%'}]}]})
ok(trimmed.resume.summary===''&&trimmed.resume.headline===''&&trimmed.resume.experiences[0].company===''&&trimmed.resume.experiences[0].bullets.length===1
 &&trimmed2.resume.experiences[0].company==='Acme'&&trimmed2.resume.experiences[0].bullets[0].text.includes('30%'),
 'resumeTrim array summary/company/bullet passthrough nahi, asal density salamat (spacing/density lane)')
const ac=await import('../agents/core/agentContract.js')
let threw=false; try{ac.defineAgent({id:['x'],name:['X'],version:['1'],purpose:['p']})}catch{threw=true}
ok(threw&&ac.makeEnvelope(ac.RESUME_AGENT,{success:true,status:['SUCCESS']}).status==='SUCCESS'
 &&ac.RESUME_AGENT.id==='resume'&&ac.LINKEDIN_AGENT.id==='linkedin',
 'agentContract array contract/envelope fake nahi, asal registry salamat')
const mv=await import('../agents/resume/market/marketVersions.js')
ok(mv.createVersionRecord({bucketKey:['data-analyst'],versionNumber:['2']}).bucketKey===''&&mv.createVersionRecord({bucketKey:['data-analyst']}).validationSummary.isValid===false
 &&mv.createVersionRecord({bucketKey:'data-analyst',versionNumber:2}).bucketKey==='data-analyst',
 'marketVersions array bucketKey pointer fake nahi, asal bucket salamat (USP JD lane)')
const rs=await import('../agents/resume/state/resumeState.js')
const st=rs.createResumeState({}); rs.setAnalyzerObservations(st,['content'],[{x:1}]); rs.setMetadata(st,{targetRole:['Data Analyst'],model:'gpt-oss'})
const st2=rs.createResumeState({}); rs.setAnalyzerObservations(st2,'content',[{x:1}])
ok(st.analyzerObservations.content===null&&st.metadata.targetRole===null&&st.metadata.model==='gpt-oss'&&st2.analyzerObservations.content.length===1,
 'resumeState array analyzer/metadata slot kabza nahi, asal state salamat')
console.log(`ROUND71 ${n}/${n} PASS`)
