// Round39 verify: date YYYY-MM/MM-YYYY split + future-end years cap + invalid month + answer [object Object]/0 + headline domain/pipe
import assert from 'node:assert'
let n = 0; const ok = (c, m) => { assert(c, m); n++; console.log('ok', n, m) }
const now = new Date('2026-12-28T00:00:00Z')
const d = await import('../utils/todayDate.js')
ok(d.computeDateFacts([{ dates: '2022-06 - 2024-01' }], now).totalMonths === 20, 'YYYY-MM start month salamat (pehle Jan, 25 mahine)')
ok(d.computeDateFacts([{ dates: '06/2022 - 01/2024' }], now).totalMonths === 20, 'MM/YYYY salamat (pehle 36 mahine)')
ok(d.computeDateFacts([{ dates: 'Jan 2020 - Dec 2062' }], now).claimableYears === 7, 'future end aaj par cap (pehle 43 saal claimable)')
ok(d.parseRoleSpan({ startDate: '2022-13', endDate: '2024-01' }, d.todayIST(now)) === null, 'month 13 reject (pehle Jan 2023)')
ok(d.parseRoleSpan({ startDate: '2022-00', endDate: '2024-01' }, d.todayIST(now)) === null, 'month 00 reject (pehle Dec 2021)')
ok(d.computeDateFacts([{ dates: 'Jan 2020 - Dec 2021' }, { dates: 'Jan 2023 - Present' }], now).totalMonths === 72, 'normal span salamat')
ok(d.computeDateFacts([{ dates: '2020 - 2023' }], now).totalMonths === 48, 'year-year salamat')
ok(d.computeDateFacts([{ startDate: '2024-01', endDate: 'Present' }], now).totalMonths === 36, 'startDate field salamat')

const a = await import('../utils/assessmentFormatting.js')
ok(a.formatAssessmentAnswer('frustration', [{ selected: 'Other', note: 'my own words' }]) === 'my own words', 'array-object [object Object] nahi')
ok(a.formatAssessmentAnswer('offers', [0]) === '0', 'asli 0 array mein salamat (pehle khaali)')
ok(a.formatAssessmentAnswer('frustration', { selected: 'Other', note: 'my words' }) === 'my words', 'object selected/note salamat')
ok(a.answerText({ selected: 'other', note: 'my words' }) === 'my words', "'other' lowercase casing salamat")
ok(a.answerText(true) === '', 'boolean "true" prompt mein nahi')
ok(a.answerText(['SQL', 'Python']) === 'SQL, Python', 'normal array salamat')

const r = await import('../../src/lib/roleAwareHeadlines.js')
ok(r.domainForRole('Salesforce Developer')?.key === 'software', 'Salesforce software (pehle sales)')
ok(r.domainForRole('Account Manager')?.key === 'sales', 'Account Manager sales (pehle finance)')
ok(r.domainForRole('Accountant')?.key === 'finance', 'Accountant finance salamat')
ok(r.domainForRole('Sales Manager')?.key === 'sales', 'Sales Manager salamat')
ok(r.buildFallbackHeadlines({ targetRole: 'Data Analyst', skills: ['SQL', 'sql', 'Python | Open to Work | CEO'] })[0].headline === 'Data Analyst | Analytics, Reporting & Data Quality | SQL, Python', 'skill dedupe + pipe fake segment nahi')
console.log(`ROUND39 ${n}/${n} PASS`)
