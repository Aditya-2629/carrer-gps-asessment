// Round3 local tod-phod (28 Dec, zero paid, no push). Behaviour checks.
import { redactReportAsync } from '../utils/redactReportAsync.js'
import { classifySpecialization } from '../utils/specializationClassifier.js'
import { applyWritingQualityToBullets, ensureSummaryResultMetric, stripUngroundedDeclaredMetrics } from '../agents/resume/validation/writingQuality28Dec.js'
import { filterJdsByDomainRelevance, filterJdsBySeniority } from '../integrations/apify/apifyJdScraper.js'
import { bucketPurity } from '../jobs/marketJd/jdBucketPipeline.js'
import { summarizeCostEntries } from '../utils/llmUsage.js'
import { buildV2Dossier } from '../services/adminV2View.js'
let pass=0,fail=0; const ok=(c,l)=>{c?pass++:fail++;console.log(`${c?'PASS':'FAIL'} ${l}`)}

// REDACT: 21 same uncached join one worker; 21 diff queue at 2
const big=(id)=>({score:70,id,bulletRewrites:Array.from({length:200},(_,i)=>({original:('word '.repeat(50))+i+id,rewrite:('metric 60% dashboard '.repeat(50))+i})),plan:Array.from({length:200},(_,i)=>({actions:[('guidance step '.repeat(50))+i]}))})
let t=Date.now();let rs=await Promise.all(Array.from({length:21},()=>redactReportAsync(big(999),{teaserModeEnabled:true})))
ok(rs.every(r=>!r.teaserRedactionFailed)&&Date.now()-t<5000,`redact 21 same join, failClosed 0%, ${Date.now()-t}ms (was ~6061ms)`)
t=Date.now();rs=await Promise.all(Array.from({length:21},(_,i)=>redactReportAsync(big(i),{teaserModeEnabled:true})))
ok(rs.every(r=>!r.teaserRedactionFailed)&&Date.now()-t<12000,`redact 21 diff semaphore, failClosed 0%, ${Date.now()-t}ms (was ~14176ms)`)
const unlocked=await redactReportAsync(big(1),{teaserModeEnabled:true,reportUnlocked:true})
ok(unlocked.id===1,'redact unlocked pass-through')

// SPECIALIZATION
ok(classifySpecialization({paidCorpus:'SAP inventory procurement MRP S&OP OTIF healthcare engagements',targetRole:'ERP Supply Chain Consultant'}).specialization==='Supply Chain & Operations','spec Darshan supply-chain not healthcare')
ok(classifySpecialization({paidCorpus:'Medicaid Medicare claims HIPAA EDI payer',targetRole:'Healthcare BA'}).specialization?.includes('Healthcare'),'spec Sahil healthcare')
ok(classifySpecialization({paidCorpus:'healthcare dashboard SQL',targetRole:'Data Analyst'}).specialization===null,'spec weak single word no classify')
ok(classifySpecialization({paidCorpus:'SQL dashboards',targetRole:'Data Analyst',claimedSpec:'Healthcare Payer / Medicaid / Claims'}).claimedSpecAccepted===false,'spec claimed niche weak evidence rejected')

// DARSHAN writing remeasure
const darshan=[
 {original:'Cut manual reporting time by 60% using Power BI and SQL dashboards for procurement.',rewritten:'Cut manual reporting time by about 60%; deliver Power BI and SQL dashboards for procurement.',addedMetrics:[]},
 {original:'Improved forecast accuracy by 15% in SAP IBP.',rewritten:'Improved forecast accuracy by 15% and reducing aging inventory.',addedMetrics:[]},
 {original:'Drove a 35% fill-rate boost using Azure Data Factory pipelines.',rewritten:'Drive a 35% fill-rate boost using Azure DevOps pipelines.',addedMetrics:[]},
 {original:'Developed a centralized analytics model linking SCM procurement data in Snowflake.',rewritten:'Developed a centralized analytics modeled linking SCM procurement data in Snowflake.',addedMetrics:[]},
 {original:'Built S&OP reporting in Snowflake for supply planners.',rewritten:'Built S&OP reporting in Snowflake for supply planners, reaching 40% churn reduction.',addedMetrics:['40% churn reduction']},
 {original:'Built reporting dashboards for procurement planners.',rewritten:'Built reporting dashboards for procurement planners.',addedMetrics:['40% faster reporting']},
]
const res=applyWritingQualityToBullets(darshan);const out=res.bullets
ok(out[0].rewritten.includes('delivered Power BI'),'darshan tense repair')
ok(out[1].rewritten.includes('and reduced'),'darshan gerund repair')
ok(out[2].rewritten.includes('Azure Data Factory')&&!out[2].rewritten.includes('DevOps'),'darshan proven tool restored')
ok(out[3].rewritten.includes('analytics model linking'),'darshan noun model repair')
ok(!out[4].rewritten.includes('churn')&&out[4].addedMetrics.length===0,'darshan senseless churn metric stripped+declaration dropped')
ok(out[5].rewritten.includes('40% faster reporting'),'grounded suggested metric woven (USP up)')
console.log(`INFO darshan mechanical ${res.mechanicalCount}/${out.length} = ${res.mechanicalPct}% (referent 6 audit bullets; repairs revert near-original, live rewrite still needed)`)
const summ=ensureSummaryResultMetric('ERP Supply Chain Consultant with 5+ years configuring SAP S/4HANA.',darshan.map(d=>d.original),'ERP Supply Chain Consultant with 5+ years configuring SAP S/4HANA.')
ok(summ.changed&&/60%/.test(summ.summary),'summary original metric inserted')

