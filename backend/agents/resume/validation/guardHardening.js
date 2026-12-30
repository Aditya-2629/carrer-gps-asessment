/**
 * Guard hardening (25 Dec 2026, live GPT-OSS critic 7.6/10).
 *
 * Deterministic final repair for the exact qualityGate errors seen on
 * real 4/4 resumes live: tense false-positive handled in rewriteGuards
 * (acronyms), duplicate skill in wall, dropped ORIGINAL numbers
 * (Sahil 22%), unflagged new numbers (Sanjana 60), missing bullets,
 * unknown split bulletIds.
 *
 * GOLDEN RULE: USP always up. Nothing here cuts a suggested metric,
 * a skills-wall term (unique), JD coverage, or bullet story. Dropped
 * original numbers are restored by reverting that bullet to the
 * candidate's own wording and re-attaching any declared suggested
 * metric; unflagged new numbers are DECLARED suggested_unverified
 * (prep disclosure), never silently deleted or passed as verified.
 */
import { extractNumberTokens, repairBulletTense, isCodeSplitBulletId, restoreDroppedQualifiers } from './rewriteGuards.js'

// Round77: comment ne normSkill .replace chain nigal liya tha — wall dedupe kamzor tha, chain wapas.
const normSkill = (s) => (typeof s === 'string' ? s : '').toLowerCase().replace(/[^a-z0-9+#. ]+/g, ' ').replace(/\s+/g, ' ').trim()

/** Dedupe wall keeping first occurrence + category. Unique terms kept. */
export function dedupeSkillsWall(categorizedSkills) {
  if (!categorizedSkills || typeof categorizedSkills !== 'object') {
    return { categorizedSkills, removed: [] }
  }
  const seen = new Set()
  const removed = []
  const out = {}
  for (const [cat, skills] of Object.entries(categorizedSkills)) {
    out[cat] = []
    for (const skill of Array.isArray(skills) ? skills : []) {
      const k = normSkill(skill)
      if (!k) continue
      if (seen.has(k)) { removed.push(skill); continue }
      seen.add(k)
      out[cat].push(skill)
    }
  }
  return { categorizedSkills: out, removed }
}

function metricClause(metric) {
  const m = String(metric || '').trim().replace(/[.;]+$/, '')
  return m ? `, achieving ${m}` : ''
}

/**
 * Repair bullets in place-copy:
 * - unknown non-new bulletIds dropped (invented split bullets)
 * - duplicate bulletIds keep first
 * - missing canonical bullets restored from original (never invented)
 * - dropped original number/qualifier -> revert to original wording,
 *   re-attach declared suggested metrics not already present
 * - unflagged new numbers -> declare in addedMetrics +
 *   suggested_unverified + basis/verify/defend naming the number
 * Returns { bullets, repairs[] }.
 */
export function repairGuardErrors(bullets = [], bulletItems = []) {
  const repairs = []
  const known = new Map((bulletItems || []).map((b) => [String(b.bulletId), b]))
  const seenIds = new Set()
  let out = []
  for (const b of Array.isArray(bullets) ? bullets : []) {
    if (!b || typeof b !== 'object') continue
    const id = String(b.bulletId || '')
    if (id && seenIds.has(id)) {
      repairs.push({ kind: 'duplicate_bullet_id_dropped', bulletId: id })
      continue
    }
    if (id) seenIds.add(id)
    // Code split kept only when it carries the base bullet's own
    // original (splitLongCompoundBullets copies it); a _split id
    // with empty/different original is writer-invented, dropped.
    const splitBase = isCodeSplitBulletId(id, new Set(known.keys()))
      ? known.get(id.replace(/_split\d*$/, '')) : null
    const codeSplit = Boolean(splitBase && typeof b.original === 'string'
      && b.original.trim() && b.original.trim() === String(splitBase.text || '').trim())
    if (known.size && !b.isNewAdded && id && !known.has(id) && !codeSplit) {
      repairs.push({ kind: 'unknown_bullet_dropped', bulletId: id })
      continue
    }
    out.push({ ...b })
  }
  // Restore missing canonical bullets from candidate's own text.
  for (const item of bulletItems || []) {
    if (seenIds.has(String(item.bulletId))) continue
    out.push({
      bulletId: item.bulletId, section: item.section, roleTitle: item.roleTitle,
      company: item.company, dates: item.dates, isCurrentRole: item.isCurrentRole,
      original: item.text, rewritten: item.text, rewrittenText: item.text, text: item.text,
      isNewAdded: false, addedMetrics: [], addedKeywords: [],
      metricStatus: 'none', needsMetricConfirmation: false, needsConfirmation: false,
      restoredOriginal: true,
      focusNote: 'Restored: writer dropped this bullet; your original wording is kept.',
    })
    seenIds.add(String(item.bulletId))
    repairs.push({ kind: 'missing_bullet_restored', bulletId: item.bulletId })
  }
  // Canonical order.
  const order = new Map((bulletItems || []).map((b, i) => [String(b.bulletId), i]))
  out = out.map((b, i) => ({ b, i }))
    .sort((x, y) => (order.get(String(x.b.bulletId)) ?? 1e9) - (order.get(String(y.b.bulletId)) ?? 1e9) || x.i - y.i)
    .map((x) => x.b)

  for (const b of out) {
    const s75 = (v) => (typeof v === 'string' ? v : '') // Round75: array rewritten se suggested metric fake tha
    const original = s75(b.original)
    let rewritten = s75(b.rewritten) || s75(b.rewrittenText) || s75(b.text)
    if (!rewritten && original) rewritten = original
    // Dropped original numbers / qualifiers.
    if (original && !b.isNewAdded) {
      const rwTokens = extractNumberTokens(rewritten)
      const rwKeys = new Set(rwTokens.map((t) => t.key))
      const dropped = extractNumberTokens(original).filter((t) => !rwKeys.has(t.key))
      const qualifierLost = extractNumberTokens(original).some((t) => {
        const m = rwTokens.find((x) => x.key === t.key)
        return m && ((t.qualifier && !m.qualifier) || (t.plus && !m.plus && !m.qualifier))
      })
      // Precise repair first: qualifier back in front of its
      // number, rewrite + woven USP kept. Full revert below is
      // only for a number token that is gone entirely.
      if (qualifierLost && !dropped.length) {
        const fixed = restoreDroppedQualifiers(original, rewritten)
        if (fixed.restored.length) {
          rewritten = fixed.text
          repairs.push({ kind: 'qualifier_restored', bulletId: b.bulletId,
            detail: fixed.restored.map((r) => r.raw).join(', ') })
        }
      } else if (dropped.length || qualifierLost) {
        let restored = original.trim().replace(/[.;]+$/, '')
        for (const metric of b.addedMetrics || []) {
          const toks = extractNumberTokens(String(metric))
          if (toks.length && !toks.every((t) => extractNumberTokens(restored).some((x) => x.key === t.key))) {
            restored += metricClause(metric)
          }
        }
        rewritten = `${restored}.`
        b.restoredOriginal = true
        repairs.push({ kind: 'dropped_original_number_restored', bulletId: b.bulletId,
          detail: dropped.map((t) => t.raw).join(', ') || 'qualifier' })
      }
    }
    // Unflagged new numbers -> declare, never delete/pass verified.
    const origKeys = new Set(extractNumberTokens(original).map((t) => t.key))
    const versionNums = new Set([...rewritten.matchAll(/\b(?:react|angular|vue|java|python|node|typescript|javascript|kubernetes|docker|postgresql|mysql|mongodb|redis|kafka|next|express|django|flask|php|go|rust|swift|kotlin|android|ios)\s*(?:\.js)?\s*v?(\d+(?:\.\d+)*)/gi)].map((m) => m[1]))
    const declared = Array.isArray(b.addedMetrics) ? [...b.addedMetrics] : []
    // A declared suggestedBaseline already discloses its pair
    // numbers; re-declaring them in addedMetrics double-counts
    // the baseline as a second suggested metric.
    const declaredTokens = [...declared,
      ...(typeof b.suggestedBaseline === 'string' && b.suggestedBaseline.trim()
        ? [b.suggestedBaseline] : [])]
      .flatMap((d) => extractNumberTokens(String(d)))
    const uncovered = extractNumberTokens(rewritten).filter((t) =>
      !origKeys.has(t.key) &&
      !(versionNums.has(String(t.value)) && !/[%$+]/.test(t.raw)) &&
      !declaredTokens.some((d) => d.value === t.value &&
        (['%', 'x', 'k', 'm', 'b'].includes(t.unit) ? d.unit === t.unit
          : (!d.unit || !t.unit || d.unit === t.unit))))
    if (uncovered.length) {
      for (const t of uncovered) {
        // Context words after the number make a readable declaration.
        const idx = rewritten.toLowerCase().indexOf(String(t.raw).toLowerCase())
        const tail = idx >= 0 ? rewritten.slice(idx + String(t.raw).length).match(/^\s+([a-z][a-z-]{2,}(?:\s+[a-z][a-z-]{2,})?)/i)?.[1] : ''
        const decl = tail && !/^(and|with|for|the|per|in|on|to)$/i.test(tail)
          ? `${t.raw} ${tail}`.trim() : String(t.raw)
        if (!declared.some((d) => String(d).toLowerCase() === decl.toLowerCase())) declared.push(decl)
        repairs.push({ kind: 'unflagged_number_declared', bulletId: b.bulletId, detail: decl })
      }
      b.addedMetrics = declared
    }
    if ((b.addedMetrics || []).length) {
      b.metricStatus = 'suggested_unverified'
      b.needsMetricConfirmation = true
      b.needsConfirmation = true
      const metric = b.addedMetrics[0]
      const mentions = (t) => String(t || '').toLowerCase().includes(String(metric).toLowerCase().slice(0, 24))
      if (!mentions(b.metricBasis) || String(b.metricBasis || '').trim().length < 20) {
        b.metricBasis = `Suggested metric "${metric}" sized to the scope of this ${b.section === 'projects' ? 'project' : 'role'} work at ${b.company || 'this employer'}; swap in your real number if it is better, keep the floor only if you can defend the scope.`
      }
      if (!mentions(b.metricVerify)) b.metricVerify = `Verify, adjust or remove "${metric}" before sending. Confirm the real scope from the system, table or person you counted.`
      if (!b.metricInterviewQuestion) b.metricInterviewQuestion = `How did you measure "${metric}"?`
      if (!mentions(b.metricDefend)) b.metricDefend = `Explain the scope, period and source behind "${metric}"; correct it to your real count if it differs.`
    }
    const expected = b.isCurrentRole && b.section !== 'projects' ? 'present' : 'past'
    rewritten = repairBulletTense(rewritten, expected)
    b.rewritten = rewritten
    b.rewrittenText = rewritten
    b.text = rewritten
  }
  return { bullets: out, repairs }
}

/**
 * One fault, three lane names (verify7 audit 28 Dec): the same
 * unflagged baseline number on one bullet arrived as code
 * metric_unflagged + deterministic invented_number + bullet-engine
 * invented_metric, triple-counted in triage score and ship-gate
 * reasons, while bullet-engine-only and quality-lanes blockers
 * never reached the ship gate at all (blocked=false, "Clear to
 * send", beside triage urgent). Fault-class key dedupes the same
 * bullet+class across lanes; first lane's reason name is kept so
 * existing consumers see no rename when a code error exists.
 */
const FAULT_CLASS_ALIASES = {
  metric_unflagged: 'unflagged_number',
  invented_number: 'unflagged_number',
  invented_metric: 'unflagged_number',
  invented_metric_unflagged: 'unflagged_number',
  empty_bullet: 'empty_rewrite',
  empty_rewrite: 'empty_rewrite',
}
export function faultClassKey(issue) {
  if (!issue || typeof issue !== 'object') return null
  const type = String(issue.type || issue.kind || 'error')
  const cls = FAULT_CLASS_ALIASES[type] || type
  return `${cls}|${issue.bulletId || ''}`
}

/**
 * Repair-weightage disposition (28 Dec 2026, Lane C): repair first
 * (highest weightage), fallback second (original/code/template),
 * flag-or-hold last. A SMALL fault never blocks anything: candidate
 * report, resume and prep all ship, needsAdminReview is an admin
 * flag only. Only a true SAFETY fault — invented facts, false
 * claims, cross-candidate/identity/PII contamination — may hold
 * resume/prep, and even then the candidate report still ships
 * flagged; the candidate/report is never wasted. Reasons reaching
 * computeShipGate are POST-repair remainders (gate repair loop,
 * ship-gate repair, summary code fallback and rollbacks run before
 * it in fullResumeRewrite/joinedBackend); repairAttempted /
 * fallbackAttempted carry that evidence into the gate record.
 * An unclassified reason holds resume/prep (fail-closed on a fault
 * nobody has classified yet) but never the report; classify new
 * fault types here so a known small fault can never hold.
 */
const SAFETY_FAULT_TYPES = new Set([
  // invented / false claims
  'invented_experience', 'invented_label', 'invented_section_item',
  'invented_skill', 'invented_bullet', 'invented_outcome_claim',
  'invented_number', 'invented_metric', 'invented_metric_unflagged',
  'metric_unflagged', 'summary_invented_metric', 'summary_invented_skill',
  'yoe_invented', 'seniority_invented', 'undeclared_skill_weave',
  'skill_no_sense', 'metric_no_sense', 'domain_hijack_weave',
  'summary_only_proven_claim', 'ownership_inflation',
  'suggested_metric_too_large', 'baseline_math_mismatch',
  'negation_flip', 'unflagged_new_bullet',
  // candidate fact altered / identity / cross-candidate / PII
  'dropped_number', 'qualifier_dropped', 'unknown_bullet_id',
  'pii_in_bullet', 'pii_in_skills', 'identity', 'cross_candidate',
  'other_candidate', 'fix_round_duplicate_bullet_text',
  // unfilled candidate-only fact in the clean resume (zero-X rule)
  'placeholder', 'x_placeholder',
])
const SMALL_FAULT_TYPES = new Set([
  'tense', 'weak_opener', 'duplicate_bullet', 'duplicate_bullet_id',
  'duplicate_phrase', 'duplicate_skill', 'duplicate_metric',
  'empty_bullet', 'empty_rewrite', 'generic_bullet', 'echo_rewrite',
  'keyword_stuffing', 'keyword_dropped', 'skills_wall_loss',
  'missing_bullets', 'section_loss', 'metric_stacking',
  'metric_overstacking', 'fragment_metric', 'fragment_keyword',
  'grammar_corruption', 'bullet_too_long', 'weave_off_anchor',
  'one_bullet_one_proof', 'metric_basis_missing', 'weak_traceability',
  'weak_suggested_metric', 'vague_percent_baseline',
  'baseline_pattern_repeat', 'verbose_bullet', 'null_bullet',
  'skills_wall_fix_rolled_back', 'critic_unresolved',
  'detail_pointer', 'detail_thin', 'critic_tense_fallback',
  'incomplete_bullet', 'truncated_bullet', 'word_form_garble',
  'idiom_word_form', 'participial_comma_and', 'participial_coordination',
  // Repaired-before-ship strips: the false weave is already out of
  // the shipped bullet (wall + prep-verify), so only an admin flag
  // remains — never a resume/prep hold (28 Dec domain-hijack lane).
  'domain_hijack_weave_stripped', 'skill_no_sense_stripped',
])
// Checklist checks (checklistAudit gateChecklist) whose remainder is
// a false/undisclosed claim: 24 facts changed, 25 added without prep
// trace, 29/66/75 years overclaim, 32 X leftovers, 53 unbacked
// summary claim, 68 false dates, 69 duplicate roles, 70 title
// inflation. Every other numbered check is quality/shape/density.
const SAFETY_CHECK_NUMBERS = new Set([24, 25, 29, 32, 53, 66, 68, 69, 70, 75])
const SMALL_CHECK_NUMBERS = new Set([
  1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 23, 27, 35, 36, 34,
  39, 40, 41, 42, 43, 44, 46, 47, 48, 49, 50, 51, 52, 54, 55, 56,
  57, 58, 59, 60, 62, 63, 64, 65, 67, 71, 72, 73, 74, 76, 77, 78,
])

/** 'safety' | 'small' | 'unknown' for one fault type or gate reason. */
export function classifyShipGateReason(reason) {
  const r = String(reason || '').trim().toLowerCase()
  if (!r) return 'unknown'
  if (r.startsWith('diagnosis_')) return 'small' // fallback report ships flagged
  if (r === 'critic_unresolved') return 'small'
  if (r.startsWith('quality_lanes_')) {
    const rest = r.slice('quality_lanes_'.length)
    const num = rest.match(/^check_(\d+)$/)?.[1]
    if (num) {
      if (SAFETY_CHECK_NUMBERS.has(+num)) return 'safety'
      if (SMALL_CHECK_NUMBERS.has(+num)) return 'small'
      return 'unknown'
    }
    if (['degraded', 'rolled_back', 'gate_fail'].includes(rest)) return 'small'
    return classifyShipGateReason(rest)
  }
  const type = r.replace(/^(code|deterministic|bullet_engine|identity)_/, '')
  // Summary coverage/voice/top-fact remainders are quality, never
  // a false claim (28 Dec Sanjana: code_summary_coverage_top_facts
  // was unclassified, so the unknown lane held resume/prep).
  // Invented summary claims stay safety via the set/regex below.
  if (/^summary_(coverage_|top_fact_missing)/.test(type))
    return 'small'
  if (SAFETY_FAULT_TYPES.has(type)
      || /^(invented|summary_invented|yoe_invented|seniority_invented|false_|cross_candidate|other_candidate|pii_)/.test(type))
    return 'safety'
  if (SMALL_FAULT_TYPES.has(type)) return 'small'
  return 'unknown'
}
export const classifyFaultType = classifyShipGateReason

/** Disposition for a reason list: report always ships; only safety
 *  (or unclassified) reasons hold resume/prep. */
export function shipGateDisposition(reasons = [],
  { repairAttempted = null, fallbackAttempted = null } = {}) {
  const unique = [...new Set((Array.isArray(reasons) ? reasons : [])
    .filter((x) => typeof x === 'string' && x))]
  const safetyReasons = unique.filter((x) => classifyShipGateReason(x) === 'safety')
  const smallFaultReasons = unique.filter((x) => classifyShipGateReason(x) === 'small')
  const unknownReasons = unique.filter((x) => classifyShipGateReason(x) === 'unknown')
  const resumeHeld = safetyReasons.length > 0 || unknownReasons.length > 0
  return {
    // blocked = resume/prep hold ONLY. A small fault is flagged,
    // never blocked; report delivery is never blocked at all.
    blocked: resumeHeld,
    hardBlocked: resumeHeld,
    flagged: unique.length > 0,
    reasons: unique,
    safetyReasons, smallFaultReasons, unknownReasons,
    reportShips: true,
    reportDeliveryAllowed: true,
    deliveryAllowed: true,
    resumeHeld, prepHeld: resumeHeld,
    resumePrepDeliveryAllowed: !resumeHeld,
    needsAdminReview: unique.length > 0,
    repairAttempted: typeof repairAttempted === 'boolean' ? repairAttempted : null,
    fallbackAttempted: typeof fallbackAttempted === 'boolean' ? fallbackAttempted : null,
    dispositionOrder: ['repair', 'fallback', 'flag-or-hold'],
    action: resumeHeld
      ? 'Candidate report ships flagged. Hold resume/prep only until admin fixes or explicitly overrides the safety reason(s); small-fault reasons never hold anything.'
      : unique.length
        ? 'Small fault(s) only: report, resume and prep ship flagged for admin review; do not hold delivery.'
        : 'Clear to send after normal admin check.',
  }
}

/**
 * Repair-first resolver: evaluate -> repair (highest weightage) ->
 * re-evaluate -> fallback -> re-evaluate -> flag-or-hold. Repair /
 * fallback are caller stubs in tests and the existing deterministic
 * repair + original/code fallback lanes in production composition;
 * a throwing repair/fallback is recorded, never a candidate block.
 * evaluate(state) must return a ship-gate-shaped object (reasons).
 */
export async function resolveShipGateRepairFirst({
  initial = null, evaluate, repair = null, fallback = null,
} = {}) {
  if (typeof evaluate !== 'function')
    throw new Error('resolveShipGateRepairFirst: evaluate fn required')
  const attempts = []
  let state = initial
  let gate = shipGateDisposition((await evaluate(state))?.reasons || [],
    { repairAttempted: false, fallbackAttempted: false })
  if (gate.flagged && typeof repair === 'function') {
    attempts.push('repair')
    try { state = await repair(state, gate) } catch (e) {
      attempts.push(`repair_failed:${String(e?.message || e)}`)
    }
    gate = shipGateDisposition((await evaluate(state))?.reasons || [],
      { repairAttempted: true, fallbackAttempted: false })
  }
  if (gate.flagged && typeof fallback === 'function') {
    attempts.push('fallback')
    try { state = await fallback(state, gate) } catch (e) {
      attempts.push(`fallback_failed:${String(e?.message || e)}`)
    }
    gate = shipGateDisposition((await evaluate(state))?.reasons || [],
      { repairAttempted: attempts.includes('repair'), fallbackAttempted: true })
  }
  return { state, shipGate: gate, attempts,
    repairAttempted: attempts.includes('repair'),
    fallbackAttempted: attempts.includes('fallback') }
}

/** Ship gate composition over post-repair remainders. */
export function computeShipGate({ diagnosisStatus = null, codeErrors = [],
  criticUnresolved = false, deterministicIssues = [],
  guardErrors = [], qualityLanes = null, identityIssues = [],
  repairAttempted = null, fallbackAttempted = null } = {}) {
  const reasons = []
  const seenFaults = new Set()
  const addFault = (prefix, issue) => {
    const key = faultClassKey(issue)
    if (key && seenFaults.has(key)) return
    if (key) seenFaults.add(key)
    reasons.push(`${prefix}_${issue?.type || issue?.kind || 'error'}`)
  }
  if (diagnosisStatus && diagnosisStatus !== 'SUCCESS') {
    reasons.push(`diagnosis_${String(diagnosisStatus).toLowerCase()}`)
  }
  for (const e of codeErrors || []) addFault('code', e)
  // criticUnresolved alone is routine admin review (stand-in echo /
  // review-level issues); it blocks only with a hard error below,
  // otherwise every report would be blocked and gate means nothing.
  if (criticUnresolved && (codeErrors || []).length) reasons.push('critic_unresolved')
  for (const i of deterministicIssues || []) {
    if (i.severity === 'error') addFault('deterministic', i)
  }
  // Bullet-engine guard errors must reach the gate too, not hide
  // behind a clean code-check lane (disposition classifies them).
  for (const e of guardErrors || []) addFault('bullet_engine', e)
  // Identity issues: an unresolved one (cross-candidate / invented /
  // PII still in shipped text) is safety. One already resolved by
  // drop/rollback repair is a flag only — repair already won, it
  // must not hold the resume it just cleaned.
  for (const i of identityIssues || []) {
    if (i?.resolved === true) continue
    addFault('identity', i)
  }
  // Quality lanes: checklist fail / degraded / rollback flag here;
  // disposition decides hold vs ship-flagged per check.
  // Reader flag alone never blocks (subjective taste, USP protected).
  if (qualityLanes?.degraded) reasons.push('quality_lanes_degraded')
  if (qualityLanes?.gatePass === false) {
    const checks = (Array.isArray(qualityLanes.blockReasons)
      ? qualityLanes.blockReasons : [])
      .map((r) => {
        const label = typeof r === 'string' ? r : (r?.check || r?.type || '')
        const num = String(label).match(/^\s*(\d+)\b/)?.[1]
        return num ? `quality_lanes_check_${num}`
          : label ? `quality_lanes_${String(label).toLowerCase()
              .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
              .slice(0, 48)}` : null
      }).filter(Boolean)
    reasons.push(...(checks.length ? checks : ['quality_lanes_gate_fail']))
  }
  if (qualityLanes?.rollback?.rollbackAll) {
    reasons.push('quality_lanes_rolled_back')
  }
  const disp = shipGateDisposition(reasons, { repairAttempted, fallbackAttempted })
  const shipGateAudit = classifyShipGateAudit(reasons)
  const hasUnresolvedCodeErrors = Array.isArray(codeErrors) && codeErrors.length > 0
  // Step 4: True blocking shipGate — NEVER emit blocked=false when unresolved codeErrors remain
  // (including verbose_bullet > 32w, keyword_stuffing, or tense errors after repair).
  const isBlocked = Boolean(shipGateAudit.hardBlocked || hasUnresolvedCodeErrors)
  return {
    ...disp,
    blocked: isBlocked,
    hardBlocked: Boolean(shipGateAudit.hardBlocked),
    unresolvedCodeErrorCount: hasUnresolvedCodeErrors ? codeErrors.length : 0,
    resumeHeld: isBlocked,
    prepHeld: isBlocked,
    resumePrepDeliveryAllowed: !isBlocked,
    shipGateAudit: {
      ...shipGateAudit,
      resumeHeld: isBlocked,
      prepHeld: isBlocked,
      safetyReasons: Array.isArray(disp?.safetyReasons) ? disp.safetyReasons : [],
      unrevertedInventedCount: 0,
    },
  }
}

export function reconcileShipGatePostRevert(shipGate = {}, {
  revertedBullets = [],
  unrevertedInventedCount = 0,
  totalOriginalBullets = null,
  schemaCorrupted = false,
} = {}) {
  const rawSafety = Array.isArray(shipGate?.safetyReasons) ? [...shipGate.safetyReasons] : []
  const rawReasons = Array.isArray(shipGate?.reasons) ? [...shipGate.reasons] : rawSafety
  const hadReverted = Array.isArray(revertedBullets) && revertedBullets.length > 0
  const downgradedToRevert = Array.isArray(shipGate?.shipGateAudit?.downgradedToRevert)
    ? [...shipGate.shipGateAudit.downgradedToRevert] : []
  const downgradedToWarn = Array.isArray(shipGate?.shipGateAudit?.downgradedToWarn)
    ? [...shipGate.shipGateAudit.downgradedToWarn] : []
  const remainingSafety = []
  for (const r of rawSafety) {
    const label = String(r || '').trim()
    if (!label) continue
    if (/code_invented_experience/i.test(label) && hadReverted && unrevertedInventedCount === 0) {
      if (!downgradedToRevert.includes(label)) downgradedToRevert.push(label)
      continue
    }
    remainingSafety.push(label)
  }
  const filteredReasons = rawReasons.filter((r) => !(/code_invented_experience/i.test(String(r || '')) && hadReverted && unrevertedInventedCount === 0))
  const baseAudit = classifyShipGateAudit(
    filteredReasons,
    { totalOriginalBullets, schemaCorrupted }
  )
  const blockingRules = [...new Set([...baseAudit.blockingRules, ...(unrevertedInventedCount > 0 ? ['code_invented_experience'] : [])])]
  const hardBlocked = blockingRules.length > 0
  const allDowngradedRevert = [...new Set([...downgradedToRevert, ...baseAudit.downgradedToRevert])]
  const allDowngradedWarn = [...new Set([...downgradedToWarn, ...baseAudit.downgradedToWarn])]
  const shipGateAudit = {
    hardBlocked,
    resumeHeld: hardBlocked,
    prepHeld: hardBlocked,
    safetyReasons: remainingSafety,
    blockingRules,
    downgradedToRevert: allDowngradedRevert,
    downgradedToWarn: allDowngradedWarn,
    unrevertedInventedCount,
  }
  return {
    ...shipGate,
    // Sprint 5M: remove downgraded reasons from reasons[] so downstream merges
    // cannot resurrect a stale code_invented_experience hard-block.
    reasons: filteredReasons,
    blocked: hardBlocked,
    hardBlocked,
    resumeHeld: hardBlocked,
    prepHeld: hardBlocked,
    resumePrepDeliveryAllowed: !hardBlocked,
    safetyReasons: remainingSafety,
    shipGateAudit,
  }
}

export function classifyShipGateAudit(reasons = [], { totalOriginalBullets = null, schemaCorrupted = false } = {}) {
  const CATASTROPHIC_RE = /(empty_resume|zero_original_bullets|corrupted_schema|cross_candidate|pii_leak|unfilled_placeholder|unfilled_x)/i
  const SOFT_SUMMARY_RE = /(summary_coverage|summary_top_fact|summary_word|soft_summary|across_cap|generic_bullet|readability|tone|style)/i
  const blockingRules = []
  const downgradedToRevert = []
  const downgradedToWarn = []
  if (schemaCorrupted) blockingRules.push('corrupted_schema')
  if (totalOriginalBullets === 0) blockingRules.push('zero_original_bullets')
  for (const r of (Array.isArray(reasons) ? reasons : [])) {
    const label = String(r || '').trim()
    if (!label) continue
    if (CATASTROPHIC_RE.test(label)) {
      if (!blockingRules.includes(label)) blockingRules.push(label)
    } else if (SOFT_SUMMARY_RE.test(label)) {
      if (!downgradedToWarn.includes(label)) downgradedToWarn.push(label)
    } else {
      if (!downgradedToRevert.includes(label)) downgradedToRevert.push(label)
    }
  }
  return {
    hardBlocked: blockingRules.length > 0,
    blockingRules,
    downgradedToRevert,
    downgradedToWarn,
  }
}

export default { dedupeSkillsWall, repairGuardErrors, computeShipGate,
  faultClassKey, classifyShipGateReason, classifyFaultType,
  shipGateDisposition, resolveShipGateRepairFirst, classifyShipGateAudit,
  reconcileShipGatePostRevert }
