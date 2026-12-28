// Gate + bounded repair loop — wired 26 Dec 2026 (local only).
// Final exported resume text is audited by gateChecklist inside the
// delivery path. Repair first (highest weightage): deterministic
// code fixes, then writerRetryFn hook; fallback second. A remainder
// is FLAGGED with reasons, never a silent pass and never a report
// block: small faults ship flagged, only a safety remainder holds
// resume/prep (shipGateDisposition). pass/blocked here describe the
// checklist verdict only, not delivery.
import { auditExportedPdfText } from './checklistAudit.js'
import { resumeToExportedText } from '../../../utils/renderCandidateResumePdf.js'
import { computeDomainYears, dedupeObviousSkillDuplicates } from '../synthesis/writerRules26Dec.js'
import { enforceAll, mergeOrphanSkillLines,
  repairSummarySentenceRepeat,
  repairUnbackedSummaryAcronyms } from './codeEnforcement.js'
import { buildRetryInstructions, estimateRetryCostPaise, hasActionableRetryInstruction } from './writerRetry.js'
import { repairTenseBullet, repairFinalTenseBullet,
  neighbourGrammarIssues, verbFormOf } from './dictionaryRepair.js'
import { repairSummaryCoverage, expandCompositeEmployerClaim } from '../synthesis/summaryCritic27Dec.js'
import { stripFirstPersonSummary, stripKhaaliPhrases } from '../synthesis/summaryVoice27Dec.js'
import { runCriticTenseFallback, runCriticTenseFallbackSync }
  from './criticTenseFallback.js'
import { detailDepthGate, weavingPlan } from './detailDepth.js'
import { shipGateDisposition } from './guardHardening.js'

const VAGUE_ENDING = /,?\s*(improving|enhancing|boosting|increasing|reducing|lowering|freeing|shortening|streamlining)\s+[^.;]{0,60}\.?$/i

