// Round73: claimCal/clusters/jdWeave/metricDensity/bucket/jobResume/weaver/proof/placeholders/refinement array fake/crash nahi
import assert from 'node:assert'
let n=0; const ok=(c,m)=>{assert(c,m);n++;console.log('ok',n,m)}
const cc=await import('../agents/resume/bulletEngine/claimCalibration.js')
ok(cc.calibrateOwnershipText(['Led team of 5'],{}).text===''
 &&cc.calibrateOwnershipText('Led team of 5',{originalOwnership:'supported'}).text.startsWith('Supported')
 &&cc.upgradeDeliveryVerb(['Worked on SQL dashboards'],{original:['Worked on SQL dashboards']}).text===''
 &&cc.upgradeDeliveryVerb('Worked on SQL dashboards',{original:'Worked on SQL dashboards'}).text.startsWith('Developed'),
 'claimCalibration array bullet passthrough/upgrade fake nahi, asal ownership/verb salamat (writing lane)')
const cl=await import('../agents/resume/market/competencyClusters.js')
ok(cl.evaluateCandidateClusters(['data-analyst'],[],[]).length===0
 &&cl.evaluateCandidateClusters('data-analyst',['Tableau'],[]).length>0,
 'competencyClusters array role par default clusters fake nahi, asal JD clusters salamat (USP JD lane)')
const jw=await import('../agents/resume/bulletEngine/jdWeaveFallback.js')
const jwArr=jw.applyJdWeaveFallback([{bulletId:'b1',original:'Built payer reporting dashboards',rewritten:'Built payer reporting dashboards'}],
 {plans:[{skill:['HEDIS'],lane:'weave_anchor',anchorBulletId:'b1'}]})
const jwReal=jw.applyJdWeaveFallback([{bulletId:'b1',original:'Built payer reporting dashboards for quality measures',rewritten:'Built payer reporting dashboards for quality measures'}],
 {plans:[{skill:'HEDIS',lane:'weave_anchor',anchorBulletId:'b1'}]})
ok(jwArr.woven.length===0&&jwReal.woven.length===1,
 'jdWeaveFallback array skill weave fake nahi, asal anchored weave salamat (USP JD lane)')
const md=await import('../agents/resume/bulletEngine/metricDensity.js')
ok(md.hasMetricNumber(['improved 30%'])===false&&md.hasMetricNumber('improved 30%')===true,
 'metricDensity array metric fake nahi, asal metric salamat (USP metric/density lane)')
const rv=await import('../services/resumeValidator.js')
ok(rv.determineSkillBucket(['SQL'])===''&&rv.determineSkillBucket('SQL')==='Databases & Messaging'
 &&rv.determineSkillBucket('SQL',['data analyst'])!=='SQL & Core Database',
 'resumeValidator array skill/role par default bucket fake nahi, asal bucket salamat (skills wall lane)')
const jr=await import('../utils/reportJobResume.js')
ok(jr.claimFilter(['job1'],['w1'])._id===''&&jr.claimFilter('job1','w1')._id==='job1'
 &&jr.claimUpdate(['w1']).$set.workerId===''&&jr.isLeaseLive({leaseExpiresAt:['2999-01-01']})===false,
 'reportJobResume array job/worker/lease claim passthrough nahi, asal claim salamat (queue/restart lane)')
const sk=await import('../agents/resume/market/smartKeywordWeaver.js')
ok(sk.weaveToolIntoSentence(['Built dashboards'],['SQL'])===''
 &&sk.weaveToolIntoSentence('Built SQL dashboards','SQL')==='Built SQL dashboards'
 &&sk.cleanBoilerplateAndTense([{text:['Built SQL']}])[0]===''
 &&sk.normalizeSuggestedMetrics({rewrittenText:['Built SQL by 30%'],addedMetrics:[['30%']]}).rewrittenText==='',
 'smartKeywordWeaver array text/skill crash/fake nahi, asal weave salamat (USP keyword lane)')
const pr=await import('../agents/resume/bulletEngine/proofReport.js')
ok(pr.scoreBullet({bulletId:['b1'],type:['metric']}).bulletId===null
 &&pr.scoreBullet({bulletId:'b1',type:'metric'}).type==='metric',
 'proofReport array bulletId/type pointer passthrough nahi, asal proof salamat (pointer lane)')
const ph=await import('../services/resumePlaceholders.js')
const phArr=ph.injectCandidatePlaceholders({summary:['Data Analyst'],experiences:[{company:['Acme'],role:['Data Analyst'],bullets:[{text:['Built ERP reports']}]}]})
const phReal=ph.injectCandidatePlaceholders({summary:'Data Analyst',experiences:[{company:'Acme',role:'Data Analyst',bullets:[{text:'Built ERP reports'}]}]})
ok(phArr.resume.summary===''&&phArr.resume.experiences[0].bullets[0].text===''
 &&phReal.resume.experiences[0].bullets[0].text.includes('[name: X]')
 &&ph.renderCleanResume({summary:['x [name: X]'],experiences:[{bullets:[{text:['Built ERP [name: X]']}]}]}).summary==='',
 'resumePlaceholders array summary/bullet crash/passthrough nahi, asal X-cap lane salamat (candidate lane)')
const rg=await import('../agents/resume/validation/refinementGuards.js')
ok(rg.repairResultFirstText(['Built SQL improving speed by 30%']).text===''
 &&rg.repairResultFirstText('Built SQL dashboards for reporting teams').text.length>0,
 'refinementGuards array bullet result-first fake nahi, asal bullet salamat (writing lane)')
console.log(`ROUND73 ${n}/${n} PASS`)
