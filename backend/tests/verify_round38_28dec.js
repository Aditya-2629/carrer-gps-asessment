// Round38 verify: humanize ID collision/URL-email/unlock/Date/deep + joined-words surname/camel + honest metric reformat + axios Timeout + funnel fake-number
import assert from 'node:assert'
let n = 0; const ok = (c, m) => { assert(c, m); n++; console.log('ok', n, m) }
const h = await import('../utils/humanizeReportCopy.js')
const resume = { experience: [{ company: 'AlphaCorp', bullets: ['a', 'b'] }, { company: 'BetaCorp', bullets: ['c', 'd'] }], projects: [{ title: 'ProjOne', bullets: ['x'] }, { title: 'ProjTwo', bullets: ['y'] }] }
ok(h.humanizeInternalIds('Fix exp_1', resume) === 'Fix AlphaCorp', 'exp_1 = first company (pehle BetaCorp, galat)')
ok(h.humanizeInternalIds('Fix exp_2', resume) === 'Fix BetaCorp', 'exp_2 = second company')
ok(h.humanizeInternalIds('Fix exp_001', resume) === 'Fix AlphaCorp', 'exp_001 padded salamat')
ok(h.humanizeInternalIds('Fix exp_0', resume) === 'Fix AlphaCorp', 'exp_0 zero salamat')
ok(h.humanizeInternalIds('Fix exp_1_b1', resume) === 'Fix your AlphaCorp bullet', 'exp_1_b1 first bullet')
ok(h.humanizeInternalIds('Fix exp_2_b2', resume) === 'Fix your BetaCorp bullet', 'exp_2_b2 second company bullet (pehle collision)')
ok(h.humanizeInternalIds('Fix proj_1', resume) === 'Fix ProjOne', 'proj_1 = first project (pehle ProjTwo)')
ok(h.humanizeCopy('Unlock your full report to see every fix.') === 'Unlock your full report to see every fix.', 'unlock CTA natural (pehle "Achieve your full report")')
ok(h.humanizeCopy('Data Architecture for stakeholders') === 'Data Architecture for stakeholders', 'JD keyword architecture/stakeholder salamat')
ok(h.humanizeCopy('See https://example.com/architecture-leveraging-guide') === 'See https://example.com/architecture-leveraging-guide', 'URL chipka/mangal nahi')
ok(h.humanizeCopy('Mail leverage@example.com today') === 'Mail leverage@example.com today', 'email mangal nahi (pehle use@example.com)')
ok(h.humanizeCopy('Leveraging synergy daily') === 'Using teamwork daily', 'asli buzzword ab bhi saaf')
const dated = h.sanitizeReportObject({ when: new Date('2026-12-28T00:00:00Z'), n: 5 })
ok(dated.when instanceof Date && dated.n === 5, 'Date {} nahi banta')
let deep = {}; let cur = deep
for (let i = 0; i < 12; i++) { cur.next = {}; cur = cur.next }
cur.text = 'Fix exp_001_b01 leveraging synergy'
ok(JSON.stringify(h.sanitizeReportObject(deep, resume)).includes('your AlphaCorp bullet using teamwork'), 'deep nesting mein internal ID leak nahi')
const cyc = { text: 'leveraging synergy' }; cyc.self = cyc
ok(h.sanitizeReportObject(cyc).text === 'using teamwork', 'cycle par crash nahi')

const c = await import('../utils/candidateText.js')
ok(c.repairJoinedWords('Johnson Handson built dashboards') === 'Johnson Handson built dashboards', 'surname Handson salamat (pehle hands-on)')
ok(c.repairJoinedWords('handson supplychain work') === 'hands-on supply chain work', 'lowercase handson repair salamat')
ok(c.repairJoinedWords('dataDrivenDashboards for sales') === 'data driven dashboards for sales', 'camel chipka nahi (pehle data-drivenDashboards)')
ok(c.honestFocusNote({ focusNote: 'Added a metric here.', original: 'Served 1,000 users daily', rewritten: 'Served 1000 users daily with SQL', addedMetrics: [], addedKeywords: [] }).includes('no new metric'), '1,000->1000 reformat par jhootha metric claim hata')
ok(c.honestFocusNote({ focusNote: 'Added a metric here.', original: 'Cut time by 35 percent', rewritten: 'Cut time by 35% with SQL', addedMetrics: [], addedKeywords: [] }).includes('no new metric'), '35 percent->35% par jhootha metric claim hata')
ok(c.honestFocusNote({ focusNote: 'Added a metric here.', original: 'Served users daily', rewritten: 'Served 1000 users daily', addedMetrics: [], addedKeywords: [] }) === 'Added a metric here.', 'asli naya metric claim salamat')

const rm = await import('../../src/lib/reportMetrics.js')
ok(rm.repairJoinedWords('Johnson Handson built dataDrivenDashboards') === 'Johnson Handson built data driven dashboards', 'frontend/PDF repair mirror salamat')

const e = await import('../../src/lib/errorMessages.js')
ok(e.getFriendlyErrorMessage(new Error('Timeout of 30000ms exceeded')).includes('taking too long'), 'axios capital Timeout sahi message (pehle generic)')
ok(e.getFriendlyErrorMessage(Object.assign(new Error('aborted'), { code: 'ECONNABORTED' })).includes('taking too long'), 'ECONNABORTED timeout message')

const f = await import('../../src/lib/formValidation.js')
ok(f.validateFunnelStep({ applications90dBand: '300', recruiterScreens: '' }).value.recruiterScreens === null, 'empty funnel stage null, fake 0 nahi')
ok(f.validateFunnelStep({ applications90dBand: '300', recruiterScreens: true }).ok === false, 'boolean funnel stage fake 1 nahi')
ok(f.validateFunnelStep({ applications90dBand: '300', recruiterScreens: '7' }).value.recruiterScreens === 7, 'asli funnel number salamat')
ok(f.validateFunnelStep({ applications90dBand: '300', recruiterScreens: 0 }).value.recruiterScreens === 0, 'asli 0 salamat')
console.log(`ROUND38 ${n}/${n} PASS`)
