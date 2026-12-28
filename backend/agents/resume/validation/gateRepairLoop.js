// Gate + bounded repair loop — wired 26 Dec 2026 (local only).
// Final exported resume text is audited by gateChecklist inside the
// delivery path. Code FAIL blocks delivery with reasons; warns pass.
// Repair: deterministic code fixes first (tense, duplicate skills,
// vague endings, template-word frequency, summary employer repeat,
// domain-years claim), then writerRetryFn hook for wording. Max
// iterations capped, every iteration counted. No silent pass: if the
// cap is hit with fails left, result is blocked with reasons.
import { auditExportedPdfText } from './checklistAudit.js'
import { resumeToExportedText } from '../../../utils/renderCandidateResumePdf.js'
import { computeDomainYears, dedupeObviousSkillDuplicates } from '../synthesis/writerRules26Dec.js'
import { enforceAll } from './codeEnforcement.js'
import { buildRetryInstructions, estimateRetryCostPaise } from './writerRetry.js'
import { repairTenseBullet } from './dictionaryRepair.js'
import { runCriticTenseFallback, runCriticTenseFallbackSync }
  from './criticTenseFallback.js'
import { detailDepthGate, weavingPlan } from './detailDepth.js'

const VAGUE_ENDING = /,?\s*(improving|enhancing|boosting|increasing|reducing|lowering|freeing|shortening|streamlining)\s+[^.;]{0,60}\.?$/i

