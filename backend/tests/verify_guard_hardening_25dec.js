// Guard hardening tests — 25 Dec 2026. Zero paid calls.
import assert from 'node:assert'
import { dedupeSkillsWall, repairGuardErrors, computeShipGate } from '../agents/resume/validation/guardHardening.js'
import { checkBulletTense, checkRewrite } from '../agents/resume/validation/rewriteGuards.js'
import { buildFallbackDiagnosis, applyDynamicDiagnosisToReport } from '../services/dynamicDiagnosis/dynamicDiagnosisDirect.js'
import { judgeDiagnosis } from '../services/dynamicDiagnosis/diagnosisJudge.js'
import { buildPrepBrief } from '../services/prepBrief.js'

let pass = 0, fail = 0
const t = (name, fn) => { try { fn(); pass++; console.log('PASS', name) } catch (e) { fail++; console.log('FAIL', name, e.message) } }

t('tense acronym SIT not flagged (Alekya live)', () => {
  const issues = checkBulletTense('Managed DEV, SIT and UAT releases with Git in a 3-person team, contributing to a 30% reduction.', 'past', 'b7')
  assert.equal(issues.filter(i => i.type === 'tense').length, 0, JSON.stringify(issues))
})
t('tense real present secondary still flagged', () => {
  const issues = checkBulletTense('Built dashboards and manages weekly reporting for stakeholders.', 'past', 'b1')
  assert.ok(issues.some(i => i.type === 'tense'))
})
t('duplicate skill deduped, unique wall preserved', () => {
  const { categorizedSkills, removed } = dedupeSkillsWall({ Core: ['SQL', 'Prompt Engineering'], Tools: ['prompt engineering', 'Tableau'] })
  assert.deepEqual(removed, ['prompt engineering'])
  assert.equal(Object.values(categorizedSkills).flat().length, 3)
})
t('Sahil dropped 22% restored from original', () => {
  const items = [{ bulletId: 'b11', section: 'experience', company: 'Optum', isCurrentRole: false,
    text: 'Built Power BI dashboards with DAX, improving decision-making efficiency by 22%.' }]
  const { bullets, repairs } = repairGuardErrors([{ bulletId: 'b11', original: items[0].text,
    rewritten: 'Built Power BI dashboards with DAX and data models to track claims ratios.', addedMetrics: [] }], items)
  assert.ok(bullets[0].rewritten.includes('22%'))
  assert.ok(repairs.some(r => r.kind === 'dropped_original_number_restored'))
})
t('dropped original + suggested metric both kept (USP up)', () => {
  const items = [{ bulletId: 'b1', section: 'experience', company: 'X', isCurrentRole: false,
    text: 'Cut audit errors by 35% with Python reports.' }]
  const { bullets } = repairGuardErrors([{ bulletId: 'b1', original: items[0].text,
    rewritten: 'Automated Python reports for 12 teams.', addedMetrics: ['12 teams'] }], items)
  assert.ok(bullets[0].rewritten.includes('35%') && bullets[0].rewritten.includes('12 teams'))
})
t('Sanjana unflagged 60 declared suggested_unverified', () => {
  const items = [{ bulletId: 'b10', section: 'experience', company: 'Y', isCurrentRole: true,
    text: 'Developed Power BI dashboards to track healthcare KPIs.' }]
  const { bullets, repairs } = repairGuardErrors([{ bulletId: 'b10', isCurrentRole: true, original: items[0].text,
    rewritten: 'Developed Power BI dashboards to track healthcare KPIs for 60 business users.', addedMetrics: [] }], items)
  assert.ok(bullets[0].addedMetrics.some(m => m.includes('60')))
  assert.equal(bullets[0].metricStatus, 'suggested_unverified')
  assert.ok(bullets[0].metricBasis.includes('60'))
  assert.ok(repairs.some(r => r.kind === 'unflagged_number_declared'))
})
t('missing bullets restored, unknown split dropped', () => {
  const items = [
    { bulletId: 'b1', section: 'experience', company: 'X', text: 'Built SQL reports for claims.' },
    { bulletId: 'b2', section: 'experience', company: 'X', text: 'Built Tableau views for renewals.' },
  ]
  const { bullets } = repairGuardErrors([
    { bulletId: 'b1', original: items[0].text, rewritten: items[0].text, addedMetrics: [] },
    { bulletId: 'b1_split', original: '', rewritten: 'Invented split bullet text here.', addedMetrics: [] },
  ], items)
  assert.deepEqual(bullets.map(b => b.bulletId), ['b1', 'b2'])
  assert.equal(bullets[1].restoredOriginal, true)
})
t('qualifier approximately 95% restored', () => {
  const items = [{ bulletId: 'b20', section: 'experience', company: 'Z', text: 'Validated data with approximately 95% accuracy.' }]
  const { bullets } = repairGuardErrors([{ bulletId: 'b20', original: items[0].text,
    rewritten: 'Validated health insurance data.', addedMetrics: [] }], items)
  assert.ok(/approximately 95%/.test(bullets[0].rewritten))
})
t('fallback diagnosis clean English, no Hinglish', () => {
  const fb = buildFallbackDiagnosis({ funnel: { applications90d: 200, recruiterScreens90d: 2 },
    targetRole: 'Data Analyst', resume: { keywordAlignment: { missingFromResume: ['Snowflake'] } }, answers: {} })
  const all = JSON.stringify(fb)
  assert.ok(!/nahi kar payi|is run mein|asal cause/.test(all))
  assert.ok(fb.bottleneck.summary.includes('labelled fallback'))
})
t('judge rejects Hinglish candidate text', () => {
  const dossier = { evidence: [{ id: 'E1', source: 'funnel' }, { id: 'E2', source: 'resume' }, { id: 'E3', source: 'answers' }],
    funnel: {}, linkedin: { dataAvailable: true }, resume: { dataAvailable: true } }
  const d = { bottleneck: { title: 'Screening leak for Data Analyst', stage: 'screening',
      summary: 'Dynamic diagnosis is run mein quality judge pass nahi kar payi.' },
    primaryCause: { statement: 'x', mechanism: 'y', evidenceRefs: ['E1', 'E2'], confidence: 'low', confidenceReason: 'z' },
    alternativeCause: { statement: 'a', evidenceRefs: ['E3'], whyLessLikely: 'b', whatWouldConfirm: 'c' },
    unknowns: ['u'], commentResponse: '',
    playbookFit: { usedSituationIds: [], rejectedSituationIds: [], note: 'none' },
    firstTest: { action: 'Apply to 10 roles', timeframeDays: 7, successSignal: 's', failureSignal: 'f' } }
  const j = judgeDiagnosis({ diagnosis: d, dossier })
  assert.ok(j.flags.some(f => /Hinglish/.test(f)), JSON.stringify(j.flags))
})
t('prep thin enriched from own claims, metric count unchanged', () => {
  const resume = { bullets: Array.from({ length: 8 }, (_, i) => ({
    bulletId: `b${i}`, company: 'Optum', section: 'experience',
    original: `Built Power BI dashboards improving reporting efficiency by ${20 + i}% for claims teams.`,
    rewritten: `Built Power BI dashboards improving reporting efficiency by ${20 + i}% for claims teams.`,
    addedMetrics: [], addedKeywords: ['Power BI'],
  })) }
  const brief = buildPrepBrief({ name: 'Sahil', targetRole: 'Healthcare BA',
    cards: [{ id: 'M-01', kind: 'suggested_finding', metric: 'finding', basis: 'b', defence: 'd',
      swapInstruction: 's', verifyInstruction: 'v', interviewQuestion: 'q?', suggested: 'x', original: 'y' }],
    resume })
  assert.ok(brief.claims.length >= 5, `claims=${brief.claims.length}`)
  assert.ok(brief.claims.some(c => c.kind === 'original_claim'))
  assert.equal(brief.metricCount, 0)
  assert.ok(brief.markdown.includes('YOUR OWN CLAIM'))
})
t('ship gate: diagnosis reject flags only, safety holds resume, clean clear', () => {
  // Repair-weightage (28 Dec Lane C): diagnosis fallback is a small
  // fault — report/resume/prep ship flagged, never blocked.
  const diag = computeShipGate({ diagnosisStatus: 'JUDGE_REJECTED' })
  assert.equal(diag.flagged, true)
  assert.equal(diag.blocked, false)
  assert.equal(diag.reportShips, true)
  assert.equal(computeShipGate({ codeErrors: [{ type: 'dropped_number' }] }).blocked, true)
  assert.equal(computeShipGate({ diagnosisStatus: 'SUCCESS', codeErrors: [] }).blocked, false)
})
t('checkRewrite clean after repair (Sahil shape)', () => {
  const items = [{ bulletId: 'b11', section: 'experience', company: 'Optum', isCurrentRole: false,
    text: 'Built Power BI dashboards with DAX, improving decision-making efficiency by 22%.' }]
  const { bullets } = repairGuardErrors([{ bulletId: 'b11', section: 'experience', company: 'Optum',
    original: items[0].text, rewritten: 'Built Power BI dashboards with DAX to track claims ratios.',
    addedMetrics: [] }], items)
  const checks = checkRewrite({ bullets, summary: '', originalSummary: '',
    knownBulletIds: ['b11'], existingSkills: [], targetSkills: [] })
  assert.equal(checks.errors.filter(e => e.type === 'dropped_number').length, 0, JSON.stringify(checks.errors))
})

console.log(`\n${pass}/${pass + fail} PASS`)
process.exit(fail ? 1 : 0)
