// Lane A ship-gate replay, verify10 (28 Dec 2026), zero paid, stub only.
// Ship gate blocked on exactly two quality-lane checks:
//  44 skills duplicates/orphan lines — "Programming: Data Structures"
//     TRUE presentation fault, claimed skill must stay in the wall.
//     Root cause: wall cleanup only merged generic Skills/Tools lines;
//     gate-loop repair only dropped EMPTY lines despite its comment.
//  53 summary sentence repeat — sentences [0,1] coeff 0.43, shared
//     senior/full/stack/software/developer/react. TRUE in the audited
//     code summary (title restated as "domain"), FALSE in the shipped
//     writer summary (its separate 53 sub-fault is unbacked AWS/AI,
//     not this lane's repeat). No deterministic repeat repair existed.
// Fix: mergeOrphanSkillLines + repairSummarySentenceRepeat in
// codeEnforcement, wired into enforceAll + gate-loop deterministic
// repairs; buildCodeSummary never restates a title-like domain;
// quality-lane blockReasons/gatePass describe the FINAL gate.
import fs from 'node:fs'
import { auditChecklist } from '../agents/resume/validation/checklistAudit.js'
import { mergeOrphanSkillLines, repairSummarySentenceRepeat,
  summaryRepeatPairs, buildCodeSummary, enforceAll }
  from '../agents/resume/validation/codeEnforcement.js'
import { deterministicRepairs, runGateRepairLoopSync }
  from '../agents/resume/validation/gateRepairLoop.js'
import { composeBlockReasons }
  from '../agents/resume/validation/qualityLanes.js'

let pass = 0, total = 0
const ck = (n, c) => { total++; if (c) { pass++; console.log('PASS', n) } else console.log('FAIL', n) }
const reportPath = '/home/hatch/workspace/your_files/alekya-gptoss-verify10-28dec/report.json'

if (fs.existsSync(reportPath)) {
  const d = JSON.parse(fs.readFileSync(reportPath, 'utf8'))
  const bullets = d.allBulletRewrites.map((b) => ({
    rewritten: b.rewritten, section: b.section }))
  const skillsLines = Object.entries(d.categorizedSkills)
    .map(([category, names]) => ({ category, names: [...names] }))
  const shipped = d.resume_agent.summaryOptimization.shippedSummary
  const before = auditChecklist(bullets, { summary: shipped, skillsLines,
    wallSkills: Object.values(d.categorizedSkills).flat() })
  ck('verify10 replay: check44 orphan is Programming: Data Structures',
    JSON.stringify(before.skillsDuplicates.orphanLines)
      === JSON.stringify(['Programming: Data Structures']))
  ck('verify10 replay: shipped summary has NO sentence repeat (53 repeat false there)',
    summaryRepeatPairs(shipped).pairs.length === 0)
  ck('verify10 replay: shipped 53 remainder is unbacked AWS/AI only (not claimed fixed)',
    JSON.stringify(before.summarySentenceRepeat.unbackedSummaryTerms)
      === JSON.stringify(['AWS', 'AI']))

  const { lines, merged } = mergeOrphanSkillLines(skillsLines)
  const names = lines.flatMap((l) => l.names)
  ck('check44: Data Structures stays in wall, orphan category gone',
    names.includes('Data Structures')
    && !lines.some((l) => l.category === 'Programming'))
  ck('check44: every claimed skill preserved (106 unique, none lost)',
    new Set(names.map((n) => n.toLowerCase())).size === 106
    && Object.values(d.categorizedSkills).flat()
      .every((n) => names.includes(n)))
  ck('check44: merged into Backend (affinity), recorded honestly',
    merged.length === 1 && merged[0].from === 'Programming'
    && merged[0].to === 'Backend'
    && lines.find((l) => l.category === 'Backend').names.includes('Data Structures'))
  const after = auditChecklist(bullets, { summary: shipped, skillsLines: lines })
  ck('check44: audit passes after merge', after.skillsDuplicates.status === 'pass')

  // Full gate-loop replay on verify10 final text: writer summary in,
  // title-like domainLabel (the verify10 condition) for code rebuild.
  const roles = [1, 2, 3].map((n) => ({
    title: 'Senior Full Stack Software Developer',
    company: ['Collabera / Bank of America', 'It America / Abbott Laboratories',
      'Capgemini Technology Services'][n - 1],
    dates: n === 1 ? 'April 2025 - Present' : `${2025 - n} - ${2026 - n}`,
    bullets: d.allBulletRewrites
      .filter((b) => b.bulletId.startsWith(`exp_00${n}`)).map((b) => b.rewritten),
  }))
  const projects = [{ title: 'Projects', bullets: d.allBulletRewrites
    .filter((b) => b.section === 'projects').map((b) => b.rewritten) }]
  const loop = runGateRepairLoopSync({
    name: 'Alekya Maddu', headline: 'Senior Full Stack Software Developer',
    summary: shipped, roles, projects, skillsLines,
    inputSkillsLines: skillsLines, addedCount: 0, addedCurrentCount: 0,
  }, { maxWriterCalls: 0,
    enforceOpts: { domainLabel: 'Senior Full Stack Software Developer' } })
  const blockChecks = loop.blockReasons.map((r) => r.check)
  console.log('  gate-loop remaining blocks:', JSON.stringify(blockChecks))
  console.log('  gate-loop summary:', loop.resume.summary)
  ck('gate loop replay: check44 no longer blocks',
    !blockChecks.some((c) => c.startsWith('44 ')))
  ck('gate loop replay: check53 repeat no longer blocks',
    !blockChecks.some((c) => c.startsWith('53 '))
    && summaryRepeatPairs(loop.resume.summary).pairs.length === 0)
  ck('gate loop replay: wall intact incl. Data Structures',
    loop.resume.skillsLines.flatMap((l) => l.names).includes('Data Structures')
    && loop.resume.skillsLines.every((l) => l.names.length >= 2))
} else {
  console.log('SKIP verify10 replay: report.json not present')
}

