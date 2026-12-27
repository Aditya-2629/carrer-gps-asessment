// Dictionary-first pattern tests — 26 Dec 2026 evening, 0 paid.
// Run: node tests/verify_dictionary_26dec.js
import { repairTenseBullet, buildSpecificInstructions, DEFECT_CLASSES, classShares, VERB_DICTIONARY }
  from '../agents/resume/validation/dictionaryRepair.js'
import { buildRetryInstructions } from '../agents/resume/validation/writerRetry.js'
import { deterministicRepairs } from '../agents/resume/validation/gateRepairLoop.js'

let pass = 0, fail = 0
const check = (name, cond) => { if (cond) { pass++; console.log('PASS', name) }
  else { fail++; console.log('FAIL', name) } }

check('irregular opener+mid', repairTenseBullet(
  'Build dashboards and run queries, then lead reviews.', { current: false }).text
  === 'Built dashboards and ran queries, then led reviews.')
check('invariant cut/set unchanged past', repairTenseBullet(
  'Cut duplicate records and set refresh schedules.', { current: false }).text
  === 'Cut duplicate records and set refresh schedules.')
check('malformed builded/writed fixed via dictionary', repairTenseBullet(
  'Builded dashboards and writed reports.', { current: false }).text
  === 'Built dashboards and wrote reports.')
check('never blind +ed: unknown verb untouched + flagged', (() => {
  const r = repairTenseBullet('Zorps dashboards daily.', { current: false })
  return r.text === 'Zorps dashboards daily.' && r.unknown.includes('Zorps') })())
check('infinitive chain stays present', repairTenseBullet(
  'Built pipelines to extract, clean and reconcile claims data.', { current: false }).text
  === 'Built pipelines to extract, clean and reconcile claims data.')
check('current role present3', repairTenseBullet(
  'Built dashboards and ran queries.', { current: true }).text
  === 'Builds dashboards and runs queries.')
check('dictionary size >120 verbs', Object.keys(VERB_DICTIONARY).length > 120)
check('registry covers 77 checks + live classes', DEFECT_CLASSES.length === 84
  && [1, 39, 77, 107].every((n) => DEFECT_CLASSES.some((d) => d.n === n)))
const shares = classShares()
check('class shares sum 100%', Math.abs(shares.pct.a + shares.pct.b + shares.pct.c - 100) < 0.2)

const resume = { headline: 'Analyst', claimableYears: 4, addedMetricMeta: [],
  roles: [{ title: 'Analyst', company: 'Co', dates: 'Jan 2020 - Dec 2022',
    bullets: ['Zorps dashboards for managers.', 'Improved reporting by 20% for the team.'] }] }
const spec = buildSpecificInstructions(
  [{ check: '39 mid-bullet tense', detail: '1 flag' },
   { check: '5 percent scope', detail: '0/1' },
   { check: '68 date sanity (future/missing/reversed)', detail: 'x' },
   { check: '99 unknown defect', detail: 'y' }], resume)
check('critic tense fallback names exact bullet+word, word-only return',
  spec.instructions.some((l) => l.includes('[0_0]') && l.includes('"Zorps"')
    && l.includes('CRITIC TENSE FALLBACK') && l.includes('ENDED')
    && l.includes('replacement') && l.includes('do not return or rewrite the bullet')))
check('percent specific names exact bullet', spec.instructions.some((l) => l.includes('[0_1]')))
check('class-c blocked not sent to writer', spec.blocked.some((l) => l.includes('BLOCK/ADMIN'))
  && !spec.instructions.some((l) => l.includes('date sanity')))
check('unmapped blocked, no generic retry', spec.blocked.some((l) => l.includes('no generic retry')))

const instr = buildRetryInstructions([{ check: '3 tense', detail: '1' }], resume)
check('retry builder specific-only header', instr.includes('SPECIFIC FIX ONLY')
  && !/Tense: current role present tense/.test(instr))

const repaired = deterministicRepairs({ roles: [
  { title: 'A', company: 'OldCo', dates: 'Jan 2019 - Dec 2021',
    bullets: ['Build reports and run checks.', 'Zorps data daily.'] },
  { title: 'A', company: 'NowCo', dates: 'Jan 2022 - Present',
    bullets: ['Reduced manual work 30% for analysts.'] }],
  projects: [], skillsLines: [{ category: 'Tools', names: ['SQL'] }] }, [])
check('ended role dictionary tense', repaired.resume.roles[0].bullets[0] === 'Built reports and ran checks.')
check('unknown verb recorded untouched', repaired.resume.roles[0].bullets[1] === 'Zorps data daily.'
  && repaired.unknownVerbs.some((u) => u.word === 'Zorps'))
check('current finished past not converted', repaired.resume.roles[1].bullets[0]
  === 'Reduced manual work 30% for analysts.')

console.log(`\n${pass}/${pass + fail} pass`)
process.exit(fail ? 1 : 0)
