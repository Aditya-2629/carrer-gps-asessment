import { buildAdminUpdatedResume, cleanRewriteText, weaveMetrics } from '../utils/adminUpdatedResume.js'
let pass=0,total=0; const ok=(n,c)=>{total++; if(c)pass++; else console.log('FAIL',n)}
const canonical={summary:'S',experiences:[{company:'BofA',bullets:[{id:'1',text:'Cut page-load times.'},{id:'2',text:'Built chatbot.'}]}],projects:[],
 education:[{degree:'Degree',institution:'Degree'}],
 categorizedSkills:{Frontend:['React','Enzyme'],Testing:['JWT','OAuth 2.0','RBAC','WCAG 2.1 AA'],Backend:['LangGraph','LangChain','Node.js']}}
const original={education:[{degree:'M.S., Computer Science',institution:'University of Central Missouri',dates:'Jan 2022 – May 2023',location:'Warrensburg, MO'},{degree:"Bachelor's, Electrical Engineering",institution:'Vasireddy Venkatadri Institute of Technology'}],certifications:[]}
const rewrites=[{bulletId:'1',original:'Cut page-load times.',proposedRewrite:'Cuts page-load times and boost responsiveness',addedMetrics:['35K+ users']},
{bulletId:'2',original:'Built chatbot.',proposedRewrite:'Developed and test chatbot, identified the step where most users dropped off, concentrated among returning users',addedMetrics:['1,000+ document chunks']}]
const r=buildAdminUpdatedResume({canonical,original,rewrites})
const b=r.experience[0].bullets
ok('education real 2',r.education.length===2&&/Central Missouri/.test(r.education[0].institution))
ok('no placeholder',!JSON.stringify(r.education).includes('"Degree"'))
ok('certifications hidden empty',r.certifications.length===0)
ok('metric woven 1',b[0].text.includes(', reaching 35K+ users.'))
ok('metric woven 2',b[1].text.includes('1,000+ document chunks'))
ok('grammar cuts/boost',b[0].text.startsWith('Cut ')&&b[0].text.includes('boosted'))
ok('grammar test',b[1].text.includes('Developed and tested'))
ok('fabricated dropped',!b[1].text.includes('dropped off')&&!b[1].text.includes('returning users'))
ok('enzyme testing',r.skills['Testing & Quality']?.includes('Enzyme')&&!r.skills.Frontend.includes('Enzyme'))
ok('jwt security',r.skills['Security & Accessibility']?.includes('JWT'))
ok('wcag security',r.skills['Security & Accessibility']?.some(s=>/WCAG/.test(s)))
ok('langgraph AI',r.skills['AI / LLM']?.includes('LangGraph')&&!r.skills.Backend.includes('LangGraph'))
ok('langchain AI',r.skills['AI / LLM']?.includes('LangChain'))
const r2=buildAdminUpdatedResume({canonical:{...canonical,certifications:[{name:'AWS SA',issuer:'Amazon'}]},original:{},rewrites:[]})
ok('cert pulled',r2.certifications[0].name==='AWS SA')
ok('weave verb metric',weaveMetrics('Built API.',['serving 35K+ users']).includes(', serving 35K+ users.'))
console.log(`${pass}/${total} = ${Math.round(pass/total*100)}% pass (referent ${total} checks)`)
if(pass!==total)process.exit(1)