// JD purity
const jds=[
 {title:'Supply Chain Analyst',company:'A',location:'TX',description:'SAP MM MRP procurement inventory S&OP OTIF supplier'},
 {title:'Senior Supply Chain Analyst',company:'B',location:'TX',description:'SAP MM MRP procurement inventory'},
 {title:'Principal Supply Chain Architect',company:'C',location:'TX',description:'SAP EWM strategy'},
 {title:'Director of Supply Chain',company:'D',location:'TX',description:'SAP procurement leadership'},
 {title:'Supply Chain Intern',company:'E',location:'TX',description:'Excel inventory'},
 {title:'Healthcare Claims Analyst',company:'F',location:'TX',description:'Medicaid claims HIPAA EDI payer'},
]
const sen=filterJdsBySeniority(jds,'3-5').map(j=>j.title)
ok(sen.includes('Senior Supply Chain Analyst')&&!sen.some(x=>/Principal|Director|Intern/.test(x)),`jd seniority 3-5 exec/intern out, senior kept: ${sen.join('|')}`)
ok(filterJdsBySeniority(jds,'0-2').every(j=>!/Senior|Principal|Director/.test(j.title)),'jd seniority 0-2 senior+ out')
const dom=filterJdsByDomainRelevance(jds,'supply-chain-analyst','Supply Chain & Operations')
ok(!dom.some(j=>j.title.includes('Healthcare')),'jd domain healthcare out of supply bucket')
console.log(`INFO jd bucketPurity polluted set = ${bucketPurity(jds,['sap','mrp','procurement','inventory','s&op','otif']).toFixed(2)} (referent 6 JDs)`)

// COST ledger flat real shape reconcile
const logs=[
 {stage:'RESUME_REWRITE',provider:'openrouter',promptTokens:10000,completionTokens:4000,totalTokens:14000,costUsd:0.0123,usageStatus:'returned'},
 {stage:'JD_ANALYSIS',provider:'openrouter',promptTokens:5000,completionTokens:1000,totalTokens:6000,costUsd:0,usageStatus:'returned'},
 {stage:'LINKEDIN',provider:'openrouter',promptTokens:3000,completionTokens:1000,totalTokens:4000,costUsd:null,usageStatus:'returned'},
 {stage:'APIFY_JD_SCRAPE',provider:'apify',costUsd:0.02,usageStatus:'returned'},
]
const cost=summarizeCostEntries(logs)
ok(Math.abs(cost.totalCostUsd-0.0323)<1e-9,`cost total exact $0.0323 (got ${cost.totalCostUsd})`)
ok(Math.abs(cost.openrouterCostUsd-0.0123)<1e-9&&Math.abs(cost.apifyCostUsd-0.02)<1e-9,'cost openrouter/apify split exact (toggle basis)')
ok(cost.unknownCostCalls===1&&cost.costComplete===false,'cost unknown counted, total labelled floor')
ok(cost.tokenUsage.totalTokens===24000,'cost tokens exact sum')

// ADMIN dossier local shape (Darshan-like, ratio ATS, bottleneck object)
const dossier=buildV2Dossier({aiReport:{score:68,primary_bottleneck:{phase:'phase_2',summary:'JD keyword coverage low'},
 keyword_alignment:{matchedInExperience:['SAP MM','MRP'],missingFromResume:['EWM','TM'],skillsOnlyUnverified:['Snowflake'],matchRatio:0.38},
 resume_agent:{categorizedSkills:{ERP:['SAP MM','SAP S/4HANA'],Data:['SQL','Snowflake']}},
 linkedin_agent:{score:150,truthIssues:[]}}})
ok(dossier.atsMatchPct===38||dossier.keyword_alignment.marketMatchPct===38,`admin dossier ATS ratio->38% (got ${dossier.atsMatchPct}/${dossier.keyword_alignment.marketMatchPct})`)
ok(typeof dossier.diagnosis.bottleneck==='string'||dossier.diagnosis.bottleneck===null,'admin dossier bottleneck string-or-null, no object child crash')
ok(dossier.keyword_alignment.skillsWallCount===4,'admin dossier skills wall count 4')
console.log(`\nROUND3 ${pass}/${pass+fail} = ${Math.round(pass/(pass+fail)*100)}% PASS (referent ${pass+fail} checks, zero paid)`)
process.exit(fail?1:0)
