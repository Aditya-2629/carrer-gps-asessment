// 28 Dec: admin preview locked + coupon score-drop regression.
process.env.NODE_ENV='test'; process.env.ADMIN_SESSION_SECRET='test-secret-28dec'
const assert=(c,m)=>{if(!c){console.error('FAIL',m);process.exitCode=1}else console.log('ok',m)}
const {generatePreviewToken,verifyPreviewToken,verifyAdminToken}=await import('../utils/adminAuth.js')
const {userSessionGuard}=await import('../utils/userAuth.js')
const {stampCanonicalNumbers}=await import('../utils/unlockedQualityFixes.js')
const {redactReportForTeaser}=await import('../utils/teaserRedactor.js')
const uid='6b31f5ff1861164ae409cbcd'
const {token}=generatePreviewToken(uid)
assert(verifyPreviewToken(token).userId===uid,'preview token verifies for its candidate')
assert(!verifyAdminToken(token).valid,'preview token is not admin')
assert(!verifyPreviewToken(token+'x').valid,'tampered preview token rejected')
const runGuard=(method,path)=>new Promise(r=>{const req={method,path,headers:{'x-preview-token':token},query:{userId:uid},params:{}}
 userSessionGuard(req,{status:(s)=>({json:(b)=>r({s,b})})},()=>r({s:200,req}))})
let g=await runGuard('GET','/report'); assert(g.s===200&&g.req.isPreview,'preview GET report allowed read-only')
g=await runGuard('POST','/generate-report'); assert(g.s===401,'preview cannot generate (no paid trigger)')
g=await runGuard('POST','/report'); assert(g.s===401,'preview POST report blocked')
// Old report, no canonical stamp: sb linkedin points inflated vs real score
const old={score:75,score_breakdown:{resume:{points:17},linkedin:{points:24},outbound:{points:17},interview:{points:17}},
 resume_agent:{dashboard:{score:68,bulletAudit:[{original:'Cut latency 40% for 100k users',verdict:'helping'}]}},
 linkedin_agent:{dataAvailable:true,score:72},scores:{outreach:{score:68},interview:{score:68}}}
const stamped=stampCanonicalNumbers(old)
const teaser=redactReportForTeaser(stamped,{teaserModeEnabled:true,reportUnlocked:false})
assert(stamped.canonicalNumbers.overallScore===69,'canonical overall one source = 69 not raw 75')
assert(JSON.stringify(teaser.canonicalNumbers)===JSON.stringify(stamped.canonicalNumbers),'locked teaser score == coupon-unlocked score')
console.log(process.exitCode?'FAILED':'ALL PASS')
