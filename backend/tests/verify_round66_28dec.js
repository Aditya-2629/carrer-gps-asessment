// Round66: metricPlanner/cert/candidateProfile/linkedinGuards/fault/contact/skillManifest/presentation array fake nahi
import assert from 'node:assert'
let n=0; const ok=(c,m)=>{assert(c,m);n++;console.log('ok',n,m)}
const mp=await import('../agents/resume/bulletEngine/metricPlanner.js')
ok(mp.metricTemplateFor({text:['Built SQL dashboards for finance team reporting']})===null
 &&mp.metricTemplateFor({text:'Built SQL dashboards for finance team reporting'})?.metric
 &&mp.scoreMetricFakeRisk([{text:['Improved by 30%']}],[]).quantifiedBullets===0
 &&mp.scoreMetricFakeRisk([{text:'Improved by 30%'}],[]).quantifiedBullets===1
 &&!JSON.stringify(mp.planSuggestedMetrics([{text:['Built dashboards'],section:['Experience']}])).includes('8+ recurring'),
 'metricPlanner array bullet se suggested metric/quantified fake nahi, asal metric salamat (USP)')
const cd=await import('../agents/resume/signals/certificationDetector.js')
ok(cd.detectCertifications({certifications:[{name:['AWS Certified Solutions Architect']}],skills:[['AWS Certified']],summary:{text:['AWS Certified Solutions Architect']}}).length===0
 &&cd.detectCertifications({certifications:[{name:'AWS Certified Solutions Architect'}]}).length===1,
 'certDetector array cert crash/fake nahi, asal cert salamat; cert bold 0% writing lane alag')
const cp=await import('../agents/resume/candidateProfile.js')
const profBad=cp.buildCandidateProfile({experience:[{title:['Data Analyst'],company:['Acme'],bullets:[['Built SQL']]}]})
const profGood=cp.buildCandidateProfile({experience:[{title:'Data Analyst',company:'Acme',dates:'Jan 2022 - Dec 2024',bullets:['Built SQL dashboards']}]})
ok(cp.bandForMonths(['36'],['2'])==='fresher'&&cp.bandForMonths(36,2)==='mid'
 &&profBad.roles[0].role===''&&profBad.roles[0].company===''&&profGood.roles[0].role==='Data Analyst'&&profGood.roles[0].company==='Acme',
 'candidateProfile array months/title/company band/role fake nahi, asal salamat')
const lg=await import('../agents/linkedin/linkedinGuards.js')
ok(lg.normKey(['SQL'])===''&&lg.normKey('SQL')==='sql'&&lg.canonicalSkillKey(['SQL'])===''&&lg.canonicalSkillKey('SQL')==='sql'
 &&lg.termInText(['SQL'],['Built SQL'])===false&&lg.termInText('SQL','Built SQL dashboards')===true
 &&lg.normalizeGuardText(['Data Analyst'])===''&&lg.normalizeGuardText('Data Analyst')==='Data Analyst',
 'linkedinGuards array skill/headline asal LinkedIn proof fake nahi, asal salamat')
const fd=await import('../agents/resume/faultDetector.js')
ok(fd.parseDateRange(['Jan 2022 - Dec 2024'])===null&&fd.parseDateRange('Jan 2022 - Dec 2024')?.months===36
 &&fd.stripCandidatePlaceholders(['Built X dashboards'])===''&&fd.stripCandidatePlaceholders('Built dashboards')==='Built dashboards'
 &&fd.normalizeResumeForFaults({experience:[{title:['Analyst'],company:['Acme'],dates:['Jan 2022 - Dec 2024']}]}).roles[0].role==='',
 'faultDetector array date/role/text 36-months fake nahi, asal date salamat')
const ch=await import('../agents/resume/synthesis/contactHeader27Dec.js')
ok(ch.buildContactHeaderItems({location:['Mumbai'],phone:['9999999999'],email:['a@b.com'],linkedin:['linkedin.com/in/x']}).length===0
 &&ch.buildContactHeaderItems({location:'Mumbai',phone:'9999999999',email:'a@b.com'}).length===3,
 'contactHeader array location/phone/email/link asal contact fake nahi, asal header salamat')
const sm=await import('../agents/resume/synthesis/skillManifest.js')
ok(sm.inferSkillCategory(['SQL'])===null&&sm.inferSkillCategory('SQL')==='Programming & Databases'
 &&sm.buildSkillManifest([['SQL']]).count===0&&sm.buildSkillManifest(['SQL']).count===1,
 'skillManifest array skill category/wall fake nahi, asal SQL wall salamat (USP)')
const pg=await import('../agents/resume/synthesis/presentationGuards.js')
ok(pg.fixYearsGrammar(['1 years experience'])===''&&pg.fixYearsGrammar('1 years experience')==='1 year experience',
 'presentationGuards array years/summary asal writing fake nahi, asal grammar salamat; spacing/density/Alekya bold writing suite')
console.log(`ROUND66 ${n}/${n} PASS`)
