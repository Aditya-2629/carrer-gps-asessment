// Summary rebuild-ship lane B (28 Dec 2026, verify3 fault): when the
// summary rewrite fails or the gate verdict is needs_rewrite, the
// deterministic rebuild from original facts ships — never the
// original as-is (first-person/thin). Original ships only when a
// rebuild is impossible, with an admin flag. Zero paid: stubs only.
// Run: node backend/tests/verify_summary_rebuild_ship_28dec.js
import { repairSummaryCoverage, resolveSummaryShip,
  buildDeterministicSummaryRebuild, capSummaryWords }
  from '../agents/resume/synthesis/summaryCritic27Dec.js'
import { resolveSummaryShip as resolveViaGate }
  from '../services/synthesisSummaryGate27Dec.js'

let pass = 0, total = 0
const ck = (name, cond) => { total++; if (cond) { pass++; console.log('PASS', name) } else console.log('FAIL', name) }
const words = (t) => t.trim().split(/\s+/).filter(Boolean).length
const noI = (t) => !/\bI\b|\bmy\b|\bme\b/i.test(t)

const originalSummary = 'I am a data analyst with experience in finance reporting. I built dashboards in SQL and Tableau for my team and I cut reporting time by 30% for finance stakeholders across regions. I also automated reconciliation work in Python for the monthly close.'
const factBullets = [
  'Cut reporting time by 30% using SQL and Tableau dashboards for finance stakeholders across regions.',
  'Automated weekly reconciliation for 40,000 records using Python and SQL, replacing manual spreadsheet checks.',
  'Built variance reports in Tableau for monthly close reviews with finance leaders in three regions.',
]
const args = { bullets: factBullets, factBullets,
  skills: ['SQL', 'Tableau', 'Python'], targetRole: 'Data Analyst',
  domainWords: ['finance'], voice: 'no-i', originalSummary }

// 1. needs_rewrite verdict + original as candidate => rebuild ships.
const needs = resolveSummaryShip({ summary: originalSummary,
  status: 'needs_rewrite', ...args })
ck('1 needs_rewrite ships deterministic rebuild, not original',
  needs.source === 'deterministic-rebuild' && needs.summary !== originalSummary)
ck('1 rebuild is no-I, no garble fragment, word cap respected',
  noI(needs.summary) && !/Scope:/.test(needs.summary)
  && words(needs.summary) <= 75)
ck('1 rebuild covers top metric + proven skills from fact bullets',
  needs.summary.includes('30%') && needs.summary.includes('SQL')
  && needs.summary.includes('Tableau'))
ck('1 rebuild carries no admin flag (rebuild was possible)',
  needs.adminFlags.length === 0 && needs.originalShipped === false)

// 2. Failing rewrite (empty + failure flag / degraded status) => rebuild.
const failed = resolveSummaryShip({ summary: '', rewriteFailed: true, ...args })
ck('2 failing rewrite ships rebuild', failed.source === 'deterministic-rebuild'
  && noI(failed.summary) && failed.summary.includes('30%'))
const degraded = resolveSummaryShip({ summary: originalSummary,
  status: 'writer_degraded_original_fallback', ...args })
ck('2 degraded-original-fallback status ships rebuild',
  degraded.source === 'deterministic-rebuild' && noI(degraded.summary))

// 3. Good distinct rewrite ships untouched, even under the hardcoded
// needs_rewrite status reportGeneration sets on success.
const good = 'Data analyst who cut finance reporting time by 30% with SQL and Tableau dashboards used by regional stakeholders every week. Automates reconciliation of 40,000 records in Python and SQL, replacing manual spreadsheet checks across the finance team during monthly close.'
const goodShip = resolveSummaryShip({ summary: good, status: 'needs_rewrite', ...args })
ck('3 good rewrite untouched (exact text, source rewrite)',
  goodShip.summary === good && goodShip.source === 'rewrite'
  && goodShip.changed === false && goodShip.adminFlags.length === 0)

