// 27 Dec 2026 IST 02:52 Aditya faisla: baseline WAPAS, achhe se.
// Bina-baseline Claude 6.75, baseline-v2 6.5 — score baseline ki
// galti nahi thi; blind judge baseline 100% jeeta 7.65 vs 7.42;
// Claude khud starting value maangta hai. Shartein: cap 3/resume,
// math galti 0% (sakht gate), wording ghumao par line seedhi-saaf
// (ek-jaisa pattern nahi, ghumavdaar bhasha nahi), badi chhalang
// par causal link, prep suggested_baseline please-check/swap.
import { detectVaguePercent, baselineConsistent, buildBaselinePrepEntry, BASELINE_WRITER_RULE, checkBaselineMath, extractBaselinePair } from '../agents/resume/validation/baselineMetric27Dec.js'
import { readFileSync } from 'node:fs'

let pass = 0, total = 0
const t = (name, cond) => { total++; if (cond) pass++; else console.log('FAIL', name) }

// Writer rule: baseline wapas cap 3, wording ghumao par seedhi,
// badi chhalang causal link, percent-pair pp/relative label.
t('rule baseline wapas cap 3', /at most 3 such bullets/.test(BASELINE_WRITER_RULE))
t('rule strong defendable', /strong but defendable/.test(BASELINE_WRITER_RULE))
t('rule wording ghumao seedhi line', /vary the shape/.test(BASELINE_WRITER_RULE) && /plain and easy to follow/.test(BASELINE_WRITER_RULE))
t('rule from-about roop ek hi', /at most ONE bullet per resume may use the "from about X to about Y" form/.test(BASELINE_WRITER_RULE))
t('rule badi chhalang causal link', /BIG JUMPS need a clear causal link/.test(BASELINE_WRITER_RULE))
t('rule prep disclose please check swap', /suggested_baseline entry/.test(BASELINE_WRITER_RULE) && /please check/.test(BASELINE_WRITER_RULE) && /swap/.test(BASELINE_WRITER_RULE))
t('rule percent-pair pp label', /percentage points/.test(BASELINE_WRITER_RULE) && /relative/.test(BASELINE_WRITER_RULE))
t('rule purana mana gaya', !/suggested baseline REMOVED|do NOT invent or add a before-after baseline/.test(BASELINE_WRITER_RULE))

