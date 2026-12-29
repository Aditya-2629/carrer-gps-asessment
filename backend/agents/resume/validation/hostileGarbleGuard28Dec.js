/**
 * Hostile-writer garble guard (28 Dec 2026, stub tod-phod).
 * A GPT-OSS-like writer that skips the brief and a repair lane that
 * hands faults back unchanged still shipped, on the exact final
 * bullets: markdown tails ("features* using core tools and ##
 * reporting."), tense-mix garble clauses ("and is delivering and
 * delivered the results while builds and built the workflow"),
 * truncated fragments merged with later insertions ("giving em
 * covering about, across 20+ views", "production planni covering
 * about, using MRP") and dropped original numbers (truncated/thin
 * rewrites losing the candidate's own metric = safety hold).
 * Simple loop: code critic names the exact span, this deterministic
 * repair fixes that span only, admin flag records it. Small fault
 * never blocks the report; original numbers are never removed —
 * a bullet that lost one reverts to the candidate's original text
 * with declarations cleared (declared == shipped truth).
 * Dynamic/rule-based only, no candidate-specific patches.
 */
import { extractNumberTokens } from './rewriteGuards.js'
import {
  shippedRewriteAliasesOf, syncShippedRewriteAliases,
} from '../../../utils/emptyRewriteGuard.js'

const s = (v) => (typeof v === 'string' ? v : '')
const tidy = (t) => t.replace(/\s{2,}/g, ' ')
  .replace(/\s+([,.;:])/g, '$1').replace(/,\s*,+/g, ',')
  .replace(/,\s*\./g, '.').trim()