// 4. Default path: repairSummaryCoverage itself (the ship-gate
// consumer in fullResumeRewrite / gateRepairLoop) rebuilds an
// unrewritten summary with no new wiring, voice defaulting to no-I.
const { voice: _v, ...noVoiceArgs } = args
const direct = repairSummaryCoverage({ summary: originalSummary, ...noVoiceArgs })
ck('4 repairSummaryCoverage default: unrewritten => rebuild, no-I',
  direct.source === 'deterministic-rebuild' && noI(direct.summary)
  && direct.summary !== originalSummary)
const directEmpty = repairSummaryCoverage({ summary: '', ...args })
ck('4 repairSummaryCoverage default: empty => rebuild from facts',
  directEmpty.source === 'deterministic-rebuild' && noI(directEmpty.summary)
  && directEmpty.summary.includes('30%'))

// 5. Suggested metric in a distinct rewrite never ships; rebuild does.
const suggested = resolveSummaryShip({
  summary: 'Data analyst who improved finance reporting speed by 87% with SQL and Tableau dashboards for stakeholders across every region. Automated reconciliation work in Python and SQL replaced manual spreadsheet checks for the wider finance team during monthly close reviews.',
  ...args })
ck('5 suggested-metric rewrite does not ship; rebuild without 87% ships',
  !suggested.summary.includes('87%')
  && suggested.source === 'deterministic-rebuild')

// 6. Rebuild impossible (thin first-person original, no bullet facts):
// original-side text ships ONLY with admin flag + remaining issue.
const impossible = resolveSummaryShip({
  summary: 'I am a passionate analyst. I seek to leverage my skills.',
  originalSummary: 'I am a passionate analyst. I seek to leverage my skills.',
  status: 'needs_rewrite' })
ck('6 rebuild impossible => original-admin-flag source + flag',
  impossible.source === 'original-admin-flag'
  && impossible.adminFlags.some((f) => f.kind === 'summary_rebuild_impossible_original_shipped')
  && impossible.remainingIssues.some((i) => i.type === 'summary_original_shipped'))
const emptyImpossible = resolveSummaryShip({ summary: '',
  originalSummary: '', rewriteFailed: true })
ck('6 no original, no facts => empty ships flagged, never silent',
  emptyImpossible.summary === ''
  && emptyImpossible.source === 'original-admin-flag'
  && emptyImpossible.adminFlags.length === 1)

// 7. Word cap: over-long original rebuilds inside 75 words (verify5 cap).
const longOriginal = 'Senior data analyst with deep experience across finance operations, reporting automation, dashboards, stakeholder reviews, monthly close, variance analysis, forecasting, budgeting, planning, controls, audit support, data quality checks and reconciliation work for regional finance teams using SQL, Tableau and Python, cutting reporting time by 30% for finance leaders across three regions every month.'
const longShip = resolveSummaryShip({ ...args, summary: longOriginal,
  originalSummary: longOriginal, status: 'needs_rewrite' })
ck('7 over-long original rebuild respects 75-word cap',
  words(longShip.summary) <= 75 && noI(longShip.summary))
ck('7 capSummaryWords trims at clause boundary, keeps period',
  words(capSummaryWords(longOriginal)) <= 75
  && capSummaryWords(longOriginal).endsWith('.'))

// 8. buildDeterministicSummaryRebuild + synthesis-gate re-export wiring.
const built = buildDeterministicSummaryRebuild(args)
ck('8 buildDeterministicSummaryRebuild ships rebuild',
  built.source === 'deterministic-rebuild' && noI(built.summary))
ck('8 synthesisSummaryGate re-exports resolveSummaryShip (same fn)',
  resolveViaGate === resolveSummaryShip)

console.log(`\nsummary-rebuild-ship lane B 28dec: ${pass}/${total} = ${Math.round(100 * pass / total)}% (referent ${total} checks)`)
process.exit(pass === total ? 0 : 1)
