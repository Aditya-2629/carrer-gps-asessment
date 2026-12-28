// Round3 critic probe (local, zero paid) — behaviour, not includes()
import { redactReportAsync } from '../utils/redactReportAsync.js'
import { classifySpecialization } from '../utils/specializationClassifier.js'
import { applyWritingQualityToBullets, ensureSummaryResultMetric, isMechanicalRewrite } from '../agents/resume/validation/writingQuality28Dec.js'
import { filterJdsByDomainRelevance, filterJdsBySeniority } from '../integrations/apify/apifyJdScraper.js'
import { bucketPurity, purityWeightFor } from '../jobs/marketJd/jdBucketPipeline.js'
import { summarizeCostEntries, normalizeUsage } from '../utils/llmUsage.js'

// 1 REDACT concurrency (Render-like: run under taskset in shell)
const mkReport = (id) => ({ score: 72, target_role: 'Supply Chain Analyst', teaser: { x: id },
  bulletRewrites: Array.from({length:120},(_,i)=>({original:`Built dashboard ${i} for procurement team, cutting reporting time by ${i%40}% using SQL and SAP MM across 12 distribution centers.`, rewrite:`Delivered dashboard ${i}, reaching 60% faster reporting for senior analysts in healthcare engagements.`, addedMetrics:['60%']})),
  linkedin: { score: 61, fixes: Array.from({length:60},(_,i)=>`Fix headline ${i} with Medicaid claims keywords and measurable proof points for recruiters.`) },
  plan: Array.from({length:60},(_,i)=>({week:i, actions:[`Action ${i} with detailed guidance `.repeat(8)]})) })
let t0=Date.now()
const same = await Promise.all(Array.from({length:12},()=>redactReportAsync(mkReport(1),{teaserModeEnabled:true,reportUnlocked:false})))
console.log('REDACT same12 ms',Date.now()-t0,'failClosed',same.filter(r=>r.teaserRedactionFailed).length,'/12')
t0=Date.now()
const diff = await Promise.all(Array.from({length:12},(_,i)=>redactReportAsync(mkReport(100+i),{teaserModeEnabled:true,reportUnlocked:false})))
console.log('REDACT diff12 ms',Date.now()-t0,'failClosed',diff.filter(r=>r.teaserRedactionFailed).length,'/12')
t0=Date.now(); const cached=await redactReportAsync(mkReport(1),{teaserModeEnabled:true,reportUnlocked:false})
console.log('REDACT cached ms',Date.now()-t0,'failClosed',!!cached.teaserRedactionFailed)

// 2 SPECIALIZATION
const cases=[
 ['darshan','SAP S/4HANA inventory procurement MRP S&OP supplier OTIF distribution centers healthcare engagements','ERP Supply Chain Consultant',''],
 ['sahil','Medicaid Medicare claims HIPAA EDI payer adjudication healthcare','Healthcare Business Analyst',''],
 ['weak-health-only','healthcare dashboard SQL reporting','Data Analyst',''],
 ['health+supply-dominant','healthcare Medicaid claims SAP inventory procurement MRP supplier S&OP OTIF warehouse','Supply Chain Analyst',''],
 ['claimed-health-weak-evidence','SQL dashboards reporting','Data Analyst','Healthcare Payer / Medicaid / Claims'],
 ['fintech-weak','banking dashboard SQL','Data Analyst',''],
]
for(const [n,c,r,s] of cases) console.log('SPEC',n,JSON.stringify(classifySpecialization({paidCorpus:c,targetRole:r,claimedSpec:s})))