export function deterministicRepairs(resume, fails = []) {
  const r = JSON.parse(JSON.stringify(resume && typeof resume === 'object' && !Array.isArray(resume) ? resume : {}))
  // Round75: array summary/bullet passthrough candidate resume mein jaata tha.
  if (typeof r.summary !== 'string') r.summary = ''
  for (const role of [...(r.roles || []), ...(r.projects || [])]) {
    // Verify5: empty string bullets never ship from the structured
    // resume (no original is available at this layer to fill from).
    if (role && typeof role === 'object') role.bullets = (Array.isArray(role.bullets) ? role.bullets : []).filter((b) => typeof b === 'string' && b.trim())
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
  // template word frequency: 'across' beyond 6 -> 'for'/'in' rotation.
  // Verify9 Lane A: check 56 counts summary + ALL bullets (roles and
  // projects), but this repair counted role bullets only from zero —
  // 6 role + 1 project + 2 summary = 9 shipped, repair applied none.
  // Seed with the summary count (summary text itself is not churned
  // here) and repair roles + projects so the audited total lands <= 6.
  let acrossSeen = (String(r.summary || '').match(/\bacross\b/gi) || []).length
  const deAcross = (b) => b.replace(/\bacross\b(?=\s+\S)/gi, (m, offset, whole) => {
    acrossSeen += 1
    if (acrossSeen <= 6) return m
    applied.push('template-across')
    const next = whole.slice(offset + m.length).trimStart()
    // "across 20 dashboard views" -> "covering 20 ...", never "for 20".
    if (/^\d/.test(next)) return 'covering'
    return acrossSeen % 2 ? 'for' : 'in'
  })
  for (const role of r.roles || []) role.bullets = role.bullets.map(deAcross)
  for (const p of r.projects || []) p.bullets = (p.bullets || []).map(deAcross)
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
    // Verify10 check 44: comment said "orphan lines merged" but only
    // EMPTY lines were dropped — "Programming: Data Structures" (one
    // claimed skill, real category) blocked every iteration. Fold
    // 1-name lines into the closest existing line, name preserved.
    const { lines, merged } = mergeOrphanSkillLines(r.skillsLines)
    if (merged.length) {
      r.skillsLines = lines
      for (const m of merged)
        applied.push(m.empty ? `orphan-empty-skill-line-dropped:${m.from}`
          : `orphan-skill-line-merged:${m.from}->${m.to}:${m.names.join(',')}`)
    }
  }
  // Verify10 check 53: summary sentence repeat had no deterministic
  // repair in the loop (writer retry is 0 calls live), so a repeated
  // title/domain clause blocked forever. Strip only the repeated
  // clause; facts/numbers stay, unrepairable repeats stay flagged.
  if (r.summary) {
    const rep = repairSummarySentenceRepeat(r.summary)
    if (rep.applied.length) { r.summary = rep.summary; applied.push(...rep.applied) }
    // Check 53 unbacked acronym (verify10 AWS/AI): same clause-clean
    // repair, backing = role + project bullets + titles/companies.
    // Unrepairable shapes stay for the gate to block honestly.
    const corpus = [...(r.roles || []), ...(r.projects || [])]
      .flatMap((x) => x.bullets || []).join(' ')
      + ' ' + (r.roles || []).map((x) => `${x.title || ''} ${x.company || ''}`).join(' ')
    const acr = repairUnbackedSummaryAcronyms(r.summary, corpus)
    if (acr.changed) { r.summary = acr.summary; applied.push(...acr.applied) }
  }
  // summary: employer named more than once -> second mention removed
  if (r.summary) {
    for (const role of r.roles || []) {
      // full name or parenthetical acronym (HCSC) both count
      const acr = (role.company || '').match(/\(([A-Z]{2,6})\)/)?.[1]
      const co = acr && r.summary.includes(acr) ? acr : (role.company || '').trim()
      if (!co || co.length < 3) continue
      // Lookarounds, not \b: company can end non-word (Yahoo!, Acme Inc.).
      const re = new RegExp(`(?<![A-Za-z0-9+#_])${co.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9+#_])`, 'g')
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


// ---- Final ship-gate repair (28 Dec 2026, Alekya run) ---------------
// When the ship gate blocks on repairable faults (tense, summary
// voice/coverage, neighbour grammar), repair deterministically and
// let the gate re-check — flag only what remains. Never cut USP
// (wall/metrics/JD coverage) to pass; never block the whole report
// for these faults. Structured-lane tense rule stays: a purely-past
// current bullet is finished-achievement warn-class here, MIXED tense
// is the fail and gets repaired. Summary metric appends only from
// opts.factBullets (original bullets) so a suggested metric can never
// enter the summary; without factBullets only the no-I strip runs.
export function repairFinalShipGate(resume, opts = {}) {
  const r = JSON.parse(JSON.stringify(
    resume && typeof resume === 'object' && !Array.isArray(resume) ? resume : {}))
  if (typeof r.summary !== 'string') r.summary = ''
  const applied = []; const unknownVerbs = []; const grammarFlags = []
  const originalByKey = opts.originalByKey || r.originalByKey || {}
  const mixedTense = (text) => {
    const opener = text.match(/^\s*(?:[-•·*–—>»]\s+)?([A-Za-z][A-Za-z'-]*)/)?.[1] || ''
    const forms = [verbFormOf(opener),
      ...[...text.matchAll(/\b(?:and|then)\s+([a-z][a-z'-]*)/gi)]
        .map((m) => verbFormOf(m[1]))]
    return forms.includes('past')
      && (forms.includes('base') || forms.includes('present3'))
  }
  const repairBullets = (list, current, keyPrefix) => (list || []).map((b0, bi) => {
    if (typeof b0 !== 'string' || !b0.trim()) {
      // Verify5: empty shipped bullet fills from its original slot;
      // with no original it is removed below, count flagged.
      const orig = originalByKey[`${keyPrefix}_${bi}`]
      grammarFlags.push({ key: `${keyPrefix}_${bi}`,
        kind: orig ? 'empty_rewrites_filled_from_original'
          : 'empty_rewrites_removed_no_original', count: 1,
        action: orig ? 'Empty shipped bullet filled with the original bullet text.'
          : 'Empty shipped bullet with no original removed.' })
      return typeof orig === 'string' ? orig : ''
    }
    const neighbour = neighbourGrammarIssues(b0, { current })
    if (current && !mixedTense(b0) && !neighbour.length) return b0
    if (!current && !neighbour.length) return b0
    // Completeness guard (verify4): truncated / incomplete-phrase
    // bullets roll back to the exact original for this slot
    // (originalByKey) + flag; without one the issue stays remaining.
    const key = `${keyPrefix}_${bi}`
    const { text, fixes, unknown, flags } = repairFinalTenseBullet(b0,
      { current, original: originalByKey[key] || null })
    for (const f of fixes) applied.push(f.via?.startsWith('grammar-rollback')
      ? `${f.via}:${key}` : `final-tense:${f.word}->${f.replacement}`)
    for (const w of unknown) unknownVerbs.push(w)
    for (const f of flags || []) grammarFlags.push({ key, ...f })
    return text
  })
  ;(r.roles || []).forEach((role, ri) => {
    role.bullets = repairBullets(role.bullets,
      /present|current/i.test(role.dates || ''), `${ri}`)
      .filter((b) => typeof b === 'string' && b.trim())
  })
  ;(r.projects || []).forEach((proj, pi) => {
    proj.bullets = repairBullets(proj.bullets, false, `p${pi}`)
      .filter((b) => typeof b === 'string' && b.trim())
  })
  const voice = opts.voice || r.summaryVoice?.voice
    || r.summaryDecision?.voice || null
  let remainingSummaryIssues = []
  if (r.summary) {
    if (opts.factBullets || opts.originalSummary) {
      const allBullets = [...(r.roles || []), ...(r.projects || [])]
        .flatMap((x) => x.bullets || [])
      const wall = (r.skillsLines || []).flatMap((l) => l.names || [])
      const repaired = repairSummaryCoverage({
        summary: r.summary, bullets: allBullets,
        factBullets: opts.factBullets, skills: wall,
        targetRole: opts.targetRole || r.headline || '',
        domainWords: opts.domainWords || r.domainKeywords || [], voice,
        originalSummary: opts.originalSummary || r.originalSummary || '',
        companies: (r.roles || []).map((role) => role.company || '') })
      if (repaired.changed) { r.summary = repaired.summary
        applied.push(...repaired.actions) }
      remainingSummaryIssues = repaired.remainingIssues
    } else {
      // Khaali dictionary repair even without fact bullets (verify6
      // leveraging shipped flag-only through this path too).
      const khaaliFix = stripKhaaliPhrases(r.summary)
      if (khaaliFix.changed) { r.summary = khaaliFix.text
        applied.push(...khaaliFix.fixes.map((f) => `summary-${f}`)) }
      const compositeFix = expandCompositeEmployerClaim(r.summary,
        (r.roles || []).map((role) => role.company || ''))
      if (compositeFix.changed) { r.summary = compositeFix.text
        applied.push(...compositeFix.fixes) }
      const stripped = voice === 'no-i'
        ? stripFirstPersonSummary(r.summary)
        : { changed: false, text: r.summary, fixes: [], remainingFirstPerson: 0 }
      if (stripped.changed) { r.summary = stripped.text
        applied.push(`summary-no-i-strip:${stripped.fixes.join('; ')}`) }
      if (stripped.remainingFirstPerson) remainingSummaryIssues.push({
        type: 'summary_voice_mismatch', severity: 'error',
        detail: `first-person ${stripped.remainingFirstPerson} times remains after deterministic strip`,
        fix: 'Remove "I/my/me" by hand; keep numbers/tools.' })
    }
  }
  const remainingGrammarIssues = [
    ...(r.roles || []).flatMap((role, ri) => (role.bullets || [])
      .flatMap((b, bi) => neighbourGrammarIssues(b, {
        current: /present|current/i.test(role.dates || '') })
        .filter((i) => i.subtype)
        .map((i) => ({ key: `${ri}_${bi}`, ...i })))),
    ...(r.projects || []).flatMap((proj, pi) => (proj.bullets || [])
      .flatMap((b, bi) => neighbourGrammarIssues(b, { current: false })
        .filter((i) => i.subtype)
        .map((i) => ({ key: `p${pi}_${bi}`, ...i })))),
  ]
  return { resume: r, applied,
    unknownVerbs: [...new Set(unknownVerbs)], remainingSummaryIssues,
    grammarFlags, remainingGrammarIssues }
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

// Completeness remainder (verify4): a truncated / incomplete-phrase
// bullet still present after deterministic repair + rollback flags
// the gate; a writer retry must not guess the missing ending. It is
// a small fault: ships flagged, never holds report/resume/prep.
const grammarBlockOf = (resume) => [
  ...(resume?.roles || []).flatMap((role, ri) => (role.bullets || [])
    .flatMap((b, bi) => neighbourGrammarIssues(b, {
      current: /present|current/i.test(role.dates || '') })
      .filter((i) => i.subtype)
      .map((i) => ({ check: i.subtype,
        detail: `[${ri}_${bi}] ${i.detail} ${i.fix}` })))),
  ...(resume?.projects || []).flatMap((proj, pi) => (proj.bullets || [])
    .flatMap((b, bi) => neighbourGrammarIssues(b, { current: false })
      .filter((i) => i.subtype)
      .map((i) => ({ check: i.subtype,
        detail: `[p${pi}_${bi}] ${i.detail} ${i.fix}` })))),
]

// Lane A repair-weightage: while a writer lane exists the summary
// code-rebuild is deferred (precise [summary] repair first); this
// deterministic fallback runs only after repair rounds fail to clear
// the gate, and is kept only if total fails do not rise.
function trySummaryRebuildFallback(current, gateOpts, enforceOpts,
  beforeFailCount) {
  const fb = enforceAll(current, enforceOpts || {})
  const fbResume = repairFinalShipGate(
    deterministicRepairs(fb.resume, []).resume, {}).resume
  if (fbResume.summary === current.summary) return null
  const g = gateOfResume(fbResume, gateOpts)
  const grammarBlock = grammarBlockOf(fbResume)
  const failCount = g.gate.fails.length + grammarBlock.length
  return { resume: fbResume, audit: g.audit, gate: g.gate,
    exportedText: g.exportedText, grammarBlock, failCount,
    applied: fb.applied.filter((a) =>
      a.startsWith('summary-code-rebuild')),
    kept: failCount <= beforeFailCount }
}

const dispositionOfBlockReasons = (blockReasons, writerCalls) =>
  shipGateDisposition((blockReasons || []).map((r) => {
    const label = typeof r === 'string' ? r : (r?.check || r?.type || '')
    const num = String(label).match(/^\s*(\d+)\b/)?.[1]
    return num ? `quality_lanes_check_${num}`
      : `quality_lanes_${String(label).toLowerCase()
          .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')}`
  }), { repairAttempted: true, fallbackAttempted: writerCalls > 0 })

export function runGateRepairLoopSync(resume, opts = {}) {
  // Delivery path: code enforcement (model cannot break cap/summary/
  // markdown/reverse-wall) -> deterministic repair -> gate ->
  // targeted writer retry, bounded by maxWriterCalls (default 3),
  // every call counted with estimated Crusoe cost. No silent pass.
  let current = resume
  const history = []
  const maxIterations = opts.maxIterations ?? 4
  const maxWriterCalls = opts.maxWriterCalls ?? 3
  let writerCalls = 0
  let estRetryCostPaise = 0
  let criticTense = null
  const grammarFlags = []
  const deferSummaryRebuild = Boolean(opts.writerRetryFn) && maxWriterCalls > 0
  for (let iter = 0; iter <= maxIterations; iter++) {
    const enforced = enforceAll(current,
      { ...(opts.enforceOpts || {}), deferSummaryRebuild })
    // Dictionary repairs run BEFORE gate: malformed verbs (builded)
    // pass the audit's tense heuristic, so gate-first would ship them.
    const preRepair = deterministicRepairs(enforced.resume, [])
    const shipRepair = repairFinalShipGate(preRepair.resume,
      opts.shipGateRepairOpts || {})
    current = shipRepair.resume
    for (const f of shipRepair.grammarFlags || [])
      if (!grammarFlags.some((g) => g.key === f.key && g.kind === f.kind))
        grammarFlags.push(f)
    // Critic tense fallback (Aditya 17:31/17:33): dictionary first,
    // unknown verb -> critic exact replacement word (+ exact
    // neighbour fixes), code applies, gate re-checks below.
    // Unsure/wrong form/grammar broken -> unresolved -> flagged remainder (small fault, ships flagged).
    if (!criticTense && (opts.criticTenseFn || opts.requireCriticTense)) {
      criticTense = runCriticTenseFallbackSync(current, opts.criticTenseFn || null)
      current = criticTense.resume
    }
    const { audit, gate, exportedText } = gateOfResume(current, opts.gateOpts)
    const criticBlock = criticTense?.unresolved?.length
      ? criticTense.unresolved.map((u) => ({ check: 'critic-tense-fallback',
          detail: `[${u.key}] "${u.word}" ${u.reason} — block/admin, never guess` })) : []
    const grammarBlock = grammarBlockOf(current)
    history.push({ iteration: iter,
      pass: gate.pass && !criticBlock.length && !grammarBlock.length,
      fails: [...gate.fails, ...criticBlock, ...grammarBlock],
      grammarFlags: [...grammarFlags],
      warns: gate.warns.map((w) => w.check), enforcementApplied: enforced.applied,
      writerCallsSoFar: writerCalls,
      criticTense: criticTense ? { tasks: criticTense.tasks.length,
        calls: criticTense.calls, applied: criticTense.applied,
        unresolved: criticTense.unresolved } : null })
    if (gate.pass && !criticBlock.length && !grammarBlock.length) return { pass: true, blocked: false, flagged: false,
      resumeHeld: false, prepHeld: false, reportShips: true,
      shipGate: dispositionOfBlockReasons([], writerCalls),
      resume: current, audit, gate,
      iterationsUsed: iter, history, exportedText, blockReasons: [],
      writerCalls, criticTense, grammarFlags,
      estRetryCostPaise: +estRetryCostPaise.toFixed(2) }
    if (iter === maxIterations) break
    if ((criticBlock.length || grammarBlock.length) && gate.pass) break // writer cannot fix critic-unsure / guess a truncated ending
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
    if (!hasActionableRetryInstruction(instructions)) {
      history[iter].writerRetry = 'no-actionable-instruction-code-admin-only'
      break
    }
    const est = estimateRetryCostPaise(instructions)
    writerCalls += 1
    estRetryCostPaise += est.estPaise
    history[iter].writerRetry = { call: writerCalls, estCostPaise: est.estPaise,
      instructionChars: instructions.length, failChecks: gate.fails.map((f) => f.check) }
    const out = opts.writerRetryFn({ resume: current, fails: gate.fails,
      instructions, iteration: iter + 1 })
    const next = out?.resume || out
    if (!next) break
    if (JSON.stringify(next) === JSON.stringify(current)) {
      history[iter].writerRetry = { ...history[iter].writerRetry, stopped: 'no-change-stop' }
      break
    }
    current = next
  }
  let { audit, gate, exportedText } = gateOfResume(current, opts.gateOpts)
  const criticBlock = criticTense?.unresolved?.length
    ? criticTense.unresolved.map((u) => ({ check: 'critic-tense-fallback',
        detail: `[${u.key}] "${u.word}" ${u.reason} — block/admin, never guess` })) : []
  let grammarBlock = grammarBlockOf(current)
  let summaryFallback = null
  if (deferSummaryRebuild
      && !(gate.pass && !criticBlock.length && !grammarBlock.length)) {
    const fb = trySummaryRebuildFallback(current, opts.gateOpts,
      opts.enforceOpts || {},
      gate.fails.length + grammarBlock.length)
    if (fb) {
      summaryFallback = { attempted: true, applied: fb.applied,
        failsBefore: gate.fails.length + grammarBlock.length,
        failsAfter: fb.failCount, kept: fb.kept }
      if (fb.kept) {
        current = fb.resume; audit = fb.audit; gate = fb.gate
        exportedText = fb.exportedText; grammarBlock = fb.grammarBlock
      }
      history.push({ iteration: history.length, summaryFallback,
        pass: gate.pass, fails: gate.fails, writerCallsSoFar: writerCalls })
    }
  }
  const pass = gate.pass && !criticBlock.length && !grammarBlock.length
  const finalBlockReasons = pass ? []
    : [...gate.fails, ...criticBlock, ...grammarBlock]
  const shipGate = dispositionOfBlockReasons(finalBlockReasons, writerCalls)
  return { pass, blocked: !pass, flagged: shipGate.flagged,
    resumeHeld: shipGate.resumeHeld, prepHeld: shipGate.prepHeld,
    reportShips: true, shipGate,
    resume: current, audit, gate,
    iterationsUsed: history.length - 1, history, exportedText,
    blockReasons: finalBlockReasons,
    writerCalls, criticTense, grammarFlags, summaryFallback,
    estRetryCostPaise: +estRetryCostPaise.toFixed(2) }
}

export async function runGateRepairLoop(resume, {
  maxIterations = 4, maxWriterCalls = 3, writerRetryFn = null,
  criticTenseFn = null, requireCriticTense = false,
  gateOpts = {}, enforceOpts = {}, shipGateRepairOpts = {},
} = {}) {
  let current = resume
  const history = []
  let writerCalls = 0
  let estRetryCostPaise = 0
  let criticTense = null
  const grammarFlags = []
  const deferSummaryRebuild = Boolean(writerRetryFn) && maxWriterCalls > 0
  for (let iter = 0; iter <= maxIterations; iter++) {
    const enforced = enforceAll(current,
      { ...enforceOpts, deferSummaryRebuild })
    const shipRepair = repairFinalShipGate(
      deterministicRepairs(enforced.resume, []).resume,
      shipGateRepairOpts)
    current = shipRepair.resume
    for (const f of shipRepair.grammarFlags || [])
      if (!grammarFlags.some((g) => g.key === f.key && g.kind === f.kind))
        grammarFlags.push(f)
    if (!criticTense && (criticTenseFn || requireCriticTense)) {
      criticTense = await runCriticTenseFallback(current, criticTenseFn)
      current = criticTense.resume
    }
    const { audit, gate, exportedText } = gateOfResume(current, gateOpts)
    const criticBlock = criticTense?.unresolved?.length
      ? criticTense.unresolved.map((u) => ({ check: 'critic-tense-fallback',
          detail: `[${u.key}] "${u.word}" ${u.reason} — block/admin, never guess` })) : []
    const grammarBlock = grammarBlockOf(current)
    history.push({ iteration: iter,
      pass: gate.pass && !criticBlock.length && !grammarBlock.length,
      fails: [...gate.fails, ...criticBlock, ...grammarBlock],
      grammarFlags: [...grammarFlags],
      warns: gate.warns.map((w) => w.check), enforcementApplied: enforced.applied,
      writerCallsSoFar: writerCalls,
      criticTense: criticTense ? { tasks: criticTense.tasks.length,
        calls: criticTense.calls, applied: criticTense.applied,
        unresolved: criticTense.unresolved } : null })
    if (gate.pass && !criticBlock.length && !grammarBlock.length) return { pass: true, blocked: false, flagged: false,
      resumeHeld: false, prepHeld: false, reportShips: true,
      shipGate: dispositionOfBlockReasons([], writerCalls),
      resume: current, audit, gate,
      iterationsUsed: iter, history, exportedText, blockReasons: [],
      writerCalls, criticTense, grammarFlags,
      estRetryCostPaise: +estRetryCostPaise.toFixed(2) }
    if (iter === maxIterations) break
    if ((criticBlock.length || grammarBlock.length) && gate.pass) break // writer cannot fix critic-unsure / guess a truncated ending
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
    if (JSON.stringify(next) === JSON.stringify(current)) {
      history[iter].writerRetry = { ...history[iter].writerRetry, stopped: 'no-change-stop' }
      break
    }
    current = next
  }
  let { audit, gate, exportedText } = gateOfResume(current, gateOpts)
  const criticBlock = criticTense?.unresolved?.length
    ? criticTense.unresolved.map((u) => ({ check: 'critic-tense-fallback',
        detail: `[${u.key}] "${u.word}" ${u.reason} — block/admin, never guess` })) : []
  let grammarBlock = grammarBlockOf(current)
  let summaryFallback = null
  if (deferSummaryRebuild
      && !(gate.pass && !criticBlock.length && !grammarBlock.length)) {
    const fb = trySummaryRebuildFallback(current, gateOpts, enforceOpts,
      gate.fails.length + grammarBlock.length)
    if (fb) {
      summaryFallback = { attempted: true, applied: fb.applied,
        failsBefore: gate.fails.length + grammarBlock.length,
        failsAfter: fb.failCount, kept: fb.kept }
      if (fb.kept) {
        current = fb.resume; audit = fb.audit; gate = fb.gate
        exportedText = fb.exportedText; grammarBlock = fb.grammarBlock
      }
      history.push({ iteration: history.length, summaryFallback,
        pass: gate.pass, fails: gate.fails, writerCallsSoFar: writerCalls })
    }
  }
  const pass = gate.pass && !criticBlock.length && !grammarBlock.length
  const finalBlockReasons = pass ? []
    : [...gate.fails, ...criticBlock, ...grammarBlock]
  const shipGate = dispositionOfBlockReasons(finalBlockReasons, writerCalls)
  return { pass, blocked: !pass, flagged: shipGate.flagged,
    resumeHeld: shipGate.resumeHeld, prepHeld: shipGate.prepHeld,
    reportShips: true, shipGate,
    resume: current, audit, gate,
    iterationsUsed: history.length - 1, history, exportedText,
    blockReasons: finalBlockReasons,
    writerCalls, criticTense, grammarFlags, summaryFallback,
    estRetryCostPaise: +estRetryCostPaise.toFixed(2) }
}
