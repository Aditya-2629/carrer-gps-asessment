// Round78: normalizer/method/modeC/modeD/taskPolicy/adminCache/linkedinActivity/dashboard/pdf/audit array fake/crash nahi
import assert from 'node:assert'; import fs from 'node:fs'
let n=0; const ok=(c,m)=>{assert(c,m);n++;console.log('ok',n,m)}
const nz=await import('../agents/resume/resumeAgent.normalizer.js')
ok(nz.cleanFieldText(['Data Analyst'])==='' && nz.cleanFieldText('Data Analyst')==='Data Analyst'
 && nz.graduationYearOf(['2022'])==='' && nz.graduationYearOf('2018 - 2022')==='2022'
 && nz.canonicalizeDateRange(['2020 - Present'])==='' && nz.canonicalizeDateRange('2020 - Present').includes('2020')
 && nz.inferRoleFromKeywordFrequency(['sql tableau'])==='Professional'
 && nz.decodeHtmlEntities(['a &amp; b'])==='' && nz.decodeHtmlEntities('a &amp; b')==='a & b',
 'normalizer array field/saal/date/role fake/crash nahi, asal salamat (resume lane)')
const ms=await import('../agents/resume/bulletEngine/methodSelector.js')
ok(ms.selectMethods({a:1}).length===0 && ms.selectMethods([{bulletId:'b1'}]).length===1,
 'methodSelector object crash nahi, asal list salamat (writing lane)')
const mc=await import('../agents/resume/orchestration/modeC_hybrid.js')
ok(mc.detectBulletRepetitions({a:1}).hasRepetitions===false
 && mc.detectBulletRepetitions([{bulletId:'1',rewrittenText:['Built SQL'],originalText:['Built']},null]).hasRepetitions===false
 && mc.detectBulletRepetitions([{bulletId:'1',rewrittenText:'Built SQL reports for finance teams daily',originalText:'Built reports'}]).hasRepetitions===false,
 'modeC repetitions object/array-text crash nahi, asal bullet salamat (density lane)')
const md=await import('../agents/resume/orchestration/modeD_chunked.js')
const fake=md.partitionResumeIntoChunks({summary:{text:['SQL analyst']},candidate:{name:['Asha']},skills:[{name:['SQL']}]},['Data Analyst'])
const real=md.partitionResumeIntoChunks({summary:{text:'SQL analyst'},candidate:{name:'Asha'},skills:[{name:'SQL'}]},'Data Analyst')
ok(!fake[0].content.includes('Asha') && !fake[0].content.includes('TARGET ROLE: Data Analyst') && real[0].content.includes('Asha') && real[0].content.includes('SQL analyst'),
 'modeD array role/naam/summary prompt fake/crash nahi, asal chunk salamat (resume lane)')
const tp=await import('../agents/resume/orchestration/taskPolicy.js')
ok(tp.resolveTaskPolicy('resume',{temperature:['0.2'],maxTokens:['100']}).temperature!==undefined
 && !Array.isArray(tp.resolveTaskPolicy('resume',{temperature:['0.2']}).temperature)
 && tp.resolveTaskPolicy('resume',{temperature:0.2,maxTokens:100}).temperature===0.2,
 'taskPolicy array temperature/maxTokens paid passthrough nahi, asal number salamat (cost lane)')
const ac=await import('../utils/adminCache.js')
ac.adminCacheClear(); ac.adminCacheSet(['admin:users'],{x:1}); ac.adminCacheSet('admin:users',{y:2}); ac.adminCacheInvalidate(['admin'])
ok(ac.adminCacheGet('admin:users')?.y===2 && ac.adminCacheGet(['admin:users'])===null,
 'adminCache array key poison/invalidate crash nahi, asal cache salamat (admin lane)')
const la=await import('../agents/linkedin/linkedinActivityEngine.js')
ok(la.extractLinkedInActivitySignals({isGhostProfile:['yes'],posts:[{text:'SQL post'}]}).isGhostProfile===false
 && la.extractLinkedInActivitySignals({isGhostProfile:true,posts:[{text:'SQL post'}]}).isGhostProfile===true,
 'linkedinActivity array ghost fake nahi, asal ghost salamat (LinkedIn lane)')
for(const [f,label,needle,bad] of [
 ['../../src/components/report/ReportDashboard.jsx','dashboard','data.reportUnlocked === true','Boolean(data.reportUnlocked)'],
 ['../../src/components/pdf/CareerReportPdf.jsx','pdf','socialLinksConfig?.enabled === true','Boolean(socialLinksConfig?.enabled)'],
 ['../../src/components/report/ResumeBulletAudit.jsx','audit','item.isNewAdded === true','Boolean(item.isNewAdded)']]){
 const s=fs.readFileSync(new URL(f,import.meta.url),'utf8')
 ok(s.includes('Round78')&&s.includes(needle)&&!s.includes(bad),`${label} array unlock/social/newAdded fake nahi, Round78 guard wired (teaser/PDF lane)`)
}
console.log(`ROUND78 ${n}/${n} PASS`)
