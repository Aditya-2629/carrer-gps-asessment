// Tod-phod: confidence rules 26 Dec night. Zero paid.
import { ensureOpenToWorkHeadline, dedupeExactWallSkills, CONFIDENCE_RULES_26DEC } from '../agents/resume/synthesis/writerRules26Dec.js'
let pass=0,total=0; const t=(n,c)=>{total++; if(c)pass++; else console.log('FAIL',n)}
t('headline adds Open to Work', ensureOpenToWorkHeadline('Data Analyst | SQL')==='Data Analyst | SQL | Open to Work')
t('headline no double', ensureOpenToWorkHeadline('Data Analyst | Open to Work')==='Data Analyst | Open to Work')
t('headline empty', ensureOpenToWorkHeadline('')==='Open to Work')
t('headline case-insensitive', ensureOpenToWorkHeadline('open to work | SQL')==='open to work | SQL')
const d=dedupeExactWallSkills({Frontend:['React','Java'],Backend:['Java','Spring Boot'],Lang:['java','SQL']})
t('wall dedupe exact', JSON.stringify(d.categorized)==='{"Frontend":["React","Java"],"Backend":["Spring Boot"],"Lang":["SQL"]}' && d.removed.length===2)
t('wall dedupe keeps coverage', new Set(Object.values(d.categorized).flat().map(s=>s.toLowerCase())).size===4)
t('wall empty safe', dedupeExactWallSkills({}).removed.length===0)
t('rules mention proof-only exact phrase', /exact phrase/.test(CONFIDENCE_RULES_26DEC) && /invention/.test(CONFIDENCE_RULES_26DEC))
console.log(`confidence tod-phod ${pass}/${total} = ${Math.round(100*pass/total)}%`)
if(pass!==total) process.exit(1)
