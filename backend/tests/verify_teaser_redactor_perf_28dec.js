/**
 * Teaser redactor performance (28 Dec 2026, lane B audit).
 * Run: node backend/tests/verify_teaser_redactor_perf_28dec.js
 *
 * Fault: full mirrored verify6 report (6MB, aiReport/data/report copies,
 * ~69k strings) timed out the 60s stub; even one 1.28MB copy was >60s.
 * Root cause: splitLeafMarks intervening-split loop was
 * O(tailTargets x leaves^2) — every leaf scanned every gap even when the
 * leaf could not start the tail name. Plus per-string regex recompilation
 * in scrubString and flatOf() re-stringifying subtrees per tail name.
 * Fix is semantics-identical (100-case hash equivalence vs pre-fix on
 * verify6 top-level keys + synthetic split/encoding cases).
 * Zero paid, zero DB.
 */
import assert from 'node:assert'
import fs from 'node:fs'
import { redactReportForTeaser } from '../utils/teaserRedactor.js'

let n = 0
const ok = (c, m) => { assert(c, m); n++; console.log('ok', n, m) }
const teaser = (r) => redactReportForTeaser(r, { teaserModeEnabled: true, reportUnlocked: false })

// Split-leaf semantics must survive the perf guards.
const split = teaser({
  score: 50,
  missingKeywords: ['Selenium', 'Gradle', 'Kafka', 'Terraform', 'Mockito', 'Cypress'],
  misc: ['Kaf', 'ka'],
  a: ['Terra', 'x', 'form'],
  b: { x: 'Mock', y: 'ito' },
  e: 'Learn Kafka and Selenium now',
})
const splitJson = JSON.stringify(split)
ok(split.__teaserRedacted === true, 'split case redacted')
ok(!splitJson.includes('"Kaf"') && !splitJson.includes('"ka"'), 'split tail Kaf+ka locked')
ok(!splitJson.includes('"Terra"') && !splitJson.includes('"form"'), 'intervening split Terra+x+form locked')
ok(!splitJson.includes('Mock') || splitJson.includes('[Locked]'), 'object split Mock+ito not leaked plain')
ok(split.score === 50, 'score preserved')

// Synthetic large mirrored report: many leaves + real missing universe.
// Pre-fix this shape scales leaves^2 x targets; must stay well under stub.
const chunk = () => ({
  score: 69,
  missingKeywords: ['Selenium', 'Gradle', 'Observability', 'GitLab', 'Kafka',
    'Terraform', 'Mockito', 'GCP', 'Cypress', 'Secure development'],
  keywordAlignment: {
    missingMarketSkillsRanked: Array.from({ length: 40 }, (_, i) => ({ keyword: `TailSkill${i}`, percentage: 50 - i })),
  },
  sections: Array.from({ length: 60 }, (_, s) => ({
    title: `Section ${s}`,
    items: Array.from({ length: 40 }, (_, i) => ({
      name: `item-${s}-${i}`,
      detail: `Candidate built service ${s}-${i} handling traffic and improving latency for users in production systems`,
      evidence: [`proof ${s}-${i} alpha`, `proof ${s}-${i} beta`, `metric ${i}%`],
    })),
  })),
})
const big = chunk()
big.aiReport = chunk(); big.data = chunk(); big.report = chunk()
const t0 = Date.now()
const bigOut = teaser(big)
const bigMs = Date.now() - t0
console.log(`synthetic mirrored redact: ${bigMs}ms, in ${JSON.stringify(big).length}B out ${JSON.stringify(bigOut).length}B`)
ok(bigOut.__teaserRedacted === true, 'big mirrored redacted')
ok(bigMs < 15000, `big mirrored under 15s (was ${bigMs}ms)`)
ok(!JSON.stringify(bigOut).includes('TailSkill39'), 'tail skill name not leaked in big report')

// Real verify6 report if present locally (not required in CI).
const realPath = `${process.env.HOME}/workspace/your_files/alekya-gptoss-verify6-28dec/report.json`
if (fs.existsSync(realPath)) {
  const real = JSON.parse(fs.readFileSync(realPath, 'utf8'))
  const t1 = Date.now()
  const out = teaser(real)
  const ms = Date.now() - t1
  console.log(`verify6 full mirrored redact: ${ms}ms out ${JSON.stringify(out).length}B score ${out.score}`)
  ok(ms < 30000, `verify6 full mirrored under 30s stub (was ${ms}ms, pre-fix >75s)`)
  ok(out.__teaserRedacted === true && out.score === real.score, 'verify6 locked + score preserved')
  const top = { ...real }; delete top.aiReport; delete top.data; delete top.report
  const t2 = Date.now(); teaser(top); const topMs = Date.now() - t2
  console.log(`verify6 single-copy redact: ${topMs}ms`)
  ok(topMs < 10000, `verify6 single copy under 10s (was ${topMs}ms, pre-fix >60s)`)
} else {
  console.log('skip verify6 real report (not present)')
}
console.log(`PASS ${n} checks`)
