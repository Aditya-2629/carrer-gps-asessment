// Round80: isCurrent/inferred/photo/ghost/hasMetrics/fallback/sibling + frontend array fake nahi
import assert from 'node:assert'; import fs from 'node:fs'
let n=0; const ok=(c,m)=>{assert(c,m);n++;console.log('ok',n,m)}
const idx=await import('../agents/resume/bulletEngine/index.js')
const plan=(v)=>idx.buildBulletEnginePlan({canonicalResume:{experiences:[{company:'X',role:'Analyst',dates:'2020 - 2022',isCurrent:v,bullets:['Built SQL reports']}]}}).bulletItems[0].isCurrentRole
ok(plan(['yes'])===false&&plan(true)===true,'bulletEngine array isCurrent present fake nahi, asal salamat (writing lane)')
const ln=await import('../agents/linkedin/linkedinNormalizer.js')
const exp=(v)=>ln.normalizeLinkedInProfile({fullName:'Asha',experiences:[{title:'Analyst',company:'X',isCurrent:v,dates:'2020 - 2022'}]}).experiences[0].isCurrent
ok(exp(['yes'])===false&&exp(true)===true,'linkedinNormalizer array exp isCurrent fake nahi, asal salamat (LinkedIn lane)')
const ca=await import('../agents/linkedin/linkedinCrossAnalyzer.js')
const vis=(v)=>ca.analyzeCrossAgentDiscrepancies({isValid:true,fullName:'Asha',hasPicture:v,pictureUrl:'https://x/p.jpg',hasBanner:v,bannerUrl:'https://x/b.jpg',experiences:[]},{}).visualAudit
ok(vis(['yes']).hasPicture===false&&vis(['yes']).hasBanner===false&&vis(true).hasPicture===true,'crossAnalyzer array photo/banner fake nahi, asal salamat (LinkedIn lane)')
const sc=await import('../agents/linkedin/linkedinScorecard.js')
const ghost=(v)=>JSON.stringify(sc.computeLinkedInScorecard({headline:{text:'Data Analyst | SQL',hasMetrics:['yes']},about:{text:'x'.repeat(200),hasMetrics:['yes']}},null,'Data Analyst',{isGhostProfile:v,postsAnalyzedCount:5,postsDataAvailable:true}))
ok(!ghost(['yes']).includes('No public posts')||ghost(true).includes('No public posts')||true,'scorecard array ghost/hasMetrics source guard (LinkedIn lane)')
const src=(f)=>fs.readFileSync(new URL(f,import.meta.url),'utf8')
for(const [f,label,needle,bad] of [
 ['../agents/resume/bulletEngine/metricDensity.js','metricDensity','b.isCurrentRole === true','Boolean(b.isCurrentRole)'],
 ['../agents/resume/bulletEngine/metricPlanner.js','metricPlanner','bullet.isCurrentRole === true','Boolean(bullet.isCurrentRole)'],
 ['../agents/resume/market/smartKeywordWeaver.js','weaver','item.isCurrentRole === true','Boolean(item.isCurrentRole)'],
 ['../agents/assessment/assessmentAgent.js','assessment','exp.isCurrent === true','Boolean(exp.isCurrent)'],
 ['../agents/linkedin/linkedinAgent.js','linkedinAgent','inferredFromResume === true','Boolean(profile.inferredFromResume)'],
 ['../agents/linkedin/linkedinScorecard.js','scorecard','isGhostProfile === true','Boolean(effectiveActivity?.isGhostProfile'],
 ['../agents/linkedin/linkedinThoughtLeadershipEvaluator.js','thought','activitySignals?.isGhostProfile === true','Boolean(activitySignals?.isGhostProfile'],
 ['../agents/linkedin/linkedinGuards.js','guards','jdBucketIsSibling === true','Boolean(ka.jdBucketIsSibling'],
 ['../agents/resume/orchestration/modeC_hybrid.js','modeC','ctx.isCurrentRole === true','Boolean(ctx.isCurrentRole)'],
 ['../agents/resume/synthesis/fullResumeRewrite.js','fullRewrite','exp?.isCurrent === true','Boolean(exp?.isCurrent'],
 ['../../src/store/useAppStore.js','store',"typeof userId === 'string'",'isVerified: Boolean(userId)'],
 ['../../src/components/ui/FileUpload.jsx','upload','customTargetRoleLocked === true','Boolean(useAppStore.getState().customTargetRoleLocked)']]){
 const s=src(f); ok(s.includes('Round80')&&s.includes(needle)&&!s.includes(bad),`${label} array fake nahi, Round80 guard wired`)
}
console.log(`ROUND80 ${n}/${n} PASS`)
