/** Round6 six-resume renderer + critic tod-phod, LOCAL ONLY zero paid. */
import assert from 'node:assert'
import fs from 'node:fs'
import JSZip from 'jszip'
import { buildAtsTailoredDocx, buildCandidateResumeDocx, groupByCategory } from '../services/docxResumeService.js'
import { estimateHeightBudget } from '../services/pageFit.js'
import { sanitizeAndValidateResume } from '../services/resumeValidator.js'
import { formatSkillTitleCase } from '../services/skillCasing.js'
import generateOTP from '../utils/generateOTP.js'
let pass=0,fail=0
const t=async(n,f)=>{try{await f();pass++;console.log('PASS',n)}catch(e){fail++;console.log('FAIL',n,e.message)}}
const docxText=async(buf)=>{const z=await JSZip.loadAsync(buf);const xml=await z.file('word/document.xml').async('string');return xml.replace(/<[^>]+>/g,' ')}

const longResume=()=>({candidate:{name:'Test Candidate',headline:'Data Analyst | Open to Work',location:'Chicago, IL',email:'t@example.com',phone:'+1 555-0100'},
 summary:'Data analyst with 6+ years building SQL and Power BI reporting for operations teams, cutting manual reporting time by 40% across 12 dashboards used weekly by leadership.',
 skills:{'Programming & Databases':['SQL','Python','PostgreSQL'],'Tools & Governance':['HP ALM','SOPs','JIRA']},
 experiences:[0,1,2,3].map(i=>({role:'Data Analyst',company:'Company '+i,location:'Chicago, IL',duration:'Jan 202'+i+' - Present',
   bullets:Array.from({length:12},(_,j)=>`Built SQL reporting pipeline ${j} for operations team ${i}, automating weekly extracts and validation checks that cut manual preparation time by ${10+j}% and improved data accuracy for leadership reviews.`)})),
 projects:[{title:'Claims Dashboard (Personal Project)',techStack:'SQL, Power BI',bullets:['Built a dashboard tracking claims volume and turnaround for weekly review.']}],
 education:[{school:'Example University',degree:'',dates:'Jan 2020 - May 2022',location:''}],
 certifications:[{name:'Complete SQL Bootcamp'}]})

await t('estimate: uncapped, long resume >2, short <=2, tight capacity larger',()=>{
  assert.ok(estimateHeightBudget(longResume(),{})>2)
  assert.ok(estimateHeightBudget({summary:'Short.',experiences:[{bullets:['Did work.']}]},{})<=2)
  assert.ok(estimateHeightBudget(longResume(),{tightSpacing:true,lineSpacing:240})<=estimateHeightBudget(longResume(),{}))})
await t('skills: compound category name preserved, HP ALM/SOPs casing',()=>{
  const g=groupByCategory({'Programming & Databases':['SQL','Python'],'Databases':['MySQL']})
  assert.ok(g.some(([c])=>c==='Programming & Databases'),JSON.stringify(g))
  assert.equal(formatSkillTitleCase('hp alm'),'HP ALM'); assert.equal(formatSkillTitleCase('sops'),'SOPs')})
await t('project label: parenthesized label extracted once, title clean',()=>{
  const {sanitizedResume}=sanitizeAndValidateResume(longResume(),[],[])
  const p=sanitizedResume.projects[0]
  assert.ok(!/Personal Project/i.test(p.title),p.title); assert.equal(p.label,'Personal Project')})
await t('fit loop: long resume renders <=2 pages or disclosed warning, bullets intact',async()=>{
  const r=await buildAtsTailoredDocx(longResume(),[],[],{originalCanonicalResume:longResume()})
  assert.equal(r.totalRenderedBullets,49)
  assert.ok(r.pages<=2||r.warnings.some(w=>w.type==='pages_over_2'),`pages=${r.pages}`)
  const text=await docxText(r.buffer)
  assert.equal((text.match(/Personal Project/g)||[]).length,1)
  assert.ok(text.includes('HP ALM')&&text.includes('Programming & Databases')||text.includes('Programming &amp; Databases'))})
await t('original download: own summary metric not stripped by gate',async()=>{
  const user={resumeJson:longResume(),answers:{name:'Test Candidate'}}
  const {buffer}=await buildCandidateResumeDocx(user,'original')
  const text=await docxText(buffer)
  assert.ok(text.includes('40%'),'summary metric missing: '+text.slice(0,300))})
await t('OTP: 6-digit CSPRNG, no Math.random in source',()=>{
  for(let i=0;i<200;i++)assert.match(generateOTP(),/^\d{6}$/)
  const src=fs.readFileSync(new URL('../utils/generateOTP.js',import.meta.url),'utf8')
  assert.ok(!src.includes('Math.random')&&src.includes('randomInt'))})
await t('failure injection: null/empty/huge/mistyped resume never throws',async()=>{
  for(const bad of [null,undefined,{}, {skills:'SQL',experiences:'nope',certifications:[42,null],education:[null]},
    {candidate:{name:'X'},summary:'y'.repeat(5000),experiences:[{role:'R',company:'C',bullets:['z'.repeat(10000)]}]}]){
    const r=await buildAtsTailoredDocx(bad,[],[],{originalCanonicalResume:bad||{}})
    assert.ok(r.buffer.length>0&&r.pages>=1)}})
await t('pageFit semaphore: acquire timeout wired (no unbounded queue)',()=>{
  const src=fs.readFileSync(new URL('../services/pageFit.js',import.meta.url),'utf8')
  assert.ok(src.includes('acquire(timeoutMs')&&src.includes('if (!acquired) return null'))})

console.log(`\nRound6 ${pass}/${pass+fail} = ${Math.round(pass/(pass+fail)*100)}% (referent ${pass+fail} checks)`)
process.exit(fail?1:0)
