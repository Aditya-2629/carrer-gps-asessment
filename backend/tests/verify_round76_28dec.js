// Round76: dynamicSkill/judge/fallbackDiagnosis/chatIntent/wireupGuards/smartWeaver/resumeValidator/placeholders/trim/jdNormalizer array fake/crash nahi
import assert from 'node:assert'
let n=0; const ok=(c,m)=>{assert(c,m);n++;console.log('ok',n,m)}
const ds=await import('../agents/resume/market/dynamicSkillExtractor.js')
ok(ds.assignHeuristicCategory(['SQL'])==='languages_frameworks'
 && ds.assignHeuristicCategory('SQL')==='database_data',
 'dynamicSkill array skill category fake nahi, asal category salamat (JD lane)')
const ja=await import('../agents/judge/judgeAgent.js')
ok(ja.judgeBulletRewrite({rewrite:['Built SQL reports improving speed by 30%'],originalText:'Built reports',targetRole:['Data Analyst']}).totalScore
   < ja.judgeBulletRewrite({rewrite:'Built SQL reports improving speed by 30%',originalText:'Built reports',targetRole:'Data Analyst'}).totalScore,
 'judge array rewrite/role score fake/crash nahi, asal score salamat (writing lane)')
const dd=await import('../services/dynamicDiagnosis/dynamicDiagnosisDirect.js')
ok(dd.buildFallbackDiagnosis({targetRole:['Data Analyst'],answers:{visa:['H-1B']}}).bottleneck.title.includes('target role')
 && dd.buildFallbackDiagnosis({targetRole:'Data Analyst'}).bottleneck.title.includes('Data Analyst'),
 'fallbackDiagnosis array role/visa candidate copy fake nahi, asal role salamat (report lane)')
const jc=await import('../agents/resume/scoring/jevChatIntentClassifier.js')
ok(jc.classifyChatIntentHeuristically(['How much salary should I ask?'])==='GENERAL_CAREER_ADVICE'
 && jc.classifyChatIntentHeuristically('How much salary should I ask?')==='SALARY_BENCHMARK',
 'chatIntent array question intent fake nahi, asal intent salamat (chat lane)')
const wg=await import('../services/wireupGuards.js')
ok(wg.honestReportDefaults({answers:{targetRole:['Data Analyst'],visa:['H-1B']}}).targetRole===null
 && wg.honestReportDefaults({answers:{targetRole:'Data Analyst'}}).targetRole==='Data Analyst'
 && wg.sanitizePromptField(['Data Analyst'])==='' && wg.sanitizePromptField('Data Analyst')==='Data Analyst'
 && wg.assessParse({text:['x '.repeat(300)]}).stats.textChars===0,
 'wireupGuards array role/visa/prompt/text passthrough fake nahi, asal salamat (e2e lane)')
const sk=await import('../agents/resume/market/smartKeywordWeaver.js')
const rw=sk.normalizeRewriteEmphasis({text:['Built **SQL**'],rewrittenText:'Built **SQL** reports'})
ok(rw.text==='Built SQL reports' && rw.rewrittenText==='Built SQL reports',
 'smartWeaver array text bullet passthrough nahi, asal bullet salamat (writing lane)')
const rv=await import('../services/resumeValidator.js')
ok(rv.isWeakOpener(['Responsible for reports'])===false && rv.isWeakOpener('Responsible for reports')===true
 && rv.formatDateRange(['Jan 2024'],['Present'])==='' && rv.formatDateRange('Jan 2024','Present').includes('Jan 2024'),
 'resumeValidator array bullet/date fake nahi, asal bullet/date salamat (resume lane)')
const rp=await import('../services/resumePlaceholders.js')
const clean=rp.renderCleanResume({summary:'SQL analyst',roles:[{company:'Acme',bullets:[['Built SQL'],'Built Python reports']}]})
ok(JSON.stringify(clean.roles[0].bullets)==='["","Built Python reports"]',
 'placeholders roles array bullet clean-send passthrough nahi, asal bullet salamat (zero-X lane)')
const rt=await import('../services/resumeTrim.js')
const trimmed=rt.trimResumeForDensity({summary:'SQL analyst',roles:[{company:'Acme',bullets:[['Built SQL reports'],'Built Python reports for finance teams']}]})
ok(!JSON.stringify(trimmed.resume.roles).includes('Built SQL reports'),
 'trim roles array bullet density passthrough nahi, asal resume salamat (density lane)')
const jd=await import('../agents/resume/market/jdNormalizer.js')
ok(jd.normalizeSingleJd({title:['Data Analyst'],company:['Acme'],description:'Need SQL Python Excel for reporting role with dashboards and stakeholders daily work'}).title==='Untitled Position'
 && jd.normalizeSingleJd({title:'Data Analyst',company:'Acme',description:'Need SQL Python Excel for reporting role with dashboards and stakeholders daily work'}).title==='Data Analyst'
 && jd.validateJdQuality({title:['Data Analyst'],description:['Need SQL '.repeat(50)]}).valid===false,
 'jdNormalizer array title/company JD fake nahi, asal JD salamat (JD lane)')
console.log(`ROUND76 ${n}/${n} PASS`)
