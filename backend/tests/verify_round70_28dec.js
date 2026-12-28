// Round70: otp/jdTitles/humanize/parserQuality/todayDate/sectionOrder/claimValidator/dynamicScorer/textNormalizer/promptRegistry array fake/crash nahi
import assert from 'node:assert'
let n=0; const ok=(c,m)=>{assert(c,m);n++;console.log('ok',n,m)}
const oh=await import('../utils/otpHash.js')
ok(oh.hashOtp(['a@b.com'],['123456'])!==oh.hashOtp('a@b.com','123456')
 &&oh.otpMatches('a@b.com',['123456'],oh.hashOtp('a@b.com','123456'))===false
 &&oh.otpMatches('a@b.com','123456',oh.hashOtp('a@b.com','123456'))===true,
 'otpHash array email/otp asal hash/verify fake nahi, asal OTP salamat (security/coupon lane)')
const jd=await import('../utils/jdTitles.js')
ok(jd.normalizeTitleText(['Data Analyst'])===''&&jd.normalizeTitleText('Data Analyst')==='Data Analyst'
 &&jd.jdTitleKey(['Data Analyst'])===''&&jd.jdTitleKey('Data Analyst')==='dataanalyst'
 &&jd.titleSeniorityLevel(['Senior Data Analyst'])!==2&&jd.titleSeniorityLevel('Senior Data Analyst')===2
 &&jd.isGenericJdTitle(['Data Analyst'])===true&&jd.isGenericJdTitle('Data Analyst')===false,
 'jdTitles array title/key/seniority fake nahi, asal JD title salamat (USP JD lane)')
const hu=await import('../utils/humanizeReportCopy.js')
ok(hu.cleanAiBuzzwords(['Leverage data'])===''&&hu.cleanAiBuzzwords('Leverage data')==='Use data'
 &&hu.humanizeCopy(['Built SQL dashboards'])===''&&hu.humanizeCopy('Built SQL dashboards')==='Built SQL dashboards'
 &&hu.buildIdLookupMap({experience:[{company:['Acme Corp'],bullets:[{}]}]}).get('exp_1')==='experience'
 &&hu.buildIdLookupMap({experience:[{company:'Acme Corp',bullets:[{}]}]}).get('exp_1')==='Acme Corp'
 &&!hu.synthesizeWhyItWorks('Built SQL',['Built SQL by 30%']).includes('numbers')
 &&hu.synthesizeWhyItWorks('Built SQL','Built SQL dashboards by 30%').includes('numbers'),
 'humanize array copy/company/why fake nahi, asal report copy salamat')
const pq=await import('../agents/resume/signals/parserQuality.js')
ok(pq.detectParserQuality({summary:{text:['Contact a@b.com for details']}}).warnings.length===0
 &&pq.detectParserQuality({candidate:{summary:['Contact a@b.com']}}).warnings.length===0
 &&pq.detectParserQuality({summary:{text:'Contact a@b.com for details'}}).warnings.length===1,
 'parserQuality array summary warning fake nahi, asal warning salamat')
const td=await import('../utils/todayDate.js')
ok(td.parseRoleSpan({startDate:['Jan 2022'],endDate:['Dec 2023']})===null
 &&td.parseRoleSpan({dates:['Jan 2022 - Dec 2023']})===null
 &&td.parseRoleSpan({startDate:'Jan 2022',endDate:'Dec 2023'}).start===24264
 &&td.computeDateFacts([{title:['Data Analyst'],company:['Acme'],startDate:'Jan 2022',endDate:'Dec 2023'}]).roles[0].title==='',
 'todayDate array dates/title tenure-years fake nahi, asal span salamat')
const so=await import('../agents/resume/synthesis/sectionOrder27Dec.js')
ok(so.normalizeSectionOrderVariant(['competencies-first'])===null
 &&so.normalizeSectionOrderVariant('competencies-first')==='competencies-first'
 &&so.resolveSectionOrderVariant({variant:['skills-first']}).valid===false
 &&so.resolveSectionOrderVariant({variant:['skills-first']}).variant==='proof-first',
 'sectionOrder array variant fake nahi, Alekya proof-first default salamat')
const cv=await import('../agents/resume/validation/claimValidator.js')
ok(cv.tagEvidenceStatus(['Saved $50000'],new Set())==='UNVERIFIED'
 &&cv.tagEvidenceStatus('Saved $50000',new Set())==='UNVERIFIED'
 &&cv.replaceUnverifiedNumericTokens(['Saved $50000'])===''
 &&cv.buildSourceFactTokens({experience:[{company:'Acme',bullets:[{text:['Saved $50000']}]}]}).size===0
 &&cv.buildSourceFactTokens({experience:[{company:'Acme',bullets:[{text:'Saved $50000'}]}]}).has('$50000'),
 'claimValidator array grounded/source-token fake nahi, asal metric salamat (USP)')
const ds=await import('../agents/resume/dynamicScorer.js')
ok(ds.percentWithoutBaseline([['Improved reporting by 30%']]).length===0
 &&ds.percentWithoutBaseline(['Improved reporting by 30%']).length===1,
 'dynamicScorer array bullet percent-hit fake nahi, asal hit salamat')
const tn=await import('../services/documentParser/textNormalizer.js')
ok(tn.TextNormalizer.detectMultiColumn(['aaa    bbb'])===false
 &&tn.TextNormalizer.detectMultiColumn('aaa    bbb\nccc    ddd\neee    fff\nggg')===true
 &&tn.TextNormalizer.normalizeSummary({text:['Data Analyst']})===''
 &&tn.TextNormalizer.normalizeSummary({text:'Data Analyst'})==='Data Analyst',
 'textNormalizer array crash/summary fake nahi, asal parser salamat')
const pr=await import('../agents/core/promptRegistry.js')
let threw=false; try{pr.registerPrompt(['id70'],['v1'],['prompt text'])}catch{threw=true}
pr.registerPrompt('id70','v1','prompt text')
ok(threw&&pr.getPrompt(['id70'])===null&&pr.getPrompt('id70').version==='v1',
 'promptRegistry array id/version/text entry fake nahi, asal registry salamat')
console.log(`ROUND70 ${n}/${n} PASS`)
