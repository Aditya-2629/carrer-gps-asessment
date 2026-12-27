// Wire-up land verify (Team1, 24 Dec 2026) — node backend/tests/verify_wireup_land.js
// Team1 wire-up land probes — har unit tod-phod. Repo modules import.
import fs from 'fs'
const REPO = new URL('../..', import.meta.url).pathname.replace(/\/$/,'')
let pass = 0, fail = 0; const rows = []
const check = (unit, name, ok, detail = '') => { rows.push({unit,name,ok:!!ok,detail:String(detail).slice(0,200)}); console.log(`${ok?'PASS':'FAIL'} [${unit}] ${name} ${detail}`); ok?pass++:fail++ }
const tryImport = async (p) => { try { return await import(`${REPO}/${p}`) } catch (e) { return { __err: e.message } } }

const guards = await tryImport('backend/services/wireupGuards.js')
const pipeline = await tryImport('backend/services/wiredResumePipeline.js')
const validator = await tryImport('backend/services/resumeValidator.js')
const linkedin = await tryImport('backend/utils/linkedinUrlUtils.js')
const timeline = await tryImport('backend/agents/resume/signals/timelineAnalyzer.js')

// U1 production caller full opts
check('U1','wired pipeline module exists + runWiredPipeline', typeof pipeline.runWiredPipeline === 'function', pipeline.__err||'')
const frSrc = fs.readFileSync(`${REPO}/backend/agents/resume/synthesis/fullResumeRewrite.js`,'utf8')
check('U1','fullResumeRewrite planner sites full opts (bare 0)', (frSrc.match(/planSuggestedMetrics\(/g)||[]).length>=3 && !/planSuggestedMetrics\((bullets|plannerInput)\)/.test(frSrc) && /buildPlannerOpts/.test(frSrc))
const swSrc = fs.readFileSync(`${REPO}/backend/agents/resume/market/smartKeywordWeaver.js`,'utf8')
check('U1','smartKeywordWeaver planner opts', /planSuggestedMetrics\(plannerInput, \{/.test(swSrc))

// U2 summary/headline/skills/page-balance/content-audit callers (pipeline result fields)
let wired = null
if (typeof pipeline.runWiredPipeline === 'function') {
  const resume = { candidate:{name:'Test Person',targetRole:'Data Analyst'}, headline:'Data Analyst | SQL', summary:'Data analyst building dashboards.',
    experiences:[{company:'Acme',role:'Data Analyst',dates:'Jan 2022 - Present',isCurrent:true,bullets:['Built SQL dashboards for KPI reporting','Automated weekly reporting with Python scripts','Ran validation checks on source data','Wrote SQL queries for stakeholder reports']}],
    projects:[{title:'Claims Project',bullets:['Analyzed healthcare claims data in Python']}],
    skills:[{name:'SQL',category:'Data'},{name:'Python',category:'Data'},{name:'Power BI',category:'Data'}], education:[] }
  resume.experience = resume.experiences
  try { wired = pipeline.runWiredPipeline(JSON.parse(JSON.stringify(resume)), { jdLabels:['SQL','Python','Power BI'] }) } catch(e){ check('U2','pipeline runs',false,e.message) }
}
check('U2','summary chain 9 callers + skills/headline/section/contentAudit', !!wired?.ok && wired.summarySteps?.length===9 && !!wired.contentAudit && !!wired.sectionOrder && wired.skillsWall.after>=wired.skillsWall.before, wired?`steps=${wired.summarySteps?.length} wall=${wired.skillsWall?.before}->${wired.skillsWall?.after}`:'no wired')
check('U2','page-balance chooser exported', typeof pipeline.choosePageBalanceProfile === 'function')

// U3 polish flag
check('U3','polish default OFF + fail-open flag', wired?.polishFlag?.on===false && wired?.polishFlag?.source==='default_OFF' && wired?.polishFlag?.failOpen===true, JSON.stringify(wired?.polishFlag||{}))

// U4 profile derived
check('U4','deriveProfile from candidate data', typeof guards.deriveProfile==='function' && wired?.profile?.roleFamily==='data_analyst' && wired?.profile?.yearsExperience>0, JSON.stringify(wired?.profile||{}).slice(0,160))

// U5 prep admin outbox
check('U5','prep admin outbox, candidate download nahi (gate pass=pending, gate fail=blocked)', ['pending_admin_send','blocked_gate_fail'].includes(wired?.adminDelivery?.status) && wired?.adminDelivery?.candidateDownloadAllowed===false && wired?.adminDelivery?.prepDocMarkdown?.length>100 && !!wired?.adminDelivery?.gate)

// U6 parse-fail
const acSrc = fs.readFileSync(`${REPO}/backend/controllers/assessmentController.js`,'utf8')
check('U6','assessParse 422+reupload', typeof guards.assessParse==='function' && guards.assessParse({text:' ',resume:{experiences:[],skills:[]}}).httpStatus===422)
check('U6','controller empty resume 422 wired', /RESUME_PARSE_FAILED/.test(acSrc) && /reupload_resume/.test(acSrc))

// U7 sanitize/injection
if (typeof guards.sanitizeResume==='function') {
  const evil = { candidate:{name:'Eve <script>alert(1)</script>',contact:{linkedin:'javascript:alert(1)',github:'data:text/html;base64,x',portfolio:'//evil.example/x',website:'https://example.com/me'}},
    summary:'Analyst <svg onload=alert(2)></svg><iframe src=javascript:alert(3)></iframe> &lt;script&gt;alert(4)&lt;/script&gt; <img src=x onerror=alert(5)> [x](javascript:alert(6))',
    experiences:[{company:'Acme',dates:'Jan 2022 - Present',bullets:['Built SQL dashboards <script>steal()</script>']}], skills:[{name:'SQL'}] }
  const s = JSON.stringify(guards.sanitizeResume(evil).resume)
  check('U7','script/onerror/svg/iframe/javascript/data strip, https bacha', !/<script|<svg|<iframe|onerror|onload|javascript:|data:text/i.test(s) && s.includes('https://example.com/me'), s.slice(0,160))
} else check('U7','sanitizeResume exists',false,guards.__err||'')
if (typeof validator.sanitizeAndValidateResume==='function') {
  const out = validator.sanitizeAndValidateResume({ candidate_name:'Eve <script>alert(1)</script>', summary:'<svg onload=x></svg> analyst', contact:{linkedin:'javascript:alert(1)',github:'data:text/html,x'}, links:[{label:'x',url:'javascript:alert(2)'}], experiences:[{company:'A',bullets:['hi <iframe src=x></iframe>']}], skills:['SQL'] }, [], [])
  const s = JSON.stringify(out.sanitizedResume||out)
  check('U7','sanitizeAndValidateResume final output saaf', !/<script|<svg|<iframe|javascript:|data:text/i.test(s), s.slice(0,160))
  check('U7','isGenericOrInventedLink dangerous scheme reject', validator.isGenericOrInventedLink('javascript:alert(1)')===true && validator.isGenericOrInventedLink('data:text/html,x')===true)
}

// U8 invented defaults
if (typeof validator.normalizeCanonical==='function') {
  const empty = validator.normalizeCanonical({})
  const fresher = validator.normalizeCanonical({ years_of_experience: 0, experiences:[], skills:[] })
  check('U8','empty YOE null (3 nahi), fresher 0 bacha', (empty.years_of_experience===null||empty.years_of_experience===undefined) && fresher.years_of_experience===0, `empty=${empty.years_of_experience} fresher=${fresher.years_of_experience}`)
}
const rgSrc = fs.readFileSync(`${REPO}/backend/services/reportGeneration.js`,'utf8')
check('U8','reportGeneration visa Citizen/ATS70 default nahi', !/Citizen \/ Unrestricted'/.test(rgSrc.split('\n').filter(l=>/visa\s*=/.test(l)).join('')) && !/atsScore \|\| 70/.test(rgSrc))
check('U8','honestReportDefaults empty null/badge false/visa Not provided', typeof guards.honestReportDefaults==='function' && (()=>{const d=guards.honestReportDefaults({});return d.yearsOfExperience===null&&d.atsScore===null&&d.recruiterVerifiedBadge===false&&d.visaDisplay==='Not provided'})())

// U9 huge cap
if (typeof guards.capForPlanner==='function') {
  const bullets = Array.from({length:300},(_,i)=>({bulletId:`b${i}`,isCurrentRole:i<10,rewritten:`Built SQL dashboards round ${i}`,addedMetrics:[]}))
  const cap = guards.capForPlanner(bullets,{jdLabels:['SQL']})
  check('U9','300 bullets planner cap 80, cappedOut 220', cap.plannerBullets.length===80 && cap.cappedOut===220, `in=${cap.plannerBullets.length}`)
} else check('U9','capForPlanner exists',false)

// U10 idempotency/rate/stale
if (typeof guards.JobGuard==='function') {
  const g = new guards.JobGuard({maxPerHour:2}); const a=g.submit('u1',{r:'x'}); const dup=g.submit('u1',{r:'x'})
  g.fail(a.jobId,'down'); const stale=g.poll(a.jobId,'u1')
  const g2=new guards.JobGuard({maxPerHour:2}); let last; for(let i=0;i<3;i++){const j=g2.submit('u9',{n:i}); if(j.jobId)g2.complete(j.jobId,{}); last=j}
  check('U10','duplicate wahi jobId + stale done nahi + 429', a.jobId===dup.jobId && stale.status==='failed' && stale.report===null && last.httpStatus===429)
} else check('U10','JobGuard exists',false)
const rjSrc = fs.readFileSync(`${REPO}/backend/routes/reportJobRoutes.js`,'utf8')
check('U10','reportJobRoutes guard + stale fallback hata', /__reportJobGuard/.test(rjSrc) && !/treat job as done immediately/.test(rjSrc) && !/recover immediately/.test(rjSrc))

// U11 dates
if (typeof guards.validateDateRange==='function') {
  const f=guards.validateDateRange('Jan 2030 - Jan 2035'), r=guards.validateDateRange('Jan 2024 - Jan 2022'),
        b=guards.validateDateRange('Smarch 2023 - Jan 2024'), m13=guards.validateDateRange('13/2023 - Jan 2024'),
        old=guards.validateDateRange('Jan 1900 - Present'), fut=guards.validateDateRange('Jan 2030 - Present')
  check('U11','future/reversed/invalid/1900/future-present flag, months jhooth nahi', f.months===0&&f.flags.includes('future_start_date')&&r.months===0&&!b.ok&&!m13.ok&&old.flags.length>0&&fut.months===0, JSON.stringify({f:f.flags,old:old.flags,oldMonths:old.months}))
} else check('U11','validateDateRange exists',false)
check('U11','timelineAnalyzer future guard wired', /future/i.test(fs.readFileSync(`${REPO}/backend/agents/resume/signals/timelineAnalyzer.js`,'utf8')) && /validateDateRange|wireupGuards/.test(fs.readFileSync(`${REPO}/backend/agents/resume/signals/timelineAnalyzer.js`,'utf8')))

// U12 LinkedIn slug guard
if (typeof linkedin.normalizeLinkedInUrl==='function') {
  const n=linkedin.normalizeLinkedInUrl
  check('U12','evil host/lookalike/sentence/bare-in reject, sahi accept',
    n('https://evil.example/linkedin.com/in/jane-doe')==='' && n('https://linkedin.com.evil.example/in/jane-doe')==='' &&
    n('my manager is at linkedin.com/in/boss-person')==='' && n('in/finance')==='' &&
    n('javascript:alert(1)//linkedin.com/in/jane')==='' &&
    n('https://www.linkedin.com/in/jane-doe')==='https://www.linkedin.com/in/jane-doe' &&
    n('linkedin.com/in/jane-doe')==='https://www.linkedin.com/in/jane-doe',
    JSON.stringify([n('https://evil.example/linkedin.com/in/jane-doe'),n('in/finance'),n('linkedin.com/in/jane-doe')]))
}

// U13 unconfirmed JD skill wall guard
check('U13','pipeline jdDemanded sirf confirmed, wall kata nahi', !!wired?.ok && Array.isArray(wired.confirmedSkills) && wired.skillsWall.after>=wired.skillsWall.before, JSON.stringify(wired?.confirmedSkills||null))

console.log(`\nPROBES pass=${pass} fail=${fail} total=${pass+fail} probes`)

if (fail) process.exitCode = 1
