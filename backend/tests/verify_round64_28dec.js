// Round64: cluster/anchor/linkedin/domain/bolding/prep/JD array fake nahi
import assert from 'node:assert'
let n=0; const ok=(c,m)=>{assert(c,m);n++;console.log('ok',n,m)}
const cc=await import('../agents/resume/market/competencyClusters.js')
const clBad=cc.evaluateCandidateClusters(['data-analyst'],[['SQL']],[{skill:['SQL'],percentage:['80'],count:['40']}])
const clGood=cc.evaluateCandidateClusters('data-analyst',['Tableau'],[{skill:'Tableau',percentage:80,count:40}])
ok(Array.isArray(clBad)&&clBad.every(c=>!c.matchedSkills.length)&&clGood.some(c=>c.matchedSkills.includes('Tableau')&&c.demandPercentage===80),
 'cluster array role/skill/demand crash/fake nahi, asal Tableau 80 salamat')
const as=await import('../agents/resume/bulletEngine/anchorScore.js')
ok(as.anchorScore(['SQL'],['Built SQL dashboards']).score===0&&as.anchorScore('SQL','Built SQL dashboards').score===3,
 'anchor array skill/bullet score fake nahi, asal 3 salamat')
const ls=await import('../agents/linkedin/linkedinSections.js')
ok(ls.outcomeMetricCount(['Improved accuracy by 20%'])===0&&ls.outcomeMetricCount('Improved accuracy by 20%')===1&&ls.skillKey(['SQL'])===''&&ls.skillKey('SQL')==='sql',
 'linkedin array metric/skill fake nahi, asal salamat')
const ca=await import('../agents/linkedin/linkedinCrossAnalyzer.js')
ok(ca.matchCompany(['Google'],['Google'])===null&&ca.matchCompany('Google','Google')?.exact===true&&ca.cleanCompanyEntityName(['Google LLC'])===''&&ca.cleanCompanyEntityName('Google LLC')==='google',
 'cross array company exact-match fake nahi, asal salamat')
const dc=await import('../agents/resume/market/domainClassifier.js')
const dBad=dc.classifyDomain({summary:['healthcare patient clinical hospital'],skills:[['healthcare']],candidate:{targetRole:['Healthcare Analyst']}})
const dGood=dc.classifyDomain({summary:'healthcare patient clinical hospital',skills:['healthcare'],candidate:{targetRole:'Healthcare Analyst'}})
ok(dBad.domain!==dGood.domain||dBad.confidence<dGood.confidence,
 `domain array summary/skill fake nahi (bad ${dBad.domain}/${dBad.confidence} vs asal ${dGood.domain}/${dGood.confidence})`)
const cal=await import('../agents/resume/bulletEngine/claimCalibration.js')
ok(cal.boldingCapStats(['Built **SQL** dashboards']).spans===0&&cal.boldingCapStats('Built **SQL** dashboards').spans===1
 &&cal.calibrateBolding(['Built **SQL** dashboards']).text===''&&cal.removeSkillMention(['Built SQL dashboards'],['SQL'])===''
 &&cal.removeSkillMention('Built SQL dashboards','SQL').includes('dashboards'),
 'bolding/skill-removal array fake nahi, asal salamat (cert bold lane writing suite)')
const idg=await import('../agents/resume/market/interviewDefenseGenerator.js')
ok(!idg.getInterviewerQuestion(['SQL'],['Acme']).includes('SQL')&&idg.getInterviewerQuestion('SQL','Acme').includes('SQL')
 &&!idg.getTalkingScript(['SQL'],'Analyst',['Acme']).includes('SQL'),
 'prep-defense array skill/company fake nahi, asal SQL salamat')
const jd=await import('../agents/resume/market/jdNormalizer.js')
ok(jd.extractSenioritySignalsFromJd(['system design architecture']).length===0
 &&jd.extractSenioritySignalsFromJd('system design architecture').length>=1
 &&jd.computeJdFingerprint({title:['Analyst'],company:['Acme'],description:['SQL'],sourceUrl:['x']})!==jd.computeJdFingerprint({title:'Analyst',company:'Acme',description:'SQL',sourceUrl:'x'}),
 'JD array seniority/fingerprint crash/fake nahi, asal salamat')
console.log(`ROUND64 ${n}/${n} PASS`)
