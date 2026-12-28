// Round74: skillCasing/toIst/providerOrder/factMetric/decodeHtml x2/otpStub/checkLinkedIn/unlockFlag/chunkErr array fake/crash nahi
import assert from 'node:assert'
let n=0; const ok=(c,m)=>{assert(c,m);n++;console.log('ok',n,m)}
const sc=await import('../services/skillCasing.js')
ok(JSON.stringify(sc.normalizeCategorizedSkills([{category:['db'],skills:[['sql']]}]))==='{}'
 &&sc.normalizeCategorizedSkills({databases:['sql','python']}).Databases?.includes('SQL'),
 'skillCasing array categorized passthrough nahi, asal skills wall salamat (skills lane)')
const et=await import('../services/errorTracking.js')
ok(et.toIst(['2026-12-28T00:00:00Z'])===null&&et.toIst('garbage')===null
 &&et.toIst('2026-12-28T00:00:00Z').includes('IST'),
 'errorTracking toIst array date fake/invalid crash nahi, asal IST salamat (admin lane)')
const po=await import('../ai/gateway/gptOssProviderOrder.js')
ok(po.providerRoutingForModel(['openai/gpt-oss-120b'])===null
 &&po.providerRoutingForModel('openai/gpt-oss-120b').order[0]==='crusoe/bf16'
 &&po.providerRoutingForModel('google/gemini-flash-lite')===null,
 'providerOrder array model par paid routing fake nahi, asal GPT-OSS order salamat (paid lane)')
const fn=await import('../agents/resume/facts/resumeFactNormalizer.js')
ok(fn.normalizeFacts([{text:'Built SQL',metric:['30%'],unit:['percent']}])[0].metric===''
 &&fn.normalizeFacts([{text:'Built SQL',metric:'30%'}])[0].metric==='30%',
 'factNormalizer array metric passthrough nahi, asal metric salamat (USP metric lane)')
const ka=await import('../agents/resume/market/keywordAlignment.js')
ok(ka.decodeHtmlEntities(['SQL &amp; Python'])===''&&ka.decodeHtmlEntities('SQL &amp; Python')==='SQL & Python',
 'keywordAlignment decodeHtml array passthrough/crash nahi, asal decode salamat (USP keyword lane)')
const aa=await import('../agents/assessment/assessmentAgent.js')
ok(aa.decodeHtmlEntities(['Data &amp; Analytics'])===''&&aa.decodeHtmlEntities('Data &amp; Analytics')==='Data & Analytics',
 'assessmentAgent decodeHtml array passthrough nahi, asal decode salamat (report lane)')
const otp=await import('../utils/otpStub.js')
ok(otp.normalizeEmail(['a@b.com'])===''&&otp.normalizeEmail(' A@B.com ')==='a@b.com'
 &&otp.isRenamableOtpStub([])===false&&otp.isRenamableOtpStub({})===true,
 'otpStub array email coercion/array user rename fake nahi, asal OTP lane salamat (security lane)')
const fv=await import('../../src/lib/formValidation.js')
ok(fv.checkLinkedIn(['linkedin.com/in/john']).ok===false
 &&fv.checkLinkedIn('linkedin.com/in/john').normalized==='https://www.linkedin.com/in/john'
 &&fv.checkLinkedIn('').skipped===true
 &&typeof fv.friendlyError(['x'],['bad'])==='string'&&fv.friendlyError(['x'],['bad']).length>10,
 'checkLinkedIn array profile ok fake nahi, asal LinkedIn salamat (LinkedIn lane)')
const rm=await import('../../src/lib/reportMetrics.js')
ok(rm.resolveReportUnlocked({unlocked:['true']})===false
 &&rm.resolveReportUnlocked({unlocked:true})===true
 &&rm.resolveReportUnlocked({reportUnlocked:false})===false,
 'reportMetrics array unlock flag par full report fake nahi, asal unlock salamat (teaser/coupon lane)')
const cr=await import('../../src/lib/chunkReload.js')
ok(cr.isChunkLoadError(['Loading chunk 5 failed'])===false
 &&cr.isChunkLoadError('Loading chunk 5 failed')===true
 &&cr.isChunkLoadError(new Error('Failed to fetch dynamically imported module'))===true,
 'chunkReload array error coercion reload fake nahi, asal chunk error salamat (refresh lane)')
console.log(`ROUND74 ${n}/${n} PASS`)
