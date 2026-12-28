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
import { extractNumberTokens, repairBulletTense } from './rewriteGuards.js'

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
    if (known.size && !b.isNewAdded && id && !known.has(id)) {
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
      if (dropped.length || qualifierLost) {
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
    const declaredTokens = declared.flatMap((d) => extractNumberTokens(String(d)))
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

/** Ship gate: judge/code errors block admin send, never ship silently. */
export function computeShipGate({ diagnosisStatus = null, codeErrors = [],
  criticUnresolved = false, deterministicIssues = [] } = {}) {
  const reasons = []
  if (diagnosisStatus && diagnosisStatus !== 'SUCCESS') {
    reasons.push(`diagnosis_${String(diagnosisStatus).toLowerCase()}`)
  }
  for (const e of codeErrors || []) reasons.push(`code_${e.type || 'error'}`)
  // criticUnresolved alone is routine admin review (stand-in echo /
  // review-level issues); it blocks only with a hard error below,
  // otherwise every report would be blocked and gate means nothing.
  if (criticUnresolved && (codeErrors || []).length) reasons.push('critic_unresolved')
  for (const i of deterministicIssues || []) {
    if (i.severity === 'error') reasons.push(`deterministic_${i.type || 'error'}`)
  }
  const unique = [...new Set(reasons)]
  return {
    blocked: unique.length > 0,
    reasons: unique,
    action: unique.length
      ? 'Do not send resume/prep to candidate until admin review fixes or accepts each reason.'
      : 'Clear to send after normal admin check.',
  }
}

export default { dedupeSkillsWall, repairGuardErrors, computeShipGate }
