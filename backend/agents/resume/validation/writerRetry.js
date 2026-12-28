// Writer-retry loop — 26 Dec 2026 evening (Aditya approved).
// Gate FAIL reasons go back to the writer as SHORT targeted fix
// instructions (only failed items, no full rewrite). Bounded:
// maxWriterCalls caps paid calls, every iteration counted, cost
// estimated at Crusoe GPT-OSS rates before the call is made.
// Code enforcement runs first every iteration, so the writer is
// only asked for wording code cannot fix. Local only; live retest
// needs Aditya's cap approval — nothing here spends by itself.
import { auditExportedPdfText } from './checklistAudit.js'
import { resumeToExportedText } from '../../../utils/renderCandidateResumePdf.js'
import { enforceAll, judgeInventedEvents, hasMetricNumber, CAP_TOTAL, CAP_PER_ROLE } from './codeEnforcement.js'
import { deterministicRepairs } from './gateRepairLoop.js'
import { buildSpecificInstructions } from './dictionaryRepair.js'
import { buildSummaryRepairBrief } from './rewriteCritic.js'

// Crusoe GPT-OSS rates used in 25-26 Dec ledgers.
export const CRUSOE = { inputPer1M: 0.05, outputPer1M: 0.25, inrPerUSD: 88 }
// Round69: array/object String() coercion se asal fake/crash nahi
const s69=(v)=>typeof v==='string'?v:(typeof v==='number'&&Number.isFinite(v)?String(v):'')
export function estimateRetryCostPaise(instructionText, { maxOutputTokens = 900 } = {}) {
  const inputTokens = Math.ceil(s69(instructionText).length / 4)
  const usd = (inputTokens / 1e6) * CRUSOE.inputPer1M
    + (maxOutputTokens / 1e6) * CRUSOE.outputPer1M
  return { inputTokens, maxOutputTokens, estPaise: +(usd * CRUSOE.inrPerUSD * 100).toFixed(2) }
}

