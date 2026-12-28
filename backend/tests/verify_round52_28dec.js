// Round52 verify: bullet-audit array-strong/char-split + Alekya
// headline/project/summary/unproven garbage + skills-wall
// constructor-function + pageFit null/fake-tight
import assert from 'node:assert'
let n = 0; const ok = (c, m) => { assert(c, m); n++; console.log('ok', n, m) }
const strong = 'Built SQL dashboards for 40 stakeholders, cutting manual reporting effort by 30% across operations teams weekly.'
const bs = await import('../services/bulletStrength.js')
ok(bs.auditBullet(strong).strong === true && bs.auditBullet([strong]).strong === false
  && bs.auditBullet(true).text === '' && bs.auditBullet({ x: 1 }).text === '',
  'audit array/true/object fake strong nahi, asal bullet strong salamat')
const aud = bs.auditResumeBullets({ experiences: [{ company: 'Acme', bullets: [strong] }, null, { company: { x: 1 }, bullets: strong }] })
ok(aud.rows.length === 1 && aud.strong === 1 && aud.rows[0].owner === 'Acme'
  && bs.auditResumeBullets(null).rows.length === 0
  && bs.auditResumeBullets({ experiences: 'abc' }).rows.length === 0,
  'auditResume null/item crash nahi, bullets string char-rows nahi, asal row salamat')
const al = await import('../services/alekyaPatterns.js')
ok(al.bulletStrengthScore(strong) > 0 && al.bulletStrengthScore([strong]) === 0
  && al.orderBulletsStrongestFirst(strong).length === 0
  && al.orderBulletsStrongestFirst([null, 'Wrote reports', strong])[0] === strong
  && al.roleWeightSanity('ab') === null
  && JSON.stringify(al.roleWeightSanity([{ bullets: 'abc' }, { bullets: [strong] }]).counts) === '[0,1]',
  'strength/order/roleWeight garbage crash/fake-count nahi, asal strongest-first salamat')
ok(al.cleanHeadline('Senior Data Analyst | SQL', { roles: [{ role: 'Data Analyst' }], bulletCorpus: 'built sql dashboards', skills: ['SQL'] }).headline === 'Data Analyst | SQL'
  && al.cleanHeadline(['Data Analyst | SQL'], {}).headline === ''
  && al.cleanHeadline('Data Analyst | SQL', { bulletCorpus: ['sql'], skills: ['SQL'] }).headline === 'Data Analyst'
  && al.cleanHeadline('Senior Data Analyst | SQL', { roles: [{ role: ['Senior Data Analyst'] }], bulletCorpus: 'sql', skills: ['SQL'] }).headline === 'Data Analyst | SQL'
  && al.cleanHeadline('Data Analyst | SQL', { roles: 'x', skills: 'SQL', bulletCorpus: 'sql' }).headline === 'Data Analyst | SQL',
  'headline array/corpus-array/role-array fake proof nahi, asal senior-strip+SQL salamat')
ok(al.cleanHeadline('Data Analyst | Python | SQL', { bulletCorpus: 'sql python', skills: ['SQL', 'Python'], jdDemand: { SQL: 9, Python: 1 } }).headline === 'Data Analyst | SQL | Python'
  && al.cleanHeadline('Data Analyst | Python | SQL', { bulletCorpus: 'sql python', skills: ['SQL', 'Python'], jdDemand: { SQL: ['9'], Python: 1 } }).headline === 'Data Analyst | Python | SQL',
  'jdDemand array fake 9 order nahi badalta, asal demand order salamat')
ok(al.projectLabel({ title: 'Claims Dashboard', bullets: ['Built for a client'] }) === null
  && al.projectLabel({ title: 'Claims Dashboard', bullets: 'capstone project' }) === 'Personal Project'
  && al.projectLabel({ title: 'X', projectType: ['client'] }) === null /* Round72: Round71 label rule se align — array client par stamp nahi, purana expectation stale tha */
  && al.applyProjectLabel({ title: ['My App'] }) === ''
  && al.applyProjectLabel({ title: 'My App' }) === 'My App (Personal Project)',
  'project label bullets-string/explicit-array/title-array fake nahi, asal label salamat')
ok(al.summaryStructureIssues('Data analyst in supply chain using SQL daily.', { domainKeywords: ['supply chain'], provenTools: ['SQL'] }).length === 0
  && al.summaryStructureIssues(['Data analyst in supply chain using SQL.'], { domainKeywords: ['supply chain'] })[0] === 'summary missing'
  && al.summaryStructureIssues('Experience in SQL work.', { domainKeywords: 'supply chain', provenTools: 'SQL', projectOnlyAreas: 'SQL' }).length === 0,
  'summary array/string-opts crash/fake-issue nahi, asal summary salamat')
ok(JSON.stringify(al.unprovenSkillEntries(['SQL', 'Tableau'], 'built sql dashboards')) === '["Tableau"]'
  && al.unprovenSkillEntries('SQL', 'sql').length === 0
  && al.unprovenSkillEntries([{ name: { x: 1 } }, { name: ['SQL'] }], 'sql').length === 0
  && JSON.stringify(al.unprovenSkillEntries(['SQL'], ['sql'])) === '["SQL"]',
  'unproven skills-string/name-garbage crash nahi, corpus-array fake proof nahi, asal salamat')
ok(al.metricAttachmentIssues('Improved by 22%.').length === 1
  && al.metricAttachmentIssues(['Improved by 22%.']).length === 0
  && al.attributionUpgrade('Helped the team ship dashboards', 'Led the dashboard project') !== null
  && al.attributionUpgrade(['Helped the team'], 'Led the project') === null,
  'metric-attach/attribution array fake nahi, asal flag salamat')
const sc = await import('../services/skillCasing.js')
ok(sc.formatSkillTitleCase('constructor') === 'Constructor'
  && typeof sc.formatSkillTitleCase('toString') === 'string' && sc.formatSkillTitleCase('tostring') === 'Tostring'
  && sc.formatSkillTitleCase('sql') === 'SQL'
  && JSON.stringify(sc.normalizeCategorizedSkills({ constructor: ['SQL'] })) === '{"Constructor":["SQL"]}',
  'wall constructor/toString inherited function nahi, asal SQL casing salamat')
ok(JSON.stringify(sc.normalizeCategorizedSkills({ Programming: [{ name: ['SQL', 'Python'] }, true, { name: true }, 'sql', { keyword: 'Python' }] }))
    === '{"Programming":["SQL","Python"]}'
  && JSON.stringify(sc.normalizeCategorizedSkills({ Programming: 'SQL' })) === '{"Programming":["SQL"]}',
  'wall skill name-array/true fake skill nahi, asal SQL/Python salamat')
const pf = await import('../services/pageFit.js')
const borderline = { experiences: [{ bullets: Array.from({ length: 40 }, () => 'Built reports.') }] }
ok(pf.estimateHeightBudget(borderline, {}) === 2
  && pf.estimateHeightBudget(borderline, { lineSpacing: 240 }) === 1
  && pf.estimateHeightBudget(borderline, { lineSpacing: ['240'] }) === 2
  && pf.estimateHeightBudget(borderline, { tightSpacing: 'false' }) === 2
  && pf.estimateHeightBudget(null, null) === 1
  && pf.estimateHeightBudget({ skills: true }, {}) === 1,
  'pageFit null crash nahi, lineSpacing-array/tight-string fake fit nahi, asal tight salamat')
console.log(`ROUND52 ${n}/${n} PASS`)
