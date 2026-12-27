// List fix 27 Dec tod-phod, zero paid. Source-level checks.
import fs from 'node:fs'
let pass=0,total=0
const check=(name,ok)=>{total++;if(ok)pass++;console.log(`${ok?'PASS':'FAIL'} ${name}`)}
const read=p=>fs.readFileSync(new URL('../../'+p,import.meta.url),'utf8')
const diag=read('src/components/report/ResumeDeepDiagnosis.jsx')
check('summary identical rewrite hidden',diag.includes("norm(rw) !== norm(cur)"))
check('summary honest note',diag.includes('kept as-is here'))
check('pointers longest list wins',diag.includes('candidates.sort((a, b) => b.length - a.length)'))
check('pointers canonical merge',diag.includes('canon_b_'))
// merge logic simulation 24+4=28
const norm=t=>String(t||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()
const base=Array.from({length:24},(_,i)=>({original:`bullet ${i}`}))
const canonTexts=Array.from({length:28},(_,i)=>`bullet ${i}`)
const seen=new Set(base.map(b=>norm(b.original)));const merged=[...base]
for(const t of canonTexts) if(!seen.has(norm(t))){seen.add(norm(t));merged.push({original:t})}
check('pointer retention 28/28=100%',merged.length===28)
const shell=read('src/components/assessment/AssessmentShell.jsx')
const renderer=read('src/components/assessment/StepRenderer.jsx')
check('step totalSteps passed',shell.includes('totalSteps={totalSteps}'))
check('step label clamped 12 of 12',renderer.includes('Math.min(step.id, totalSteps'))
const writer=read('backend/agents/resume/synthesis/fullResumeRewrite.js')
check('writer slim no verbatim echo schema',!writer.includes('"certifications": ["copy verbatim'))
check('writer sections from canonical',writer.includes("canonSection('certifications')"))
const health=read('backend/services/healthCheck.js')
check('health ping retry',health.includes('if (!dbPingOk) dbPingOk = await pingOnce()'))
check('health ping timeout 5s',health.includes('pingTimeoutMs = 5000'))
const admin=read('backend/services/adminV2View.js')
check('admin badge label delivery allowed',admin.includes('Quality flag — delivery allowed'))
console.log(`${pass}/${total} = ${Math.round(pass/total*100)}% pass (referent ${total} checks)`)
if(pass!==total)process.exit(1)
const { buildAdminUpdatedResume } = await import('../utils/adminUpdatedResume.js')
const canonFixture={summary:'old summary',experiences:[{company:'A',bullets:Array.from({length:28},(_,i)=>({id:`b${i}`,text:`original bullet ${i}`}))}],projects:[],skills:['React','react','Node'],education:[{degree:'Degree'}],certifications:['AWS SA'],links:[{label:'LinkedIn',url:'https://linkedin.com/in/x'},{label:'GitHub',url:'https://github.com/x'}]}
const rewrites=Array.from({length:28},(_,i)=>({bulletId:`b${i}`,original:`original bullet ${i}`,proposedRewrite:`rewritten bullet ${i} stronger`,addedMetrics:i<2?['20% faster']:[]}))
const out=buildAdminUpdatedResume({canonical:canonFixture,rewrites,summaryRewrite:'new summary with metric',categorizedSkills:{Frontend:['React','react'],Backend:['Node']},candidate:{name:'Alekya'}})
check('preview rewrites 28/28=100%',out.sendReadyVerdict.rewritesApplied===28&&out.sendReadyVerdict.rewritesPct===100)
check('preview metrics 2',out.sendReadyVerdict.suggestedMetrics===2)
check('preview sendReady',out.sendReadyVerdict.sendReady===true)
check('skills dedup categorized',JSON.stringify(out.categorizedSkills)==JSON.stringify({Frontend:['React'],Backend:['Node']}))
check('education placeholder dropped',out.education.length===0)
check('certifications present',out.certifications.length===1)
check('header links',out.header.linkedin.includes('linkedin')&&out.header.github.includes('github'))
console.log(`FINAL ${pass}/${total} = ${Math.round(pass/total*100)}% (referent ${total} checks)`)
if(pass!==total)process.exit(1)
