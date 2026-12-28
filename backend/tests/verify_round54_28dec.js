// Round54 verify: confirmation array/object proof coercion, adminV2
// hex/display-array/fake-ATS, wireup crash/fake-date-rows, ghost
// identity coercion/crash, overview fake similarity/[object],
// errorTracking [object]/fake count/shape garbage
import assert from 'node:assert'
let n = 0; const ok = (c, m) => { assert(c, m); n++; console.log('ok', n, m) }
const cr = await import('../services/confirmationRecord.js')
ok(cr.normalizeSkillKey(['SQL', 'Python']) === '' && cr.normalizeSkillKey({ x: 1 }) === ''
  && cr.normalizeSkillKey(true) === '' && cr.normalizeSkillKey('Data-Visualization') === 'data visualization'
  && cr.isMarkedInProgress(['SQL (In-Progress)']) === false
  && cr.isMarkedInProgress('SQL (In-Progress)') === true,
  'confirmation skill-key array/object/true fake proof nahi, asal salamat')
ok(cr.keywordInText(['SQL'], 'I know SQL well') === false
  && cr.keywordInText('SQL', ['I know SQL']) === false
  && cr.keywordInText('SQL', 'I know SQL well') === true
  && cr.cleanSkillMention('SQL', 'No SQL experience') === false
  && cr.cleanSkillMention('SQL', 'Built SQL dashboards') === true
  && cr.stripSkillPhrase(['SQL dashboards'], 'SQL') === ''
  && cr.stripSkillPhrase('SQL dashboards weekly', 'SQL') === 'dashboards weekly',
  'confirmation keyword array-text/kw fake proof nahi, asal SQL salamat')
ok(cr.metricTokensIn(['cut 25%']).length === 0
  && cr.metricTokensIn('cut 25% weekly').join() === '25%'
  && cr.normalizeMetricKey(true) === '' && cr.normalizeMetricKey(['25%']) === ''
  && cr.normalizeMetricKey('twenty-five percent') === '25%'
  && [...cr.missingKeywordSetOf([{ x: 1 }, true, ['SQL'], { keyword: ['dbt'] }, 'Python'])].join() === 'python',
  'confirmation metric array/true fake nahi, asal 25%/Python salamat')
ok(cr.suggestedMetricsOf({ original: 'Built dashboards weekly',
    rewritten: ['Built dashboards cutting effort by 25% weekly'],
    addedMetrics: [true, { x: 1 }, ['10%'], '25%'] }).join() === '25%'
  && cr.wovenMissingSkillsOf({ rewritten: 'Built SQL dashboards', original: 'Built dashboards',
    wovenMissingSkills: [['dbt'], { x: 1 }, 'HEDIS'], addedKeywords: [true] },
    'SQL').join() === 'HEDIS',
  'confirmation suggested/woven garbage fake claim nahi, asal salamat')
const av = await import('../services/adminV2View.js')
ok(av.numberOrNullOf('0x10') === null && av.numberOrNullOf('1e3') === null
  && av.numberOrNullOf(['90']) === null && av.numberOrNullOf('88%') === 88
  && av.clampScore100Of('0x10') === null && av.clampScore100Of(150) === 100,
  'adminV2 hex/exp score fake nahi, asal 88%/clamp salamat')
ok(av.displayTextOf(['9876543210']) === '' && av.displayTextOf(['SQL', 'Python']) === ''
  && av.displayTextOf('Data Analyst') === 'Data Analyst'
  && av.displayTextOf({ name: 'Phase 2' }) === 'Phase 2',
  'adminV2 display array-join fake phone/title nahi, asal salamat')
ok(av.atsMatchPctOf({ matched: ['SQL'], missing: true }) === null
  && av.atsMatchPctOf({ matched: [true, { x: 1 }, ['SQL']], missing: [] }) === null
  && av.atsMatchPctOf({ matched: ['SQL', 'Python'], missing: ['Tableau'] }) === 67
  && av.atsMatchPctOf({ matchedKeywords: [{ keyword: 'SQL' }],
    missingKeywords: [{ keyword: 'Tableau' }, { keyword: 'dbt' }] }) === 33,
  'adminV2 ATS garbage denominator 100% fake nahi, asal 67/33 salamat')
const wg = await import('../services/wireupGuards.js')
ok(wg.sanitizeText(['<b>SQL</b>']) === '' && wg.decodeEntities(['&amp;']) === ''
  && wg.sanitizeText('<b>SQL</b> dashboards') === 'SQL dashboards'
  && wg.decodeEntities('&amp;') === '&',
  'wireup sanitize/decode array fake text nahi, asal salamat')
