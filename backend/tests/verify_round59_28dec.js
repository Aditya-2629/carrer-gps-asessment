// Round59: geminiPrompt, apify identity/map, playbook, adminEmails array fake nahi
import assert from 'node:assert'; import fs from 'node:fs'
let n=0; const ok=(c,m)=>{assert(c,m);n++;console.log('ok',n,m)}
const gp=await import('../utils/geminiPrompt.js')
const g=gp.compactResumeForAtlas({summary:['Real summary'],candidate:{name:['Jane'],targetRole:['Analyst']},skills:[['SQL'],'dbt'],experiences:[{company:['Acme'],role:['Analyst'],bullets:[{text:['Built SQL']},'Built SQL dashboards']}]})
const gr=gp.compactResumeForAtlas({summary:'Real summary',candidate:{name:'Jane',targetRole:'Analyst'},skills:['SQL'],experiences:[{company:'Acme',role:'Analyst',bullets:['Built SQL dashboards']}]})
const li=gp.compactLinkedInForAtlas({firstName:['Jane'],headline:['Analyst'],about:['About'],connectionsCount:['500'],experience:[{company:['Acme'],title:['Analyst'],description:['Built']}]})
const lir=gp.compactLinkedInForAtlas({firstName:'Jane',lastName:'Doe',headline:'Analyst',about:'About me',connectionsCount:500,experience:[{company:'Acme',title:'Analyst'}]})
ok(!JSON.stringify(g).includes('Real summary')&&!JSON.stringify(g).includes('Acme')&&JSON.stringify(g).includes('dbt')
 &&gr.summary==='Real summary'&&gr.experience[0].company==='Acme'
 &&!JSON.stringify(li).includes('Analyst')&&li.connectionsCount===undefined||li.connectionsCount===0
 &&lir.headline==='Analyst'&&lir.connectionsCount===500,'geminiPrompt array summary/headline/company/count fake nahi, asal salamat')
const ap=await import('../utils/apifyLinkedInScraper.js')
const mg=ap.mapApifyProfileToCanonical({firstName:['Jane'],headline:['Analyst'],about:['About'],education:[{schoolName:['MIT'],degree:['BS']}],experience:[{companyName:['Acme'],title:['Analyst']}]})
const mr=ap.mapApifyProfileToCanonical({firstName:'Jane',lastName:'Doe',headline:'Analyst',education:[{schoolName:'MIT',degree:'BS'}],experience:[{companyName:'Acme',title:'Analyst'}]})
ok(ap.isLinkedinProfileMatchingUrl({publicIdentifier:['jane']},'linkedin.com/in/jane')===false
 &&ap.isLinkedinProfileMatchingUrl({publicIdentifier:'jane'},'linkedin.com/in/jane')===true
 &&mg.fullName==='Not Specified'&&mg.headline==='Not Specified'&&mg.education.length===0&&mg.experiences[0].company==='N/A'
 &&mr.fullName==='Jane Doe'&&mr.education[0].school==='MIT'&&mr.experiences[0].company==='Acme',
 'apify array identity/name/school fake nahi, asal profile salamat')
const sp=await import('../utils/situationalPlaybookEngine.js')
const bad=sp.matchCandidateSituations({targetRole:['Data Analyst'],experienceYears:['10'],answers:{funnel90d:{totalApps90d:['500'],calls90d:['50']}},funnelDiagnosis:{totalApps90d:['500'],calls90d:['50'],offers90d:['2']}})
const good=sp.matchCandidateSituations({targetRole:'Data Analyst',experienceYears:10,answers:{},funnelDiagnosis:{totalApps90d:500,calls90d:50}})
ok(!bad.some(s=>s.id==='SIT-07')&&good.some(s=>s.id==='SIT-07')
 &&sp.interpolateCandidateTokens('At [Company] [Calls 90d]',{presentCompany:['Acme'],funnelDiagnosis:{calls90d:['50']}}).includes('Acme')===false
 &&sp.interpolateCandidateTokens('At [Company]',{presentCompany:'Acme'}).includes('Acme'),
 'playbook array YOE/funnel/company senior-fake nahi, asal salamat')
const ae=await import('../utils/adminEmails.js')
const src=fs.readFileSync(new URL('../utils/adminEmails.js',import.meta.url),'utf8')
ok(ae.escHtml(['<b>Jane</b>'])===''&&ae.escHtml('<b>Jane</b>').includes('&lt;b&gt;')
 &&src.includes('const oneLine = (v, n) => s59(v)')&&src.includes('n59(rawHealth.overall)')
 &&src.includes('s59(settings?.callBookingUrl)')&&src.includes('s59(settings?.whatsappCtaNumber)'),
 'adminEmails array naam/score/booking/whatsapp fake nahi, asal escape salamat')
console.log(`ROUND59 ${n}/${n} PASS`)
