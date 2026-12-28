// Round65: bulletParser/fraction/proof/marketEvidence/usSignals/linkedinNormalizer/jev/signal/brief array fake nahi
import assert from 'node:assert'
let n=0; const ok=(c,m)=>{assert(c,m);n++;console.log('ok',n,m)}
const bp=await import('../agents/resume/bulletEngine/bulletParser.js')
ok(bp.canonicalSkillKey(['SQL'])===''&&bp.canonicalSkillKey('SQL')==='sql'&&bp.sameSkill(['SQL'],['SQL'])===false&&bp.sameSkill('SQL','sql')===true
 &&bp.provenSkillsInBullet(['Built SQL dashboards'],['SQL']).length===0&&bp.provenSkillsInBullet('Built SQL dashboards',['SQL']).includes('SQL')
 &&bp.classifyBullet(['Built SQL dashboards reducing time by 30%']).provenSkills.length===0
 &&bp.classifyBullet('Built SQL dashboards reducing time by 30%').provenSkills.includes('SQL'),
 'bulletParser array skill/text proof fake nahi, asal SQL proof salamat')
const fc=await import('../agents/resume/bulletEngine/fractionClaims.js')
ok(fc.isQualityMetricBasis(['measured carefully in production logs weekly'])===false
 &&fc.isQualityMetricBasis('measured carefully in production logs weekly')===true
 &&fc.parseFractionDeclaration(['one-third'])===null&&fc.parseFractionDeclaration('one-third')?.family==='1/3'
 &&fc.fractionClaimsIn(['cut time by one-third']).length===0&&fc.fractionClaimsIn('cut time by one-third').length===1,
 'fraction array basis/declaration/claim fake nahi, asal salamat')
const pr=await import('../agents/resume/bulletEngine/proofReport.js')
const prBad=pr.buildProofReport({classifiedOriginals:[{text:'Built SQL dashboards',provenSkills:['SQL']}],rewrittenBullets:[{rewritten:['Built SQL dashboards'],addedKeywords:[['SQL']]}],jdEvidence:[{skill:['SQL']}],jdSampleSize:['100'],skillsWall:[['SQL']],jdSkillSet:[['SQL']]})
const prGood=pr.buildProofReport({classifiedOriginals:[{text:'Built SQL dashboards',provenSkills:['SQL']}],rewrittenBullets:[{rewritten:'Built SQL dashboards',addedKeywords:['SQL']}],jdEvidence:[{skill:'SQL'}],jdSampleSize:100,skillsWall:['SQL'],jdSkillSet:['SQL']})
ok(prBad.jdCoverage.evidenceSkillCount===0&&prBad.jdCoverage.sampleSize===null&&prGood.jdCoverage.evidenceSkillCount===1&&prGood.jdCoverage.sampleSize===100,
 'proof array skill/sample crash/fake JD coverage nahi, asal 100 salamat')
const me=await import('../agents/resume/market/marketEvidence.js')
const meBad=me.evaluateMarketEvidence({canonicalResume:{skills:[{name:['SQL']}],experience:[{bullets:[{text:['Built SQL']}]}]},targetJobDescription:['Need SQL'],marketProfile:{sampleSize:['100'],skills:[{name:['SQL'],frequency:['80'],frequencyRatio:['0.8']}]}})
const meCtx=me.buildMarketContextReport({bucketKey:['data-analyst'],marketVersion:['3'],evidenceAnalysis:{marketSampleSize:['100'],marketEvidenceGaps:[{skill:['SQL']}]}})
ok(meBad.marketSampleSize===15&&meBad.marketStrengths.length===0&&meCtx.bucketKey===''&&meCtx.marketSampleSize===5&&meCtx.marketEvidenceGaps[0].skill==='',
 'marketEvidence array skill/sample crash/fake nahi, honest default')
