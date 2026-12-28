// Round79: bulletParser/claimCal/method/weave/proof/linkedinNormalizer/signal/api/download/community/scorecard array fake nahi
import assert from 'node:assert'; import fs from 'node:fs'
let n=0; const ok=(c,m)=>{assert(c,m);n++;console.log('ok',n,m)}
const bp=await import('../agents/resume/bulletEngine/bulletParser.js')
ok(bp.classifyBullet('Built SQL reports',{isCurrentRole:['yes']}).isCurrentRole===false
 && bp.classifyBullet('Built SQL reports',{isCurrentRole:true}).isCurrentRole===true,
 'bulletParser array isCurrent present fake nahi, asal salamat (writing lane)')
const cc=await import('../agents/resume/bulletEngine/claimCalibration.js')
ok(cc.calibrateOwnershipText('Led migration of reports',{isCurrentRole:['yes']}).text.startsWith('Contributed')
 && cc.calibrateOwnershipText('Led migration of reports',{isCurrentRole:true}).text.startsWith('Contribute to'),
 'claimCalibration array isCurrent present-tense fake nahi, asal tense salamat (writing lane)')
const ms=await import('../agents/resume/bulletEngine/methodSelector.js')
ok(ms.selectMethods([{bulletId:'b1',result:{hasMetric:['yes'],hasResult:['yes'],hasProblem:['yes']}}])[0].method==='scope_only'
 && ms.selectMethods([{bulletId:'b1',result:{hasMetric:true,hasResult:true}}])[0].method==='XYZ',
 'methodSelector array hasMetric XYZ fake nahi, asal XYZ salamat (density lane)')
const wp=await import('../agents/resume/bulletEngine/weavePlanner.js')
ok(wp.normalizeJdEvidence({skill:'SQL',isSample:['yes']}).isSample===false
 && wp.normalizeJdEvidence({skill:'SQL',isSample:true}).isSample===true,
 'weavePlanner array isSample SAMPLE label fake nahi, asal sample salamat (JD lane)')
const pr=await import('../agents/resume/bulletEngine/proofReport.js')
ok(pr.buildProofReport({bullets:[],isSampleJdData:['yes']}).jdCoverage.isSample===false
 && !pr.buildProofReport({bullets:[],isSampleJdData:['yes']}).jdCoverage.sampleLabel.includes('SAMPLE')
 && pr.buildProofReport({bullets:[],isSampleJdData:true}).jdCoverage.isSample===true,
 'proofReport array sample/SAMPLE label fake nahi, asal sample salamat (proof lane)')
const ln=await import('../agents/linkedin/linkedinNormalizer.js')
ok(ln.normalizeLinkedInProfile({fullName:'Asha',apifyQuotaFallback:['yes']}).apifyQuotaFallback===false
 && ln.normalizeLinkedInProfile({fullName:'Asha',apifyQuotaFallback:true}).apifyQuotaFallback===true,
 'linkedinNormalizer array quota-fallback fake nahi, asal fallback salamat (LinkedIn lane)')
const ls=await import('../agents/linkedin/linkedinSignalEngine.js')
const fake=JSON.stringify(ls.extractLinkedInSignals({isValid:true,hasPicture:['yes'],pictureUrl:'https://x/p.jpg',hasBanner:['yes'],bannerUrl:'https://x/b.jpg',contactEmail:['a@b.com']}))
const real=JSON.stringify(ls.extractLinkedInSignals({isValid:true,hasPicture:true,pictureUrl:'https://x/p.jpg',hasBanner:true,bannerUrl:'https://x/b.jpg',contactEmail:'a@b.com'}))
ok(fake.includes('"hasPicture":false')&&fake.includes('"hasBanner":false')&&fake.includes('"hasContactEmail":false')
 && real.includes('"hasPicture":true')&&real.includes('"hasContactEmail":true'),
 'linkedinSignal array photo/banner/email fake nahi, asal salamat (LinkedIn lane)')
for(const [f,label,needle,bad] of [
 ['../../src/lib/api.js','api','res.data.done === true','Boolean(res.data.done)'],
 ['../../src/lib/downloadFullReport.js','download','reportData?.reportUnlocked !== true','Boolean(reportData?.teaserModeEnabled'],
 ['../../src/components/report/FinalNextAction.jsx','community','cfg.communityEnabled === true','Boolean(cfg.communityEnabled']]){
 const s=fs.readFileSync(new URL(f,import.meta.url),'utf8')
 ok(s.includes('Round79')&&s.includes(needle)&&!s.includes(bad),`${label} array done/unlock/community fake nahi, Round79 guard wired (queue/PDF lane)`)
}
const sc=fs.readFileSync(new URL('../../src/components/report/ResumeScoreCard.jsx',import.meta.url),'utf8')
ok(sc.includes('Round79')&&sc.includes('marketContext?.isFallback === true')&&!sc.includes('Boolean(marketContext?.isFallback)'),
 'scorecard array fallback label fake nahi, Round79 guard wired (report lane)')
console.log(`ROUND79 ${n}/${n} PASS`)
