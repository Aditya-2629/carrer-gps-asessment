// Tod-phod: saved Alekya/Darshan fault shapes, zero paid.
import { applyWritingQualityToBullets, ensureSummaryResultMetric, stripCertificationBold, isMechanicalRewrite } from '../agents/resume/validation/writingQuality28Dec.js'
import { formatSkillTitleCase, normalizeCategorizedSkills } from '../services/skillCasing.js'
import { inferSkillCategory } from '../agents/resume/synthesis/skillManifest.js'
import { readFileSync } from 'node:fs'
import { WRITING_RULE_28DEC } from '../agents/resume/validation/writingQuality28Dec.js'
let pass=0,total=0; const ck=(n,c)=>{total++; if(c){pass++;console.log('PASS',n)}else console.log('FAIL',n)}
const B=(id,original,rewritten,extra={})=>({bulletId:id,original,rewritten,section:'experience',...extra})
const {bullets,mechanicalPct}=applyWritingQualityToBullets([
 B('a1','Cut page-load times by lazy loading','Cuts page-load times and boosting performance by 25%'),
 B('a2','Built RAG chatbot over documents','Developed RAG chatbot, identified the step where most users dropped off, concentrated among returning users',{section:'projects',addedMetrics:['1,000+ document chunks','70 validation checks']}),
 B('a3','Built dashboard','Developed dashboard surfacing usage',{section:'projects',addedMetrics:['20 dashboard views']}),
 B('d1','Cut manual reporting time by 60% with Power BI','Cut manual reporting time by about 60%; deliver Power BI and SQL dashboards'),
 B('d2','Drove fill-rate boost 35% using Azure Data Factory','Drive a 35% fill-rate boost using Azure DevOps pipelines'),
 B('d3','Improved forecast accuracy by 15%','Improved forecast accuracy by 15% and reducing aging inventory'),
 B('d4','Developed centralized analytics model linking SCM data','Developed a centralized analytics modeled linking SCM procurement data'),
 B('d5','Assisted consultants with UAT','Assisted consultants with UAT and forecasts accuracy reviews'),
 B('d6','Built supplier OTIF metrics in Tableau for the procurement team','supplier OTIF metrics in Tableau for the procurement team.'),
 B('d7','Translated requirements into system designs','Translating business requirements into system designs and REST APIs for integration'),
 B('a4','Containerized services and created pipelines','Containerize services and created pipelines'),
 B('a5','Improved testing and error tracking','Improved Jest testing, error tracking and logged.'),
])
const t=id=>bullets.find(b=>b.bulletId===id).rewritten
ck('pointer retention 100% (12/12)',bullets.length===12)
ck('Cuts/boosting tense',/^Cut .* and boosted/.test(t('a1'))&&t('a1').includes('25%'))
ck('fabricated clauses stripped',!t('a2').includes('dropped off')&&!t('a2').includes('returning users'))
ck('declared metrics woven 2/2 a2',t('a2').includes('1,000+ document chunks')&&t('a2').includes('70 validation checks'))
ck('declared metric woven a3',t('a3').includes('20 dashboard views'))
ck('semicolon deliver->delivered',t('d1').includes('; delivered')&&t('d1').includes('60%'))
ck('ADF restored, DevOps gone',t('d2').includes('Azure Data Factory')&&!t('d2').includes('DevOps')&&t('d2').startsWith('Drove'))
ck('reducing->reduced',t('d3').includes('and reduced'))
ck('analytics modeled fixed',t('d4').includes('analytics model '))
ck('weak opener + forecasts accuracy',t('d5').startsWith('Supported')&&t('d5').includes('forecast accuracy'))
ck('fragment -> original pointer kept',t('d6').startsWith('Built supplier OTIF'))
ck('REST APIs senseless weave stripped',!t('d7').includes('REST APIs'))
ck('Containerize->Containerized',t('a4').startsWith('Containerized'))
ck('dangling logged fixed',t('a5').includes('and logging'))
ck('original numbers preserved 100%',['25%','60%','35%','15%'].every(n=>bullets.some(b=>b.rewritten.includes(n))))
ck('mechanical detector',isMechanicalRewrite('Built React dashboard for users','Built React dashboard for users.')===true)
const sum=ensureSummaryResultMetric('ERP Supply Chain Consultant with 5+ years configuring SAP S/4HANA across manufacturing engagements. Combines ERP depth with SQL and Power BI reporting.',
 [{text:'Cut manual reporting time by about 60% with Power BI dashboards'},{text:'Saved $150K in freight costs'}],'ERP consultant summary')
ck('summary metric inserted original',sum.changed&&/60%|\$150K/.test(sum.summary))
const same=ensureSummaryResultMetric('Data analyst with SQL skills.','Cut reporting time by 40% with SQL'.split('|').map(text=>({text})),'Data analyst with SQL skills.')
ck('identical summary broken with metric',same.changed&&same.summary.includes('40%'))
ck('cert bold stripped 0%',stripCertificationBold(['**AWS Certified**'])[0]==='AWS Certified')
ck('SAP casing',formatSkillTitleCase('Sap S/4Hana')==='SAP S/4HANA'&&formatSkillTitleCase('Sap Mm')==='SAP MM'&&formatSkillTitleCase('Sap Ecc')==='SAP ECC')
ck('Oracle SCM category supply chain',inferSkillCategory('Oracle SCM Cloud')==='Supply Chain & Operations')
ck('Power BI category BI',inferSkillCategory('Power BI')==='BI & Reporting')
ck('Procurement category supply chain',inferSkillCategory('Procurement')==='Supply Chain & Operations')
const wall=normalizeCategorizedSkills({'Programming & Databases':['Sap Mm','SQL']})
ck('wall casing normalized',JSON.stringify(wall).includes('SAP MM'))
const writerSrc=readFileSync(new URL('../agents/resume/synthesis/fullResumeRewrite.js',import.meta.url),'utf8')
ck('prompt rule 21 wired anti-mechanical/fabricated',writerSrc.includes('WRITING_RULE_28DEC')&&WRITING_RULE_28DEC.includes('NO mechanical rewrite')&&WRITING_RULE_28DEC.includes('fabricated clause'))
ck('writing lane wired in applyFinalGuards',writerSrc.includes('applyWritingQualityToBullets(refinedBullets)'))
ck('summary metric + cert bold wired',writerSrc.includes('ensureSummaryResultMetric')&&writerSrc.includes('stripCertificationBold(canonSection'))
console.log(`\n${pass}/${total} = ${Math.round(100*pass/total)}% PASS (referent ${total} checks), mechanicalPct=${mechanicalPct}%`)
process.exit(pass===total?0:1)
