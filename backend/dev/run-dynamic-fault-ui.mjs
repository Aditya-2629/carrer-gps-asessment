// Runner: dynamic fault list + preview page on all four real candidates.
// Local dev only. Production guard: like the panel, this also will not run in prod.
import { readFileSync, writeFileSync } from 'node:fs'
import { buildDynamicFaultList } from './dynamicFaultUi.mjs'

if (process.env.NODE_ENV === 'production') {
  console.error('DYNAMIC FAULT UI BLOCKED: dev preview only; production wiring is a separate step.')
  process.exit(1)
}
const DIR = process.env.HOME + '/workspace/your_files/other-candidates-run'
const CANDS = [
  { slug: 'sanjana-nalluru', name: 'Sanjana Nalluru', role: 'Healthcare Data Analyst',
    domain: 'healthcare', domainKeywords: ['claims', 'eligibility', 'EHR', 'healthcare', 'HEDIS', 'PMPM'],
    domainVocab: ['claims adjudication', 'risk adjustment', 'PMPM', 'HEDIS', 'ICD-10', 'CPT', 'eligibility', 'utilization', 'denials', 'prior authorization'] },
  { slug: 'haswanth-valluru', name: 'Haswanth Valluru', role: 'Supply Chain Data Analyst',
    domain: 'supply chain', domainKeywords: ['supply chain', 'inventory', 'demand', 'forecast'],
    domainVocab: ['safety stock', 'MAPE', 'reorder point', 'lead time', 'demand planning', 'inventory turnover', 'fill rate', 'S&OP'] },
  // Alekya is full-stack (banking + healthcare clients), not a healthcare
  // data analyst — giving the wrong domain made false faults.
  { slug: 'alekya-maddu', name: 'Alekya Maddu', role: 'Senior Full Stack Developer',
    domain: 'full-stack', domainKeywords: [], domainVocab: [] },
  { slug: 'sahil-healthcare-ba', name: 'Sahil Kaushik', role: 'Healthcare Business Analyst',
    domain: 'healthcare', domainKeywords: ['healthcare', 'claims', 'HIPAA', 'HEDIS'],
    domainVocab: ['HIPAA', 'HEDIS', 'EDI X12', 'claims adjudication', 'eligibility', 'prior authorization'] },
]
const out = {}
for (const c of CANDS) {
  const resume = JSON.parse(readFileSync(`${DIR}/${c.slug}-clean.json`, 'utf8'))
  const list = buildDynamicFaultList(resume, c)
  out[c.slug] = { name: c.name, role: c.role, ...list }
  console.log(`${c.name}: total=${list.summary.total} high=${list.summary.high} med=${list.summary.medium} low=${list.summary.low}`)
  list.faults.slice(0, 5).forEach((f) => console.log(`  #${f.rank} [${f.severity}] ${f.type} impact=${f.impactScore}`))
}
writeFileSync(`${DIR}/dynamic-fault-lists.json`, JSON.stringify(out, null, 2))

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
const data = JSON.stringify(out).replace(/</g, '\\u003c')
const html = `<!doctype html><html lang="hi"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Dynamic Fault List — Preview</title>
<style>
body{font-family:system-ui,sans-serif;background:#F5F7F5;color:#252B28;margin:0;padding:24px}
h1{color:#17251F;font-size:22px}.sub{color:#555;max-width:760px}
.tabs{display:flex;gap:8px;flex-wrap:wrap;margin:18px 0}
button{padding:9px 16px;border:1px solid #E5EAE6;border-radius:999px;background:#fff;cursor:pointer;font-size:14px}
button.on{background:#15803D;color:#fff;border-color:#15803D}
.card{background:#fff;border:1px solid #E5EAE6;border-radius:14px;padding:16px 18px;margin:12px 0;max-width:860px}
.rank{font-weight:700;color:#15803D}.sev{font-size:11px;padding:2px 8px;border-radius:999px;color:#fff;text-transform:uppercase}
.high{background:#b91c1c}.medium{background:#d97706}.low{background:#6b7280}
.ev{background:#F5F7F5;border-left:3px solid #15803D;padding:8px 12px;font-size:14px;margin:8px 0}
.why,.fix{font-size:14px;margin:6px 0}.fix b{color:#15803D}
.meta{color:#666;font-size:13px}
</style></head><body>
<h1>Every candidate's own faults — dynamic list</h1>
<p class="sub">This is not a fixed template. Only the fault that is in the resume will show, ranked by impact — the exact line, why the effect on the result, and a fix or a question for the candidate. Change the candidate and the whole list will change.</p>
<div class="tabs" id="tabs"></div><div id="meta" class="meta"></div><div id="list"></div>
<script>
const DATA=${data};let cur=Object.keys(DATA)[0];
function render(){
 document.getElementById('tabs').innerHTML=Object.entries(DATA).map(([k,v])=>
  '<button class="'+(k===cur?'on':'')+'" onclick="cur=\\''+k+'\\';render()">'+v.name+'</button>').join('');
 const d=DATA[cur];
 document.getElementById('meta').textContent=d.name+' · '+d.role+' · total '+d.summary.total+' faults ('+d.summary.high+' high, '+d.summary.medium+' medium, '+d.summary.low+' low) · questions for the candidate '+d.summary.candidateOwned+', pipeline fix '+d.summary.pipelineOwned;
 document.getElementById('list').innerHTML=d.faults.map(f=>
  '<div class="card"><span class="rank">#'+f.rank+'</span> <span class="sev '+f.severity+'">'+f.severity+'</span> <b>'+f.type.replace(/_/g,' ')+'</b> <span class="meta">impact '+f.impactScore+' · '+f.section+' · '+(f.owner==='candidate'?'question for the candidate':'pipeline fix')+'</span>'+
  '<div class="ev">'+f.evidence.replace(/</g,'&lt;')+'</div>'+
  '<p class="why"><b>Effect on the result:</b> '+f.whyItMatters.replace(/</g,'&lt;')+'</p>'+
  '<p class="fix"><b>Fix / question:</b> '+f.fixOrQuestion.replace(/</g,'&lt;')+'</p></div>').join('');
}
render();
</script></body></html>`
writeFileSync(process.env.HOME + '/workspace/your_files/dynamic-fault-ui-preview.html', html)
console.log('preview written')
