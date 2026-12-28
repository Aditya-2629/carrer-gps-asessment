// Overnight Team A tod-phod 28 Dec 2026, zero paid, no generation.
import fs from 'node:fs'
let pass=0,total=0; const ok=(n,c)=>{total++; if(c)pass++; else console.log('FAIL',n)}
const read=p=>fs.readFileSync(new URL('../../'+p,import.meta.url),'utf8')
const v2=read('backend/services/adminV2View.js')
const lead=read('backend/controllers/adminLeadController.js')
ok('backend bottleneck string normalize', v2.includes('bottleneck: bottleneckPhase') && v2.includes('export function bottleneckTextOf'))
ok('backend ats alternate fields', v2.includes('ka.matchedKeywords') && v2.includes('atsMatchPctOf'))
ok('backend ship gate delivery allowed label', v2.includes("label: gate.blocked ? 'Needs review — delivery allowed'"))
ok('lead bottleneckPhase string only', lead.includes('bottleneckPhase: bottleneckTextOf('))
ok('lead projection ats pct fields', lead.includes('keywordAlignment.marketMatchPct') && lead.includes('keywordAlignment.matchedInExperience'))
ok('lead warning delivery allowed', lead.includes('Needs review — delivery allowed. Quality flag only'))
ok('no ship gate blocked warning', !lead.includes('Ship gate blocked: admin preview only'))
const dash=read('src/components/report/ReportDashboard.jsx')
ok('mobile coupon stacked above feedback', dash.includes('bottom-[calc(3.75rem+env(safe-area-inset-bottom))]'))
const renderer=read('src/components/assessment/StepRenderer.jsx')
ok('step label clamped', renderer.includes('Math.min((stepIndex ?? step.id - 1) + 1, totalSteps'))
const { buildAdminUpdatedResume } = await import('../utils/adminUpdatedResume.js')
const r=buildAdminUpdatedResume({
  canonical:{summary:'S',experiences:[{company:'BofA',bullets:[{id:'1',text:'Cut page-load times.'}]}],projects:[],
    education:[{degree:'Degree',institution:'Degree'}],
    categorizedSkills:{Frontend:['React','Enzyme'],Testing:['JWT','WCAG 2.1 AA'],Backend:['LangGraph','Node.js']}},
  original:{education:[{degree:'M.S., Computer Science',institution:'University of Central Missouri'}],certifications:[]},
  rewrites:[{bulletId:'1',original:'Cut page-load times.',proposedRewrite:'Cut page-load times',addedMetrics:['35K+ users']}],
})
ok('preview rewrite applied', r.sendReadyVerdict.rewritesApplied===1 && r.sendReadyVerdict.rewritesPct===100)
ok('metric woven in sentence', r.experience[0].bullets[0].text.includes(', reaching 35K+ users.'))
ok('education real not placeholder', r.education.length===1 && /Central Missouri/.test(r.education[0].institution))
ok('certifications hidden when none', r.certifications.length===0)
ok('skills Enzyme testing', r.skills['Testing & Quality']?.includes('Enzyme'))
ok('skills JWT security', r.skills['Security & Accessibility']?.includes('JWT'))
ok('skills LangGraph AI', r.skills['AI / LLM']?.includes('LangGraph'))
ok('send-ready verdict present', typeof r.sendReadyVerdict.sendReady==='boolean' && Boolean(r.sendReadyVerdict.label))
console.log(`${pass}/${total} = ${Math.round(pass/total*100)}% pass (referent ${total} checks)`)
if(pass!==total)process.exit(1)