// --- check53: exact verify10 shape (title restated as domain) ---
const repeatSummary = 'Senior Full Stack Software Developer with 6 years of experience who remediated WCAG gaps across 50+ pages with React. Domain focus is Senior Full Stack Software Developer; core tools include React, TypeScript, Next.js. Currently working at Collabera.'
ck('check53 fixture really repeats (coeff>=0.32, shared>=4)',
  summaryRepeatPairs(repeatSummary).pairs.length === 1)
const rep = repairSummarySentenceRepeat(repeatSummary)
ck('check53 repair: repeat gone, tools + facts preserved',
  rep.remainingPairs.length === 0
  && rep.summary.includes('Core tools include React, TypeScript, Next.js')
  && rep.summary.includes('50+ pages') && rep.summary.includes('6 years')
  && !rep.summary.includes('Domain focus is Senior'))
for (const lead of ['Background in Senior Full Stack Software Developer, working with React and TypeScript.',
  'Work spans Senior Full Stack Software Developer, with day-to-day delivery in React and TypeScript.']) {
  const s = `Senior Full Stack Software Developer with 6 years who cut latency 40% with React services. ${lead} Currently at Collabera.`
  const r = repairSummarySentenceRepeat(s)
  ck(`check53 repair variant: ${lead.split(' ')[0]} clause stripped cleanly`,
    r.remainingPairs.length === 0 && r.summary.includes('React and TypeScript')
    && !/Domain focus|Background in Senior|Work spans Senior/.test(r.summary))
}
// Code summary with title-like domain never generates the repeat.
const codeSummary = buildCodeSummary({
  headline: 'Senior Full Stack Software Developer',
  roles: [{ title: 'Senior Full Stack Software Developer',
    company: 'Collabera / Bank of America', dates: 'April 2025 - Present',
    bullets: ['Remediated WCAG 2.1 AA gaps across 50+ legacy JSP pages in HR Connect, sustaining 95%+ Lighthouse scores with React.',
      'Built Highcharts dashboards for 100,000+ employees tracking pay and retirement savings.'] }],
  skillsLines: [{ category: 'Frontend', names: ['React', 'TypeScript', 'Next.js'] }],
}, { claimableYears: 6, domainLabel: 'Senior Full Stack Software Developer' })
console.log('  code summary:', codeSummary)
ck('buildCodeSummary: title-like domain not restated, no repeat pair',
  !codeSummary.includes('Domain focus is Senior')
  && summaryRepeatPairs(codeSummary).pairs.length === 0)
const domainSummary = buildCodeSummary({
  headline: 'Data Analyst',
  roles: [{ title: 'Data Analyst', company: 'Acme', dates: '2022 - Present',
    bullets: ['Built SQL dashboards covering 40 reports, cutting refresh time by 30% for finance teams.'] }],
  skillsLines: [{ category: 'Data', names: ['SQL', 'Python', 'Tableau'] }],
}, { claimableYears: 4, domainLabel: 'banking and healthcare' })
ck('buildCodeSummary: real domain still stated (no over-strip)',
  domainSummary.includes('banking and healthcare')
  && summaryRepeatPairs(domainSummary).pairs.length === 0)