export function deterministicRepairs(resume, fails = []) {
  const r = JSON.parse(JSON.stringify(resume && typeof resume === 'object' && !Array.isArray(resume) ? resume : {}))
  // Round75: array summary/bullet passthrough candidate resume mein jaata tha.
  if (typeof r.summary !== 'string') r.summary = ''
  for (const role of [...(r.roles || []), ...(r.projects || [])]) {
    if (role && typeof role === 'object') role.bullets = (Array.isArray(role.bullets) ? role.bullets : []).filter((b) => typeof b === 'string')
  }
  const applied = []
  const failText = fails.map((f) => f.check).join(' ')
  // tense: dictionary-first (Aditya 26 Dec evening). Only verbs in
  // VERB_DICTIONARY change; unknown verbs untouched + recorded for
  // specific instruction/block. Never blind +ed (build != builded).
  const unknownVerbs = []
  for (const role of r.roles || []) {
    const current = /present|current/i.test(role.dates || '')
    role.bullets = (role.bullets || []).map((b0) => {
      // Current role finished achievements may be past (warn, not
      // fail) — only malformed forms + mixed semicolon tails fix.
      if (current && !/;/.test(b0)) {
        const { text, fixes } = repairTenseBullet(b0, { current: true })
        const malformed = fixes.filter((f) => f.via === 'malformed-dictionary')
        if (!malformed.length) return b0
        applied.push(...malformed.map((f) => `tense-dict:${f.word}->${f.replacement}`))
        return text
      }
      const { text, fixes, unknown } = repairTenseBullet(b0, { current })
      for (const f of fixes) applied.push(`tense-dict:${f.word}->${f.replacement}`)
      for (const w of unknown) unknownVerbs.push({ company: role.company || '', word: w, bullet: b0 })
      return text
    })
  }
  for (const p of r.projects || [])
    p.bullets = (p.bullets || []).map((b) => {
      const { text, fixes, unknown } = repairTenseBullet(b, { current: false })
      for (const f of fixes) applied.push(`tense-dict:${f.word}->${f.replacement}`)
      for (const w of unknown) unknownVerbs.push({ company: p.title || 'project', word: w, bullet: b })
      return text
    })
  // vague result endings -> drop tail (purpose stays in bullet body)
  const stripVague = (b) => {
    if (!VAGUE_ENDING.test(b) || /\d/.test(b.match(VAGUE_ENDING)?.[0] || '')) return b
    const out = b.replace(VAGUE_ENDING, '.').replace(/\s+\./g, '.')
    if (out !== b) applied.push('vague-ending')
    return out
  }
  for (const role of r.roles || []) role.bullets = role.bullets.map(stripVague)
  // template word frequency: 'across' beyond 6 -> 'for'/'in' rotation
  let acrossSeen = 0
  const deAcross = (b) => b.replace(/\bacross\b/gi, (m) => {
    acrossSeen += 1
    if (acrossSeen <= 6) return m
    applied.push('template-across')
    return acrossSeen % 2 ? 'for' : 'in'
  })
  for (const role of r.roles || []) role.bullets = role.bullets.map(deAcross)
  // duplicate skills + obvious expansions + orphan lines merged
  if ((r.skillsLines || []).length) {
    const seen = new Set()
    for (const line of r.skillsLines) {
      const { kept, removed } = dedupeObviousSkillDuplicates(line.names || [])
      if (removed.length) applied.push(`obvious-dup:${removed.join(',')}`)
      line.names = kept.filter((n) => {
        const k = String(n).trim().toLowerCase()
        if (!k || seen.has(k)) { if (k) applied.push(`dup-skill:${n}`); return false }
        seen.add(k); return true
      })
    }
    const before = r.skillsLines.length
    r.skillsLines = r.skillsLines.filter((l) => (l.names || []).length)
    if (r.skillsLines.length !== before) applied.push('orphan-skill-line')
  }
  // summary: employer named more than once -> second mention removed
  if (r.summary) {
    for (const role of r.roles || []) {
      // full name or parenthetical acronym (HCSC) both count
      const acr = (role.company || '').match(/\(([A-Z]{2,6})\)/)?.[1]
      const co = acr && r.summary.includes(acr) ? acr : (role.company || '').trim()
      if (!co || co.length < 3) continue
      const re = new RegExp(`\\b${co.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g')
      const hits = r.summary.match(re) || []
      if (hits.length > 1) {
        let n = 0
        r.summary = r.summary.replace(re, (m) => (++n === 1 ? m : 'the team'))
          .replace(/\s+at the team\b/g, '').replace(/\s{2,}/g, ' ')
        applied.push(`summary-employer-repeat:${co}`)
      }
    }
  }
  // domain-years claim must not exceed domain tenure (Sahil lesson)
  if (r.summary && r.domainKeywords?.length) {
    const m = r.summary.match(/(\d+)\s+years?\s+in\s+([^.,;]+)/i)
    if (m) {
      const { domainYears, claimableDomainYears } = computeDomainYears(r.roles || [], r.domainKeywords)
      if (+m[1] > claimableDomainYears && claimableDomainYears > 0) {
        r.summary = r.summary.replace(m[0],
          `${claimableDomainYears} years in ${m[2].trim()}`)
        applied.push(`domain-years:${m[1]}->${claimableDomainYears} (domain ${domainYears}y)`)
      } else if (+m[1] > claimableDomainYears) {
        r.summary = r.summary.replace(/(\d+)\s+years?\s+in\s+([^.,;]+)/i, '$2')
        applied.push(`domain-years-removed:${m[1]} (domain ${domainYears}y)`)
      }
    }
  }
  // exact duplicate roles: keep first, drop copies (nothing unique lost)
  if ((r.roles || []).length) {
    const seen = new Set(); const before = r.roles.length
    r.roles = r.roles.filter((role) => {
      const k = `${(role.title || '').toLowerCase()}|${(role.company || '').toLowerCase()}|${(role.dates || '').toLowerCase()}`
      if (seen.has(k)) return false
      seen.add(k); return true
    })
    if (r.roles.length !== before) applied.push(`duplicate-role-removed:${before - r.roles.length}`)
  }
  // empty skills wall: seed only from tools actually named in bullets
  // (reverse-wall direction); never invent a skill.
  const wallCount = (r.skillsLines || []).reduce((n, l) => n + (l.names || []).length, 0)
  if (wallCount === 0) {
    const KNOWN = ['SQL', 'Python', 'Excel', 'Power BI', 'Tableau', 'Java', 'JavaScript',
      'React', 'Node.js', 'AWS', 'Azure', 'Docker', 'Kubernetes', 'Salesforce', 'SAP',
      'Jira', 'Figma', 'Snowflake', 'dbt', 'Airflow', 'Kafka', 'Spark', 'Tableau']
    const bulletText = (r.roles || []).flatMap((x) => x.bullets || []).join(' ')
    const found = KNOWN.filter((k) =>
      new RegExp(`(?<![A-Za-z])${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z])`, 'i').test(bulletText))
    if (found.length) {
      r.skillsLines = [{ category: 'Tools', names: found }]
      applied.push(`empty-wall-seeded-from-bullets:${found.join(',')}`)
    }
  }
  void failText
  return { resume: r, applied, unknownVerbs }
}

// gateOfResume sync (runGateRepairLoopSync) + async
// (runGateRepairLoop) is the COMMON gate for both — detail/depth is applied
// here so both paths block the same way and no path is missed.
// The detail gate runs only when gateOpts.originalBullets is given
// (counting pointer/length without the original would be false).
const bulletTextOf = (b) => (typeof b === 'string' ? b
  : b?.rewritten || b?.text || b?.original || b?.bullet || '')
const keywordTextOf = (k) => (typeof k === 'string' ? k
  : k?.skill || k?.name || k?.label || '')

function gateOfResume(current, gateOpts = {}) {
  const { originalBullets: rawOriginals, keywords: rawKeywords,
    jdLabels, jdKeywords, ...auditOpts } = gateOpts || {}
  const exportedText = resumeToExportedText(current)
  const { audit, gate } = auditExportedPdfText(exportedText, {
    addedCount: current.addedCount ?? null,
    addedCurrentCount: current.addedCurrentCount ?? null,
    domainKeywords: current.domainKeywords || null, ...auditOpts })
  const originalBullets = (rawOriginals || []).map(bulletTextOf).filter(Boolean)
  if (originalBullets.length) {
    const newBullets = [...(current.roles || []), ...(current.projects || [])]
      .flatMap((x) => (x.bullets || []).map(bulletTextOf)).filter(Boolean)
    const keywords = [...new Set((rawKeywords || jdLabels || jdKeywords || [])
      .map(keywordTextOf).map((k) => String(k).trim()).filter(Boolean))]
    const wall = (current.skillsLines || []).flatMap((l) => l.names || [])
    const detail = detailDepthGate({ originalBullets, newBullets,
      newText: exportedText, keywords })
    // The weaving plan is proof-only: a keyword only where the original
    // bullet or wall is proof; no proof = skip, never invent.
    const plan = weavingPlan(keywords, wall, originalBullets, newBullets)
    audit.detailDepth = { ...detail, weavingPlan: plan }
    audit.weavingPlan = plan.filter((p) => p.proof !== 'none')
    for (const f of detail.fails) {
      if (f.code === 'pointer-retention')
        gate.fails.push({ check: 'detail-pointer',
          detail: `pointer retention ${f.pct}% (<85%) — ${f.fix}; dropped: ${JSON.stringify(f.dropped).slice(0, 300)}` })
      else if (f.code === 'bullet-thin')
        gate.fails.push({ check: 'detail-thin',
          detail: `bullet length ratio ${f.ratioPct}% (<90%) — ${f.fix}` })
    }
    if (detail.fails.length) gate.pass = false
  }
  return { audit, gate, exportedText }
}

export function runGateRepairLoopSync(resume, opts = {}) {
  // Delivery path: code enforcement (model cannot break cap/summary/
  // markdown/reverse-wall) -> deterministic repair -> gate ->
  // targeted writer retry, bounded by maxWriterCalls (default 2),
  // every call counted with estimated Crusoe cost. No silent pass.
  let current = resume
  const history = []
  const maxIterations = opts.maxIterations ?? 4
  const maxWriterCalls = opts.maxWriterCalls ?? 2
  let writerCalls = 0
  let estRetryCostPaise = 0
  let criticTense = null
  for (let iter = 0; iter <= maxIterations; iter++) {
    const enforced = enforceAll(current, opts.enforceOpts || {})
    // Dictionary repairs run BEFORE gate: malformed verbs (builded)
    // pass the audit's tense heuristic, so gate-first would ship them.
    const preRepair = deterministicRepairs(enforced.resume, [])
    current = preRepair.resume
    // Critic tense fallback (Aditya 17:31/17:33): dictionary first,
    // unknown verb -> critic exact replacement word (+ exact
    // neighbour fixes), code applies, gate re-checks below.
    // Unsure/wrong form/grammar broken -> unresolved -> BLOCK.
    if (!criticTense && (opts.criticTenseFn || opts.requireCriticTense)) {
      criticTense = runCriticTenseFallbackSync(current, opts.criticTenseFn || null)
      current = criticTense.resume
    }
    const { audit, gate, exportedText } = gateOfResume(current, opts.gateOpts)
    const criticBlock = criticTense?.unresolved?.length
      ? criticTense.unresolved.map((u) => ({ check: 'critic-tense-fallback',
          detail: `[${u.key}] "${u.word}" ${u.reason} — block/admin, never guess` })) : []
    history.push({ iteration: iter, pass: gate.pass && !criticBlock.length,
      fails: [...gate.fails, ...criticBlock],
      warns: gate.warns.map((w) => w.check), enforcementApplied: enforced.applied,
      writerCallsSoFar: writerCalls,
      criticTense: criticTense ? { tasks: criticTense.tasks.length,
        calls: criticTense.calls, applied: criticTense.applied,
        unresolved: criticTense.unresolved } : null })
    if (gate.pass && !criticBlock.length) return { pass: true, blocked: false, resume: current, audit, gate,
      iterationsUsed: iter, history, exportedText, blockReasons: [],
      writerCalls, criticTense, estRetryCostPaise: +estRetryCostPaise.toFixed(2) }
    if (iter === maxIterations) break
    if (criticBlock.length && gate.pass) break // writer cannot fix critic-unsure
    const { resume: repaired, applied } = deterministicRepairs(current, gate.fails)
    history[iter].repairsApplied = applied
    const changed = JSON.stringify(repaired) !== JSON.stringify(current)
    current = repaired
    if (changed) continue
    if (!opts.writerRetryFn || writerCalls >= maxWriterCalls) {
      history[iter].writerRetry = opts.writerRetryFn ? 'cap-hit' : 'no-writer-fn'
      break
    }
    const instructions = buildRetryInstructions(gate.fails, current)
    const est = estimateRetryCostPaise(instructions)
    writerCalls += 1
    estRetryCostPaise += est.estPaise
    history[iter].writerRetry = { call: writerCalls, estCostPaise: est.estPaise,
      instructionChars: instructions.length, failChecks: gate.fails.map((f) => f.check) }
    const out = opts.writerRetryFn({ resume: current, fails: gate.fails,
      instructions, iteration: iter + 1 })
    const next = out?.resume || out
    if (!next) break
    current = next
  }
  const { audit, gate, exportedText } = gateOfResume(current, opts.gateOpts)
  const criticBlock = criticTense?.unresolved?.length
    ? criticTense.unresolved.map((u) => ({ check: 'critic-tense-fallback',
        detail: `[${u.key}] "${u.word}" ${u.reason} — block/admin, never guess` })) : []
  const pass = gate.pass && !criticBlock.length
  return { pass, blocked: !pass, resume: current, audit, gate,
    iterationsUsed: history.length - 1, history, exportedText,
    blockReasons: pass ? [] : [...gate.fails, ...criticBlock],
    writerCalls, criticTense, estRetryCostPaise: +estRetryCostPaise.toFixed(2) }
}

export async function runGateRepairLoop(resume, {
  maxIterations = 4, maxWriterCalls = 2, writerRetryFn = null,
  criticTenseFn = null, requireCriticTense = false,
  gateOpts = {}, enforceOpts = {},
} = {}) {
  let current = resume
  const history = []
  let writerCalls = 0
  let estRetryCostPaise = 0
  let criticTense = null
  for (let iter = 0; iter <= maxIterations; iter++) {
    const enforced = enforceAll(current, enforceOpts)
    current = deterministicRepairs(enforced.resume, []).resume
    if (!criticTense && (criticTenseFn || requireCriticTense)) {
      criticTense = await runCriticTenseFallback(current, criticTenseFn)
      current = criticTense.resume
    }
    const { audit, gate, exportedText } = gateOfResume(current, gateOpts)
    const criticBlock = criticTense?.unresolved?.length
      ? criticTense.unresolved.map((u) => ({ check: 'critic-tense-fallback',
          detail: `[${u.key}] "${u.word}" ${u.reason} — block/admin, never guess` })) : []
    history.push({ iteration: iter, pass: gate.pass && !criticBlock.length,
      fails: [...gate.fails, ...criticBlock],
      warns: gate.warns.map((w) => w.check), enforcementApplied: enforced.applied,
      writerCallsSoFar: writerCalls,
      criticTense: criticTense ? { tasks: criticTense.tasks.length,
        calls: criticTense.calls, applied: criticTense.applied,
        unresolved: criticTense.unresolved } : null })
    if (gate.pass && !criticBlock.length) return { pass: true, blocked: false, resume: current, audit, gate,
      iterationsUsed: iter, history, exportedText, blockReasons: [],
      writerCalls, criticTense, estRetryCostPaise: +estRetryCostPaise.toFixed(2) }
    if (iter === maxIterations) break
    if (criticBlock.length && gate.pass) break // writer cannot fix critic-unsure
    const { resume: repaired, applied } = deterministicRepairs(current, gate.fails)
    history[iter].repairsApplied = applied
    const changed = JSON.stringify(repaired) !== JSON.stringify(current)
    current = repaired
    if (changed) continue
    if (!writerRetryFn || writerCalls >= maxWriterCalls) {
      history[iter].writerRetry = writerRetryFn ? 'cap-hit' : 'no-writer-fn'
      break
    }
    const instructions = buildRetryInstructions(gate.fails, current)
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
  const { audit, gate, exportedText } = gateOfResume(current, gateOpts)
  const criticBlock = criticTense?.unresolved?.length
    ? criticTense.unresolved.map((u) => ({ check: 'critic-tense-fallback',
        detail: `[${u.key}] "${u.word}" ${u.reason} — block/admin, never guess` })) : []
  const pass = gate.pass && !criticBlock.length
  return { pass, blocked: !pass, resume: current, audit, gate,
    iterationsUsed: history.length - 1, history, exportedText,
    blockReasons: pass ? [] : [...gate.fails, ...criticBlock],
    writerCalls, criticTense, estRetryCostPaise: +estRetryCostPaise.toFixed(2) }
}