export function repairHostileGarbleText(text, original = '') {
  let t = s(text)
  const repairs = []
  if (!t) return { text: t, repairs }
  const apply = (kind, next) => {
    if (next !== t) { repairs.push(kind); t = next }
  }
  // Markdown tail: unpaired emphasis opening a generic tail that
  // carries a heading marker — the whole tail is writer leak.
  apply('markdown_tail_stripped', t.replace(
    /\s*\*\s+[^.]*#{1,6}\s+[^.]*\.?\s*$/i, '.'))
  // Heading marker stranded mid-sentence.
  apply('markdown_heading_stripped', t.replace(/\s+#{1,6}\s+/g, ' '))
  // Tense-mix garble clause: auxiliary+gerund coordinated with a
  // second verb form, optionally with a "while <verb> and <verb>"
  // tail. Strip the clause, keep the real bullet and any later
  // metric/weave clause that follows it.
  apply('tense_garble_clause_stripped', t.replace(
    /\s*,?\s+and\s+(?:is|are|was|were)\s+\w+ing\s+and\s+\w+[^.,;]*?(?:\s+while\s+\w+\s+and\s+\w+[^.,;]*?)?(?=,|\.|$)/i,
    ''))
  // Truncated fragment: "covering about" with no number after it
  // is a cut-off tail, never a claim ("covering about 50 pages"
  // with a number is legitimate and untouched).
  if (/covering about(?!\s*\d)/i.test(t)) {
    // Participial fragment clause: ", giving <fragment> covering
    // about" before a surviving insertion clause.
    let next = t.replace(/,\s+giving\s+[^,;]*?\bcovering about\b(?=,|;|\.|$)/i, '')
    if (next === t) {
      const origWords = new Set(s(original).toLowerCase()
        .match(/[a-z][a-z'-]*/g) || [])
      // Keep a preceding word that is original truth ("rules
      // covering about," -> "rules,"); drop a fragment word the
      // candidate never wrote ("planni covering about," -> ",").
      // "to r covering about;" -> ";" (infinitive fragment dropped).
      next = t.replace(/\s+to\s+\S{1,3}\s+covering about\b(?=,|;|\.|$)/i, '')
      if (next === t) next = t.replace(/\s+(\S+)\s+covering about\b(?=,|;|\.|$)/i,
        (m, word) => {
          const w = word.toLowerCase().replace(/[^a-z'-]/g, '')
          return origWords.has(w) ? ` ${word}` : ''
        })
    }
    apply('truncated_fragment_stripped', next)
  }
  // Dangling conjunction left by a stripped fragment
  // ("...evolving business and." -> "...evolving business.").
  apply('dangling_conjunction_stripped',
    t.replace(/\s+(?:and|with|to|for|the|a|an|of)\s*\.?$/i, '.'))
  t = tidy(t)
  if (t && !/[.!?]$/.test(t) && repairs.length) t += '.'
  return { text: t, repairs }
}

/**
 * Repair every shipped bullet alias; revert dropped-number bullets
 * to the original. Returns { bullets, flags }; input not mutated.
 */
export function repairHostileGarbleBullets(bullets = []) {
  const flags = []
  const list = (Array.isArray(bullets) ? bullets : []).map((b) => {
    if (!b || typeof b !== 'object' || Array.isArray(b) || b.locked) return b
    const aliases = shippedRewriteAliasesOf(b)
    if (!aliases.length) return b
    // Canonical shipped text is `rewritten` (alias sync after this
    // guard stamps it everywhere); a stale fuller proposedRewrite
    // must not hide a truncated rewritten from the critic.
    const before = s(b.rewritten) || aliases[0].text
    const original = s(b.original || b.originalText)
    const { text: repaired, repairs } = repairHostileGarbleText(before, original)
    let next = { ...b }
    let shipped = repaired
    // Dropped original number: precise repair is the candidate's
    // own text, declarations cleared so prep/admin never claim a
    // metric/weave that is no longer in the shipped bullet.
    if (original && !b.isNewAdded) {
      const shippedKeys = new Set(
        extractNumberTokens(shipped).map((x) => x.key))
      const dropped = extractNumberTokens(original)
        .filter((x) => !shippedKeys.has(x.key))
      if (dropped.length) {
        const droppedUnique = [...new Set(dropped.map((x) => x.raw))]
        const wovenList = Array.isArray(next.addedKeywords) ? next.addedKeywords.filter(Boolean) : []
        const candidateWithNums = `${shipped.replace(/[.!?]+$/, '').trim()} (${droppedUnique.join(', ')}).`
        const candidateWords = candidateWithNums.split(/\s+/).filter(Boolean).length
        // Phase 6S: if the rewrite carries woven keywords and stays within the
        // word ceiling (<= 45 words), preserve the dropped original number(s)
        // inline instead of discarding the entire rewritten bullet & weave.
        if (wovenList.length > 0 && candidateWords <= 45) {
          shipped = candidateWithNums
          repairs.push('dropped_number_preserved_inline')
          flags.push({
            bulletId: b.bulletId || null,
            kind: 'dropped_number_preserved_inline',
            action: `Writer dropped original number(s) ${droppedUnique.join(', ')}; restored inline to preserve verified woven keyword(s) ${wovenList.join(', ')}.`,
          })
        } else {
          shipped = original
          repairs.push('dropped_number_reverted_to_original')
          next = {
            ...next, addedMetrics: [], addedKeywords: [],
            suggestedBaseline: '', baselineBasis: '',
            metricStatus: undefined, emptyRewriteFilled: undefined,
          }
          flags.push({
            bulletId: b.bulletId || null,
            kind: 'dropped_number_reverted_to_original',
            action: `Writer dropped original number(s) ${droppedUnique.join(', ')}; shipped bullet reverted to the candidate's original text and suggested declarations cleared. Admin: rewrite this bullet by hand if you want the upgrade back; the report was not blocked.`,
          })
        }
      }
    }
    // Undeclared new numbers (code-inserted suggested metric whose
    // declaration a later lane dropped, or writer-invented):
    // declare honestly as suggested_unverified, except an oversize
    // new percent (>50%, not the candidate's own) whose clause is
    // stripped — suggested size policy, never ship it flagged-only.
    if (original && shipped !== original) {
      const origKeys = new Set(extractNumberTokens(original).map((x) => x.key))
      const declared = [...(Array.isArray(next.addedMetrics) ? next.addedMetrics : []),
        ...(s(next.suggestedBaseline) ? [next.suggestedBaseline] : [])]
      const declaredTokens = declared.flatMap((d) => extractNumberTokens(String(d)))
      const uncovered = extractNumberTokens(shipped).filter((x) =>
        !origKeys.has(x.key) &&
        // Metric-shaped only: unit, K/M/%/+/$ marker, or a large
        // count. Plain small integers are versions/steps, not sizes.
        (x.unit || /[%+$kKmM]/.test(x.raw) || Number(x.value) >= 20) &&
        !(Number(x.value) >= 1900 && Number(x.value) <= 2100 && !x.unit) &&
        // Oversize new percent is a fault even when declared as a
        // baseline; declaration only excuses normal-size metrics.
        ((x.unit === '%' && Number(x.value) > 50) ||
          !declaredTokens.some((d) => d.value === x.value &&
            (['%', 'x', 'k', 'm', 'b'].includes(x.unit)
              ? d.unit === x.unit : (!d.unit || !x.unit || d.unit === x.unit)))))
      for (const tok of uncovered) {
        const oversize = tok.unit === '%' && Number(tok.value) > 50
        if (oversize) {
          // Baseline parenthetical: "(up to about 70 % from about
          // 50)" — strip the parenthetical, keep the real claim.
          const paren = shipped.match(/\s*\([^)]*\)/)
          if (paren && paren[0].includes(tok.value)) {
            shipped = tidy(shipped.replace(paren[0], ' '))
            if (s(next.suggestedBaseline).includes(tok.value)) {
              next = { ...next, suggestedBaseline: '', baselineBasis: '' }
            }
            repairs.push('oversize_suggested_metric_stripped')
            flags.push({ bulletId: b.bulletId || null,
              kind: 'oversize_suggested_metric_stripped',
              action: `Oversize suggested baseline "${tok.raw}" (over the 50% suggested cap, not in the original) was stripped before shipping. Admin: add a defensible baseline by hand if the candidate confirms one; report not blocked.` })
            continue
          }
          const idx = shipped.indexOf(tok.raw.split(' ')[0])
          const clauseStart = idx > 0 ? shipped.lastIndexOf(',', idx) : -1
          if (clauseStart > 20) {
            const clause = shipped.slice(clauseStart)
            const clauseOrigNums = extractNumberTokens(clause)
              .filter((x) => origKeys.has(x.key))
            if (!clauseOrigNums.length) {
              shipped = tidy(shipped.slice(0, clauseStart)) + '.'
              if (s(next.suggestedBaseline).includes(tok.value)) {
                next = { ...next, suggestedBaseline: '', baselineBasis: '' }
              }
              repairs.push('oversize_suggested_metric_stripped')
              flags.push({ bulletId: b.bulletId || null,
                kind: 'oversize_suggested_metric_stripped',
                action: `Oversize suggested metric "${tok.raw}" (over the 50% suggested cap, not in the original) was stripped with its clause before shipping. Admin: add a defensible size by hand if the candidate confirms one; report not blocked.` })
              continue
            }
          }
        }
        next = { ...next,
          addedMetrics: [...(Array.isArray(next.addedMetrics) ? next.addedMetrics : []), tok.raw],
          metricStatus: 'suggested_unverified',
          metricBasis: s(next.metricBasis) ||
            `Suggested size "${tok.raw}" was in the shipped bullet without a declaration; declared here as suggested and unverified so prep/admin disclose it. Verify the real size with the candidate and swap it in.` }
        repairs.push('undeclared_metric_declared')
        flags.push({ bulletId: b.bulletId || null,
          kind: 'undeclared_metric_declared',
          action: `Shipped bullet carried undeclared number "${tok.raw}"; declared as suggested_unverified for prep/admin disclosure. Verify the real size with the candidate; report not blocked.` })
      }
    }
    if (!repairs.length) return b
    for (const kind of repairs) {
      if (['dropped_number_reverted_to_original',
        'oversize_suggested_metric_stripped',
        'undeclared_metric_declared'].includes(kind)) continue
      flags.push({
        bulletId: b.bulletId || null, kind,
        action: `Hostile-writer garble repaired before shipping (${kind.replace(/_/g, ' ')}): "${before.slice(0, 90)}" -> "${shipped.slice(0, 90)}". Small fault, flag only; report not blocked.`,
      })
    }
    return syncShippedRewriteAliases(next, shipped)
  })
  const wovenSet = new Set()
  const addedSet = new Set()
  for (const b of list) {
    if (!b || typeof b !== 'object' || b.locked) continue
    if (Array.isArray(b.addedKeywords)) {
      for (const kw of b.addedKeywords) {
        if (typeof kw === 'string' && kw.trim()) wovenSet.add(kw.trim().toLowerCase())
      }
    }
    if (Array.isArray(b.wovenMissingSkills)) {
      for (const kw of b.wovenMissingSkills) {
        if (typeof kw === 'string' && kw.trim()) wovenSet.add(kw.trim().toLowerCase())
      }
    }
    if (b.isNewAdded) addedSet.add(String(b.bulletId || b.original || Math.random()))
  }
  return {
    bullets: list,
    flags,
    skillsWovenCount: wovenSet.size,
    skillsAddedCount: addedSet.size,
  }
}
