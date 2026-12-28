// Round61: LinkedIn scorecard, cluster demand, keyword JD denominator, rewrite brief array fake nahi
import assert from 'node:assert'
let n=0; const ok=(c,m)=>{assert(c,m);n++;console.log('ok',n,m)}
const sc=await import('../agents/linkedin/linkedinScorecard.js')
const mk=(v)=>({signals:{headline:{text:'Data Analyst | SQL'},about:{text:'x'.repeat(1500),length:1500},visibility:{connectionsCount:v(500)},completeness:{skillsCount:v(25),featuredCount:v(3)},featured:{count:v(3),items:[]}},act:{postsDataAvailable:true,status:'ok',recencyTier:'Regular',substance:{substanceScore:v(100)},domainAlignment:{domainKeywordOverlapScore:v(100)},networking:{outboundCommentsCount:v(9)},weeklyPostingCadence:v(2)}})
const badIn=mk((x)=>[String(x)]), goodIn=mk((x)=>x)
const bad=sc.computeLinkedInScorecard(badIn.signals,null,'Data Analyst',badIn.act)
const good=sc.computeLinkedInScorecard(goodIn.signals,null,'Data Analyst',goodIn.act)
ok(bad.score<good.score && bad.scoreBasis.sectionScore<good.scoreBasis.sectionScore && bad.scoreBasis.coreGaps.includes('thin skills bank') && good.score>=70,
 `linkedin scorecard array skills/featured/connections/substance fake nahi (bad ${bad.score} < good ${good.score}), asal salamat`)
const dc=await import('../agents/resume/market/dynamicCompetencyClusterizer.js')
const cBad=dc.dynamicClusterizer.buildClustersFromGraph(new Map([['SQL',[]]]),[{name:['SQL'],percentage:['80'],count:['80']},{name:'SQL',percentage:['80'],count:['80']}])
const cGood=dc.dynamicClusterizer.buildClustersFromGraph(new Map([['SQL',[]]]),[{name:'SQL',percentage:80,count:80}])
ok(cBad[0].demandPercentage===0&&cBad[0].isCore===false&&cGood[0].demandPercentage===80&&cGood[0].isCore===true,
 'cluster array name crash nahi + array demand Core fake nahi, asal 80% Core salamat')
const ka=await import('../agents/resume/market/keywordAlignment.js')
const aBad=ka.computeKeywordAlignment({roleName:'Data Analyst',canonicalResume:{skills:['SQL']},marketProfile:{sampleSize:['100'],skills:[{name:'SQL',count:['80'],percentage:['80'],category:'Core'},{name:'Python',count:['50'],percentage:['50']}]}})
const aGood=ka.computeKeywordAlignment({roleName:'Data Analyst',canonicalResume:{skills:['SQL']},marketProfile:{sampleSize:100,skills:[{name:'SQL',count:80,percentage:80,category:'Core'},{name:'Python',count:50,percentage:50}]}})
ok(aBad.totalJds!==100&&aGood.totalJds===100&&aGood.targetKeywords.includes('SQL'),
 `keyword array sampleSize/count JD denominator fake nahi (bad totalJds ${aBad.totalJds}), asal 100 salamat`)
const rg=await import('../agents/resume/validation/rewriteGuards.js')
const bBad=rg.buildRewriteBrief({missingSkillsEvidence:[{skill:['SQL'],count:['80'],totalJds:['100']},{skill:'Python',count:['80'],totalJds:['100']}],jdSampleSize:['100']})
const bGood=rg.buildRewriteBrief({missingSkillsEvidence:[{skill:'Python',count:80,totalJds:100}],jdSampleSize:100})
ok(bBad.jdSampleSize===null&&bBad.missingSkills.length===1&&bBad.missingSkills[0].jdEvidence.jdCount===null
 &&bGood.jdSampleSize===100&&bGood.missingSkills[0].jdEvidence.label==='in 80 of 100 JDs',
 'rewrite brief array skill/count/total JD evidence fake nahi, asal in-80-of-100 salamat')
console.log(`ROUND61 ${n}/${n} PASS`)