// Alekya-type density top-up: exact empty bullets + exact count +
// weakest-role-first allocation. Generic "add metrics" failed live
// (writer added 1, 2 retries no fix) — model gets a work list.
export function densityTopUpPlan(resume = {}) {
  const roles = resume.roles || []
  const total = roles.reduce((n, r) => n + (r.bullets || []).length, 0)
  const numbered = roles.reduce((n, r) => n + (r.bullets || []).filter(hasMetricNumber).length, 0)
  const current = roles.find((r) => /present|current/i.test(r.dates || ''))
  const curTotal = current?.bullets?.length || 0
  const curNumbered = current ? current.bullets.filter(hasMetricNumber).length : 0
  const needOverall = Math.max(0, Math.ceil(total * 0.45) - numbered)
  // Pass band 45-65%: target inside the band (50%); a 55% ceiling was making
  // a small role overshoot to 66.7% and fail (break-test 26 Dec).
  const needCurrent = curTotal ? Math.max(0, Math.round(curTotal * 0.5) - curNumbered) : 0
  const capLeft = Math.max(0, CAP_TOTAL - (resume.addedMetricMeta?.length || 0))
  const need = Math.min(capLeft, Math.max(needOverall, needCurrent))
  const order = roles.map((role, ri) => ({ ri, role,
    share: (role.bullets || []).filter(hasMetricNumber).length / Math.max(1, (role.bullets || []).length),
    isCurrent: /present|current/i.test(role.dates || ''),
    perRoleLeft: Math.max(0, CAP_PER_ROLE -
      (resume.addedMetricMeta || []).filter((m) => m.roleIndex === ri).length) }))
    .sort((a, b) => a.share - b.share || (b.isCurrent - a.isCurrent) || a.ri - b.ri)
  const targets = []
  const eligible = (b) => !hasMetricNumber(b)
    && !/proof.of.concept|\bPOC\b|proposed|design.only/i.test(b)
  // Weakest role first (USP allocation), but guarantee the current-density
  // need: targets must include current-role bullets >= needCurrent,
  // otherwise swap the last non-current target with a current bullet (break-test
  // 26 Dec: weakest-first forgot the current role and the gate stayed blocked).
  // Current-role targets not above the band ceiling (65%): 4/6=66.7%
  // is a current-density fail (break-test 26 Dec).
  const currentCeiling = curTotal
    ? Math.max(needCurrent, Math.floor(curTotal * 0.65) - curNumbered) : Infinity
  for (const { ri, role, perRoleLeft, isCurrent } of order) {
    let taken = 0
    const limit = isCurrent ? Math.min(perRoleLeft, currentCeiling) : perRoleLeft
    for (const [bi, b] of (role.bullets || []).entries()) {
      if (targets.length >= need || taken >= limit) break
      if (!eligible(b)) continue
      targets.push({ roleIndex: ri, bulletIndex: bi, company: role.company || '',
        text: b })
      taken++
    }
    if (targets.length >= need) break
  }
  if (targets.length < need) {
    for (const { ri, role, perRoleLeft } of order) {
      let taken = targets.filter((t) => t.roleIndex === ri).length
      for (const [bi, b] of (role.bullets || []).entries()) {
        if (targets.length >= need || taken >= perRoleLeft) break
        if (!eligible(b) || targets.some((t) => t.roleIndex === ri && t.bulletIndex === bi)) continue
        targets.push({ roleIndex: ri, bulletIndex: bi, company: role.company || '', text: b })
        taken++
      }
      if (targets.length >= need) break
    }
  }
  const currentRi = roles.findIndex((r) => /present|current/i.test(r.dates || ''))
  if (needCurrent > 0 && currentRi >= 0) {
    const perRoleCap = CAP_PER_ROLE
      - (resume.addedMetricMeta || []).filter((m) => m.roleIndex === currentRi).length
    let have = targets.filter((t) => t.roleIndex === currentRi).length
    for (const [bi, b] of (roles[currentRi].bullets || []).entries()) {
      if (have >= Math.min(needCurrent, perRoleCap)) break
      if (!eligible(b) || targets.some((t) => t.roleIndex === currentRi && t.bulletIndex === bi)) continue
      const swapIdx = targets.map((t, i) => [t, i]).filter(([t]) => t.roleIndex !== currentRi).pop()?.[1]
      const entry = { roleIndex: currentRi, bulletIndex: bi,
        company: roles[currentRi].company || '', text: b }
      if (targets.length < need) targets.push(entry)
      else if (swapIdx !== undefined) targets[swapIdx] = entry
      else break
      have++
    }
  }
  return { total, numbered, densityPct: total ? Math.round(numbered / total * 100) : null,
    currentDensityPct: curTotal ? Math.round(curNumbered / curTotal * 100) : null,
    needOverall, needCurrent, capLeft, need, targets }
}