// Prep entry wapas: suggested_baseline, please-check/swap/defend.
const prepEntry = buildBaselinePrepEntry({ bulletId: 'exp_001_b01', originalBullet: 'Efficiency rose 40%.', rewrittenBullet: 'Efficiency rose 40% — about 10 days before, about 6 now.', baseline: 'about 10 days before, about 6 now' })
t('prep entry kind suggested_baseline', prepEntry && prepEntry.kind === 'suggested_baseline')
t('prep entry humne add kiya disclose', /humne add kiya hai/.test(prepEntry.metricBasis) && /humne add kiya hai/.test(prepEntry.question))
t('prep entry please check swap defend', /Please check/.test(prepEntry.metricVerify) && /swap/.test(prepEntry.metricVerify) && prepEntry.metricDefend.length > 10)
t('prep entry bina baseline null', buildBaselinePrepEntry({ bulletId: 'x' }) === null)
const rewriteSrc = readFileSync(new URL('../agents/resume/synthesis/fullResumeRewrite.js', import.meta.url), 'utf8')
t('fullResumeRewrite suggested_baseline entry banata', /buildBaselinePrepEntry\(/.test(rewriteSrc))
t('fullResumeRewrite writer suggestedBaseline declare', /"suggestedBaseline": "string"/.test(rewriteSrc))
t('fullResumeRewrite suggested metric prep chalu (USP)', /kind: 'suggested_metric'/.test(rewriteSrc))
const guardsSrc = readFileSync(new URL('../agents/resume/validation/rewriteGuards.js', import.meta.url), 'utf8')
t('rewriteGuards vague_percent_baseline review wapas', /push\('vague_percent_baseline'/.test(guardsSrc))
t('rewriteGuards cap budget 3', /3 - addedBaselineCount/.test(guardsSrc))
t('rewriteGuards pattern repeat review', /push\('baseline_pattern_repeat'/.test(guardsSrc))
t('rewriteGuards baseline math gate chalu', /checkBaselineMath\(rewritten\)/.test(guardsSrc))

// Detection: vague percent pehchano, level percent chhodo.
t('vague efficiency 40% detect', detectVaguePercent('Operational efficiency rose 40% through root-cause work.').vague)
t('baseline present hours', !detectVaguePercent('Report turnaround dropped 50% (from 8 hours to 4 hours).').vague)
t('level lighthouse', !detectVaguePercent('Sustaining 95%+ Lighthouse accessibility scores.').vague)
t('no percent', !detectVaguePercent('Built dashboards in SQL and Tableau.').vague)

t('consistent 40% down 10->6', baselineConsistent({ percent: 40, before: 10, after: 6, direction: 'down' }))
t('consistent 60% up 35->56', baselineConsistent({ percent: 60, before: 35, after: 56, direction: 'up' }))
t('inconsistent 15% down 12->10 (sanjana)', !baselineConsistent({ percent: 15, before: 12, after: 10, direction: 'down' }))

// Baseline math gate — purane Claude case ab bhi pakde.
const darshan = checkBaselineMath('Procurement workflows sped up purchase order processing by roughly 60%, taking the PO cycle from about 8 days to about 5.')
t('claude case darshan roughly 60% 8->5 mismatch', !darshan.ok && darshan.issues[0].impliedPercent === 37.5)
t('darshan fix sahi percent bole', darshan.issues[0].fix.includes('38%'))
const deepanjan = checkBaselineMath('Operational efficiency rose 40%, with process cycle time down from about 10 days to about 7 through root-cause investigations.')
t('claude case deepanjan 40% 10->7 mismatch', !deepanjan.ok && deepanjan.issues[0].impliedPercent === 30)
t('deepanjan fix sahi after bole', deepanjan.issues[0].correctAfter === 6)

// Sanjana case (27 Dec 2026 IST 02:31): 12->10 = 16.7% cut,
// claim 15% — purani tolerance max(3pp, 8%) ne pass kar diya tha,
// ab exact-claim tolerance max(0.6pp, 3%) pakadti hai. Pair ke
// "about" tolerance nahi badhata.
const sanjana = checkBaselineMath('15% improvement in process efficiency, with the KPI cycle moving from about 12 days to about 10.')
t('sanjana 15% 12->10 mismatch pakda', !sanjana.ok && sanjana.issues[0].impliedPercent === 16.7)
t('sanjana fix 17% bole', sanjana.issues[0].fix.includes('17%'))
t('sanjana sahi claim 17% pass', checkBaselineMath('17% improvement in process efficiency, with the KPI cycle moving from about 12 days to about 10.').ok)

// Rounding wala sahi case galat na pakde: qualifier CLAIM ke saath
// ho to nearest-5 rounding (max 2.5pp farak) chalti hai —
// roughly 60% implied 62.5, roughly 40% implied 37.5.
t('rounding roughly 60% 8->3 implied 62.5 pass', checkBaselineMath('Sped up PO processing by roughly 60%, taking the PO cycle from about 8 days to about 3.').ok)
t('rounding roughly 40% 8->5 implied 37.5 pass', checkBaselineMath('Cut PO cycle time by roughly 40%, from about 8 days to about 5.').ok)
t('rounding about 60% claim ke saath pass', checkBaselineMath('Adoption rose by about 60%, from about 35% of teams to about 56%.').ok)
// Bina qualifier wahi farak galat hai: exact 40% implied 37.5 pakda.
t('exact 40% 8->5 implied 37.5 pakda', !checkBaselineMath('Cut PO cycle time by 40%, from about 8 days to about 5.').ok)

// Sahi math pass, har shakal mein.
t('math ok cut 40% 10->6', checkBaselineMath('Cycle time cut 40%, from about 10 days to about 6.').ok)
t('math ok latency 40% 2.5->1.5 sec', checkBaselineMath('Cutting latency by 40%, from about 2.5 seconds to about 1.5 seconds.').ok)
t('math ok refresh 65% 4h->85min unit convert', checkBaselineMath('Data refresh time fell 65%, from about 4 hours to about 85 minutes.').ok)
t('math ok errors 20% 10 in 100 -> 8', checkBaselineMath('Booking errors dropped by 20%, from about 10 in every 100 bookings to about 8.').ok)
t('math ok paren 50% 8h->4h', checkBaselineMath('Report turnaround dropped 50% (from 8 hours to 4 hours).').ok)
t('math mismatch pakde 35% 20->18', !checkBaselineMath('Resolution time down 35%, from about 20 days to about 18.').ok)
t('math no pair no error (percent jaisa hai waisa)', checkBaselineMath('Efficiency rose 40% through automation.').ok)
t('math pair bina claim no error', checkBaselineMath('Adoption moved from about 35% of teams to about 56%.').ok)
t('pair extract unit convert', (() => { const p = extractBaselinePair('fell 65%, from about 4 hours to about 85 minutes'); return p && p.before === 14400 && p.after === 5100 })())

// Percent-to-percent ambiguity (Haswanth type 68% -> 83%):
// bare 22% ambiguous (pp farak 15, relative 22 — reading paas),
// pp ya relative label saaf hai.
const haswanth = checkBaselineMath('Improving forecast accuracy by 22%, from about 68% to about 83% and bringing excess inventory down by 18%.')
t('haswanth bare 22% 68->83 ambiguous pakda', !haswanth.ok && haswanth.issues[0].kind === 'ambiguous_percent_pair')
t('haswanth fix pp bole', haswanth.issues[0].fix.includes('15 percentage points'))
t('haswanth fix relative option bole', haswanth.issues[0].fix.includes('22% relative'))
t('haswanth pp roop pass', checkBaselineMath('Improving forecast accuracy by 15 percentage points, from about 68% to about 83%.').ok)
t('haswanth relative label pass', checkBaselineMath('Improving forecast accuracy by 22% relative, from about 68% to about 83%.').ok)
t('pp galat claim pakda', !checkBaselineMath('Improving forecast accuracy by 20 percentage points, from about 68% to about 83%.').ok)
t('bare 15% 68->83 pp hint ke saath pakda', (() => { const r = checkBaselineMath('Improving forecast accuracy by 15%, from about 68% to about 83%.'); return !r.ok && r.issues[0].fix.includes('15 percentage points') })())
// Door wali reading false-positive nahi: 35->56 relative 60 vs
// 21pp, claim khud relative saaf karta hai.
t('adoption 60% 35%->56% door reading pass', checkBaselineMath('Adoption is up 60%, from about 35% of teams to about 56%.').ok)
t('fill rate 35% 60%->81% door reading pass', checkBaselineMath('Fill rate is up 35%, from about 60% to about 81%.').ok)

t('math pehla from data-source wala pair nahi nigalta', checkBaselineMath('Consolidate data from 6+ source systems into Snowflake. Tests cut data discrepancies by 40%, from about 50 a month to about 30.').ok)
t('math pehla from ke baad galat math phir bhi pakde', !checkBaselineMath('Consolidate data from 6+ source systems into Snowflake. Tests cut data discrepancies by 40%, from about 50 a month to about 45.').ok)
console.log(`baseline-metric tod-phod: ${pass}/${total} = ${Math.round((pass / total) * 100)}%`)
if (pass !== total) process.exit(1)

// Gate vyavhaar: cap budget + pattern (checkRewrite asal call).
import { checkRewrite } from '../agents/resume/validation/rewriteGuards.js'
const mk = (id, original, rewritten) => ({ bulletId: id, original, rewritten, isNewAdded: false })
const vagueBullets = [1,2,3,4,5].map((i) => mk('b'+i, `Efficiency rose ${30+i}% in area ${i} through automation work.`, `Efficiency rose ${30+i}% in area ${i} through automation work.`))
const capIssues = checkRewrite({ bullets: vagueBullets }).issues.filter((x) => x.type === 'vague_percent_baseline')
t('gate cap: 5 vague par sirf 3 review', capIssues.length === 3)
const withAdded = [...vagueBullets.slice(0,4), mk('b9', 'Cycle time cut 40% through automation.', 'Cycle time cut 40% — about 10 days before, about 6 now.')]
t('gate cap: 1 added baseline ke baad budget 2', checkRewrite({ bullets: withAdded }).issues.filter((x) => x.type === 'vague_percent_baseline').length === 2)
const patternBullets = [
  mk('p1', 'Errors cut 40%.', 'Errors cut 40%, from about 50 a month to about 30.'),
  mk('p2', 'Cycle cut 30%.', 'Cycle cut 30%, from about 10 days to about 7.'),
]
t('gate pattern: from-about do baar review', checkRewrite({ bullets: patternBullets }).issues.some((x) => x.type === 'baseline_pattern_repeat'))
const variedBullets = [
  mk('p1', 'Errors cut 40%.', 'Errors cut 40%, from about 50 a month to about 30.'),
  mk('p2', 'Cycle cut 30%.', 'Cycle cut 30% — about 10 days before, about 7 now.'),
]
t('gate pattern: ghumayi wording par review nahi', !checkRewrite({ bullets: variedBullets }).issues.some((x) => x.type === 'baseline_pattern_repeat'))
// Ghumayi wording par bhi math gate + detection lage (02:52).
t('varied before-now sahi math pass', checkBaselineMath('Release turnaround down 30% — a release that took about 10 days before, about 7 now.').ok)
t('varied before-now galat math pakda', !checkBaselineMath('Release turnaround down 30% — about 10 days before, about 5 now.').ok)
t('varied earlier-now sahi pass', checkBaselineMath('Discrepancies cut 40%: about 50 a month earlier, about 30 now.').ok)
t('varied down-to-from sahi pass', checkBaselineMath('Booking errors dropped by 20%, down to about 8 in every 100 bookings from about 10.').ok)
t('varied down-to-from galat pakda', !checkBaselineMath('Booking errors dropped by 20%, down to about 5 in every 100 bookings from about 10.').ok)
t('varied paren before-now pass', checkBaselineMath('Latency cut by 40% (about 2.5 seconds before, about 1.5 now).').ok)
t('varied now-against pass', checkBaselineMath('KPI cycle improved 15%; about 11 days now against about 13 earlier.').ok)
t('varied pair vague nahi', !detectVaguePercent('Efficiency rose 40% — about 10 days before, about 6 now.').vague)
console.log(`baseline-metric tod-phod final: ${pass}/${total} = ${Math.round((pass / total) * 100)}%`)
if (pass !== total) process.exit(1)
