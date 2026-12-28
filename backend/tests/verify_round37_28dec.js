// Round37 verify: skill casing + pointer duplicate/suffix + gzip q=0 + action dedupe
import assert from 'node:assert'
let n = 0; const ok = (c, m) => { assert(c, m); n++; console.log('ok', n, m) }
const { formatSkillTitleCase, normalizeCategorizedSkills } = await import('../services/skillCasing.js')
for (const [inp, exp] of [['javascript','JavaScript'],['typescript','TypeScript'],['php','PHP'],['mongodb','MongoDB'],['ios','iOS'],['graphql','GraphQL'],['devops','DevOps'],['mlops','MLOps'],['nlp','NLP'],['genai','GenAI'],['openai','OpenAI'],['chatgpt','ChatGPT'],['vlookup','VLOOKUP'],['salesforce','Salesforce'],['hubspot','HubSpot'],['wordpress','WordPress'],['autocad','AutoCAD'],['solidworks','SolidWorks'],['matlab','MATLAB'],['spss','SPSS'],['servicenow','ServiceNow'],['quickbooks','QuickBooks'],['sharepoint','SharePoint'],['onedrive','OneDrive'],['powerpoint','PowerPoint'],['nextjs','Next.js'],['asp.net','ASP.NET'],['ms excel','MS Excel'],['sap fico','SAP FICO'],['sql','SQL'],['power bi','Power BI'],['node.js','Node.js'],['dbt','dbt']])
  ok(formatSkillTitleCase(inp) === exp, `casing ${inp} -> ${formatSkillTitleCase(inp)}`)
const wall = normalizeCategorizedSkills({ 'Programming': ['javascript', 'mongodb', 'php'] })
ok(JSON.stringify(wall).includes('JavaScript') && JSON.stringify(wall).includes('MongoDB'), 'skills wall casing natural: ' + JSON.stringify(wall))

const p = await import('../utils/pointerRetention.js')
ok(p.metricPresentInText('35%', 'served 35 users daily') === false, 'declared 35% text 35 users = mismatch flag class')
ok(p.metricPresentInText('35%', 'cut time by 35% daily') === true, 'declared 35% text mein hai')
ok(p.metricPresentInText('100+ dashboards', 'built 100 dashboards') === false, 'declared 100+ text 100 = mismatch')
ok(p.metricPresentInText('100+ dashboards', 'built 100+ dashboards') === true, 'declared 100+ text mein hai')
ok(p.metricPresentInText('3x faster', 'built 3 dashboards') === false, 'declared 3x text 3 = mismatch')
ok(p.metricPresentInText('3x faster', 'reporting 3x faster') === true, 'declared 3x text mein hai')
ok(p.metricPresentInText('$50K savings', 'served 50k users') === false, 'declared $50K text 50k users = mismatch')
ok(p.metricPresentInText('35K+ users', 'served 35k users') === true, '35K asal match salamat')
const full = p.buildFullBulletList({
  auditBullets: [{ bulletId: 'a1', original: 'Built dashboards for sales team' }, { bulletId: 'a2', original: 'Built dashboards for sales team' }],
  writerBullets: [
    { original: 'Built dashboards for sales team', proposedRewrite: 'Built SQL dashboards for sales, cutting reporting time by 35%' },
    { original: 'Built dashboards for sales team', proposedRewrite: 'Built Power BI dashboards for sales across 12 regions' }],
})
ok(full.length === 2 && full[0].proposedRewrite.includes('SQL') && full[1].proposedRewrite.includes('Power BI'), 'duplicate-original pointer dono apna rewrite: ' + JSON.stringify(full.map(f => f.proposedRewrite)))

const g = await import('../utils/gzipJson.js')
const run = (ae) => new Promise((res) => {
  const headers = {}; let json = false, ended = 0
  const r = { headersSent: false, writableEnded: false, getHeader: (k) => headers[k], setHeader: (k, v) => { headers[k] = v }, removeHeader: (k) => { delete headers[k] }, json: () => { json = true; res({ json, enc: headers['Content-Encoding'] }) }, end: (b) => { ended = b.length; res({ json, ended, enc: headers['Content-Encoding'] }) } }
  g.gzipJson({ headers: { 'accept-encoding': ae } }, r, () => r.json({ x: 'y'.repeat(2000) }))
})
ok((await run('gzip;q=0')).json === true, 'gzip;q=0 par plain JSON (pehle gzip bheja jaata tha)')
ok((await run('br, gzip;q=0.0')).json === true, 'gzip;q=0.0 par plain JSON')
ok((await run('gzip')).enc === 'gzip', 'gzip accept par gzip salamat')
ok((await run('*;q=0.5')).enc === 'gzip', 'wildcard accept par gzip')
ok((await run('gzip;q=0, *;q=1')).json === true, 'explicit gzip;q=0 wildcard se jeeta')
ok((await run('identity')).json === true, 'identity plain salamat')

const a = await import('../../src/lib/actionDedupe.js')
ok(a.isDuplicateAction('Add SQL to your resume', ['Add Python to your resume']) === false, 'distinct SQL/Python action dono salamat (pehle dusra gayab)')
ok(a.isDuplicateAction('Improve your LinkedIn headline', ['Improve your LinkedIn summary']) === false, 'headline vs summary distinct salamat')
ok(a.isDuplicateAction('Fix resume formatting', ['Fix LinkedIn formatting']) === false, 'resume vs LinkedIn formatting distinct')
ok(a.isDuplicateAction('Apply to 5 data analyst jobs', ['Apply to 5 business analyst jobs']) === false, 'data vs business analyst jobs distinct')
ok(a.isDuplicateAction('Rewrite summary with metrics', ['Rewrite your summary with metrics']) === true, 'asli reworded duplicate ab bhi pakda')
ok(a.isDuplicateAction('Rewrite your resume summary', ['Rewrite resume summary with metrics']) === true, 'subset reworded duplicate pakda')
ok(a.isDuplicateAction('Update LinkedIn headline', ['Update your LinkedIn profile headline']) === true, 'profile headline duplicate pakda')
const deduped = a.dedupeActions([{ title: 'Add SQL to your resume' }, { title: 'Add Python to your resume' }, { title: 'Add SQL to your resume' }])
ok(deduped.length === 2, 'dedupe list exact dup hata, distinct rakha: ' + deduped.length)
console.log(`ROUND37 ${n}/${n} PASS`)