ok(wg.validateDateRange(['Jan 2024 - Present'], { x: 1 }).ok === false
  && wg.validateDateRange('Jan 2024 - Present', { x: 1 }).ok === true
  && wg.parseDateTokenSafe(['2024-01']).ok === false
  && wg.auditResumeDates({ experience: 'abc' }).rows.length === 0
  && wg.auditResumeDates({ experiences: [{ company: 'Acme', dates: 'Jan 2024 - Present' }] })
    .rows[0].company === 'Acme',
  'wireup date garbage crash/fake-rows nahi, asal range salamat')
const cap = wg.capForPlanner('abc', { jdLabels: 'SQL', cap: 'x' })
const cap2 = wg.capForPlanner(
  [{ text: 'Built SQL dashboards weekly', isCurrentRole: true }, { text: 'Wrote reports' }],
  { jdLabels: ['SQL', { x: 1 }], cap: 1 })
ok(cap.plannerBullets.length === 0 && cap.totalBullets === 0
  && cap2.plannerBullets.length === 1
  && cap2.plannerBullets[0].text.includes('SQL'),
  'wireup capForPlanner string crash nahi, asal SQL bullet salamat')
const gl = await import('../services/ghostLeads.js')
ok(gl.stepOrder(['report']) === 0 && gl.stepOrder('report') === 15
  && gl.dropOffStepLabel({ currentStep: ['3'], currentStepLabel: { x: 1 } }) === 'Unknown step'
  && gl.dropOffStepLabel({ currentStep: 3, currentStepLabel: 'WhatsApp number' })
    === 'Step 3/11 — WhatsApp number',
  'ghost step array fake order/label nahi, asal salamat')
const idx = gl.buildConvertedIndex('abc', [{ email: ['a@b.com'], linkedinUrl: ['linkedin.com/in/x'] },
  { email: 'real@b.com' }])
ok(idx.emails.has('real@b.com') && !idx.emails.has('a@b.com')
  && gl.filterTrueGhosts('abc', idx).length === 0
  && gl.filterTrueGhosts([{ abandonedDraft: { email: 'real@b.com' } },
    { abandonedDraft: { email: 'ghost@b.com' } }], idx).length === 1
  && gl.isConvertedGhost({ abandonedDraft: { email: ['real@b.com'] } }, idx) === false,
  'ghost identity array/crash fake converted nahi, asal ghost salamat')
const ov = await import('../services/overviewRepeatGate27Dec.js')
ok(ov.textSimilarity(['apply on company sites today now'], ['apply on company sites today now']) === 0
  && ov.textSimilarity('apply on company sites today now', 'apply on company sites today now') === 1
  && ov.triedConceptsOf({ x: 1 }).freeText.length === 0
  && ov.triedConceptsOf(['Other: paid a consultancy']).freeText.join() === 'paid a consultancy'
  && ov.checkOverviewRepetition({ priorityActions: 'abc' }).cardCount === 0,
  'overview array similarity/[object] fake nahi, asal salamat')
const et = await import('../services/errorTracking.js')
ok(et.sanitizeText(['boom']) === '' && et.sanitizeText({ x: 1 }) === ''
  && et.sanitizeText('failed for a@b.com') === 'failed for [email]'
  && et.normalizeErrorInput({ step: ['upload'], code: { x: 1 }, message: ['boom'] }).code === 'UNSPECIFIED'
  && et.normalizeErrorInput({ step: 'coupon', code: 'COUPON_INVALID', message: 'bad code' }).step === 'coupon',
  'errorTracking [object]/array DB nahi, asal redaction salamat')
ok(et.nextAffectedState('abc', ['5'], { x: 1 }).affectedCandidateCount === 0
  && et.nextAffectedState(['u1'], 1, 'u2').affectedCandidateCount === 2
  && et.nextAffectedState(['u1'], 1, 'u1').affectedCandidateCount === 1,
  'errorTracking affected garbage fake count/id nahi, asal salamat')
const shaped = et.shapeError({ step: ['x'], count: '0x10', createdAt: ['2026'] })
ok(shaped.id === null && shaped.step === 'other' && shaped.count === 0
  && et.shapeError({ _id: 'abc123', step: 'coupon', code: 'COUPON_INVALID',
    count: 3, status: 'open' }).count === 3,
  'errorTracking shape undefined/array/hex admin nahi, asal salamat')
console.log(`ROUND54 ${n}/${n} PASS`)