const us=await import('../agents/resume/market/usMarketSignals.js')
const usBad=us.detectUsMarketSignals({resumeText:['I hereby declare my marital status'],location:['Mumbai, India'],pageCount:['5']})
const usGood=us.detectUsMarketSignals({resumeText:'I hereby declare this resume',location:'Mumbai, India',pageCount:5})
ok(usBad.observations.length===0&&usGood.observations.length>0,
 'usSignals array text/location crash/fake nahi, asal declaration salamat')
const ln=await import('../agents/linkedin/linkedinNormalizer.js')
const lnBad=ln.normalizeLinkedInProfile({fullName:['Asha Rao'],headline:['Data Analyst'],connectionsCount:['500']})
const lnGood=ln.normalizeLinkedInProfile({fullName:'Asha Rao',headline:'Data Analyst',connectionsCount:'500+'})
ok(ln.sanitizeText(['Data Analyst'])===''&&ln.sanitizeText('Data Analyst')==='Data Analyst'
 &&ln.parseCount(['500'])===null&&ln.parseCount('500+')===500
 &&!JSON.stringify(lnBad).includes('Asha Rao')&&JSON.stringify(lnGood).includes('Asha Rao'),
 'linkedinNormalizer array naam/headline/connections fake nahi, asal salamat')
const jev=await import('../agents/linkedin/jevDiscrepancyClassifier.js')
ok(jev.classifyTitleDriftSync(['Senior Data Analyst'],['Senior Data Analyst']).explanation===undefined
 &&jev.classifyTitleDriftSync('Data Analyst','Data Analyst').choice==='IDENTICAL_OR_EQUIVALENT'
 &&jev.classifyTitleDriftSync('Data Analyst','Product Manager').isDiscrepancy===true,
 'jev array title identical-proof fake nahi (missing mana), asal title salamat')
const sig=await import('../agents/linkedin/linkedinSignalEngine.js')
const sigBad=sig.extractLinkedInSignals({isValid:true,headline:['Data Analyst | SQL'],about:['Built dashboards 30%'],connectionsCount:['500'],experiences:[{description:['x'.repeat(80)]}],skills:[['SQL']]},{targetRole:['Data Analyst']})
const sigGood=sig.extractLinkedInSignals({isValid:true,headline:'Data Analyst | SQL',about:'Built dashboards 30%',connectionsCount:500,experiences:[{description:'x'.repeat(80)}],skills:['SQL']},{targetRole:'Data Analyst'})
ok(sigBad.headline.isMissing===true&&sigBad.headline.targetRoleMatches===false&&sigGood.headline.isMissing===false&&sigGood.headline.targetRoleMatches===true,
 'linkedinSignal array headline/about/connections fake nahi, asal salamat')
const bg=await import('../agents/resume/bulletEngine/briefGenerator.js')
const bgBad=bg.buildBulletBrief({classified:[{bulletId:'b1',result:{hasMetric:true,metricTokens:[{raw:['30%']}]}}],weavePlan:{plans:[{lane:'weave_anchor',anchorBulletId:'b1',skill:['SQL'],jdEvidence:{label:['80 of 100 JDs']}}],missingCoreSkills:[['SQL']]}})
const bgGood=bg.buildBulletBrief({classified:[{bulletId:'b1',result:{hasMetric:true,metricTokens:[{raw:'30%'}]}}],weavePlan:{plans:[{lane:'weave_anchor',anchorBulletId:'b1',skill:'SQL',jdEvidence:{label:'80 of 100 JDs'}}],missingCoreSkills:['SQL']}})
ok(!JSON.stringify(bgBad).includes('80 of 100')&&bgBad.missingCoreSkills.length===0&&JSON.stringify(bgGood).includes('80 of 100 JDs')&&bgGood.missingCoreSkills.includes('SQL'),
 'brief array skill/JD-label/metric writer-evidence fake nahi, asal salamat')
console.log(`ROUND65 ${n}/${n} PASS`)