export function buildRetryInstructions(fails = [], resume = {}) {
  // Dictionary-first, specific-elsewhere (Aditya 26 Dec evening):
  // generic retry instructions are BANNED. Class-(a) defects are
  // code-fixed before this point; class-(b) get exact bullet/word/
  // constraint lines; class-(c)/unmapped become BLOCK/ADMIN lines.
  const { instructions, blocked } = buildSpecificInstructions(fails, resume)
  const lines = [...instructions]
  if (fails.some((f) => /^1 density|^2 current density|^57 per-role/.test(f.check))) {
    const plan = densityTopUpPlan(resume)
    if (plan.need > 0 && plan.targets.length) {
      lines.push(`- [density top-up EXACT] Overall density is ${plan.densityPct}%, current-role ${plan.currentDensityPct}%. Add EXACTLY ${plan.targets.length} suggested size metrics, ONE to each bullet listed below and no others. Each metric gives SIZE to work that bullet already claims (scope: records, users, reports, pages, teams, volume per cycle) — never a new event, before/after, percent improvement, or accuracy outcome. Keep the rest of each bullet wording unchanged. Return these bullets by their [role_bullet] key:`)
      for (const t of plan.targets)
        lines.push(`  [${t.roleIndex}_${t.bulletIndex}] (${t.company}) ${t.text}`)
    } else if (plan.need === 0) {
      lines.push('- [density] Added-metric cap is already full; do not add more metrics.')
    }
  }
  // Lane A: summary faults were class-(a) "code rebuild, no writer
  // call" — the deterministic rebuild replaced the writer summary
  // without a precise repair ever being attempted. Repair weightage
  // highest: exact summary fault + full constraints go to the writer
  // first; code rebuild is fallback only after repair fails.
  // Code-certain summary faults stay code (41 stray sentence strip,
  // 42 employer-repeat, 53 repeat/unbacked clause repair — lane D);
  // wording/coverage faults (words, number, keyword dump, lead
  // alignment, years) are the writer-repair-first set.
  const summaryFails = fails.filter((f) => /summary/i.test(f.check || '')
    && !/^(41|42|53)\b/.test(f.check || ''))
  if (summaryFails.length) {
    const brief = buildSummaryRepairBrief({
      summary: resume.summary || '',
      originalSummary: resume.originalSummary || '',
      bullets: [...(resume.roles || []), ...(resume.projects || [])]
        .flatMap((x) => x.bullets || []),
      skills: (resume.skillsLines || []).flatMap((l) => l.names || []),
      targetRole: resume.headline || '',
      voice: resume.summaryVoice?.voice
        || resume.summaryDecision?.voice || null,
      claimableYears: resume.claimableYears ?? null,
      issues: summaryFails.map((f) => ({ type: 'summary_coverage',
        detail: f.detail || f.check, fix: '' })),
    })
    lines.push(`- [summary] "${String(resume.summary || '').slice(0, 400)}"\n  FAULT EXACTLY: ${summaryFails.map((f) => `${f.check}${f.detail ? ` — ${f.detail}` : ''}`).join('; ')}\n  FIX EXACTLY: ${brief.constraints.join(' ')} Must-cover skills: ${brief.mustCoverSkills.join(', ') || 'none declared'}; missing now: ${brief.missingMustCoverSkills.join(', ') || 'none'}; exact metric(s): ${brief.exactMetrics.join(', ') || 'none in bullets — invent none'}. Return only {"summary": "<fixed summary>"}.`)
  }
  const events = judgeInventedEvents(resume.addedMetricMeta || [])
  for (const e of events)
    lines.push(`- [${e.roleIndex}_${e.bulletIndex}] invented-event: the added metric "${e.metric}" (${e.kind}) claims an event/outcome the original bullet never stated. FIX EXACTLY: remove that metric or replace it with SIZE of work already claimed in that bullet. Touch nothing else. Return only this bullet as {"${e.roleIndex}_${e.bulletIndex}": "<fixed bullet>"}.`)
  for (const b of blocked) lines.push(`- ${b}`)
  const header = [
    'SPECIFIC FIX ONLY. Do not rewrite the whole resume.',
    'Each item names the exact bullet key, exact word/problem and exact replacement or constraint. Change only that; keep every other bullet, number, skill and fact exactly as-is.',
    'Return only the named bullet(s) as JSON by exact key ([role_bullet] or [p<proj>_bullet] for project bullets) — EXCEPT critic-tense items, which return only the exact replacement word JSON named there (code applies the word). Include "summary"/"headline" ONLY when a [summary]/[headline] fix is listed. BLOCK/ADMIN items: do not attempt them, return nothing for them.',
    'Skills wall never trimmed. No one-page cut. No intern/part-time labels. No markdown asterisks.',
    resume.claimableYears !== undefined
      ? `Code-computed claimable years: ${resume.claimableYears}. Summary years must equal this.` : '',
  ].filter(Boolean).join('\n')
  return `${header}\n${lines.join('\n')}`
}