// True near-copy with a unique number: repair must not guess/drop it.
const trueRepeat = 'Senior developer who built React dashboards for banking clients, cutting load time by 40% across 50 pages. Senior developer who built React dashboards for banking clients, cutting load time by 40% across 50 pages and 900 users.'
const tr = repairSummarySentenceRepeat(trueRepeat)
ck('check53 true near-copy with unique number stays flagged (no silent drop)',
  tr.remainingPairs.length > 0 && tr.summary.includes('900 users'))

// --- check44 edges ---
ck('orphan: 1-skill wall alone stays honest (nothing invented)',
  mergeOrphanSkillLines([{ category: 'Programming', names: ['Data Structures'] }])
    .lines.length === 1)
const allSingle = mergeOrphanSkillLines([
  { category: 'Frontend', names: ['React'] },
  { category: 'Backend', names: ['Java'] },
  { category: 'Data', names: ['SQL'] }])
ck('orphan: all-single wall folds, all names preserved',
  allSingle.lines.length === 1
  && allSingle.lines[0].names.join(',') === 'React,Java,SQL')
const dupOrphan = mergeOrphanSkillLines([
  { category: 'Backend', names: ['Java', 'SQL'] },
  { category: 'Programming', names: ['Java'] }])
ck('orphan: duplicate copy dropped, unique skill kept once',
  dupOrphan.lines.length === 1
  && dupOrphan.lines[0].names.filter((n) => n === 'Java').length === 1)
const det = deterministicRepairs({
  summary: repeatSummary,
  roles: [{ company: 'A', dates: '2022 - 2025', bullets: ['Built React apps.'] }],
  projects: [],
  skillsLines: [{ category: 'Backend', names: ['Java', 'Spring Boot'] },
    { category: 'Programming', names: ['Data Structures'] }],
}, [{ check: '44 skills duplicates/orphan lines' },
  { check: '53 summary sentence repeat/unbacked' }])
ck('deterministicRepairs: both 44 and 53 repaired in-loop',
  det.resume.skillsLines.every((l) => l.names.length >= 2)
  && det.resume.skillsLines.flatMap((l) => l.names).includes('Data Structures')
  && summaryRepeatPairs(det.resume.summary).pairs.length === 0
  && det.applied.some((a) => a.startsWith('orphan-skill-line-merged:Programming->Backend'))
  && det.applied.some((a) => a.startsWith('summary-sentence-repeat-repaired')))
const enf = enforceAll({
  summary: 'Senior Full Stack Software Developer with 6 years who cut latency 40% with React services for banking clients.',
  headline: 'Senior Full Stack Software Developer',
  roles: [{ title: 'Senior Full Stack Software Developer', company: 'A',
    dates: '2022 - Present', bullets: ['Built React services cutting latency by 40%.'] }],
  projects: [],
  skillsLines: [{ category: 'Backend', names: ['Java', 'Spring Boot'] }],
  inputSkillsLines: [{ category: 'Programming', names: ['Data Structures'] }],
}, { domainLabel: 'Senior Full Stack Software Developer' })
ck('enforceAll: union-created orphan merged same pass, skill kept',
  enf.resume.skillsLines.flatMap((l) => l.names).includes('Data Structures')
  && enf.resume.skillsLines.every((l) => l.names.length >= 2))

// --- blockReasons describe final gate, loop-only blocks carry over ---
ck('composeBlockReasons: final fail replaces stale loop checklist fail',
  JSON.stringify(composeBlockReasons(
    { blockReasons: [{ check: '53 summary sentence repeat/unbacked' }] },
    { pass: false, fails: [{ check: '44 skills duplicates/orphan lines' }] })
    .map((r) => r.check)) === JSON.stringify(['44 skills duplicates/orphan lines']))
ck('composeBlockReasons: critic-tense block survives a passing final gate',
  composeBlockReasons(
    { blockReasons: [{ check: 'critic-tense-fallback' }] },
    { pass: true, fails: [] }).length === 1)
ck('composeBlockReasons: clean final + clean loop = no reasons',
  composeBlockReasons({ blockReasons: [] }, { pass: true, fails: [] }).length === 0)

console.log(`\n${pass}/${total} passed`)
process.exit(pass === total ? 0 : 1)
