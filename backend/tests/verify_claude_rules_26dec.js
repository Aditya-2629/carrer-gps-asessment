// Tod-phod: Claude rules 26 Dec night. Zero paid.
import { organizeSkillsWall, checkMetricDensity, checkSummaryStyle,
  orderBulletsByRelevance, tagClaim, CLAUDE_RULES_26DEC } from '../agents/resume/synthesis/writerRules26Dec.js'
let pass=0,total=0; const t=(n,c)=>{total++; if(c)pass++; else console.log('FAIL',n)}
// wall: 10 skill ek category EK line mein (split wapas liya, r6 test), koi skill gayab nahi, proof pehle
const w=organizeSkillsWall({Backend:['A','B','C','D','E','F','G','H','I','J']},{proven:new Set(['j'])})
t('wall category split nahi', Object.keys(w.categorized).length===1 && w.categorized.Backend.length===10)
t('wall skill ghata nahi', w.total===10)
t('wall proof pehle', w.categorized.Backend[0]==='J')
const w2=organizeSkillsWall({X:['SQL','sql','Python']})
t('wall exact duplicate hata', w2.total===2 && w2.removed.length===1)
const big={}; for(let i=0;i<6;i++) big['C'+i]=Array.from({length:7},(_,j)=>'S'+i+'-'+j)
t('tool-heavy 42 skill kaato mat', organizeSkillsWall(big,{role:'DevOps Engineer'}).total===42)
// density
const d=checkMetricDensity([{bullets:['cut cost 20%','built dashboard','grew 30%','led team']}])
t('density 50% cap andar', d.densityPct===50 && !d.overCap && d.consecutiveOk)
const d2=checkMetricDensity([{bullets:['a 1','b 2','c 3','d']}])
t('lagataar 3 metric flag', d2.maxConsecutive===3 && !d2.consecutiveOk)
t('sales cap 70', checkMetricDensity([{bullets:['a 1','b 2','c 3','d']}],{role:'Sales Manager'}).capPct===70)
t('density khali safe', checkMetricDensity([]).densityPct===0)
// summary
const s45=Array(45).fill('word').join(' ')
t('summary 45 words bina I ok', checkSummaryStyle(s45).ok)
t('summary I default flag', !checkSummaryStyle('I '+s45).ok)
t('summary I design role ok', checkSummaryStyle('I '+s45,{role:'Product Designer'}).ok)
t('summary chhota flag', !checkSummaryStyle('too short summary').wordsOk)
// bullet order: JD wala upar, koi bullet gayab nahi
const ob=orderBulletsByRelevance(['weak duty','built SQL pipeline 40% faster','general work'],['sql'])
t('JD bullet upar', ob[0].includes('SQL') && ob.length===3)
// claim tags
t('tag source', tagClaim({inOriginal:true})==='source')
t('tag derived', tagClaim({arithmeticFromSource:true})==='derived')
t('tag suggested', tagClaim({})==='suggested')
t('tag confirmed jeete', tagClaim({inOriginal:true,candidateConfirmed:true})==='confirmed')
t('rules USP barkaraar', /suggested.*clean/i.test(CLAUDE_RULES_26DEC) && /do not cut/i.test(CLAUDE_RULES_26DEC))
console.log(`claude-rules tod-phod ${pass}/${total} = ${Math.round(100*pass/total)}%`)
if(pass!==total) process.exit(1)