// Lane D: a brief whose every line is BLOCK/ADMIN (or the density
// cap notice) must not buy a paid writer call — there is no exact
// fault the writer can repair.
export function hasActionableRetryInstruction(instructions = '') {
  return String(instructions || '').split('\n').some((l) =>
    /^- \[(p?\d+_\d+|headline|summary|density top-up)/.test(l.trim())
    && !/BLOCK\/ADMIN/.test(l))
}

function gateOf(resume, gateOpts) {
  const exportedText = resumeToExportedText(resume)
  const { audit, gate } = auditExportedPdfText(exportedText, {
    addedCount: resume.addedCount ?? null,
    addedCurrentCount: resume.addedCurrentCount ?? null,
    domainKeywords: resume.domainKeywords || null, ...gateOpts })
  return { audit, gate, exportedText }
}

// Full loop: enforce (code) -> deterministic repair -> gate ->
// targeted writer retry (bounded) -> enforce again -> gate.
// writerRetryFn({resume, fails, instructions, iteration}) may be
// sync or async and returns a new resume object (or {resume}).
export async function runWriterRetryLoop(resume, {
  writerRetryFn = null, maxWriterCalls = 2, maxIterations = 4, gateOpts = {},
  enforceOpts = {},
} = {}) {
  let current = resume
  const history = []
  let writerCalls = 0
  let estRetryCostPaise = 0
  // Lane A: precise writer repair first — defer the deterministic
  // summary rebuild while a writer lane exists; it becomes the
  // fallback below only if repair fails validation (gate still
  // failing after the bounded repair rounds).
  const deferSummaryRebuild = Boolean(writerRetryFn) && maxWriterCalls > 0
  for (let iter = 0; iter <= maxIterations; iter++) {
    const enforced = enforceAll(current,
      { ...enforceOpts, deferSummaryRebuild })
    current = deterministicRepairs(enforced.resume, []).resume
    const { gate, audit, exportedText } = gateOf(current, gateOpts)
    history.push({ iteration: iter, pass: gate.pass, fails: gate.fails,
      enforcementApplied: enforced.applied, writerCallsSoFar: writerCalls })
    if (gate.pass) return { pass: true, blocked: false, resume: current, audit, gate,
      exportedText, history, writerCalls, estRetryCostPaise: +estRetryCostPaise.toFixed(2),
      iterationsUsed: iter, blockReasons: [] }
    if (iter === maxIterations) break
    const repaired = deterministicRepairs(current, gate.fails)
    const changed = JSON.stringify(repaired.resume) !== JSON.stringify(current)
    current = repaired.resume
    history[iter].repairsApplied = repaired.applied
    if (changed) continue
    if (!writerRetryFn || writerCalls >= maxWriterCalls) {
      history[iter].writerRetry = writerRetryFn ? 'cap-hit' : 'no-writer-fn'
      break
    }
    const instructions = buildRetryInstructions(gate.fails, current)
    if (!hasActionableRetryInstruction(instructions)) {
      history[iter].writerRetry = 'no-actionable-instruction-code-admin-only'
      break
    }
    const est = estimateRetryCostPaise(instructions)
    writerCalls += 1
    estRetryCostPaise += est.estPaise
    history[iter].writerRetry = { call: writerCalls, estCostPaise: est.estPaise,
      instructionChars: instructions.length, failChecks: gate.fails.map((f) => f.check) }
    const out = await writerRetryFn({ resume: current, fails: gate.fails,
      instructions, iteration: iter + 1 })
    const next = out?.resume || out
    if (!next) break
    current = next
  }
  let { gate, audit, exportedText } = gateOf(current, gateOpts)
  // Deterministic fallback ONLY after precise repair failed to clear
  // the gate: code summary rebuild, kept only if fails do not rise.
  // A small summary fault then ships repaired/flagged, never wastes
  // the whole report.
  let summaryFallback = null
  if (!gate.pass && deferSummaryRebuild) {
    const fb = enforceAll(current, enforceOpts)
    const fbResume = deterministicRepairs(fb.resume, []).resume
    if (fbResume.summary !== current.summary) {
      const fbGate = gateOf(fbResume, gateOpts)
      summaryFallback = { attempted: true,
        applied: fb.applied.filter((a) =>
          a.startsWith('summary-code-rebuild')),
        failsBefore: gate.fails.length,
        failsAfter: fbGate.gate.fails.length,
        kept: fbGate.gate.fails.length <= gate.fails.length }
      if (summaryFallback.kept) {
        current = fbResume
        ;({ gate, audit, exportedText } = fbGate)
      }
      history.push({ iteration: history.length, summaryFallback,
        pass: gate.pass, fails: gate.fails, writerCallsSoFar: writerCalls })
    }
  }
  return { pass: gate.pass, blocked: !gate.pass, resume: current, audit, gate,
    exportedText, history, writerCalls, summaryFallback,
    estRetryCostPaise: +estRetryCostPaise.toFixed(2),
    iterationsUsed: history.length - 1,
    blockReasons: gate.pass ? [] : gate.fails }
}