// 3 DARSHAN writing remeasure (audit saved bullets)
const darshan=[
 {original:'Cut manual reporting time by 60% using Power BI and SQL dashboards for procurement.',rewritten:'Cut manual reporting time by about 60%; deliver Power BI and SQL dashboards for procurement.',addedMetrics:[]},
 {original:'Improved forecast accuracy by 15% in SAP IBP.',rewritten:'Improved forecast accuracy by 15% and reducing aging inventory across distribution centers.',addedMetrics:[]},
 {original:'Drove a 35% fill-rate boost using Azure Data Factory pipelines.',rewritten:'Drive a 35% fill-rate boost using Azure DevOps pipelines.',addedMetrics:[]},
 {original:'Developed a centralized analytics model linking SCM procurement data in Snowflake.',rewritten:'Developed a centralized analytics modeled linking SCM procurement data in Snowflake.',addedMetrics:[]},
 {original:'supplier OTIF metrics in Tableau for the procurement team.',rewritten:'supplier OTIF metrics in Tableau for the procurement team.',addedMetrics:[]},
 {original:'Assisted consultants with UAT for SAP MM rollout.',rewritten:'Assisted consultants with UAT for SAP MM rollout.',addedMetrics:[]},
 {original:'Built S&OP reporting in Snowflake for supply planners.',rewritten:'Built S&OP reporting in Snowflake for supply planners, reaching 40% churn reduction.',addedMetrics:['40% churn reduction']},
]
const res=applyWritingQualityToBullets(darshan); const out=res.bullets; console.log('DARSHAN mech',res.mechanicalCount,'/',out.length,res.mechanicalPct+'% changes',JSON.stringify(res.changes))
out.forEach((b,i)=>console.log('DARSHAN',i,JSON.stringify(b.rewritten||b.text||b), 'mech',isMechanicalRewrite(darshan[i].original,b.rewritten||'')))
const summary='ERP Supply Chain Consultant with 5+ years configuring SAP S/4HANA across manufacturing and healthcare engagements.'
console.log('SUMMARY+',ensureSummaryResultMetric(summary,darshan.map(d=>d.original),summary))

// 4 JD purity polluted set
const jds=[
 {title:'Supply Chain Analyst',company:'A',location:'TX',description:'SAP MM MRP procurement inventory S&OP OTIF supplier management'},
 {title:'Healthcare Claims Analyst',company:'B',location:'TX',description:'Medicaid claims adjudication HIPAA EDI payer'},
 {title:'Principal Supply Chain Architect',company:'C',location:'TX',description:'SAP EWM TM leadership strategy 15 years'},
 {title:'Supply Chain Intern',company:'D',location:'TX',description:'Excel inventory support'},
 {title:'Data Analyst',company:'E',location:'TX',description:'SQL dashboards healthcare claims Medicaid'},
 {title:'Supply Chain Analyst',company:'A Inc',location:'TX',description:'SAP MM MRP procurement inventory S&OP OTIF supplier management'},
]
console.log('JD domain-filter supply-chain',filterJdsByDomainRelevance(jds,'supply-chain-analyst','Supply Chain & Operations').map(j=>j.title+'@'+j.company))
console.log('JD seniority 3-5',filterJdsBySeniority(jds,'3-5').map(j=>j.title))
console.log('JD purity weights',jds.map(j=>[j.title,purityWeightFor(j,['sap','mrp','procurement','inventory','s&op','otif'])]))
console.log('JD bucketPurity',bucketPurity(jds,['sap','mrp','procurement','inventory','s&op','otif']))

// 5 COST ledger reconcile synthetic
const logs=[
 {stage:'resume_rewrite',model:'openai/gpt-oss-120b',usage:{prompt_tokens:10000,completion_tokens:4000,total_tokens:14000,cost:0.0123}},
 {stage:'jd_analysis',model:'free-model:free',usage:{prompt_tokens:5000,completion_tokens:1000,total_tokens:6000,cost:0}},
 {stage:'linkedin',model:'openai/gpt-oss-120b',usage:{prompt_tokens:3000,completion_tokens:1000,total_tokens:4000}}, // cost missing
 {stage:'resume_rewrite',model:'openai/gpt-oss-120b',costUsd:0.02,tokens:{prompt:8000,completion:2000,total:10000}},
]
console.log('COST summarize',JSON.stringify(summarizeCostEntries(logs),null,1))
console.log('COST normalize missing',JSON.stringify(normalizeUsage({usage:logs[2].usage})))
