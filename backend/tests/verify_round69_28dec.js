// Round69: bucket/impact/patterns/criticTense/writerRetry/factExtractor/codeEnforcement/rewriteGuards/linkedinCritic/scorecard array fake/crash nahi
import assert from 'node:assert'
let n=0; const ok=(c,m)=>{assert(c,m);n++;console.log('ok',n,m)}
const mb=await import('../agents/resume/market/marketBucketResolver.js')
ok(mb.parseResumeMonth(['Jan 2022'])===null&&mb.parseResumeMonth('Jan 2022')===24264
 &&mb.hasWordToken(['data analyst'],'data')===false&&mb.hasWordToken('data analyst','data')===true
 &&mb.slugifySpecialization(['Healthcare Data'])===''&&mb.slugifySpecialization('Healthcare Data')==='healthcare-data'
 &&mb.normalizeRoleTaxonomy(['Data Analyst']).roleKey==='general-professional'
 &&mb.normalizeRoleTaxonomy('Data Analyst').roleKey==='data-analyst'
 &&mb.parseBucketKey(['data-analyst::3-5']).roleKey===''&&mb.parseBucketKey('data-analyst::3-5').roleKey==='data-analyst'
 &&mb.formatSpecializationLabel(['healthcare'])==='general'&&mb.formatSpecializationLabel('healthcare')==='Healthcare'
 &&mb.detectCandidateDomainSlug({experience:[{company:['Medicaid'],role:['Analyst'],bullets:[['hipaa claims']]}]},['healthcare'],['medicare'])==='general',
 'marketBucket array date/role/slug/bucket/domain fake+crash nahi, asal bucket salamat (USP JD lane)')
const ic=await import('../agents/resume/impact/impactContract.js')
ok(ic.generateFallbackMetricOpportunities(['Built SQL dashboards'])[0].label==='Efficiency / Time Saved'
 &&ic.generateFallbackMetricOpportunities('Built SQL dashboards')[0].label==='Query Execution Speed'
 &&ic.normalizeMetricOpportunities([{label:['30%'],question:['How much?']}]).length===0
 &&ic.normalizeMetricOpportunities([{label:'Query speed',question:'How much faster?'}])[0].label==='Query speed',
 'impactContract array bullet/label metric-opportunity fake nahi, asal prep salamat (USP)')
const pat=await import('../agents/resume/signals/patterns.js')
ok(pat.getVerbStem(['building'])===''&&pat.getVerbStem('building')==='build'
 &&pat.normalizeGerundVerb(['building'])===''&&pat.normalizeGerundVerb('building')==='Build',
 'patterns array verb crash nahi, asal stem/gerund salamat')
const ct=await import('../agents/resume/validation/criticTenseFallback.js')
ok(ct.neighboursOf(['Builded SQL dashboards'],'Builded').after.length===0
 &&ct.neighboursOf('Builded SQL dashboards','Builded').after.join()==='SQL,dashboards'
 &&ct.bulletGrammarIssues(['has orchestrates SQL']).length===0
 &&ct.collectCriticTenseTasks({roles:[{company:'Acme',dates:'2020-2022',bullets:[['has orchestrates SQL']]}]}).length===0,
 'criticTense array bullet neighbours/grammar/task fake nahi, asal neighbours salamat')
const wr=await import('../agents/resume/validation/writerRetry.js')
ok(wr.estimateRetryCostPaise(['x'.repeat(4000)]).inputTokens===0
 &&wr.estimateRetryCostPaise('x'.repeat(4000)).inputTokens===1000,
 'writerRetry array instruction cost fake nahi, asal cost salamat')
const fe=await import('../agents/resume/facts/resumeFactExtractor.js')
ok(fe.extractResumeFacts({experience:[{title:['Data Analyst'],company:['Acme'],bullets:[{text:['Built SQL by 30%']}]}]}).summary.totalFacts===0
 &&fe.extractResumeFacts({experience:[{company:'Acme',role:'Data Analyst',bullets:[{text:'Built SQL dashboards improving reporting by 30%'}]}]}).facts.some(f=>f.type==='company'&&f.value==='Acme'),
 'factExtractor array company/bullet asal fact fake nahi, asal fact salamat')
const ce=await import('../agents/resume/validation/codeEnforcement.js')
ok(ce.stripMarkdown(['**SQL**'])===''&&ce.stripMarkdown('**SQL**')==='SQL'
 &&ce.hasMetricNumber(['Improved by 30%'])===false&&ce.hasMetricNumber('Improved by 30%')===true
 &&ce.summaryNeedsRebuild(['Data Analyst'])==='empty'&&ce.summaryNeedsRebuild('Data Analyst')==='too-short-2w'
 &&ce.judgeInventedEvents([{metric:['turnaround cut by 3 days']}]).length===0
 &&ce.judgeInventedEvents([{metric:'turnaround cut by 3 days'}]).length===1,
 'codeEnforcement array markdown/metric/summary/event fake nahi, asal density salamat')
const rg=await import('../agents/resume/validation/rewriteGuards.js')
ok(rg.detectVerbTense(['built']).tense==='unknown'&&rg.detectVerbTense('built').tense==='past'
 &&rg.stripBulletMarker(['- Built SQL'])===''&&rg.stripBulletMarker('- Built SQL')==='Built SQL'
 &&rg.extractNumbers(['Improved 30%']).length===0&&rg.extractNumbers('Improved 30%')[0]==='30%'
 &&rg.wordBoundaryIncludes(['Built SQL'],'SQL')===false&&rg.wordBoundaryIncludes('Built SQL','SQL')===true
 &&rg.contentTokens(['Built SQL dashboards']).size===0&&rg.contentTokens('Built SQL dashboards').size===3,
 'rewriteGuards array tense/marker/number/token fake nahi, asal guard salamat')
const lc=await import('../agents/linkedin/linkedinCritic27Dec.js')
ok(lc.checkLinkedInCopy({headlines:[],aboutText:['Passionate data analyst']}).aboutCheck.chars===0
 &&lc.checkLinkedInCopy({headlines:[],aboutText:'Passionate data analyst'}).aboutCheck.chars===23
 &&lc.checkLinkedInCopy({headlines:[['Data Analyst | Open to Work']],aboutText:''}).flags.some(f=>f.type==='headline_no_open_to_work'),
 'linkedinCritic array about/headline asal copy fake nahi, asal chars salamat')
const sc=await import('../agents/resume/scoring/resumeScorecard.js')
ok(sc.toPastTense(['build'])===''&&sc.toPastTense('build')==='Built'
 &&sc.cleanRewriteText(['Built SQL'])===''&&sc.cleanRewriteText('Built SQL').includes('Built SQL')
 &&sc.balanceParentheses(['Built (SQL'])===''&&sc.balanceParentheses('Built (SQL dashboards')==='Built (SQL dashboards)',
 'scorecard array verb/text crash+passthrough nahi, asal rewrite salamat')
console.log(`ROUND69 ${n}/${n} PASS`)
