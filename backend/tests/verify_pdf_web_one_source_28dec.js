// 28 Dec Alekya PDF vs web: score 50 vs web, funnel 2,500 exact,
// rewrites PDF mein 15 web par kuch gayab. Ek source proof.
import assert from 'node:assert'
import { finalBulletList, computeCanonicalNumbers } from '../utils/unlockedQualityFixes.js'
import { resolveReportFunnel, resolveBulletRewrites, resolveOverallDisplay } from '../../src/lib/reportMetrics.js'
let n=0; const ok=(c,m)=>{assert(c,m);n++}
const report={
  canonicalNumbers:{overallScore:69,measuredPillars:4,pillars:{resume25:17,linkedin25:18,outbound25:16,interview25:18}},
  user_answers:{funnel90d:{applications90d:2500,applications90dIsEstimate:true,recruiterScreens:15,technicalRounds:0,finalRounds:0,offers:0}},
  resume_agent:{dashboard:{bulletAudit:[
    {bulletId:'a',original:'Built X with React.',verdict:'hurting'},
    {bulletId:'b',original:'Built Y with Node.',verdict:'hurting'},
    {bulletId:'locked1',locked:true}]},
    bulletUpgrades:[{bulletId:'b',original:'Built Y with Node.',rewritten:'Built Y with Node, serving 35K+ users.',addedMetrics:['35K+ users']}],
    bulletSuggestions:[{bulletId:'c',original:'Built Z with Java.',proposedRewrite:'Built Z with Java at scale.'}]},
}
const web=resolveBulletRewrites(report)
ok(web.length===4,'audit 3 + extra pointer, locked bacha')
ok(web.find(b=>b.bulletId==='b').rewritten.includes('35K'),'PDF-only upgrade web par bhi')
ok(web.find(b=>b.bulletId==='c').rewritten.includes('scale'),'audit se bahar pointer na khoya')
const back=finalBulletList(report)
ok(back.length===3,'backend locked hata, teen pointer')
ok(back.find(b=>b.bulletId==='b').rewritten.includes('35K'),'backend wahi writer text')
ok(back.find(b=>b.bulletId==='c'),'backend extra pointer')
const f=resolveReportFunnel(report)
ok(f.applications90d===2500&&f.applicationsIsEstimate===true,'band estimate flag saath')
ok(f.recruiterScreens===15&&f.technicalRounds===0,'funnel ek source')
const cn=computeCanonicalNumbers(report)
ok(cn.funnel.applications90d===2500&&cn.funnel.applicationsIsEstimate===true,'canonical funnel stamp')
ok(resolveOverallDisplay(report).score===69,'PDF/web ek score')
const exact=resolveReportFunnel({user_answers:{funnel90d:{applications90d:300,recruiterScreens:15,technicalRounds:8,finalRounds:3}}})
ok(exact.applications90d===300&&!exact.applicationsIsEstimate&&exact.technicalRounds===8,'exact funnel exact hi')
console.log(`verify_pdf_web_one_source_28dec: ${n}/${n} pass`)
